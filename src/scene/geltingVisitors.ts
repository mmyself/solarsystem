import * as THREE from 'three';

const TAU = Math.PI * 2;

// Walkers turn before the bicycle barriers and the beach fork. Bikes stay on the
// wider asphalt, with enough room for both wheels to turn back at the forecourt.
const routes = {
  walk: { start: -27, end: 100, radius: 0.48, speed: 1.22, turnSpeed: 0.62 },
  ride: { start: -138, end: -37, radius: 1.25, speed: 4.1, turnSpeed: 1.7 },
};
type Activity = keyof typeof routes | 'sit';

export function promenadePose(activity: keyof typeof routes, seconds: number) {
  const { start, end, radius, speed, turnSpeed } = routes[activity];
  const length = end - start;
  const ramp = activity === 'walk' ? 0.8 : 2.2;
  const acceleration = (speed - turnSpeed) / ramp;
  const straight = (length + (speed - turnSpeed) * ramp) / speed;
  const halfLap = straight + Math.PI * radius / turnSpeed;
  const lapTime = THREE.MathUtils.euclideanModulo(seconds, 2 * halfLap);
  const returning = lapTime >= halfLap;
  const sign = returning ? -1 : 1;
  const t = returning ? lapTime - halfLap : lapTime;
  const angle = Math.max(0, t - straight) * turnSpeed / radius;
  const along = t >= straight ? length
    : t < ramp ? turnSpeed * t + acceleration * t * t / 2
    : t > straight - ramp ? length - turnSpeed * (straight - t) - acceleration * (straight - t) ** 2 / 2
    : speed * t - acceleration * ramp * ramp / 2;
  // Use unwrapped distance so that feet, wheels and pedals don't reset on a turn.
  const distance = Math.floor(seconds / halfLap) * (length + Math.PI * radius)
    + along + angle * radius;
  return {
    u: (returning ? end : start) + sign * (along + radius * Math.sin(angle)),
    z: sign * radius * Math.cos(angle),
    yaw: sign * Math.PI / 2 + angle,
    distance,
    turning: Math.sin(angle),
  };
}

function joint(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const node = new THREE.Object3D();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

// Planar two-link IK: the knee bends forward and the elbow bends back.
function bend(upper: THREE.Object3D, lower: THREE.Object3D, down: number, forward: number, length: number, sign: number) {
  const angle = Math.acos(Math.min(1, Math.hypot(down, forward) / (2 * length)));
  upper.rotation.x = -Math.atan2(forward, down) - sign * angle;
  lower.rotation.x = 2 * sign * angle;
}

const charcoal = 0x27292c;
const cream = 0xeae4d8;
const steel = 0x929ba0;
const outfits = [
  { coat: 0xb34a32, trousers: 0x343d4a, skin: 0xd39a77, hair: 0x563428 },
  { coat: 0x315b69, trousers: 0x544c41, skin: 0xedbc94, hair: 0x968374 },
  { coat: 0xd69532, trousers: 0x243241, skin: 0xa16b4b, hair: 0x281f19 },
  { coat: 0x6b7450, trousers: 0x333030, skin: 0xd3a586, hair: 0x493b32 },
  { coat: 0x984454, trousers: 0x2c3741, skin: 0xe9b687, hair: 0xb07a46 },
  { coat: 0x394770, trousers: 0x756451, skin: 0xc78963, hair: 0x352b22 },
];

type Table = { x: number; z: number; yaw: number };
type Part = { node: THREE.Object3D; color: THREE.Color; actor: THREE.Object3D };

export function createGeltingVisitors(
  reception: THREE.Vector3,
  receptionYaw: number,
  tables: readonly Table[],
  pathHeight: (u: number, z: number) => number
) {
  const group = new THREE.Group();
  group.name = 'Gelting visitors';
  const material = new THREE.MeshStandardMaterial({ roughness: 0.82 });
  const sphere = new THREE.SphereGeometry(1, 10, 7);
  const liteSphere = new THREE.SphereGeometry(1, 6, 4);
  const tube = new THREE.CylinderGeometry(1, 1, 1, 7);
  const box = new THREE.BoxGeometry();
  const shoe = new THREE.SphereGeometry(1, 9, 5);
  const tyre = new THREE.TorusGeometry(0.332, 0.019, 6, 32).rotateY(Math.PI / 2);
  const rim = new THREE.TorusGeometry(0.307, 0.01, 5, 32).rotateY(Math.PI / 2);
  const handle = new THREE.TorusGeometry(0.026, 0.006, 5, 10);
  const torso = new THREE.LatheGeometry([
    [0.01, -0.065], [0.176, -0.055], [0.184, 0.038], [0.156, 0.20],
    [0.186, 0.38], [0.196, 0.48], [0.152, 0.54], [0.08, 0.57], [0.01, 0.56],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 14);
  const limbProfile = [
    [0.01, -1.04], [0.62, -1], [0.7, -0.9], [0.92, -0.39],
    [1, -0.08], [0.84, 0.08], [0.52, 0.16], [0.01, 0.20],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const limb = new THREE.LatheGeometry(limbProfile, 10);
  const liteLimb = new THREE.LatheGeometry(limbProfile, 5);
  const parts = new Map<THREE.BufferGeometry, Part[]>();
  type Dog = { curU: number; curZ: number };
  const people: Array<(time: number, x: number, z: number, lite: boolean, dog?: Dog) => void> = [];

  function person(activity: Activity, index: number, offset: number, table?: Table) {
    const actor = new THREE.Object3D();
    const { coat, trousers, skin, hair } = outfits[index % outfits.length];
    const seated = activity === 'sit';
    const cycling = activity === 'ride';
    const scale = activity === 'walk' ? (index === 0 ? 0.94 : 1.01) : 1;
    actor.scale.setScalar(scale);
    const part = (parent: THREE.Object3D, geo: THREE.BufferGeometry, color: number,
      x: number, y: number, z: number, w = 1, h = 1, d = 1) => {
      const node = joint(parent, x, y, z);
      node.scale.set(w, h, d);
      let batch = parts.get(geo);
      if (!batch) {
        batch = [];
        parts.set(geo, batch);
      }
      batch.push({ node, color: new THREE.Color(color), actor });
      return node;
    };
    const rod = (parent: THREE.Object3D, color: number, radius: number,
      a: [number, number, number], b: [number, number, number]) => {
      const delta = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
      const mid = new THREE.Vector3(...a).addScaledVector(delta, 0.5);
      const segment = part(parent, tube, color, mid.x, mid.y, mid.z, radius, delta.length(), radius);
      segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    };

    const hips = joint(actor);
    const body = joint(hips);
    const head = joint(body, 0, 0.704, 0.022);
    part(hips, sphere, trousers, 0, -0.014, 0, 0.17, 0.09, 0.119);
    part(body, torso, coat, 0, 0, 0, index % 2 ? 1.04 : 0.95, 1, 0.67);
    part(body, tube, skin, 0, 0.57, 0, 0.061, 0.14, 0.061);
    part(body, tube, coat, 0, 0.551, 0, 0.098, 0.064, 0.088);
    rod(body, charcoal, 0.004, [0, -0.035, 0.122], [0, 0.2, 0.108]);
    rod(body, charcoal, 0.004, [0, 0.2, 0.108], [0, 0.5, 0.132]);
    part(body, box, steel, 0, 0.468, 0.137, 0.013, 0.034, 0.009);
    part(head, sphere, skin, 0, 0, 0, 0.087, 0.116, 0.097);
    part(head, sphere, skin, 0, -0.055, 0.021, 0.074, 0.063, 0.073);
    part(head, sphere, skin, 0, -0.022, 0.093, 0.015, 0.024, 0.022);
    part(head, sphere, 0x804e40, 0, -0.061, 0.092, 0.023, 0.004, 0.004);
    part(head, sphere, hair, 0, 0.061, -0.017, 0.096, 0.077, 0.104).rotation.x = 0.25;
    part(head, sphere, hair, 0, 0.015, -0.061, 0.086, 0.097, 0.05);
    if (cycling) {
      part(head, sphere, cream, 0, 0.087, -0.012, 0.113, 0.081, 0.147);
      for (const x of [-0.045, 0, 0.045]) {
        part(head, sphere, charcoal, x, x ? 0.151 : 0.163, 0, 0.013, 0.008, 0.055);
      }
    } else if (index % 2 === 0) {
      part(head, sphere, hair, 0, -0.039, -0.093, 0.077, 0.115, 0.053).rotation.x = 0.31;
    } else {
      part(head, sphere, trousers, 0, 0.081, -0.006, 0.1, 0.072, 0.111);
      part(head, sphere, trousers, 0, 0.066, 0.099, 0.087, 0.01, 0.072);
    }
    const shades = !seated || index === 5;
    for (const side of [-1, 1]) {
      part(head, sphere, skin, side * 0.086, -0.015, 0, 0.014, 0.024, 0.016);
      if (shades) {
        part(head, sphere, charcoal, side * 0.038, 0.002, 0.091, 0.035, 0.022, 0.013);
        rod(head, charcoal, 0.004, [side * 0.067, 0.007, 0.088], [side * 0.089, 0.004, 0]);
      } else {
        part(head, sphere, charcoal, side * 0.034, 0.002, 0.088, 0.009, 0.006, 0.006);
        part(head, sphere, hair, side * 0.034, 0.018, 0.088, 0.019, 0.004, 0.005);
      }
      if (!seated) {
        rod(body, trousers, 0.021, [side * 0.124, 0.54, -0.05], [side * 0.124, 0.515, 0.094]);
        rod(body, trousers, 0.019, [side * 0.124, 0.515, 0.094], [side * 0.135, 0.28, 0.078]);
        rod(body, trousers, 0.014, [side * 0.135, 0.28, 0.078], [side * 0.163, 0.159, -0.09]);
        rod(body, charcoal, 0.005, [side * 0.123, 0.054, 0.094], [side * 0.072, 0.16, 0.102]);
      }
    }
    if (shades) part(head, box, charcoal, 0, 0.008, 0.098, 0.037, 0.007, 0.005);
    if (!seated) part(body, sphere, trousers, 0, 0.324, -0.143, 0.15, 0.216, 0.092);

    const wheels: THREE.Object3D[] = [];
    if (cycling) {
      for (const axle of [-0.51, 0.56]) {
        const wheel = joint(actor, 0, 0.351, axle);
        wheels.push(wheel);
        part(wheel, tyre, charcoal, 0, 0, 0);
        part(wheel, rim, steel, 0, 0, 0);
        for (let j = 0; j < 10; j++) {
          part(wheel, tube, steel, 0, 0, 0, 0.0026, 0.614, 0.0026).rotation.x = j * Math.PI / 10;
        }
      }
      for (const side of [-1, 1]) {
        const x = side * 0.052;
        rod(actor, charcoal, 0.014, [x, 0.351, 0.56], [0, 0.79, 0.465]);
        rod(actor, coat, 0.013, [x, 0.351, -0.51], [0, 0.32, 0.085]);
        rod(actor, coat, 0.013, [x, 0.351, -0.51], [0, 0.82, -0.045]);
        rod(actor, charcoal, 0.016, [0, 1.02, 0.49], [side * 0.22, 1.04, 0.45]);
      }
      rod(actor, coat, 0.024, [0, 0.32, 0.085], [0, 0.79, 0.465]);
      rod(actor, coat, 0.02, [0, 0.82, -0.045], [0, 0.86, 0.445]);
      rod(actor, coat, 0.022, [0, 0.32, 0.085], [0, 0.94, -0.075]);
      rod(actor, steel, 0.018, [0, 0.79, 0.465], [0, 1.02, 0.49]);
      part(actor, sphere, charcoal, 0, 0.934, -0.067, 0.09, 0.033, 0.14);
      part(actor, tube, charcoal, 0, 0.32, 0.085, 0.095, 0.045, 0.095).rotation.z = Math.PI / 2;
    }

    if (table) {
      // Match the transform of the rotated terrace and its individual picnic benches.
      const side = index % 2 ? 1 : -1;
      actor.position.set(0.24, 0, 0.04 + side * 0.66);
      actor.position.applyAxisAngle(THREE.Object3D.DEFAULT_UP, table.yaw);
      actor.position.x += table.x;
      actor.position.z += table.z;
      actor.position.applyAxisAngle(THREE.Object3D.DEFAULT_UP, receptionYaw).add(reception);
      actor.rotation.y = receptionYaw + table.yaw + (side > 0 ? Math.PI : 0);
    }
    const limbs = [-1, 1].map(side => {
      const thigh = joint(hips, side * 0.094);
      const calf = joint(thigh, 0, -0.44);
      const ankle = joint(calf, 0, -0.44);
      const shoulder = joint(body, side * 0.191, 0.468);
      const upper = joint(shoulder);
      const forearm = joint(upper, 0, -0.31);
      const wrist = joint(forearm, 0, -0.31);
      part(thigh, limb, trousers, 0, 0, 0, 0.086, 0.44, 0.094);
      part(calf, limb, trousers, 0, 0, 0, 0.068, 0.44, 0.077);
      part(ankle, shoe, charcoal, 0, -0.029, 0.048, 0.061, 0.063, 0.14);
      part(ankle, shoe, cream, 0, -0.07, 0.048, 0.063, 0.021, 0.144);
      part(upper, limb, coat, 0, 0, 0, 0.075, 0.31, 0.079);
      part(forearm, limb, coat, 0, 0, 0, 0.056, 0.297, 0.06);
      part(wrist, sphere, skin, 0, -0.009, 0, 0.037, 0.062, 0.042);
      if (seated && side === 1) {
        part(wrist, tube, cream, 0, 0, 0.07, 0.045, 0.105, 0.045);
        part(wrist, tube, 0x553021, 0, 0.054, 0.07, 0.039, 0.003, 0.039);
        part(wrist, handle, cream, 0, 0, 0.021).rotation.y = Math.PI / 2;
      }
      const crank = cycling ? joint(actor, side * 0.081, 0.32, 0.085) : null;
      if (crank) {
        part(crank, box, steel, 0, -0.084, 0, 0.025, 0.168, 0.023);
        part(ankle, box, charcoal, 0, -0.098, 0.07, 0.11, 0.018, 0.078);
      }
      return { side, thigh, calf, ankle, shoulder, upper, forearm, wrist, crank };
    });

    let avoidance = 0;
    let lastTime = 0;
    people.push((time, x, z, lite, dog) => {
      const t = time + offset;
      const route = activity === 'sit' ? null : promenadePose(activity, t);
      if (route) {
        const side = Math.sign(route.z);
        const clearance = (u: number, cross: number) => {
          const near = 1 - THREE.MathUtils.smoothstep(Math.abs(u - route.u), 0.8, cycling ? 7 : 4.8);
          const gap = side * (route.z - cross);
          const shift = gap < 0.32 ? Math.min(0, -0.62 - gap) : Math.min(0.25, Math.max(0, 0.72 - gap));
          return near * shift;
        };
        let pass = clearance(x, z);
        if (!cycling && dog && !pass) pass = clearance(dog.curU, dog.curZ);
        avoidance = THREE.MathUtils.damp(avoidance, pass, 5, Math.max(0, time - lastTime));
        lastTime = time;
        const lateral = route.z + side * avoidance * (1 - route.turning);
        const y = pathHeight(route.u, lateral);
        actor.position.set(route.u, y, lateral);
        actor.rotation.set(0, route.yaw, cycling ? -0.14 * route.turning : 0, 'YXZ');
      }
      const distance = Math.hypot(actor.position.x - x, actor.position.z - z);
      actor.visible = distance < (lite ? 44 : 92) && distance > 0.46;
      if (!actor.visible) return;
      const travel = route?.distance ?? 0;
      const cycle = travel / (cycling ? 3.75 : 1.24 * scale);
      const phase = TAU * cycle;
      const lean = cycling ? 0.52 : seated ? 0.1 + 0.04 * Math.sin(t * 1.38) : 0.045;
      hips.position.y = cycling ? 1.034 : seated ? 0.553 : 0.936 - 0.026 * Math.cos(phase * 2);
      hips.position.z = cycling ? -0.07 : 0;
      body.rotation.set(lean, seated ? 0.07 * Math.sin(t * 0.73) : cycling ? 0 : 0.065 * Math.cos(phase), 0.024 * Math.sin(phase));
      head.rotation.set(-lean + 0.06 * Math.sin(1.76 * t), Math.sin(t * 0.67) * (cycling ? 0.09 : 0.26), 0.04 * Math.cos(t));
      for (const wheel of wheels) wheel.rotation.x = travel / 0.351;
      for (const { side, thigh, calf, ankle, shoulder, upper, forearm, wrist, crank } of limbs) {
        const step = THREE.MathUtils.euclideanModulo(cycle + (side > 0 ? 0 : 0.5), 1);
        const swing = Math.max(0, step * 2 - 1);
        let footY = 0.091;
        let footZ = 0.39;
        if (crank) {
          crank.rotation.x = step * TAU;
          footY += 0.329 - 0.168 * Math.cos(step * TAU);
          footZ = 0.085 - 0.168 * Math.sin(step * TAU);
        } else if (!seated) {
          footZ = step < 0.5 ? 0.31 - 1.24 * step : -0.31 * Math.cos(Math.PI * swing);
          footY += 0.105 * Math.sin(Math.PI * swing);
        }
        bend(thigh, calf, hips.position.y - footY, footZ, 0.44, 1);
        ankle.rotation.x = -thigh.rotation.x - calf.rotation.x;
        if (seated || cycling) {
          const gesture = seated && side === 1 ? Math.max(0, Math.cos(t * 0.56)) ** 12 : 0;
          const handY = cycling ? 1.04 : 0.816 + gesture * 0.318;
          const forward = (cycling ? 0.52 : 0.395 - gesture * 0.146) - 0.468 * Math.sin(lean);
          const inward = gesture * 0.161;
          shoulder.rotation.set(-lean, -Math.atan2(inward, forward), 0);
          bend(upper, forearm, hips.position.y + 0.468 * Math.cos(lean) - handY,
            Math.hypot(forward, inward), 0.31, -1);
          wrist.rotation.set(-upper.rotation.x - forearm.rotation.x - gesture * 0.32, -shoulder.rotation.y, 0);
        } else {
          upper.rotation.x = 0.38 * side * Math.cos(phase) + 0.12;
          forearm.rotation.x = -0.33 - 0.1 * side * Math.cos(phase);
        }
      }
      actor.updateMatrixWorld(true);
    });
  }

  person('walk', 0, 9);
  person('walk', 1, 160);
  person('ride', 2, 19);
  person('ride', 3, 24);
  for (const i of [0, 2]) {
    person('sit', i + 2, i + 3, tables[i]);
    person('sit', i + 3, i + 8, tables[i]);
  }

  // The joint trees only calculate poses. Each shape is submitted once for all visible visitors.
  const batches = Array.from(parts, ([geo, items]) => {
    const mesh = new THREE.InstancedMesh(geo, material, items.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    const simplified = geo === sphere ? liteSphere : geo === limb ? liteLimb : geo;
    return { mesh, items, geo, simplified };
  });
  function update(time: number, x: number, z: number, lite: boolean, daylight: number, dog?: Dog) {
    group.visible = daylight > 0.1;
    if (!group.visible) return;
    for (const pose of people) pose(time, x, z, lite, dog);
    for (const { mesh, items, geo, simplified } of batches) {
      let count = 0;
      for (const { node, color, actor } of items) {
        if (!actor.visible) continue;
        mesh.setMatrixAt(count, node.matrixWorld);
        mesh.setColorAt(count++, color);
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.geometry = lite ? simplified : geo;
      mesh.castShadow = !lite;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  return { group, update };
}
