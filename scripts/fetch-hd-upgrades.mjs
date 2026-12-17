import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const TEX_DIR = path.join(ROOT, 'public', 'textures');
const HERO_DIR = path.join(TEX_DIR, 'hero');
const CACHE_DIR = path.join(ROOT, '.cache', 'hd-upgrades');

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(HERO_DIR, { recursive: true });
fs.mkdirSync(CACHE_DIR, { recursive: true });

async function fetchToFile(url, dest, minBytes = 10_000) {
  if (fs.existsSync(dest) && fs.statSync(dest).size >= minBytes) return;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await execFileAsync('curl', ['-fsSL', '--max-time', '90', '-o', dest, url]);
      if (fs.existsSync(dest) && fs.statSync(dest).size >= minBytes) return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
  throw lastErr ?? new Error(`Failed downloading ${url}`);
}

function resizeJpeg(src, dest, maxW, maxH, exact = false, q = '3') {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 20_000) return;
  const vf = exact
    ? `scale=${maxW}:${maxH}:flags=lanczos`
    : `scale='min(${maxW},iw)':'min(${maxH},ih)':force_original_aspect_ratio=decrease:flags=lanczos`;
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-vf', vf, '-q:v', q, dest], {
    stdio: 'inherit',
  });
}

async function fetchPlanetary4K() {
  const jupRaw = path.join(CACHE_DIR, '8k_jupiter.jpg');
  const satRaw = path.join(CACHE_DIR, '8k_saturn.jpg');
  console.log('1/3 Fetching 4K Jupiter & Saturn maps...');
  await Promise.all([
    fetchToFile('https://www.solarsystemscope.com/textures/download/8k_jupiter.jpg', jupRaw, 100_000),
    fetchToFile('https://www.solarsystemscope.com/textures/download/8k_saturn.jpg', satRaw, 100_000),
  ]);
  resizeJpeg(jupRaw, path.join(TEX_DIR, 'jupiter_4k.jpg'), 4096, 2048, true, '2');
  resizeJpeg(satRaw, path.join(TEX_DIR, 'saturn_4k.jpg'), 4096, 2048, true, '2');
}

async function fetchHeroTextures() {
  console.log('2/3 Fetching on-demand 2K-3K Hero Nebula & Galaxy textures (JWST / Hubble / ESO / NOIRLab)...');
  const heroes = [
    ['carina_4k.jpg', 'https://cdn.esawebb.org/archives/images/large/weic2205a.jpg'],
    ['orion_4k.jpg', 'https://cdn.esawebb.org/archives/images/large/weic2322a.jpg'],
    ['eagle_4k.jpg', 'https://cdn.esawebb.org/archives/images/large/weic2216b.jpg'],
    ['rho-ophiuchi_4k.jpg', 'https://cdn.esawebb.org/archives/images/large/weic2316a.jpg'],
    ['helix_4k.jpg', 'https://cdn.eso.org/images/large/eso0907a.jpg'],
    ['andromeda_4k.jpg', 'https://storage.noirlab.edu/media/archives/images/large/noao-m31fsqblock.jpg'],
    ['whirlpool_4k.jpg', 'https://cdn.esawebb.org/archives/images/large/weic2321a.jpg'],
    ['sombrero_4k.jpg', 'https://cdn.esawebb.org/archives/images/large/weic2427a.jpg'],
    ['centaurus-a_4k.jpg', 'https://cdn.eso.org/images/large/eso1221a.jpg'],
    ['galactic-center_4k.jpg', 'https://cdn.eso.org/images/large/eso1339g.jpg'],
  ];

  // Bounded concurrency (4 downloads at a time)
  let idx = 0;
  async function worker() {
    while (idx < heroes.length) {
      const [outName, url] = heroes[idx++];
      const dest = path.join(HERO_DIR, outName);
      if (fs.existsSync(dest) && fs.statSync(dest).size > 20_000) {
        console.log(`  ✓ ${outName} already present`);
        continue;
      }
      const raw = path.join(CACHE_DIR, `raw_${outName}`);
      await fetchToFile(url, raw, 25_000);
      resizeJpeg(raw, dest, 2560, 2560, false, '3');
      const sz = (fs.statSync(dest).size / 1024).toFixed(0);
      console.log(`  ✓ ${outName} (${sz} KB)`);
    }
  }
  await Promise.all(Array.from({ length: 4 }, () => worker()));
}

async function fetchJezero2K() {
  const dest = path.join(TEX_DIR, 'mars_jezero_2k.jpg');
  if (fs.existsSync(dest) && fs.statSync(dest).size > 40_000) {
    console.log('3/3 mars_jezero_2k.jpg already present');
    return;
  }
  console.log('3/3 Fetching Mars Jezero Crater z=7 2K color patch...');
  const z = 7;
  const x0 = 180;
  const x1 = 187;
  const y0 = 48;
  const y1 = 55;
  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;
  const files = [];
  const tasks = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y - y0) * cols + (x - x0);
      const tilePath = path.join(CACHE_DIR, `jezero_z${z}_${y}_${x}.jpg`);
      files[i] = tilePath;
      const url = `https://trek.nasa.gov/tiles/Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m/1.0.0/default/default028mm/${z}/${y}/${x}.jpg`;
      tasks.push({ url, tilePath });
    }
  }
  let cursor = 0;
  async function worker() {
    while (cursor < tasks.length) {
      const t = tasks[cursor++];
      await fetchToFile(t.url, t.tilePath, 200);
    }
  }
  await Promise.all(Array.from({ length: 12 }, () => worker()));

  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  for (const f of files) args.push('-i', f);
  const inputs = files.map((_, i) => `[${i}:v]`).join('');
  const layout = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      layout.push(`${c * 256}_${r * 256}`);
    }
  }
  args.push('-filter_complex', `${inputs}xstack=inputs=${files.length}:layout=${layout.join('|')}[v]`, '-map', '[v]', '-q:v', '2', dest);
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
  console.log(`  ✓ mars_jezero_2k.jpg (${(fs.statSync(dest).size / 1024).toFixed(0)} KB)`);
}

await fetchPlanetary4K();
await fetchHeroTextures();
await fetchJezero2K();
console.log('✓ All HD upgrade textures ready.');
