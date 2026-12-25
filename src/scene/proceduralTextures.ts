import * as THREE from 'three';

export function makeRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function makePerm(seed: number): Uint8Array {
  const rnd = makeRandom(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  return p;
}

function valueNoise(x: number, y: number, grid: number, perm: Uint8Array): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const h = (a: number, b: number) => {
    const ax = ((a % grid) + grid) % grid;
    const by = ((b % grid) + grid) % grid;
    return perm[(perm[ax & 255] + by) & 255] / 255;
  };
  const n00 = h(xi, yi);
  const n10 = h(xi + 1, yi);
  const n01 = h(xi, yi + 1);
  const n11 = h(xi + 1, yi + 1);
  return (n00 * (1 - u) + n10 * u) * (1 - v) + (n01 * (1 - u) + n11 * u) * v;
}

export function fbm2D(nx: number, ny: number, perm: Uint8Array, octaves = 4, baseFreq = 4): number {
  let sum = 0;
  let norm = 0;
  let amp = 1;
  let f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(nx * f, ny * f, f, perm);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cOut = new THREE.Color();

function sampleGradient(stops: Array<[number, string]>, t: number): THREE.Color {
  const clamped = Math.min(1, Math.max(0, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped <= t1) {
      const k = t1 === t0 ? 0 : (clamped - t0) / (t1 - t0);
      _cA.set(c0);
      _cB.set(c1);
      return _cOut.copy(_cA).lerp(_cB, k);
    }
  }
  return _cOut.set(stops[stops.length - 1][1]);
}

export function createSolidDataTexture(r: number, g: number, b: number, a = 255): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createPlanetFallbackTexture(opts: {
  stops: Array<[number, string]>;
  seed: number;
  bands?: number;
  turbulence?: number;
  poles?: number;
  octaves?: number;
}): THREE.CanvasTexture {
  // Fast 64x32 procedural fallback; real 1k-4k textures replace this shortly after boot
  const W = 64;
  const H = 32;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const perm = makePerm(opts.seed);
  const octaves = opts.octaves ?? 3;
  const bands = opts.bands ?? 0;
  const turb = opts.turbulence ?? 0;
  const poles = opts.poles ?? 0;

  for (let y = 0; y < H; y++) {
    const ny = y / H;
    const lat = (ny - 0.5) * Math.PI;
    const stretch = 1 / Math.max(0.25, Math.cos(lat));
    for (let x = 0; x < W; x++) {
      const nx = x / W;
      const n = fbm2D(nx, ny * 0.5 + 0.25, perm, octaves, 4);
      let t = n;
      if (bands > 0) {
        t = 0.5 + 0.5 * Math.sin((ny * bands + (n - 0.5) * turb) * Math.PI * 2);
        t = t * 0.82 + n * 0.18;
      }
      const col = sampleGradient(opts.stops, t);
      let r = col.r;
      let g = col.g;
      let b = col.b;
      if (poles > 0) {
        const d = Math.abs(ny - 0.5) * 2;
        const k = Math.max(0, (d - (1 - poles)) / poles);
        const cap = Math.min(1, k * k * (1 + (n - 0.5) * 0.6 * stretch));
        r += (1 - r) * cap;
        g += (1 - g) * cap;
        b += (1 - b) * cap;
      }
      const i = (y * W + x) * 4;
      img.data[i] = r * 255;
      img.data[i + 1] = g * 255;
      img.data[i + 2] = b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function createRingFallbackColorTexture(stops: Array<[number, string]>, seed: number): THREE.CanvasTexture {
  const W = 512;
  const H = 4;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const perm = makePerm(seed);
  for (let x = 0; x < W; x++) {
    const t = x / W;
    const n = fbm2D(t, 0.5, perm, 4, 9);
    const col = sampleGradient(stops, n * 0.75 + t * 0.25);
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      img.data[i] = col.r * 255;
      img.data[i + 1] = col.g * 255;
      img.data[i + 2] = col.b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRingFallbackPatternTexture(seed: number): THREE.CanvasTexture {
  const W = 512;
  const H = 4;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const perm = makePerm(seed);
  for (let x = 0; x < W; x++) {
    const t = x / W;
    const n = fbm2D(t, 0.5, perm, 5, 10);
    let a = 0.88 * (0.4 + n * 0.8);
    a *= 0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 9 + n * 3));
    // Cassini Division gap around ~0.62
    const cassini = Math.exp(-Math.pow((t - 0.61) / 0.032, 2));
    a *= 1 - cassini * 0.92;
    const v = Math.min(255, Math.max(0, Math.round(a * 255)));
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export function createMilkyWayFallbackTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const perm = makePerm(2024);
  const dustPerm = makePerm(4048);

  for (let y = 0; y < H; y++) {
    const b = (y / H - 0.5) * 2;
    for (let x = 0; x < W; x++) {
      const nx = x / W;
      const l = (nx - 0.5) * 2;
      const bulge = Math.exp(-(l * l) / 0.045);
      const sigma = 0.055 + 0.075 * bulge;
      let v = Math.exp(-(b * b) / (2 * sigma * sigma));
      v *= 0.25 + 0.75 * Math.exp(-(l * l) / 0.55);
      const n = fbm2D(nx, (b * 0.5 + 0.5) * 0.5 + 0.25, perm, 4, 6);
      v *= 0.45 + 1.1 * n;
      const dust = fbm2D(nx, (b * 0.5 + 0.5) * 0.5 + 0.25, dustPerm, 4, 10);
      v *= 1 - 0.75 * Math.exp(-Math.pow((b + 0.012) / 0.022, 2)) * Math.max(0, dust - 0.35) * 2.2;
      v = Math.max(0, Math.min(1, v));

      const warm = Math.min(1, bulge * 0.9 + v * 0.35);
      const r = Math.min(1, v * (0.62 + 0.38 * warm));
      const g = Math.min(1, v * (0.6 + 0.22 * warm));
      const bl = Math.min(1, v * (0.72 - 0.05 * warm));
      const i = (y * W + x) * 4;
      img.data[i] = r * 255;
      img.data[i + 1] = g * 255;
      img.data[i + 2] = bl * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
