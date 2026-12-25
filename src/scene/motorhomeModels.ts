import * as THREE from 'three';
import { loadRawGlbTemplate, mergeStaticMeshesByMaterial } from './modelLoader.ts';

export type MotorhomeVariant = 'semi-integrated' | 'alcove' | 'campervan';

export interface MotorhomePlacement {
  u: number;
  z: number;
  variant: MotorhomeVariant;
  yawRad: number;
  bodyHex: number;
  accentHex: number;
  awningOut?: boolean;
  popTop?: boolean;
  lit?: boolean;
}

/**
 * Summer motorhome (Womo) placement on the open sunlit meadows ("Wiesen") of Campingplatz Ostseesonne:
 * - Deichwiese vorn (Plätze 1a–15) facing the Ostsee (-Z), with open bays between campers
 * - Wiese Nord-Mitte (Plätze 75–88a) & Große Mittelwiese (Plätze 52–74)
 * - West-Wiese (Plätze 153–160) across Querweg 2 from Dauerstellplatz 162
 * All spots sit on open mowed grass cleanly separated from Dauerstellplatz hedges & Wege.
 */
export const OSTSEESONNE_MOTORHOMES: readonly MotorhomePlacement[] = [
  // Row 1 — Deichwiese vorn (Plätze 1a–15 right behind the dike slope)
  { u: -14, z: 18.4, variant: 'semi-integrated', yawRad: 0.05, bodyHex: 0xf2f4f7, accentHex: 0x2d5c8a, awningOut: true, lit: true },
  { u: 5.5, z: 21.2, variant: 'alcove', yawRad: -0.12, bodyHex: 0xf4f1e8, accentHex: 0xb03a32, awningOut: true, lit: true },
  { u: 29.5, z: 19.5, variant: 'campervan', yawRad: 0.09, bodyHex: 0x3b4d63, accentHex: 0xd8dee6, awningOut: true, lit: true },
  { u: 48.5, z: 18.6, variant: 'semi-integrated', yawRad: 0.05, bodyHex: 0xedf0f4, accentHex: 0x4b5866, lit: true },

  // Wiese Nord-Mitte (Plätze 75–88a, west of Querweg 2)
  { u: -29, z: 50.0, variant: 'semi-integrated', yawRad: 0.07, bodyHex: 0xf3f5f8, accentHex: 0x315f8a, awningOut: true, lit: true },
  { u: -15, z: 68.0, variant: 'campervan', yawRad: -0.13, bodyHex: 0xe6eaef, accentHex: 0x3a434f, popTop: true, lit: true },

  // Große Mittelwiese (Plätze 52–74 between Querweg 2 and Querweg 3, leaving open lawn in between)
  { u: 7, z: 49.0, variant: 'alcove', yawRad: 0.05, bodyHex: 0xf4f4f2, accentHex: 0x415b78, awningOut: true, lit: false },
  { u: 33, z: 64.0, variant: 'campervan', yawRad: 0.05, bodyHex: 0x4a5562, accentHex: 0xd0d7df, awningOut: true, lit: true },

  // West-Wiese (Plätze 153–160, across Querweg 2 from Dauerstellplatz 162)
  { u: -29, z: 106.0, variant: 'semi-integrated', yawRad: 0.04, bodyHex: 0xf3f4f6, accentHex: 0x2f5f8f, awningOut: true, lit: false },
  { u: -25, z: 125.0, variant: 'alcove', yawRad: -0.1, bodyHex: 0xf5f2e9, accentHex: 0x3e7058, lit: false },
];

const Z_POS = new THREE.Vector3(0, 0, 1);

function createLicensePlateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 40;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(0, 0, 160, 40);
  ctx.fillStyle = '#18449c';
  ctx.fillRect(0, 0, 22, 40);
  ctx.fillStyle = '#f5f7fa';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('D', 11, 33);
  ctx.fillStyle = '#181c22';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('SL OS 247', 91, 28);
  ctx.strokeStyle = '#20262e';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 157, 37);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAwningStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const stripes = 8;
  const sw = c.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#eef2f6' : '#4a6e92';
    ctx.fillRect(i * sw, 0, Math.ceil(sw + 1), c.height);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeProfileGeometry(points: readonly [number, number][], width: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    s.lineTo(points[i][0], points[i][1]);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 2,
  });
  // Center along Z_shape, then rotateY(+PI/2) so +x_shape becomes -Z (front) and extrusion depth becomes width along X
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

interface SharedMaterials {
  trimDark: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  plate: THREE.MeshStandardMaterial;
  solar: THREE.MeshStandardMaterial;
  awning: THREE.MeshStandardMaterial;
  chairBlue: THREE.MeshStandardMaterial;
  tentCanvas: THREE.MeshStandardMaterial;
  nightWindow: THREE.MeshBasicMaterial;
  bodyCache: Map<number, THREE.MeshStandardMaterial>;
  accentCache: Map<number, THREE.MeshStandardMaterial>;
}

function createSharedMaterials(
  nightWindow: THREE.MeshBasicMaterial,
  solidMaterials: THREE.Material[]
): SharedMaterials {
  const trimDark = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.82, metalness: 0.1 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x162330,
    roughness: 0.14,
    metalness: 0.68,
  });
  const tire = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.92 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xbec6cf, roughness: 0.34, metalness: 0.78 });
  const headlight = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0x2e2a1e,
    roughness: 0.2,
    metalness: 0.25,
  });
  const taillight = new THREE.MeshStandardMaterial({ color: 0xc82420, roughness: 0.35, metalness: 0.18 });
  const plate = new THREE.MeshStandardMaterial({ map: createLicensePlateTexture(), roughness: 0.55 });
  const solar = new THREE.MeshStandardMaterial({ color: 0x182b48, roughness: 0.22, metalness: 0.55 });
  const awning = new THREE.MeshStandardMaterial({
    map: createAwningStripeTexture(),
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const chairBlue = new THREE.MeshStandardMaterial({ color: 0x2675b8, roughness: 0.78 });
  const tentCanvas = new THREE.MeshStandardMaterial({ color: 0x3b414a, roughness: 0.95 });

  solidMaterials.push(
    trimDark,
    glass,
    tire,
    rim,
    headlight,
    taillight,
    plate,
    solar,
    awning,
    chairBlue,
    tentCanvas
  );

  return {
    trimDark,
    glass,
    tire,
    rim,
    headlight,
    taillight,
    plate,
    solar,
    awning,
    chairBlue,
    tentCanvas,
    nightWindow,
    bodyCache: new Map(),
    accentCache: new Map(),
  };
}

function getCachedMaterial(
  cache: Map<number, THREE.MeshStandardMaterial>,
  hex: number,
  roughness: number,
  metalness: number,
  solidMaterials: THREE.Material[]
): THREE.MeshStandardMaterial {
  let mat = cache.get(hex);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color: hex, roughness, metalness });
    cache.set(hex, mat);
    solidMaterials.push(mat);
  }
  return mat;
}

function orientPlane(mesh: THREE.Mesh, nx: number, ny: number, nz: number): void {
  const dir = new THREE.Vector3(nx, ny, nz).normalize();
  mesh.quaternion.setFromUnitVectors(Z_POS, dir);
}

/** Builds a fleet of 3 distinct European 3D motorhome silhouettes facing -Z toward the Ostsee. */
export function buildMotorhomeFleet(
  nightWindowMat: THREE.MeshBasicMaterial,
  solidMaterials: THREE.Material[]
): THREE.Group {
  const fleet = new THREE.Group();
  fleet.name = 'OstseesonneMotorhomeFleet';
  const placeholder = new THREE.Group();
  placeholder.name = 'OstseesonneMotorhomePlaceholder';

  const mats = createSharedMaterials(nightWindowMat, solidMaterials);

  // Shared 3 sculpted longitudinal profiles (+X_shape = -Z front, -X_shape = +Z rear)
  const semiGeo = makeProfileGeometry(
    [
      [-3.45, 0.34],
      [2.68, 0.30],
      [3.38, 0.42],
      [3.44, 0.82],
      [3.22, 1.18],
      [2.52, 1.32],
      [1.82, 2.24],
      [1.22, 2.74],
      [0.35, 2.86],
      [-3.38, 2.84],
      [-3.45, 2.55],
    ],
    2.18
  );

  const alcoveGeo = makeProfileGeometry(
    [
      [-3.38, 0.34],
      [2.65, 0.30],
      [3.34, 0.42],
      [3.38, 0.82],
      [3.16, 1.18],
      [2.48, 1.32],
      [1.86, 2.18],
      [2.72, 2.34],
      [2.98, 2.66],
      [2.82, 3.04],
      [2.18, 3.16],
      [-3.30, 3.14],
      [-3.38, 2.85],
    ],
    2.22
  );

  const vanGeo = makeProfileGeometry(
    [
      [-2.95, 0.28],
      [2.25, 0.26],
      [2.92, 0.38],
      [2.98, 0.82],
      [2.76, 1.24],
      [2.05, 2.16],
      [1.45, 2.48],
      [-2.78, 2.48],
      [-2.96, 2.26],
    ],
    1.96
  );

  const tireGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 16);
  tireGeo.rotateZ(Math.PI * 0.5);
  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.255, 12);
  rimGeo.rotateZ(Math.PI * 0.5);

  const variantSpecs: Record<
    MotorhomeVariant,
    {
      bodyGeo: THREE.BufferGeometry;
      w: number;
      l: number;
      cabW: number;
      frontZ: number;
      windshieldZ: number;
      windshieldY: number;
      windshieldH: number;
      windshieldTiltY: number;
      windshieldTiltZ: number;
      grilleZ: number;
      axlesZ: [number, number];
      roofY: number;
    }
  > = {
    'semi-integrated': {
      bodyGeo: semiGeo,
      w: 2.28,
      l: 6.9,
      cabW: 1.76,
      frontZ: -3.44,
      windshieldZ: -2.22,
      windshieldY: 1.82,
      windshieldH: 1.12,
      windshieldTiltY: 0.70,
      windshieldTiltZ: -0.92,
      grilleZ: -3.42,
      axlesZ: [-2.08, 1.65],
      roofY: 2.91,
    },
    alcove: {
      bodyGeo: alcoveGeo,
      w: 2.32,
      l: 6.76,
      cabW: 1.78,
      frontZ: -3.38,
      windshieldZ: -2.21,
      windshieldY: 1.78,
      windshieldH: 1.04,
      windshieldTiltY: 0.62,
      windshieldTiltZ: -0.86,
      grilleZ: -3.36,
      axlesZ: [-2.02, 1.58],
      roofY: 3.20,
    },
    campervan: {
      bodyGeo: vanGeo,
      w: 2.06,
      l: 5.96,
      cabW: 1.68,
      frontZ: -2.98,
      windshieldZ: -2.45,
      windshieldY: 1.73,
      windshieldH: 1.14,
      windshieldTiltY: 0.71,
      windshieldTiltZ: -0.92,
      grilleZ: -2.96,
      axlesZ: [-1.85, 1.52],
      roofY: 2.53,
    },
  };

  for (const spot of OSTSEESONNE_MOTORHOMES) {
    const spec = variantSpecs[spot.variant];
    const bodyMat = getCachedMaterial(mats.bodyCache, spot.bodyHex, 0.42, 0.14, solidMaterials);
    const accentMat = getCachedMaterial(mats.accentCache, spot.accentHex, 0.45, 0.22, solidMaterials);

    const rv = new THREE.Group();
    rv.position.set(spot.u, -3.55, spot.z);
    rv.rotation.y = spot.yawRad;

    // 1. Main sculpted chassis + living cabin body
    const body = new THREE.Mesh(spec.bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    body.renderOrder = 2;
    rv.add(body);

    // 2. Front bumper, grille slats, German license plate & headlights facing -Z (toward the Ostsee)
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(spec.w * 0.96, 0.30, 0.18), mats.trimDark);
    bumper.position.set(0, 0.44, spec.frontZ + 0.04);
    bumper.castShadow = true;
    const grille = new THREE.Mesh(new THREE.BoxGeometry(spec.cabW * 0.54, 0.24, 0.08), mats.trimDark);
    grille.position.set(0, 0.84, spec.grilleZ);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), mats.plate);
    plate.position.set(0, 0.46, spec.frontZ - 0.055);
    orientPlane(plate, 0, 0, -1);
    rv.add(bumper, grille, plate);

    for (const side of [-1, 1] as const) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.10), mats.headlight);
      lamp.position.set(side * spec.cabW * 0.40, 0.88, spec.grilleZ + 0.04);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.07), mats.taillight);
      tail.position.set(side * spec.w * 0.42, 0.86, spec.l * 0.5 - 0.02);
      rv.add(lamp, tail);

      // Wing mirrors protruding beside cab doors
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.045), mats.trimDark);
      stalk.position.set(side * (spec.w * 0.50 + 0.10), 1.48, spec.windshieldZ + 0.28);
      const mirrorHead = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.14), mats.trimDark);
      mirrorHead.position.set(side * (spec.w * 0.50 + 0.20), 1.54, spec.windshieldZ + 0.24);
      mirrorHead.castShadow = true;
      rv.add(stalk, mirrorHead);
    }

    // 3. Large panoramic front windshield facing directly toward the Ostsee (-Z)
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(spec.cabW, spec.windshieldH), mats.glass);
    ws.position.set(0, spec.windshieldY, spec.windshieldZ);
    orientPlane(ws, 0, spec.windshieldTiltY, spec.windshieldTiltZ);
    rv.add(ws);

    // Optional Skyroof skylight on semi-integrated cab fairing
    if (spot.variant === 'semi-integrated') {
      const skyRoof = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.48), mats.glass);
      skyRoof.position.set(0, 2.52, -1.52);
      orientPlane(skyRoof, 0, 0.84, -0.54);
      rv.add(skyRoof);
    }

    // 4. 4 Wheels (dark rubber tires + alloy rims) anchored solidly on y = -3.55 m
    for (const az of spec.axlesZ) {
      for (const side of [-1, 1] as const) {
        const wheelX = side * (spec.w * 0.45);
        const tMesh = new THREE.Mesh(tireGeo, mats.tire);
        tMesh.position.set(wheelX, 0.35, az);
        tMesh.castShadow = true;
        const rMesh = new THREE.Mesh(rimGeo, mats.rim);
        rMesh.position.set(wheelX, 0.35, az);
        rv.add(tMesh, rMesh);
      }
    }

    // 5. Cab door glass, accent livery stripe, living-area windows (+ warm night glow) & entry door
    for (const side of [-1, 1] as const) {
      const sideX = side * (spec.w * 0.5 + 0.008);
      // Cab side window
      const cabWin = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.54), mats.glass);
      cabWin.position.set(sideX, 1.72, spec.windshieldZ + 0.68);
      orientPlane(cabWin, side, 0, 0);
      rv.add(cabWin);

      // Livery accent stripe along living flank
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(spec.l * 0.62, 0.24), accentMat);
      stripe.position.set(sideX, 1.32, 0.55);
      orientPlane(stripe, side, 0, 0);
      rv.add(stripe);

      // Living cabin windows (swap to warm glow when lit at night)
      const winMat = spot.lit ? mats.nightWindow : mats.glass;
      const win1 = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.56), winMat);
      win1.position.set(sideX, 1.82, 0.15);
      orientPlane(win1, side, 0, 0);
      const win2 = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.52), mats.glass);
      win2.position.set(sideX, 1.82, 1.95);
      orientPlane(win2, side, 0, 0);
      rv.add(win1, win2);

      // Over-cab alcove side portholes
      if (spot.variant === 'alcove') {
        const alcWin = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.36), mats.glass);
        alcWin.position.set(sideX, 2.74, -2.18);
        orientPlane(alcWin, side, 0, 0);
        rv.add(alcWin);
      }
    }

    // Rear window & aluminum bike rack on rear wall (+Z)
    const rearWin = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.54), mats.glass);
    rearWin.position.set(0, 1.95, spec.l * 0.5 + 0.01);
    orientPlane(rearWin, 0, 0, 1);
    const bikeTray = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 0.36), mats.rim);
    bikeTray.position.set(0, 1.06, spec.l * 0.5 + 0.20);
    const bikeRail = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.68, 0.045), mats.rim);
    bikeRail.position.set(0, 1.40, spec.l * 0.5 + 0.05);
    rv.add(rearWin, bikeTray, bikeRail);

    // 6. Roof details: Heki skylight, solar panel, rolled-up awning cassette & optional pop-up tent roof
    const cassette = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, spec.l * 0.56), mats.trimDark);
    cassette.position.set(spec.w * 0.48, spec.roofY - 0.16, 0.55);
    rv.add(cassette);

    if (spot.variant === 'campervan' && spot.popTop) {
      // Wedge Aufstelldach popped up (tallest over front/mid section, hinged at rear)
      const popTent = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.62, 2.55), mats.tentCanvas);
      popTent.position.set(0, spec.roofY + 0.26, -0.35);
      const popLid = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.07, 2.72), bodyMat);
      popLid.position.set(0, spec.roofY + 0.45, -0.35);
      popLid.rotation.x = 0.24;
      popLid.castShadow = true;
      rv.add(popTent, popLid);
    } else {
      const heki = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.10, 0.58), bodyMat);
      heki.position.set(0, spec.roofY + 0.02, 0.05);
      const solarPanel = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 0.72), mats.solar);
      solarPanel.position.set(0, spec.roofY + 0.01, 1.45);
      rv.add(heki, solarPanel);
    }

    // 7. Rolled-out Thule awning + folding chairs on right (+X) flank
    if (spot.awningOut) {
      const clothW = 2.05;
      const clothL = spec.l * 0.54;
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(clothW, 0.025, clothL), mats.awning);
      cloth.position.set(spec.w * 0.5 + clothW * 0.48, spec.roofY - 0.34, 0.55);
      cloth.rotation.z = -0.14;
      cloth.castShadow = true;
      rv.add(cloth);

      for (const lz of [0.55 - clothL * 0.44, 0.55 + clothL * 0.44]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, spec.roofY - 0.52, 6), mats.rim);
        leg.position.set(spec.w * 0.5 + clothW * 0.92, (spec.roofY - 0.52) * 0.5, lz);
        leg.castShadow = true;
        rv.add(leg);
      }

      for (const cz of [0.1, 1.05]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.46), mats.chairBlue);
        seat.position.set(spec.w * 0.5 + 1.05, 0.42, cz);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.05), mats.chairBlue);
        back.position.set(spec.w * 0.5 + 1.05, 0.68, cz + 0.21);
        back.rotation.x = -0.18;
        rv.add(seat, back);
      }
    }

    placeholder.add(rv);
  }

  const mergedPlaceholder = mergeStaticMeshesByMaterial(placeholder);
  fleet.add(mergedPlaceholder);

  // Upgrade all 10 vehicles asynchronously to sculpted Blender 5.3.1 GLB models (keeps instant fallback)
  if (typeof window !== 'undefined') {
    void loadRawGlbTemplate('/models/gelting_motorhomes.glb', true)
      .then((raw) => {
        if (!fleet.parent) return;
        const semiSrc = raw.getObjectByName('Motorhome_Semi');
        const alcoveSrc = raw.getObjectByName('Motorhome_Alcove');
        const vanSrc = raw.getObjectByName('Motorhome_Van');
        const awningSrc = raw.getObjectByName('Motorhome_AwningSet');
        const popTopSrc = raw.getObjectByName('Motorhome_PopTop');
        const srcMap: Record<MotorhomeVariant, THREE.Object3D | undefined> = {
          'semi-integrated': semiSrc,
          alcove: alcoveSrc,
          campervan: vanSrc,
        };
        if (!semiSrc && !alcoveSrc && !vanSrc) return;

        const glbFleet = new THREE.Group();
        const sharedGlassMat = mats.glass;
        const applyMatSwaps = (
          obj: THREE.Object3D,
          bodyMat: THREE.MeshStandardMaterial,
          accentMat: THREE.MeshStandardMaterial,
          winLitMat: THREE.Material
        ) => {
          obj.traverse((child) => {
            const m = child as THREE.Mesh;
            if (!m.isMesh) return;
            m.castShadow = true;
            m.receiveShadow = true;
            m.renderOrder = 2;
            const swapOne = (mat: THREE.Material): THREE.Material => {
              if (mat.name === 'MH_Body') return bodyMat;
              if (mat.name === 'MH_Accent') return accentMat;
              if (mat.name === 'MH_WindowLit') return winLitMat;
              return mat;
            };
            m.material = Array.isArray(m.material) ? m.material.map(swapOne) : swapOne(m.material);
          });
        };

        for (const spot of OSTSEESONNE_MOTORHOMES) {
          const src = srcMap[spot.variant];
          if (!src) continue;
          const spec = variantSpecs[spot.variant];
          const bodyMat = getCachedMaterial(mats.bodyCache, spot.bodyHex, 0.38, 0.14, solidMaterials);
          const accentMat = getCachedMaterial(mats.accentCache, spot.accentHex, 0.40, 0.22, solidMaterials);
          const winLitMat = spot.lit ? mats.nightWindow : sharedGlassMat;

          const rv = new THREE.Group();
          rv.position.set(spot.u, -3.55, spot.z);
          rv.rotation.y = spot.yawRad;

          const veh = src.clone(true);
          applyMatSwaps(veh, bodyMat, accentMat, winLitMat);
          rv.add(veh);

          if (spot.awningOut && awningSrc) {
            const aw = awningSrc.clone(true);
            aw.position.set(spec.w * 0.5, 0, 0.58);
            applyMatSwaps(aw, bodyMat, accentMat, winLitMat);
            rv.add(aw);
          }

          if (spot.variant === 'campervan' && spot.popTop && popTopSrc) {
            const pt = popTopSrc.clone(true);
            pt.position.set(0, 2.46, 0.35);
            applyMatSwaps(pt, bodyMat, accentMat, winLitMat);
            rv.add(pt);
          }

          glbFleet.add(rv);
        }

        const mergedGlb = mergeStaticMeshesByMaterial(glbFleet);
        fleet.remove(mergedPlaceholder);
        mergedPlaceholder.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh && m.geometry && !m.geometry.userData.sharedResource) {
            m.geometry.dispose();
          }
        });
        fleet.add(mergedGlb);
      })
      .catch(() => {
        // Keep synchronous procedural fallback on load failure
      });
  }

  return fleet;
}
