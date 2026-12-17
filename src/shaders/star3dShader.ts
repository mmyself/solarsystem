import * as THREE from 'three';

export function createStar3DMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uSizeScale: { value: 1.0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aAbsMag;
      attribute vec3 aColor;
      uniform float uPixelRatio;
      uniform float uSizeScale;
      varying vec3 vColor;
      varying float vBrightness;
      varying float vNormMag;

      void main() {
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float distLy = max(0.05, length(mvPosition.xyz));
        float distPc = distLy / 3.261563777;

        // Compress outer distance (>150 pc) so the 3,200-ly HYG star cloud stays visible when zoomed out
        float effDistPc = distPc < 150.0 ? distPc : 150.0 + pow(distPc - 150.0, 0.62) * 4.5;
        float appMag = aAbsMag + 5.0 * log(max(effDistPc, 0.0005) / 10.0) / 2.302585;
        float normMag = clamp((7.8 - appMag) / 9.4, 0.0, 1.0);
        vNormMag = normMag;

        vBrightness = mix(0.42, 1.72, pow(normMag, 1.15));
        float baseSize = mix(2.1, 11.5, pow(normMag, 1.65));

        // Slight distance boost for immediate neighborhood stars (< 30 Lj)
        float nearBoost = (1.0 - smoothstep(2.0, 30.0, distLy)) * 5.0;

        gl_PointSize = clamp((baseSize + nearBoost) * uPixelRatio * uSizeScale, 2.0, 18.0);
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
