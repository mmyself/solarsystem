import * as THREE from 'three';
import { coastalEyeGLSL, coastalSkyGLSL, type CoastalUniforms } from './geltingSky.ts';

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
  auroraGLSL: string,
  heading: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...weather,
      uAuroraOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      ${coastalEyeGLSL}
      uniform float uWaveTime;
      uniform vec4 uConditions;
      attribute float shoreZ;
      varying vec3 vEye;
      varying vec3 vCoastPos;
      varying float vOffshore;
      varying vec2 vSlope;

      void main() {
        vEye = coastalEye();
        vOffshore = shoreZ - position.z;
        vCoastPos = position;
        float rangeM = length(position.xz - vEye.xz);
        float strength = (1.0 - smoothstep(38.0, 145.0, rangeM))
                       * (0.26 + 0.74 * smoothstep(0.0, 4.0, vOffshore));
        vec2 k1 = vec2(0.16, 0.81);
        vec2 k2 = vec2(-0.63, 1.35);
        vec2 k3 = vec2(0.47, 2.48);
        vec3 phase = vec3(dot(position.xz, k1), dot(position.xz, k2), dot(position.xz, k3))
                   - uWaveTime * vec3(2.84, 3.82, 4.97);
        vec3 amplitude = vec3(0.072, 0.039, 0.018) * strength * (1.0 + 1.15 * uConditions.w);
        vCoastPos.y += dot(sin(phase), amplitude);
        vec3 slope = cos(phase) * amplitude;
        vSlope = slope.x * k1 + slope.y * k2 + slope.z * k3;
        float swell = dot(position.xz, vec2(0.094, 0.39)) - uWaveTime * 1.74;
        float height = 0.48 * uConditions.w * smoothstep(0.0, 13.0, vOffshore)
                     * (1.0 - smoothstep(90.0, 240.0, rangeM));
        vCoastPos.y += sin(swell) * height;
        vSlope += cos(swell) * height * vec2(0.094, 0.39);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vCoastPos, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      ${coastalSkyGLSL}
      ${auroraGLSL}
      uniform float uAuroraOpacity;
      uniform float uWaveTime;
      varying vec3 vEye;
      varying vec3 vCoastPos;
      varying float vOffshore;
      varying vec2 vSlope;

      float highlight(vec3 L, vec3 V, vec3 N, float power) {
        vec3 H = normalize(L + V);
        return smoothstep(-0.005, 0.028, L.y) * pow(max(0.0, dot(N, H)), power);
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 view = vEye - vCoastPos;
        float dist = length(view);
        vec3 V = view / max(0.001, dist);
        vec2 p = vCoastPos.xz;
        vec2 drift = vec2(0.17, 0.53) * uWaveTime;
        vec3 swell = texture2D(uWeather, (p - drift) * vec2(0.017, 0.046)).rgb;
        vec2 chop = texture2D(uWeather, (p.yx - drift.yx * 0.63) * vec2(0.16, 0.078)).bg;
        vec2 slope = vSlope + (swell.gb - 0.5) * vec2(0.21, 0.37) + (chop - 0.5) * 0.29;
        if (!uLite) {
          slope += (texture2D(uWeather, (p + drift * 0.27) * vec2(0.55, 0.78)).gb - 0.5) * 0.16;
        }
        slope *= 1.0 + 0.47 * uConditions.w;
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        float facing = clamp(dot(V, N), 0.0, 1.0);
        float fres = 0.021 + 0.979 * pow(1.0 - facing, 5.0);
        vec3 sun = uSunDirLocal;
        float day = sunlightDay(sun.y);
        float twilight = twilightLight(sun.y);
        vec3 reflected = reflect(-V, N);
        reflected.y = abs(reflected.y);
        vec3 sky = skyLight(reflected, sun, day, twilight);
        if (twilight > 0.001 && !uLite) {
          sky = mix(sky, thinClouds(sky, reflected, vCoastPos, day, twilight), twilight);
        }
        sky = cloudFront(sky, reflected, vCoastPos, uCoastalHaze.rgb);

        // A pale submerged sandbar runs parallel to the darker, patchy inner shallows.
        vec2 bed = p - slope * min(1.5, max(vOffshore, 0.0) * 0.3);
        float bottom = texture2D(uWeather, bed * 0.007).r;
        float bar = vOffshore - 51.0 - 8.0 * sin(p.x * 0.018) + (bottom - 0.5) * 17.0;
        float sandbank = exp(-bar * bar * 0.004);
        float depth = max(0.0, vOffshore * 0.052 + (bottom - 0.5) * 0.6 - sandbank * 1.82);
        float weed = smoothstep(0.43, 0.64, bottom + 0.13 * texture2D(uWeather, bed * 0.072).r);
        vec3 sand = mix(vec3(0.38, 0.31, 0.19), vec3(0.056, 0.088, 0.047), weed * (1.0 - sandbank));
        vec3 water = mix(vec3(0.014, 0.058, 0.085), vec3(0.055, 0.136, 0.119), exp(-depth * 0.48));
        vec3 transmission = exp(-vec3(1.02, 0.55, 0.42) * depth / max(0.24, facing));
        water = mix(water, sand, transmission);
        float shadow = smoothstep(0.46, 0.66, coverage(p + sun.xz * cloudBase / max(0.08, sun.y)));
        water *= (1.0 - 0.45 * shadow) * (0.82 + 0.36 * swell.r) * (1.0 - 0.62 * uConditions.x);
        vec3 baseCol = mix(vec3(0.005, 0.013, 0.026), water, day);
        // Occlusion between wave crests limits the bright grazing-angle reflection.
        baseCol = mix(baseCol, sky * vec3(0.61, 0.71, 0.79), fres * (0.56 + 0.19 * swell.r));
        float clear = 1.0 - max(uConditions.x, uConditions.y);
        baseCol += clear * solarTint(sun.y) * highlight(sun, V, N, mix(380.0, 780.0, day)) * (6.0 - shadow * 5.6);
        baseCol += vec3(0.55, 0.72, 1.0) * highlight(uMoonDirLocal, V, N, 440.0)
                 * uMoonPhase * (1.0 - day) * clear;

        float swash = vOffshore + (0.37 + 0.52 * uConditions.w) * sin(0.74 * p.x - 2.1 * uWaveTime) + (swell.r - 0.5) * 1.6;
        float lace = texture2D(uWeather, (p - drift * 0.51) * 0.24).r;
        float foam = (1.0 - smoothstep(0.04, 1.28, abs(swash))) * smoothstep(0.34, 0.64, lace);
        foam += 0.43 * (1.0 - smoothstep(0.0, 0.34, abs(swash - 1.28))) * smoothstep(0.46, 0.69, lace);
        float crest = smoothstep(0.095, 0.44, vCoastPos.y + 4.05 + 0.5 * (lace - 0.5));
        foam = max(foam, crest * smoothstep(0.36, 0.64, lace) * uConditions.w);
        baseCol = mix(baseCol, mix(vec3(0.045, 0.064, 0.11), vec3(0.92, 1.02, 1.09), day), foam);
        if (uAuroraOpacity > 0.005) {
          const float c = ${Math.cos(heading).toFixed(8)};
          const float s = ${Math.sin(heading).toFixed(8)};
          vec3 enu = reflected;
          enu.xz = mat2(c, -s, s, c) * reflected.xz;
          vec4 auroraWaterCol = auroraLight(enu, uAuroraOpacity);
          baseCol += auroraWaterCol.rgb * auroraWaterCol.a * fres * 0.62;
        }
        vec3 horizon = skyLight(normalize(vec3(-V.x, 0.0001, -V.z)), sun, day, twilight);
        baseCol = mix(baseCol, horizon, 0.87 * smoothstep(400.0, 12000.0, dist));
        gl_FragColor = vec4(baseCol, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
