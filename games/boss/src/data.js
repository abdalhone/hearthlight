// The numbers of the game, in one place.
export const HALL = Object.freeze({ x: 15, z: 20 }); // half sizes of the floor you can walk on
export const DOORS = Object.freeze([
  { x: 0, z: 20, name: 'south' },
  { x: -15, z: 7.5, name: 'west' },
  { x: 15, z: 7.5, name: 'east' },
]);
export const PILLARS = Object.freeze([-12, -4, 4, 13].flatMap((z) => [{ x: -10.6, z, r: 1.1 }, { x: 10.6, z, r: 1.1 }]));
export const MAX_IN_HALL = 10;

// Attacks. wind: seconds of wind-up. rest: seconds after it in which you can do nothing.
// cd: seconds before it can be used again.
export const ATTACKS = Object.freeze({
  sweep: { name: 'Sweep', key: 'Left mouse', wind: 0.6, rest: 0.32, cd: 0, dmg: 34, shape: 'arc', r: 4.3, half: 1.75, push: 7, what: 'a wide cut in front of you' },
  slam: { name: 'Slam', key: 'Right mouse', wind: 0.9, rest: 0.75, cd: 0.6, dmg: 62, shape: 'disc', r: 3.7, ahead: 3.1, push: 9, what: 'the ground breaks before you' },
  leap: { name: 'Leap', key: 'Space', wind: 0.55, rest: 0.6, cd: 4.5, dmg: 46, shape: 'leap', r: 3.5, reach: 12, air: 0.62, push: 8, what: 'jump on them, far away' },
  breath: { name: 'Cold fire', key: 'F', wind: 0.75, rest: 0.4, cd: 8, dmg: 72, shape: 'cone', r: 10.5, half: 0.46, lasts: 1.3, push: 0, what: 'a long cone that burns and slows' },
  hands: { name: 'Bone hands', key: 'E', wind: 0.8, rest: 0.35, cd: 10, dmg: 16, shape: 'far', r: 4.8, ahead: 6.5, hold: 2.4, push: 0, what: 'hands from the floor hold them still' },
});
export const ATTACK_IDS = Object.freeze(Object.keys(ATTACKS));
export const START_ATTACKS = Object.freeze(['sweep', 'slam', 'leap']);
export const TAP = 0.2; // a button let go sooner than this is a plain click: the attack goes on
export const BOSS = Object.freeze({ hp: 320, speed: 5.1, r: 1.15, perKill: 6 });

// Heroes. range: where they like to stand (from the boss's middle).
export const CLASSES = Object.freeze({
  knight: { name: 'knight', hp: 112, speed: 4.3, dmg: 7, every: 1.7, range: 2.3, flee: 0.25, shield: true },
  barbarian: { name: 'barbarian', hp: 126, speed: 4.4, dmg: 13, every: 2.3, range: 2.4, flee: 0.22 },
  rogue: { name: 'rogue', hp: 76, speed: 5.0, dmg: 8, every: 1.5, range: 2.0, flee: 0.4, behind: true },
  mage: { name: 'mage', hp: 62, speed: 4.1, dmg: 8, every: 2.5, range: 9.5, flee: 0.45, shot: 'bolt', heals: true },
  archer: { name: 'archer', hp: 66, speed: 4.6, dmg: 7, every: 2.0, range: 11, flee: 0.42, shot: 'arrow' },
});

export const NAMES = Object.freeze('Mira Tobin Elsa Corin Wren Hale Bryn Osric Lena Pike Sable Joss Greta Finn Orla Dunstan Ivy Rook Maud Aldo Tess Bram Nell Garrick Una Flint Odette Perrin Hilda Quill Rhea Stig Vera Wat Yara Zane Anselm Bettany Cade Dara Edric Fay Gil Hester Ilya Jory Kit Lorne Mabel Ned Oona Piers Rosa Silas Thora Ulf Willa Bastian Clem Dagny'.split(' '));

// What the town's knowledge of an attack makes heroes do. Shown in the hall and between nights.
export const STAGES = Object.freeze([
  { at: 0.85, word: 'they wait for it and hit you after' },
  { at: 0.6, word: 'they roll out of it' },
  { at: 0.3, word: 'they duck in time' },
  { at: 0.08, word: 'they have heard of it' },
  { at: 0, word: 'they do not know it' },
]);
export const stageOf = (k) => STAGES.find((s) => k >= s.at).word;
