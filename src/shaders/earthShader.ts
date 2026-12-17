import * as THREE from 'three';

export interface EarthTextureSet {
  dayMap: THREE.Texture;
  nightMap: THREE.Texture;
  normalMap: THREE.Texture;
  specularMap: THREE.Texture;
  cloudsMap: THREE.Texture;
}

export function createEarthMaterial(tex: EarthTextureSet): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDayMap: { value: tex.dayMap },
      uNightMap: { value: tex.nightMap },
      uNormalMap: { value: tex.normalMap },
      uSpecularMap: { value: tex.specularMap },
      uCloudsMap: { value: tex.cloudsMap },
      uCloudPhase: { value: 0 },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uSunRadius: { value: 5.0 },
      uMoonPos: { value: new THREE.Vector3(1e9, 0, 0) },
      uMoonRadius: { value: 0.0 },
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
      uniform sampler2D uDayMap;
      uniform sampler2D uNightMap;
      uniform sampler2D uNormalMap;
      uniform sampler2D uSpecularMap;
      uniform sampler2D uCloudsMap;
      uniform float uCloudPhase;
      uniform vec3 uSunPos;
      uniform float uSunRadius;
      uniform vec3 uMoonPos;
      uniform float uMoonRadius;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      // Analytical Moon eclipse umbra/penumbra on Earth's surface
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
        vec3 Ngeom = normalize(vWorldNormal);
        vec3 L = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Compute surface tangent frame once per fragment for both normal relief & cloud shadow projection
        vec3 dp1 = dFdx(vWorldPos);
        vec3 dp2 = dFdy(vWorldPos);
        vec2 duv1 = dFdx(vUv);
        vec2 duv2 = dFdy(vUv);
        vec3 dp2perp = cross(dp2, Ngeom);
        vec3 dp1perp = cross(Ngeom, dp1);
        vec3 Traw = dp2perp * duv1.x + dp1perp * duv2.x;
        vec3 Braw = dp2perp * duv1.y + dp1perp * duv2.y;
        vec3 T = Traw * inversesqrt(max(dot(Traw, Traw), 1e-8));
        vec3 B = Braw * inversesqrt(max(dot(Braw, Braw), 1e-8));

        vec3 mapN = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
        mapN.xy *= 0.65;
        vec3 N = normalize(mat3(T, B, Ngeom) * mapN);

        vec3 dayCol = texture2D(uDayMap, vUv).rgb;
        vec3 nightCol = texture2D(uNightMap, vUv).rgb;
        float specMask = texture2D(uSpecularMap, vUv).r;

        vec2 primaryCloudUv = vec2(fract(vUv.x - uCloudPhase), vUv.y);
        vec4 cTexAbove = texture2D(uCloudsMap, primaryCloudUv);
        float cloudAbove = cTexAbove.r * cTexAbove.a;

        // Project Sun vector into tangent plane for realistic offset cloud shadows
        float ndotlGeom = dot(Ngeom, L);
        vec2 sunTangent = vec2(dot(L, T), dot(L, B)) / max(0.32, abs(ndotlGeom));
        vec2 shadowShift = clamp(-sunTangent * 0.00048, vec2(-0.0016), vec2(0.0016));
        vec4 cTexShadow = texture2D(
          uCloudsMap,
          vec2(fract(primaryCloudUv.x + shadowShift.x), clamp(primaryCloudUv.y + shadowShift.y, 0.002, 0.998))
        );
        float cloudShadow = cTexShadow.r * cTexShadow.a;

        float ndotl = max(0.0, dot(N, L));
        float eclipse = moonEclipseFactor(vWorldPos);

        // Day diffuse + enriched ocean water reflectance & subtle nightside earthshine
        float dayTerm = ndotl * eclipse * (1.0 - cloudShadow * 0.30);
        vec3 oceanCol = dayCol + vec3(0.016, 0.088, 0.22) * specMask * 0.42;
        vec3 earthshine = mix(vec3(0.008, 0.014, 0.028), vec3(0.016, 0.028, 0.052), specMask) * (1.0 - cloudAbove * 0.45);
        vec3 litDay = oceanCol * (dayTerm * 1.35 + 0.018) + earthshine * (1.0 - smoothstep(0.0, 0.25, ndotlGeom));

        // Ocean specular glint
        vec3 H = normalize(L + V);
        float spec = pow(max(0.0, dot(N, H)), 56.0) * specMask * smoothstep(0.0, 0.2, ndotlGeom) * (1.0 - cloudAbove * 0.85) * eclipse;
        litDay += vec3(1.0, 0.95, 0.88) * spec * 0.62;

        // Warm sunset scattering along terminator
        float twilight = exp(-pow((ndotlGeom + 0.01) / 0.08, 2.0)) * eclipse;
        litDay += vec3(0.95, 0.34, 0.10) * twilight * 0.075 * (1.0 - cloudAbove * 0.45);

        // Daytime atmospheric Rayleigh haze & blue limb
        float fresnel = pow(max(0.0, 1.0 - max(0.0, dot(Ngeom, V))), 3.8);
        float dayAtmos = smoothstep(-0.18, 0.45, ndotlGeom) * eclipse;
        litDay += vec3(0.14, 0.42, 0.95) * (0.045 + fresnel * 0.40) * dayAtmos;

        // City lights on the night side (suppress Black Marble blue moonlight wash & grain; keep crisp warm city cores)
        float nightLuma = dot(nightCol, vec3(0.299, 0.587, 0.114));
        float nightBlueCast = max(0.0, nightCol.b - nightCol.r);
        float nightCitySignal = max(0.0, nightLuma - nightBlueCast * 1.15);
        float nightCityMask = smoothstep(0.035, 0.14, nightCitySignal);
        vec3 cleanNightCol = mix(nightCol * 0.04, nightCol, nightCityMask);
        float nightMask = 1.0 - smoothstep(-0.18, 0.05, ndotlGeom);
        vec3 cities = cleanNightCol * nightMask * (1.0 - cloudAbove * 0.45) * 1.85;

        // Solar eclipse reveals city lights subtly too if total
        float eclipseDark = (1.0 - eclipse) * smoothstep(-0.1, 0.3, ndotlGeom);
        cities += cleanNightCol * eclipseDark * 0.55;

        gl_FragColor = vec4(litDay + cities, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
