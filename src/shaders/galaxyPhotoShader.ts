import * as THREE from 'three';

export interface GalaxyPhotoOptions {
  texture: THREE.Texture;
  layerDepth: number; // -1 (back halo), 0 (hero core), +1 (front halo)
  opacityScale?: number;
  seed?: number;
  uvOffset?: [number, number];
  bgLow?: number;
  bgHigh?: number;
  preserveDarkDust?: boolean;
}

export function createGalaxyPhotoMaterial(opts: GalaxyPhotoOptions): THREE.ShaderMaterial {
  const preserveDust = opts.preserveDarkDust ?? Math.abs(opts.layerDepth) < 0.5;
  const uvOff = opts.uvOffset ?? [0, 0];

  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: opts.texture },
      uDetailMap: { value: opts.texture },
      uDetailMix: { value: 0.0 },
      uLayerDepth: { value: opts.layerDepth },
      uOpacity: { value: opts.opacityScale ?? 1.0 },
      uBrightness: { value: 0.72 },
      uTime: { value: 0.0 },
      uSeed: { value: opts.seed ?? 1.0 },
      uUvOffset: { value: new THREE.Vector2(uvOff[0], uvOff[1]) },
      uBgLow: { value: opts.bgLow ?? 0.032 },
      uBgHigh: { value: opts.bgHigh ?? 0.17 },
      uPreserveDust: { value: preserveDust ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uMap;
      uniform sampler2D uDetailMap;
      uniform float uDetailMix;
      uniform float uLayerDepth;
      uniform float uOpacity;
      uniform float uBrightness;
      uniform float uTime;
      uniform float uSeed;
      uniform vec2 uUvOffset;
      uniform float uBgLow;
      uniform float uBgHigh;
      uniform float uPreserveDust;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7) + uSeed * 0.17);
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float sampleSignal(vec2 uv) {
        vec3 c = texture2D(uMap, clamp(uv, 0.002, 0.998)).rgb;
        float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
        return max(luma, chroma * 0.90);
      }

      void main() {
        #include <logdepthbuf_fragment>
        if (uOpacity < 0.004) discard;

        vec2 uvBase = vUv;
        if (!gl_FrontFacing) {
          uvBase.x = 1.0 - uvBase.x;
        }
        vec2 centered = (uvBase - 0.5) * 2.0;
        float r = length(centered);
        if (r > 1.0) discard;

        // Subtle parallax shift for front/back layers + optional centering offset (e.g. LMC)
        float zoom = 1.0 - abs(uLayerDepth) * 0.07;
        vec2 shift = vec2(uLayerDepth * 0.014, -uLayerDepth * 0.009);
        vec2 uvSample = clamp((uvBase - 0.5) * zoom + 0.5 + shift + uUvOffset, 0.002, 0.998);

        vec3 baseCol = texture2D(uMap, uvSample).rgb;
        vec3 texCol = uDetailMix > 0.001
          ? mix(baseCol, texture2D(uDetailMap, uvSample).rgb, clamp(uDetailMix, 0.0, 1.0))
          : baseCol;
        float luma = dot(texCol, vec3(0.2126, 0.7152, 0.0722));
        float chroma = max(texCol.r, max(texCol.g, texCol.b)) - min(texCol.r, min(texCol.g, texCol.b));
        float signal = max(luma, chroma * 0.90);
        float bgKey = smoothstep(uBgLow, uBgHigh, signal);

        // Preserve crisp internal dark dust lanes (e.g. Andromeda, Sombrero, Centaurus A)
        // without creating a visible dark rectangle in empty outer black sky.
        float dustRetain = 0.0;
        if (uPreserveDust > 0.5 && r < 0.62 && bgKey < 0.85) {
          float nb = max(
            sampleSignal(uvSample + vec2(0.032, 0.032)),
            sampleSignal(uvSample - vec2(0.032, 0.032))
          );
          float innerEnv = (1.0 - smoothstep(0.22, 0.62, r)) * smoothstep(0.09, 0.28, nb);
          dustRetain = innerEnv * 0.85;
        }

        float n = noise2(centered * 3.8 + uSeed * 0.19);
        float radialMask = 1.0 - smoothstep(0.42, 0.96, r + (n - 0.5) * 0.14);

        vec3 col = texCol;
        if (abs(uLayerDepth) > 0.5) {
          col = pow(max(texCol, vec3(0.0)), vec3(1.16)) * 0.95;
        } else {
          col = pow(max(texCol, vec3(0.0)), vec3(0.94)) * 1.08;
        }

        // Subtle living cosmic shimmer on bright star-forming knots
        float knotPhase = noise2(uvSample * 18.0) * 6.2831;
        float shimmer = mix(1.0, 0.95 + 0.07 * sin(uTime * 0.65 + knotPhase), smoothstep(0.18, 0.65, signal));
        float brightScale = mix(0.55, 1.38, clamp(uBrightness / 1.2, 0.0, 1.3));
        col *= shimmer * brightScale;

        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = abs(dot(normalize(vWorldNormal), V));
        float viewFade =
          uPreserveDust > 0.5
            ? pow(smoothstep(0.10, 0.58, ndotv), 1.10)
            : pow(smoothstep(0.14, 0.78, ndotv), 1.30);

        float keyedAlpha = max(bgKey, dustRetain);
        float alpha = clamp(keyedAlpha * radialMask * uOpacity * viewFade, 0.0, 1.0);
        if (alpha < 0.005) discard;

        if (uPreserveDust > 0.5) {
          vec3 darkDust = vec3(0.032, 0.020, 0.016);
          vec3 finalCol = mix(darkDust, col, smoothstep(0.02, 0.15, signal));
          gl_FragColor = vec4(finalCol, alpha);
        } else {
          gl_FragColor = vec4(col * alpha, alpha);
        }
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: preserveDust ? THREE.NormalBlending : THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}
