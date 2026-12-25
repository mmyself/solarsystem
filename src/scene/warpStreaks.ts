import * as THREE from 'three';
import { LineBasicNodeMaterial } from 'three/webgpu';
import { Fn, attribute, clamp, float, mod, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import { attachUniforms } from '../shaders/tslHelpers.ts';
import { makeRandom } from './proceduralTextures.ts';

const NEG_Z = new THREE.Vector3(0, 0, -1);

export class WarpStreaks {
  public readonly group = new THREE.Group();
  private readonly material: THREE.Material & { uniforms: Record<string, { value: any }> };
  private readonly lines: THREE.LineSegments;
  private smoothedIntensity = 0;
  private scrollPhase = 0;
  private readonly tmpDir = new THREE.Vector3();

  constructor() {
    this.group.name = 'StarflightWarpStreaks';
    this.group.visible = false;

    const STREAK_COUNT = 240;
    const SPAN = 70.0;
    const positions = new Float32Array(STREAK_COUNT * 2 * 3);
    const ends = new Float32Array(STREAK_COUNT * 2);
    const seeds = new Float32Array(STREAK_COUNT * 2);
    const colors = new Float32Array(STREAK_COUNT * 2 * 3);

    const rnd = makeRandom(202612);
    const palette: Array<[number, number, number]> = [
      [1.0, 0.96, 0.90], // Warm white
      [1.0, 0.88, 0.68], // Pale gold
      [0.74, 0.87, 1.0], // Soft blue-white
      [0.88, 0.94, 1.0], // Clean silver-blue
    ];

    for (let i = 0; i < STREAK_COUNT; i++) {
      const ang = rnd() * Math.PI * 2;
      // Keep central axis clear so target object stays unobstructed
      const radius = 1.6 + Math.pow(rnd(), 0.72) * (14.0 - 1.6);
      const x = Math.cos(ang) * radius;
      const y = Math.sin(ang) * radius;
      const z0 = rnd() * SPAN;
      const seed = rnd();
      const [cr, cg, cb] = palette[i % palette.length];

      for (let v = 0; v < 2; v++) {
        const vi = i * 2 + v;
        positions[vi * 3] = x;
        positions[vi * 3 + 1] = y;
        positions[vi * 3 + 2] = z0;
        ends[vi] = v; // 0 = head, 1 = tail
        seeds[vi] = seed;
        colors[vi * 3] = cr;
        colors[vi * 3 + 1] = cg;
        colors[vi * 3 + 2] = cb;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const uIntensity = uniform(0.0);
    const uScroll = uniform(0.0);
    const uSpan = uniform(SPAN);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aEnd: any = attribute('aEnd', 'float');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aSeed: any = attribute('aSeed', 'float');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const aColor: any = attribute('aColor', 'vec3');

    const lineMat = new LineBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const evalPos = Fn(() => {
      const headZ = mod(positionLocal.z.add(uScroll.mul(float(0.7).add(aSeed.mul(0.6)))), uSpan).sub(60.0);
      const streakLen = float(1.4).add(uIntensity.mul(11.5).mul(float(0.6).add(aSeed.mul(0.8))));
      const z = headZ.sub(aEnd.mul(streakLen));
      return vec3(positionLocal.x, positionLocal.y, z);
    });
    const evalAlpha = Fn(() => {
      const headZ = mod(positionLocal.z.add(uScroll.mul(float(0.7).add(aSeed.mul(0.6)))), uSpan).sub(60.0);
      const streakLen = float(1.4).add(uIntensity.mul(11.5).mul(float(0.6).add(aSeed.mul(0.8))));
      const z = headZ.sub(aEnd.mul(streakLen));
      const farFade = smoothstep(-60.0, -40.0, z);
      const nearFade = float(1.0).sub(smoothstep(-2.0, 10.0, z));
      const tailTaper = float(1.0).sub(aEnd);
      return clamp(farFade.mul(nearFade).mul(tailTaper).mul(uIntensity).mul(0.65), 0.0, 1.0);
    });
    lineMat.positionNode = evalPos();
    const alphaNode = evalAlpha();
    lineMat.colorNode = vec3(aColor).mul(alphaNode);
    lineMat.opacityNode = alphaNode;
    this.material = attachUniforms(lineMat, { uIntensity, uScroll, uSpan });

    this.lines = new THREE.LineSegments(geo, this.material);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 50;
    this.group.add(this.lines);
  }

  public update(
    dt: number,
    cameraPos: THREE.Vector3,
    travelDir: THREE.Vector3,
    intensity: number,
    inXr: boolean
  ): void {
    const target = inXr ? 0 : Math.max(0, Math.min(1, intensity));
    const damp = 1 - Math.exp(-10 * Math.max(0, dt));
    this.smoothedIntensity += (target - this.smoothedIntensity) * damp;

    if (this.smoothedIntensity < 0.008) {
      this.group.visible = false;
      this.material.uniforms.uIntensity.value = 0;
      return;
    }

    this.group.visible = true;
    this.scrollPhase += Math.max(0, dt) * (18 + 65 * this.smoothedIntensity);
    this.material.uniforms.uIntensity.value = this.smoothedIntensity;
    this.material.uniforms.uScroll.value = this.scrollPhase;

    this.group.position.copy(cameraPos);
    if (travelDir.lengthSq() > 1e-6) {
      this.tmpDir.copy(travelDir).normalize();
      this.group.quaternion.setFromUnitVectors(NEG_Z, this.tmpDir);
    }
  }
}
