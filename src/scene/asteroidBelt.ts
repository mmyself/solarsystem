import * as THREE from 'three';
import { MeshLambertNodeMaterial, StorageInstancedBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import {
  Fn,
  cos,
  cross,
  instancedBufferAttribute,
  instanceIndex,
  normalLocal,
  positionLocal,
  sin,
  storage,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import type { AppRenderer } from '../core/rendererTypes.ts';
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
  orbitSpeed: Float32Array;
  basePosAttr: StorageInstancedBufferAttribute;
  orbitOutAttr: StorageInstancedBufferAttribute;
  scaleAttr: THREE.InstancedBufferAttribute;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  computeNode: any;
}

// Rotate vector v by unit quaternion q = (x, y, z, w) in TSL.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function tslQuatRotate(v: any, q: any) {
  const qv = q.xyz;
  const t = cross(qv, v).mul(2.0);
  return v.add(t.mul(q.w)).add(cross(qv, t));
}

export class AsteroidBelt {
  public readonly group = new THREE.Group();
  public readonly useGpuCompute: boolean;
  private buckets: BeltBucket[] = [];
  private lut = new Float64Array(BELT_LUT_N);
  private simAngleUniform = uniform(0);
  private sunPosUniform = { value: new THREE.Vector3(0, 0, 0) };
  private computeRenderer: WebGPURenderer | null = null;
  private xrActive = false;
  private lodRatio = 1.0;

  constructor(useGpuCompute = false) {
    this.group.name = 'AsteroidBelt';
    this.useGpuCompute = useGpuCompute;
    this.init();
  }

  public setComputeRenderer(renderer: AppRenderer): void {
    const r = renderer as { isWebGPURenderer?: boolean; backend?: { isWebGPUBackend?: boolean }; compute?: unknown };
    if (this.useGpuCompute && r.backend?.isWebGPUBackend && typeof r.compute === 'function') {
      this.computeRenderer = renderer as WebGPURenderer;
    } else {
      this.computeRenderer = null;
    }
  }

  public get isComputeActive(): boolean {
    return this.useGpuCompute && this.computeRenderer !== null;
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

      const basePosArray = new Float32Array(n * 4);
      const orbitOutArray = new Float32Array(n * 4);
      const scaleArray = new Float32Array(n * 3);
      const basePosAttr = new StorageInstancedBufferAttribute(basePosArray, 4);
      const orbitOutAttr = new StorageInstancedBufferAttribute(orbitOutArray, 4);
      const scaleAttr = new THREE.InstancedBufferAttribute(scaleArray, 3);
      const quatAttr = new THREE.InstancedBufferAttribute(q, 4);

      const basePosStorage = storage(basePosAttr, 'vec4', n);
      const orbitOutStorage = storage(orbitOutAttr, 'vec4', n);

      // True GPU Compute Shader for differential Keplerian orbital motion ((2.7 / rAU)^1.5)
      const computeNode = this.useGpuCompute
        ? Fn(() => {
            const idx = instanceIndex;
            const base = basePosStorage.element(idx);
            const theta = this.simAngleUniform.mul(base.w);
            const c = cos(theta);
            const s = sin(theta);
            const rx = base.x.mul(c).add(base.z.mul(s));
            const rz = base.x.negate().mul(s).add(base.z.mul(c));
            orbitOutStorage.element(idx).assign(vec4(rx, base.y, rz, theta));
          })().compute(n)
        : null;

      const mat = new MeshLambertNodeMaterial({ flatShading: true });
      const aScale = instancedBufferAttribute(scaleAttr, 'vec3') as any;
      const aQuat = instancedBufferAttribute(quatAttr, 'vec4') as any;
      const aBasePos = instancedBufferAttribute(basePosAttr, 'vec4') as any;
      const localScaled = positionLocal.mul(aScale);
      const localRotated = tslQuatRotate(localScaled, aQuat);

      if (this.useGpuCompute) {
        mat.positionNode = localRotated.add(orbitOutStorage.element(instanceIndex).xyz);
      } else {
        const theta = this.simAngleUniform.mul(aBasePos.w);
        const c = cos(theta);
        const s = sin(theta);
        const rx = aBasePos.x.mul(c).add(aBasePos.z.mul(s));
        const rz = aBasePos.x.negate().mul(s).add(aBasePos.z.mul(c));
        mat.positionNode = localRotated.add(vec3(rx, aBasePos.y, rz));
      }
      mat.normalNode = tslQuatRotate(normalLocal, aQuat);

      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;

      // Identity instance matrices: positioning & orientation are driven on GPU via compute / TSL nodes.
      const matArr = mesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < n; i++) {
        const a = rocks[i];
        const o = i * 16;
        matArr[o] = 1;
        matArr[o + 5] = 1;
        matArr[o + 10] = 1;
        matArr[o + 15] = 1;

        dir[i * 3] = a.dx;
        dir[i * 3 + 1] = a.dy;
        dir[i * 3 + 2] = a.dz;
        size[i * 3] = a.sx;
        size[i * 3 + 1] = a.sy;
        size[i * 3 + 2] = a.sz;
        scaleArray[i * 3] = a.sx;
        scaleArray[i * 3 + 1] = a.sy;
        scaleArray[i * 3 + 2] = a.sz;
        quat.setFromEuler(euler.set(a.rx, a.ry, a.rz));
        q[i * 4] = quat.x;
        q[i * 4 + 1] = quat.y;
        q[i * 4 + 2] = quat.z;
        q[i * 4 + 3] = quat.w;
        lutIndex[i] = ((a.rAU - BELT_INNER_AU) / (BELT_OUTER_AU - BELT_INNER_AU)) * (BELT_LUT_N - 1);
        orbitSpeedAttr[i] = a.angSpeed;
        basePosArray[i * 4 + 3] = a.angSpeed;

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
      mesh.instanceMatrix.needsUpdate = true;
      quatAttr.needsUpdate = true;
      scaleAttr.needsUpdate = true;
      basePosAttr.needsUpdate = true;
      orbitOutAttr.needsUpdate = true;

      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

      this.group.add(mesh);
      this.buckets.push({
        mesh,
        maxCount: n,
        dir,
        quat: q,
        size,
        lutIndex,
        orbitSpeed: orbitSpeedAttr,
        basePosAttr,
        orbitOutAttr,
        scaleAttr,
        computeNode,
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

    for (const bucket of this.buckets) {
      const { maxCount, dir, size, lutIndex, orbitSpeed, basePosAttr, orbitOutAttr, scaleAttr } = bucket;
      const baseArr = basePosAttr.array as Float32Array;
      const outArr = orbitOutAttr.array as Float32Array;
      const scaleArr = scaleAttr.array as Float32Array;
      const angle = this.simAngleUniform.value;
      for (let i = 0; i < maxCount; i++) {
        const fi = lutIndex[i];
        const k = Math.min(BELT_LUT_N - 2, Math.max(0, fi | 0));
        const r = this.lut[k] + (this.lut[k + 1] - this.lut[k]) * (fi - k);

        const i3 = i * 3;
        const i4 = i * 4;
        const bx = dir[i3] * r;
        const by = dir[i3 + 1] * r * flatten;
        const bz = dir[i3 + 2] * r;
        const w = orbitSpeed[i];

        baseArr[i4] = bx;
        baseArr[i4 + 1] = by;
        baseArr[i4 + 2] = bz;
        baseArr[i4 + 3] = w;

        const theta = angle * w;
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        outArr[i4] = bx * c + bz * s;
        outArr[i4 + 1] = by;
        outArr[i4 + 2] = -bx * s + bz * c;
        outArr[i4 + 3] = theta;

        scaleArr[i3] = size[i3] * sizeScale;
        scaleArr[i3 + 1] = size[i3 + 1] * sizeScale;
        scaleArr[i3 + 2] = size[i3 + 2] * sizeScale;
      }
      basePosAttr.needsUpdate = true;
      orbitOutAttr.needsUpdate = true;
      scaleAttr.needsUpdate = true;
    }
  }

  public update(simDays: number, sunScenePos: THREE.Vector3): void {
    const baseAngle = -((simDays / (4.44 * 365.25)) % 1) * Math.PI * 2;
    this.simAngleUniform.value = baseAngle;
    this.sunPosUniform.value.copy(sunScenePos);
    if (this.group.visible && this.useGpuCompute && this.computeRenderer) {
      for (const bucket of this.buckets) {
        if (bucket.computeNode) {
          this.computeRenderer.compute(bucket.computeNode);
        }
      }
    }
  }
}
