import * as THREE from 'three';
import { coastalEyeGLSL, coastalSkyGLSL, type CoastalUniforms } from './geltingSky.ts';

export function createPondWater(
  weather: CoastalUniforms,
  bed: THREE.Texture,
  bounds: THREE.Vector4,
  heronRipple: THREE.Vector3,
  fishRipple: THREE.Vector3
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...weather,
      uBed: { value: bed },
      uBounds: { value: bounds },
      uHeronRipple: { value: heronRipple },
      uFishRipple: { value: fishRipple },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      ${coastalEyeGLSL}
      attribute float aRadialFrac;
      varying vec3 vEye;
      varying vec3 vCoastPos;
      varying float vRadialFrac;
      void main() {
        vEye = coastalEye();
        vCoastPos = position;
        vRadialFrac = aRadialFrac;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      ${coastalSkyGLSL}
      uniform float uWaveTime;
      uniform vec4 uBounds;
      uniform sampler2D uBed;
      uniform vec3 uHeronRipple;
      uniform vec3 uFishRipple;
      varying vec3 vEye;
      varying vec3 vCoastPos;
      varying float vRadialFrac;

      // The wave packet travels outwards from the actual impact, not from the pond centre.
      vec2 ripple(vec2 p, vec3 impact, float radius) {
        if (impact.z < 0.0) return vec2(0.0);
        vec2 delta = p - impact.xy;
        float r = length(delta);
        float d = r - impact.z * radius;
        float envelope = exp(-9.0 * d * d) * (1.0 - impact.z);
        return delta / max(0.03, r) * (0.27 * sin(32.0 * d) * envelope);
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vCoastPos.xz;
        vec2 drift = vec2(0.063, 0.204) * uWaveTime;
        vec2 slope = texture2D(uWeather, (p - drift) * vec2(0.12, 0.32)).gb - 0.5;
        slope += 0.54 * (texture2D(uWeather, (p + drift * 0.46) * vec2(0.38, 0.54)).gb - 0.5);
        slope *= (0.095 + 0.16 * uConditions.w + 0.045 * uConditions.z) * (1.0 - 0.65 * uConditions.y);
        slope += ripple(p, uHeronRipple, 1.65) + ripple(p, uFishRipple, 2.48);
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 V = normalize(vEye - vCoastPos);
        float facing = clamp(dot(N, V), 0.0, 1.0);
        vec3 ray = reflect(-V, N);
        ray.y = abs(ray.y);
        vec3 sun = uSunDirLocal;
        float day = sunlightDay(sun.y);
        float twilight = twilightLight(sun.y);
        vec3 sky = skyLight(ray, sun, day, twilight);
        if (!uLite && twilight > 0.001) sky = thinClouds(sky, ray, vCoastPos, day, twilight);
        sky = cloudFront(sky, ray, vCoastPos, uCoastalHaze.rgb);

        vec2 bottom = p - slope * 0.58;
        float silt = texture2D(uWeather, bottom * 0.066).r;
        float sand = texture2D(uWeather, bottom * 0.41).r;
        float depth = max(0.0, 1.0 - vRadialFrac + (silt - 0.5) * 0.17);
        vec3 mud = mix(vec3(0.075, 0.085, 0.032), vec3(0.34, 0.236, 0.106), sand);
        vec3 water = mix(vec3(0.012, 0.045, 0.042), vec3(0.032, 0.11, 0.082), silt);
        water = mix(water, mud, exp(-depth * 8.0 / max(0.42, facing)));
        float shade = texture2D(uBed, (p - uBounds.xy) / uBounds.zw + 0.5).r;
        float clear = 1.0 - max(uConditions.x, uConditions.y);
        float moon = uMoonPhase * smoothstep(0.0, 0.14, uMoonDirLocal.y);
        float fresnel = 0.021 + 0.979 * pow(1.0 - facing, 5.0);
        vec3 col = water * (0.042 + 0.08 * moon + day * (0.36 + 0.58 * clear));
        col = mix(col, sky * vec3(0.68, 0.82, 0.85), fresnel);
        float glint = pow(max(0.0, dot(ray, sun)), 940.0);
        col += solarTint(sun.y) * glint * 3.0 * clear * smoothstep(0.0, 0.04, sun.y);
        col += vec3(0.58, 0.75, 1.0) * moon * clear * pow(max(0.0, dot(ray, uMoonDirLocal)), 600.0);
        col *= mix(0.31, 1.0, shade) * (0.69 + 0.31 * smoothstep(0.0, 0.05, depth));
        gl_FragColor = vec4(col, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
