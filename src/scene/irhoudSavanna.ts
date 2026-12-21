import * as THREE from 'three';
import { makeRandom } from './proceduralTextures.ts';

type Height = (x: number, z: number) => number;

// Grazers travel along the contour, not straight up the scree.
export function gazellePose(time: number, phase: number, east: number, south: number) {
  const cycle = time * .092 + phase;
  const step = Math.sin(cycle);
  const walking = THREE.MathUtils.smoothstep(Math.abs(step), .3, .82);
  const alert = THREE.MathUtils.smoothstep(Math.sin(time * .27 + phase * 3.1), .63, .91);
  return {
    x: east + Math.sin(cycle * 2) * .74,
    z: south + Math.cos(cycle) * 7.2,
    yaw: Math.atan2(step, .206 * Math.cos(2 * cycle)),
    stride: Math.sin(time * 6 + phase) * walking,
    grazing: (1 - walking) * (1 - alert),
  };
}

export function createSavanna(parent: THREE.Group, terraceHeight: Height) {
  const rnd = makeRandom(421);
  const herd = Array.from({ length: 27 }, (_, i) => ({
    east: (i < 9 ? 19.5 : i < 18 ? 24 : 30) + rnd() * 3.6,
    south: (i < 9 ? 1 : i < 18 ? -5 : 8) + (i % 9 - 4) * 2.25,
    phase: Math.floor(i / 9) * 2.1 + rnd() * .46,
    scale: i % 6 === 4 ? .69 : .88 + rnd() * .21,
  }));
  const shape = new THREE.SphereGeometry(1, 8, 6);
  const body = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ roughness: .95 }), herd.length * 27);
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  body.frustumCulled = false;
  body.castShadow = true;
  parent.add(body);
  const root = new THREE.Object3D(), part = new THREE.Object3D();
  const color = new THREE.Color();
  const straw = new THREE.BufferGeometry();
  const blades: number[] = [];
  for (let i = 0; i < 12; i++) {
    const angle = i * 2.4, dx = Math.sin(angle), dz = Math.cos(angle);
    blades.push(-.02*dz,-.04,.02*dx, .02*dz,-.04,-.02*dx, dx*.24,.13+rnd()*.26,dz*.24);
  }
  straw.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  straw.computeVertexNormals();
  const grass = new THREE.InstancedMesh(straw, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 2200);
  for (let i = 0; i < grass.count; i++) {
    const x = 15 + rnd()*14, z = (rnd()-.5)*28;
    root.position.set(x, terraceHeight(x,z), z);
    root.rotation.y = rnd()*6.28;
    root.scale.setScalar(.5 + rnd() * .78);
    root.updateMatrix();
    grass.setMatrixAt(i, root.matrix);
    grass.setColorAt(i, color.setHex(rnd() < .55 ? 0xbf9c52 : 0x909144).multiplyScalar(.6 + .7*rnd()));
  }
  parent.add(grass);
  let count = 0;
  const ellipsoid = (x: number, y: number, z: number, w: number, h: number, d: number, tilt: number, hex: number) => {
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.rotation.set(0, 0, tilt);
    part.updateMatrix();
    body.setMatrixAt(count, part.matrix.premultiply(root.matrix));
    if (count >= colored) body.setColorAt(count, color.setHex(hex));
    count++;
  };
  let colored = 0;
  const wings = new THREE.BufferGeometry();
  wings.setAttribute('position', new THREE.Float32BufferAttribute([
    -.14,0,-.16, .58,0,-.22, 1.12,.09,.18, .65,0,.17, 0,0,.24,
  ], 3));
  wings.setIndex([0,1,3, 1,2,3, 0,3,4]);
  wings.computeVertexNormals();
  const birds = new THREE.InstancedMesh(wings, new THREE.MeshLambertMaterial({
    color: 0x493b2c, side: THREE.DoubleSide,
  }), 20);
  birds.frustumCulled = false;
  parent.add(birds);

  return (time: number, height: Height, lite: boolean) => {
    count = 0;
    grass.count = lite ? 1050 : 2200;
    const size = lite ? 18 : herd.length;
    for (let i = 0; i < size; i++) {
      const animal = herd[i];
      const pose = gazellePose(time, animal.phase, animal.east, animal.south);
      const { x, z, yaw, stride, grazing } = pose;
      root.position.set(x, height(x,z), z);
      root.rotation.set(0, yaw, 0);
      root.scale.setScalar(animal.scale);
      root.updateMatrix();
      const ochre = i % 3 ? 0xbd854a : 0xb0773e, dark = 0x3a281f, pale = 0xeee0bc;
      ellipsoid(0,.68,0,.48,.205,.153,0,ochre);
      ellipsoid(0,.56,0,.38,.102,.135,0,pale);
      ellipsoid(-.435,.73,0,.11,.135,.13,0,pale);
      ellipsoid(-.51,.69,0,.022,.135,.022,-.32,dark);
      const angle = 1.08 - grazing * 2.42;
      const dx = .46 * Math.cos(angle), dy = .46 * Math.sin(angle);
      const hx = .34 + dx, hy = .74 + dy;
      ellipsoid(.32 + dx/2,.74 + dy/2,0,.29,.093,.085,angle,ochre);
      ellipsoid(.29,.7,0,.17,.201,.139,angle*.42,ochre);
      ellipsoid(-.29,.698,0,.169,.19,.15,-.31,ochre);
      const pitch = -.42 - .88*grazing;
      ellipsoid(hx+.06,hy,0,.153,.092,.076,pitch,ochre);
      ellipsoid(hx+.06+.135*Math.cos(pitch),hy+.135*Math.sin(pitch),0,.055,.047,.049,pitch,dark);
      for (const side of [-1,1]) {
        ellipsoid(0,.63,side*.137,.36,.034,.018,0,dark);
        ellipsoid(hx-.051,hy+.078,side*.079,.031,.089,.032,.95-grazing*.4,pale);
        ellipsoid(hx+.083,hy+.024,side*.068,.017,.015,.012,0,dark);
        const horn = .31 - grazing*.86;
        const hornX = hx - .11*Math.sin(horn), hornY = hy + .045 + .11*Math.cos(horn);
        ellipsoid(hornX,hornY,side*.039,.017,.125,.015,horn,dark);
        ellipsoid(2*hornX-hx+.006,2*hornY-hy,side*.043,.009,.062,.009,horn-.46,dark);
        for (const end of [-1,1]) {
          const lx = .31 * end, lz = .097 * side;
          const forward = lx + end * side * stride * .16;
          const foot = root.position.y - height(x + (forward*Math.cos(yaw) + lz*Math.sin(yaw))*animal.scale,
            z + (lz*Math.cos(yaw) - forward*Math.sin(yaw))*animal.scale);
          const length = .6 + foot / animal.scale;
          const knee = (lx + forward)/2 + end*.046;
          const half = length / 2;
          ellipsoid((lx+knee)/2,.6-half/2,lz,.046,Math.hypot(knee-lx,half)*.62,.047,
            Math.atan2(knee-lx, half),ochre);
          ellipsoid((knee+forward)/2,.6-1.5*half,lz,.019,Math.hypot(forward-knee,half)*.55,.02,
            Math.atan2(forward-knee, half),dark);
        }
      }
    }
    body.count = count;
    if (count > colored && body.instanceColor) {
      body.instanceColor.needsUpdate = true;
      colored = count;
    }
    for (let i = 0; i < 10; i++) {
      const a = time * (.095 + i * .003) + i * 2.41;
      const radius = 17 + i * 2.7;
      root.position.set(53 + radius * Math.cos(a), 49 + 2.1*i + 2*Math.sin(a*2), 5 + radius*Math.sin(a));
      root.rotation.set(-.2, Math.PI - a, .07);
      root.scale.setScalar(i < 3 ? 1 : .48);
      root.updateMatrix();
      const flap = .17 + .42 * Math.sin(time * 7 + i) * Math.max(0, Math.cos(a * 4));
      for (let wing = 0; wing < 2; wing++) {
        part.position.set(0,0,0);
        part.scale.set(1, 1, wing ? -1 : 1);
        part.rotation.set(0, wing * Math.PI, flap, 'YXZ');
        part.updateMatrix();
        birds.setMatrixAt(2*i+wing, part.matrix.premultiply(root.matrix));
      }
    }
    body.instanceMatrix.needsUpdate = birds.instanceMatrix.needsUpdate = true;
  };
}
