// One forgiveness rule for whoever walks with you in a boss fight (round 16, scan #15 and
// #16; DESIGN §16.2a, §41.3). Lyra or any grown companion: while a boss fight is on, the
// first BOSS_FORGIVE stray sword hits that land near the boss are accidents. Nobody can
// aim a blade perfectly while a boss is coming at them. More blows count, as DESIGN §16.2
// says: the ledger, trust, self-defence, leaving. A weave aimed at them is never a stray
// hit. This rule only widens the accident side of the accident/deliberate rule. It never
// skips that rule.
//
//   bossForgives(game, victim, ev) -> true when this hit is one of the forgiven strays.
//   Asked twice for one blow (her behaviour and her will both hear it), the answer is the
//   same and the blow is counted once.

import { TILE } from '../core/constants.js';

export const BOSS_FORGIVE = 2; // stray sword hits forgiven per companion per fight
export const BOSS_NEAR = 7 * TILE; // the blow lands this close to the boss (or the player is)
const SAME_BLOW = 0.3; // seconds: two asks this close together are one blow

const FIGHTS = new WeakMap(); // bosses.active (one object per fight) -> Map(victim id -> rec)

// What a companion says when a stray blow is let go (their bubble; no ledger, no grudge).
export const STRAY_LINES = ['Watch the blade!', 'Careful, that was me!', 'Mind where you swing!', 'Hey! The boss, not me!'];

export function bossForgives(game, victim, ev = {}) {
  const fight = game?.bosses?.active;
  if (!fight || !victim || typeof fight !== 'object') return false;
  if (ev.deliberate || ev.magic) return false; // a weave says itself what it was
  const boss = fight.boss;
  const P = game.player;
  const near = (a) => !!a && !!boss && Number.isFinite(a.x) && Number.isFinite(boss.x) && Math.hypot(a.x - boss.x, a.y - boss.y) <= BOSS_NEAR;
  // Near the boss (where it is known): a blow far from the fight is no stray.
  if (boss && Number.isFinite(boss.x) && !near(victim) && !near(P)) return false;
  let recs = FIGHTS.get(fight);
  if (!recs) {
    recs = new Map();
    FIGHTS.set(fight, recs);
  }
  const id = victim.id || victim;
  const rec = recs.get(id) || { n: 0, lastT: -1e9, last: false };
  recs.set(id, rec);
  const now = Number(game.time) || 0;
  if (now - rec.lastT < SAME_BLOW) return rec.last;
  rec.lastT = now;
  rec.last = rec.n < BOSS_FORGIVE;
  if (rec.last) rec.n++;
  return rec.last;
}

// How many stray blows this fight has forgiven them (for tests and the Mind panel).
export function forgivenThisFight(game, victim) {
  const fight = game?.bosses?.active;
  const recs = fight && FIGHTS.get(fight);
  return recs?.get(victim?.id || victim)?.n || 0;
}
