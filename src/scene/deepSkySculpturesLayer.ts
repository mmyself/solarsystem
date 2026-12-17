import * as THREE from 'three';
import { type Vec3D, vec3d } from '../core/coordinates.ts';
import { raDecToSceneDir } from '../data/nebulaeData.ts';
import { getMagellanicCloudScenePos } from './milkyWay3D.ts';
import { shouldShowInterstellarLabel } from '../ui/labelContext.ts';
import { makeRandom } from './proceduralTextures.ts';

export type DeepSkySculptureId =
  | 'omega-centauri'
  | 'm13'
  | 'butterfly-nebula'
  | 'tarantula-nebula';

export interface DeepSkySculptureDefinition {
  id: DeepSkySculptureId;
  name: string;
  shortLabel: string;
  catalog: string;
  subtitle: string;
  kind: 'globular' | 'bipolar' | 'starburst';
  raHours: number;
  decDeg: number;
  distLy: number;
  con: string;
  visualRadius: number;
  color: string;
  approachElevDeg: number;
  description: string;
  facts: Record<string, string>;
  posLy: [number, number, number];
}

interface RawSculptureInput {
  id: DeepSkySculptureId;
  name: string;
  shortLabel: string;
  catalog: string;
  subtitle: string;
  kind: 'globular' | 'bipolar' | 'starburst';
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

const RAW_DEEP_SKY_SCULPTURES: RawSculptureInput[] = [
  {
    id: 'omega-centauri',
    name: 'Omega Centauri (NGC 5139)',
    shortLabel: 'Omega Centauri',
    catalog: 'NGC 5139',
    subtitle: 'Größter Kugelsternhaufen · ~10 Millionen Sterne (~17.090 Lj)',
    kind: 'globular',
    raHours: 13.4464,
    decDeg: -47.4795,
    distLy: 17_090,
    con: 'Zentaur',
    visualRadius: 95,
    color: '#ffd89e',
    approachElevDeg: 18,
    description:
      'Der massereichste Kugelsternhaufen der Milchstraße (~4 Mio. Sonnenmassen): Millionen uralte Rote Riesen und seltene heiße Blaue Nachzügler drängen sich auf ~150 Lichtjahren. Vermutlich der nackte Kern einer einst von unserer Galaxie verschluckten Zwerggalaxie.',
    facts: {
      Sterne: 'ca. 10 Millionen (~4 Mio. M☉)',
      Durchmesser: '~150 Lichtjahre',
      Alter: '~11,5 Milliarden Jahre',
      Besonderheit: 'Verdacht auf zentrales mittelschweres Schwarzes Loch',
    },
  },
  {
    id: 'm13',
    name: 'Herkuleshaufen (M13)',
    shortLabel: 'M13 Herkules',
    catalog: 'Messier 13',
    subtitle: 'Kugelsternhaufen · Nordhimmel-Juwel (~22.200 Lj)',
    kind: 'globular',
    raHours: 16.6949,
    decDeg: 36.4613,
    distLy: 22_200,
    con: 'Herkules',
    visualRadius: 78,
    color: '#a8d4ff',
    approachElevDeg: 20,
    description:
      'Über 500.000 Sterne bilden im Sternbild Herkules eine fast perfekte kosmische Lichtkugel von ~145 Lichtjahren Durchmesser. Im Zentrum liegen die Sterne rund 500-mal dichter beieinander als in der Sonnenumgebung — bekannt auch als Ziel der Arecibo-Botschaft 1974.',
    facts: {
      Sterne: 'ca. 500.000 Sterne',
      Durchmesser: '~145 Lichtjahre',
      Sterndichte: '500× höher als bei der Sonne',
      Kultur: 'Ziel der Arecibo-Botschaft (1974)',
    },
  },
  {
    id: 'butterfly-nebula',
    name: 'Schmetterlingsnebel (NGC 6302)',
    shortLabel: 'Schmetterling',
    catalog: 'NGC 6302',
    subtitle: 'Bipolarer Planetarischer Nebel · Staubtorus & Flügel (~3.400 Lj)',
    kind: 'bipolar',
    raHours: 17.2289,
    decDeg: -37.1031,
    distLy: 3_400,
    con: 'Skorpion',
    visualRadius: 22,
    color: '#ff6ba8',
    approachElevDeg: 16,
    description:
      'Eine dramatische 3D-Gas-Skulptur: Ein dunkler, eingeschnürter Äquator-Staubtorus umhüllt einen extrem heißen Weißen Zwerg (~250.000 K) und zwingt glühende Ionisationswinde von über 950.000 km/h in zwei gewaltige schmetterlingsartige Flügellappen.',
    facts: {
      Zentralstern: 'Weißer Zwerg (~250.000 K, einer der heißesten)',
      Struktur: 'Dunkler Staubtorus + bipolare Ausströmungen',
      Ausströmung: '>950.000 km/h Gasgeschwindigkeit',
      Spannweite: '~3 Lichtjahre',
    },
  },
  {
    id: 'tarantula-nebula',
    name: 'Tarantelnebel (30 Doradus)',
    shortLabel: 'Tarantelnebel',
    catalog: 'NGC 2070',
    subtitle: 'Größte Starburst-Region der Lokalen Gruppe · LMC (~160.000 Lj)',
    kind: 'starburst',
    raHours: 5.644,
    decDeg: -69.101,
    distLy: 160_000,
    con: 'Schwertfisch (LMC)',
    visualRadius: 520,
    color: '#ff749b',
    approachElevDeg: 22,
    description:
      'In der Großen Magellanschen Wolke lodert die gewaltigste Sternenwiege unserer galaktischen Nachbarschaft (~1.000 Lj Spannweite). Im Zentrum blitzt der Superhaufen R136 mit den massereichsten bekannten Sternen (>200 M☉) und formt leuchtende Spinnenbein-Filamente.',
    facts: {
      Spannweite: '~1.000 Lichtjahre (Riesen-H-II-Region)',
      Kern: 'Super-Sternhaufen R136 (R136a1 >200 M☉)',
      Heimat: 'Große Magellansche Wolke (LMC)',
      Leuchtkraft: 'Wäre wie Orion nahe uns: würfe er Schatten',
    },
  },
];

function computeSculpturePosLy(raw: RawSculptureInput): [number, number, number] {
  if (raw.id === 'tarantula-nebula') {
    const lmcQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.62, -0.45, 0.38));
    const tarPos = new THREE.Vector3(3_600, 0, 1_100)
      .applyQuaternion(lmcQuat)
      .add(getMagellanicCloudScenePos('lmc'));
    return [tarPos.x, tarPos.y, tarPos.z];
  }
  const dir = raDecToSceneDir(raw.raHours, raw.decDeg);
  return [dir[0] * raw.distLy, dir[1] * raw.distLy, dir[2] * raw.distLy];
}

export const DEEP_SKY_SCULPTURES_CATALOG: readonly DeepSkySculptureDefinition[] =
  RAW_DEEP_SKY_SCULPTURES.map((s) => ({
    ...s,
    posLy: computeSculpturePosLy(s),
  }));

export interface DeepSkySculptureHandle {
  def: DeepSkySculptureDefinition;
  posLy: Vec3D;
  anchorGroup: THREE.Group;
  detailGroup: THREE.Group;
  beaconSprite: THREE.Sprite;
  hitMesh: THREE.Mesh;
  vrLabel?: THREE.Sprite;
  pointMats: THREE.ShaderMaterial[];
  animatedMats: THREE.ShaderMaterial[];
  built: boolean;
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
  sprite.scale.set((w / 44) * 14, 14, 1);
  sprite.renderOrder = 25;
  sprite.visible = false;
  return sprite;
}

function createClusterStarsShader(pixelRatio: number, sizeScale = 1.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uViewportHeight: { value: 900 },
      uPixelRatio: { value: pixelRatio },
      uSizeScale: { value: sizeScale },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uViewportHeight;
      uniform float uPixelRatio;
      uniform float uSizeScale;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float camDist = max(length(mvPos.xyz), 1.0);
        gl_PointSize = clamp((aSize * uSizeScale * uViewportHeight * 0.42 * uPixelRatio) / camDist, 1.8, 30.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vec2 d = gl_PointCoord - vec2(0.5);
        float r2 = dot(d, d) * 4.0;
        if (r2 > 1.0) discard;
        float r = sqrt(r2);
        float core = exp(-r2 * 7.0);
        float halo = exp(-r2 * 2.2) * 0.46;
        float alpha = (core + halo) * vAlpha * (1.0 - smoothstep(0.65, 1.0, r));
        vec3 col = mix(vColor, vec3(1.0), core * 0.65);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createGasPuffShader(pixelRatio: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uViewportHeight: { value: 900 },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uViewportHeight;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float camDist = max(length(mvPos.xyz), 1.0);
        gl_PointSize = clamp((aSize * uViewportHeight * 0.55 * uPixelRatio) / camDist, 3.0, 96.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        vec2 d = gl_PointCoord - vec2(0.5);
        float r2 = dot(d, d) * 4.0;
        if (r2 > 1.0) discard;
        float r = sqrt(r2);
        float cloud = exp(-r2 * 2.4) * (1.0 - smoothstep(0.52, 1.0, r));
        gl_FragColor = vec4(vColor, cloud * vAlpha);
      }
    `,
  });
}

export class DeepSkySculpturesLayer {
  public readonly root = new THREE.Group();
  public readonly handles: DeepSkySculptureHandle[] = [];
  public readonly byId = new Map<DeepSkySculptureId, DeepSkySculptureHandle>();
  public readonly selectableMeshes: THREE.Mesh[] = [];

  private beaconTex: THREE.CanvasTexture | null = null;
  private vrLabelsVisible = false;
  private pixelRatio = 1;
  private tmpPos = new THREE.Vector3();

  constructor() {
    this.root.name = 'DeepSkySculpturesLayer';

    for (const def of DEEP_SKY_SCULPTURES_CATALOG) {
      const anchorGroup = new THREE.Group();
      anchorGroup.name = `DeepSkySculpture_${def.id}`;
      anchorGroup.position.set(def.posLy[0], def.posLy[1], def.posLy[2]);

      const detailGroup = new THREE.Group();
      detailGroup.visible = false;
      anchorGroup.add(detailGroup);

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(def.visualRadius * 0.42, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData.interstellarType = 'deepSkySculpture';
      hitMesh.userData.sculptureId = def.id;
      anchorGroup.add(hitMesh);
      this.selectableMeshes.push(hitMesh);

      const beaconSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          color: def.color,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      beaconSprite.scale.setScalar(def.visualRadius * 1.1);
      beaconSprite.renderOrder = 10;
      anchorGroup.add(beaconSprite);

      const handle: DeepSkySculptureHandle = {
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
      this.beaconTex = createSoftGlowTex('rgba(255,255,255,1)', 'rgba(220,235,255,0.45)');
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
        lbl.position.set(0, h.def.visualRadius * 0.72, 0);
        lbl.visible = true;
        h.anchorGroup.add(lbl);
        h.vrLabel = lbl;
      }
    }
  }

  public ensureBuilt(id: DeepSkySculptureId): void {
    const handle = this.byId.get(id);
    if (!handle || handle.built) return;
    handle.built = true;

    this.getBeaconTex();
    if (this.vrLabelsVisible && !handle.vrLabel) {
      const lbl = createVrLabel(handle.def.shortLabel, handle.def.color);
      lbl.position.set(0, handle.def.visualRadius * 0.72, 0);
      lbl.visible = true;
      handle.anchorGroup.add(lbl);
      handle.vrLabel = lbl;
    }

    if (id === 'omega-centauri') {
      this.buildGlobularCluster(handle, {
        starCount: 5_200,
        coreRadius: handle.def.visualRadius * 0.24,
        maxRadius: handle.def.visualRadius,
        scaleY: 0.88,
        blueStragglerFrac: 0.11,
        warmGiantFrac: 0.34,
        seed: 5139,
        coreColor: 'rgba(255,222,168,0.34)',
      });
    } else if (id === 'm13') {
      this.buildGlobularCluster(handle, {
        starCount: 4_000,
        coreRadius: handle.def.visualRadius * 0.20,
        maxRadius: handle.def.visualRadius,
        scaleY: 0.96,
        blueStragglerFrac: 0.18,
        warmGiantFrac: 0.28,
        seed: 6205,
        coreColor: 'rgba(195,222,255,0.32)',
      });
    } else if (id === 'butterfly-nebula') {
      this.buildButterflyNebula(handle);
    } else if (id === 'tarantula-nebula') {
      this.buildTarantulaNebula(handle);
    }
  }

  public update(
    elapsedSec: number,
    cameraWorldPos: THREE.Vector3,
    distSol: number,
    viewportHeight: number
  ): void {
    if (distSol > 450_000) {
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

      const showDetail = h.built && dist < h.def.visualRadius * 34;
      h.detailGroup.visible = showDetail;

      const farCap = h.def.id === 'tarantula-nebula' ? 32_000 : 55_000;
      h.beaconSprite.visible = !showDetail && dist < farCap;
      if (h.vrLabel) {
        h.vrLabel.visible =
          this.vrLabelsVisible &&
          shouldShowInterstellarLabel({
            kind: 'deep-sky-sculpture',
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
        if (h.def.kind === 'bipolar') {
          h.detailGroup.rotation.y = elapsedSec * 0.035;
        }
      }
    }
  }

  private buildGlobularCluster(
    handle: DeepSkySculptureHandle,
    opts: {
      starCount: number;
      coreRadius: number;
      maxRadius: number;
      scaleY: number;
      blueStragglerFrac: number;
      warmGiantFrac: number;
      seed: number;
      coreColor: string;
    }
  ): void {
    const rnd = makeRandom(opts.seed);
    const n = opts.starCount;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const alphas = new Float32Array(n);
    const c = new THREE.Color();

    for (let i = 0; i < n; i++) {
      // Plummer spherical density distribution: r = a / sqrt(u^(-2/3) - 1)
      const u = Math.max(0.002, Math.min(0.992, rnd()));
      const rPlum = opts.coreRadius / Math.sqrt(Math.pow(u, -2 / 3) - 1);
      const r = Math.min(opts.maxRadius, rPlum);

      const cosT = rnd() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rnd() * Math.PI * 2;

      pos[i * 3] = r * sinT * Math.cos(phi);
      pos[i * 3 + 1] = r * cosT * opts.scaleY;
      pos[i * 3 + 2] = r * sinT * Math.sin(phi);

      const kindRoll = rnd();
      const nearCore = r < opts.coreRadius * 1.4;
      if (kindRoll < opts.blueStragglerFrac * (nearCore ? 1.5 : 0.7)) {
        c.setHSL(0.58 + rnd() * 0.05, 0.78, 0.76 + rnd() * 0.16);
      } else if (kindRoll < opts.blueStragglerFrac + opts.warmGiantFrac) {
        c.setHSL(0.07 + rnd() * 0.05, 0.85, 0.68 + rnd() * 0.22);
      } else {
        c.setHSL(0.11 + rnd() * 0.04, 0.35, 0.82 + rnd() * 0.16);
      }
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;

      const giantBoost = kindRoll < opts.blueStragglerFrac + opts.warmGiantFrac ? 1.45 : 1.0;
      sizes[i] = (opts.maxRadius * 0.036 + rnd() * opts.maxRadius * 0.052) * giantBoost;
      alphas[i] = 0.56 + rnd() * 0.42;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    const starMat = createClusterStarsShader(this.getPixelRatio(), 1.0);
    const points = new THREE.Points(geo, starMat);
    points.renderOrder = 13;
    handle.detailGroup.add(points);
    handle.pointMats.push(starMat);

    const coreHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTex(opts.coreColor, 'rgba(255,210,160,0.08)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreHalo.scale.setScalar(opts.maxRadius * 0.92);
    coreHalo.renderOrder = 11;
    handle.detailGroup.add(coreHalo);
  }

  private buildButterflyNebula(handle: DeepSkySculptureHandle): void {
    const group = handle.detailGroup;
    const R = handle.def.visualRadius;
    const tilt = new THREE.Group();
    tilt.rotation.set(0.24, 0.42, 0.36);
    group.add(tilt);

    // Blazing 250,000 K central white dwarf + [O III] cavity glow
    const wdCore = new THREE.Mesh(
      new THREE.SphereGeometry(R * 0.025, 20, 16),
      new THREE.MeshBasicMaterial({ color: '#e6ffff' })
    );
    wdCore.renderOrder = 15;
    tilt.add(wdCore);

    const coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTex('rgba(205,255,255,0.95)', 'rgba(55,215,245,0.38)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreGlow.scale.setScalar(R * 0.45);
    coreGlow.renderOrder = 14;
    tilt.add(coreGlow);

    // Pinched dark equatorial dust torus around waist (lobes shoot along +/- X)
    const torusGeo = new THREE.TorusGeometry(R * 0.145, R * 0.056, 20, 48);
    const tPos = torusGeo.attributes.position as THREE.BufferAttribute;
    const rnd = makeRandom(6302);
    for (let i = 0; i < tPos.count; i++) {
      const jitter = 0.88 + rnd() * 0.24;
      tPos.setXYZ(i, tPos.getX(i) * jitter, tPos.getY(i) * jitter, tPos.getZ(i) * jitter);
    }
    torusGeo.computeVertexNormals();
    const torusMesh = new THREE.Mesh(
      torusGeo,
      new THREE.MeshStandardMaterial({
        color: '#2b130c',
        emissive: '#4d1812',
        emissiveIntensity: 0.35,
        roughness: 0.92,
      })
    );
    torusMesh.rotation.y = Math.PI / 2;
    torusMesh.renderOrder = 13;
    tilt.add(torusMesh);

    // Sculpted flared bipolar wing shells using LatheGeometry along Y then rotated to +/- X
    const profile: THREE.Vector2[] = [];
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const rad = R * (0.045 + Math.pow(t, 0.72) * 0.48 - Math.pow(Math.max(0, t - 0.78) / 0.22, 2.0) * 0.09);
      const y = t * R * 1.05;
      profile.push(new THREE.Vector2(Math.max(0.05, rad), y));
    }
    const wingGeo = new THREE.LatheGeometry(profile, 36);
    const wPos = wingGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < wPos.count; i++) {
      const px = wPos.getX(i);
      const py = wPos.getY(i);
      const pz = wPos.getZ(i);
      const ang = Math.atan2(pz, px);
      const ripple = 1.0 + 0.18 * Math.sin(ang * 3.0 + py * 0.15) + 0.11 * Math.cos(ang * 5.0 - py * 0.25);
      wPos.setXYZ(i, px * ripple, py, pz * ripple);
    }
    wingGeo.computeVertexNormals();

    const wingMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uMaxY: { value: R * 1.05 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vLocal = position;
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uMaxY;
        varying vec3 vLocal;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float t = clamp(vLocal.y / uMaxY, 0.0, 1.0);
          float ang = atan(vLocal.z, vLocal.x);
          float fil = 0.65 + 0.35 * sin(ang * 7.0 + t * 10.0 - uTime * 0.5) * cos(ang * 4.0 - t * 6.0);
          float rim = 1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float edgeGlow = mix(0.25, 1.0, pow(max(rim, 0.0001), 0.85));
          float fadeEnds = smoothstep(0.02, 0.14, t) * (1.0 - smoothstep(0.68, 1.0, t));

          vec3 cCyan = vec3(0.24, 0.88, 1.0);
          vec3 cMagenta = vec3(1.0, 0.28, 0.62);
          vec3 cAmber = vec3(1.0, 0.62, 0.24);
          vec3 col = mix(cCyan, cMagenta, smoothstep(0.08, 0.58, t));
          col = mix(col, cAmber, smoothstep(0.55, 0.94, t));

          gl_FragColor = vec4(col, fadeEnds * edgeGlow * fil * 0.42);
        }
      `,
    });
    handle.animatedMats.push(wingMat);

    const wingR = new THREE.Mesh(wingGeo, wingMat);
    wingR.rotation.z = -Math.PI / 2;
    wingR.renderOrder = 12;
    const wingL = new THREE.Mesh(wingGeo, wingMat);
    wingL.rotation.z = Math.PI / 2;
    wingL.scale.set(0.92, 0.96, 1.08);
    wingL.renderOrder = 12;
    tilt.add(wingR, wingL);

    // 1,800 3D volumetric bipolar outflow puffs along both wings
    const pCount = 1_800;
    const pPos = new Float32Array(pCount * 3);
    const pCol = new Float32Array(pCount * 3);
    const pSize = new Float32Array(pCount);
    const pAlpha = new Float32Array(pCount);
    const c = new THREE.Color();

    for (let i = 0; i < pCount; i++) {
      const signX = i % 2 === 0 ? 1 : -1;
      const t = 0.06 + Math.pow(rnd(), 0.78) * 0.92;
      const lobeRad = R * (0.04 + Math.pow(t, 0.72) * 0.45) * (0.55 + rnd() * 0.55);
      const phi = rnd() * Math.PI * 2;
      const x = signX * t * R * 1.02;
      const y = Math.sin(phi) * lobeRad + (rnd() - 0.5) * R * 0.08;
      const z = Math.cos(phi) * lobeRad + (rnd() - 0.5) * R * 0.08;
      pPos[i * 3] = x;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = z;

      if (t < 0.28) {
        c.set('#3be4ff');
      } else if (t < 0.68) {
        c.set('#ff4588').lerp(new THREE.Color('#ff8048'), rnd() * 0.35);
      } else {
        c.set('#ff9944').lerp(new THREE.Color('#ff3d68'), rnd() * 0.5);
      }
      pCol[i * 3] = c.r;
      pCol[i * 3 + 1] = c.g;
      pCol[i * 3 + 2] = c.b;
      pSize[i] = R * (0.14 + rnd() * 0.22);
      pAlpha[i] = 0.075 + (1 - t) * 0.075;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3));
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
    pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1));

    const puffMat = createGasPuffShader(this.getPixelRatio());
    const puffs = new THREE.Points(pGeo, puffMat);
    puffs.renderOrder = 13;
    tilt.add(puffs);
    handle.pointMats.push(puffMat);
  }

  private buildTarantulaNebula(handle: DeepSkySculptureHandle): void {
    const group = handle.detailGroup;
    const R = handle.def.visualRadius;
    const rnd = makeRandom(2070);

    // Central R136 Super-Star-Cluster (650 blazing O-type blue-white stars)
    const nR136 = 650;
    const sPos = new Float32Array(nR136 * 3);
    const sCol = new Float32Array(nR136 * 3);
    const sSize = new Float32Array(nR136);
    const sAlpha = new Float32Array(nR136);
    const sc = new THREE.Color();

    for (let i = 0; i < nR136; i++) {
      const r = Math.pow(rnd(), 1.6) * R * 0.21;
      const cosT = rnd() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rnd() * Math.PI * 2;
      sPos[i * 3] = r * sinT * Math.cos(phi);
      sPos[i * 3 + 1] = r * cosT;
      sPos[i * 3 + 2] = r * sinT * Math.sin(phi);
      sc.setHSL(0.54 + rnd() * 0.08, 0.76, 0.74 + rnd() * 0.22);
      sCol[i * 3] = sc.r;
      sCol[i * 3 + 1] = sc.g;
      sCol[i * 3 + 2] = sc.b;
      sSize[i] = R * (0.024 + rnd() * 0.042);
      sAlpha[i] = 0.52 + rnd() * 0.36;
    }

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3));
    sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
    sGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1));
    const r136Mat = createClusterStarsShader(this.getPixelRatio(), 1.0);
    const r136Points = new THREE.Points(sGeo, r136Mat);
    r136Points.renderOrder = 15;
    group.add(r136Points);
    handle.pointMats.push(r136Mat);

    const coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTex('rgba(165,235,255,0.58)', 'rgba(65,185,240,0.22)'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreGlow.scale.setScalar(R * 0.44);
    coreGlow.renderOrder = 14;
    group.add(coreGlow);

    // Hollow [O III] turquoise superbubble cavity around R136
    const bubbleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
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
          float pulse = 0.84 + 0.16 * sin(uTime * 0.7 + vNormal.x * 5.0);
          float alpha = pow(max(rim, 0.0001), 1.85) * 0.28 * pulse;
          gl_FragColor = vec4(0.24, 0.88, 0.94, alpha);
        }
      `,
    });
    handle.animatedMats.push(bubbleMat);
    const bubbleMesh = new THREE.Mesh(new THREE.SphereGeometry(R * 0.28, 32, 24), bubbleMat);
    bubbleMesh.renderOrder = 13;
    group.add(bubbleMesh);

    // 12 Tarantula organic curved gas & ionization filament splines (sampled densely into continuous puffs)
    const legCurves: THREE.CatmullRomCurve3[] = [];
    for (let leg = 0; leg < 12; leg++) {
      const az = (leg / 12) * Math.PI * 2 + (rnd() - 0.5) * 0.34;
      const el = (rnd() - 0.5) * 1.15;
      const dir = new THREE.Vector3(
        Math.cos(el) * Math.cos(az),
        Math.sin(el),
        Math.cos(el) * Math.sin(az)
      );
      const ortho = new THREE.Vector3(-dir.z, dir.y * 0.3, dir.x).normalize();
      const archPts: THREE.Vector3[] = [];
      for (let k = 0; k < 6; k++) {
        const frac = 0.14 + (k / 5) * 0.84;
        const bend = Math.sin(frac * Math.PI * 1.65) * R * (0.14 + rnd() * 0.14);
        const pt = dir
          .clone()
          .multiplyScalar(R * frac)
          .addScaledVector(ortho, bend);
        pt.y += (rnd() - 0.5) * R * 0.16;
        archPts.push(pt);
      }
      legCurves.push(new THREE.CatmullRomCurve3(archPts));
    }

    const gCount = 2_800;
    const gPos = new Float32Array(gCount * 3);
    const gCol = new Float32Array(gCount * 3);
    const gSize = new Float32Array(gCount);
    const gAlpha = new Float32Array(gCount);
    const gc = new THREE.Color();
    const tmpCurvePt = new THREE.Vector3();

    for (let i = 0; i < gCount; i++) {
      const curve = legCurves[i % legCurves.length];
      const u = 0.04 + Math.pow(rnd(), 0.92) * 0.94;
      curve.getPoint(u, tmpCurvePt);
      const scatter = R * (0.045 + u * 0.12) * (0.4 + rnd() * 0.9);
      const px = tmpCurvePt.x + (rnd() - 0.5) * scatter;
      const py = tmpCurvePt.y + (rnd() - 0.5) * scatter;
      const pz = tmpCurvePt.z + (rnd() - 0.5) * scatter;
      gPos[i * 3] = px;
      gPos[i * 3 + 1] = py;
      gPos[i * 3 + 2] = pz;

      const distNorm = Math.min(1, Math.hypot(px, py, pz) / R);
      if (distNorm < 0.32) {
        gc.set('#38e2f0').lerp(new THREE.Color('#70b8ff'), rnd());
      } else if (rnd() < 0.62) {
        gc.set('#ff3a76').lerp(new THREE.Color('#ff8c4a'), rnd() * 0.55);
      } else {
        gc.set('#ffaa55').lerp(new THREE.Color('#c844ff'), rnd() * 0.42);
      }
      gCol[i * 3] = gc.r;
      gCol[i * 3 + 1] = gc.g;
      gCol[i * 3 + 2] = gc.b;
      gSize[i] = R * (0.11 + rnd() * 0.24);
      gAlpha[i] = 0.038 + (1 - distNorm * 0.5) * 0.048;
    }

    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
    gGeo.setAttribute('aColor', new THREE.BufferAttribute(gCol, 3));
    gGeo.setAttribute('aSize', new THREE.BufferAttribute(gSize, 1));
    gGeo.setAttribute('aAlpha', new THREE.BufferAttribute(gAlpha, 1));
    const tarPuffMat = createGasPuffShader(this.getPixelRatio());
    const tarPuffs = new THREE.Points(gGeo, tarPuffMat);
    tarPuffs.renderOrder = 13;
    group.add(tarPuffs);
    handle.pointMats.push(tarPuffMat);
  }
}
