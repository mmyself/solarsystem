import * as THREE from 'three';
import { ScaleSystem } from '../core/scaleSystem.ts';
import { fbm2D, makePerm, makeRandom } from './proceduralTextures.ts';

const BELT_INNER_AU = 2.06;
const BELT_OUTER_AU = 3.4;
const BELT_AU = 2.7;
const DESKTOP_COUNT = 20_000;
const XR_COUNT = 5_000;
const BELT_LUT_N = 256;

const KIRKWOOD_GAPS = [
  { au: 2.502, width: 0.03 },
  { au: 2.825, width: 0.024 },
  { au: 2.958, width: 0.016 },
  { au: 3.279, width: 0.032 },
];

const BELT_TAXA = [
  { share: 0.75, color: 0x5c5147 },
  { share: 0.17, color: 0x9b8568 },
  { share: 0.08, color: 0xa4a199 },
];

function createRockGeometry(seed: number, useOcta = false): THREE.BufferGeometry {
  const geo = useOcta ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 0);
  const pos = geo.attributes.position;
  const perm = makePerm(seed);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm2D(Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5, v.y * 0.5 + 0.5, perm, 3, 4);
    v.multiplyScalar(0.6 + n * 0.85);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

interface BeltBucket {
  mesh: THREE.InstancedMesh;
  maxCount: number;
  dir: Float32Array;
  quat: Float32Array;
  size: Float32Array;
  lutIndex: Float32Array;
  orbitAngle: Float32Array;
}

export class AsteroidBelt {
  public readonly group = new THREE.Group();
  private buckets: BeltBucket[] = [];
  private lut = new Float64Array(BELT_LUT_N);
  private simAngleUniform = { value: 0 };
  private sunPosUniform = { value: new THREE.Vector3(0, 0, 0) };
  private xrActive = false;
  private lodRatio = 1.0;

  constructor() {
    this.group.name = 'AsteroidBelt';
    this.init();
  }

  private init(): void {
    const rnd = makeRandom(20260726);
    const gapFactor = (rAU: number) => {
      let f = 1;
      for (const g of KIRKWOOD_GAPS) {
        const d = (rAU - g.au) / g.width;
        f *= 1 - 0.93 * Math.exp(-d * d);
      }
      return f;
    };

    interface RockRec {
      rAU: number;
      dx: number;
      dy: number;
      dz: number;
      rx: number;
      ry: number;
      rz: number;
      sx: number;
      sy: number;
      sz: number;
      angSpeed: number;
    }

    const rawBuckets: RockRec[][] = [[], [], []];
    let guard = 0;
    while (
      rawBuckets[0].length + rawBuckets[1].length + rawBuckets[2].length < DESKTOP_COUNT &&
      guard++ < DESKTOP_COUNT * 40
    ) {
      const rAU = BELT_INNER_AU + rnd() * (BELT_OUTER_AU - BELT_INNER_AU);
      const density = Math.exp(-Math.pow((rAU - 2.72) / 0.42, 2)) * gapFactor(rAU);
      if (rnd() > density) continue;

      const incAbs = Math.min(0.38, Math.abs(rnd() + rnd() + rnd() - 1.5) * 0.14);
      const inc = rnd() < 0.5 ? incAbs : -incAbs;
      const theta = rnd() * Math.PI * 2;
      const cosI = Math.cos(inc);
      const s = 0.004 + Math.pow(rnd(), 4.8) * 0.065;

      rawBuckets[Math.floor(rnd() * 3)].push({
        rAU,
        dx: Math.cos(theta) * cosI,
        dy: Math.sin(inc),
        dz: Math.sin(theta) * cosI,
        rx: rnd() * Math.PI * 2,
        ry: rnd() * Math.PI * 2,
        rz: rnd() * Math.PI * 2,
        sx: s,
        sy: s * (0.55 + rnd() * 0.7),
        sz: s * (0.7 + rnd() * 0.55),
        // Kepler's 3rd law relative angular speed: (2.7 / rAU)^1.5
        angSpeed: Math.pow(BELT_AU / rAU, 1.5),
      });
    }

    const color = new THREE.Color();
    const euler = new THREE.Euler();
    const quat = new THREE.Quaternion();

    for (let v = 0; v < 3; v++) {
      const rocks = rawBuckets[v];
      const n = rocks.length;
      const geo = createRockGeometry(1301 + v * 977, v > 0);
      const orbitSpeedAttr = new Float32Array(n);

      const dir = new Float32Array(n * 3);
      const q = new Float32Array(n * 4);
      const size = new Float32Array(n * 3);
      const lutIndex = new Float32Array(n);

      const mat = new THREE.MeshLambertMaterial({ flatShading: true });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uBeltAngle = this.simAngleUniform;
        shader.vertexShader =
          `attribute float aOrbSpeed;\nuniform float uBeltAngle;\n` +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `
            float ang = uBeltAngle * aOrbSpeed;
            float ca = cos(ang);
            float sa = sin(ang);
            vec4 wpBelt = instanceMatrix * vec4(transformed, 1.0);
            wpBelt.xz = mat2(ca, -sa, sa, ca) * wpBelt.xz;
            vec4 mvPosition = modelViewMatrix * wpBelt;
            gl_Position = projectionMatrix * mvPosition;
            `
          );
      };

      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;

      for (let i = 0; i < n; i++) {
        const a = rocks[i];
        dir[i * 3] = a.dx;
        dir[i * 3 + 1] = a.dy;
        dir[i * 3 + 2] = a.dz;
        size[i * 3] = a.sx;
        size[i * 3 + 1] = a.sy;
        size[i * 3 + 2] = a.sz;
        quat.setFromEuler(euler.set(a.rx, a.ry, a.rz));
        q[i * 4] = quat.x;
        q[i * 4 + 1] = quat.y;
        q[i * 4 + 2] = quat.z;
        q[i * 4 + 3] = quat.w;
        lutIndex[i] = ((a.rAU - BELT_INNER_AU) / (BELT_OUTER_AU - BELT_INNER_AU)) * (BELT_LUT_N - 1);
        orbitSpeedAttr[i] = a.angSpeed;

        let pick = rnd();
        let taxon = BELT_TAXA[0];
        for (const t of BELT_TAXA) {
          if ((pick -= t.share) <= 0) {
            taxon = t;
            break;
          }
        }
        color.setHex(taxon.color).multiplyScalar(0.8 + rnd() * 0.45);
        mesh.setColorAt(i, color);
      }

      geo.setAttribute('aOrbSpeed', new THREE.InstancedBufferAttribute(orbitSpeedAttr, 1));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

      this.group.add(mesh);
      this.buckets.push({
        mesh,
        maxCount: n,
        dir,
        quat: q,
        size,
        lutIndex,
        orbitAngle: orbitSpeedAttr,
      });
    }
  }

  public setXrPerformanceMode(inXr: boolean): void {
    this.xrActive = inXr;
    this.syncBucketCounts();
  }

  public setLodRatio(ratio: number): void {
    const clamped = Math.max(0.1, Math.min(1.0, ratio));
    if (Math.abs(clamped - this.lodRatio) < 0.02) return;
    this.lodRatio = clamped;
    this.syncBucketCounts();
  }

  private syncBucketCounts(): void {
    const baseRatio = this.xrActive ? XR_COUNT / DESKTOP_COUNT : 1;
    const ratio = baseRatio * this.lodRatio;
    for (const b of this.buckets) {
      b.mesh.count = Math.max(1, Math.floor(b.maxCount * ratio));
    }
  }

  public layout(scaleSystem: ScaleSystem): void {
    // Hide belt during side-by-side lineup mode
    this.group.visible = scaleSystem.lineupMix < 0.08;
    if (!this.group.visible) return;

    const beltR = scaleSystem.mapBeltRadius(BELT_AU);
    const artR = scaleSystem.getBeltArtisticRadius(BELT_AU);
    const sizeScale = beltR / artR;

    const compression = Math.log(43.0 / 27.5) / Math.log(5.202887 / 1.52371);
    const t = scaleSystem.mode === 'true-distances' ? 1 : scaleSystem.scaleT;
    const flatten = (1 - t) * compression + t;

    for (let k = 0; k < BELT_LUT_N; k++) {
      const rAU = BELT_INNER_AU + (BELT_OUTER_AU - BELT_INNER_AU) * (k / (BELT_LUT_N - 1));
      this.lut[k] = scaleSystem.mapBeltRadius(rAU);
    }

    for (const { mesh, maxCount, dir, quat, size, lutIndex } of this.buckets) {
      const arr = mesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < maxCount; i++) {
        const fi = lutIndex[i];
        const k = Math.min(BELT_LUT_N - 2, Math.max(0, fi | 0));
        const r = this.lut[k] + (this.lut[k + 1] - this.lut[k]) * (fi - k);

        const i3 = i * 3;
        const i4 = i * 4;
        const o = i * 16;
        const sx = size[i3] * sizeScale;
        const sy = size[i3 + 1] * sizeScale;
        const sz = size[i3 + 2] * sizeScale;

        const x = quat[i4];
        const y = quat[i4 + 1];
        const z = quat[i4 + 2];
        const w = quat[i4 + 3];
        const x2 = x + x;
        const y2 = y + y;
        const z2 = z + z;
        const xx = x * x2;
        const xy = x * y2;
        const xz = x * z2;
        const yy = y * y2;
        const yz = y * z2;
        const zz = z * z2;
        const wx = w * x2;
        const wy = w * y2;
        const wz = w * z2;

        arr[o] = (1 - (yy + zz)) * sx;
        arr[o + 1] = (xy + wz) * sx;
        arr[o + 2] = (xz - wy) * sx;
        arr[o + 3] = 0;
        arr[o + 4] = (xy - wz) * sy;
        arr[o + 5] = (1 - (xx + zz)) * sy;
        arr[o + 6] = (yz + wx) * sy;
        arr[o + 7] = 0;
        arr[o + 8] = (xz + wy) * sz;
        arr[o + 9] = (yz - wx) * sz;
        arr[o + 10] = (1 - (xx + yy)) * sz;
        arr[o + 11] = 0;
        arr[o + 12] = dir[i3] * r;
        arr[o + 13] = dir[i3 + 1] * r * flatten;
        arr[o + 14] = dir[i3 + 2] * r;
        arr[o + 15] = 1;
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public update(simDays: number, sunScenePos: THREE.Vector3): void {
    // Negative rotation for prograde counter-clockwise in XZ (+Y up)
    this.simAngleUniform.value = -((simDays / (4.44 * 365.25)) % 1) * Math.PI * 2;
    this.sunPosUniform.value.copy(sunScenePos);
  }
}
