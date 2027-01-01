import * as THREE from 'three';
import { AU_UNITS, DAY_MS, KM_PER_UNIT, TAU, type Vec3D, geoLerp, vec3d } from '../core/coordinates.ts';
import { computeIssState } from '../astronomy/issOrbit.ts';
import {
  EARTH_SATELLITE_TLES,
  JPL_EPOCH_MS,
  JPL_LAGRANGE_PHASES,
  JPL_PROBE_ELEMENTS,
  JPL_PROBE_STATE_VECTORS,
  propagateEclipticKeplerAU,
  propagateHyperbolicCruiseAU,
} from '../astronomy/jplEphemeris.ts';
import type { ScaleSystem } from '../core/scaleSystem.ts';
import { SPACECRAFT_GLB_PATHS, loadNormalizedGlb } from './modelLoader.ts';
import { getSpacecraftPbrTextures } from './spacecraftPbrTextures.ts';

export type SpacecraftId =
  | 'iss'
  | 'hubble'
  | 'tiangong'
  | 'crew-dragon'
  | 'sentinel-2'
  | 'galileo'
  | 'soho'
  | 'jwst'
  | 'roman'
  | 'euclid'
  | 'gaia'
  | 'hera'
  | 'juno'
  | 'europa-clipper'
  | 'parker'
  | 'new-horizons'
  | 'voyager-1'
  | 'voyager-2';

export const HUBBLE_ORBIT_SPEC = {
  radiusRatio: 1.24,
  angularSpeed: 0.055,
  phase: 1.85,
} as const;

export const SUN_EARTH_L2_KM = 1_507_600;
export const SUN_EARTH_L1_KM = 1_492_500;
export const ARTISTIC_L2_DIST = 5.55;
export const ARTISTIC_L1_DIST = 5.15;

export type L2ObservatoryId = 'jwst' | 'roman' | 'euclid' | 'gaia';

export interface L2OrbitSpec {
  type: 'southern-halo' | 'northern-halo' | 'quasi-halo' | 'lissajous';
  label: string;
  ar: number;
  at: number;
  an: number;
  zSign: 1 | -1;
  zFreqRatio: number;
  zPhaseOffset: number;
  saddle: number;
  phase: number;
  angularSpeed: number;
  curveLoops: number;
  color: string;
}

export const L2_ORBIT_SPECS: Record<L2ObservatoryId, L2OrbitSpec> = {
  jwst: {
    type: 'southern-halo',
    label: 'Süd-Halo-Orbit',
    ar: 0.25,
    at: 0.78,
    an: 0.42,
    zSign: -1,
    zFreqRatio: 1,
    zPhaseOffset: 0,
    saddle: 0.09,
    phase: 0.35,
    angularSpeed: 0.047,
    curveLoops: 1,
    color: '#ffd666',
  },
  roman: {
    type: 'northern-halo',
    label: 'Nord-Halo-Orbit',
    ar: 0.22,
    at: 0.68,
    an: 0.46,
    zSign: 1,
    zFreqRatio: 1,
    zPhaseOffset: 0,
    saddle: -0.08,
    phase: 2.55,
    angularSpeed: 0.054,
    curveLoops: 1,
    color: '#9fd0ff',
  },
  euclid: {
    type: 'quasi-halo',
    label: 'Quasi-Halo-Orbit',
    ar: 0.27,
    at: 0.74,
    an: 0.34,
    zSign: -1,
    zFreqRatio: 1,
    zPhaseOffset: 0.55,
    saddle: 0.06,
    phase: 4.25,
    angularSpeed: 0.050,
    curveLoops: 1,
    color: '#88f0ff',
  },
  gaia: {
    type: 'lissajous',
    label: 'Lissajous-Orbit (kompakt)',
    ar: 0.14,
    at: 0.36,
    an: 0.22,
    zSign: 1,
    zFreqRatio: 0.8,
    zPhaseOffset: 0.4,
    saddle: 0.03,
    phase: 1.15,
    angularSpeed: 0.064,
    curveLoops: 5,
    color: '#f5b8ff',
  },
};

export function computeSunEarthLagrangeDistances(
  scaleSystem: ScaleSystem,
  earthDistAU: number,
  moonOrbitRadius: number
): { l1Dist: number; l2Dist: number } {
  const au = Math.max(0.5, earthDistAU || 1);
  const realL2 = (SUN_EARTH_L2_KM / KM_PER_UNIT) * au;
  const realL1 = (SUN_EARTH_L1_KM / KM_PER_UNIT) * au;

  if (scaleSystem.mode === 'true-distances') {
    return { l1Dist: realL1, l2Dist: realL2 };
  }

  const rawL2 = geoLerp(ARTISTIC_L2_DIST, realL2, scaleSystem.scaleT);
  const rawL1 = geoLerp(ARTISTIC_L1_DIST, realL1, scaleSystem.scaleT);
  return {
    l1Dist: Math.max(rawL1, moonOrbitRadius * 1.32),
    l2Dist: Math.max(rawL2, moonOrbitRadius * 1.42),
  };
}

export function evaluateL2OrbitLocal(
  id: L2ObservatoryId,
  theta: number
): { dr: number; dt: number; dn: number } {
  const spec = L2_ORBIT_SPECS[id];
  return {
    dr: -spec.ar * Math.cos(theta) + spec.saddle * Math.cos(2 * theta),
    dt: spec.at * Math.sin(theta),
    dn: spec.zSign * spec.an * Math.cos(theta * spec.zFreqRatio + spec.zPhaseOffset),
  };
}

export const L2_INFO = {
  id: 'l2',
  name: 'Lagrange-Punkt L2 (Sun–Earth)',
  subtitle: '~1,5 Mio. km hinter der Erde (4× Mondabstand) · Teleskop-Heimat',
  description:
    'Schwerkraftgleichgewicht ~1,5 Mio. km jenseits der Erde auf der Anti-Sonnenlinie (rund 3,9× weiter draußen als der Mond). Dort umkreist jedes Teleskop den L2-Punkt auf einer eigenen großen 3D-Halo- oder engeren Lissajous-Bahn, damit Solarzellen im Dauersonnenlicht bleiben und Sonnenschilde Sonne, Erde & Mond gemeinsam abschirmen.',
  facts: {
    Entfernung: '~1,5 Mio. km (~3,9× Monddistanz)',
    Bahntypen: 'Nord-/Süd-Halo (JWST, Roman, Euclid) & Lissajous (Gaia)',
    Umlaufzeit: '~6 Monate um L2 (365,25 d um Sonne)',
    Halo_Größe: '250.000–830.000 km Abstand von L2',
  },
} as const;

export interface SpacecraftDefinition {
  id: SpacecraftId;
  name: string;
  agency: string;
  subtitle: string;
  locationLabel: string;
  description: string;
  color: string;
  modelRadius: number;
  facts: Array<[string, string]>;
}

export const SPACECRAFT_CATALOG: readonly SpacecraftDefinition[] = [
  {
    id: 'iss',
    name: 'ISS (Raumstation)',
    agency: 'NASA · ESA · JAXA · CSA · Roskosmos',
    subtitle: 'Erdumlaufbahn · 415 km Höhe',
    locationLabel: 'Niedriger Erdorbit (LEO)',
    description:
      'Das größte von Menschen erbaute Bauwerk im All – umkreist die Erde 16-mal täglich mit 27.600 km/h.',
    color: '#7ef2ff',
    modelRadius: 0.028,
    facts: [
      ['Spannweite', '109 m × 73 m'],
      ['Bahnhöhe', '~415 km'],
      ['Geschwindigkeit', '7,66 km/s (~27.600 km/h)'],
    ],
  },
  {
    id: 'hubble',
    name: 'Hubble-Teleskop (HST)',
    agency: 'NASA · ESA',
    subtitle: 'Erdorbit · ~540 km · Klassiker seit 1990',
    locationLabel: 'Niedriger Erdorbit (LEO)',
    description:
      'Seit 1990 im Erdorbit: Sein 2,4-m-Spiegel revolutionierte mit Tiefenfeldern (Hubble Deep Field) und Nebelfotos unser Bild des Universums.',
    color: '#c4dcff',
    modelRadius: 0.0115,
    facts: [
      ['Hauptspiegel', '2,4 m (UV bis Nah-IR)'],
      ['Bahnhöhe', '~540 km'],
      ['Start', '24. April 1990'],
    ],
  },
  {
    id: 'tiangong',
    name: 'Tiangong (CSS)',
    agency: 'CMSA (China)',
    subtitle: 'Erdorbit · ~400 km · Modulare Raumstation',
    locationLabel: 'Niedriger Erdorbit (LEO)',
    description:
      'Chinesische Modul-Raumstation in T-Form aus Tianhe-Kernmodul sowie den beiden Forschungsmodulen Wentian und Mengtian.',
    color: '#a8e6ff',
    modelRadius: 0.014,
    facts: [
      ['Aufbau', 'T-Form (Tianhe · Wentian · Mengtian)'],
      ['Bahnhöhe', '~400 km (41,5° Neigung)'],
      ['Besatzung', '3 Taikonauten (seit 2021)'],
    ],
  },
  {
    id: 'crew-dragon',
    name: 'SpaceX Crew Dragon',
    agency: 'SpaceX · NASA',
    subtitle: 'ISS-Rendezvous-Korridor · ~415 km',
    locationLabel: 'Niedriger Erdorbit (LEO)',
    description:
      'Wiederverwendbare Raumkapsel im Anflug- und Versorgungskorridor der ISS mit automatisch gesteuertem Docking-System und Solar-Trunk.',
    color: '#e8f1ff',
    modelRadius: 0.0075,
    facts: [
      ['Besatzung', 'Bis 4 Astronauten'],
      ['Profil', 'Automatischer ISS-Rendezvousflug'],
      ['Kofferraum', 'Unpressurized Solar-Trunk'],
    ],
  },
  {
    id: 'sentinel-2',
    name: 'ESA Sentinel-2 (Copernicus)',
    agency: 'ESA · EU Copernicus',
    subtitle: 'Polarer Sonnen-Synchron-Orbit · 786 km',
    locationLabel: 'Polarorbit (SSO)',
    description:
      'Europäisches Erdbeobachtungspaar im polaren Orbit: Kartiert mit 13 Spektralkanälen Küsten, Wälder, Eis und Klima bis 10 m Auflösung.',
    color: '#9ee8c4',
    modelRadius: 0.011,
    facts: [
      ['Bahnneigung', '98,6° (polnah / sonnensynchron)'],
      ['Instrument', '13-Band-Multispektral-Imager'],
      ['Auflösung', 'Bis 10 m Bodenpixel'],
    ],
  },
  {
    id: 'galileo',
    name: 'ESA Galileo (Navigation)',
    agency: 'ESA · EUSPA',
    subtitle: 'Mittlerer Erdorbit (MEO) · 23.222 km',
    locationLabel: 'Mittlerer Erdorbit (MEO)',
    description:
      'Europas hochpräzises globales Navigationssystem in 23.222 km Höhe – Atomuhren und L-Band-Antennen liefern zentimetergenaue Ortung.',
    color: '#ffd984',
    modelRadius: 0.013,
    facts: [
      ['Bahnhöhe', '23.222 km (MEO · 56° Neigung)'],
      ['Uhren', 'Rubidium & Passiv-Wasserstoff-Maser'],
      ['Konstellation', '3 Bahnebenen rund um die Erde'],
    ],
  },
  {
    id: 'soho',
    name: 'ESA/NASA SOHO',
    agency: 'ESA · NASA',
    subtitle: 'Sun–Earth L1 · 1,5 Mio. km vor der Erde',
    locationLabel: 'Lagrange-Punkt L1 (Sonnenwacht)',
    description:
      'Schwebt am Punkt L1 zwischen Sonne und Erde und überwacht seit über 30 Jahren ununterbrochen Sonnenstürme, Korona und Kometen.',
    color: '#ffe07d',
    modelRadius: 0.040,
    facts: [
      ['Position', 'L1 · 1,5 Mio. km zur Sonne'],
      ['Entdeckungen', '> 5.000 Sonnenkometen'],
      ['Start', '2. Dezember 1995'],
    ],
  },
  {
    id: 'jwst',
    name: 'James Webb (JWST)',
    agency: 'NASA · ESA · CSA',
    subtitle: 'Sun–Earth L2 · 1,5 Mio. km hinter der Erde',
    locationLabel: 'Lagrange-Punkt L2',
    description:
      'Infrarot-Observatorium mit 18 vergoldeten Beryllium-Hexagonspiegeln (6,5 m Ø) und fünf Lagen Kapton-Sonnenschild.',
    color: '#ffd666',
    modelRadius: 0.062,
    facts: [
      ['Hauptspiegel', '6,5 m (18 Gold-Sechsecke)'],
      ['Position', 'L2 · ~1,5 Mio. km (Süd-Halo)'],
      ['Temperatur', '−233 °C (Kaltseite)'],
    ],
  },
  {
    id: 'roman',
    name: 'Nancy Grace Roman',
    agency: 'NASA',
    subtitle: 'Sun–Earth L2 · Weitfeld-Observatorium',
    locationLabel: 'Lagrange-Punkt L2',
    description:
      'Seit August 2026 am Punkt L2: Kartiert mit 100× größerem Gesichtsfeld als Hubble Milliarden Galaxien und Nebel.',
    color: '#9fd0ff',
    modelRadius: 0.062,
    facts: [
      ['Start', '30. August 2026'],
      ['Position', 'L2 · ~1,5 Mio. km (Nord-Halo)'],
      ['Gesichtsfeld', '100× Hubble WFC3'],
    ],
  },
  {
    id: 'euclid',
    name: 'ESA Euclid',
    agency: 'ESA',
    subtitle: 'Sun–Earth L2 · Dunkle Materie & Energie',
    locationLabel: 'Lagrange-Punkt L2',
    description:
      'Kartiert am Punkt L2 Milliarden Galaxien über 10 Milliarden Jahre kosmischer Geschichte, um Dunkle Energie und Dunkle Materie zu vermessen.',
    color: '#88f0ff',
    modelRadius: 0.043,
    facts: [
      ['Teleskop', '1,2 m Korsch-Spiegel'],
      ['Position', 'L2 · Quasi-Halo-Orbit (~1,5 Mio. km)'],
      ['Mission', 'Dunkles Universum (3D-Karte)'],
    ],
  },
  {
    id: 'gaia',
    name: 'ESA Gaia',
    agency: 'ESA',
    subtitle: 'Sun–Earth L2 (2014–2025) · 1,8-Mrd.-Sterne-Atlas',
    locationLabel: 'Lagrange-Punkt L2',
    description:
      'Die Astrometrie-Mission am L2 mit dem 10-m-Sonnenschirm: Vermass auf ihrer engeren Lissajous-Bahn präziseste Positionen und Bewegungen von fast 2 Milliarden Milchstraßensternen.',
    color: '#f5b8ff',
    modelRadius: 0.045,
    facts: [
      ['Sonnenschirm', '10,2 m Ø (Sombrero)'],
      ['Orbit', 'L2 · Lissajous (~350.000 km)'],
      ['Status', '2014–2025 am L2 (März 2025 geparkt)'],
    ],
  },
  {
    id: 'hera',
    name: 'ESA Hera',
    agency: 'ESA',
    subtitle: 'Bei (65803) Didymos & Dimorphos',
    locationLabel: 'Innerer Asteroidengürtel',
    description:
      'Europäische Planetenverteidigungs-Sonde, die den DART-Einschlagskrater und die Rubble-Pile-Struktur von Dimorphos vermisst.',
    color: '#88e6b8',
    modelRadius: 0.029,
    facts: [
      ['Ziel', 'Didymos & Dimorphos'],
      ['CubeSats', 'Milani & Juventas'],
      ['Aufgabe', 'DART-Krater-Inspektion'],
    ],
  },
  {
    id: 'juno',
    name: 'NASA Juno',
    agency: 'NASA / JPL',
    subtitle: 'Polarorbit um Jupiter',
    locationLabel: 'Jupitersystem',
    description:
      'Umkreist Jupiter mit drei riesigen 9-m-Solarflügeln auf einer polaren Ellipse und erforscht Magnetfeld, Polarlichter & tiefe Stürme.',
    color: '#ffbe7d',
    modelRadius: 0.070,
    facts: [
      ['Spannweite', '~20 m (3 Solarflügel)'],
      ['Orbit', 'Polar · 5.000 km über Wolken'],
      ['Start', '5. August 2011'],
    ],
  },
  {
    id: 'europa-clipper',
    name: 'Europa Clipper',
    agency: 'NASA / JPL',
    subtitle: 'Transferflug zu Jupiter · Ankunft April 2030',
    locationLabel: 'Transfer Erde → Jupiter (Ankunft 2030)',
    description:
      'Mit 30,5 m Spannweite die größte planetare NASA-Sonde — auf realem interplanetaren Transfer zu Jupiter (Ankunft April 2030), um den subglazialen Ozean unter Europas Eiskruste zu untersuchen.',
    color: '#9ad8ff',
    modelRadius: 0.070,
    facts: [
      ['Spannweite', '30,5 m'],
      ['Instrument', 'Eisradar REASON'],
      ['Ziel', 'Ozean unter Europa (Ankunft 2030)'],
    ],
  },
  {
    id: 'parker',
    name: 'Parker Solar Probe',
    agency: 'NASA / APL',
    subtitle: 'Sonnenkorona · Rekord-Annäherung',
    locationLabel: 'Innere Sonnenkorona',
    description:
      'Schnellstes von Menschen geschaffenes Objekt (~692.000 km/h) — taucht geschützt von einem Hitzeschild direkt in die Sonnenkorona ein.',
    color: '#ff9654',
    modelRadius: 0.070,
    facts: [
      ['Perihel-Abstand', '6,1 Mio. km (~8,86 R☉)'],
      ['Top-Speed', '~692.000 km/h (192 km/s)'],
      ['Schild-Temp.', '~1.400 °C'],
    ],
  },
  {
    id: 'new-horizons',
    name: 'New Horizons',
    agency: 'NASA / APL',
    subtitle: 'Kuipergürtel · ~66 AE (nach Pluto & Arrokoth)',
    locationLabel: 'Äußerer Kuipergürtel (~66 AE)',
    description:
      'Lieferte 2015 die ersten Nahaufnahmen von Pluto & Charon und erforscht nun den eisigen Kuipergürtel weit jenseits von Neptun.',
    color: '#d4b8ff',
    modelRadius: 0.070,
    facts: [
      ['Entfernung', '~66 AE (~9,9 Mrd. km)'],
      ['Vorbeiflüge', 'Pluto (2015), Arrokoth (2019)'],
      ['Antrieb', 'RTG Plutonium-Batterie'],
    ],
  },
  {
    id: 'voyager-1',
    name: 'Voyager 1',
    agency: 'NASA / JPL',
    subtitle: 'Interstellarer Raum · ~173 AE (Rekord)',
    locationLabel: 'Jenseits der Heliopause',
    description:
      'Das am weitesten entfernte Menschenwerk überhaupt – trägt die „Golden Record“ mit Grüßen der Erde zwischen den Sternen.',
    color: '#ffe89e',
    modelRadius: 0.092,
    facts: [
      ['Entfernung', '~173 AE (~25,9 Mrd. km)'],
      ['Lichtlaufzeit', '~24 Std. pro Weg'],
      ['Nutzlast', 'Voyager Golden Record'],
    ],
  },
  {
    id: 'voyager-2',
    name: 'Voyager 2',
    agency: 'NASA / JPL',
    subtitle: 'Interstellarer Raum · ~145 AE (Grand Tour)',
    locationLabel: 'Jenseits der Heliopause',
    description:
      'Die einzige Raumsonde, die alle vier Gas- und Eisriesen (Jupiter, Saturn, Uranus, Neptun) besucht hat.',
    color: '#bfe0ff',
    modelRadius: 0.092,
    facts: [
      ['Entfernung', '~145 AE (~21,7 Mrd. km)'],
      ['Grand Tour', 'Jupiter · Saturn · Uranus · Neptun'],
      ['Start', '20. August 1977'],
    ],
  },
];

const L2_IDS: readonly L2ObservatoryId[] = ['jwst', 'roman', 'euclid', 'gaia'];

function disposeObjectTree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) geos.add(m.geometry);
    if (m.material) {
      if (Array.isArray(m.material)) {
        for (const sub of m.material) mats.add(sub);
      } else {
        mats.add(m.material);
      }
    }
  });
  for (const g of geos) g.dispose();
  for (const mat of mats) mat.dispose();
}

export interface SpacecraftHandle {
  def: SpacecraftDefinition;
  pivot: THREE.Group;
  hitMesh: THREE.Mesh;
  beaconSprite: THREE.Sprite;
  modelGroup: THREE.Group | null;
  glbRequested?: boolean;
  glbPromise?: Promise<void>;
  worldPos: Vec3D;
  currentRadius: number;
}

function getSpacecraftPbrMaps() {
  const tex = getSpacecraftPbrTextures();
  return {
    kaptonMap: tex.goldFoilMap,
    kaptonBump: tex.foilBump,
    solarMap: tex.solarBlueMap,
    solarBump: tex.solarBump,
    betaMap: tex.hullPanelMap,
  };
}

function createDiamondBeaconTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.translate(32, 32);
  ctx.rotate(Math.PI / 4);
  const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 26);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.35, 'rgba(190, 235, 255, 0.72)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(-26, -26, 52, 52);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-10, -10, 20, 20);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildProbeModel(id: SpacecraftId, scale: number): THREE.Group {
  const root = new THREE.Group();
  const maps = getSpacecraftPbrMaps();
  const goldMat = new THREE.MeshStandardMaterial({
    map: maps.kaptonMap,
    bumpMap: maps.kaptonBump,
    bumpScale: 0.03,
    color: 0xf4c75c,
    roughness: 0.24,
    metalness: 0.88,
    emissive: new THREE.Color(0x3a2608),
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    map: maps.betaMap,
    color: 0xf0f4fa,
    roughness: 0.42,
    metalness: 0.25,
    emissive: new THREE.Color(0x1e2530),
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: maps.solarMap,
    bumpMap: maps.solarBump,
    bumpScale: 0.015,
    color: 0x3b76cf,
    roughness: 0.22,
    metalness: 0.78,
    emissive: new THREE.Color(0x132b54),
  });
  const shieldPinkMat = new THREE.MeshStandardMaterial({
    color: 0xc59be0,
    roughness: 0.22,
    metalness: 0.9,
    side: THREE.DoubleSide,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x262b36,
    roughness: 0.52,
    metalness: 0.72,
    emissive: new THREE.Color(0x12161d),
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xd9e2ee,
    roughness: 0.25,
    metalness: 0.9,
    emissive: new THREE.Color(0x1a202a),
  });

  if (id === 'iss') {
    // Only render the real NASA /models/iss.glb model (never a duplicate boxy procedural ISS proxy)
    return root;
  } else if (id === 'jwst') {
    // 5-layer diamond sunshield
    for (let l = 0; l < 4; l++) {
      const s = 1 - l * 0.05;
      const shield = new THREE.Mesh(new THREE.BoxGeometry(1.25 * s, 0.015, 0.78 * s), shieldPinkMat);
      shield.scale.set(1, 1, 1);
      shield.rotation.y = Math.PI * 0.12;
      shield.position.y = -0.14 - l * 0.045;
      root.add(shield);
    }
    // 18 gold hexagonal primary mirror cluster
    const hexGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.04, 6);
    hexGeo.rotateX(Math.PI / 2);
    for (let ring = 0; ring <= 2; ring++) {
      if (ring === 0) {
        const c = new THREE.Mesh(hexGeo, darkMat);
        c.position.set(0, 0.34, 0.04);
        root.add(c);
      } else {
        const count = ring * 6;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const m = new THREE.Mesh(hexGeo, goldMat);
          m.position.set(Math.cos(a) * ring * 0.16, 0.34 + Math.sin(a) * ring * 0.16, 0.02);
          root.add(m);
        }
      }
    }
    // Secondary mirror tripod
    const sec = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 12), goldMat);
    sec.rotation.x = Math.PI / 2;
    sec.position.set(0, 0.34, 0.62);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.6, 6), darkMat);
    mast.rotation.x = Math.PI / 2;
    mast.position.set(0, 0.34, 0.32);
    root.add(sec, mast);
  } else if (id === 'roman') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.05, 16), whiteMat);
    barrel.rotation.x = Math.PI / 2;
    const goldBaffle = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.18, 16), goldMat);
    goldBaffle.rotation.x = Math.PI / 2;
    goldBaffle.position.z = 0.52;
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.92, 0.04), solarMat);
    shield.position.set(0, -0.38, -0.05);
    shield.rotation.x = 0.4;
    root.add(barrel, goldBaffle, shield);
  } else if (id === 'euclid') {
    // ESA Euclid: composite sunshield with PV face, baffled Korsch telescope, Kapton SVM & rear HGA dish
    const shieldBack = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.04, 0.03), whiteMat);
    shieldBack.position.set(0, -0.22, -0.14);
    shieldBack.rotation.x = 0.2;
    const shieldSolar = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.98, 0.015), solarMat);
    shieldSolar.position.set(0, -0.22, -0.16);
    shieldSolar.rotation.x = 0.2;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.96, 20), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.10);
    const goldBaffle = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 10, 24), goldMat);
    goldBaffle.position.set(0, 0.04, 0.58);
    const apertureMirror = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.02, 20),
      silverMat
    );
    apertureMirror.rotation.x = Math.PI / 2;
    apertureMirror.position.set(0, 0.04, 0.48);
    const svm = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.34, 8), goldMat);
    svm.rotation.x = Math.PI / 2;
    svm.position.set(0, 0.02, -0.42);
    const hgaDish = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), whiteMat);
    hgaDish.rotation.x = -Math.PI * 0.68;
    hgaDish.position.set(0, 0.36, -0.45);
    const starTracker = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.14, 10), silverMat);
    starTracker.position.set(0.22, 0.24, 0.12);
    starTracker.rotation.z = -0.5;
    root.add(shieldBack, shieldSolar, barrel, goldBaffle, apertureMirror, svm, hgaDish, starTracker);
  } else if (id === 'gaia') {
    // ESA Gaia: 12-ribbed circular deployable sunshield ("sombrero"), dual-aperture octagonal tent, Kapton bus
    const shieldBase = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.02, 36), silverMat);
    shieldBase.rotation.x = Math.PI / 2;
    shieldBase.position.z = -0.18;
    const solarRing = new THREE.Mesh(new THREE.RingGeometry(0.30, 0.72, 36), solarMat);
    solarRing.position.z = -0.195;
    for (let r = 0; r < 12; r++) {
      const ang = (r / 12) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.015, 0.028), darkMat);
      rib.position.set(Math.cos(ang) * 0.51, Math.sin(ang) * 0.51, -0.165);
      rib.rotation.z = ang;
      root.add(rib);
    }
    const tent = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 0.40, 8), whiteMat);
    tent.rotation.x = Math.PI / 2;
    tent.position.z = 0.04;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 8), goldMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 0.25;
    // Dual Astro telescope apertures (106.5 deg apart)
    for (const aDeg of [-53.25, 53.25]) {
      const rad = THREE.MathUtils.degToRad(aDeg);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.14), darkMat);
      hood.position.set(Math.cos(rad) * 0.32, Math.sin(rad) * 0.32, 0.08);
      hood.rotation.z = rad;
      root.add(hood);
    }
    const svm = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 12), goldMat);
    svm.rotation.x = Math.PI / 2;
    svm.position.z = -0.28;
    root.add(shieldBase, solarRing, tent, cap, svm);
  } else if (id === 'hubble') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.15, 16), whiteMat);
    tube.rotation.x = Math.PI / 2;
    const door = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 16), goldMat);
    door.position.set(0, 0.14, 0.64);
    door.rotation.x = 0.55;
    const wL = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.02, 0.28), solarMat);
    wL.position.x = -0.62;
    const wR = wL.clone();
    wR.position.x = 0.62;
    root.add(tube, door, wL, wR);
  } else if (id === 'tiangong') {
    // T-shaped modular Chinese space station: Tianhe core + Wentian/Mengtian lab modules + wide solar wings
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.05, 12), whiteMat);
    core.rotation.x = Math.PI / 2;
    const node = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), silverMat);
    node.position.z = 0.48;
    const labs = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 1.35, 12), whiteMat);
    labs.rotation.z = Math.PI / 2;
    labs.position.z = 0.48;
    root.add(core, node, labs);
    const wingGeo = new THREE.BoxGeometry(0.24, 0.02, 0.72);
    for (const wx of [-0.62, 0.62]) {
      for (const wz of [0.12, 0.84]) {
        const w = new THREE.Mesh(wingGeo, solarMat);
        w.position.set(wx, 0, wz);
        root.add(w);
      }
    }
    const coreWingGeo = new THREE.BoxGeometry(0.54, 0.02, 0.18);
    for (const side of [-1, 1]) {
      const cw = new THREE.Mesh(coreWingGeo, solarMat);
      cw.position.set(side * 0.38, 0, -0.32);
      root.add(cw);
    }
  } else if (id === 'crew-dragon') {
    // Gumdrop crew capsule + docking nose cone + aft solar trunk
    const capsule = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 0.58, 16), whiteMat);
    capsule.rotation.x = Math.PI / 2;
    capsule.position.z = 0.24;
    const heatshield = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.06, 16), darkMat);
    heatshield.rotation.x = Math.PI / 2;
    heatshield.position.z = -0.05;
    const noseCap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), whiteMat);
    noseCap.position.z = 0.56;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.34, 0.48, 16), darkMat);
    trunk.rotation.x = Math.PI / 2;
    trunk.position.z = -0.32;
    const trunkSolar = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.02, 0.44), solarMat);
    trunkSolar.position.z = -0.32;
    root.add(capsule, heatshield, noseCap, trunk, trunkSolar);
  } else if (id === 'sentinel-2') {
    // Compact gold Kapton Earth-observation bus, nadir MSI imager baffle & single asymmetrical solar wing
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.48), goldMat);
    const imager = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.18, 10), darkMat);
    imager.rotation.x = Math.PI / 2;
    imager.position.z = 0.28;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.02, 0.32), solarMat);
    wing.position.x = 0.78;
    root.add(bus, imager, wing);
  } else if (id === 'galileo') {
    // Gold-foil MEO navigation bus, silver L-band phased-array antenna dish & twin long solar arrays
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.42), goldMat);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 16), silverMat);
    dish.rotation.x = Math.PI / 2;
    dish.position.z = 0.24;
    const wL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.02, 0.22), solarMat);
    wL.position.x = -0.72;
    const wR = wL.clone();
    wR.position.x = 0.72;
    root.add(bus, dish, wL, wR);
  } else if (id === 'soho') {
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.56), goldMat);
    const wL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.02, 0.28), solarMat);
    wL.position.x = -0.58;
    const wR = wL.clone();
    wR.position.x = 0.58;
    const inst = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.42), whiteMat);
    inst.position.z = 0.34;
    root.add(bus, wL, wR, inst);
  } else if (id === 'europa-clipper') {
    // Radiation-hardened gold Kapton avionics vault, dual 5-panel solar wings, REASON VHF dipoles, 3m HGA dish
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.56, 8), goldMat);
    const topDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.20, 0.12, 8), darkMat);
    topDeck.position.y = 0.32;
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.30, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), whiteMat);
    dish.rotation.x = Math.PI;
    dish.position.y = 0.40;
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.22, 8), silverMat);
    feed.position.y = 0.48;
    const magBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.85, 6), whiteMat);
    magBoom.rotation.x = Math.PI / 2;
    magBoom.position.set(0, -0.05, 0.55);
    root.add(vault, topDeck, dish, feed, magBoom);
    for (const side of [-1, 1]) {
      const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.16), darkMat);
      yoke.position.set(side * 0.30, 0, 0);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.02, 0.34), solarMat);
      wing.position.set(side * 0.98, 0, 0);
      // REASON ice-radar dipole antennas perpendicular to wing tip
      const reasonBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.72, 6), silverMat);
      reasonBoom.rotation.x = Math.PI / 2;
      reasonBoom.position.set(side * 1.15, 0.02, 0);
      root.add(yoke, wing, reasonBoom);
    }
  } else if (id === 'juno') {
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.34, 6), goldMat);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.30, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), whiteMat);
    dish.rotation.x = Math.PI;
    dish.position.y = 0.24;
    root.add(bus, dish);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.02, 0.32), solarMat);
      wing.position.set(Math.cos(a) * 0.76, 0, Math.sin(a) * 0.76);
      wing.rotation.y = -a;
      root.add(wing);
    }
  } else if (id === 'voyager-1' || id === 'voyager-2') {
    // 3.7m white parabolic high-gain antenna dish + bus + RTG boom + 13m magnetometer boom
    const dish = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.16, 24, 1, true), whiteMat);
    dish.rotation.x = Math.PI;
    dish.position.y = 0.14;
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 10), darkMat);
    const record = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 16), goldMat);
    record.rotation.x = Math.PI / 2;
    record.position.set(0.14, 0, 0.21);
    const magBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.65, 6), whiteMat);
    magBoom.rotation.z = Math.PI / 2;
    magBoom.position.x = 0.92;
    const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.72, 8), darkMat);
    rtgBoom.rotation.z = Math.PI / 2;
    rtgBoom.position.set(-0.46, -0.05, 0);
    const scanBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.58, 6), goldMat);
    scanBoom.rotation.x = Math.PI / 2;
    scanBoom.position.set(0, -0.04, 0.42);
    root.add(dish, bus, record, magBoom, rtgBoom, scanBoom);
  } else if (id === 'parker') {
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.42, 0.1, 6), darkMat);
    shield.rotation.x = Math.PI / 2;
    shield.position.z = 0.28;
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.46, 8), goldMat);
    bus.rotation.x = Math.PI / 2;
    const wings = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.02, 0.18), solarMat);
    wings.position.z = -0.1;
    root.add(shield, bus, wings);
  } else if (id === 'hera') {
    // ESA Hera: cubic Kapton bus, 3-panel articulated wings, white parabolic HGA, framing cameras & CubeSat bays
    const bus = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.34), goldMat);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), whiteMat);
    dish.rotation.x = Math.PI;
    dish.position.y = 0.24;
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.16, 8), darkMat);
    feed.position.y = 0.28;
    const afc = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.12, 10), silverMat);
    afc.rotation.x = Math.PI / 2;
    afc.position.set(0.09, 0.04, 0.20);
    const cubesatA = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.18), whiteMat);
    cubesatA.position.set(-0.20, -0.04, 0.05);
    const cubesatB = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.18), darkMat);
    cubesatB.position.set(0.20, -0.04, -0.05);
    root.add(bus, dish, feed, afc, cubesatA, cubesatB);
    for (const side of [-1, 1]) {
      const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.12), silverMat);
      yoke.position.set(side * 0.24, 0, 0);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.02, 0.26), solarMat);
      wing.position.set(side * 0.68, 0, 0);
      root.add(yoke, wing);
    }
  } else {
    // New Horizons RTG deep-space compact wedge + large parabolic HGA
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.22, 3), goldMat);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), whiteMat);
    dish.rotation.x = Math.PI;
    dish.position.y = 0.22;
    const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.44, 8), darkMat);
    rtg.rotation.z = Math.PI / 2;
    rtg.position.set(-0.34, -0.02, 0);
    root.add(bus, dish, rtg);
  }

  root.scale.setScalar(scale);
  return root;
}

export class SpacecraftLayer {
  public readonly group = new THREE.Group();
  public readonly handles: SpacecraftHandle[] = [];
  public readonly byId = new Map<string, SpacecraftHandle>();
  public readonly selectableMeshes: THREE.Mesh[] = [];
  public readonly l2CenterWorldPos: Vec3D = vec3d(0, 0, 0);
  public readonly l2HaloRadius = 0.78;
  public readonly l2HitMesh: THREE.Mesh;

  private readonly l2Group = new THREE.Group();
  private readonly l2OrbitCurves = new Map<L2ObservatoryId, { line: THREE.Line; mat: THREE.LineBasicMaterial }>();
  private readonly l2AxisLine: THREE.Line;
  private readonly l2AxisMat: THREE.LineBasicMaterial;
  private readonly l2ReticleMat: THREE.LineBasicMaterial;
  private currentL2Dist = ARTISTIC_L2_DIST;
  private readonly beaconTex = createDiamondBeaconTexture();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpAxisUp = new THREE.Vector3();
  private readonly tmpMat4 = new THREE.Matrix4();

  constructor() {
    this.group.name = 'SpacecraftFleet';

    // Visible Sun-Earth L2 Center Reticle, Earth->L2 Axis Guide & 4 Distinct 3D Halo/Lissajous Orbits
    this.l2HitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.l2HitMesh.userData.bodyId = 'l2';
    this.l2Group.add(this.l2HitMesh);

    const retSegs = 64;
    const innerPts = new Float32Array((retSegs + 1) * 3);
    for (let i = 0; i <= retSegs; i++) {
      const a = (i / retSegs) * Math.PI * 2;
      innerPts[i * 3] = Math.cos(a) * 0.075;
      innerPts[i * 3 + 1] = Math.sin(a) * 0.075;
    }
    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute('position', new THREE.BufferAttribute(innerPts, 3));
    this.l2ReticleMat = new THREE.LineBasicMaterial({
      color: 0xffd666,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const l2ReticleLine = new THREE.Line(cGeo, this.l2ReticleMat);

    // Subtle crosshair at exact gravitational L2 equilibrium
    const crossPts = new Float32Array([
      -0.13, 0, 0, 0.13, 0, 0,
      0, -0.13, 0, 0, 0.13, 0,
    ]);
    const crossGeo = new THREE.BufferGeometry();
    crossGeo.setAttribute('position', new THREE.BufferAttribute(crossPts, 3));
    const l2Cross = new THREE.LineSegments(crossGeo, this.l2ReticleMat);

    // Radial Sun -> Earth -> L2 guide line showing L2 lies cleanly outside Earth & Moon's orbit
    const axisPts = new Float32Array([0, 0, -this.currentL2Dist, 0, 0, 0.48]);
    const axisGeo = new THREE.BufferGeometry();
    axisGeo.setAttribute('position', new THREE.BufferAttribute(axisPts, 3));
    this.l2AxisMat = new THREE.LineBasicMaterial({
      color: 0x7fd2ff,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    this.l2AxisLine = new THREE.Line(axisGeo, this.l2AxisMat);

    this.l2Group.add(l2ReticleLine, l2Cross, this.l2AxisLine);

    for (const id of L2_IDS) {
      const spec = L2_ORBIT_SPECS[id];
      const segs = spec.curveLoops > 1 ? 360 : 128;
      const pts = new Float32Array((segs + 1) * 3);
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2 * spec.curveLoops;
        const { dr, dt, dn } = evaluateL2OrbitLocal(id, theta);
        // Local frame matches makeBasis(tmpRight=e_t, tmpAxisUp=e_n, tmpDir=e_r)
        pts[i * 3] = dt;
        pts[i * 3 + 1] = dn;
        pts[i * 3 + 2] = dr;
      }
      const oGeo = new THREE.BufferGeometry();
      oGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const oMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(spec.color),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const oLine = new THREE.Line(oGeo, oMat);
      this.l2OrbitCurves.set(id, { line: oLine, mat: oMat });
      this.l2Group.add(oLine);
    }

    this.l2Group.visible = false;
    this.group.add(this.l2Group);

    for (const def of SPACECRAFT_CATALOG) {
      const pivot = new THREE.Group();
      pivot.name = `SC_${def.id}`;

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.18, def.modelRadius * 2.2), 10, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData.bodyId = `sc:${def.id}`;
      pivot.add(hitMesh);
      this.selectableMeshes.push(hitMesh);

      const beaconSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.beaconTex,
          color: new THREE.Color(def.color),
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      beaconSprite.scale.setScalar(def.modelRadius * 2.5);
      pivot.add(beaconSprite);

      this.group.add(pivot);

      const handle: SpacecraftHandle = {
        def,
        pivot,
        hitMesh,
        beaconSprite,
        modelGroup: null,
        worldPos: vec3d(0, 0, 0),
        currentRadius: def.modelRadius,
      };
      this.handles.push(handle);
      this.byId.set(def.id, handle);
    }
  }

  public prewarmModels(ids: SpacecraftId[]): Promise<void> {
    const pending: Promise<void>[] = [];
    for (const id of ids) {
      const h = this.byId.get(id);
      if (h) pending.push(this.ensureProbeLoaded(h));
    }
    return Promise.all(pending).then(() => undefined);
  }

  private ensureProbeLoaded(h: SpacecraftHandle): Promise<void> {
    if (!h.modelGroup) {
      h.modelGroup = buildProbeModel(h.def.id, h.def.modelRadius);
      h.pivot.add(h.modelGroup);
    }
    const glbPath = SPACECRAFT_GLB_PATHS[h.def.id];
    if (glbPath && !h.glbRequested) {
      h.glbRequested = true;
      h.glbPromise = loadNormalizedGlb(glbPath, {
        targetMaxDim: h.def.modelRadius * 2.6,
        envMapIntensity: 1.45,
        minEmissiveLift: 0.075,
      })
        .then((glbGroup) => {
          if (!h.modelGroup) {
            disposeObjectTree(glbGroup);
            return;
          }
          disposeObjectTree(h.modelGroup);
          h.modelGroup.clear();
          h.modelGroup.scale.setScalar(1);
          h.modelGroup.add(glbGroup);
        })
        .catch(() => {
          // Keep proxy fallback (empty for ISS so only NASA GLB is shown) on network error
        });
    }
    return h.glbPromise ?? Promise.resolve();
  }

  public computeWorldPositions(
    elapsedSec: number,
    scaleSystem: ScaleSystem,
    refs: {
      simDate?: Date;
      earthBodyQuat?: THREE.Quaternion;
      earthWorldPos: Vec3D;
      earthRadius: number;
      earthDistAU?: number;
      moonOrbitRadius?: number;
      issUnitDirScene?: THREE.Vector3 | null;
      issVelocityDirScene?: THREE.Vector3 | null;
      issRadiusRatio?: number;
      issOrbitActive?: boolean;
      didymosWorldPos: Vec3D;
      jupiterWorldPos: Vec3D;
      jupiterRadius: number;
      europaWorldPos?: Vec3D;
      neptuneWorldPos: Vec3D;
    }
  ): boolean {
    const showFleet = scaleSystem.lineupMix < 0.25;
    this.group.visible = showFleet;
    if (!showFleet) return false;

    const date = refs.simDate ?? new Date();
    const dtJplDays = (date.getTime() - JPL_EPOCH_MS) / DAY_MS;

    const ex = refs.earthWorldPos.x;
    const ey = refs.earthWorldPos.y;
    const ez = refs.earthWorldPos.z;
    const eLen = Math.hypot(ex, ey, ez) || 1;
    const sunToEarthX = ex / eLen;
    const sunToEarthY = ey / eLen;
    const sunToEarthZ = ez / eLen;

    this.tmpDir.set(sunToEarthX, sunToEarthY, sunToEarthZ);
    this.tmpUp.set(0, 1, 0);
    if (Math.abs(this.tmpDir.dot(this.tmpUp)) > 0.94) this.tmpUp.set(0, 0, 1);
    this.tmpRight.crossVectors(this.tmpUp, this.tmpDir).normalize();
    this.tmpAxisUp.crossVectors(this.tmpDir, this.tmpRight).normalize();

    const { l1Dist, l2Dist } = computeSunEarthLagrangeDistances(
      scaleSystem,
      refs.earthDistAU ?? 1,
      refs.moonOrbitRadius ?? 3.85
    );
    this.currentL2Dist = l2Dist;
    this.l2CenterWorldPos.x = ex + sunToEarthX * l2Dist;
    this.l2CenterWorldPos.y = ey + sunToEarthY * l2Dist;
    this.l2CenterWorldPos.z = ez + sunToEarthZ * l2Dist;

    const EUROPA_CLIPPER_ARRIVAL_MS = Date.UTC(2030, 3, 11);

    for (const h of this.handles) {
      const id = h.def.id;
      if (id === 'iss') {
        if (refs.issUnitDirScene) {
          const rRatio = Math.max(1.032, refs.issRadiusRatio ?? 1.065);
          const offR = refs.earthRadius * rRatio;
          h.worldPos.x = ex + refs.issUnitDirScene.x * offR;
          h.worldPos.y = ey + refs.issUnitDirScene.y * offR;
          h.worldPos.z = ez + refs.issUnitDirScene.z * offR;
        } else {
          const a = elapsedSec * 0.28;
          const offR = refs.earthRadius * 1.07;
          h.worldPos.x = ex + Math.cos(a) * offR;
          h.worldPos.y = ey + Math.sin(a) * 0.65 * offR;
          h.worldPos.z = ez + Math.sin(a) * 0.76 * offR;
        }
      } else if (id === 'hubble' || id === 'tiangong' || id === 'sentinel-2' || id === 'galileo') {
        const sat = computeIssState(
          EARTH_SATELLITE_TLES[id],
          date,
          refs.earthBodyQuat ?? new THREE.Quaternion()
        );
        const overviewRatio =
          id === 'hubble'
            ? HUBBLE_ORBIT_SPEC.radiusRatio
            : id === 'tiangong'
              ? 1.14
              : id === 'sentinel-2'
                ? 1.30
                : 1.62;
        const rRatio = geoLerp(overviewRatio, sat.radiusRatio, scaleSystem.scaleT);
        const offR = refs.earthRadius * Math.max(1.032, rRatio);
        h.worldPos.x = ex + sat.unitDirScene.x * offR;
        h.worldPos.y = ey + sat.unitDirScene.y * offR;
        h.worldPos.z = ez + sat.unitDirScene.z * offR;
      } else if (id === 'crew-dragon') {
        if (refs.issUnitDirScene && refs.issVelocityDirScene) {
          const rRatio = Math.max(1.032, refs.issRadiusRatio ?? 1.065) + 0.012;
          const offR = refs.earthRadius * rRatio;
          const alpha = 0.14 + 0.03 * Math.sin(elapsedSec * 0.12);
          const ca = Math.cos(alpha);
          const sa = Math.sin(alpha);
          const dx = refs.issUnitDirScene.x * ca + refs.issVelocityDirScene.x * sa;
          const dy = refs.issUnitDirScene.y * ca + refs.issVelocityDirScene.y * sa;
          const dz = refs.issUnitDirScene.z * ca + refs.issVelocityDirScene.z * sa;
          h.worldPos.x = ex + dx * offR;
          h.worldPos.y = ey + dy * offR;
          h.worldPos.z = ez + dz * offR;
        } else {
          const a = elapsedSec * 0.28 + 0.16;
          const offR = refs.earthRadius * 1.08;
          h.worldPos.x = ex + Math.cos(a) * offR;
          h.worldPos.y = ey + Math.sin(a) * 0.65 * offR;
          h.worldPos.z = ez + Math.sin(a) * 0.76 * offR;
        }
      } else if (id === 'soho') {
        const effL1 = Math.min(eLen * 0.45, l1Dist);
        const sp = JPL_LAGRANGE_PHASES.soho;
        const theta = sp.phaseRad + (dtJplDays * TAU) / sp.periodDays;
        const dt = 0.32 * Math.sin(theta);
        const dn = 0.14 * Math.cos(theta);
        h.worldPos.x = ex - sunToEarthX * effL1 + this.tmpRight.x * dt + this.tmpAxisUp.x * dn;
        h.worldPos.y = ey - sunToEarthY * effL1 + this.tmpRight.y * dt + this.tmpAxisUp.y * dn;
        h.worldPos.z = ez - sunToEarthZ * effL1 + this.tmpRight.z * dt + this.tmpAxisUp.z * dn;
      } else if (id === 'jwst' || id === 'roman' || id === 'euclid' || id === 'gaia') {
        const lp = JPL_LAGRANGE_PHASES[id];
        const theta = lp.phaseRad + (dtJplDays * TAU) / lp.periodDays;
        const { dr, dt, dn } = evaluateL2OrbitLocal(id, theta);
        h.worldPos.x =
          this.l2CenterWorldPos.x +
          this.tmpRight.x * dt +
          this.tmpAxisUp.x * dn +
          this.tmpDir.x * dr;
        h.worldPos.y =
          this.l2CenterWorldPos.y +
          this.tmpRight.y * dt +
          this.tmpAxisUp.y * dn +
          this.tmpDir.y * dr;
        h.worldPos.z =
          this.l2CenterWorldPos.z +
          this.tmpRight.z * dt +
          this.tmpAxisUp.z * dn +
          this.tmpDir.z * dr;
      } else if (id === 'hera') {
        const ang = elapsedSec * 0.18 + 1.2;
        h.worldPos.x = refs.didymosWorldPos.x + Math.cos(ang) * 0.95;
        h.worldPos.y = refs.didymosWorldPos.y + 0.18;
        h.worldPos.z = refs.didymosWorldPos.z + Math.sin(ang) * 0.95;
      } else if (id === 'juno') {
        const { posAU } = propagateEclipticKeplerAU(JPL_PROBE_ELEMENTS.juno, date);
        const rAU = Math.max(1e-6, Math.hypot(posAU.x, posAU.y, posAU.z));
        const realR = rAU * AU_UNITS;
        const minVisualR = refs.jupiterRadius * 1.12;
        let offR: number;
        if (scaleSystem.mode === 'true-distances' || scaleSystem.scaleT >= 0.999) {
          offR = Math.max(minVisualR, realR);
        } else {
          // Map real perijove..apojove (0.000537..0.03885 AU) smoothly onto [1.16..3.8] × R_jup
          const tNorm = Math.max(0, Math.min(1, Math.log(rAU / 0.000537) / Math.log(0.03885 / 0.000537)));
          const overviewR = refs.jupiterRadius * (1.16 + tNorm * 2.64);
          offR = Math.max(minVisualR, geoLerp(overviewR, Math.max(minVisualR, realR), scaleSystem.scaleT));
        }
        const s = offR / rAU;
        h.worldPos.x = refs.jupiterWorldPos.x + posAU.x * s;
        h.worldPos.y = refs.jupiterWorldPos.y + posAU.y * s;
        h.worldPos.z = refs.jupiterWorldPos.z + posAU.z * s;
      } else if (id === 'europa-clipper') {
        if (date.getTime() < EUROPA_CLIPPER_ARRIVAL_MS) {
          const { posAU } = propagateEclipticKeplerAU(JPL_PROBE_ELEMENTS['europa-clipper'], date);
          scaleSystem.mapHelioPosition(posAU, h.worldPos);
        } else {
          const eu = refs.europaWorldPos ?? refs.jupiterWorldPos;
          const ang = elapsedSec * 0.15 + 2.1;
          h.worldPos.x = eu.x + Math.cos(ang) * 0.65;
          h.worldPos.y = eu.y + 0.24;
          h.worldPos.z = eu.z + Math.sin(ang) * 0.65;
        }
      } else if (id === 'parker') {
        const { posAU } = propagateEclipticKeplerAU(JPL_PROBE_ELEMENTS.parker, date);
        scaleSystem.mapHelioPosition(posAU, h.worldPos);
      } else if (id === 'new-horizons' || id === 'voyager-1' || id === 'voyager-2') {
        const { posAU } = propagateHyperbolicCruiseAU(JPL_PROBE_STATE_VECTORS[id], date);
        scaleSystem.mapHelioPosition(posAU, h.worldPos);
      }
    }
    return true;
  }

  public update(
    elapsedSec: number,
    scaleSystem: ScaleSystem,
    originWorldPos: Vec3D,
    cameraWorldPos: THREE.Vector3,
    focusedId: string | null,
    refs: {
      simDate?: Date;
      earthBodyQuat?: THREE.Quaternion;
      earthWorldPos: Vec3D;
      earthRadius: number;
      earthDistAU?: number;
      moonOrbitRadius?: number;
      issUnitDirScene?: THREE.Vector3 | null;
      issVelocityDirScene?: THREE.Vector3 | null;
      issRadiusRatio?: number;
      issOrbitActive?: boolean;
      didymosWorldPos: Vec3D;
      jupiterWorldPos: Vec3D;
      jupiterRadius: number;
      europaWorldPos?: Vec3D;
      neptuneWorldPos: Vec3D;
    },
    positionsAlreadyComputed = false
  ): void {
    if (!positionsAlreadyComputed && !this.computeWorldPositions(elapsedSec, scaleSystem, refs)) {
      return;
    }
    if (!this.group.visible) return;

    const ex = refs.earthWorldPos.x;
    const ey = refs.earthWorldPos.y;
    const ez = refs.earthWorldPos.z;
    const eLen = Math.hypot(ex, ey, ez) || 1;
    const sunToEarthX = ex / eLen;
    const sunToEarthY = ey / eLen;
    const sunToEarthZ = ez / eLen;

    this.tmpDir.set(sunToEarthX, sunToEarthY, sunToEarthZ);
    this.tmpUp.set(0, 1, 0);
    if (Math.abs(this.tmpDir.dot(this.tmpUp)) > 0.94) this.tmpUp.set(0, 0, 1);
    this.tmpRight.crossVectors(this.tmpUp, this.tmpDir).normalize();
    this.tmpAxisUp.crossVectors(this.tmpDir, this.tmpRight).normalize();

    this.l2Group.position.set(
      this.l2CenterWorldPos.x - originWorldPos.x,
      this.l2CenterWorldPos.y - originWorldPos.y,
      this.l2CenterWorldPos.z - originWorldPos.z
    );
    this.tmpMat4.makeBasis(this.tmpRight, this.tmpAxisUp, this.tmpDir);
    this.l2Group.quaternion.setFromRotationMatrix(this.tmpMat4);

    const axisPos = this.l2AxisLine.geometry.attributes.position as THREE.BufferAttribute;
    if (Math.abs(axisPos.getZ(0) + this.currentL2Dist) > 1e-3) {
      axisPos.setZ(0, -this.currentL2Dist);
      axisPos.needsUpdate = true;
    }

    const distCamL2 = cameraWorldPos.distanceTo(this.l2Group.position);
    const showL2Halo =
      focusedId === 'l2' ||
      focusedId === 'sc:jwst' ||
      focusedId === 'sc:roman' ||
      focusedId === 'sc:euclid' ||
      focusedId === 'sc:gaia' ||
      distCamL2 < 14.0;
    this.l2Group.visible = showL2Halo;
    if (showL2Halo) {
      const fade =
        focusedId === 'l2' || focusedId?.startsWith('sc:')
          ? 0.78
          : Math.max(0.22, 1 - distCamL2 / 15.0);
      this.l2ReticleMat.opacity = fade * 0.85;
      this.l2AxisMat.opacity = fade * 0.30;
      for (const id of L2_IDS) {
        const entry = this.l2OrbitCurves.get(id);
        if (!entry) continue;
        const isSel = focusedId === `sc:${id}`;
        entry.mat.opacity = isSel ? Math.min(0.95, fade * 1.1) : fade * 0.48;
      }
    }

    for (const h of this.handles) {
      const id = h.def.id;

      h.pivot.position.set(
        h.worldPos.x - originWorldPos.x,
        h.worldPos.y - originWorldPos.y,
        h.worldPos.z - originWorldPos.z
      );

      const distCam = cameraWorldPos.distanceTo(h.pivot.position);
      if (id === 'iss' && refs.issOrbitActive && distCam < 0.008) {
        h.pivot.visible = false;
        continue;
      }
      h.pivot.visible = true;
      const isFocused =
        focusedId === `sc:${id}` ||
        (focusedId === 'l2' && (id === 'jwst' || id === 'roman' || id === 'euclid' || id === 'gaia'));
      const wantModel = isFocused || distCam < Math.max(1.4, h.def.modelRadius * 28);

      if (wantModel) {
        this.ensureProbeLoaded(h);
      }

      if (h.modelGroup) {
        h.modelGroup.visible = wantModel;
        if (wantModel) {
          if ((id === 'iss' || id === 'crew-dragon') && refs.issUnitDirScene && refs.issVelocityDirScene) {
            this.tmpRight.crossVectors(refs.issVelocityDirScene, refs.issUnitDirScene).normalize();
            this.tmpMat4.makeBasis(refs.issUnitDirScene, this.tmpRight, refs.issVelocityDirScene);
            h.modelGroup.quaternion.setFromRotationMatrix(this.tmpMat4);
          } else if (id === 'sentinel-2' || id === 'galileo') {
            h.modelGroup.lookAt(ex - originWorldPos.x, ey - originWorldPos.y, ez - originWorldPos.z);
          } else if (id === 'parker' || id === 'soho') {
            h.modelGroup.lookAt(-originWorldPos.x, -originWorldPos.y, -originWorldPos.z);
          } else if (id === 'jwst' || id === 'roman' || id === 'euclid' || id === 'gaia') {
            this.tmpDir.set(sunToEarthX, sunToEarthY, sunToEarthZ);
            h.modelGroup.lookAt(
              h.pivot.position.x + this.tmpDir.x,
              h.pivot.position.y + this.tmpDir.y,
              h.pivot.position.z + this.tmpDir.z
            );
          } else if (id === 'hubble' || id === 'tiangong') {
            h.modelGroup.rotation.y = elapsedSec * 0.035;
          } else {
            h.modelGroup.rotation.y = elapsedSec * 0.12;
          }
        }
      }

      h.beaconSprite.visible = !wantModel || distCam > h.def.modelRadius * 28;
    }
  }
}
