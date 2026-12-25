import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getSharedKtx2Loader } from '../core/ktx2Loader.ts';
import { getSpacecraftPbrTextures } from './spacecraftPbrTextures.ts';

export const SPACECRAFT_GLB_PATHS: Partial<Record<string, string>> = {
  iss: '/models/iss.glb',
  hubble: '/models/hubble.glb',
  jwst: '/models/jwst.glb',
  roman: '/models/roman.glb',
  soho: '/models/soho.glb',
  juno: '/models/juno.glb',
  parker: '/models/parker.glb',
  'new-horizons': '/models/new-horizons.glb',
  'voyager-1': '/models/voyager.glb',
  'voyager-2': '/models/voyager.glb',
  'europa-clipper': '/models/europa-clipper.glb',
  euclid: '/models/euclid.glb',
  gaia: '/models/gaia.glb',
  hera: '/models/hera.glb',
};

const GLB_STRIP_NODE_PATTERNS: Partial<Record<string, RegExp>> = {
  '/models/iss.glb': /^(?:bendedtru|pCylinder)/i,
};

export interface GlbLoadOptions {
  targetMaxDim: number;
  groundBase?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  envMapIntensity?: number;
  minEmissiveLift?: number;
  rotY?: number;
}

let sharedLoader: GLTFLoader | null = null;
const templateCache = new Map<string, Promise<THREE.Group>>();

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/');
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder);
    const ktx2 = getSharedKtx2Loader();
    if (ktx2) loader.setKTX2Loader(ktx2);
    sharedLoader = loader;
  } else {
    const ktx2 = getSharedKtx2Loader();
    if (ktx2) sharedLoader.setKTX2Loader(ktx2);
  }
  return sharedLoader;
}

function markSharedSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) mesh.geometry.userData.sharedResource = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      mat.userData.sharedResource = true;
      for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
        if (value && (value as THREE.Texture).isTexture) {
          (value as THREE.Texture).userData.sharedResource = true;
        }
      }
    }
  });
}

function ensureFloat32Attribute(geo: THREE.BufferGeometry, name: string): void {
  const attr = geo.getAttribute(name);
  if (!attr || !('array' in attr) || attr.array instanceof Float32Array) return;
  const src = attr as THREE.BufferAttribute;
  const out = new Float32Array(src.count * src.itemSize);
  for (let i = 0; i < src.count; i++) {
    out[i * src.itemSize] = src.getX(i);
    if (src.itemSize >= 2) out[i * src.itemSize + 1] = src.getY(i);
    if (src.itemSize >= 3) out[i * src.itemSize + 2] = src.getZ(i);
    if (src.itemSize >= 4) out[i * src.itemSize + 3] = src.getW(i);
  }
  geo.setAttribute(name, new THREE.BufferAttribute(out, src.itemSize, false));
}

export function mergeStaticMeshesByMaterial(root: THREE.Group): THREE.Group {
  let meshCount = 0;
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshCount++;
  });
  if (meshCount <= 12) return root;

  root.updateMatrixWorld(true);
  const buckets = new Map<
    THREE.Material,
    { geoms: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean; renderOrder: number }
  >();
  const outGroup = new THREE.Group();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
    const isInstanced = (mesh as THREE.InstancedMesh).isInstancedMesh;
    const hasMorph = Boolean(mesh.morphTargetInfluences?.length);
    if (isSkinned || isInstanced || hasMorph || Array.isArray(mesh.material) || !mesh.material) {
      const clone = mesh.clone();
      mesh.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
      clone.updateMatrix();
      outGroup.add(clone);
      return;
    }

    let bucket = buckets.get(mesh.material);
    if (!bucket) {
      bucket = { geoms: [], castShadow: false, receiveShadow: false, renderOrder: 0 };
      buckets.set(mesh.material, bucket);
    }
    bucket.castShadow = bucket.castShadow || mesh.castShadow;
    bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
    bucket.renderOrder = Math.max(bucket.renderOrder, mesh.renderOrder);
    const g = mesh.geometry.clone();
    ensureFloat32Attribute(g, 'position');
    ensureFloat32Attribute(g, 'normal');
    ensureFloat32Attribute(g, 'uv');
    g.applyMatrix4(mesh.matrixWorld);
    bucket.geoms.push(g);
  });

  for (const [mat, bucket] of buckets) {
    const { geoms, castShadow, receiveShadow, renderOrder } = bucket;
    const applyProps = (m: THREE.Mesh) => {
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
      m.renderOrder = renderOrder;
      return m;
    };
    if (geoms.length === 1) {
      geoms[0].computeBoundingSphere();
      outGroup.add(applyProps(new THREE.Mesh(geoms[0], mat)));
      continue;
    }
    const commonAttrs = ['position', 'normal', 'uv'].filter((name) =>
      geoms.every((g) => Boolean(g.getAttribute(name)))
    );
    if (!commonAttrs.includes('position')) {
      for (const g of geoms) outGroup.add(applyProps(new THREE.Mesh(g, mat)));
      continue;
    }
    const anyIndexed = geoms.some((g) => g.index !== null);
    for (const g of geoms) {
      for (const attrName of Object.keys(g.attributes)) {
        if (!commonAttrs.includes(attrName)) g.deleteAttribute(attrName);
      }
      g.morphAttributes = {};
      // mergeGeometries requires either all indexed or all non-indexed; synthesize sequential index rather than exploding vertices via toNonIndexed()
      if (anyIndexed && !g.index) {
        const count = g.getAttribute('position').count;
        const arr = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
        for (let i = 0; i < count; i++) arr[i] = i;
        g.setIndex(new THREE.BufferAttribute(arr, 1));
      }
    }
    const merged = mergeGeometries(geoms, false);
    if (merged) {
      for (const g of geoms) g.dispose();
      merged.computeBoundingSphere();
      outGroup.add(applyProps(new THREE.Mesh(merged, mat)));
    } else {
      for (const g of geoms) {
        g.computeBoundingSphere();
        outGroup.add(applyProps(new THREE.Mesh(g, mat)));
      }
    }
  }

  return outGroup;
}

function ensureBoxUvs(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const uvScale = 5.0 / Math.max(size.x, size.y, size.z, 1e-4);

  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const normMat = new THREE.Matrix3();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const g = mesh.geometry;
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (g.getAttribute('uv')) return;

    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    if (!pos) return;
    const uvs = new Float32Array(pos.count * 2);
    normMat.getNormalMatrix(mesh.matrixWorld);

    for (let i = 0; i < pos.count; i++) {
      tmpPos.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (norm) {
        tmpNorm.fromBufferAttribute(norm, i).applyMatrix3(normMat).normalize();
      } else {
        tmpNorm.set(0, 1, 0);
      }
      const ax = Math.abs(tmpNorm.x);
      const ay = Math.abs(tmpNorm.y);
      const az = Math.abs(tmpNorm.z);
      let u: number;
      let v: number;
      if (ax >= ay && ax >= az) {
        u = tmpPos.z;
        v = tmpPos.y;
      } else if (ay >= ax && ay >= az) {
        u = tmpPos.x;
        v = tmpPos.z;
      } else {
        u = tmpPos.x;
        v = tmpPos.y;
      }
      uvs[i * 2] = u * uvScale;
      uvs[i * 2 + 1] = v * uvScale;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  });
}

export function loadRawGlbTemplate(url: string, skipMerge = false): Promise<THREE.Group> {
  return loadRawTemplate(url, skipMerge);
}

function loadRawTemplate(url: string, skipMerge = false): Promise<THREE.Group> {
  const cacheKey = skipMerge ? `${url}#unmerged` : url;
  let pending = templateCache.get(cacheKey);
  if (!pending) {
    pending = getLoader()
      .loadAsync(url)
      .then((gltf) => {
        const scene = gltf.scene;
        const stripPattern = GLB_STRIP_NODE_PATTERNS[url];
        if (stripPattern) {
          const toRemove: THREE.Object3D[] = [];
          scene.traverse((obj) => {
            if (obj !== scene && stripPattern.test(obj.name)) {
              toRemove.push(obj);
            }
          });
          for (const obj of toRemove) {
            obj.parent?.remove(obj);
          }
        }
        ensureBoxUvs(scene);
        const out = skipMerge ? scene : mergeStaticMeshesByMaterial(scene);
        markSharedSubtree(out);
        return out;
      });
    templateCache.set(cacheKey, pending);
  }
  return pending;
}

function applySpacecraftPbrUpgrade(std: THREE.MeshStandardMaterial, url: string): void {
  if (std.map) return;
  const tex = getSpacecraftPbrTextures();
  const n = (std.name || '').toLowerCase();

  if (url === '/models/iss.glb') {
    if (n.includes('lambert7')) {
      std.map = tex.solarGoldMap;
      std.bumpMap = tex.solarBump;
      std.bumpScale = 0.015;
      std.color.setHex(0xffffff);
      std.metalness = 0.44;
      std.roughness = 0.28;
    } else if (n.includes('lambert3')) {
      std.map = tex.radiatorMap;
      std.bumpMap = tex.hullBump;
      std.bumpScale = 0.012;
      std.color.setHex(0xf2f6fc);
      std.metalness = 0.22;
      std.roughness = 0.34;
    } else if (
      n.includes('anisotropic') ||
      n.includes('apollohorns') ||
      n.includes('bendedtruss')
    ) {
      std.map = tex.hullPanelMap;
      std.bumpMap = tex.hullBump;
      std.bumpScale = 0.016;
      std.color.setHex(0xb4c0d1);
      std.metalness = 0.72;
      std.roughness = 0.34;
    } else if (n.includes('soyuz_blinn4')) {
      std.map = tex.goldFoilMap;
      std.bumpMap = tex.foilBump;
      std.bumpScale = 0.018;
      std.color.setHex(0xffffff);
      std.metalness = 0.82;
      std.roughness = 0.28;
    } else if (n.includes('soyuz_blinn2') || n.includes('soyuz_blinn3')) {
      std.bumpMap = tex.carbonBump;
      std.bumpScale = 0.016;
      std.color.setHex(0x3a4842);
      std.metalness = 0.45;
      std.roughness = 0.40;
    } else {
      std.map = tex.hullPanelMap;
      std.bumpMap = tex.hullBump;
      std.bumpScale = 0.014;
      std.color.setHex(0xdce5f2);
      std.metalness = 0.46;
      std.roughness = 0.32;
    }
    return;
  }

  if (url === '/models/jwst.glb') {
    if (n.includes('omnimirror')) {
      std.color.setHex(0xdce6f5);
      std.metalness = 0.92;
      std.roughness = 0.14;
    } else if (n.includes('mirror')) {
      std.bumpMap = tex.hexMirrorBump;
      std.bumpScale = 0.008;
      std.color.setHex(0xf7c73c);
      std.metalness = 0.94;
      std.roughness = 0.14;
    } else if (n.includes('pinkmli') || n.includes('pmli') || n.includes('shld_pink')) {
      std.map = tex.silverFoilMap;
      std.bumpMap = tex.foilBump;
      std.bumpScale = 0.022;
      std.color.setHex(0xc989aa);
      std.metalness = 0.68;
      std.roughness = 0.30;
    } else if (
      n.includes('silver_mli') ||
      n.includes('silvermli') ||
      n.includes('smli') ||
      n.includes('shld_silv')
    ) {
      std.map = tex.silverFoilMap;
      std.bumpMap = tex.foilBump;
      std.bumpScale = 0.022;
      std.color.setHex(0xd6dfee);
      std.metalness = 0.80;
      std.roughness = 0.28;
    } else if (n.includes('gold')) {
      std.map = tex.goldFoilMap;
      std.bumpMap = tex.foilBump;
      std.bumpScale = 0.022;
      std.color.setHex(0xffffff);
      std.metalness = 0.86;
      std.roughness = 0.26;
    } else if (n.includes('sacells')) {
      std.map = tex.solarBlueMap;
      std.bumpMap = tex.solarBump;
      std.bumpScale = 0.015;
      std.color.setHex(0xffffff);
      std.metalness = 0.38;
      std.roughness = 0.24;
    } else if (
      n.includes('blk_mli') ||
      n.includes('blkmli') ||
      n.includes('carbon') ||
      n.includes('graphite') ||
      n.includes('black') ||
      n.includes('bafl')
    ) {
      std.bumpMap = tex.carbonBump;
      std.bumpScale = 0.018;
      std.color.setHex(0x2c3038);
      std.metalness = 0.26;
      std.roughness = 0.44;
    } else if (n.includes('alum') || n.includes('ring_ssm')) {
      std.map = tex.hullPanelMap;
      std.bumpMap = tex.hullBump;
      std.bumpScale = 0.012;
      std.color.setHex(0xbcc9db);
      std.metalness = 0.78;
      std.roughness = 0.28;
    } else if (n.includes('white')) {
      std.map = tex.hullPanelMap;
      std.bumpMap = tex.hullBump;
      std.bumpScale = 0.012;
      std.color.setHex(0xeef3fa);
      std.metalness = 0.22;
      std.roughness = 0.36;
    } else {
      std.map = tex.hullPanelMap;
      std.bumpMap = tex.hullBump;
      std.bumpScale = 0.012;
      std.metalness = 0.45;
      std.roughness = 0.36;
    }
    return;
  }

  // Roman, Juno, SOHO, untextured slots of Parker & general spacecraft GLBs
  if (n.includes('solarface') || n.includes('solar-face') || n.includes('solar-edge')) {
    std.map = tex.solarBlueMap;
    std.bumpMap = tex.solarBump;
    std.bumpScale = 0.015;
    std.color.setHex(0xffffff);
    std.metalness = 0.36;
    std.roughness = 0.24;
  } else if (n.includes('gold') || n.includes('bronze') || n.includes('soho-main-')) {
    std.map = tex.goldFoilMap;
    std.bumpMap = tex.foilBump;
    std.bumpScale = 0.020;
    std.color.setHex(n.includes('bronze') ? 0xdcb982 : 0xffffff);
    std.metalness = 0.86;
    std.roughness = 0.26;
  } else if (n.includes('lens') || n.includes('mirror')) {
    std.color.setHex(0x6f8fd1);
    std.metalness = 0.90;
    std.roughness = 0.12;
  } else if (n.includes('foil') || n.includes('silver') || n.includes('metal')) {
    std.map = tex.silverFoilMap;
    std.bumpMap = tex.foilBump;
    std.bumpScale = 0.018;
    std.color.setHex(0xd2dce9);
    std.metalness = 0.78;
    std.roughness = 0.28;
  } else if (
    n.includes('black') ||
    n.includes('krinkle') ||
    n.includes('solarback') ||
    n.includes('dkgrey') ||
    n.includes('grey-dk') ||
    n.includes('bot-') ||
    n.includes('mid-') ||
    n.includes('inside') ||
    n.includes('dark')
  ) {
    std.bumpMap = tex.carbonBump;
    std.bumpScale = 0.018;
    std.color.setHex(0x2d323b);
    std.metalness = 0.28;
    std.roughness = 0.46;
  } else if (
    n.includes('white') ||
    n.includes('dish') ||
    n.includes('cylinder') ||
    n.includes('door') ||
    n.includes('lightgrey') ||
    n.includes('radiator')
  ) {
    std.map = tex.hullPanelMap;
    std.bumpMap = tex.hullBump;
    std.bumpScale = 0.014;
    std.color.setHex(n.includes('grey') ? 0xc8d2df : 0xe4ecf6);
    std.metalness = 0.42;
    std.roughness = 0.34;
  } else {
    std.map = tex.hullPanelMap;
    std.bumpMap = tex.hullBump;
    std.bumpScale = 0.012;
    std.metalness = 0.48;
    std.roughness = 0.36;
  }
}

function enhanceMaterial(
  mat: THREE.Material,
  url: string,
  envMapIntensity: number,
  minEmissiveLift: number
): THREE.Material {
  const cloned = mat.clone();
  const std = cloned as THREE.MeshStandardMaterial;
  if ('isMeshStandardMaterial' in std && std.isMeshStandardMaterial) {
    applySpacecraftPbrUpgrade(std, url);
  }
  if ('envMapIntensity' in std) {
    std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, envMapIntensity);
  }
  for (const texKey of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'] as const) {
    const tex = std[texKey];
    if (tex && tex.anisotropy < 4) {
      tex.anisotropy = 4;
    }
  }
  if (minEmissiveLift > 0 && std.emissive instanceof THREE.Color) {
    const lum = std.emissive.r + std.emissive.g + std.emissive.b;
    if (lum < 0.02 && !std.emissiveMap) {
      const col = std.color instanceof THREE.Color ? std.color : new THREE.Color(0x9aa4b4);
      std.emissive.setRGB(
        Math.max(col.r * minEmissiveLift, minEmissiveLift * 0.55),
        Math.max(col.g * minEmissiveLift, minEmissiveLift * 0.6),
        Math.max(col.b * minEmissiveLift, minEmissiveLift * 0.68)
      );
    }
  }
  cloned.needsUpdate = true;
  return cloned;
}

export async function loadNormalizedGlb(url: string, opts: GlbLoadOptions): Promise<THREE.Group> {
  const raw = await loadRawTemplate(url);
  const inner = raw.clone(true);
  inner.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
  const scale = opts.targetMaxDim / maxDim;

  inner.scale.multiplyScalar(scale);
  inner.position.set(
    -center.x * scale,
    opts.groundBase ? -box.min.y * scale : -center.y * scale,
    -center.z * scale
  );

  const wrapper = new THREE.Group();
  wrapper.add(inner);
  if (opts.rotY) wrapper.rotation.y = opts.rotY;

  const castShadow = Boolean(opts.castShadow);
  const receiveShadow = Boolean(opts.receiveShadow);
  const envMapIntensity = opts.envMapIntensity ?? 1.35;
  const minEmissiveLift = opts.minEmissiveLift ?? 0;

  inner.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) =>
        enhanceMaterial(m, url, envMapIntensity, minEmissiveLift)
      );
    } else if (mesh.material) {
      mesh.material = enhanceMaterial(mesh.material, url, envMapIntensity, minEmissiveLift);
    }
  });

  return wrapper;
}
