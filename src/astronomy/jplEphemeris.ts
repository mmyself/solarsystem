/**
 * Genuine NASA JPL HORIZONS (epoch 2027-01-01 00:00:00 TDB, JD 2461406.5) and
 * CelesTrak NORAD GP (2027-01-01) ephemeris tables & analytical propagators.
 *
 * Coordinate convention:
 *   All JPL elements & vectors are in the ICRF Ecliptic J2000 frame and converted
 *   into Scene coordinates via `eclipticToScene(xEcl, yEcl, zEcl) = (xEcl, zEcl, -yEcl)`,
 *   matching `eqjToScene` in `src/astronomy/ephemeris.ts`.
 */
import type { Vec3D } from '../core/coordinates.ts';
import { DAY_MS, DEG, TAU } from '../core/coordinates.ts';
import type { IssOrbitalElements } from './issOrbit.ts';

/** Reference epoch: A.D. 2027-Jan-01 00:00:00.0000 TDB (JD 2461406.5) */
export const JPL_EPOCH_MS = Date.UTC(2027, 0, 1, 0, 0, 0);

/** Heliocentric gravitational parameter k² in AU³ / day² */
export const GM_SUN_AU3_PER_DAY2 = 2.959122082855911e-4;

export function eclipticToScene(xEcl: number, yEcl: number, zEcl: number): Vec3D {
  return { x: xEcl, y: zEcl, z: -yEcl };
}

export interface EclipticKeplerElements {
  /** Semi-major axis in AU (negative for hyperbolic orbits, e > 1) */
  a: number;
  /** Orbital eccentricity */
  e: number;
  /** Inclination to ICRF J2000 ecliptic in degrees */
  incDeg: number;
  /** Longitude of ascending node Ω in degrees */
  omDeg: number;
  /** Argument of periapsis ω in degrees */
  wDeg: number;
  /** Mean anomaly M₀ at epochMs in degrees */
  maDeg: number;
  /** Mean motion n in degrees / day */
  nDegPerDay: number;
  /** Reference epoch in Unix milliseconds */
  epochMs: number;
}

export interface StateVectorEphemeris {
  /** Position [X, Y, Z] in ICRF J2000 ecliptic AU at epochMs */
  posEclAU: readonly [number, number, number];
  /** Velocity [VX, VY, VZ] in ICRF J2000 ecliptic AU/day at epochMs */
  velEclAUPerDay: readonly [number, number, number];
  /** Reference epoch in Unix milliseconds */
  epochMs: number;
}

/**
 * Propagates elliptic (e < 1) or hyperbolic (e > 1, a < 0) ICRF J2000 ecliptic
 * osculating Keplerian elements into Scene coordinates (AU, AU/day).
 */
export function propagateEclipticKeplerAU(
  el: EclipticKeplerElements,
  date: Date
): { posAU: Vec3D; velAUPerDay: Vec3D } {
  const dtDays = (date.getTime() - el.epochMs) / DAY_MS;
  const inc = el.incDeg * DEG;
  const om = el.omDeg * DEG;
  const w = el.wDeg * DEG;
  const cosO = Math.cos(om);
  const sinO = Math.sin(om);
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);
  const nRad = el.nDegPerDay * DEG;

  let xOrb: number;
  let yOrb: number;
  let vxOrb: number;
  let vyOrb: number;

  if (el.e < 1) {
    let M = ((el.maDeg + el.nDegPerDay * dtDays) * DEG) % TAU;
    if (M < 0) M += TAU;
    let E = M + el.e * Math.sin(M);
    for (let k = 0; k < 8; k++) {
      E -= (E - el.e * Math.sin(E) - M) / Math.max(1e-9, 1 - el.e * Math.cos(E));
    }
    const sqrt1me2 = Math.sqrt(1 - el.e * el.e);
    const cosE = Math.cos(E);
    const sinE = Math.sin(E);
    xOrb = el.a * (cosE - el.e);
    yOrb = el.a * sqrt1me2 * sinE;
    const denom = Math.max(1e-9, 1 - el.e * cosE);
    vxOrb = -(el.a * nRad * sinE) / denom;
    vyOrb = (el.a * nRad * sqrt1me2 * cosE) / denom;
  } else {
    const M = (el.maDeg + el.nDegPerDay * dtDays) * DEG;
    let H = Math.asinh(M / el.e);
    for (let k = 0; k < 10; k++) {
      H -= (el.e * Math.sinh(H) - H - M) / Math.max(1e-9, el.e * Math.cosh(H) - 1);
    }
    const absA = Math.abs(el.a);
    const sqrte2m1 = Math.sqrt(el.e * el.e - 1);
    const coshH = Math.cosh(H);
    const sinhH = Math.sinh(H);
    xOrb = absA * (el.e - coshH);
    yOrb = absA * sqrte2m1 * sinhH;
    const denom = Math.max(1e-9, el.e * coshH - 1);
    vxOrb = -(absA * nRad * sinhH) / denom;
    vyOrb = (absA * nRad * sqrte2m1 * coshH) / denom;
  }

  const px = cosO * cosW - sinO * sinW * cosI;
  const qx = -cosO * sinW - sinO * cosW * cosI;
  const py = sinO * cosW + cosO * sinW * cosI;
  const qy = -sinO * sinW + cosO * cosW * cosI;
  const pz = sinW * sinI;
  const qz = cosW * sinI;

  const xEcl = px * xOrb + qx * yOrb;
  const yEcl = py * xOrb + qy * yOrb;
  const zEcl = pz * xOrb + qz * yOrb;

  const vxEcl = px * vxOrb + qx * vyOrb;
  const vyEcl = py * vxOrb + qy * vyOrb;
  const vzEcl = pz * vxOrb + qz * vyOrb;

  return {
    posAU: eclipticToScene(xEcl, yEcl, zEcl),
    velAUPerDay: eclipticToScene(vxEcl, vyEcl, vzEcl),
  };
}

/**
 * Propagates a distant hyperbolic cruise spacecraft (Voyager 1/2, New Horizons)
 * from its NASA JPL HORIZONS state vector using solar gravity acceleration.
 */
export function propagateHyperbolicCruiseAU(
  sv: StateVectorEphemeris,
  date: Date
): { posAU: Vec3D; velAUPerDay: Vec3D } {
  const dt = (date.getTime() - sv.epochMs) / DAY_MS;
  const [x0, y0, z0] = sv.posEclAU;
  const [vx0, vy0, vz0] = sv.velEclAUPerDay;
  const r0 = Math.max(1e-6, Math.hypot(x0, y0, z0));
  const invR3 = -GM_SUN_AU3_PER_DAY2 / (r0 * r0 * r0);
  const ax = x0 * invR3;
  const ay = y0 * invR3;
  const az = z0 * invR3;

  const x = x0 + vx0 * dt + 0.5 * ax * dt * dt;
  const y = y0 + vy0 * dt + 0.5 * ay * dt * dt;
  const z = z0 + vz0 * dt + 0.5 * az * dt * dt;

  const vx = vx0 + ax * dt;
  const vy = vy0 + ay * dt;
  const vz = vz0 + az * dt;

  return {
    posAU: eclipticToScene(x, y, z),
    velAUPerDay: eclipticToScene(vx, vy, vz),
  };
}

/** Planetocentric ICRF J2000 ecliptic osculating elements at 2027-01-01 00:00 TDB (NASA JPL HORIZONS). */
export const JPL_MOON_ELEMENTS: Readonly<Record<string, EclipticKeplerElements>> = {
  phobos: {
    a: 6.26943898e-5,
    e: 0.015365092,
    incDeg: 25.769727,
    omDeg: 84.050373,
    wDeg: 316.580916,
    maDeg: 40.193754,
    nDegPerDay: 1128.84431,
    epochMs: JPL_EPOCH_MS,
  },
  deimos: {
    a: 1.56808297e-4,
    e: 0.000381947,
    incDeg: 24.093814,
    omDeg: 81.681636,
    wDeg: 34.141005,
    maDeg: 348.684371,
    nDegPerDay: 285.16191,
    epochMs: JPL_EPOCH_MS,
  },
  mimas: {
    a: 1.24334912e-3,
    e: 0.016869628,
    incDeg: 29.62378,
    omDeg: 169.343951,
    wDeg: 256.043506,
    maDeg: 180.855338,
    nDegPerDay: 381.99449,
    epochMs: JPL_EPOCH_MS,
  },
  enceladus: {
    a: 1.59368558e-3,
    e: 0.005403021,
    incDeg: 28.045514,
    omDeg: 169.540284,
    wDeg: 207.287405,
    maDeg: 305.234545,
    nDegPerDay: 262.73194,
    epochMs: JPL_EPOCH_MS,
  },
  titan: {
    a: 8.16818912e-3,
    e: 0.028769908,
    incDeg: 27.704336,
    omDeg: 169.081342,
    wDeg: 178.438018,
    maDeg: 312.404461,
    nDegPerDay: 22.57701,
    epochMs: JPL_EPOCH_MS,
  },
  iapetus: {
    a: 2.38288349e-2,
    e: 0.029512878,
    incDeg: 16.971179,
    omDeg: 138.85725,
    wDeg: 230.964167,
    maDeg: 318.540244,
    nDegPerDay: 4.53849,
    epochMs: JPL_EPOCH_MS,
  },
  miranda: {
    a: 8.68144428e-4,
    e: 0.001225732,
    incDeg: 97.650199,
    omDeg: 163.181119,
    wDeg: 78.80275,
    maDeg: 156.56383,
    nDegPerDay: 254.69069,
    epochMs: JPL_EPOCH_MS,
  },
  titania: {
    a: 2.91669599e-3,
    e: 0.000822806,
    incDeg: 97.761731,
    omDeg: 167.644253,
    wDeg: 238.565444,
    maDeg: 304.862359,
    nDegPerDay: 41.3514,
    epochMs: JPL_EPOCH_MS,
  },
  triton: {
    a: 2.37145735e-3,
    e: 0.000143065,
    incDeg: 129.120771,
    omDeg: 222.925431,
    wDeg: 107.744018,
    maDeg: 341.010914,
    nDegPerDay: 61.25726,
    epochMs: JPL_EPOCH_MS,
  },
};

/** Heliocentric ICRF J2000 ecliptic osculating elements at 2027-01-01 00:00 TDB (NASA JPL HORIZONS). */
export const JPL_MINOR_BODY_ELEMENTS: Readonly<Record<string, EclipticKeplerElements>> = {
  ceres: {
    a: 2.766684877,
    e: 0.07990784,
    incDeg: 10.586079,
    omDeg: 80.247038,
    wDeg: 73.059502,
    maDeg: 318.797261,
    nDegPerDay: 0.21417291,
    epochMs: JPL_EPOCH_MS,
  },
  vesta: {
    a: 2.361020556,
    e: 0.09027491,
    incDeg: 7.143908,
    omDeg: 103.698933,
    wDeg: 151.382308,
    maDeg: 137.23814,
    nDegPerDay: 0.27167797,
    epochMs: JPL_EPOCH_MS,
  },
  psyche: {
    a: 2.925535713,
    e: 0.135845494,
    incDeg: 3.102482,
    omDeg: 149.955129,
    wDeg: 230.090147,
    maDeg: 120.199942,
    nDegPerDay: 0.19696813,
    epochMs: JPL_EPOCH_MS,
  },
  didymos: {
    a: 1.64267713,
    e: 0.383074464,
    incDeg: 3.413777,
    omDeg: 72.984464,
    wDeg: 319.578652,
    maDeg: 357.294789,
    nDegPerDay: 0.46814001,
    epochMs: JPL_EPOCH_MS,
  },
  arrokoth: {
    a: 44.05790004,
    e: 0.035100134,
    incDeg: 2.451596,
    omDeg: 159.016365,
    wDeg: 187.95401,
    maDeg: 312.515942,
    nDegPerDay: 0.0033703,
    epochMs: JPL_EPOCH_MS,
  },
  comet67p: {
    a: 3.458981982,
    e: 0.649427606,
    incDeg: 3.865841,
    omDeg: 36.282243,
    wDeg: 22.241627,
    maDeg: 288.821574,
    nDegPerDay: 0.15320806,
    epochMs: JPL_EPOCH_MS,
  },
  oumuamua: {
    a: -1.273919981,
    e: 1.20972961,
    incDeg: 123.249583,
    omDeg: 24.944182,
    wDeg: 242.614115,
    maDeg: 2332.333083,
    nDegPerDay: 0.68547378,
    epochMs: JPL_EPOCH_MS,
  },
  comet2p: {
    a: 2.217768211,
    e: 0.847332642,
    incDeg: 11.347822,
    omDeg: 334.019485,
    wDeg: 187.289032,
    maDeg: 347.995405,
    nDegPerDay: 0.29842132,
    epochMs: JPL_EPOCH_MS,
  },
};

/** Heliocentric ICRF J2000 ecliptic state vectors at 2027-01-01 00:00 TDB (NASA JPL HORIZONS). */
export const JPL_PROBE_STATE_VECTORS: Readonly<
  Record<'voyager-1' | 'voyager-2' | 'new-horizons', StateVectorEphemeris>
> = {
  'voyager-1': {
    posEclAU: [-32.27297982, -137.54783036, 99.51762402],
    velEclAUPerDay: [-1.19481665e-3, -7.86127087e-3, 5.6779055e-3],
    epochMs: JPL_EPOCH_MS,
  },
  'voyager-2': {
    posEclAU: [40.11361942, -105.96063399, -90.30458702],
    velEclAUPerDay: [2.42777961e-3, -5.39434919e-3, -6.53519451e-3],
    epochMs: JPL_EPOCH_MS,
  },
  'new-horizons': {
    posEclAU: [21.12912306, -62.93923034, 2.31662597],
    velEclAUPerDay: [3.06398115e-3, -7.20812595e-3, 2.83648934e-4],
    epochMs: JPL_EPOCH_MS,
  },
};

/** Osculating ICRF J2000 ecliptic elements at 2027-01-01 00:00 TDB (NASA JPL HORIZONS).
 *  parker, europa-clipper, hera: heliocentric (500@10); juno: jovicentric (500@599). */
export const JPL_PROBE_ELEMENTS: Readonly<
  Record<'parker' | 'europa-clipper' | 'hera' | 'juno', EclipticKeplerElements>
> = {
  parker: {
    a: 0.388434091,
    e: 0.882026316,
    incDeg: 3.391092,
    omDeg: 76.481229,
    wDeg: 68.641586,
    maDeg: 122.009077,
    nDegPerDay: 4.07125275,
    epochMs: JPL_EPOCH_MS,
  },
  'europa-clipper': {
    a: 3.23556452,
    e: 0.710205468,
    incDeg: 2.949832,
    omDeg: 71.353674,
    wDeg: 331.849959,
    maDeg: 8.23557,
    nDegPerDay: 0.16934757,
    epochMs: JPL_EPOCH_MS,
  },
  hera: {
    a: 1.642679667,
    e: 0.383075542,
    incDeg: 3.413887,
    omDeg: 72.98247,
    wDeg: 319.580628,
    maDeg: 357.294808,
    nDegPerDay: 0.46813892,
    epochMs: JPL_EPOCH_MS,
  },
  juno: {
    a: 1.96940084e-2,
    e: 0.972724523,
    incDeg: 100.264983,
    omDeg: 293.867773,
    wDeg: 101.895033,
    maDeg: 173.00602,
    nDegPerDay: 11.01824191,
    epochMs: JPL_EPOCH_MS,
  },
};

/** Real L1/L2 Halo & Lissajous orbital phases calibrated to JPL HORIZONS 2027-01-01. */
export const JPL_LAGRANGE_PHASES: Readonly<
  Record<'jwst' | 'euclid' | 'roman' | 'gaia' | 'soho', { phaseRad: number; periodDays: number }>
> = {
  jwst: { phaseRad: -0.998, periodDays: 180.0 },
  euclid: { phaseRad: 3.071, periodDays: 177.8 },
  roman: { phaseRad: 2.55, periodDays: 180.0 },
  gaia: { phaseRad: 1.15, periodDays: 180.0 },
  soho: { phaseRad: -1.54, periodDays: 177.8 },
};

function tleEpochToMs(year: number, dayOfYear: number): number {
  return Date.UTC(year, 0, 1, 0, 0, 0) + (dayOfYear - 1) * DAY_MS;
}

/** Real CelesTrak NORAD GP orbital elements (epoch ~2027-01-01) for Earth satellites. */
export const EARTH_SATELLITE_TLES: Readonly<
  Record<'hubble' | 'tiangong' | 'sentinel-2' | 'galileo', IssOrbitalElements>
> = {
  hubble: {
    name: 'HST (NORAD 20580)',
    epochMs: tleEpochToMs(2027, 1.14210103),
    meanMotionRevPerDay: 15.32738711,
    meanMotionDotRevPerDay2: 0.00005293,
    eccentricity: 0.0002078,
    inclinationDeg: 28.4718,
    raanDeg: 165.5442,
    argPerigeeDeg: 175.647,
    meanAnomalyDeg: 184.4145,
    revAtEpoch: 81895,
    source: 'fallback-snapshot',
  },
  tiangong: {
    name: 'CSS TIANHE (NORAD 48274)',
    epochMs: tleEpochToMs(2026, 365.04557779),
    meanMotionRevPerDay: 15.59539226,
    meanMotionDotRevPerDay2: 0.00329729,
    eccentricity: 0.0006085,
    inclinationDeg: 41.4685,
    raanDeg: 205.6682,
    argPerigeeDeg: 176.0161,
    meanAnomalyDeg: 184.0726,
    revAtEpoch: 32391,
    source: 'fallback-snapshot',
  },
  'sentinel-2': {
    name: 'SENTINEL-2A (NORAD 40697)',
    epochMs: tleEpochToMs(2027, 1.18650102),
    meanMotionRevPerDay: 14.30821158,
    meanMotionDotRevPerDay2: -0.00000063,
    eccentricity: 0.0001135,
    inclinationDeg: 98.5612,
    raanDeg: 78.1239,
    argPerigeeDeg: 86.8693,
    meanAnomalyDeg: 273.262,
    revAtEpoch: 60204,
    source: 'fallback-snapshot',
  },
  galileo: {
    name: 'GALILEO 15 (NORAD 41859)',
    epochMs: tleEpochToMs(2026, 365.42460021),
    meanMotionRevPerDay: 1.70474336,
    meanMotionDotRevPerDay2: -0.0000004,
    eccentricity: 0.0002992,
    inclinationDeg: 55.6321,
    raanDeg: 95.6289,
    argPerigeeDeg: 320.3382,
    meanAnomalyDeg: 39.6424,
    revAtEpoch: 6276,
    source: 'fallback-snapshot',
  },
};
