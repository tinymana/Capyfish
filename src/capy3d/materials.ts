import * as THREE from 'three';

/** Shared flat-shaded materials, cached by colour and options so batching can merge them. */
const mats = new Map<string, THREE.MeshStandardMaterial>();

export function mat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  const key = color + JSON.stringify(opts);
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.75, ...opts });
    mats.set(key, m);
  }
  return m;
}
