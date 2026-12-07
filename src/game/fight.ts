// The reel-in fight. Deterministic for a given seed so it can be tuned by tests.
// Hold to reel (line comes in, tension rises); let go and tension falls while the fish takes line.
import { rodById, speciesById, type FightPattern, type SpeciesId } from './balance';

export interface FightConfig {
  species: SpeciesId;
  weight: number;
  rod: string;
  seed: number;
}

export type FightPhase = 'fight' | 'landed' | 'snapped' | 'escaped';

export interface FightState {
  t: number;
  /** 1 = far out, 0 = in the net. */
  distance: number;
  /** 0–1; the line snaps if it stays at 1. */
  tension: number;
  /** The fish tires as you keep pressure on it. */
  stamina: number;
  /** Current pull strength (for visuals). */
  pull: number;
  /** True while the fish is making a run: a cue to let go. */
  running: boolean;
  jumping: boolean;
  /** Heading of the fish in radians, for tow direction and wiggle. */
  heading: number;
  /** Big Pickle only: 0→1 around the pond. Landing needs a full lap. */
  lap: number;
  phase: FightPhase;
  overTime: number;
  netted: boolean;
}

interface Run { start: number; end: number; power: number; jump: boolean }

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Run schedules per fight pattern: [gap min, gap max, length min, length max, power, jumps]. */
const RUNS: Record<FightPattern, [number, number, number, number, number, boolean]> = {
  steady: [3.5, 5, 0.4, 0.6, 1.25, false],
  dart: [0.9, 1.6, 0.25, 0.4, 1.9, false],
  sustained: [3, 4.5, 1.4, 2, 1.6, false],
  dive: [2.2, 3.4, 0.9, 1.3, 2.6, false],
  zigzag: [0.7, 1.2, 0.25, 0.4, 2.0, false],
  jump: [2.2, 3.2, 0.7, 1.1, 2.3, true],
  surge: [3.2, 4.4, 1.5, 2.1, 2.4, false],
  lap: [2.6, 3.6, 1.0, 1.5, 2.2, true],
};
const BASE: Record<FightPattern, number> = {
  steady: 0.55, dart: 0.55, sustained: 0.85, dive: 0.7, zigzag: 0.7, jump: 0.7, surge: 0.8, lap: 0.9,
};
const LAP_SECONDS = 16;

export class Fight {
  readonly s: FightState;
  readonly species;
  readonly rod;
  private runs: Run[] = [];
  private rng: () => number;
  /** Effective strength: species strength, scaled by weight and by how far past the rod's capacity it is. */
  readonly strength: number;
  readonly overload: number;

  constructor(readonly cfg: FightConfig) {
    this.species = speciesById(cfg.species);
    this.rod = rodById(cfg.rod);
    this.rng = mulberry32(cfg.seed);
    const frac = (cfg.weight - this.species.min) / Math.max(0.001, this.species.max - this.species.min);
    this.overload = Math.max(1, cfg.weight / this.rod.capacity);
    this.strength = this.species.strength * (0.7 + 0.3 * frac) * Math.pow(this.overload, this.species.id === "big_pickle" ? 0.5 : 0.7);
    this.s = {
      t: 0, distance: 1, tension: 0.15, stamina: 1, pull: 0, running: false, jumping: false,
      heading: this.rng() * Math.PI * 2, lap: 0, phase: 'fight', overTime: 0, netted: false,
    };
    const [g0, g1, l0, l1, power, jump] = RUNS[this.species.fight];
    let t = 1 + this.rng() * 1.2;
    while (t < 240) {
      const len = l0 + (l1 - l0) * this.rng();
      this.runs.push({ start: t, end: t + len, power: power * (0.85 + 0.3 * this.rng()), jump: jump && this.rng() < 0.6 });
      t += len + g0 + (g1 - g0) * this.rng();
    }
  }

  /** True during the last stretch of the fight, when a friend's net can help. */
  get finalStretch(): boolean {
    return this.s.phase === 'fight' && this.s.distance < 0.4 && (this.species.fight !== 'lap' || this.s.lap >= 0.75);
  }

  /** A friend nets the fish: allowed once, during the final stretch. Lands it almost at once. */
  net(): boolean {
    if (!this.finalStretch || this.s.netted) return false;
    this.s.netted = true;
    return true;
  }

  step(dt: number, holding: boolean): FightState {
    const s = this.s;
    if (s.phase !== 'fight') return s;
    s.t += dt;
    const run = this.runs.find((r) => s.t >= r.start && s.t < r.end);
    s.running = !!run;
    s.jumping = !!run?.jump && (s.t - run.start) < 0.5;
    const pattern = this.species.fight;
    let shape = BASE[pattern];
    if (pattern === 'steady' || pattern === 'sustained') shape += 0.15 * Math.sin(s.t * 1.7);
    if (run) shape = Math.max(shape, run.power);
    if (run && pattern === 'zigzag') s.heading += dt * 9 * (Math.floor(run.start) % 2 ? 1 : -1);
    s.heading += dt * (run ? 2.2 : 0.5) * Math.sin(s.t * 0.9 + this.cfg.seed);
    const tired = 0.4 + 0.6 * s.stamina;
    s.pull = this.strength * shape * tired;

    const control = this.rod.control;
    const target = holding ? 0.18 + 0.36 * s.pull / control : 0.1 * s.pull / control;
    const rate = target > s.tension ? (holding ? 2.4 : 1.2) : 1.8;
    s.tension += (target - s.tension) * Math.min(1, rate * dt);
    s.tension = Math.max(0, Math.min(1.2, s.tension));

    if (holding) {
      const resist = Math.min(0.85, s.pull / (3.2 * this.rod.power));
      s.distance -= dt * 0.34 * this.rod.power * (1 - resist);
      s.stamina = Math.max(0, s.stamina - dt * 0.06 * (0.5 + s.tension) / Math.sqrt(this.strength));
    } else {
      s.distance += dt * 0.03 * s.pull;
      s.stamina = Math.min(1, s.stamina + dt * 0.006);
    }
    if (s.netted) s.distance -= dt * 0.8;
    if (pattern === 'lap') {
      s.lap = Math.min(1, s.lap + dt / LAP_SECONDS);
      if (s.lap < 1) s.distance = Math.max(s.distance, 0.32 * (1 - s.lap));
      s.heading = s.lap * Math.PI * 2;
    }
    // Gentle fish never run off; strong ones can if you give them too much line.
    s.distance = Math.min(this.species.strength < 1.6 ? 1 : 1.4, s.distance);

    s.overTime = s.tension >= 1 ? s.overTime + dt : Math.max(0, s.overTime - dt * 2);
    if (s.overTime > 0.35) s.phase = 'snapped';
    else if (s.distance >= 1.4) s.phase = 'escaped';
    else if (s.distance <= 0) { s.distance = 0; s.phase = 'landed'; }
    return s;
  }
}
