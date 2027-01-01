import * as THREE from 'three';
import type { LocalEnuFrame } from '../astronomy/groundObserver.ts';
import {
  APPROACH_DIKE_CREST_OFFSET_M,
  DIKE_HEADING_OFFSET_RAD,
  GELTING_LAND_COAST_POINTS,
  GELTING_LAND_LOOK_POINTS,
} from '../scene/geltingDikeScene.ts';

/**
 * Picks a smooth approach direction that stays strictly on the camera's side of the nebula,
 * gently biasing toward Sol's face-on axis when already in the front/back hemisphere.
 */
export function computeNebulaApproachDir(
  fromPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  solNormal: THREE.Vector3
): THREE.Vector3 {
  const fromCamDir = fromPos.clone().sub(targetPos);
  if (fromCamDir.lengthSq() < 1e-6) {
    return solNormal.clone().normalize();
  }
  fromCamDir.normalize();

  const dot = fromCamDir.dot(solNormal);
  if (dot >= 0.35) {
    return fromCamDir.lerp(solNormal, 0.45).normalize();
  }
  if (dot <= -0.35) {
    return fromCamDir.lerp(solNormal.clone().negate(), 0.45).normalize();
  }
  return fromCamDir;
}

/**
 * Always approaches neighbor galaxy photo-planes nearly face-on (~8 deg max tilt) from the
 * camera's closer side so galaxies never end up viewed edge-on or washed out.
 */
export function computeGalaxyFaceOnApproachDir(
  fromPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  frontNormal: THREE.Vector3
): THREE.Vector3 {
  const norm =
    frontNormal.lengthSq() > 1e-6 ? frontNormal.clone().normalize() : new THREE.Vector3(0, 0, 1);
  const fromCamDir = fromPos.clone().sub(targetPos);
  if (fromCamDir.lengthSq() < 1e-6) {
    return norm;
  }
  fromCamDir.normalize();

  const dot = fromCamDir.dot(norm);
  const faceAxis = dot < -0.15 ? norm.clone().negate() : norm;
  const tangent = fromCamDir.clone().addScaledVector(faceAxis, -fromCamDir.dot(faceAxis));
  if (tangent.lengthSq() < 1e-6) {
    return faceAxis;
  }
  tangent.normalize();
  // cos(8°) ≈ 0.9903, sin(8°) ≈ 0.1392 -> keeps |dot(dir, frontNormal)| >= 0.985
  return faceAxis.multiplyScalar(0.9903).addScaledVector(tangent, 0.1392).normalize();
}

export function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

export function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function smootherstep01(t: number): number {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

export function lerpLogRadius(rFrom: number, rTo: number, t: number): number {
  const a = Math.max(1e-4, rFrom);
  const b = Math.max(1e-4, rTo);
  return a * Math.pow(b / a, clamp01(t));
}

export function computeTransitionDirection(
  camPos: THREE.Vector3,
  originPos: THREE.Vector3,
  fallback = new THREE.Vector3(0, 0.36, 0.93)
): THREE.Vector3 {
  const dir = camPos.clone().sub(originPos);
  if (dir.lengthSq() < 1e-8) {
    return fallback.clone().normalize();
  }
  return dir.normalize();
}

export function computeWarpIntensity(speedLyPerSec: number, transitionPulse: number): number {
  const speedContrib =
    speedLyPerSec <= 15
      ? 0
      : smoothstep01((Math.log10(Math.max(1, speedLyPerSec)) - 1.18) / 2.2) * 0.85;
  return clamp01(Math.max(speedContrib, clamp01(transitionPulse)));
}

/**
 * Spherical linear interpolation between two unit vectors, with safe handling for collinear/antipodal cases.
 */
export function slerpUnitVectors(
  from: THREE.Vector3,
  to: THREE.Vector3,
  t: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const k = Math.max(0, Math.min(1, t));
  const dot = Math.max(-1, Math.min(1, from.dot(to)));

  if (dot > 0.9995) {
    return out.copy(from).lerp(to, k).normalize();
  }

  if (dot < -0.9995) {
    const ref = Math.abs(from.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const axis = new THREE.Vector3().crossVectors(ref, from).normalize();
    return out.copy(from).applyAxisAngle(axis, Math.PI * k).normalize();
  }

  const theta = Math.acos(dot);
  const sinTheta = Math.sin(theta);
  const w0 = Math.sin((1 - k) * theta) / sinTheta;
  const w1 = Math.sin(k * theta) / sinTheta;
  return out
    .set(from.x * w0 + to.x * w1, from.y * w0 + to.y * w1, from.z * w0 + to.z * w1)
    .normalize();
}

export const SOLAR_EXIT_RECEDE_END = 0.22;
export const SOLAR_EXIT_SQUEEZE_END = 0.24;
export const SOLAR_EXIT_MODE_BLEND_END = 0.58;

export interface SkyOpticsResult {
  parallaxMag: number;
  bandSqueeze: number;
  skyFade: number;
}

export function computeSolarPreZoomProgress(
  camDist: number,
  outerRadius: number,
  triggerDist: number
): number {
  const startDist = Math.max(240, outerRadius * 2.15);
  if (camDist <= startDist) return 0;
  return smoothstep01((camDist - startDist) / Math.max(1, triggerDist - startDist));
}

export function computeInterstellarSkyOptics(camGalPos: THREE.Vector3): SkyOpticsResult {
  const distSol = camGalPos.length();
  const logMin = Math.log10(1.8);
  const logMax = Math.log10(10_000);
  const u = clamp01((Math.log10(Math.max(1.8, distSol)) - logMin) / (logMax - logMin));
  const curve = 0.22 * u + 0.78 * u * u;

  // Keep parallax & band squeeze subtle so the 2D Gaia panorama stays aligned with the 3D stars
  // while cross-fading cleanly out before the camera rises high over the galactic disk.
  const parallaxMag = SOLAR_EXIT_RECEDE_END + 0.14 * curve;
  const bandSqueeze = SOLAR_EXIT_SQUEEZE_END + 0.34 * curve;
  const farMetric = Math.max(Math.abs(camGalPos.y) * 1.45, distSol * 0.78);
  const skyFade = 1 - smootherstep01((farMetric - 1_250) / (7_800 - 1_250));
  return { parallaxMag, bandSqueeze, skyFade };
}

export function computeInterstellarParallaxVec(
  camGalPos: THREE.Vector3,
  parallaxMag: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  if (parallaxMag <= 1e-6 || camGalPos.lengthSq() < 1e-8) {
    return out.set(0, 0, 0);
  }
  const distSol = camGalPos.length();
  const logMin = Math.log10(1.8);
  const logMax = Math.log10(10_000);
  const u = clamp01((Math.log10(Math.max(1.8, distSol)) - logMin) / (logMax - logMin));
  return out
    .set(camGalPos.x, camGalPos.y * (1 + 0.2 * u), camGalPos.z)
    .normalize()
    .multiplyScalar(Math.min(0.42, parallaxMag));
}

export function warpSkyRayDirection(
  dir: THREE.Vector3,
  parallax: THREE.Vector3,
  bandSqueeze: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  out.copy(dir);
  if (out.lengthSq() < 1e-12) {
    return out.set(0, 0, -1);
  }
  out.normalize();

  const rawLen2 = parallax.lengthSq();
  const pLen2 = Math.min(rawLen2, 0.64);
  if (pLen2 > 1e-6) {
    const scale = rawLen2 > 0.64 ? Math.sqrt(0.64 / rawLen2) : 1;
    const px = parallax.x * scale;
    const py = parallax.y * scale;
    const pz = parallax.z * scale;
    const b = px * out.x + py * out.y + pz * out.z;
    const disc = Math.max(0, b * b + 1 - pLen2);
    const t = -b + Math.sqrt(disc);
    out.set(px + out.x * t, py + out.y * t, pz + out.z * t).normalize();
  }

  if (bandSqueeze > 1e-4) {
    out.y *= 1 + bandSqueeze;
    out.normalize();
  }
  return out;
}

export interface EarthOrbitMoonAlignResult {
  startInPlane: THREE.Vector3;
  launchInPlane: THREE.Vector3;
  launchTangent: THREE.Vector3;
  deltaAngleRad: number;
  totalAngleRad: number;
}

const MATH_UP_Y = new THREE.Vector3(0, 1, 0);

/**
 * Computes a calm, monotonically prograde (> 360°) Earth orbital trajectory that
 * lines up at the Translunar Injection (TLI) tangent point behind Earth, leaving Earth
 * in the foreground while aiming directly forward toward the Moon.
 */
export function computeEarthOrbitToMoonAlign(
  startDir: THREE.Vector3,
  moonDir: THREE.Vector3,
  orbitNormal: THREE.Vector3
): EarthOrbitMoonAlignResult {
  const norm =
    orbitNormal.lengthSq() > 1e-6 ? orbitNormal.clone().normalize() : new THREE.Vector3(0, 1, 0);

  const projectUnit = (v: THREE.Vector3, fallback: THREE.Vector3): THREE.Vector3 => {
    const p = v.clone().addScaledVector(norm, -v.dot(norm));
    if (p.lengthSq() > 1e-6) return p.normalize();
    const fb = fallback.clone().addScaledVector(norm, -fallback.dot(norm));
    if (fb.lengthSq() > 1e-6) return fb.normalize();
    return new THREE.Vector3(0, 0, 1).cross(norm).normalize();
  };

  const moonInPlane = projectUnit(moonDir, new THREE.Vector3(1, 0, 0));
  const startInPlane = projectUnit(startDir, moonInPlane);

  // TLI position sits -125 deg behind the Moon along the prograde (+norm) orbit so the
  // orbital tangent at launch is ~35 deg from the Moon (dot > 0.81) and clears Earth's limb.
  const launchInPlane = moonInPlane.clone().applyAxisAngle(norm, (-125 * Math.PI) / 180).normalize();
  const launchTangent = new THREE.Vector3().crossVectors(norm, launchInPlane).normalize();

  const crossDot = new THREE.Vector3().crossVectors(startInPlane, launchInPlane).dot(norm);
  const dot = THREE.MathUtils.clamp(startInPlane.dot(launchInPlane), -1, 1);
  let deltaAngleRad = Math.atan2(crossDot, dot);
  if (deltaAngleRad < 0) {
    deltaAngleRad += Math.PI * 2;
  }

  return {
    startInPlane,
    launchInPlane,
    launchTangent,
    deltaAngleRad,
    totalAngleRad: Math.PI * 2 + deltaAngleRad,
  };
}

/**
 * Picks a bright sunlit planetary approach flank on the camera's near hemisphere so
 * arrivals never overshoot past the planet and backtrack.
 */
export function computeNearSunlitApproachDir(
  fromDir: THREE.Vector3,
  sunDir: THREE.Vector3,
  elev: number
): THREE.Vector3 {
  const sun =
    sunDir.lengthSq() > 1e-6 ? sunDir.clone().normalize() : new THREE.Vector3(1, 0, 0);
  const from =
    fromDir.lengthSq() > 1e-6 ? fromDir.clone().normalize() : sun.clone();

  const candA = sun.clone().applyAxisAngle(MATH_UP_Y, -0.56).normalize();
  const candB = sun.clone().applyAxisAngle(MATH_UP_Y, 0.56).normalize();
  const best = candA.dot(from) >= candB.dot(from) ? candA : candB;

  const horizDir = best.clone();
  const dotFrom = horizDir.dot(from);
  if (dotFrom < 0.25) {
    const fromFlat = new THREE.Vector3(from.x, 0, from.z);
    if (fromFlat.lengthSq() > 1e-5) {
      fromFlat.normalize();
      const blended = horizDir.clone().lerp(fromFlat, 0.28).normalize();
      if (blended.dot(sun) >= 0.45) {
        horizDir.copy(blended);
      }
    }
  }

  return horizDir.addScaledVector(MATH_UP_Y, elev).normalize();
}

/**
 * Computes a scenic arrival offset around `targetPos` at distance `dist` and elevation `elevDeg`,
 * preserving the camera's actual current horizontal approach direction so multi-hop flights never
 * swing 180° around an object when arriving from the opposite hemisphere.
 */
export function computeNaturalApproachOffset(
  fromPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  dist: number,
  elevDeg: number,
  fallbackAzRad = THREE.MathUtils.degToRad(40),
  upAxis: THREE.Vector3 = FLT_UP_Y,
  preserveHemisphere = false
): THREE.Vector3 {
  const up = upAxis.lengthSq() > 1e-6 ? upAxis.clone().normalize() : FLT_UP_Y.clone();
  const rel = fromPos.clone().sub(targetPos);
  const relLenSq = rel.lengthSq();
  let elevRad = THREE.MathUtils.degToRad(elevDeg);
  if (preserveHemisphere && relLenSq > 1e-6) {
    const relLen = Math.sqrt(relLenSq);
    if (rel.dot(up) < -relLen * 0.12) {
      elevRad = -elevRad;
    }
  }

  const horiz = rel.clone().addScaledVector(up, -rel.dot(up));
  if (relLenSq < 1e-6 || horiz.lengthSq() < 1e-5 * relLenSq) {
    const refAxis = Math.abs(up.x) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const refA = refAxis.addScaledVector(up, -refAxis.dot(up)).normalize();
    const refB = new THREE.Vector3().crossVectors(refA, up).normalize();
    horiz
      .copy(refA)
      .multiplyScalar(Math.cos(fallbackAzRad))
      .addScaledVector(refB, Math.sin(fallbackAzRad));
  } else {
    horiz.normalize();
  }

  const cosE = Math.cos(elevRad);
  const sinE = Math.sin(elevRad);
  return horiz.multiplyScalar(cosE).addScaledVector(up, sinE).normalize().multiplyScalar(dist);
}

export interface SmoothFlightCurve {
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  p3: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromUp: THREE.Vector3;
  toUp: THREE.Vector3;
  qStart: THREE.Quaternion;
  qEnd: THREE.Quaternion;
  fromSafeRadius: number;
  toSafeRadius: number;
}

const FLT_UP_Y = new THREE.Vector3(0, 1, 0);
const FLT_TMP_MAT = new THREE.Matrix4();
const FLT_TMP_FWD = new THREE.Vector3();
const FLT_TMP_UP = new THREE.Vector3();
const FLT_TMP_SAFE_UP = new THREE.Vector3();
const FLT_TMP_FALLBACK_UP = new THREE.Vector3();
const FLT_TMP_Q_SLERP = new THREE.Quaternion();
const FLT_TMP_Q_AIM = new THREE.Quaternion();
const FLT_TMP_AIM_FWD = new THREE.Vector3();
const FLT_TMP_SLERP_FWD = new THREE.Vector3();

function computeSafeUpForLook(
  eye: THREE.Vector3,
  target: THREE.Vector3,
  preferredUp: THREE.Vector3,
  out = new THREE.Vector3()
): THREE.Vector3 {
  FLT_TMP_FWD.subVectors(target, eye);
  if (FLT_TMP_FWD.lengthSq() < 1e-12) {
    return out.copy(preferredUp.lengthSq() > 1e-6 ? preferredUp : FLT_UP_Y).normalize();
  }
  FLT_TMP_FWD.normalize();
  out.copy(preferredUp.lengthSq() > 1e-6 ? preferredUp : FLT_UP_Y).normalize();
  const absDot = Math.abs(out.dot(FLT_TMP_FWD));
  if (absDot > 0.92) {
    FLT_TMP_FALLBACK_UP
      .set(Math.abs(FLT_TMP_FWD.y) < 0.9 ? 0 : 1, Math.abs(FLT_TMP_FWD.y) < 0.9 ? 1 : 0, 0)
      .addScaledVector(FLT_TMP_FWD, -0)
      .normalize();
    const t = smoothstep01((absDot - 0.92) / 0.07);
    // Project preferredUp onto plane perpendicular to FWD before blending so lerp never cancels at absDot ~ 1
    out.addScaledVector(FLT_TMP_FWD, -out.dot(FLT_TMP_FWD));
    if (out.lengthSq() > 1e-8) {
      out.normalize();
      if (out.dot(FLT_TMP_FALLBACK_UP) < 0) FLT_TMP_FALLBACK_UP.negate();
      out.lerp(FLT_TMP_FALLBACK_UP, t);
    } else {
      out.copy(FLT_TMP_FALLBACK_UP);
    }
  }
  out.addScaledVector(FLT_TMP_FWD, -out.dot(FLT_TMP_FWD));
  if (out.lengthSq() < 1e-8) {
    out.set(0, 1, 0);
  }
  return out.normalize();
}

export function computeLookAtQuaternion(
  eye: THREE.Vector3,
  target: THREE.Vector3,
  preferredUp: THREE.Vector3,
  out = new THREE.Quaternion()
): THREE.Quaternion {
  const safeUp = computeSafeUpForLook(eye, target, preferredUp, FLT_TMP_SAFE_UP);
  if (eye.distanceToSquared(target) < 1e-12) {
    return out.identity();
  }
  FLT_TMP_MAT.lookAt(eye, target, safeUp);
  return out.setFromRotationMatrix(FLT_TMP_MAT).normalize();
}

export interface BuildSmoothFlightOpts {
  fromPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  fromQuat: THREE.Quaternion;
  fromUp?: THREE.Vector3;
  toPos: THREE.Vector3;
  toTarget: THREE.Vector3;
  toUp?: THREE.Vector3;
  fromSafeRadius?: number;
  toSafeRadius?: number;
  overviewScale?: number;
}

/**
 * Builds a C²-eased Cubic Bézier + van Wijk/Nuij overview arc and shortest-path
 * Quaternion orientation trajectory so camera transitions never cut through bodies,
 * flip poles, or whip rotation abruptly at start/end.
 */
export function buildSmoothFlightCurve(opts: BuildSmoothFlightOpts): SmoothFlightCurve {
  const p0 = opts.fromPos.clone();
  const p3 = opts.toPos.clone();
  const fromTarget = opts.fromTarget.clone();
  const toTarget = opts.toTarget.clone();
  const fromUp = (opts.fromUp ?? FLT_UP_Y).clone().normalize();
  const toUp = (opts.toUp ?? FLT_UP_Y).clone().normalize();
  const fromSafeRadius = Math.max(0, opts.fromSafeRadius ?? 0);
  const toSafeRadius = Math.max(0, opts.toSafeRadius ?? 0);
  const overviewScale = opts.overviewScale ?? 1.0;

  const chord = p3.clone().sub(p0);
  const dist = chord.length();

  const p1 = p0.clone();
  const p2 = p3.clone();

  if (dist > 1e-6) {
    const chordDir = chord.clone().divideScalar(dist);

    // Compute radial outward departure direction around fromTarget so curve avoids clipping through it
    const outFrom = p0.clone().sub(fromTarget);
    const outFromLen = outFrom.length();
    if (outFromLen > 1e-6) outFrom.divideScalar(outFromLen);
    else outFrom.copy(chordDir);

    let depDir = chordDir.clone();
    if (fromSafeRadius > 0 && outFromLen < fromSafeRadius * 4.5) {
      const inwardDot = outFrom.dot(chordDir);
      if (inwardDot < 0.22) {
        // Detour tangentially around the body toward the destination hemisphere
        const side = chordDir.clone().addScaledVector(outFrom, -inwardDot);
        if (side.lengthSq() < 1e-6) {
          side.copy(toUp).addScaledVector(outFrom, -toUp.dot(outFrom));
        }
        if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
        side.normalize();
        const outBlend = THREE.MathUtils.clamp((0.25 - inwardDot) * 0.72, 0.25, 0.88);
        depDir = side.lerp(outFrom, outBlend).normalize();
      } else {
        depDir = chordDir.clone().lerp(outFrom, 0.28).normalize();
      }
    }

    // Arrival handle approaches from outer hemisphere toward P3
    const outTo = p3.clone().sub(toTarget);
    const outToLen = outTo.length();
    if (outToLen > 1e-6) outTo.divideScalar(outToLen);
    else outTo.copy(chordDir).negate();

    const arrDir = chordDir
      .clone()
      .negate()
      .lerp(outTo, toSafeRadius > 0 ? 0.42 : 0.24)
      .normalize();

    const h1 = Math.min(Math.max(dist * 0.34, fromSafeRadius * 1.45), dist * 0.72 + fromSafeRadius * 1.6);
    const h2 = Math.min(Math.max(dist * 0.34, toSafeRadius * 1.15), dist * 0.72 + toSafeRadius * 1.3);

    // Gentle van Wijk & Nuij perpendicular overview lift (biased upward / outward from origin)
    const liftAxis = toUp.clone().addScaledVector(chordDir, -toUp.dot(chordDir));
    if (liftAxis.lengthSq() < 1e-5) {
      liftAxis.set(1, 0, 0).addScaledVector(chordDir, -chordDir.x);
    }
    liftAxis.normalize();
    if (fromSafeRadius > 0 && liftAxis.dot(outFrom) < -0.15) {
      liftAxis.negate();
    }

    const rRef = Math.max(fromSafeRadius, toSafeRadius, 1e-4);
    const rawLift = (dist * 0.11 + Math.sqrt(dist * rRef) * 0.24) * overviewScale;
    const lift = Math.min(dist * 0.24, rawLift);

    p1.addScaledVector(depDir, h1).addScaledVector(liftAxis, lift * 0.82);
    p2.addScaledVector(arrDir, h2).addScaledVector(liftAxis, lift * 0.82);
  }

  const qStart = opts.fromQuat.clone().normalize();
  const qEnd = computeLookAtQuaternion(p3, toTarget, toUp, new THREE.Quaternion());
  if (qStart.dot(qEnd) < 0) {
    qEnd.set(-qEnd.x, -qEnd.y, -qEnd.z, -qEnd.w);
  }

  return {
    p0,
    p1,
    p2,
    p3,
    fromTarget,
    toTarget,
    fromUp,
    toUp,
    qStart,
    qEnd,
    fromSafeRadius,
    toSafeRadius,
  };
}

/**
 * Evaluates position, shortest-arc Quaternion orientation, and interpolated aim target
 * along a SmoothFlightCurve using C² quintic time easing (`smootherstep01`).
 */
export function evaluateSmoothFlightCurve(
  curve: SmoothFlightCurve,
  k: number,
  outPos: THREE.Vector3,
  outQuat: THREE.Quaternion,
  outTarget: THREE.Vector3
): void {
  const s = smootherstep01(clamp01(k));
  const u = 1 - s;
  const b0 = u * u * u;
  const b1 = 3 * u * u * s;
  const b2 = 3 * u * s * s;
  const b3 = s * s * s;

  outPos.set(
    curve.p0.x * b0 + curve.p1.x * b1 + curve.p2.x * b2 + curve.p3.x * b3,
    curve.p0.y * b0 + curve.p1.y * b1 + curve.p2.y * b2 + curve.p3.y * b3,
    curve.p0.z * b0 + curve.p1.z * b1 + curve.p2.z * b2 + curve.p3.z * b3
  );

  // Guard clearance sphere around departure target so curve never dips into planet interior
  if (curve.fromSafeRadius > 0 && s > 0.001 && s < 0.92) {
    const startDist = curve.p0.distanceTo(curve.fromTarget);
    const guardR = Math.min(curve.fromSafeRadius, startDist * 0.998);
    const curD = outPos.distanceTo(curve.fromTarget);
    if (curD < guardR && curD > 1e-7) {
      const fade = 1 - smoothstep01((s - 0.72) / 0.20);
      const pushedR = THREE.MathUtils.lerp(curD, guardR, fade);
      outPos
        .sub(curve.fromTarget)
        .multiplyScalar(pushedR / curD)
        .add(curve.fromTarget);
    }
  }

  outTarget.lerpVectors(curve.fromTarget, curve.toTarget, s);

  FLT_TMP_Q_SLERP.slerpQuaternions(curve.qStart, curve.qEnd, s).normalize();
  const aimBlend = Math.sin(Math.PI * s) * 0.45;
  const distSq = outPos.distanceToSquared(outTarget);
  if (aimBlend > 1e-4 && distSq > 1e-8) {
    const distToTarget = Math.sqrt(distSq);
    const flightDist = curve.p0.distanceTo(curve.p3);
    const endTargetDist = curve.p3.distanceTo(curve.toTarget);
    const minSafe = Math.max(1e-3, Math.min(flightDist * 0.12, Math.max(1e-3, endTargetDist) * 0.65));
    const proxGuard = smoothstep01((distToTarget - minSafe) / Math.max(1e-4, minSafe * 1.5));
    FLT_TMP_AIM_FWD.subVectors(outTarget, outPos).divideScalar(distToTarget);
    FLT_TMP_SLERP_FWD.set(0, 0, -1).applyQuaternion(FLT_TMP_Q_SLERP).normalize();
    const alignGuard = smoothstep01((FLT_TMP_AIM_FWD.dot(FLT_TMP_SLERP_FWD) - 0.15) / 0.55);
    const safeAimBlend = aimBlend * proxGuard * alignGuard;
    if (safeAimBlend > 1e-4) {
      const curUp = slerpUnitVectors(curve.fromUp, curve.toUp, s, FLT_TMP_UP);
      computeLookAtQuaternion(outPos, outTarget, curUp, FLT_TMP_Q_AIM);
      if (FLT_TMP_Q_SLERP.dot(FLT_TMP_Q_AIM) < 0) {
        FLT_TMP_Q_AIM.set(-FLT_TMP_Q_AIM.x, -FLT_TMP_Q_AIM.y, -FLT_TMP_Q_AIM.z, -FLT_TMP_Q_AIM.w);
      }
      outQuat.slerpQuaternions(FLT_TMP_Q_SLERP, FLT_TMP_Q_AIM, safeAimBlend).normalize();
    } else {
      outQuat.copy(FLT_TMP_Q_SLERP);
    }
  } else {
    outQuat.copy(FLT_TMP_Q_SLERP);
  }
}

export function computeSmoothFlightDuration(
  dist: number,
  angTurnRad: number,
  isInterstellar: boolean,
  scaleRef: number
): number {
  const angContrib = THREE.MathUtils.clamp(angTurnRad / Math.PI, 0, 1) * 0.85;
  if (isInterstellar) {
    return THREE.MathUtils.clamp(1.35 + Math.log10(Math.max(10, dist)) * 0.16 + angContrib * 0.45, 1.4, 3.4);
  }
  const ref = Math.max(10, scaleRef);
  return THREE.MathUtils.clamp(1.35 + (dist / ref) * 1.15 + angContrib * 0.75, 1.35, 3.6);
}

const FLT_GELTING_P0_ENU = new THREE.Vector3(...GELTING_LAND_COAST_POINTS[0]).applyAxisAngle(
  FLT_UP_Y,
  DIKE_HEADING_OFFSET_RAD
);
const FLT_GELTING_P0_EAST_KM = FLT_GELTING_P0_ENU.x / 1000;
const FLT_GELTING_P0_NORTH_KM = -FLT_GELTING_P0_ENU.z / 1000;
const FLT_GELTING_P0_UP_KM = FLT_GELTING_P0_ENU.y / 1000;
const FLT_GELTING_P0_HORIZ_KM = Math.hypot(FLT_GELTING_P0_EAST_KM, FLT_GELTING_P0_NORTH_KM) || 1;
const FLT_GELTING_EAST_UNIT = FLT_GELTING_P0_EAST_KM / FLT_GELTING_P0_HORIZ_KM;
const FLT_GELTING_NORTH_UNIT = FLT_GELTING_P0_NORTH_KM / FLT_GELTING_P0_HORIZ_KM;

const FLT_GELTING_T0_ENU = new THREE.Vector3(...GELTING_LAND_LOOK_POINTS[0]).applyAxisAngle(
  FLT_UP_Y,
  DIKE_HEADING_OFFSET_RAD
);
const FLT_GELTING_T0_EAST_KM = FLT_GELTING_T0_ENU.x / 1000;
const FLT_GELTING_T0_NORTH_KM = -FLT_GELTING_T0_ENU.z / 1000;
const FLT_GELTING_T0_UP_KM = FLT_GELTING_T0_ENU.y / 1000;

/**
 * Evaluates the Phase 2 orbital-descent camera pose toward Falshöft Lighthouse so that at
 * p2 = 1.0 the position, look direction, up vector, and virtual dike-crest elevation match
 * Phase 3's 1:1 coastal spline entry at v = 0.0 identically.
 */
export function computeGeltingPhase2CameraPose(
  params: {
    p2: number;
    bodyR: number;
    planetRadiusKm?: number;
    northApproachAltKm?: number;
    approachStartHorizKm?: number;
    enu: LocalEnuFrame;
    phase1EndUp?: THREE.Vector3;
  },
  outPos: THREE.Vector3,
  outLookDir: THREE.Vector3,
  outUp: THREE.Vector3,
  scratchSphPos = new THREE.Vector3(),
  scratchFlatPos = new THREE.Vector3(),
  scratchTarget = new THREE.Vector3()
): { curAltKm: number; crestAltKm: number; eastKm: number; northKm: number; landscapeMix: number } {
  const {
    p2,
    bodyR,
    planetRadiusKm = 6371,
    northApproachAltKm = 520,
    approachStartHorizKm = 95,
    enu,
    phase1EndUp = enu.up,
  } = params;
  const dikeCrestOffsetKm = APPROACH_DIKE_CREST_OFFSET_M / 1000;
  const curAltKm = lerpLogRadius(
    northApproachAltKm,
    Math.max(0.185, FLT_GELTING_P0_UP_KM) + dikeCrestOffsetKm,
    p2
  );
  const crestAltKm = Math.max(0, curAltKm - dikeCrestOffsetKm);
  const curHorizKm = lerpLogRadius(approachStartHorizKm, FLT_GELTING_P0_HORIZ_KM, p2);
  const eastKm = curHorizKm * FLT_GELTING_EAST_UNIT;
  const northKm = curHorizKm * FLT_GELTING_NORTH_UNIT;
  const altUnits = (curAltKm / planetRadiusKm) * bodyR;

  scratchSphPos
    .copy(enu.up)
    .addScaledVector(enu.north, northKm / planetRadiusKm)
    .addScaledVector(enu.east, eastKm / planetRadiusKm)
    .normalize()
    .multiplyScalar(bodyR + altUnits);
  scratchFlatPos
    .copy(enu.up)
    .multiplyScalar(bodyR + altUnits)
    .addScaledVector(enu.east, (eastKm / planetRadiusKm) * bodyR)
    .addScaledVector(enu.north, (northKm / planetRadiusKm) * bodyR);
  const flatBlend = smoothstep01((p2 - 0.72) / 0.28);
  outPos.copy(scratchSphPos).lerp(scratchFlatPos, flatBlend);

  const aimT = smoothstep01(p2);
  const lookEastKm = FLT_GELTING_T0_EAST_KM * aimT;
  const lookNorthKm = FLT_GELTING_T0_NORTH_KM * aimT;
  const lookAltKm = (FLT_GELTING_T0_UP_KM + dikeCrestOffsetKm) * aimT;
  scratchTarget
    .copy(enu.up)
    .multiplyScalar(bodyR + (lookAltKm / planetRadiusKm) * bodyR)
    .addScaledVector(enu.east, (lookEastKm / planetRadiusKm) * bodyR)
    .addScaledVector(enu.north, (lookNorthKm / planetRadiusKm) * bodyR);
  outLookDir.copy(scratchTarget).sub(outPos).normalize();
  outUp.copy(slerpUnitVectors(phase1EndUp, enu.up, p2));

  const landscapeMix = 1 - THREE.MathUtils.smoothstep(Math.log(crestAltKm), Math.log(0.205), Math.log(1.35));
  return { curAltKm, crestAltKm, eastKm, northKm, landscapeMix };
}

export function geltingApproachEyeMeters(
  orbitalEye: THREE.Vector3, up: THREE.Vector3, bodyRadius: number, out: THREE.Vector3
): THREE.Vector3 {
  return out.copy(orbitalEye)
    .addScaledVector(up, -bodyRadius)
    .multiplyScalar(6_371_000 / bodyRadius)
    .addScaledVector(up, -APPROACH_DIKE_CREST_OFFSET_M);
}

/**
 * Re-anchors an active SmoothFlightCurve when SolarSystem floating origin shifts by (dx, dy, dz).
 * Departure points always shift into the new frame; arrival points only shift when not anchored to (0,0,0).
 */
export function applyOriginShiftToFlightCurve(
  curve: SmoothFlightCurve,
  dx: number,
  dy: number,
  dz: number,
  originAnchoredTarget: boolean
): void {
  for (const v of [curve.p0, curve.p1, curve.fromTarget]) {
    v.x -= dx;
    v.y -= dy;
    v.z -= dz;
  }
  if (!originAnchoredTarget) {
    for (const v of [curve.p2, curve.p3, curve.toTarget]) {
      v.x -= dx;
      v.y -= dy;
      v.z -= dz;
    }
  }
}

/**
 * Returns true once the camera has arrived on a Solar System body, moon, L2, or spacecraft
 * so floating-origin tracking locks into co-moving formation flight ("Mitfliegen") rather than
 * subtracting the target's velocity back out into inertial space.
 */
export function shouldCoMoveWithSolarOrigin(opts: {
  focusedId: string | null;
  lastOriginFocusId: string | null;
  hasActiveFlight: boolean;
  hasActiveTransition: boolean;
  hasSolarCruise: boolean;
  earthOrbitActive: boolean;
  groundModeActive: boolean;
}): boolean {
  return (
    opts.focusedId !== null &&
    opts.focusedId === opts.lastOriginFocusId &&
    !opts.hasActiveFlight &&
    !opts.hasActiveTransition &&
    !opts.hasSolarCruise &&
    !opts.earthOrbitActive &&
    !opts.groundModeActive
  );
}

/**
 * Computes day/twilight/night radial-gradient CSS colors for the launch/landing
 * `#handoffVeil` overlay from the local Sun elevation angle so night departures
 * never flash sky-blue.
 */
export function computeHandoffVeilColors(sunAltDeg: number): {
  dayMix: number;
  background: string;
} {
  const dayMix = smoothstep01((sunAltDeg + 8) / 16);
  const lerpInt = (a: number, b: number) => Math.round(a + (b - a) * dayMix);
  const r1 = lerpInt(5, 196);
  const g1 = lerpInt(10, 224);
  const b1 = lerpInt(22, 250);
  const r2 = lerpInt(2, 160);
  const g2 = lerpInt(5, 200);
  const b2 = lerpInt(13, 238);
  return {
    dayMix,
    background: `radial-gradient(circle, rgba(${r1}, ${g1}, ${b1}, 0.92) 0%, rgba(${r2}, ${g2}, ${b2}, 0.96) 100%)`,
  };
}

export const GELTING_DRONE_TOUCHDOWN_M = 2.2;
export const GELTING_DRONE_START_ALT_M = 12.0;
export const GELTING_DRONE_PREWARM_M = 110;
export const GELTING_DRONE_HANDOFF_M = 460;
export const GELTING_DRONE_MAX_ALT_M = 18_000_000;

export interface GeltingDronePhase {
  inGroundScene: boolean;
  groundMix: number;
  needSolarUpdate: boolean;
  handoffVeilOpacity: number;
  centerPull: number;
  nadirBlend: number;
  altKm: number;
  mapClarity: number;
}

/**
 * Computes handoff, nadir blend, clarity, and veil attenuation for Gelting Drone-Zoom
 * across altitudes from 2.2 m (touchdown into Walking mode) up to 18,000 km in orbit.
 */
export function computeGeltingDronePhase(altMeters: number): GeltingDronePhase {
  const safeAlt = Math.max(1.67, altMeters);
  const inGroundScene = safeAlt < GELTING_DRONE_HANDOFF_M;
  const groundMix = inGroundScene ? 1 : 0;
  const needSolarUpdate = safeAlt >= GELTING_DRONE_PREWARM_M;

  let handoffVeilOpacity = 0;
  if (safeAlt > 385 && safeAlt < 545) {
    const u =
      safeAlt <= GELTING_DRONE_HANDOFF_M
        ? smoothstep01((safeAlt - 385) / (GELTING_DRONE_HANDOFF_M - 385))
        : 1 - smoothstep01((safeAlt - GELTING_DRONE_HANDOFF_M) / (545 - GELTING_DRONE_HANDOFF_M));
    handoffVeilOpacity = 0.34 * u;
  }

  const centerPull = smoothstep01((safeAlt - 160) / (GELTING_DRONE_HANDOFF_M - 160));
  const nadirBlend = smoothstep01((safeAlt - 240) / (540 - 240));
  const altKm = Math.max(0.001, safeAlt / 1000);
  const mapClarity = altKm <= 2_400 ? 0.85 * (1 - smoothstep01((altKm - 420) / (950 - 420))) : 0;

  return {
    inGroundScene,
    groundMix,
    needSolarUpdate,
    handoffVeilOpacity,
    centerPull,
    nadirBlend,
    altKm,
    mapClarity,
  };
}

/**
 * Computes the next Drone-Zoom target altitude (in metres) from a single wheel event.
 * - Normalizes pixel / line / page wheel deltas (so macOS trackpad micro-events don't rocket upward).
 * - Uses altitude-progressive logarithmic sensitivity:
 *     - Low hover (1.67 m .. 40 m):   ~0.065 ln-units / 100 px (~6.7% per standard wheel click)
 *     - Mid-low (40 m .. 460 m):      ramps smoothly 0.065 -> 0.13
 *     - Regional (460 m .. 20 km):    ramps smoothly 0.13 -> 0.20
 *     - Orbital (20 km .. 18,000 km): ramps smoothly 0.20 -> 0.27
 */
export function computeDroneWheelNextAltM(
  currentTargetM: number,
  deltaY: number,
  deltaMode = 0
): number {
  const safeCur = Math.max(1.67, Math.min(GELTING_DRONE_MAX_ALT_M, currentTargetM));
  if (!Number.isFinite(deltaY) || deltaY === 0) return safeCur;

  const rawPx = deltaMode === 1 ? deltaY * 32 : deltaMode === 2 ? deltaY * 400 : deltaY;
  const clampedUnits = Math.max(-1.2, Math.min(1.2, rawPx / 100));

  const logAlt = Math.log(safeCur);
  const tLowMid = smoothstep01((logAlt - Math.log(40)) / (Math.log(460) - Math.log(40)));
  const tMidHigh = smoothstep01((logAlt - Math.log(460)) / (Math.log(20_000) - Math.log(460)));
  const tHighOrb = smoothstep01((logAlt - Math.log(20_000)) / (Math.log(2_000_000) - Math.log(20_000)));
  const logStepPer100Px = 0.065 + tLowMid * 0.065 + tMidHigh * 0.07 + tHighOrb * 0.07;

  return Math.max(1.67, Math.min(GELTING_DRONE_MAX_ALT_M, safeCur * Math.exp(clampedUnits * logStepPer100Px)));
}

export const DRONE_MAX_FLY_RADIUS_M = 900;

/**
 * Computes altitude-scaled horizontal drone cruise speed (m/s).
 * Calm near the ground (~8.9 m/s at 12 m), faster when hovering high (~42 m/s at 150 m),
 * with a 2.2x Shift boost and safe cap.
 */
export function computeDroneFlySpeedMps(altMeters: number, sprint: boolean): number {
  const base = Math.min(140, Math.max(6.0, 6.0 + Math.max(0, altMeters) * 0.24));
  return base * (sprint ? 2.2 : 1.0);
}

/** Clamps horizontal drone coordinates radially to maxRadiusM while preserving direction. */
export function clampDroneHorizontalM(
  xM: number,
  zM: number,
  maxRadiusM = DRONE_MAX_FLY_RADIUS_M
): { x: number; z: number } {
  const r = Math.hypot(xM, zM);
  if (r <= maxRadiusM || r < 1e-9) return { x: xM, z: zM };
  const k = maxRadiusM / r;
  return { x: xM * k, z: zM * k };
}

export interface EarthOverviewHoverResult {
  progress: number;
  hoverMix: number;
}

/**
 * Maps Phase 2 normalized time `u ∈ [0, 1]` onto logarithmic descent progress with a calm
 * aerial overview pause centered on `hoverP` (~4.5 km, crisp z=15 Bing Aerial before pixelation).
 */
export function computeEarthDescentWithOverviewPause(
  u: number,
  hoverP: number,
  arriveEndBias = 0
): EarthOverviewHoverResult {
  const t = clamp01(u);
  if (t <= 0) return { progress: 0, hoverMix: 0 };
  if (t >= 1) return { progress: 1, hoverMix: 0 };
  const hoverHalfSpan = 0.012;
  const hoverStart = Math.max(0.05, hoverP - hoverHalfSpan);
  const hoverEnd = Math.min(0.95, hoverP + hoverHalfSpan);

  if (t <= 0.44) {
    return {
      progress: hoverStart * smootherstep01(t / 0.44),
      hoverMix: 0,
    };
  }
  if (t <= 0.68) {
    const h = (t - 0.44) / 0.24;
    return {
      progress: hoverStart + (hoverEnd - hoverStart) * smoothstep01(h),
      hoverMix: Math.sin(Math.PI * h),
    };
  }
  const w = (t - 0.68) / 0.32;
  const ease =
    arriveEndBias > 0
      ? smoothstep01(w) - arriveEndBias * w * w * (1 - w)
      : smootherstep01(w);
  return {
    progress: hoverEnd + (1 - hoverEnd) * clamp01(ease),
    hoverMix: 0,
  };
}

/**
 * Computes orbital-arc altitude (km) for Phase 1 Earth site approaches so cross-globe flights
 * arch smoothly high around Earth without skimming or clipping the planet, while nearby
 * approaches stay direct and endpoints match `fromAltKm` / `endAltKm` exactly.
 */
export function computeEarthOrbitalArcAltKm(
  fromAltKm: number,
  endAltKm: number,
  angularSepRad: number,
  p: number
): number {
  const k = clamp01(p);
  const safeFrom = Math.max(2, fromAltKm);
  const safeEnd = Math.max(2, endAltKm);
  const base = lerpLogRadius(safeFrom, safeEnd, k);
  const sep = Math.max(0, Math.min(Math.PI, angularSepRad));
  const arcGate = smoothstep01((sep - 0.12) / 0.55);
  if (arcGate <= 1e-4) return base;
  const peakAltKm = Math.max(safeFrom, safeEnd, 640 + (sep / Math.PI) * 2600);
  const lift = Math.max(0, peakAltKm - lerpLogRadius(safeFrom, safeEnd, 0.5));
  const arch = Math.sin(Math.PI * k);
  return base + lift * arch * arch * arcGate;
}

const FLT_ARC_ORIGIN = new THREE.Vector3(0, 0, 0);
const FLT_ARC_UP_LOCAL = new THREE.Vector3(0, 1, 0);
const FLT_ARC_FROM_UP = new THREE.Vector3();
const FLT_ARC_END_UP = new THREE.Vector3();
const FLT_ARC_MID_UP = new THREE.Vector3();
const FLT_ARC_GAZE = new THREE.Vector3();
const FLT_ARC_Q_MID = new THREE.Quaternion();
const FLT_ARC_Q_END = new THREE.Quaternion();
const FLT_ARC_Q_A = new THREE.Quaternion();
const FLT_ARC_Q_B = new THREE.Quaternion();

/**
 * Evaluates a continuous De Casteljau quadratic SLERP on SO(3) across an orbital arc around Earth.
 * Guarantees exact `fromQuat` at `p1 = 0`, exact `endQuat` at `p1 = 1`, shortest-arc hemisphere
 * continuity, and zero roll/gimbal flips even across 180° antipodal arcs.
 */
export function computeOrbitalArcOrientation(
  fromQuat: THREE.Quaternion,
  endQuat: THREE.Quaternion,
  curPos: THREE.Vector3,
  arcMidPos: THREE.Vector3,
  p1: number,
  outQuat = new THREE.Quaternion()
): THREE.Quaternion {
  const k = clamp01(p1);
  if (k <= 0) return outQuat.copy(fromQuat).normalize();
  if (k >= 1) return outQuat.copy(endQuat).normalize();

  FLT_ARC_FROM_UP.copy(FLT_ARC_UP_LOCAL).applyQuaternion(fromQuat).normalize();
  FLT_ARC_END_UP.copy(FLT_ARC_UP_LOCAL).applyQuaternion(endQuat).normalize();
  FLT_ARC_MID_UP.copy(FLT_ARC_FROM_UP).add(FLT_ARC_END_UP);
  if (FLT_ARC_MID_UP.lengthSq() < 1e-6) {
    FLT_ARC_MID_UP.copy(FLT_ARC_FROM_UP);
  } else {
    FLT_ARC_MID_UP.normalize();
  }

  // Earth-gazing midpoint orientation aligned smoothly with interpolated up vector
  FLT_ARC_GAZE.copy(FLT_ARC_ORIGIN).sub(arcMidPos);
  if (FLT_ARC_GAZE.lengthSq() < 1e-6) {
    FLT_ARC_GAZE.copy(FLT_ARC_ORIGIN).sub(curPos);
  }
  FLT_ARC_GAZE.normalize();
  // Remove component parallel to gaze so up stays orthogonal
  const proj = FLT_ARC_MID_UP.dot(FLT_ARC_GAZE);
  FLT_ARC_MID_UP.addScaledVector(FLT_ARC_GAZE, -proj);
  if (FLT_ARC_MID_UP.lengthSq() < 1e-5) {
    const fallback = Math.abs(FLT_ARC_GAZE.y) < 0.9 ? FLT_ARC_UP_LOCAL : new THREE.Vector3(1, 0, 0);
    FLT_ARC_MID_UP.copy(fallback).addScaledVector(FLT_ARC_GAZE, -fallback.dot(FLT_ARC_GAZE));
  }
  FLT_ARC_MID_UP.normalize();

  const midTarget = FLT_ARC_GAZE.clone().add(arcMidPos);
  computeLookAtQuaternion(arcMidPos, midTarget, FLT_ARC_MID_UP, FLT_ARC_Q_MID).normalize();
  FLT_ARC_Q_END.copy(endQuat).normalize();
  if (fromQuat.dot(FLT_ARC_Q_MID) < 0) {
    FLT_ARC_Q_MID.set(-FLT_ARC_Q_MID.x, -FLT_ARC_Q_MID.y, -FLT_ARC_Q_MID.z, -FLT_ARC_Q_MID.w);
  }
  if (FLT_ARC_Q_MID.dot(FLT_ARC_Q_END) < 0) {
    FLT_ARC_Q_END.set(-FLT_ARC_Q_END.x, -FLT_ARC_Q_END.y, -FLT_ARC_Q_END.z, -FLT_ARC_Q_END.w);
  }

  FLT_ARC_Q_A.slerpQuaternions(fromQuat, FLT_ARC_Q_MID, k).normalize();
  FLT_ARC_Q_B.slerpQuaternions(FLT_ARC_Q_MID, FLT_ARC_Q_END, k).normalize();
  return outQuat.slerpQuaternions(FLT_ARC_Q_A, FLT_ARC_Q_B, k).normalize();
}

export interface LandmarkPhase2Params {
  p2: number;
  bodyR: number;
  planetRadiusKm?: number;
  highAltKm?: number;
  startHorizKm?: number;
  endAltM?: number;
  endHorizM?: number;
  targetEastM: number;
  groundY0M: number;
  approachFromEastUnit: number;
  approachFromNorthUnit: number;
  enu: LocalEnuFrame;
}

/**
 * Evaluates the angled overland orbital-descent camera pose for Earth landmarks (DUSTUPS Texas,
 * Jebel Irhoud Morocco) so Phase 2 transitions seamlessly into a live satellite-to-3D crossfade
 * and Phase 3's final glide-in with zero discontinuity.
 */
export function computeLandmarkPhase2CameraPose(
  params: LandmarkPhase2Params,
  outPos: THREE.Vector3,
  outLookDir: THREE.Vector3,
  outUp: THREE.Vector3,
  scratchSphPos = new THREE.Vector3(),
  scratchFlatPos = new THREE.Vector3(),
  scratchTarget = new THREE.Vector3()
): { curAltKm: number; aglKm: number; eastKm: number; northKm: number; landscapeMix: number } {
  const {
    p2,
    bodyR,
    planetRadiusKm = 6371,
    highAltKm = 580,
    startHorizKm = 68,
    endAltM = 175,
    endHorizM = 460,
    targetEastM,
    groundY0M,
    approachFromEastUnit,
    approachFromNorthUnit,
    enu,
  } = params;

  const endAltKm = (groundY0M + endAltM) / 1000;
  const curAltKm = lerpLogRadius(highAltKm, endAltKm, p2);
  const aglKm = Math.max(0.05, curAltKm - groundY0M / 1000);
  const curHorizKm = lerpLogRadius(startHorizKm, endHorizM / 1000, p2);
  const eastKm = targetEastM / 1000 + curHorizKm * approachFromEastUnit;
  const northKm = curHorizKm * approachFromNorthUnit;
  const altUnits = (curAltKm / planetRadiusKm) * bodyR;

  scratchSphPos
    .copy(enu.up)
    .addScaledVector(enu.north, northKm / planetRadiusKm)
    .addScaledVector(enu.east, eastKm / planetRadiusKm)
    .normalize()
    .multiplyScalar(bodyR + altUnits);
  scratchFlatPos
    .copy(enu.up)
    .multiplyScalar(bodyR + altUnits)
    .addScaledVector(enu.east, (eastKm / planetRadiusKm) * bodyR)
    .addScaledVector(enu.north, (northKm / planetRadiusKm) * bodyR);
  const flatBlend = smoothstep01((p2 - 0.72) / 0.28);
  outPos.copy(scratchSphPos).lerp(scratchFlatPos, flatBlend);

  const forwardEast = -approachFromEastUnit;
  const forwardNorth = -approachFromNorthUnit;
  const aimT = smoothstep01((p2 - 0.55) / 0.45);
  const lookEastKm = targetEastM / 1000 + forwardEast * 0.32 * aimT;
  const lookNorthKm = forwardNorth * 0.32 * aimT;
  const lookAltKm = (groundY0M / 1000) * (1 - aimT * 0.08);
  scratchTarget
    .copy(enu.up)
    .multiplyScalar(bodyR + (lookAltKm / planetRadiusKm) * bodyR)
    .addScaledVector(enu.east, (lookEastKm / planetRadiusKm) * bodyR)
    .addScaledVector(enu.north, (lookNorthKm / planetRadiusKm) * bodyR);
  outLookDir.copy(scratchTarget).sub(outPos).normalize();

  const phase1EndUp = new THREE.Vector3()
    .addScaledVector(enu.east, forwardEast)
    .addScaledVector(enu.north, forwardNorth)
    .normalize()
    .lerp(enu.up, 0.45)
    .normalize();
  outUp.copy(slerpUnitVectors(phase1EndUp, enu.up, p2));

  const landscapeMix = 1 - THREE.MathUtils.smoothstep(Math.log(aglKm), Math.log(0.21), Math.log(1.45));
  return { curAltKm, aglKm, eastKm, northKm, landscapeMix };
}

/**
 * Converts an orbital camera position relative to Earth's center into exact 1:1 ENU metres
 * for pixel-locked `coastalCamera` rendering of Earth landmark scenes during live dissolve.
 */
export function landmarkApproachEyeMeters(
  orbitalEye: THREE.Vector3,
  up: THREE.Vector3,
  bodyRadius: number,
  out: THREE.Vector3
): THREE.Vector3 {
  return out
    .copy(orbitalEye)
    .addScaledVector(up, -bodyRadius)
    .multiplyScalar(6_371_000 / bodyRadius);
}

/** One continuous metre-space climb; only the representation changes during the dissolve. */
export function earthLiftPose(
  progress: number, start: THREE.Vector3, liftM: number, targetKm: number,
  fromLocal: THREE.Quaternion, eye: THREE.Vector3, rotation: THREE.Quaternion
) {
  const t = smoothstep01(progress);
  const lift = lerpLogRadius(liftM, targetKm * 1000, t);
  const pull = smoothstep01((lift - liftM) / 175);
  eye.copy(start).multiplyScalar(1 - pull);
  eye.y += lift;
  rotation.slerpQuaternions(fromLocal, NORTH_UP_NADIR, smootherstep01(progress / .68));
  if (liftM >= GELTING_DRONE_HANDOFF_M) return 0;
  return 1 - THREE.MathUtils.smoothstep(Math.log(lift), Math.log(Math.max(225, liftM)), Math.log(1550));
}

const NORTH_UP_NADIR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
