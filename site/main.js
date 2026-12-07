// Capy Fish website. No build step: plain JS reading devnotes.json.

const el = (tag, attrs = {}, ...children) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const c of children) n.append(c);
  return n;
};

const SPECIES = [
  ['sunfish', 'Sunfish', 'Dock', 'common', 'Light, steady pulls. Everybody’s first fish.'],
  ['pebble_perch', 'Pebble Perch', 'Dock', 'common', 'Quick, short darts.'],
  ['lily_carp', 'Lily Carp', 'Lily Pads', 'common', 'Slow, sustained pulls. Can top 14 lb.'],
  ['mud_catfish', 'Mud Catfish', 'Lily Pads', 'uncommon', 'Heavy dives. Let go when it goes deep.'],
  ['rainbow_darter', 'Rainbow Darter', 'Waterfall', 'uncommon', 'Sudden direction changes.'],
  ['splash_bass', 'Splash Bass', 'Waterfall', 'uncommon', 'Jumps and sharp runs.'],
  ['golden_koi', 'Golden Koi', 'Lily Pads', 'rare', 'Rare, long surges. Worth a fortune.'],
  ['big_pickle', 'Big Pickle', 'Pond-wide event', 'legendary', 'A full lap around the pond. Bring a friend with a net.'],
  ['glow_guppy', 'Glowfin Guppy', 'Moon Dock', 'common', 'Zippy little darts that light up the water.'],
  ['lantern_puffer', 'Lantern Puffer', 'Moon Dock', 'common', 'Puffs up and tugs, with its own little lamp.'],
  ['moonray', 'Moonray', 'Glow Reef', 'uncommon', 'Long gliding pulls across the lagoon.'],
  ['star_eel', 'Starlight Eel', 'Starfall', 'uncommon', 'Wriggles every which way.'],
  ['aurora_koi', 'Aurora Koi', 'Glow Reef', 'rare', 'A shimmering rainbow koi. Very rare.'],
];

const RODS = [
  ['Twig Rod', 'Free starter', '#c98a4b', 1, 1, 8],
  ['Bamboo Pro', '65 coins', '#9cc65a', 1.25, 1.25, 18],
  ['Fiberglass Flex', '240 coins', '#3fa9f5', 1.55, 1.55, 40],
  ['Golden Reel Rod', '750 coins', '#ffc21a', 1.9, 1.95, 150],
];

function renderSpecies() {
  document.getElementById('species-grid').replaceChildren(...SPECIES.map(([id, name, spot, rarity, blurb]) =>
    el('figure', { class: 'fishcard' },
      el('img', { src: `assets/species/${id}.webp`, alt: name, loading: 'lazy', width: '400', height: '248' }),
      el('figcaption', {}, el('b', {}, name),
        el('div', { class: 'tagrow' }, el('span', { class: `t ${rarity}` }, rarity), el('span', { class: 't' }, spot)),
        el('span', {}, blurb)))));
}

function renderRods() {
  const bar = (label, v, max) => el('div', { class: 'bar' }, label, el('span', {}, el('i', { style: `width:${Math.min(100, (v / max) * 100)}%` })));
  document.getElementById('rods').replaceChildren(...RODS.map(([name, price, color, control, power, cap]) =>
    el('div', { class: 'rod' }, el('h4', {}, el('i', { style: `background:${color}` }), name), el('div', { class: 'price' }, price),
      bar('Control', control, 2), bar('Reel power', power, 2), bar(`Up to ${cap} lb`, cap, 150))));
}

const TAG_LABEL = { new: 'New', improved: 'Improved', fixed: 'Fixed' };

function formatDate(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

async function loadNotes() {
  const list = document.getElementById('notes');
  try {
    const res = await fetch('devnotes.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.statusText);
    const { notes } = await res.json();
    list.replaceChildren(...notes.map((note) =>
      el('article', { class: 'note', id: `v${note.version}` },
        el('div', { class: 'note-head' },
          el('span', { class: 'note-ver' }, `v${note.version}`),
          el('h3', {}, note.title),
          el('time', { datetime: note.date }, formatDate(note.date))),
        el('ul', {}, ...note.items.map((it) =>
          el('li', { 'data-tag': it.tag }, el('span', { class: `tag ${it.tag}` }, TAG_LABEL[it.tag] ?? it.tag), it.text))))));
    const latest = notes[0];
    if (latest) document.getElementById('latest-version').replaceChildren(el('a', { href: `#v${latest.version}` }, `New in v${latest.version}: ${latest.title}`));
  } catch {
    list.replaceChildren(el('p', { class: 'fineprint' }, 'Dev notes could not be loaded.'));
  }
}

function setupFilters() {
  const chips = document.querySelectorAll('.note-filters .chip');
  chips.forEach((chip) => chip.addEventListener('click', () => {
    chips.forEach((c) => c.classList.toggle('on', c === chip));
    const tag = chip.dataset.tag;
    document.querySelectorAll('.note').forEach((note) => {
      let any = false;
      note.querySelectorAll('li').forEach((li) => { const show = tag === 'all' || li.dataset.tag === tag; li.hidden = !show; any ||= show; });
      note.hidden = !any;
    });
  }));
}

// "Play here" loads the game in a frame only when asked, so the page stays fast.
function setupGame() {
  const panel = document.getElementById('play');
  const frameBox = panel.querySelector('.game-frame');
  const open = () => {
    if (!frameBox.querySelector('iframe')) {
      const f = el('iframe', { src: 'play/', title: 'Capy Fish', allow: 'fullscreen; autoplay; clipboard-write', allowfullscreen: '' });
      frameBox.append(f);
      f.addEventListener('load', () => f.focus());
    }
    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  document.getElementById('play-here').addEventListener('click', open);
  document.getElementById('close-game').addEventListener('click', () => {
    frameBox.replaceChildren();
    panel.hidden = true;
    document.getElementById('top').scrollIntoView({ behavior: 'smooth' });
  });
  document.getElementById('fullscreen').addEventListener('click', () => {
    (frameBox.requestFullscreen ?? frameBox.webkitRequestFullscreen)?.call(frameBox);
    frameBox.querySelector('iframe')?.focus();
  });
  if (location.hash === '#play') open();
}

renderSpecies();
renderRods();
setupGame();
setupFilters();
loadNotes();
