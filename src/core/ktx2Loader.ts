import type * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { AppRenderer } from './rendererTypes.ts';

let sharedKtx2Loader: KTX2Loader | null = null;

/**
 * Initializes the shared offline KTX2/Basis Universal transcoder pool
 * using the self-hosted transcoder assets in /public/basis/.
 */
export function initSharedKtx2Loader(renderer: AppRenderer): KTX2Loader {
  if (!sharedKtx2Loader) {
    sharedKtx2Loader = new KTX2Loader();
    sharedKtx2Loader.setTranscoderPath('/basis/');
    sharedKtx2Loader.setWorkerLimit(4);
    sharedKtx2Loader.detectSupport(renderer as THREE.WebGLRenderer);
  }
  return sharedKtx2Loader;
}

export function getSharedKtx2Loader(): KTX2Loader | null {
  return sharedKtx2Loader;
}

export function disposeSharedKtx2Loader(): void {
  if (sharedKtx2Loader) {
    sharedKtx2Loader.dispose();
    sharedKtx2Loader = null;
  }
}
