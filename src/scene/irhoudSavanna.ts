import * as THREE from 'three';
import { loadRawGlbTemplate } from './modelLoader.ts';
import { makeRandom } from './proceduralTextures.ts';

type Height = (x: number, z: number) => number;

interface PredatorThreat {
  x: number;
  z: number;
  radius: number;
}

// Carcass center brought forward into the open mid-terrace (east = 128, south = -6)
const CARCASS_E = 128;
const CARCASS_S = -6;
// Resting Berber lion home beside the solitary shade umbrella acacia at (118, -28)
const LION_HOME_E = 120;
const LION_HOME_S = -26;

/**
 * Exact Y-up forward yaw for animals modeled facing local +X.
 * Rotating (1, 0, 0) by rotation.y = yaw yields (cos(yaw), 0, -sin(yaw)),
 * so aligning local +X strictly with velocity (vx, vz) requires atan2(-vz, vx).
 */
export function savannaHeading(vx: number, vz: number): number {
  return Math.atan2(-vz, vx);
}

/**
 * Smooth stop-and-go phase so animals stand calmly & graze ~60% of the time,
 * then drift unhurriedly to a new browsing spot ~40% of the time.
 */
function stopGoCycle(time: number, phase: number, rate: number): number {
  const raw = time * rate + phase;
  const base = Math.floor(raw);
  const frac = raw - base;
  return base + THREE.MathUtils.smoothstep(frac, 0.55, 0.98);
}

function wanderPoint(cycle: number, ampE: number, ampS: number): { dx: number; dz: number } {
  return {
    dx: Math.sin(cycle * 1.4) * ampE,
    dz: Math.cos(cycle) * ampS,
  };
}

function intermittentWander(
  time: number,
  phase: number,
  ampE: number,
  ampS: number,
  rate: number,
  fallbackYaw: number
): { dx: number; dz: number; vx: number; vz: number; speed: number; yaw: number } {
  const dt = 0.05;
  const c0 = stopGoCycle(time, phase, rate);
  const c1 = stopGoCycle(time + dt, phase, rate);
  const p0 = wanderPoint(c0, ampE, ampS);
  const p1 = wanderPoint(c1, ampE, ampS);
  const vx = (p1.dx - p0.dx) / dt;
  const vz = (p1.dz - p0.dz) / dt;
  const speed = Math.hypot(vx, vz);
  let yaw = fallbackYaw;
  if (speed > 1e-3) {
    yaw = savannaHeading(vx, vz);
  }
  return { dx: p0.dx, dz: p0.dz, vx, vz, speed, yaw };
}

/**
 * Smooth reactive displacement when a roaming predator approaches within threat.radius.
 */
export function fleeFromPredators(
  x: number,
  z: number,
  predators: readonly PredatorThreat[]
): { x: number; z: number; fleeing: boolean; urgency: number; awayX: number; awayZ: number } {
  let pushX = 0;
  let pushZ = 0;
  let maxUrgency = 0;
  for (const pred of predators) {
    const dx = x - pred.x;
    const dz = z - pred.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= pred.radius) continue;
    const urgency = THREE.MathUtils.smoothstep(pred.radius - dist, 0, pred.radius * 0.65);
    const inv = dist > 1e-4 ? 1 / dist : 1;
    const disp = urgency * 10.5;
    pushX += dx * inv * disp;
    pushZ += dz * inv * disp;
    if (urgency > maxUrgency) maxUrgency = urgency;
  }
  return {
    x: x + pushX,
    z: z + pushZ,
    fleeing: maxUrgency > 0.08,
    urgency: maxUrgency,
    awayX: pushX,
    awayZ: pushZ,
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

// Grazers stand calmly & graze most of the time, occasionally drifting forward along the contour.
export function gazellePose(time: number, phase: number, east: number, south: number) {
  const cycle = time * .092 + phase;
  const vx = 2.6 * Math.cos(cycle * 2);
  const vz = -11.5 * Math.sin(cycle);
  const step = Math.sin(cycle);
  const walking = THREE.MathUtils.smoothstep(Math.abs(step), .38, .85);
  const alert = THREE.MathUtils.smoothstep(Math.sin(time * .27 + phase * 3.1), .63, .91);
  return {
    x: east + Math.sin(cycle * 2) * 1.3,
    z: south + Math.cos(cycle) * 11.5,
    yaw: savannaHeading(vx, vz),
    stride: Math.sin(time * 6 + phase) * walking,
    grazing: (1 - walking) * (1 - alert),
  };
}

export function createSavanna(parent: THREE.Group, terraceHeight: Height) {
  const rnd = makeRandom(421);

  // 1. Gazellenherden (Gazella atlantica / cuvieri) — MUST remain parent.children[0]!
  //    6 herds spread smoothly from the near lower terrace out across the expanded savanna valley:
  const gazelleHerds: Array<{ e0: number; eSpan: number; s0: number; n: number; sStep: number }> = [
    { e0: 88, eSpan: 18, s0: -94, n: 9, sStep: 3.6 },
    { e0: 100, eSpan: 16, s0: 22, n: 9, sStep: 3.4 },
    { e0: 134, eSpan: 16, s0: 62, n: 9, sStep: 3.5 },
    { e0: 195, eSpan: 28, s0: -135, n: 13, sStep: 4.0 },
    { e0: 245, eSpan: 34, s0: 125, n: 13, sStep: 4.2 },
    { e0: 320, eSpan: 36, s0: -28, n: 13, sStep: 4.1 },
  ];
  const herd: Array<{ east: number; south: number; phase: number; baseYaw: number; scale: number }> = [];
  gazelleHerds.forEach((gh, gi) => {
    for (let j = 0; j < gh.n; j++) {
      herd.push({
        east: gh.e0 + rnd() * gh.eSpan,
        south: gh.s0 + (j - gh.n * 0.5) * gh.sStep,
        phase: gi * 1.65 + rnd() * 0.52,
        baseYaw: rnd() * Math.PI * 2,
        scale: j % 6 === 4 ? 0.68 : 0.80 + rnd() * 0.18,
      });
    }
  });
  const shape = new THREE.SphereGeometry(1, 8, 6);
  const body = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ roughness: .95 }), herd.length * 27);
  body.name = 'IrhoudGazelles';
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  body.frustumCulled = false;
  body.castShadow = true;
  parent.add(body);

  const root = new THREE.Object3D(), part = new THREE.Object3D();
  const color = new THREE.Color();

  // 2. Savanna grass tufts expanded wide & deep across the lower terrace & savanna plain (1 draw call!)
  const straw = new THREE.BufferGeometry();
  const blades: number[] = [];
  for (let i = 0; i < 12; i++) {
    const angle = i * 2.4, dx = Math.sin(angle), dz = Math.cos(angle);
    blades.push(-.02 * dz, -.04, .02 * dx, .02 * dz, -.04, -.02 * dx, dx * .26, .15 + rnd() * .28, dz * .26);
  }
  straw.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  straw.computeVertexNormals();
  const grass = new THREE.InstancedMesh(straw, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 5500);
  grass.name = 'IrhoudSavannaGrass';
  grass.frustumCulled = false;
  const grassSpots: Array<{ x: number; z: number; yaw: number; scale: number }> = [];
  for (let i = 0; i < grass.count; i++) {
    const x = 66 + Math.pow(rnd(), 0.92) * 314;
    const z = -340 + rnd() * 660;
    const yaw = rnd() * 6.28;
    const edgeFade = 1 - Math.max(
      THREE.MathUtils.smoothstep(Math.abs(z + 10), 220, 330) * 0.40,
      THREE.MathUtils.smoothstep(x, 310, 380) * 0.32
    );
    const scale = (.85 + rnd() * .88) * edgeFade;
    grassSpots.push({ x, z, yaw, scale });
    root.position.set(x, terraceHeight(x, z), z);
    root.rotation.set(0, yaw, 0);
    root.scale.setScalar(scale);
    root.updateMatrix();
    grass.setMatrixAt(i, root.matrix);
    grass.setColorAt(i, color.setHex(rnd() < .55 ? 0xc2a155 : 0x929446).multiplyScalar(.62 + .68 * rnd()));
  }
  parent.add(grass);
  let lastHeightFn: Height = terraceHeight;

  // 3. Shared low-poly InstancedMesh for Pleistocene fallback & carcass (1 draw call!)
  const megaGeo = new THREE.SphereGeometry(1, 7, 5);
  const megaMax = 960;
  const megafauna = new THREE.InstancedMesh(
    megaGeo,
    new THREE.MeshStandardMaterial({ roughness: .92 }),
    megaMax
  );
  megafauna.name = 'IrhoudPleistoceneFauna';
  megafauna.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  megafauna.frustumCulled = false;
  megafauna.castShadow = false;
  parent.add(megafauna);

  // Expanded Pleistocene herds across near terrace & deeper savanna valley
  const zebras = Array.from({ length: 24 }, (_, i) => {
    const g = i < 9 ? 0 : i < 17 ? 1 : 2;
    const ce = g === 0 ? 148 : g === 1 ? 232 : 345;
    const cs = g === 0 ? -78 : g === 1 ? -190 : 88;
    return {
      e: ce + (rnd() - .5) * 30,
      s: cs + ((i % 8) - 3.5) * 4.2 + (rnd() - .5) * 2.4,
      phase: rnd() * .65 + i * .11,
      baseYaw: (rnd() - .5) * 1.4,
      scale: .90 + rnd() * .16,
    };
  });
  const wildebeest = Array.from({ length: 30 }, (_, i) => {
    const g = i < 11 ? 0 : i < 21 ? 1 : 2;
    const ce = g === 0 ? 142 : g === 1 ? 268 : 378;
    const cs = g === 0 ? 54 : g === 1 ? -32 : -158;
    return {
      e: ce + (rnd() - .5) * 30,
      s: cs + ((i % 10) - 4.5) * 3.8 + (rnd() - .5) * 2.2,
      phase: 1.4 + rnd() * .55 + i * .09,
      baseYaw: Math.PI * .5 + (rnd() - .5) * 1.4,
      scale: .88 + rnd() * .18,
      isHartebeest: i % 3 === 0,
    };
  });
  const ostriches = Array.from({ length: 12 }, (_, i) => {
    const g = i < 5 ? 0 : 1;
    const ce = g === 0 ? 124 : 288;
    const cs = g === 0 ? 40 : 165;
    return {
      e: ce + (rnd() - .5) * 20,
      s: cs + ((i % 6) - 2.5) * 4.8 + (rnd() - .5) * 2.0,
      phase: 0.35 + i * .22,
      baseYaw: (rnd() - .5) * 1.8,
      male: i % 2 === 0,
      scale: .90 + rnd() * .14,
    };
  });
  // 2 carcass-circling hyenas + 3 roaming patrol hyenas across the expanded valley
  const hyenas = Array.from({ length: 5 }, (_, i) => ({
    radius: 3.3 + i * 1.4,
    speed: (i % 2 === 0 ? 1 : -1) * (.22 + (i % 3) * .05),
    phase: i * 1.45,
    scale: .92 + (i % 3) * .05,
    patrol: i >= 2,
    patrolCenterE: i === 2 ? 124 : i === 3 ? 215 : 300,
    patrolCenterS: i === 2 ? -1 : i === 3 ? -120 : 95,
  }));

  // 4. Broad-winged Vulture Kettles (16 over carcass + 8 in a second distant thermal at (260, 75))
  const wings = new THREE.BufferGeometry();
  wings.setAttribute('position', new THREE.Float32BufferAttribute([
    -.34, 0, -.09,   .05, .02, -.24,   .58, .05, -.20,   1.18, .16, -.02,
    .88, .09, .10,   .38, .02, .12,   -.08, 0, .14,     -.34, 0, .02,
  ], 3));
  wings.setIndex([
    0, 1, 6,  1, 5, 6,  1, 2, 5,  2, 4, 5,  2, 3, 4,  0, 6, 7,
  ]);
  wings.computeVertexNormals();
  const birds = new THREE.InstancedMesh(wings, new THREE.MeshLambertMaterial({
    color: 0x4b3d2f, side: THREE.DoubleSide,
  }), 48);
  birds.name = 'IrhoudVultureKettle';
  birds.frustumCulled = false;
  parent.add(birds);

  // --- Optional Blender 5.3.1 sculpted wildlife InstancedMeshes (1 draw call per species!) ---
  interface BlenderWildlifeSet {
    gazelles: THREE.InstancedMesh;
    zebras: THREE.InstancedMesh;
    wildebeest: THREE.InstancedMesh;
    ostriches: THREE.InstancedMesh;
    hyenas: THREE.InstancedMesh;
    lions: THREE.InstancedMesh;
    vultures: THREE.InstancedMesh;
  }
  let blenderSet: BlenderWildlifeSet | null = null;
  if (typeof window !== 'undefined') {
    void loadRawGlbTemplate('/models/irhoud_wildlife.glb', true)
      .then((raw) => {
        if (!parent.parent) return;
        const makeInst = (nodeName: string, instName: string, maxCount: number, castShadow: boolean): THREE.InstancedMesh | null => {
          let src: THREE.Mesh | null = null;
          raw.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!src && m.isMesh && (m.name === nodeName || m.parent?.name === nodeName)) src = m;
          });
          if (!src) return null;
          const sm = src as THREE.Mesh;
          const geo = sm.geometry.clone();
          const mat = Array.isArray(sm.material) ? sm.material[0] : sm.material;
          const im = new THREE.InstancedMesh(geo, mat, maxCount);
          im.name = instName;
          im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          im.frustumCulled = false;
          im.castShadow = castShadow;
          im.receiveShadow = true;
          parent.add(im);
          return im;
        };
        const gaz = makeInst('Animal_Gazelle', 'BlenderGazelles', herd.length, true);
        const zeb = makeInst('Animal_Zebra', 'BlenderZebras', zebras.length, false);
        const wil = makeInst('Animal_Wildebeest', 'BlenderWildebeest', wildebeest.length, false);
        const ost = makeInst('Animal_Ostrich', 'BlenderOstriches', ostriches.length, false);
        const hye = makeInst('Animal_Hyena', 'BlenderHyenas', hyenas.length, false);
        const lio = makeInst('Animal_Lion', 'BlenderLions', 2, true);
        const vul = makeInst('Animal_Vulture', 'BlenderVultures', 24, false);
        if (!gaz || !zeb || !wil || !ost || !hye || !lio || !vul) return;

        // Subtle per-instance coat tinting (ostriches: dark male vs sandy female; wildebeest vs hartebeest)
        for (let i = 0; i < herd.length; i++) gaz.setColorAt(i, new THREE.Color(i % 3 === 0 ? 0xede0cc : 0xffffff));
        for (let i = 0; i < zebras.length; i++) zeb.setColorAt(i, new THREE.Color(0xffffff).multiplyScalar(0.92 + (i % 3) * 0.04));
        for (let i = 0; i < wildebeest.length; i++) wil.setColorAt(i, new THREE.Color(wildebeest[i].isHartebeest ? 0xdca56c : 0xffffff));
        for (let i = 0; i < ostriches.length; i++) ost.setColorAt(i, new THREE.Color(ostriches[i].male ? 0x3b3634 : 0xbaa587));
        for (let i = 0; i < hyenas.length; i++) hye.setColorAt(i, new THREE.Color(0xffffff).multiplyScalar(0.9 + (i % 3) * 0.06));
        lio.setColorAt(0, new THREE.Color(0xffffff));
        lio.setColorAt(1, new THREE.Color(0xdcc296));
        for (let i = 0; i < 24; i++) vul.setColorAt(i, new THREE.Color(0xffffff).multiplyScalar(0.92 + (i % 3) * 0.05));
        for (const im of [gaz, zeb, wil, ost, hye, lio, vul]) {
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
        }
        blenderSet = { gazelles: gaz, zebras: zeb, wildebeest: wil, ostriches: ost, hyenas: hye, lions: lio, vultures: vul };
        // Hide ellipsoid fallback animal clouds (megafauna stays visible ONLY for the 11 carcass ellipsoids)
        body.visible = false;
        birds.visible = false;
      })
      .catch(() => {
        // Keep synchronous ellipsoid fallback on load failure
      });
  }

  // Track last facing angle per animal so stationary grazing animals never snap-rotate
  const gazelleLastYaw = herd.map((a) => a.baseYaw);
  const zebraLastYaw = zebras.map((a) => a.baseYaw);
  const wildeLastYaw = wildebeest.map((a) => a.baseYaw);
  const ostrichLastYaw = ostriches.map((a) => a.baseYaw);

  let count = 0;
  let colored = 0;
  const ellipsoid = (x: number, y: number, z: number, w: number, h: number, d: number, tilt: number, hex: number) => {
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.rotation.set(0, 0, tilt);
    part.updateMatrix();
    body.setMatrixAt(count, part.matrix.premultiply(root.matrix));
    if (count >= colored) body.setColorAt(count, color.setHex(hex));
    count++;
  };

  let mCount = 0;
  let mColored = 0;
  const mPart = (x: number, y: number, z: number, w: number, h: number, d: number, rx: number, ry: number, rz: number, hex: number) => {
    if (mCount >= megaMax) return;
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.rotation.set(rx, ry, rz);
    part.updateMatrix();
    megafauna.setMatrixAt(mCount, part.matrix.premultiply(root.matrix));
    if (mCount >= mColored) megafauna.setColorAt(mCount, color.setHex(hex));
    mCount++;
  };

  return (time: number, height: Height, lite: boolean) => {
    count = 0;
    mCount = 0;
    if (height !== lastHeightFn) {
      lastHeightFn = height;
      for (let i = 0; i < grassSpots.length; i++) {
        const g = grassSpots[i];
        root.position.set(g.x, height(g.x, g.z), g.z);
        root.rotation.set(0, g.yaw, 0);
        root.scale.setScalar(g.scale);
        root.updateMatrix();
        grass.setMatrixAt(i, root.matrix);
      }
      grass.instanceMatrix.needsUpdate = true;
    }
    grass.count = lite ? 1500 : 5500;
    const useBlender = blenderSet !== null;

    // --- Compute active predator positions FIRST so prey can react & flee! ---
    const predators: PredatorThreat[] = [];

    // Prowling Berber lion (rests ~70% of the time under its shade acacia, occasionally paces 6–9 m)
    const lionRaw = time * 0.032 + 0.4;
    const lionFrac = lionRaw - Math.floor(lionRaw);
    const lionProwlAmt = THREE.MathUtils.smoothstep(lionFrac, 0.70, 0.85) * (1 - THREE.MathUtils.smoothstep(lionFrac, 0.88, 1.0));
    const lionAng = time * 0.08 + 0.3;
    const lionX = LION_HOME_E + Math.cos(lionAng) * 8.2 * lionProwlAmt;
    const lionZ = LION_HOME_S + Math.sin(lionAng) * 6.4 * lionProwlAmt;
    const lionDt = 0.05;
    const lRawNext = (time + lionDt) * 0.032 + 0.4;
    const lFracNext = lRawNext - Math.floor(lRawNext);
    const lAmtNext = THREE.MathUtils.smoothstep(lFracNext, 0.70, 0.85) * (1 - THREE.MathUtils.smoothstep(lFracNext, 0.88, 1.0));
    const lAngNext = (time + lionDt) * 0.08 + 0.3;
    const lionVx = (LION_HOME_E + Math.cos(lAngNext) * 8.2 * lAmtNext - lionX) / lionDt;
    const lionVz = (LION_HOME_S + Math.sin(lAngNext) * 6.4 * lAmtNext - lionZ) / lionDt;
    const lionMoving = Math.hypot(lionVx, lionVz) > 0.12;
    predators.push({ x: lionX, z: lionZ, radius: lionMoving ? 24 : 18 });

    // Roaming patrol hyena (index 2 in full mode) cruising an organic oval across the lower savanna
    const hCount = lite ? 2 : hyenas.length;
    const hyenaPositions: Array<{ x: number; z: number; yaw: number; stride: number }> = [];
    for (let i = 0; i < hCount; i++) {
      const h = hyenas[i];
      if (h.patrol) {
        const ang = time * 0.085 + 0.9 + i * 1.7;
        const px = h.patrolCenterE + Math.cos(ang) * 20;
        const pz = h.patrolCenterS + Math.sin(ang) * 45;
        const vx = -20 * 0.085 * Math.sin(ang);
        const vz = 45 * 0.085 * Math.cos(ang);
        const yaw = savannaHeading(vx, vz);
        const stride = Math.sin(time * 5.8 + i * 1.7) * .32;
        hyenaPositions.push({ x: px, z: pz, yaw, stride });
        predators.push({ x: px, z: pz, radius: 22 });
      } else {
        const ang = time * h.speed + h.phase;
        const dart = Math.sin(time * 1.1 + i * 2.4) * .65;
        const dr = 1.1 * .65 * Math.cos(time * 1.1 + i * 2.4);
        const r = h.radius + dart;
        const px = CARCASS_E + Math.cos(ang) * r;
        const pz = CARCASS_S + Math.sin(ang) * r;
        const vx = dr * Math.cos(ang) - r * h.speed * Math.sin(ang);
        const vz = dr * Math.sin(ang) + r * h.speed * Math.cos(ang);
        const yaw = savannaHeading(vx, vz);
        const stride = Math.sin(time * 6.2 + i * 1.7) * .32;
        hyenaPositions.push({ x: px, z: pz, yaw, stride });
      }
    }

    // --- 1. Gazellenherden (calm standing/grazing + reactive fleeing) ---
    const size = lite ? 22 : herd.length;
    for (let i = 0; i < size; i++) {
      const animal = herd[i];
      const basePose = gazellePose(time, animal.phase, animal.east, animal.south);
      // Intermittent idle grazing mixed with gentle drifts (retains exact movement delta for tests!)
      const w = intermittentWander(time, animal.phase, 1.3, 11.5, 0.042, gazelleLastYaw[i]);
      const baseX = time <= 4.1 ? basePose.x : animal.east + w.dx;
      const baseZ = time <= 4.1 ? basePose.z : animal.south + w.dz;
      const baseSpeed = time <= 4.1 ? (1 - basePose.grazing) * 0.7 : w.speed;
      const flee = fleeFromPredators(baseX, baseZ, predators);
      const x = flee.x;
      const z = flee.z;
      let yaw = time <= 4.1 ? basePose.yaw : w.yaw;
      if (flee.fleeing && Math.hypot(flee.awayX, flee.awayZ) > 0.01) {
        yaw = lerpAngle(yaw, savannaHeading(flee.awayX, flee.awayZ), Math.min(1, flee.urgency * 1.4));
      }
      gazelleLastYaw[i] = yaw;
      const stride = flee.fleeing
        ? Math.sin(time * 9.5 + animal.phase) * Math.min(1, 0.55 + flee.urgency * 0.6)
        : Math.sin(time * 5.2 + animal.phase) * THREE.MathUtils.smoothstep(baseSpeed, 0.08, 0.55);
      const alert = flee.fleeing ? 1 : THREE.MathUtils.smoothstep(Math.sin(time * .24 + animal.phase * 3.1), .68, .92);
      const grazing = flee.fleeing ? 0 : (1 - THREE.MathUtils.smoothstep(baseSpeed, 0.06, 0.35)) * (1 - alert);

      const gy = height(x, z);
      if (useBlender && blenderSet) {
        root.position.set(x, gy + Math.abs(stride) * 0.055, z);
        root.rotation.set(0, yaw, -0.15 * grazing, 'YXZ');
        root.scale.setScalar(animal.scale * 1.05);
        root.updateMatrix();
        blenderSet.gazelles.setMatrixAt(i, root.matrix);
        continue;
      }

      root.position.set(x, gy, z);
      root.rotation.set(0, yaw, 0);
      root.scale.setScalar(animal.scale);
      root.updateMatrix();
      const ochre = i % 3 ? 0xbd854a : 0xb0773e, dark = 0x3a281f, pale = 0xeee0bc;
      ellipsoid(0, .68, 0, .48, .205, .153, 0, ochre);
      ellipsoid(0, .56, 0, .38, .102, .135, 0, pale);
      ellipsoid(-.435, .73, 0, .11, .135, .13, 0, pale);
      ellipsoid(-.51, .69, 0, .022, .135, .022, -.32, dark);
      const angle = 1.08 - grazing * 2.42;
      const dx = .46 * Math.cos(angle), dy = .46 * Math.sin(angle);
      const hx = .34 + dx, hy = .74 + dy;
      ellipsoid(.32 + dx / 2, .74 + dy / 2, 0, .29, .093, .085, angle, ochre);
      ellipsoid(.29, .7, 0, .17, .201, .139, angle * .42, ochre);
      ellipsoid(-.29, .698, 0, .169, .19, .15, -.31, ochre);
      const pitch = -.42 - .88 * grazing;
      ellipsoid(hx + .06, hy, 0, .153, .092, .076, pitch, ochre);
      ellipsoid(hx + .06 + .135 * Math.cos(pitch), hy + .135 * Math.sin(pitch), 0, .055, .047, .049, pitch, dark);
      for (const side of [-1, 1]) {
        ellipsoid(0, .63, side * .137, .36, .034, .018, 0, dark);
        ellipsoid(hx - .051, hy + .078, side * .079, .031, .089, .032, .95 - grazing * .4, pale);
        ellipsoid(hx + .083, hy + .024, side * .068, .017, .015, .012, 0, dark);
        const horn = .31 - grazing * .86;
        const hornX = hx - .11 * Math.sin(horn), hornY = hy + .045 + .11 * Math.cos(horn);
        ellipsoid(hornX, hornY, side * .039, .017, .125, .015, horn, dark);
        ellipsoid(2 * hornX - hx + .006, 2 * hornY - hy, side * .043, .009, .062, .009, horn - .46, dark);
        for (const end of [-1, 1]) {
          const lx = .31 * end, lz = .097 * side;
          const forward = lx + end * side * stride * .16;
          const foot = root.position.y - height(x + (forward * Math.cos(yaw) + lz * Math.sin(yaw)) * animal.scale,
            z + (lz * Math.cos(yaw) - forward * Math.sin(yaw)) * animal.scale);
          const length = .6 + foot / animal.scale;
          const knee = (lx + forward) / 2 + end * .046;
          const half = length / 2;
          ellipsoid((lx + knee) / 2, .6 - half / 2, lz, .046, Math.hypot(knee - lx, half) * .62, .047,
            Math.atan2(knee - lx, half), ochre);
          ellipsoid((knee + forward) / 2, .6 - 1.5 * half, lz, .019, Math.hypot(forward - knee, half) * .55, .02,
            Math.atan2(forward - knee, half), dark);
        }
      }
    }
    if (useBlender && blenderSet) {
      blenderSet.gazelles.count = size;
      blenderSet.gazelles.instanceMatrix.needsUpdate = true;
    } else {
      body.count = count;
      if (count > colored && body.instanceColor) {
        body.instanceColor.needsUpdate = true;
        colored = count;
      }
    }

    // --- 2. Equus mauritanicus (Zebras) — calm standing/grazing + fleeing ---
    const zCount = lite ? 8 : zebras.length;
    for (let i = 0; i < zCount; i++) {
      const z = zebras[i];
      const w = intermittentWander(time, z.phase, 2.8, 8.8, 0.036, zebraLastYaw[i]);
      const flee = fleeFromPredators(z.e + w.dx, z.s + w.dz, predators);
      let yaw = w.yaw;
      if (flee.fleeing && Math.hypot(flee.awayX, flee.awayZ) > 0.01) {
        yaw = lerpAngle(yaw, savannaHeading(flee.awayX, flee.awayZ), Math.min(1, flee.urgency * 1.4));
      }
      zebraLastYaw[i] = yaw;
      const moveAmt = flee.fleeing ? 1 : THREE.MathUtils.smoothstep(w.speed, 0.06, 0.45);
      const stride = Math.sin(time * (flee.fleeing ? 8.0 : 4.2) + z.phase) * (flee.fleeing ? .34 : .24) * moveAmt;
      const headDip = (1 - moveAmt) * (0.45 + 0.45 * Math.sin(time * 0.35 + i * 1.9));
      const zy = height(flee.x, flee.z);
      if (useBlender && blenderSet) {
        root.position.set(flee.x, zy + Math.abs(stride) * 0.06, flee.z);
        root.rotation.set(0, yaw, -0.10 * headDip, 'YXZ');
        root.scale.setScalar(z.scale * 1.0);
        root.updateMatrix();
        blenderSet.zebras.setMatrixAt(i, root.matrix);
        continue;
      }
      root.position.set(flee.x, zy, flee.z);
      root.rotation.set(0, yaw, 0);
      root.scale.setScalar(z.scale * .96);
      root.updateMatrix();
      mPart(0, 1.05, 0, .82, .36, .30, 0, 0, 0, 0xf2ede0);
      mPart(.26, 1.12, 0, .12, .37, .31, 0, 0, .18, 0x2a2420);
      mPart(-.08, 1.10, 0, .11, .36, .31, 0, 0, -.06, 0x2a2420);
      mPart(-.40, 1.08, 0, .13, .34, .30, 0, 0, -.25, 0x2a2420);
      mPart(.58, 1.38 - headDip * .22, 0, .42, .20, .18, 0, 0, .78 - headDip * .55, 0xf0eadb);
      mPart(.48, 1.50 - headDip * .22, 0, .36, .08, .06, 0, 0, .82 - headDip * .55, 0x241f1c);
      mPart(.92, 1.56 - headDip * .42, 0, .28, .14, .13, 0, 0, -.38 - headDip * .35, 0x2a2420);
      mPart(-.86, 1.02, 0, .06, .34, .06, 0, 0, -.35, 0x241f1c);
      mPart(.46, .48, .19, .09, .54, .09, 0, 0, stride, 0xe8e1d2);
      mPart(.46, .48, -.19, .09, .54, .09, 0, 0, -stride, 0x2a2420);
      mPart(-.48, .48, .19, .09, .54, .09, 0, 0, -stride, 0xe8e1d2);
      mPart(-.48, .48, -.19, .09, .54, .09, 0, 0, stride, 0x2a2420);
    }

    // --- 3. Connochaetes & Alcelaphus (Streifengnus & Kuhantilopen) — calm grazing + fleeing ---
    const wCount = lite ? 10 : wildebeest.length;
    for (let i = 0; i < wCount; i++) {
      const wb = wildebeest[i];
      const w = intermittentWander(time, wb.phase, 2.8, 9.5, 0.031, wildeLastYaw[i]);
      const flee = fleeFromPredators(wb.e + w.dx, wb.s + w.dz, predators);
      let yaw = w.yaw;
      if (flee.fleeing && Math.hypot(flee.awayX, flee.awayZ) > 0.01) {
        yaw = lerpAngle(yaw, savannaHeading(flee.awayX, flee.awayZ), Math.min(1, flee.urgency * 1.4));
      }
      wildeLastYaw[i] = yaw;
      const moveAmt = flee.fleeing ? 1 : THREE.MathUtils.smoothstep(w.speed, 0.05, 0.40);
      const stride = Math.sin(time * (flee.fleeing ? 7.5 : 3.6) + wb.phase) * (flee.fleeing ? .30 : .20) * moveAmt;
      const coat = wb.isHartebeest ? 0x9c6d42 : 0x56514b;
      const dark = 0x2b2622;
      const wy = height(flee.x, flee.z);
      if (useBlender && blenderSet) {
        root.position.set(flee.x, wy + Math.abs(stride) * 0.055, flee.z);
        root.rotation.set(0, yaw, 0, 'YXZ');
        root.scale.setScalar(wb.scale * 1.0);
        root.updateMatrix();
        blenderSet.wildebeest.setMatrixAt(i, root.matrix);
        continue;
      }
      root.position.set(flee.x, wy, flee.z);
      root.rotation.set(0, yaw, 0);
      root.scale.setScalar(wb.scale * .96);
      root.updateMatrix();
      mPart(0, 1.02, 0, .86, .34, .32, 0, 0, -.08, coat);
      mPart(.42, 1.16, 0, .40, .42, .34, 0, 0, .05, coat);
      mPart(.32, 1.44, 0, .34, .18, .08, 0, 0, -.25, dark);
      mPart(.82, 1.18, 0, .30, .18, .18, 0, 0, -.75, dark);
      mPart(.78, 1.38, .16, .06, .20, .05, .45, 0, .25, 0x3b3530);
      mPart(.78, 1.38, -.16, .06, .20, .05, -.45, 0, .25, 0x3b3530);
      mPart(-.88, .92, 0, .07, .36, .07, 0, 0, -.25, dark);
      mPart(.50, .48, .20, .09, .54, .09, 0, 0, stride, dark);
      mPart(.50, .48, -.20, .09, .54, .09, 0, 0, -stride, coat);
      mPart(-.52, .45, .20, .085, .50, .085, 0, 0, -stride, dark);
      mPart(-.52, .45, -.20, .085, .50, .085, 0, 0, stride, coat);
    }

    // --- 4. Struthio camelus (Nordafrikanische Strauße) — calm standing + reactive sprinting ---
    const oCount = lite ? 4 : ostriches.length;
    for (let i = 0; i < oCount; i++) {
      const o = ostriches[i];
      const w = intermittentWander(time, o.phase, 5.8, 7.6, 0.044, ostrichLastYaw[i]);
      const flee = fleeFromPredators(o.e + w.dx, o.s + w.dz, predators);
      let yaw = w.yaw;
      if (flee.fleeing && Math.hypot(flee.awayX, flee.awayZ) > 0.01) {
        yaw = lerpAngle(yaw, savannaHeading(flee.awayX, flee.awayZ), Math.min(1, flee.urgency * 1.4));
      }
      ostrichLastYaw[i] = yaw;
      const moveAmt = flee.fleeing ? 1 : THREE.MathUtils.smoothstep(w.speed, 0.06, 0.45);
      const stride = Math.sin(time * (flee.fleeing ? 8.8 : 4.8) + o.phase) * (flee.fleeing ? .42 : .30) * moveAmt;
      const bodyCol = o.male ? 0x222020 : 0x877660;
      const wingCol = o.male ? 0xf2efe8 : 0x9b8a72;
      const oy = height(flee.x, flee.z);
      if (useBlender && blenderSet) {
        root.position.set(flee.x, oy + Math.abs(stride) * 0.06, flee.z);
        root.rotation.set(0, yaw, 0, 'YXZ');
        root.scale.setScalar(o.scale * 0.98);
        root.updateMatrix();
        blenderSet.ostriches.setMatrixAt(i, root.matrix);
        continue;
      }
      root.position.set(flee.x, oy, flee.z);
      root.rotation.set(0, yaw, 0);
      root.scale.setScalar(o.scale * .95);
      root.updateMatrix();
      mPart(0, 1.22, 0, .54, .38, .38, 0, 0, .08, bodyCol);
      mPart(-.10, 1.20, .34, .36, .20, .08, 0, 0, -.1, wingCol);
      mPart(-.10, 1.20, -.34, .36, .20, .08, 0, 0, -.1, wingCol);
      mPart(.42, 1.88, 0, .09, .62, .09, 0, 0, -.16, 0xd8c3aa);
      mPart(.54, 2.42, 0, .16, .11, .11, 0, 0, -.12, 0xd8c3aa);
      mPart(-.56, 1.18, 0, .20, .18, .16, 0, 0, .25, wingCol);
      mPart(.02, .56, .17, .06, .62, .06, 0, 0, stride, 0xcab096);
      mPart(.02, .56, -.17, .06, .62, .06, 0, 0, -stride, 0xcab096);
    }

    // --- 5. Verendete Antilope / Kadaver im Zentrum der offenen Terrasse (128, -6) ---
    root.position.set(CARCASS_E, height(CARCASS_E, CARCASS_S), CARCASS_S);
    root.rotation.set(0, .55, 0);
    root.scale.setScalar(1.05);
    root.updateMatrix();
    mPart(0, .03, 0, 2.8, .05, 2.2, 0, 0, 0, 0x9b8058);
    mPart(0, .22, 0, .86, .22, .42, 0, 0, .06, 0xb88652);
    mPart(.12, .28, .18, .62, .16, .26, 0, 0, .05, 0xeee1c4);
    mPart(-.58, .18, -.08, .32, .20, .26, 0, 0, -.12, 0x9d6f40);
    mPart(.78, .16, .24, .34, .11, .14, 0, -.45, .04, 0xb07f4c);
    mPart(1.06, .14, .34, .22, .11, .12, 0, -.5, 0, 0x6b4b32);
    mPart(1.02, .24, .54, .03, .22, .03, 1.3, 0, .4, 0x362a20);
    mPart(.50, .14, -.52, .44, .055, .055, 0, -.35, 0, 0x8d633a);
    mPart(.32, .14, .54, .44, .055, .055, 0, .38, 0, 0x8d633a);
    mPart(-.52, .14, .52, .44, .055, .055, 0, .22, 0, 0x8d633a);
    mPart(-.64, .14, -.46, .42, .055, .055, 0, -.25, 0, 0x8d633a);

    // --- 6. Crocuta crocuta (Tüpfelhyänen: 2 am Kadaver, 3 auf Patrouille) ---
    for (let i = 0; i < hCount; i++) {
      const h = hyenas[i];
      const hp = hyenaPositions[i];
      const hy = height(hp.x, hp.z);
      if (useBlender && blenderSet) {
        root.position.set(hp.x, hy + Math.abs(hp.stride) * 0.05, hp.z);
        root.rotation.set(0, hp.yaw, 0, 'YXZ');
        root.scale.setScalar(h.scale * 1.0);
        root.updateMatrix();
        blenderSet.hyenas.setMatrixAt(i, root.matrix);
        continue;
      }
      root.position.set(hp.x, hy, hp.z);
      root.rotation.set(0, hp.yaw, 0);
      root.scale.setScalar(h.scale * .96);
      root.updateMatrix();
      mPart(0, .68, 0, .54, .26, .21, 0, 0, .18, 0xa88f64);
      mPart(.32, .78, 0, .28, .26, .22, 0, 0, .10, 0x937b52);
      mPart(.62, .84, 0, .20, .16, .16, 0, 0, -.12, 0x8c734c);
      mPart(.78, .79, 0, .11, .09, .10, 0, 0, -.18, 0x3b3127);
      mPart(.58, 1.00, .12, .07, .09, .05, 0, 0, 0, 0x3f3429);
      mPart(.58, 1.00, -.12, .07, .09, .05, 0, 0, 0, 0x3f3429);
      mPart(.38, .34, .14, .065, .38, .065, 0, 0, hp.stride, 0x8c734c);
      mPart(.38, .34, -.14, .065, .38, .065, 0, 0, -hp.stride, 0x7a6342);
      mPart(-.38, .28, .14, .06, .32, .06, 0, 0, -hp.stride, 0x8c734c);
      mPart(-.38, .28, -.14, .06, .32, .06, 0, 0, hp.stride, 0x7a6342);
    }

    // --- 7. Berberlöwe (Panthera leo) resting mostly under shade acacia, occasionally prowling ---
    const lionYaw = lionMoving
      ? savannaHeading(lionVx, lionVz)
      : savannaHeading(CARCASS_E - lionX, CARCASS_S - lionZ) + Math.sin(time * .24) * .08;
    const lionLeg = lionMoving ? Math.sin(time * 4.4) * .22 : 0;
    const ly = height(lionX, lionZ);
    if (useBlender && blenderSet) {
      root.position.set(lionX, ly + Math.abs(lionLeg) * 0.04, lionZ);
      root.rotation.set(0, lionYaw, 0, 'YXZ');
      root.scale.setScalar(1.08);
      root.updateMatrix();
      blenderSet.lions.setMatrixAt(0, root.matrix);
      // Companion lioness resting calmly in the shade beside the hero lion
      const l2x = LION_HOME_E + 2.6;
      const l2z = LION_HOME_S - 2.2;
      root.position.set(l2x, height(l2x, l2z) - 0.14, l2z);
      root.rotation.set(0, lionYaw + 0.65, 0, 'YXZ');
      root.scale.setScalar(0.92);
      root.updateMatrix();
      blenderSet.lions.setMatrixAt(1, root.matrix);
      blenderSet.lions.count = 2;
      blenderSet.zebras.count = zCount;
      blenderSet.wildebeest.count = wCount;
      blenderSet.ostriches.count = oCount;
      blenderSet.hyenas.count = hCount;
      blenderSet.zebras.instanceMatrix.needsUpdate = true;
      blenderSet.wildebeest.instanceMatrix.needsUpdate = true;
      blenderSet.ostriches.instanceMatrix.needsUpdate = true;
      blenderSet.hyenas.instanceMatrix.needsUpdate = true;
      blenderSet.lions.instanceMatrix.needsUpdate = true;
    } else {
      root.position.set(lionX, ly, lionZ);
      root.rotation.set(0, lionYaw, 0);
      root.scale.setScalar(1.08);
      root.updateMatrix();
      const tawny = 0xc59a57, mane = 0x523822;
      const lionLift = lionMoving ? .24 : 0;
      mPart(0, .38 + lionLift, 0, .88, .30, .34, 0, 0, -.04, tawny);
      mPart(.58, .58 + lionLift, 0, .40, .40, .38, 0, 0, .12, mane);
      mPart(.78, .72 + lionLift, 0, .24, .21, .21, 0, 0, -.08, tawny);
      mPart(.98, .66 + lionLift, 0, .11, .10, .11, 0, 0, -.12, 0x3b2a1c);
      mPart(.72, .92 + lionLift, .16, .08, .09, .05, 0, 0, 0, tawny);
      mPart(.72, .92 + lionLift, -.16, .08, .09, .05, 0, 0, 0, tawny);
      mPart(.76 - lionLift * .9, .16 + lionLift * .4, .20, .34 - lionLift * .9, .11 + lionLift * .8, .11, 0, 0, lionLeg, tawny);
      mPart(.76 - lionLift * .9, .16 + lionLift * .4, -.20, .34 - lionLift * .9, .11 + lionLift * .8, .11, 0, 0, -lionLeg, tawny);
      mPart(-.62, .20 + lionLift * .2, .24, .32 - lionLift * .8, .14 + lionLift * .7, .14, 0, 0, -lionLeg, tawny);
      mPart(-.62, .20 + lionLift * .2, -.24, .32 - lionLift * .8, .14 + lionLift * .7, .14, 0, 0, lionLeg, tawny);
      mPart(-.96, .16 + lionLift * .6, .12, .26, .06, .06, 0, -.4, 0, 0x452d1a);
    }

    megafauna.count = mCount;
    if (mCount > mColored && megafauna.instanceColor) {
      megafauna.instanceColor.needsUpdate = true;
      mColored = mCount;
    }

    // --- 8. Geier-Thermik / Vulture Kettles (16 over carcass + 8 in second thermal at (260, 75)) ---
    const carcassY = height(CARCASS_E, CARCASS_S);
    const therm2Y = height(260, 75);
    const vultures = lite ? 10 : 24;
    for (let i = 0; i < vultures; i++) {
      const inTherm2 = i >= 16;
      const idx = inTherm2 ? i - 16 : i;
      const lower = !inTherm2 && idx < 6;
      const speed = lower ? (.28 + idx * .025) : (.15 + idx * .012);
      const a = time * speed + idx * (lower ? 1.05 : 0.63);
      const radius = lower ? (7.0 + idx * 1.6) : (14.0 + idx * 2.2);
      const alt = lower
        ? (10.0 + idx * 2.6 + Math.sin(a * 1.5) * 1.3)
        : (28.0 + idx * 3.8 + Math.sin(a * 1.3) * 2.4);
      const vx = -radius * speed * Math.sin(a);
      const vz = radius * speed * Math.cos(a);
      const cx = inTherm2 ? 260 : CARCASS_E;
      const cz = inTherm2 ? 75 : CARCASS_S;
      const baseAlt = inTherm2 ? therm2Y : carcassY;
      root.position.set(cx + radius * Math.cos(a), baseAlt + alt, cz + radius * Math.sin(a));
      root.rotation.set(0.24, savannaHeading(vx, vz), 0, 'YXZ');
      root.scale.setScalar(lower ? 0.85 : 0.72);
      root.updateMatrix();
      if (useBlender && blenderSet) {
        blenderSet.vultures.setMatrixAt(i, root.matrix);
        continue;
      }
      root.rotation.set(0, savannaHeading(vx, vz), .24, 'YXZ');
      root.scale.setScalar(lower ? 0.68 : 0.54);
      root.updateMatrix();
      const flap = .08 + .08 * Math.sin(time * 2.1 + i * 1.9) * Math.max(0, Math.cos(a * 2.5));
      for (let wing = 0; wing < 2; wing++) {
        part.position.set(0, 0, 0);
        part.scale.set(1, 1, wing ? -1 : 1);
        part.rotation.set(0, wing * Math.PI, flap, 'YXZ');
        part.updateMatrix();
        birds.setMatrixAt(2 * i + wing, part.matrix.premultiply(root.matrix));
      }
    }
    if (useBlender && blenderSet) {
      blenderSet.vultures.count = vultures;
      blenderSet.vultures.instanceMatrix.needsUpdate = true;
    } else {
      birds.count = vultures * 2;
      body.instanceMatrix.needsUpdate = true;
      birds.instanceMatrix.needsUpdate = true;
    }
    megafauna.instanceMatrix.needsUpdate = true;
  };
}
