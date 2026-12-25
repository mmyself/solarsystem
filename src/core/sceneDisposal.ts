import * as THREE from 'three';

const TEXTURE_MATERIAL_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'bumpMap',
  'alphaMap',
  'emissiveMap',
  'aoMap',
  'displacementMap',
  'specularMap',
  'envMap',
  'lightMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
] as const;

function isShared(obj: { userData?: Record<string, unknown> } | null | undefined): boolean {
  return Boolean(obj?.userData?.sharedResource);
}

/**
 * Recursively disposes geometries, materials, and owned GPU textures in an Object3D
 * subtree, skipping any resource tagged with `userData.sharedResource = true`
 * (e.g. textureCache entries or cached GLB templates from modelLoader).
 */
export function disposeObject3DTree(root: THREE.Object3D): {
  geometries: number;
  materials: number;
  textures: number;
} {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const asRenderable = obj as THREE.Mesh & THREE.Line & THREE.Points;
    const geo = asRenderable.geometry;
    if (geo && !isShared(geo)) {
      seenGeos.add(geo);
    }
    const rawMat = asRenderable.material;
    if (!rawMat) return;
    const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
    for (const mat of mats) {
      if (!mat || isShared(mat)) continue;
      seenMats.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (const key of TEXTURE_MATERIAL_KEYS) {
        const val = record[key];
        if (val && (val as THREE.Texture).isTexture && !isShared(val as THREE.Texture)) {
          seenTexs.add(val as THREE.Texture);
        }
      }
      // Also check ShaderMaterial uniforms for owned textures
      const uniforms = (mat as THREE.ShaderMaterial).uniforms;
      if (uniforms && typeof uniforms === 'object') {
        for (const u of Object.values(uniforms)) {
          const v = u?.value;
          if (v && (v as THREE.Texture).isTexture && !isShared(v as THREE.Texture)) {
            seenTexs.add(v as THREE.Texture);
          }
        }
      }
    }
  });

  for (const tex of seenTexs) tex.dispose();
  for (const mat of seenMats) mat.dispose();
  for (const geo of seenGeos) geo.dispose();

  root.clear();
  return {
    geometries: seenGeos.size,
    materials: seenMats.size,
    textures: seenTexs.size,
  };
}
