import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  clamp,
  cos,
  dot,
  exp,
  float,
  fract,
  instancedBufferAttribute,
  length,
  mix,
  pow,
  sin,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { attachUniforms, createPixelScaledSpriteScale } from './tslHelpers.ts';

export interface StarfieldInstancedBuffers {
  positions: THREE.InstancedBufferAttribute;
  mags: THREE.InstancedBufferAttribute;
  colors: THREE.InstancedBufferAttribute;
}

export function createStarfieldMaterial(buffers?: StarfieldInstancedBuffers) {
  const uPixelRatio = uniform(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2));
  const uSizeScale = uniform(1.0);
  const uOpacity = uniform(1.0);
  const uFaintFloor = uniform(0.36);
  const uTime = uniform(0.0);
  const uTwinkle = uniform(0.0);

  const mat = new SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  mat.sizeAttenuation = false;

  if (buffers) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aPos: any = instancedBufferAttribute(buffers.positions, 'vec3');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aMag: any = instancedBufferAttribute(buffers.mags, 'float');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aColor: any = instancedBufferAttribute(buffers.colors, 'vec3');

    const normMag = clamp(float(7.2).sub(aMag).div(8.7), 0.0, 1.0);
    const seed = fract(sin(dot(aPos, vec3(0.0127, 0.0311, 0.0193))).mul(43758.5453));
    const wave = sin(uTime.mul(float(2.6).add(seed.mul(4.2))).add(seed.mul(62.83)))
      .mul(0.65)
      .add(cos(uTime.mul(float(4.1).add(seed.mul(3.3))).sub(seed.mul(31.4))).mul(0.35));
    const glint = mix(float(1.0), float(0.72).add(float(0.5).add(wave.mul(0.5)).mul(0.42)), uTwinkle);
    const brightness = mix(uFaintFloor, float(1.75), pow(normMag, 1.25)).mul(glint);
    const baseSize = mix(float(2.0), float(9.2), pow(normMag, 1.65));
    const pxSize = clamp(baseSize.mul(uPixelRatio).mul(uSizeScale), 1.9, 13.5);

    mat.positionNode = aPos;
    mat.scaleNode = createPixelScaledSpriteScale(pxSize);

    const outNode = Fn(() => {
      const r = length(uv().sub(vec2(0.5)).mul(2.0));
      If(r.greaterThan(1.0), () => {
        Discard();
      });
      const coreExp = mix(float(3.8), float(6.2), normMag);
      const core = exp(r.mul(r).negate().mul(coreExp));
      const halo = pow(float(1.0).sub(r).max(0.0), 2.2).mul(float(0.24).add(normMag.mul(0.48)));
      const alpha = clamp(core.mul(1.25).add(halo).mul(brightness).mul(uOpacity), 0.0, 1.0);
      const whiteHot = pow(core, 2.4).mul(0.42);
      const col = mix(vec3(aColor), vec3(1.0), whiteHot).mul(float(1.0).add(brightness.mul(0.55)));
      return vec4(col, alpha);
    })();
    mat.colorNode = outNode.rgb;
    mat.opacityNode = outNode.a;
  }

  return attachUniforms(mat, {
    uPixelRatio,
    uSizeScale,
    uOpacity,
    uFaintFloor,
    uTime,
    uTwinkle,
  });
}

/** Approximates Planckian star RGB color from B-V color index. */
export function bvToRgb(bv: number): [number, number, number] {
  const t = Math.max(-0.4, Math.min(2.0, bv));
  let r = 1, g = 1, b = 1;

  if (t < 0.0) {
    const k = (t + 0.4) / 0.4;
    r = 0.36 + 0.32 * k;
    g = 0.64 + 0.21 * k;
    b = 1.0;
  } else if (t < 0.35) {
    const k = t / 0.35;
    r = 0.68 + 0.29 * k;
    g = 0.85 + 0.12 * k;
    b = 1.0;
  } else if (t < 0.80) {
    const k = (t - 0.35) / 0.45;
    r = 0.97 + 0.03 * k;
    g = 0.97 - 0.11 * k;
    b = 1.0 - 0.46 * k;
  } else if (t < 1.35) {
    const k = (t - 0.80) / 0.55;
    r = 1.0;
    g = 0.86 - 0.26 * k;
    b = 0.54 - 0.32 * k;
  } else {
    const k = (t - 1.35) / 0.65;
    r = 1.0;
    g = 0.60 - 0.24 * k;
    b = 0.22 - 0.10 * k;
  }

  return [r, g, b];
}
