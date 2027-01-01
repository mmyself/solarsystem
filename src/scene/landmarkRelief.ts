import * as THREE from 'three';
import { textureCache } from '../core/textureCache.ts';
import type { EarthLandmarkSiteId } from './earthLandmarkScene.ts';

// Cell-centred, north-up 32 m samples in decimetres. Keep the walkable core and
// its earthworks intact: a single DEM cell can contain the entire excavation.
export function reliefHeight(data: Uint16Array, east: number, south: number): number {
  const x = THREE.MathUtils.clamp(255.5 + east / 32, 0, 511);
  const z = THREE.MathUtils.clamp(255.5 + south / 32, 0, 511);
  const col = Math.min(510, Math.floor(x));
  const row = Math.min(510, Math.floor(z));
  const i = row * 512 + col;
  return 0.1 * THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(data[i], data[i + 1], x - col),
    THREE.MathUtils.lerp(data[i + 512], data[i + 513], x - col),
    z - row
  );
}

export function landmarkGrid(): THREE.PlaneGeometry {
  const grid = new THREE.PlaneGeometry(2, 2, 384, 384);
  grid.rotateX(-Math.PI / 2);
  const p = grid.attributes.position;
  const warp = (v: number) => 144 * v + 1056 * v ** 3 + 6992 * v ** 7;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, warp(p.getX(i)), 0, warp(p.getZ(i)));
  return grid;
}

export function loadLandmarkRelief(
  site: EarthLandmarkSiteId,
  geo: THREE.BufferGeometry,
  material: THREE.Material & { uniforms: Record<string, { value: any }> },
  height: (east: number, south: number) => number,
  onRelief: (sample: typeof height) => void
): void {
  const uniforms = material.uniforms;
  const photo = (name: string, uniform: string) => {
    void textureCache.load(`/textures/${name}.webp`, { anisotropy: 8 }).then(map => {
      uniforms[uniform].value = map;
      uniforms[`${uniform}Ready`].value = 1;
    }, error => console.warn(`${name}: Luftbild fehlt, verwende Bodenmaterial.`, error));
  };
  photo(site, 'uRegion');
  void textureCache.load('/textures/arid-gravel.webp', {
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8,
  }).then(map => {
    uniforms.uGravel.value = map;
    uniforms.uGravelReady.value = 1;
  }, error => console.warn('Kiesstruktur nicht verfügbar, verwende Bodenmaterial.', error));
  if (site === 'dustups') {
    photo('dustups-ranch', 'uRanch');
    photo('dustups-core', 'uCore');
  }

  void fetch(`/textures/${site}.dem`).then(async response => {
    if (!response.ok) throw new Error(`DEM: HTTP ${response.status}`);
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength !== 512 * 512 * 2) throw new Error('Ungültiges Höhenraster');
    const data = new Uint16Array(buffer);
    const datum = reliefHeight(data, 0, 0) - height(0, 0);
    const sample = (east: number, south: number) => {
      const distance = Math.hypot(east, south);
      const t = site === 'dustups' ? THREE.MathUtils.smoothstep(distance, 175, 340)
        : THREE.MathUtils.smoothstep(distance, 35, 245);
      return THREE.MathUtils.lerp(height(east, south), reliefHeight(data, east, south) - datum, t);
    };
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, sample(p.getX(i), p.getZ(i)));
    p.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    onRelief(sample);
  }, error => {
    console.warn(`${site}: Höhenmodell nicht erreichbar, verwende lokales Relief.`, error);
  }).catch(error => console.error(`${site}: Fehler beim Aufbau des Höhenmodells.`, error));
}
