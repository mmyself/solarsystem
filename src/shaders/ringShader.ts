import * as THREE from 'three';

export interface RingShaderOptions {
  colorMap: THREE.Texture;
  patternMap: THREE.Texture;
  opacity: number;
}

export function createRingMaterial(opts: RingShaderOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColorMap: { value: opts.colorMap },
      uPatternMap: { value: opts.patternMap },
      uOpacity: { value: opts.opacity },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uSunRadius: { value: 5.0 },
      uPlanetPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetRadius: { value: 1.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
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
      uniform sampler2D uColorMap;
      uniform sampler2D uPatternMap;
      uniform float uOpacity;
      uniform vec3 uSunPos;
      uniform float uSunRadius;
      uniform vec3 uPlanetPos;
      uniform float uPlanetRadius;
      uniform float uTime;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      // Analytical ray-sphere shadow of parent planet onto its ring plane
      float planetShadowOnRing(vec3 fragPos) {
        vec3 toSun = uSunPos - fragPos;
        float sunDist = length(toSun);
        vec3 L = toSun / max(sunDist, 1e-6);

        vec3 toPlanet = uPlanetPos - fragPos;
        float proj = dot(toPlanet, L);
        if (proj <= 0.0 || proj >= sunDist) return 1.0;

        float perp = length(toPlanet - L * proj);
        // Penumbra width based on apparent Sun radius at planet distance
        float penumbra = max(uPlanetRadius * 0.045, (uSunRadius / max(sunDist, 1.0)) * proj);

        return smoothstep(uPlanetRadius - penumbra * 0.5, uPlanetRadius + penumbra, perp);
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 ringColor = texture2D(uColorMap, vec2(vUv.x, 0.5)).rgb;
        float alphaSample = texture2D(uPatternMap, vec2(vUv.x, 0.5)).r;

        float edgeFade = smoothstep(0.0, 0.03, vUv.x) * (1.0 - smoothstep(0.96, 1.0, vUv.x));
        float alpha = clamp(alphaSample * uOpacity * edgeFade, 0.0, 1.0);
        if (alpha < 0.01) discard;

        vec3 toSun = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);
        // Phase-angle scattering: ice particles brighten slightly at opposition & forward scatter
        float cosPhase = dot(toSun, V);
        float phaseBoost = 0.88 + 0.28 * pow(max(0.0, cosPhase), 3.0) + 0.14 * pow(max(0.0, -cosPhase), 4.0);

        float shadow = planetShadowOnRing(vWorldPos);
        float glintWave = sin(vUv.x * 260.0 + atan(vWorldPos.z - uPlanetPos.z, vWorldPos.x - uPlanetPos.x) * 42.0 - uTime * 2.2);
        float iceSpark = smoothstep(0.92, 1.0, glintWave) * smoothstep(0.25, 0.85, alphaSample) * 0.28 * shadow;
        vec3 lit = ringColor * phaseBoost * (0.012 + 1.25 * shadow) + vec3(0.95, 0.96, 1.0) * iceSpark;

        gl_FragColor = vec4(lit, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
}
