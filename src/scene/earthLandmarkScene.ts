import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  atan,
  attribute,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalLocal,
  normalize,
  positionLocal,
  positionView,
  pow,
  reflect,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { attachUniforms, createSwappableTextureNode, makePlaceholderTexture } from '../shaders/tslHelpers.ts';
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
import { disposeObject3DTree } from '../core/sceneDisposal.ts';
import { IrhoudFinds } from './irhoudFinds.ts';
import { createSavanna } from './irhoudSavanna.ts';
import { createCoastalCrown } from './coastalVegetation.ts';
import { addDryScrub, buildExcavation, buildRockFace, detailCamp, weatherStone } from './landmarkDetails.ts';
import { loadNormalizedGlb, loadRawGlbTemplate } from './modelLoader.ts';

export type EarthLandmarkSiteId = 'dustups' | 'irhoud';

export interface EarthLandmarkSkyTelemetry {
  enu: LocalEnuFrame;
  bodies: GeocentricSkyBodyState[];
  sunAltDeg: number;
  moonAltDeg: number;
}

function jsSmoothstep(edge0: number, edge1: number, x: number): number {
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
  const arroyoDepth = 1.85 * (1 - jsSmoothstep(1.8, 7.6, dx));
  y -= arroyoDepth;

  // Three contour earthwork swales (trough uphill, compacted berm downhill)
  const swaleArcs = [-16, -36, -58];
  const offArroyo = jsSmoothstep(6.2, 11.5, dx);
  for (const s0 of swaleArcs) {
    const curveS = s0 + Math.sin(eastM * 0.038) * 3.4 + eastM * 0.06;
    const ds = southM - curveS;
    const insideSpan = 1 - jsSmoothstep(28, 48, Math.abs(eastM - (eastM < arroyoX ? -24 : 26)));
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
  const slopeDown = 1 - jsSmoothstep(0, 88, distEast);

  // Taper slowly along north/south ridge ends so the hill reads naturally as an outcrop massif
  const ridgeAlong = 1 - jsSmoothstep(95, 290, Math.abs(southM));
  const terraceH = 40.8 * slopeDown * (0.28 + 0.72 * ridgeAlong);

  // Limestone wall/crest rising west behind the cave brow (eastM < -6)
  const backRise = 22.0 * jsSmoothstep(6.0, 52.0, -eastM) * (0.35 + 0.65 * ridgeAlong);
  // Gently carve a flat walkable lookout apron right around (0, 0)
  const flatApron = (1 - jsSmoothstep(4.5, 13.0, Math.hypot(eastM - 2.0, southM * 0.45)));
  const terraceBase = 42.0;

  let y = plainRoll + terraceH + backRise;
  y = y * (1 - flatApron * 0.86) + terraceBase * (flatApron * 0.86);

  // Gentle rocky dry wadi channel winding across the midground savanna (eastM ~ 325..435 m)
  if (eastM > 240) {
    const wadiE = 380 + Math.sin(southM * 0.007) * 55 + Math.cos(southM * 0.003) * 25;
    const dw = Math.abs(eastM - wadiE);
    y -= 2.1 * (1 - jsSmoothstep(8, 28, dw));
  }

  return y;
}

export function clampIrhoudWalk(
  eastM: number,
  southM: number
): { eastM: number; southM: number; yM: number } {
  const e = Math.max(-1.5, Math.min(26.5, eastM));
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

function createSkyMaterial(site: EarthLandmarkSiteId) {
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

  const uSunDirLocal = uniform(new THREE.Vector3(0.4, 0.6, 0.6).normalize());
  const uOpacity = uniform(1.0);
  const uHazeColor = uniform(hazeCol);
  const uCirrus = texture(cirrus);
  const uTime = uniform(0);

  const mat = new MeshBasicNodeMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
  });

  const outNode = Fn(() => {
    const d = normalize(positionLocal);
    const sunDir = normalize(uSunDirLocal);
    const elev = clamp(d.y, -0.25, 1.0);
    const sunAlt = sunDir.y;

    const dayT = smoothstep(-0.12, 0.22, sunAlt);
    const st = abs(sunAlt.sub(0.03)).div(0.14);
    const sunsetT = exp(st.mul(st).negate());

    const zenith = mix(vec3(0.012, 0.018, 0.042), vec3(0.095, 0.30, 0.59), dayT);
    const horizon = mix(vec3(0.025, 0.032, 0.062), uHazeColor, dayT);
    const grad = pow(clamp(float(1.0).sub(max(float(0.0), elev)), 0.0, 1.0), 4.1);
    let col: any = mix(zenith, horizon, grad);

    const muSun = max(float(0.0), dot(d, sunDir));
    const antiHorizon = pow(clamp(float(1.0).sub(abs(elev)), 0.0, 1.0), 3.4);
    const sunsetGlow = vec3(1.0, 0.44, 0.18).mul(float(0.25).add(pow(muSun, 3.0).mul(0.75))).mul(antiHorizon).mul(sunsetT);
    col = col.add(sunsetGlow.mul(0.92));

    const layer = d.xz.div(max(float(0.04), d.y.add(0.035))).mul(vec2(0.085, 0.19)).add(uTime.mul(vec2(0.00046, 0.00012)));
    const wisps = uCirrus.sample(layer).r.mul(0.75).add(uCirrus.sample(layer.mul(3.4)).r.mul(0.25));
    const cloud = smoothstep(0.525, 0.78, wisps).mul(smoothstep(0.02, 0.24, d.y));
    col = mix(col, vec3(0.94, 0.93, 0.92).add(sunsetGlow), cloud.mul(0.62).mul(dayT));

    const disc = smoothstep(0.999979, 0.999995, muSun).mul(smoothstep(-0.04, 0.02, sunAlt));
    const aureole = pow(muSun, 26.0).mul(0.28).mul(dayT);
    col = col.add(vec3(1.0, 0.94, 0.80).mul(disc.mul(2.4).add(aureole)));

    const below = select(d.y.lessThan(-0.02), mix(col, horizon.mul(0.45), smoothstep(0.02, 0.18, d.y.negate())), col);
    const skyAlpha = clamp(mix(float(0.12), float(0.995), dayT).mul(uOpacity), 0.0, 1.0);
    return vec4(below, skyAlpha);
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;

  return attachUniforms(mat, { uSunDirLocal, uOpacity, uHazeColor, uCirrus, uTime });
}

function createTerrainMaterial(
  site: EarthLandmarkSiteId,
  hearthPos = new THREE.Vector3()
) {
  const uGroundTex = createSwappableTextureNode(createGroundTexture(site));
  const uGravel = createSwappableTextureNode(makePlaceholderTexture(128, 128, 128, 255));
  const uGravelReady = uniform(0);
  const uRegion = createSwappableTextureNode(makePlaceholderTexture(128, 128, 128, 255));
  const uRanch = createSwappableTextureNode(makePlaceholderTexture(128, 128, 128, 255));
  const uRegionReady = uniform(0);
  const uRanchReady = uniform(0);
  const uTexas = uniform(site === 'dustups');
  const uPrehistoric = uniform(false);
  const uSunDirLocal = uniform(new THREE.Vector3(0.4, 0.6, 0.6).normalize());
  const uDayT = uniform(1.0);
  const uSunsetT = uniform(0.0);
  const uHearthPos = uniform(hearthPos.clone());
  const uEmberIntensity = uniform(0);

  const mat = new MeshBasicNodeMaterial({
    toneMapped: false,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const aTerrainColor: any = attribute('aTerrainColor', 'vec3');

  const acesFilm = (x: any) =>
    clamp(x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)), 0.0, 1.0);

  const scrub = (ground: any) => {
    const cell = vec2(ground).mul(0.23);
    const id = floor(cell);
    const ox = fract(sin(dot(id, vec2(17.7, 121.5))).mul(14326.3));
    const oy = fract(sin(dot(id, vec2(83.2, 18.4))).mul(14326.3));
    const delta = fract(cell).sub(vec2(0.22).add(vec2(ox, oy).mul(0.56)));
    const speck = float(1.0).sub(smoothstep(0.025, 0.24, length(delta)));
    return speck.mul(smoothstep(0.36, 0.75, oy));
  };

  mat.colorNode = Fn(() => {
    const n = normalize(normalLocal);
    const sunDir = normalize(uSunDirLocal);
    const ground = positionLocal.xz;
    const radius = length(ground);
    const camDist = length(positionView.xyz);

    const fine = uGroundTex.sample(ground.mul(0.325)).rgb;
    const rotG = vec2(
      ground.x.mul(0.069).sub(ground.y.mul(0.031)),
      ground.x.mul(0.031).add(ground.y.mul(0.069))
    );
    const grain = uGroundTex.sample(rotG).rgb;
    const pebbles = uGravel.sample(ground.mul(0.29)).r;
    const grit = mix(fine.r.mul(1.9), clamp(pebbles.mul(2.55), 0.16, 2.0), uGravelReady)
      .mul(clamp(grain.r.mul(1.94), 0.66, 1.28));
    const mottling = uGroundTex.sample(ground.mul(0.008)).r;

    const macroA = float(0.5).add(
      sin(positionLocal.x.mul(0.0042).add(sin(positionLocal.z.mul(0.0029)).mul(1.4))).mul(cos(positionLocal.z.mul(0.0038))).mul(0.5)
    );
    const macroB = float(0.5).add(cos(positionLocal.x.mul(0.0011).sub(positionLocal.z.mul(0.0013)).add(0.7)).mul(0.5));
    const plainMask = float(1.0).sub(smoothstep(6.0, 24.0, positionLocal.y));
    const sweepCol = mix(vec3(0.32, 0.30, 0.12), vec3(0.51, 0.39, 0.14), macroA.mul(0.65).add(macroB.mul(0.35)));
    let baseAlbedo: any = mix(
      vec3(aTerrainColor),
      sweepCol,
      select(uPrehistoric, max(plainMask, smoothstep(16.0, 48.0, ground.x)).mul(0.69), float(0.0))
    );

    const northUp = vec2(ground.x, ground.y.negate());
    const regRaw = uRegion.sample(vec2(0.5).add(northUp.div(16384.0))).rgb;
    const ranchTex = uRanch.sample(vec2(0.5).add(northUp.div(2560.0))).rgb;
    const ranchMask = uRanchReady.mul(float(1.0).sub(smoothstep(1080.0, 1280.0, max(abs(ground.x), abs(ground.y)))));
    const regBlended = mix(regRaw, ranchTex, ranchMask);
    const region = select(uPrehistoric, sweepCol.mul(float(0.58).add(mottling.mul(0.62))), regBlended);
    const cover = select(
      uTexas,
      smoothstep(52.0, 122.0, radius),
      select(uPrehistoric, smoothstep(65.0, 420.0, radius), smoothstep(48.0, 270.0, radius))
    );
    baseAlbedo = mix(baseAlbedo, region, cover.mul(uRegionReady));
    baseAlbedo = baseAlbedo.mul(mix(float(1.0), grit.mul(float(0.64).add(mottling.mul(0.6))), float(1.0).sub(smoothstep(24.0, 110.0, camDist))));

    const drift = uGroundTex.sample(ground.mul(0.00074)).rg;
    const patches = uGroundTex.sample(ground.mul(0.0017).add(drift.mul(0.098))).r;
    const gravel = uGravel.sample(ground.mul(0.0087).add(drift.mul(0.04))).r;
    const variation = patches.sub(0.54).mul(0.92).add(gravel.sub(0.38).mul(0.86).mul(uGravelReady));
    const scrubMask = scrub(ground);
    const farDetail = smoothstep(26.0, 92.0, radius);
    baseAlbedo = baseAlbedo
      .mul(float(1.0).add(farDetail.mul(clamp(variation, -0.38, 0.35))))
      .mul(float(1.0).sub(farDetail.mul(scrubMask.mul(0.84).min(0.83))))
      .mul(float(1.0).sub(smoothstep(0.04, 0.38, float(1.0).sub(n.y)).mul(0.24)));

    const caveShade = float(1.0).sub(smoothstep(-5.0, 1.0, ground.x)).mul(float(1.0).sub(smoothstep(8.0, 17.0, abs(ground.y.add(3.0)))));
    baseAlbedo = baseAlbedo.mul(select(uTexas, float(1.0), float(1.0).sub(caveShade.mul(0.68))));

    // Pleistocene meandering savanna stream & watering hole (Jebel Irhoud prehistoric)
    const streamE = float(1650.0).add(sin(ground.y.mul(0.0018)).mul(260.0)).add(cos(ground.y.mul(0.00085)).mul(140.0));
    const streamW = float(13.0).add(sin(ground.y.mul(0.0045)).mul(4.5)).mul(float(1.0).sub(smoothstep(1400.0, 2600.0, abs(ground.y))));
    const dStream = abs(ground.x.sub(streamE));
    const poolDelta = ground.sub(vec2(1595.0, 240.0)).div(vec2(78.0, 48.0));
    const poolShape = length(poolDelta).add(sin(atan(poolDelta.y, poolDelta.x).mul(3.0).add(0.8)).mul(0.14));
    const valleyGate = select(uTexas.not().and(uPrehistoric), smoothstep(600.0, 820.0, ground.x), float(0.0));
    const waterMask = valleyGate.mul(
      max(float(1.0).sub(smoothstep(streamW.mul(0.65), streamW.mul(1.15), dStream)), float(1.0).sub(smoothstep(0.76, 1.04, poolShape)))
    );
    const bankMask = valleyGate.mul(
      max(float(1.0).sub(smoothstep(streamW.mul(0.9), streamW.mul(4.8).add(42.0), dStream)), float(1.0).sub(smoothstep(0.95, 1.85, poolShape)))
    );
    baseAlbedo = mix(baseAlbedo, vec3(0.22, 0.30, 0.11), bankMask.mul(0.62));

    const sunCol = vec3(float(1.0), float(0.92).sub(uSunsetT.mul(0.28)), float(0.82).sub(uSunsetT.mul(0.44)));
    const sunInt = float(0.08).add(uDayT.mul(2.35));
    const ndl = max(float(0.0), dot(n, sunDir)).mul(smoothstep(-0.04, 0.06, sunDir.y));
    let lit: any = baseAlbedo.mul(sunCol).mul(sunInt).mul(ndl).mul(0.3183);

    const hemiUp = clamp(n.y.mul(0.5).add(0.5), 0.0, 1.0);
    const skyFill = mix(vec3(0.06, 0.09, 0.18), vec3(0.76, 0.84, 0.98), uDayT);
    const groundFill = mix(vec3(0.03, 0.03, 0.05), vec3(0.32, 0.22, 0.12), uDayT);
    lit = lit.add(baseAlbedo.mul(mix(groundFill, skyFill, hemiUp)).mul(float(0.14).add(uDayT.mul(0.85))).mul(0.3183));
    lit = lit.add(baseAlbedo.mul(mix(vec3(0.05, 0.06, 0.10), vec3(0.92, 0.82, 0.66), uDayT)).mul(float(0.08).add(uDayT.mul(0.24))).mul(0.3183));

    const dH = length(positionLocal.sub(uHearthPos));
    const emberMask = float(1.0).sub(smoothstep(2.0, 20.0, dH));
    lit = lit.add(baseAlbedo.mul(vec3(1.0, 0.48, 0.14)).mul(uEmberIntensity).div(float(1.0).add(dH.mul(dH).mul(0.14))).mul(emberMask).mul(0.35));

    const viewDir = normalize(vec3(23.0, 43.0, 0.0).sub(positionLocal));
    const fresnel = mix(float(0.28), float(0.92), pow(float(1.0).sub(clamp(viewDir.y, 0.0, 1.0)), 3.0));
    const waterBase = vec3(0.05, 0.11, 0.13).mul(float(0.14).add(uDayT.mul(0.86)));
    const reflSky = mix(vec3(0.03, 0.05, 0.10), vec3(0.52, 0.68, 0.84), uDayT).add(vec3(0.85, 0.45, 0.18).mul(uSunsetT).mul(0.65));
    const ripple = float(0.88).add(mottling.mul(0.5).add(fine.r.mul(0.5)).mul(0.24));
    const glint = pow(max(float(0.0), dot(reflect(sunDir.negate(), vec3(0.0, 1.0, 0.0)), viewDir)), 48.0).mul(uDayT).mul(0.85);
    const waterCol = mix(waterBase, reflSky.mul(ripple), fresnel).add(vec3(1.0, 0.95, 0.84).mul(glint));
    lit = mix(lit, waterCol, waterMask);

    const terrainSrgb = pow(acesFilm(lit.mul(1.05)), vec3(1.0 / 2.2));
    const skyDayT = smoothstep(-0.12, 0.22, sunDir.y);
    const sst = abs(sunDir.y.sub(0.03)).div(0.14);
    const skySunsetT = exp(sst.mul(sst).negate());
    const dayHoriz = select(uTexas, vec3(0.83, 0.80, 0.74), vec3(0.85, 0.81, 0.73));
    const horizDir = normalize(vec3(positionLocal.x, 0.0, positionLocal.z).add(vec3(1e-5, 0.0, 0.0)));
    const muSun = max(float(0.0), dot(horizDir, sunDir));
    const horizonCol = mix(vec3(0.025, 0.032, 0.062), dayHoriz, skyDayT)
      .add(vec3(1.0, 0.44, 0.18).mul(float(0.25).add(pow(muSun, 3.0).mul(0.75))).mul(skySunsetT).mul(0.92));
    const compositedHorizon = mix(vec3(0.015, 0.020, 0.035), horizonCol, mix(float(0.12), float(0.995), skyDayT));
    const hazeT = float(1.0).sub(exp(max(float(0.0), camDist.sub(80.0)).div(5700.0).negate()));
    const aerial = mix(compositedHorizon, vec3(0.45, 0.56, 0.72), skyDayT.mul(0.72));
    const farFade = smoothstep(7250.0, 8160.0, radius).mul(float(1.0).sub(smoothstep(100.0, 390.0, positionLocal.y)));
    return mix(mix(terrainSrgb, aerial, hazeT), compositedHorizon, farFade);
  })();

  return attachUniforms(mat, {
    uGroundTex,
    uGravel,
    uGravelReady,
    uRegion,
    uRanch,
    uRegionReady,
    uRanchReady,
    uTexas,
    uPrehistoric,
    uSunDirLocal,
    uDayT,
    uSunsetT,
    uHearthPos,
    uEmberIntensity,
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
  private generationId = 0;
  private skyMat!: THREE.Material & { uniforms: Record<string, { value: any }> };
  private terrainMat!: THREE.Material & { uniforms: Record<string, { value: any }> };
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
      const inWash = 1 - jsSmoothstep(2.0, 7.2, arroyoDx);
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
    const dustupsRockGrounders: Array<() => void> = [];
    const dustupsFloraGrounders: Array<() => void> = [];
    const dustupsRockCaps: Array<{ mesh: THREE.InstancedMesh; full: number; lite: number }> = [];
    const dustupsFloraCaps: Array<{ mesh: THREE.InstancedMesh; full: number; lite: number }> = [];

    const gen = this.generationId;
    const campE = 38;
    const campS = -26;
    const campRoot = new THREE.Group();
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 1.55, 0.11),
      new THREE.MeshStandardMaterial({ color: 0x6f5238, roughness: 0.92 })
    );
    const boardCanvas = document.createElement('canvas');
    boardCanvas.width = 256;
    boardCanvas.height = 80;
    const sCtx = boardCanvas.getContext('2d')!;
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
    const signTex = new THREE.CanvasTexture(boardCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.36, 0.06),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.85 })
    );
    const regroundCampAndSign = () => {
      campRoot.position.y = this.groundHeight(campE, campS);
      const pY = this.groundHeight(-6.5, -5.5);
      post.position.set(-6.5, pY + 0.77, -5.5);
      board.position.set(-6.5, pY + 1.38, -5.42);
    };

    loadLandmarkRelief('dustups', geo, this.terrainMat, sampleDustupsHeightM, sample => {
      if (gen !== this.generationId) return;
      this.groundHeight = sample;
      regroundCampAndSign();
      for (const fn of dustupsRockGrounders) fn();
      for (const fn of dustupsFloraGrounders) fn();
    });

    // Keep fine hardpan pebbles & micro-blades only; replace all blocky bushes/cacti/ocotillos/rocks with Blender GLBs
    const rnd = makeRandom(30818);
    const plantings: THREE.Vector3[] = [];
    for (const s0 of [-16, -36, -58]) {
      for (let e = -42; e <= 44; e += 4.2) {
        const arroyoDx = Math.abs(e - dustupsArroyoCenterEastM(s0));
        if (arroyoDx < 8.5) continue;
        const s = s0 + Math.sin(e * 0.038) * 3.4 + e * 0.06 + (rnd() - 0.5) * 0.9;
        plantings.push(new THREE.Vector3(e, sampleDustupsHeightM(e, s), s));
      }
    }
    const setScrubDetail = addDryScrub(this.group, sampleDustupsHeightM, undefined, true);

    let dustLite = false;
    this.setDetail = (lite: boolean) => {
      dustLite = lite;
      setScrubDetail(lite);
      for (const c of dustupsRockCaps) c.mesh.count = lite ? c.lite : c.full;
      for (const c of dustupsFloraCaps) c.mesh.count = lite ? c.lite : c.full;
    };

    // --- 1. Eagle Mountains / Cretaceous limestone & volcanic rhyolite rocks (3 draw calls!) ---
    interface DustRockSpot {
      e: number;
      s: number;
      yOff: number;
      rx: number;
      ry: number;
      rz: number;
      sx: number;
      sy: number;
      sz: number;
      tint: THREE.Color;
    }
    const slabSpots: DustRockSpot[] = [];
    const damSouthPositions = [-8, -20, -32, -45, -59, -74];
    for (const sPos of damSouthPositions) {
      const cx = dustupsArroyoCenterEastM(sPos);
      // 3–4 stacked dry-stone check dam courses following the wash curve
      for (let row = 0; row < 4; row++) {
        for (let k = -8; k <= 8; k++) {
          const rx = cx + k * 0.46 + (rnd() - 0.5) * 0.14;
          const rz = sPos + (rnd() - 0.5) * 0.22 - k * k * 0.005;
          const sc = 0.72 + rnd() * 0.34;
          slabSpots.push({
            e: rx,
            s: rz,
            yOff: 0.03 + row * 0.145,
            rx: (rnd() - 0.5) * 0.18,
            ry: rnd() * Math.PI * 2,
            rz: (rnd() - 0.5) * 0.18,
            sx: sc * (0.9 + rnd() * 0.35),
            sy: sc * (0.78 + rnd() * 0.32),
            sz: sc * (0.85 + rnd() * 0.35),
            tint: new THREE.Color('#dfd0b8').multiplyScalar(0.84 + rnd() * 0.28),
          });
        }
      }
    }
    const damSlabCount = slabSpots.length;
    for (let i = 0; i < 160; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 4.5 + Math.pow(rnd(), 0.76) * 205;
      const e = Math.cos(ang) * dist;
      const s = Math.sin(ang) * dist;
      if (Math.hypot(e - campE, s - campS) < 13.0) continue;
      const sc = 0.45 + rnd() * 0.95;
      slabSpots.push({
        e,
        s,
        yOff: -0.02,
        rx: (rnd() - 0.5) * 0.22,
        ry: rnd() * Math.PI * 2,
        rz: (rnd() - 0.5) * 0.22,
        sx: sc * (0.85 + rnd() * 0.45),
        sy: sc * (0.7 + rnd() * 0.35),
        sz: sc * (0.85 + rnd() * 0.45),
        tint: new THREE.Color('#d8c4a6').multiplyScalar(0.82 + rnd() * 0.28),
      });
    }

    const rhyoliteSpots: DustRockSpot[] = [];
    const rhyPalette = [new THREE.Color('#d4b49a'), new THREE.Color('#c28c6b'), new THREE.Color('#b69e87')];
    for (let i = 0; i < 290; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 5.5 + Math.pow(rnd(), 0.72) * 234;
      const e = Math.cos(ang) * dist;
      const s = Math.sin(ang) * dist;
      if (Math.hypot(e - campE, s - campS) < 13.0 || Math.hypot(e, s) < 3.0) continue;
      const sc = 0.38 + rnd() ** 2.0 * 2.1;
      rhyoliteSpots.push({
        e,
        s,
        yOff: -0.07 * sc,
        rx: (rnd() - 0.5) * 0.34,
        ry: rnd() * Math.PI * 2,
        rz: (rnd() - 0.5) * 0.34,
        sx: sc * (0.85 + rnd() * 0.45),
        sy: sc * (0.68 + rnd() * 0.42),
        sz: sc * (0.82 + rnd() * 0.45),
        tint: rhyPalette[Math.floor(rnd() * rhyPalette.length)].clone().multiplyScalar(0.82 + rnd() * 0.28),
      });
    }
    // Clustered Eagle Mountains volcanic outcrop groups & hero boulders on northern foothills (southM < -40)
    for (let c = 0; c < 18; c++) {
      const ce = (rnd() - 0.5) * 320;
      const cs = -42 - rnd() * 175;
      if (Math.hypot(ce - campE, cs - campS) < 16.0) continue;
      for (let k = 0; k < 5; k++) {
        const e = ce + (rnd() - 0.5) * 14.0;
        const s = cs + (rnd() - 0.5) * 11.0;
        if (Math.hypot(e - campE, s - campS) < 13.0) continue;
        const sc = 1.4 + rnd() * 2.2;
        rhyoliteSpots.push({
          e,
          s,
          yOff: -0.10 * sc,
          rx: (rnd() - 0.5) * 0.28,
          ry: rnd() * Math.PI * 2,
          rz: (rnd() - 0.5) * 0.28,
          sx: sc * (0.9 + rnd() * 0.5),
          sy: sc * (0.72 + rnd() * 0.48),
          sz: sc * (0.88 + rnd() * 0.48),
          tint: rhyPalette[Math.floor(rnd() * rhyPalette.length)].clone().multiplyScalar(0.78 + rnd() * 0.30),
        });
      }
    }

    const calicheSpots: DustRockSpot[] = [];
    for (let i = 0; i < 170; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 7.5 + Math.pow(rnd(), 0.74) * 212;
      const e = Math.cos(ang) * dist;
      const s = Math.sin(ang) * dist;
      if (Math.hypot(e - campE, s - campS) < 13.0 || Math.hypot(e, s) < 3.5) continue;
      const sc = 0.72 + rnd() * 1.45;
      calicheSpots.push({
        e,
        s,
        yOff: -0.05 * sc,
        rx: (rnd() - 0.5) * 0.14,
        ry: rnd() * Math.PI * 2,
        rz: (rnd() - 0.5) * 0.14,
        sx: sc * (0.85 + rnd() * 0.42),
        sy: sc * (0.72 + rnd() * 0.35),
        sz: sc * (0.85 + rnd() * 0.42),
        tint: new THREE.Color('#e2d4be').multiplyScalar(0.85 + rnd() * 0.22),
      });
    }

    loadNormalizedGlb('/models/dustups_rocks.glb', {
      targetMaxDim: 1.5,
      groundBase: false,
      castShadow: false,
      receiveShadow: true,
      envMapIntensity: 0.72,
    })
      .then((group) => {
        if (gen !== this.generationId) return;
        const inner = group.children[0] ?? group;
        inner.position.set(0, 0, 0);
        inner.scale.set(1, 1, 1);
        inner.updateMatrixWorld(true);
        const defs: Array<{ name: string; spots: DustRockSpot[]; lite: number }> = [
          { name: 'Rock_Slab', spots: slabSpots, lite: damSlabCount + 26 },
          { name: 'Rock_Rhyolite', spots: rhyoliteSpots, lite: 80 },
          { name: 'Rock_Caliche', spots: calicheSpots, lite: 40 },
        ];
        const mObj = new THREE.Object3D();
        for (const def of defs) {
          let src: THREE.Mesh | null = null;
          inner.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!src && m.isMesh && (m.name || '').startsWith(def.name)) src = m;
          });
          if (!src || !def.spots.length) continue;
          const mesh = src as THREE.Mesh;
          const g = mesh.geometry.clone();
          g.applyMatrix4(mesh.matrixWorld);
          const inst = new THREE.InstancedMesh(g, mesh.material, def.spots.length);
          inst.name = `${def.name}_Inst`;
          inst.castShadow = false;
          inst.receiveShadow = true;
          inst.frustumCulled = false;
          def.spots.forEach((sp, i) => inst.setColorAt(i, sp.tint));
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          const groundFn = () => {
            def.spots.forEach((sp, i) => {
              mObj.position.set(sp.e, this.groundHeight(sp.e, sp.s) + sp.yOff, sp.s);
              mObj.rotation.set(sp.rx, sp.ry, sp.rz, 'YXZ');
              mObj.scale.set(sp.sx, sp.sy, sp.sz);
              mObj.updateMatrix();
              inst.setMatrixAt(i, mObj.matrix);
            });
            inst.instanceMatrix.needsUpdate = true;
            inst.computeBoundingSphere();
          };
          groundFn();
          dustupsRockGrounders.push(groundFn);
          dustupsRockCaps.push({ mesh: inst, full: def.spots.length, lite: Math.min(def.spots.length, def.lite) });
          this.group.add(inst);
        }
        this.setDetail(dustLite);
      })
      .catch(() => {});

    // --- 2. Chihuahuan Desert native flora (6 species from dustups_flora.glb, GPU-instanced!) ---
    interface DustFloraSpot { e: number; s: number; yaw: number; tiltX: number; tiltZ: number; scale: number; tint: THREE.Color }
    const fRng = makeRandom(44201);
    const clearSpot = (e: number, s: number) =>
      Math.hypot(e - campE, s - campS) >= 13.0 &&
      Math.hypot(e + 6.5, s + 5.4) >= 2.2 &&
      Math.hypot(e, s) >= 3.5;

    const scatterFlora = (count: number, minD: number, maxD: number, scMin: number, scMax: number, tintHex: string): DustFloraSpot[] => {
      const out: DustFloraSpot[] = [];
      const baseCol = new THREE.Color(tintHex);
      for (let i = 0; i < count; i++) {
        for (let a = 0; a < 20; a++) {
          const ang = fRng() * Math.PI * 2;
          const dist = minD + Math.pow(fRng(), 0.78) * (maxD - minD);
          const e = Math.cos(ang) * dist;
          const s = Math.sin(ang) * dist;
          if (!clearSpot(e, s)) continue;
          out.push({
            e,
            s,
            yaw: fRng() * Math.PI * 2,
            tiltX: (fRng() - 0.5) * 0.12,
            tiltZ: (fRng() - 0.5) * 0.12,
            scale: scMin + fRng() * (scMax - scMin),
            tint: baseCol.clone().multiplyScalar(0.88 + fRng() * 0.18),
          });
          break;
        }
      }
      return out;
    };

    // Agave lechuguilla loves clustering beside rocky outcrops & limestone edges
    const agaveSpots: DustFloraSpot[] = scatterFlora(140, 4.5, 175, 0.72, 1.32, '#eef5ef');
    for (let i = 0; i < Math.min(80, rhyoliteSpots.length); i++) {
      const rk = rhyoliteSpots[(i * 4) % rhyoliteSpots.length];
      const ang = fRng() * Math.PI * 2;
      const e = rk.e + Math.cos(ang) * (0.9 + fRng() * 0.9);
      const s = rk.s + Math.sin(ang) * (0.9 + fRng() * 0.9);
      if (!clearSpot(e, s)) continue;
      agaveSpots.push({
        e,
        s,
        yaw: fRng() * Math.PI * 2,
        tiltX: (fRng() - 0.5) * 0.15,
        tiltZ: (fRng() - 0.5) * 0.15,
        scale: 0.68 + fRng() * 0.56,
        tint: new THREE.Color('#ebf2ec').multiplyScalar(0.90 + fRng() * 0.14),
      });
    }

    // Honey mesquite saplings along Shaun Overton's 3 contour swale berms + arroyo wash banks
    const mesquiteSpots: DustFloraSpot[] = plantings
      .filter((p) => clearSpot(p.x, p.z))
      .slice(0, 75)
      .map((p) => ({
        e: p.x,
        s: p.z,
        yaw: fRng() * Math.PI * 2,
        tiltX: (fRng() - 0.5) * 0.10,
        tiltZ: (fRng() - 0.5) * 0.10,
        scale: 0.72 + fRng() * 0.62,
        tint: new THREE.Color('#f4f4df').multiplyScalar(0.88 + fRng() * 0.16),
      }));
    for (let i = 0; i < 65; i++) {
      const s = -210 + fRng() * 340;
      const bankSide = fRng() < 0.5 ? -1 : 1;
      const e = dustupsArroyoCenterEastM(s) + bankSide * (6.2 + fRng() * 9.5);
      if (!clearSpot(e, s)) continue;
      mesquiteSpots.push({
        e,
        s,
        yaw: fRng() * Math.PI * 2,
        tiltX: (fRng() - 0.5) * 0.12,
        tiltZ: (fRng() - 0.5) * 0.12,
        scale: 0.80 + fRng() * 0.75,
        tint: new THREE.Color('#eef0d4').multiplyScalar(0.84 + fRng() * 0.20),
      });
    }

    const floraDefs: Array<{ prefix: string; spots: DustFloraSpot[]; lite: number }> = [
      { prefix: 'Dust_Creosote', spots: scatterFlora(520, 4.5, 230, 0.72, 1.48, '#f2f0db'), lite: 90 },
      { prefix: 'Dust_Agave', spots: agaveSpots, lite: 50 },
      { prefix: 'Dust_Opuntia', spots: scatterFlora(165, 5.0, 165, 0.75, 1.38, '#f0f4e6'), lite: 40 },
      { prefix: 'Dust_Yucca', spots: scatterFlora(110, 7.5, 240, 0.78, 1.46, '#f7f5e8'), lite: 28 },
      { prefix: 'Dust_Ocotillo', spots: scatterFlora(95, 6.0, 210, 0.78, 1.32, '#f7f2e6'), lite: 22 },
      { prefix: 'Dust_Mesquite', spots: mesquiteSpots, lite: 48 },
    ];

    loadNormalizedGlb('/models/dustups_flora.glb', {
      targetMaxDim: 2.5,
      groundBase: false,
      castShadow: false,
      receiveShadow: true,
      envMapIntensity: 0.72,
    })
      .then((group) => {
        if (gen !== this.generationId) return;
        const inner = group.children[0] ?? group;
        inner.position.set(0, 0, 0);
        inner.scale.set(1, 1, 1);
        inner.updateMatrixWorld(true);
        const mObj = new THREE.Object3D();
        for (const def of floraDefs) {
          if (!def.spots.length) continue;
          const meshes: THREE.InstancedMesh[] = [];
          inner.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh || !(m.name || '').startsWith(def.prefix)) return;
            const g = m.geometry.clone();
            g.applyMatrix4(m.matrixWorld);
            const mat = Array.isArray(m.material) ? m.material[0] : m.material;
            if (mat && 'isMeshStandardMaterial' in mat) {
              const std = mat as THREE.MeshStandardMaterial;
              if (std.name.toLowerCase().includes('creosoteleaf') || std.alphaTest > 0 || std.transparent) {
                std.alphaTest = Math.max(std.alphaTest, 0.36);
                std.transparent = false;
                std.side = THREE.DoubleSide;
                std.depthWrite = true;
              }
              std.needsUpdate = true;
            }
            const inst = new THREE.InstancedMesh(g, mat, def.spots.length);
            inst.name = `${m.name}_Inst`;
            inst.castShadow = false;
            inst.receiveShadow = true;
            inst.frustumCulled = false;
            def.spots.forEach((sp, i) => inst.setColorAt(i, sp.tint));
            if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
            this.group.add(inst);
            meshes.push(inst);
            dustupsFloraCaps.push({ mesh: inst, full: def.spots.length, lite: Math.min(def.spots.length, def.lite) });
          });
          if (meshes.length) {
            const groundFn = () => {
              def.spots.forEach((sp, i) => {
                mObj.position.set(sp.e, this.groundHeight(sp.e, sp.s) - 0.03, sp.s);
                mObj.rotation.set(sp.tiltX, sp.yaw, sp.tiltZ, 'YXZ');
                mObj.scale.setScalar(sp.scale);
                mObj.updateMatrix();
                for (const im of meshes) im.setMatrixAt(i, mObj.matrix);
              });
              for (const im of meshes) {
                im.instanceMatrix.needsUpdate = true;
                im.computeBoundingSphere();
              }
            };
            groundFn();
            dustupsFloraGrounders.push(groundFn);
          }
        }
        this.setDetail(dustLite);
      })
      .catch(() => {});

    // Camp on the access track east of the terraces (Blender GLB upgrade with instant procedural fallback).
    campRoot.position.set(campE, this.groundHeight(campE, campS), campS);
    campRoot.rotation.y = 0.22;
    const camp = new THREE.Group();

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
    campRoot.add(camp);
    this.group.add(campRoot);

    void loadRawGlbTemplate('/models/dustups_camp.glb')
      .then((raw) => {
        if (gen !== this.generationId) return;
        const glb = raw.clone(true);
        glb.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = true;
          m.receiveShadow = true;
        });
        campRoot.remove(camp);
        campRoot.add(glb);
      })
      .catch(() => {
        // Keep procedural fallback camp if GLB fails to load
      });

    // Weathered timber signpost near the arroyo trail (re-grounded when real DEM arrives)
    regroundCampAndSign();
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
        cTmp.copy(cLimestone).lerp(cOchreSlope, jsSmoothstep(42, 62, y) * 0.42);
      } else if (y > 8) {
        cTmp.copy(cOchreSlope).lerp(cLimestone, 0.25 + 0.2 * Math.sin(e * 0.08 + s * 0.06));
      } else {
        const patch = 0.5 + 0.5 * Math.sin(e * 0.015 - s * 0.019) * Math.cos(e * 0.009 + s * 0.011);
        cTmp.copy(cSteppe).lerp(cDryGrass, patch * 0.72);
        if (e > 240) {
          const wadiE = 380 + Math.sin(s * 0.007) * 55 + Math.cos(s * 0.003) * 25;
          cTmp.lerp(cWadi, (1 - jsSmoothstep(7, 24, Math.abs(e - wadiE))) * 0.7);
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
    // Replace Jebel Irhoud's stick-and-ball bushes with authentic Blender-sculpted Moroccan limestone flora
    const setScrubDetail = addDryScrub(this.group, sampleIrhoudHeightM, undefined, true);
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

    // Zone C — Lightweight procedural silhouettes ONLY for ultra-far horizon depth (e = 4400..6400 m);
    // flanking slopes & the visible valley plain use the 3 sculpted Blender Acacia variants below.
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.6, 6);
    trunkGeo.translate(0, 1.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4936, roughness: 0.94 });
    const { geometry: canopyGeo, liteCount } = createCoastalCrown(1, 88);
    canopyGeo.scale(3.4, .9, 3.4);
    const canopyMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .94 });

    const farTreeCount = 260;
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, farTreeCount);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, farTreeCount);
    const cCanopyNear = new THREE.Color('#a6b468');
    const cCanopyFar = new THREE.Color('#d0c9ad');
    const cTree = new THREE.Color();
    for (let i = 0; i < farTreeCount; i++) {
      const e = 4400 + Math.pow(rnd(), 1.08) * 2000;
      const s = (rnd() - 0.5) * 7600;
      const y = sampleIrhoudHeightM(e, s);
      const sc = 1.7 + rnd() * 1.15;
      dummy.position.set(e, y, s);
      dummy.rotation.set((rnd() - 0.5) * 0.06, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.06);
      dummy.scale.set(sc * .74, sc, sc * .74);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(e, y + 3.6 * sc, s);
      dummy.scale.set(sc * (1.42 + rnd() * 0.45), sc * 0.95, sc * (1.32 + rnd() * 0.42));
      dummy.updateMatrix();
      canopyInst.setMatrixAt(i, dummy.matrix);

      cTree.copy(cCanopyNear).lerp(cCanopyFar, jsSmoothstep(4500, 6300, e) * 0.68);
      canopyInst.setColorAt(i, cTree);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    this.prehistoric.add(trunkInst, canopyInst);

    // 3 sculpted Blender Vachellia tortilis variants sharing 1 texture set inside 1 Draco GLB,
    // instanced along flanking shoulders (Zone A) and across the deep valley plain to 4.4 km (Zone B) — 6 draw calls total!
    interface AcaciaSpot {
      e: number;
      s: number;
      variant: number;
      yaw: number;
      leanX: number;
      leanZ: number;
      scaleXZ: number;
      scaleY: number;
      tint: THREE.Color;
    }
    const acaciaRng = makeRandom(90127);
    const acaciaSpots: AcaciaSpot[] = [];
    const placedXZ: Array<[number, number]> = [];
    const cFolNear = new THREE.Color('#f7fae8');
    const cFolMid = new THREE.Color('#e5e2c4');
    const cFolFar = new THREE.Color('#d6d2b8');

    const tryAddAcacia = (
      e: number,
      s: number,
      zone: 'flank' | 'valley',
      variantIdx?: number,
      allowCenterShade = false
    ): boolean => {
      if (zone === 'flank') {
        if (e < 42 || e > 420 || Math.abs(s) > 440) return false;
        if (e < 105 && Math.abs(s) < 22) return false;
        if (!allowCenterShade && e < 160 && Math.abs(s) < 22) return false;
      } else {
        if (e < 520 || e > 5800 || Math.abs(s) > 3600) return false;
      }
      const minSpacing = zone === 'flank' ? 11.0 : 26.0;
      for (const [pe, ps] of placedXZ) {
        if (Math.hypot(e - pe, s - ps) < minSpacing) return false;
      }
      placedXZ.push([e, s]);
      const baseScale =
        zone === 'flank'
          ? 0.85 + jsSmoothstep(140, 260, e) * 0.14
          : 1.02 + jsSmoothstep(560, 1450, e) * 0.36 + jsSmoothstep(1600, 4300, e) * 0.52;
      const distT = jsSmoothstep(120, 2200, e);
      const tint = new THREE.Color()
        .copy(cFolNear)
        .lerp(cFolMid, distT * 0.72)
        .lerp(cFolFar, jsSmoothstep(2000, 4300, e) * 0.65);
      const jitter = 0.94 + acaciaRng() * 0.12;
      tint.multiplyScalar(Math.min(1.0, jitter));
      acaciaSpots.push({
        e,
        s,
        variant: variantIdx ?? Math.floor(acaciaRng() * 3),
        yaw: acaciaRng() * Math.PI * 2,
        leanX: (acaciaRng() - 0.5) * 0.13,
        leanZ: (acaciaRng() - 0.5) * 0.13,
        scaleXZ: baseScale * (zone === 'flank' ? 0.82 + acaciaRng() * 0.42 : 0.85 + acaciaRng() * 0.57),
        scaleY: baseScale * (zone === 'flank' ? 0.84 + acaciaRng() * 0.34 : 0.85 + acaciaRng() * 0.40),
        tint,
      });
      return true;
    };

    // Solitary shade umbrella acacia beside the resting Berber lion on the visible mid-slope
    tryAddAcacia(118, -28, 'flank', 0, true);

    // Zone A — Left-extending, outer-lip bridging & right flanking slope-foot acacias
    const flankGroves: Array<{ ce: number; cs: number; r: number; n: number }> = [
      { ce: 92, cs: -118, r: 34, n: 7 },
      { ce: 155, cs: -148, r: 42, n: 7 },
      { ce: 225, cs: -110, r: 46, n: 6 },
      { ce: 62, cs: -48, r: 24, n: 5 },
      { ce: 122, cs: -72, r: 32, n: 6 },
      { ce: 62, cs: 44, r: 24, n: 5 },
      { ce: 120, cs: 68, r: 32, n: 6 },
      { ce: 185, cs: 62, r: 38, n: 5 },
      // Extended flanking & mid-plain groves bridging wide left/right
      { ce: 265, cs: -245, r: 58, n: 9 },
      { ce: 315, cs: -105, r: 62, n: 9 },
      { ce: 345, cs: 65, r: 64, n: 9 },
      { ce: 280, cs: 225, r: 60, n: 9 },
      { ce: 365, cs: 320, r: 66, n: 8 },
      { ce: 355, cs: -340, r: 66, n: 8 },
    ];
    for (const g of flankGroves) {
      let added = 0;
      for (let attempt = 0; attempt < g.n * 10 && added < g.n; attempt++) {
        const ang = acaciaRng() * Math.PI * 2;
        const rad = Math.sqrt(acaciaRng()) * g.r;
        if (tryAddAcacia(g.ce + Math.cos(ang) * rad, g.cs + Math.sin(ang) * rad, 'flank')) added++;
      }
    }

    // Zone B — Near-valley bridge (560..720 m) & deep savanna plain (720..4400 m) with riparian gallery groves
    const valleyGroves: Array<{ ce: number; cs: number; r: number; n: number }> = [
      // Near-valley transition groves bridging seamlessly down from the terrace lip
      { ce: 595, cs: -320, r: 85, n: 8 },
      { ce: 605, cs: -115, r: 85, n: 9 },
      { ce: 625, cs: 65, r: 85, n: 9 },
      { ce: 615, cs: 245, r: 90, n: 8 },
      { ce: 650, cs: -480, r: 95, n: 7 },
      { ce: 780, cs: -180, r: 95, n: 10 },
      { ce: 840, cs: 120, r: 100, n: 10 },
      { ce: 960, cs: -260, r: 110, n: 11 },
      { ce: 980, cs: 160, r: 110, n: 11 },
      { ce: 1080, cs: -40, r: 115, n: 11 },
      { ce: 1180, cs: 420, r: 125, n: 10 },
      { ce: 1240, cs: -520, r: 130, n: 10 },
      { ce: 1380, cs: 80, r: 140, n: 10 },
      // Gallery groves framing the meandering Pleistocene stream & watering hole
      { ce: 1540, cs: 165, r: 85, n: 10 },
      { ce: 1655, cs: 310, r: 95, n: 10 },
      { ce: 1760, cs: -140, r: 105, n: 10 },
      { ce: 1470, cs: -520, r: 115, n: 10 },
      { ce: 1850, cs: 620, r: 125, n: 10 },
      { ce: 2060, cs: 520, r: 165, n: 9 },
      { ce: 2180, cs: -640, r: 170, n: 9 },
      // Deep far-horizon savanna groves (2.4..4.3 km)
      { ce: 2480, cs: 180, r: 175, n: 10 },
      { ce: 2620, cs: 580, r: 180, n: 9 },
      { ce: 2950, cs: -680, r: 190, n: 9 },
      { ce: 3380, cs: -180, r: 205, n: 10 },
      { ce: 3620, cs: 460, r: 210, n: 9 },
      { ce: 3950, cs: -420, r: 220, n: 9 },
      { ce: 4220, cs: 160, r: 230, n: 9 },
      // Ultra-wide & deep savanna expansion out to 5.6 km
      { ce: 2250, cs: 1180, r: 210, n: 10 },
      { ce: 2450, cs: -1250, r: 210, n: 10 },
      { ce: 3120, cs: 1450, r: 230, n: 10 },
      { ce: 3320, cs: -1580, r: 230, n: 10 },
      { ce: 4480, cs: -860, r: 250, n: 11 },
      { ce: 4680, cs: 780, r: 250, n: 11 },
      { ce: 4920, cs: -180, r: 260, n: 11 },
      { ce: 5240, cs: 1120, r: 270, n: 10 },
      { ce: 5380, cs: -1240, r: 270, n: 10 },
      { ce: 5520, cs: 340, r: 270, n: 10 },
      { ce: 1890, cs: -1080, r: 190, n: 10 },
      { ce: 1740, cs: 1150, r: 190, n: 10 },
    ];
    for (const g of valleyGroves) {
      let added = 0;
      for (let attempt = 0; attempt < g.n * 8 && added < g.n; attempt++) {
        const ang = acaciaRng() * Math.PI * 2;
        const rad = Math.sqrt(acaciaRng()) * g.r;
        if (tryAddAcacia(g.ce + Math.cos(ang) * rad, g.cs + Math.sin(ang) * rad, 'valley')) added++;
      }
    }
    // Scattered solitary valley trees across the open Moroccan plain
    let outerAdded = 0;
    for (let attempt = 0; attempt < 960 && outerAdded < 165; attempt++) {
      const e = 680 + acaciaRng() * 4980;
      const s = (acaciaRng() - 0.5) * 6800;
      if (tryAddAcacia(e, s, 'valley')) outerAdded++;
    }
    // Preserve the hero lion-shade tree at index 0, shuffle the rest so Quest lite keeps every grove balanced
    const shadeSpot = acaciaSpots[0];
    const restSpots = acaciaSpots.slice(1);
    for (let i = restSpots.length - 1; i > 0; i--) {
      const j = Math.floor(acaciaRng() * (i + 1));
      [restSpots[i], restSpots[j]] = [restSpots[j], restSpots[i]];
    }
    acaciaSpots.splice(0, acaciaSpots.length, shadeSpot, ...restSpots);
    // Ensure balanced 3-variant distribution (keeping shade tree as classic umbrella V0)
    acaciaSpots.forEach((sp, idx) => { sp.variant = idx % 3; });

    const variantSpots: AcaciaSpot[][] = [[], [], []];
    for (const sp of acaciaSpots) variantSpots[sp.variant].push(sp);

    interface AcaciaInstGroup {
      trunk: THREE.InstancedMesh;
      foliage: THREE.InstancedMesh;
      spots: AcaciaSpot[];
      fullCount: number;
      liteCount: number;
    }
    const acaciaGroups: AcaciaInstGroup[] = [];
    const applyAcaciaGround = (sampleFn: (e: number, s: number) => number) => {
      const matObj = new THREE.Object3D();
      for (const grp of acaciaGroups) {
        for (let i = 0; i < grp.spots.length; i++) {
          const sp = grp.spots[i];
          matObj.position.set(sp.e, sampleFn(sp.e, sp.s) - 0.22 * sp.scaleY, sp.s);
          matObj.rotation.set(sp.leanX, sp.yaw, sp.leanZ, 'YXZ');
          matObj.scale.set(sp.scaleXZ, sp.scaleY, sp.scaleXZ);
          matObj.updateMatrix();
          grp.trunk.setMatrixAt(i, matObj.matrix);
          grp.foliage.setMatrixAt(i, matObj.matrix);
        }
        grp.trunk.instanceMatrix.needsUpdate = true;
        grp.foliage.instanceMatrix.needsUpdate = true;
        grp.trunk.computeBoundingSphere();
        grp.foliage.computeBoundingSphere();
      }
    };

    // Native Moroccan limestone hill flora (Chamaerops humilis, Ziziphus lotus, Stipa tenacissima)
    interface FloraSpot { e: number; s: number; yaw: number; tiltX: number; tiltZ: number; scale: number; tint: THREE.Color }
    const floraRng = makeRandom(61209);
    const floraByKind: FloraSpot[][] = [[], [], []]; // 0=Chamaerops, 1=Ziziphus, 2=Stipa
    const counts = [52, 65, 95];
    const tints = [
      new THREE.Color('#eef5e8'),
      new THREE.Color('#f4f2df'),
      new THREE.Color('#f5eed2'),
    ];
    for (let k = 0; k < 3; k++) {
      for (let i = 0; i < counts[k]; i++) {
        let e = 0, s = 0, ok = false;
        for (let attempt = 0; attempt < 24; attempt++) {
          const ang = floraRng() * Math.PI * 2;
          const r = 3.2 + Math.pow(floraRng(), 0.78) * 51.0;
          e = 12.2 + Math.sin(ang) * r;
          s = Math.cos(ang) * r;
          // Keep excavation trench, cave hearth & immediate standing footprint clear
          if (e < 2.2 && Math.abs(s) < 7.2) continue;
          if (Math.hypot(e - 12.2, s) < 2.8) continue;
          if (Math.hypot(e - 23.0, s) < 2.4) continue;
          if (Math.hypot(e + 4.2, s + 4.0) < 3.0) continue;
          ok = true;
          break;
        }
        if (!ok) continue;
        const sc = k === 0 ? (0.72 + floraRng() * 0.52) : k === 1 ? (0.68 + floraRng() * 0.62) : (0.62 + floraRng() * 0.65);
        floraByKind[k].push({
          e,
          s,
          yaw: floraRng() * Math.PI * 2,
          tiltX: (floraRng() - 0.5) * 0.14,
          tiltZ: (floraRng() - 0.5) * 0.14,
          scale: sc,
          tint: tints[k].clone().multiplyScalar(0.90 + floraRng() * 0.14),
        });
      }
    }
    const floraInstGroups: Array<{ meshes: THREE.InstancedMesh[]; spots: FloraSpot[]; fullCount: number; liteCount: number }> = [];
    const applyFloraGround = (sampleFn: (e: number, s: number) => number) => {
      const mObj = new THREE.Object3D();
      for (const fg of floraInstGroups) {
        for (let i = 0; i < fg.spots.length; i++) {
          const sp = fg.spots[i];
          mObj.position.set(sp.e, sampleFn(sp.e, sp.s) - 0.04, sp.s);
          mObj.rotation.set(sp.tiltX, sp.yaw, sp.tiltZ, 'YXZ');
          mObj.scale.setScalar(sp.scale);
          mObj.updateMatrix();
          for (const im of fg.meshes) im.setMatrixAt(i, mObj.matrix);
        }
        for (const im of fg.meshes) {
          im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
        }
      }
    };

    let lastLite = false;
    this.setDetail = lite => {
      lastLite = lite;
      setScrubDetail(lite);
      canopyGeo.setDrawRange(0, lite ? liteCount : Infinity);
      trunkInst.count = lite ? 55 : farTreeCount;
      canopyInst.count = lite ? 55 : farTreeCount;
      for (const grp of acaciaGroups) {
        const cap = lite ? grp.liteCount : grp.fullCount;
        grp.trunk.count = cap;
        grp.foliage.count = cap;
      }
      for (const fg of floraInstGroups) {
        const cap = lite ? fg.liteCount : fg.fullCount;
        for (const im of fg.meshes) im.count = cap;
      }
    };

    const gen = this.generationId;
    loadNormalizedGlb('/models/irhoud_flora.glb', {
      targetMaxDim: 1.5,
      groundBase: false,
      castShadow: false,
      receiveShadow: true,
      envMapIntensity: 0.72,
    })
      .then((group) => {
        if (gen !== this.generationId) return;
        const inner = group.children[0] ?? group;
        inner.position.set(0, 0, 0);
        inner.scale.set(1, 1, 1);
        inner.updateMatrixWorld(true);
        const prefixes = ['Flora_Chamaerops', 'Flora_Ziziphus', 'Flora_Stipa'];
        prefixes.forEach((pref, k) => {
          const spots = floraByKind[k];
          if (!spots.length) return;
          const meshes: THREE.InstancedMesh[] = [];
          inner.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh || !(mesh.name || '').startsWith(pref)) return;
            const geo = mesh.geometry.clone();
            geo.applyMatrix4(mesh.matrixWorld);
            const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            if (mat && 'isMeshStandardMaterial' in mat) {
              const std = mat as THREE.MeshStandardMaterial;
              std.side = THREE.DoubleSide;
              if (std.name.toLowerCase().includes('ziziphusfoliage') || std.alphaTest > 0 || std.transparent) {
                std.alphaTest = Math.max(std.alphaTest, 0.36);
                std.transparent = false;
                std.depthWrite = true;
              }
              std.needsUpdate = true;
            }
            const inst = new THREE.InstancedMesh(geo, mat, spots.length);
            inst.name = `${mesh.name}_Inst`;
            inst.castShadow = false;
            inst.receiveShadow = true;
            inst.frustumCulled = false;
            for (let i = 0; i < spots.length; i++) inst.setColorAt(i, spots[i].tint);
            if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
            this.group.add(inst);
            meshes.push(inst);
          });
          if (meshes.length) {
            floraInstGroups.push({
              meshes,
              spots,
              fullCount: spots.length,
              liteCount: Math.max(1, Math.round(spots.length * 0.55)),
            });
          }
        });
        applyFloraGround(this.groundHeight);
        this.setDetail(lastLite);
      })
      .catch(() => {});

    loadNormalizedGlb('/models/acacia_umbrella.glb', {
      targetMaxDim: 12.0,
      groundBase: false,
      castShadow: false,
      receiveShadow: true,
      envMapIntensity: 0.78,
    })
      .then((group) => {
        if (gen !== this.generationId) return;
        // Reset wrapper inner normalization so each variant keeps raw 1:1 metre proportions with root collar at y = 0
        const inner = group.children[0] ?? group;
        inner.position.set(0, 0, 0);
        inner.scale.set(1, 1, 1);
        inner.updateMatrixWorld(true);

        const pairs: Array<{ trunk?: THREE.Mesh; foliage?: THREE.Mesh }> = [{}, {}, {}];
        inner.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mName = mesh.name || '';
          const vMatch = mName.match(/AcaciaV([012])/i);
          if (!vMatch) return;
          const vi = Number(vMatch[1]);
          const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const std = mat as THREE.MeshStandardMaterial;
          if (mName.toLowerCase().includes('foliage') || std?.name?.toLowerCase().includes('foliage')) {
            if (std && 'isMeshStandardMaterial' in std) {
              std.alphaTest = Math.max(std.alphaTest, 0.36);
              std.transparent = false;
              std.side = THREE.DoubleSide;
              std.depthWrite = true;
              std.roughness = 0.84;
              std.needsUpdate = true;
            }
            pairs[vi].foliage = mesh;
          } else {
            if (std && 'isMeshStandardMaterial' in std) {
              std.side = THREE.FrontSide;
              std.needsUpdate = true;
            }
            pairs[vi].trunk = mesh;
          }
        });

        for (let vi = 0; vi < 3; vi++) {
          const pair = pairs[vi];
          const spots = variantSpots[vi];
          if (!pair.trunk || !pair.foliage || !spots.length) continue;
          const tGeo = pair.trunk.geometry.clone();
          tGeo.applyMatrix4(pair.trunk.matrixWorld);
          const fGeo = pair.foliage.geometry.clone();
          fGeo.applyMatrix4(pair.foliage.matrixWorld);
          const tInst = new THREE.InstancedMesh(tGeo, pair.trunk.material, spots.length);
          const fInst = new THREE.InstancedMesh(fGeo, pair.foliage.material, spots.length);
          tInst.name = `AcaciaV${vi}_TrunkInst`;
          fInst.name = `AcaciaV${vi}_FoliageInst`;
          tInst.castShadow = false;
          fInst.castShadow = false;
          tInst.receiveShadow = true;
          fInst.receiveShadow = true;
          tInst.frustumCulled = false;
          fInst.frustumCulled = false;
          for (let i = 0; i < spots.length; i++) {
            fInst.setColorAt(i, spots[i].tint);
          }
          if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
          const fullCount = spots.length;
          const liteCount = Math.max(1, Math.round(fullCount * (150 / acaciaSpots.length)));
          acaciaGroups.push({ trunk: tInst, foliage: fInst, spots, fullCount, liteCount });
          this.prehistoric.add(tInst, fInst);
        }
        applyAcaciaGround(this.groundHeight);
        this.setDetail(lastLite);
      })
      .catch(() => {});

    loadLandmarkRelief('irhoud', geo, this.terrainMat, sampleIrhoudHeightM, sample => {
      if (gen !== this.generationId) return;
      this.groundHeight = sample;
      applyAcaciaGround(sample);
      applyFloraGround(sample);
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
    if (!this.initialized) return;
    this.sunLight.castShadow = active;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public dispose(): void {
    if (!this.initialized) return;
    this.generationId++;
    this.finds?.release();
    this.finds = undefined;
    this.prehistoric.clear();
    this.excavation.clear();
    this.animateSavanna = undefined;
    this.emberLight = undefined;
    this.emberMat = undefined;
    this.groundHeight = this.site === 'dustups' ? sampleDustupsHeightM : sampleIrhoudHeightM;
    disposeObject3DTree(this.group);
    this.group.visible = false;
    this.initialized = false;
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
    return jsSmoothstep(-10, 8, this.lastSunAltDeg);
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

    const dayT = jsSmoothstep(-6, 18, sunAltDeg);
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
