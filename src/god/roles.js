// How a person fights by what they carry (god game, fix round 1, item 20; DESIGN §51.20; the
// author: "when I give someone healing power … they fight instead of staying back, avoiding
// attacks and healing their friends").
//
//   roleOf(e)          'healer' | 'warden' | 'front' | null (no gift)
//   supportTarget(e)   for a healer or a warden in a fight nearby: { ally, foe } or null
//   supportStep(e, dt) the npc's 'support' mode: keep behind the ally, away from the foe
//
// A healer (healing and no fighting gift) stays back: out of a foe's reach (KEEP), behind the most
// hurt friend near the fight, healing them (use.js mends: their own wounds, the hurt in reach, and
// a strong touch on the most hurt every TOUCH_GAP). They only defend themselves when cornered. A
// warden (a ward and no fighting gift) shields others: it stands by the most pressed friend and
// lays the ward on them. A strength, lightning, fire or bind carrier fights at the front (as ever).
// Someone with several gifts uses each when it fits (use.js casts every gift; a healer who also
// carries a fighting gift fights at the front and heals as they go).

import { powerOf } from './powers.js';
import { hostileTo, alive } from '../entities/creature_util.js';

export const KEEP = 90; // px a supporter keeps from a foe
export const NEAR_FIGHT = 240; // px: a fight this close draws a supporter in
export const BEHIND = 46; // px behind the ally (away from the foe)

const giftsOf = (e) => (e?.gifts?.length ? e.gifts : e?.gift ? [e.gift] : []);

export function roleOf(e) {
  const gs = giftsOf(e);
  if (!gs.length) return null;
  const fights = gs.some((g) => powerOf(g.power)?.fights);
  if (fights) return 'front';
  if (gs.some((g) => g.power === 'healing')) return 'healer';
  if (gs.some((g) => g.power === 'ward' || powerOf(g.power)?.weave?.shape === 'ward')) return 'warden';
  return null;
}

const isFriend = (game, e, o) => !!o && o !== e && o.type === 'actor' && !o.species && !o.boss && !o.presence && !o.removed && !o.dead && !hostileTo(game, e, o) && !hostileTo(game, o, e);
const isFoe = (game, e, o) => !!o && o.type === 'actor' && !o.removed && !o.dead && alive(o) && !o.presence && !(o.boss && o.mode !== 'fight') && (hostileTo(game, o, e) || o.raider);

// The friend most in need near a fight, and the foe they face.
export function supportTarget(e) {
  const g = e.game;
  const list = g.entities?.all?.() || [];
  let ally = null;
  let best = -1;
  let foe = null;
  let fd = Infinity;
  for (const o of list) {
    if (o === e) continue;
    const d = Math.hypot(o.x - e.x, o.y - e.y);
    if (d > NEAR_FIGHT * 1.5) continue;
    if (isFoe(g, e, o) && d < fd) {
      fd = d;
      foe = o;
    }
    if (isFriend(g, e, o) && d < NEAR_FIGHT) {
      const hurt = o.maxHp > 0 ? 1 - o.hp / o.maxHp : 0;
      const fighting = o.mode === 'fight' ? 0.4 : 0;
      const need = hurt + fighting + (o.downed ? 1 : 0);
      if (need > 0.15 && need > best) {
        best = need;
        ally = o;
      }
    }
  }
  if (!foe || fd > NEAR_FIGHT) return null;
  return { ally, foe };
}

// One step of support: where to stand (moveIntent), facing the fight.
export function supportStep(e, dt, tick) {
  if (tick || !e._support) e._support = supportTarget(e);
  const s = e._support;
  if (!s || !s.foe || s.foe.dead || s.foe.removed) {
    e._supportCalm = (e._supportCalm || 0) + dt;
    e.moveIntent.x = 0;
    e.moveIntent.y = 0;
    return e._supportCalm < 3;
  }
  e._supportCalm = 0;
  const f = s.foe;
  const df = Math.hypot(f.x - e.x, f.y - e.y) || 1;
  let tx;
  let ty;
  if (df < KEEP) {
    // Too close: step away from it.
    tx = e.x + ((e.x - f.x) / df) * 60;
    ty = e.y + ((e.y - f.y) / df) * 60;
  } else if (s.ally) {
    const a = s.ally;
    const da = Math.hypot(a.x - f.x, a.y - f.y) || 1;
    tx = a.x + ((a.x - f.x) / da) * BEHIND;
    ty = a.y + ((a.y - f.y) / da) * BEHIND;
  } else {
    tx = e.x;
    ty = e.y;
  }
  const dx = tx - e.x;
  const dy = ty - e.y;
  const d = Math.hypot(dx, dy);
  if (d > 6) {
    e.moveIntent.x = dx / d;
    e.moveIntent.y = dy / d;
    e.speedMul = df < KEEP ? 1.3 : 1.05;
  } else {
    e.moveIntent.x = 0;
    e.moveIntent.y = 0;
  }
  e.faceToward?.(f.x, f.y);
  return true;
}
