import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  length,
  max,
  mix,
  normalLocal,
  normalMap,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  select,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { attachUniforms, createSwappableTextureNode, makePlaceholderTexture } from './tslHelpers.ts';

export interface PlanetShaderOptions {
  map: THREE.Texture;
  normalMap?: THREE.Texture;
  normalScale?: number;
  bumpMap?: THREE.Texture;
  bumpScale?: number;
  displacementMap?: THREE.Texture;
  displacementScale?: number;
  roughness?: number;
  saturation?: number;
  tint?: string;
  ringPatternMap?: THREE.Texture;
  zonalSpeed?: number;
}

export function createPlanetMaterial(opts: PlanetShaderOptions) {
  const uMap = createSwappableTextureNode(opts.map);
  const uNormalMap = createSwappableTextureNode(
    opts.normalMap ?? makePlaceholderTexture(128, 128, 255, 255)
  );
  const uHasNormal = uniform(opts.normalMap ? 1.0 : 0.0);
  const uNormalScale = uniform(opts.normalScale ?? 0.8);
  const uBumpMap = createSwappableTextureNode(
    opts.bumpMap ?? makePlaceholderTexture(128, 128, 128, 255)
  );
  const uHasBump = uniform(opts.bumpMap ? 1.0 : 0.0);
  const uBumpScale = uniform(opts.bumpScale ?? 0.015);
  const uDisplacementMap = createSwappableTextureNode(
    opts.displacementMap ?? makePlaceholderTexture(128, 128, 128, 255)
  );
  const uHasDisplacement = uniform(opts.displacementMap ? 1.0 : 0.0);
  const uDisplacementScale = uniform(opts.displacementScale ?? 0.0);
  const uRoughness = uniform(opts.roughness ?? 0.9);
  const uSaturation = uniform(opts.saturation ?? 1.0);
  const uTint = uniform(new THREE.Color(opts.tint ?? '#ffffff'));
  const uSunPos = uniform(new THREE.Vector3(0, 0, 0));
  const uSunRadius = uniform(5.0);
  const uOcc0Pos = uniform(new THREE.Vector3(1e9, 0, 0));
  const uOcc0Radius = uniform(0.0);
  const uOcc1Pos = uniform(new THREE.Vector3(1e9, 0, 0));
  const uOcc1Radius = uniform(0.0);
  const uHasRingShadow = uniform(opts.ringPatternMap ? 1.0 : 0.0);
  const uRingPatternMap = createSwappableTextureNode(
    opts.ringPatternMap ?? makePlaceholderTexture(0, 0, 0, 255)
  );
  const uRingCenter = uniform(new THREE.Vector3(0, 0, 0));
  const uRingNormal = uniform(new THREE.Vector3(0, 1, 0));
  const uRingInner = uniform(1.0);
  const uRingOuter = uniform(2.0);
  const uZonalSpeed = uniform(opts.zonalSpeed ?? 0.0);
  const uTime = uniform(0.0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sphereShadow = (fragPos: any, occPos: any, occRadius: any, toSun: any, sunDist: any) => {
    const L = toSun.div(max(sunDist, float(1e-6)));
    const toOcc = occPos.sub(fragPos);
    const proj = dot(toOcc, L);
    const perp = length(toOcc.sub(L.mul(proj)));
    const sunAng = uSunRadius.div(max(sunDist, float(1e-6)));
    const occAng = occRadius.div(max(proj, float(1e-6)));
    const fragAng = perp.div(max(proj, float(1e-6)));
    const diff = abs(occAng.sub(sunAng));
    const t = clamp(fragAng.sub(diff).div(max(float(1e-5), sunAng.add(occAng).sub(diff))), 0.0, 1.0);
    const pen = mix(float(0.06), float(1.0), smoothstep(0.0, 1.0, t));
    const inside = select(occAng.greaterThan(sunAng).and(fragAng.lessThanEqual(occAng.sub(sunAng))), float(0.05), pen);
    const active = occRadius.greaterThan(0.0).and(proj.greaterThan(0.0)).and(proj.lessThan(sunDist)).and(fragAng.lessThan(sunAng.add(occAng)));
    return select(active, inside, float(1.0));
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ringShadow = (fragPos: any, L: any) => {
    const rn = normalize(uRingNormal);
    const denom = dot(L, rn);
    const t = dot(uRingCenter.sub(fragPos), rn).div(select(abs(denom).greaterThan(1e-4), denom, float(1.0)));
    const hit = fragPos.add(L.mul(t));
    const r = length(hit.sub(uRingCenter));
    const u = r.sub(uRingInner).div(max(float(1e-5), uRingOuter.sub(uRingInner)));
    const density = uRingPatternMap.sample(vec2(clamp(u, 0.0, 1.0), 0.5)).r;
    const edge = smoothstep(0.0, 0.04, u).mul(float(1.0).sub(smoothstep(0.96, 1.0, u)));
    const hitValid = uHasRingShadow
      .greaterThan(0.5)
      .and(abs(denom).greaterThan(1e-4))
      .and(t.greaterThan(0.0))
      .and(r.greaterThanEqual(uRingInner))
      .and(r.lessThanEqual(uRingOuter));
    return select(hitValid, float(1.0).sub(density.mul(edge).mul(0.72)), float(1.0));
  };

  const mat = new MeshBasicNodeMaterial();

  mat.positionNode = Fn(() => {
    const h = uDisplacementMap.sample(uv()).r;
    const dispAmt = select(
      uHasDisplacement.greaterThan(0.5).and(uDisplacementScale.greaterThan(0.0)),
      h.sub(0.5).mul(uDisplacementScale),
      float(0.0)
    );
    return positionLocal.add(normalLocal.mul(dispAmt));
  })();

  mat.colorNode = Fn(() => {
    const vUv = uv();
    const Ngeom = normalWorld.normalize();
    const toSun = uSunPos.sub(positionWorld);
    const sunDist = length(toSun);
    const L = toSun.div(max(sunDist, float(1e-6)));
    const V = normalize(cameraPosition.sub(positionWorld));

    const perturbed = normalMap(uNormalMap.sample(vUv), vec2(uNormalScale, uNormalScale.negate()));
    const N = normalize(select(uHasNormal.greaterThan(0.5), mix(Ngeom, perturbed, 0.8), Ngeom));

    const rawAlbedo = uMap.sample(vUv).rgb;
    const luma = dot(rawAlbedo, vec3(0.2126, 0.7152, 0.0722));
    const albedo = mix(vec3(luma), rawAlbedo, uSaturation).mul(uTint);

    const rawDot = max(float(0.0), dot(N, L));
    const geomFade = smoothstep(-0.08, 0.08, dot(Ngeom, L));
    const ndotl = mix(rawDot, pow(rawDot, 0.88), smoothstep(0.85, 0.95, uRoughness)).mul(geomFade);

    const shadow = sphereShadow(positionWorld, uOcc0Pos, uOcc0Radius, toSun, sunDist)
      .mul(sphereShadow(positionWorld, uOcc1Pos, uOcc1Radius, toSun, sunDist))
      .mul(ringShadow(positionWorld, L));

    const H = normalize(L.add(V));
    const specPow = mix(float(12.0), float(36.0), float(1.0).sub(uRoughness));
    const specAmt = float(1.0).sub(uRoughness).mul(0.14).mul(pow(max(float(0.0), dot(N, H)), specPow));

    const ambient = albedo.mul(0.008);
    const diffuse = albedo.mul(ndotl).mul(1.25).mul(shadow);
    const specular = vec3(1.0, 0.96, 0.9).mul(specAmt).mul(shadow).mul(geomFade);
    return ambient.add(diffuse).add(specular);
  })();

  return attachUniforms(mat, {
    uMap,
    uNormalMap,
    uHasNormal,
    uNormalScale,
    uBumpMap,
    uHasBump,
    uBumpScale,
    uDisplacementMap,
    uHasDisplacement,
    uDisplacementScale,
    uRoughness,
    uSaturation,
    uTint,
    uSunPos,
    uSunRadius,
    uOcc0Pos,
    uOcc0Radius,
    uOcc1Pos,
    uOcc1Radius,
    uHasRingShadow,
    uRingPatternMap,
    uRingCenter,
    uRingNormal,
    uRingInner,
    uRingOuter,
    uZonalSpeed,
    uTime,
  });
}
