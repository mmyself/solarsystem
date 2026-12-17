import * as THREE from 'three';
import { DAY_MS, type Vec3D, vec3d } from '../core/coordinates.ts';
import type { ScaleSystem } from '../core/scaleSystem.ts';
import { makeRandom } from './proceduralTextures.ts';

export const DIDYMOS_INFO = {
  id: 'didymos',
  name: '(65803) Didymos & Dimorphos',
  subtitle: 'Doppel-Asteroid · NASA DART-Krater & ESA Hera',
  au: 1.644,
  inclinationDeg: 3.41,
  orbitalDays: 770.3,
  radius: 0.24,
  description:
    'Erdnaher Binär-Asteroid im inneren Gürtel: Der kreiselförmige „Rubble-Pile“ Didymos (780 m) mit ausgeprägtem Äquatorwulst wird von Dimorphos (160 m) umkreist. NASA DART flachte 2022 dessen Einschlagseite zu einem stadiongroßen Becken samt Zentralrücken ab, versetzte den Mond ins Taumeln und schleuderte einen Trümmerschweif samt Geröllschwarm ins All (bestätigt durch ESA Hera 2026).',
  facts: {
    Durchmesser: '780 m (Didymos) + 160 m (Dimorphos)',
    Struktur: 'Rubble-Pile mit Äquatorwulst & Geröllfeldern',
    'DART-Einschlag': '26. Sept. 2022 · −33 Min. Umlauf · abgeflachte Front',
    'ESA-Mission': 'Hera (2026 vor Ort · Geröllschwarm & Taumelrotation)',
  } as Record<string, string>,
};

interface CraterSpec {
  dir: THREE.Vector3;
  angRadius: number;
  depth: number;
  rimHeight: number;
}

interface SwarmOrbiter {
  radius: number;
  angle: number;
  speed: number;
  inclination: number;
  phase: number;
  size: THREE.Vector3;
  spinAxis: THREE.Vector3;
  spinSpeed: number;
}

const CRATER_DIR = new THREE.Vector3(0.45, 0.28, 0.85).normalize();
const CRATER_TANGENT_A = new THREE.Vector3(0, 1, 0).cross(CRATER_DIR).normalize();
const CRATER_TANGENT_B = new THREE.Vector3().crossVectors(CRATER_DIR, CRATER_TANGENT_A).normalize();

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return (nxy0 + (nxy1 - nxy0) * uz) * 2 - 1;
}

function ridgedRockNoise(x: number, y: number, z: number): number {
  let sum = 0;
  let amp = 0.54;
  let freq = 2.35;
  for (let o = 0; o < 4; o++) {
    const v = 1.0 - Math.abs(noise3(x * freq, y * freq, z * freq));
    sum += (v * v * 2 - 1) * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

function makeCraterTable(count: number, seed: number, minRad: number, maxRad: number): CraterSpec[] {
  const rnd = makeRandom(seed);
  const list: CraterSpec[] = [];
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1;
    const th = rnd() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dir = new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th));
    const angRadius = minRad + Math.pow(rnd(), 1.45) * (maxRad - minRad);
    list.push({
      dir,
      angRadius,
      depth: 0.045 + angRadius * 0.22,
      rimHeight: 0.014 + angRadius * 0.075,
    });
  }
  return list;
}

const DIDYMOS_CRATERS = makeCraterTable(18, 65803, 0.14, 0.34);
const DIMORPHOS_CRATERS = makeCraterTable(8, 260922, 0.13, 0.28);

function sampleDidymosSurface(
  dir: THREE.Vector3,
  radius: number,
  outPos: THREE.Vector3
): number {
  // Walnut / spinning-top equatorial bulge + gentle triaxiality
  const eqPeak = Math.exp(-Math.pow(dir.y / 0.27, 2));
  const poleFlatten = 1.0 - 0.11 * Math.pow(Math.abs(dir.y), 1.6);
  const eqBulge = 0.89 + 0.21 * eqPeak;
  const rx = dir.x * 1.04;
  const ry = dir.y * 0.83 * poleFlatten;
  const rz = dir.z * 0.99;

  // Mid-latitude regolith landslide chutes converging down toward equatorial ridge
  const az = Math.atan2(dir.z, dir.x);
  const chuteWave =
    Math.sin(az * 7.0 + dir.y * 4.0) * 0.55 + Math.cos(az * 13.0 - dir.y * 5.0) * 0.45;
  const midLatMask = Math.exp(-Math.pow((Math.abs(dir.y) - 0.42) / 0.26, 2));
  const chutes = chuteWave * midLatMask * 0.024;

  const ridgeN = ridgedRockNoise(dir.x + 1.4, dir.y - 0.9, dir.z + 2.1);
  let disp = eqBulge * (1.0 + ridgeN * 0.095 + chutes);
  let bright = 0.78 + ridgeN * 0.16 + eqPeak * 0.08 - midLatMask * 0.04;

  for (let i = 0; i < DIDYMOS_CRATERS.length; i++) {
    const c = DIDYMOS_CRATERS[i];
    const dot = THREE.MathUtils.clamp(dir.dot(c.dir), -1, 1);
    const ang = Math.acos(dot);
    if (ang < c.angRadius * 1.24) {
      const t = ang / c.angRadius;
      if (t < 1.0) {
        const bowl = 1.0 - t * t;
        disp -= c.depth * bowl;
        bright -= 0.14 * bowl;
      } else {
        const rimT = (t - 1.0) / 0.24;
        const rim = Math.sin(rimT * Math.PI);
        disp += c.rimHeight * rim;
        bright += 0.10 * rim;
      }
    }
  }

  outPos.set(rx, ry, rz).multiplyScalar(radius * disp);
  return THREE.MathUtils.clamp(bright, 0.56, 1.16);
}

function sampleDimorphosSurface(
  dir: THREE.Vector3,
  radius: number,
  outPos: THREE.Vector3
): number {
  const rx = dir.x * 1.22;
  const ry = dir.y * 0.87;
  const rz = dir.z * 0.96;

  const ridgeN = ridgedRockNoise(dir.x - 2.3, dir.y + 1.7, dir.z - 0.8);
  let disp = 1.0 + ridgeN * 0.105;
  let bright = 0.72 + ridgeN * 0.15;

  // ESA Hera 2026 finding: stadium-sized flattened DART impact basin & cigar-shaped central ridge
  const craterDot = THREE.MathUtils.clamp(dir.dot(CRATER_DIR), -1, 1);
  const craterAng = Math.acos(craterDot);
  const basinRadius = 0.78;
  if (craterAng < basinRadius * 1.22) {
    const t = craterAng / basinRadius;
    if (t < 1.0) {
      // Plane-flatten the impacted face + excavate fractured floor + interior cigar-shaped ridge
      const flatten = Math.pow(1.0 - t * t, 0.82);
      const uLoc = dir.dot(CRATER_TANGENT_A);
      const vLoc = dir.dot(CRATER_TANGENT_B);
      const cigar =
        Math.exp(-(uLoc * uLoc) / 0.018) *
        Math.exp(-(vLoc * vLoc) / 0.11) *
        (1.0 - t * 0.7);
      disp -= 0.26 * flatten - 0.075 * cigar;
      // Bright freshly excavated interior silicate regolith contrasting with weathered exterior
      bright = THREE.MathUtils.lerp(bright, 1.18, flatten * 0.78) + cigar * 0.08;
    } else {
      // Uplifted, jagged ejecta rim wall around the reshaped impact face
      const rimT = (t - 1.0) / 0.22;
      const rim = Math.sin(rimT * Math.PI);
      const jag = 0.75 + 0.5 * Math.max(0, ridgeN);
      disp += 0.095 * rim * jag;
      bright += 0.22 * rim;
    }
  } else {
    // Secondary pre-existing craters on the untouched side
    for (let i = 0; i < DIMORPHOS_CRATERS.length; i++) {
      const c = DIMORPHOS_CRATERS[i];
      const ang = Math.acos(THREE.MathUtils.clamp(dir.dot(c.dir), -1, 1));
      if (ang < c.angRadius * 1.2) {
        const t = ang / c.angRadius;
        if (t < 1.0) {
          const bowl = 1.0 - t * t;
          disp -= c.depth * 0.7 * bowl;
          bright -= 0.12 * bowl;
        } else {
          const rim = Math.sin(((t - 1.0) / 0.2) * Math.PI);
          disp += c.rimHeight * 0.7 * rim;
          bright += 0.07 * rim;
        }
      }
    }
  }

  outPos.set(rx, ry, rz).multiplyScalar(radius * disp);
  return THREE.MathUtils.clamp(bright, 0.58, 1.24);
}

function buildBodyGeometry(
  radius: number,
  segW: number,
  segH: number,
  sampler: (dir: THREE.Vector3, r: number, out: THREE.Vector3) => number
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, segW, segH);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const out = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    dir.copy(v).normalize();
    const bright = sampler(dir, radius, out);
    pos.setXYZ(i, out.x, out.y, out.z);
    // Warm dusty S-type chondrite palette
    col[i * 3] = bright * 1.03;
    col[i * 3 + 1] = bright * 0.99;
    col[i * 3 + 2] = bright * 0.93;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();

  // Stitch seam normals across the u=0/u=1 meridian and average poles for seamless smooth lighting
  const nAttr = geo.attributes.normal as THREE.BufferAttribute;
  const stride = segW + 1;
  const nTmp = new THREE.Vector3();
  for (let iy = 0; iy <= segH; iy++) {
    const idx0 = iy * stride;
    const idx1 = idx0 + segW;
    nTmp.set(
      nAttr.getX(idx0) + nAttr.getX(idx1),
      nAttr.getY(idx0) + nAttr.getY(idx1),
      nAttr.getZ(idx0) + nAttr.getZ(idx1)
    );
    if (nTmp.lengthSq() > 1e-8) nTmp.normalize();
    nAttr.setXYZ(idx0, nTmp.x, nTmp.y, nTmp.z);
    nAttr.setXYZ(idx1, nTmp.x, nTmp.y, nTmp.z);
  }
  for (const poleRow of [0, segH]) {
    nTmp.set(0, 0, 0);
    const base = poleRow * stride;
    for (let ix = 0; ix <= segW; ix++) {
      nTmp.x += nAttr.getX(base + ix);
      nTmp.y += nAttr.getY(base + ix);
      nTmp.z += nAttr.getZ(base + ix);
    }
    if (nTmp.lengthSq() > 1e-8) nTmp.normalize();
    for (let ix = 0; ix <= segW; ix++) {
      nAttr.setXYZ(base + ix, nTmp.x, nTmp.y, nTmp.z);
    }
  }
  nAttr.needsUpdate = true;
  geo.computeTangents();
  return geo;
}

function buildFracturedBoulderGeo(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const rnd = makeRandom(seed);

  // Random planar cleavage planes to create realistic sharp-edged fractured monoliths
  const planes: Array<{ n: THREE.Vector3; dist: number; tilt: number }> = [];
  const planeCount = 6 + Math.floor(rnd() * 3);
  for (let p = 0; p < planeCount; p++) {
    const u = rnd() * 2 - 1;
    const th = rnd() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    planes.push({
      n: new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th)),
      dist: 0.56 + rnd() * 0.24,
      tilt: 0.72 + rnd() * 0.35,
    });
  }

  const v = new THREE.Vector3();
  const sx = 0.82 + rnd() * 0.42;
  const sy = 0.62 + rnd() * 0.36;
  const sz = 0.80 + rnd() * 0.40;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let r = 1.0 + 0.14 * ridgedRockNoise(v.x + seed * 0.11, v.y - seed * 0.07, v.z + seed * 0.17);
    for (let p = 0; p < planes.length; p++) {
      const pl = planes[p];
      const proj = v.dot(pl.n);
      if (proj > pl.dist) {
        const excess = proj - pl.dist;
        r -= excess * pl.tilt;
      }
    }
    r = Math.max(0.42, r);
    pos.setXYZ(i, v.x * r * sx, v.y * r * sy, v.z * r * sz);
  }

  geo.computeVertexNormals();
  return geo;
}

function populateSurfaceBoulders(
  parent: THREE.Object3D,
  radius: number,
  sampler: (dir: THREE.Vector3, r: number, out: THREE.Vector3) => number,
  boulderGeos: THREE.BufferGeometry[],
  totalCount: number,
  seed: number,
  mat: THREE.Material,
  focusEquatorialRidge: boolean,
  highlightDartRim: boolean
): void {
  const rnd = makeRandom(seed);
  const perProto = Math.ceil(totalCount / boulderGeos.length);
  const buckets: Array<Array<{ matrix: THREE.Matrix4; color: THREE.Color }>> = boulderGeos.map(() => []);

  const dir = new THREE.Vector3();
  const surfPos = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const qAlign = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  const upY = new THREE.Vector3(0, 1, 0);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < totalCount; i++) {
    let u = rnd() * 2 - 1;
    // Concentrate extra rubble along Didymos's equatorial ridge or around Dimorphos's crater rim
    if (focusEquatorialRidge && rnd() < 0.46) {
      u *= 0.34;
    }
    const th = rnd() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    dir.set(s * Math.cos(th), u, s * Math.sin(th));

    const surfBright = sampler(dir, radius, surfPos);
    normal.copy(surfPos).normalize();
    qAlign.setFromUnitVectors(upY, normal);
    qSpin.setFromAxisAngle(normal, rnd() * Math.PI * 2);
    dummy.quaternion.multiplyQuaternions(qSpin, qAlign);

    // Sink boulders ~28–32% into the regolith so none ever float
    const nearDartRim =
      highlightDartRim &&
      Math.abs(Math.acos(THREE.MathUtils.clamp(dir.dot(CRATER_DIR), -1, 1)) - 0.78) < 0.22;
    const sinkFrac = highlightDartRim ? 0.28 : 0.30;
    const bSize = nearDartRim
      ? radius * (0.042 + Math.pow(rnd(), 1.6) * 0.088)
      : radius * (0.024 + Math.pow(rnd(), 2.3) * 0.072);

    dummy.position.copy(surfPos).addScaledVector(normal, -bSize * sinkFrac * 0.55);
    dummy.scale.set(bSize * (0.85 + rnd() * 0.5), bSize * (0.62 + rnd() * 0.48), bSize * (0.85 + rnd() * 0.5));
    dummy.updateMatrix();

    // Realistic silicate clast brightness mix (dark carbonaceous clasts to pale sunlit blocks)
    const shadeRoll = rnd();
    const tone =
      shadeRoll < 0.18
        ? 0.54 + rnd() * 0.14
        : shadeRoll < 0.80
          ? (0.76 + rnd() * 0.24) * (0.8 + surfBright * 0.22)
          : 1.04 + rnd() * 0.22;
    const col = new THREE.Color(tone * 1.03, tone * 0.99, tone * 0.93);

    const protoIdx = Math.min(boulderGeos.length - 1, Math.floor(i / perProto));
    buckets[protoIdx].push({ matrix: dummy.matrix.clone(), color: col });
  }

  for (let p = 0; p < boulderGeos.length; p++) {
    const items = buckets[p];
    if (items.length === 0) continue;
    const inst = new THREE.InstancedMesh(boulderGeos[p], mat, items.length);
    for (let k = 0; k < items.length; k++) {
      inst.setMatrixAt(k, items[k].matrix);
      inst.setColorAt(k, items[k].color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
  }
}

export class DetailAsteroidScene {
  public readonly pivot = new THREE.Group();
  public readonly worldPos: Vec3D = vec3d(0, 0, 0);
  public currentRadius = DIDYMOS_INFO.radius;
  public readonly hitMesh: THREE.Mesh;

  private initialized = false;
  private detailGroup = new THREE.Group();
  private didymosMesh!: THREE.Mesh;
  private dimorphosGroup!: THREE.Group;
  private dimorphosBody!: THREE.Group;
  private tailMesh!: THREE.Mesh;
  private tailMat!: THREE.ShaderMaterial;
  private ejectaFanMat!: THREE.ShaderMaterial;
  private ejectaMat!: THREE.ShaderMaterial;
  private boulderSwarmMesh!: THREE.InstancedMesh;
  private swarmOrbiters: SwarmOrbiter[] = [];
  private readonly swarmDummy = new THREE.Object3D();
  private beaconSprite!: THREE.Sprite;
  private readonly dimorphosWorldPos = new THREE.Vector3();
  private readonly antiSunDir = new THREE.Vector3();

  constructor() {
    this.pivot.name = 'DetailAsteroid_Didymos';

    // Lightweight invisible hit proxy + soft beacon always present for picking
    this.hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.hitMesh.userData.bodyId = 'didymos';
    this.pivot.add(this.hitMesh);

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0.0, 'rgba(255, 226, 175, 0.95)');
    g.addColorStop(0.35, 'rgba(205, 175, 130, 0.35)');
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const beaconTex = new THREE.CanvasTexture(canvas);
    beaconTex.colorSpace = THREE.SRGBColorSpace;

    this.beaconSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: beaconTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.beaconSprite.scale.setScalar(0.55);
    this.pivot.add(this.beaconSprite);

    this.detailGroup.visible = false;
    this.pivot.add(this.detailGroup);
  }

  private createAsteroidPbrTextures(): {
    albedoMap: THREE.CanvasTexture;
    normalMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  } {
    const S = 1024;
    const heightField = new Float32Array(S * S);
    const rnd = makeRandom(55103);
    const TAU = Math.PI * 2;

    // 1. Tileable multi-harmonic stony ridges and tectonic fractures across 1024x1024
    const p1 = rnd() * TAU;
    const p2 = rnd() * TAU;
    const p3 = rnd() * TAU;
    for (let y = 0; y < S; y++) {
      const v = (y / S) * TAU;
      for (let x = 0; x < S; x++) {
        const u = (x / S) * TAU;
        const n1 = Math.sin(u * 2 + p1) * Math.cos(v * 3 - p2) * 0.28;
        const n2 = Math.sin(u * 5 - v * 4 + p2) * 0.16;
        const n3 = (1 - Math.abs(Math.sin(u * 9 + v * 7 + p3))) * 0.18;
        const n4 = Math.cos(u * 17 - v * 15 + p1) * 0.08;
        heightField[y * S + x] = 0.5 + n1 + n2 + n3 + n4;
      }
    }

    // 2. ~180 micro & meso impact bowls with raised rims (wrapped seamlessly)
    for (let c = 0; c < 180; c++) {
      const cx = rnd() * S;
      const cy = rnd() * S;
      const rad = 5 + Math.pow(rnd(), 1.8) * 34;
      const maxR = Math.ceil(rad * 1.28);
      const amp = 0.12 + rnd() * 0.16;
      for (let dy = -maxR; dy <= maxR; dy++) {
        const py = (Math.floor(cy) + dy + S) % S;
        for (let dx = -maxR; dx <= maxR; dx++) {
          const px = (Math.floor(cx) + dx + S) % S;
          const dist = Math.hypot(dx, dy) / rad;
          if (dist < 1.28) {
            if (dist < 1.0) {
              heightField[py * S + px] -= amp * (1 - dist * dist);
            } else {
              const rim = Math.sin(((dist - 1.0) / 0.28) * Math.PI);
              heightField[py * S + px] += amp * 0.36 * rim;
            }
          }
        }
      }
    }

    // 3. ~1,400 gravel & pebble clasts
    for (let g = 0; g < 1400; g++) {
      const gx = Math.floor(rnd() * S);
      const gy = Math.floor(rnd() * S);
      const rad = 1 + Math.floor(rnd() * 3.2);
      const sign = rnd() < 0.72 ? 1 : -0.8;
      const amp = (0.06 + rnd() * 0.12) * sign;
      for (let dy = -rad; dy <= rad; dy++) {
        const py = (gy + dy + S) % S;
        for (let dx = -rad; dx <= rad; dx++) {
          const px = (gx + dx + S) % S;
          const w = Math.max(0, 1 - Math.hypot(dx, dy) / (rad + 0.5));
          heightField[py * S + px] += amp * w;
        }
      }
    }

    // Generate matched Albedo, Normal & Roughness maps
    const albCanvas = document.createElement('canvas');
    const nrmCanvas = document.createElement('canvas');
    const rghCanvas = document.createElement('canvas');
    albCanvas.width = nrmCanvas.width = rghCanvas.width = S;
    albCanvas.height = nrmCanvas.height = rghCanvas.height = S;

    const albCtx = albCanvas.getContext('2d')!;
    const nrmCtx = nrmCanvas.getContext('2d')!;
    const rghCtx = rghCanvas.getContext('2d')!;
    const albImg = albCtx.createImageData(S, S);
    const nrmImg = nrmCtx.createImageData(S, S);
    const rghImg = rghCtx.createImageData(S, S);

    const strength = 3.2;
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S;
      const yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S;
        const xp = (x + 1) % S;
        const h = heightField[y * S + x];
        const hL = heightField[y * S + xm];
        const hR = heightField[y * S + xp];
        const hU = heightField[ym * S + x];
        const hD = heightField[yp * S + x];

        // Normal via central differences
        let nx = (hL - hR) * strength;
        let ny = (hU - hD) * strength;
        let nz = 1.0;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;

        const idx = (y * S + x) * 4;
        // Dusty S-type silicate regolith (155..215 gray/warm taupe)
        const grain = (hash3(x, y, 7) - 0.5) * 14;
        const base = THREE.MathUtils.clamp(168 + (h - 0.5) * 95 + grain, 125, 226);
        albImg.data[idx] = THREE.MathUtils.clamp(base * 1.02, 0, 255);
        albImg.data[idx + 1] = THREE.MathUtils.clamp(base * 0.98, 0, 255);
        albImg.data[idx + 2] = THREE.MathUtils.clamp(base * 0.92, 0, 255);
        albImg.data[idx + 3] = 255;

        nrmImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        nrmImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        nrmImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        nrmImg.data[idx + 3] = 255;

        const rgh = THREE.MathUtils.clamp(Math.round((0.94 - (h - 0.45) * 0.24) * 255), 192, 248);
        rghImg.data[idx] = rgh;
        rghImg.data[idx + 1] = rgh;
        rghImg.data[idx + 2] = rgh;
        rghImg.data[idx + 3] = 255;
      }
    }

    albCtx.putImageData(albImg, 0, 0);
    nrmCtx.putImageData(nrmImg, 0, 0);
    rghCtx.putImageData(rghImg, 0, 0);

    const albedoMap = new THREE.CanvasTexture(albCanvas);
    albedoMap.colorSpace = THREE.SRGBColorSpace;
    const normalMap = new THREE.CanvasTexture(nrmCanvas);
    normalMap.colorSpace = THREE.NoColorSpace;
    const roughnessMap = new THREE.CanvasTexture(rghCanvas);
    roughnessMap.colorSpace = THREE.NoColorSpace;

    for (const tex of [albedoMap, normalMap, roughnessMap]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3, 2);
      tex.anisotropy = 4;
    }

    return { albedoMap, normalMap, roughnessMap };
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    const { albedoMap, normalMap, roughnessMap } = this.createAsteroidPbrTextures();

    const rockMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: albedoMap,
      normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap,
      roughness: 0.94,
      metalness: 0.03,
      emissive: 0x1a1917,
      emissiveIntensity: 0.22,
    });

    const boulderMat = new THREE.MeshStandardMaterial({
      map: albedoMap,
      roughnessMap,
      roughness: 0.92,
      metalness: 0.04,
      color: 0xd8d0c6,
      emissive: 0x181715,
      emissiveIntensity: 0.20,
    });

    const boulderProtos = [
      buildFracturedBoulderGeo(101),
      buildFracturedBoulderGeo(219),
      buildFracturedBoulderGeo(347),
    ];

    // 1. Primary Didymos (~780m spinning-top rubble pile with 38,400 smooth tris & ~840 embedded boulders)
    const rMain = DIDYMOS_INFO.radius;
    this.didymosMesh = new THREE.Mesh(
      buildBodyGeometry(rMain, 160, 120, (d, r, o) => sampleDidymosSurface(d, r, o)),
      rockMat
    );
    populateSurfaceBoulders(
      this.didymosMesh,
      rMain,
      (d, r, o) => sampleDidymosSurface(d, r, o),
      boulderProtos,
      840,
      11,
      boulderMat,
      true,
      false
    );
    this.detailGroup.add(this.didymosMesh);

    // 2. Binary companion Dimorphos (~160m with reshaped flattened DART impact face, central ridge & tumbling body)
    this.dimorphosGroup = new THREE.Group();
    this.dimorphosBody = new THREE.Group();
    const rMoon = 0.088;
    const dimMesh = new THREE.Mesh(
      buildBodyGeometry(rMoon, 96, 72, (d, r, o) => sampleDimorphosSurface(d, r, o)),
      rockMat
    );
    populateSurfaceBoulders(
      dimMesh,
      rMoon,
      (d, r, o) => sampleDimorphosSurface(d, r, o),
      boulderProtos,
      420,
      29,
      boulderMat,
      false,
      true
    );
    this.dimorphosBody.add(dimMesh);

    // Delicate sunlit conical ejecta ray fan emerging directly from the reshaped DART impact basin
    const ejectaFanGeo = new THREE.ConeGeometry(rMoon * 1.15, 0.42, 24, 1, true);
    ejectaFanGeo.translate(0, 0.21, 0);
    ejectaFanGeo.rotateX(Math.PI / 2);
    this.ejectaFanMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.20 } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        void main() {
          #include <logdepthbuf_fragment>
          float along = smoothstep(0.05, 0.88, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y));
          float rim = pow(abs(dot(normalize(vWorldNormal), normalize(vViewDir))), 1.5);
          float rays = 0.65 + 0.35 * sin(vUv.x * 38.0 + uTime * 0.25) * cos(vUv.x * 19.0 - 1.2);
          float alpha = along * rim * rays * uOpacity;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(vec3(0.92, 0.90, 0.86) * alpha, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const ejectaFanMesh = new THREE.Mesh(ejectaFanGeo, this.ejectaFanMat);
    ejectaFanMesh.position.copy(CRATER_DIR).multiplyScalar(rMoon * 0.68);
    ejectaFanMesh.lookAt(CRATER_DIR.clone().multiplyScalar(2));
    this.dimorphosBody.add(ejectaFanMesh);

    this.dimorphosGroup.add(this.dimorphosBody);

    // 3. Dual-filament anti-sunward DART ejecta dust tail (Hubble/JWST post-impact split stream)
    const tailGeo = new THREE.ConeGeometry(0.145, 2.35, 24, 1, true);
    tailGeo.translate(0, 1.175, 0);
    tailGeo.rotateX(Math.PI / 2);
    this.tailMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.26 } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vViewDir;
        void main() {
          #include <logdepthbuf_fragment>
          float fromOrigin = smoothstep(0.0, 0.86, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
          float rimSoft = pow(abs(dot(normalize(vWorldNormal), normalize(vViewDir))), 1.45);
          float streak = 0.70 + 0.30 * sin(vUv.x * 32.0 + vUv.y * 7.0 - uTime * 0.35);
          float alpha = fromOrigin * rimSoft * streak * uOpacity;
          if (alpha < 0.004) discard;
          vec3 col = mix(vec3(0.76, 0.84, 0.96), vec3(0.95, 0.89, 0.81), 1.0 - vUv.y);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.tailMesh = new THREE.Mesh(tailGeo, this.tailMat);

    // Secondary split filament observed in HST post-impact images (~7 deg off main dust axis)
    const splitTailGeo = new THREE.ConeGeometry(0.095, 1.85, 20, 1, true);
    splitTailGeo.translate(0, 0.925, 0);
    splitTailGeo.rotateX(Math.PI / 2);
    const splitTailMesh = new THREE.Mesh(splitTailGeo, this.tailMat);
    splitTailMesh.rotation.y = THREE.MathUtils.degToRad(7.2);
    splitTailMesh.rotation.x = THREE.MathUtils.degToRad(2.8);
    this.tailMesh.add(splitTailMesh);

    this.dimorphosGroup.add(this.tailMesh);

    // Fine sunlit drifting ejecta particles along the twin tail
    const PCOUNT = 520;
    const ejPos = new Float32Array(PCOUNT * 3);
    const ejPhase = new Float32Array(PCOUNT);
    const ejSize = new Float32Array(PCOUNT);
    const rndP = makeRandom(77411);
    for (let i = 0; i < PCOUNT; i++) {
      const ang = rndP() * Math.PI * 2;
      const spread = 0.015 + rndP() * 0.055;
      ejPos[i * 3] = Math.cos(ang) * spread;
      ejPos[i * 3 + 1] = Math.sin(ang) * spread;
      ejPos[i * 3 + 2] = 0.06 + rndP() * 2.25;
      ejPhase[i] = rndP();
      ejSize[i] = 1.4 + rndP() * 3.0;
    }
    const ejGeo = new THREE.BufferGeometry();
    ejGeo.setAttribute('position', new THREE.BufferAttribute(ejPos, 3));
    ejGeo.setAttribute('aPhase', new THREE.BufferAttribute(ejPhase, 1));
    ejGeo.setAttribute('aSize', new THREE.BufferAttribute(ejSize, 1));
    this.ejectaMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.78 } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          float flow = fract(aPhase + uTime * 0.14);
          vec3 p = vec3(position.x * (0.45 + flow * 2.6), position.y * (0.45 + flow * 2.6), 0.06 + flow * 2.40);
          vAlpha = smoothstep(0.0, 0.12, flow) * (1.0 - smoothstep(0.35, 1.0, flow));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(aSize * (1.15 - flow * 0.45), 1.0, 4.2);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          #include <logdepthbuf_fragment>
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          float spark = (1.0 - smoothstep(0.1, 1.0, r)) * vAlpha * uOpacity;
          if (spark < 0.005) discard;
          gl_FragColor = vec4(vec3(0.95, 0.90, 0.82) * spark, spark);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ejectaPoints = new THREE.Points(ejGeo, this.ejectaMat);
    this.tailMesh.add(ejectaPoints);

    this.detailGroup.add(this.dimorphosGroup);

    // 4. ESA Hera 2026 orbiting boulder debris swarm (~260 drifting fragments around the binary)
    const SWARM_COUNT = 260;
    this.boulderSwarmMesh = new THREE.InstancedMesh(boulderProtos[0], boulderMat, SWARM_COUNT);
    const rndSwarm = makeRandom(202611);
    for (let i = 0; i < SWARM_COUNT; i++) {
      const inDimorphosBand = rndSwarm() < 0.55;
      const orbR = inDimorphosBand
        ? 0.48 + rndSwarm() * 0.24
        : 0.34 + rndSwarm() * 0.68;
      const baseSize = 0.003 + Math.pow(rndSwarm(), 1.9) * 0.008;
      const u = rndSwarm() * 2 - 1;
      const th = rndSwarm() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      this.swarmOrbiters.push({
        radius: orbR,
        angle: rndSwarm() * Math.PI * 2,
        speed: (0.08 + 0.14 / Math.max(0.34, orbR)) * (rndSwarm() < 0.9 ? 1 : -0.7),
        inclination: (rndSwarm() - 0.5) * 0.38,
        phase: rndSwarm() * Math.PI * 2,
        size: new THREE.Vector3(
          baseSize * (0.85 + rndSwarm() * 0.5),
          baseSize * (0.65 + rndSwarm() * 0.45),
          baseSize * (0.85 + rndSwarm() * 0.5)
        ),
        spinAxis: new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th)).normalize(),
        spinSpeed: (rndSwarm() - 0.5) * 1.4,
      });
      const shade = 0.72 + rndSwarm() * 0.44;
      this.boulderSwarmMesh.setColorAt(i, new THREE.Color(shade * 1.03, shade * 0.99, shade * 0.93));
    }
    if (this.boulderSwarmMesh.instanceColor) this.boulderSwarmMesh.instanceColor.needsUpdate = true;
    this.detailGroup.add(this.boulderSwarmMesh);
  }

  public computeWorldPos(simDate: Date, scaleSystem: ScaleSystem, out = this.worldPos): Vec3D {
    const days = (simDate.getTime() - Date.UTC(2000, 0, 1, 12, 0, 0)) / DAY_MS;
    const meanMotion = (Math.PI * 2) / DIDYMOS_INFO.orbitalDays;
    const angle = 0.88 + days * meanMotion;
    const inc = THREE.MathUtils.degToRad(DIDYMOS_INFO.inclinationDeg);

    // Position along inner Asteroid Belt region respecting ScaleSystem mapping
    const auR = scaleSystem.mapBeltRadius(DIDYMOS_INFO.au);

    out.x = Math.cos(angle) * auR;
    out.y = Math.sin(angle) * Math.sin(inc) * auR;
    out.z = Math.sin(angle) * Math.cos(inc) * auR;
    return out;
  }

  public update(
    simDate: Date,
    elapsedSec: number,
    scaleSystem: ScaleSystem,
    originWorldPos: Vec3D,
    cameraWorldPos: THREE.Vector3,
    sunWorldPos: THREE.Vector3
  ): void {
    this.computeWorldPos(simDate, scaleSystem, this.worldPos);

    if (scaleSystem.lineupMix > 0.25) {
      this.pivot.visible = false;
      return;
    }
    this.pivot.visible = true;
    this.pivot.position.set(
      this.worldPos.x - originWorldPos.x,
      this.worldPos.y - originWorldPos.y,
      this.worldPos.z - originWorldPos.z
    );

    const distCam = cameraWorldPos.distanceTo(this.pivot.position);
    const showDetail = distCam < 24.0;
    this.beaconSprite.visible = distCam >= 4.0;

    if (showDetail) {
      if (!this.initialized) this.ensureInitialized();
      this.detailGroup.visible = true;
      // Realistic rapid 2.26h rotation of Didymos + 11.37h orbit of Dimorphos
      this.didymosMesh.rotation.y = elapsedSec * 0.42;

      const moonOrbitAng = elapsedSec * 0.14;
      const moonDist = 0.56;
      this.dimorphosGroup.position.set(
        Math.cos(moonOrbitAng) * moonDist,
        Math.sin(moonOrbitAng * 0.5) * 0.032,
        Math.sin(moonOrbitAng) * moonDist
      );
      // Keep Dimorphos frame facing Didymos while dimorphosBody shows slow post-DART barrel-roll tumble
      this.dimorphosGroup.lookAt(0, 0, 0);
      this.dimorphosBody.rotation.set(
        Math.sin(elapsedSec * 0.23) * 0.42,
        elapsedSec * 0.31,
        Math.cos(elapsedSec * 0.17) * 0.52
      );
      this.pivot.updateMatrixWorld(true);

      // Animate orbiting Hera boulder debris swarm
      for (let i = 0; i < this.swarmOrbiters.length; i++) {
        const orb = this.swarmOrbiters[i];
        const ang = orb.angle + elapsedSec * orb.speed;
        this.swarmDummy.position.set(
          Math.cos(ang) * orb.radius,
          Math.sin(ang + orb.phase) * orb.inclination * orb.radius,
          Math.sin(ang) * orb.radius
        );
        this.swarmDummy.quaternion.setFromAxisAngle(orb.spinAxis, elapsedSec * orb.spinSpeed);
        this.swarmDummy.scale.copy(orb.size);
        this.swarmDummy.updateMatrix();
        this.boulderSwarmMesh.setMatrixAt(i, this.swarmDummy.matrix);
      }
      this.boulderSwarmMesh.instanceMatrix.needsUpdate = true;

      // Keep dual DART dust tail pointing cleanly anti-sunward
      this.dimorphosGroup.getWorldPosition(this.dimorphosWorldPos);
      this.antiSunDir.subVectors(this.dimorphosWorldPos, sunWorldPos).normalize();
      this.tailMesh.lookAt(
        this.dimorphosWorldPos.x + this.antiSunDir.x,
        this.dimorphosWorldPos.y + this.antiSunDir.y,
        this.dimorphosWorldPos.z + this.antiSunDir.z
      );
      this.tailMat.uniforms.uTime.value = elapsedSec;
      this.ejectaFanMat.uniforms.uTime.value = elapsedSec;
      this.ejectaMat.uniforms.uTime.value = elapsedSec;
    } else if (this.initialized) {
      this.detailGroup.visible = false;
    }
  }
}
