import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  atan,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalWorld,
  normalize,
  positionLocal,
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
import { attachUniforms, tslFbm3D } from './tslHelpers.ts';

export function createSunPhotosphereMaterial() {
  const uTime = uniform(0);

  const mat = new MeshBasicNodeMaterial({
    toneMapped: false,
  });

  mat.colorNode = Fn(() => {
    const p = normalize(positionLocal).mul(4.2);
    const t = uTime.mul(0.08);
    const n1 = tslFbm3D(p.add(vec3(t, t.negate().mul(0.6), t.mul(0.4))), 3);
    const n2 = tslFbm3D(p.mul(2.6).sub(vec3(t.mul(1.1), t.mul(0.5), t.negate().mul(0.7))).add(n1.mul(0.65)), 3);
    const gran = clamp(n1.mul(0.6).add(n2.mul(0.55)), 0.0, 1.0);

    const spots = smoothstep(0.24, 0.36, gran);
    const faculae = smoothstep(0.68, 0.92, gran);

    const darkOrange = vec3(0.75, 0.22, 0.03);
    const midAmber = vec3(1.0, 0.58, 0.14);
    const hotGold = vec3(1.0, 0.9, 0.55);
    const whiteHot = vec3(1.18, 1.12, 0.96);

    let col = mix(darkOrange, midAmber, spots);
    col = mix(col, hotGold, smoothstep(0.36, 0.72, gran));
    col = mix(col, whiteHot, faculae);

    const V = normalize(cameraPosition.sub(positionWorld));
    const mu = clamp(dot(normalWorld.normalize(), V), 0.0, 1.0);
    const limb = pow(mu, 0.42);
    const edgeTint = vec3(1.0, 0.32, 0.05).mul(pow(max(float(0.0), float(1.0).sub(mu)), 3.0)).mul(0.95);
    return col.mul(float(0.42).add(limb.mul(0.78))).add(edgeTint);
  })();

  return attachUniforms(mat, { uTime });
}

export function createSunCoronaMaterial() {
  const uTime = uniform(0);

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const outNode = Fn(() => {
    const p = uv().sub(vec2(0.5)).mul(2.0);
    const r = length(p);
    If(r.greaterThan(1.0), () => {
      Discard();
    });
    const angle = atan(p.y, p.x);
    const rays = float(0.92)
      .add(sin(angle.mul(7.0).add(uTime.mul(0.45))).mul(0.05))
      .add(cos(angle.mul(13.0).sub(uTime.mul(0.32))).mul(0.03));

    const core = exp(r.mul(r).mul(-18.0));
    const inner = exp(r.mul(-5.2)).mul(0.65);
    const outer = pow(max(float(0.0), float(1.0).sub(r)), 3.4).mul(0.25).mul(rays);
    const alpha = clamp(core.add(inner).add(outer), 0.0, 1.0).mul(float(1.0).sub(smoothstep(0.85, 1.0, r)));
    const col = mix(vec3(1.0, 0.46, 0.12), vec3(1.0, 0.93, 0.72), clamp(core.add(inner.mul(0.5)), 0.0, 1.0));
    return vec4(col.mul(alpha).mul(1.15), alpha);
  })();

  mat.colorNode = outNode.rgb;
  mat.opacityNode = outNode.a;

  return attachUniforms(mat, { uTime });
}
