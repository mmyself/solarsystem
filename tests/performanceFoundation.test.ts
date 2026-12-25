import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { disposeObject3DTree } from '../src/core/sceneDisposal.ts';

test('disposeObject3DTree disposes owned GPU resources while sparing sharedResource entries', () => {
  const root = new THREE.Group();
  let ownedGeoDisposed = 0;
  let sharedGeoDisposed = 0;
  let ownedMatDisposed = 0;
  let sharedMatDisposed = 0;
  let ownedTexDisposed = 0;
  let sharedTexDisposed = 0;

  const ownedGeo = new THREE.BoxGeometry(1, 1, 1);
  ownedGeo.addEventListener('dispose', () => ownedGeoDisposed++);

  const sharedGeo = new THREE.SphereGeometry(1, 8, 8);
  sharedGeo.userData.sharedResource = true;
  sharedGeo.addEventListener('dispose', () => sharedGeoDisposed++);

  const ownedTex = new THREE.Texture();
  ownedTex.addEventListener('dispose', () => ownedTexDisposed++);

  const sharedTex = new THREE.Texture();
  sharedTex.userData.sharedResource = true;
  sharedTex.addEventListener('dispose', () => sharedTexDisposed++);

  const ownedMat = new THREE.MeshStandardMaterial({ map: ownedTex, normalMap: sharedTex });
  ownedMat.addEventListener('dispose', () => ownedMatDisposed++);

  const sharedMat = new THREE.MeshBasicMaterial({ map: ownedTex });
  sharedMat.userData.sharedResource = true;
  sharedMat.addEventListener('dispose', () => sharedMatDisposed++);

  const uniformTex = new THREE.Texture();
  uniformTex.addEventListener('dispose', () => ownedTexDisposed++);
  const shaderMat = new THREE.ShaderMaterial({ uniforms: { uTex: { value: uniformTex } } });
  shaderMat.addEventListener('dispose', () => ownedMatDisposed++);

  root.add(new THREE.Mesh(ownedGeo, ownedMat));
  root.add(new THREE.Mesh(sharedGeo, sharedMat));
  root.add(new THREE.Mesh(ownedGeo, shaderMat));

  const stats = disposeObject3DTree(root);
  assert.equal(stats.geometries, 1);
  assert.equal(stats.materials, 2);
  assert.equal(stats.textures, 2);
  assert.equal(ownedGeoDisposed, 1);
  assert.equal(sharedGeoDisposed, 0);
  assert.equal(ownedMatDisposed, 2);
  assert.equal(sharedMatDisposed, 0);
  assert.equal(ownedTexDisposed, 2);
  assert.equal(sharedTexDisposed, 0);
  assert.equal(root.children.length, 0);
});

test('Self-hosted Basis transcoder assets exist in public/basis/', () => {
  assert.ok(fs.existsSync(path.resolve('public/basis/basis_transcoder.js')));
  assert.ok(fs.existsSync(path.resolve('public/basis/basis_transcoder.wasm')));
});

test('Etappe 3: Web Worker tile decoder exists and AsteroidBelt runs layout/update cleanly', async () => {
  const workerSrc = fs.readFileSync(path.resolve('src/workers/tileDecodeWorker.ts'), 'utf8');
  assert.ok(workerSrc.includes('createImageBitmap') && workerSrc.includes('postMessage'));
  const { AsteroidBelt } = await import('../src/scene/asteroidBelt.ts');
  const { ScaleSystem } = await import('../src/core/scaleSystem.ts');
  const belt = new AsteroidBelt(false);
  assert.equal(belt.group.children.length, 3);
  belt.layout(new ScaleSystem());
  belt.update(120, new THREE.Vector3(0, 0, 0));
});

test('TSL swappable TextureNodes disable UUID merging to prevent planet/layer texture aliasing', async () => {
  const { createSwappableTextureNode, makePlaceholderTexture } = await import('../src/shaders/tslHelpers.ts');
  const { createPlanetMaterial } = await import('../src/shaders/planetShader.ts');

  const n = createSwappableTextureNode(makePlaceholderTexture(1, 2, 3, 255));
  assert.equal(n.mergeable, false, 'createSwappableTextureNode must set mergeable = false');

  const mat = createPlanetMaterial({ map: makePlaceholderTexture(200, 120, 60, 255) });
  const slots = [
    mat.uniforms.uMap,
    mat.uniforms.uNormalMap,
    mat.uniforms.uBumpMap,
    mat.uniforms.uDisplacementMap,
    mat.uniforms.uRingPatternMap,
  ];
  for (const s of slots) {
    assert.equal(s.mergeable, false, 'Every planet TextureNode slot must disable mergeable');
  }
  const uuids = new Set(slots.map((s) => s.value.uuid));
  assert.equal(uuids.size, 5, 'All 5 planet TextureNode slots must start with distinct texture UUIDs');
});
