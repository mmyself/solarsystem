import * as THREE from 'three';

export function createEarthCloudMaterial(cloudsMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCloudsMap: { value: cloudsMap },
      uCloudPhase: { value: 0 },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uSunRadius: { value: 5.0 },
      uMoonPos: { value: new THREE.Vector3(1e9, 0, 0) },
      uMoonRadius: { value: 0.0 },
      uCloudOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldNorth;
      void main() {
        vUv = uv;
        vLocalPos = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vWorldNorth = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uCloudsMap;
      uniform float uCloudPhase;
      uniform vec3 uSunPos;
      uniform float uSunRadius;
      uniform vec3 uMoonPos;
      uniform float uMoonRadius;
      uniform float uCloudOpacity;

      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldNorth;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash3(i + vec3(0, 0, 0)), hash3(i + vec3(1, 0, 0)), f.x),
            mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x),
            f.y
          ),
          mix(
            mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
            mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x),
            f.y
          ),
          f.z
        );
      }

      float moonEclipseFactor(vec3 fragPos) {
        if (uMoonRadius <= 0.0) return 1.0;
        vec3 toSun = uSunPos - fragPos;
        float sunDist = length(toSun);
        vec3 L = toSun / max(sunDist, 1e-5);
        vec3 toMoon = uMoonPos - fragPos;
        float proj = dot(toMoon, L);
        if (proj <= 0.0 || proj >= sunDist) return 1.0;

        float perpDist = length(toMoon - L * proj);
        float sunAng = uSunRadius / sunDist;
        float moonAng = uMoonRadius / proj;
        float fragAng = perpDist / proj;

        if (fragAng >= sunAng + moonAng) return 1.0;
        if (moonAng > sunAng && fragAng <= moonAng - sunAng) return 0.06;

        float t = clamp((fragAng - abs(moonAng - sunAng)) / max(1e-5, (sunAng + moonAng) - abs(moonAng - sunAng)), 0.0, 1.0);
        return mix(0.08, 1.0, smoothstep(0.0, 1.0, t));
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Early clear-sky exit BEFORE running 3D spherical noise
        vec2 basePrimaryUv = vec2(fract(vUv.x - uCloudPhase), clamp(vUv.y, 0.002, 0.998));
        vec2 cirrusUv = vec2(fract(vUv.x - uCloudPhase * 1.18 + 0.31), clamp(vUv.y + 0.045, 0.002, 0.998));
        vec4 tBase = texture2D(uCloudsMap, basePrimaryUv);
        vec4 tCirrus = texture2D(uCloudsMap, cirrusUv);
        float cMainBase = tBase.r * tBase.a;
        float cCirrus = tCirrus.r * tCirrus.a;
        if (max(cMainBase, cCirrus) < 0.014) discard;

        // Rigidly advance primary & cirrus layers along longitude (no latitude shear/streaking)
        float rotAngle = -uCloudPhase * 6.2831853;
        float ca = cos(rotAngle);
        float sa = sin(rotAngle);
        vec3 lp = normalize(vLocalPos);
        vec3 rotPos = vec3(lp.x * ca + lp.z * sa, lp.y, -lp.x * sa + lp.z * ca);
        vec3 morph = vec3(0.0, uCloudPhase * 0.9, 0.0);

        float warpN = noise3(rotPos * 10.0 + morph);
        vec2 swirl = vec2(warpN - 0.5, sin(warpN * 6.2831853) * 0.5) * 0.0052;
        vec2 primaryUv = vec2(fract(vUv.x - uCloudPhase + swirl.x), clamp(vUv.y + swirl.y, 0.002, 0.998));

        vec4 tMain = texture2D(uCloudsMap, primaryUv);
        float cMain = tMain.r * tMain.a;
        float baseDensity = clamp(cMain * 0.90 + cCirrus * 0.34, 0.0, 1.0);

        // Crisp cumulus edge erosion + sub-cell puff detail (cloudy fragments only)
        float cumulus = noise3(rotPos * 34.0 + morph * 1.25);
        float puff = noise3(rotPos * 115.0 + morph * 1.65);
        float detail = cumulus * 0.62 + puff * 0.38;
        float wispyEdge = mix(detail, 1.0, smoothstep(0.46, 0.90, baseDensity));
        float sculpted = baseDensity * (0.64 + 0.58 * wispyEdge) - (1.0 - detail) * 0.13;
        float density = smoothstep(0.035, 0.78, clamp(sculpted, 0.0, 1.0));
        if (density < 0.01) discard;

        // True Sun-directional 3D self-shadowing relief in the local East/North tangent frame
        vec3 rawT = cross(vWorldNorth, N);
        float tLen2 = dot(rawT, rawT);
        vec3 T = tLen2 > 1e-6 ? rawT * inversesqrt(tLen2) : normalize(cross(vec3(1.0, 0.0, 0.0), N));
        vec3 B = normalize(cross(N, T));
        vec2 sunTangent = vec2(dot(L, T), dot(L, B));
        vec2 reliefStep = clamp(sunTangent * 0.0022, vec2(-0.0045), vec2(0.0045));
        vec4 tRelief = texture2D(uCloudsMap, vec2(fract(primaryUv.x + reliefStep.x), clamp(primaryUv.y + reliefStep.y, 0.002, 0.998)));
        float reliefSample = tRelief.r * tRelief.a;
        float sunSlope = clamp((cMain - reliefSample) * 1.65 + (detail - 0.5) * 0.36, -0.45, 0.45);
        float litRelief = smoothstep(-0.38, 0.38, sunSlope);

        float ndotl = dot(N, L);
        float eclipse = moonEclipseFactor(vWorldPos);
        float dayLit = smoothstep(-0.10, 0.34, ndotl) * eclipse;
        float twilight = exp(-pow((ndotl + 0.015) / 0.09, 2.0)) * eclipse;

        vec3 dayCloud = mix(vec3(0.58, 0.67, 0.80), vec3(1.13, 1.12, 1.09), litRelief);
        vec3 nightCloud = vec3(0.068, 0.098, 0.158) * (0.82 + 0.32 * litRelief);
        vec3 col = mix(nightCloud, dayCloud, dayLit);
        col = mix(col, vec3(1.05, 0.52, 0.24), twilight * 0.48);

        // Subtle sunlit silver-lining forward scattering & Rayleigh limb integration
        float silver = pow(max(0.0, dot(V, -L)), 5.0) * (1.0 - density * 0.65) * dayLit * 0.24;
        float limb = pow(max(0.0, 1.0 - abs(dot(N, V))), 3.4) * dayLit;
        col = mix(col, vec3(0.56, 0.78, 1.02), limb * 0.32);
        col += vec3(1.0, 0.96, 0.88) * silver;

        // Keep nightside clouds clearly visible by earthshine/moonlight while city lights shine through gaps
        float alpha = density * mix(0.58, 0.92, dayLit);
        float edgeFade = smoothstep(0.0, 0.14, abs(dot(N, V)));
        alpha *= mix(0.65, 1.0, edgeFade);
        alpha *= clamp(uCloudOpacity, 0.0, 1.0);
        if (alpha < 0.005) discard;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
  });
}
