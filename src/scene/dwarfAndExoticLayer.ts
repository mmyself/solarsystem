import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Discard, Fn, If, clamp, float, mix, pow, sin, uniform, uv, vec3, vec4 } from 'three/tsl';
import { attachUniforms } from '../shaders/tslHelpers.ts';
import { AU_UNITS, DAY_MS, type Vec3D, vec3d } from '../core/coordinates.ts';
import { geoLerp } from '../core/coordinates.ts';
import type { ScaleSystem } from '../core/scaleSystem.ts';
import { makeRandom } from './proceduralTextures.ts';
import { getSpacecraftPbrTextures } from './spacecraftPbrTextures.ts';

export type DwarfExoticId =
  | 'pluto'
  | 'ceres'
  | 'vesta'
  | 'psyche'
  | 'arrokoth'
  | 'comet67p'
  | 'oumuamua';

export interface DwarfExoticDefinition {
  id: DwarfExoticId;
  name: string;
  shortLabel: string;
  subtitle: string;
  au: number;
  artisticDistance: number;
  inclinationDeg: number;
  ascendingNodeDeg: number;
  initialMeanAnomalyDeg: number;
  orbitalDays: number;
  visualRadius: number;
  color: string;
  hyperbolic?: boolean;
  description: string;
  facts: Record<string, string>;
}

export const DWARF_EXOTIC_CATALOG: readonly DwarfExoticDefinition[] = [
  {
    id: 'pluto',
    name: 'Pluto & Charon',
    shortLabel: 'Pluto & Charon',
    subtitle: 'Kuipergürtel · Doppel-Zwergplanet (~39,5 AE)',
    au: 39.48,
    artisticDistance: 101.5,
    inclinationDeg: 17.16,
    ascendingNodeDeg: 110.3,
    initialMeanAnomalyDeg: 42,
    orbitalDays: 90_560,
    visualRadius: 0.44,
    color: '#e6cbb3',
    description:
      'Doppel-Zwergplanet im Kuipergürtel: Pluto (2.377 km) und Mond Charon (1.212 km) umkreisen einen gemeinsamen Schwerpunkt im freien Raum dazwischen. Legendär ist Plutos riesiges Stickstoff-Eisherz „Sputnik Planitia“ samt hauchdünnem blauen Methan-Dunstschleier.',
    facts: {
      Durchmesser: '2.377 km (Pluto) · 1.212 km (Charon)',
      'Mittl. Abstand': '39,48 AE (~5,9 Mrd. km)',
      Bahnneigung: '17,16° · 247,9 Jahre Umlauf',
      Besonderheit: 'Eisherz „Sputnik Planitia“ & Doppelsystem',
    },
  },
  {
    id: 'arrokoth',
    name: '(486958) Arrokoth',
    shortLabel: 'Arrokoth',
    subtitle: 'Kuipergürtel · Kontakt-Binärkörper (~44,6 AE)',
    au: 44.58,
    artisticDistance: 112.0,
    inclinationDeg: 2.45,
    ascendingNodeDeg: 158.9,
    initialMeanAnomalyDeg: 196,
    orbitalDays: 108_800,
    visualRadius: 0.25,
    color: '#d47452',
    description:
      'Das am weitesten jemals besuchte Objekt (NASA New Horizons, 2019): Zwei flache Ur-Körper („Ultima“ & „Thule“) verschmolzen in der Frühzeit des Sonnensystems sanft zu einem rötlichen Schneemann.',
    facts: {
      Größe: '~36 × 20 × 10 km (Zweilapper)',
      'Mittl. Abstand': '44,58 AE (~6,6 Mrd. km)',
      Vorbeiflug: '1. Januar 2019 (New Horizons)',
      Besonderheit: 'Heller Staubkragen am Kontakt-Hals',
    },
  },
  {
    id: 'ceres',
    name: '(1) Ceres',
    shortLabel: 'Ceres',
    subtitle: 'Asteroidengürtel · Größter Zwergplanet (~2,77 AE)',
    au: 2.769,
    artisticDistance: 36.2,
    inclinationDeg: 10.59,
    ascendingNodeDeg: 80.3,
    initialMeanAnomalyDeg: 145,
    orbitalDays: 1_680,
    visualRadius: 0.34,
    color: '#c9cfd8',
    description:
      'Mit 939 km Durchmesser der einzige Zwergplanet im inneren Asteroidengürtel. Im Occator-Krater leuchten strahlend weiße Natriumcarbonat-Salze aus einer unterirdischen Salzlake hervor.',
    facts: {
      Durchmesser: '939 km (~1/3 Masse des Hauptgürtels)',
      'Mittl. Abstand': '2,77 AE · 4,60 Jahre Umlauf',
      Mission: 'NASA Dawn (2015–2018)',
      Besonderheit: 'Weiße Salz-Spots im Occator-Krater',
    },
  },
  {
    id: 'vesta',
    name: '(4) Vesta',
    shortLabel: 'Vesta',
    subtitle: 'Asteroidengürtel · Differenzierter Protoplanet (~2,36 AE)',
    au: 2.362,
    artisticDistance: 33.4,
    inclinationDeg: 7.14,
    ascendingNodeDeg: 103.8,
    initialMeanAnomalyDeg: 268,
    orbitalDays: 1_325,
    visualRadius: 0.28,
    color: '#c2b6a4',
    description:
      'Zweitmassereichstes Objekt im Asteroidengürtel mit Eisenkern und Basaltkruste. Am Südpol klafft das 500 km breite Einschlagsbecken „Rheasilvia“ mit einem 22 km hohen Zentralberg.',
    facts: {
      Größe: '572 × 557 × 446 km',
      'Mittl. Abstand': '2,36 AE · 3,63 Jahre Umlauf',
      Mission: 'NASA Dawn (2011–2012)',
      Besonderheit: 'Rheasilvia-Becken & 22-km-Zentralberg',
    },
  },
  {
    id: 'psyche',
    name: '(16) Psyche',
    shortLabel: '16 Psyche',
    subtitle: 'Asteroidengürtel · Metall-Eisenkern (~2,92 AE)',
    au: 2.921,
    artisticDistance: 38.4,
    inclinationDeg: 3.10,
    ascendingNodeDeg: 150.2,
    initialMeanAnomalyDeg: 72,
    orbitalDays: 1_823,
    visualRadius: 0.26,
    color: '#bcc7d8',
    description:
      'Ein freigelegter Eisen-Nickel-Metallkern eines zerstörten Urahnen der Planeten — Ziel der gleichnamigen NASA-Raumsonde Psyche (Ankunft 2029).',
    facts: {
      Größe: '~279 × 232 × 189 km',
      Zusammensetzung: 'Eisen-Nickel-Metall + Silikat-Krater',
      'Mittl. Abstand': '2,92 AE · 5,0 Jahre Umlauf',
      Mission: 'NASA Psyche (Start 2023 · Ankunft 2029)',
    },
  },
  {
    id: 'comet67p',
    name: '67P & ESA Rosetta',
    shortLabel: '67P & Rosetta',
    subtitle: 'Komet Churyumov-Gerasimenko + ESA-Orbiter (~3,46 AE)',
    au: 3.463,
    artisticDistance: 41.2,
    inclinationDeg: 7.04,
    ascendingNodeDeg: 50.1,
    initialMeanAnomalyDeg: 318,
    orbitalDays: 2_352,
    visualRadius: 0.25,
    color: '#9ad6f0',
    description:
      'Berühmt für seine zweilappige „Gummienten“-Form aus Eis und pechschwarzem Staub mit aktiven Gas-Jets — 2014–2016 von ESA Rosetta samt Lander Philae hautnah begleitet.',
    facts: {
      Kern: '4,3 × 4,1 km (Zweilapper „Hathor“-Hals)',
      Umlaufzeit: '6,44 Jahre (Perihel 1,24 AE)',
      Aktivität: 'Staub- & Wasserdampf-Jets',
      Mission: 'ESA Rosetta & Lander Philae',
    },
  },
  {
    id: 'oumuamua',
    name: '1I/ʻOumuamua',
    shortLabel: '1I/ʻOumuamua',
    subtitle: 'Erster interstellarer Besucher · Hyperbolische Bahn',
    au: 2.05,
    artisticDistance: 27.5,
    inclinationDeg: 57.3,
    ascendingNodeDeg: 24.6,
    initialMeanAnomalyDeg: 18,
    orbitalDays: 999_999,
    visualRadius: 0.28,
    color: '#ff9b70',
    hyperbolic: true,
    description:
      'Der erste je beobachtete Gast aus einem fremden Sternsystem (2017): Ein langgestreckter, rötlicher Taumelkörper auf einer offenen, extrem geneigten Fluchtbahn quer durch unser Sonnensystem.',
    facts: {
      Herkunft: 'Interstellarer Raum (ungebunden!)',
      Form: 'Extrem langgestreckt (~400 × 40 m)',
      Geschwindigkeit: '~26,3 km/s Überschuss-Tempo',
      Bahn: 'Hyperbolisch (e ≈ 1,20 · ungebunden)',
    },
  },
];

export interface DwarfExoticHandle {
  def: DwarfExoticDefinition;
  pivot: THREE.Group;
  hitMesh: THREE.Mesh;
  beaconSprite: THREE.Sprite;
  orbitLine?: THREE.Line;
  detailGroup: THREE.Group | null;
  worldPos: Vec3D;
  updateAnim?: (elapsedSec: number, sunWorldPos: THREE.Vector3) => void;
}

function fbm3(x: number, y: number, z: number): number {
  return (
    0.52 * Math.sin(x * 3.3 + y * 2.5) * Math.cos(z * 3.1 - x * 1.9) +
    0.30 * Math.sin(y * 7.1 - z * 6.4 + x * 4.8) +
    0.18 * Math.cos(x * 13.4 + y * 11.1 - z * 12.7)
  );
}

function createBeaconGlowTex(hexColor: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0.0, '#ffffff');
  g.addColorStop(0.28, hexColor);
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlutoTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(48001);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0.0, '#dfd6c9');
  bg.addColorStop(0.35, '#cfb397');
  bg.addColorStop(0.62, '#a77b5b');
  bg.addColorStop(1.0, '#d7cbbd');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Dark reddish-brown Cthulhu Macula equatorial belt
  for (let i = 0; i < 65; i++) {
    const x = rnd() * W * 0.72;
    const y = H * 0.42 + (rnd() - 0.5) * H * 0.24;
    const rx = 18 + rnd() * 44;
    const ry = 8 + rnd() * 18;
    ctx.fillStyle = `rgba(${78 + Math.round(rnd() * 30)}, ${36 + Math.round(rnd() * 18)}, ${26 + Math.round(rnd() * 14)}, 0.42)`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rnd() * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Iconic bright heart-shaped Sputnik Planitia nitrogen-ice basin (Tombaugh Regio)
  ctx.save();
  ctx.translate(W * 0.62, H * 0.48);
  const heartGrad = ctx.createRadialGradient(-8, 0, 6, 0, 0, 56);
  heartGrad.addColorStop(0.0, '#fcf8f2');
  heartGrad.addColorStop(0.68, '#efe3d1');
  heartGrad.addColorStop(1.0, 'rgba(220, 195, 168, 0)');
  ctx.fillStyle = heartGrad;
  ctx.beginPath();
  ctx.ellipse(-20, -10, 26, 22, -0.35, 0, Math.PI * 2);
  ctx.ellipse(18, -8, 24, 21, 0.35, 0, Math.PI * 2);
  ctx.ellipse(0, 12, 34, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle icy craters & fractures
  for (let i = 0; i < 95; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 1.5 + rnd() * 5.5;
    ctx.strokeStyle = 'rgba(70, 50, 38, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createCharonTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(48002);

  ctx.fillStyle = '#9aa0a8';
  ctx.fillRect(0, 0, W, H);

  // Dark reddish Mordor Macula north polar cap
  const polar = ctx.createLinearGradient(0, 0, 0, H * 0.36);
  polar.addColorStop(0.0, '#62392b');
  polar.addColorStop(0.6, '#7a5244');
  polar.addColorStop(1.0, 'rgba(154, 160, 168, 0)');
  ctx.fillStyle = polar;
  ctx.fillRect(0, 0, W, H * 0.36);

  // Serenity Chasma equatorial canyon
  ctx.strokeStyle = 'rgba(55, 58, 66, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.54);
  ctx.bezierCurveTo(W * 0.3, H * 0.48, W * 0.7, H * 0.60, W, H * 0.53);
  ctx.stroke();

  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 1.5 + rnd() * 5;
    ctx.fillStyle = 'rgba(195, 200, 210, 0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function createCeresTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(10001);

  ctx.fillStyle = '#5c5e63';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 150; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 2 + rnd() * 9;
    const dark = rnd() > 0.45;
    ctx.fillStyle = dark ? 'rgba(46, 48, 52, 0.42)' : 'rgba(115, 118, 125, 0.32)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 144, 150, 0.32)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Occator Crater & unmistakable glowing white sodium-carbonate salt spots (Cerealia & Vinalia Faculae)
  const ox = W * 0.46;
  const oy = H * 0.41;
  ctx.strokeStyle = 'rgba(175, 180, 188, 0.65)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(ox, oy, 11, 0, Math.PI * 2);
  ctx.stroke();

  const spotGrad = ctx.createRadialGradient(ox, oy, 0, ox, oy, 6);
  spotGrad.addColorStop(0.0, '#ffffff');
  spotGrad.addColorStop(0.45, '#eef6ff');
  spotGrad.addColorStop(1.0, 'rgba(220, 235, 255, 0)');
  ctx.fillStyle = spotGrad;
  ctx.beginPath();
  ctx.arc(ox, oy, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f6fbff';
  ctx.beginPath();
  ctx.arc(ox + 4.5, oy - 1.5, 1.8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildVestaGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    dir.copy(v).normalize();
    // Oblate triaxial protoplanet ellipsoid
    v.x *= 1.08;
    v.z *= 1.02;
    v.y *= 0.84;

    let disp = 1.0 + fbm3(dir.x + 1.2, dir.y - 0.7, dir.z + 2.1) * 0.08;
    // Equatorial trough grooves (Divalia Fossae)
    disp -= 0.045 * Math.exp(-Math.pow(dir.y * 8.5, 2));

    // Huge Rheasilvia south-pole impact basin & central mountain peak
    if (dir.y < -0.45) {
      const t = (-dir.y - 0.45) / 0.55;
      disp -= 0.22 * Math.sin(Math.min(1, t * 1.15) * Math.PI);
      if (t > 0.76) {
        disp += 0.14 * ((t - 0.76) / 0.24);
      }
    }

    v.multiplyScalar(disp);
    pos.setXYZ(i, v.x, v.y, v.z);

    const shade = 0.52 + disp * 0.24 + fbm3(dir.x * 2, dir.y * 2, dir.z * 2) * 0.08;
    col[i * 3] = shade * 1.02;
    col[i * 3 + 1] = shade * 0.96;
    col[i * 3 + 2] = shade * 0.88;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildPsycheGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const craters = [
    new THREE.Vector3(0.65, 0.35, 0.67).normalize(),
    new THREE.Vector3(-0.72, -0.25, 0.65).normalize(),
    new THREE.Vector3(0.15, 0.82, -0.55).normalize(),
  ];

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    dir.copy(v).normalize();
    v.x *= 1.16;
    v.y *= 0.82;
    v.z *= 0.96;
    let disp = 1.0 + fbm3(dir.x + 5.1, dir.y + 1.4, dir.z - 2.8) * 0.11;
    for (const cd of craters) {
      const ang = Math.acos(THREE.MathUtils.clamp(dir.dot(cd), -1, 1));
      if (ang < 0.42) {
        const t = ang / 0.42;
        disp -= 0.16 * Math.cos(t * Math.PI * 0.5);
      }
    }
    v.multiplyScalar(disp);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildOrganicLobe(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  brightBase: number,
  tint: [number, number, number]
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    dir.copy(v).normalize();
    const n = fbm3(dir.x + seed, dir.y - seed * 0.4, dir.z + seed * 0.6);
    const disp = 1.0 + n * 0.11;
    v.set(dir.x * rx * disp, dir.y * ry * disp, dir.z * rz * disp);
    pos.setXYZ(i, v.x, v.y, v.z);

    const s = brightBase + n * 0.12;
    col[i * 3] = Math.min(1, s * tint[0]);
    col[i * 3 + 1] = Math.min(1, s * tint[1]);
    col[i * 3 + 2] = Math.min(1, s * tint[2]);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function createJetMaterial() {
  const uTime = uniform(0);
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const outNode = Fn(() => {
    const vUv = uv();
    const axial = pow(clamp(float(1.0).sub(vUv.y), 0.0, 1.0), 1.45);
    const pulse = float(0.85).add(sin(uTime.mul(3.4).sub(vUv.y.mul(12.0)).add(vUv.x.mul(6.2831))).mul(0.15));
    const alpha = axial.mul(pulse).mul(0.48);
    If(alpha.lessThan(0.005), () => {
      Discard();
    });
    const col = mix(vec3(0.42, 0.78, 1.0), vec3(0.88, 0.96, 1.0), axial);
    return vec4(col.mul(alpha), alpha);
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  return attachUniforms(mat, { uTime });
}

export class DwarfAndExoticLayer {
  public readonly group = new THREE.Group();
  public readonly handles: DwarfExoticHandle[] = [];
  public readonly byId = new Map<string, DwarfExoticHandle>();
  public readonly selectableMeshes: THREE.Mesh[] = [];

  private readonly tmpPos = vec3d();

  constructor() {
    this.group.name = 'DwarfAndExoticLayer';

    for (const def of DWARF_EXOTIC_CATALOG) {
      const pivot = new THREE.Group();
      pivot.name = `Exotic_${def.id}`;
      this.group.add(pivot);

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.32, def.visualRadius * 1.65), 12, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData.bodyId = `exotic:${def.id}`;
      pivot.add(hitMesh);
      this.selectableMeshes.push(hitMesh);

      const beaconSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: createBeaconGlowTex(def.color),
          color: 0xffffff,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      beaconSprite.scale.setScalar(def.visualRadius * 2.2);
      pivot.add(beaconSprite);

      let orbitLine: THREE.Line | undefined;
      if (def.id === 'pluto' || def.id === 'oumuamua') {
        orbitLine = this.buildSpecialOrbitLine(def);
        orbitLine.visible = false;
        this.group.add(orbitLine);
      }

      const handle: DwarfExoticHandle = {
        def,
        pivot,
        hitMesh,
        beaconSprite,
        orbitLine,
        detailGroup: null,
        worldPos: vec3d(0, 0, 0),
      };
      this.handles.push(handle);
      this.byId.set(def.id, handle);
    }
  }

  private buildSpecialOrbitLine(def: DwarfExoticDefinition): THREE.Line {
    const segs = def.hyperbolic ? 96 : 160;
    const pts = new Float32Array((segs + (def.hyperbolic ? 0 : 1)) * 3);
    const inc = THREE.MathUtils.degToRad(def.inclinationDeg);
    const asc = THREE.MathUtils.degToRad(def.ascendingNodeDeg);
    const cosA = Math.cos(asc);
    const sinA = Math.sin(asc);
    const cosI = Math.cos(inc);
    const sinI = Math.sin(inc);

    if (def.hyperbolic) {
      // Open hyperbolic arc dipping steeply near inner solar system (q ≈ 1.35 AE equivalent visual arc)
      const q = def.artisticDistance * 0.62;
      const e = 1.24;
      for (let i = 0; i < segs; i++) {
        const nu = THREE.MathUtils.lerp(-1.42, 1.42, i / (segs - 1));
        const r = Math.min(def.artisticDistance * 2.8, (q * (1 + e)) / Math.max(0.18, 1 + e * Math.cos(nu)));
        const ox = r * Math.cos(nu);
        const oz = r * Math.sin(nu);
        const x1 = ox * cosA - oz * cosI * sinA;
        const y1 = oz * sinI;
        const z1 = ox * sinA + oz * cosI * cosA;
        pts[i * 3] = x1;
        pts[i * 3 + 1] = y1;
        pts[i * 3 + 2] = -z1;
      }
    } else {
      const r = def.artisticDistance;
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const ox = Math.cos(th) * r;
        const oz = Math.sin(th) * r;
        pts[i * 3] = ox * cosA - oz * cosI * sinA;
        pts[i * 3 + 1] = oz * sinI;
        pts[i * 3 + 2] = -(ox * sinA + oz * cosI * cosA);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: def.hyperbolic ? 0x62f0ff : 0xc5a8e8,
      transparent: true,
      opacity: def.hyperbolic ? 0.55 : 0.28,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    return line;
  }

  private ensureDetailBuilt(h: DwarfExoticHandle): void {
    if (h.detailGroup) return;
    const grp = new THREE.Group();
    const id = h.def.id;

    if (id === 'pluto') {
      const binarySys = new THREE.Group();
      const plutoMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 48, 36),
        new THREE.MeshStandardMaterial({
          map: createPlutoTexture(),
          roughness: 0.86,
          metalness: 0.04,
          emissive: new THREE.Color(0x281e18),
          emissiveIntensity: 0.35,
        })
      );
      plutoMesh.position.set(-0.10, 0, 0);

      // Delicate blue methane haze shell around Pluto
      const hazeMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.42 * 1.08, 32, 24),
        new THREE.MeshBasicMaterial({
          color: 0x76b8ff,
          transparent: true,
          opacity: 0.16,
          side: THREE.BackSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      plutoMesh.add(hazeMesh);

      const charonMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.21, 36, 24),
        new THREE.MeshStandardMaterial({
          map: createCharonTexture(),
          roughness: 0.90,
          metalness: 0.04,
          emissive: new THREE.Color(0x1b191d),
          emissiveIntensity: 0.35,
        })
      );
      charonMesh.position.set(0.76, 0, 0);

      const baryRingPts = new Float32Array(65 * 3);
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        baryRingPts[i * 3] = Math.cos(a) * 0.76;
        baryRingPts[i * 3 + 2] = Math.sin(a) * 0.76;
      }
      const baryGeo = new THREE.BufferGeometry();
      baryGeo.setAttribute('position', new THREE.BufferAttribute(baryRingPts, 3));
      const baryLine = new THREE.Line(
        baryGeo,
        new THREE.LineBasicMaterial({ color: 0xa0bfff, transparent: true, opacity: 0.30, depthWrite: false })
      );

      binarySys.add(plutoMesh, charonMesh, baryLine);
      grp.add(binarySys);
      h.updateAnim = (t) => {
        binarySys.rotation.y = t * 0.16;
        plutoMesh.rotation.y = t * 0.12;
      };
    } else if (id === 'ceres') {
      const ceresTex = createCeresTexture();
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 48, 32),
        new THREE.MeshStandardMaterial({
          map: ceresTex,
          bumpMap: getSpacecraftPbrTextures().carbonBump,
          bumpScale: 0.012,
          roughness: 0.92,
          metalness: 0.05,
          emissive: new THREE.Color(0x1a1c22),
          emissiveIntensity: 0.45,
        })
      );
      grp.add(mesh);
      h.updateAnim = (t) => {
        mesh.rotation.y = t * 0.14;
      };
    } else if (id === 'vesta') {
      const mesh = new THREE.Mesh(
        buildVestaGeometry(0.28),
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          bumpMap: getSpacecraftPbrTextures().carbonBump,
          bumpScale: 0.015,
          roughness: 0.90,
          metalness: 0.06,
          emissive: new THREE.Color(0x1e1a16),
          emissiveIntensity: 0.38,
        })
      );
      grp.add(mesh);
      h.updateAnim = (t) => {
        mesh.rotation.y = t * 0.18;
      };
    } else if (id === 'psyche') {
      const pbr = getSpacecraftPbrTextures();
      const mesh = new THREE.Mesh(
        buildPsycheGeometry(0.26),
        new THREE.MeshStandardMaterial({
          map: pbr.hullPanelMap,
          bumpMap: pbr.foilBump,
          bumpScale: 0.018,
          color: 0xc2ccd9,
          metalness: 0.86,
          roughness: 0.28,
          envMapIntensity: 1.55,
          emissive: new THREE.Color(0x1e2430),
          emissiveIntensity: 0.42,
        })
      );
      grp.add(mesh);
      h.updateAnim = (t) => {
        mesh.rotation.y = t * 0.22;
      };
    } else if (id === 'arrokoth') {
      const contactGrp = new THREE.Group();
      const lobeMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        bumpMap: getSpacecraftPbrTextures().carbonBump,
        bumpScale: 0.014,
        roughness: 0.88,
        metalness: 0.04,
        emissive: new THREE.Color(0x2e150e),
        emissiveIntensity: 0.42,
      });
      const ultima = new THREE.Mesh(
        buildOrganicLobe(0.18, 0.14, 0.10, 4.1, 0.65, [1.18, 0.56, 0.40]),
        lobeMat
      );
      ultima.position.set(-0.08, 0, 0);
      const thule = new THREE.Mesh(
        buildOrganicLobe(0.13, 0.105, 0.085, 9.7, 0.68, [1.22, 0.58, 0.42]),
        lobeMat
      );
      thule.position.set(0.16, 0.015, 0);
      const neckCollar = new THREE.Mesh(
        new THREE.TorusGeometry(0.085, 0.014, 8, 24),
        new THREE.MeshStandardMaterial({
          color: 0xf0d6be,
          roughness: 0.82,
          emissive: new THREE.Color(0x3a2a1e),
          emissiveIntensity: 0.35,
        })
      );
      neckCollar.position.set(0.06, 0.01, 0);
      neckCollar.rotation.y = Math.PI * 0.5;
      contactGrp.add(ultima, thule, neckCollar);
      grp.add(contactGrp);
      h.updateAnim = (t) => {
        contactGrp.rotation.y = t * 0.15;
        contactGrp.rotation.z = Math.sin(t * 0.12) * 0.18;
      };
    } else if (id === 'comet67p') {
      const nucleusGrp = new THREE.Group();
      const darkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        bumpMap: getSpacecraftPbrTextures().carbonBump,
        bumpScale: 0.022,
        roughness: 0.94,
        metalness: 0.05,
        emissive: new THREE.Color(0x181a1f),
        emissiveIntensity: 0.45,
      });
      const bodyLobe = new THREE.Mesh(
        buildOrganicLobe(0.21, 0.15, 0.14, 6.7, 0.44, [0.96, 0.95, 1.0]),
        darkMat
      );
      const neckLobe = new THREE.Mesh(
        buildOrganicLobe(0.095, 0.08, 0.08, 12.1, 0.40, [0.95, 0.94, 0.98]),
        darkMat
      );
      neckLobe.position.set(0.14, 0.05, 0.01);
      const headLobe = new THREE.Mesh(
        buildOrganicLobe(0.135, 0.11, 0.105, 19.3, 0.46, [0.98, 0.97, 1.0]),
        darkMat
      );
      headLobe.position.set(0.24, 0.095, 0.02);

      // 3 active sublimation gas/dust jet cones erupting from comet cliffs
      const jetMat = createJetMaterial();
      const jetGeo = new THREE.ConeGeometry(0.12, 0.72, 16, 1, true);
      jetGeo.translate(0, 0.36, 0);
      for (const [jx, jy, jz, rx, rz] of [
        [0.14, 0.09, 0.02, 0.22, -0.35],
        [-0.08, 0.12, 0.06, 0.45, 0.40],
        [0.26, 0.16, -0.05, -0.25, -0.20],
      ]) {
        const jet = new THREE.Mesh(jetGeo, jetMat);
        jet.position.set(jx, jy, jz);
        jet.rotation.set(rx, 0, rz);
        nucleusGrp.add(jet);
      }
      nucleusGrp.add(bodyLobe, neckLobe, headLobe);

      // ESA Rosetta orbiter probe with twin solar arrays
      const pbr = getSpacecraftPbrTextures();
      const rosettaGrp = new THREE.Group();
      const bus = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, 0.032, 0.036),
        new THREE.MeshStandardMaterial({
          map: pbr.goldFoilMap,
          bumpMap: pbr.foilBump,
          bumpScale: 0.015,
          metalness: 0.85,
          roughness: 0.25,
          emissive: new THREE.Color(0x30220a),
        })
      );
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
        new THREE.MeshStandardMaterial({
          map: pbr.hullPanelMap,
          color: 0xe6edf6,
          metalness: 0.55,
          roughness: 0.32,
        })
      );
      dish.position.set(0, 0.02, 0.015);
      dish.rotation.x = Math.PI * 0.4;
      const wingMat = new THREE.MeshStandardMaterial({
        map: pbr.solarBlueMap,
        bumpMap: pbr.solarBump,
        bumpScale: 0.012,
        metalness: 0.4,
        roughness: 0.25,
        emissive: new THREE.Color(0x102446),
      });
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.004, 0.034), wingMat);
      wingL.position.x = -0.11;
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.004, 0.034), wingMat);
      wingR.position.x = 0.11;
      rosettaGrp.add(bus, dish, wingL, wingR);

      grp.add(nucleusGrp, rosettaGrp);
      h.updateAnim = (t) => {
        nucleusGrp.rotation.y = t * 0.19;
        jetMat.uniforms.uTime.value = t;
        const ang = t * 0.42;
        rosettaGrp.position.set(Math.cos(ang) * 0.54, Math.sin(ang * 0.7) * 0.22 + 0.12, Math.sin(ang) * 0.54);
        rosettaGrp.lookAt(0, 0, 0);
      };
    } else if (id === 'oumuamua') {
      const body = new THREE.Mesh(
        buildOrganicLobe(0.30, 0.056, 0.042, 17.5, 0.56, [1.22, 0.54, 0.38]),
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          bumpMap: getSpacecraftPbrTextures().carbonBump,
          bumpScale: 0.014,
          roughness: 0.85,
          metalness: 0.12,
          emissive: new THREE.Color(0x2c140c),
          emissiveIntensity: 0.45,
        })
      );
      grp.add(body);
      h.updateAnim = (t) => {
        body.rotation.y = t * 0.38;
        body.rotation.x = t * 0.21;
        body.rotation.z = Math.sin(t * 0.3) * 0.32;
      };
    }

    h.detailGroup = grp;
    h.pivot.add(grp);
  }

  public computeWorldPositions(simDate: Date, scaleSystem: ScaleSystem): void {
    const days = (simDate.getTime() - Date.UTC(2000, 0, 1, 12, 0, 0)) / DAY_MS;

    for (const h of this.handles) {
      const d = h.def;
      const inc = THREE.MathUtils.degToRad(d.inclinationDeg);
      const asc = THREE.MathUtils.degToRad(d.ascendingNodeDeg);
      const cosA = Math.cos(asc);
      const sinA = Math.sin(asc);
      const cosI = Math.cos(inc);
      const sinI = Math.sin(inc);

      if (d.hyperbolic) {
        const nu = 0.48 + ((days * 0.00025) % 0.8);
        const targetR = geoLerp(d.artisticDistance, d.au * AU_UNITS, scaleSystem.scaleT);
        const ox = Math.cos(nu) * targetR;
        const oz = Math.sin(nu) * targetR;
        h.worldPos.x = ox * cosA - oz * cosI * sinA;
        h.worldPos.y = oz * sinI;
        h.worldPos.z = -(ox * sinA + oz * cosI * cosA);
      } else {
        const th = THREE.MathUtils.degToRad(d.initialMeanAnomalyDeg) + (days / d.orbitalDays) * Math.PI * 2;
        const targetR = geoLerp(d.artisticDistance, d.au * AU_UNITS, scaleSystem.scaleT);
        const ox = Math.cos(th) * targetR;
        const oz = Math.sin(th) * targetR;
        h.worldPos.x = ox * cosA - oz * cosI * sinA;
        h.worldPos.y = oz * sinI;
        h.worldPos.z = -(ox * sinA + oz * cosI * cosA);
      }

      if (scaleSystem.lineupMix > 0) {
        this.tmpPos.x = h.worldPos.x;
        h.worldPos.x += (0 - h.worldPos.x) * scaleSystem.lineupMix;
      }
    }
  }

  public update(
    elapsedSec: number,
    originWorldPos: Vec3D,
    cameraWorldPos: THREE.Vector3,
    focusedId: string | null,
    sunWorldPos: THREE.Vector3,
    scaleSystem: ScaleSystem,
    orbitsVisible: boolean
  ): void {
    const showLayer = scaleSystem.lineupMix < 0.25;
    this.group.visible = showLayer;
    if (!showLayer) return;

    const overviewScaleFactor = 0.63 + 0.37 * scaleSystem.scaleT;

    for (const h of this.handles) {
      const id = h.def.id;
      const key = `exotic:${id}`;
      h.pivot.position.set(
        h.worldPos.x - originWorldPos.x,
        h.worldPos.y - originWorldPos.y,
        h.worldPos.z - originWorldPos.z
      );

      const isFocused = focusedId === key;
      const distCam = cameraWorldPos.distanceTo(h.pivot.position);
      const nearDetail = isFocused || distCam < Math.max(4.5, h.def.visualRadius * 24);

      if (nearDetail) {
        this.ensureDetailBuilt(h);
      }

      if (h.detailGroup) {
        h.detailGroup.visible = nearDetail;
        if (nearDetail) {
          h.detailGroup.scale.setScalar(overviewScaleFactor);
          h.updateAnim?.(elapsedSec, sunWorldPos);
        }
      }

      h.beaconSprite.visible = !nearDetail || distCam > h.def.visualRadius * 14;
      if (h.orbitLine) {
        const showOrbit =
          orbitsVisible && (id === 'pluto' || isFocused || distCam < 18);
        h.orbitLine.visible = showOrbit;
        if (showOrbit) {
          const orbitScale =
            geoLerp(h.def.artisticDistance, h.def.au * AU_UNITS, scaleSystem.scaleT) /
            Math.max(1e-4, h.def.artisticDistance);
          h.orbitLine.position.set(-originWorldPos.x, -originWorldPos.y, -originWorldPos.z);
          h.orbitLine.scale.setScalar(orbitScale);
        }
      }
    }
  }
}
