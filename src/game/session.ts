// The pond: casting, waiting, the bite, the fight and landing, plus friends in the same pond.
import { PONDS, SETTINGS, rodById, speciesById, type PondId, type SpotId } from './balance';
import { lagoonOpen, speciesCaught } from './economy';
import { Fight } from './fight';
import type { Backend, CastInfo, LandInfo } from '../net/backend';
import type { Member, PickleInfo, RemoteState, Room } from '../net/room';
import { PondRenderer, type PondView, type Scene, type SceneCapy } from '../render/pond';
import type { Look } from '../render/art';
import { sfx } from '../audio';

/** Offsets (in layout units) from a spot's parking place for each player in a room: side by side, then a row further out. */
const PARK_SLOTS: [number, number][] = [[0, 0], [95, -12], [-95, -12], [48, -70], [-48, -70], [140, -62], [-140, -62], [0, -125]];

export type Mode = 'idle' | 'paddling' | 'casting' | 'waiting' | 'bite' | 'fight' | 'landing' | 'netting';

export interface SessionHud {
  update(s: Session): void;
  result(info: LandInfo, cast: CastInfo): void;
  snapped(cast: CastInfo, why: 'snapped' | 'escaped'): void;
  message(text: string, kind?: 'info' | 'good' | 'bad'): void;
  banner(text: string, ms?: number): void;
}

interface Remote { st: RemoteState; x: number; y: number; seen: number; emote: { text: string; age: number } | null }

export const EMOTES = ['🎉', '👏', '🐟', '😎', '💦', '🙌'];

export class Session {
  renderer: PondView;
  mode: Mode = 'idle';
  spot: SpotId = 'dock';
  pond: PondId = 'tropical';
  selected = 1;
  holding = false;
  fight: Fight | null = null;
  cast: CastInfo | null = null;
  biteLeft = 0;
  remotes = new Map<string, Remote>();
  room: Room | null = null;
  wake: { age: number } | null = null;
  pickleHookedBy: string | null = null;
  netTarget: string | null = null;
  firstCast = true;
  catches = 0;

  private pos: [number, number] = [0, 0];
  /** Each player in a room gets their own place at a spot, so friends don't sit on top of each other. */
  private slot = 0;
  private crowd = 1;
  private target: [number, number] = [0, 0];
  private bobber: { x: number; y: number; dip: number } | null = null;
  private castFrom: [number, number] = [0, 0];
  private castTo: [number, number] = [0, 0];
  private modeT = 0;
  private waitFor = 0;
  private castPromise: Promise<CastInfo> | null = null;
  private castError: Error | null = null;
  private pendingNet = false;
  private netAsked = false;
  private splashes: { x: number; y: number; age: number; big: boolean }[] = [];
  private snapAnim = 0;
  private happyAnim = 0;
  private myEmote: { text: string; age: number } | null = null;
  private fishTrail = { x: 0, y: 0, angle: 0, jumpT: 0 };
  private t = 0;
  private last = performance.now();
  private raf = 0;
  private sendTimer = 0;
  private running = false;
  private lapPhase = 0;
  private ambT = 0;

  constructor(canvas: HTMLCanvasElement, public backend: Backend, private hud: SessionHud, private stage: HTMLElement) {
    this.renderer = new PondRenderer(canvas);
  }

  /** Swap in another renderer (the 3D pond once three.js has loaded), keeping everyone in place. */
  setRenderer(view: PondView) {
    const old = this.renderer.layout;
    this.renderer = view;
    const r = this.stage.getBoundingClientRect();
    view.resize(Math.max(320, r.width || innerWidth), Math.max(320, r.height || innerHeight));
    view.setPond?.(this.pond);
    if (old) this.remap(old);
  }

  /** Screen tap (CSS px) → pond. */
  /** Called when the player taps their own capy in a room (opens the cheers picker). */
  onTapMe: (() => void) | null = null;

  tapScreen(x: number, y: number) {
    if (this.onTapMe && this.isMe(x, y)) { this.onTapMe(); return true; }
    const p = this.renderer.toLayout(x, y);
    return p ? this.tap(p[0], p[1]) : false;
  }

  /** Is this screen point on my own capy? Only counts in a room, when cheering makes sense. */
  isMe(x: number, y: number) {
    if (!this.room || !(this.mode === 'idle' || this.mode === 'paddling' || this.mode === 'casting' || this.mode === 'waiting')) return false;
    const p = this.renderer.toLayout(x, y);
    if (!p) return false;
    const s = this.L.s, dx = p[0] - this.pos[0], dy = p[1] - this.pos[1];
    // Taps on the head land a little behind the capy on the water, so allow more room upward.
    return Math.abs(dx) < 62 * s && dy > -150 * s && dy < 40 * s;
  }

  get look(): Look { const p = this.backend.state; return { tube: p.tube, shirt: p.shirt, hat: p.hat, friend: p.friend }; }
  get L() { return this.renderer.layout; }

  /** Where this player sits at a spot: the spot's parking place plus their own slot around it. */
  private park(id: SpotId = this.spot, slot = this.slot): [number, number] {
    const L = this.L, [px, py] = L.spots[id].park;
    const [ox, oy] = PARK_SLOTS[slot % PARK_SLOTS.length];
    const k = L.s * (L.portrait ? 0.75 : 1);
    const m = 46 * L.s;
    // Near the edge of the screen, slide the whole group over so nobody gets squashed against the edge.
    const used = PARK_SLOTS.slice(0, Math.max(1, Math.min(this.crowd, PARK_SLOTS.length)));
    const lo = px + Math.min(...used.map((o) => o[0])) * k, hi = px + Math.max(...used.map((o) => o[0])) * k;
    const shift = lo < m ? m - lo : hi > L.w - m ? L.w - m - hi : 0;
    return [Math.min(L.w - m, Math.max(m, px + shift + ox * k)), Math.min(L.h - m, Math.max(L.waterTop + m, py + oy * k))];
  }
  get finalStretch() { return !!this.fight?.finalStretch; }
  get onlineRoom() { return this.room?.code ?? null; }

  start() {
    if (this.running) return;
    this.running = true;
    this.resize();
    this.pos = this.park();
    this.target = [...this.pos];
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() { this.running = false; cancelAnimationFrame(this.raf); this.release(); sfx.ambience(false); }

  resize() {
    const r = this.stage.getBoundingClientRect();
    const oldL = this.renderer.layout;
    this.renderer.resize(Math.max(320, r.width), Math.max(320, r.height));
    if (oldL) this.remap(oldL);
  }

  /** Keep everyone at the same place relative to the pond when the layout changes. */
  private remap(oldL: { w: number; h: number }) {
    const fx = (p: [number, number]): [number, number] => [p[0] / oldL.w * this.L.w, p[1] / oldL.h * this.L.h];
    this.pos = fx(this.pos); this.target = fx(this.target);
    if (this.bobber) [this.bobber.x, this.bobber.y] = fx([this.bobber.x, this.bobber.y]);
    this.castTo = fx(this.castTo);
    if (this.mode === 'idle' || this.mode === 'paddling') this.target = this.park();
  }

  // ------------------------------------------------------------ input

  press() {
    this.holding = true;
    if (this.mode === 'bite') this.hook();
  }
  release() { this.holding = false; sfx.reel(false); }

  /** Pointer/tap on the pond (CSS px). Casts at a ripple when idle. */
  tap(x: number, y: number) {
    if (this.mode === 'idle') {
      const rip = this.L.spots[this.spot].ripples;
      let best = -1, bd = Infinity;
      rip.forEach(([rx, ry], i) => { const d = Math.hypot((rx - x) / 1.4, ry - y); if (d < bd) { bd = d; best = i; } });
      if (bd < 70 * this.L.s) { this.selected = best; this.castAt(best); return true; }
      // Tapping another spot's area paddles there.
      for (const sp of Object.values(this.L.spots)) {
        if (Math.hypot(sp.park[0] - x, sp.park[1] - y) < 70 * this.L.s && sp.id !== this.spot) { this.setSpot(sp.id); return true; }
      }
    }
    return false;
  }

  castSelected() { if (this.mode === 'idle') this.castAt(this.selected); }
  cycleRipple(d: number) { this.selected = (this.selected + d + 3) % 3; }

  setSpot(id: SpotId) {
    if (this.mode === 'fight' || this.mode === 'landing') return;
    this.cancelCast();
    this.spot = id;
    this.target = this.park(id);
    this.mode = 'paddling';
    sfx.paddle();
    this.netTarget = null;
    this.selected = 1;
    this.hud.update(this);
  }

  /** Switch between the Tropical Pond and the Moonlight Lagoon. Returns false if it's still locked. */
  setPond(id: PondId): boolean {
    if (id === this.pond) return true;
    if (this.mode === 'fight' || this.mode === 'landing') return false;
    if (id === 'lagoon' && !lagoonOpen(this.backend.state)) {
      this.hud.message(`Catch ${SETTINGS.lagoonUnlock} kinds of fish to open the Moonlight Lagoon (${speciesCaught(this.backend.state)}/${SETTINGS.lagoonUnlock}).`);
      return false;
    }
    this.cancelCast();
    this.pond = id;
    this.remotes.clear();
    this.wake = null;
    this.renderer.setPond?.(id);
    this.spot = 'dock';
    this.pos = this.park('dock');
    this.target = [...this.pos];
    this.mode = 'idle';
    this.hud.banner(PONDS[id].name, 1600);
    this.hud.update(this);
    return true;
  }

  private cancelCast() {
    if (this.mode === 'casting' || this.mode === 'waiting' || this.mode === 'bite') {
      this.bobber = null; this.cast = null; this.castPromise = null;
    }
  }

  // ------------------------------------------------------------ fishing flow

  private castAt(i: number) {
    const [rx, ry] = this.L.spots[this.spot].ripples[i];
    this.mode = 'casting'; this.modeT = 0;
    this.castFrom = [this.pos[0] + (rx > this.pos[0] ? 60 : -60) * this.L.s, this.pos[1] - 70 * this.L.s];
    this.castTo = [rx + (Math.random() - 0.5) * 16 * this.L.s, ry];
    this.cast = null; this.castError = null; this.pendingNet = false; this.netAsked = false;
    sfx.cast();
    const p = this.backend.cast(this.spot, this.room?.code ?? null, this.pond);
    this.castPromise = p;
    p.then((c) => { if (this.castPromise === p) this.cast = c; }).catch((e: Error) => { if (this.castPromise === p) this.castError = e; });
    this.hud.update(this);
  }

  private hook() {
    if (!this.cast) return;
    this.fight = new Fight({ species: this.cast.species, weight: this.cast.weight, rod: this.cast.rod, seed: this.cast.seed });
    this.mode = 'fight'; this.modeT = 0;
    this.fishTrail = { x: this.bobber!.x, y: this.bobber!.y, angle: 0, jumpT: 0 };
    this.lapPhase = Math.atan2((this.pos[1] - this.L.center[1]) / this.L.lap[1], (this.pos[0] - this.L.center[0]) / this.L.lap[0]);
    if (this.cast.pickle) {
      this.hud.banner(this.room ? 'You hooked BIG PICKLE! Friends, grab a net!' : 'BIG PICKLE! Hang on for a lap of the pond!', 3500);
      sfx.pickleRoar();
    }
    navigator.vibrate?.(40);
    this.hud.update(this);
  }

  private async finish(phase: 'landed' | 'snapped' | 'escaped') {
    const cast = this.cast!;
    this.mode = 'landing';
    sfx.reel(false);
    this.holding = false;
    this.hud.update(this);
    if (phase !== 'landed') {
      this.snapAnim = 1.2;
      this.splashes.push({ x: this.pos[0], y: this.pos[1] - 20 * this.L.s, age: 0, big: true });
      sfx.snap(); navigator.vibrate?.([30, 40, 80]);
      this.fight = null; this.bobber = null;
      this.mode = 'idle';
      this.hud.snapped(cast, phase);
      this.backend.land(cast.biteId, 'snapped').catch(() => { /* the next cast closes it anyway */ });
      this.cast = null;
      this.hud.update(this);
      return;
    }
    this.splashes.push({ x: this.pos[0], y: this.pos[1] - 10 * this.L.s, age: 0, big: false });
    sfx.land();
    try {
      const info = await this.backend.land(cast.biteId, 'landed');
      this.catches++;
      this.happyAnim = 2.5;
      if (info.outcome === 'landed') {
        if (info.firstCatch || info.personalBest || (info.recordImproved && (info.rank ?? 99) <= 10)) sfx.fanfare(); else sfx.squeak();
        this.hud.result(info, cast);
      }
      else this.hud.message('That fish waited too long and swam off. Cast again!');
    } catch (e) {
      this.hud.message((e as Error).message, 'bad');
    }
    this.fight = null; this.bobber = null; this.cast = null;
    this.mode = 'idle';
    this.hud.update(this);
  }

  // ------------------------------------------------------------ friends

  attachRoom(room: Room | null) {
    this.room = room;
    if (!room) { this.crowd = 1; this.setSlot(0, true); }
    this.remotes.clear();
    this.wake = null;
  }

  onMembers(members: Member[]) {
    const ids = new Set(members.map((m) => m.id));
    for (const id of this.remotes.keys()) if (!ids.has(id)) this.remotes.delete(id);
    // Everyone sorts the same list the same way, so each player ends up with a different slot.
    const order = members.map((m) => m.id).sort();
    const mine = order.indexOf(this.backend.state.id);
    this.crowd = order.length;
    if (mine >= 0) this.setSlot(mine, true);
    this.hud.update(this);
  }

  private setSlot(n: number, force = false) {
    if (n === this.slot && !force) return;
    this.slot = n;
    if (this.running && (this.mode === 'idle' || this.mode === 'paddling')) {
      this.target = this.park();
      if (this.mode === 'idle' && Math.hypot(this.target[0] - this.pos[0], this.target[1] - this.pos[1]) > 2) this.mode = 'paddling';
    }
  }

  onRemote(st: RemoteState) {
    if (st.id === this.backend.state.id) return;
    if ((st.pond ?? 'tropical') !== this.pond) { this.remotes.delete(st.id); return; }
    const x = st.x * this.L.w, y = st.y * this.L.h;
    const r = this.remotes.get(st.id);
    if (r) { r.st = st; r.seen = this.t; }
    else this.remotes.set(st.id, { st, x, y, seen: this.t, emote: null });
  }

  onEmote(id: string, emote: string) {
    const r = this.remotes.get(id);
    if (r) { r.emote = { text: emote, age: 0 }; sfx.emote(emote); }
  }

  onBye(id: string) { this.remotes.delete(id); this.hud.update(this); }

  onPickle(p: PickleInfo) {
    if (this.pond !== 'tropical') return; // Big Pickle lives in the Tropical Pond
    const me = this.backend.state.id;
    if (p.state === 'wake') {
      this.wake = { age: 0 }; this.pickleHookedBy = null;
      sfx.pickle(); navigator.vibrate?.([60, 60, 60]);
      this.hud.banner('A BIG WAKE! Big Pickle is circling. Cast now!', 5000);
    } else if (p.state === 'hooked') {
      this.wake = null; this.pickleHookedBy = p.by ?? p.hookedBy ?? null;
      if (this.pickleHookedBy && this.pickleHookedBy !== me) this.hud.banner(`${p.name ?? p.hookedName ?? 'A friend'} hooked Big Pickle! Grab a net and help!`, 4500);
    } else if (p.state === 'escaped') {
      this.wake = null; this.pickleHookedBy = null;
      if (p.by !== me) this.hud.banner('Big Pickle got away… this time!', 3000);
    } else if (p.state === 'landed') {
      this.wake = null; this.pickleHookedBy = null;
    }
  }

  onNet(n: { bite: string; helper: string; name: string; angler: string }) {
    if (this.cast && n.bite === this.cast.biteId && n.angler === this.backend.state.id) {
      this.pendingNet = true;
      this.hud.message(`${n.name} is netting your fish!`, 'good');
    }
  }

  /** Grab Net: paddle to the friend whose fish is nearly in. */
  grabNet() {
    const target = this.helpTarget();
    if (!target || !(this.mode === 'idle' || this.mode === 'waiting' || this.mode === 'casting' || this.mode === 'bite' || this.mode === 'paddling')) return;
    this.cancelCast();
    this.netTarget = target.st.id;
    this.netAsked = false;
    this.mode = 'netting'; this.modeT = 0;
    sfx.paddle();
    this.hud.update(this);
  }

  /** The nearest friend who needs a net right now. */
  helpTarget(): Remote | null {
    let best: Remote | null = null; let bd = Infinity;
    for (const r of this.remotes.values()) {
      if (!r.st.final || !r.st.biteId) continue;
      const d = Math.hypot(r.x - this.pos[0], r.y - this.pos[1]);
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }

  emote(text: string) {
    this.myEmote = { text, age: 0 };
    sfx.emote(text);
    this.room?.send('emote', { id: this.backend.state.id, emote: text });
  }

  // ------------------------------------------------------------ simulation

  private update(dt: number) {
    this.t += dt;
    this.modeT += dt;
    const L = this.L, s = L.s;
    // paddle toward target
    const speed = (this.mode === 'netting' ? 320 : 240) * s;
    const dx = this.target[0] - this.pos[0], dy = this.target[1] - this.pos[1];
    const dist = Math.hypot(dx, dy);
    if (this.mode !== 'fight' && dist > 1) {
      const step = Math.min(dist, speed * dt);
      this.pos[0] += dx / dist * step; this.pos[1] += dy / dist * step;
    }
    if (this.mode === 'paddling' && dist < 2) { this.mode = 'idle'; this.hud.update(this); }

    switch (this.mode) {
      case 'casting': {
        const p = Math.min(1, this.modeT / 0.6);
        const x = this.castFrom[0] + (this.castTo[0] - this.castFrom[0]) * p;
        const y = this.castFrom[1] + (this.castTo[1] - this.castFrom[1]) * p - Math.sin(p * Math.PI) * 90 * s;
        this.bobber = { x, y, dip: 0 };
        if (p >= 1) {
          sfx.plop();
          this.splashes.push({ x: this.castTo[0], y: this.castTo[1], age: 0, big: false });
          this.mode = 'waiting'; this.modeT = 0;
          this.waitFor = this.firstCast ? 1.1 : 1.3 + Math.random() * 2.4;
          this.hud.update(this);
        }
        break;
      }
      case 'waiting': {
        if (this.bobber) { this.bobber.x = this.castTo[0]; this.bobber.y = this.castTo[1]; this.bobber.dip = Math.sin(this.t * 3) * 0.15 + (this.modeT > this.waitFor - 0.6 ? Math.sin(this.t * 25) * 0.25 : 0); }
        if (this.castError) {
          this.hud.message(this.castError.message, 'bad');
          this.castError = null; this.bobber = null; this.mode = 'idle'; this.hud.update(this);
        } else if (this.modeT >= this.waitFor && this.cast) {
          this.mode = 'bite'; this.modeT = 0; this.biteLeft = this.firstCast ? 4 : 2.6;
          this.firstCast = false;
          sfx.bite(); navigator.vibrate?.([25, 30, 25]);
          if (this.holding) this.hook();
          this.hud.update(this);
        }
        break;
      }
      case 'bite': {
        if (this.bobber) this.bobber.dip = 0.8 + Math.sin(this.t * 30) * 0.4;
        this.biteLeft -= dt;
        if (this.biteLeft <= 0) {
          this.hud.message('It nibbled and swam off. Tap a ripple to cast again!');
          this.bobber = null; this.cast = null; this.mode = 'idle'; this.hud.update(this);
        }
        break;
      }
      case 'fight': this.updateFight(dt); break;
      case 'netting': this.updateNetting(); break;
    }

    // remotes glide toward their latest broadcast position
    for (const [id, r] of this.remotes) {
      // A parked friend sits in their own place at their spot on this screen's layout; otherwise follow where they say they are.
      const parked = r.st.mode === 'idle' && r.st.spot && L.spots[r.st.spot] && r.st.slot != null;
      let [tx, ty] = parked ? this.park(r.st.spot!, r.st.slot!) : [r.st.x * L.w, r.st.y * L.h];
      // Never draw a friend right on top of me.
      const ddx = tx - this.pos[0], ddy = ty - this.pos[1], dd = Math.hypot(ddx, ddy), min = 70 * s;
      if (dd < min) { const a = dd > 1 ? Math.atan2(ddy, ddx) : (id < this.backend.state.id ? Math.PI : 0); tx = this.pos[0] + Math.cos(a) * min; ty = this.pos[1] + Math.sin(a) * min * 0.6; }
      r.x += (tx - r.x) * Math.min(1, dt * 8); r.y += (ty - r.y) * Math.min(1, dt * 8);
      if (r.emote) { r.emote.age += dt; if (r.emote.age > 2.6) r.emote = null; }
      if (this.t - r.seen > 25) this.remotes.delete(id);
    }
    if (this.wake) { this.wake.age += dt; if (this.wake.age > 45) this.wake = null; }
    if (this.myEmote) { this.myEmote.age += dt; if (this.myEmote.age > 2.6) this.myEmote = null; }
    for (const sp of this.splashes) sp.age += dt;
    this.splashes = this.splashes.filter((sp) => sp.age < 1.3);
    this.snapAnim = Math.max(0, this.snapAnim - dt);
    this.happyAnim = Math.max(0, this.happyAnim - dt);

    this.ambT -= dt;
    if (this.ambT <= 0) { this.ambT = 2; sfx.ambience(!document.hidden); }
    this.renderer.draw(this.scene());
    this.sendTimer -= dt;
    if (this.room && this.sendTimer <= 0) { this.sendTimer = this.mode === 'fight' ? 0.15 : 0.35; this.broadcast(); }
    if (this.mode === 'fight' || this.mode === 'bite') this.hud.update(this);
  }

  private updateFight(dt: number) {
    const f = this.fight!; const L = this.L; const s = L.s;
    if (this.pendingNet && f.finalStretch && f.net()) { this.pendingNet = false; this.hud.message('Netted! Bring it in!', 'good'); }
    const wasJumping = f.s.jumping;
    const st = f.step(dt, this.holding);
    sfx.reel(this.holding, st.tension);
    if (st.tension > 0.82) sfx.creak();
    if (st.jumping && !wasJumping) sfx.jump();
    if (this.holding && st.tension > 0.92) navigator.vibrate?.(8);
    // where the fish is: out along its heading, closer as it comes in
    const reach = (70 + 240 * Math.min(1.2, st.distance)) * s;
    let fx: number, fy: number;
    if (f.species.fight === 'lap') {
      // Big Pickle swims a lap of the pond and tows the capy around behind it.
      const a = this.lapPhase + st.lap * Math.PI * 2;
      const [cx, cy] = L.center; const [rx, ry] = L.lap;
      this.pos[0] = cx + Math.cos(a) * rx; this.pos[1] = cy + Math.sin(a) * ry;
      const lead = a + 0.35 + 0.4 * st.distance;
      fx = cx + Math.cos(lead) * rx * (1 + 0.2 * st.distance); fy = cy + Math.sin(lead) * ry * (1 + 0.2 * st.distance);
    } else {
      const toward = Math.atan2(this.castTo[1] - this.pos[1], this.castTo[0] - this.pos[0]);
      const a = toward + Math.sin(st.heading) * 0.6;
      fx = this.pos[0] + Math.cos(a) * reach; fy = this.pos[1] + Math.sin(a) * reach * 0.7;
      // Heavy fish tow the tube during runs.
      if (st.running && f.strength >= 2.2) {
        const tow = Math.min(60, 22 * (f.strength - 1.5)) * s * dt;
        this.pos[0] += Math.cos(a) * tow; this.pos[1] += Math.sin(a) * tow * 0.7;
      } else {
        const back = this.park();
        this.pos[0] += (back[0] - this.pos[0]) * dt * 0.3; this.pos[1] += (back[1] - this.pos[1]) * dt * 0.3;
      }
    }
    fx = Math.max(30 * s, Math.min(L.w - 30 * s, fx)); fy = Math.max(L.waterTop + 30 * s, Math.min(L.h - 20 * s, fy));
    this.fishTrail.angle = Math.atan2(fy - this.fishTrail.y, fx - this.fishTrail.x);
    this.fishTrail.x += (fx - this.fishTrail.x) * Math.min(1, dt * 6);
    this.fishTrail.y += (fy - this.fishTrail.y) * Math.min(1, dt * 6);
    this.fishTrail.jumpT = st.jumping ? this.fishTrail.jumpT + dt : 0;
    this.target = [...this.pos];
    if (st.phase !== 'fight') void this.finish(st.phase);
  }

  private updateNetting() {
    const r = this.netTarget ? this.remotes.get(this.netTarget) : null;
    if (!r || !r.st.biteId) {
      if (this.modeT > 0.3) { this.netTarget = null; this.setSpot(this.spot); }
      return;
    }
    const s = this.L.s;
    const side = r.x > this.L.w / 2 ? -1 : 1;
    this.target = [r.x + side * 95 * s, r.y + 10 * s];
    const close = Math.hypot(this.target[0] - this.pos[0], this.target[1] - this.pos[1]) < 30 * s;
    if (close && !this.netAsked && r.st.final) {
      this.netAsked = true;
      const biteId = r.st.biteId;
      this.backend.net(biteId).then((res) => {
        if (res.ok) { this.hud.message(`You netted ${r.st.name}'s fish!`, 'good'); sfx.net(); this.splashes.push({ x: r.x, y: r.y - 20 * s, age: 0, big: false }); }
        else if (res.reason === 'taken') this.hud.message('Another friend got the net there first!');
        else this.hud.message('Too late, that fight is over.');
      }).catch((e: Error) => this.hud.message(e.message, 'bad'))
        .finally(() => window.setTimeout(() => { if (this.mode === 'netting') this.setSpot(this.spot); }, 1500));
    }
    if (this.modeT > 20) this.setSpot(this.spot);
  }

  private broadcast() {
    const p = this.backend.state; const L = this.L;
    const fr = (x: number, y: number): [number, number] => [x / L.w, y / L.h];
    const fishing = this.mode === 'fight' && this.fight;
    const msg: RemoteState = {
      id: p.id, name: p.name, tube: p.tube, shirt: p.shirt, hat: p.hat, friend: p.friend,
      x: this.pos[0] / L.w, y: this.pos[1] / L.h, mode: this.mode, pond: this.pond, spot: this.spot, slot: this.slot,
      bobber: this.bobber && !fishing ? fr(this.bobber.x, this.bobber.y) : null,
      fish: fishing ? fr(this.fishTrail.x, this.fishTrail.y) : null,
      tension: fishing ? this.fight!.s.tension : 0,
      biteId: fishing ? this.cast?.biteId ?? null : null,
      final: fishing ? this.fight!.finalStretch && !this.fight!.s.netted : false,
      species: fishing ? this.cast?.species ?? null : null,
      pickle: !!(fishing && this.cast?.pickle),
      netting: this.mode === 'netting' ? this.netTarget : null,
    };
    this.room?.send('state', msg);
  }

  // ------------------------------------------------------------ render

  private scene(): Scene {
    const L = this.L, s = L.s;
    const p = this.backend.state;
    const f = this.fight;
    const facing: 1 | -1 = f ? (this.fishTrail.x >= this.pos[0] ? 1 : -1) : this.mode === 'netting' && this.netTarget
      ? ((this.remotes.get(this.netTarget)?.x ?? 0) >= this.pos[0] ? 1 : -1)
      : (this.bobber ? (this.bobber.x >= this.pos[0] ? 1 : -1) : L.spots[this.spot].facing);
    const me: SceneCapy = {
      id: p.id, name: p.name, me: true, look: this.look, x: this.pos[0], y: this.pos[1],
      pose: {
        facing, puff: f ? Math.max(0, (f.s.tension - 0.55) * 2.2) : 0,
        rodColor: this.mode === 'netting' ? null : rodById(p.rod).color,
        rodBend: f ? f.s.tension : this.mode === 'bite' ? 0.4 : 0,
        bob: Math.sin(this.t * 2) * 2 + (f?.s.running ? Math.sin(this.t * 20) * 2 : 0),
        happy: this.happyAnim > 0, net: this.mode === 'netting', splash: this.snapAnim > 0 ? Math.min(1, this.snapAnim) : 0,
      },
      bobber: this.bobber && !f ? { ...this.bobber, bite: this.mode === 'bite' } : null,
      fish: f ? { x: this.fishTrail.x, y: this.fishTrail.y, species: this.cast!.species, len: fishLen(this.cast!.species, this.cast!.weight) * s, jumping: f.s.jumping || this.fishTrail.jumpT > 0 && this.fishTrail.jumpT < 0.5, angle: this.fishTrail.angle, t: this.fishTrail.jumpT } : null,
      tension: f?.s.tension ?? 0.2,
      emote: this.myEmote,
    };
    const capys: SceneCapy[] = [me];
    for (const r of this.remotes.values()) {
      const st = r.st;
      capys.push({
        id: st.id, name: st.name, me: false, look: { tube: st.tube, shirt: st.shirt, hat: st.hat, friend: st.friend }, x: r.x, y: r.y,
        pose: {
          facing: st.fish ? (st.fish[0] * L.w >= r.x ? 1 : -1) : st.bobber ? (st.bobber[0] * L.w >= r.x ? 1 : -1) : 1,
          puff: Math.max(0, ((st.tension ?? 0) - 0.55) * 2.2), rodColor: st.mode === 'netting' ? null : '#c98a4b',
          rodBend: st.tension ?? 0, bob: Math.sin(this.t * 2 + r.x) * 2, net: st.mode === 'netting',
        },
        bobber: st.bobber ? { x: st.bobber[0] * L.w, y: st.bobber[1] * L.h, dip: st.mode === 'bite' ? 0.9 : 0.1, bite: st.mode === 'bite' } : null,
        fish: st.fish && st.species ? { x: st.fish[0] * L.w, y: st.fish[1] * L.h, species: st.species, len: (st.pickle ? 150 : 50) * s, jumping: false, angle: 0, t: 0 } : null,
        tension: st.tension ?? 0.2,
        emote: r.emote,
        helpable: !!st.final,
      });
    }
    const ripples = this.mode === 'idle' || this.mode === 'paddling'
      ? L.spots[this.spot].ripples.map(([x, y], i) => ({ x, y, selected: i === this.selected && this.mode === 'idle' }))
      : [];
    return { t: this.t, capys, ripples, splashes: this.splashes, wake: this.wake, showSpotLabels: true, currentSpot: this.spot, pond: this.pond };
  }
}

/** On-screen length for a fish of this species and weight. */
export function fishLen(species: string, weight: number): number {
  const sp = speciesById(species);
  const frac = (weight - sp.min) / Math.max(0.001, sp.max - sp.min);
  if (sp.id === 'big_pickle') return 140 + 50 * frac;
  return 34 + sp.strength * 10 + frac * 26;
}
