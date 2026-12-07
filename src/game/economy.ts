// Pure game rules shared by Offline Practice and mirrored by the Supabase functions.
// Nothing here touches the DOM, storage or the network, so it is all unit-tested.
import {
  COSMETICS, LURES, PONDS, RODS, SETTINGS, SPECIES, STARTER,
  lureById, shopItem, speciesById,
  type CosmeticSlot, type PondId, type SpeciesId, type SpotId,
} from './balance';

export type Rng = () => number;

export interface Snapshot {
  id: string;
  weight: number;
  at: number;
  landedBy: string;
  helper?: string;
  solo: boolean;
  members: { name: string; tube: string; shirt: string; hat: string; friend?: string }[];
}

export interface FishItem {
  id: string;
  species: SpeciesId;
  /** Full precision pounds. Display with formatWeight. */
  weight: number;
  caughtAt: number;
  place: 'livewell' | 'aquarium';
  trophy: boolean;
  value: number;
  snapshot?: Snapshot;
}

export interface JournalEntry {
  caught: number;
  best: number;
  firstAt: number;
  assists: number;
}

export interface PlayerState {
  id: string;
  name: string;
  coins: number;
  rod: string;
  lure: string;
  tube: string;
  shirt: string;
  hat: string;
  friend: string;
  owned: string[];
  fish: FishItem[];
  journal: Partial<Record<SpeciesId, JournalEntry>>;
}

export interface BiteRoll { species: SpeciesId; weight: number }

export function newPlayer(id: string, name: string): PlayerState {
  return {
    id, name, coins: SETTINGS.startCoins,
    rod: STARTER.rod, lure: STARTER.lure, tube: STARTER.tube, shirt: STARTER.shirt, hat: STARTER.hat, friend: STARTER.friend,
    owned: [STARTER.rod, STARTER.lure, STARTER.tube, STARTER.shirt, STARTER.hat, STARTER.friend],
    fish: [], journal: {},
  };
}

/** Bite odds at a spot with a lure, as [species, weight] pairs (unnormalised). */
export function biteOdds(spot: SpotId, lureId: string, pond: PondId = 'tropical'): [SpeciesId, number][] {
  const lure = lureById(lureId);
  const out: [SpeciesId, number][] = [];
  for (const [sp, base] of Object.entries(PONDS[pond].spots[spot].odds) as [SpeciesId, number][]) {
    const w = base * (lure.species[sp] ?? 1) * (lure.spots[spot] ?? 1);
    if (w > 0) out.push([sp, w]);
  }
  return out;
}

export function rollSpecies(spot: SpotId, lureId: string, rng: Rng, pond: PondId = 'tropical'): SpeciesId {
  const odds = biteOdds(spot, lureId, pond);
  const total = odds.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [sp, w] of odds) { r -= w; if (r < 0) return sp; }
  return odds[odds.length - 1][0];
}

export function rollWeight(species: SpeciesId, lureId: string, rng: Rng): number {
  const s = speciesById(species);
  const skew = lureById(lureId).skew ?? SETTINGS.skew;
  return s.min + (s.max - s.min) * Math.pow(rng(), skew);
}

/** Rolls a bite at cast time. `pickle` forces a Big Pickle encounter. */
export function rollBite(spot: SpotId, lureId: string, rng: Rng, pickle = false, pond: PondId = 'tropical'): BiteRoll {
  const species: SpeciesId = pickle ? 'big_pickle' : rollSpecies(spot, lureId, rng, pond);
  return { species, weight: rollWeight(species, lureId, rng) };
}

export function soloPickleChance(lureId: string): number {
  return SETTINGS.soloPickle * (lureById(lureId).pickle ?? 1);
}

export function salePrice(species: SpeciesId, weight: number): number {
  const s = speciesById(species);
  return Math.round(s.base + s.perLb * weight);
}

/** The quickest a real fight can plausibly take. The server rejects landings faster than half this. */
export function minFightSeconds(species: SpeciesId, weight: number): number {
  const s = speciesById(species);
  const frac = (weight - s.min) / Math.max(0.001, s.max - s.min);
  return s.id === 'big_pickle' ? 12 : 1.2 + s.strength * 0.5 * (0.6 + 0.4 * frac);
}

export function formatWeight(lb: number): string {
  return `${lb.toFixed(2)} lb`;
}

export const isTrophy = (species: SpeciesId) => speciesById(species).rarity === 'legendary';

export interface LandResult {
  fish: FishItem;
  personalBest: boolean;
  firstCatch: boolean;
  previousBest: number;
}

/** Applies a landed fish to the player's livewell and journal. Mutates and returns details. */
export function applyLanding(p: PlayerState, roll: BiteRoll, id: string, at: number, snapshot?: Snapshot): LandResult {
  const prev = p.journal[roll.species];
  const fish: FishItem = {
    id, species: roll.species, weight: roll.weight, caughtAt: at, place: 'livewell',
    trophy: isTrophy(roll.species), value: salePrice(roll.species, roll.weight), snapshot,
  };
  p.fish.push(fish);
  const entry: JournalEntry = prev ? { ...prev } : { caught: 0, best: 0, firstAt: at, assists: 0 };
  entry.caught += 1;
  const personalBest = roll.weight > entry.best;
  const previousBest = entry.best;
  if (personalBest) entry.best = roll.weight;
  p.journal[roll.species] = entry;
  return { fish, personalBest, firstCatch: !prev || prev.caught === 0, previousBest };
}

export function applyAssist(p: PlayerState, species: SpeciesId, at: number): void {
  const prev = p.journal[species];
  p.journal[species] = prev ? { ...prev, assists: prev.assists + 1 } : { caught: 0, best: 0, firstAt: at, assists: 1 };
}

export const livewell = (p: PlayerState) => p.fish.filter((f) => f.place === 'livewell');
export const aquarium = (p: PlayerState) => p.fish.filter((f) => f.place === 'aquarium');

/** Fish that "Sell all" will sell: ordinary livewell fish (never displayed fish or trophies). */
export const bulkSellable = (p: PlayerState) => livewell(p).filter((f) => !f.trophy);

export type OpError =
  | 'not_found' | 'not_owned' | 'too_poor' | 'already_owned' | 'aquarium_full' | 'displayed'
  | 'nothing_to_sell' | 'unknown_item' | 'livewell_full';

export const ERROR_TEXT: Record<OpError, string> = {
  not_found: 'That fish swam off. Try again.',
  not_owned: "You don't own that yet.",
  too_poor: 'Not enough coins yet.',
  already_owned: 'Already yours!',
  aquarium_full: `The aquarium holds ${SETTINGS.aquariumSize} fish. Move one back to the livewell first.`,
  displayed: 'Take it out of the aquarium before selling it.',
  nothing_to_sell: 'No ordinary fish in the livewell to sell.',
  unknown_item: 'That item is not in the shop.',
  livewell_full: 'Your livewell is full. Sell or display some fish first.',
};

export class GameError extends Error {
  constructor(public code: OpError) { super(ERROR_TEXT[code] ?? code); }
}

export function sellFish(p: PlayerState, ids: string[]): { sold: FishItem[]; coins: number } {
  const sold: FishItem[] = [];
  for (const id of ids) {
    const f = p.fish.find((x) => x.id === id);
    if (!f) throw new GameError('not_found');
    if (f.place === 'aquarium') throw new GameError('displayed');
    sold.push(f);
  }
  const coins = sold.reduce((a, f) => a + f.value, 0);
  p.fish = p.fish.filter((f) => !sold.includes(f));
  p.coins += coins;
  return { sold, coins };
}

export function sellAll(p: PlayerState): { sold: FishItem[]; coins: number } {
  const ids = bulkSellable(p).map((f) => f.id);
  if (!ids.length) throw new GameError('nothing_to_sell');
  return sellFish(p, ids);
}

export function setDisplayed(p: PlayerState, id: string, displayed: boolean): FishItem {
  const f = p.fish.find((x) => x.id === id);
  if (!f) throw new GameError('not_found');
  if (displayed && f.place !== 'aquarium' && aquarium(p).length >= SETTINGS.aquariumSize) throw new GameError('aquarium_full');
  f.place = displayed ? 'aquarium' : 'livewell';
  return f;
}

/** Why an item can't be bought right now, or null when it can. */
export function purchaseBlock(p: PlayerState, itemId: string): OpError | null {
  const item = shopItem(itemId);
  if (!item) return 'unknown_item';
  if (p.owned.includes(itemId)) return 'already_owned';
  if (p.coins < item.price) return 'too_poor';
  return null;
}

export function buyItem(p: PlayerState, itemId: string): void {
  const block = purchaseBlock(p, itemId);
  if (block) throw new GameError(block);
  p.coins -= shopItem(itemId)!.price;
  p.owned.push(itemId);
  equipItem(p, itemId);
}

export function equipItem(p: PlayerState, itemId: string): void {
  const item = shopItem(itemId);
  if (!item) throw new GameError('unknown_item');
  if (!p.owned.includes(itemId)) throw new GameError('not_owned');
  const slot: 'rod' | 'lure' | CosmeticSlot = item.kind;
  p[slot] = itemId;
}

// ---- Records ----

export interface RecordRow { playerId: string; name: string; weight: number; at: number }

/** Heaviest first; ties go to the earliest catch, then a stable player id. */
export function compareRecords(a: RecordRow, b: RecordRow): number {
  return b.weight - a.weight || a.at - b.at || (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0);
}

/** Keeps one record per player per species: a heavier catch replaces the old one. */
export function upsertRecord(rows: RecordRow[], row: RecordRow): { rows: RecordRow[]; improved: boolean } {
  const i = rows.findIndex((r) => r.playerId === row.playerId);
  if (i >= 0 && rows[i].weight >= row.weight) return { rows, improved: false };
  const next = i >= 0 ? rows.map((r, j) => (j === i ? row : r)) : [...rows, row];
  next.sort(compareRecords);
  return { rows: next, improved: true };
}

export function rankOf(rows: RecordRow[], playerId: string): number | null {
  const sorted = [...rows].sort(compareRecords);
  const i = sorted.findIndex((r) => r.playerId === playerId);
  return i < 0 ? null : i + 1;
}

// Handy for UI lists.
export const ALL_SHOP_ITEMS = [...RODS.map((r) => r.id), ...LURES.map((l) => l.id), ...COSMETICS.map((c) => c.id)];
export const SPECIES_IDS = SPECIES.map((s) => s.id);

/** Fills in anything an older save is missing (e.g. the friend slot added in 0.2). */
export function upgradeSave(p: PlayerState): PlayerState {
  if (!p.friend) p.friend = STARTER.friend;
  if (!p.owned.includes(STARTER.friend)) p.owned.push(STARTER.friend);
  if (p.hat === 'hat_pickle') p.hat = 'hat_pixel';
  p.owned = p.owned.map((id) => (id === 'hat_pickle' ? 'hat_pixel' : id));
  return p;
}

/** Different species caught so far (the Moonlight Lagoon opens at SETTINGS.lagoonUnlock). */
export const speciesCaught = (p: PlayerState) => Object.values(p.journal).filter((j) => (j?.caught ?? 0) > 0).length;
export const lagoonOpen = (p: PlayerState) => speciesCaught(p) >= SETTINGS.lagoonUnlock;
