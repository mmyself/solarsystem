import * as THREE from 'three';
import { type Vec3D, vec3d } from '../core/coordinates.ts';
import { raDecToSceneDir } from '../data/nebulaeData.ts';
import { shouldShowInterstellarLabel } from '../ui/labelContext.ts';
import { makeRandom } from './proceduralTextures.ts';

export type ExoticStarId =
  | 'trappist1'
  | 'betelgeuse'
  | 'hltau'
  | 'crab-pulsar'
  | 'cygnus-x1';

export interface ExoticStarDefinition {
  id: ExoticStarId;
  name: string;
  shortLabel: string;
  subtitle: string;
  raHours: number;
  decDeg: number;
  distLy: number;
  con: string;
  visualRadius: number;
  color: string;
  approachElevDeg: number;
  description: string;
  facts: Record<string, string>;
  dir: [number, number, number];
  posLy: [number, number, number];
}

interface RawExoticStarInput {
  id: ExoticStarId;
  name: string;
  shortLabel: string;
  subtitle: string;
  raHours: number;
  decDeg: number;
  distLy: number;
  con: string;
  visualRadius: number;
  color: string;
  approachElevDeg: number;
  description: string;
  facts: Record<string, string>;
}

const RAW_EXOTIC_STARS: RawExoticStarInput[] = [
  {
    id: 'trappist1',
    name: 'TRAPPIST-1 System',
    shortLabel: 'TRAPPIST-1',
    subtitle: 'Roter Zwerg · 7 erdgroße Exoplaneten (~40,7 Lj)',
    raHours: 23.1081,
    decDeg: -5.0414,
    distLy: 40.66,
    con: 'Wassermann',
    visualRadius: 3.6,
    color: '#ff7b4a',
    approachElevDeg: 28,
    description:
      'Ultrakühler Roter Zwergstern (nur wenig größer als Jupiter), umkreist von sieben eng gepackten Gesteinsplaneten b bis h. Drei davon (e, f, g) liegen mitten in der grünen habitablen Zone — das gesamte System würde locker innerhalb der Merkurbahn Platz finden.',
    facts: {
      Sternentyp: 'M8V Roter Zwerg (2.566 K)',
      Planeten: '7 erdgroße Welten (b bis h)',
      'Habitable Zone': 'Planeten e, f, g potenziell lebensfreundlich',
      Besonderheit: 'Alle 7 Orbits kleiner als die Merkurbahn',
    },
  },
  {
    id: 'betelgeuse',
    name: 'Beteigeuze (α Orionis)',
    shortLabel: 'Beteigeuze',
    subtitle: 'Roter Überriese · Konvektions-Monster (~548 Lj)',
    raHours: 5.9195,
    decDeg: 7.4071,
    distLy: 548,
    con: 'Orion',
    visualRadius: 4.2,
    color: '#ff6438',
    approachElevDeg: 22,
    description:
      'Einer der größten bekannten Sterne am Himmel: Stünde Beteigeuze im Zentrum unseres Sonnensystems, würde seine brodelnde Oberfläche nicht nur Merkur, Venus und die Erde (innerer Ring), sondern auch den Mars verschlingen und fast bis zur Jupiterbahn reichen.',
    facts: {
      Spektraltyp: 'M1-M2 Ia-ab Roter Überriese',
      Radius: '~760× Sonnendurchmesser (>3,5 AE)',
      Oberfläche: 'Gigantische kochende Konvektionszellen',
      Schicksal: 'Supernova innerhalb der nächsten 100.000 Jahre',
    },
  },
  {
    id: 'hltau',
    name: 'HL Tauri (Proto-Scheibe)',
    shortLabel: 'HL Tauri',
    subtitle: 'Junger Protostern · Planetenwiege mit Staublücken (~450 Lj)',
    raHours: 4.5274,
    decDeg: 18.2328,
    distLy: 450,
    con: 'Stier',
    visualRadius: 4.4,
    color: '#ffaa58',
    approachElevDeg: 38,
    description:
      'Ein erst rund eine Million Jahre alter T-Tauri-Stern, umgeben von einer über 100 AE großen protoplanetaren Staubscheibe. Die weltberühmten dunklen Ringe wurden von gerade entstehenden Jungplaneten aus dem Staub freigefräst, begleitet von bipolaren Gasjets.',
    facts: {
      Alter: 'Nur ~1 Mio. Jahre (T-Tauri-Stern)',
      Scheibe: '~120 AE Durchmesser mit dunklen Lücken',
      Beobachtung: 'ALMA-Radiointerferometrie-Ikone',
      Aktivität: 'Junge Protoplaneten & bipolare Jets',
    },
  },
  {
    id: 'crab-pulsar',
    name: 'Krebs-Pulsar (PSR B0531+21)',
    shortLabel: 'Krebs-Pulsar',
    subtitle: 'Neutronenstern · 30×/s rotierender Leuchtturm (~6.500 Lj)',
    raHours: 5.575,
    decDeg: 22.014,
    distLy: 6500,
    con: 'Stier',
    visualRadius: 3.4,
    color: '#78e6ff',
    approachElevDeg: 24,
    description:
      'Das extrem dichte, nur ~20 km große Herz des Krebsnebels — entstanden bei der Supernova des Jahres 1054 n. Chr. Er rotiert 30-mal pro Sekunde, peitscht ein äquatoriales Synchrotron-Torusfeld an und fegt zwei gebündelte Strahlungskegel wie ein kosmischer Leuchtturm durch das All.',
    facts: {
      Durchmesser: 'Nur ~20 km (1,4 Sonnenmassen)',
      Rotation: '30,2 Umdrehungen pro Sekunde (33 ms)',
      Magnetfeld: '~3,8 × 10¹² Gauß (Dipolfeld)',
      Heimat: 'Im Zentrum des Krebsnebels (M1)',
    },
  },
  {
    id: 'cygnus-x1',
    name: 'Cygnus X-1 (Schwarzes Loch)',
    shortLabel: 'Cygnus X-1',
    subtitle: 'Röntgendoppelstern · Blauer Überriese & 21 M☉ Loch (~7.200 Lj)',
    raHours: 19.9726,
    decDeg: 35.2016,
    distLy: 7200,
    con: 'Schwan',
    visualRadius: 4.6,
    color: '#7ac2ff',
    approachElevDeg: 26,
    description:
      'Das erste zweifelsfrei nachgewiesene stellare Schwarze Loch der Geschichte: Es besitzt rund 21 Sonnenmassen und saugt in einem engen 5,6-Tage-Orbit dem blauen Überriesen HDE 226868 über einen leuchtenden Materiestrom gewaltige Mengen Gas ab.',
    facts: {
      'Schwarzes Loch': '~21,2 Sonnenmassen (~62 km Horizont)',
      Begleiter: 'HDE 226868 (Blauer Überriese, ~40 M☉)',
      Umlaufzeit: '5,6 Tage · Abstand nur ~0,2 AE',
      Strahlung: 'Extrem helle Röntgen-Akkretionsscheibe & Jets',
    },
  },
];

export const EXOTIC_STARS_CATALOG: readonly ExoticStarDefinition[] = RAW_EXOTIC_STARS.map(
  (s) => {
    const dir = raDecToSceneDir(s.raHours, s.decDeg);
    return {
      ...s,
      dir,
      posLy: [dir[0] * s.distLy, dir[1] * s.distLy, dir[2] * s.distLy],
    };
  }
);

export interface ExoticStarHandle {
  def: ExoticStarDefinition;
  posLy: Vec3D;
  anchorGroup: THREE.Group;
  detailGroup: THREE.Group;
  beaconSprite: THREE.Sprite;
  hitMesh: THREE.Mesh;
  vrLabel?: THREE.Sprite;
  built: boolean;
  onUpdate?: (elapsedSec: number) => void;
}

function createRadialGlowTex(inner: string, mid: string, outer = 'rgba(0,0,0,0)'): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0.0, inner);
  g.addColorStop(0.32, mid);
  g.addColorStop(1.0, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCircleLoop(radius: number, color: string, opacity: number, segments = 128, depthTest = true): THREE.LineLoop {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    depthTest,
  });
  return new THREE.LineLoop(geo, mat);
}

function createVrLabel(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '600 26px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 28;
  canvas.width = w;
  canvas.height = 44;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0,0,0,0.95)';
  ctx.shadowBlur = 7;
  ctx.fillText(text, w / 2, 23);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })
  );
  sprite.scale.set((w / 44) * 3.2, 3.2, 1);
  sprite.renderOrder = 25;
  sprite.visible = false;
  return sprite;
}

function createConvectionStarShader(opts: {
  coldColor: THREE.Color;
  midColor: THREE.Color;
  hotColor: THREE.Color;
  cellScale: number;
  boilSpeed: number;
  boilAmp: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCold: { value: opts.coldColor },
      uMid: { value: opts.midColor },
      uHot: { value: opts.hotColor },
      uScale: { value: opts.cellScale },
      uSpeed: { value: opts.boilSpeed },
      uAmp: { value: opts.boilAmp },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;
      uniform float uSpeed;
      uniform float uAmp;
      varying vec3 vObjNormal;
      varying vec3 vObjPos;
      varying vec3 vViewDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
        float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
        return mix(
          mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
          mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
          f.z
        );
      }

      void main() {
        vec3 n = normalize(normal);
        float boil = noise3(n * uScale + vec3(uTime * uSpeed, uTime * uSpeed * 0.7, -uTime * uSpeed * 0.5));
        vec3 displaced = position + n * ((boil - 0.5) * uAmp);
        vObjPos = n;
        vObjNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCold;
      uniform vec3 uMid;
      uniform vec3 uHot;
      uniform float uScale;
      uniform float uSpeed;
      varying vec3 vObjNormal;
      varying vec3 vObjPos;
      varying vec3 vViewDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
        float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
        return mix(
          mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
          mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.03 + vec3(1.7, -2.3, 0.9);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vObjPos);
        vec3 shift = vec3(uTime * uSpeed, uTime * uSpeed * 0.65, -uTime * uSpeed * 0.45);
        float cells = fbm(dir * uScale + shift);
        float detail = fbm(dir * (uScale * 2.4) - shift * 1.4);
        float temp = clamp(cells * 0.72 + detail * 0.34, 0.0, 1.0);

        float ndotv = clamp(dot(normalize(vObjNormal), normalize(vViewDir)), 0.0, 1.0);
        float limb = pow(max(ndotv, 0.0001), 0.52);

        vec3 col = mix(uCold, uMid, smoothstep(0.22, 0.58, temp));
        col = mix(col, uHot, smoothstep(0.55, 0.88, temp));
        col *= mix(0.42, 1.38, limb);
        col += uHot * (1.0 - limb) * 0.16;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export class ExoticStarsLayer {
  public readonly root = new THREE.Group();
  public readonly handles: ExoticStarHandle[] = [];
  public readonly byId = new Map<ExoticStarId, ExoticStarHandle>();
  public readonly selectableMeshes: THREE.Mesh[] = [];

  private beaconTex: THREE.CanvasTexture | null = null;
  private vrLabelsVisible = false;
  private tmpPos = new THREE.Vector3();

  constructor() {
    this.root.name = 'ExoticStarsLayer';

    for (const def of EXOTIC_STARS_CATALOG) {
      const anchorGroup = new THREE.Group();
      anchorGroup.name = `ExoticStar_${def.id}`;
      anchorGroup.position.set(def.posLy[0], def.posLy[1], def.posLy[2]);

      const detailGroup = new THREE.Group();
      detailGroup.visible = false;
      anchorGroup.add(detailGroup);

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(def.visualRadius * 0.46, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData.interstellarType = 'exoticStar';
      hitMesh.userData.exoticStarId = def.id;
      anchorGroup.add(hitMesh);
      this.selectableMeshes.push(hitMesh);

      const beaconSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          color: def.color,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      beaconSprite.scale.setScalar(def.visualRadius * 1.45);
      beaconSprite.renderOrder = 10;
      anchorGroup.add(beaconSprite);

      const handle: ExoticStarHandle = {
        def,
        posLy: vec3d(def.posLy[0], def.posLy[1], def.posLy[2]),
        anchorGroup,
        detailGroup,
        beaconSprite,
        hitMesh,
        built: false,
      };
      this.handles.push(handle);
      this.byId.set(def.id, handle);
      this.root.add(anchorGroup);
    }
  }

  private getBeaconTex(): THREE.CanvasTexture {
    if (!this.beaconTex) {
      this.beaconTex = createRadialGlowTex(
        'rgba(255,255,255,1)',
        'rgba(210,235,255,0.48)'
      );
      for (const h of this.handles) {
        h.beaconSprite.material.map = this.beaconTex;
        h.beaconSprite.material.needsUpdate = true;
      }
    }
    return this.beaconTex;
  }

  public setXrMode(inXr: boolean): void {
    this.vrLabelsVisible = inXr;
    for (const h of this.handles) {
      if (h.vrLabel) {
        h.vrLabel.visible = inXr;
      } else if (inXr && h.built) {
        const lbl = createVrLabel(h.def.shortLabel, h.def.color);
        lbl.position.set(0, h.def.visualRadius * 0.95, 0);
        lbl.visible = true;
        h.anchorGroup.add(lbl);
        h.vrLabel = lbl;
      }
    }
  }

  public ensureBuilt(id: ExoticStarId): void {
    const handle = this.byId.get(id);
    if (!handle || handle.built) return;
    handle.built = true;

    this.getBeaconTex();
    if (this.vrLabelsVisible && !handle.vrLabel) {
      const lbl = createVrLabel(handle.def.shortLabel, handle.def.color);
      lbl.position.set(0, handle.def.visualRadius * 0.95, 0);
      lbl.visible = true;
      handle.anchorGroup.add(lbl);
      handle.vrLabel = lbl;
    }

    if (id === 'trappist1') {
      handle.onUpdate = this.buildTrappist1(handle.detailGroup);
    } else if (id === 'betelgeuse') {
      handle.onUpdate = this.buildBetelgeuse(handle.detailGroup);
    } else if (id === 'hltau') {
      handle.onUpdate = this.buildHlTauri(handle.detailGroup);
    } else if (id === 'crab-pulsar') {
      handle.onUpdate = this.buildCrabPulsar(handle.detailGroup);
    } else if (id === 'cygnus-x1') {
      handle.onUpdate = this.buildCygnusX1(handle.detailGroup);
    }
  }

  public update(elapsedSec: number, cameraWorldPos: THREE.Vector3, distSol: number): void {
    if (distSol > 32_000) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    this.getBeaconTex();

    for (const h of this.handles) {
      h.anchorGroup.getWorldPosition(this.tmpPos);
      const dist = cameraWorldPos.distanceTo(this.tmpPos);

      if (!h.built && dist < h.def.visualRadius * 28) {
        this.ensureBuilt(h.def.id);
      }

      const showDetail = h.built && dist < h.def.visualRadius * 36;
      h.detailGroup.visible = showDetail;
      h.beaconSprite.visible = !showDetail && dist < 5_000;

      if (h.vrLabel) {
        h.vrLabel.visible =
          this.vrLabelsVisible &&
          shouldShowInterstellarLabel({
            kind: 'exotic-star',
            id: h.def.id,
            camDistSol: distSol,
            distObj: dist,
          });
      }

      if (showDetail && h.onUpdate) {
        h.onUpdate(elapsedSec);
      }
    }
  }

  private buildTrappist1(group: THREE.Group): (t: number) => void {
    const starMat = createConvectionStarShader({
      coldColor: new THREE.Color('#6b130a'),
      midColor: new THREE.Color('#d93b1a'),
      hotColor: new THREE.Color('#ffaa55'),
      cellScale: 4.5,
      boilSpeed: 0.28,
      boilAmp: 0.015,
    });
    const starMesh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 36, 28), starMat);
    starMesh.renderOrder = 12;
    group.add(starMesh);

    const corona = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createRadialGlowTex('rgba(255,215,155,0.95)', 'rgba(255,95,45,0.42)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    corona.scale.setScalar(2.15);
    corona.renderOrder = 11;
    group.add(corona);

    // Translucent emerald habitable zone ring
    const hzMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uInner: { value: 1.36 },
        uOuter: { value: 2.66 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vXZ;
        void main() {
          vXZ = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uInner;
        uniform float uOuter;
        varying vec2 vXZ;
        void main() {
          float r = length(vXZ);
          float inEdge = smoothstep(uInner, uInner + 0.28, r);
          float outEdge = 1.0 - smoothstep(uOuter - 0.34, uOuter, r);
          float band = inEdge * outEdge;
          float ripple = 0.85 + 0.15 * sin(r * 18.0);
          vec3 col = vec3(0.18, 0.92, 0.56);
          gl_FragColor = vec4(col, band * 0.24 * ripple);
        }
      `,
    });
    const hzRing = new THREE.Mesh(new THREE.RingGeometry(1.36, 2.66, 96, 2), hzMat);
    hzRing.rotation.x = -Math.PI / 2;
    hzRing.renderOrder = 9;
    group.add(hzRing);

    // Outer Mercury-orbit reference ring showing compact size
    group.add(createCircleLoop(3.55, '#ffbe66', 0.28, 128));

    const planetSpecs: Array<{
      name: string;
      r: number;
      size: number;
      color: string;
      habitable?: boolean;
      speed: number;
      phase: number;
    }> = [
      { name: 'b', r: 0.86, size: 0.088, color: '#d47452', speed: 1.45, phase: 0.4 },
      { name: 'c', r: 1.12, size: 0.086, color: '#e2a36c', speed: 1.08, phase: 2.1 },
      { name: 'd', r: 1.44, size: 0.072, color: '#6ec4c9', habitable: true, speed: 0.78, phase: 4.0 },
      { name: 'e', r: 1.76, size: 0.082, color: '#45a6e6', habitable: true, speed: 0.58, phase: 1.1 },
      { name: 'f', r: 2.12, size: 0.088, color: '#58b8d9', habitable: true, speed: 0.44, phase: 3.3 },
      { name: 'g', r: 2.52, size: 0.092, color: '#7ba7c9', habitable: true, speed: 0.34, phase: 5.2 },
      { name: 'h', r: 2.98, size: 0.068, color: '#a9b8cf', speed: 0.24, phase: 2.7 },
    ];

    const planetSphereGeo = new THREE.SphereGeometry(1, 20, 16);
    const orbiters: Array<{ mesh: THREE.Group; r: number; speed: number; phase: number }> = [];
    const rnd = makeRandom(701);

    for (const p of planetSpecs) {
      group.add(
        createCircleLoop(
          p.r,
          p.habitable ? '#5ce6a5' : '#96a6c4',
          p.habitable ? 0.38 : 0.22,
          96
        )
      );
      const holder = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: p.color,
        roughness: p.habitable ? 0.58 : 0.82,
        metalness: 0.08,
        emissive: p.habitable ? '#144452' : '#2a120a',
        emissiveIntensity: 0.45,
      });
      const body = new THREE.Mesh(planetSphereGeo, bodyMat);
      body.scale.setScalar(p.size);
      body.rotation.y = rnd() * Math.PI * 2;
      body.renderOrder = 12;
      holder.add(body);

      if (p.habitable) {
        const atmo = new THREE.Mesh(
          planetSphereGeo,
          new THREE.MeshBasicMaterial({
            color: '#6ce8ff',
            transparent: true,
            opacity: 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        atmo.scale.setScalar(p.size * 1.24);
        atmo.renderOrder = 13;
        holder.add(atmo);
      }

      group.add(holder);
      orbiters.push({ mesh: holder, r: p.r, speed: p.speed, phase: p.phase });
    }

    return (t: number) => {
      starMat.uniforms.uTime.value = t;
      starMesh.rotation.y = t * 0.16;
      for (const ob of orbiters) {
        const ang = ob.phase + t * ob.speed;
        ob.mesh.position.set(Math.cos(ang) * ob.r, 0, Math.sin(ang) * ob.r);
      }
    };
  }

  private buildBetelgeuse(group: THREE.Group): (t: number) => void {
    const giantMat = createConvectionStarShader({
      coldColor: new THREE.Color('#520b05'),
      midColor: new THREE.Color('#cf2b0f'),
      hotColor: new THREE.Color('#ffb54f'),
      cellScale: 2.35,
      boilSpeed: 0.16,
      boilAmp: 0.14,
    });
    const giantSphere = new THREE.Mesh(new THREE.SphereGeometry(1.85, 56, 42), giantMat);
    giantSphere.renderOrder = 12;
    group.add(giantSphere);

    // Translucent circumstellar dust mass-loss envelope
    const shellMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float rim = 1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float wisp = 0.78 + 0.22 * sin(vNormal.y * 8.0 + uTime * 0.6);
          float alpha = pow(max(rim, 0.0001), 1.8) * 0.42 * wisp;
          gl_FragColor = vec4(1.0, 0.38, 0.14, alpha);
        }
      `,
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(2.35, 36, 28), shellMat);
    shell.renderOrder = 13;
    group.add(shell);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createRadialGlowTex('rgba(255,155,80,0.65)', 'rgba(220,60,20,0.22)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.setScalar(7.4);
    halo.renderOrder = 10;
    group.add(halo);

    // Solar system orbital scale comparisons: Earth (1 AU) inside, Jupiter (5.2 AU), Saturn (9.5 AU)
    const earthRef = createCircleLoop(0.52, '#4ce2ff', 0.48, 96, false);
    earthRef.renderOrder = 16;
    group.add(earthRef);
    const jupiterRef = createCircleLoop(2.65, '#ffcb70', 0.56, 128);
    jupiterRef.renderOrder = 14;
    group.add(jupiterRef);
    const saturnRef = createCircleLoop(4.05, '#d4a668', 0.24, 128);
    saturnRef.renderOrder = 14;
    group.add(saturnRef);

    return (t: number) => {
      giantMat.uniforms.uTime.value = t;
      shellMat.uniforms.uTime.value = t;
      giantSphere.rotation.y = t * 0.05;
    };
  }

  private buildHlTauri(group: THREE.Group): (t: number) => void {
    const coreMat = createConvectionStarShader({
      coldColor: new THREE.Color('#c25a14'),
      midColor: new THREE.Color('#ffaa42'),
      hotColor: new THREE.Color('#fff1bd'),
      cellScale: 4.0,
      boilSpeed: 0.35,
      boilAmp: 0.015,
    });
    const protostar = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 24), coreMat);
    protostar.renderOrder = 13;
    group.add(protostar);

    const coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createRadialGlowTex('rgba(255,245,205,1)', 'rgba(255,165,60,0.5)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreGlow.scale.setScalar(2.0);
    coreGlow.renderOrder = 12;
    group.add(coreGlow);

    // Bipolar protostellar jets along +/- Y
    const jetMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float axial = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.28, 1.0, vUv.y));
          float pulse = 0.72 + 0.28 * sin(vUv.y * 22.0 - uTime * 5.0);
          vec3 col = mix(vec3(0.45, 0.78, 1.0), vec3(0.85, 0.94, 1.0), 1.0 - vUv.y);
          gl_FragColor = vec4(col, axial * pulse * 0.42);
        }
      `,
    });
    const jetGeo = new THREE.CylinderGeometry(0.28, 0.03, 3.8, 24, 1, true);
    const jetTop = new THREE.Mesh(jetGeo, jetMat);
    jetTop.position.y = 2.05;
    jetTop.renderOrder = 11;
    const jetBot = new THREE.Mesh(jetGeo, jetMat);
    jetBot.rotation.x = Math.PI;
    jetBot.position.y = -2.05;
    jetBot.renderOrder = 11;
    group.add(jetTop, jetBot);

    // Iconic ALMA protoplanetary disk with spiral arms and dark planet-carved gaps
    const diskMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: 0.48 },
        uOuter: { value: 4.25 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vXY;
        void main() {
          vXY = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uInner;
        uniform float uOuter;
        varying vec2 vXY;
        void main() {
          float r = length(vXY);
          float normR = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
          float theta = atan(vXY.y, vXY.x);

          // Differential Keplerian shear
          float rotTheta = theta - uTime * (0.65 / (0.28 + normR));
          float spiral = 0.82 + 0.18 * sin(rotTheta * 3.0 + normR * 18.0) * sin(rotTheta * 2.0 - normR * 9.0);

          // 4 prominent dark ALMA gaps
          float g1 = smoothstep(0.015, 0.055, abs(normR - 0.24));
          float g2 = smoothstep(0.014, 0.048, abs(normR - 0.46));
          float g3 = smoothstep(0.012, 0.044, abs(normR - 0.65));
          float g4 = smoothstep(0.012, 0.040, abs(normR - 0.82));
          float gaps = g1 * g2 * g3 * g4;

          float env = smoothstep(0.0, 0.06, normR) * (1.0 - smoothstep(0.76, 1.0, normR));
          vec3 innerHot = vec3(1.0, 0.86, 0.54);
          vec3 midWarm = vec3(0.95, 0.48, 0.16);
          vec3 outerDust = vec3(0.42, 0.14, 0.06);
          vec3 col = mix(innerHot, midWarm, smoothstep(0.0, 0.48, normR));
          col = mix(col, outerDust, smoothstep(0.45, 0.96, normR));
          col *= (0.45 + 0.72 * spiral) * (0.14 + 0.86 * gaps);

          float alpha = env * (0.18 + 0.80 * gaps);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const diskMesh = new THREE.Mesh(new THREE.RingGeometry(0.48, 4.25, 128, 12), diskMat);
    diskMesh.rotation.x = -Math.PI / 2;
    diskMesh.renderOrder = 10;
    group.add(diskMesh);

    // 3 forming protoplanets inside the dark gaps
    const embryoGeo = new THREE.SphereGeometry(0.075, 16, 12);
    const embryos: Array<{ pivot: THREE.Group; r: number; speed: number; phase: number }> = [];
    const embryoSpecs = [
      { r: 1.38, speed: 0.68, phase: 0.5, col: '#ffd28a' },
      { r: 2.22, speed: 0.42, phase: 2.8, col: '#ffb666' },
      { r: 2.93, speed: 0.28, phase: 4.9, col: '#ff994d' },
    ];
    for (const emb of embryoSpecs) {
      const holder = new THREE.Group();
      const sphere = new THREE.Mesh(
        embryoGeo,
        new THREE.MeshBasicMaterial({ color: emb.col })
      );
      sphere.renderOrder = 13;
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: createRadialGlowTex('rgba(255,220,160,0.9)', 'rgba(255,140,60,0.3)'),
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.scale.setScalar(0.36);
      halo.renderOrder = 13;
      holder.add(sphere, halo);
      group.add(holder);
      embryos.push({ pivot: holder, r: emb.r, speed: emb.speed, phase: emb.phase });
    }

    return (t: number) => {
      coreMat.uniforms.uTime.value = t;
      jetMat.uniforms.uTime.value = t;
      diskMat.uniforms.uTime.value = t;
      for (const e of embryos) {
        const ang = e.phase + t * e.speed;
        e.pivot.position.set(Math.cos(ang) * e.r, 0, Math.sin(ang) * e.r);
      }
    };
  }

  private buildCrabPulsar(group: THREE.Group): (t: number) => void {
    // Tilted slightly so equatorial synchrotron torus frames cleanly on approach
    const systemGroup = new THREE.Group();
    systemGroup.rotation.set(0.22, 0, -0.18);
    group.add(systemGroup);

    const nsMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 24, 18),
      new THREE.MeshBasicMaterial({ color: '#e8fcff' })
    );
    nsMesh.renderOrder = 16;
    systemGroup.add(nsMesh);

    const coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createRadialGlowTex('rgba(230,252,255,1)', 'rgba(95,210,255,0.55)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreGlow.scale.setScalar(1.9);
    coreGlow.renderOrder = 15;
    systemGroup.add(coreGlow);

    // Chandra-style synchrotron equatorial shock rings & rippling torus
    const torusMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vXY;
        void main() {
          vXY = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vXY;
        void main() {
          float r = length(vXY);
          float wave = 0.5 + 0.5 * sin(r * 16.0 - uTime * 4.5);
          float ringD = (r - 0.92) / 0.16;
          float innerRing = exp(-(ringD * ringD));
          float outerTorus = smoothstep(0.65, 1.25, r) * (1.0 - smoothstep(1.95, 2.85, r));
          float intensity = innerRing * 0.72 + outerTorus * (0.28 + 0.22 * wave);
          vec3 col = mix(vec3(0.32, 0.85, 1.0), vec3(0.68, 0.58, 1.0), smoothstep(0.9, 2.4, r));
          gl_FragColor = vec4(col, clamp(intensity, 0.0, 0.88));
        }
      `,
    });
    const torusMesh = new THREE.Mesh(new THREE.RingGeometry(0.55, 2.85, 96, 4), torusMat);
    torusMesh.rotation.x = -Math.PI / 2;
    torusMesh.renderOrder = 14;
    systemGroup.add(torusMesh);

    // Tilted magnetic axis rotor carrying 12 dipole field lines + twin pulsar beams
    const magAxisHolder = new THREE.Group();
    const spinPivot = new THREE.Group();
    magAxisHolder.add(spinPivot);
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.z = 0.56;
    spinPivot.add(tiltGroup);
    systemGroup.add(magAxisHolder);

    const fieldMat = new THREE.LineBasicMaterial({
      color: '#88d4ff',
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const numLines = 12;
    for (let i = 0; i < numLines; i++) {
      const phi = (i / numLines) * Math.PI * 2;
      const rMax = 2.05;
      const pts: THREE.Vector3[] = [];
      const segs = 48;
      for (let s = 0; s <= segs; s++) {
        const theta = (s / segs) * Math.PI;
        const sinT = Math.sin(theta);
        const r = Math.max(0.2, rMax * sinT * sinT);
        pts.push(
          new THREE.Vector3(
            r * sinT * Math.cos(phi),
            r * Math.cos(theta),
            r * sinT * Math.sin(phi)
          )
        );
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), fieldMat);
      line.renderOrder = 14;
      tiltGroup.add(line);
    }

    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float axial = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.24, 1.0, vUv.y));
          float pulse = 0.78 + 0.22 * sin(vUv.y * 28.0 - uTime * 9.0);
          vec3 col = mix(vec3(0.45, 0.92, 1.0), vec3(0.92, 0.98, 1.0), 1.0 - vUv.y);
          gl_FragColor = vec4(col, axial * pulse * 0.62);
        }
      `,
    });
    const beamGeo = new THREE.CylinderGeometry(0.62, 0.05, 3.6, 28, 1, true);
    const beamN = new THREE.Mesh(beamGeo, beamMat);
    beamN.position.y = 1.9;
    beamN.renderOrder = 15;
    const beamS = new THREE.Mesh(beamGeo, beamMat);
    beamS.rotation.x = Math.PI;
    beamS.position.y = -1.9;
    beamS.renderOrder = 15;
    tiltGroup.add(beamN, beamS);

    return (t: number) => {
      torusMat.uniforms.uTime.value = t;
      beamMat.uniforms.uTime.value = t;
      // Visually legible fast pulsar sweep (~2.6 rad/s = clear lighthouse sweep without strobing)
      spinPivot.rotation.y = t * 4.8;
    };
  }

  private buildCygnusX1(group: THREE.Group): (t: number) => void {
    const orbitPivot = new THREE.Group();
    orbitPivot.rotation.set(0.22, 0, 0.08);
    group.add(orbitPivot);

    // Blue Supergiant companion HDE 226868 (tidally deformed toward Roche L1)
    const companionMat = createConvectionStarShader({
      coldColor: new THREE.Color('#2c66d4'),
      midColor: new THREE.Color('#6db6ff'),
      hotColor: new THREE.Color('#e6f5ff'),
      cellScale: 5.5,
      boilSpeed: 0.42,
      boilAmp: 0.02,
    });
    const companion = new THREE.Mesh(new THREE.SphereGeometry(1.22, 40, 30), companionMat);
    companion.position.set(-1.35, 0, 0);
    companion.scale.set(1.12, 0.96, 0.96);
    companion.renderOrder = 12;
    orbitPivot.add(companion);

    const compGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createRadialGlowTex('rgba(215,242,255,0.85)', 'rgba(70,155,255,0.34)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    compGlow.position.copy(companion.position);
    compGlow.scale.setScalar(4.4);
    compGlow.renderOrder = 11;
    orbitPivot.add(compGlow);

    // 21 solar-mass Black Hole at +X
    const bhGroup = new THREE.Group();
    bhGroup.position.set(1.65, 0, 0);
    orbitPivot.add(bhGroup);

    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 28, 22),
      new THREE.MeshBasicMaterial({ color: '#000000' })
    );
    horizon.renderOrder = 14;
    bhGroup.add(horizon);

    // Thin white-blue gravitational photon ring
    const photonRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.018, 12, 64),
      new THREE.MeshBasicMaterial({ color: '#c8f0ff' })
    );
    photonRing.rotation.x = Math.PI / 2;
    photonRing.renderOrder = 15;
    bhGroup.add(photonRing);

    // Swirling hot X-ray accretion disk
    const accDiskMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: 0.28 },
        uOuter: { value: 1.38 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vXY;
        void main() {
          vXY = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uInner;
        uniform float uOuter;
        varying vec2 vXY;
        void main() {
          float r = length(vXY);
          float nr = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
          float ang = atan(vXY.y, vXY.x);
          float swirl = ang - uTime * (3.2 / (0.25 + nr));
          float bands = 0.72 + 0.28 * sin(swirl * 3.0 + nr * 22.0) * sin(swirl * 2.0 - nr * 11.0);
          float env = smoothstep(0.0, 0.08, nr) * (1.0 - smoothstep(0.55, 1.0, nr));
          vec3 innerXray = vec3(0.86, 0.97, 1.0);
          vec3 midHot = vec3(0.45, 0.78, 1.0);
          vec3 outerGold = vec3(1.0, 0.56, 0.20);
          vec3 col = mix(innerXray, midHot, smoothstep(0.0, 0.35, nr));
          col = mix(col, outerGold, smoothstep(0.35, 0.92, nr));
          gl_FragColor = vec4(col * (0.7 + 0.55 * bands), clamp(env * 0.92, 0.0, 1.0));
        }
      `,
    });
    const accDisk = new THREE.Mesh(new THREE.RingGeometry(0.28, 1.38, 96, 8), accDiskMat);
    accDisk.rotation.x = -Math.PI / 2;
    accDisk.renderOrder = 13;
    bhGroup.add(accDisk);

    // Relativistic black hole jets
    const bhJetMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float axial = smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.2, 1.0, vUv.y));
          float knot = 0.72 + 0.28 * sin(vUv.y * 26.0 - uTime * 7.0);
          vec3 col = mix(vec3(0.55, 0.88, 1.0), vec3(0.92, 0.98, 1.0), 1.0 - vUv.y);
          gl_FragColor = vec4(col, axial * knot * 0.55);
        }
      `,
    });
    const bhJetGeo = new THREE.CylinderGeometry(0.22, 0.025, 2.9, 20, 1, true);
    const bhJetTop = new THREE.Mesh(bhJetGeo, bhJetMat);
    bhJetTop.position.y = 1.55;
    bhJetTop.renderOrder = 13;
    const bhJetBot = new THREE.Mesh(bhJetGeo, bhJetMat);
    bhJetBot.rotation.x = Math.PI;
    bhJetBot.position.y = -1.55;
    bhJetBot.renderOrder = 13;
    bhGroup.add(bhJetTop, bhJetBot);

    // Curved Roche-lobe accretion stream from supergiant L1 tip into black hole disk
    const streamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.0, 0.0),
      new THREE.Vector3(0.32, 0.02, 0.22),
      new THREE.Vector3(0.76, 0.01, 0.44),
      new THREE.Vector3(1.18, 0.0, 0.42),
      new THREE.Vector3(1.48, 0.0, 0.14),
    ]);
    const streamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float taper = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
          float flow = 0.65 + 0.35 * sin(vUv.x * 24.0 - uTime * 5.2);
          vec3 col = mix(vec3(0.46, 0.80, 1.0), vec3(1.0, 0.82, 0.54), smoothstep(0.25, 0.95, vUv.x));
          gl_FragColor = vec4(col, taper * flow * 0.72);
        }
      `,
    });
    const streamTube = new THREE.Mesh(
      new THREE.TubeGeometry(streamCurve, 44, 0.068, 12, false),
      streamMat
    );
    streamTube.renderOrder = 12;
    orbitPivot.add(streamTube);

    return (t: number) => {
      companionMat.uniforms.uTime.value = t;
      accDiskMat.uniforms.uTime.value = t;
      bhJetMat.uniforms.uTime.value = t;
      streamMat.uniforms.uTime.value = t;
      orbitPivot.rotation.y = t * 0.14;
    };
  }
}
