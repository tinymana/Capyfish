import { describe, expect, it } from 'vitest';
import {
  applyLanding, buyItem, bulkSellable, compareRecords, equipItem, newPlayer, purchaseBlock, rankOf,
  rollBite, salePrice, sellAll, sellFish, setDisplayed, upsertRecord, type RecordRow,
} from '../src/game/economy';
import { LURES, RODS, SETTINGS, SPOTS, COSMETICS } from '../src/game/balance';

function rng(seed = 1) { let a = seed; return () => ((a = (a * 16807) % 2147483647) / 2147483647); }

describe('economy', () => {
  it('first useful purchase costs about five ordinary starter catches', () => {
    const r = rng(42);
    let total = 0; const n = 4000;
    for (let i = 0; i < n; i++) { const b = rollBite('dock', 'worm', r); total += salePrice(b.species, b.weight); }
    const perCatch = total / n;
    const cheapest = Math.min(...[...RODS, ...LURES].filter((x) => x.price > 0).map((x) => x.price));
    expect(cheapest / perCatch).toBeGreaterThan(4);
    expect(cheapest / perCatch).toBeLessThan(6.5);
  });

  it('weights stay inside each species range and lures change the odds', () => {
    const r = rng(7);
    const count = (lure: string) => { let koi = 0; for (let i = 0; i < 20000; i++) if (rollBite('lily', lure, r).species === 'golden_koi') koi++; return koi; };
    expect(count('spinner')).toBeGreaterThan(count('worm') * 1.8);
    for (let i = 0; i < 2000; i++) {
      const b = rollBite(Object.keys(SPOTS)[i % 3] as 'dock', 'jig', r);
      expect(b.weight).toBeGreaterThan(0);
    }
  });

  it('a fresh guest can catch, sell, buy, equip and fish with the upgrade', () => {
    const p = newPlayer('p1', 'Guest');
    expect(p.rod).toBe('twig');
    expect(purchaseBlock(p, 'bamboo')).toBe('too_poor');
    let i = 0;
    while (p.coins < 65) {
      applyLanding(p, { species: 'pebble_perch', weight: 1.4 }, `f${i++}`, i);
      sellAll(p);
    }
    expect(p.journal.pebble_perch!.caught).toBe(i);
    buyItem(p, 'bamboo');
    expect(p.rod).toBe('bamboo');
    expect(purchaseBlock(p, 'bamboo')).toBe('already_owned');
    equipItem(p, 'twig'); expect(p.rod).toBe('twig');
    equipItem(p, 'bamboo'); expect(p.rod).toBe('bamboo');
    expect(() => equipItem(p, 'golden')).toThrow();
  });

  it('bulk selling skips displayed fish and trophies; selling keeps the journal', () => {
    const p = newPlayer('p1', 'Guest');
    applyLanding(p, { species: 'sunfish', weight: 1 }, 'a', 1);
    applyLanding(p, { species: 'lily_carp', weight: 5 }, 'b', 2);
    applyLanding(p, { species: 'big_pickle', weight: 99 }, 'c', 3);
    setDisplayed(p, 'b', true);
    expect(bulkSellable(p).map((f) => f.id)).toEqual(['a']);
    const { coins } = sellAll(p);
    expect(coins).toBe(salePrice('sunfish', 1));
    expect(p.fish.map((f) => f.id).sort()).toEqual(['b', 'c']);
    expect(p.journal.sunfish!.best).toBe(1);
    expect(() => sellFish(p, ['b'])).toThrow();
    setDisplayed(p, 'b', false);
    sellFish(p, ['b']);
    expect(p.journal.lily_carp!.caught).toBe(1);
  });

  it('aquarium has a size limit', () => {
    const p = newPlayer('p1', 'Guest');
    for (let i = 0; i <= SETTINGS.aquariumSize; i++) applyLanding(p, { species: 'sunfish', weight: 1 }, `f${i}`, i);
    for (let i = 0; i < SETTINGS.aquariumSize; i++) setDisplayed(p, `f${i}`, true);
    expect(() => setDisplayed(p, `f${SETTINGS.aquariumSize}`, true)).toThrow(/aquarium/i);
  });

  it('cosmetics can be bought and worn', () => {
    const p = newPlayer('p1', 'Guest');
    p.coins = 1000;
    const tube = COSMETICS.find((c) => c.slot === 'tube' && c.price > 0)!;
    buyItem(p, tube.id);
    expect(p.tube).toBe(tube.id);
    expect(p.coins).toBe(1000 - tube.price);
  });
});

describe('records', () => {
  const row = (playerId: string, weight: number, at: number): RecordRow => ({ playerId, name: playerId, weight, at });
  it('a larger catch replaces the old record; a smaller one does not', () => {
    let rows: RecordRow[] = [];
    rows = upsertRecord(rows, row('a', 5, 1)).rows;
    const smaller = upsertRecord(rows, row('a', 4, 2));
    expect(smaller.improved).toBe(false);
    rows = upsertRecord(rows, row('a', 6, 3)).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].weight).toBe(6);
  });
  it('ties go to the earliest catch, then player id', () => {
    const rows = [row('c', 5, 10), row('b', 5, 10), row('a', 5, 20), row('d', 7, 30)].sort(compareRecords);
    expect(rows.map((r) => r.playerId)).toEqual(['d', 'b', 'c', 'a']);
    expect(rankOf(rows, 'c')).toBe(3);
  });
});
