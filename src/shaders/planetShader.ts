import * as THREE from 'three';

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

export function createPlanetMaterial(opts: PlanetShaderOptions): THREE.ShaderMaterial {
  const dummyTex = opts.map;
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: opts.map },
      uNormalMap: { value: opts.normalMap ?? dummyTex },
      uHasNormal: { value: opts.normalMap ? 1.0 : 0.0 },
      uNormalScale: { value: opts.normalScale ?? 0.8 },
      uBumpMap: { value: opts.bumpMap ?? dummyTex },
      uHasBump: { value: opts.bumpMap ? 1.0 : 0.0 },
      uBumpScale: { value: opts.bumpScale ?? 0.015 },
      uDisplacementMap: { value: opts.displacementMap ?? dummyTex },
      uHasDisplacement: { value: opts.displacementMap ? 1.0 : 0.0 },
      uDisplacementScale: { value: opts.displacementScale ?? 0.0 },
      uRoughness: { value: opts.roughness ?? 0.9 },
      uSaturation: { value: opts.saturation ?? 1.0 },
      uTint: { value: new THREE.Color(opts.tint ?? '#ffffff') },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uSunRadius: { value: 5.0 },
      // Up to 2 spherical occluders (e.g. Earth eclipsing Moon, or moons on Jupiter)
      uOcc0Pos: { value: new THREE.Vector3(1e9, 0, 0) },
      uOcc0Radius: { value: 0.0 },
      uOcc1Pos: { value: new THREE.Vector3(1e9, 0, 0) },
      uOcc1Radius: { value: 0.0 },
      // Optional ring shadow cast onto host planet (Saturn / Uranus)
      uHasRingShadow: { value: opts.ringPatternMap ? 1.0 : 0.0 },
      uRingPatternMap: { value: opts.ringPatternMap ?? dummyTex },
      uRingCenter: { value: new THREE.Vector3(0, 0, 0) },
      uRingNormal: { value: new THREE.Vector3(0, 1, 0) },
      uRingInner: { value: 1.0 },
      uRingOuter: { value: 2.0 },
      uZonalSpeed: { value: opts.zonalSpeed ?? 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform sampler2D uDisplacementMap;
      uniform float uHasDisplacement;
      uniform float uDisplacementScale;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec3 pos = position;
        if (uHasDisplacement > 0.5 && uDisplacementScale > 0.0) {
          float h = texture2D(uDisplacementMap, uv).r;
          pos += normal * ((h - 0.5) * uDisplacementScale);
        }
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uMap;
      uniform sampler2D uNormalMap;
      uniform float uHasNormal;
      uniform float uNormalScale;
      uniform sampler2D uBumpMap;
      uniform float uHasBump;
      uniform float uBumpScale;
      uniform float uRoughness;
      uniform float uSaturation;
      uniform vec3 uTint;
      uniform vec3 uSunPos;
      uniform float uSunRadius;

      uniform vec3 uOcc0Pos;
      uniform float uOcc0Radius;
      uniform vec3 uOcc1Pos;
      uniform float uOcc1Radius;

      uniform float uHasRingShadow;
      uniform sampler2D uRingPatternMap;
      uniform vec3 uRingCenter;
      uniform vec3 uRingNormal;
      uniform float uRingInner;
      uniform float uRingOuter;
      uniform float uZonalSpeed;
      uniform float uTime;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      mat3 computeTBN(vec3 N, vec3 pos, vec2 uv) {
        vec3 dp1 = dFdx(pos);
        vec3 dp2 = dFdy(pos);
        vec2 duv1 = dFdx(uv);
        vec2 duv2 = dFdy(uv);
        vec3 dp2perp = cross(dp2, N);
        vec3 dp1perp = cross(N, dp1);
        vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
        vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
        float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
        return mat3(T * invmax, B * invmax, N);
      }

      vec3 perturbNormal(vec3 N, vec3 pos, vec2 uv) {
        if (uHasNormal > 0.5) {
          vec3 mapN = texture2D(uNormalMap, uv).xyz * 2.0 - 1.0;
          mapN.x *= uNormalScale;
          // Celestia normal maps store -Y green (DirectX tangent convention)
          mapN.y = -mapN.y * uNormalScale;
          return normalize(computeTBN(N, pos, uv) * mapN);
        }
        if (uHasBump > 0.5) {
          float du = 1.0 / 1024.0;
          float dv = 1.0 / 512.0;
          float hL = texture2D(uBumpMap, vec2(fract(uv.x - du), uv.y)).r;
          float hR = texture2D(uBumpMap, vec2(fract(uv.x + du), uv.y)).r;
          float hD = texture2D(uBumpMap, vec2(uv.x, clamp(uv.y - dv, 0.0, 1.0))).r;
          float hU = texture2D(uBumpMap, vec2(uv.x, clamp(uv.y + dv, 0.0, 1.0))).r;
          float s = uBumpScale * 140.0;
          vec3 mapN = normalize(vec3((hL - hR) * s, (hD - hU) * s, 1.0));
          return normalize(computeTBN(N, pos, uv) * mapN);
        }
        return N;
      }

      float sphereShadow(vec3 fragPos, vec3 occPos, float occRadius, vec3 toSun, float sunDist) {
        if (occRadius <= 0.0) return 1.0;
        vec3 L = toSun / sunDist;
        vec3 toOcc = occPos - fragPos;
        float proj = dot(toOcc, L);
        if (proj <= 0.0 || proj >= sunDist) return 1.0;

        float perp = length(toOcc - L * proj);
        float sunAng = uSunRadius / sunDist;
        float occAng = occRadius / proj;
        float fragAng = perp / proj;

        if (fragAng >= sunAng + occAng) return 1.0;
        if (occAng > sunAng && fragAng <= occAng - sunAng) return 0.05;

        float t = clamp((fragAng - abs(occAng - sunAng)) / max(1e-5, (sunAng + occAng) - abs(occAng - sunAng)), 0.0, 1.0);
        return mix(0.06, 1.0, smoothstep(0.0, 1.0, t));
      }

      float ringShadow(vec3 fragPos, vec3 L) {
        if (uHasRingShadow < 0.5) return 1.0;
        vec3 rn = normalize(uRingNormal);
        float denom = dot(L, rn);
        if (abs(denom) < 1e-4) return 1.0;
        float t = dot(uRingCenter - fragPos, rn) / denom;
        if (t <= 0.0) return 1.0;

        vec3 hit = fragPos + L * t;
        float r = length(hit - uRingCenter);
        if (r < uRingInner || r > uRingOuter) return 1.0;

        float u = (r - uRingInner) / (uRingOuter - uRingInner);
        float density = texture2D(uRingPatternMap, vec2(u, 0.5)).r;
        float edge = smoothstep(0.0, 0.04, u) * (1.0 - smoothstep(0.96, 1.0, u));
        return 1.0 - density * edge * 0.72;
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 Ngeom = normalize(vWorldNormal);
        vec3 toSun = uSunPos - vWorldPos;
        float sunDist = length(toSun);
        vec3 L = toSun / max(sunDist, 1e-6);
        vec3 V = normalize(cameraPosition - vWorldPos);

        vec3 N = perturbNormal(Ngeom, vWorldPos, vUv);
        vec3 rawAlbedo = texture2D(uMap, vUv).rgb;
        float luma = dot(rawAlbedo, vec3(0.2126, 0.7152, 0.0722));
        vec3 albedo = mix(vec3(luma), rawAlbedo, uSaturation) * uTint;

        float rawDot = max(0.0, dot(N, L));
        float ndotl = mix(rawDot, pow(rawDot, 0.88), smoothstep(0.85, 0.95, uRoughness));
        // Prevent harsh bump self-shadowing across true geometric terminator
        float geomFade = smoothstep(-0.08, 0.08, dot(Ngeom, L));
        ndotl *= geomFade;

        float shadow = 1.0;
        shadow *= sphereShadow(vWorldPos, uOcc0Pos, uOcc0Radius, toSun, sunDist);
        shadow *= sphereShadow(vWorldPos, uOcc1Pos, uOcc1Radius, toSun, sunDist);
        shadow *= ringShadow(vWorldPos, L);

        // Specular response on smoother icy/cloud planets
        vec3 H = normalize(L + V);
        float specPow = mix(12.0, 36.0, 1.0 - uRoughness);
        float specAmt = (1.0 - uRoughness) * 0.14 * pow(max(0.0, dot(N, H)), specPow);

        vec3 ambient = albedo * 0.008;
        vec3 diffuse = albedo * ndotl * 1.25 * shadow;
        vec3 specular = vec3(1.0, 0.96, 0.9) * specAmt * shadow * geomFade;

        gl_FragColor = vec4(ambient + diffuse + specular, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
