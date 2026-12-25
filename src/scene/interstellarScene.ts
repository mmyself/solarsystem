import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { float, instancedBufferAttribute, texture as tslTexture, uv, vec2 } from 'three/tsl';
import { getGalacticToSceneMatrix } from '../astronomy/ephemeris.ts';
import { PC_LY, type Vec3D, vec3d } from '../core/coordinates.ts';
import { textureCache } from '../core/textureCache.ts';
import { NEBULAE, type NebulaDefinition } from '../data/nebulaeData.ts';
import { createNebulaPhotoMaterial } from '../shaders/nebulaPhotoShader.ts';
import { createNebulaMaterial } from '../shaders/nebulaShader.ts';
import { computeNebulaPuffDepth, createNebulaVolumeMaterial } from '../shaders/nebulaVolumeShader.ts';
import { createStar3DMaterial } from '../shaders/star3dShader.ts';
import { createInstancedSpriteCloud } from '../shaders/tslHelpers.ts';
import { bvToRgb } from '../shaders/starfieldShader.ts';
import { shouldShowInterstellarLabel } from '../ui/labelContext.ts';
import { ExtragalacticScene } from './extragalacticScene.ts';
import { CosmicWebScene } from './cosmicWebScene.ts';
import { DeepSkySculpturesLayer } from './deepSkySculpturesLayer.ts';
import { ExoticStarsLayer } from './exoticStarsLayer.ts';
import { ExtremeCosmosLayer } from './extremeCosmosLayer.ts';
import { MilkyWay3D } from './milkyWay3D.ts';
import { makeRandom } from './proceduralTextures.ts';
import type { NamedStar } from './skyDome.ts';

export interface InterstellarLandmark {
  id: string;
  label: string;
  kind: 'sol' | 'star' | 'nebula' | 'galactic' | 'galaxy';
}

export const INTERSTELLAR_LANDMARKS: InterstellarLandmark[] = [
  { id: 'sol', label: 'Sol', kind: 'sol' },
  { id: 'star:Rigil Kentaurus', label: 'Alpha Centauri', kind: 'star' },
  { id: 'star:Sirius', label: 'Sirius', kind: 'star' },
  { id: 'neb:pleiades', label: 'Plejaden', kind: 'nebula' },
  { id: 'neb:orion', label: 'Orionnebel', kind: 'nebula' },
  { id: 'neb:carina', label: 'Carinanebel', kind: 'nebula' },
  { id: 'gal:sgr-a', label: 'Sagittarius A*', kind: 'galactic' },
  { id: 'gal:milky-way', label: 'Milchstraße', kind: 'galactic' },
  { id: 'gal:lmc', label: 'Gr. Magellansche Wolke', kind: 'galactic' },
  { id: 'gal:smc', label: 'Kl. Magellansche Wolke', kind: 'galactic' },
  { id: 'gal:local-group', label: 'Lokale Gruppe', kind: 'galactic' },
  { id: 'gal:cosmos-all', label: 'Alle Galaxien', kind: 'galactic' },
  { id: 'gal:deep-field', label: 'Galaxienmeer', kind: 'galactic' },
  { id: 'gal:virgo', label: 'Virgo', kind: 'galactic' },
  { id: 'gal:laniakea', label: 'Laniakea', kind: 'galactic' },
  { id: 'gal:cosmic-web', label: 'Schaum (Web)', kind: 'galactic' },
  { id: 'gal:observable-universe', label: 'Universum (CMB)', kind: 'galactic' },
];

const LANDMARK_STAR_NAMES = new Set([
  'Proxima Centauri',
  'Rigil Kentaurus',
  "Barnard's Star",
  'Sirius',
  'Ran',
  'Tau Cet',
  'Procyon',
  'Altair',
  'Vega',
  'Fomalhaut',
  'Arcturus',
  'Capella',
  'Aldebaran',
  'Pollux',
  'Regulus',
  'Castor',
  'Spica',
  'Canopus',
  'Polaris',
  'Antares',
  'Betelgeuse',
  'Rigel',
  'Bellatrix',
  'Deneb',
  'Achernar',
  'Hadar',
  'Acrux',
  'Mimosa',
]);

export interface InterstellarStarHandle {
  star: NamedStar;
  posLy: Vec3D;
  labelDe: string;
  hitMesh: THREE.Mesh;
  vrLabel?: THREE.Sprite;
}

const HERO_NEBULA_MAPS: Record<string, string> = {
  carina: '/textures/hero/carina_4k.jpg',
  orion: '/textures/hero/orion_4k.jpg',
  eagle: '/textures/hero/eagle_4k.jpg',
  'rho-ophiuchi': '/textures/hero/rho-ophiuchi_4k.jpg',
  helix: '/textures/hero/helix_4k.jpg',
};

export interface InterstellarNebulaHandle {
  nebula: NebulaDefinition;
  posLy: Vec3D;
  visualSize: number;
  group: THREE.Group;
  solAlignedGroup?: THREE.Group;
  solNormal: THREE.Vector3;
  volMat?: THREE.Material & { uniforms: Record<string, { value: any }> };
  volumeMat?: THREE.Material & { uniforms: Record<string, { value: any }> };
  photoMats: Array<THREE.Material & { uniforms: Record<string, { value: any }> }>;
  baseMap?: THREE.Texture;
  heroUrl?: string;
  heroTex?: THREE.Texture | null;
  heroRequested: boolean;
  heroMix: number;
  hitMesh: THREE.Mesh;
  vrLabel?: THREE.Sprite;
}

function createGlowSpriteTex(inner: string, mid: string): THREE.CanvasTexture {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0.0, inner);
  g.addColorStop(0.28, mid);
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVrTagSprite(text: string, color = 'rgba(225,240,255,0.94)'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '600 28px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 28;
  canvas.width = w;
  canvas.height = 46;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0,0,0,0.95)';
  ctx.shadowBlur = 7;
  ctx.fillText(text, w / 2, 24);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })
  );
  sprite.scale.set((w / 46) * 14, 14, 1);
  sprite.renderOrder = 25;
  sprite.visible = false;
  return sprite;
}

const GERMAN_STAR_NAMES: Record<string, string> = {
  Vega: 'Wega',
  Arcturus: 'Arktur',
  Betelgeuse: 'Beteigeuze',
  "Barnard's Star": 'Barnards Stern',
  'Rigil Kentaurus': 'Alpha Centauri',
  Ran: 'Epsilon Eridani',
  'Tau Cet': 'Tau Ceti',
};

export interface SolBeaconVisuals {
  visible: boolean;
  highlightFade: number;
  spriteScale: number;
  glowOpacity: number;
  ringVisible: boolean;
  ringBaseScale: number;
  ringMaxOpacity: number;
  hitScale: number;
}

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Computes Sol beacon sprite & pulse ring scale/opacity:
 * a crisp pinpoint star inside the local solar neighborhood (<= 350 Lj)
 * and a subtle golden landmark further out across the Milky Way.
 */
export function computeSolBeaconVisuals(distSol: number, entryFade = 1): SolBeaconVisuals {
  const fade = Math.max(0, Math.min(1, entryFade));
  const visible = distSol <= 700_000;
  const highlightIn = distSol <= 350 ? 0 : smooth01((distSol - 350) / (2_400 - 350));
  const highlightOut = 1 - smooth01((distSol - 220_000) / (650_000 - 220_000));
  const highlightFade = highlightIn * highlightOut;

  const starPointScale = Math.max(0.32, Math.min(2.2, distSol * 0.032));
  const spriteScale = starPointScale + highlightFade * Math.min(420, distSol * 0.042);
  const glowOpacity = (0.85 - 0.30 * highlightFade) * fade;
  const ringVisible = visible && highlightFade > 0.01 && fade > 0.01;
  const ringBaseScale = Math.min(260, Math.max(1, distSol * 0.011));
  const ringMaxOpacity = 0.24 * highlightFade * fade;
  const hitScale = Math.max(1, Math.min(80, distSol * 0.015));

  return {
    visible,
    highlightFade,
    spriteScale,
    glowOpacity,
    ringVisible,
    ringBaseScale,
    ringMaxOpacity,
    hitScale,
  };
}

export class InterstellarScene {
  public readonly root = new THREE.Group();
  public readonly contentGroup = new THREE.Group();
  public readonly nebulae3DGroup = new THREE.Group();
  public readonly gridGroup = new THREE.Group();
  public readonly hotspotsGroup = new THREE.Group();
  public readonly vrLabelsGroup = new THREE.Group();

  public readonly originLy: Vec3D = vec3d(0, 0, 0);
  public readonly selectableMeshes: THREE.Mesh[] = [];
  public readonly starHandles: InterstellarStarHandle[] = [];
  public readonly starByName = new Map<string, InterstellarStarHandle>();
  public readonly nebulaHandles: InterstellarNebulaHandle[] = [];
  public readonly nebulaById = new Map<string, InterstellarNebulaHandle>();
  public readonly milkyWay3D = new MilkyWay3D();
  public readonly extragalacticScene = new ExtragalacticScene();
  public readonly cosmicWebScene = new CosmicWebScene();
  public readonly exoticStarsLayer = new ExoticStarsLayer();
  public readonly deepSkySculpturesLayer = new DeepSkySculpturesLayer();
  public readonly extremeCosmosLayer = new ExtremeCosmosLayer();

  public starPoints3D: THREE.Sprite | null = null;
  public starMaterial3D: ReturnType<typeof createStar3DMaterial> | null = null;
  public solHitMesh: THREE.Mesh | null = null;
  public solBeaconGroup = new THREE.Group();
  private solGlowSprite?: THREE.Sprite;
  private solGlowMat?: THREE.SpriteMaterial;
  private solPulseRing?: THREE.Mesh;

  private nebulaeVisible = true;
  private gridVisible = true;
  private starsVisible = true;
  private vrLabelsVisible = false;
  private entryFade = 1.0;
  private initialized = false;
  private pendingRawStars: Float32Array | null = null;
  private pendingNamedStars: NamedStar[] = [];

  constructor() {
    this.root.name = 'InterstellarRoot';
    this.root.visible = false;
    this.contentGroup.name = 'InterstellarContent';
    this.root.add(this.contentGroup);

    // Lightweight nebula metadata immediately ready for flight targeting before 3D assets load
    for (const neb of NEBULAE) {
      const group = new THREE.Group();
      group.position.set(neb.posLy[0], neb.posLy[1], neb.posLy[2]);
      const visualSize = Math.max(28, neb.diameterLy * 1.4);
      const solNormal = new THREE.Vector3(-neb.dir[0], 0, -neb.dir[2]);
      if (solNormal.lengthSq() < 1e-4) solNormal.set(0, 0, 1);
      else solNormal.normalize();

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(visualSize * 0.36, 12, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData.interstellarType = 'nebula';
      hitMesh.userData.nebulaId = neb.id;

      const handle: InterstellarNebulaHandle = {
        nebula: neb,
        posLy: vec3d(neb.posLy[0], neb.posLy[1], neb.posLy[2]),
        visualSize,
        group,
        solNormal,
        photoMats: [],
        heroUrl: HERO_NEBULA_MAPS[neb.id],
        heroTex: null,
        heroRequested: false,
        heroMix: 0,
        hitMesh,
      };
      this.nebulaHandles.push(handle);
      this.nebulaById.set(neb.id, handle);
    }
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.solHitMesh = this.buildSolBeacon();
    this.buildDistanceGrid();
    this.buildVolumetricNebulae();
    this.milkyWay3D.ensureInitialized();
    this.extragalacticScene.ensureInitialized();
    this.cosmicWebScene.ensureInitialized();
    this.selectableMeshes.push(
      ...this.milkyWay3D.selectableMeshes,
      ...this.extragalacticScene.selectableMeshes,
      ...this.exoticStarsLayer.selectableMeshes,
      ...this.deepSkySculpturesLayer.selectableMeshes,
      ...this.extremeCosmosLayer.selectableMeshes
    );

    this.contentGroup.add(
      this.milkyWay3D.root,
      this.extragalacticScene.root,
      this.cosmicWebScene.root,
      this.exoticStarsLayer.root,
      this.deepSkySculpturesLayer.root,
      this.extremeCosmosLayer.root,
      this.solBeaconGroup,
      this.gridGroup,
      this.nebulae3DGroup,
      this.hotspotsGroup,
      this.vrLabelsGroup
    );

    if (this.pendingRawStars) {
      const r = this.pendingRawStars;
      const n = this.pendingNamedStars;
      this.pendingRawStars = null;
      this.buildStarCatalogMeshes(r, n);
    }
    this.setNebulaeVisible(this.nebulaeVisible);
    this.setGridVisible(this.gridVisible);
    this.setStarsVisible(this.starsVisible);
    if (this.vrLabelsVisible) this.setXrMode(true);
  }

  private buildSolBeacon(): THREE.Mesh {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255,253,242,1.0)');
    g.addColorStop(0.10, 'rgba(255,232,175,0.65)');
    g.addColorStop(0.28, 'rgba(255,195,90,0.16)');
    g.addColorStop(0.62, 'rgba(255,170,60,0.03)');
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.solGlowMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.solGlowSprite = new THREE.Sprite(this.solGlowMat);
    this.solGlowSprite.scale.setScalar(1.2);
    this.solBeaconGroup.add(this.solGlowSprite);

    const ringGeo = new THREE.RingGeometry(1.75, 1.9, 64);
    this.solPulseRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffd27a,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.solPulseRing.rotation.x = -Math.PI / 2;
    this.solPulseRing.visible = false;
    this.solBeaconGroup.add(this.solPulseRing);

    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(5, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.userData.interstellarType = 'sol';
    this.solBeaconGroup.add(hitMesh);
    this.selectableMeshes.push(hitMesh);

    const vrLabel = createVrTagSprite('Sonnensystem (Sol)', 'rgba(255, 224, 150, 0.96)');
    vrLabel.position.set(0, 12, 0);
    this.vrLabelsGroup.add(vrLabel);
    hitMesh.userData.vrLabel = vrLabel;

    return hitMesh;
  }

  private buildDistanceGrid(): void {
    this.gridGroup.name = 'GalacticDistanceGrid';
    this.gridGroup.setRotationFromMatrix(getGalacticToSceneMatrix());

    const radiiLy = [10, 50, 100, 500, 1000, 2500, 10000, 26670, 50000];
    const segs = 128;

    for (const r of radiiLy) {
      const pts = new Float32Array((segs + 1) * 3);
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts[i * 3] = Math.cos(a) * r;
        pts[i * 3 + 2] = Math.sin(a) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: r <= 100 ? 0x5ea8ff : r === 26670 ? 0xffc878 : 0x4b74b8,
        transparent: true,
        opacity: r === 100 || r === 1000 ? 0.34 : r === 26670 ? 0.22 : r > 2500 ? 0.14 : 0.18,
        depthWrite: false,
      });
      mat.userData.baseOpacity = mat.opacity;
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      this.gridGroup.add(line);
    }

    // Crosshairs in galactic plane
    const crossPts = new Float32Array([
      -52000, 0, 0, 52000, 0, 0,
      0, 0, -52000, 0, 0, 52000,
    ]);
    const crossGeo = new THREE.BufferGeometry();
    crossGeo.setAttribute('position', new THREE.BufferAttribute(crossPts, 3));
    const crossMat = new THREE.LineBasicMaterial({
      color: 0x4b74b8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    crossMat.userData.baseOpacity = crossMat.opacity;
    const cross = new THREE.LineSegments(crossGeo, crossMat);
    this.gridGroup.add(cross);
  }

  private buildPhotoVolumeCloud(
    neb: NebulaDefinition,
    visualSize: number,
    img: CanvasImageSource,
    sampleCanvas: HTMLCanvasElement,
    sampleCtx: CanvasRenderingContext2D
  ): { points: THREE.Sprite; material: ReturnType<typeof createNebulaVolumeMaterial> } | null {
    const N = sampleCanvas.width;
    sampleCtx.clearRect(0, 0, N, N);
    sampleCtx.drawImage(img, 0, 0, N, N);

    const imgData = sampleCtx.getImageData(0, 0, N, N).data;
    const candidates: Array<{ nx: number; ny: number; r: number; g: number; b: number; luma: number; sig: number }> = [];

    for (let y = 0; y < N; y++) {
      const ny = 1 - (y + 0.5) / (N / 2);
      for (let x = 0; x < N; x++) {
        const nx = (x + 0.5) / (N / 2) - 1;
        if (Math.hypot(nx, ny) >= 0.92) continue;

        const i = (y * N + x) * 4;
        const r = imgData[i] / 255;
        const g = imgData[i + 1] / 255;
        const b = imgData[i + 2] / 255;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const sig = Math.max(luma, chroma * 0.85);
        if (sig > 0.085) {
          candidates.push({ nx, ny, r, g, b, luma, sig });
        }
      }
    }

    if (candidates.length === 0) return null;

    const rnd = makeRandom(neb.seed * 131 + 7);
    // Shuffle deterministically (Fisher-Yates) then favor brighter pixels
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    const maxPuffs = 1100;
    const chosen: typeof candidates = [];
    for (const c of candidates) {
      if (rnd() < Math.min(1, 0.28 + c.sig * 0.95)) {
        chosen.push(c);
        if (chosen.length >= maxPuffs) break;
      }
    }
    if (chosen.length < 180) {
      for (const c of candidates) {
        chosen.push(c);
        if (chosen.length >= Math.min(maxPuffs, candidates.length)) break;
      }
    }

    const count = chosen.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const c = chosen[i];
      const jitterX = (rnd() - 0.5) * 0.045 * visualSize;
      const jitterY = (rnd() - 0.5) * 0.045 * visualSize;
      positions[i * 3] = c.nx * 0.45 * visualSize + jitterX;
      positions[i * 3 + 1] = c.ny * 0.45 * visualSize + jitterY;
      positions[i * 3 + 2] = computeNebulaPuffDepth(neb.kind, c.nx, c.ny, c.luma, rnd) * visualSize;

      colors[i * 3] = Math.pow(Math.max(0, c.r), 0.86);
      colors[i * 3 + 1] = Math.pow(Math.max(0, c.g), 0.86);
      colors[i * 3 + 2] = Math.pow(Math.max(0, c.b), 0.86);

      const baseSpan = neb.kind === 'planetary' ? 0.105 + rnd() * 0.095 : 0.135 + rnd() * 0.115;
      sizes[i] = baseSpan * visualSize;
      alphas[i] = 0.13 + c.sig * 0.21;
    }

    const posAttr = new THREE.InstancedBufferAttribute(positions, 3);
    const colAttr = new THREE.InstancedBufferAttribute(colors, 3);
    const sizeAttr = new THREE.InstancedBufferAttribute(sizes, 1);
    const alphaAttr = new THREE.InstancedBufferAttribute(alphas, 1);
    const material = createNebulaVolumeMaterial(
      { opacity: 0.45 },
      { positions: posAttr, colors: colAttr, sizes: sizeAttr, alphas: alphaAttr }
    );
    const points = createInstancedSpriteCloud(count, material);
    points.renderOrder = 10;
    points.frustumCulled = false;
    return { points, material };
  }

  private buildVolumetricNebulae(): void {
    this.nebulae3DGroup.name = 'Nebulae3D';
    const planeGeo = new THREE.PlaneGeometry(1, 1);

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 64;
    sampleCanvas.height = 64;
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

    // Fixed intersecting orientations for true 3D volumetric gas wrapping
    const orientations: Array<[number, number, number]> = [
      [0, 0, 0],
      [0, Math.PI / 2, 0.3],
      [Math.PI / 2, 0, 0.6],
      [Math.PI / 4, Math.PI / 4, -0.4],
      [-Math.PI / 4, Math.PI / 3, 0.9],
    ];

    const starDotTex = createGlowSpriteTex('rgba(255,255,255,1)', 'rgba(190,225,255,0.45)');
    const basisMat = new THREE.Matrix4();
    const axisRight = new THREE.Vector3();
    const axisUp = new THREE.Vector3();
    const fallbackUp = new THREE.Vector3();

    for (const handle of this.nebulaHandles) {
      const { nebula: neb, group, visualSize, solNormal, hitMesh } = handle;
      const hasPhoto = Boolean(neb.photoMap);
      const volOrientations = hasPhoto ? orientations.slice(0, 3) : orientations;
      const volMat = createNebulaMaterial(neb, {
        opacityScale: hasPhoto ? 0.64 : 0.68,
        is3D: true,
      });

      volOrientations.forEach(([rx, ry, rz], idx) => {
        const plane = new THREE.Mesh(planeGeo, volMat);
        plane.rotation.set(rx + neb.seed * 0.1 * idx, ry + neb.seed * 0.2, rz);
        const s = visualSize * (idx === 0 ? 1.0 : 0.85 + 0.1 * (idx % 2));
        plane.scale.setScalar(s);
        plane.renderOrder = 9;
        group.add(plane);
      });

      // Subtle tiny pinpoint stars only inside open clusters (no artificial blobs around gas nebulae)
      if (neb.kind === 'cluster') {
        const rnd = makeRandom(neb.seed * 97 + 13);
        const starCount = 24;
        const starPos = new Float32Array(starCount * 3);
        const starCol = new Float32Array(starCount * 3);
        const c = new THREE.Color();

        for (let i = 0; i < starCount; i++) {
          const u = rnd() * 2 - 1;
          const phi = rnd() * Math.PI * 2;
          const rad = Math.pow(rnd(), 0.7) * visualSize * 0.28;
          const sinT = Math.sqrt(Math.max(0, 1 - u * u));
          starPos[i * 3] = Math.cos(phi) * sinT * rad;
          starPos[i * 3 + 1] = u * rad;
          starPos[i * 3 + 2] = Math.sin(phi) * sinT * rad;
          c.setHSL(0.57 + rnd() * 0.08, 0.45, 0.78 + rnd() * 0.22);
          starCol[i * 3] = c.r;
          starCol[i * 3 + 1] = c.g;
          starCol[i * 3 + 2] = c.b;
        }

        const posAttr = new THREE.InstancedBufferAttribute(starPos, 3);
        const colAttr = new THREE.InstancedBufferAttribute(starCol, 3);
        const starMat = new SpriteNodeMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        starMat.sizeAttenuation = true;
        starMat.positionNode = instancedBufferAttribute(posAttr, 'vec3') as any;
        starMat.scaleNode = vec2(float(visualSize * 0.020), float(visualSize * 0.020));
        const starTexSample = tslTexture(starDotTex, uv());
        starMat.colorNode = (instancedBufferAttribute(colAttr, 'vec3') as any).mul(starTexSample.rgb);
        starMat.opacityNode = starTexSample.a.mul(0.72);
        const internalStars = createInstancedSpriteCloud(starCount, starMat);
        internalStars.frustumCulled = false;
        internalStars.renderOrder = 12;
        group.add(internalStars);
      }

      group.add(hitMesh);
      this.selectableMeshes.push(hitMesh);

      const vrLabel = createVrTagSprite(`${neb.name} (${neb.catalog})`, 'rgba(180, 225, 255, 0.95)');
      vrLabel.position.set(neb.posLy[0], neb.posLy[1] + visualSize * 0.56, neb.posLy[2]);
      vrLabel.scale.multiplyScalar(2.4);
      this.vrLabelsGroup.add(vrLabel);

      handle.volMat = hasPhoto ? volMat : undefined;
      handle.vrLabel = vrLabel;
      this.nebulae3DGroup.add(group);

      // Fixed Sol-aligned real Hubble/JWST/ESO photo slices + sampled 3D gas volume (no camera billboarding!)
      if (neb.photoMap) {
        const solAlignedGroup = new THREE.Group();
        fallbackUp.set(0, 1, 0);
        axisRight.crossVectors(fallbackUp, solNormal).normalize();
        axisUp.crossVectors(solNormal, axisRight).normalize();
        basisMat.makeBasis(axisRight, axisUp, solNormal);
        solAlignedGroup.quaternion.setFromRotationMatrix(basisMat);
        group.add(solAlignedGroup);
        handle.solAlignedGroup = solAlignedGroup;

        void textureCache.load(neb.photoMap, { srgb: true, anisotropy: 4 }, (tex) => {
          handle.baseMap = tex;
          const squash = neb.kind === 'planetary' ? 0.58 : 0.66;

          const stacks: Array<{
            axis: 'x' | 'y' | 'z';
            rx: number;
            ry: number;
            offsetScale: number;
            coreScale: [number, number];
            haloScale: [number, number];
            coreOp: number;
            haloOp: number;
          }> = [
            // Front/back Sol-aligned XY slices (primary full-aspect view)
            {
              axis: 'z',
              rx: 0,
              ry: 0,
              offsetScale: 0.10,
              coreScale: [0.90, 0.90],
              haloScale: [0.94, 0.94],
              coreOp: 0.95,
              haloOp: 0.34,
            },
            // Squashed side-profile YZ slices (fades in smoothly as you orbit 90 deg horizontally)
            {
              axis: 'x',
              rx: 0,
              ry: Math.PI / 2,
              offsetScale: 0.08,
              coreScale: [squash, 0.90],
              haloScale: [squash * 1.04, 0.93],
              coreOp: 0.74,
              haloOp: 0.24,
            },
            // Squashed top/bottom XZ slices (fades in smoothly as you orbit over/under the nebula)
            {
              axis: 'y',
              rx: -Math.PI / 2,
              ry: 0,
              offsetScale: 0.08,
              coreScale: [0.90, squash],
              haloScale: [0.93, squash * 1.04],
              coreOp: 0.74,
              haloOp: 0.24,
            },
          ];

          for (const st of stacks) {
            const slices = [
              { pos: -st.offsetScale * visualSize, depth: -1, sc: st.haloScale, op: st.haloOp },
              { pos: 0, depth: 0, sc: st.coreScale, op: st.coreOp },
              { pos: st.offsetScale * visualSize, depth: 1, sc: st.haloScale, op: st.haloOp },
            ];
            for (const sl of slices) {
              const pMat = createNebulaPhotoMaterial({
                texture: tex,
                is3D: true,
                layerDepth: sl.depth,
                opacityScale: sl.op,
                seed: neb.seed + sl.depth * 3,
              });
              const pMesh = new THREE.Mesh(planeGeo, pMat);
              pMesh.rotation.set(st.rx, st.ry, 0);
              pMesh.position[st.axis] = sl.pos;
              pMesh.scale.set(visualSize * sl.sc[0], visualSize * sl.sc[1], 1);
              pMesh.renderOrder = 11;
              solAlignedGroup.add(pMesh);
              handle.photoMats.push(pMat);
            }
          }

          if (sampleCtx && tex.image) {
            const imgEl = tex.image;
            const canDraw =
              imgEl instanceof HTMLImageElement ||
              imgEl instanceof HTMLCanvasElement ||
              (typeof ImageBitmap !== 'undefined' && imgEl instanceof ImageBitmap);
            if (canDraw) {
              const cloud = this.buildPhotoVolumeCloud(neb, visualSize, imgEl, sampleCanvas, sampleCtx);
              if (cloud) {
                solAlignedGroup.add(cloud.points);
                handle.volumeMat = cloud.material;
              }
            } else if (neb.photoMap) {
              const sampleImg = new Image();
              sampleImg.crossOrigin = 'anonymous';
              sampleImg.onload = () => {
                const cloud = this.buildPhotoVolumeCloud(neb, visualSize, sampleImg, sampleCanvas, sampleCtx);
                if (cloud) {
                  solAlignedGroup.add(cloud.points);
                  handle.volumeMat = cloud.material;
                }
                sampleImg.src = '';
              };
              sampleImg.src = neb.photoMap;
            }
          }
        });
      }
    }
  }

  public initFromCatalog(raw: Float32Array, namedStars: NamedStar[]): void {
    if (this.starPoints3D) return;
    if (!this.initialized) {
      this.pendingRawStars = raw;
      this.pendingNamedStars = namedStars;
      return;
    }
    this.buildStarCatalogMeshes(raw, namedStars);
  }

  private buildStarCatalogMeshes(raw: Float32Array, namedStars: NamedStar[]): void {
    if (this.starPoints3D) return;

    const stride = 7;
    const total = Math.floor(raw.length / stride);
    const positions: number[] = [];
    const absMags: number[] = [];
    const colors: number[] = [];

    for (let i = 0; i < total; i++) {
      const base = i * stride;
      const distPc = raw[base + 5];
      if (!Number.isFinite(distPc) || distPc <= 0 || distPc >= 99_000) continue;

      const xLy = raw[base] * PC_LY;
      const yLy = raw[base + 1] * PC_LY;
      const zLy = raw[base + 2] * PC_LY;
      const appMag = raw[base + 3];
      const ci = raw[base + 4];
      const absMag = appMag - 5 * Math.log10(Math.max(distPc, 0.1) / 10);

      positions.push(xLy, yLy, zLy);
      absMags.push(absMag);

      const [r, g, b] = bvToRgb(ci);
      colors.push(r, g, b);
    }

    const posAttr = new THREE.InstancedBufferAttribute(new Float32Array(positions), 3);
    const magAttr = new THREE.InstancedBufferAttribute(new Float32Array(absMags), 1);
    const colAttr = new THREE.InstancedBufferAttribute(new Float32Array(colors), 3);
    this.starMaterial3D = createStar3DMaterial({
      positions: posAttr,
      absMags: magAttr,
      colors: colAttr,
    });
    this.starPoints3D = createInstancedSpriteCloud(absMags.length, this.starMaterial3D);
    this.starPoints3D.frustumCulled = false;
    this.starPoints3D.renderOrder = 1;
    this.starPoints3D.visible = this.starsVisible;
    this.hotspotsGroup.visible = this.starsVisible;
    this.contentGroup.add(this.starPoints3D);

    // Interactive hotspot markers for landmark stars
    const hitGeo = new THREE.SphereGeometry(1, 10, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const haloTex = createGlowSpriteTex('rgba(255,255,255,0.9)', 'rgba(140,200,255,0.28)');

    for (const s of namedStars) {
      if (!LANDMARK_STAR_NAMES.has(s.name)) continue;
      const posLy = vec3d(s.posPc[0] * PC_LY, s.posPc[1] * PC_LY, s.posPc[2] * PC_LY);
      const labelDe = GERMAN_STAR_NAMES[s.name] ?? s.name;

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(posLy.x, posLy.y, posLy.z);
      const hitRadius = Math.max(2.5, Math.min(24, s.distLy * 0.04));
      hitMesh.scale.setScalar(hitRadius);
      hitMesh.userData.interstellarType = 'star';
      hitMesh.userData.starName = s.name;
      this.hotspotsGroup.add(hitMesh);
      this.selectableMeshes.push(hitMesh);

      const [r, g, b] = bvToRgb(s.ci);
      const marker = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: haloTex,
          color: new THREE.Color(r, g, b),
          transparent: true,
          opacity: 0.32,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      marker.position.set(posLy.x, posLy.y, posLy.z);
      marker.scale.setScalar(hitRadius * 0.85);
      this.hotspotsGroup.add(marker);

      const vrLabel = createVrTagSprite(labelDe);
      vrLabel.position.set(posLy.x, posLy.y + hitRadius * 1.3 + 4, posLy.z);
      vrLabel.scale.multiplyScalar(Math.max(0.5, Math.min(2.2, s.distLy * 0.008)));
      vrLabel.visible = this.vrLabelsVisible;
      this.vrLabelsGroup.add(vrLabel);

      const handle: InterstellarStarHandle = { star: s, posLy, labelDe, hitMesh, vrLabel };
      this.starHandles.push(handle);
      this.starByName.set(s.name, handle);
    }
  }

  public prewarmHeroTextures(phase: 'nebulae' | 'galactic' | 'deepfield'): void {
    this.ensureInitialized();
    if (phase === 'nebulae') {
      for (const h of this.nebulaHandles) {
        if (h.heroUrl && !h.heroRequested && ['orion', 'carina', 'eagle'].includes(h.nebula.id)) {
          h.heroRequested = true;
          const reqUrl = h.heroUrl;
          void textureCache
            .acquireHero(reqUrl, { srgb: true, anisotropy: 8 })
            .then((tex) => {
              if (!h.heroRequested) {
                textureCache.releaseHero(reqUrl);
                return;
              }
              h.heroTex = tex;
              for (const m of h.photoMats) m.uniforms.uDetailMap.value = tex;
            })
            .catch(() => {
              h.heroRequested = false;
            });
        }
      }
    } else if (phase === 'galactic') {
      this.milkyWay3D.prewarmHeroAssets();
    } else if (phase === 'deepfield') {
      this.cosmicWebScene.prewarmHeroAssets();
    }
  }

  public setNebulaeVisible(v: boolean): void {
    this.nebulaeVisible = v;
    this.nebulae3DGroup.visible = v;
  }

  public setGridVisible(v: boolean): void {
    this.gridVisible = v;
    this.gridGroup.visible = v;
    this.extragalacticScene.setGridVisible(v);
    this.cosmicWebScene.setGridVisible(v);
  }

  public setStarsVisible(v: boolean): void {
    this.starsVisible = v;
    if (this.starPoints3D) this.starPoints3D.visible = v;
    this.hotspotsGroup.visible = v;
  }

  public setMilkyWayVisible(v: boolean): void {
    this.milkyWay3D.setVisible(v);
    this.extragalacticScene.setVisible(v);
    this.cosmicWebScene.setVisible(v);
  }

  public setMilkyWayBrightness(val: number): void {
    this.milkyWay3D.setBrightness(val);
    this.extragalacticScene.setBrightness(val);
    this.cosmicWebScene.setBrightness(val);
  }

  public setXrMode(inXr: boolean): void {
    this.vrLabelsVisible = inXr;
    this.milkyWay3D.setXrMode(inXr);
    this.extragalacticScene.setXrMode(inXr);
    this.cosmicWebScene.setXrMode(inXr);
    this.exoticStarsLayer.setXrMode(inXr);
    this.deepSkySculpturesLayer.setXrMode(inXr);
    this.extremeCosmosLayer.setXrMode(inXr);
    if (this.starMaterial3D) {
      this.starMaterial3D.uniforms.uPixelRatio.value = inXr ? 1.0 : Math.min(window.devicePixelRatio, 2);
      this.starMaterial3D.uniforms.uSizeScale.value = inXr ? 1.3 : 1.0;
    }
    (this.solHitMesh?.userData.vrLabel as THREE.Sprite | undefined) &&
      ((this.solHitMesh!.userData.vrLabel as THREE.Sprite).visible = inXr);
    for (const s of this.starHandles) {
      if (s.vrLabel) s.vrLabel.visible = inXr;
    }
    for (const n of this.nebulaHandles) {
      if (n.vrLabel) n.vrLabel.visible = inXr;
    }
  }

  public setEntryFade(fade: number): void {
    this.entryFade = Math.max(0, Math.min(1, fade));
  }

  public setOrigin(posLy: Vec3D): void {
    this.originLy.x = posLy.x;
    this.originLy.y = posLy.y;
    this.originLy.z = posLy.z;
    this.contentGroup.position.set(-posLy.x, -posLy.y, -posLy.z);
  }

  public update(elapsedSec: number, cameraWorldPos: THREE.Vector3, viewportHeight = window.innerHeight): void {
    if (!this.root.visible) return;
    if (!this.initialized) this.ensureInitialized();
    const distSol = cameraWorldPos.length();
    this.nebulae3DGroup.visible = this.nebulaeVisible && distSol < 38_000;
    this.gridGroup.visible = this.gridVisible && distSol <= 400_000;
    if (this.gridGroup.visible) {
      for (const child of this.gridGroup.children) {
        if (
          (child instanceof THREE.Line || child instanceof THREE.LineSegments) &&
          child.material instanceof THREE.LineBasicMaterial
        ) {
          const baseOp = (child.material.userData.baseOpacity as number | undefined) ?? 0.18;
          child.material.opacity = baseOp * this.entryFade;
        }
      }
    }
    if (this.starPoints3D) this.starPoints3D.visible = this.starsVisible && distSol < 30_000;
    this.hotspotsGroup.visible = this.starsVisible && distSol < 25_000;

    if (this.starMaterial3D && this.starPoints3D?.visible) {
      const hygt = Math.max(0, Math.min(1, (distSol - 5_000) / (28_000 - 5_000)));
      const farFade = 1 - hygt * hygt * (3 - 2 * hygt);
      this.starMaterial3D.uniforms.uOpacity.value = farFade * (0.52 + 0.48 * this.entryFade);
    }
    const solVis = computeSolBeaconVisuals(distSol, this.entryFade);
    this.solBeaconGroup.visible = solVis.visible;
    this.solBeaconGroup.scale.setScalar(1);
    if (this.solGlowSprite) this.solGlowSprite.scale.setScalar(solVis.spriteScale);
    if (this.solGlowMat) this.solGlowMat.opacity = solVis.glowOpacity;
    if (this.solHitMesh) this.solHitMesh.scale.setScalar(solVis.hitScale);

    this.vrLabelsGroup.visible = this.vrLabelsVisible && distSol <= 180_000;
    if (this.vrLabelsGroup.visible) {
      const solVr = this.solHitMesh?.userData.vrLabel as THREE.Sprite | undefined;
      if (solVr) {
        solVr.visible = shouldShowInterstellarLabel({ kind: 'sol', camDistSol: distSol, distObj: distSol });
      }
      const showStarVr = shouldShowInterstellarLabel({ kind: 'star', camDistSol: distSol, distObj: distSol });
      for (const s of this.starHandles) {
        if (s.vrLabel) s.vrLabel.visible = showStarVr;
      }
      const showNebVr =
        this.nebulaeVisible &&
        shouldShowInterstellarLabel({ kind: 'nebula', camDistSol: distSol, distObj: distSol });
      for (const n of this.nebulaHandles) {
        if (n.vrLabel) n.vrLabel.visible = showNebVr;
      }
    }

    this.milkyWay3D.update(elapsedSec, cameraWorldPos, viewportHeight);
    this.extragalacticScene.update(elapsedSec, cameraWorldPos, viewportHeight);
    this.exoticStarsLayer.update(elapsedSec, cameraWorldPos, distSol);
    this.deepSkySculpturesLayer.update(elapsedSec, cameraWorldPos, distSol, viewportHeight);
    this.extremeCosmosLayer.update(elapsedSec, cameraWorldPos, distSol, viewportHeight);
    if (distSol > 8_000_000) {
      this.cosmicWebScene.update(cameraWorldPos, viewportHeight);
    } else {
      this.cosmicWebScene.root.visible = false;
    }

    if (this.nebulae3DGroup.visible) {
      for (const h of this.nebulaHandles) {
        const vx = cameraWorldPos.x - (h.posLy.x - this.originLy.x);
        const vy = cameraWorldPos.y - (h.posLy.y - this.originLy.y);
        const vz = cameraWorldPos.z - (h.posLy.z - this.originLy.z);
        const len = Math.hypot(vx, vy, vz) || 1;
        if (h.solAlignedGroup) {
          h.solAlignedGroup.visible = len < 12.0 * h.visualSize;
        }

        // Proximity-based on-demand 4K hero nebula LOD (warms early & blends smoothly)
        if (h.heroUrl && h.photoMats.length > 0) {
          if (len < 6.0 * h.visualSize) {
            if (!h.heroRequested) {
              h.heroRequested = true;
              const reqUrl = h.heroUrl;
              void textureCache.acquireHero(reqUrl, { srgb: true, anisotropy: 8 }).then((tex) => {
                if (!h.heroRequested) {
                  textureCache.releaseHero(reqUrl);
                  return;
                }
                h.heroTex = tex;
                for (const m of h.photoMats) {
                  m.uniforms.uDetailMap.value = tex;
                }
              }).catch(() => {
                h.heroRequested = false;
              });
            }
            if (h.heroTex) {
              h.heroMix = Math.min(1, h.heroMix + 0.035);
              for (const m of h.photoMats) m.uniforms.uDetailMix.value = h.heroMix;
            }
          } else if (len > 8.2 * h.visualSize && (h.heroRequested || h.heroMix > 0)) {
            if (h.heroMix > 0.01) {
              h.heroMix = Math.max(0, h.heroMix - 0.05);
              for (const m of h.photoMats) m.uniforms.uDetailMix.value = h.heroMix;
            } else {
              h.heroMix = 0;
              if (h.heroRequested) {
                h.heroRequested = false;
                h.heroTex = null;
                for (const m of h.photoMats) {
                  m.uniforms.uDetailMix.value = 0;
                  if (h.baseMap) m.uniforms.uDetailMap.value = h.baseMap;
                }
                textureCache.releaseHero(h.heroUrl);
              }
            }
          }
        }

        if (!h.volumeMat && !h.volMat) continue;
        const ndotv = Math.abs(
          (vx * h.solNormal.x + vy * h.solNormal.y + vz * h.solNormal.z) / len
        );
        const t = Math.max(0, Math.min(1, (ndotv - 0.22) / (0.72 - 0.22)));
        const photoWeight = t * t * (3 - 2 * t);

        if (h.volumeMat) {
          h.volumeMat.uniforms.uViewportHeight.value = viewportHeight;
          h.volumeMat.uniforms.uOpacity.value = 0.94 - 0.36 * photoWeight;
        }
        if (h.volMat) {
          h.volMat.uniforms.uOpacity.value = 0.58 - 0.36 * photoWeight;
        }
      }
    }

    // Gentle breathing pulse on Sol beacon ring when viewed from deep Milky Way distances
    if (this.solPulseRing) {
      this.solPulseRing.visible = solVis.ringVisible;
      if (solVis.ringVisible) {
        const phase = (elapsedSec * 0.36) % 1;
        this.solPulseRing.scale.setScalar(solVis.ringBaseScale * (0.9 + phase * 1.9));
        (this.solPulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * solVis.ringMaxOpacity;
      }
    }
  }
}
