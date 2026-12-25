import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  abs,
  atan,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalWorld,
  normalize,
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
import type { NebulaDefinition, NebulaKind } from '../data/nebulaeData.ts';
import { attachUniforms } from './tslHelpers.ts';

const KIND_INDEX: Record<NebulaKind, number> = {
  emission: 0,
  reflection: 1,
  planetary: 2,
  supernova: 3,
  cluster: 4,
};

let cachedNebulaNoiseTex: THREE.DataTexture | null = null;

function getNebulaNoiseTexture(): THREE.DataTexture {
  if (cachedNebulaNoiseTex) return cachedNebulaNoiseTex;
  const N = 128;
  const grid = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const x = i % N;
    const y = (i / N) | 0;
    const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    grid[i] = h - Math.floor(h);
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const sx = (x + dx + N) % N;
          const sy = (y + dy + N) % N;
          sum += grid[sy * N + sx];
        }
      }
      const v = Math.max(0, Math.min(255, Math.round((sum / 9) * 255)));
      const idx = (y * N + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  cachedNebulaNoiseTex = tex;
  return tex;
}

export function createNebulaMaterial(
  nebula: NebulaDefinition,
  opts: { opacityScale?: number; is3D?: boolean } = {}
) {
  const uPrimary = uniform(new THREE.Color(nebula.primaryColor));
  const uSecondary = uniform(new THREE.Color(nebula.secondaryColor));
  const uAccent = uniform(new THREE.Color(nebula.accentColor));
  const uSeed = uniform(nebula.seed);
  const kind = KIND_INDEX[nebula.kind];
  const uKind = uniform(kind);
  const uOpacity = uniform(opts.opacityScale ?? 1.0);
  const uIs3D = uniform(opts.is3D ? 1.0 : 0.0);
  const uNoiseMap = texture(getNebulaNoiseTexture());

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const noise = (p: any) =>
    uNoiseMap.sample(vec2(p).mul(0.0625).add(vec2(uSeed.mul(0.037), uSeed.mul(0.071)))).r;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fbm = (pIn: any) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let sum: any = float(0.0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let amp: any = float(0.54);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let p: any = vec2(pIn);
    for (let i = 0; i < 3; i++) {
      sum = sum.add(amp.mul(noise(p)));
      const rx = p.x.mul(0.8).sub(p.y.mul(0.6));
      const ry = p.x.mul(0.6).add(p.y.mul(0.8));
      p = vec2(rx, ry).mul(2.03).add(vec2(1.7, 9.2));
      amp = amp.mul(0.5);
    }
    return sum.mul(1.06);
  };

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const p = uv().sub(vec2(0.5)).mul(2.0);
    const r = length(p);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const edgeFade = float(1.0).sub(smoothstep(0.25, 1.0, r));
    const ang = atan(p.y, p.x);

    const q = vec2(
      fbm(p.mul(2.2).add(vec2(uSeed.mul(0.11), 0.0))),
      fbm(p.mul(2.2).add(vec2(5.2, uSeed.mul(0.17))))
    );
    const n = fbm(p.mul(2.8).add(q.mul(1.6)));
    const ridge = float(1.0).sub(abs(fbm(p.mul(3.8).add(q.mul(1.4))).mul(2.0).sub(1.0)));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let col: any = vec3(0.0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let alpha: any = float(0.0);

    if (kind === 0) {
      const cloud = smoothstep(0.28, 0.85, n.mul(0.8).add(ridge.mul(0.35)))
        .mul(exp(r.mul(r).mul(-2.2)))
        .mul(float(1.0).sub(smoothstep(0.55, 0.82, fbm(p.mul(4.5).sub(q))).mul(0.45)));
      const core = exp(r.mul(r).mul(-6.5)).mul(float(0.65).add(n.mul(0.35)));
      col = mix(mix(uPrimary, uSecondary, smoothstep(0.15, 0.75, q.x)), uAccent, core.mul(0.65));
      alpha = cloud.mul(0.75).add(core.mul(0.55)).mul(edgeFade);
    } else if (kind === 1) {
      const veil = pow(max(n, float(0.001)), 1.25).mul(exp(r.mul(r).mul(-2.6)));
      const wisps = pow(max(ridge, float(0.001)), 2.1).mul(exp(r.mul(r).mul(-3.0)));
      col = mix(mix(uPrimary, uSecondary, wisps.mul(0.72).add(0.22)), uAccent, wisps.mul(0.25));
      alpha = veil.mul(0.82).add(wisps.mul(0.52)).mul(edgeFade);
    } else if (kind === 2) {
      const rWarp = r.add(n.sub(0.5).mul(0.14));
      const d1 = rWarp.sub(0.34).div(0.11);
      const d2 = rWarp.sub(0.49).div(0.095);
      const innerRing = exp(d1.mul(d1).negate());
      const outerRing = exp(d2.mul(d2).negate());
      const core = exp(r.mul(r).mul(-65.0));
      const cavity = exp(r.mul(r).mul(-5.5)).mul(0.35);
      col = uPrimary.mul(innerRing.add(cavity)).add(uSecondary.mul(outerRing)).add(uAccent.mul(core.mul(1.4)));
      alpha = innerRing.mul(0.78).add(outerRing.mul(0.65)).add(cavity).add(core).mul(edgeFade);
    } else if (kind === 3) {
      const ds = r.sub(0.54).add(n.sub(0.5).mul(0.18)).div(0.16);
      const shell = exp(ds.mul(ds).negate());
      const fil = pow(max(ridge, float(0.001)), 3.0).mul(float(0.35).add(shell.mul(0.65)));
      const sweep = float(0.55).add(sin(ang.mul(2.0).add(uSeed)).mul(0.45));
      col = mix(mix(uPrimary, uSecondary, smoothstep(0.3, 0.7, q.y)), uAccent, pow(max(ridge, float(0.001)), 4.0).mul(0.55));
      alpha = fil.mul(0.95).add(shell.mul(0.28)).mul(sweep).mul(edgeFade);
    } else {
      const halo = exp(r.mul(r).mul(-3.8)).mul(float(0.4).add(n.mul(0.6)));
      const sparkles = pow(max(float(0.0), noise(p.mul(14.0).add(uSeed)).sub(0.78)).mul(4.5), 2.2).mul(exp(r.mul(r).mul(-2.4)));
      col = mix(uPrimary, uSecondary, q.x).mul(halo.mul(0.55)).add(uAccent.mul(sparkles.mul(1.8)));
      alpha = halo.mul(0.42).add(sparkles.mul(0.8)).mul(edgeFade);
    }

    const V = normalize(cameraPosition.sub(positionWorld));
    const ndotv = abs(dot(normalWorld.normalize(), V));
    const viewFade = select(uIs3D.greaterThan(0.5), smoothstep(0.08, 0.48, ndotv), float(1.0));
    const layerScale = mix(float(0.92), float(0.76), uIs3D);
    const finalAlpha = clamp(alpha.mul(uOpacity).mul(layerScale).mul(viewFade), 0.0, 1.0);
    If(finalAlpha.lessThan(0.005), () => {
      Discard();
    });
    return vec4(col.mul(finalAlpha), finalAlpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;

  return attachUniforms(mat, {
    uPrimary,
    uSecondary,
    uAccent,
    uSeed,
    uKind,
    uOpacity,
    uIs3D,
    uNoiseMap,
  });
}
