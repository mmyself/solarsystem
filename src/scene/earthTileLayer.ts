import * as THREE from 'three';
import { createEarthTileMaterial } from '../shaders/earthTileShader.ts';
import {
  type TileCoordKey,
  latLonToEarthUv,
  latLonToSphereLocal,
  selectVisibleTileKeys,
  tileXYToLatLon,
  tileXYToQuadkey,
} from './earthTileMath.ts';
import { createSolidDataTexture } from './proceduralTextures.ts';

export type EarthMapStyle = 'hybrid' | 'satellite' | 'osm';

interface CachedTile {
  key: string;
  z: number;
  x: number;
  y: number;
  mesh: THREE.Mesh;
  material: ReturnType<typeof createEarthTileMaterial>;
  imageryTex: THREE.Texture | null;
  labelTex: THREE.Texture | null;
  elevationTex: THREE.Texture | null;
  nightTex: THREE.Texture | null;
  imageryLoaded: boolean;
  elevationLoaded: boolean;
  nightLoaded: boolean;
  nightQueued: boolean;
  elevMix: number;
  nightMix: number;
  opacity: number;
  lastUsedMs: number;
  wanted: boolean;
  queued: boolean;
  centerDir: THREE.Vector3;
}

interface PendingJob {
  tile: CachedTile;
}

const BING_AERIAL_URL = (z: number, x: number, y: number) =>
  `https://ecn.t${(x + y) & 3}.tiles.virtualearth.net/tiles/a${tileXYToQuadkey(z, x, y)}.jpeg?g=1`;
const ESRI_IMAGERY_URL = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const GIBS_FALLBACK_URL = (z: number, x: number, y: number) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpeg`;
const GIBS_BLACK_MARBLE_URL = (z: number, x: number, y: number) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/${z}/${y}/${x}.png`;
const ESRI_LABELS_URL = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
const OSM_TILE_URL = (z: number, x: number, y: number) =>
  `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const TERRARIUM_DEM_URL = (z: number, x: number, y: number) =>
  `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

function getEnvGoogleMapsKey(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return env?.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';
  } catch {
    return '';
  }
}

const SHARED_TILE_INDICES_CACHE = new Map<number, THREE.BufferAttribute>();

function getSharedTileIndices(segments: number): THREE.BufferAttribute {
  const cached = SHARED_TILE_INDICES_CACHE.get(segments);
  if (cached) return cached;
  const cols = segments + 1;
  const indices = new Uint16Array(segments * segments * 6);
  let k = 0;
  for (let iy = 0; iy < segments; iy++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;
      indices[k++] = a;
      indices[k++] = b;
      indices[k++] = d;
      indices[k++] = a;
      indices[k++] = d;
      indices[k++] = c;
    }
  }
  const attr = new THREE.BufferAttribute(indices, 1);
  attr.setUsage(THREE.StaticDrawUsage);
  SHARED_TILE_INDICES_CACHE.set(segments, attr);
  return attr;
}

function closeTextureBitmap(tex: THREE.Texture | null): void {
  if (!tex) return;
  const img = tex.image as ImageBitmap | undefined;
  tex.dispose();
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap && typeof img.close === 'function') {
    img.close();
  }
}

interface WorkerPending {
  resolve: (bitmap: ImageBitmap) => void;
  reject: (err: Error) => void;
}

class TileDecodeWorkerPool {
  private readonly workers: Worker[] = [];
  private readonly inflight = new Map<number, WorkerPending>();
  private nextId = 1;
  private rr = 0;
  private failed = false;

  private ensureWorkers(): Worker[] {
    if (this.failed || this.workers.length > 0) return this.workers;
    if (typeof Worker === 'undefined' || typeof createImageBitmap !== 'function') {
      this.failed = true;
      return this.workers;
    }
    try {
      for (let i = 0; i < 2; i++) {
        const w = new Worker(new URL('../workers/tileDecodeWorker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (ev: MessageEvent<{ id: number; bitmap?: ImageBitmap; error?: string }>) => {
          const entry = this.inflight.get(ev.data.id);
          if (!entry) {
            if (ev.data.bitmap && typeof ev.data.bitmap.close === 'function') ev.data.bitmap.close();
            return;
          }
          this.inflight.delete(ev.data.id);
          if (ev.data.bitmap) entry.resolve(ev.data.bitmap);
          else entry.reject(new Error(ev.data.error ?? 'Worker decode failed'));
        };
        w.onerror = () => {
          this.failed = true;
          for (const [id, pending] of this.inflight) {
            this.inflight.delete(id);
            pending.reject(new Error('Tile worker crashed'));
          }
        };
        this.workers.push(w);
      }
    } catch {
      this.failed = true;
    }
    return this.workers;
  }

  public fetchBitmap(url: string): Promise<ImageBitmap> | null {
    const pool = this.ensureWorkers();
    if (pool.length === 0) return null;
    const id = this.nextId++;
    const worker = pool[this.rr++ % pool.length];
    return new Promise<ImageBitmap>((resolve, reject) => {
      this.inflight.set(id, { resolve, reject });
      worker.postMessage({ id, url });
    });
  }
}

const tileWorkerPool = new TileDecodeWorkerPool();

function buildSphericalTileGeometry(z: number, x: number, y: number, segments = 24): THREE.BufferGeometry {
  const cols = segments + 1;
  const count = cols * cols;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const earthUvs = new Float32Array(count * 2);

  for (let iy = 0; iy < cols; iy++) {
    const v = iy / segments;
    const ty = y + (1 - v);
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segments;
      const tx = x + u;
      const idx = iy * cols + ix;

      const { latRad, lonRad } = tileXYToLatLon(z, tx, ty);
      const [px, py, pz] = latLonToSphereLocal(latRad, lonRad, 1);
      const [eu, ev] = latLonToEarthUv(latRad, lonRad);

      positions[idx * 3] = px;
      positions[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = pz;

      normals[idx * 3] = px;
      normals[idx * 3 + 1] = py;
      normals[idx * 3 + 2] = pz;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      earthUvs[idx * 2] = eu;
      earthUvs[idx * 2 + 1] = ev;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aEarthUv', new THREE.BufferAttribute(earthUvs, 2));
  geo.setIndex(getSharedTileIndices(segments));
  geo.computeBoundingSphere();
  return geo;
}

export class EarthTileLayer {
  public readonly group = new THREE.Group();

  private readonly cache = new Map<string, CachedTile>();
  private readonly pendingQueue: PendingJob[] = [];
  private readonly readyUploads: Array<{ run: () => void; cancel: () => void }> = [];
  private readonly wantedMap = new Map<string, TileCoordKey>();
  private readonly fadeByZoom = new Map<number, { cosOuter: number; cosInner: number }>();
  private readonly maxAnisotropy: number;
  private lastGridKey = '';
  private activeLoads = 0;
  private readonly maxConcurrent = 12;
  private readonly maxCachedTiles = 360;

  private mapStyle: EarthMapStyle = 'hybrid';
  private cacheGeneration = 0;

  private readonly googleMapsKey = getEnvGoogleMapsKey();
  private googleSessionToken: string | null = null;
  private googleSessionPromise: Promise<string | null> | null = null;
  private googleSessionUnavailable = false;

  private readonly dummyImagery = createSolidDataTexture(16, 48, 96);
  private readonly dummyElevation = createSolidDataTexture(128, 0, 0);
  private nightMap: THREE.Texture = createSolidDataTexture(0, 0, 0);
  private specularMap: THREE.Texture = createSolidDataTexture(40, 40, 40);
  private cloudsMap: THREE.Texture = createSolidDataTexture(0, 0, 0);

  private readonly subCenterLocal = new THREE.Vector3(1, 0, 0);
  private readonly sunDirLocal = new THREE.Vector3(1, 0, 0);

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = maxAnisotropy;
    this.group.name = 'EarthSatelliteTiles';
    this.group.visible = false;
  }

  public getMapStyle(): EarthMapStyle {
    return this.mapStyle;
  }

  public setMapStyle(style: EarthMapStyle): void {
    if (this.mapStyle === style) return;
    this.mapStyle = style;
    this.clearCache();
  }

  private clearCache(): void {
    this.cacheGeneration++;
    this.pendingQueue.length = 0;
    for (const item of this.readyUploads) item.cancel();
    this.readyUploads.length = 0;
    this.lastGridKey = '';

    for (const tile of this.cache.values()) {
      this.group.remove(tile.mesh);
      tile.mesh.geometry.dispose();
      tile.material.dispose();
      closeTextureBitmap(tile.imageryTex);
      closeTextureBitmap(tile.labelTex);
      closeTextureBitmap(tile.elevationTex);
      closeTextureBitmap(tile.nightTex);
    }
    this.cache.clear();
  }

  public setSharedEarthMaps(maps: {
    nightMap?: THREE.Texture;
    specularMap?: THREE.Texture;
    cloudsMap?: THREE.Texture;
  }): void {
    if (maps.nightMap) this.nightMap = maps.nightMap;
    if (maps.specularMap) this.specularMap = maps.specularMap;
    if (maps.cloudsMap) this.cloudsMap = maps.cloudsMap;

    for (const tile of this.cache.values()) {
      tile.material.uniforms.uNightMap.value = this.nightMap;
      tile.material.uniforms.uSpecularMap.value = this.specularMap;
      tile.material.uniforms.uCloudsMap.value = this.cloudsMap;
    }
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    // Keep pending & prewarmed tiles alive in cache so subsequent transitions show instant crisp maps
    if (!visible) {
      this.pumpPrewarmUploads(3);
    }
  }

  public pumpPrewarmUploads(limit = 2): void {
    this.drainQueue();
    for (let i = 0; i < limit && this.readyUploads.length > 0; i++) {
      this.readyUploads.shift()!.run();
    }
  }

  public prewarmLocation(latDeg: number, lonDeg: number): void {
    const now = performance.now();
    const pyramid: Array<{ z: number; span: number }> = [
      { z: 15, span: 2 },
      { z: 13, span: 2 },
      { z: 11, span: 2 },
      { z: 9, span: 2 },
      { z: 7, span: 2 },
      { z: 6, span: 2 },
      { z: 4, span: 2 },
    ];
    for (const lvl of pyramid) {
      const items = selectVisibleTileKeys(latDeg, lonDeg, lvl.z, lvl.span);
      for (const item of items) {
        if (!this.cache.has(item.key)) {
          const tile = this.createCachedTile(item.z, item.x, item.y, now);
          tile.wanted = true;
          tile.opacity = 1.0;
          tile.queued = true;
          this.cache.set(item.key, tile);
          this.group.add(tile.mesh);
          this.pendingQueue.push({ tile });
        } else {
          const existing = this.cache.get(item.key)!;
          existing.wanted = true;
          existing.lastUsedMs = now;
          if (!existing.imageryLoaded && !existing.queued) {
            existing.queued = true;
            this.pendingQueue.push({ tile: existing });
          }
        }
      }
    }
    this.pumpPrewarmUploads(2);
  }

  public update(
    dt: number,
    subLatDeg: number,
    subLonDeg: number,
    altitudeKm: number,
    speedMultiplier: number,
    cloudPhase: number,
    sunPos: THREE.Vector3,
    sunRadius: number,
    moonPos: THREE.Vector3,
    moonRadius: number,
    mapClarity = 0,
    labelOpacity = 1
  ): void {
    this.group.visible = true;
    const now = performance.now();

    const latRad = THREE.MathUtils.degToRad(subLatDeg);
    const lonRad = THREE.MathUtils.degToRad(subLonDeg);
    const [cx, cy, cz] = latLonToSphereLocal(latRad, lonRad, 1);
    this.subCenterLocal.set(cx, cy, cz).normalize();

    this.group.parent?.updateWorldMatrix(true, false);
    this.sunDirLocal.copy(sunPos);
    this.group.worldToLocal(this.sunDirLocal).normalize();

    const outerHalfSpan = 2;
    const detailLevels: Array<{ z: number; halfSpan: number; spanScale: number }> = [];
    let lvlMask = 1;
    if (altitudeKm <= 2_400 && speedMultiplier <= 40) {
      detailLevels.push({ z: 6, halfSpan: 2, spanScale: 1.92 });
      lvlMask |= 2;
    }
    if (altitudeKm <= 1_450 && speedMultiplier <= 25) {
      detailLevels.push({ z: 7, halfSpan: 2, spanScale: 1.95 });
      lvlMask |= 4;
    }
    if (altitudeKm <= 820 && speedMultiplier <= 25) {
      detailLevels.push({ z: 8, halfSpan: 2, spanScale: 1.95 });
      lvlMask |= 8;
    }
    if (altitudeKm <= 560) {
      detailLevels.push({ z: 9, halfSpan: 2, spanScale: 1.95 });
      lvlMask |= 16;
    }
    if (altitudeKm <= 165) {
      detailLevels.push({ z: 11, halfSpan: 2, spanScale: 1.9 });
      lvlMask |= 32;
    }
    if (altitudeKm <= 46) {
      detailLevels.push({ z: 13, halfSpan: 2, spanScale: 1.85 });
      lvlMask |= 64;
    }
    if (altitudeKm <= 12) {
      detailLevels.push({ z: 15, halfSpan: 2, spanScale: 1.45 });
      lvlMask |= 128;
    }

    const gridKey = `${this.mapStyle}|${Math.round(subLatDeg * 1000)}|${Math.round(subLonDeg * 1000)}|${lvlMask}`;
    if (gridKey !== this.lastGridKey || this.cache.size === 0) {
      this.lastGridKey = gridKey;
      const wantedMap = this.wantedMap;
      wantedMap.clear();
      for (const item of selectVisibleTileKeys(subLatDeg, subLonDeg, 4, outerHalfSpan)) {
        wantedMap.set(item.key, item);
      }
      for (const lvl of detailLevels) {
        for (const item of selectVisibleTileKeys(subLatDeg, subLonDeg, lvl.z, lvl.halfSpan)) {
          wantedMap.set(item.key, item);
        }
      }

      for (const tile of this.cache.values()) {
        tile.wanted = wantedMap.has(tile.key);
        if (tile.wanted) {
          tile.lastUsedMs = now;
        }
      }

      for (const item of wantedMap.values()) {
        if (!this.cache.has(item.key)) {
          const tile = this.createCachedTile(item.z, item.x, item.y, now);
          tile.queued = true;
          this.cache.set(item.key, tile);
          this.group.add(tile.mesh);
          this.pendingQueue.push({ tile });
        } else {
          const existing = this.cache.get(item.key)!;
          if (!existing.imageryLoaded && !existing.queued) {
            existing.queued = true;
            this.pendingQueue.push({ tile: existing });
          }
        }
      }
    }

    this.pumpPrewarmUploads(2);

    // Compute smooth circular feather radii per zoom ring covering the full halfSpan cleanly
    const cosLat = Math.max(0.38, Math.cos(latRad));
    const fadeByZoom = this.fadeByZoom;
    fadeByZoom.clear();
    const setRingFadeCos = (z: number, spanScale: number) => {
      const spanRad = ((Math.PI * 2) / Math.pow(2, z)) * cosLat;
      const maxAng = z === 4 ? 0.94 : 0.68;
      const outerAng = Math.min(maxAng, spanRad * spanScale);
      const innerAng = outerAng * 0.72;
      fadeByZoom.set(z, {
        cosOuter: Math.cos(outerAng),
        cosInner: Math.cos(innerAng),
      });
    };
    setRingFadeCos(4, 1.95);
    for (const lvl of detailLevels) {
      setRingFadeCos(lvl.z, lvl.spanScale);
    }

    const nightReveal = altitudeKm < 140 ? THREE.MathUtils.clamp((140 - altitudeKm) / 110, 0, 1) : 0;
    const elevExag = altitudeKm < 40 ? THREE.MathUtils.lerp(0.15, 2.0, altitudeKm / 40) : 2.0;

    for (const tile of this.cache.values()) {
      if (!tile.wanted && tile.opacity <= 0.005) {
        tile.opacity = 0;
        tile.mesh.visible = false;
        continue;
      }
      if (tile.wanted) tile.lastUsedMs = now;
      const targetOpacity = tile.wanted && tile.imageryLoaded ? 1.0 : 0.0;
      const fadeRate = tile.wanted ? 4.8 : 4.2;
      if (dt > 0) {
        tile.opacity += (targetOpacity - tile.opacity) * (1 - Math.exp(-fadeRate * Math.min(dt, 0.1)));
      } else {
        tile.opacity = targetOpacity;
      }
      const targetElev = tile.elevationLoaded ? 1.0 : 0.0;
      if (dt > 0) {
        tile.elevMix += (targetElev - tile.elevMix) * (1 - Math.exp(-3.0 * Math.min(dt, 0.1)));
      } else {
        tile.elevMix = targetElev;
      }
      const targetNight = tile.nightLoaded ? 1.0 : 0.0;
      if (dt > 0) {
        tile.nightMix += (targetNight - tile.nightMix) * (1 - Math.exp(-4.0 * Math.min(dt, 0.1)));
      } else {
        tile.nightMix = targetNight;
      }

      if (tile.wanted && this.shouldLoadNightTile(tile)) {
        void this.loadNightTileOverlay(tile);
      }

      const fade = fadeByZoom.get(tile.z) ?? fadeByZoom.get(4) ?? { cosOuter: 0.6, cosInner: 0.78 };
      const show =
        tile.opacity > 0.01 &&
        tile.imageryLoaded &&
        tile.centerDir.dot(this.subCenterLocal) >= fade.cosOuter - 0.22;
      tile.mesh.visible = show;
      if (!show) continue;

      const u = tile.material.uniforms;
      u.uOpacity.value = tile.opacity;
      u.uHasElevation.value = tile.elevMix;
      u.uHasTileNight.value = tile.nightMix;
      u.uCloudPhase.value = cloudPhase;
      u.uSunPos.value.copy(sunPos);
      u.uSunRadius.value = sunRadius;
      u.uMoonPos.value.copy(moonPos);
      u.uMoonRadius.value = moonRadius;
      u.uSubCenterDir.value.copy(this.subCenterLocal);
      u.uNightReveal.value = nightReveal;
      u.uMapClarity.value = mapClarity;
      u.uLabelOpacity.value = tile.labelTex ? labelOpacity : 0;
      u.uElevExag.value = elevExag;

      u.uFadeChordSqOuter.value = 2 * (1 - fade.cosOuter);
      u.uFadeChordSqInner.value = 2 * (1 - fade.cosInner);
    }

    this.evictIfNeeded();
  }

  private createCachedTile(z: number, x: number, y: number, now: number): CachedTile {
    const baseRadius = 1.000003 + Math.max(0, z - 4) * 0.0000008;
    const mat = createEarthTileMaterial({
      imageryMap: this.dummyImagery,
      elevationMap: this.dummyElevation,
      nightMap: this.nightMap,
      specularMap: this.specularMap,
      cloudsMap: this.cloudsMap,
      tileZoom: z,
      baseRadius,
      fadeEdge: 1.0,
    });
    if (z > 4) {
      const boost = Math.min(28, (z - 3) * 2);
      mat.polygonOffsetFactor = -boost;
      mat.polygonOffsetUnits = -boost;
    }

    const mesh = new THREE.Mesh(buildSphericalTileGeometry(z, x, y, 16), mat);
    mesh.renderOrder = Math.max(0, z - 4);
    mesh.frustumCulled = true;
    mesh.visible = false;

    const { latRad: cLat, lonRad: cLon } = tileXYToLatLon(z, x + 0.5, y + 0.5);
    const [cdx, cdy, cdz] = latLonToSphereLocal(cLat, cLon, 1);

    return {
      key: `${z}/${x}/${y}`,
      z,
      x,
      y,
      mesh,
      material: mat,
      imageryTex: null,
      labelTex: null,
      elevationTex: null,
      nightTex: null,
      imageryLoaded: false,
      elevationLoaded: false,
      nightLoaded: false,
      nightQueued: false,
      elevMix: 0,
      nightMix: 0,
      opacity: 0,
      lastUsedMs: now,
      wanted: true,
      queued: false,
      centerDir: new THREE.Vector3(cdx, cdy, cdz).normalize(),
    };
  }

  private drainQueue(): void {
    while (this.activeLoads < this.maxConcurrent && this.pendingQueue.length > 0) {
      const nextIdx = this.pendingQueue.findIndex((j) => j.tile.wanted && this.cache.has(j.tile.key));
      if (nextIdx < 0) {
        // Purge evicted entries only; keep temporarily unwanted cache entries queued safely
        for (let i = this.pendingQueue.length - 1; i >= 0; i--) {
          if (!this.cache.has(this.pendingQueue[i].tile.key)) {
            this.pendingQueue[i].tile.queued = false;
            this.pendingQueue.splice(i, 1);
          }
        }
        break;
      }
      const job = this.pendingQueue.splice(nextIdx, 1)[0];
      const tile = job.tile;

      this.activeLoads++;
      void this.loadTileAssets(tile).finally(() => {
        if (!tile.imageryLoaded) {
          tile.queued = false;
        }
        this.activeLoads = Math.max(0, this.activeLoads - 1);
        this.drainQueue();
      });
    }
  }

  private async ensureGoogleSession(): Promise<string | null> {
    if (!this.googleMapsKey || this.googleSessionUnavailable) return null;
    if (this.googleSessionToken) return this.googleSessionToken;
    if (this.googleSessionPromise) return this.googleSessionPromise;

    this.googleSessionPromise = fetch(
      `https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(this.googleMapsKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mapType: 'satellite',
          language: 'de-DE',
          region: 'DE',
        }),
      }
    )
      .then(async (res) => {
        if (!res.ok) {
          this.googleSessionUnavailable = true;
          return null;
        }
        const data = (await res.json()) as { session?: string };
        if (data.session) {
          this.googleSessionToken = data.session;
          return data.session;
        }
        this.googleSessionUnavailable = true;
        return null;
      })
      .catch(() => {
        this.googleSessionUnavailable = true;
        return null;
      });
    return this.googleSessionPromise;
  }

  private loadRawImage(url: string, gen: number, tile: CachedTile): Promise<ImageBitmap | HTMLImageElement> {
    const workerP = tileWorkerPool.fetchBitmap(url);
    if (workerP) {
      return workerP.then(
        (bitmap) => {
          if (gen !== this.cacheGeneration || !this.cache.has(tile.key)) {
            if (typeof bitmap.close === 'function') bitmap.close();
            throw new Error('Stale tile');
          }
          return bitmap;
        },
        () => this.loadRawHtmlImage(url, gen, tile)
      );
    }
    return this.loadRawHtmlImage(url, gen, tile);
  }

  private loadRawHtmlImage(url: string, gen: number, tile: CachedTile): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (gen !== this.cacheGeneration || !this.cache.has(tile.key)) {
          reject(new Error('Stale tile'));
          return;
        }
        resolve(img);
      };
      img.onerror = () => reject(new Error(`Failed to load ${url}`));
      img.src = url;
    });
  }

  private scheduleTextureUpload(
    gen: number,
    tile: CachedTile,
    srgb: boolean,
    imgOrCanvas: CanvasImageSource
  ): Promise<THREE.Texture> {
    const releaseBitmap = () => {
      if (typeof ImageBitmap !== 'undefined' && imgOrCanvas instanceof ImageBitmap && typeof imgOrCanvas.close === 'function') {
        imgOrCanvas.close();
      }
    };
    return new Promise((resolve, reject) => {
      let settled = false;
      this.readyUploads.push({
        run: () => {
          if (settled) return;
          settled = true;
          if (gen !== this.cacheGeneration || !this.cache.has(tile.key)) {
            releaseBitmap();
            reject(new Error('Stale tile upload'));
            return;
          }
          const tex = new THREE.Texture(imgOrCanvas);
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          if (!srgb) {
            tex.generateMipmaps = false;
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
          } else {
            tex.anisotropy = this.maxAnisotropy;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
          }
          tex.needsUpdate = true;
          resolve(tex);
        },
        cancel: () => {
          if (settled) return;
          settled = true;
          releaseBitmap();
          reject(new Error('Tile upload canceled'));
        },
      });
    });
  }

  private async loadTileAssets(tile: CachedTile): Promise<void> {
    const gen = this.cacheGeneration;
    const style = this.mapStyle;

    const loadImagery = async (): Promise<THREE.Texture> => {
      if (style === 'osm') {
        const osmImg = await this.loadRawImage(OSM_TILE_URL(tile.z, tile.x, tile.y), gen, tile);
        return this.scheduleTextureUpload(gen, tile, true, osmImg);
      }

      let baseImg: ImageBitmap | HTMLImageElement | null = null;
      const gSess = await this.ensureGoogleSession();
      if (gSess && !this.googleSessionUnavailable) {
        try {
          const gUrl = `https://tile.googleapis.com/v1/2dtiles/${tile.z}/${tile.x}/${tile.y}?session=${encodeURIComponent(gSess)}&key=${encodeURIComponent(this.googleMapsKey)}`;
          baseImg = await this.loadRawImage(gUrl, gen, tile);
        } catch {
          baseImg = null;
        }
      }
      if (!baseImg) {
        try {
          baseImg = await this.loadRawImage(BING_AERIAL_URL(tile.z, tile.x, tile.y), gen, tile);
        } catch {
          baseImg = null;
        }
      }
      if (!baseImg) {
        try {
          baseImg = await this.loadRawImage(ESRI_IMAGERY_URL(tile.z, tile.x, tile.y), gen, tile);
        } catch {
          if (gen !== this.cacheGeneration || !this.cache.has(tile.key)) {
            throw new Error('Stale tile');
          }
          if (tile.z <= 8) {
            baseImg = await this.loadRawImage(GIBS_FALLBACK_URL(tile.z, tile.x, tile.y), gen, tile);
          } else {
            throw new Error(`No fallback imagery for z=${tile.z}`);
          }
        }
      }

      return this.scheduleTextureUpload(gen, tile, true, baseImg);
    };

    const imageryPromise = loadImagery()
      .then((tex) => {
        if (gen !== this.cacheGeneration || !this.cache.has(tile.key)) {
          tex.dispose();
          return;
        }
        tile.imageryTex = tex;
        tile.imageryLoaded = true;
        tile.material.uniforms.uImageryMap.value = tex;
      })
      .catch(() => {
        /* Fallback remains base Earth texture */
      });

    const elevationPromise = this.loadRawImage(TERRARIUM_DEM_URL(tile.z, tile.x, tile.y), gen, tile)
      .then((demImg) => this.scheduleTextureUpload(gen, tile, false, demImg))
      .then((tex) => {
        if (gen !== this.cacheGeneration || !this.cache.has(tile.key)) {
          tex.dispose();
          return;
        }
        tile.elevationTex = tex;
        tile.elevationLoaded = true;
        tile.material.uniforms.uElevationMap.value = tex;
      })
      .catch(() => {
        /* Smooth ellipsoid fallback if DEM tile unavailable */
      });

    const tasks: Array<Promise<void>> = [imageryPromise, elevationPromise];
    if (style === 'hybrid' && !tile.labelTex && tile.z >= 9 && tile.z <= 13) {
      // Keep labels separate so the descent can dissolve them without flushing the satellite cache.
      tasks.push(this.loadRawImage(ESRI_LABELS_URL(tile.z, tile.x, tile.y), gen, tile)
        .then(img => this.scheduleTextureUpload(gen, tile, true, img))
        .then(tex => {
          if (gen !== this.cacheGeneration || this.cache.get(tile.key) !== tile) {
            tex.dispose();
            return;
          }
          tile.labelTex = tex;
          tile.material.uniforms.uLabelMap.value = tex;
        }, error => {
          if (gen === this.cacheGeneration && this.cache.get(tile.key) === tile) {
            console.warn(`Hybrid labels unavailable for ${tile.key}`, error);
          }
        }));
    }
    if (this.shouldLoadNightTile(tile)) {
      tasks.push(this.loadNightTileOverlay(tile));
    }
    await Promise.all(tasks);
  }

  private shouldLoadNightTile(tile: CachedTile): boolean {
    return (
      this.mapStyle !== 'osm' &&
      tile.z >= 4 &&
      tile.z <= 8 &&
      !tile.nightLoaded &&
      !tile.nightQueued &&
      tile.centerDir.dot(this.sunDirLocal) < 0.35
    );
  }

  private async loadNightTileOverlay(tile: CachedTile): Promise<void> {
    if (tile.nightLoaded || tile.nightQueued || tile.z < 4 || tile.z > 8) return;
    tile.nightQueued = true;
    const gen = this.cacheGeneration;
    try {
      const nightImg = await this.loadRawImage(GIBS_BLACK_MARBLE_URL(tile.z, tile.x, tile.y), gen, tile);
      const tex = await this.scheduleTextureUpload(gen, tile, true, nightImg);
      if (gen !== this.cacheGeneration || !this.cache.has(tile.key)) {
        tex.dispose();
        return;
      }
      tile.nightTex = tex;
      tile.nightLoaded = true;
      tile.material.uniforms.uTileNightMap.value = tex;
    } catch {
      /* Global 8K/4K Black Marble uNightMap remains seamless fallback */
    }
  }

  private evictIfNeeded(): void {
    if (this.cache.size <= this.maxCachedTiles) return;
    const candidates = Array.from(this.cache.values())
      .filter((t) => !t.wanted && t.opacity <= 0.02)
      .sort((a, b) => a.lastUsedMs - b.lastUsedMs);

    while (this.cache.size > this.maxCachedTiles && candidates.length > 0) {
      const victim = candidates.shift()!;
      this.cache.delete(victim.key);
      this.group.remove(victim.mesh);
      victim.mesh.geometry.dispose();
      victim.material.dispose();
      closeTextureBitmap(victim.imageryTex);
      closeTextureBitmap(victim.labelTex);
      closeTextureBitmap(victim.elevationTex);
      closeTextureBitmap(victim.nightTex);
    }
  }
}
