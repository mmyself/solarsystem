import * as THREE from 'three';
import { getGalacticToSceneMatrix } from '../astronomy/ephemeris.ts';
import { textureCache } from '../core/textureCache.ts';
import {
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  generateCosmicWebGeometry,
} from './cosmicWebMath.ts';
import { makeRandom } from './proceduralTextures.ts';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function create2mrsShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uViewportHeight: { value: 1080 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uBrightness: { value: 0.72 },
      uSizeScale: { value: 1.0 },
      uLayerAlpha: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aLum;
      attribute float aAxisRatio;
      attribute float aMorph;
      attribute float aSeed;

      uniform float uViewportHeight;
      uniform float uPixelRatio;
      uniform float uSizeScale;

      varying float vAxisRatio;
      varying float vMorph;
      varying float vSeed;
      varying float vPx;
      varying float vFarAtten;
      varying vec2 vRotSinCos;

      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mvPos.z, 1.0);
        float worldDia = 240000.0 * aLum;
        float pxRaw = worldDia * projectionMatrix[1][1] * uViewportHeight * 0.5 / dist;
        float px = clamp(pxRaw * uSizeScale, 1.5, 26.0);

        gl_PointSize = px * uPixelRatio;
        vAxisRatio = aAxisRatio;
        vMorph = aMorph;
        vSeed = aSeed;
        vPx = px;
        vFarAtten = 1.0 - 0.55 * smoothstep(900000000.0, 9000000000.0, dist);
        float ang = aSeed * 6.2831853;
        vRotSinCos = vec2(cos(ang), sin(ang));
        gl_Position = projectionMatrix * mvPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uBrightness;
      uniform float uLayerAlpha;

      varying float vAxisRatio;
      varying float vMorph;
      varying float vSeed;
      varying float vPx;
      varying float vFarAtten;
      varying vec2 vRotSinCos;

      void main() {
        #include <logdepthbuf_fragment>
        if (uLayerAlpha <= 0.002) discard;

        vec2 c = gl_PointCoord - vec2(0.5);
        float ca = vRotSinCos.x;
        float sa = vRotSinCos.y;
        vec2 rot = vec2(c.x * ca - c.y * sa, c.x * sa + c.y * ca);
        vec2 pe = vec2(rot.x, rot.y / max(0.26, vAxisRatio));
        float r = length(pe) * 2.0;
        if (r > 1.0) discard;

        float detailMix = smoothstep(3.0, 9.5, vPx);
        float core = exp(-r * r * 14.0);
        float softDisk = exp(-r * r * 3.4) * 0.42;

        float isSpiral = smoothstep(0.32, 0.56, vMorph);
        float phi = atan(pe.y, pe.x) + log(max(0.06, r)) * (2.6 + vMorph * 1.4);
        float armWave = 0.5 + 0.5 * cos(phi * 2.0 + vSeed * 19.0);
        float spiralArms = pow(armWave, 1.85) * exp(-r * 2.15) * smoothstep(0.05, 0.24, r);
        float spiralProfile = core * 0.92 + softDisk * 0.72 + spiralArms * (0.18 + 0.52 * detailMix);

        float ellProfile = exp(-pow(r, 0.72) * 2.85) * 0.72 + core * 0.85;
        float intensity = mix(ellProfile, spiralProfile, isSpiral) * (1.0 - smoothstep(0.14, 1.0, r));

        vec3 coreGold = vec3(1.0, 0.86, 0.64);
        vec3 ellAmber = vec3(1.0, 0.76, 0.46);
        vec3 spiralBlue = vec3(0.56, 0.78, 1.0);
        vec3 galaxyCol = mix(
          mix(coreGold, ellAmber, smoothstep(0.12, 0.65, r)),
          mix(coreGold, spiralBlue, smoothstep(0.08, 0.52, r)),
          isSpiral
        );

        float bright = mix(0.68, 1.65, clamp(uBrightness, 0.0, 1.4));
        float alpha = clamp(intensity * uLayerAlpha * vFarAtten * bright * mix(0.66, 0.96, detailMix), 0.0, 1.0);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(galaxyCol * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function createCosmicWebStarShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uViewportHeight: { value: 1080 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uBrightness: { value: 0.72 },
      uSizeScale: { value: 1.0 },
      uLayerAlpha: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;

      uniform float uViewportHeight;
      uniform float uPixelRatio;
      uniform float uSizeScale;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mvPos.z, 1.0);
        float px = aSize * projectionMatrix[1][1] * uViewportHeight * 0.5 / dist;
        gl_PointSize = clamp(px * uSizeScale * uPixelRatio, 1.1 * uPixelRatio, 4.0 * uPixelRatio);

        float nearCut = smoothstep(20000000.0, 105000000.0, dist);
        float farCut = 1.0 - 0.20 * smoothstep(38000000000.0, 90000000000.0, dist);
        float innerR = length(position);
        float isInnerCore = 1.0 - smoothstep(620000000.0, 1300000000.0, innerR);
        float centerEq = mix(1.0, 0.44, smoothstep(1200000000.0, 3800000000.0, dist) * isInnerCore);
        vColor = aColor;
        vAlpha = aAlpha * nearCut * farCut * centerEq;
        gl_Position = projectionMatrix * mvPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uBrightness;
      uniform float uLayerAlpha;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        #include <logdepthbuf_fragment>
        if (uLayerAlpha <= 0.002) discard;

        vec2 c = gl_PointCoord - vec2(0.5);
        float r = length(c) * 2.0;
        if (r > 1.0) discard;

        float core = exp(-r * r * 5.2);
        float halo = exp(-r * r * 1.8) * 0.35;
        float glow = (core + halo) * (1.0 - smoothstep(0.08, 1.0, r));
        float bright = mix(0.65, 1.68, clamp(uBrightness, 0.0, 1.4));
        float alpha = clamp(glow * vAlpha * uLayerAlpha * bright, 0.0, 1.0);
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(vColor * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function createCosmicWispTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(88421);

  ctx.clearRect(0, 0, S, S);
  // Layered organic soft filament puffs (zero hard edges)
  for (let k = 0; k < 28; k++) {
    const cx = S * (0.28 + rnd() * 0.44);
    const cy = S * (0.28 + rnd() * 0.44);
    const rx = S * (0.14 + rnd() * 0.24);
    const ry = rx * (0.38 + rnd() * 0.45);
    const ang = rnd() * Math.PI * 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    const peak = 0.08 + rnd() * 0.14;
    g.addColorStop(0.0, `rgba(255, 255, 255, ${peak.toFixed(3)})`);
    g.addColorStop(0.45, `rgba(225, 235, 255, ${(peak * 0.48).toFixed(3)})`);
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCosmicWebPuffShader(wispTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uWispMap: { value: wispTex },
      uBrightness: { value: 0.72 },
      uSizeScale: { value: 1.0 },
      uLayerAlpha: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 aCenter;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aSeed;
      attribute float aElong;

      uniform float uSizeScale;
      uniform float uLayerAlpha;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        if (uLayerAlpha <= 0.002) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vUv = vec2(0.0);
          vColor = vec3(0.0);
          vAlpha = 0.0;
          return;
        }
        float dist = length(cameraPosition - aCenter);
        float nearFade = smoothstep(32000000.0, 160000000.0, dist);
        float farFade = 1.0 - smoothstep(32000000000.0, 62000000000.0, dist);
        float innerR = length(aCenter);
        float isInnerCore = 1.0 - smoothstep(620000000.0, 1300000000.0, innerR);
        float centerEq = mix(1.0, 0.36, smoothstep(1200000000.0, 3800000000.0, dist) * isInnerCore);
        float effAlpha = aAlpha * nearFade * farFade * centerEq;
        if (dist > 64000000000.0 || effAlpha * uLayerAlpha < 0.003) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vUv = vec2(0.0);
          vColor = vec3(0.0);
          vAlpha = 0.0;
          return;
        }
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float effSize = clamp(aSize * uSizeScale, dist * 0.007, dist * 0.16);

        float ang = aSeed * 6.2831853;
        float ca = cos(ang);
        float sa = sin(ang);
        vec2 stretched = vec2(position.x, position.y / max(1.0, aElong * 0.72));
        vec2 rot = vec2(stretched.x * ca - stretched.y * sa, stretched.x * sa + stretched.y * ca) * effSize;

        vec3 worldPos = aCenter + camRight * rot.x + camUp * rot.y;

        vUv = uv;
        vColor = aColor;
        vAlpha = effAlpha;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uWispMap;
      uniform float uBrightness;
      uniform float uLayerAlpha;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        #include <logdepthbuf_fragment>
        if (uLayerAlpha <= 0.002) discard;

        vec2 c = vUv - vec2(0.5);
        float r = length(c) * 2.0;
        if (r > 1.0) discard;

        float wisp = texture2D(uWispMap, vUv).r;
        float env = 1.0 - smoothstep(0.14, 1.0, r);
        float bright = mix(0.66, 1.65, clamp(uBrightness, 0.0, 1.4));
        float alpha = clamp(wisp * env * vAlpha * uLayerAlpha * bright * 1.65, 0.0, 0.52);
        if (alpha < 0.003) discard;
        vec3 tint = mix(vColor * vec3(0.78, 0.84, 1.08), min(vec3(1.0), vColor * 1.18), wisp);
        gl_FragColor = vec4(tint * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function createCmbMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCmbMap: { value: null },
      uHasTex: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uOutsideMix: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uCmbMap;
      uniform float uHasTex;
      uniform float uOpacity;
      uniform float uOutsideMix;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        #include <logdepthbuf_fragment>
        if (uOpacity <= 0.004 || uHasTex < 0.5) discard;

        vec3 tex = texture2D(uCmbMap, vec2(1.0 - vUv.x, vUv.y)).rgb;
        float ndotv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
        float rim = pow(clamp(1.0 - ndotv, 0.0, 1.0), 2.4);
        float frontCull = gl_FrontFacing ? 1.0 : mix(1.0, 0.30, uOutsideMix);

        vec3 rimGlow = vec3(1.0, 0.62, 0.25) * rim * uOutsideMix * 0.92;
        vec3 col = tex * (0.95 + 0.35 * uOutsideMix) + rimGlow;
        float alpha = clamp(uOpacity * frontCull * (0.86 + 0.28 * rim * uOutsideMix), 0.0, 0.94);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

function createDeepFieldAtlasShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: null },
      uHasTex: { value: 0.0 },
      uLayerAlpha: { value: 0.0 },
      uBrightness: { value: 0.72 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 aCenter;
      attribute float aSize;
      attribute vec2 aTile;
      attribute float aSpin;
      attribute float aAspect;
      attribute vec3 aTint;

      varying vec2 vUv;
      varying vec2 vTile;
      varying vec3 vTint;
      varying float vDistFade;

      void main() {
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

        float dist = length(cameraPosition - aCenter);
        float maxWorld = dist * 0.072;
        float minWorld = dist * 0.0075;
        float effSize = clamp(aSize, minWorld, maxWorld);

        float cs = cos(aSpin);
        float sn = sin(aSpin);
        vec2 loc = vec2(position.x, position.y * aAspect);
        vec2 rot = vec2(loc.x * cs - loc.y * sn, loc.x * sn + loc.y * cs) * effSize;

        vec3 worldPos = aCenter + camRight * rot.x + camUp * rot.y;
        float nearFade = smoothstep(48000000.0, 115000000.0, dist);
        float farFade = 1.0 - smoothstep(2800000000.0, 6800000000.0, dist);

        vUv = uv;
        vTile = aTile;
        vTint = aTint;
        vDistFade = nearFade * farFade;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uAtlas;
      uniform float uHasTex;
      uniform float uLayerAlpha;
      uniform float uBrightness;

      varying vec2 vUv;
      varying vec2 vTile;
      varying vec3 vTint;
      varying float vDistFade;

      void main() {
        #include <logdepthbuf_fragment>
        if (uHasTex < 0.5 || uLayerAlpha <= 0.002 || vDistFade <= 0.004) discard;

        vec2 centered = (vUv - 0.5) * 2.0;
        float r = length(centered);
        if (r > 0.98) discard;

        vec2 tileUv = clamp(vUv, 0.025, 0.975);
        float flippedRow = 3.0 - vTile.y;
        vec2 atlasUv = vec2((vTile.x + tileUv.x) * 0.25, (flippedRow + tileUv.y) * 0.25);

        vec3 tex = texture2D(uAtlas, atlasUv).rgb * vTint;
        float luma = dot(tex, vec3(0.2126, 0.7152, 0.0722));
        float maxC = max(tex.r, max(tex.g, tex.b));
        float minC = min(tex.r, min(tex.g, tex.b));
        float signal = max(luma, (maxC - minC) * 0.92);
        float bgKey = smoothstep(0.055, 0.24, signal);
        float radialMask = pow(1.0 - smoothstep(0.25, 0.98, r), 1.15);

        float bright = mix(0.62, 1.38, clamp(uBrightness, 0.0, 1.4));
        float alpha = clamp(bgKey * radialMask * uLayerAlpha * vDistFade * bright * 0.94, 0.0, 1.0);
        if (alpha < 0.005) discard;

        gl_FragColor = vec4(tex * (alpha * 1.12), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

export class CosmicWebScene {
  public readonly root = new THREE.Group();
  public readonly mapGroup = new THREE.Group();

  private readonly mat2mrs = create2mrsShader();
  private readonly webStarMat = createCosmicWebStarShader();
  private webPuffMat: THREE.ShaderMaterial | null = null;
  private readonly cmbMat = createCmbMaterial();
  private readonly deepFieldMat = createDeepFieldAtlasShader();
  private cmbMesh: THREE.Mesh | null = null;
  private webFilamentPositions: Float32Array = new Float32Array(0);

  private deepFieldMesh: THREE.Mesh | null = null;
  private romanDeepMat: THREE.ShaderMaterial | null = null;
  private romanDeepMesh: THREE.Mesh | null = null;
  private romanDeepRequested = false;
  private romanDeepTexFade = 0;
  private points2mrs: THREE.Points | null = null;
  private webStars: THREE.Points | null = null;
  private webPuffs: THREE.Mesh | null = null;
  private maxPuffCount = 0;
  private visible = true;
  private gridVisible = true;
  private brightnessVal = 0.72;
  private initialized = false;

  constructor() {
    this.root.name = 'CosmicWebScene';
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    // 1. Procedural 3D Cosmic Web / Foam (72k galaxies + 12k filament glow puffs + map spines)
    const webData = generateCosmicWebGeometry(202612);
    this.webFilamentPositions = webData.galaxyPositions;

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(webData.galaxyPositions, 3));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(webData.galaxyColors, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(webData.galaxySizes, 1));
    starGeo.setAttribute('aAlpha', new THREE.BufferAttribute(webData.galaxyAlphas, 1));
    const webStars = new THREE.Points(starGeo, this.webStarMat);
    webStars.frustumCulled = false;
    webStars.visible = false;
    webStars.renderOrder = 2;
    this.webStars = webStars;

    const basePlane = new THREE.PlaneGeometry(1, 1);
    const puffGeo = new THREE.InstancedBufferGeometry();
    puffGeo.index = basePlane.index;
    puffGeo.attributes.position = basePlane.attributes.position;
    puffGeo.attributes.uv = basePlane.attributes.uv;
    this.maxPuffCount = webData.puffAlphas.length;
    puffGeo.instanceCount = this.maxPuffCount;
    puffGeo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(webData.puffPositions, 3));
    puffGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(webData.puffColors, 3));
    puffGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(webData.puffSizes, 1));
    puffGeo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(webData.puffAlphas, 1));
    puffGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(webData.puffSeeds, 1));
    puffGeo.setAttribute('aElong', new THREE.InstancedBufferAttribute(webData.puffElongs, 1));
    this.webPuffMat = createCosmicWebPuffShader(createCosmicWispTexture());
    this.webPuffMat.uniforms.uBrightness.value = this.brightnessVal;
    const webPuffs = new THREE.Mesh(puffGeo, this.webPuffMat);
    webPuffs.frustumCulled = false;
    webPuffs.visible = false;
    webPuffs.renderOrder = 1;
    this.webPuffs = webPuffs;

    this.root.add(webPuffs, webStars);

    // 2. Macro-Scale Cosmic Grid & Filament Spine Lines
    this.buildCosmicMap(webData.skeletonPositions);
    this.root.add(this.mapGroup);

    // 3. ESA Planck SMICA CMB Observable Universe Horizon Sphere (46.5 Mrd. Lj)
    const cmbGeo = new THREE.SphereGeometry(OBSERVABLE_UNIVERSE_RADIUS_LY, 72, 36);
    cmbGeo.scale(-1, 1, 1);
    this.cmbMesh = new THREE.Mesh(cmbGeo, this.cmbMat);
    this.cmbMesh.setRotationFromMatrix(getGalacticToSceneMatrix());
    this.cmbMesh.frustumCulled = false;
    this.cmbMesh.renderOrder = -2;
    this.cmbMesh.visible = false;
    this.root.add(this.cmbMesh);

    void textureCache.load('/textures/galaxies/planck-cmb.jpg', { srgb: true, wrapS: THREE.RepeatWrapping }, (tex) => {
      this.cmbMat.uniforms.uCmbMap.value = tex;
      this.cmbMat.uniforms.uHasTex.value = 1.0;
    });
    void textureCache.load('/textures/galaxies/deepfield-atlas.jpg', { srgb: true, anisotropy: 4 }, (tex) => {
      this.deepFieldMat.uniforms.uAtlas.value = tex;
      this.deepFieldMat.uniforms.uHasTex.value = 1.0;
    });

    // 4. Async load of 43,486 real 2MRS galaxies + Deep-Field galaxy atlas billboards
    void this.load2mrsCatalog();
  }

  private async load2mrsCatalog(): Promise<void> {
    let raw: Float32Array | null = null;
    try {
      const res = await fetch('/data/galaxies-2mrs.bin');
      if (res.ok) {
        const buf = await res.arrayBuffer();
        raw = new Float32Array(buf);
        const stride = 6;
        const count = Math.floor(raw.length / stride);
        if (count > 0) {
          const positions = new Float32Array(count * 3);
          const lums = new Float32Array(count);
          const ratios = new Float32Array(count);
          const morphs = new Float32Array(count);
          const seeds = new Float32Array(count);

          for (let i = 0; i < count; i++) {
            const b = i * stride;
            positions[i * 3] = raw[b];
            positions[i * 3 + 1] = raw[b + 1];
            positions[i * 3 + 2] = raw[b + 2];
            lums[i] = raw[b + 3];
            ratios[i] = raw[b + 4];
            morphs[i] = raw[b + 5];
            seeds[i] = ((i * 2654435761) >>> 0) / 4294967296;
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
          geo.setAttribute('aLum', new THREE.BufferAttribute(lums, 1));
          geo.setAttribute('aAxisRatio', new THREE.BufferAttribute(ratios, 1));
          geo.setAttribute('aMorph', new THREE.BufferAttribute(morphs, 1));
          geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

          this.points2mrs = new THREE.Points(geo, this.mat2mrs);
          this.points2mrs.frustumCulled = false;
          this.points2mrs.renderOrder = 3;
          this.root.add(this.points2mrs);
        }
      }
    } catch (err) {
      console.warn('Fehler beim Laden des 2MRS-Galaxienkatalogs:', err);
    }
    this.buildDeepFieldInstances(raw);
  }

  private buildDeepFieldInstances(raw2mrs: Float32Array | null): void {
    if (this.deepFieldMesh) return;
    const TOTAL = 2200;
    const LAYER1_MAX = 16;
    const LAYER2_TARGET = 1150;
    const rnd = makeRandom(77319);

    const centers = new Float32Array(TOTAL * 3);
    const sizes = new Float32Array(TOTAL);
    const tiles = new Float32Array(TOTAL * 2);
    const spins = new Float32Array(TOTAL);
    const aspects = new Float32Array(TOTAL);
    const tints = new Float32Array(TOTAL * 3);

    let n = 0;

    const pushBillboard = (
      x: number,
      y: number,
      z: number,
      size: number,
      tileIdx: number
    ) => {
      if (n >= TOTAL) return;
      centers[n * 3] = x;
      centers[n * 3 + 1] = y;
      centers[n * 3 + 2] = z;
      sizes[n] = size;
      tiles[n * 2] = tileIdx % 4;
      tiles[n * 2 + 1] = Math.floor(tileIdx / 4);
      spins[n] = rnd() * Math.PI * 2;
      aspects[n] = 0.76 + rnd() * 0.24;
      tints[n * 3] = 0.92 + rnd() * 0.14;
      tints[n * 3 + 1] = 0.94 + rnd() * 0.1;
      tints[n * 3 + 2] = 0.96 + (rnd() - 0.5) * 0.12;
      n++;
    };

    const pickMorphTile = (morph: number): number => {
      if (morph < 0.35) return 12 + Math.floor(rnd() * 4);
      if (morph < 0.55) return 8 + Math.floor(rnd() * 4);
      return Math.floor(rnd() * 8);
    };

    const layer1Candidates: Array<{ idx: number; score: number }> = [];
    const layer2Candidates: Array<{ idx: number; score: number }> = [];

    if (raw2mrs && raw2mrs.length >= 6) {
      const stride = 6;
      const count = Math.floor(raw2mrs.length / stride);
      for (let i = 0; i < count; i++) {
        const b = i * stride;
        const x = raw2mrs[b];
        const y = raw2mrs[b + 1];
        const z = raw2mrs[b + 2];
        const lum = raw2mrs[b + 3];
        const d = Math.hypot(x, y, z);
        if (d >= 90_000_000 && d < 185_000_000) {
          layer1Candidates.push({ idx: i, score: lum * (0.65 + 0.5 * rnd()) });
        } else if (d >= 185_000_000 && d <= 560_000_000) {
          layer2Candidates.push({ idx: i, score: lum * (0.65 + 0.5 * rnd()) });
        }
      }
      layer1Candidates.sort((a, b) => b.score - a.score);
      layer2Candidates.sort((a, b) => b.score - a.score);

      // Layer 1 (90M -> 185M Lj): ultra-sparse foreground (only 16 across whole 360° sky -> <= 1-2 in FoV)
      const pickedL1: Array<{ x: number; y: number; z: number }> = [];
      for (let k = 0; k < layer1Candidates.length && n < LAYER1_MAX; k++) {
        const b = layer1Candidates[k].idx * stride;
        const x = raw2mrs[b];
        const y = raw2mrs[b + 1];
        const z = raw2mrs[b + 2];
        const tooClose = pickedL1.some(
          (p) => Math.hypot(p.x - x, p.y - y, p.z - z) < 55_000_000
        );
        if (tooClose) continue;
        pickedL1.push({ x, y, z });
        pushBillboard(
          x + (rnd() - 0.5) * 4_000_000,
          y + (rnd() - 0.5) * 4_000_000,
          z + (rnd() - 0.5) * 4_000_000,
          3_800_000 + rnd() * 2_400_000,
          pickMorphTile(raw2mrs[b + 5])
        );
      }

      // Layer 2 (185M -> 560M Lj): compact real 2MRS Hubble-Deep-Field galaxies
      const l2Cap = Math.min(n + 820, n + layer2Candidates.length, LAYER1_MAX + LAYER2_TARGET);
      for (let k = 0; k < layer2Candidates.length && n < l2Cap; k++) {
        const b = layer2Candidates[k].idx * stride;
        const lumWeight = Math.min(1.28, Math.max(0.72, raw2mrs[b + 3] * 0.68));
        pushBillboard(
          raw2mrs[b] + (rnd() - 0.5) * 6_000_000,
          raw2mrs[b + 1] + (rnd() - 0.5) * 6_000_000,
          raw2mrs[b + 2] + (rnd() - 0.5) * 6_000_000,
          (4_400_000 + rnd() * 4_600_000) * lumWeight,
          pickMorphTile(raw2mrs[b + 5])
        );
      }
    }

    // Backfill Layer 1 if 2MRS was absent or yielded fewer than LAYER1_MAX spaced foreground galaxies
    while (n < LAYER1_MAX) {
      const th = rnd() * Math.PI * 2;
      const cs = 2 * rnd() - 1;
      const sn = Math.sqrt(Math.max(0, 1 - cs * cs));
      const rad = 95_000_000 + rnd() * 85_000_000;
      pushBillboard(
        sn * Math.cos(th) * rad,
        cs * rad,
        sn * Math.sin(th) * rad,
        3_800_000 + rnd() * 2_400_000,
        Math.floor(rnd() * 16)
      );
    }

    // Backfill Layer 2 with spherical 360° fill across 185M -> 560M Lj
    const layer2End = LAYER1_MAX + LAYER2_TARGET;
    while (n < layer2End) {
      const th = rnd() * Math.PI * 2;
      const cs = 2 * rnd() - 1;
      const sn = Math.sqrt(Math.max(0, 1 - cs * cs));
      const rad = 185_000_000 + Math.pow(rnd(), 0.85) * 375_000_000;
      pushBillboard(
        sn * Math.cos(th) * rad,
        cs * rad,
        sn * Math.sin(th) * rad,
        4_400_000 + rnd() * 4_600_000,
        Math.floor(rnd() * 16)
      );
    }

    // Layer 3 (560M -> 2.6B Lj): companion galaxy photos embedded directly along Cosmic Web filaments
    const webPos = this.webFilamentPositions;
    const webCount = Math.floor(webPos.length / 3);
    const webIndices: number[] = [];
    for (let i = 0; i < webCount; i++) {
      const x = webPos[i * 3];
      const y = webPos[i * 3 + 1];
      const z = webPos[i * 3 + 2];
      const rad = Math.hypot(x, y, z);
      if (rad >= 560_000_000 && rad <= 2_600_000_000) {
        webIndices.push(i);
      }
    }
    const needL3 = TOTAL - n;
    if (webIndices.length > 0) {
      const step = Math.max(1, Math.floor(webIndices.length / needL3));
      for (let cursor = Math.floor(rnd() * step); cursor < webIndices.length && n < TOTAL; cursor += step) {
        const idx = webIndices[cursor];
        const x = webPos[idx * 3];
        const y = webPos[idx * 3 + 1];
        const z = webPos[idx * 3 + 2];
        const rad = Math.hypot(x, y, z);
        pushBillboard(
          x + (rnd() - 0.5) * 18_000_000,
          y + (rnd() - 0.5) * 18_000_000,
          z + (rnd() - 0.5) * 18_000_000,
          Math.min(34_000_000, rad * (0.01 + rnd() * 0.008)),
          Math.floor(rnd() * 16)
        );
      }
    }
    while (n < TOTAL) {
      const th = rnd() * Math.PI * 2;
      const cs = 2 * rnd() - 1;
      const sn = Math.sqrt(Math.max(0, 1 - cs * cs));
      const rad = 560_000_000 + rnd() * 2_040_000_000;
      pushBillboard(
        sn * Math.cos(th) * rad,
        cs * rad,
        sn * Math.sin(th) * rad,
        Math.min(34_000_000, rad * (0.01 + rnd() * 0.008)),
        Math.floor(rnd() * 16)
      );
    }

    const basePlane = new THREE.PlaneGeometry(1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = basePlane.index;
    instGeo.attributes.position = basePlane.attributes.position;
    instGeo.attributes.uv = basePlane.attributes.uv;
    instGeo.instanceCount = TOTAL;

    instGeo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(centers, 3));
    instGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1));
    instGeo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tiles, 2));
    instGeo.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spins, 1));
    instGeo.setAttribute('aAspect', new THREE.InstancedBufferAttribute(aspects, 1));
    instGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));

    this.deepFieldMesh = new THREE.Mesh(instGeo, this.deepFieldMat);
    this.deepFieldMesh.frustumCulled = false;
    this.deepFieldMesh.renderOrder = 3;
    this.deepFieldMesh.visible = false;
    this.root.add(this.deepFieldMesh);

    this.romanDeepMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: null },
        uHasTex: { value: 0.0 },
        uOpacity: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uHasTex;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          if (uHasTex < 0.5 || uOpacity < 0.004) discard;
          float r = length(vUv - 0.5) * 2.0;
          float mask = 1.0 - smoothstep(0.42, 0.98, r);
          if (mask < 0.004) discard;
          vec3 col = texture2D(uMap, vUv).rgb;
          gl_FragColor = vec4(col * mask, mask * uOpacity);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.romanDeepMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(460_000_000, 390_000_000),
      this.romanDeepMat
    );
    this.romanDeepMesh.frustumCulled = false;
    this.romanDeepMesh.renderOrder = 2;
    this.romanDeepMesh.visible = false;
    this.root.add(this.romanDeepMesh);
  }

  private buildCosmicMap(skeletonPositions: Float32Array): void {
    this.mapGroup.name = 'CosmicWebMapRings';
    const ringRadii = [
      200_000_000,
      500_000_000,
      1_000_000_000,
      5_000_000_000,
      20_000_000_000,
      OBSERVABLE_UNIVERSE_RADIUS_LY,
    ];
    const segs = 128;

    for (const r of ringRadii) {
      const pts = new Float32Array((segs + 1) * 3);
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts[i * 3] = Math.cos(a) * r;
        pts[i * 3 + 2] = Math.sin(a) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const isHorizon = r === OBSERVABLE_UNIVERSE_RADIUS_LY;
      const mat = new THREE.LineBasicMaterial({
        color: isHorizon ? 0xffae58 : r >= 1_000_000_000 ? 0x6ea4ff : 0x5282d6,
        transparent: true,
        opacity: isHorizon ? 0.24 : 0.16,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      this.mapGroup.add(line);
    }

    if (skeletonPositions.length >= 6) {
      const spineGeo = new THREE.BufferGeometry();
      spineGeo.setAttribute('position', new THREE.BufferAttribute(skeletonPositions, 3));
      const spine = new THREE.LineSegments(
        spineGeo,
        new THREE.LineBasicMaterial({
          color: 0x4b74c8,
          transparent: true,
          opacity: 0.08,
          depthWrite: false,
        })
      );
      spine.frustumCulled = false;
      this.mapGroup.add(spine);
    }
  }

  public setVisible(v: boolean): void {
    this.visible = v;
    this.root.visible = v;
  }

  public prewarmHeroAssets(): void {
    this.ensureInitialized();
    textureCache.load('/textures/galaxies/planck-cmb.jpg', { srgb: true, wrapS: THREE.RepeatWrapping });
    textureCache.load('/textures/galaxies/deepfield-atlas.jpg', { srgb: true, anisotropy: 4 });
    if (!this.romanDeepRequested) {
      this.romanDeepRequested = true;
      void textureCache.load('/textures/hero/roman_abell3128_2026.jpg', { srgb: true, anisotropy: 4 }, (tex) => {
        if (this.romanDeepMat) {
          this.romanDeepMat.uniforms.uMap.value = tex;
          this.romanDeepMat.uniforms.uHasTex.value = 1.0;
        }
      });
    }
  }

  public setGridVisible(v: boolean): void {
    this.gridVisible = v;
  }

  public setBrightness(val: number): void {
    this.brightnessVal = val;
    this.mat2mrs.uniforms.uBrightness.value = val;
    this.webStarMat.uniforms.uBrightness.value = val;
    if (this.webPuffMat) this.webPuffMat.uniforms.uBrightness.value = val;
    this.deepFieldMat.uniforms.uBrightness.value = val;
  }

  public setXrMode(inXr: boolean): void {
    const pr = inXr ? 1.0 : Math.min(window.devicePixelRatio || 1, 2);
    const scale = inXr ? 1.3 : 1.0;
    this.mat2mrs.uniforms.uPixelRatio.value = pr;
    this.mat2mrs.uniforms.uSizeScale.value = scale;
    this.webStarMat.uniforms.uPixelRatio.value = pr;
    this.webStarMat.uniforms.uSizeScale.value = scale;
    if (this.webPuffMat) this.webPuffMat.uniforms.uSizeScale.value = scale;
    if (this.webPuffs) {
      (this.webPuffs.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.min(
        this.maxPuffCount,
        inXr ? 6400 : this.maxPuffCount
      );
    }
  }

  public update(cameraWorldPos: THREE.Vector3, viewportHeight = 1080): void {
    const distOrigin = cameraWorldPos.length();
    const showWebRoot = this.visible && distOrigin > 8_000_000;
    this.root.visible = showWebRoot;
    if (!showWebRoot) return;
    if (!this.initialized) this.ensureInitialized();

    this.mat2mrs.uniforms.uViewportHeight.value = viewportHeight;
    this.webStarMat.uniforms.uViewportHeight.value = viewportHeight;

    // 1. Real 2MRS all-sky galaxies fade in smoothly around 12M -> 55M Lj and taper off past 1.1B -> 3.6B Lj so Cosmic Web stays balanced
    const alpha2mrs =
      smoothstep(12_000_000, 55_000_000, distOrigin) *
      (1.0 - smoothstep(1_100_000_000, 3_600_000_000, distOrigin));
    this.mat2mrs.uniforms.uLayerAlpha.value = alpha2mrs;
    if (this.points2mrs) {
      this.points2mrs.visible = alpha2mrs > 0.004 && distOrigin < 4_200_000_000;
    }

    // 1b. Hubble Deep-Field real spiral/elliptical photo billboards (gentle entry ~108M, lingers into Cosmic Foam ~3.8B+)
    const deepFieldAlpha =
      smoothstep(58_000_000, 165_000_000, distOrigin) *
      (1.0 - smoothstep(2_400_000_000, 5_600_000_000, distOrigin));
    this.deepFieldMat.uniforms.uLayerAlpha.value = deepFieldAlpha;
    if (this.deepFieldMesh) {
      this.deepFieldMesh.visible = deepFieldAlpha > 0.004;
    }
    if (deepFieldAlpha > 0.05 && !this.romanDeepRequested) {
      this.romanDeepRequested = true;
      void textureCache.load('/textures/hero/roman_abell3128_2026.jpg', { srgb: true, anisotropy: 4 }, (tex) => {
        if (this.romanDeepMat) {
          this.romanDeepMat.uniforms.uMap.value = tex;
          this.romanDeepMat.uniforms.uHasTex.value = 1.0;
        }
      });
    }
    if (this.romanDeepMesh && this.romanDeepMat) {
      if (this.romanDeepMat.uniforms.uHasTex.value > 0.5 && this.romanDeepTexFade < 1) {
        this.romanDeepTexFade = Math.min(1, this.romanDeepTexFade + 0.05);
      }
      const romanDeepVis = deepFieldAlpha * (1.0 - smoothstep(550_000_000, 1_400_000_000, distOrigin));
      this.romanDeepMesh.visible = romanDeepVis > 0.008;
      if (this.romanDeepMesh.visible) {
        this.romanDeepMesh.position
          .copy(cameraWorldPos)
          .normalize()
          .multiplyScalar(-210_000_000);
        this.romanDeepMesh.lookAt(cameraWorldPos);
        this.romanDeepMat.uniforms.uOpacity.value = romanDeepVis * 0.36 * this.romanDeepTexFade;
      }
    }

    // 2. Cosmic Web galaxies & wispy filament/supercluster nebulae fade in smoothly across Galaxienmeer -> Laniakea -> Cosmic Foam
    const webStarAlpha = smoothstep(105_000_000, 360_000_000, distOrigin);
    const webPuffAlpha =
      smoothstep(125_000_000, 440_000_000, distOrigin) *
      (1.0 - 0.45 * smoothstep(24_000_000_000, 60_000_000_000, distOrigin));
    this.webStarMat.uniforms.uLayerAlpha.value = webStarAlpha;
    if (this.webStars) this.webStars.visible = webStarAlpha > 0.004;
    if (this.webPuffMat) this.webPuffMat.uniforms.uLayerAlpha.value = webPuffAlpha;
    if (this.webPuffs) this.webPuffs.visible = webPuffAlpha > 0.004;

    // 3. Cosmic scale rings & filament spines
    this.mapGroup.visible = this.gridVisible && distOrigin > 100_000_000;

    // 4. ESA Planck CMB Horizon Sphere (46.5 Mrd. Lj)
    const brightBoost = 0.65 + 0.35 * Math.min(1.4, this.brightnessVal);
    const cmbOpacity = smoothstep(4_500_000_000, 24_000_000_000, distOrigin) * 0.86 * brightBoost;
    const outsideMix = smoothstep(
      OBSERVABLE_UNIVERSE_RADIUS_LY * 0.92,
      OBSERVABLE_UNIVERSE_RADIUS_LY * 1.18,
      distOrigin
    );
    this.cmbMat.uniforms.uOpacity.value = cmbOpacity;
    this.cmbMat.uniforms.uOutsideMix.value = outsideMix;
    if (this.cmbMesh) this.cmbMesh.visible = cmbOpacity > 0.005;
  }
}
