// Twice as strong foes (round 17; the author: "double the health and damage and resistance of
// everything" — then: enemies and bosses only; you, Lyra and the villagers stay the same; "the
// game should get much harder"). ONE place, ONE set of numbers: tune FOE_POWER and every foe
// and boss follows.
//
//   health  a foe's and a boss's maximum health (the Creature and Boss constructors call
//           empower; a mission's toughen and a boss's adds multiply on top)
//   damage  every blow a foe deals, whatever carries it (a bite, an arrow, a boss's slam, a
//           hazard, a status tick it set): combat.damage asks foeDamageMul(hitter)
//   armor   a foe's armour (`def`, taken off every blow before the armour floor)
//   resist  status resistance: every status on a foe lasts 1/resist as long (status.apply asks
//           foeStatusMul), and a damage type it already resists (`resist[type]` below 1) gets
//           through 1/resist as much (combat.resistMul asks foeTypeResist); a weakness stays
//           a weakness
//
// Who is a foe (`isFoe`): every boss, and every creature that can fight (a species with a
// bite: atk above 0) and is nobody's pet. Never the player, Lyra, a villager, a guard, a
// companion, the tempter, a hen, the cat, a deer or a rabbit (atk 0: they never fight).

export const FOE_POWER_DEFAULT = Object.freeze({ health: 2, damage: 2, armor: 2, resist: 2 });
export const FOE_POWER = { ...FOE_POWER_DEFAULT };

// Sims and tests only (the game never calls it): measure "before" with all four at 1.
export function tuneFoePower(o = null) {
  Object.assign(FOE_POWER, FOE_POWER_DEFAULT, o || {});
  return FOE_POWER;
}

const FOE_FACTIONS = new Set(['monster', 'bandit', 'undead', 'wildlife']);

export function isFoe(a) {
  if (!a || a.type !== 'actor') return false;
  if (a.boss === true) return true;
  if (!a.spec || !a.species) return false; // only creatures (people have profiles, not specs)
  if (a.pet || a.spec.pet || a.spec.village) return false;
  if (!(Number(a.spec.atk) > 0)) return false;
  return FOE_FACTIONS.has(a.baseFaction || a.spec.faction || a.faction);
}

// Once per actor: health, armour. Idempotent (`foePowered`).
export function empower(a, P = FOE_POWER) {
  if (!a || a.foePowered) return a;
  a.foePowered = true;
  if (Number.isFinite(a.maxHp)) {
    a.maxHp = Math.max(1, Math.round(a.maxHp * P.health));
    a.hp = a.maxHp;
  }
  if (Number.isFinite(a.def)) a.def = Math.round(a.def * P.armor * 10) / 10;
  return a;
}

export function foeDamageMul(hitter, P = FOE_POWER) {
  return hitter && hitter.foePowered && isFoe(hitter) ? P.damage : 1;
}

export function foeStatusMul(a, P = FOE_POWER) {
  return a && a.foePowered ? 1 / P.resist : 1;
}

export function foeTypeResist(a, m, P = FOE_POWER) {
  if (!a || !a.foePowered || !(m < 1)) return m;
  return m / P.resist;
}
