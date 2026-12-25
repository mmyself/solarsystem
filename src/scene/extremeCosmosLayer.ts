import * as THREE from 'three';
import { MeshBasicNodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  atan,
  clamp,
  cos,
  dot,
  exp,
  float,
  fract,
  fwidth,
  instancedBufferAttribute,
  length,
  max,
  min,
  mix,
  modelViewMatrix,
  normalView,
  normalize,
  positionLocal,
  positionView,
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
  type TslMaterialWithUniforms,
} from '../shaders/tslHelpers.ts';
import { type Vec3D, vec3d } from '../core/coordinates.ts';
import { raDecToSceneDir } from '../data/nebulaeData.ts';
import { shouldShowInterstellarLabel } from '../ui/labelContext.ts';
import { makeRandom } from './proceduralTextures.ts';

export type ExtremeCosmosId =
  | 'm87'
  | 'cartwheel'
  | 'hoags-object'
  | 'gw150914'
  | 'quasar-3c273'
  | 'bullet-cluster'
  | 'einstein-ring';

export interface ExtremeCosmosDefinition {
  id: ExtremeCosmosId;
  name: string;
  shortLabel: string;
  catalog: string;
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

interface RawExtremeInput {
  id: ExtremeCosmosId;
  name: string;
  shortLabel: string;
  catalog: string;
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

const RAW_EXTREME_COSMOS: RawExtremeInput[] = [
  {
    id: 'm87',
    name: 'M87* & Jet (Virgo A)',
    shortLabel: 'M87* & Jet',
    catalog: 'Messier 87',
    subtitle: 'Überschweres Schwarzes Loch (6,5 Mrd. M☉) & 5.000-Lj-Jet',
    raHours: 12.5137,
    decDeg: 12.3911,
    distLy: 53_500_000,
    con: 'Jungfrau (Virgo)',
    visualRadius: 120_000,
    color: '#ffaa55',
    approachElevDeg: 22,
    description:
      'Das erste jemals direkt fotografierte Schwarze Loch (Event Horizon Telescope 2019) im Zentrum der gigantischen elliptischen Galaxie Messier 87. Sein 6,5 Milliarden Sonnenmassen schweres Herz feuert einen über 5.000 Lichtjahre langen relativistischen Plasma-Jet ins All.',
    facts: {
      Masse: '~6,5 Milliarden Sonnenmassen',
      Jet: 'Relativistischer Synchrotron-Jet (~5.000 Lj)',
      'EHT-Ring': 'Asymmetrisch doppler-verstärkter Photonenring',
      Galaxie: 'Super-Elliptische Riesengalaxie (Virgo-Kern)',
    },
  },
  {
    id: 'cartwheel',
    name: 'Wagenrad-Galaxie',
    shortLabel: 'Wagenrad',
    catalog: 'ESO 350-40',
    subtitle: 'Kollisions-Ringgalaxie mit Speichen (~500 Mio. Lj)',
    raHours: 0.6283,
    decDeg: -33.7164,
    distLy: 500_000_000,
    con: 'Bildhauer',
    visualRadius: 900_000,
    color: '#6ec4ff',
    approachElevDeg: 32,
    description:
      'Eine kosmische Schockwelle nach einer galaktischen Frontalkollision: Als eine kleinere Begleitgalaxie mitten durch eine Spiralgalaxie schoss, breitete sich ein 150.000 Lichtjahre großer blauer Starburst-Ring aus — verbunden durch goldene Staubspeichen.',
    facts: {
      Durchmesser: '~150.000 Lichtjahre',
      Ursache: 'Durchschlag einer Kollisions-Begleitgalaxie',
      'Äußerer Ring': 'Explosive Welle neuer heißer O/B-Sterne',
      Beobachtung: 'JWST / Hubble Ringgalaxie-Klassiker',
    },
  },
  {
    id: 'hoags-object',
    name: 'Hoags Objekt',
    shortLabel: 'Hoags Objekt',
    catalog: 'PGC 54559',
    subtitle: 'Fast perfekte Ringgalaxie ohne Spiralarme (~613 Mio. Lj)',
    raHours: 15.2874,
    decDeg: 21.5855,
    distLy: 612_800_000,
    con: 'Schlange',
    visualRadius: 1_100_000,
    color: '#76baff',
    approachElevDeg: 30,
    description:
      'Eines der rätselhaftesten Bauwerke des Universums: Eine uralte, kugelige goldgelbe Zentralgalaxie schwebt völlig isoliert in einer fast kreisrunden Leere — umgeben von einem freistehenden saphirblauen Ring aus jungen, massereichen Sternen (~120.000 Lj Durchmesser).',
    facts: {
      Durchmesser: '~121.000 Lichtjahre',
      Kern: 'Alte gelb-goldene Sternkugel (~10 Mrd. Jahre)',
      Ring: 'Freistehender blauer Ring junger Sterne',
      Entdeckung: 'Arthur Hoag (1950)',
    },
  },
  {
    id: 'gw150914',
    name: 'GW150914 (Gravitationswellen)',
    shortLabel: 'GW150914',
    catalog: 'LIGO Event 2015',
    subtitle: 'Zwei verschmelzende Schwarze Löcher (~1,3 Mrd. Lj)',
    raHours: 6.5,
    decDeg: -70.0,
    distLy: 1_300_000_000,
    con: 'Schwertfisch',
    visualRadius: 2_200_000,
    color: '#62e8ff',
    approachElevDeg: 34,
    description:
      'Der erste direkte Nachweis von Gravitationswellen am 14. September 2015: Zwei Schwarze Löcher mit 36 und 29 Sonnenmassen umkreisten einander mit halber Lichtgeschwindigkeit, verschmolzen zu einem 62-M☉-Loch und wandelten 3 Sonnenmassen in pure Raumzeit-Kräuselungen um.',
    facts: {
      Komponenten: '36 M☉ + 29 M☉ → 62 M☉ Schwarzes Loch',
      Energie: '3 Sonnenmassen in 0,2 s als Raumzeit-Wellen',
      Spitzenleistung: '50× heller als alle Sterne des Universums',
      Nachweis: 'LIGO-Laserinterferometer (14.09.2015)',
    },
  },
  {
    id: 'quasar-3c273',
    name: 'Quasar 3C 273',
    shortLabel: 'Quasar 3C 273',
    catalog: '3C 273',
    subtitle: 'Ultraheller aktiver Galaxienkern · 4 Billionen L☉ (~2,4 Mrd. Lj)',
    raHours: 12.4852,
    decDeg: 2.0524,
    distLy: 2_443_000_000,
    con: 'Jungfrau',
    visualRadius: 3_800_000,
    color: '#c4f0ff',
    approachElevDeg: 20,
    description:
      'Der leuchtkräftigste Quasar am irdischen Himmel: Sein ~886 Millionen Sonnenmassen schweres Schwarzes Loch verschlingt ganze Sterne und strahlt 4 Billionen Mal heller als unsere Sonne — mit einem über 200.000 Lichtjahre langen relativistischen Plasma-Jet.',
    facts: {
      Leuchtkraft: 'ca. 4 Billionen Sonnen (M_V ≈ −26,7)',
      Zentralmasse: '~886 Millionen Sonnenmassen',
      Jet: '>200.000 Lichtjahre sichtbarer Jet',
      Historie: 'Maarten Schmidt 1963 · Erste erkannte Rotverschiebung',
    },
  },
  {
    id: 'bullet-cluster',
    name: 'Bullet Cluster (Dunkle Materie)',
    shortLabel: 'Bullet Cluster',
    catalog: '1E 0657-56',
    subtitle: 'Beweis für Dunkle Materie · Röntgen-Schockfront (~3,7 Mrd. Lj)',
    raHours: 6.9765,
    decDeg: -55.9489,
    distLy: 3_700_000_000,
    con: 'Kiel des Schiffs',
    visualRadius: 5_500_000,
    color: '#a382ff',
    approachElevDeg: 18,
    description:
      'Der berühmteste direkte Beweis für Dunkle Materie: Bei der Kollision zweier Galaxienhaufen prallte das heiße rosarote Röntgen-Gas im Zentrum in einer Überschall-Schockfront ab — während die unsichtbare Dunkle Materie (blau-violett) samt Galaxien reibungslos durchflog.',
    facts: {
      Phänomen: 'Trennung von Gas-Masse (pink) & Gravitation (blau)',
      Schockfront: 'Mach-3-Stoßwelle (Chandra X-ray)',
      Gravitationslinse: 'Schwerpunkt außerhalb des sichtbaren Gases',
      Entfernung: '~3,7 Milliarden Lichtjahre (z = 0,296)',
    },
  },
  {
    id: 'einstein-ring',
    name: 'Einstein-Ring (Hufeisen)',
    shortLabel: 'Einstein-Ring',
    catalog: 'LRG 3-757',
    subtitle: 'Gravitationslinse · „Kosmischer Hufeisenring“ (~3,6 Mrd. Lj)',
    raHours: 11.8091,
    decDeg: 19.2512,
    distLy: 3_600_000_000,
    con: 'Löwe',
    visualRadius: 5_400_000,
    color: '#7ac6ff',
    approachElevDeg: 8,
    description:
      'Einsteins Allgemeine Relativitätstheorie als kosmische Lupe: Eine massereiche goldene Vordergrund-Galaxie (LRG 3-757) krümmt die Raumzeit so stark, dass das Licht einer doppelt so weit entfernten blauen Hintergrundgalaxie zu einem fast geschlossenen blauen Lichtring verzerrt wird.',
    facts: {
      Vordergrundlinse: 'Massereiche Elliptische Galaxie (z = 0,44)',
      Hintergrundquelle: 'Sternbildende blaue Galaxie (z = 2,38)',
      Effekt: '~300°-Einstein-Bogen durch Raumzeitkrümmung',
      Beobachtung: 'Hubble Space Telescope / Euclid',
    },
  },
];

export const EXTREME_COSMOS_CATALOG: readonly ExtremeCosmosDefinition[] =
  RAW_EXTREME_COSMOS.map((item) => {
    const dir = raDecToSceneDir(item.raHours, item.decDeg);
    return {
      ...item,
      dir,
      posLy: [dir[0] * item.distLy, dir[1] * item.distLy, dir[2] * item.distLy],
    };
  });

export interface ExtremeCosmosHandle {
  def: ExtremeCosmosDefinition;
  posLy: Vec3D;
  anchorGroup: THREE.Group;
  detailGroup: THREE.Group;
  beaconSprite: THREE.Sprite;
  hitMesh: THREE.Mesh;
  vrLabel?: THREE.Sprite;
  pointMats: TslMaterialWithUniforms<THREE.Material>[];
  animatedMats: TslMaterialWithUniforms<THREE.Material>[];
  built: boolean;
  onUpdate?: (elapsedSec: number, cameraWorldPos: THREE.Vector3) => void;
}

function createSoftGlowTex(inner: string, mid: string): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0.0, inner);
  g.addColorStop(0.32, mid);
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
  sprite.scale.set((w / 44) * 0.45, 0.45, 1);
  sprite.renderOrder = 25;
  sprite.visible = false;
  return sprite;
}

function createScaledStarCloud(
  positions: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
  alphas: Float32Array,
  worldScale: number,
  pixelRatio: number,
  maxSizePx = 38.0
): { cloud: THREE.Sprite; material: TslMaterialWithUniforms<THREE.Material> } {
  const uWorldScale = uniform(worldScale);
  const uViewportHeight = uniform(900);
  const uPixelRatio = uniform(pixelRatio);
  const uMaxSize = uniform(maxSizePx);

  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3), 'vec3') as any;
  const aColor = instancedBufferAttribute(new THREE.InstancedBufferAttribute(colors, 3), 'vec3') as any;
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sizes, 1), 'float') as any;
  const aAlpha = instancedBufferAttribute(new THREE.InstancedBufferAttribute(alphas, 1), 'float') as any;

  const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
  const camDist = max(length(mvPos.xyz), float(1.0));
  const ptSize = clamp(aSize.mul(uWorldScale).mul(uViewportHeight).mul(0.45).mul(uPixelRatio).div(camDist), float(2.0), uMaxSize);

  const baseMat = new SpriteNodeMaterial({
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  baseMat.positionNode = aPos;
  // Divide by uWorldScale because SpriteNodeMaterial multiplies scaleNode by parent world scale (detailGroup.scale = def.visualRadius).
  baseMat.scaleNode = createPixelScaledSpriteScale(ptSize).div(max(uWorldScale, float(1e-6)));

  const outNode = Fn(() => {
    const d = uv().sub(vec2(0.5));
    const r2 = dot(d, d).mul(4.0);
    If(r2.greaterThan(1.0), () => {
      Discard();
    });
    const r = sqrt(r2);
    const core = exp(r2.mul(-6.5));
    const halo = exp(r2.mul(-2.1)).mul(0.45);
    const alpha = core.add(halo).mul(aAlpha).mul(float(1.0).sub(smoothstep(0.62, 1.0, r)));
    const col = mix(aColor, vec3(1.0), core.mul(0.62));
    return vec4(col as any, alpha as any);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  const material = attachUniforms(baseMat, {
    uWorldScale,
    uViewportHeight,
    uPixelRatio,
    uMaxSize,
  });
  return { cloud: createInstancedSpriteCloud(alphas.length, baseMat), material };
}

function createScaledGasCloud(
  positions: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
  alphas: Float32Array,
  worldScale: number,
  pixelRatio: number
): { cloud: THREE.Sprite; material: TslMaterialWithUniforms<THREE.Material> } {
  const uWorldScale = uniform(worldScale);
  const uViewportHeight = uniform(900);
  const uPixelRatio = uniform(pixelRatio);

  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3), 'vec3') as any;
  const aColor = instancedBufferAttribute(new THREE.InstancedBufferAttribute(colors, 3), 'vec3') as any;
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sizes, 1), 'float') as any;
  const aAlpha = instancedBufferAttribute(new THREE.InstancedBufferAttribute(alphas, 1), 'float') as any;

  const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
  const camDist = max(length(mvPos.xyz), float(1.0));
  const ptSize = clamp(aSize.mul(uWorldScale).mul(uViewportHeight).mul(0.52).mul(uPixelRatio).div(camDist), 3.0, 92.0);

  const baseMat = new SpriteNodeMaterial({
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  baseMat.positionNode = aPos;
  baseMat.scaleNode = createPixelScaledSpriteScale(ptSize).div(max(uWorldScale, float(1e-6)));

  const outNode = Fn(() => {
    const d = uv().sub(vec2(0.5));
    const r2 = dot(d, d).mul(4.0);
    If(r2.greaterThan(1.0), () => {
      Discard();
    });
    const r = sqrt(r2);
    const cloudAlpha = exp(r2.mul(-2.3)).mul(float(1.0).sub(smoothstep(0.5, 1.0, r)));
    return vec4(aColor, cloudAlpha.mul(aAlpha));
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  const material = attachUniforms(baseMat, {
    uWorldScale,
    uViewportHeight,
    uPixelRatio,
  });
  return { cloud: createInstancedSpriteCloud(alphas.length, baseMat), material };
}

export class ExtremeCosmosLayer {
  public readonly root = new THREE.Group();
  public readonly handles: ExtremeCosmosHandle[] = [];
  public readonly byId = new Map<ExtremeCosmosId, ExtremeCosmosHandle>();
  public readonly selectableMeshes: THREE.Mesh[] = [];

  private beaconTex: THREE.CanvasTexture | null = null;
  private vrLabelsVisible = false;
  private pixelRatio = 1;
  private tmpPos = new THREE.Vector3();

  constructor() {
    this.root.name = 'ExtremeCosmosLayer';

    for (const def of EXTREME_COSMOS_CATALOG) {
      const anchorGroup = new THREE.Group();
      anchorGroup.name = `ExtremeCosmos_${def.id}`;
      anchorGroup.position.set(def.posLy[0], def.posLy[1], def.posLy[2]);

      const detailGroup = new THREE.Group();
      detailGroup.scale.setScalar(def.visualRadius);
      detailGroup.visible = false;
      anchorGroup.add(detailGroup);

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(def.visualRadius * 0.45, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData.interstellarType = 'extremeCosmos';
      hitMesh.userData.extremeId = def.id;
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
      beaconSprite.scale.setScalar(def.visualRadius * 1.15);
      beaconSprite.renderOrder = 10;
      anchorGroup.add(beaconSprite);

      const handle: ExtremeCosmosHandle = {
        def,
        posLy: vec3d(def.posLy[0], def.posLy[1], def.posLy[2]),
        anchorGroup,
        detailGroup,
        beaconSprite,
        hitMesh,
        pointMats: [],
        animatedMats: [],
        built: false,
      };
      this.handles.push(handle);
      this.byId.set(def.id, handle);
      this.root.add(anchorGroup);
    }
  }

  private getPixelRatio(): number {
    if (this.vrLabelsVisible) return 1.0;
    if (typeof window !== 'undefined') {
      this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    }
    return this.pixelRatio;
  }

  private getBeaconTex(): THREE.CanvasTexture {
    if (!this.beaconTex) {
      this.beaconTex = createSoftGlowTex('rgba(255,255,255,1)', 'rgba(215,235,255,0.45)');
      for (const h of this.handles) {
        h.beaconSprite.material.map = this.beaconTex;
        h.beaconSprite.material.needsUpdate = true;
      }
    }
    return this.beaconTex;
  }

  public setXrMode(inXr: boolean): void {
    this.vrLabelsVisible = inXr;
    const pr = inXr ? 1.0 : this.getPixelRatio();
    for (const h of this.handles) {
      for (const m of h.pointMats) {
        m.uniforms.uPixelRatio.value = pr;
      }
      if (h.vrLabel) {
        h.vrLabel.visible = inXr;
      } else if (inXr && h.built) {
        const lbl = createVrLabel(h.def.shortLabel, h.def.color);
        lbl.position.set(0, 0.95, 0);
        lbl.visible = true;
        h.detailGroup.add(lbl);
        h.vrLabel = lbl;
      }
    }
  }

  public ensureBuilt(id: ExtremeCosmosId): void {
    const handle = this.byId.get(id);
    if (!handle || handle.built) return;
    handle.built = true;

    this.getBeaconTex();
    if (this.vrLabelsVisible && !handle.vrLabel) {
      const lbl = createVrLabel(handle.def.shortLabel, handle.def.color);
      lbl.position.set(0, 0.95, 0);
      lbl.visible = true;
      handle.detailGroup.add(lbl);
      handle.vrLabel = lbl;
    }

    if (id === 'm87') this.buildM87(handle);
    else if (id === 'cartwheel') this.buildCartwheel(handle);
    else if (id === 'hoags-object') this.buildHoagsObject(handle);
    else if (id === 'gw150914') this.buildGw150914(handle);
    else if (id === 'quasar-3c273') this.buildQuasar3c273(handle);
    else if (id === 'bullet-cluster') this.buildBulletCluster(handle);
    else if (id === 'einstein-ring') this.buildEinsteinRing(handle);
  }

  public update(
    elapsedSec: number,
    cameraWorldPos: THREE.Vector3,
    distSol: number,
    viewportHeight: number
  ): void {
    if (distSol < 2_000_000) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    this.getBeaconTex();

    for (const h of this.handles) {
      h.anchorGroup.getWorldPosition(this.tmpPos);
      const dist = cameraWorldPos.distanceTo(this.tmpPos);

      if (!h.built && dist < h.def.visualRadius * 24) {
        this.ensureBuilt(h.def.id);
      }

      const showDetail = h.built && dist < h.def.visualRadius * 36;
      h.detailGroup.visible = showDetail;
      h.beaconSprite.visible = !showDetail && dist < h.def.visualRadius * 180;
      if (h.vrLabel) {
        h.vrLabel.visible =
          this.vrLabelsVisible &&
          shouldShowInterstellarLabel({
            kind: 'extreme-cosmos',
            id: h.def.id,
            camDistSol: distSol,
            distObj: dist,
          });
      }

      if (showDetail) {
        for (const m of h.pointMats) {
          m.uniforms.uViewportHeight.value = viewportHeight;
        }
        for (const am of h.animatedMats) {
          am.uniforms.uTime.value = elapsedSec;
        }
        if (h.onUpdate) {
          h.onUpdate(elapsedSec, cameraWorldPos);
        }
      }
    }
  }

  private buildM87(handle: ExtremeCosmosHandle): void {
    const group = handle.detailGroup;
    const rnd = makeRandom(8701);

    // 2,200 golden-cream stars in giant elliptical galaxy halo
    const n = 2_200;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const alphas = new Float32Array(n);
    const c = new THREE.Color();

    for (let i = 0; i < n; i++) {
      const r = 0.08 + Math.pow(rnd(), 1.45) * 0.92;
      const cosT = rnd() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rnd() * Math.PI * 2;
      pos[i * 3] = r * sinT * Math.cos(phi) * 1.1;
      pos[i * 3 + 1] = r * cosT * 0.78;
      pos[i * 3 + 2] = r * sinT * Math.sin(phi) * 0.95;
      c.setHSL(0.09 + rnd() * 0.05, 0.55, 0.72 + rnd() * 0.24);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      sizes[i] = 0.025 + rnd() * 0.04;
      alphas[i] = (0.35 + rnd() * 0.45) * (1 - r * 0.55);
    }

    const { cloud: haloPts, material: starMat } = createScaledStarCloud(pos, col, sizes, alphas, handle.def.visualRadius, this.getPixelRatio(), 34.0);
    haloPts.renderOrder = 11;
    group.add(haloPts);
    handle.pointMats.push(starMat);

    const coreAmber = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTex('rgba(255,210,145,0.42)', 'rgba(255,155,70,0.12)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreAmber.scale.setScalar(1.35);
    coreAmber.renderOrder = 10;
    group.add(coreAmber);

    // M87* Black Hole + Doppler-beamed orange EHT ring
    const bhTilt = new THREE.Group();
    bhTilt.rotation.set(0.35, 0.2, -0.25);
    group.add(bhTilt);

    const shadow = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 28, 20),
      new THREE.MeshBasicMaterial({ color: '#000000' })
    );
    shadow.renderOrder = 14;
    bhTilt.add(shadow);

    const ehtTimeU = uniform(0);
    const ehtBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const ehtOut = Fn(() => {
      const xy = positionLocal.xy;
      const r = length(xy);
      const nr = clamp(r.sub(0.09).div(0.16), 0.0, 1.0);
      const ang = atan(xy.y, xy.x);
      const doppler = float(0.42).add(float(0.5).sub(sin(ang.add(0.6)).mul(0.5)).mul(0.58));
      const swirl = float(0.85).add(sin(ang.mul(4.0).sub(ehtTimeU.mul(2.2)).add(nr.mul(9.0))).mul(0.15));
      const ring = smoothstep(0.0, 0.18, nr).mul(float(1.0).sub(smoothstep(0.45, 1.0, nr)));
      const col = mix(vec3(1.0, 0.86, 0.52), vec3(0.95, 0.36, 0.08), smoothstep(0.1, 0.85, nr));
      return vec4(col.mul(doppler).mul(1.45), clamp(ring.mul(swirl).mul(0.95), 0.0, 1.0));
    })();
    ehtBaseMat.colorNode = ehtOut.rgb;
    ehtBaseMat.opacityNode = ehtOut.a;
    const ehtMat = attachUniforms(ehtBaseMat, { uTime: ehtTimeU });
    handle.animatedMats.push(ehtMat);
    const ehtDisk = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.25, 96, 4), ehtMat);
    ehtDisk.rotation.x = -Math.PI / 2;
    ehtDisk.renderOrder = 13;
    bhTilt.add(ehtDisk);

    // One-sided 5,000-Ly relativistic blue synchrotron jet + plasma shock knots
    const m87JetTimeU = uniform(0);
    const m87JetBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const m87JetOut = Fn(() => {
      const vUv = uv();
      const axial = smoothstep(0.0, 0.06, vUv.y).mul(float(1.0).sub(smoothstep(0.28, 1.0, vUv.y)));
      const pulse = float(0.72).add(sin(vUv.y.mul(24.0).sub(m87JetTimeU.mul(4.8))).mul(0.28));
      const k1 = vUv.y.sub(0.18).div(0.04);
      const k2 = vUv.y.sub(0.38).div(0.05);
      const k3 = vUv.y.sub(0.62).div(0.06);
      const knots = exp(k1.mul(k1).negate()).mul(0.65)
        .add(exp(k2.mul(k2).negate()).mul(0.48))
        .add(exp(k3.mul(k3).negate()).mul(0.36));
      const col = mix(vec3(0.42, 0.80, 1.0), vec3(0.88, 0.96, 1.0), clamp(knots, 0.0, 1.0));
      return vec4(col, clamp(axial.mul(0.55).add(knots.mul(0.45)).mul(pulse), 0.0, 0.92));
    })();
    m87JetBaseMat.colorNode = m87JetOut.rgb;
    m87JetBaseMat.opacityNode = m87JetOut.a;
    const jetMat = attachUniforms(m87JetBaseMat, { uTime: m87JetTimeU });
    handle.animatedMats.push(jetMat);
    const jetCone = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.014, 1.65, 24, 1, true), jetMat);
    jetCone.rotation.z = -1.05;
    jetCone.position.set(0.76, 0.44, 0.12);
    jetCone.renderOrder = 15;
    bhTilt.add(jetCone);
  }

  private buildCartwheel(handle: ExtremeCosmosHandle): void {
    const group = handle.detailGroup;
    const tilt = new THREE.Group();
    tilt.rotation.set(0.32, 0.18, -0.22);
    group.add(tilt);

    const rnd = makeRandom(3504);
    const total = 3_600;
    const pos = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const c = new THREE.Color();

    for (let i = 0; i < total; i++) {
      let r = 0;
      let theta = rnd() * Math.PI * 2;
      let y = (rnd() - 0.5) * 0.04;
      if (i < 2_200) {
        // Outer starburst ring (r = 0.72..0.98)
        r = 0.74 + Math.pow(rnd(), 0.9) * 0.24;
        const isKnot = rnd() < 0.16;
        c.set(isKnot ? '#ff4f90' : '#66beff').lerp(new THREE.Color('#eef7ff'), rnd() * 0.4);
        sizes[i] = isKnot ? 0.046 : 0.024 + rnd() * 0.03;
      } else if (i < 2_900) {
        // Golden inner core + inner ring (r = 0..0.30)
        r = rnd() < 0.55 ? rnd() * 0.13 : 0.18 + rnd() * 0.11;
        y *= 1.4;
        c.set('#ffd27a').lerp(new THREE.Color('#ff9a48'), rnd() * 0.45);
        sizes[i] = 0.026 + rnd() * 0.032;
      } else {
        // 8 curved spokes linking inner ring to outer rim
        const spoke = i % 8;
        const frac = rnd();
        r = 0.25 + frac * 0.52;
        theta = (spoke / 8) * Math.PI * 2 + frac * 0.85 + (rnd() - 0.5) * 0.12;
        c.set('#e8aa62').lerp(new THREE.Color('#9bc8ff'), frac * 0.65);
        sizes[i] = 0.022 + rnd() * 0.026;
      }
      pos[i * 3] = Math.cos(theta) * r;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = Math.sin(theta) * r;
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      alphas[i] = 0.58 + rnd() * 0.38;
    }

    const { cloud: pts, material: starMat } = createScaledStarCloud(pos, col, sizes, alphas, handle.def.visualRadius, this.getPixelRatio(), 34.0);
    pts.renderOrder = 12;
    tilt.add(pts);
    handle.pointMats.push(starMat);

    // Subtle translucent ring glow + companion "bullet" galaxy offset
    const ringMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const cwRingOut = Fn(() => {
      const r = length(positionLocal.xy);
      const nr = clamp(r.sub(0.68).div(0.34), 0.0, 1.0);
      const glow = sin(nr.mul(3.14159265));
      return vec4(0.32, 0.68, 1.0, glow.mul(0.22));
    })();
    ringMat.colorNode = cwRingOut.rgb;
    ringMat.opacityNode = cwRingOut.a;
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.68, 1.02, 96, 2), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.renderOrder = 11;
    tilt.add(ringMesh);

    const compSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTex('rgba(205,232,255,0.9)', 'rgba(110,175,255,0.28)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    compSprite.position.set(1.38, 0.24, -0.35);
    compSprite.scale.set(0.42, 0.26, 1);
    compSprite.renderOrder = 12;
    tilt.add(compSprite);
  }

  private buildHoagsObject(handle: ExtremeCosmosHandle): void {
    const group = handle.detailGroup;
    const tilt = new THREE.Group();
    tilt.rotation.set(0.34, 0.1, 0.16);
    group.add(tilt);

    const rnd = makeRandom(54559);
    const total = 3_600;
    const pos = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const c = new THREE.Color();

    for (let i = 0; i < total; i++) {
      if (i < 1_400) {
        // Golden spherical core (r = 0..0.24)
        const r = Math.pow(rnd(), 1.5) * 0.24;
        const cosT = rnd() * 2 - 1;
        const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
        const phi = rnd() * Math.PI * 2;
        pos[i * 3] = r * sinT * Math.cos(phi);
        pos[i * 3 + 1] = r * cosT;
        pos[i * 3 + 2] = r * sinT * Math.sin(phi);
        c.set('#ffcf75').lerp(new THREE.Color('#fff0c8'), rnd() * 0.5);
        sizes[i] = 0.025 + rnd() * 0.032;
        alphas[i] = 0.62 + rnd() * 0.34;
      } else {
        // Detached clean sapphire-blue ring (r = 0.66..0.94)
        const r = 0.66 + (0.5 + 0.5 * (rnd() - rnd())) * 0.28;
        const theta = rnd() * Math.PI * 2;
        pos[i * 3] = Math.cos(theta) * r;
        pos[i * 3 + 1] = (rnd() - 0.5) * 0.04;
        pos[i * 3 + 2] = Math.sin(theta) * r;
        c.set('#6cbcff').lerp(new THREE.Color('#eef7ff'), rnd() * 0.55);
        sizes[i] = 0.022 + rnd() * 0.032;
        alphas[i] = 0.55 + rnd() * 0.42;
      }
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }

    const { cloud: pts, material: starMat } = createScaledStarCloud(pos, col, sizes, alphas, handle.def.visualRadius, this.getPixelRatio(), 34.0);
    pts.renderOrder = 12;
    tilt.add(pts);
    handle.pointMats.push(starMat);

    const coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTex('rgba(255,228,155,0.85)', 'rgba(255,180,85,0.22)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreGlow.scale.setScalar(0.46);
    coreGlow.renderOrder = 11;
    tilt.add(coreGlow);
  }

  private buildGw150914(handle: ExtremeCosmosHandle): void {
    const group = handle.detailGroup;
    const tilt = new THREE.Group();
    tilt.rotation.set(0.18, 0, -0.14);
    group.add(tilt);

    // 3D Spacetime Metric Grid curved dynamically by outgoing spiral quadrupole gravitational waves
    const waveTimeU = uniform(0);
    const waveBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const baseXY = positionLocal.xy;
    const baseR = length(baseXY);
    const baseTheta = atan(baseXY.y, baseXY.x);
    const waveH = cos(baseTheta.mul(2.0).sub(baseR.mul(14.0)).add(waveTimeU.mul(4.8))).mul(float(0.14).div(float(0.35).add(baseR.mul(baseR).mul(1.4))));
    const well = exp(baseR.mul(baseR).div(0.14).negate()).mul(-0.22);
    waveBaseMat.positionNode = positionLocal.add(vec3(0.0, 0.0, waveH.add(well)));

    const waveOut = Fn(() => {
      const r = length(baseXY);
      const g = abs(fract(baseXY.mul(14.0).sub(0.5)).sub(0.5)).div(max(fwidth(baseXY.mul(14.0)), vec2(1e-5)));
      const line = float(1.0).sub(min(min(g.x, g.y), float(1.0)));
      const fade = float(1.0).sub(smoothstep(0.9, 1.38, r));
      const crest = clamp(waveH.mul(4.2).add(0.5), 0.0, 1.0);
      const col = mix(vec3(0.24, 0.42, 0.96), vec3(0.45, 0.96, 1.0), crest);
      const alpha = clamp(line.mul(0.72).add(max(waveH, float(0.0)).mul(1.8)), 0.0, 0.95).mul(fade);
      return vec4(col, alpha);
    })();
    waveBaseMat.colorNode = waveOut.rgb;
    waveBaseMat.opacityNode = waveOut.a;
    const waveMat = attachUniforms(waveBaseMat, { uTime: waveTimeU });
    handle.animatedMats.push(waveMat);
    const waveGrid = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 2.75, 96, 96), waveMat);
    waveGrid.rotation.x = -Math.PI / 2;
    waveGrid.renderOrder = 11;
    tilt.add(waveGrid);

    // Binary orbiting Black Hole pair (36 M_sun + 29 M_sun)
    const orbitPivot = new THREE.Group();
    tilt.add(orbitPivot);

    const makeBh = (xPos: number, radius: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(xPos, 0.02, 0);
      const bh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 24, 18),
        new THREE.MeshBasicMaterial({ color: '#000000' })
      );
      bh.renderOrder = 14;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 1.15, radius * 0.1, 10, 48),
        new THREE.MeshBasicMaterial({ color: '#8ef0ff' })
      );
      ring.rotation.x = Math.PI / 2;
      ring.renderOrder = 15;
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: createSoftGlowTex('rgba(165,245,255,0.65)', 'rgba(70,185,255,0.18)'),
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.setScalar(radius * 4.2);
      glow.renderOrder = 13;
      g.add(bh, ring, glow);
      return g;
    };

    orbitPivot.add(makeBh(-0.22, 0.11));
    orbitPivot.add(makeBh(0.24, 0.095));

    handle.onUpdate = (t: number) => {
      orbitPivot.rotation.y = t * 2.4;
    };
  }

  private buildQuasar3c273(handle: ExtremeCosmosHandle): void {
    const group = handle.detailGroup;
    const rnd = makeRandom(3273);

    // Subtle host galaxy stars (900)
    const n = 900;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const alphas = new Float32Array(n);
    const c = new THREE.Color();

    for (let i = 0; i < n; i++) {
      const r = 0.14 + Math.pow(rnd(), 1.3) * 0.65;
      const cosT = rnd() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rnd() * Math.PI * 2;
      pos[i * 3] = r * sinT * Math.cos(phi);
      pos[i * 3 + 1] = r * cosT * 0.72;
      pos[i * 3 + 2] = r * sinT * Math.sin(phi);
      c.set('#ffd9a3').lerp(new THREE.Color('#c8dfff'), rnd() * 0.35);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      sizes[i] = 0.02 + rnd() * 0.028;
      alphas[i] = 0.28 + rnd() * 0.32;
    }

    const { cloud: hPts, material: hMat } = createScaledStarCloud(pos, col, sizes, alphas, handle.def.visualRadius, this.getPixelRatio(), 28.0);
    hPts.renderOrder = 10;
    group.add(hPts);
    handle.pointMats.push(hMat);

    // Blinding Quasar core + incandescent accretion disk + diffraction flare spikes
    const qShadow = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 20, 16),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    qShadow.renderOrder = 15;
    group.add(qShadow);

    const qFlare = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTex('rgba(255,255,255,1)', 'rgba(130,220,255,0.5)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    qFlare.scale.setScalar(0.95);
    qFlare.renderOrder = 14;
    group.add(qFlare);

    const spikeMat = new THREE.MeshBasicMaterial({
      color: '#d8f4ff',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const spikeGeo = new THREE.PlaneGeometry(1.5, 0.025);
    const sp1 = new THREE.Mesh(spikeGeo, spikeMat);
    const sp2 = new THREE.Mesh(spikeGeo, spikeMat);
    sp2.rotation.z = Math.PI / 2;
    sp1.renderOrder = sp2.renderOrder = 15;
    group.add(sp1, sp2);

    // Hot swirling accretion disk
    const accTimeU = uniform(0);
    const accBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const accOut = Fn(() => {
      const xy = positionLocal.xy;
      const r = length(xy);
      const nr = clamp(r.sub(0.08).div(0.34), 0.0, 1.0);
      const ang = atan(xy.y, xy.x).sub(accTimeU.mul(float(2.6).div(float(0.2).add(nr))));
      const bands = float(0.72).add(sin(ang.mul(3.0).add(nr.mul(16.0))).mul(0.28));
      const env = smoothstep(0.0, 0.1, nr).mul(float(1.0).sub(smoothstep(0.5, 1.0, nr)));
      const col = mix(vec3(0.88, 0.98, 1.0), vec3(0.45, 0.78, 1.0), smoothstep(0.0, 0.7, nr));
      return vec4(col, clamp(env.mul(bands).mul(0.92), 0.0, 1.0));
    })();
    accBaseMat.colorNode = accOut.rgb;
    accBaseMat.opacityNode = accOut.a;
    const accMat = attachUniforms(accBaseMat, { uTime: accTimeU });
    handle.animatedMats.push(accMat);
    const accDisk = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.42, 72, 4), accMat);
    accDisk.rotation.set(-Math.PI / 2 + 0.35, 0.15, 0);
    accDisk.renderOrder = 13;
    group.add(accDisk);

    // Colossal one-sided 200,000-Ly relativistic plasma jet
    const qJetTimeU = uniform(0);
    const qJetBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const qJetOut = Fn(() => {
      const vUv = uv();
      const axial = smoothstep(0.0, 0.05, vUv.y).mul(float(1.0).sub(smoothstep(0.25, 1.0, vUv.y)));
      const k1 = vUv.y.sub(0.26).div(0.04);
      const k2 = vUv.y.sub(0.52).div(0.05);
      const k3 = vUv.y.sub(0.74).div(0.05);
      const knot = exp(k1.mul(k1).negate()).mul(0.55)
        .add(exp(k2.mul(k2).negate()).mul(0.45))
        .add(exp(k3.mul(k3).negate()).mul(0.35));
      const flow = float(0.76).add(sin(vUv.y.mul(28.0).sub(qJetTimeU.mul(5.2))).mul(0.24));
      const col = mix(vec3(0.55, 0.88, 1.0), vec3(0.95, 0.98, 1.0), clamp(knot, 0.0, 1.0));
      return vec4(col, clamp(axial.mul(0.58).add(knot.mul(0.42)).mul(flow), 0.0, 0.95));
    })();
    qJetBaseMat.colorNode = qJetOut.rgb;
    qJetBaseMat.opacityNode = qJetOut.a;
    const jetMat = attachUniforms(qJetBaseMat, { uTime: qJetTimeU });
    handle.animatedMats.push(jetMat);
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.014, 1.85, 22, 1, true), jetMat);
    jet.rotation.z = -1.12;
    jet.position.set(0.84, 0.4, 0.14);
    jet.renderOrder = 15;
    group.add(jet);
  }

  private buildBulletCluster(handle: ExtremeCosmosHandle): void {
    const group = handle.detailGroup;
    const rnd = makeRandom(1657);

    // 2 outer Dark Matter + galaxy lobes at x = -0.68 and x = +0.66
    const dmMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const dmOut = Fn(() => {
      const rim = float(1.0).sub(clamp(abs(dot(normalize(normalView), normalize(positionView.negate()))), 0.0, 1.0));
      const alpha = mix(float(0.08), float(0.32), pow(max(rim, float(0.0001)), 1.4));
      return vec4(0.32, 0.55, 1.0, alpha);
    })();
    dmMat.colorNode = dmOut.rgb;
    dmMat.opacityNode = dmOut.a;
    const dmGeo = new THREE.SphereGeometry(0.46, 28, 22);
    const dmLeft = new THREE.Mesh(dmGeo, dmMat);
    dmLeft.position.set(-0.68, 0.04, 0);
    dmLeft.scale.set(1.06, 0.88, 0.88);
    const dmRight = new THREE.Mesh(dmGeo, dmMat);
    dmRight.position.set(0.66, -0.03, 0);
    dmRight.scale.set(1.02, 0.84, 0.84);
    dmLeft.renderOrder = dmRight.renderOrder = 12;
    group.add(dmLeft, dmRight);

    // 1,400 cluster member galaxies concentrated inside both outer Dark Matter halos
    const nGal = 1_400;
    const sPos = new Float32Array(nGal * 3);
    const sCol = new Float32Array(nGal * 3);
    const sSize = new Float32Array(nGal);
    const sAlpha = new Float32Array(nGal);
    const c = new THREE.Color();

    for (let i = 0; i < nGal; i++) {
      const cx = i < 800 ? -0.68 : 0.66;
      const r = Math.pow(rnd(), 1.35) * 0.44;
      const cosT = rnd() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rnd() * Math.PI * 2;
      sPos[i * 3] = cx + r * sinT * Math.cos(phi);
      sPos[i * 3 + 1] = r * cosT * 0.85;
      sPos[i * 3 + 2] = r * sinT * Math.sin(phi);
      c.set(rnd() < 0.72 ? '#ffe4ad' : '#9cc8ff');
      sCol[i * 3] = c.r;
      sCol[i * 3 + 1] = c.g;
      sCol[i * 3 + 2] = c.b;
      sSize[i] = 0.025 + rnd() * 0.035;
      sAlpha[i] = 0.62 + rnd() * 0.35;
    }

    const { cloud: galPts, material: galMat } = createScaledStarCloud(sPos, sCol, sSize, sAlpha, handle.def.visualRadius, this.getPixelRatio(), 30.0);
    galPts.renderOrder = 14;
    group.add(galPts);
    handle.pointMats.push(galMat);

    // Central Chandra X-ray colliding superheated crimson/magenta gas + Mach-3 Bullet bow shock!
    const gCount = 1_600;
    const gPos = new Float32Array(gCount * 3);
    const gCol = new Float32Array(gCount * 3);
    const gSize = new Float32Array(gCount);
    const gAlpha = new Float32Array(gCount);
    const gc = new THREE.Color();

    for (let i = 0; i < gCount; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      if (i < 750) {
        // Bullet shock cone nose pointing right (+X) lagging behind right Dark Matter lobe
        const t = Math.pow(rnd(), 0.75);
        const coneR = t * 0.34;
        const ang = rnd() * Math.PI * 2;
        x = 0.32 - t * 0.36;
        y = Math.sin(ang) * coneR * 0.88;
        z = Math.cos(ang) * coneR * 0.88;
        gc.set('#ff3678').lerp(new THREE.Color('#ff8aa6'), 1 - t);
      } else {
        // Left-side trailing X-ray plasma cloud
        const r = Math.pow(rnd(), 0.9) * 0.38;
        const cosT = rnd() * 2 - 1;
        const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
        const phi = rnd() * Math.PI * 2;
        x = -0.24 + r * sinT * Math.cos(phi) * 0.9;
        y = r * cosT * 0.85;
        z = r * sinT * Math.sin(phi) * 0.85;
        gc.set('#e62e6b').lerp(new THREE.Color('#b038ff'), rnd() * 0.35);
      }
      gPos[i * 3] = x;
      gPos[i * 3 + 1] = y;
      gPos[i * 3 + 2] = z;
      gCol[i * 3] = gc.r;
      gCol[i * 3 + 1] = gc.g;
      gCol[i * 3 + 2] = gc.b;
      gSize[i] = 0.1 + rnd() * 0.16;
      gAlpha[i] = 0.065 + rnd() * 0.055;
    }

    const { cloud: gasPts, material: gasMat } = createScaledGasCloud(gPos, gCol, gSize, gAlpha, handle.def.visualRadius, this.getPixelRatio());
    gasPts.renderOrder = 13;
    group.add(gasPts);
    handle.pointMats.push(gasMat);
  }

  private buildEinsteinRing(handle: ExtremeCosmosHandle): void {
    const group = handle.detailGroup;

    // Central golden foreground elliptical galaxy LRG 3-757
    const rnd = makeRandom(3757);
    const n = 900;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const alphas = new Float32Array(n);
    const c = new THREE.Color();

    for (let i = 0; i < n; i++) {
      const r = Math.pow(rnd(), 1.5) * 0.24;
      const cosT = rnd() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rnd() * Math.PI * 2;
      pos[i * 3] = r * sinT * Math.cos(phi);
      pos[i * 3 + 1] = r * cosT * 0.88;
      pos[i * 3 + 2] = r * sinT * Math.sin(phi);
      c.set('#ffcf78').lerp(new THREE.Color('#fff2cf'), rnd() * 0.5);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      sizes[i] = 0.022 + rnd() * 0.032;
      alphas[i] = 0.65 + rnd() * 0.34;
    }

    const { cloud: corePts, material: coreMat } = createScaledStarCloud(pos, col, sizes, alphas, handle.def.visualRadius, this.getPixelRatio(), 34.0);
    corePts.renderOrder = 14;
    group.add(corePts);
    handle.pointMats.push(coreMat);

    const lensGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTex('rgba(255,228,155,0.9)', 'rgba(255,175,85,0.28)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    lensGlow.scale.setScalar(0.55);
    lensGlow.renderOrder = 13;
    group.add(lensGlow);

    // View-dependent Gravitational Lensing Shader rendering Cosmic Horseshoe Einstein Ring
    const ringTimeU = uniform(0);
    const ringAzU = uniform(0);
    const ringBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const erOut = Fn(() => {
      const xy = positionLocal.xy;
      const r = length(xy);
      const ang = atan(xy.y, xy.x);
      const dAng = ang.sub(ringAzU);
      const gapAngle = sin(dAng);
      const horseshoeMask = smoothstep(-0.88, -0.52, gapAngle.mul(-0.4).add(cos(dAng).mul(0.85)));
      const ringDist = r.sub(0.60).div(0.068);
      const mainArc = exp(ringDist.mul(ringDist).negate()).mul(float(0.18).add(horseshoeMask.mul(0.82)));
      const fil = float(0.72).add(sin(ang.mul(5.0).add(ringTimeU.mul(0.4))).mul(cos(r.mul(38.0))).mul(0.28));
      const ka = dAng.mul(1.4);
      const knots = exp(ka.mul(ka).negate()).mul(0.45);
      const innerD = r.sub(0.37).div(0.028);
      const counterArc = exp(innerD.mul(innerD).negate()).mul(0.32).mul(smoothstep(0.1, 0.85, cos(dAng).negate()));
      const intensity = mainArc.mul(fil).add(counterArc).add(mainArc.mul(knots).mul(0.3));
      const col = mix(vec3(0.32, 0.68, 1.0), vec3(0.84, 0.96, 1.0), clamp(intensity.mul(0.8), 0.0, 1.0));
      return vec4(col, clamp(intensity.mul(0.95), 0.0, 0.98));
    })();
    ringBaseMat.colorNode = erOut.rgb;
    ringBaseMat.opacityNode = erOut.a;
    const ringMat = attachUniforms(ringBaseMat, {
      uTime: ringTimeU,
      uViewAzimuth: ringAzU,
    });
    handle.animatedMats.push(ringMat);
    const lensQuad = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 2.05), ringMat);
    lensQuad.renderOrder = 15;
    group.add(lensQuad);

    const viewVec = new THREE.Vector3();
    handle.onUpdate = (_t: number, cameraWorldPos: THREE.Vector3) => {
      handle.anchorGroup.getWorldPosition(this.tmpPos);
      viewVec.subVectors(cameraWorldPos, this.tmpPos);
      if (viewVec.lengthSq() > 1e-6) {
        lensQuad.lookAt(cameraWorldPos);
        ringMat.uniforms.uViewAzimuth.value = Math.atan2(viewVec.x, viewVec.z);
      }
    };
  }
}
