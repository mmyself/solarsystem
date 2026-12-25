import * as THREE from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  clamp,
  exp,
  float,
  instancedBufferAttribute,
  length,
  max,
  modelViewMatrix,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { NebulaKind } from '../data/nebulaeData.ts';
import { attachUniforms } from './tslHelpers.ts';

/**
 * Computes a deterministic normalized 3D depth offset along the Sol-to-nebula axis
 * (in [-0.55, +0.55], multiplied by visualSize) based on astrophysical morphology.
 */
export function computeNebulaPuffDepth(
  kind: NebulaKind,
  nx: number,
  ny: number,
  luma: number,
  rnd: () => number
): number {
  const r = Math.hypot(nx, ny);
  let z = 0;

  if (kind === 'planetary') {
    if (r >= 0.24) {
      const shell = Math.sqrt(Math.max(0.02, 0.88 - r * r * 0.88)) * 0.26;
      const u = rnd() * 2 - 1;
      z = Math.sign(u) * Math.pow(Math.abs(u), 0.55) * shell + (rnd() - 0.5) * 0.08;
    } else {
      z = (rnd() - 0.5) * 0.42;
    }
  } else if (kind === 'supernova') {
    const shell = Math.sqrt(Math.max(0.02, 0.92 - r * r * 0.92)) * 0.30;
    const u = rnd() * 2 - 1;
    z = Math.sign(u) * Math.pow(Math.abs(u), 0.5) * shell + (rnd() - 0.5) * 0.10;
  } else if (kind === 'emission') {
    const wave = Math.sin(nx * 4.2 + ny * 2.7) * 0.14 + Math.cos(ny * 5.1 - nx * 3.1) * 0.10;
    const blister = (luma - 0.35) * 0.18;
    const scatter = (rnd() - 0.5) * (0.42 * (1 - r * 0.45));
    z = wave + blister + scatter;
  } else {
    z = Math.sin(nx * 3.5 - ny * 3.0) * 0.12 + (rnd() - 0.5) * 0.36;
  }

  return Math.max(-0.55, Math.min(0.55, z));
}

export interface NebulaVolumeInstancedBuffers {
  positions: THREE.InstancedBufferAttribute;
  colors: THREE.InstancedBufferAttribute;
  sizes: THREE.InstancedBufferAttribute;
  alphas: THREE.InstancedBufferAttribute;
}

export function createNebulaVolumeMaterial(
  opts?: { opacity?: number },
  buffers?: NebulaVolumeInstancedBuffers
) {
  const uViewportHeight = uniform(1080);
  const uOpacity = uniform(opts?.opacity ?? 0.65);

  const mat = new SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  mat.sizeAttenuation = true;

  if (buffers) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aPos: any = instancedBufferAttribute(buffers.positions, 'vec3');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aColor: any = instancedBufferAttribute(buffers.colors, 'vec3');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aSize: any = instancedBufferAttribute(buffers.sizes, 'float');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aAlpha: any = instancedBufferAttribute(buffers.alphas, 'float');

    const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
    const dist = max(mvPos.z.negate(), float(0.1));
    const nearFade = smoothstep(0.6, 5.5, dist);

    mat.positionNode = aPos;
    mat.scaleNode = vec2(aSize, aSize);

    const outNode = Fn(() => {
      const r = length(uv().sub(vec2(0.5)).mul(2.0));
      If(r.greaterThan(1.0), () => {
        Discard();
      });
      const puff = exp(r.mul(r).mul(-2.9)).mul(float(1.0).sub(smoothstep(0.05, 1.0, r)));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const alpha: any = clamp(puff.mul(aAlpha).mul(nearFade).mul(uOpacity), 0.0, 1.0);
      If(alpha.lessThan(0.004), () => {
        Discard();
      });
      return vec4(vec3(aColor).mul(alpha), alpha);
    })();
    mat.colorNode = outNode.rgb;
    mat.opacityNode = outNode.a;
  }

  return attachUniforms(mat, {
    uViewportHeight,
    uOpacity,
  });
}
