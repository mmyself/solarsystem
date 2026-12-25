import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  clamp,
  cos,
  cross,
  dot,
  float,
  inversesqrt,
  max,
  mix,
  modelViewMatrix,
  normalLocal,
  normalView,
  normalize,
  positionLocal,
  positionView,
  pow,
  reflect,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { makeRandom } from './proceduralTextures.ts';

// After pavilion batching, vertices and lamp centres are both in coast space.
// Keep this local to the terrace instead of adding four lights to every material in the scene.
export function addTerraceLighting(
  materials: Array<THREE.MeshStandardMaterial | MeshStandardNodeMaterial>,
  lamps: THREE.Vector3[],
  intensity: THREE.IUniform<number>
): MeshStandardNodeMaterial[] {
  const uLampLevel = uniform(intensity.value);
  const lampNodes = lamps.map((p) => uniform(p));
  // Keep caller object in sync when intensity.value is mutated
  Object.defineProperty(intensity, 'value', {
    get: () => uLampLevel.value,
    set: (v: number) => {
      uLampLevel.value = v;
    },
    configurable: true,
  });

  const out: MeshStandardNodeMaterial[] = [];
  for (const material of materials) {
    const nodeMat =
      material instanceof MeshStandardNodeMaterial
        ? material
        : new MeshStandardNodeMaterial({
            color: material.color,
            map: material.map,
            bumpMap: material.bumpMap,
            bumpScale: material.bumpScale,
            roughness: material.roughness,
            metalness: material.metalness,
            side: material.side,
          });
    nodeMat.emissiveNode = Fn(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let pool: any = float(0.0);
      for (let i = 0; i < lampNodes.length; i++) {
        const delta = lampNodes[i].sub(positionLocal);
        const distSq = dot(delta, delta);
        const cone = float(1.0).sub(smoothstep(0.05, 3.7, dot(delta.xz, delta.xz)));
        const incidence = dot(normalLocal, delta).mul(inversesqrt(max(distSq, float(0.001))));
        pool = pool.add(cone.mul(float(0.12).add(max(float(0.0), incidence).mul(0.88))).div(float(0.37).add(distSq)));
      }
      return vec3(1.0, 0.54, 0.22).mul(pool).mul(uLampLevel);
    })();
    out.push(nodeMat);
  }
  return out;
}

export function createInteriorLight(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const light = ctx.createRadialGradient(61, 28, 4, 64, 47, 88);
  light.addColorStop(0, '#fff9dc');
  light.addColorStop(0.47, '#e6c49d');
  light.addColorStop(1, '#58463b');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x++) {
    const fold = 0.21 + 0.14 * Math.sin(x * 0.72);
    const edge = THREE.MathUtils.smoothstep(Math.abs(x - 64), 26, 48);
    ctx.fillStyle = `rgba(49,32,24,${edge * fold})`;
    ctx.fillRect(x, 0, 1, 128);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createWindowGlass(): MeshStandardNodeMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const reflection = ctx.createLinearGradient(0, 0, 0, 256);
  reflection.addColorStop(0, '#364855');
  reflection.addColorStop(0.38, '#87a1ae');
  reflection.addColorStop(0.49, '#a4b5ba');
  reflection.addColorStop(0.52, '#536566');
  reflection.addColorStop(1, '#283338');
  ctx.fillStyle = reflection;
  ctx.fillRect(0, 0, 256, 256);
  const rnd = makeRandom(294);
  for (let x = 0; x < 256; x++) {
    const height = 15 + 10 * Math.sin(x * Math.PI / 32) + 5 * Math.cos(x * Math.PI / 8) + rnd() * 5;
    ctx.fillStyle = 'rgba(36,51,38,0.55)';
    ctx.fillRect(x, 132 - height, 1, height);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  const glass = new MeshStandardNodeMaterial({ color: 0xafc3ce, metalness: 0.2, roughness: 0.16 });
  const mapNode = texture(map);
  glass.colorNode = Fn(() => {
    const ray = normalize(positionView.negate());
    const paneNormal = normalize(normalView);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const coastUp: any = normalize((modelViewMatrix as any).element(1).xyz);
    const reflected = reflect(ray, paneNormal);
    const skyUv = vec2(dot(reflected, cross(coastUp, paneNormal)), dot(reflected, coastUp)).mul(0.74).add(0.5);
    const sky = mapNode.sample(skyUv).rgb;
    const uvX = uv().x;
    const curtain = smoothstep(0.27, 0.39, abs(uvX.sub(0.5)));
    const folds = float(0.14).add(sin(uvX.mul(106.0)).mul(0.055)).add(cos(uvX.mul(59.0)).mul(0.032));
    const interior = vec3(0.025, 0.029, 0.027).add(vec3(1.0, 0.91, 0.8).mul(folds).mul(curtain));
    const fresnel = pow(clamp(float(1.0).sub(abs(dot(ray, paneNormal))), 0.0, 1.0), 3.0);
    return vec3(0.686, 0.765, 0.808).mul(mix(interior, sky, float(0.43).add(fresnel.mul(0.5))));
  })();
  return glass;
}

export function createWicker(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#272524';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    const light = ctx.createLinearGradient(0, y, 0, y + 7);
    light.addColorStop(0, '#a39887');
    light.addColorStop(1, '#49443c');
    ctx.fillStyle = light;
    for (let x = -(y % 16); x < 128; x += 16) ctx.fillRect(x, y, 15, 7);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 5);
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.009, roughness: 0.86 });
}

export function createTerracePavers(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const rnd = makeRandom(216);
  ctx.fillStyle = '#605b52';
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    for (let x = -(y % 128); x < 512; x += 128) {
      const shade = Math.floor(137 + rnd() * 26);
      ctx.fillStyle = `rgb(${shade + 7},${shade},${shade - 10})`;
      ctx.fillRect(x + 1, y + 1, 126, 62);
      ctx.fillStyle = 'rgba(255,245,224,0.32)';
      ctx.fillRect(x + 2, y + 1, 124, 1);
    }
  }
  for (let i = 0; i < 32000; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(50,38,24,0.18)' : 'rgba(255,246,240,0.23)';
    ctx.fillRect(512 * rnd(), 512 * rnd(), 1.5, 1.5);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.018, roughness: 0.91 });
}

export function addPavilionTrim(
  wall: THREE.Mesh<THREE.ExtrudeGeometry>,
  roof: THREE.Mesh<THREE.BoxGeometry>,
  metal: THREE.Material
): void {
  // ExtrudeGeometry's default UVs turn the boards sideways on the return walls.
  const { position, normal, uv } = wall.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const along = Math.abs(normal.getX(i)) > 0.5 ? position.getZ(i) : position.getX(i);
    uv.setXY(i, along, position.getY(i));
  }
  const { width, depth, height } = roof.geometry.parameters;
  const seam = new THREE.BoxGeometry(width - 0.02, 0.031, 0.025);
  for (let z = -depth / 2 + 0.18; z < depth / 2; z += 0.43) {
    const rib = new THREE.Mesh(seam, roof.material);
    rib.position.set(0, height / 2 + 0.012, z);
    roof.add(rib);
  }
  for (const side of [-1, 1]) {
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(width, 0.19, 0.045), metal);
    fascia.position.set(0, -0.02, side * depth / 2);
    roof.add(fascia);
  }
  const gutter = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, depth, 10), metal);
  gutter.rotation.x = Math.PI / 2;
  gutter.position.set(width / 2 + 0.035, -0.08, 0);
  roof.add(gutter);
}

export function createAwningPanel(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(-0.5, 0.22);
  shape.quadraticCurveTo(-0.5, 0.5, -0.37, 0.5);
  shape.lineTo(0.37, 0.5);
  shape.quadraticCurveTo(0.5, 0.5, 0.5, 0.22);
  shape.lineTo(0.5, -0.5);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 4);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5);
  return geo;
}
