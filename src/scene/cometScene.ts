import * as THREE from 'three';
import { MeshBasicNodeMaterial, SpriteNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  fract,
  instancedBufferAttribute,
  length,
  mix,
  normalWorld,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { attachUniforms, createInstancedSpriteCloud, createPixelScaledSpriteScale } from '../shaders/tslHelpers.ts';
import { DAY_MS, type Vec3D, vec3d } from '../core/coordinates.ts';
import type { ScaleSystem } from '../core/scaleSystem.ts';
import { makeRandom } from './proceduralTextures.ts';

export const COMET_INFO = {
  id: 'comet',
  name: 'Komet 67P / Halley-Klasse',
  subtitle: 'Aktiver Komet · Ionen- & Staubschweif',
  description:
    'Zweilappiger Eiskern aus Wassereis und dunklem Kohlenstoffstaub. Im Sonnenwind verdampfen Gase zu einem geraden blauen Ionenschweif exakt von der Sonne weg, während schwerere Staubkörner einen gekrümmten goldenen Schweif formen.',
  au: 2.38,
  orbitalDays: 2350,
  inclinationDeg: 18.4,
  facts: {
    Kern: '~4,3 × 2,6 km (zweilappig)',
    Sonnenabstand: '~2,38 AE (elliptische Bahn)',
    Ionenschweif: 'Gerade (CO⁺-Plasma, bläulich)',
    Staubschweif: 'Leicht gekrümmt (Reflektierter Staub)',
  },
} as const;

function createComaGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(235, 252, 255, 1.0)');
  g.addColorStop(0.22, 'rgba(130, 225, 255, 0.72)');
  g.addColorStop(0.58, 'rgba(70, 155, 235, 0.20)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildIcyNucleusBump(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const rnd = makeRandom(676701);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 42; i++) {
    const x = rnd() * 128;
    const y = rnd() * 128;
    const r = 3 + rnd() * 12;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(30,30,30,0.7)');
    g.addColorStop(0.75, 'rgba(185,185,185,0.4)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createTailShader(colA: THREE.Color, colB: THREE.Color, opacity: number) {
  const uTime = uniform(0);
  const uOpacity = uniform(opacity);
  const uColA = uniform(colA);
  const uColB = uniform(colB);
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const outNode = Fn(() => {
    const vUv = uv();
    const fromHead = smoothstep(0.0, 0.88, vUv.y).mul(float(1.0).sub(smoothstep(0.92, 1.0, vUv.y)));
    const V = normalize(cameraPosition.sub(positionWorld));
    const rimSoft = pow(abs(dot(normalWorld.normalize(), V)), 1.25);
    const filaments = float(0.65).add(sin(vUv.x.mul(24.0).add(vUv.y.mul(8.0)).sub(uTime.mul(1.4))).mul(0.35));
    const alpha = fromHead.mul(rimSoft).mul(filaments).mul(uOpacity);
    If(alpha.lessThan(0.004), () => {
      Discard();
    });
    const col = mix(uColA, uColB, float(1.0).sub(vUv.y));
    return vec4(col.mul(alpha).mul(1.3), alpha);
  })();
  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;
  return attachUniforms(mat, { uTime, uOpacity, uColA, uColB });
}

export class CometScene {
  public readonly pivot = new THREE.Group();
  public readonly hitMesh: THREE.Mesh;
  public readonly worldPos: Vec3D = vec3d(0, 0, 0);

  private initialized = false;
  private detailGroup = new THREE.Group();
  private nucleusGroup = new THREE.Group();
  private comaSprite: THREE.Sprite;
  private ionTailPivot = new THREE.Group();
  private dustTailPivot = new THREE.Group();
  private ionTailMat!: THREE.Material & { uniforms: Record<string, { value: any }> };
  private dustTailMat!: THREE.Material & { uniforms: Record<string, { value: any }> };
  private dustGrainMat!: THREE.Material & { uniforms: Record<string, { value: any }> };

  private readonly tmpVelDir = new THREE.Vector3();
  private readonly tmpAntiSun = new THREE.Vector3();
  private readonly tmpCometPos = new THREE.Vector3();
  private readonly tmpCurvedDir = new THREE.Vector3();

  constructor() {
    this.pivot.name = 'Comet_67P';

    this.hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.hitMesh.userData.bodyId = 'comet';
    this.pivot.add(this.hitMesh);

    const comaTex = createComaGlowTexture();
    this.comaSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: comaTex,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.comaSprite.scale.setScalar(0.62);
    this.pivot.add(this.comaSprite);

    this.detailGroup.visible = false;
    this.pivot.add(this.detailGroup);
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    const nucleusMat = new THREE.MeshStandardMaterial({
      color: 0x3b404c,
      bumpMap: buildIcyNucleusBump(),
      bumpScale: 0.018,
      roughness: 0.92,
      metalness: 0.08,
    });

    // Bilobed "rubber-duck" comet nucleus
    const bigLobe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 2), nucleusMat);
    bigLobe.scale.set(1.22, 0.92, 0.88);
    bigLobe.position.set(-0.042, 0, 0);

    const smallLobe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.056, 2), nucleusMat);
    smallLobe.scale.set(1.08, 0.92, 0.85);
    smallLobe.position.set(0.062, 0.018, 0.01);
    this.nucleusGroup.add(bigLobe, smallLobe);
    this.detailGroup.add(this.nucleusGroup);

    // 1. Straight glowing blue CO+ Ion Tail
    const ionGeo = new THREE.ConeGeometry(0.14, 3.8, 22, 1, true);
    ionGeo.translate(0, 1.9, 0);
    ionGeo.rotateX(Math.PI / 2);
    this.ionTailMat = createTailShader(
      new THREE.Color(0x7be0ff),
      new THREE.Color(0x2866ff),
      0.56
    );
    const ionMesh = new THREE.Mesh(ionGeo, this.ionTailMat);
    this.ionTailPivot.add(ionMesh);
    this.detailGroup.add(this.ionTailPivot);

    // 2. Broader slightly curved warm-gold Dust Tail + sparkling particles
    const dustGeo = new THREE.ConeGeometry(0.28, 3.0, 22, 1, true);
    dustGeo.translate(0, 1.5, 0);
    dustGeo.rotateX(Math.PI / 2);
    this.dustTailMat = createTailShader(
      new THREE.Color(0xffe9ba),
      new THREE.Color(0xd1954d),
      0.42
    );
    const dustMesh = new THREE.Mesh(dustGeo, this.dustTailMat);
    this.dustTailPivot.add(dustMesh);

    const PCOUNT = 360;
    const pPos = new Float32Array(PCOUNT * 3);
    const pPhase = new Float32Array(PCOUNT);
    const pSize = new Float32Array(PCOUNT);
    const rnd = makeRandom(67991);
    for (let i = 0; i < PCOUNT; i++) {
      const a = rnd() * Math.PI * 2;
      const spread = 0.018 + rnd() * 0.08;
      pPos[i * 3] = Math.cos(a) * spread;
      pPos[i * 3 + 1] = Math.sin(a) * spread;
      pPos[i * 3 + 2] = 0.04 + rnd() * 3.0;
      pPhase[i] = rnd();
      pSize[i] = 1.6 + rnd() * 3.0;
    }
    const posAttr = new THREE.InstancedBufferAttribute(pPos, 3);
    const phaseAttr = new THREE.InstancedBufferAttribute(pPhase, 1);
    const sizeAttr = new THREE.InstancedBufferAttribute(pSize, 1);
    const uTime = uniform(0);
    const uOpacity = uniform(0.9);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aPos: any = instancedBufferAttribute(posAttr, 'vec3');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aPhase: any = instancedBufferAttribute(phaseAttr, 'float');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aSize: any = instancedBufferAttribute(sizeAttr, 'float');
    const flow = fract(aPhase.add(uTime.mul(0.16)));
    const dustMat = new SpriteNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    dustMat.sizeAttenuation = false;
    dustMat.positionNode = vec3(
      aPos.x.mul(float(0.4).add(flow.mul(3.2))).add(flow.mul(flow).mul(0.24)),
      aPos.y.mul(float(0.4).add(flow.mul(2.8))),
      float(0.04).add(flow.mul(3.1))
    );
    dustMat.scaleNode = createPixelScaledSpriteScale(clamp(aSize.mul(float(1.2).sub(flow.mul(0.5))), 1.0, 4.5));
    const grainOut = Fn(() => {
      const r = length(uv().sub(vec2(0.5)).mul(2.0));
      If(r.greaterThan(1.0), () => {
        Discard();
      });
      const vAlpha = smoothstep(0.0, 0.10, flow).mul(float(1.0).sub(smoothstep(0.45, 1.0, flow)));
      const spark = float(1.0).sub(smoothstep(0.1, 1.0, r)).mul(vAlpha).mul(uOpacity);
      If(spark.lessThan(0.005), () => {
        Discard();
      });
      return vec4(vec3(0.96, 0.92, 0.80).mul(spark), spark);
    })();
    dustMat.colorNode = grainOut.rgb;
    dustMat.opacityNode = grainOut.a;
    this.dustGrainMat = attachUniforms(dustMat, { uTime, uOpacity });
    this.dustTailPivot.add(createInstancedSpriteCloud(pPhase.length, dustMat));
    this.detailGroup.add(this.dustTailPivot);
  }

  public computeWorldPos(simDate: Date, scaleSystem: ScaleSystem, out = this.worldPos): Vec3D {
    const days = (simDate.getTime() - Date.UTC(2000, 0, 1, 12, 0, 0)) / DAY_MS;
    const angle = -0.72 + days * ((Math.PI * 2) / COMET_INFO.orbitalDays);
    const inc = THREE.MathUtils.degToRad(COMET_INFO.inclinationDeg);
    const r = scaleSystem.mapBeltRadius(COMET_INFO.au) * (0.86 + 0.22 * Math.cos(angle));
    const yTilt = Math.sin(angle) * Math.sin(inc) * r;
    const planarR = r * Math.cos(inc * 0.35);

    out.x = Math.cos(angle) * planarR;
    out.y = yTilt;
    out.z = Math.sin(angle) * planarR;

    this.tmpVelDir.set(-Math.sin(angle), Math.cos(angle) * Math.sin(inc), Math.cos(angle)).normalize();
    return out;
  }

  public update(
    simDate: Date,
    elapsedSec: number,
    scaleSystem: ScaleSystem,
    originWorldPos: Vec3D,
    cameraWorldPos: THREE.Vector3,
    sunWorldPos: THREE.Vector3
  ): void {
    this.computeWorldPos(simDate, scaleSystem, this.worldPos);
    if (scaleSystem.lineupMix > 0.25) {
      this.pivot.visible = false;
      return;
    }
    this.pivot.visible = true;
    this.pivot.position.set(
      this.worldPos.x - originWorldPos.x,
      this.worldPos.y - originWorldPos.y,
      this.worldPos.z - originWorldPos.z
    );

    const distCam = cameraWorldPos.distanceTo(this.pivot.position);
    const showDetail = distCam < 38.0;
    this.comaSprite.scale.setScalar(distCam < 6.0 ? 0.42 : 0.72);

    if (showDetail) {
      if (!this.initialized) this.ensureInitialized();
      this.detailGroup.visible = true;
      this.nucleusGroup.rotation.y = elapsedSec * 0.22;
      this.nucleusGroup.rotation.x = elapsedSec * 0.08;

      this.tmpCometPos.copy(this.pivot.position);
      this.tmpAntiSun.subVectors(this.tmpCometPos, sunWorldPos).normalize();
      this.ionTailPivot.lookAt(
        this.tmpCometPos.x + this.tmpAntiSun.x,
        this.tmpCometPos.y + this.tmpAntiSun.y,
        this.tmpCometPos.z + this.tmpAntiSun.z
      );

      // Dust tail sweeps ~15 deg behind anti-sun vector along trailing orbital direction
      this.tmpCurvedDir.copy(this.tmpAntiSun).addScaledVector(this.tmpVelDir, -0.28).normalize();
      this.dustTailPivot.lookAt(
        this.tmpCometPos.x + this.tmpCurvedDir.x,
        this.tmpCometPos.y + this.tmpCurvedDir.y,
        this.tmpCometPos.z + this.tmpCurvedDir.z
      );

      this.ionTailMat.uniforms.uTime.value = elapsedSec;
      this.dustTailMat.uniforms.uTime.value = elapsedSec;
      this.dustGrainMat.uniforms.uTime.value = elapsedSec;
    } else if (this.initialized) {
      this.detailGroup.visible = false;
    }
  }
}
