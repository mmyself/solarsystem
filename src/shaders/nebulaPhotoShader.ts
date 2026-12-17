import * as THREE from 'three';

export interface NebulaPhotoOptions {
  texture: THREE.Texture;
  is3D: boolean;
  layerDepth: number; // -1 (back halo), 0 (hero core), +1 (front halo)
  opacityScale?: number;
  seed?: number;
}

export function createNebulaPhotoMaterial(opts: NebulaPhotoOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: opts.texture },
      uDetailMap: { value: opts.texture },
      uDetailMix: { value: 0.0 },
      uParallaxStrength: { value: Math.abs(opts.layerDepth) < 0.5 ? 0.022 : 0.0 },
      uIs3D: { value: opts.is3D ? 1.0 : 0.0 },
      uLayerDepth: { value: opts.layerDepth },
      uOpacity: { value: opts.opacityScale ?? 1.0 },
      uSeed: { value: opts.seed ?? 1.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec2 vParallaxUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec3 camToFrag = normalize(cameraPosition - wp.xyz);
        vec3 axX = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        vec3 axY = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        vParallaxUv = vec2(dot(camToFrag, axX), dot(camToFrag, axY));
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uMap;
      uniform sampler2D uDetailMap;
      uniform float uDetailMix;
      uniform float uParallaxStrength;
      uniform float uIs3D;
      uniform float uLayerDepth;
      uniform float uOpacity;
      uniform float uSeed;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec2 vParallaxUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7) + uSeed * 0.13);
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

      void main() {
        #include <logdepthbuf_fragment>
        vec2 uvBase = vUv;
        if (uIs3D > 0.5 && !gl_FrontFacing) {
          uvBase.x = 1.0 - uvBase.x;
        }
        vec2 centered = (uvBase - 0.5) * 2.0;
        float r = length(centered);
        if (r > 1.0) discard;

        // Slight zoom/shift on front & back parallax layers so depth separation feels organic
        float zoom = 1.0 - abs(uLayerDepth) * 0.08;
        vec2 shift = vec2(uLayerDepth * 0.015, -uLayerDepth * 0.01);
        vec2 uvSample = (uvBase - 0.5) * zoom + 0.5 + shift;

        vec3 baseRough = texture2D(uMap, clamp(uvSample, 0.002, 0.998)).rgb;
        float roughLuma = dot(baseRough, vec3(0.2126, 0.7152, 0.0722));
        vec2 parUv = clamp(uvSample - vParallaxUv * (roughLuma - 0.35) * uParallaxStrength, 0.002, 0.998);

        vec3 baseCol = uParallaxStrength > 0.0001 ? texture2D(uMap, parUv).rgb : baseRough;
        vec3 texCol = uDetailMix > 0.001
          ? mix(baseCol, texture2D(uDetailMap, parUv).rgb, clamp(uDetailMix, 0.0, 1.0))
          : baseCol;

        // Key out black space background smoothly without losing delicate colored gas
        float luma = dot(texCol, vec3(0.2126, 0.7152, 0.0722));
        float maxC = max(texCol.r, max(texCol.g, texCol.b));
        float minC = min(texCol.r, min(texCol.g, texCol.b));
        float chroma = maxC - minC;
        float signal = max(luma, chroma * 0.85);
        float bgKey = smoothstep(0.035, 0.21, signal);

        // 2-octave FBM feathered radial mask to dissolve edges cleanly into starfield
        float n1 = noise2(centered * 3.4 + uSeed * 0.17);
        float n2 = noise2(centered * 7.6 - uSeed * 0.31);
        float edgeFbm = n1 * 0.65 + n2 * 0.35;
        float radialMask = 1.0 - smoothstep(0.30, 0.92, r + (edgeFbm - 0.5) * 0.28);

        // Outer halo layers focus on softer wider emission; center core preserves crisp telescope detail
        vec3 col = texCol;
        if (abs(uLayerDepth) > 0.5) {
          col = pow(max(texCol, vec3(0.0)), vec3(1.18)) * 0.95;
        } else {
          col = pow(max(texCol, vec3(0.0)), vec3(0.94)) * 1.08;
        }

        float viewFade = 1.0;
        if (uIs3D > 0.5) {
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndotv = abs(dot(normalize(vWorldNormal), V));
          viewFade = pow(smoothstep(0.18, 0.96, ndotv), 1.6);
        }

        float alpha = clamp(bgKey * radialMask * uOpacity * viewFade, 0.0, 1.0);
        if (alpha < 0.006) discard;

        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}
