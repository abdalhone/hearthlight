// Who looks like what in 3D (proto/DESIGN.md §18.1). Plain data: the KayKit body each look wears,
// its height, which of the body's own pieces it shows (weapons, shields, hats, capes), how its
// atlas is repainted so each person looks like themselves, what it carries, and how it moves.
// Keyed by the look's `id` (the same looks the billboards draw: entities/looks.js, ai/foes.js,
// people/cast.js). A look with no entry here falls back by kind (spec3dFor).
//
// recolour: { 'col,row': '#rrggbb' } repaints one swatch cell of the body's 8x4 gradient atlas,
// keeping its shading (each pixel keeps its brightness relative to the cell's mean).
// show: the optional pieces to keep (every other weapon, shield, hat and cape of the body is
// hidden). extras: pieces built in code (actors3d/extras.js). blade: the mesh the slash trail and
// the wind-up glint follow.

// Every optional piece a body carries (hidden unless a look shows it).
export const OPTIONAL = Object.freeze({
  knight: ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield', '1H_Sword', '2H_Sword', 'Knight_Helmet', 'Knight_Cape'],
  barbarian: ['1H_Axe_Offhand', 'Barbarian_Round_Shield', '1H_Axe', '2H_Axe', 'Mug', 'Barbarian_Hat', 'Barbarian_Cape'],
  mage: ['Spellbook', 'Spellbook_open', '1H_Wand', '2H_Staff', 'Mage_Hat', 'Mage_Cape'],
  rogue: ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable', 'Rogue_Cape'],
  rogue_hooded: ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable', 'Rogue_Cape'],
});

// A grown-up stands about 1.75 m (the cottages' doors are 2 m; the old sprites were ~1.5 m).
export const HUMAN_HEIGHT = 1.75;

export const LOOKS3D = Object.freeze({
  // The traveller: a knight's body without the helmet (the face shows), sword and a small badge
  // shield, a deep blue cloak.
  'tw-player': {
    body: 'knight',
    height: HUMAN_HEIGHT,
    show: ['1H_Sword', 'Badge_Shield', 'Knight_Cape'],
    blade: '1H_Sword',
    recolour: { '0,1': '#2f5f8f', '7,1': '#6d5338' },
    gait: { runFrom: 2.4, runTo: 3.4 },
  },
  // Isolde Varrow, the hunter: hooded, moss and olive, a knife in hand, her crossbow on her back.
  'tw-hunter': {
    body: 'rogue_hooded',
    height: HUMAN_HEIGHT * 0.97,
    show: ['Knife'],
    blade: 'Knife',
    extras: ['crossbowBack'],
    recolour: { '1,1': '#4c5b33', '0,1': '#6a6a3c', '1,0': '#a9552c', '5,2': '#5c4630' },
    attacks: { slash: '1H_Melee_Attack_Slice_Horizontal' },
  },
  // Corvin Slate, the sell-sword: a heavy man in charcoal and wine, an axe.
  'tw-bandit': {
    body: 'barbarian',
    height: HUMAN_HEIGHT * 1.05,
    show: ['1H_Axe'],
    blade: '1H_Axe',
    recolour: { '0,1': '#3b3c44', '1,1': '#3b3c44', '6,0': '#6e2934', '2,1': '#5c534b', '1,0': '#3e3a3a', '2,2': '#3e3a3a' },
    attacks: { cut: '1H_Melee_Attack_Slice_Diagonal', hack: '2H_Melee_Attack_Chop' },
  },
  // Ambrose Tull, the peddler: a mage's body with no staff, honey robe, wine hat, grey hair, a
  // satchel at his hip; a knife only when cornered (the satchel's).
  'tw-peddler': {
    body: 'mage',
    height: HUMAN_HEIGHT * 0.98,
    show: ['Mage_Hat'],
    blade: null,
    extras: ['satchel'],
    recolour: { '0,1': '#b08742', '1,1': '#6e2a3a', '5,0': '#c9a24a', '2,2': '#8a4a2a', '7,1': '#4a3a2c', '1,0': '#a39e94', '4,0': '#7d6a52' },
    gait: { idle: 'Unarmed_Idle' },
    attacks: { knife: '1H_Melee_Attack_Stab' },
  },
  // The Thornwood Goblin: a rogue's body made small and hunched, green-grey skin, big ears and a
  // long nose, eyes that catch the light, a crude blade.
  'tw-goblin': {
    body: 'rogue',
    height: HUMAN_HEIGHT * 0.75,
    show: ['Knife'],
    blade: 'Knife',
    extras: ['goblinHead', 'crudeBlade'],
    hunch: 0.32,
    recolour: { '0,0': '#7f9866', '1,0': '#6a8456', '0,1': '#5d4a35', '1,1': '#4a4f2c', '5,2': '#4f3f2c', '5,0': '#6b5a3a' },
    gait: { walk: 'Walking_B', runFrom: 2.0, runTo: 3.0 },
    attacks: { stab: '1H_Melee_Attack_Stab', lunge: '1H_Melee_Attack_Stab', feint: '1H_Melee_Attack_Slice_Diagonal', dirt: 'Throw' },
    glintEyes: true,
  },
  // A bramble cur: the sample fox, dark and thorned.
  'tw-bramble-cur': { body: 'cur', height: 0.72, extras: ['thorns'], quadruped: true },
  'tw-bramble': { body: 'cur', height: 0.72, extras: ['thorns'], quadruped: true },
  // The base's placeholder person.
  'tw-person': { body: 'rogue', height: HUMAN_HEIGHT, show: [] },
});

// The 3D spec of a look (or null: draw it as a billboard).
export function spec3dFor(look) {
  if (!look) return null;
  const s = LOOKS3D[look.id];
  if (s) return s;
  if (look.kind === 'creature') return LOOKS3D['tw-bramble'];
  if (look.kind === 'humanoid') return { body: 'rogue', height: HUMAN_HEIGHT * (look.scale ?? 1), show: [] };
  return null;
}
