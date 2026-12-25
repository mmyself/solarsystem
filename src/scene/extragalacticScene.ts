import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  cameraProjectionMatrix,
  clamp,
  dot,
  exp,
  float,
  fract,
  instancedBufferAttribute,
  length,
  max,
  mix,
  modelViewMatrix,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec4,
} from 'three/tsl';
import {
  attachUniforms,
  createInstancedSpriteCloud,
  createPixelScaledSpriteScale,
  type TslMaterialWithUniforms,
} from '../shaders/tslHelpers.ts';
import { textureCache } from '../core/textureCache.ts';
import {
  type GalaxyDefinition,
  NEIGHBOR_GALAXIES,
} from '../data/galaxiesData.ts';
import { createGalaxyPhotoMaterial } from '../shaders/galaxyPhotoShader.ts';
import { makeRandom } from './proceduralTextures.ts';

const HERO_GALAXY_MAPS: Record<string, string> = {
  andromeda: '/textures/hero/andromeda_4k.jpg',
  whirlpool: '/textures/hero/whirlpool_4k.jpg',
  sombrero: '/textures/hero/sombrero_4k.jpg',
  'centaurus-a': '/textures/hero/centaurus-a_4k.jpg',
  'fornax-a': '/textures/hero/roman_fornax_a_2026.jpg',
};

export interface NeighborGalaxyHandle {
  galaxy: GalaxyDefinition;
  posLy: THREE.Vector3;
  visualWidth: number;
  visualHeight: number;
  frontNormal: THREE.Vector3;
  group: THREE.Group;
  photoGroup?: THREE.Group;
  sideSliceMeshes: THREE.Mesh[];
  hitMesh?: THREE.Mesh;
  beaconSprite?: THREE.Sprite;
  beaconMat?: THREE.SpriteMaterial;
  photoMats: ReturnType<typeof createGalaxyPhotoMaterial>[];
  baseMap?: THREE.Texture;
  heroUrl?: string;
  heroTex?: THREE.Texture | null;
  heroRequested: boolean;
  heroMix: number;
}

function createBeaconTexture(): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0.0, 'rgba(255, 248, 232, 0.95)');
  grad.addColorStop(0.18, 'rgba(240, 224, 195, 0.52)');
  grad.addColorStop(0.55, 'rgba(175, 198, 240, 0.14)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createExtragalacticHaloStarCloud(
  positions: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
  alphas: Float32Array,
  galWidths: Float32Array,
  sharedUniforms: {
    uViewportHeight: any;
    uPixelRatio: any;
    uBrightness: any;
    uSizeScale: any;
    uTime: any;
  }
): { cloud: THREE.Sprite; material: TslMaterialWithUniforms<THREE.Material> } {
  const count = alphas.length;
  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3), 'vec3') as any;
  const aColor = instancedBufferAttribute(new THREE.InstancedBufferAttribute(colors, 3), 'vec3') as any;
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sizes, 1), 'float') as any;
  const aAlpha = instancedBufferAttribute(new THREE.InstancedBufferAttribute(alphas, 1), 'float') as any;
  const aGalWidth = instancedBufferAttribute(new THREE.InstancedBufferAttribute(galWidths, 1), 'float') as any;

  const { uViewportHeight, uPixelRatio, uBrightness, uSizeScale, uTime } = sharedUniforms;

  const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
  const dist = max(mvPos.z.negate(), float(1.0));
  const projY = (cameraProjectionMatrix as any).element(1).element(1);
  const px = aSize.mul(projY).mul(uViewportHeight).mul(0.5).div(dist);
  const ptSize = clamp(px.mul(uSizeScale).mul(uPixelRatio), uPixelRatio.mul(0.9), uPixelRatio.mul(2.5));
  const distRatio = dist.div(max(aGalWidth, float(1.0)));
  const farFade = float(1.0).sub(smoothstep(2.2, 4.8, distRatio));
  const phase = fract(sin(dot(aPos.xz, vec2(0.00013, 0.00029))).mul(43758.5453));

  const baseMat = new SpriteNodeMaterial({
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  baseMat.positionNode = aPos;
  baseMat.scaleNode = createPixelScaledSpriteScale(ptSize);

  const outNode = Fn(() => {
    const r = length(uv().sub(vec2(0.5)).mul(2.0));
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const twinkle = float(0.94).add(sin(uTime.mul(float(0.7).add(phase.mul(1.1))).add(phase.mul(6.2831))).mul(0.06));
    const core = exp(r.mul(r).mul(-5.8));
    const halo = exp(r.mul(r).mul(-2.4)).mul(0.28);
    const glow = core.add(halo).mul(float(1.0).sub(smoothstep(0.12, 1.0, r)));
    const brightMix = mix(float(0.45), float(1.05), clamp(uBrightness, 0.0, 1.4));
    const alpha = clamp(glow.mul(aAlpha).mul(farFade).mul(brightMix).mul(twinkle), 0.0, 1.0);
    If(alpha.lessThan(0.003), () => {
      Discard();
    });
    return vec4(aColor.mul(alpha), alpha);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  const material = attachUniforms(baseMat, sharedUniforms);
  const cloud = createInstancedSpriteCloud(count, baseMat);
  return { cloud, material };
}

function jsSmoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class ExtragalacticScene {
  public readonly root = new THREE.Group();
  public readonly mapGroup = new THREE.Group();
  public readonly galaxyHandles: NeighborGalaxyHandle[] = [];
  public readonly galaxyById = new Map<string, NeighborGalaxyHandle>();
  public readonly selectableMeshes: THREE.Mesh[] = [];

  private readonly haloUniforms = {
    uViewportHeight: uniform(1080),
    uPixelRatio: uniform(Math.min(window.devicePixelRatio || 1, 2)),
    uBrightness: uniform(0.72),
    uSizeScale: uniform(1.0),
    uTime: uniform(0.0),
  };
  private readonly haloStarMat = attachUniforms(new THREE.Material(), this.haloUniforms) as TslMaterialWithUniforms<THREE.Material>;
  private haloStarPoints: THREE.Object3D | null = null;
  private brightnessVal = 0.72;
  private visible = true;
  private gridVisible = true;
  private initialized = false;

  constructor() {
    this.root.name = 'ExtragalacticScene';

    // Lightweight metadata always ready for HUD pins & camera flight targeting
    for (const gal of NEIGHBOR_GALAXIES) {
      const posLy = new THREE.Vector3(gal.posLy[0], gal.posLy[1], gal.posLy[2]);
      const visualWidth = gal.diameterLy * gal.visualScale;
      const visualHeight = visualWidth / gal.aspect;

      const frontNormal = new THREE.Vector3(-gal.dir[0], -gal.dir[1], -gal.dir[2]);
      if (frontNormal.lengthSq() < 1e-4) frontNormal.set(0, 0, 1);
      else frontNormal.normalize();

      const group = new THREE.Group();
      group.name = `Galaxy:${gal.id}`;
      group.position.copy(posLy);

      const handle: NeighborGalaxyHandle = {
        galaxy: gal,
        posLy,
        visualWidth,
        visualHeight,
        frontNormal,
        group,
        sideSliceMeshes: [],
        photoMats: [],
        heroUrl: HERO_GALAXY_MAPS[gal.id],
        heroTex: null,
        heroRequested: false,
        heroMix: 0,
      };
      this.galaxyHandles.push(handle);
      this.galaxyById.set(gal.id, handle);
    }
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const beaconTex = createBeaconTexture();
    const axisRight = new THREE.Vector3();
    const axisUp = new THREE.Vector3();
    const basisMat = new THREE.Matrix4();

    const STARS_PER_GAL = 80;
    const totalStars = NEIGHBOR_GALAXIES.length * STARS_PER_GAL;
    const sPos = new Float32Array(totalStars * 3);
    const sCol = new Float32Array(totalStars * 3);
    const sSize = new Float32Array(totalStars);
    const sAlpha = new Float32Array(totalStars);
    const sGalW = new Float32Array(totalStars);
    let si = 0;

    const rnd = makeRandom(90421);
    const tmp = new THREE.Vector3();
    const baseColor = new THREE.Color();

    this.galaxyHandles.forEach((handle, gIdx) => {
      const { galaxy: gal, posLy, visualWidth, visualHeight, frontNormal, group, photoMats } = handle;

      const photoGroup = new THREE.Group();
      const refUp =
        Math.abs(frontNormal.y) > 0.94 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      axisRight.crossVectors(refUp, frontNormal).normalize();
      axisUp.crossVectors(frontNormal, axisRight).normalize();
      basisMat.makeBasis(axisRight, axisUp, frontNormal);
      photoGroup.quaternion.setFromRotationMatrix(basisMat);
      group.add(photoGroup);
      handle.photoGroup = photoGroup;

      const beaconMat = new THREE.SpriteMaterial({
        map: beaconTex,
        color: new THREE.Color(gal.primaryColor),
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const beaconSprite = new THREE.Sprite(beaconMat);
      beaconSprite.renderOrder = 2;
      beaconSprite.scale.setScalar(visualWidth);
      group.add(beaconSprite);

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(visualWidth * 0.55, 32_000), 12, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData.interstellarType = 'galaxy';
      hitMesh.userData.galaxyId = gal.id;
      group.add(hitMesh);
      this.selectableMeshes.push(hitMesh);

      handle.hitMesh = hitMesh;
      handle.beaconSprite = beaconSprite;
      handle.beaconMat = beaconMat;

      this.root.add(group);

      void textureCache.load(gal.photoMap, { srgb: true, anisotropy: 4 }, (tex) => {
        handle.baseMap = tex;
        const slices: Array<{
          axis: 'x' | 'y' | 'z';
          rx: number;
          ry: number;
          offset: number;
          depth: number;
          wScale: number;
          hScale: number;
          op: number;
          preserveDust: boolean;
        }> = [
          {
            axis: 'z',
            rx: 0,
            ry: 0,
            offset: -visualHeight * 0.06,
            depth: -1,
            wScale: 1.04,
            hScale: 1.04,
            op: 0.34,
            preserveDust: false,
          },
          {
            axis: 'z',
            rx: 0,
            ry: 0,
            offset: 0,
            depth: 0,
            wScale: 1.0,
            hScale: 1.0,
            op: 0.96,
            preserveDust: true,
          },
          {
            axis: 'z',
            rx: 0,
            ry: 0,
            offset: visualHeight * 0.06,
            depth: 1,
            wScale: 1.04,
            hScale: 1.04,
            op: 0.34,
            preserveDust: false,
          },
          {
            axis: 'x',
            rx: 0,
            ry: Math.PI / 2,
            offset: 0,
            depth: 0,
            wScale: 0.45,
            hScale: 1.0,
            op: 0.56,
            preserveDust: false,
          },
          {
            axis: 'y',
            rx: -Math.PI / 2,
            ry: 0,
            offset: 0,
            depth: 0,
            wScale: 1.0,
            hScale: 0.45,
            op: 0.52,
            preserveDust: false,
          },
        ];

        for (const sl of slices) {
          const mat = createGalaxyPhotoMaterial({
            texture: tex,
            layerDepth: sl.depth,
            opacityScale: sl.op,
            seed: 100 + gIdx * 17 + sl.depth * 3,
            bgLow: 0.03,
            bgHigh: 0.16,
            preserveDarkDust: sl.preserveDust,
          });
          mat.uniforms.uBrightness.value = this.brightnessVal;
          const mesh = new THREE.Mesh(planeGeo, mat);
          mesh.rotation.set(sl.rx, sl.ry, 0);
          mesh.position[sl.axis] = sl.offset;
          mesh.scale.set(visualWidth * sl.wScale, visualHeight * sl.hScale, 1);
          mesh.renderOrder = sl.preserveDust ? 3 : 4;
          mesh.frustumCulled = true;
          photoGroup.add(mesh);
          photoMats.push(mat);
          if (!(sl.axis === 'z' && sl.depth === 0)) {
            handle.sideSliceMeshes.push(mesh);
          }
        }
      });

      // Subtle 3D glint stars bounded strictly inside the visible galaxy disk (never scattered outside)
      baseColor.set(gal.primaryColor);
      for (let i = 0; i < STARS_PER_GAL; i++) {
        const ang = rnd() * Math.PI * 2;
        const rad = Math.pow(rnd(), 1.45);
        const dx = Math.cos(ang) * rad * visualWidth * 0.3;
        const dy = Math.sin(ang) * rad * visualHeight * 0.28;
        const dz = (rnd() - 0.5) * visualHeight * 0.035;

        tmp.set(dx, dy, dz);
        tmp.applyQuaternion(photoGroup.quaternion).add(posLy);

        sPos[si * 3] = tmp.x;
        sPos[si * 3 + 1] = tmp.y;
        sPos[si * 3 + 2] = tmp.z;

        const tintMix = 0.2 + rnd() * 0.55;
        sCol[si * 3] = Math.min(1, baseColor.r * (1 - tintMix) + (0.86 + rnd() * 0.14) * tintMix);
        sCol[si * 3 + 1] = Math.min(1, baseColor.g * (1 - tintMix) + (0.88 + rnd() * 0.12) * tintMix);
        sCol[si * 3 + 2] = Math.min(1, baseColor.b * (1 - tintMix) + 1.0 * tintMix);

        sSize[si] = visualWidth * (0.0014 + rnd() * 0.0022);
        sAlpha[si] = 0.18 + rnd() * 0.26;
        sGalW[si] = visualWidth;
        si++;
      }
    });

    const { cloud: haloStars } = createExtragalacticHaloStarCloud(
      sPos,
      sCol,
      sSize,
      sAlpha,
      sGalW,
      this.haloUniforms
    );
    haloStars.frustumCulled = false;
    haloStars.renderOrder = 5;
    this.haloStarPoints = haloStars;
    this.root.add(haloStars);

    this.buildCosmicMap();
    this.root.add(this.mapGroup);
  }

  private buildCosmicMap(): void {
    this.mapGroup.name = 'ExtragalacticMapGrid';
    this.mapGroup.visible = false;

    const ringMat = new THREE.LineBasicMaterial({
      color: 0x5084d8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });

    const segs = 128;
    for (const r of [10_000_000, 30_000_000, 60_000_000]) {
      const pts = new Float32Array((segs + 1) * 3);
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts[i * 3] = Math.cos(a) * r;
        pts[i * 3 + 2] = Math.sin(a) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const line = new THREE.Line(geo, ringMat);
      line.frustumCulled = false;
      this.mapGroup.add(line);
    }

    const crossPts = new Float32Array([
      -65_000_000, 0, 0, 65_000_000, 0, 0,
      0, 0, -65_000_000, 0, 0, 65_000_000,
    ]);
    const crossGeo = new THREE.BufferGeometry();
    crossGeo.setAttribute('position', new THREE.BufferAttribute(crossPts, 3));
    const cross = new THREE.LineSegments(
      crossGeo,
      new THREE.LineBasicMaterial({ color: 0x5084d8, transparent: true, opacity: 0.14, depthWrite: false })
    );
    cross.frustumCulled = false;
    this.mapGroup.add(cross);

    // Elevation drop-lines + reference plane footpoints for all 22 neighbor galaxies
    const stalkPos = new Float32Array(this.galaxyHandles.length * 2 * 3);
    const dotPos = new Float32Array(this.galaxyHandles.length * 3);
    this.galaxyHandles.forEach((h, i) => {
      const { x, y, z } = h.posLy;
      stalkPos[i * 6] = x;
      stalkPos[i * 6 + 1] = y;
      stalkPos[i * 6 + 2] = z;
      stalkPos[i * 6 + 3] = x;
      stalkPos[i * 6 + 4] = 0;
      stalkPos[i * 6 + 5] = z;
      dotPos[i * 3] = x;
      dotPos[i * 3 + 1] = 0;
      dotPos[i * 3 + 2] = z;
    });
    const stalkGeo = new THREE.BufferGeometry();
    stalkGeo.setAttribute('position', new THREE.BufferAttribute(stalkPos, 3));
    const stalks = new THREE.LineSegments(
      stalkGeo,
      new THREE.LineBasicMaterial({ color: 0x8ab4ff, transparent: true, opacity: 0.28, depthWrite: false })
    );
    stalks.frustumCulled = false;

  const dotGeoAttr = instancedBufferAttribute(new THREE.InstancedBufferAttribute(dotPos, 3), 'vec3') as any;
    const dotMat = new SpriteNodeMaterial({
      color: 0x9ec4ff,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    dotMat.positionNode = dotGeoAttr;
    dotMat.scaleNode = createPixelScaledSpriteScale(3.0);
    const dots = createInstancedSpriteCloud(this.galaxyHandles.length, dotMat);
    dots.frustumCulled = false;
    this.mapGroup.add(stalks, dots);
  }

  public setGridVisible(v: boolean): void {
    this.gridVisible = v;
  }

  public setVisible(v: boolean): void {
    this.visible = v;
    this.root.visible = v;
  }

  public setBrightness(val: number): void {
    this.brightnessVal = val;
    this.haloStarMat.uniforms.uBrightness.value = val;
    for (const h of this.galaxyHandles) {
      for (const m of h.photoMats) {
        m.uniforms.uBrightness.value = val;
      }
    }
  }

  public setXrMode(inXr: boolean): void {
    this.haloStarMat.uniforms.uPixelRatio.value = inXr ? 1.0 : Math.min(window.devicePixelRatio || 1, 2);
    this.haloStarMat.uniforms.uSizeScale.value = inXr ? 1.3 : 1.0;
  }

  public update(elapsedSec: number, cameraWorldPos: THREE.Vector3, viewportHeight = 1080): void {
    const distOrigin = cameraWorldPos.length();
    const showExt = this.visible && distOrigin > 20_000 && distOrigin < 1_800_000_000;
    this.root.visible = showExt;
    if (!showExt) return;
    if (!this.initialized) this.ensureInitialized();

    this.haloStarMat.uniforms.uViewportHeight.value = viewportHeight;
    this.haloStarMat.uniforms.uTime.value = elapsedSec;
    if (this.haloStarPoints) this.haloStarPoints.visible = distOrigin < 320_000_000;

    this.mapGroup.visible =
      this.gridVisible && distOrigin > 3_500_000 && distOrigin < 450_000_000;

    const brightBoost = 0.45 + 0.55 * Math.min(1.4, this.brightnessVal);
    const macroBeaconFade = 1.0 - jsSmoothstep(150_000_000, 550_000_000, distOrigin);
    for (const h of this.galaxyHandles) {
      const dist = cameraWorldPos.distanceTo(h.posLy);
      const showPhotos = dist < 18.0 * h.visualWidth;
      if (h.photoGroup) {
        h.photoGroup.visible = showPhotos;
        if (showPhotos) {
          const showSideSlices = dist < 6.0 * h.visualWidth;
          for (const sm of h.sideSliceMeshes) sm.visible = showSideSlices;
          for (const m of h.photoMats) {
            m.uniforms.uTime.value = elapsedSec;
          }
        }
      }
      if (h.heroUrl && h.photoMats.length > 0) {
        if (dist < 4.2 * h.visualWidth) {
          if (!h.heroRequested) {
            h.heroRequested = true;
            const reqUrl = h.heroUrl;
            void textureCache.acquireHero(reqUrl, { srgb: true, anisotropy: 8 }).then((tex) => {
              if (!h.heroRequested) {
                textureCache.releaseHero(reqUrl);
                return;
              }
              h.heroTex = tex;
              for (const m of h.photoMats) m.uniforms.uDetailMap.value = tex;
            }).catch(() => {
              h.heroRequested = false;
            });
          }
          if (h.heroTex) {
            h.heroMix = Math.min(1, h.heroMix + 0.06);
            for (const m of h.photoMats) m.uniforms.uDetailMix.value = h.heroMix;
          }
        } else if (dist > 6.5 * h.visualWidth && (h.heroRequested || h.heroMix > 0)) {
          if (h.heroMix > 0.01) {
            h.heroMix = Math.max(0, h.heroMix - 0.08);
            for (const m of h.photoMats) m.uniforms.uDetailMix.value = h.heroMix;
          } else {
            h.heroMix = 0;
            if (h.heroRequested) {
              h.heroRequested = false;
              h.heroTex = null;
              for (const m of h.photoMats) {
                m.uniforms.uDetailMix.value = 0;
                if (h.baseMap) m.uniforms.uDetailMap.value = h.baseMap;
              }
              textureCache.releaseHero(h.heroUrl);
            }
          }
        }
      }

      if (!h.beaconSprite || !h.beaconMat) continue;
      const farGlow =
        jsSmoothstep(h.visualWidth * 3.5, h.visualWidth * 10.0, dist) * macroBeaconFade;
      h.beaconSprite.visible = farGlow > 0.01;
      if (h.beaconSprite.visible) {
        h.beaconMat.opacity = farGlow * 0.68 * brightBoost;
        const size = Math.min(h.visualWidth * 18, Math.max(h.visualWidth * 0.95, dist * 0.030));
        h.beaconSprite.scale.setScalar(size);
      }
    }
  }
}
