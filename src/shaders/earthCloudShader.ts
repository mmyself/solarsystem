import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  cameraPosition,
  clamp,
  cos,
  cross,
  dot,
  exp,
  float,
  fract,
  length,
  max,
  mix,
  modelWorldMatrix,
  normalWorld,
  normalize,
  positionLocal,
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
import { attachUniforms, createSwappableTextureNode, tslNoise3D } from './tslHelpers.ts';

export function createEarthCloudMaterial(cloudsMap: THREE.Texture) {
  const uCloudsMap = createSwappableTextureNode(cloudsMap);
  const uCloudPhase = uniform(0);
  const uSunPos = uniform(new THREE.Vector3(0, 0, 0));
  const uSunRadius = uniform(5.0);
  const uMoonPos = uniform(new THREE.Vector3(1e9, 0, 0));
  const uMoonRadius = uniform(0.0);
  const uCloudOpacity = uniform(1.0);

  const moonEclipseFactor = Fn(([fragPosIn]: [any]) => {
    const fragPos = vec3(fragPosIn);
    const toSun = uSunPos.sub(fragPos);
    const sunDist = length(toSun);
    const L = toSun.div(max(sunDist, float(1e-5)));
    const toMoon = uMoonPos.sub(fragPos);
    const proj = dot(toMoon, L);
    const perpDist = length(toMoon.sub(L.mul(proj)));
    const sunAng = uSunRadius.div(max(sunDist, float(1e-5)));
    const moonAng = uMoonRadius.div(max(proj, float(1e-5)));
    const fragAng = perpDist.div(max(proj, float(1e-5)));
    const diff = abs(moonAng.sub(sunAng));
    const t = clamp(fragAng.sub(diff).div(max(float(1e-5), sunAng.add(moonAng).sub(diff))), 0.0, 1.0);
    const penumbra = mix(float(0.08), float(1.0), smoothstep(0.0, 1.0, t));
    const inside = select(moonAng.greaterThan(sunAng).and(fragAng.lessThanEqual(moonAng.sub(sunAng))), float(0.06), penumbra);
    const active = uMoonRadius.greaterThan(0.0).and(proj.greaterThan(0.0)).and(proj.lessThan(sunDist)).and(fragAng.lessThan(sunAng.add(moonAng)));
    return select(active, inside, float(1.0));
  });

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
  });

  const evalCloud = Fn(() => {
    const vUv = uv();
    const N = normalWorld.normalize();
    const L = normalize(uSunPos.sub(positionWorld));
    const V = normalize(cameraPosition.sub(positionWorld));

    const basePrimaryUv = vec2(fract(vUv.x.sub(uCloudPhase)), clamp(vUv.y, 0.002, 0.998));
    const cirrusUv = vec2(fract(vUv.x.sub(uCloudPhase.mul(1.18)).add(0.31)), clamp(vUv.y.add(0.045), 0.002, 0.998));
    const tBase = uCloudsMap.sample(basePrimaryUv);
    const tCirrus = uCloudsMap.sample(cirrusUv);
    const cMainBase = tBase.r.mul(tBase.a);
    const cCirrus = tCirrus.r.mul(tCirrus.a);
    If(max(cMainBase, cCirrus).lessThan(0.014), () => {
      Discard();
    });

    const rotAngle = uCloudPhase.mul(-6.2831853);
    const ca = cos(rotAngle);
    const sa = sin(rotAngle);
    const lp = normalize(positionLocal);
    const rotPos = vec3(lp.x.mul(ca).add(lp.z.mul(sa)), lp.y, lp.x.negate().mul(sa).add(lp.z.mul(ca)));
    const morph = vec3(0.0, uCloudPhase.mul(0.9), 0.0);

    const warpN = tslNoise3D(rotPos.mul(10.0).add(morph));
    const swirl = vec2(warpN.sub(0.5), sin(warpN.mul(6.2831853)).mul(0.5)).mul(0.0052);
    const primaryUv = vec2(fract(vUv.x.sub(uCloudPhase).add(swirl.x)), clamp(vUv.y.add(swirl.y), 0.002, 0.998));
    const tMain = uCloudsMap.sample(primaryUv);
    const cMain = tMain.r.mul(tMain.a);
    const baseDensity = clamp(cMain.mul(0.90).add(cCirrus.mul(0.34)), 0.0, 1.0);

    const cumulus = tslNoise3D(rotPos.mul(34.0).add(morph.mul(1.25)));
    const puff = tslNoise3D(rotPos.mul(115.0).add(morph.mul(1.65)));
    const detail = cumulus.mul(0.62).add(puff.mul(0.38));
    const wispyEdge = mix(detail, float(1.0), smoothstep(0.46, 0.90, baseDensity));
    const sculpted = baseDensity.mul(float(0.64).add(wispyEdge.mul(0.58))).sub(float(1.0).sub(detail).mul(0.13));
    const density = smoothstep(0.035, 0.78, clamp(sculpted, 0.0, 1.0));
    If(density.lessThan(0.01), () => {
      Discard();
    });

    // True Sun-directional 3D self-shadowing relief in the local East/North tangent frame
    const worldNorth = normalize(modelWorldMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    const rawT = cross(worldNorth, N);
    const tLen2 = dot(rawT, rawT);
    const T = select(tLen2.greaterThan(1e-6), normalize(rawT), normalize(cross(vec3(1.0, 0.0, 0.0), N)));
    const B = normalize(cross(N, T));
    const sunTangent = vec2(dot(L, T), dot(L, B));
    const reliefStep = clamp(sunTangent.mul(0.0022), vec2(-0.0045), vec2(0.0045));
    const tRelief = uCloudsMap.sample(vec2(fract(primaryUv.x.add(reliefStep.x)), clamp(primaryUv.y.add(reliefStep.y), 0.002, 0.998)));
    const reliefSample = tRelief.r.mul(tRelief.a);
    const sunSlope = clamp(cMain.sub(reliefSample).mul(1.65).add(detail.sub(0.5).mul(0.36)), -0.45, 0.45);
    const litRelief = smoothstep(-0.38, 0.38, sunSlope);

    const ndotl = dot(N, L);
    const eclipse = moonEclipseFactor(positionWorld);
    const dayLit = smoothstep(-0.10, 0.34, ndotl).mul(eclipse);
    const tw = ndotl.add(0.015).div(0.09);
    const twilight = exp(tw.mul(tw).negate()).mul(eclipse);

    const dayCloud = mix(vec3(0.58, 0.67, 0.80), vec3(1.13, 1.12, 1.09), litRelief);
    const nightCloud = vec3(0.068, 0.098, 0.158).mul(float(0.82).add(litRelief.mul(0.32)));
    let col = mix(nightCloud, dayCloud, dayLit);
    col = mix(col, vec3(1.05, 0.52, 0.24), twilight.mul(0.48));

    const silver = pow(max(float(0.0), dot(V, L.negate())), 5.0).mul(float(1.0).sub(density.mul(0.65))).mul(dayLit).mul(0.24);
    const limb = pow(max(float(0.0), float(1.0).sub(abs(dot(N, V)))), 3.4).mul(dayLit);
    col = mix(col, vec3(0.56, 0.78, 1.02), limb.mul(0.32)).add(vec3(1.0, 0.96, 0.88).mul(silver));

    const edgeFade = smoothstep(0.0, 0.14, abs(dot(N, V)));
    const alpha = density.mul(mix(float(0.58), float(0.92), dayLit)).mul(mix(float(0.65), float(1.0), edgeFade)).mul(clamp(uCloudOpacity, 0.0, 1.0));
    If(alpha.lessThan(0.005), () => {
      Discard();
    });
    return vec4(col, alpha);
  })();

  mat.colorNode = evalCloud.rgb;
  mat.opacityNode = evalCloud.a;

  return attachUniforms(mat, {
    uCloudsMap,
    uCloudPhase,
    uSunPos,
    uSunRadius,
    uMoonPos,
    uMoonRadius,
    uCloudOpacity,
  });
}
