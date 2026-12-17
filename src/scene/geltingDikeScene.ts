import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  GELTING_DIKE_LOCATION,
  type GeocentricSkyBodyState,
  type LocalEnuFrame,
  computeAndromedaSkyFrame,
  computeGeocentricSkyBodies,
  computeLocalEnuFrame,
} from '../astronomy/groundObserver.ts';
import {
  DEFAULT_ISS_OVERRIDES,
  type IssOrbitalElements,
  computeIssState,
} from '../astronomy/issOrbit.ts';
import { FISH_SPLASH_MAX_DIST_M, type CoastalListener } from '../audio/soundscape.ts';
import { textureCache } from '../core/textureCache.ts';
import { createBalticGeometry, createBalticSea } from '../shaders/balticSea.ts';
import { coastalSunlight, createCoastalUniforms, createGeltingSky, type CoastalUniforms } from '../shaders/geltingSky.ts';
import { buildMotorhomeFleet } from './motorhomeModels.ts';
import { mergeStaticMeshesByMaterial } from './modelLoader.ts';
import {
  OSTSEESONNE_PLATZ_162_LOCAL,
  SANITAER_2_LOCAL,
  buildOstseesonneCampground,
} from './ostseesonneCampground.ts';
import { buildGeltingBirkCorridor } from './geltingBirkCorridor.ts';
import { applySeaBreeze, createCoastalCrown } from './coastalVegetation.ts';
import { createGeltingVisitors } from './geltingVisitors.ts';
import { addCoastalHaze, CoastalWeather, createCoastalRain } from './coastalWeather.ts';
import { addPavilionTrim, addTerraceLighting, createInteriorLight, createTerracePavers, createWicker, createWindowGlass } from './coastalArchitecture.ts';
import { fbm2D, makePerm, makeRandom } from './proceduralTextures.ts';

export const DIKE_HEADING_OFFSET_RAD = (-47 * Math.PI) / 180; // Coastline NW (-X,-Z) to SE (+X,+Z); -Z = NE Ostsee, +Z = SW Gammeldamm/Camping
export const FALSHOFT_COAST_LOCAL = { u: -568, z: 12 } as const; // GPS-exact ~568 m NW (azimuth ~316 deg) from dike observer
export const FALSHOFT_BASE_Y_M = -3.55; // Lighthouse plinth elevation relative to dike crest (y = 0)
export const APPROACH_DIKE_CREST_OFFSET_M = 78.55; // Virtual dike crest above earthR so Falshöft base sits at +75.00 m (cleanly above z=15 Earth tiles at +70.08 m)
export const GAMMELDAMM_PUMPHOUSE_LOCAL = { u: -68, z: 7.2 } as const; // Red-brick Schöpfwerk on Gammeldamm inland slope
export const OSTSEESONNE_RECEPTION_LOCAL = { u: -34, z: 12.0 } as const; // Ostseesonne Anmeldung / Rezeption parallel to Ostsee & Deichweg
export const OSTSEESONNE_SCHRANKE_LOCAL = { u: -36.5, z: 20.5 } as const; // Red-white campground barrier gate next to reception
export const BOAT_SLIP_RAMP_LOCAL = {
  u: -41.5,
  widthM: 3.8,
  startZ: 0.2,
  endZ: -17.5,
} as const; // Concrete boat launch slip ramp ("Sliprampe") off Vorplatz before Fahrradgitter down into the Ostsee
export const GELTING_ENTRANCE_VIEW_COAST = { u: -50.5, y: -0.08, z: 13.5 } as const; // Gammeldamm forecourt viewpoint facing entrance & Schranke
export const GELTING_WALK_BOUNDS = {
  minU: -60,
  maxU: 360,
  maxZ: 22.0,
  dikeMaxZ: 10.5,
  waterY: -4.05,
  minDryY: -3.99,
} as const;
export type GeltingStandSpotId = 'entrance' | 'dike' | 'beach' | 'pond' | 'platz162';
export const GELTING_STAND_SPOTS: Record<
  GeltingStandSpotId,
  { u: number; z: number; azDeg: number; elDeg: number }
> = {
  entrance: { u: -46.5, z: 10.5, azDeg: 148, elDeg: 2 },
  dike: { u: 0, z: 0, azDeg: 308, elDeg: 2 },
  beach: { u: 185, z: -18.0, azDeg: 332, elDeg: 2 },
  pond: { u: 152.0, z: 5.4, azDeg: 204, elDeg: -15 },
  platz162: {
    u: OSTSEESONNE_PLATZ_162_LOCAL.standU,
    z: OSTSEESONNE_PLATZ_162_LOCAL.standZ,
    azDeg: OSTSEESONNE_PLATZ_162_LOCAL.standAzDeg,
    elDeg: OSTSEESONNE_PLATZ_162_LOCAL.standElDeg,
  },
};

export const OPN_DIEK_PARASOLS: readonly { x: number; z: number; size: number; yaw: number }[] = [
  { x: -2.9, z: 6.1, size: 3.15, yaw: 0.08 },
  { x: 0.7, z: 6.0, size: 3.3, yaw: -0.05 },
  { x: 4.1, z: 6.2, size: 3.15, yaw: 0.12 },
  { x: -0.9, z: 8.6, size: 3.1, yaw: -0.1 },
];

export const OPN_DIEK_STRANDKOERBE: readonly {
  x: number;
  z: number;
  yaw: number;
  stripeHue: 'blue' | 'navy';
}[] = [
  { x: -3.2, z: 10.2, yaw: 0.68, stripeHue: 'blue' },
  { x: -0.9, z: 10.3, yaw: 0.78, stripeHue: 'navy' },
  { x: 1.5, z: 10.3, yaw: 0.86, stripeHue: 'blue' },
  { x: 3.8, z: 9.8, yaw: 0.98, stripeHue: 'navy' },
  { x: 4.9, z: 7.9, yaw: 1.18, stripeHue: 'blue' },
];

// Playful black-and-white Piebald Miniature Dachshund roaming far down SE dike grass opposite Falshöft
export const GELTING_DACHSHUND_ZONE = {
  minU: 10.5,
  roamMinU: 26,
  maxU: 68,
  minZ: -3.4,
  maxZ: 4.0,
  homeU: 38,
  homeZ: 2.4,
} as const;

// Calm Baltic harbor porpoises (Schweinswale, Phocoena phocoena) gently rolling offshore off Gelting dike
export const BALTIC_PORPOISE_ZONE = {
  minU: -48,
  maxU: 56,
  minZ: -86,
  maxZ: -30,
  waterY: -4.05,
  podCount: 1,
  maxPodSize: 2,
} as const;

// Graceful coastal tern (Fluss-/Küstenseeschwalbe, Sterna hirundo/paradisaea) patrolling & plunge-diving (Stoßtauchen)
export const BALTIC_TERN_ZONE = {
  count: 1,
  minU: -36,
  maxU: 42,
  minZ: -54,
  maxZ: -18,
  cruiseMinY: -0.35, // ~3.7 m above Baltic water plane (-4.05 m)
  cruiseMaxY: 2.65,  // ~6.7 m above Baltic water plane (-4.05 m)
  waterY: -4.05,
} as const;

// Keep enough sea room to frame Falshöft, then the campsite, before turning back towards the café.
export const GELTING_LAND_COAST_POINTS: readonly [number, number, number][] = [
  [-920, 185, -105],
  [-724, 99, -85],
  [-568, 72, -78],
  [-388, 64, -76],
  [-225, 57, -73],
  [-110, 48, -66],
  [-47, 35, -52],
  [-19, 19, -33],
  [-7, 7.5, -15],
  [-1.8, 2.6, -4],
  [0, 1.75, 0],
];

export const GELTING_LAND_LOOK_POINTS: readonly [number, number, number][] = [
  [-568, 12, 12],
  [-543, 9, 9],
  [-373, 5, 12],
  [-139, 2, 29],
  [0, 0, 52],
  [21, -1, 71],
  [12, -1, 59],
  [-8, 0, 39],
  [-23, 1, 23],
  [-34, 2, 18],
  [OSTSEESONNE_RECEPTION_LOCAL.u, 2.6, OSTSEESONNE_RECEPTION_LOCAL.z],
];

export type PloverFlightVariant = 'nw-skim' | 'se-arc' | 'short-hop' | 'seaward-loop';

export const PLOVER_FLIGHT_VARIANTS: readonly PloverFlightVariant[] = [
  'nw-skim',
  'se-arc',
  'short-hop',
  'seaward-loop',
];

export interface PloverSpot {
  mode: 'perched' | 'walking';
  u: number;
  z: number;
  yawRad: number;
  scale: number;
  phase: number;
  fSea?: number;
  walkRangeU?: number;
  walkSpeed?: number;
  canFly?: boolean;
  isChick?: boolean;
}

// 2 adult Strandregenpfeifer guarding & mingling with their 2 tiny chicks on the Sandzunge beach
export const STRANDREGENPFEIFER_SPOTS: readonly PloverSpot[] = [
  {
    mode: 'walking',
    u: 9.2,
    z: -11.95,
    yawRad: Math.PI * 0.5,
    scale: 1.02,
    phase: 0.6,
    fSea: 0.60,
    walkRangeU: 3.6,
    walkSpeed: 0.22,
    canFly: true,
  },
  {
    mode: 'walking',
    u: 12.4,
    z: -12.18,
    yawRad: -Math.PI * 0.5,
    scale: 1.05,
    phase: 3.4,
    fSea: 0.64,
    walkRangeU: 3.6,
    walkSpeed: 0.19,
    canFly: true,
  },
  {
    mode: 'walking',
    u: 10.4,
    z: -11.82,
    yawRad: -0.9,
    scale: 0.50,
    phase: 1.8,
    fSea: 0.56,
    walkRangeU: 2.8,
    walkSpeed: 0.28,
    canFly: false,
    isChick: true,
  },
  {
    mode: 'walking',
    u: 11.6,
    z: -11.96,
    yawRad: 1.2,
    scale: 0.48,
    phase: 4.5,
    fSea: 0.59,
    walkRangeU: 2.8,
    walkSpeed: 0.26,
    canFly: false,
    isChick: true,
  },
];

export interface BalticCoastSpec {
  id: 'denmark-als' | 'aeroe';
  name: string;
  azStartDeg: number;
  azEndDeg: number;
  distanceM: number;
  maxHeightM: number;
  haze: number;
}

export const BALTIC_DISTANT_COASTS: readonly BalticCoastSpec[] = [
  {
    id: 'denmark-als',
    name: 'Dänemark (Als / Kegnæs)',
    azStartDeg: 296,
    azEndDeg: 14,
    distanceM: 10600,
    maxHeightM: 58,
    haze: 0.34,
  },
  {
    id: 'aeroe',
    name: 'Ærø',
    azStartDeg: 44,
    azEndDeg: 74,
    distanceM: 11400,
    maxHeightM: 46,
    haze: 0.48,
  },
];

export function evaluateBalticCoastHeightM(azDeg: number): { denmarkM: number; aeroeM: number } {
  const az = ((azDeg % 360) + 360) % 360;

  let denmarkM = 0;
  // Northern/NW horizon strip disappearing left behind Ostseesonne Häuschen into Flensburger Förde (296° .. 14°, 78° span)
  const dkRel = az >= 296 ? az - 296 : az <= 14 ? az + 64 : -1;
  if (dkRel >= 0 && dkRel <= 78) {
    const u = dkRel / 78;
    const env = Math.pow(Math.sin(u * Math.PI), 0.72);
    const relief =
      0.58 +
      0.24 * Math.sin(u * Math.PI * 3.2 - 0.4) +
      0.14 * Math.sin(u * Math.PI * 7.5 + 0.9) -
      0.16 * Math.exp(-Math.pow((u - 0.34) / 0.08, 2));
    denmarkM = BALTIC_DISTANT_COASTS[0].maxHeightM * env * Math.max(0.28, relief);
  }

  let aeroeM = 0;
  // Eastern/ENE horizon strip of Ærø spanning 44° .. 74° (30° span, shifted slightly North across open Lillebælt)
  if (az >= 44 && az <= 74) {
    const u = (az - 44) / 30;
    const env = Math.pow(Math.sin(u * Math.PI), 0.78);
    const relief =
      0.62 + 0.24 * Math.sin(u * Math.PI * 2.4 - 0.2) + 0.10 * Math.cos(u * Math.PI * 5.8);
    aeroeM = BALTIC_DISTANT_COASTS[1].maxHeightM * env * Math.max(0.30, relief);
  }

  return { denmarkM, aeroeM };
}

export const AEROE_LIGHTHOUSE_SPEC = {
  name: 'Skjoldnæs Fyr (Ærø Nordspitze)',
  azDeg: 46.2,
  distanceM: 11320,
  heightAboveCoastM: 14,
  periodSec: 15.0,
  flashOffsetSec: 2.0,
  flashSigmaSec: 0.22,
} as const;

export function computeAeroeLighthouseFlash(elapsedSec: number, sunAltDeg: number): number {
  if (sunAltDeg >= -1.0) return 0;
  const nightFactor = THREE.MathUtils.clamp((-1.0 - sunAltDeg) / 6.0, 0, 1);
  const p = AEROE_LIGHTHOUSE_SPEC.periodSec;
  const t = ((elapsedSec % p) + p) % p;
  const rawDist = Math.abs(t - AEROE_LIGHTHOUSE_SPEC.flashOffsetSec);
  const dt = Math.min(rawDist, p - rawDist);
  const s = AEROE_LIGHTHOUSE_SPEC.flashSigmaSec;
  const pulse = Math.exp(-(dt * dt) / (2 * s * s));
  return pulse < 0.015 ? 0 : nightFactor * pulse;
}

export interface BalticSailboatSpec {
  azDeg: number;
  distanceM: number;
  mastHeightM: number;
  speedMps: number;
  heelDeg: number;
  phase: number;
  loopMajorM: number;
  loopMinorM: number;
  loopYawDeg: number;
}

export const BALTIC_SAILBOATS: readonly BalticSailboatSpec[] = [
  { azDeg: 344, distanceM: 1480, mastHeightM: 13.5, speedMps: 1.9, heelDeg: 7, phase: 0.4, loopMajorM: 160, loopMinorM: 65, loopYawDeg: 315 },
  { azDeg: 355, distanceM: 3100, mastHeightM: 15.0, speedMps: 1.6, heelDeg: -6, phase: 1.7, loopMajorM: 190, loopMinorM: 75, loopYawDeg: 300 },
  { azDeg: 8, distanceM: 1220, mastHeightM: 12.8, speedMps: 2.1, heelDeg: 8, phase: 2.5, loopMajorM: 150, loopMinorM: 55, loopYawDeg: 325 },
  { azDeg: 19, distanceM: 2650, mastHeightM: 14.5, speedMps: 1.8, heelDeg: 6, phase: 3.8, loopMajorM: 185, loopMinorM: 70, loopYawDeg: 140 },
  { azDeg: 28, distanceM: 1740, mastHeightM: 13.2, speedMps: 1.7, heelDeg: -7, phase: 4.6, loopMajorM: 165, loopMinorM: 60, loopYawDeg: 335 },
  { azDeg: 38, distanceM: 3850, mastHeightM: 16.0, speedMps: 2.2, heelDeg: 9, phase: 0.9, loopMajorM: 210, loopMinorM: 85, loopYawDeg: 125 },
  { azDeg: 48, distanceM: 1350, mastHeightM: 13.0, speedMps: 1.5, heelDeg: 5, phase: 5.2, loopMajorM: 145, loopMinorM: 55, loopYawDeg: 310 },
  { azDeg: 61, distanceM: 2950, mastHeightM: 14.8, speedMps: 2.0, heelDeg: -8, phase: 2.1, loopMajorM: 190, loopMinorM: 70, loopYawDeg: 145 },
  { azDeg: 70, distanceM: 1890, mastHeightM: 13.8, speedMps: 1.8, heelDeg: 7, phase: 3.1, loopMajorM: 170, loopMinorM: 65, loopYawDeg: 325 },
  { azDeg: 82, distanceM: 4100, mastHeightM: 16.2, speedMps: 2.3, heelDeg: -6, phase: 4.9, loopMajorM: 220, loopMinorM: 80, loopYawDeg: 150 },
  { azDeg: 94, distanceM: 1580, mastHeightM: 12.6, speedMps: 1.4, heelDeg: 6, phase: 1.2, loopMajorM: 155, loopMinorM: 60, loopYawDeg: 320 },
  { azDeg: 108, distanceM: 2480, mastHeightM: 14.2, speedMps: 1.7, heelDeg: -5, phase: 5.8, loopMajorM: 175, loopMinorM: 65, loopYawDeg: 140 },
];

const CELESTIAL_SHELL_RADIUS_M = 2800;
const ATMO_DOME_RADIUS_M = 36000;
const NIGHT_AMBIENT_COL = new THREE.Color(0x526b98);
const DAY_AMBIENT_COL = new THREE.Color(0xcad9ec);
const DAY_SUN_COL = new THREE.Color(0xffecd0);
const NIGHT_SKY_FILL_COL = new THREE.Color(0x7ca2e4);
const DAY_SKY_FILL_COL = new THREE.Color(0xe2efff);
const NIGHT_GROUND_FILL_COL = new THREE.Color(0x1d2d1b);
const DAY_GROUND_FILL_COL = new THREE.Color(0x687462);

function createSoftGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.14, 'rgba(255, 252, 240, 0.94)');
  g.addColorStop(0.38, 'rgba(220, 232, 255, 0.34)');
  g.addColorStop(0.75, 'rgba(180, 205, 255, 0.07)');
  g.addColorStop(1.0, 'rgba(180, 205, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGrassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(1337);
  const grain = ctx.createImageData(512, 512);
  const perm = makePerm(793);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4;
      const tuft = fbm2D(x / 512, y / 512, perm, 4, 24);
      const shade = (tuft - 0.5) * 68 + (rnd() - 0.5) * 55;
      grain.data[i] = 93 + shade;
      grain.data[i + 1] = 113 + shade;
      grain.data[i + 2] = 58 + shade * 0.72;
      grain.data[i + 3] = 255;
    }
  }
  ctx.putImageData(grain, 0, 0);
  for (let i = 0; i < 16000; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const l = 2 + rnd() * 4;
    ctx.strokeStyle = rnd() > 0.42 ? 'rgba(169, 171, 89, 0.55)' : 'rgba(47, 66, 33, 0.55)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.35) * l, y + l);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRiprapTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(92741);

  ctx.clearRect(0, 0, 512, 512);

  // Subtle sandy patches & dark gravel bedding with feathered alpha near top grass seam
  for (let y = 0; y < 512; y++) {
    const tDown = y / 511; // 0 = top grass edge, 1 = waterline toe
    const topFeather = THREE.MathUtils.smoothstep(tDown, 0.0, 0.16);
    const wetDark = 1.0 - THREE.MathUtils.smoothstep(tDown, 0.62, 1.0) * 0.38;
    const sandMix = THREE.MathUtils.smoothstep(tDown, 0.42, 0.92) * 0.52;
    const baseR = Math.round(THREE.MathUtils.lerp(66, 178, sandMix) * wetDark);
    const baseG = Math.round(THREE.MathUtils.lerp(68, 166, sandMix) * wetDark);
    const baseB = Math.round(THREE.MathUtils.lerp(68, 138, sandMix) * wetDark);
    ctx.fillStyle = `rgba(${baseR}, ${baseG}, ${baseB}, ${topFeather.toFixed(3)})`;
    ctx.fillRect(0, y, 512, 1);
  }

  // Subtle pale sandy pockets tucked between bleached stones in the lower revetment (matching real Gelting coast photo)
  for (let i = 0; i < 160; i++) {
    const sx = rnd() * 512;
    const sy = 150 + rnd() * 355;
    const tDown = sy / 511;
    const topFeather = THREE.MathUtils.smoothstep(tDown, 0.05, 0.25);
    const wetDark = 1.0 - THREE.MathUtils.smoothstep(tDown, 0.66, 1.0) * 0.36;
    const sr = 10 + rnd() * 20;
    const r = Math.round(222 * wetDark);
    const g = Math.round(215 * wetDark);
    const b = Math.round(196 * wetDark);
    const gRad = ctx.createRadialGradient(sx, sy, 1, sx, sy, sr);
    gRad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(topFeather * 0.72).toFixed(3)})`);
    gRad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = gRad;
    ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  }

  const palette = [
    [154, 147, 139],
    [125, 119, 109],
    [179, 172, 162],
    [92, 91, 88],
    [107, 94, 81],
  ];

  // Dense angular stone packing (slightly looser near the toe so sand pockets peek through)
  for (let i = 0; i < 1420; i++) {
    const cx = rnd() * 512;
    const cy = 22 + rnd() * 482;
    const tDown = cy / 511;
    const topFeather = THREE.MathUtils.smoothstep(tDown, 0.02, 0.18);
    const wetDark = 1.0 - THREE.MathUtils.smoothstep(tDown, 0.64, 1.0) * 0.44;
    const rad = (7 + rnd() * 14) * (0.85 + 0.3 * tDown);
    const col = palette[Math.floor(rnd() * palette.length)];
    const jitter = (rnd() - 0.5) * 24;
    const r = Math.max(38, Math.min(228, Math.round((col[0] + jitter) * wetDark)));
    const g = Math.max(38, Math.min(228, Math.round((col[1] + jitter) * wetDark)));
    const b = Math.max(38, Math.min(228, Math.round((col[2] + jitter) * wetDark)));

    const verts = 5 + Math.floor(rnd() * 3);
    const rot = rnd() * Math.PI * 2;
    const drawPoly = (ox: number) => {
      ctx.beginPath();
      for (let v = 0; v < verts; v++) {
        const a = rot + (v / verts) * Math.PI * 2;
        const rr = rad * (0.72 + rnd() * 0.42);
        const px = ox + Math.cos(a) * rr * 1.15;
        const py = cy + Math.sin(a) * rr * 0.85;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(topFeather * 0.94).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(22, 24, 26, ${(topFeather * 0.55).toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    };
    drawPoly(cx);
    if (cx < rad * 1.5) drawPoly(cx + 512);
    if (cx > 512 - rad * 1.5) drawPoly(cx - 512);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(220, 1);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function graniteSurface(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const rnd = makeRandom(4527);
  const perm = makePerm(234);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x);
      const grain = fbm2D(x / size, y / size, perm, 5, 9);
      const fleck = rnd() < 0.05 ? 0.37 : 0.79 + 0.21 * rnd();
      const value = Math.min(255, (112 + 180 * grain) * fleck);
      data[i] = value;
      data[i + 1] = value * 0.97;
      data[i + 2] = value * 0.93;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function createBalticSandTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(60813);
  const grain = ctx.createImageData(512, 512);
  const perm = makePerm(983);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4;
      const patch = fbm2D(x / 512, y / 512, perm, 4, 9);
      const shade = (patch - 0.5) * 62 + (rnd() - 0.5) * 69;
      grain.data[i] = 212 + shade;
      grain.data[i + 1] = 196 + shade;
      grain.data[i + 2] = 171 + shade;
      grain.data[i + 3] = 255;
    }
  }
  ctx.putImageData(grain, 0, 0);
  for (let i = 0; i < 4800; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const pr = 0.45 + rnd() ** 3 * 2.3;
    ctx.fillStyle = rnd() < 0.29 ? '#fff4d6' : 'rgba(79,61,43,0.62)';
    ctx.beginPath();
    ctx.ellipse(x, y, pr * 1.2, pr * 0.85, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Far-SE Steinpackung cutoff, left-curving beach path ("Strandabgang") & infinite Baltic sandy beach to horizon
export const SE_BIG_BEACH_TRANSITION = {
  stoneEndU: 132,
  rampStartU: 105,
  rampEndU: 195,
  bigBeachStartU: 118,
  bigBeachFullU: 175,
  maxU: 12500,
} as const;

export const SE_TRAMPELPFAD_BENCH_LOCAL = {
  startU: 105,
  endU: 460,
  benchU: 152.0,
  benchZ: 0.88,
} as const;

function trailCenterZ(u: number): number {
  return 0.20 * Math.sin((u - SE_TRAMPELPFAD_BENCH_LOCAL.startU) * 0.045)
    - 0.28 * THREE.MathUtils.smoothstep(u, 112, 148);
}

function beachAccessZ(t: number): number {
  return -18.5 * Math.pow(t, 1.85);
}

function beachAccessHalfWidth(t: number): number {
  const width = THREE.MathUtils.lerp(0.875, 1.35, THREE.MathUtils.smoothstep(t, 0, 0.8));
  return THREE.MathUtils.lerp(width, 0.20, THREE.MathUtils.smoothstep(t, 0.84, 1));
}

export function canGrowDikeGrass(u: number, z: number): boolean {
  if (z < -5.2 || z > 8.4) return false;
  if (u <= -21 && (z > -2.1 || Math.abs(u - BOAT_SLIP_RAMP_LOCAL.u) < BOAT_SLIP_RAMP_LOCAL.widthM / 2 + 0.4)) return false;
  if (Math.abs(u + 9.5) < 0.86 && z >= 2.3) return false;
  const { benchU, benchZ } = SE_TRAMPELPFAD_BENCH_LOCAL;
  if (Math.abs(u - benchU) < 1.4 && Math.abs(z - benchZ) < 0.8) return false;
  const { rampStartU, rampEndU } = SE_BIG_BEACH_TRANSITION;
  if (u < rampStartU) return Math.abs(z) >= 0.92;
  const t = (u - rampStartU) / (rampEndU - rampStartU);
  if (t <= 1 && Math.abs(z - beachAccessZ(t)) < beachAccessHalfWidth(t) + 0.17) return false;
  return Math.abs(z - trailCenterZ(u)) > 0.56;
}

export const SE_LILY_POND_LOCAL = {
  u: 158.0,
  z: 19.5,
  rx: 13.5,
  rz: 9.2,
  waterY: -3.46,
} as const;

export const HERON_HUNT_SPOTS = [0.82, 1.22, 1.68, 2.02] as const;

export interface HeronSpot {
  ang: number;
  bankU: number;
  bankY: number;
  bankZ: number;
  wadeU: number;
  wadeY: number;
  wadeZ: number;
  basePondYaw: number;
  approachSide: 1 | -1;
}

export interface HeronFlightPose {
  u: number;
  y: number;
  z: number;
  yaw: number;
  bodyPitch: number;
  bankRoll: number;
  legPitch: number;
  wingSpread: number;
  farScale: number;
}

/**
 * Computes the far-horizon, lateral/3-quarter-side aerial landing approach (with braking flare &
 * landing-gear leg swing) or far-disappearing takeoff arc of the Grey Heron (Ardea cinerea).
 */
export function evaluateHeronFlightArc(
  phase: 'landing' | 'taking-off',
  pRaw: number,
  homeU: number,
  homeY: number,
  homeZ: number,
  homeYaw: number,
  approachSide: 1 | -1 = 1,
  angleVarRad = 0
): HeronFlightPose {
  const p = THREE.MathUtils.clamp(pRaw, 0, 1);
  // Bench-to-pond sightline unit (~0.391, +0.920) rotated by slight per-visit variation
  const cosV = Math.cos(angleVarRad);
  const sinV = Math.sin(angleVarRad);
  const sU = 0.391 * cosV - 0.920 * sinV;
  const sZ = 0.391 * sinV + 0.920 * cosV;
  const latU = sZ;
  const latZ = -sU;

  if (phase === 'landing') {
    const startU = homeU + latU * 105.0 * approachSide + sU * 85.0;
    const startZ = homeZ + latZ * 105.0 * approachSide + sZ * 85.0;
    const startY = homeY + 21.0;

    const horizEase = 1 - Math.pow(1 - p, 1.25);
    const arcSweep = Math.sin(horizEase * Math.PI) * 16.0 * approachSide;
    const u = THREE.MathUtils.lerp(startU, homeU, horizEase) + latU * arcSweep - sU * Math.abs(arcSweep) * 0.25;
    const z = THREE.MathUtils.lerp(startZ, homeZ, horizEase) + latZ * arcSweep - sZ * Math.abs(arcSweep) * 0.25;

    const pNext = Math.min(1, p + 0.015);
    const hNext = 1 - Math.pow(1 - pNext, 1.25);
    const arcNext = Math.sin(hNext * Math.PI) * 16.0 * approachSide;
    const uNext = THREE.MathUtils.lerp(startU, homeU, hNext) + latU * arcNext - sU * Math.abs(arcNext) * 0.25;
    const zNext = THREE.MathUtils.lerp(startZ, homeZ, hNext) + latZ * arcNext - sZ * Math.abs(arcNext) * 0.25;
    const du = p < 0.985 ? uNext - u : Math.sin(homeYaw);
    const dz = p < 0.985 ? zNext - z : Math.cos(homeYaw);
    const flightYaw = Math.hypot(du, dz) > 1e-4 ? Math.atan2(du, dz) : homeYaw;

    const yawAlignT = THREE.MathUtils.smoothstep(p, 0.72, 0.98);
    let yawDiff = homeYaw - flightYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const yaw = flightYaw + yawDiff * yawAlignT;

    const y = homeY + (startY - homeY) * Math.pow(1 - p, 1.55);

    const flareIn = THREE.MathUtils.smoothstep(p, 0.68, 0.90);
    const flareSettle = 1 - THREE.MathUtils.smoothstep(p, 0.92, 1.0);
    const flareAmt = flareIn * flareSettle;

    const legSwingT = THREE.MathUtils.smoothstep(p, 0.66, 0.88);
    const legLandSettle = THREE.MathUtils.smoothstep(p, 0.92, 1.0);
    const legPitch = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(1.36, -0.28, legSwingT),
      0.0,
      legLandSettle
    );

    const bodyPitch = THREE.MathUtils.lerp(0.10, 0.0, legLandSettle) - 0.42 * flareAmt;
    const bankRoll =
      approachSide * Math.sin(p * Math.PI) * 0.22 * (1 - THREE.MathUtils.smoothstep(p, 0.65, 0.90));
    const wingSpread = 1 - THREE.MathUtils.smoothstep(p, 0.93, 1.0);
    const farScale = THREE.MathUtils.lerp(0.24, 1.0, THREE.MathUtils.smoothstep(p, 0.0, 0.14));

    return { u, y, z, yaw, bodyPitch, bankRoll, legPitch, wingSpread, farScale };
  }

  // 'taking-off': long, sweeping right-hand turn (Rechtskurve) into the far-right sky (~165 m away)
  // so the heron remains clearly seen obliquely from the side until disappearing on the horizon.
  const rightU = -sZ;
  const rightZ = sU;
  const climbP = THREE.MathUtils.clamp((p - 0.08) / 0.92, 0, 1);
  const t = Math.pow(climbP, 1.06);

  const p0U = homeU;
  const p0Z = homeZ;
  const p1U = homeU + sU * 24.0 - rightU * 12.0;
  const p1Z = homeZ + sZ * 24.0 - rightZ * 12.0;
  const p2U = homeU + sU * 68.0 + rightU * 52.0;
  const p2Z = homeZ + sZ * 68.0 + rightZ * 52.0;
  const p3U = homeU + sU * 95.0 + rightU * 135.0;
  const p3Z = homeZ + sZ * 95.0 + rightZ * 135.0;

  const evalBezier = (a: number, b: number, c: number, d: number, k: number) => {
    const ok = 1 - k;
    return ok * ok * ok * a + 3 * ok * ok * k * b + 3 * ok * k * k * c + k * k * k * d;
  };
  const evalDeriv = (a: number, b: number, c: number, d: number, k: number) => {
    const ok = 1 - k;
    return 3 * ok * ok * (b - a) + 6 * ok * k * (c - b) + 3 * k * k * (d - c);
  };

  const u = evalBezier(p0U, p1U, p2U, p3U, t);
  const z = evalBezier(p0Z, p1Z, p2Z, p3Z, t);
  const y = homeY + Math.pow(climbP, 1.18) * 24.0;

  const du = evalDeriv(p0U, p1U, p2U, p3U, t);
  const dz = evalDeriv(p0Z, p1Z, p2Z, p3Z, t);
  const departYaw = Math.hypot(du, dz) > 1e-4 ? Math.atan2(du, dz) : homeYaw;
  const yawBlend = THREE.MathUtils.smoothstep(climbP, 0.04, 0.34);
  let yawDiff = departYaw - homeYaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
  const yaw = homeYaw + yawDiff * yawBlend;

  const legTrailT = THREE.MathUtils.smoothstep(p, 0.14, 0.45);
  const legPitch = THREE.MathUtils.lerp(0.0, 1.36, legTrailT);
  const crouchPitch = p < 0.08 ? Math.sin((p / 0.08) * Math.PI) * 0.22 : 0;
  const climbPitch = -0.22 * THREE.MathUtils.smoothstep(climbP, 0.0, 0.35);
  const bodyPitch = crouchPitch + climbPitch;
  // Positive bankRoll rolls the right wing (-X) down into the clockwise Rechtskurve
  const bankRoll = Math.sin(climbP * Math.PI) * 0.25;
  const wingSpread = THREE.MathUtils.smoothstep(p, 0.0, 0.12);
  const farScale = THREE.MathUtils.lerp(1.0, 0.18, THREE.MathUtils.smoothstep(p, 0.84, 1.0));

  return { u, y, z, yaw, bodyPitch, bankRoll, legPitch, wingSpread, farScale };
}

export function balticBeachWidthAtU(u: number): number {
  // Wider Baltic beach strip ONLY from Falshöft up to the Ostseesonne Hütte (u <= -34 m)
  const gammeldammMask =
    THREE.MathUtils.smoothstep(u, -575, -515) *
    (1 - THREE.MathUtils.smoothstep(u, -52, -32));
  const gammeldammSwell = (Math.sin(u * 0.025) * 0.7 + Math.cos(u * 0.06) * 0.35) * gammeldammMask;
  const gammeldammBeach = (6.1 + gammeldammSwell) * gammeldammMask;

  // Right around and slightly past our dike standing spot (u ≈ 0..+28 m): small sandy tongue jutting into the sea
  const sandTongue = 3.55 * Math.exp(-Math.pow((u - 14) / 14, 2));

  // Wide Baltic sandy beach opening cleanly where the Steinpackung ends at the far SE dike end
  const seBigMask = THREE.MathUtils.smoothstep(
    u,
    SE_BIG_BEACH_TRANSITION.bigBeachStartU,
    SE_BIG_BEACH_TRANSITION.bigBeachFullU
  );
  const seSwell = (Math.sin(u * 0.018) * 3.4 + Math.cos(u * 0.041) * 1.6) * seBigMask;
  const seBigBeach = (25.0 + seSwell) * seBigMask;

  // Elsewhere along the dike: only a razor-thin, intermittent sand sliver / tiny sand pockets
  const tinyPockets = Math.max(0, 0.32 + 0.36 * Math.sin(u * 0.085 + 0.6) + 0.24 * Math.cos(u * 0.17));
  const pocketMask = (1 - gammeldammMask) * (1 - seBigMask);
  return Math.max(0.08, gammeldammBeach + sandTongue + seBigBeach + tinyPockets * pocketMask);
}

export function balticBeachZAt(u: number, fSea: number): number {
  const seBigMask = THREE.MathUtils.smoothstep(
    u,
    SE_BIG_BEACH_TRANSITION.bigBeachStartU,
    SE_BIG_BEACH_TRANSITION.bigBeachFullU
  );
  const landwardZ = THREE.MathUtils.lerp(-9.15, -7.6, seBigMask);
  return landwardZ - fSea * (balticBeachWidthAtU(u) + 0.75);
}

export function balticBeachYAt(u: number, fSea: number): number {
  const beachW = balticBeachWidthAtU(u);
  const seBigMask = THREE.MathUtils.smoothstep(
    u,
    SE_BIG_BEACH_TRANSITION.bigBeachStartU,
    SE_BIG_BEACH_TRANSITION.bigBeachFullU
  );
  // Gentle real Baltic berm: wider sand rises gently (-3.84 m); SE dune beach rises cleanly up to green dike toe
  const dryTopY =
    THREE.MathUtils.lerp(-3.98, -3.84, THREE.MathUtils.smoothstep(beachW, 0.35, 2.8)) +
    seBigMask * 0.62;
  const bermRipple =
    seBigMask * 0.07 * Math.sin(u * 0.045) * Math.sin(Math.min(1, fSea / 0.76) * Math.PI);
  if (fSea <= 0.76) {
    return THREE.MathUtils.lerp(dryTopY, -4.05, Math.pow(fSea / 0.76, 0.85)) + bermRipple;
  }
  return THREE.MathUtils.lerp(-4.05, -4.36, (fSea - 0.76) / 0.24);
}

export function balticShoreZAt(u: number): number {
  // At the narrow sand pockets the dike toe extends beyond the beach mesh.
  return Math.min(-10.2, balticBeachZAt(u, 0.76));
}

export function populatePloverFlightPoints(
  points: THREE.Vector3[],
  startU: number,
  startY: number,
  startZ: number,
  endU: number,
  endY: number,
  endZ: number,
  variant: PloverFlightVariant,
  rand: () => number = Math.random
): number {
  points[0].set(startU, startY, startZ);
  points[7].set(endU, endY, endZ);

  if (variant === 'nw-skim') {
    const farU = -11 - rand() * 10;
    const zOut = -16.5 - rand() * 5.0;
    const zRet = -13.1 - rand() * 1.4;
    const peakY = -2.2 + rand() * 0.95;
    points[1].set(startU - 2.6, Math.max(startY + 0.62, -3.3), Math.min(startZ - 1.5, -13.1));
    points[2].set(startU - 8.5, peakY - 0.45, THREE.MathUtils.lerp(-14.2, zOut, 0.55));
    points[3].set(farU + 3.5, peakY, zOut);
    points[4].set(farU, peakY - 0.35, zRet - 1.8);
    points[5].set(Math.min(endU - 8.5, farU * 0.35), -2.75, zRet);
    points[6].set(endU - 3.6, Math.max(endY + 0.55, -3.35), Math.min(endZ - 1.0, -12.7));
    return 9.5 + rand() * 3.3;
  }

  if (variant === 'se-arc') {
    const farU = 23 + rand() * 10;
    const zOut = -16.0 - rand() * 5.0;
    const zRet = -13.0 - rand() * 1.4;
    const peakY = -2.2 + rand() * 1.05;
    points[1].set(startU + 2.8, Math.max(startY + 0.62, -3.3), Math.min(startZ - 1.5, -13.1));
    points[2].set(startU + 8.5, peakY - 0.45, THREE.MathUtils.lerp(-14.2, zOut, 0.55));
    points[3].set(farU - 3.5, peakY, zOut);
    points[4].set(farU, peakY - 0.35, zRet - 1.8);
    points[5].set(Math.max(endU + 8.5, farU * 0.65), -2.75, zRet);
    points[6].set(endU + 3.6, Math.max(endY + 0.55, -3.35), Math.min(endZ - 1.0, -12.7));
    return 9.0 + rand() * 3.2;
  }

  if (variant === 'short-hop') {
    const dir = rand() < 0.5 ? -1 : 1;
    const span = 7.5 + rand() * 5.5;
    const zOut = -13.6 - rand() * 2.6;
    const peakY = -3.15 + rand() * 0.70;
    points[1].set(startU + dir * 2.2, Math.max(startY + 0.55, -3.35), Math.min(startZ - 1.3, -12.9));
    points[2].set(startU + dir * span * 0.55, peakY, zOut + 0.6);
    points[3].set(startU + dir * span, peakY - 0.12, zOut);
    points[4].set(startU + dir * span * 0.92, peakY - 0.25, zOut + 1.4);
    points[5].set(
      (startU + endU) * 0.5 + dir * span * 0.45,
      Math.max(peakY - 0.35, -3.25),
      Math.min(endZ - 1.2, -13.0)
    );
    points[6].set(endU + dir * 2.6, Math.max(endY + 0.50, -3.40), Math.min(endZ - 0.9, -12.5));
    return 5.8 + rand() * 2.2;
  }

  // 'seaward-loop': wider loop rising smoothly out over the Baltic before banking back
  const dir = rand() < 0.5 ? -1 : 1;
  const midU = startU + dir * (10 + rand() * 8);
  const zOut = -20.0 - rand() * 4.5;
  const peakY = -0.9 + rand() * 1.05;
  points[1].set(startU + dir * 3.0, Math.max(startY + 0.75, -3.15), Math.min(startZ - 1.8, -13.4));
  points[2].set(
    startU + dir * 7.5,
    THREE.MathUtils.lerp(startY + 0.75, peakY, 0.65),
    THREE.MathUtils.lerp(-14.0, zOut, 0.55)
  );
  points[3].set(midU - dir * 2.5, peakY, zOut);
  points[4].set(midU + dir * 2.5, peakY - 0.4, zOut + 1.5);
  points[5].set(endU + dir * 7.5, -1.85, -15.5);
  points[6].set(endU + dir * 3.4, Math.max(endY + 0.65, -3.25), Math.min(endZ - 1.2, -12.8));
  return 10.5 + rand() * 3.3;
}

export function buildPloverFlightCurve(
  startU: number,
  startY: number,
  startZ: number,
  endU: number,
  endY: number,
  endZ: number,
  variant: PloverFlightVariant,
  rand: () => number = Math.random
): { curve: THREE.CatmullRomCurve3; durationSec: number } {
  const points: THREE.Vector3[] = Array.from({ length: 8 }, () => new THREE.Vector3());
  const durationSec = populatePloverFlightPoints(
    points,
    startU,
    startY,
    startZ,
    endU,
    endY,
    endZ,
    variant,
    rand
  );
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  return { curve, durationSec };
}

export function computeFalshoftLightFactor(sunAltDeg: number): number {
  // Falshoft's small fixed lamp is only switched on after sunset.
  if (sunAltDeg >= 0) return 0;
  return THREE.MathUtils.smoothstep(-sunAltDeg, 0.5, 6.0);
}

function createGravelPathTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(71209);
  ctx.clearRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const edgeFade = Math.min(1, Math.min(y, 255 - y) / 36);
    const smoothEdge = edgeFade * edgeFade * (3 - 2 * edgeFade);
    ctx.fillStyle = `rgba(154, 150, 141, ${(smoothEdge * 0.94).toFixed(3)})`;
    ctx.fillRect(0, y, 256, 1);
  }
  for (let i = 0; i < 3800; i++) {
    const x = rnd() * 256;
    const y = 14 + rnd() * 228;
    const edgeFade = Math.min(1, Math.min(y, 255 - y) / 36);
    const sz = 1 + rnd() * 3.0;
    const g = 122 + Math.floor(rnd() * 76);
    ctx.fillStyle = `rgba(${g + 5}, ${g}, ${g - 8}, ${(edgeFade * (0.30 + rnd() * 0.36)).toFixed(3)})`;
    ctx.fillRect(x, y, sz, sz);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(60, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e7dec9';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#384b36';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#1f2e20';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Gammeldamm', 128, 42);
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillStyle = '#2d4f5c';
  ctx.fillText('Geltinger Bucht · Deich', 128, 72);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStrandkorbStripeTexture(navy: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const blueCol = navy ? '#173866' : '#1f5396';
  const stripeW = 16;
  for (let x = 0; x < 128; x += stripeW) {
    ctx.fillStyle = ((x / stripeW) & 1) === 0 ? blueCol : '#f5f2e9';
    ctx.fillRect(x, 0, stripeW, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParasolValanceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#194c99';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#e7edf7';
  ctx.fillRect(0, 52, 256, 5);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText("OP'N DIEK", 128, 37);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOpnDiekMenuTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#24292e';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#9b7349';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 182);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2e8cf';
  ctx.font = 'italic bold 22px Georgia, serif';
  ctx.fillText('Café & Restaurant', 128, 42);
  ctx.fillStyle = '#f7c95c';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText("Op'n Diek", 128, 84);
  ctx.fillStyle = '#dbe4ee';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('Fischbrötchen · Snacks', 128, 124);
  ctx.fillText('Kaffee & Kuchen · Bier', 128, 154);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPiebaldDachshundTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(90512);

  // Cream-white base coat
  ctx.fillStyle = '#f3f1ea';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle tan flank border accents (American black & tan piebald touch)
  ctx.fillStyle = '#c48544';
  ctx.beginPath();
  ctx.ellipse(98, 128, 62, 50, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(196, 118, 48, 38, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Bold glossy black piebald saddle & rump patches leaving white chest & collar break
  ctx.fillStyle = '#1c1e22';
  ctx.beginPath();
  ctx.ellipse(96, 128, 56, 46, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(198, 116, 44, 34, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(52, 82, 34, 28, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Crisp piebald ticking dots on the white areas
  for (let i = 0; i < 32; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const r = 0.7 + rnd() ** 2 * 3.8;
    ctx.fillStyle = rnd() < 0.8 ? 'rgba(28, 30, 34, 0.85)' : 'rgba(196, 133, 68, 0.8)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 0.55;
  for (let i = 0; i < 12500; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    ctx.strokeStyle = rnd() < 0.46 ? 'rgba(255,240,210,0.16)' : 'rgba(32,24,16,0.16)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 1.6 * Math.sin(x * Math.PI / 128) + rnd() - 0.5, y + 2 + rnd() * 4);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(91403);
  ctx.fillStyle = '#9ca2a8';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const s = 1 + rnd() * 2.2;
    const v = 136 + Math.floor(rnd() * 46);
    ctx.fillStyle = `rgba(${v}, ${v + 1}, ${v + 3}, ${(0.22 + rnd() * 0.28).toFixed(2)})`;
    ctx.fillRect(x, y, s, s);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWeatheredTimberTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(44219);
  ctx.fillStyle = '#8b8378';
  ctx.fillRect(0, 0, 256, 256);
  const plankW = 16;
  for (let px = 0; px < 256; px += plankW) {
    const tone = Math.floor((rnd() - 0.5) * 24);
    const r = Math.max(96, Math.min(168, 136 + tone));
    const g = Math.max(90, Math.min(160, 128 + tone));
    const b = Math.max(82, Math.min(150, 117 + tone));
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(px + 1, 0, plankW - 2, 256);
    ctx.fillStyle = 'rgba(42, 38, 33, 0.52)';
    ctx.fillRect(px, 0, 1.5, 256);
    for (let s = 0; s < 26; s++) {
      const gx = px + 2 + rnd() * (plankW - 4);
      const gy = rnd() * 256;
      const gh = 18 + rnd() * 68;
      ctx.fillStyle = rnd() > 0.45 ? 'rgba(65, 58, 50, 0.22)' : 'rgba(178, 170, 158, 0.18)';
      ctx.fillRect(gx, gy, 1.2, gh);
    }
    if (rnd() > 0.55) {
      ctx.fillStyle = 'rgba(58, 49, 40, 0.38)';
      ctx.beginPath();
      ctx.ellipse(px + plankW * 0.5, 30 + rnd() * 190, 2.2, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createOstseesonneSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f6f8fb';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#c8d2de';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 508, 188);

  ctx.textAlign = 'left';
  ctx.font = 'bold 58px system-ui, sans-serif';
  ctx.fillStyle = '#3f699c';
  ctx.fillText('Ostsee', 36, 68);
  ctx.fillStyle = '#dfb02a';
  ctx.fillText('sonne', 238, 68);

  // Tent, heart & Baltic wave icons + CAMPING
  ctx.strokeStyle = '#4f6378';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(82, 104, 18, 0, Math.PI * 2);
  ctx.moveTo(72, 114);
  ctx.lineTo(82, 92);
  ctx.lineTo(92, 114);
  ctx.stroke();

  ctx.strokeStyle = '#dfb02a';
  ctx.beginPath();
  ctx.arc(132, 104, 18, 0, Math.PI * 2);
  ctx.moveTo(123, 100);
  ctx.quadraticCurveTo(132, 118, 141, 100);
  ctx.stroke();

  ctx.strokeStyle = '#3f699c';
  ctx.beginPath();
  ctx.arc(182, 104, 18, 0, Math.PI * 2);
  ctx.moveTo(168, 102);
  ctx.lineTo(196, 102);
  ctx.moveTo(170, 110);
  ctx.lineTo(194, 110);
  ctx.stroke();

  ctx.fillStyle = '#4f6378';
  ctx.font = '600 34px system-ui, sans-serif';
  ctx.fillText('CAMPING', 218, 116);

  ctx.fillStyle = '#4472aa';
  ctx.fillRect(22, 138, 468, 38);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.fillText('klein - fein - fröhlich', 256, 165);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLageplanBoardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, 256, 320);
  ctx.strokeStyle = '#6c7a89';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 312);

  // Diagonal Ostsee water upper-right & campground parcels lower-left
  ctx.fillStyle = '#8cc2e8';
  ctx.beginPath();
  ctx.moveTo(118, 14);
  ctx.lineTo(242, 14);
  ctx.lineTo(242, 236);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#97c47a';
  ctx.beginPath();
  ctx.moveTo(22, 74);
  ctx.lineTo(112, 54);
  ctx.lineTo(212, 224);
  ctx.lineTo(156, 294);
  ctx.lineTo(28, 258);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#e7e2d5';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(30, 68);
  ctx.lineTo(112, 54);
  ctx.lineTo(224, 242);
  ctx.stroke();

  ctx.fillStyle = '#c83428';
  ctx.beginPath();
  ctx.arc(106, 70, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2d4e72';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Ostseesonne', 128, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMoinFlagTexture(variant: 0 | 1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = variant === 0 ? '#1b85c6' : '#1b2028';
  ctx.fillRect(0, 0, 96, 256);
  ctx.fillStyle = variant === 0 ? '#f0c432' : '#e43b2c';
  ctx.fillRect(0, 64, 96, 62);
  ctx.fillStyle = variant === 0 ? '#e43b2c' : '#25a05a';
  ctx.fillRect(0, 126, 96, 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const letters = variant === 0 ? ['S', 'U', 'N', '!'] : ['M', 'O', 'I', 'N'];
  letters.forEach((ch, idx) => ctx.fillText(ch, 48, 46 + idx * 60));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBarrierStripeTexture(repeats = 12): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const segW = 512 / repeats;
  for (let i = 0; i < repeats; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#cf2a24' : '#f5f7fa';
    ctx.fillRect(i * segW, 0, Math.ceil(segW + 1), 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpeedLimit10Texture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f6f8fa';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cf2a24';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(64, 64, 51, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#181c20';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('10', 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBarrierCautionSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#c4322a';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 176);
  ctx.fillStyle = '#2b2f36';
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('Betreten', 128, 46);
  ctx.fillText('des Platzes nur', 128, 78);
  ctx.fillText('nach Anmeldung!', 128, 110);
  ctx.fillStyle = '#cf2a24';
  ctx.fillRect(88, 140, 114, 14);
  ctx.beginPath();
  ctx.moveTo(46, 147);
  ctx.lineTo(94, 122);
  ctx.lineTo(94, 172);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 150;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1f4e9e';
  ctx.fillRect(0, 0, 256, 50);
  ctx.fillStyle = '#f7f9fc';
  ctx.fillRect(0, 50, 256, 50);
  ctx.fillStyle = '#cc2824';
  ctx.fillRect(0, 100, 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRedBrickTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const rnd = makeRandom(30517);
  const bw = 32;
  const bh = 16;
  for (let row = 0; row < 16; row++) {
    const off = (row % 2) * (bw * 0.5);
    for (let col = 0; col < 8; col++) {
      const shade = (rnd() - 0.5) * 38;
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          const i = ((row * bh + y) * size + (col * bw + off + x) % size) * 4;
          const grain = (rnd() - 0.5) * 22;
          const mortar = x < 2 || y < 2;
          data[i] = (mortar ? 142 : 104 + shade) + grain;
          data[i + 1] = (mortar ? 132 : 48 + shade * 0.5) + grain;
          data[i + 2] = (mortar ? 120 : 37 + shade * 0.4) + grain;
          data[i + 3] = 255;
        }
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDirtTrailTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(91843);
  ctx.fillStyle = '#7b684e';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const w = 1.4 + rnd() * 4.5;
    const h = 1.2 + rnd() * 3.5;
    const tint = rnd();
    ctx.fillStyle =
      tint < 0.35
        ? 'rgba(92, 76, 54, 0.38)'
        : tint < 0.72
          ? 'rgba(148, 128, 96, 0.32)'
          : tint < 0.88
            ? 'rgba(84, 102, 58, 0.24)'
            : 'rgba(170, 152, 120, 0.28)';
    ctx.fillRect(x, y, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function dikeElevationMeters(zCross: number): number {
  // +zCross = Inland SW (Campingplatz Ostseesonne & Gammeldamm), -zCross = Seaward NE (Ostsee)
  if (zCross <= -14) return -5.5;
  if (zCross <= -9.5) {
    const t = (zCross + 14) / 4.5;
    return THREE.MathUtils.lerp(-5.5, -3.95, t * t * (3 - 2 * t));
  }
  if (zCross <= -2.4) {
    const t = (zCross + 9.5) / 7.1;
    return THREE.MathUtils.lerp(-3.95, 0.0, t * t * (3 - 2 * t));
  }
  if (zCross <= 2.4) {
    return 0.08 * Math.cos((zCross / 2.4) * Math.PI * 0.5);
  }
  if (zCross <= 10.5) {
    const t = (zCross - 2.4) / 8.1;
    return THREE.MathUtils.lerp(0.0, -3.55, t * t * (3 - 2 * t));
  }
  return -3.55 + Math.sin(zCross * 0.05) * 0.06;
}

export function sampleGeltingWalkHeightM(u: number, z: number): number {
  let y = dikeElevationMeters(z);

  // Unified Vorhof slab (top at +0.105 m) + smooth Gammeldamm entry ramp
  if (u >= -52 && u <= -21.0 && z >= -1.9 && z <= 22.8) {
    y = Math.max(y, 0.105);
  }
  if (u >= -54.8 && u <= -48.2 && z >= -2.1 && z <= 2.1) {
    const t = THREE.MathUtils.clamp((u + 54.75) / 6.5, 0, 1);
    y = Math.max(y, THREE.MathUtils.lerp(0.125, 0.106, t * t * (3 - 2 * t)));
  }

  // Sloped campground driveway passing under the Schranke from Vorhof down onto Campingplatz Ostseesonne
  if (u >= -39.6 && u <= -33.4 && z >= 22.0 && z <= 40.0) {
    const t = THREE.MathUtils.clamp((z - 22.0) / 18.0, 0, 1);
    y = Math.max(y, THREE.MathUtils.lerp(0.105, -3.50, t * t * (3 - 2 * t)));
  }

  // Boat launch slip ramp descending smoothly off the Vorplatz into the Ostsee
  const slipHalfW = BOAT_SLIP_RAMP_LOCAL.widthM * 0.5 + 0.15;
  if (
    Math.abs(u - BOAT_SLIP_RAMP_LOCAL.u) <= slipHalfW &&
    z <= BOAT_SLIP_RAMP_LOCAL.startZ &&
    z >= BOAT_SLIP_RAMP_LOCAL.endZ
  ) {
    let slipY: number;
    if (z >= -1.9) {
      slipY = THREE.MathUtils.lerp(
        0.106,
        0.08,
        THREE.MathUtils.clamp((BOAT_SLIP_RAMP_LOCAL.startZ - z) / (BOAT_SLIP_RAMP_LOCAL.startZ + 1.9), 0, 1)
      );
    } else {
      const t = THREE.MathUtils.clamp((BOAT_SLIP_RAMP_LOCAL.startZ - z) / 14.8, 0, 1.25);
      const linearY = THREE.MathUtils.lerp(0.106, -4.62, t);
      slipY = z >= -11.0 ? Math.max(dikeElevationMeters(z) + 0.075, linearY) : linearY;
    }
    y = Math.max(y, slipY);
  }

  // Baltic sand beach strip (Gammeldamm, Sandzunge, and wide SE horizon beach)
  const seBigMask = THREE.MathUtils.smoothstep(
    u,
    SE_BIG_BEACH_TRANSITION.bigBeachStartU,
    SE_BIG_BEACH_TRANSITION.bigBeachFullU
  );
  const landwardZ = THREE.MathUtils.lerp(-9.15, -7.6, seBigMask);
  if (z <= landwardZ) {
    const w = balticBeachWidthAtU(u) + 0.75;
    const fSea = THREE.MathUtils.clamp((landwardZ - z) / Math.max(0.5, w), 0, 1);
    y = Math.max(y, balticBeachYAt(u, fSea));
  }

  return y;
}

function promenadeHeightM(u: number, z: number): number {
  if (u >= -21.2 && u <= 105.2 && Math.abs(z) <= 0.875) return 0.115;
  if (u < -54.75 && Math.abs(z) <= 1.8) return dikeElevationMeters(z) + 0.045;
  return sampleGeltingWalkHeightM(u, z);
}

export function clampGeltingWalkPosition(u: number, z: number): { u: number; y: number; z: number } {
  let cu = THREE.MathUtils.clamp(u, GELTING_WALK_BOUNDS.minU, GELTING_WALK_BOUNDS.maxU);

  const onSlipRamp = Math.abs(cu - BOAT_SLIP_RAMP_LOCAL.u) <= BOAT_SLIP_RAMP_LOCAL.widthM * 0.5;
  const minDryZ = onSlipRamp ? -12.4 : balticBeachZAt(cu, 0.70);
  const maxAllowedZ = (uu: number): number => {
    if (uu >= -59 && uu <= 116) return 149.2;
    if (uu >= 134 && uu <= 182) return 32.0;
    return GELTING_WALK_BOUNDS.dikeMaxZ;
  };
  let cz = THREE.MathUtils.clamp(z, minDryZ, maxAllowedZ(cu));

  // Slide smoothly around the Ostseesonne reception building footprint (+ wing + bench)
  const hMinU = -37.8;
  const hMaxU = -30.2;
  const hMinZ = 1.9;
  const hMaxZ = 18.0;
  if (cu > hMinU && cu < hMaxU && cz > hMinZ && cz < hMaxZ) {
    const dLeft = cu - hMinU;
    const dRight = hMaxU - cu;
    const dSea = cz - hMinZ;
    const dLand = hMaxZ - cz;
    const minD = Math.min(dLeft, dRight, dSea, dLand);
    if (minD === dLeft) cu = hMinU;
    else if (minD === dRight) cu = hMaxU;
    else if (minD === dSea) cz = hMinZ;
    else cz = hMaxZ;
  }

  // Slide smoothly around Sanitärgebäude II (H, I, M) east of Querweg 3
  const sMinU = SANITAER_2_LOCAL.u - SANITAER_2_LOCAL.widthM * 0.5;
  const sMaxU = SANITAER_2_LOCAL.u + SANITAER_2_LOCAL.widthM * 0.5;
  const sMinZ = SANITAER_2_LOCAL.z - SANITAER_2_LOCAL.depthM * 0.5;
  const sMaxZ = SANITAER_2_LOCAL.z + SANITAER_2_LOCAL.depthM * 0.5;
  if (cu > sMinU && cu < sMaxU && cz > sMinZ && cz < sMaxZ) {
    const dLeft = cu - sMinU;
    const dRight = sMaxU - cu;
    const dSea = cz - sMinZ;
    const dLand = sMaxZ - cz;
    const minD = Math.min(dLeft, dRight, dSea, dLand);
    if (minD === dLeft) cu = sMinU;
    else if (minD === dRight) cu = sMaxU;
    else if (minD === dSea) cz = sMinZ;
    else cz = sMaxZ;
  }

  // Keep walker on dry shoreline outside the far-SE lily pond ellipse
  const pDu = cu - SE_LILY_POND_LOCAL.u;
  const pDz = cz - SE_LILY_POND_LOCAL.z;
  const pRx = SE_LILY_POND_LOCAL.rx + 0.55;
  const pRz = SE_LILY_POND_LOCAL.rz + 0.55;
  const normR = Math.hypot(pDu / pRx, pDz / pRz);
  if (normR < 1.0) {
    if (normR > 1e-4) {
      cu = SE_LILY_POND_LOCAL.u + (pDu / normR);
      cz = SE_LILY_POND_LOCAL.z + (pDz / normR);
    } else {
      cz = SE_LILY_POND_LOCAL.z - pRz;
    }
  }

  cu = THREE.MathUtils.clamp(cu, GELTING_WALK_BOUNDS.minU, GELTING_WALK_BOUNDS.maxU);
  cz = THREE.MathUtils.clamp(
    cz,
    Math.abs(cu - BOAT_SLIP_RAMP_LOCAL.u) <= BOAT_SLIP_RAMP_LOCAL.widthM * 0.5 ? -12.4 : balticBeachZAt(cu, 0.70),
    maxAllowedZ(cu)
  );

  return { u: cu, y: sampleGeltingWalkHeightM(cu, cz), z: cz };
}

export type DachshundCompanionSlot = 'ahead' | 'beside-left' | 'beside-right' | 'behind';
export const DACHSHUND_COMPANION_SLOTS: readonly DachshundCompanionSlot[] = [
  'ahead',
  'beside-left',
  'beside-right',
  'behind',
];

export function computeDachshundCompanionTarget(
  viewerU: number,
  viewerZ: number,
  fwdU: number,
  fwdZ: number,
  slot: DachshundCompanionSlot,
  lateralBias = 1
): { u: number; z: number } {
  const len = Math.hypot(fwdU, fwdZ);
  const fU = len > 1e-4 ? fwdU / len : 1;
  const fZ = len > 1e-4 ? fwdZ / len : 0;
  // Right-hand perpendicular in (u, y, z): cross(fwd, +Y) = (-fZ, 0, fU)
  const rU = -fZ;
  const rZ = fU;

  let fwdOff = 0;
  let latOff = 0;
  if (slot === 'ahead') {
    fwdOff = 3.6;
    latOff = lateralBias * 0.95;
  } else if (slot === 'beside-left') {
    fwdOff = 0.4;
    latOff = -1.65;
  } else if (slot === 'beside-right') {
    fwdOff = 0.4;
    latOff = 1.65;
  } else {
    fwdOff = -2.35;
    latOff = lateralBias * 1.05;
  }

  const clamped = clampGeltingWalkPosition(
    viewerU + fU * fwdOff + rU * latOff,
    viewerZ + fZ * fwdOff + rZ * latOff
  );
  return { u: clamped.u, z: clamped.z };
}

export function dikeHeightAtEnuXZ(xEnu: number, zEnu: number): number {
  const cosT = Math.cos(DIKE_HEADING_OFFSET_RAD);
  const sinT = Math.sin(DIKE_HEADING_OFFSET_RAD);
  const uAlong = xEnu * cosT - zEnu * sinT;
  const zCross = xEnu * sinT + zEnu * cosT;
  return sampleGeltingWalkHeightM(uAlong, zCross);
}

export interface GeltingSkyTelemetry {
  enu: LocalEnuFrame;
  sunAltDeg: number;
  skyBodies: GeocentricSkyBodyState[];
  polarLocalDir: THREE.Vector3;
  andromedaLocalDir: THREE.Vector3;
  andromedaAltDeg: number;
  issPass?: {
    localDir: THREE.Vector3;
    altDeg: number;
    sunlit: boolean;
  } | null;
}

interface ApproachMatEntry {
  mat: THREE.MeshStandardMaterial;
  baseOpacity: number;
  baseTransparent: boolean;
}

export function setApproachFalshoftOpacity(group: THREE.Group, alpha: number): void {
  const a = THREE.MathUtils.clamp(alpha, 0, 1);
  const entries = group.userData.approachMatEntries as ApproachMatEntry[] | undefined;
  if (!entries) return;
  for (const entry of entries) {
    const { mat, baseOpacity, baseTransparent } = entry;
    mat.opacity = baseOpacity * a;
    const wantTransparent = baseTransparent || a < 0.995;
    if (mat.transparent !== wantTransparent) {
      mat.transparent = wantTransparent;
      mat.needsUpdate = true;
    }
    mat.depthWrite = !baseTransparent && a >= 0.995;
  }
}

const LANTERN_Y = 21.42;

export function createApproachFalshoftLighthouseGroup(
  solidMaterials?: THREE.Material[],
  forOrbitalApproach = false
): THREE.Group {
  // Photo-accurate model of Leuchtturm Falshöft (1909 Isselburger-Hütte cast-iron tower, ~25 m)
  const lhRedMat = new THREE.MeshStandardMaterial({
    color: 0xd22228,
    emissive: forOrbitalApproach ? 0x3a0709 : 0x000000,
    roughness: 0.46,
    metalness: 0.16,
  });
  const lhWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf2f5f8,
    emissive: forOrbitalApproach ? 0x2d3238 : 0x000000,
    roughness: 0.48,
    metalness: 0.12,
  });
  const masonry = createRedBrickTexture();
  masonry.repeat.set(10, 1.25);
  const lhBrickMat = new THREE.MeshStandardMaterial({
    map: masonry,
    bumpMap: masonry,
    bumpScale: 0.018,
    emissive: forOrbitalApproach ? 0x28120c : 0x000000,
    roughness: 0.90,
  });
  const lhGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1c2c38,
    roughness: 0.18,
    metalness: 0.65,
    transparent: true,
    depthWrite: false,
    opacity: 0.54,
  });
  const lhDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1a2026,
    emissive: forOrbitalApproach ? 0x0c1015 : 0x000000,
    roughness: 0.50,
    metalness: 0.45,
  });
  const lhOpticMat = new THREE.MeshStandardMaterial({
    color: 0xd8c896,
    emissive: forOrbitalApproach ? 0x383224 : 0x000000,
    roughness: 0.26,
    metalness: 0.65,
  });
  const lhTreeMat = new THREE.MeshStandardMaterial({
    color: 0x50733a,
    vertexColors: true,
    side: THREE.DoubleSide,
    emissive: forOrbitalApproach ? 0x11200f : 0x000000,
    roughness: 0.94,
  });
  const approachMats = [
    lhRedMat,
    lhWhiteMat,
    lhBrickMat,
    lhGlassMat,
    lhDarkMat,
    lhOpticMat,
    lhTreeMat,
  ];
  if (solidMaterials) {
    solidMaterials.push(...approachMats);
  }

  const lh = new THREE.Group();
  const brickPlinth = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.35, 1.5, 32), lhBrickMat);
  brickPlinth.position.y = 0.75;
  const flashing = new THREE.Mesh(new THREE.CylinderGeometry(3.02, 3.4, 0.16, 32), lhDarkMat);
  flashing.position.y = 1.58;
  lh.add(brickPlinth, flashing);

  // Keep the taper continuous across the three painted bands, seams and portholes.
  const shaftRadiusAt = (y: number) => THREE.MathUtils.lerp(3.02, 1.98, (y - 1.66) / (17.3 - 1.66));
  const paintAt = (y: number) => y >= 7.15 && y < 12.45 ? lhRedMat : lhWhiteMat;
  for (const [bottom, top] of [[1.66, 7.15], [7.15, 12.45], [12.45, 17.3]]) {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(shaftRadiusAt(top), shaftRadiusAt(bottom), top - bottom, 32, 1, true),
      paintAt(bottom)
    );
    shaft.position.y = (bottom + top) / 2;
    lh.add(shaft);
  }
  for (const fy of [3.5, 5.3, 7.15, 8.9, 10.7, 12.45, 14.25, 16]) {
    const fr = shaftRadiusAt(fy);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(fr, 0.018, 5, 32),
      paintAt(fy)
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = fy;
    lh.add(ring);
  }

  const addPorthole = (y: number, angleRad: number, radius = 0.17) => {
    const sr = shaftRadiusAt(y);
    const px = Math.sin(angleRad) * (sr + 0.02);
    const pz = Math.cos(angleRad) * (sr + 0.02);
    const pGrp = new THREE.Group();
    pGrp.position.set(px, y, pz);
    pGrp.rotation.y = angleRad;
    const pane = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.08, 12),
      lhDarkMat
    );
    pane.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.035, 6, 14),
      paintAt(y)
    );
    rim.position.z = 0.03;
    pGrp.add(pane, rim);
    lh.add(pGrp);
  };

  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4 + 0.2;
    addPorthole(7.37, angle);
    addPorthole(16.3, angle);
    if (i % 2 === 0) {
      addPorthole(10.65, angle + 0.6);
      addPorthole(13.95, angle);
    }
  }

  // 4. White lower gallery deck + 16 radial white arched console brackets + bright red railing
  const lowDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.74, 2.52, 0.42, 28), lhWhiteMat);
  lowDeck.position.y = 17.51;
  lowDeck.renderOrder = 2;
  lh.add(lowDeck);

  const bracketGeo = new THREE.BoxGeometry(0.11, 0.85, 0.56);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const br = new THREE.Mesh(bracketGeo, lhWhiteMat);
    br.position.set(Math.sin(a) * 2.24, 17.0, Math.cos(a) * 2.24);
    br.rotation.set(0.44, a, 0, 'YXZ');
    lh.add(br);
  }

  const addRailing = (yBase: number, r: number, h: number, posts: number, crossBraced: boolean) => {
    for (const ry of [yBase + h, yBase + h * 0.52]) {
      const rail = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 6, 32), lhRedMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.y = ry;
      lh.add(rail);
    }
    const postGeo = new THREE.CylinderGeometry(0.025, 0.025, h, 5);
    for (let i = 0; i < posts; i++) {
      const a = (i / posts) * Math.PI * 2;
      const post = new THREE.Mesh(postGeo, lhRedMat);
      post.position.set(Math.sin(a) * r, yBase + h * 0.5, Math.cos(a) * r);
      lh.add(post);
      if (crossBraced) {
        const aMid = ((i + 0.5) / posts) * Math.PI * 2;
        const span = 2 * r * Math.sin(Math.PI / posts);
        const diagLen = Math.hypot(span, h);
        const strutGeo = new THREE.CylinderGeometry(0.018, 0.018, diagLen, 4);
        const s1 = new THREE.Mesh(strutGeo, lhRedMat);
        const chordR = r * Math.cos(Math.PI / posts);
        s1.position.set(Math.sin(aMid) * chordR, yBase + h * 0.5, Math.cos(aMid) * chordR);
        s1.rotation.y = aMid;
        s1.rotation.z = Math.atan2(span, h);
        const s2 = s1.clone();
        s2.rotation.z = -s1.rotation.z;
        lh.add(s1, s2);
      }
    }
  };
  addRailing(17.72, 2.68, 1.12, 28, false);

  // 5. Red watchroom drum (y = 17.72 .. 20.30) + external steel ladder to upper gallery
  const watchroom = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.84, 2.58, 24), lhRedMat);
  watchroom.position.y = 19.01;
  watchroom.renderOrder = 2;
  lh.add(watchroom);

  const ladderGrp = new THREE.Group();
  ladderGrp.position.set(1.94, 19.05, 0.45);
  ladderGrp.rotation.y = -0.18;
  for (const lx of [-0.18, 0.18]) {
    const sideBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.85, 5), lhRedMat);
    sideBar.position.x = lx;
    ladderGrp.add(sideBar);
  }
  for (let ry = -1.1; ry <= 1.2; ry += 0.38) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 4), lhRedMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.y = ry;
    ladderGrp.add(rung);
  }
  lh.add(ladderGrp);

  // 6. Upper lantern gallery deck + cross-braced red railing + dark glass lantern house + inner Fresnel optic
  const upDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.32, 2.02, 0.32, 24), lhRedMat);
  upDeck.position.y = 20.32;
  upDeck.renderOrder = 2;
  lh.add(upDeck);
  addRailing(20.48, 2.24, 1.08, 16, true);

  const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 1.88, 20), lhGlassMat);
  lanternGlass.position.y = LANTERN_Y;
  lanternGlass.renderOrder = 2;
  const fresnelOptic = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 1.35, 12), lhOpticMat);
  fresnelOptic.position.y = LANTERN_Y;
  const blindArc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.67, 1.67, 1.92, 12, 1, false, Math.PI * 0.95, Math.PI * 0.62),
    lhRedMat
  );
  blindArc.position.y = LANTERN_Y;
  lh.add(lanternGlass, fresnelOptic, blindArc);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.9, 0.07), lhDarkMat);
    mullion.position.set(Math.sin(a) * 1.63, LANTERN_Y, Math.cos(a) * 1.63);
    mullion.rotation.y = a;
    lh.add(mullion);
  }

  // 7. Ribbed red conical roof + cornice band + outer eave guard rail + red ball finial & spire
  const eaveBand = new THREE.Mesh(new THREE.CylinderGeometry(1.86, 1.78, 0.42, 24), lhRedMat);
  eaveBand.position.y = 22.52;
  const roofCone = new THREE.Mesh(new THREE.ConeGeometry(1.90, 1.20, 12), lhRedMat);
  roofCone.position.y = 23.33;
  const eaveRail = new THREE.Mesh(new THREE.TorusGeometry(1.94, 0.032, 6, 28), lhRedMat);
  eaveRail.rotation.x = Math.PI / 2;
  eaveRail.position.y = 22.92;
  const finialBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.30, 10), lhRedMat);
  finialBase.position.y = 23.98;
  const finialBall = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), lhRedMat);
  finialBall.position.y = 24.16;
  const finialSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.045, 0.95, 6), lhRedMat);
  finialSpire.position.y = 24.85;
  lh.add(eaveBand, roofCone, eaveRail, finialBase, finialBall, finialSpire);

  // Batch the ironwork before adding vertex-coloured foliage. Both views use this same silhouette.
  const tower = mergeStaticMeshesByMaterial(lh);
  tower.userData.approachMatEntries = approachMats.map<ApproachMatEntry>((mat) => ({
    mat,
    baseOpacity: mat.opacity,
    baseTransparent: mat.transparent,
  }));
  const treeGeo = createCoastalCrown(3.4, 28).geometry;
  for (const [tx, tz, sx, sy] of [
    [-6.8, -4.5, 1.35, 1.15],
    [6.4, -3.8, 1.25, 1.10],
    [-5.2, 5.2, 1.40, 1.20],
    [5.8, 4.9, 1.30, 1.05],
    [0.4, -7.2, 1.20, 0.95],
    [-10.5, 1.2, 1.65, 1.28],
    [10.8, -0.6, 1.45, 1.15],
    [-2.2, 8.2, 1.35, 1.05],
  ] as const) {
    const crown = new THREE.Mesh(treeGeo, lhTreeMat);
    crown.position.set(tx, sy * 2.85, tz);
    crown.rotation.y = tx;
    crown.scale.set(sx, sy, sx * 0.92);
    crown.renderOrder = 2;
    tower.add(crown);
  }

  if (forOrbitalApproach) {
    tower.traverse((c) => {
      if (c instanceof THREE.Mesh) c.renderOrder = 25;
    });
  }

  return tower;
}

export class GeltingDikeScene {
  public readonly group = new THREE.Group();
  public readonly coastGroup = new THREE.Group();
  private readonly coastalEye = new THREE.Vector3();
  private readonly inverseEnu = new THREE.Quaternion();
  private readonly listenerRight = new THREE.Vector3();

  public coastalListener(camera: THREE.Camera): CoastalListener {
    const eye = this.coastGroup.worldToLocal(camera.getWorldPosition(this.coastalEye));
    const right = this.listenerRight.setFromMatrixColumn(camera.matrixWorld, 0)
      .applyQuaternion(this.inverseEnu.copy(this.group.quaternion).invert())
      .applyQuaternion(this.coastQuatInv).normalize();
    const { y: fog, z: rain, w: storm } = this.weather.uConditions.value;
    return {
      inlandM: eye.z - balticShoreZAt(eye.x),
      heightM: eye.y - GELTING_WALK_BOUNDS.waterY,
      rightZ: right.z,
      daylight: THREE.MathUtils.smoothstep(this.lastSunAltDeg, -5, 5),
      rain, storm, fog,
    };
  }

  private initialized = false;
  private weather!: CoastalUniforms;
  readonly forecast = new CoastalWeather();
  private rain!: ReturnType<typeof createCoastalRain>;
  private weatherTime = -1;
  private readonly wetSurfaces: { mat: THREE.MeshStandardMaterial; dry: THREE.Color; roughness: number }[] = [];
  private auroraMat!: THREE.ShaderMaterial;
  private auroraMesh!: THREE.Mesh;
  private seaMat!: THREE.ShaderMaterial;
  private seaPlane!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private pondWaterMat: THREE.ShaderMaterial | null = null;
  private distantCoastMat!: THREE.ShaderMaterial;
  private aeroeBeaconSprite!: THREE.Sprite;
  private aeroeBeaconMat!: THREE.SpriteMaterial;
  private sailMat!: THREE.ShaderMaterial;
  private hullMat!: THREE.ShaderMaterial;
  private sailboatSailInst!: THREE.InstancedMesh;
  private sailboatHullInst!: THREE.InstancedMesh;
  private readonly boatDummy = new THREE.Object3D();
  private readonly ploverBirds: Array<{
    spot: PloverSpot;
    root: THREE.Group;
    bodyPivot: THREE.Group;
    headPivot: THREE.Group;
    leftLegPivot: THREE.Group;
    rightLegPivot: THREE.Group;
    foldedWings: THREE.Group;
    leftFlyWingPivot: THREE.Group;
    rightFlyWingPivot: THREE.Group;
    flightCurve: THREE.CatmullRomCurve3;
    flightPoints: THREE.Vector3[];
    perchY: number;
    curU: number;
    curFSea: number;
    targetU: number;
    targetFSea: number;
    walkSpeedMps: number;
    walkPauseSec: number;
    state: 'ground' | 'flying';
    stateTimeSec: number;
    stateDurationSec: number;
    lastVariant: PloverFlightVariant;
    flapHz: number;
    glide1T: number;
    glide2T: number;
    landU: number;
    landFSea: number;
    landRunDir: number;
    yawCur: number;
    rollCur: number;
    pitchCur: number;
    stridePhase: number;
  }> = [];
  private lastPloverElapsedSec = -1;
  private visitors!: ReturnType<typeof createGeltingVisitors>;
  private visitorTimeSec = 0;
  private terrainMat!: THREE.MeshStandardMaterial;
  private readonly grassPatches: { mesh: THREE.InstancedMesh; center: number; count: number }[] = [];
  private readonly shrubCrowns: ReturnType<typeof createCoastalCrown>[] = [];
  private readonly rockPatches: { mesh: THREE.InstancedMesh; center: number }[] = [];
  private granite!: THREE.IcosahedronGeometry;
  private distantGranite!: THREE.IcosahedronGeometry;
  private pathMat!: THREE.MeshStandardMaterial;
  private vorhofMat!: THREE.MeshStandardMaterial;
  private fencePostMat!: THREE.MeshStandardMaterial;
  private fenceRailMat!: THREE.MeshStandardMaterial;
  private windowMat!: THREE.MeshBasicMaterial;
  private terraceLampMat!: THREE.MeshStandardMaterial;
  private readonly terraceLight = { value: 0 };
  private moonMat!: THREE.ShaderMaterial;
  private moonMesh!: THREE.Mesh;
  private andromedaMat!: THREE.ShaderMaterial;
  private andromedaMesh!: THREE.Mesh;
  private readonly planetSprites = new Map<string, THREE.Sprite>();
  private beaconMat!: THREE.MeshBasicMaterial;
  private beaconMesh!: THREE.Mesh;
  private issPassSprite!: THREE.Sprite;
  private meteorLine!: THREE.Line;
  private meteorMat!: THREE.LineBasicMaterial;
  private panoMat!: THREE.ShaderMaterial;
  private panoMesh!: THREE.Mesh;

  private ambientLight!: THREE.AmbientLight;
  private skyFillLight!: THREE.HemisphereLight;
  private moonLight!: THREE.DirectionalLight;
  private shFlagMesh: THREE.Mesh | null = null;
  private dachshund: {
    root: THREE.Group;
    bodyPivot: THREE.Group;
    neckPivot: THREE.Group;
    headPivot: THREE.Group;
    leftEarPivot: THREE.Group;
    rightEarPivot: THREE.Group;
    tailPivot: THREE.Group;
    legs: ((phase: number, activity: number) => void)[];
    curU: number;
    curZ: number;
    targetU: number;
    targetZ: number;
    speedMps: number;
    yawCur: number;
    state: 'running' | 'sniffing' | 'greeting' | 'companion';
    pauseSec: number;
    stridePhase: number;
    tailPhase: number;
    legsSinceVisit: number;
    companionSlot: DachshundCompanionSlot;
    companionSlotTimerSec: number;
    companionLateralSign: 1 | -1;
    idleLeaveSec: number;
    companionMoving: boolean;
    gait: number;
  } | null = null;
  private prevViewerCoastU: number | null = null;
  private prevViewerCoastZ: number | null = null;
  private viewerFwdU = 1;
  private viewerFwdZ = 0;
  private viewerWalkSec = 0;
  private viewerIdleSec = 0;
  private viewerSpeedMps = 0;
  private porpoisePods: {
    members: {
      root: THREE.Group;
      bodyPivot: THREE.Group;
      rippleMesh: THREE.Mesh;
      rippleMat: THREE.MeshBasicMaterial;
      scale: number;
      offsetRight: number;
      offsetBack: number;
      delaySec: number;
      rippleAgeSec: number;
      rippleTriggered: boolean;
      active: boolean;
    }[];
    state: 'submerged' | 'surfacing';
    timerSec: number;
    breathsLeft: number;
    breathDurationSec: number;
    gapBetweenBreathsSec: number;
    inGap: boolean;
    curU: number;
    curZ: number;
    headingRad: number;
    speedMps: number;
    activeCount: number;
    hasSurfacedOnce: boolean;
  }[] = [];
  private balticTerns: {
    root: THREE.Group;
    bodyPivot: THREE.Group;
    headPivot: THREE.Group;
    leftWingPivot: THREE.Group;
    rightWingPivot: THREE.Group;
    leftOuterWing: THREE.Group;
    rightOuterWing: THREE.Group;
    tailPivot: THREE.Group;
    splashGroup: THREE.Group;
    splashRing: THREE.Mesh;
    splashRingMat: THREE.MeshBasicMaterial;
    splashPlume: THREE.Group;
    splashPlumeMat: THREE.MeshBasicMaterial;
    splashAgeSec: number;
    state: 'cruising' | 'hovering' | 'diving' | 'submerged' | 'climbing';
    curU: number;
    curY: number;
    curZ: number;
    targetU: number;
    targetY: number;
    targetZ: number;
    yawCur: number;
    bankCur: number;
    pitchCur: number;
    speedMps: number;
    diveVy: number;
    flapPhase: number;
    stateTimerSec: number;
    stateDurationSec: number;
    willDiveAfterHover: boolean;
    firstDivePending: boolean;
  }[] = [];

  private pondHeron: {
    root: THREE.Group;
    bodyPivot: THREE.Group;
    leftLegPivot: THREE.Group;
    rightLegPivot: THREE.Group;
    neckLower: THREE.Group;
    neckUpper: THREE.Group;
    headPivot: THREE.Group;
    lowerBillPivot: THREE.Group;
    leftWingPivot: THREE.Group;
    leftOuterWing: THREE.Group;
    rightWingPivot: THREE.Group;
    rightOuterWing: THREE.Group;
    caughtFishPivot: THREE.Group;
    caughtFishTail: THREE.Group;
    splashGroup: THREE.Group;
    splashRing: THREE.Mesh;
    splashRingMat: THREE.MeshBasicMaterial;
    splashPlume: THREE.Group;
    splashPlumeMat: THREE.MeshBasicMaterial;
    splashAgeSec: number;
    splashFired: boolean;
    firstApproachTriggered: boolean;
    wadeRippleFired: boolean;
    approachSide: 1 | -1;
    angleVarRad: number;
    stepPhase: number;
    state:
      | 'away'
      | 'landing'
      | 'settling'
      | 'wading'
      | 'standing'
      | 'stalking'
      | 'striking'
      | 'handling'
      | 'resting'
      | 'taking-off';
    timerSec: number;
    stateDurationSec: number;
    spots: HeronSpot[];
    spotIdx: number;
    huntFacing: 1 | -1;
    bankU: number;
    bankY: number;
    bankZ: number;
    wadeU: number;
    wadeY: number;
    wadeZ: number;
    basePondYaw: number;
    landingYaw: number;
    homeYaw: number;
    curU: number;
    curY: number;
    curZ: number;
    yawCur: number;
    flapPhase: number;
  } | null = null;

  private pondFish: {
    root: THREE.Group;
    tailPivot: THREE.Group;
    splashGroup: THREE.Group;
    splashRing: THREE.Mesh;
    splashRingMat: THREE.MeshBasicMaterial;
    splashPlume: THREE.Group;
    splashPlumeMat: THREE.MeshBasicMaterial;
    state: 'waiting' | 'leaping';
    timerSec: number;
    leapAgeSec: number;
    leapDurationSec: number;
    startU: number;
    startZ: number;
    endU: number;
    endZ: number;
    peakH: number;
    splashAgeSec: number;
    splashFired: boolean;
    firstJumpPending: boolean;
  } | null = null;

  public onFishSplash: ((distanceM: number) => void) | null = null;

  private readonly solidMaterials: THREE.Material[] = [];
  private readonly coastQuatInv = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    -DIKE_HEADING_OFFSET_RAD
  );

  private starDimFactor = 0.0;
  private auroraEnabled = false;
  private panoEnabled = false;
  private hasCustomPanoTex = false;
  private panoYawDeg = 0;
  private customPanoObjectUrl: string | null = null;
  private customPanoCheckedDefault = false;

  public lastBodies: GeocentricSkyBodyState[] = [];
  public lastEnu: LocalEnuFrame | null = null;
  public lastSunAltDeg = -20;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly tmpIssDir = new THREE.Vector3();
  private readonly tmpEnuInv = new THREE.Quaternion();
  private readonly tmpMeteorStart = new THREE.Vector3();
  private readonly tmpMeteorEnd = new THREE.Vector3();
  private readonly tmpBeamLook = new THREE.Vector3(0, 1.75, 0);
  private readonly polarLocalDir = new THREE.Vector3(
    0,
    Math.sin(GELTING_DIKE_LOCATION.latDeg * (Math.PI / 180)),
    -Math.cos(GELTING_DIKE_LOCATION.latDeg * (Math.PI / 180))
  ).normalize();
  private readonly tmpAndromedaLocalDir = new THREE.Vector3();
  private readonly tmpPloverPos = new THREE.Vector3();
  private readonly tmpPloverVel = new THREE.Vector3();
  private readonly tmpPloverNextVel = new THREE.Vector3();
  private lastSkyBodiesMs = -Infinity;
  private lastSkyEnuKey = '';
  private lastIssCheckMs = -Infinity;
  private lastIssAltDeg = -90;
  private cachedIssPass: GeltingSkyTelemetry['issPass'] = null;
  private readonly cachedIssLocalDir = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.group.name = 'GeltingDikeWorld';
    this.group.visible = false;
    this.coastGroup.rotation.y = DIKE_HEADING_OFFSET_RAD;
    this.group.add(this.coastGroup);
  }

  public ensureInitialized(lite = false): void {
    if (this.initialized) return;
    this.initialized = true;

    // Local lighting calibrated for clear nocturnal coastline silhouette + twilight/day response
    this.ambientLight = new THREE.AmbientLight(0x526b98, 0.80);
    this.skyFillLight = new THREE.HemisphereLight(0x7ca2e4, 0x1d2d1b, 0.78);
    this.moonLight = new THREE.DirectionalLight(0xd9e6ff, 0.62);
    this.moonLight.position.set(35, 52, -25);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    this.moonLight.shadow.camera.near = 2;
    this.moonLight.shadow.normalBias = 0.04;
    this.group.add(this.ambientLight, this.skyFillLight, this.moonLight, this.moonLight.target);

    this.weather = createCoastalUniforms();
    this.weather.uLite.value = lite;
    const atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(ATMO_DOME_RADIUS_M, 48, 24), createGeltingSky(this.weather));
    atmoMesh.renderOrder = -800;
    atmoMesh.frustumCulled = false;

    // 1b. Optional Aurora Borealis Northern Curtain over the Baltic Sea — full 6-color physical emission spectrum
    const auroraGLSL = /* glsl */ `
        float hash12(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 34.45);
          return fract(p.x * p.y);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
            mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        vec4 auroraLight(vec3 d, float opacity) {
          if (d.y < 0.075 || d.y > 0.78) return vec4(0.0);
          // Keep aurora focused cleanly in the northern sky sector (NW -> N -> NE) above sea horizon
          float northFocus = smoothstep(0.18, 0.78, -d.z);
          if (northFocus < 0.01) return vec4(0.0);

          float az = atan(d.x, -d.z);
          float foldA = az * 3.4 + sin(az * 1.9 + uTime * 0.08) * 0.75;
          float foldB = az * 4.8 - cos(az * 1.5 - uTime * 0.065) * 0.65;

          // Curtain A: primary crisp lower-mid ribbon (~95-200 km)
          float nA1 = noise(vec2(foldA + uTime * 0.055, 1.7));
          float nA2 = noise(vec2(az * 9.5 - uTime * 0.095, d.y * 2.2 - uTime * 0.045));
          float curtainA = smoothstep(0.30, 0.84, nA1 * 0.54 + nA2 * 0.46);
          float raysA = 0.58 + 0.42 * sin(az * 34.0 + nA1 * 9.0 + uTime * 0.42);
          float hBandA = smoothstep(0.085, 0.175, d.y) * (1.0 - smoothstep(0.28, 0.56, d.y));
          float bandA = curtainA * raysA * hBandA;

          // Curtain B: high-altitude billowing pillars (~180-350 km crown)
          float nB1 = noise(vec2(foldB - uTime * 0.045, 4.3));
          float nB2 = noise(vec2(az * 7.6 + uTime * 0.075, d.y * 1.5 - uTime * 0.035));
          float curtainB = smoothstep(0.34, 0.85, nB1 * 0.58 + nB2 * 0.42);
          float raysB = 0.62 + 0.38 * sin(az * 24.0 - nB1 * 7.5 - uTime * 0.32);
          float hBandB = smoothstep(0.18, 0.30, d.y) * (1.0 - smoothstep(0.48, 0.76, d.y));
          float bandB = curtainB * raysB * hBandB;

          // Calm phased substorm color cycle (~76.6 s): emerald/cyan -> golden-yellow -> crimson/violet
          float cycle = uTime * 0.082;
          float cyanPhase = pow(0.5 + 0.5 * cos(cycle), 1.5);
          float goldPhase = pow(0.5 + 0.5 * cos(cycle - 2.0944), 1.8);
          float redPhase  = pow(0.5 + 0.5 * cos(cycle - 4.1888), 1.8);

          float goldWave = 0.5 + 0.5 * sin(az * 1.8 - uTime * 0.085 + nA1 * 2.4);
          float redWave  = 0.5 + 0.5 * sin(az * 1.4 + uTime * 0.065 + nB1 * 2.2);
          float pinkWave = 0.5 + 0.5 * sin(az * 2.6 + uTime * 0.105 - nA2 * 2.0);
          float cyanWave = 0.5 + 0.5 * sin(az * 2.8 - uTime * 0.110 + nA1 * 2.6);

          // Full 6-color auroral emission spectrum
          vec3 magentaFringe = vec3(0.98, 0.22, 0.60); // N2 lower border (~85-100 km)
          vec3 emeraldGreen  = vec3(0.14, 0.96, 0.50); // O 557.7 nm core (~100-150 km)
          vec3 goldenYellow  = vec3(0.98, 0.88, 0.22); // active green+red golden surge
          vec3 cyanBlue      = vec3(0.14, 0.78, 1.00); // N2+ 427.8/470.9 nm electric streaks
          vec3 crimsonRed    = vec3(0.96, 0.14, 0.22); // O 630.0 nm storm upper crown (~200-350 km)
          vec3 royalViolet   = vec3(0.58, 0.22, 0.96); // N2+ high-altitude top rays

          float lowerFringe = smoothstep(0.085, 0.135, d.y) * (1.0 - smoothstep(0.145, 0.215, d.y));
          float coreBand    = smoothstep(0.12, 0.20, d.y) * (1.0 - smoothstep(0.29, 0.46, d.y));
          float midBand     = smoothstep(0.17, 0.28, d.y) * (1.0 - smoothstep(0.40, 0.60, d.y));
          float highBand    = smoothstep(0.25, 0.46, d.y);
          float tipBand     = smoothstep(0.36, 0.70, d.y);

          float goldMask = clamp(0.16 + 0.78 * goldPhase * (0.45 + 0.55 * goldWave), 0.0, 0.92) * coreBand;
          float pinkMask = lowerFringe * (0.28 + 0.62 * (0.5 * pinkWave + 0.5 * redPhase));
          float cyanMask = clamp(0.10 + 0.58 * cyanPhase * (0.45 + 0.55 * cyanWave), 0.0, 0.68) * midBand;
          float redAmt   = clamp(0.22 + 0.74 * redPhase * (0.45 + 0.55 * redWave), 0.0, 0.96);

          vec3 colA = mix(emeraldGreen, goldenYellow, goldMask);
          colA = mix(colA, magentaFringe, pinkMask);
          colA = mix(colA, cyanBlue, cyanMask);

          vec3 upperCrown = mix(crimsonRed, royalViolet, tipBand * (0.48 + 0.52 * sin(uTime * 0.075 + az)));
          colA = mix(colA, upperCrown, highBand * redAmt * 0.88);

          vec3 colB = mix(mix(goldenYellow, crimsonRed, smoothstep(0.20, 0.40, d.y)), upperCrown, 0.65);
          colB = mix(colB, emeraldGreen, (1.0 - smoothstep(0.18, 0.34, d.y)) * 0.55 * (0.45 + 0.55 * cyanPhase));

          float wSum = max(bandA + bandB * 0.78, 1e-4);
          vec3 col = (colA * bandA + colB * (bandB * 0.78)) / wSum;

          float alpha = clamp((bandA + bandB * 0.78) * northFocus * opacity * 0.68, 0.0, 0.95);
          return vec4(col * alpha * 1.48, alpha);
        }
    `;
    this.auroraMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.weather.uTime,
        uOpacity: { value: 0 },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vDir;
        ${auroraGLSL}
        void main() {
          #include <logdepthbuf_fragment>
          vec4 light = auroraLight(normalize(vDir), uOpacity);
          if (light.a < 0.004) discard;
          gl_FragColor = light;
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    this.auroraMesh = new THREE.Mesh(new THREE.SphereGeometry(ATMO_DOME_RADIUS_M * 0.94, 48, 24), this.auroraMat);
    this.auroraMesh.renderOrder = -790;
    this.auroraMesh.frustumCulled = false;
    this.auroraMesh.visible = false;
    this.group.add(this.auroraMesh);

    // 1c. Optional 360° Custom Panorama Overlay Shell (feathered cleanly below treeline/horizon)
    this.panoMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: null },
        uHasTex: { value: 0 },
        uOpacity: { value: 0 },
        uYawOffset: { value: 0 },
        uTint: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D uMap;
        uniform float uHasTex;
        uniform float uOpacity;
        uniform float uYawOffset;
        uniform float uTint;
        varying vec3 vLocalDir;
        void main() {
          #include <logdepthbuf_fragment>
          if (uHasTex < 0.5 || uOpacity < 0.005) discard;
          vec3 d = normalize(vLocalDir);
          float elev = asin(clamp(d.y, -1.0, 1.0));
          // Feather above +26 deg so the astronomical night sky/stars remain unobstructed
          float skyFeather = 1.0 - smoothstep(0.08, 0.44, elev);
          if (skyFeather <= 0.005) discard;
          float az = atan(d.x, -d.z) + uYawOffset;
          float u = fract(az / 6.2831853 + 0.5);
          float v = clamp(elev / 3.14159265 + 0.5, 0.002, 0.998);
          vec3 col = texture2D(uMap, vec2(u, v)).rgb * uTint;
          gl_FragColor = vec4(col, skyFeather * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    this.panoMesh = new THREE.Mesh(new THREE.SphereGeometry(2100, 64, 32), this.panoMat);
    this.panoMesh.renderOrder = -760;
    this.panoMesh.frustumCulled = false;
    this.panoMesh.visible = false;
    this.group.add(this.panoMesh);

    // 2. Sculpted Coastal Dike & Inland Campground Terrain Mesh (horizon-wide 26 km coastline x 14 km inland)
    const lenU = 26000;
    const widthZ = 14000;
    const outerSegments = lite ? 24 : 36;
    const inlandSegments = lite ? 32 : 48;
    const segU = 176 + 2 * outerSegments;
    const segZ = 68 + inlandSegments;
    const tPos: number[] = [];
    const tUv: number[] = [];
    const tCol: number[] = [];
    const turf = makePerm(481);
    const tIdx: number[] = [];

    for (let iz = 0; iz <= segZ; iz++) {
      const zCross = iz < 4 ? -12 - (4 - iz) * 3 :
        iz <= 68 ? (iz - 36) * 0.375 : 12 + ((iz - 68) / inlandSegments) ** 3 * (widthZ - 12);
      const y = dikeElevationMeters(zCross);
      for (let iu = 0; iu <= segU; iu++) {
        const u = (iu - outerSegments) * 2.5 - 65;
        const edgeSpan = outerSegments * 2.5;
        const uAlong = u < -65 ? -65 - ((-65 - u) / edgeSpan) ** 3 * (lenU / 2 - 65)
          : u > 375 ? 375 + ((u - 375) / edgeSpan) ** 3 * (lenU / 2 - 375) : u;
        const tuft = fbm2D(uAlong / 98, zCross / 52, turf, 4, 8);
        const dry = THREE.MathUtils.smoothstep(tuft, 0.32, 0.76);
        tCol.push(0.55 + dry * 1.16, 0.72 + dry * 0.52, 0.67 + dry * 0.36);
        tPos.push(uAlong, y, zCross);
        tUv.push(uAlong / 3.6, zCross / 3.6);
      }
    }
    const cols = segU + 1;
    for (let iz = 0; iz < segZ; iz++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iz * cols + iu;
        const b = a + 1;
        const c = (iz + 1) * cols + iu;
        const d = c + 1;
        tIdx.push(a, c, b, b, c, d);
      }
    }
    const terrainGeo = new THREE.BufferGeometry();
    terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
    terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
    terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCol, 3));
    terrainGeo.setIndex(tIdx);
    terrainGeo.computeVertexNormals();

    const grass = createGrassTexture();
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: grass,
      bumpMap: grass,
      bumpScale: 0.024,
      vertexColors: true,
      color: 0xfff9e1,
      roughness: 0.94,
      metalness: 0.02,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    this.solidMaterials.push(this.terrainMat);
    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.renderOrder = 1;
    terrainMesh.frustumCulled = false;
    this.coastGroup.add(terrainMesh);

    // 2a. Coastal Riprap Stone Revetment ("Steinpackung") on the lower seaward dike slope
    this.buildDikeStoneRevetment();

    // 2b. Dike crown gravel footpath SE + Gammeldamm asphalt coastal road & arrival forecourt from Falshöft
    this.pathMat = new THREE.MeshStandardMaterial({
      map: createGravelPathTexture(),
      color: 0xb6afa3,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      opacity: 1,
    });
    const crownPathLen = 126.4;
    const crownPath = new THREE.Mesh(new THREE.PlaneGeometry(crownPathLen, 1.75), this.pathMat);
    crownPath.receiveShadow = true;
    crownPath.rotation.x = -Math.PI / 2;
    crownPath.position.set(42.0, 0.115, 0.0); // Starts cleanly at Vorhof SE edge (u = -21.2) to left-curving SE Strandabgang (u = +105.2)
    crownPath.renderOrder = 3;
    this.coastGroup.add(crownPath);

    const asphaltTex = createAsphaltTexture();
    asphaltTex.repeat.set(60, 1);
    const asphaltRoadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      color: 0xd0d4da,
      roughness: 0.92,
      metalness: 0.03,
      transparent: false,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      opacity: 1,
    });
    const vorhofTex = createAsphaltTexture();
    vorhofTex.wrapS = THREE.RepeatWrapping;
    vorhofTex.wrapT = THREE.RepeatWrapping;
    vorhofTex.repeat.set(6, 5);
    this.vorhofMat = new THREE.MeshStandardMaterial({
      map: vorhofTex,
      bumpMap: vorhofTex,
      bumpScale: 0.012,
      color: 0xd5cfc6,
      roughness: 0.92,
      metalness: 0.03,
      transparent: false,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      opacity: 1,
    });
    this.solidMaterials.push(asphaltRoadMat, this.vorhofMat);
    for (const mat of [this.pathMat, asphaltRoadMat, this.vorhofMat]) {
      this.wetSurfaces.push({ mat, dry: mat.color.clone(), roughness: mat.roughness });
    }

    // Gammeldamm coastal road hugging the dike crown from Falshöft (u = -575) to Forecourt (u = -50)
    const gdLen = 525;
    const gdGeo = new THREE.PlaneGeometry(gdLen, 3.6, 1, 8);
    gdGeo.rotateX(-Math.PI / 2);
    const gdPos = gdGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gdPos.count; i++) {
      const zLocal = gdPos.getZ(i);
      gdPos.setY(i, dikeElevationMeters(zLocal) + 0.045);
    }
    gdGeo.computeVertexNormals();
    const gammeldammRoad = new THREE.Mesh(gdGeo, asphaltRoadMat);
    gammeldammRoad.receiveShadow = true;
    gammeldammRoad.position.set(-50 - gdLen * 0.5, 0, 0);
    gammeldammRoad.renderOrder = 3;
    this.coastGroup.add(gammeldammRoad);

    // Sloped earthen embankment supporting the unified Vorhof (Vorplatz + Hütte + Op'n Diek at u = -52..-21.0, z = -1.9..22.8)
    const fcU0 = -52;
    const fcU1 = -21.0;
    const fcZ0 = -1.9;
    const fcZ1 = 22.8;
    const fcTopY = 0.08;
    const fcBotY = -3.70;
    const skirt = 5.2;
    const mVerts = [
      fcU0, fcTopY, fcZ0,
      fcU1, fcTopY, fcZ0,
      fcU1, fcTopY, fcZ1,
      fcU0, fcTopY, fcZ1,
      fcU0 - skirt, fcBotY, fcZ0 - 2.0,
      fcU1 + skirt, fcBotY, fcZ0 - 2.0,
      fcU1 + skirt, fcBotY, fcZ1 + skirt,
      fcU0 - skirt, fcBotY, fcZ1 + skirt,
    ];
    const mIndices = [
      0, 3, 2, 0, 2, 1,
      0, 1, 5, 0, 5, 4,
      1, 2, 6, 1, 6, 5,
      2, 3, 7, 2, 7, 6,
      3, 0, 4, 3, 4, 7,
    ];
    const moundGeo = new THREE.BufferGeometry();
    moundGeo.setAttribute('position', new THREE.Float32BufferAttribute(mVerts, 3));
    const moundUv = mVerts.filter((_, i) => i % 3 !== 1).map((v) => v / 3.6);
    moundGeo.setAttribute('uv', new THREE.Float32BufferAttribute(moundUv, 2));
    moundGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(mVerts.length).fill(1), 3));
    moundGeo.setIndex(mIndices);
    moundGeo.computeVertexNormals();
    const moundMesh = new THREE.Mesh(moundGeo, this.terrainMat);
    moundMesh.receiveShadow = true;
    moundMesh.renderOrder = 1;
    this.coastGroup.add(moundMesh);

    // Unified single-surface Vorhof slab cleanly above dike crest (top = +0.105 m, zero grass bleed-through)
    const forecourtPad = new THREE.Mesh(
      new THREE.BoxGeometry(fcU1 - fcU0, 0.18, fcZ1 - fcZ0),
      this.vorhofMat
    );
    forecourtPad.receiveShadow = true;
    forecourtPad.position.set((fcU0 + fcU1) * 0.5, 0.015, (fcZ0 + fcZ1) * 0.5);
    forecourtPad.renderOrder = 2;
    this.coastGroup.add(forecourtPad);

    // Smooth entry ramp connecting Gammeldamm crest (u = -54.75, y = +0.125) flush onto the unified Vorhof (u = -48.25, y = +0.106)
    const rampGeo = new THREE.PlaneGeometry(6.5, 4.2, 6, 1);
    rampGeo.rotateX(-Math.PI / 2);
    const rPos = rampGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i);
      const t = THREE.MathUtils.clamp((rx + 3.25) / 6.5, 0, 1);
      rPos.setY(i, THREE.MathUtils.lerp(0.125, 0.106, t * t * (3 - 2 * t)));
    }
    rampGeo.computeVertexNormals();
    const forecourtRamp = new THREE.Mesh(rampGeo, this.vorhofMat);
    forecourtRamp.receiveShadow = true;
    forecourtRamp.position.set(-51.5, 0, 0.0);
    forecourtRamp.renderOrder = 3;
    this.coastGroup.add(forecourtRamp);

    // Sloped campground driveway passing under the Schranke in the SAME unified Vorhof surface down into Campingplatz Ostseesonne
    const driveGeo = new THREE.PlaneGeometry(6.2, 18.0, 1, 12);
    driveGeo.rotateX(-Math.PI / 2);
    const dUv = driveGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < dUv.count; i++) {
      dUv.setXY(i, dUv.getX(i) * 0.25, dUv.getY(i) * 0.7);
    }
    const dPos = driveGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dPos.count; i++) {
      const dz = dPos.getZ(i);
      const t = THREE.MathUtils.clamp((dz + 9.0) / 18.0, 0, 1);
      dPos.setY(i, THREE.MathUtils.lerp(0.105, -3.50, t * t * (3 - 2 * t)));
    }
    driveGeo.computeVertexNormals();
    const entranceDriveway = new THREE.Mesh(driveGeo, this.vorhofMat);
    entranceDriveway.receiveShadow = true;
    entranceDriveway.position.set(-36.5, 0, 31.0);
    entranceDriveway.renderOrder = 3;
    this.coastGroup.add(entranceDriveway);

    // Red-brick pump house (Schöpfwerk) along Gammeldamm inland slope (~68 m NW)
    const brickMat = new THREE.MeshStandardMaterial({
      map: createRedBrickTexture(),
      roughness: 0.9,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const corRoofMat = new THREE.MeshStandardMaterial({
      color: 0x2c3238,
      roughness: 0.78,
      metalness: 0.18,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    this.solidMaterials.push(brickMat, corRoofMat);
    const pumpGroup = new THREE.Group();
    pumpGroup.position.set(GAMMELDAMM_PUMPHOUSE_LOCAL.u, -3.55, GAMMELDAMM_PUMPHOUSE_LOCAL.z);
    pumpGroup.rotation.y = 0.08;
    const pumpBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.8, 2.9), brickMat);
    pumpBody.castShadow = true;
    pumpBody.receiveShadow = true;
    pumpBody.position.y = 1.9;
    pumpBody.renderOrder = 2;
    const pumpRoofGeo = new THREE.ConeGeometry(3.2, 1.15, 4);
    pumpRoofGeo.rotateY(Math.PI / 4);
    const pumpRoof = new THREE.Mesh(pumpRoofGeo, corRoofMat);
    pumpRoof.castShadow = true;
    pumpRoof.scale.set(1.05, 1.0, 0.78);
    pumpRoof.position.y = 4.35;
    pumpRoof.renderOrder = 2;
    const pumpAnnex = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.3, 1.4), brickMat);
    pumpAnnex.castShadow = true;
    pumpAnnex.receiveShadow = true;
    pumpAnnex.position.set(1.2, 1.15, -1.9);
    pumpAnnex.renderOrder = 2;
    pumpGroup.add(pumpBody, pumpRoof, pumpAnnex);
    this.coastGroup.add(pumpGroup);

    // Wooden dike stairs leading down toward the campground meadow
    this.fencePostMat = new THREE.MeshStandardMaterial({
      color: 0x5c4b3a,
      roughness: 0.92,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    this.fenceRailMat = new THREE.MeshStandardMaterial({
      color: 0x675341,
      roughness: 0.92,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    this.solidMaterials.push(this.fencePostMat, this.fenceRailMat);
    const stairGeo = new THREE.BoxGeometry(1.4, 0.08, 0.36);
    for (let sz = 2.6; sz <= 9.8; sz += 0.72) {
      const step = new THREE.Mesh(stairGeo, this.fenceRailMat);
      step.castShadow = true;
      step.receiveShadow = true;
      step.position.set(-9.5, dikeElevationMeters(sz) + 0.06, sz);
      step.renderOrder = 2;
      this.coastGroup.add(step);
    }

    // Small coastal wooden info sign on the dike shoulder
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 1.35, 6), this.fencePostMat);
    signPost.castShadow = true;
    signPost.position.set(-4.6, 0.65, 2.05);
    signPost.renderOrder = 2;
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.36, 0.05),
      new THREE.MeshStandardMaterial({ map: createSignTexture(), roughness: 0.8 })
    );
    signBoard.castShadow = true;
    signBoard.position.set(-4.6, 1.25, 2.05);
    signBoard.rotation.y = 0.25;
    signBoard.renderOrder = 2;
    this.coastGroup.add(signPost, signBoard);

    // 2c. Low weathered wooden bollards ONLY along the Gammeldamm Zufahrt NW of the Häuschen (none past u = -44)
    const zufahrtPosts: number[] = [];
    for (let u = -240; u <= -44; u += 6.5) {
      zufahrtPosts.push(u);
    }
    const postInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.055, 0.068, 0.88, 6),
      this.fencePostMat,
      zufahrtPosts.length
    );
    const m4 = new THREE.Matrix4();
    zufahrtPosts.forEach((u, i) => {
      m4.makeTranslation(u, 0.38, -2.25);
      postInst.setMatrixAt(i, m4);
    });
    postInst.instanceMatrix.needsUpdate = true;
    postInst.castShadow = true;
    postInst.receiveShadow = true;
    postInst.renderOrder = 2;
    this.coastGroup.add(postInst);

    // 2c-2. Left-curving SE beach access path, dike-crest Trampelpfad & Holzbank, lily pond, and Vorplatz slip ramp
    this.buildSeBeachAccessRamp();
    this.buildSeTrampelpfadAndBench();
    this.buildSeLilyPond();
    this.buildBoatSlipRamp();

    // 2d. Campingplatz Ostseesonne 2.0 — Lageplan 2026 structure (Wege, Wiesen vs Dauerstellplätze, Sanitär II, Sportfeld & Platz 162)
    this.windowMat = new THREE.MeshBasicMaterial({
      color: 0xffc670,
      map: createInteriorLight(),
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
    });
    this.coastGroup.add(buildMotorhomeFleet(this.windowMat, this.solidMaterials));
    this.coastGroup.add(
      buildOstseesonneCampground({
        weather: this.weather,
        shrubCrowns: this.shrubCrowns,
        grassMap: grass,
        pathMat: this.pathMat,
        vorhofMat: this.vorhofMat,
        deckMap: createWeatheredTimberTexture(),
        windowMat: this.windowMat,
        solidMaterials: this.solidMaterials,
      })
    );
    this.coastGroup.add(
      buildGeltingBirkCorridor({
        terrain: terrainMesh,
        lite,
        vorhofMat: this.vorhofMat,
        pathMat: this.pathMat,
        solidMaterials: this.solidMaterials,
      })
    );

    // 2e. Authentic Ostseesonne Reception Pavilion ("Häuschen"), Schranke, Signage, Flagpole & Playground
    this.buildOstseesonneEntrance();

    // 2f. Photo-accurate Leuchtturm Falshöft (Isselburger-Hütte cast-iron tower, brick plinth, two galleries & tree copse)
    this.buildFalshoftLighthouse();

    // 2g. Playful black-and-white American Piebald Miniature Dachshund roaming SE dike grass
    this.buildGeltingDachshund();

    // 2h. Calm Baltic harbor porpoises (Schweinswale) & plunge-diving coastal terns (Seeschwalben) offshore
    this.buildBalticPorpoises();
    this.buildBalticTerns();

    this.beaconMat = new THREE.MeshBasicMaterial({
      color: 0xfff8e8,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    });
    this.beaconMesh = new THREE.Mesh(new THREE.SphereGeometry(0.78, 12, 12), this.beaconMat);
    this.beaconMesh.position.set(FALSHOFT_COAST_LOCAL.u, FALSHOFT_BASE_Y_M + LANTERN_Y, FALSHOFT_COAST_LOCAL.z);
    this.beaconMesh.renderOrder = 3;
    this.beaconMesh.visible = false;
    this.coastGroup.add(this.beaconMesh);

    this.seaMat = createBalticSea(this.weather, auroraGLSL, DIKE_HEADING_OFFSET_RAD);
    this.solidMaterials.push(this.seaMat);
    this.seaPlane = new THREE.Mesh(createBalticGeometry(balticShoreZAt, GELTING_WALK_BOUNDS.waterY, lite), this.seaMat);
    this.seaPlane.renderOrder = 1;
    this.seaPlane.frustumCulled = false;
    this.coastGroup.add(this.seaPlane);

    // 3b. Distant Danish horizon strips (Als/Kegnæs to the North, Ærø across open Baltic to the East) & Sailboats
    this.buildDistantBalticCoasts();
    this.buildBalticSailboats();

    // 4. Geocentric Ephemeris Celestial Layer (Moon + Sun + 5 Planets + ISS Pass + Meteors)
    this.moonMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: null },
        uHasMap: { value: 0 },
        uSunDirWorld: { value: new THREE.Vector3(1, 0, 0) },
        uOpacity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        varying vec3 vWorldNorm;
        void main() {
          vUv = uv;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D uMap;
        uniform float uHasMap;
        uniform vec3 uSunDirWorld;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldNorm;
        void main() {
          #include <logdepthbuf_fragment>
          vec3 n = normalize(vWorldNorm);
          float ndotl = dot(n, normalize(uSunDirWorld));
          float lit = smoothstep(-0.04, 0.06, ndotl) * (0.18 + 0.82 * max(0.0, ndotl));
          vec3 tex = uHasMap > 0.5 ? texture2D(uMap, vUv).rgb : vec3(0.75);
          vec3 col = tex * (0.045 + lit * 1.25);
          gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    void textureCache.load(
      '/textures/moon_2k.jpg',
      { srgb: true, anisotropy: Math.min(4, this.renderer.capabilities.getMaxAnisotropy()) },
      (tex) => {
        this.moonMat.uniforms.uMap.value = tex;
        this.moonMat.uniforms.uHasMap.value = 1;
      }
    );

    this.moonMesh = new THREE.Mesh(new THREE.SphereGeometry(32, 32, 24), this.moonMat);
    this.moonMesh.renderOrder = 10;
    this.moonMesh.frustumCulled = false;
    this.group.add(this.moonMesh);

    // Real-sky M31 Andromeda Galaxy evening overlay (oriented to exact parallactic PA = 35 deg E of N)
    this.andromedaMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: null },
        uHasMap: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D uMap;
        uniform float uHasMap;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          #include <logdepthbuf_fragment>
          if (uHasMap < 0.5 || uOpacity <= 0.004) discard;
          vec2 c = (vUv - 0.5) * 2.0;
          float ellipR = length(vec2(c.x * 0.96, c.y * 1.04));
          if (ellipR >= 1.0) discard;
          float feather = smoothstep(1.0, 0.24, ellipR);
          vec3 tex = texture2D(uMap, vUv).rgb;
          float luma = dot(tex, vec3(0.299, 0.587, 0.114));
          vec3 clean = max(vec3(0.0), tex - vec3(0.055)) * 1.28;
          float coreGlow = exp(-dot(c * vec2(2.6, 5.2), c * vec2(2.6, 5.2))) * 0.16;
          vec3 galaxy = clean * smoothstep(0.018, 0.14, luma) + vec3(1.0, 0.88, 0.72) * coreGlow;
          float alpha = feather * uOpacity;
          if (alpha <= 0.003) discard;
          gl_FragColor = vec4(galaxy * alpha, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    void textureCache.load(
      '/textures/galaxies/andromeda.jpg',
      { srgb: true, anisotropy: Math.min(4, this.renderer.capabilities.getMaxAnisotropy()) },
      (tex) => {
        this.andromedaMat.uniforms.uMap.value = tex;
        this.andromedaMat.uniforms.uHasMap.value = 1;
      }
    );
    this.andromedaMesh = new THREE.Mesh(new THREE.PlaneGeometry(312, 113), this.andromedaMat);
    this.andromedaMesh.renderOrder = -785;
    this.andromedaMesh.frustumCulled = false;
    this.andromedaMesh.visible = false;
    this.group.add(this.andromedaMesh);

    const glowTex = createSoftGlowTexture();
    for (const id of ['mercury', 'venus', 'mars', 'jupiter', 'saturn'] as const) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffffff,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: true,
        })
      );
      sp.renderOrder = 10;
      this.group.add(sp);
      this.planetSprites.set(id, sp);
    }

    // Live ISS satellite pass flare across the night sky
    this.issPassSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xbef5ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
      })
    );
    this.issPassSprite.scale.set(42, 42, 1);
    this.issPassSprite.renderOrder = 11;
    this.issPassSprite.visible = false;
    this.group.add(this.issPassSprite);

    // Shooting star meteor streak
    const mGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 1000, -1000),
      new THREE.Vector3(10, 990, -1000),
    ]);
    this.meteorMat = new THREE.LineBasicMaterial({
      color: 0xdff2ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.meteorLine = new THREE.Line(mGeo, this.meteorMat);
    this.meteorLine.renderOrder = 11;
    this.meteorLine.frustumCulled = false;
    this.meteorLine.visible = false;
    this.group.add(this.meteorLine);

    addCoastalHaze(this.coastGroup, this.weather, [this.distantCoastMat, this.sailMat, this.hullMat]);
    this.rain = createCoastalRain(this.weather);
    this.coastGroup.add(atmoMesh, this.rain);

    // Silently probe if user dropped /textures/gelting_dike_pano.jpg in public/textures/
    if (!this.customPanoCheckedDefault) {
      this.customPanoCheckedDefault = true;
      void fetch('/textures/gelting_dike_pano.jpg', { method: 'HEAD' })
        .then((res) => {
          const ct = res.headers.get('content-type') ?? '';
          if (res.ok && ct.startsWith('image/')) {
            this.setCustomPanorama('/textures/gelting_dike_pano.jpg');
            this.setPanoramaEnabled(true);
          }
        })
        .catch(() => {});
    }
  }

  private buildDistantBalticCoasts(): void {
    const pos: number[] = [];
    const hazeAttr: number[] = [];
    const hFracAttr: number[] = [];
    const edgeAttr: number[] = [];
    const indices: number[] = [];
    let vBase = 0;

    for (const coast of BALTIC_DISTANT_COASTS) {
      const segs = coast.id === 'denmark-als' ? 72 : 48;
      const spanDeg =
        coast.azEndDeg >= coast.azStartDeg
          ? coast.azEndDeg - coast.azStartDeg
          : coast.azEndDeg + 360 - coast.azStartDeg;

      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const azDeg = (coast.azStartDeg + u * spanDeg) % 360;
        const azRad = THREE.MathUtils.degToRad(azDeg);
        const hMap = evaluateBalticCoastHeightM(azDeg);
        const hM = coast.id === 'denmark-als' ? hMap.denmarkM : hMap.aeroeM;
        const x = Math.sin(azRad) * coast.distanceM;
        const z = -Math.cos(azRad) * coast.distanceM;
        const edgeFade = Math.sin(Math.min(1, Math.min(u, 1 - u) / 0.12) * Math.PI * 0.5);

        // Waterline base vertex tucked slightly below seaPlane (-4.05 m) so sea clips cleanly
        pos.push(x, -4.35, z);
        hazeAttr.push(coast.haze);
        hFracAttr.push(0);
        edgeAttr.push(edgeFade);

        // Crest vertex
        pos.push(x, -4.05 + hM, z);
        hazeAttr.push(coast.haze);
        hFracAttr.push(1);
        edgeAttr.push(edgeFade);
      }

      for (let i = 0; i < segs; i++) {
        const b0 = vBase + i * 2;
        const t0 = b0 + 1;
        const b1 = b0 + 2;
        const t1 = b0 + 3;
        indices.push(b0, b1, t0, t0, b1, t1);
      }
      vBase += (segs + 1) * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aHaze', new THREE.Float32BufferAttribute(hazeAttr, 1));
    geo.setAttribute('aHeightFrac', new THREE.Float32BufferAttribute(hFracAttr, 1));
    geo.setAttribute('aEdgeFade', new THREE.Float32BufferAttribute(edgeAttr, 1));
    geo.setIndex(indices);

    this.distantCoastMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDirLocal: { value: new THREE.Vector3(0, -0.5, 0.86) },
        uOpacity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float aHaze;
        attribute float aHeightFrac;
        attribute float aEdgeFade;
        varying float vHaze;
        varying float vHeightFrac;
        varying float vEdgeFade;
        void main() {
          vHaze = aHaze;
          vHeightFrac = aHeightFrac;
          vEdgeFade = aEdgeFade;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uSunDirLocal;
        uniform float uOpacity;
        varying float vHaze;
        varying float vHeightFrac;
        varying float vEdgeFade;
        void main() {
          #include <logdepthbuf_fragment>
          float dayMix = smoothstep(-0.06, 0.18, uSunDirLocal.y);
          float twiMix = smoothstep(-0.26, -0.02, uSunDirLocal.y) * (1.0 - dayMix);

          vec3 dayLand = mix(vec3(0.09, 0.14, 0.18), vec3(0.16, 0.23, 0.29), vHeightFrac);
          vec3 dayHoriz = vec3(0.56, 0.74, 0.94);
          vec3 twiLand = vec3(0.08, 0.10, 0.16);
          vec3 twiHoriz = vec3(0.36, 0.24, 0.22);
          vec3 nightLand = vec3(0.012, 0.022, 0.048);
          vec3 nightHoriz = vec3(0.032, 0.056, 0.112);

          vec3 landCol = mix(nightLand, dayLand, dayMix);
          landCol = mix(landCol, twiLand, twiMix * 0.75);
          vec3 horizCol = mix(nightHoriz, dayHoriz, dayMix);
          horizCol = mix(horizCol, twiHoriz, twiMix * 0.45);

          float mist = clamp(vHaze + vHeightFrac * 0.12, 0.0, 0.78);
          vec3 col = mix(landCol, horizCol, mist);

          float topFeather = 1.0 - smoothstep(0.84, 1.0, vHeightFrac);
          float alpha = topFeather * vEdgeFade * mix(0.68, 0.96, dayMix + twiMix * 0.4) * uOpacity;
          if (alpha < 0.01) discard;

          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });

    const coastMesh = new THREE.Mesh(geo, this.distantCoastMat);
    coastMesh.renderOrder = 2;
    coastMesh.frustumCulled = false;
    this.group.add(coastMesh);

    // Tiny distant night-only flashing lighthouse pinpoint on Ærø's northern tip (Skjoldnæs Fyr)
    const beaconCanvas = document.createElement('canvas');
    beaconCanvas.width = 64;
    beaconCanvas.height = 64;
    const bCtx = beaconCanvas.getContext('2d')!;
    const grad = bCtx.createRadialGradient(32, 32, 0.5, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(255, 252, 240, 1.0)');
    grad.addColorStop(0.18, 'rgba(255, 246, 214, 0.92)');
    grad.addColorStop(0.45, 'rgba(255, 234, 185, 0.28)');
    grad.addColorStop(1.0, 'rgba(255, 224, 170, 0.0)');
    bCtx.fillStyle = grad;
    bCtx.fillRect(0, 0, 64, 64);
    bCtx.strokeStyle = 'rgba(255, 248, 226, 0.55)';
    bCtx.lineWidth = 1.4;
    bCtx.beginPath();
    bCtx.moveTo(14, 32);
    bCtx.lineTo(50, 32);
    bCtx.moveTo(32, 14);
    bCtx.lineTo(32, 50);
    bCtx.stroke();
    const beaconTex = new THREE.CanvasTexture(beaconCanvas);
    beaconTex.colorSpace = THREE.SRGBColorSpace;

    this.aeroeBeaconMat = new THREE.SpriteMaterial({
      map: beaconTex,
      color: 0xfff6dc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    const azRad = THREE.MathUtils.degToRad(AEROE_LIGHTHOUSE_SPEC.azDeg);
    const aeroeTipH = evaluateBalticCoastHeightM(AEROE_LIGHTHOUSE_SPEC.azDeg).aeroeM;
    this.aeroeBeaconSprite = new THREE.Sprite(this.aeroeBeaconMat);
    this.aeroeBeaconSprite.position.set(
      Math.sin(azRad) * AEROE_LIGHTHOUSE_SPEC.distanceM,
      -4.05 + aeroeTipH + AEROE_LIGHTHOUSE_SPEC.heightAboveCoastM,
      -Math.cos(azRad) * AEROE_LIGHTHOUSE_SPEC.distanceM
    );
    this.aeroeBeaconSprite.scale.set(42, 42, 1);
    this.aeroeBeaconSprite.renderOrder = 3;
    this.aeroeBeaconSprite.frustumCulled = false;
    this.aeroeBeaconSprite.visible = false;
    this.group.add(this.aeroeBeaconSprite);
  }

  private buildBalticSailboats(): void {
    // Normalized sloop (1 unit = mast height, waterline at y = 0, bow toward +Z)
    const sailPos: number[] = [
      // Mainsail (mast at z = +0.02, boom at y = 0.16, head at y = 0.98)
      0.00, 0.16, 0.01,
      0.028, 0.16, -0.34,
      0.00, 0.98, 0.00,

      // Jib / foresail (forestay from bow z = +0.40 to masthead y = 0.93)
      0.00, 0.14, 0.39,
      0.024, 0.15, 0.05,
      0.00, 0.93, 0.02,
    ];
    const sailGeo = new THREE.BufferGeometry();
    sailGeo.setAttribute('position', new THREE.Float32BufferAttribute(sailPos, 3));
    sailGeo.computeVertexNormals();

    // Low sleek hull + slender mast (2nd instanced draw call)
    const hullPos: number[] = [
      // Starboard side triangles
      -0.01, -0.02, -0.36, 0.085, 0.075, -0.26, 0.095, 0.08, 0.04,
      -0.01, -0.02, -0.36, 0.095, 0.08, 0.04, 0.00, 0.105, 0.41,
      // Port side triangles
      -0.01, -0.02, -0.36, -0.095, 0.08, 0.04, -0.085, 0.075, -0.26,
      -0.01, -0.02, -0.36, 0.00, 0.105, 0.41, -0.095, 0.08, 0.04,
      // Slender mast blade
      -0.009, 0.07, 0.025, 0.009, 0.07, 0.025, 0.00, 1.01, 0.015,
    ];
    const hullGeo = new THREE.BufferGeometry();
    hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPos, 3));
    hullGeo.computeVertexNormals();

    this.sailMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDirLocal: { value: new THREE.Vector3(0, -0.5, 0.86) },
        uOpacity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 vWorldPos;
        varying vec3 vNorm;
        void main() {
          vec4 wp = instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNorm = normalize(mat3(instanceMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * wp;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uSunDirLocal;
        uniform float uOpacity;
        varying vec3 vWorldPos;
        varying vec3 vNorm;
        void main() {
          #include <logdepthbuf_fragment>
          float dayMix = smoothstep(-0.06, 0.18, uSunDirLocal.y);
          float twiMix = smoothstep(-0.26, -0.02, uSunDirLocal.y) * (1.0 - dayMix);
          float dist = length(vWorldPos.xz);

          vec3 sunL = normalize(vec3(uSunDirLocal.x, max(0.18, uSunDirLocal.y), uSunDirLocal.z));
          float twoSidedLit = 0.62 + 0.38 * abs(dot(normalize(vNorm), sunL));

          vec3 daySail = vec3(0.95, 0.96, 0.95) * twoSidedLit;
          vec3 twiSail = vec3(0.68, 0.50, 0.44) * (0.65 + 0.35 * twoSidedLit);
          vec3 nightSail = vec3(0.085, 0.115, 0.175);

          vec3 col = mix(nightSail, daySail, dayMix);
          col = mix(col, twiSail, twiMix * 0.72);

          float horizBlend = smoothstep(1400.0, 9200.0, dist) * 0.56;
          vec3 horizCol = mix(vec3(0.032, 0.056, 0.112), vec3(0.54, 0.72, 0.92), dayMix);
          horizCol = mix(horizCol, vec3(0.36, 0.24, 0.22), twiMix * 0.45);
          col = mix(col, horizCol, horizBlend);

          gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
      depthTest: true,
    });

    this.hullMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDirLocal: { value: new THREE.Vector3(0, -0.5, 0.86) },
        uOpacity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * wp;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uSunDirLocal;
        uniform float uOpacity;
        varying vec3 vWorldPos;
        void main() {
          #include <logdepthbuf_fragment>
          float dayMix = smoothstep(-0.06, 0.18, uSunDirLocal.y);
          float twiMix = smoothstep(-0.26, -0.02, uSunDirLocal.y) * (1.0 - dayMix);
          float dist = length(vWorldPos.xz);

          vec3 col = mix(vec3(0.022, 0.032, 0.052), vec3(0.14, 0.19, 0.26), dayMix);
          col = mix(col, vec3(0.12, 0.11, 0.15), twiMix * 0.65);

          float horizBlend = smoothstep(1400.0, 9200.0, dist) * 0.65;
          vec3 horizCol = mix(vec3(0.032, 0.056, 0.112), vec3(0.54, 0.72, 0.92), dayMix);
          col = mix(col, horizCol, horizBlend);

          gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
      depthTest: true,
    });

    const count = BALTIC_SAILBOATS.length;
    this.sailboatSailInst = new THREE.InstancedMesh(sailGeo, this.sailMat, count);
    this.sailboatHullInst = new THREE.InstancedMesh(hullGeo, this.hullMat, count);
    this.sailboatSailInst.renderOrder = 2;
    this.sailboatHullInst.renderOrder = 2;
    this.sailboatSailInst.frustumCulled = false;
    this.sailboatHullInst.frustumCulled = false;
    this.group.add(this.sailboatHullInst, this.sailboatSailInst);
  }

  private buildSeBeachAccessRamp(): void {
    const stations = 44;
    const u0 = SE_BIG_BEACH_TRANSITION.rampStartU;
    const u1 = SE_BIG_BEACH_TRANSITION.rampEndU;

    const sampleGroundY = (vx: number, vz: number): number => {
      const dikeY = dikeElevationMeters(vz);
      const landwardZ = THREE.MathUtils.lerp(
        -9.15,
        -7.6,
        THREE.MathUtils.smoothstep(
          vx,
          SE_BIG_BEACH_TRANSITION.bigBeachStartU,
          SE_BIG_BEACH_TRANSITION.bigBeachFullU
        )
      );
      if (vz > landwardZ) return dikeY;
      const w = balticBeachWidthAtU(vx) + 0.75;
      const fSea = THREE.MathUtils.clamp((landwardZ - vz) / Math.max(0.5, w), 0, 0.95);
      return Math.max(dikeY, balticBeachYAt(vx, fSea));
    };

    const centerU: number[] = [];
    const centerZ: number[] = [];
    for (let i = 0; i <= stations; i++) {
      const t = i / stations;
      // Tangent-continuous (dz/du = 0 at t = 0) progressive gentle left curve (-Z seaward) out onto sand beach
      centerU.push(THREE.MathUtils.lerp(u0, u1, t));
      centerZ.push(beachAccessZ(t));
    }

    const rPos: number[] = [];
    const rUv: number[] = [];
    const rIdx: number[] = [];

    for (let i = 0; i <= stations; i++) {
      const t = i / stations;
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(stations, i + 1);
      const tu = centerU[iNext] - centerU[iPrev];
      const tz = centerZ[iNext] - centerZ[iPrev];
      const tLen = Math.hypot(tu, tz) || 1;
      const dirU = tu / tLen;
      const dirZ = tz / tLen;
      const seaPerpU = dirZ;
      const seaPerpZ = -dirU;

      // Gently widen on dike slope, then smoothly taper tip onto sand so there is zero hard square cutoff
      const tipT = THREE.MathUtils.smoothstep(t, 0.84, 1.0);
      const halfW = beachAccessHalfWidth(t);

      const cu = centerU[i];
      const cz = centerZ[i];
      const slopeLift = t < 0.08
        ? THREE.MathUtils.lerp(0.036, 0.072, t / 0.08)
        : THREE.MathUtils.lerp(0.072, 0.045, t);
      const lift = THREE.MathUtils.lerp(slopeLift, -0.025, tipT);

      const lx = cu - seaPerpU * halfW;
      const lz = cz - seaPerpZ * halfW;
      const ly = sampleGroundY(lx, lz) + lift;

      const rx = cu + seaPerpU * halfW;
      const rz = cz + seaPerpZ * halfW;
      const ry = sampleGroundY(rx, rz) + lift;

      rPos.push(lx, ly, lz, rx, ry, rz);
      rUv.push(t * 26, 0, t * 26, 1);

      if (i > 0) {
        const b = (i - 1) * 2;
        // Upward (+Y) winding so the curving ramp is never backface-culled
        rIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }

    const rampGeo = new THREE.BufferGeometry();
    rampGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    rampGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
    rampGeo.setIndex(rIdx);
    rampGeo.computeVertexNormals();

    const rampMesh = new THREE.Mesh(rampGeo, this.pathMat);
    rampMesh.receiveShadow = true;
    rampMesh.renderOrder = 3;
    this.coastGroup.add(rampMesh);
  }

  private buildSeTrampelpfadAndBench(): void {
    // Narrow worn dirt Trampelpfad continuing far along the dike crest past the left-curving beach ramp
    const stations = 96;
    const u0 = SE_TRAMPELPFAD_BENCH_LOCAL.startU;
    const u1 = SE_TRAMPELPFAD_BENCH_LOCAL.endU;

    const pPos: number[] = [];
    const pUv: number[] = [];
    const pIdx: number[] = [];
    const centerU: number[] = [];
    const centerZ: number[] = [];

    for (let i = 0; i <= stations; i++) {
      const t = i / stations;
      const cu = THREE.MathUtils.lerp(u0, u1, t);
      centerU.push(cu);
      centerZ.push(trailCenterZ(cu));
    }

    for (let i = 0; i <= stations; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(stations, i + 1);
      const tu = centerU[iNext] - centerU[iPrev];
      const tz = centerZ[iNext] - centerZ[iPrev];
      const tLen = Math.hypot(tu, tz) || 1;
      const dirU = tu / tLen;
      const dirZ = tz / tLen;
      const seaPerpU = dirZ;
      const seaPerpZ = -dirU;

      const cu = centerU[i];
      const cz = centerZ[i];
      // Hold steady footpath width far down the crest, tapering softly only across final 30 m
      const tipFade = THREE.MathUtils.smoothstep(cu, u1 - 30, u1);
      const halfW = THREE.MathUtils.lerp(0.45, 0.14, tipFade) + 0.035 * Math.sin((cu - u0) * 0.35);
      const lift = THREE.MathUtils.lerp(0.036, 0.012, tipFade);

      const lx = cu - seaPerpU * halfW;
      const lz = cz - seaPerpZ * halfW;
      const rx = cu + seaPerpU * halfW;
      const rz = cz + seaPerpZ * halfW;
      pPos.push(
        lx,
        dikeElevationMeters(lz) + lift,
        lz,
        rx,
        dikeElevationMeters(rz) + lift,
        rz
      );
      const uvU = (cu - u0) * 0.42;
      pUv.push(uvU, 0, uvU, 1);

      if (i > 0) {
        const b = (i - 1) * 2;
        pIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
    trailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pUv, 2));
    trailGeo.setIndex(pIdx);
    trailGeo.computeVertexNormals();

    const trailMat = new THREE.MeshStandardMaterial({
      map: createDirtTrailTexture(),
      roughness: 0.96,
    });
    this.solidMaterials.push(trailMat);
    const trailMesh = new THREE.Mesh(trailGeo, trailMat);
    trailMesh.receiveShadow = true;
    trailMesh.renderOrder = 3;
    this.coastGroup.add(trailMesh);

    // Small, fine-bladed coastal Grashorste (dense multi-blade tussocks) flanking both sides of the Trampelpfad
    const rnd = makeRandom(77319);
    const bladesPerTuft = 12;
    const tPos: number[] = [];
    const tCol: number[] = [];
    const tIdx: number[] = [];
    for (let b = 0; b < bladesPerTuft; b++) {
      const ang = (b / bladesPerTuft) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
      const rad0 = 0.012 + rnd() * 0.068;
      const cx = Math.cos(ang) * rad0;
      const cz = Math.sin(ang) * rad0;
      const h = 0.062 + rnd() * 0.060;
      const splay = 0.025 + rnd() * 0.055;
      const halfW = 0.004 + rnd() * 0.002;
      const px = -Math.sin(ang);
      const pz = Math.cos(ang);
      const rx = Math.cos(ang);
      const rz = Math.sin(ang);
      const baseV = b * 5;
      // Root left, root right, mid left, mid right, tapered tip
      tPos.push(
        cx - px * halfW, -0.008, cz - pz * halfW,
        cx + px * halfW, -0.008, cz + pz * halfW,
        cx + rx * splay * 0.38 - px * (halfW * 0.65), h * 0.52, cz + rz * splay * 0.38 - pz * (halfW * 0.65),
        cx + rx * splay * 0.38 + px * (halfW * 0.65), h * 0.52, cz + rz * splay * 0.38 + pz * (halfW * 0.65),
        cx + rx * splay, h, cz + rz * splay
      );
      tCol.push(
        0.21, 0.27, 0.14,
        0.21, 0.27, 0.14,
        0.34, 0.43, 0.20,
        0.34, 0.43, 0.20,
        0.46, 0.56, 0.26
      );
      tIdx.push(
        baseV, baseV + 1, baseV + 2,
        baseV + 1, baseV + 3, baseV + 2,
        baseV + 2, baseV + 3, baseV + 4
      );
    }
    const tuftGeo = new THREE.BufferGeometry();
    tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
    tuftGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCol, 3));
    tuftGeo.setIndex(tIdx);
    tuftGeo.computeVertexNormals();

    const grassTuftMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      side: THREE.DoubleSide,
    });
    applySeaBreeze(grassTuftMat, this.weather, true);
    this.solidMaterials.push(grassTuftMat);
    this.plantDikeSlopes(tuftGeo, grassTuftMat);

    // Weathered wooden viewing bench ("Holzbank") facing the Ostsee (-Z) & wide SE beach
    const timberMat = new THREE.MeshStandardMaterial({
      map: createWeatheredTimberTexture(),
      roughness: 0.90,
    });
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0x353b42,
      roughness: 0.48,
      metalness: 0.68,
    });
    this.solidMaterials.push(timberMat, boltMat);

    const bench = new THREE.Group();
    const bu = SE_TRAMPELPFAD_BENCH_LOCAL.benchU;
    const bz = SE_TRAMPELPFAD_BENCH_LOCAL.benchZ;
    bench.position.set(bu, dikeElevationMeters(bz), bz);

    // 4 heavy oak posts sunk into dike crest + crossbearers
    for (const bx of [-0.74, 0.74]) {
      const legFront = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.46, 0.085), timberMat);
      legFront.position.set(bx, 0.22, -0.18);
      legFront.castShadow = true;
      const legBack = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.90, 0.085), timberMat);
      legBack.position.set(bx, 0.43, 0.20);
      legBack.rotation.x = 0.08;
      legBack.castShadow = true;
      const bearer = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.48), timberMat);
      bearer.position.set(bx, 0.40, 0.01);
      bench.add(legFront, legBack, bearer);
    }
    // 3 sea-facing seat planks
    for (const sz of [-0.17, -0.02, 0.13]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.048, 0.12), timberMat);
      slat.position.set(0, 0.455, sz);
      slat.castShadow = true;
      bench.add(slat);
    }
    // 2 slatted backrest planks leaning slightly inland (+Z) so sitter looks seaward (-Z)
    for (const [ry, rz] of [[0.66, 0.21], [0.82, 0.225]] as const) {
      const backSlat = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.115, 0.045), timberMat);
      backSlat.position.set(0, ry, rz);
      backSlat.rotation.x = 0.09;
      backSlat.castShadow = true;
      bench.add(backSlat);
    }
    this.coastGroup.add(bench);
  }

  private plantDikeSlopes(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial): void {
    const rnd = makeRandom(93852);
    const perm = makePerm(629);
    const plant = new THREE.Object3D();
    const color = new THREE.Color();
    const width = 12;
    const attempts = 2350;
    for (let start = -72; start < 384; start += width) {
      const patch = new THREE.InstancedMesh(geometry, material, attempts);
      let count = 0;
      for (let i = 0; i < attempts; i++) {
        const u = start + rnd() * width;
        const trail = u >= SE_TRAMPELPFAD_BENCH_LOCAL.startU;
        const z = i % 3 === 0
          ? (trail ? trailCenterZ(u) : 0) + (rnd() < 0.5 ? -1 : 1) * ((trail ? 0.56 : 0.92) + rnd() * 1.36)
          : -5.2 + rnd() * 13.6;
        if (!canGrowDikeGrass(u, z)) continue;
        const growth = fbm2D(u / 34, z / 28, perm, 3, 8);
        if (growth < 0.21 + 0.15 * rnd()) continue;
        const height = (0.46 + 1.08 * growth) * (0.56 + rnd() * 0.8);
        const spread = 0.85 + rnd() * 0.8;
        plant.position.set(u, dikeElevationMeters(z) - 0.014, z);
        plant.rotation.y = rnd() * Math.PI * 2;
        plant.scale.set(spread, height, spread);
        plant.updateMatrix();
        // Match the slope under the entire clump, including roots on the downhill side.
        const slope = (dikeElevationMeters(z + 0.06) - dikeElevationMeters(z - 0.06)) / 0.12;
        const m = plant.matrix.elements;
        m[1] = m[2] * slope;
        m[9] = m[10] * slope;
        patch.setMatrixAt(count, plant.matrix);
        const straw = THREE.MathUtils.smoothstep(1 - growth + rnd() * 0.25, 0.52, 0.93);
        color.setRGB(0.36 + straw * 0.68, 0.49 + straw * 0.25, 0.31 + straw * 0.14);
        patch.setColorAt(count++, color.multiplyScalar(0.75 + rnd() * 0.58));
      }
      patch.count = count;
      patch.receiveShadow = true;
      if (!count) continue;
      patch.computeBoundingSphere();
      this.grassPatches.push({ mesh: patch, center: start + width / 2, count });
      this.coastGroup.add(patch);
    }
  }

  private buildSeLilyPond(): void {
    // Quiet marsh pond nestled down the steep inland dike slope behind the SE bench
    const pondU = SE_LILY_POND_LOCAL.u;
    const pondZ = SE_LILY_POND_LOCAL.z;
    const rx = SE_LILY_POND_LOCAL.rx;
    const rz = SE_LILY_POND_LOCAL.rz;
    const waterY = SE_LILY_POND_LOCAL.waterY;

    const shorelineScale = (ang: number): number =>
      1.0 + 0.08 * Math.sin(ang * 3.0 + 0.7) + 0.045 * Math.cos(ang * 5.0 - 0.4);

    // 1. Sculpted recessed pond basin with warm sandy-loam outer shoreline ("sand-lehmfarbenen Rand")
    const radialSegs = 48;
    const rings: readonly { rFrac: number; y: number; col: [number, number, number] }[] = [
      { rFrac: 0.0, y: -4.28, col: [0.16, 0.18, 0.12] },
      { rFrac: 0.72, y: -3.76, col: [0.28, 0.27, 0.18] },
      { rFrac: 0.94, y: -3.48, col: [0.48, 0.40, 0.25] },
      { rFrac: 1.03, y: -3.25, col: [0.66, 0.55, 0.38] },
      { rFrac: 1.11, y: -3.32, col: [0.22, 0.29, 0.14] },
      { rFrac: 1.24, y: -3.62, col: [0.06, 0.13, 0.05] },
    ];
    const bPos: number[] = [];
    const bUv: number[] = [];
    const bCol: number[] = [];
    const bIdx: number[] = [];

    for (let r = 0; r < rings.length; r++) {
      const spec = rings[r];
      for (let j = 0; j <= radialSegs; j++) {
        const ang = (j / radialSegs) * Math.PI * 2;
        const sc = shorelineScale(ang);
        const rad = spec.rFrac * sc;
        const vx = pondU + Math.cos(ang) * rx * rad;
        const vz = pondZ + Math.sin(ang) * rz * rad;
        const bankRipple = r === 3 ? Math.sin(ang * 7.0) * 0.032 : 0;
        bPos.push(vx, spec.y + bankRipple, vz);
        bUv.push((vx - pondU) * 0.24, (vz - pondZ) * 0.24);
        bCol.push(spec.col[0], spec.col[1], spec.col[2]);
      }
    }
    const stride = radialSegs + 1;
    for (let r = 0; r < rings.length - 1; r++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = r * stride + j;
        const b = a + 1;
        const c = (r + 1) * stride + j;
        const d = c + 1;
        // Outward/upward (+Y) CCW winding looking down -Y
        bIdx.push(a, b, c, b, d, c);
      }
    }

    const grainCanvas = document.createElement('canvas');
    grainCanvas.width = 128;
    grainCanvas.height = 128;
    const gCtx = grainCanvas.getContext('2d')!;
    const gRnd = makeRandom(88421);
    gCtx.fillStyle = '#e8e4da';
    gCtx.fillRect(0, 0, 128, 128);
    for (let gi = 0; gi < 2600; gi++) {
      const v = Math.floor(205 + gRnd() * 48);
      gCtx.fillStyle = `rgb(${v}, ${Math.max(0, v - 4)}, ${Math.max(0, v - 12)})`;
      gCtx.fillRect(gRnd() * 128, gRnd() * 128, 1 + gRnd() * 2.5, 1 + gRnd() * 2.5);
    }
    const shoreGrainTex = new THREE.CanvasTexture(grainCanvas);
    shoreGrainTex.wrapS = THREE.RepeatWrapping;
    shoreGrainTex.wrapT = THREE.RepeatWrapping;
    shoreGrainTex.colorSpace = THREE.SRGBColorSpace;

    const basinGeo = new THREE.BufferGeometry();
    basinGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    basinGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
    basinGeo.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
    basinGeo.setIndex(bIdx);
    basinGeo.computeVertexNormals();

    const basinMat = new THREE.MeshStandardMaterial({
      map: shoreGrainTex,
      vertexColors: true,
      roughness: 0.96,
    });
    this.solidMaterials.push(basinMat);
    const basinMesh = new THREE.Mesh(basinGeo, basinMat);
    basinMesh.receiveShadow = true;
    basinMesh.renderOrder = 2;
    this.coastGroup.add(basinMesh);

    // 2. Brighter sky-reflecting pond water surface following the exact shoreline contour
    const wPos: number[] = [pondU, waterY, pondZ];
    const wRadial: number[] = [0.0];
    const wIdx: number[] = [];
    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const sc = shorelineScale(ang) * 0.975;
      wPos.push(pondU + Math.cos(ang) * rx * sc, waterY, pondZ + Math.sin(ang) * rz * sc);
      wRadial.push(1.0);
      if (j < radialSegs) {
        wIdx.push(0, j + 2, j + 1);
      }
    }
    const waterGeo = new THREE.BufferGeometry();
    waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    waterGeo.setAttribute('aRadialFrac', new THREE.Float32BufferAttribute(wRadial, 1));
    waterGeo.setIndex(wIdx);
    waterGeo.computeVertexNormals();

    this.pondWaterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1.0 },
        uSunDirLocal: { value: new THREE.Vector3(0, -0.5, 0.86) },
        uMoonDirLocal: { value: new THREE.Vector3(0.4, 0.3, -0.8) },
        uViewerCoastPos: { value: new THREE.Vector3(SE_TRAMPELPFAD_BENCH_LOCAL.benchU, -0.4, 5.4) },
      },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float aRadialFrac;
        varying vec3 vCoastPos;
        varying float vRadialFrac;
        void main() {
          vCoastPos = position;
          vRadialFrac = aRadialFrac;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uSunDirLocal;
        uniform vec3 uMoonDirLocal;
        uniform vec3 uViewerCoastPos;
        varying vec3 vCoastPos;
        varying float vRadialFrac;

        float pondWave(vec2 p) {
          float w = 0.0;
          w += sin(dot(p, vec2(1.4, 0.9)) + uTime * 1.15);
          w += 0.55 * sin(dot(p, vec2(-1.1, 1.7)) - uTime * 1.45);
          w += 0.35 * sin(dot(p, vec2(2.3, -1.3)) + uTime * 1.85);
          return w;
        }

        void main() {
          #include <logdepthbuf_fragment>
          vec2 wp = vCoastPos.xz;
          float e = 0.14;
          float h0 = pondWave(wp);
          float hx = pondWave(wp + vec2(e, 0.0)) - h0;
          float hz = pondWave(wp + vec2(0.0, e)) - h0;
          vec3 N = normalize(vec3(-hx * 0.045, 1.0, -hz * 0.045));
          vec3 viewDir = normalize(uViewerCoastPos - vCoastPos);

          float dayMix = smoothstep(-0.06, 0.18, uSunDirLocal.y);
          float twiMix = smoothstep(-0.26, -0.02, uSunDirLocal.y) * (1.0 - dayMix);

          float fres = 0.24 + 0.72 * pow(1.0 - max(0.0, dot(N, viewDir)), 2.2);
          float cloudPatch = smoothstep(0.05, 0.95, 0.5 + 0.5 * sin(wp.x * 0.22 + N.x * 5.0 + uTime * 0.06) * cos(wp.y * 0.26 + N.z * 5.0));

          vec3 dayShallow = vec3(0.28, 0.45, 0.38);
          vec3 dayDeep = vec3(0.16, 0.42, 0.48);
          vec3 dayBody = mix(dayDeep, dayShallow, smoothstep(0.72, 0.99, vRadialFrac));
          vec3 daySkyRefl = mix(vec3(0.56, 0.80, 0.97), vec3(0.84, 0.92, 0.99), cloudPatch * 0.45);

          vec3 nightBody = vec3(0.022, 0.048, 0.072);
          vec3 nightSkyRefl = vec3(0.065, 0.115, 0.205);
          vec3 twiSkyRefl = vec3(0.40, 0.30, 0.28);

          vec3 dayCol = mix(dayBody, daySkyRefl, fres * 0.74);
          vec3 nightCol = mix(nightBody, nightSkyRefl, fres * 0.65);
          vec3 col = mix(nightCol, dayCol, dayMix);
          col = mix(col, twiSkyRefl, twiMix * fres * 0.48);

          if (uSunDirLocal.y > 0.02) {
            vec3 L = normalize(uSunDirLocal);
            vec3 H = normalize(L + viewDir);
            float glint = pow(max(0.0, dot(N, H)), 90.0);
            col += vec3(1.0, 0.95, 0.84) * glint * 0.75;
          }
          if (uMoonDirLocal.y > 0.02) {
            vec3 L = normalize(uMoonDirLocal);
            vec3 H = normalize(L + viewDir);
            float mGlint = pow(max(0.0, dot(N, H)), 64.0);
            col += vec3(0.72, 0.84, 1.0) * mGlint * 0.45;
          }

          gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: false,
      depthWrite: true,
    });
    const waterMesh = new THREE.Mesh(waterGeo, this.pondWaterMat);
    waterMesh.renderOrder = 2;
    this.coastGroup.add(waterMesh);

    const rnd = makeRandom(55913);
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    // 3. Yellow Flag Irises (Gelbe Schwertlilien) with lush flat sword-leaf ribbons fringing shallow margins
    const leafGeo = new THREE.PlaneGeometry(0.048, 0.92, 1, 2);
    leafGeo.translate(0, 0.46, 0);
    const lAttr = leafGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < lAttr.count; vi++) {
      const yFrac = lAttr.getY(vi) / 0.92;
      lAttr.setX(vi, lAttr.getX(vi) * (1.0 - yFrac * 0.80));
      lAttr.setZ(vi, yFrac * yFrac * 0.08);
    }
    leafGeo.computeVertexNormals();
    const irisLeafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    const irisBloomGeo = new THREE.DodecahedronGeometry(0.075, 0);
    irisBloomGeo.scale(1.18, 0.72, 1.18);
    const irisBloomMat = new THREE.MeshStandardMaterial({
      color: 0xf7cf18,
      emissive: 0x3b2d00,
      roughness: 0.55,
    });
    this.solidMaterials.push(irisLeafMat, irisBloomMat);

    // Tall, bundled front-right Yellow Flag Irises (Gelbe Schwertlilien) + asymmetric far-bank accents
    const clumpSpecs: Array<{
      ang: number;
      minScale: number;
      maxScale: number;
      minBlades: number;
      maxBlades: number;
      minBlooms: number;
      maxBlooms: number;
    }> = [];
    // Primary tall front-right bundle (ang -2.75 .. -1.82 -> -u / -z foreground right)
    for (let i = 0; i < 12; i++) {
      const ang = THREE.MathUtils.lerp(-2.75, -1.82, (i + rnd() * 0.65) / 12);
      clumpSpecs.push({
        ang,
        minScale: 1.25,
        maxScale: 1.95,
        minBlades: 10,
        maxBlades: 15,
        minBlooms: 3,
        maxBlooms: 5,
      });
    }
    // Natural small secondary clusters (far-left & far-right margins, not uniform around the bank)
    for (let i = 0; i < 4; i++) {
      clumpSpecs.push({
        ang: THREE.MathUtils.lerp(0.22, 0.68, (i + rnd() * 0.6) / 4),
        minScale: 0.75,
        maxScale: 1.10,
        minBlades: 6,
        maxBlades: 9,
        minBlooms: 2,
        maxBlooms: 3,
      });
    }
    for (let i = 0; i < 2; i++) {
      clumpSpecs.push({
        ang: THREE.MathUtils.lerp(2.25, 2.55, (i + rnd() * 0.5) / 2),
        minScale: 0.70,
        maxScale: 1.00,
        minBlades: 5,
        maxBlades: 8,
        minBlooms: 1,
        maxBlooms: 2,
      });
    }

    const leafMatrices: THREE.Matrix4[] = [];
    const leafColors: THREE.Color[] = [];
    const bloomMatrices: THREE.Matrix4[] = [];

    for (const cl of clumpSpecs) {
      const rFrac = (0.83 + rnd() * 0.14) * shorelineScale(cl.ang);
      const cu = pondU + Math.cos(cl.ang) * rx * rFrac;
      const cz = pondZ + Math.sin(cl.ang) * rz * rFrac;

      const blades = cl.minBlades + Math.floor(rnd() * (cl.maxBlades - cl.minBlades + 1));
      for (let b = 0; b < blades; b++) {
        const bu = cu + (rnd() - 0.5) * 0.58;
        const bz = cz + (rnd() - 0.5) * 0.58;
        dummy.position.set(bu, waterY - 0.05, bz);
        dummy.rotation.set(
          (rnd() - 0.5) * 0.30,
          rnd() * Math.PI * 2,
          (rnd() - 0.5) * 0.30
        );
        const hSc = cl.minScale + rnd() * (cl.maxScale - cl.minScale);
        dummy.scale.set(0.85 + rnd() * 0.4, hSc, 0.85 + rnd() * 0.4);
        dummy.updateMatrix();
        leafMatrices.push(dummy.matrix.clone());
        leafColors.push(new THREE.Color().setHSL(0.27 + (rnd() - 0.5) * 0.04, 0.52, 0.27 + rnd() * 0.12));
      }

      const blooms = cl.minBlooms + Math.floor(rnd() * (cl.maxBlooms - cl.minBlooms + 1));
      for (let f = 0; f < blooms; f++) {
        const fu = cu + (rnd() - 0.5) * 0.52;
        const fz = cz + (rnd() - 0.5) * 0.52;
        const hAvg = THREE.MathUtils.lerp(cl.minScale, cl.maxScale, 0.45 + rnd() * 0.48);
        dummy.position.set(fu, waterY + 0.64 * hAvg + rnd() * 0.18, fz);
        dummy.rotation.set((rnd() - 0.5) * 0.2, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.2);
        const bs = 0.88 + rnd() * 0.44 * (cl.maxScale > 1.3 ? 1.15 : 1.0);
        dummy.scale.set(bs, bs, bs);
        dummy.updateMatrix();
        bloomMatrices.push(dummy.matrix.clone());
      }
    }

    const irisLeavesInst = new THREE.InstancedMesh(leafGeo, irisLeafMat, leafMatrices.length);
    for (let i = 0; i < leafMatrices.length; i++) {
      irisLeavesInst.setMatrixAt(i, leafMatrices[i]);
      irisLeavesInst.setColorAt(i, leafColors[i]);
    }
    irisLeavesInst.instanceMatrix.needsUpdate = true;
    if (irisLeavesInst.instanceColor) irisLeavesInst.instanceColor.needsUpdate = true;
    irisLeavesInst.renderOrder = 3;

    const irisBloomsInst = new THREE.InstancedMesh(irisBloomGeo, irisBloomMat, bloomMatrices.length);
    for (let i = 0; i < bloomMatrices.length; i++) {
      irisBloomsInst.setMatrixAt(i, bloomMatrices[i]);
    }
    irisBloomsInst.instanceMatrix.needsUpdate = true;
    irisBloomsInst.renderOrder = 3;
    this.coastGroup.add(irisLeavesInst, irisBloomsInst);

    // 3b. Taller reeds with dark-brown Rohrkolben cattails behind the front-right irises wrapping further back along the right shore
    const reedLeafGeo = new THREE.PlaneGeometry(0.036, 1.75, 1, 3);
    reedLeafGeo.translate(0, 0.875, 0);
    const rAttr = reedLeafGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < rAttr.count; vi++) {
      const yFrac = rAttr.getY(vi) / 1.75;
      rAttr.setX(vi, rAttr.getX(vi) * (1.0 - yFrac * 0.84));
      rAttr.setZ(vi, yFrac * yFrac * 0.22);
    }
    reedLeafGeo.computeVertexNormals();

    const reedStalkGeo = new THREE.CylinderGeometry(0.010, 0.015, 1.0, 5);
    reedStalkGeo.translate(0, 0.5, 0);
    const kolbenGeo = new THREE.CapsuleGeometry(0.031, 0.20, 4, 8);

    const reedLeafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const reedStalkMat = new THREE.MeshStandardMaterial({
      color: 0x4b682e,
      roughness: 0.86,
    });
    const kolbenMat = new THREE.MeshStandardMaterial({
      color: 0x4d2a16,
      roughness: 0.92,
    });
    this.solidMaterials.push(reedLeafMat, reedStalkMat, kolbenMat);

    const reedLeafMats: THREE.Matrix4[] = [];
    const reedLeafCols: THREE.Color[] = [];
    const stalkMats: THREE.Matrix4[] = [];
    const kolbenMats: THREE.Matrix4[] = [];
    const tiltUp = new THREE.Vector3();
    const tiltEuler = new THREE.Euler();

    for (let rc = 0; rc < 16; rc++) {
      const ang = THREE.MathUtils.lerp(-2.10, -3.93, (rc + rnd() * 0.6) / 16);
      const bankFrac = 0.95 + rnd() * 0.12;
      const rFrac = bankFrac * shorelineScale(ang);
      const cu = pondU + Math.cos(ang) * rx * rFrac;
      const cz = pondZ + Math.sin(ang) * rz * rFrac;
      const baseY = THREE.MathUtils.lerp(
        waterY - 0.04,
        -3.32,
        THREE.MathUtils.smoothstep(bankFrac, 0.94, 1.04)
      );

      const leavesHere = 8 + Math.floor(rnd() * 3);
      for (let b = 0; b < leavesHere; b++) {
        dummy.position.set(cu + (rnd() - 0.5) * 0.72, baseY, cz + (rnd() - 0.5) * 0.72);
        dummy.rotation.set((rnd() - 0.5) * 0.24, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.24);
        const hSc = 0.88 + rnd() * 0.44;
        dummy.scale.set(0.85 + rnd() * 0.35, hSc, 0.85 + rnd() * 0.35);
        dummy.updateMatrix();
        reedLeafMats.push(dummy.matrix.clone());
        reedLeafCols.push(
          new THREE.Color().setHSL(0.24 + (rnd() - 0.5) * 0.04, 0.44, 0.24 + rnd() * 0.11)
        );
      }

      const stalksHere = 2 + Math.floor(rnd() * 2);
      for (let s = 0; s < stalksHere; s++) {
        const su = cu + (rnd() - 0.5) * 0.62;
        const sz = cz + (rnd() - 0.5) * 0.62;
        const stalkH = 1.58 + rnd() * 0.68;
        const rxTilt = (rnd() - 0.5) * 0.16;
        const rzTilt = (rnd() - 0.5) * 0.16;
        tiltEuler.set(rxTilt, rnd() * Math.PI * 2, rzTilt);
        dummy.position.set(su, baseY, sz);
        dummy.rotation.copy(tiltEuler);
        dummy.scale.set(1, stalkH, 1);
        dummy.updateMatrix();
        stalkMats.push(dummy.matrix.clone());

        tiltUp.set(0, stalkH - 0.24, 0).applyEuler(tiltEuler);
        dummy.position.set(su + tiltUp.x, baseY + tiltUp.y, sz + tiltUp.z);
        dummy.rotation.copy(tiltEuler);
        const ks = 0.88 + rnd() * 0.28;
        dummy.scale.set(ks, ks, ks);
        dummy.updateMatrix();
        kolbenMats.push(dummy.matrix.clone());
      }
    }

    const reedLeavesInst = new THREE.InstancedMesh(reedLeafGeo, reedLeafMat, reedLeafMats.length);
    reedLeafMats.forEach((m, i) => {
      reedLeavesInst.setMatrixAt(i, m);
      reedLeavesInst.setColorAt(i, reedLeafCols[i]);
    });
    reedLeavesInst.instanceMatrix.needsUpdate = true;
    if (reedLeavesInst.instanceColor) reedLeavesInst.instanceColor.needsUpdate = true;
    reedLeavesInst.renderOrder = 3;

    const reedStalksInst = new THREE.InstancedMesh(reedStalkGeo, reedStalkMat, stalkMats.length);
    stalkMats.forEach((m, i) => reedStalksInst.setMatrixAt(i, m));
    reedStalksInst.instanceMatrix.needsUpdate = true;
    reedStalksInst.renderOrder = 3;

    const kolbenInst = new THREE.InstancedMesh(kolbenGeo, kolbenMat, kolbenMats.length);
    kolbenMats.forEach((m, i) => kolbenInst.setMatrixAt(i, m));
    kolbenInst.instanceMatrix.needsUpdate = true;
    kolbenInst.renderOrder = 3;

    this.coastGroup.add(reedLeavesInst, reedStalksInst, kolbenInst);

    // 4. Floating lily pads + Lila Seerosen (purple water lilies) & Gelbe Teichrosen (yellow pond lilies)
    const padGeo = new THREE.CircleGeometry(0.28, 14, 0.26, Math.PI * 1.84);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
    });
    const purpleLilyMat = new THREE.MeshStandardMaterial({
      color: 0xa852cf,
      emissive: 0x260c36,
      roughness: 0.48,
    });
    const yellowLilyMat = new THREE.MeshStandardMaterial({
      color: 0xf4c81e,
      emissive: 0x3a2c00,
      roughness: 0.48,
    });
    const centerMat = new THREE.MeshStandardMaterial({
      color: 0xf2aa1a,
      roughness: 0.60,
    });
    this.solidMaterials.push(padMat, purpleLilyMat, yellowLilyMat, centerMat);

    // Outer open water lily rosette built cleanly by combining small spheres? Even cleaner: Cylinder cup + petal crown via InstancedMesh!
    const purpleGeo = new THREE.CylinderGeometry(0.115, 0.045, 0.065, 8);
    const yellowGeo = new THREE.CylinderGeometry(0.088, 0.042, 0.072, 7);
    const stamenGeo = new THREE.SphereGeometry(0.036, 8, 6);

    const heronSpots: HeronSpot[] = HERON_HUNT_SPOTS.map((ang, i) => {
      const bankSc = shorelineScale(ang) * 1.03;
      const sBankU = pondU + Math.cos(ang) * rx * bankSc;
      const sBankZ = pondZ + Math.sin(ang) * rz * bankSc;
      const wadeSc = shorelineScale(ang) * 0.78;
      const sWadeU = pondU + Math.cos(ang) * rx * wadeSc;
      const sWadeZ = pondZ + Math.sin(ang) * rz * wadeSc;
      const sBasePondYaw = Math.atan2(pondU - sWadeU, pondZ - sWadeZ);
      return {
        ang,
        bankU: sBankU,
        bankY: -3.26,
        bankZ: sBankZ,
        wadeU: sWadeU,
        wadeY: waterY - 0.16,
        wadeZ: sWadeZ,
        basePondYaw: sBasePondYaw,
        approachSide: i % 2 === 0 ? 1 : -1,
      };
    });
    const initialSpot = heronSpots[1];
    const bankU = initialSpot.bankU;
    const bankY = initialSpot.bankY;
    const bankZ = initialSpot.bankZ;
    const wadeU = initialSpot.wadeU;
    const wadeY = initialSpot.wadeY;
    const wadeZ = initialSpot.wadeZ;
    const basePondYaw = initialSpot.basePondYaw;
    const homeYaw = basePondYaw + 1.02;
    const landingYaw = basePondYaw + 1.12;
    const clearingPockets: Array<[number, number, number]> = [];
    for (const sp of heronSpots) {
      clearingPockets.push([sp.wadeU, sp.wadeZ, 0.76]);
      clearingPockets.push([
        sp.wadeU + Math.sin(sp.basePondYaw) * 0.85,
        sp.wadeZ + Math.cos(sp.basePondYaw) * 0.85,
        0.78,
      ]);
    }

    const lilyZones = [
      {
        count: 58,
        u: pondU + 2.8,
        z: pondZ - 4.4,
        spreadU: 3.5,
        spreadZ: 2.1,
        primary: 'purple' as const,
      },
      {
        count: 52,
        u: pondU - 3.6,
        z: pondZ - 4.0,
        spreadU: 3.4,
        spreadZ: 2.0,
        primary: 'yellow' as const,
      },
      {
        count: 26,
        u: pondU - 7.8,
        z: pondZ + 4.4,
        spreadU: 2.1,
        spreadZ: 1.4,
        primary: 'yellow' as const,
      },
      {
        count: 18,
        u: pondU - 8.4,
        z: pondZ - 1.2,
        spreadU: 1.7,
        spreadZ: 1.3,
        primary: 'purple' as const,
      },
      {
        count: 28,
        u: wadeU - 0.8,
        z: wadeZ - 1.1,
        spreadU: 3.1,
        spreadZ: 2.3,
        primary: 'green-bay' as const,
      },
      {
        count: 16,
        u: heronSpots[0].wadeU - 0.6,
        z: heronSpots[0].wadeZ - 1.0,
        spreadU: 2.2,
        spreadZ: 1.7,
        primary: 'green-bay' as const,
      },
      {
        count: 18,
        u: heronSpots[2].wadeU,
        z: heronSpots[2].wadeZ - 1.2,
        spreadU: 2.8,
        spreadZ: 1.8,
        primary: 'green-bay' as const,
      },
    ];
    const padCount = lilyZones.reduce((sum, z) => sum + z.count, 0);
    const padInst = new THREE.InstancedMesh(padGeo, padMat, padCount);
    const purpleMats: THREE.Matrix4[] = [];
    const yellowMats: THREE.Matrix4[] = [];
    const stamenMats: THREE.Matrix4[] = [];

    let padIdx = 0;
    for (let zi = 0; zi < lilyZones.length; zi++) {
      const zone = lilyZones[zi];
      for (let j = 0; j < zone.count; j++) {
        const ang = rnd() * Math.PI * 2;
        const dist = Math.sqrt(rnd());
        let pu = zone.u + Math.cos(ang) * dist * zone.spreadU;
        let pz = zone.z + Math.sin(ang) * dist * zone.spreadZ;
        // Clamp safely inside undulating pond shoreline
        const pAng = Math.atan2((pz - pondZ) / rz, (pu - pondU) / rx);
        const maxNorm = shorelineScale(pAng) * 0.87;
        const norm = Math.hypot((pu - pondU) / rx, (pz - pondZ) / rz);
        if (norm > maxNorm) {
          const pull = maxNorm / norm;
          pu = pondU + (pu - pondU) * pull;
          pz = pondZ + (pz - pondZ) * pull;
        }
        // Keep open hunting pockets clear around all 4 far-shore wading stations & strike lines
        for (const [cx, cz, clearR] of clearingPockets) {
          const sdu = pu - cx;
          const sdz = pz - cz;
          const sDist = Math.hypot(sdu, sdz);
          if (sDist < clearR) {
            const push = (clearR + 0.04) / Math.max(0.08, sDist);
            pu = cx + sdu * push;
            pz = cz + sdz * push;
          }
        }
        dummy.position.set(pu, waterY + 0.015 + rnd() * 0.004, pz);
        dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
        const ps = 0.70 + rnd() * 0.68;
        dummy.scale.set(ps, 1, ps * (0.9 + rnd() * 0.18));
        dummy.updateMatrix();
        padInst.setMatrixAt(padIdx, dummy.matrix);
        tmpCol.setHSL(0.29 + (rnd() - 0.5) * 0.05, 0.46 + rnd() * 0.18, 0.24 + rnd() * 0.11);
        padInst.setColorAt(padIdx, tmpCol);
        padIdx++;

        // Predominantly species-grouped beds, plus 2 subtle crossover blooms along the Zone A/B seam
        let bloomKind: 'none' | 'purple' | 'yellow' = 'none';
        if (zi === 0) {
          if (j % 5 === 0 && purpleMats.length < 24) bloomKind = 'purple';
          else if (pu < pondU + 1.2 && (j === 13 || j === 37)) bloomKind = 'yellow';
        } else if (zi === 1) {
          if (j % 5 === 0 && yellowMats.length < 22) bloomKind = 'yellow';
          else if (pu > pondU - 1.8 && (j === 11 || j === 33)) bloomKind = 'purple';
        } else if (zi === 2) {
          if (j % 5 === 0) bloomKind = 'yellow';
        } else if (zi === 3 && j % 3 === 0) {
          bloomKind = 'purple';
        } else if (zi === 4) {
          if (j === 6 || j === 19) bloomKind = 'yellow';
          else if (j === 12 || j === 24) bloomKind = 'purple';
        }

        if (bloomKind === 'purple') {
          dummy.position.set(pu + (rnd() - 0.5) * 0.16, waterY + 0.044, pz + (rnd() - 0.5) * 0.16);
          dummy.rotation.set((rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12);
          const fs = 0.85 + rnd() * 0.45;
          dummy.scale.set(fs, fs, fs);
          dummy.updateMatrix();
          purpleMats.push(dummy.matrix.clone());
          dummy.position.y += 0.025;
          dummy.scale.setScalar(fs);
          dummy.updateMatrix();
          stamenMats.push(dummy.matrix.clone());
        } else if (bloomKind === 'yellow') {
          dummy.position.set(pu + (rnd() - 0.5) * 0.16, waterY + 0.045, pz + (rnd() - 0.5) * 0.16);
          dummy.rotation.set((rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12);
          const fs = 0.85 + rnd() * 0.42;
          dummy.scale.set(fs, fs, fs);
          dummy.updateMatrix();
          yellowMats.push(dummy.matrix.clone());
          dummy.position.y += 0.024;
          dummy.scale.setScalar(fs * 0.85);
          dummy.updateMatrix();
          stamenMats.push(dummy.matrix.clone());
        }
      }
    }
    padInst.instanceMatrix.needsUpdate = true;
    if (padInst.instanceColor) padInst.instanceColor.needsUpdate = true;
    padInst.renderOrder = 3;

    const purpleInst = new THREE.InstancedMesh(purpleGeo, purpleLilyMat, purpleMats.length);
    purpleMats.forEach((m, i) => purpleInst.setMatrixAt(i, m));
    purpleInst.instanceMatrix.needsUpdate = true;
    purpleInst.renderOrder = 3;

    const yellowInst = new THREE.InstancedMesh(yellowGeo, yellowLilyMat, yellowMats.length);
    yellowMats.forEach((m, i) => yellowInst.setMatrixAt(i, m));
    yellowInst.instanceMatrix.needsUpdate = true;
    yellowInst.renderOrder = 3;

    const stamenInst = new THREE.InstancedMesh(stamenGeo, centerMat, stamenMats.length);
    stamenMats.forEach((m, i) => stamenInst.setMatrixAt(i, m));
    stamenInst.instanceMatrix.needsUpdate = true;
    stamenInst.renderOrder = 3;

    this.coastGroup.add(padInst, purpleInst, yellowInst, stamenInst);

    // 5. Grey Heron (Graureiher — Ardea cinerea) landing into the shallow pond, stalking among lily pads, and catching fish
    const heronAshMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.72 });
    const heronWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f8, roughness: 0.66 });
    const heronSlateMat = new THREE.MeshStandardMaterial({ color: 0x3b4550, roughness: 0.72 });
    const heronDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.74 });
    const heronLegMat = new THREE.MeshStandardMaterial({ color: 0x585341, roughness: 0.76 });
    const heronBillMat = new THREE.MeshStandardMaterial({ color: 0xe3a82c, roughness: 0.48 });
    const heronEyeMat = new THREE.MeshStandardMaterial({ color: 0xf2c938, emissive: 0x302400, roughness: 0.25 });
    const caughtFishMat = new THREE.MeshStandardMaterial({
      color: 0xe6f2f6,
      emissive: 0x1a282e,
      metalness: 0.72,
      roughness: 0.18,
    });
    const caughtFishBackMat = new THREE.MeshStandardMaterial({ color: 0x3a4e36, roughness: 0.45 });
    const caughtFishFinMat = new THREE.MeshStandardMaterial({
      color: 0xe06424,
      emissive: 0x2a0e02,
      roughness: 0.42,
    });
    this.solidMaterials.push(
      caughtFishBackMat,
      caughtFishFinMat,
      heronAshMat,
      heronWhiteMat,
      heronSlateMat,
      heronDarkMat,
      heronLegMat,
      heronBillMat,
      heronEyeMat,
      caughtFishMat
    );

    const hRoot = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.44, 0);

    const makeHeronLeg = (lx: number) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, 0.44, -0.02);
      const upperLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.011, 0.23, 6), heronAshMat);
      upperLeg.position.set(0, -0.115, 0);
      const ankleJoint = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), heronLegMat);
      ankleJoint.position.set(0, -0.23, 0);
      const lowerLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.008, 0.23, 6), heronLegMat);
      lowerLeg.position.set(0, -0.34, 0);
      const toes = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.008, 0.068), heronLegMat);
      toes.position.set(0, -0.45, 0.022);
      legPivot.add(upperLeg, ankleJoint, lowerLeg, toes);
      hRoot.add(legPivot);
      return legPivot;
    };
    const leftLegPivot = makeHeronLeg(0.044);
    const rightLegPivot = makeHeronLeg(-0.044);

    const hBody = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), heronAshMat);
    hBody.scale.set(0.84, 0.74, 1.62);
    const hBreast = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), heronWhiteMat);
    hBreast.position.set(0, -0.02, 0.11);
    hBreast.scale.set(0.82, 0.90, 0.92);
    for (const sx of [-0.024, 0.024]) {
      const breastStreak = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.13, 0.03), heronSlateMat);
      breastStreak.position.set(sx, -0.02, 0.195);
      bodyPivot.add(breastStreak);
    }
    const hMantle = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), heronSlateMat);
    hMantle.position.set(0, 0.045, -0.02);
    hMantle.scale.set(0.76, 0.42, 1.25);
    const hTail = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.24, 6), heronDarkMat);
    hTail.rotation.x = -Math.PI * 0.60;
    hTail.position.set(0, -0.015, -0.25);
    bodyPivot.add(hBody, hBreast, hMantle, hTail);

    // Signature articulated S-curved heron neck + head + black supercilium + occipital crest plumes + yellow eyes + dagger bill
    const neckLower = new THREE.Group();
    neckLower.position.set(0, 0.04, 0.16);
    neckLower.rotation.x = -0.34;
    const lowerSeg = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.036, 0.24, 8), heronWhiteMat);
    lowerSeg.position.y = 0.12;
    const lowerStreak = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.20, 0.012), heronSlateMat);
    lowerStreak.position.set(0, 0.11, 0.027);
    neckLower.add(lowerSeg, lowerStreak);

    const neckUpper = new THREE.Group();
    neckUpper.position.set(0, 0.23, 0);
    neckUpper.rotation.x = 0.68;
    const upperSeg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.027, 0.22, 8), heronWhiteMat);
    upperSeg.position.y = 0.11;
    neckUpper.add(upperSeg);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.22, 0.01);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), heronWhiteMat);
    headMesh.scale.set(0.84, 0.78, 1.20);
    for (const side of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.088), heronDarkMat);
      brow.position.set(side * 0.029, 0.016, -0.018);
      brow.rotation.x = -0.14;
      const eyeIris = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), heronEyeMat);
      eyeIris.position.set(side * 0.032, 0.008, 0.024);
      const eyePupil = new THREE.Mesh(new THREE.SphereGeometry(0.004, 5, 5), heronDarkMat);
      eyePupil.position.set(side * 0.035, 0.008, 0.026);
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.16, 5), heronDarkMat);
      plume.rotation.x = -Math.PI * 0.56;
      plume.rotation.z = side * 0.09;
      plume.position.set(side * 0.016, 0.018, -0.09);
      headPivot.add(brow, eyeIris, eyePupil, plume);
    }
    const upperBillMesh = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.175, 6), heronBillMat);
    upperBillMesh.scale.set(0.95, 1.0, 0.65);
    upperBillMesh.rotation.x = Math.PI * 0.51;
    upperBillMesh.position.set(0, 0.001, 0.11);
    const lowerBillPivot = new THREE.Group();
    lowerBillPivot.position.set(0, -0.008, 0.032);
    const lowerBillMesh = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.165, 6), heronBillMat);
    lowerBillMesh.scale.set(0.9, 1.0, 0.55);
    lowerBillMesh.rotation.x = Math.PI * 0.51;
    lowerBillMesh.position.set(0, 0, 0.078);
    lowerBillPivot.add(lowerBillMesh);
    headPivot.add(headMesh, upperBillMesh, lowerBillPivot);

    // Caught silver-orange fish (Rotauge) clearly visible in the dagger bill during strike, beak-working & swallow
    const caughtFishPivot = new THREE.Group();
    caughtFishPivot.position.set(0, -0.010, 0.155);
    const caughtFishBody = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), caughtFishMat);
    caughtFishBody.scale.set(0.55, 1.0, 2.9);
    const caughtFishBack = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), caughtFishBackMat);
    caughtFishBack.position.set(0, 0.015, 0);
    caughtFishBack.scale.set(0.45, 0.55, 2.5);
    const caughtDorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.045, 4), caughtFishFinMat);
    caughtDorsalFin.scale.set(0.25, 1.0, 1.2);
    caughtDorsalFin.position.set(0, 0.045, -0.01);
    const caughtFishTail = new THREE.Group();
    caughtFishTail.position.set(0, 0, -0.105);
    const caughtTailFin = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.068, 4), caughtFishFinMat);
    caughtTailFin.scale.set(0.28, 1.0, 1.0);
    caughtTailFin.rotation.x = Math.PI * 0.5;
    caughtFishTail.add(caughtTailFin);
    caughtFishPivot.add(caughtFishBody, caughtFishBack, caughtDorsalFin, caughtFishTail);
    caughtFishPivot.visible = false;
    headPivot.add(caughtFishPivot);

    neckUpper.add(headPivot);
    neckLower.add(neckUpper);
    bodyPivot.add(neckLower);

    // Broad articulated 2-segment grey heron wings (folded flush along flanks when standing, arched M-beat in flight)
    const makeWing = (side: 1 | -1) => {
      const innerPivot = new THREE.Group();
      innerPivot.position.set(side * 0.105, 0.045, 0.04);
      const shoulderWhite = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.028, 0.12), heronWhiteMat);
      shoulderWhite.position.set(side * 0.045, 0.005, 0.01);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.026, 0.21), heronAshMat);
      inner.position.set(side * 0.16, 0, -0.03);
      const outerPivot = new THREE.Group();
      outerPivot.position.set(side * 0.31, 0, -0.02);
      const outer = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.018, 0.17), heronDarkMat);
      outer.position.set(side * 0.175, 0, -0.03);
      outerPivot.add(outer);
      innerPivot.add(shoulderWhite, inner, outerPivot);
      return { innerPivot, outerPivot };
    };
    const leftWing = makeWing(1);
    const rightWing = makeWing(-1);
    bodyPivot.add(leftWing.innerPivot, rightWing.innerPivot);
    hRoot.add(bodyPivot);

    // Dedicated heron water ripple & strike splash ring/plume
    const heronSplashGroup = new THREE.Group();
    heronSplashGroup.visible = false;
    const hSplashRingMat = new THREE.MeshBasicMaterial({
      color: 0xf4faff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const hSplashRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.42, 24), hSplashRingMat);
    hSplashRing.rotation.x = -Math.PI / 2;
    hSplashRing.renderOrder = 3;

    const hSplashPlumeMat = new THREE.MeshBasicMaterial({
      color: 0xf7fbff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const hSplashPlume = new THREE.Group();
    const hJetGeo = new THREE.ConeGeometry(0.065, 0.48, 5);
    hJetGeo.translate(0, 0.24, 0);
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * Math.PI * 2;
      const jet = new THREE.Mesh(hJetGeo, hSplashPlumeMat);
      jet.rotation.order = 'YXZ';
      jet.rotation.y = a;
      jet.rotation.x = 0.25 + (j % 2) * 0.12;
      jet.renderOrder = 3;
      hSplashPlume.add(jet);
    }
    heronSplashGroup.add(hSplashRing, hSplashPlume);
    this.coastGroup.add(heronSplashGroup);

    hRoot.scale.setScalar(1.32);
    hRoot.position.set(bankU, bankY, bankZ);
    hRoot.rotation.set(0, landingYaw, 0, 'YXZ');
    hRoot.visible = false;
    hRoot.traverse((child) => {
      if (child instanceof THREE.Mesh) child.renderOrder = 3;
    });
    this.coastGroup.add(hRoot);

    this.pondHeron = {
      root: hRoot,
      bodyPivot,
      leftLegPivot,
      rightLegPivot,
      neckLower,
      neckUpper,
      headPivot,
      lowerBillPivot,
      leftWingPivot: leftWing.innerPivot,
      leftOuterWing: leftWing.outerPivot,
      rightWingPivot: rightWing.innerPivot,
      rightOuterWing: rightWing.outerPivot,
      caughtFishPivot,
      caughtFishTail,
      splashGroup: heronSplashGroup,
      splashRing: hSplashRing,
      splashRingMat: hSplashRingMat,
      splashPlume: hSplashPlume,
      splashPlumeMat: hSplashPlumeMat,
      splashAgeSec: -1,
      splashFired: false,
      firstApproachTriggered: false,
      wadeRippleFired: false,
      approachSide: 1,
      angleVarRad: 0,
      stepPhase: 0,
      state: 'away',
      timerSec: 1.5,
      stateDurationSec: 12.2,
      spots: heronSpots,
      spotIdx: 1,
      huntFacing: 1,
      bankU,
      bankY,
      bankZ,
      wadeU,
      wadeY,
      wadeZ,
      basePondYaw,
      landingYaw,
      homeYaw,
      curU: bankU,
      curY: bankY,
      curZ: bankZ,
      yawCur: landingYaw,
      flapPhase: 0,
    };

    // 6. Leaping Pond Fish + Expanding Splash Ring & Spray Plume
    const fishSilverMat = new THREE.MeshStandardMaterial({
      color: 0x9ab0a8,
      metalness: 0.52,
      roughness: 0.24,
    });
    const fishBackMat = new THREE.MeshStandardMaterial({
      color: 0x354d38,
      roughness: 0.45,
    });
    this.solidMaterials.push(fishSilverMat, fishBackMat);

    const fishRoot = new THREE.Group();
    const fBody = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), fishSilverMat);
    fBody.scale.set(0.54, 1.0, 2.35);
    const fDorsal = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.08, 0.18), fishBackMat);
    fDorsal.position.set(0, 0.068, -0.02);
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -0.18);
    const fTail = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.14, 4), fishSilverMat);
    fTail.scale.set(0.28, 1.0, 1.0);
    fTail.rotation.x = Math.PI * 0.5;
    fTail.position.z = -0.05;
    tailPivot.add(fTail);
    fishRoot.add(fBody, fDorsal, tailPivot);
    fishRoot.visible = false;
    fishRoot.renderOrder = 3;
    this.coastGroup.add(fishRoot);

    const splashGroup = new THREE.Group();
    splashGroup.visible = false;
    const splashRingMat = new THREE.MeshBasicMaterial({
      color: 0xf4faff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const splashRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.46, 24), splashRingMat);
    splashRing.rotation.x = -Math.PI / 2;
    splashRing.renderOrder = 3;

    const splashPlumeMat = new THREE.MeshBasicMaterial({
      color: 0xf7fbff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const splashPlume = new THREE.Group();
    const jetGeo = new THREE.ConeGeometry(0.085, 0.68, 5);
    jetGeo.translate(0, 0.34, 0);
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * Math.PI * 2;
      const jet = new THREE.Mesh(jetGeo, splashPlumeMat);
      jet.rotation.order = 'YXZ';
      jet.rotation.y = a;
      jet.rotation.x = 0.22 + (j % 2) * 0.12;
      jet.renderOrder = 3;
      splashPlume.add(jet);
    }
    splashGroup.add(splashRing, splashPlume);
    this.coastGroup.add(splashGroup);

    this.pondFish = {
      root: fishRoot,
      tailPivot,
      splashGroup,
      splashRing,
      splashRingMat,
      splashPlume,
      splashPlumeMat,
      state: 'waiting',
      timerSec: 2.2,
      leapAgeSec: 0,
      leapDurationSec: 0.92,
      startU: pondU + 0.5,
      startZ: pondZ - 0.6,
      endU: pondU + 2.1,
      endZ: pondZ + 0.5,
      peakH: 1.05,
      splashAgeSec: -1,
      splashFired: false,
      firstJumpPending: true,
    };
  }

  private buildBoatSlipRamp(): void {
    // Boat launch slip ramp ("Sliprampe") using the exact same unified Vorhof surface down from the Vorplatz into the Ostsee
    const uC = BOAT_SLIP_RAMP_LOCAL.u;
    const halfW = BOAT_SLIP_RAMP_LOCAL.widthM * 0.5;
    const z0 = BOAT_SLIP_RAMP_LOCAL.startZ;
    const z1 = BOAT_SLIP_RAMP_LOCAL.endZ;
    const segZ = 24;

    const slipY = (z: number): number => {
      if (z >= -1.9) {
        return THREE.MathUtils.lerp(0.106, 0.08, THREE.MathUtils.clamp((z0 - z) / (z0 + 1.9), 0, 1));
      }
      const dikeY = dikeElevationMeters(z);
      const t = THREE.MathUtils.clamp((z0 - z) / 14.8, 0, 1.25);
      const linearY = THREE.MathUtils.lerp(0.106, -4.62, t);
      return z >= -11.0 ? Math.max(dikeY + 0.075, linearY) : linearY;
    };

    const sPos: number[] = [];
    const sUv: number[] = [];
    const sIdx: number[] = [];
    for (let iz = 0; iz <= segZ; iz++) {
      const f = iz / segZ;
      const z = THREE.MathUtils.lerp(z0, z1, f);
      const y = slipY(z);
      sPos.push(uC - halfW, y, z, uC + halfW, y, z);
      sUv.push(0, f * 0.85, 0.14, f * 0.85);
      if (iz > 0) {
        const b = (iz - 1) * 2;
        sIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
    deckGeo.setIndex(sIdx);
    deckGeo.computeVertexNormals();

    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xc2c6cc,
      roughness: 0.92,
      metalness: 0.03,
    });
    this.solidMaterials.push(curbMat);

    // Same material as the unified Vorhof so the downward boat ramp looks poured "wie aus einem Guss" (clean edge, no curbs or posts)
    const deckMesh = new THREE.Mesh(deckGeo, this.vorhofMat);
    deckMesh.receiveShadow = true;
    deckMesh.renderOrder = 3;
    this.coastGroup.add(deckMesh);

    // Solid side retaining skirts anchoring the deck cleanly into the dike & sand slope
    const sidePos: number[] = [];
    const sideIdx: number[] = [];
    const skirtDrop = 1.45;
    for (const side of [-1, 1] as const) {
      const baseV = sidePos.length / 3;
      const x = uC + side * halfW;
      for (let iz = 0; iz <= segZ; iz++) {
        const f = iz / segZ;
        const z = THREE.MathUtils.lerp(z0, z1, f);
        const y = slipY(z);
        sidePos.push(x, y, z, x, y - skirtDrop, z);
        if (iz > 0) {
          const b = baseV + (iz - 1) * 2;
          if (side < 0) {
            sideIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          } else {
            sideIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
          }
        }
      }
    }
    const sideGeo = new THREE.BufferGeometry();
    sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
    sideGeo.setIndex(sideIdx);
    sideGeo.computeVertexNormals();
    const sideMesh = new THREE.Mesh(sideGeo, curbMat);
    sideMesh.receiveShadow = true;
    sideMesh.renderOrder = 2;
    this.coastGroup.add(sideMesh);
  }

  private buildDikeStoneRevetment(): void {
    // 1. Continuous horizon-wide textured coastal Steinpackung apron on lower seaward slope ending cleanly at stoneEndU
    const apronMinU = -1200;
    const apronMaxU = SE_BIG_BEACH_TRANSITION.stoneEndU + 2;
    const apronW = apronMaxU - apronMinU;
    const zTop = -5.1;
    const zBot = -11.8;
    const apronDepth = zTop - zBot; // 6.7 m
    const apronGeo = new THREE.PlaneGeometry(apronW, apronDepth, 330, 24);
    apronGeo.rotateX(-Math.PI / 2);
    const uvAttr = apronGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setY(i, 1 - uvAttr.getY(i));
    }
    const pos = apronGeo.attributes.position as THREE.BufferAttribute;
    const apronCenterU = (apronMinU + apronMaxU) * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) + apronCenterU;
      const zLocal = pos.getZ(i) + (zTop + zBot) * 0.5;
      pos.setX(i, u);
      pos.setZ(i, zLocal);
      const bump = Math.sin(u * 1.3 + zLocal * 2.1) * 0.016 + Math.cos(u * 0.45 - zLocal * 1.4) * 0.012;
      const endDrop = 0.42 * THREE.MathUtils.smoothstep(u, apronMaxU - 12, apronMaxU);
      pos.setY(i, dikeElevationMeters(zLocal) + 0.043 + bump - endDrop);
    }
    apronGeo.computeVertexNormals();

    const riprapMat = new THREE.MeshStandardMaterial({
      map: createRiprapTexture(),
      roughness: 0.92,
      metalness: 0.04,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const apronMesh = new THREE.Mesh(apronGeo, riprapMat);
    apronMesh.receiveShadow = true;
    apronMesh.renderOrder = 2;
    this.coastGroup.add(apronMesh);

    // Use the same rock placements for the detailed foreground and low-poly distance mesh.
    this.distantGranite = new THREE.IcosahedronGeometry(1, 0);
    this.distantGranite.scale(1, 0.78, 1);
    const boulderGeo = this.granite = new THREE.IcosahedronGeometry(1.0, 1);
    const bPos = boulderGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i);
      const y = bPos.getY(i);
      const z = bPos.getZ(i);
      // Deterministic faceted granite perturbation (identical vertices displace consistently)
      const h = Math.sin(x * 12.7 + y * 19.3 + z * 23.1);
      const s = 0.84 + 0.24 * Math.abs(h);
      bPos.setXYZ(i, x * s, y * s * 0.78, z * s);
    }
    boulderGeo.computeVertexNormals();
    const normals = boulderGeo.getAttribute('normal');
    const n = new THREE.Vector3();
    const smooth = new THREE.Vector3();
    for (let i = 0; i < normals.count; i++) {
      smooth.fromBufferAttribute(bPos, i);
      smooth.y /= 0.78 ** 2;
      n.fromBufferAttribute(normals, i).lerp(smooth.normalize(), 0.62).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
    }

    const granite = graniteSurface();
    const boulderMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: granite,
      bumpMap: granite,
      bumpScale: 0.012,
      roughness: 0.83,
    });
    this.solidMaterials.push(boulderMat);

    const rnd = makeRandom(41908);
    const dummy = new THREE.Object3D();
    const stoneColor = new THREE.Color();
    const tones = [
      new THREE.Color(0xb9b4ab), new THREE.Color(0xa29c90), new THREE.Color(0xa08472),
      new THREE.Color(0x807f7c), new THREE.Color(0x656668), new THREE.Color(0xd2c7b5),
    ];

    for (let start = -148; start < SE_BIG_BEACH_TRANSITION.stoneEndU; start += 20) {
      const boulderInst = new THREE.InstancedMesh(boulderGeo, boulderMat, 360);
      let count = 0;
      for (let i = 0; i < 360; i++) {
        const u = start + (i % 36 + 0.1 + 0.8 * rnd()) * 20 / 36;
        if (Math.abs(u - BOAT_SLIP_RAMP_LOCAL.u) < BOAT_SLIP_RAMP_LOCAL.widthM / 2 + 0.71) continue;
        const zCross = -5.34 - (Math.floor(i / 36) + rnd()) * 0.54;
        const beachEdge = SE_BIG_BEACH_TRANSITION.stoneEndU + (zCross + 5.34) * 1.6 - rnd() * 6;
        if (u > beachEdge) continue;
        if (Math.hypot(u - 9.8, zCross + 10.8) < 1.3) continue;
        const radius = 0.19 + rnd() * 0.26;
        const wet = THREE.MathUtils.smoothstep(-zCross, 8.7, 10.4);
        const slope = (dikeElevationMeters(zCross + 0.2) - dikeElevationMeters(zCross - 0.2)) / 0.4;
        dummy.position.set(u, dikeElevationMeters(zCross) + radius * 0.24, zCross);
        dummy.rotation.set(-Math.atan(slope) + (rnd() - 0.5) * 0.52, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.55);
        dummy.scale.set(radius * (1 + rnd() * 0.48), radius * (0.58 + rnd() * 0.42), radius * (0.86 + rnd() * 0.4));
        dummy.updateMatrix();
        boulderInst.setMatrixAt(count, dummy.matrix);
        stoneColor.copy(tones[Math.floor(rnd() * tones.length)]);
        stoneColor.multiplyScalar((0.73 + rnd() * 0.48) * (1 - wet * 0.62));
        boulderInst.setColorAt(count++, stoneColor);
      }
      boulderInst.count = count;
      boulderInst.receiveShadow = true;
      boulderInst.renderOrder = 2;
      this.rockPatches.push({ mesh: boulderInst, center: start + 10 });
      this.coastGroup.add(boulderInst);
    }

    // Wet shallow-water stepping cobbles tucked off our small sand spit (matching PXL_20250403_175519229)
    const SHALLOW_COUNT = 24;
    const shallowMat = new THREE.MeshStandardMaterial({
      color: 0x555b60,
      roughness: 0.42,
      metalness: 0.08,
      flatShading: true,
    });
    this.solidMaterials.push(shallowMat);
    const shallowRockInst = new THREE.InstancedMesh(boulderGeo, shallowMat, SHALLOW_COUNT);
    shallowRockInst.receiveShadow = true;
    shallowRockInst.renderOrder = 2;
    for (let i = 0; i < SHALLOW_COUNT; i++) {
      const su = 3.0 + rnd() * 22.0;
      const sz = -13.3 - rnd() * 2.5;
      const sr = 0.16 + rnd() * 0.20;
      dummy.position.set(su, -4.09 + rnd() * 0.08, sz);
      dummy.rotation.set(0.1 * (rnd() - 0.5), rnd() * Math.PI * 2, 0.1 * (rnd() - 0.5));
      dummy.scale.set(sr * 1.3, sr * 0.45, sr * 1.1);
      dummy.updateMatrix();
      shallowRockInst.setMatrixAt(i, dummy.matrix);
    }
    shallowRockInst.instanceMatrix.needsUpdate = true;
    this.coastGroup.add(shallowRockInst);

    // 3. Baltic sand beach strip right below the Steinpackung (wider along Gammeldamm approach)
    this.buildGammeldammSandBeach();

    // 4. Authentic Baltic coastal flora along stone pockets (Meerkohl, arching Strandhafer, Rosa rugosa)
    this.buildCoastalFlora();

    // 5. Tiny Strandregenpfeifer (ringed plovers) along Steinkante & beach waterline
    this.buildStrandregenpfeifer();
  }

  private buildGammeldammSandBeach(): void {
    const uMin = -580;
    const uMax = SE_BIG_BEACH_TRANSITION.maxU;
    const segU = 1040;
    const segZ = 25;
    const bPos: number[] = [];
    const bUv: number[] = [];
    const bColor: number[] = [];
    const bIdx: number[] = [];
    const perm = makePerm(2176);

    for (let iz = 0; iz <= segZ; iz++) {
      const fSea = iz / segZ;
      for (let iu = 0; iu <= segU; iu++) {
        // Dense mesh resolution near Falshöft -> SE Strandabgang (-580..+360 m), stretching cleanly to 12.5 km horizon
        const u =
          iu <= 940
            ? uMin + iu
            : 360 + Math.pow((iu - 940) / (segU - 940), 2.2) * (uMax - 360);
        const z = balticBeachZAt(u, fSea);
        const patch = fbm2D(u / 63, z / 42, perm, 4, 8);
        const wet = THREE.MathUtils.smoothstep(fSea + (patch - 0.5) * 0.18, 0.57, 0.76);
        const shade = (0.71 + 0.48 * patch) * (1 - wet * 0.58);
        bColor.push(shade, shade * (1 - wet * 0.09), shade * (1 - wet * 0.16));
        bPos.push(u, balticBeachYAt(u, fSea), z);
        bUv.push(u / 3.2, z / 3.2);
      }
    }
    const cols = segU + 1;
    for (let iz = 0; iz < segZ; iz++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iz * cols + iu;
        const b = a + 1;
        const c = (iz + 1) * cols + iu;
        const d = c + 1;
        // Upward (+Y) triangle winding so the Sandzunge, Gammeldamm beach & SE horizon beach render cleanly
        bIdx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(bColor, 3));
    geo.setIndex(bIdx);
    geo.computeVertexNormals();

    const sand = createBalticSandTexture();
    const sandMat = new THREE.MeshStandardMaterial({
      map: sand,
      bumpMap: sand,
      bumpScale: 0.009,
      vertexColors: true,
      roughness: 0.89,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const sandMesh = new THREE.Mesh(geo, sandMat);
    this.wetSurfaces.push({ mat: sandMat, dry: sandMat.color.clone(), roughness: sandMat.roughness });
    sandMesh.receiveShadow = true;
    sandMesh.renderOrder = 2;
    this.coastGroup.add(sandMesh);

    const rnd = makeRandom(5617);
    const stone = new THREE.Object3D();
    const tone = new THREE.Color();
    const shingle = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.76 }),
      3600
    );
    for (let i = 0; i < shingle.count; i++) {
      const u = 142 + rnd() * 165;
      const belt = 0.68 + Math.sin(u * 0.37) * 0.025;
      const f = i % 3 === 0 ? rnd() * 0.76 : belt + (rnd() - 0.5) * 0.13;
      const size = 0.014 + rnd() ** 4 * (f > 0.6 ? 0.14 : 0.063);
      stone.position.set(u, balticBeachYAt(u, f), balticBeachZAt(u, f));
      stone.rotation.set(rnd() * 0.36, rnd() * Math.PI, rnd() * 0.23);
      stone.scale.set(size, size * (0.31 + rnd() * 0.46), size * (0.61 + rnd() * 0.54));
      stone.updateMatrix();
      shingle.setMatrixAt(i, stone.matrix);
      tone.setHSL(0.055 + rnd() * 0.07, rnd() * 0.22, 0.065 + rnd() ** 2 * 0.48);
      shingle.setColorAt(i, tone.multiplyScalar(f > 0.67 ? 0.52 : 1));
    }
    shingle.castShadow = shingle.receiveShadow = true;
    this.coastGroup.add(shingle);
  }

  private buildCoastalFlora(): void {
    const rnd = makeRandom(77319);
    const dummy = new THREE.Object3D();

    const skipNearPlovers = (u: number, z: number): boolean => {
      if (Math.hypot(u - 9.8, z - -10.8) < 1.35) return true;
      if (u >= BOAT_SLIP_RAMP_LOCAL.u - 2.6 && u <= BOAT_SLIP_RAMP_LOCAL.u + 2.6) return true;
      return z < -11.35;
    };

    // 1. Echter Meerkohl (Crambe maritima): blue-green waxy leaf rosettes + creamy-white cauliflower flower domes
    const CRAMBE_COUNT = 90;
    const crambeCrown = createCoastalCrown(0.30, 18);
    this.shrubCrowns.push(crambeCrown);
    const crambeBloomGeo = new THREE.OctahedronGeometry(0.052);
    const crambeLeafMat = new THREE.MeshStandardMaterial({
      color: 0x76968a,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.88,
      flatShading: true,
    });
    const crambeBloomMat = new THREE.MeshStandardMaterial({
      color: 0xf2f1e4,
      roughness: 0.84,
      flatShading: true,
    });
    this.solidMaterials.push(crambeLeafMat, crambeBloomMat);

    const crambeLeafInst = new THREE.InstancedMesh(crambeCrown.geometry, crambeLeafMat, CRAMBE_COUNT);
    const crambeBloomInst = new THREE.InstancedMesh(crambeBloomGeo, crambeBloomMat, CRAMBE_COUNT * 9);
    crambeLeafInst.receiveShadow = true;
    crambeBloomInst.receiveShadow = true;
    crambeLeafInst.renderOrder = 2;
    crambeBloomInst.renderOrder = 2;

    let ci = 0;
    for (let attempt = 0; attempt < 260 && ci < CRAMBE_COUNT; attempt++) {
      // Denser along Gammeldamm coastal strip u ∈ [-160, -32], scattered pockets near observer stones u ∈ [-32, 55]
      const gammeldammSide = attempt % 3 !== 0;
      const u = gammeldammSide ? -160 + rnd() * 128 : -32 + rnd() * 87;
      const z = -8.8 + rnd() * 3.4;
      if (skipNearPlovers(u, z)) continue;

      const yBase = dikeElevationMeters(z) + 0.08;
      const sc = 0.72 + rnd() * 0.56;
      dummy.position.set(u, yBase, z);
      dummy.rotation.set((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25);
      dummy.scale.set(sc * 1.18, sc * 0.56, sc * 1.12);
      dummy.updateMatrix();
      crambeLeafInst.setMatrixAt(ci, dummy.matrix);

      for (let j = 0; j < 9; j++) {
        const angle = j * 2.4;
        const reach = Math.sqrt(j) * 0.061 * sc;
        dummy.position.set(u + reach * Math.sin(angle), yBase + (0.21 - j * 0.009) * sc, z + reach * Math.cos(angle));
        dummy.scale.setScalar(sc * (0.7 + rnd() * 0.55));
        dummy.updateMatrix();
        crambeBloomInst.setMatrixAt(ci * 9 + j, dummy.matrix);
      }
      ci++;
    }
    crambeLeafInst.count = ci;
    crambeBloomInst.count = ci * 9;
    crambeLeafInst.instanceMatrix.needsUpdate = true;
    crambeBloomInst.instanceMatrix.needsUpdate = true;
    this.coastGroup.add(crambeLeafInst, crambeBloomInst);

    // 2. Strandhafer / Strandroggen (Ammophila arenaria): soft arching blue-grey-green coastal grass tufts
    const blades = 8;
    const segs = 3;
    const verts: number[] = [];
    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + (b % 2) * 0.22;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const perpX = -sinA;
      const perpZ = cosA;
      const hScale = 0.24 + (b % 3) * 0.05;
      const reach = 0.22 + (b % 2) * 0.07;

      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const r0 = t0 * t0 * reach;
        const r1 = t1 * t1 * reach;
        const y0 = Math.sin(t0 * Math.PI * 0.62) * hScale;
        const y1 = Math.sin(t1 * Math.PI * 0.62) * hScale;
        const w0 = 0.018 * (1 - t0 * 0.78);
        const w1 = 0.018 * (1 - t1 * 0.78);

        const p0x = cosA * r0 + perpX * w0;
        const p0z = sinA * r0 + perpZ * w0;
        const p1x = cosA * r0 - perpX * w0;
        const p1z = sinA * r0 - perpZ * w0;
        const p2x = cosA * r1 + perpX * w1;
        const p2z = sinA * r1 + perpZ * w1;
        const p3x = cosA * r1 - perpX * w1;
        const p3z = sinA * r1 - perpZ * w1;

        verts.push(p0x, y0, p0z, p1x, y0, p1z, p2x, y1, p2z);
        verts.push(p1x, y0, p1z, p3x, y1, p3z, p2x, y1, p2z);
      }
    }
    const tuftGeo = new THREE.BufferGeometry();
    tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    tuftGeo.computeVertexNormals();

    const tuftMat = new THREE.MeshStandardMaterial({
      color: 0xb0b67a,
      roughness: 0.90,
      side: THREE.DoubleSide,
    });
    applySeaBreeze(tuftMat, this.weather);
    this.solidMaterials.push(tuftMat);

    const TUFT_COUNT = 530;
    const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, TUFT_COUNT);
    tuftInst.receiveShadow = true;
    tuftInst.renderOrder = 2;
    let ti = 0;
    for (let attempt = 0; attempt < 850 && ti < TUFT_COUNT; attempt++) {
      const u = -145 + rnd() * 272;
      const z = -4.65 - rnd() ** 2 * 3.6;
      if (skipNearPlovers(u, z)) continue;

      const yBase = dikeElevationMeters(z) - 0.015;
      const sc = 0.75 + rnd() * 0.65;
      dummy.position.set(u, yBase, z);
      dummy.rotation.set(0.08 * (rnd() - 0.5), rnd() * Math.PI * 2, 0.08 * (rnd() - 0.5));
      dummy.scale.set(sc, sc * (0.85 + rnd() * 0.35), sc);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(ti, dummy.matrix);
      ti++;
    }
    tuftInst.count = ti;
    tuftInst.instanceMatrix.needsUpdate = true;
    this.coastGroup.add(tuftInst);

    // 3. Kartoffelrose (Rosa rugosa): low lush dark-green shrubs + magenta-pink coastal rose blossoms
    const ROSA_COUNT = 34;
    const BLOOM_COUNT = 56;
    const rosaCrown = createCoastalCrown(0.38, 64);
    this.shrubCrowns.push(rosaCrown);
    const rosaBloomGeo = new THREE.CylinderGeometry(0.06, 0.03, 0.02, 5);
    const rosaLeafMat = new THREE.MeshStandardMaterial({
      color: 0x60833d,
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.88,
      flatShading: true,
    });
    const rosaBloomMat = new THREE.MeshStandardMaterial({
      color: 0xd64886,
      roughness: 0.72,
    });
    applySeaBreeze(rosaLeafMat, this.weather);
    this.solidMaterials.push(rosaLeafMat, rosaBloomMat);

    const rosaBushInst = new THREE.InstancedMesh(rosaCrown.geometry, rosaLeafMat, ROSA_COUNT);
    const rosaBloomInst = new THREE.InstancedMesh(rosaBloomGeo, rosaBloomMat, BLOOM_COUNT);
    rosaBushInst.castShadow = true;
    rosaBushInst.receiveShadow = true;
    rosaBushInst.renderOrder = 2;
    rosaBloomInst.renderOrder = 2;

    let ri = 0;
    let bi = 0;
    for (let attempt = 0; attempt < 160 && ri < ROSA_COUNT; attempt++) {
      const u = -150 + rnd() * 205;
      const z = -7.4 + rnd() * 1.6;
      if (skipNearPlovers(u, z)) continue;

      const yBase = dikeElevationMeters(z) + 0.06;
      const sc = 0.8 + rnd() * 0.55;
      dummy.position.set(u, yBase, z);
      dummy.rotation.set(0.18, rnd() * Math.PI * 2, 0.1 * (rnd() - 0.5));
      dummy.scale.set(sc * 1.35, sc * 0.52, sc * 1.2);
      dummy.updateMatrix();
      rosaBushInst.setMatrixAt(ri, dummy.matrix);

      const blossomsOnBush = ri % 2 === 0 ? 2 : 1;
      for (let k = 0; k < blossomsOnBush && bi < BLOOM_COUNT; k++) {
        dummy.position.set(
          u + (rnd() - 0.5) * 0.45 * sc,
          yBase + 0.17 * sc,
          z + (rnd() - 0.5) * 0.35 * sc
        );
        dummy.rotation.set(0.45 * (rnd() - 0.5), rnd() * Math.PI, 0.45 * (rnd() - 0.5));
        dummy.scale.setScalar(0.85 + rnd() * 0.45);
        dummy.updateMatrix();
        rosaBloomInst.setMatrixAt(bi, dummy.matrix);
        bi++;
      }
      ri++;
    }
    rosaBushInst.count = ri;
    rosaBloomInst.count = bi;
    rosaBushInst.instanceMatrix.needsUpdate = true;
    rosaBloomInst.instanceMatrix.needsUpdate = true;
    this.coastGroup.add(rosaBushInst, rosaBloomInst);
  }

  private buildStrandregenpfeifer(): void {
    // Dedicated flat-topped coastal granite perch rock (IcosahedronGeometry is already non-indexed in Three.js r187)
    const rockGeo = new THREE.IcosahedronGeometry(1, 1);
    const rockPos = rockGeo.attributes.position as THREE.BufferAttribute;
    let maxRockY = -Infinity;
    for (let i = 0; i < rockPos.count; i++) {
      const vx = rockPos.getX(i);
      let vy = rockPos.getY(i);
      const vz = rockPos.getZ(i);
      // Slight deterministic facet irregularity & broad flattened top plateau for bird feet
      const jitter = 0.92 + 0.14 * Math.sin(vx * 5.3 + vz * 4.1);
      if (vy > 0.48) {
        vy = 0.48 + (vy - 0.48) * 0.14;
      }
      rockPos.setXYZ(i, vx * jitter, vy, vz * jitter);
      if (vy > maxRockY) maxRockY = vy;
    }
    rockGeo.computeVertexNormals();

    const perchRockMat = new THREE.MeshStandardMaterial({
      color: 0xaeb3b8,
      roughness: 0.90,
      metalness: 0.04,
    });
    const ploverBrownMat = new THREE.MeshStandardMaterial({
      color: 0x7d674f,
      roughness: 0.82,
      metalness: 0.02,
    });
    const ploverWingMat = new THREE.MeshStandardMaterial({
      color: 0x64513d,
      roughness: 0.84,
      metalness: 0.02,
    });
    const ploverWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf4f2ec,
      roughness: 0.78,
      metalness: 0.02,
    });
    const ploverBlackMat = new THREE.MeshStandardMaterial({
      color: 0x1a1c20,
      roughness: 0.72,
      metalness: 0.04,
    });
    const ploverOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xee8422,
      roughness: 0.48,
      metalness: 0.05,
    });
    const ploverEyeMat = new THREE.MeshStandardMaterial({
      color: 0x0e0f12,
      roughness: 0.15,
      metalness: 0.12,
    });
    const chickDownMat = new THREE.MeshStandardMaterial({
      color: 0xa9967a,
      roughness: 0.90,
      metalness: 0.01,
    });
    this.solidMaterials.push(
      perchRockMat,
      ploverBrownMat,
      ploverWingMat,
      ploverWhiteMat,
      ploverBlackMat,
      ploverOrangeMat,
      ploverEyeMat,
      chickDownMat
    );

    // Shared ~15 cm ringed-plover part geometries (+Z = beak forward)
    const legGeo = new THREE.CylinderGeometry(0.0036, 0.0030, 0.046, 6);
    const footGeo = new THREE.BoxGeometry(0.014, 0.004, 0.022);
    const chestGeo = new THREE.SphereGeometry(0.036, 12, 10);
    chestGeo.scale(0.86, 0.88, 1.42);
    const backGeo = new THREE.SphereGeometry(0.034, 12, 10);
    backGeo.scale(0.84, 0.62, 1.38);
    const wingGeo = new THREE.SphereGeometry(0.024, 10, 8);
    wingGeo.scale(0.42, 0.66, 2.05);
    const tailGeo = new THREE.ConeGeometry(0.015, 0.048, 6);
    tailGeo.rotateX(-Math.PI * 0.5);
    const collarGeo = new THREE.CylinderGeometry(0.026, 0.029, 0.013, 12);
    const breastBandGeo = new THREE.CylinderGeometry(0.029, 0.034, 0.015, 12);
    const headGeo = new THREE.SphereGeometry(0.024, 12, 10);
    headGeo.scale(0.92, 0.90, 1.06);
    const capGeo = new THREE.SphereGeometry(0.0235, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    capGeo.scale(0.95, 0.92, 1.05);
    const foreheadGeo = new THREE.SphereGeometry(0.011, 8, 8);
    foreheadGeo.scale(1.05, 0.65, 0.65);
    const maskGeo = new THREE.BoxGeometry(0.042, 0.009, 0.026);
    const eyeGeo = new THREE.SphereGeometry(0.0038, 6, 6);
    const billBaseGeo = new THREE.ConeGeometry(0.0052, 0.014, 7);
    billBaseGeo.rotateX(Math.PI * 0.5);
    const billTipGeo = new THREE.ConeGeometry(0.0028, 0.008, 7);
    billTipGeo.rotateX(Math.PI * 0.5);
    const innerWingGeo = new THREE.BoxGeometry(0.088, 0.0055, 0.054);
    const midWingGeo = new THREE.BoxGeometry(0.056, 0.0045, 0.036);
    const tipConeGeo = new THREE.ConeGeometry(0.014, 0.056, 4);
    tipConeGeo.scale(0.32, 1.0, 0.95);
    const wingBarGeo = new THREE.BoxGeometry(0.132, 0.003, 0.013);
    const underWingGeo = new THREE.BoxGeometry(0.118, 0.0025, 0.036);

    for (let spotIdx = 0; spotIdx < STRANDREGENPFEIFER_SPOTS.length; spotIdx++) {
      const spot = STRANDREGENPFEIFER_SPOTS[spotIdx];
      let birdZ = spot.z;
      let birdY: number;
      if (spot.mode === 'perched') {
        const groundY = Math.max(dikeElevationMeters(spot.z), -3.98);
        const rockRx = 0.44;
        const rockRy = 0.30;
        const rockRz = 0.38;
        const rockMesh = new THREE.Mesh(rockGeo, perchRockMat);
        rockMesh.position.set(spot.u, groundY + 0.10, spot.z);
        rockMesh.rotation.y = spot.yawRad * 0.65;
        rockMesh.scale.set(rockRx, rockRy, rockRz);
        rockMesh.castShadow = true;
        rockMesh.receiveShadow = true;
        rockMesh.renderOrder = 2;
        this.coastGroup.add(rockMesh);
        birdY = groundY + 0.10 + rockRy * maxRockY - 0.006;
      } else {
        const fSea = spot.fSea ?? 0.70;
        birdZ = balticBeachZAt(spot.u, fSea);
        birdY = balticBeachYAt(spot.u, fSea) + 0.002;
      }

      const birdGroup = new THREE.Group();
      birdGroup.position.set(spot.u, birdY, birdZ);
      birdGroup.rotation.y = spot.yawRad;
      birdGroup.scale.setScalar(spot.scale);

      let leftLegPivot!: THREE.Group;
      let rightLegPivot!: THREE.Group;
      for (const side of [-1, 1] as const) {
        const legPivot = new THREE.Group();
        legPivot.position.set(side * 0.013, 0.048, 0);
        const leg = new THREE.Mesh(legGeo, ploverOrangeMat);
        leg.position.set(0, -0.024, -0.002);
        leg.rotation.x = 0.08;
        leg.renderOrder = 3;
        const foot = new THREE.Mesh(footGeo, ploverOrangeMat);
        foot.position.set(0, -0.046, 0.005);
        foot.renderOrder = 3;
        legPivot.add(leg, foot);
        birdGroup.add(legPivot);
        if (side < 0) leftLegPivot = legPivot;
        else rightLegPivot = legPivot;
      }

      const bodyPivot = new THREE.Group();
      bodyPivot.position.set(0, 0.052, 0);

      const chest = new THREE.Mesh(chestGeo, ploverWhiteMat);
      chest.position.set(0, 0.002, 0);
      if (spot.isChick) {
        chest.scale.set(1.02, 1.04, 0.86);
      }
      chest.castShadow = true;
      chest.renderOrder = 3;

      const back = new THREE.Mesh(backGeo, spot.isChick ? chickDownMat : ploverBrownMat);
      back.position.set(0, 0.016, -0.005);
      back.rotation.x = -0.14;
      back.castShadow = true;
      back.renderOrder = 3;

      const foldedWings = new THREE.Group();
      for (const side of [-1, 1] as const) {
        const wing = new THREE.Mesh(wingGeo, spot.isChick ? chickDownMat : ploverWingMat);
        wing.position.set(side * 0.024, 0.008, -0.014);
        wing.rotation.set(-0.20, side * 0.11, -side * 0.14);
        if (spot.isChick) {
          wing.scale.multiplyScalar(0.55);
        }
        wing.castShadow = true;
        wing.renderOrder = 3;
        foldedWings.add(wing);
      }
      bodyPivot.add(foldedWings);

      let leftFlyWingPivot!: THREE.Group;
      let rightFlyWingPivot!: THREE.Group;
      for (const side of [-1, 1] as const) {
        const wingPivot = new THREE.Group();
        wingPivot.position.set(side * 0.024, 0.015, 0.004);
        wingPivot.visible = false;

        const inner = new THREE.Mesh(innerWingGeo, ploverBrownMat);
        inner.position.set(side * 0.044, 0, -0.012);
        inner.rotation.y = side * 0.16;
        inner.castShadow = true;
        inner.renderOrder = 3;

        const mid = new THREE.Mesh(midWingGeo, ploverWingMat);
        mid.position.set(side * 0.104, 0.001, -0.028);
        mid.rotation.y = side * 0.34;
        mid.castShadow = true;
        mid.renderOrder = 3;

        const tip = new THREE.Mesh(tipConeGeo, ploverWingMat);
        tip.position.set(side * 0.150, 0.0015, -0.046);
        tip.rotation.set(0, side * 0.44, -side * Math.PI * 0.5);
        tip.renderOrder = 3;

        // Prominent broad white wingbar (Flügelbinde) across dorsal wing surface
        const wingBar = new THREE.Mesh(wingBarGeo, ploverWhiteMat);
        wingBar.position.set(side * 0.068, 0.0032, -0.024);
        wingBar.rotation.y = side * 0.25;
        wingBar.renderOrder = 3;

        // Crisp white underwing coverts visible during banking turns
        const underWing = new THREE.Mesh(underWingGeo, ploverWhiteMat);
        underWing.position.set(side * 0.060, -0.003, -0.015);
        underWing.rotation.y = side * 0.20;
        underWing.renderOrder = 3;

        wingPivot.add(inner, mid, tip, wingBar, underWing);
        bodyPivot.add(wingPivot);
        if (side > 0) leftFlyWingPivot = wingPivot;
        else rightFlyWingPivot = wingPivot;
      }

      const tail = new THREE.Mesh(tailGeo, ploverWingMat);
      tail.position.set(0, 0.004, -0.056);
      tail.rotation.x = 0.16;
      tail.renderOrder = 3;

      const collar = new THREE.Mesh(collarGeo, ploverWhiteMat);
      collar.position.set(0, 0.029, 0.024);
      collar.rotation.x = 0.24;
      collar.renderOrder = 3;

      const headPivot = new THREE.Group();
      headPivot.position.set(0, 0.044, 0.027);

      const head = new THREE.Mesh(headGeo, ploverWhiteMat);
      head.castShadow = true;
      head.renderOrder = 3;

      const cap = new THREE.Mesh(capGeo, spot.isChick ? chickDownMat : ploverBrownMat);
      cap.position.set(0, 0.003, -0.003);
      cap.rotation.x = -0.15;
      cap.renderOrder = 3;

      const forehead = new THREE.Mesh(foreheadGeo, ploverWhiteMat);
      forehead.position.set(0, 0.006, 0.021);
      forehead.renderOrder = 3;

      if (!spot.isChick) {
        const breastBand = new THREE.Mesh(breastBandGeo, ploverBlackMat);
        breastBand.position.set(0, 0.018, 0.022);
        breastBand.rotation.x = 0.36;
        breastBand.renderOrder = 3;
        bodyPivot.add(breastBand);

        const mask = new THREE.Mesh(maskGeo, ploverBlackMat);
        mask.position.set(0, 0.001, 0.008);
        mask.renderOrder = 3;
        headPivot.add(mask);
      }

      for (const side of [-1, 1] as const) {
        const eye = new THREE.Mesh(eyeGeo, ploverEyeMat);
        eye.position.set(side * 0.019, 0.003, 0.012);
        eye.renderOrder = 3;
        headPivot.add(eye);
      }

      const billBase = new THREE.Mesh(billBaseGeo, spot.isChick ? ploverBlackMat : ploverOrangeMat);
      billBase.position.set(0, -0.002, 0.029);
      billBase.renderOrder = 3;

      const billTip = new THREE.Mesh(billTipGeo, ploverBlackMat);
      billTip.position.set(0, -0.002, 0.037);
      billTip.renderOrder = 3;

      headPivot.add(head, cap, forehead, billBase, billTip);
      bodyPivot.add(chest, back, tail, collar, headPivot);
      birdGroup.add(bodyPivot);
      this.coastGroup.add(birdGroup);

      const flightPoints = Array.from({ length: 8 }, () => new THREE.Vector3(spot.u, birdY, birdZ));
      const flightCurve = new THREE.CatmullRomCurve3(flightPoints, false, 'centripetal', 0.5);
      const baseFSea = spot.fSea ?? 0.70;
      const rangeU = spot.walkRangeU ?? 2.2;
      const initialWait =
        spotIdx === 2
          ? 4.5 + Math.random() * 5.0
          : spotIdx === 1
            ? 13.0 + Math.random() * 10.0
            : 20.0 + Math.random() * 16.0;

      this.ploverBirds.push({
        spot,
        root: birdGroup,
        bodyPivot,
        headPivot,
        leftLegPivot,
        rightLegPivot,
        foldedWings,
        leftFlyWingPivot,
        rightFlyWingPivot,
        flightCurve,
        flightPoints,
        perchY: birdY,
        curU: spot.u,
        curFSea: baseFSea,
        targetU: spot.u + (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * (rangeU * 0.65)),
        targetFSea: baseFSea + (Math.random() * 2 - 1) * 0.025,
        walkSpeedMps: 0.34 + Math.random() * 0.24,
        walkPauseSec: Math.random() * 1.4,
        state: 'ground',
        stateTimeSec: 0,
        stateDurationSec: initialWait,
        lastVariant: PLOVER_FLIGHT_VARIANTS[spotIdx % PLOVER_FLIGHT_VARIANTS.length],
        flapHz: 7.1 + Math.random() * 0.8,
        glide1T: 0.32,
        glide2T: 0.72,
        landU: spot.u,
        landFSea: baseFSea,
        landRunDir: 1,
        yawCur: spot.yawRad,
        rollCur: 0,
        pitchCur: 0,
        stridePhase: spot.phase * 3.0,
      });
    }
  }

  private buildGeltingDachshund(): void {
    const piebaldBodyMat = new THREE.MeshStandardMaterial({
      map: createPiebaldDachshundTexture(),
      roughness: 0.78,
    });
    const blackCoatMat = new THREE.MeshStandardMaterial({
      color: 0x303033,
      roughness: 0.64,
    });
    const whiteCoatMat = new THREE.MeshStandardMaterial({
      color: 0xf3f1ea,
      roughness: 0.80,
    });
    const tanCoatMat = new THREE.MeshStandardMaterial({
      color: 0xc68544,
      roughness: 0.78,
    });
    const noseEyeMat = new THREE.MeshStandardMaterial({
      color: 0x0c0d10,
      roughness: 0.16,
      metalness: 0.14,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0xc8322c,
      roughness: 0.55,
    });
    this.solidMaterials.push(
      piebaldBodyMat,
      blackCoatMat,
      whiteCoatMat,
      tanCoatMat,
      noseEyeMat,
      collarMat
    );

    const root = new THREE.Group();
    root.scale.setScalar(0.97);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.134, 0);

    // Elliptical sections along the spine: rounded rump, tucked waist and deep breastbone.
    const profile = (sections: [z: number, width: number, height: number, lift: number][]) => {
      const geo = new THREE.LatheGeometry(sections.map(([z, w]) => new THREE.Vector2(w, z)), 24);
      geo.rotateX(Math.PI / 2);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const [, width, height, lift] = sections[i % sections.length];
        pos.setY(i, pos.getY(i) * height / width + lift);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const torso = new THREE.Mesh(profile([
      [-0.202, 0.001, 0.001, 0.009], [-0.192, 0.036, 0.041, 0.007],
      [-0.168, 0.055, 0.059, 0.004], [-0.13, 0.058, 0.062, 0],
      [-0.083, 0.05, 0.054, 0.006], [-0.04, 0.049, 0.055, 0.004],
      [0.026, 0.058, 0.065, -0.003], [0.09, 0.065, 0.075, -0.009],
      [0.135, 0.063, 0.079, -0.005], [0.174, 0.052, 0.067, 0.006],
      [0.197, 0.038, 0.044, 0.011], [0.209, 0.001, 0.001, 0.015],
    ]), piebaldBodyMat);

    // Trim white Vorbrust chest keel
    const chestKeel = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), whiteCoatMat);
    chestKeel.scale.set(0.84, 0.92, 1.08);
    chestKeel.position.set(0, -0.006, 0.155);

    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, 0.016, 0.14);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.058, 0.112, 18), whiteCoatMat);
    neck.position.set(0, 0.04, 0.035);
    neck.rotation.x = 0.73;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.051, 0.018, 20), collarMat);
    collar.position.set(0, 0.049, 0.044);
    collar.rotation.x = neck.rotation.x;
    neckPivot.add(neck, collar);
    bodyPivot.add(torso, chestKeel, neckPivot);

    const thighGeo = new THREE.SphereGeometry(1, 12, 9);
    const shinGeo = new THREE.CylinderGeometry(0.018, 0.013, 0.068, 10);
    const pawGeo = new THREE.SphereGeometry(0.019, 12, 8);
    pawGeo.scale(0.95, 0.68, 1.42);
    const makeLeg = (px: number, pz: number, blackLegPatch: boolean) => {
      const front = pz > 0;
      const lp = new THREE.Group();
      lp.position.set(px, 0.117, pz);
      const thigh = new THREE.Mesh(thighGeo, blackLegPatch ? blackCoatMat : whiteCoatMat);
      thigh.scale.set(0.026, 0.056, front ? 0.029 : 0.043);
      thigh.position.y = -0.018;
      const knee = new THREE.Group();
      knee.position.y = -0.062;
      const shin = new THREE.Mesh(shinGeo, whiteCoatMat);
      shin.position.y = -0.031;
      const paw = new THREE.Mesh(pawGeo, whiteCoatMat);
      knee.add(shin);
      lp.add(thigh, knee);
      root.add(lp, paw);
      return (phase: number, activity: number) => {
        const forward = 0.05 * activity * Math.cos(phase);
        const lift = 0.026 * activity * Math.max(0, -Math.sin(phase));
        const down = 0.104 - lift;
        const bend = Math.acos(Math.min(1, Math.hypot(down, forward) / 0.124)) * (front ? 1 : -1);
        lp.rotation.x = -Math.atan2(forward, down) + bend;
        knee.rotation.x = -2 * bend;
        paw.position.set(px, 0.013 + lift, pz + forward + 0.009);
        paw.rotation.x = lift * 7;
      };
    };
    const legs = [
      makeLeg(0.038, 0.13, true), makeLeg(-0.038, 0.13, false),
      makeLeg(0.038, -0.14, false), makeLeg(-0.038, -0.14, true),
    ];

    const face = new THREE.Group();
    face.add(new THREE.Mesh(profile([
      [-0.058, 0.001, 0.001, 0], [-0.048, 0.034, 0.038, 0.006],
      [-0.021, 0.05, 0.052, 0.007], [0.009, 0.049, 0.051, 0.004],
      [0.033, 0.042, 0.04, -0.003], [0.053, 0.033, 0.028, -0.012],
      [0.092, 0.025, 0.023, -0.016], [0.119, 0.021, 0.019, -0.015],
      [0.127, 0.001, 0.001, -0.015],
    ]), blackCoatMat));
    const round = new THREE.SphereGeometry(1, 14, 10);
    const feature = (mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, depth: number) => {
      const mesh = new THREE.Mesh(round, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, depth);
      face.add(mesh);
      return mesh;
    };
    feature(whiteCoatMat, 0, -0.036, 0.065, 0.023, 0.012, 0.05);
    feature(noseEyeMat, 0, -0.007, 0.125, 0.019, 0.013, 0.013);
    for (const side of [-1, 1] as const) {
      feature(tanCoatMat, side * 0.024, 0.027, 0.033, 0.011, 0.005, 0.009).rotation.z = -side * 0.36;
      feature(tanCoatMat, side * 0.025, -0.024, 0.056, 0.01, 0.011, 0.05).rotation.y = -side * 0.22;
      feature(blackCoatMat, side * 0.02, -0.033, 0.078, 0.004, 0.002, 0.038).rotation.y = -side * 0.18;
      feature(noseEyeMat, side * 0.033, 0.01, 0.039, 0.008, 0.0085, 0.009);
      feature(whiteCoatMat, side * 0.036, 0.013, 0.0465, 0.0016, 0.0016, 0.0016);
    }
    const headPivot = mergeStaticMeshesByMaterial(face);
    headPivot.position.set(0, 0.084, 0.075);
    neckPivot.add(headPivot);

    const earGeo = profile([
      [-0.01, 0.004, 0.01, 0], [0.006, 0.014, 0.03, 0],
      [0.043, 0.013, 0.038, 0.009], [0.083, 0.009, 0.032, 0.016],
      [0.104, 0.006, 0.018, 0.013], [0.11, 0.001, 0.001, 0.01],
    ]).rotateX(Math.PI / 2);
    const earTipGeo = new THREE.SphereGeometry(0.014, 6, 6);
    earTipGeo.scale(0.48, 0.85, 0.88);
    const makeEar = (side: -1 | 1, whiteTip: boolean): THREE.Group => {
      const ep = new THREE.Group();
      ep.position.set(side * 0.045, 0.020, 0.004);
      const lobe = new THREE.Mesh(earGeo, blackCoatMat);
      lobe.rotation.y = -side * 0.2;
      ep.add(lobe);
      if (whiteTip) {
        const tip = new THREE.Mesh(earTipGeo, whiteCoatMat);
        tip.position.set(-0.002, -0.102, 0.012);
        ep.add(tip);
      }
      headPivot.add(ep);
      return ep;
    };
    const leftEarPivot = makeEar(1, true);
    const rightEarPivot = makeEar(-1, false);

    // Slender tapered wagging tail with white Piebald flag tip
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.032, -0.182);
    const tailBase = new THREE.Mesh(profile([
      [0, 0.016, 0.016, 0], [0.04, 0.013, 0.013, 0.008],
      [0.09, 0.01, 0.01, 0.008], [0.135, 0.007, 0.007, -0.008],
    ]).rotateX(-Math.PI / 2), blackCoatMat);
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.0075, 0.06, 10), whiteCoatMat);
    tailTip.position.set(0, 0.158, 0.022);
    tailTip.rotation.x = 0.52;
    tailPivot.add(tailBase, tailTip);

    bodyPivot.add(tailPivot);
    root.add(bodyPivot);
    root.traverse(part => {
      if (part instanceof THREE.Mesh) {
        part.castShadow = part.receiveShadow = true;
        part.renderOrder = 3;
      }
    });
    // The coast's shadow map cannot resolve centimetre-sized paws, especially in XR.
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.94),
      new THREE.MeshBasicMaterial({
        color: 0x140e09, map: createSoftGlowTexture(), transparent: true, opacity: 0.55, depthWrite: false,
      })
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.002;
    root.add(contact);

    const startU = GELTING_DACHSHUND_ZONE.homeU;
    const startZ = GELTING_DACHSHUND_ZONE.homeZ;
    const targetU = 47;
    const targetZ = -0.9;
    const startYaw = Math.atan2(targetU - startU, targetZ - startZ);
    root.position.set(startU, dikeElevationMeters(startZ) - 0.012, startZ);
    root.rotation.set(0, startYaw, 0);
    this.coastGroup.add(root);

    this.dachshund = {
      root,
      bodyPivot,
      neckPivot,
      headPivot,
      leftEarPivot,
      rightEarPivot,
      tailPivot,
      legs,
      curU: startU,
      curZ: startZ,
      targetU,
      targetZ,
      speedMps: 3.4,
      yawCur: startYaw,
      state: 'running',
      pauseSec: 0,
      stridePhase: 0,
      tailPhase: 0,
      legsSinceVisit: 0,
      companionSlot: 'ahead',
      companionSlotTimerSec: 4.5,
      companionLateralSign: 1,
      idleLeaveSec: 3.0,
      companionMoving: false,
      gait: 0,
    };
  }

  private buildBalticPorpoises(): void {
    // Authentic small Baltic Phocoena phocoena (~1.48 m adult): dark slate-grey back + low broad triangular dorsal fin
    const dorsalMat = new THREE.MeshStandardMaterial({
      color: 0x222932,
      roughness: 0.24,
      metalness: 0.08,
    });
    const flankMat = new THREE.MeshStandardMaterial({
      color: 0x485460,
      roughness: 0.34,
      metalness: 0.05,
    });
    this.solidMaterials.push(dorsalMat, flankMat);

    // Capsule oriented along +Z (blunt rounded porpoise melon — no dolphin beak)
    const backGeo = new THREE.CapsuleGeometry(0.155, 0.78, 8, 14);
    backGeo.rotateX(Math.PI / 2);
    const flankGeo = new THREE.CapsuleGeometry(0.145, 0.68, 6, 12);
    flankGeo.rotateX(Math.PI / 2);

    // Signature low, broad-based triangular dorsal fin (~14.5 cm tall, centered along X, +X -> +Z forward)
    const finShape = new THREE.Shape();
    finShape.moveTo(-0.14, 0);
    finShape.lineTo(0.12, 0);
    finShape.quadraticCurveTo(0.02, 0.095, -0.055, 0.145);
    finShape.quadraticCurveTo(-0.08, 0.148, -0.10, 0.115);
    finShape.lineTo(-0.14, 0);
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 2,
    });
    finGeo.translate(0, 0, -0.011);
    finGeo.rotateY(-Math.PI / 2);

    const flukeGeo = new THREE.BoxGeometry(0.28, 0.014, 0.11);
    const rippleGeo = new THREE.RingGeometry(0.18, 0.34, 24);
    rippleGeo.rotateX(-Math.PI / 2);

    const podLayouts: {
      timerSec: number;
      curU: number;
      curZ: number;
      members: { scale: number; offsetRight: number; offsetBack: number; delaySec: number }[];
    }[] = [
      {
        timerSec: 20,
        curU: 11,
        curZ: -42,
        members: [
          { scale: 1.0, offsetRight: 0, offsetBack: 0, delaySec: 0 },
          { scale: 0.88, offsetRight: 1.10, offsetBack: -1.35, delaySec: 0.36 },
        ],
      },
    ];

    this.porpoisePods = podLayouts.map((cfg) => {
      const members = cfg.members.map((mCfg) => {
        const root = new THREE.Group();
        root.visible = false;

        const bodyPivot = new THREE.Group();
        bodyPivot.scale.setScalar(mCfg.scale);

        const backMesh = new THREE.Mesh(backGeo, dorsalMat);
        backMesh.scale.set(0.88, 0.84, 1.12);
        backMesh.receiveShadow = true;
        backMesh.renderOrder = 2;

        const flankMesh = new THREE.Mesh(flankGeo, flankMat);
        flankMesh.position.set(0, -0.045, 0);
        flankMesh.scale.set(0.84, 0.72, 0.96);
        flankMesh.receiveShadow = true;
        flankMesh.renderOrder = 2;

        const finMesh = new THREE.Mesh(finGeo, dorsalMat);
        finMesh.position.set(0, 0.11, -0.05);
        finMesh.receiveShadow = true;
        finMesh.renderOrder = 2;

        const flukeMesh = new THREE.Mesh(flukeGeo, dorsalMat);
        flukeMesh.position.set(0, -0.02, -0.60);
        flukeMesh.renderOrder = 2;

        bodyPivot.add(backMesh, flankMesh, finMesh, flukeMesh);
        root.add(bodyPivot);
        this.coastGroup.add(root);

        const rippleMat = new THREE.MeshBasicMaterial({
          color: 0xeaf4fb,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const rippleMesh = new THREE.Mesh(rippleGeo, rippleMat);
        rippleMesh.visible = false;
        rippleMesh.renderOrder = 3;
        this.coastGroup.add(rippleMesh);

        return {
          root,
          bodyPivot,
          rippleMesh,
          rippleMat,
          scale: mCfg.scale,
          offsetRight: mCfg.offsetRight,
          offsetBack: mCfg.offsetBack,
          delaySec: mCfg.delaySec,
          rippleAgeSec: -1,
          rippleTriggered: false,
          active: false,
        };
      });

      return {
        members,
        state: 'submerged' as const,
        timerSec: cfg.timerSec,
        breathsLeft: 2,
        breathDurationSec: 1.65,
        gapBetweenBreathsSec: 3.1,
        inGap: false,
        curU: cfg.curU,
        curZ: cfg.curZ,
        headingRad: Math.PI * 0.48,
        speedMps: 1.85,
        activeCount: 2,
        hasSurfacedOnce: false,
      };
    });
  }

  private buildBalticTerns(): void {
    // Authentic Sterna hirundo/paradisaea (~36 cm body + forked swallow tail, ~82 cm slender wingspan)
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.78 });
    const mantleMat = new THREE.MeshStandardMaterial({ color: 0xc6ced8, roughness: 0.76 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.68 });
    const billMat = new THREE.MeshStandardMaterial({ color: 0xd62d22, roughness: 0.42 });
    this.solidMaterials.push(whiteMat, mantleMat, capMat, billMat);

    const torsoGeo = new THREE.SphereGeometry(0.042, 10, 8);
    const mantleGeo = new THREE.SphereGeometry(0.041, 10, 8);
    const headGeo = new THREE.SphereGeometry(0.030, 10, 8);
    const capGeo = new THREE.SphereGeometry(0.0315, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const billGeo = new THREE.ConeGeometry(0.007, 0.068, 6);
    billGeo.rotateX(Math.PI / 2);
    const billTipGeo = new THREE.ConeGeometry(0.003, 0.016, 5);
    billTipGeo.rotateX(Math.PI / 2);

    const tailBridgeGeo = new THREE.BoxGeometry(0.034, 0.004, 0.065);
    const tailStreamerGeo = new THREE.BoxGeometry(0.014, 0.004, 0.165);
    const innerWingGeo = new THREE.BoxGeometry(0.185, 0.006, 0.072);
    const outerWingGeo = new THREE.BoxGeometry(0.150, 0.005, 0.046);
    const wingTipGeo = new THREE.BoxGeometry(0.075, 0.004, 0.022);

    const splashRingGeo = new THREE.RingGeometry(0.10, 0.25, 24);
    splashRingGeo.rotateX(-Math.PI / 2);
    const plumeConeGeo = new THREE.ConeGeometry(0.055, 0.58, 6);
    plumeConeGeo.translate(0, 0.29, 0);

    const initialStarts: {
      curU: number;
      curY: number;
      curZ: number;
      targetU: number;
      targetY: number;
      targetZ: number;
      cruiseSec: number;
    }[] = [
      { curU: 10, curY: 1.4, curZ: -26, targetU: 20, targetY: 1.5, targetZ: -27, cruiseSec: 4.0 },
    ];

    this.balticTerns = initialStarts.map((cfg) => {
      const root = new THREE.Group();
      const bodyPivot = new THREE.Group();

      const torso = new THREE.Mesh(torsoGeo, whiteMat);
      torso.scale.set(0.88, 0.82, 2.65);
      torso.renderOrder = 3;

      const mantle = new THREE.Mesh(mantleGeo, mantleMat);
      mantle.scale.set(0.86, 0.50, 2.15);
      mantle.position.set(0, 0.014, -0.005);
      mantle.renderOrder = 3;
      bodyPivot.add(torso, mantle);

      // Head with signature black cap + pointed red bill
      const headPivot = new THREE.Group();
      headPivot.position.set(0, 0.016, 0.112);
      const headMesh = new THREE.Mesh(headGeo, whiteMat);
      headMesh.renderOrder = 3;
      const capMesh = new THREE.Mesh(capGeo, capMat);
      capMesh.position.set(0, 0.003, -0.004);
      capMesh.renderOrder = 3;
      const billMesh = new THREE.Mesh(billGeo, billMat);
      billMesh.position.set(0, -0.004, 0.056);
      billMesh.renderOrder = 3;
      const billTipMesh = new THREE.Mesh(billTipGeo, capMat);
      billTipMesh.position.set(0, -0.004, 0.088);
      billTipMesh.renderOrder = 3;
      headPivot.add(headMesh, capMesh, billMesh, billTipMesh);
      bodyPivot.add(headPivot);

      // Deeply forked swallow tail (Gabelschwanz)
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.004, -0.102);
      const tailBridge = new THREE.Mesh(tailBridgeGeo, whiteMat);
      tailBridge.position.set(0, 0, -0.028);
      tailBridge.renderOrder = 3;
      const tailLeft = new THREE.Mesh(tailStreamerGeo, whiteMat);
      tailLeft.position.set(0.022, 0, -0.078);
      tailLeft.rotation.y = -0.19;
      tailLeft.renderOrder = 3;
      const tailRight = new THREE.Mesh(tailStreamerGeo, whiteMat);
      tailRight.position.set(-0.022, 0, -0.078);
      tailRight.rotation.y = 0.19;
      tailRight.renderOrder = 3;
      tailPivot.add(tailBridge, tailLeft, tailRight);
      bodyPivot.add(tailPivot);

      // Left articulated slender wing (+X)
      const leftWingPivot = new THREE.Group();
      leftWingPivot.position.set(0.032, 0.012, 0.024);
      const leftInner = new THREE.Mesh(innerWingGeo, mantleMat);
      leftInner.position.set(0.092, 0, 0.006);
      leftInner.rotation.y = 0.10;
      leftInner.renderOrder = 3;
      const leftOuterWing = new THREE.Group();
      leftOuterWing.position.set(0.180, 0, 0.012);
      const leftPrimary = new THREE.Mesh(outerWingGeo, mantleMat);
      leftPrimary.position.set(0.068, 0, -0.030);
      leftPrimary.rotation.y = 0.42;
      leftPrimary.renderOrder = 3;
      const leftTip = new THREE.Mesh(wingTipGeo, capMat);
      leftTip.position.set(0.156, 0, -0.074);
      leftTip.rotation.y = 0.48;
      leftTip.renderOrder = 3;
      leftOuterWing.add(leftPrimary, leftTip);
      leftWingPivot.add(leftInner, leftOuterWing);

      // Right articulated slender wing (-X)
      const rightWingPivot = new THREE.Group();
      rightWingPivot.position.set(-0.032, 0.012, 0.024);
      const rightInner = new THREE.Mesh(innerWingGeo, mantleMat);
      rightInner.position.set(-0.092, 0, 0.006);
      rightInner.rotation.y = -0.10;
      rightInner.renderOrder = 3;
      const rightOuterWing = new THREE.Group();
      rightOuterWing.position.set(-0.180, 0, 0.012);
      const rightPrimary = new THREE.Mesh(outerWingGeo, mantleMat);
      rightPrimary.position.set(-0.068, 0, -0.030);
      rightPrimary.rotation.y = -0.42;
      rightPrimary.renderOrder = 3;
      const rightTip = new THREE.Mesh(wingTipGeo, capMat);
      rightTip.position.set(-0.156, 0, -0.074);
      rightTip.rotation.y = -0.48;
      rightTip.renderOrder = 3;
      rightOuterWing.add(rightPrimary, rightTip);
      rightWingPivot.add(rightInner, rightOuterWing);

      bodyPivot.add(leftWingPivot, rightWingPivot);
      root.add(bodyPivot);

      const yaw = Math.atan2(cfg.targetU - cfg.curU, cfg.targetZ - cfg.curZ);
      root.position.set(cfg.curU, cfg.curY, cfg.curZ);
      root.rotation.set(0, yaw, 0, 'YXZ');
      this.coastGroup.add(root);

      // Reusable water impact splash rig (expanding white ring + vertical spray crown)
      const splashGroup = new THREE.Group();
      splashGroup.visible = false;

      const splashRingMat = new THREE.MeshBasicMaterial({
        color: 0xf2f8ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const splashRing = new THREE.Mesh(splashRingGeo, splashRingMat);
      splashRing.renderOrder = 3;

      const splashPlumeMat = new THREE.MeshBasicMaterial({
        color: 0xf6fbff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const splashPlume = new THREE.Group();
      for (let j = 0; j < 5; j++) {
        const ang = (j / 5) * Math.PI * 2;
        const jet = new THREE.Mesh(plumeConeGeo, splashPlumeMat);
        jet.rotation.order = 'YXZ';
        jet.rotation.y = ang;
        jet.rotation.x = 0.16 + (j % 2) * 0.12;
        jet.renderOrder = 3;
        splashPlume.add(jet);
      }

      splashGroup.add(splashRing, splashPlume);
      this.coastGroup.add(splashGroup);

      return {
        root,
        bodyPivot,
        headPivot,
        leftWingPivot,
        rightWingPivot,
        leftOuterWing,
        rightOuterWing,
        tailPivot,
        splashGroup,
        splashRing,
        splashRingMat,
        splashPlume,
        splashPlumeMat,
        splashAgeSec: -1,
        state: 'cruising' as const,
        curU: cfg.curU,
        curY: cfg.curY,
        curZ: cfg.curZ,
        targetU: cfg.targetU,
        targetY: cfg.targetY,
        targetZ: cfg.targetZ,
        yawCur: yaw,
        bankCur: 0,
        pitchCur: 0,
        speedMps: 7.4 + Math.random() * 1.2,
        diveVy: 0,
        flapPhase: Math.random() * Math.PI * 2,
        stateTimerSec: cfg.cruiseSec,
        stateDurationSec: cfg.cruiseSec,
        willDiveAfterHover: true,
        firstDivePending: true,
      };
    });
  }

  private buildFalshoftLighthouse(): void {
    const lh = createApproachFalshoftLighthouseGroup(this.solidMaterials);
    lh.position.set(FALSHOFT_COAST_LOCAL.u, FALSHOFT_BASE_Y_M, FALSHOFT_COAST_LOCAL.z);
    this.coastGroup.add(lh);
  }

  private buildOstseesonneEntrance(): void {
    const cladding = createWeatheredTimberTexture();
    cladding.repeat.set(0.44, 0.28);
    cladding.anisotropy = 4;
    const timberMat = new THREE.MeshStandardMaterial({
      map: cladding,
      bumpMap: cladding,
      bumpScale: 0.014,
      color: 0xffedcf,
      roughness: 0.92,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x333840,
      roughness: 0.82,
      metalness: 0.14,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const whiteFrameMat = new THREE.MeshStandardMaterial({
      color: 0xf1f4f8,
      roughness: 0.52,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const galvSteelMat = new THREE.MeshStandardMaterial({
      color: 0x9aa4af,
      roughness: 0.42,
      metalness: 0.72,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const darkGlassMat = createWindowGlass();
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x868a8e,
      roughness: 0.95,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      map: createBarrierStripeTexture(12),
      roughness: 0.55,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const stepStripeMat = new THREE.MeshStandardMaterial({
      map: createBarrierStripeTexture(6),
      roughness: 0.65,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const signFrontMat = new THREE.MeshStandardMaterial({
      map: createOstseesonneSignTexture(),
      roughness: 0.48,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const lageplanMat = new THREE.MeshStandardMaterial({
      map: createLageplanBoardTexture(),
      roughness: 0.55,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const flagMoin0Mat = new THREE.MeshStandardMaterial({
      map: createMoinFlagTexture(0),
      roughness: 0.75,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const flagMoin1Mat = new THREE.MeshStandardMaterial({
      map: createMoinFlagTexture(1),
      roughness: 0.75,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const barrierRedMat = new THREE.MeshStandardMaterial({
      color: 0xc92b24,
      roughness: 0.52,
      metalness: 0.15,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const speed10Mat = new THREE.MeshStandardMaterial({
      map: createSpeedLimit10Texture(),
      roughness: 0.45,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const cautionSignMat = new THREE.MeshStandardMaterial({
      map: createBarrierCautionSignTexture(),
      roughness: 0.5,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const skyBlueMat = new THREE.MeshStandardMaterial({
      color: 0x1e86d6,
      roughness: 0.55,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const flowerBoxMat = new THREE.MeshStandardMaterial({
      color: 0x7c452d,
      roughness: 0.88,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const flowerRedMat = new THREE.MeshStandardMaterial({
      color: 0xd43535,
      roughness: 0.85,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x72706b,
      roughness: 0.96,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    const shFlagMat = new THREE.MeshStandardMaterial({
      map: createShFlagTexture(),
      roughness: 0.78,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      opacity: 1,
    });
    this.solidMaterials.push(
      timberMat,
      roofMat,
      whiteFrameMat,
      galvSteelMat,
      darkGlassMat,
      concreteMat,
      stripeMat,
      stepStripeMat,
      signFrontMat,
      lageplanMat,
      flagMoin0Mat,
      flagMoin1Mat,
      barrierRedMat,
      speed10Mat,
      cautionSignMat,
      skyBlueMat,
      flowerBoxMat,
      flowerRedMat,
      stoneMat,
      shFlagMat
    );

    // Build tapered monopitch volume along X extruded along Z
    const makeMonopitchGeo = (w: number, hLeft: number, hRight: number, d: number): THREE.ExtrudeGeometry => {
      const s = new THREE.Shape();
      s.moveTo(-w * 0.5, 0);
      s.lineTo(w * 0.5, 0);
      s.lineTo(w * 0.5, hRight);
      s.lineTo(-w * 0.5, hLeft);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
      geo.translate(0, 0, -d * 0.5);
      return geo;
    };

    // Reception Pavilion centered at OSTSEESONNE_RECEPTION_LOCAL (+X wing wall strictly parallel to Ostsee & Deichweg)
    const rec = new THREE.Group();
    rec.position.set(OSTSEESONNE_RECEPTION_LOCAL.u, 0.105, OSTSEESONNE_RECEPTION_LOCAL.z);
    rec.rotation.y = Math.PI / 2;

    const mainW = 11.2;
    const mainD = 6.8;
    const mainHLeft = 3.55; // inland side (-X) near Schranke
    const mainHRight = 2.65; // seaward side (+X)
    const mainBody = new THREE.Mesh(makeMonopitchGeo(mainW, mainHLeft, mainHRight, mainD), timberMat);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    mainBody.renderOrder = 2;
    rec.add(mainBody);

    const slopeAngle = Math.atan2(mainHLeft - mainHRight, mainW);
    const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.85, 0.14, mainD + 1.05), roofMat);
    mainRoof.castShadow = true;
    mainRoof.receiveShadow = true;
    mainRoof.position.set(0, (mainHLeft + mainHRight) * 0.5 + 0.06, -0.05);
    mainRoof.rotation.z = -slopeAngle;
    mainRoof.renderOrder = 2;
    addPavilionTrim(mainBody, mainRoof, galvSteelMat);
    rec.add(mainRoof);

    // Seaward attached wing on +X with recessed rain gutter
    const wingW = 3.9;
    const wingD = 5.6;
    const wingHLeft = 2.75;
    const wingHRight = 2.45;
    const wingBody = new THREE.Mesh(makeMonopitchGeo(wingW, wingHLeft, wingHRight, wingD), timberMat);
    wingBody.castShadow = true;
    wingBody.receiveShadow = true;
    wingBody.position.set(mainW * 0.5 + wingW * 0.5 + 0.22, 0, 0.15);
    wingBody.renderOrder = 2;
    const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(wingW + 0.55, 0.12, wingD + 0.85), roofMat);
    wingRoof.castShadow = true;
    wingRoof.position.set(
      mainW * 0.5 + wingW * 0.5 + 0.22,
      (wingHLeft + wingHRight) * 0.5 + 0.05,
      0.1
    );
    wingRoof.rotation.z = -Math.atan2(wingHLeft - wingHRight, wingW);
    wingRoof.renderOrder = 2;
    addPavilionTrim(wingBody, wingRoof, galvSteelMat);
    rec.add(wingBody, wingRoof);

    const reveal = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.64, wingD - 0.12), roofMat);
    reveal.position.set(mainW * 0.5 + 0.11, 1.32, 0.15);
    rec.add(reveal);
    for (const roof of [mainRoof, wingRoof]) {
      const { width, depth } = roof.geometry.parameters;
      const x = roof.position.x + width / 2;
      const y = roof.position.y + width / 2 * Math.sin(roof.rotation.z) - 0.08;
      const z = roof.position.z - depth / 2 + 0.74;
      const downpipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, y, 10), galvSteelMat);
      downpipe.position.set(x - 0.18, y / 2, z);
      const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10), galvSteelMat);
      elbow.rotation.z = Math.PI / 2;
      elbow.position.set(x - 0.08, y, z);
      rec.add(downpipe, elbow);
    }

    const frontZ = -mainD * 0.5;
    const addFramedOpening = (
      cx: number,
      cy: number,
      cz: number,
      w: number,
      h: number,
      rotY: number,
      hasLowerPanel: boolean
    ): void => {
      const grp = new THREE.Group();
      grp.position.set(cx, cy, cz);
      grp.rotation.y = rotY;
      const panes = w > 3 ? 3 : w > 1.4 ? 2 : 1;
      const panel = hasLowerPanel ? h * 0.26 : 0;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.075), whiteFrameMat);
      grp.add(frame);
      const paneW = (w - 0.10) / panes;
      const paneH = h - panel - 0.16;
      for (let i = 0; i < panes; i++) {
        const x = (i - (panes - 1) / 2) * paneW;
        const gasket = new THREE.Mesh(new THREE.BoxGeometry(paneW - 0.046, paneH + 0.03, 0.035), roofMat);
        gasket.position.set(x, panel / 2, 0.05);
        const pane = new THREE.PlaneGeometry(paneW - 0.08, paneH);
        const glass = new THREE.Mesh(pane, darkGlassMat);
        glass.position.set(x, panel / 2, 0.069);
        const glow = new THREE.Mesh(pane, this.windowMat);
        glow.position.set(x, panel / 2, 0.073);
        grp.add(gasket, glass, glow);
      }
      for (let i = 0; i <= panes; i++) {
        const stile = new THREE.Mesh(new THREE.BoxGeometry(0.052, h, 0.068), whiteFrameMat);
        stile.position.set((i - panes / 2) * paneW, 0, 0.065);
        grp.add(stile);
      }
      for (const sign of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.065, 0.085), whiteFrameMat);
        rail.position.set(0, sign * (h / 2 - 0.0325), 0.065);
        grp.add(rail);
      }
      if (hasLowerPanel) {
        const kick = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 0.14, 0.03), galvSteelMat);
        kick.position.set(0, -h / 2 + 0.14, 0.06);
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8), galvSteelMat);
        handle.position.set(panes === 1 ? -w / 2 + 0.14 : -0.09, -0.04, 0.15);
        for (const dy of [-0.13, 0.13]) {
          const mount = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.09), galvSteelMat);
          mount.position.set(handle.position.x, handle.position.y + dy, 0.11);
          grp.add(mount);
        }
        grp.add(kick, handle);
      }
      rec.add(grp);
    };

    // Main double entrance door on -Z (left/inland half of front facade, rotY = PI so normal faces -Z)
    addFramedOpening(-3.3, 1.24, frontZ - 0.03, 2.25, 2.16, Math.PI, true);
    // Entry step with red-white striped curb edge
    const stepBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.72), concreteMat);
    stepBase.castShadow = true;
    stepBase.receiveShadow = true;
    stepBase.position.set(-3.3, 0.07, frontZ - 0.36);
    stepBase.renderOrder = 2;
    const stepCurb = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.06), stepStripeMat);
    stepCurb.position.set(-3.3, 0.07, frontZ - 0.72);
    stepCurb.renderOrder = 2;
    rec.add(stepBase, stepCurb);

    // Iconic "Ostseesonne CAMPING · klein - fein - fröhlich" front signboard above entrance door
    const frontSign = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.78, 0.08), signFrontMat);
    frontSign.castShadow = true;
    frontSign.position.set(-3.3, 2.76, frontZ - 0.06);
    frontSign.renderOrder = 2;
    rec.add(frontSign);

    // 3-pane wide reception window + sill + flower boxes + warm glow
    addFramedOpening(0.3, 1.56, frontZ - 0.03, 3.15, 1.18, Math.PI, false);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.08, 0.26), whiteFrameMat);
    sill.position.set(0.3, 0.94, frontZ - 0.12);
    sill.renderOrder = 2;
    rec.add(sill);
    const leaves = new THREE.MeshStandardMaterial({ color: 0x425b27, roughness: 0.86 });
    this.solidMaterials.push(leaves);
    const bloomRnd = makeRandom(9408);
    const leafGeo = new THREE.IcosahedronGeometry(0.1, 0);
    const bloomGeo = new THREE.IcosahedronGeometry(0.043, 0);
    for (const fx of [-0.65, 1.25]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.22), flowerBoxMat);
      box.position.set(fx, 1.05, frontZ - 0.16);
      box.renderOrder = 2;
      rec.add(box);
      for (let i = 0; i < 16; i++) {
        const leaf = new THREE.Mesh(leafGeo, leaves);
        leaf.position.set(fx + bloomRnd() * 0.6 - 0.3, 1.12 + bloomRnd() * 0.10, frontZ - 0.09 - bloomRnd() * 0.17);
        leaf.scale.set(1.1, 0.78, 0.93);
        const bloom = new THREE.Mesh(bloomGeo, flowerRedMat);
        bloom.position.copy(leaf.position);
        bloom.position.y += 0.075;
        bloom.position.z -= 0.035;
        rec.add(leaf, bloom);
      }
    }

    // Seaward wing door on -Z (Wing Z = 0.15, front wall at z = 0.15 - 2.8 = -2.65)
    addFramedOpening(mainW * 0.5 + wingW * 0.5 + 0.22, 1.15, -wingD * 0.5 + 0.12, 1.85, 2.08, Math.PI, true);

    // Wall-mounted Lageplan map board + white mailbox + blue trash bin
    const mapBoard = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.32, 0.06), lageplanMat);
    mapBoard.position.set(4.15, 1.58, frontZ - 0.05);
    mapBoard.renderOrder = 2;
    const mailBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.16), whiteFrameMat);
    mailBox.position.set(-1.68, 1.52, frontZ - 0.08);
    mailBox.renderOrder = 2;
    const trashBin = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.19, 0.68, 10), skyBlueMat);
    trashBin.castShadow = true;
    trashBin.position.set(-1.72, 0.34, frontZ - 0.32);
    trashBin.renderOrder = 2;
    rec.add(mapBoard, mailBox, trashBin);

    // Two sky-blue folding beach chairs below front window
    for (const [cx, yaw] of [
      [-0.35, 0.08],
      [0.85, -0.1],
    ] as const) {
      const chair = new THREE.Group();
      chair.position.set(cx, 0, frontZ - 0.48);
      chair.rotation.y = yaw;
      for (const side of [-1, 1]) {
        for (const tilt of [-0.78, 0.78]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.55, 6), galvSteelMat);
          leg.position.set(0.24 * side, 0.20, 0);
          leg.rotation.x = tilt;
          chair.add(leg);
        }
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.44), skyBlueMat);
      seat.position.set(0, 0.36, -0.05);
      seat.rotation.x = 0.22;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.52, 0.05), skyBlueMat);
      back.position.set(0, 0.62, 0.18);
      back.rotation.x = 0.18;
      chair.add(seat, back);
      rec.add(chair);
    }

    // Two colorful "MOIN" beach flags flanking the reception window
    for (const [fx, mat] of [
      [2.85, flagMoin0Mat],
      [2.18, flagMoin1Mat],
    ] as const) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.9, 6), galvSteelMat);
      pole.position.set(fx, 0.95, frontZ - 0.28);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.12, 8, 4), mat);
      const cloth = banner.geometry.getAttribute('position');
      for (let i = 0; i < cloth.count; i++) {
        const t = (cloth.getX(i) + 0.21) / 0.42;
        cloth.setZ(i, 0.042 * t * Math.sin(t * 6 + cloth.getY(i)));
      }
      banner.geometry.computeVertexNormals();
      banner.position.set(fx - 0.21, 1.28, frontZ - 0.32);
      banner.rotation.y = Math.PI - 0.19;
      rec.add(pole, banner);
    }

    // Round porthole window ("rundes Fenster") & simple wooden bench on the Ostsee-facing wing wall
    const seaWallX = mainW * 0.5 + wingW + 0.22;
    const seaWallZ = 0.15;
    const roundFrame = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.048, 10, 24),
      whiteFrameMat
    );
    roundFrame.rotation.y = Math.PI / 2;
    roundFrame.position.set(seaWallX + 0.02, 1.50, seaWallZ);
    roundFrame.renderOrder = 2;
    const roundGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.40, 0.40, 0.06, 24),
      darkGlassMat
    );
    roundGlass.rotation.z = Math.PI / 2;
    roundGlass.position.set(seaWallX + 0.01, 1.50, seaWallZ);
    roundGlass.renderOrder = 2;
    const roundGlow = new THREE.Mesh(new THREE.CircleGeometry(0.37, 24), this.windowMat);
    roundGlow.rotation.y = Math.PI / 2;
    roundGlow.position.set(seaWallX + 0.05, 1.50, seaWallZ);
    roundGlow.renderOrder = 3;
    rec.add(roundFrame, roundGlass, roundGlow);

    const benchWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8e6b48,
      roughness: 0.86,
    });
    this.solidMaterials.push(benchWoodMat);
    const benchGrp = new THREE.Group();
    benchGrp.position.set(seaWallX + 0.46, 0, seaWallZ);
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 1.52), benchWoodMat);
    benchSeat.position.set(0, 0.44, 0);
    benchSeat.castShadow = true;
    benchSeat.receiveShadow = true;
    benchSeat.renderOrder = 2;
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 1.52), benchWoodMat);
    benchBack.position.set(-0.17, 0.72, 0);
    benchBack.rotation.z = 0.12;
    benchBack.castShadow = true;
    benchBack.renderOrder = 2;
    benchGrp.add(benchSeat, benchBack);
    for (const bz of [-0.58, 0.58]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.07), benchWoodMat);
      leg.position.set(0, 0.22, bz);
      leg.castShadow = true;
      leg.renderOrder = 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.06), benchWoodMat);
      post.position.set(-0.16, 0.64, bz);
      post.castShadow = true;
      post.renderOrder = 2;
      benchGrp.add(leg, post);
    }
    rec.add(benchGrp);

    // Rear / dike-facing facade (+Z): Café & Restaurant "Op'n Diek" Biergarten terrace, Strandkörbe & royal-blue parasols
    const rearZ = mainD * 0.5;
    addFramedOpening(-0.7, 1.01, rearZ + 0.03, 1.12, 2.02, 0, true);
    addFramedOpening(-2.8, 1.56, rearZ + 0.03, 2.2, 1.15, 0, false);
    addFramedOpening(1.4, 1.56, rearZ + 0.03, 1.85, 1.15, 0, false);
    addFramedOpening(3.95, 1.56, rearZ + 0.03, 2.1, 1.15, 0, false);
    addFramedOpening(wingBody.position.x, 1.4, wingD / 2 + 0.18, 2.26, 1.12, 0, false);
    const hedge = this.buildOpnDiekTerrace(rec, rearZ, galvSteelMat, timberMat);
    // Bake the pavilion transform into the static facade, but keep the animated hedge instanced.
    const pavilion = mergeStaticMeshesByMaterial(rec);
    pavilion.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      part.castShadow = part.receiveShadow = part.material !== this.windowMat;
      part.renderOrder = part.material === this.windowMat ? 3 : 2;
    });
    hedge.applyMatrix4(rec.matrix);
    this.visitors = createGeltingVisitors(rec.position, rec.rotation.y, OPN_DIEK_PARASOLS, promenadeHeightM);
    this.coastGroup.add(pavilion, hedge, this.visitors.group);

    // Staggered galvanized bicycle barrier ("Fahrraddurchgangsblocker / Umlaufsperre") rotated 90° across the Deichweg by the Hütte
    const blockerPostGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.0, 6);
    const blockerRailGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.44, 6);
    blockerRailGeo.rotateX(Math.PI / 2);
    const blockerReflectGeo = new THREE.CylinderGeometry(0.033, 0.033, 0.18, 6);
    blockerReflectGeo.rotateX(Math.PI / 2);
    for (const [bu, bzCenter] of [
      [-33.3, 0.5],
      [-31.9, -0.46],
    ] as const) {
      const frame = new THREE.Group();
      frame.position.set(bu, 0.105, bzCenter);
      for (const zOff of [-0.66, 0.66]) {
        const post = new THREE.Mesh(blockerPostGeo, galvSteelMat);
        post.position.set(0, 0.5, zOff);
        post.castShadow = true;
        post.renderOrder = 2;
        frame.add(post);
      }
      const topRail = new THREE.Mesh(blockerRailGeo, galvSteelMat);
      topRail.position.set(0, 0.96, 0);
      topRail.castShadow = true;
      topRail.renderOrder = 2;
      const midRail = new THREE.Mesh(blockerRailGeo, galvSteelMat);
      midRail.position.set(0, 0.54, 0);
      midRail.renderOrder = 2;
      frame.add(topRail, midRail);
      for (const rOff of [-0.42, 0.42]) {
        const band = new THREE.Mesh(blockerReflectGeo, barrierRedMat);
        band.position.set(0, 0.96, rOff);
        band.renderOrder = 2;
        frame.add(band);
      }
      this.coastGroup.add(frame);
    }

    // Barrier Gate ("Schranke") across campground driveway on the inland flank of Reception
    const gate = new THREE.Group();
    gate.position.set(OSTSEESONNE_SCHRANKE_LOCAL.u, 0.105, OSTSEESONNE_SCHRANKE_LOCAL.z);
    gate.rotation.y = Math.PI / 2 - 0.14;

    const catchPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.12, 0.14), barrierRedMat);
    catchPost.castShadow = true;
    catchPost.position.set(-3.4, 0.56, 0);
    const pivotPost = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.18, 0.2), barrierRedMat);
    pivotPost.castShadow = true;
    pivotPost.position.set(3.4, 0.59, 0);
    const counterWeight = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.24, 0.24), barrierRedMat);
    counterWeight.position.set(3.85, 0.96, 0);
    const boomArm = new THREE.Mesh(new THREE.BoxGeometry(6.95, 0.11, 0.07), stripeMat);
    boomArm.castShadow = true;
    boomArm.position.set(0.05, 0.96, 0);
    const sign10Front = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 18), speed10Mat);
    sign10Front.rotation.x = Math.PI / 2;
    sign10Front.position.set(-0.45, 1.32, 0);
    gate.add(catchPost, pivotPost, counterWeight, boomArm, sign10Front);
    this.coastGroup.add(gate);

    // "Betreten des Platzes nur nach Anmeldung! ←" signpost with coastal boulders & shrubs
    const cautionGrp = new THREE.Group();
    cautionGrp.position.set(-40.8, 0.105, 22.0);
    cautionGrp.rotation.y = Math.PI - 0.25;
    const cPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.65, 0.11), this.fencePostMat);
    cPost.castShadow = true;
    cPost.position.y = 0.82;
    const cPlate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.7, 0.04), cautionSignMat);
    cPlate.castShadow = true;
    cPlate.position.set(0, 1.32, 0.06);
    cautionGrp.add(cPost, cPlate);
    for (const [bx, bz, br] of [
      [-0.45, 0.2, 0.26],
      [-0.1, 0.34, 0.21],
      [0.32, 0.25, 0.24],
      [0.55, -0.1, 0.19],
    ] as const) {
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(br, 0), stoneMat);
      stone.position.set(bx, br * 0.65, bz);
      stone.scale.set(1.2, 0.8, 1.0);
      cautionGrp.add(stone);
    }
    this.coastGroup.add(cautionGrp);

    // Tall white flagpole with animated Schleswig-Holstein tricolor flag
    const flagPoleGrp = new THREE.Group();
    flagPoleGrp.position.set(-30.5, 0.105, 19.2);
    const flagMast = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 7.8, 10), whiteFrameMat);
    flagMast.castShadow = true;
    flagMast.position.y = 3.9;
    const flagFinial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), galvSteelMat);
    flagFinial.position.y = 7.84;
    const flagGeo = new THREE.PlaneGeometry(1.7, 1.0, 6, 1);
    flagGeo.translate(0.85, 0, 0);
    this.shFlagMesh = new THREE.Mesh(flagGeo, shFlagMat);
    this.shFlagMesh.position.set(0.06, 7.15, 0);
    this.shFlagMesh.castShadow = true;
    flagPoleGrp.add(flagMast, flagFinial, this.shFlagMesh);
    this.coastGroup.add(flagPoleGrp);

    // Small playground climbing tower & red slide set slightly inland past the Op'n Diek hedge
    const playGrp = new THREE.Group();
    playGrp.position.set(-30.2, 0.105, 21.4);
    playGrp.rotation.y = 0.28;
    for (const [px, pz] of [
      [-0.55, -0.55],
      [0.55, -0.55],
      [-0.55, 0.55],
      [0.55, 0.55],
    ] as const) {
      const pLeg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 0.12), this.fencePostMat);
      pLeg.castShadow = true;
      pLeg.position.set(px, 1.18, pz);
      playGrp.add(pLeg);
    }
    const platform = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.3), this.fenceRailMat);
    platform.position.y = 1.45;
    const playRoof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.72, 4), skyBlueMat);
    playRoof.rotation.y = Math.PI / 4;
    playRoof.position.y = 2.7;
    const slideChute = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 2.3), barrierRedMat);
    slideChute.castShadow = true;
    slideChute.position.set(-1.35, 0.78, 0);
    slideChute.rotation.y = Math.PI / 2;
    slideChute.rotation.x = 0.58;
    playGrp.add(platform, playRoof, slideChute);
    this.coastGroup.add(playGrp);
  }

  private buildOpnDiekTerrace(
    rec: THREE.Group,
    rearZ: number,
    galvSteelMat: THREE.MeshStandardMaterial,
    timberMat: THREE.MeshStandardMaterial
  ): THREE.InstancedMesh {
    const paversMat = createTerracePavers();
    const tableWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8c633e,
      roughness: 0.80,
    });
    const parasolMat = new THREE.MeshStandardMaterial({
      color: 0x1b4f9c,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const valanceMat = new THREE.MeshStandardMaterial({
      map: createParasolValanceTexture(),
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const korbRattanMat = createWicker();
    const stripeBlueMat = new THREE.MeshStandardMaterial({
      map: createStrandkorbStripeTexture(false),
      roughness: 0.80,
      side: THREE.DoubleSide,
    });
    const stripeNavyMat = new THREE.MeshStandardMaterial({
      map: createStrandkorbStripeTexture(true),
      roughness: 0.80,
      side: THREE.DoubleSide,
    });
    const menuMat = new THREE.MeshStandardMaterial({
      map: createOpnDiekMenuTexture(),
      roughness: 0.62,
    });
    const hedgeMat = new THREE.MeshStandardMaterial({
      color: 0x557b37,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.90,
      flatShading: true,
    });
    this.solidMaterials.push(
      paversMat,
      tableWoodMat,
      parasolMat,
      valanceMat,
      korbRattanMat,
      stripeBlueMat,
      stripeNavyMat,
      menuMat,
      hedgeMat
    );

    const terrace = new THREE.Group();

    // 1. Unified Biergarten footprint directly on the cohesive Vorhof surface (+Z inside rec)
    const slabD = 8.2;
    const paving = new THREE.Mesh(new THREE.PlaneGeometry(10.8, slabD), paversMat);
    paving.rotation.x = -Math.PI / 2;
    paving.position.set(0.25, 0.012, rearZ + slabD / 2);
    const uv = paving.geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 7, uv.getY(i) * 5.25);
    terrace.add(paving);

    // Terrace door + Op'n Diek chalkboard plaque & sidewalk A-frame
    const wallPlaque = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.92, 0.05), menuMat);
    wallPlaque.position.set(-0.7, 2.55, rearZ + 0.04);
    wallPlaque.castShadow = true;
    wallPlaque.renderOrder = 2;
    const aFrame = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.94, 0.06), menuMat);
    aFrame.position.set(-2.3, 0.44, rearZ + 0.68);
    aFrame.rotation.x = -0.18;
    aFrame.castShadow = true;
    aFrame.renderOrder = 2;
    terrace.add(wallPlaque, aFrame);

    // 2. Four large square royal-blue Biergartenschirme with wooden tables & benches underneath
    const baseGeo = new THREE.BoxGeometry(0.68, 0.09, 0.68);
    const poleGeo = new THREE.CylinderGeometry(0.032, 0.036, 2.68, 8);
    const tableTopGeo = new THREE.BoxGeometry(1.55, 0.06, 0.148);
    const benchGeo = new THREE.BoxGeometry(1.50, 0.05, 0.34);
    const legSupportGeo = new THREE.BoxGeometry(0.07, 0.68, 0.66);

    this.terraceLampMat = new THREE.MeshStandardMaterial({
      color: 0xf3dfc0, emissive: 0xffbd65, emissiveIntensity: 0, roughness: 0.42,
    });
    const lampGlass = new THREE.CylinderGeometry(0.084, 0.076, 0.156, 16);
    const lampRim = new THREE.CylinderGeometry(0.11, 0.112, 0.026, 16);
    const lamps: THREE.Vector3[] = [];
    rec.updateMatrix();
    for (const p of OPN_DIEK_PARASOLS) {
      const pGrp = new THREE.Group();
      pGrp.position.set(p.x, 0.0, p.z);
      pGrp.rotation.y = p.yaw;

      const base = new THREE.Mesh(baseGeo, paversMat);
      base.position.y = 0.045;
      base.castShadow = true;
      base.renderOrder = 2;

      const pole = new THREE.Mesh(poleGeo, galvSteelMat);
      pole.position.y = 1.38;
      pole.castShadow = true;
      pole.renderOrder = 2;

      const canopy = new THREE.Mesh(new THREE.ConeGeometry(p.size * 0.72, 0.44, 4), parasolMat);
      canopy.position.y = 2.62;
      canopy.rotation.y = Math.PI * 0.25;
      canopy.castShadow = true;
      canopy.renderOrder = 2;
      pGrp.add(base, pole, canopy);
      const lamp = new THREE.Mesh(lampGlass, this.terraceLampMat);
      lamp.position.y = 2.04;
      pGrp.add(lamp);
      for (const height of [1.96, 2.12]) {
        const rim = new THREE.Mesh(lampRim, galvSteelMat);
        rim.position.y = height;
        pGrp.add(rim);
      }
      lamps.push(new THREE.Vector3(p.x, lamp.position.y, p.z).applyMatrix4(rec.matrix));

      const halfSide = p.size * 0.50;
      const armLength = Math.hypot(halfSide, halfSide, 0.44);
      for (let i = 0; i < 4; i++) {
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, armLength, 6), galvSteelMat);
        const dir = new THREE.Vector3(i % 2 ? halfSide : -halfSide, -0.44, i < 2 ? halfSide : -halfSide);
        rib.position.copy(dir).multiplyScalar(0.5);
        rib.position.y += 2.815;
        rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        pGrp.add(rib);
      }
      const valGeo = new THREE.PlaneGeometry(p.size, 0.24);
      for (const [vx, vz, ry] of [
        [0, halfSide, 0],
        [0, -halfSide, Math.PI],
        [halfSide, 0, Math.PI * 0.5],
        [-halfSide, 0, -Math.PI * 0.5],
      ] as const) {
        const val = new THREE.Mesh(valGeo, valanceMat);
        val.position.set(vx, 2.28, vz);
        val.rotation.y = ry;
        val.renderOrder = 2;
        pGrp.add(val);
      }

      // Wooden Biergarten table + two benches tucked neatly under parasol
      for (let board = -2; board <= 2; board++) {
        const tblTop = new THREE.Mesh(tableTopGeo, tableWoodMat);
        tblTop.position.set(0, 0.72, 0.04 + board * 0.157);
        pGrp.add(tblTop);
      }
      for (const sx of [-0.56, 0.56] as const) {
        const leg = new THREE.Mesh(legSupportGeo, timberMat);
        leg.position.set(sx, 0.36, 0.04);
        leg.castShadow = true;
        leg.renderOrder = 2;
        const bearer = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.092, 1.54), galvSteelMat);
        bearer.position.set(sx, 0.36, 0.04);
        pGrp.add(leg, bearer);
      }
      for (const bz of [-0.62, 0.70] as const) {
        const bench = new THREE.Mesh(benchGeo, tableWoodMat);
        bench.position.set(0, 0.43, bz);
        bench.castShadow = true;
        bench.renderOrder = 2;
        pGrp.add(bench);
      }
      terrace.add(pGrp);
    }
    addTerraceLighting([tableWoodMat, paversMat, parasolMat, valanceMat], lamps, this.terraceLight);

    // 3. Five classic Baltic Strandkörbe lining the outer dike/Ostsee rim of the Op'n Diek terrace
    const skBaseGeo = new RoundedBoxGeometry(1.16, 0.32, 0.72, 1, 0.035);
    const skBackGeo = new RoundedBoxGeometry(1.16, 0.96, 0.14, 1, 0.065);
    const skSideGeo = new RoundedBoxGeometry(0.11, 0.96, 0.70, 1, 0.05);
    const skRoofGeo = new RoundedBoxGeometry(1.18, 0.12, 0.76, 2, 0.055);
    const skSeatGeo = new RoundedBoxGeometry(0.96, 0.12, 0.62, 1, 0.052);
    const skBackCushGeo = new RoundedBoxGeometry(0.96, 0.84, 0.09, 1, 0.04);
    const skValanceGeo = new THREE.PlaneGeometry(1.06, 0.18);
    const skArmGeo = new THREE.BoxGeometry(0.12, 0.05, 0.48);
    const skFootGeo = new THREE.BoxGeometry(0.42, 0.05, 0.42);

    for (const sk of OPN_DIEK_STRANDKOERBE) {
      const sMat = sk.stripeHue === 'navy' ? stripeNavyMat : stripeBlueMat;
      const korb = new THREE.Group();
      korb.position.set(sk.x, 0.0, sk.z);
      korb.rotation.y = sk.yaw;

      const base = new THREE.Mesh(skBaseGeo, korbRattanMat);
      base.position.set(0, 0.16, 0);
      base.castShadow = true;
      base.renderOrder = 2;

      const backShell = new THREE.Mesh(skBackGeo, korbRattanMat);
      backShell.position.set(0, 0.76, -0.32);
      backShell.rotation.x = -0.14;
      backShell.castShadow = true;
      backShell.renderOrder = 2;

      for (const side of [-1, 1] as const) {
        const wall = new THREE.Mesh(skSideGeo, korbRattanMat);
        wall.position.set(side * 0.525, 0.76, -0.02);
        wall.castShadow = true;
        wall.renderOrder = 2;

        const arm = new THREE.Mesh(skArmGeo, tableWoodMat);
        arm.position.set(side * 0.48, 0.56, 0.24);
        arm.renderOrder = 2;

        const footRest = new THREE.Mesh(skFootGeo, sMat);
        footRest.position.set(side * 0.25, 0.24, 0.54);
        footRest.castShadow = true;
        footRest.renderOrder = 2;
        korb.add(wall, arm, footRest);
      }

      const roof = new THREE.Mesh(skRoofGeo, korbRattanMat);
      roof.position.set(0, 1.24, -0.02);
      roof.rotation.x = 0.06;
      roof.castShadow = true;
      roof.renderOrder = 2;

      const seatCush = new THREE.Mesh(skSeatGeo, sMat);
      seatCush.position.set(0, 0.37, 0.02);
      seatCush.renderOrder = 2;

      const backCush = new THREE.Mesh(skBackCushGeo, sMat);
      backCush.position.set(0, 0.76, -0.23);
      backCush.rotation.x = -0.14;
      backCush.renderOrder = 2;

      const frontValance = new THREE.Mesh(skValanceGeo, sMat);
      frontValance.position.set(0, 1.12, 0.36);
      frontValance.renderOrder = 2;

      korb.add(base, backShell, roof, seatCush, backCush, frontValance);
      terrace.add(korb);
    }

    // 4. Low natural coastal green hedge framing the inland/SE rim of the Op'n Diek patio
    const hedgeRnd = makeRandom(88421);
    applySeaBreeze(hedgeMat, this.weather);
    const hedgeCrown = createCoastalCrown(0.57, 165);
    this.shrubCrowns.push(hedgeCrown);
    const hedgePoints: Array<[number, number, number]> = [];
    for (let hx = -4.6; hx <= 5.2; hx += 0.64) {
      hedgePoints.push([hx, 0.36, rearZ + slabD + 0.12]);
    }
    for (let hz = rearZ + 1.0; hz <= rearZ + slabD - 0.5; hz += 0.69) {
      hedgePoints.push([-4.75, 0.36, hz]);
    }
    const hedgeInst = new THREE.InstancedMesh(hedgeCrown.geometry, hedgeMat, hedgePoints.length);
    hedgeInst.castShadow = true;
    hedgeInst.receiveShadow = true;
    hedgeInst.renderOrder = 2;
    const hDummy = new THREE.Object3D();
    for (let i = 0; i < hedgePoints.length; i++) {
      const [hx, hy, hz] = hedgePoints[i];
      hDummy.position.set(hx, hy, hz);
      hDummy.rotation.set(0, hedgeRnd() * Math.PI * 2, 0);
      hDummy.scale.set(1.15, 0.85 + hedgeRnd() * 0.25, 1.05);
      hDummy.updateMatrix();
      hedgeInst.setMatrixAt(i, hDummy.matrix);
      hedgeInst.setColorAt(i, new THREE.Color().setRGB(0.82 + hedgeRnd() * 0.55, 0.86 + hedgeRnd() * 0.28, 0.94));
    }
    hedgeInst.instanceMatrix.needsUpdate = true;
    rec.add(terrace);
    return hedgeInst;
  }

  public setAuroraEnabled(v: boolean): void {
    this.auroraEnabled = v;
  }

  public isAuroraEnabled(): boolean {
    return this.auroraEnabled;
  }

  public setCustomPanorama(sourceUrlOrDataUrl: string): void {
    this.ensureInitialized();
    if (this.customPanoObjectUrl && this.customPanoObjectUrl !== sourceUrlOrDataUrl) {
      if (this.customPanoObjectUrl.startsWith('blob:')) {
        URL.revokeObjectURL(this.customPanoObjectUrl);
      }
    }
    if (sourceUrlOrDataUrl.startsWith('blob:')) {
      this.customPanoObjectUrl = sourceUrlOrDataUrl;
    }
    void textureCache.load(
      sourceUrlOrDataUrl,
      { srgb: true, anisotropy: 4, wrapS: THREE.RepeatWrapping },
      (tex) => {
        this.panoMat.uniforms.uMap.value = tex;
        this.panoMat.uniforms.uHasTex.value = 1.0;
        this.hasCustomPanoTex = true;
        this.panoEnabled = true;
      }
    );
  }

  public setPanoramaEnabled(v: boolean): void {
    this.panoEnabled = v;
  }

  public isPanoramaEnabled(): boolean {
    return this.panoEnabled && this.hasCustomPanoTex;
  }

  public setPanoramaYawOffset(deg: number): void {
    this.panoYawDeg = deg;
  }

  public getStarDimFactor(): number {
    return this.starDimFactor;
  }

  public update(
    elapsedSec: number,
    simDate: Date,
    earthBodyQuat: THREE.Quaternion,
    groundMix: number,
    issElements?: IssOrbitalElements,
    viewerCoastPos?: { x: number; z: number } | null,
    lite = false,
    cameraPosition?: THREE.Vector3
  ): GeltingSkyTelemetry | null {
    const show = groundMix > 0.015;
    this.group.visible = show;
    if (!show) return null;
    if (!this.initialized) this.ensureInitialized(lite);
    if (this.weather.uLite.value !== lite) {
      this.weather.uLite.value = lite;
      this.seaPlane.geometry.dispose();
      this.seaPlane.geometry = createBalticGeometry(balticShoreZAt, GELTING_WALK_BOUNDS.waterY, lite);
    }
    this.moonLight.castShadow = !lite;

    const enu = computeLocalEnuFrame(
      GELTING_DIKE_LOCATION.latDeg,
      GELTING_DIKE_LOCATION.lonDeg,
      earthBodyQuat
    );
    this.group.position.set(0, 0, 0);
    this.group.quaternion.copy(enu.basisQuat);

    const simMs = simDate.getTime();
    const enuKey = `${enu.basisQuat.x.toFixed(4)}|${enu.basisQuat.y.toFixed(4)}|${enu.basisQuat.z.toFixed(4)}`;
    let bodies = this.lastBodies;
    if (
      bodies.length === 0 ||
      enuKey !== this.lastSkyEnuKey ||
      Math.abs(simMs - this.lastSkyBodiesMs) >= 250
    ) {
      bodies = computeGeocentricSkyBodies(simDate, enu);
      this.lastBodies = bodies;
      this.lastSkyBodiesMs = simMs;
      this.lastSkyEnuKey = enuKey;
    }
    this.lastEnu = enu;

    const sunState = bodies.find((b) => b.id === 'sun')!;
    const moonState = bodies.find((b) => b.id === 'moon')!;
    this.lastSunAltDeg = sunState.altDeg;

    const dayMix = THREE.MathUtils.smoothstep(sunState.localDir.y, -0.04, 0.18);
    const twiMix = THREE.MathUtils.smoothstep(sunState.localDir.y, -0.22, -0.02) * (1 - dayMix);
    const moonPhase = moonState.phaseFraction ?? 0;
    const moonlight = moonPhase ** 2 * THREE.MathUtils.smoothstep(moonState.localDir.y, 0, 0.48);
    const dark = 1 - THREE.MathUtils.smoothstep(sunState.altDeg, -15, -2);
    const dt = this.weatherTime < 0 ? 0 : THREE.MathUtils.clamp(elapsedSec - this.weatherTime, 0, 0.25);
    this.weatherTime = elapsedSec;
    this.forecast.advance(dt);
    const altitude = cameraPosition?.dot(enu.up) ?? 1.67;
    const coastalLayer = 1 - THREE.MathUtils.smoothstep(altitude, 55, 300);
    const conditions = this.weather.uConditions.value.copy(this.forecast.levels)
      .multiplyScalar(coastalLayer * THREE.MathUtils.smoothstep(groundMix, 0.62, 0.98));
    const { x: cloud, y: fog, z: rain, w: storm } = conditions;
    const clearSky = 1 - Math.max(cloud, fog);
    this.starDimFactor = 1 - dark * (1 - 0.32 * moonlight) * clearSky;
    const hazeLight = (dayMix + 0.3 * twiMix) * (1 - 0.57 * storm);
    this.weather.uCoastalHaze.value.set(
      0.012 + 0.51 * hazeLight, 0.023 + 0.60 * hazeLight, 0.045 + 0.68 * hazeLight,
      0.00027 * cloud + 0.021 * fog + 0.0015 * rain + 0.00039 * THREE.MathUtils.smoothstep(altitude, 8, 105)
    );
    this.rain.visible = rain > 0.001;
    this.rain.geometry.setDrawRange(0, 2 * Math.round(rain * (lite ? 2200 : 6200)));
    for (const { mat, dry, roughness } of this.wetSurfaces) {
      mat.color.copy(dry).multiplyScalar(1 - 0.34 * rain);
      mat.roughness = roughness - 0.42 * rain;
    }

    this.weather.uSunDirLocal.value.copy(sunState.localDir).applyQuaternion(this.coastQuatInv);
    this.weather.uMoonDirLocal.value.copy(moonState.localDir).applyQuaternion(this.coastQuatInv);
    this.weather.uMoonPhase.value = moonPhase;
    const windStep = dt * (1 + 1.5 * storm - 0.68 * fog);
    this.weather.uWind.value.x -= windStep * 2.1;
    this.weather.uWind.value.y -= windStep * 6.4;
    this.weather.uWaveTime.value += dt * (1 + 0.34 * storm - 0.32 * fog);
    this.weather.uTime.value = elapsedSec;
    this.weather.uOpacity.value = groundMix;
    const eye = cameraPosition
      ? this.coastalEye.copy(cameraPosition).applyQuaternion(this.inverseEnu.copy(enu.basisQuat).invert()).applyQuaternion(this.coastQuatInv)
      : viewerCoastPos;
    const x = eye?.x ?? 0;
    const z = eye?.z ?? 0;
    for (const { geometry, liteCount } of this.shrubCrowns) {
      geometry.setDrawRange(0, lite ? liteCount : Infinity);
    }
    for (const { mesh, center, count } of this.grassPatches) {
      const range = lite ? 10 : 23;
      mesh.visible = Math.abs(center - x) < 6 + range && z > -5.2 - range && z < 8.4 + range;
      mesh.count = lite ? Math.floor(count * 0.27) : count;
    }
    for (const { mesh, center } of this.rockPatches) {
      const distance = Math.hypot(center - x, -8 - z);
      const near = distance < (lite ? 17 : 42);
      mesh.visible = distance < (lite ? 85 : 190);
      mesh.geometry = near ? this.granite : this.distantGranite;
      mesh.castShadow = near && !lite;
    }
    const sunlight = coastalSunlight(this.weather, x, z) * clearSky;
    this.ambientLight.color.copy(NIGHT_AMBIENT_COL).lerp(DAY_AMBIENT_COL, dayMix);
    this.ambientLight.intensity = THREE.MathUtils.lerp(0.62, 0.38, dayMix);
    this.skyFillLight.color.copy(NIGHT_SKY_FILL_COL).lerp(DAY_SKY_FILL_COL, dayMix);
    this.skyFillLight.groundColor.copy(NIGHT_GROUND_FILL_COL).lerp(DAY_GROUND_FILL_COL, dayMix);
    this.skyFillLight.intensity = THREE.MathUtils.lerp(0.52, 1.56, dayMix + twiMix * 0.4);
    this.skyFillLight.intensity *= 1 - 0.47 * storm - 0.14 * cloud;
    // Widen the shadow footprint over the campsite, but keep the walking view at full texel density.
    const aerial = THREE.MathUtils.smoothstep(altitude, 5, 42);
    const extent = 58 + Math.round(aerial * 14) * 16;
    const shadow = this.moonLight.shadow;
    if (shadow.camera.right !== extent) {
      shadow.camera.left = shadow.camera.bottom = -extent;
      shadow.camera.right = shadow.camera.top = extent;
      shadow.camera.far = 2 * extent + 59;
      shadow.camera.updateProjectionMatrix();
      shadow.bias = -0.0008 * 175 / shadow.camera.far;
    }
    const target = this.moonLight.target.position;
    target.set(Math.round(x), 0, Math.round(z + 72 * aerial)).applyQuaternion(this.coastGroup.quaternion);
    if (sunState.localDir.y > 0.0) {
      this.moonLight.color.setHex(0xff8947).lerp(DAY_SUN_COL, dayMix);
      this.moonLight.intensity = (1.48 + 2.17 * dayMix) * sunlight *
        THREE.MathUtils.smoothstep(sunState.altDeg, 0, 2.5);
      this.moonLight.position.copy(sunState.localDir).multiplyScalar(extent + 22);
    } else {
      this.moonLight.color.setHex(0xd9e6ff);
      this.moonLight.intensity = 0.52 * moonlight * (1 - twiMix) * clearSky;
      this.moonLight.position.copy(moonState.localDir).multiplyScalar(extent + 22);
    }

    this.moonLight.position.add(target);

    const auroraOp = this.auroraEnabled ? groundMix * (1 - dayMix * 0.95) * clearSky : 0;
    this.auroraMesh.visible = auroraOp > 0.005;
    this.auroraMat.uniforms.uOpacity.value = auroraOp;

    this.panoMesh.visible = this.panoEnabled && this.hasCustomPanoTex && groundMix > 0.05;
    this.panoMat.uniforms.uOpacity.value = groundMix * clearSky;
    this.panoMat.uniforms.uYawOffset.value = THREE.MathUtils.degToRad(this.panoYawDeg);
    this.panoMat.uniforms.uTint.value = THREE.MathUtils.lerp(0.24, 1.0, dayMix + twiMix * 0.45);

    this.seaMat.uniforms.uAuroraOpacity.value = auroraOp;

    if (this.pondWaterMat) {
      this.pondWaterMat.uniforms.uTime.value = elapsedSec;
      this.pondWaterMat.uniforms.uOpacity.value = groundMix;
      this.pondWaterMat.uniforms.uSunDirLocal.value.copy(sunState.localDir).applyQuaternion(this.coastQuatInv);
      this.pondWaterMat.uniforms.uMoonDirLocal.value.copy(moonState.localDir).applyQuaternion(this.coastQuatInv);
      const vx = viewerCoastPos?.x ?? SE_TRAMPELPFAD_BENCH_LOCAL.benchU;
      const vz = viewerCoastPos?.z ?? 5.4;
      const vy = sampleGeltingWalkHeightM(vx, vz) + 1.67;
      this.pondWaterMat.uniforms.uViewerCoastPos.value.set(vx, vy, vz);
    }

    this.distantCoastMat.uniforms.uSunDirLocal.value.copy(sunState.localDir);
    this.distantCoastMat.uniforms.uOpacity.value = groundMix;
    this.sailMat.uniforms.uSunDirLocal.value.copy(sunState.localDir);
    this.sailMat.uniforms.uOpacity.value = groundMix;
    this.hullMat.uniforms.uSunDirLocal.value.copy(sunState.localDir);
    this.hullMat.uniforms.uOpacity.value = groundMix;

    const showBoats = groundMix > 0.05;
    this.visitors.group.visible = showBoats;
    this.sailboatSailInst.visible = showBoats;
    this.sailboatHullInst.visible = showBoats;
    if (showBoats) {
      for (let i = 0; i < BALTIC_SAILBOATS.length; i++) {
        const b = BALTIC_SAILBOATS[i];
        const azRad = THREE.MathUtils.degToRad(b.azDeg);
        const bx = Math.sin(azRad) * b.distanceM;
        const bz = -Math.cos(azRad) * b.distanceM;
        const w = b.speedMps / Math.max(80, b.loopMajorM);
        const ang = elapsedSec * w + b.phase;
        const yawRad = THREE.MathUtils.degToRad(b.loopYawDeg);
        const cy = Math.cos(yawRad);
        const sy = Math.sin(yawRad);

        const lx = b.loopMajorM * Math.cos(ang);
        const lz = b.loopMinorM * Math.sin(ang);
        const dx = lx * cy - lz * sy;
        const dz = lx * sy + lz * cy;

        const vx = -b.loopMajorM * Math.sin(ang) * cy - b.loopMinorM * Math.cos(ang) * sy;
        const vz = -b.loopMajorM * Math.sin(ang) * sy + b.loopMinorM * Math.cos(ang) * cy;

        const heave = Math.sin(elapsedSec * 1.45 + b.phase * 2.1) * 0.14;
        const heel = THREE.MathUtils.degToRad(b.heelDeg + Math.sin(elapsedSec * 1.1 + b.phase) * 2.2);

        this.boatDummy.position.set(bx + dx, -4.05 + heave, bz + dz);
        this.boatDummy.rotation.set(0, Math.atan2(vx, vz), heel, 'YXZ');
        this.boatDummy.scale.setScalar(b.mastHeightM);
        this.boatDummy.updateMatrix();
        this.sailboatSailInst.setMatrixAt(i, this.boatDummy.matrix);
        this.sailboatHullInst.setMatrixAt(i, this.boatDummy.matrix);
      }
      this.sailboatSailInst.instanceMatrix.needsUpdate = true;
      this.sailboatHullInst.instanceMatrix.needsUpdate = true;

      const ploverDt =
        this.lastPloverElapsedSec < 0
          ? 0.016
          : THREE.MathUtils.clamp(elapsedSec - this.lastPloverElapsedSec, 0, 0.12);
      this.lastPloverElapsedSec = elapsedSec;
      this.visitorTimeSec += ploverDt;
      this.visitors.update(this.visitorTimeSec, x, z, lite, dayMix * (1 - storm), this.dachshund ?? undefined);

      let flyingCount = 0;
      for (const p of this.ploverBirds) {
        if (p.state === 'flying') flyingCount++;
      }

      for (const p of this.ploverBirds) {
        p.stateTimeSec += ploverDt;

        if (p.state === 'ground' && p.spot.canFly && p.stateTimeSec >= p.stateDurationSec) {
          if (flyingCount >= 2 || (flyingCount === 1 && Math.random() > 0.22)) {
            p.stateDurationSec = p.stateTimeSec + 4.5 + Math.random() * 5.5;
          } else {
            let variantIdx = Math.floor(Math.random() * PLOVER_FLIGHT_VARIANTS.length);
            if (PLOVER_FLIGHT_VARIANTS[variantIdx] === p.lastVariant) {
              variantIdx = (variantIdx + 1 + Math.floor(Math.random() * (PLOVER_FLIGHT_VARIANTS.length - 1))) % PLOVER_FLIGHT_VARIANTS.length;
            }
            const variant = PLOVER_FLIGHT_VARIANTS[variantIdx];

            const sx = p.root.position.x;
            const sy = p.root.position.y;
            const sz = p.root.position.z;
            let endU = p.spot.u;
            let endY = p.perchY;
            let endZ = p.spot.z;
            let endFSea = p.spot.fSea ?? 0.70;
            if (p.spot.mode === 'walking') {
              const rangeU = p.spot.walkRangeU ?? 2.2;
              endU = p.spot.u + (Math.random() * 2 - 1) * rangeU * 0.85;
              endFSea = (p.spot.fSea ?? 0.70) + (Math.random() * 2 - 1) * 0.03;
              endZ = balticBeachZAt(endU, endFSea);
              endY = balticBeachYAt(endU, endFSea) + 0.002;
            }

            const flyDur = populatePloverFlightPoints(
              p.flightPoints,
              sx,
              sy,
              sz,
              endU,
              endY,
              endZ,
              variant,
              Math.random
            );
            p.flightCurve.updateArcLengths();
            p.landU = endU;
            p.landFSea = endFSea;
            p.landRunDir = Math.sign(endU - p.flightPoints[6].x) || 1;
            p.lastVariant = variant;
            p.flapHz = 7.0 + Math.random() * 0.9;
            p.glide1T = 0.28 + Math.random() * 0.14;
            p.glide2T = 0.66 + Math.random() * 0.14;
            p.state = 'flying';
            p.stateTimeSec = 0;
            p.stateDurationSec = flyDur;
            flyingCount++;
          }
        }

        if (p.state === 'flying') {
          const tFly = Math.min(1, p.stateTimeSec / Math.max(0.1, p.stateDurationSec));
          if (tFly >= 1) {
            p.state = 'ground';
            p.stateTimeSec = 0;
            p.stateDurationSec =
              p.spot.mode === 'perched' ? 22 + Math.random() * 24 : 13 + Math.random() * 19;
            flyingCount = Math.max(0, flyingCount - 1);
            p.foldedWings.visible = true;
            p.leftFlyWingPivot.visible = false;
            p.rightFlyWingPivot.visible = false;
            if (p.spot.mode === 'walking') {
              const rangeU = p.spot.walkRangeU ?? 2.2;
              p.curU = p.landU;
              p.curFSea = p.landFSea;
              p.targetU = THREE.MathUtils.clamp(
                p.landU + p.landRunDir * 0.85,
                p.spot.u - rangeU,
                p.spot.u + rangeU
              );
              p.targetFSea = p.landFSea;
              p.walkSpeedMps = 0.42;
              p.walkPauseSec = 0;
            } else {
              p.root.position.set(p.spot.u, p.perchY, p.spot.z);
            }
          } else {
            p.foldedWings.visible = false;
            p.leftFlyWingPivot.visible = true;
            p.rightFlyWingPivot.visible = true;

            p.flightCurve.getPoint(tFly, this.tmpPloverPos);
            p.flightCurve.getTangent(tFly, this.tmpPloverVel);
            p.flightCurve.getTangent(Math.min(1, tFly + 0.015), this.tmpPloverNextVel);
            p.root.position.copy(this.tmpPloverPos);

            const vx = this.tmpPloverVel.x;
            const vy = this.tmpPloverVel.y;
            const vz = this.tmpPloverVel.z;
            const yaw = Math.atan2(vx, vz);
            p.yawCur = yaw;

            const flarePitch = -0.22 * THREE.MathUtils.smoothstep(tFly, 0.89, 1.0);
            const targetPitch = -Math.asin(THREE.MathUtils.clamp(vy, -0.55, 0.55)) + flarePitch;
            const turnRate = vx * this.tmpPloverNextVel.z - vz * this.tmpPloverNextVel.x;
            const targetRoll = THREE.MathUtils.clamp(turnRate * 7.5, -0.82, 0.82);

            p.pitchCur = THREE.MathUtils.damp(p.pitchCur, targetPitch, 10, ploverDt);
            p.rollCur = THREE.MathUtils.damp(p.rollCur, targetRoll, 10, ploverDt);
            p.root.rotation.order = 'YXZ';
            p.root.rotation.set(p.pitchCur, yaw, p.rollCur);

            // Brisk wingbeats interspersed with randomized bowed shorebird glides + landing flare
            const g1 = p.glide1T;
            const g2 = p.glide2T;
            const glide1 =
              THREE.MathUtils.smoothstep(tFly, g1 - 0.03, g1 + 0.02) *
              (1 - THREE.MathUtils.smoothstep(tFly, g1 + 0.08, g1 + 0.13));
            const glide2 =
              THREE.MathUtils.smoothstep(tFly, g2 - 0.03, g2 + 0.02) *
              (1 - THREE.MathUtils.smoothstep(tFly, g2 + 0.07, g2 + 0.12));
            const glideBlend = Math.min(1, glide1 + glide2);
            const flareBlend = THREE.MathUtils.smoothstep(tFly, 0.90, 0.98);
            const beatPhase = p.stateTimeSec * p.flapHz * Math.PI * 2;
            const flap = Math.sin(beatPhase) * 0.64 - 0.05;
            let wingZ = THREE.MathUtils.lerp(flap, -0.22, glideBlend);
            wingZ = THREE.MathUtils.lerp(wingZ, 0.34, flareBlend);
            const wingSweep = Math.cos(beatPhase) * 0.10 * (1 - glideBlend) * (1 - flareBlend);

            p.leftFlyWingPivot.rotation.set(0, wingSweep, wingZ);
            p.rightFlyWingPivot.rotation.set(0, -wingSweep, -wingZ);

            const legTuck =
              THREE.MathUtils.smoothstep(tFly, 0.0, 0.08) *
              (1 - THREE.MathUtils.smoothstep(tFly, 0.88, 0.98));
            p.leftLegPivot.rotation.x = legTuck * 1.28;
            p.rightLegPivot.rotation.x = legTuck * 1.28;

            p.bodyPivot.rotation.x = 0;
            p.bodyPivot.position.y = 0.052;
            p.headPivot.rotation.set(0, 0, 0);
            continue;
          }
        }

        // Ground state (perched on granite stone or organic run-pause-peck walking along waterline)
        p.foldedWings.visible = true;
        p.leftFlyWingPivot.visible = false;
        p.rightFlyWingPivot.visible = false;
        p.rollCur = THREE.MathUtils.damp(p.rollCur, 0, 10, ploverDt);
        p.pitchCur = THREE.MathUtils.damp(p.pitchCur, 0, 10, ploverDt);

        if (p.spot.mode === 'perched') {
          let yawDiff = p.spot.yawRad - p.yawCur;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          p.yawCur += yawDiff * (1 - Math.exp(-6.3 * ploverDt));
          p.root.position.set(p.spot.u, p.perchY, p.spot.z);
          p.root.rotation.order = 'YXZ';
          p.root.rotation.set(p.pitchCur, p.yawCur, p.rollCur);
          p.leftLegPivot.rotation.x = 0;
          p.rightLegPivot.rotation.x = 0;

          const bobCycle = Math.max(0, Math.sin(elapsedSec * 0.85 + p.spot.phase));
          p.bodyPivot.rotation.x = Math.pow(bobCycle, 8) * 0.19;
          p.bodyPivot.position.y = 0.052;
          p.headPivot.rotation.y = Math.sin(elapsedSec * 1.15 + p.spot.phase * 1.7) * 0.42;
          p.headPivot.rotation.z = Math.sin(elapsedSec * 0.65 + p.spot.phase) * 0.06;
        } else {
          const rangeU = p.spot.walkRangeU ?? 2.2;
          const baseFSea = p.spot.fSea ?? 0.70;
          let walkActivity = 0;

          if (p.walkPauseSec > 0) {
            p.walkPauseSec -= ploverDt;
            if (p.walkPauseSec <= 0) {
              p.targetU = p.spot.u + (Math.random() * 2 - 1) * rangeU;
              p.targetFSea = THREE.MathUtils.clamp(baseFSea + (Math.random() * 2 - 1) * 0.055, 0.46, 0.69);
              p.walkSpeedMps = 0.32 + Math.random() * 0.26;
            }
          } else {
            const du = p.targetU - p.curU;
            if (Math.abs(du) < 0.06) {
              p.walkPauseSec = 1.2 + Math.random() * 2.8;
            } else {
              const stepU = Math.sign(du) * Math.min(Math.abs(du), p.walkSpeedMps * ploverDt);
              const prevZ = balticBeachZAt(p.curU, p.curFSea);
              p.curU += stepU;
              p.curFSea += (p.targetFSea - p.curFSea) * Math.min(1, ploverDt * 2.0);
              const nextZ = balticBeachZAt(p.curU, p.curFSea);
              const targetYaw = Math.atan2(stepU, nextZ - prevZ);
              let yawDiff = targetYaw - p.yawCur;
              while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
              while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
              p.yawCur += yawDiff * (1 - Math.exp(-7.7 * ploverDt));
              walkActivity = THREE.MathUtils.clamp(p.walkSpeedMps / 0.34, 0.55, 1);
              p.stridePhase += Math.hypot(stepU, nextZ - prevZ) * Math.PI * 2 / (0.15 * p.spot.scale);
            }
          }

          const zCur = balticBeachZAt(p.curU, p.curFSea);
          const yCur = balticBeachYAt(p.curU, p.curFSea) + 0.002;
          p.root.position.set(p.curU, yCur, zCur);
          p.root.rotation.order = 'YXZ';
          p.root.rotation.set(p.pitchCur, p.yawCur, p.rollCur);

          const swing = Math.sin(p.stridePhase) * 0.55 * walkActivity;
          p.leftLegPivot.rotation.x = swing;
          p.rightLegPivot.rotation.x = -swing;

          const pauseFactor = 1 - walkActivity;
          const peck =
            Math.pow(Math.max(0, Math.sin(elapsedSec * 1.15 + p.spot.phase * 2.1)), 10) *
            0.34 *
            pauseFactor;
          p.bodyPivot.rotation.x = 0.05 * walkActivity + peck;
          p.bodyPivot.position.y = 0.052 + Math.abs(Math.sin(p.stridePhase)) * 0.004 * walkActivity;
          p.headPivot.rotation.y =
            Math.sin(elapsedSec * 1.1 + p.spot.phase * 1.7) * (0.18 + 0.28 * pauseFactor);
          p.headPivot.rotation.z = Math.sin(elapsedSec * 0.7 + p.spot.phase) * 0.05;
          p.headPivot.rotation.x = peck * 1.5;
        }
      }

      if (this.dachshund) {
        const d = this.dachshund;
        const prevU = d.curU;
        const prevZ = d.curZ;
        // Track walker motion to invite the dachshund along as an energetic running companion
        if (viewerCoastPos) {
          const vx = viewerCoastPos.x;
          const vz = viewerCoastPos.z;
          if (this.prevViewerCoastU !== null && this.prevViewerCoastZ !== null) {
            const dvu = vx - this.prevViewerCoastU;
            const dvz = vz - this.prevViewerCoastZ;
            const stepDist = Math.hypot(dvu, dvz);
            if (stepDist > 4.5) {
              // Ignore quick standpoint teleports
              this.viewerWalkSec = 0;
              this.viewerSpeedMps = 0;
              this.viewerIdleSec = Math.max(this.viewerIdleSec, 4.0);
            } else {
              const stepSpeed = stepDist / Math.max(0.004, ploverDt);
              if (stepSpeed > 0.45 && stepDist > 1e-4) {
                const blend = Math.min(1, ploverDt * 9.0);
                this.viewerFwdU = THREE.MathUtils.lerp(this.viewerFwdU, dvu / stepDist, blend);
                this.viewerFwdZ = THREE.MathUtils.lerp(this.viewerFwdZ, dvz / stepDist, blend);
                const fLen = Math.hypot(this.viewerFwdU, this.viewerFwdZ);
                if (fLen > 1e-4) {
                  this.viewerFwdU /= fLen;
                  this.viewerFwdZ /= fLen;
                }
                this.viewerWalkSec += ploverDt;
                this.viewerIdleSec = 0;
                this.viewerSpeedMps = stepSpeed;
              } else {
                this.viewerIdleSec += ploverDt;
                this.viewerWalkSec = Math.max(0, this.viewerWalkSec - ploverDt * 2.5);
                this.viewerSpeedMps = 0;
              }
            }
          }
          this.prevViewerCoastU = vx;
          this.prevViewerCoastZ = vz;

          if (this.viewerWalkSec >= 0.35 && d.state !== 'companion') {
            d.state = 'companion';
            // Always run into view ahead first so the walker sees the dachshund join before weaving alongside/behind
            d.companionSlot = 'ahead';
            d.companionSlotTimerSec = 3.5 + Math.random() * 3.5;
            d.companionLateralSign = Math.random() < 0.5 ? 1 : -1;
            d.idleLeaveSec = 2.4 + Math.random() * 2.0;
          }
        } else {
          this.prevViewerCoastU = null;
          this.prevViewerCoastZ = null;
          this.viewerWalkSec = 0;
          this.viewerIdleSec += ploverDt;
          this.viewerSpeedMps = 0;
        }

        if (d.state === 'companion' && viewerCoastPos) {
          if (this.viewerIdleSec >= d.idleLeaveSec) {
            d.state = 'running';
            d.companionMoving = false;
            const rawU =
              Math.random() < 0.55
                ? GELTING_DACHSHUND_ZONE.roamMinU +
                  0.5 +
                  Math.random() * (GELTING_DACHSHUND_ZONE.maxU - GELTING_DACHSHUND_ZONE.roamMinU - 1.0)
                : THREE.MathUtils.clamp(
                    viewerCoastPos.x + (Math.random() < 0.5 ? 1 : -1) * (14 + Math.random() * 24),
                    -24,
                    134
                  );
            const rawZ = -3.1 + Math.random() * 6.9;
            const depart = clampGeltingWalkPosition(rawU, rawZ);
            d.targetU = depart.u;
            d.targetZ = depart.z;
            d.speedMps = 3.8 + Math.random() * 1.4;
          } else {
            if (this.viewerIdleSec < 0.25) {
              d.companionSlotTimerSec -= ploverDt;
              if (d.companionSlotTimerSec <= 0) {
                d.companionSlot =
                  DACHSHUND_COMPANION_SLOTS[
                    Math.floor(Math.random() * DACHSHUND_COMPANION_SLOTS.length)
                  ];
                d.companionSlotTimerSec = 3.5 + Math.random() * 3.5;
                d.companionLateralSign = Math.random() < 0.5 ? 1 : -1;
              }
            }
            const tgt = computeDachshundCompanionTarget(
              viewerCoastPos.x,
              viewerCoastPos.z,
              this.viewerFwdU,
              this.viewerFwdZ,
              d.companionSlot,
              d.companionLateralSign
            );
            const du = tgt.u - d.curU;
            const dz = tgt.z - d.curZ;
            const dist = Math.hypot(du, dz);
            if (dist > 0.32) {
              const catchSpeed =
                dist > 14
                  ? 8.6
                  : dist > 4
                    ? THREE.MathUtils.lerp(5.2, 8.2, (dist - 4) / 10)
                    : Math.min(6.4, Math.max(this.viewerSpeedMps * 1.06, dist * 2.4));
              const step = Math.min(dist, catchSpeed * ploverDt);
              d.curU += (du / dist) * step;
              d.curZ += (dz / dist) * step;
              const targetYaw = Math.atan2(du, dz);
              let yawDiff = targetYaw - d.yawCur;
              while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
              while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
              d.yawCur += yawDiff * Math.min(1, ploverDt * 8.5);
              d.companionMoving = true;
              d.speedMps = catchSpeed;
            } else {
              d.companionMoving = false;
              d.speedMps = 0;
              const targetYaw = Math.atan2(viewerCoastPos.x - d.curU, viewerCoastPos.z - d.curZ);
              let yawDiff = targetYaw - d.yawCur;
              while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
              while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
              d.yawCur += yawDiff * Math.min(1, ploverDt * 6.5);
            }
          }
        } else if (d.state === 'running') {
          const du = d.targetU - d.curU;
          const dz = d.targetZ - d.curZ;
          const dist = Math.hypot(du, dz);
          if (dist < 0.25) {
            if (d.curU <= 17.0) {
              d.state = 'greeting';
              d.pauseSec = 2.4 + Math.random() * 1.4;
              d.legsSinceVisit = 0;
            } else {
              d.state = 'sniffing';
              d.pauseSec = 1.2 + Math.random() * 1.6;
              d.legsSinceVisit++;
            }
          } else {
            const step = Math.min(dist, d.speedMps * ploverDt);
            d.curU += (du / dist) * step;
            d.curZ += (dz / dist) * step;
            const targetYaw = Math.atan2(du, dz);
            let yawDiff = targetYaw - d.yawCur;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            d.yawCur += yawDiff * Math.min(1, ploverDt * 7.5);
          }
        } else {
          d.pauseSec -= ploverDt;
          if (d.state === 'greeting') {
            const targetYaw = Math.atan2(-d.curU, -d.curZ);
            let yawDiff = targetYaw - d.yawCur;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            d.yawCur += yawDiff * Math.min(1, ploverDt * 6.0);
          }
          if (d.pauseSec <= 0) {
            if (d.state === 'greeting') {
              d.targetU = 36 + Math.random() * 30;
              d.targetZ = -3.1 + Math.random() * 6.8;
              d.speedMps = 3.5 + Math.random() * 1.1;
            } else if (d.legsSinceVisit >= 3 && d.curU > 24 && Math.random() < 0.12) {
              d.targetU = 10.5 + Math.random() * 5.0;
              d.targetZ = -1.8 + Math.random() * 4.0;
              d.speedMps = 3.5 + Math.random() * 0.9;
            } else {
              d.targetU =
                GELTING_DACHSHUND_ZONE.roamMinU +
                0.5 +
                Math.random() * (GELTING_DACHSHUND_ZONE.maxU - GELTING_DACHSHUND_ZONE.roamMinU - 1.0);
              d.targetZ =
                GELTING_DACHSHUND_ZONE.minZ +
                0.1 +
                Math.random() * (GELTING_DACHSHUND_ZONE.maxZ - GELTING_DACHSHUND_ZONE.minZ - 0.2);
              d.speedMps = 2.8 + Math.random() * 1.4;
            }
            d.state = 'running';
          }
        }

        const yGround = promenadeHeightM(d.curU, d.curZ);
        const duSlope =
          (sampleGeltingWalkHeightM(d.curU + 0.15, d.curZ) -
            sampleGeltingWalkHeightM(d.curU - 0.15, d.curZ)) /
          0.30;
        const dzSlope =
          (sampleGeltingWalkHeightM(d.curU, d.curZ + 0.15) -
            sampleGeltingWalkHeightM(d.curU, d.curZ - 0.15)) /
          0.30;
        const sinYaw = Math.sin(d.yawCur);
        const cosYaw = Math.cos(d.yawCur);
        const fwdSlope = duSlope * sinYaw + dzSlope * cosYaw;
        const sideSlope = duSlope * cosYaw - dzSlope * sinYaw;
        const slopePitch = -Math.atan(fwdSlope);
        const slopeRoll = Math.atan(sideSlope) * 0.75;
        d.root.position.set(d.curU, yGround, d.curZ);
        d.root.rotation.order = 'YXZ';
        d.root.rotation.set(slopePitch, d.yawCur, slopeRoll);

        const isMoving = d.state === 'running' || (d.state === 'companion' && d.companionMoving);
        const moved = Math.hypot(d.curU - prevU, d.curZ - prevZ);
        const speed = ploverDt > 0 ? moved / ploverDt : 0;
        d.gait = THREE.MathUtils.damp(d.gait, Math.min(1.25, speed / 2.6), 12, ploverDt);
        const runActivity = d.gait;
        const gallop = THREE.MathUtils.smoothstep(speed, 2.9, 5.2);
        d.stridePhase += moved * Math.PI * 2 / (0.34 + speed * 0.135);
        const lag = Math.PI - gallop * 2.5;
        const hind = d.stridePhase + Math.PI * (1 - gallop * 0.22);
        d.legs[0](d.stridePhase, runActivity);
        d.legs[1](d.stridePhase + lag, runActivity);
        d.legs[2](hind, runActivity);
        d.legs[3](hind + lag, runActivity);
        const breath = Math.sin(elapsedSec * 3.4) * 0.002 * (1 - Math.min(1, runActivity));
        d.bodyPivot.position.y = 0.134 + breath + Math.abs(Math.sin(d.stridePhase)) * 0.009 * runActivity;
        d.bodyPivot.rotation.x = (0.026 * Math.cos(d.stridePhase * 2) + 0.062 * Math.sin(d.stridePhase) * gallop) * runActivity;

        const happyPause = d.state === 'greeting' || (d.state === 'companion' && !d.companionMoving);
        const sniff = d.state === 'sniffing';
        const nod = sniff ? 0.9 + 0.04 * Math.sin(elapsedSec * 13) : happyPause ? -0.14 : 0;
        d.neckPivot.rotation.x = THREE.MathUtils.damp(d.neckPivot.rotation.x, nod, 8, ploverDt);
        const pitch = sniff ? 1.02 : happyPause ? -0.48 : -0.06 + Math.sin(d.stridePhase * 2) * 0.035;
        const look = sniff ? Math.sin(elapsedSec * 4.2) * 0.28 : happyPause ? Math.sin(elapsedSec * 1.4) * 0.18 : 0;
        d.headPivot.rotation.set(
          THREE.MathUtils.damp(d.headPivot.rotation.x, pitch - nod, 8, ploverDt),
          THREE.MathUtils.damp(d.headPivot.rotation.y, look, 9, ploverDt),
          THREE.MathUtils.damp(d.headPivot.rotation.z, happyPause ? 0.18 * Math.sin(elapsedSec * 2.5) : 0, 7, ploverDt)
        );

        // Keep the ears hanging as the head dips, sweeping back as speed increases.
        const earBounce = Math.sin(d.stridePhase * 2.0 - 0.5) * 0.18 * runActivity;
        const earFlare = 0.15 + 0.34 * runActivity + earBounce;
        const earSweepBack = 0.25 + 0.48 * runActivity - d.headPivot.rotation.x - d.neckPivot.rotation.x;
        d.leftEarPivot.rotation.set(earSweepBack, 0, earFlare);
        d.rightEarPivot.rotation.set(earSweepBack, 0, -earFlare);

        // Relaxed natural tail wagging (happy fast wag when greeting or pausing beside walker)
        const wagHz = happyPause ? 4.2 : isMoving ? 3.2 : 1.6;
        const wagAmp = happyPause ? 0.54 : isMoving ? 0.36 : 0.22;
        d.tailPhase += ploverDt * wagHz * Math.PI * 2;
        d.tailPivot.rotation.set(
          THREE.MathUtils.damp(d.tailPivot.rotation.x, happyPause ? -0.94 : sniff ? -1.62 : -1.28, 7, ploverDt),
          Math.sin(d.tailPhase) * wagAmp, 0, 'YXZ'
        );
      }

      // 2h-a. Animate Baltic harbor porpoises (Schweinswale): calm submerged dives + subtle dorsal surfacing rolls
      const rippleVis = groundMix * (0.28 + 0.72 * dayMix);
      for (let podIdx = 0; podIdx < this.porpoisePods.length; podIdx++) {
        const pod = this.porpoisePods[podIdx];
        if (pod.state === 'submerged') {
          for (const m of pod.members) {
            m.root.visible = false;
          }
          pod.timerSec -= ploverDt;
          if (pod.timerSec <= 0) {
            if (!pod.hasSurfacedOnce && podIdx === 0) {
              pod.curU = 7 + Math.random() * 14;
              pod.curZ = -42 + Math.random() * 6;
              pod.headingRad = Math.PI * 0.46;
            } else {
              pod.curU =
                BALTIC_PORPOISE_ZONE.minU +
                8 +
                Math.random() * (BALTIC_PORPOISE_ZONE.maxU - BALTIC_PORPOISE_ZONE.minU - 16);
              pod.curZ =
                BALTIC_PORPOISE_ZONE.minZ +
                6 +
                Math.random() * (BALTIC_PORPOISE_ZONE.maxZ - BALTIC_PORPOISE_ZONE.minZ - 12);
              const baseHeading = pod.curU < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
              const zBias = pod.curZ > -40 ? -0.25 : pod.curZ < -72 ? 0.25 : 0;
              pod.headingRad = baseHeading + zBias + (Math.random() - 0.5) * 0.55;
            }
            // Rare sighting: usually 1 solo porpoise, occasionally 2 together
            pod.activeCount = Math.min(pod.members.length, Math.random() < 0.78 ? 1 : 2);
            pod.hasSurfacedOnce = true;
            pod.breathsLeft = Math.random() < 0.65 ? 2 : 1;
            pod.breathDurationSec = 1.5 + Math.random() * 0.35;
            pod.gapBetweenBreathsSec = 2.6 + Math.random() * 1.2;
            pod.speedMps = 1.65 + Math.random() * 0.55;
            pod.inGap = false;
            pod.timerSec = 0;
            pod.state = 'surfacing';
            for (let i = 0; i < pod.members.length; i++) {
              pod.members[i].active = i < pod.activeCount;
              pod.members[i].rippleTriggered = false;
            }
          }
        } else {
          pod.timerSec += ploverDt;
          const fwdX = Math.sin(pod.headingRad);
          const fwdZ = Math.cos(pod.headingRad);
          const rightX = -fwdZ;
          const rightZ = fwdX;
          pod.curU += fwdX * pod.speedMps * ploverDt;
          pod.curZ += fwdZ * pod.speedMps * ploverDt;

          if (!pod.inGap) {
            let maxDelay = 0;
            for (const m of pod.members) {
              if (!m.active) {
                m.root.visible = false;
                continue;
              }
              if (m.delaySec > maxDelay) maxDelay = m.delaySec;
              const p = (pod.timerSec - m.delaySec) / pod.breathDurationSec;
              if (p >= 0 && p <= 1) {
                const arc = Math.sin(p * Math.PI);
                const mu = pod.curU + rightX * m.offsetRight + fwdX * m.offsetBack;
                const mz = pod.curZ + rightZ * m.offsetRight + fwdZ * m.offsetBack;
                const my = BALTIC_PORPOISE_ZONE.waterY - 0.37 * m.scale + arc * 0.305 * m.scale;
                m.root.position.set(mu, my, mz);
                m.root.rotation.set(0, pod.headingRad, 0);
                m.bodyPivot.rotation.x = -(0.46 - p * 0.96);
                m.root.visible = true;
                if (p >= 0.20 && !m.rippleTriggered) {
                  m.rippleTriggered = true;
                  m.rippleAgeSec = 0;
                  m.rippleMesh.position.set(mu, BALTIC_PORPOISE_ZONE.waterY + 0.025, mz);
                  m.rippleMesh.visible = true;
                }
              } else {
                m.root.visible = false;
              }
            }
            if (pod.timerSec >= pod.breathDurationSec + maxDelay) {
              pod.breathsLeft--;
              if (pod.breathsLeft > 0) {
                pod.inGap = true;
                pod.timerSec = 0;
              } else {
                pod.state = 'submerged';
                pod.timerSec = 38 + Math.random() * 42;
              }
            }
          } else {
            for (const m of pod.members) {
              m.root.visible = false;
            }
            if (pod.timerSec >= pod.gapBetweenBreathsSec) {
              pod.inGap = false;
              pod.timerSec = 0;
              for (const m of pod.members) {
                m.rippleTriggered = false;
              }
            }
          }
        }

        for (const m of pod.members) {
          if (m.rippleAgeSec >= 0) {
            m.rippleAgeSec += ploverDt;
            const rt = m.rippleAgeSec / 1.9;
            if (rt >= 1) {
              m.rippleAgeSec = -1;
              m.rippleMesh.visible = false;
            } else {
              const s = (0.65 + rt * 3.1) * m.scale;
              m.rippleMesh.scale.set(s, s, 1);
              m.rippleMat.opacity = 0.44 * rippleVis * Math.pow(1 - rt, 1.45);
            }
          }
        }
      }

      // 2h-b. Animate Baltic terns (Seeschwalben): graceful patrol -> Rüttelflug (hover) -> Stoßtauchen (plunge dive)
      const splashVis = groundMix * (0.30 + 0.70 * dayMix);
      for (const t of this.balticTerns) {
        if (t.state === 'cruising') {
          t.root.visible = true;
          const du = t.targetU - t.curU;
          const dy = t.targetY - t.curY;
          const dz = t.targetZ - t.curZ;
          const dist = Math.hypot(du, dy, dz);
          if (dist < 3.6) {
            t.targetU =
              BALTIC_TERN_ZONE.minU +
              Math.random() * (BALTIC_TERN_ZONE.maxU - BALTIC_TERN_ZONE.minU);
            t.targetY =
              BALTIC_TERN_ZONE.cruiseMinY +
              Math.random() * (BALTIC_TERN_ZONE.cruiseMaxY - BALTIC_TERN_ZONE.cruiseMinY);
            t.targetZ =
              BALTIC_TERN_ZONE.minZ +
              Math.random() * (BALTIC_TERN_ZONE.maxZ - BALTIC_TERN_ZONE.minZ);
            t.speedMps = 6.8 + Math.random() * 2.0;
          } else {
            const step = Math.min(dist, t.speedMps * ploverDt);
            t.curU += (du / dist) * step;
            t.curY += (dy / dist) * step;
            t.curZ += (dz / dist) * step;
            const targetYaw = Math.atan2(du, dz);
            let yawDiff = targetYaw - t.yawCur;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            t.yawCur += yawDiff * Math.min(1, ploverDt * 3.2);
            const targetBank = THREE.MathUtils.clamp(-yawDiff * 0.9, -0.52, 0.52);
            t.bankCur += (targetBank - t.bankCur) * Math.min(1, ploverDt * 4.5);
            t.pitchCur += (-Math.asin(THREE.MathUtils.clamp(dy / dist, -0.4, 0.4)) - t.pitchCur) * Math.min(1, ploverDt * 4.5);
          }

          t.flapPhase += ploverDt * 3.8 * Math.PI * 2;
          const innerFlap = Math.sin(t.flapPhase) * 0.46;
          const outerLag = Math.sin(t.flapPhase - 0.72) * 0.34;
          t.leftWingPivot.rotation.set(0, Math.cos(t.flapPhase) * 0.08, innerFlap);
          t.rightWingPivot.rotation.set(0, -Math.cos(t.flapPhase) * 0.08, -innerFlap);
          t.leftOuterWing.rotation.set(0, 0, outerLag);
          t.rightOuterWing.rotation.set(0, 0, -outerLag);
          t.headPivot.rotation.set(0.22, Math.sin(elapsedSec * 1.8) * 0.14, 0);
          t.tailPivot.rotation.set(0.05, 0, 0);
          t.root.position.set(t.curU, t.curY + Math.cos(t.flapPhase) * 0.06, t.curZ);
          t.root.rotation.set(t.pitchCur, t.yawCur, t.bankCur, 'YXZ');

          t.stateTimerSec -= ploverDt;
          if (
            t.stateTimerSec <= 0 &&
            t.curU >= BALTIC_TERN_ZONE.minU + 4 &&
            t.curU <= BALTIC_TERN_ZONE.maxU - 4 &&
            t.curZ >= BALTIC_TERN_ZONE.minZ + 3 &&
            t.curZ <= BALTIC_TERN_ZONE.maxZ - 2
          ) {
            t.state = 'hovering';
            t.stateTimerSec = 1.45 + Math.random() * 0.95;
            t.willDiveAfterHover = t.firstDivePending || Math.random() < 0.84;
            t.firstDivePending = false;
          }
        } else if (t.state === 'hovering') {
          // Rüttelflug: stationary rapid fluttering hover angled sharply downward toward prey
          t.root.visible = true;
          t.bankCur += (0 - t.bankCur) * Math.min(1, ploverDt * 6.5);
          t.pitchCur += (-0.34 - t.pitchCur) * Math.min(1, ploverDt * 6.5);
          t.flapPhase += ploverDt * 11.4 * Math.PI * 2;
          const hFlap = Math.sin(t.flapPhase) * 0.60;
          const hOuter = Math.sin(t.flapPhase - 0.65) * 0.40;
          t.leftWingPivot.rotation.set(0.18, 0.14, hFlap);
          t.rightWingPivot.rotation.set(0.18, -0.14, -hFlap);
          t.leftOuterWing.rotation.set(0, 0, hOuter);
          t.rightOuterWing.rotation.set(0, 0, -hOuter);
          t.headPivot.rotation.set(1.02, 0, 0);
          t.tailPivot.rotation.set(0.52, 0, 0);
          const bobY = Math.sin(t.flapPhase * 0.5) * 0.045;
          t.root.position.set(t.curU, t.curY + bobY, t.curZ);
          t.root.rotation.set(t.pitchCur, t.yawCur, t.bankCur, 'YXZ');

          t.stateTimerSec -= ploverDt;
          if (t.stateTimerSec <= 0) {
            if (t.willDiveAfterHover) {
              t.state = 'diving';
              t.diveVy = -2.4;
              t.stateTimerSec = 0;
            } else {
              t.state = 'cruising';
              t.stateTimerSec = 4.5 + Math.random() * 5.0;
            }
          }
        } else if (t.state === 'diving') {
          // Stoßtauchen: folded swept-back spear silhouette accelerating straight into the Ostsee
          t.root.visible = true;
          t.bankCur *= 0.85;
          t.pitchCur += (1.36 - t.pitchCur) * Math.min(1, ploverDt * 14.0);
          t.leftWingPivot.rotation.set(0, 1.08, -0.28);
          t.rightWingPivot.rotation.set(0, -1.08, 0.28);
          t.leftOuterWing.rotation.set(0, 0.34, -0.14);
          t.rightOuterWing.rotation.set(0, -0.34, 0.14);
          t.headPivot.rotation.set(0, 0, 0);
          t.tailPivot.rotation.set(0, 0, 0);

          const prevY = t.curY;
          t.diveVy = Math.max(-13.8, t.diveVy - 20.5 * ploverDt);
          t.curY += t.diveVy * ploverDt;
          t.curU += Math.sin(t.yawCur) * 1.45 * ploverDt;
          t.curZ += Math.cos(t.yawCur) * 1.45 * ploverDt;
          t.root.position.set(t.curU, t.curY, t.curZ);
          t.root.rotation.set(t.pitchCur, t.yawCur, t.bankCur, 'YXZ');

          if (prevY > BALTIC_TERN_ZONE.waterY && t.curY <= BALTIC_TERN_ZONE.waterY) {
            t.splashGroup.position.set(t.curU, BALTIC_TERN_ZONE.waterY + 0.025, t.curZ);
            t.splashGroup.visible = true;
            t.splashAgeSec = 0;
          }
          if (t.curY <= BALTIC_TERN_ZONE.waterY - 0.36) {
            t.state = 'submerged';
            t.root.visible = false;
            t.stateTimerSec = 0.42 + Math.random() * 0.18;
          }
        } else if (t.state === 'submerged') {
          t.root.visible = false;
          t.stateTimerSec -= ploverDt;
          if (t.stateTimerSec <= 0) {
            t.targetU =
              BALTIC_TERN_ZONE.minU +
              Math.random() * (BALTIC_TERN_ZONE.maxU - BALTIC_TERN_ZONE.minU);
            t.targetY =
              BALTIC_TERN_ZONE.cruiseMinY +
              Math.random() * (BALTIC_TERN_ZONE.cruiseMaxY - BALTIC_TERN_ZONE.cruiseMinY);
            t.targetZ =
              BALTIC_TERN_ZONE.minZ +
              Math.random() * (BALTIC_TERN_ZONE.maxZ - BALTIC_TERN_ZONE.minZ);
            t.curY = BALTIC_TERN_ZONE.waterY - 0.10;
            t.state = 'climbing';
            t.stateTimerSec = 0;
            t.stateDurationSec = 1.45 + Math.random() * 0.35;
            t.root.visible = true;
          }
        } else {
          // climbing back out of the water with brisk wingbeats to resume patrol
          t.root.visible = true;
          t.stateTimerSec += ploverDt;
          const k = Math.min(1, t.stateTimerSec / t.stateDurationSec);
          const easeY = 1 - Math.pow(1 - k, 2);
          t.curY = THREE.MathUtils.lerp(BALTIC_TERN_ZONE.waterY - 0.10, t.targetY, easeY);

          const du = t.targetU - t.curU;
          const dz = t.targetZ - t.curZ;
          const horizDist = Math.hypot(du, dz);
          if (horizDist > 0.4) {
            const step = Math.min(horizDist, 5.4 * ploverDt);
            t.curU += (du / horizDist) * step;
            t.curZ += (dz / horizDist) * step;
            const targetYaw = Math.atan2(du, dz);
            let yawDiff = targetYaw - t.yawCur;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            t.yawCur += yawDiff * Math.min(1, ploverDt * 3.8);
          }

          t.pitchCur += (THREE.MathUtils.lerp(-0.48, -0.05, k) - t.pitchCur) * Math.min(1, ploverDt * 6.0);
          t.bankCur *= 0.90;
          t.flapPhase += ploverDt * 7.6 * Math.PI * 2;
          const cFlap = Math.sin(t.flapPhase) * 0.56;
          const cOuter = Math.sin(t.flapPhase - 0.65) * 0.38;
          t.leftWingPivot.rotation.set(0, Math.cos(t.flapPhase) * 0.10, cFlap);
          t.rightWingPivot.rotation.set(0, -Math.cos(t.flapPhase) * 0.10, -cFlap);
          t.leftOuterWing.rotation.set(0, 0, cOuter);
          t.rightOuterWing.rotation.set(0, 0, -cOuter);
          t.headPivot.rotation.set(0.14, 0, 0);
          t.tailPivot.rotation.set(0.08, 0, 0);
          t.root.position.set(t.curU, t.curY, t.curZ);
          t.root.rotation.set(t.pitchCur, t.yawCur, t.bankCur, 'YXZ');

          if (k >= 1) {
            t.state = 'cruising';
            t.stateTimerSec = 5.5 + Math.random() * 6.0;
          }
        }

        if (t.splashAgeSec >= 0) {
          t.splashAgeSec += ploverDt;
          const ringT = t.splashAgeSec / 1.25;
          const plumeT = t.splashAgeSec / 0.58;
          if (ringT >= 1) {
            t.splashAgeSec = -1;
            t.splashGroup.visible = false;
          } else {
            const rs = 0.55 + ringT * 4.0;
            t.splashRing.scale.set(rs, rs, 1);
            t.splashRingMat.opacity = 0.78 * splashVis * Math.pow(1 - ringT, 1.5);
            if (plumeT < 1) {
              t.splashPlume.visible = true;
              const py = Math.sin(plumeT * Math.PI) * 1.15;
              const pxz = 0.6 + plumeT * 0.9;
              t.splashPlume.scale.set(pxz, py, pxz);
              t.splashPlumeMat.opacity = 0.82 * splashVis * (1 - plumeT);
            } else {
              t.splashPlume.visible = false;
            }
          }
        }
      }

      // 2i. Animate Grey Heron (Graureiher): far lateral shore landing -> wading into pond -> 3/4-side Lauerstellung & fish catch -> far horizon departure
      if (this.pondHeron) {
        const h = this.pondHeron;
        const applyHeronWings = (spread: number, flapPhase: number) => {
          const fl = Math.sin(flapPhase) * 0.56;
          const outerDroop = -Math.sin(flapPhase - 0.58) * 0.42;
          const forwardSweep = Math.cos(flapPhase) * 0.09;
          h.leftWingPivot.visible = true;
          h.rightWingPivot.visible = true;
          h.leftWingPivot.rotation.set(
            THREE.MathUtils.lerp(-0.08, 0.0, spread),
            THREE.MathUtils.lerp(1.44, forwardSweep, spread),
            THREE.MathUtils.lerp(-0.24, fl, spread)
          );
          h.rightWingPivot.rotation.set(
            THREE.MathUtils.lerp(-0.08, 0.0, spread),
            THREE.MathUtils.lerp(-1.44, -forwardSweep, spread),
            THREE.MathUtils.lerp(0.24, -fl, spread)
          );
          h.leftOuterWing.rotation.set(0, 0, THREE.MathUtils.lerp(-0.14, outerDroop, spread));
          h.rightOuterWing.rotation.set(0, 0, THREE.MathUtils.lerp(0.14, -outerDroop, spread));
        };

        const distToPondM = viewerCoastPos
          ? Math.hypot(viewerCoastPos.x - SE_LILY_POND_LOCAL.u, viewerCoastPos.z - SE_LILY_POND_LOCAL.z)
          : 999;

        if (h.state === 'away') {
          h.root.visible = false;
          h.caughtFishPivot.visible = false;
          h.lowerBillPivot.rotation.x = 0;
          if (!h.firstApproachTriggered && distToPondM < 42.0) {
            h.firstApproachTriggered = true;
            h.timerSec = Math.min(h.timerSec, 0.35);
          }
          h.timerSec -= ploverDt;
          if (h.timerSec <= 0) {
            // Choose a distinct far-shore hunting bay and vary lateral entry & hunt facing independently
            let nextIdx = Math.floor(Math.random() * h.spots.length);
            if (h.spots.length > 1 && nextIdx === h.spotIdx) {
              nextIdx = (nextIdx + 1 + Math.floor(Math.random() * (h.spots.length - 1))) % h.spots.length;
            }
            h.spotIdx = nextIdx;
            const spot = h.spots[nextIdx];
            h.bankU = spot.bankU;
            h.bankY = spot.bankY;
            h.bankZ = spot.bankZ;
            h.wadeU = spot.wadeU;
            h.wadeY = spot.wadeY;
            h.wadeZ = spot.wadeZ;
            h.basePondYaw = spot.basePondYaw;

            h.approachSide = Math.random() < 0.5 ? 1 : -1;
            h.huntFacing = Math.random() < 0.5 ? 1 : -1;
            h.angleVarRad = (Math.random() - 0.5) * 0.36;
            h.homeYaw = h.basePondYaw + h.huntFacing * (0.98 + h.angleVarRad * 0.5);
            h.landingYaw = h.basePondYaw + h.approachSide * (1.12 + h.angleVarRad * 0.8);
            h.state = 'landing';
            h.timerSec = 0;
            h.stateDurationSec = 11.5 + Math.random() * 2.0;
            h.flapPhase = 0;
            h.splashFired = false;
          }
        } else if (h.state === 'landing') {
          h.root.visible = true;
          h.caughtFishPivot.visible = false;
          h.lowerBillPivot.rotation.x = 0;
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          const pose = evaluateHeronFlightArc(
            'landing',
            p,
            h.bankU,
            h.bankY,
            h.bankZ,
            h.landingYaw,
            h.approachSide,
            h.angleVarRad
          );
          // Slow majestic wingbeats with a brief calm glide window mid-descent, flaring onto the shore
          const flapFreq = p < 0.74 ? 1.55 : THREE.MathUtils.lerp(1.55, 2.35, (p - 0.74) / 0.26);
          const glideMask = 1.0 - THREE.MathUtils.smoothstep(p, 0.34, 0.44) * (1.0 - THREE.MathUtils.smoothstep(p, 0.54, 0.64)) * 0.85;
          h.flapPhase += ploverDt * flapFreq * glideMask * Math.PI * 2;
          applyHeronWings(pose.wingSpread, h.flapPhase);

          const neckRelax = THREE.MathUtils.smoothstep(p, 0.78, 1.0);
          h.neckLower.rotation.set(THREE.MathUtils.lerp(-0.62, -0.34, neckRelax), 0, 0);
          h.neckUpper.rotation.set(THREE.MathUtils.lerp(1.42, 0.68, neckRelax), 0, 0);
          h.headPivot.rotation.set(THREE.MathUtils.lerp(-0.76, -0.28, neckRelax), 0, 0);

          h.leftLegPivot.rotation.x = pose.legPitch;
          h.rightLegPivot.rotation.x = pose.legPitch;
          h.bodyPivot.position.y = 0.44;
          h.bodyPivot.rotation.set(pose.bodyPitch, 0, pose.bankRoll);
          h.curU = pose.u;
          h.curY = pose.y;
          h.curZ = pose.z;
          h.yawCur = pose.yaw;
          h.root.scale.setScalar(1.32 * pose.farScale);
          h.root.position.set(h.curU, h.curY, h.curZ);
          h.root.rotation.set(0, h.yawCur, 0, 'YXZ');

          if (p >= 1) {
            h.root.scale.setScalar(1.32);
            h.state = 'settling';
            h.timerSec = 0;
            h.stateDurationSec = 2.6;
          }
        } else if (h.state === 'settling') {
          // Stands on dry sandy shore after landing, folds wings cleanly & peers into pond
          h.root.visible = true;
          h.root.scale.setScalar(1.32);
          h.caughtFishPivot.visible = false;
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          const foldSpread = THREE.MathUtils.clamp(1 - p / 0.55, 0, 1);
          if (foldSpread > 0.01) {
            h.flapPhase += ploverDt * 1.4 * Math.PI * 2;
          }
          applyHeronWings(foldSpread, h.flapPhase);
          const shakeRoll = Math.sin(p * Math.PI * 5) * (1 - p) * 0.08;
          h.leftLegPivot.rotation.x = 0;
          h.rightLegPivot.rotation.x = 0;
          h.bodyPivot.position.y = 0.44 - Math.sin(Math.min(1, p * 2) * Math.PI) * 0.02;
          h.bodyPivot.rotation.set(0, 0, shakeRoll);
          h.neckLower.rotation.set(-0.34, 0, 0);
          h.neckUpper.rotation.set(0.68, 0, 0);
          h.headPivot.rotation.set(-0.28, Math.sin(p * Math.PI * 2) * 0.24, 0);
          h.curU = h.bankU;
          h.curY = h.bankY;
          h.curZ = h.bankZ;
          h.yawCur = h.landingYaw;
          h.root.position.set(h.curU, h.curY, h.curZ);
          h.root.rotation.set(0, h.yawCur, 0, 'YXZ');
          if (p >= 1) {
            h.state = 'wading';
            h.timerSec = 0;
            h.stateDurationSec = 4.4;
            h.stepPhase = 0;
            h.wadeRippleFired = false;
          }
        } else if (h.state === 'wading') {
          // Deliberate slow stalking steps from sandy shore down into the shallow pond among lily pads
          h.root.visible = true;
          h.root.scale.setScalar(1.32);
          h.caughtFishPivot.visible = false;
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          const moveT = THREE.MathUtils.smoothstep(p, 0.0, 1.0);
          applyHeronWings(0, 0);

          h.stepPhase += ploverDt * 0.72 * Math.PI * 2;
          const stepFade = 1 - THREE.MathUtils.smoothstep(p, 0.85, 1.0);
          const swing = Math.sin(h.stepPhase) * 0.34 * stepFade;
          h.leftLegPivot.rotation.x = swing;
          h.rightLegPivot.rotation.x = -swing;

          h.curU = THREE.MathUtils.lerp(h.bankU, h.wadeU, moveT);
          h.curY = THREE.MathUtils.lerp(h.bankY, h.wadeY, moveT);
          h.curZ = THREE.MathUtils.lerp(h.bankZ, h.wadeZ, moveT);

          const walkYaw = Math.atan2(h.wadeU - h.bankU, h.wadeZ - h.bankZ);
          const settleYawT = THREE.MathUtils.smoothstep(p, 0.72, 1.0);
          let turnDiff = walkYaw - h.landingYaw;
          while (turnDiff > Math.PI) turnDiff -= Math.PI * 2;
          while (turnDiff < -Math.PI) turnDiff += Math.PI * 2;
          const midYaw = h.landingYaw + turnDiff * THREE.MathUtils.smoothstep(p, 0.0, 0.35);
          let finalDiff = h.homeYaw - midYaw;
          while (finalDiff > Math.PI) finalDiff -= Math.PI * 2;
          while (finalDiff < -Math.PI) finalDiff += Math.PI * 2;
          h.yawCur = midYaw + finalDiff * settleYawT;

          h.bodyPivot.position.y = 0.44 + Math.abs(Math.sin(h.stepPhase)) * 0.015 * stepFade;
          h.bodyPivot.rotation.set(0.10 * stepFade, 0, 0);
          h.neckLower.rotation.set(-0.34 + 0.08 * stepFade, 0, 0);
          h.neckUpper.rotation.set(0.68, 0, 0);
          h.headPivot.rotation.set(-0.28, Math.sin(p * Math.PI * 2) * 0.14 * stepFade, 0);
          h.root.position.set(h.curU, h.curY, h.curZ);
          h.root.rotation.set(0, h.yawCur, 0, 'YXZ');

          if (p >= 0.45 && !h.wadeRippleFired) {
            h.wadeRippleFired = true;
            h.splashAgeSec = 0;
            h.splashGroup.visible = true;
            h.splashGroup.position.set(h.curU, SE_LILY_POND_LOCAL.waterY + 0.025, h.curZ);
          }

          if (p >= 1) {
            h.leftLegPivot.rotation.x = 0;
            h.rightLegPivot.rotation.x = 0;
            h.state = 'standing';
            h.timerSec = 0;
            h.stateDurationSec = 7.0 + Math.random() * 3.0;
          }
        } else if (h.state === 'standing') {
          h.root.visible = true;
          h.root.scale.setScalar(1.32);
          h.caughtFishPivot.visible = false;
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          applyHeronWings(0, 0);
          h.leftLegPivot.rotation.x = 0;
          h.rightLegPivot.rotation.x = 0;
          h.bodyPivot.position.y = 0.44 + Math.sin(elapsedSec * 1.4) * 0.004;
          h.bodyPivot.rotation.set(0, 0, 0);
          h.neckLower.rotation.set(-0.34 + Math.sin(elapsedSec * 0.45) * 0.03, 0, 0);
          h.neckUpper.rotation.set(0.68 - Math.sin(elapsedSec * 0.45) * 0.02, 0, 0);
          h.headPivot.rotation.set(-0.28, Math.sin(elapsedSec * 0.55) * 0.28, 0);
          h.root.position.set(h.wadeU, h.wadeY, h.wadeZ);
          h.root.rotation.set(0, h.homeYaw, 0, 'YXZ');
          if (p >= 1) {
            h.state = 'stalking';
            h.timerSec = 0;
            h.stateDurationSec = 6.5 + Math.random() * 2.0;
          }
        } else if (h.state === 'stalking') {
          h.root.visible = true;
          h.root.scale.setScalar(1.32);
          h.caughtFishPivot.visible = false;
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          const coilT = THREE.MathUtils.smoothstep(p, 0.0, 0.46);
          applyHeronWings(0, 0);
          h.leftLegPivot.rotation.x = 0;
          h.rightLegPivot.rotation.x = 0;
          h.bodyPivot.position.y = THREE.MathUtils.lerp(0.44, 0.39, coilT);
          h.bodyPivot.rotation.set(THREE.MathUtils.lerp(0, 0.36, coilT), 0, 0);
          h.neckLower.rotation.set(THREE.MathUtils.lerp(-0.34, -0.52, coilT), 0, 0);
          h.neckUpper.rotation.set(THREE.MathUtils.lerp(0.68, 1.38, coilT), 0, 0);
          h.headPivot.rotation.set(
            THREE.MathUtils.lerp(-0.28, -0.32, coilT),
            THREE.MathUtils.lerp(Math.sin(elapsedSec * 0.55) * 0.22, 0, coilT),
            0
          );
          h.root.position.set(h.wadeU, h.wadeY, h.wadeZ);
          h.root.rotation.set(0, h.homeYaw, 0, 'YXZ');
          if (p >= 1) {
            h.state = 'striking';
            h.timerSec = 0;
            h.stateDurationSec = 0.60;
            h.splashFired = false;
          }
        } else if (h.state === 'striking') {
          h.root.visible = true;
          h.root.scale.setScalar(1.32);
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          const thrust =
            p < 0.18
              ? THREE.MathUtils.smoothstep(p / 0.18, 0, 1)
              : p < 0.48
                ? 1.0
                : 1.0 - THREE.MathUtils.smoothstep((p - 0.48) / 0.52, 0, 1);
          const pullUp = THREE.MathUtils.smoothstep(p, 0.48, 1.0);
          applyHeronWings(0, 0);
          h.leftLegPivot.rotation.x = 0;
          h.rightLegPivot.rotation.x = 0;
          h.bodyPivot.position.y = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.39, 0.36, thrust), 0.44, pullUp);
          h.bodyPivot.rotation.set(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.36, 0.58, thrust), 0.0, pullUp),
            0,
            0
          );
          h.neckLower.rotation.set(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.52, 1.35, thrust), -0.34, pullUp),
            0,
            0
          );
          h.neckUpper.rotation.set(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.38, 0.15, thrust), 0.68, pullUp),
            0,
            0
          );
          h.headPivot.rotation.set(
            THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.32, -0.38, thrust), -0.28, pullUp),
            0,
            0
          );
          h.caughtFishPivot.visible = p >= 0.22;
          h.caughtFishPivot.position.set(0, -0.010, 0.155);
          h.caughtFishPivot.rotation.set(0, Math.PI * 0.5, 0);
          h.lowerBillPivot.rotation.x = p >= 0.22 ? THREE.MathUtils.lerp(0.14, 0.08, p) : 0;
          h.caughtFishTail.rotation.y = Math.sin(elapsedSec * 44.0) * 0.46;
          h.root.position.set(h.wadeU, h.wadeY, h.wadeZ);
          h.root.rotation.set(0, h.homeYaw, 0, 'YXZ');

          if (p >= 0.16 && !h.splashFired) {
            h.splashFired = true;
            h.splashAgeSec = 0;
            h.splashGroup.visible = true;
            const su = h.wadeU + Math.sin(h.homeYaw) * 0.82;
            const sz = h.wadeZ + Math.cos(h.homeYaw) * 0.82;
            h.splashGroup.position.set(su, SE_LILY_POND_LOCAL.waterY + 0.025, sz);
            if (this.onFishSplash && viewerCoastPos) {
              const distM = Math.hypot(su - viewerCoastPos.x, sz - viewerCoastPos.z);
              if (distM <= FISH_SPLASH_MAX_DIST_M) {
                this.onFishSplash(distM);
              }
            }
          }
          if (p >= 1) {
            h.state = 'handling';
            h.timerSec = 0;
            h.stateDurationSec = 4.8;
          }
        } else if (h.state === 'handling') {
          // Visible beak-working ("rocharbeiten"): mandibles chew & reposition the gleaming Rotauge crosswise -> toss -> headfirst swallow
          h.root.visible = true;
          h.root.scale.setScalar(1.32);
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          applyHeronWings(0, 0);
          h.leftLegPivot.rotation.x = 0;
          h.rightLegPivot.rotation.x = 0;
          h.bodyPivot.position.y = 0.44;
          h.bodyPivot.rotation.set(0, 0, 0);
          h.neckLower.rotation.set(-0.34, 0, 0);
          h.neckUpper.rotation.set(0.68, 0, 0);

          const workWindow = 1 - THREE.MathUtils.smoothstep(p, 0.44, 0.52);
          const chewWave = Math.pow(Math.max(0, Math.sin(p * Math.PI * 8.5)), 1.5) * workWindow;
          const tossPeak = Math.sin(THREE.MathUtils.clamp((p - 0.46) / 0.18, 0, 1) * Math.PI);
          const flipT = THREE.MathUtils.smoothstep(p, 0.46, 0.64);
          h.lowerBillPivot.rotation.x = 0.24 * chewWave + 0.18 * tossPeak;

          const headYaw = Math.sin(p * Math.PI * 6.5) * 0.32 * workWindow;
          const tiltSky =
            THREE.MathUtils.smoothstep(p, 0.44, 0.62) * (1 - THREE.MathUtils.smoothstep(p, 0.86, 1.0));
          const headPitch = THREE.MathUtils.lerp(-0.28, -0.82, tiltSky);
          h.headPivot.rotation.set(headPitch, headYaw, 0);

          h.caughtFishPivot.visible = p < 0.86;
          const swallowSlide = THREE.MathUtils.smoothstep(p, 0.64, 0.86);
          h.caughtFishPivot.position.set(
            0,
            -0.010 - chewWave * 0.016 + 0.028 * tossPeak,
            THREE.MathUtils.lerp(0.155, 0.035, swallowSlide)
          );
          h.caughtFishPivot.rotation.set(
            -0.22 * tossPeak,
            THREE.MathUtils.lerp(Math.PI * 0.5, 0, flipT),
            Math.sin(p * Math.PI * 7.0) * 0.22 * workWindow
          );
          h.caughtFishTail.rotation.y = Math.sin(elapsedSec * 40.0) * 0.45 * (1 - swallowSlide * 0.5);
          h.root.position.set(h.wadeU, h.wadeY, h.wadeZ);
          h.root.rotation.set(0, h.homeYaw, 0, 'YXZ');

          if (p >= 1) {
            h.lowerBillPivot.rotation.x = 0;
            h.caughtFishPivot.visible = false;
            h.caughtFishPivot.position.set(0, -0.010, 0.155);
            h.caughtFishPivot.rotation.set(0, 0, 0);
            h.state = 'resting';
            h.timerSec = 0;
            h.stateDurationSec = 6.0 + Math.random() * 3.0;
          }
        } else if (h.state === 'resting') {
          h.root.visible = true;
          h.root.scale.setScalar(1.32);
          h.caughtFishPivot.visible = false;
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          applyHeronWings(0, 0);
          h.leftLegPivot.rotation.x = 0;
          h.rightLegPivot.rotation.x = 0;
          h.bodyPivot.position.y = 0.44 + Math.sin(elapsedSec * 1.3) * 0.004;
          h.bodyPivot.rotation.set(0, 0, 0);
          h.neckLower.rotation.set(-0.34, 0, 0);
          h.neckUpper.rotation.set(0.68, 0, 0);
          h.headPivot.rotation.set(-0.28, Math.sin(elapsedSec * 0.48) * 0.24, 0);
          h.root.position.set(h.wadeU, h.wadeY, h.wadeZ);
          h.root.rotation.set(0, h.homeYaw, 0, 'YXZ');
          if (p >= 1) {
            h.state = 'taking-off';
            h.timerSec = 0;
            h.stateDurationSec = 12.5 + Math.random() * 1.5;
            h.flapPhase = 0;
            h.splashFired = false;
          }
        } else {
          // 'taking-off': wide sweeping Rechtskurve away into the far-right ~165 m horizon
          h.root.visible = true;
          h.caughtFishPivot.visible = false;
          h.lowerBillPivot.rotation.x = 0;
          h.timerSec += ploverDt;
          const p = THREE.MathUtils.clamp(h.timerSec / h.stateDurationSec, 0, 1);
          const pose = evaluateHeronFlightArc(
            'taking-off',
            p,
            h.wadeU,
            h.wadeY,
            h.wadeZ,
            h.homeYaw,
            h.approachSide,
            h.angleVarRad
          );
          h.flapPhase += ploverDt * 2.2 * Math.PI * 2;
          applyHeronWings(pose.wingSpread, h.flapPhase);

          const neckFlightT = THREE.MathUtils.smoothstep(p, 0.12, 0.42);
          h.neckLower.rotation.set(THREE.MathUtils.lerp(-0.34, -0.62, neckFlightT), 0, 0);
          h.neckUpper.rotation.set(THREE.MathUtils.lerp(0.68, 1.42, neckFlightT), 0, 0);
          h.headPivot.rotation.set(THREE.MathUtils.lerp(-0.28, -0.76, neckFlightT), 0, 0);

          h.leftLegPivot.rotation.x = pose.legPitch;
          h.rightLegPivot.rotation.x = pose.legPitch;
          h.bodyPivot.position.y = 0.44;
          h.bodyPivot.rotation.set(pose.bodyPitch, 0, pose.bankRoll);
          h.curU = pose.u;
          h.curY = pose.y;
          h.curZ = pose.z;
          h.yawCur = pose.yaw;
          h.root.scale.setScalar(1.32 * pose.farScale);
          h.root.position.set(h.curU, h.curY, h.curZ);
          h.root.rotation.set(0, h.yawCur, 0, 'YXZ');

          if (p >= 0.05 && !h.splashFired) {
            h.splashFired = true;
            h.splashAgeSec = 0;
            h.splashGroup.visible = true;
            h.splashGroup.position.set(h.wadeU, SE_LILY_POND_LOCAL.waterY + 0.025, h.wadeZ);
          }
          if (p >= 1) {
            h.state = 'away';
            h.timerSec = 9.0 + Math.random() * 5.0;
          }
        }

        if (h.splashAgeSec >= 0) {
          h.splashAgeSec += ploverDt;
          const ringT = h.splashAgeSec / 1.40;
          const plumeT = h.splashAgeSec / 0.48;
          if (ringT >= 1) {
            h.splashAgeSec = -1;
            h.splashGroup.visible = false;
          } else {
            const rs = 0.55 + ringT * 3.8;
            h.splashRing.scale.set(rs, rs, 1);
            h.splashRingMat.opacity = 0.78 * splashVis * Math.pow(1 - ringT, 1.5);
            if (plumeT < 1) {
              h.splashPlume.visible = true;
              const py = Math.sin(plumeT * Math.PI) * 1.1;
              const pxz = 0.6 + plumeT * 0.85;
              h.splashPlume.scale.set(pxz, py, pxz);
              h.splashPlumeMat.opacity = 0.82 * splashVis * (1 - plumeT);
            } else {
              h.splashPlume.visible = false;
            }
          }
        }
      }

      if (this.pondFish) {
        const f = this.pondFish;
        if (f.state === 'waiting') {
          f.root.visible = false;
          f.timerSec -= ploverDt;
          if (f.timerSec <= 0) {
            f.state = 'leaping';
            f.leapAgeSec = 0;
            f.leapDurationSec = f.firstJumpPending ? 0.92 : 0.78 + Math.random() * 0.28;
            f.firstJumpPending = false;
            const ang0 = Math.random() * Math.PI * 2;
            const r0 = 1.2 + Math.random() * 4.4;
            f.startU = SE_LILY_POND_LOCAL.u + Math.cos(ang0) * r0 * 1.15;
            f.startZ = SE_LILY_POND_LOCAL.z + Math.sin(ang0) * r0 * 0.65;
            const jumpDir = Math.random() * Math.PI * 2;
            const jumpDist = 1.15 + Math.random() * 0.95;
            f.endU = f.startU + Math.cos(jumpDir) * jumpDist;
            f.endZ = f.startZ + Math.sin(jumpDir) * jumpDist * 0.72;
            f.peakH = 0.90 + Math.random() * 0.42;
            f.splashFired = false;
          }
        } else {
          f.leapAgeSec += ploverDt;
          const t = THREE.MathUtils.clamp(f.leapAgeSec / f.leapDurationSec, 0, 1);
          const fu = THREE.MathUtils.lerp(f.startU, f.endU, t);
          const fz = THREE.MathUtils.lerp(f.startZ, f.endZ, t);
          const fy = SE_LILY_POND_LOCAL.waterY - 0.14 + Math.sin(t * Math.PI) * f.peakH;
          f.root.visible = true;
          f.root.position.set(fu, fy, fz);
          const yaw = Math.atan2(f.endU - f.startU, f.endZ - f.startZ);
          const pitch = -Math.atan2(
            Math.cos(t * Math.PI) * Math.PI * f.peakH,
            Math.hypot(f.endU - f.startU, f.endZ - f.startZ)
          );
          f.root.rotation.set(pitch, yaw, Math.sin(t * Math.PI) * 0.42, 'YXZ');
          f.tailPivot.rotation.y = Math.sin(elapsedSec * 38.0) * 0.42;

          if (t >= 0.95 && !f.splashFired) {
            f.splashFired = true;
            f.splashAgeSec = 0;
            f.splashGroup.visible = true;
            f.splashGroup.position.set(f.endU, SE_LILY_POND_LOCAL.waterY + 0.03, f.endZ);
            if (this.onFishSplash && viewerCoastPos) {
              const distM = Math.hypot(f.endU - viewerCoastPos.x, f.endZ - viewerCoastPos.z);
              if (distM <= FISH_SPLASH_MAX_DIST_M) {
                this.onFishSplash(distM);
              }
            }
          }
          if (t >= 1) {
            f.state = 'waiting';
            f.root.visible = false;
            f.timerSec = 5.5 + Math.random() * 5.0;
          }
        }

        if (f.splashAgeSec >= 0) {
          f.splashAgeSec += ploverDt;
          const ringT = f.splashAgeSec / 1.45;
          const plumeT = f.splashAgeSec / 0.56;
          if (ringT >= 1) {
            f.splashAgeSec = -1;
            f.splashGroup.visible = false;
          } else {
            const rs = 0.55 + ringT * 5.2;
            f.splashRing.scale.set(rs, rs, 1);
            f.splashRingMat.opacity = 0.85 * splashVis * Math.pow(1 - ringT, 1.4);
            if (plumeT < 1) {
              f.splashPlume.visible = true;
              const py = Math.sin(plumeT * Math.PI) * 1.45;
              const pxz = 0.65 + plumeT * 0.95;
              f.splashPlume.scale.set(pxz, py, pxz);
              f.splashPlumeMat.opacity = 0.88 * splashVis * (1 - plumeT);
            } else {
              f.splashPlume.visible = false;
            }
          }
        }
      }
    } else {
      for (const pod of this.porpoisePods) {
        for (const m of pod.members) {
          m.root.visible = false;
          m.rippleMesh.visible = false;
        }
      }
      for (const t of this.balticTerns) {
        t.root.visible = false;
        t.splashGroup.visible = false;
      }
      if (this.pondHeron) {
        this.pondHeron.root.visible = false;
        this.pondHeron.splashGroup.visible = false;
      }
      if (this.pondFish) {
        this.pondFish.root.visible = false;
        this.pondFish.splashGroup.visible = false;
      }
    }

    this.pathMat.opacity = groundMix;
    const lamps = groundMix * (1 - THREE.MathUtils.smoothstep(sunState.altDeg, -4, 5));
    this.windowMat.opacity = 0.88 * lamps;
    this.terraceLight.value = 2.1 * lamps;
    this.terraceLampMat.emissiveIntensity = 4.2 * lamps;
    if (this.shFlagMesh) {
      const fAttr = this.shFlagMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fAttr.count; i++) {
        const fx = fAttr.getX(i);
        const flutter = Math.sin(this.weather.uWaveTime.value * 3.1 - fx * 3.2) * (0.14 + 0.12 * storm) * (fx / 1.7);
        fAttr.setZ(i, flutter);
      }
      fAttr.needsUpdate = true;
      this.shFlagMesh.rotation.y = Math.sin(elapsedSec * 0.55) * 0.18;
    }

    // Falshöft lighthouse: fixed tourist white light ONLY at dusk/night, strictly OFF during daytime
    const lhLightFactor = computeFalshoftLightFactor(sunState.altDeg);
    const showLhLight = groundMix > 0.05 && lhLightFactor > 0.005;
    this.beaconMesh.visible = showLhLight;
    this.beaconMat.opacity = groundMix * lhLightFactor * 0.78;

    // Ærø northern tip (Skjoldnæs Fyr): brief warm-white flash strictly at night, completely off in daylight
    const aeroeFlash = computeAeroeLighthouseFlash(elapsedSec, sunState.altDeg);
    const showAeroeBeacon = groundMix > 0.05 && aeroeFlash > 0.01;
    this.aeroeBeaconSprite.visible = showAeroeBeacon;
    if (showAeroeBeacon) {
      this.aeroeBeaconMat.opacity = groundMix * aeroeFlash * clearSky;
      const s = 42 + 62 * aeroeFlash;
      this.aeroeBeaconSprite.scale.set(s, s, 1);
    } else {
      this.aeroeBeaconMat.opacity = 0;
    }

    // Position real geocentric Moon facing observer
    if (moonState.altDeg > -4) {
      this.moonMesh.visible = true;
      this.moonMesh.position.copy(moonState.localDir).multiplyScalar(CELESTIAL_SHELL_RADIUS_M);
      this.moonMesh.lookAt(this.tmpBeamLook);
      this.moonMat.uniforms.uSunDirWorld.value.copy(sunState.sceneDir);
      this.moonMat.uniforms.uOpacity.value =
        groundMix * clearSky * THREE.MathUtils.smoothstep(moonState.altDeg, -3, 2) * (1 - dayMix * 0.65);
    } else {
      this.moonMesh.visible = false;
    }

    for (const b of bodies) {
      if (b.kind !== 'planet') continue;
      const sp = this.planetSprites.get(b.id);
      if (!sp) continue;
      if (b.altDeg > -1.5) {
        sp.visible = true;
        sp.position.copy(b.localDir).multiplyScalar(CELESTIAL_SHELL_RADIUS_M);
        const magSize = THREE.MathUtils.clamp(38 - b.mag * 7.5, 16, 62);
        sp.scale.set(magSize, magSize, 1);
        const sm = sp.material as THREE.SpriteMaterial;
        if (!sm.userData.colorSet) {
          sm.color.set(b.color);
          sm.userData.colorSet = true;
        }
        sm.opacity =
          groundMix * clearSky *
          THREE.MathUtils.smoothstep(b.altDeg, -1.0, 4.0) *
          (1 - dayMix * 0.85);
      } else {
        sp.visible = false;
      }
    }

    // Periodic shooting star every ~9.5s during dark skies
    const mCycle = elapsedSec % 9.5;
    if (mCycle < 0.72 && dayMix < 0.35 && groundMix > 0.6) {
      const idx = Math.floor(elapsedSec / 9.5);
      const prog = mCycle / 0.72;
      const yaw = ((idx * 137.5) % 220) - 110;
      const azStart = THREE.MathUtils.degToRad(yaw);
      const azEnd = azStart + THREE.MathUtils.degToRad(14);
      const elStart = THREE.MathUtils.degToRad(26 + ((idx * 19) % 34));
      const elEnd = elStart - THREE.MathUtils.degToRad(14);
      const curEl = THREE.MathUtils.lerp(elStart, elEnd, prog);
      const curAz = THREE.MathUtils.lerp(azStart, azEnd, prog);
      const tailEl = THREE.MathUtils.lerp(elStart, elEnd, Math.max(0, prog - 0.18));
      const tailAz = THREE.MathUtils.lerp(azStart, azEnd, Math.max(0, prog - 0.18));
      this.tmpMeteorStart
        .set(
          Math.cos(curEl) * Math.sin(curAz),
          Math.sin(curEl),
          -Math.cos(curEl) * Math.cos(curAz)
        )
        .multiplyScalar(CELESTIAL_SHELL_RADIUS_M * 0.94);
      this.tmpMeteorEnd
        .set(
          Math.cos(tailEl) * Math.sin(tailAz),
          Math.sin(tailEl),
          -Math.cos(tailEl) * Math.cos(tailAz)
        )
        .multiplyScalar(CELESTIAL_SHELL_RADIUS_M * 0.94);
      const attr = this.meteorLine.geometry.attributes.position as THREE.BufferAttribute;
      attr.setXYZ(0, this.tmpMeteorStart.x, this.tmpMeteorStart.y, this.tmpMeteorStart.z);
      attr.setXYZ(1, this.tmpMeteorEnd.x, this.tmpMeteorEnd.y, this.tmpMeteorEnd.z);
      attr.needsUpdate = true;
      this.meteorLine.visible = true;
      this.meteorMat.opacity = groundMix * clearSky * Math.sin(prog * Math.PI) * (1 - dayMix);
    } else {
      this.meteorLine.visible = false;
    }

    // Live ISS satellite pass direction above Geltinger Bucht (throttled: 250ms visible / 1500ms far below horizon)
    let issPass: GeltingSkyTelemetry['issPass'] = null;
    if (issElements) {
      const issIntervalMs = this.lastIssAltDeg > -6 ? 250 : 1500;
      if (this.lastIssCheckMs === -Infinity || Math.abs(simMs - this.lastIssCheckMs) >= issIntervalMs) {
        this.lastIssCheckMs = simMs;
        const sunSceneDir = sunState.sceneDir;
        const iss = computeIssState(issElements, simDate, earthBodyQuat, DEFAULT_ISS_OVERRIDES, sunSceneDir);
        const rEarthKm = 6371;
        const satDistRatio = 1 + iss.altitudeKm / rEarthKm;
        const satVecScene = this.tmpIssDir.copy(iss.unitDirScene).multiplyScalar(satDistRatio).sub(enu.up);
        this.tmpEnuInv.copy(enu.basisQuat).invert();
        const satLocal = satVecScene.applyQuaternion(this.tmpEnuInv).normalize();
        const altDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(satLocal.y, -1, 1)));
        this.lastIssAltDeg = altDeg;
        if (altDeg > -2) {
          this.cachedIssLocalDir.copy(satLocal);
          this.cachedIssPass = { localDir: this.cachedIssLocalDir, altDeg, sunlit: iss.sunlit };
        } else {
          this.cachedIssPass = null;
        }
      }
      if (this.cachedIssPass) {
        this.issPassSprite.visible = dayMix < 0.75;
        this.issPassSprite.position.copy(this.cachedIssLocalDir).multiplyScalar(CELESTIAL_SHELL_RADIUS_M * 0.95);
        (this.issPassSprite.material as THREE.SpriteMaterial).opacity =
          groundMix * clearSky *
          THREE.MathUtils.smoothstep(this.cachedIssPass.altDeg, -1, 5) *
          (this.cachedIssPass.sunlit ? 0.95 : 0.35) *
          (1 - dayMix * 0.8);
        issPass = this.cachedIssPass;
      } else {
        this.issPassSprite.visible = false;
      }
    }

    // Position real-sky Andromeda Galaxy (M31) at its exact RA/Dec & parallactic orientation
    const m31 = computeAndromedaSkyFrame(enu);
    this.tmpAndromedaLocalDir.copy(m31.localDir);
    const andromedaOp =
      groundMix * clearSky *
      THREE.MathUtils.smoothstep(m31.altDeg, 1.0, 10.0) *
      (1 - dayMix * 0.98) *
      (1 - twiMix * 0.45);
    if (andromedaOp > 0.005) {
      this.andromedaMesh.visible = true;
      this.andromedaMesh.position.copy(m31.localDir).multiplyScalar(CELESTIAL_SHELL_RADIUS_M);
      this.andromedaMesh.quaternion.copy(m31.localBasisQuat);
      this.andromedaMat.uniforms.uOpacity.value = andromedaOp * 1.18;
    } else {
      this.andromedaMesh.visible = false;
    }

    return {
      enu,
      sunAltDeg: sunState.altDeg,
      skyBodies: bodies,
      polarLocalDir: this.polarLocalDir,
      andromedaLocalDir: this.tmpAndromedaLocalDir,
      andromedaAltDeg: m31.altDeg,
      issPass,
    };
  }
}
