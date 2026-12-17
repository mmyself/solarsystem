import * as THREE from 'three';
import type { NebulaKind } from '../data/nebulaeData.ts';

/**
 * Computes a deterministic normalized 3D depth offset along the Sol-to-nebula axis
 * (in [-0.55, +0.55], multiplied by visualSize) based on astrophysical morphology.
 */
export function computeNebulaPuffDepth(
  kind: NebulaKind,
  nx: number,
  ny: number,
  luma: number,
  rnd: () => number
): number {
  const r = Math.hypot(nx, ny);
  let z = 0;

  if (kind === 'planetary') {
    if (r >= 0.24) {
      const shell = Math.sqrt(Math.max(0.02, 0.88 - r * r * 0.88)) * 0.26;
      const u = rnd() * 2 - 1;
      z = Math.sign(u) * Math.pow(Math.abs(u), 0.55) * shell + (rnd() - 0.5) * 0.08;
    } else {
      z = (rnd() - 0.5) * 0.42;
    }
  } else if (kind === 'supernova') {
    const shell = Math.sqrt(Math.max(0.02, 0.92 - r * r * 0.92)) * 0.30;
    const u = rnd() * 2 - 1;
    z = Math.sign(u) * Math.pow(Math.abs(u), 0.5) * shell + (rnd() - 0.5) * 0.10;
  } else if (kind === 'emission') {
    const wave = Math.sin(nx * 4.2 + ny * 2.7) * 0.14 + Math.cos(ny * 5.1 - nx * 3.1) * 0.10;
    const blister = (luma - 0.35) * 0.18;
    const scatter = (rnd() - 0.5) * (0.42 * (1 - r * 0.45));
    z = wave + blister + scatter;
  } else {
    z = Math.sin(nx * 3.5 - ny * 3.0) * 0.12 + (rnd() - 0.5) * 0.36;
  }

  return Math.max(-0.55, Math.min(0.55, z));
}

export function createNebulaVolumeMaterial(opts?: { opacity?: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uViewportHeight: { value: 1080 },
      uOpacity: { value: opts?.opacity ?? 0.65 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      uniform float uViewportHeight;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mvPosition.z, 0.1);
        float pxSize = aSize * projectionMatrix[1][1] * uViewportHeight * 0.5 / dist;
        gl_PointSize = clamp(pxSize, 2.5, 165.0);

        float nearFade = smoothstep(0.6, 5.5, dist);
        vColor = aColor;
        vAlpha = aAlpha * nearFade;

        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        #include <logdepthbuf_fragment>
        vec2 c = gl_PointCoord - vec2(0.5);
        float r = length(c) * 2.0;
        if (r > 1.0) discard;

        float puff = exp(-r * r * 2.9) * (1.0 - smoothstep(0.05, 1.0, r));
        float alpha = clamp(puff * vAlpha * uOpacity, 0.0, 1.0);
        if (alpha < 0.004) discard;

        gl_FragColor = vec4(vColor * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}
