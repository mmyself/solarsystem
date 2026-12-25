import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn,
  clamp,
  float,
  min,
  mix,
  positionLocal,
  select,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vertexColor,
} from 'three/tsl';
import { makePlaceholderTexture } from '../shaders/tslHelpers.ts';
import { textureCache } from '../core/textureCache.ts';
import { createCoastalCrown } from './coastalVegetation.ts';
import { makeRandom } from './proceduralTextures.ts';

// Approximate the gentle inland rise, leaving the dike, drainage channels and walkable ground untouched.
export function hinterlandRiseM(u: number, z: number): number {
  const moraine = THREE.MathUtils.smoothstep(z, 200, 1050) * THREE.MathUtils.smoothstep(u, -2000, -1100);
  return moraine * (14 + 5 * Math.sin(u / 310 + z / 190) + 3 * Math.sin(z / 127 - u / 195));
}

type Point = readonly [number, number];

// Breaks in the field hedges leave room for farm tracks and access to the two ponds.
const boundaries: readonly (readonly Point[])[] = [
  [[-600, 94], [-574, 71], [-544, 45], [-509, 18]],
  [[-454, 15], [-438, 32], [-424, 45]],
  [[-423, 52], [-423, 66]],
  [[-414, 25], [-377, 22], [-348, 25], [-322, 22]],
  [[-298, 25], [-296, 49], [-302, 85]],
  [[-705, 316], [-551, 232], [-510, 199], [-440, 123], [-405, 113]],
  [[-582, 122], [-520, 152], [-487, 166]],
  [[-424, 119], [-390, 108], [-327, 107], [-304, 110]],
  [[-282, 32], [-254, 49], [-254, 94], [-204, 102], [-159, 115], [-87, 116]],
  [[-237, 32], [-211, 39], [-165, 37], [-133, 32]],
  [[-106, 40], [-108, 58], [-118, 75], [-138, 84]],
  [[-75, 72], [-71, 98], [-75, 109]],
  [[-62, 162], [-36, 166], [-16, 164]],
  [[2, 165], [18, 164], [38, 161]],
  [[63, 144], [88, 142], [116, 144], [130, 131], [129, 101]],
  [[131, 87], [131, 55], [128, 36]],
  [[-79, 121], [-73, 193], [-67, 262]],
  [[-303, 268], [-239, 270], [-190, 274], [-184, 335], [-161, 449], [-132, 492]],
  [[-179, 271], [-166, 242], [-137, 247], [-81, 263], [-58, 283], [-64, 317], [-93, 347],
    [-164, 318], [-174, 284]],
  [[-124, 261], [-118, 315], [-95, 335]],
  [[-23, 475], [19, 367], [47, 255], [74, 163]],
  [[185, 36], [252, 40], [324, 48]],
  [[339, 36], [329, 255], [312, 394], [263, 506], [230, 581]],
  [[369, 96], [357, 194], [365, 307], [346, 431], [307, 535]],
  [[-970, 115], [-839, 91], [-785, 50], [-746, 78], [-710, 149]],
  [[-1530, 297], [-1220, 308], [-980, 415], [-812, 640]],
  [[-1140, 870], [-835, 806], [-614, 905], [-314, 926]],
  [[-218, 980], [122, 996], [368, 933], [501, 778]],
  [[545, 114], [790, 317], [964, 499], [1280, 567]],
];

function fieldShelter(lite: boolean) {
  const random = makeRandom(7305);
  const clumps: THREE.Matrix4[] = [];
  const crowns: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (const line of boundaries) {
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1];
      const dx = line[i][0] - x;
      const dz = line[i][1] - z;
      const len = Math.hypot(dx, dz);
      const distant = Math.abs(x) > 720 || z > 500;
      const garden = z < 170 && x > -630 && x < 160;
      const step = distant ? 12 : garden ? 2.7 : 4.2;
      for (let s = 0; s < len; s += step * (0.78 + random() * 0.62)) {
        const u = x + dx * s / len + random() * 1.6 - 0.8;
        const v = z + dz * s / len + random() * 1.6 - 0.8;
        const ground = -3.55 + hinterlandRiseM(u, v);
        const width = step * (0.5 + random() * 0.46);
        const height = (distant ? 3.6 : 1.3) + random() * (garden ? 1.1 : 2.2);
        dummy.position.set(u, ground + 0.32 * height, v);
        dummy.rotation.set(0, -Math.atan2(dz, dx) + 0.4 * random(), 0);
        dummy.scale.set(width, height * 0.81, width * 0.62);
        dummy.updateMatrix();
        clumps.push(dummy.matrix.clone());
        if (random() > (distant ? 0.36 : garden ? 0.15 : 0.22)) continue;
        const r = 2.5 + random() * (garden ? 1.4 : 3.4);
        dummy.position.y = ground + 0.97 * r;
        dummy.rotation.y += s;
        dummy.scale.set(r * 1.1, r * 1.23, r);
        dummy.updateMatrix();
        crowns.push(dummy.matrix.clone());
      }
    }
  }
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, transforms: THREE.Matrix4[], color: number) => {
    const mat = new THREE.MeshStandardMaterial({ color, vertexColors: geometry.hasAttribute('color'), roughness: 0.93 });
    const mesh = new THREE.InstancedMesh(geometry, mat, transforms.length);
    const tint = new THREE.Color();
    transforms.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.setRGB(0.63 + random() * 0.65, 0.68 + random() * 0.39, 0.73 + random() * 0.3));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  add(new THREE.IcosahedronGeometry(1, lite ? 0 : 1), clumps, 0x47572c);
  add(createCoastalCrown(1, lite ? 2 : 11).geometry, crowns, 0x677f43);
  return group;
}

export function addGeltingHinterland(
  terrain: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial | MeshStandardNodeMaterial>,
  schematic: THREE.Group,
  lite: boolean
) {
  const shelter = fieldShelter(lite);
  shelter.visible = false;
  const birkTexNode = texture(makePlaceholderTexture(0, 0, 0, 0));
  const uHasPhoto = uniform(0);
  // The DOP20 crop reserves the middle 2048 x 1024 texels for the 1536 x 768 m near field.
  // Alpha excludes both modelled campsites, the pond, lighthouse and the entire seaward slope.
  const srcMat = terrain.material;
  const nodeMat =
    srcMat instanceof MeshStandardNodeMaterial
      ? srcMat
      : new MeshStandardNodeMaterial({
          color: srcMat.color,
          map: srcMat.map,
          bumpMap: srcMat.bumpMap,
          bumpScale: srcMat.bumpScale,
          roughness: srcMat.roughness,
          metalness: srcMat.metalness,
          vertexColors: srcMat.vertexColors,
          side: srcMat.side,
        });

  nodeMat.colorNode = Fn(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let baseCol: any = vec3(srcMat.color.r, srcMat.color.g, srcMat.color.b);
    if (srcMat.vertexColors) baseCol = baseCol.mul(vertexColor().rgb);
    if (srcMat.map) baseCol = baseCol.mul(texture(srcMat.map).rgb);
    const fieldPos = positionLocal.xz;
    const local = clamp(fieldPos, vec2(-768.0, 0.0), vec2(768.0));
    const farScaleX = select(fieldPos.x.lessThan(0.0), float(512.0 / 2432.0), float(1.0 / 3.0));
    const farScale = vec2(farScaleX, float(1.0 / 3.0));
    const pixel = vec2(1536.0, 0.0).add(local.mul(4.0 / 3.0)).add(fieldPos.sub(local).mul(farScale));
    const fields = birkTexNode.sample(vec2(pixel.x.div(3072.0), float(1.0).sub(pixel.y.div(1536.0))));
    const edge = min(min(fieldPos.x.add(3200.0), float(2304.0).sub(fieldPos.x)), float(2304.0).sub(fieldPos.y));
    const cover = smoothstep(0.0, 520.0, edge).mul(smoothstep(12.0, 25.0, fieldPos.y)).mul(uHasPhoto);
    return mix(baseCol, fields.rgb.mul(vec3(0.96, 1.06, 0.84)), fields.a.mul(cover));
  })();
  terrain.material = nodeMat;

  void textureCache.load('/textures/gelting_birk.webp', { maxDim: lite ? 1536 : 3072 }).then(texture => {
    birkTexNode.value = texture;
    uHasPhoto.value = 1;
    const positions = terrain.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      positions.setY(i, positions.getY(i) + hinterlandRiseM(positions.getX(i), positions.getZ(i)));
    }
    positions.needsUpdate = true;
    terrain.geometry.computeVertexNormals();
    terrain.geometry.computeBoundingSphere();
    schematic.visible = false;
    shelter.visible = true;
  }, error => console.warn('Gelting: Luftbild nicht verfügbar, modellierte Feldflächen bleiben aktiv.', error));
  return shelter;
}
