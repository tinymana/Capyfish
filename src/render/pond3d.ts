// The pond in 3D, in the CAPY KART low-poly style: flat-shaded water, palms, cliffs, waterfall and
// volcano, with the CAPY KART capybara (and friends) in inner tubes. Game logic works in "layout"
// units (see makeLayout); this maps them onto the water plane and back (for taps).
import * as THREE from 'three';
import { PONDS, type PondId, type SpeciesId } from '../game/balance';
import { buildCapybara, type CapyParts } from '../capy3d/capy';
import { buildFish, type FishModel } from '../capy3d/fish3d';
import { mat } from '../capy3d/materials';
import { palmGeometry } from '../capy3d/trees';
import { DEFAULT_CAPY } from '../capy3d/look';
import { capyLookOf, tubeStyleOf } from './looks';
import { makeLayout, type Layout, type Scene, type SceneCapy } from './pond';
import type { Look } from './art';

const U = 60; // layout units per world unit
const CAPY_SCALE = 1.55;

interface CapyInst {
  key: string;
  root: THREE.Group;
  parts: CapyParts;
  rod: THREE.Mesh;
  rodBend: number;
  rodColor: string;
  net: THREE.Group;
  cheeks: THREE.Mesh[];
  line: THREE.Line;
  bobber: THREE.Group;
  shadow: THREE.Mesh;
  fish: { species: SpeciesId; model: FishModel } | null;
  yaw: number;
  seen: boolean;
}

export class Pond3D {
  layout!: Layout;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
  private overlay: HTMLCanvasElement;
  private octx: CanvasRenderingContext2D;
  private env = new THREE.Group();
  private water!: THREE.Mesh;
  private waterBase: Float32Array = new Float32Array(0);
  private fallTex: THREE.Texture | null = null;
  private capys = new Map<string, CapyInst>();
  private rippleGroup = new THREE.Group();
  private ripples: { rings: THREE.Mesh[]; marker: THREE.Group }[] = [];
  private splashMesh: THREE.InstancedMesh;
  private wake: THREE.Group;
  private w = 1; private h = 1; private dpr = 1;
  private envKey = '';
  private tmp = new THREE.Vector3();
  private night = false;
  private pond: PondId = 'tropical';
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private daySky!: THREE.Texture;
  private nightSky!: THREE.Texture;
  private glowBugs: THREE.InstancedMesh | null = null;
  private glowSeeds: number[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setClearColor('#8fd3ff');
    this.overlay = document.createElement('canvas');
    this.overlay.className = 'pond-overlay';
    Object.assign(this.overlay.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    canvas.parentElement!.appendChild(this.overlay);
    this.octx = this.overlay.getContext('2d')!;

    // Sky and light, from CAPY KART's Coconut Coast theme.
    this.daySky = skyTexture(['#3fa9f5', '#8fd3ff', '#e6f8ff']);
    this.nightSky = skyTexture(['#0f0b33', '#2b1d6b', '#5a3a96']);
    this.scene.background = this.daySky;
    this.scene.fog = new THREE.Fog('#d4f1ff', 60, 200);
    this.hemi = new THREE.HemisphereLight('#cdeeff', '#e8d3a0', 1.25);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff1d6', 2.4);
    this.sun.position.set(6, 14, 8);
    this.scene.add(this.sun);
    this.scene.add(this.env, this.rippleGroup);

    this.splashMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 0), mat('#eafcff', { roughness: 0.3 }), 300);
    this.splashMesh.frustumCulled = false;
    this.scene.add(this.splashMesh);

    this.wake = new THREE.Group();
    const foam = mat('#ffffff', { roughness: 0.4 });
    for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.18), foam);
      b.position.set(-0.6 - k * 0.7, 0.05, side * (0.35 + k * 0.45));
      b.rotation.y = side * 0.6;
      this.wake.add(b);
    }
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 4).scale(1.6, 1, 0.3), mat('#56701a'));
    fin.position.y = 0.3;
    const back = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1).scale(1.6, 0.3, 0.7), mat('#8fae2a'));
    this.wake.add(fin, back);
    this.wake.visible = false;
    this.scene.add(this.wake);
  }

  // ------------------------------------------------------------ layout and camera

  resize(w: number, h: number) {
    this.w = w; this.h = h;
    // Big screens at 2× are a lot of pixels for a phone or tablet GPU; 1.5× still looks crisp.
    this.dpr = Math.min(w * h > 500_000 ? 1.5 : 2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    this.overlay.width = Math.round(w * this.dpr); this.overlay.height = Math.round(h * this.dpr);
    this.overlay.style.width = `${w}px`; this.overlay.style.height = `${h}px`;
    const portrait = h > w * 1.05;
    this.layout = portrait ? makeLayout(640, 1000) : makeLayout(1000, 700);
    this.camera.aspect = w / h;
    this.fitCamera();
    const key = `${this.layout.w}x${this.layout.h}`;
    if (key !== this.envKey) { this.envKey = key; this.buildEnvironment(); this.buildRipples(); }
  }

  /** Day for the Tropical Pond, night for the Moonlight Lagoon. */
  setPond(id: PondId) {
    if (id === this.pond) return;
    this.pond = id;
    this.night = PONDS[id].night;
    this.scene.background = this.night ? this.nightSky : this.daySky;
    (this.scene.fog as THREE.Fog).color.set(this.night ? '#241a52' : '#d4f1ff');
    this.hemi.color.set(this.night ? '#7d72ff' : '#cdeeff');
    this.hemi.groundColor.set(this.night ? '#14304a' : '#e8d3a0');
    this.hemi.intensity = this.night ? 0.95 : 1.25;
    this.sun.color.set(this.night ? '#b8ccff' : '#fff1d6');
    this.sun.intensity = this.night ? 1.0 : 2.4;
    this.sun.position.set(this.night ? -8 : 6, 14, this.night ? 4 : 8);
    for (const id2 of [...this.capys.keys()]) this.disposeCapy(id2);
    this.buildEnvironment();
  }

  private toWorld(x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set((x - this.layout.w / 2) / U, 0, (y - this.layout.h / 2) / U);
  }

  /** Screen point (CSS px) → layout point on the water, for taps. */
  toLayout(sx: number, sy: number): [number, number] | null {
    const ndc = new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
    return [hit.x * U + this.layout.w / 2, hit.z * U + this.layout.h / 2];
  }

  private fitCamera() {
    const L = this.layout;
    const portrait = L.h > L.w;
    const target = this.toWorld(L.w / 2, (L.waterTop + L.h) / 2 + (portrait ? 10 : 0));
    const dir = new THREE.Vector3(0, portrait ? 0.95 : 0.62, 1).normalize();
    // Everything you can fish from or cast to must be on screen; the banks can run off the sides.
    const pts: THREE.Vector3[] = [];
    for (const sp of Object.values(L.spots)) {
      pts.push(this.toWorld(sp.park[0] - 70, sp.park[1] + 70), this.toWorld(sp.park[0] + 70, sp.park[1] + 70), this.toWorld(sp.park[0], sp.park[1] - 90));
      for (const [x, y] of sp.ripples) pts.push(this.toWorld(x - 50, y), this.toWorld(x + 50, y));
    }
    // keep the cliff tops and waterfall in view, with a little sky above
    pts.push(this.toWorld(L.w / 2, L.waterTop - 150).setY(4.6));
    let lo = 4, hi = 80;
    for (let i = 0; i < 24; i++) {
      const d = (lo + hi) / 2;
      this.camera.position.copy(target).addScaledVector(dir, d);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld();
      this.camera.updateProjectionMatrix();
      const fits = pts.every((p) => { const q = p.clone().project(this.camera); return Math.abs(q.x) <= 1.0 && q.y <= 0.78 && q.y >= -0.92; });
      if (fits) hi = d; else lo = d;
    }
    this.camera.position.copy(target).addScaledVector(dir, hi);
    this.camera.lookAt(target);
    this.camera.updateProjectionMatrix();
  }

  private project(v: THREE.Vector3): [number, number] {
    const q = v.clone().project(this.camera);
    return [(q.x + 1) / 2 * this.w, (1 - q.y) / 2 * this.h];
  }

  // ------------------------------------------------------------ environment

  private buildEnvironment() {
    this.env.clear();
    const L = this.layout;
    const top = (L.waterTop - L.h / 2) / U; // z of the far shore
    const halfW = L.w / 2 / U, halfH = L.h / 2 / U;
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const add = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; this.env.add(o); return o; };
    const M = (geo: THREE.BufferGeometry, material: THREE.Material) => new THREE.Mesh(geo, material);

    // Pond floor (gives the water its deep turquoise) and the low-poly water itself.
    const night = this.night;
    add(M(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), mat(night ? '#06243d' : '#0b86ad')), 0, -0.9, 0);
    const wg = new THREE.PlaneGeometry(70, 50, 70, 50).rotateX(-Math.PI / 2).toNonIndexed();
    const cols = new Float32Array(wg.attributes.position.count * 3);
    const c1 = new THREE.Color(night ? '#1f7fa0' : '#2fd0e4'), c2 = new THREE.Color(night ? '#0f4f78' : '#14b3d6');
    for (let i = 0; i < cols.length; i += 9) {
      const c = c1.clone().lerp(c2, rnd());
      for (let k = 0; k < 9; k += 3) cols.set([c.r, c.g, c.b], i + k);
    }
    wg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.water = M(wg, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.25, metalness: 0.05, transparent: true, opacity: night ? 0.8 : 0.86, emissive: night ? '#0b4a7a' : '#000000', emissiveIntensity: night ? 0.65 : 0 }));
    this.water.position.set(0, 0, top + 25 - 0.5);
    this.waterBase = Float32Array.from(wg.attributes.position.array as Float32Array);
    this.env.add(this.water);

    // Far shore: sand, then a wall of faceted cliffs with grassy tops, and the waterfall.
    add(M(new THREE.BoxGeometry(80, 0.3, 2.2), mat('#f2d89a')), 0, 0.05, top - 1.2);
    const rock = [mat('#9a8f86'), mat('#8d7fae'), mat('#a393c4')];
    const wfX = L.portrait ? halfW * 0.4 : (L.spots.waterfall.park[0] - L.w / 2) / U + 0.5;
    for (let x = -halfW - 14; x < halfW + 14; x += 2.2) {
      if (Math.abs(x - wfX) < 1.6) continue;
      const hgt = 2.4 + rnd() * 2.6;
      const r = M(new THREE.DodecahedronGeometry(1.6, 0).scale(1, hgt / 1.6 * 0.6, 0.8), rock[Math.floor(rnd() * 3)]);
      add(r, x, hgt * 0.45, top - 3 - rnd() * 1.2, rnd() * 3);
      add(M(new THREE.DodecahedronGeometry(1.2, 0).scale(1.2, 0.35, 0.8), mat(night ? (rnd() < 0.5 ? '#2f6b45' : '#285c3c') : (rnd() < 0.5 ? '#5fb84a' : '#4ca83f'))), x, hgt * 0.85 + 0.2, top - 3.2, rnd() * 3);
    }
    // waterfall between two tall rocks
    for (const s of [-1, 1]) add(M(new THREE.DodecahedronGeometry(1.4, 0).scale(0.9, 2.6, 0.8), rock[0]), wfX + s * 1.9, 2.6, top - 3.2, rnd());
    const fallTex = waterfallTexture(); fallTex.repeat.set(1, 2);
    this.fallTex = fallTex;
    const fall = M(new THREE.PlaneGeometry(2.6, 5.4), new THREE.MeshStandardMaterial({ map: fallTex, transparent: true, opacity: 0.95, roughness: 0.2, emissive: night ? '#3a9fff' : '#000000', emissiveIntensity: night ? 0.7 : 0 }));
    add(fall, wfX, 2.5, top - 2.3);
    add(M(new THREE.CylinderGeometry(1.8, 2.2, 0.15, 12), mat('#ffffff', { roughness: 0.5, transparent: true, opacity: 0.85 })), wfX, 0.05, top - 1.2);
    for (let i = 0; i < 6; i++) add(M(new THREE.IcosahedronGeometry(0.35 + rnd() * 0.25, 0), mat('#ffffff', { roughness: 0.6 })), wfX - 1.2 + i * 0.5, 0.2, top - 1.3 + rnd() * 0.6);

    this.glowBugs = null;
    if (night) this.buildNightSky(top, halfW, halfH, rnd);

    // Volcano far behind, from CAPY KART.
    const vx = L.portrait ? -halfW * 0.6 : halfW * 0.55;
    add(M(new THREE.ConeGeometry(16, 14, 9, 1, true), mat('#6b5a63')), vx, 5, top - 40);
    add(M(new THREE.CylinderGeometry(2.6, 3.8, 1.2, 9), mat('#ff6a2a', { emissive: '#ff4a00', emissiveIntensity: 0.9 })), vx, 11.8, top - 40);
    for (let i = 0; i < 5; i++) add(M(new THREE.IcosahedronGeometry(1.4 + i * 0.4, 0), mat('#e8e2dc', { transparent: true, opacity: 0.8 - i * 0.12 })), vx + i * 0.9, 13 + i * 1.6, top - 40 - i * 0.3);
    // distant jungle hills
    for (let i = 0; i < 9; i++) add(M(new THREE.IcosahedronGeometry(6 + rnd() * 4, 0).scale(1.4, 0.7, 1), mat(i % 2 ? '#4fae4a' : '#3f9a3a')), -40 + i * 10, 1, top - 16 - rnd() * 6);

    // Side banks with palms and hibiscus bushes.
    const sand = mat('#f2d89a'), grass = mat('#74c95a');
    for (const s of [-1, 1]) {
      add(M(new THREE.BoxGeometry(14, 0.4, 60), sand), s * (halfW + 7.6), 0.05, top + 20);
      add(M(new THREE.BoxGeometry(14, 0.6, 60), grass), s * (halfW + 10.5), 0.15, top + 20);
    }
    const palm = palmGeometry();
    const palmMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 });
    const palms: [number, number, number][] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) palms.push([s * (halfW + 1.4 + rnd() * 2.5), top - 0.4 + i * 2.6 + rnd(), s]);
    for (let i = 0; i < 6; i++) palms.push([-halfW + 2 + i * (2 * halfW - 4) / 5 + rnd(), top - 1.9, i % 2 ? 1 : -1]);
    for (const [x, z, s] of palms) {
      const p = M(palm, palmMat);
      p.scale.setScalar(0.38 + rnd() * 0.12);
      add(p, x, 0, z, s > 0 ? Math.PI : 0);
    }
    const leaf = mat(night ? '#2a6b46' : '#3fae4a');
    const pink = night ? mat('#7dfcff', { emissive: '#3ff2ff', emissiveIntensity: 1 }) : mat('#ff4f9a');
    const yellow = night ? mat('#fff6a8', { emissive: '#ffe45c', emissiveIntensity: 1 }) : mat('#ffd23f');
    for (let i = 0; i < 12; i++) {
      const s = i % 2 ? 1 : -1;
      const x = s * (halfW + 0.6 + rnd() * 1.4), z = top + rnd() * (halfH * 2 + 1);
      add(M(new THREE.IcosahedronGeometry(0.7, 0).scale(1, 0.7, 1), leaf), x, 0.4, z);
      for (let k = 0; k < 3; k++) { add(M(new THREE.IcosahedronGeometry(0.18, 0), pink), x + (rnd() - 0.5), 0.75 + rnd() * 0.2, z + (rnd() - 0.5)); }
      add(M(new THREE.IcosahedronGeometry(0.06, 0), yellow), x, 0.95, z);
    }

    // Dock: planks from the near-left corner out toward the Dock spot.
    const [dx, dy] = L.spots.dock.park;
    const start = this.toWorld(-40, L.h + 60), end = this.toWorld(dx - 60, dy - 10);
    const len = start.distanceTo(end);
    const dock = new THREE.Group();
    const plankA = mat('#b97a3f'), plankB = mat('#a86b34'), post = mat('#7a4a22'), rope = mat('#e8d3a2');
    for (let i = 0, d = 0; d < len; i++, d += 0.42) {
      const pl = M(new THREE.BoxGeometry(0.4, 0.12, 2.2), i % 2 ? plankA : plankB);
      pl.position.set(d, 0.35, 0); dock.add(pl);
    }
    for (let d = 0; d < len; d += 2) for (const z of [-1.15, 1.15]) {
      const pst = M(new THREE.CylinderGeometry(0.16, 0.18, 1.2, 7), post); pst.position.set(d, 0.2, z); dock.add(pst);
      const r = M(new THREE.TorusGeometry(0.18, 0.05, 4, 10), rope); r.rotation.x = Math.PI / 2; r.position.set(d, 0.55, z); dock.add(r);
    }
    dock.position.copy(start);
    dock.rotation.y = Math.atan2(-(end.z - start.z), end.x - start.x);
    this.env.add(dock);

    // Lily pads and lotus flowers around the Lily Pads spot, plus a few strays.
    const [lx, ly] = L.spots.lily.park;
    const padMat = mat(night ? '#2f8f5a' : '#5cc23f'), padDark = mat(night ? '#22704a' : '#3e8f2a');
    const lotusA = night ? mat('#ff7ae0', { emissive: '#ff4fd8', emissiveIntensity: 1.1 }) : mat('#ff5fa8');
    const lotusB = night ? mat('#b98bff', { emissive: '#9b6bff', emissiveIntensity: 1.1 }) : mat('#ff8fc8');
    const pads: [number, number, number][] = [];
    for (let i = 0; i < 11; i++) { const a = rnd() * Math.PI * 2, d = 70 + rnd() * 140; pads.push([lx + Math.cos(a) * d, ly + Math.sin(a) * d * 0.6, 0.35 + rnd() * 0.3]); }
    for (let i = 0; i < 6; i++) pads.push([60 + rnd() * (L.w - 120), L.waterTop + 60 + rnd() * (L.h - L.waterTop - 120), 0.3 + rnd() * 0.2]);
    for (const [x, y, r] of pads) {
      if (y < L.waterTop + 20 || x < 10 || x > L.w - 10) continue;
      const p = this.toWorld(x, y);
      const padMesh = M(new THREE.CylinderGeometry(r, r, 0.05, 12, 1, false, 0.4, Math.PI * 2 - 0.4), rnd() < 0.3 ? padDark : padMat);
      add(padMesh, p.x, 0.04, p.z, rnd() * 6);
      if (rnd() < 0.4) for (let k = 0; k < 6; k++) {
        const pet = M(new THREE.ConeGeometry(0.07, 0.22, 4), k % 2 ? lotusA : lotusB);
        pet.position.set(p.x + Math.cos(k) * 0.06, 0.15, p.z + Math.sin(k) * 0.06);
        pet.rotation.set(Math.sin(k) * 0.5, 0, Math.cos(k) * 0.5);
        this.env.add(pet);
      }
    }
  }

  /** Moon, stars and glowing bugs for the Moonlight Lagoon. */
  private buildNightSky(top: number, halfW: number, halfH: number, rnd: () => number) {
    const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(3.2, 2), new THREE.MeshBasicMaterial({ color: '#fff3c4', fog: false }));
    moon.position.set(-halfW * 1.6, 20, top - 70);
    const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(5.5, 2), new THREE.MeshBasicMaterial({ color: '#b9a8ff', transparent: true, opacity: 0.18, fog: false }));
    halo.position.copy(moon.position);
    this.env.add(moon, halo);
    const n = 260, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([(rnd() - 0.5) * 220, 8 + rnd() * 60, top - 60 - rnd() * 60], i * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.env.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.6, fog: false })));
    const bugs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: '#e8ff7a' }), 70);
    bugs.frustumCulled = false;
    this.glowSeeds = Array.from({ length: 70 * 4 }, () => rnd());
    this.glowBugs = bugs;
    this.env.add(bugs);
    void halfH;
  }

  private buildRipples() {
    this.rippleGroup.clear();
    this.ripples = [];
    const white = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const rings: THREE.Mesh[] = [];
      for (let k = 0; k < 3; k++) {
        const r = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2), white.clone());
        r.position.y = 0.06;
        rings.push(r);
        this.rippleGroup.add(r);
      }
      const marker = new THREE.Group();
      const gold = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.05, 4, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
      gold.position.y = 0.08;
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4).rotateX(Math.PI), mat('#ffd23f', { emissive: '#ffb000', emissiveIntensity: 0.4 }));
      arrow.position.y = 1.1;
      marker.add(gold, arrow);
      this.rippleGroup.add(marker);
      this.ripples.push({ rings, marker });
    }
  }

  // ------------------------------------------------------------ capybaras

  private capyFor(c: SceneCapy): CapyInst {
    const look = c.look as Look;
    const key = JSON.stringify([look.tube, look.shirt, look.hat, look.friend]);
    let inst = this.capys.get(c.id);
    if (inst && inst.key === key) return inst;
    if (inst) this.disposeCapy(c.id);
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const parts = buildCapybara({ ...DEFAULT_CAPY, ...capyLookOf(look) }, true);
    parts.group.position.y = 0.05;
    body.add(parts.group);
    const tube = tubeStyleOf(look.tube);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.24, 10, 28), new THREE.MeshStandardMaterial({ map: tubeTex(tube.colors, tube.pattern), flatShading: true, roughness: 0.45 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.2;
    body.add(ring);
    const handle = mat('#ffc21a', { roughness: 0.4 });
    for (const a of [Math.PI * 0.75, Math.PI * 1.75]) {
      const hnd = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 6, 10, Math.PI), handle);
      hnd.position.set(Math.cos(a) * 0.66, 0.42, Math.sin(a) * 0.66);
      hnd.rotation.y = -a + Math.PI / 2;
      body.add(hnd);
    }
    // puffed cheeks (scaled up under strain)
    const cheekMat = mat(new THREE.Color(capyLookOf(look).fur ?? DEFAULT_CAPY.fur).lerp(new THREE.Color('#f3dcc0'), 0.35).getStyle());
    const cheeks = [-0.3, 0.3].map((z) => {
      const ch = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), cheekMat);
      ch.position.set(0.38, -0.1, z);
      ch.scale.setScalar(0.01);
      parts.head.add(ch);
      return ch;
    });
    // rod (rebuilt as it bends) and landing net
    const rod = new THREE.Mesh(new THREE.BufferGeometry(), mat('#c98a4b'));
    parts.group.add(rod);
    const net = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 5), mat('#ffc21a'));
    pole.position.set(0.75, 0.95, 0.29); pole.rotation.z = -0.6;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 5, 16), mat('#8a3fd1'));
    hoop.position.set(1.25, 1.55, 0.29); hoop.rotation.y = Math.PI / 2;
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.4, 8, 1, true), new THREE.MeshStandardMaterial({ color: '#ffffff', wireframe: true }));
    mesh.position.set(1.25, 1.35, 0.29);
    net.add(pole, hoop, mesh);
    net.visible = false;
    parts.group.add(net);
    root.scale.setScalar(CAPY_SCALE);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.05, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#06506a', transparent: true, opacity: 0.3, depthWrite: false }));
    shadow.position.y = 0.03;
    this.scene.add(shadow);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 14 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: '#ffffff' }));
    line.frustumCulled = false;
    this.scene.add(line);
    const bobber = new THREE.Group();
    const topH = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#e8343f'));
    const botH = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#ffffff'));
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 4), mat('#2a1640'));
    stick.position.y = 0.24;
    bobber.add(topH, botH, stick);
    this.scene.add(bobber);
    this.scene.add(root);
    inst = { key, root, parts, rod, rodBend: -1, rodColor: '', net, cheeks, line, bobber, shadow, fish: null, yaw: 0, seen: true };
    this.capys.set(c.id, inst);
    return inst;
  }

  private disposeCapy(id: string) {
    const inst = this.capys.get(id);
    if (!inst) return;
    for (const o of [inst.root, inst.line, inst.bobber, inst.shadow, inst.fish?.model.group]) if (o) this.scene.remove(o);
    inst.root.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    this.capys.delete(id);
  }

  private updateRod(inst: CapyInst, color: string | null, bend: number) {
    inst.rod.visible = !!color;
    if (!color) return;
    if (color !== inst.rodColor) { inst.rod.material = mat(color, { roughness: 0.4 }); inst.rodColor = color; }
    if (Math.abs(bend - inst.rodBend) < 0.03) return;
    inst.rodBend = bend;
    const base = new THREE.Vector3(0.58, 0.5, 0.29);
    const tip = new THREE.Vector3(0.58 + 1.25 - bend * 0.35, 0.5 + 1.25 - bend * 0.7, 0.29);
    const ctrl = new THREE.Vector3(0.58 + 0.55, 0.5 + 1.2, 0.29);
    inst.rod.geometry.dispose();
    inst.rod.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(base, ctrl, tip), 8, 0.035, 5, false);
  }

  private rodTip(inst: CapyInst, out: THREE.Vector3): THREE.Vector3 {
    const b = Math.max(0, inst.rodBend);
    return out.set(0.58 + 1.25 - b * 0.35, 0.5 + 1.25 - b * 0.7, 0.29).applyMatrix4(inst.parts.group.matrixWorld);
  }

  // ------------------------------------------------------------ frame

  draw(scene: Scene) {
    const t = scene.t;
    const L = this.layout;
    // gentle low-poly swell
    const pos = this.water.geometry.attributes.position as THREE.BufferAttribute;
    const base = this.waterBase;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], z = base[i * 3 + 2];
      pos.setY(i, Math.sin(x * 0.9 + t * 1.3) * 0.05 + Math.cos(z * 1.1 + t * 1.1) * 0.05);
    }
    pos.needsUpdate = true;
    if (this.fallTex) this.fallTex.offset.y = (t * 1.4) % 1;
    if (this.glowBugs) {
      const m4 = new THREE.Matrix4(); const sd = this.glowSeeds;
      const halfW = L.w / 2 / U, top = (L.waterTop - L.h / 2) / U, depth = (L.h - L.waterTop) / U;
      for (let i = 0; i < 70; i++) {
        const a = sd[i * 4], b = sd[i * 4 + 1], c = sd[i * 4 + 2], d = sd[i * 4 + 3];
        const x = (a - 0.5) * 2.4 * halfW + Math.sin(t * (0.3 + c) + i) * 0.8;
        const z = top + b * depth + Math.cos(t * (0.25 + d) + i) * 0.6;
        const y = 0.4 + c * 2.2 + Math.sin(t * 1.3 + i * 2) * 0.25;
        const k = 0.6 + 0.6 * Math.max(0, Math.sin(t * (1.5 + d * 2) + i * 7));
        m4.makeScale(k, k, k).setPosition(x, y, z);
        this.glowBugs.setMatrixAt(i, m4);
      }
      this.glowBugs.instanceMatrix.needsUpdate = true;
    }

    // ripples to cast at
    this.ripples.forEach((r, i) => {
      const rp = scene.ripples[i];
      const vis = !!rp;
      r.rings.forEach((ring, k) => {
        ring.visible = vis;
        if (!rp) return;
        const p = ((t * 0.7 + k / 3) % 1);
        this.toWorld(rp.x, rp.y, ring.position).setY(0.08);
        ring.scale.setScalar(0.25 + p * 0.75);
        (ring.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.9;
      });
      r.marker.visible = vis && rp.selected;
      if (rp) { this.toWorld(rp.x, rp.y, r.marker.position); r.marker.children[1].position.y = 1.1 + Math.sin(t * 5) * 0.12; r.marker.rotation.y = t; }
    });

    for (const inst of this.capys.values()) inst.seen = false;
    for (const c of scene.capys) this.drawCapy(c, t);
    for (const [id, inst] of this.capys) if (!inst.seen) this.disposeCapy(id);

    // splashes: droplets thrown up and falling back
    const mtx = new THREE.Matrix4(); let n = 0;
    for (const sp of scene.splashes) {
      const p = this.toWorld(sp.x, sp.y);
      const count = sp.big ? 18 : 10;
      for (let i = 0; i < count && n < 300; i++) {
        const a = (i / count) * Math.PI * 2;
        const v = (sp.big ? 3 : 2) * (0.6 + ((i * 37) % 10) / 20);
        const y = v * 1.3 * sp.age - 4.9 * sp.age * sp.age;
        if (y < -0.1) continue;
        const sc = Math.max(0.2, 1 - sp.age);
        mtx.makeScale(sc, sc, sc).setPosition(p.x + Math.cos(a) * v * sp.age * 0.6, y + 0.1, p.z + Math.sin(a) * v * sp.age * 0.6);
        this.splashMesh.setMatrixAt(n++, mtx);
      }
    }
    this.splashMesh.count = n;
    this.splashMesh.instanceMatrix.needsUpdate = true;

    // Big Pickle's wake sweeping around the pond
    this.wake.visible = !!scene.wake;
    if (scene.wake) {
      const ang = scene.wake.age * 0.5;
      const x = L.center[0] + Math.cos(ang) * L.lap[0], y = L.center[1] + Math.sin(ang) * L.lap[1];
      this.toWorld(x, y, this.wake.position);
      const dx = -Math.sin(ang) * L.lap[0], dz = Math.cos(ang) * L.lap[1];
      this.wake.rotation.y = Math.atan2(-dz, dx);
      this.wake.children.forEach((ch, i) => { if (i < 8) ch.scale.x = 0.8 + 0.3 * Math.sin(t * 6 + i); });
    }

    this.renderer.render(this.scene, this.camera);
    this.drawOverlay(scene);
  }

  private drawCapy(c: SceneCapy, t: number) {
    const inst = this.capyFor(c);
    inst.seen = true;
    const p = this.toWorld(c.x, c.y);
    const bob = Math.sin(t * 2 + c.x * 0.01) * 0.04;
    inst.root.position.set(p.x, bob, p.z);
    inst.shadow.position.set(p.x, 0.03, p.z);
    // face the bobber or fish, else left/right by pose
    const aim = c.fish ? [c.fish.x, c.fish.y] : c.bobber ? [c.bobber.x, c.bobber.y] : null;
    let yaw: number;
    if (aim) yaw = Math.atan2(-(aim[1] - c.y), aim[0] - c.x);
    else yaw = (c.pose.facing ?? 1) > 0 ? -0.35 : Math.PI + 0.35;
    let d = yaw - inst.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    inst.yaw += d * 0.2;
    inst.root.rotation.y = inst.yaw;
    const body = inst.root.children[0];
    const splash = c.pose.splash ?? 0;
    body.rotation.z = splash * 1.1;
    body.position.y = splash * 0.5;
    inst.parts.head.rotation.z = c.pose.happy ? 0.2 + Math.sin(t * 8) * 0.05 : 0;
    const puff = Math.min(1, c.pose.puff ?? 0);
    for (const ch of inst.cheeks) ch.scale.setScalar(puff > 0.05 ? 0.4 + puff * 0.8 : 0.01);
    inst.net.visible = !!c.pose.net;
    this.updateRod(inst, c.pose.net ? null : c.pose.rodColor ?? null, c.pose.rodBend ?? 0);
    inst.root.updateMatrixWorld(true);

    // bobber
    inst.bobber.visible = !!c.bobber && !c.fish;
    if (c.bobber) {
      this.toWorld(c.bobber.x, c.bobber.y, inst.bobber.position);
      inst.bobber.position.y = 0.05 - c.bobber.dip * 0.12;
    }
    // fish on the line
    if (c.fish) {
      if (!inst.fish || inst.fish.species !== c.fish.species) {
        if (inst.fish) this.scene.remove(inst.fish.model.group);
        inst.fish = { species: c.fish.species, model: buildFish(c.fish.species) };
        this.scene.add(inst.fish.model.group);
      }
      const g = inst.fish.model.group;
      g.visible = true;
      const len = c.fish.len / U * 1.25;
      g.scale.setScalar(len);
      this.toWorld(c.fish.x, c.fish.y, g.position);
      const pickle = c.fish.species === 'big_pickle';
      const lift = c.fish.jumping ? Math.sin(Math.min(1, c.fish.t * 2) * Math.PI) * 1.4 : 0;
      g.position.y = (pickle ? -0.05 : -0.28) + lift;
      g.rotation.y = Math.atan2(-Math.sin(c.fish.angle), Math.cos(c.fish.angle));
      g.rotation.z = c.fish.jumping ? 0.5 : 0;
      inst.fish.model.tail.rotation.y = Math.sin(t * 16) * 0.4;
    } else if (inst.fish) inst.fish.model.group.visible = false;

    // fishing line from the rod tip
    const end = c.fish && inst.fish ? inst.fish.model.group.position.clone() : c.bobber ? inst.bobber.position.clone().setY(inst.bobber.position.y + 0.3) : null;
    inst.line.visible = !!end && inst.rod.visible;
    if (end && inst.rod.visible) {
      const tip = this.rodTip(inst, this.tmp);
      const tension = c.tension ?? 0;
      const sag = (1 - Math.min(1, tension)) * 0.6;
      const arr = inst.line.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 14; i++) {
        const k = i / 13;
        arr.setXYZ(i, tip.x + (end.x - tip.x) * k, tip.y + (end.y - tip.y) * k - Math.sin(k * Math.PI) * sag, tip.z + (end.z - tip.z) * k);
      }
      arr.needsUpdate = true;
      (inst.line.material as THREE.LineBasicMaterial).color.set(tension > 0.85 ? '#ff4d4d' : '#ffffff');
    }
  }

  // ------------------------------------------------------------ labels and bubbles (2D on top)

  private drawOverlay(scene: Scene) {
    const g = this.octx; const s = Math.min(1.25, Math.max(0.8, Math.min(this.w, this.h) / 640));
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.textAlign = 'center';
    const L = this.layout;
    if (scene.showSpotLabels) {
      const names: Record<string, string> = { dock: PONDS[this.pond].spots.dock.name, lily: PONDS[this.pond].spots.lily.name, waterfall: PONDS[this.pond].spots.waterfall.name };
      for (const sp of Object.values(L.spots)) {
        if (sp.id === scene.currentSpot) continue;
        const [x, y] = this.project(this.toWorld(sp.park[0], sp.park[1]));
        pill(g, x, y + 4 * s, names[sp.id], 'rgba(42,22,64,.6)', '#fff', s);
      }
    }
    for (const c of scene.capys) {
      const base = this.toWorld(c.x, c.y);
      const [nx, ny] = this.project(base.clone().setZ(base.z + 1.15));
      pill(g, nx, ny, c.me ? `${c.name} (you)` : c.name, c.me ? 'rgba(255,210,63,.95)' : 'rgba(42,22,64,.78)', c.me ? '#2a1640' : '#fff', s);
      const [hx, hy] = this.project(base.clone().setY(2.6));
      if (c.helpable) pill(g, hx, hy - 6 * s, 'Needs a net!', '#8a3fd1', '#fff', s);
      if (c.emote && c.emote.age < 2.5) bubble(g, hx, hy - 28 * s, c.emote.text, c.emote.age, s);
      if (c.bobber?.bite) {
        const [bx, by] = this.project(this.toWorld(c.bobber.x, c.bobber.y).setY(0.9));
        const yy = by + Math.sin(scene.t * 14) * 3;
        g.fillStyle = '#ffd23f'; g.strokeStyle = '#2a1640'; g.lineWidth = 3 * s;
        g.beginPath(); g.arc(bx, yy, 17 * s, 0, 7); g.fill(); g.stroke();
        g.fillStyle = '#2a1640'; g.font = `900 ${Math.round(24 * s)}px Nunito, sans-serif`; g.fillText('!', bx, yy + 8.5 * s);
      }
    }
  }
}

function pill(g: CanvasRenderingContext2D, x: number, y: number, text: string, bg: string, fg: string, s: number) {
  g.font = `900 ${Math.round(12 * s)}px Nunito, sans-serif`;
  const w = g.measureText(text).width + 14 * s, h = 18 * s;
  g.fillStyle = bg;
  g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); g.fill();
  g.fillStyle = fg; g.fillText(text, x, y + 4.3 * s);
}

function bubble(g: CanvasRenderingContext2D, x: number, y: number, text: string, age: number, s: number) {
  g.save();
  g.globalAlpha = age > 2 ? (2.5 - age) * 2 : 1;
  g.translate(x, y - Math.min(1, age * 3) * 8 * s);
  g.fillStyle = '#fff'; g.strokeStyle = '#2a1640'; g.lineWidth = 3 * s;
  g.beginPath(); g.roundRect(-30 * s, -22 * s, 60 * s, 38 * s, 14 * s); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-6 * s, 15 * s); g.lineTo(0, 24 * s); g.lineTo(6 * s, 15 * s); g.fill();
  g.font = `${Math.round(22 * s)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  g.fillStyle = '#2a1640'; g.fillText(text, 0, 5 * s);
  g.restore();
}

function skyTexture(stops: [string, string, string]): THREE.CanvasTexture {
  const bg = document.createElement('canvas'); bg.width = 4; bg.height = 256;
  const g = bg.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, stops[0]); gr.addColorStop(0.6, stops[1]); gr.addColorStop(1, stops[2]);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(bg); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function waterfallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7fe4f0'; g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 40; i++) { g.fillStyle = i % 3 ? 'rgba(255,255,255,.55)' : 'rgba(200,250,255,.8)'; g.fillRect((i * 37) % 64, (i * 71) % 256, 3, 30 + (i % 5) * 10); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const tubeTexCache = new Map<string, THREE.Texture>();
function tubeTex(colors: [string, string, string], pattern?: string): THREE.Texture {
  const key = colors.join() + pattern;
  let tex = tubeTexCache.get(key);
  if (tex) return tex;
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d')!;
  const [main, accent, pat] = colors;
  if (pattern === 'gold') { const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, accent); gr.addColorStop(0.5, main); gr.addColorStop(1, pat); g.fillStyle = gr; } else g.fillStyle = main;
  g.fillRect(0, 0, 512, 64);
  if (pattern === 'stripes') { g.fillStyle = accent; for (let x = 0; x < 512; x += 64) g.fillRect(x, 0, 32, 64); }
  if (pattern === 'dots') { g.fillStyle = pat; for (let x = 16; x < 512; x += 42) for (const y of [16, 48]) { g.beginPath(); g.arc(x + (y === 48 ? 21 : 0), y, 7, 0, 7); g.fill(); } }
  if (pattern === 'hibiscus') for (let x = 30; x < 512; x += 85) {
    g.fillStyle = pat;
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * 9, 32 + Math.sin(a) * 9, 9, 6, a, 0, 7); g.fill(); }
    g.fillStyle = accent; g.beginPath(); g.arc(x, 32, 4, 0, 7); g.fill();
  }
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tubeTexCache.set(key, tex);
  return tex;
}

