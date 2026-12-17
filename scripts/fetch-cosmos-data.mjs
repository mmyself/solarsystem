import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as Astronomy from 'astronomy-engine';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'public', 'data');
const GALAXIES_DIR = path.join(ROOT, 'public', 'textures', 'galaxies');
const CACHE_DIR = path.join(ROOT, '.cache');

for (const d of [DATA_DIR, GALAXIES_DIR, CACHE_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

const DEG = Math.PI / 180;
const MPC_TO_LY = 3_261_563.777;
const H0 = 70.0;
const C_KM_S = 299_792.458; // or cz directly for local Hubble flow D = cz / H0

const rotEqjToEcl = Astronomy.Rotation_EQJ_ECL();
const eqjOriginTime = Astronomy.MakeTime(new Date(0));

function eqjToSceneDir(raDeg, decDeg) {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  const cosD = Math.cos(dec);
  const v = new Astronomy.Vector(
    cosD * Math.cos(ra),
    cosD * Math.sin(ra),
    Math.sin(dec),
    eqjOriginTime
  );
  const ecl = Astronomy.RotateVector(rotEqjToEcl, v);
  const len = Math.hypot(ecl.x, ecl.y, ecl.z) || 1;
  return [ecl.x / len, ecl.z / len, -ecl.y / len];
}

function downloadWithUA(url, dest, minBytes = 10_000) {
  if (fs.existsSync(dest) && fs.statSync(dest).size >= minBytes) {
    return false;
  }
  execFileSync(
    'curl',
    [
      '-fsSL',
      '--retry',
      '4',
      '--retry-delay',
      '2',
      '--retry-all-errors',
      '-A',
      'SolarSystemApp/2.0 (https://localhost)',
      '-o',
      dest,
      url,
    ],
    { stdio: 'inherit', maxBuffer: 64 * 1024 * 1024 }
  );
  if (!fs.existsSync(dest) || fs.statSync(dest).size < minBytes) {
    throw new Error(`Downloaded file invalid or too small for ${url}`);
  }
  const fd = fs.openSync(dest, 'r');
  const buf = Buffer.alloc(64);
  fs.readSync(fd, buf, 0, 64, 0);
  fs.closeSync(fd);
  const head = buf.toString('utf8').toLowerCase();
  if (head.includes('<!doctype') || head.includes('<html')) {
    fs.unlinkSync(dest);
    throw new Error(`Unexpected HTML response for ${url}`);
  }
  return true;
}

function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}

function parseMorphClass(rawType) {
  const s = (rawType || '').trim();
  if (!s) return 0.55;
  const m = s.match(/^(-?\d+)/);
  if (!m) return 0.55;
  const t = parseInt(m[1], 10);
  if (t < -2) return 0.14; // Elliptical (E)
  if (t <= -1) return 0.28; // Lenticular (S0-)
  if (t <= 2) return 0.44; // S0 / Sa
  if (t <= 5) return 0.7; // Sab - Sc
  if (t <= 7) return 0.84; // Scd - Sd
  return 0.94; // Irregular / Magellanic
}

function build2mrsCatalog() {
  const outBin = path.join(DATA_DIR, 'galaxies-2mrs.bin');
  if (fs.existsSync(outBin) && fs.statSync(outBin).size > 300_000) {
    console.log(`✓ galaxies-2mrs.bin already present (${Math.round(fs.statSync(outBin).size / 1024)} KB)`);
    return;
  }

  const rawTsv = path.join(CACHE_DIR, '2mrs.tsv');
  const url =
    'https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=J/ApJS/199/26/table3&-out=RAJ2000,DEJ2000,Kcmag,b/a,type,cz&-out.max=50000';
  console.log('Downloading real 2MRS galaxy catalog (44,599 galaxies, VizieR J/ApJS/199/26)...');
  downloadWithUA(url, rawTsv, 1_500_000);

  const tsv = fs.readFileSync(rawTsv, 'utf8');
  const lines = tsv.split(/\r?\n/);

  let colIdx = null;
  let seenDashRule = false;
  const records = [];
  let totalParsed = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.startsWith('#')) continue;

    if (!colIdx) {
      const cols = line.split('\t').map((c) => c.trim());
      if (cols.includes('RAJ2000') && cols.includes('DEJ2000') && cols.includes('cz')) {
        colIdx = {
          ra: cols.indexOf('RAJ2000'),
          dec: cols.indexOf('DEJ2000'),
          k: cols.indexOf('Kcmag'),
          ba: cols.indexOf('b/a'),
          type: cols.indexOf('type'),
          cz: cols.indexOf('cz'),
        };
      }
      continue;
    }

    if (!seenDashRule) {
      if (line.includes('---')) {
        seenDashRule = true;
      }
      continue;
    }

    const cols = line.split('\t');
    const ra = parseFloat(cols[colIdx.ra]);
    const dec = parseFloat(cols[colIdx.dec]);
    const cz = parseFloat(cols[colIdx.cz]);
    if (!Number.isFinite(ra) || !Number.isFinite(dec) || !Number.isFinite(cz)) continue;
    totalParsed++;

    // Keep cosmological Hubble-flow galaxies (cz >= 180 km/s avoids Local Group blueshifts)
    if (cz < 180 || cz > 60_000 || !Number.isFinite(C_KM_S)) continue;

    const dMpc = cz / H0;
    const dLy = dMpc * MPC_TO_LY;
    const [dx, dy, dz] = eqjToSceneDir(ra, dec);

    const kMag = colIdx.k >= 0 ? parseFloat(cols[colIdx.k]) : NaN;
    const absK = Number.isFinite(kMag) ? kMag - 5 * Math.log10(Math.max(1, dMpc)) - 25 : -23.0;
    const lumScale = clamp((-21.0 - absK) * 0.36 + 0.85, 0.45, 2.6);

    const baRaw = colIdx.ba >= 0 ? parseFloat(cols[colIdx.ba]) : NaN;
    const axisRatio = Number.isFinite(baRaw) ? clamp(baRaw, 0.25, 1.0) : 0.62;

    const morphClass = parseMorphClass(colIdx.type >= 0 ? cols[colIdx.type] : '');

    records.push(
      dx * dLy,
      dy * dLy,
      dz * dLy,
      lumScale,
      axisRatio,
      morphClass
    );
  }

  const count = records.length / 6;
  if (count < 25_000) {
    throw new Error(`Expected > 25,000 2MRS galaxies, only parsed ${count} (raw rows ${totalParsed})`);
  }

  const outBuf = new Float32Array(records);
  fs.writeFileSync(outBin, Buffer.from(outBuf.buffer));
  console.log(`✓ Built galaxies-2mrs.bin (${count} real galaxies, ${Math.round(outBuf.byteLength / 1024)} KB)`);
}

function buildPlanckCmbTexture() {
  const outPath = path.join(GALAXIES_DIR, 'planck-cmb.jpg');
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 30_000) {
    console.log(`✓ planck-cmb.jpg already present (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
    return;
  }

  const rawPath = path.join(CACHE_DIR, 'planck-cmb-raw.jpg');
  const primaryUrl =
    'https://upload.wikimedia.org/wikipedia/commons/0/0b/Cosmic_Microwave_Background_%28Planck-CMB-SMICA%29.jpg';
  const fallbackUrl = 'https://upload.wikimedia.org/wikipedia/commons/e/ed/WMAP_2012.png';

  console.log('Downloading ESA Planck SMICA CMB all-sky map...');
  try {
    downloadWithUA(primaryUrl, rawPath, 100_000);
  } catch {
    console.log('  Primary Planck download failed, trying WMAP fallback...');
    const wmapRaw = path.join(CACHE_DIR, 'wmap-cmb-raw.png');
    downloadWithUA(fallbackUrl, wmapRaw, 100_000);
    fs.copyFileSync(wmapRaw, rawPath);
  }

  // Inspect corners and, if Mollweide oval, reproject cleanly to 2048x1024 equirectangular via ffmpeg/python
  const tmpPng = path.join(CACHE_DIR, 'cmb-equi.png');
  const pyScript = `
import sys, math
try:
    from PIL import Image
except ImportError:
    sys.exit(2)

img = Image.open(sys.argv[1]).convert('RGB')
w, h = img.size
px = img.load()

# Check if corners are empty oval mask (Mollweide vs equirectangular)
corners = [(4, 4), (w - 5, 4), (4, h - 5), (w - 5, h - 5)]
corner_vals = [sum(px[x, y]) / 3.0 for (x, y) in corners]
max_corner = max(corner_vals)
min_corner = min(corner_vals)
# Treat dark (<12) or bright white (>245) corners with uniform color as Mollweide background
spread = max(
    max(abs(px[c][k] - px[corners[0]][k]) for c in corners)
    for k in range(3)
)
is_mollweide = (max_corner < 15.0 or min_corner > 240.0) and spread < 12.0

out_w, out_h = 2048, 1024
if not is_mollweide:
    resized = img.resize((out_w, out_h), Image.Resampling.LANCZOS)
    resized.save(sys.argv[2], format='PNG')
    print(f'equirectangular {w}x{h} -> {out_w}x{out_h}')
    sys.exit(0)

# Find tight oval bounding box along horizontal and vertical midlines
mid_y = h // 2
mid_x = w // 2
bg = px[4, 4]
def is_bg(rgb):
    return abs(rgb[0] - bg[0]) + abs(rgb[1] - bg[1]) + abs(rgb[2] - bg[2]) < 24

left = 0
while left < w // 4 and is_bg(px[left, mid_y]):
    left += 1
right = w - 1
while right > w * 3 // 4 and is_bg(px[right, mid_y]):
    right -= 1
top = 0
while top < h // 4 and is_bg(px[mid_x, top]):
    top += 1
bot = h - 1
while bot > h * 3 // 4 and is_bg(px[mid_x, bot]):
    bot -= 1

cx = (left + right) * 0.5
cy = (top + bot) * 0.5
rx = max(10.0, (right - left) * 0.5 - 1.5)
ry = max(10.0, (bot - top) * 0.5 - 1.5)

out = Image.new('RGB', (out_w, out_h))
opx = out.load()

for oy in range(out_h):
    phi = (0.5 - (oy + 0.5) / out_h) * math.pi
    target = math.pi * math.sin(phi)
    theta = phi
    for _ in range(7):
        s2 = math.sin(2.0 * theta)
        c2 = math.cos(2.0 * theta)
        denom = 2.0 + 2.0 * c2
        if abs(denom) < 1e-6:
            break
        theta -= (2.0 * theta + s2 - target) / denom
    cos_t = math.cos(theta)
    sin_t = math.sin(theta)
    sy = max(top + 1, min(bot - 1, int(round(cy - ry * sin_t))))
    for ox in range(out_w):
        # Standard sky-map Mollweide has center l=0, left l=+180, right l=-180
        lam = ((ox + 0.5) / out_w - 0.5) * 2.0 * math.pi
        sx = max(left + 1, min(right - 1, int(round(cx + rx * (lam / math.pi) * cos_t))))
        opx[ox, oy] = px[sx, sy]

out.save(sys.argv[2], format='PNG')
print(f'mollweide-reprojected {w}x{h} bbox=({left},{top})-({right},{bot}) -> {out_w}x{out_h}')
`;

  let convertedByPy = false;
  try {
    execFileSync('python3', ['-c', pyScript, rawPath, tmpPng], { stdio: 'inherit' });
    convertedByPy = fs.existsSync(tmpPng);
  } catch {
    convertedByPy = false;
  }

  const srcForFfmpeg = convertedByPy ? tmpPng : rawPath;
  execFileSync(
    'ffmpeg',
    ['-hide_banner', '-loglevel', 'error', '-y', '-i', srcForFfmpeg, '-vf', 'scale=2048:1024:flags=lanczos', '-q:v', '2', outPath],
    { stdio: 'inherit' }
  );
  console.log(`✓ Built planck-cmb.jpg (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
}

function buildDeepFieldAtlas() {
  const outPath = path.join(GALAXIES_DIR, 'deepfield-atlas.jpg');
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 80_000) {
    console.log(`✓ deepfield-atlas.jpg already present (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
    return;
  }

  const tiles = [
    // Row 0: face-on spirals
    'whirlpool.jpg',
    'm101.jpg',
    'm74.jpg',
    'ngc1232.jpg',
    // Row 1: barred / grand spirals
    'ngc1300.jpg',
    'm83.jpg',
    'ngc6744.jpg',
    'milkyway-top.jpg',
    // Row 2: tilted spirals
    'andromeda.jpg',
    'm81.jpg',
    'm106.jpg',
    'triangulum.jpg',
    // Row 3: edge-on / active / elliptical
    'sombrero.jpg',
    'sculptor.jpg',
    'm64.jpg',
    'centaurus-a.jpg',
  ];

  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  for (const name of tiles) {
    args.push('-i', path.join(GALAXIES_DIR, name));
  }

  const filterParts = [];
  const stackInputs = [];
  const layoutParts = [];
  for (let i = 0; i < tiles.length; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    filterParts.push(
      `[${i}:v]scale=512:512:force_original_aspect_ratio=increase:flags=lanczos,crop=512:512,setsar=1[t${i}]`
    );
    stackInputs.push(`[t${i}]`);
    layoutParts.push(`${col * 512}_${row * 512}`);
  }
  const filterComplex = `${filterParts.join(';')};${stackInputs.join('')}xstack=inputs=16:layout=${layoutParts.join('|')}[out]`;

  args.push('-filter_complex', filterComplex, '-map', '[out]', '-q:v', '3', outPath);
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
  console.log(`✓ Built deepfield-atlas.jpg (${Math.round(fs.statSync(outPath).size / 1024)} KB)`);
}

build2mrsCatalog();
buildPlanckCmbTexture();
buildDeepFieldAtlas();
