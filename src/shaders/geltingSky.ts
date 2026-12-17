import * as THREE from 'three';
import { fbm2D, makePerm, makeRandom } from '../scene/proceduralTextures.ts';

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
    uWeather: { value: createWeatherTexture() },
    uWind: { value: new THREE.Vector2() },
    uConditions: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCoastalHaze: { value: new THREE.Vector4(0, 0, 0, 0) },
    uWaveTime: { value: 0 },
    uTime: { value: 0 },
    uSunDirLocal: { value: new THREE.Vector3() },
    uMoonDirLocal: { value: new THREE.Vector3() },
    uMoonPhase: { value: 0 },
    uOpacity: { value: 1 },
    uLite: { value: false },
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
  return 1 - 0.65 * THREE.MathUtils.smoothstep(coverage, 0.46, 0.66);
}

// Both meshes live in the unscaled coast frame. Inverting the rigid view transform
// here follows the actual camera, including each eye in XR and the drone in flight.
export const coastalEyeGLSL = /* glsl */ `
  vec3 coastalEye() {
    return -modelViewMatrix[3].xyz * mat3(modelViewMatrix);
  }
`;

export const coastalSkyGLSL = /* glsl */ `
  uniform sampler2D uWeather;
  uniform vec2 uWind;
  uniform vec4 uConditions;
  uniform vec4 uCoastalHaze;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uSunDirLocal;
  uniform vec3 uMoonDirLocal;
  uniform float uMoonPhase;
  uniform bool uLite;
  const float cloudBase = ${cloudBaseM.toFixed(1)};
  const float weatherSize = ${weatherSizeM.toFixed(1)};

  float coverage(vec2 p) {
    return textureLod(uWeather, (p + uWind) / weatherSize + 0.5 / 256.0, 0.0).r;
  }

  float sunlightDay(float altitude) { return smoothstep(0.018, 0.20, altitude); }
  float twilightLight(float altitude) { return smoothstep(-0.245, -0.015, altitude); }

  vec3 solarTint(float altitude) {
    return mix(vec3(1.0, 0.22, 0.045), vec3(1.0, 0.84, 0.59), smoothstep(-0.018, 0.15, altitude));
  }

  vec3 skyLight(vec3 ray, vec3 sun, float day, float twilight) {
    float elevation = max(0.0, ray.y);
    float mu = clamp(dot(ray, sun), -1.0, 1.0);
    float airMass = inversesqrt(elevation * elevation + 0.014);
    vec3 transmission = exp(-vec3(0.085, 0.162, 0.32) * airMass);
    vec3 rayleigh = (1.0 - transmission) * vec3(0.53, 0.91, 1.48) * (0.93 + 0.45 * mu * mu);
    float mie = 0.018 / pow(max(0.045, 1.64 - 1.6 * mu), 1.5);
    float horizon = exp(-elevation * 7.0);
    vec3 noon = mix(rayleigh, vec3(0.61, 0.78, 0.94), horizon * 0.91);
    noon += vec3(1.0, 0.89, 0.72) * mie;
    if (day >= 1.0) return noon;
    float facing = max(mu, 0.0);
    float sunset = smoothstep(-0.14, 0.015, sun.y);
    float west = pow(facing, 4.0);
    float belt = (elevation + 0.55 * min(sun.y, 0.0) - 0.075) * 12.0;
    vec3 dusk = mix(vec3(0.007, 0.018, 0.073), vec3(0.063, 0.14, 0.31), sunset);
    dusk += vec3(0.092, 0.126, 0.22) * horizon;
    // The rose-coloured Belt of Venus rises above Earth's shadow opposite the Sun.
    dusk += vec3(0.29, 0.077, 0.065) * exp(-belt * belt) * max(-mu, 0.0) * sunset;
    float amber = facing * exp(-elevation * 4.5) * smoothstep(-0.17, -0.035, sun.y);
    dusk *= 1.0 - amber * vec3(0.1, 0.48, 0.99);
    dusk += vec3(0.49, 0.102, 0.019) * (0.19 + west) * exp(-elevation * 5.8) * sunset;
    dusk += vec3(0.96, 0.245, 0.025) * west * amber * exp(-elevation * 9.0);
    dusk += vec3(1.0, 0.42, 0.075) * (0.36 * mie + 1.35 * pow(facing, 800.0)) * sunset;

    float moon = max(dot(ray, uMoonDirLocal), 0.0);
    float moonlight = uMoonPhase * smoothstep(-0.01, 0.18, uMoonDirLocal.y);
    vec3 night = vec3(0.002, 0.005, 0.016) + vec3(0.017, 0.034, 0.064) * horizon;
    night += vec3(0.32, 0.51, 0.85) * moonlight *
             (0.013 + 0.21 * pow(moon, 38.0) + 1.5 * pow(moon, 1200.0));
    return mix(mix(night, dusk, twilight), noon, day);
  }

  vec3 cloudLight(float brightness, float day, float twilight, float towardSun) {
    vec3 sunlit = mix(vec3(0.19, 0.25, 0.34), vec3(1.95, 1.91, 1.84), brightness);
    float rim = smoothstep(-0.105, -0.012, uSunDirLocal.y);
    vec3 shade = mix(vec3(0.008, 0.016, 0.042), vec3(0.105, 0.075, 0.112), rim);
    vec3 edge = vec3(1.0, 0.38, 0.088) * rim * (0.59 + 1.12 * towardSun);
    return mix(shade + (vec3(0.11, 0.093, 0.13) + edge) * brightness * twilight, sunlit, day);
  }

  vec3 thinClouds(vec3 sky, vec3 ray, vec3 origin, float day, float twilight) {
    vec2 p = origin.xz + ray.xz * (cloudBase - origin.y) / max(ray.y, 0.025);
    float mask = coverage(p) + 0.16 * (coverage(p * 4.1) - 0.5);
    float light = 0.72 - 0.5 * smoothstep(0.49, 0.74, mask);
    return mix(sky, cloudLight(light, day, twilight, max(0.0, dot(ray, uSunDirLocal))),
               0.83 * smoothstep(0.45, 0.63, mask) * smoothstep(0.015, 0.19, ray.y));
  }

  // A lower deck moves inland from the Baltic (-Z), ahead of the rain.
  vec3 cloudFront(vec3 sky, vec3 ray, vec3 eye, vec3 haze) {
    if (uConditions.x <= 0.0) return sky;
    float elevation = max(0.0, ray.y);
    vec2 p = eye.xz + ray.xz * max(20.0, 510.0 - eye.y) * inversesqrt(elevation * elevation + 0.005);
    float billow = coverage(p * 0.74) + 0.47 * (coverage(p * 2.3) - 0.5);
    if (!uLite) billow += 0.24 * (coverage(p * 6.2) - 0.5);
    float edge = uConditions.x * 2.7 - 1.42 - 0.77 * ray.z
               + 1.18 * (billow - 0.5) * smoothstep(0.015, 0.15, elevation);
    float cover = smoothstep(0.0, 0.58, edge) * smoothstep(0.0, 0.23, uConditions.x);
    float shade = mix(1.34, 0.19, smoothstep(0.25, 0.76, billow)) * (1.0 - 0.51 * uConditions.w);
    vec3 deck = haze * mix(1.0, shade, smoothstep(0.0, 0.22, ray.y));
    return mix(sky, deck, cover);
  }
`;

export function createGeltingSky(uniforms: CoastalUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      ${coastalEyeGLSL}
      varying vec3 vEye;
      varying vec3 vRay;
      void main() {
        vEye = coastalEye();
        vRay = position - vEye;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      ${coastalSkyGLSL}
      varying vec3 vEye;
      varying vec3 vRay;

      float volumeNoise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        vec2 stride = vec2(37.0, 17.0);
        vec2 uv = i.xz + f.xz + stride * i.y + 0.5;
        return mix(textureLod(uWeather, uv / 256.0, 0.0).a,
                   textureLod(uWeather, (uv + stride) / 256.0, 0.0).a, f.y);
      }

      vec3 cumulus(vec3 sky, vec3 ray, vec3 sun, float day, float twilight) {
        if (uLite) return thinClouds(sky, ray, vEye, day, twilight);
        float haze = smoothstep(0.012, 0.18, ray.y);
        float stepM = 340.0 / (20.0 * max(ray.y, 0.09));
        float jitter = 0.22 + 0.56 * textureLod(uWeather, gl_FragCoord.xy / 256.0, 0.0).a;
        float t = (cloudBase - vEye.y) / ray.y + stepM * jitter;
        float transmittance = 1.0;
        vec3 scattered = vec3(0.0);
        float towardSun = max(0.0, dot(ray, sun));
        for (int i = 0; i < 20; ++i) {
          vec3 p = vEye + t * ray;
          float h = (p.y - cloudBase) / 340.0;
          float base = coverage(p.xz);
          t += stepM;
          if (base < 0.34) continue;
          vec3 q = p + vec3(uWind.x, 0.0, uWind.y);
          float billow = volumeNoise(q * 0.006);
          float detail = volumeNoise(q * 0.023 + 4.7);
          float shape = base + 0.27 * (billow - 0.5) + 0.14 * (detail - 0.5)
                      + 0.06 * (volumeNoise(q * 0.081) - 0.5);
          float profile = 0.33 * h * h + 0.09 * (1.0 - smoothstep(0.0, 0.13, h));
          float density = smoothstep(0.48, 0.69, shape - profile);
          float shadow = smoothstep(0.44, 0.69, coverage(p.xz + sun.xz * 155.0) - 0.18 * h);
          float lit = clamp(0.57 + h * 0.55 - shadow * 0.45 - density * 0.14, 0.0, 1.0);
          float extinction = 1.0 - exp(-density * stepM * 0.022);
          scattered += transmittance * extinction * cloudLight(lit, day, twilight, towardSun);
          transmittance *= 1.0 - extinction;
          if (transmittance < 0.015) break;
        }
        return mix(sky, sky * transmittance + scattered, haze);
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 ray = normalize(vRay);
        if (ray.y < -0.14) discard;
        vec3 sun = uSunDirLocal;
        float day = sunlightDay(sun.y);
        float twilight = twilightLight(sun.y);
        vec3 col = skyLight(ray, sun, day, twilight);
        float radius = length(ray - sun);
        float edge = max(fwidth(radius) * 0.6, 0.00035);
        float disc = 1.0 - smoothstep(0.00465 - edge, 0.00465 + edge, radius);
        col += solarTint(sun.y) * 16.0 * disc * smoothstep(-0.008, 0.003, ray.y);
        if (ray.y > 0.012 && twilight > 0.001) {
          col = mix(col, cumulus(col, ray, sun, day, twilight), twilight);
        }
        float horizon = exp(-max(ray.y, 0.0) * 5.0);
        float moonGlow = uMoonPhase * smoothstep(0.0, 0.12, uMoonDirLocal.y)
                       * pow(max(0.0, dot(ray, uMoonDirLocal)), 40.0);
        float nightAlpha = min(0.92, 0.075 + 0.73 * horizon + 0.56 * moonGlow);
        float alpha = mix(mix(nightAlpha, 0.91 + horizon * 0.09, twilight), 1.0, day);
        col = cloudFront(col, ray, vEye, uCoastalHaze.rgb);
        float mist = uConditions.y * (1.0 - 0.36 * smoothstep(0.0, 0.55, ray.y));
        col = mix(col, uCoastalHaze.rgb, mist);
        alpha = mix(alpha, 1.0, max(uConditions.x, mist));
        gl_FragColor = vec4(col, alpha * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
