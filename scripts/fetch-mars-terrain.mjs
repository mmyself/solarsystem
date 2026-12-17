import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const TEX_DIR = path.join(ROOT, 'public', 'textures');
const CACHE_DIR = path.join(ROOT, '.cache', 'mars-trek');

fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(CACHE_DIR, { recursive: true });

const VIKING_URL = (z, x, y) =>
  `https://trek.nasa.gov/tiles/Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m/1.0.0/default/default028mm/${z}/${y}/${x}.jpg`;
const MOLA_URL = (z, x, y) =>
  `https://trek.nasa.gov/tiles/Mars/EQ/Mars_MGS_MOLA_DEM_mosaic_global_463m_8/1.0.0/default/default028mm/${z}/${y}/${x}.png`;
const CELESTIA_MARS_NORMAL =
  'https://raw.githubusercontent.com/CelestiaProject/CelestiaContent/master/textures/hires/mars-normal.png';

async function fetchToFile(url, outPath) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await execFileAsync('curl', ['-sSfL', '--max-time', '25', '-o', outPath, url]);
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 350 * attempt));
    }
  }
  throw lastErr;
}

async function downloadTileGrid(name, urlFn, z, x0, x1, y0, y1, ext) {
  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;
  const files = [];

  const tasks = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = (y - y0) * cols + (x - x0);
      const tilePath = path.join(CACHE_DIR, `${name}_z${z}_${y}_${x}.${ext}`);
      files[idx] = tilePath;
      tasks.push({ url: urlFn(z, x, y), tilePath });
    }
  }

  // Bounded concurrency (12 at a time)
  let cursor = 0;
  async function worker() {
    while (cursor < tasks.length) {
      const t = tasks[cursor++];
      if (fs.existsSync(t.tilePath) && fs.statSync(t.tilePath).size > 200) continue;
      await fetchToFile(t.url, t.tilePath);
    }
  }
  await Promise.all(Array.from({ length: 12 }, () => worker()));
  return { cols, rows, files };
}

function stitchWithFfmpeg({ cols, rows, files }, outPath, { gray = false, q = '2' } = {}) {
  const args = ['-y'];
  for (const f of files) {
    args.push('-i', f);
  }
  const xstackInputs = files.map((_, i) => `[${i}:v]`).join('');
  const layoutParts = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      layoutParts.push(`${c * 256}_${r * 256}`);
    }
  }
  const isJpg = outPath.endsWith('.jpg') || outPath.endsWith('.jpeg');
  const postFilter = gray ? (isJpg ? ',format=gray,format=yuvj420p' : ',format=gray') : '';
  const filter = `${xstackInputs}xstack=inputs=${files.length}:layout=${layoutParts.join('|')}${postFilter}[v]`;
  args.push('-filter_complex', filter, '-map', '[v]');
  if (isJpg) args.push('-q:v', q);
  args.push(outPath);
  execFileSync('ffmpeg', args, { stdio: 'pipe' });
}

async function main() {
  console.log('1/5 Fetching Mars Viking 232m global 4K color mosaic (z=3, 16x8)...');
  const vikingGlobal = await downloadTileGrid('viking_global', VIKING_URL, 3, 0, 15, 0, 7, 'jpg');
  stitchWithFfmpeg(vikingGlobal, path.join(TEX_DIR, 'mars_4k.jpg'), { q: '2' });

  console.log('2/5 Fetching Mars MGS MOLA DEM 4K elevation mosaic (z=3, 16x8)...');
  const molaGlobal = await downloadTileGrid('mola_global', MOLA_URL, 3, 0, 15, 0, 7, 'png');
  stitchWithFfmpeg(molaGlobal, path.join(TEX_DIR, 'mars_mola_dem_4k.jpg'), { gray: true, q: '2' });

  console.log('3/5 Fetching Celestia hires Mars normal map -> mars_normal_4k.jpg...');
  const normalPng = path.join(CACHE_DIR, 'mars-normal.png');
  if (!fs.existsSync(normalPng) || fs.statSync(normalPng).size < 100000) {
    await fetchToFile(CELESTIA_MARS_NORMAL, normalPng);
  }
  execFileSync(
    'ffmpeg',
    ['-y', '-i', normalPng, '-vf', 'scale=4096:2048:flags=bicubic', '-q:v', '2', path.join(TEX_DIR, 'mars_normal_4k.jpg')],
    { stdio: 'pipe' }
  );

  console.log('4/5 Fetching Jezero Crater (Perseverance) detail color (z=6) & MOLA DEM (z=5)...');
  const jezeroColor = await downloadTileGrid('jezero_clr', VIKING_URL, 6, 90, 93, 24, 27, 'jpg');
  stitchWithFfmpeg(jezeroColor, path.join(TEX_DIR, 'mars_jezero_color.jpg'), { q: '2' });
  const jezeroDem = await downloadTileGrid('jezero_dem', MOLA_URL, 5, 45, 46, 12, 13, 'png');
  stitchWithFfmpeg(jezeroDem, path.join(TEX_DIR, 'mars_jezero_dem.png'), { gray: true });

  console.log('5/5 Fetching Gale Crater (Curiosity) detail color (z=6) & MOLA DEM (z=5)...');
  const galeColor = await downloadTileGrid('gale_clr', VIKING_URL, 6, 112, 115, 32, 35, 'jpg');
  stitchWithFfmpeg(galeColor, path.join(TEX_DIR, 'mars_gale_color.jpg'), { q: '2' });
  const galeDem = await downloadTileGrid('gale_dem', MOLA_URL, 5, 56, 57, 16, 17, 'png');
  stitchWithFfmpeg(galeDem, path.join(TEX_DIR, 'mars_gale_dem.png'), { gray: true });

  const outputs = [
    'mars_4k.jpg',
    'mars_mola_dem_4k.jpg',
    'mars_normal_4k.jpg',
    'mars_jezero_color.jpg',
    'mars_jezero_dem.png',
    'mars_gale_color.jpg',
    'mars_gale_dem.png',
  ];
  for (const f of outputs) {
    const st = fs.statSync(path.join(TEX_DIR, f));
    console.log(`  OK  ${f}: ${(st.size / 1024).toFixed(1)} KB`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
