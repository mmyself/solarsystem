#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import {
  ALL_EXTENSIONS,
  EXTMeshoptCompression,
  KHRDracoMeshCompression,
  KHRTextureBasisu,
} from '@gltf-transform/extensions';
import { dedup, reorder } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = process.cwd();
const TEX_DIR = path.join(ROOT, 'public', 'textures');
const MODELS_DIR = path.join(ROOT, 'public', 'models');
const MANIFEST_OUT = path.join(ROOT, 'src', 'data', 'ktx2Manifest.ts');
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'solarsystem-opt-'));

const ARGS = new Set(process.argv.slice(2));
const SKIP_TEXTURES = ARGS.has('--skip-textures');
const SKIP_MODELS = ARGS.has('--skip-models');
const FORCE = ARGS.has('--force');

const SKIP_TEX_NAMES = new Set([
  'irhoud-grabung.jpg',
  'mars_jezero_dem.png',
  'mars_gale_dem.png',
]);

const CUBEMAP_DIRS = ['milkyway-gaia', 'milkyway-eso'];

function roundToMultipleOf4(n) {
  return Math.max(4, Math.round(n / 4) * 4);
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

async function prepareBasisInputPng(srcPathOrBuf, outPngPath, ensureMult4 = true) {
  let img = sharp(srcPathOrBuf);
  const meta = await img.metadata();
  const w = meta.width || 4;
  const h = meta.height || 4;
  if (ensureMult4 && (w % 4 !== 0 || h % 4 !== 0)) {
    img = img.resize(roundToMultipleOf4(w), roundToMultipleOf4(h), { fit: 'fill' });
  }
  await img.png({ compressionLevel: 1 }).toFile(outPngPath);
  return meta;
}

function runBasisu(args) {
  execFileSync('basisu', args, { stdio: 'pipe' });
}

function classifyTexture(relPath, sizeBytes) {
  const lower = relPath.toLowerCase();
  if (lower.includes('normal')) {
    return { mode: 'normal', linear: true };
  }
  if (lower.includes('_dem') || lower.includes('lola_dem') || lower.includes('mola_dem')) {
    return { mode: 'data', linear: true };
  }
  if (
    lower.includes('earth_') ||
    lower.includes('mars_') ||
    lower.includes('moon_') ||
    lower.includes('jupiter_') ||
    lower.includes('saturn') ||
    lower.includes('dustups-ranch') ||
    lower.includes('dustups-core') ||
    lower.includes('gelting_birk') ||
    lower.includes('hero/') ||
    sizeBytes > 500_000
  ) {
    return { mode: 'hero', linear: false };
  }
  return { mode: 'etc1s', linear: false };
}

async function encode2DTexture(srcPath, outKtx2Path, preset, yFlip = true) {
  const tmpPng = path.join(TMP_DIR, `tex_${Math.random().toString(36).slice(2)}.png`);
  try {
    await prepareBasisInputPng(srcPath, tmpPng, true);
    const args = ['-ktx2', '-mipmap'];
    if (yFlip) args.push('-y_flip');
    if (preset.mode === 'normal') {
      args.push('-uastc', '-uastc_level', '2', '-normal_map', '-linear', '-ktx2_zstandard_level', '18');
    } else if (preset.mode === 'data') {
      args.push('-uastc', '-uastc_level', '2', '-linear', '-ktx2_zstandard_level', '18');
    } else if (preset.mode === 'hero') {
      args.push('-uastc', '-uastc_level', '1', '-uastc_rdo_l', '1.25', '-srgb', '-ktx2_zstandard_level', '16');
    } else {
      args.push('-q', '220', '-comp_level', '2', '-srgb');
    }
    args.push('-output_file', outKtx2Path, tmpPng);
    runBasisu(args);
  } finally {
    if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
  }
}

async function encodeCubemap(dirName) {
  const srcDir = path.join(TEX_DIR, dirName);
  const outKtx2Path = path.join(TEX_DIR, `${dirName}.ktx2`);
  const faces = ['px.jpg', 'nx.jpg', 'py.jpg', 'ny.jpg', 'pz.jpg', 'nz.jpg'];
  if (!faces.every((f) => fs.existsSync(path.join(srcDir, f)))) {
    return null;
  }
  if (!FORCE && fs.existsSync(outKtx2Path)) {
    return `/textures/${dirName}.ktx2`;
  }
  const tmpFaces = [];
  try {
    for (const face of faces) {
      const tmpPng = path.join(TMP_DIR, `${dirName}_${face.replace('.jpg', '.png')}`);
      await prepareBasisInputPng(path.join(srcDir, face), tmpPng, true);
      tmpFaces.push(tmpPng);
    }
    runBasisu([
      '-ktx2',
      '-cubemap',
      '-mipmap',
      '-uastc',
      '-uastc_level',
      '1',
      '-uastc_rdo_l',
      '1.5',
      '-srgb',
      '-ktx2_zstandard_level',
      '16',
      '-output_file',
      outKtx2Path,
      ...tmpFaces,
    ]);
    console.log(`  [cubemap] ${dirName}.ktx2 -> ${formatMB(fs.statSync(outKtx2Path).size)}`);
    return `/textures/${dirName}.ktx2`;
  } finally {
    for (const p of tmpFaces) if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

async function optimizeTextures() {
  const manifestUrls = [];
  const cubemapUrls = [];

  console.log('\n=== Optimizing public/textures -> KTX2 ===');
  for (const dir of CUBEMAP_DIRS) {
    const url = await encodeCubemap(dir);
    if (url) cubemapUrls.push(url);
  }

  const allFiles = walkFiles(TEX_DIR).sort();
  let totalSrcBytes = 0;
  let totalKtxBytes = 0;
  let encodedCount = 0;
  let skippedCount = 0;

  for (const file of allFiles) {
    const rel = path.relative(TEX_DIR, file).replace(/\\/g, '/');
    const base = path.basename(file);
    if (!/\.(jpe?g|png|webp)$/i.test(base)) continue;
    if (SKIP_TEX_NAMES.has(base)) continue;
    if (CUBEMAP_DIRS.some((d) => rel.startsWith(`${d}/`))) continue;

    const outPath = file.replace(/\.(jpe?g|png|webp)$/i, '.ktx2');
    const publicUrl = `/textures/${rel}`;
    const srcSize = fs.statSync(file).size;
    totalSrcBytes += srcSize;

    if (!FORCE && fs.existsSync(outPath) && fs.statSync(outPath).mtimeMs >= fs.statSync(file).mtimeMs) {
      totalKtxBytes += fs.statSync(outPath).size;
      manifestUrls.push(publicUrl);
      skippedCount++;
      continue;
    }

    const preset = classifyTexture(rel, srcSize);
    await encode2DTexture(file, outPath, preset, true);
    const outSize = fs.statSync(outPath).size;
    totalKtxBytes += outSize;
    manifestUrls.push(publicUrl);
    encodedCount++;
    if (srcSize >= 400_000 || encodedCount % 15 === 0) {
      console.log(
        `  [${preset.mode.padEnd(6)}] ${rel.padEnd(38)} ${(srcSize / 1024).toFixed(0).padStart(5)}KB -> ${(outSize / 1024).toFixed(0).padStart(5)}KB`
      );
    }
  }

  console.log(
    `Textures done: encoded=${encodedCount}, cached=${skippedCount}, total=${manifestUrls.length}, cubemaps=${cubemapUrls.length}`
  );
  console.log(`Source disk: ${formatMB(totalSrcBytes)} | KTX2 disk: ${formatMB(totalKtxBytes)} (GPU VRAM ~4x-8x smaller than raw RGBA8)`);
  return { manifestUrls, cubemapUrls };
}

function writeManifest(manifestUrls, cubemapUrls) {
  const lines = [
    '// Auto-generated by scripts/optimize-assets.mjs — do not edit manually.',
    'export const KTX2_TEXTURE_MANIFEST: ReadonlySet<string> = new Set<string>([',
    ...manifestUrls.map((u) => `  '${u}',`),
    ']);',
    '',
    'export const KTX2_CUBEMAP_MANIFEST: ReadonlySet<string> = new Set<string>([',
    ...cubemapUrls.map((u) => `  '${u}',`),
    ']);',
    '',
  ];
  fs.writeFileSync(MANIFEST_OUT, lines.join('\n'), 'utf8');
  console.log(`Wrote ${path.relative(ROOT, MANIFEST_OUT)} (${manifestUrls.length} textures, ${cubemapUrls.length} cubemaps)`);
}

const BLENDER_HERO_GLBS = new Set([
  'acacia_umbrella.glb',
  'irhoud_finds.glb',
  'irhoud_flora.glb',
  'dustups_rocks.glb',
  'dustups_flora.glb',
  'dustups_cultivation.glb',
  'europa-clipper.glb',
  'falshoft_lighthouse.glb',
  'gelting_strandkorb.glb',
  'gelting_motorhomes.glb',
  'dustups_camp.glb',
  'irhoud_wildlife.glb',
  'apollo_landing.glb',
  'mars_jezero_props.glb',
  'euclid.glb',
  'gaia.glb',
  'hera.glb',
  'gelting_wildlife.glb',
  'gelting_trees.glb',
  'spaceship_canopy.glb',
]);

function collectGlbSignature(doc) {
  const root = doc.getRoot();
  const nodes = root.listNodes();
  return {
    nodeCount: nodes.length,
    nodeNames: nodes.map((n) => n.getName()).sort(),
    meshNodeNames: nodes
      .filter((n) => Boolean(n.getMesh()))
      .map((n) => n.getName())
      .sort(),
    materialNames: root.listMaterials().map((m) => m.getName()).sort(),
    meshCount: root.listMeshes().length,
  };
}

function isTextureNormalOrData(doc, texture) {
  for (const mat of doc.getRoot().listMaterials()) {
    if (mat.getNormalTexture() === texture) return 'normal';
    if (mat.getMetallicRoughnessTexture() === texture) return 'data';
    if (mat.getOcclusionTexture() === texture) return 'data';
  }
  return 'srgb';
}

async function compressEmbeddedTexturesToKtx2(doc, fileName) {
  const textures = doc.getRoot().listTextures();
  if (textures.length === 0) return 0;

  const isBlenderHero = BLENDER_HERO_GLBS.has(fileName);
  let converted = 0;
  for (const tex of textures) {
    const mime = tex.getMimeType();
    if (mime === 'image/ktx2') continue;
    const raw = tex.getImage();
    if (!raw || raw.byteLength === 0) continue;

    const kind = isTextureNormalOrData(doc, tex);
    const tmpPng = path.join(TMP_DIR, `glb_${Math.random().toString(36).slice(2)}.png`);
    const tmpKtx = tmpPng.replace(/\.png$/, '.ktx2');
    try {
      await prepareBasisInputPng(Buffer.from(raw), tmpPng, true);
      const args = ['-ktx2', '-mipmap'];
      if (kind === 'normal') {
        args.push('-uastc', '-uastc_level', '2', '-normal_map', '-linear', '-ktx2_zstandard_level', '18');
      } else if (kind === 'data') {
        args.push('-uastc', '-uastc_level', '1', '-linear', '-ktx2_zstandard_level', '16');
      } else if (isBlenderHero) {
        args.push('-uastc', '-uastc_level', '1', '-uastc_rdo_l', '1.25', '-srgb', '-ktx2_zstandard_level', '16');
      } else {
        args.push('-q', '210', '-comp_level', '2', '-srgb');
      }
      // NOTE: NO -y_flip for glTF embedded textures (glTF UV origin is top-left).
      args.push('-output_file', tmpKtx, tmpPng);
      runBasisu(args);
      const ktxBytes = fs.readFileSync(tmpKtx);
      tex.setImage(new Uint8Array(ktxBytes));
      tex.setMimeType('image/ktx2');
      converted++;
    } finally {
      if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
      if (fs.existsSync(tmpKtx)) fs.unlinkSync(tmpKtx);
    }
  }
  if (converted > 0) {
    doc.createExtension(KHRTextureBasisu).setRequired(true);
  }
  return converted;
}

async function optimizeModels() {
  console.log('\n=== Optimizing public/models -> Meshopt + KTX2 ===');
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'draco3d.decoder': await draco3d.createDecoderModule(),
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    });

  const files = fs
    .readdirSync(MODELS_DIR)
    .filter((f) => f.endsWith('.glb'))
    .sort();

  let totalBefore = 0;
  let totalAfter = 0;

  for (const file of files) {
    const abs = path.join(MODELS_DIR, file);
    const beforeBytes = fs.statSync(abs).size;
    totalBefore += beforeBytes;

    const doc = await io.read(abs);
    const beforeSig = collectGlbSignature(doc);
    const alreadyMeshopt = doc
      .getRoot()
      .listExtensionsUsed()
      .some((e) => e.extensionName === 'EXT_meshopt_compression');
    const hasUncompressedTex = doc
      .getRoot()
      .listTextures()
      .some((t) => t.getMimeType() !== 'image/ktx2');

    if (!FORCE && alreadyMeshopt && !hasUncompressedTex) {
      totalAfter += beforeBytes;
      console.log(`  [skip] ${file.padEnd(22)} ${(beforeBytes / 1024).toFixed(0).padStart(5)}KB (already meshopt+ktx2)`);
      continue;
    }

    // Strip Draco extension marker after decoding so re-encode targets Meshopt cleanly
    for (const ext of doc.getRoot().listExtensionsUsed()) {
      if (ext.extensionName === KHRDracoMeshCompression.EXTENSION_NAME) {
        ext.dispose();
      }
    }

    const texConverted = await compressEmbeddedTexturesToKtx2(doc, file);
    await doc.transform(
      dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE] }),
      reorder({ encoder: MeshoptEncoder, target: 'performance' })
    );
    doc
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });

    const afterSig = collectGlbSignature(doc);
    const missingNodes = beforeSig.nodeNames.filter((n) => !afterSig.nodeNames.includes(n));
    const missingMeshNodes = beforeSig.meshNodeNames.filter((n) => !afterSig.meshNodeNames.includes(n));
    const missingMats = beforeSig.materialNames.filter((m) => !afterSig.materialNames.includes(m));
    if (
      beforeSig.nodeCount !== afterSig.nodeCount ||
      missingNodes.length > 0 ||
      missingMeshNodes.length > 0 ||
      missingMats.length > 0
    ) {
      throw new Error(
        `Signature mismatch in ${file}: nodeCount=${beforeSig.nodeCount}->${afterSig.nodeCount}, missingNodes=${JSON.stringify(missingNodes)}, missingMeshNodes=${JSON.stringify(missingMeshNodes)}, missingMats=${JSON.stringify(missingMats)}`
      );
    }

    const outBuf = await io.writeBinary(doc);
    fs.writeFileSync(abs, outBuf);
    totalAfter += outBuf.byteLength;
    console.log(
      `  [ok]   ${file.padEnd(22)} ${(beforeBytes / 1024).toFixed(0).padStart(5)}KB -> ${(outBuf.byteLength / 1024).toFixed(0).padStart(5)}KB  (ktx2=${texConverted}, nodes=${afterSig.nodeNames.length}, mats=${afterSig.materialNames.length})`
    );
  }

  console.log(`Models done: ${formatMB(totalBefore)} -> ${formatMB(totalAfter)}`);
}

async function main() {
  try {
    let manifestUrls = [];
    let cubemapUrls = [];
    if (!SKIP_TEXTURES) {
      ({ manifestUrls, cubemapUrls } = await optimizeTextures());
      writeManifest(manifestUrls, cubemapUrls);
    }
    if (!SKIP_MODELS) {
      await optimizeModels();
    }
  } finally {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
