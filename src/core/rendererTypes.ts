import type * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';

/**
 * Shared renderer union used while migrating scenes from WebGLRenderer to WebGPURenderer.
 * Both expose `.shadowMap`, `.domElement`, `.render()`, and `.xr`.
 */
export type AppRenderer = THREE.WebGLRenderer | WebGPURenderer;

/** Safe max anisotropy query for both WebGLRenderer and WebGPURenderer. */
export function getRendererMaxAnisotropy(renderer: AppRenderer): number {
  const r = renderer as {
    getMaxAnisotropy?: () => number;
    capabilities?: { getMaxAnisotropy?: () => number };
  };
  if (typeof r.getMaxAnisotropy === 'function') return r.getMaxAnisotropy();
  if (typeof r.capabilities?.getMaxAnisotropy === 'function') return r.capabilities.getMaxAnisotropy();
  return 1;
}

/** Safe max 2D texture dimension query for both WebGLRenderer and WebGPURenderer. */
export function getRendererMaxTextureSize(renderer: AppRenderer): number {
  const r = renderer as {
    capabilities?: { maxTextureSize?: number };
    backend?: { device?: { limits?: { maxTextureDimension2D?: number } } };
  };
  if (typeof r.capabilities?.maxTextureSize === 'number') return r.capabilities.maxTextureSize;
  const gpuLimit = r.backend?.device?.limits?.maxTextureDimension2D;
  if (typeof gpuLimit === 'number') return gpuLimit;
  return 8192;
}
