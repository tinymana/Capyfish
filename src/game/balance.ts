// Capy Fish shared balance data. This file is the single source of truth: the offline game reads it
// directly, and `npm run balance:sql` turns it into the JSON the Supabase functions read
// (supabase/migrations/*_balance.sql). A test fails if the two drift apart.

export type SpotId = 'dock' | 'lily' | 'waterfall';
export type PondId = 'tropical' | 'lagoon';
export type FightPattern = 'steady' | 'dart' | 'sustained' | 'dive' | 'zigzag' | 'jump' | 'surge' | 'lap';
export type SpeciesId =
  | 'sunfish' | 'pebble_perch' | 'lily_carp' | 'mud_catfish'
  | 'rainbow_darter' | 'splash_bass' | 'golden_koi' | 'big_pickle'
  | 'glow_guppy' | 'lantern_puffer' | 'moonray' | 'star_eel' | 'aurora_koi';

export interface Species {
  id: SpeciesId;
  name: string;
  /** Which pond it lives in, and its home spot there (Big Pickle is a pond-wide event). */
  pond: PondId;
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
  /** Moonlight Lagoon fish glow in this colour. */
  glow?: string;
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

export type CosmeticSlot = 'tube' | 'shirt' | 'hat' | 'friend';
export interface Cosmetic {
  id: string;
  slot: CosmeticSlot;
  name: string;
  price: number;
  /** Main colour, accent colour, pattern colour. */
  colors: [string, string, string];
  pattern?: 'hibiscus' | 'stripes' | 'dots' | 'pineapple' | 'waves' | 'plain' | 'gold';
  /** What this changes on the CAPY KART 3D model (src/capy3d/look.ts): species, fur, hat, outfit… */
  capy?: Record<string, string>;
}

export const SPECIES: Species[] = [
  { id: 'sunfish', name: 'Sunfish', pond: 'tropical', home: 'dock', fight: 'steady', fightText: 'Light, steady pulls',
    min: 0.3, max: 1.6, base: 6, perLb: 6, strength: 1, rarity: 'common', colors: ['#f5a623', '#e8742b', '#ffe08a'] },
  { id: 'pebble_perch', name: 'Pebble Perch', pond: 'tropical', home: 'dock', fight: 'dart', fightText: 'Quick, short darts',
    min: 0.4, max: 2.2, base: 7, perLb: 6, strength: 1.3, rarity: 'common', colors: ['#9fb86a', '#4f6b3a', '#e9f0c8'] },
  { id: 'lily_carp', name: 'Lily Carp', pond: 'tropical', home: 'lily', fight: 'sustained', fightText: 'Slow sustained pulls',
    min: 2, max: 14, base: 12, perLb: 2.5, strength: 2, rarity: 'common', colors: ['#d9a35b', '#a8682e', '#f6e1b5'] },
  { id: 'mud_catfish', name: 'Mud Catfish', pond: 'tropical', home: 'lily', fight: 'dive', fightText: 'Heavy dives',
    min: 3, max: 28, base: 16, perLb: 2.2, strength: 2.8, rarity: 'uncommon', colors: ['#7d7fa8', '#4c4d73', '#d8d6ee'] },
  { id: 'rainbow_darter', name: 'Rainbow Darter', pond: 'tropical', home: 'waterfall', fight: 'zigzag', fightText: 'Sudden direction changes',
    min: 0.5, max: 3, base: 12, perLb: 7, strength: 1.8, rarity: 'uncommon', colors: ['#42b4ff', '#ff5fa8', '#ffe45c'] },
  { id: 'splash_bass', name: 'Splash Bass', pond: 'tropical', home: 'waterfall', fight: 'jump', fightText: 'Jumps and sharp runs',
    min: 1.5, max: 12, base: 15, perLb: 3.5, strength: 2.5, rarity: 'uncommon', colors: ['#8dbb5a', '#3f6b2c', '#eef3c9'] },
  { id: 'golden_koi', name: 'Golden Koi', pond: 'tropical', home: 'lily', fight: 'surge', fightText: 'Rare, long surges',
    min: 4, max: 30, base: 80, perLb: 6, strength: 3.2, rarity: 'rare', colors: ['#ffc21a', '#ff7a1a', '#fff4d6'] },
  { id: 'big_pickle', name: 'Big Pickle', pond: 'tropical', home: 'event', fight: 'lap', fightText: 'A full lap around the pond',
    min: 60, max: 180, base: 400, perLb: 4, strength: 3.6, rarity: 'legendary', colors: ['#8fae2a', '#56701a', '#f1f0c0'] },
  // Moonlight Lagoon: glowing night fish
  { id: 'glow_guppy', name: 'Glowfin Guppy', pond: 'lagoon', home: 'dock', fight: 'dart', fightText: 'Zippy little darts',
    min: 0.3, max: 1.4, base: 9, perLb: 8, strength: 1.1, rarity: 'common', colors: ['#38d8ff', '#ff5fd2', '#c8f8ff'], glow: '#38f2ff' },
  { id: 'lantern_puffer', name: 'Lantern Puffer', pond: 'lagoon', home: 'dock', fight: 'steady', fightText: 'Puffs up and tugs',
    min: 0.8, max: 4, base: 12, perLb: 5, strength: 1.5, rarity: 'common', colors: ['#ffd23f', '#ff9a1f', '#fff6c8'], glow: '#ffe45c' },
  { id: 'moonray', name: 'Moonray', pond: 'lagoon', home: 'lily', fight: 'sustained', fightText: 'Long gliding pulls',
    min: 4, max: 22, base: 20, perLb: 3, strength: 2.6, rarity: 'uncommon', colors: ['#7a6bff', '#3d2fb0', '#d8d0ff'], glow: '#9b7bff' },
  { id: 'star_eel', name: 'Starlight Eel', pond: 'lagoon', home: 'waterfall', fight: 'zigzag', fightText: 'Wriggles every which way',
    min: 2, max: 12, base: 18, perLb: 4, strength: 2.2, rarity: 'uncommon', colors: ['#4fe3a0', '#1f8f6a', '#e0fff0'], glow: '#7dffb0' },
  { id: 'aurora_koi', name: 'Aurora Koi', pond: 'lagoon', home: 'lily', fight: 'surge', fightText: 'Rare, shimmering surges',
    min: 6, max: 34, base: 120, perLb: 7, strength: 3.4, rarity: 'rare', colors: ['#ff7ad9', '#7a4be0', '#e8fff8'], glow: '#ff9ae6' },
];

export interface SpotInfo { name: string; blurb: string; odds: Partial<Record<SpeciesId, number>> }
export interface Pond { name: string; blurb: string; night: boolean; spots: Record<SpotId, SpotInfo> }

/** The ponds and their spots, with relative bite odds before lure multipliers. Big Pickle is never rolled here. */
export const PONDS: Record<PondId, Pond> = {
  tropical: {
    name: 'Tropical Pond', blurb: 'Sunny water, palm trees and a waterfall', night: false,
    spots: {
      dock: { name: 'Dock', blurb: 'Easy bites by the boards', odds: { sunfish: 52, pebble_perch: 40, lily_carp: 5, splash_bass: 3 } },
      lily: { name: 'Lily Pads', blurb: 'Carp, catfish and a golden glimmer', odds: { lily_carp: 46, mud_catfish: 30, sunfish: 12, pebble_perch: 9, golden_koi: 3 } },
      waterfall: { name: 'Waterfall', blurb: 'Fast water, flashy fish', odds: { rainbow_darter: 44, splash_bass: 38, pebble_perch: 12, mud_catfish: 6 } },
    },
  },
  lagoon: {
    name: 'Moonlight Lagoon', blurb: 'A glowing pond under the stars', night: true,
    spots: {
      dock: { name: 'Moon Dock', blurb: 'Glowing little nibblers', odds: { glow_guppy: 55, lantern_puffer: 40, moonray: 5 } },
      lily: { name: 'Glow Reef', blurb: 'Rays, eels and a rainbow shimmer', odds: { moonray: 45, lantern_puffer: 25, glow_guppy: 20, star_eel: 6, aurora_koi: 4 } },
      waterfall: { name: 'Starfall', blurb: 'Eels dance in the falling light', odds: { star_eel: 50, lantern_puffer: 25, glow_guppy: 20, moonray: 5 } },
    },
  },
};
/** Tropical spots (kept for older code). */
export const SPOTS = PONDS.tropical.spots;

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
  { id: 'spinner', name: 'Lily Spinner', price: 60, blurb: 'Lily Pad and Glow Reef fish bite more often, and koi love it.',
    species: { lily_carp: 1.6, mud_catfish: 1.6, golden_koi: 4, moonray: 1.6, aurora_koi: 3 }, spots: {}, color: '#7ed06a' },
  { id: 'popper', name: 'Splash Popper', price: 110, blurb: 'Waterfall and Starfall fish go wild for it, bass most of all.',
    species: { rainbow_darter: 1.8, splash_bass: 2.4, star_eel: 1.8 }, spots: {}, color: '#42b4ff' },
  { id: 'jig', name: 'Trophy Jig', price: 320, blurb: 'Bigger fish everywhere, and Big Pickle notices.',
    species: { golden_koi: 1.5, aurora_koi: 1.5 }, spots: {}, skew: 1.25, pickle: 1.6, color: '#b26bff' },
];

export const COSMETICS: Cosmetic[] = [
  // Inner tubes
  { id: 'tube_hibiscus', slot: 'tube', name: 'Hibiscus Red', price: 0, colors: ['#e8343f', '#ffd23f', '#ffffff'], pattern: 'hibiscus' },
  { id: 'tube_lagoon', slot: 'tube', name: 'Lagoon Blue', price: 40, colors: ['#3b5bdb', '#9fd8ff', '#ffffff'], pattern: 'dots' },
  { id: 'tube_lime', slot: 'tube', name: 'Lime Lily', price: 40, colors: ['#8ed14b', '#e7ffb0', '#ffffff'], pattern: 'hibiscus' },
  { id: 'tube_flamingo', slot: 'tube', name: 'Flamingo Pink', price: 90, colors: ['#ff6fb5', '#ffd1e8', '#ffffff'], pattern: 'stripes' },
  { id: 'tube_pickle', slot: 'tube', name: 'Pickle Stripe', price: 160, colors: ['#6f9a1e', '#d6ea6b', '#2f4a0c'], pattern: 'stripes' },
  { id: 'tube_gold', slot: 'tube', name: 'Golden Glam', price: 400, colors: ['#ffc21a', '#fff1a8', '#c47d00'], pattern: 'gold' },
  // Shirts (Hawaiian shirts on the CAPY KART model)
  { id: 'shirt_red', slot: 'shirt', name: 'Red Hibiscus Shirt', price: 0, colors: ['#e8473c', '#ffffff', '#ffd6d6'], pattern: 'hibiscus', capy: { outfit: 'hawaiian', outfitColor: '#e8473c' } },
  { id: 'shirt_pink', slot: 'shirt', name: 'Pink Hibiscus Shirt', price: 40, colors: ['#ff7eb6', '#ffffff', '#ffd1e8'], pattern: 'hibiscus', capy: { outfit: 'hawaiian', outfitColor: '#ff7eb6' } },
  { id: 'shirt_pineapple', slot: 'shirt', name: 'Pineapple Shirt', price: 70, colors: ['#ffd23f', '#3f8f3a', '#fff3b0'], pattern: 'pineapple', capy: { outfit: 'hawaiian', outfitColor: '#ffd23f' } },
  { id: 'shirt_wave', slot: 'shirt', name: 'Big Wave Shirt', price: 70, colors: ['#2a8ff0', '#ffffff', '#9fd8ff'], pattern: 'waves', capy: { outfit: 'hawaiian', outfitColor: '#2a8ff0' } },
  { id: 'shirt_lime', slot: 'shirt', name: 'Palm Leaf Shirt', price: 90, colors: ['#4cbf4a', '#ffffff', '#c8f0a8'], pattern: 'hibiscus', capy: { outfit: 'hawaiian', outfitColor: '#4cbf4a' } },
  // Hats and shades
  { id: 'hat_cap', slot: 'hat', name: 'Red Capy Cap', price: 0, colors: ['#e23b3b', '#ffffff', '#f5b25a'], pattern: 'plain', capy: { hat: 'cap', hatColor: '#e8473c' } },
  { id: 'hat_straw', slot: 'hat', name: 'Straw Sun Hat', price: 50, colors: ['#e9c46a', '#b8862f', '#ff6fb5'], pattern: 'plain', capy: { hat: 'straw' } },
  { id: 'hat_flowers', slot: 'hat', name: 'Flower Crown', price: 50, colors: ['#ff6fb5', '#ffd23f', '#7ed06a'], pattern: 'plain', capy: { hat: 'flowers' } },
  { id: 'hat_bucket', slot: 'hat', name: 'Bucket Hat', price: 60, colors: ['#2fc4b2', '#ffffff', '#2fc4b2'], pattern: 'plain', capy: { hat: 'bucket', hatColor: '#2fc4b2' } },
  { id: 'hat_goggles', slot: 'hat', name: 'Swim Goggles', price: 60, colors: ['#2a5bd7', '#9fd8ff', '#ffffff'], pattern: 'plain', capy: { hat: 'none', glasses: 'goggles' } },
  { id: 'hat_fish', slot: 'hat', name: 'Fish Hat', price: 150, colors: ['#ff9a1f', '#ffffff', '#2a1640'], pattern: 'plain', capy: { hat: 'fish' } },
  { id: 'hat_pixel', slot: 'hat', name: 'Pixel Shades', price: 220, colors: ['#111111', '#6f9a1e', '#ffffff'], pattern: 'plain', capy: { hat: 'none', glasses: 'pixel' } },
  { id: 'hat_crown', slot: 'hat', name: 'Crown', price: 500, colors: ['#ffd23f', '#e8473c', '#ffffff'], pattern: 'plain', capy: { hat: 'crown' } },
  // Capy's friends from CAPY KART: play as any of them; every tube, shirt and hat fits.
  { id: 'friend_capybara', slot: 'friend', name: 'Capybara', price: 0, colors: ['#a8693d', '#f3dcc0', '#3a2418'], capy: { species: 'capybara', fur: '#a8693d' } },
  { id: 'friend_otter', slot: 'friend', name: 'Ollie the Otter', price: 400, colors: ['#7a5236', '#f6f0e4', '#2a1a12'], capy: { species: 'otter', fur: '#7a5236' } },
  { id: 'friend_redpanda', slot: 'friend', name: 'Maple the Red Panda', price: 400, colors: ['#c8552a', '#f6f0e4', '#3a2018'], capy: { species: 'redpanda', fur: '#c8552a' } },
  { id: 'friend_axolotl', slot: 'friend', name: 'Lottie the Axolotl', price: 400, colors: ['#ffb3c9', '#ff8fb0', '#7a4be0'], capy: { species: 'axolotl', fur: '#ffb3c9' } },
  { id: 'friend_koala', slot: 'friend', name: 'Kobi the Koala', price: 400, colors: ['#9aa0a8', '#f6f0e4', '#2a1a12'], capy: { species: 'koala', fur: '#9aa0a8' } },
  { id: 'friend_frog', slot: 'friend', name: 'Ribbit the Frog', price: 400, colors: ['#5fbf4a', '#d8f0a0', '#2a1a12'], capy: { species: 'frog', fur: '#5fbf4a' } },
  { id: 'friend_penguin', slot: 'friend', name: 'Pip the Penguin', price: 400, colors: ['#2b2d42', '#f6f0e4', '#ff9a1f'], capy: { species: 'penguin', fur: '#2b2d42' } },
  { id: 'friend_duck', slot: 'friend', name: 'Puddles the Duck', price: 400, colors: ['#ffd23f', '#ffffff', '#ff9a1f'], capy: { species: 'duck', fur: '#ffd23f' } },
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
  /** Different species you must have caught to open the Moonlight Lagoon. */
  lagoonUnlock: 5,
};

export const STARTER = { rod: 'twig', lure: 'worm', tube: 'tube_hibiscus', shirt: 'shirt_red', hat: 'hat_cap', friend: 'friend_capybara' } as const;

// ---------------------------------------------------------------- daily challenges and tournaments

export type DailyKind = 'count' | 'spot' | 'species' | 'weight' | 'distinct' | 'pond' | 'assist';
export interface DailyChallenge {
  id: string;
  text: string;
  kind: DailyKind;
  /** How many (fish, species, assists), or 1 for a single-target challenge. */
  n: number;
  spot?: SpotId;
  pond?: PondId;
  species?: SpeciesId;
  /** Minimum weight in pounds for 'weight' challenges. */
  lb?: number;
  reward: number;
}

/** Three of these are picked each day (the same three for everybody, by UTC date). */
export const DAILY: DailyChallenge[] = [
  { id: 'catch5', text: 'Catch 5 fish', kind: 'count', n: 5, reward: 40 },
  { id: 'catch10', text: 'Catch 10 fish', kind: 'count', n: 10, reward: 70 },
  { id: 'dock3', text: 'Catch 3 fish at the Dock', kind: 'spot', n: 3, pond: 'tropical', spot: 'dock', reward: 30 },
  { id: 'lily3', text: 'Catch 3 fish at the Lily Pads', kind: 'spot', n: 3, pond: 'tropical', spot: 'lily', reward: 35 },
  { id: 'falls3', text: 'Catch 3 fish at the Waterfall', kind: 'spot', n: 3, pond: 'tropical', spot: 'waterfall', reward: 35 },
  { id: 'carp', text: 'Catch a Lily Carp', kind: 'species', n: 1, species: 'lily_carp', reward: 30 },
  { id: 'bass', text: 'Catch a Splash Bass', kind: 'species', n: 1, species: 'splash_bass', reward: 40 },
  { id: 'cat', text: 'Catch a Mud Catfish', kind: 'species', n: 1, species: 'mud_catfish', reward: 45 },
  { id: 'darter', text: 'Catch a Rainbow Darter', kind: 'species', n: 1, species: 'rainbow_darter', reward: 40 },
  { id: 'sun2', text: 'Catch 2 Sunfish', kind: 'species', n: 2, species: 'sunfish', reward: 25 },
  { id: 'perch2', text: 'Catch 2 Pebble Perch', kind: 'species', n: 2, species: 'pebble_perch', reward: 25 },
  { id: 'big5', text: 'Land a fish over 5 lb', kind: 'weight', n: 1, lb: 5, reward: 50 },
  { id: 'big12', text: 'Land a fish over 12 lb', kind: 'weight', n: 1, lb: 12, reward: 90 },
  { id: 'variety3', text: 'Catch 3 different kinds of fish', kind: 'distinct', n: 3, reward: 45 },
  { id: 'variety5', text: 'Catch 5 different kinds of fish', kind: 'distinct', n: 5, reward: 80 },
  { id: 'lagoon', text: 'Catch a fish in the Moonlight Lagoon', kind: 'pond', n: 1, pond: 'lagoon', reward: 50 },
  { id: 'guppy', text: 'Catch a Glowfin Guppy', kind: 'species', n: 1, species: 'glow_guppy', reward: 40 },
  { id: 'eel', text: 'Catch a Starlight Eel', kind: 'species', n: 1, species: 'star_eel', reward: 55 },
  { id: 'assist', text: 'Help a friend with the net', kind: 'assist', n: 1, reward: 60 },
];

/** One species per week, Monday to Sunday (UTC): biggest catch wins. */
export const TOURNAMENT = {
  species: ['lily_carp', 'splash_bass', 'pebble_perch', 'moonray', 'mud_catfish', 'rainbow_darter', 'lantern_puffer', 'sunfish', 'star_eel', 'glow_guppy'] as SpeciesId[],
  /** Coins for places 1, 2, 3, and for 4th–10th. */
  prizes: [600, 400, 250, 100],
};

export const BALANCE = { SPECIES, PONDS, RODS, LURES, COSMETICS, SETTINGS, STARTER, DAILY, TOURNAMENT };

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
