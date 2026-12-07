// Low-poly, flat-shaded fish in the CAPY KART style. Local space: +x is the nose, +y up.
// Length is 1 unit; scale the group for size.
import * as THREE from 'three';
import { speciesById, type SpeciesId } from '../game/balance';
import { mat } from './materials';

function m(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  return mesh;
}

export interface FishModel { group: THREE.Group; tail: THREE.Object3D }

export function buildFish(species: SpeciesId): FishModel {
  const sp = speciesById(species);
  const [bodyC, darkC, bellyC] = sp.colors;
  const body = sp.glow ? mat(bodyC, { emissive: sp.glow, emissiveIntensity: 0.55 }) : mat(bodyC);
  const dark = mat(darkC);
  const belly = mat(bellyC);
  const ink = mat('#2a1a12');
  const g = new THREE.Group();
  const tall = species === 'sunfish' || species === 'lantern_puffer' ? 0.62 : species === 'mud_catfish' || species === 'star_eel' ? 0.24 : species === 'moonray' ? 0.18 : species === 'big_pickle' ? 0.5 : 0.4;
  const wide = species === 'mud_catfish' ? 0.32 : species === 'moonray' ? 0.9 : species === 'lantern_puffer' ? 0.5 : 0.26;
  g.add(m(new THREE.IcosahedronGeometry(0.5, 1).scale(1, tall, wide), body));
  g.add(m(new THREE.IcosahedronGeometry(0.5, 1).scale(0.8, tall * 0.55, wide * 0.92), belly, 0.04, -tall * 0.18, 0));
  // tail
  const tail = new THREE.Group();
  tail.position.x = -0.42;
  tail.add(m(new THREE.ConeGeometry(tall * 0.5, 0.32, 4).rotateZ(Math.PI / 2).scale(1, 1, 0.25), dark, -0.14, 0, 0));
  g.add(tail);
  // fins
  g.add(m(new THREE.ConeGeometry(0.14, tall * 0.55, 4).scale(1.4, 1, 0.2), species === 'big_pickle' ? mat('#e3d23a') : dark, -0.04, tall * 0.48, 0));
  for (const z of [-1, 1]) {
    const fin = m(new THREE.ConeGeometry(0.08, 0.2, 4).scale(1, 1, 0.3), dark, 0.08, -tall * 0.25, z * wide * 0.45);
    fin.rotation.z = 2.4;
    g.add(fin);
  }
  // eyes (Big Pickle wears sunglasses instead)
  if (species === 'big_pickle') {
    for (const z of [-1, 1]) g.add(m(new THREE.BoxGeometry(0.16, 0.08, 0.04), ink, 0.3, 0.1, z * wide * 0.5));
    g.add(m(new THREE.BoxGeometry(0.03, 0.03, wide * 1.05), ink, 0.38, 0.12, 0));
    g.add(m(new THREE.ConeGeometry(0.1, 0.14, 5).rotateZ(-Math.PI / 2), mat('#e85d75'), 0.47, -0.04, 0));
    const bump = mat('#6f8f1c');
    for (let i = 0; i < 10; i++) g.add(m(new THREE.IcosahedronGeometry(0.035, 0), bump, -0.3 + (i % 5) * 0.13, 0.05 + Math.floor(i / 5) * 0.1, wide * 0.45 * (i % 2 ? 1 : -1)));
  } else {
    for (const z of [-1, 1]) {
      g.add(m(new THREE.IcosahedronGeometry(0.055, 0), mat('#ffffff'), 0.3, 0.06, z * wide * 0.42));
      g.add(m(new THREE.IcosahedronGeometry(0.03, 0), ink, 0.33, 0.06, z * wide * 0.47));
    }
  }
  if (species === 'pebble_perch') for (const x of [-0.2, 0, 0.18]) g.add(m(new THREE.BoxGeometry(0.06, tall * 0.7, wide * 1.02), dark, x, 0.03, 0));
  if (species === 'splash_bass') g.add(m(new THREE.BoxGeometry(0.7, 0.05, wide * 1.02), dark, -0.05, 0, 0));
  if (species === 'rainbow_darter') ['#ff5fa8', '#ffe45c', '#7ed06a'].forEach((c, i) => g.add(m(new THREE.BoxGeometry(0.62, 0.035, wide * 1.02), mat(c), -0.06, 0.08 - i * 0.07, 0)));
  if (species === 'lantern_puffer') for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const sp2 = m(new THREE.ConeGeometry(0.03, 0.1, 4), dark, Math.cos(a) * 0.3, Math.sin(a) * 0.28, 0); sp2.rotation.z = a - Math.PI / 2; g.add(sp2); }
  if (species === 'lantern_puffer') { const lure = m(new THREE.IcosahedronGeometry(0.06, 1), mat('#fff6a8', { emissive: '#ffe45c', emissiveIntensity: 1.5 }), 0.45, 0.42, 0); g.add(lure, m(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 3), ink, 0.38, 0.32, 0)); }
  if (species === 'star_eel') for (const x of [-0.3, -0.1, 0.1, 0.3]) g.add(m(new THREE.IcosahedronGeometry(0.035, 0), mat('#ffffff', { emissive: '#7dffb0', emissiveIntensity: 1.4 }), x, 0.06, 0));
  if (species === 'aurora_koi') for (const [x, y, c] of [[-0.12, 0.08, '#7dffb0'], [0.1, -0.02, '#7ad9ff'], [-0.28, 0, '#ffe45c']] as const) g.add(m(new THREE.IcosahedronGeometry(0.07, 0).scale(1, 1, 1.6), mat(c, { emissive: c, emissiveIntensity: 0.8 }), x, y, 0));
  if (species === 'golden_koi') for (const [x, y] of [[-0.12, 0.08], [0.1, -0.02], [-0.28, 0]]) g.add(m(new THREE.IcosahedronGeometry(0.07, 0).scale(1, 1, 1.6), mat('#fff4d6'), x, y, 0));
  if (species === 'mud_catfish') for (const z of [-1, 1]) {
    const w = m(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 3), ink, 0.52, -0.08, z * 0.1);
    w.rotation.set(z * 0.5, 0, 0.9);
    g.add(w);
  }
  return { group: g, tail };
}
