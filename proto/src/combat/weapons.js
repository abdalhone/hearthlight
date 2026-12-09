// FIGHT's weapons (round 4, proto/DESIGN.md §8.2): four kinds of weapon, each with its own moveset
// from the KayKit clips, its own reach, speed, damage, stagger and a special heavy. Pure data plus
// helpers, read by combat (index.js) and by the 3D body (which weapon mesh it holds, which clip a
// swing plays). Growth reaches a weapon only through game.mods: the worn weapon's kind is a flag
// (`weapon_greatsword` …; none is the sword), like every other thing gear gives (DESIGN §9.3).
//
// Damage: a light swing deals mods.value('damage', 3) × its `mult`; a heavy mods.value('heavyDamage',
// 7) × its `mult`. The sword's numbers are the round-3 kit's exactly (LIGHT, HEAVY in kit.js), so a
// player with no weapon in hand fights as before and the goblin's duels keep their measure.
//
// Spec fields beyond kit.js's: `clip` (the KayKit clip; an array per combo step for the light),
// `multi` (more strikes in the same swing: [{ dt, mult, reach?, arc?, beyond? }], after the first),
// `dash` (the body is carried: { time, dist, iframes }), `pathCut` (a dash cuts every foe it passes),
// `ring` (the blade sweeps all round: arc PI), `special` (the heavy's name, for the HUD and sounds).

import { LIGHT, HEAVY } from './kit.js';

const L = (i, o) => Object.freeze({ ...LIGHT[i], ...o });

export const WEAPON_KINDS = Object.freeze(['sword', 'greatsword', 'daggers', 'spear']);

export const WEAPONS = Object.freeze({
  // Balanced: the old kit, a chop, a diagonal cut and a thrust; its heavy is the Crescent Cut, a wide
  // horizontal sweep whose edge flies on as a crescent of light (a second, farther strike).
  sword: Object.freeze({
    kind: 'sword',
    label: 'Sword',
    blurb: 'Balanced: a quick three-swing combo; the heavy sends a crescent of light.',
    light: Object.freeze([L(0, { clip: '1H_Melee_Attack_Chop' }), L(1, { clip: '1H_Melee_Attack_Slice_Diagonal' }), L(2, { clip: '1H_Melee_Attack_Stab' })]),
    heavy: Object.freeze({ ...HEAVY, clip: '1H_Melee_Attack_Slice_Horizontal', mult: 1, special: 'Crescent Cut', multi: Object.freeze([{ dt: 0.09, mult: 0.6, reach: 4.2, arc: 0.55, beyond: true, wave: true }]) }),
    mesh: Object.freeze({ right: 'knight:1H_Sword', left: 'knight:Badge_Shield' }),
    trail: '#fff1d8',
  }),
  // Slow and wide: big two-handed cuts that stagger; the heavy is the Whirlwind, a full spin that
  // strikes everything round you twice.
  greatsword: Object.freeze({
    kind: 'greatsword',
    label: 'Greatsword',
    blurb: 'Slow and wide, every swing staggers; the heavy is a whirlwind that hits all round you twice.',
    light: Object.freeze([
      Object.freeze({ windup: 0.26, active: 0.1, recover: 0.38, reach: 2.2, arc: 1.35, damage: 3, push: 2.6, stamina: 10, mult: 1.6, staggers: 0.22, clip: '2H_Melee_Attack_Slice' }),
      Object.freeze({ windup: 0.24, active: 0.1, recover: 0.38, reach: 2.2, arc: 1.35, damage: 3, push: 2.6, stamina: 10, mult: 1.6, staggers: 0.22, clip: '2H_Melee_Attack_Chop' }),
      Object.freeze({ windup: 0.32, active: 0.12, recover: 0.56, reach: 2.35, arc: 1.45, damage: 3, push: 4.6, stamina: 12, mult: 2.6, staggers: 0.5, clip: '2H_Melee_Attack_Slice' }),
    ]),
    heavy: Object.freeze({ windup: 0.55, active: 0.42, recover: 0.5, missRecover: 0.25, reach: 2.6, arc: Math.PI, damage: 7, push: 4.8, stamina: 24, breaksGuard: true, staggers: 0.6, mult: 1.15, ring: true, clip: '2H_Melee_Attack_Spin', special: 'Whirlwind', multi: Object.freeze([{ dt: 0.3, mult: 1 }]) }),
    mesh: Object.freeze({ right: 'knight:2H_Sword' }),
    speed: 0.92,
    trail: '#ffe2b0',
  }),
  // Fast: every swing is two cuts (one per blade); the heavy is the Shadow Dash, a dash through
  // your foes (untouchable most of the way) that cuts every one it passes.
  daggers: Object.freeze({
    kind: 'daggers',
    label: 'Twin daggers',
    blurb: 'Fast: every swing cuts twice; the heavy dashes through your foes, cutting each.',
    light: Object.freeze([
      Object.freeze({ windup: 0.09, active: 0.06, recover: 0.17, reach: 1.5, arc: 1.0, damage: 3, push: 0.9, stamina: 4, mult: 0.6, clip: 'Dualwield_Melee_Attack_Slice', multi: Object.freeze([{ dt: 0.06, mult: 1 }]) }),
      Object.freeze({ windup: 0.08, active: 0.06, recover: 0.17, reach: 1.5, arc: 1.0, damage: 3, push: 0.9, stamina: 4, mult: 0.6, clip: 'Dualwield_Melee_Attack_Chop', multi: Object.freeze([{ dt: 0.06, mult: 1 }]) }),
      Object.freeze({ windup: 0.11, active: 0.07, recover: 0.32, reach: 1.6, arc: 1.05, damage: 3, push: 2.6, stamina: 6, mult: 0.9, staggers: 0.3, clip: 'Dualwield_Melee_Attack_Stab', multi: Object.freeze([{ dt: 0.07, mult: 1 }]) }),
    ]),
    heavy: Object.freeze({ windup: 0.2, active: 0.06, recover: 0.36, missRecover: 0.15, reach: 1.1, arc: Math.PI, damage: 7, push: 2.8, stamina: 20, staggers: 0.4, mult: 0.85, clip: 'Dualwield_Melee_Attack_Stab', special: 'Shadow Dash', dash: Object.freeze({ time: 0.2, dist: 4.4, iframes: 0.2 }), pathCut: 1.2 }),
    mesh: Object.freeze({ right: 'rogue:Knife', left: 'rogue:Knife_Offhand' }),
    speed: 1,
    trail: '#d8f0ff',
  }),
  // Reach: long thrusts in a narrow line; the third swing sweeps; the heavy is the Skewer, a lunge
  // that pierces every foe in a long line and drives them back.
  spear: Object.freeze({
    kind: 'spear',
    label: 'Spear',
    blurb: 'Long reach in a narrow line; the heavy skewers every foe in a long line.',
    light: Object.freeze([
      Object.freeze({ windup: 0.15, active: 0.08, recover: 0.27, reach: 2.75, arc: 0.48, damage: 3, push: 1.8, stamina: 7, mult: 1.1, clip: '2H_Melee_Attack_Stab' }),
      Object.freeze({ windup: 0.13, active: 0.08, recover: 0.27, reach: 2.75, arc: 0.48, damage: 3, push: 1.8, stamina: 7, mult: 1.1, clip: '2H_Melee_Attack_Stab' }),
      Object.freeze({ windup: 0.19, active: 0.1, recover: 0.44, reach: 2.6, arc: 1.15, damage: 3, push: 3.6, stamina: 9, mult: 1.5, staggers: 0.35, clip: '2H_Melee_Attack_Slice' }),
    ]),
    heavy: Object.freeze({ windup: 0.48, active: 0.12, recover: 0.46, missRecover: 0.3, reach: 4.0, arc: 0.3, damage: 7, push: 6.5, stamina: 20, breaksGuard: true, staggers: 0.6, mult: 1.15, clip: '2H_Melee_Attack_Stab', special: 'Skewer' }),
    mesh: Object.freeze({ right: 'mage:2H_Staff', spearhead: true }),
    speed: 1,
    trail: '#e8ffe0',
  }),
});

// The worn weapon's kind, from the mods flags gear writes (`weapon_<kind>`); none is the sword.
export function weaponKindOf(mods, owner) {
  if (!mods) return 'sword';
  for (const k of WEAPON_KINDS) if (k !== 'sword' && mods.flag(owner, `weapon_${k}`) > 0) return k;
  return 'sword';
}
export const weaponOf = (mods, owner) => WEAPONS[weaponKindOf(mods, owner)];
export const weaponFlag = (kind) => (kind && kind !== 'sword' ? `weapon_${kind}` : null);

// The light spec of a combo step (1..3) and the heavy, for a weapon kind.
export function lightSpec(kind, combo = 1) {
  const w = WEAPONS[kind] || WEAPONS.sword;
  return w.light[Math.max(0, Math.min(w.light.length - 1, combo - 1))];
}
export function heavySpec(kind) {
  return (WEAPONS[kind] || WEAPONS.sword).heavy;
}

// Damage one swing deals in all (its strikes, before crits and the target's defences), at the
// mods' light and heavy damage: what a weapon is worth, for growth's "what a foe feels" (ai/foes.js)
// and the tests. `dps`: the same per second of a combo (wind-up + active + recover).
export function swingDamage(kind, { light = 3, heavy = 7 } = {}) {
  const w = WEAPONS[kind] || WEAPONS.sword;
  const lights = w.light.map((s) => light * (s.mult || 1) * (1 + (s.multi?.length ? s.multi.reduce((a, m) => a + (m.beyond ? 0 : m.mult ?? 1), 0) : 0)));
  const time = w.light.reduce((a, s) => a + s.windup + s.active + s.recover * 0.6, 0) / (w.speed || 1);
  const h = heavy * (w.heavy.mult || 1) * (1 + (w.heavy.multi?.length ? w.heavy.multi.reduce((a, m) => a + (m.beyond ? 0 : m.mult ?? 1), 0) : 0));
  return { light: lights.reduce((a, b) => a + b, 0) / lights.length, heavy: h, dps: lights.reduce((a, b) => a + b, 0) / Math.max(0.1, time) };
}
