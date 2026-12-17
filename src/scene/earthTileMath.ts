const DEG_TO_RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const MAX_MERCATOR_LAT = 84.5;

export interface TileCoordKey {
  z: number;
  x: number;
  y: number;
  key: string;
  distSq: number;
}

/**
 * Maps geocentric/spherical (latRad, lonRad) onto Three.js SphereGeometry local coordinates
 * (Prime Meridian 0° -> +X, 90°E -> -Z, North Pole -> +Y).
 */
export function latLonToSphereLocal(
  latRad: number,
  lonRad: number,
  radius = 1
): [number, number, number] {
  const cosLat = Math.cos(latRad);
  return [
    radius * cosLat * Math.cos(lonRad),
    radius * Math.sin(latRad),
    -radius * cosLat * Math.sin(lonRad),
  ];
}

/**
 * Maps (latRad, lonRad) onto equirectangular Earth texture UV matching SphereGeometry
 * (u = 0.5 at 0° longitude, v = 1.0 at North Pole).
 */
export function latLonToEarthUv(latRad: number, lonRad: number): [number, number] {
  return [0.5 + lonRad / TAU, 0.5 + latRad / Math.PI];
}

/** Converts fractional Web-Mercator (z, x, y) into geographic radians. */
export function tileXYToLatLon(
  z: number,
  x: number,
  y: number
): { latRad: number; lonRad: number } {
  const n = Math.pow(2, z);
  const lonRad = (x / n) * TAU - Math.PI;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  return { latRad, lonRad };
}

/** Converts (latDeg, lonDeg) into integer Web-Mercator tile indices at zoom z. */
export function latLonToTileXY(
  latDeg: number,
  lonDeg: number,
  z: number
): { x: number; y: number } {
  const n = Math.pow(2, z);
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, latDeg));
  const latRad = clampedLat * DEG_TO_RAD;
  const wrappedLon = ((((lonDeg + 180) % 360) + 360) % 360) - 180;
  const x = Math.min(n - 1, Math.max(0, Math.floor(((wrappedLon + 180) / 360) * n)));
  const mercY =
    (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) * 0.5;
  const y = Math.min(n - 1, Math.max(0, Math.floor(mercY * n)));
  return { x, y };
}

/** Encodes Web-Mercator (z, x, y) into a Bing Maps quadkey string ('0'..'3'). */
export function tileXYToQuadkey(z: number, x: number, y: number): string {
  let key = '';
  for (let i = z; i > 0; i--) {
    let digit = 0;
    const mask = 1 << (i - 1);
    if ((x & mask) !== 0) digit += 1;
    if ((y & mask) !== 0) digit += 2;
    key += String(digit);
  }
  return key;
}

/** Decodes AWS Mapzen Terrarium RGB (0..255) into meters above sea level. */
export function decodeTerrariumMeters(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Selects visible Web-Mercator tiles centered on the sub-satellite point, sorted closest-first,
 * wrapping cleanly across the ±180° antimeridian.
 */
export function selectVisibleTileKeys(
  subLatDeg: number,
  subLonDeg: number,
  z: number,
  halfSpanTiles: number
): TileCoordKey[] {
  const n = Math.pow(2, z);
  const center = latLonToTileXY(subLatDeg, subLonDeg, z);
  const out: TileCoordKey[] = [];
  const seen = new Set<string>();

  for (let dy = -halfSpanTiles; dy <= halfSpanTiles; dy++) {
    const ty = center.y + dy;
    if (ty < 0 || ty >= n) continue;
    for (let dx = -halfSpanTiles; dx <= halfSpanTiles; dx++) {
      const tx = ((center.x + dx) % n + n) % n;
      const key = `${z}/${tx}/${ty}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        z,
        x: tx,
        y: ty,
        key,
        distSq: dx * dx + dy * dy,
      });
    }
  }

  out.sort((a, b) => a.distSq - b.distSq);
  return out;
}

export const EARTH_MEAN_RADIUS_KM = 6371;

export interface CameraEarthFocus {
  latDeg: number;
  lonDeg: number;
  effectiveAltKm: number;
}

/**
 * Inverse of latLonToSphereLocal: converts Earth-local Cartesian coordinates
 * (0° -> +X, 90°E -> -Z, North Pole -> +Y) into geocentric degrees.
 */
export function sphereLocalToLatLon(x: number, y: number, z: number): { latDeg: number; lonDeg: number } {
  const r = Math.hypot(x, y, z);
  if (!(r > 0)) return { latDeg: 0, lonDeg: 0 };
  const latRad = Math.asin(Math.max(-1, Math.min(1, y / r)));
  const lonRad = Math.atan2(-z, x);
  return {
    latDeg: latRad / DEG_TO_RAD,
    lonDeg: lonRad / DEG_TO_RAD,
  };
}

/**
 * Computes the tile-streaming focus (lat/lon + effective altitude) from a camera position
 * and look direction expressed in Earth-local unit-sphere coordinates.
 * Follows where the user looks across Earth instead of staying locked to the ISS nadir.
 */
export function computeCameraEarthTileFocus(
  camLocalPos: readonly [number, number, number],
  camLocalDir: readonly [number, number, number],
  fallbackLatDeg: number,
  fallbackLonDeg: number
): CameraEarthFocus {
  const [px, py, pz] = camLocalPos;
  const [dxRaw, dyRaw, dzRaw] = camLocalDir;
  const r2 = px * px + py * py + pz * pz;
  const r = Math.sqrt(r2);
  if (!Number.isFinite(r) || r <= 1.0001) {
    return { latDeg: fallbackLatDeg, lonDeg: fallbackLonDeg, effectiveAltKm: 420 };
  }

  const nadirAltKm = (r - 1) * EARTH_MEAN_RADIUS_KM;
  const nx = px / r;
  const ny = py / r;
  const nz = pz / r;
  const nadirCoords = sphereLocalToLatLon(nx, ny, nz);

  const dirLen = Math.hypot(dxRaw, dyRaw, dzRaw);
  if (!(dirLen > 1e-8)) {
    return { ...nadirCoords, effectiveAltKm: nadirAltKm };
  }
  const dx = dxRaw / dirLen;
  const dy = dyRaw / dirLen;
  const dz = dzRaw / dirLen;

  const b = px * dx + py * dy + pz * dz;
  if (b >= -0.02) {
    // Looking sideways or away from Earth -> center high-res tiles under camera nadir
    return { ...nadirCoords, effectiveAltKm: nadirAltKm };
  }

  const c = r2 - 1;
  const disc = b * b - c;

  let hx: number;
  let hy: number;
  let hz: number;
  let tSlant: number;
  if (disc >= 0) {
    tSlant = Math.max(r - 1, -b - Math.sqrt(disc));
    hx = px + tSlant * dx;
    hy = py + tSlant * dy;
    hz = pz + tSlant * dz;
  } else {
    tSlant = Math.max(r - 1, -b);
    hx = px - b * dx;
    hy = py - b * dy;
    hz = pz - b * dz;
  }

  const hLen = Math.hypot(hx, hy, hz);
  if (!(hLen > 1e-8)) {
    return { ...nadirCoords, effectiveAltKm: nadirAltKm };
  }
  hx /= hLen;
  hy /= hLen;
  hz /= hLen;

  // Clamp grazing/above-limb focus slightly inward from the visible horizon so rings cover foreground Earth
  const horizonAng = Math.acos(Math.max(-1, Math.min(1, 1 / r)));
  const maxFocusAng = Math.max(0.05, horizonAng * 0.78);
  const cosAng = Math.max(-1, Math.min(1, nx * hx + ny * hy + nz * hz));
  const ang = Math.acos(cosAng);

  if (ang > maxFocusAng && ang > 1e-5) {
    const tClamp = maxFocusAng / ang;
    const sinAng = Math.sin(ang);
    const w0 = Math.sin((1 - tClamp) * ang) / sinAng;
    const w1 = Math.sin(tClamp * ang) / sinAng;
    hx = nx * w0 + hx * w1;
    hy = ny * w0 + hy * w1;
    hz = nz * w0 + hz * w1;
  }

  const focusCoords = sphereLocalToLatLon(hx, hy, hz);
  const slantAltKm = tSlant * EARTH_MEAN_RADIUS_KM;
  const effectiveAltKm = nadirAltKm + (Math.min(slantAltKm, nadirAltKm * 1.65) - nadirAltKm) * 0.45;
  return {
    latDeg: focusCoords.latDeg,
    lonDeg: focusCoords.lonDeg,
    effectiveAltKm,
  };
}
