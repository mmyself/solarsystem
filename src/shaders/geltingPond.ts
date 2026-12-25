import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  attribute,
  clamp,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  reflect,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {
  coastalEyeNode,
  createCoastalSkyTsl,
  tslSolarTint,
  tslSunlightDay,
  tslTwilightLight,
  type CoastalUniforms,
} from './geltingSky.ts';
import { attachUniforms } from './tslHelpers.ts';

export function createPondWater(
  weather: CoastalUniforms,
  bed: THREE.Texture,
  bounds: THREE.Vector4,
  heronRipple: THREE.Vector3,
  fishRipple: THREE.Vector3
) {
  const sky = createCoastalSkyTsl(weather);
  const weatherTex = weather.uWeather;
  const uBed = texture(bed);
  const uBounds = uniform(bounds);
  const uHeronRipple = uniform(heronRipple);
  const uFishRipple = uniform(fishRipple);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ripple = (p: any, impact: any, radius: number) => {
    const pv = vec2(p);
    const delta = pv.sub(impact.xy);
    const r = length(delta);
    const d = r.sub(impact.z.mul(radius));
    const envelope = exp(d.mul(d).mul(-9.0)).mul(float(1.0).sub(impact.z));
    const wave = delta.div(max(float(0.03), r)).mul(sin(d.mul(32.0)).mul(envelope).mul(0.27));
    return select(impact.z.lessThan(0.0), vec2(0.0), wave);
  };

  const mat = new MeshBasicNodeMaterial({ transparent: false });
  const radialFrac = float(attribute('aRadialFrac', 'float'));

  mat.colorNode = Fn(() => {
    const eye = coastalEyeNode();
    const p = positionLocal.xz;
    const drift = vec2(0.063, 0.204).mul(weather.uWaveTime);
    const s1 = weatherTex.sample(p.sub(drift).mul(vec2(0.12, 0.32))).gb.sub(0.5);
    const s2 = weatherTex.sample(p.add(drift.mul(0.46)).mul(vec2(0.38, 0.54))).gb.sub(0.5).mul(0.54);
    const slope = s1
      .add(s2)
      .mul(float(0.095).add(weather.uConditions.w.mul(0.16)).add(weather.uConditions.z.mul(0.045)))
      .mul(float(1.0).sub(weather.uConditions.y.mul(0.65)))
      .add(ripple(p, uHeronRipple, 1.65))
      .add(ripple(p, uFishRipple, 2.48));
    const N = normalize(vec3(slope.x.negate(), 1.0, slope.y.negate()));
    const V = normalize(eye.sub(positionLocal));
    const facing = clamp(dot(N, V), 0.0, 1.0);
    const rawRay = reflect(V.negate(), N);
    const ray = vec3(rawRay.x, rawRay.y.abs(), rawRay.z);
    const sun = weather.uSunDirLocal;
    const day = tslSunlightDay(sun.y);
    const twilight = tslTwilightLight(sun.y);
    let skyCol: any = sky.skyLight(ray, sun, day, twilight);
    skyCol = select(
      weather.uLite.or(twilight.lessThanEqual(0.001)),
      skyCol,
      sky.thinClouds(skyCol, ray, positionLocal, day, twilight)
    );
    skyCol = sky.cloudFront(skyCol, ray, positionLocal, weather.uCoastalHaze.rgb);

    const bottom = p.sub(slope.mul(0.58));
    const silt = weatherTex.sample(bottom.mul(0.066)).r;
    const sand = weatherTex.sample(bottom.mul(0.41)).r;
    const depth = max(float(0.0), float(1.0).sub(radialFrac).add(silt.sub(0.5).mul(0.17)));
    const mud = mix(vec3(0.075, 0.085, 0.032), vec3(0.34, 0.236, 0.106), sand);
    const baseWater = mix(vec3(0.012, 0.045, 0.042), vec3(0.032, 0.11, 0.082), silt);
    const water = mix(baseWater, mud, exp(depth.mul(-8.0).div(max(float(0.42), facing))));
    const shade = uBed.sample(p.sub(uBounds.xy).div(uBounds.zw).add(0.5)).r;
    const clear = float(1.0).sub(max(weather.uConditions.x, weather.uConditions.y));
    const moon = weather.uMoonPhase.mul(smoothstep(0.0, 0.14, weather.uMoonDirLocal.y));
    const fresnel = float(0.021).add(pow(float(1.0).sub(facing), 5.0).mul(0.979));
    let col: any = water.mul(float(0.042).add(moon.mul(0.08)).add(day.mul(float(0.36).add(clear.mul(0.58)))));
    col = mix(col, skyCol.mul(vec3(0.68, 0.82, 0.85)), fresnel);
    const glint = pow(max(float(0.0), dot(ray, sun)), 940.0);
    col = col.add(tslSolarTint(sun.y).mul(glint).mul(3.0).mul(clear).mul(smoothstep(0.0, 0.04, sun.y)));
    col = col.add(vec3(0.58, 0.75, 1.0).mul(moon).mul(clear).mul(pow(max(float(0.0), dot(ray, weather.uMoonDirLocal)), 600.0)));
    return col.mul(mix(float(0.31), float(1.0), shade)).mul(float(0.69).add(smoothstep(0.0, 0.05, depth).mul(0.31)));
  })();

  mat.opacityNode = weather.uOpacity;
  return attachUniforms(mat, {
    ...weather,
    uBed,
    uBounds,
    uHeronRipple,
    uFishRipple,
  });
}
