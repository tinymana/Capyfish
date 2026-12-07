// The tropical pond: a cached painted backdrop plus everything that moves on top of it.
import type { PondId, SpeciesId, SpotId } from '../game/balance';
import { drawBobber, drawCapy, drawFish, type CapyPose, type Look } from './art';

export interface Spot { id: SpotId; park: [number, number]; ripples: [number, number][]; facing: 1 | -1; label: [number, number] }
export interface Layout {
  w: number; h: number; s: number; portrait: boolean;
  waterTop: number;
  spots: Record<SpotId, Spot>;
  center: [number, number];
  lap: [number, number];
}

export function makeLayout(w: number, h: number): Layout {
  const portrait = h > w * 1.05;
  const s = Math.max(0.55, Math.min(1.35, Math.min(w, h) / (portrait ? 560 : 640)));
  const P = (fx: number, fy: number): [number, number] => [fx * w, fy * h];
  const waterTop = h * (portrait ? 0.2 : 0.27);
  const parks: Record<SpotId, [number, number]> = portrait
    ? { dock: P(0.3, 0.8), lily: P(0.72, 0.6), waterfall: P(0.6, 0.36) }
    : { dock: P(0.16, 0.8), lily: P(0.8, 0.7), waterfall: P(0.56, 0.42) };
  const center = P(0.5, portrait ? 0.6 : 0.64);
  const spots = {} as Record<SpotId, Spot>;
  for (const id of ['dock', 'lily', 'waterfall'] as SpotId[]) {
    const [px, py] = parks[id];
    // Ripples sit out in the water in front of the capy, fanned toward the middle of the pond.
    const toward = id === 'waterfall' ? Math.PI * (portrait ? 0.25 : 0.15) : Math.atan2(center[1] - py - 60 * s, center[0] - px);
    const ripples: [number, number][] = [-0.55, 0, 0.55].map((da, i) => {
      const d = (150 + i * 18) * s;
      let x = px + Math.cos(toward + da) * d, y = py + Math.sin(toward + da) * d * 0.7 - 20 * s;
      x = Math.max(50 * s, Math.min(w - 50 * s, x));
      y = Math.max(waterTop + 40 * s, Math.min(h - 40 * s, y));
      return [x, y];
    });
    const facing: 1 | -1 = ripples[1][0] >= px ? 1 : -1;
    spots[id] = { id, park: parks[id], ripples, facing, label: [px, py + 46 * s] };
  }
  return { w, h, s, portrait, waterTop, spots, center, lap: [w * 0.36, (h - waterTop) * 0.3] };
}

export interface SceneCapy {
  id: string;
  name: string;
  look: Look;
  x: number; y: number;
  pose: CapyPose;
  me: boolean;
  bobber?: { x: number; y: number; dip: number; bite: boolean } | null;
  fish?: { x: number; y: number; species: SpeciesId; len: number; jumping: boolean; angle: number; t: number } | null;
  tension?: number;
  emote?: { text: string; age: number } | null;
  helpable?: boolean;
}

export interface Scene {
  t: number;
  capys: SceneCapy[];
  ripples: { x: number; y: number; selected: boolean }[];
  splashes: { x: number; y: number; age: number; big: boolean }[];
  wake: { age: number } | null;
  showSpotLabels: boolean;
  currentSpot: SpotId;
  pond?: PondId;
}

import { PONDS } from '../game/balance';
const spotName = (pond: PondId | undefined, id: SpotId) => PONDS[pond ?? 'tropical'].spots[id].name;

/** What the pond needs from a renderer: the 2D fallback below, or the 3D one in pond3d.ts. */
export interface PondView {
  layout: Layout;
  resize(w: number, h: number): void;
  draw(scene: Scene): void;
  /** Screen point (CSS px) → layout point, for taps. */
  toLayout(x: number, y: number): [number, number] | null;
  /** Change the scenery (the 3D pond has a night version for the lagoon). */
  setPond?(pond: PondId): void;
}

export class PondRenderer implements PondView {
  layout!: Layout;
  toLayout(x: number, y: number): [number, number] { return [x, y]; }
  private bg: HTMLCanvasElement = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    this.layout = makeLayout(w, h);
    this.bg.width = this.canvas.width; this.bg.height = this.canvas.height;
    const b = this.bg.getContext('2d')!;
    b.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    paintBackdrop(b, this.layout);
  }

  draw(scene: Scene) {
    const { ctx, layout: L } = this;
    const s = L.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bg, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    animateWater(ctx, L, scene.t);

    // Big Pickle's wake: a huge V of foam sweeping across the pond.
    if (scene.wake) {
      const a = scene.wake.age;
      const [cx, cy] = L.center; const [rx, ry] = L.lap;
      const ang = a * 0.5;
      const x = cx + Math.cos(ang) * rx, y = cy + Math.sin(ang) * ry;
      ctx.save(); ctx.globalAlpha = Math.min(1, a * 2) * 0.85;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 6 * s; ctx.lineCap = 'round';
      const dir = ang + Math.PI / 2;
      for (let k = 1; k <= 3; k++) {
        ctx.globalAlpha *= 0.75;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(dir) * 20 * k * s + Math.cos(dir + 2.4) * 60 * k * s, y - Math.sin(dir) * 20 * k * s + Math.sin(dir + 2.4) * 30 * k * s);
        ctx.lineTo(x - Math.cos(dir) * 20 * k * s, y - Math.sin(dir) * 20 * k * s);
        ctx.lineTo(x - Math.cos(dir) * 20 * k * s + Math.cos(dir - 2.4) * 60 * k * s, y - Math.sin(dir) * 20 * k * s + Math.sin(dir - 2.4) * 30 * k * s);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#56701a';
      ctx.beginPath(); ctx.ellipse(x, y, 70 * s, 26 * s, dir - Math.PI / 2, 0, 7); ctx.fill();
      ctx.restore();
    }

    if (scene.showSpotLabels) {
      for (const sp of Object.values(L.spots)) {
        if (sp.id === scene.currentSpot) continue;
        const [x, y] = sp.label;
        const here = false;
        ctx.font = `900 ${Math.round(13 * s)}px Nunito, sans-serif`; ctx.textAlign = 'center';
        const tw = ctx.measureText(spotName(scene.pond, sp.id)).width + 18 * s;
        ctx.fillStyle = here ? 'rgba(255,210,63,.95)' : 'rgba(42,22,64,.55)';
        roundRect(ctx, x - tw / 2, y - 10 * s, tw, 20 * s, 10 * s); ctx.fill();
        ctx.fillStyle = here ? '#2a1640' : '#fff'; ctx.fillText(spotName(scene.pond, sp.id), x, y + 4.5 * s);
      }
    }

    for (const r of scene.ripples) drawRipple(ctx, r.x, r.y, s, scene.t, r.selected);

    const sorted = [...scene.capys].sort((a, b) => a.y - b.y);
    // Lines, fish and bobbers sit on the water under everybody.
    for (const c of sorted) {
      if (c.fish && !c.fish.jumping) {
        // Under the surface: a dark silhouette for ordinary fish, Big Pickle bursts half out of the water.
        const pickle = c.fish.species === 'big_pickle';
        const flip = Math.cos(c.fish.angle) >= 0 ? 1 : -1;
        ctx.save();
        if (!pickle) ctx.filter = 'brightness(0.25) saturate(0)';
        drawFish(ctx, c.fish.x, c.fish.y, c.fish.len, c.fish.species, { flip, wiggle: scene.t * 14, alpha: pickle ? 0.95 : 0.4, angle: Math.sin(c.fish.angle) * 0.3 * flip });
        ctx.restore();
        drawSplashRing(ctx, c.fish.x, c.fish.y, s * (pickle ? 2.5 : 1), scene.t);
      }
      if (c.bobber) {
        if (c.bobber.bite) drawBiteFlash(ctx, c.bobber.x, c.bobber.y, s, scene.t);
        drawBobber(ctx, c.bobber.x, c.bobber.y, s, c.bobber.dip);
      }
    }
    for (const c of sorted) {
      const { rodTip } = drawCapy(ctx, c.x, c.y, s * 1.15, c.look, c.pose);
      const end = c.fish ? [c.fish.x, c.fish.y] : c.bobber ? [c.bobber.x, c.bobber.y - 16 * s] : null;
      if (end && c.pose.rodColor) {
        const tension = c.tension ?? 0;
        ctx.strokeStyle = tension > 0.85 ? '#ff4d4d' : 'rgba(255,255,255,.9)';
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath(); ctx.moveTo(rodTip[0], rodTip[1]);
        const mx = (rodTip[0] + end[0]) / 2, my = (rodTip[1] + end[1]) / 2 + (1 - tension) * 40 * s;
        ctx.quadraticCurveTo(mx, my, end[0], end[1]); ctx.stroke();
      }
      if (c.fish?.jumping) {
        const lift = Math.sin(Math.min(1, c.fish.t * 2) * Math.PI) * 50 * s;
        drawFish(ctx, c.fish.x, c.fish.y - lift, c.fish.len, c.fish.species, { wiggle: scene.t * 20, angle: -0.5, flip: c.fish.x < c.x ? -1 : 1 });
      }
      // name tag
      ctx.font = `900 ${Math.round(12 * s)}px Nunito, sans-serif`; ctx.textAlign = 'center';
      const label = c.me ? `${c.name} (you)` : c.name;
      const tw = ctx.measureText(label).width + 14 * s;
      ctx.fillStyle = c.me ? 'rgba(255,210,63,.95)' : 'rgba(42,22,64,.75)';
      roundRect(ctx, c.x - tw / 2, c.y + 30 * s, tw, 18 * s, 9 * s); ctx.fill();
      ctx.fillStyle = c.me ? '#2a1640' : '#fff'; ctx.fillText(label, c.x, c.y + 43 * s);
      if (c.helpable) {
        ctx.fillStyle = '#8a3fd1'; ctx.font = `900 ${Math.round(12 * s)}px Nunito, sans-serif`;
        const t = 'Needs a net!'; const w2 = ctx.measureText(t).width + 14 * s;
        roundRect(ctx, c.x - w2 / 2, c.y - 130 * s, w2, 20 * s, 10 * s); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText(t, c.x, c.y - 116 * s);
      }
      if (c.emote) drawEmote(ctx, c.x, c.y - 120 * s, s, c.emote);
    }
    for (const sp of scene.splashes) drawSplash(ctx, sp.x, sp.y, s, sp.age, sp.big);
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawRipple(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, selected: boolean) {
  ctx.save();
  for (let k = 0; k < 3; k++) {
    const p = ((t * 0.7 + k / 3) % 1);
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * s;
    ctx.beginPath(); ctx.ellipse(x, y, (12 + p * 34) * s, (5 + p * 14) * s, 0, 0, 7); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // target marker so the first cast is obvious
  ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(255,255,255,.55)'; ctx.lineWidth = (selected ? 4 : 2) * s;
  ctx.setLineDash([6 * s, 6 * s]); ctx.lineDashOffset = -t * 20;
  ctx.beginPath(); ctx.ellipse(x, y, 46 * s, 22 * s, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  if (selected) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, y - 30 * s - Math.sin(t * 5) * 4 * s); ctx.lineTo(x - 9 * s, y - 44 * s - Math.sin(t * 5) * 4 * s); ctx.lineTo(x + 9 * s, y - 44 * s - Math.sin(t * 5) * 4 * s); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#2a1640'; ctx.lineWidth = 2 * s; ctx.stroke(); }
  ctx.restore();
}

function drawBiteFlash(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  ctx.save();
  const p = (t * 2) % 1;
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4 * s; ctx.globalAlpha = 1 - p;
  ctx.beginPath(); ctx.ellipse(x, y, (20 + p * 40) * s, (8 + p * 16) * s, 0, 0, 7); ctx.stroke();
  ctx.globalAlpha = 1;
  // big "!" badge (shape + colour, not colour alone)
  const by = y - 56 * s + Math.sin(t * 14) * 3 * s;
  ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#2a1640'; ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.arc(x, by, 17 * s, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#2a1640'; ctx.font = `900 ${Math.round(24 * s)}px Nunito, sans-serif`; ctx.textAlign = 'center'; ctx.fillText('!', x, by + 8.5 * s);
  ctx.restore();
}

function drawSplashRing(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2 * s;
  for (let i = 0; i < 5; i++) {
    const a = t * 6 + i * 1.3;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * 18 * s, y + Math.sin(a) * 7 * s, 3 * s, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

function drawSplash(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, age: number, big: boolean) {
  if (age > 1.2) return;
  ctx.save();
  const n = big ? 16 : 9;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * (0.1 + 0.8 * (i / (n - 1)));
    const v = (big ? 160 : 100) * s * (0.6 + ((i * 37) % 10) / 20);
    const px = x + Math.cos(a) * v * age, py = y + Math.sin(a) * v * age + 260 * s * age * age;
    ctx.globalAlpha = Math.max(0, 1 - age / 1.2);
    ctx.fillStyle = i % 3 ? '#e9fbff' : '#8fe4ff';
    ctx.beginPath(); ctx.ellipse(px, py, 5 * s, 7 * s, a, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = Math.max(0, 1 - age);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.ellipse(x, y, (20 + age * 80) * s, (8 + age * 28) * s, 0, 0, 7); ctx.stroke();
  ctx.restore();
}

function drawEmote(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, e: { text: string; age: number }) {
  if (e.age > 2.5) return;
  ctx.save();
  const rise = Math.min(1, e.age * 3);
  ctx.globalAlpha = e.age > 2 ? (2.5 - e.age) * 2 : 1;
  ctx.translate(x, y - rise * 10 * s);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2a1640'; ctx.lineWidth = 3 * s;
  roundRect(ctx, -32 * s, -24 * s, 64 * s, 40 * s, 14 * s); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6 * s, 16 * s); ctx.lineTo(0, 26 * s); ctx.lineTo(6 * s, 16 * s); ctx.fill();
  ctx.font = `${Math.round(24 * s)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; ctx.textAlign = 'center';
  ctx.fillStyle = '#2a1640'; ctx.fillText(e.text, 0, 5 * s);
  ctx.restore();
}

function animateWater(ctx: CanvasRenderingContext2D, L: Layout, t: number) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2 * L.s;
  for (let i = 0; i < 18; i++) {
    const fx = ((i * 0.618 + t * 0.012 * (1 + (i % 3))) % 1);
    const fy = ((i * 0.377) % 1);
    const x = fx * L.w, y = L.waterTop + 30 * L.s + fy * (L.h - L.waterTop - 40 * L.s);
    const len = (20 + (i % 4) * 10) * L.s;
    ctx.globalAlpha = 0.3 + 0.3 * Math.sin(t * 1.3 + i);
    ctx.beginPath(); ctx.moveTo(x - len, y); ctx.quadraticCurveTo(x, y - 4 * L.s, x + len, y); ctx.stroke();
  }
  // waterfall foam
  const wf = L.spots.waterfall.park;
  const fx = L.portrait ? L.w * 0.7 : wf[0] + 30 * L.s;
  ctx.globalAlpha = 0.9; ctx.fillStyle = '#fff';
  for (let i = 0; i < 9; i++) {
    const a = (t * 2 + i * 0.7) % 1;
    ctx.globalAlpha = 1 - a;
    ctx.beginPath(); ctx.arc(fx - 60 * L.s + i * 15 * L.s, L.waterTop + 8 * L.s + a * 16 * L.s, (6 + a * 8) * L.s, 0, 7); ctx.fill();
  }
  ctx.restore();
}

/** Paints the static backdrop once per resize: jungle cliffs, waterfall, volcano, water, dock, lily pads, foliage. */
function paintBackdrop(ctx: CanvasRenderingContext2D, L: Layout) {
  const { w, h, s, waterTop } = L;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, waterTop);
  sky.addColorStop(0, '#3f8ff0'); sky.addColorStop(1, '#a8e6ff');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, waterTop + 10);
  // clouds
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 5; i++) { const x = rnd() * w, y = rnd() * waterTop * 0.4 + 10; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(x + k * 18 * s, y + Math.sin(k) * 5 * s, (12 + k % 2 * 6) * s, 0, 7); ctx.fill(); } }
  // volcano
  const vx = w * 0.72, vy = waterTop * 0.75;
  poly2(ctx, [vx - 150 * s, vy + 40 * s, vx - 30 * s, vy - 90 * s, vx + 30 * s, vy - 90 * s, vx + 160 * s, vy + 40 * s], '#7b5a8f');
  poly2(ctx, [vx - 30 * s, vy - 90 * s, vx + 30 * s, vy - 90 * s, vx + 10 * s, vy - 40 * s, vx - 20 * s, vy - 50 * s], '#5d3f72');
  ctx.strokeStyle = '#ff6a2a'; ctx.lineWidth = 5 * s; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(vx - 10 * s, vy - 88 * s); ctx.lineTo(vx - 30 * s, vy - 40 * s); ctx.lineTo(vx - 20 * s, vy - 5 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(vx + 15 * s, vy - 88 * s); ctx.lineTo(vx + 35 * s, vy - 30 * s); ctx.stroke();
  ctx.fillStyle = 'rgba(255,150,90,.6)'; ctx.beginPath(); ctx.arc(vx, vy - 100 * s, 18 * s, 0, 7); ctx.fill();
  // cliffs (faceted purple-grey rocks with green tops)
  const cliffBase = waterTop + 6 * s;
  for (let x = -40 * s; x < w + 60 * s; x += 70 * s) {
    const top = waterTop - (40 + rnd() * 70) * s;
    const c1 = ['#8d7fae', '#a393c4', '#76699a'][Math.floor(rnd() * 3)];
    poly2(ctx, [x, cliffBase, x + 10 * s, top + 10 * s, x + 45 * s, top, x + 85 * s, top + 18 * s, x + 90 * s, cliffBase], c1);
    poly2(ctx, [x + 45 * s, top, x + 85 * s, top + 18 * s, x + 60 * s, cliffBase], 'rgba(0,0,0,.12)');
    poly2(ctx, [x + 4 * s, top + 14 * s, x + 45 * s, top - 6 * s, x + 88 * s, top + 14 * s, x + 45 * s, top + 10 * s], '#4fb548');
  }
  // waterfall
  const wfx = L.portrait ? w * 0.7 : L.spots.waterfall.park[0] + 30 * s;
  const wtop = waterTop - 110 * s;
  const wg = ctx.createLinearGradient(wfx - 60 * s, 0, wfx + 60 * s, 0);
  wg.addColorStop(0, '#bff3ff'); wg.addColorStop(0.5, '#ffffff'); wg.addColorStop(1, '#9fe3fb');
  poly2(ctx, [wfx - 50 * s, wtop, wfx + 40 * s, wtop, wfx + 60 * s, waterTop + 10 * s, wfx - 70 * s, waterTop + 10 * s], wg);
  ctx.strokeStyle = 'rgba(90,190,230,.6)'; ctx.lineWidth = 3 * s;
  for (let i = 0; i < 7; i++) { const x = wfx - 45 * s + i * 13 * s; ctx.beginPath(); ctx.moveTo(x, wtop + 6 * s); ctx.lineTo(x + (i - 3) * 3 * s, waterTop); ctx.stroke(); }
  // water
  const wat = ctx.createLinearGradient(0, waterTop, 0, h);
  wat.addColorStop(0, '#62e3ec'); wat.addColorStop(0.45, '#25c4dc'); wat.addColorStop(1, '#0d93bd');
  ctx.fillStyle = wat;
  ctx.beginPath(); ctx.moveTo(0, waterTop + 14 * s);
  for (let x = 0; x <= w; x += 40 * s) ctx.lineTo(x, waterTop + (8 + Math.sin(x * 0.05) * 5) * s);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  // caustic facets
  for (let i = 0; i < 90; i++) {
    const x = rnd() * w, y = waterTop + 20 * s + rnd() * (h - waterTop);
    const r = (14 + rnd() * 30) * s;
    ctx.fillStyle = `rgba(255,255,255,${0.04 + rnd() * 0.07})`;
    poly2(ctx, [x, y - r * 0.4, x + r, y, x + r * 0.2, y + r * 0.45, x - r * 0.8, y + r * 0.1], ctx.fillStyle);
  }
  // lily pads around the lily spot
  const [lx, ly] = L.spots.lily.park;
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, d = (70 + rnd() * 120) * s;
    const x = Math.min(w - 20 * s, Math.max(20 * s, lx + Math.cos(a) * d)), y = Math.max(waterTop + 30 * s, ly + Math.sin(a) * d * 0.55);
    pad(ctx, x, y, (18 + rnd() * 14) * s, rnd() < 0.4);
  }
  for (let i = 0; i < 5; i++) pad(ctx, rnd() * w, waterTop + 40 * s + rnd() * (h - waterTop - 80 * s), (14 + rnd() * 10) * s, rnd() < 0.3);
  // dock (planks from the bottom-left corner toward the dock spot)
  const [dx, dy] = L.spots.dock.park;
  ctx.save();
  const dw = 120 * s;
  const ex = dx - 90 * s, ey = dy - 40 * s;
  const ang = Math.atan2(ey - h - 40 * s, ex + 60 * s);
  ctx.translate(-60 * s, h + 40 * s); ctx.rotate(ang);
  const len = Math.hypot(ex + 60 * s, ey - h - 40 * s);
  ctx.fillStyle = '#6b3f1d'; ctx.fillRect(0, -dw / 2 - 6 * s, len, dw + 12 * s);
  for (let x = 0; x < len; x += 22 * s) {
    ctx.fillStyle = x / (22 * s) % 2 ? '#b97a3f' : '#a86b34';
    ctx.fillRect(x, -dw / 2, 20 * s, dw);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x + 4 * s, -dw / 2 + 6 * s, 2 * s, 2 * s); ctx.fillRect(x + 4 * s, dw / 2 - 8 * s, 2 * s, 2 * s);
  }
  for (const py of [-dw / 2 - 8 * s, dw / 2 + 8 * s]) {
    ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.arc(len - 10 * s, py, 11 * s, 0, 7); ctx.fill();
    ctx.strokeStyle = '#e8d3a2'; ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.arc(len - 10 * s, py, 11 * s, 0.3, 2.8); ctx.stroke();
  }
  ctx.restore();
  // foliage frames
  leaves(ctx, 0, h, s, 1, rnd);
  leaves(ctx, w, h, s, -1, rnd);
  leaves(ctx, 0, waterTop + 30 * s, s * 0.8, 1, rnd);
  leaves(ctx, w, waterTop + 30 * s, s * 0.8, -1, rnd);
}

function poly2(ctx: CanvasRenderingContext2D, pts: number[], fill: string | CanvasGradient | CanvasPattern) {
  ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

function pad(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, lotus: boolean) {
  ctx.fillStyle = 'rgba(6,78,102,.25)'; ctx.beginPath(); ctx.ellipse(x + 3, y + 4, r, r * 0.5, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#5cc23f'; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.5, 0, 0.3, Math.PI * 2); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#3e8f2a'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - r * 0.7, y - r * 0.2); ctx.stroke();
  if (lotus) {
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i - 2.5) * 0.45;
      ctx.fillStyle = i % 2 ? '#ff8fc8' : '#ff5fa8';
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.25, y - r * 0.2 + Math.sin(a) * r * 0.25, r * 0.16, r * 0.38, a + Math.PI / 2, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x, y - r * 0.25, r * 0.1, 0, 7); ctx.fill();
  }
}

function leaves(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, dir: number, rnd: () => number) {
  const greens = ['#2f9e44', '#40c057', '#2b8a3e', '#69db7c'];
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + dir * (0.15 + i * 0.2) + (rnd() - 0.5) * 0.2;
    const len = (70 + rnd() * 70) * s;
    const ex = x + Math.cos(a) * len * dir * (dir < 0 ? -1 : 1), ey = y + Math.sin(a) * len;
    const nx = -Math.sin(a) * 18 * s, ny = Math.cos(a) * 18 * s;
    poly2(ctx, [x, y, (x + ex) / 2 + nx, (y + ey) / 2 + ny, ex, ey, (x + ex) / 2 - nx, (y + ey) / 2 - ny], greens[i % 4]);
  }
  // hibiscus
  const hx = x + dir * 30 * s, hy = y - 40 * s;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.fillStyle = '#ff4f9a'; ctx.beginPath(); ctx.ellipse(hx + Math.cos(a) * 10 * s, hy + Math.sin(a) * 10 * s, 10 * s, 7 * s, a, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(hx, hy, 4 * s, 0, 7); ctx.fill();
}
