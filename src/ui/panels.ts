// Menus that open over the pond or title: market, tackle shop, aquarium, journal, records.
import { COSMETICS, LURES, PONDS, RODS, SETTINGS, SPECIES, cosmeticById, lureById, rodById, speciesById, type CosmeticSlot, type SpeciesId } from '../game/balance';
import { ERROR_TEXT, aquarium, bulkSellable, formatWeight, livewell, purchaseBlock, type FishItem, type Snapshot } from '../game/economy';
import { drawCapy, drawFish, fishPreview, lookPreview } from '../render/art';
import { h, toast } from './dom';
import { sfx } from '../audio';
import type { Backend } from '../net/backend';

export interface PanelCtx {
  backend(): Backend;
  online: boolean;
  onlineHelp: string | null;
  rerender(): void;
  close(): void;
}

const busy = new WeakSet<HTMLElement>();
async function act(btn: HTMLElement, fn: () => Promise<unknown>, ctx: PanelCtx) {
  if (busy.has(btn)) return;
  busy.add(btn); btn.setAttribute('disabled', '');
  try { await fn(); } catch (e) { toast((e as Error).message, 'bad'); } finally { busy.delete(btn); btn.removeAttribute('disabled'); ctx.rerender(); }
}

function fishName(f: FishItem) { return speciesById(f.species).name; }

// ------------------------------------------------------------------ Market

export function marketPanel(ctx: PanelCtx): HTMLElement {
  const b = ctx.backend(); const p = b.state;
  const lw = livewell(p).sort((a, c) => c.value - a.value);
  const bulk = bulkSellable(p);
  const bulkTotal = bulk.reduce((a, f) => a + f.value, 0);
  const sellAllBtn = h('button', { class: 'arcade small gold', type: 'button', disabled: !bulk.length },
    bulk.length ? `Sell ${bulk.length} ordinary fish · +${bulkTotal}` : 'Nothing ordinary to sell');
  sellAllBtn.addEventListener('click', () => act(sellAllBtn, async () => {
    const r = await b.sell(null); sfx.coin(); toast(`Sold ${r.count} fish for ${r.coins} coins!`, 'good');
  }, ctx));
  return h('div', {},
    h('img', { class: 'panel-hero', src: 'assets/market.webp', alt: 'The fish market stall on the dock' }),
    h('p', { class: 'note' }, 'Fish are priced by species and weight. “Sell all” skips fish in your aquarium and legendary trophies. Selling never changes your journal or your records.'),
    h('div', { class: 'row', style: 'margin-bottom:12px' }, sellAllBtn,
      h('span', { class: 'sub' }, `Livewell: ${lw.length}/${SETTINGS.livewellSize}`)),
    lw.length ? h('div', { class: 'list' }, lw.map((f) => fishRow(f, ctx, 'market'))) : h('p', { class: 'empty' }, 'Your livewell is empty. Go catch something!'),
  );
}

function fishRow(f: FishItem, ctx: PanelCtx, where: 'market' | 'aquarium'): HTMLElement {
  const b = ctx.backend();
  const acts: HTMLElement[] = [];
  if (f.place === 'livewell') {
    const sell = h('button', { class: 'btn gold', type: 'button' }, `Sell +${f.value}`);
    sell.addEventListener('click', () => act(sell, async () => {
      if (f.trophy && !confirm(`Sell your ${fishName(f)} trophy for ${f.value} coins? Its snapshot goes with it.`)) return;
      await b.sell([f.id]); sfx.coin(); toast(`+${f.value} coins`, 'good');
    }, ctx));
    const show = h('button', { class: 'btn blue', type: 'button' }, 'Display');
    show.addEventListener('click', () => act(show, async () => { await b.display(f.id, true); toast(`${fishName(f)} is in the aquarium!`, 'good'); }, ctx));
    acts.push(show, sell);
  } else {
    const back = h('button', { class: 'btn ghost', type: 'button' }, 'To livewell');
    back.addEventListener('click', () => act(back, () => b.display(f.id, false), ctx));
    acts.push(back);
  }
  if (where === 'aquarium' && f.place === 'livewell') acts.pop();
  const badges = h('span', { class: 'badges' },
    f.trophy ? h('span', { class: 'badge gold' }, 'Trophy') : null,
    (p => p && p.best === f.weight ? h('span', { class: 'badge green' }, 'Personal best') : null)(b.state.journal[f.species]),
  );
  return h('div', { class: 'fishrow' }, fishPreview(f.species, 90),
    h('div', {}, h('div', { class: 'name' }, fishName(f)), h('div', { class: 'sub' }, `${formatWeight(f.weight)} · worth ${f.value}`), badges),
    h('div', { class: 'acts' }, acts));
}

// ------------------------------------------------------------------ Tackle shop

type ShopTab = 'rod' | 'lure' | CosmeticSlot;
let shopTab: ShopTab = 'rod';

export function shopPanel(ctx: PanelCtx): HTMLElement {
  const b = ctx.backend(); const p = b.state;
  const tabs: [ShopTab, string][] = [['rod', 'Rods'], ['lure', 'Lures'], ['friend', 'Capy’s Friends'], ['tube', 'Inner tubes'], ['shirt', 'Shirts'], ['hat', 'Hats']];
  const tabBar = h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, label]) => {
    const t = h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === shopTab) }, label);
    t.addEventListener('click', () => { shopTab = id; ctx.rerender(); });
    return t;
  }));
  const ids: string[] = shopTab === 'rod' ? RODS.map((r) => r.id) : shopTab === 'lure' ? LURES.map((l) => l.id) : COSMETICS.filter((c) => c.slot === shopTab).map((c) => c.id);
  const cards = ids.map((id) => shopCard(id, shopTab, ctx));
  const cur = rodById(p.rod); const lure = lureById(p.lure);
  return h('div', {},
    h('p', { class: 'note' }, `Equipped: ${cur.name} with ${lure.name}. Everything here is bought with coins you earn fishing, and gear is yours to keep.`),
    tabBar, h('div', { class: 'grid' }, cards));
}

function bar(label: string, v: number, max: number, cur: number, unit = '') {
  const pct = Math.min(100, (v / max) * 100);
  return h('div', { class: 'stat' }, h('span', {}, label), h('span', { class: 'bar' }, h('i', { class: v > cur ? 'up' : '', style: `width:${pct}%` })), h('span', {}, `${v}${unit}`));
}

function shopCard(id: string, tab: ShopTab, ctx: PanelCtx): HTMLElement {
  const b = ctx.backend(); const p = b.state;
  const owned = p.owned.includes(id);
  const equipped = [p.rod, p.lure, p.tube, p.shirt, p.hat, p.friend].includes(id);
  const block = purchaseBlock(p, id);
  let price = 0; let name = ''; let body: (HTMLElement | string)[] = [];
  let preview: HTMLElement;
  if (tab === 'rod') {
    const r = rodById(id); const cur = rodById(p.rod); price = r.price; name = r.name;
    preview = lookPreview({ tube: p.tube, shirt: p.shirt, hat: p.hat, friend: p.friend }, 120, r.color);
    body = [h('div', { class: 'sub' }, r.blurb), bar('Control', r.control, 2, cur.control), bar('Reel power', r.power, 2, cur.power), bar('Handles', r.capacity, 150, cur.capacity, ' lb')];
  } else if (tab === 'lure') {
    const l = lureById(id); price = l.price; name = l.name;
    preview = lureCanvas(l.color);
    const fx: string[] = [];
    for (const [sp, m] of Object.entries(l.species)) fx.push(`${speciesById(sp).name} ×${m}`);
    if (l.skew) fx.push('Bigger fish more often');
    if (l.pickle) fx.push(`Big Pickle ×${l.pickle}`);
    body = [h('div', { class: 'sub' }, l.blurb), h('div', { class: 'badges' }, (fx.length ? fx : ['No favourites']).map((t) => h('span', { class: 'badge blue' }, t)))];
  } else {
    const c = cosmeticById(id)!; price = c.price; name = c.name;
    const look = { tube: p.tube, shirt: p.shirt, hat: p.hat, friend: p.friend, [tab]: id };
    preview = lookPreview(look, 120, rodById(p.rod).color);
    body = [h('div', { class: 'sub' }, tab === 'friend'
      ? 'From CAPY KART. Fish as this friend; every tube, shirt and hat fits.'
      : 'Just for looks. Friends see it in online ponds.')];
  }
  let button: HTMLButtonElement;
  if (equipped) button = h('button', { class: 'btn', type: 'button', disabled: true }, '✓ Equipped');
  else if (owned) {
    button = h('button', { class: 'btn blue', type: 'button' }, 'Equip');
    button.addEventListener('click', () => act(button, async () => { await b.equip(id); sfx.tap(); }, ctx));
  } else {
    button = h('button', { class: 'btn gold', type: 'button', disabled: !!block }, price ? `Buy · ${price}` : 'Free');
    button.addEventListener('click', () => act(button, async () => { await b.buy(id); sfx.buy(); toast(`${name} is yours!`, 'good'); }, ctx));
  }
  const why = !owned && block === 'too_poor' ? h('div', { class: 'why' }, `Need ${price - p.coins} more coins`) : null;
  return h('div', { class: `card${equipped ? ' equipped' : ''}` }, preview, h('h4', {}, name),
    h('div', { class: 'badges' }, owned ? h('span', { class: 'badge green' }, 'Owned') : h('span', { class: 'badge gold' }, price ? `${price} coins` : 'Free')),
    ...body, why, button);
}

function lureCanvas(color: string): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = 240; c.height = 160; c.style.width = '120px'; c.style.height = '80px';
  const g = c.getContext('2d')!; g.scale(2, 2);
  g.fillStyle = '#e8f8ff'; g.fillRect(0, 0, 120, 80);
  g.strokeStyle = '#2a1640'; g.lineWidth = 3;
  g.beginPath(); g.ellipse(58, 40, 30, 14, -0.2, 0, 7); g.fillStyle = color; g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(78, 35, 5, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#2a1640'; g.beginPath(); g.arc(79, 35, 2, 0, 7); g.fill();
  g.beginPath(); g.moveTo(30, 46); g.quadraticCurveTo(18, 62, 28, 66); g.stroke();
  g.beginPath(); g.moveTo(88, 40); g.lineTo(108, 40); g.stroke();
  return c;
}

// ------------------------------------------------------------------ Aquarium

let tankRaf = 0;
export function stopTank() { cancelAnimationFrame(tankRaf); }

export function aquariumPanel(ctx: PanelCtx): HTMLElement {
  const b = ctx.backend(); const p = b.state;
  const shown = aquarium(p);
  const trophies = p.fish.filter((f) => f.snapshot);
  const tank = h('canvas', { 'aria-label': `Aquarium tank with ${shown.length} fish` }) as HTMLCanvasElement;
  requestAnimationFrame(() => runTank(tank, shown));
  const lw = livewell(p);
  return h('div', {},
    trophies.length ? h('div', {}, h('h3', {}, '📸 Trophy wall'), h('div', { class: 'photos' }, trophies.map((f) => h('figure', { class: 'photo', style: 'margin:0' }, snapshotCanvas(f.snapshot!, 240), h('p', {}, snapshotCaption(f.snapshot!)))))) : null,
    h('div', { class: 'tank-wrap' }, tank),
    h('p', { class: 'sub', style: 'margin:8px 0 14px' }, `${shown.length}/${SETTINGS.aquariumSize} on display. Displayed fish are never sold by “Sell all”.`),
    h('h3', {}, 'On display'),
    shown.length ? h('div', { class: 'list' }, shown.map((f) => fishRow(f, ctx, 'aquarium'))) : h('p', { class: 'empty' }, 'Nothing on display yet. Pick fish from your livewell below.'),
    h('h3', { style: 'margin-top:16px' }, 'Livewell'),
    lw.length ? h('div', { class: 'list' }, lw.map((f) => fishRow(f, ctx, 'aquarium'))) : h('p', { class: 'empty' }, 'Your livewell is empty.'),
  );
}

function runTank(c: HTMLCanvasElement, fish: FishItem[]) {
  stopTank();
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = c.clientWidth || 600, hgt = c.clientHeight || 280;
  c.width = w * dpr; c.height = hgt * dpr;
  const g = c.getContext('2d')!;
  const swimmers = fish.map((f, i) => ({ f, x: Math.random() * w, y: 50 + (i * 53) % (hgt - 90), v: (20 + Math.random() * 25) * (Math.random() < 0.5 ? -1 : 1), ph: Math.random() * 6 }));
  const bubbles = Array.from({ length: 24 }, () => ({ x: Math.random() * w, y: Math.random() * hgt, r: 2 + Math.random() * 4 }));
  let last = performance.now();
  const frame = (now: number) => {
    if (!c.isConnected) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = g.createLinearGradient(0, 0, 0, hgt); bg.addColorStop(0, '#5fe0f0'); bg.addColorStop(1, '#0b6f9a');
    g.fillStyle = bg; g.fillRect(0, 0, w, hgt);
    g.fillStyle = 'rgba(255,255,255,.08)';
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(i * w / 5 + Math.sin(now / 2000 + i) * 20, 0); g.lineTo(i * w / 5 + 40, 0); g.lineTo(i * w / 5 - 60, hgt); g.lineTo(i * w / 5 - 100, hgt); g.fill(); }
    // sand, rocks, plants
    g.fillStyle = '#e9cf8a'; g.beginPath(); g.moveTo(0, hgt); for (let x = 0; x <= w; x += 30) g.lineTo(x, hgt - 22 - Math.sin(x / 50) * 6); g.lineTo(w, hgt); g.fill();
    g.fillStyle = '#8d7fae'; for (const x of [0.15, 0.62, 0.85]) { g.beginPath(); g.moveTo(w * x - 50, hgt - 15); g.lineTo(w * x - 20, hgt - 70); g.lineTo(w * x + 30, hgt - 55); g.lineTo(w * x + 50, hgt - 15); g.fill(); }
    g.strokeStyle = '#3fa34a'; g.lineWidth = 5; for (const x of [0.08, 0.3, 0.5, 0.75, 0.95]) { g.beginPath(); g.moveTo(w * x, hgt - 15); g.quadraticCurveTo(w * x + Math.sin(now / 700 + x * 9) * 14, hgt - 70, w * x + Math.sin(now / 900 + x) * 8, hgt - 120); g.stroke(); }
    for (const bb of bubbles) { bb.y -= dt * 30; if (bb.y < -5) { bb.y = hgt; bb.x = Math.random() * w; } g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5; g.beginPath(); g.arc(bb.x + Math.sin(bb.y / 15) * 3, bb.y, bb.r, 0, 7); g.stroke(); }
    for (const s of swimmers) {
      s.x += s.v * dt; s.ph += dt * 6;
      const len = Math.min(170, 46 + Math.sqrt(s.f.weight) * 14);
      if (s.x > w + len) s.v = -Math.abs(s.v); if (s.x < -len) s.v = Math.abs(s.v);
      drawFish(g, s.x, s.y + Math.sin(s.ph / 3) * 6, len, s.f.species, { flip: s.v > 0 ? 1 : -1, wiggle: s.ph });
    }
    if (!fish.length) { g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '900 18px Nunito'; g.textAlign = 'center'; g.fillText('Your tank is waiting for its first fish', w / 2, hgt / 2); }
    tankRaf = requestAnimationFrame(frame);
  };
  tankRaf = requestAnimationFrame(frame);
}

export function snapshotCaption(s: Snapshot) {
  const when = new Date(s.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return `Big Pickle · ${formatWeight(s.weight)} · landed by ${s.landedBy}${s.helper ? `, netted by ${s.helper}` : ''} · ${when}`;
}

/** The group photo: everyone in the pond around Big Pickle (or a solo shot). */
export function snapshotCanvas(s: Snapshot, width = 420): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const hgt = Math.round(width * 0.62); const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = width * dpr; c.height = hgt * dpr; c.style.width = `${width}px`; c.style.maxWidth = '100%';
  const g = c.getContext('2d')!; g.scale(dpr, dpr);
  const sky = g.createLinearGradient(0, 0, 0, hgt); sky.addColorStop(0, '#ff9ec7'); sky.addColorStop(0.45, '#ffc77a'); sky.addColorStop(0.46, '#5fe0e8'); sky.addColorStop(1, '#1aa3c6');
  g.fillStyle = sky; g.fillRect(0, 0, width, hgt);
  g.fillStyle = '#ffe28a'; g.beginPath(); g.arc(width * 0.8, hgt * 0.38, width * 0.07, 0, 7); g.fill();
  const sc = width / 420;
  drawFish(g, width * 0.5, hgt * 0.36, 190 * sc, 'big_pickle', { angle: -0.15 });
  const n = Math.max(1, s.members.length);
  s.members.slice(0, 8).forEach((m, i) => {
    const x = width * ((i + 1) / (Math.min(n, 8) + 1));
    const y = hgt * (0.8 + (i % 2) * 0.06);
    drawCapy(g, x, y, sc * (n > 4 ? 0.55 : 0.7), { tube: m.tube, shirt: m.shirt, hat: m.hat, friend: m.friend }, { happy: true, facing: x < width / 2 ? 1 : -1, net: m.name === s.helper, rodColor: m.name === s.landedBy ? '#ffc21a' : null });
  });
  g.fillStyle = 'rgba(42,22,64,.75)'; g.fillRect(0, 0, width, 26 * sc);
  g.fillStyle = '#fff'; g.font = `900 ${Math.round(14 * sc)}px Nunito`; g.textAlign = 'center';
  g.fillText(s.solo ? `Solo trophy · ${formatWeight(s.weight)}` : `Group snapshot · ${formatWeight(s.weight)}`, width / 2, 18 * sc);
  return c;
}

// ------------------------------------------------------------------ Journal

export function journalPanel(ctx: PanelCtx): HTMLElement {
  const p = ctx.backend().state;
  const found = SPECIES.filter((s) => (p.journal[s.id]?.caught ?? 0) > 0).length;
  return h('div', {},
    h('p', { class: 'note' }, `${found} of ${SPECIES.length} species caught. Each species stays in your journal forever, even after you sell the fish.`),
    h('div', { class: 'journal-grid' }, SPECIES.map((s) => {
      const j = p.journal[s.id];
      const caught = (j?.caught ?? 0) > 0;
      const seen = caught || (j?.assists ?? 0) > 0;
      return h('div', { class: 'card' },
        fishPreview(s.id, 150, seen ? 1 : 0.3),
        h('h4', {}, seen ? s.name : '???'),
        h('div', { class: 'badges' },
          h('span', { class: `badge ${s.rarity === 'legendary' ? 'gold' : s.rarity === 'rare' ? 'pink' : s.rarity === 'uncommon' ? 'blue' : ''}` }, s.rarity),
          h('span', { class: 'badge' }, s.home === 'event' ? 'Pond-wide event' : `${PONDS[s.pond].spots[s.home].name}${s.pond === 'lagoon' ? ' · Lagoon' : ''}`)),
        h('div', { class: 'sub' }, seen ? s.fightText : 'Not discovered yet'),
        caught ? h('div', { class: 'sub' }, `Caught ${j!.caught} · best ${formatWeight(j!.best)}`) : null,
        j?.assists ? h('div', { class: 'sub' }, `🥅 Net assists: ${j.assists}`) : null,
      );
    })));
}

// ------------------------------------------------------------------ Records

let recordSpecies: SpeciesId = 'sunfish';
export function recordsPanel(ctx: PanelCtx): HTMLElement {
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Species' }, SPECIES.map((s) => {
    const t = h('button', { type: 'button', role: 'tab', 'aria-selected': String(s.id === recordSpecies) }, s.name);
    t.addEventListener('click', () => { recordSpecies = s.id; ctx.rerender(); });
    return t;
  }));
  const body = h('div', {}, h('p', { class: 'empty' }, 'Loading the board…'));
  const sp = speciesById(recordSpecies);
  if (!ctx.online) {
    const p = ctx.backend().state;
    const best = p.journal[recordSpecies]?.best;
    body.replaceChildren(
      h('p', { class: 'note' }, ctx.onlineHelp ?? 'Public records need the online pond.'),
      h('div', { class: 'mybest' }, best ? `Your Offline Practice best ${sp.name}: ${formatWeight(best)}` : `No ${sp.name} in Offline Practice yet.`));
  } else {
    ctx.backend().records(recordSpecies).then((r) => {
      if (!r || recordSpecies !== sp.id) return;
      if (!r.top.length) {
        body.replaceChildren(h('p', { class: 'empty' }, `No ${sp.name} on the board yet. Be the first!`));
        return;
      }
      const inTop = r.top.some((x) => x.me);
      body.replaceChildren(...([
        h('table', { class: 'records-table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Rank'), h('th', {}, 'Angler'), h('th', { style: 'text-align:right' }, 'Weight'))),
          h('tbody', {}, r.top.map((x) => h('tr', { class: x.me ? 'me' : '' },
            h('td', {}, x.rank <= 3 ? ['🥇', '🥈', '🥉'][x.rank - 1] : `#${x.rank}`), h('td', {}, x.name + (x.me ? ' (you)' : '')), h('td', {}, formatWeight(x.weight)))))),
        r.me && !inTop ? h('div', { class: 'mybest' }, `Your best: ${formatWeight(r.me.weight)} · rank #${r.me.rank}`) : null,
        r.me && inTop ? h('div', { class: 'mybest' }, `You're #${r.me.rank} on the ${sp.name} board!`) : null,
        !r.me ? h('div', { class: 'mybest' }, `Land a ${sp.name} online to get on this board.`) : null,
      ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => !!x));
    }).catch((e: Error) => body.replaceChildren(h('p', { class: 'empty' }, `Couldn't load records: ${e.message}`)));
  }
  return h('div', {},
    h('p', { class: 'note' }, 'All-time biggest fish of each species. One record per angler; a bigger catch replaces your old one. Ties go to whoever caught it first.'),
    tabs, h('h3', {}, `${sp.name} · top 10`), body);
}

export { ERROR_TEXT };

// ------------------------------------------------------------------ Events: daily challenges + weekly tournament

let eventsTab: 'daily' | 'tournament' = 'daily';

function untilText(ms: number): string {
  const left = Math.max(0, ms - Date.now());
  const d = Math.floor(left / 86_400_000), h = Math.floor(left / 3_600_000) % 24, m = Math.floor(left / 60_000) % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export function eventsPanel(ctx: PanelCtx, onClaimed: () => void): HTMLElement {
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, ([['daily', '📅 Daily challenges'], ['tournament', '🏆 Weekly tournament']] as const).map(([id, label]) => {
    const t = h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === eventsTab) }, label);
    t.addEventListener('click', () => { eventsTab = id; ctx.rerender(); });
    return t;
  }));
  const body = h('div', {}, h('p', { class: 'empty' }, 'Loading…'));
  const b = ctx.backend();
  if (eventsTab === 'daily') {
    b.daily().then((v) => {
      const next = (v.day + 1) * 86_400_000;
      body.replaceChildren(
        h('p', { class: 'note' }, `Three new challenges every day, the same for everyone. New ones in ${untilText(next)}.`),
        h('div', { class: 'list' }, v.challenges.map((c) => {
          const pct = Math.round((c.progress / c.n) * 100);
          let btn: HTMLElement;
          if (c.claimed) btn = h('span', { class: 'badge green' }, '✓ Collected');
          else if (c.done) {
            btn = h('button', { class: 'btn gold', type: 'button' }, `Collect ${c.reward}`);
            btn.addEventListener('click', () => act(btn, async () => { const r = await b.claimDaily(c.idx); sfx.coin(); toast(`+${r.coins} coins!`, 'good'); onClaimed(); }, ctx));
          } else btn = h('span', { class: 'badge gold' }, `${c.reward} coins`);
          return h('div', { class: 'challenge' + (c.done ? ' done' : '') },
            h('div', { class: 'challenge-text' }, h('b', {}, c.text), h('div', { class: 'meter-line' }, h('i', { style: `width:${pct}%` })), h('span', { class: 'sub' }, `${c.progress} / ${c.n}`)),
            btn);
        })),
        h('p', { class: 'sub', style: 'margin-top:10px' }, b.mode === 'offline' ? 'Offline Practice keeps its own challenge progress on this device. Net assists only count online.' : 'Progress counts fish you land today (UTC).'),
      );
    }).catch((e: Error) => body.replaceChildren(h('p', { class: 'empty' }, e.message)));
  } else if (!ctx.online) {
    body.replaceChildren(h('p', { class: 'note' }, ctx.onlineHelp ?? 'Weekly tournaments need the online pond.'));
  } else {
    b.tournament().then((v) => {
      if (!v) return;
      const sp = speciesById(v.species);
      const parts: (HTMLElement | null)[] = [];
      if (v.last && v.last.prize > 0) {
        const lastSp = speciesById(v.last.species).name;
        if (v.last.claimed) parts.push(h('p', { class: 'note' }, `Last week you came #${v.last.rank} in the ${lastSp} tournament. Prize collected!`));
        else {
          const claim = h('button', { class: 'arcade small gold', type: 'button' }, `Collect ${v.last.prize} coins`);
          claim.addEventListener('click', () => act(claim, async () => { const r = await b.claimTournament(); sfx.fanfare(); toast(`+${r.coins} coins!`, 'good'); onClaimed(); }, ctx));
          parts.push(h('div', { class: 'prize-box' }, h('b', {}, `🏅 You came #${v.last.rank} in last week's ${lastSp} tournament!`), claim));
        }
      }
      const [p1, p2, p3, rest] = [600, 400, 250, 100];
      parts.push(
        h('div', { class: 'tourney-head' }, fishPreview(v.species, 150),
          h('div', {}, h('h3', {}, `Biggest ${sp.name}`), h('p', { class: 'sub' }, `This week's tournament ends in ${untilText(v.endsAt)}. Catch ${/^[aeiou]/i.test(sp.name) ? 'an' : 'a'} ${sp.name} ${sp.pond === 'lagoon' ? 'in the Moonlight Lagoon' : 'in the Tropical Pond'}: your heaviest one this week counts.`),
            h('div', { class: 'badges' }, h('span', { class: 'badge gold' }, `🥇 ${p1}`), h('span', { class: 'badge' }, `🥈 ${p2}`), h('span', { class: 'badge' }, `🥉 ${p3}`), h('span', { class: 'badge blue' }, `4th–10th ${rest}`)))),
        v.top.length
          ? h('table', { class: 'records-table' }, h('tbody', {}, v.top.map((x) => h('tr', { class: x.me ? 'me' : '' },
              h('td', {}, x.rank <= 3 ? ['🥇', '🥈', '🥉'][x.rank - 1] : `#${x.rank}`), h('td', {}, x.name + (x.me ? ' (you)' : '')), h('td', {}, formatWeight(x.weight))))))
          : h('p', { class: 'empty' }, `No ${sp.name} entered yet this week. Be the first!`),
        h('div', { class: 'mybest' }, v.me ? `Your best this week: ${formatWeight(v.me.weight)} · #${v.me.rank}` : `Catch ${/^[aeiou]/i.test(sp.name) ? 'an' : 'a'} ${sp.name} to enter.`),
      );
      body.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
    }).catch((e: Error) => body.replaceChildren(h('p', { class: 'empty' }, e.message)));
  }
  return h('div', {}, tabs, body);
}
