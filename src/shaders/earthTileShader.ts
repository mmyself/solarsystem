import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  attribute,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  fract,
  length,
  max,
  min,
  mix,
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
  vec4,
} from 'three/tsl';
import { attachUniforms, createSwappableTextureNode, makePlaceholderTexture } from './tslHelpers.ts';

export interface EarthTileMaterialOptions {
  imageryMap: THREE.Texture;
  elevationMap: THREE.Texture;
  nightMap: THREE.Texture;
  specularMap: THREE.Texture;
  cloudsMap: THREE.Texture;
  tileZoom: number;
  baseRadius: number;
  fadeEdge: number;
}

export function createEarthTileMaterial(opts: EarthTileMaterialOptions) {
  const uImageryMap = createSwappableTextureNode(opts.imageryMap);
  const uLabelMap = createSwappableTextureNode(makePlaceholderTexture(0, 0, 0, 0));
  const uLabelOpacity = uniform(0);
  const uElevationMap = createSwappableTextureNode(opts.elevationMap);
  const uHasElevation = uniform(0.0);
  const uNightMap = createSwappableTextureNode(opts.nightMap);
  const uTileNightMap = createSwappableTextureNode(makePlaceholderTexture(0, 0, 0, 255));
  const uHasTileNight = uniform(0.0);
  const uSpecularMap = createSwappableTextureNode(opts.specularMap);
  const uCloudsMap = createSwappableTextureNode(opts.cloudsMap);
  const uCloudPhase = uniform(0.0);
  const uOpacity = uniform(0.0);
  const uTileZoom = uniform(opts.tileZoom);
  const uBaseRadius = uniform(opts.baseRadius);
  const uElevExag = uniform(2.2);
  const uFadeEdge = uniform(opts.fadeEdge);
  const uSubCenterDir = uniform(new THREE.Vector3(1, 0, 0));
  const uFadeChordSqInner = uniform(0.08);
  const uFadeChordSqOuter = uniform(0.18);
  const uSunPos = uniform(new THREE.Vector3(0, 0, 0));
  const uSunRadius = uniform(5.0);
  const uMoonPos = uniform(new THREE.Vector3(1e9, 0, 0));
  const uMoonRadius = uniform(0.0);
  const uNightReveal = uniform(0.0);
  const uMapClarity = uniform(0.0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const decodeTerrarium = (sampleUv: any) => {
    const rgb = uElevationMap.sample(clamp(vec2(sampleUv), vec2(0.002), vec2(0.998))).rgb.mul(255.0);
    return max(float(0.0), rgb.r.mul(256.0).add(rgb.g).add(rgb.b.div(256.0)).sub(32768.0));
  };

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
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  mat.positionNode = Fn(() => {
    const radial = normalize(positionLocal);
    const elevM = select(uHasElevation.greaterThan(0.01), decodeTerrarium(uv()), float(0.0));
    const disp = min(float(0.00018), elevM.mul(uElevExag).mul(clamp(uHasElevation, 0.0, 1.0)).div(6371000.0));
    return radial.mul(uBaseRadius.add(disp));
  })();

  const earthUv = attribute('aEarthUv', 'vec2');
  const earthUv2 = vec2(earthUv);

  const outNode = Fn(() => {
    If(uOpacity.lessThanEqual(0.01), () => {
      Discard();
    });
    const vUv = uv();
    const localDir = normalize(positionLocal);
    const chord = localDir.sub(normalize(uSubCenterDir));
    const fadeFactor = float(1.0).sub(smoothstep(uFadeChordSqInner, uFadeChordSqOuter, dot(chord, chord)));
    const alpha = select(uFadeEdge.greaterThan(0.5), uOpacity.mul(fadeFactor), uOpacity);
    If(alpha.lessThanEqual(0.005), () => {
      Discard();
    });

    const Ngeom = normalWorld.normalize();
    const L = normalize(uSunPos.sub(positionWorld));
    const V = normalize(cameraPosition.sub(positionWorld));
    const ndotlGeom = dot(Ngeom, L);
    const specMask = uSpecularMap.sample(earthUv2).r;
    const elevC = select(uHasElevation.greaterThan(0.01), decodeTerrarium(vUv), float(0.0));
    const waterMask = specMask.mul(float(1.0).sub(smoothstep(2.0, 30.0, elevC)));

    let dayCol = uImageryMap.sample(vUv).rgb;
    const labelSample = uLabelMap.sample(vUv);
    dayCol = mix(dayCol, labelSample.rgb, labelSample.a.mul(uLabelOpacity));

    const primaryCloudUv = vec2(fract(earthUv2.x.sub(uCloudPhase)), earthUv2.y);
    const cTexAbove = uCloudsMap.sample(primaryCloudUv);
    const cloudAbove = cTexAbove.r.mul(cTexAbove.a);
    const cloudShadow = select(ndotlGeom.greaterThan(-0.09), cloudAbove, float(0.0));

    const ndotl = max(float(0.0), ndotlGeom).mul(smoothstep(-0.08, 0.08, ndotlGeom));
    const eclipse = moonEclipseFactor(positionWorld);

    const clar = clamp(uMapClarity, 0.0, 1.0);
    const nightRev = clamp(uNightReveal, 0.0, 1.0);
    const localDay = smoothstep(-0.12, 0.14, ndotlGeom).mul(eclipse);
    const dayClar = clar.mul(localDay);

    const nightAmbient = mix(float(0.018), float(0.062), max(nightRev.mul(0.65), clar.mul(0.85)));
    const dayAmbient = mix(mix(float(0.018), float(0.22), nightRev), float(0.72), clar);
    const ambientFloor = mix(nightAmbient, dayAmbient, localDay);
    const shadowAmt = cloudShadow.mul(0.28).mul(float(1.0).sub(nightRev.mul(0.85))).mul(float(1.0).sub(clar));
    const effectiveNdotl = mix(ndotl, mix(float(0.32), float(0.65), ndotl), dayClar.mul(0.75));
    const dayTerm = effectiveNdotl.mul(eclipse).mul(float(1.0).sub(shadowAmt));

    const oceanCol = dayCol.add(vec3(0.012, 0.068, 0.17).mul(waterMask).mul(0.34));
    const earthshine = mix(vec3(0.008, 0.014, 0.028), vec3(0.016, 0.028, 0.052), waterMask).mul(float(1.0).sub(cloudAbove.mul(0.45)));
    const ambientTint = mix(vec3(0.46, 0.62, 0.94), vec3(1.0), localDay);
    let litDay = oceanCol
      .mul(dayTerm.mul(mix(float(1.32), float(0.92), dayClar)).add(ambientTint.mul(ambientFloor)))
      .add(earthshine.mul(float(1.0).sub(smoothstep(0.0, 0.25, ndotlGeom))));

    const H = normalize(L.add(V));
    const spec = pow(max(float(0.0), dot(Ngeom, H)), 56.0)
      .mul(waterMask)
      .mul(smoothstep(0.0, 0.2, ndotlGeom))
      .mul(float(1.0).sub(cloudAbove.mul(0.85)))
      .mul(eclipse)
      .mul(float(1.0).sub(dayClar.mul(0.7)));
    litDay = litDay.add(vec3(1.0, 0.95, 0.88).mul(spec).mul(0.56));

    const tw = ndotlGeom.add(0.01).div(0.08);
    const twilight = exp(tw.mul(tw).negate()).mul(eclipse);
    litDay = litDay.add(
      vec3(0.95, 0.34, 0.10)
        .mul(twilight)
        .mul(0.075)
        .mul(float(1.0).sub(cloudAbove.mul(0.45)))
        .mul(float(1.0).sub(dayClar.mul(0.7)))
    );

    const fresnel = pow(max(float(0.0), float(1.0).sub(max(float(0.0), dot(Ngeom, V)))), 3.8);
    const dayAtmos = smoothstep(-0.18, 0.45, ndotlGeom).mul(eclipse);
    litDay = litDay.add(vec3(0.14, 0.42, 0.95).mul(float(0.042).add(fresnel.mul(0.38))).mul(dayAtmos).mul(float(1.0).sub(dayClar.mul(0.65))));

    const nightMask = float(1.0).sub(smoothstep(-0.18, 0.05, ndotlGeom)).mul(float(1.0).sub(dayClar));
    const eclipseDark = float(1.0).sub(eclipse).mul(smoothstep(-0.1, 0.3, ndotlGeom));

    const baseNight = uNightMap.sample(earthUv2).rgb;
    const tileNight = uTileNightMap.sample(vUv).rgb;
    const nightCol = mix(baseNight, tileNight, clamp(uHasTileNight, 0.0, 1.0));
    const nightLuma = dot(nightCol, vec3(0.299, 0.587, 0.114));
    const nightBlueCast = max(float(0.0), nightCol.b.sub(nightCol.r));
    const nightCitySignal = max(float(0.0), nightLuma.sub(nightBlueCast.mul(1.15)));
    const nightCityMask = smoothstep(0.035, 0.14, nightCitySignal);
    const cleanNightCol = mix(nightCol.mul(0.04), nightCol, nightCityMask);
    const altCityFade = float(1.0).sub(nightRev.mul(0.88));
    const cityFactor = nightMask.mul(altCityFade).mul(float(1.0).sub(cloudAbove.mul(0.45))).mul(1.85).add(eclipseDark.mul(0.55));
    const cities = select(nightMask.greaterThan(0.005).or(eclipseDark.greaterThan(0.005)), cleanNightCol.mul(cityFactor), vec3(0.0));

    return vec4(litDay.add(cities), alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;

  return attachUniforms(mat, {
    uImageryMap,
    uLabelMap,
    uLabelOpacity,
    uElevationMap,
    uHasElevation,
    uNightMap,
    uTileNightMap,
    uHasTileNight,
    uSpecularMap,
    uCloudsMap,
    uCloudPhase,
    uOpacity,
    uTileZoom,
    uBaseRadius,
    uElevExag,
    uFadeEdge,
    uSubCenterDir,
    uFadeChordSqInner,
    uFadeChordSqOuter,
    uSunPos,
    uSunRadius,
    uMoonPos,
    uMoonRadius,
    uNightReveal,
    uMapClarity,
  });
}
