import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  cameraProjectionMatrix,
  cubeTexture,
  dot,
  float,
  max,
  modelViewMatrix,
  normalize,
  positionLocal,
  pow,
  select,
  smoothstep,
  sqrt,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import type { AppRenderer } from '../core/rendererTypes.ts';
import { getGalacticToSceneMatrix } from '../astronomy/ephemeris.ts';
import { getSharedKtx2Loader } from '../core/ktx2Loader.ts';
import { textureCache } from '../core/textureCache.ts';
import { KTX2_CUBEMAP_MANIFEST } from '../data/ktx2Manifest.ts';
import { NEBULAE, type NebulaDefinition } from '../data/nebulaeData.ts';
import { createNebulaPhotoMaterial } from '../shaders/nebulaPhotoShader.ts';
import { createNebulaMaterial } from '../shaders/nebulaShader.ts';
import { bvToRgb, createStarfieldMaterial } from '../shaders/starfieldShader.ts';
import { attachUniforms, createInstancedSpriteCloud } from '../shaders/tslHelpers.ts';
import { createMilkyWayFallbackTexture } from './proceduralTextures.ts';

export interface NamedStar {
  id: number;
  name: string;
  proper: string;
  bayer: string;
  con: string;
  mag: number;
  absMag: number | null;
  distLy: number;
  spect: string;
  ci: number;
  dir: [number, number, number];
  posPc: [number, number, number];
}

export interface ConstellationEntry {
  id: string;
  nameDe: string;
  nameEn: string;
  center: [number, number, number];
  segments: number[][];
}

export type MilkyWayStyle = 'gaia' | 'eso';

const SKY_RADIUS = 120_000;
const STAR_RADIUS = 100_000;
const CONSTELLATION_RADIUS = 98_000;
const NEBULA_SKY_RADIUS = 94_000;

export class SkyDome {
  public readonly group = new THREE.Group();
  public readonly fallbackMesh: THREE.Mesh;
  public readonly fallbackMaterial: THREE.MeshBasicMaterial;
  public readonly cubemapMesh: THREE.Mesh;
  public readonly cubemapMaterial: THREE.Material & { uniforms: Record<string, { value: any }> };
  public readonly nebulaeGroup = new THREE.Group();
  public starPoints: THREE.Sprite | null = null;
  public starMaterial: ReturnType<typeof createStarfieldMaterial> | null = null;
  public constellationLines: THREE.LineSegments | null = null;
  public constellations: ConstellationEntry[] = [];
  public namedStars: NamedStar[] = [];
  public rawStars: Float32Array | null = null;

  private milkyWayVisible = true;
  private milkyWayStyle: MilkyWayStyle = 'gaia';
  private starsVisible = true;
  private constellationsVisible = false;
  private nebulaeVisible = true;
  private arPassthrough = false;
  private interstellarMode = false;
  private interstellarFade = 1.0;
  private modeBlend = 0.0;
  private sky2DFade = 1.0;
  private appliedModeBlend = Number.NaN;
  private appliedSky2DFade = Number.NaN;
  private appliedInterstellarBrightFade = Number.NaN;
  private appliedInterstellarVisFade = Number.NaN;
  private brightness = 0.72;
  private cubemapReady = false;
  private readonly cubemaps = new Map<MilkyWayStyle, THREE.CubeTexture>();
  private readonly galacticInvMat: THREE.Matrix4;
  private readonly tmpGalVec = new THREE.Vector3();
  private catalogCallbacks: Array<(rawStars: Float32Array, namedStars: NamedStar[]) => void> = [];

  constructor(_renderer: AppRenderer) {
    this.group.name = 'SkyDome';

    const galacticMatrix = getGalacticToSceneMatrix();
    this.galacticInvMat = galacticMatrix.clone().invert();

    // Instant procedural sphere fallback while 6-face cubemap streams in
    const skyGeo = new THREE.SphereGeometry(SKY_RADIUS, 64, 32);
    skyGeo.scale(-1, 1, 1);
    this.fallbackMaterial = new THREE.MeshBasicMaterial({
      map: createMilkyWayFallbackTexture(),
      depthWrite: false,
      depthTest: true,
      depthFunc: THREE.LessEqualDepth,
      side: THREE.FrontSide,
    });
    this.fallbackMaterial.color.setScalar(this.brightness * 0.55);
    this.fallbackMesh = new THREE.Mesh(skyGeo, this.fallbackMaterial);
    this.fallbackMesh.renderOrder = 998;
    this.fallbackMesh.frustumCulled = false;
    this.fallbackMesh.setRotationFromMatrix(galacticMatrix);
    this.group.add(this.fallbackMesh);

    // Ultra-sharp 6-face 2048x2048 cubemap skybox (Early-Z hardware rejected behind opaque planets/ground)
    const boxGeo = new THREE.BoxGeometry(SKY_RADIUS * 1.8, SKY_RADIUS * 1.8, SKY_RADIUS * 1.8);
    const placeholderFace = new THREE.DataTexture(new Uint8Array([3, 4, 10, 255]), 1, 1, THREE.RGBAFormat);
    placeholderFace.needsUpdate = true;
    const placeholderCube = new THREE.CubeTexture([
      placeholderFace, placeholderFace, placeholderFace,
      placeholderFace, placeholderFace, placeholderFace,
    ]);
    placeholderCube.needsUpdate = true;

    const uCubeMap = cubeTexture(placeholderCube);
    (uCubeMap as unknown as { mergeable: boolean }).mergeable = false;
    const uBrightness = uniform(this.brightness * 1.15);
    const uGamma = uniform(0.86);
    const uParallax = uniform(new THREE.Vector3(0, 0, 0));
    const uBandSqueeze = uniform(0.0);
    const useReversedDepth =
      'reversedDepthBuffer' in _renderer && Boolean((_renderer as { reversedDepthBuffer?: boolean }).reversedDepthBuffer);

    const cubeMat = new MeshBasicNodeMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      depthFunc: THREE.LessEqualDepth,
    });
    cubeMat.vertexNode = Fn(() => {
      const clip = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1.0));
      return vec4(clip.x, clip.y, useReversedDepth ? float(0.0) : clip.w.mul(0.999999), clip.w);
    })();
    cubeMat.colorNode = Fn(() => {
      const baseDir = normalize(positionLocal);
      const rawLen2 = dot(uParallax, uParallax);
      const safeLen2 = max(rawLen2, float(1e-6));
      const scale = select(rawLen2.greaterThan(0.64), float(0.8).div(sqrt(safeLen2)), float(1.0));
      const p = uParallax.mul(scale);
      const pLen2 = rawLen2.min(0.64);
      const b = dot(p, baseDir);
      const disc = max(float(0.0), b.mul(b).add(1.0).sub(pLen2));
      const t = sqrt(disc).sub(b);
      const parDir = select(rawLen2.greaterThan(1e-6), normalize(p.add(baseDir.mul(t))), baseDir);
      const dir = select(
        uBandSqueeze.greaterThan(1e-4),
        normalize(vec3(parDir.x, parDir.y.mul(float(1.0).add(uBandSqueeze)), parDir.z)),
        parDir
      );
      // Three.js CubeTextureNode.setupUV() unconditionally negates uvNode.x for standard cubemaps
      // (both WebGPU & WebGL2 node backends). Our cubemap faces follow raw GLSL textureCube(dir)
      // axes (-X = nx = Galactic Center l=0°, +X = px = Anticenter l=180°, +Z = pz = l=+90°),
      // so negate dir.x here to restore true astronomical alignment.
      const sampleDir = vec3(dir.x.negate(), dir.y, dir.z);
      const tex = uCubeMap.sample(sampleDir).rgb;
      const poleDim = float(1.0).sub(
        smoothstep(0.28, 0.92, abs(dir.y)).mul(uBandSqueeze.mul(0.42).clamp(0.0, 0.55))
      );
      return pow(max(tex, vec3(0.0)), vec3(uGamma)).mul(uBrightness).mul(poleDim);
    })();
    this.cubemapMaterial = attachUniforms(cubeMat, {
      uCubeMap,
      uBrightness,
      uGamma,
      uParallax,
      uBandSqueeze,
    });

    this.cubemapMesh = new THREE.Mesh(boxGeo, this.cubemapMaterial);
    this.cubemapMesh.renderOrder = 999;
    this.cubemapMesh.frustumCulled = false;
    this.cubemapMesh.visible = false;
    this.cubemapMesh.setRotationFromMatrix(galacticMatrix);
    this.group.add(this.cubemapMesh);

    this.loadCubemap('gaia');
    this.buildSkyNebulae();
    void this.loadCatalogs();
  }

  public onCatalogsReady(cb: (rawStars: Float32Array, namedStars: NamedStar[]) => void): void {
    if (this.rawStars && this.namedStars.length > 0) {
      cb(this.rawStars, this.namedStars);
    } else {
      this.catalogCallbacks.push(cb);
    }
  }

  private loadCubemap(style: MilkyWayStyle): void {
    const existing = this.cubemaps.get(style);
    if (existing) {
      if (this.milkyWayStyle === style) {
        this.cubemapMaterial.uniforms.uCubeMap.value = existing;
        this.cubemapReady = true;
        this.syncVisibility();
      }
      return;
    }

    const basePath = style === 'gaia' ? '/textures/milkyway-gaia/' : '/textures/milkyway-eso/';
    const applyLoadedCubemap = (cubeTex: THREE.Texture) => {
      cubeTex.colorSpace = THREE.SRGBColorSpace;
      cubeTex.minFilter = THREE.LinearMipmapLinearFilter;
      cubeTex.magFilter = THREE.LinearFilter;
      if (this.milkyWayStyle === style) {
        this.cubemaps.set(style, cubeTex as THREE.CubeTexture);
        this.cubemapMaterial.uniforms.uCubeMap.value = cubeTex;
        this.cubemapReady = true;
        this.applyBrightness();
        this.syncVisibility();
      } else {
        this.cubemaps.set(style, cubeTex as THREE.CubeTexture);
      }
    };
    const loadJpgCubemap = () => {
      const loader = new THREE.CubeTextureLoader().setPath(basePath);
      loader.load(['px.jpg', 'nx.jpg', 'py.jpg', 'ny.jpg', 'pz.jpg', 'nz.jpg'], (cubeTex) => {
        cubeTex.generateMipmaps = true;
        applyLoadedCubemap(cubeTex);
      });
    };
    const ktx2Url = style === 'gaia' ? '/textures/milkyway-gaia.ktx2' : '/textures/milkyway-eso.ktx2';
    const ktx2 = getSharedKtx2Loader();
    if (ktx2 && KTX2_CUBEMAP_MANIFEST.has(ktx2Url)) {
      ktx2.loadAsync(ktx2Url).then(applyLoadedCubemap).catch(loadJpgCubemap);
    } else {
      loadJpgCubemap();
    }
  }

  public setMilkyWayStyle(style: MilkyWayStyle): void {
    this.milkyWayStyle = style;
    this.applyBrightness();
    const cached = this.cubemaps.get(style);
    if (cached) {
      this.cubemapMaterial.uniforms.uCubeMap.value = cached;
      this.cubemapReady = true;
      this.syncVisibility();
    } else {
      this.loadCubemap(style);
    }
  }

  private buildSkyNebulae(): void {
    this.nebulaeGroup.name = 'SkyNebulae';
    const planeGeo = new THREE.PlaneGeometry(1, 1);

    const deferredNebPhotos: Array<() => void> = [];
    for (const neb of NEBULAE) {
      const angular = neb.diameterLy / neb.distLy;
      const size = Math.min(18_000, Math.max(2_600, angular * NEBULA_SKY_RADIUS * 1.45));
      const procMat = createNebulaMaterial(neb, { opacityScale: 0.78, is3D: false });
      const mesh = new THREE.Mesh(planeGeo, procMat);
      mesh.userData.baseOpacity = 0.78;
      mesh.position.set(
        neb.dir[0] * NEBULA_SKY_RADIUS,
        neb.dir[1] * NEBULA_SKY_RADIUS,
        neb.dir[2] * NEBULA_SKY_RADIUS
      );
      mesh.lookAt(0, 0, 0);
      mesh.scale.setScalar(size);
      mesh.renderOrder = -860;
      mesh.frustumCulled = false;
      this.nebulaeGroup.add(mesh);

      if (neb.photoMap) {
        const photoUrl = neb.photoMap;
        const seed = neb.seed;
        deferredNebPhotos.push(() => {
          void textureCache.load(photoUrl, { srgb: true, anisotropy: 4, maxDim: 512 }, (tex) => {
            const photoMat = createNebulaPhotoMaterial({
              texture: tex,
              is3D: false,
              layerDepth: 0,
              opacityScale: 0.92 * this.sky2DFade,
              seed,
            });
            mesh.userData.baseOpacity = 0.92;
            (mesh as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material = photoMat;
            procMat.dispose();
          });
        });
      }
    }

    const flushNebPhotos = (delayMs: number) => {
      if (deferredNebPhotos.length === 0) return;
      window.setTimeout(() => {
        const batch = deferredNebPhotos.splice(0, 4);
        for (const fn of batch) fn();
        if (deferredNebPhotos.length > 0) flushNebPhotos(120);
      }, delayMs);
    };
    flushNebPhotos(550);

    this.group.add(this.nebulaeGroup);
  }

  private async loadCatalogs(): Promise<void> {
    try {
      const [binRes, namedRes, constRes] = await Promise.all([
        fetch('/data/stars.bin'),
        fetch('/data/stars-named.json'),
        fetch('/data/constellations.json'),
      ]);

      if (binRes.ok) {
        const buf = await binRes.arrayBuffer();
        this.rawStars = new Float32Array(buf);
        this.buildStarfield(this.rawStars);
      }
      if (namedRes.ok) {
        this.namedStars = (await namedRes.json()) as NamedStar[];
      }
      if (constRes.ok) {
        const list = (await constRes.json()) as ConstellationEntry[];
        this.constellations = list;
        this.buildConstellations(list);
      }

      if (this.rawStars) {
        for (const cb of this.catalogCallbacks) {
          cb(this.rawStars, this.namedStars);
        }
        this.catalogCallbacks = [];
      }
    } catch (err) {
      console.warn('Fehler beim Laden der Sternkataloge:', err);
    }
  }

  private buildStarfield(raw: Float32Array): void {
    const stride = 7;
    const count = Math.floor(raw.length / stride);
    const positions = new Float32Array(count * 3);
    const mags = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const base = i * stride;
      const sx = raw[base];
      const sy = raw[base + 1];
      const sz = raw[base + 2];
      const mag = raw[base + 3];
      const ci = raw[base + 4];

      const len = Math.hypot(sx, sy, sz) || 1;
      positions[i * 3] = (sx / len) * STAR_RADIUS;
      positions[i * 3 + 1] = (sy / len) * STAR_RADIUS;
      positions[i * 3 + 2] = (sz / len) * STAR_RADIUS;
      mags[i] = mag;

      const [r, g, b] = bvToRgb(ci);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    const posAttr = new THREE.InstancedBufferAttribute(positions, 3);
    const magAttr = new THREE.InstancedBufferAttribute(mags, 1);
    const colAttr = new THREE.InstancedBufferAttribute(colors, 3);
    this.starMaterial = createStarfieldMaterial({
      positions: posAttr,
      mags: magAttr,
      colors: colAttr,
    });
    this.starPoints = createInstancedSpriteCloud(count, this.starMaterial);
    this.starPoints.frustumCulled = false;
    this.starPoints.renderOrder = -900;
    this.group.add(this.starPoints);
    this.syncVisibility();
  }

  private buildConstellations(list: ConstellationEntry[]): void {
    const coords: number[] = [];
    for (const c of list) {
      for (const seg of c.segments) {
        coords.push(
          seg[0] * CONSTELLATION_RADIUS,
          seg[1] * CONSTELLATION_RADIUS,
          seg[2] * CONSTELLATION_RADIUS,
          seg[3] * CONSTELLATION_RADIUS,
          seg[4] * CONSTELLATION_RADIUS,
          seg[5] * CONSTELLATION_RADIUS
        );
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));

    const mat = new THREE.LineBasicMaterial({
      color: 0x6ea6ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.constellationLines = new THREE.LineSegments(geo, mat);
    this.constellationLines.frustumCulled = false;
    this.constellationLines.renderOrder = -850;
    this.group.add(this.constellationLines);
    this.syncVisibility();
  }

  private applyBrightness(): void {
    const isGaia = this.milkyWayStyle === 'gaia';
    const styleScale = isGaia ? 1.15 : 0.72;
    const modeScale = THREE.MathUtils.lerp(1.0, 0.68, this.modeBlend) * this.interstellarFade;
    this.cubemapMaterial.uniforms.uGamma.value = isGaia ? 0.86 : 1.0;
    this.cubemapMaterial.uniforms.uBrightness.value = this.brightness * styleScale * modeScale;
    this.fallbackMaterial.color.setScalar(this.brightness * 0.55 * modeScale);
    this.appliedModeBlend = this.modeBlend;
    this.appliedInterstellarBrightFade = this.interstellarFade;
  }

  public worldToGalactic(worldPos: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(worldPos).applyMatrix4(this.galacticInvMat);
  }

  public setTransitionOptics(opts: {
    parallaxWorldDir?: THREE.Vector3 | null;
    parallaxMag?: number;
    parallaxGal?: THREE.Vector3 | null;
    bandSqueeze: number;
    modeBlend: number;
    sky2DFade: number;
    interstellarFade?: number;
  }): void {
    const uParallax = this.cubemapMaterial.uniforms.uParallax.value as THREE.Vector3;
    if (opts.parallaxGal) {
      uParallax.copy(opts.parallaxGal);
      const len = uParallax.length();
      if (len > 0.78) uParallax.multiplyScalar(0.78 / len);
    } else if (opts.parallaxWorldDir && (opts.parallaxMag ?? 0) > 1e-6) {
      this.tmpGalVec.copy(opts.parallaxWorldDir).transformDirection(this.galacticInvMat);
      uParallax.copy(this.tmpGalVec).multiplyScalar(Math.min(0.78, opts.parallaxMag!));
    } else {
      uParallax.set(0, 0, 0);
    }

    this.cubemapMaterial.uniforms.uBandSqueeze.value = THREE.MathUtils.clamp(opts.bandSqueeze, 0, 1.8);

    const nextMode = THREE.MathUtils.clamp(opts.modeBlend, 0, 1);
    const next2D = THREE.MathUtils.clamp(opts.sky2DFade, 0, 1);
    const nextFade =
      opts.interstellarFade !== undefined
        ? THREE.MathUtils.clamp(opts.interstellarFade, 0, 1)
        : this.interstellarFade;

    const valueChanged = (next: number, applied: number) =>
      !(Math.abs(next - applied) <= 0.0005) ||
      ((next === 0 || next === 1) && next !== applied);

    const brightChanged =
      valueChanged(nextMode, this.appliedModeBlend) ||
      valueChanged(nextFade, this.appliedInterstellarBrightFade);
    const visChanged =
      valueChanged(next2D, this.appliedSky2DFade) ||
      valueChanged(nextFade, this.appliedInterstellarVisFade);

    this.modeBlend = nextMode;
    this.sky2DFade = next2D;
    this.interstellarFade = nextFade;

    if (brightChanged) this.applyBrightness();
    if (visChanged) this.syncVisibility();
  }

  public setInterstellarFade(fade: number): void {
    const clamped = Math.max(0, Math.min(1, fade));
    this.interstellarFade = clamped;
    const brightChanged =
      !(Math.abs(clamped - this.appliedInterstellarBrightFade) <= 0.0005) ||
      ((clamped === 0 || clamped === 1) && clamped !== this.appliedInterstellarBrightFade);
    const visChanged =
      !(Math.abs(clamped - this.appliedInterstellarVisFade) <= 0.0005) ||
      ((clamped === 0 || clamped === 1) && clamped !== this.appliedInterstellarVisFade);
    if (brightChanged) this.applyBrightness();
    if (visChanged) this.syncVisibility();
  }

  public setMilkyWayVisible(v: boolean): void {
    this.milkyWayVisible = v;
    this.applyBrightness();
    this.syncVisibility();
  }

  public setStarsVisible(v: boolean): void {
    this.starsVisible = v;
    this.syncVisibility();
  }

  public setConstellationsVisible(v: boolean): void {
    this.constellationsVisible = v;
    this.syncVisibility();
  }

  public setNebulaeVisible(v: boolean): void {
    this.nebulaeVisible = v;
    this.syncVisibility();
  }

  public setInterstellarMode(active: boolean): void {
    this.interstellarMode = active;
    this.syncVisibility();
  }

  public setMilkyWayBrightness(val: number): void {
    this.brightness = val;
    this.applyBrightness();
  }

  public setArPassthrough(active: boolean): void {
    this.arPassthrough = active;
    this.syncVisibility();
  }

  public setXrMode(inXr: boolean): void {
    if (this.starMaterial) {
      this.starMaterial.uniforms.uPixelRatio.value = inXr ? 1.0 : Math.min(window.devicePixelRatio, 2);
      this.starMaterial.uniforms.uSizeScale.value = inXr ? 1.35 : 1.0;
    }
  }

  private syncVisibility(): void {
    this.appliedSky2DFade = this.sky2DFade;
    this.appliedInterstellarVisFade = this.interstellarFade;
    const skyFadeVis = this.interstellarFade > 0.005;
    const showSky = this.milkyWayVisible && !this.arPassthrough && skyFadeVis;
    const show2D = !this.arPassthrough && !this.interstellarMode && this.sky2DFade > 0.005;
    this.cubemapMesh.visible = showSky && this.cubemapReady;
    this.fallbackMesh.visible = showSky && !this.cubemapReady;
    this.nebulaeGroup.visible = this.nebulaeVisible && show2D;
    if (show2D) {
      for (const child of this.nebulaeGroup.children) {
        if (child instanceof THREE.Mesh) {
          const mat = child.material as { uniforms?: { uOpacity?: { value: number } } };
          if (mat?.uniforms?.uOpacity) {
            const baseOp = (child.userData.baseOpacity as number | undefined) ?? 0.85;
            mat.uniforms.uOpacity.value = baseOp * this.sky2DFade;
          }
        }
      }
    }
    if (this.starPoints) {
      this.starPoints.visible = this.starsVisible && show2D;
    }
    if (this.starMaterial) {
      this.starMaterial.uniforms.uOpacity.value = (this.milkyWayVisible ? 1.12 : 1.26) * this.sky2DFade;
      this.starMaterial.uniforms.uFaintFloor.value = this.milkyWayVisible ? 0.36 : 0.50;
    }
    if (this.constellationLines) {
      this.constellationLines.visible = this.constellationsVisible && show2D;
    }
  }

  public pickNebula(rayDir: THREE.Vector3, maxAngleRad = 0.048): NebulaDefinition | null {
    if (!this.nebulaeVisible || this.arPassthrough || this.interstellarMode) return null;
    const minCos = Math.cos(maxAngleRad);
    let best: NebulaDefinition | null = null;
    let bestDot = minCos;
    for (const neb of NEBULAE) {
      const dot = rayDir.x * neb.dir[0] + rayDir.y * neb.dir[1] + rayDir.z * neb.dir[2];
      if (dot > bestDot) {
        bestDot = dot;
        best = neb;
      }
    }
    return best;
  }

  public pickNamedStar(rayDir: THREE.Vector3, maxAngleRad = 0.038): NamedStar | null {
    if (!this.starsVisible || this.arPassthrough) return null;
    const minCos = Math.cos(maxAngleRad);
    let best: NamedStar | null = null;
    let bestScore = -Infinity;

    for (const s of this.namedStars) {
      const dot = rayDir.x * s.dir[0] + rayDir.y * s.dir[1] + rayDir.z * s.dir[2];
      if (dot < minCos) continue;
      const score = dot * 100 - s.mag * 0.25;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  public setGroundScintillation(elapsedSec: number, amount: number): void {
    if (!this.starMaterial) return;
    this.starMaterial.uniforms.uTime.value = elapsedSec;
    this.starMaterial.uniforms.uTwinkle.value = Math.max(0, Math.min(1, amount));
  }

  public update(cameraWorldPos: THREE.Vector3): void {
    this.group.position.copy(cameraWorldPos);
  }
}
