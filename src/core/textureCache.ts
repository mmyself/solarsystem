import * as THREE from 'three';
import { KTX2_TEXTURE_MANIFEST } from '../data/ktx2Manifest.ts';
import { getSharedKtx2Loader } from './ktx2Loader.ts';

export interface TextureLoadOptions {
  srgb?: boolean;
  anisotropy?: number;
  wrapS?: THREE.Wrapping;
  wrapT?: THREE.Wrapping;
  /** Optional max width/height in px; oversized images are downscaled via 2D canvas before GPU upload. */
  maxDim?: number;
  /** Skip KTX2 compressed texture lookup when CPU 2D-canvas pixel readback is required (e.g. DEM heightmaps). */
  bypassKtx2?: boolean;
}

interface CacheEntry {
  url: string;
  texture: THREE.Texture | null;
  promise: Promise<THREE.Texture>;
  isHero: boolean;
  refCount: number;
  releaseTimer: number | null;
}

/**
 * Centralized GPU texture cache with request deduplication and reference-counted
 * on-demand 4K hero textures that dispose when no longer near the camera.
 */
class TextureCache {
  private readonly entries = new Map<string, CacheEntry>();
  private defaultAnisotropy = 4;

  public setDefaultAnisotropy(val: number): void {
    this.defaultAnisotropy = Math.max(1, Math.min(8, val));
  }

  public getCached(url: string): THREE.Texture | null {
    return this.entries.get(url)?.texture ?? null;
  }

  public load(
    url: string,
    opts?: TextureLoadOptions,
    onLoaded?: (tex: THREE.Texture) => void,
    onError?: (err: unknown) => void
  ): Promise<THREE.Texture> {
    const existing = this.entries.get(url);
    if (existing) {
      if (existing.releaseTimer !== null) {
        window.clearTimeout(existing.releaseTimer);
        existing.releaseTimer = null;
      }
      if (existing.texture) {
        if (onLoaded) onLoaded(existing.texture);
        return existing.promise;
      }
      if (onLoaded) {
        existing.promise.then(onLoaded, () => {});
      }
      if (onError) {
        existing.promise.then(undefined, onError);
      }
      return existing.promise;
    }

    const srgb = opts?.srgb ?? true;
    const anisotropy = opts?.anisotropy ?? this.defaultAnisotropy;

    let entry: CacheEntry;
    const loadImageFallback = (
      resolve: (tex: THREE.Texture) => void,
      reject: (err: unknown) => void
    ): void => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      const decodePromise =
        typeof img.decode === 'function'
          ? img.decode()
          : new Promise<void>((res, rej) => {
              img.onload = () => res();
              img.onerror = (e) => rej(e);
            });
      decodePromise
        .then(() => {
          let source: HTMLImageElement | HTMLCanvasElement = img;
          const maxDim = opts?.maxDim ?? 0;
          if (maxDim > 0 && (img.naturalWidth > maxDim || img.naturalHeight > maxDim)) {
            const scale = maxDim / Math.max(img.naturalWidth, img.naturalHeight);
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              source = canvas;
              // Release decoded full-res image buffer once copied to scaled canvas
              img.src = '';
            }
          }
          const tex = new THREE.Texture(source);
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.anisotropy = anisotropy;
          if (opts?.wrapS !== undefined) tex.wrapS = opts.wrapS;
          if (opts?.wrapT !== undefined) tex.wrapT = opts.wrapT;
          tex.userData.sharedResource = true;
          tex.needsUpdate = true;
          entry.texture = tex;
          if (onLoaded) onLoaded(tex);
          resolve(tex);
        })
        .catch((err) => {
          this.entries.delete(url);
          if (onError) onError(err);
          reject(err);
        });
    };

    const normalizedUrl = url.split(/[?#]/, 1)[0];
    const ktx2Loader = !opts?.bypassKtx2 ? getSharedKtx2Loader() : null;
    const useKtx2 =
      Boolean(ktx2Loader) &&
      KTX2_TEXTURE_MANIFEST.has(normalizedUrl) &&
      /\.(jpe?g|png|webp)$/i.test(normalizedUrl);

    const promise = new Promise<THREE.Texture>((resolve, reject) => {
      if (useKtx2 && ktx2Loader) {
        const ktxUrl = normalizedUrl.replace(/\.(jpe?g|png|webp)$/i, '.ktx2');
        ktx2Loader
          .loadAsync(ktxUrl)
          .then((tex) => {
            tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            tex.anisotropy = anisotropy;
            if (opts?.wrapS !== undefined) tex.wrapS = opts.wrapS;
            if (opts?.wrapT !== undefined) tex.wrapT = opts.wrapT;
            tex.userData.sharedResource = true;
            tex.needsUpdate = true;
            entry.texture = tex;
            if (onLoaded) onLoaded(tex);
            resolve(tex);
          })
          .catch(() => {
            loadImageFallback(resolve, reject);
          });
        return;
      }
      loadImageFallback(resolve, reject);
    });

    entry = {
      url,
      texture: null,
      promise,
      isHero: false,
      refCount: 1,
      releaseTimer: null,
    };
    this.entries.set(url, entry);
    return promise;
  }

  /**
   * Acquires an on-demand high-res hero texture (4K Roman/JWST/ESO close-up).
   * Increments reference count and cancels any pending eviction timer.
   */
  public acquireHero(
    url: string,
    opts?: TextureLoadOptions,
    onLoaded?: (tex: THREE.Texture) => void
  ): Promise<THREE.Texture> {
    const existing = this.entries.get(url);
    if (existing) {
      existing.isHero = true;
      existing.refCount++;
      if (existing.releaseTimer !== null) {
        window.clearTimeout(existing.releaseTimer);
        existing.releaseTimer = null;
      }
      if (existing.texture) {
        onLoaded?.(existing.texture);
      } else if (onLoaded) {
        existing.promise.then(onLoaded, () => {});
      }
      return existing.promise;
    }

    const p = this.load(url, opts, onLoaded);
    const created = this.entries.get(url);
    if (created) {
      created.isHero = true;
      created.refCount = 1;
    }
    return p;
  }

  /**
   * Decrements hero texture refcount and disposes GPU VRAM after a grace period
   * so brief oscillations near the threshold do not thrash downloads/uploads.
   */
  public releaseHero(url: string, graceMs = 4500): void {
    const entry = this.entries.get(url);
    if (!entry || !entry.isHero) return;
    entry.refCount = Math.max(0, entry.refCount - 1);
    if (entry.refCount === 0 && entry.releaseTimer === null) {
      entry.releaseTimer = window.setTimeout(() => {
        const cur = this.entries.get(url);
        if (cur && cur.refCount === 0) {
          this.disposeUrl(url);
        }
      }, graceMs);
    }
  }

  public disposeUrl(url: string): void {
    const entry = this.entries.get(url);
    if (!entry) return;
    if (entry.releaseTimer !== null) {
      window.clearTimeout(entry.releaseTimer);
    }
    if (entry.texture) {
      entry.texture.dispose();
      entry.texture = null;
    }
    this.entries.delete(url);
  }

  public getStats(): { total: number; loaded: number; heroActive: number } {
    let loaded = 0;
    let heroActive = 0;
    for (const e of this.entries.values()) {
      if (e.texture) loaded++;
      if (e.isHero && e.refCount > 0) heroActive++;
    }
    return { total: this.entries.size, loaded, heroActive };
  }
}

export const textureCache = new TextureCache();
