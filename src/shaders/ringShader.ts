import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  atan,
  cameraPosition,
  clamp,
  dot,
  float,
  length,
  max,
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
import { attachUniforms, createSwappableTextureNode } from './tslHelpers.ts';

export interface RingShaderOptions {
  colorMap: THREE.Texture;
  patternMap: THREE.Texture;
  opacity: number;
}

export function createRingMaterial(opts: RingShaderOptions) {
  const uColorMap = createSwappableTextureNode(opts.colorMap);
  const uPatternMap = createSwappableTextureNode(opts.patternMap);
  const uOpacity = uniform(opts.opacity);
  const uSunPos = uniform(new THREE.Vector3(0, 0, 0));
  const uSunRadius = uniform(5.0);
  const uPlanetPos = uniform(new THREE.Vector3(0, 0, 0));
  const uPlanetRadius = uniform(1.0);
  const uTime = uniform(0.0);

  const planetShadowOnRing = Fn(([fragPosIn]: [any]) => {
    const fragPos = vec3(fragPosIn);
    const toSun = uSunPos.sub(fragPos);
    const sunDist = length(toSun);
    const L = toSun.div(max(sunDist, float(1e-6)));
    const toPlanet = uPlanetPos.sub(fragPos);
    const proj = dot(toPlanet, L);
    const perp = length(toPlanet.sub(L.mul(proj)));
    const penumbra = max(uPlanetRadius.mul(0.045), uSunRadius.div(max(sunDist, float(1.0))).mul(proj));
    const shad = smoothstep(uPlanetRadius.sub(penumbra.mul(0.5)), uPlanetRadius.add(penumbra), perp);
    return select(proj.lessThanEqual(0.0).or(proj.greaterThanEqual(sunDist)), float(1.0), shad);
  });

  const mat = new MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  const outNode = Fn(() => {
    const u = uv().x;
    const ringColor = uColorMap.sample(vec2(u, 0.5)).rgb;
    const alphaSample = uPatternMap.sample(vec2(u, 0.5)).r;
    const edgeFade = smoothstep(0.0, 0.03, u).mul(float(1.0).sub(smoothstep(0.96, 1.0, u)));
    const alpha = clamp(alphaSample.mul(uOpacity).mul(edgeFade), 0.0, 1.0);
    If(alpha.lessThan(0.01), () => {
      Discard();
    });

    const toSun = normalize(uSunPos.sub(positionWorld));
    const V = normalize(cameraPosition.sub(positionWorld));
    const cosPhase = dot(toSun, V);
    const phaseBoost = float(0.88)
      .add(pow(max(float(0.0), cosPhase), 3.0).mul(0.28))
      .add(pow(max(float(0.0), cosPhase.negate()), 4.0).mul(0.14));

    const shadow = planetShadowOnRing(positionWorld);
    const glintWave = sin(
      u.mul(260.0)
        .add(atan(positionWorld.z.sub(uPlanetPos.z), positionWorld.x.sub(uPlanetPos.x)).mul(42.0))
        .sub(uTime.mul(2.2))
    );
    const iceSpark = smoothstep(0.92, 1.0, glintWave).mul(smoothstep(0.25, 0.85, alphaSample)).mul(0.28).mul(shadow);
    const lit = ringColor.mul(phaseBoost).mul(float(0.012).add(shadow.mul(1.25))).add(vec3(0.95, 0.96, 1.0).mul(iceSpark));
    return vec4(lit, alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;

  return attachUniforms(mat, {
    uColorMap,
    uPatternMap,
    uOpacity,
    uSunPos,
    uSunRadius,
    uPlanetPos,
    uPlanetRadius,
    uTime,
  });
}
