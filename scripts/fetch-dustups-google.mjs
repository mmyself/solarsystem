#!/usr/bin/env node
/**
 * Fetches georeferenced north-up Google Satellite mosaics for DUSTUPS Ranch
 * (Hudspeth County, West Texas: 30.817° N, -105.0899° W).
 *
 * Outputs:
 *   - public/textures/dustups-ranch.webp  (2048×2048, 2560 m span, z=17, radially color-matched to dustups.webp)
 *   - public/textures/dustups-core.webp   (2048×2048,  512 m span, z=19, ~0.25 m/px walkable core)
 */
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEX_DIR = path.join(ROOT, 'public', 'textures');

const LAT0 = 30.817;
const LON0 = -105.0899;
const M_PER_DEG_LAT = 110865.0;
const M_PER_DEG_LON = 111319.49 * Math.cos((LAT0 * Math.PI) / 180);
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const CONCURRENCY = 12;
const INNER_WARM_BLEND = 0.12;
const OUTER_WARM_BLEND = 0.92;

function lonLatToMercPx(lon, lat, z) {
  const n = 256 * 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const lr = (lat * Math.PI) / 180;
  const y = ((1 - Math.asinh(Math.tan(lr)) / Math.PI) / 2) * n;
  return [x, y];
}

async function fetchWithRetry(url, retries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * attempt));
      }
    }
  }
  throw lastErr;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

async function fetchNorthUpMosaic(spanM, zoom, outSize) {
  const halfM = spanM / 2;
  const minLon = LON0 - halfM / M_PER_DEG_LON;
  const maxLon = LON0 + halfM / M_PER_DEG_LON;
  const minLat = LAT0 - halfM / M_PER_DEG_LAT;
  const maxLat = LAT0 + halfM / M_PER_DEG_LAT;

  const [pxMinX, pxMinY] = lonLatToMercPx(minLon, maxLat, zoom); // NW
  const [pxMaxX, pxMaxY] = lonLatToMercPx(maxLon, minLat, zoom); // SE

  const tx0 = Math.floor(pxMinX / 256);
  const tx1 = Math.floor(pxMaxX / 256);
  const ty0 = Math.floor(pxMinY / 256);
  const ty1 = Math.floor(pxMaxY / 256);

  const coords = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      coords.push({ tx, ty });
    }
  }
  console.log(`Fetching span=${spanM}m z=${zoom}: ${coords.length} tiles (x:${tx0}..${tx1}, y:${ty0}..${ty1})...`);

  const composites = await mapLimit(coords, CONCURRENCY, async ({ tx, ty }) => {
    const url = `https://mt1.google.com/vt/lyrs=s&x=${tx}&y=${ty}&z=${zoom}`;
    const input = await fetchWithRetry(url);
    return { input, left: (tx - tx0) * 256, top: (ty - ty0) * 256 };
  });

  const fullW = (tx1 - tx0 + 1) * 256;
  const fullH = (ty1 - ty0 + 1) * 256;

  // Materialize stitched canvas first (never chain .composite().extract() on one sharp instance).
  const stitchedPng = await sharp({
    create: { width: fullW, height: fullH, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .composite(composites)
    .png()
    .toBuffer();

  const cropLeft = Math.round(pxMinX - tx0 * 256);
  const cropTop = Math.round(pxMinY - ty0 * 256);
  const cropW = Math.round(pxMaxX - pxMinX);
  const cropH = Math.round(pxMaxY - pxMinY);

  const { data, info } = await sharp(stitchedPng)
    .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
    .resize(outSize, outSize, { kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { data, width: info.width, height: info.height, channels: info.channels };
}

function rgbMean(data, channels) {
  let r = 0;
  let g = 0;
  let b = 0;
  const count = data.length / channels;
  for (let i = 0; i < data.length; i += channels) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  return [r / count, g / count, b / count];
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

async function computeOuterRegionMean() {
  const regPath = path.join(TEX_DIR, 'dustups.webp');
  const meta = await sharp(regPath).metadata();
  const w = meta.width;
  const h = meta.height;
  // dustups.webp covers 16384 m; central 2560 m is 2560 / 16384 = 15.625%
  const frac = 2560 / 16384;
  const cw = Math.round(w * frac);
  const ch = Math.round(h * frac);
  const left = Math.round((w - cw) / 2);
  const top = Math.round((h - ch) / 2);
  const { data, info } = await sharp(regPath)
    .extract({ left, top, width: cw, height: ch })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return rgbMean(data, info.channels);
}

async function main() {
  const regMean = await computeOuterRegionMean();
  console.log(`dustups.webp center 2560m RGB mean: [${regMean.map((v) => v.toFixed(1)).join(', ')}]`);

  // 1. Fetch 2560 m ranch mosaic (z=17 -> 2048x2048)
  const ranch = await fetchNorthUpMosaic(2560, 17, 2048);
  const gMean = rgbMean(ranch.data, ranch.channels);
  const ratios = [regMean[0] / gMean[0], regMean[1] / gMean[1], regMean[2] / gMean[2]];
  console.log(`Google 2560m RGB mean: [${gMean.map((v) => v.toFixed(1)).join(', ')}]`);
  console.log(`Color harmonization ratios: [${ratios.map((v) => v.toFixed(3)).join(', ')}]`);

  // Radially harmonize ranch mosaic so outer border merges smoothly with dustups.webp
  // while inner ~1150 m retains crisp natural Google colors with subtle warm blend (0.12).
  const ranchOut = Buffer.from(ranch.data);
  const rW = ranch.width;
  const rH = ranch.height;
  const rCh = ranch.channels;
  for (let y = 0; y < rH; y++) {
    const ny = (y / (rH - 1)) * 2 - 1;
    for (let x = 0; x < rW; x++) {
      const nx = (x / (rW - 1)) * 2 - 1;
      const rNorm = Math.min(1, Math.max(Math.abs(nx), Math.abs(ny)) * 0.65 + Math.hypot(nx, ny) * 0.35);
      const t = smoothstep(0.45, 0.98, rNorm);
      const blend = INNER_WARM_BLEND + (OUTER_WARM_BLEND - INNER_WARM_BLEND) * t;
      const mr = 1 + (ratios[0] - 1) * blend;
      const mg = 1 + (ratios[1] - 1) * blend;
      const mb = 1 + (ratios[2] - 1) * blend;
      const idx = (y * rW + x) * rCh;
      ranchOut[idx] = clampByte(ranchOut[idx] * mr);
      ranchOut[idx + 1] = clampByte(ranchOut[idx + 1] * mg);
      ranchOut[idx + 2] = clampByte(ranchOut[idx + 2] * mb);
    }
  }

  const ranchPath = path.join(TEX_DIR, 'dustups-ranch.webp');
  await sharp(ranchOut, { raw: { width: rW, height: rH, channels: rCh } })
    .webp({ quality: 90 })
    .toFile(ranchPath);
  console.log(`Wrote ${path.relative(ROOT, ranchPath)}`);

  // 2. Fetch 512 m core mosaic (z=19 -> 2048x2048, ~0.25 m/px)
  const core = await fetchNorthUpMosaic(512, 19, 2048);
  const coreOut = Buffer.from(core.data);
  const cCh = core.channels;
  const cmr = 1 + (ratios[0] - 1) * INNER_WARM_BLEND;
  const cmg = 1 + (ratios[1] - 1) * INNER_WARM_BLEND;
  const cmb = 1 + (ratios[2] - 1) * INNER_WARM_BLEND;
  for (let i = 0; i < coreOut.length; i += cCh) {
    coreOut[i] = clampByte(coreOut[i] * cmr);
    coreOut[i + 1] = clampByte(coreOut[i + 1] * cmg);
    coreOut[i + 2] = clampByte(coreOut[i + 2] * cmb);
  }

  const corePath = path.join(TEX_DIR, 'dustups-core.webp');
  await sharp(coreOut, { raw: { width: core.width, height: core.height, channels: cCh } })
    .webp({ quality: 92 })
    .toFile(corePath);
  console.log(`Wrote ${path.relative(ROOT, corePath)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
