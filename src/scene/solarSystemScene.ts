import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  atan,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  max,
  mix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import type { AppRenderer } from '../core/rendererTypes.ts';
import { getRendererMaxAnisotropy, getRendererMaxTextureSize } from '../core/rendererTypes.ts';
import { attachUniforms } from '../shaders/tslHelpers.ts';
import {
  getGalileanMoonsAU,
  getKeplerMoonOffsetAU,
  getMoonPositionAU,
  getOrbitPointsAU,
  getPlanetEphemeris,
} from '../astronomy/ephemeris.ts';
import {
  DEFAULT_ISS_OVERRIDES,
  FALLBACK_ISS_ELEMENTS,
  type IssOrbitOverrides,
  type IssOrbitalElements,
  type IssState,
  computeIssOrbitTrackPoints,
  computeIssState,
  fetchLiveIssElements,
} from '../astronomy/issOrbit.ts';
import {
  AU_KM,
  AU_UNITS,
  DAY_MS,
  SUN_SCENE_RADIUS,
  Vec3D,
  add3D,
  geoLerp,
  sub3D,
  vec3d,
} from '../core/coordinates.ts';
import { ScaleSystem } from '../core/scaleSystem.ts';
import { textureCache } from '../core/textureCache.ts';
import { MoonDefinition, PLANETS, PlanetDefinition, SUN_DATA } from '../data/solarSystemData.ts';
import { createAtmosphereMaterial } from '../shaders/atmosphereShader.ts';
import { createEarthCloudMaterial } from '../shaders/earthCloudShader.ts';
import { createEarthMaterial } from '../shaders/earthShader.ts';
import { createPlanetMaterial } from '../shaders/planetShader.ts';
import { createRingMaterial } from '../shaders/ringShader.ts';
import { createSunCoronaMaterial, createSunPhotosphereMaterial } from '../shaders/sunShader.ts';
import { AsteroidBelt } from './asteroidBelt.ts';
import { CometScene } from './cometScene.ts';
import { DetailAsteroidScene } from './detailAsteroidScene.ts';
import { DwarfAndExoticLayer } from './dwarfAndExoticLayer.ts';
import { EarthTileLayer, type EarthMapStyle } from './earthTileLayer.ts';
import { computeCameraEarthTileFocus } from './earthTileMath.ts';
import { LightPulse } from './lightPulse.ts';
import { LunarSitesLayer } from './lunarSitesLayer.ts';
import { MarsRoverLayer } from './marsRoverLayer.ts';
import {
  createPlanetFallbackTexture,
  createRingFallbackColorTexture,
  createRingFallbackPatternTexture,
  createSolidDataTexture,
  makeRandom,
} from './proceduralTextures.ts';
import { type SpacecraftId, SpacecraftLayer } from './spacecraftLayer.ts';

function createSpecialMoonTexture(moonId: string): THREE.CanvasTexture | null {
  if (moonId !== 'mimas' && moonId !== 'iapetus' && moonId !== 'miranda') return null;
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(moonId === 'mimas' ? 301 : moonId === 'iapetus' ? 302 : 303);

  if (moonId === 'mimas') {
    ctx.fillStyle = '#bcc2ca';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 140; i++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const r = 1.5 + rnd() * 6;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(92,98,108,0.34)' : 'rgba(225,232,240,0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Giant Herschel "Death Star" crater (diameter ~1/3 of moon)
    const hx = W * 0.52;
    const hy = H * 0.48;
    const hr = 24;
    const hg = ctx.createRadialGradient(hx, hy, 2, hx, hy, hr);
    hg.addColorStop(0.0, '#626873');
    hg.addColorStop(0.75, '#7e8692');
    hg.addColorStop(0.92, '#e4eaf2');
    hg.addColorStop(1.0, 'rgba(188,194,202,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dce2ea';
    ctx.beginPath();
    ctx.arc(hx, hy, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (moonId === 'iapetus') {
    // Stark Cassini Regio (dark chocolate leading hemisphere) vs bright icy trailing side
    ctx.fillStyle = '#ece9e2';
    ctx.fillRect(0, 0, W, H);
    const darkGrad = ctx.createRadialGradient(W * 0.48, H * 0.5, 8, W * 0.48, H * 0.5, 68);
    darkGrad.addColorStop(0.0, '#2a1d17');
    darkGrad.addColorStop(0.62, '#4a3428');
    darkGrad.addColorStop(1.0, 'rgba(236,233,226,0)');
    ctx.fillStyle = darkGrad;
    ctx.fillRect(0, 0, W, H);
    // 20-km equatorial mountain ridge
    ctx.strokeStyle = 'rgba(42, 30, 22, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.5);
    ctx.lineTo(W, H * 0.5);
    ctx.stroke();
    for (let i = 0; i < 85; i++) {
      ctx.fillStyle = 'rgba(195,190,182,0.22)';
      ctx.beginPath();
      ctx.arc(rnd() * W, rnd() * H, 1.5 + rnd() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Miranda: faulted patchy terrain with chevron coronae & Verona Rupes cliff scarps
    ctx.fillStyle = '#9aa3ae';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(65,70,80,0.42)' : 'rgba(218,225,235,0.34)';
      ctx.beginPath();
      ctx.ellipse(rnd() * W, rnd() * H, 10 + rnd() * 24, 5 + rnd() * 14, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(242, 248, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W * 0.25, H * 0.35);
    ctx.lineTo(W * 0.42, H * 0.62);
    ctx.lineTo(W * 0.58, H * 0.38);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createEarthAuroraMaterial() {
  const uTime = uniform(0);
  const uSunPos = uniform(new THREE.Vector3(0, 0, 0));
  const uOpacity = uniform(0.9);

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const dir = normalize(positionLocal);
    const latAbs = abs(dir.y);
    const dOval = latAbs.sub(0.90).div(0.042);
    const oval = exp(dOval.mul(dOval).negate());
    If(oval.lessThan(0.02), () => {
      Discard();
    });

    const L = normalize(uSunPos.sub(positionWorld));
    const nightMask = float(1.0).sub(smoothstep(-0.22, 0.18, dot(normalWorld.normalize(), L)));
    If(nightMask.lessThan(0.02), () => {
      Discard();
    });

    const lon = atan(dir.z, dir.x);
    const curtain = float(0.5).add(
      sin(lon.mul(11.0).add(uTime.mul(0.65)).add(sin(lon.mul(4.0).sub(uTime.mul(0.35))).mul(1.8))).mul(0.5)
    );
    const ripple = float(0.65).add(sin(lon.mul(27.0).sub(uTime.mul(1.15))).mul(0.35));
    const band = pow(curtain, 1.6).mul(ripple);

    const cycle = uTime.mul(0.082);
    const cyanPhase = pow(float(0.5).add(cos(cycle).mul(0.5)), 1.5);
    const goldPhase = pow(float(0.5).add(cos(cycle.sub(2.0944)).mul(0.5)), 1.8);
    const redPhase = pow(float(0.5).add(cos(cycle.sub(4.1888)).mul(0.5)), 1.8);

    const goldSurge = float(0.5).add(sin(lon.mul(2.0).sub(uTime.mul(0.12)).add(curtain.mul(1.6))).mul(0.5));
    const redSurge = float(0.5).add(sin(lon.mul(2.0).add(uTime.mul(0.10))).mul(0.5));
    const pinkSurge = float(0.5).add(sin(lon.mul(3.0).add(uTime.mul(0.15))).mul(0.5));
    const cyanSurge = float(0.5).add(sin(lon.mul(4.0).sub(uTime.mul(0.16))).mul(0.5));

    const emerald = vec3(0.16, 0.96, 0.52);
    const goldenYellow = vec3(0.98, 0.88, 0.24);
    const crimsonRed = vec3(0.96, 0.16, 0.24);
    const magentaPink = vec3(0.98, 0.24, 0.62);
    const cyanBlue = vec3(0.16, 0.78, 1.00);
    const royalViolet = vec3(0.60, 0.24, 0.96);

    const lowerFringe = smoothstep(0.84, 0.865, latAbs).mul(float(1.0).sub(smoothstep(0.87, 0.895, latAbs)));
    const upperCrown = smoothstep(0.905, 0.965, latAbs);

    let col: any = mix(emerald, goldenYellow, clamp(float(0.14).add(goldPhase.mul(0.76).mul(float(0.45).add(goldSurge.mul(0.55)))), 0.0, 0.90));
    col = mix(col, cyanBlue, clamp(float(0.10).add(cyanPhase.mul(0.52).mul(float(0.45).add(cyanSurge.mul(0.55)))), 0.0, 0.62).mul(ripple));
    col = mix(col, magentaPink, lowerFringe.mul(float(0.30).add(pinkSurge.mul(0.5).add(redPhase.mul(0.5)).mul(0.55))));
    const crownMix = clamp(float(0.22).add(redPhase.mul(0.72).mul(float(0.45).add(redSurge.mul(0.55)))), 0.0, 0.94);
    const crownCol = mix(crimsonRed, royalViolet, smoothstep(0.925, 0.96, latAbs).mul(float(0.45).add(float(1.0).sub(redSurge).mul(0.55))));
    col = mix(col, crownCol, upperCrown.mul(crownMix));

    const alpha = oval.mul(nightMask).mul(band).mul(uOpacity).mul(0.62);
    If(alpha.lessThan(0.005), () => {
      Discard();
    });
    return vec4(col.mul(alpha).mul(1.65), alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  return attachUniforms(mat, { uTime, uSunPos, uOpacity });
}

export interface SceneBodyHandle {
  id: string;
  name: string;
  kind: 'sun' | 'planet' | 'moon';
  parentId?: string;
  planetDef?: PlanetDefinition;
  moonDef?: MoonDefinition;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  cloudMesh?: THREE.Mesh;
  atmosphereMesh?: THREE.Mesh;
  ringMesh?: THREE.Mesh;
  ringHolder?: THREE.Group;
  material: THREE.Material & { uniforms: Record<string, { value: any }> };
  cloudMaterial?: THREE.Material & { uniforms: Record<string, { value: any }> };
  atmosphereMaterial?: THREE.Material & { uniforms: Record<string, { value: any }> };
  ringMaterial?: THREE.Material & { uniforms: Record<string, { value: any }> };
  vrLabelSprite?: THREE.Sprite;
  worldPos: Vec3D; // Float64 position in Solar System scene units (Sun = 0,0,0)
  currentRadius: number;
  equatorQuat: THREE.Quaternion;
  orbitLine?: THREE.Line;
  orbitPointsAU?: Vec3D[];
  moonOrbitLine?: THREE.Line;
  moonOffsetAU?: Vec3D;
}

function createVrLabelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '600 32px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 32;
  canvas.width = w;
  canvas.height = 52;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(230, 240, 255, 0.94)';
  ctx.shadowColor = 'rgba(0,0,0,0.95)';
  ctx.shadowBlur = 8;
  ctx.fillText(text, w / 2, 27);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
  );
  sprite.scale.set((w / 52) * 0.65, 0.65, 1);
  sprite.renderOrder = 20;
  sprite.visible = false;
  return sprite;
}

export class SolarSystemScene {
  public readonly solarRoot = new THREE.Group();
  public readonly orbitsGroup = new THREE.Group();
  public readonly vrLabelsGroup = new THREE.Group();
  public readonly asteroidBelt: AsteroidBelt;
  public readonly detailAsteroid = new DetailAsteroidScene();
  public readonly comet = new CometScene();
  public readonly dwarfExoticLayer = new DwarfAndExoticLayer();
  public readonly spacecraftLayer = new SpacecraftLayer();
  public readonly lightPulse = new LightPulse();

  public readonly sunGroup = new THREE.Group();
  public readonly sunMesh: THREE.Mesh;
  public readonly sunMaterial: THREE.Material & { uniforms: Record<string, { value: any }> };
  public readonly coronaMaterial: THREE.Material & { uniforms: Record<string, { value: any }> };
  public readonly coronaPlane: THREE.Mesh;
  private sunProminenceGroup = new THREE.Group();
  private heliopauseMesh!: THREE.Mesh;
  private heliopauseMat!: THREE.Material & { uniforms: Record<string, { value: any }> };

  public readonly bodies: SceneBodyHandle[] = [];
  public readonly bodyById = new Map<string, SceneBodyHandle>();
  public readonly selectableMeshes: THREE.Mesh[] = [];

  /** Float64 Floating Origin in Solar System units */
  public readonly originWorldPos: Vec3D = vec3d(0, 0, 0);

  /** Live ISS NORAD/CelesTrak orbital elements & state around Earth */
  public issElements: IssOrbitalElements = FALLBACK_ISS_ELEMENTS;
  public issOverrides: IssOrbitOverrides = { ...DEFAULT_ISS_OVERRIDES };
  public latestIssState: IssState | null = null;
  public issOrbitActive = false;
  public readonly liveIssReady: Promise<void>;
  private startupIssFrozen = false;
  private readonly earthTexturePromises: Promise<void>[] = [];
  public tileOverride: { latDeg: number; lonDeg: number; altitudeKm: number; mapClarity?: number; labelOpacity?: number } | null = null;
  public lastSimDate = new Date();
  public marsShowcaseSpinOffsetRad = 0;

  private issOrbitLine?: THREE.Line;
  private issMarker?: THREE.Mesh;
  private earthTileLayer?: EarthTileLayer;
  public lunarSitesLayer?: LunarSitesLayer;
  private marsRoverLayer?: MarsRoverLayer;
  private earthAuroraMesh?: THREE.Mesh;
  private earthAuroraMat?: THREE.Material & { uniforms: Record<string, { value: any }> };
  private enceladusPlumeMat?: THREE.Material & { uniforms: Record<string, { value: any }> };
  private enceladusPlumeMesh?: THREE.Mesh;
  private ioHotspotGroup?: THREE.Group;
  private earthCloudPhase = 0;
  private earthCloudScale = 1.00068;
  private moonFocusStretch = 1.0;

  private readonly maxAnisotropy: number;
  private readonly use8kEarth: boolean;
  private orbitsVisible = true;
  private vrLabelsVisible = false;
  private lastOrbitBuildMs = -Infinity;
  private lastScaleHash = '';
  private lastEphemerisMs = -Infinity;
  private cachedEphemeris = new Map<string, ReturnType<typeof getPlanetEphemeris>>();
  private lastHostEphMs = -Infinity;
  private lastHostBodyId = '';
  private cachedHostEph: ReturnType<typeof getPlanetEphemeris> | null = null;
  private lastIssTrackMs = -Infinity;
  private lastIssTrackKey = '';
  private deferredTextureQueue: Array<() => void> = [];
  private deferredFlushScheduled = false;
  private sphereMarsLow!: THREE.BufferGeometry;
  private sphereMarsHigh!: THREE.BufferGeometry;
  private sphereMoonLow!: THREE.BufferGeometry;
  private sphereMoonHigh!: THREE.BufferGeometry;

  private readonly tmpV1 = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpSunWorld = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpMoonWorld = new THREE.Vector3();
  private readonly tmpEarthWorld = new THREE.Vector3();
  private readonly tmpMarsWorld = new THREE.Vector3();
  private readonly tmpPlanetWorld = new THREE.Vector3();
  private readonly tmpAxisZ = new THREE.Vector3();
  private readonly tmpAxisY = new THREE.Vector3();
  private readonly tmpMoonMat = new THREE.Matrix4();

  constructor(renderer: AppRenderer) {
    const isWebGpu = Boolean((renderer as { backend?: { isWebGPUBackend?: boolean } }).backend?.isWebGPUBackend);
    this.asteroidBelt = new AsteroidBelt(isWebGpu);
    this.asteroidBelt.setComputeRenderer(renderer);
    this.solarRoot.name = 'SolarRoot';
    this.orbitsGroup.name = 'OrbitLines';
    this.vrLabelsGroup.name = 'VRLabels';
    this.maxAnisotropy = Math.min(8, getRendererMaxAnisotropy(renderer));
    const isQuestBrowser = typeof navigator !== 'undefined' && /OculusBrowser|Quest/i.test(navigator.userAgent);
    this.use8kEarth = getRendererMaxTextureSize(renderer) >= 8192 && !isQuestBrowser;
    textureCache.setDefaultAnisotropy(this.maxAnisotropy);

    // Sun
    this.sunMaterial = createSunPhotosphereMaterial();
    this.sunMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), this.sunMaterial);
    this.sunMesh.scale.setScalar(SUN_SCENE_RADIUS);
    this.sunMesh.userData.bodyId = 'sun';
    this.sunGroup.add(this.sunMesh);
    this.selectableMeshes.push(this.sunMesh);

    this.coronaMaterial = createSunCoronaMaterial();
    this.coronaPlane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.coronaMaterial);
    this.coronaPlane.scale.setScalar(SUN_SCENE_RADIUS * 3.6);
    this.coronaPlane.renderOrder = 2;
    this.sunGroup.add(this.coronaPlane);

    // 3D Solar plasma prominence arches around the Sun limb
    const promMat = new THREE.MeshBasicMaterial({
      color: 0xff6b26,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    for (const [rx, ry, rz, sc] of [
      [0.2, 0.5, 0.3, 1.0],
      [-0.6, 2.2, -0.4, 0.85],
      [0.8, 4.1, 0.2, 1.15],
    ]) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(SUN_SCENE_RADIUS * 0.14 * sc, SUN_SCENE_RADIUS * 0.012, 8, 24, Math.PI),
        promMat
      );
      arch.position.set(Math.cos(ry) * SUN_SCENE_RADIUS * 0.99, Math.sin(rx) * SUN_SCENE_RADIUS * 0.5, Math.sin(ry) * SUN_SCENE_RADIUS * 0.99);
      arch.lookAt(0, 0, 0);
      arch.rotateZ(rz);
      this.sunProminenceGroup.add(arch);
    }
    this.sunGroup.add(this.sunProminenceGroup);

    const sunHandle: SceneBodyHandle = {
      id: 'sun',
      name: SUN_DATA.name,
      kind: 'sun',
      pivot: this.sunGroup,
      mesh: this.sunMesh,
      material: this.sunMaterial,
      vrLabelSprite: undefined,
      worldPos: vec3d(0, 0, 0),
      currentRadius: SUN_SCENE_RADIUS,
      equatorQuat: new THREE.Quaternion(),
    };
    this.bodies.push(sunHandle);
    this.bodyById.set('sun', sunHandle);

    this.solarRoot.add(
      this.sunGroup,
      this.orbitsGroup,
      this.asteroidBelt.group,
      this.detailAsteroid.pivot,
      this.comet.pivot,
      this.dwarfExoticLayer.group,
      this.spacecraftLayer.group,
      this.lightPulse.group,
      this.vrLabelsGroup
    );

    // Delicate Heliopause interstellar bow-shock bubble (~167 AE scale, visible near outer boundary & Voyager 1)
    {
      const uTime = uniform(0);
      const uOpacity = uniform(0.0);
      const mat = new MeshBasicNodeMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const outNode = Fn(() => {
        If(uOpacity.lessThanEqual(0.004), () => {
          Discard();
        });
        const localDir = normalize(positionLocal);
        const V = normalize(cameraPosition.sub(positionWorld));
        const fres = pow(max(float(0.0), float(1.0).sub(abs(dot(normalWorld.normalize(), V)))), 2.6);
        const nose = smoothstep(-0.4, 0.9, dot(localDir, normalize(vec3(-0.18, 0.56, 0.81))));
        const shimmer = float(0.82).add(sin(localDir.y.mul(12.0).add(localDir.x.mul(9.0)).add(uTime.mul(0.5))).mul(0.18));
        const alpha = fres.mul(float(0.35).add(nose.mul(0.65))).mul(shimmer).mul(uOpacity);
        If(alpha.lessThan(0.004), () => {
          Discard();
        });
        const col = mix(vec3(0.28, 0.62, 1.0), vec3(0.55, 0.90, 1.0), nose);
        return vec4(col.mul(alpha), alpha);
      })();
      mat.colorNode = outNode.rgb;
      mat.opacityNode = outNode.a;
      this.heliopauseMat = attachUniforms(mat, { uTime, uOpacity });
    }
    this.heliopauseMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.heliopauseMat);
    this.heliopauseMesh.visible = false;
    this.heliopauseMesh.frustumCulled = false;
    this.solarRoot.add(this.heliopauseMesh);

    this.buildPlanetsAndMoons();
    this.selectableMeshes.push(
      this.detailAsteroid.hitMesh,
      this.comet.hitMesh,
      ...this.dwarfExoticLayer.selectableMeshes,
      this.spacecraftLayer.l2HitMesh,
      ...this.spacecraftLayer.selectableMeshes
    );

    const liveFetch = fetchLiveIssElements()
      .then((elements) => {
        if (!this.startupIssFrozen) {
          this.issElements = elements;
        }
      })
      .catch(() => {
        /* Fallback elements remain active */
      });
    this.liveIssReady = Promise.race([
      liveFetch,
      new Promise<void>((resolve) => window.setTimeout(resolve, 1600)),
    ]);
  }

  private loadTextureAsync(
    url: string,
    srgb: boolean,
    onLoaded: (tex: THREE.Texture) => void,
    maxDim?: number
  ): Promise<void> {
    return new Promise((resolve) => {
      void textureCache.load(
        url,
        { srgb, anisotropy: this.maxAnisotropy, wrapS: THREE.RepeatWrapping, maxDim },
        (tex) => {
          onLoaded(tex);
          resolve();
        },
        () => {
          /* Fallback remains active */
          resolve();
        }
      );
    });
  }

  private enqueuePlanetTexture(immediate: boolean, fn: () => void): void {
    if (immediate) fn();
    else this.deferredTextureQueue.push(fn);
  }

  private scheduleDeferredTextures(delayMs = 400): void {
    if (this.deferredFlushScheduled || this.deferredTextureQueue.length === 0) return;
    this.deferredFlushScheduled = true;
    window.setTimeout(() => {
      this.deferredFlushScheduled = false;
      const batch = this.deferredTextureQueue.splice(0, 4);
      for (const fn of batch) fn();
      if (this.deferredTextureQueue.length > 0) {
        this.scheduleDeferredTextures(120);
      }
    }, delayMs);
  }

  private buildPlanetsAndMoons(): void {
    const sphereEarthHigh = new THREE.SphereGeometry(1, 96, 64);
    const sphereMarsHigh = new THREE.SphereGeometry(1, 256, 128);
    const sphereMoonHigh = new THREE.SphereGeometry(1, 192, 96);
    const sphereHigh = new THREE.SphereGeometry(1, 64, 48);
    this.sphereMarsLow = sphereHigh;
    this.sphereMarsHigh = sphereMarsHigh;
    this.sphereMoonLow = sphereHigh;
    this.sphereMoonHigh = sphereMoonHigh;
    const sphereMed = new THREE.SphereGeometry(1, 40, 28);
    const sphereMoon = new THREE.SphereGeometry(1, 48, 36);

    for (const p of PLANETS) {
      const pivot = new THREE.Group();
      pivot.name = `Planet_${p.id}`;
      this.solarRoot.add(pivot);

      const fallbackMap = createPlanetFallbackTexture({
        stops: p.fallbackStops,
        seed: p.seed,
        bands: p.bands,
        turbulence: p.turbulence,
        poles: p.poles,
      });

      let material: THREE.Material & { uniforms: Record<string, { value: any }> };
      let cloudMaterial: (THREE.Material & { uniforms: Record<string, { value: any }> }) | undefined;
      let cloudMesh: THREE.Mesh | undefined;
      if (p.id === 'earth') {
        const dummyNight = createSolidDataTexture(0, 0, 0);
        const dummyNormal = createSolidDataTexture(128, 128, 255);
        const dummySpec = createSolidDataTexture(40, 40, 40);
        const dummyClouds = createSolidDataTexture(0, 0, 0);
        material = createEarthMaterial({
          dayMap: fallbackMap,
          nightMap: dummyNight,
          normalMap: dummyNormal,
          specularMap: dummySpec,
          cloudsMap: dummyClouds,
        });
        cloudMaterial = createEarthCloudMaterial(dummyClouds);
        cloudMesh = new THREE.Mesh(sphereEarthHigh, cloudMaterial);
        cloudMesh.scale.setScalar(1.00068);
        cloudMesh.renderOrder = 14;
        pivot.add(cloudMesh);

        this.earthTileLayer = new EarthTileLayer(this.maxAnisotropy);
        pivot.add(this.earthTileLayer.group);

        this.earthAuroraMat = createEarthAuroraMaterial();
        this.earthAuroraMesh = new THREE.Mesh(sphereEarthHigh, this.earthAuroraMat);
        this.earthAuroraMesh.scale.setScalar(1.0065);
        this.earthAuroraMesh.renderOrder = 15;
        pivot.add(this.earthAuroraMesh);

        const earthMaxDim = this.use8kEarth ? 8192 : 4096;
        const earthDayUrl = this.use8kEarth ? '/textures/earth_day_8192.jpg' : p.map;
        const earthNightUrl =
          this.use8kEarth && p.nightMap ? '/textures/earth_night_8192.jpg' : p.nightMap;
        this.earthTexturePromises.push(
          this.loadTextureAsync(
            earthDayUrl,
            true,
            (t) => {
              material.uniforms.uDayMap.value = t;
              fallbackMap.dispose();
            },
            earthMaxDim
          )
        );
        if (earthNightUrl) {
          this.earthTexturePromises.push(
            this.loadTextureAsync(
              earthNightUrl,
              true,
              (t) => {
                material.uniforms.uNightMap.value = t;
                this.earthTileLayer?.setSharedEarthMaps({ nightMap: t });
                dummyNight.dispose();
              },
              earthMaxDim
            )
          );
        }
        if (p.normalMap) {
          this.earthTexturePromises.push(
            this.loadTextureAsync(
              p.normalMap,
              false,
              (t) => {
                material.uniforms.uNormalMap.value = t;
                dummyNormal.dispose();
              },
              2048
            )
          );
        }
        if (p.specularMap) {
          this.earthTexturePromises.push(
            this.loadTextureAsync(
              p.specularMap,
              false,
              (t) => {
                material.uniforms.uSpecularMap.value = t;
                this.earthTileLayer?.setSharedEarthMaps({ specularMap: t });
                dummySpec.dispose();
              },
              1024
            )
          );
        }
        if (p.cloudsMap) {
          this.earthTexturePromises.push(
            this.loadTextureAsync(
              p.cloudsMap,
              false,
              (t) => {
                material.uniforms.uCloudsMap.value = t;
                cloudMaterial!.uniforms.uCloudsMap.value = t;
                this.earthTileLayer?.setSharedEarthMaps({ cloudsMap: t });
                dummyClouds.dispose();
              },
              2048
            )
          );
        }

        const issSegs = 128;
        const issGeo = new THREE.BufferGeometry();
        issGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((issSegs + 1) * 3), 3));
        const issLineMat = new THREE.LineBasicMaterial({
          color: 0x6de6ff,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        });
        this.issOrbitLine = new THREE.Line(issGeo, issLineMat);
        this.issOrbitLine.frustumCulled = false;
        this.issOrbitLine.visible = false;
        pivot.add(this.issOrbitLine);

        this.issMarker = new THREE.Mesh(
          new THREE.SphereGeometry(1, 14, 10),
          new THREE.MeshBasicMaterial({
            color: 0x7ef2ff,
            transparent: true,
            opacity: 0.95,
          })
        );
        this.issMarker.visible = false;
        pivot.add(this.issMarker);
      } else {
        let ringPatternTex: THREE.Texture | undefined;
        if (p.ring) {
          ringPatternTex = createRingFallbackPatternTexture(p.seed + 7);
        }
        material = createPlanetMaterial({
          map: fallbackMap,
          roughness: p.roughness,
          normalScale: p.normalScale,
          bumpScale: p.bumpScale,
          displacementScale: p.displacementScale,
          saturation: p.saturation,
          tint: p.tint,
          ringPatternMap: ringPatternTex,
        });
        const isDeferredPlanet = p.id !== 'earth';
        const planetMapDim =
          p.id === 'mars' || p.id === 'jupiter' || p.id === 'saturn' ? 2048 : 1024;
        this.enqueuePlanetTexture(!isDeferredPlanet, () => {
          this.loadTextureAsync(
            p.map,
            true,
            (t) => {
              material.uniforms.uMap.value = t;
              fallbackMap.dispose();
            },
            planetMapDim
          );
        });
        if (p.normalMap) {
          this.enqueuePlanetTexture(!isDeferredPlanet, () => {
            this.loadTextureAsync(
              p.normalMap!,
              false,
              (t) => {
                material.uniforms.uNormalMap.value = t;
                material.uniforms.uHasNormal.value = 1.0;
              },
              planetMapDim
            );
          });
        }
        if (p.bumpMap) {
          this.enqueuePlanetTexture(!isDeferredPlanet, () => {
            this.loadTextureAsync(
              p.bumpMap!,
              false,
              (t) => {
                material.uniforms.uBumpMap.value = t;
                material.uniforms.uHasBump.value = 1.0;
              },
              planetMapDim
            );
          });
        }
        if (p.displacementMap) {
          this.enqueuePlanetTexture(!isDeferredPlanet, () => {
            this.loadTextureAsync(
              p.displacementMap!,
              false,
              (t) => {
                material.uniforms.uDisplacementMap.value = t;
                material.uniforms.uHasDisplacement.value = 1.0;
              },
              planetMapDim
            );
          });
        }
        if (p.id === 'mars') {
          this.marsRoverLayer = new MarsRoverLayer();
          pivot.add(this.marsRoverLayer.group);
        }
      }

      const meshGeo =
        p.id === 'earth' || p.id === 'jupiter'
          ? sphereEarthHigh
          : p.id === 'mars'
            ? sphereMarsHigh
            : sphereHigh;
      const mesh = new THREE.Mesh(meshGeo, material);
      mesh.userData.bodyId = p.id;
      pivot.add(mesh);
      this.selectableMeshes.push(mesh);

      let atmosphereMesh: THREE.Mesh | undefined;
      let atmosphereMaterial: (THREE.Material & { uniforms: Record<string, { value: any }> }) | undefined;
      if (p.atmosphere) {
        atmosphereMaterial = createAtmosphereMaterial(p.atmosphere);
        atmosphereMesh = new THREE.Mesh(p.id === 'earth' ? sphereEarthHigh : sphereMed, atmosphereMaterial);
        atmosphereMesh.scale.setScalar(p.atmosphere.scale);
        if (p.id === 'earth') atmosphereMesh.renderOrder = 16;
        pivot.add(atmosphereMesh);
      }

      let ringMesh: THREE.Mesh | undefined;
      let ringHolder: THREE.Group | undefined;
      let ringMaterial: (THREE.Material & { uniforms: Record<string, { value: any }> }) | undefined;
      if (p.ring) {
        const ringGeo = new THREE.RingGeometry(p.ring.innerRatio, p.ring.outerRatio, 160, 1);
        const pos = ringGeo.attributes.position;
        const uv = ringGeo.attributes.uv;
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          const r = v.length();
          uv.setXY(i, (r - p.ring.innerRatio) / (p.ring.outerRatio - p.ring.innerRatio), 0.5);
        }
        uv.needsUpdate = true;

        const colorFallback = createRingFallbackColorTexture(p.ring.fallbackStops, p.seed + 3);
        const patternFallback =
          (material.uniforms.uRingPatternMap?.value as THREE.Texture | undefined) ??
          createRingFallbackPatternTexture(p.seed + 7);

        ringMaterial = createRingMaterial({
          colorMap: colorFallback,
          patternMap: patternFallback,
          opacity: p.ring.opacity,
        });

        this.enqueuePlanetTexture(p.id === 'earth', () => {
          this.loadTextureAsync(p.ring!.colorMap, true, (t) => {
            t.wrapS = THREE.ClampToEdgeWrapping;
            ringMaterial!.uniforms.uColorMap.value = t;
            if (!p.ring!.patternMap) {
              ringMaterial!.uniforms.uPatternMap.value = t;
              if (material.uniforms.uRingPatternMap) {
                material.uniforms.uRingPatternMap.value = t;
              }
            }
            colorFallback.dispose();
          });
        });

        if (p.ring.patternMap) {
          this.enqueuePlanetTexture(p.id === 'earth', () => {
            this.loadTextureAsync(p.ring!.patternMap!, false, (t) => {
              t.wrapS = THREE.ClampToEdgeWrapping;
              ringMaterial!.uniforms.uPatternMap.value = t;
              if (material.uniforms.uRingPatternMap) {
                material.uniforms.uRingPatternMap.value = t;
              }
              patternFallback.dispose();
            });
          });
        }

        ringMesh = new THREE.Mesh(ringGeo, ringMaterial);
        ringMesh.rotation.x = -Math.PI / 2;
        ringHolder = new THREE.Group();
        ringHolder.add(ringMesh);
        pivot.add(ringHolder);
      }

      // Orbit Ellipse with vertex-color trail
      const segs = 256;
      const orbitGeo = new THREE.BufferGeometry();
      orbitGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((segs + 1) * 3), 3));
      orbitGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array((segs + 1) * 3), 3));
      const baseCol = new THREE.Color(p.orbitColor);
      const colArr = orbitGeo.attributes.color.array as Float32Array;
      for (let i = 0; i <= segs; i++) {
        const fade = 0.16 + 0.84 * Math.pow(i / segs, 2.2);
        colArr[i * 3] = baseCol.r * fade;
        colArr[i * 3 + 1] = baseCol.g * fade;
        colArr[i * 3 + 2] = baseCol.b * fade;
      }
      const orbitLine = new THREE.Line(
        orbitGeo,
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      orbitLine.frustumCulled = false;
      this.orbitsGroup.add(orbitLine);

      const planetHandle: SceneBodyHandle = {
        id: p.id,
        name: p.name,
        kind: 'planet',
        planetDef: p,
        pivot,
        mesh,
        cloudMesh,
        atmosphereMesh,
        ringMesh,
        ringHolder,
        material,
        cloudMaterial,
        atmosphereMaterial,
        ringMaterial,
        vrLabelSprite: undefined,
        worldPos: vec3d(0, 0, 0),
        currentRadius: p.artisticRadius,
        equatorQuat: new THREE.Quaternion(),
        orbitLine,
      };
      this.bodies.push(planetHandle);
      this.bodyById.set(p.id, planetHandle);

      // Moons
      for (const m of p.moons) {
        const mPivot = new THREE.Group();
        mPivot.name = `Moon_${m.id}`;
        this.solarRoot.add(mPivot);

        const specialTex = !m.map ? createSpecialMoonTexture(m.id) : null;
        const mFallback =
          specialTex ??
          createPlanetFallbackTexture({
            stops: [
              [0, '#4a443e'],
              [0.5, m.color],
              [1, '#f0ece6'],
            ],
            seed: m.seed,
            octaves: 3,
          });
        const mMat = createPlanetMaterial({
          map: mFallback,
          roughness: m.roughness ?? 0.94,
          normalScale: m.normalScale,
          displacementScale: m.displacementScale,
          saturation: m.saturation,
          tint: m.tint,
        });
        if (m.map) {
          this.enqueuePlanetTexture(m.id === 'moon', () => {
            this.loadTextureAsync(
              m.map!,
              true,
              (t) => {
                mMat.uniforms.uMap.value = t;
                mFallback.dispose();
              },
              m.id === 'moon' ? 4096 : 512
            );
          });
        }
        if (m.normalMap) {
          this.enqueuePlanetTexture(m.id === 'moon', () => {
            this.loadTextureAsync(
              m.normalMap!,
              false,
              (t) => {
                mMat.uniforms.uNormalMap.value = t;
                mMat.uniforms.uHasNormal.value = 1.0;
              },
              m.id === 'moon' ? 2048 : 512
            );
          });
        }
        if (m.displacementMap) {
          this.enqueuePlanetTexture(m.id === 'moon', () => {
            this.loadTextureAsync(
              m.displacementMap!,
              false,
              (t) => {
                mMat.uniforms.uDisplacementMap.value = t;
                mMat.uniforms.uHasDisplacement.value = 1.0;
              },
              m.id === 'moon' ? 1024 : 512
            );
          });
        }

        const mMesh = new THREE.Mesh(m.id === 'moon' ? this.sphereMoonLow : sphereMoon, mMat);
        mMesh.userData.bodyId = m.id;
        mPivot.add(mMesh);
        this.selectableMeshes.push(mMesh);

        if (m.id === 'moon') {
          this.lunarSitesLayer = new LunarSitesLayer();
          mPivot.add(this.lunarSitesLayer.group);
        }

        // Io volcanic hotspots & Enceladus south-pole geyser plume
        if (m.id === 'io') {
          this.ioHotspotGroup = new THREE.Group();
          const spotGeo = new THREE.SphereGeometry(0.036, 8, 8);
          const spotMat = new THREE.MeshBasicMaterial({
            color: 0xff6b22,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            toneMapped: false,
          });
          for (const [hx, hy, hz] of [
            [0.85, 0.25, 0.45],
            [-0.45, -0.35, 0.82],
            [0.15, 0.72, -0.68],
            [-0.78, 0.12, -0.61],
          ]) {
            const sp = new THREE.Mesh(spotGeo, spotMat);
            sp.position.set(hx, hy, hz).normalize().multiplyScalar(1.004);
            this.ioHotspotGroup.add(sp);
          }
          mPivot.add(this.ioHotspotGroup);
        } else if (m.id === 'enceladus') {
          const uTime = uniform(0);
          const uOpacity = uniform(0.62);
          const plumeMat = new MeshBasicNodeMaterial({
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
          });
          const vUv = uv();
          const axial = pow(clamp(float(1.0).sub(vUv.y), 0.0, 1.0), 1.5).mul(smoothstep(0.0, 0.15, vUv.y));
          const jet = float(0.55).add(sin(vUv.x.mul(24.0).add(uTime.mul(2.5))).mul(0.45));
          const alpha = axial.mul(jet).mul(uOpacity);
          plumeMat.colorNode = vec3(0.75, 0.92, 1.0).mul(alpha);
          plumeMat.opacityNode = alpha;
          this.enceladusPlumeMat = attachUniforms(plumeMat, { uTime, uOpacity });
          const plumeGeo = new THREE.ConeGeometry(0.45, 1.35, 20, 1, true);
          plumeGeo.translate(0, -1.67, 0);
          plumeGeo.rotateX(Math.PI);
          this.enceladusPlumeMesh = new THREE.Mesh(plumeGeo, this.enceladusPlumeMat);
          mPivot.add(this.enceladusPlumeMesh);
        }

        let mAtmoMesh: THREE.Mesh | undefined;
        let mAtmoMat: (THREE.Material & { uniforms: Record<string, { value: any }> }) | undefined;
        if (m.atmosphere) {
          mAtmoMat = createAtmosphereMaterial(m.atmosphere);
          mAtmoMesh = new THREE.Mesh(sphereMoon, mAtmoMat);
          mAtmoMesh.scale.setScalar(m.atmosphere.scale);
          mPivot.add(mAtmoMesh);
        }

        const moonHandle: SceneBodyHandle = {
          id: m.id,
          name: m.name,
          kind: 'moon',
          parentId: p.id,
          planetDef: p,
          moonDef: m,
          pivot: mPivot,
          mesh: mMesh,
          atmosphereMesh: mAtmoMesh,
          material: mMat,
          atmosphereMaterial: mAtmoMat,
          vrLabelSprite: undefined,
          worldPos: vec3d(0, 0, 0),
          currentRadius: m.artisticRadius,
          equatorQuat: new THREE.Quaternion(),
          moonOffsetAU: vec3d(0, 0, 0),
        };
        this.bodies.push(moonHandle);
        this.bodyById.set(m.id, moonHandle);
      }
    }
    this.scheduleDeferredTextures(400);
  }

  public setOrbitsVisible(v: boolean): void {
    this.orbitsVisible = v;
    this.orbitsGroup.visible = v;
  }

  public prewarmEarthLocation(latDeg: number, lonDeg: number): void {
    this.earthTileLayer?.prewarmLocation(latDeg, lonDeg);
  }

  public pumpEarthTilePrewarm(limit = 6): void {
    this.earthTileLayer?.pumpPrewarmUploads(limit);
  }

  public setEarthMapStyle(style: EarthMapStyle): void {
    this.earthTileLayer?.setMapStyle(style);
  }

  public getEarthMapStyle(): EarthMapStyle {
    return this.earthTileLayer?.getMapStyle() ?? 'hybrid';
  }

  public lockStartupIssOrbit(): void {
    this.startupIssFrozen = true;
  }

  public whenEarthTexturesReady(): Promise<void> {
    return Promise.all(this.earthTexturePromises).then(() => undefined);
  }

  public prewarmSpacecraft(ids: SpacecraftId[]): Promise<void> {
    return this.spacecraftLayer.prewarmModels(ids);
  }

  public setVrLabelsVisible(v: boolean): void {
    this.vrLabelsVisible = v;
    for (const b of this.bodies) {
      if (v && !b.vrLabelSprite) {
        b.vrLabelSprite = createVrLabelSprite(b.name);
        this.vrLabelsGroup.add(b.vrLabelSprite);
      }
      if (b.vrLabelSprite) {
        b.vrLabelSprite.visible = v;
      }
    }
  }

  public setXrPerformanceMode(inXr: boolean): void {
    this.asteroidBelt.setXrPerformanceMode(inXr);
    this.setVrLabelsVisible(inXr);
  }

  public updateHostBodyOnly(bodyId: 'earth' | 'mars' | 'moon', simDate: Date): void {
    this.lastSimDate = simDate;
    this.lastEphemerisMs = -Infinity;
    if (bodyId === 'moon') return;
    const b = this.bodyById.get(bodyId);
    if (!b || !b.planetDef) return;
    const ms = simDate.getTime();
    let eph = this.cachedHostEph;
    if (!eph || this.lastHostBodyId !== bodyId || Math.abs(ms - this.lastHostEphMs) >= 200) {
      eph = getPlanetEphemeris(b.planetDef.body, simDate);
      this.cachedHostEph = eph;
      this.lastHostEphMs = ms;
      this.lastHostBodyId = bodyId;
    }
    b.equatorQuat.copy(eph.equatorQuaternion);
    b.mesh.quaternion.copy(eph.bodyQuaternion);
    if (bodyId === 'mars') {
      this.solarSceneSyncMarsSpin(b);
    } else if (bodyId === 'earth') {
      this.earthTileLayer?.pumpPrewarmUploads(4);
    }
  }

  private solarSceneSyncMarsSpin(b: SceneBodyHandle): void {
    if (Math.abs(this.marsShowcaseSpinOffsetRad) > 1e-5) {
      this.tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.marsShowcaseSpinOffsetRad);
      b.mesh.quaternion.multiply(this.tmpQuat);
    }
  }

  public update(
    simDate: Date,
    elapsedSec: number,
    dt: number,
    timeFactor: number,
    scaleSystem: ScaleSystem,
    cameraWorldPos: THREE.Vector3,
    focusedId: string | null,
    paused = false,
    issDate?: Date,
    cameraForwardDir?: THREE.Vector3
  ): void {
    this.lastSimDate = simDate;
    // 1. Update Sun animation & scale (gently slimmer in overview, exact 1:1 in true-1to1/lineup)
    const sunFactor = 0.65 + 0.35 * Math.max(scaleSystem.scaleT, scaleSystem.lineupMix);
    const sunRadius = SUN_SCENE_RADIUS * sunFactor;
    const sunBody = this.bodyById.get('sun');
    if (sunBody) sunBody.currentRadius = sunRadius;
    this.sunMesh.scale.setScalar(sunRadius);
    this.coronaPlane.scale.setScalar(sunRadius * 3.6);
    this.sunProminenceGroup.scale.setScalar(sunFactor);
    this.sunMaterial.uniforms.uTime.value = elapsedSec;
    this.coronaMaterial.uniforms.uTime.value = elapsedSec;

    if (!paused && dt > 0) {
      const cloudSpeed = 0.000095 + Math.min(0.012, Math.log10(Math.max(1, timeFactor)) * 0.0022);
      this.earthCloudPhase = (this.earthCloudPhase + dt * cloudSpeed) % 1000;
    }

    // 2. Compute all planetary Float64 ephemerides & scaled world positions
    const scaleHash = `${scaleSystem.mode}:${scaleSystem.scaleT.toFixed(4)}:${scaleSystem.lineupMix.toFixed(4)}`;
    const scaleChanged = scaleHash !== this.lastScaleHash;
    if (scaleChanged) {
      this.lastScaleHash = scaleHash;
      this.asteroidBelt.layout(scaleSystem);
    }

    const rebuildOrbits =
      scaleChanged || Math.abs(simDate.getTime() - this.lastOrbitBuildMs) > DAY_MS;
    const refreshEph =
      scaleChanged || Math.abs(simDate.getTime() - this.lastEphemerisMs) >= 90;

    let jupMoonsCache: ReturnType<typeof getGalileanMoonsAU> | null = null;
    let earthMoonOffsetAU: Vec3D | null = null;

    for (const b of this.bodies) {
      if (b.kind === 'planet' && b.planetDef) {
        const p = b.planetDef;
        let eph = !refreshEph ? this.cachedEphemeris.get(p.id) : undefined;
        if (!eph) {
          eph = getPlanetEphemeris(p.body, simDate);
          this.cachedEphemeris.set(p.id, eph);
        }
        b.equatorQuat.copy(eph.equatorQuaternion);
        b.currentRadius = scaleSystem.getPlanetRadius(p);

        scaleSystem.mapPlanetPosition(p, eph.posAU, b.worldPos);

        // Apply exact IAU WGCCRE 2015 axial tilt + Greenwich prime meridian spin
        b.mesh.quaternion.copy(eph.bodyQuaternion);
        if (p.id === 'mars' && Math.abs(this.marsShowcaseSpinOffsetRad) > 1e-5) {
          this.tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.marsShowcaseSpinOffsetRad);
          b.mesh.quaternion.multiply(this.tmpQuat);
        }
        b.mesh.scale.setScalar(b.currentRadius);

        if (p.id === 'mars' && this.marsRoverLayer) {
          this.marsRoverLayer.group.quaternion.copy(b.mesh.quaternion);
          this.marsRoverLayer.group.scale.setScalar(b.currentRadius);
        }

        if (b.atmosphereMesh) {
          b.atmosphereMesh.scale.setScalar(b.currentRadius * (p.atmosphere?.scale ?? 1.03));
        }
        if (b.ringHolder) {
          b.ringHolder.quaternion.copy(eph.equatorQuaternion);
          b.ringHolder.scale.setScalar(b.currentRadius);
        }

        // Living 3D cloud shell & ISS orbital tracking on Earth
        if (p.id === 'earth') {
          b.material.uniforms.uCloudPhase.value = this.earthCloudPhase;
          const relCamX = cameraWorldPos.x - (b.worldPos.x - this.originWorldPos.x);
          const relCamY = cameraWorldPos.y - (b.worldPos.y - this.originWorldPos.y);
          const relCamZ = cameraWorldPos.z - (b.worldPos.z - this.originWorldPos.z);
          const camDistEarth = Math.hypot(relCamX, relCamY, relCamZ);
          const distRatio = camDistEarth / Math.max(0.01, b.currentRadius);
          const farBlend = THREE.MathUtils.smoothstep(distRatio, 2.2, 4.5);
          const targetCloudScale = THREE.MathUtils.lerp(1.00068, 1.0012, farBlend);
          if (dt > 0) {
            this.earthCloudScale +=
              (targetCloudScale - this.earthCloudScale) * (1 - Math.exp(-3.5 * Math.min(dt, 0.1)));
          } else {
            this.earthCloudScale = targetCloudScale;
          }
          if (b.cloudMesh && b.cloudMaterial) {
            b.cloudMesh.quaternion.copy(eph.bodyQuaternion);
            b.cloudMesh.scale.setScalar(b.currentRadius * this.earthCloudScale);
            b.cloudMaterial.uniforms.uCloudPhase.value = this.earthCloudPhase;
            const clarFade = 1 - THREE.MathUtils.smoothstep(this.tileOverride?.mapClarity ?? 0, 0.05, 0.55);
            const altFade = this.tileOverride
              ? THREE.MathUtils.smoothstep(this.tileOverride.altitudeKm, 260, 680)
              : 1.0;
            const cloudOp = clarFade * altFade;
            b.cloudMaterial.uniforms.uCloudOpacity.value = cloudOp;
            b.cloudMesh.visible = cloudOp > 0.005;
          }
          if (b.atmosphereMesh && b.atmosphereMaterial && p.atmosphere) {
            const atmosAltFade = this.tileOverride
              ? THREE.MathUtils.smoothstep(this.tileOverride.altitudeKm, 18, 175)
              : 1.0;
            b.atmosphereMaterial.uniforms.uIntensity.value = p.atmosphere.intensity * atmosAltFade;
            b.atmosphereMesh.visible = atmosAltFade > 0.005;
          }
          if (this.earthTileLayer) {
            this.earthTileLayer.group.quaternion.copy(eph.bodyQuaternion);
            this.earthTileLayer.group.scale.setScalar(b.currentRadius);
          }
          if (this.earthAuroraMesh && this.earthAuroraMat) {
            const showAurora = !(this.tileOverride && this.tileOverride.altitudeKm < 60) && distRatio < 18;
            this.earthAuroraMesh.visible = showAurora;
            if (showAurora) {
              this.earthAuroraMesh.quaternion.copy(eph.bodyQuaternion);
              this.earthAuroraMesh.scale.setScalar(b.currentRadius * 1.0065);
              this.earthAuroraMat.uniforms.uTime.value = elapsedSec;
              this.earthAuroraMat.uniforms.uOpacity.value = 0.9;
            }
          }

          if (focusedId === 'earth' || this.issOrbitActive) {
            const effIssDate = issDate ?? simDate;
            const sunDirFromEarth = this.tmpV1
              .set(-b.worldPos.x, -b.worldPos.y, -b.worldPos.z)
              .normalize();
            const issState = computeIssState(
              this.issElements,
              effIssDate,
              eph.bodyQuaternion,
              this.issOverrides,
              sunDirFromEarth
            );
            this.latestIssState = issState;

            if (this.issOrbitLine) {
              const showTrack =
                this.orbitsVisible && !this.issOrbitActive && !this.tileOverride && scaleSystem.lineupMix < 0.08;
              this.issOrbitLine.visible = showTrack;
              if (showTrack) {
                (this.issOrbitLine.material as THREE.LineBasicMaterial).opacity = 0.45;
                const effMs = effIssDate.getTime();
                const trackKey = `${this.issOverrides.inclinationDeg ?? ''}|${this.issOverrides.altitudeKm ?? ''}|${this.issOverrides.phaseOffsetDeg ?? ''}|${b.currentRadius.toFixed(4)}`;
                if (
                  trackKey !== this.lastIssTrackKey ||
                  Math.abs(effMs - this.lastIssTrackMs) >= 30_000
                ) {
                  this.lastIssTrackKey = trackKey;
                  this.lastIssTrackMs = effMs;
                  const posAttr = this.issOrbitLine.geometry.attributes.position;
                  const arr = posAttr.array as Float32Array;
                  computeIssOrbitTrackPoints(
                    this.issElements,
                    effIssDate,
                    eph.bodyQuaternion,
                    this.issOverrides,
                    b.currentRadius,
                    128,
                    arr
                  );
                  arr[128 * 3] = arr[0];
                  arr[128 * 3 + 1] = arr[1];
                  arr[128 * 3 + 2] = arr[2];
                  posAttr.needsUpdate = true;
                }
              }
            }

            if (this.issMarker) {
              this.issMarker.visible = false;
            }
          } else {
            if (this.issOrbitLine) this.issOrbitLine.visible = false;
            if (this.issMarker) this.issMarker.visible = false;
          }
        }

        if (rebuildOrbits && b.orbitLine) {
          if (!b.orbitPointsAU || Math.abs(simDate.getTime() - this.lastOrbitBuildMs) > DAY_MS) {
            b.orbitPointsAU = getOrbitPointsAU(p.body, simDate, 256);
          }
          const arr = b.orbitLine.geometry.attributes.position.array as Float32Array;
          const tmp = vec3d();
          for (let i = 0; i < b.orbitPointsAU.length; i++) {
            scaleSystem.mapPlanetPosition(p, b.orbitPointsAU[i], tmp);
            arr[i * 3] = tmp.x;
            arr[i * 3 + 1] = tmp.y;
            arr[i * 3 + 2] = tmp.z;
          }
          b.orbitLine.geometry.attributes.position.needsUpdate = true;
        }
      }
    }

    if (rebuildOrbits) {
      this.lastOrbitBuildMs = simDate.getTime();
    }

    const targetMoonStretch =
      this.issOrbitActive ? 2.2 : focusedId === 'earth' || focusedId === 'moon' ? 1.45 : 1.0;
    if (dt > 0) {
      this.moonFocusStretch +=
        (targetMoonStretch - this.moonFocusStretch) * (1 - Math.exp(-3.5 * Math.min(dt, 0.1)));
    }
    const moonStretchWeight =
      scaleSystem.mode === 'overview'
        ? Math.max(0, (1 - scaleSystem.scaleT) * (1 - scaleSystem.lineupMix))
        : 0;
    const moonStretch = 1 + (this.moonFocusStretch - 1) * moonStretchWeight;

    // 3. Moons (after parents so worldPos & equatorQuat are ready)
    for (const b of this.bodies) {
      if (b.kind === 'moon' && b.moonDef && b.planetDef && b.parentId) {
        const parent = this.bodyById.get(b.parentId)!;
        const m = b.moonDef;

        let offsetAU: Vec3D;
        if (!refreshEph && b.moonOffsetAU) {
          offsetAU = b.moonOffsetAU;
        } else if (m.source === 'geomoon') {
          if (!earthMoonOffsetAU) earthMoonOffsetAU = getMoonPositionAU(simDate);
          offsetAU = earthMoonOffsetAU;
        } else if (m.source === 'jupitermoons') {
          if (!jupMoonsCache) jupMoonsCache = getGalileanMoonsAU(simDate);
          offsetAU = jupMoonsCache[m.id as keyof typeof jupMoonsCache];
        } else {
          offsetAU = getKeplerMoonOffsetAU(m, simDate, parent.equatorQuat);
        }

        b.moonOffsetAU = offsetAU;
        const mappedOffset = scaleSystem.mapMoonOffset(m, b.planetDef, offsetAU);
        if (m.id === 'moon' && moonStretch !== 1) {
          mappedOffset.x *= moonStretch;
          mappedOffset.y *= moonStretch;
          mappedOffset.z *= moonStretch;
        }
        add3D(parent.worldPos, mappedOffset, b.worldPos);

        b.currentRadius = scaleSystem.getMoonRadius(m, b.planetDef);
        b.mesh.scale.setScalar(b.currentRadius);
        if (b.atmosphereMesh && m.atmosphere) {
          b.atmosphereMesh.scale.setScalar(b.currentRadius * m.atmosphere.scale);
        }

        // Tidally locked orientation: face parent planet (+X prime meridian faces parent)
        const toParent = this.tmpV1.set(-mappedOffset.x, -mappedOffset.y, -mappedOffset.z);
        if (toParent.lengthSq() > 1e-8) {
          toParent.normalize();
          const up = this.tmpV2.set(0, 1, 0).applyQuaternion(parent.equatorQuat).normalize();
          this.tmpAxisZ.crossVectors(toParent, up).normalize();
          this.tmpAxisY.crossVectors(this.tmpAxisZ, toParent).normalize();
          this.tmpMoonMat.makeBasis(toParent, this.tmpAxisY, this.tmpAxisZ);
          b.mesh.quaternion.setFromRotationMatrix(this.tmpMoonMat);
        }
        if (m.id === 'moon' && this.lunarSitesLayer) {
          this.lunarSitesLayer.group.quaternion.copy(b.mesh.quaternion);
          this.lunarSitesLayer.group.scale.setScalar(b.currentRadius);
        }
        if (m.id === 'io' && this.ioHotspotGroup) {
          const distIo = Math.hypot(
            cameraWorldPos.x - (b.worldPos.x - this.originWorldPos.x),
            cameraWorldPos.y - (b.worldPos.y - this.originWorldPos.y),
            cameraWorldPos.z - (b.worldPos.z - this.originWorldPos.z)
          );
          const showIo = distIo < b.currentRadius * 35;
          this.ioHotspotGroup.visible = showIo;
          if (showIo) {
            this.ioHotspotGroup.quaternion.copy(b.mesh.quaternion);
            this.ioHotspotGroup.scale.setScalar(b.currentRadius);
          }
        } else if (m.id === 'enceladus' && this.enceladusPlumeMesh && this.enceladusPlumeMat) {
          const distEnc = Math.hypot(
            cameraWorldPos.x - (b.worldPos.x - this.originWorldPos.x),
            cameraWorldPos.y - (b.worldPos.y - this.originWorldPos.y),
            cameraWorldPos.z - (b.worldPos.z - this.originWorldPos.z)
          );
          const showEnc = distEnc < b.currentRadius * 35;
          this.enceladusPlumeMesh.visible = showEnc;
          if (showEnc) {
            this.enceladusPlumeMesh.quaternion.copy(b.mesh.quaternion);
            this.enceladusPlumeMesh.scale.setScalar(b.currentRadius);
            this.enceladusPlumeMat.uniforms.uTime.value = elapsedSec;
          }
        }
      }
    }
    if (refreshEph) {
      this.lastEphemerisMs = simDate.getTime();
    }

    // 4. Precompute Didymos, Comet, Exotics & Spacecraft positions so Floating Origin can lock onto them cleanly
    this.detailAsteroid.computeWorldPos(simDate, scaleSystem);
    this.comet.computeWorldPos(simDate, scaleSystem);
    this.dwarfExoticLayer.computeWorldPositions(simDate, scaleSystem);
    const earth = this.bodyById.get('earth')!;
    const moon = this.bodyById.get('moon');
    const moonDef = PLANETS[2].moons[0];
    const moonNominalDist =
      scaleSystem.mode === 'true-distances'
        ? (moonDef.realSemiMajorKm / AU_KM) * AU_UNITS
        : geoLerp(moonDef.artisticDistance, (moonDef.realSemiMajorKm / AU_KM) * AU_UNITS, scaleSystem.scaleT);
    const moonOrbitRadius = moon
      ? Math.max(
          moonNominalDist,
          Math.hypot(moon.worldPos.x - earth.worldPos.x, moon.worldPos.y - earth.worldPos.y, moon.worldPos.z - earth.worldPos.z)
        )
      : moonNominalDist;
    const jupiter = this.bodyById.get('jupiter')!;
    const europa = this.bodyById.get('europa');
    const neptune = this.bodyById.get('neptune')!;
    const scRefs = {
      simDate,
      earthBodyQuat: earth.mesh.quaternion,
      earthWorldPos: earth.worldPos,
      earthRadius: earth.currentRadius,
      earthDistAU: this.cachedEphemeris.get('earth')?.distAU ?? 1,
      moonOrbitRadius,
      issUnitDirScene: this.latestIssState?.unitDirScene ?? null,
      issVelocityDirScene: this.latestIssState?.velocityDirScene ?? null,
      issRadiusRatio: this.latestIssState?.radiusRatio,
      issOrbitActive: this.issOrbitActive,
      didymosWorldPos: this.detailAsteroid.worldPos,
      jupiterWorldPos: jupiter.worldPos,
      jupiterRadius: jupiter.currentRadius,
      europaWorldPos: europa?.worldPos,
      neptuneWorldPos: neptune.worldPos,
    };

    // Floating Origin: anchor focused body, Didymos, Comet, L2, spacecraft, or Sun near (0,0,0) inside solarRoot
    let spacecraftPosReady = false;
    if (focusedId === 'didymos') {
      this.originWorldPos.x = this.detailAsteroid.worldPos.x;
      this.originWorldPos.y = this.detailAsteroid.worldPos.y;
      this.originWorldPos.z = this.detailAsteroid.worldPos.z;
    } else if (focusedId === 'comet') {
      this.originWorldPos.x = this.comet.worldPos.x;
      this.originWorldPos.y = this.comet.worldPos.y;
      this.originWorldPos.z = this.comet.worldPos.z;
    } else if (focusedId === 'l2') {
      this.spacecraftLayer.computeWorldPositions(elapsedSec, scaleSystem, scRefs);
      spacecraftPosReady = true;
      this.originWorldPos.x = this.spacecraftLayer.l2CenterWorldPos.x;
      this.originWorldPos.y = this.spacecraftLayer.l2CenterWorldPos.y;
      this.originWorldPos.z = this.spacecraftLayer.l2CenterWorldPos.z;
    } else if (focusedId?.startsWith('exotic:')) {
      const exHandle = this.dwarfExoticLayer.byId.get(focusedId.slice(7));
      if (exHandle) {
        this.originWorldPos.x = exHandle.worldPos.x;
        this.originWorldPos.y = exHandle.worldPos.y;
        this.originWorldPos.z = exHandle.worldPos.z;
      }
    } else if (focusedId?.startsWith('sc:')) {
      this.spacecraftLayer.computeWorldPositions(elapsedSec, scaleSystem, scRefs);
      spacecraftPosReady = true;
      const scHandle = this.spacecraftLayer.byId.get(focusedId.slice(3));
      if (scHandle) {
        this.originWorldPos.x = scHandle.worldPos.x;
        this.originWorldPos.y = scHandle.worldPos.y;
        this.originWorldPos.z = scHandle.worldPos.z;
      }
    } else if (focusedId) {
      const targetBody = this.bodyById.get(focusedId);
      if (targetBody) {
        this.originWorldPos.x = targetBody.worldPos.x;
        this.originWorldPos.y = targetBody.worldPos.y;
        this.originWorldPos.z = targetBody.worldPos.z;
      }
    } else if (scaleSystem.mode === 'lineup') {
      // Center lineup nicely in front of camera
      this.originWorldPos.x = 12;
      this.originWorldPos.y = 0;
      this.originWorldPos.z = 0;
    } else {
      this.originWorldPos.x = 0;
      this.originWorldPos.y = 0;
      this.originWorldPos.z = 0;
    }

    // Apply Floating Origin relative positions to all Three.js objects inside solarRoot
    const rel = vec3d();
    for (const b of this.bodies) {
      sub3D(b.worldPos, this.originWorldPos, rel);
      b.pivot.position.set(rel.x, rel.y, rel.z);

      if (b.vrLabelSprite) {
        b.vrLabelSprite.visible = this.vrLabelsVisible;
        if (this.vrLabelsVisible) {
          b.vrLabelSprite.position.set(rel.x, rel.y + b.currentRadius * 1.45 + 0.35, rel.z);
        }
      }
    }

    // Shift orbit lines and asteroid belt by -originWorldPos
    this.orbitsGroup.visible = this.orbitsVisible && scaleSystem.lineupMix < 0.08;
    this.orbitsGroup.position.set(-this.originWorldPos.x, -this.originWorldPos.y, -this.originWorldPos.z);
    this.asteroidBelt.group.position.set(
      -this.originWorldPos.x,
      -this.originWorldPos.y,
      -this.originWorldPos.z
    );

    const simDays = (simDate.getTime() - Date.UTC(2000, 0, 1, 12, 0, 0)) / DAY_MS;
    const focusBody = focusedId ? this.bodyById.get(focusedId) : null;
    const camDistFocus = focusBody
      ? Math.hypot(
          cameraWorldPos.x - (focusBody.worldPos.x - this.originWorldPos.x),
          cameraWorldPos.y - (focusBody.worldPos.y - this.originWorldPos.y),
          cameraWorldPos.z - (focusBody.worldPos.z - this.originWorldPos.z)
        )
      : Infinity;
    const nearInnerWorld =
      this.issOrbitActive ||
      (focusBody != null &&
        (focusBody.id === 'earth' ||
          focusBody.id === 'moon' ||
          focusBody.id === 'mars' ||
          focusBody.id === 'mercury' ||
          focusBody.id === 'venus') &&
        camDistFocus < focusBody.currentRadius * 4.5);
    this.asteroidBelt.setLodRatio(nearInnerWorld ? 0.25 : 1.0);
    this.asteroidBelt.update(simDays, this.sunGroup.position);

    // Light pulse update
    const earthRel = sub3D(earth.worldPos, this.originWorldPos);
    const sunRel = sub3D(this.bodyById.get('sun')!.worldPos, this.originWorldPos);
    this.lightPulse.update(dt, timeFactor, sunRel, earthRel, sunRadius);

    // 5. Sync world-space shader uniforms (handles WebXR hologram scaling seamlessly!)
    this.solarRoot.updateMatrixWorld(false);
    this.coronaPlane.lookAt(cameraWorldPos);
    this.sunProminenceGroup.rotation.y = elapsedSec * 0.04;
    this.sunMesh.getWorldPosition(this.tmpSunWorld);
    this.detailAsteroid.update(simDate, elapsedSec, scaleSystem, this.originWorldPos, cameraWorldPos, this.tmpSunWorld);
    this.comet.update(simDate, elapsedSec, scaleSystem, this.originWorldPos, cameraWorldPos, this.tmpSunWorld);
    this.dwarfExoticLayer.update(
      elapsedSec,
      this.originWorldPos,
      cameraWorldPos,
      focusedId,
      this.tmpSunWorld,
      scaleSystem,
      this.orbitsVisible
    );
    this.spacecraftLayer.update(elapsedSec, scaleSystem, this.originWorldPos, cameraWorldPos, focusedId, scRefs, spacecraftPosReady);

    // Update Heliopause Shock Boundary
    const helioR = Math.max(118, scaleSystem.getOuterRadius() * 1.44);
    this.heliopauseMesh.position.set(-this.originWorldPos.x, -this.originWorldPos.y, -this.originWorldPos.z);
    this.heliopauseMesh.scale.set(helioR * 1.06, helioR * 0.96, helioR * 1.18);
    const camSunDist = cameraWorldPos.distanceTo(this.heliopauseMesh.position);
    const isOuterProbe = focusedId === 'sc:voyager-1' || focusedId === 'sc:voyager-2';
    const wantHelio = scaleSystem.lineupMix < 0.25 && (isOuterProbe || camSunDist > scaleSystem.getOuterRadius() * 0.72);
    this.heliopauseMesh.visible = wantHelio;
    if (wantHelio) {
      const fade = isOuterProbe ? 0.34 : Math.min(0.28, Math.max(0, (camSunDist - scaleSystem.getOuterRadius() * 0.72) / (helioR * 0.45)) * 0.26);
      this.heliopauseMat.uniforms.uTime.value = elapsedSec;
      this.heliopauseMat.uniforms.uOpacity.value = fade;
    }
    const worldScale = this.solarRoot.getWorldScale(this.tmpV2).x;
    const sunWorldRadius = sunRadius * worldScale;

    const moonHandle = this.bodyById.get('moon');
    const moonWorldPos = this.tmpMoonWorld;
    if (moonHandle) moonHandle.pivot.getWorldPosition(moonWorldPos);

    for (const b of this.bodies) {
      if (b.kind === 'sun') continue;

      b.material.uniforms.uSunPos.value.copy(this.tmpSunWorld);
      b.material.uniforms.uSunRadius.value = sunWorldRadius;
      if (b.material.uniforms.uTime) {
        b.material.uniforms.uTime.value = elapsedSec;
      }

      if (b.atmosphereMaterial) {
        b.atmosphereMaterial.uniforms.uSunPos.value.copy(this.tmpSunWorld);
      }

      if (b.id === 'earth' && this.earthAuroraMat) {
        this.earthAuroraMat.uniforms.uSunPos.value.copy(this.tmpSunWorld);
      }

      if (b.id === 'earth' && moonHandle) {
        const moonWorldRadius = moonHandle.currentRadius * worldScale;
        b.material.uniforms.uMoonPos.value.copy(moonWorldPos);
        b.material.uniforms.uMoonRadius.value = moonWorldRadius;
        if (b.cloudMaterial) {
          b.cloudMaterial.uniforms.uSunPos.value.copy(this.tmpSunWorld);
          b.cloudMaterial.uniforms.uSunRadius.value = sunWorldRadius;
          b.cloudMaterial.uniforms.uMoonPos.value.copy(moonWorldPos);
          b.cloudMaterial.uniforms.uMoonRadius.value = moonWorldRadius;
        }
        if (this.earthTileLayer) {
          if (this.tileOverride) {
            this.earthTileLayer.update(
              dt,
              this.tileOverride.latDeg,
              this.tileOverride.lonDeg,
              this.tileOverride.altitudeKm,
              1,
              this.earthCloudPhase,
              this.tmpSunWorld,
              sunWorldRadius,
              moonWorldPos,
              moonWorldRadius,
              this.tileOverride.mapClarity ?? 0,
              this.tileOverride.labelOpacity
            );
          } else if (this.issOrbitActive && this.latestIssState) {
            let focusLatDeg = this.latestIssState.latitudeDeg;
            let focusLonDeg = this.latestIssState.longitudeDeg;
            let focusAltKm = this.latestIssState.altitudeKm;
            if (cameraForwardDir && b.currentRadius > 0) {
              b.mesh.updateWorldMatrix(true, false);
              b.mesh.getWorldPosition(this.tmpEarthWorld);
              b.mesh.getWorldQuaternion(this.tmpQuat).invert();
              const invRadius = 1 / Math.max(1e-6, b.currentRadius * worldScale);
              this.tmpV1
                .copy(cameraWorldPos)
                .sub(this.tmpEarthWorld)
                .applyQuaternion(this.tmpQuat)
                .multiplyScalar(invRadius);
              this.tmpV2.copy(cameraForwardDir).applyQuaternion(this.tmpQuat).normalize();
              const focus = computeCameraEarthTileFocus(
                [this.tmpV1.x, this.tmpV1.y, this.tmpV1.z],
                [this.tmpV2.x, this.tmpV2.y, this.tmpV2.z],
                focusLatDeg,
                focusLonDeg
              );
              focusLatDeg = focus.latDeg;
              focusLonDeg = focus.lonDeg;
              focusAltKm = focus.effectiveAltKm;
            }
            this.earthTileLayer.update(
              dt,
              focusLatDeg,
              focusLonDeg,
              focusAltKm,
              this.issOverrides.speedMultiplier,
              this.earthCloudPhase,
              this.tmpSunWorld,
              sunWorldRadius,
              moonWorldPos,
              moonWorldRadius
            );
          } else {
            this.earthTileLayer.setVisible(false);
          }
        }
      }

      if (b.id === 'moon') {
        earth.pivot.getWorldPosition(this.tmpEarthWorld);
        b.material.uniforms.uOcc0Pos.value.copy(this.tmpEarthWorld);
        b.material.uniforms.uOcc0Radius.value = earth.currentRadius * worldScale;

        const camDistMoon = cameraWorldPos.distanceTo(moonWorldPos);
        const moonWorldR = b.currentRadius * worldScale;
        const wantHighMoon = camDistMoon < moonWorldR * 7.5;
        const targetMoonGeo = wantHighMoon ? this.sphereMoonHigh : this.sphereMoonLow;
        if (b.mesh.geometry !== targetMoonGeo) {
          b.mesh.geometry = targetMoonGeo;
        }
        if (this.lunarSitesLayer) {
          this.lunarSitesLayer.update(elapsedSec, camDistMoon, moonWorldR);
        }
      }

      if (b.id === 'mars') {
        b.pivot.getWorldPosition(this.tmpMarsWorld);
        const camDistMars = cameraWorldPos.distanceTo(this.tmpMarsWorld);
        const marsWorldR = b.currentRadius * worldScale;
        const wantHighMars = camDistMars < marsWorldR * 6.0;
        const targetGeo = wantHighMars ? this.sphereMarsHigh : this.sphereMarsLow;
        if (b.mesh.geometry !== targetGeo) {
          b.mesh.geometry = targetGeo;
        }
        if (this.marsRoverLayer) {
          this.marsRoverLayer.update(elapsedSec, camDistMars, marsWorldR, this.tmpSunWorld);
        }
      }

      if (b.ringMaterial && b.ringHolder && b.planetDef?.ring) {
        const planetWorldPos = this.tmpPlanetWorld;
        b.pivot.getWorldPosition(planetWorldPos);
        const pWorldRadius = b.currentRadius * worldScale;

        b.ringMaterial.uniforms.uSunPos.value.copy(this.tmpSunWorld);
        b.ringMaterial.uniforms.uSunRadius.value = sunWorldRadius;
        b.ringMaterial.uniforms.uPlanetPos.value.copy(planetWorldPos);
        b.ringMaterial.uniforms.uPlanetRadius.value = pWorldRadius;
        if (b.ringMaterial.uniforms.uTime) {
          b.ringMaterial.uniforms.uTime.value = elapsedSec;
        }

        if (b.material.uniforms.uHasRingShadow) {
          const ringNormal = this.tmpV1.set(0, 1, 0);
          b.ringHolder.getWorldQuaternion(this.tmpQuat);
          ringNormal.applyQuaternion(this.tmpQuat).normalize();
          b.material.uniforms.uRingCenter.value.copy(planetWorldPos);
          b.material.uniforms.uRingNormal.value.copy(ringNormal);
          b.material.uniforms.uRingInner.value = b.planetDef.ring.innerRatio * pWorldRadius;
          b.material.uniforms.uRingOuter.value = b.planetDef.ring.outerRatio * pWorldRadius;
        }
      }
    }
  }
}
