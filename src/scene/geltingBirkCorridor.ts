import * as THREE from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { addGeltingHinterland } from './geltingHinterland.ts';
import { fbm2D, makePerm, makeRandom } from './proceduralTextures.ts';

function createFieldTexture(arable: boolean) {
  const perm = makePerm(arable ? 223 : 147);
  const random = makeRandom(146);
  const pixels = new Uint8Array(256 * 256 * 4);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const soil = fbm2D(x / 256, y / 256, perm, 5, 3);
      const row = x % 32;
      const track = arable && (row === 4 || row === 8);
      const stripe = arable ? 10 * Math.sin(x * Math.PI / 8) : 0;
      const shade = 123 + 132 * soil + stripe + 24 * random() - (track ? 56 : 0);
      const i = (y * 256 + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = Math.min(255, shade);
      pixels[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, 256, 256);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export interface BirkCorridorRoad {
  id: string;
  label: string;
  surface: 'asphalt' | 'gravel' | 'dike-path';
  widthM: number;
  points: readonly [number, number][];
}

export interface BirkFieldPatch {
  id: string;
  label: string;
  crop: 'raps' | 'getreide' | 'weide' | 'salzwiese' | 'wald';
  minU: number;
  maxU: number;
  minZ: number;
  maxZ: number;
}

export interface BirkLagoonSpec {
  id: string;
  label: string;
  u: number;
  z: number;
  rx: number;
  rz: number;
  yawRad: number;
}

export interface BirkDrainageDitch {
  id: string;
  u0: number;
  z0: number;
  u1: number;
  z1: number;
  widthM: number;
}

/**
 * Calibrated NW coastal approach road & trail network from Campingplatz Ostseesonne past Falshöft
 * into Naturschutzgebiet Geltinger Birk (Bing Aerial z=14/15, coastGroup coordinates in meters).
 */
export const BIRK_CORRIDOR_ROADS: readonly BirkCorridorRoad[] = [
  {
    id: 'birk-deichweg-nw',
    label: 'Küsten-Deichweg Nordwest (Falshöft → Geltinger Birk)',
    surface: 'dike-path',
    widthM: 2.6,
    points: [
      [-575, 0],
      [-2450, 0],
    ],
  },
  {
    id: 'niebyer-strasse',
    label: 'Niebyer Straße (Gammeldamm → Nieby)',
    surface: 'asphalt',
    widthM: 5.0,
    points: [
      [-495, 14],
      [-545, 145],
      [-745, 335],
      [-1095, 515],
      [-1510, 540],
    ],
  },
  {
    id: 'falshoefter-dorfstrasse',
    label: 'Falshöfter Dorfstraße (Falshöft → Birk-Eingang)',
    surface: 'asphalt',
    widthM: 4.6,
    points: [
      [-545, 130],
      [-835, 120],
      [-1100, 155],
      [-1345, 275],
      [-1515, 445],
    ],
  },
  {
    id: 'birk-lagunen-weg',
    label: 'Wanderweg Geltinger Birk (Schutzdeich → Lagunen)',
    surface: 'gravel',
    widthM: 3.0,
    points: [
      [-1345, 275],
      [-1620, 185],
      [-1980, 145],
      [-2340, 125],
    ],
  },
  {
    id: 'beveroe-feldweg',
    label: 'Feldweg Beveroe / Nieby-Süd',
    surface: 'gravel',
    widthM: 3.2,
    points: [
      [-745, 335],
      [-1020, 325],
      [-1285, 440],
      [-1480, 690],
    ],
  },
  {
    id: 'hof-silo-zufahrt',
    label: 'Hofzufahrt Südlich Gammeldamm',
    surface: 'gravel',
    widthM: 3.2,
    points: [
      [-545, 145],
      [-335, 275],
      [-255, 420],
    ],
  },
  {
    id: 'gammeldamm-feldweg-se',
    label: 'Wirtschaftsweg Südost (hinter Ostseesonne)',
    surface: 'gravel',
    widthM: 3.0,
    points: [
      [52, 162],
      [185, 265],
      [340, 310],
    ],
  },
  {
    id: 'camping-falshoeft-lane-1',
    label: 'Campingplatz Falshöft Zufahrt & Nordgasse',
    surface: 'gravel',
    widthM: 3.2,
    points: [
      [-310, 12],
      [-310, 96],
      [-420, 96],
    ],
  },
  {
    id: 'camping-falshoeft-lane-2',
    label: 'Campingplatz Falshöft Mittelgasse',
    surface: 'gravel',
    widthM: 3.0,
    points: [
      [-310, 46],
      [-418, 46],
    ],
  },
  {
    id: 'camping-falshoeft-lane-3',
    label: 'Campingplatz Falshöft Seegasse',
    surface: 'gravel',
    widthM: 3.0,
    points: [
      [-310, 72],
      [-418, 72],
    ],
  },
];

/**
 * Real inner ring dike ("Birk-Schutzdeich") enclosing the southern Geltinger Birk wetland polder.
 */
export const BIRK_INNER_DIKE_POINTS: readonly [number, number][] = [
  [-1160, 12],
  [-1235, 145],
  [-1375, 285],
  [-1645, 355],
  [-1985, 370],
  [-2385, 335],
];

/**
 * Agricultural fields, golden rapeseed parcels, pastures, coastal salt marshes & woodlots
 * visible during the coastal approach. Strictly disjoint from Campingplatz Ostseesonne,
 * Leuchtturm Falshöft, Schöpfwerk, and the SE lily pond.
 */
export const BIRK_FIELD_PATCHES: readonly BirkFieldPatch[] = [
  { id: 'ostsee-feld-west', label: 'Acker zwischen Ostseesonne & Falshöft', crop: 'getreide', minU: -290, maxU: -92, minZ: 24, maxZ: 185 },
  { id: 'ostsee-raps-sw', label: 'Rapsfeld südwestlich Ostseesonne', crop: 'raps', minU: -275, maxU: -5, minZ: 185, maxZ: 430 },
  { id: 'ostsee-feld-sued', label: 'Weide südlich Ostseesonne', crop: 'weide', minU: -5, maxU: 165, minZ: 185, maxZ: 410 },
  { id: 'ostsee-raps-se', label: 'Rapsfeld südöstlich Gammeldamm', crop: 'raps', minU: 165, maxU: 430, minZ: 62, maxZ: 330 },

  { id: 'gammeldamm-weide-nw', label: 'Küstenweide vor Leuchtturm Falshöft', crop: 'weide', minU: -540, maxU: -425, minZ: 24, maxZ: 125 },
  { id: 'camping-falshoeft-rasen', label: 'Gelände Campingplatz Falshöft', crop: 'weide', minU: -425, maxU: -295, minZ: 28, maxZ: 102 },
  { id: 'falshoeft-feld-mitte', label: 'Getreidefeld an der Niebyer Straße', crop: 'getreide', minU: -540, maxU: -280, minZ: 135, maxZ: 345 },
  { id: 'nieby-weide-ost', label: 'Koppel am Bauernhof & Silos', crop: 'weide', minU: -520, maxU: -240, minZ: 360, maxZ: 690 },
  { id: 'nieby-raps-sued', label: 'Rapsfeld Niebyer Straße', crop: 'raps', minU: -960, maxU: -525, minZ: 365, maxZ: 670 },
  { id: 'falshoeft-dorf-gruen', label: 'Dorfanger & Koppeln Falshöft', crop: 'weide', minU: -880, maxU: -595, minZ: 42, maxZ: 285 },

  { id: 'beveroe-feld-west', label: 'Ackerland vor der Birk-Schleuse', crop: 'getreide', minU: -1160, maxU: -885, minZ: 130, maxZ: 365 },
  { id: 'beveroe-wald-sued', label: 'Feldgehölz südlich Beveroe', crop: 'wald', minU: -1380, maxU: -965, minZ: 455, maxZ: 760 },
  { id: 'nieby-feld-west', label: 'Felder bei Nieby', crop: 'getreide', minU: -1780, maxU: -1385, minZ: 495, maxZ: 840 },
  { id: 'nieby-weide-nord', label: 'Weiden vor dem Birk-Deich', crop: 'weide', minU: -1620, maxU: -1165, minZ: 330, maxZ: 490 },

  { id: 'birk-salzwiese-ost', label: 'Salzwiesen Geltinger Birk (Ostteil)', crop: 'salzwiese', minU: -1580, maxU: -1185, minZ: 26, maxZ: 270 },
  { id: 'birk-salzwiese-mitte', label: 'Feuchtwiesen & Moorfläche Geltinger Birk', crop: 'salzwiese', minU: -1980, maxU: -1585, minZ: 24, maxZ: 345 },
  { id: 'birk-wald-duenen', label: 'Dünen- & Küstenwald Geltinger Birk', crop: 'wald', minU: -2420, maxU: -1985, minZ: 24, maxZ: 140 },
  { id: 'birk-salzwiese-west', label: 'Niederung Großes Noor (Randzone)', crop: 'salzwiese', minU: -2420, maxU: -1985, minZ: 145, maxZ: 330 },
];

/**
 * Shallow brackish lagoons in the southern Geltinger Birk wetland basin inside the ring dike.
 */
export const BIRK_LAGOONS: readonly BirkLagoonSpec[] = [
  { id: 'birk-lagune-ost', label: 'Birk-Flachwasser lagune Beveroe', u: -1395, z: 120, rx: 85, rz: 44, yawRad: 0.28 },
  { id: 'birk-lagune-mitte', label: 'Noor-Wasserfläche Süd', u: -1680, z: 220, rx: 115, rz: 58, yawRad: -0.18 },
  { id: 'birk-lagune-nord', label: 'Schilflagune hinter Birk-Deich', u: -1940, z: 185, rx: 120, rz: 52, yawRad: 0.14 },
  { id: 'birk-lagune-west', label: 'Westliche Moor-Wasserfläche (Richtung Großes Noor)', u: -2220, z: 245, rx: 135, rz: 65, yawRad: -0.22 },
];

/**
 * Straight polder drainage channels crossing the agricultural lowlands behind Gammeldamm & Falshöft.
 */
export const BIRK_DRAINAGE_DITCHES: readonly BirkDrainageDitch[] = [
  { id: 'polder-graben-west', u0: -185, z0: 28, u1: -185, z1: 420, widthM: 2.8 },
  { id: 'polder-graben-falshoeft', u0: -480, z0: 150, u1: -480, z1: 620, widthM: 2.6 },
  { id: 'polder-graben-quer', u0: -920, z0: 295, u1: -240, z1: 295, widthM: 2.4 },
  { id: 'birk-entwaesserung', u0: -1240, z0: 110, u1: -2250, z1: 285, widthM: 3.2 },
];

export interface GeltingBirkCorridorBuildParams {
  vorhofMat: THREE.Material;
  pathMat: THREE.Material;
  solidMaterials: THREE.Material[];
  terrain: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial | MeshStandardNodeMaterial>;
  lite: boolean;
}

function addPolylineSurface(
  parent: THREE.Group,
  points: readonly [number, number][],
  widthM: number,
  y: number,
  mat: THREE.Material,
  renderOrder = 3
): void {
  for (let i = 0; i < points.length - 1; i++) {
    const [u0, z0] = points[i];
    const [u1, z1] = points[i + 1];
    const du = u1 - u0;
    const dz = z1 - z0;
    const len = Math.hypot(du, dz);
    if (len < 0.2) continue;

    const geo = new THREE.PlaneGeometry(len + widthM * 0.25, widthM);
    geo.rotateX(-Math.PI / 2);
    const seg = new THREE.Mesh(geo, mat);
    seg.rotation.y = -Math.atan2(dz, du);
    seg.position.set((u0 + u1) * 0.5, y, (z0 + z1) * 0.5);
    seg.receiveShadow = true;
    seg.renderOrder = renderOrder;
    parent.add(seg);

    if (i > 0) {
      const joint = new THREE.Mesh(new THREE.CircleGeometry(widthM * 0.52, 10), mat);
      joint.rotation.x = -Math.PI / 2;
      joint.position.set(u0, y, z0);
      joint.renderOrder = renderOrder;
      parent.add(joint);
    }
  }
}

function addRaisedDikeSegment(
  parent: THREE.Group,
  u0: number,
  z0: number,
  u1: number,
  z1: number,
  grassMat: THREE.Material,
  pathMat: THREE.Material
): void {
  const du = u1 - u0;
  const dz = z1 - z0;
  const len = Math.hypot(du, dz);
  if (len < 1) return;

  const angle = -Math.atan2(dz, du);
  const midU = (u0 + u1) * 0.5;
  const midZ = (z0 + z1) * 0.5;
  const baseY = -3.55;
  const crownH = 2.60;

  // Build trapezoidal extruded cross-section (14 m base -> 3.4 m flat crown) along length
  const shape = new THREE.Shape();
  shape.moveTo(-7.0, 0);
  shape.lineTo(-1.7, crownH);
  shape.lineTo(1.7, crownH);
  shape.lineTo(7.0, 0);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: len + 4.0,
    bevelEnabled: false,
  });
  extrudeGeo.translate(0, 0, -(len + 4.0) * 0.5);
  // Rotate profile so extrusion runs along local X (matching -atan2(dz, du))
  extrudeGeo.rotateY(Math.PI * 0.5);
  extrudeGeo.computeVertexNormals();

  const dikeMesh = new THREE.Mesh(extrudeGeo, grassMat);
  dikeMesh.position.set(midU, baseY, midZ);
  dikeMesh.rotation.y = angle;
  dikeMesh.receiveShadow = true;
  dikeMesh.renderOrder = 2;
  parent.add(dikeMesh);

  // Gravel hiking path riding seamlessly on top of the inner Birk ring dike crown
  const crownPathGeo = new THREE.PlaneGeometry(len + 3.2, 2.3);
  crownPathGeo.rotateX(-Math.PI / 2);
  const crownPath = new THREE.Mesh(crownPathGeo, pathMat);
  crownPath.position.set(midU, baseY + crownH + 0.03, midZ);
  crownPath.rotation.y = angle;
  crownPath.renderOrder = 3;
  parent.add(crownPath);
}

/**
 * Builds the ~2.5 km NW coastal landing corridor from Leuchtturm Falshöft into
 * Naturschutzgebiet Geltinger Birk: agricultural fields, golden rapeseed plots,
 * Schleswig-Holstein Knicks, village cottages, Camping Falshöft, roads, drainage
 * ditches, the raised inner Birk ring dike, and brackish coastal lagoons.
 */
export function buildGeltingBirkCorridor(
  params: GeltingBirkCorridorBuildParams
): THREE.Group {
  const corridor = new THREE.Group();
  const root = new THREE.Group();
  corridor.add(root, addGeltingHinterland(params.terrain, root, params.lite));
  const baseY = -3.55;

  // 1. Materials aligned with northern German Bing Aerial palette
  const cropRows = createFieldTexture(true);
  const pasture = createFieldTexture(false);
  const rapsMat = new THREE.MeshStandardMaterial({
    map: cropRows,
    color: 0xb5ad3a,
    roughness: 0.94,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const getreideMat = new THREE.MeshStandardMaterial({
    map: cropRows,
    color: 0x9c8f62,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const weideMat = new THREE.MeshStandardMaterial({
    map: pasture,
    color: 0x4f7639,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const salzwieseMat = new THREE.MeshStandardMaterial({
    map: pasture,
    color: 0x4b5f3c,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const waldFloorMat = new THREE.MeshStandardMaterial({
    map: pasture,
    color: 0x2a4524,
    roughness: 0.97,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const dikeGrassMat = new THREE.MeshStandardMaterial({
    color: 0x486e34,
    roughness: 0.94,
  });
  const gravelMat = new THREE.MeshStandardMaterial({
    color: 0xc8ba9d,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2d5968,
    roughness: 0.16,
    metalness: 0.30,
    polygonOffset: true,
    polygonOffsetFactor: -2.5,
    polygonOffsetUnits: -2.5,
  });
  const marshRimMat = new THREE.MeshStandardMaterial({
    color: 0x524c38,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -1.8,
    polygonOffsetUnits: -1.8,
  });
  const beachSandMat = new THREE.MeshStandardMaterial({
    color: 0xd9cfa8,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1.5,
    polygonOffsetUnits: -1.5,
  });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x45652f, roughness: 0.92 });
  const houseWallMat = new THREE.MeshStandardMaterial({ color: 0xb75b42, roughness: 0.85 });
  const houseRoofMat = new THREE.MeshStandardMaterial({ color: 0x7e3124, roughness: 0.82 });
  const caravanWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.56 });
  const caravanRoofMat = new THREE.MeshStandardMaterial({ color: 0x2c343d, roughness: 0.78 });

  params.solidMaterials.push(
    rapsMat,
    getreideMat,
    weideMat,
    salzwieseMat,
    waldFloorMat,
    dikeGrassMat,
    gravelMat,
    waterMat,
    marshRimMat,
    beachSandMat,
    canopyMat,
    houseWallMat,
    houseRoofMat,
    caravanWhiteMat,
    caravanRoofMat
  );

  // 2. Extend coastal sand strip smoothly northwest from u = -578 m into Geltinger Birk (u = -2450 m)
  const nwBeach = new THREE.Mesh(new THREE.PlaneGeometry(1875, 11.5), beachSandMat);
  nwBeach.rotation.x = -Math.PI / 2;
  nwBeach.position.set(-1515, -3.96, -15.2);
  nwBeach.receiveShadow = true;
  nwBeach.renderOrder = 2;
  corridor.add(nwBeach);

  // 3. Field patchwork across Falshöft, Nieby & Geltinger Birk (high enough above terrain undulations)
  const cropMatMap: Record<BirkFieldPatch['crop'], THREE.Material> = {
    raps: rapsMat,
    getreide: getreideMat,
    weide: weideMat,
    salzwiese: salzwieseMat,
    wald: waldFloorMat,
  };
  for (const fp of BIRK_FIELD_PATCHES) {
    const w = fp.maxU - fp.minU;
    const d = fp.maxZ - fp.minZ;
    const patchGeo = new THREE.PlaneGeometry(w, d);
    patchGeo.rotateX(-Math.PI / 2);
    const uv = patchGeo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const u = (fp.minU + uv.getX(i) * w) / 128;
      const v = (fp.minZ + uv.getY(i) * d) / 128;
      if (w > d) uv.setXY(i, v, u);
      else uv.setXY(i, u, v);
    }
    const mesh = new THREE.Mesh(patchGeo, cropMatMap[fp.crop]);
    mesh.position.set((fp.minU + fp.maxU) * 0.5, -3.465, (fp.minZ + fp.maxZ) * 0.5);
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    root.add(mesh);
  }

  // 4. Raised inner Birk protective ring dike ("Birk-Schutzdeich")
  for (let i = 0; i < BIRK_INNER_DIKE_POINTS.length - 1; i++) {
    const [u0, z0] = BIRK_INNER_DIKE_POINTS[i];
    const [u1, z1] = BIRK_INNER_DIKE_POINTS[i + 1];
    addRaisedDikeSegment(root, u0, z0, u1, z1, dikeGrassMat, gravelMat);
  }

  // 5. Drainage ditches & Birk brackish lagoons
  for (const d of BIRK_DRAINAGE_DITCHES) {
    addPolylineSurface(root, [[d.u0, d.z0], [d.u1, d.z1]], d.widthM + 2.0, -3.438, marshRimMat, 2);
    addPolylineSurface(root, [[d.u0, d.z0], [d.u1, d.z1]], d.widthM, -3.42, waterMat, 3);
  }
  for (const lag of BIRK_LAGOONS) {
    const rimMesh = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), marshRimMat);
    rimMesh.rotation.x = -Math.PI / 2;
    rimMesh.scale.set(lag.rx + 4.5, 1.0, lag.rz + 4.5);
    rimMesh.rotation.order = 'YXZ';
    rimMesh.rotation.y = lag.yawRad;
    rimMesh.position.set(lag.u, -3.435, lag.z);
    rimMesh.renderOrder = 2;

    const waterMesh = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.scale.set(lag.rx, 1.0, lag.rz);
    waterMesh.rotation.order = 'YXZ';
    waterMesh.rotation.y = lag.yawRad;
    waterMesh.position.set(lag.u, -3.415, lag.z);
    waterMesh.renderOrder = 3;
    root.add(rimMesh, waterMesh);
  }

  // 6. Road & trail network (dike crown extension, asphalt village roads & reserve hiking trails)
  for (const road of BIRK_CORRIDOR_ROADS) {
    const y = road.surface === 'dike-path' ? 0.115 : -3.422;
    const mat = road.surface === 'asphalt' ? params.vorhofMat : gravelMat;
    const modelled = road.surface === 'dike-path' || road.id.startsWith('camping-falshoeft-');
    addPolylineSurface(modelled ? corridor : root, road.points, road.widthM, y, mat, 3);
  }

  // 7. Instanced Campingplatz Falshöft caravans, including the angled rows towards the lighthouse.
  const dummy = new THREE.Object3D();
  const falshoeftSpots: Array<[number, number, number]> = [];
  for (const rowZ of [36, 56, 63, 82, 89]) {
    for (let cu = -414; cu <= -324; cu += 13) {
      falshoeftSpots.push([cu, rowZ, 0]);
    }
  }
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 9 - row; col++) {
      falshoeftSpots.push([-580 + row * 22 + col * 11, 104 + row * 6 - col * 10, 0.76]);
    }
  }
  addPolylineSurface(corridor, [[-582, 95], [-490, 12], [-465, 19], [-437, 54], [-418, 72]], 3, -3.422, gravelMat);
  addPolylineSurface(corridor, [[-552, 117], [-462, 35], [-455, 32]], 3, -3.422, gravelMat);
  addPolylineSurface(corridor, [[-508, 129], [-431, 59]], 3, -3.422, gravelMat);
  const fHullInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.3, 2.2, 5.6), caravanWhiteMat, falshoeftSpots.length);
  const fRoofInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.14, 5.8), caravanWhiteMat, falshoeftSpots.length);
  const awnings = new THREE.InstancedMesh(new THREE.BoxGeometry(2.25, 2.05, 4.55), caravanWhiteMat, falshoeftSpots.length);
  const gardens = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 1.25, 6.1), canopyMat, falshoeftSpots.length);
  const pitchRandom = makeRandom(912);
  const pitchColor = new THREE.Color();
  falshoeftSpots.forEach(([cu, cz, yaw], idx) => {
    dummy.position.set(cu, baseY + 1.1, cz);
    dummy.rotation.set(0, yaw + (pitchRandom() - 0.5) * 0.11, 0);
    dummy.scale.set(1, 1, 0.89 + pitchRandom() * 0.14);
    dummy.updateMatrix();
    fHullInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(cu, baseY + 2.27, cz);
    dummy.updateMatrix();
    fRoofInst.setMatrixAt(idx, dummy.matrix);
    fRoofInst.setColorAt(idx, pitchColor.setHex(idx % 6 === 0 ? 0x676b71 : 0xe1dfd6));
    dummy.translateX(2.28);
    dummy.position.y = baseY + 1.025;
    dummy.updateMatrix();
    awnings.setMatrixAt(idx, dummy.matrix);
    awnings.setColorAt(idx, pitchColor.setHex([0x8096a4, 0xbfbcb1, 0x646c76, 0xe2d8c2][idx % 4]));
    dummy.translateX(2.55);
    dummy.position.y = baseY + 0.58;
    dummy.updateMatrix();
    gardens.setMatrixAt(idx, dummy.matrix);
  });
  for (const m of [fHullInst, fRoofInst, awnings, gardens]) {
    m.instanceMatrix.needsUpdate = true;
    m.castShadow = true;
    m.receiveShadow = true;
    m.renderOrder = 2;
    corridor.add(m);
  }

  // 8. Instanced North-German cottages & farmstead silhouettes (Falshöft, Nieby, Hof + Silos)
  const cottages: Array<[number, number, number, number]> = [
    // Falshöft coastal cottages (clear of lighthouse at -568, 12)
    [-645, 78, 1.0, 0.1], [-680, 95, 1.15, -0.08], [-725, 108, 1.05, 0.06],
    [-625, 138, 0.95, 0.2], [-775, 135, 1.1, -0.12], [-845, 105, 1.0, 0.05],
    [-610, 185, 1.2, 0.15], [-740, 210, 1.0, -0.1], [-895, 165, 1.1, 0.08],
    // Beveroe / Birk-Knick cottages
    [-1085, 175, 1.05, 0.3], [-1145, 205, 1.15, -0.2], [-1260, 265, 1.0, 0.25],
    // Large farmstead south of Falshöft (Niebyer Str. / Hofzufahrt)
    [-275, 405, 1.85, 0.15], [-245, 435, 1.55, -0.1], [-295, 445, 1.4, 0.05],
    // Nieby village cluster along Niebyer Straße
    [-1415, 495, 1.15, 0.1], [-1465, 515, 1.2, -0.05], [-1515, 505, 1.05, 0.12],
    [-1565, 535, 1.25, -0.08], [-1480, 565, 1.1, 0.2], [-1610, 555, 1.0, 0.04],
    [-1365, 525, 1.15, -0.15], [-1440, 445, 1.0, 0.08],
    // Scatter along Beveroe Feldweg
    [-1025, 355, 1.1, -0.06], [-1155, 385, 1.2, 0.12], [-960, 425, 1.05, 0.03],
  ];
  const wallGeo = new THREE.BoxGeometry(9.5, 4.2, 6.8);
  const roofGeo = new THREE.ConeGeometry(6.6, 3.2, 4);
  roofGeo.rotateY(Math.PI * 0.25);
  const cWallInst = new THREE.InstancedMesh(wallGeo, houseWallMat, cottages.length);
  const cRoofInst = new THREE.InstancedMesh(roofGeo, houseRoofMat, cottages.length);
  cottages.forEach(([hu, hz, sc, yaw], idx) => {
    dummy.position.set(hu, baseY + 2.1 * sc, hz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    cWallInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(hu, baseY + 5.6 * sc, hz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(sc * 1.05, sc, sc * 0.85);
    dummy.updateMatrix();
    cRoofInst.setMatrixAt(idx, dummy.matrix);
  });
  for (const m of [cWallInst, cRoofInst]) {
    m.instanceMatrix.needsUpdate = true;
    m.castShadow = true;
    m.receiveShadow = true;
    m.renderOrder = 2;
    root.add(m);
  }
  // 3 pale agricultural silos at the large farmstead south of Falshöft (distinct visual landmark from high approach)
  for (const [su, sz] of [[-255, 395], [-242, 405], [-255, 415]] as const) {
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 11.5, 12), caravanWhiteMat);
    silo.position.set(su, baseY + 5.75, sz);
    const sCap = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.2, 12), caravanRoofMat);
    sCap.position.set(su, baseY + 12.6, sz);
    root.add(silo, sCap);
  }

  // 9. Instanced Schleswig-Holstein Knicks (field hedgerows) & Coastal Woodlot Trees
  const knicks: Array<[number, number, number, number]> = [];
  for (const fp of BIRK_FIELD_PATCHES) {
    // North & west edges of major inland fields receive traditional Knicks (skip coastal beach edges & campground edges)
    if (fp.minZ > 36) {
      knicks.push([(fp.minU + fp.maxU) * 0.5, fp.minZ, fp.maxU - fp.minU, 0]);
    }
    if (fp.minU < -280) {
      knicks.push([fp.minU, (fp.minZ + fp.maxZ) * 0.5, fp.maxZ - fp.minZ, Math.PI * 0.5]);
    }
  }
  const random = makeRandom(3285);
  const trees: Array<[number, number, number]> = [];
  const hedges: THREE.Matrix4[] = [];
  for (const [ku, kz, len, rot] of knicks) {
    for (let s = 3 - len / 2; s < len / 2; s += 6) {
      const u = ku + Math.cos(rot) * s + random() - 0.5;
      const z = kz + Math.sin(rot) * s + random() - 0.5;
      const h = 1.6 + random() * 1.9;
      dummy.position.set(u, baseY + 0.28 * h, z);
      dummy.rotation.set(0, rot + 0.24 * (random() - 0.5), 0);
      dummy.scale.set(4.3 + random(), h * 0.8, 1.6 + random());
      dummy.updateMatrix();
      hedges.push(dummy.matrix.clone());
      if (random() < 0.16) trees.push([u, z, 0.86 + random() * 1.12]);
    }
  }
  const knickInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), canopyMat, hedges.length);
  hedges.forEach((matrix, i) => {
    knickInst.setMatrixAt(i, matrix);
    knickInst.setColorAt(i, new THREE.Color().setScalar(0.44 + random() * 0.67));
  });
  root.add(knickInst);

  // Coastal & Birk woodlot tree crowns
  for (let tu = -2400; tu <= -2010; tu += 48) {
    for (let tz = 38; tz <= 125; tz += 42) {
      trees.push([tu, tz, 2.2 + ((Math.abs(tu + tz) * 7) % 5) * 0.25]);
    }
  }
  for (let tu = -1350; tu <= -990; tu += 52) {
    for (let tz = 480; tz <= 730; tz += 55) {
      trees.push([tu, tz, 2.3 + ((Math.abs(tu) * 3) % 4) * 0.25]);
    }
  }
  // Trees flanking Camping Falshöft & village lanes
  for (const [tu, tz] of [
    [-295, 42], [-295, 76], [-428, 42], [-428, 76],
    [-660, 72], [-710, 96], [-795, 118], [-875, 132],
    [-1120, 175], [-1280, 260], [-1450, 480], [-1545, 515],
  ] as const) {
    trees.push([tu, tz, 1.9]);
  }
  const bCrownInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3.2, 1), canopyMat, trees.length);
  trees.forEach(([tu, tz, sc], idx) => {
    dummy.position.set(tu, baseY + 2.75 * sc, tz);
    dummy.rotation.set(0, idx * 0.9, 0);
    dummy.scale.set(sc * 1.25, sc * 0.9, sc * 1.15);
    dummy.updateMatrix();
    bCrownInst.setMatrixAt(idx, dummy.matrix);
    bCrownInst.setColorAt(idx, new THREE.Color().setRGB(0.61 + random() * 0.55, 0.59 + random() * 0.45, 0.74));
  });
  bCrownInst.instanceMatrix.needsUpdate = true;
  bCrownInst.receiveShadow = true;
  bCrownInst.renderOrder = 2;
  root.add(bCrownInst);

  return corridor;
}
