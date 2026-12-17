import * as Astronomy from 'astronomy-engine';
import * as THREE from 'three';
import { DAY_MS, DEG, TAU } from '../core/coordinates.ts';

export type IssElementSource = 'celestrak-live' | 'wheretheiss-live' | 'fallback-snapshot';

export interface IssOrbitalElements {
  name: string;
  epochMs: number;
  meanMotionRevPerDay: number;
  meanMotionDotRevPerDay2: number;
  eccentricity: number;
  inclinationDeg: number;
  raanDeg: number;
  argPerigeeDeg: number;
  meanAnomalyDeg: number;
  revAtEpoch: number;
  source: IssElementSource;
}

export interface IssOrbitOverrides {
  /** Custom orbital altitude above Earth surface in km; null = live TLE/OMM altitude */
  altitudeKm: number | null;
  /** Custom orbital inclination in degrees; null = live 51.63° ISS inclination */
  inclinationDeg: number | null;
  /** Manual phase shift along the orbit in degrees (-180..180) */
  phaseOffsetDeg: number;
  /** Time speed multiplier in ISS Cupola mode (1 = real time ~27,600 km/h) */
  speedMultiplier: number;
}

export const DEFAULT_ISS_OVERRIDES: IssOrbitOverrides = {
  altitudeKm: null,
  inclinationDeg: null,
  phaseOffsetDeg: 0,
  speedMultiplier: 1,
};

export interface IssState {
  unitDirScene: THREE.Vector3;
  velocityDirScene: THREE.Vector3;
  orbitNormalScene: THREE.Vector3;
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeKm: number;
  inclinationDeg: number;
  radiusRatio: number;
  speedKmh: number;
  periodMin: number;
  sunlit: boolean;
  sunDot: number;
  source: IssElementSource;
}

/** Real NORAD / CelesTrak GP snapshot of ISS (ZARYA) */
export const FALLBACK_ISS_ELEMENTS: IssOrbitalElements = {
  name: 'ISS (ZARYA)',
  epochMs: Date.parse('2026-12-05T14:02:47.940576Z'),
  meanMotionRevPerDay: 15.49733092,
  meanMotionDotRevPerDay2: 8.098e-5,
  eccentricity: 0.00073169,
  inclinationDeg: 51.6301,
  raanDeg: 171.845,
  argPerigeeDeg: 98.1828,
  meanAnomalyDeg: 261.9991,
  revAtEpoch: 59832,
  source: 'fallback-snapshot',
};

const MU_EARTH_KM3_S2 = 398600.4418;
const RE_WGS84_KM = 6378.137;
const RE_MEAN_KM = 6371.0;
const J2_EARTH = 1.08262668e-3;
const WGS84_FLATTENING = 1 / 298.257223563;
const CACHE_TTL_MS = 30 * 60_000;
const STORAGE_KEY = 'solarsystem_iss_elements_v1';

let cachedLiveElements: { elements: IssOrbitalElements; fetchedAtMs: number } | null = null;
let inflightFetch: Promise<IssOrbitalElements> | null = null;

function readStoredElements(): IssOrbitalElements | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { elements?: IssOrbitalElements; fetchedAtMs?: number };
    if (parsed.elements && typeof parsed.fetchedAtMs === 'number' && Date.now() - parsed.fetchedAtMs < CACHE_TTL_MS) {
      return parsed.elements;
    }
  } catch {
    // Ignore storage quota or SSR/test environments
  }
  return null;
}

function writeStoredElements(elements: IssOrbitalElements): void {
  const fetchedAtMs = Date.now();
  cachedLiveElements = { elements, fetchedAtMs };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ elements, fetchedAtMs }));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function finiteNumber(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function parseCelesTrakGpJson(record: Record<string, unknown>): IssOrbitalElements | null {
  const epochRaw = typeof record.EPOCH === 'string' ? record.EPOCH : '';
  const epochIso = epochRaw.endsWith('Z') ? epochRaw : `${epochRaw}Z`;
  const epochMs = Date.parse(epochIso);
  const meanMotion = finiteNumber(record.MEAN_MOTION);
  const eccentricity = finiteNumber(record.ECCENTRICITY);
  const inclination = finiteNumber(record.INCLINATION);
  const raan = finiteNumber(record.RA_OF_ASC_NODE);
  const argp = finiteNumber(record.ARG_OF_PERICENTER);
  const meanAnomaly = finiteNumber(record.MEAN_ANOMALY);

  if (
    !Number.isFinite(epochMs) ||
    meanMotion === null ||
    eccentricity === null ||
    inclination === null ||
    raan === null ||
    argp === null ||
    meanAnomaly === null
  ) {
    return null;
  }

  return {
    name: typeof record.OBJECT_NAME === 'string' && record.OBJECT_NAME ? record.OBJECT_NAME : 'ISS (ZARYA)',
    epochMs,
    meanMotionRevPerDay: meanMotion,
    meanMotionDotRevPerDay2: finiteNumber(record.MEAN_MOTION_DOT) ?? 0,
    eccentricity,
    inclinationDeg: inclination,
    raanDeg: raan,
    argPerigeeDeg: argp,
    meanAnomalyDeg: meanAnomaly,
    revAtEpoch: finiteNumber(record.REV_AT_EPOCH) ?? 0,
    source: 'celestrak-live',
  };
}

export function parseTleToElements(
  line1: string,
  line2: string,
  name = 'ISS (ZARYA)'
): IssOrbitalElements | null {
  const l1 = line1.trim();
  const l2 = line2.trim();
  if (!l1.startsWith('1 ') || !l2.startsWith('2 ') || l1.length < 68 || l2.length < 68) {
    return null;
  }

  const yy = Number(l1.slice(18, 20));
  const dayOfYear = Number(l1.slice(20, 32));
  const nDotRaw = Number(l1.slice(33, 43).trim());

  const inc = Number(l2.slice(8, 16).trim());
  const raan = Number(l2.slice(17, 25).trim());
  const eccDigits = l2.slice(26, 33).trim().replace(/\s+/g, '0');
  const ecc = Number(`0.${eccDigits}`);
  const argp = Number(l2.slice(34, 42).trim());
  const meanAnomaly = Number(l2.slice(43, 51).trim());
  const meanMotion = Number(l2.slice(52, 63).trim());
  const revAtEpoch = Number(l2.slice(63, 68).trim());

  if (
    !Number.isFinite(yy) ||
    !Number.isFinite(dayOfYear) ||
    !Number.isFinite(inc) ||
    !Number.isFinite(raan) ||
    !Number.isFinite(ecc) ||
    !Number.isFinite(argp) ||
    !Number.isFinite(meanAnomaly) ||
    !Number.isFinite(meanMotion) ||
    meanMotion <= 0
  ) {
    return null;
  }

  const fullYear = yy < 57 ? 2000 + yy : 1900 + yy;
  const epochMs = Date.UTC(fullYear, 0, 1, 0, 0, 0) + (dayOfYear - 1) * DAY_MS;

  return {
    name,
    epochMs,
    meanMotionRevPerDay: meanMotion,
    meanMotionDotRevPerDay2: Number.isFinite(nDotRaw) ? nDotRaw : 0,
    eccentricity: ecc,
    inclinationDeg: inc,
    raanDeg: raan,
    argPerigeeDeg: argp,
    meanAnomalyDeg: meanAnomaly,
    revAtEpoch: Number.isFinite(revAtEpoch) ? revAtEpoch : 0,
    source: 'wheretheiss-live',
  };
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, mode: 'cors', cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveIssElements(timeoutMs = 8000): Promise<IssOrbitalElements> {
  if (cachedLiveElements && Date.now() - cachedLiveElements.fetchedAtMs < CACHE_TTL_MS) {
    return cachedLiveElements.elements;
  }
  const stored = readStoredElements();
  if (stored) {
    cachedLiveElements = { elements: stored, fetchedAtMs: Date.now() };
    return stored;
  }
  if (inflightFetch) return inflightFetch;

  inflightFetch = (async (): Promise<IssOrbitalElements> => {
    try {
      const tle = (await fetchJsonWithTimeout(
        'https://api.wheretheiss.at/v1/satellites/25544/tles',
        timeoutMs
      )) as Record<string, unknown>;
      if (tle && typeof tle.line1 === 'string' && typeof tle.line2 === 'string') {
        const parsed = parseTleToElements(
          tle.line1,
          tle.line2,
          typeof tle.header === 'string' ? tle.header : 'ISS (ZARYA)'
        );
        if (parsed) {
          writeStoredElements(parsed);
          return parsed;
        }
      }
    } catch {
      // Try backup live source below
    }

    try {
      const data = await fetchJsonWithTimeout(
        'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json',
        Math.min(3500, timeoutMs)
      );
      if (Array.isArray(data) && data.length > 0 && typeof data[0] === 'object' && data[0] !== null) {
        const parsed = parseCelesTrakGpJson(data[0] as Record<string, unknown>);
        if (parsed) {
          writeStoredElements(parsed);
          return parsed;
        }
      }
    } catch {
      // Fall back to embedded snapshot
    }

    return FALLBACK_ISS_ELEMENTS;
  })();

  try {
    return await inflightFetch;
  } finally {
    inflightFetch = null;
  }
}

const rotEqjToEcl = Astronomy.Rotation_EQJ_ECL();

function eciKmToSceneKm(
  rotEqdToEqj: Astronomy.RotationMatrix,
  time: Astronomy.AstroTime,
  x: number,
  y: number,
  z: number
): THREE.Vector3 {
  const eqj = Astronomy.RotateVector(rotEqdToEqj, new Astronomy.Vector(x, y, z, time));
  const ecl = Astronomy.RotateVector(rotEqjToEcl, eqj);
  return new THREE.Vector3(ecl.x, ecl.z, -ecl.y);
}

export function computeIssState(
  elements: IssOrbitalElements,
  date: Date,
  earthBodyQuat: THREE.Quaternion,
  overrides?: Partial<IssOrbitOverrides>,
  sunDirFromEarth?: THREE.Vector3
): IssState {
  const dtDays = (date.getTime() - elements.epochMs) / DAY_MS;
  const e = elements.eccentricity;
  const incDeg = overrides?.inclinationDeg ?? elements.inclinationDeg;
  const inc = THREE.MathUtils.clamp(incDeg, 0, 179.9) * DEG;
  const phaseOffsetDeg = overrides?.phaseOffsetDeg ?? 0;

  // Un-Kozai semi-major axis & mean motion for J2 secular propagation
  const n0 = elements.meanMotionRevPerDay;
  const nRad = (n0 * TAU) / 86400;
  const a1 = Math.cbrt(MU_EARTH_KM3_S2 / (nRad * nRad));
  const cosInc = Math.cos(inc);
  const sinInc = Math.sin(inc);
  const dFactor = (0.75 * J2_EARTH * (3 * cosInc * cosInc - 1)) / Math.pow(1 - e * e, 1.5);
  const d1 = dFactor * (RE_WGS84_KM / a1) ** 2;
  const a0 = a1 * (1 - d1 / 3 - d1 * d1 - (134 / 81) * d1 ** 3);
  const d0 = dFactor * (RE_WGS84_KM / a0) ** 2;
  const nUnk = nRad / (1 + d0);
  const a = a0 / (1 - d0);
  const p = a * (1 - e * e);

  // J2 secular rates (rad/day)
  const fac = 1.5 * J2_EARTH * (RE_WGS84_KM / p) ** 2 * nUnk;
  const raanDot = -fac * cosInc * 86400;
  const argpDot = 0.5 * fac * (5 * cosInc * cosInc - 1) * 86400;
  const mDot = (nUnk + 0.5 * fac * Math.sqrt(1 - e * e) * (3 * cosInc * cosInc - 1)) * 86400;

  const raan = elements.raanDeg * DEG + raanDot * dtDays;
  const argp = elements.argPerigeeDeg * DEG + argpDot * dtDays;
  let M =
    (elements.meanAnomalyDeg + phaseOffsetDeg) * DEG +
    mDot * dtDays +
    TAU * elements.meanMotionDotRevPerDay2 * dtDays * dtDays;
  M = ((M % TAU) + TAU) % TAU;

  let E = M + e * Math.sin(M);
  for (let k = 0; k < 5; k++) {
    E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  }

  const sqrt1MinusE2 = Math.sqrt(1 - e * e);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);

  const xOrb = a * (cosE - e);
  const yOrb = a * sqrt1MinusE2 * sinE;
  const vxOrb = -sinE;
  const vyOrb = sqrt1MinusE2 * cosE;

  const cO = Math.cos(raan);
  const sO = Math.sin(raan);
  const cw = Math.cos(argp);
  const sw = Math.sin(argp);

  const px = cO * cw - sO * sw * cosInc;
  const py = sO * cw + cO * sw * cosInc;
  const pz = sw * sinInc;

  const qx = -cO * sw - sO * cw * cosInc;
  const qy = -sO * sw + cO * cw * cosInc;
  const qz = cw * sinInc;

  const xEci = px * xOrb + qx * yOrb;
  const yEci = py * xOrb + qy * yOrb;
  const zEci = pz * xOrb + qz * yOrb;

  const vxEci = px * vxOrb + qx * vyOrb;
  const vyEci = py * vxOrb + qy * vyOrb;
  const vzEci = pz * vxOrb + qz * vyOrb;

  const time = Astronomy.MakeTime(date);
  const rotEqdToEqj = Astronomy.Rotation_EQD_EQJ(time);
  const posSceneKm = eciKmToSceneKm(rotEqdToEqj, time, xEci, yEci, zEci);
  const velSceneRaw = eciKmToSceneKm(rotEqdToEqj, time, vxEci, vyEci, vzEci);

  const rOrbKm = posSceneKm.length();
  const unitDirScene = posSceneKm.clone().divideScalar(Math.max(1e-6, rOrbKm));
  const velocityDirScene = velSceneRaw
    .clone()
    .addScaledVector(unitDirScene, -velSceneRaw.dot(unitDirScene))
    .normalize();
  const orbitNormalScene = new THREE.Vector3().crossVectors(unitDirScene, velocityDirScene).normalize();

  const localDir = unitDirScene.clone().applyQuaternion(earthBodyQuat.clone().invert());
  const latRad = Math.asin(THREE.MathUtils.clamp(localDir.y, -1, 1));
  const lonRad = Math.atan2(-localDir.z, localDir.x);
  const latitudeDeg = latRad / DEG;
  const longitudeDeg = lonRad / DEG;

  let altitudeKm: number;
  let speedKmh: number;
  let periodMin: number;

  if (overrides?.altitudeKm != null) {
    altitudeKm = Math.max(120, overrides.altitudeKm);
    const rOverride = RE_MEAN_KM + altitudeKm;
    speedKmh = Math.sqrt(MU_EARTH_KM3_S2 / rOverride) * 3600;
    periodMin = (TAU * Math.sqrt(rOverride ** 3 / MU_EARTH_KM3_S2)) / 60;
  } else {
    const rEarthLat = RE_WGS84_KM * (1 - WGS84_FLATTENING * Math.sin(latRad) ** 2);
    altitudeKm = Math.max(120, rOrbKm - rEarthLat);
    speedKmh = Math.sqrt(MU_EARTH_KM3_S2 * (2 / rOrbKm - 1 / a)) * 3600;
    periodMin = 1440 / elements.meanMotionRevPerDay;
  }

  const radiusRatio = (RE_MEAN_KM + altitudeKm) / RE_MEAN_KM;
  const sunDot = sunDirFromEarth ? unitDirScene.dot(sunDirFromEarth) : 1;
  const sunlit = sunDot > -0.25;

  return {
    unitDirScene,
    velocityDirScene,
    orbitNormalScene,
    latitudeDeg,
    longitudeDeg,
    altitudeKm,
    inclinationDeg: incDeg,
    radiusRatio,
    speedKmh,
    periodMin,
    sunlit,
    sunDot,
    source: elements.source,
  };
}

export function computeIssOrbitTrackPoints(
  elements: IssOrbitalElements,
  date: Date,
  earthBodyQuat: THREE.Quaternion,
  overrides: Partial<IssOrbitOverrides> | undefined,
  earthRadius: number,
  segments = 128,
  out?: Float32Array
): Float32Array {
  const arr = out && out.length >= segments * 3 ? out : new Float32Array(segments * 3);
  const dtDays = (date.getTime() - elements.epochMs) / DAY_MS;
  const e = elements.eccentricity;
  const incDeg = overrides?.inclinationDeg ?? elements.inclinationDeg;
  const inc = THREE.MathUtils.clamp(incDeg, 0, 179.9) * DEG;
  const basePhase = overrides?.phaseOffsetDeg ?? 0;

  const nRad = (elements.meanMotionRevPerDay * TAU) / 86400;
  const a1 = Math.cbrt(MU_EARTH_KM3_S2 / (nRad * nRad));
  const cosInc = Math.cos(inc);
  const sinInc = Math.sin(inc);
  const sqrt1MinusE2 = Math.sqrt(1 - e * e);
  const dFactor = (0.75 * J2_EARTH * (3 * cosInc * cosInc - 1)) / Math.pow(1 - e * e, 1.5);
  const d1 = dFactor * (RE_WGS84_KM / a1) ** 2;
  const a0 = a1 * (1 - d1 / 3 - d1 * d1 - (134 / 81) * d1 ** 3);
  const d0 = dFactor * (RE_WGS84_KM / a0) ** 2;
  const nUnk = nRad / (1 + d0);
  const a = a0 / (1 - d0);
  const p = a * (1 - e * e);

  const fac = 1.5 * J2_EARTH * (RE_WGS84_KM / p) ** 2 * nUnk;
  const raanDot = -fac * cosInc * 86400;
  const argpDot = 0.5 * fac * (5 * cosInc * cosInc - 1) * 86400;
  const mDot = (nUnk + 0.5 * fac * sqrt1MinusE2 * (3 * cosInc * cosInc - 1)) * 86400;

  const raan = elements.raanDeg * DEG + raanDot * dtDays;
  const argp = elements.argPerigeeDeg * DEG + argpDot * dtDays;
  const baseM =
    elements.meanAnomalyDeg * DEG +
    mDot * dtDays +
    TAU * elements.meanMotionDotRevPerDay2 * dtDays * dtDays;

  const cO = Math.cos(raan);
  const sO = Math.sin(raan);
  const cw = Math.cos(argp);
  const sw = Math.sin(argp);

  const px = cO * cw - sO * sw * cosInc;
  const py = sO * cw + cO * sw * cosInc;
  const pz = sw * sinInc;

  const qx = -cO * sw - sO * cw * cosInc;
  const qy = -sO * sw + cO * cw * cosInc;
  const qz = cw * sinInc;

  const time = Astronomy.MakeTime(date);
  const rotEqdToEqj = Astronomy.Rotation_EQD_EQJ(time);
  const bx = eciKmToSceneKm(rotEqdToEqj, time, 1, 0, 0);
  const by = eciKmToSceneKm(rotEqdToEqj, time, 0, 1, 0);
  const bz = eciKmToSceneKm(rotEqdToEqj, time, 0, 0, 1);

  // Transform P and Q basis vectors once from ECI to scene coordinates
  const sxP = bx.x * px + by.x * py + bz.x * pz;
  const syP = bx.y * px + by.y * py + bz.y * pz;
  const szP = bx.z * px + by.z * py + bz.z * pz;
  const sxQ = bx.x * qx + by.x * qy + bz.x * qz;
  const syQ = bx.y * qx + by.y * qy + bz.y * qz;
  const szQ = bx.z * qx + by.z * qy + bz.z * qz;

  const invEq = earthBodyQuat.clone().invert();
  const invX = invEq.x;
  const invY = invEq.y;
  const invZ = invEq.z;
  const invW = invEq.w;
  const fixedAltKm = overrides?.altitudeKm != null ? Math.max(120, overrides.altitudeKm) : null;

  for (let i = 0; i < segments; i++) {
    const phaseDeg = basePhase + (i / segments) * 360;
    let M = baseM + phaseDeg * DEG;
    M = ((M % TAU) + TAU) % TAU;

    let E = M + e * Math.sin(M);
    for (let k = 0; k < 5; k++) {
      E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    }

    const xOrb = a * (Math.cos(E) - e);
    const yOrb = a * sqrt1MinusE2 * Math.sin(E);

    const xScene = sxP * xOrb + sxQ * yOrb;
    const yScene = syP * xOrb + syQ * yOrb;
    const zScene = szP * xOrb + szQ * yOrb;

    const rOrbKm = Math.hypot(xScene, yScene, zScene);
    const invLen = 1 / Math.max(1e-6, rOrbKm);
    const ux = xScene * invLen;
    const uy = yScene * invLen;
    const uz = zScene * invLen;

    let altitudeKm: number;
    if (fixedAltKm !== null) {
      altitudeKm = fixedAltKm;
    } else {
      // Inline y-component of applyQuaternion(invEq) for local latitude
      const ix = invW * ux + invY * uz - invZ * uy;
      const iy = invW * uy + invZ * ux - invX * uz;
      const iz = invW * uz + invX * uy - invY * ux;
      const iw = -invX * ux - invY * uy - invZ * uz;
      const localY = iy * invW + iw * -invY + iz * -invX - ix * -invZ;
      const sinLat = THREE.MathUtils.clamp(localY, -1, 1);
      const rEarthLat = RE_WGS84_KM * (1 - WGS84_FLATTENING * sinLat * sinLat);
      altitudeKm = Math.max(120, rOrbKm - rEarthLat);
    }

    const r = earthRadius * Math.max(1.032, (RE_MEAN_KM + altitudeKm) / RE_MEAN_KM);
    arr[i * 3] = ux * r;
    arr[i * 3 + 1] = uy * r;
    arr[i * 3 + 2] = uz * r;
  }
  return arr;
}

export function findBestSunlitPhaseDeg(
  elements: IssOrbitalElements,
  date: Date,
  earthBodyQuat: THREE.Quaternion,
  sunDirFromEarth: THREE.Vector3,
  overrides?: Partial<IssOrbitOverrides>
): { phaseOffsetDeg: number; isLiveSunlit: boolean } {
  const live = computeIssState(
    elements,
    date,
    earthBodyQuat,
    { ...overrides, phaseOffsetDeg: 0 },
    sunDirFromEarth
  );
  if (live.sunDot >= 0.25) {
    return { phaseOffsetDeg: 0, isLiveSunlit: true };
  }

  let bestPhase = 0;
  let bestScore = -Infinity;
  for (let phase = -180; phase < 180; phase += 5) {
    const st = computeIssState(
      elements,
      date,
      earthBodyQuat,
      { ...overrides, phaseOffsetDeg: phase },
      sunDirFromEarth
    );
    // Prefer bright sunlit regions where velocity looks toward/across daylight clouds & horizon
    const fwdSun = st.velocityDirScene.dot(sunDirFromEarth);
    const score = st.sunDot + fwdSun * 0.08;
    if (score > bestScore) {
      bestScore = score;
      bestPhase = phase;
    }
  }

  return { phaseOffsetDeg: bestPhase, isLiveSunlit: false };
}

export function formatLatLonDe(latDeg: number, lonDeg: number): string {
  const latHemi = latDeg >= 0 ? 'N' : 'S';
  const lonHemi = lonDeg >= 0 ? 'O' : 'W';
  const latStr = Math.abs(latDeg).toFixed(1).replace('.', ',');
  const lonStr = Math.abs(lonDeg).toFixed(1).replace('.', ',');
  return `${latStr}° ${latHemi} · ${lonStr}° ${lonHemi}`;
}
