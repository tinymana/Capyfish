// Palm trees from CAPY KART (tinymana/capykart src/render/trees.ts), vertex-coloured and merged.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function colored(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng.attributes.uv) ng.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = ng.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return ng;
}


export function palmGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.26, 0.42, 9, 7, 6);
  const tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i) + 4.5;
    tp.setX(i, tp.getX(i) + (y / 9) ** 2 * 1.3);
    tp.setY(i, y);
  }
  trunk.computeVertexNormals();
  // Banded bark from vertex colours (cheaper than ring geometry).
  const bark = colored(trunk, '#9a6b3f');
  const bc = bark.attributes.color as THREE.BufferAttribute;
  const bp = bark.attributes.position as THREE.BufferAttribute;
  const dark = new THREE.Color('#7d5532');
  for (let i = 0; i < bc.count; i++) if (Math.floor(bp.getY(i) / 1.5) % 2) bc.setXYZ(i, dark.r, dark.g, dark.b);
  parts.push(bark);
  const topX = 1.3;
  for (let f = 0; f < 7; f++) {
    const leaf = new THREE.PlaneGeometry(1.3, 5, 1, 5);
    const lp = leaf.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const along = lp.getY(i) + 2.5;
      const across = lp.getX(i);
      lp.setXYZ(i, across * (1 - along / 6), -0.09 * along * along + Math.abs(across) * 0.25, along);
    }
    leaf.computeVertexNormals();
    leaf.rotateY((f / 7) * Math.PI * 2);
    leaf.translate(topX, 9, 0);
    parts.push(colored(leaf, f % 2 ? '#3fae4a' : '#57c35a'));
  }
  for (let c = 0; c < 3; c++) {
    const nut = new THREE.IcosahedronGeometry(0.28, 0);
    const a = (c / 3) * Math.PI * 2;
    nut.translate(topX + Math.cos(a) * 0.35, 8.6, Math.sin(a) * 0.35);
    parts.push(colored(nut, '#6b4a2a'));
  }
  return mergeGeometries(parts)!;
}

