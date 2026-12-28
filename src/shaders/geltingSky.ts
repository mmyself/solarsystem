import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  atan,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  inversesqrt,
  length,
  max,
  min,
  mix,
  modelWorldMatrixInverse,
  normalize,
  positionLocal,
  pow,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
  Discard,
} from 'three/tsl';
import { fbm2D, makePerm, makeRandom } from '../scene/proceduralTextures.ts';
import { tslNoise2D } from './tslHelpers.ts';

// Helper type alias to avoid narrowing ConstNode/JoinNode in TSL helpers
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TslVal = any;

const weatherSeed = makePerm(5823);
const cloudBaseM = 950;
const weatherSizeM = 6800;

// Tileable coverage, its two slopes (also used for wavelets), and independent volume noise.
function createWeatherTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const random = makeRandom(1123);
  const index = (x: number, y: number) => ((y & 255) * size + (x & 255)) * 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = index(x, y);
      data[i] = Math.round(255 * fbm2D(x / size, y / size, weatherSeed, 5, 8));
      data[i + 3] = random() * 256;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = index(x, y);
      data[i + 1] = THREE.MathUtils.clamp(128 + 6 * (data[index(x + 1, y)] - data[index(x - 1, y)]), 0, 255);
      data[i + 2] = THREE.MathUtils.clamp(128 + 6 * (data[index(x, y + 1)] - data[index(x, y - 1)]), 0, 255);
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export function createCoastalUniforms() {
  return {
    uWeather: texture(createWeatherTexture()),
    uWind: uniform(new THREE.Vector2()),
    uConditions: uniform(new THREE.Vector4(0, 0, 0, 0)),
    uClearSky: uniform(1),
    uCoastalHaze: uniform(new THREE.Vector4(0, 0, 0, 0)),
    uWaveTime: uniform(0),
    uTime: uniform(0),
    uSunDirLocal: uniform(new THREE.Vector3()),
    uMoonDirLocal: uniform(new THREE.Vector3()),
    uMoonPhase: uniform(0),
    uOpacity: uniform(1),
    uLite: uniform(false),
  };
}

export type CoastalUniforms = ReturnType<typeof createCoastalUniforms>;

export function coastalSunlight(uniforms: CoastalUniforms, x: number, z: number): number {
  const sun = uniforms.uSunDirLocal.value;
  const wind = uniforms.uWind.value;
  const offset = cloudBaseM / Math.max(0.08, sun.y);
  const coverage = fbm2D(
    (x + sun.x * offset + wind.x) / weatherSizeM,
    (z + sun.z * offset + wind.y) / weatherSizeM,
    weatherSeed, 5, 8
  );
  return 1 - 0.65 * THREE.MathUtils.smoothstep(coverage, 0.46, 0.66) * (1 - uniforms.uClearSky.value);
}

/** Camera position transformed into the unscaled local coast frame (eye-exact in XR & drone flight). */
export function coastalEyeNode() {
  return modelWorldMatrixInverse.mul(vec4(cameraPosition, 1.0)).xyz;
}

export const tslSunlightDay = (altitude: TslVal) =>
  smoothstep(0.018, 0.20, altitude);

export const tslTwilightLight = (altitude: TslVal) =>
  smoothstep(-0.245, -0.015, altitude);

export const tslSolarTint = (altitude: TslVal) =>
  mix(vec3(1.0, 0.22, 0.045), vec3(1.0, 0.84, 0.59), smoothstep(-0.018, 0.15, altitude));

export function createCoastalSkyTsl(uniforms: CoastalUniforms) {
  const weatherTex = uniforms.uWeather;
  const coverage = (p: TslVal) =>
    weatherTex.sample(vec2(p).add(uniforms.uWind).div(weatherSizeM).add(0.5 / 256.0)).level(float(0)).r;

  const skyLight = Fn(([rayIn, sunIn, dayIn, twilightIn]: [any, any, any, any]) => {
    const ray = vec3(rayIn);
    const sun = vec3(sunIn);
    const day = float(dayIn);
    const twilight = float(twilightIn);

    const elevation = max(float(0.0), ray.y);
    const mu = clamp(dot(ray, sun), -1.0, 1.0);
    const airMass = inversesqrt(elevation.mul(elevation).add(0.014));
    const transmission = exp(vec3(0.085, 0.162, 0.32).negate().mul(airMass));
    const rayleigh = vec3(1.0).sub(transmission).mul(vec3(0.53, 0.91, 1.48)).mul(float(0.93).add(mu.mul(mu).mul(0.45)));
    const mie = float(0.018).div(pow(max(float(0.045), float(1.64).sub(mu.mul(1.6))), 1.5));
    const horizon = exp(elevation.negate().mul(7.0));
    const noon = mix(rayleigh, vec3(0.61, 0.78, 0.94), horizon.mul(0.91)).add(vec3(1.0, 0.89, 0.72).mul(mie));

    const facing = max(mu, float(0.0));
    const sunset = smoothstep(-0.14, 0.015, sun.y);
    const west = pow(facing, 4.0);
    const belt = elevation.add(min(sun.y, float(0.0)).mul(0.55)).sub(0.075).mul(12.0);
    const dusk0 = mix(vec3(0.007, 0.018, 0.073), vec3(0.063, 0.14, 0.31), sunset);
    const dusk1 = dusk0
      .add(vec3(0.092, 0.126, 0.22).mul(horizon))
      .add(vec3(0.29, 0.077, 0.065).mul(exp(belt.mul(belt).negate())).mul(max(mu.negate(), float(0.0))).mul(sunset));
    const amber = facing.mul(exp(elevation.negate().mul(4.5))).mul(smoothstep(-0.17, -0.035, sun.y));
    const dusk = dusk1
      .mul(vec3(1.0).sub(vec3(0.1, 0.48, 0.99).mul(amber)))
      .add(vec3(0.49, 0.102, 0.019).mul(float(0.19).add(west)).mul(exp(elevation.negate().mul(5.8))).mul(sunset))
      .add(vec3(0.96, 0.245, 0.025).mul(west).mul(amber).mul(exp(elevation.negate().mul(9.0))))
      .add(vec3(1.0, 0.42, 0.075).mul(mie.mul(0.36).add(pow(facing, 800.0).mul(1.35))).mul(sunset));

    const moon = max(dot(ray, uniforms.uMoonDirLocal), float(0.0));
    const moonlight = uniforms.uMoonPhase.mul(smoothstep(-0.01, 0.18, uniforms.uMoonDirLocal.y));
    const night = vec3(0.002, 0.005, 0.016)
      .add(vec3(0.017, 0.034, 0.064).mul(horizon))
      .add(
        vec3(0.32, 0.51, 0.85)
          .mul(moonlight)
          .mul(float(0.013).add(pow(moon, 38.0).mul(0.21)).add(pow(moon, 1200.0).mul(1.5)))
      );
    return mix(mix(night, dusk, twilight), noon, day);
  });

  const cloudLight = Fn(([brightnessIn, dayIn, twilightIn, towardSunIn]: [any, any, any, any]) => {
    const brightness = float(brightnessIn);
    const day = float(dayIn);
    const twilight = float(twilightIn);
    const towardSun = float(towardSunIn);
    const sunlit = mix(vec3(0.19, 0.25, 0.34), vec3(1.95, 1.91, 1.84), brightness);
    const rim = smoothstep(-0.105, -0.012, uniforms.uSunDirLocal.y);
    const shade = mix(vec3(0.008, 0.016, 0.042), vec3(0.105, 0.075, 0.112), rim);
    const edge = vec3(1.0, 0.38, 0.088).mul(rim).mul(float(0.59).add(towardSun.mul(1.12)));
    return mix(shade.add(vec3(0.11, 0.093, 0.13).add(edge).mul(brightness).mul(twilight)), sunlit, day);
  });

  const thinClouds = Fn(([skyIn, rayIn, originIn, dayIn, twilightIn]: [any, any, any, any, any]) => {
    const ray = vec3(rayIn);
    const origin = vec3(originIn);
    const p = origin.xz.add(ray.xz.mul(float(cloudBaseM).sub(origin.y).div(max(ray.y, float(0.025)))));
    const mask = coverage(p).add(coverage(p.mul(4.1)).sub(0.5).mul(0.16));
    const light = float(0.72).sub(smoothstep(0.49, 0.74, mask).mul(0.5));
    const towardSun = max(float(0.0), dot(ray, uniforms.uSunDirLocal));
    return mix(
      vec3(skyIn),
      cloudLight(light, dayIn, twilightIn, towardSun),
      smoothstep(0.45, 0.63, mask).mul(smoothstep(0.015, 0.19, ray.y)).mul(0.83).mul(float(1.0).sub(uniforms.uClearSky))
    );
  });

  const cloudFront = Fn(([skyIn, rayIn, eyeIn, hazeIn]: [any, any, any, any]) => {
    const sky = vec3(skyIn);
    const ray = vec3(rayIn);
    const eye = vec3(eyeIn);
    const haze = vec3(hazeIn);
    const elevation = max(float(0.0), ray.y);
    const p = eye.xz.add(ray.xz.mul(max(float(20.0), float(510.0).sub(eye.y))).mul(inversesqrt(elevation.mul(elevation).add(0.005))));
    const baseBillow = coverage(p.mul(0.74)).add(coverage(p.mul(2.3)).sub(0.5).mul(0.47));
    const fineBillow = select(
      uniforms.uLite,
      float(0.0),
      coverage(p.mul(6.2)).sub(0.5).mul(0.24)
    );
    const billow = baseBillow.add(fineBillow);
    const edge = uniforms.uConditions.x
      .mul(2.7)
      .sub(1.42)
      .sub(ray.z.mul(0.77))
      .add(billow.sub(0.5).mul(1.18).mul(smoothstep(0.015, 0.15, elevation)));
    const cover = smoothstep(0.0, 0.58, edge).mul(smoothstep(0.0, 0.23, uniforms.uConditions.x));
    const shade = mix(float(1.34), float(0.19), smoothstep(0.25, 0.76, billow)).mul(float(1.0).sub(uniforms.uConditions.w.mul(0.51)));
    const deck = haze.mul(mix(float(1.0), shade, smoothstep(0.0, 0.22, ray.y)));
    return select(uniforms.uConditions.x.lessThanEqual(0.0), sky, mix(sky, deck, cover));
  });

  return { coverage, skyLight, cloudLight, thinClouds, cloudFront };
}

/** Shared 6-color physical auroral emission curtain (NW -> N -> NE northern horizon). */
export function createAuroraLightTsl(uTime: TslVal) {
  return Fn(([dIn, opacityIn]: [any, any]) => {
    const d = vec3(dIn);
    const opacity = float(opacityIn);
    const northFocus = smoothstep(0.18, 0.78, d.z.negate());
    const inBand = d.y.greaterThanEqual(0.075).and(d.y.lessThanEqual(0.78)).and(northFocus.greaterThanEqual(0.01));

    const az = atan(d.x, d.z.negate());
    const foldA = az.mul(3.4).add(sin(az.mul(1.9).add(uTime.mul(0.08))).mul(0.75));
    const foldB = az.mul(4.8).sub(cos(az.mul(1.5).sub(uTime.mul(0.065))).mul(0.65));

    const nA1 = tslNoise2D(vec2(foldA.add(uTime.mul(0.055)), 1.7));
    const nA2 = tslNoise2D(vec2(az.mul(9.5).sub(uTime.mul(0.095)), d.y.mul(2.2).sub(uTime.mul(0.045))));
    const curtainA = smoothstep(0.30, 0.84, nA1.mul(0.54).add(nA2.mul(0.46)));
    const raysA = float(0.58).add(sin(az.mul(34.0).add(nA1.mul(9.0)).add(uTime.mul(0.42))).mul(0.42));
    const hBandA = smoothstep(0.085, 0.175, d.y).mul(float(1.0).sub(smoothstep(0.28, 0.56, d.y)));
    const bandA = curtainA.mul(raysA).mul(hBandA);

    const nB1 = tslNoise2D(vec2(foldB.sub(uTime.mul(0.045)), 4.3));
    const nB2 = tslNoise2D(vec2(az.mul(7.6).add(uTime.mul(0.075)), d.y.mul(1.5).sub(uTime.mul(0.035))));
    const curtainB = smoothstep(0.34, 0.85, nB1.mul(0.58).add(nB2.mul(0.42)));
    const raysB = float(0.62).add(sin(az.mul(24.0).sub(nB1.mul(7.5)).sub(uTime.mul(0.32))).mul(0.38));
    const hBandB = smoothstep(0.18, 0.30, d.y).mul(float(1.0).sub(smoothstep(0.48, 0.76, d.y)));
    const bandB = curtainB.mul(raysB).mul(hBandB);

    const cycle = uTime.mul(0.082);
    const cyanPhase = pow(float(0.5).add(cos(cycle).mul(0.5)), 1.5);
    const goldPhase = pow(float(0.5).add(cos(cycle.sub(2.0944)).mul(0.5)), 1.8);
    const redPhase = pow(float(0.5).add(cos(cycle.sub(4.1888)).mul(0.5)), 1.8);

    const goldWave = float(0.5).add(sin(az.mul(1.8).sub(uTime.mul(0.085)).add(nA1.mul(2.4))).mul(0.5));
    const redWave = float(0.5).add(sin(az.mul(1.4).add(uTime.mul(0.065)).add(nB1.mul(2.2))).mul(0.5));
    const pinkWave = float(0.5).add(sin(az.mul(2.6).add(uTime.mul(0.105)).sub(nA2.mul(2.0))).mul(0.5));
    const cyanWave = float(0.5).add(sin(az.mul(2.8).sub(uTime.mul(0.110)).add(nA1.mul(2.6))).mul(0.5));

    const magentaFringe = vec3(0.98, 0.22, 0.60);
    const emeraldGreen = vec3(0.14, 0.96, 0.50);
    const goldenYellow = vec3(0.98, 0.88, 0.22);
    const cyanBlue = vec3(0.14, 0.78, 1.00);
    const crimsonRed = vec3(0.96, 0.14, 0.22);
    const royalViolet = vec3(0.58, 0.22, 0.96);

    const lowerFringe = smoothstep(0.085, 0.135, d.y).mul(float(1.0).sub(smoothstep(0.145, 0.215, d.y)));
    const coreBand = smoothstep(0.12, 0.20, d.y).mul(float(1.0).sub(smoothstep(0.29, 0.46, d.y)));
    const midBand = smoothstep(0.17, 0.28, d.y).mul(float(1.0).sub(smoothstep(0.40, 0.60, d.y)));
    const highBand = smoothstep(0.25, 0.46, d.y);
    const tipBand = smoothstep(0.36, 0.70, d.y);

    const goldMask = clamp(float(0.16).add(goldPhase.mul(0.78).mul(float(0.45).add(goldWave.mul(0.55)))), 0.0, 0.92).mul(coreBand);
    const pinkMask = lowerFringe.mul(float(0.28).add(pinkWave.mul(0.5).add(redPhase.mul(0.5)).mul(0.62)));
    const cyanMask = clamp(float(0.10).add(cyanPhase.mul(0.58).mul(float(0.45).add(cyanWave.mul(0.55)))), 0.0, 0.68).mul(midBand);
    const redAmt = clamp(float(0.22).add(redPhase.mul(0.74).mul(float(0.45).add(redWave.mul(0.55)))), 0.0, 0.96);

    let colA: TslVal = mix(emeraldGreen, goldenYellow, goldMask);
    colA = mix(colA, magentaFringe, pinkMask);
    colA = mix(colA, cyanBlue, cyanMask);

    const upperCrown = mix(crimsonRed, royalViolet, tipBand.mul(float(0.48).add(sin(uTime.mul(0.075).add(az)).mul(0.52))));
    colA = mix(colA, upperCrown, highBand.mul(redAmt).mul(0.88));

    let colB: TslVal = mix(mix(goldenYellow, crimsonRed, smoothstep(0.20, 0.40, d.y)), upperCrown, 0.65);
    colB = mix(colB, emeraldGreen, float(1.0).sub(smoothstep(0.18, 0.34, d.y)).mul(0.55).mul(float(0.45).add(cyanPhase.mul(0.55))));

    const totalBand = bandA.add(bandB.mul(0.78));
    const wSum = max(totalBand, float(1e-4));
    const col = colA.mul(bandA).add(colB.mul(bandB.mul(0.78))).div(wSum);
    const alpha = clamp(totalBand.mul(northFocus).mul(opacity).mul(0.68), 0.0, 0.95);
    return select(inBand, vec4(col.mul(alpha).mul(1.48), alpha), vec4(0.0));
  });
}

export function createGeltingSky(uniforms: CoastalUniforms): MeshBasicNodeMaterial {
  const sky = createCoastalSkyTsl(uniforms);
  const weatherTex = uniforms.uWeather;

  const volumeNoise = Fn(([pIn]: [any]) => {
    const p = vec3(pIn);
    const i = floor(p);
    const f0 = fract(p);
    const f = f0.mul(f0).mul(float(3.0).sub(f0.mul(2.0)));
    const stride = vec2(37.0, 17.0);
    const u = i.xz.add(f.xz).add(stride.mul(i.y)).add(0.5);
    const a = weatherTex.sample(u.div(256.0)).level(float(0)).a;
    const b = weatherTex.sample(u.add(stride).div(256.0)).level(float(0)).a;
    return mix(a, b, f.y);
  });

  const mat = new MeshBasicNodeMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });

  const outNode = Fn(() => {
    const eye = coastalEyeNode();
    const ray = normalize(positionLocal.sub(eye));
    If(ray.y.lessThan(-0.14), () => {
      Discard();
    });
    const sun = uniforms.uSunDirLocal;
    const day = tslSunlightDay(sun.y);
    const twilight = tslTwilightLight(sun.y);
    const colVar = sky.skyLight(ray, sun, day, twilight).toVar();

    const radius = length(ray.sub(sun));
    const disc = float(1.0).sub(smoothstep(0.0042, 0.0051, radius));
    colVar.addAssign(tslSolarTint(sun.y).mul(16.0).mul(disc).mul(smoothstep(-0.008, 0.003, ray.y)));

    If(ray.y.greaterThan(0.012).and(twilight.greaterThan(0.001)).and(uniforms.uClearSky.lessThan(0.999)), () => {
      const thin = sky.thinClouds(colVar, ray, eye, day, twilight);
      const hazeMask = smoothstep(0.012, 0.18, ray.y);
      const stepM = float(340.0).div(max(ray.y, float(0.09)).mul(12.0));
      const t = float(cloudBaseM).sub(eye.y).div(ray.y).add(stepM.mul(0.5)).toVar();
      const transmittance = float(1.0).toVar();
      const scattered = vec3(0.0).toVar();
      const towardSun = max(float(0.0), dot(ray, sun));

      Loop(12, () => {
        const p = eye.add(ray.mul(t));
        const h = p.y.sub(cloudBaseM).div(340.0);
        const base = sky.coverage(p.xz);
        t.addAssign(stepM);
        If(base.greaterThanEqual(0.34).and(transmittance.greaterThanEqual(0.02)), () => {
          const q = p.add(vec3(uniforms.uWind.x, 0.0, uniforms.uWind.y));
          const billow = volumeNoise(q.mul(0.006));
          const detail = volumeNoise(q.mul(0.023).add(4.7));
          const shape = base.add(billow.sub(0.5).mul(0.27)).add(detail.sub(0.5).mul(0.14));
          const profile = h.mul(h).mul(0.33).add(float(1.0).sub(smoothstep(0.0, 0.13, h)).mul(0.09));
          const density = smoothstep(0.48, 0.69, shape.sub(profile));
          const shadow = smoothstep(0.44, 0.69, sky.coverage(p.xz.add(sun.xz.mul(155.0))).sub(h.mul(0.18)));
          const lit = clamp(float(0.57).add(h.mul(0.55)).sub(shadow.mul(0.45)).sub(density.mul(0.14)), 0.0, 1.0);
          const extinction = float(1.0).sub(exp(density.mul(stepM).mul(0.026).negate()));
          scattered.addAssign(transmittance.mul(extinction).mul(sky.cloudLight(lit, day, twilight, towardSun)));
          transmittance.mulAssign(float(1.0).sub(extinction));
        });
      });
      const vol = mix(colVar, colVar.mul(transmittance).add(scattered), hazeMask);
      colVar.assign(mix(colVar, select(uniforms.uLite, thin, vol), twilight.mul(float(1.0).sub(uniforms.uClearSky))));
    });

    // Clean summer-day default: 2-3 tiny delicate fair-weather wisps low on the far horizon (zero raymarch cost)
    If(
      ray.y.greaterThan(0.014)
        .and(ray.y.lessThan(0.118))
        .and(twilight.greaterThan(0.001))
        .and(uniforms.uClearSky.greaterThan(0.01)),
      () => {
        const az = atan(ray.x, ray.z.negate());
        const farP = eye.xz.add(ray.xz.mul(float(1100.0).div(max(ray.y, float(0.045)))));
        const wispNoise = sky.coverage(farP.mul(0.85)).add(sky.coverage(farP.mul(2.4)).sub(0.5).mul(0.28));
        const pocket = pow(max(float(0.0), sin(az.mul(2.0).add(0.65))), 2.6);
        const band = smoothstep(0.016, 0.048, ray.y).mul(float(1.0).sub(smoothstep(0.068, 0.114, ray.y)));
        const wispAlpha = smoothstep(0.60, 0.78, wispNoise)
          .mul(pocket)
          .mul(band)
          .mul(0.56)
          .mul(uniforms.uClearSky)
          .mul(twilight);
        const towardSun = max(float(0.0), dot(ray, sun));
        colVar.assign(mix(colVar, sky.cloudLight(float(0.92), day, twilight, towardSun), wispAlpha));
      }
    );

    const horizon = exp(max(ray.y, float(0.0)).negate().mul(5.0));
    const moonGlow = uniforms.uMoonPhase
      .mul(smoothstep(0.0, 0.12, uniforms.uMoonDirLocal.y))
      .mul(pow(max(float(0.0), dot(ray, uniforms.uMoonDirLocal)), 40.0));
    const nightAlpha = min(float(0.92), float(0.075).add(horizon.mul(0.73)).add(moonGlow.mul(0.56)));
    const baseAlpha = mix(mix(nightAlpha, float(0.91).add(horizon.mul(0.09)), twilight), float(1.0), day);

    const fronted = sky.cloudFront(colVar, ray, eye, uniforms.uCoastalHaze.rgb);
    const mist = uniforms.uConditions.y.mul(float(1.0).sub(smoothstep(0.0, 0.55, ray.y).mul(0.36)));
    const finalCol = mix(fronted, uniforms.uCoastalHaze.rgb, mist);
    const finalAlpha = mix(baseAlpha, float(1.0), max(uniforms.uConditions.x, mist)).mul(uniforms.uOpacity);
    return vec4(finalCol, finalAlpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  // Note: Loop body must avoid JS `let` mutations on ConstNode
  return mat;
}
