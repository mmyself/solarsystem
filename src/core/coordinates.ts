import * as THREE from 'three';

export interface Vec3D {
  x: number;
  y: number;
  z: number;
}

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;
export const TAU = Math.PI * 2;

export const AU_KM = 149_597_870.7;
export const SUN_RADIUS_KM = 695_700;
export const SUN_SCENE_RADIUS = 5;
export const KM_PER_UNIT = SUN_RADIUS_KM / SUN_SCENE_RADIUS; // 139,140 km per unit
export const AU_UNITS = AU_KM / KM_PER_UNIT; // ~1075.16 units per AU
export const LIGHT_SPEED_KMS = 299_792.458;
export const LY_AU = 63_241.077;
export const PC_LY = 3.261563777;
export const DAY_MS = 86_400_000;

export const ScaleDomain = {
  Planet: 'planet',
  SolarSystem: 'solar-system',
  NearbyStars: 'nearby-stars',
  MilkyWay: 'milky-way',
  Intergalactic: 'intergalactic',
} as const;
export type ScaleDomain = (typeof ScaleDomain)[keyof typeof ScaleDomain];

export function vec3d(x = 0, y = 0, z = 0): Vec3D {
  return { x, y, z };
}

export function add3D(a: Vec3D, b: Vec3D, out: Vec3D = { x: 0, y: 0, z: 0 }): Vec3D {
  out.x = a.x + b.x;
  out.y = a.y + b.y;
  out.z = a.z + b.z;
  return out;
}

export function sub3D(a: Vec3D, b: Vec3D, out: Vec3D = { x: 0, y: 0, z: 0 }): Vec3D {
  out.x = a.x - b.x;
  out.y = a.y - b.y;
  out.z = a.z - b.z;
  return out;
}

export function scale3D(a: Vec3D, s: number, out: Vec3D = { x: 0, y: 0, z: 0 }): Vec3D {
  out.x = a.x * s;
  out.y = a.y * s;
  out.z = a.z * s;
  return out;
}

export function len3D(a: Vec3D): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function dist3D(a: Vec3D, b: Vec3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function normalize3D(a: Vec3D, out: Vec3D = { x: 0, y: 0, z: 0 }): Vec3D {
  const l = len3D(a);
  if (l === 0) {
    out.x = 0;
    out.y = 1;
    out.z = 0;
    return out;
  }
  out.x = a.x / l;
  out.y = a.y / l;
  out.z = a.z / l;
  return out;
}

export function lerp3D(a: Vec3D, b: Vec3D, t: number, out: Vec3D = { x: 0, y: 0, z: 0 }): Vec3D {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

export function toThree(v: Vec3D, target = new THREE.Vector3()): THREE.Vector3 {
  return target.set(v.x, v.y, v.z);
}

export function geoLerp(a: number, b: number, t: number): number {
  if (a <= 0 || b <= 0) return a + (b - a) * t;
  return a * Math.pow(b / a, t);
}

export function formatLightTime(seconds: number): string {
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  if (seconds < 60) return `${seconds.toFixed(1).replace('.', ',')} s`;
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return `${mins} Min. ${secs.toString().padStart(2, '0')} s`;
  }
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  return `${hrs} Std. ${mins.toString().padStart(2, '0')} Min.`;
}

export function formatDistanceKm(km: number): string {
  if (km < 1_000_000) {
    return `${Math.round(km).toLocaleString('de-DE')} km`;
  }
  if (km < 1_000_000_000) {
    return `${(km / 1_000_000).toFixed(1).replace('.', ',')} Mio. km`;
  }
  return `${(km / 1_000_000_000).toFixed(2).replace('.', ',')} Mrd. km`;
}
