import { Fight } from '../src/game/fight';
import { SPECIES } from '../src/game/balance';
import type { SpeciesId } from '../src/game/balance';

export type Bot = 'hold' | 'smart';
export function simulate(species: SpeciesId, weight: number, rod: string, seed: number, bot: Bot, net = false) {
  const f = new Fight({ species, weight, rod, seed });
  let holding = true;
  const dt = 1 / 60;
  while (f.s.phase === 'fight' && f.s.t < 180) {
    if (bot === 'smart') {
      if (f.s.tension > 0.8 || (f.s.running && f.s.tension > 0.6)) holding = false;
      else if (f.s.tension < 0.5) holding = true;
    }
    if (net && f.finalStretch) f.net();
    f.step(dt, holding);
  }
  return { phase: f.s.phase, t: f.s.t };
}
export function stats(species: SpeciesId, frac: number, rod: string, bot: Bot, n = 200) {
  const s = SPECIES.find((x) => x.id === species)!;
  const w = s.min + (s.max - s.min) * frac;
  let landed = 0, time = 0, minT = 1e9;
  for (let i = 0; i < n; i++) {
    const r = simulate(species, w, rod, i * 7919 + 13, bot);
    if (r.phase === 'landed') { landed++; time += r.t; minT = Math.min(minT, r.t); }
  }
  return { landed: landed / n, avgT: landed ? time / landed : 0, minT };
}
