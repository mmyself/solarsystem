import * as THREE from 'three';
import { raDecToSceneDir } from '../data/nebulaeData.ts';
import { makeRandom } from './proceduralTextures.ts';

export const OBSERVABLE_UNIVERSE_RADIUS_LY = 46_500_000_000;

export type MacroStructureId =
  | 'virgo'
  | 'laniakea'
  | 'perseus-pisces'
  | 'coma'
  | 'shapley'
  | 'sloan-wall';

export interface MacroStructureDef {
  id: MacroStructureId;
  name: string;
  shortLabel: string;
  subtitle: string;
  description: string;
  distLy: number;
  radiusLy: number;
  raHours: number;
  decDeg: number;
  dir: [number, number, number];
  posLy: THREE.Vector3;
}

function makeMacro(
  id: MacroStructureId,
  name: string,
  shortLabel: string,
  subtitle: string,
  description: string,
  raHours: number,
  decDeg: number,
  distLy: number,
  radiusLy: number
): MacroStructureDef {
  const dir = raDecToSceneDir(raHours, decDeg);
  return {
    id,
    name,
    shortLabel,
    subtitle,
    description,
    distLy,
    radiusLy,
    raHours,
    decDeg,
    dir,
    posLy: new THREE.Vector3(dir[0] * distLy, dir[1] * distLy, dir[2] * distLy),
  };
}

export const MACRO_STRUCTURES: Record<MacroStructureId, MacroStructureDef> = {
  virgo: makeMacro(
    'virgo',
    'Virgo-Galaxienhaufen',
    'Virgo',
    'Zentrum unseres lokalen Superhaufens · ~2.000 Galaxien',
    'Massiver Galaxienhaufen im Sternbild Jungfrau rund um die Riesengalaxie M87 – gravitativer Kern des Virgo-Superhaufens.',
    12.45,
    12.72,
    53_800_000,
    7_500_000
  ),
  laniakea: makeMacro(
    'laniakea',
    'Laniakea-Superhaufen',
    'Laniakea',
    'Unsere galaktische Heimat-Strömung · ~100.000 Galaxien',
    'Riesiges kosmisches Einzugsgebiet („Unermesslicher Himmel“), in dessen gravitativen Strömen unsere Milchstraße, Virgo und der Große Attraktor fließen.',
    16.25,
    -60.83,
    215_000_000,
    180_000_000
  ),
  'perseus-pisces': makeMacro(
    'perseus-pisces',
    'Perseus-Pisces-Superhaufen',
    'Perseus-Pisces',
    'Dichtes Galaxien-Filament (~300 Mio. Lj Länge)',
    'Eines der markantesten benachbarten Galaxien-Filamente gegenüber dem Laniakea-Becken, direkt sichtbar im realen 2MRS-Katalog.',
    2.65,
    41.5,
    245_000_000,
    90_000_000
  ),
  coma: makeMacro(
    'coma',
    'Coma-Galaxienhaufen (Abell 1656)',
    'Coma',
    'Reicher Galaxienhaufen · > 1.000 große Galaxien',
    'Dicht gepackter, von Riesengalaxien dominierter Haufen am Knotenpunkt großer Filamente („Kopf“ der Großen Mauer CfA2).',
    12.99,
    27.98,
    321_000_000,
    18_000_000
  ),
  shapley: makeMacro(
    'shapley',
    'Shapley-Superhaufen',
    'Shapley',
    'Größte Massenkonzentration im lokalen Universum',
    'Extrem massereiche Ansammlung von über zwei Dutzend Galaxienhaufen hinter dem Großen Attraktor – dominanter Zugpunkt der lokalen kosmischen Strömung.',
    13.48,
    -31.0,
    650_000_000,
    95_000_000
  ),
  'sloan-wall': makeMacro(
    'sloan-wall',
    'Sloan Great Wall',
    'Sloan Wall',
    'Gigantische Galaxien-Mauer (~1,38 Mrd. Lj)',
    'Eine der größten bekannten Superstrukturen aus vernetzten Galaxien-Filamenten im lokalen kosmischen Schaum.',
    12.0,
    0.0,
    1_050_000_000,
    260_000_000
  ),
};

export const MACRO_STRUCTURE_LIST: MacroStructureDef[] = Object.values(MACRO_STRUCTURES);

export interface CosmicWebGeometryData {
  galaxyPositions: Float32Array;
  galaxyColors: Float32Array;
  galaxySizes: Float32Array;
  galaxyAlphas: Float32Array;
  puffPositions: Float32Array;
  puffColors: Float32Array;
  puffSizes: Float32Array;
  puffAlphas: Float32Array;
  puffSeeds: Float32Array;
  puffElongs: Float32Array;
  skeletonPositions: Float32Array;
}

interface WebNode {
  x: number;
  y: number;
  z: number;
  r: number;
  tier: 0 | 1 | 2;
  richness: number;
}

interface WebEdge {
  a: number;
  b: number;
  len: number;
  tier: 0 | 1 | 2;
  bx: number;
  by: number;
  bz: number;
}

function gaussian(rnd: () => number): number {
  const u1 = Math.max(1e-7, rnd());
  const u2 = rnd() * Math.PI * 2;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(u2);
}

function sampleJitteredGrid(
  nodes: WebNode[],
  minR: number,
  maxR: number,
  cellSize: number,
  jitter: number,
  tier: 0 | 1 | 2,
  minSpacing: number,
  rnd: () => number
): void {
  const halfSteps = Math.ceil(maxR / cellSize);
  const minR2 = minR * minR;
  const maxR2 = maxR * maxR;
  const minSp2 = minSpacing * minSpacing;

  for (let gx = -halfSteps; gx <= halfSteps; gx++) {
    for (let gy = -halfSteps; gy <= halfSteps; gy++) {
      for (let gz = -halfSteps; gz <= halfSteps; gz++) {
        const px = (gx + (rnd() - 0.5) * 2 * jitter) * cellSize;
        const py = (gy + (rnd() - 0.5) * 2 * jitter) * cellSize;
        const pz = (gz + (rnd() - 0.5) * 2 * jitter) * cellSize;
        const r2 = px * px + py * py + pz * pz;
        if (r2 < minR2 || r2 > maxR2) continue;

        let tooClose = false;
        for (let k = 0; k < nodes.length; k++) {
          const n = nodes[k];
          const dx = n.x - px;
          const dy = n.y - py;
          const dz = n.z - pz;
          if (dx * dx + dy * dy + dz * dz < minSp2) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        nodes.push({
          x: px,
          y: py,
          z: pz,
          r: Math.sqrt(r2),
          tier,
          richness: 0.65 + rnd() * 0.75,
        });
      }
    }
  }
}

export function generateCosmicWebGeometry(seed = 202612): CosmicWebGeometryData {
  const rnd = makeRandom(seed);
  const nodes: WebNode[] = [];

  // Anchor Tier-0 inner foam directly onto real observed superclusters
  for (const ms of MACRO_STRUCTURE_LIST) {
    nodes.push({
      x: ms.posLy.x,
      y: ms.posLy.y,
      z: ms.posLy.z,
      r: ms.distLy,
      tier: 0,
      richness: ms.id === 'shapley' || ms.id === 'laniakea' ? 1.55 : 1.25,
    });
  }

  // Tier A: Local-to-1B-Lj transition web surrounding 2MRS real galaxy distribution (leaves clear central zone inside 180M Lj)
  sampleJitteredGrid(nodes, 240_000_000, 2_400_000_000, 740_000_000, 0.42, 0, 240_000_000, rnd);

  // Tier B: Deep Voronoi Cosmic Web / Foam (2.1 Mrd. – 14.5 Mrd. Lj)
  sampleJitteredGrid(nodes, 2_100_000_000, 14_500_000_000, 3_600_000_000, 0.44, 1, 1_300_000_000, rnd);

  // Tier C: Outer Observable Universe Foam extending toward the 46.5 Mrd. Lj CMB horizon
  sampleJitteredGrid(nodes, 13_500_000_000, 39_500_000_000, 10_800_000_000, 0.43, 2, 4_200_000_000, rnd);

  // Build pruned Gabriel-like filament network (connecting nearest neighbors while preserving true cosmic voids)
  const edges: WebEdge[] = [];
  const adj: number[][] = Array.from({ length: nodes.length }, () => []);
  const edgeKeys = new Set<string>();
  const neighborPairs: Array<{ idx: number; d2: number }> = [];

  for (let i = 0; i < nodes.length; i++) {
    const ni = nodes[i];
    neighborPairs.length = 0;
    const maxEdgeLen = ni.tier === 0 ? 1_450_000_000 : ni.tier === 1 ? 6_800_000_000 : 19_000_000_000;
    const maxEdgeLen2 = maxEdgeLen * maxEdgeLen;

    for (let j = 0; j < nodes.length; j++) {
      if (i === j) continue;
      const nj = nodes[j];
      const dx = nj.x - ni.x;
      const dy = nj.y - ni.y;
      const dz = nj.z - ni.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= maxEdgeLen2) {
        neighborPairs.push({ idx: j, d2 });
      }
    }
    neighborPairs.sort((a, b) => a.d2 - b.d2);

    let linked = 0;
    const targetLinks = ni.tier === 0 ? 5 : ni.tier === 1 ? 5 : 4;

    for (let nIdx = 0; nIdx < Math.min(14, neighborPairs.length) && linked < targetLinks; nIdx++) {
      const j = neighborPairs[nIdx].idx;
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (edgeKeys.has(key)) {
        linked++;
        continue;
      }

      const nj = nodes[j];
      const mx = 0.5 * (ni.x + nj.x);
      const my = 0.5 * (ni.y + nj.y);
      const mz = 0.5 * (ni.z + nj.z);
      const rad2 = neighborPairs[nIdx].d2 * 0.21; // Gabriel exclusion (~0.92 * half-length)^2

      let occluded = false;
      for (let m = 0; m < Math.min(18, neighborPairs.length); m++) {
        const k = neighborPairs[m].idx;
        if (k === j) continue;
        const nk = nodes[k];
        const kx = nk.x - mx;
        const ky = nk.y - my;
        const kz = nk.z - mz;
        if (kx * kx + ky * ky + kz * kz < rad2) {
          occluded = true;
          break;
        }
      }
      if (occluded) continue;

      edgeKeys.add(key);
      linked++;

      const len = Math.sqrt(neighborPairs[nIdx].d2);
      // Organic curved filament midpoint displacement perpendicular to segment
      const ux = (nj.x - ni.x) / (len || 1);
      const uy = (nj.y - ni.y) / (len || 1);
      const uz = (nj.z - ni.z) / (len || 1);
      const rx = Math.abs(uy) < 0.85 ? 0 : 1;
      const ry = Math.abs(uy) < 0.85 ? 1 : 0;
      const rz = 0;
      let px = uy * rz - uz * ry;
      let py = uz * rx - ux * rz;
      let pz = ux * ry - uy * rx;
      const plen = Math.hypot(px, py, pz) || 1;
      px /= plen;
      py /= plen;
      pz /= plen;
      const qx = uy * pz - uz * py;
      const qy = uz * px - ux * pz;
      const qz = ux * py - uy * px;
      const bendA = (rnd() - 0.5) * len * 0.26;
      const bendB = (rnd() - 0.5) * len * 0.26;

      edges.push({
        a: i,
        b: j,
        len,
        tier: Math.max(ni.tier, nj.tier) as 0 | 1 | 2,
        bx: mx + px * bendA + qx * bendB,
        by: my + py * bendA + qy * bendB,
        bz: mz + pz * bendA + qz * bendB,
      });
      adj[i].push(j);
      adj[j].push(i);
    }
  }

  // Spine & macro-cluster edge lookup so real superclusters receive converging filaments
  const macroCount = MACRO_STRUCTURE_LIST.length;
  const macroEdges = edges.filter((e) => e.a < macroCount || e.b < macroCount);
  const macroEdgeList = macroEdges.length > 0 ? macroEdges : edges;
  const tier1Edges = edges.filter((e) => e.tier === 1);
  const tier1EdgeList = tier1Edges.length > 0 ? tier1Edges : edges;
  const edgesByMacro: WebEdge[][] = Array.from({ length: macroCount }, (_, mIdx) => {
    const list = edges.filter((e) => e.a === mIdx || e.b === mIdx);
    return list.length > 0 ? list : macroEdgeList;
  });

  const MACRO_PROFILES: Record<
    MacroStructureId,
    { galaxies: number; puffs: number; coreR: number; haloR: number; subClumps: number }
  > = {
    laniakea: {
      galaxies: 2_500,
      puffs: 230,
      coreR: 52_000_000,
      haloR: 175_000_000,
      subClumps: 5,
    },
    shapley: {
      galaxies: 2_000,
      puffs: 190,
      coreR: 48_000_000,
      haloR: 135_000_000,
      subClumps: 4,
    },
    coma: {
      galaxies: 1_600,
      puffs: 160,
      coreR: 34_000_000,
      haloR: 95_000_000,
      subClumps: 3,
    },
    virgo: {
      galaxies: 1_050,
      puffs: 115,
      coreR: 18_000_000,
      haloR: 52_000_000,
      subClumps: 2,
    },
    'perseus-pisces': {
      galaxies: 1_050,
      puffs: 125,
      coreR: 42_000_000,
      haloR: 120_000_000,
      subClumps: 3,
    },
    'sloan-wall': {
      galaxies: 1_000,
      puffs: 140,
      coreR: 75_000_000,
      haloR: 250_000_000,
      subClumps: 5,
    },
  };

  interface MacroClusterPlan {
    ms: MacroStructureDef;
    prof: { galaxies: number; puffs: number; coreR: number; haloR: number; subClumps: number };
    clumps: Array<{ x: number; y: number; z: number }>;
    inflowDirs: Array<{ dx: number; dy: number; dz: number; px: number; py: number; pz: number }>;
  }

  const macroPlans: MacroClusterPlan[] = MACRO_STRUCTURE_LIST.map((ms, mIdx) => {
    const prof = MACRO_PROFILES[ms.id];
    const attached = edgesByMacro[mIdx];
    const inflowDirs = attached.map((ed) => {
      const na = nodes[ed.a];
      const nb = nodes[ed.b];
      const other = ed.a === mIdx ? nb : na;
      let dx = other.x - ms.posLy.x;
      let dy = other.y - ms.posLy.y;
      let dz = other.z - ms.posLy.z;
      const dLen = Math.hypot(dx, dy, dz) || 1;
      dx /= dLen;
      dy /= dLen;
      dz /= dLen;
      let px = dy * 0 - dz * 1;
      let py = dz * 0 - dx * 0;
      let pz = dx * 1 - dy * 0;
      if (Math.hypot(px, py, pz) < 0.15) {
        px = dy * 1 - dz * 0;
        py = dz * 0 - dx * 1;
        pz = dx * 0 - dy * 0;
      }
      const pLen = Math.hypot(px, py, pz) || 1;
      return { dx, dy, dz, px: px / pLen, py: py / pLen, pz: pz / pLen };
    });

    const clumps: Array<{ x: number; y: number; z: number }> = [
      { x: ms.posLy.x, y: ms.posLy.y, z: ms.posLy.z },
    ];
    for (let c = 1; c < prof.subClumps; c++) {
      const flow = inflowDirs[(c - 1) % inflowDirs.length];
      const along = (0.28 + rnd() * 0.36) * prof.haloR;
      const spread = prof.haloR * 0.24;
      clumps.push({
        x: ms.posLy.x + flow.dx * along + gaussian(rnd) * spread,
        y: ms.posLy.y + flow.dy * along + gaussian(rnd) * spread * 0.72,
        z: ms.posLy.z + flow.dz * along + gaussian(rnd) * spread,
      });
    }
    return { ms, prof, clumps, inflowDirs };
  });

  // Allocate batched buffers
  const GALAXY_COUNT = 72_000;
  const PUFF_COUNT = 12_000;

  const galaxyPositions = new Float32Array(GALAXY_COUNT * 3);
  const galaxyColors = new Float32Array(GALAXY_COUNT * 3);
  const galaxySizes = new Float32Array(GALAXY_COUNT);
  const galaxyAlphas = new Float32Array(GALAXY_COUNT);

  const puffPositions = new Float32Array(PUFF_COUNT * 3);
  const puffColors = new Float32Array(PUFF_COUNT * 3);
  const puffSizes = new Float32Array(PUFF_COUNT);
  const puffAlphas = new Float32Array(PUFF_COUNT);
  const puffSeeds = new Float32Array(PUFF_COUNT);
  const puffElongs = new Float32Array(PUFF_COUNT);

  const edgeCount = Math.max(1, edges.length);
  const nodeCount = Math.max(1, nodes.length);

  // Precompute satellite sub-clumps and richness-weighted CDF for every Voronoi hub across the sky
  const nodeSubClumps: Array<Array<{ x: number; y: number; z: number }>> = new Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    const nd = nodes[i];
    const tierHaloR = nd.tier === 0 ? 70_000_000 : nd.tier === 1 ? 310_000_000 : 820_000_000;
    const scList: Array<{ x: number; y: number; z: number }> = [{ x: nd.x, y: nd.y, z: nd.z }];
    const nbrs = adj[i];
    const lobeCount = nd.richness > 1.05 ? 2 : 1;
    for (let l = 0; l < lobeCount; l++) {
      let dx: number;
      let dy: number;
      let dz: number;
      if (nbrs.length > 0) {
        const nb = nodes[nbrs[l % nbrs.length]];
        dx = nb.x - nd.x;
        dy = nb.y - nd.y;
        dz = nb.z - nd.z;
        const dLen = Math.hypot(dx, dy, dz) || 1;
        dx /= dLen;
        dy /= dLen;
        dz /= dLen;
      } else {
        const th = rnd() * Math.PI * 2;
        const cs = 2 * rnd() - 1;
        const sn = Math.sqrt(Math.max(0, 1 - cs * cs));
        dx = sn * Math.cos(th);
        dy = cs;
        dz = sn * Math.sin(th);
      }
      const distLobe = (0.26 + rnd() * 0.26) * tierHaloR;
      const sideJit = tierHaloR * 0.14;
      scList.push({
        x: nd.x + dx * distLobe + gaussian(rnd) * sideJit,
        y: nd.y + dy * distLobe + gaussian(rnd) * sideJit,
        z: nd.z + dz * distLobe + gaussian(rnd) * sideJit,
      });
    }
    nodeSubClumps[i] = scList;
  }

  const bgStart = macroCount;
  const bgCount = Math.max(1, nodeCount - bgStart);
  const bgCdf = new Float64Array(bgCount);
  let cdfAcc = 0;
  for (let i = 0; i < bgCount; i++) {
    const nd = nodes[bgStart + i];
    const tierW = nd.tier === 1 ? 1.75 : nd.tier === 2 ? 1.50 : 1.05;
    cdfAcc += Math.pow(nd.richness, 1.55) * tierW;
    bgCdf[i] = cdfAcc;
  }
  const pickRichBgNode = (): number => {
    if (nodeCount <= bgStart) return Math.floor(rnd() * nodeCount);
    if (rnd() < 0.04) return Math.floor(rnd() * macroCount);
    const target = rnd() * cdfAcc;
    let lo = 0;
    let hi = bgCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bgCdf[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return bgStart + lo;
  };

  // 1. Populate dense multi-subcluster & watershed galaxy distributions for real observed superclusters (0..9199)
  let gCursor = 0;
  for (const plan of macroPlans) {
    const { ms, prof, clumps, inflowDirs } = plan;
    const compactDamp = ms.id === 'virgo' ? 0.65 : 1.0;
    for (let k = 0; k < prof.galaxies && gCursor < GALAXY_COUNT; k++) {
      const pop = rnd();
      let x: number;
      let y: number;
      let z: number;
      let r: number;
      let g: number;
      let b: number;
      let size: number;
      let alpha: number;

      if (pop < 0.45) {
        // Steep NFW/King gravitational core around central cluster
        const radial = Math.pow(rnd(), 2.35) * prof.coreR;
        const th = rnd() * Math.PI * 2;
        const cs = 2 * rnd() - 1;
        const sn = Math.sqrt(Math.max(0, 1 - cs * cs));
        x = ms.posLy.x + sn * Math.cos(th) * radial;
        y = ms.posLy.y + cs * radial * 0.86;
        z = ms.posLy.z + sn * Math.sin(th) * radial;
        r = 0.96 + rnd() * 0.04;
        g = 0.74 + rnd() * 0.14;
        b = 0.46 + rnd() * 0.22;
        size = 13_000_000 + rnd() * 14_000_000;
        alpha = (0.36 + rnd() * 0.22) * compactDamp;
      } else if (pop < 0.80) {
        // Rich sub-cluster knots tracing basins and Great Wall filaments
        const cIdx = clumps.length > 1 ? 1 + Math.floor(rnd() * (clumps.length - 1)) : 0;
        const clump = clumps[cIdx];
        const radial = Math.pow(rnd(), 1.85) * (prof.coreR * 0.72);
        const th = rnd() * Math.PI * 2;
        const cs = 2 * rnd() - 1;
        const sn = Math.sqrt(Math.max(0, 1 - cs * cs));
        x = clump.x + sn * Math.cos(th) * radial;
        y = clump.y + cs * radial * 0.86;
        z = clump.z + sn * Math.sin(th) * radial;
        r = 0.92 + rnd() * 0.08;
        g = 0.68 + rnd() * 0.16;
        b = 0.40 + rnd() * 0.24;
        size = 11_000_000 + rnd() * 12_000_000;
        alpha = (0.35 + rnd() * 0.20) * compactDamp;
      } else {
        // Curved watershed & filament inflow streams converging toward cluster center
        const flow = inflowDirs[Math.floor(rnd() * inflowDirs.length)];
        const t = rnd();
        const distAlong = prof.coreR * 0.4 + t * (prof.haloR - prof.coreR * 0.4);
        const arch = Math.sin(t * Math.PI) * prof.haloR * 0.16 * (rnd() - 0.5) * 2;
        const jit = prof.coreR * (0.18 + 0.35 * t);
        x = ms.posLy.x + flow.dx * distAlong + flow.px * arch + gaussian(rnd) * jit;
        y = ms.posLy.y + flow.dy * distAlong + flow.py * arch + gaussian(rnd) * jit;
        z = ms.posLy.z + flow.dz * distAlong + flow.pz * arch + gaussian(rnd) * jit;
        const coreBlend = Math.pow(1 - t, 1.3);
        r = 0.68 + 0.30 * coreBlend;
        g = 0.80 - 0.02 * coreBlend;
        b = 1.0 - 0.48 * coreBlend;
        size = 10_000_000 + rnd() * 11_000_000;
        alpha = (0.36 + rnd() * 0.20) * compactDamp;
      }

      galaxyPositions[gCursor * 3] = x;
      galaxyPositions[gCursor * 3 + 1] = y;
      galaxyPositions[gCursor * 3 + 2] = z;
      galaxyColors[gCursor * 3] = r;
      galaxyColors[gCursor * 3 + 1] = g;
      galaxyColors[gCursor * 3 + 2] = b;
      galaxySizes[gCursor] = size;
      galaxyAlphas[gCursor] = alpha;
      gCursor++;
    }
  }

  // 2. Populate remaining Cosmic Web galaxies across Voronoi knots, converging filaments & void walls
  for (let i = gCursor; i < GALAXY_COUNT; i++) {
    const mode = rnd();
    let x: number;
    let y: number;
    let z: number;
    let r = 1.0;
    let g = 1.0;
    let b = 1.0;
    let size = 1.0;
    let alpha = 0.7;
    let tier: 0 | 1 | 2 = 1;

    if (mode < 0.30) {
      // Multi-subcluster golden-amber Voronoi supercluster hubs across the entire Cosmic Web
      const nIdx = pickRichBgNode();
      const node = nodes[nIdx];
      const scList = nodeSubClumps[nIdx];
      tier = node.tier;
      const knotR =
        tier === 0 ? 55_000_000 : tier === 1 ? 260_000_000 : 720_000_000;
      const subMode = rnd();
      const anchor =
        subMode < 0.56 || scList.length <= 1
          ? node
          : scList[1 + Math.floor(rnd() * (scList.length - 1))];
      const radial =
        subMode < 0.56
          ? Math.pow(rnd(), 2.25) * knotR * (0.65 + 0.45 * node.richness)
          : Math.pow(rnd(), 1.85) * knotR * 0.55;
      const th = rnd() * Math.PI * 2;
      const cs = 2 * rnd() - 1;
      const sn = Math.sqrt(Math.max(0, 1 - cs * cs));
      x = anchor.x + sn * Math.cos(th) * radial;
      y = anchor.y + cs * radial * 0.85;
      z = anchor.z + sn * Math.sin(th) * radial;

      const warmMix = 0.35 + rnd() * 0.65;
      r = 0.94 + 0.06 * warmMix;
      g = 0.72 + 0.16 * warmMix;
      b = 0.42 + 0.26 * (1 - warmMix);
      size = (tier === 0 ? 15_000_000 : tier === 1 ? 68_000_000 : 178_000_000) * (0.72 + rnd() * 0.72);
      alpha = tier === 2 ? 0.78 + rnd() * 0.22 : 0.82 + rnd() * 0.18;
    } else if (mode < 0.91) {
      // Crisp curved Cosmic Web filament bridges framing dark cosmic voids (3% macro + 27% Tier-1 mid-foam boost)
      const edgeRoll = rnd();
      const ed =
        edgeRoll < 0.03
          ? macroEdgeList[Math.floor(rnd() * macroEdgeList.length)]
          : edgeRoll < 0.30
            ? tier1EdgeList[Math.floor(rnd() * tier1EdgeList.length)]
            : edges[Math.floor(rnd() * edgeCount)];
      tier = ed.tier;
      const na = nodes[ed.a];
      const nb = nodes[ed.b];
      const t = rnd();
      const inv = 1 - t;
      const cx = inv * inv * na.x + 2 * inv * t * ed.bx + t * t * nb.x;
      const cy = inv * inv * na.y + 2 * inv * t * ed.by + t * t * nb.y;
      const cz = inv * inv * na.z + 2 * inv * t * ed.bz + t * t * nb.z;

      const spread = ed.len * (0.028 + 0.038 * (1 - Math.abs(t - 0.5) * 2) * 0.4);
      x = cx + gaussian(rnd) * spread;
      y = cy + gaussian(rnd) * spread;
      z = cz + gaussian(rnd) * spread;

      const endFocus = Math.pow(Math.abs(t - 0.5) * 2, 1.35);
      r = 0.46 + 0.48 * endFocus + rnd() * 0.06;
      g = 0.66 + 0.18 * endFocus + rnd() * 0.08;
      b = 0.98 - 0.30 * endFocus;
      size = (tier === 0 ? 11_000_000 : tier === 1 ? 54_000_000 : 142_000_000) * (0.65 + rnd() * 0.72);
      alpha = (tier === 2 ? 0.74 : 0.86) * (0.72 + 0.28 * rnd());
    } else {
      // Delicate filament wall / sheet galaxies framing dark voids
      const e1 = edges[Math.floor(rnd() * edgeCount)];
      const va = nodes[e1.a];
      const vb = nodes[e1.b];
      const nbrs = adj[e1.a];
      const cIdx = nbrs.length >= 2 ? nbrs[Math.floor(rnd() * nbrs.length)] : e1.b;
      const vc = nodes[cIdx === e1.a ? e1.b : cIdx];
      const u = Math.pow(rnd(), 0.9) * 0.78;
      const v = rnd() * (1 - u) * 0.72;
      tier = e1.tier;
      const w = 1 - u - v;
      x = w * va.x + u * vb.x + v * vc.x + gaussian(rnd) * e1.len * 0.055;
      y = w * va.y + u * vb.y + v * vc.y + gaussian(rnd) * e1.len * 0.055;
      z = w * va.z + u * vb.z + v * vc.z + gaussian(rnd) * e1.len * 0.055;

      r = 0.52 + rnd() * 0.18;
      g = 0.68 + rnd() * 0.16;
      b = 0.96;
      size = (tier === 0 ? 8_500_000 : tier === 1 ? 38_000_000 : 95_000_000) * (0.5 + rnd() * 0.6);
      alpha = 0.40 + rnd() * 0.26;
    }

    galaxyPositions[i * 3] = x;
    galaxyPositions[i * 3 + 1] = y;
    galaxyPositions[i * 3 + 2] = z;
    galaxyColors[i * 3] = r;
    galaxyColors[i * 3 + 1] = g;
    galaxyColors[i * 3 + 2] = b;
    galaxySizes[i] = size;
    galaxyAlphas[i] = alpha;
  }

  // 3. Dedicated supercluster nebula puffs FIRST (0..959) so they stay inside instanceCount on Desktop & XR
  let pCursor = 0;
  for (const plan of macroPlans) {
    const { ms, prof, clumps } = plan;
    const compactPuffDamp = ms.id === 'virgo' ? 0.55 : ms.id === 'coma' ? 0.78 : 1.0;
    for (let k = 0; k < prof.puffs && pCursor < PUFF_COUNT; k++) {
      puffSeeds[pCursor] = rnd();
      if (rnd() < 0.55) {
        // Warm golden-amber cluster core nebula
        const clump = clumps[Math.floor(rnd() * clumps.length)];
        const jit = prof.coreR * 0.65;
        puffPositions[pCursor * 3] = clump.x + gaussian(rnd) * jit;
        puffPositions[pCursor * 3 + 1] = clump.y + gaussian(rnd) * jit;
        puffPositions[pCursor * 3 + 2] = clump.z + gaussian(rnd) * jit;
        puffColors[pCursor * 3] = 0.98 + rnd() * 0.02;
        puffColors[pCursor * 3 + 1] = 0.68 + rnd() * 0.10;
        puffColors[pCursor * 3 + 2] = 0.36 + rnd() * 0.08;
        puffSizes[pCursor] = prof.coreR * (1.35 + rnd() * 0.85);
        puffAlphas[pCursor] = (0.025 + rnd() * 0.018) * compactPuffDamp;
        puffElongs[pCursor] = 1.15 + rnd() * 0.55;
      } else {
        // Outer amber-lilac watershed/halo nebula connecting into cosmic filaments
        const jit = prof.haloR * 0.45;
        puffPositions[pCursor * 3] = ms.posLy.x + gaussian(rnd) * jit;
        puffPositions[pCursor * 3 + 1] = ms.posLy.y + gaussian(rnd) * jit;
        puffPositions[pCursor * 3 + 2] = ms.posLy.z + gaussian(rnd) * jit;
        puffColors[pCursor * 3] = 0.62 + rnd() * 0.20;
        puffColors[pCursor * 3 + 1] = 0.64 + rnd() * 0.12;
        puffColors[pCursor * 3 + 2] = 0.92 + rnd() * 0.08;
        puffSizes[pCursor] = prof.haloR * (0.85 + rnd() * 0.55);
        puffAlphas[pCursor] = (0.019 + rnd() * 0.015) * compactPuffDamp;
        puffElongs[pCursor] = 1.55 + rnd() * 1.15;
      }
      pCursor++;
    }
  }

  // 4. Interleave remaining Cosmic Web puffs proportionally across slots 960..11999 so subsampled Desktop/XR counts keep full variety
  for (let i = pCursor; i < PUFF_COUNT; i++) {
    puffSeeds[i] = rnd();
    const mode = rnd();
    if (mode < 0.28) {
      // Full-screen Voronoi supercluster hub nebulae matching Laniakea/Coma aesthetics uniformly
      const nIdx = pickRichBgNode();
      const node = nodes[nIdx];
      const scList = nodeSubClumps[nIdx];
      const rad = node.tier === 0 ? 82_000_000 : node.tier === 1 ? 360_000_000 : 920_000_000;
      if (rnd() < 0.58) {
        const clump = scList[Math.floor(rnd() * scList.length)];
        const jit = rad * 0.55;
        puffPositions[i * 3] = clump.x + gaussian(rnd) * jit;
        puffPositions[i * 3 + 1] = clump.y + gaussian(rnd) * jit;
        puffPositions[i * 3 + 2] = clump.z + gaussian(rnd) * jit;
        puffColors[i * 3] = 0.98;
        puffColors[i * 3 + 1] = 0.70 + rnd() * 0.08;
        puffColors[i * 3 + 2] = 0.36 + rnd() * 0.08;
        puffSizes[i] = rad * (1.42 + rnd() * 0.92);
        puffAlphas[i] = node.tier === 2 ? 0.145 + rnd() * 0.065 : 0.160 + rnd() * 0.070;
        puffElongs[i] = 1.15 + rnd() * 0.55;
      } else {
        const jit = rad * 0.78;
        puffPositions[i * 3] = node.x + gaussian(rnd) * jit;
        puffPositions[i * 3 + 1] = node.y + gaussian(rnd) * jit;
        puffPositions[i * 3 + 2] = node.z + gaussian(rnd) * jit;
        puffColors[i * 3] = 0.58 + rnd() * 0.20;
        puffColors[i * 3 + 1] = 0.62 + rnd() * 0.14;
        puffColors[i * 3 + 2] = 0.92 + rnd() * 0.08;
        puffSizes[i] = rad * (1.75 + rnd() * 0.95);
        puffAlphas[i] = node.tier === 2 ? 0.100 + rnd() * 0.045 : 0.115 + rnd() * 0.050;
        puffElongs[i] = 1.45 + rnd() * 0.95;
      }
    } else if (mode < 0.85) {
      // Torn nebular filament wisps along curved Bezier bridges (12% anchored onto macro cluster bridges)
      const ed =
        rnd() < 0.12 ? macroEdgeList[Math.floor(rnd() * macroEdgeList.length)] : edges[Math.floor(rnd() * edgeCount)];
      const na = nodes[ed.a];
      const nb = nodes[ed.b];
      const t = rnd();
      const inv = 1 - t;
      const cx = inv * inv * na.x + 2 * inv * t * ed.bx + t * t * nb.x;
      const cy = inv * inv * na.y + 2 * inv * t * ed.by + t * t * nb.y;
      const cz = inv * inv * na.z + 2 * inv * t * ed.bz + t * t * nb.z;
      const jit = ed.len * 0.052;
      const endFocus = Math.pow(Math.abs(t - 0.5) * 2, 1.35);
      puffPositions[i * 3] = cx + gaussian(rnd) * jit;
      puffPositions[i * 3 + 1] = cy + gaussian(rnd) * jit;
      puffPositions[i * 3 + 2] = cz + gaussian(rnd) * jit;
      puffColors[i * 3] = 0.34 + 0.42 * endFocus + rnd() * 0.1;
      puffColors[i * 3 + 1] = 0.54 + 0.14 * endFocus + rnd() * 0.14;
      puffColors[i * 3 + 2] = 0.96 - 0.24 * endFocus;
      puffSizes[i] = ed.len * (0.28 + rnd() * 0.24);
      puffAlphas[i] = ed.tier === 2 ? 0.180 : 0.225;
      puffElongs[i] = 1.65 + rnd() * 1.35;
    } else {
      // Delicate foam cell walls framing the dark cosmic voids
      const e1 = edges[Math.floor(rnd() * edgeCount)];
      const va = nodes[e1.a];
      const vb = nodes[e1.b];
      const nbrs = adj[e1.a];
      const cIdx = nbrs.length >= 2 ? nbrs[Math.floor(rnd() * nbrs.length)] : e1.b;
      const vc = nodes[cIdx === e1.a ? e1.b : cIdx];
      const u = Math.pow(rnd(), 0.85) * 0.78;
      const v = rnd() * (1 - u) * 0.72;
      const w = 1 - u - v;
      puffPositions[i * 3] = w * va.x + u * vb.x + v * vc.x + gaussian(rnd) * e1.len * 0.06;
      puffPositions[i * 3 + 1] = w * va.y + u * vb.y + v * vc.y + gaussian(rnd) * e1.len * 0.06;
      puffPositions[i * 3 + 2] = w * va.z + u * vb.z + v * vc.z + gaussian(rnd) * e1.len * 0.06;
      puffColors[i * 3] = 0.28 + rnd() * 0.16;
      puffColors[i * 3 + 1] = 0.42 + rnd() * 0.2;
      puffColors[i * 3 + 2] = 0.88 + rnd() * 0.1;
      puffSizes[i] = e1.len * (0.30 + rnd() * 0.22);
      puffAlphas[i] = e1.tier === 2 ? 0.095 : 0.135;
      puffElongs[i] = 1.35 + rnd() * 0.95;
    }
  }

  // Spine segments connecting inner & mid filaments for the cosmic map overlay
  const innerEdges = edges.filter((e) => e.tier <= 1);
  const skeletonPositions = new Float32Array(innerEdges.length * 6);
  innerEdges.forEach((e, idx) => {
    const a = nodes[e.a];
    const b = nodes[e.b];
    skeletonPositions[idx * 6] = a.x;
    skeletonPositions[idx * 6 + 1] = a.y;
    skeletonPositions[idx * 6 + 2] = a.z;
    skeletonPositions[idx * 6 + 3] = b.x;
    skeletonPositions[idx * 6 + 4] = b.y;
    skeletonPositions[idx * 6 + 5] = b.z;
  });

  return {
    galaxyPositions,
    galaxyColors,
    galaxySizes,
    galaxyAlphas,
    puffPositions,
    puffColors,
    puffSizes,
    puffAlphas,
    puffSeeds,
    puffElongs,
    skeletonPositions,
  };
}
