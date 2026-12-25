import * as THREE from 'three';
import type { TextureNode } from 'three/webgpu';
import { SpriteNodeMaterial, MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  cameraPosition,
  cameraProjectionMatrix,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  mix,
  normalWorld,
  positionWorld,
  pow,
  screenSize,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

export type UniformSlot<T> = { value: T };

/**
 * NodeMaterial subtype carrying a `.uniforms` dictionary of TSL UniformNode/TextureNode
 * references so existing scene code (`mat.uniforms.uFoo.value = ...`) continues to work
 * seamlessly across both WebGPU (WGSL) and WebGL2 fallback (GLSL).
 */
export type TslMaterialWithUniforms<
  TMat extends THREE.Material,
  TUniforms extends Record<string, UniformSlot<any>> = Record<string, UniformSlot<any>>,
> = TMat & { uniforms: TUniforms };

export function attachUniforms<
  TMat extends THREE.Material,
  TUniforms extends Record<string, UniformSlot<any>>,
>(mat: TMat, uniforms: TUniforms): TslMaterialWithUniforms<TMat, TUniforms> {
  const out = mat as TslMaterialWithUniforms<TMat, TUniforms>;
  out.uniforms = uniforms;
  return out;
}

/** Creates a 1x1 white or black DataTexture placeholder for swappable TextureNodes. */
export function makePlaceholderTexture(r = 255, g = 255, b = 255, a = 255): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createSwappableTextureNode(initial?: THREE.Texture | null): TextureNode {
  const node = texture(initial ?? makePlaceholderTexture(255, 255, 255, 255));
  // Prevent Three.js TSL TextureNode UUID merging from aliasing distinct swappable slots.
  node.mergeable = false;
  return node;
}

// ---------- Reusable TSL Noise & Math Helpers ----------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tslHash21 = Fn(([p]: [any]) => {
  const q = fract(vec2(p).mul(vec2(123.34, 456.21)));
  const d = q.add(dot(q, q.add(45.32)));
  return fract(d.x.mul(d.y));
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tslHash31 = Fn(([p]: [any]) => {
  let q = fract(vec3(p).mul(0.1031));
  q = q.add(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tslNoise2D = Fn(([p]: [any]) => {
  const pv = vec2(p);
  const i = floor(pv);
  const f = fract(pv);
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
  const a = tslHash21(i);
  const b = tslHash21(i.add(vec2(1.0, 0.0)));
  const c = tslHash21(i.add(vec2(0.0, 1.0)));
  const d = tslHash21(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tslNoise3D = Fn(([p]: [any]) => {
  const pv = vec3(p);
  const i = floor(pv);
  const f = fract(pv);
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
  const n000 = tslHash31(i);
  const n100 = tslHash31(i.add(vec3(1.0, 0.0, 0.0)));
  const n010 = tslHash31(i.add(vec3(0.0, 1.0, 0.0)));
  const n110 = tslHash31(i.add(vec3(1.0, 1.0, 0.0)));
  const n001 = tslHash31(i.add(vec3(0.0, 0.0, 1.0)));
  const n101 = tslHash31(i.add(vec3(1.0, 0.0, 1.0)));
  const n011 = tslHash31(i.add(vec3(0.0, 1.0, 1.0)));
  const n111 = tslHash31(i.add(vec3(1.0, 1.0, 1.0)));
  const nx00 = mix(n000, n100, u.x);
  const nx10 = mix(n010, n110, u.x);
  const nx01 = mix(n001, n101, u.x);
  const nx11 = mix(n011, n111, u.x);
  const nxy0 = mix(nx00, nx10, u.y);
  const nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tslFbm2D = (p: any, octaves = 4): any => {
  let sum: any = float(0.0);
  let amp: any = float(0.5);
  let cur: any = vec2(p);
  for (let i = 0; i < octaves; i++) {
    sum = sum.add(amp.mul(tslNoise2D(cur)));
    cur = cur.mul(2.03).add(vec2(17.1, 31.7));
    amp = amp.mul(0.5);
  }
  return sum;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tslFbm3D = (p: any, octaves = 4): any => {
  let sum: any = float(0.0);
  let amp: any = float(0.5);
  let cur: any = vec3(p);
  for (let i = 0; i < octaves; i++) {
    sum = sum.add(amp.mul(tslNoise3D(cur)));
    cur = cur.mul(2.04).add(vec3(11.3, 27.1, 19.7));
    amp = amp.mul(0.5);
  }
  return sum;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tslHashSin = Fn(([p, seed]: [any, any]) => {
  return fract(sin(dot(p, seed)).mul(43758.5453));
});

// ---------- WebGPU Variable-Size Point Clouds (gl_PointSize replacement) ----------

/**
 * Converts a desired screen-space pixel diameter into a `SpriteNodeMaterial.scaleNode`
 * value when `sizeAttenuation = false`, matching `gl_PointSize` across FOVs and DPR.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function createPixelScaledSpriteScale(pixelSizeNode: any): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const projY = (cameraProjectionMatrix as any).element(1).element(1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scaleScalar: any = float(pixelSizeNode).mul(2.0).div(screenSize.y.mul(projY).max(1.0));
  return vec2(scaleScalar, scaleScalar);
}

/** Creates an instanced Sprite cloud backed by a `SpriteNodeMaterial` (WebGPU-safe). */
export function createInstancedSpriteCloud(
  count: number,
  material: SpriteNodeMaterial
): THREE.Sprite {
  const sprite = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
  sprite.count = count;
  return sprite;
}

// ---------- Reusable TSL Effect Material Factories ----------

export function createTslGlowSpriteMaterial(opts: {
  color: THREE.ColorRepresentation;
  intensity?: number;
  opacity?: number;
  coreExp?: number;
  haloPower?: number;
  toneMapped?: boolean;
}) {
  const uColor = uniform(new THREE.Color(opts.color));
  const uIntensity = uniform(opts.intensity ?? 1.2);
  const uOpacity = uniform(opts.opacity ?? 1.0);
  const uCoreExp = uniform(opts.coreExp ?? 6.0);
  const uHaloPower = uniform(opts.haloPower ?? 2.2);

  const mat = new SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: opts.toneMapped ?? false,
  });

  const c = uv().sub(vec2(0.5)).mul(2.0);
  const r = length(c);
  const mask = smoothstep(1.0, 0.0, r);
  const core = exp(r.mul(r).negate().mul(uCoreExp));
  const halo = pow(clamp(float(1.0).sub(r), 0.0, 1.0), uHaloPower).mul(0.5);
  const alpha = clamp(core.add(halo).mul(mask).mul(uOpacity), 0.0, 1.0);
  mat.colorNode = uColor.mul(uIntensity).mul(mix(vec3(1.0), vec3(1.35), core));
  mat.opacityNode = alpha;

  return attachUniforms(mat, {
    uColor,
    uIntensity,
    uOpacity,
    uCoreExp,
    uHaloPower,
  });
}

export function createTslFresnelMaterial(opts: {
  color: THREE.ColorRepresentation;
  power?: number;
  intensity?: number;
  opacity?: number;
  side?: THREE.Side;
  blending?: THREE.Blending;
}) {
  const uColor = uniform(new THREE.Color(opts.color));
  const uPower = uniform(opts.power ?? 2.5);
  const uIntensity = uniform(opts.intensity ?? 1.0);
  const uOpacity = uniform(opts.opacity ?? 1.0);

  const mat = new MeshBasicNodeMaterial({
    side: opts.side ?? THREE.FrontSide,
    transparent: true,
    depthWrite: false,
    blending: opts.blending ?? THREE.AdditiveBlending,
  });

  const n = normalWorld.normalize();
  const v = cameraPosition.sub(positionWorld).normalize();
  const f = pow(clamp(float(1.0).sub(abs(dot(n, v))), 0.0, 1.0), uPower);
  const outAlpha = clamp(f.mul(uOpacity), 0.0, 1.0);
  mat.colorNode = uColor.mul(uIntensity).mul(f);
  mat.opacityNode = outAlpha;

  return attachUniforms(mat, {
    uColor,
    uPower,
    uIntensity,
    uOpacity,
  });
}

export function tslColorAlphaOutput(rgb: ReturnType<typeof vec3>, alpha: ReturnType<typeof float>) {
  return vec4(rgb, alpha);
}
