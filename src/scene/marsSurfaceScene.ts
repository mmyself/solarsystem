import * as THREE from 'three';
import { MeshBasicNodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  clamp,
  dot,
  float,
  instancedBufferAttribute,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  smoothstep,
  texture as tslTexture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { AppRenderer } from '../core/rendererTypes.ts';
import { getRendererMaxAnisotropy } from '../core/rendererTypes.ts';
import { attachUniforms, createInstancedSpriteCloud } from '../shaders/tslHelpers.ts';
import { type LocalEnuFrame, computeLocalEnuFrame } from '../astronomy/groundObserver.ts';
import { textureCache } from '../core/textureCache.ts';
import { MARS_ROVER_SITES } from './marsRoverLayer.ts';
import { disposeObject3DTree } from '../core/sceneDisposal.ts';
import { loadNormalizedGlb, loadRawGlbTemplate } from './modelLoader.ts';
import { makeRandom } from './proceduralTextures.ts';

export const MARS_LANDING_SITE = {
  latDeg: MARS_ROVER_SITES[0].latDeg,
  lonDeg: MARS_ROVER_SITES[0].lonDeg,
  roverName: 'Perseverance & Ingenuity',
  craterName: 'Jezero-Krater',
} as const;

function createMarsRegolithTexture(): THREE.CanvasTexture {
  const sz = 512;
  const c = document.createElement('canvas');
  c.width = sz;
  c.height = sz;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9f4e2e';
  ctx.fillRect(0, 0, sz, sz);

  const rnd = makeRandom(44201);
  // Crisp wind-carved aeolian sand ripples
  for (let y = 0; y < sz; y += 3) {
    const wave = Math.sin(y * 0.145) * 14 + Math.cos(y * 0.048) * 6;
    ctx.fillStyle = `rgba(${Math.round(138 + wave)}, ${Math.round(62 + wave * 0.55)}, ${Math.round(35 + wave * 0.32)}, 0.30)`;
    ctx.fillRect(0, y, sz, 2.5);
  }
  // Fine pebble & basaltic dust scatter
  for (let i = 0; i < 12000; i++) {
    const x = rnd() * sz;
    const y = rnd() * sz;
    const s = 1 + Math.pow(rnd(), 2.2) * 5.2;
    const d = Math.floor((rnd() - 0.5) * 52);
    const dark = rnd() < 0.14 ? -32 : 0;
    ctx.fillStyle = `rgba(${Math.max(32, Math.min(225, 152 + d + dark))}, ${Math.max(18, Math.min(148, 76 + d * 0.58 + dark * 0.6))}, ${Math.max(12, Math.min(104, 44 + d * 0.38 + dark * 0.45))}, ${0.28 + rnd() * 0.25})`;
    ctx.fillRect(x, y, s, s * (0.7 + rnd() * 0.5));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(46, 46);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMarsBumpTexture(): THREE.CanvasTexture {
  const sz = 512;
  const c = document.createElement('canvas');
  c.width = sz;
  c.height = sz;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(99402);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, sz, sz);
  for (let y = 0; y < sz; y += 2) {
    const shade = Math.round(128 + Math.sin(y * 0.16) * 34 + Math.cos(y * 0.05) * 12);
    ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
    ctx.fillRect(0, y, sz, 2);
  }
  for (let i = 0; i < 6800; i++) {
    const v = 72 + Math.floor(rnd() * 112);
    ctx.fillStyle = `rgba(${v},${v},${v},0.48)`;
    ctx.fillRect(rnd() * sz, rnd() * sz, 1 + rnd() * 3.8, 1 + rnd() * 3.4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(46, 46);
  return tex;
}

function createWheelRutTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, 'rgba(65, 28, 14, 0.0)');
  grad.addColorStop(0.18, 'rgba(58, 24, 12, 0.65)');
  grad.addColorStop(0.5, 'rgba(42, 17, 9, 0.78)');
  grad.addColorStop(0.82, 'rgba(58, 24, 12, 0.65)');
  grad.addColorStop(1.0, 'rgba(65, 28, 14, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Perseverance grouser chevron tread marks
  ctx.fillStyle = 'rgba(28, 12, 6, 0.68)';
  for (let y = 0; y < h; y += 16) {
    ctx.fillRect(10, y, w - 20, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoverPanelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e7ebf2';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#9aa3b2';
  ctx.lineWidth = 3;
  for (let x = 16; x < 256; x += 64) {
    ctx.strokeRect(x, 18, 56, 98);
    ctx.strokeRect(x, 134, 56, 102);
  }
  ctx.fillStyle = '#333b48';
  for (let y = 34; y < 96; y += 10) {
    ctx.fillRect(28, y, 36, 4);
  }
  ctx.fillStyle = '#1c4da1';
  ctx.fillRect(148, 42, 76, 32);
  ctx.fillStyle = '#e53935';
  ctx.fillRect(148, 76, 76, 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NASA JPL', 186, 65);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWheelTreadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#252932';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#5a6270';
  for (let x = 0; x < 128; x += 12) {
    ctx.fillRect(x, 4, 5, 56);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftGlowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.18, 'rgba(210, 230, 255, 0.85)');
  g.addColorStop(0.55, 'rgba(180, 160, 130, 0.22)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function marsCraterBowl(x: number, z: number, cx: number, cz: number, radius: number, depth: number, rim: number): number {
  const d = Math.hypot(x - cx, z - cz);
  const r = d / Math.max(1e-3, radius);
  if (r > 1.8) return 0;
  if (r < 1.0) return -depth * (1 - r * r) + rim * Math.pow(r, 3.0);
  const t = (r - 1.0) / 0.8;
  return rim * Math.exp(-t * t * 3.6);
}

export function marsTerrainHeightM(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const gentleDunes =
    Math.sin(x * 0.085 + z * 0.04) * 0.22 +
    Math.cos(z * 0.14 - x * 0.06) * 0.14 +
    Math.sin(x * 0.021 - z * 0.017) * 0.85 +
    Math.sin(x * 0.055 + z * 0.12) * 0.18;
  // Subtle impact craterlets outside walkable rover apron
  let craters =
    marsCraterBowl(x, z, -36, -28, 9.5, 1.35, 0.42) +
    marsCraterBowl(x, z, 42, -32, 12.0, 1.7, 0.52) +
    marsCraterBowl(x, z, 28, 34, 8.0, 1.1, 0.34);
  // Keep standing & rover area (-14..+22 m) smoothly walkable
  const centerFlat = THREE.MathUtils.smoothstep(dist, 4.0, 26.0);
  const regionalBlend = THREE.MathUtils.smoothstep(dist, 36.0, 125.0);
  // Neretva Vallis terraced river-delta escarpment rising N / NW behind Perseverance
  const deltaNorth = Math.max(0, -z - 165);
  const deltaWave = 0.72 + 0.28 * Math.sin(x * 0.0042 + 0.6) * Math.cos(z * 0.0036 - 0.3);
  const rawDelta = Math.min(108, Math.pow(deltaNorth / 620, 1.25) * 92 * deltaWave);
  const terracedDelta = rawDelta > 4 ? Math.floor(rawDelta / 16) * 16 + (rawDelta % 16) * 0.45 + THREE.MathUtils.smoothstep(rawDelta % 16, 10, 16) * 8.8 : rawDelta;
  // Distant Jezero crater rim encircling horizon past ~220 m
  const rimStart = Math.max(0, dist - 220);
  const ridgeWave = 0.65 + 0.35 * Math.sin(Math.atan2(z, x) * 5.0 + 1.2);
  const rimLift = Math.pow(rimStart / 1900, 1.45) * 155 * ridgeWave;
  return (gentleDunes + craters * 0.4) * centerFlat + (terracedDelta + rimLift) * regionalBlend;
}

/** Keep astronaut smoothly within walkable 68 m radius around Jezero landing zone, steering around Perseverance. */
export function clampMarsWalk(x: number, z: number): { x: number; z: number; y: number } {
  const maxR = 68;
  let cx = x;
  let cz = z;
  const r = Math.hypot(cx, cz);
  if (r > maxR) {
    cx = (cx / r) * maxR;
    cz = (cz / r) * maxR;
  }
  const rx = -0.6;
  const rz = -8.5;
  const dx = cx - rx;
  const dz = cz - rz;
  const dRover = Math.hypot(dx, dz);
  const exclR = 2.8;
  if (dRover < exclR) {
    if (dRover > 1e-4) {
      cx = rx + (dx / dRover) * exclR;
      cz = rz + (dz / dRover) * exclR;
    } else {
      cz = rz + exclR;
    }
  }
  return { x: cx, z: cz, y: marsTerrainHeightM(cx, cz) };
}

export interface MarsSkyTelemetry {
  enu: LocalEnuFrame;
  sunAltDeg: number;
  phobosLocalDir: THREE.Vector3;
}

export class MarsSurfaceScene {
  public readonly group = new THREE.Group();
  private initialized = false;
  private generationId = 0;

  private atmoMat!: THREE.Material & { uniforms: Record<string, { value: any }> };
  private terrainMat!: THREE.MeshStandardMaterial;
  private rockMat!: THREE.MeshStandardMaterial;
  private dustOpacityUniform = uniform(0.35);
  private dustMat!: SpriteNodeMaterial;
  private dustDevilGroup!: THREE.Group;
  private dustDevilOpacityUniform = uniform(0.28);
  private rockInst!: THREE.InstancedMesh;
  private rockSpots: Array<{ x: number; z: number; s: number; rx: number; ry: number; rz: number; sx: number; sy: number; sz: number }> = [];
  private propsGroup = new THREE.Group();
  private sunSprite!: THREE.Sprite;
  private phobosMesh!: THREE.Mesh;
  private phobosMat!: THREE.MeshStandardMaterial;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private ambientLight!: THREE.AmbientLight;

  private mastHead!: THREE.Group;
  private armGroup!: THREE.Group;
  private heliGroup!: THREE.Group;
  private heliRotorTop!: THREE.Mesh;
  private heliRotorBot!: THREE.Mesh;
  private roverGlbLoaded = false;
  private heliGlbLoaded = false;
  private rotorWashPoints!: THREE.Sprite;
  private dustPoints!: THREE.Sprite;

  private readonly renderer: AppRenderer;
  private skyDimFactor = 0.0;
  private sunsetMode = false;
  public lastSunAltDeg = 28;
  public lastEnu: LocalEnuFrame | null = null;

  private readonly tmpSunLocal = new THREE.Vector3();
  private readonly tmpPhobosLocal = new THREE.Vector3();
  private readonly tmpInvEnu = new THREE.Quaternion();

  constructor(renderer: AppRenderer) {
    this.renderer = renderer;
    this.group.name = 'MarsSurfaceWorld';
    this.group.visible = false;
  }

  public setSunsetMode(v: boolean): void {
    this.sunsetMode = v;
  }

  public isSunsetMode(): boolean {
    return this.sunsetMode;
  }

  public getStarDimFactor(): number {
    return this.skyDimFactor;
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.ambientLight = new THREE.AmbientLight(0x8e563c, 0.55);
    this.hemiLight = new THREE.HemisphereLight(0xe4a071, 0x4d2213, 0.72);
    this.sunLight = new THREE.DirectionalLight(0xfff0dd, 1.85);
    this.sunLight.position.set(38, 44, -28);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.camera.left = -34;
    this.sunLight.shadow.camera.right = 34;
    this.sunLight.shadow.camera.top = 34;
    this.sunLight.shadow.camera.bottom = -34;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.target.position.set(0, 0, -6);
    this.group.add(this.ambientLight, this.hemiLight, this.sunLight, this.sunLight.target);

    // 1. Martian Butterscotch Atmosphere + Iconic Bluish Mie Halo around Sun
    {
      const uSunDirLocal = uniform(new THREE.Vector3(0.45, 0.48, -0.75).normalize());
      const uOpacity = uniform(1.0);
      const atmoMat = new MeshBasicNodeMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        depthFunc: THREE.LessEqualDepth,
      });
      const outNode = Fn(() => {
        const d = normalize(positionLocal);
        If(d.y.lessThan(-0.14), () => {
          Discard();
        });
        const sun = normalize(uSunDirLocal);
        const horiz = pow(float(1.0).sub(clamp(d.y, 0.0, 1.0)), 2.4);
        const sunCos = max(float(0.0), dot(d, sun));
        const dayWeight = smoothstep(-0.08, 0.25, sun.y);
        const sunsetWeight = smoothstep(-0.18, 0.03, sun.y).mul(float(1.0).sub(smoothstep(0.08, 0.28, sun.y)));
        const zenithDay = vec3(0.52, 0.30, 0.19);
        const horizDay = vec3(0.84, 0.52, 0.31);
        const sunHalo = pow(sunCos, 16.0);
        const coreGlow = pow(sunCos, 90.0);
        const col = mix(zenithDay, horizDay, horiz)
          .mul(float(0.28).add(dayWeight.mul(0.72)))
          .add(vec3(0.56, 0.76, 0.98).mul(sunHalo).mul(float(0.48).add(sunsetWeight.mul(0.42))))
          .add(vec3(0.92, 0.96, 1.0).mul(coreGlow).mul(0.75));
        const alpha = clamp(mix(float(0.32), float(0.97), max(dayWeight, sunsetWeight.mul(0.85))).mul(uOpacity), 0.0, 1.0);
        If(alpha.lessThan(0.004), () => {
          Discard();
        });
        return vec4(col, alpha);
      })();
      atmoMat.colorNode = outNode.rgb;
      atmoMat.opacityNode = outNode.a;
      this.atmoMat = attachUniforms(atmoMat, { uSunDirLocal, uOpacity });
    }
    const atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(4200, 48, 24), this.atmoMat);
    atmoMesh.renderOrder = -800;
    atmoMesh.frustumCulled = false;
    this.group.add(atmoMesh);

    // 2. Sculpted Jezero Crater 3D Terrain (5.2 km diameter horizon-to-horizon) w/ stratified vertex colors
    const size = 5200;
    const segs = 128;
    const tGeo = new THREE.PlaneGeometry(size, size, segs, segs);
    tGeo.rotateX(-Math.PI / 2);
    const pos = tGeo.attributes.position as THREE.BufferAttribute;
    const colArr = new Float32Array(pos.count * 3);
    const cFloor = new THREE.Color(0xc87a52);
    const cTrough = new THREE.Color(0x884830);
    const cStrataLight = new THREE.Color(0xe0a67c);
    const cStrataDark = new THREE.Color(0x9b4d31);
    const cTmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // Push higher resolution gently near camera via radial warp
      const r = Math.hypot(x, z);
      const normR = r / (size * 0.5);
      const warpedR = Math.pow(normR, 1.65) * (size * 0.5);
      const scale = r > 1e-4 ? warpedR / r : 1;
      const wx = x * scale;
      const wz = z * scale;
      const wy = marsTerrainHeightM(wx, wz);
      pos.setXYZ(i, wx, wy, wz);
      // Paint warm iron-oxide sand floor, dark basaltic troughs, and pale/rust sedimentary delta bands
      if (wy < 6.0) {
        const trough = 0.5 + 0.5 * Math.sin(wx * 0.08 + wz * 0.06);
        cTmp.copy(cFloor).lerp(cTrough, trough * 0.28);
      } else {
        const band = 0.5 + 0.5 * Math.sin(wy * 0.38 + wx * 0.008);
        cTmp.copy(cStrataDark).lerp(cStrataLight, band * 0.72);
        const haze = THREE.MathUtils.smoothstep(r, 420, 2200) * 0.28;
        cTmp.lerp(new THREE.Color(0xd5966a), haze);
      }
      colArr[i * 3] = cTmp.r;
      colArr[i * 3 + 1] = cTmp.g;
      colArr[i * 3 + 2] = cTmp.b;
    }
    tGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    tGeo.computeVertexNormals();

    const aniso = Math.min(8, getRendererMaxAnisotropy(this.renderer));
    const regMap = createMarsRegolithTexture();
    const bumpMap = createMarsBumpTexture();
    regMap.anisotropy = aniso;
    bumpMap.anisotropy = aniso;
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: regMap,
      bumpMap,
      bumpScale: 0.16,
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      transparent: false,
    });
    const terrain = new THREE.Mesh(tGeo, this.terrainMat);
    terrain.receiveShadow = true;
    terrain.renderOrder = 1;
    terrain.frustumCulled = false;
    this.group.add(terrain);

    // 3. ~620 Instanced Basalt Ventifact Boulders (synchronous fallback swapped cleanly by Blender GLB)
    const rockCount = 620;
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0x6b3a28,
      roughness: 0.94,
      metalness: 0.04,
      transparent: false,
    });
    this.rockInst = new THREE.InstancedMesh(rockGeo, this.rockMat, rockCount);
    const rnd = makeRandom(90811);
    const dummy = new THREE.Object3D();
    this.rockSpots = [];
    for (let i = 0; i < rockCount; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 2.6 + Math.pow(rnd(), 0.72) * 125;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      // Keep direct track behind Perseverance & Three Forks Depot clear
      if (Math.abs(rx) < 2.4 && rz < 0 && rz > -15) continue;
      if (Math.hypot(rx + 6.2, rz + 7.4) < 3.0) continue;
      const s = 0.08 + Math.pow(rnd(), 2.2) * 1.15;
      const sp = {
        x: rx,
        z: rz,
        s,
        rx: rnd() * 0.25,
        ry: rnd() * Math.PI * 2,
        rz: rnd() * 0.25,
        sx: s * (0.8 + rnd() * 0.65),
        sy: s * (0.48 + rnd() * 0.45),
        sz: s * (0.8 + rnd() * 0.65),
      };
      this.rockSpots.push(sp);
      const ry = marsTerrainHeightM(rx, rz);
      dummy.position.set(rx, ry + sp.sy * 0.24, rz);
      dummy.rotation.set(sp.rx, sp.ry, sp.rz);
      dummy.scale.set(sp.sx, sp.sy, sp.sz);
      dummy.updateMatrix();
      this.rockInst.setMatrixAt(this.rockSpots.length - 1, dummy.matrix);
    }
    this.rockInst.count = this.rockSpots.length;
    this.rockInst.instanceMatrix.needsUpdate = true;
    this.rockInst.castShadow = true;
    this.rockInst.receiveShadow = true;
    this.rockInst.renderOrder = 2;
    this.group.add(this.rockInst);

    this.propsGroup.clear();
    this.group.add(this.propsGroup);
    const propsGen = this.generationId;
    void loadRawGlbTemplate('/models/mars_jezero_props.glb', true)
      .then((raw) => {
        if (propsGen !== this.generationId) return;
        const findFirstMesh = (name: string): THREE.Mesh | null => {
          const root = raw.getObjectByName(name);
          if (!root) return null;
          let found: THREE.Mesh | null = null;
          root.traverse((o) => {
            if (!found && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh;
          });
          return found;
        };

        // Swap fallback dodecahedron boulders with wind-faceted sculpted Blender ventifacts!
        const venti = findFirstMesh('Mars_Ventifact_Boulder');
        if (venti) {
          this.rockInst.geometry = venti.geometry;
          this.rockInst.material = venti.material;
          for (let i = 0; i < this.rockSpots.length; i++) {
            const sp = this.rockSpots[i];
            dummy.position.set(sp.x, marsTerrainHeightM(sp.x, sp.z) - sp.sy * 0.08, sp.z);
            dummy.rotation.set(sp.rx, sp.ry, sp.rz);
            dummy.scale.set(sp.sx * 0.85, sp.sy * 0.95, sp.sz * 0.85);
            dummy.updateMatrix();
            this.rockInst.setMatrixAt(i, dummy.matrix);
          }
          this.rockInst.instanceMatrix.needsUpdate = true;
        }

        // 180 instanced polygonal Martian mudstone pavement slabs across floor
        const slab = findFirstMesh('Mars_Flat_Slab');
        if (slab) {
          const slabCount = 180;
          const slabInst = new THREE.InstancedMesh(slab.geometry, slab.material, slabCount);
          const sRnd = makeRandom(20210218);
          let nSlab = 0;
          for (let i = 0; i < slabCount; i++) {
            const ang = sRnd() * Math.PI * 2;
            const d = 3.2 + Math.pow(sRnd(), 0.78) * 62;
            const sx = Math.cos(ang) * d;
            const sz = Math.sin(ang) * d;
            if (Math.hypot(sx + 0.6, sz + 8.5) < 3.4) continue;
            const sc = 0.55 + sRnd() * 1.15;
            dummy.position.set(sx, marsTerrainHeightM(sx, sz) - 0.03, sz);
            dummy.rotation.set((sRnd() - 0.5) * 0.08, sRnd() * Math.PI * 2, (sRnd() - 0.5) * 0.08);
            dummy.scale.set(sc, sc * (0.75 + sRnd() * 0.45), sc * (0.8 + sRnd() * 0.4));
            dummy.updateMatrix();
            slabInst.setMatrixAt(nSlab++, dummy.matrix);
          }
          slabInst.count = nSlab;
          slabInst.instanceMatrix.needsUpdate = true;
          slabInst.receiveShadow = true;
          slabInst.renderOrder = 2;
          this.propsGroup.add(slabInst);
        }

        // 36 instanced stratified olivine-carbonate ledges framing ridges & craters
        const outcrop = findFirstMesh('Mars_Layered_Outcrop');
        if (outcrop) {
          const ocCount = 36;
          const ocInst = new THREE.InstancedMesh(outcrop.geometry, outcrop.material, ocCount);
          const oRnd = makeRandom(55109);
          for (let i = 0; i < ocCount; i++) {
            const ang = (i / ocCount) * Math.PI * 2 + (oRnd() - 0.5) * 0.16;
            const d = 34 + oRnd() * 155;
            const ox = Math.cos(ang) * d;
            const oz = Math.sin(ang) * d;
            const sc = 1.0 + oRnd() * 2.2;
            dummy.position.set(ox, marsTerrainHeightM(ox, oz) - 0.18, oz);
            dummy.rotation.set(0, oRnd() * Math.PI * 2, 0);
            dummy.scale.set(sc * (0.9 + oRnd() * 0.5), sc * (0.85 + oRnd() * 0.55), sc * (0.85 + oRnd() * 0.35));
            dummy.updateMatrix();
            ocInst.setMatrixAt(i, dummy.matrix);
          }
          ocInst.instanceMatrix.needsUpdate = true;
          ocInst.castShadow = true;
          ocInst.receiveShadow = true;
          ocInst.renderOrder = 2;
          this.propsGroup.add(ocInst);
        }

        // 6 hero Jezero river-delta stratified Mesas / Buttes ringing the northern/NW/NE escarpment
        const mesaSrc = raw.getObjectByName('Mars_Mesa_Butte');
        if (mesaSrc) {
          const mesaSpecs: Array<[number, number, number, number, number]> = [
            [-155, -245, 2.2, 2.4, 0.35],
            [-42, -295, 2.8, 3.0, 1.15],
            [118, -260, 2.5, 2.6, 2.4],
            [235, -185, 3.1, 2.8, 0.85],
            [-275, -165, 3.2, 2.9, 1.9],
            [24, -480, 4.1, 4.4, 0.6],
          ];
          for (const [mx, mz, sxz, sy, rotY] of mesaSpecs) {
            const mClone = mesaSrc.clone(true);
            mClone.position.set(mx, marsTerrainHeightM(mx, mz) - 2.2, mz);
            mClone.rotation.y = rotY;
            mClone.scale.set(sxz, sy, sxz * 0.92);
            mClone.traverse((o) => {
              const m = o as THREE.Mesh;
              if (m.isMesh) {
                m.receiveShadow = true;
                m.renderOrder = 2;
              }
            });
            this.propsGroup.add(mClone);
          }
        }

        // 6 Perseverance Titanium Sample Tubes at Three Forks Depot (left foreground!)
        const tubeSrc = raw.getObjectByName('Mars_Sample_Tube');
        if (tubeSrc) {
          const tubeSpots: Array<[number, number, number]> = [
            [-4.6, -5.6, 0.42],
            [-5.8, -6.4, 1.85],
            [-6.4, -5.1, 2.75],
            [-7.2, -7.2, 0.92],
            [-5.2, -7.8, 1.24],
            [-8.0, -6.2, 2.20],
          ];
          for (const [tx, tz, ry] of tubeSpots) {
            const tClone = tubeSrc.clone(true);
            tClone.position.set(tx, marsTerrainHeightM(tx, tz) + 0.01, tz);
            tClone.rotation.y = ry;
            tClone.scale.setScalar(1.35);
            tClone.traverse((o) => {
              const m = o as THREE.Mesh;
              if (m.isMesh) {
                m.castShadow = true;
                m.receiveShadow = true;
                m.renderOrder = 2;
              }
            });
            this.propsGroup.add(tClone);
          }
        }

        // Mars 2020 supersonic parachute & scorched backshell resting on distant dune slope ENE
        const chuteSrc = raw.getObjectByName('Mars_Aeroshell_Debris');
        if (chuteSrc) {
          const ax = 58;
          const az = -68;
          const aClone = chuteSrc.clone(true);
          aClone.position.set(ax, marsTerrainHeightM(ax, az) - 0.18, az);
          aClone.rotation.y = -0.58;
          aClone.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            m.receiveShadow = true;
            m.renderOrder = 2;
            const mat = m.material as THREE.MeshStandardMaterial;
            if (mat && mat.name && mat.name.includes('Parachute')) {
              mat.side = THREE.DoubleSide;
            }
          });
          this.propsGroup.add(aClone);
        }
      })
      .catch(() => {
        // Keep synchronous rock fallback if GLB fails
      });

    // Sculpted Rover wheel-rut ribbons leading up to Perseverance at (-0.6, -8.5)
    const rutMat = new THREE.MeshBasicMaterial({
      map: createWheelRutTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    for (const sideX of [-1.05, 1.05]) {
      const lenSegs = 36;
      const rutGeo = new THREE.PlaneGeometry(0.44, 18.0, 1, lenSegs);
      rutGeo.rotateX(-Math.PI / 2);
      const rPos = rutGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rPos.count; i++) {
        const lx = rPos.getX(i);
        const lz = rPos.getZ(i); // -9 .. +9
        const wz = -17.5 + (lz + 9.0); // -26.5 .. -8.5
        const wx = sideX + Math.sin(wz * 0.14) * 0.55 + lx - 0.6;
        rPos.setXYZ(i, wx, marsTerrainHeightM(wx, wz) + 0.035, wz);
      }
      rutGeo.computeVertexNormals();
      const rut = new THREE.Mesh(rutGeo, rutMat);
      rut.renderOrder = 2;
      this.group.add(rut);
    }

    // 4. Detailed 1:1 Scale Perseverance Rover (~8.5 m ahead of observer) + Ingenuity Helicopter
    this.buildPerseveranceAndIngenuity();

    // 5. Drifting Red Dust Motes in Crater Air (WebGPU instanced SpriteNodeMaterial)
    const dustCount = 260;
    const dPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dPos[i * 3] = (rnd() - 0.5) * 44;
      dPos[i * 3 + 1] = 0.2 + rnd() * 7.5;
      dPos[i * 3 + 2] = (rnd() - 0.5) * 44;
    }
    const glowTex = createSoftGlowTex();
    const dPosAttr = new THREE.InstancedBufferAttribute(dPos, 3);
    this.dustOpacityUniform = uniform(0.35);
    this.dustMat = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustMat.sizeAttenuation = true;
    this.dustMat.positionNode = instancedBufferAttribute(dPosAttr, 'vec3') as any;
    this.dustMat.scaleNode = vec2(float(0.08), float(0.08));
    const dustSample = tslTexture(glowTex, uv());
    this.dustMat.colorNode = vec3(0.957, 0.690, 0.510).mul(dustSample.rgb);
    this.dustMat.opacityNode = dustSample.a.mul(this.dustOpacityUniform);
    this.dustPoints = createInstancedSpriteCloud(dustCount, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.renderOrder = 4;
    this.group.add(this.dustPoints);

    // 5b. Distant Animated Martian Dust Devil Vortex swirling across northern crater plain
    this.dustDevilGroup = new THREE.Group();
    const ddCount = 72;
    const ddPos = new Float32Array(ddCount * 3);
    for (let i = 0; i < ddCount; i++) {
      const t = i / ddCount;
      const a = t * Math.PI * 14.0 + rnd() * 0.6;
      const rad = 1.8 + t * 8.2 + rnd() * 1.4;
      ddPos[i * 3] = Math.cos(a) * rad;
      ddPos[i * 3 + 1] = t * 34.0;
      ddPos[i * 3 + 2] = Math.sin(a) * rad;
    }
    const ddAttr = new THREE.InstancedBufferAttribute(ddPos, 3);
    this.dustDevilOpacityUniform = uniform(0.11);
    const ddMat = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
    });
    ddMat.sizeAttenuation = true;
    ddMat.positionNode = instancedBufferAttribute(ddAttr, 'vec3') as any;
    ddMat.scaleNode = vec2(float(14.5), float(16.0));
    const ddSample = tslTexture(glowTex, uv());
    ddMat.colorNode = vec3(0.84, 0.56, 0.38).mul(ddSample.rgb);
    ddMat.opacityNode = ddSample.a.mul(this.dustDevilOpacityUniform);
    const ddCloud = createInstancedSpriteCloud(ddCount, ddMat);
    ddCloud.frustumCulled = false;
    ddCloud.renderOrder = 4;
    this.dustDevilGroup.add(ddCloud);
    this.dustDevilGroup.position.set(-72, marsTerrainHeightM(-72, -165), -165);
    this.group.add(this.dustDevilGroup);

    // 6. Sun & Phobos in the Martian Sky
    this.sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xd8ecff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.sunSprite.scale.set(125, 125, 1);
    this.sunSprite.renderOrder = 10;
    this.group.add(this.sunSprite);

    this.phobosMat = new THREE.MeshStandardMaterial({
      color: 0xb7a79a,
      roughness: 0.95,
      transparent: true,
      opacity: 1,
    });
    void textureCache.load(
      '/textures/moons/phobos.jpg',
      { srgb: true, anisotropy: Math.min(4, getRendererMaxAnisotropy(this.renderer)) },
      (tex) => {
        this.phobosMat.map = tex;
        this.phobosMat.needsUpdate = true;
      }
    );
    this.phobosMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(16, 2), this.phobosMat);
    this.phobosMesh.scale.set(1.25, 0.88, 1.0);
    this.phobosMesh.renderOrder = 10;
    this.group.add(this.phobosMesh);
  }

  private buildPerseveranceAndIngenuity(): void {
    const rover = new THREE.Group();
    const rx = -0.6;
    const rz = -8.5;
    rover.position.set(rx, marsTerrainHeightM(rx, rz), rz);
    rover.rotation.y = 0.42;

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeaeef4, roughness: 0.42, metalness: 0.25 });
    const deckPanelMat = new THREE.MeshStandardMaterial({
      map: createRoverPanelTexture(),
      roughness: 0.40,
      metalness: 0.35,
    });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.55, metalness: 0.72 });
    const wheelMat = new THREE.MeshStandardMaterial({
      map: createWheelTreadTexture(),
      roughness: 0.48,
      metalness: 0.78,
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe3b145, roughness: 0.22, metalness: 0.88 });
    const lensMat = new THREE.MeshBasicMaterial({ color: 0x5be3ff });

    // Contact shadow disc
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1.9, 24),
      new THREE.MeshBasicMaterial({ color: 0x1b0b06, transparent: true, opacity: 0.42, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    rover.add(shadow);

    // Main warm-box chassis (~3.0m x 2.7m x 0.9m)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.72, 2.75), deckPanelMat);
    deck.position.y = 1.02;
    rover.add(deck);

    // Side gold Kapton thermal blankets
    const foil = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.48, 1.9), goldMat);
    foil.position.y = 1.0;
    rover.add(foil);

    // Rear MMRTG nuclear power cylinder + radiator fins
    const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 1.25, 12), goldMat);
    rtg.rotation.x = Math.PI * 0.32;
    rtg.position.set(0, 1.25, -1.55);
    rover.add(rtg);

    // High-gain antenna dish on top deck
    const hga = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.08, 0.14, 16), goldMat);
    hga.position.set(-0.48, 1.50, -0.65);
    hga.rotation.x = -0.35;
    rover.add(hga);

    // Mast & rotating Mastcam-Z + SuperCam laser eye
    const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.10, 1.12, 10), whiteMat);
    mastPole.position.set(0.36, 1.85, 0.85);
    rover.add(mastPole);

    this.mastHead = new THREE.Group();
    this.mastHead.position.set(0.36, 2.45, 0.88);
    const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.38), whiteMat);
    const eyeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 14), darkMetal);
    eyeRing.rotation.x = Math.PI / 2;
    eyeRing.position.set(0, 0.02, 0.21);
    const eyeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 12), lensMat);
    eyeLens.rotation.x = Math.PI / 2;
    eyeLens.position.set(0, 0.02, 0.28);
    this.mastHead.add(headBox, eyeRing, eyeLens);
    rover.add(this.mastHead);

    // Articulated 5-DOF Robotic Arm + SHERLOC turret at front
    this.armGroup = new THREE.Group();
    this.armGroup.position.set(-0.34, 0.95, 1.38);
    const armSeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.92), goldMat);
    armSeg1.position.set(0, -0.08, 0.45);
    armSeg1.rotation.x = 0.28;
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.26, 10), darkMetal);
    turret.position.set(0, -0.22, 0.92);
    this.armGroup.add(armSeg1, turret);
    rover.add(this.armGroup);

    // 6 Rocker-Bogie machined aluminum wheels + suspension struts
    const wheelGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.40, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const strutGeo = new THREE.BoxGeometry(0.08, 0.72, 0.08);
    for (const sx of [-1.05, 1.05]) {
      for (const sz of [-1.05, 0.0, 1.05]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(sx, 0.26, sz);
        const s = new THREE.Mesh(strutGeo, whiteMat);
        s.position.set(sx * 0.88, 0.62, sz * 0.85);
        s.rotation.z = sx > 0 ? 0.25 : -0.25;
        rover.add(w, s);
      }
    }
    this.group.add(rover);

    // Ingenuity Mars Helicopter hovering gently ~6.8 m ahead & right
    this.heliGroup = new THREE.Group();
    this.heliGroup.position.set(5.4, 2.2, -7.2);
    const hBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, 0.24), goldMat);
    const hSolar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.18), darkMetal);
    hSolar.position.y = 0.34;
    const hMast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), whiteMat);
    hMast.position.y = 0.16;
    const bladeMat = new THREE.MeshBasicMaterial({ color: 0xe9f2ff });
    this.heliRotorTop = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.018, 0.07), bladeMat);
    this.heliRotorTop.position.y = 0.28;
    this.heliRotorBot = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.018, 0.07), bladeMat);
    this.heliRotorBot.position.y = 0.21;
    const legGeo = new THREE.BoxGeometry(0.025, 0.38, 0.025);
    for (const lx of [-0.14, 0.14]) {
      for (const lz of [-0.14, 0.14]) {
        const leg = new THREE.Mesh(legGeo, darkMetal);
        leg.position.set(lx, -0.20, lz);
        leg.rotation.z = lx > 0 ? -0.35 : 0.35;
        leg.rotation.x = lz > 0 ? 0.35 : -0.35;
        this.heliGroup.add(leg);
      }
    }
    this.heliGroup.add(hBody, hSolar, hMast, this.heliRotorTop, this.heliRotorBot);
    this.group.add(this.heliGroup);
    rover.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    const contactShadow = rover.children[0];
    if (contactShadow) {
      contactShadow.castShadow = false;
      contactShadow.receiveShadow = false;
    }

    const gen = this.generationId;
    // Lazy-swap official NASA 3D GLB for Perseverance (high-res chassis, rocker-bogie, mast & arm)
    void loadNormalizedGlb('/models/perseverance.glb', {
      targetMaxDim: 3.15,
      groundBase: true,
      castShadow: true,
      receiveShadow: true,
      envMapIntensity: 1.15,
    })
      .then((glbRover) => {
        if (gen !== this.generationId) return;
        rover.clear();
        if (contactShadow) rover.add(contactShadow);
        rover.add(glbRover);
        this.roverGlbLoaded = true;
      })
      .catch(() => {});
    this.heliGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
      }
    });

    // Lazy-swap official NASA 3D GLB for Ingenuity helicopter + subtle rotor blur discs
    void loadNormalizedGlb('/models/ingenuity.glb', {
      targetMaxDim: 1.25,
      groundBase: false,
      castShadow: true,
      receiveShadow: false,
      envMapIntensity: 1.25,
    })
      .then((glbHeli) => {
        if (gen !== this.generationId) return;
        this.heliGroup.clear();
        this.heliGroup.add(glbHeli);
        const blurMat = new THREE.MeshBasicMaterial({
          color: 0xdce8f8,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const topBlur = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.60, 28), blurMat);
        topBlur.rotation.x = Math.PI / 2;
        topBlur.position.y = 0.28;
        const botBlur = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.58, 28), blurMat);
        botBlur.rotation.x = Math.PI / 2;
        botBlur.position.y = 0.21;
        this.heliGroup.add(topBlur, botBlur);
        this.heliGlbLoaded = true;
      })
      .catch(() => {});

    // Swirling regolith dust kick-up ring under hovering Ingenuity (WebGPU instanced SpriteNodeMaterial)
    const rwCount = 48;
    const rwPos = new Float32Array(rwCount * 3);
    for (let i = 0; i < rwCount; i++) {
      const a = (i / rwCount) * Math.PI * 2;
      const rad = 0.65 + (i % 5) * 0.34;
      rwPos[i * 3] = Math.cos(a) * rad;
      rwPos[i * 3 + 1] = 0.08 + ((i * 7) % 10) * 0.055;
      rwPos[i * 3 + 2] = Math.sin(a) * rad;
    }
    const rwPosAttr = new THREE.InstancedBufferAttribute(rwPos, 3);
    const rwTex = createSoftGlowTex();
    const rwMat = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
    });
    rwMat.sizeAttenuation = true;
    rwMat.positionNode = instancedBufferAttribute(rwPosAttr, 'vec3') as any;
    rwMat.scaleNode = vec2(float(0.85), float(0.48));
    const rwSample = tslTexture(rwTex, uv());
    rwMat.colorNode = vec3(0.86, 0.58, 0.42).mul(rwSample.rgb);
    rwMat.opacityNode = rwSample.a.mul(0.12);
    this.rotorWashPoints = createInstancedSpriteCloud(rwCount, rwMat);
    this.rotorWashPoints.frustumCulled = false;
    this.rotorWashPoints.position.set(5.4, marsTerrainHeightM(5.4, -7.2), -7.2);
    this.rotorWashPoints.renderOrder = 3;
    this.group.add(this.rotorWashPoints);
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public dispose(): void {
    if (!this.initialized) return;
    this.generationId++;
    this.roverGlbLoaded = false;
    this.heliGlbLoaded = false;
    this.rockSpots = [];
    this.propsGroup.clear();
    disposeObject3DTree(this.group);
    this.group.visible = false;
    this.initialized = false;
  }

  public update(
    elapsedSec: number,
    marsBodyQuat: THREE.Quaternion,
    sunWorldDirFromMars: THREE.Vector3,
    groundMix: number
  ): MarsSkyTelemetry | null {
    const show = groundMix > 0.015;
    this.group.visible = show;
    if (!show) return null;
    if (!this.initialized) this.ensureInitialized();

    const enu = computeLocalEnuFrame(
      MARS_LANDING_SITE.latDeg,
      MARS_LANDING_SITE.lonDeg,
      marsBodyQuat
    );
    this.lastEnu = enu;
    this.group.position.set(0, 0, 0);
    this.group.quaternion.copy(enu.basisQuat);

    this.tmpInvEnu.copy(enu.basisQuat).invert();
    this.tmpSunLocal.copy(sunWorldDirFromMars).applyQuaternion(this.tmpInvEnu).normalize();
    if (this.sunsetMode) {
      // Iconic glowing blue Martian sunset poised cleanly above the western Jezero crater rim ridge!
      this.tmpSunLocal.set(-0.86, 0.165, -0.45).normalize();
    } else if (this.tmpSunLocal.y < 0.12) {
      this.tmpSunLocal.y = 0.38;
      this.tmpSunLocal.normalize();
    }

    this.lastSunAltDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(this.tmpSunLocal.y, -1, 1)));
    const dayMix = THREE.MathUtils.smoothstep(this.tmpSunLocal.y, -0.05, 0.25);
    this.skyDimFactor = THREE.MathUtils.clamp(0.45 + dayMix * 0.50, 0, 0.96);

    this.sunLight.position.copy(this.tmpSunLocal).multiplyScalar(48).add(this.sunLight.target.position);
    this.sunLight.intensity = THREE.MathUtils.lerp(0.85, 1.95, dayMix);
    this.ambientLight.intensity = THREE.MathUtils.lerp(0.38, 0.62, dayMix);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.45, 0.78, dayMix);

    this.atmoMat.uniforms.uSunDirLocal.value.copy(this.tmpSunLocal);
    this.atmoMat.uniforms.uOpacity.value = groundMix;

    this.dustOpacityUniform.value = groundMix * 0.35;

    this.sunSprite.position.copy(this.tmpSunLocal).multiplyScalar(2750);
    (this.sunSprite.material as THREE.SpriteMaterial).opacity = groundMix * 0.92;

    // Animated Phobos gliding west-to-east across the Martian sky
    const phAz = elapsedSec * 0.045 - 0.55;
    this.tmpPhobosLocal.set(Math.sin(phAz) * 0.72, 0.42 + Math.cos(phAz * 0.7) * 0.12, -Math.cos(phAz) * 0.55).normalize();
    this.phobosMesh.position.copy(this.tmpPhobosLocal).multiplyScalar(2650);
    this.phobosMesh.rotation.y = elapsedSec * 0.12;
    this.phobosMat.opacity = groundMix;

    // Gentle Perseverance Mastcam-Z pan & Ingenuity coaxial hover
    if (!this.roverGlbLoaded) {
      this.mastHead.rotation.y = Math.sin(elapsedSec * 0.42) * 0.55;
      this.mastHead.rotation.x = Math.sin(elapsedSec * 0.27) * 0.12;
      this.armGroup.rotation.x = Math.sin(elapsedSec * 0.32) * 0.08;
    }

    this.heliGroup.position.y = 2.2 + Math.sin(elapsedSec * 2.1) * 0.18;
    this.heliGroup.position.x = 5.4 + Math.cos(elapsedSec * 0.65) * 0.35;
    if (!this.heliGlbLoaded) {
      this.heliRotorTop.rotation.y = elapsedSec * 28.0;
      this.heliRotorBot.rotation.y = -elapsedSec * 28.0;
    } else {
      this.heliGroup.rotation.y = elapsedSec * 0.25;
    }
    this.rotorWashPoints.rotation.y = elapsedSec * 3.8;
    this.rotorWashPoints.position.x = this.heliGroup.position.x;
    this.dustPoints.rotation.y = elapsedSec * 0.015;
    if (this.dustDevilGroup) {
      const ddX = -72 + Math.sin(elapsedSec * 0.045) * 34;
      const ddZ = -165 + Math.cos(elapsedSec * 0.032) * 18;
      this.dustDevilGroup.position.set(ddX, marsTerrainHeightM(ddX, ddZ), ddZ);
      this.dustDevilGroup.rotation.y = elapsedSec * 1.45;
      this.dustDevilOpacityUniform.value = groundMix * THREE.MathUtils.lerp(0.05, 0.11, dayMix);
    }

    return {
      enu,
      sunAltDeg: this.lastSunAltDeg,
      phobosLocalDir: this.tmpPhobosLocal.clone(),
    };
  }
}
