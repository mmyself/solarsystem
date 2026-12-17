import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRandom } from './proceduralTextures.ts';

export function createMarshLeaf(width: number, height: number, bend: number) {
  const geo = new THREE.PlaneGeometry(width, height, 2, 7);
  const pos = geo.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / height + 0.5, 0, 1);
    const x = pos.getX(i) * (1 - 0.98 * t ** 2);
    const midrib = i % 3 === 1;
    pos.setXYZ(i, x + bend * 0.34 * t * t, t * height, bend * t ** 3 + (midrib ? width * 0.2 : 0));
    const light = (0.32 + 0.78 * t) * (midrib ? 1.13 : 0.89);
    colors.push(light * (0.65 + 0.54 * t), light, light * 0.72);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createPondFlower(kind: 'iris' | 'purple' | 'yellow') {
  const petals: THREE.BufferGeometry[] = [];
  const iris = kind === 'iris';
  const purple = kind === 'purple';
  const base = new THREE.Color(purple ? 0x782472 : 0xdd6410);
  const edge = new THREE.Color(purple ? 0xffc6ff : 0xffed62);
  const color = new THREE.Color();
  const count = iris ? 3 : purple ? 9 : 6;
  for (let layer = 0; layer < 2; layer++) {
    for (let n = 0; n < count; n++) {
      const angle = (n + layer * 0.5) * 2 * Math.PI / count;
      const geo = new THREE.PlaneGeometry(1, 1, 4, 6);
      const pos = geo.getAttribute('position');
      const colors: number[] = [];
      for (let i = 0; i < pos.count; i++) {
        const t = pos.getY(i) + 0.5;
        const across = pos.getX(i) * 2;
        const shape = Math.max(0, Math.sin(t * Math.PI)) ** (purple ? 0.8 : 0.46);
        const width = iris ? (layer ? 0.019 : 0.037) : purple ? 0.031 : 0.042;
        const r = 0.009 + t * (iris ? 0.085 : purple ? 0.115 : 0.078) * (layer ? 0.58 : 1);
        const rise = iris && !layer ? 0.044 * Math.sin(t * Math.PI) - 0.046 * t * t
          : (layer ? 0.092 : 0.053) * t ** 1.6;
        const y = rise + 0.014 * across * across * shape + 0.007 * t * Math.sin(3.7 * n);
        pos.setXYZ(i, width * across * shape, y - (iris ? 0 : 0.018), r);
        color.copy(base).lerp(edge, 0.15 + t * 0.8).multiplyScalar(1 - 0.18 * Math.abs(across));
        colors.push(color.r, color.g, color.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.rotateY(angle);
      geo.computeVertexNormals();
      petals.push(geo);
    }
  }
  const geometry = mergeGeometries(petals);
  // The outer whorl is complete on its own in the lighter XR preset.
  return { geometry, liteCount: geometry.getIndex()!.count / 2 };
}

export function createLilyHeart() {
  const geo = new THREE.SphereGeometry(1, 28, 7);
  const pos = geo.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const ridge = (i % 29) % 2;
    const radius = 0.027 + ridge * 0.004;
    const tip = y > 0 ? (1 - y * y) * ridge : 0;
    pos.setXYZ(i, pos.getX(i) * radius, 0.028 * y + 0.016 * tip, pos.getZ(i) * radius);
    colors.push(1, 0.36 + 0.27 * y + 0.25 * tip, 0.018 + 0.06 * tip);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createLilyPad() {
  const geo = new THREE.CircleGeometry(0.28, 40, 0.16, 2 * Math.PI - 0.32);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const colors = [0.58, 0.7, 0.46];
  for (let i = 1; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const r = 1 + 0.07 * Math.cos(3 * a) + 0.025 * Math.sin(7 * a);
    pos.setXYZ(i, pos.getX(i) * r, 0.002 + 0.003 * Math.sin(a * 4), pos.getZ(i) * r);
    colors.push(1.23, 0.97 + 0.08 * Math.cos(a * 5), 0.64);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// Overlapping pads rest on one another instead of cutting through each other's curled rims.
export function createPadLayers() {
  const pads: { x: number; z: number; radius: number; layer: number }[] = [];
  return (x: number, z: number, radius: number) => {
    const occupied = new Set<number>();
    for (const pad of pads) {
      if ((pad.x - x) ** 2 + (pad.z - z) ** 2 < (pad.radius + radius) ** 2) occupied.add(pad.layer);
    }
    let layer = 0;
    while (occupied.has(layer)) layer++;
    pads.push({ x, z, radius, layer });
    return 0.004 + layer * 0.008;
  };
}

export function createLilyVeins() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e3ebd9';
  ctx.fillRect(0, 0, 256, 256);
  ctx.translate(128, 128);
  const rnd = makeRandom(854);
  for (let i = 0; i < 750; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(92,82,26,0.18)' : 'rgba(192,212,125,0.32)';
    ctx.beginPath();
    ctx.arc(rnd() * 256 - 128, rnd() * 256 - 128, 0.5 + 2.6 * rnd(), 0, 2 * Math.PI);
    ctx.fill();
  }
  for (let i = 0; i < 18; i++) {
    ctx.rotate(Math.PI / 9);
    ctx.strokeStyle = 'rgba(110,129,53,0.46)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(42, 10 * rnd(), 116, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,183,0.87)';
    ctx.beginPath();
    for (let j = 1; j < 8; j++) {
      ctx.moveTo(j * 14, 1);
      ctx.lineTo(j * 14 + 13, (j % 2 ? 1 : -1) * (3 + j * 2));
    }
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createHeronWing(side: number, outer: boolean) {
  const wing = new THREE.PlaneGeometry(1, 1, 48, 6);
  const pos = wing.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const span = pos.getX(i) + 0.5;
    const chord = 0.5 - pos.getY(i);
    const feather = Math.sin(span * Math.PI * (outer ? 8 : 12)) ** 2;
    const taper = outer ? 0.88 - 0.8 * span ** 2 : 1 - 0.12 * span;
    const length = (0.23 + feather * (outer ? 0.037 : 0.019)) * taper;
    const z = 0.085 - length * chord - (outer ? 0.145 * span ** 2 : 0);
    pos.setXYZ(i, side * span * (outer ? 0.35 : 0.32), 0.036 * Math.sin(chord * Math.PI) - 0.02 * chord, z);
    const tone = (1.12 - chord * 0.63) * (0.91 + 0.16 * feather);
    colors.push(tone * 0.92, tone, tone * 1.09);
  }
  wing.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  wing.computeVertexNormals();
  return wing;
}

export function createHeronNeck(upper: boolean) {
  const length = upper ? 0.22 : 0.23;
  const geo = new THREE.CylinderGeometry(upper ? 0.022 : 0.03, upper ? 0.03 : 0.059, length, 16, 16);
  geo.translate(0, length / 2, 0);
  const pos = geo.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / length;
    const curve = upper ? -0.028 * Math.sin(Math.PI * t) : 0.038 * Math.sin(2 * Math.PI * t) * (1 - t);
    const streak = !upper && pos.getZ(i) > 0 && Math.abs(pos.getX(i)) < 0.015;
    const shade = streak ? 0.12 + 0.5 * t : 0.93;
    colors.push(shade, shade, shade * 1.04);
    pos.setZ(i, pos.getZ(i) + curve);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createFishBody() {
  const geo = new THREE.SphereGeometry(1, 24, 14);
  const pos = geo.getAttribute('position');
  const colors: number[] = [];
  const color = new THREE.Color();
  const back = new THREE.Color(0x344735);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const taper = 1 + 0.34 * z;
    pos.setXYZ(i, pos.getX(i) * taper, y * taper, z);
    color.setHex(0xf1edcf).lerp(back, THREE.MathUtils.smoothstep(y, -0.5, 0.86));
    colors.push(color.r, color.g, color.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createFishTail() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.16, 0);
  shape.lineTo(0, 0.23);
  shape.quadraticCurveTo(0.8, 1, 1, 1);
  shape.lineTo(0.63, 0);
  shape.lineTo(1, -0.95);
  shape.lineTo(0, -0.23);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateY(Math.PI / 2);
  return geo;
}

// Bake the soft contact shade of the existing plants once, without another shadow pass.
export function createPondShade(u: number, z: number, rx: number, rz: number) {
  const bounds = new THREE.Vector4(u, z, rx * 2.4, rz * 2.4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 512, 512);
  ctx.setTransform(512 / bounds.z, 0, 0, -512 / bounds.w, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  const stamp = (x: number, y: number, radius: number) => {
    const grad = ctx.createRadialGradient(x - u, y - z, 0, x - u, y - z, radius);
    grad.addColorStop(0, 'rgba(0,0,0,0.89)');
    grad.addColorStop(0.54, 'rgba(0,0,0,0.68)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - u - radius, y - z - radius, 2 * radius, 2 * radius);
  };
  return { bounds, texture, stamp };
}

export function createPondSpray() {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshBasicMaterial({
    color: 0xe1eff6, transparent: true, opacity: 0, depthWrite: false,
  }), 28);
  const rnd = makeRandom(771);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < mesh.count; i++) {
    const angle = i * 2.4;
    const r = 0.08 + 0.42 * rnd();
    const size = 0.006 + 0.013 * rnd();
    dummy.position.set(Math.cos(angle) * r, 0.07 + 0.45 * rnd(), Math.sin(angle) * r);
    dummy.scale.set(size, size * 1.75, size);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.visible = false;
  mesh.renderOrder = 3;
  return mesh;
}

export function animatePondSplash(
  spray: ReturnType<typeof createPondSpray>, ripple: THREE.Vector3, age: number, brightness: number, fish: boolean
) {
  const t = age / (fish ? 0.56 : 0.48);
  const wave = age / (fish ? 1.45 : 1.4);
  ripple.set(spray.position.x, spray.position.z, wave < 1 ? wave : -1);
  spray.visible = t < 1;
  if (spray.visible) {
    const width = 0.24 + t * (fish ? 1.5 : 1.1);
    spray.scale.set(width, 4 * t * (1 - t) * (fish ? 1.2 : 0.8), width);
    spray.material.opacity = brightness * (1 - t * t);
  }
  return wave < 1 ? age : -1;
}
