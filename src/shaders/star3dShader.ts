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
  log,
  max,
  mix,
  modelViewMatrix,
  pow,
  select,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { attachUniforms, createPixelScaledSpriteScale } from './tslHelpers.ts';

export interface Star3DInstancedBuffers {
  positions: THREE.InstancedBufferAttribute;
  absMags: THREE.InstancedBufferAttribute;
  colors: THREE.InstancedBufferAttribute;
}

export function createStar3DMaterial(buffers?: Star3DInstancedBuffers) {
  const uPixelRatio = uniform(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2));
  const uSizeScale = uniform(1.0);
  const uOpacity = uniform(1.0);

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
    const aAbsMag: any = instancedBufferAttribute(buffers.absMags, 'float');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aColor: any = instancedBufferAttribute(buffers.colors, 'vec3');

    const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
    const distLy = max(float(0.05), length(mvPos.xyz));
    const distPc = distLy.div(3.261563777);
    const effDistPc = select(
      distPc.lessThan(150.0),
      distPc,
      float(150.0).add(pow(max(distPc.sub(150.0), float(0.001)), 0.62).mul(4.5))
    );
    const appMag = float(aAbsMag).add(log(max(effDistPc, float(0.0005)).div(10.0)).mul(5.0 / 2.302585));
    const normMag = clamp(float(7.8).sub(appMag).div(9.4), 0.0, 1.0);
    const brightness = mix(float(0.42), float(1.72), pow(normMag, 1.15));
    const baseSize = mix(float(2.1), float(11.5), pow(normMag, 1.65));
    const nearBoost = float(1.0).sub(smoothstep(2.0, 30.0, distLy)).mul(5.0);
    const pxSize = clamp(baseSize.add(nearBoost).mul(uPixelRatio).mul(uSizeScale), 2.0, 18.0);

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
  });
}
