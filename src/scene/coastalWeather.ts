import * as THREE from 'three';
import { coastalEyeGLSL, type CoastalUniforms } from '../shaders/geltingSky.ts';
import { makeRandom } from './proceduralTextures.ts';

export const weatherModes = ['fair', 'clouds', 'fog', 'rain', 'storm', 'auto'] as const;
export type WeatherMode = typeof weatherModes[number];
export const weatherLabels = { fair: 'Heiter', clouds: 'Wolkenfront', fog: 'Küstennebel', rain: 'Regen', storm: 'Sturm', auto: 'Auto' };

// Cloud cover, sea fog, precipitation and wind above the usual sea breeze.
const presets = {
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
    this.selection = mode;
    this.elapsed = this.step = 0;
  }

  advance(dt: number): void {
    this.elapsed += dt;
    if (this.selection === 'auto') {
      this.step = Math.floor(this.elapsed / 45) % cycle.length;
      const from = this.elapsed < 45 ? this.start : presets[cycle[(this.step + cycle.length - 1) % cycle.length]];
      this.levels.lerpVectors(from, presets[cycle[this.step]], THREE.MathUtils.smoothstep(this.elapsed % 45, 0, 16));
    } else {
      this.levels.lerpVectors(this.start, presets[this.selection], THREE.MathUtils.smoothstep(this.elapsed, 0, 5));
    }
  }
}

// Only modify the dike's materials. A scene-wide THREE.Fog would also affect the orbital handoff.
export function addCoastalHaze(root: THREE.Group, weather: CoastalUniforms, extra: THREE.Material[]) {
  const materials = new Set(extra);
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Line)) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) materials.add(mat);
  });
  for (const mat of materials) {
    const compile = mat.onBeforeCompile;
    const key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => `${key}:coastal-haze`;
    mat.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      if (!shader.uniforms.uCoastalHaze) {
        shader.uniforms.uCoastalHaze = weather.uCoastalHaze;
        shader.fragmentShader = 'uniform vec4 uCoastalHaze;\n' + shader.fragmentShader;
      }
      // Reciprocal clip W is independent of the renderer's logarithmic depth buffer.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <tonemapping_fragment>', `
          float hazeDepth = uCoastalHaze.a / max(gl_FragCoord.w, 0.00001);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uCoastalHaze.rgb, 1.0 - exp(-hazeDepth));
          #include <tonemapping_fragment>
        `);
    };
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
  const material = new THREE.ShaderMaterial({
    uniforms: weather,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      ${coastalEyeGLSL}
      uniform vec4 uConditions;
      uniform float uTime;
      uniform vec2 uWind;
      varying float vAlpha;
      void main() {
        vec3 eye = coastalEye();
        vec3 size = vec3(22.0, 15.0, 22.0);
        vec3 p = position * size;
        p.y -= uTime * (7.3 + 2.1 * position.x);
        p.xz -= uWind * (0.56 + 0.18 * position.y);
        vec3 delta = mod(p - eye + size * 0.5, size) - size * 0.5;
        float range = length(delta);
        float end = float(gl_VertexID % 2);
        vAlpha = (1.0 - smoothstep(6.0, 10.8, range)) * smoothstep(0.35, 1.4, range)
               * (0.38 + 0.62 * end) * (1.0 - smoothstep(80.0, 240.0, eye.y));
        vec3 streak = vec3(0.016, -0.093, 0.048) * (0.72 + position.x * 0.52);
        streak.xz *= 1.0 + 1.5 * uConditions.w;
        vAlpha *= smoothstep(-4.15, -3.97, eye.y + delta.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(eye + delta + end * streak, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform vec4 uCoastalHaze;
      uniform vec4 uConditions;
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(uCoastalHaze.rgb * 1.65 + vec3(0.075, 0.095, 0.125),
                            vAlpha * (0.23 + 0.22 * uConditions.z) * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const rain = new THREE.LineSegments(geometry, material);
  rain.frustumCulled = false;
  rain.renderOrder = 14;
  rain.visible = false;
  return rain;
}
