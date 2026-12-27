import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn,
  dot,
  float,
  instanceIndex,
  max,
  modelViewMatrix,
  positionLocal,
  sin,
  smoothstep,
  select,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { CoastalUniforms } from '../shaders/geltingSky.ts';
import { makeRandom } from './proceduralTextures.ts';

// Applies WebGPU-safe wind sway via TSL positionNode (replaces legacy onBeforeCompile hook).
export function applySeaBreeze(
  material: THREE.MeshStandardMaterial | MeshStandardNodeMaterial,
  weather: CoastalUniforms,
  shortGrass = false,
  swayScale = 1.0
): MeshStandardNodeMaterial {
  const nodeMat =
    material instanceof MeshStandardNodeMaterial
      ? material
      : new MeshStandardNodeMaterial({
          color: material.color,
          map: material.map,
          normalMap: material.normalMap,
          normalScale: material.normalScale,
          roughnessMap: material.roughnessMap,
          aoMap: material.aoMap,
          alphaMap: material.alphaMap,
          vertexColors: material.vertexColors,
          roughness: material.roughness,
          metalness: material.metalness,
          side: material.side,
          flatShading: material.flatShading,
          transparent: material.transparent,
          opacity: material.opacity,
          alphaTest: material.alphaTest,
        });

  nodeMat.positionNode = Fn(() => {
    const instPhase = instanceIndex.toFloat().mul(vec2(1.618, 2.718));
    const phase = positionLocal.xz.add(instPhase).add(weather.uWind);
    const gust = float(0.58)
      .add(sin(dot(phase, vec2(0.52, 0.38))).mul(0.27))
      .add(sin(dot(phase, vec2(-0.83, 1.15))).mul(0.15));
    const flex = max(positionLocal.y, float(0.0));
    const strength = float(shortGrass ? 0.42 : 0.15).mul(float(swayScale)).mul(
      float(1.0).add(weather.uConditions.w.mul(0.86)).sub(weather.uConditions.y.mul(0.65))
    );
    const bend = vec2(0.31, 0.95).mul(gust).mul(flex).mul(strength);
    let y = positionLocal.y;
    if (shortGrass) {
      const distM = modelViewMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz.length();
      const rangeM = select(weather.uLite, float(10.0), float(23.0));
      y = y.sub(smoothstep(rangeM.mul(0.6), rangeM, distM).mul(0.21));
    }
    return vec3(positionLocal.x.add(bend.x), y, positionLocal.z.add(bend.y));
  })();

  if (material !== nodeMat) {
    Object.assign(material, { userData: { ...material.userData, replacedByNodeMat: nodeMat } });
  }
  return nodeMat;
}

// A shaded, irregular interior with overlapping sprays of folded leaves at the edges.
export function createCoastalCrown(radius: number, sprays: number) {
  const rnd = makeRandom(6421 + sprays);
  const pos: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const detail: number[] = [];
  const tint = new THREE.Color();
  const normal = new THREE.Vector3();
  const side = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const center = new THREE.Vector3();
  const vertex = (along: number, across: number, lift: number, light: number) => {
    pos.push(
      (center.x + forward.x * along + side.x * across + normal.x * lift) * radius,
      (center.y + forward.y * along + side.y * across + normal.y * lift) * radius,
      (center.z + forward.z * along + side.z * across + normal.z * lift) * radius
    );
    colors.push(tint.r * light, tint.g * light, tint.b * light);
  };
  const outline = (v: THREE.Vector3) =>
    0.86 + 0.11 * Math.sin(5 * v.x + v.y) * Math.cos(6 * v.z) + 0.065 * Math.sin(9 * v.y + 4 * v.z);

  const core = new THREE.IcosahedronGeometry(1, 1);
  const points = core.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    normal.fromBufferAttribute(points, i);
    center.copy(normal).multiplyScalar(outline(normal) * 0.92);
    tint.setRGB(0.44, 0.56, 0.31);
    vertex(0, 0, 0, 0.75 + 0.4 * normal.y);
    indices.push(i);
  }
  core.dispose();

  for (let i = 0; i < sprays; i++) {
    const yaw = i * 2.39996;
    const y = (i + 0.5) * 2 / sprays - 1;
    const r = Math.sqrt(1 - y * y);
    normal.set(Math.cos(yaw) * r, y, Math.sin(yaw) * r);
    side.set(-Math.sin(yaw), 0, Math.cos(yaw));
    forward.crossVectors(side, normal).applyAxisAngle(normal, rnd() * Math.PI * 2);
    side.crossVectors(normal, forward);
    const length = outline(normal) + 0.19 * rnd();
    const size = Math.min(0.38, 1.95 / Math.sqrt(sprays));
    for (let j = 0; j < 5; j++) {
      const step = j / 4;
      const sign = j % 2 ? 1 : -1;
      center.copy(normal).multiplyScalar(length - (1 - step) * size * 0.85);
      center.addScaledVector(forward, size * (step - 0.55) * 1.8);
      const w = size * (0.5 + rnd() * 0.35);
      const level = (0.9 + 0.42 * y) * (0.74 + rnd() * 0.52);
      tint.setRGB(level * (0.84 + 0.58 * rnd()), level, level * 0.72);
      const v = pos.length / 3;
      vertex(0, 0, 0, 0.53);
      vertex(w * 0.69, sign * w * 0.48, w * 0.27, 0.95);
      vertex(w * 0.69, sign * w * 1.36, w * 0.05, 1.32);
      vertex(w * 0.81, sign * w * 0.04, -w * 0.08, 0.81);
      vertex(-w * 0.25, sign * w * 0.74, -w * 0.12, 1.03);
      // Keep one leaf on every spray when the XR draw range omits the finer layers.
      const layer = j === 3 ? indices : detail;
      layer.push(v, v + 1, v + 3, v + 3, v + 1, v + 2, v, v + 4, v + 1, v + 1, v + 4, v + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices.concat(detail));
  geo.computeVertexNormals();
  return { geometry: geo, liteCount: indices.length };
}

// Local +Y points down from a willow bough so the free ends catch more wind than the roots.
export function createWillowSprays() {
  const rnd = makeRandom(531);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const detail: number[] = [];
  for (let i = 0; i < 76; i++) {
    const angle = i * 2.39996;
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    const length = 1.6 + rnd() * 1.8;
    const extent = 0.84 + rnd() * 0.78;
    const tint = 0.74 + 0.38 * rnd();
    const layer = i % 3 === 0 ? indices : detail;
    for (let j = 0; j <= 7; j++) {
      const t = j / 7;
      const r = 0.5 + extent * Math.sin(1.78 * t);
      const w = (0.06 + rnd() * 0.18) * (1 - t * t);
      const light = tint * (1.1 - 0.4 * t);
      const v = positions.length / 3;
      for (const side of [-1, 1]) {
        const across = side * w + 0.06 * Math.sin(j * 2 + angle);
        positions.push(x * r + z * across, length * t ** 1.4, z * r - x * across);
        colors.push(light, light, light * 0.84);
      }
      if (j > 0) layer.push(v - 2, v - 1, v, v, v - 1, v + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices.concat(detail));
  geometry.computeVertexNormals();
  return { geometry, liteCount: indices.length };
}
