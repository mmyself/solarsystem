import * as Astronomy from 'astronomy-engine';
import * as THREE from 'three';
import { DEG, RAD } from '../core/coordinates.ts';
import { latLonToSphereLocal } from '../scene/earthTileMath.ts';
import { eqjToScene, getPlanetEphemeris } from './ephemeris.ts';

export interface GroundObserverLocation {
  name: string;
  subtitle: string;
  latDeg: number;
  lonDeg: number;
  elevationM: number;
}

/**
 * Geltinger Bucht / Gammeldamm dike directly behind Campingplatz Ostseesonne.
 */
export const GELTING_DIKE_LOCATION: GroundObserverLocation = {
  name: 'Deich am Gammeldamm · Gelting',
  subtitle: 'Hinter Campingplatz Ostseesonne · Geltinger Bucht',
  latDeg: 54.7634,
  lonDeg: 9.9712,
  elevationM: 4.2,
};

/**
 * Shaun Overton's DUSTUPS Ranch desert restoration project in the foothills of the Eagle Mountains, Hudspeth County, West Texas.
 * Coordinates approximate the public regional foothills footprint (exact private parcel kept unexposed by project owner).
 */
export const DUSTUPS_TEXAS_LOCATION: GroundObserverLocation = {
  name: 'DUSTUPS Ranch · West-Texas',
  subtitle: 'Ausläufer der Eagle Mountains · Chihuahua-Wüste',
  latDeg: 30.818,
  lonDeg: -105.095,
  elevationM: 1220,
};

/**
 * Jebel Irhoud archaeological limestone cave hill overlooking the savanna-steppe plain, Youssoufia Province, Morocco.
 * Site of the oldest known Homo sapiens fossils (~315,000 years ago).
 */
export const JEBEL_IRHOUD_LOCATION: GroundObserverLocation = {
  name: 'Jebel Irhoud · Marokko',
  subtitle: 'Höhlenhügel (Homo sapiens, ~315.000 J.) · Blick über die Steppe',
  latDeg: 31.855,
  lonDeg: -8.8725,
  elevationM: 592,
};

export interface LocalEnuFrame {
  east: THREE.Vector3;
  north: THREE.Vector3;
  up: THREE.Vector3;
  south: THREE.Vector3;
  basisQuat: THREE.Quaternion;
}

export interface GeocentricSkyBodyState {
  id: 'sun' | 'moon' | 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn';
  name: string;
  kind: 'sun' | 'moon' | 'planet';
  sceneDir: THREE.Vector3;
  localDir: THREE.Vector3; // ENU local coords: +X East, +Y Up, +Z South
  azDeg: number;
  altDeg: number;
  color: string;
  mag: number;
  phaseFraction?: number;
}

const COMPASS_POINTS_DE = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'] as const;

export function formatCompassDirDe(azDeg: number): string {
  const norm = ((azDeg % 360) + 360) % 360;
  const idx = Math.round(norm / 22.5) % 16;
  return COMPASS_POINTS_DE[idx];
}

/**
 * Computes exact right-handed ENU frame in J2000 Ecliptic Scene space for any Earth surface point.
 * `basisQuat` maps local (+X = East, +Y = Up/Zenith, +Z = South / -Z = North) to world scene axes.
 */
export function computeLocalEnuFrame(
  latDeg: number,
  lonDeg: number,
  earthBodyQuat: THREE.Quaternion
): LocalEnuFrame {
  const lat = latDeg * DEG;
  const lon = lonDeg * DEG;

  const [ux, uy, uz] = latLonToSphereLocal(lat, lon, 1);
  const upLocal = new THREE.Vector3(ux, uy, uz).normalize();
  const northLocal = new THREE.Vector3(
    -Math.sin(lat) * Math.cos(lon),
    Math.cos(lat),
    Math.sin(lat) * Math.sin(lon)
  ).normalize();
  // SphereGeometry local: +X = 0°E, -Z = 90°E -> East unit vector is (-sin lon, 0, -cos lon)
  const eastLocal = new THREE.Vector3(-Math.sin(lon), 0, -Math.cos(lon)).normalize();

  const east = eastLocal.applyQuaternion(earthBodyQuat).normalize();
  const north = northLocal.applyQuaternion(earthBodyQuat).normalize();
  const up = upLocal.applyQuaternion(earthBodyQuat).normalize();
  const south = north.clone().negate();

  // Right-handed basis: X = East, Y = Up, Z = South (= cross(East, Up))
  const mat = new THREE.Matrix4().makeBasis(east, up, south);
  const basisQuat = new THREE.Quaternion().setFromRotationMatrix(mat);

  return { east, north, up, south, basisQuat };
}

export function computeSunAltitudeDeg(date: Date, latDeg: number, lonDeg: number): number {
  const time = Astronomy.MakeTime(date);
  const obs = new Astronomy.Observer(latDeg, lonDeg, 4.0);
  const eq = Astronomy.Equator(Astronomy.Body.Sun, time, obs, true, true);
  return Astronomy.Horizon(time, obs, eq.ra, eq.dec, 'normal').altitude;
}

/**
 * Picks a realistic daytime viewing instant on the exact same calendar day when currently dark,
 * targeting ~12:30 local time near solar noon so even winter daylight at Gelting is crisp.
 */
export function computeTodayDayDate(
  baseDate: Date,
  latDeg = GELTING_DIKE_LOCATION.latDeg,
  lonDeg = GELTING_DIKE_LOCATION.lonDeg
): Date {
  if (computeSunAltitudeDeg(baseDate, latDeg, lonDeg) >= 6.0) {
    return new Date(baseDate.getTime());
  }
  const noon = new Date(baseDate.getTime());
  noon.setHours(12, 30, 0, 0);
  return noon;
}

/** Aim just above the local treeline, on the descending branch of the Sun's path. */
export function computeGeltingSunsetView(baseDate: Date): { date: Date; azDeg: number } {
  const { latDeg, lonDeg, elevationM } = GELTING_DIKE_LOCATION;
  const observer = new Astronomy.Observer(latDeg, lonDeg, elevationM);
  const start = new Date(Date.UTC(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate()));
  const time = Astronomy.SearchAltitude(Astronomy.Body.Sun, observer, -1, start, 1, 2);
  if (!time) throw new Error('Abendlicher Sonnenstand für Gelting nicht gefunden.');
  // Aim in the rendered J2000 Earth frame, not the equator-of-date frame used for the time search.
  const earth = getPlanetEphemeris(Astronomy.Body.Earth, time.date);
  const enu = computeLocalEnuFrame(latDeg, lonDeg, earth.bodyQuaternion);
  return { date: time.date, azDeg: worldDirToLocalEnu(sunSceneDirection(time), enu).azDeg };
}

/**
 * Picks a realistic nighttime viewing instant on the same evening when the current time is daytime,
 * searching around 22:00 local time (or deepest astronomical night for northern summers).
 */
export function computeTonightNightDate(
  baseDate: Date,
  latDeg = GELTING_DIKE_LOCATION.latDeg,
  lonDeg = GELTING_DIKE_LOCATION.lonDeg
): Date {
  if (computeSunAltitudeDeg(baseDate, latDeg, lonDeg) <= -10.5) {
    return new Date(baseDate.getTime());
  }

  const candidate22 = new Date(baseDate.getTime());
  candidate22.setHours(22, 0, 0, 0);
  if (computeSunAltitudeDeg(candidate22, latDeg, lonDeg) <= -10.5) {
    return candidate22;
  }

  // Summer high-latitude fallback: find darkest hour between 21:00 and 02:30 next day
  let best = candidate22;
  let bestAlt = computeSunAltitudeDeg(candidate22, latDeg, lonDeg);
  for (let offsetMin = -60; offsetMin <= 270; offsetMin += 30) {
    const t = new Date(candidate22.getTime() + offsetMin * 60_000);
    const alt = computeSunAltitudeDeg(t, latDeg, lonDeg);
    if (alt < bestAlt) {
      bestAlt = alt;
      best = t;
    }
  }
  return best;
}

const OBSERVED_PLANETS: ReadonlyArray<{
  id: 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn';
  body: Astronomy.Body;
  name: string;
  color: string;
}> = [
  { id: 'mercury', body: Astronomy.Body.Mercury, name: 'Merkur', color: '#cfd3db' },
  { id: 'venus', body: Astronomy.Body.Venus, name: 'Venus', color: '#fff2cc' },
  { id: 'mars', body: Astronomy.Body.Mars, name: 'Mars', color: '#ff966e' },
  { id: 'jupiter', body: Astronomy.Body.Jupiter, name: 'Jupiter', color: '#ffe4b8' },
  { id: 'saturn', body: Astronomy.Body.Saturn, name: 'Saturn', color: '#f5dc9f' },
];

export function worldDirToLocalEnu(dir: THREE.Vector3, enu: LocalEnuFrame): {
  localDir: THREE.Vector3;
  azDeg: number;
  altDeg: number;
} {
  const e = dir.dot(enu.east);
  const u = dir.dot(enu.up);
  const n = dir.dot(enu.north);
  const s = -n;
  const altDeg = Math.asin(THREE.MathUtils.clamp(u, -1, 1)) * RAD;
  let azDeg = Math.atan2(e, n) * RAD;
  if (azDeg < 0) azDeg += 360;
  return {
    localDir: new THREE.Vector3(e, u, s).normalize(),
    azDeg,
    altDeg,
  };
}

function toSceneVec(v: Astronomy.Vector): THREE.Vector3 {
  const s = eqjToScene(v);
  return new THREE.Vector3(s.x, s.y, s.z).normalize();
}

function sunSceneDirection(time: Astronomy.AstroTime): THREE.Vector3 {
  return toSceneVec(Astronomy.GeoVector(Astronomy.Body.Sun, time, true));
}

/**
 * Picks a longitude-aware local solar noon instant so sites across any timezone
 * (West Texas UTC-7, Morocco UTC+0/+1) open in crisp daylight.
 */
export function computeSiteDayDate(baseDate: Date, loc: GroundObserverLocation): Date {
  if (computeSunAltitudeDeg(baseDate, loc.latDeg, loc.lonDeg) >= 12.0) {
    return new Date(baseDate.getTime());
  }
  const dayStartUtc = Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate());
  const noonHoursUtc = 12 - loc.lonDeg / 15;
  return new Date(dayStartUtc + noonHoursUtc * 3_600_000);
}

/**
 * Picks a longitude-aware golden-hour descending Sun instant (~+6.5° elevation) on the local solar day.
 */
export function computeSiteSunsetDate(baseDate: Date, loc: GroundObserverLocation): Date {
  const observer = new Astronomy.Observer(loc.latDeg, loc.lonDeg, loc.elevationM);
  const dayStartUtc = Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate());
  const localNoon = new Date(dayStartUtc + (12 - loc.lonDeg / 15) * 3_600_000);
  const found = Astronomy.SearchAltitude(Astronomy.Body.Sun, observer, -1, localNoon, 1, 6.5);
  if (found) return found.date;
  return new Date(dayStartUtc + (18 - loc.lonDeg / 15) * 3_600_000);
}

/**
 * Picks a longitude-aware deep local night instant (~22:30 local solar time, Sun <= -12°).
 */
export function computeSiteNightDate(baseDate: Date, loc: GroundObserverLocation): Date {
  if (computeSunAltitudeDeg(baseDate, loc.latDeg, loc.lonDeg) <= -12.0) {
    return new Date(baseDate.getTime());
  }
  const dayStartUtc = Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate());
  const nightHoursUtc = 22.5 - loc.lonDeg / 15;
  return new Date(dayStartUtc + nightHoursUtc * 3_600_000);
}

/**
 * Computes exact sky directions in BOTH J2000 Scene space and local ENU horizon frame
 * for Sun, topocentric Moon (eliminating ~0.9° lunar parallax) and the 5 bright naked-eye planets.
 */
export function computeGeocentricSkyBodies(
  date: Date,
  enu: LocalEnuFrame,
  latDeg = GELTING_DIKE_LOCATION.latDeg,
  lonDeg = GELTING_DIKE_LOCATION.lonDeg,
  elevationM = GELTING_DIKE_LOCATION.elevationM
): GeocentricSkyBodyState[] {
  const time = Astronomy.MakeTime(date);
  const obs = new Astronomy.Observer(latDeg, lonDeg, elevationM);
  const out: GeocentricSkyBodyState[] = [];

  // Sun (geocentric from Earth -> -HelioVector(Earth) with aberration/light-time)
  const sunDir = sunSceneDirection(time);
  const sunEnu = worldDirToLocalEnu(sunDir, enu);
  out.push({
    id: 'sun',
    name: 'Sonne',
    kind: 'sun',
    sceneDir: sunDir,
    localDir: sunEnu.localDir,
    azDeg: sunEnu.azDeg,
    altDeg: sunEnu.altDeg,
    color: '#ffe59c',
    mag: -26.7,
  });

  // Topocentric Moon in J2000 -> converts cleanly into scene & ENU horizon coords (< 0.1° error)
  const moonEq = Astronomy.Equator(Astronomy.Body.Moon, time, obs, false, true);
  const raRad = moonEq.ra * 15 * DEG;
  const decRad = moonEq.dec * DEG;
  const cosDec = Math.cos(decRad);
  const moonScene = eqjToScene({
    x: cosDec * Math.cos(raRad),
    y: cosDec * Math.sin(raRad),
    z: Math.sin(decRad),
  });
  const moonDir = new THREE.Vector3(moonScene.x, moonScene.y, moonScene.z).normalize();
  const moonEnu = worldDirToLocalEnu(moonDir, enu);
  const moonIllum = Astronomy.Illumination(Astronomy.Body.Moon, time);
  out.push({
    id: 'moon',
    name: 'Mond',
    kind: 'moon',
    sceneDir: moonDir,
    localDir: moonEnu.localDir,
    azDeg: moonEnu.azDeg,
    altDeg: moonEnu.altDeg,
    color: '#ece6da',
    mag: moonIllum.mag,
    phaseFraction: moonIllum.phase_fraction,
  });

  // Naked-eye planets
  for (const p of OBSERVED_PLANETS) {
    const vec = Astronomy.GeoVector(p.body, time, true);
    const dir = toSceneVec(vec);
    const planetEnu = worldDirToLocalEnu(dir, enu);
    const illum = Astronomy.Illumination(p.body, time);
    out.push({
      id: p.id,
      name: p.name,
      kind: 'planet',
      sceneDir: dir,
      localDir: planetEnu.localDir,
      azDeg: planetEnu.azDeg,
      altDeg: planetEnu.altDeg,
      color: p.color,
      mag: illum.mag,
    });
  }

  return out;
}

// Andromeda Galaxy (M31 · NGC 224) J2000 equatorial coordinates: RA 00h 42m 44.3s, Dec +41° 16' 09"
const ANDROMEDA_RA_RAD = 0.71231 * 15 * DEG;
const ANDROMEDA_DEC_RAD = 41.2688 * DEG;
// Aligns /textures/galaxies/andromeda.jpg (+7° major axis) to real-sky PA = 35° E of N,
// keeping NW dust lanes & M110 on the NW near side and M32 on the SE far side.
const ANDROMEDA_IMG_ROT_RAD = THREE.MathUtils.degToRad(118);

export interface AndromedaSkyFrame {
  sceneDir: THREE.Vector3;
  localDir: THREE.Vector3;
  altDeg: number;
  azDeg: number;
  localBasisQuat: THREE.Quaternion;
}

const _m31BasisMat = new THREE.Matrix4();

export function computeAndromedaSkyFrame(enu: LocalEnuFrame): AndromedaSkyFrame {
  const cosD = Math.cos(ANDROMEDA_DEC_RAD);
  const sinD = Math.sin(ANDROMEDA_DEC_RAD);
  const cosA = Math.cos(ANDROMEDA_RA_RAD);
  const sinA = Math.sin(ANDROMEDA_RA_RAD);

  const rSceneRaw = eqjToScene({ x: cosD * cosA, y: cosD * sinA, z: sinD });
  const nSceneRaw = eqjToScene({ x: -sinD * cosA, y: -sinD * sinA, z: cosD });
  const eSceneRaw = eqjToScene({ x: -sinA, y: cosA, z: 0 });

  const sceneDir = new THREE.Vector3(rSceneRaw.x, rSceneRaw.y, rSceneRaw.z).normalize();
  const nScene = new THREE.Vector3(nSceneRaw.x, nSceneRaw.y, nSceneRaw.z).normalize();
  const eScene = new THREE.Vector3(eSceneRaw.x, eSceneRaw.y, eSceneRaw.z).normalize();

  const invEnu = enu.basisQuat.clone().invert();
  const localDir = sceneDir.clone().applyQuaternion(invEnu).normalize();
  const nLocal = nScene.applyQuaternion(invEnu).normalize();
  const eLocal = eScene.applyQuaternion(invEnu).normalize();

  // Right-handed observer-facing plane (+Z toward observer = -localDir, +X = West, +Y = North)
  const skyX = eLocal.clone().negate().normalize();
  const skyY = nLocal;
  const axZ = localDir.clone().negate();

  const cRot = Math.cos(ANDROMEDA_IMG_ROT_RAD);
  const sRot = Math.sin(ANDROMEDA_IMG_ROT_RAD);
  const axX = new THREE.Vector3().addScaledVector(skyX, cRot).addScaledVector(skyY, sRot).normalize();
  const axY = new THREE.Vector3().addScaledVector(skyX, -sRot).addScaledVector(skyY, cRot).normalize();

  _m31BasisMat.makeBasis(axX, axY, axZ);
  const localBasisQuat = new THREE.Quaternion().setFromRotationMatrix(_m31BasisMat);

  const altDeg = Math.asin(THREE.MathUtils.clamp(localDir.y, -1, 1)) * RAD;
  const azDeg = ((Math.atan2(localDir.x, -localDir.z) * RAD) + 360) % 360;

  return { sceneDir, localDir, altDeg, azDeg, localBasisQuat };
}
