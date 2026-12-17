import * as THREE from 'three';

export interface AtmosphereOptions {
  color: string;
  sunsetColor?: string;
  intensity: number;
  power: number;
}

export function createAtmosphereMaterial(opts: AtmosphereOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uColor: { value: new THREE.Color(opts.color) },
      uSunsetColor: { value: new THREE.Color(opts.sunsetColor ?? opts.color) },
      uIntensity: { value: opts.intensity },
      uPower: { value: opts.power },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uSunPos;
      uniform vec3 uColor;
      uniform vec3 uSunsetColor;
      uniform float uIntensity;
      uniform float uPower;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        #include <logdepthbuf_fragment>
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPos - vWorldPos);

        // BackSide shell: normal points outward, V points toward camera -> c = dot(-N, V)
        // c = 0 at outer mesh edge (vacuum) and c ≈ 0.28..0.45 at planet horizon.
        float c = clamp(dot(-N, V), 0.0, 1.0);
        float limbBell = pow(1.0 - c, uPower * 0.55) * smoothstep(0.0, 0.24, c);

        float ndotl = dot(N, L);
        float dayWeight = smoothstep(-0.28, 0.35, ndotl);
        float twilight = exp(-pow((ndotl + 0.04) / 0.16, 2.0));

        vec3 airglowCol = mix(vec3(0.16, 0.46, 0.72), uColor, dayWeight);
        vec3 scatterCol = mix(airglowCol, uSunsetColor, twilight * 0.72);
        float alpha = limbBell * uIntensity * 1.45 * (0.11 + 0.89 * dayWeight + twilight * 0.35);

        gl_FragColor = vec4(scatterCol * alpha, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}
