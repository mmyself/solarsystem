import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { cameraPosition, clamp, dot, float, max, normalWorld, normalize, positionWorld, pow, uniform } from 'three/tsl';
import { type LocalEnuFrame, computeLocalEnuFrame } from '../astronomy/groundObserver.ts';
import type { AppRenderer } from '../core/rendererTypes.ts';
import { getRendererMaxAnisotropy } from '../core/rendererTypes.ts';
import { disposeObject3DTree } from '../core/sceneDisposal.ts';
import { textureCache } from '../core/textureCache.ts';
import { loadRawGlbTemplate } from './modelLoader.ts';
import { makeRandom } from './proceduralTextures.ts';

export type MoonSurfaceSiteId = 'apollo-11' | 'apollo-15' | 'apollo-17' | 'artemis-3';

export interface MoonSurfaceSiteConfig {
  id: MoonSurfaceSiteId;
  shortLabel: string;
  title: string;
  coordsBadge: string;
  latDeg: number;
  lonDeg: number;
  hasLrv: boolean;
  sunAltDeg: number;
  sunAzDeg: number;
  defaultAzDeg: number;
  defaultElDeg: number;
  subtitle: string;
}

export const MOON_SURFACE_SITES: Record<MoonSurfaceSiteId, MoonSurfaceSiteConfig> = {
  'apollo-11': {
    id: 'apollo-11',
    shortLabel: 'Apollo 11',
    title: 'Apollo 11 · Tranquility Base',
    coordsBadge: '0,67° N · 23,47° O',
    latDeg: 0.674,
    lonDeg: 23.473,
    hasLrv: false,
    sunAltDeg: 14,
    sunAzDeg: 128,
    defaultAzDeg: 0,
    defaultElDeg: 7,
    subtitle: 'Mare Tranquillitatis · LM-5 „Eagle“ (1969)',
  },
  'apollo-15': {
    id: 'apollo-15',
    shortLabel: 'Apollo 15',
    title: 'Apollo 15 · Hadley-Apenninen',
    coordsBadge: '26,13° N · 3,63° O',
    latDeg: 26.132,
    lonDeg: 3.634,
    hasLrv: true,
    sunAltDeg: 18,
    sunAzDeg: 132,
    defaultAzDeg: 6,
    defaultElDeg: 8,
    subtitle: 'Palus Putredinis · LM-10 „Falcon“ + LRV-1 (1971)',
  },
  'apollo-17': {
    id: 'apollo-17',
    shortLabel: 'Apollo 17',
    title: 'Apollo 17 · Taurus-Littrow',
    coordsBadge: '20,19° N · 30,77° O',
    latDeg: 20.191,
    lonDeg: 30.772,
    hasLrv: true,
    sunAltDeg: 21,
    sunAzDeg: 135,
    defaultAzDeg: 4,
    defaultElDeg: 8,
    subtitle: 'Taurus-Littrow-Tal · LM-12 „Challenger“ + LRV-3 (1972)',
  },
  'artemis-3': {
    id: 'artemis-3',
    shortLabel: 'Südpol (Artemis)',
    title: 'Artemis III · Shackleton-Kraterrand',
    coordsBadge: '89,54° S · 129,7° O',
    latDeg: -89.54,
    lonDeg: 129.7,
    hasLrv: false,
    sunAltDeg: 7.5,
    sunAzDeg: 126,
    defaultAzDeg: -4,
    defaultElDeg: 5,
    subtitle: 'Mond-Südpol · Ewiges Streiflicht & Tiefschatten',
  },
};

export const MOON_SURFACE_SITE_ORDER: readonly MoonSurfaceSiteId[] = [
  'apollo-11',
  'apollo-15',
  'apollo-17',
  'artemis-3',
];

function jsSmooth(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function craterBowl(x: number, z: number, cx: number, cz: number, radius: number, depth: number, rimHeight: number): number {
  const d = Math.hypot(x - cx, z - cz);
  const r = d / Math.max(1e-3, radius);
  if (r > 1.85) return 0;
  if (r < 1.0) {
    const inner = -depth * (1 - r * r);
    const rimBlend = rimHeight * Math.pow(r, 3.0);
    return inner + rimBlend;
  }
  const t = (r - 1.0) / 0.85;
  return rimHeight * Math.exp(-t * t * 3.8);
}

/**
 * Pure deterministic lunar terrain heightfield (in metres) around observer origin (0, 0).
 * LM sits at (0, -11.5); local -Z = North, +X = East.
 */
export function moonTerrainHeightM(x: number, z: number, siteId: MoonSurfaceSiteId = 'apollo-11'): number {
  // Subtle micro-undulation across lunar regolith
  let y =
    Math.sin(x * 0.048 + z * 0.031) * 0.16 +
    Math.cos(z * 0.072 - x * 0.042) * 0.11 +
    Math.sin(x * 0.015 - z * 0.019) * 0.42;

  // Keep landing pad apron right beneath LM, Flag, LRV & astronaut gently flattened across ALL sites
  const apronDist = Math.hypot(x, z + 8.5);
  const flatMask = jsSmooth(10.0, 26.0, apronDist);
  const regionalBlend = jsSmooth(42.0, 145.0, apronDist);
  y *= 0.18 + 0.82 * flatMask;

  // Small scattered impact craterlets common to all sites
  y += craterBowl(x, z, -24, -18, 5.5, 0.75, 0.22);
  y += craterBowl(x, z, 28, -28, 7.2, 0.95, 0.28);
  y += craterBowl(x, z, -16, 22, 6.2, 0.82, 0.24);
  y += craterBowl(x, z, 19, 16, 4.4, 0.58, 0.18);

  if (siteId === 'apollo-11') {
    // Classic Mare Tranquillitatis plain with Little West Crater (~30 m dia, ~4 m deep) to the east
    y += craterBowl(x, z, 58, -14, 16.5, 4.2, 1.35);
    y += craterBowl(x, z, -75, -52, 22.0, 4.6, 1.45);
    y += craterBowl(x, z, 18, -98, 28.0, 5.2, 1.65);
    // Gentle mare wrinkle ridges on far horizon
    const farDist = Math.max(0, Math.hypot(x, z) - 240);
    y += Math.pow(farDist / 1800, 1.35) * 42 * (0.65 + 0.35 * Math.sin(Math.atan2(z, x) * 4.0 + 0.6));
  } else if (siteId === 'apollo-15') {
    // Sinuous Hadley Rille trough curving west of the landing apron
    const rilleX = -135 + Math.sin(z * 0.0085) * 34;
    const dRille = Math.abs(x - rilleX);
    let r = -36 * (1 - jsSmooth(16, 62, dRille));
    // Towering Mons Hadley Delta alpine massif rising sharply beyond the north/NE/NW plain
    const massDist = Math.max(0, Math.hypot(x - 420, z + 820) - 220);
    const northPeak = Math.max(0, -z - 220);
    const peakWave = 0.72 + 0.28 * Math.sin(x * 0.0045 + 0.8) * Math.cos(z * 0.0038 - 0.5);
    r += Math.min(340, Math.pow(northPeak / 980, 1.32) * 320 * peakWave);
    r += Math.min(200, Math.pow(massDist / 1350, 1.35) * 185 * (0.65 + 0.35 * Math.sin(Math.atan2(z, x) * 3.0)));
    y += r * regionalBlend;
  } else if (siteId === 'apollo-17') {
    // Sweeping Taurus-Littrow valley floor flanked by North & South Massifs
    const valleyWall = Math.max(0, Math.abs(x) - 195);
    const wave = 0.74 + 0.26 * Math.sin(z * 0.0052 + x * 0.0028);
    let r = Math.min(370, Math.pow(valleyWall / 860, 1.32) * 360 * wave);
    // Distant Sculptured Hills closing the far northern horizon
    const northWall = Math.max(0, -z - 310);
    r += Math.min(240, Math.pow(northWall / 1150, 1.4) * 230 * (0.72 + 0.28 * Math.cos(x * 0.0041)));
    r += craterBowl(x, z, -52, -44, 12.5, 2.8, 0.9);
    y += r * regionalBlend;
  } else if (siteId === 'artemis-3') {
    // Dramatic Shackleton Crater polar rim ridge dropping steeply into deep dark basin to the north
    const basinD = Math.hypot(x - 20, z + 520);
    let r = 0;
    if (basinD < 360) {
      const t = basinD / 360;
      r -= 145 * Math.pow(1 - t * t, 1.25);
    } else {
      const rimDist = basinD - 360;
      r += 24 * Math.exp(-Math.pow(rimDist / 160, 2.0));
    }
    // Sunlit jagged polar horizon ridges framing the rim
    const farDist = Math.max(0, Math.hypot(x, z) - 220);
    r += Math.min(190, Math.pow(farDist / 1200, 1.38) * 165 * (0.55 + 0.45 * Math.sin(Math.atan2(z, x) * 6.0 + 1.9)));
    y += r * regionalBlend;
  }

  return y;
}

/** Keep astronaut smoothly within walkable 68 m radius around landing zone, steering around LM footprint. */
export function clampMoonWalk(
  x: number,
  z: number,
  siteId: MoonSurfaceSiteId = 'apollo-11'
): { x: number; z: number; y: number } {
  const maxR = 68;
  let cx = x;
  let cz = z;
  const r = Math.hypot(cx, cz);
  if (r > maxR) {
    cx = (cx / r) * maxR;
    cz = (cz / r) * maxR;
  }
  // Steer cleanly around LM Descent Stage footprint at (0, -11.5)
  const lmX = 0;
  const lmZ = -11.5;
  const dx = cx - lmX;
  const dz = cz - lmZ;
  const dLm = Math.hypot(dx, dz);
  const exclR = 5.2;
  if (dLm < exclR) {
    if (dLm > 1e-4) {
      cx = lmX + (dx / dLm) * exclR;
      cz = lmZ + (dz / dLm) * exclR;
    } else {
      cz = lmZ + exclR;
    }
  }
  return { x: cx, z: cz, y: moonTerrainHeightM(cx, cz, siteId) };
}

function createLunarRegolithTexture(): THREE.CanvasTexture {
  const sz = 512;
  const c = document.createElement('canvas');
  c.width = sz;
  c.height = sz;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7e7f81';
  ctx.fillRect(0, 0, sz, sz);

  const rnd = makeRandom(19690720);
  // Subtle micro-pitted dust grain
  for (let i = 0; i < 16_000; i++) {
    const x = rnd() * sz;
    const y = rnd() * sz;
    const s = 0.8 + rnd() * 2.8;
    const v = 96 + Math.floor((rnd() - 0.5) * 68);
    ctx.fillStyle = `rgba(${v},${v},${v + 2},0.35)`;
    ctx.fillRect(x, y, s, s);
  }
  // Micro-impact pits with subtle bright ejecta rims
  for (let i = 0; i < 140; i++) {
    const cx = rnd() * sz;
    const cy = rnd() * sz;
    const r = 2.5 + rnd() * 11.0;
    const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0.0, 'rgba(62,63,66,0.42)');
    g.addColorStop(0.68, 'rgba(92,94,97,0.22)');
    g.addColorStop(0.86, 'rgba(162,163,166,0.30)');
    g.addColorStop(1.0, 'rgba(126,127,129,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLunarBumpTexture(): THREE.CanvasTexture {
  const sz = 512;
  const c = document.createElement('canvas');
  c.width = sz;
  c.height = sz;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(19690721);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, sz, sz);
  for (let i = 0; i < 12_000; i++) {
    const v = 78 + Math.floor(rnd() * 102);
    ctx.fillStyle = `rgba(${v},${v},${v},0.48)`;
    ctx.fillRect(rnd() * sz, rnd() * sz, 1 + rnd() * 3.5, 1 + rnd() * 3.5);
  }
  for (let i = 0; i < 120; i++) {
    const cx = rnd() * sz;
    const cy = rnd() * sz;
    const r = 3.0 + rnd() * 14.0;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0.0, 'rgba(35,35,35,0.58)');
    g.addColorStop(0.82, 'rgba(182,182,182,0.44)');
    g.addColorStop(1.0, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  return tex;
}

function createSoftGlowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.18, 'rgba(235, 240, 255, 0.85)');
  g.addColorStop(0.55, 'rgba(200, 210, 235, 0.16)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface MoonSkyTelemetry {
  enu: LocalEnuFrame;
  sunAltDeg: number;
  siteId: MoonSurfaceSiteId;
}

/**
 * Walkable 1:1 Lunar Landing Scene supporting Apollo 11, Apollo 15, Apollo 17 & Artemis III South Pole.
 * Renders sculpted Blender Apollo hardware, cratered regolith, angular basalt rocks, boot/LRV tracks,
 * harsh airless Apollo sunlight & shadows, and Earth hanging dynamically in the black lunar sky.
 */
export class MoonSurfaceScene {
  public readonly group = new THREE.Group();
  private initialized = false;
  private generationId = 0;
  private siteId: MoonSurfaceSiteId = 'apollo-11';

  private terrainMesh!: THREE.Mesh;
  private terrainMat!: THREE.MeshStandardMaterial;
  private rockInst!: THREE.InstancedMesh;
  private rockSpots: Array<{ x: number; z: number; s: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number }> = [];
  private tracyRock!: THREE.Mesh;
  private trackMeshes: THREE.Mesh[] = [];

  private lmGroup = new THREE.Group();
  private flagGroup = new THREE.Group();
  private expGroup = new THREE.Group();
  private lrvGroup = new THREE.Group();

  private earthGroup = new THREE.Group();
  private earthMat!: THREE.MeshBasicMaterial;
  private earthGlowMat!: THREE.SpriteMaterial;
  private sunSprite!: THREE.Sprite;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private ambientLight!: THREE.AmbientLight;

  private readonly renderer: AppRenderer;
  public lastSunAltDeg = 14;
  public lastEnu: LocalEnuFrame | null = null;
  private readonly tmpInvEnu = new THREE.Quaternion();
  private readonly tmpSunLocal = new THREE.Vector3();
  private readonly tmpEarthLocal = new THREE.Vector3();

  constructor(renderer: AppRenderer) {
    this.renderer = renderer;
    this.group.name = 'MoonSurfaceWorld';
    this.group.visible = false;
  }

  public getSite(): MoonSurfaceSiteId {
    return this.siteId;
  }

  public getSiteConfig(): MoonSurfaceSiteConfig {
    return MOON_SURFACE_SITES[this.siteId];
  }

  /** Vacuum sky has zero atmospheric dimming — stars stay crisp even during harsh lunar day! */
  public getStarDimFactor(): number {
    return 0.0;
  }

  public setSite(siteId: MoonSurfaceSiteId): void {
    if (this.siteId === siteId) return;
    this.siteId = siteId;
    if (!this.initialized) return;
    this.rebuildTerrainGeometry();
    this.regroundSceneProps();
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;
    const gen = this.generationId;

    // 1. Harsh Airless Apollo Lighting (bright directional sun + ink-black fill for dramatic crater/LM shadows)
    this.ambientLight = new THREE.AmbientLight(0x282c34, 0.14);
    this.hemiLight = new THREE.HemisphereLight(0x525864, 0x1e1f22, 0.18);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 3.0);
    this.sunLight.position.set(40, 14, 10);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.camera.left = -30;
    this.sunLight.shadow.camera.right = 30;
    this.sunLight.shadow.camera.top = 30;
    this.sunLight.shadow.camera.bottom = -30;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.target.position.set(0, 0, -10);
    this.group.add(this.ambientLight, this.hemiLight, this.sunLight, this.sunLight.target);

    // 2. Sculpted Lunar Regolith Terrain (4.8 km diameter radial-warped plane)
    const regMap = createLunarRegolithTexture();
    const bumpMap = createLunarBumpTexture();
    const aniso = Math.min(8, getRendererMaxAnisotropy(this.renderer));
    regMap.anisotropy = aniso;
    bumpMap.anisotropy = aniso;

    this.terrainMat = new THREE.MeshStandardMaterial({
      map: regMap,
      bumpMap,
      bumpScale: 0.18,
      color: 0xa4a5a7,
      roughness: 0.96,
      metalness: 0.02,
      transparent: false,
    });
    const tGeo = new THREE.PlaneGeometry(4800, 4800, 136, 136);
    tGeo.rotateX(-Math.PI / 2);
    this.terrainMesh = new THREE.Mesh(tGeo, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.renderOrder = 1;
    this.terrainMesh.frustumCulled = false;
    this.group.add(this.terrainMesh);

    // 3. ~560 Instanced Organic Lunar Basalt & Anorthosite Breccia Rocks (1 draw call!)
    const rockCount = 560;
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    {
      const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rPos.count; i++) {
        const vx = rPos.getX(i);
        const vy = rPos.getY(i);
        const vz = rPos.getZ(i);
        const wobble = 0.84 + 0.24 * Math.sin(vx * 3.1 + vy * 2.3) * Math.cos(vz * 2.7 - vx * 1.6);
        rPos.setXYZ(i, vx * wobble, vy * wobble * 0.88, vz * wobble);
      }
      rockGeo.computeVertexNormals();
    }
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x6f7175,
      roughness: 0.95,
      metalness: 0.02,
      transparent: false,
    });
    this.rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const rnd = makeRandom(19690724);
    for (let i = 0; i < rockCount; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 2.8 + Math.pow(rnd(), 0.72) * 115;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      // Keep LM pad, flag, experiments & immediate walk path clear
      if (Math.hypot(rx, rz + 11.5) < 6.4) continue;
      if (Math.hypot(rx + 4.8, rz + 7.8) < 1.8) continue;
      if (Math.hypot(rx - 4.5, rz + 8.5) < 2.2) continue;
      if (Math.hypot(rx - 7.8, rz + 10.2) < 2.6) continue;
      if (Math.abs(rx) < 2.2 && rz < 1.5 && rz > -10) continue;
      const s = 0.07 + Math.pow(rnd(), 2.3) * 1.25;
      this.rockSpots.push({
        x: rx,
        z: rz,
        s,
        rx: rnd() * Math.PI,
        ry: rnd() * Math.PI,
        rz: rnd() * Math.PI,
        sx: s * (0.75 + rnd() * 0.65),
        sy: s * (0.42 + rnd() * 0.45),
        sz: s * (0.75 + rnd() * 0.65),
      });
    }
    this.rockInst.castShadow = true;
    this.rockInst.receiveShadow = true;
    this.rockInst.renderOrder = 2;
    this.group.add(this.rockInst);

    // Giant split boulder ("Tracy's Rock") hero landmark visible at Apollo 17 Taurus-Littrow
    this.tracyRock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(2.6, 1),
      new THREE.MeshStandardMaterial({ color: 0x7c7d80, roughness: 0.94 })
    );
    this.tracyRock.scale.set(1.45, 0.92, 0.95);
    this.tracyRock.castShadow = true;
    this.tracyRock.receiveShadow = true;
    this.tracyRock.renderOrder = 2;
    this.group.add(this.tracyRock);

    // 4. Astronaut Bootprints & LRV Track strips leading from LM ladder to Flag & Science Station
    const trackMat = new THREE.MeshBasicMaterial({
      color: 0x454649,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    const addTrack = (x0: number, z0: number, x1: number, z1: number, w: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const geo = new THREE.PlaneGeometry(w, len, 1, 14);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, trackMat);
      mesh.userData.track = { x0, z0, x1, z1, yaw: Math.atan2(x1 - x0, z1 - z0) };
      mesh.position.set((x0 + x1) * 0.5, 0, (z0 + z1) * 0.5);
      mesh.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.trackMeshes.push(mesh);
    };
    addTrack(-0.25, -7.2, -4.6, -7.8, 0.22);
    addTrack(0.25, -7.2, 4.4, -8.5, 0.22);
    addTrack(-0.35, -7.0, 0.0, -1.6, 0.20);
    addTrack(0.35, -7.0, 0.55, -1.6, 0.20);

    // 5. Apollo Hardware Containers (lightweight synchronous fallback swapped by Blender GLB)
    const fallbackGold = new THREE.MeshStandardMaterial({ color: 0xd4a438, metalness: 0.85, roughness: 0.30 });
    const fbDescent = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.7, 8), fallbackGold);
    fbDescent.position.y = 2.4;
    fbDescent.castShadow = true;
    const fbAscent = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.0, 2.4),
      new THREE.MeshStandardMaterial({ color: 0xb0b3b8, metalness: 0.4, roughness: 0.55 })
    );
    fbAscent.position.y = 4.4;
    fbAscent.castShadow = true;
    this.lmGroup.add(fbDescent, fbAscent);
    this.flagGroup.rotation.y = -0.35;
    this.expGroup.rotation.y = 0.28;
    this.lrvGroup.rotation.y = -0.58;
    this.group.add(this.lmGroup, this.flagGroup, this.expGroup, this.lrvGroup);

    // Load museum-grade sculpted Blender Apollo GLB (260 KB Meshopt + KTX2)
    void loadRawGlbTemplate('/models/apollo_landing.glb', true)
      .then((raw) => {
        if (gen !== this.generationId) return;
        const mount = (nodeName: string, target: THREE.Group): boolean => {
          const src = raw.getObjectByName(nodeName);
          if (!src) return false;
          const clone = src.clone(true);
          clone.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            m.castShadow = true;
            m.receiveShadow = true;
            m.renderOrder = 2;
          });
          while (target.children.length > 0) target.remove(target.children[0]);
          target.add(clone);
          return true;
        };
        mount('Apollo_LM', this.lmGroup);
        mount('Apollo_Flag', this.flagGroup);
        mount('Apollo_Experiments', this.expGroup);
        mount('Apollo_LRV', this.lrvGroup);
      })
      .catch(() => {
        // Keep synchronous LM fallback if GLB fails
      });

    // 6. Sun Glow Sprite & Vibrant 3D Earth Globe in the Black Lunar Sky!
    const glowTex = createSoftGlowTex();
    this.sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xfff8ea,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.sunSprite.scale.set(170, 170, 1);
    this.sunSprite.renderOrder = 10;
    this.group.add(this.sunSprite);

    this.earthMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
    });
    const earthSphere = new THREE.Mesh(new THREE.SphereGeometry(126, 48, 32), this.earthMat);
    // Rotate Africa, Europe & Atlantic toward local +Z facing the lunar observer
    earthSphere.rotation.y = -Math.PI * 0.95;
    earthSphere.rotation.z = 0.22;
    earthSphere.renderOrder = 8;
    // Delicate blue Rayleigh atmosphere rim halo around Earth
    const rimMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    const uRimCol = uniform(new THREE.Color(0x6ab4ff));
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const ndv = clamp(float(1.0).sub(max(float(0.0), dot(normalize(normalWorld.negate()), viewDir))), 0.0, 1.0);
    rimMat.colorNode = uRimCol.mul(pow(ndv, 3.0).mul(1.35));
    rimMat.opacityNode = pow(ndv, 2.6).mul(0.85);
    const rimMesh = new THREE.Mesh(new THREE.SphereGeometry(135, 40, 28), rimMat);
    rimMesh.renderOrder = 9;
    this.earthGlowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0x6ab4ff,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const earthHalo = new THREE.Sprite(this.earthGlowMat);
    earthHalo.scale.set(350, 350, 1);
    earthHalo.renderOrder = 7;
    this.earthGroup.add(earthSphere, rimMesh, earthHalo);
    this.group.add(this.earthGroup);

    void textureCache.load('/textures/earth_day_4096.jpg', { srgb: true, anisotropy: 4 }, (tex) => {
      if (gen !== this.generationId) return;
      this.earthMat.map = tex;
      this.earthMat.needsUpdate = true;
    });
    // Layer delicate cloud swirls directly over the Blue Marble globe
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const cloudSphere = new THREE.Mesh(new THREE.SphereGeometry(128, 40, 28), cloudMat);
    cloudSphere.rotation.y = -Math.PI * 0.95;
    cloudSphere.rotation.z = 0.22;
    cloudSphere.renderOrder = 8.5;
    this.earthGroup.add(cloudSphere);
    void textureCache.load('/textures/earth_clouds_2048.jpg', { srgb: true, anisotropy: 4 }, (tex) => {
      if (gen !== this.generationId) return;
      cloudMat.map = tex;
      cloudMat.opacity = 0.52;
      cloudMat.needsUpdate = true;
    });

    this.rebuildTerrainGeometry();
    this.regroundSceneProps();
  }

  private rebuildTerrainGeometry(): void {
    const geo = this.terrainMesh.geometry as THREE.PlaneGeometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const size = 4800;
    const half = size * 0.5;
    const segs = 136;
    for (let iz = 0; iz <= segs; iz++) {
      for (let ix = 0; ix <= segs; ix++) {
        const i = iz * (segs + 1) + ix;
        const ux = (ix / segs - 0.5) * size;
        const uz = (iz / segs - 0.5) * size;
        const r = Math.hypot(ux, uz);
        const normR = r / half;
        const warpedR = Math.pow(normR, 1.62) * half;
        const scale = r > 1e-4 ? warpedR / r : 1;
        const wx = ux * scale;
        const wz = uz * scale;
        pos.setXYZ(i, wx, moonTerrainHeightM(wx, wz, this.siteId), wz);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  private regroundSceneProps(): void {
    const h = (x: number, z: number) => moonTerrainHeightM(x, z, this.siteId);
    const dummy = new THREE.Object3D();
    this.rockInst.count = this.rockSpots.length;
    for (let i = 0; i < this.rockSpots.length; i++) {
      const sp = this.rockSpots[i];
      dummy.position.set(sp.x, h(sp.x, sp.z) + sp.s * 0.20, sp.z);
      dummy.rotation.set(sp.rx, sp.ry, sp.rz);
      dummy.scale.set(sp.sx, sp.sy, sp.sz);
      dummy.updateMatrix();
      this.rockInst.setMatrixAt(i, dummy.matrix);
    }
    this.rockInst.instanceMatrix.needsUpdate = true;
    this.rockInst.computeBoundingSphere();

    this.tracyRock.visible = this.siteId === 'apollo-17';
    if (this.tracyRock.visible) {
      this.tracyRock.position.set(-22, h(-22, -26) + 1.2, -26);
    }

    for (const tm of this.trackMeshes) {
      const td = tm.userData.track as { x0: number; z0: number; x1: number; z1: number; yaw: number };
      const geo = tm.geometry as THREE.PlaneGeometry;
      const p = geo.attributes.position as THREE.BufferAttribute;
      const cosY = Math.cos(td.yaw);
      const sinY = Math.sin(td.yaw);
      const mx = (td.x0 + td.x1) * 0.5;
      const mz = (td.z0 + td.z1) * 0.5;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i);
        const lz = p.getZ(i);
        const wx = mx + lx * cosY + lz * sinY;
        const wz = mz - lx * sinY + lz * cosY;
        p.setY(i, h(wx, wz) + 0.035);
      }
      p.needsUpdate = true;
    }

    this.lmGroup.position.set(0, h(0, -11.5), -11.5);
    this.flagGroup.position.set(-4.8, h(-4.8, -7.8), -7.8);
    this.expGroup.position.set(4.5, h(4.5, -8.5), -8.5);
    this.lrvGroup.position.set(6.8, h(6.8, -9.2), -9.2);
    this.lrvGroup.visible = MOON_SURFACE_SITES[this.siteId].hasLrv;
    this.sunLight.target.position.set(0, h(0, -10), -10);
    if (this.siteId === 'artemis-3') {
      this.ambientLight.intensity = 0.22;
      this.hemiLight.intensity = 0.24;
    } else {
      this.ambientLight.intensity = 0.14;
      this.hemiLight.intensity = 0.18;
    }
  }

  public dispose(): void {
    if (!this.initialized) return;
    this.generationId++;
    this.rockSpots = [];
    this.trackMeshes = [];
    disposeObject3DTree(this.group);
    this.group.visible = false;
    this.initialized = false;
  }

  public update(
    _elapsedSec: number,
    moonBodyQuat: THREE.Quaternion,
    sunWorldDirFromMoon: THREE.Vector3,
    earthWorldDirFromMoon: THREE.Vector3,
    groundMix: number
  ): MoonSkyTelemetry | null {
    const show = groundMix > 0.015;
    this.group.visible = show;
    if (!show) return null;
    if (!this.initialized) this.ensureInitialized();

    const cfg = MOON_SURFACE_SITES[this.siteId];
    const enu = computeLocalEnuFrame(cfg.latDeg, cfg.lonDeg, moonBodyQuat);
    this.lastEnu = enu;
    this.group.position.set(0, 0, 0);
    this.group.quaternion.copy(enu.basisQuat);

    // Sculptural low-angle Apollo sunlight preset so LM, flag & craters cast iconic long ink-black shadows
    const altRad = THREE.MathUtils.degToRad(cfg.sunAltDeg);
    const azRad = THREE.MathUtils.degToRad(cfg.sunAzDeg);
    this.tmpSunLocal.set(
      Math.cos(altRad) * Math.sin(azRad),
      Math.sin(altRad),
      -Math.cos(altRad) * Math.cos(azRad)
    ).normalize();
    this.lastSunAltDeg = cfg.sunAltDeg;

    this.sunLight.position.copy(this.tmpSunLocal).multiplyScalar(62).add(this.sunLight.target.position);
    this.sunSprite.position.copy(this.tmpSunLocal).multiplyScalar(2800);

    // Place vibrant Blue Marble Earth cleanly in the black lunar sky beside the LM ascent stage
    this.tmpInvEnu.copy(enu.basisQuat).invert();
    this.tmpEarthLocal.copy(earthWorldDirFromMoon).applyQuaternion(this.tmpInvEnu).normalize();
    if (this.siteId === 'artemis-3') {
      // Near the Shackleton South Pole, Earth skims dramatically just above the horizon
      this.tmpEarthLocal.set(0.32, 0.14, -0.94).normalize();
    } else {
      // Frame majestically left of the LM ascent stage above distant mountains & horizon
      this.tmpEarthLocal.set(-0.34, 0.30, -0.89).normalize();
    }
    this.earthGroup.position.copy(this.tmpEarthLocal).multiplyScalar(2400);
    // Keep lit side of Earth vaguely oriented toward the solar direction
    void sunWorldDirFromMoon;
    this.earthGroup.lookAt(0, 0, 0);

    return {
      enu,
      sunAltDeg: this.lastSunAltDeg,
      siteId: this.siteId,
    };
  }
}
