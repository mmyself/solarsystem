import * as THREE from 'three';
import {
  DUSTUPS_TEXAS_LOCATION,
  type GeocentricSkyBodyState,
  JEBEL_IRHOUD_LOCATION,
  type LocalEnuFrame,
  computeGeocentricSkyBodies,
  computeLocalEnuFrame,
} from '../astronomy/groundObserver.ts';
import { fbm2D, makePerm, makeRandom } from './proceduralTextures.ts';
import { landmarkGrid, loadLandmarkRelief } from './landmarkRelief.ts';
import { IrhoudFinds } from './irhoudFinds.ts';
import { createSavanna } from './irhoudSavanna.ts';
import { createCoastalCrown } from './coastalVegetation.ts';
import { addDryScrub, buildExcavation, buildRockFace, detailCamp, plantCactus, weatherStone } from './landmarkDetails.ts';

export type EarthLandmarkSiteId = 'dustups' | 'irhoud';

export interface EarthLandmarkSkyTelemetry {
  enu: LocalEnuFrame;
  bodies: GeocentricSkyBodyState[];
  sunAltDeg: number;
  moonAltDeg: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Centerline X (eastM) of the carved dry arroyo wash at DUSTUPS Ranch. */
export function dustupsArroyoCenterEastM(southM: number): number {
  return 3.0 + Math.sin(southM * 0.036) * 6.5 + Math.cos(southM * 0.014) * 3.0;
}

/**
 * Pure terrain heightfield (in metres) for DUSTUPS Ranch (Chihuahuan Desert hardpan, Eagle Mountain foothills).
 * Local ENU coords: +eastM East, +southM South (-southM = North toward Eagle Mountains).
 */
export function sampleDustupsHeightM(eastM: number, southM: number): number {
  // Subtle alluvial fan slope rising northward toward the Eagle Mountains
  let y = Math.max(-4.5, (-southM) * 0.022) + Math.min(4, eastM * eastM * 0.0000144);
  // Gentle desert undulation
  y += Math.sin(eastM * 0.028 + southM * 0.017) * 0.42 + Math.cos(eastM * 0.062 - southM * 0.041) * 0.18;

  // Carved dry arroyo channel (~1.85 m deep)
  const arroyoX = dustupsArroyoCenterEastM(southM);
  const dx = Math.abs(eastM - arroyoX);
  const arroyoDepth = 1.85 * (1 - smoothstep(1.8, 7.6, dx));
  y -= arroyoDepth;

  // Three contour earthwork swales (trough uphill, compacted berm downhill)
  const swaleArcs = [-16, -36, -58];
  const offArroyo = smoothstep(6.2, 11.5, dx);
  for (const s0 of swaleArcs) {
    const curveS = s0 + Math.sin(eastM * 0.038) * 3.4 + eastM * 0.06;
    const ds = southM - curveS;
    const insideSpan = 1 - smoothstep(28, 48, Math.abs(eastM - (eastM < arroyoX ? -24 : 26)));
    const berm = Math.exp(-((ds - 1.35) * (ds - 1.35)) / 1.8) * 0.56;
    const trough = Math.exp(-((ds + 1.15) * (ds + 1.15)) / 1.6) * 0.36;
    y += (berm - trough) * offArroyo * insideSpan;
  }

  return y;
}

export function clampDustupsWalk(
  eastM: number,
  southM: number
): { eastM: number; southM: number; yM: number } {
  const maxR = 72;
  const r = Math.hypot(eastM, southM);
  let e = eastM;
  let s = southM;
  if (r > maxR) {
    const k = maxR / r;
    e *= k;
    s *= k;
  }
  return { eastM: e, southM: s, yM: sampleDustupsHeightM(e, s) };
}

/**
 * Pure terrain heightfield (in metres) for Jebel Irhoud, Morocco.
 * Elevated limestone cave terrace at (0, 0) (~42 m above the eastern savanna-steppe plain),
 * limestone ridge climbing west (eastM < -5), sweeping drop east (eastM = 8..95 m) onto wide flat plain.
 */
export function sampleIrhoudHeightM(eastM: number, southM: number): number {
  const plainRoll =
    1.15 +
    Math.sin(eastM * 0.011 + southM * 0.009) * 1.15 +
    Math.cos(eastM * 0.023 - southM * 0.019) * 0.58;

  // Main north-south limestone ridge edge curving slightly around the lookout brow
  const ridgeEdgeE = 8.5 + Math.cos(southM * 0.018) * 4.5 + Math.sin(southM * 0.042) * 1.6;
  const distEast = eastM - ridgeEdgeE;
  const slopeDown = 1 - smoothstep(0, 88, distEast);

  // Taper slowly along north/south ridge ends so the hill reads naturally as an outcrop massif
  const ridgeAlong = 1 - smoothstep(95, 290, Math.abs(southM));
  const terraceH = 40.8 * slopeDown * (0.28 + 0.72 * ridgeAlong);

  // Limestone wall/crest rising west behind the cave brow (eastM < -6)
  const backRise = 22.0 * smoothstep(6.0, 52.0, -eastM) * (0.35 + 0.65 * ridgeAlong);
  // Gently carve a flat walkable lookout apron right around (0, 0)
  const flatApron = (1 - smoothstep(4.5, 13.0, Math.hypot(eastM - 2.0, southM * 0.45)));
  const terraceBase = 42.0;

  let y = plainRoll + terraceH + backRise;
  y = y * (1 - flatApron * 0.86) + terraceBase * (flatApron * 0.86);

  // Gentle rocky dry wadi channel winding across the midground savanna (eastM ~ 325..435 m)
  if (eastM > 240) {
    const wadiE = 380 + Math.sin(southM * 0.007) * 55 + Math.cos(southM * 0.003) * 25;
    const dw = Math.abs(eastM - wadiE);
    y -= 2.1 * (1 - smoothstep(8, 28, dw));
  }

  return y;
}

export function clampIrhoudWalk(
  eastM: number,
  southM: number
): { eastM: number; southM: number; yM: number } {
  const e = Math.max(-1.5, Math.min(15.5, eastM));
  const s = Math.max(-26, Math.min(26, southM));
  return { eastM: e, southM: s, yM: sampleIrhoudHeightM(e, s) };
}

function createGroundTexture(site: EarthLandmarkSiteId): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(site === 'dustups' ? 77101 : 88202);

  if (site === 'dustups') {
    ctx.fillStyle = '#c2986e';
    ctx.fillRect(0, 0, size, size);
    // Fine desert pebbles and grit
    for (let i = 0; i < 4200; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 0.8 + rnd() * 2.8;
      const d = (rnd() - 0.5) * 44;
      ctx.fillStyle = `rgba(${Math.round(184 + d)}, ${Math.round(140 + d * 0.8)}, ${Math.round(98 + d * 0.6)}, 0.42)`;
      ctx.fillRect(x, y, r, r);
    }
    // Subtle sun-baked hardpan mud cracks
    ctx.strokeStyle = 'rgba(105, 72, 46, 0.24)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 85; i++) {
      let x = rnd() * size;
      let y = rnd() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        x += (rnd() - 0.5) * 26;
        y += (rnd() - 0.5) * 26;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#bba47a';
    ctx.fillRect(0, 0, size, size);
    // Limestone dust & dry steppe grass grain
    for (let i = 0; i < 4400; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const w = 1 + rnd() * 3.5;
      const h = 1 + rnd() * 2.4;
      const warm = rnd() > 0.35;
      if (warm) {
        const d = (rnd() - 0.5) * 38;
        ctx.fillStyle = `rgba(${Math.round(186 + d)}, ${Math.round(162 + d * 0.85)}, ${Math.round(118 + d * 0.7)}, 0.4)`;
      } else {
        ctx.fillStyle = 'rgba(116, 122, 74, 0.26)';
      }
      ctx.fillRect(x, y, w, h);
    }
  }

  const grain = ctx.getImageData(0, 0, size, size);
  const perm = makePerm(762);
  for (let i = 0; i < size * size; i++) {
    const n = fbm2D((i % size) / size, Math.floor(i / size) / size, perm, 5, 6);
    const shade = (n - 0.5) * 108 + (rnd() - 0.5) * 46;
    for (let k = 0; k < 3; k++) grain.data[4 * i + k] += shade;
  }
  ctx.putImageData(grain, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyMaterial(site: EarthLandmarkSiteId): THREE.ShaderMaterial {
  const noise = new Uint8Array(256 * 256);
  const perm = makePerm(232);
  for (let i = 0; i < noise.length; i++) noise[i] = fbm2D(i % 256 / 256, (i >> 8) / 256, perm, 6, 4) * 255;
  const cirrus = new THREE.DataTexture(noise, 256, 256, THREE.RedFormat);
  cirrus.wrapS = cirrus.wrapT = THREE.RepeatWrapping;
  cirrus.magFilter = THREE.LinearFilter;
  cirrus.minFilter = THREE.LinearMipmapLinearFilter;
  cirrus.generateMipmaps = cirrus.needsUpdate = true;
  const hazeCol =
    site === 'dustups'
      ? new THREE.Color(0.83, 0.80, 0.74)
      : new THREE.Color(0.85, 0.81, 0.73);

  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDirLocal: { value: new THREE.Vector3(0.4, 0.6, 0.6).normalize() },
      uOpacity: { value: 1.0 },
      uHazeColor: { value: hazeCol },
      uCirrus: { value: cirrus },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDirLocal;
      uniform float uOpacity;
      uniform vec3 uHazeColor;
      uniform sampler2D uCirrus;
      uniform float uTime;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 sunDir = normalize(uSunDirLocal);
        float elev = clamp(d.y, -0.25, 1.0);
        float sunAlt = sunDir.y;

        float dayT = smoothstep(-0.12, 0.22, sunAlt);
        float sunsetT = exp(-pow(abs(sunAlt - 0.03) / 0.14, 2.0));

        vec3 zenithDay = vec3(0.095, 0.30, 0.59);
        vec3 horizonDay = uHazeColor;
        vec3 zenithNight = vec3(0.012, 0.018, 0.042);
        vec3 horizonNight = vec3(0.025, 0.032, 0.062);

        vec3 zenith = mix(zenithNight, zenithDay, dayT);
        vec3 horizon = mix(horizonNight, horizonDay, dayT);

        float grad = pow(clamp(1.0 - max(0.0, elev), 0.0, 1.0), 4.1);
        vec3 col = mix(zenith, horizon, grad);

        // Warm golden-terracotta sunset glow around the Sun azimuth
        float muSun = max(0.0, dot(d, sunDir));
        float antiHorizon = pow(clamp(1.0 - abs(elev), 0.0, 1.0), 3.4);
        vec3 sunsetGlow = vec3(1.0, 0.44, 0.18) * (0.25 + 0.75 * pow(muSun, 3.0)) * antiHorizon * sunsetT;
        col += sunsetGlow * 0.92;
        vec2 layer = d.xz / max(.04, d.y + .035) * vec2(.085, .19) + uTime * vec2(.00046, .00012);
        float wisps = texture2D(uCirrus, layer).r * .75 + .25 * texture2D(uCirrus, layer * 3.4).r;
        float cloud = smoothstep(.525, .78, wisps) * smoothstep(.02, .24, d.y);
        col = mix(col, vec3(.94,.93,.92) + sunsetGlow, cloud * .62 * dayT);

        // Crisp solar disc + subtle desert aureole
        float disc = smoothstep(0.999979, 0.999995, muSun) * smoothstep(-0.04, 0.02, sunAlt);
        float aureole = pow(muSun, 26.0) * 0.28 * dayT;
        col += vec3(1.0, 0.94, 0.80) * (disc * 2.4 + aureole);

        // Night sky lets real starfield/Milky Way shine cleanly through
        float skyAlpha = mix(0.12, 0.995, dayT) * uOpacity;
        if (d.y < -0.02) {
          col = mix(col, horizon * 0.45, smoothstep(0.02, 0.18, -d.y));
        }
        gl_FragColor = vec4(col, clamp(skyAlpha, 0.0, 1.0));
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
  });
}

function createTerrainMaterial(
  site: EarthLandmarkSiteId,
  hearthPos = new THREE.Vector3()
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      uGroundTex: { value: createGroundTexture(site) },
      uGravel: { value: null },
      uGravelReady: { value: 0 },
      uRegion: { value: null },
      uRanch: { value: null },
      uRegionReady: { value: 0 },
      uRanchReady: { value: 0 },
      uTexas: { value: site === 'dustups' },
      uPrehistoric: { value: false },
      uSunDirLocal: { value: new THREE.Vector3(0.4, 0.6, 0.6).normalize() },
      uDayT: { value: 1.0 },
      uSunsetT: { value: 0.0 },
      uHearthPos: { value: hearthPos.clone() },
      uEmberIntensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      #include <shadowmap_pars_vertex>
      attribute vec3 aTerrainColor;
      varying vec3 vColor;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying float vCamDist;
      void main() {
        vColor = aTerrainColor;
        vLocalPos = position;
        vNormal = normalize(normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 worldPosition = modelMatrix * vec4(position, 1.);
        vec3 transformedNormal = normalMatrix * normal;
        #include <shadowmap_vertex>
        vCamDist = length(mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      uniform sampler2D uGroundTex;
      uniform sampler2D uGravel;
      uniform float uGravelReady;
      uniform sampler2D uRegion;
      uniform sampler2D uRanch;
      uniform float uRegionReady;
      uniform float uRanchReady;
      uniform bool uTexas;
      uniform bool uPrehistoric;
      uniform vec3 uSunDirLocal;
      uniform float uDayT;
      uniform float uSunsetT;
      uniform vec3 uHearthPos;
      uniform float uEmberIntensity;
      varying vec3 vColor;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying float vCamDist;
      vec3 acesFilm(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }
      // Sub-pixel clumps on the far slopes, dispersed rather than aligned to the satellite pixels.
      float scrub(vec2 ground) {
        vec2 cell = ground * .23;
        vec2 id = floor(cell);
        vec2 offset = fract(sin(vec2(dot(id, vec2(17.7, 121.5)), dot(id, vec2(83.2, 18.4)))) * 14326.3);
        vec2 delta = fract(cell) - (.22 + offset * .56);
        float footprint = length(fwidth(cell));
        float speck = 1. - smoothstep(.025, .185 + min(.14, footprint * .4), length(delta));
        return speck * smoothstep(.36, .75, offset.y) * (1. - smoothstep(.22, .8, footprint));
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 n = normalize(vNormal);
        vec3 sunDir = normalize(uSunDirLocal);

        // World-space ground grain faded gently with distance (no stretching or moiré)
        vec2 ground = vLocalPos.xz;
        float radius = length(ground);
        vec3 fine = texture2D(uGroundTex, ground * 0.325).rgb;
        vec3 grain = texture2D(uGroundTex, ground * mat2(.069,.031,-.031,.069)).rgb;
        float pebbles = texture2D(uGravel, ground * .29).r;
        float grit = mix(fine.r * 1.9, clamp(pebbles * 2.55, .16, 2.), uGravelReady)
          * clamp(grain.r * 1.94, .66, 1.28);
        float mottling = texture2D(uGroundTex, ground * .008).r;

        // Subtle large-scale savanna grass vs. warm olive steppe sweeps across kilometres
        float macroA = 0.5 + 0.5 * sin(vLocalPos.x * 0.0042 + sin(vLocalPos.z * 0.0029) * 1.4) * cos(vLocalPos.z * 0.0038);
        float macroB = 0.5 + 0.5 * cos(vLocalPos.x * 0.0011 - vLocalPos.z * 0.0013 + 0.7);
        float plainMask = 1.0 - smoothstep(6.0, 24.0, vLocalPos.y);
        vec3 goldenSavanna = vec3(0.51, 0.39, 0.14);
        vec3 oliveSteppe = vec3(0.28, 0.27, 0.10);
        vec3 sweepCol = mix(oliveSteppe, goldenSavanna, macroA * 0.65 + macroB * 0.35);
        vec3 baseAlbedo = mix(vColor, sweepCol, uPrehistoric ? max(plainMask, smoothstep(16., 48., ground.x)) * .69 : 0.);
        vec2 northUp = ground * vec2(1., -1.);
        vec3 region = texture2D(uRegion, .5 + northUp / 16384., -.7).rgb;
        vec3 ranch = texture2D(uRanch, .5 + northUp / 2560.).rgb;
        region = mix(region, ranch, uRanchReady * (1. - smoothstep(1080., 1280., max(abs(ground.x), abs(ground.y)))));
        float cover = uTexas ? smoothstep(52., 122., radius) : smoothstep(48., 270., radius);
        if (uPrehistoric) region = sweepCol * (.58 + .62 * mottling);
        baseAlbedo = mix(baseAlbedo, region, cover * uRegionReady);
        baseAlbedo *= mix(1., grit * (.64 + mottling * .6), 1. - smoothstep(24., 110., vCamDist));
        vec2 drift = texture2D(uGroundTex, ground * .00074).rg;
        float patches = texture2D(uGroundTex, ground * .0017 + drift * .098).r;
        float gravel = texture2D(uGravel, ground * .0087 + drift * .04).r;
        float variation = (patches - .54) * .92 + (gravel - .38) * .86 * uGravelReady;
        float scrubMask = scrub(ground) + .7 * scrub(ground * mat2(.36, .31, -.31, .36));
        float farDetail = smoothstep(26., 92., radius);
        baseAlbedo *= 1. + farDetail * clamp(variation, -.38, .35);
        baseAlbedo *= 1. - farDetail * min(.83, scrubMask * .84);
        baseAlbedo *= 1. - .24 * smoothstep(.04, .38, 1. - n.y);
        if (!uTexas) {
          float shade = (1. - smoothstep(-5., 1., ground.x)) * (1. - smoothstep(8., 17., abs(ground.y + 3.)));
          baseAlbedo *= 1. - shade * .68;
        }

        // Directional Sun diffuse (Lambertian 1/PI matching MeshStandardMaterial)
        vec3 sunCol = vec3(1.0, 0.92 - uSunsetT * 0.28, 0.82 - uSunsetT * 0.44);
        float sunInt = 0.08 + uDayT * 2.35;
        float ndl = max(0.0, dot(n, sunDir)) * smoothstep(-0.04, 0.06, sunDir.y);
        vec3 lit = baseAlbedo * sunCol * sunInt * ndl * 0.3183 * getShadowMask();

        // Hemisphere sky/ground fill + ambient (dark cool moonlight fill at night)
        float hemiUp = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 skyFill = mix(vec3(0.06, 0.09, 0.18), vec3(0.76, 0.84, 0.98), uDayT);
        vec3 groundFill = mix(vec3(0.03, 0.03, 0.05), vec3(0.32, 0.22, 0.12), uDayT);
        vec3 hemiCol = mix(groundFill, skyFill, hemiUp);
        float hemiInt = 0.14 + uDayT * 0.85;
        lit += baseAlbedo * hemiCol * hemiInt * 0.3183;
        lit += baseAlbedo * mix(vec3(0.05, 0.06, 0.10), vec3(0.92, 0.82, 0.66), uDayT) * (0.08 + uDayT * 0.24) * 0.3183;

        // Warm cave hearth ember light falloff
        float dH = length(vLocalPos - uHearthPos);
        float emberAtten = 1.0 / (1.0 + dH * dH * 0.14);
        float emberMask = 1.0 - smoothstep(2.0, 20.0, dH);
        lit += baseAlbedo * vec3(1.0, 0.48, 0.14) * uEmberIntensity * emberAtten * emberMask * 0.35;

        // ACESFilmic tone mapping (exposure 1.05) -> sRGB matching MeshStandardMaterial
        vec3 terrainSrgb = pow(acesFilm(lit * 1.05), vec3(1.0 / 2.2));

        // Match exact alpha-composited sky dome horizon color at Day, Sunset, and Night
        float skyAlt = sunDir.y;
        float skyDayT = smoothstep(-0.12, 0.22, skyAlt);
        float skySunsetT = exp(-pow(abs(skyAlt - 0.03) / 0.14, 2.0));
        vec3 horizonCol = mix(vec3(0.025, 0.032, 0.062), uTexas ? vec3(.83,.80,.74) : vec3(.85,.81,.73), skyDayT);
        vec3 horizDir = normalize(vec3(vLocalPos.x, 0.0, vLocalPos.z) + vec3(1e-5, 0.0, 0.0));
        float muSun = max(0.0, dot(horizDir, sunDir));
        horizonCol += vec3(1.0, 0.44, 0.18) * (0.25 + 0.75 * pow(muSun, 3.0)) * skySunsetT * 0.92;
        float skyAlpha = mix(0.12, 0.995, skyDayT);
        vec3 compositedHorizon = mix(vec3(0.015, 0.020, 0.035), horizonCol, skyAlpha);

        float hazeT = 1.0 - exp(-max(0.0, vCamDist - 80.0) / 5700.0);
        vec3 aerial = mix(compositedHorizon, vec3(.45,.56,.72), .72 * skyDayT);
        vec3 finalCol = mix(terrainSrgb, aerial, hazeT);
        finalCol = mix(finalCol, compositedHorizon, smoothstep(7250., 8160., radius) * (1. - smoothstep(100., 390., vLocalPos.y)));
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

/**
 * Reusable 1:1 3D Earth landmark scene supporting:
 * - `'dustups'`: Shaun Overton's DUSTUPS Ranch (Eagle Mountains foothills, Hudspeth County, West Texas)
 * - `'irhoud'`: Jebel Irhoud limestone cave hill overlooking the savanna-steppe (Morocco)
 */
export class EarthLandmarkScene {
  public readonly site: EarthLandmarkSiteId;
  public readonly location: typeof DUSTUPS_TEXAS_LOCATION | typeof JEBEL_IRHOUD_LOCATION;
  public readonly group = new THREE.Group();
  public lastSunAltDeg = 28;

  private initialized = false;
  private skyMat!: THREE.ShaderMaterial;
  private terrainMat!: THREE.ShaderMaterial;
  private readonly prehistoric = new THREE.Group();
  private readonly excavation = new THREE.Group();
  public finds?: IrhoudFinds;
  private groundHeight: (e: number, s: number) => number;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private ambientLight!: THREE.AmbientLight;
  private emberLight?: THREE.PointLight;
  private emberMat?: THREE.MeshBasicMaterial;
  private animateSavanna?: ReturnType<typeof createSavanna>;
  private setDetail!: (lite: boolean) => void;

  constructor(site: EarthLandmarkSiteId) {
    this.site = site;
    this.groundHeight = site === 'dustups' ? sampleDustupsHeightM : sampleIrhoudHeightM;
    this.location = site === 'dustups' ? DUSTUPS_TEXAS_LOCATION : JEBEL_IRHOUD_LOCATION;
    this.group.name = site === 'dustups' ? 'DustupsTexasScene' : 'JebelIrhoudMoroccoScene';
    this.group.visible = false;
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.skyMat = createSkyMaterial(this.site);
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(32000, 48, 28), this.skyMat);
    skyDome.renderOrder = -1;
    this.group.add(skyDome);

    this.hemiLight = new THREE.HemisphereLight(0xdceaff, 0x8e6b4a, 0.92);
    this.ambientLight = new THREE.AmbientLight(0xf6e6d0, 0.25);
    this.sunLight = new THREE.DirectionalLight(0xfff1d8, 2.35);
    this.sunLight.position.set(140, 220, 120);
    const extent = this.site === 'irhoud' ? 32 : 68;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera = new THREE.OrthographicCamera(-extent, extent, extent, -extent, 1, 450);
    this.sunLight.shadow.bias = -.00013;
    this.sunLight.shadow.normalBias = .035;
    this.sunLight.target.position.y = this.site === 'irhoud' ? 42 : 0;
    this.group.add(this.hemiLight, this.ambientLight, this.sunLight, this.sunLight.target);

    if (this.site === 'dustups') {
      this.buildDustupsLandscape();
    } else {
      this.buildIrhoudLandscape();
    }
    this.group.traverse(child => {
      if (!(child instanceof THREE.Mesh) || child === skyDome) return;
      child.receiveShadow = true;
      child.castShadow = child.material !== this.terrainMat;
    });
  }

  private buildDustupsLandscape(): void {
    const geo = landmarkGrid();

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cHardpan = new THREE.Color('#c99d70');
    const cRedSoil = new THREE.Color('#ad6e46');
    const cSilt = new THREE.Color('#dfd0b3');
    const cBerm = new THREE.Color('#9a7750');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const e = pos.getX(i);
      const s = pos.getZ(i);
      const y = sampleDustupsHeightM(e, s);
      pos.setY(i, y);

      const arroyoDx = Math.abs(e - dustupsArroyoCenterEastM(s));
      const inWash = 1 - smoothstep(2.0, 7.2, arroyoDx);
      const patch = 0.5 + 0.5 * Math.sin(e * 0.045 + s * 0.03);
      cTmp.copy(cHardpan).lerp(cRedSoil, patch * 0.52);
      cTmp.lerp(cSilt, inWash * 0.72);
      // Slight darkening along contour swale berms
      for (const s0 of [-16, -36, -58]) {
        const ds = Math.abs(s - (s0 + Math.sin(e * 0.038) * 3.4 + e * 0.06));
        if (ds < 3.0 && arroyoDx > 6.5) {
          cTmp.lerp(cBerm, (1 - ds / 3.0) * 0.45);
        }
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('aTerrainColor', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    this.terrainMat = createTerrainMaterial('dustups');
    const terrain = new THREE.Mesh(geo, this.terrainMat);
    this.group.add(terrain);
    loadLandmarkRelief('dustups', geo, this.terrainMat, sampleDustupsHeightM, sample => {
      this.groundHeight = sample;
    });

    // 6 hand-stacked dry-stone rock check dams across the arroyo wash + trapped pale silt aprons
    const rnd = makeRandom(30818);
    const rockGeo = new THREE.DodecahedronGeometry(0.45, 1);
    const rockMat = weatherStone(new THREE.MeshStandardMaterial({ color: 0xb79a7a, roughness: 0.97 }));
    const vertices = rockGeo.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
      const k = 1 + .17 * Math.sin(x * 14 + y * 5) * Math.cos(z * 17);
      vertices.setXYZ(i, x*k, y*k, z*k);
    }
    rockGeo.computeVertexNormals();
    const damSouthPositions = [-8, -20, -32, -45, -59, -74];
    const damRocks: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const sPos of damSouthPositions) {
      const cx = dustupsArroyoCenterEastM(sPos);
      // Hand-stacked rock wall across wash
      for (let row = 0; row < 4; row++) {
        for (let k = -10; k <= 10; k++) {
          const rx = cx + k * 0.38 + (rnd() - 0.5) * 0.18;
          const rz = sPos + (rnd() - 0.5) * 0.28 - k*k * .004;
          const ry = sampleDustupsHeightM(rx, rz) + 0.08 + row * 0.145;
          dummy.position.set(rx, ry, rz);
          dummy.rotation.set(rnd() * .36, rnd() * Math.PI, rnd() * .37);
          dummy.scale.set(.52 + rnd() * .19, .21 + rnd() * .17, .5 + rnd() * .2);
          dummy.updateMatrix();
          damRocks.push(dummy.matrix.clone());
        }
      }
    }

    // Scattered desert boulders
    for (let i = 0; i < 140; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 7 + Math.pow(rnd(), 0.72) * 74;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      const ry = sampleDustupsHeightM(rx, rz) + 0.08;
      dummy.position.set(rx, ry, rz);
      dummy.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
      const sc = 0.12 + rnd() ** 3 * 1.25;
      dummy.scale.set(sc * (0.9 + rnd() * 0.5), sc * (0.4 + rnd() * 0.4), sc * (0.9 + rnd() * 0.4));
      dummy.updateMatrix();
      damRocks.push(dummy.matrix.clone());
    }
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, damRocks.length);
    damRocks.forEach((m, i) => {
      rockInst.setMatrixAt(i, m);
      rockInst.setColorAt(i, new THREE.Color().setScalar(.62 + rnd() * .78));
    });
    rockInst.instanceMatrix.needsUpdate = true;
    this.group.add(rockInst);

    const plantings: THREE.Vector3[] = [];
    for (const s0 of [-16, -36, -58]) {
      for (let e = -42; e <= 44; e += 4.2) {
        const arroyoDx = Math.abs(e - dustupsArroyoCenterEastM(s0));
        if (arroyoDx < 8.5) continue;
        const s = s0 + Math.sin(e * 0.038) * 3.4 + e * 0.06 + (rnd() - 0.5) * 0.9;
        const y = sampleDustupsHeightM(e, s);
        plantings.push(new THREE.Vector3(e, y, s));
      }
    }
    this.setDetail = addDryScrub(this.group, sampleDustupsHeightM, plantings);
    plantCactus(this.group, sampleDustupsHeightM);

    // Ocotillo cane fans with coral-red tips
    const caneGeo = new THREE.CylinderGeometry(0.009, 0.026, 2.7, 5);
    caneGeo.translate(0, 1.35, 0);
    const caneMat = new THREE.MeshStandardMaterial({ color: 0x576138, roughness: 0.9 });
    const tipGeo = new THREE.SphereGeometry(0.032, 5, 4);
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xd94b2b, roughness: 0.7 });
    const ocotilloSpots = 28;
    const caneInst = new THREE.InstancedMesh(caneGeo, caneMat, ocotilloSpots * 6);
    const tipInst = new THREE.InstancedMesh(tipGeo, tipMat, ocotilloSpots * 6);
    let cIdx = 0;
    for (let i = 0; i < ocotilloSpots; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 5 + rnd() * 75;
      const e = Math.cos(ang) * dist;
      const s = Math.sin(ang) * dist;
      if (Math.hypot(e - 38, s + 26) < 12) continue;
      const baseY = sampleDustupsHeightM(e, s);
      for (let b = 0; b < 6; b++) {
        const yaw = (b / 6) * Math.PI * 2 + rnd() * 0.4;
        const tilt = 0.24 + rnd() * 0.28;
        dummy.position.set(e, baseY, s);
        dummy.rotation.set(0, yaw, tilt, 'YXZ');
        const hScale = 0.49 + rnd() * 0.46;
        dummy.scale.set(1, hScale, 1);
        dummy.updateMatrix();
        caneInst.setMatrixAt(cIdx, dummy.matrix);

        const tipPos = new THREE.Vector3(0, 2.7 * hScale, 0).applyEuler(dummy.rotation).add(dummy.position);
        dummy.position.copy(tipPos);
        dummy.scale.set(1, 2.6, 1);
        dummy.updateMatrix();
        tipInst.setMatrixAt(cIdx, dummy.matrix);
        cIdx++;
      }
    }
    caneInst.count = tipInst.count = cIdx;
    caneInst.instanceMatrix.needsUpdate = true;
    tipInst.instanceMatrix.needsUpdate = true;
    this.group.add(caneInst, tipInst);

    // Camp on the access track east of the terraces.
    const campE = 38;
    const campS = -26;
    const campY = sampleDustupsHeightM(campE, campS);
    const camp = new THREE.Group();
    camp.position.set(campE, campY, campS);
    camp.rotation.y = 0.22;

    const container = new THREE.Mesh(
      new THREE.BoxGeometry(6.1, 2.6, 2.45),
      new THREE.MeshStandardMaterial({ color: 0xb99d79, roughness: 0.74, metalness: 0.25 })
    );
    container.position.set(0, 1.3, 0);
    camp.add(container);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 2.1, 1.75),
      new THREE.MeshStandardMaterial({ color: 0x3b342b, roughness: 0.85 })
    );
    door.position.set(3.03, 1.15, 0);
    camp.add(door);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 0.12, 5.2),
      new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.55, metalness: 0.55 })
    );
    roof.position.set(0.4, 3.25, 0.4);
    roof.rotation.z = -0.05;
    camp.add(roof);

    const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.25, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x565a60, metalness: 0.65, roughness: 0.45 });
    for (const [px, pz] of [[-3.3, -1.9], [4.1, -1.9], [-3.3, 2.7], [4.1, 2.7]]) {
      const p = new THREE.Mesh(poleGeo, poleMat);
      p.position.set(px, 1.62, pz);
      camp.add(p);
    }

    // Tilted off-grid solar panel array offset cleanly beside the shade canopy (clear of door)
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.08, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x182b4a, roughness: 0.24, metalness: 0.6 })
    );
    panel.position.set(6.4, 1.35, -3.2);
    panel.rotation.x = 0.48;
    camp.add(panel);
    const panelLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.35, 8), poleMat);
    panelLeg.position.set(6.4, 0.67, -3.2);
    camp.add(panelLeg);

    // Dual pale rainwater cistern tanks
    const tankGeo = new THREE.CylinderGeometry(1.15, 1.15, 2.15, 18);
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xdfd8c7, roughness: 0.68 });
    for (const tz of [-1.25, 1.25]) {
      const tank = new THREE.Mesh(tankGeo, tankMat);
      tank.position.set(-5.2, 1.07, tz);
      camp.add(tank);
    }
    detailCamp(camp, panel);
    this.group.add(camp);

    // Weathered timber signpost near the arroyo trail
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 1.55, 0.11),
      new THREE.MeshStandardMaterial({ color: 0x6f5238, roughness: 0.92 })
    );
    const postY = sampleDustupsHeightM(-6.5, -5.5);
    post.position.set(-6.5, postY + 0.77, -5.5);
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 80;
    const sCtx = signCanvas.getContext('2d')!;
    sCtx.fillStyle = '#5c4128';
    sCtx.fillRect(0, 0, 256, 80);
    sCtx.strokeStyle = '#c8aa7a';
    sCtx.lineWidth = 4;
    sCtx.strokeRect(4, 4, 248, 72);
    sCtx.fillStyle = '#f3e4c7';
    sCtx.font = 'bold 34px system-ui, sans-serif';
    sCtx.textAlign = 'center';
    sCtx.fillText('DUSTUPS', 128, 42);
    sCtx.font = '600 16px system-ui, sans-serif';
    sCtx.fillStyle = '#dbc39b';
    sCtx.fillText('EAGLE MOUNTAINS · TX', 128, 65);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.36, 0.06),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.85 })
    );
    board.position.set(-6.5, postY + 1.38, -5.42);
    this.group.add(post, board);

  }
  private buildIrhoudLandscape(): void {
    const geo = landmarkGrid();

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cLimestone = new THREE.Color('#c7b89c');
    const cOchreSlope = new THREE.Color('#b49669');
    const cSteppe = new THREE.Color('#979458');
    const cDryGrass = new THREE.Color('#bea868');
    const cWadi = new THREE.Color('#d2c29d');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const e = pos.getX(i);
      const s = pos.getZ(i);
      const y = sampleIrhoudHeightM(e, s);
      pos.setXYZ(i, e, y, s);

      if (y > 32) {
        cTmp.copy(cLimestone).lerp(cOchreSlope, smoothstep(42, 62, y) * 0.42);
      } else if (y > 8) {
        cTmp.copy(cOchreSlope).lerp(cLimestone, 0.25 + 0.2 * Math.sin(e * 0.08 + s * 0.06));
      } else {
        const patch = 0.5 + 0.5 * Math.sin(e * 0.015 - s * 0.019) * Math.cos(e * 0.009 + s * 0.011);
        cTmp.copy(cSteppe).lerp(cDryGrass, patch * 0.72);
        if (e > 240) {
          const wadiE = 380 + Math.sin(s * 0.007) * 55 + Math.cos(s * 0.003) * 25;
          cTmp.lerp(cWadi, (1 - smoothstep(7, 24, Math.abs(e - wadiE))) * 0.7);
        }
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('aTerrainColor', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    // Stratified karstic limestone cliff & arched cave overhang directly west/behind terrace
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0xbcae93, roughness: 0.93, flatShading: true });

    const hearthX = -4.2;
    const hearthZ = -4.0;
    const hearthY = sampleIrhoudHeightM(hearthX, hearthZ);

    this.terrainMat = createTerrainMaterial(
      'irhoud',
      new THREE.Vector3(hearthX + 0.2, hearthY + 0.55, hearthZ)
    );
    const terrain = new THREE.Mesh(geo, this.terrainMat);
    terrain.frustumCulled = false;
    this.group.add(terrain);

    this.group.add(buildRockFace(), this.excavation, this.prehistoric);
    buildExcavation(this.excavation, sampleIrhoudHeightM);
    this.finds = new IrhoudFinds(sampleIrhoudHeightM(-3, 0));
    this.excavation.add(this.finds.group);
    const setScrubDetail = addDryScrub(this.group, sampleIrhoudHeightM);
    this.setPrehistoric(false);

    // Prehistoric hearth ember ring tucked warmly inside cave shelter mouth
    const stoneGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x695e50, roughness: 0.92, flatShading: true });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, stoneMat);
      st.position.set(hearthX + Math.cos(a) * 0.52, hearthY + 0.08, hearthZ + Math.sin(a) * 0.52);
      st.scale.set(1.2, 0.65, 1.0);
      this.prehistoric.add(st);
    }
    const fire = makeRandom(315);
    const ash = new THREE.Mesh(new THREE.SphereGeometry(.47, 20, 8), new THREE.MeshStandardMaterial({ color: 0x39332c }));
    ash.scale.y = .12;
    ash.position.set(hearthX, hearthY + .035, hearthZ);
    this.prehistoric.add(ash);
    const logs = new THREE.InstancedMesh(new THREE.CylinderGeometry(.025, .046, .62, 7),
      weatherStone(new THREE.MeshStandardMaterial({ color: 0x453325 })), 7);
    this.emberMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    const embers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.039), this.emberMat, 96);
    const coal = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let i = 0; i < embers.count; i++) {
      const a = i * 2.4, r = .39 * Math.sqrt(fire());
      coal.position.set(hearthX + r * Math.cos(a), hearthY + .085 + fire() * .04, hearthZ + r * Math.sin(a));
      coal.rotation.set(fire(), a, fire());
      coal.scale.setScalar(.38 + fire() * .82);
      coal.updateMatrix();
      embers.setMatrixAt(i, coal.matrix);
      embers.setColorAt(i, tint.setHex(fire() < .35 ? 0xffbb44 : 0xe43006).multiplyScalar(.6 + fire() * 3));
      if (i < logs.count) {
        coal.position.set(hearthX + .14 * Math.sin(a), hearthY + .145 + .013*i, hearthZ + .14 * Math.cos(a));
        coal.rotation.set(0, a, Math.PI/2 + (fire() - .5) * .35, 'YXZ');
        coal.scale.setScalar(.7 + fire() * .44);
        coal.updateMatrix();
        logs.setMatrixAt(i, coal.matrix);
      }
    }
    this.prehistoric.add(logs, embers);
    this.emberLight = new THREE.PointLight(0xff8a32, 3.2, 18, 1.6);
    this.emberLight.position.set(hearthX + 0.2, hearthY + 0.55, hearthZ);
    this.prehistoric.add(this.emberLight);

    // Limestone boulders confined to the hilltop & upper slope, clear of the lookout brow
    const rnd = makeRandom(31855);
    const boulderGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const boulderMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 75; i++) {
      const e = -10 + rnd() * 36;
      const s = (rnd() - 0.5) * 48;
      if (Math.abs(s) < 8 || Math.hypot(e, s) > 33) continue;
      const y = sampleIrhoudHeightM(e, s) + 0.12;
      dummy.position.set(e, y, s);
      dummy.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
      const sc = 0.5 + rnd() * 1.9;
      dummy.scale.set(sc * (0.9 + rnd() * 0.5), sc * (0.45 + rnd() * 0.35), sc);
      dummy.updateMatrix();
      boulderMatrices.push(dummy.matrix.clone());
    }
    const boulderInst = new THREE.InstancedMesh(boulderGeo, cliffMat, boulderMatrices.length);
    boulderMatrices.forEach((m, i) => boulderInst.setMatrixAt(i, m));
    boulderInst.instanceMatrix.needsUpdate = true;
    this.group.add(boulderInst);

    // A few umbrella trees frame the browsing terrace, the others follow the distant relief.
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.6, 6);
    trunkGeo.translate(0, 1.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x564331, roughness: 0.94 });
    const { geometry: canopyGeo, liteCount } = createCoastalCrown(1, 88);
    this.setDetail = lite => {
      setScrubDetail(lite);
      canopyGeo.setDrawRange(0, lite ? liteCount : Infinity);
    };
    canopyGeo.scale(2.3, .78, 2.3);
    const canopyMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .94 });

    const treeCount = 96;
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
    const cCanopyNear = new THREE.Color('#abb667');
    const cCanopyFar = new THREE.Color('#9e9568');
    const cTree = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const e = i < 6 ? 23 + i * 1.9 : 200 + Math.pow(rnd(), 1.35) * 2400;
      const s = i < 6 ? [-8.1, 9.3, -10.4, 13.7, -16, 4.6][i] : (rnd() - 0.5) * 3200;
      const y = sampleIrhoudHeightM(e, s);
      const sc = 0.72 + rnd() * 0.63;
      dummy.position.set(e, y, s);
      dummy.rotation.set((rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12);
      dummy.scale.set(sc * .67, sc, sc * .67);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(e, y + 3.6 * sc, s);
      dummy.scale.set(sc * (1.2 + rnd() * 0.45), sc * 0.92, sc * (1.1 + rnd() * 0.4));
      dummy.updateMatrix();
      canopyInst.setMatrixAt(i, dummy.matrix);

      cTree.copy(cCanopyNear).lerp(cCanopyFar, smoothstep(500, 2400, e) * 0.45);
      canopyInst.setColorAt(i, cTree);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    this.prehistoric.add(trunkInst, canopyInst);
    loadLandmarkRelief('irhoud', geo, this.terrainMat, sampleIrhoudHeightM, sample => {
      this.groundHeight = sample;
      const matrix = new THREE.Matrix4();
      for (const trees of [trunkInst, canopyInst]) {
        for (let i = 0; i < trees.count; i++) {
          trees.getMatrixAt(i, matrix);
          const e = matrix.elements[12], s = matrix.elements[14];
          matrix.elements[13] += sample(e, s) - sampleIrhoudHeightM(e, s);
          trees.setMatrixAt(i, matrix);
        }
        trees.instanceMatrix.needsUpdate = true;
        trees.computeBoundingSphere();
      }
    });

    this.animateSavanna = createSavanna(this.prehistoric, sampleIrhoudHeightM);
  }

  public setShadows(active: boolean): void {
    this.sunLight.castShadow = active;
  }

  public setPrehistoric(active: boolean): void {
    this.ensureInitialized();
    this.finds?.release();
    this.prehistoric.visible = active;
    this.excavation.visible = !active;
    this.terrainMat.uniforms.uPrehistoric.value = active;
  }

  public get isPrehistoric(): boolean {
    return this.initialized && this.prehistoric.visible;
  }

  public getStarDimFactor(): number {
    return smoothstep(-10, 8, this.lastSunAltDeg);
  }

  public update(
    elapsedSec: number,
    simDate: Date,
    earthBodyQuat: THREE.Quaternion,
    opacityMix: number,
    lite = false
  ): EarthLandmarkSkyTelemetry | null {
    if (opacityMix <= 0.001) {
      this.group.visible = false;
      return null;
    }
    this.ensureInitialized();
    this.group.visible = true;
    this.setDetail(lite);

    const enu = computeLocalEnuFrame(this.location.latDeg, this.location.lonDeg, earthBodyQuat);
    this.group.quaternion.copy(enu.basisQuat);

    const bodies = computeGeocentricSkyBodies(
      simDate,
      enu,
      this.location.latDeg,
      this.location.lonDeg,
      this.location.elevationM
    );
    const sun = bodies.find((b) => b.id === 'sun');
    const moon = bodies.find((b) => b.id === 'moon');
    const sunAltDeg = sun?.altDeg ?? 28;
    const moonAltDeg = moon?.altDeg ?? -15;
    this.lastSunAltDeg = sunAltDeg;

    const sunLocalDir = sun ? sun.localDir : new THREE.Vector3(0.4, 0.6, 0.6).normalize();
    this.skyMat.uniforms.uSunDirLocal.value.copy(sunLocalDir);
    this.skyMat.uniforms.uTime.value = elapsedSec;
    this.skyMat.uniforms.uOpacity.value = Math.max(0, Math.min(1, opacityMix));

    const dayT = smoothstep(-6, 18, sunAltDeg);
    const sunsetT = Math.exp(-Math.pow((sunAltDeg - 3) / 10, 2));
    this.sunLight.position.copy(sunLocalDir).multiplyScalar(240).add(this.sunLight.target.position);
    this.sunLight.intensity = 0.08 + dayT * 2.35;
    this.sunLight.color.setRGB(
      1.0,
      0.92 - sunsetT * 0.28,
      0.82 - sunsetT * 0.44
    );
    this.hemiLight.intensity = 0.14 + dayT * 0.85;
    this.ambientLight.intensity = 0.08 + dayT * 0.24;

    if (this.emberLight && this.emberMat) {
      const flick = 0.86 + 0.14 * Math.sin(elapsedSec * 7.2) + 0.08 * Math.cos(elapsedSec * 12.7);
      this.emberLight.intensity = (1.6 + (1 - dayT) * 3.8) * flick;
      this.emberMat.opacity = 0.72 + (1 - dayT) * 0.25 * flick;
    }

    this.terrainMat.uniforms.uSunDirLocal.value.copy(sunLocalDir);
    this.terrainMat.uniforms.uDayT.value = dayT;
    this.terrainMat.uniforms.uSunsetT.value = sunsetT;
    this.terrainMat.uniforms.uEmberIntensity.value = this.prehistoric.visible && this.emberLight ? this.emberLight.intensity : 0;

    if (this.prehistoric.visible) this.animateSavanna?.(elapsedSec, this.groundHeight, lite);

    return { enu, bodies, sunAltDeg, moonAltDeg };
  }
}
