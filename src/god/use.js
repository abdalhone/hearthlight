// Powers in use (god game, step 1; DESIGN §43.4). An empowered person uses their gift when a
// foe comes near: a weave gift is cast through the Weave (src/magic) from where they stand,
// scaled by its share (harm, size, how often); strength makes their blows land harder; a
// ward shields them when danger comes; healing closes wounds; speed is in their legs
// (god.js); sight in the dark lets them see a foe coming at night and call it out.
//
// People with no gift fight or flee as they always did (npc.js perceive).
//
//   giftFightsThreat(npc, threat)  does their gift make them stand against this foe?
//   giftHoldsRange(npc, t, d)      a weave gift: stay where you are and cast (use.js casts)
//   giftMeleeMul(npc)              { damage, knock } for a blow (strength)
//   GiftUse                        update(dt): casting, warding, mending, seeing

import { powerOf, scaleOf, weaveFor, bodyEffect } from './powers.js';
import { hostileTo, alive, sightLine } from '../entities/creature_util.js';

export const CAST_RANGE = 120; // px: how far a gift reaches for a foe
export const NOTICE_RANGE = 150; // px: how far a gifted person looks for foes
export const TOUCH_RANGE = 130; // px: a healer's touch reaches the most hurt friend this far (fix round 1)
export const TOUCH_GAP = 1.4; // s between touches
const LINES = {
  lightning: ['Stay back!', 'Get away from us!', 'Back, I said!', 'By the Hearth…'],
  fire: ['Burn, then!', 'Back! BACK!', 'Not here, you won’t!'],
  bind: ['Hold still…', 'Got you.', 'Stay there!'],
  strength: ['Come on, then!', 'Not one step further!', 'Get out of my village!'],
  ward: ['Something holds me…'],
};

function isFightGift(gift) {
  const p = gift && powerOf(gift.power);
  return !!p && p.fights;
}

function isWeaveFight(gift) {
  const p = gift && powerOf(gift.power);
  return !!p && p.fights && p.kind === 'weave';
}

function asleep(e) {
  return e.state === 'sleep';
}

// A foe their gift stands against: hostile, alive, not a waiting great one.
function foeFor(game, e, t) {
  if (!t || !alive(t) || t.removed || t.presence) return false;
  if (t.boss && t.mode !== 'fight') return false;
  return hostileTo(game, t, e) || hostileTo(game, e, t);
}

// Every gift they hold (fix round 1, item 7: several at once).
export function giftsOfNpc(npc) {
  return npc?.gifts?.length ? npc.gifts : npc?.gift ? [npc.gift] : [];
}

export function giftFightsThreat(npc, threat) {
  if (!giftsOfNpc(npc).some(isFightGift) || !threat) return false;
  return foeFor(npc.game, npc, threat);
}

export function giftHoldsRange(npc, t, d) {
  if (!t || !giftsOfNpc(npc).some(isWeaveFight)) return false;
  if (!foeFor(npc.game, npc, t)) return false;
  // On a hunt (DESIGN §46): a great one keeps to its ground, so they fight on it, not from outside.
  if (npc.game.god?.hunts?.outsideArena?.(npc)) return false;
  return d > 26 && d < CAST_RANGE * 0.9 && sightLine(npc.game, npc.x, npc.y - 6, t.x, t.y - 6) !== false;
}

export function giftMeleeMul(npc) {
  const g = giftsOfNpc(npc).find((x) => x.power === 'strength');
  if (!g) return { damage: 1, knock: 1 };
  const b = bodyEffect('strength', g.share);
  return { damage: b.damageMul, knock: b.knockMul };
}

export class GiftUse {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.t = 0;
    this.casts = 0; // how many times a gift was used (tests, the report)
    this.lastUse = null; // { id, power, share, target, t }
  }

  update(dt) {
    this.t += dt;
    const g = this.game;
    for (const [id] of this.god.gifts) {
      const e = g.entities.get(id);
      if (!e || e.removed || e.dead || e.downed || !alive(e)) continue;
      try {
        for (const gift of this.god.giftsOf ? this.god.giftsOf(id) : [this.god.gifts.get(id)]) this.step(e, gift, dt);
      } catch (err) {
        if (!this._warned) {
          this._warned = true;
          console.warn('[god] a gift failed', err);
        }
      }
    }
  }

  // A friend within reach with a foe on them (a warden's ward goes there). -> { ally, foe } | null
  pressedFriend(e) {
    const g = this.game;
    const list = g.entities?.all?.() || [];
    for (const a of list) {
      if (a === e || a.type !== 'actor' || a.species || a.boss || a.removed || a.dead || a.presence) continue;
      if (Math.hypot(a.x - e.x, a.y - e.y) > 110) continue;
      const foe = this.nearestFoe(a, 60);
      if (foe) return { ally: a, foe };
    }
    return null;
  }

  // The nearest foe this person can see within range.
  nearestFoe(e, range) {
    const g = this.game;
    const list = g.entities?.all?.() || [];
    let best = null;
    let bd = range * range;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t === e || t.type !== 'actor' || t.removed || t.dead) continue;
      const d2 = (t.x - e.x) ** 2 + (t.y - e.y) ** 2;
      if (d2 > bd) continue;
      if (!foeFor(g, e, t)) continue;
      if (sightLine(g, e.x, e.y - 6, t.x, t.y - 6) === false) continue;
      best = t;
      bd = d2;
    }
    return best;
  }

  step(e, gift, dt) {
    const g = this.game;
    const p = powerOf(gift.power);
    const sc = scaleOf(gift.share);
    if (gift.power === 'healing') return this.mend(e, gift, dt);
    if (gift.power === 'darksight') return this.see(e, gift);
    if (p.kind !== 'weave') return;
    if (asleep(e)) return;
    const ready = e._giftReady || (e._giftReady = {});
    if (this.t < (ready[gift.power] ?? 0)) return;
    if (gift.power === 'ward' || p.weave?.shape === 'ward') {
      // Fix round 1 (item 20): a warden shields the most pressed friend near it, or itself.
      const pressed = this.pressedFriend(e);
      const foe = pressed?.foe || this.nearestFoe(e, 80);
      if (!foe) return;
      const who = pressed?.ally || e;
      this.cast(e, gift, { x: who.x, y: who.y - 6, target: who }, sc, foe);
      ready[gift.power] = this.t + sc.gap * 2.5;
      return;
    }
    const fighting = e.mode === 'fight' && e.fightTarget && foeFor(g, e, e.fightTarget) ? e.fightTarget : null;
    const t = fighting && Math.hypot(fighting.x - e.x, fighting.y - e.y) < CAST_RANGE ? fighting : this.nearestFoe(e, CAST_RANGE);
    if (!t) return;
    this.cast(e, gift, { x: t.x, y: t.y - 6, target: t }, sc, t);
    ready[gift.power] = this.t + sc.gap;
  }

  cast(e, gift, aim, sc, foe) {
    const g = this.game;
    const weave = weaveFor(gift.power, gift.share);
    if (!weave || !g.magic?.cast) return false;
    e.magicPower = sc.dmg;
    const r = g.magic.cast(e, weave, aim, { chargeK: Math.min(1, sc.mul * 0.6) });
    if (!r?.ok) return false;
    this.casts++;
    this.lastUse = { id: e.id, power: gift.power, share: gift.share, target: foe?.id || null, t: this.t };
    g.bus?.emit('god_gift_used', { id: e.id, power: gift.power, share: gift.share, target: foe?.id || null });
    // A word as they do it, now and then.
    if (this.t - (e._giftSaidAt ?? -99) > 9 && typeof e.say === 'function') {
      e._giftSaidAt = this.t;
      const list = LINES[gift.power];
      if (list) e.say(list[Math.floor(Math.random() * list.length)], { kind: 'shout' });
    }
    return true;
  }

  // Healing: their own wounds close, and they mend the hurt near them; fix round 1 (item 20): and
  // every TOUCH_GAP a strong touch on the most hurt friend in reach (seen, and a deed).
  mend(e, gift, dt) {
    const b = bodyEffect('healing', gift.share);
    if (!asleep(e) && this.t >= (e._touchAt ?? 0)) {
      const list0 = this.game.entities?.all?.() || [];
      let worst = null;
      let wf = 0.95;
      for (const a of list0) {
        if (a === e || a.type !== 'actor' || a.species || a.boss || a.removed || a.dead || a.presence || !(a.maxHp > 0)) continue;
        if (Math.hypot(a.x - e.x, a.y - e.y) > TOUCH_RANGE) continue;
        const f = a.hp / a.maxHp;
        if (f < wf) {
          wf = f;
          worst = a;
        }
      }
      if (worst) {
        e._touchAt = this.t + TOUCH_GAP;
        const amount = b.mend * 4 + worst.maxHp * 0.08 * (gift.share / 100);
        worst.hp = Math.min(worst.maxHp, worst.hp + amount);
        if (worst.downed && worst.hp > worst.maxHp * 0.3 && typeof this.game.combat?.revive === 'function') {
          try {
            this.game.combat.revive(worst, e, 0.3);
          } catch {
            /* still down */
          }
        }
        this.heals = (this.heals || 0) + 1;
        this.lastHeal = { id: e.id, target: worst.id, amount, t: this.t };
        this.game.particles?.emit?.('heal', worst.x, worst.y - 10, { count: 8 });
        this.game.bus?.emit('god_gift_used', { id: e.id, power: 'healing', share: gift.share, target: null, healed: worst.id });
        if (this.t - (e._giftSaidAt ?? -99) > 9 && typeof e.say === 'function') {
          e._giftSaidAt = this.t;
          e.say(['Hold still. I have you.', 'Stay with me!', 'Back to it. You are whole.'][Math.floor(Math.random() * 3)], { kind: 'say' });
        }
      }
    }
    if (e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + b.regen * dt);
    const list = this.game.entities?.all?.() || [];
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a === e || a.type !== 'actor' || a.species || a.removed || a.dead || a.presence || !(a.hp < a.maxHp)) continue;
      if (Math.hypot(a.x - e.x, a.y - e.y) > b.mendRadius) continue;
      a.hp = Math.min(a.maxHp, a.hp + b.mend * dt);
      if (Math.random() < dt * 2) this.game.particles?.emit?.('heal', a.x, a.y - 10, { count: 3 });
    }
  }

  // Sight in the dark: at night they see a foe from far off and call it out.
  see(e, gift) {
    const g = this.game;
    if (!g.clock?.isNight || asleep(e)) return;
    if (this.t < (e._giftSeenAt ?? 0)) return;
    e._giftSeenAt = this.t + 1;
    const r = NOTICE_RANGE * bodyEffect('darksight', gift.share).sightMul;
    const foe = this.nearestFoe(e, r);
    if (!foe) return;
    e._giftSeenAt = this.t + 20;
    if (typeof e.say === 'function') e.say('Something in the dark. Over there!', { kind: 'shout', target: foe });
    g.bus?.emit('god_gift_used', { id: e.id, power: 'darksight', share: gift.share, target: foe.id });
    this.casts++;
  }
}
