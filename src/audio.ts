// Little synthesized sound cues (no audio files). Muting is remembered.
let ctx: AudioContext | null = null;
let muted = localStorage.getItem('capyfish.muted') === '1';
let reelNode: { osc: OscillatorNode; gain: GainNode } | null = null;

function ac(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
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

export const sfx = {
  tap: () => tone(660, 0.06, 'triangle', 0.08),
  cast: () => { tone(900, 0.25, 'sine', 0.08, -500); },
  plop: () => { tone(320, 0.12, 'sine', 0.2, -200); noise(0.12, 0.08, 1200); },
  bite: () => { tone(880, 0.1, 'square', 0.1); tone(1175, 0.16, 'square', 0.1, 0, 0.11); },
  splash: () => noise(0.5, 0.25, 400),
  snap: () => { tone(1400, 0.08, 'sawtooth', 0.12, -1000); noise(0.6, 0.25, 300); },
  coin: () => { tone(988, 0.08, 'square', 0.08); tone(1319, 0.16, 'square', 0.08, 0, 0.08); },
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, 0, i * 0.1)),
  pickle: () => { tone(110, 1.2, 'sawtooth', 0.12, 40); tone(82, 1.2, 'sine', 0.2, 30, 0.1); },
  emote: () => tone(1040, 0.12, 'sine', 0.1, 300),
  reel(on: boolean, tension = 0) {
    const a = on ? ac() : null;
    if (!a) { if (reelNode) { reelNode.gain.gain.value = 0; reelNode.osc.stop(); reelNode = null; } return; }
    if (!reelNode) {
      const osc = a.createOscillator(); const gain = a.createGain();
      osc.type = 'square'; gain.gain.value = 0; osc.connect(gain).connect(a.destination); osc.start();
      reelNode = { osc, gain };
    }
    reelNode.osc.frequency.value = 40 + tension * 70;
    reelNode.gain.gain.value = 0.025;
  },
};

export const isMuted = () => muted;
export function setMuted(m: boolean): void {
  muted = m;
  localStorage.setItem('capyfish.muted', m ? '1' : '0');
  if (m) sfx.reel(false);
}
