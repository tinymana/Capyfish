// Hand-drawn (code-drawn) Capy Fish characters in the chunky faceted style of the key art.
import { cosmeticById, speciesById, type SpeciesId } from '../game/balance';
import { capyLookOf, tubeStyleOf } from './looks';

export interface Look { tube: string; shirt: string; hat: string; friend?: string }

// The CAPY KART 3D models load in the background (three.js); until then, and on devices without
// WebGL, the hand-drawn 2D versions below are used.
type Sprites = typeof import('../capy3d/sprites');
let sprites: Sprites | null = null;
let spritesFailed = false;
const readyCbs: (() => void)[] = [];
export function loadModels(): Promise<void> {
  return import('../capy3d/sprites').then((m) => {
    sprites = m;
    if (!m.capySprite({}, tubeStyleOf('tube_hibiscus'), 'idle')) { sprites = null; spritesFailed = true; }
    readyCbs.splice(0).forEach((cb) => cb());
  }).catch(() => { spritesFailed = true; });
}
export const onModelsReady = (cb: () => void) => { if (sprites || spritesFailed) cb(); else readyCbs.push(cb); };
export const modelsReady = () => !!sprites;
export interface CapyPose {
  facing?: 1 | -1;
  puff?: number;          // 0–1 puffed cheeks under strain
  rodColor?: string | null;
  rodBend?: number;       // 0–1
  bob?: number;           // vertical bob offset (px at scale 1)
  happy?: boolean;
  net?: boolean;          // holding the landing net
  splash?: number;        // 0–1 fell in after a snap
}

const OL = '#2a1640';
const FUR = ['#c98a4b', '#b47538', '#9a6230', '#dca469'];

function poly(ctx: CanvasRenderingContext2D, pts: number[], fill: string, stroke = OL, lw = 0) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.stroke(); }
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, lw = 0, a0 = 0, a1 = Math.PI * 2) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, a0, a1); ctx.fillStyle = fill; ctx.fill();
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = OL; ctx.stroke(); }
}

function flower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, petal: string, center: string) {
  ctx.fillStyle = petal;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.32, a, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = center; ctx.beginPath(); ctx.arc(x, y, r * 0.25, 0, Math.PI * 2); ctx.fill();
}

/** The inner tube, back half (drawn before the capy) or front half (after). */
function drawTube(ctx: CanvasRenderingContext2D, s: number, tubeId: string, half: 'back' | 'front') {
  const c = cosmeticById(tubeId)?.colors ?? ['#e8343f', '#ffd23f', '#fff'];
  const pat = cosmeticById(tubeId)?.pattern ?? 'plain';
  const rx = 52 * s, ry = 25 * s, th = 15 * s;
  const a0 = half === 'back' ? Math.PI : 0, a1 = half === 'back' ? Math.PI * 2 : Math.PI;
  ctx.save();
  // ring body
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, a0, a1);
  ctx.ellipse(0, 0, rx - th, ry - th * 0.55, 0, a1, a0, true);
  ctx.closePath();
  let fill: string | CanvasGradient = c[0];
  if (pat === 'gold') { const g = ctx.createLinearGradient(-rx, -ry, rx, ry); g.addColorStop(0, c[1]); g.addColorStop(0.5, c[0]); g.addColorStop(1, c[2]); fill = g; }
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 3 * s; ctx.strokeStyle = OL; ctx.stroke();
  ctx.clip();
  // patterns
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + 0.5) / n) * (a1 - a0);
    const px = Math.cos(a) * (rx - th / 2), py = Math.sin(a) * (ry - th * 0.28);
    if (pat === 'stripes' && i % 2 === 0) {
      ctx.fillStyle = c[1];
      ctx.beginPath(); ctx.ellipse(px, py, 6 * s, th, a + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
    } else if (pat === 'hibiscus' && i % 3 === 1) flower(ctx, px, py, 7 * s, c[2], c[1]);
    else if (pat === 'dots' && i % 2) { ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(px, py, 3.5 * s, 0, 7); ctx.fill(); }
  }
  // gloss facet
  ctx.globalAlpha = 0.25; ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(-rx * 0.35, half === 'back' ? -ry * 0.75 : ry * 0.6, rx * 0.3, 3 * s, -0.1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (half === 'back') {
    // handles
    ctx.strokeStyle = '#ffc21a'; ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.ellipse(-rx * 0.62, -ry * 0.85, 7 * s, 4 * s, 0, Math.PI, 0); ctx.stroke();
  }
}

function drawShirt(ctx: CanvasRenderingContext2D, s: number, shirtId: string) {
  const c = cosmeticById(shirtId)?.colors ?? ['#e23b3b', '#fff', '#ffd6d6'];
  const pat = cosmeticById(shirtId)?.pattern ?? 'hibiscus';
  ctx.save();
  poly(ctx, [-27 * s, 0, -25 * s, -26 * s, -14 * s, -36 * s, 14 * s, -36 * s, 25 * s, -26 * s, 27 * s, 0, 0, 8 * s], c[0], OL, 3 * s);
  ctx.clip();
  if (pat === 'hibiscus') { flower(ctx, -10 * s, -22 * s, 8 * s, c[1], c[2]); flower(ctx, 12 * s, -10 * s, 7 * s, c[1], c[2]); }
  if (pat === 'pineapple') for (const [x, y] of [[-10, -20], [10, -10]]) { ellipse(ctx, x * s, y * s, 4 * s, 6 * s, c[1]); poly(ctx, [(x - 3) * s, (y - 5) * s, x * s, (y - 11) * s, (x + 3) * s, (y - 5) * s], c[1]); }
  if (pat === 'waves') { ctx.strokeStyle = c[1]; ctx.lineWidth = 3 * s; for (const y of [-24, -12]) { ctx.beginPath(); for (let x = -26; x <= 26; x += 2) ctx.lineTo(x * s, (y + Math.sin(x / 3) * 3) * s); ctx.stroke(); } }
  ctx.restore();
  // collar
  poly(ctx, [-8 * s, -34 * s, 0, -24 * s, 8 * s, -34 * s], c[2], OL, 2 * s);
}

function drawHat(ctx: CanvasRenderingContext2D, s: number, hatId: string, f: number) {
  const c = cosmeticById(hatId)?.colors ?? ['#e23b3b', '#fff', '#f5b25a'];
  switch (hatId) {
    case 'hat_straw':
      ellipse(ctx, 0, -6 * s, 34 * s, 9 * s, c[0], 3 * s);
      poly(ctx, [-16 * s, -6 * s, -12 * s, -26 * s, 12 * s, -26 * s, 16 * s, -6 * s], c[0], OL, 3 * s);
      ctx.fillStyle = c[2]; ctx.fillRect(-15 * s, -12 * s, 30 * s, 5 * s);
      flower(ctx, 12 * s * f, -11 * s, 6 * s, '#ffd23f', '#ff6fb5');
      break;
    case 'hat_flowers':
      for (let i = -2; i <= 2; i++) flower(ctx, i * 9 * s, -6 * s - Math.abs(i) * -1.5 * s, 6 * s, [c[0], c[1], c[2]][(i + 3) % 3], '#fff');
      break;
    case 'hat_goggles':
      ctx.fillStyle = c[0]; ctx.fillRect(-26 * s, -8 * s, 52 * s, 6 * s);
      for (const x of [-9, 9]) { ellipse(ctx, x * s, -5 * s, 8 * s, 7 * s, c[1], 3 * s); ellipse(ctx, (x - 2) * s, -7 * s, 2.5 * s, 2 * s, '#fff'); }
      break;
    case 'hat_pickle':
      poly(ctx, [-6 * s, -10 * s, -10 * s, -26 * s, 4 * s, -30 * s, 8 * s, -12 * s], c[1], OL, 3 * s);
      ctx.fillStyle = '#d6ea6b'; for (const [x, y] of [[-4, -22], [2, -16], [-2, -12]]) { ctx.beginPath(); ctx.arc(x * s, y * s, 1.6 * s, 0, 7); ctx.fill(); }
      break;
    default: { // red capy cap
      poly(ctx, [-24 * s, -2 * s, -20 * s, -17 * s, 0, -23 * s, 20 * s, -17 * s, 24 * s, -2 * s], c[0], OL, 3 * s);
      poly(ctx, [-11 * s, -4 * s, -9 * s, -17 * s, 9 * s, -17 * s, 11 * s, -4 * s], c[1], OL, 0);
      ellipse(ctx, 0, -10 * s, 4.5 * s, 3.5 * s, c[2]);
      // bill
      poly(ctx, [f * 16 * s, -6 * s, f * 36 * s, -4 * s, f * 34 * s, 2 * s, f * 14 * s, 1 * s], c[0], OL, 3 * s);
    }
  }
}

/** Capybara in its tube at (x, y) = centre of the tube. Scale s ≈ 1 at 700px-tall screens. */
export function drawCapy(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, look: Look, pose: CapyPose = {}): { rodTip: [number, number] } {
  if (sprites) {
    const sp = sprites.capySprite(capyLookOf(look), tubeStyleOf(look.tube), pose.happy ? 'happy' : (pose.puff ?? 0) > 0.35 ? 'puff' : 'idle');
    if (sp) return drawCapySprite(ctx, x, y, s, sp, pose);
  }
  const f = pose.facing ?? 1;
  const bob = (pose.bob ?? 0) * s;
  ctx.save();
  ctx.translate(x, y + bob);
  // water shadow ring
  ctx.globalAlpha = 0.25; ellipse(ctx, 0, 6 * s, 60 * s, 24 * s, '#0b5e7a'); ctx.globalAlpha = 1;
  if (pose.splash) {
    // Snapped! The capy tumbles backwards in a splash.
    ctx.globalAlpha = 1 - pose.splash * 0.3;
  }
  drawTube(ctx, s, look.tube, 'back');
  // body
  ctx.save();
  ctx.translate(0, -6 * s - (pose.splash ?? 0) * 12 * s);
  ctx.rotate((pose.splash ?? 0) * -0.5 * f);
  drawShirt(ctx, s, look.shirt);
  // head
  ctx.save();
  ctx.translate(f * 6 * s, -46 * s);
  ctx.scale(f, 1);
  // head in profile: rounded crown, long blunt capybara snout
  poly(ctx, [-22 * s, 14 * s, -28 * s, -4 * s, -22 * s, -22 * s, -6 * s, -30 * s, 18 * s, -28 * s, 38 * s, -18 * s, 50 * s, -6 * s, 52 * s, 8 * s, 44 * s, 18 * s, 20 * s, 22 * s, -8 * s, 20 * s], FUR[0], OL, 3 * s);
  poly(ctx, [-6 * s, -30 * s, 18 * s, -28 * s, 30 * s, -20 * s, 6 * s, -16 * s, -20 * s, -18 * s], FUR[3]);
  poly(ctx, [36 * s, -14 * s, 50 * s, -6 * s, 52 * s, 8 * s, 44 * s, 18 * s, 32 * s, 14 * s], FUR[1]);
  poly(ctx, [-22 * s, 14 * s, -28 * s, -4 * s, -16 * s, 4 * s, -8 * s, 20 * s], FUR[1]);
  ellipse(ctx, 47 * s, -3 * s, 4 * s, 3 * s, OL);
  // ear
  ellipse(ctx, -12 * s, -28 * s, 7 * s, 6 * s, FUR[1], 2.5 * s);
  ellipse(ctx, -12 * s, -28 * s, 3.5 * s, 3 * s, '#e79a8a');
  // cheeks (puff under strain)
  const puff = pose.puff ?? 0;
  if (puff > 0.05) { ellipse(ctx, 22 * s, 12 * s, (6 + puff * 8) * s, (5 + puff * 6) * s, FUR[3], 2 * s); ctx.globalAlpha = puff; ellipse(ctx, 24 * s, 11 * s, 4 * s, 2.5 * s, '#ff8c8c'); ctx.globalAlpha = 1; }
  // mouth
  ctx.strokeStyle = OL; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'round'; ctx.beginPath();
  if (pose.happy) ctx.arc(40 * s, 10 * s, 5 * s, 0.2, Math.PI - 0.6);
  else { ctx.moveTo(36 * s, 12 * s); ctx.quadraticCurveTo(41 * s, 15 * s, 46 * s, 12 * s); }
  ctx.stroke();
  // angular sunglasses (pickle shades are green)
  const shade = look.hat === 'hat_pickle' ? '#3f6b0c' : '#151515';
  ctx.strokeStyle = shade; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.moveTo(8 * s, -14 * s); ctx.lineTo(-12 * s, -16 * s); ctx.stroke();
  poly(ctx, [4 * s, -19 * s, 34 * s, -19 * s, 32 * s, -8 * s, 22 * s, -5 * s, 18 * s, -10 * s, 14 * s, -5 * s, 6 * s, -8 * s], shade, OL, 2 * s);
  ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(8 * s, -17 * s, 7 * s, 2 * s); ctx.fillRect(22 * s, -17 * s, 7 * s, 2 * s);
  ctx.save(); ctx.translate(2 * s, -26 * s); drawHat(ctx, s * 0.9, look.hat, 1); ctx.restore();
  ctx.restore();
  // paws + rod or net
  let tip: [number, number] = [0, 0];
  if (pose.net) {
    ctx.strokeStyle = '#ffc21a'; ctx.lineWidth = 4 * s; ctx.beginPath(); ctx.moveTo(f * 10 * s, -20 * s); ctx.lineTo(f * 40 * s, -70 * s); ctx.stroke();
    ctx.strokeStyle = '#8a3fd1'; ctx.lineWidth = 3.5 * s; ctx.beginPath(); ctx.ellipse(f * 48 * s, -82 * s, 14 * s, 11 * s, -0.4 * f, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1 * s;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(f * (48 + i * 5) * s, -92 * s); ctx.lineTo(f * (48 + i * 5) * s, -72 * s); ctx.stroke(); }
  } else if (pose.rodColor) {
    const bend = (pose.rodBend ?? 0) * 0.9;
    const bx = f * 12 * s, by = -14 * s;
    const tx = bx + f * (58 - bend * 18) * s, ty = by - (60 - bend * 34) * s;
    ctx.strokeStyle = OL; ctx.lineWidth = 7 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + f * 40 * s, by - 50 * s, tx, ty); ctx.stroke();
    ctx.strokeStyle = pose.rodColor; ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + f * 40 * s, by - 50 * s, tx, ty); ctx.stroke();
    ellipse(ctx, bx + f * 4 * s, by - 2 * s, 6 * s, 6 * s, '#7a3fb5', 2 * s);
    ellipse(ctx, bx + f * 4 * s, by - 2 * s, 2.5 * s, 2.5 * s, '#ffc21a');
    tip = [tx, ty];
  }
  if (pose.rodColor || pose.net) {
    ellipse(ctx, f * 10 * s, -16 * s, 5.5 * s, 5 * s, FUR[2], 2.5 * s);
    ellipse(ctx, f * 18 * s, -8 * s, 5.5 * s, 5 * s, FUR[2], 2.5 * s);
  } else {
    ellipse(ctx, -16 * s, -4 * s, 5.5 * s, 5 * s, FUR[2], 2.5 * s);
    ellipse(ctx, 16 * s, -4 * s, 5.5 * s, 5 * s, FUR[2], 2.5 * s);
  }
  ctx.restore();
  drawTube(ctx, s, look.tube, 'front');
  ctx.restore();
  // Rod tip in screen space (account for the body offset and splash rotation roughly).
  return { rodTip: [x + tip[0], y + bob - 6 * s + tip[1]] };
}

function drawCapySprite(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, sp: import('../capy3d/sprites').Sprite, pose: CapyPose): { rodTip: [number, number] } {
  const f = pose.facing ?? 1;
  const k = (68 * s) / sp.ppu; // tube about the same size as the 2D drawing
  const bob = (pose.bob ?? 0) * s;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.globalAlpha = 0.25; ellipse(ctx, 0, 6 * s, 62 * s, 22 * s, '#0b5e7a'); ctx.globalAlpha = 1;
  if (pose.splash) { ctx.translate(0, -pose.splash * 14 * s); ctx.rotate(pose.splash * -0.6 * f); }
  ctx.scale(f * k, k);
  ctx.drawImage(sp.canvas, -sp.anchor[0], -sp.anchor[1]);
  const px = sp.paw[0] - sp.anchor[0], py = sp.paw[1] - sp.anchor[1];
  ctx.restore();
  const bx = x + f * px * k, by = y + bob + py * k;
  let tip: [number, number] = [bx, by];
  if (pose.net) {
    ctx.save();
    ctx.strokeStyle = '#ffc21a'; ctx.lineWidth = 4 * s; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + f * 34 * s, by - 52 * s); ctx.stroke();
    ctx.strokeStyle = '#8a3fd1'; ctx.lineWidth = 3.5 * s; ctx.beginPath(); ctx.ellipse(bx + f * 42 * s, by - 64 * s, 14 * s, 11 * s, -0.4 * f, 0, 7); ctx.stroke();
    ctx.restore();
  } else if (pose.rodColor && !pose.splash) {
    const bend = (pose.rodBend ?? 0) * 0.9;
    const tx = bx + f * (60 - bend * 18) * s, ty = by - (62 - bend * 34) * s;
    ctx.save(); ctx.lineCap = 'round';
    for (const [w, c] of [[7, OL], [4, pose.rodColor]] as const) {
      ctx.strokeStyle = c; ctx.lineWidth = w * s;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + f * 40 * s, by - 52 * s, tx, ty); ctx.stroke();
    }
    ctx.restore();
    tip = [tx, ty];
  }
  return { rodTip: tip };
}

/** A faceted fish, nose pointing right (flip = -1 for left). Length in px. */
export function drawFish(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, species: SpeciesId, opts: { flip?: number; wiggle?: number; alpha?: number; angle?: number } = {}) {
  const pic = sprites?.fishSprite(species);
  if (pic) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(opts.angle ?? 0); ctx.scale((opts.flip ?? 1) * len / 206, len / 206);
    ctx.rotate(Math.sin(opts.wiggle ?? 0) * 0.04);
    ctx.globalAlpha = opts.alpha ?? 1;
    ctx.drawImage(pic, -128, -128);
    ctx.restore();
    return;
  }
  const sp = speciesById(species);
  const [body, dark, belly] = sp.colors;
  const L = len, H = len * (species === 'sunfish' ? 0.62 : species === 'mud_catfish' ? 0.32 : species === 'big_pickle' ? 0.55 : 0.42);
  const w = Math.sin(opts.wiggle ?? 0) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(opts.angle ?? 0);
  ctx.scale(opts.flip ?? 1, 1);
  ctx.globalAlpha = opts.alpha ?? 1;
  const lw = Math.max(1.5, L * 0.03);
  // tail
  ctx.save(); ctx.translate(-L * 0.42, 0); ctx.rotate(w);
  poly(ctx, [0, 0, -L * 0.22, -H * 0.55, -L * 0.16, 0, -L * 0.22, H * 0.55], dark, OL, lw);
  ctx.restore();
  // dorsal fin
  poly(ctx, [-L * 0.2, -H * 0.42, -L * 0.05, -H * 0.85, L * 0.12, -H * 0.45], species === 'big_pickle' ? '#e3d23a' : dark, OL, lw);
  // body (faceted lozenge)
  poly(ctx, [L * 0.5, 0, L * 0.3, -H * 0.5, -L * 0.1, -H * 0.55, -L * 0.45, -H * 0.15, -L * 0.45, H * 0.15, -L * 0.1, H * 0.5, L * 0.3, H * 0.45], body, OL, lw);
  poly(ctx, [L * 0.48, H * 0.02, L * 0.3, H * 0.44, -L * 0.1, H * 0.5, -L * 0.3, H * 0.15, L * 0.1, H * 0.1], belly);
  poly(ctx, [L * 0.3, -H * 0.5, -L * 0.1, -H * 0.55, -L * 0.2, -H * 0.2, L * 0.2, -H * 0.2], dark);
  // species details
  if (species === 'pebble_perch') { ctx.fillStyle = dark; for (const bx of [-0.25, -0.05, 0.15]) ctx.fillRect(L * bx, -H * 0.45, L * 0.06, H * 0.7); }
  if (species === 'rainbow_darter') { ['#ff5fa8', '#ffe45c', '#7ed06a'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(-L * 0.35, (-0.2 + i * 0.15) * H, L * 0.6, H * 0.08); }); }
  if (species === 'splash_bass') { ctx.fillStyle = dark; ctx.fillRect(-L * 0.38, -H * 0.04, L * 0.7, H * 0.1); }
  if (species === 'golden_koi') { ctx.fillStyle = '#fff4d6'; for (const [px, py] of [[-0.1, -0.2], [0.12, 0.1], [-0.28, 0.05]]) { ctx.beginPath(); ctx.arc(L * px, H * py, L * 0.06, 0, 7); ctx.fill(); } }
  if (species === 'mud_catfish') { ctx.strokeStyle = OL; ctx.lineWidth = lw * 0.8; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(L * 0.44, H * 0.1 * d); ctx.quadraticCurveTo(L * 0.6, H * 0.5 * d, L * 0.5, H * 0.9 * d); ctx.stroke(); } }
  if (species === 'big_pickle') {
    ctx.fillStyle = '#6f8f1c'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(L * (-0.3 + (i % 5) * 0.14), H * (-0.25 + Math.floor(i / 5) * 0.3), L * 0.025, 0, 7); ctx.fill(); }
    // open mouth
    poly(ctx, [L * 0.5, -H * 0.05, L * 0.36, H * 0.12, L * 0.52, H * 0.25], '#e85d75', OL, lw);
    // sunglasses
    poly(ctx, [L * 0.12, -H * 0.38, L * 0.42, -H * 0.36, L * 0.4, -H * 0.18, L * 0.28, -H * 0.14, L * 0.14, -H * 0.2], '#151515', OL, lw);
  } else {
    ellipse(ctx, L * 0.3, -H * 0.12, L * 0.045, L * 0.045, '#fff', lw * 0.6);
    ellipse(ctx, L * 0.31, -H * 0.12, L * 0.022, L * 0.022, OL);
  }
  // pectoral fin
  poly(ctx, [L * 0.12, H * 0.1, -L * 0.02, H * 0.42, L * 0.06, H * 0.12], dark, OL, lw * 0.8);
  ctx.restore();
}

export function drawBobber(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, dip = 0) {
  ctx.save(); ctx.translate(x, y + dip * 8 * s);
  ctx.strokeStyle = OL; ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.moveTo(0, -11 * s); ctx.lineTo(0, -18 * s); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 10 * s, Math.PI, 0); ctx.fillStyle = '#e8343f'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 10 * s, 0, Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(-4 * s, -4 * s, 2.5 * s, 0, 7); ctx.fill();
  ctx.restore();
}

/** Square preview of a capy wearing a look (shop cards, snapshots). */
export function lookPreview(look: Look, size = 140, rod?: string | null): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = c.height = size * dpr; c.style.width = c.style.height = `${size}px`;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const g = ctx.createLinearGradient(0, 0, 0, size); g.addColorStop(0, '#5fe0e8'); g.addColorStop(1, '#1aa3c6');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  drawCapy(ctx, size * 0.46, size * 0.74, size / 150, look, { rodColor: rod ?? null, happy: true });
  return c;
}

export function fishPreview(species: SpeciesId, size = 120, alpha = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = size * dpr; c.height = size * 0.62 * dpr; c.style.width = `${size}px`; c.style.height = `${size * 0.62}px`;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  if (alpha < 1) ctx.filter = 'brightness(0)';
  drawFish(ctx, size * 0.52, size * 0.31, size * 0.72, species, { alpha: alpha < 1 ? 0.35 : 1 });
  return c;
}
