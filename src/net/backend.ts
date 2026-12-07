// Two ways to save: Offline Practice (this device only) and Online (Supabase, server decides everything).
// The game talks to whichever one is active through the same Backend interface.
import { DAILY, SPECIES, type DailyChallenge, type PondId, type SpeciesId, type SpotId } from '../game/balance';
import { dailyPicks, dailyProgress, dayNumber, type CatchLog } from '../game/events';
import {
  applyLanding, buyItem, equipItem, ERROR_TEXT, GameError, newPlayer, rollBite, sellAll, sellFish, setDisplayed,
  soloPickleChance, livewell, upgradeSave, lagoonOpen, type FishItem, type PlayerState, type Snapshot,
} from '../game/economy';
import { SETTINGS } from '../game/balance';
import { uuid } from '../game/ids';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface CastInfo {
  biteId: string;
  species: SpeciesId;
  weight: number;
  seed: number;
  rod: string;
  pickle: boolean;
  wake?: { id: string; state: 'wake'; expiresAt: number } | null;
}

export interface LandInfo {
  outcome: 'landed' | 'snapped' | 'expired';
  fish?: FishItem;
  personalBest?: boolean;
  firstCatch?: boolean;
  previousBest?: number;
  recordImproved?: boolean;
  rank?: number | null;
  helperName?: string | null;
}

export interface RecordsView {
  species: SpeciesId;
  top: { rank: number; name: string; weight: number; at: number; me: boolean }[];
  me: { weight: number; rank: number } | null;
}

export interface DailyView {
  day: number;
  challenges: (DailyChallenge & { idx: number; progress: number; done: boolean; claimed: boolean })[];
}

export interface TournamentView {
  week: number;
  species: SpeciesId;
  endsAt: number;
  top: { rank: number; name: string; weight: number; me: boolean }[];
  me: { weight: number; rank: number } | null;
  last: { week: number; species: SpeciesId; rank: number | null; prize: number; claimed: boolean } | null;
}

export interface Backend {
  readonly mode: 'online' | 'offline';
  state: PlayerState;
  subscribe(cb: () => void): void;
  setName(name: string): Promise<void>;
  cast(spot: SpotId, room?: string | null, pond?: PondId): Promise<CastInfo>;
  daily(): Promise<DailyView>;
  claimDaily(idx: number): Promise<{ coins: number }>;
  tournament(): Promise<TournamentView | null>;
  claimTournament(): Promise<{ coins: number }>;
  land(biteId: string, outcome: 'landed' | 'snapped'): Promise<LandInfo>;
  net(biteId: string): Promise<{ ok: boolean; reason?: string }>;
  sell(ids: string[] | null): Promise<{ coins: number; count: number }>;
  display(fishId: string, on: boolean): Promise<void>;
  buy(item: string): Promise<void>;
  equip(item: string): Promise<void>;
  records(species: SpeciesId): Promise<RecordsView | null>;
}

const EXTRA_ERRORS: Record<string, string> = {
  not_signed_in: 'Not signed in to the online pond.',
  no_profile: 'No online profile yet.',
  room_not_found: 'No pond with that code. Check the letters and try again.',
  room_expired: 'That pond has closed. Ask your friend to make a new one.',
  room_full: 'That pond is full: eight capybaras already!',
  not_in_room: 'You left the pond. Rejoin to keep fishing together.',
  too_fast: 'That fish needs a proper fight.',
  bite_closed: 'That bite is over. Cast again!',
  bad_name: 'Names are 2 to 16 letters, numbers or spaces.',
  bad_spot: 'Pick a fishing spot.',
  pond_locked: 'Catch more kinds of fish to open the Moonlight Lagoon.',
  not_done: 'Finish the challenge first!',
  claimed: 'Already collected.',
  no_prize: 'No prize this time. Better luck this week!',
  not_your_bite: 'That fish is on someone else’s line.',
  try_again: 'Busy pond! Try again.',
  network: 'Connection hiccup. Trying again…',
};

export class BackendError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? ERROR_TEXT[code as keyof typeof ERROR_TEXT] ?? EXTRA_ERRORS[code] ?? 'Something went wrong. Try again.');
  }
}

abstract class Base {
  protected listeners: (() => void)[] = [];
  subscribe(cb: () => void) { this.listeners.push(cb); }
  protected emit() { for (const l of this.listeners) l(); }
}

// ---------------------------------------------------------------- Offline Practice

interface OfflineSave {
  v: 1; player: PlayerState; bite: (CastInfo & { at: number; spot: SpotId; pond: PondId }) | null; records: Record<string, number>;
  /** Recent catches (for daily challenges) and collected challenges by day. */
  log?: CatchLog[]; claims?: Record<number, number[]>;
}
const OFFLINE_KEY = 'capyfish.offline.v1';

export class OfflineBackend extends Base implements Backend {
  readonly mode = 'offline' as const;
  private save: OfflineSave;

  constructor() {
    super();
    let s: OfflineSave | null = null;
    try { s = JSON.parse(localStorage.getItem(OFFLINE_KEY) ?? 'null'); } catch { s = null; }
    this.save = s?.v === 1 ? s : { v: 1, player: newPlayer(uuid(), 'Capy'), bite: null, records: {} };
    upgradeSave(this.save.player);
    this.persist();
  }
  get state() { return this.save.player; }
  set state(p: PlayerState) { this.save.player = p; }
  private persist() {
    try { localStorage.setItem(OFFLINE_KEY, JSON.stringify(this.save)); } catch { /* private mode: keep playing in memory */ }
    this.emit();
  }
  private wrap<T>(fn: () => T): Promise<T> {
    try { const r = fn(); this.persist(); return Promise.resolve(r); } catch (e) {
      return Promise.reject(e instanceof GameError ? new BackendError(e.code) : e);
    }
  }
  setName(name: string) { return this.wrap(() => { this.state.name = name.trim().slice(0, 16) || 'Capy'; }); }
  cast(spot: SpotId, _room?: string | null, pond: PondId = 'tropical'): Promise<CastInfo> {
    return this.wrap(() => {
      if (livewell(this.state).length >= SETTINGS.livewellSize) throw new GameError('livewell_full');
      if (pond === 'lagoon' && !lagoonOpen(this.state)) throw new BackendError('pond_locked');
      const pickle = pond === 'tropical' && Math.random() < soloPickleChance(this.state.lure);
      const roll = rollBite(spot, this.state.lure, Math.random, pickle, pond);
      const info: CastInfo = { biteId: uuid(), ...roll, seed: (Math.random() * 2 ** 31) | 0, rod: this.state.rod, pickle };
      this.save.bite = { ...info, at: Date.now(), spot, pond };
      return info;
    });
  }
  land(biteId: string, outcome: 'landed' | 'snapped'): Promise<LandInfo> {
    return this.wrap(() => {
      const b = this.save.bite;
      if (!b || b.biteId !== biteId) throw new BackendError('bite_closed');
      this.save.bite = null;
      if (outcome === 'snapped') return { outcome };
      const p = this.state;
      const snapshot: Snapshot | undefined = b.pickle ? {
        id: b.biteId, weight: b.weight, at: Date.now(), landedBy: p.name, solo: true,
        members: [{ name: p.name, tube: p.tube, shirt: p.shirt, hat: p.hat, friend: p.friend }],
      } : undefined;
      const r = applyLanding(p, b, uuid(), Date.now(), snapshot);
      const cutoff = Date.now() - 3 * 86_400_000;
      this.save.log = [...(this.save.log ?? []).filter((c) => c.at > cutoff), { species: b.species, weight: b.weight, spot: b.spot, pond: b.pond, at: Date.now() }];
      const improved = r.fish.weight > (this.save.records[b.species] ?? 0);
      if (improved) this.save.records[b.species] = r.fish.weight;
      return { outcome: 'landed', fish: r.fish, personalBest: r.personalBest, firstCatch: r.firstCatch, previousBest: r.previousBest, recordImproved: false, rank: null };
    });
  }
  net(): Promise<{ ok: boolean }> { return Promise.resolve({ ok: false }); }
  sell(ids: string[] | null) {
    return this.wrap(() => { const r = ids ? sellFish(this.state, ids) : sellAll(this.state); return { coins: r.coins, count: r.sold.length }; });
  }
  display(id: string, on: boolean) { return this.wrap(() => { setDisplayed(this.state, id, on); }); }
  buy(item: string) { return this.wrap(() => buyItem(this.state, item)); }
  equip(item: string) { return this.wrap(() => equipItem(this.state, item)); }
  records(): Promise<null> { return Promise.resolve(null); }
  daily(): Promise<DailyView> {
    const day = dayNumber(Date.now());
    const today = (this.save.log ?? []).filter((c) => dayNumber(c.at) === day);
    const claimed = this.save.claims?.[day] ?? [];
    return Promise.resolve({
      day,
      challenges: dailyPicks(day).map((idx) => {
        const ch = DAILY[idx];
        const progress = Math.min(ch.n, dailyProgress(ch, today));
        return { ...ch, idx, progress, done: progress >= ch.n, claimed: claimed.includes(idx) };
      }),
    });
  }
  async claimDaily(idx: number) {
    const view = await this.daily();
    const ch = view.challenges.find((c) => c.idx === idx);
    if (!ch) throw new BackendError('not_done');
    if (ch.claimed) throw new BackendError('claimed');
    if (!ch.done) throw new BackendError('not_done');
    return this.wrap(() => {
      this.save.claims = { [view.day]: [...(this.save.claims?.[view.day] ?? []), idx] };
      this.state.coins += ch.reward;
      return { coins: ch.reward };
    });
  }
  tournament(): Promise<null> { return Promise.resolve(null); }
  claimTournament(): Promise<{ coins: number }> { return Promise.reject(new BackendError('no_prize')); }
}

// ---------------------------------------------------------------- Online (Supabase)

function parseError(e: unknown): BackendError {
  const msg = (e as { message?: string })?.message ?? String(e);
  const m = /capyfish:([a-z_]+)/.exec(msg);
  if (m) return new BackendError(m[1]);
  return new BackendError('network', msg);
}

const isNetworkError = (e: BackendError) => e.code === 'network';

export class OnlineBackend extends Base implements Backend {
  readonly mode = 'online' as const;
  state!: PlayerState;
  constructor(readonly sb: SupabaseClient) { super(); }

  /** Calls a server function. Mutations carry one op id across retries so a lost reply can't pay twice. */
  async rpc<T>(fn: string, args: Record<string, unknown>, opts: { op?: boolean; retries?: number } = {}): Promise<T> {
    const body = opts.op ? { ...args, p_op: uuid() } : args;
    let last: BackendError | null = null;
    for (let i = 0; i <= (opts.retries ?? 2); i++) {
      if (i) await new Promise((r) => setTimeout(r, 400 * i * i));
      try {
        const { data, error } = await this.sb.rpc(fn, body);
        if (error) throw error;
        return data as T;
      } catch (e) {
        last = parseError(e);
        if (!isNetworkError(last)) throw last;
      }
    }
    throw last ?? new BackendError('network');
  }

  private take(raw: unknown) {
    const s = raw as PlayerState;
    this.state = upgradeSave({ ...s, fish: s.fish ?? [], journal: s.journal ?? {} });
    this.emit();
  }

  async start(name?: string) { this.take(await this.rpc('capyfish_start', { p_name: name ?? null })); }
  async setName(name: string) { this.take(await this.rpc('capyfish_start', { p_name: name })); }
  async refresh() { this.take(await this.rpc('capyfish_state', {})); }

  async cast(spot: SpotId, room?: string | null, pond: PondId = 'tropical'): Promise<CastInfo> {
    // p_pond is only sent for the lagoon, so tropical casts also work against an older database.
    return this.rpc<CastInfo>('capyfish_cast', { p_spot: spot, p_room: room ?? null, ...(pond !== 'tropical' ? { p_pond: pond } : {}) }, { op: true });
  }
  daily() { return this.rpc<DailyView>('capyfish_daily', {}); }
  async claimDaily(idx: number) {
    const r = await this.rpc<{ coins: number; state: PlayerState }>('capyfish_daily_claim', { p_idx: idx }, { op: true });
    this.take(r.state);
    return r;
  }
  tournament() { return this.rpc<TournamentView>('capyfish_tournament', {}); }
  async claimTournament() {
    const r = await this.rpc<{ coins: number; state: PlayerState }>('capyfish_tournament_claim', {}, { op: true });
    this.take(r.state);
    return r;
  }
  async land(biteId: string, outcome: 'landed' | 'snapped'): Promise<LandInfo> {
    const r = await this.rpc<LandInfo & { state: PlayerState; fishId?: string }>('capyfish_land', { p_bite: biteId, p_outcome: outcome }, { op: true });
    this.take(r.state);
    const fish = r.fishId ? this.state.fish.find((f) => f.id === r.fishId) : undefined;
    return { ...r, fish };
  }
  net(biteId: string) { return this.rpc<{ ok: boolean; reason?: string }>('capyfish_net', { p_bite: biteId }, { op: true }); }
  async sell(ids: string[] | null) {
    const r = await this.rpc<{ coins: number; count: number; state: PlayerState }>('capyfish_sell', { p_ids: ids }, { op: true });
    this.take(r.state);
    return r;
  }
  async display(fishId: string, on: boolean) { this.take(await this.rpc('capyfish_display', { p_fish: fishId, p_on: on })); }
  async buy(item: string) {
    const r = await this.rpc<{ state: PlayerState }>('capyfish_buy', { p_item: item }, { op: true });
    this.take(r.state);
  }
  async equip(item: string) { this.take(await this.rpc('capyfish_equip', { p_item: item })); }
  records(species: SpeciesId) { return this.rpc<RecordsView>('capyfish_records', { p_species: species }); }
}

export const SPECIES_ORDER = SPECIES.map((s) => s.id);
