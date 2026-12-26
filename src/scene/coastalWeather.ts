import * as THREE from 'three';
import { LineBasicNodeMaterial, NodeMaterial } from 'three/webgpu';
import {
  Fn,
  exp,
  float,
  length,
  mix,
  mod,
  positionLocal,
  positionView,
  smoothstep,
  vec3,
  vertexIndex,
} from 'three/tsl';
import { coastalEyeNode, type CoastalUniforms } from '../shaders/geltingSky.ts';
import { makeRandom } from './proceduralTextures.ts';

export const weatherModes = ['clear', 'fair', 'clouds', 'fog', 'rain', 'storm', 'auto'] as const;
export type WeatherMode = typeof weatherModes[number];
export const weatherLabels = { clear: 'Wolkenfrei', fair: 'Heiter', clouds: 'Wolkenfront', fog: 'Küstennebel', rain: 'Regen', storm: 'Sturm', auto: 'Auto' };

// Cloud cover, sea fog, precipitation and wind above the usual sea breeze.
const presets = {
  clear: new THREE.Vector4(0, 0, 0, 0),
  fair: new THREE.Vector4(0, 0, 0, 0),
  clouds: new THREE.Vector4(0.54, 0, 0, 0.21),
  fog: new THREE.Vector4(0.42, 1, 0, 0),
  rain: new THREE.Vector4(0.93, 0.07, 0.58, 0.33),
  storm: new THREE.Vector4(1, 0.12, 1, 1),
};
const cycle = ['clouds', 'rain', 'storm', 'rain', 'clouds', 'fog', 'fair'] as const;

export class CoastalWeather {
  readonly levels = presets.fair.clone();
  private readonly start = presets.fair.clone();
  private clearStart = 0;
  public clearSky = 0;
  private selection: WeatherMode = 'fair';
  private elapsed = 0;
  private step = 0;

  get mode() { return this.selection; }
  get label() {
    return this.selection === 'auto' ? `Auto · ${weatherLabels[cycle[this.step]]}` : weatherLabels[this.selection];
  }

  select(mode: WeatherMode): void {
    if (mode === this.selection) return;
    this.start.copy(this.levels);
    this.clearStart = this.clearSky;
    this.selection = mode;
    this.elapsed = this.step = 0;
  }

  advance(dt: number): void {
    this.elapsed += dt;
    const t = THREE.MathUtils.smoothstep(this.elapsed, 0, 5);
    this.clearSky = THREE.MathUtils.lerp(this.clearStart, this.selection === 'clear' ? 1 : 0, t);
    if (this.selection === 'auto') {
      this.step = Math.floor(this.elapsed / 45) % cycle.length;
      const from = this.elapsed < 45 ? this.start : presets[cycle[(this.step + cycle.length - 1) % cycle.length]];
      this.levels.lerpVectors(from, presets[cycle[this.step]], THREE.MathUtils.smoothstep(this.elapsed % 45, 0, 16));
    } else {
      this.levels.lerpVectors(this.start, presets[this.selection], t);
    }
  }
}

// Only modify the dike's NodeMaterials. A scene-wide THREE.Fog would also affect the orbital handoff.
// Also eliminates the legacy GLSL `uCoastalHaze` undeclared-identifier error on horizon shaders.
export function addCoastalHaze(root: THREE.Group, weather: CoastalUniforms, extra: THREE.Material[]) {
  const materials = new Set(extra);
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Line)) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) materials.add(mat);
  });
  for (const mat of materials) {
    if (!(mat instanceof NodeMaterial)) continue;
    const baseColor = mat.colorNode;
    const hazeFactor = float(1.0).sub(exp(weather.uCoastalHaze.a.mul(positionView.z.negate()).negate()));
    if (baseColor) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      mat.colorNode = mix(baseColor as any, weather.uCoastalHaze.rgb, hazeFactor);
    }
  }
}

export function createCoastalRain(weather: CoastalUniforms) {
  const random = makeRandom(7324);
  const positions = new Float32Array(6200 * 6);
  for (let i = 0; i < positions.length; i += 6) {
    for (let j = 0; j < 3; j++) positions[i + j] = positions[i + j + 3] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new LineBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
  });

  const rainAlpha = Fn(() => {
    const eye = coastalEyeNode();
    const size = vec3(22.0, 15.0, 22.0);
    const p = vec3(
      positionLocal.x.mul(size.x),
      positionLocal.y.mul(size.y).sub(weather.uTime.mul(float(7.3).add(positionLocal.x.mul(2.1)))),
      positionLocal.z.mul(size.z)
    );
    const pxz = p.xz.sub(weather.uWind.mul(float(0.56).add(positionLocal.y.mul(0.18))));
    const shifted = vec3(pxz.x, p.y, pxz.y);
    const delta = mod(shifted.sub(eye).add(size.mul(0.5)), size).sub(size.mul(0.5));
    const range = length(delta);
    const end = vertexIndex.mod(2).toFloat();
    return float(1.0)
      .sub(smoothstep(6.0, 10.8, range))
      .mul(smoothstep(0.35, 1.4, range))
      .mul(float(0.38).add(end.mul(0.62)))
      .mul(float(1.0).sub(smoothstep(80.0, 240.0, eye.y)))
      .mul(smoothstep(-4.15, -3.97, eye.y.add(delta.y)));
  });

  material.positionNode = Fn(() => {
    const eye = coastalEyeNode();
    const size = vec3(22.0, 15.0, 22.0);
    const p = vec3(
      positionLocal.x.mul(size.x),
      positionLocal.y.mul(size.y).sub(weather.uTime.mul(float(7.3).add(positionLocal.x.mul(2.1)))),
      positionLocal.z.mul(size.z)
    );
    const pxz = p.xz.sub(weather.uWind.mul(float(0.56).add(positionLocal.y.mul(0.18))));
    const shifted = vec3(pxz.x, p.y, pxz.y);
    const delta = mod(shifted.sub(eye).add(size.mul(0.5)), size).sub(size.mul(0.5));
    const end = vertexIndex.mod(2).toFloat();
    const streakScale = float(0.72).add(positionLocal.x.mul(0.52));
    const windStretch = float(1.0).add(weather.uConditions.w.mul(1.5));
    const streak = vec3(
      float(0.016).mul(streakScale).mul(windStretch),
      float(-0.093).mul(streakScale),
      float(0.048).mul(streakScale).mul(windStretch)
    );
    return eye.add(delta).add(streak.mul(end));
  })();

  material.colorNode = weather.uCoastalHaze.rgb.mul(1.65).add(vec3(0.075, 0.095, 0.125));
  material.opacityNode = rainAlpha().mul(float(0.23).add(weather.uConditions.z.mul(0.22))).mul(weather.uOpacity);

  const rain = new THREE.LineSegments(geometry, material);
  rain.frustumCulled = false;
  rain.renderOrder = 14;
  rain.visible = false;
  return rain;
}
