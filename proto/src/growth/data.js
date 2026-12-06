// GROWTH's numbers and words (proto/DESIGN.md §9): the XP curve and where XP comes from, the four
// stats, the pool of level-up cards and the gear that drops. Pure data plus tiny helpers, so the
// tests read exactly what the game plays with. Tune here; nothing else hard-codes these.

// ---- levels -----------------------------------------------------------------------------------
// XP needed to go from level L to L+1 is XP_CURVE[L - 1] (the last entry repeats): level 2 at
// 20 XP, 3 at 50, 4 at 90, 5 at 140, 6 at 200, 7 at 275. Measured with the chapter bot
// (tests/proto_chapter_sim.mjs, a first run at a person's pace): the curs, the goblin, the
// hunter's errand and the hook give about 170 to 200 XP, a run with more fighting (the bandit,
// the goblin's return, out-adapting) up to about 280: 4 to 6 level-ups (DESIGN §9).
export const XP_CURVE = Object.freeze([20, 30, 40, 50, 60, 75, 90]);
export const MAX_LEVEL = 8;
export const POINTS_PER_LEVEL = 2;
export const xpFor = (level) => XP_CURVE[Math.min(level - 1, XP_CURVE.length - 1)];

// What each fact is worth (DESIGN §9.1). Only these facts give XP.
export const XP = Object.freeze({
  foe: 10, // a warm-up foe (or any plain foe) downed by the player
  learner: 60, // a learning foe (the goblin) beaten for the first time
  learnerAgain: 35, // beaten again in the same run (it came back after a defeat)
  spare: 20, // a beaten foe let go (combat:spare)
  outadapted: 4, // the goblin predicted you and you did something else (ai:outadapted)
  outadaptedCap: 20, // …counted at most this many times a run (no farming)
  habit: 10, // a counted habit of yours fell below half its peak (ai:habit)
  escaped: 8, // the goblin fled from you and got away (a little: you drove it off)
  deed: Object.freeze({ help: 15, spare: 15, 'promise-kept': 15, 'promise-broken': 0, hook: 30 }),
});

// ---- stats (the C panel) ----------------------------------------------------------------------
// Each point spent writes one mods source `stat:<name>` (DESIGN §9.3). `per` is per point:
// add to a stat, or `mul` as a per-point factor (n points: factor ** n).
export const STAT_NAMES = Object.freeze(['strength', 'agility', 'vitality', 'focus']);
export const STAT_INFO = Object.freeze({
  strength: {
    label: 'Strength',
    short: 'STR',
    blurb: 'Harder blows.',
    per: { add: { damage: 0.5, heavyDamage: 1.2 } },
    lines: (n) => [`Light swings +${fmt(0.5 * n)} damage`, `Heavy blows +${fmt(1.2 * n)} damage`],
  },
  agility: {
    label: 'Agility',
    short: 'AGI',
    blurb: 'Rolls, stamina and quicker swings.',
    per: { add: { staminaMax: 6, rollCost: -1.5 }, mul: { attackSpeed: 1.04 } },
    lines: (n) => [`Stamina +${fmt(6 * n)}`, `Rolls cost ${fmt(1.5 * n)} less stamina`, `Swings ${pct(1.04 ** n - 1)} faster`],
  },
  vitality: {
    label: 'Vitality',
    short: 'VIT',
    blurb: 'More health.',
    per: { add: { hpMax: 6 } },
    lines: (n) => [`Health +${fmt(6 * n)}`],
  },
  focus: {
    label: 'Focus',
    short: 'FOC',
    blurb: 'A wider parry window.',
    blurbAwake: 'A wider parry window; the Ledger reads farther and more clearly.',
    // Focus also sharpens the Ledger (DESIGN §10): its reach and clarity. Before the Ledger wakes
    // the panel names only the parry; afterwards it names the Ledger as well (index.js).
    per: { add: { parryWindow: 0.01, ledgerClarity: 0.5, ledgerReach: 2, foresightMs: 40 } },
    lines: (n, ledgerAwake) =>
      [`Parry window +${Math.round(10 * n)} ms`].concat(ledgerAwake ? [`The Ledger reads ${fmt(2 * n)} m farther and ${n >= 2 ? 'more' : 'a little more'} clearly`] : []),
  },
});

export function statSource(name, n) {
  const per = STAT_INFO[name].per;
  const out = {};
  if (per.add) out.add = Object.fromEntries(Object.entries(per.add).map(([k, v]) => [k, round(v * n)]));
  if (per.mul) out.mul = Object.fromEntries(Object.entries(per.mul).map(([k, v]) => [k, round(v ** n, 10000)]));
  return out;
}

// ---- rarity -----------------------------------------------------------------------------------
export const RARITIES = Object.freeze(['common', 'fine', 'rare']); // cards
export const GEAR_RARITIES = Object.freeze(['plain', 'fine', 'rare']); // gear
export const CARD_WEIGHT = Object.freeze({ common: 6, fine: 3, rare: 1 });

// ---- the 1-of-3 cards (DESIGN §9.2) -------------------------------------------------------------
// { id, name, kind: 'skill' | 'boon' | 'ledger', rarity, max, text (exactly what it does),
//   mods(level) -> mods source for card:<id> (or null), ledger: what it asks of game.ledger,
//   minStage: the Ledger stage needed before it is offered (ledger cards: never before it wakes) }
// Skill numbers are FIGHT's (proto/src/combat/kit.js): keep the words in step with them.
export const CARDS = Object.freeze([
  // skills: FIGHT's flags (DESIGN §9.4)
  card('riposte', 'Riposte', 'skill', 'rare', 1, 'A perfect parry opens a free counter-stab that hits for 2.4× your light damage.', { flags: { riposte: 1 } }),
  card('rollSlash', 'Trailing Cut', 'skill', 'fine', 1, 'Every roll leaves a slash behind you: 0.6× your light damage to foes it passes.', { flags: { rollSlash: 1 } }),
  card('secondWind', 'Second Wind', 'skill', 'fine', 1, 'Once per fight, when your health falls below a quarter, regain 35% of your health and your stamina.', { flags: { secondWind: 1 } }),
  card('heavyThird', 'Closing Blow', 'skill', 'fine', 1, 'The third swing of your light combo hits for 2.6× instead of 1.6×.', { flags: { heavyThird: 1 } }),
  card('quickStep', 'Quick Step', 'skill', 'common', 2, 'Rolls cost 25% less stamina and end 12% sooner. Takes a second level.', { flags: { quickStep: 1 } }),
  card('ironGuard', 'Iron Guard', 'skill', 'common', 2, 'Blocking costs 40% less stamina and shoves the attacker back. Takes a second level.', { flags: { ironGuard: 1 } }),
  card('bleedingEdge', 'Bleeding Edge', 'skill', 'fine', 1, 'Light hits make the foe bleed: 0.7 damage a second for 3 seconds.', { flags: { bleedingEdge: 1 } }),
  card('sureFooting', 'Sure Footing', 'skill', 'common', 1, 'Light hits never stagger you while you guard.', { flags: { sureFooting: 1 } }),
  card('dirtWise', 'Dirt-Wise', 'skill', 'common', 1, 'Thrown dirt blinds you for half as long.', { flags: { dirtWise: 1 } }),
  card('lastStand', 'Last Stand', 'skill', 'fine', 2, 'Below a quarter of your health, deal 35% more damage (50% at level 2).', { flags: { lastStand: 1 } }),
  // boons: plain numbers
  card('keenEdge', 'Keen Edge', 'boon', 'common', 3, 'Light swings deal +1 damage.', { add: { damage: 1 } }),
  card('heavyHand', 'Heavy Hand', 'boon', 'common', 2, 'Heavy blows deal +3 damage.', { add: { heavyDamage: 3 } }),
  card('deepLungs', 'Deep Lungs', 'boon', 'common', 3, '+20 maximum stamina.', { add: { staminaMax: 20 } }),
  card('quickBreath', 'Quick Breath', 'boon', 'common', 2, 'Stamina comes back 20% faster.', { mul: { staminaRegen: 1.2 } }),
  card('thickSkin', 'Thick Skin', 'boon', 'common', 3, '+10 maximum health.', { add: { hpMax: 10 } }),
  card('lightFeet', 'Light Feet', 'boon', 'common', 2, 'You walk 8% faster.', { mul: { moveSpeed: 1.08 } }),
  card('fastHands', 'Fast Hands', 'boon', 'fine', 2, 'Your attacks wind up and recover 8% faster.', { mul: { attackSpeed: 1.08 } }),
  card('luckyEye', 'Lucky Eye', 'boon', 'fine', 2, '+5% chance that a hit deals double damage.', { add: { critChance: 0.05 } }),
  card('hardened', 'Hardened', 'boon', 'fine', 2, 'You take 10% less damage.', { mul: { damageTaken: 0.9 } }),
  card('magpie', 'Magpie', 'boon', 'fine', 2, 'Gear that drops is more often fine or rare.', { add: { lootFind: 1 } }),
  card('quickStudy', 'Quick Study', 'boon', 'common', 2, 'You gain 15% more XP.', { mul: { xpGain: 1.15 } }),
  // the Ledger's cards: never offered before it wakes; never skip a stage or its time gate
  card('turnedPage', 'A Page Turns', 'ledger', 'rare', 2, 'The Ledger’s hidden measure fills to its next mark. Its next page still opens only when its time has come.', null, { ledger: 'fill', minStage: 1, maxStage: 3 }),
  card('steadyQuill', 'Steady Quill', 'ledger', 'fine', 2, 'The Ledger grows 30% faster each time you out-think a foe.', null, { ledger: 'gain', minStage: 1, maxStage: 3 }),
  card('clearInk', 'Clear Ink', 'ledger', 'fine', 2, 'The Ledger writes one more line about each foe, and names sides and counts sooner.', { add: { ledgerClarity: 1 } }, { minStage: 1 }),
  card('farReading', 'Far Reading', 'ledger', 'common', 1, 'The Ledger reads a foe from 6 m farther away.', { add: { ledgerReach: 6 } }, { minStage: 1 }),
  card('longSight', 'Long Sight', 'ledger', 'rare', 2, 'Foresight’s ghost shows 150 ms longer and can come again 1.5 s sooner.', { add: { foresightMs: 150 } }, { ledger: 'cooldown', minStage: 3 }),
  card('sharpHeart', 'Sharp Heart', 'ledger', 'rare', 1, 'Truth-sense flickers at a smaller mismatch between words and heart.', { add: { truthSense: -0.15 } }, { minStage: 4 }),
]);
export const CARD_BY_ID = Object.freeze(Object.fromEntries(CARDS.map((c) => [c.id, c])));

function card(id, name, kind, rarity, max, text, mods, extra = {}) {
  return Object.freeze({ id, name, kind, rarity, max, text, mods: mods ? Object.freeze(mods) : null, minStage: 0, maxStage: 9, ledger: null, ...extra });
}

// A held card at `level` as a mods source: add × level, mul ** level, flags × level.
export function cardSource(c, level) {
  if (!c.mods || level <= 0) return null;
  const out = {};
  if (c.mods.add) out.add = Object.fromEntries(Object.entries(c.mods.add).map(([k, v]) => [k, round(v * level)]));
  if (c.mods.mul) out.mul = Object.fromEntries(Object.entries(c.mods.mul).map(([k, v]) => [k, round(v ** level, 10000)]));
  if (c.mods.flags) out.flags = Object.fromEntries(Object.entries(c.mods.flags).map(([k, v]) => [k, v * level]));
  return out;
}

// Words for a mods block, exactly what it does ("+1 damage, swings 5% faster").
const WORDS = {
  damage: (v) => `${sign(v)} light damage`,
  heavyDamage: (v) => `${sign(v)} heavy damage`,
  critChance: (v) => `${sign(Math.round(v * 100))}% critical chance`,
  hpMax: (v) => `${sign(v)} health`,
  staminaMax: (v) => `${sign(v)} stamina`,
  rollCost: (v) => `rolls cost ${fmt(Math.abs(v))} ${v < 0 ? 'less' : 'more'} stamina`,
  rollIframes: (v) => `${sign(Math.round(v * 1000))} ms untouchable in a roll`,
  parryWindow: (v) => `${sign(Math.round(v * 1000))} ms parry window`,
  lootFind: (v) => `${sign(v)} loot find`,
  ledgerClarity: (v) => `${sign(v)} Ledger clarity`,
  ledgerReach: (v) => `${sign(v)} m Ledger reach`,
};
const MULWORDS = {
  attackSpeed: (m) => `swings ${pct(m - 1)} faster`,
  moveSpeed: (m) => `walk ${pct(m - 1)} faster`,
  staminaRegen: (m) => `stamina returns ${pct(m - 1)} faster`,
  damageTaken: (m) => `take ${pct(1 - m)} less damage`,
  xpGain: (m) => `${pct(m - 1)} more XP`,
};
const FLAGWORDS = {
  bleedingEdge: 'light hits make the foe bleed',
  sureFooting: 'light hits never stagger your guard',
};
export function gearText(m) {
  const out = [];
  for (const [k, v] of Object.entries(m.add || {})) out.push(WORDS[k] ? WORDS[k](v) : `${sign(v)} ${k}`);
  for (const [k, v] of Object.entries(m.mul || {})) out.push(MULWORDS[k] ? MULWORDS[k](v) : `${k} ×${v}`);
  for (const k of Object.keys(m.flags || {})) out.push(FLAGWORDS[k] || k);
  return out.join(', ');
}

// ---- gear (DESIGN §9.5) ---------------------------------------------------------------------------
// Bases per slot and rarity; `icon` is an id painted by src/art/items_art.js.
export const SLOTS = Object.freeze(['weapon', 'charm', 'boots']);
export const SLOT_LABEL = Object.freeze({ weapon: 'Weapon', charm: 'Charm', boots: 'Boots' });
export const GEAR = Object.freeze([
  gear('notched-knife', 'Notched Knife', 'weapon', 'plain', 'greyjaw_fang', { add: { damage: 0.5 } }),
  gear('woodcutter-hatchet', 'Woodcutter’s Hatchet', 'weapon', 'plain', 'varek_cleaver', { add: { heavyDamage: 2 } }),
  gear('hunters-shortsword', 'Hunter’s Shortsword', 'weapon', 'fine', 'iron_sword', { add: { damage: 1 }, mul: { attackSpeed: 1.05 } }),
  gear('pale-cleaver', 'Pale Cleaver', 'weapon', 'fine', 'warden_bonebrand', { add: { damage: 0.5, heavyDamage: 3 } }),
  gear('thorn-etched-blade', 'Thorn-Etched Blade', 'weapon', 'rare', 'forgesung_blade', { add: { damage: 1.5, critChance: 0.05 }, flags: { bleedingEdge: 1 } }),
  gear('knucklebone', 'Knucklebone', 'charm', 'plain', 'lucky_knucklebone', { add: { critChance: 0.03 } }),
  gear('hearth-knot', 'Hearth Knot', 'charm', 'plain', 'hearth_charm', { add: { hpMax: 5 } }),
  gear('wolftooth', 'Wolftooth', 'charm', 'fine', 'wolftooth_charm', { add: { damage: 0.5, hpMax: 4 } }),
  gear('moonglass-bead', 'Moonglass Bead', 'charm', 'fine', 'moonglass_bead', { mul: { staminaRegen: 1.15 }, add: { parryWindow: 0.02 } }),
  gear('humstone', 'Humstone', 'charm', 'rare', 'humstone', { mul: { damageTaken: 0.88 }, flags: { sureFooting: 1 } }),
  gear('field-boots', 'Field Boots', 'boots', 'plain', 'field_boots', { mul: { moveSpeed: 1.04 } }),
  gear('roadrunner-boots', 'Roadrunner Boots', 'boots', 'fine', 'roadrunner_boots', { mul: { moveSpeed: 1.07 }, add: { rollCost: -3 } }),
  gear('gelstep-boots', 'Gelstep Boots', 'boots', 'rare', 'gelstep_boots', { mul: { moveSpeed: 1.06 }, add: { rollIframes: 0.05, rollCost: -4 } }),
]);
function gear(base, name, slot, rarity, icon, mods) {
  return Object.freeze({ base, name, slot, rarity, icon, mods: Object.freeze(mods), text: gearText(mods) });
}

// Chances of a drop's rarity; each point of lootFind moves 10 points from plain to fine and 4
// from plain to rare.
export function gearOdds(lootFind = 0) {
  const f = Math.max(0, lootFind);
  const plain = Math.max(10, 60 - 14 * f);
  const rare = 8 + 4 * f;
  const fine = 100 - plain - rare;
  return { plain, fine, rare };
}
// Who drops what: chance of a drop and the lowest rarity.
export const DROPS = Object.freeze({
  foe: { chance: 0.45, min: 'plain' },
  learner: { chance: 1, min: 'fine' },
  chest: { chance: 1, min: 'fine' },
  person: { chance: 0.8, min: 'plain' },
});
export const BAG_SIZE = 12;

// ---- helpers --------------------------------------------------------------------------------------
function round(x, k = 1000) {
  return Math.round(x * k) / k;
}
function fmt(x) {
  return String(Math.round(x * 100) / 100);
}
function sign(v) {
  return `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))}`;
}
function pct(x) {
  return `${Math.round(x * 100)}%`;
}
export { fmt, pct };
