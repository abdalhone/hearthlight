// Births, the village's naming and who may carry a child (god game, step 9; DESIGN §52;
// docs/LORE.md §5 "Births and new roofs"). Public words only; the rules are in births.js.

// Who can carry a child among the people the game shows (fix round 3: only the people the game
// shows; Nell Tolley walks the map now, src/god/spouses.js). Everyone else, and anyone outside CARRY_AGE, cannot: a couple with nobody who
// can may still take in a child who needs a flame (a foundling from Brindlecombe or Saltmere).
export const SEX = Object.freeze({
  hobb: 'm', bram: 'm', pip: 'm', rowan: 'm', tobias: 'm', garrick: 'm', alder: 'm', corran: 'm', wys: 'm', oswin: 'm',
  nell: 'f',
  wenna: 'f', elda: 'f', mira: 'f', aveline: 'f', hess: 'f', sabeth: 'f', petra: 'f', tilly: 'f', tansy: 'f', lyra: 'f',
});
export const CARRY_AGE = Object.freeze([18, 44]);

// Before fix round 3 a man the game showed could have a child with a background wife (`bg:Nell`).
// Old saves still carry those ids: births.repair() maps each to the real villager she is now.
export const OLD_BG = Object.freeze({ 'bg:Nell': { id: 'nell', of: 'oswin', name: 'Nell Tolley' } });

// How long things take, in game days (a Hearthvale year is `yearDays` days: 12 by default).
export const CARRY_YEAR = 0.75; // a pregnancy lasts three quarters of a year (9 days at 12 a year)
export const TRY_DAYS = 8; // a couple who chose to try: this long, then they think again
export const CONCEIVE = 0.3; // a morning's chance while trying (doubled when the god blessed them)
export const DECIDE_GAP = 6; // days between a couple's decisions
export const AFTER_BIRTH = 1.5; // years before a couple thinks of another child
export const REST_DAYS = 4; // the mother rests from work after a birth (a hard birth: 7)
export const HARD_REST = 7;
export const HARD_CHANCE = 0.12; // a long labour the healer must help with (rare)
export const BIRTH_FOOD = 3; // the household's larder for the lying-in (days of meals for one)
export const BIRTH_COIN = 4; // the midwife's due, linen and a cradle
export const CALLS_PER_DAY = 4; // births' Claude calls a day (decisions and names), shared budget

// Hearthvale's naming (LORE §5, §6): old valley names, and a child is often named for someone
// dear who is gone. Each list is a pool the parents choose from.
export const NAMES = Object.freeze({
  f: ['Rose', 'Mae', 'Briar', 'Elsie', 'Ivy', 'Linnet', 'Clary', 'Wren', 'Maud', 'Fern', 'Tamsin', 'Bess', 'Orla', 'Meg'],
  m: ['Ansel', 'Bryn', 'Hollis', 'Jory', 'Cade', 'Rafe', 'Tam', 'Owen', 'Gil', 'Ned', 'Alric', 'Corin', 'Lew', 'Piers'],
});
// The village's own dead the lore names (a child may carry one of their names).
export const REMEMBERED = Object.freeze({ edric: { name: 'Edric', sex: 'm', of: ['garrick'] }, davin: { name: 'Davin', sex: 'm', of: ['hess'] }, hanna: { name: 'Hanna', sex: 'f', of: ['bram'] }, gerda: { name: 'Gerda', sex: 'f', of: ['elda'] } });

// What a baby, a small child and a child do with their days (by life stage).
export const LOOKS = Object.freeze({
  skin: ['fair', 'light', 'tan', 'brown', 'deep'],
  hair: ['brown', 'black', 'blonde', 'auburn', 'ginger'],
  cloth: ['green', 'blue', 'brown', 'red', 'cream'],
});

// The decision's options (a bounded enum for Claude; the offline rules choose among the same).
export const CHOICES = Object.freeze({
  bear: ['try', 'ask_stones', 'wait'],
  take_in: ['take_in', 'ask_stones', 'wait'],
});
export const CHOICE_WORDS = Object.freeze({ try: 'try for a child', ask_stones: 'ask at the stones for a child', wait: 'wait for a better time', take_in: 'take in a child who needs a flame' });
