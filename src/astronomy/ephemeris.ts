import * as Astronomy from 'astronomy-engine';
import * as THREE from 'three';
import type { Vec3D } from '../core/coordinates.ts';
import {
  AU_KM,
  DAY_MS,
  DEG,
  LIGHT_SPEED_KMS,
  TAU,
  dist3D,
  formatDistanceKm,
  formatLightTime,
} from '../core/coordinates.ts';
import type { MoonDefinition } from '../data/solarSystemData.ts';
import { PLANETS, SUN_DATA } from '../data/solarSystemData.ts';
import { JPL_MOON_ELEMENTS, propagateEclipticKeplerAU } from './jplEphemeris.ts';

const EPOCH_TIME = Astronomy.MakeTime(new Date(0));
const rotEqjToEcl = Astronomy.Rotation_EQJ_ECL();
const rotGalToEqj = Astronomy.Rotation_GAL_EQJ();
const eclX = Astronomy.RotateVector(rotEqjToEcl, new Astronomy.Vector(1, 0, 0, EPOCH_TIME));
const eclY = Astronomy.RotateVector(rotEqjToEcl, new Astronomy.Vector(0, 1, 0, EPOCH_TIME));
const eclZ = Astronomy.RotateVector(rotEqjToEcl, new Astronomy.Vector(0, 0, 1, EPOCH_TIME));

export function eqjToScene(v: { x: number; y: number; z: number }): Vec3D {
  const x = eclX.x * v.x + eclY.x * v.y + eclZ.x * v.z;
  const y = eclX.y * v.x + eclY.y * v.y + eclZ.y * v.z;
  const z = eclX.z * v.x + eclY.z * v.y + eclZ.z * v.z;
  return { x, y: z, z: -y };
}

function eqjDirToThree(x: number, y: number, z: number): THREE.Vector3 {
  const s = eqjToScene({ x, y, z });
  return new THREE.Vector3(s.x, s.y, s.z);
}

/**
 * Computes the Matrix4 transforming Galactic coordinates (local -X = Galactic Center,
 * +Y = North Galactic Pole, +Z = l=90°) into Scene coordinates (Ecliptic J2000).
 */
export function getGalacticToSceneMatrix(): THREE.Matrix4 {
  // In Astronomy.Rotation_GAL_EQJ, source GAL axes are:
  // +X = (l=0, b=0) Galactic Center, +Y = (l=90, b=0), +Z = (b=+90) NGP.
  const t = Astronomy.MakeTime(new Date(0));
  const gcEqj = Astronomy.RotateVector(rotGalToEqj, new Astronomy.Vector(1, 0, 0, t));
  const l90Eqj = Astronomy.RotateVector(rotGalToEqj, new Astronomy.Vector(0, 1, 0, t));
  const ngpEqj = Astronomy.RotateVector(rotGalToEqj, new Astronomy.Vector(0, 0, 1, t));

  const gc = eqjDirToThree(gcEqj.x, gcEqj.y, gcEqj.z).normalize();
  const l90 = eqjDirToThree(l90Eqj.x, l90Eqj.y, l90Eqj.z).normalize();
  const ngp = eqjDirToThree(ngpEqj.x, ngpEqj.y, ngpEqj.z).normalize();

  // Panorama texture (eso0932a) has Galactic Center at center (u=0.5 -> local -X after X-flip),
  // NGP at top (+Y), and l=+90° at +Z.
  return new THREE.Matrix4().makeBasis(gc.negate(), ngp, l90);
}

export interface PlanetEphemeris {
  posAU: Vec3D;
  distAU: number;
  equatorQuaternion: THREE.Quaternion;
  bodyQuaternion: THREE.Quaternion;
}

const _basis = new THREE.Matrix4();

export function getPlanetEphemeris(body: Astronomy.Body, date: Date): PlanetEphemeris {
  const time = Astronomy.MakeTime(date);
  const helio = Astronomy.HelioVector(body, time);
  const posAU = eqjToScene(helio);
  const distAU = Math.hypot(posAU.x, posAU.y, posAU.z);

  const axis = Astronomy.RotationAxis(body, time);
  const ra = axis.ra * 15 * DEG; // axis.ra is in sidereal hours (0..24)
  const W = axis.spin * DEG;

  // IAU WGCCRE 2015 frame in EQJ:
  // n = North pole unit vector
  // q = Ascending node of planet equator on ICRF equator = (-sin(ra), cos(ra), 0)
  // p = n × q (90° East of ascending node along planet equator)
  const nx = axis.north.x;
  const ny = axis.north.y;
  const nz = axis.north.z;
  const qx = -Math.sin(ra);
  const qy = Math.cos(ra);
  const qz = 0;
  const px = ny * qz - nz * qy;
  const py = nz * qx - nx * qz;
  const pz = nx * qy - ny * qx;

  const cosW = Math.cos(W);
  const sinW = Math.sin(W);

  // Prime meridian (0° lon -> SphereGeometry local +X at u=0.5)
  const mx = cosW * qx + sinW * px;
  const my = cosW * qy + sinW * py;
  const mz = cosW * qz + sinW * pz;

  // 90° East (SphereGeometry local -Z at u=0.75) -> local +Z = -e
  const ex = -sinW * qx + cosW * px;
  const ey = -sinW * qy + cosW * py;
  const ez = -sinW * qz + cosW * pz;

  const xAxis = eqjDirToThree(mx, my, mz).normalize();
  const yAxis = eqjDirToThree(nx, ny, nz).normalize();
  const zAxis = eqjDirToThree(-ex, -ey, -ez).normalize();

  _basis.makeBasis(xAxis, yAxis, zAxis);
  const bodyQuaternion = new THREE.Quaternion().setFromRotationMatrix(_basis);

  // Non-spinning equatorial frame (for rings & equatorial satellites)
  const qAxis = eqjDirToThree(qx, qy, qz).normalize();
  const negPAxis = eqjDirToThree(-px, -py, -pz).normalize();
  _basis.makeBasis(qAxis, yAxis, negPAxis);
  const equatorQuaternion = new THREE.Quaternion().setFromRotationMatrix(_basis);

  return { posAU, distAU, equatorQuaternion, bodyQuaternion };
}

export function getMoonPositionAU(date: Date): Vec3D {
  const time = Astronomy.MakeTime(date);
  return eqjToScene(Astronomy.GeoMoon(time));
}

export function getGalileanMoonsAU(date: Date): Record<'io' | 'europa' | 'ganymede' | 'callisto', Vec3D> {
  const time = Astronomy.MakeTime(date);
  const jm = Astronomy.JupiterMoons(time);
  return {
    io: eqjToScene(jm.io),
    europa: eqjToScene(jm.europa),
    ganymede: eqjToScene(jm.ganymede),
    callisto: eqjToScene(jm.callisto),
  };
}

export function getPlutoPositionAU(date: Date): Vec3D {
  const time = Astronomy.MakeTime(date);
  return eqjToScene(Astronomy.HelioVector(Astronomy.Body.Pluto, time));
}

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

/**
 * Returns moon offset relative to parent planet in AU, expressed in scene coordinates.
 * Uses exact NASA JPL HORIZONS 2027-01-01 ICRF ecliptic osculating elements for all 9
 * non-Galilean major moons (Phobos, Deimos, Mimas, Enceladus, Titan, Iapetus, Miranda,
 * Titania, Triton), falling back to the parent equatorial plane for any unknown moon id.
 */
export function getKeplerMoonOffsetAU(
  moon: MoonDefinition,
  date: Date,
  parentEquatorQuat: THREE.Quaternion
): Vec3D {
  const jplEl = JPL_MOON_ELEMENTS[moon.id];
  if (jplEl) {
    return propagateEclipticKeplerAU(jplEl, date).posAU;
  }

  const days = (date.getTime() - J2000_MS) / DAY_MS;
  const meanMotion = TAU / moon.orbitalDays; // negative if retrograde
  let M = (moon.initialMeanAnomalyDeg * DEG + meanMotion * days) % TAU;
  if (M < 0) M += TAU;

  const e = moon.eccentricity;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 4; k++) {
    E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  }

  const aAU = moon.realSemiMajorKm / AU_KM;
  const bAU = aAU * Math.sqrt(1 - e * e);
  const xOrb = aAU * (Math.cos(E) - e);
  const zOrb = -bAU * Math.sin(E);

  const inc = moon.inclinationDeg * DEG;
  const node = moon.ascendingNodeDeg * DEG;

  // Apply inclination around ascending node in parent's XZ equatorial plane
  const v = new THREE.Vector3(xOrb, 0, zOrb);
  v.applyAxisAngle(new THREE.Vector3(1, 0, 0), inc);
  v.applyAxisAngle(new THREE.Vector3(0, 1, 0), node);
  v.applyQuaternion(parentEquatorQuat);

  return { x: v.x, y: v.y, z: v.z };
}

export function getOrbitPointsAU(body: Astronomy.Body, centerDate: Date, segments = 256): Vec3D[] {
  const planet = PLANETS.find((p) => p.body === body);
  const periodDays = planet ? planet.orbitalDays : 365.25;
  const pts: Vec3D[] = [];
  const startMs = centerDate.getTime() - periodDays * DAY_MS;

  for (let i = 0; i <= segments; i++) {
    const t = new Date(startMs + (i / segments) * periodDays * DAY_MS);
    const vec = Astronomy.HelioVector(body, Astronomy.MakeTime(t));
    pts.push(eqjToScene(vec));
  }
  return pts;
}

export interface LiveBodyInfo {
  id: string;
  name: string;
  subtitle: string;
  liveMetrics: Array<[string, string]>;
  staticFacts: Array<[string, string]>;
}

export function getBodyLiveInfo(id: string, date: Date): LiveBodyInfo | null {
  const time = Astronomy.MakeTime(date);
  const earthHelio = eqjToScene(Astronomy.HelioVector(Astronomy.Body.Earth, time));

  if (id === 'sun') {
    const distEarthAU = Math.hypot(earthHelio.x, earthHelio.y, earthHelio.z);
    const distEarthKm = distEarthAU * AU_KM;
    return {
      id: 'sun',
      name: SUN_DATA.name,
      subtitle: 'Zentralstern des Sonnensystems',
      liveMetrics: [
        ['Abstand zur Erde', `${distEarthAU.toFixed(4).replace('.', ',')} AE (${formatDistanceKm(distEarthKm)})`],
        ['Lichtlaufzeit zur Erde', formatLightTime(distEarthKm / LIGHT_SPEED_KMS)],
      ],
      staticFacts: Object.entries(SUN_DATA.facts),
    };
  }

  const planet = PLANETS.find((p) => p.id === id);
  if (planet) {
    const helio = eqjToScene(Astronomy.HelioVector(planet.body, time));
    const distSunAU = Math.hypot(helio.x, helio.y, helio.z);
    const distSunKm = distSunAU * AU_KM;
    const distEarthAU = dist3D(helio, earthHelio);
    const distEarthKm = distEarthAU * AU_KM;

    const liveMetrics: Array<[string, string]> = [
      ['Sonnenabstand (aktuell)', `${distSunAU.toFixed(3).replace('.', ',')} AE (${formatDistanceKm(distSunKm)})`],
      ['Lichtlaufzeit von Sonne', formatLightTime(distSunKm / LIGHT_SPEED_KMS)],
    ];

    if (planet.id !== 'earth') {
      const illum = Astronomy.Illumination(planet.body, time);
      liveMetrics.push(
        ['Erddistanz (aktuell)', `${distEarthAU.toFixed(3).replace('.', ',')} AE (${formatDistanceKm(distEarthKm)})`],
        ['Lichtlaufzeit zur Erde', formatLightTime(distEarthKm / LIGHT_SPEED_KMS)],
        ['Beleuchtete Phase', `${Math.round(illum.phase_fraction * 100)} %`],
        ['Scheinbare Helligkeit', `${illum.mag.toFixed(2).replace('.', ',')} mag`]
      );
    } else {
      liveMetrics.push(['Lichtlaufzeit zum Mond', '1,28 s']);
    }

    return {
      id: planet.id,
      name: planet.name,
      subtitle: planet.id === 'earth' ? 'Heimatplanet' : 'Planet im Sonnensystem',
      liveMetrics,
      staticFacts: Object.entries(planet.facts),
    };
  }

  for (const p of PLANETS) {
    const moon = p.moons.find((m) => m.id === id);
    if (!moon) continue;

    const eph = getPlanetEphemeris(p.body, date);
    let offsetAU: Vec3D;
    if (moon.source === 'geomoon') {
      offsetAU = getMoonPositionAU(date);
    } else if (moon.source === 'jupitermoons') {
      const jm = getGalileanMoonsAU(date);
      offsetAU = jm[moon.id as keyof typeof jm];
    } else {
      offsetAU = getKeplerMoonOffsetAU(moon, date, eph.equatorQuaternion);
    }

    const parentDistKm = Math.hypot(offsetAU.x, offsetAU.y, offsetAU.z) * AU_KM;
    const worldAU = {
      x: eph.posAU.x + offsetAU.x,
      y: eph.posAU.y + offsetAU.y,
      z: eph.posAU.z + offsetAU.z,
    };
    const distEarthKm = dist3D(worldAU, earthHelio) * AU_KM;
    const liveMetrics: Array<[string, string]> = [
      [`Abstand zu ${p.name}`, formatDistanceKm(parentDistKm)],
      ['Erddistanz (aktuell)', formatDistanceKm(distEarthKm)],
      ['Lichtlaufzeit zur Erde', formatLightTime(distEarthKm / LIGHT_SPEED_KMS)],
    ];
    if (moon.id === 'moon') {
      const illum = Astronomy.Illumination(Astronomy.Body.Moon, time);
      liveMetrics.push(['Mondphase (beleuchtet)', `${Math.round(illum.phase_fraction * 100)} %`]);
    }

    return {
      id: moon.id,
      name: moon.name,
      subtitle: `Mond von ${p.name}`,
      liveMetrics,
      staticFacts: Object.entries(moon.facts),
    };
  }

  return null;
}
