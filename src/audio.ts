// Little synthesized sound cues (no audio files). Muting is remembered.
let ctx: AudioContext | null = null;
let muted = localStorage.getItem('capyfish.muted') === '1';
let reelNode: { osc: OscillatorNode; gain: GainNode } | null = null;

function context(): AudioContext | null {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function ac(): AudioContext | null {
  return muted ? null : context();
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.15, slide = 0, delay = 0): void {
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(); const g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur: number, vol = 0.2, hp = 600): void {
  const a = ac(); if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate); const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = a.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination); src.start();
}

// ---------------------------------------------------------------- recorded sound effects
// ElevenLabs takes in public/audio/sfx (see scripts/import_sfx.py). Each sound has a few takes and
// the game picks a different one each time. Files load on demand after the first tap; until a sound
// has loaded, the little synth version above plays instead.

interface SfxEntry { files: string[]; loop?: boolean }
let manifest: Record<string, SfxEntry> | null = null;
let manifestLoading: Promise<void> | null = null;
const buffers = new Map<string, AudioBuffer>();
const loading = new Set<string>();
const lastTake = new Map<string, number>();
const SFX_BASE = `${import.meta.env.BASE_URL}audio/sfx/`;
const VOLUME: Record<string, number> = {
  cast: 0.6, plop: 0.75, bite: 0.85, reel: 0.4, tension: 0.45, snap: 0.85, splash_small: 0.55, splash_big: 0.75,
  fish_jump: 0.55, land: 0.75, coins: 0.75, buy: 0.65, paddle: 0.4, net: 0.75, pickle_wake: 0.95, pickle_roar: 0.85,
  capy_squeak: 0.6, cheer: 0.55, ui_tap: 0.35, ui_open: 0.4, error: 0.45, record: 0.75, amb_pond: 0.075,
};
/** Loaded straight after the first tap so the first cast already sounds right. */
const EARLY = ['ui_tap', 'cast', 'plop', 'bite', 'reel', 'splash_small', 'land', 'coins', 'snap', 'splash_big', 'amb_pond'];

function loadManifest(): Promise<void> {
  manifestLoading ??= fetch(`${SFX_BASE}manifest.json`).then((r) => r.json()).then((m) => { manifest = m; }).catch(() => {});
  return manifestLoading;
}

function loadKey(key: string) {
  const a = ctx;
  if (!a || !manifest?.[key] || loading.has(key)) return;
  loading.add(key);
  for (const f of manifest[key].files) {
    fetch(SFX_BASE + f).then((r) => r.arrayBuffer()).then((b) => a.decodeAudioData(b)).then((buf) => buffers.set(f, buf)).catch(() => {});
  }
}

export function preloadSfx() {
  if (!context()) return;
  void loadManifest().then(() => EARLY.forEach(loadKey));
}

/** Plays a take of a recorded sound. Returns false if none has loaded yet (so the caller can fall back). */
function play(key: string, opts: { vol?: number; rate?: number; max?: number; delay?: number } = {}): boolean {
  if (muted) return true;
  const a = context();
  const e = manifest?.[key];
  if (!a || !e) { void loadManifest().then(() => loadKey(key)); return false; }
  loadKey(key);
  const ready = e.files.map((f, i) => [f, i] as const).filter(([f]) => buffers.has(f));
  if (!ready.length) return false;
  let pick = ready[Math.floor(Math.random() * ready.length)];
  if (ready.length > 1 && pick[1] === lastTake.get(key)) pick = ready[(ready.indexOf(pick) + 1) % ready.length];
  lastTake.set(key, pick[1]);
  const src = a.createBufferSource();
  src.buffer = buffers.get(pick[0])!;
  src.playbackRate.value = opts.rate ?? 0.96 + Math.random() * 0.08;
  const g = a.createGain();
  const t = a.currentTime + (opts.delay ?? 0);
  const vol = (opts.vol ?? 1) * (VOLUME[key] ?? 0.7);
  g.gain.setValueAtTime(vol, t);
  if (opts.max) { g.gain.setValueAtTime(vol, t + Math.max(0, opts.max - 0.25)); g.gain.linearRampToValueAtTime(0.0001, t + opts.max); }
  src.connect(g).connect(a.destination);
  src.start(t);
  if (opts.max) src.stop(t + opts.max + 0.05);
  return true;
}

/** A looping recorded sound (reel, pond ambience) that can be turned up, down and off. */
class Loop {
  private src: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  /** lowpass: soften hissy loops (the pond ambience has a loud waterfall rush in it). */
  constructor(private key: string, private lowpass = 0) {}
  set(on: boolean, vol = 1, rate = 1): boolean {
    const a = on && !muted ? context() : null;
    if (!a) { this.stop(); return true; }
    const file = manifest?.[this.key]?.files.find((f) => buffers.has(f));
    if (!file) { void loadManifest().then(() => loadKey(this.key)); return false; }
    if (!this.src) {
      this.src = a.createBufferSource();
      this.src.buffer = buffers.get(file)!;
      this.src.loop = true;
      this.gain = a.createGain();
      this.gain.gain.value = 0;
      if (this.lowpass) {
        const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = this.lowpass; f.Q.value = 0.5;
        this.src.connect(f).connect(this.gain).connect(a.destination);
      } else this.src.connect(this.gain).connect(a.destination);
      this.src.start(0, Math.random() * this.src.buffer.duration);
    }
    this.gain!.gain.setTargetAtTime(vol * (VOLUME[this.key] ?? 0.5), a.currentTime, 0.08);
    this.src.playbackRate.setTargetAtTime(rate, a.currentTime, 0.1);
    return true;
  }
  stop() {
    if (!this.src) return;
    const a = ctx!;
    this.gain!.gain.setTargetAtTime(0, a.currentTime, 0.06);
    this.src.stop(a.currentTime + 0.3);
    this.src = null; this.gain = null;
  }
}
const reelLoop = new Loop('reel');
const ambLoop = new Loop('amb_pond', 2200);
let lastCreak = 0;

export const sfx = {
  tap: () => { if (!play('ui_tap')) tone(660, 0.06, 'triangle', 0.08); },
  open: () => { if (!play('ui_open')) tone(520, 0.12, 'sine', 0.06, 300); },
  error: () => { if (!play('error')) tone(300, 0.15, 'sine', 0.1, -80); },
  cast: () => { if (!play('cast')) tone(900, 0.25, 'sine', 0.08, -500); },
  plop: () => { if (!play('plop')) { tone(320, 0.12, 'sine', 0.2, -200); noise(0.12, 0.08, 1200); } },
  bite: () => { if (!play('bite')) { tone(880, 0.1, 'square', 0.1); tone(1175, 0.16, 'square', 0.1, 0, 0.11); } },
  splash: () => { if (!play('splash_small')) noise(0.5, 0.25, 400); },
  bigSplash: () => { if (!play('splash_big')) noise(0.8, 0.3, 300); },
  jump: () => { play('fish_jump', { max: 1.6 }); },
  snap: () => {
    if (!play('snap')) { tone(1400, 0.08, 'sawtooth', 0.12, -1000); noise(0.6, 0.25, 300); return; }
    play('splash_big', { delay: 0.25, vol: 0.8 });
  },
  land: () => { if (!play('land')) noise(0.4, 0.2, 500); },
  coin: () => { if (!play('coins', { max: 1.6 })) { tone(988, 0.08, 'square', 0.08); tone(1319, 0.16, 'square', 0.08, 0, 0.08); } },
  buy: () => { if (!play('buy')) sfx.coin(); },
  fanfare: () => { if (!play('record')) [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, 0, i * 0.1)); },
  squeak: () => { play('capy_squeak', { max: 1 }); },
  cheer: () => { play('cheer', { max: 2.5 }); },
  paddle: () => { play('paddle', { max: 1.8 }); },
  net: () => { play('net', { max: 1.5 }); },
  pickle: () => { if (!play('pickle_wake', { max: 6 })) { tone(110, 1.2, 'sawtooth', 0.12, 40); tone(82, 1.2, 'sine', 0.2, 30, 0.1); } },
  pickleRoar: () => { play('pickle_roar'); },
  emote: (e?: string) => { if (e === '🎉' || e === '🙌' || e === '👏') { if (!play('cheer', { max: 2, vol: 0.7 })) tone(1040, 0.12, 'sine', 0.1, 300); } else if (!play('capy_squeak', { max: 1 })) tone(1040, 0.12, 'sine', 0.1, 300); },
  /** Line creak while it's close to snapping (spaced out so it doesn't stack). */
  creak: () => {
    const now = performance.now();
    if (now - lastCreak < 1400) return;
    lastCreak = now;
    play('tension', { max: 1.3, rate: 0.95 + Math.random() * 0.15 });
  },
  reel(on: boolean, tension = 0) {
    if (reelLoop.set(on, 0.8 + tension * 0.4, 0.85 + tension * 0.35)) { if (reelNode) synthReel(false); return; }
    synthReel(on, tension);
  },
  ambience(on: boolean) { ambLoop.set(on); },
};

function synthReel(on: boolean, tension = 0) {
  const a = on ? ac() : null;
  if (!a) { if (reelNode) { reelNode.gain.gain.value = 0; reelNode.osc.stop(); reelNode = null; } return; }
  if (!reelNode) {
    const osc = a.createOscillator(); const gain = a.createGain();
    osc.type = 'square'; gain.gain.value = 0; osc.connect(gain).connect(a.destination); osc.start();
    reelNode = { osc, gain };
  }
  reelNode.osc.frequency.value = 40 + tension * 70;
  reelNode.gain.gain.value = 0.025;
}

export const isMuted = () => muted;
export function setMuted(m: boolean): void {
  muted = m;
  localStorage.setItem('capyfish.muted', m ? '1' : '0');
  if (m) { sfx.reel(false); sfx.ambience(false); }
}

// ---------------------------------------------------------------- music
// The Capy Fish theme. Browsers only allow sound after a tap, so it starts on the first touch.
// It plays through Web Audio so the volume can change on iPhone too (iOS ignores <audio>.volume).

let musicOn = localStorage.getItem('capyfish.music') !== '0';
let track: HTMLAudioElement | null = null;
let musicGain: GainNode | null = null;
let level = 0.55;

function ensureTrack(): boolean {
  if (track) return true;
  const a = context();
  if (!a) return false;
  track = new Audio(`${import.meta.env.BASE_URL}audio/capy-fish.mp3`);
  track.loop = true;
  track.preload = 'auto';
  track.crossOrigin = 'anonymous';
  musicGain = a.createGain();
  musicGain.gain.value = level;
  a.createMediaElementSource(track).connect(musicGain).connect(a.destination);
  return true;
}

export const music = {
  get on() { return musicOn; },
  /** Call from any user gesture: starts the theme if music is on. */
  kick() {
    if (!musicOn || document.hidden || !ensureTrack()) return;
    if (track!.paused) void track!.play().catch(() => {});
  },
  /** Loud on the title and in menus, quieter while fishing. */
  setLevel(v: number) {
    level = v;
    const a = ctx;
    if (musicGain && a) musicGain.gain.setTargetAtTime(v, a.currentTime, 0.4);
  },
  set(on: boolean) {
    musicOn = on;
    localStorage.setItem('capyfish.music', on ? '1' : '0');
    if (on) this.kick(); else track?.pause();
  },
};

for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, () => { music.kick(); preloadSfx(); }, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) track?.pause();
  else music.kick();
});
