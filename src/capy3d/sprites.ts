// Renders the CAPY KART 3D capybara (and friends) sitting in a Capy Fish inner tube, off screen, into
// small transparent pictures the 2D pond draws. Each look/pose is rendered once and cached.
import * as THREE from 'three';
import { buildCapybara } from './capy';
import { DEFAULT_CAPY, type CapyLook } from './look';
import { mat } from './materials';
import { buildFish } from './fish3d';
import type { SpeciesId } from '../game/balance';

export type Pose = 'idle' | 'puff' | 'happy';

export interface Sprite {
  canvas: HTMLCanvasElement;
  /** Pixel where the tube's centre sits on the water. */
  anchor: [number, number];
  /** Pixel of the front paw (where the rod is held), facing right. */
  paw: [number, number];
  /** Pixel of the top of the head. */
  top: [number, number];
  /** Pixels per model unit. */
  ppu: number;
}

export interface TubeStyle { colors: [string, string, string]; pattern?: string }

const SIZE = 256;
const VIEW = 2.7; // model units across the picture

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.OrthographicCamera;
const cache = new Map<string, Sprite>();

function setup(): boolean {
  if (renderer) return true;
  try {
    const canvas = document.createElement('canvas');
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.setClearColor(0x000000, 0);
  } catch {
    renderer = null;
    return false;
  }
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#3aa7c9', 1.5));
  const key = new THREE.DirectionalLight('#fff1d6', 2.3);
  key.position.set(4, 7, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#9fe8ff', 1.1);
  rim.position.set(-5, 3, -4);
  scene.add(rim);
  const h = VIEW / 2;
  camera = new THREE.OrthographicCamera(-h, h, h + 0.55, -h + 0.55, 0.1, 50);
  camera.position.set(0, 2.6, 7);
  camera.lookAt(0, 0.55, 0);
  return true;
}

const texCache = new Map<string, THREE.Texture>();
function tubeTexture(t: TubeStyle): THREE.Texture {
  const key = t.colors.join() + t.pattern;
  let tex = texCache.get(key);
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d')!;
  const [main, accent, pat] = t.colors;
  if (t.pattern === 'gold') {
    const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, accent); gr.addColorStop(0.5, main); gr.addColorStop(1, pat);
    g.fillStyle = gr;
  } else g.fillStyle = main;
  g.fillRect(0, 0, 512, 64);
  if (t.pattern === 'stripes') { g.fillStyle = accent; for (let x = 0; x < 512; x += 64) g.fillRect(x, 0, 32, 64); }
  if (t.pattern === 'dots') { g.fillStyle = pat; for (let x = 16; x < 512; x += 42) for (const y of [16, 48]) { g.beginPath(); g.arc(x + (y === 48 ? 21 : 0), y, 7, 0, 7); g.fill(); } }
  if (t.pattern === 'hibiscus') {
    for (let x = 30; x < 512; x += 85) {
      const y = 32;
      g.fillStyle = pat;
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 9, 6, a, 0, 7); g.fill(); }
      g.fillStyle = accent; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill();
    }
  }
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  texCache.set(key, tex);
  return tex;
}

/** The capy (or friend) in a tube, picture cached by look + pose. Null if WebGL isn't available. */
export function capySprite(look: Partial<CapyLook>, tube: TubeStyle, pose: Pose): Sprite | null {
  const full: CapyLook = { ...DEFAULT_CAPY, ...look, ...(pose === 'happy' ? { mouth: 'grin' as const } : {}) };
  const key = JSON.stringify([full, tube, pose]);
  const hit = cache.get(key);
  if (hit) return hit;
  if (!setup() || !renderer) return null;

  const root = new THREE.Group();
  const parts = buildCapybara(full, true);
  // Turn the snout a little toward the camera so the face shows.
  parts.group.rotation.y = -0.85;
  parts.group.position.y = 0.05;
  if (pose === 'happy') parts.head.rotation.z = 0.18;
  if (pose === 'puff') {
    const cheek = mat(new THREE.Color(full.fur).lerp(new THREE.Color('#f3dcc0'), 0.35).getStyle());
    const blush = mat('#ff8c8c');
    for (const z of [-0.3, 0.3]) {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), cheek);
      c.position.set(0.38, -0.1, z);
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), blush);
      b.position.set(0.5, -0.08, z * 1.25);
      parts.head.add(c, b);
    }
  }
  root.add(parts.group);
  // The inner tube around the waist, with handles.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.24, 10, 28), new THREE.MeshStandardMaterial({ map: tubeTexture(tube), flatShading: true, roughness: 0.45 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.2;
  root.add(ring);
  const handle = mat('#ffc21a', { roughness: 0.4 });
  for (const a of [Math.PI * 0.75, Math.PI * 1.75]) {
    const hnd = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 6, 10, Math.PI), handle);
    hnd.position.set(Math.cos(a) * 0.66, 0.42, Math.sin(a) * 0.66);
    hnd.rotation.y = -a + Math.PI / 2;
    root.add(hnd);
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  renderer.render(scene, camera);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);

  const toPx = (v: THREE.Vector3): [number, number] => {
    const p = v.clone().project(camera);
    return [(p.x + 1) / 2 * SIZE, (1 - p.y) / 2 * SIZE];
  };
  const paw = toPx(new THREE.Vector3(0.58, 0.5, 0.29).applyMatrix4(parts.group.matrixWorld));
  const top = toPx(new THREE.Vector3(0.1, 0.42, 0).applyMatrix4(parts.head.matrixWorld));
  const sprite: Sprite = { canvas, anchor: toPx(new THREE.Vector3(0, 0.2, 0)), paw, top, ppu: SIZE / VIEW };

  scene.remove(root);
  root.traverse((o) => { if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose(); });
  cache.set(key, sprite);
  return sprite;
}

// ---------------------------------------------------------------- fish pictures


let fishCam: THREE.OrthographicCamera | null = null;

/** A side-on picture of a fish, nose to the right, transparent background. */
export function fishSprite(species: SpeciesId, silhouette = false): HTMLCanvasElement | null {
  const key = `fish:${species}:${silhouette}`;
  const hit = cache.get(key);
  if (hit) return hit.canvas;
  if (!setup() || !renderer) return null;
  if (!fishCam) {
    fishCam = new THREE.OrthographicCamera(-0.62, 0.62, 0.62, -0.62, 0.1, 20);
    fishCam.position.set(0.15, 0.6, 4);
    fishCam.lookAt(0, 0, 0);
  }
  const { group } = buildFish(species);
  group.rotation.y = -0.25;
  if (silhouette) group.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) mesh.material = mat('#1d3b4a'); });
  scene.add(group);
  renderer.render(scene, fishCam);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
  scene.remove(group);
  group.traverse((o) => { if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose(); });
  cache.set(key, { canvas, anchor: [SIZE / 2, SIZE / 2], paw: [0, 0], top: [0, 0], ppu: SIZE / 1.24 });
  return canvas;
}
