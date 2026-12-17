import * as THREE from 'three';

export function createStarfieldMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uSizeScale: { value: 1.0 },
      uOpacity: { value: 1.0 },
      uFaintFloor: { value: 0.36 },
      uTime: { value: 0.0 },
      uTwinkle: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aMag;
      attribute vec3 aColor;
      uniform float uPixelRatio;
      uniform float uSizeScale;
      uniform float uFaintFloor;
      uniform float uTime;
      uniform float uTwinkle;
      varying vec3 vColor;
      varying float vBrightness;
      varying float vNormMag;

      void main() {
        vColor = aColor;
        // Convert visual magnitude (-1.5 .. 7.2) into crisp size & brightness
        float normMag = clamp((7.2 - aMag) / 8.7, 0.0, 1.0);
        vNormMag = normMag;

        float seed = fract(sin(dot(position.xyz, vec3(0.0127, 0.0311, 0.0193))) * 43758.5453);
        float glint = 1.0;
        if (uTwinkle > 0.01) {
          float wave = 0.65 * sin(uTime * (2.6 + seed * 4.2) + seed * 62.83)
                     + 0.35 * cos(uTime * (4.1 + seed * 3.3) - seed * 31.4);
          glint = mix(1.0, 0.72 + 0.42 * (0.5 + 0.5 * wave), uTwinkle);
        }

        vBrightness = mix(uFaintFloor, 1.75, pow(normMag, 1.25)) * glint;

        float baseSize = mix(2.0, 9.2, pow(normMag, 1.65));
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(baseSize * uPixelRatio * uSizeScale, 1.9, 13.5);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vBrightness;
      varying float vNormMag;

      void main() {
        #include <logdepthbuf_fragment>
        vec2 c = gl_PointCoord - vec2(0.5);
        float r = length(c) * 2.0;
        if (r > 1.0) discard;

        // Crisp pinpoint core with saturated spectral halo
        float coreExp = mix(3.8, 6.2, vNormMag);
        float core = exp(-r * r * coreExp);
        float halo = pow(max(0.0, 1.0 - r), 2.2) * (0.24 + 0.48 * vNormMag);
        float alpha = clamp((core * 1.25 + halo) * vBrightness * uOpacity, 0.0, 1.0);

        float whiteHot = pow(core, 2.4) * 0.42;
        vec3 col = mix(vColor, vec3(1.0), whiteHot);
        gl_FragColor = vec4(col * (1.0 + vBrightness * 0.55), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/** Approximates Planckian star RGB color from B-V color index. */
export function bvToRgb(bv: number): [number, number, number] {
  const t = Math.max(-0.4, Math.min(2.0, bv));
  let r = 1, g = 1, b = 1;

  if (t < 0.0) {
    const k = (t + 0.4) / 0.4;
    r = 0.36 + 0.32 * k;
    g = 0.64 + 0.21 * k;
    b = 1.0;
  } else if (t < 0.35) {
    const k = t / 0.35;
    r = 0.68 + 0.29 * k;
    g = 0.85 + 0.12 * k;
    b = 1.0;
  } else if (t < 0.80) {
    const k = (t - 0.35) / 0.45;
    r = 0.97 + 0.03 * k;
    g = 0.97 - 0.11 * k;
    b = 1.0 - 0.46 * k;
  } else if (t < 1.35) {
    const k = (t - 0.80) / 0.55;
    r = 1.0;
    g = 0.86 - 0.26 * k;
    b = 0.54 - 0.32 * k;
  } else {
    const k = (t - 1.35) / 0.65;
    r = 1.0;
    g = 0.60 - 0.24 * k;
    b = 0.22 - 0.10 * k;
  }

  return [r, g, b];
}
