// Modifiers: how stats, gear and picked skills reach combat (proto/DESIGN.md §9.3). Pure.
//
// GROWTH writes them (one SOURCE per stat block, gear piece or picked card); FIGHT and the
// Ledger read them. Nobody else reads GROWTH's numbers directly: combat asks
// mods.value(owner, 'damage', base), never "how much Strength has the player".
//
//   const mods = createMods();
//   mods.set('player', 'stat:strength', { add: { damage: 1.5 } });
//   mods.set('player', 'gear:weapon', { add: { damage: 2 }, mul: { attackSpeed: 1.1 } });
//   mods.set('player', 'card:riposte', { flags: { riposte: 1 } });
//   mods.value('player', 'damage', 4)    // (4 + 1.5 + 2) * 1
//   mods.flag('player', 'riposte')       // 1 (0 when no source grants it; levels add up)
//   mods.clear('player', 'gear:weapon');  mods.clearOwner('player');  mods.reset();
//   mods.onChange(fn)                     // fn(owner, source) after every set/clear
//   mods.version                          // +1 per change (cache keys)
//
// value = (base + sum of add) * product of mul, then clamped by LIMITS when the stat has one,
// so no pile of cards ever makes a roll last forever or a cost negative.
// `owner` is an entity id (or the entity itself: its .id is used).

// The shared vocabulary. A new stat or flag is added HERE first (and to DESIGN §9.3) so the
// reader and the writer agree; mods.value() on a name not listed still works (dev warning).
export const STATS = Object.freeze({
  damage: 'light-attack damage (FIGHT)',
  heavyDamage: 'heavy-attack damage (FIGHT)',
  attackSpeed: 'attack wind-up and recovery speed, 1 = normal (FIGHT)',
  critChance: 'chance 0..1 a hit deals double (FIGHT)',
  hpMax: 'maximum health (FIGHT)',
  staminaMax: 'maximum stamina (FIGHT)',
  staminaRegen: 'stamina per second (FIGHT)',
  rollCost: 'stamina a roll costs (FIGHT)',
  rollIframes: 'seconds of a roll you cannot be hit (FIGHT)',
  guardCost: 'stamina a guarded hit costs, 1 = normal (FIGHT)',
  parryWindow: 'seconds before a hit a guard press parries (FIGHT)',
  moveSpeed: 'walk speed multiplier, 1 = normal (BASE: entities.integrate)',
  damageTaken: 'damage taken multiplier, 1 = normal (FIGHT)',
  lootFind: 'loot quality bonus, 0 = normal (GROWTH)',
  xpGain: 'XP multiplier, 1 = normal (GROWTH)',
  ledgerClarity: 'how clearly the Ledger reads: lines and counts (GROWTH: ledger)',
  ledgerReach: 'metres the Ledger reads a foe from (GROWTH: ledger)',
  foresightMs: 'how long a Foresight ghost shows (GROWTH: ledger)',
  truthSense: 'how strong a words-and-heart flicker must be to show, lower = sharper (GROWTH: ledger)',
});

// Skill flags FIGHT acts on (level 0 = not held). GROWTH's cards grant them; FIGHT implements
// what each does (DESIGN §9.4).
export const FLAGS = Object.freeze({
  riposte: 'a perfect parry opens a free counter-stab',
  rollSlash: 'a roll leaves a slash behind you',
  secondWind: 'once per fight, at low health, regain health and stamina',
  heavyThird: 'the third swing of the combo hits much harder',
  quickStep: 'a roll costs less and recovers faster',
  ironGuard: 'guarding costs less stamina and pushes the foe back',
  bleedingEdge: 'light hits make the foe bleed a little',
  sureFooting: 'no stagger from light hits while guarding',
  dirtWise: 'thrown dirt blinds you for half as long',
  lastStand: 'below a quarter health, deal more damage',
  // round 4: weapons (the worn weapon's kind; none is the sword), the elements (level = potency),
  // the powers (cards, relics, Rebirth boons: combat/powers.js)
  weapon_greatsword: 'the worn weapon is a greatsword (combat/weapons.js)',
  weapon_daggers: 'the worn weapons are twin daggers',
  weapon_spear: 'the worn weapon is a spear',
  ember: 'your blows burn (combat/elements.js)',
  frost: 'your blows chill, and freeze',
  storm: 'your blows charge, and chain lightning',
  void: 'your blows mark, and implode',
  thirdArm: 'a spectral third arm slashes with every swing (3: it also parries for you)',
  echo: 'every few hits replay as a spectral echo',
  orbit: 'spectral blades circle you, cutting what they touch',
  frenzy: 'each hit makes you faster for a while',
  slam: 'a heavy just after a roll is a ground slam',
  titan: 'every heavy is a ground slam',
  execute: 'a heavy on a weakened foe executes it',
  thunderParry: 'a parry sends chain lightning',
  vampiric: 'a kill gives you health back',
  overkill: 'a kill sends what was left of the blow to the nearest foe',
  stormborn: 'every fourth hit calls a bolt down',
  chainReaction: 'reactions are bigger and leap to another foe',
  ashenCrown: 'burning foes take more fire',
  winterHeart: 'any blow shatters a frozen foe',
  voidTouched: 'implosions pull farther and heal more',
});

export const LIMITS = Object.freeze({
  attackSpeed: [0.5, 2],
  critChance: [0, 0.6],
  rollCost: [4, 100],
  rollIframes: [0, 0.6],
  guardCost: [0.2, 3],
  parryWindow: [0.05, 0.4],
  moveSpeed: [0.3, 1.6],
  damageTaken: [0.3, 3],
  foresightMs: [0, 900],
});

const idOf = (owner) => (owner && typeof owner === 'object' ? owner.id : owner);

export function createMods({ warn = null } = {}) {
  const owners = new Map(); // owner -> Map(source -> { add, mul, flags })
  const listeners = new Set();
  const warned = new Set();
  const mods = {
    version: 0,
    set(owner, source, { add = null, mul = null, flags = null } = {}) {
      const id = idOf(owner);
      let m = owners.get(id);
      if (!m) owners.set(id, (m = new Map()));
      m.set(String(source), {
        add: add ? { ...add } : null,
        mul: mul ? { ...mul } : null,
        flags: flags ? { ...flags } : null,
      });
      changed(id, source);
    },
    clear(owner, source) {
      const m = owners.get(idOf(owner));
      if (m && m.delete(String(source))) changed(idOf(owner), source);
    },
    clearOwner(owner) {
      if (owners.delete(idOf(owner))) changed(idOf(owner), '*');
    },
    reset() {
      owners.clear();
      changed('*', '*');
    },
    has(owner, source) {
      return !!owners.get(idOf(owner))?.has(String(source));
    },
    sources(owner) {
      return [...(owners.get(idOf(owner))?.keys() || [])];
    },
    value(owner, stat, base = 0) {
      if (warn && !(stat in STATS) && !warned.has(stat)) {
        warned.add(stat);
        warn(`mods: unknown stat "${stat}" (add it to STATS)`);
      }
      let add = 0;
      let mul = 1;
      const m = owners.get(idOf(owner));
      if (m) {
        for (const s of m.values()) {
          if (s.add && typeof s.add[stat] === 'number') add += s.add[stat];
          if (s.mul && typeof s.mul[stat] === 'number') mul *= s.mul[stat];
        }
      }
      let v = (base + add) * mul;
      const lim = LIMITS[stat];
      if (lim) v = Math.max(lim[0], Math.min(lim[1], v));
      return v;
    },
    flag(owner, name) {
      let lv = 0;
      const m = owners.get(idOf(owner));
      if (m) for (const s of m.values()) if (s.flags && typeof s.flags[name] === 'number') lv += s.flags[name];
      return lv;
    },
    // Everything an owner has, flattened (the character panel, tests).
    summary(owner) {
      const out = { add: {}, mul: {}, flags: {} };
      const m = owners.get(idOf(owner));
      if (!m) return out;
      for (const s of m.values()) {
        for (const [k, v] of Object.entries(s.add || {})) out.add[k] = (out.add[k] || 0) + v;
        for (const [k, v] of Object.entries(s.mul || {})) out.mul[k] = (out.mul[k] ?? 1) * v;
        for (const [k, v] of Object.entries(s.flags || {})) out.flags[k] = (out.flags[k] || 0) + v;
      }
      return out;
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  function changed(owner, source) {
    mods.version++;
    for (const fn of [...listeners]) {
      try {
        fn(owner, source);
      } catch (err) {
        console.error('[mods]', err);
      }
    }
  }
  return mods;
}
