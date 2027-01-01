// Words and numbers: attacks, powers, enemies, great ones, lands, scars.
export const R = 21; // how wide a place is
export const SLOT_AT = [1, 3, 5, 8, 12]; // the levels that give you a place for a power
export const SLOT_KEYS = ['Q', 'R', 'F', 'C', 'V'];
export const slotsAt = (lvl) => SLOT_AT.filter((n) => lvl >= n).length;
export const needXp = (lvl) => Math.round(14 + lvl * 13);

// ---- your own blows ---- (wind: until it lands, act: how long it cuts, rec: until you are free)
export const BLOWS = {
  light: [
    { clip: '1H_Melee_Attack_Slice_Diagonal', key: [0.22, 0.47, 0.9], wind: 0.24, act: 0.1, rec: 0.34, free: 0.14, reach: 2.7, arc: 1.25, k: 1, poise: 14, move: 1.1, cost: 13 },
    { clip: '1H_Melee_Attack_Slice_Horizontal', key: [0.15, 0.32, 0.9], wind: 0.22, act: 0.1, rec: 0.34, free: 0.14, reach: 2.7, arc: 1.45, k: 1.05, poise: 14, move: 1, cost: 13 },
    { clip: '2H_Melee_Attack_Chop', key: [0.55, 0.86, 1.45], wind: 0.38, act: 0.1, rec: 0.5, free: 0.28, reach: 3, arc: 0.8, k: 1.6, poise: 30, move: 1.5, cost: 17, end: true },
  ],
  heavy: { clip: '2H_Melee_Attack_Slice', key: [0.3, 0.5, 1.05], wind: 0.34, act: 0.12, rec: 0.55, free: 0.34, reach: 3.1, arc: 1.5, k: 2, poise: 42, move: 1.8, cost: 26, heavy: true },
  lunge: { clip: '1H_Melee_Attack_Stab', key: [0.2, 0.42, 1.2], wind: 0.2, act: 0.14, rec: 0.42, free: 0.22, reach: 3.2, arc: 0.5, k: 1.3, poise: 20, move: 3, cost: 15 },
};

// ---- what you can take ----
export const POWERS = {
  grasp: { name: 'The Kneeling Dead', text: 'two dead men rise and fight for you', cd: 22, color: '#ffb45a' },
  charge: { name: 'Oathbreaker Rush', text: 'rush through them and break their guard', cd: 8, color: '#c9d2e6' },
  quake: { name: 'Gravequake', text: 'split the ground before you', cd: 10, color: '#d9a066' },
  rage: { name: 'Red Fury', text: 'for 9 seconds: faster, and far stronger', cd: 24, color: '#ff3b2a' },
  step: { name: 'Shade Step', text: 'vanish, and stab from behind', cd: 8, color: '#b57bff' },
  volley: { name: 'Black Volley', text: 'seven arrows at once', cd: 7, color: '#e8d27a' },
  fire: { name: 'Pyre Heart', text: 'a great ball of fire that bursts', cd: 9, color: '#ff6a2a' },
  frost: { name: 'Winter Breath', text: 'all around you freeze', cd: 14, color: '#7fdcff' },
  bolt: { name: 'Judgement', text: 'lightning falls on them, one after another', cd: 11, color: '#ffe36a' },
  drain: { name: 'Marrow Kiss', text: 'drink the life of the one before you', cd: 15, color: '#8dff9a' },
  pounce: { name: 'Wolf Leap', text: 'fall on your prey from far away', cd: 7, color: '#ff8a3a' },
  blade: { name: 'Ember Oath', text: 'your blade burns and throws waves of fire', cd: 26, color: '#ff8a2a', great: true },
  moon: { name: 'The Mourning Pack', text: 'ghost wolves run through them all', cd: 18, color: '#9fd0ff', great: true },
  still: { name: 'The Long Winter', text: 'time stands still for all but you', cd: 30, color: '#bff2ff', great: true },
  roots: { name: 'Roots of the Old God', text: 'the earth opens in eight directions', cd: 20, color: '#7dffb0', great: true },
  hole: { name: 'The First Mouth', text: 'a mouth in the world that swallows all', cd: 28, color: '#ff4a1f', great: true },
};

// ---- their blows ---- min, max: the distance it is used from. turn: how well it follows you while it lifts its arm
const C2 = { clip: '2H_Melee_Attack_Chop', key: [0.55, 0.86, 1.45] };
const S2 = { clip: '2H_Melee_Attack_Slice', key: [0.3, 0.5, 1.05] };
const SP = { clip: '2H_Melee_Attack_Spin', key: [0.62, 0.85, 2] };
const DG = { clip: '1H_Melee_Attack_Slice_Diagonal', key: [0.28, 0.47, 0.9] };
const HZ = { clip: '1H_Melee_Attack_Slice_Horizontal', key: [0.18, 0.32, 0.9] };
const ST = { clip: '1H_Melee_Attack_Stab', key: [0.2, 0.42, 1.3] };
const CP = { clip: '1H_Melee_Attack_Chop', key: [0.42, 0.65, 1] };
const CR = { clip: 'Spellcast_Raise', key: [0.8, 1.25, 2] };
const CS = { clip: 'Spellcast_Shoot', key: [0.18, 0.33, 0.85] };
const BW = { clip: '2H_Ranged_Shoot', key: [0.1, 0.17, 0.9] };
const RO = { clip: 'Taunt_Longer', key: [1.0, 1.75, 2.15] };
const WB = { clip: 'Attack', key: [0.3, 0.5, 0.85] };
const WJ = { clip: 'Gallop_Jump', key: [0.22, 0.5, 0.75] };
const SB = { clip: 'Attack_Headbutt', key: [0.25, 0.42, 0.85] };
const SJ = { clip: 'Jump_toIdle', key: [0.45, 0.9, 1.05] };
export const A = {
  // the small ones
  slash: { ...DG, wind: 0.62, act: 0.12, rec: 0.7, reach: 2.4, arc: 1.1, dmg: 15, move: 1.1, min: 0, max: 2.9 },
  double: { ...DG, wind: 0.6, act: 0.1, rec: 0.25, reach: 2.4, arc: 1.1, dmg: 13, move: 1, min: 0, max: 2.9, next: 'slash2' },
  slash2: { ...HZ, wind: 0.36, act: 0.1, rec: 0.8, reach: 2.5, arc: 1.3, dmg: 15, move: 1, min: 9, max: 0 },
  late: { ...CP, wind: 1.05, act: 0.1, rec: 0.9, reach: 2.6, arc: 0.8, dmg: 22, move: 1.8, min: 1, max: 4 },
  thrust: { ...ST, wind: 0.6, act: 0.16, rec: 0.85, reach: 3, arc: 0.45, dmg: 20, move: 3.2, min: 2, max: 5.5 },
  cleave: { ...C2, wind: 0.95, act: 0.1, rec: 1.05, kind: 'slam', ahead: 2.1, r: 2, dmg: 30, move: 1.2, min: 0, max: 3.6, quake: true },
  reap: { ...S2, wind: 0.75, act: 0.14, rec: 0.8, reach: 3.1, arc: 1.7, dmg: 24, move: 1, min: 0, max: 3.4 },
  whirl: { ...SP, wind: 0.7, act: 0.7, rec: 0.9, reach: 3, arc: 3.2, dmg: 20, move: 3.5, min: 0, max: 4, spin: true },
  flurry: { ...DG, wind: 0.42, act: 0.1, rec: 0.12, reach: 2.7, arc: 1.2, dmg: 16, move: 1.5, min: 0, max: 3.6, next: 'flurry2' },
  flurry2: { ...HZ, wind: 0.28, act: 0.1, rec: 0.12, reach: 2.7, arc: 1.3, dmg: 16, move: 1.5, min: 9, max: 0, next: 'cleave2' },
  cleave2: { ...C2, wind: 0.55, act: 0.1, rec: 1.2, kind: 'slam', ahead: 2, r: 1.9, dmg: 26, move: 1.5, min: 9, max: 0, quake: true },
  stab: { ...ST, wind: 0.4, act: 0.12, rec: 0.6, reach: 2.5, arc: 0.6, dmg: 15, move: 2, min: 0, max: 3.5 },
  behind: { ...ST, kind: 'blink', wind: 0.62, act: 0.12, rec: 0.9, reach: 2.5, arc: 0.8, dmg: 20, move: 1.6, min: 2.5, max: 9 },
  shot: { ...BW, kind: 'shot', shot: 'arrow', speed: 21, wind: 0.8, act: 0.1, rec: 0.7, dmg: 14, min: 3, max: 18 },
  fan: { ...BW, kind: 'shot', shot: 'arrow', speed: 18, n: 5, spread: 0.7, wind: 1, act: 0.1, rec: 0.9, dmg: 12, min: 2, max: 12 },
  ember: { ...CS, kind: 'shot', shot: 'fire', speed: 11, homing: 0.9, boom: 1.6, wind: 0.8, act: 0.1, rec: 0.8, dmg: 18, min: 2, max: 16 },
  pillar: { ...CR, kind: 'rain', zone: 'fire', n: 3, r: 1.7, delay: 0.95, wind: 0.8, act: 0.1, rec: 0.9, dmg: 22, min: 2, max: 16 },
  shards: { ...CS, kind: 'shot', shot: 'ice', speed: 15, n: 3, spread: 0.42, wind: 0.75, act: 0.1, rec: 0.8, dmg: 14, slow: 2, min: 2, max: 14 },
  rime: { ...CR, kind: 'ring', speed: 8, wide: 8, wind: 0.9, act: 0.1, rec: 0.9, dmg: 18, ring: 'ice', slow: 2, min: 0, max: 6 },
  strike: { ...CR, kind: 'rain', zone: 'bolt', n: 5, r: 1.3, delay: 0.7, gap: 0.22, wind: 0.8, act: 0.1, rec: 1, dmg: 20, min: 2, max: 18 },
  spark: { ...CS, kind: 'shot', shot: 'spark', speed: 19, wind: 0.55, act: 0.1, rec: 0.7, dmg: 14, min: 2, max: 16 },
  curse: { ...CS, kind: 'shot', shot: 'soul', speed: 6.5, homing: 2.2, n: 3, spread: 1.4, lives: 4, wind: 0.9, act: 0.1, rec: 0.9, dmg: 15, min: 2, max: 18 },
  call: { ...CR, kind: 'summon', who: 'hollow', n: 2, wind: 1.1, act: 0.1, rec: 1, dmg: 0, min: 4, max: 20, cool: 16 },
  bite: { ...WB, wind: 0.42, act: 0.12, rec: 0.6, reach: 2.2, arc: 0.8, dmg: 14, move: 1.3, min: 0, max: 2.8 },
  leap: { ...WJ, kind: 'leap', wind: 0.45, act: 0.42, rec: 0.7, r: 1.5, dmg: 18, min: 3, max: 8 },
  // Oswin
  o1: { ...S2, wind: 0.72, act: 0.13, rec: 0.3, reach: 4.6, arc: 1.5, dmg: 24, move: 2, min: 0, max: 5.5, next: 'o2' },
  o2: { ...HZ, wind: 0.5, act: 0.13, rec: 0.35, reach: 4.6, arc: 1.6, dmg: 24, move: 2, min: 9, max: 0, next: 'o3', rest: 0.5 },
  o3: { ...C2, wind: 0.95, act: 0.1, rec: 1.25, kind: 'slam', ahead: 3.4, r: 2.6, dmg: 34, move: 2, min: 9, max: 0, quake: true },
  o4: { ...ST, wind: 0.85, act: 0.22, rec: 1, reach: 5, arc: 0.4, dmg: 30, move: 6.5, min: 5, max: 11 },
  o5: { ...C2, kind: 'leap', wind: 0.7, act: 0.62, rec: 1.25, r: 3.6, dmg: 36, min: 6, max: 15, quake: true, high: 4 },
  o6: { ...SP, wind: 0.85, act: 0.8, rec: 1.1, reach: 4.7, arc: 3.2, dmg: 26, move: 3, min: 0, max: 4, spin: true },
  o7: { ...DG, kind: 'wave', wind: 0.7, act: 0.1, rec: 0.3, reach: 4.4, arc: 1.2, dmg: 24, speed: 15, min: 4, max: 16, next: 'o8', late: true },
  o8: { ...HZ, kind: 'wave', wind: 0.5, act: 0.1, rec: 1, reach: 4.4, arc: 1.2, dmg: 24, speed: 15, min: 9, max: 0 },
  o9: { ...C2, kind: 'ring', wind: 1.3, act: 0.1, rec: 1.3, speed: 11, wide: 20, n: 2, gap: 0.55, dmg: 28, ring: 'fire', min: 0, max: 20, late: true, cool: 9 },
  // The Mourner
  m1: { ...WB, wind: 0.55, act: 0.14, rec: 0.25, reach: 4.8, arc: 0.9, dmg: 22, move: 2.5, min: 0, max: 5.5, next: 'm2' },
  m2: { ...WB, wind: 0.4, act: 0.14, rec: 0.8, reach: 4.8, arc: 1, dmg: 24, move: 2.5, min: 9, max: 0 },
  m3: { ...WJ, kind: 'leap', wind: 0.6, act: 0.5, rec: 0.35, r: 3, dmg: 28, min: 5, max: 14, high: 2.6, next: 'm4', rest: 0.5 },
  m4: { ...WJ, kind: 'leap', wind: 0.45, act: 0.45, rec: 1, r: 3, dmg: 28, min: 9, max: 0, high: 2.6 },
  m5: { clip: 'Gallop', key: [0.05, 0.2, 0.4], kind: 'charge', wind: 0.75, act: 1, rec: 0.9, reach: 2.4, dmg: 26, speed: 19, min: 6, max: 18, loops: true },
  m6: { ...WB, clip: 'Attack', key: [0.28, 0.3, 0.32], kind: 'shot', shot: 'moon', speed: 10, n: 9, spread: 5.6, wind: 1.2, act: 0.1, rec: 1, dmg: 20, min: 0, max: 20, late: true, cool: 7, howl: true },
  m7: { ...WB, clip: 'Attack', key: [0.28, 0.3, 0.32], kind: 'rain', zone: 'moon', n: 9, r: 1.9, delay: 1, gap: 0.16, wind: 1, act: 0.1, rec: 1.4, dmg: 24, min: 0, max: 20, late: true, cool: 10, howl: true },
  // Ysra
  y1: { ...S2, wind: 0.8, act: 0.14, rec: 0.3, reach: 4.6, arc: 1.7, dmg: 24, move: 2.5, min: 0, max: 5.5, next: 'y2' },
  y2: { ...HZ, wind: 0.6, act: 0.14, rec: 1, reach: 4.8, arc: 1.9, dmg: 26, move: 2.5, min: 9, max: 0 },
  y3: { ...CS, kind: 'shot', shot: 'ice', speed: 16, n: 5, spread: 0.9, wind: 0.75, act: 0.1, rec: 0.3, dmg: 18, slow: 1.5, min: 4, max: 20, next: 'y4' },
  y4: { ...CS, kind: 'shot', shot: 'ice', speed: 16, n: 6, spread: 1.1, wind: 0.5, act: 0.1, rec: 0.9, dmg: 18, slow: 1.5, min: 9, max: 0 },
  y5: { ...CR, kind: 'ring', speed: 9, wide: 20, wind: 1.1, act: 0.1, rec: 1.1, dmg: 24, ring: 'ice', slow: 2, min: 0, max: 7, cool: 6 },
  y6: { ...S2, kind: 'blink', wind: 0.9, act: 0.14, rec: 1, reach: 4.6, arc: 1.8, dmg: 28, move: 1.5, min: 5, max: 20 },
  y7: { ...CR, kind: 'rain', zone: 'ice', n: 12, r: 1.8, delay: 1, gap: 0.14, wind: 1, act: 0.1, rec: 1.2, dmg: 24, min: 3, max: 20, late: true, cool: 8 },
  y8: { ...CR, kind: 'ring', speed: 8, wide: 20, n: 3, gap: 0.8, wind: 1.3, act: 0.1, rec: 1.6, dmg: 24, ring: 'ice', slow: 1, min: 0, max: 20, late: true, cool: 11 },
  // Cernos
  c1: { ...SB, wind: 0.65, act: 0.14, rec: 0.8, reach: 5, arc: 1.1, dmg: 28, move: 2.5, min: 0, max: 6 },
  c2: { ...SJ, kind: 'slam', ahead: 1.5, r: 4.2, wind: 0.95, act: 0.1, rec: 1, dmg: 30, min: 0, max: 5, quake: true },
  c3: { clip: 'Gallop', key: [0.05, 0.2, 0.4], kind: 'charge', wind: 0.9, act: 1.1, rec: 1, reach: 2.6, dmg: 32, speed: 19, min: 6, max: 20, loops: true },
  c4: { ...SJ, kind: 'line', zone: 'root', lines: 3, spread: 1, n: 8, r: 1.5, delay: 0.5, gap: 0.09, wind: 0.95, act: 0.1, rec: 1, dmg: 26, min: 3, max: 20 },
  c5: { ...SJ, kind: 'line', zone: 'root', lines: 8, spread: 6.28, n: 8, r: 1.4, delay: 0.5, gap: 0.1, wind: 1.1, act: 0.1, rec: 1.3, dmg: 26, min: 0, max: 20, late: true, cool: 8 },
  c6: { ...SB, kind: 'shot', shot: 'soul', speed: 7, homing: 1.8, n: 6, spread: 4, lives: 5, wind: 1, act: 0.1, rec: 1, dmg: 20, min: 0, max: 20, late: true, cool: 9 },
  // The First Hunger: everything you are
  h1: { ...DG, wind: 0.55, act: 0.12, rec: 0.2, reach: 4.5, arc: 1.4, dmg: 24, move: 2.4, min: 0, max: 5.5, next: 'h2' },
  h2: { ...HZ, wind: 0.42, act: 0.12, rec: 0.2, reach: 4.6, arc: 1.6, dmg: 24, move: 2.4, min: 9, max: 0, next: 'h3' },
  h3: { ...C2, wind: 0.85, act: 0.1, rec: 1.1, kind: 'slam', ahead: 3.4, r: 2.8, dmg: 34, move: 2.4, min: 9, max: 0, quake: true },
  h4: { ...S2, kind: 'blink', wind: 0.8, act: 0.14, rec: 0.9, reach: 4.6, arc: 1.6, dmg: 28, move: 2, min: 5, max: 20 },
  h5: { ...C2, kind: 'leap', wind: 0.6, act: 0.6, rec: 1.1, r: 3.6, dmg: 36, min: 6, max: 16, quake: true, high: 4 },
  h6: { ...CS, kind: 'shot', shot: 'fire', speed: 13, homing: 0.8, n: 3, spread: 0.9, boom: 1.8, wind: 0.7, act: 0.1, rec: 0.8, dmg: 22, min: 4, max: 20 },
  h7: { ...CR, kind: 'maw', pull: 9, r: 4.2, wind: 1.7, act: 0.15, rec: 1.5, dmg: 46, min: 0, max: 14, cool: 10, heal: 0.03 },
  h8: { ...CR, kind: 'rain', zone: 'bolt', n: 14, r: 1.6, delay: 0.85, gap: 0.12, wind: 0.9, act: 0.1, rec: 1, dmg: 26, min: 0, max: 20, late: true, cool: 8 },
  h9: { ...SP, wind: 0.7, act: 0.9, rec: 0.9, reach: 4.8, arc: 3.2, dmg: 28, move: 5, min: 0, max: 6, spin: true, late: true },
  h10: { ...C2, kind: 'ring', wind: 1.2, act: 0.1, rec: 1.2, speed: 11, wide: 20, n: 3, gap: 0.6, dmg: 30, ring: 'fire', min: 0, max: 20, late: true, cool: 10 },
};
for (const k in A) A[k].id = k;

export const KINDS = {
  hollow: { name: 'Hollow Soldier', power: 'grasp', hp: 62, poise: 30, speed: 3.5, h: 1.8, moves: ['slash', 'double', 'late'], xp: 9 },
  wolf: { name: 'Grave Wolf', power: 'pounce', hp: 46, poise: 24, speed: 6.2, h: 1.15, moves: ['bite', 'leap'], xp: 8, beast: true },
  archer: { name: 'Blind Archer', power: 'volley', hp: 48, poise: 22, speed: 3.6, h: 1.8, far: 9, moves: ['shot', 'fan', 'stab'], xp: 10 },
  shade: { name: 'Shade', power: 'step', hp: 64, poise: 28, speed: 5, h: 1.75, moves: ['stab', 'behind', 'double'], xp: 13 },
  knight: { name: 'Oathless Knight', power: 'charge', hp: 120, poise: 55, speed: 3.3, h: 1.95, moves: ['slash', 'thrust', 'double', 'late'], guard: 0.55, xp: 18 },
  brute: { name: 'Gravedigger', power: 'quake', hp: 170, poise: 75, speed: 3, h: 2.35, moves: ['cleave', 'reap', 'whirl'], xp: 22 },
  pyre: { name: 'Pyre Witch', power: 'fire', hp: 66, poise: 26, speed: 3.2, h: 1.85, far: 10, moves: ['ember', 'pillar'], xp: 15 },
  frost: { name: 'Winter Nun', power: 'frost', hp: 70, poise: 28, speed: 3.2, h: 1.85, far: 8, moves: ['shards', 'rime'], xp: 15 },
  storm: { name: 'Storm Judge', power: 'bolt', hp: 70, poise: 28, speed: 3.4, h: 1.9, far: 10, moves: ['spark', 'strike'], xp: 16 },
  priest: { name: 'Marrow Priest', power: 'drain', hp: 84, poise: 32, speed: 3, h: 1.95, far: 10, moves: ['curse', 'call'], xp: 20 },
  berserker: { name: 'Red Penitent', power: 'rage', hp: 150, poise: 60, speed: 4.6, h: 2.15, moves: ['flurry', 'reap', 'thrust'], xp: 24 },
  // the great ones
  oswin: { name: 'Oswin, Knight Without a Grave', says: 'He buried his king. No one was left to bury him.', power: 'blade', hp: 2500, poise: 270, speed: 3.6, h: 3.9, moves: ['o1', 'o4', 'o5', 'o6', 'o7', 'o9'], xp: 90, great: true, color: '#ff8a2a' },
  mourner: { name: 'The Mourner', says: 'She has howled at one grave for a hundred years.', power: 'moon', hp: 2250, poise: 250, speed: 6.4, h: 3.1, moves: ['m1', 'm3', 'm5', 'm6', 'm7'], xp: 90, great: true, beast: true, color: '#9fd0ff' },
  ysra: { name: 'Ysra, Who Stopped the Winter', says: 'The snow asked her to dance. She never stopped.', power: 'still', hp: 2700, poise: 270, speed: 3.8, h: 3.5, moves: ['y1', 'y3', 'y5', 'y6', 'y7', 'y8'], xp: 130, great: true, color: '#8fe6ff' },
  cernos: { name: 'Cernos, the Rotting God', says: 'They stopped praying. He did not stop listening.', power: 'roots', hp: 2900, poise: 300, speed: 5, h: 4.6, moves: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'], xp: 130, great: true, beast: true, color: '#7dffb0' },
  hunger: { name: 'The First Hunger', says: 'It ate the gods, and then it was alone. It has waited for you.', power: 'hole', hp: 3200, poise: 320, speed: 4.4, h: 3.8, moves: ['h1', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9', 'h10'], xp: 200, great: true, color: '#ff4a1f' },
};
for (const k in KINDS) KINDS[k].id = k;

// ---- three lands, four places each, then a great one ----
export const LANDS = [
  { name: 'The Ashen Graves', look: 'graves', great: ['oswin', 'mourner'], packs: [['hollow', 'hollow'], ['hollow', 'hollow', 'wolf'], ['hollow', 'archer', 'wolf', 'wolf'], ['knight', 'hollow', 'archer'], ['shade', 'wolf', 'hollow', 'archer']], elite: ['knight', 'shade'] },
  { name: 'The Drowned Cathedral', look: 'cathedral', great: ['ysra', 'cernos'], packs: [['knight', 'frost', 'hollow', 'hollow'], ['shade', 'shade', 'archer'], ['brute', 'priest', 'wolf'], ['knight', 'storm', 'shade'], ['frost', 'brute', 'knight']], elite: ['brute', 'priest'] },
  { name: 'The Throne of Cinders', look: 'cinders', great: ['hunger'], packs: [['berserker', 'pyre', 'hollow'], ['knight', 'knight', 'storm'], ['brute', 'shade', 'pyre', 'wolf'], ['berserker', 'priest', 'knight'], ['berserker', 'frost', 'brute']], elite: ['berserker', 'storm'] },
];
export const ROOMS = 4;
export const landOf = (run) => LANDS[run.land % 3];
// how much harder it is
export const harder = (run) => {
  const d = run.land + (run.room - 1) / 5;
  return { hp: (1.15 + 0.66 * d) * (run.land > 2 ? 1.15 ** (run.land - 2) : 1), dmg: 1.3 + 0.48 * d };
};

// the gate you take says what waits behind it when all are dead
export const GATES = {
  scar: { name: 'A Scar', text: 'choose a gift of pain', color: '#ff6a3a' },
  blood: { name: 'Blood', text: '+14 life for this run, and you are healed', color: '#ff3b4a' },
  cup: { name: 'A Full Cup', text: 'all your flasks are filled, and one more', color: '#ffb04a' },
  bones: { name: 'Marrow', text: 'much marrow for the altar', color: '#e6dcc0' },
  hunt: { name: 'The Hunt', text: 'a champion. He leaves two scars', color: '#c05cff', hard: true },
};

// ---- scars: gifts of a run ----
export const SCARS = {
  vigor: { name: 'Thick Blood', text: '+22 life' },
  edge: { name: 'Sharper Tooth', text: 'your blade is 16% stronger' },
  breath: { name: 'Deep Lungs', text: '+22 stamina, and it comes back faster' },
  leech: { name: 'Leech', text: 'every blow heals you a little' },
  rip: { name: 'Executioner', text: 'tearing a broken enemy hurts 50% more' },
  cinder: { name: 'Cinder Blood', text: 'a perfect dodge bursts in fire', max: 2 },
  reach: { name: 'Long Tooth', text: 'your blade reaches further', max: 2 },
  chill: { name: 'Grave Chill', text: 'your heavy blows slow them', max: 1 },
  feast: { name: 'Feast', text: 'devouring makes all your powers ready', max: 1 },
  maw: { name: 'Second Maw', text: 'devouring heals you far more' },
  mind: { name: 'Hungry Mind', text: 'powers return 15% sooner', max: 4 },
  cup: { name: 'Deeper Cup', text: 'one more flask, filled', max: 3 },
  last: { name: 'Refusal', text: 'once, you do not die', max: 1 },
  third: { name: 'The Third Blow', text: 'the last blow of three is 45% stronger', max: 3 },
  iron: { name: 'Iron Skin', text: 'you take 11% less harm', max: 4 },
  might: { name: 'Old Hunger', text: 'your powers are 22% stronger' },
};

// ---- the altar: what marrow buys, for ever ----
export const ALTAR = {
  flesh: { name: 'Flesh', text: '+10 life', max: 8, cost: 40 },
  tooth: { name: 'Tooth', text: 'your blade is 6% stronger', max: 8, cost: 50 },
  lungs: { name: 'Lungs', text: '+10 stamina', max: 5, cost: 45 },
  cup: { name: 'Cup', text: 'begin with one more flask', max: 2, cost: 160 },
  memory: { name: 'Memory', text: 'begin with a power you once devoured', max: 1, cost: 120 },
  fate: { name: 'Fate', text: 'one more scar to choose from', max: 1, cost: 200 },
};
export const altarCost = (id, have) => Math.round(ALTAR[id].cost * (1 + have * 0.7));
