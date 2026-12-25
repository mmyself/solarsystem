import * as THREE from 'three';
import { textureCache } from '../core/textureCache.ts';
import { createCoastalCrown } from './coastalVegetation.ts';
import { IRHOUD_FINDS, sedimentTop } from './irhoudFinds.ts';
import { fbm2D, makePerm, makeRandom } from './proceduralTextures.ts';

type Height = (east: number, south: number) => number;

export function weatherStone(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  for (const key of ['map', 'normalMap'] as const) {
    const path = key === 'map' ? 'arid-rock' : 'arid-rock-normal';
    void textureCache.load(`/textures/${path}.webp`, {
      srgb: key === 'map', wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    }).then(map => {
      material[key] = map;
      material.normalScale.set(.75, .75);
      material.needsUpdate = true;
    }, error => console.warn(`${path}: Felsstruktur nicht verfügbar.`, error));
  }
  return material;
}

function batch(parent: THREE.Object3D, geo: THREE.BufferGeometry, capacity: number,
  material = new THREE.MeshStandardMaterial({ roughness: .94 })) {
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  const part = new THREE.Object3D();
  const tint = new THREE.Color();
  mesh.count = 0;
  parent.add(mesh);
  const place = (x: number, y: number, z: number, w: number, h: number, d: number, color: number,
    yaw = 0, tilt = 0, brightness = 1) => {
    if (mesh.count >= capacity) throw new RangeError(`Landmark geometry exceeds ${capacity} instances`);
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.rotation.set(0, yaw, tilt, 'YXZ');
    part.updateMatrix();
    mesh.setMatrixAt(mesh.count, part.matrix);
    mesh.setColorAt(mesh.count++, tint.setHex(color).multiplyScalar(brightness));
  };
  return Object.assign(place, { mesh });
}

export function detailCamp(camp: THREE.Group, panel: THREE.Mesh): void {
  const box = batch(camp, new THREE.BoxGeometry(), 80);
  for (let i = 0; i < 30; i++) {
    for (const side of [-1, 1]) box(-2.9 + i * .2, 1.3, side * 1.23, .08, 2.48, .045, 0x997757);
  }
  for (const z of [-.78, -.16, .16, .78]) box(3.12, 1.2, z, .05, 2.25, .045, 0xaab2af);
  const frame = batch(panel, new THREE.BoxGeometry(), 32);
  for (let i = -8; i <= 8; i++) frame(i * .274, .05, 0, i % 4 ? .008 : .032, .018, 2.2, 0x9fadb9);
  for (let i = -4; i <= 4; i++) frame(0, .05, i * .274, 4.4, .018, i % 4 ? .008 : .032, 0x9fadb9);
  const rim = batch(camp, new THREE.CylinderGeometry(1, 1, 32), 16);
  for (const z of [-1.25, 1.25]) {
    for (let j = 0; j < 6; j++) rim(-5.2, .14 + j * .37, z, 1.17, .065, 1.17, 0xc0b7a7);
    rim(-5.2, 2.22, z, .39, .15, .39, 0x46453d);
  }
}

export function plantCactus(group: THREE.Group, height: Height): void {
  const rnd = makeRandom(501);
  const pad = batch(group, new THREE.SphereGeometry(1, 8, 6), 600);
  for (let i = 0; i < 74; i++) {
    const x = i === 0 ? 2.1 : (rnd() - .5) * 55;
    const z = i === 0 ? -3.6 : -3 - rnd() * 40;
    const y = height(x, z);
    const a = rnd() * Math.PI;
    const color = rnd() < .5 ? 0x78904f : 0x74895d;
    pad(x, y + .13, z, .135, .205, .04, color, a);
    for (const sign of [-1, 1]) {
      const dx = Math.cos(a) * sign, dz = -Math.sin(a) * sign;
      pad(x + dx * .12, y + .39, z + dz * .12, .115, .19, .032, color, a, -.66 * sign);
      if (rnd() < .65) {
        pad(x + dx * .27, y + .63, z + dz * .27, .094, .15, .03, 0x98a657, a + .6, -.34 * sign);
        if (rnd() < .4) pad(x + dx * .30, y + .78, z + dz * .30, .031, .05, .03, 0xbc4730);
      }
    }
  }
}

export function addDryScrub(
  group: THREE.Group,
  height: Height,
  plantings?: THREE.Vector3[],
  skipBushes = false
) {
  const rnd = makeRandom(plantings ? 951 : 241);
  const stone = batch(group, new THREE.IcosahedronGeometry(1, 1), 4600,
    weatherStone(new THREE.MeshStandardMaterial({ roughness: 1, color: 0xfff8ed })));
  const stem = batch(group, new THREE.CylinderGeometry(.32, 1, 1, 4), 4500);
  const crown = createCoastalCrown(1, 16);
  crown.geometry.setDrawRange(0, crown.liteCount);
  const leaf = batch(group, crown.geometry, 9000,
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }));
  const eye = plantings ? 0 : 12.2;
  const radius = plantings ? 78 : 21;
  for (let i = 0; i < 4600; i++) {
    const a = rnd() * 2 * Math.PI, r = .5 + rnd() ** 1.8 * radius;
    const x = eye + Math.sin(a) * r, z = Math.cos(a) * r;
    const size = .009 + rnd() ** 5 * (plantings ? .085 : .15);
    stone(x, height(x, z), z, size, size * .43, size * .74, rnd() > .42 ? 0xd6bc99 : 0x9a8069,
      rnd() * 6, rnd(), .55 + rnd());
  }
  const blades: number[] = [], colors: number[] = [];
  const straw = new THREE.Color();
  for (let i = 0; i < (plantings ? 3600 : 1300); i++) {
    const a = rnd() * 2 * Math.PI, r = 1.2 + rnd() * radius;
    const x = eye + Math.sin(a) * r, z = Math.cos(a) * r;
    if (plantings ? Math.hypot(x - 38, z + 26) < 9 : x < 6 && Math.abs(z) < 10) continue;
    const y = height(x, z);
    if (!skipBushes && i < (plantings ? 460 : 110)) {
      const h = .13 + rnd() ** 2 * .56;
      for (let j = 0; j < 7; j++) {
        const yaw = j * 2.4, tilt = .3 + rnd();
        const dx = h * Math.sin(tilt) * Math.cos(yaw);
        const dz = -h * Math.sin(tilt) * Math.sin(yaw);
        const dy = h * Math.cos(tilt);
        stem(x + dx / 2, y + dy / 2 - .04, z + dz / 2, .014, h + .14, .014, 0x635039, yaw, -tilt);
        leaf(x + dx, y + dy, z + dz, h * .29, h * .25, h * .31, 0xa49855, yaw, tilt, .5 + rnd());
        leaf(x + dx * .76, y + dy * .75, z + dz * .76, h * .29, h * .16, h * .22, 0x82773d, yaw);
      }
    }
    const length = .07 + rnd() ** 2 * .34;
    straw.setHex(rnd() < .72 ? 0xb59458 : 0x858040);
    for (let j = 0; j < 13; j++) {
      const b = rnd() * 6.28, u = Math.cos(b), v = Math.sin(b);
      const w = .006 + length * .025, lean = length * rnd();
      blades.push(x + v*w, y - .045, z - u*w, x - v*w, y - .045, z + u*w,
        x + u*lean, y + length * (.48 + rnd() * .6), z + v*lean);
      for (const t of [.42, .45, 1.6]) colors.push(straw.r*t, straw.g*t, straw.b*t);
    }
  }
  for (const { x, y, z } of plantings ?? []) {
    const h = .6 + rnd() * .9;
    stem(x, y + .44*h, z, .035, h, .035, 0x79522b);
    for (let j = 0; j < 11; j++) {
      const b = 2.4 * j;
      leaf(x + .26*Math.cos(b), y + h*(.5 + .05*j), z + .26*Math.sin(b),
        .32, .185, .22, 0x627935, b, .46, .5 + j * .08);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  group.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const rocks = stone.mesh.geometry;
  const coarseRocks = new THREE.IcosahedronGeometry(1, 0);
  const coarseLeaves = new THREE.IcosahedronGeometry(1, 0);
  const leafColor = new Float32Array(coarseLeaves.attributes.position.count * 3);
  for (let i = 0; i < leafColor.length; i += 3) leafColor.set([.48, .59, .38], i);
  coarseLeaves.setAttribute('color', new THREE.BufferAttribute(leafColor, 3));
  return (lite: boolean) => {
    stone.mesh.geometry = lite ? coarseRocks : rocks;
    leaf.mesh.geometry = lite ? coarseLeaves : crown.geometry;
  };
}

/** A recessed breccia face below tilted beds, folded back into the crest at the top. */
export function buildRockFace(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1, 1, 248, 108);
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const perm = makePerm(77), rnd = makeRandom(5321);
  const color = new THREE.Color(), limestone = new THREE.Color(0xe2d5ba);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + .5, v = p.getY(i) + .5;
    const z = 54 * (u - .5) + (rnd() - .5) * .19;
    const h = v * 20 - 2 + (rnd() - .5) * .15;
    const n = fbm2D(u, v, perm, 5, 10);
    const bed = h - z * .29 + n * 1.7 + .38 * Math.sin(z * .42);
    const ledge = Math.sin(bed * 3.6) + .44 * Math.sin(bed * 9.4);
    const recess = 1 - THREE.MathUtils.smoothstep(Math.hypot((z + 5) * .21, (h - .4) * .28), .54, 1.15);
    const fold = THREE.MathUtils.smoothstep(v, .54, 1);
    const x = -5.6 + (n - .5) * 3.8 + ledge * .23 + rnd() * .19 - recess * 5.7
      - fold * 30 - Math.max(0, Math.abs(z) - 16) * 1.7;
    const y = 42 + h + .45 * n - fold * (8 + 4 * Math.cos(z * .14));
    p.setXYZ(i, x, y, z);
    geo.attributes.uv.setXY(i, z / 7, bed / 5);
    color.setHex(bed < 4.4 ? 0xa67054 : 0xb88b71)
      .lerp(limestone, THREE.MathUtils.smoothstep(n + .13 * ledge, .36, .79))
      .multiplyScalar((1.15 + .38 * rnd() + .18 * ledge) * (1 - .96 * recess));
    color.toArray(colors, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, weatherStone(new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, vertexColors: true, roughness: 1,
  })));
}

export function buildExcavation(group: THREE.Group, height: Height): void {
  const box = batch(group, new THREE.BoxGeometry(), 180);
  const sediment = batch(group, new THREE.BoxGeometry(), 32,
    weatherStone(new THREE.MeshStandardMaterial({ roughness: 1 })));
  const rnd = makeRandom(198);
  const rock = batch(group, new THREE.DodecahedronGeometry(1), 1200 + 24 * 5 + 3 * 8,
    weatherStone(new THREE.MeshStandardMaterial({ roughness: 1 })));
  for (let i = 0; i < 1200; i++) {
    const z = rnd() * 34 - 17;
    const x = -5 + rnd() * (Math.abs(z) < 7 ? 1.6 : 7);
    const r = .05 + rnd() ** 4 * .52;
    rock(x, height(x,z) + r*.28, z, r, r * .68, r * .81, 0xd3af94, rnd()*6, rnd(), .5 + rnd());
  }
  // Stepped baulks and metre grid in front of the exposed sediment.
  const y = height(-3, 0);
  for (let level = 0; level < 3; level++) {
    for (let j = 0; j < 8; j++) {
      const h = sedimentTop(level, j);
      if (level === 0 && (j === 0 || j === 3 || j === 4)) continue;
      sediment(-2.25 - level, y + h/2 - .09, j - 3.5, 1, h + .18, 1, 0xd9a776, 0, 0, .85 + rnd()*.33);
      for (let i = 0; i < 5; i++) {
        const x = -2.6 - level + rnd()*.7, z = j - 3.9 + rnd()*.8, yaw = rnd()*6;
        if (IRHOUD_FINDS.every(find => Math.hypot(find.x - x, find.z - z) > .18)) {
          rock(x, y + h, z, .06, .03, .04, 0x896756, yaw);
        }
      }
    }
    box(-1.75 - level, y + .32 + level * .29, 0, .014, .014, 8, 0xfbe2ae);
  }
  for (let j = -4; j <= 4; j++) {
    box(-1.76, y + .21, j, .026, .58, .026, 0x624329);
    box(-1.76, y + .5, j, .08, .055, .016, 0xffeccc);
    box(-3.27, y + .76, j, 3.18, .012, .012, 0xf7e4bc, 0, -.28);
  }
  for (let i = 0; i < 16; i++) box(-2.3, y + .1*i + .05, 4.14, .085, .1, .085, i%2 ? 0xfaf5e9 : 0xb73321);
  for (const [x,z] of [[-1, 5], [.5, 5.6], [-.8, -5.2]]) {
    const base = height(x,z);
    box(x, base+.045, z, .66, .09, .43, 0x285578);
    for (const side of [-1,1]) {
      box(x, base+.135, z + side*.2, .66, .15, .03, 0x44749a);
      box(x + side*.31, base+.135, z, .035, .15, .42, 0x316488);
    }
    for (let j = 0; j < 8; j++) rock(x + rnd()*.44-.22, base+.12, z + rnd()*.23-.115,
      .052, .04, .04, 0x805737, rnd()*6);
  }
}
