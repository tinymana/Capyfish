// An online pond for up to eight capybaras. Membership lives in the database (join/ping RPCs);
// live movement and emotes go over a private Supabase Realtime channel that only members can use.
// Catches, net assists and Big Pickle news are broadcast by the server itself.
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { SpeciesId, SpotId } from '../game/balance';
import type { Snapshot } from '../game/economy';
import { BackendError, type OnlineBackend } from './backend';

export interface Member { id: string; name: string; tube: string; shirt: string; hat: string; friend?: string }
export interface PickleInfo { id: string; state: 'wake' | 'hooked' | 'landed' | 'escaped'; hookedBy?: string; hookedName?: string; by?: string; name?: string; expiresAt?: number }

/** What each player broadcasts about themselves a few times a second. */
export interface RemoteState {
  id: string;
  name: string;
  tube: string; shirt: string; hat: string; friend?: string;
  x: number; y: number;
  mode: string;
  pond?: string;
  /** Where they're parked, so every screen can seat them in their own place even with a different layout. */
  spot?: SpotId; slot?: number;
  bobber?: [number, number] | null;
  fish?: [number, number] | null;
  tension?: number;
  biteId?: string | null;
  final?: boolean;
  species?: SpeciesId | null;
  pickle?: boolean;
  netting?: string | null;
}

export interface RoomEvents {
  members(m: Member[]): void;
  state(s: RemoteState): void;
  emote(e: { id: string; emote: string }): void;
  bye(id: string): void;
  pickle(p: PickleInfo): void;
  catch(c: { by: string; name: string; species: SpeciesId; weight: number; helper?: string | null; helperName?: string | null; rank?: number; snapshot?: Snapshot | null }): void;
  net(n: { bite: string; helper: string; name: string; angler: string }): void;
  status(s: 'connected' | 'reconnecting' | 'closed', reason?: string): void;
}

export class Room {
  code = '';
  members: Member[] = [];
  pickle: PickleInfo | null = null;
  private channel: RealtimeChannel | null = null;
  private pingTimer = 0;
  private retry = 0;
  private closed = false;

  constructor(private sb: SupabaseClient, private backend: OnlineBackend, private on: RoomEvents) {}

  get myId() { return this.backend.state.id; }
  get link() { return `${location.origin}${location.pathname}?pond=${this.code}`; }

  async create() { return this.enter(await this.backend.rpc<RoomInfo>('capyfish_room_create', {})); }
  async join(code: string) {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 5) throw new BackendError('room_not_found', 'Pond codes are 5 letters and numbers.');
    return this.enter(await this.backend.rpc<RoomInfo>('capyfish_room_join', { p_code: clean }));
  }

  private async enter(info: RoomInfo) {
    this.code = info.code;
    this.closed = false;
    this.apply(info);
    await this.subscribe();
    clearInterval(this.pingTimer);
    this.pingTimer = window.setInterval(() => void this.ping(), 12000);
    return this;
  }

  private apply(info: RoomInfo) {
    this.members = info.members;
    this.on.members(this.members);
    const prev = this.pickle?.state;
    this.pickle = info.pickle;
    if (info.pickle && info.pickle.state !== prev) this.on.pickle(info.pickle);
  }

  private async subscribe() {
    if (this.channel) await this.sb.removeChannel(this.channel);
    await this.sb.realtime.setAuth();
    const ch = this.sb.channel(`cf-room:${this.code}`, { config: { private: true, broadcast: { self: false } } });
    ch.on('broadcast', { event: 'state' }, ({ payload }) => this.on.state(payload as RemoteState))
      .on('broadcast', { event: 'emote' }, ({ payload }) => this.on.emote(payload as { id: string; emote: string }))
      .on('broadcast', { event: 'bye' }, ({ payload }) => this.on.bye((payload as { id: string }).id))
      .on('broadcast', { event: 'pickle' }, ({ payload }) => {
        const p = payload as PickleInfo;
        this.pickle = p.state === 'wake' || p.state === 'hooked' ? p : null;
        this.on.pickle(p);
      })
      .on('broadcast', { event: 'catch' }, ({ payload }) => this.on.catch(payload as Parameters<RoomEvents['catch']>[0]))
      .on('broadcast', { event: 'net' }, ({ payload }) => this.on.net(payload as Parameters<RoomEvents['net']>[0]));
    this.channel = ch;
    ch.subscribe((status, err) => {
      if (this.closed) return;
      if (status === 'SUBSCRIBED') { this.retry = 0; this.on.status('connected'); }
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.on.status('reconnecting', err?.message);
        this.reconnectSoon();
      }
    });
  }

  private reconnectSoon() {
    if (this.closed) return;
    const wait = Math.min(15000, 1000 * 2 ** this.retry++);
    window.setTimeout(async () => {
      if (this.closed) return;
      try {
        // Re-confirm the seat (kept for a few minutes after a drop), then reopen the channel.
        this.apply(await this.backend.rpc<RoomInfo>('capyfish_room_join', { p_code: this.code }, { retries: 0 }));
        await this.subscribe();
      } catch (e) {
        const code = (e as BackendError).code;
        if (code === 'room_not_found' || code === 'room_expired' || code === 'room_full') {
          this.on.status('closed', (e as Error).message);
          this.close(false);
        } else this.reconnectSoon();
      }
    }, wait);
  }

  async ping() {
    if (this.closed) return;
    try {
      this.apply(await this.backend.rpc<RoomInfo>('capyfish_room_ping', { p_code: this.code }, { retries: 0 }));
    } catch (e) {
      const code = (e as BackendError).code;
      if (code === 'not_in_room') this.reconnectSoon();
      else if (code === 'room_not_found') { this.on.status('closed', (e as Error).message); this.close(false); }
      else this.on.status('reconnecting');
    }
  }

  send(event: 'state' | 'emote' | 'bye', payload: object) {
    void this.channel?.send({ type: 'broadcast', event, payload });
  }

  async close(tellServer = true) {
    this.closed = true;
    clearInterval(this.pingTimer);
    if (tellServer) {
      this.send('bye', { id: this.myId });
      void this.backend.rpc('capyfish_room_leave', { p_code: this.code }, { retries: 0 }).catch(() => {});
    }
    if (this.channel) { await this.sb.removeChannel(this.channel); this.channel = null; }
  }
}

interface RoomInfo { code: string; members: Member[]; pickle: PickleInfo | null }
