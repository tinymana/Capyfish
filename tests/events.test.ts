import { describe, expect, it } from 'vitest';
import { DAILY, PONDS, SETTINGS, SPECIES } from '../src/game/balance';
import { dailyPicks, dailyProgress, dayNumber, tournamentPrize, tournamentSpecies, weekEnd, weekNumber, weekStart, type CatchLog } from '../src/game/events';
import { applyLanding, lagoonOpen, newPlayer, rollBite } from '../src/game/economy';

describe('daily challenges', () => {
  it('picks three different challenges, the same all day', () => {
    for (let day = 19000; day < 19400; day++) {
      const p = dailyPicks(day);
      expect(new Set(p).size).toBe(3);
      p.forEach((i) => expect(DAILY[i]).toBeTruthy());
      expect(dailyPicks(day)).toEqual(p);
    }
    const a = dayNumber(Date.UTC(2026, 11, 7, 0, 1)), b = dayNumber(Date.UTC(2026, 11, 7, 23, 59));
    expect(a).toBe(b);
  });
  it('counts progress from today’s catches', () => {
    const c = (species: CatchLog['species'], weight: number, spot: CatchLog['spot'] = 'dock', pond: CatchLog['pond'] = 'tropical'): CatchLog => ({ species, weight, spot, pond, at: 0 });
    const log = [c('sunfish', 1), c('lily_carp', 7, 'lily'), c('sunfish', 1.2), c('glow_guppy', 0.8, 'dock', 'lagoon')];
    const by = (id: string) => DAILY.find((d) => d.id === id)!;
    expect(dailyProgress(by('catch5'), log)).toBe(4);
    expect(dailyProgress(by('dock3'), log)).toBe(2); // the lagoon's Moon Dock doesn't count
    expect(dailyProgress(by('sun2'), log)).toBe(2);
    expect(dailyProgress(by('big5'), log)).toBe(1);
    expect(dailyProgress(by('variety3'), log)).toBe(3);
    expect(dailyProgress(by('lagoon'), log)).toBe(1);
    expect(dailyProgress(by('assist'), log, 2)).toBe(2);
  });
});

describe('weekly tournament', () => {
  it('weeks run Monday 00:00 to Monday 00:00 UTC', () => {
    const mon = Date.UTC(2026, 11, 7); // a Monday
    const w = weekNumber(dayNumber(mon));
    expect(weekStart(w)).toBe(mon);
    expect(weekEnd(w)).toBe(mon + 7 * 86_400_000);
    expect(weekNumber(dayNumber(mon - 1))).toBe(w - 1);
    expect(weekNumber(dayNumber(mon + 7 * 86_400_000 - 1))).toBe(w);
  });
  it('rotates through catchable species and pays the top ten', () => {
    for (let w = 2900; w < 2920; w++) expect(SPECIES.find((s) => s.id === tournamentSpecies(w))!.rarity).not.toBe('legendary');
    expect([1, 2, 3, 4, 10, 11, null].map(tournamentPrize)).toEqual([600, 400, 250, 100, 100, 0, 0]);
  });
});

describe('Moonlight Lagoon', () => {
  it('opens after catching enough different species, and has its own fish', () => {
    const p = newPlayer('p', 'P');
    const kinds = ['sunfish', 'pebble_perch', 'lily_carp', 'mud_catfish', 'splash_bass'] as const;
    kinds.forEach((sp, i) => { expect(lagoonOpen(p)).toBe(false); applyLanding(p, { species: sp, weight: 2 }, `f${i}`, i); });
    expect(SETTINGS.lagoonUnlock).toBe(5);
    expect(lagoonOpen(p)).toBe(true);
    let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 500; i++) {
      const b = rollBite((['dock', 'lily', 'waterfall'] as const)[i % 3], 'worm', r, false, 'lagoon');
      expect(SPECIES.find((x) => x.id === b.species)!.pond).toBe('lagoon');
    }
    for (const pond of Object.values(PONDS)) for (const spot of Object.values(pond.spots)) expect(Object.keys(spot.odds).length).toBeGreaterThan(2);
  });
});
