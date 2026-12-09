// FIGHT's numbers (proto/DESIGN.md §8): the player's kit, guard and parry, hurt and knock-back,
// and the skill flags' strengths. Pure data plus two helpers, so tests read the same numbers the
// game plays with. Growth reaches these ONLY through game.mods (DESIGN §9.3): each base value
// here is the `base` handed to mods.value(owner, stat, base).
//
// Times are seconds of game time, distances metres, angles radians (half-angles of an arc).

// The light combo: three swings. A press in the COMBO window (late in a swing's recovery, or
// shortly after it ends) chains the next swing at once; a press before the window is a MASH:
// the swing fumbles (a longer recovery: an opening the goblin punishes) and the next swing
// starts over at 1.
export const LIGHT = Object.freeze([
  { windup: 0.13, active: 0.07, recover: 0.24, reach: 1.75, arc: 1.0, damage: 3, push: 1.4, stamina: 6, mult: 1 },
  { windup: 0.11, active: 0.07, recover: 0.24, reach: 1.75, arc: 1.0, damage: 3, push: 1.4, stamina: 6, mult: 1 },
  { windup: 0.16, active: 0.08, recover: 0.42, reach: 1.95, arc: 1.15, damage: 3, push: 3.4, stamina: 8, mult: 1.6, staggers: 0.35 },
]);
export const COMBO = Object.freeze({
  window: 0.45, // the window opens this far into a swing's recovery (0..1)…
  after: 0.38, // …and stays open this long after the swing ends
  fumble: 0.28, // a mashed press adds this much recovery to the swing it interrupted
  buffer: 0.18, // a press while busy (rolling, hurt) is kept this long
  mashMult: 0.6, // a swing started by a mashed press is sloppy: less damage, never a crit…
  mashStamina: 1.5, // …and more tiring
});
// Right click: slow and readable, breaks a guard, staggers.
// A heavy that finds nothing overreaches (missRecover: a stumble), like the goblin's lunge.
export const HEAVY = Object.freeze({ windup: 0.5, active: 0.1, recover: 0.45, missRecover: 0.3, reach: 2.0, arc: 1.25, damage: 7, push: 4.2, stamina: 18, breaksGuard: true, staggers: 0.55 });
// Space: a roll in the move direction (a back-step when standing still).
export const ROLL = Object.freeze({ time: 0.4, speed: 8.2, cost: 24, iframes: 0.26 });
// Shift: guard (frontal), parry (a press within parryWindow before a hit).
export const GUARD = Object.freeze({
  arc: 1.35, // the hit must come from within this angle of where you face
  costPerDamage: 5, // stamina a blocked hit costs per point of damage (× mods guardCost)
  moveScale: 0.45,
  blockStun: 0.16,
  parryWindow: 0.15,
  parryStagger: 0.85,
  breakStagger: 0.65, // a heavy or an empty stamina bar breaks the guard
  regenShare: 0.4, // stamina comes back this much slower while guarding
});
export const HURT = Object.freeze({ stun: 0.24, pushDecay: 9 });
export const STAMINA = Object.freeze({ regen: 34, delay: 0.55 });
export const CRIT = Object.freeze({ base: 0.05, mult: 2 });
// A blow that lands while the target recovers from its own attack (a fumbled swing, a lunge that
// overreached, a heavy that found nothing) is a counter: it hits harder and the target reels for a
// moment. Both ways: punish its openings, never offer yours.
export const COUNTER = Object.freeze({ mult: 1.5, stagger: 0.4 });
export const BLIND = Object.freeze({ seconds: 1.6 });
export const SECOND_WIND = Object.freeze({ below: 0.25, heal: 0.35, quiet: 5 }); // quiet: seconds out of a fight resets it
export const RIPOSTE = Object.freeze({ mult: 2.4, reach: 2.4 });
export const ROLL_SLASH = Object.freeze({ mult: 1.2, perLevel: 0.4, width: 1.35 }); // the Blade Roll (round 4: was 0.6×)
export const BLEED = Object.freeze({ seconds: 3, dps: 0.7, tick: 0.5 });
export const LAST_STAND = Object.freeze({ below: 0.25, mult: 1.35, perLevel: 0.15 });
export const HEAVY_THIRD = Object.freeze({ mult: 2.6 });
export const QUICK_STEP = Object.freeze({ cost: 0.25, time: 0.12 }); // per level: cost −25 %, roll −12 % shorter
export const IRON_GUARD = Object.freeze({ cost: 0.6, push: 6 }); // guard cost ×0.6 per level; pushes the attacker
export const DIRT_WISE = Object.freeze({ mult: 0.5 });
export const SPARE = Object.freeze({ window: 14, range: 2.6, witnesses: 16 });

// Where an action is: 'windup' | 'active' | 'recover' | null.
export function phaseOf(b, t) {
  if (!b || !b.kind || !b.kind.startsWith('attack:')) return null;
  if (t < b.hitAt) return 'windup';
  if (t < b.activeEnd) return 'active';
  return 'recover';
}

// Which way a roll went, relative to the foe the player faces: forward (toward it), back, or
// the player's own left / right. Facing +z, +x is on the LEFT (DESIGN §2.1).
export function rollSide(dir, toFoe) {
  const fl = Math.hypot(toFoe.x, toFoe.z) || 1;
  const fx = toFoe.x / fl;
  const fz = toFoe.z / fl;
  const fwd = dir.x * fx + dir.z * fz;
  const left = dir.x * fz - dir.z * fx;
  if (Math.abs(fwd) >= Math.abs(left)) return fwd >= 0 ? 'forward' : 'back';
  return left >= 0 ? 'left' : 'right';
}
// The unit direction of a roll to one side, relative to a facing vector (the inverse of rollSide).
export function sideDir(side, toFoe) {
  const fl = Math.hypot(toFoe.x, toFoe.z) || 1;
  const fx = toFoe.x / fl;
  const fz = toFoe.z / fl;
  if (side === 'forward') return { x: fx, z: fz };
  if (side === 'back') return { x: -fx, z: -fz };
  if (side === 'left') return { x: fz, z: -fx };
  return { x: -fz, z: fx };
}
