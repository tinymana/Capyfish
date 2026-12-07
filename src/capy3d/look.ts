// The capybara and friends, shared with CAPY KART (tinymana/capykart: src/game/cosmetics.ts and
// src/game/characters.ts). Kept in step by copying: the 3D model in ./capy.ts reads this look.
// Capy Fish only uses a few of these options; the rest are here so the model code is unchanged.

export type Species = 'capybara' | 'otter' | 'redpanda' | 'axolotl' | 'koala' | 'frog' | 'penguin' | 'duck';

export interface Character {
  id: Species;
  /** The friend's name, as their CPU rival races. */
  name: string;
  /** The species, for the picker. */
  label: string;
  icon: string;
  /** Fur colours for this species (the first is the signature one). */
  fur: string[];
  /** How to unlock (shown on the lock). */
  how: string;
  /** Grand Prix where this friend races as a rival (beat the cup to unlock them). */
  cup?: string;
  /** Or buy outright. */
  price: number;
}

export const CHARACTER_PRICE = 6000;

export const CHARACTERS: Character[] = [
  { id: 'capybara', name: 'Capybara', label: 'Capybara', icon: '🐹', fur: ['#a8693d', '#9c6238', '#b8794a', '#8d5a33', '#c48a55', '#7a4a2a', '#b07a4a', '#d2a06a', '#6b4a35', '#a59a90'], how: '', price: 0 },
  { id: 'otter', name: 'Ollie the Otter', label: 'Otter', icon: '🦦', fur: ['#7a5236', '#5e3f2a', '#9a6a46', '#4a3324'], how: 'Win the Tropical Cup', cup: 'Tropical Cup', price: CHARACTER_PRICE },
  { id: 'redpanda', name: 'Maple the Red Panda', label: 'Red Panda', icon: '🍁', fur: ['#c8552a', '#a8401c', '#d8703a', '#8a3418'], how: 'Win the Chill Cup', cup: 'Chill Cup', price: CHARACTER_PRICE },
  { id: 'axolotl', name: 'Lottie the Axolotl', label: 'Axolotl', icon: '🦎', fur: ['#ffb3c9', '#ff8fb0', '#c9b3ff', '#fff0c9', '#9be8d8'], how: 'Win the Neon Cup', cup: 'Neon Cup', price: CHARACTER_PRICE },
  { id: 'koala', name: 'Kobi the Koala', label: 'Koala', icon: '🐨', fur: ['#9aa0a8', '#7d848e', '#b8bec6', '#8a7f78'], how: 'Win the Chaos Cup', cup: 'Chaos Cup', price: CHARACTER_PRICE },
  { id: 'frog', name: 'Ribbit the Frog', label: 'Frog', icon: '🐸', fur: ['#5fbf4a', '#3fa040', '#9be15d', '#2fc4b2', '#e8c840'], how: 'Win the Mana Cup', cup: 'Mana Cup', price: CHARACTER_PRICE },
  { id: 'penguin', name: 'Pip the Penguin', label: 'Penguin', icon: '🐧', fur: ['#2b2d42', '#3a4a6a', '#5a5f6e'], how: 'Win any Grand Prix in Mirror mode', price: CHARACTER_PRICE },
  { id: 'duck', name: 'Puddles the Duck', label: 'Duck', icon: '🦆', fur: ['#ffd23f', '#ffffff', '#c89a5a', '#6a8a5a'], how: 'Complete 15 daily challenges', price: CHARACTER_PRICE },
];

export type Personality = 'chill' | 'sleepy' | 'overconfident' | 'competitive' | 'goofy' | 'fancy' | 'chaotic';

export interface CapyLook {
  /** Which friend: the capybara or an unlocked character. */
  species: Species;
  fur: string;
  pattern: 'none' | 'socks' | 'mask' | 'spots' | 'stripe';
  /** Body size, 0.9–1.15. */
  size: number;
  /** Chubbiness, 0–1. */
  chub: number;
  eyes: 'relaxed' | 'round' | 'sparkly' | 'sleepy';
  mouth: 'content' | 'grin' | 'serene' | 'smug' | 'o';
  nose: string;
  ears: 'round' | 'pointy' | 'floppy' | 'tiny';
  hat: (typeof CAPY_OPTIONS.hat)[number]['id'];
  hatColor: string;
  glasses: (typeof CAPY_OPTIONS.glasses)[number]['id'];
  neck: (typeof CAPY_OPTIONS.neck)[number]['id'];
  face: (typeof CAPY_OPTIONS.face)[number]['id'];
  back: (typeof CAPY_OPTIONS.back)[number]['id'];
  /** Fur skin: natural, or a pattern (camo, tiger, galaxy…). */
  skin: (typeof CAPY_OPTIONS.skin)[number]['id'];
  headphones: boolean;
  outfit: 'tee' | 'hawaiian' | 'racing' | 'tuxedo' | 'pajamas' | 'pirate' | 'superhero' | 'dino' | 'holiday';
  outfitColor: string;
  personality: Personality;
}

export interface Option<T extends string = string> {
  id: T;
  label: string;
  price: number;
}

/**
 * Every shop price is written at its launch value and scaled here (Dec 2026 rebalance: prices ×2
 * and race pay about ⅔, so the full shop takes about three times as long; see DECISIONS).
 */
export const PRICE_SCALE = 2;
const o = <T extends string>(id: T, label: string, price = 0): Option<T> => ({ id, label, price: price * PRICE_SCALE });

export const CAPY_OPTIONS = {
  pattern: [o('none', 'Plain'), o('socks', 'Socks'), o('mask', 'Mask'), o('spots', 'Spots'), o('stripe', 'Stripe')],
  eyes: [o('relaxed', 'Relaxed'), o('round', 'Round'), o('sparkly', 'Sparkly'), o('sleepy', 'Sleepy')],
  mouth: [o('content', 'Content'), o('grin', 'Grin'), o('serene', 'Serene'), o('smug', 'Smug'), o('o', 'Ooh')],
  ears: [o('round', 'Round'), o('pointy', 'Pointy'), o('floppy', 'Floppy'), o('tiny', 'Tiny')],
  hat: [
    o('none', 'No hat'), o('cap', 'Baseball cap'), o('helmet', 'Racing helmet', 100), o('cowboy', 'Cowboy hat', 150),
    o('viking', 'Viking helmet', 200), o('straw', 'Straw hat', 80), o('flowers', 'Flower crown', 120), o('crown', 'Crown', 500), o('tophat', 'Top hat', 250),
    o('orange', 'Yuzu on head', 120), o('duckling', 'Duckling buddy', 250), o('party', 'Party hat', 60), o('propeller', 'Propeller beanie', 150),
    o('chef', 'Chef hat', 120), o('wizard', 'Wizard hat', 300), o('tricorn', 'Pirate hat', 200), o('bunny', 'Bunny ears', 150),
    o('frog', 'Frog hat', 220), o('cone', 'Traffic cone', 90), o('beanie', 'Pom-pom beanie', 80), o('halo', 'Halo', 400),
    o('unicorn', 'Unicorn horn', 350), o('antlers', 'Antlers', 200), o('mushroom', 'Mushroom cap', 180), o('grad', 'Graduation cap', 150),
    o('santa', 'Santa hat', 150), o('astronaut', 'Space helmet', 500), o('bucket', 'Bucket hat', 70), o('nest', 'Bird nest', 220),
    o('banana', 'Banana peel', 100), o('toast', 'Slice of toast', 90), o('fish', 'Fish hat', 160),
  ],
  glasses: [
    o('none', 'None'), o('shades', 'Sunglasses'), o('hearts', 'Heart glasses', 120), o('goggles', 'Goggles', 100),
    o('monocle', 'Monocle', 150), o('nerd', 'Big round glasses', 80), o('star', 'Star glasses', 140), o('threed', '3D glasses', 100),
    o('pixel', 'Pixel shades', 250), o('eyepatch', 'Eye patch', 90), o('visor', 'Cyber visor', 300),
  ],
  neck: [
    o('none', 'None'), o('chain', 'Gold chain', 300), o('bowtie', 'Bow tie', 120), o('scarf', 'Scarf', 100),
    o('lei', 'Flower lei', 120), o('medal', 'Gold medal', 250), o('bandana', 'Bandana', 80), o('pearls', 'Pearls', 300), o('bell', 'Bell collar', 150),
  ],
  face: [
    o('none', 'None'), o('mustache', 'Mustache', 100), o('curly', 'Curly mustache', 150), o('beard', 'Wizard beard', 200),
    o('clown', 'Clown nose', 80), o('blush', 'Rosy cheeks', 50), o('bubble', 'Bubble gum', 120), o('tongue', 'Silly tongue', 60), o('whiskers', 'Cat whiskers', 70),
  ],
  back: [
    o('none', 'None'), o('backpack', 'Backpack', 100), o('wings', 'Angel wings', 350), o('batwings', 'Bat wings', 300), o('butterfly', 'Butterfly wings', 280),
    o('jetpack', 'Jetpack', 450), o('shell', 'Turtle shell', 250), o('guitar', 'Guitar', 200), o('balloon', 'Balloon', 80), o('surf', 'Surfboard', 150), o('teddy', 'Teddy bear', 180),
  ],
  skin: [
    o('natural', 'Natural'), o('camo', 'Jungle camo', 200), o('desert', 'Desert camo', 200), o('snowcamo', 'Snow camo', 200),
    o('tiger', 'Tiger', 300), o('zebra', 'Zebra', 300), o('leopard', 'Leopard', 300), o('candy', 'Candy stripe', 300),
    o('pixel', 'Pixel', 250), o('rainbow', 'Rainbow', 400), o('lava', 'Lava', 450), o('galaxy', 'Galaxy', 500), o('golden', 'Solid gold', 1000),
  ],
  headphones: [o('off', 'No headphones'), o('on', 'Headphones', 150)],
  outfit: [
    o('tee', 'T-shirt'), o('hawaiian', 'Hawaiian shirt'), o('racing', 'Racing suit', 200), o('tuxedo', 'Tuxedo', 300), o('pajamas', 'Pajamas', 150),
    o('pirate', 'Pirate outfit', 250), o('superhero', 'Superhero cape', 350), o('dino', 'Dinosaur costume', 400), o('holiday', 'Holiday sweater', 200),
  ],
  personality: [
    o('chill', 'Extremely Chill'), o('sleepy', 'Sleepy'), o('overconfident', 'Overconfident'), o('competitive', 'Competitive'),
    o('goofy', 'Goofy'), o('fancy', 'Fancy'), o('chaotic', 'Chaotic'),
  ],
} as const;


export const DEFAULT_CAPY: CapyLook = {
  species: 'capybara', fur: '#a8693d', pattern: 'none', size: 1, chub: 0.4, eyes: 'relaxed', mouth: 'content', nose: '#3a2418', ears: 'round',
  hat: 'cap', hatColor: '#e8473c', glasses: 'shades', neck: 'none', face: 'none', back: 'none', skin: 'natural', headphones: false, outfit: 'hawaiian', outfitColor: '#e8473c', personality: 'chill',
};

