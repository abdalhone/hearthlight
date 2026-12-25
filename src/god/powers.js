// The god's gifts (god game, step 1; DESIGN §43). Pure data and rules: no game, no DOM.
//
// A gift is one power and a SHARE of it (5, 10, 25, 50 or 100 percent). The share scales
// what the power does: how hard it hits, how big it is and how often it comes. The god's
// pool of power limits how much it can give in all (POOL_START: a small, newly woken power).
//
//   POWERS[id]            { id, name, kind: 'weave' | 'body', fights, weave?, blurb, color }
//   SHARES                the shares a gift can be given at (percent)
//   POOL_START            the pool a new god wakes with (percent of one whole power)
//   scaleOf(share)        what a share does to a power's numbers -> { dmg, size, gap, mul }
//   weaveFor(id, share)   the Weave parts an empowered person casts (null for a body gift)
//   bodyEffect(id, share) a body gift's numbers (strength, speed, sight, healing)
//   fits(pool, given, share, current)  can this share be given (or a gift grown to it)?

export const SHARES = Object.freeze([5, 10, 25, 50, 100]);
export const POOL_START = 30;

// Weave gifts cast through the Weave (src/magic): the same shapes, essences and twists the
// player's weaves always used. Body gifts change the body itself.
export const POWERS = Object.freeze({
  lightning: Object.freeze({ id: 'lightning', name: 'Lightning', kind: 'weave', fights: true, color: '#9fd8ff', weave: Object.freeze({ shape: 'bolt', essences: Object.freeze(['storm']), twists: Object.freeze([]) }), blurb: 'A bolt of the sky from their hand. The share sets how hard it strikes and how often.' }),
  fire: Object.freeze({ id: 'fire', name: 'Fire', kind: 'weave', fights: true, color: '#ff9a4a', weave: Object.freeze({ shape: 'bolt', essences: Object.freeze(['fire']), twists: Object.freeze([]) }), blurb: 'A thrown flame that sets foes burning.' }),
  ward: Object.freeze({ id: 'ward', name: 'Ward', kind: 'weave', fights: false, color: '#ffe7a0', weave: Object.freeze({ shape: 'ward', essences: Object.freeze(['raw']), twists: Object.freeze([]) }), blurb: 'A shield of light around them when danger comes. They still run, but blows glance off.' }),
  bind: Object.freeze({ id: 'bind', name: 'Bind', kind: 'weave', fights: true, color: '#8fdc7a', weave: Object.freeze({ shape: 'bind', essences: Object.freeze(['nature']), twists: Object.freeze([]) }), blurb: 'Roots that hold a foe in place.' }),
  strength: Object.freeze({ id: 'strength', name: 'Strength', kind: 'body', fights: true, color: '#ff6f5e', blurb: 'Their blows land harder and throw foes back. They stand and fight.' }),
  speed: Object.freeze({ id: 'speed', name: 'Speed', kind: 'body', fights: false, color: '#7df0d0', blurb: 'They move faster: to work, to help, and away from danger.' }),
  darksight: Object.freeze({ id: 'darksight', name: 'Sight in the dark', kind: 'body', fights: false, color: '#c7a6ff', blurb: 'Their eyes glow faintly and they see danger coming at night from far off.' }),
  healing: Object.freeze({ id: 'healing', name: 'Healing', kind: 'body', fights: false, color: '#7ee08a', blurb: 'Their wounds close by themselves, and they mend the hurt around them.' }),
});

export const POWER_IDS = Object.freeze(Object.keys(POWERS));

// Miracles of the god's own (step 3, DESIGN §45.4): powers in no book, made at the last level
// (miracles.js). They live beside POWERS; every lookup goes through powerOf.
const CUSTOM = new Map();

export function registerPower(p) {
  if (!p?.id || POWERS[p.id]) return null;
  const frozen = Object.freeze({ ...p, weave: Object.freeze({ shape: p.weave.shape, essences: Object.freeze([...p.weave.essences]), twists: Object.freeze([...p.weave.twists]) }) });
  CUSTOM.set(p.id, frozen);
  return frozen;
}

export function clearCustomPowers() {
  CUSTOM.clear();
}

export function powerOf(id) {
  return (id && (POWERS[id] || CUSTOM.get(id))) || null;
}

export function allPowerIds() {
  return [...POWER_IDS, ...CUSTOM.keys()];
}

export function isShare(share) {
  return SHARES.includes(Number(share));
}

// What a share does. 100% is the whole power: three times a weave's own harm, a cast every
// 1.4 s. Fix round 5 (DESIGN §59.5): a share is worth about its share. 50% used to do 13% of what
// 100% did (a softer blow AND a much longer wait), so half a power was next to nothing; now it does
// nearly half, 25% nearly a quarter.
export function scaleOf(share) {
  const s = Math.max(0, Math.min(100, Number(share) || 0)) / 100;
  return {
    mul: s,
    dmg: s > 0 ? 3 * s ** 0.4 : 0.4, // 5%: 0.9, 10%: 1.19, 25%: 1.72, 50%: 2.27, 100%: 3 (x the weave's own)
    size: 0.6 + 0.6 * s, // 5%: 0.63 ... 100%: 1.2
    gap: 1.4 + (1 - s), // seconds between casts: 5%: 2.35 s, 50%: 1.9 s, 100%: 1.4 s
  };
}

export function weaveFor(id, share) {
  const p = powerOf(id);
  if (!p || p.kind !== 'weave') return null;
  return { id: `gift_${id}`, name: `${p.name} (${share}%)`, shape: p.weave.shape, essences: [...p.weave.essences], twists: [...p.weave.twists] };
}

export function bodyEffect(id, share) {
  const s = Math.max(0, Math.min(100, Number(share) || 0)) / 100;
  switch (id) {
    case 'strength':
      return { damageMul: 1 + 2.5 * s, knockMul: 1 + 2 * s };
    case 'speed':
      return { speedMul: 1.15 + 0.6 * s }; // 5%: +18%, 10%: +21%, 100%: +75%
    case 'darksight':
      return { sightMul: 1 + 1.5 * s };
    case 'healing':
      return { regen: 0.4 + 6 * s, mendRadius: 30 + 60 * s, mend: 1 + 10 * s }; // hp/s; mend: hp/s to others nearby
    default:
      return {};
  }
}

// Can `share` be given (or a gift raised to it), with `given` of the pool already out and
// `current` the share this person already holds of it (0 for a new gift)?
export function fits(pool, given, share, current = 0) {
  if (!isShare(share)) return false;
  return given - current + share <= pool + 1e-9;
}

// The shares on offer for one person right now, each with whether the pool allows it.
export function shareChoices(pool, given, current = 0) {
  return SHARES.map((s) => ({ share: s, ok: fits(pool, given, s, current) }));
}
