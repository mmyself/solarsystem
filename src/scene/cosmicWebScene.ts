import * as THREE from 'three';
import { MeshBasicNodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  atan,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  cos,
  dot,
  exp,
  float,
  frontFacing,
  instancedBufferAttribute,
  length,
  log,
  max,
  min,
  mix,
  modelViewMatrix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  attachUniforms,
  createInstancedSpriteCloud,
  createPixelScaledSpriteScale,
  createSwappableTextureNode,
  type TslMaterialWithUniforms,
} from '../shaders/tslHelpers.ts';
import { getGalacticToSceneMatrix } from '../astronomy/ephemeris.ts';
import { textureCache } from '../core/textureCache.ts';
import {
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  generateCosmicWebGeometry,
} from './cosmicWebMath.ts';
import { makeRandom } from './proceduralTextures.ts';

function jsSmoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

type Shared2mrsUniforms = {
  uViewportHeight: any;
  uPixelRatio: any;
  uBrightness: any;
  uSizeScale: any;
  uLayerAlpha: any;
};

function create2mrsCloud(
  positions: Float32Array,
  lums: Float32Array,
  ratios: Float32Array,
  morphs: Float32Array,
  seeds: Float32Array,
  sharedUniforms: Shared2mrsUniforms
): THREE.Sprite {
  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3), 'vec3') as any;
  const aLum = instancedBufferAttribute(new THREE.InstancedBufferAttribute(lums, 1), 'float') as any;
  const aAxisRatio = instancedBufferAttribute(new THREE.InstancedBufferAttribute(ratios, 1), 'float') as any;
  const aMorph = instancedBufferAttribute(new THREE.InstancedBufferAttribute(morphs, 1), 'float') as any;
  const aSeed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 1), 'float') as any;

  const { uViewportHeight, uPixelRatio, uBrightness, uSizeScale, uLayerAlpha } = sharedUniforms;

  const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
  const dist = max(mvPos.z.negate(), float(1.0));
  const projY = (cameraProjectionMatrix as any).element(1).element(1);
  const pxRaw = aLum.mul(240000.0).mul(projY).mul(uViewportHeight).mul(0.5).div(dist);
  const px = clamp(pxRaw.mul(uSizeScale), 1.5, 26.0);
  const farAtten = float(1.0).sub(smoothstep(900000000.0, 9000000000.0, dist).mul(0.55));
  const ang = aSeed.mul(6.2831853);
  const ca = cos(ang);
  const sa = sin(ang);

  const baseMat = new SpriteNodeMaterial({
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  baseMat.positionNode = aPos;
  baseMat.scaleNode = createPixelScaledSpriteScale(px.mul(uPixelRatio));

  const outNode = Fn(() => {
    If(uLayerAlpha.lessThanEqual(0.002), () => {
      Discard();
    });
    const c = uv().sub(vec2(0.5));
    const rot = vec2(c.x.mul(ca).sub(c.y.mul(sa)), c.x.mul(sa).add(c.y.mul(ca)));
    const pe = vec2(rot.x, rot.y.div(max(float(0.26), aAxisRatio)));
    const r = length(pe).mul(2.0);
    If(r.greaterThan(1.0), () => {
      Discard();
    });

    const detailMix = smoothstep(3.0, 9.5, px);
    const core = exp(r.mul(r).mul(-14.0));
    const softDisk = exp(r.mul(r).mul(-3.4)).mul(0.42);

    const isSpiral = smoothstep(0.32, 0.56, aMorph);
    const phi = atan(pe.y, pe.x).add(log(max(float(0.06), r)).mul(float(2.6).add(aMorph.mul(1.4))));
    const armWave = float(0.5).add(cos(phi.mul(2.0).add(aSeed.mul(19.0))).mul(0.5));
    const spiralArms = pow(armWave, 1.85).mul(exp(r.mul(-2.15))).mul(smoothstep(0.05, 0.24, r));
    const spiralProfile = core.mul(0.92).add(softDisk.mul(0.72)).add(spiralArms.mul(float(0.18).add(detailMix.mul(0.52))));

    const ellProfile = exp(pow(r, 0.72).mul(-2.85)).mul(0.72).add(core.mul(0.85));
    const intensity = mix(ellProfile, spiralProfile, isSpiral).mul(float(1.0).sub(smoothstep(0.14, 1.0, r)));

    const coreGold = vec3(1.0, 0.86, 0.64);
    const ellAmber = vec3(1.0, 0.76, 0.46);
    const spiralBlue = vec3(0.56, 0.78, 1.0);
    const galaxyCol = mix(
      mix(coreGold, ellAmber, smoothstep(0.12, 0.65, r)),
      mix(coreGold, spiralBlue, smoothstep(0.08, 0.52, r)),
      isSpiral
    );

    const bright = mix(float(0.68), float(1.65), clamp(uBrightness, 0.0, 1.4));
    const alpha = clamp(intensity.mul(uLayerAlpha).mul(farAtten).mul(bright).mul(mix(float(0.66), float(0.96), detailMix)), 0.0, 1.0);
    If(alpha.lessThan(0.004), () => {
      Discard();
    });
    return vec4(galaxyCol.mul(alpha) as any, alpha as any);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  return createInstancedSpriteCloud(lums.length, baseMat);
}

function createCosmicWebStarCloud(
  positions: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
  alphas: Float32Array,
  sharedUniforms: Shared2mrsUniforms
): THREE.Sprite {
  const aPos = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3), 'vec3') as any;
  const aColor = instancedBufferAttribute(new THREE.InstancedBufferAttribute(colors, 3), 'vec3') as any;
  const aSize = instancedBufferAttribute(new THREE.InstancedBufferAttribute(sizes, 1), 'float') as any;
  const aAlpha = instancedBufferAttribute(new THREE.InstancedBufferAttribute(alphas, 1), 'float') as any;

  const { uViewportHeight, uPixelRatio, uBrightness, uSizeScale, uLayerAlpha } = sharedUniforms;

  const mvPos = modelViewMatrix.mul(vec4(aPos, 1.0));
  const dist = max(mvPos.z.negate(), float(1.0));
  const projY = (cameraProjectionMatrix as any).element(1).element(1);
  const px = aSize.mul(projY).mul(uViewportHeight).mul(0.5).div(dist);
  const ptSize = clamp(px.mul(uSizeScale).mul(uPixelRatio), uPixelRatio.mul(1.1), uPixelRatio.mul(4.0));

  const nearCut = smoothstep(20000000.0, 105000000.0, dist);
  const farCut = float(1.0).sub(smoothstep(38000000000.0, 90000000000.0, dist).mul(0.20));
  const innerR = length(aPos);
  const isInnerCore = float(1.0).sub(smoothstep(620000000.0, 1300000000.0, innerR));
  const centerEq = mix(float(1.0), float(0.44), smoothstep(1200000000.0, 3800000000.0, dist).mul(isInnerCore));
  const vAlpha = aAlpha.mul(nearCut).mul(farCut).mul(centerEq);

  const baseMat = new SpriteNodeMaterial({
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  baseMat.positionNode = aPos;
  baseMat.scaleNode = createPixelScaledSpriteScale(ptSize);

  const outNode = Fn(() => {
    If(uLayerAlpha.lessThanEqual(0.002), () => {
      Discard();
    });
    const r = length(uv().sub(vec2(0.5))).mul(2.0);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const core = exp(r.mul(r).mul(-5.2));
    const halo = exp(r.mul(r).mul(-1.8)).mul(0.35);
    const glow = core.add(halo).mul(float(1.0).sub(smoothstep(0.08, 1.0, r)));
    const bright = mix(float(0.65), float(1.68), clamp(uBrightness, 0.0, 1.4));
    const alpha = clamp(glow.mul(vAlpha).mul(uLayerAlpha).mul(bright), 0.0, 1.0);
    If(alpha.lessThan(0.003), () => {
      Discard();
    });
    return vec4(aColor.mul(alpha), alpha);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  return createInstancedSpriteCloud(alphas.length, baseMat);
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

function createCosmicWebPuffMaterial(wispTex: THREE.Texture): TslMaterialWithUniforms<THREE.Material> {
  const uWispMap = texture(wispTex);
  const uBrightness = uniform(0.72);
  const uSizeScale = uniform(1.0);
  const uLayerAlpha = uniform(0.0);

  const aCenter = attribute('aCenter', 'vec3') as any;
  const aColor = attribute('aColor', 'vec3') as any;
  const aSize = attribute('aSize', 'float') as any;
  const aAlpha = attribute('aAlpha', 'float') as any;
  const aSeed = attribute('aSeed', 'float') as any;
  const aElong = attribute('aElong', 'float') as any;

  const dist = length(cameraPosition.sub(aCenter));
  const nearFade = smoothstep(32000000.0, 160000000.0, dist);
  const farFade = float(1.0).sub(smoothstep(32000000000.0, 62000000000.0, dist));
  const innerR = length(aCenter);
  const isInnerCore = float(1.0).sub(smoothstep(620000000.0, 1300000000.0, innerR));
  const centerEq = mix(float(1.0), float(0.36), smoothstep(1200000000.0, 3800000000.0, dist).mul(isInnerCore));
  const effAlpha = aAlpha.mul(nearFade).mul(farFade).mul(centerEq);

  const baseMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const vm = cameraViewMatrix as any;
  const camRight = vec3(vm.element(0).element(0), vm.element(1).element(0), vm.element(2).element(0));
  const camUp = vec3(vm.element(0).element(1), vm.element(1).element(1), vm.element(2).element(1));
  const effSize = clamp(aSize.mul(uSizeScale), dist.mul(0.007), dist.mul(0.16));
  const ang = aSeed.mul(6.2831853);
  const ca = cos(ang);
  const sa = sin(ang);
  const stretched = vec2(positionLocal.x, positionLocal.y.div(max(float(1.0), aElong.mul(0.72))));
  const rot = vec2(stretched.x.mul(ca).sub(stretched.y.mul(sa)), stretched.x.mul(sa).add(stretched.y.mul(ca))).mul(effSize);
  const worldPos = aCenter.add(camRight.mul(rot.x)).add(camUp.mul(rot.y));
  const hidden = uLayerAlpha.lessThanEqual(0.002).or(dist.greaterThan(64000000000.0)).or(effAlpha.mul(uLayerAlpha).lessThan(0.003));
  baseMat.vertexNode = select(hidden, vec4(2.0, 2.0, 2.0, 1.0), cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(worldPos, 1.0)));

  const outNode = Fn(() => {
    If(uLayerAlpha.lessThanEqual(0.002), () => {
      Discard();
    });
    const vUv = uv();
    const r = length(vUv.sub(vec2(0.5))).mul(2.0);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const wisp = uWispMap.sample(vUv).r;
    const env = float(1.0).sub(smoothstep(0.14, 1.0, r));
    const bright = mix(float(0.66), float(1.65), clamp(uBrightness, 0.0, 1.4));
    const alpha = clamp(wisp.mul(env).mul(effAlpha).mul(uLayerAlpha).mul(bright).mul(1.65), 0.0, 0.52);
    If(alpha.lessThan(0.003), () => {
      Discard();
    });
    const tint = mix(vec3(aColor).mul(vec3(0.78, 0.84, 1.08)), min(vec3(1.0), vec3(aColor).mul(1.18)), wisp);
    return vec4(tint.mul(alpha) as any, alpha as any);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  return attachUniforms(baseMat, {
    uWispMap,
    uBrightness,
    uSizeScale,
    uLayerAlpha,
  });
}

function createCmbMaterial(): TslMaterialWithUniforms<THREE.Material> {
  const uCmbMap = createSwappableTextureNode();
  const uHasTex = uniform(0.0);
  const uOpacity = uniform(0.0);
  const uOutsideMix = uniform(0.0);

  const baseMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    If(uOpacity.lessThanEqual(0.004).or(uHasTex.lessThan(0.5)), () => {
      Discard();
    });
    const vUv = uv();
    const tex = uCmbMap.sample(vec2(float(1.0).sub(vUv.x), vUv.y)).rgb;
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const ndotv = abs(dot(normalize(normalWorld), viewDir));
    const rim = pow(clamp(float(1.0).sub(ndotv), 0.0, 1.0), 2.4);
    const frontCull = select(frontFacing, float(1.0), mix(float(1.0), float(0.30), uOutsideMix));
    const rimGlow = vec3(1.0, 0.62, 0.25).mul(rim).mul(uOutsideMix).mul(0.92);
    const col = tex.mul(float(0.95).add(uOutsideMix.mul(0.35))).add(rimGlow);
    const alpha = clamp(uOpacity.mul(frontCull).mul(float(0.86).add(rim.mul(uOutsideMix).mul(0.28))), 0.0, 0.94);
    If(alpha.lessThan(0.004), () => {
      Discard();
    });
    return vec4(col, alpha);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  return attachUniforms(baseMat, {
    uCmbMap,
    uHasTex,
    uOpacity,
    uOutsideMix,
  });
}

function createDeepFieldAtlasMaterial(): TslMaterialWithUniforms<THREE.Material> {
  const uAtlas = createSwappableTextureNode();
  const uHasTex = uniform(0.0);
  const uLayerAlpha = uniform(0.0);
  const uBrightness = uniform(0.72);

  const aCenter = attribute('aCenter', 'vec3') as any;
  const aSize = attribute('aSize', 'float') as any;
  const aTile = attribute('aTile', 'vec2') as any;
  const aSpin = attribute('aSpin', 'float') as any;
  const aAspect = attribute('aAspect', 'float') as any;
  const aTint = attribute('aTint', 'vec3') as any;

  const vm = cameraViewMatrix as any;
  const camRight = vec3(vm.element(0).element(0), vm.element(1).element(0), vm.element(2).element(0));
  const camUp = vec3(vm.element(0).element(1), vm.element(1).element(1), vm.element(2).element(1));
  const dist = length(cameraPosition.sub(aCenter));
  const effSize = clamp(aSize, dist.mul(0.0075), dist.mul(0.072));
  const cs = cos(aSpin);
  const sn = sin(aSpin);
  const loc = vec2(positionLocal.x, positionLocal.y.mul(aAspect) as any);
  const rot = vec2(loc.x.mul(cs).sub(loc.y.mul(sn)), loc.x.mul(sn).add(loc.y.mul(cs))).mul(effSize);
  const worldPos = aCenter.add(camRight.mul(rot.x)).add(camUp.mul(rot.y));
  const nearFade = smoothstep(48000000.0, 115000000.0, dist);
  const farFade = float(1.0).sub(smoothstep(2800000000.0, 6800000000.0, dist));
  const vDistFade = nearFade.mul(farFade);

  const baseMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  baseMat.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(worldPos, 1.0));

  const outNode = Fn(() => {
    If(uHasTex.lessThan(0.5).or(uLayerAlpha.lessThanEqual(0.002)).or(vDistFade.lessThanEqual(0.004)), () => {
      Discard();
    });
    const vUv = uv();
    const r = length(vUv.sub(vec2(0.5))).mul(2.0);
    If(r.greaterThan(0.98), () => {
      Discard();
    });
    const tileUv = clamp(vUv, vec2(0.025), vec2(0.975));
    const flippedRow = float(3.0).sub(aTile.y);
    const atlasUv = vec2(aTile.x.add(tileUv.x).mul(0.25), flippedRow.add(tileUv.y).mul(0.25));
    const tex = uAtlas.sample(atlasUv).rgb.mul(aTint);
    const luma = dot(tex, vec3(0.2126, 0.7152, 0.0722));
    const maxC = max(tex.r, max(tex.g, tex.b));
    const minC = min(tex.r, min(tex.g, tex.b));
    const signal = max(luma, maxC.sub(minC).mul(0.92));
    const bgKey = smoothstep(0.055, 0.24, signal);
    const radialMask = pow(float(1.0).sub(smoothstep(0.25, 0.98, r)), 1.15);
    const bright = mix(float(0.62), float(1.38), clamp(uBrightness, 0.0, 1.4));
    const alpha = clamp(bgKey.mul(radialMask).mul(uLayerAlpha).mul(vDistFade).mul(bright).mul(0.94), 0.0, 1.0);
    If(alpha.lessThan(0.005), () => {
      Discard();
    });
    return vec4(tex.mul(alpha.mul(1.12)), alpha);
  })();
  baseMat.colorNode = outNode.rgb;
  baseMat.opacityNode = outNode.a;

  return attachUniforms(baseMat, {
    uAtlas,
    uHasTex,
    uLayerAlpha,
    uBrightness,
  });
}

export class CosmicWebScene {
  public readonly root = new THREE.Group();
  public readonly mapGroup = new THREE.Group();

  private readonly mat2mrsUniforms: Shared2mrsUniforms = {
    uViewportHeight: uniform(1080),
    uPixelRatio: uniform(Math.min(window.devicePixelRatio || 1, 2)),
    uBrightness: uniform(0.72),
    uSizeScale: uniform(1.0),
    uLayerAlpha: uniform(0.0),
  };
  private readonly webStarUniforms: Shared2mrsUniforms = {
    uViewportHeight: uniform(1080),
    uPixelRatio: uniform(Math.min(window.devicePixelRatio || 1, 2)),
    uBrightness: uniform(0.72),
    uSizeScale: uniform(1.0),
    uLayerAlpha: uniform(0.0),
  };
  private readonly mat2mrs = attachUniforms(new THREE.Material(), this.mat2mrsUniforms) as TslMaterialWithUniforms<THREE.Material>;
  private readonly webStarMat = attachUniforms(new THREE.Material(), this.webStarUniforms) as TslMaterialWithUniforms<THREE.Material>;
  private webPuffMat: TslMaterialWithUniforms<THREE.Material> | null = null;
  private readonly cmbMat = createCmbMaterial();
  private readonly deepFieldMat = createDeepFieldAtlasMaterial();
  private cmbMesh: THREE.Mesh | null = null;
  private webFilamentPositions: Float32Array = new Float32Array(0);

  private deepFieldMesh: THREE.Mesh | null = null;
  private romanDeepMat: TslMaterialWithUniforms<THREE.Material> | null = null;
  private romanDeepMesh: THREE.Mesh | null = null;
  private romanDeepRequested = false;
  private romanDeepTexFade = 0;
  private points2mrs: THREE.Object3D | null = null;
  private webStars: THREE.Object3D | null = null;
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

    const webStars = createCosmicWebStarCloud(
      webData.galaxyPositions,
      webData.galaxyColors,
      webData.galaxySizes,
      webData.galaxyAlphas,
      this.webStarUniforms
    );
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
    this.webPuffMat = createCosmicWebPuffMaterial(createCosmicWispTexture());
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

          this.points2mrs = create2mrsCloud(positions, lums, ratios, morphs, seeds, this.mat2mrsUniforms);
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

    const romanMapNode = createSwappableTextureNode();
    const romanHasTexU = uniform(0.0);
    const romanOpacityU = uniform(0.0);
    const romanBaseMat = new MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const romanOut = Fn(() => {
      If(romanHasTexU.lessThan(0.5).or(romanOpacityU.lessThan(0.004)), () => {
        Discard();
      });
      const vUv = uv();
      const r = length(vUv.sub(vec2(0.5))).mul(2.0);
      const mask = float(1.0).sub(smoothstep(0.42, 0.98, r));
      If(mask.lessThan(0.004), () => {
        Discard();
      });
      const col = romanMapNode.sample(vUv).rgb;
      return vec4(col.mul(mask), mask.mul(romanOpacityU));
    })();
    romanBaseMat.colorNode = romanOut.rgb;
    romanBaseMat.opacityNode = romanOut.a;
    this.romanDeepMat = attachUniforms(romanBaseMat, {
      uMap: romanMapNode,
      uHasTex: romanHasTexU,
      uOpacity: romanOpacityU,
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
      jsSmoothstep(12_000_000, 55_000_000, distOrigin) *
      (1.0 - jsSmoothstep(1_100_000_000, 3_600_000_000, distOrigin));
    this.mat2mrs.uniforms.uLayerAlpha.value = alpha2mrs;
    if (this.points2mrs) {
      this.points2mrs.visible = alpha2mrs > 0.004 && distOrigin < 4_200_000_000;
    }

    // 1b. Hubble Deep-Field real spiral/elliptical photo billboards (gentle entry ~108M, lingers into Cosmic Foam ~3.8B+)
    const deepFieldAlpha =
      jsSmoothstep(58_000_000, 165_000_000, distOrigin) *
      (1.0 - jsSmoothstep(2_400_000_000, 5_600_000_000, distOrigin));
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
      const romanDeepVis = deepFieldAlpha * (1.0 - jsSmoothstep(550_000_000, 1_400_000_000, distOrigin));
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
    const webStarAlpha = jsSmoothstep(105_000_000, 360_000_000, distOrigin);
    const webPuffAlpha =
      jsSmoothstep(125_000_000, 440_000_000, distOrigin) *
      (1.0 - 0.45 * jsSmoothstep(24_000_000_000, 60_000_000_000, distOrigin));
    this.webStarMat.uniforms.uLayerAlpha.value = webStarAlpha;
    if (this.webStars) this.webStars.visible = webStarAlpha > 0.004;
    if (this.webPuffMat) this.webPuffMat.uniforms.uLayerAlpha.value = webPuffAlpha;
    if (this.webPuffs) this.webPuffs.visible = webPuffAlpha > 0.004;

    // 3. Cosmic scale rings & filament spines
    this.mapGroup.visible = this.gridVisible && distOrigin > 100_000_000;

    // 4. ESA Planck CMB Horizon Sphere (46.5 Mrd. Lj)
    const brightBoost = 0.65 + 0.35 * Math.min(1.4, this.brightnessVal);
    const cmbOpacity = jsSmoothstep(4_500_000_000, 24_000_000_000, distOrigin) * 0.86 * brightBoost;
    const outsideMix = jsSmoothstep(
      OBSERVABLE_UNIVERSE_RADIUS_LY * 0.92,
      OBSERVABLE_UNIVERSE_RADIUS_LY * 1.18,
      distOrigin
    );
    this.cmbMat.uniforms.uOpacity.value = cmbOpacity;
    this.cmbMat.uniforms.uOutsideMix.value = outsideMix;
    if (this.cmbMesh) this.cmbMesh.visible = cmbOpacity > 0.005;
  }
}
