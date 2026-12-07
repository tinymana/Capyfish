import { describe, expect, it } from 'vitest';
import { simulate, stats } from './fightsim';
import { SPECIES } from '../src/game/balance';
import { minFightSeconds } from '../src/game/economy';

describe('fight tuning', () => {
  it('starter dock fish are forgiving: just hold to land them', () => {
    for (const sp of ['sunfish', 'pebble_perch'] as const) for (const frac of [0, 0.5, 1]) {
      const r = stats(sp, frac, 'twig', 'hold', 100);
      expect(r.landed).toBe(1);
      expect(r.avgT).toBeLessThan(8);
    }
  });

  it('heavy fish need timing: holding the whole time snaps the line', () => {
    expect(stats('mud_catfish', 0.5, 'twig', 'hold', 60).landed).toBe(0);
    expect(stats('mud_catfish', 0.5, 'bamboo', 'smart', 60).landed).toBeGreaterThan(0.8);
    expect(stats('splash_bass', 0.5, 'bamboo', 'hold', 60).landed).toBe(0);
  });

  it('better rods make bigger fish attainable', () => {
    expect(stats('golden_koi', 0.9, 'bamboo', 'smart', 60).landed).toBeLessThan(0.2);
    expect(stats('golden_koi', 0.9, 'fiberglass', 'smart', 60).landed).toBeGreaterThan(0.9);
    expect(stats('big_pickle', 0.9, 'fiberglass', 'smart', 40).landed).toBe(0);
    expect(stats('big_pickle', 0.9, 'golden', 'smart', 40).landed).toBeGreaterThan(0.9);
  });

  it('Big Pickle takes a full lap before it can be landed', () => {
    const r = simulate('big_pickle', 80, 'golden', 1, 'smart');
    expect(r.phase).toBe('landed');
    expect(r.t).toBeGreaterThanOrEqual(16);
  });

  it('real landings, even with a net, are never faster than the server allows', () => {
    for (const s of SPECIES) for (const rod of ['twig', 'bamboo', 'fiberglass', 'golden']) for (const frac of [0, 0.5, 1]) {
      const w = s.min + (s.max - s.min) * frac;
      for (let seed = 1; seed < 15; seed++) {
        const r = simulate(s.id, w, rod, seed, 'smart', true);
        if (r.phase === 'landed') expect(r.t).toBeGreaterThanOrEqual(minFightSeconds(s.id, w) * 0.5);
      }
    }
  });
});
