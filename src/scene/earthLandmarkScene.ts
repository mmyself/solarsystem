import * as THREE from 'three';
import {
  DUSTUPS_TEXAS_LOCATION,
  type GeocentricSkyBodyState,
  JEBEL_IRHOUD_LOCATION,
  type LocalEnuFrame,
  computeGeocentricSkyBodies,
  computeLocalEnuFrame,
} from '../astronomy/groundObserver.ts';
import { makeRandom } from './proceduralTextures.ts';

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
  let y = Math.max(-4.5, (-southM) * 0.022) + 0.00018 * eastM * eastM * 0.08;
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
  const e = Math.max(-5.8, Math.min(15.5, eastM));
  const s = Math.max(-26, Math.min(26, southM));
  return { eastM: e, southM: s, yM: sampleIrhoudHeightM(e, s) };
}

function createGroundTexture(site: EarthLandmarkSiteId): THREE.CanvasTexture {
  const size = 256;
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

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(site === 'dustups' ? 38 : 54, site === 'dustups' ? 38 : 54);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyMaterial(site: EarthLandmarkSiteId): THREE.ShaderMaterial {
  const hazeCol =
    site === 'dustups'
      ? new THREE.Color(0.92, 0.77, 0.62) // Dry Chihuahuan dust warmth
      : new THREE.Color(0.90, 0.80, 0.64); // Warm Maghreb steppe horizon

  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDirLocal: { value: new THREE.Vector3(0.4, 0.6, 0.6).normalize() },
      uOpacity: { value: 1.0 },
      uHazeColor: { value: hazeCol },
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
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 sunDir = normalize(uSunDirLocal);
        float elev = clamp(d.y, -0.25, 1.0);
        float sunAlt = sunDir.y;

        float dayT = smoothstep(-0.12, 0.22, sunAlt);
        float sunsetT = exp(-pow((sunAlt - 0.03) / 0.14, 2.0));

        vec3 zenithDay = vec3(0.14, 0.36, 0.76);
        vec3 horizonDay = uHazeColor;
        vec3 zenithNight = vec3(0.012, 0.018, 0.042);
        vec3 horizonNight = vec3(0.025, 0.032, 0.062);

        vec3 zenith = mix(zenithNight, zenithDay, dayT);
        vec3 horizon = mix(horizonNight, horizonDay, dayT);

        float grad = pow(clamp(1.0 - max(0.0, elev), 0.0, 1.0), 2.3);
        vec3 col = mix(zenith, horizon, grad);

        // Warm golden-terracotta sunset glow around the Sun azimuth
        float muSun = max(0.0, dot(d, sunDir));
        float antiHorizon = pow(clamp(1.0 - abs(elev), 0.0, 1.0), 3.4);
        vec3 sunsetGlow = vec3(1.0, 0.44, 0.18) * (0.25 + 0.75 * pow(muSun, 3.0)) * antiHorizon * sunsetT;
        col += sunsetGlow * 0.92;

        // Crisp solar disc + subtle desert aureole
        float disc = smoothstep(0.99945, 0.99985, muSun) * smoothstep(-0.04, 0.02, sunAlt);
        float aureole = pow(muSun, 26.0) * 0.28 * dayT;
        col += vec3(1.0, 0.94, 0.80) * (disc * 2.4 + aureole);

        // Night sky lets real starfield/Milky Way shine cleanly through
        float skyAlpha = mix(0.12, 0.995, dayT) * uOpacity;
        if (d.y < -0.02) {
          col = mix(col, horizon * 0.45, smoothstep(-0.02, -0.18, d.y));
        }
        gl_FragColor = vec4(col, clamp(skyAlpha, 0.0, 1.0));
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
  });
}

function createIrhoudTerrainMaterial(
  groundTex: THREE.CanvasTexture,
  hearthPos: THREE.Vector3
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uGroundTex: { value: groundTex },
      uSunDirLocal: { value: new THREE.Vector3(0.4, 0.6, 0.6).normalize() },
      uDayT: { value: 1.0 },
      uSunsetT: { value: 0.0 },
      uHearthPos: { value: hearthPos.clone() },
      uEmberIntensity: { value: 1.6 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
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
        vCamDist = length(mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uGroundTex;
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
      void main() {
        #include <logdepthbuf_fragment>
        vec3 n = normalize(vNormal);
        vec3 sunDir = normalize(uSunDirLocal);

        // World-space ground grain faded gently with distance (no stretching or moiré)
        float nearDetail = 1.0 - smoothstep(140.0, 950.0, vCamDist);
        vec3 texLin = texture2D(uGroundTex, vLocalPos.xz * 0.055).rgb;
        vec3 grainMod = mix(vec3(1.0), clamp(texLin / vec3(0.49, 0.37, 0.20), 0.55, 1.45), 0.52 * nearDetail);

        // Subtle large-scale savanna grass vs. warm olive steppe sweeps across kilometres
        float macroA = 0.5 + 0.5 * sin(vLocalPos.x * 0.0042 + sin(vLocalPos.z * 0.0029) * 1.4) * cos(vLocalPos.z * 0.0038);
        float macroB = 0.5 + 0.5 * cos(vLocalPos.x * 0.0011 - vLocalPos.z * 0.0013 + 0.7);
        float plainMask = 1.0 - smoothstep(6.0, 24.0, vLocalPos.y);
        vec3 goldenSavanna = vec3(0.51, 0.39, 0.14);
        vec3 oliveSteppe = vec3(0.28, 0.27, 0.10);
        vec3 sweepCol = mix(oliveSteppe, goldenSavanna, macroA * 0.65 + macroB * 0.35);
        vec3 baseAlbedo = mix(vColor, mix(vColor, sweepCol, 0.42), plainMask) * grainMod;

        // Directional Sun diffuse (Lambertian 1/PI matching MeshStandardMaterial)
        vec3 sunCol = vec3(1.0, 0.92 - uSunsetT * 0.28, 0.82 - uSunsetT * 0.44);
        float sunInt = 0.08 + uDayT * 2.35;
        float ndl = max(0.0, dot(n, sunDir)) * smoothstep(-0.04, 0.06, sunDir.y);
        vec3 lit = baseAlbedo * sunCol * sunInt * ndl * 0.3183;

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
        float emberMask = smoothstep(20.0, 2.0, dH);
        lit += baseAlbedo * vec3(1.0, 0.48, 0.14) * uEmberIntensity * emberAtten * emberMask * 0.35;

        // ACESFilmic tone mapping (exposure 1.05) -> sRGB matching MeshStandardMaterial
        vec3 terrainSrgb = pow(acesFilm(lit * 1.05), vec3(1.0 / 2.2));

        // Match exact alpha-composited sky dome horizon color at Day, Sunset, and Night
        float skyAlt = sunDir.y;
        float skyDayT = smoothstep(-0.12, 0.22, skyAlt);
        float skySunsetT = exp(-pow((skyAlt - 0.03) / 0.14, 2.0));
        vec3 horizonCol = mix(vec3(0.025, 0.032, 0.062), vec3(0.90, 0.80, 0.64), skyDayT);
        vec3 horizDir = normalize(vec3(vLocalPos.x, 0.0, vLocalPos.z) + vec3(1e-5, 0.0, 0.0));
        float muSun = max(0.0, dot(horizDir, sunDir));
        horizonCol += vec3(1.0, 0.44, 0.18) * (0.25 + 0.75 * pow(muSun, 3.0)) * skySunsetT * 0.92;
        float skyAlpha = mix(0.12, 0.995, skyDayT);
        vec3 compositedHorizon = mix(vec3(0.015, 0.020, 0.035), horizonCol, skyAlpha);

        float hazeT = clamp(1.0 - exp(-max(0.0, vCamDist - 350.0) / 4600.0), 0.0, 1.0);
        hazeT = max(hazeT, smoothstep(7500.0, 15500.0, vCamDist));
        vec3 finalCol = mix(terrainSrgb, compositedHorizon, hazeT);
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

function createMountainRing(
  innerRadius: number,
  heightFn: (angleRad: number) => number,
  baseColor: number,
  peakColor: number
): THREE.Mesh {
  const segs = 128;
  const positions = new Float32Array((segs + 1) * 2 * 3);
  const colors = new Float32Array((segs + 1) * 2 * 3);
  const indices: number[] = [];
  const cBase = new THREE.Color(baseColor);
  const cPeak = new THREE.Color(peakColor);
  const tmp = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * innerRadius;
    const z = Math.sin(a) * innerRadius;
    const h = Math.max(8, heightFn(a));

    const vi = i * 2;
    positions[vi * 3] = x;
    positions[vi * 3 + 1] = -8;
    positions[vi * 3 + 2] = z;

    positions[(vi + 1) * 3] = x;
    positions[(vi + 1) * 3 + 1] = h;
    positions[(vi + 1) * 3 + 2] = z;

    colors[vi * 3] = cBase.r;
    colors[vi * 3 + 1] = cBase.g;
    colors[vi * 3 + 2] = cBase.b;

    tmp.copy(cBase).lerp(cPeak, Math.min(1, h / 220));
    colors[(vi + 1) * 3] = tmp.r;
    colors[(vi + 1) * 3 + 1] = tmp.g;
    colors[(vi + 1) * 3 + 2] = tmp.b;

    if (i < segs) {
      const i0 = vi;
      const i1 = vi + 1;
      const i2 = vi + 2;
      const i3 = vi + 3;
      indices.push(i0, i1, i2, i2, i1, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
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
  private irhoudTerrainMat?: THREE.ShaderMaterial;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private ambientLight!: THREE.AmbientLight;
  private emberLight?: THREE.PointLight;
  private emberMat?: THREE.MeshBasicMaterial;
  private herdMeshes: Array<{ mesh: THREE.Group; baseE: number; baseS: number; phase: number }> = [];

  constructor(site: EarthLandmarkSiteId) {
    this.site = site;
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
    this.group.add(this.hemiLight, this.ambientLight, this.sunLight);

    if (this.site === 'dustups') {
      this.buildDustupsLandscape();
    } else {
      this.buildIrhoudLandscape();
    }
  }

  private buildDustupsLandscape(): void {
    const size = 560;
    const segs = 120;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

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
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: createGroundTexture('dustups'),
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
    });
    const terrain = new THREE.Mesh(geo, terrainMat);
    this.group.add(terrain);

    // 6 hand-stacked dry-stone rock check dams across the arroyo wash + trapped pale silt aprons
    const rnd = makeRandom(30818);
    const rockGeo = new THREE.DodecahedronGeometry(0.45, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8f7962, roughness: 0.92, flatShading: true });
    const damSouthPositions = [-8, -20, -32, -45, -59, -74];
    const damRocks: THREE.Matrix4[] = [];
    const siltMat = new THREE.MeshStandardMaterial({ color: 0xdccaa8, roughness: 0.98 });
    const dummy = new THREE.Object3D();

    for (const sPos of damSouthPositions) {
      const cx = dustupsArroyoCenterEastM(sPos);
      const bedY = sampleDustupsHeightM(cx, sPos);
      // Silt apron tucked subtly behind (north/uphill of) check dam
      const apron = new THREE.Mesh(new THREE.CircleGeometry(2.6, 16), siltMat);
      apron.rotation.x = -Math.PI / 2;
      apron.scale.set(1.25, 1.55, 1);
      apron.position.set(cx, bedY + 0.025, sPos - 2.9);
      this.group.add(apron);

      // Hand-stacked rock wall across wash
      for (let row = 0; row < 2; row++) {
        for (let k = -5; k <= 5; k++) {
          const rx = cx + k * 0.72 + (rnd() - 0.5) * 0.18;
          const rz = sPos + (rnd() - 0.5) * 0.45;
          const ry = sampleDustupsHeightM(rx, rz) + 0.24 + row * 0.34;
          dummy.position.set(rx, ry, rz);
          dummy.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
          dummy.scale.set(1.1 + rnd() * 0.55, 0.55 + rnd() * 0.35, 0.8 + rnd() * 0.4);
          dummy.updateMatrix();
          damRocks.push(dummy.matrix.clone());
        }
      }
    }

    // Scattered desert boulders
    for (let i = 0; i < 140; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 7 + Math.pow(rnd(), 0.72) * 185;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      const ry = sampleDustupsHeightM(rx, rz) + 0.08;
      dummy.position.set(rx, ry, rz);
      dummy.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI);
      const sc = 0.5 + rnd() * 1.9;
      dummy.scale.set(sc * (0.9 + rnd() * 0.5), sc * (0.4 + rnd() * 0.4), sc * (0.9 + rnd() * 0.4));
      dummy.updateMatrix();
      damRocks.push(dummy.matrix.clone());
    }
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, damRocks.length);
    damRocks.forEach((m, i) => rockInst.setMatrixAt(i, m));
    rockInst.instanceMatrix.needsUpdate = true;
    this.group.add(rockInst);

    // Young pioneer desert-forest shoots along contour swales + desert scrub & agave rosettes
    const shrubGeo = new THREE.DodecahedronGeometry(0.65, 1);
    const shrubMat = new THREE.MeshStandardMaterial({ color: 0x5c6f3b, roughness: 0.92, flatShading: true });
    const shrubMats: THREE.Matrix4[] = [];
    for (const s0 of [-16, -36, -58]) {
      for (let e = -42; e <= 44; e += 4.2) {
        const arroyoDx = Math.abs(e - dustupsArroyoCenterEastM(s0));
        if (arroyoDx < 8.5) continue;
        const s = s0 + Math.sin(e * 0.038) * 3.4 + e * 0.06 + (rnd() - 0.5) * 0.9;
        const y = sampleDustupsHeightM(e, s);
        dummy.position.set(e, y + 0.48, s);
        dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
        const sc = 0.72 + rnd() * 0.55;
        dummy.scale.set(sc, sc * (0.9 + rnd() * 0.45), sc);
        dummy.updateMatrix();
        shrubMats.push(dummy.matrix.clone());
      }
    }
    // Natural creosote / mesquite scrub across desert flat
    for (let i = 0; i < 190; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 9 + Math.pow(rnd(), 0.78) * 210;
      const e = Math.cos(ang) * dist;
      const s = Math.sin(ang) * dist;
      if (Math.hypot(e + 26, s - 8) < 10) continue; // Keep camp pad clear
      const y = sampleDustupsHeightM(e, s);
      dummy.position.set(e, y + 0.35, s);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      const sc = 0.55 + rnd() * 1.15;
      dummy.scale.set(sc * 1.25, sc * 0.75, sc * 1.15);
      dummy.updateMatrix();
      shrubMats.push(dummy.matrix.clone());
    }
    const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubMats.length);
    shrubMats.forEach((m, i) => shrubInst.setMatrixAt(i, m));
    shrubInst.instanceMatrix.needsUpdate = true;
    this.group.add(shrubInst);

    // Ocotillo cane fans with coral-red tips
    const caneGeo = new THREE.CylinderGeometry(0.025, 0.045, 2.7, 5);
    caneGeo.translate(0, 1.35, 0);
    const caneMat = new THREE.MeshStandardMaterial({ color: 0x576138, roughness: 0.9 });
    const tipGeo = new THREE.SphereGeometry(0.075, 5, 4);
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xd94b2b, roughness: 0.7 });
    const ocotilloSpots = 28;
    const caneInst = new THREE.InstancedMesh(caneGeo, caneMat, ocotilloSpots * 6);
    const tipInst = new THREE.InstancedMesh(tipGeo, tipMat, ocotilloSpots * 6);
    let cIdx = 0;
    for (let i = 0; i < ocotilloSpots; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 12 + rnd() * 115;
      const e = Math.cos(ang) * dist;
      const s = Math.sin(ang) * dist;
      if (Math.hypot(e + 26, s - 8) < 12) continue;
      const baseY = sampleDustupsHeightM(e, s);
      for (let b = 0; b < 6; b++) {
        const yaw = (b / 6) * Math.PI * 2 + rnd() * 0.4;
        const tilt = 0.24 + rnd() * 0.28;
        dummy.position.set(e, baseY, s);
        dummy.rotation.set(Math.cos(yaw) * tilt, yaw, Math.sin(yaw) * tilt);
        const hScale = 0.75 + rnd() * 0.55;
        dummy.scale.set(1, hScale, 1);
        dummy.updateMatrix();
        caneInst.setMatrixAt(cIdx, dummy.matrix);

        const tipPos = new THREE.Vector3(0, 2.7 * hScale, 0).applyEuler(dummy.rotation).add(dummy.position);
        dummy.position.copy(tipPos);
        dummy.scale.set(1, 1.4, 1);
        dummy.updateMatrix();
        tipInst.setMatrixAt(cIdx, dummy.matrix);
        cIdx++;
      }
    }
    caneInst.instanceMatrix.needsUpdate = true;
    tipInst.instanceMatrix.needsUpdate = true;
    this.group.add(caneInst, tipInst);

    // DUSTUPS off-grid base camp (~26 m WSW): shipping container, shade roof, solar panels, rainwater cisterns
    const campE = -26;
    const campS = 8;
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

    // 360° Eagle Mountains massif (prominent jagged peaks to North = -PI/2) & Sierra Pilares ridges
    const ring = createMountainRing(
      1750,
      (a) => {
        const northPeak = Math.exp(-Math.pow(((a + Math.PI * 0.5 + Math.PI * 3) % (Math.PI * 2)) - Math.PI, 2) / 0.55);
        const ridge = 42 + 28 * Math.sin(a * 5 + 0.4) + 18 * Math.cos(a * 11 - 0.8);
        return Math.max(24, ridge + northPeak * 185 + 24 * Math.sin(a * 17) * northPeak);
      },
      0x9b7556,
      0xc79e7a
    );
    this.group.add(ring);

    const outerDesert = new THREE.Mesh(
      new THREE.RingGeometry(265, 1800, 48),
      new THREE.MeshStandardMaterial({ color: 0xb98c61, roughness: 0.98, metalness: 0.0 })
    );
    outerDesert.rotation.x = -Math.PI / 2;
    outerDesert.position.y = -2.8;
    this.group.add(outerDesert);
  }

  private buildIrhoudLandscape(): void {
    // Warped continuous terrain spanning ±17,040 m (~34 km × 34 km) with dense hilltop resolution
    const segs = 168;
    const geo = new THREE.PlaneGeometry(2, 2, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const warpCoord = (t: number): number => {
      const a = Math.abs(t);
      return Math.sign(t) * (240 * a + 1800 * a * a + 15000 * Math.pow(a, 5));
    };

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cLimestone = new THREE.Color('#c7b89c');
    const cOchreSlope = new THREE.Color('#b49669');
    const cSteppe = new THREE.Color('#979458');
    const cDryGrass = new THREE.Color('#bea868');
    const cWadi = new THREE.Color('#d2c29d');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const e = warpCoord(pos.getX(i));
      const s = warpCoord(pos.getZ(i));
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
    const darkCaveMat = new THREE.MeshStandardMaterial({ color: 0x3b3126, roughness: 0.98, side: THREE.DoubleSide });
    const browY = sampleIrhoudHeightM(-4.5, 0);

    const hearthX = -4.2;
    const hearthZ = -4.0;
    const hearthY = sampleIrhoudHeightM(hearthX, hearthZ);

    this.irhoudTerrainMat = createIrhoudTerrainMaterial(
      createGroundTexture('irhoud'),
      new THREE.Vector3(hearthX + 0.2, hearthY + 0.55, hearthZ)
    );
    const terrain = new THREE.Mesh(geo, this.irhoudTerrainMat);
    terrain.frustumCulled = false;
    this.group.add(terrain);

    const caveBack = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.4, 9.5, 16, 1, false, Math.PI * 0.12, Math.PI * 0.8), darkCaveMat);
    caveBack.position.set(-7.8, browY + 3.8, -3.5);
    this.group.add(caveBack);

    const overhang = new THREE.Mesh(new THREE.DodecahedronGeometry(9.6, 1), cliffMat);
    overhang.scale.set(0.95, 0.44, 1.55);
    overhang.position.set(-10.5, browY + 8.6, -3.0);
    this.group.add(overhang);

    const leftWall = new THREE.Mesh(new THREE.DodecahedronGeometry(6.8, 1), cliffMat);
    leftWall.scale.set(0.9, 1.05, 0.85);
    leftWall.position.set(-8.6, browY + 3.4, -12.8);
    this.group.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.DodecahedronGeometry(7.2, 1), cliffMat);
    rightWall.scale.set(0.95, 1.0, 0.9);
    rightWall.position.set(-8.4, browY + 3.6, 6.2);
    this.group.add(rightWall);

    // Prehistoric hearth ember ring tucked warmly inside cave shelter mouth
    const stoneGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x695e50, roughness: 0.92, flatShading: true });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, stoneMat);
      st.position.set(hearthX + Math.cos(a) * 0.52, hearthY + 0.08, hearthZ + Math.sin(a) * 0.52);
      st.scale.set(1.2, 0.65, 1.0);
      this.group.add(st);
    }
    this.emberMat = new THREE.MeshBasicMaterial({ color: 0xff8c2b, transparent: true, opacity: 0.88 });
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), this.emberMat);
    ember.scale.set(1.25, 0.45, 1.25);
    ember.position.set(hearthX, hearthY + 0.09, hearthZ);
    this.group.add(ember);
    this.emberLight = new THREE.PointLight(0xff8a32, 3.2, 18, 1.6);
    this.emberLight.position.set(hearthX + 0.2, hearthY + 0.55, hearthZ);
    this.group.add(this.emberLight);

    // Limestone boulders confined to the hilltop & upper slope, clear of the lookout brow
    const rnd = makeRandom(31855);
    const boulderGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const boulderMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 75; i++) {
      const e = -14 + rnd() * 78;
      const s = (rnd() - 0.5) * 180;
      if (Math.hypot(e - 12.2, s) < 8.5 || Math.hypot(e - 1.5, s) < 6.5) continue;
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

    // 96 sparse slender umbrella acacias scattered far across the open distant savanna (e >= 200 m)
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 3.6, 6);
    trunkGeo.translate(0, 1.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x564331, roughness: 0.94 });
    const canopyGeo = new THREE.CylinderGeometry(2.6, 1.4, 0.95, 9);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });

    const treeCount = 96;
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
    const cCanopyNear = new THREE.Color('#626e3a');
    const cCanopyFar = new THREE.Color('#9e9568');
    const cTree = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const e = 200 + Math.pow(rnd(), 1.35) * 2400;
      const s = (rnd() - 0.5) * 3200;
      const y = sampleIrhoudHeightM(e, s);
      const sc = 0.72 + rnd() * 0.63;
      dummy.position.set(e, y, s);
      dummy.rotation.set((rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12);
      dummy.scale.set(sc * 0.82, sc * (0.95 + rnd() * 0.4), sc * 0.82);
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
    this.group.add(trunkInst, canopyInst);

    // Subtle distant grazing herd silhouettes far out in two loose clusters on the background savanna
    const bodyGeo = new THREE.BoxGeometry(1.15, 0.65, 0.42);
    const legGeo = new THREE.BoxGeometry(0.11, 0.85, 0.11);
    const neckGeo = new THREE.BoxGeometry(0.22, 0.58, 0.22);
    const herdMat = new THREE.MeshStandardMaterial({ color: 0x6f5538, roughness: 0.9 });
    const herdCenters: Array<[number, number]> = [[480, -140], [740, 190]];
    for (let i = 0; i < 14; i++) {
      const [ce, cs] = herdCenters[i < 7 ? 0 : 1];
      const e = ce + (rnd() - 0.5) * 190;
      const s = cs + (rnd() - 0.5) * 190;
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, herdMat);
      body.position.y = 0.98;
      g.add(body);
      const neck = new THREE.Mesh(neckGeo, herdMat);
      neck.position.set(0.55, 1.32, 0);
      neck.rotation.z = -0.35;
      g.add(neck);
      for (const [lx, lz] of [[-0.42, -0.14], [-0.42, 0.14], [0.42, -0.14], [0.42, 0.14]]) {
        const leg = new THREE.Mesh(legGeo, herdMat);
        leg.position.set(lx, 0.42, lz);
        g.add(leg);
      }
      g.position.set(e, sampleIrhoudHeightM(e, s), s);
      g.rotation.y = rnd() * Math.PI * 2;
      this.group.add(g);
      this.herdMeshes.push({ mesh: g, baseE: e, baseS: s, phase: rnd() * Math.PI * 2 });
    }
  }

  public getStarDimFactor(): number {
    return smoothstep(-10, 8, this.lastSunAltDeg);
  }

  public update(
    elapsedSec: number,
    simDate: Date,
    earthBodyQuat: THREE.Quaternion,
    opacityMix: number
  ): EarthLandmarkSkyTelemetry | null {
    if (opacityMix <= 0.001) {
      this.group.visible = false;
      return null;
    }
    this.ensureInitialized();
    this.group.visible = true;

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
    this.skyMat.uniforms.uOpacity.value = Math.max(0, Math.min(1, opacityMix));

    const dayT = smoothstep(-6, 18, sunAltDeg);
    const sunsetT = Math.exp(-Math.pow((sunAltDeg - 3) / 10, 2));
    this.sunLight.position.copy(sunLocalDir).multiplyScalar(240);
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

    if (this.irhoudTerrainMat) {
      this.irhoudTerrainMat.uniforms.uSunDirLocal.value.copy(sunLocalDir);
      this.irhoudTerrainMat.uniforms.uDayT.value = dayT;
      this.irhoudTerrainMat.uniforms.uSunsetT.value = sunsetT;
      this.irhoudTerrainMat.uniforms.uEmberIntensity.value = this.emberLight ? this.emberLight.intensity : 0;
    }

    if (this.herdMeshes.length > 0) {
      for (const h of this.herdMeshes) {
        const e = h.baseE + Math.sin(elapsedSec * 0.045 + h.phase) * 5.2;
        const s = h.baseS + Math.cos(elapsedSec * 0.038 + h.phase) * 4.4;
        h.mesh.position.set(e, sampleIrhoudHeightM(e, s), s);
        h.mesh.rotation.y = Math.atan2(
          -Math.sin(elapsedSec * 0.038 + h.phase) * 4.4 * 0.038,
          Math.cos(elapsedSec * 0.045 + h.phase) * 5.2 * 0.045
        );
      }
    }

    return { enu, bodies, sunAltDeg, moonAltDeg };
  }
}
