import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  fract,
  length,
  max,
  mix,
  normalMap,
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
} from 'three/tsl';
import { attachUniforms, createSwappableTextureNode } from './tslHelpers.ts';

export interface EarthTextureSet {
  dayMap: THREE.Texture;
  nightMap: THREE.Texture;
  normalMap: THREE.Texture;
  specularMap: THREE.Texture;
  cloudsMap: THREE.Texture;
}

export function createEarthMaterial(tex: EarthTextureSet) {
  const uDayMap = createSwappableTextureNode(tex.dayMap);
  const uNightMap = createSwappableTextureNode(tex.nightMap);
  const uNormalMap = createSwappableTextureNode(tex.normalMap);
  const uSpecularMap = createSwappableTextureNode(tex.specularMap);
  const uCloudsMap = createSwappableTextureNode(tex.cloudsMap);
  const uCloudPhase = uniform(0);
  const uSunPos = uniform(new THREE.Vector3(0, 0, 0));
  const uSunRadius = uniform(5.0);
  const uMoonPos = uniform(new THREE.Vector3(1e9, 0, 0));
  const uMoonRadius = uniform(0.0);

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

  const mat = new MeshBasicNodeMaterial();

  mat.colorNode = Fn(() => {
    const vUv = uv();
    const Ngeom = normalWorld.normalize();
    const N = normalize(mix(Ngeom, normalMap(uNormalMap.sample(vUv), vec2(0.65, 0.65)), 0.75));
    const L = normalize(uSunPos.sub(positionWorld));
    const V = normalize(cameraPosition.sub(positionWorld));

    const dayCol = uDayMap.sample(vUv).rgb;
    const nightCol = uNightMap.sample(vUv).rgb;
    const specMask = uSpecularMap.sample(vUv).r;

    const primaryCloudUv = vec2(fract(vUv.x.sub(uCloudPhase)), vUv.y);
    const cTexAbove = uCloudsMap.sample(primaryCloudUv);
    const cloudAbove = cTexAbove.r.mul(cTexAbove.a);

    const ndotlGeom = dot(Ngeom, L);
    const shadowUv = vec2(
      fract(primaryCloudUv.x.sub(0.0005)),
      clamp(primaryCloudUv.y.add(0.0002), 0.002, 0.998)
    );
    const cTexShadow = uCloudsMap.sample(shadowUv);
    const cloudShadow = cTexShadow.r.mul(cTexShadow.a);

    const ndotl = max(float(0.0), dot(N, L));
    const eclipse = moonEclipseFactor(positionWorld);

    const dayTerm = ndotl.mul(eclipse).mul(float(1.0).sub(cloudShadow.mul(0.30)));
    const oceanCol = dayCol.add(vec3(0.016, 0.088, 0.22).mul(specMask).mul(0.42));
    const earthshine = mix(vec3(0.008, 0.014, 0.028), vec3(0.016, 0.028, 0.052), specMask).mul(float(1.0).sub(cloudAbove.mul(0.45)));
    let litDay = oceanCol
      .mul(dayTerm.mul(1.35).add(0.018))
      .add(earthshine.mul(float(1.0).sub(smoothstep(0.0, 0.25, ndotlGeom))));

    const H = normalize(L.add(V));
    const spec = pow(max(float(0.0), dot(N, H)), 56.0)
      .mul(specMask)
      .mul(smoothstep(0.0, 0.2, ndotlGeom))
      .mul(float(1.0).sub(cloudAbove.mul(0.85)))
      .mul(eclipse);
    litDay = litDay.add(vec3(1.0, 0.95, 0.88).mul(spec).mul(0.62));

    const tw = ndotlGeom.add(0.01).div(0.08);
    const twilight = exp(tw.mul(tw).negate()).mul(eclipse);
    litDay = litDay.add(vec3(0.95, 0.34, 0.10).mul(twilight).mul(0.075).mul(float(1.0).sub(cloudAbove.mul(0.45))));

    const fresnel = pow(max(float(0.0), float(1.0).sub(max(float(0.0), dot(Ngeom, V)))), 3.8);
    const dayAtmos = smoothstep(-0.18, 0.45, ndotlGeom).mul(eclipse);
    litDay = litDay.add(vec3(0.14, 0.42, 0.95).mul(float(0.045).add(fresnel.mul(0.40))).mul(dayAtmos));

    const nightLuma = dot(nightCol, vec3(0.299, 0.587, 0.114));
    const nightBlueCast = max(float(0.0), nightCol.b.sub(nightCol.r));
    const nightCitySignal = max(float(0.0), nightLuma.sub(nightBlueCast.mul(1.15)));
    const nightCityMask = smoothstep(0.035, 0.14, nightCitySignal);
    const cleanNightCol = mix(nightCol.mul(0.04), nightCol, nightCityMask);
    const nightMask = float(1.0).sub(smoothstep(-0.18, 0.05, ndotlGeom));
    const eclipseDark = float(1.0).sub(eclipse).mul(smoothstep(-0.1, 0.3, ndotlGeom));
    const cities = cleanNightCol.mul(
      nightMask.mul(float(1.0).sub(cloudAbove.mul(0.45))).mul(1.85).add(eclipseDark.mul(0.55))
    );

    return litDay.add(cities);
  })();

  return attachUniforms(mat, {
    uDayMap,
    uNightMap,
    uNormalMap,
    uSpecularMap,
    uCloudsMap,
    uCloudPhase,
    uSunPos,
    uSunRadius,
    uMoonPos,
    uMoonRadius,
  });
}
