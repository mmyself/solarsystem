import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  frontFacing,
  length,
  max,
  min,
  mix,
  normalWorld,
  normalize,
  positionWorld,
  pow,
  select,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { attachUniforms, createSwappableTextureNode, tslNoise2D } from './tslHelpers.ts';

export interface NebulaPhotoOptions {
  texture: THREE.Texture;
  is3D: boolean;
  layerDepth: number;
  opacityScale?: number;
  seed?: number;
}

export function createNebulaPhotoMaterial(opts: NebulaPhotoOptions) {
  const uMap = createSwappableTextureNode(opts.texture);
  const uDetailMap = createSwappableTextureNode(opts.texture);
  const uDetailMix = uniform(0.0);
  const uParallaxStrength = uniform(Math.abs(opts.layerDepth) < 0.5 ? 0.022 : 0.0);
  const uIs3D = uniform(opts.is3D ? 1.0 : 0.0);
  const uLayerDepth = uniform(opts.layerDepth);
  const uOpacity = uniform(opts.opacityScale ?? 1.0);
  const uSeed = uniform(opts.seed ?? 1.0);

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const rawUv = uv();
    const flipX = select(uIs3D.greaterThan(0.5).and(frontFacing.not()), float(1.0).sub(rawUv.x), rawUv.x);
    const uvBase = vec2(flipX, rawUv.y);
    const centered = uvBase.sub(0.5).mul(2.0);
    const r = length(centered);
    If(r.greaterThan(1.0), () => {
      Discard();
    });

    const zoom = float(1.0).sub(abs(uLayerDepth).mul(0.08));
    const shift = vec2(uLayerDepth.mul(0.015), uLayerDepth.mul(-0.01));
    const uvSample = clamp(uvBase.sub(0.5).mul(zoom).add(0.5).add(shift), vec2(0.002), vec2(0.998));

    const baseCol = uMap.sample(uvSample).rgb;
    const texCol = select(
      uDetailMix.greaterThan(0.001),
      mix(baseCol, uDetailMap.sample(uvSample).rgb, clamp(uDetailMix, 0.0, 1.0)),
      baseCol
    );

    const luma = dot(texCol, vec3(0.2126, 0.7152, 0.0722));
    const maxC = max(texCol.r, max(texCol.g, texCol.b));
    const minC = min(texCol.r, min(texCol.g, texCol.b));
    const signal = max(luma, maxC.sub(minC).mul(0.85));
    const bgKey = smoothstep(0.035, 0.21, signal);

    const n1 = tslNoise2D(centered.mul(3.4).add(uSeed.mul(0.17)));
    const n2 = tslNoise2D(centered.mul(7.6).sub(uSeed.mul(0.31)));
    const edgeFbm = n1.mul(0.65).add(n2.mul(0.35));
    const radialMask = float(1.0).sub(smoothstep(0.30, 0.92, r.add(edgeFbm.sub(0.5).mul(0.28))));

    const isHalo = abs(uLayerDepth).greaterThan(0.5);
    const col = select(
      isHalo,
      pow(max(texCol, vec3(0.0)), vec3(1.18)).mul(0.95),
      pow(max(texCol, vec3(0.0)), vec3(0.94)).mul(1.08)
    );

    const V = normalize(cameraPosition.sub(positionWorld));
    const ndotv = abs(dot(normalWorld.normalize(), V));
    const viewFade = select(uIs3D.greaterThan(0.5), pow(smoothstep(0.18, 0.96, ndotv), 1.6), float(1.0));
    const alpha = clamp(bgKey.mul(radialMask).mul(uOpacity).mul(viewFade), 0.0, 1.0);
    If(alpha.lessThan(0.006), () => {
      Discard();
    });
    return vec4(col.mul(alpha), alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;

  return attachUniforms(mat, {
    uMap,
    uDetailMap,
    uDetailMix,
    uParallaxStrength,
    uIs3D,
    uLayerDepth,
    uOpacity,
    uSeed,
  });
}
