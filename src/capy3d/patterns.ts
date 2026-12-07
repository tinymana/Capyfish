import * as THREE from 'three';

/**
 * Skins: patterned textures for capybara fur and kart wraps (camo, animal prints, galaxy…).
 * Each is drawn once per base colour on a small canvas and cached. PLACEHOLDER art.
 */

export type SkinId = 'camo' | 'desert' | 'snowcamo' | 'tiger' | 'zebra' | 'leopard' | 'galaxy' | 'rainbow' | 'candy' | 'carbon' | 'lava' | 'pixel';

function rng(seed: number) {
  let a = seed;
  return () => ((a = (a * 16807) % 2147483647) / 2147483647);
}

const shade = (c: string, l: number) => '#' + new THREE.Color(c).offsetHSL(0, 0, l).getHexString();

/** Soft blobs that wrap around the tile edges (so the pattern tiles without seams). */
function blobs(g: CanvasRenderingContext2D, colors: string[], n: number, r0: number, r1: number, seed: number): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length];
    const x = r() * 128;
    const y = r() * 128;
    const rad = r0 + r() * (r1 - r0);
    for (const dx of [-128, 0, 128])
      for (const dy of [-128, 0, 128]) {
        g.beginPath();
        // A lumpy blob: a few overlapping circles.
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + r();
          g.moveTo(x + dx + Math.cos(a) * rad * 0.5, y + dy + Math.sin(a) * rad * 0.5);
          g.arc(x + dx + Math.cos(a) * rad * 0.5, y + dy + Math.sin(a) * rad * 0.5, rad * (0.55 + r() * 0.3), 0, Math.PI * 2);
        }
        g.fill();
      }
  }
}

function draw(kind: SkinId, base: string, g: CanvasRenderingContext2D): void {
  const fill = (c: string) => {
    g.fillStyle = c;
    g.fillRect(0, 0, 128, 128);
  };
  switch (kind) {
    case 'camo':
      fill('#5f7a3a');
      blobs(g, ['#3f5a2a', '#8a8a4a', '#2b3a1e', '#6f8f45'], 22, 8, 20, 7);
      break;
    case 'desert':
      fill('#d8b880');
      blobs(g, ['#b8925a', '#e8d0a0', '#9a7448'], 20, 8, 18, 11);
      break;
    case 'snowcamo':
      fill('#f0f4f8');
      blobs(g, ['#c8d0dc', '#9aa6b4', '#ffffff'], 20, 8, 18, 13);
      break;
    case 'tiger': {
      fill(base);
      g.fillStyle = '#1d1410';
      const r = rng(5);
      for (let i = 0; i < 9; i++) {
        const y = i * 14 + r() * 6;
        g.beginPath();
        g.moveTo(0, y);
        g.quadraticCurveTo(40, y + 10 - r() * 20, 70 + r() * 30, y + 4);
        g.lineTo(70 + r() * 30, y + 9);
        g.quadraticCurveTo(40, y + 14, 0, y + 7);
        g.fill();
        g.beginPath();
        g.moveTo(128, y + 7);
        g.quadraticCurveTo(100, y + 2, 90, y + 4);
        g.lineTo(128, y + 11);
        g.fill();
      }
      break;
    }
    case 'zebra': {
      fill('#ffffff');
      g.fillStyle = '#1a1a1a';
      for (let i = 0; i < 8; i++) {
        g.beginPath();
        const x = i * 16;
        g.moveTo(x, 0);
        g.bezierCurveTo(x + 14, 40, x - 6, 80, x + 10, 128);
        g.lineTo(x + 17, 128);
        g.bezierCurveTo(x + 2, 80, x + 22, 40, x + 8, 0);
        g.fill();
      }
      break;
    }
    case 'leopard': {
      fill('#e0b060');
      const r = rng(17);
      for (let i = 0; i < 26; i++) {
        const x = r() * 128;
        const y = r() * 128;
        g.fillStyle = '#2a1a10';
        g.beginPath();
        g.ellipse(x, y, 7, 5, r() * 3, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#b07a3a';
        g.beginPath();
        g.ellipse(x, y, 3.5, 2.5, 0, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'galaxy': {
      const gr = g.createLinearGradient(0, 0, 128, 128);
      gr.addColorStop(0, '#1d1240');
      gr.addColorStop(0.5, '#4a2c9a');
      gr.addColorStop(1, '#0a0618');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
      blobs(g, ['rgba(255,79,216,.25)', 'rgba(89,200,255,.22)'], 8, 14, 26, 23);
      const r = rng(29);
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 60; i++) g.fillRect(r() * 128, r() * 128, r() < 0.15 ? 2 : 1, r() < 0.15 ? 2 : 1);
      break;
    }
    case 'rainbow': {
      const cols = ['#ff4f6d', '#ff9a1f', '#ffd23f', '#7ed06a', '#59c8ff', '#7a4be0'];
      cols.forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(0, (i * 128) / 6, 128, 128 / 6 + 1);
      });
      break;
    }
    case 'candy': {
      fill('#ffffff');
      g.fillStyle = '#ff5f9e';
      for (let i = -128; i < 256; i += 24) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 12, 0);
        g.lineTo(i + 140, 128);
        g.lineTo(i + 128, 128);
        g.fill();
      }
      break;
    }
    case 'carbon': {
      fill('#1c1c22');
      for (let y = 0; y < 128; y += 8)
        for (let x = 0; x < 128; x += 8) {
          g.fillStyle = (x + y) % 16 ? '#2c2c34' : '#16161a';
          g.fillRect(x, y, 8, 4);
          g.fillStyle = (x + y) % 16 ? '#16161a' : '#2c2c34';
          g.fillRect(x, y + 4, 8, 4);
        }
      break;
    }
    case 'lava': {
      fill('#2a1010');
      blobs(g, ['#ff6a2a', '#ffb347', '#c0392b'], 16, 5, 12, 31);
      break;
    }
    case 'pixel': {
      const r = rng(41);
      const cols = [base, shade(base, 0.08), shade(base, -0.08), shade(base, 0.16)];
      for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) {
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.fillRect(x, y, 16, 16);
      }
      break;
    }
  }
}

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** A cached material wearing the skin (base colour is used by tinted skins like tiger and pixel). */
export function skinMaterial(kind: SkinId, base: string, opts: { roughness?: number; repeat?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${kind}|${base}|${opts.repeat ?? 1}`;
  let m = cache.get(key);
  if (!m) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    draw(kind, base, c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(opts.repeat ?? 1, opts.repeat ?? 1);
    t.magFilter = kind === 'pixel' ? THREE.NearestFilter : THREE.LinearFilter;
    m = new THREE.MeshStandardMaterial({
      map: t,
      roughness: opts.roughness ?? 0.6,
      ...(kind === 'lava' ? { emissive: '#ff4a00', emissiveIntensity: 0.35, emissiveMap: t } : {}),
      ...(kind === 'galaxy' ? { emissive: '#ffffff', emissiveIntensity: 0.15, emissiveMap: t } : {}),
    });
    cache.set(key, m);
  }
  return m;
}
