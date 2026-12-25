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
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { attachUniforms, createSwappableTextureNode, tslNoise2D } from './tslHelpers.ts';

export interface GalaxyPhotoOptions {
  texture: THREE.Texture;
  layerDepth: number;
  opacityScale?: number;
  seed?: number;
  uvOffset?: [number, number];
  bgLow?: number;
  bgHigh?: number;
  preserveDarkDust?: boolean;
}

export function createGalaxyPhotoMaterial(opts: GalaxyPhotoOptions) {
  const preserveDust = opts.preserveDarkDust ?? Math.abs(opts.layerDepth) < 0.5;
  const uvOff = opts.uvOffset ?? [0, 0];

  const uMap = createSwappableTextureNode(opts.texture);
  const uDetailMap = createSwappableTextureNode(opts.texture);
  const uDetailMix = uniform(0.0);
  const uLayerDepth = uniform(opts.layerDepth);
  const uOpacity = uniform(opts.opacityScale ?? 1.0);
  const uBrightness = uniform(0.72);
  const uTime = uniform(0.0);
  const uSeed = uniform(opts.seed ?? 1.0);
  const uUvOffset = uniform(new THREE.Vector2(uvOff[0], uvOff[1]));
  const uBgLow = uniform(opts.bgLow ?? 0.032);
  const uBgHigh = uniform(opts.bgHigh ?? 0.17);
  const uPreserveDust = uniform(preserveDust ? 1.0 : 0.0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sampleSignal = (sampleUv: any) => {
    const c = uMap.sample(clamp(vec2(sampleUv), vec2(0.002), vec2(0.998))).rgb;
    const luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    const chroma = max(c.r, max(c.g, c.b)).sub(min(c.r, min(c.g, c.b)));
    return max(luma, chroma.mul(0.90));
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: preserveDust ? THREE.NormalBlending : THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    If(uOpacity.lessThan(0.004), () => {
      Discard();
    });
    const rawUv = uv();
    const flipX = select(frontFacing.not(), float(1.0).sub(rawUv.x), rawUv.x);
    const uvBase = vec2(flipX, rawUv.y);
    const centered = uvBase.sub(0.5).mul(2.0);
    const r = length(centered);
    If(r.greaterThan(1.0), () => {
      Discard();
    });

    const zoom = float(1.0).sub(abs(uLayerDepth).mul(0.07));
    const shift = vec2(uLayerDepth.mul(0.014), uLayerDepth.mul(-0.009));
    const uvSample = clamp(uvBase.sub(0.5).mul(zoom).add(0.5).add(shift).add(uUvOffset), vec2(0.002), vec2(0.998));

    const baseCol = uMap.sample(uvSample).rgb;
    const texCol = select(
      uDetailMix.greaterThan(0.001),
      mix(baseCol, uDetailMap.sample(uvSample).rgb, clamp(uDetailMix, 0.0, 1.0)),
      baseCol
    );
    const luma = dot(texCol, vec3(0.2126, 0.7152, 0.0722));
    const chroma = max(texCol.r, max(texCol.g, texCol.b)).sub(min(texCol.r, min(texCol.g, texCol.b)));
    const signal = max(luma, chroma.mul(0.90));
    const bgKey = smoothstep(uBgLow, uBgHigh, signal);

    const nb = max(sampleSignal(uvSample.add(vec2(0.032, 0.032))), sampleSignal(uvSample.sub(vec2(0.032, 0.032))));
    const innerEnv = float(1.0).sub(smoothstep(0.22, 0.62, r)).mul(smoothstep(0.09, 0.28, nb));
    const dustRetain = select(
      uPreserveDust.greaterThan(0.5).and(r.lessThan(0.62)).and(bgKey.lessThan(0.85)),
      innerEnv.mul(0.85),
      float(0.0)
    );

    const n = tslNoise2D(centered.mul(3.8).add(uSeed.mul(0.19)));
    const radialMask = float(1.0).sub(smoothstep(0.42, 0.96, r.add(n.sub(0.5).mul(0.14))));

    const isHalo = abs(uLayerDepth).greaterThan(0.5);
    const baseGraded = select(
      isHalo,
      pow(max(texCol, vec3(0.0)), vec3(1.16)).mul(0.95),
      pow(max(texCol, vec3(0.0)), vec3(0.94)).mul(1.08)
    );

    const knotPhase = tslNoise2D(uvSample.mul(18.0)).mul(6.2831);
    const shimmer = mix(float(1.0), float(0.95).add(sin(uTime.mul(0.65).add(knotPhase)).mul(0.07)), smoothstep(0.18, 0.65, signal));
    const brightScale = mix(float(0.55), float(1.38), clamp(uBrightness.div(1.2), 0.0, 1.3));
    const col = baseGraded.mul(shimmer).mul(brightScale);

    const V = normalize(cameraPosition.sub(positionWorld));
    const ndotv = abs(dot(normalWorld.normalize(), V));
    const viewFade = select(
      uPreserveDust.greaterThan(0.5),
      pow(smoothstep(0.10, 0.58, ndotv), 1.10),
      pow(smoothstep(0.14, 0.78, ndotv), 1.30)
    );
    const alpha = clamp(max(bgKey, dustRetain).mul(radialMask).mul(uOpacity).mul(viewFade), 0.0, 1.0);
    If(alpha.lessThan(0.005), () => {
      Discard();
    });

    const dustCol = mix(vec3(0.032, 0.020, 0.016), col, smoothstep(0.02, 0.15, signal));
    const rgb = select(uPreserveDust.greaterThan(0.5), dustCol, col.mul(alpha));
    return vec4(rgb, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;

  return attachUniforms(mat, {
    uMap,
    uDetailMap,
    uDetailMix,
    uLayerDepth,
    uOpacity,
    uBrightness,
    uTime,
    uSeed,
    uUvOffset,
    uBgLow,
    uBgHigh,
    uPreserveDust,
  });
}
