import { skinMaterial } from './patterns';
import * as THREE from 'three';
import type { CapyLook } from './look';
import { mat } from './materials';

/**
 * The modular capybara. Body, head and every cosmetic slot are built from the look, so new
 * cosmetics are new cases here, never changes to the base model. PLACEHOLDER procedural art.
 *
 * Local space: +x forward (the snout), +y up, +z right.
 */

export interface CapyParts {
  group: THREE.Group;
  head: THREE.Group;
  torso: THREE.Mesh;
  /** Things that sway on their own (cape, scarf tail). */
  flappy: THREE.Object3D[];
}

const texCache = new Map<string, THREE.Texture>();
function outfitTex(key: string, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture {
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  draw(c.getContext('2d')!);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

function outfitMaterial(look: CapyLook): THREE.Material {
  const col = look.outfitColor;
  const plain = (c: string) => mat(c, { roughness: 0.8 });
  const textured = (key: string, draw: (g: CanvasRenderingContext2D) => void) =>
    new THREE.MeshStandardMaterial({ map: outfitTex(key, draw), flatShading: true, roughness: 0.85 });
  if (typeof document === 'undefined') return plain(col);
  switch (look.outfit) {
    case 'hawaiian':
      return textured(`haw${col}`, (g) => {
        g.fillStyle = col;
        g.fillRect(0, 0, 128, 128);
        const flower = (x: number, y: number, r: number) => {
          g.fillStyle = '#ffffff';
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2;
            g.beginPath();
            g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, Math.PI * 2);
            g.fill();
          }
          g.fillStyle = '#ffd23f';
          g.beginPath();
          g.arc(x, y, r * 0.45, 0, Math.PI * 2);
          g.fill();
        };
        flower(30, 30, 9);
        flower(92, 58, 11);
        flower(40, 100, 8);
        flower(110, 118, 7);
      });
    case 'racing':
      return textured(`race${col}`, (g) => {
        g.fillStyle = col;
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#ffffff';
        g.fillRect(52, 0, 10, 128);
        g.fillRect(70, 0, 10, 128);
        g.fillStyle = '#1d1240';
        g.fillRect(0, 0, 128, 10);
      });
    case 'tuxedo':
      return textured('tux', (g) => {
        g.fillStyle = '#22202a';
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(40, 0);
        g.lineTo(64, 90);
        g.lineTo(88, 0);
        g.fill();
        g.fillStyle = '#22202a';
        for (const y of [40, 60, 80]) g.fillRect(62, y, 4, 4);
      });
    case 'pajamas':
      return textured(`pj${col}`, (g) => {
        g.fillStyle = '#eef3ff';
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = col;
        for (let y = 0; y < 128; y += 22) for (let x = (y / 22) % 2 ? 11 : 0; x < 128; x += 22) {
          g.beginPath();
          g.arc(x + 6, y + 6, 5, 0, Math.PI * 2);
          g.fill();
        }
      });
    case 'pirate':
      return textured('pirate', (g) => {
        for (let y = 0; y < 128; y += 16) {
          g.fillStyle = (y / 16) % 2 ? '#ffffff' : '#c0392b';
          g.fillRect(0, y, 128, 16);
        }
      });
    case 'superhero':
      return textured(`hero${col}`, (g) => {
        g.fillStyle = col;
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#ffd23f';
        g.beginPath();
        g.arc(64, 54, 24, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = col;
        g.font = 'bold 34px sans-serif';
        g.textAlign = 'center';
        g.fillText('C', 64, 66);
      });
    case 'dino':
      return textured('dino', (g) => {
        g.fillStyle = '#5fb84a';
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#3f9a3a';
        for (let i = 0; i < 9; i++) {
          g.beginPath();
          g.arc((i * 41) % 128, (i * 67) % 128, 9, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#d8f0a0';
        g.fillRect(44, 60, 40, 68);
      });
    case 'holiday':
      return textured('holiday', (g) => {
        g.fillStyle = '#c0392b';
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#ffffff';
        for (let x = 0; x < 128; x += 16) {
          g.beginPath();
          g.moveTo(x, 40);
          g.lineTo(x + 8, 30);
          g.lineTo(x + 16, 40);
          g.fill();
        }
        g.fillStyle = '#2e8b57';
        g.fillRect(0, 44, 128, 10);
        g.fillStyle = '#ffffff';
        for (let x = 8; x < 128; x += 32) g.fillRect(x, 80, 8, 8), g.fillRect(x + 12, 92, 8, 8);
      });
    default:
      return plain(col);
  }
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}
/**
 * A strip of cloth (scarf end, cape) made of hinged segments. `flutter` bends it: hanging down
 * when parked, streaming back and rippling in the wind at speed.
 */
function streamer(len: number, width: number, thick: number, m: THREE.Material, segs: number, hang: number): THREE.Group {
  const root = new THREE.Group();
  const pivots: THREE.Group[] = [];
  const seg = len / segs;
  let parent: THREE.Object3D = root;
  for (let i = 0; i < segs; i++) {
    const p = new THREE.Group();
    if (i > 0) p.position.x = -seg;
    const piece = new THREE.Mesh(new THREE.BoxGeometry(seg * 1.04, thick, width * (1 - i * 0.04)), m);
    piece.position.x = -seg / 2;
    piece.castShadow = true;
    p.add(piece);
    parent.add(p);
    pivots.push(p);
    parent = p;
  }
  root.userData.chain = pivots;
  root.userData.hang = hang;
  return root;
}

/**
 * Wind on cloth: `speed` in m/s, `turn` = steering (-1..1). Chains stream back and ripple;
 * anything else just sways.
 */
export function flutter(flappy: THREE.Object3D[], t: number, speed: number, turn = 0): void {
  const v = Math.min(1, Math.abs(speed) / 22);
  for (const f of flappy) {
    const chain = f.userData.chain as THREE.Group[] | undefined;
    const u = f.userData;
    if (u.spin) {
      f.rotation.y = t * (6 + v * 30);
      continue;
    }
    if (u.bob) {
      u.baseY ??= f.position.y;
      f.position.y = u.baseY + Math.sin(t * 3 + f.id) * 0.02;
      f.rotation.z = Math.sin(t * 5 + f.id) * 0.15 * (0.3 + v);
      continue;
    }
    if (u.wing) {
      f.rotation.y = u.wing * (0.25 + Math.sin(t * (3 + v * 8)) * 0.35);
      continue;
    }
    if (u.balloon) {
      // Trails back in the wind, bobbing.
      f.rotation.z = 0.15 + v * 0.9 + Math.sin(t * 2.2 + f.id) * 0.1;
      f.rotation.x = Math.sin(t * 1.7) * 0.15;
      continue;
    }
    if (u.flicker) {
      f.scale.y = 0.6 + Math.abs(Math.sin(t * 30 + f.id)) * 0.6 + v * 0.8;
      continue;
    }
    if (!chain) {
      f.rotation.x = Math.sin(t * 9 + f.id) * 0.25 * (0.3 + v);
      continue;
    }
    const hang = f.userData.hang as number;
    // Root angle: hanging (negative = droop) blending to nearly level at speed.
    const lift = hang * (1 - v) - 0.08 * v;
    const freq = 4 + v * 12;
    const amp = 0.08 + v * 0.22;
    chain.forEach((p, i) => {
      const wave = Math.sin(t * freq - i * 0.9 + f.id) * amp * (0.4 + i * 0.25);
      p.rotation.z = (i === 0 ? lift : 0) + wave * 0.6 + (i === 0 ? 0 : (hang * (1 - v)) / chain.length);
      p.rotation.y = turn * 0.12 * i * v + Math.sin(t * freq * 0.7 - i * 1.3) * amp * 0.35;
    });
  }
}

function sphere(r: number, m: THREE.Material, x = 0, y = 0, z = 0, detail = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}
function cyl(rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 10): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

export function buildCapybara(look: CapyLook, sitting = true): CapyParts {
  const g = new THREE.Group();
  const flappy: THREE.Object3D[] = [];
  const furC = new THREE.Color(look.fur);
  const fur: THREE.Material =
    look.skin === 'golden' ? mat('#ffd23f', { roughness: 0.25, metalness: 0.35, emissive: '#8a6a00', emissiveIntensity: 0.3 }) : look.skin && look.skin !== 'natural' ? skinMaterial(look.skin, look.fur) : mat(look.fur);
  const furDark = mat(furC.clone().multiplyScalar(0.72).getStyle());
  const furLight = mat(furC.clone().lerp(new THREE.Color('#f3dcc0'), 0.45).getStyle());
  const ink = mat('#2a1a12');
  const chubW = 1 + look.chub * 0.35;
  const y0 = sitting ? 0 : 0.08;

  // --- Body ---
  const torso = box(0.78, 0.78, 0.86 * chubW, outfitMaterial(look), -0.05, y0 + 0.42, 0);
  g.add(torso);
  const sp = look.species ?? 'capybara';
  const bellyMat = look.outfit === 'dino' ? mat('#d8f0a0') : sp === 'penguin' || sp === 'otter' || sp === 'redpanda' ? mat(sp === 'redpanda' ? '#3a2018' : '#f6f0e4') : sp === 'capybara' ? fur : furLight;
  g.add(box(0.5 + look.chub * 0.12, 0.5, 0.88 * chubW, bellyMat, 0.2, y0 + 0.32, 0)); // belly
  speciesBody(sp, g, y0, chubW, fur, furDark, furLight);
  const pawMat = look.pattern === 'socks' ? furLight : furDark;
  if (sitting) {
    for (const z of [-0.36, 0.36]) {
      const arm = box(0.52, 0.2, 0.2, look.outfit === 'tee' || look.outfit === 'hawaiian' ? fur : outfitMaterial(look), 0.32, 0.55, z * chubW);
      arm.rotation.z = -0.35;
      g.add(arm);
      g.add(sphere(0.12, pawMat, 0.58, 0.46, z * 0.8 * chubW));
    }
  } else {
    for (const [x, z] of [[0.3, -0.3], [0.3, 0.3], [-0.3, -0.3], [-0.3, 0.3]]) g.add(box(0.2, 0.3, 0.2, pawMat, x, 0.12, z * chubW));
  }
  if (look.pattern === 'spots') {
    for (const [x, y, z] of [[-0.2, 0.62, 0.42], [-0.35, 0.4, -0.42], [0.0, 0.7, -0.4]]) {
      const s = sphere(0.1, furLight, x, y0 + y, z * chubW, 0);
      s.scale.set(1, 1, 0.3);
      g.add(s);
    }
  }
  if (look.outfit === 'superhero') {
    const cape = streamer(0.95, 0.9, 0.03, mat(look.outfitColor === '#e8473c' ? '#c0392b' : '#e8473c'), 5, -1.35);
    cape.position.set(-0.42, y0 + 0.75, 0);
    g.add(cape);
    flappy.push(cape);
  }
  if (look.outfit === 'pirate') {
    const sash = box(0.8, 0.12, 0.9 * chubW, mat('#2b2633'), -0.04, y0 + 0.2, 0);
    g.add(sash);
  }

  // --- Head ---
  const head = new THREE.Group();
  head.position.set(0.12, (sitting ? 0.98 : 0.95) + (look.size - 1) * 0.2, 0);
  const skull = box(0.7, 0.6, 0.64, look.outfit === 'dino' ? mat('#5fb84a') : fur, 0.1, 0, 0);
  head.add(skull);
  // The snout: the capybara's long blunt muzzle, or each friend's own face.
  const MX = speciesSnout(sp, look, head, fur, furLight, ink);
  const MY = sp === 'capybara' ? 0 : 0.05;
  if (look.pattern === 'mask') head.add(box(0.3, 0.2, 0.66, furDark, 0.35, 0.1, 0));
  if (look.pattern === 'stripe') head.add(box(0.72, 0.06, 0.16, furLight, 0.12, 0.31, 0));

  // Mouth
  if (sp === 'duck' || sp === 'penguin') {
    /* a beak has no mouth line */
  } else if (look.mouth === 'content') head.add(box(0.04, 0.03, 0.22, ink, MX, -0.17 + MY, 0));
  else if (look.mouth === 'serene') head.add(box(0.04, 0.025, 0.12, ink, MX, -0.17 + MY, 0));
  else if (look.mouth === 'o') head.add(box(0.04, 0.08, 0.08, ink, MX, -0.17 + MY, 0));
  else if (look.mouth === 'smug') {
    const m = box(0.04, 0.03, 0.22, ink, MX, -0.16 + MY, 0.02);
    m.rotation.x = 0.35;
    head.add(m);
  } else {
    const grin = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 4, 10, Math.PI), ink);
    grin.position.set(MX + 0.005, -0.13 + MY, 0);
    grin.rotation.set(0, Math.PI / 2, Math.PI);
    head.add(grin);
  }

  // Eyes and ears
  for (const z of [-0.26, 0.26]) {
    const ez = z * 1.18;
    if (sp === 'frog') {
      // Frog eyes sit on bumps on top of the head.
      head.add(sphere(0.15, fur, 0.22, 0.32, z * 1.05, 1));
      head.add(sphere(0.1, mat('#ffffff'), 0.3, 0.36, z * 1.05, 1));
      head.add(sphere(look.eyes === 'sparkly' ? 0.065 : 0.055, ink, 0.37, 0.37, z * 1.05, 1));
    } else if (look.eyes === 'relaxed') head.add(box(0.03, 0.035, 0.12, ink, 0.32, 0.12, ez));
    else if (look.eyes === 'sleepy') {
      const e = box(0.03, 0.03, 0.13, ink, 0.32, 0.09, ez);
      e.rotation.x = z > 0 ? -0.25 : 0.25;
      head.add(e);
    } else {
      const big = look.eyes === 'sparkly' ? 0.075 : 0.06;
      head.add(sphere(big, ink, 0.32, 0.12, ez, 1));
      head.add(sphere(big * 0.38, mat('#ffffff'), 0.37, 0.15, ez + 0.02, 0));
      if (look.eyes === 'sparkly') head.add(sphere(big * 0.22, mat('#ffffff'), 0.37, 0.09, ez - 0.02, 0));
    }
    if (speciesEars(sp, head, z, furDark, furLight, fur)) continue;
    let ear: THREE.Mesh;
    if (look.ears === 'pointy') {
      ear = cyl(0, 0.1, 0.24, furDark, -0.14, 0.4, z * 1.05, 5);
    } else if (look.ears === 'floppy') {
      ear = sphere(0.14, furDark, -0.12, 0.26, z * 1.25, 0);
      ear.scale.set(0.7, 0.45, 1);
      ear.rotation.x = z > 0 ? 0.6 : -0.6;
    } else {
      const r = look.ears === 'tiny' ? 0.08 : 0.13;
      ear = sphere(r, furDark, -0.14, 0.34, z * 1.05, 0);
      ear.scale.set(0.7, 1, 0.75);
    }
    head.add(ear);
  }

  // Hats
  const hc = look.hatColor;
  switch (look.hat) {
    case 'cap': {
      const crown = sphere(0.36, mat(hc), 0.08, 0.27, 0, 1);
      crown.scale.set(1.05, 0.55, 1);
      head.add(crown, box(0.36, 0.05, 0.56, mat(hc), 0.42, 0.28, 0), sphere(0.1, mat('#ffffff'), 0.32, 0.4, 0, 0));
      break;
    }
    case 'helmet':
    case 'viking': {
      const shell = sphere(0.44, mat(look.hat === 'viking' ? '#9aa3ad' : hc, { roughness: 0.35 }), 0.06, 0.16, 0, 1);
      shell.scale.set(1, 0.8, 0.95);
      head.add(shell);
      if (look.hat === 'viking') {
        for (const z of [-1, 1]) {
          const horn = cyl(0, 0.09, 0.42, mat('#fff3d6'), 0, 0.42, z * 0.38, 6);
          horn.rotation.x = z * 0.7;
          head.add(horn);
        }
      } else head.add(box(0.06, 0.12, 0.6, mat('#ffffff'), 0.46, 0.22, 0));
      break;
    }
    case 'cowboy':
      head.add(cyl(0.55, 0.55, 0.04, mat(hc), 0.06, 0.3, 0, 14), cyl(0.24, 0.28, 0.3, mat(hc), 0.06, 0.46, 0, 10), cyl(0.285, 0.285, 0.07, mat('#2b2633'), 0.06, 0.36, 0, 10));
      break;
    case 'straw':
      head.add(cyl(0.6, 0.6, 0.03, mat('#e8cf7a'), 0.06, 0.3, 0, 14), cyl(0.26, 0.28, 0.18, mat('#e8cf7a'), 0.06, 0.4, 0, 10), cyl(0.285, 0.285, 0.06, mat('#e8473c'), 0.06, 0.34, 0, 10));
      break;
    case 'flowers': {
      const cols = ['#ff6fae', '#ffd23f', '#ffffff', '#ff9a2e'];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        head.add(sphere(0.09, mat(cols[i % 4]), 0.08 + Math.cos(a) * 0.3, 0.33, Math.sin(a) * 0.3, 0));
      }
      break;
    }
    case 'crown': {
      const gold = mat('#ffd23f', { roughness: 0.3, metalness: 0.4 });
      head.add(cyl(0.26, 0.26, 0.16, gold, 0.06, 0.38, 0, 8));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        head.add(cyl(0, 0.06, 0.14, gold, 0.06 + Math.cos(a) * 0.24, 0.52, Math.sin(a) * 0.24, 4));
      }
      head.add(sphere(0.05, mat('#ff4f6d'), 0.31, 0.38, 0, 0));
      break;
    }
    case 'tophat':
      head.add(cyl(0.22, 0.22, 0.44, mat(hc), 0.06, 0.52, 0), cyl(0.36, 0.36, 0.04, mat(hc), 0.06, 0.31, 0, 12), box(0.46, 0.08, 0.46, mat('#c0392b'), 0.06, 0.36, 0));
      break;
  }
  if (look.outfit === 'dino') {
    for (let i = 0; i < 4; i++) head.add(cyl(0, 0.08, 0.18, mat('#ff9a1f'), -0.05 - i * 0.12, 0.33 - i * 0.05, 0, 4));
    for (let i = 0; i < 3; i++) g.add(cyl(0, 0.09, 0.2, mat('#ff9a1f'), -0.42, y0 + 0.75 - i * 0.2, 0, 4));
  }
  if (look.outfit === 'pirate' && look.hat === 'none') head.add(box(0.5, 0.1, 0.68, mat('#c0392b'), 0.06, 0.28, 0));
  funHat(look, head, flappy);
  face(look, head);

  // Glasses
  if (look.glasses === 'shades') {
    for (const z of [-0.2, 0.2]) head.add(box(0.05, 0.13, 0.22, mat('#111111', { roughness: 0.2 }), 0.42, 0.12, z));
    head.add(box(0.05, 0.04, 0.6, mat('#111111'), 0.42, 0.16, 0));
  } else if (look.glasses === 'hearts') {
    for (const z of [-0.2, 0.2]) {
      const lens = box(0.05, 0.15, 0.17, mat('#ff4fa3', { roughness: 0.3 }), 0.42, 0.12, z);
      lens.rotation.x = Math.PI / 4;
      head.add(lens);
    }
  } else if (look.glasses !== 'none' && look.glasses !== 'goggles') {
    moreGlasses(look.glasses, head);
  } else if (look.glasses === 'goggles') {
    head.add(box(0.06, 0.06, 0.74, mat('#333333'), 0.3, 0.2, 0));
    for (const z of [-0.18, 0.18]) {
      const lens = cyl(0.11, 0.11, 0.08, mat('#8fe3ff', { roughness: 0.1 }), 0.42, 0.2, z);
      lens.rotation.z = Math.PI / 2;
      head.add(lens);
    }
  }

  // Headphones
  if (look.headphones) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 4, 14, Math.PI), mat('#2b2633'));
    band.position.set(0.0, look.hat === 'none' || look.hat === 'flowers' ? 0.08 : 0.2, 0);
    head.add(band);
    for (const z of [-0.4, 0.4]) {
      const cup = cyl(0.12, 0.12, 0.08, mat('#ff4f6d'), 0.0, 0.05, z);
      cup.rotation.x = Math.PI / 2;
      head.add(cup);
    }
  }

  // Neckwear
  const neckY = y0 + 0.82;
  if (look.neck === 'chain') {
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.36 * chubW, 0.035, 4, 16), mat('#ffd23f', { roughness: 0.3, metalness: 0.5 }));
    chain.rotation.set(Math.PI / 2, 0, 0.3);
    chain.position.set(0.05, neckY, 0);
    g.add(chain, sphere(0.09, mat('#ffd23f', { metalness: 0.5, roughness: 0.3 }), 0.37, neckY - 0.17, 0, 0));
  } else if (look.neck === 'bowtie') {
    for (const z of [-0.1, 0.1]) {
      const wing = cyl(0, 0.09, 0.16, mat('#e8473c'), 0.36, neckY, z, 4);
      wing.rotation.x = z > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(wing);
    }
    g.add(sphere(0.045, mat('#c0392b'), 0.37, neckY, 0, 0));
  } else if (look.neck === 'scarf') {
    const scarfC = look.outfitColor === '#ffd23f' ? '#2a8ff0' : '#ffd23f';
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34 * chubW, 0.08, 6, 14), mat(scarfC));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0.02, neckY, 0);
    // Two scarf ends: a long one that streams out behind and a short one.
    const tail = streamer(0.95, 0.16, 0.05, mat(scarfC), 7, -1.1);
    tail.position.set(-0.3, neckY - 0.02, 0.16);
    const tail2 = streamer(0.5, 0.14, 0.05, mat(scarfC), 4, -1.3);
    tail2.position.set(-0.3, neckY - 0.06, -0.12);
    g.add(ring, tail, tail2);
    flappy.push(tail2);
    flappy.push(tail);
  }

  moreNeck(look.neck, g, neckY, chubW, flappy);
  backItem(look.back, g, y0, chubW, flappy);

  head.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  g.add(head);
  g.scale.setScalar(look.size);
  return { group: g, head, torso, flappy };
}

// ---------------------------------------------------------------------------
// Shop extras: fun hats, face bits, more glasses and neckwear, back items.
// Head space: +x is forward (snout), +y up; the top of the head is at y≈0.3.
// ---------------------------------------------------------------------------

const C = (r: number, m: THREE.Material, x = 0, y = 0, z = 0, h = 0.1, seg = 10) => cyl(r, r, h, m, x, y, z, seg);

function funHat(look: CapyLook, head: THREE.Group, flappy: THREE.Object3D[]): void {
  const hc = look.hatColor;
  const top = 0.3;
  switch (look.hat) {
    case 'orange': {
      head.add(sphere(0.2, mat('#ff9a1f'), 0.06, top + 0.18, 0, 1));
      const leaf = sphere(0.07, mat('#4cbf4a'), 0.06, top + 0.38, 0.05, 0);
      leaf.scale.set(1, 0.35, 1.6);
      head.add(leaf, C(0.015, mat('#6b4424'), 0.06, top + 0.38, 0, 0.06, 4));
      break;
    }
    case 'duckling': {
      const d = new THREE.Group();
      d.add(sphere(0.15, mat('#ffd23f'), 0, 0.12, 0, 1), sphere(0.1, mat('#ffd23f'), 0.1, 0.28, 0, 1));
      const beak = cyl(0, 0.04, 0.1, mat('#ff9a1f'), 0.21, 0.27, 0, 6);
      beak.rotation.z = -Math.PI / 2;
      d.add(beak, sphere(0.018, mat('#2a1a12'), 0.16, 0.31, 0.05, 0), sphere(0.018, mat('#2a1a12'), 0.16, 0.31, -0.05, 0));
      d.position.set(0.02, top, 0);
      head.add(d);
      break;
    }
    case 'party': {
      head.add(cyl(0, 0.17, 0.42, mat(hc), 0.04, top + 0.22, 0, 12), sphere(0.06, mat('#ffffff'), 0.04, top + 0.45, 0, 0));
      break;
    }
    case 'propeller': {
      const cap = sphere(0.33, mat(hc), 0.06, top - 0.05, 0, 1);
      cap.scale.set(1, 0.5, 1);
      head.add(cap, C(0.02, mat('#2b2633'), 0.06, top + 0.18, 0, 0.12, 4));
      const prop = new THREE.Group();
      for (const [col, rot] of [['#e8473c', 0], ['#2a8ff0', Math.PI]] as const) {
        const blade = box(0.34, 0.02, 0.08, mat(col), 0.17, 0, 0);
        const piv = new THREE.Group();
        piv.rotation.y = rot;
        piv.add(blade);
        prop.add(piv);
      }
      prop.position.set(0.06, top + 0.25, 0);
      prop.userData.spin = true;
      head.add(prop);
      flappy.push(prop);
      break;
    }
    case 'chef': {
      head.add(C(0.24, mat('#ffffff'), 0.06, top + 0.08, 0, 0.2, 12));
      for (const [x, z] of [[0.06, 0], [0.18, 0.1], [-0.06, -0.1], [0.06, 0.15], [0.0, -0.15]]) head.add(sphere(0.16, mat('#ffffff'), x, top + 0.3, z, 1));
      break;
    }
    case 'wizard': {
      head.add(cyl(0.5, 0.5, 0.04, mat(hc), 0.06, top, 0, 14));
      const cone = cyl(0, 0.26, 0.7, mat(hc), 0.0, top + 0.35, 0, 12);
      cone.rotation.z = 0.25;
      head.add(cone);
      for (const [x, y, z] of [[0.15, top + 0.2, 0.18], [-0.05, top + 0.4, -0.12], [0.1, top + 0.1, -0.2]]) head.add(sphere(0.035, mat('#ffd23f'), x, y, z, 0));
      break;
    }
    case 'tricorn': {
      const t = cyl(0.42, 0.46, 0.18, mat('#2b2633'), 0.06, top + 0.07, 0, 3);
      t.rotation.y = Math.PI / 6;
      head.add(t, C(0.25, mat('#2b2633'), 0.06, top + 0.18, 0, 0.18, 10), sphere(0.06, mat('#ffffff'), 0.38, top + 0.12, 0, 0));
      break;
    }
    case 'bunny': {
      for (const z of [-0.12, 0.12]) {
        const ear = sphere(0.1, mat('#ffffff'), -0.02, top + 0.32, z, 1);
        ear.scale.set(0.6, 2.6, 0.9);
        ear.rotation.x = z * 1.4;
        const inner = sphere(0.05, mat('#ffb7d0'), 0.03, top + 0.32, z, 0);
        inner.scale.set(0.4, 3.6, 0.9);
        inner.rotation.x = z * 1.4;
        head.add(ear, inner);
      }
      break;
    }
    case 'frog': {
      const dome = sphere(0.38, mat('#5fb84a'), 0.06, top - 0.05, 0, 1);
      dome.scale.set(1, 0.6, 1);
      head.add(dome);
      for (const z of [-0.16, 0.16]) head.add(sphere(0.1, mat('#5fb84a'), 0.25, top + 0.15, z, 1), sphere(0.06, mat('#ffffff'), 0.32, top + 0.17, z, 0), sphere(0.03, mat('#2a1a12'), 0.37, top + 0.18, z, 0));
      break;
    }
    case 'cone': {
      head.add(cyl(0.06, 0.26, 0.6, mat('#ff6a2a'), 0.06, top + 0.3, 0, 12), cyl(0.15, 0.19, 0.1, mat('#ffffff'), 0.06, top + 0.32, 0, 12), box(0.6, 0.05, 0.6, mat('#ff6a2a'), 0.06, top, 0));
      break;
    }
    case 'beanie': {
      const b = sphere(0.36, mat(hc), 0.06, top - 0.04, 0, 1);
      b.scale.set(1, 0.7, 1);
      head.add(b, C(0.37, mat('#ffffff'), 0.06, top - 0.06, 0, 0.1, 12), sphere(0.1, mat('#ffffff'), 0.06, top + 0.24, 0, 1));
      break;
    }
    case 'halo': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 6, 20), mat('#ffe680', { emissive: '#ffd23f', emissiveIntensity: 0.8 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0.06, top + 0.3, 0);
      ring.userData.bob = true;
      head.add(ring);
      flappy.push(ring);
      break;
    }
    case 'unicorn': {
      const horn = cyl(0, 0.07, 0.42, mat('#fff0a0', { roughness: 0.3 }), 0.24, top + 0.18, 0, 8);
      horn.rotation.z = -0.35;
      head.add(horn);
      for (let i = 0; i < 3; i++) head.add(sphere(0.05, mat(['#ff9ad0', '#b98bff', '#59c8ff'][i]), -0.1 - i * 0.08, top + 0.05 - i * 0.05, 0, 0));
      break;
    }
    case 'antlers': {
      for (const z of [-1, 1]) {
        const main = cyl(0.025, 0.035, 0.38, mat('#8a5a32'), -0.02, top + 0.15, z * 0.2, 5);
        main.rotation.x = z * 0.5;
        const tine = cyl(0.02, 0.025, 0.2, mat('#8a5a32'), 0.06, top + 0.25, z * 0.27, 5);
        tine.rotation.set(z * 0.3, 0, -0.6);
        head.add(main, tine);
      }
      break;
    }
    case 'mushroom': {
      const capM = sphere(0.42, mat('#e8473c'), 0.06, top, 0, 1);
      capM.scale.set(1, 0.5, 1);
      head.add(capM);
      for (const [x, z] of [[0.2, 0.15], [-0.1, -0.2], [0.0, 0.25], [0.25, -0.15], [-0.15, 0.08]]) head.add(sphere(0.06, mat('#ffffff'), 0.06 + x, top + 0.14, z, 0));
      break;
    }
    case 'grad': {
      head.add(C(0.26, mat('#2b2633'), 0.06, top + 0.04, 0, 0.12, 10), box(0.62, 0.04, 0.62, mat('#2b2633'), 0.06, top + 0.12, 0));
      const tassel = box(0.02, 0.22, 0.02, mat('#ffd23f'), 0.3, top + 0.02, 0.25);
      head.add(tassel);
      break;
    }
    case 'santa': {
      head.add(C(0.33, mat('#ffffff'), 0.06, top - 0.02, 0, 0.1, 12));
      const c = cyl(0, 0.3, 0.5, mat('#e8473c'), -0.04, top + 0.22, 0, 12);
      c.rotation.z = 0.5;
      head.add(c, sphere(0.07, mat('#ffffff'), -0.2, top + 0.4, 0, 0));
      break;
    }
    case 'astronaut': {
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 12), new THREE.MeshStandardMaterial({ color: '#cfefff', transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.2, depthWrite: false }));
      glass.position.set(0.28, -0.02, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.06, 6, 20), mat('#e8e8f0', { metalness: 0.4, roughness: 0.3 }));
      ring.rotation.y = Math.PI / 2;
      ring.position.set(-0.05, -0.3, 0);
      head.add(glass, ring);
      break;
    }
    case 'bucket': {
      head.add(cyl(0.26, 0.38, 0.2, mat(hc), 0.06, top + 0.06, 0, 12), cyl(0.27, 0.26, 0.1, mat(hc), 0.06, top + 0.2, 0, 12));
      break;
    }
    case 'nest': {
      const nest = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.08, 6, 12), mat('#8a6a3e'));
      nest.rotation.x = Math.PI / 2;
      nest.position.set(0.06, top + 0.04, 0);
      head.add(nest, sphere(0.06, mat('#bfe4ff'), 0.06, top + 0.06, 0.05, 1), sphere(0.06, mat('#bfe4ff'), 0.1, top + 0.06, -0.05, 1));
      const bird = sphere(0.1, mat('#59c8ff'), -0.02, top + 0.16, 0, 1);
      head.add(bird, sphere(0.06, mat('#59c8ff'), 0.06, top + 0.25, 0, 1));
      break;
    }
    case 'banana': {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const peel = box(0.3, 0.04, 0.12, mat('#ffd23f'), 0.06 + Math.cos(a) * 0.15, top + 0.02, Math.sin(a) * 0.15);
        peel.rotation.y = -a;
        peel.rotation.z = -0.35;
        head.add(peel);
      }
      head.add(C(0.07, mat('#f4e8a0'), 0.06, top + 0.05, 0, 0.1, 8));
      break;
    }
    case 'toast': {
      head.add(box(0.48, 0.08, 0.52, mat('#d89a50'), 0.06, top + 0.04, 0), box(0.4, 0.085, 0.44, mat('#f4d898'), 0.06, top + 0.045, 0), box(0.12, 0.09, 0.14, mat('#ffe680'), 0.1, top + 0.05, 0.05));
      break;
    }
    case 'fish': {
      const body = sphere(0.18, mat('#ff9a1f'), 0.06, top + 0.08, 0, 1);
      body.scale.set(1.8, 0.7, 0.6);
      const tail = cyl(0, 0.14, 0.18, mat('#ff9a1f'), -0.32, top + 0.08, 0, 3);
      tail.rotation.z = Math.PI / 2;
      head.add(body, tail, sphere(0.03, mat('#2a1a12'), 0.3, top + 0.12, 0.08, 0));
      break;
    }
  }
}

function face(look: CapyLook, head: THREE.Group): void {
  const ink = mat('#2a1a12');
  switch (look.face) {
    case 'mustache':
      for (const z of [-1, 1]) {
        const m = sphere(0.07, ink, 0.87, -0.08, z * 0.1, 1);
        m.scale.set(0.5, 0.55, 1.7);
        m.rotation.x = z * 0.3;
        head.add(m);
      }
      break;
    case 'curly':
      for (const z of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 5, 10, Math.PI * 1.5), ink);
        c.position.set(0.88, -0.08, z * 0.12);
        c.rotation.set(0, Math.PI / 2, z > 0 ? 0 : Math.PI);
        head.add(c);
      }
      break;
    case 'beard': {
      const b = cyl(0.02, 0.22, 0.5, mat('#f4f4f8'), 0.75, -0.42, 0, 8);
      b.rotation.z = Math.PI;
      head.add(b);
      break;
    }
    case 'clown':
      head.add(sphere(0.1, mat('#ff2a2a', { roughness: 0.2 }), 0.9, 0.0, 0, 1));
      break;
    case 'blush':
      for (const z of [-0.33, 0.33]) {
        const b = sphere(0.07, mat('#ff8fb0'), 0.45, -0.04, z, 1);
        b.scale.set(0.5, 0.6, 0.4);
        head.add(b);
      }
      break;
    case 'bubble':
      head.add(sphere(0.16, mat('#ff9ad0', { roughness: 0.2 }), 1.02, -0.17, 0, 1));
      break;
    case 'tongue': {
      const t = box(0.12, 0.03, 0.1, mat('#ff6f8a'), 0.9, -0.22, 0.04);
      t.rotation.z = -0.5;
      head.add(t);
      break;
    }
    case 'whiskers':
      for (const z of [-1, 1])
        for (const a of [-0.15, 0, 0.15]) {
          const w = box(0.02, 0.012, 0.3, mat('#2a1a12'), 0.8, -0.04 + a * 0.3, z * 0.36);
          w.rotation.x = a * z;
          head.add(w);
        }
      break;
  }
}

function moreGlasses(kind: CapyLook['glasses'], head: THREE.Group): void {
  const frame = mat('#2b2633');
  const lensAt = (r: number, m: THREE.Material, z: number) => {
    const l = cyl(r, r, 0.04, m, 0.42, 0.12, z, 14);
    l.rotation.z = Math.PI / 2;
    return l;
  };
  switch (kind) {
    case 'monocle': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 5, 16), mat('#ffd23f', { metalness: 0.5, roughness: 0.3 }));
      ring.rotation.y = Math.PI / 2;
      ring.position.set(0.42, 0.12, 0.22);
      head.add(ring, lensAt(0.09, mat('#cfefff', { roughness: 0.05 }), 0.22), box(0.01, 0.3, 0.01, mat('#ffd23f'), 0.42, -0.06, 0.3));
      break;
    }
    case 'nerd':
      for (const z of [-0.2, 0.2]) {
        const r = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.022, 5, 16), frame);
        r.rotation.y = Math.PI / 2;
        r.position.set(0.42, 0.12, z);
        head.add(r);
      }
      head.add(box(0.02, 0.02, 0.16, frame, 0.42, 0.14, 0));
      break;
    case 'star':
      for (const z of [-0.2, 0.2]) {
        const s = cyl(0.14, 0.14, 0.04, mat('#ffd23f', { roughness: 0.3 }), 0.42, 0.12, z, 5);
        s.rotation.z = Math.PI / 2;
        head.add(s);
      }
      break;
    case 'threed':
      head.add(box(0.04, 0.16, 0.62, mat('#ffffff'), 0.41, 0.12, 0), box(0.045, 0.11, 0.2, mat('#e8473c', { roughness: 0.2 }), 0.42, 0.12, -0.18), box(0.045, 0.11, 0.2, mat('#2a8ff0', { roughness: 0.2 }), 0.42, 0.12, 0.18));
      break;
    case 'pixel':
      for (let i = 0; i < 4; i++) head.add(box(0.05, 0.06, 0.14, mat('#111111'), 0.43, 0.15 - (i % 2) * 0.06, -0.24 + i * 0.16));
      head.add(box(0.05, 0.05, 0.66, mat('#111111'), 0.43, 0.18, 0));
      break;
    case 'eyepatch':
      head.add(box(0.04, 0.14, 0.14, mat('#111111'), 0.42, 0.12, 0.22), box(0.02, 0.025, 0.7, mat('#111111'), 0.2, 0.2, 0));
      break;
    case 'visor':
      head.add(box(0.06, 0.12, 0.72, mat('#59c8ff', { emissive: '#59c8ff', emissiveIntensity: 0.6, roughness: 0.1 }), 0.42, 0.12, 0));
      break;
  }
}

function moreNeck(kind: CapyLook['neck'], g: THREE.Group, neckY: number, chubW: number, flappy: THREE.Object3D[]): void {
  switch (kind) {
    case 'lei': {
      const cols = ['#ff6fae', '#ffd23f', '#ffffff', '#ff9a2e', '#b98bff'];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        g.add(sphere(0.08, mat(cols[i % 5]), 0.05 + Math.cos(a) * 0.36 * chubW, neckY - 0.04 - Math.max(0, Math.cos(a)) * 0.08, Math.sin(a) * 0.36 * chubW, 0));
      }
      break;
    }
    case 'medal': {
      const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.36 * chubW, 0.03, 4, 16), mat('#2a8ff0'));
      ribbon.rotation.set(Math.PI / 2, 0, 0.3);
      ribbon.position.set(0.05, neckY, 0);
      const disc = cyl(0.11, 0.11, 0.03, mat('#ffd23f', { metalness: 0.6, roughness: 0.25 }), 0.4, neckY - 0.22, 0, 14);
      disc.rotation.z = Math.PI / 2;
      g.add(ribbon, disc);
      break;
    }
    case 'bandana': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34 * chubW, 0.06, 5, 14), mat('#e8473c'));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0.02, neckY, 0);
      const tri = cyl(0, 0.2, 0.05, mat('#e8473c'), 0.38, neckY - 0.12, 0, 3);
      tri.rotation.set(0, 0, Math.PI / 2);
      g.add(ring, tri);
      break;
    }
    case 'pearls':
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        g.add(sphere(0.045, mat('#fff8f0', { roughness: 0.15, metalness: 0.2 }), 0.05 + Math.cos(a) * 0.36 * chubW, neckY - Math.max(0, Math.cos(a)) * 0.06, Math.sin(a) * 0.36 * chubW, 1));
      }
      break;
    case 'bell': {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.35 * chubW, 0.04, 4, 16), mat('#e8473c'));
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0.03, neckY, 0);
      const bell = sphere(0.08, mat('#ffd23f', { metalness: 0.6, roughness: 0.3 }), 0.38, neckY - 0.12, 0, 1);
      bell.userData.bob = true;
      g.add(collar, bell);
      flappy.push(bell);
      break;
    }
  }
}

function backItem(kind: CapyLook['back'], g: THREE.Group, y0: number, chubW: number, flappy: THREE.Object3D[]): void {
  const bx = -0.5;
  const by = y0 + 0.55;
  switch (kind) {
    case 'backpack':
      g.add(box(0.22, 0.5, 0.56, mat('#e8473c'), bx, by, 0), box(0.06, 0.2, 0.4, mat('#c0392b'), bx - 0.13, by - 0.08, 0));
      break;
    case 'wings':
    case 'batwings':
    case 'butterfly': {
      const col = kind === 'wings' ? '#ffffff' : kind === 'batwings' ? '#2b2633' : '#ff9ad0';
      for (const z of [-1, 1]) {
        const w = new THREE.Group();
        if (kind === 'butterfly') {
          const up = sphere(0.3, mat(col), 0, 0.15, 0.25, 1);
          up.scale.set(0.2, 1, 1);
          const low = sphere(0.2, mat('#b98bff'), 0, -0.15, 0.18, 1);
          low.scale.set(0.2, 1, 1);
          w.add(up, low);
        } else {
          for (let i = 0; i < 3; i++) {
            const f = sphere(0.16 - i * 0.03, mat(col), 0, 0.12 - i * 0.12, 0.2 + i * 0.14, kind === 'batwings' ? 0 : 1);
            f.scale.set(0.25, 1, 1.6);
            w.add(f);
          }
        }
        w.position.set(bx, by + 0.1, z * 0.15 * chubW);
        w.scale.z = z;
        w.userData.wing = z;
        g.add(w);
        flappy.push(w);
      }
      break;
    }
    case 'jetpack': {
      for (const z of [-0.15, 0.15]) {
        g.add(cyl(0.12, 0.12, 0.5, mat('#c0c6cf', { metalness: 0.5, roughness: 0.3 }), bx, by, z, 10), cyl(0, 0.12, 0.14, mat('#e8473c'), bx, by + 0.32, z, 10));
        const flame = cyl(0.09, 0, 0.3, mat('#ffb347', { emissive: '#ff6a2a', emissiveIntensity: 1 }), bx, by - 0.4, z, 8);
        flame.userData.flicker = true;
        g.add(flame);
        flappy.push(flame);
      }
      break;
    }
    case 'shell': {
      const s = sphere(0.42, mat('#4f9a4a'), bx + 0.05, by, 0, 1);
      s.scale.set(0.55, 1, 1.1 * chubW);
      g.add(s);
      for (const [y, z] of [[0, 0], [0.2, 0.2], [0.2, -0.2], [-0.2, 0.2], [-0.2, -0.2]]) {
        const p = cyl(0.1, 0.1, 0.04, mat('#7cc45a'), bx - 0.17, by + y, z * chubW, 6);
        p.rotation.z = Math.PI / 2;
        g.add(p);
      }
      break;
    }
    case 'guitar': {
      const gt = new THREE.Group();
      const b1 = sphere(0.22, mat('#c98f55'), 0, -0.1, 0, 1);
      b1.scale.set(0.35, 1, 1);
      const b2 = sphere(0.16, mat('#c98f55'), 0, 0.15, 0, 1);
      b2.scale.set(0.35, 1, 1);
      gt.add(b1, b2, box(0.05, 0.6, 0.07, mat('#6b4424'), 0, 0.5, 0), sphere(0.06, mat('#2b2633'), 0.07, -0.02, 0, 0));
      gt.position.set(bx - 0.02, by, 0);
      gt.rotation.x = 0.7;
      g.add(gt);
      break;
    }
    case 'balloon': {
      const bl = new THREE.Group();
      bl.add(box(0.01, 1.0, 0.01, mat('#ffffff'), 0, 0.5, 0));
      const ball = sphere(0.24, mat('#ff4f6d', { roughness: 0.25 }), 0, 1.15, 0, 1);
      ball.scale.set(1, 1.2, 1);
      bl.add(ball);
      bl.position.set(bx, by, 0.2);
      bl.userData.balloon = true;
      g.add(bl);
      flappy.push(bl);
      break;
    }
    case 'surf': {
      const board = sphere(0.5, mat('#59c8ff'), bx, by + 0.1, 0, 1);
      board.scale.set(0.12, 1.4, 0.45);
      g.add(board, box(0.02, 1.2, 0.06, mat('#ffffff'), bx - 0.06, by + 0.1, 0));
      break;
    }
    case 'teddy': {
      const t = new THREE.Group();
      t.add(sphere(0.18, mat('#c98f55'), 0, 0, 0, 1), sphere(0.13, mat('#c98f55'), 0, 0.26, 0, 1));
      for (const z of [-0.09, 0.09]) t.add(sphere(0.05, mat('#c98f55'), 0, 0.37, z, 0));
      t.add(sphere(0.05, mat('#e8cfa0'), -0.11, 0.24, 0, 0));
      t.position.set(bx - 0.08, by - 0.05, 0);
      t.rotation.y = Math.PI;
      g.add(t);
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Characters: the capybara's friends share its body and accessories; only the
// face, ears, belly and tail change.
// ---------------------------------------------------------------------------

/** Build the snout; returns the x of the mouth line. */
function speciesSnout(sp: string, look: CapyLook, head: THREE.Group, fur: THREE.Material, furLight: THREE.Material, ink: THREE.Material): number {
  const nose = mat(look.nose);
  switch (sp) {
    case 'otter':
      head.add(box(0.3, 0.32, 0.54, furLight, 0.48, -0.06, 0));
      head.add(box(0.1, 0.1, 0.2, ink, 0.64, 0.04, 0));
      for (const z of [-1, 1]) for (const dy of [-0.02, -0.08]) head.add(box(0.02, 0.015, 0.34, mat('#f6f0e4'), 0.6, dy, z * 0.3));
      return 0.64;
    case 'redpanda':
      head.add(box(0.28, 0.3, 0.46, mat('#f6f0e4'), 0.47, -0.08, 0));
      head.add(box(0.1, 0.09, 0.16, ink, 0.62, 0.02, 0));
      // White cheek and eyebrow patches.
      for (const z of [-1, 1]) {
        head.add(box(0.08, 0.16, 0.2, mat('#f6f0e4'), 0.42, -0.06, z * 0.3));
        head.add(box(0.06, 0.06, 0.12, mat('#f6f0e4'), 0.42, 0.24, z * 0.24));
      }
      return 0.62;
    case 'axolotl':
      head.add(box(0.26, 0.44, 0.7, fur, 0.48, -0.06, 0));
      head.add(box(0.03, 0.04, 0.06, ink, 0.62, 0.06, -0.12), box(0.03, 0.04, 0.06, ink, 0.62, 0.06, 0.12));
      return 0.62;
    case 'koala': {
      // A big dark oval nose is the whole face.
      const n = sphere(0.17, mat('#2b2633', { roughness: 0.35 }), 0.5, -0.04, 0, 1);
      n.scale.set(0.8, 1.25, 0.85);
      head.add(n, box(0.12, 0.12, 0.34, furLight, 0.44, -0.2, 0));
      return 0.56;
    }
    case 'frog':
      head.add(box(0.3, 0.36, 0.72, fur, 0.46, -0.08, 0));
      head.add(box(0.03, 0.03, 0.05, ink, 0.62, 0.04, -0.1), box(0.03, 0.03, 0.05, ink, 0.62, 0.04, 0.1));
      return 0.62;
    case 'penguin': {
      // White face patch and an orange beak.
      head.add(box(0.08, 0.4, 0.5, mat('#f6f0e4'), 0.43, -0.04, 0));
      const beak = cyl(0, 0.12, 0.32, mat('#ff9a1f'), 0.6, -0.06, 0, 6);
      beak.rotation.z = -Math.PI / 2;
      head.add(beak);
      return 0.7;
    }
    case 'duck': {
      head.add(box(0.36, 0.08, 0.42, mat('#ff9a1f'), 0.6, -0.1, 0));
      head.add(box(0.34, 0.07, 0.4, mat('#ff8a10'), 0.6, -0.17, 0));
      head.add(box(0.03, 0.03, 0.05, ink, 0.74, -0.06, -0.09), box(0.03, 0.03, 0.05, ink, 0.74, -0.06, 0.09));
      return 0.78;
    }
    default:
      head.add(box(0.42, 0.46, 0.58, fur, 0.52, -0.05, 0)); // long muzzle
      head.add(box(0.2, 0.36, 0.5, nose, 0.76, -0.07, 0)); // blunt nose
      head.add(box(0.04, 0.05, 0.08, ink, 0.87, 0.04, -0.12)); // nostrils
      head.add(box(0.04, 0.05, 0.08, ink, 0.87, 0.04, 0.12));
      return 0.86;
  }
}

/** Species ears (or gills, or nothing). Returns true if the species replaced the ear. */
function speciesEars(sp: string, head: THREE.Group, z: number, furDark: THREE.Material, furLight: THREE.Material, fur: THREE.Material): boolean {
  switch (sp) {
    case 'otter': {
      const e = sphere(0.07, furDark, -0.12, 0.26, z * 1.08, 0);
      e.scale.set(0.7, 1, 0.7);
      head.add(e);
      return true;
    }
    case 'redpanda': {
      const e = cyl(0, 0.16, 0.26, mat('#f6f0e4'), -0.12, 0.42, z * 1.0, 5);
      e.rotation.x = z * 0.35;
      const inner = cyl(0, 0.1, 0.18, mat('#3a2018'), -0.1, 0.4, z * 0.98, 5);
      inner.rotation.x = z * 0.35;
      head.add(e, inner);
      return true;
    }
    case 'koala': {
      // Big fluffy ears sticking out sideways.
      const e = sphere(0.22, fur, -0.06, 0.28, z * 1.22, 1);
      e.scale.set(0.55, 1, 1);
      const inner = sphere(0.14, mat('#f6f0e4'), 0.02, 0.27, z * 1.22, 1);
      inner.scale.set(0.4, 1, 1);
      head.add(e, inner);
      return true;
    }
    case 'axolotl': {
      // Three frilly gill stalks on each side.
      for (let i = 0; i < 3; i++) {
        const stalk = cyl(0.035, 0.05, 0.34, mat('#ff5f9e'), -0.18, 0.12 + i * 0.12, z * 1.2, 5);
        stalk.rotation.x = z * (0.9 - i * 0.35);
        stalk.rotation.z = 0.5;
        head.add(stalk);
        head.add(sphere(0.05, mat('#ff8fc0'), -0.26, 0.22 + i * 0.14, z * (1.32 + (1 - i) * 0.05), 0));
      }
      return true;
    }
    case 'frog':
    case 'penguin':
    case 'duck':
      return true;
    default:
      void furLight;
      return false;
  }
}

/** Tails and body bits (a capybara has neither). */
function speciesBody(sp: string, g: THREE.Group, y0: number, chubW: number, fur: THREE.Material, furDark: THREE.Material, furLight: THREE.Material): void {
  const tail = (len: number, r0: number, r1: number, m: THREE.Material, tilt = 0.5) => {
    const t = cyl(r1, r0, len, m, -0.45 - Math.sin(tilt) * len * 0.5, y0 + 0.18 + Math.cos(tilt) * len * 0.1, 0, 7);
    t.rotation.z = Math.PI / 2 + tilt;
    g.add(t);
    return t;
  };
  switch (sp) {
    case 'otter':
      tail(0.7, 0.13, 0.04, fur, 1.25);
      break;
    case 'redpanda':
      // A big ringed tail curling up behind the seat.
      for (let i = 0; i < 5; i++) g.add(sphere(0.17 - i * 0.015, i % 2 ? mat('#3a2018') : furDark, -0.5 - i * 0.12, y0 + 0.25 + i * 0.1, 0, 1));
      break;
    case 'axolotl': {
      const fin = box(0.6, 0.32, 0.06, furLight, -0.62, y0 + 0.3, 0);
      fin.rotation.z = -0.35;
      g.add(fin);
      break;
    }
    case 'penguin':
      for (const z of [-1, 1]) {
        const flipper = box(0.36, 0.08, 0.16, fur, -0.05, y0 + 0.55, z * 0.47 * chubW);
        flipper.rotation.set(z * 0.5, 0, -0.9);
        g.add(flipper);
      }
      break;
    case 'duck':
      g.add(cyl(0, 0.12, 0.22, furLight, -0.5, y0 + 0.45, 0, 5));
      break;
  }
}
