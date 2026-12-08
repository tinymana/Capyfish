// Capy Fish: app shell. Title → pond, menus, online/offline backend, friends' ponds.
import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-900.css';
import './style.css';
import { PONDS, SETTINGS, SPECIES, speciesById, type SpotId } from './game/balance';
import { lagoonOpen, speciesCaught } from './game/economy';
import { formatWeight, type Snapshot } from './game/economy';
import { EMOTES, Session } from './game/session';
import { OfflineBackend, type Backend, type CastInfo, type LandInfo } from './net/backend';
import { connectOnline, ONLINE_HELP, onlineConfigured, type OnlineStatus } from './net/supabase';
import { Room, type Member } from './net/room';
import { fishPreview, loadModels, modelsReady } from './render/art';
import { $, h, toast } from './ui/dom';
import { aquariumPanel, eventsPanel, journalPanel, marketPanel, recordsPanel, shopPanel, snapshotCanvas, snapshotCaption, stopTank, type PanelCtx } from './ui/panels';
import { isMuted, music, setMuted, sfx } from './audio';

const ICONS: Record<string, string> = {
  hook: '<svg viewBox="0 0 48 48"><path d="M30 6v22a10 10 0 0 1-20 0v-4" fill="none" stroke="#2a1640" stroke-width="9" stroke-linecap="round"/><path d="M30 6v22a10 10 0 0 1-20 0v-4" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><path d="m6 26 4-6 4 6" fill="#fff" stroke="#2a1640" stroke-width="3" stroke-linejoin="round"/><circle cx="30" cy="6" r="4" fill="#fff" stroke="#2a1640" stroke-width="3"/></svg>',
  friends: '<svg viewBox="0 0 48 48"><g fill="#fff" stroke="#2a1640" stroke-width="3"><circle cx="12" cy="17" r="6"/><circle cx="36" cy="17" r="6"/><path d="M2 38c0-8 5-12 10-12s10 4 10 12z"/><path d="M26 38c0-8 5-12 10-12s10 4 10 12z"/><circle cx="24" cy="14" r="7.5"/><path d="M11 42c0-10 6-15 13-15s13 5 13 15z"/></g></svg>',
  fish: '<svg viewBox="0 0 48 48"><path d="M44 24c-6 9-15 12-24 9l-12 7 3-12-3-12 12 7c9-3 18 0 24 9z" fill="#fff" stroke="#2a1640" stroke-width="3.5" stroke-linejoin="round"/><circle cx="34" cy="21" r="3" fill="#2a1640"/></svg>',
};
document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => { el.innerHTML = ICONS[el.dataset.icon!] ?? ''; });

// ------------------------------------------------------------------ backends

const params = new URLSearchParams(location.search);
const forceOffline = params.get('offline') === '1';
let offline: OfflineBackend | null = null;
let online: OnlineStatus | null = null;
let preferOffline = forceOffline || localStorage.getItem('capyfish.preferOffline') === '1';
const getOffline = () => (offline ??= new OfflineBackend());
const backend = (): Backend => (!preferOffline && online?.ok ? online.backend : getOffline());
const onlineHelp = () => (online && !online.ok ? ONLINE_HELP[online.reason] : null);

// ------------------------------------------------------------------ screens

const title = $('#screen-title');
const pond = $('#screen-pond');
const canvas = $<HTMLCanvasElement>('#pond');
let room: Room | null = null;
let roomStatus: 'connected' | 'reconnecting' | 'closed' | null = null;

const hud = {
  update: (s: Session) => updateHud(s),
  result: (info: LandInfo, cast: CastInfo) => { showResult(info, cast); window.setTimeout(() => void checkEvents(true), 600); },
  snapped: (cast: CastInfo, why: 'snapped' | 'escaped') => {
    const sp = speciesById(cast.species);
    toast(why === 'snapped'
      ? (cast.pickle ? 'SNAP! Big Pickle broke the line! A stronger rod helps.' : `SNAP! The ${sp.name} broke the line. Let go when the bar turns red!`)
      : `The ${sp.name} swam off with your bobber. Keep reeling between its runs!`, 'bad', 3200, false);
  },
  message: (t: string, k: 'info' | 'good' | 'bad' = 'info') => toast(t, k),
  banner: (t: string, ms = 2600) => banner(t, ms),
};
const stage = $('.pond-stage');
const session = new Session(canvas, getOffline(), hud, stage);

// Load the CAPY KART 3D models and pond in the background; the 2D pond is used until then
// (and if the device has no WebGL).
let pond3dStarted = false;
void loadModels().then(() => {
  refreshPanel();
  if (!modelsReady() || pond3dStarted) return;
  pond3dStarted = true;
  void import('./render/pond3d').then(({ Pond3D }) => {
    try {
      const c3 = document.createElement('canvas');
      c3.className = 'pond3d';
      stage.appendChild(c3);
      session.setRenderer(new Pond3D(c3));
      canvas.style.display = 'none';
    } catch (e) { console.warn('3D pond unavailable, using 2D', e); }
  });
});

function showTitle() {
  music.setLevel(0.55);
  session.stop();
  pond.hidden = true; title.hidden = false;
  updateStatus();
}

async function goFishing() {
  sfx.tap();
  title.hidden = true; pond.hidden = false;
  music.setLevel(0.22);
  session.backend = backend();
  session.start();
  updateHud(session);
  if (session.catches === 0 && !session.backend.state.fish.length) toast('Tap a glowing ripple to cast!', 'info', 3500);
}

let bannerTimer = 0;
function banner(text: string, ms: number) {
  const b = $('#banner'); b.textContent = text; b.classList.add('show');
  clearTimeout(bannerTimer); bannerTimer = window.setTimeout(() => b.classList.remove('show'), ms);
}

function updateStatus() {
  const st = $('#status');
  const b = backend();
  if (!online) st.textContent = onlineConfigured && !forceOffline ? 'Connecting to the online pond…' : 'Offline Practice · saved on this device';
  else if (b.mode === 'online') {
    st.replaceChildren(`Online as ${b.state.name} · your catches count on the Records boards · `,
      h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); setPreferOffline(true); } }, 'switch to Offline Practice'));
  } else if (forceOffline) {
    st.textContent = 'Offline Practice · saved on this device';
  } else {
    st.replaceChildren(`Offline Practice · separate save on this device. ${onlineHelp() ?? ''} `,
      online.ok ? h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); setPreferOffline(false); } }, 'Go online') : '',
      !online.ok && onlineConfigured ? h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); void retryOnline(); } }, 'Try again') : '');
  }
  const muteBtn = document.querySelector('.mute-btn');
  if (muteBtn) muteBtn.textContent = isMuted() ? '🔇 Sound off' : '🔊 Sound on';
  $('#btn-mute').textContent = isMuted() ? '🔇' : '🔊';
  const musicBtn = document.querySelector('.music-btn');
  if (musicBtn) musicBtn.textContent = music.on ? '🎵 Music on' : '🎵 Music off';
  $('#btn-music').textContent = music.on ? '🎵' : '🔕';
  $('#btn-music').setAttribute('aria-pressed', String(music.on));
}

function setPreferOffline(v: boolean) {
  if (room && v) { toast('Leave your friends’ pond first.'); return; }
  preferOffline = v;
  localStorage.setItem('capyfish.preferOffline', v ? '1' : '0');
  session.backend = backend();
  updateStatus();
}

async function retryOnline() {
  $('#status').textContent = 'Connecting to the online pond…';
  online = await connectOnline(true);
  afterOnline();
}

function afterOnline() {
  void checkEvents();
  if (online?.ok) online.backend.subscribe(() => { updateHud(session); refreshPanel(); updateStatus(); });
  if (!session['running']) session.backend = backend();
  updateStatus();
  const code = params.get('pond');
  if (code && online?.ok) { openPanel('friends'); void joinRoom(code); }
}

// ------------------------------------------------------------------ HUD

const reelBtn = $<HTMLButtonElement>('#reel');
function updateHud(s: Session) {
  const p = s.backend.state;
  const coins = $('#hud-coins');
  if (coins.textContent !== String(p.coins)) { coins.textContent = String(p.coins); coins.classList.remove('bump'); void coins.offsetWidth; coins.classList.add('bump'); }
  $('#hud-mode').innerHTML = room
    ? `<b>POND ${room.code}</b> · ${room.members.length}/8${roomStatus === 'reconnecting' ? ' · reconnecting…' : ''}`
    : s.backend.mode === 'online' ? `<b>ONLINE</b> · ${escapeHtml(p.name)}` : '<b>OFFLINE PRACTICE</b>';
  const pondInfo = PONDS[s.pond];
  const icons: Record<string, string> = s.pond === 'lagoon' ? { dock: '🌙', lily: '🪸', waterfall: '✨' } : { dock: '⚓', lily: '🪷', waterfall: '💧' };
  document.querySelectorAll<HTMLButtonElement>('#spots button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.spot === s.spot));
    const label = `${icons[b.dataset.spot!]} ${pondInfo.spots[b.dataset.spot as SpotId].name}`;
    if (b.textContent !== label) b.textContent = label;
  });
  const chip = $('#pond-chip');
  const other = s.pond === 'tropical' ? 'lagoon' : 'tropical';
  const open = other === 'tropical' || lagoonOpen(p);
  const chipText = other === 'lagoon'
    ? (open ? '🌙 Go to Moonlight Lagoon' : `🔒 Lagoon: ${speciesCaught(p)}/${SETTINGS.lagoonUnlock} species`)
    : '🌴 Back to Tropical Pond';
  if (chip.textContent !== chipText) chip.textContent = chipText;
  chip.classList.toggle('night', s.pond === 'lagoon');
  chip.hidden = s.mode === 'fight' || s.mode === 'landing';
  const hint = $('#hint');
  const f = s.fight?.s;
  let text = ''; let cls = '';
  switch (s.mode) {
    case 'idle': text = 'Tap a ripple to cast'; break;
    case 'paddling': text = 'Paddling…'; break;
    case 'casting': case 'waiting': text = 'Watch the bobber…'; break;
    case 'bite': text = 'BITE! Press and hold!'; cls = 'alert'; break;
    case 'fight':
      if (f!.tension > 0.85) { text = 'Too tight! Let go!'; cls = 'warn'; }
      else if (f!.running) { text = s.fight!.species.fight === 'lap' ? 'Big Pickle is towing you! Ease off!' : 'It’s running! Ease off!'; cls = 'warn'; }
      else text = s.fight!.species.fight === 'lap' && f!.lap < 1 ? `Hold on! Lap ${Math.round(f!.lap * 100)}%` : 'Hold to reel it in';
      break;
    case 'landing': text = 'Landing…'; break;
    case 'netting': text = 'Paddling over with the net…'; break;
  }
  hint.textContent = text; hint.className = `hint ${cls}`;
  const fighting = s.mode === 'fight' || s.mode === 'bite';
  reelBtn.hidden = !fighting;
  reelBtn.classList.toggle('bite', s.mode === 'bite');
  reelBtn.classList.toggle('on', s.holding && fighting);
  $('#meter').hidden = s.mode !== 'fight';
  $('#distance').hidden = s.mode !== 'fight';
  if (f) {
    const fill = $('#meter-fill'); const state = $('#meter-state');
    const level = f.tension > 0.85 ? 'high' : f.tension > 0.6 ? 'mid' : '';
    fill.style.height = `${Math.min(100, f.tension * 100)}%`; fill.className = level;
    state.textContent = level === 'high' ? 'LET GO!' : level === 'mid' ? 'CAREFUL' : 'OK'; state.className = `meter-state ${level}`;
    $('#distance-fish').style.left = `${Math.min(100, Math.max(0, f.distance * 100 / 1.2))}%`;
  }
  $('#friends-bar').hidden = !room;
  const cheerOff = !room || s.mode === 'bite' || s.mode === 'fight' || s.mode === 'landing';
  if (cheerOff && !$('#emotes').hidden) showCheers(false);
  $('#cheer').hidden = cheerOff;
  const target = room ? s.helpTarget() : null;
  $('#btn-net').hidden = !target || s.mode === 'fight' || s.mode === 'netting' || s.mode === 'landing';
  if (target) $('#btn-net').textContent = `🥅 Grab Net · help ${target.st.name}`;
}

function escapeHtml(t: string) { return t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); }

// pointer + keyboard input
stage.addEventListener('pointerdown', (e) => {
  const r = stage.getBoundingClientRect();
  const wasOpen = !$('#emotes').hidden;
  if (wasOpen) showCheers(false);
  if (session.mode === 'bite' || session.mode === 'fight') { session.press(); stage.setPointerCapture(e.pointerId); updateHud(session); return; }
  if (wasOpen && session.isMe(e.clientX - r.left, e.clientY - r.top)) return; // tapping your capy again just closes it
  session.tapScreen(e.clientX - r.left, e.clientY - r.top);
});
const releaseAll = () => { session.release(); reelBtn.classList.remove('on'); };
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) stage.addEventListener(ev, releaseAll);
reelBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); reelBtn.setPointerCapture(e.pointerId); session.press(); reelBtn.classList.add('on'); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) reelBtn.addEventListener(ev, releaseAll);
reelBtn.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
window.addEventListener('resize', () => { if (!pond.hidden) session.resize(); });

window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Escape') { if (!$('#modal').hidden) closeModal(); else if (!$('#panel').hidden) closePanel(); else if (!pond.hidden) showTitle(); return; }
  if (pond.hidden || !$('#panel').hidden || !$('#modal').hidden) return;
  if (e.code === 'Space' || e.key === 'Enter') {
    e.preventDefault();
    if (e.repeat) return;
    if (session.mode === 'idle') session.castSelected();
    else session.press();
    updateHud(session);
  } else if (e.key === 'ArrowLeft') session.cycleRipple(-1);
  else if (e.key === 'ArrowRight') session.cycleRipple(1);
  else if (e.key === '1' || e.key === '2' || e.key === '3') session.setSpot((['dock', 'lily', 'waterfall'] as SpotId[])[Number(e.key) - 1]);
  else if (e.key.toLowerCase() === 'm') openPanel('market');
  else if (e.key.toLowerCase() === 't') openPanel('shop');
  else if (e.key.toLowerCase() === 'a') openPanel('aquarium');
  else if (e.key.toLowerCase() === 'r') openPanel('records');
  else if (e.key.toLowerCase() === 'j') openPanel('journal');
  else if (e.key.toLowerCase() === 'n') session.grabNet();
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.key === 'Enter') releaseAll(); });

document.querySelectorAll<HTMLButtonElement>('#spots button').forEach((b) => b.addEventListener('click', () => { sfx.tap(); session.setSpot(b.dataset.spot as SpotId); }));
$('#pond-chip').addEventListener('click', () => { sfx.tap(); session.setPond(session.pond === 'tropical' ? 'lagoon' : 'tropical'); updateHud(session); });
document.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach((b) => b.addEventListener('click', () => openPanel(b.dataset.panel as PanelId)));
$('#btn-home').addEventListener('click', () => { sfx.tap(); showTitle(); });
$('#btn-mute').addEventListener('click', () => { setMuted(!isMuted()); updateStatus(); });
$('#btn-music').addEventListener('click', () => { music.set(!music.on); updateStatus(); });
$('#btn-net').addEventListener('click', () => { session.grabNet(); updateHud(session); });
// Cheers: a small button on the right (or tap your own capy) opens the emote picker; picking one closes it.
function showCheers(open: boolean) {
  const list = $('#emotes'), btn = $('#btn-cheer');
  if (open && $('#cheer').hidden === true) return;
  if (open && list.hidden === true) sfx.tap();
  list.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
}
$('#emotes').replaceChildren(...EMOTES.map((em) => h('button', { type: 'button', 'aria-label': `Cheer ${em}`, onclick: () => { session.emote(em); showCheers(false); } }, em)));
$('#btn-cheer').addEventListener('click', () => showCheers($('#emotes').hidden === true));
session.onTapMe = () => showCheers($('#emotes').hidden === true);

title.addEventListener('click', (e) => {
  const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
  if (!act) return;
  if (act === 'go') void goFishing();
  else if (act === 'friends') openPanel('friends');
  else if (act === 'aquarium') openPanel('aquarium');
  else if (act === 'records') openPanel('records');
  else if (act === 'events') openPanel('events');
  else if (act === 'journal') openPanel('journal');
  else if (act === 'shop') openPanel('shop');
  else if (act === 'mute') { setMuted(!isMuted()); updateStatus(); }
  else if (act === 'music') { music.set(!music.on); updateStatus(); }
});

// ------------------------------------------------------------------ panels

type PanelId = 'market' | 'shop' | 'aquarium' | 'journal' | 'records' | 'friends' | 'events';
let openId: PanelId | null = null;
const PANELS: Record<PanelId, { title: string; color: string; render: (c: PanelCtx) => HTMLElement }> = {
  market: { title: 'Fish Market', color: 'gold', render: marketPanel },
  shop: { title: 'Tackle Shop', color: 'purple', render: shopPanel },
  aquarium: { title: 'Aquarium', color: '', render: aquariumPanel },
  journal: { title: 'Fishing Journal', color: 'green', render: journalPanel },
  records: { title: 'Records', color: 'gold', render: recordsPanel },
  events: { title: 'Events', color: 'green', render: (c) => eventsPanel(c, () => void checkEvents()) },
  friends: { title: 'Fish with Friends', color: 'purple', render: () => friendsPanel() },
};
const panelCtx: PanelCtx = {
  backend,
  get online() { return backend().mode === 'online'; },
  get onlineHelp() { return onlineHelp() ?? (preferOffline && online?.ok ? 'You’re in Offline Practice. Go online from the title screen to see the public boards.' : null); },
  rerender: () => refreshPanel(),
  close: () => closePanel(),
};

function openPanel(id: PanelId) {
  releaseAll();
  sfx.open();
  openId = id;
  $('#panel').hidden = false;
  $('#panel-title').textContent = PANELS[id].title;
  $('.panel-head').className = `panel-head ${PANELS[id].color}`;
  refreshPanel();
  $('#panel-close').focus();
}
let scrollKeep = 0;
function refreshPanel() {
  if (!openId) return;
  const body = $('#panel-body');
  scrollKeep = body.scrollTop;
  stopTank();
  body.replaceChildren(PANELS[openId].render(panelCtx));
  body.scrollTop = scrollKeep;
  $('#panel-coins').textContent = `🪙 ${backend().state.coins}`;
  updateHud(session);
}
function closePanel() { openId = null; stopTank(); $('#panel').hidden = true; if (!title.hidden) updateStatus(); void checkEvents(); }

// A red dot on Events when a daily challenge or a tournament prize is ready to collect.
let lastDone = -1;
async function checkEvents(announce = false) {
  try {
    const b = backend();
    const d = await b.daily();
    const ready = d.challenges.filter((c) => c.done && !c.claimed).length;
    const done = d.challenges.filter((c) => c.done).length;
    if (announce && lastDone >= 0 && done > lastDone) toast('Daily challenge complete! Collect your coins in Events.', 'good', 3500);
    lastDone = done;
    let prize = false;
    if (b.mode === 'online') { const t = await b.tournament().catch(() => null); prize = !!(t?.last && t.last.prize > 0 && !t.last.claimed); }
    const dot = ready > 0 || prize;
    $('#btn-events').classList.toggle('dot', dot);
    document.querySelector('[data-act="events"]')?.classList.toggle('dot', dot);
  } catch { /* offline or not set up yet */ }
}
$('#panel-close').addEventListener('click', closePanel);
$('#panel').addEventListener('click', (e) => { if (e.target === $('#panel')) closePanel(); });
getOffline().subscribe(() => { updateHud(session); refreshPanel(); });

// ------------------------------------------------------------------ results + snapshots

function openModal(...children: (HTMLElement | null)[]) {
  releaseAll();
  $('#modal-box').replaceChildren(...children.filter(Boolean) as HTMLElement[]);
  $('#modal').hidden = false;
  ($('#modal-box').querySelector('button') as HTMLElement | null)?.focus();
}
function closeModal() { $('#modal').hidden = true; }
$('#modal').addEventListener('click', (e) => { if (e.target === $('#modal')) closeModal(); });

function showResult(info: LandInfo, cast: CastInfo) {
  const fish = info.fish;
  const sp = speciesById(cast.species);
  const badges: HTMLElement[] = [];
  if (info.firstCatch) badges.push(h('span', { class: 'badge pink' }, 'New species!'));
  if (info.personalBest && !info.firstCatch) badges.push(h('span', { class: 'badge green' }, `Personal best! (was ${formatWeight(info.previousBest ?? 0)})`));
  if (info.recordImproved && info.rank && info.rank <= 10) badges.push(h('span', { class: 'badge gold' }, `#${info.rank} on the ${sp.name} board!`));
  else if (info.recordImproved && info.rank) badges.push(h('span', { class: 'badge blue' }, `Records rank #${info.rank}`));
  if (info.helperName) badges.push(h('span', { class: 'badge' }, `Netted by ${info.helperName}`));
  const sell = fish && !fish.trophy ? h('button', { class: 'btn gold', type: 'button' }, `Sell now · +${fish.value}`) : null;
  sell?.addEventListener('click', async () => {
    sell.setAttribute('disabled', '');
    try { await session.backend.sell([fish!.id]); sfx.coin(); toast(`+${fish!.value} coins`, 'good'); closeModal(); } catch (e) { toast((e as Error).message, 'bad'); sell.removeAttribute('disabled'); }
  });
  const display = fish ? h('button', { class: 'btn blue', type: 'button' }, 'Show in aquarium') : null;
  display?.addEventListener('click', async () => {
    display.setAttribute('disabled', '');
    try { await session.backend.display(fish!.id, true); toast('Added to your aquarium!', 'good'); closeModal(); } catch (e) { toast((e as Error).message, 'bad'); display.removeAttribute('disabled'); }
  });
  const keep = h('button', { class: 'arcade small gold', type: 'button', onclick: closeModal }, 'Keep fishing');
  openModal(
    h('h2', {}, cast.pickle ? 'BIG PICKLE!!' : info.firstCatch ? 'New catch!' : 'Nice catch!'),
    fish?.snapshot ? snapshotCanvas(fish.snapshot, 420) : fishPreview(cast.species, 260),
    h('div', { class: 'name' }, h('b', { style: 'font:400 26px Lilita One' }, sp.name)),
    h('div', { class: 'weight' }, formatWeight(cast.weight)),
    fish ? h('div', { class: 'value' }, `Worth ${fish.value} coins at the market`) : null,
    fish?.snapshot ? h('p', { class: 'sub' }, `${fish.snapshot.solo ? 'Solo trophy' : 'Group snapshot'} saved to your Aquarium trophy wall.`) : null,
    badges.length ? h('div', { class: 'badges', style: 'justify-content:center' }, badges) : null,
    h('div', { class: 'row' }, keep, display, sell),
  );
}

function showGroupSnapshot(name: string, snap: Snapshot) {
  sfx.fanfare();
  openModal(h('h2', {}, `${name} landed BIG PICKLE!`), snapshotCanvas(snap, 420), h('p', {}, snapshotCaption(snap)),
    h('button', { class: 'arcade small gold', type: 'button', onclick: closeModal }, 'Hooray!'));
}

// ------------------------------------------------------------------ friends

function friendsPanel(): HTMLElement {
  if (!online) return h('p', { class: 'empty' }, 'Connecting to the online pond…');
  if (!online.ok) {
    const retry = h('button', { class: 'btn gold', type: 'button' }, 'Try again');
    retry.addEventListener('click', async () => { retry.setAttribute('disabled', ''); await retryOnline(); refreshPanel(); });
    return h('div', {}, h('img', { class: 'panel-hero', src: 'assets/friends.webp', alt: 'Capybaras cheering on the dock' }),
      h('p', { class: 'note' }, ONLINE_HELP[online.reason]),
      h('div', { class: 'row' }, onlineConfigured ? retry : null, h('button', { class: 'btn blue', type: 'button', onclick: () => { closePanel(); void goFishing(); } }, 'Go Fishing (Offline Practice)')));
  }
  const b = online.backend;
  const nameInput = h('input', { id: 'name', value: b.state.name, maxlength: 16, autocomplete: 'nickname', 'aria-label': 'Your display name' }) as HTMLInputElement;
  const saveName = h('button', { class: 'btn', type: 'button' }, 'Save name');
  saveName.addEventListener('click', async () => {
    try { await b.setName(nameInput.value); toast('Name saved!', 'good'); } catch (e) { toast((e as Error).message, 'bad'); }
  });
  const nameRow = h('div', { class: 'field' }, h('label', { for: 'name' }, 'Your guest name (no email needed)'), h('div', { class: 'row' }, nameInput, saveName));
  if (room) {
    const copy = h('button', { class: 'btn gold', type: 'button' }, '📋 Copy invite link');
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(room!.link); toast('Invite link copied!', 'good'); }
      catch { prompt('Copy this invite link:', room!.link); }
    });
    const share = (navigator as Navigator & { share?: (d: ShareData) => Promise<void> }).share
      ? h('button', { class: 'btn blue', type: 'button', onclick: () => void navigator.share({ title: 'Capy Fish', text: `Fish with me in Capy Fish! Pond code ${room!.code}`, url: room!.link }).catch(() => {}) }, 'Share') : null;
    const leave = h('button', { class: 'btn ghost', type: 'button' }, 'Leave pond');
    leave.addEventListener('click', () => void leaveRoom());
    return h('div', {},
      h('p', {}, 'Your pond code'), h('div', { class: 'code', 'aria-label': `Pond code ${room.code.split('').join(' ')}` }, room.code),
      h('div', { class: 'row', style: 'margin:12px 0' }, copy, share, leave),
      roomStatus === 'reconnecting' ? h('p', { class: 'note' }, 'Connection dropped. Reconnecting… your seat is kept for a few minutes.') : null,
      h('h3', {}, `In the pond (${room.members.length}/8)`),
      h('div', { class: 'members' }, room.members.map((m: Member) => h('span', {}, m.id === b.state.id ? `${m.name} (you)` : m.name))),
      h('p', { class: 'note', style: 'margin-top:12px' }, 'Everyone fishes on their own line. When a friend’s fish is nearly in, tap “Grab Net” and paddle over to help: they keep the fish, you get a net assist in your journal. Watch for Big Pickle’s wake!'),
      h('button', { class: 'arcade small gold', type: 'button', onclick: () => { closePanel(); void goFishing(); } }, 'Back to the pond'),
      nameRow);
  }
  const create = h('button', { class: 'arcade small gold', type: 'button' }, 'Create Pond');
  create.addEventListener('click', async () => {
    create.setAttribute('disabled', '');
    try { await enterRoom((r) => r.create()); } catch (e) { toast((e as Error).message, 'bad'); }
    create.removeAttribute('disabled'); refreshPanel();
  });
  const code = h('input', { id: 'code', placeholder: 'ABCDE', maxlength: 5, autocapitalize: 'characters', autocomplete: 'off', style: 'width:150px;text-transform:uppercase;letter-spacing:.2em', 'aria-label': 'Pond code' }) as HTMLInputElement;
  const join = h('button', { class: 'arcade small purple', type: 'button' }, 'Join');
  const doJoin = () => void joinRoom(code.value);
  join.addEventListener('click', doJoin);
  code.addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(); });
  return h('div', {},
    h('img', { class: 'panel-hero', src: 'assets/friends.webp', alt: 'Capybaras cheering on the dock' }),
    h('p', { class: 'note' }, 'Make a pond and share the code or link. Up to 8 friends fish together, help each other with the net and team up on Big Pickle. Drop in or out any time.'),
    nameRow,
    h('div', { class: 'row', style: 'margin-top:14px' }, create),
    h('h3', { style: 'margin-top:16px' }, 'Join by code'),
    h('div', { class: 'row' }, code, join));
}

async function enterRoom(fn: (r: Room) => Promise<Room>) {
  if (!online?.ok) throw new Error('Online ponds aren’t available.');
  if (preferOffline) setPreferOffline(false);
  if (room) await room.close();
  const r = new Room(online.sb, online.backend, {
    members: (m) => { session.onMembers(m); updateHud(session); if (openId === 'friends') refreshPanel(); },
    state: (s) => session.onRemote(s),
    emote: (e) => session.onEmote(e.id, e.emote),
    bye: (id) => session.onBye(id),
    pickle: (p) => session.onPickle(p),
    catch: (c) => {
      const me = online?.ok ? online.backend.state.id : '';
      if (c.by !== me) sfx.cheer();
      if (c.by !== me) toast(`${c.name} landed a ${formatWeight(c.weight)} ${speciesById(c.species).name}!${c.helperName ? ` (net: ${c.helperName})` : ''}`, 'good', 3200);
      if (c.helper === me) { toast(`Net assist on ${c.name}'s ${speciesById(c.species).name}! Added to your journal.`, 'good', 3500); if (online?.ok) void online.backend.refresh(); }
      if (c.snapshot && c.by !== me) showGroupSnapshot(c.name, c.snapshot);
    },
    net: (n) => session.onNet(n),
    status: (st, why) => {
      roomStatus = st;
      if (st === 'reconnecting') toast('Connection dropped. Reconnecting…', 'bad');
      if (st === 'connected') updateHud(session);
      if (st === 'closed') { toast(why ?? 'The pond closed.', 'bad', 4000); room = null; session.attachRoom(null); }
      updateHud(session); if (openId === 'friends') refreshPanel();
    },
  });
  await fn(r);
  room = r; roomStatus = 'connected';
  session.attachRoom(r);
  history.replaceState(null, '', `${location.pathname}?pond=${r.code}`);
  toast(`Welcome to pond ${r.code}!`, 'good');
  closePanel();
  await goFishing();
}

async function joinRoom(code: string) {
  try { await enterRoom((r) => r.join(code)); } catch (e) { toast((e as Error).message, 'bad', 4000); if (openId === 'friends') refreshPanel(); }
}

async function leaveRoom() {
  if (!room) return;
  await room.close();
  room = null; roomStatus = null;
  session.attachRoom(null);
  history.replaceState(null, '', location.pathname);
  toast('You left the pond.');
  refreshPanel(); updateHud(session);
}
window.addEventListener('pagehide', () => { if (room) void room.close(); });

// ------------------------------------------------------------------ boot

updateStatus();
void checkEvents();
if (!forceOffline && onlineConfigured) {
  void connectOnline().then((st) => { online = st; afterOnline(); });
} else {
  online = { ok: false, reason: 'not_configured' };
  updateStatus();
}
if (params.has('pond') && (!onlineConfigured || forceOffline)) openPanel('friends');
// Helpful for testing: ?play jumps straight into the pond.
if (params.has('play')) void goFishing();
void SPECIES;
