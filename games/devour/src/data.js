// Every power, creature, land and gift. Words and numbers only.
export const R = 50; // a land is round
export const BITE = { reach: 2.5, every: 0.42, gulp: 0.3 }; // gulp: below this part of its health a creature goes down whole
export const SLOT_AT = [1, 3, 6, 10, 15]; // the levels that give you a place for a power
export const SLOT_KEYS = ['Q', 'R', 'F', 'C', 'V'];
export const RANK_AT = [1, 4, 10, 20, 36]; // how many you must eat for rank 1, 2, 3, 4, 5
export const rankOf = (eaten) => RANK_AT.filter((n) => eaten >= n).length;
export const slotsAt = (lvl) => SLOT_AT.filter((n) => lvl >= n).length;
export const needXp = (lvl) => Math.round(34 + lvl * 30 + lvl * lvl * 1.6);

// range: from how far a creature uses it. wind: how long it lifts its arms first (you do it at once)
export const POWERS = {
  charge: { name: 'Charge', text: 'rush forward and throw everyone in the way', cd: 5, range: 8, wind: 0.6, color: '#9fc4ff' },
  whirl: { name: 'Whirlwind', text: 'spin and cut everyone around you', cd: 7, range: 3, wind: 0.6, color: '#ffb36a' },
  step: { name: 'Shadow step', text: 'appear behind one and stab', cd: 5, range: 9, wind: 0.5, color: '#b98cff' },
  arrows: { name: 'Arrow fan', text: 'five arrows at once', cd: 4, range: 12, wind: 0.6, color: '#e9d48a' },
  fire: { name: 'Fireball', text: 'a ball that bursts', cd: 5, range: 12, wind: 0.8, color: '#ff7a3c' },
  frost: { name: 'Frost ring', text: 'everyone around you freezes', cd: 9, range: 4, wind: 0.8, color: '#8fe6ff' },
  bolt: { name: 'Lightning', text: 'jumps from one to the next', cd: 6, range: 10, wind: 0.7, color: '#ffe95c' },
  raise: { name: 'Raise bones', text: 'skeletons come and fight for you', cd: 14, range: 11, wind: 0.9, color: '#d8e6c8' },
  drain: { name: 'Life drain', text: 'suck the life out of one and heal', cd: 8, range: 8, wind: 0.5, color: '#ff5c8a' },
  slam: { name: 'Earth slam', text: 'break the ground before you', cd: 6, range: 4.5, wind: 0.9, color: '#d9a066' },
  poison: { name: 'Poison cloud', text: 'green smoke that stays', cd: 7, range: 7, wind: 0.6, color: '#9be84a' },
  rage: { name: 'Rage', text: 'faster and far stronger for a while', cd: 14, range: 9, wind: 0.5, color: '#ff4a4a' },
  light: { name: 'Warm light', text: 'heals you and pushes them back', cd: 13, range: 9, wind: 0.7, color: '#fff0b0' },
  stone: { name: 'Stone skin', text: 'nothing can hurt you for a while', cd: 18, range: 7, wind: 0.6, color: '#c2c7cf', ruler: true },
  twins: { name: 'Three of me', text: 'copies of you come and bite', cd: 20, range: 12, wind: 0.8, color: '#a47bff', ruler: true },
  time: { name: 'Stop time', text: 'everyone else stands still', cd: 20, range: 9, wind: 1, color: '#6ff0ff', ruler: true },
  meteor: { name: 'Falling stars', text: 'burning rocks fall on everyone near', cd: 16, range: 13, wind: 1, color: '#ff9a3c', ruler: true },
  hole: { name: 'Black hole', text: 'pulls them all in and crushes them', cd: 18, range: 10, wind: 1, color: '#c05cff', ruler: true },
};
export const POWER_IDS = Object.keys(POWERS);

// men and bones hate each other as much as they hate you
export const KINDS = {
  knight: { name: 'Knight', team: 'men', power: 'charge', hp: 54, dmg: 6, speed: 4, range: 2, every: 1.7 },
  barbarian: { name: 'Barbarian', team: 'men', power: 'whirl', hp: 62, dmg: 9, speed: 4.1, range: 2.1, every: 2.1 },
  rogue: { name: 'Rogue', team: 'men', power: 'step', hp: 38, dmg: 6, speed: 4.9, range: 1.8, every: 1.3 },
  archer: { name: 'Archer', team: 'men', power: 'arrows', hp: 34, dmg: 5, speed: 4, range: 10, every: 2, shot: 'arrow' },
  mage: { name: 'Fire mage', team: 'men', power: 'fire', hp: 36, dmg: 6, speed: 3.6, range: 9, every: 2.4, shot: 'fire' },
  icemage: { name: 'Ice mage', team: 'men', power: 'frost', hp: 40, dmg: 5, speed: 3.8, range: 8, every: 2.2, shot: 'ice' },
  stormmage: { name: 'Storm mage', team: 'men', power: 'bolt', hp: 36, dmg: 6, speed: 3.8, range: 9, every: 2.2, shot: 'spark' },
  healer: { name: 'Healer', team: 'men', power: 'light', hp: 42, dmg: 4, speed: 3.9, range: 7, every: 2.4, shot: 'spark' },
  berserker: { name: 'Berserker', team: 'men', power: 'rage', hp: 70, dmg: 10, speed: 4.5, range: 2.1, every: 1.8 },
  poisoner: { name: 'Poisoner', team: 'men', power: 'poison', hp: 40, dmg: 6, speed: 4.7, range: 1.8, every: 1.4 },
  bones: { name: 'Bones', team: 'bones', power: 'raise', hp: 36, dmg: 6, speed: 4, range: 1.9, every: 1.6 },
  bonemage: { name: 'Bone mage', team: 'bones', power: 'drain', hp: 40, dmg: 6, speed: 3.6, range: 9, every: 2.3, shot: 'ice' },
  warrior: { name: 'Bone warrior', team: 'bones', power: 'slam', hp: 78, dmg: 9, speed: 3.6, range: 2.3, every: 2.2 },
};
export const LANDS = [
  { name: 'The green wood', men: ['knight', 'archer', 'rogue'], bones: ['bones'], ruler: { name: 'Sir Oswin the Unbroken', kind: 'knight', power: 'stone', second: 'charge' }, look: 'wood' },
  { name: 'The field of bones', men: ['knight', 'healer', 'barbarian'], bones: ['bones', 'bonemage', 'warrior'], ruler: { name: 'The Bone Mother', kind: 'bonemage', power: 'twins', second: 'drain' }, look: 'bones' },
  { name: 'The white hills', men: ['icemage', 'barbarian', 'archer', 'stormmage'], bones: ['warrior', 'bones'], ruler: { name: 'The Frost Queen', kind: 'icemage', power: 'time', second: 'frost' }, look: 'snow' },
  { name: 'The ember waste', men: ['mage', 'berserker', 'poisoner', 'rogue'], bones: ['bonemage', 'warrior'], ruler: { name: 'The Ember Lord', kind: 'mage', power: 'meteor', second: 'fire' }, look: 'ember' },
  { name: 'The hollow sky', men: ['stormmage', 'berserker', 'poisoner', 'healer', 'mage'], bones: ['warrior', 'bonemage', 'bones'], ruler: { name: 'The Empty King', kind: 'warrior', power: 'hole', second: 'slam' }, look: 'void' },
];
// after the fifth they come again, stronger and mixed
export const landOf = (n) => {
  const l = LANDS[(n - 1) % 5];
  const round = Math.floor((n - 1) / 5);
  if (!round) return { ...l, n, level: 1 + (n - 1) * 4 };
  const other = LANDS[(n + round) % 5];
  return { ...l, n, name: `${l.name}, deeper`, men: [...new Set([...l.men, ...other.men])], bones: [...new Set([...l.bones, ...other.bones])], ruler: { ...l.ruler, name: `${l.ruler.name}, risen`, second: other.ruler.power }, level: 1 + (n - 1) * 4 };
};

// one of three at every level; each can be taken again and again
export const GIFTS = {
  belly: { name: 'Big belly', text: '+15% health' },
  teeth: { name: 'Sharp teeth', text: 'your bite is 15% stronger' },
  legs: { name: 'Quick legs', text: 'you run 6% faster', max: 5 },
  mind: { name: 'Quick mind', text: 'powers come back 8% sooner', max: 6 },
  jaw: { name: 'Wide jaw', text: 'you swallow them with 4% more health left', max: 6 },
  blood: { name: 'Warm blood', text: 'eating heals you more' },
  might: { name: 'Dark might', text: 'your powers are 12% stronger' },
};
export const GIFT_IDS = Object.keys(GIFTS);
