// Capy Fish shared balance data. This file is the single source of truth: the offline game reads it
// directly, and `npm run balance:sql` turns it into the JSON the Supabase functions read
// (supabase/migrations/*_balance.sql). A test fails if the two drift apart.

export type SpotId = 'dock' | 'lily' | 'waterfall';
export type FightPattern = 'steady' | 'dart' | 'sustained' | 'dive' | 'zigzag' | 'jump' | 'surge' | 'lap';
export type SpeciesId =
  | 'sunfish' | 'pebble_perch' | 'lily_carp' | 'mud_catfish'
  | 'rainbow_darter' | 'splash_bass' | 'golden_koi' | 'big_pickle';

export interface Species {
  id: SpeciesId;
  name: string;
  /** Home spot shown in the journal; Big Pickle is a pond-wide event. */
  home: SpotId | 'event';
  fight: FightPattern;
  fightText: string;
  /** Weight range in pounds. */
  min: number;
  max: number;
  /** Sale price = base + perLb × weight, rounded. */
  base: number;
  perLb: number;
  /** How hard it pulls (1 = gentle sunfish, 6 = Big Pickle). */
  strength: number;
  rarity: 'common' | 'uncommon' | 'rare' | 'legendary';
  /** Body / fin / belly colours for the in-game drawing. */
  colors: [string, string, string];
}

export interface Rod {
  id: string;
  name: string;
  price: number;
  /** Divides how fast line tension builds. */
  control: number;
  /** Multiplies reel-in speed. */
  power: number;
  /** Pounds the setup handles reliably; heavier fish pull much harder. */
  capacity: number;
  blurb: string;
  color: string;
}

export interface Lure {
  id: string;
  name: string;
  price: number;
  blurb: string;
  /** Bite-chance multipliers per species. */
  species: Partial<Record<SpeciesId, number>>;
  /** Bite-chance multiplier for every species at a spot. */
  spots: Partial<Record<SpotId, number>>;
  /** Weight-roll exponent: lower means bigger fish more often (default skew applies when absent). */
  skew?: number;
  /** Multiplies Big Pickle encounter chance. */
  pickle?: number;
  color: string;
}

export type CosmeticSlot = 'tube' | 'shirt' | 'hat';
export interface Cosmetic {
  id: string;
  slot: CosmeticSlot;
  name: string;
  price: number;
  /** Main colour, accent colour, pattern colour. */
  colors: [string, string, string];
  pattern?: 'hibiscus' | 'stripes' | 'dots' | 'pineapple' | 'waves' | 'plain' | 'gold';
}

export const SPECIES: Species[] = [
  { id: 'sunfish', name: 'Sunfish', home: 'dock', fight: 'steady', fightText: 'Light, steady pulls',
    min: 0.3, max: 1.6, base: 6, perLb: 6, strength: 1, rarity: 'common', colors: ['#f5a623', '#e8742b', '#ffe08a'] },
  { id: 'pebble_perch', name: 'Pebble Perch', home: 'dock', fight: 'dart', fightText: 'Quick, short darts',
    min: 0.4, max: 2.2, base: 7, perLb: 6, strength: 1.3, rarity: 'common', colors: ['#9fb86a', '#4f6b3a', '#e9f0c8'] },
  { id: 'lily_carp', name: 'Lily Carp', home: 'lily', fight: 'sustained', fightText: 'Slow sustained pulls',
    min: 2, max: 14, base: 12, perLb: 2.5, strength: 2, rarity: 'common', colors: ['#d9a35b', '#a8682e', '#f6e1b5'] },
  { id: 'mud_catfish', name: 'Mud Catfish', home: 'lily', fight: 'dive', fightText: 'Heavy dives',
    min: 3, max: 28, base: 16, perLb: 2.2, strength: 2.8, rarity: 'uncommon', colors: ['#7d7fa8', '#4c4d73', '#d8d6ee'] },
  { id: 'rainbow_darter', name: 'Rainbow Darter', home: 'waterfall', fight: 'zigzag', fightText: 'Sudden direction changes',
    min: 0.5, max: 3, base: 12, perLb: 7, strength: 1.8, rarity: 'uncommon', colors: ['#42b4ff', '#ff5fa8', '#ffe45c'] },
  { id: 'splash_bass', name: 'Splash Bass', home: 'waterfall', fight: 'jump', fightText: 'Jumps and sharp runs',
    min: 1.5, max: 12, base: 15, perLb: 3.5, strength: 2.5, rarity: 'uncommon', colors: ['#8dbb5a', '#3f6b2c', '#eef3c9'] },
  { id: 'golden_koi', name: 'Golden Koi', home: 'lily', fight: 'surge', fightText: 'Rare, long surges',
    min: 4, max: 30, base: 80, perLb: 6, strength: 3.2, rarity: 'rare', colors: ['#ffc21a', '#ff7a1a', '#fff4d6'] },
  { id: 'big_pickle', name: 'Big Pickle', home: 'event', fight: 'lap', fightText: 'A full lap around the pond',
    min: 60, max: 180, base: 400, perLb: 4, strength: 3.6, rarity: 'legendary', colors: ['#8fae2a', '#56701a', '#f1f0c0'] },
];

/** Relative bite odds at each spot, before lure multipliers. Big Pickle is never rolled here. */
export const SPOTS: Record<SpotId, { name: string; blurb: string; odds: Partial<Record<SpeciesId, number>> }> = {
  dock: { name: 'The Dock', blurb: 'Easy bites by the boards',
    odds: { sunfish: 52, pebble_perch: 40, lily_carp: 5, splash_bass: 3 } },
  lily: { name: 'Lily Pads', blurb: 'Carp, catfish and a golden glimmer',
    odds: { lily_carp: 46, mud_catfish: 30, sunfish: 12, pebble_perch: 9, golden_koi: 3 } },
  waterfall: { name: 'Waterfall', blurb: 'Fast water, flashy fish',
    odds: { rainbow_darter: 44, splash_bass: 38, pebble_perch: 12, mud_catfish: 6 } },
};

export const RODS: Rod[] = [
  { id: 'twig', name: 'Twig Rod', price: 0, control: 1, power: 1, capacity: 8,
    blurb: 'A trusty starter. Great for dock fish.', color: '#c98a4b' },
  { id: 'bamboo', name: 'Bamboo Pro', price: 65, control: 1.25, power: 1.25, capacity: 18,
    blurb: 'Bendy and calm. Carp and bass feel friendlier.', color: '#9cc65a' },
  { id: 'fiberglass', name: 'Fiberglass Flex', price: 240, control: 1.55, power: 1.55, capacity: 40,
    blurb: 'Holds steady through catfish dives.', color: '#3fa9f5' },
  { id: 'golden', name: 'Golden Reel Rod', price: 750, control: 1.9, power: 1.95, capacity: 150,
    blurb: 'Built for trophies. Big Pickle respects it.', color: '#ffc21a' },
];

export const LURES: Lure[] = [
  { id: 'worm', name: 'Bobber Worm', price: 0, blurb: 'Everything nibbles it.', species: {}, spots: {}, color: '#ff8fa3' },
  { id: 'spinner', name: 'Lily Spinner', price: 60, blurb: 'Lily Pad fish bite more often, and Golden Koi love it.',
    species: { lily_carp: 1.6, mud_catfish: 1.6, golden_koi: 4 }, spots: {}, color: '#7ed06a' },
  { id: 'popper', name: 'Splash Popper', price: 110, blurb: 'Waterfall fish go wild for it, bass most of all.',
    species: { rainbow_darter: 1.8, splash_bass: 2.4 }, spots: {}, color: '#42b4ff' },
  { id: 'jig', name: 'Trophy Jig', price: 320, blurb: 'Bigger fish everywhere, and Big Pickle notices.',
    species: { golden_koi: 1.5 }, spots: {}, skew: 1.25, pickle: 1.6, color: '#b26bff' },
];

export const COSMETICS: Cosmetic[] = [
  // Inner tubes
  { id: 'tube_hibiscus', slot: 'tube', name: 'Hibiscus Red', price: 0, colors: ['#e8343f', '#ffd23f', '#ffffff'], pattern: 'hibiscus' },
  { id: 'tube_lagoon', slot: 'tube', name: 'Lagoon Blue', price: 40, colors: ['#3b5bdb', '#9fd8ff', '#ffffff'], pattern: 'dots' },
  { id: 'tube_lime', slot: 'tube', name: 'Lime Lily', price: 40, colors: ['#8ed14b', '#e7ffb0', '#ffffff'], pattern: 'hibiscus' },
  { id: 'tube_flamingo', slot: 'tube', name: 'Flamingo Pink', price: 90, colors: ['#ff6fb5', '#ffd1e8', '#ffffff'], pattern: 'stripes' },
  { id: 'tube_pickle', slot: 'tube', name: 'Pickle Stripe', price: 160, colors: ['#6f9a1e', '#d6ea6b', '#2f4a0c'], pattern: 'stripes' },
  { id: 'tube_gold', slot: 'tube', name: 'Golden Glam', price: 400, colors: ['#ffc21a', '#fff1a8', '#c47d00'], pattern: 'gold' },
  // Shirts
  { id: 'shirt_red', slot: 'shirt', name: 'Red Hibiscus Shirt', price: 0, colors: ['#e23b3b', '#ffffff', '#ffd6d6'], pattern: 'hibiscus' },
  { id: 'shirt_pink', slot: 'shirt', name: 'Pink Hibiscus Shirt', price: 40, colors: ['#ff6fb5', '#ffffff', '#ffd1e8'], pattern: 'hibiscus' },
  { id: 'shirt_pineapple', slot: 'shirt', name: 'Pineapple Shirt', price: 70, colors: ['#ffd23f', '#3f8f3a', '#fff3b0'], pattern: 'pineapple' },
  { id: 'shirt_wave', slot: 'shirt', name: 'Big Wave Shirt', price: 70, colors: ['#2a8ff0', '#ffffff', '#9fd8ff'], pattern: 'waves' },
  { id: 'shirt_lime', slot: 'shirt', name: 'Palm Leaf Shirt', price: 90, colors: ['#5fbf4a', '#ffffff', '#c8f0a8'], pattern: 'hibiscus' },
  // Hats
  { id: 'hat_cap', slot: 'hat', name: 'Red Capy Cap', price: 0, colors: ['#e23b3b', '#ffffff', '#f5b25a'], pattern: 'plain' },
  { id: 'hat_straw', slot: 'hat', name: 'Straw Sun Hat', price: 50, colors: ['#e9c46a', '#b8862f', '#ff6fb5'], pattern: 'plain' },
  { id: 'hat_flowers', slot: 'hat', name: 'Flower Crown', price: 50, colors: ['#ff6fb5', '#ffd23f', '#7ed06a'], pattern: 'plain' },
  { id: 'hat_goggles', slot: 'hat', name: 'Swim Goggles', price: 60, colors: ['#2a5bd7', '#9fd8ff', '#ffffff'], pattern: 'plain' },
  { id: 'hat_pickle', slot: 'hat', name: 'Pickle Shades', price: 220, colors: ['#111111', '#6f9a1e', '#ffffff'], pattern: 'plain' },
];

export const SETTINGS = {
  /** Weight roll: min + (max - min) × r^skew. Higher skew means mostly small fish. */
  skew: 2.2,
  /** Chance per cast of a solo Big Pickle encounter (outside rooms). */
  soloPickle: 0.012,
  /** Chance per cast in a room that Big Pickle's wake appears (if none recently). */
  roomPickle: 0.05,
  /** Seconds before another room wake can appear. */
  pickleCooldown: 180,
  /** Seconds a wake stays open for someone to hook it. */
  wakeSeconds: 45,
  /** How many fish fit in the aquarium. */
  aquariumSize: 12,
  /** How many fish the livewell holds before you must sell or display. */
  livewellSize: 30,
  startCoins: 0,
  /** Seconds a hooked bite stays valid on the server. */
  biteTtl: 600,
  /** Players per online pond. */
  roomSize: 8,
};

export const STARTER = { rod: 'twig', lure: 'worm', tube: 'tube_hibiscus', shirt: 'shirt_red', hat: 'hat_cap' } as const;

export const BALANCE = { SPECIES, SPOTS, RODS, LURES, COSMETICS, SETTINGS, STARTER };

export const speciesById = (id: string): Species => {
  const s = SPECIES.find((x) => x.id === id);
  if (!s) throw new Error(`unknown species ${id}`);
  return s;
};
export const rodById = (id: string): Rod => RODS.find((r) => r.id === id) ?? RODS[0];
export const lureById = (id: string): Lure => LURES.find((l) => l.id === id) ?? LURES[0];
export const cosmeticById = (id: string): Cosmetic | undefined => COSMETICS.find((c) => c.id === id);
export const shopItem = (id: string): { kind: 'rod' | 'lure' | CosmeticSlot; price: number; name: string } | undefined => {
  const r = RODS.find((x) => x.id === id); if (r) return { kind: 'rod', price: r.price, name: r.name };
  const l = LURES.find((x) => x.id === id); if (l) return { kind: 'lure', price: l.price, name: l.name };
  const c = COSMETICS.find((x) => x.id === id); if (c) return { kind: c.slot, price: c.price, name: c.name };
  return undefined;
};
