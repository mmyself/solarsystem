import * as THREE from 'three';
import { MeshBasicNodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  atan,
  cameraPosition,
  cameraProjectionMatrix,
  clamp,
  cos,
  dot,
  exp,
  float,
  fract,
  instancedBufferAttribute,
  length,
  log,
  max,
  mix,
  modelViewMatrix,
  modelWorldMatrix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  sqrt,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  attachUniforms,
  createInstancedSpriteCloud,
  createPixelScaledSpriteScale,
  createSwappableTextureNode,
  tslFbm2D,
  type TslMaterialWithUniforms,
} from '../shaders/tslHelpers.ts';
import { getGalacticToSceneMatrix } from '../astronomy/ephemeris.ts';
import { textureCache } from '../core/textureCache.ts';
import { raDecToSceneDir } from '../data/nebulaeData.ts';
import { createGalaxyPhotoMaterial } from '../shaders/galaxyPhotoShader.ts';
import { makeRandom } from './proceduralTextures.ts';

export const GALACTIC_CENTER_DIST_LY = 26_670;
export const GALAXY_RADIUS_LY = 52_000;
export const SPIRAL_K = 3.95;
export const BAR_HALF_LEN_LY = 13_000;
export const BAR_ANGLE_RAD = 27 * (Math.PI / 180);

export type GalacticLandmarkId =
  | 'milky-way'
  | 'sgr-a'
  | 'lmc'
  | 'smc'
  | 'local-group'
  | 'cosmos-all'
  | 'deep-field'
  | 'virgo'
  | 'laniakea'
  | 'coma'
  | 'shapley'
  | 'cosmic-web'
  | 'observable-universe';

export interface GalacticLandmarkInfo {
  id: GalacticLandmarkId;
  name: string;
  subtitle: string;
  description: string;
  distFromSolLy: number;
  diameterLy: number;
  facts: Array<[string, string]>;
}

export const GALACTIC_LANDMARKS: Record<GalacticLandmarkId, GalacticLandmarkInfo> = {
  'milky-way': {
    id: 'milky-way',
    name: 'Milchstraße (Gesamtansicht)',
    subtitle: 'Balkenspiralgalaxie · Typ SBbc',
    description:
      'Unsere Heimatgalaxie mit einem ~26.000 Lj langen Zentralbalken, vier Haupt-Spiralarmen, dem lokalen Orion-Arm um unsere Sonne und den beiden Magellanschen Wolken als Begleiter.',
    distFromSolLy: GALACTIC_CENTER_DIST_LY,
    diameterLy: 105_000,
    facts: [
      ['Sterne', '100–400 Milliarden'],
      ['Umlaufzeit Sol', '~225 Mio. Jahre'],
      ['Zentralbalken', '~26.000 Lj (27°)'],
      ['Referenzbild', 'ESO / NASA / JPL-Caltech'],
    ],
  },
  'sgr-a': {
    id: 'sgr-a',
    name: 'Sagittarius A* (Zentrum)',
    subtitle: 'Galaktisches Zentrum · Supermassereiches Schwarzes Loch',
    description:
      'Das gravitative Herz der Milchstraße im Sternbild Schütze, umgeben vom extrem dichten zentralen Sternwulst (Bulge) und warm leuchtendem Zentralbalken.',
    distFromSolLy: GALACTIC_CENTER_DIST_LY,
    diameterLy: 26_000,
    facts: [
      ['Masse', '~4,15 Mio. Sonnenmassen'],
      ['Sternbild', 'Schütze (Sagittarius)'],
      ['Struktur', 'Bulge & 27°-Balken'],
      ['Typ', 'Supermassereiches SL'],
    ],
  },
  lmc: {
    id: 'lmc',
    name: 'Große Magellansche Wolke',
    subtitle: 'Zwerggalaxie (LMC) · Satellit der Milchstraße',
    description:
      'Größte Begleitgalaxie der Milchstraße am Südhimmel mit markantem zentralem Sternbalken und dem riesigen Tarantelnebel (30 Doradus).',
    distFromSolLy: 163_000,
    diameterLy: 32_000,
    facts: [
      ['Sternbild', 'Schwertfisch / Tafelberg'],
      ['Sterne', '~30 Milliarden'],
      ['Typ', 'Balken-Zwerggalaxie'],
      ['Bildquelle', 'NOIRLab / CTIO / DECam (SMASH)'],
    ],
  },
  smc: {
    id: 'smc',
    name: 'Kleine Magellansche Wolke',
    subtitle: 'Zwerggalaxie (SMC) · Satellit der Milchstraße',
    description:
      'Irreguläre Zwerggalaxie nahe der Großen Magellanschen Wolke; durch Gezeitenkräfte in die Länge gezogen und über eine Sternbrücke mit ihr verbunden.',
    distFromSolLy: 200_000,
    diameterLy: 18_900,
    facts: [
      ['Sternbild', 'Tukan'],
      ['Sterne', '~3 Milliarden'],
      ['Typ', 'Irreguläre Zwerggalaxie'],
      ['Bildquelle', 'NOIRLab / CTIO / DECam (SMASH)'],
    ],
  },
  'local-group': {
    id: 'local-group',
    name: 'Lokale Gruppe (Übersicht)',
    subtitle: 'Galaxiengruppe · > 50 Galaxien (~10 Mio. Lj)',
    description:
      'Unsere kosmische Heimatgruppe aus Milchstraße, Andromedagalaxie (M31), Dreiecksnebel (M33), den Magellanschen Wolken und dutzenden Zwerggalaxien.',
    distFromSolLy: 1_250_000,
    diameterLy: 10_000_000,
    facts: [
      ['Hauptgalaxien', 'Andromeda, Milchstraße, M33'],
      ['Mitglieder', '> 80 Galaxien'],
      ['Abstand M31', '2,54 Mio. Lj'],
      ['Superhaufen', 'Laniakea / Virgo'],
    ],
  },
  'cosmos-all': {
    id: 'cosmos-all',
    name: 'Kosmische Nachbarschaft (Alle 25 Galaxien)',
    subtitle: 'Lokales Universum · Umkreis bis 61 Mio. Lichtjahre',
    description:
      '3D-Gesamtansicht unserer Milchstraße, der Magellanschen Wolken, der Lokalen Gruppe und 22 realer Nachbargalaxien bis zum Eridanus-Haufen.',
    distFromSolLy: 61_000_000,
    diameterLy: 122_000_000,
    facts: [
      ['Galaxien im 3D-Raum', '25 (Milchstraße + 24)'],
      ['Reichweite', 'bis 61 Mio. Lj (NGC 1300)'],
      ['Gruppen', 'Lokale Gruppe, Sculptor, M81, Leo, Eridanus'],
      ['Navigation', 'Klick auf Label/Galaxie = Hinfliegen'],
    ],
  },
  'deep-field': {
    id: 'deep-field',
    name: 'Galaxienmeer (Roman & Hubble Deep Field)',
    subtitle: 'Tiefenfeld-Panorama · Abell 3128 & 2.200 Galaxien',
    description:
      'Ein Blick mitten in den tiefen extragalaktischen Raum (~225 Mio. Lj): Der gesamte Himmel ist übersät mit tausenden individuell gekippten Spiral- und Ellipsengalaxien – ergänzt um Nancy Grace Romans Tiefenfeld Abell 3128 (Dez. 2026).',
    distFromSolLy: 225_000_000,
    diameterLy: 550_000_000,
    facts: [
      ['Tiefenfeld-Fotos', '2.200 Galaxien + Roman Abell 3128'],
      ['Ausdehnung', '~550 Mio. Lichtjahre'],
      ['Quellen', 'NASA Roman (Dez. 2026) · 2MRS · Hubble'],
      ['Navigation', 'Weiter rauszoomen → Kosmischer Schaum'],
    ],
  },
  virgo: {
    id: 'virgo',
    name: 'Virgo-Galaxienhaufen',
    subtitle: 'Zentrum unseres lokalen Superhaufens · 54 Mio. Lj',
    description:
      'Massiver Galaxienhaufen im Sternbild Jungfrau mit rund 2.000 Galaxien um die Riesengalaxie M87 – sichtbar eingebettet in den realen 2MRS-Katalog.',
    distFromSolLy: 53_800_000,
    diameterLy: 15_000_000,
    facts: [
      ['Entfernung', '~53,8 Mio. Lichtjahre'],
      ['Galaxien', '~1.300–2.000'],
      ['Durchmesser', '~15 Mio. Lichtjahre'],
      ['Katalog', '2MRS (Huchra et al.)'],
    ],
  },
  laniakea: {
    id: 'laniakea',
    name: 'Laniakea-Superhaufen (2MRS)',
    subtitle: 'Heimat-Superhaufen · ~43.500 echte 2MRS-Galaxien',
    description:
      'Das gesamte gravitative Einzugsgebiet rund um Milchstraße, Virgo-Haufen, Großer Attraktor, Perseus-Pisces und Coma aus realen 2MASS-Rotverschiebungsdaten.',
    distFromSolLy: 215_000_000,
    diameterLy: 520_000_000,
    facts: [
      ['Katalog', '2MASS Redshift Survey (43.486 Galaxien)'],
      ['Ausdehnung', '~520 Mio. Lichtjahre'],
      ['Strukturen', 'Virgo, Großer Attraktor, Coma, Perseus'],
      ['Voids', 'Lokaler Void, Sculptor-Void'],
    ],
  },
  coma: {
    id: 'coma',
    name: 'Coma-Galaxienhaufen (Abell 1656)',
    subtitle: 'Dichtes Galaxiencluster · ~321 Mio. Lichtjahre',
    description:
      'Einer der dichtesten Galaxienhaufen des nahen Universums am Schnittpunkt großer kosmischer Filamente („Große Mauer“ CfA2).',
    distFromSolLy: 321_000_000,
    diameterLy: 36_000_000,
    facts: [
      ['Entfernung', '~321 Mio. Lichtjahre'],
      ['Galaxien', '> 1.000 große Galaxien'],
      ['Knoten', 'CfA2 Great Wall'],
      ['Typ', 'Reicher Galaxienhaufen'],
    ],
  },
  shapley: {
    id: 'shapley',
    name: 'Shapley-Superhaufen',
    subtitle: 'Größte Massenkonzentration im nahen Universum · ~650 Mio. Lj',
    description:
      'Gigantischer Zusammenschluss von über zwei Dutzend Galaxienhaufen hinter dem Großen Attraktor – dominiert die kosmische Strömung von Laniakea.',
    distFromSolLy: 650_000_000,
    diameterLy: 190_000_000,
    facts: [
      ['Entfernung', '~650 Mio. Lichtjahre'],
      ['Haufen', '> 25 massereiche Cluster'],
      ['Durchmesser', '~190 Mio. Lichtjahre'],
      ['Rolle', 'Gravitatives Schwergewicht'],
    ],
  },
  'cosmic-web': {
    id: 'cosmic-web',
    name: 'Kosmischer Schaum (Cosmic Web)',
    subtitle: 'Großräumige Struktur · Filamente, Superhaufen & Voids',
    description:
      'Durchfliegbares 3D-Netzwerk aus gravitativ verbundenen Galaxien-Filamenten, massereichen Superhaufen-Knoten und riesigen leeren Kosmos-Blasen (Voids).',
    distFromSolLy: 3_800_000_000,
    diameterLy: 28_000_000_000,
    facts: [
      ['Zellen', 'Voronoi-Filamente & dunkle Voids'],
      ['Zentrum', '2MRS-Katalog & Laniakea'],
      ['Reichweite', 'bis 39 Mrd. Lichtjahre'],
      ['Steuerung', 'Frei durchfliegbar (WASD / Scroll)'],
    ],
  },
  'observable-universe': {
    id: 'observable-universe',
    name: 'Beobachtbares Universum (Planck CMB)',
    subtitle: 'Kosmologischer Horizont · Radius 46,5 Mrd. Lichtjahre',
    description:
      'Durch die Ausdehnung des Raumes liegt der Horizont heute 46,5 Mrd. Lj entfernt (93 Mrd. Lj Durchmesser), obwohl das Licht nur 13,8 Mrd. Jahre unterwegs war – umhüllt von der ESA Planck SMICA Hintergrundstrahlung.',
    distFromSolLy: 46_500_000_000,
    diameterLy: 93_000_000_000,
    facts: [
      ['Durchmesser', '93 Mrd. Lj (Raumexpansion)'],
      ['Lichtlaufzeit', '13,8 Mrd. Jahre (seit Urknall)'],
      ['Horizont', 'Kosmische Hintergrundstrahlung (CMB)'],
      ['Messung', 'ESA Planck Mission (SMICA)'],
    ],
  },
};

export interface SpiralArmSpec {
  name: string;
  startAngleRad: number;
  weight: number;
  widthBaseLy: number;
  minRadiusLy: number;
  maxRadiusLy: number;
  roseRatio: number;
}

export const SPIRAL_ARMS: SpiralArmSpec[] = [
  {
    name: 'Scutum-Centaurus',
    startAngleRad: BAR_ANGLE_RAD,
    weight: 1.3,
    widthBaseLy: 2_350,
    minRadiusLy: 11_500,
    maxRadiusLy: 52_000,
    roseRatio: 0.14,
  },
  {
    name: 'Perseus',
    startAngleRad: BAR_ANGLE_RAD + Math.PI,
    weight: 1.3,
    widthBaseLy: 2_400,
    minRadiusLy: 11_500,
    maxRadiusLy: 52_000,
    roseRatio: 0.14,
  },
  {
    name: 'Sagittarius-Carina',
    startAngleRad: BAR_ANGLE_RAD + Math.PI * 0.5,
    weight: 1.0,
    widthBaseLy: 2_050,
    minRadiusLy: 12_200,
    maxRadiusLy: 49_000,
    roseRatio: 0.16,
  },
  {
    name: 'Norma-Outer',
    startAngleRad: BAR_ANGLE_RAD + Math.PI * 1.5,
    weight: 0.85,
    widthBaseLy: 2_100,
    minRadiusLy: 12_200,
    maxRadiusLy: 49_000,
    roseRatio: 0.11,
  },
];

/**
 * Evaluates logarithmic spiral arm radius matching `theta = armStart - K * ln(r / BAR_HALF_LEN_LY)`
 * wrapped smoothly past one full turn where needed.
 */
export function evaluateSpiralArmRadius(armStartRad: number, thetaRad: number, turns = 0): number {
  let dTheta = armStartRad - thetaRad + turns * Math.PI * 2;
  while (dTheta < -Math.PI) dTheta += Math.PI * 2;
  return BAR_HALF_LEN_LY * Math.exp(dTheta / SPIRAL_K);
}

export function getGalacticCenterScenePos(): THREE.Vector3 {
  const mat = getGalacticToSceneMatrix();
  return new THREE.Vector3(-GALACTIC_CENTER_DIST_LY, 0, 0).applyMatrix4(mat);
}

export function getMagellanicCloudScenePos(id: 'lmc' | 'smc'): THREE.Vector3 {
  if (id === 'lmc') {
    const dir = raDecToSceneDir(5.393, -69.756);
    return new THREE.Vector3(dir[0] * 163_000, dir[1] * 163_000, dir[2] * 163_000);
  }
  const dir = raDecToSceneDir(0.878, -72.828);
  return new THREE.Vector3(dir[0] * 200_000, dir[1] * 200_000, dir[2] * 200_000);
}

function gaussianPair(rnd: () => number): [number, number] {
  const u1 = Math.max(1e-7, rnd());
  const u2 = rnd() * Math.PI * 2;
  const r = Math.sqrt(-2 * Math.log(u1));
  return [r * Math.cos(u2), r * Math.sin(u2)];
}

function jsSmoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function createSoftGlowTexture(stops: Array<[number, string]>): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (const [offset, col] of stops) {
    grad.addColorStop(offset, col);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type TslVal = any;

function makeGalacticStarUniforms(opts: {
  nearFadeStart: number;
  nearFadeEnd: number;
  farFadeStart?: number;
  farFadeEnd?: number;
  minPx: number;
  maxPx: number;
  brightnessScale: number;
}) {
  return {
    uViewportHeight: uniform(1080),
    uPixelRatio: uniform(Math.min(window.devicePixelRatio || 1, 2)),
    uBrightness: uniform(0.72 * opts.brightnessScale),
    uSizeScale: uniform(1.0),
    uTime: uniform(0.0),
    uOverviewThin: uniform(0.0),
    uNearStart: uniform(opts.nearFadeStart),
    uNearEnd: uniform(opts.nearFadeEnd),
    uFarStart: uniform(opts.farFadeStart ?? 240_000),
    uFarEnd: uniform(opts.farFadeEnd ?? 720_000),
    uMinPx: uniform(opts.minPx),
    uMaxPx: uniform(opts.maxPx),
  };
}

type GalacticStarUniforms = ReturnType<typeof makeGalacticStarUniforms>;

function createGalacticStarCloud(
  positions: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
  alphas: Float32Array,
  u: GalacticStarUniforms
): THREE.Sprite {
  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3), 'vec3') as any;
  const aColor = instancedBufferAttribute(new THREE.InstancedBufferAttribute(colors, 3), 'vec3') as any;
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sizes, 1), 'float') as any;
  const aAlpha = instancedBufferAttribute(new THREE.InstancedBufferAttribute(alphas, 1), 'float') as any;

  const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
  const dist = max(mvPos.z.negate(), float(1.0));
  const phase = fract(sin(dot(aPos.xz, vec2(0.0127, 0.0311))).mul(43758.5453));
  const thinKeep = float(1.0).sub(smoothstep(0.18, 0.26, phase).mul(u.uOverviewThin).mul(0.94));
  const nearFade = smoothstep(u.uNearStart, u.uNearEnd, dist);
  const farAtten = float(1.0).sub(smoothstep(u.uFarStart, u.uFarEnd, dist));
  const vAlpha = aAlpha.mul(nearFade).mul(farAtten).mul(thinKeep);

  const projY = (cameraProjectionMatrix as any).element(1).element(1);
  const px = aSize.mul(projY).mul(u.uViewportHeight).mul(0.5).div(dist);
  const sizeScale = u.uSizeScale.mul(mix(float(1.0), float(0.72), u.uOverviewThin));
  const ptSize = clamp(px.mul(sizeScale).mul(u.uPixelRatio), u.uMinPx.mul(u.uPixelRatio), u.uMaxPx.mul(u.uPixelRatio));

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
    If(vAlpha.lessThan(0.004).or(thinKeep.lessThan(0.08)), () => {
      Discard();
    });
    const r = length(uv().sub(vec2(0.5))).mul(2.0);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const core = exp(r.mul(r).mul(-5.6));
    const halo = exp(r.mul(r).mul(-2.1)).mul(0.34);
    const twinkle = float(0.93).add(sin(u.uTime.mul(float(0.8).add(phase.mul(1.2))).add(phase.mul(6.2831))).mul(0.07));
    const glow = core.add(halo).mul(float(1.0).sub(smoothstep(0.10, 1.0, r)));
    const alpha = clamp(glow.mul(vAlpha).mul(u.uBrightness).mul(twinkle), 0.0, 1.0);
    If(alpha.lessThan(0.003), () => {
      Discard();
    });
    return vec4(aColor.mul(alpha), alpha);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  return createInstancedSpriteCloud(alphas.length, baseMat);
}

function makeGasCloudUniforms(isDust: boolean) {
  return {
    uViewportHeight: uniform(1080),
    uBrightness: uniform(0.72),
    uTime: uniform(0.0),
    uNearStart: uniform(isDust ? 350.0 : 220.0),
    uNearEnd: uniform(isDust ? 2500.0 : 2200.0),
    uFarShrink: uniform(1.0),
  };
}

type GasCloudUniforms = ReturnType<typeof makeGasCloudUniforms>;

function createGasCloud(
  positions: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
  alphas: Float32Array,
  isDust: boolean,
  u: GasCloudUniforms
): THREE.Sprite {
  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3), 'vec3') as any;
  const aColor = instancedBufferAttribute(new THREE.InstancedBufferAttribute(colors, 3), 'vec3') as any;
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sizes, 1), 'float') as any;
  const aAlpha = instancedBufferAttribute(new THREE.InstancedBufferAttribute(alphas, 1), 'float') as any;

  const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
  const dist = max(mvPos.z.negate(), float(1.0));
  const nearFade = smoothstep(u.uNearStart, u.uNearEnd, dist);
  const farAtten = float(1.0).sub(smoothstep(250000.0, 1500000.0, dist).mul(0.78));
  const vAlpha = aAlpha.mul(nearFade).mul(farAtten);
  const projY = (cameraProjectionMatrix as any).element(1).element(1);
  const px = aSize.mul(u.uFarShrink).mul(projY).mul(u.uViewportHeight).mul(0.5).div(dist);
  const ptSize = clamp(px, 2.0, 78.0);
  const phase = fract(sin(dot(aPos.xz, vec2(0.0173, 0.0297))).mul(43758.5453));

  const baseMat = new SpriteNodeMaterial({
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
    blending: isDust ? THREE.NormalBlending : THREE.AdditiveBlending,
    toneMapped: false,
  });
  baseMat.positionNode = aPos;
  baseMat.scaleNode = createPixelScaledSpriteScale(ptSize);

  const outNode = Fn(() => {
    If(dist.greaterThan(1800000.0).or(vAlpha.lessThan(0.004)), () => {
      Discard();
    });
    const r = length(uv().sub(vec2(0.5))).mul(2.0);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    if (isDust) {
      const puff = exp(r.mul(r).mul(-2.3)).mul(float(1.0).sub(smoothstep(0.08, 1.0, r)));
      const alpha = clamp(puff.mul(vAlpha).mul(mix(float(0.75), float(1.25), clamp(u.uBrightness, 0.0, 1.4))), 0.0, 0.65);
      If(alpha.lessThan(0.004), () => {
        Discard();
      });
      return vec4(aColor, alpha);
    }
    const shimmer = float(0.93).add(sin(u.uTime.mul(0.55).add(phase.mul(6.2831))).mul(0.07));
    const puff = exp(r.mul(r).mul(-2.7)).mul(float(1.0).sub(smoothstep(0.05, 1.0, r)));
    const alpha = clamp(puff.mul(vAlpha).mul(float(0.45).add(u.uBrightness.mul(0.85))).mul(shimmer), 0.0, 1.0);
    If(alpha.lessThan(0.003), () => {
      Discard();
    });
    return vec4(aColor.mul(alpha), alpha);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  return createInstancedSpriteCloud(alphas.length, baseMat);
}

function createGaiaDiscMaterial(): TslMaterialWithUniforms<THREE.Material> {
  const uBrightness = uniform(0.72);
  const uDiscOpacity = uniform(0.0);
  const uTime = uniform(0.0);
  const uGalTex = createSwappableTextureNode();
  const uHasTex = uniform(0.0);

  const baseMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    If(uDiscOpacity.lessThan(0.005), () => {
      Discard();
    });
    const localXZ = vec2(positionLocal.x, positionLocal.z);
    const r = length(localXZ);
    If(r.greaterThan(59000.0), () => {
      Discard();
    });

    const normR = r.div(52000.0);
    const outerMask = float(1.0).sub(smoothstep(40000.0, 58500.0, r));

    const cBar = 0.8910065;
    const sBar = 0.4539905;
    const barPos = vec2(localXZ.x.mul(cBar).add(localXZ.y.mul(sBar)), localXZ.x.mul(-sBar).add(localXZ.y.mul(cBar)));
    const barDist = length(vec2(barPos.x.div(14000.0), barPos.y.div(4600.0)));
    const barGlow = exp(barDist.mul(barDist).mul(-1.45));
    const coreBulge = exp(pow(r.div(5800.0), 1.35).negate()).mul(1.25);

    const colCore = vec3(1.0, 0.85, 0.62);
    const colMid = vec3(0.86, 0.82, 0.76);
    const colArm = vec3(0.56, 0.78, 1.0);
    const colH2 = vec3(1.0, 0.34, 0.56);
    const dustCol = vec3(0.045, 0.022, 0.016);

    const diskCol = vec3(0.0).toVar();
    const texLuma = float(0.0).toVar();
    const dustStrength = float(0.0).toVar();

    If(uHasTex.greaterThan(0.5), () => {
      const uvPhoto = vec2(float(0.5).sub(localXZ.y.div(118000.0)), float(0.5).sub(localXZ.x.div(118000.0)));
      const texCol = uGalTex.sample(clamp(uvPhoto, vec2(0.002), vec2(0.998))).rgb;
      texLuma.assign(dot(texCol, vec3(0.2126, 0.7152, 0.0722)));
      const ridgeMask = smoothstep(8500.0, 14500.0, r).mul(float(1.0).sub(smoothstep(34000.0, 55500.0, r)));
      const breath = float(0.92).add(sin(uTime.mul(0.75).add(r.mul(0.00025))).mul(0.08));
      const knotBoost = colH2.mul(0.12).add(colArm.mul(0.10)).mul(max(float(0.0), texLuma.sub(0.35))).mul(breath).mul(ridgeMask);
      diskCol.assign(pow(max(texCol, vec3(0.0)), vec3(0.92)).mul(1.15).add(colCore.mul(coreBulge.mul(0.24).add(barGlow.mul(0.16)))).add(knotBoost));
      dustStrength.assign(clamp(float(0.35).sub(texLuma).mul(0.65).mul(ridgeMask), 0.0, 0.45));
    }).Else(() => {
      const theta = atan(localXZ.y, localXZ.x);
      const logR = log(max(r, float(1500.0)).div(13000.0));
      const spiralCoord = vec2(logR.mul(3.2), theta.add(logR.mul(3.95)));
      const flowOffset = vec2(0.0, uTime.mul(0.018));

      const warp = tslFbm2D(spiralCoord.mul(2.1).add(flowOffset), 4);
      const fineTurb = tslFbm2D(spiralCoord.mul(5.2).sub(flowOffset.mul(0.7)).add(vec2(warp.mul(1.6))), 4);
      const filamentNoise = tslFbm2D(localXZ.mul(0.00028).add(vec2(warp.mul(1.4), fineTurb.mul(-1.2))), 4);

      const rNorm = max(r.div(13000.0), float(0.72));
      const spiralAngle = log(rNorm).mul(-3.95);
      const ridgeMask = smoothstep(8500.0, 14500.0, r).mul(float(1.0).sub(smoothstep(34000.0, 55500.0, r)));
      const starts = [0.471239, 0.471239 + 3.14159, 0.471239 + 1.5708, 0.471239 + 4.71239];
      const weights = [1.05, 1.05, 0.85, 0.72];

      let armSum: TslVal = float(0.0);
      let dustSum: TslVal = float(0.0);
      for (let i = 0; i < 4; i++) {
        const phase = theta.sub(float(starts[i]).add(spiralAngle)).add(warp.sub(0.5).mul(0.42));
        const dPhi = abs(atan(sin(phase), cos(phase)));
        const armW = mix(float(0.28), float(0.44), clamp(normR, 0.0, 1.0));
        const ar = dPhi.div(armW);
        armSum = armSum.add(exp(ar.mul(ar).negate()).mul(weights[i]).mul(ridgeMask));

        const dustPhase = phase.add(0.16).add(fineTurb.sub(0.5).mul(0.18));
        const dDust = abs(atan(sin(dustPhase), cos(dustPhase)));
        const dr = dDust.div(0.12);
        dustSum = dustSum.add(exp(dr.mul(dr).negate()).mul(ridgeMask).mul(float(0.65).add(fineTurb.mul(0.55))));
      }

      const orionR = float(26670.0).mul(exp(theta.div(-3.95)));
      const orionDist = abs(r.sub(orionR));
      const os = theta.div(0.54);
      const od = orionDist.div(2450.0);
      const orionArm = exp(od.mul(od).negate()).mul(exp(os.mul(os).negate())).mul(0.65);

      const baseDisc = exp(normR.mul(-2.55)).mul(0.30);
      const clumpyArms = armSum.mul(0.52).add(orionArm).mul(float(0.58).add(filamentNoise.mul(0.85)));
      const h2Raw = smoothstep(0.60, 0.88, fineTurb).mul(smoothstep(0.28, 1.05, armSum.add(orionArm)));
      const obRaw = smoothstep(0.55, 0.84, filamentNoise).mul(smoothstep(0.25, 0.95, armSum.add(orionArm)));
      const knotPhase = warp.mul(6.2831).add(fineTurb.mul(3.14));
      const breath = float(0.90).add(sin(uTime.mul(0.75).add(knotPhase)).mul(0.14));

      diskCol.assign(
        colCore.mul(coreBulge.mul(0.58).add(barGlow.mul(0.42)))
          .add(colMid.mul(baseDisc))
          .add(mix(colArm, colH2, h2Raw.mul(0.62)).mul(clumpyArms).mul(breath))
          .add(colArm.mul(obRaw).mul(0.24).mul(breath))
      );

      const veinMask = smoothstep(0.56, 0.82, filamentNoise)
        .mul(smoothstep(6500.0, 14000.0, r))
        .mul(float(1.0).sub(smoothstep(0.35, 0.85, coreBulge)));
      dustStrength.assign(clamp(dustSum.mul(0.62).add(veinMask.mul(0.42)), 0.0, 0.78));
    });

    const mixedCol = mix(diskCol, dustCol, dustStrength.mul(0.74));
    const V = normalize(cameraPosition.sub(positionWorld));
    const ndotv = abs(dot(normalize(normalWorld), V));
    const elevFade = pow(smoothstep(0.06, 0.48, ndotv), 1.15);

    const brightScale = float(0.48).add(uBrightness.mul(0.85));
    const signal = max(length(mixedCol), texLuma);
    const dustOpaqueBoost = dustStrength.mul(float(1.0).sub(smoothstep(18000.0, 52000.0, r))).mul(0.52);
    const alpha = clamp(smoothstep(0.03, 0.48, signal).mul(0.92).add(dustOpaqueBoost).mul(outerMask).mul(uDiscOpacity).mul(elevFade), 0.0, 0.94);
    If(alpha.lessThan(0.004), () => {
      Discard();
    });
    return vec4(mixedCol.mul(brightScale), alpha);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  return attachUniforms(baseMat, {
    uBrightness,
    uDiscOpacity,
    uTime,
    uGalTex,
    uHasTex,
  });
}

export class MilkyWay3D {
  public readonly root = new THREE.Group();
  public readonly galacticFrame = new THREE.Group();
  public readonly diskGroup = new THREE.Group();
  public readonly selectableMeshes: THREE.Mesh[] = [];

  private readonly starUniforms: GalacticStarUniforms;
  private readonly cloudUniforms: GasCloudUniforms;
  private readonly dustUniforms: GasCloudUniforms;
  private readonly mcStarUniforms: GalacticStarUniforms;
  private readonly mcCloudUniforms: GasCloudUniforms;

  private readonly starMat: TslMaterialWithUniforms<THREE.Material>;
  private readonly cloudMat: TslMaterialWithUniforms<THREE.Material>;
  private readonly dustMat: TslMaterialWithUniforms<THREE.Material>;
  private readonly discMat: TslMaterialWithUniforms<THREE.Material>;
  private readonly mcStarMat: TslMaterialWithUniforms<THREE.Material>;
  private readonly mcCloudMat: TslMaterialWithUniforms<THREE.Material>;

  private discMesh: THREE.Mesh | null = null;
  private coreHaloMat!: THREE.SpriteMaterial;
  private coreBrightMat!: THREE.SpriteMaterial;
  private farBeaconMat!: THREE.SpriteMaterial;
  private farBeaconSprite: THREE.Sprite | null = null;
  private readonly sgrHorizonGroup = new THREE.Group();
  private bhDiskMat: TslMaterialWithUniforms<THREE.Material> | null = null;
  private bhLensMat: TslMaterialWithUniforms<THREE.Material> | null = null;
  private bhLensMesh: THREE.Mesh | null = null;
  private romanCoreMat: TslMaterialWithUniforms<THREE.Material> | null = null;
  private romanCoreMesh: THREE.Mesh | null = null;
  private romanCoreRequested = false;
  private romanCoreTexFade = 0;
  private milkyWayHit: THREE.Mesh | null = null;

  private readonly lmcPos: THREE.Vector3;
  private readonly smcPos: THREE.Vector3;
  private readonly lmcPhotoMats: ReturnType<typeof createGalaxyPhotoMaterial>[] = [];
  private readonly smcPhotoMats: ReturnType<typeof createGalaxyPhotoMaterial>[] = [];
  private readonly lmcPhotoGroup = new THREE.Group();
  private readonly smcPhotoGroup = new THREE.Group();

  private readonly galacticInvMat: THREE.Matrix4;
  private visible = true;
  private brightnessVal = 0.72;
  private initialized = false;
  private pendingXrMode: boolean | null = null;
  private mwStarPoints: THREE.Object3D | null = null;
  private mwCloudPoints: THREE.Object3D | null = null;
  private mwDustPoints: THREE.Object3D | null = null;
  private mcStarPoints: THREE.Object3D | null = null;
  private mcCloudPoints: THREE.Object3D | null = null;

  constructor() {
    this.root.name = 'MilkyWay3D';
    const galMat = getGalacticToSceneMatrix();
    this.galacticInvMat = galMat.clone().invert();
    this.lmcPos = getMagellanicCloudScenePos('lmc');
    this.smcPos = getMagellanicCloudScenePos('smc');

    this.galacticFrame.name = 'MilkyWayGalacticFrame';
    this.galacticFrame.setRotationFromMatrix(galMat);
    this.root.add(this.galacticFrame);

    // Center diskGroup on Galactic Center (-26,670 Lj along local X from Sol)
    this.diskGroup.name = 'MilkyWayDisk';
    this.diskGroup.position.set(-GALACTIC_CENTER_DIST_LY, 0, 0);
    this.galacticFrame.add(this.diskGroup);

    this.starUniforms = makeGalacticStarUniforms({
      nearFadeStart: 12,
      nearFadeEnd: 90,
      farFadeStart: 240_000,
      farFadeEnd: 720_000,
      minPx: 1.1,
      maxPx: 4.8,
      brightnessScale: 1.15,
    });
    this.starMat = attachUniforms(new THREE.Material(), this.starUniforms) as TslMaterialWithUniforms<THREE.Material>;
    this.cloudUniforms = makeGasCloudUniforms(false);
    this.cloudMat = attachUniforms(new THREE.Material(), this.cloudUniforms) as TslMaterialWithUniforms<THREE.Material>;
    this.dustUniforms = makeGasCloudUniforms(true);
    this.dustMat = attachUniforms(new THREE.Material(), this.dustUniforms) as TslMaterialWithUniforms<THREE.Material>;
    this.discMat = createGaiaDiscMaterial();
    this.mcStarUniforms = makeGalacticStarUniforms({
      nearFadeStart: 40,
      nearFadeEnd: 350,
      farFadeStart: 95_000,
      farFadeEnd: 260_000,
      minPx: 1.1,
      maxPx: 2.6,
      brightnessScale: 1.65,
    });
    this.mcStarMat = attachUniforms(new THREE.Material(), this.mcStarUniforms) as TslMaterialWithUniforms<THREE.Material>;
    this.mcCloudUniforms = makeGasCloudUniforms(false);
    this.mcCloudMat = attachUniforms(new THREE.Material(), this.mcCloudUniforms) as TslMaterialWithUniforms<THREE.Material>;
    this.mcCloudMat.uniforms.uBrightness.value = 0.72 * 1.95;
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    const rnd = makeRandom(202607);

    // ------------------------------------------------------------------
    // Layer 1: 95,000 3D Galactic Stars (1 draw call)
    // ------------------------------------------------------------------
    const starPoints = this.buildGalacticStars(rnd);
    starPoints.renderOrder = 3;
    this.mwStarPoints = starPoints;
    this.diskGroup.add(starPoints);

    // ------------------------------------------------------------------
    // Layer 2: 5,400 Fly-Through Gas/H-II Knots + 2,400 Dark Dust Lanes
    // ------------------------------------------------------------------
    const { cloudPoints, dustPoints } = this.buildGasAndDustClouds(rnd);
    cloudPoints.renderOrder = 1;
    dustPoints.renderOrder = 2;
    this.mwCloudPoints = cloudPoints;
    this.mwDustPoints = dustPoints;
    this.diskGroup.add(cloudPoints, dustPoints);

    // ------------------------------------------------------------------
    // Layer 3: Living Photographic Barred-Spiral Disc + Sagittarius A* Core
    // ------------------------------------------------------------------
    void textureCache.load('/textures/galaxies/milkyway-top.jpg', { srgb: true, anisotropy: 4 }, (tex) => {
      this.discMat.uniforms.uGalTex.value = tex;
      this.discMat.uniforms.uHasTex.value = 1.0;
    });
    const discGeo = new THREE.PlaneGeometry(122_000, 122_000);
    discGeo.rotateX(-Math.PI / 2);
    this.discMesh = new THREE.Mesh(discGeo, this.discMat);
    this.discMesh.renderOrder = -1;
    this.discMesh.frustumCulled = false;
    this.diskGroup.add(this.discMesh);

    const haloTex = createSoftGlowTexture([
      [0.0, 'rgba(255, 232, 185, 0.95)'],
      [0.25, 'rgba(255, 198, 120, 0.45)'],
      [0.65, 'rgba(220, 145, 70, 0.10)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]);
    this.coreHaloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.50,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const coreHalo = new THREE.Sprite(this.coreHaloMat);
    coreHalo.scale.setScalar(10_500);
    coreHalo.renderOrder = 3;
    this.diskGroup.add(coreHalo);

    this.farBeaconMat = new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xffd58a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.farBeaconSprite = new THREE.Sprite(this.farBeaconMat);
    this.farBeaconSprite.scale.setScalar(120_000);
    this.farBeaconSprite.visible = false;
    this.farBeaconSprite.renderOrder = 4;
    this.diskGroup.add(this.farBeaconSprite);

    const coreTex = createSoftGlowTexture([
      [0.0, 'rgba(255, 252, 238, 1.0)'],
      [0.22, 'rgba(255, 224, 165, 0.72)'],
      [0.65, 'rgba(255, 180, 95, 0.16)'],
      [1.0, 'rgba(0, 0, 0, 0)'],
    ]);
    this.coreBrightMat = new THREE.SpriteMaterial({
      map: coreTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const coreBright = new THREE.Sprite(this.coreBrightMat);
    coreBright.scale.setScalar(2_200);
    coreBright.renderOrder = 4;
    this.diskGroup.add(coreBright);

    // Relativistic Sagittarius A* black-hole core (shadow + Doppler-beamed accretion disk + gravitational lens halo)
    const bhSphere = new THREE.Mesh(
      new THREE.SphereGeometry(28, 32, 24),
      new THREE.MeshBasicMaterial({ color: 0x010103 })
    );
    bhSphere.renderOrder = 5;

    const bhDiskTimeU = uniform(0);
    const bhDiskBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const bhDiskOut = Fn(() => {
      const loc = positionLocal.xy;
      const r = length(loc);
      If(r.lessThan(31.0).or(r.greaterThan(120.0)), () => {
        Discard();
      });
      const ang = atan(loc.y, loc.x);
      const kepler = ang.add(float(14.0).div(sqrt(r))).sub(bhDiskTimeU.mul(1.15));
      const spiral = float(0.52).add(sin(kepler.mul(4.0).add(sin(r.mul(0.16).sub(bhDiskTimeU.mul(0.8))))).mul(0.48));
      const rings = float(0.65).add(sin(r.mul(0.45).sub(bhDiskTimeU.mul(2.2))).mul(0.35));
      const pr = r.sub(36.0).div(4.2);
      const photonRing = exp(pr.mul(pr).negate()).mul(2.4);
      const radial = smoothstep(31.0, 38.0, r).mul(float(1.0).sub(smoothstep(44.0, 120.0, r)));

      const localTan = normalize(vec3(loc.y.negate(), loc.x, 0.0001));
      const tangWorld = normalize(modelWorldMatrix.mul(vec4(localTan, 0.0)).xyz);
      const toCam = normalize(cameraPosition.sub(positionWorld));
      const approach = dot(tangWorld, toCam);
      const doppler = pow(clamp(float(1.0).add(approach.mul(0.65)), 0.24, 1.85), 2.15);

      const recCol = vec3(0.95, 0.20, 0.03);
      const midCol = vec3(1.0, 0.58, 0.16);
      const appCol = vec3(0.72, 0.90, 1.0);
      const dopMix = clamp(approach.mul(0.5).add(0.5), 0.0, 1.0);
      const baseHot = mix(
        mix(recCol, midCol, clamp(dopMix.mul(2.0), 0.0, 1.0)),
        appCol,
        clamp(dopMix.sub(0.5).mul(2.0), 0.0, 1.0)
      );
      const hotCol = mix(baseHot, vec3(0.95, 0.98, 1.0), clamp(photonRing.mul(0.38), 0.0, 0.78));
      const lum = radial.mul(float(0.48).add(spiral.mul(rings).mul(0.85))).add(photonRing).mul(doppler);
      const alpha = clamp(lum.mul(0.90), 0.0, 0.96);
      If(alpha.lessThan(0.008), () => {
        Discard();
      });
      return vec4(hotCol.mul(lum).mul(1.45), alpha);
    })();
    bhDiskBaseMat.colorNode = bhDiskOut.rgb;
    bhDiskBaseMat.opacityNode = bhDiskOut.a;
    this.bhDiskMat = attachUniforms(bhDiskBaseMat, { uTime: bhDiskTimeU });
    const bhDisk = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), this.bhDiskMat);
    bhDisk.rotation.x = Math.PI * 0.38;
    bhDisk.rotation.z = 0.25;
    bhDisk.renderOrder = 6;

    const bhLensTimeU = uniform(0);
    const bhLensBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const bhLensOut = Fn(() => {
      const loc = positionLocal.xy;
      const r = length(loc);
      If(r.lessThan(27.0).or(r.greaterThan(86.0)), () => {
        Discard();
      });
      const eD = r.sub(33.5).div(3.4);
      const einstein = exp(eD.mul(eD).negate());
      const aD = r.sub(39.5).div(6.5);
      const upperArch = exp(aD.mul(aD).negate()).mul(smoothstep(0.15, 0.85, abs(loc.y.div(max(r, float(1.0))))));
      const hD = r.sub(40.0).div(11.0);
      const halo = exp(hD.mul(hD).negate()).mul(0.36);
      const ang = atan(loc.y, loc.x);
      const shimmer = float(0.85).add(sin(ang.mul(5.0).sub(bhLensTimeU.mul(1.8))).mul(0.15));
      const dopBias = clamp(float(0.88).sub(loc.x.div(max(r, float(1.0))).mul(0.32)), 0.45, 1.25);
      const col = mix(vec3(1.0, 0.44, 0.10), vec3(0.92, 0.95, 1.0), clamp(einstein.add(upperArch.mul(0.4)), 0.0, 1.0));
      const alpha = clamp(einstein.mul(0.95).add(upperArch.mul(0.68)).add(halo).mul(shimmer).mul(dopBias), 0.0, 0.94);
      If(alpha.lessThan(0.008), () => {
        Discard();
      });
      return vec4(col.mul(float(1.25).add(einstein.mul(1.15))), alpha);
    })();
    bhLensBaseMat.colorNode = bhLensOut.rgb;
    bhLensBaseMat.opacityNode = bhLensOut.a;
    this.bhLensMat = attachUniforms(bhLensBaseMat, { uTime: bhLensTimeU });
    this.bhLensMesh = new THREE.Mesh(new THREE.PlaneGeometry(176, 176), this.bhLensMat);
    this.bhLensMesh.renderOrder = 6;

    const romanMapNode = createSwappableTextureNode();
    const romanHasTexU = uniform(0.0);
    const romanOpacityU = uniform(0.0);
    const romanCoreBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const romanCoreOut = Fn(() => {
      If(romanHasTexU.lessThan(0.5).or(romanOpacityU.lessThan(0.005)), () => {
        Discard();
      });
      const vUv = uv();
      const r = length(vUv.sub(vec2(0.5))).mul(2.0);
      const mask = float(1.0).sub(smoothstep(0.45, 0.98, r));
      If(mask.lessThan(0.005), () => {
        Discard();
      });
      const texCol = romanMapNode.sample(vUv).rgb;
      const coreDip = smoothstep(0.06, 0.28, r);
      return vec4(texCol.mul(mask).mul(float(0.35).add(coreDip.mul(0.65))), mask.mul(romanOpacityU));
    })();
    romanCoreBaseMat.colorNode = romanCoreOut.rgb;
    romanCoreBaseMat.opacityNode = romanCoreOut.a;
    this.romanCoreMat = attachUniforms(romanCoreBaseMat, {
      uMap: romanMapNode,
      uHasTex: romanHasTexU,
      uOpacity: romanOpacityU,
    });
    this.romanCoreMesh = new THREE.Mesh(new THREE.PlaneGeometry(360, 240), this.romanCoreMat);
    this.romanCoreMesh.renderOrder = 3;

    this.sgrHorizonGroup.add(this.romanCoreMesh, bhSphere, bhDisk, this.bhLensMesh);
    this.sgrHorizonGroup.visible = false;
    this.diskGroup.add(this.sgrHorizonGroup);

    const sgrHit = new THREE.Mesh(
      new THREE.SphereGeometry(1_800, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    sgrHit.userData.interstellarType = 'galactic';
    sgrHit.userData.galacticId = 'sgr-a';
    this.diskGroup.add(sgrHit);
    this.selectableMeshes.push(sgrHit);

    // Whole-Milky-Way hit proxy active outside the disk so clicking MW from LMC/Local Group/far galaxies returns home
    this.milkyWayHit = new THREE.Mesh(
      new THREE.SphereGeometry(56_000, 14, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.milkyWayHit.userData.interstellarType = 'galactic';
    this.milkyWayHit.userData.galacticId = 'milky-way';
    this.milkyWayHit.visible = false;
    this.diskGroup.add(this.milkyWayHit);
    this.selectableMeshes.push(this.milkyWayHit);

    // ------------------------------------------------------------------
    // Layer 4: Large & Small Magellanic Clouds (2 batched draw calls)
    // ------------------------------------------------------------------
    this.buildMagellanicClouds(rnd);
    this.setBrightness(this.brightnessVal);
    if (this.pendingXrMode !== null) {
      this.setXrMode(this.pendingXrMode);
    }
  }

  private sampleBarPos(
    rnd: () => number,
    scaleLen: number,
    scaleWidth: number,
    scaleHeight: number
  ): [number, number, number] {
    const [gx, gz] = gaussianPair(rnd);
    const [gy] = gaussianPair(rnd);
    const lx = Math.max(-BAR_HALF_LEN_LY * 1.4, Math.min(BAR_HALF_LEN_LY * 1.4, gx * scaleLen));
    const taper = Math.max(0.45, 1.0 - (Math.abs(lx) / BAR_HALF_LEN_LY) * 0.45);
    const lz = gz * scaleWidth * taper;
    const ly = gy * scaleHeight * (0.48 + 0.52 * Math.exp(-Math.abs(lx) / 5_500));

    const c = Math.cos(BAR_ANGLE_RAD);
    const s = Math.sin(BAR_ANGLE_RAD);
    return [lx * c - lz * s, ly, lx * s + lz * c];
  }

  private sampleSpiralArmPos(
    rnd: () => number,
    arm: SpiralArmSpec,
    radialBiasPower = 0.88,
    dustInnerShift = false
  ): { x: number; y: number; z: number; r: number; ridgeOffset: number } {
    const t = Math.pow(rnd(), radialBiasPower);
    const r = arm.minRadiusLy + t * (arm.maxRadiusLy - arm.minRadiusLy);
    const baseTheta = arm.startAngleRad - SPIRAL_K * Math.log(r / BAR_HALF_LEN_LY);
    const [gRadial, gVert] = gaussianPair(rnd);
    const armWidth = arm.widthBaseLy * (0.85 + 0.55 * (r / GALAXY_RADIUS_LY));
    const radialOffset = dustInnerShift
      ? -armWidth * (0.34 + Math.abs(gRadial) * 0.24)
      : gRadial * armWidth * 0.55;
    const rr = Math.max(8_500, r + radialOffset);
    const theta = baseTheta + (rnd() - 0.5) * 0.08;
    const hScale = dustInnerShift ? 230 : 380 + (rr / GALAXY_RADIUS_LY) * 560;
    return {
      x: rr * Math.cos(theta),
      y: gVert * hScale,
      z: rr * Math.sin(theta),
      r: rr,
      ridgeOffset: Math.abs(gRadial),
    };
  }

  private sampleOrionSpurPos(rnd: () => number, dustShift = false): { x: number; y: number; z: number; r: number } {
    const theta = -0.52 + rnd() * 1.14; // Spans right across Sol at theta = 0
    const rBase = GALACTIC_CENTER_DIST_LY * Math.exp(-theta / SPIRAL_K);
    const [gR, gY] = gaussianPair(rnd);
    const dr = dustShift ? -1_050 - Math.abs(gR) * 450 : gR * 1_650;
    const rr = rBase + dr;
    const h = dustShift ? 200 : 350;
    return {
      x: rr * Math.cos(theta),
      y: gY * h,
      z: rr * Math.sin(theta),
      r: rr,
    };
  }

  private buildGalacticStars(rnd: () => number): THREE.Object3D {
    const TARGET_STARS = 95_000;
    const positions = new Float32Array(TARGET_STARS * 3);
    const colors = new Float32Array(TARGET_STARS * 3);
    const sizes = new Float32Array(TARGET_STARS);
    const alphas = new Float32Array(TARGET_STARS);

    const totalArmWeight = SPIRAL_ARMS.reduce((s, a) => s + a.weight, 0);
    const pickArm = () => {
      let v = rnd() * totalArmWeight;
      for (const a of SPIRAL_ARMS) {
        v -= a.weight;
        if (v <= 0) return a;
      }
      return SPIRAL_ARMS[0];
    };

    let idx = 0;
    while (idx < TARGET_STARS) {
      const pick = rnd();
      let x = 0;
      let y = 0;
      let z = 0;
      let rC = 0;
      let temp = 0.5; // 0 = warm gold, 1 = hot blue-white
      let bright = 0.5;

      if (pick < 0.24) {
        // Bulge + 27° Central Bar (~23,000 stars)
        if (rnd() < 0.42) {
          const [g1, g2] = gaussianPair(rnd);
          const [g3] = gaussianPair(rnd);
          x = g1 * 2_900;
          y = g2 * 1_850;
          z = g3 * 2_900;
          rC = Math.hypot(x, z);
          temp = 0.08 + rnd() * 0.22;
          bright = 0.55 + rnd() * 0.45;
        } else {
          [x, y, z] = this.sampleBarPos(rnd, 6_000, 2_550, 1_400);
          rC = Math.hypot(x, z);
          temp = 0.14 + rnd() * 0.28;
          bright = 0.42 + rnd() * 0.45;
        }
      } else if (pick < 0.96) {
        // 4 Main Spiral Arms + Local Orion Spur bounded neatly to the arms (no outer halo confetti)
        if (rnd() < 0.12) {
          const s = this.sampleOrionSpurPos(rnd, false);
          x = s.x;
          y = s.y * 0.8;
          z = s.z;
          rC = s.r;
          temp = 0.48 + rnd() * 0.52;
          bright = 0.36 + rnd() * 0.48;
        } else {
          const arm = pickArm();
          const s = this.sampleSpiralArmPos(rnd, arm, 0.88, false);
          // Re-tighten radial dispersion strictly around spiral arm ridges and cap radius <= 47,500 Lj
          const armAng = arm.startAngleRad - SPIRAL_K * Math.log(Math.max(BAR_HALF_LEN_LY, s.r) / BAR_HALF_LEN_LY);
          const clampR = Math.min(47_500, s.r);
          const [gSpine, gH] = gaussianPair(rnd);
          const tightR = Math.min(47_500, Math.max(8_800, clampR + gSpine * arm.widthBaseLy * 0.42));
          x = tightR * Math.cos(armAng + (rnd() - 0.5) * 0.06);
          y = gH * (280 + (tightR / GALAXY_RADIUS_LY) * 340);
          z = tightR * Math.sin(armAng + (rnd() - 0.5) * 0.06);
          rC = tightR;
          const spineFactor = Math.exp(-Math.abs(gSpine) * 0.95);
          temp = Math.min(1, 0.35 + spineFactor * 0.45 + rnd() * 0.25);
          bright = 0.30 + spineFactor * 0.38 + rnd() * 0.28;
        }
      } else {
        // Subtle flat inner disk fill only (<= 38,000 Lj)
        const theta = rnd() * Math.PI * 2;
        const rr = Math.min(38_000, -Math.log(Math.max(1e-5, 1 - rnd() * 0.95)) * 13_500);
        const [, gy] = gaussianPair(rnd);
        x = rr * Math.cos(theta);
        y = Math.max(-450, Math.min(450, gy * 320));
        z = rr * Math.sin(theta);
        rC = rr;
        temp = 0.24 + rnd() * 0.42;
        bright = 0.15 + rnd() * 0.17;
      }

      // Sol-neighborhood density compensation: real 18,184 HYG stars dominate cleanly around Sol
      const dSol = Math.hypot(x - GALACTIC_CENTER_DIST_LY, y, z);
      if (dSol < 950) {
        const keepProb = jsSmoothstep(220, 950, dSol);
        if (rnd() > keepProb) continue;
      }

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      // Realistic Gaia star color palette (warm core gold -> clean white -> soft blue-white arm stars)
      const radialBlue = Math.min(1, rC / 40_000);
      const tMix = Math.max(0, Math.min(1, temp * 0.75 + radialBlue * 0.25));
      let cr: number;
      let cg: number;
      let cb: number;
      if (tMix < 0.45) {
        const k = tMix / 0.45;
        cr = 1.0;
        cg = 0.79 + 0.16 * k;
        cb = 0.52 + 0.38 * k;
      } else {
        const k = (tMix - 0.45) / 0.55;
        cr = 1.0 - 0.28 * k;
        cg = 0.95 - 0.09 * k;
        cb = 0.90 + 0.10 * k;
      }

      colors[idx * 3] = cr;
      colors[idx * 3 + 1] = cg;
      colors[idx * 3 + 2] = cb;
      sizes[idx] = 24 + bright * 58;
      alphas[idx] = 0.28 + bright * 0.62;
      idx++;
    }

    const pts = createGalacticStarCloud(positions, colors, sizes, alphas, this.starUniforms);
    pts.frustumCulled = false;
    return pts;
  }

  private buildGasAndDustClouds(rnd: () => number): {
    cloudPoints: THREE.Object3D;
    dustPoints: THREE.Object3D;
  } {
    const CLOUD_COUNT = 5_400;
    const DUST_COUNT = 2_400;

    const cPos = new Float32Array(CLOUD_COUNT * 3);
    const cCol = new Float32Array(CLOUD_COUNT * 3);
    const cSize = new Float32Array(CLOUD_COUNT);
    const cAlpha = new Float32Array(CLOUD_COUNT);

    const totalArmWeight = SPIRAL_ARMS.reduce((s, a) => s + a.weight, 0);
    const pickArm = () => {
      let v = rnd() * totalArmWeight;
      for (const a of SPIRAL_ARMS) {
        v -= a.weight;
        if (v <= 0) return a;
      }
      return SPIRAL_ARMS[0];
    };

    // ~110 clumpy star-forming super-complexes along spiral arms & Orion Spur
    const knotCenters: Array<{ x: number; y: number; z: number; isH2: boolean }> = [];
    for (let k = 0; k < 110; k++) {
      const s =
        rnd() < 0.14
          ? this.sampleOrionSpurPos(rnd, false)
          : this.sampleSpiralArmPos(rnd, pickArm(), 0.88, false);
      knotCenters.push({ x: s.x, y: s.y * 0.5, z: s.z, isH2: rnd() < 0.56 });
    }

    for (let i = 0; i < CLOUD_COUNT; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      let cr = 0.7;
      let cg = 0.8;
      let cb = 0.98;
      let size = 2_400;
      let alpha = 0.045;

      if (i < 1_150) {
        // Golden bulge & central bar star clouds
        [x, y, z] = this.sampleBarPos(rnd, 6_000, 2_800, 1_350);
        cr = 0.98;
        cg = 0.80 + rnd() * 0.1;
        cb = 0.50 + rnd() * 0.12;
        size = 2_000 + rnd() * 2_200;
        alpha = 0.048 + rnd() * 0.042;
      } else if (i < 2_550) {
        // Clumpy Andromeda-style star-forming knots (vivid rose-magenta H-II + sapphire OB associations)
        const knot = knotCenters[i % knotCenters.length];
        const [gx, gz] = gaussianPair(rnd);
        const [gy] = gaussianPair(rnd);
        x = knot.x + gx * 820;
        y = knot.y + gy * 240;
        z = knot.z + gz * 820;
        if (knot.isH2 && rnd() < 0.72) {
          cr = 0.98;
          cg = 0.36 + rnd() * 0.18;
          cb = 0.58 + rnd() * 0.14;
          size = 1_100 + rnd() * 1_450;
          alpha = 0.068 + rnd() * 0.065;
        } else {
          cr = 0.58 + rnd() * 0.16;
          cg = 0.76 + rnd() * 0.14;
          cb = 1.0;
          size = 1_400 + rnd() * 1_650;
          alpha = 0.055 + rnd() * 0.052;
        }
      } else {
        // Feathery arm star clouds along spiral ridges
        if (rnd() < 0.12) {
          const s = this.sampleOrionSpurPos(rnd, false);
          x = s.x;
          y = s.y;
          z = s.z;
        } else {
          const arm = pickArm();
          const s = this.sampleSpiralArmPos(rnd, arm, 0.86, false);
          x = s.x;
          y = s.y;
          z = s.z;
        }
        const warmMix = rnd() * 0.4;
        cr = 0.65 + warmMix * 0.30;
        cg = 0.78 + warmMix * 0.12;
        cb = 0.96 - warmMix * 0.18;
        size = 1_750 + rnd() * 2_200;
        alpha = 0.040 + rnd() * 0.042;
      }

      cPos[i * 3] = x;
      cPos[i * 3 + 1] = y;
      cPos[i * 3 + 2] = z;
      cCol[i * 3] = cr;
      cCol[i * 3 + 1] = cg;
      cCol[i * 3 + 2] = cb;
      cSize[i] = size;
      cAlpha[i] = alpha;
    }

    const cloudGeo = new THREE.BufferGeometry();
    cloudGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
    cloudGeo.setAttribute('aColor', new THREE.BufferAttribute(cCol, 3));
    cloudGeo.setAttribute('aSize', new THREE.BufferAttribute(cSize, 1));
    cloudGeo.setAttribute('aAlpha', new THREE.BufferAttribute(cAlpha, 1));

    const dPos = new Float32Array(DUST_COUNT * 3);
    const dCol = new Float32Array(DUST_COUNT * 3);
    const dSize = new Float32Array(DUST_COUNT);
    const dAlpha = new Float32Array(DUST_COUNT);

    for (let i = 0; i < DUST_COUNT; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      if (i < 240) {
        [x, y, z] = this.sampleBarPos(rnd, 6_800, 1_400, 260);
      } else if (i < 480) {
        const s = this.sampleOrionSpurPos(rnd, true);
        x = s.x;
        y = s.y;
        z = s.z;
      } else if (i < 1_900) {
        // Concave main spiral arm dust lanes
        const arm = pickArm();
        const s = this.sampleSpiralArmPos(rnd, arm, 0.88, true);
        x = s.x;
        y = s.y;
        z = s.z;
      } else {
        // Feathery inter-arm dust spurs branching outward
        const arm = pickArm();
        const s = this.sampleSpiralArmPos(rnd, arm, 0.86, false);
        const [gx, gz] = gaussianPair(rnd);
        x = s.x + gx * 1_650;
        y = s.y * 0.55;
        z = s.z + gz * 1_650;
      }
      dPos[i * 3] = x;
      dPos[i * 3 + 1] = y;
      dPos[i * 3 + 2] = z;
      dCol[i * 3] = 0.047;
      dCol[i * 3 + 1] = 0.024;
      dCol[i * 3 + 2] = 0.016;
      dSize[i] = 900 + rnd() * 2_300;
      dAlpha[i] = 0.16 + rnd() * 0.18;
    }

    const cloudPoints = createGasCloud(cPos, cCol, cSize, cAlpha, false, this.cloudUniforms);
    cloudPoints.frustumCulled = false;
    const dustPoints = createGasCloud(dPos, dCol, dSize, dAlpha, true, this.dustUniforms);
    dustPoints.frustumCulled = false;
    return { cloudPoints, dustPoints };
  }

  private buildMagellanicCloudPhotoRig(
    group: THREE.Group,
    pos: THREE.Vector3,
    photoUrl: string,
    width: number,
    height: number,
    uvOffset: [number, number],
    seed: number,
    matsOut: ReturnType<typeof createGalaxyPhotoMaterial>[]
  ): void {
    group.position.copy(pos);
    const solNormal = pos.clone().negate();
    if (solNormal.lengthSq() < 1e-4) solNormal.set(0, 0, 1);
    else solNormal.normalize();

    const refUp =
      Math.abs(solNormal.y) > 0.94 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const axisRight = new THREE.Vector3().crossVectors(refUp, solNormal).normalize();
    const axisUp = new THREE.Vector3().crossVectors(solNormal, axisRight).normalize();
    const basisMat = new THREE.Matrix4().makeBasis(axisRight, axisUp, solNormal);
    group.quaternion.setFromRotationMatrix(basisMat);
    this.root.add(group);

    const planeGeo = new THREE.PlaneGeometry(1, 1);
    void textureCache.load(photoUrl, { srgb: true, anisotropy: 4 }, (tex) => {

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
        { axis: 'z', rx: 0, ry: 0, offset: -height * 0.08, depth: -1, wScale: 1.04, hScale: 1.04, op: 0.34, preserveDust: false },
        { axis: 'z', rx: 0, ry: 0, offset: 0, depth: 0, wScale: 1.0, hScale: 1.0, op: 0.92, preserveDust: true },
        { axis: 'z', rx: 0, ry: 0, offset: height * 0.08, depth: 1, wScale: 1.04, hScale: 1.04, op: 0.34, preserveDust: false },
        { axis: 'x', rx: 0, ry: Math.PI / 2, offset: 0, depth: 0, wScale: 0.56, hScale: 0.95, op: 0.58, preserveDust: false },
        { axis: 'y', rx: -Math.PI / 2, ry: 0, offset: 0, depth: 0, wScale: 0.95, hScale: 0.56, op: 0.54, preserveDust: false },
      ];

      for (const sl of slices) {
        const mat = createGalaxyPhotoMaterial({
          texture: tex,
          layerDepth: sl.depth,
          opacityScale: sl.op,
          seed: seed + sl.depth * 3,
          uvOffset,
          bgLow: 0.04,
          bgHigh: 0.22,
          preserveDarkDust: sl.preserveDust,
        });
        mat.userData.baseOpacity = sl.op;
        mat.uniforms.uOpacity.value = 0.0;
        mat.uniforms.uBrightness.value = this.brightnessVal;

        const mesh = new THREE.Mesh(planeGeo, mat);
        mesh.rotation.set(sl.rx, sl.ry, 0);
        mesh.position[sl.axis] = sl.offset;
        mesh.scale.set(width * sl.wScale, height * sl.hScale, 1);
        mesh.renderOrder = sl.preserveDust ? 3 : 4;
        mesh.frustumCulled = true;
        group.add(mesh);
        matsOut.push(mat);
      }
    });
  }

  private buildMagellanicClouds(rnd: () => number): void {
    const totalStars = 9_500;
    const totalClouds = 600;

    const sPos = new Float32Array(totalStars * 3);
    const sCol = new Float32Array(totalStars * 3);
    const sSize = new Float32Array(totalStars);
    const sAlpha = new Float32Array(totalStars);

    const cPos = new Float32Array(totalClouds * 3);
    const cCol = new Float32Array(totalClouds * 3);
    const cSize = new Float32Array(totalClouds);
    const cAlpha = new Float32Array(totalClouds);

    const lmcPos = this.lmcPos;
    const smcPos = this.smcPos;

    // Local tilted basis for LMC & SMC
    const lmcQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.62, -0.45, 0.38));
    const smcQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.48, 0.72, -0.52));
    const tmp = new THREE.Vector3();

    let si = 0;
    let ci = 0;

    // 1) Large Magellanic Cloud (6,000 stars, 380 clouds): bar + outer arms + Tarantula Nebula
    for (let i = 0; i < 6_000; i++) {
      const u = rnd();
      const [g1, g2] = gaussianPair(rnd);
      const [g3] = gaussianPair(rnd);
      let cr = 0.86;
      let cg = 0.90;
      let cb = 1.0;

      if (u < 0.42) {
        // Dense warm-white LMC bar
        tmp.set(
          Math.max(-9_500, Math.min(9_500, g1 * 4_600)),
          Math.max(-2_600, Math.min(2_600, g2 * 1_400)),
          Math.max(-3_200, Math.min(3_200, g3 * 1_600))
        );
        cr = 1.0;
        cg = 0.91;
        cb = 0.74;
      } else if (u < 0.88) {
        // Irregular body kept strictly inside 11,000 Lj radius
        const ang = rnd() * Math.PI * 2;
        const rad = 2_200 + Math.pow(rnd(), 0.85) * 8_800;
        tmp.set(
          Math.cos(ang) * rad + Math.max(-1_500, Math.min(1_500, g1 * 900)),
          Math.max(-2_400, Math.min(2_400, g2 * 1_300)),
          Math.sin(ang) * rad * 0.78 + Math.max(-1_500, Math.min(1_500, g3 * 900))
        );
        cr = 0.76 + rnd() * 0.18;
        cg = 0.86 + rnd() * 0.1;
        cb = 1.0;
      } else {
        // 30 Doradus (Tarantula Nebula) region at edge of LMC bar
        tmp.set(3_600 + g1 * 950, g2 * 650, 1_100 + g3 * 950);
        cr = 0.98;
        cg = 0.56;
        cb = 0.72;
      }

      tmp.applyQuaternion(lmcQuat).add(lmcPos);
      sPos[si * 3] = tmp.x;
      sPos[si * 3 + 1] = tmp.y;
      sPos[si * 3 + 2] = tmp.z;
      sCol[si * 3] = cr;
      sCol[si * 3 + 1] = cg;
      sCol[si * 3 + 2] = cb;
      sSize[si] = 36 + rnd() * 54;
      sAlpha[si] = 0.34 + rnd() * 0.42;
      si++;
    }

    for (let i = 0; i < 380; i++) {
      const [g1, g2] = gaussianPair(rnd);
      const [g3] = gaussianPair(rnd);
      const isTarantula = i < 55;
      if (isTarantula) {
        tmp.set(3_600 + g1 * 1_150, g2 * 850, 1_100 + g3 * 1_150);
        cCol[ci * 3] = 0.96;
        cCol[ci * 3 + 1] = 0.45;
        cCol[ci * 3 + 2] = 0.65;
        cAlpha[ci] = 0.15 + rnd() * 0.11;
      } else {
        tmp.set(g1 * 6_400, g2 * 1_900, g3 * 4_900);
        const warm = i < 160 ? 0.65 : 0.0;
        cCol[ci * 3] = 0.70 + warm * 0.3;
        cCol[ci * 3 + 1] = 0.82 + warm * 0.1;
        cCol[ci * 3 + 2] = 1.0 - warm * 0.25;
        cAlpha[ci] = 0.095 + rnd() * 0.085;
      }
      tmp.applyQuaternion(lmcQuat).add(lmcPos);
      cPos[ci * 3] = tmp.x;
      cPos[ci * 3 + 1] = tmp.y;
      cPos[ci * 3 + 2] = tmp.z;
      cSize[ci] = isTarantula ? 2_200 + rnd() * 2_200 : 3_400 + rnd() * 3_400;
      ci++;
    }

    // 2) Small Magellanic Cloud (3,500 stars, 220 clouds)
    for (let i = 0; i < 3_500; i++) {
      const [g1, g2] = gaussianPair(rnd);
      const [g3] = gaussianPair(rnd);
      const isCore = rnd() < 0.48;
      tmp.set(
        Math.max(-6_000, Math.min(6_000, g1 * (isCore ? 2_400 : 3_800))),
        Math.max(-2_600, Math.min(2_600, g2 * 1_250)),
        Math.max(-4_200, Math.min(4_200, g3 * (isCore ? 1_450 : 2_450)))
      );
      tmp.applyQuaternion(smcQuat).add(smcPos);

      sPos[si * 3] = tmp.x;
      sPos[si * 3 + 1] = tmp.y;
      sPos[si * 3 + 2] = tmp.z;
      sCol[si * 3] = isCore ? 0.98 : 0.78;
      sCol[si * 3 + 1] = isCore ? 0.90 : 0.87;
      sCol[si * 3 + 2] = isCore ? 0.78 : 1.0;
      sSize[si] = 34 + rnd() * 48;
      sAlpha[si] = 0.30 + rnd() * 0.40;
      si++;
    }

    for (let i = 0; i < 220; i++) {
      const [g1, g2] = gaussianPair(rnd);
      const [g3] = gaussianPair(rnd);
      tmp.set(g1 * 3_800, g2 * 1_550, g3 * 2_700);
      tmp.applyQuaternion(smcQuat).add(smcPos);
      cPos[ci * 3] = tmp.x;
      cPos[ci * 3 + 1] = tmp.y;
      cPos[ci * 3 + 2] = tmp.z;
      cCol[ci * 3] = 0.78;
      cCol[ci * 3 + 1] = 0.85;
      cCol[ci * 3 + 2] = 0.98;
      cSize[ci] = 2_500 + rnd() * 2_600;
      cAlpha[ci] = 0.085 + rnd() * 0.075;
      ci++;
    }

    const mcStars = createGalacticStarCloud(sPos, sCol, sSize, sAlpha, this.mcStarUniforms);
    mcStars.frustumCulled = false;
    mcStars.renderOrder = 2;
    this.mcStarPoints = mcStars;

    const mcClouds = createGasCloud(cPos, cCol, cSize, cAlpha, false, this.mcCloudUniforms);
    mcClouds.frustumCulled = false;
    mcClouds.renderOrder = 1;
    this.mcCloudPoints = mcClouds;

    this.root.add(mcClouds, mcStars);

    const lmcHit = new THREE.Mesh(
      new THREE.SphereGeometry(12_000, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    lmcHit.position.copy(lmcPos);
    lmcHit.userData.interstellarType = 'galactic';
    lmcHit.userData.galacticId = 'lmc';

    const smcHit = new THREE.Mesh(
      new THREE.SphereGeometry(8_000, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    smcHit.position.copy(smcPos);
    smcHit.userData.interstellarType = 'galactic';
    smcHit.userData.galacticId = 'smc';

    this.root.add(lmcHit, smcHit);
    this.selectableMeshes.push(lmcHit, smcHit);

    // Real NOIRLab DECam (SMASH) visible-light photograph overlays for LMC & SMC
    this.buildMagellanicCloudPhotoRig(
      this.lmcPhotoGroup,
      lmcPos,
      '/textures/galaxies/lmc.jpg',
      36_000,
      35_000,
      [0, 0.12],
      701,
      this.lmcPhotoMats
    );
    this.buildMagellanicCloudPhotoRig(
      this.smcPhotoGroup,
      smcPos,
      '/textures/galaxies/smc.jpg',
      23_000,
      19_200,
      [0, 0],
      809,
      this.smcPhotoMats
    );
  }

  public setVisible(v: boolean): void {
    this.visible = v;
    this.root.visible = v;
  }

  public prewarmHeroAssets(): void {
    this.ensureInitialized();
    textureCache.load('/textures/galaxies/milkyway-top.jpg', { srgb: true, anisotropy: 4 });
    if (!this.romanCoreRequested) {
      this.romanCoreRequested = true;
      void textureCache.load('/textures/hero/galactic-center_4k.jpg', { srgb: true, anisotropy: 4 }, (tex) => {
        if (this.romanCoreMat) {
          this.romanCoreMat.uniforms.uMap.value = tex;
          this.romanCoreMat.uniforms.uHasTex.value = 1.0;
        }
      });
    }
  }

  public setBrightness(val: number): void {
    this.brightnessVal = val;
    this.starMat.uniforms.uBrightness.value = val * 1.15;
    this.cloudMat.uniforms.uBrightness.value = val;
    this.dustMat.uniforms.uBrightness.value = val;
    this.discMat.uniforms.uBrightness.value = val;
    this.mcStarMat.uniforms.uBrightness.value = val * 1.65;
    this.mcCloudMat.uniforms.uBrightness.value = val * 1.95;
    if (this.coreHaloMat) this.coreHaloMat.opacity = Math.min(0.85, 0.24 + val * 0.36);
    if (this.coreBrightMat) this.coreBrightMat.opacity = Math.min(0.92, 0.32 + val * 0.42);
    for (const m of this.lmcPhotoMats) m.uniforms.uBrightness.value = val;
    for (const m of this.smcPhotoMats) m.uniforms.uBrightness.value = val;
  }

  public setXrMode(inXr: boolean): void {
    this.pendingXrMode = inXr;
    const pr = inXr ? 1.0 : Math.min(window.devicePixelRatio || 1, 2);
    this.starMat.uniforms.uPixelRatio.value = pr;
    this.starMat.uniforms.uSizeScale.value = inXr ? 1.3 : 1.0;
    this.mcStarMat.uniforms.uPixelRatio.value = pr;
    this.mcStarMat.uniforms.uSizeScale.value = inXr ? 1.3 : 1.0;
  }

  public update(elapsedSec: number, cameraWorldPos: THREE.Vector3, viewportHeight = 1080): void {
    if (!this.visible) return;
    if (!this.initialized) this.ensureInitialized();

    this.starMat.uniforms.uViewportHeight.value = viewportHeight;
    this.mcStarMat.uniforms.uViewportHeight.value = viewportHeight;
    this.cloudMat.uniforms.uViewportHeight.value = viewportHeight;
    this.dustMat.uniforms.uViewportHeight.value = viewportHeight;
    this.mcCloudMat.uniforms.uViewportHeight.value = viewportHeight;

    this.starMat.uniforms.uTime.value = elapsedSec;
    this.cloudMat.uniforms.uTime.value = elapsedSec;
    this.discMat.uniforms.uTime.value = elapsedSec;
    this.mcStarMat.uniforms.uTime.value = elapsedSec;
    this.mcCloudMat.uniforms.uTime.value = elapsedSec;

    // Camera coordinates in Milky Way galactic frame (where Sol=(0,0,0), GC=(-26670,0,0))
    const camGalX =
      this.galacticInvMat.elements[0] * cameraWorldPos.x +
      this.galacticInvMat.elements[4] * cameraWorldPos.y +
      this.galacticInvMat.elements[8] * cameraWorldPos.z;
    const camGalY =
      this.galacticInvMat.elements[1] * cameraWorldPos.x +
      this.galacticInvMat.elements[5] * cameraWorldPos.y +
      this.galacticInvMat.elements[9] * cameraWorldPos.z;
    const camGalZ =
      this.galacticInvMat.elements[2] * cameraWorldPos.x +
      this.galacticInvMat.elements[6] * cameraWorldPos.y +
      this.galacticInvMat.elements[10] * cameraWorldPos.z;

    const distSol = cameraWorldPos.length();
    const distGc = Math.hypot(camGalX + GALACTIC_CENTER_DIST_LY, camGalY, camGalZ);
    const showAny = this.visible && distGc < 580_000_000;
    this.root.visible = showAny;
    if (!showAny) return;

    if (this.milkyWayHit) this.milkyWayHit.visible = distGc > 62_000;
    if (this.mwStarPoints) this.mwStarPoints.visible = distGc < 740_000;
    if (this.mwCloudPoints) this.mwCloudPoints.visible = distGc < 12_000_000;
    if (this.mwDustPoints) this.mwDustPoints.visible = distGc < 12_000_000;
    if (this.mcStarPoints) this.mcStarPoints.visible = distGc < 280_000;
    if (this.mcCloudPoints) this.mcCloudPoints.visible = distGc < 2_500_000;

    const coreApproachFade = jsSmoothstep(900, 8_500, distGc);

    // Seamless cross-fade: invisible near Sol & edge-on, luminous spiral as the camera rises above the disk
    const farMetric = Math.max(Math.abs(camGalY) * 1.45, distSol * 0.78);
    const elevFactor = 0.22 + 0.78 * jsSmoothstep(0.08, 0.34, Math.abs(camGalY) / Math.max(1, distGc));
    const discOp = jsSmoothstep(3_000, 16_000, farMetric) * elevFactor * (0.25 + 0.75 * coreApproachFade);
    this.discMat.uniforms.uDiscOpacity.value = discOp;
    if (this.discMesh) this.discMesh.visible = discOp > 0.005 && distGc < 12_000_000;

    // Thin out overview sparkles smoothly once outside disk (42k -> 108k Lj) so arms shimmer softly without fireworks
    this.starMat.uniforms.uOverviewThin.value = jsSmoothstep(42_000, 108_000, distGc);

    // Subtle puff size taper at ultra-far extragalactic views
    const shrink = 1.0 - 0.25 * jsSmoothstep(80_000, 220_000, distGc);
    this.cloudMat.uniforms.uFarShrink.value = shrink;
    this.cloudMat.uniforms.uBrightness.value = this.brightnessVal * (0.12 + 0.88 * coreApproachFade);
    this.dustMat.uniforms.uFarShrink.value = shrink;

    // Magellanic Cloud photo cross-fade: real photo from medium/far distances, 3D stars up close
    const dLmc = cameraWorldPos.distanceTo(this.lmcPos);
    const lmcPhotoFade = jsSmoothstep(14_000, 32_000, dLmc);
    this.lmcPhotoGroup.visible = lmcPhotoFade > 0.01 && distGc < 2_500_000;
    if (this.lmcPhotoGroup.visible) {
      for (const m of this.lmcPhotoMats) {
        m.uniforms.uTime.value = elapsedSec;
        m.uniforms.uOpacity.value = (m.userData.baseOpacity as number) * lmcPhotoFade;
      }
    }

    const dSmc = cameraWorldPos.distanceTo(this.smcPos);
    const smcPhotoFade = jsSmoothstep(9_000, 22_000, dSmc);
    this.smcPhotoGroup.visible = smcPhotoFade > 0.01 && distGc < 2_500_000;
    if (this.smcPhotoGroup.visible) {
      for (const m of this.smcPhotoMats) {
        m.uniforms.uTime.value = elapsedSec;
        m.uniforms.uOpacity.value = (m.userData.baseOpacity as number) * smcPhotoFade;
      }
    }

    const mcPhotoMax = Math.max(lmcPhotoFade, smcPhotoFade);
    this.mcStarMat.uniforms.uOverviewThin.value = mcPhotoMax;
    this.mcStarMat.uniforms.uBrightness.value = this.brightnessVal * (1.65 - 1.2 * mcPhotoMax);
    this.mcCloudMat.uniforms.uBrightness.value = this.brightnessVal * (1.95 - 0.85 * mcPhotoMax);

    // Fade white bulge glare gently on close approach to Sgr A* so the relativistic black hole shines clearly
    if (this.coreHaloMat) {
      this.coreHaloMat.opacity = Math.min(0.85, 0.24 + this.brightnessVal * 0.36) * coreApproachFade * 0.65;
    }
    if (this.coreBrightMat) {
      this.coreBrightMat.opacity = Math.min(0.92, 0.32 + this.brightnessVal * 0.42) * coreApproachFade * 0.4;
    }

    // Reveal Sagittarius A* black hole + Roman Dec 2026 Galactic Center backdrop up close
    if (distGc < 18_000 && !this.romanCoreRequested) {
      this.romanCoreRequested = true;
      void textureCache.load('/textures/hero/galactic-center_4k.jpg', { srgb: true, anisotropy: 4 }, (tex) => {
        if (this.romanCoreMat) {
          this.romanCoreMat.uniforms.uMap.value = tex;
          this.romanCoreMat.uniforms.uHasTex.value = 1.0;
        }
      });
    }
    this.sgrHorizonGroup.visible = distGc < 4_800;
    if (this.sgrHorizonGroup.visible) {
      const sScale = Math.max(1.0, Math.min(2.6, distGc / 520));
      this.sgrHorizonGroup.scale.setScalar(sScale);
      if (this.bhDiskMat) this.bhDiskMat.uniforms.uTime.value = elapsedSec;
      if (this.bhLensMat) this.bhLensMat.uniforms.uTime.value = elapsedSec;
      if (this.bhLensMesh) this.bhLensMesh.lookAt(cameraWorldPos);
      if (this.romanCoreMesh && this.romanCoreMat) {
        if (this.romanCoreMat.uniforms.uHasTex.value > 0.5 && this.romanCoreTexFade < 1) {
          this.romanCoreTexFade = Math.min(1, this.romanCoreTexFade + 0.05);
        }
        this.romanCoreMesh.lookAt(cameraWorldPos);
        this.romanCoreMat.uniforms.uOpacity.value =
          (1.0 - jsSmoothstep(1_800, 4_600, distGc)) * 0.42 * this.romanCoreTexFade;
      }
    }

    // Warm far-field beacon so the Milky Way stands out across the 65M Lj cosmic map (fades cleanly before Cosmic Web scale)
    const farGlow =
      jsSmoothstep(1_200_000, 15_000_000, distGc) *
      (1.0 - jsSmoothstep(150_000_000, 550_000_000, distGc));
    if (this.farBeaconSprite) {
      this.farBeaconSprite.visible = farGlow > 0.01;
      if (this.farBeaconSprite.visible) {
        const brightBoost = 0.45 + 0.55 * Math.min(1.4, this.brightnessVal);
        this.farBeaconMat.opacity = farGlow * 0.72 * brightBoost;
        this.farBeaconSprite.scale.setScalar(
          Math.min(4_500_000, Math.max(120_000, distGc * 0.034))
        );
      }
    }
  }
}
