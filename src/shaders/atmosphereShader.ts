import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  max,
  mix,
  normalWorld,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import { attachUniforms } from './tslHelpers.ts';

export interface AtmosphereOptions {
  color: string;
  sunsetColor?: string;
  intensity: number;
  power: number;
}

export function createAtmosphereMaterial(opts: AtmosphereOptions) {
  const uSunPos = uniform(new THREE.Vector3(0, 0, 0));
  const uColor = uniform(new THREE.Color(opts.color));
  const uSunsetColor = uniform(new THREE.Color(opts.sunsetColor ?? opts.color));
  const uIntensity = uniform(opts.intensity);
  const uPower = uniform(opts.power);

  const mat = new MeshBasicNodeMaterial({
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const evalNode = Fn(() => {
    const N = normalWorld.normalize();
    const V = cameraPosition.sub(positionWorld).normalize();
    const L = uSunPos.sub(positionWorld).normalize();
    const c = clamp(dot(N.negate(), V), 0.0, 1.0);
    const limbBell = pow(float(1.0).sub(c), uPower.mul(0.55)).mul(smoothstep(0.0, 0.24, c));
    const ndotl = dot(N, L);
    const dayWeight = smoothstep(-0.28, 0.35, ndotl);
    const tw = ndotl.add(0.04).div(0.16);
    const twilight = exp(tw.mul(tw).negate());
    const airglowCol = mix(vec3(0.16, 0.46, 0.72), uColor, dayWeight);
    const scatterCol = mix(airglowCol, uSunsetColor, twilight.mul(0.72));
    const alpha = limbBell
      .mul(uIntensity)
      .mul(1.45)
      .mul(float(0.11).add(dayWeight.mul(0.89)).add(twilight.mul(0.35)));
    return { rgb: scatterCol.mul(alpha), a: alpha };
  });

  // Compute once via colorNode & opacityNode sharing the same analytical terms
  const N = normalWorld.normalize();
  const V = cameraPosition.sub(positionWorld).normalize();
  const L = uSunPos.sub(positionWorld).normalize();
  const c = clamp(dot(N.negate(), V), 0.0, 1.0);
  const limbBell = pow(float(1.0).sub(c), uPower.mul(0.55)).mul(smoothstep(0.0, 0.24, c));
  const ndotl = dot(N, L);
  const dayWeight = smoothstep(-0.28, 0.35, ndotl);
  const tw = ndotl.add(0.04).div(0.16);
  const twilight = exp(tw.mul(tw).negate());
  const airglowCol = mix(vec3(0.16, 0.46, 0.72), uColor, dayWeight);
  const scatterCol = mix(airglowCol, uSunsetColor, twilight.mul(0.72));
  const alpha = limbBell
    .mul(uIntensity)
    .mul(1.45)
    .mul(float(0.11).add(dayWeight.mul(0.89)).add(twilight.mul(0.35)));
  void evalNode;

  mat.colorNode = scatterCol.mul(alpha);
  mat.opacityNode = max(float(0.0), alpha);

  return attachUniforms(mat, {
    uSunPos,
    uColor,
    uSunsetColor,
    uIntensity,
    uPower,
  });
}
