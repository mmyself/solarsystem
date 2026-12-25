import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  atan,
  clamp,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalLocal,
  normalView,
  normalize,
  positionLocal,
  positionView,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import { attachUniforms, tslFbm3D, tslNoise3D, type TslMaterialWithUniforms } from '../shaders/tslHelpers.ts';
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

function createCircleLoop(radius: number, color: string, opacity: number, segments = 128, depthTest = true): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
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
  return new THREE.Line(geo, mat);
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
}): TslMaterialWithUniforms<THREE.Material> {
  const uTime = uniform(0);
  const uCold = uniform(opts.coldColor);
  const uMid = uniform(opts.midColor);
  const uHot = uniform(opts.hotColor);
  const uScale = uniform(opts.cellScale);
  const uSpeed = uniform(opts.boilSpeed);
  const uAmp = uniform(opts.boilAmp);

  const baseMat = new MeshBasicNodeMaterial();
  const nObj = normalize(normalLocal);
  const boil = tslNoise3D(nObj.mul(uScale).add(vec3(uTime.mul(uSpeed), uTime.mul(uSpeed).mul(0.7), uTime.mul(uSpeed).mul(-0.5))));
  baseMat.positionNode = positionLocal.add(nObj.mul(boil.sub(0.5).mul(uAmp)));

  baseMat.colorNode = Fn(() => {
    const dir = normalize(nObj);
    const shift = vec3(uTime.mul(uSpeed), uTime.mul(uSpeed).mul(0.65), uTime.mul(uSpeed).mul(-0.45));
    const cells = tslFbm3D(dir.mul(uScale).add(shift), 4);
    const detail = tslFbm3D(dir.mul(uScale.mul(2.4)).sub(shift.mul(1.4)), 4);
    const temp = clamp(cells.mul(0.72).add(detail.mul(0.34)), 0.0, 1.0);
    const ndotv = clamp(dot(normalize(normalView), normalize(positionView.negate())), 0.0, 1.0);
    const limb = pow(max(ndotv, float(0.0001)), 0.52);
    const col0 = mix(uCold, uMid, smoothstep(0.22, 0.58, temp));
    const col1 = mix(col0, uHot, smoothstep(0.55, 0.88, temp));
    return col1.mul(mix(float(0.42), float(1.38), limb)).add(uHot.mul(float(1.0).sub(limb)).mul(0.16));
  })();

  return attachUniforms(baseMat, {
    uTime,
    uCold,
    uMid,
    uHot,
    uScale,
    uSpeed,
    uAmp,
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
    const hzInnerU = uniform(1.36);
    const hzOuterU = uniform(2.66);
    const hzBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const hzOut = Fn(() => {
      const r = length(positionLocal.xy);
      const inEdge = smoothstep(hzInnerU, hzInnerU.add(0.28), r);
      const outEdge = float(1.0).sub(smoothstep(hzOuterU.sub(0.34), hzOuterU, r));
      const band = inEdge.mul(outEdge);
      const ripple = float(0.85).add(sin(r.mul(18.0)).mul(0.15));
      return vec4(0.18, 0.92, 0.56, band.mul(0.24).mul(ripple));
    })();
    hzBaseMat.colorNode = hzOut.rgb;
    hzBaseMat.opacityNode = hzOut.a;
    const hzMat = attachUniforms(hzBaseMat, { uInner: hzInnerU, uOuter: hzOuterU });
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
    const shellTimeU = uniform(0);
    const shellBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
    });
    const shellOut = Fn(() => {
      const n = normalize(normalView);
      const rim = float(1.0).sub(clamp(abs(dot(n, normalize(positionView.negate()))), 0.0, 1.0));
      const wisp = float(0.78).add(sin(n.y.mul(8.0).add(shellTimeU.mul(0.6))).mul(0.22));
      const alpha = pow(max(rim, float(0.0001)), 1.8).mul(0.42).mul(wisp);
      return vec4(1.0, 0.38, 0.14, alpha);
    })();
    shellBaseMat.colorNode = shellOut.rgb;
    shellBaseMat.opacityNode = shellOut.a;
    const shellMat = attachUniforms(shellBaseMat, { uTime: shellTimeU });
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
    const jetTimeU = uniform(0);
    const jetBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const jetOut = Fn(() => {
      const vUv = uv();
      const axial = smoothstep(0.0, 0.14, vUv.y).mul(float(1.0).sub(smoothstep(0.28, 1.0, vUv.y)));
      const pulse = float(0.72).add(sin(vUv.y.mul(22.0).sub(jetTimeU.mul(5.0))).mul(0.28));
      const col = mix(vec3(0.45, 0.78, 1.0), vec3(0.85, 0.94, 1.0), float(1.0).sub(vUv.y));
      return vec4(col, axial.mul(pulse).mul(0.42));
    })();
    jetBaseMat.colorNode = jetOut.rgb;
    jetBaseMat.opacityNode = jetOut.a;
    const jetMat = attachUniforms(jetBaseMat, { uTime: jetTimeU });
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
    const diskTimeU = uniform(0);
    const diskInnerU = uniform(0.48);
    const diskOuterU = uniform(4.25);
    const diskBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const diskOut = Fn(() => {
      const xy = positionLocal.xy;
      const r = length(xy);
      const normR = clamp(r.sub(diskInnerU).div(diskOuterU.sub(diskInnerU)), 0.0, 1.0);
      const theta = atan(xy.y, xy.x);
      const rotTheta = theta.sub(diskTimeU.mul(float(0.65).div(float(0.28).add(normR))));
      const spiral = float(0.82).add(
        sin(rotTheta.mul(3.0).add(normR.mul(18.0))).mul(sin(rotTheta.mul(2.0).sub(normR.mul(9.0)))).mul(0.18)
      );
      const g1 = smoothstep(0.015, 0.055, abs(normR.sub(0.24)));
      const g2 = smoothstep(0.014, 0.048, abs(normR.sub(0.46)));
      const g3 = smoothstep(0.012, 0.044, abs(normR.sub(0.65)));
      const g4 = smoothstep(0.012, 0.040, abs(normR.sub(0.82)));
      const gaps = g1.mul(g2).mul(g3).mul(g4);
      const env = smoothstep(0.0, 0.06, normR).mul(float(1.0).sub(smoothstep(0.76, 1.0, normR)));
      const col0 = mix(vec3(1.0, 0.86, 0.54), vec3(0.95, 0.48, 0.16), smoothstep(0.0, 0.48, normR));
      const col1 = mix(col0, vec3(0.42, 0.14, 0.06), smoothstep(0.45, 0.96, normR));
      const col = col1.mul(float(0.45).add(spiral.mul(0.72))).mul(float(0.14).add(gaps.mul(0.86)));
      const alpha = env.mul(float(0.18).add(gaps.mul(0.80)));
      return vec4(col, alpha);
    })();
    diskBaseMat.colorNode = diskOut.rgb;
    diskBaseMat.opacityNode = diskOut.a;
    const diskMat = attachUniforms(diskBaseMat, { uTime: diskTimeU, uInner: diskInnerU, uOuter: diskOuterU });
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
    const torusTimeU = uniform(0);
    const torusBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const torusOut = Fn(() => {
      const r = length(positionLocal.xy);
      const wave = float(0.5).add(sin(r.mul(16.0).sub(torusTimeU.mul(4.5))).mul(0.5));
      const ringD = r.sub(0.92).div(0.16);
      const innerRing = exp(ringD.mul(ringD).negate());
      const outerTorus = smoothstep(0.65, 1.25, r).mul(float(1.0).sub(smoothstep(1.95, 2.85, r)));
      const intensity = innerRing.mul(0.72).add(outerTorus.mul(float(0.28).add(wave.mul(0.22))));
      const col = mix(vec3(0.32, 0.85, 1.0), vec3(0.68, 0.58, 1.0), smoothstep(0.9, 2.4, r));
      return vec4(col, clamp(intensity, 0.0, 0.88));
    })();
    torusBaseMat.colorNode = torusOut.rgb;
    torusBaseMat.opacityNode = torusOut.a;
    const torusMat = attachUniforms(torusBaseMat, { uTime: torusTimeU });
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

    const beamTimeU = uniform(0);
    const beamBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const beamOut = Fn(() => {
      const vUv = uv();
      const axial = smoothstep(0.0, 0.08, vUv.y).mul(float(1.0).sub(smoothstep(0.24, 1.0, vUv.y)));
      const pulse = float(0.78).add(sin(vUv.y.mul(28.0).sub(beamTimeU.mul(9.0))).mul(0.22));
      const col = mix(vec3(0.45, 0.92, 1.0), vec3(0.92, 0.98, 1.0), float(1.0).sub(vUv.y));
      return vec4(col, axial.mul(pulse).mul(0.62));
    })();
    beamBaseMat.colorNode = beamOut.rgb;
    beamBaseMat.opacityNode = beamOut.a;
    const beamMat = attachUniforms(beamBaseMat, { uTime: beamTimeU });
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
    const accTimeU = uniform(0);
    const accInnerU = uniform(0.28);
    const accOuterU = uniform(1.38);
    const accBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const accOut = Fn(() => {
      const xy = positionLocal.xy;
      const r = length(xy);
      const nr = clamp(r.sub(accInnerU).div(accOuterU.sub(accInnerU)), 0.0, 1.0);
      const ang = atan(xy.y, xy.x);
      const swirl = ang.sub(accTimeU.mul(float(3.2).div(float(0.25).add(nr))));
      const bands = float(0.72).add(
        sin(swirl.mul(3.0).add(nr.mul(22.0))).mul(sin(swirl.mul(2.0).sub(nr.mul(11.0)))).mul(0.28)
      );
      const env = smoothstep(0.0, 0.08, nr).mul(float(1.0).sub(smoothstep(0.55, 1.0, nr)));
      const col0 = mix(vec3(0.86, 0.97, 1.0), vec3(0.45, 0.78, 1.0), smoothstep(0.0, 0.35, nr));
      const col = mix(col0, vec3(1.0, 0.56, 0.20), smoothstep(0.35, 0.92, nr));
      return vec4(col.mul(float(0.7).add(bands.mul(0.55))), clamp(env.mul(0.92), 0.0, 1.0));
    })();
    accBaseMat.colorNode = accOut.rgb;
    accBaseMat.opacityNode = accOut.a;
    const accDiskMat = attachUniforms(accBaseMat, { uTime: accTimeU, uInner: accInnerU, uOuter: accOuterU });
    const accDisk = new THREE.Mesh(new THREE.RingGeometry(0.28, 1.38, 96, 8), accDiskMat);
    accDisk.rotation.x = -Math.PI / 2;
    accDisk.renderOrder = 13;
    bhGroup.add(accDisk);

    // Relativistic black hole jets
    const bhJetTimeU = uniform(0);
    const bhJetBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const bhJetOut = Fn(() => {
      const vUv = uv();
      const axial = smoothstep(0.0, 0.1, vUv.y).mul(float(1.0).sub(smoothstep(0.2, 1.0, vUv.y)));
      const knot = float(0.72).add(sin(vUv.y.mul(26.0).sub(bhJetTimeU.mul(7.0))).mul(0.28));
      const col = mix(vec3(0.55, 0.88, 1.0), vec3(0.92, 0.98, 1.0), float(1.0).sub(vUv.y));
      return vec4(col, axial.mul(knot).mul(0.55));
    })();
    bhJetBaseMat.colorNode = bhJetOut.rgb;
    bhJetBaseMat.opacityNode = bhJetOut.a;
    const bhJetMat = attachUniforms(bhJetBaseMat, { uTime: bhJetTimeU });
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
    const streamTimeU = uniform(0);
    const streamBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const streamOut = Fn(() => {
      const vUv = uv();
      const taper = smoothstep(0.0, 0.12, vUv.x).mul(float(1.0).sub(smoothstep(0.86, 1.0, vUv.x)));
      const flow = float(0.65).add(sin(vUv.x.mul(24.0).sub(streamTimeU.mul(5.2))).mul(0.35));
      const col = mix(vec3(0.46, 0.80, 1.0), vec3(1.0, 0.82, 0.54), smoothstep(0.25, 0.95, vUv.x));
      return vec4(col, taper.mul(flow).mul(0.72));
    })();
    streamBaseMat.colorNode = streamOut.rgb;
    streamBaseMat.opacityNode = streamOut.a;
    const streamMat = attachUniforms(streamBaseMat, { uTime: streamTimeU });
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
