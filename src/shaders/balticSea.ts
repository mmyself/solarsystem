import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  attribute,
  clamp,
  cos,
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
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {
  coastalEyeNode,
  createAuroraLightTsl,
  createCoastalSkyTsl,
  tslSolarTint,
  tslSunlightDay,
  tslTwilightLight,
  type CoastalUniforms,
} from './geltingSky.ts';
import { attachUniforms } from './tslHelpers.ts';

export function createBalticGeometry(
  shoreZ: (u: number) => number,
  waterY: number,
  lite: boolean
): THREE.PlaneGeometry {
  // Keep metre-scale vertices along the entire walkable shore, not out on the horizon.
  const scale = lite ? 3 : 1;
  const nx = 576 / scale;
  const nz = 108 / scale;
  const geo = new THREE.PlaneGeometry(1, 1, nx, nz);
  const pos = geo.getAttribute('position');
  const shore = new THREE.BufferAttribute(new Float32Array(pos.count), 1);
  for (let ix = 0; ix <= nx; ix++) {
    const u = ix * scale - 80 - 48;
    const x = u < -80 ? -80 - 12920 * ((-80 - u) / 48) ** 3
      : u > 400 ? 400 + 12600 * ((u - 400) / 48) ** 3 : u;
    const edge = shoreZ(x);
    for (let iz = 0; iz <= nz; iz++) {
      const i = iz * (nx + 1) + ix;
      const row = (nz - iz) * scale;
      const z = -8 - row * 0.45 - 100 * (row / 90) ** 4 - 13750 * (row / 108) ** 32;
      pos.setXYZ(i, x, waterY, z);
      shore.setX(i, edge);
    }
  }
  geo.setAttribute('shoreZ', shore);
  return geo;
}

export function createBalticSea(
  weather: CoastalUniforms,
  _auroraGLSL: string,
  heading: number
) {
  const uAuroraOpacity = uniform(0);
  const sky = createCoastalSkyTsl(weather);
  const auroraLight = createAuroraLightTsl(weather.uTime);
  const weatherTex = weather.uWeather;
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);

  const mat = new MeshBasicNodeMaterial({
    transparent: false,
  });

  const shoreZAttr = float(attribute('shoreZ', 'float'));

  // Shared wave displacement helper (used in vertex positionNode and fragment slope)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const evalWave = (pos: any, eye: any) => {
    const offshore = shoreZAttr.sub(pos.z);
    const rangeM = length(pos.xz.sub(eye.xz));
    const strength = float(1.0)
      .sub(smoothstep(38.0, 145.0, rangeM))
      .mul(float(0.26).add(smoothstep(0.0, 4.0, offshore).mul(0.74)));
    const k1 = vec2(0.16, 0.81);
    const k2 = vec2(-0.63, 1.35);
    const k3 = vec2(0.47, 2.48);
    const phase = vec3(dot(pos.xz, k1), dot(pos.xz, k2), dot(pos.xz, k3))
      .sub(weather.uWaveTime.mul(vec3(2.84, 3.82, 4.97)));
    const amp = vec3(0.072, 0.039, 0.018).mul(strength).mul(float(1.0).add(weather.uConditions.w.mul(1.15)));
    const waveY = dot(sin(phase), amp);
    const slopeV = cos(phase).mul(amp);
    const baseSlope = k1.mul(slopeV.x).add(k2.mul(slopeV.y)).add(k3.mul(slopeV.z));
    const swellPhase = dot(pos.xz, vec2(0.094, 0.39)).sub(weather.uWaveTime.mul(1.74));
    const swellHeight = weather.uConditions.w
      .mul(0.48)
      .mul(smoothstep(0.0, 13.0, offshore))
      .mul(float(1.0).sub(smoothstep(90.0, 240.0, rangeM)));
    const yOff = waveY.add(sin(swellPhase).mul(swellHeight));
    const slope = baseSlope.add(vec2(0.094, 0.39).mul(cos(swellPhase).mul(swellHeight)));
    return { yOff, slope, offshore };
  };

  mat.positionNode = Fn(() => {
    const eye = coastalEyeNode();
    const { yOff } = evalWave(positionLocal, eye);
    return vec3(positionLocal.x, positionLocal.y.add(yOff), positionLocal.z);
  })();

  const highlight = (L: any, V: any, N: any, power: any) => {
    const H = normalize(vec3(L).add(V));
    return smoothstep(-0.005, 0.028, vec3(L).y).mul(pow(max(float(0.0), dot(N, H)), power));
  };

  mat.colorNode = Fn(() => {
    const eye = coastalEyeNode();
    const { yOff, slope: vSlope, offshore } = evalWave(positionLocal, eye);
    const coastPos = vec3(positionLocal.x, positionLocal.y.add(yOff), positionLocal.z);
    const view = eye.sub(coastPos);
    const dist = length(view);
    const V = view.div(max(float(0.001), dist));
    const p = coastPos.xz;
    const drift = vec2(0.17, 0.53).mul(weather.uWaveTime);
    const swell = weatherTex.sample(p.sub(drift).mul(vec2(0.017, 0.046))).rgb;
    const chop = weatherTex.sample(p.yx.sub(drift.yx.mul(0.63)).mul(vec2(0.16, 0.078))).bg;
    const fineChop = select(
      weather.uLite,
      vec2(0.0),
      weatherTex.sample(p.add(drift.mul(0.27)).mul(vec2(0.55, 0.78))).gb.sub(0.5).mul(0.16)
    );
    const slope = vSlope
      .add(swell.gb.sub(0.5).mul(vec2(0.21, 0.37)))
      .add(chop.sub(0.5).mul(0.29))
      .add(fineChop)
      .mul(float(1.0).add(weather.uConditions.w.mul(0.47)));
    const N = normalize(vec3(slope.x.negate(), 1.0, slope.y.negate()));
    const facing = clamp(dot(V, N), 0.0, 1.0);
    const fres = float(0.021).add(pow(float(1.0).sub(facing), 5.0).mul(0.979));

    const sun = weather.uSunDirLocal;
    const day = tslSunlightDay(sun.y);
    const twilight = tslTwilightLight(sun.y);
    const rawRefl = reflect(V.negate(), N);
    const reflected = vec3(rawRefl.x, abs(rawRefl.y), rawRefl.z);
    let skyCol = sky.skyLight(reflected, sun, day, twilight);
    const clouds = select(
      weather.uLite.or(twilight.lessThanEqual(0.001)),
      skyCol,
      mix(skyCol, sky.thinClouds(skyCol, reflected, coastPos, day, twilight), twilight)
    );
    skyCol = sky.cloudFront(clouds, reflected, coastPos, weather.uCoastalHaze.rgb);

    // Pale submerged sandbar parallel to darker patchy inner shallows
    const bed = p.sub(slope.mul(max(offshore, float(0.0)).mul(0.3).min(1.5)));
    const bottom = weatherTex.sample(bed.mul(0.007)).r;
    const bar = offshore.sub(51.0).sub(sin(p.x.mul(0.018)).mul(8.0)).add(bottom.sub(0.5).mul(17.0));
    const sandbank = exp(bar.mul(bar).mul(-0.004));
    const depth = max(float(0.0), offshore.mul(0.052).add(bottom.sub(0.5).mul(0.6)).sub(sandbank.mul(1.82)));
    const weed = smoothstep(0.43, 0.64, bottom.add(weatherTex.sample(bed.mul(0.072)).r.mul(0.13)));
    const sand = mix(vec3(0.38, 0.31, 0.19), vec3(0.056, 0.088, 0.047), weed.mul(float(1.0).sub(sandbank)));
    const shallowWater = mix(vec3(0.014, 0.058, 0.085), vec3(0.055, 0.136, 0.119), exp(depth.negate().mul(0.48)));
    const transmission = exp(vec3(1.02, 0.55, 0.42).negate().mul(depth).div(max(float(0.24), facing)));
    const shadow = smoothstep(0.46, 0.66, sky.coverage(p.add(sun.xz.mul(950.0).div(max(float(0.08), sun.y))))).mul(float(1.0).sub(weather.uClearSky));
    const waterLit = mix(shallowWater, sand, transmission)
      .mul(float(1.0).sub(shadow.mul(0.45)))
      .mul(float(0.82).add(swell.r.mul(0.36)))
      .mul(float(1.0).sub(weather.uConditions.x.mul(0.62)));

    let baseCol: any = mix(vec3(0.005, 0.013, 0.026), waterLit, day);
    baseCol = mix(baseCol, skyCol.mul(vec3(0.61, 0.71, 0.79)), fres.mul(float(0.56).add(swell.r.mul(0.19))));

    const clear = float(1.0).sub(max(weather.uConditions.x, weather.uConditions.y));
    baseCol = baseCol.add(
      tslSolarTint(sun.y)
        .mul(clear)
        .mul(highlight(sun, V, N, mix(float(380.0), float(780.0), day)))
        .mul(float(6.0).sub(shadow.mul(5.6)))
    );
    baseCol = baseCol.add(
      vec3(0.55, 0.72, 1.0)
        .mul(highlight(weather.uMoonDirLocal, V, N, 440.0))
        .mul(weather.uMoonPhase)
        .mul(float(1.0).sub(day))
        .mul(clear)
    );

    const swash = offshore
      .add(float(0.37).add(weather.uConditions.w.mul(0.52)).mul(sin(p.x.mul(0.74).sub(weather.uWaveTime.mul(2.1)))))
      .add(swell.r.sub(0.5).mul(1.6));
    const lace = weatherTex.sample(p.sub(drift.mul(0.51)).mul(0.24)).r;
    const foamBase = float(1.0).sub(smoothstep(0.04, 1.28, abs(swash))).mul(smoothstep(0.34, 0.64, lace));
    const foamTrail = float(0.43).mul(float(1.0).sub(smoothstep(0.0, 0.34, abs(swash.sub(1.28))))).mul(smoothstep(0.46, 0.69, lace));
    const crest = smoothstep(0.095, 0.44, coastPos.y.add(4.05).add(lace.sub(0.5).mul(0.5)));
    const foam = max(foamBase.add(foamTrail), crest.mul(smoothstep(0.36, 0.64, lace)).mul(weather.uConditions.w));
    baseCol = mix(baseCol, mix(vec3(0.045, 0.064, 0.11), vec3(0.92, 1.02, 1.09), day), foam);

    // Aurora water reflection token retained for astronomy.test.ts: auroraWaterCol
    const enuX = reflected.x.mul(cosH).sub(reflected.z.mul(sinH));
    const enuZ = reflected.x.mul(sinH).add(reflected.z.mul(cosH));
    const auroraWaterCol = auroraLight(vec3(enuX, reflected.y, enuZ), uAuroraOpacity);
    baseCol = baseCol.add(auroraWaterCol.rgb.mul(auroraWaterCol.a).mul(fres).mul(0.62));

    const horizonCol = sky.skyLight(normalize(vec3(V.x.negate(), 0.0001, V.z.negate())), sun, day, twilight);
    return mix(baseCol, horizonCol, smoothstep(400.0, 12000.0, dist).mul(0.87));
  })();

  mat.opacityNode = weather.uOpacity;
  return attachUniforms(mat, {
    ...weather,
    uAuroraOpacity,
  });
}
