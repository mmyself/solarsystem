import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const TEX_DIR = path.join(ROOT, 'public', 'textures');
const MOONS_DIR = path.join(TEX_DIR, 'moons');
const NEB_DIR = path.join(TEX_DIR, 'nebulae');
const GALAXIES_DIR = path.join(TEX_DIR, 'galaxies');
const GAIA_CUBE_DIR = path.join(TEX_DIR, 'milkyway-gaia');
const ESO_CUBE_DIR = path.join(TEX_DIR, 'milkyway-eso');
const DATA_DIR = path.join(ROOT, 'public', 'data');
const CACHE_DIR = path.join(ROOT, '.cache');

for (const dir of [TEX_DIR, MOONS_DIR, NEB_DIR, GALAXIES_DIR, GAIA_CUBE_DIR, ESO_CUBE_DIR, DATA_DIR, CACHE_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const THREE_PLANETS = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r180/examples/textures/planets/';
const THREEX_PLANETS = 'https://cdn.jsdelivr.net/gh/jeromeetienne/threex.planets@master/images/';
const SSS_TEXTURES = 'https://www.solarsystemscope.com/textures/download/';
const CELESTIA_BASE = 'https://raw.githubusercontent.com/CelestiaProject/CelestiaContent/master/textures/';

const TEXTURES = [
  ['earth_day_4096.jpg', THREE_PLANETS + 'earth_day_4096.jpg'],
  ['earth_night_4096.jpg', THREE_PLANETS + 'earth_night_4096.jpg'],
  ['earth_normal_2048.jpg', THREE_PLANETS + 'earth_normal_2048.jpg'],
  ['earth_specular_2048.jpg', THREE_PLANETS + 'earth_specular_2048.jpg'],
  ['earth_clouds_2048.jpg', SSS_TEXTURES + '2k_earth_clouds.jpg'],
  ['moon_2k.jpg', SSS_TEXTURES + '2k_moon.jpg'],
  ['mercury_2k.jpg', SSS_TEXTURES + '2k_mercury.jpg'],
  ['venus_atmosphere_2k.jpg', SSS_TEXTURES + '2k_venus_atmosphere.jpg'],
  ['jupiter_2k.jpg', SSS_TEXTURES + '2k_jupiter.jpg'],
  ['saturn_2k.jpg', SSS_TEXTURES + '2k_saturn.jpg'],
  ['uranus_2k.jpg', SSS_TEXTURES + '2k_uranus.jpg'],
  ['neptune_2k.jpg', SSS_TEXTURES + '2k_neptune.jpg'],
  ['saturnringcolor.jpg', THREEX_PLANETS + 'saturnringcolor.jpg'],
  ['saturnringpattern.gif', THREEX_PLANETS + 'saturnringpattern.gif'],
  ['uranusringcolour.jpg', THREEX_PLANETS + 'uranusringcolour.jpg'],
];

const NORMAL_CONVERSIONS = [
  ['moon_normal_2k.jpg', CELESTIA_BASE + 'medres/moon-normal.png', 'moon-normal.png'],
  ['mercury_normal_2k.jpg', CELESTIA_BASE + 'medres/mercury-normal.png', 'mercury-normal.png'],
];

const MOON_TEXTURES = [
  ['phobos.jpg', CELESTIA_BASE + 'hires/phobos.jpg'],
  ['deimos.jpg', CELESTIA_BASE + 'hires/deimos.jpg'],
  ['europa.jpg', CELESTIA_BASE + 'hires/europa.jpg'],
  ['ganymede.jpg', CELESTIA_BASE + 'hires/ganymede.jpg'],
  ['callisto.jpg', CELESTIA_BASE + 'hires/callisto.jpg'],
  ['enceladus.jpg', CELESTIA_BASE + 'hires/enceladus.jpg'],
  ['titan.jpg', CELESTIA_BASE + 'hires/titan-clouds.jpg'],
  ['titania.jpg', CELESTIA_BASE + 'medres/titania.jpg'],
  ['triton.jpg', CELESTIA_BASE + 'hires/triton.jpg'],
];

const NEBULA_PHOTOS = [
  ['orion.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0601a.jpg'],
  ['helix.jpg', 'https://cdn.eso.org/images/screen/eso0907a.jpg'],
  ['crab.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0515a.jpg'],
  ['eagle.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic1501a.jpg'],
  ['ring.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic1310a.jpg'],
  ['carina.jpg', 'https://cdn.eso.org/images/screen/eso1208a.jpg'],
  ['horsehead.jpg', 'https://cdn.eso.org/images/screen/eso0949k.jpg'],
  ['veil.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic1520a.jpg'],
  ['lagoon.jpg', 'https://cdn.eso.org/images/screen/eso0936a.jpg'],
  ['trifid.jpg', 'https://cdn.eso.org/images/screen/eso0930a.jpg'],
  ['cats-eye.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0414a.jpg'],
  ['dumbbell.jpg', 'https://cdn.eso.org/images/screen/eso9846a.jpg'],
  ['omega.jpg', 'https://cdn.eso.org/images/screen/eso0925a.jpg'],
  ['pleiades.jpg', 'https://cdn.esahubble.org/archives/images/screen/opo0420a.jpg'],
  ['rho-ophiuchi.jpg', 'https://cdn.esawebb.org/archives/images/screen/weic2316a.jpg'],
  ['north-america.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noao-n7000mosblock.jpg'],
  ['california.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noao-n1499block.jpg'],
  ['elephant-trunk.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noao1507a.jpg'],
  ['rosette.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noirlab2424a.jpg'],
  ['heart.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noao-ic1805.jpg'],
  ['witch-head.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noao-ic2118calvert.jpg'],
  ['iris.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noao-n7023block.jpg'],
  ['owl.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/geminiann10008a.jpg'],
];

const GALAXY_PHOTOS = [
  ['milkyway-top.jpg', 'https://cdn.eso.org/images/screen/eso1339g.jpg'],
  ['lmc.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noirlab2030a.jpg'],
  ['smc.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noirlab2030b.jpg'],
  ['andromeda.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noao-m31fsqblock.jpg'],
  ['triangulum.jpg', 'https://cdn.eso.org/images/screen/eso1424a.jpg'],
  ['barnards-galaxy.jpg', 'https://cdn.eso.org/images/screen/eso0938a.jpg'],
  ['sculptor.jpg', 'https://cdn.eso.org/images/screen/eso0902c.jpg'],
  ['m81.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0710a.jpg'],
  ['m82.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0604a.jpg'],
  ['centaurus-a.jpg', 'https://cdn.eso.org/images/screen/eso1221a.jpg'],
  ['whirlpool.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0506a.jpg'],
  ['sombrero.jpg', 'https://cdn.esahubble.org/archives/images/screen/opo0328a.jpg'],
  ['ngc300.jpg', 'https://cdn.eso.org/images/screen/eso1037a.jpg'],
  ['ic342.jpg', 'https://storage.noirlab.edu/media/archives/images/screen/noao0703a.jpg'],
  ['ngc4945.jpg', 'https://cdn.eso.org/images/screen/eso0931a.jpg'],
  ['m83.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic1403a.jpg'],
  ['m64.jpg', 'https://cdn.esahubble.org/archives/images/screen/opo0404a.jpg'],
  ['m101.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0602a.jpg'],
  ['m106.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic1302a.jpg'],
  ['ngc6744.jpg', 'https://cdn.eso.org/images/screen/eso1118a.jpg'],
  ['m74.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0719a.jpg'],
  ['leo-triplet.jpg', 'https://cdn.eso.org/images/screen/eso1126a.jpg'],
  ['antennae.jpg', 'https://cdn.esahubble.org/archives/images/screen/heic0615a.jpg'],
  ['ngc1232.jpg', 'https://cdn.eso.org/images/screen/eso9845d.jpg'],
  ['ngc1300.jpg', 'https://cdn.esahubble.org/archives/images/screen/opo0501a.jpg'],
];

function fetchBytes(url) {
  return execFileSync('curl', ['-fsSL', url], { maxBuffer: 64 * 1024 * 1024 });
}

function downloadToFile(url, dest, minBytes = 1024) {
  if (fs.existsSync(dest) && fs.statSync(dest).size >= minBytes) {
    return false;
  }
  execFileSync('curl', ['-fsSL', '--retry', '4', '--retry-delay', '2', '--retry-all-errors', '-o', dest, url], { stdio: 'inherit' });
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

const CUBE_FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

function cubemapExists(dir) {
  return CUBE_FACES.every((f) => {
    const p = path.join(dir, `${f}.jpg`);
    return fs.existsSync(p) && fs.statSync(p).size > 5000;
  });
}

/**
 * Projects an equirectangular galactic panorama (center u=0.5 = Galactic Center,
 * left u=0.25 = l=+90°, top = NGP) into 6 WebGL cubemap faces (2048x2048) matching
 * getGalacticToSceneMatrix() where local -X = Galactic Center, +Y = NGP, +Z = l=+90°.
 *
 * WebGL CubeTexture convention (sampling textureCube(map, vec3(dx,dy,dz))):
 *   +X (px): u -> -Z, v(top->bot) -> +Y..-Y   (anticenter l=180°, yaw=180°, hflip)
 *   -X (nx): u -> +Z, v(top->bot) -> +Y..-Y   (center l=0°, yaw=0°, hflip)
 *   +Y (py): u -> +X, v(top->bot) -> -Z..+Z   (NGP, pitch=+90°, yaw=-90°, hflip)
 *   -Y (ny): u -> +X, v(top->bot) -> +Z..-Z   (SGP, pitch=-90°, yaw=0°, transpose=0)
 *   +Z (pz): u -> +X, v(top->bot) -> +Y..-Y   (l=+90°, yaw=-90°, hflip)
 *   -Z (nz): u -> -X, v(top->bot) -> +Y..-Y   (l=-90°, yaw=+90°, hflip)
 */
function generateCubemapFaces(inputPath, outDir, preFilter = '') {
  const faceFilters = [
    ['px', 'v360=e:flat:yaw=180:pitch=0:h_fov=90:v_fov=90:w=2048:h=2048:interp=lanczos,hflip'],
    ['nx', 'v360=e:flat:yaw=0:pitch=0:h_fov=90:v_fov=90:w=2048:h=2048:interp=lanczos,hflip'],
    ['py', 'v360=e:flat:yaw=-90:pitch=90:h_fov=90:v_fov=90:w=2048:h=2048:interp=lanczos,hflip'],
    ['ny', 'v360=e:flat:yaw=0:pitch=-90:h_fov=90:v_fov=90:w=2048:h=2048:interp=lanczos,transpose=0'],
    ['pz', 'v360=e:flat:yaw=-90:pitch=0:h_fov=90:v_fov=90:w=2048:h=2048:interp=lanczos,hflip'],
    ['nz', 'v360=e:flat:yaw=90:pitch=0:h_fov=90:v_fov=90:w=2048:h=2048:interp=lanczos,hflip'],
  ];

  for (const [name, v360] of faceFilters) {
    const outFile = path.join(outDir, `${name}.jpg`);
    const vf = preFilter ? `${preFilter},${v360}` : v360;
    execFileSync(
      'ffmpeg',
      ['-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath, '-vf', vf, '-q:v', '3', outFile],
      { stdio: 'inherit' }
    );
  }
}

function buildGaiaCubemap() {
  if (cubemapExists(GAIA_CUBE_DIR)) {
    console.log('✓ Gaia Milky Way cubemap already present');
    return;
  }

  const starExr = path.join(CACHE_DIR, 'starmap_2020_8k_gal.exr');
  const hipExr = path.join(CACHE_DIR, 'hiptyc_2020_8k_gal.exr');
  const cleanEqui = path.join(CACHE_DIR, 'gaia_clean_8k_srgb.png');

  console.log('Downloading NASA SVS 4851 Gaia DR2 8K HDR maps (one-time ~205 MB)...');
  downloadToFile(
    'https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/starmap_2020_8k_gal.exr',
    starExr,
    50_000_000
  );
  downloadToFile(
    'https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/hiptyc_2020_8k_gal.exr',
    hipExr,
    10_000_000
  );

  if (!fs.existsSync(cleanEqui)) {
    console.log('Masking bright Hipparcos/Tycho foreground stars & tone-mapping Gaia 8K HDR...');
    const filter = [
      '[0:v]exposure=exposure=3.0,tonemap=tonemap=reinhard:param=0.35:desat=0.0,eq=gamma=2.05:contrast=1.10:brightness=-0.018:saturation=1.32,format=rgb24,split[base8][forbg]',
      '[forbg]scale=2048:1024:flags=area,median=radius=4:percentile=0.42,gblur=sigma=1.0,scale=8192:4096:flags=bicubic[bg8]',
      "[1:v]tonemap=clip,format=gray,lut=y='if(gt(val,26),255,0)',dilation,dilation,gblur=sigma=1.6,lut=y='min(255,val*2.0)',format=rgb24[mask]",
      '[base8][bg8][mask]maskedmerge[out]',
    ].join(';');

    execFileSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        starExr,
        '-i',
        hipExr,
        '-filter_complex',
        filter,
        '-map',
        '[out]',
        cleanEqui,
      ],
      { stdio: 'inherit' }
    );
  }

  console.log('Projecting Gaia 8K map into 6× 2048×2048 cubemap faces...');
  generateCubemapFaces(cleanEqui, GAIA_CUBE_DIR);
  console.log('✓ Gaia Milky Way cubemap ready');
}

function buildEsoCubemap() {
  if (cubemapExists(ESO_CUBE_DIR)) {
    console.log('✓ ESO Milky Way cubemap already present');
    return;
  }

  const esoLarge = path.join(CACHE_DIR, 'eso0932a_large.jpg');
  console.log('Downloading ESO 6000×3000 Milky Way panorama...');
  downloadToFile('https://cdn.eso.org/images/large/eso0932a.jpg', esoLarge, 5_000_000);
  console.log('Projecting ESO panorama into 6× 2048×2048 cubemap faces...');
  generateCubemapFaces(esoLarge, ESO_CUBE_DIR, 'v360=e:e:yaw=2.8:pitch=1.6:interp=lanczos');
  console.log('✓ ESO Milky Way cubemap ready');
}

const EPS = 23.4392911 * (Math.PI / 180);
const COS_EPS = Math.cos(EPS);
const SIN_EPS = Math.sin(EPS);
const DEG = Math.PI / 180;
const PC_TO_LY = 3.261563777;

function eqjToScene(x, y, z) {
  const xEcl = x;
  const yEcl = y * COS_EPS + z * SIN_EPS;
  const zEcl = -y * SIN_EPS + z * COS_EPS;
  return [xEcl, zEcl, -yEcl];
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

const CONSTELLATION_NAMES = {
  And: ['Andromeda', 'Andromeda'],
  Ant: ['Luftpumpe', 'Antlia'],
  Aps: ['Paradiesvogel', 'Apus'],
  Aqr: ['Wassermann', 'Aquarius'],
  Aql: ['Adler', 'Aquila'],
  Ara: ['Altar', 'Ara'],
  Ari: ['Widder', 'Aries'],
  Aur: ['Fuhrmann', 'Auriga'],
  Boo: ['Bärenhüter', 'Boötes'],
  Cae: ['Grabstichel', 'Caelum'],
  Cam: ['Giraffe', 'Camelopardalis'],
  Cnc: ['Krebs', 'Cancer'],
  CVn: ['Jagdhunde', 'Canes Venatici'],
  CMa: ['Großer Hund', 'Canis Major'],
  CMi: ['Kleiner Hund', 'Canis Minor'],
  Cap: ['Steinbock', 'Capricornus'],
  Car: ['Kiel des Schiffs', 'Carina'],
  Cas: ['Kassiopeia', 'Cassiopeia'],
  Cen: ['Zentaur', 'Centaurus'],
  Cep: ['Kepheus', 'Cepheus'],
  Cet: ['Walfisch', 'Cetus'],
  Cha: ['Chamäleon', 'Chamaeleon'],
  Cir: ['Zirkel', 'Circinus'],
  Col: ['Taube', 'Columba'],
  Com: ['Haar der Berenike', 'Coma Berenices'],
  CrA: ['Südliche Krone', 'Corona Australis'],
  CrB: ['Nördliche Krone', 'Corona Borealis'],
  Crv: ['Rabe', 'Corvus'],
  Crt: ['Becher', 'Crater'],
  Cru: ['Kreuz des Südens', 'Crux'],
  Cyg: ['Schwan', 'Cygnus'],
  Del: ['Delfin', 'Delphinus'],
  Dor: ['Schwertfisch', 'Dorado'],
  Dra: ['Drache', 'Draco'],
  Equ: ['Füllen', 'Equuleus'],
  Eri: ['Eridanus', 'Eridanus'],
  For: ['Chemischer Ofen', 'Fornax'],
  Gem: ['Zwillinge', 'Gemini'],
  Gru: ['Kranich', 'Grus'],
  Her: ['Herkules', 'Hercules'],
  Hor: ['Pendeluhr', 'Horologium'],
  Hya: ['Wasserschlange', 'Hydra'],
  Hyi: ['Kleine Wasserschlange', 'Hydrus'],
  Ind: ['Indianer', 'Indus'],
  Lac: ['Eidechse', 'Lacerta'],
  Leo: ['Löwe', 'Leo'],
  LMi: ['Kleiner Löwe', 'Leo Minor'],
  Lep: ['Hase', 'Lepus'],
  Lib: ['Waage', 'Libra'],
  Lup: ['Wolf', 'Lupus'],
  Lyn: ['Luchs', 'Lynx'],
  Lyr: ['Leier', 'Lyra'],
  Men: ['Tafelberg', 'Mensa'],
  Mic: ['Mikroskop', 'Microscopium'],
  Mon: ['Einhorn', 'Monoceros'],
  Mus: ['Fliege', 'Musca'],
  Nor: ['Winkelmaß', 'Norma'],
  Oct: ['Oktant', 'Octans'],
  Oph: ['Schlangenträger', 'Ophiuchus'],
  Ori: ['Orion', 'Orion'],
  Pav: ['Pfau', 'Pavo'],
  Peg: ['Pegasus', 'Pegasus'],
  Per: ['Perseus', 'Perseus'],
  Phe: ['Phönix', 'Phoenix'],
  Pic: ['Maler', 'Pictor'],
  Psc: ['Fische', 'Pisces'],
  PsA: ['Südlicher Fisch', 'Piscis Austrinus'],
  Pup: ['Achterdeck des Schiffs', 'Puppis'],
  Pyx: ['Schiffskompass', 'Pyxis'],
  Ret: ['Netz', 'Reticulum'],
  Sge: ['Pfeil', 'Sagitta'],
  Sgr: ['Schütze', 'Sagittarius'],
  Sco: ['Skorpion', 'Scorpius'],
  Scl: ['Bildhauer', 'Sculptor'],
  Sct: ['Schild', 'Scutum'],
  Ser: ['Schlange', 'Serpens'],
  Sex: ['Sextant', 'Sextans'],
  Tau: ['Stier', 'Taurus'],
  Tel: ['Teleskop', 'Telescopium'],
  Tri: ['Dreieck', 'Triangulum'],
  TrA: ['Südliches Dreieck', 'Triangulum Australe'],
  Tuc: ['Tukan', 'Tucana'],
  UMa: ['Großer Bär', 'Ursa Major'],
  UMi: ['Kleiner Bär', 'Ursa Minor'],
  Vel: ['Segel des Schiffs', 'Vela'],
  Vir: ['Jungfrau', 'Virgo'],
  Vol: ['Fliegender Fisch', 'Volans'],
  Vul: ['Füchschen', 'Vulpecula'],
};

function buildStarCatalog() {
  const binPath = path.join(DATA_DIR, 'stars.bin');
  const namedPath = path.join(DATA_DIR, 'stars-named.json');
  if (
    fs.existsSync(binPath) &&
    fs.statSync(binPath).size > 100000 &&
    fs.existsSync(namedPath) &&
    fs.statSync(namedPath).size > 10000
  ) {
    console.log('✓ stars.bin & stars-named.json already present');
    return;
  }

  console.log('Downloading HYG v3.8 star catalog...');
  const gz = fetchBytes(
    'https://raw.githubusercontent.com/astronexus/HYG-Database/master/hyg/v3/hyg_v38.csv.gz'
  );
  const csv = zlib.gunzipSync(gz).toString('utf8');
  const lines = csv.split(/\r?\n/);
  const header = parseCsvLine(lines[0]);
  const idx = Object.fromEntries(header.map((h, i) => [h, i]));

  const records = [];
  const named = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const id = Number(cols[idx.id]);
    const proper = (cols[idx.proper] || '').trim();
    if (id === 0 || proper === 'Sol') continue;

    const mag = parseFloat(cols[idx.mag]);
    const dist = parseFloat(cols[idx.dist]);
    if (!Number.isFinite(mag)) continue;

    const isNearby = Number.isFinite(dist) && dist > 0 && dist <= 25;
    if (mag > 7.0 && !isNearby) continue;

    const raHours = parseFloat(cols[idx.ra]);
    const decDeg = parseFloat(cols[idx.dec]);
    if (!Number.isFinite(raHours) || !Number.isFinite(decDeg)) continue;

    const raRad = raHours * 15 * DEG;
    const decRad = decDeg * DEG;
    const ux = Math.cos(decRad) * Math.cos(raRad);
    const uy = Math.cos(decRad) * Math.sin(raRad);
    const uz = Math.sin(decRad);

    let x = parseFloat(cols[idx.x]);
    let y = parseFloat(cols[idx.y]);
    let z = parseFloat(cols[idx.z]);
    const effectiveDist = Number.isFinite(dist) && dist > 0 ? dist : 100000;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || (x === 0 && y === 0 && z === 0)) {
      x = ux * effectiveDist;
      y = uy * effectiveDist;
      z = uz * effectiveDist;
    }

    const [sx, sy, sz] = eqjToScene(x, y, z);
    const [dx, dy, dz] = eqjToScene(ux, uy, uz);
    const ci = parseFloat(cols[idx.ci]);
    const ciVal = Number.isFinite(ci) ? ci : 0.45;
    const absMag = parseFloat(cols[idx.absmag]);
    const bayer = (cols[idx.bayer] || '').trim();
    const flam = (cols[idx.flam] || '').trim();
    const con = (cols[idx.con] || '').trim();
    const spect = (cols[idx.spect] || '').trim();

    let flags = 0;
    if (proper) flags |= 1;
    if (isNearby) flags |= 2;

    records.push(sx, sy, sz, mag, ciVal, effectiveDist, flags);

    if (proper || mag <= 2.5 || (Number.isFinite(dist) && dist > 0 && dist <= 5)) {
      const displayName = proper || [bayer || flam, con].filter(Boolean).join(' ') || `HYG ${id}`;
      named.push({
        id,
        name: displayName,
        proper,
        bayer: [bayer || flam, con].filter(Boolean).join(' '),
        con,
        mag: Number(mag.toFixed(2)),
        absMag: Number.isFinite(absMag) ? Number(absMag.toFixed(2)) : null,
        distLy: Number((effectiveDist * PC_TO_LY).toFixed(2)),
        spect,
        ci: Number(ciVal.toFixed(3)),
        dir: [Number(dx.toFixed(6)), Number(dy.toFixed(6)), Number(dz.toFixed(6))],
        posPc: [Number(sx.toFixed(4)), Number(sy.toFixed(4)), Number(sz.toFixed(4))],
      });
    }
  }

  const floatBuf = new Float32Array(records);
  fs.writeFileSync(binPath, Buffer.from(floatBuf.buffer));
  named.sort((a, b) => a.mag - b.mag);
  fs.writeFileSync(namedPath, JSON.stringify(named));
  console.log(`✓ Built stars.bin (${records.length / 7} stars) and stars-named.json (${named.length} stars)`);
}

function buildConstellations() {
  const outPath = path.join(DATA_DIR, 'constellations.json');
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 10000) {
    console.log('✓ constellations.json already present');
    return;
  }

  console.log('Downloading d3-celestial constellations...');
  const geo = JSON.parse(
    fetchBytes('https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/constellations.lines.json').toString('utf8')
  );

  const constellations = [];
  for (const feat of geo.features) {
    const id = feat.id;
    const [nameDe, nameEn] = CONSTELLATION_NAMES[id] || [id, id];
    const segments = [];
    let cx = 0, cy = 0, cz = 0;

    for (const poly of feat.geometry.coordinates) {
      for (let i = 0; i < poly.length - 1; i++) {
        const [lon1, lat1] = poly[i];
        const [lon2, lat2] = poly[i + 1];

        const ra1 = ((lon1 + 360) % 360) * DEG;
        const dec1 = lat1 * DEG;
        const ra2 = ((lon2 + 360) % 360) * DEG;
        const dec2 = lat2 * DEG;

        const [x1, y1, z1] = eqjToScene(
          Math.cos(dec1) * Math.cos(ra1),
          Math.cos(dec1) * Math.sin(ra1),
          Math.sin(dec1)
        );
        const [x2, y2, z2] = eqjToScene(
          Math.cos(dec2) * Math.cos(ra2),
          Math.cos(dec2) * Math.sin(ra2),
          Math.sin(dec2)
        );

        segments.push([
          Number(x1.toFixed(5)), Number(y1.toFixed(5)), Number(z1.toFixed(5)),
          Number(x2.toFixed(5)), Number(y2.toFixed(5)), Number(z2.toFixed(5)),
        ]);
        cx += x1 + x2; cy += y1 + y2; cz += z1 + z2;
      }
    }

    const len = Math.hypot(cx, cy, cz) || 1;
    constellations.push({
      id,
      nameDe,
      nameEn,
      center: [Number((cx / len).toFixed(5)), Number((cy / len).toFixed(5)), Number((cz / len).toFixed(5))],
      segments,
    });
  }

  fs.writeFileSync(outPath, JSON.stringify(constellations));
  console.log(`✓ Built constellations.json (${constellations.length} constellations)`);
}

function main() {
  console.log('Fetching planet textures...');
  let downloaded = 0;
  for (const [filename, url] of TEXTURES) {
    if (downloadToFile(url, path.join(TEX_DIR, filename))) {
      downloaded++;
      console.log(`  ↓ ${filename}`);
    }
  }
  console.log(`✓ Planet textures ready (${downloaded} newly downloaded, ${TEXTURES.length} total)`);

  console.log('Fetching tangent-space normal maps & moon spacecraft textures...');
  for (const [outName, url, cacheName] of NORMAL_CONVERSIONS) {
    const outPath = path.join(TEX_DIR, outName);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 20_000) continue;
    const cachePath = path.join(CACHE_DIR, cacheName);
    downloadToFile(url, cachePath, 50_000);
    execFileSync(
      'ffmpeg',
      ['-hide_banner', '-loglevel', 'error', '-y', '-i', cachePath, '-vf', 'scale=2048:1024:flags=bicubic', '-q:v', '2', outPath],
      { stdio: 'inherit' }
    );
    console.log(`  ↓ ${outName}`);
  }

  for (const [filename, url] of MOON_TEXTURES) {
    if (downloadToFile(url, path.join(MOONS_DIR, filename), 10_000)) {
      console.log(`  ↓ moons/${filename}`);
    }
  }
  const ioOut = path.join(MOONS_DIR, 'io.jpg');
  if (!fs.existsSync(ioOut) || fs.statSync(ioOut).size < 20_000) {
    const ioPng = path.join(CACHE_DIR, 'io.png');
    downloadToFile(CELESTIA_BASE + 'hires/io.png', ioPng, 100_000);
    execFileSync(
      'ffmpeg',
      ['-hide_banner', '-loglevel', 'error', '-y', '-i', ioPng, '-vf', 'scale=2048:1024:flags=lanczos', '-q:v', '3', ioOut],
      { stdio: 'inherit' }
    );
    console.log('  ↓ moons/io.jpg');
  }
  console.log('✓ Normal maps & moon textures ready');

  console.log('Fetching real Hubble/JWST/ESO/NOIRLab nebula photos...');
  let nebDownloaded = 0;
  for (const [filename, url] of NEBULA_PHOTOS) {
    if (downloadToFile(url, path.join(NEB_DIR, filename), 10_000)) {
      nebDownloaded++;
      console.log(`  ↓ nebulae/${filename}`);
    }
  }
  console.log(`✓ Nebula photos ready (${nebDownloaded} newly downloaded, ${NEBULA_PHOTOS.length} total)`);

  console.log('Fetching real ESO/NOIRLab/Hubble galaxy photos...');
  let galDownloaded = 0;
  for (const [filename, url] of GALAXY_PHOTOS) {
    if (downloadToFile(url, path.join(GALAXIES_DIR, filename), 50_000)) {
      galDownloaded++;
      console.log(`  ↓ galaxies/${filename}`);
    }
  }
  console.log(`✓ Galaxy photos ready (${galDownloaded} newly downloaded, ${GALAXY_PHOTOS.length} total)`);

  buildGaiaCubemap();
  buildEsoCubemap();
  buildStarCatalog();
  buildConstellations();
}

main();
