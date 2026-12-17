import * as THREE from 'three';

const NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm3(vec3 p) {
  float f = 0.0;
  float amp = 0.54;
  for (int i = 0; i < 3; i++) {
    f += amp * snoise(p);
    p *= 2.05;
    amp *= 0.5;
  }
  return f;
}
`;

export function createSunPhotosphereMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      ${NOISE_GLSL}

      void main() {
        #include <logdepthbuf_fragment>
        vec3 p = vLocalPos * 4.2;
        float t = uTime * 0.08;
        float n1 = fbm3(p + vec3(t, -t * 0.6, t * 0.4));
        float n2 = fbm3(p * 2.6 - vec3(t * 1.1, t * 0.5, -t * 0.7) + n1 * 0.65);
        float gran = clamp(0.5 + 0.5 * (n1 * 0.6 + n2 * 0.55), 0.0, 1.0);

        // Dark pores + bright active faculae
        float spots = smoothstep(0.24, 0.36, gran);
        float faculae = smoothstep(0.68, 0.92, gran);

        vec3 darkOrange = vec3(0.75, 0.22, 0.03);
        vec3 midAmber   = vec3(1.00, 0.58, 0.14);
        vec3 hotGold    = vec3(1.00, 0.90, 0.55);
        vec3 whiteHot   = vec3(1.18, 1.12, 0.96);

        vec3 col = mix(darkOrange, midAmber, spots);
        col = mix(col, hotGold, smoothstep(0.36, 0.72, gran));
        col = mix(col, whiteHot, faculae);

        // Physical limb darkening + warm chromosphere edge
        vec3 V = normalize(cameraPosition - vWorldPos);
        float mu = clamp(dot(normalize(vWorldNormal), V), 0.0, 1.0);
        float limb = pow(mu, 0.42);
        vec3 edgeTint = vec3(1.0, 0.32, 0.05) * pow(max(0.0, 1.0 - mu), 3.0) * 0.95;

        vec3 finalCol = col * (0.42 + 0.78 * limb) + edgeTint;
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
    toneMapped: false,
  });
}

export function createSunCoronaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);
        float rays = 0.92
          + 0.05 * sin(angle * 7.0 + uTime * 0.45)
          + 0.03 * cos(angle * 13.0 - uTime * 0.32);

        float core = exp(-r * r * 18.0);
        float inner = exp(-r * 5.2) * 0.65;
        float outer = pow(max(0.0, 1.0 - r), 3.4) * 0.25 * rays;
        float alpha = clamp(core + inner + outer, 0.0, 1.0) * (1.0 - smoothstep(0.85, 1.0, r));

        vec3 col = mix(vec3(1.0, 0.46, 0.12), vec3(1.0, 0.93, 0.72), clamp(core + inner * 0.5, 0.0, 1.0));
        gl_FragColor = vec4(col * alpha * 1.15, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}
