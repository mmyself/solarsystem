import * as THREE from 'three';
import type { NebulaDefinition, NebulaKind } from '../data/nebulaeData.ts';

const KIND_INDEX: Record<NebulaKind, number> = {
  emission: 0,
  reflection: 1,
  planetary: 2,
  supernova: 3,
  cluster: 4,
};

let cachedNebulaNoiseTex: THREE.DataTexture | null = null;

function getNebulaNoiseTexture(): THREE.DataTexture {
  if (cachedNebulaNoiseTex) return cachedNebulaNoiseTex;
  const N = 128;
  const grid = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const x = i % N;
    const y = (i / N) | 0;
    const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    grid[i] = h - Math.floor(h);
  }
  // Box-smooth tileably once so bilinear GPU samples give C1 value noise
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const sx = (x + dx + N) % N;
          const sy = (y + dy + N) % N;
          sum += grid[sy * N + sx];
        }
      }
      const v = Math.max(0, Math.min(255, Math.round((sum / 9) * 255)));
      const idx = (y * N + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  cachedNebulaNoiseTex = tex;
  return tex;
}

export function createNebulaMaterial(
  nebula: NebulaDefinition,
  opts: { opacityScale?: number; is3D?: boolean } = {}
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPrimary: { value: new THREE.Color(nebula.primaryColor) },
      uSecondary: { value: new THREE.Color(nebula.secondaryColor) },
      uAccent: { value: new THREE.Color(nebula.accentColor) },
      uSeed: { value: nebula.seed },
      uKind: { value: KIND_INDEX[nebula.kind] },
      uOpacity: { value: opts.opacityScale ?? 1.0 },
      uIs3D: { value: opts.is3D ? 1.0 : 0.0 },
      uNoiseMap: { value: getNebulaNoiseTexture() },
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
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uAccent;
      uniform float uSeed;
      uniform float uKind;
      uniform float uOpacity;
      uniform float uIs3D;
      uniform sampler2D uNoiseMap;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      float noise(vec2 p) {
        return texture2D(uNoiseMap, p * 0.0625 + vec2(uSeed * 0.037, uSeed * 0.071)).r;
      }

      float fbm(vec2 p) {
        float sum = 0.0;
        float amp = 0.54;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 3; i++) {
          sum += amp * noise(p);
          p = rot * p * 2.03 + vec2(1.7, 9.2);
          amp *= 0.5;
        }
        return sum * 1.06;
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Soft outer envelope ensuring zero square-quad edges
        float edgeFade = 1.0 - smoothstep(0.25, 1.0, r);
        float ang = atan(p.y, p.x);

        // Domain-warped coordinates
        vec2 q = vec2(
          fbm(p * 2.2 + vec2(uSeed * 0.11, 0.0)),
          fbm(p * 2.2 + vec2(5.2, uSeed * 0.17))
        );
        float n = fbm(p * 2.8 + q * 1.6);
        float ridge = 1.0 - abs(fbm(p * 3.8 + q * 1.4) * 2.0 - 1.0);

        vec3 col = vec3(0.0);
        float alpha = 0.0;

        if (uKind < 0.5) {
          // 0: Emission nebula (wispy H-alpha + ionized O-III center + dust lanes)
          float cloud = smoothstep(0.28, 0.85, n * 0.8 + ridge * 0.35) * exp(-r * r * 2.2);
          float dust = smoothstep(0.55, 0.82, fbm(p * 4.5 - q));
          cloud *= (1.0 - dust * 0.45);
          float core = exp(-r * r * 6.5) * (0.65 + 0.35 * n);
          col = mix(uPrimary, uSecondary, smoothstep(0.15, 0.75, q.x));
          col = mix(col, uAccent, core * 0.65);
          alpha = (cloud * 0.75 + core * 0.55) * edgeFade;
        } else if (uKind < 1.5) {
          // 1: Reflection nebula (rich luminous sapphire gas veil & wisps, no artificial star dots)
          float veil = pow(n, 1.25) * exp(-r * r * 2.6);
          float wisps = pow(ridge, 2.1) * exp(-r * r * 3.0);
          col = mix(uPrimary, uSecondary, wisps * 0.72 + 0.22);
          col = mix(col, uAccent, wisps * 0.25);
          alpha = (veil * 0.82 + wisps * 0.52) * edgeFade;
        } else if (uKind < 2.5) {
          // 2: Planetary nebula (glowing double ring shell + central white dwarf)
          float rWarp = r + (n - 0.5) * 0.14;
          float innerRing = exp(-pow((rWarp - 0.34) / 0.11, 2.0));
          float outerRing = exp(-pow((rWarp - 0.49) / 0.095, 2.0));
          float core = exp(-r * r * 65.0);
          float cavity = exp(-r * r * 5.5) * 0.35;
          col = uPrimary * (innerRing + cavity) + uSecondary * outerRing + uAccent * core * 1.4;
          alpha = (innerRing * 0.78 + outerRing * 0.65 + cavity + core) * edgeFade;
        } else if (uKind < 3.5) {
          // 3: Supernova remnant (shockwave filaments)
          float shell = exp(-pow((r - 0.54 + (n - 0.5) * 0.18) / 0.16, 2.0));
          float fil = pow(ridge, 3.0) * (0.35 + 0.65 * shell);
          float sweep = 0.55 + 0.45 * sin(ang * 2.0 + uSeed);
          col = mix(uPrimary, uSecondary, smoothstep(0.3, 0.7, q.y));
          col = mix(col, uAccent, pow(ridge, 4.0) * 0.55);
          alpha = (fil * 0.95 + shell * 0.28) * sweep * edgeFade;
        } else {
          // 4: Open cluster (warm-blue halo + dense jewel-box star points)
          float halo = exp(-r * r * 3.8) * (0.4 + 0.6 * n);
          float sparkles = pow(max(0.0, noise(p * 14.0 + uSeed) - 0.78) * 4.5, 2.2) * exp(-r * r * 2.4);
          col = mix(uPrimary, uSecondary, q.x) * halo * 0.55 + uAccent * sparkles * 1.8;
          alpha = (halo * 0.42 + sparkles * 0.8) * edgeFade;
        }

        // Fade edge-on planes in 3D multi-plane mode so there are zero intersecting streak lines
        float viewFade = 1.0;
        if (uIs3D > 0.5) {
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndotv = abs(dot(normalize(vWorldNormal), V));
          viewFade = smoothstep(0.08, 0.48, ndotv);
        }

        // Richer overlapping volumetric gas planes in 3D mode
        float layerScale = mix(0.92, 0.76, uIs3D);
        alpha = clamp(alpha * uOpacity * layerScale * viewFade, 0.0, 1.0);
        if (alpha < 0.005) discard;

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
