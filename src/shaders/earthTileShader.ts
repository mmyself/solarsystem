import * as THREE from 'three';

export interface EarthTileMaterialOptions {
  imageryMap: THREE.Texture;
  elevationMap: THREE.Texture;
  nightMap: THREE.Texture;
  specularMap: THREE.Texture;
  cloudsMap: THREE.Texture;
  tileZoom: number;
  baseRadius: number;
  fadeEdge: number;
}

export function createEarthTileMaterial(opts: EarthTileMaterialOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uImageryMap: { value: opts.imageryMap },
      uLabelMap: { value: null },
      uLabelOpacity: { value: 0 },
      uElevationMap: { value: opts.elevationMap },
      uHasElevation: { value: 0.0 },
      uNightMap: { value: opts.nightMap },
      uTileNightMap: { value: opts.nightMap },
      uHasTileNight: { value: 0.0 },
      uSpecularMap: { value: opts.specularMap },
      uCloudsMap: { value: opts.cloudsMap },
      uCloudPhase: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uTileZoom: { value: opts.tileZoom },
      uBaseRadius: { value: opts.baseRadius },
      uElevExag: { value: 2.2 },
      uFadeEdge: { value: opts.fadeEdge },
      uSubCenterDir: { value: new THREE.Vector3(1, 0, 0) },
      uFadeChordSqInner: { value: 0.08 },
      uFadeChordSqOuter: { value: 0.18 },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uSunRadius: { value: 5.0 },
      uMoonPos: { value: new THREE.Vector3(1e9, 0, 0) },
      uMoonRadius: { value: 0.0 },
      uNightReveal: { value: 0.0 },
      uMapClarity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec2 aEarthUv;
      uniform sampler2D uElevationMap;
      uniform float uHasElevation;
      uniform float uBaseRadius;
      uniform float uElevExag;

      varying vec2 vUv;
      varying vec2 vEarthUv;
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      float decodeTerrarium(vec2 uv) {
        vec3 rgb = texture2D(uElevationMap, clamp(uv, 0.002, 0.998)).rgb * 255.0;
        return max(0.0, (rgb.r * 256.0 + rgb.g + rgb.b / 256.0) - 32768.0);
      }

      void main() {
        vUv = uv;
        vEarthUv = aEarthUv;

        vec3 radial = normalize(position);
        vLocalDir = radial;
        float radialScale = uBaseRadius;
        if (uHasElevation > 0.01) {
          float elevM = decodeTerrarium(uv);
          radialScale += min(0.00018, (elevM * uElevExag * clamp(uHasElevation, 0.0, 1.0)) / 6371000.0);
        }

        vec4 wp = modelMatrix * vec4(radial * radialScale, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * radial);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uImageryMap;
      uniform sampler2D uLabelMap;
      uniform float uLabelOpacity;
      uniform sampler2D uElevationMap;
      uniform float uHasElevation;
      uniform sampler2D uNightMap;
      uniform sampler2D uTileNightMap;
      uniform float uHasTileNight;
      uniform sampler2D uSpecularMap;
      uniform sampler2D uCloudsMap;
      uniform float uCloudPhase;
      uniform float uOpacity;
      uniform float uTileZoom;
      uniform float uFadeEdge;
      uniform vec3 uSubCenterDir;
      uniform float uFadeChordSqInner;
      uniform float uFadeChordSqOuter;
      uniform vec3 uSunPos;
      uniform float uSunRadius;
      uniform vec3 uMoonPos;
      uniform float uMoonRadius;
      uniform float uNightReveal;
      uniform float uMapClarity;

      varying vec2 vUv;
      varying vec2 vEarthUv;
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      float decodeElevM(vec2 uv) {
        vec3 rgb = texture2D(uElevationMap, clamp(uv, 0.002, 0.998)).rgb * 255.0;
        return max(0.0, (rgb.r * 256.0 + rgb.g + rgb.b / 256.0) - 32768.0);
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
        if (uOpacity <= 0.01) discard;

        float alpha = uOpacity;
        if (uFadeEdge > 0.5) {
          // At z=15 both cosines round to 1.0 in float32. Squared chord preserves the same feather.
          vec3 chord = normalize(vLocalDir) - normalize(uSubCenterDir);
          alpha *= 1.0 - smoothstep(uFadeChordSqInner, uFadeChordSqOuter, dot(chord, chord));
          if (alpha <= 0.005) discard;
        }

        vec3 Ngeom = normalize(vWorldNormal);
        vec3 L = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotlGeom = dot(Ngeom, L);

        // Compute tangent basis once and reuse for DEM relief & cloud shadow projection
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

        float specMask = texture2D(uSpecularMap, vEarthUv).r;
        float elevC = 0.0;
        vec3 N = Ngeom;

        if (uHasElevation > 0.01) {
          float du = 1.0 / 256.0;
          float dv = 1.0 / 256.0;
          elevC = decodeElevM(vUv);
          float hR = decodeElevM(vec2(vUv.x + du, vUv.y));
          float hU = decodeElevM(vec2(vUv.x, vUv.y + dv));

          float latRad = (vEarthUv.y - 0.5) * 3.14159265;
          float mPerTex = (40075017.0 * max(0.18, cos(latRad))) / (256.0 * exp2(uTileZoom));
          float maxPeak = max(hR, hU);
          float landReliefMask = smoothstep(1.0, 35.0, max(elevC, maxPeak));
          float slopeScale = 2.2 * landReliefMask * clamp(uHasElevation, 0.0, 1.0) * (1.0 - clamp(uMapClarity, 0.0, 1.0) * 0.78);
          vec3 mapN = normalize(vec3(
            clamp((elevC - hR) / mPerTex * slopeScale, -0.85, 0.85),
            clamp((elevC - hU) / mPerTex * slopeScale, -0.85, 0.85),
            1.0
          ));
          N = normalize(mat3(T, B, Ngeom) * mapN);
        }

        // Mask ocean glint strictly to water (not high snowfields / inland lakes)
        float waterMask = specMask * (1.0 - smoothstep(2.0, 30.0, elevC));
        vec3 dayCol = texture2D(uImageryMap, vUv).rgb;
        if (uLabelOpacity > 0.0) {
          vec4 label = texture2D(uLabelMap, vUv);
          dayCol = mix(dayCol, label.rgb, label.a * uLabelOpacity);
        }

        vec2 primaryCloudUv = vec2(fract(vEarthUv.x - uCloudPhase), vEarthUv.y);
        vec4 cTexAbove = texture2D(uCloudsMap, primaryCloudUv);
        float cloudAbove = cTexAbove.r * cTexAbove.a;

        // Tangent-projected cloud shadow matching lowered orbital cloud altitude (skip on night side)
        float cloudShadow = 0.0;
        if (ndotlGeom > -0.09) {
          vec2 sunTangent = vec2(dot(L, T), dot(L, B)) / max(0.32, abs(ndotlGeom));
          vec2 shadowShift = clamp(-sunTangent * 0.00048, vec2(-0.0016), vec2(0.0016));
          vec4 cTexShadow = texture2D(
            uCloudsMap,
            vec2(fract(primaryCloudUv.x + shadowShift.x), clamp(primaryCloudUv.y + shadowShift.y, 0.002, 0.998))
          );
          cloudShadow = cTexShadow.r * cTexShadow.a;
        }

        float ndotl = max(0.0, dot(N, L)) * smoothstep(-0.08, 0.08, ndotlGeom);
        float eclipse = moonEclipseFactor(vWorldPos);

        float clar = clamp(uMapClarity, 0.0, 1.0);
        float nightRev = clamp(uNightReveal, 0.0, 1.0);
        float localDay = smoothstep(-0.12, 0.14, ndotlGeom) * eclipse;
        float dayClar = clar * localDay;

        float nightAmbient = mix(0.018, 0.062, max(nightRev * 0.65, clar * 0.85));
        float dayAmbient = mix(mix(0.018, 0.22, nightRev), 0.72, clar);
        float ambientFloor = mix(nightAmbient, dayAmbient, localDay);
        float shadowAmt = cloudShadow * 0.28 * (1.0 - nightRev * 0.85) * (1.0 - clar);
        float effectiveNdotl = mix(ndotl, mix(0.32, 0.65, ndotl), dayClar * 0.75);
        float dayTerm = effectiveNdotl * eclipse * (1.0 - shadowAmt);
        vec3 oceanCol = dayCol + vec3(0.012, 0.068, 0.17) * waterMask * 0.34;
        vec3 earthshine = mix(vec3(0.008, 0.014, 0.028), vec3(0.016, 0.028, 0.052), waterMask) * (1.0 - cloudAbove * 0.45);
        vec3 ambientTint = mix(vec3(0.46, 0.62, 0.94), vec3(1.0), localDay);
        vec3 litDay = oceanCol * (dayTerm * mix(1.32, 0.92, dayClar) + ambientFloor * ambientTint) + earthshine * (1.0 - smoothstep(0.0, 0.25, ndotlGeom));

        // Ocean specular glint
        if (waterMask > 0.01 && ndotlGeom > 0.0) {
          vec3 H = normalize(L + V);
          float spec = pow(max(0.0, dot(N, H)), 56.0) * waterMask * smoothstep(0.0, 0.2, ndotlGeom) * (1.0 - cloudAbove * 0.85) * eclipse * (1.0 - dayClar * 0.7);
          litDay += vec3(1.0, 0.95, 0.88) * spec * 0.56;
        }

        // Warm sunset scattering along terminator
        float tw = (ndotlGeom + 0.01) / 0.08;
        float twilight = exp(-(tw * tw)) * eclipse;
        litDay += vec3(0.95, 0.34, 0.10) * twilight * 0.075 * (1.0 - cloudAbove * 0.45) * (1.0 - dayClar * 0.7);

        // Daytime atmospheric Rayleigh haze & blue limb
        float fresnel = pow(max(0.0, 1.0 - max(0.0, dot(Ngeom, V))), 3.8);
        float dayAtmos = smoothstep(-0.18, 0.45, ndotlGeom) * eclipse;
        litDay += vec3(0.14, 0.42, 0.95) * (0.042 + fresnel * 0.38) * dayAtmos * (1.0 - dayClar * 0.65);

        // City lights on the night side (skip uNightMap texture fetch in broad daylight)
        float nightMask = (1.0 - smoothstep(-0.18, 0.05, ndotlGeom)) * (1.0 - dayClar);
        float eclipseDark = (1.0 - eclipse) * smoothstep(-0.1, 0.3, ndotlGeom);
        vec3 cities = vec3(0.0);
        if (nightMask > 0.005 || eclipseDark > 0.005) {
          vec3 baseNight = texture2D(uNightMap, vEarthUv).rgb;
          vec3 nightCol = baseNight;
          if (uHasTileNight > 0.01) {
            vec3 tileNight = texture2D(uTileNightMap, vUv).rgb;
            nightCol = mix(baseNight, tileNight, clamp(uHasTileNight, 0.0, 1.0));
          }
          float nightLuma = dot(nightCol, vec3(0.299, 0.587, 0.114));
          float nightBlueCast = max(0.0, nightCol.b - nightCol.r);
          float nightCitySignal = max(0.0, nightLuma - nightBlueCast * 1.15);
          float nightCityMask = smoothstep(0.035, 0.14, nightCitySignal);
          vec3 cleanNightCol = mix(nightCol * 0.04, nightCol, nightCityMask);
          float altCityFade = 1.0 - nightRev * 0.88;
          float cityFactor = nightMask * altCityFade * (1.0 - cloudAbove * 0.45) * 1.85 + eclipseDark * 0.55;
          cities = cleanNightCol * cityFactor;
        }

        gl_FragColor = vec4(litDay + cities, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}
