// Faith and followers (god game, step 2; DESIGN §44). `god.faith`.
//
// Every grown person holds a faith in the god (0..100) and a stance toward it:
//   'unaware'   has never felt or heard of it (faith 0)
//   'curious'   has heard or felt something (faith above 0)
//   'believer'  sure something old is there (faith 35 and up)
//   'follower'  has chosen, by their own mind, to follow it (prays at the shrine daily)
//   'refused'   has chosen not to (they think again after REFUSE_DAYS)
//   'lapsed'    a follower whose faith fell below LAPSE_UNDER (they stop going)
// Children are never part of it: no faith, no prayers at the shrine, no dreams.
//
// Faith moves by what happens (FAITH_GAIN): a gift given, raised, lowered or taken; hearing of
// a gift from someone; seeing a gift used in a fight; a dream; words at the shrine. Each
// morning (NEW_DAY, at waking) believers decide for themselves whether to follow (`decide`):
// the faithful lean toward it, the fearful away, Lyra lives for herself and wants much more.
// Followers walk to the shrine in the afternoon and pray (`entryFor`, read by npc.js); the
// curious go once to look. The pool grows by POOL_PER_FOLLOWER for each follower.
//
//   of(id)                    the record { faith, stance, since, visits, ... } (a fresh one)
//   add(e, amount, why)       faith up or down (clamped), stance follows; -> the new faith
//   decide(e, rng)            their choice this morning -> 'follow' | 'refuse' | null
//   entryFor(npc, base, hour) the shrine in their day, or null
//   poolBonus()               what followers add to the god's pool
//   followers() / believers() ids
//   serialize() / deserialize(d)

import { COMPANION_ID, DAY_SECONDS } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { AWE, FEAR } from './reactions.js';
import { shortName } from './names.js';
import { WARY_FAITH, WARY_FEAR } from './regard.js';

export const BELIEVE_AT = 35;
export const DECIDE_AT = 40;
export const LAPSE_UNDER = 20;
// Fix round 2, item 5: the reasons a fall in faith is real (a wrong done to them or theirs).
export const REAL_WHY = new Set(['take', 'take_part', 'take_all', 'shrink', 'harsh', 'betrayed', 'cast_out', 'hunt_death', 'kin_taken', 'raid_hurt', 'taken', 'wrong', 'bolt', 'possess']);
export const REFUSE_DAYS = 3;
export const POOL_PER_FOLLOWER = 5;
export const POOL_MAX = Infinity; // fix round 1 (item 8): no cap; the level sets the base (levels.js)
export const LYRA_DECIDE_AT = 40; // fix round 1 (item 13): the same as anyone (DECIDE_AT)
export const SHRINE_PLACE = 'old_shrine';
// The hours a follower goes to pray (from, to), and a curious person to look once.
export const PRAY_HOURS = Object.freeze([15, 17]);
export const LOOK_HOURS = Object.freeze([13, 15]);
export const LYRA_HOURS = PRAY_HOURS; // fix round 1 (item 13): the villagers' own hours, no hour of her own
export const STAY_HOURS = 1; // game hours someone stays once they reach the shrine

// Words at the shrine can raise faith by at most this much a day for each person (tester,
// step 2: fourteen kind lines in a row made a follower of anyone); harsh words have no cap.
export const WORDS_GAIN_A_DAY = 12;

export const FAITH_GAIN = Object.freeze({
  give: 15, // + share / 4
  change: 6,
  grow: 6,
  shrink: -8,
  take_part: -8,
  take_all: -22,
  told: 8,
  saw: 4, // saw a gift at work in a fight (once a day each)
  lost: 0,
});

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function stanceFor(rec) {
  if (rec.stance === 'follower' && rec.faith >= LAPSE_UNDER) return 'follower';
  if (rec.stance === 'follower') return 'lapsed';
  if (rec.stance === 'refused' || rec.stance === 'lapsed') return rec.stance;
  if (rec.faith >= BELIEVE_AT) return 'believer';
  if (rec.faith > 0) return 'curious';
  return 'unaware';
}

export const STANCE_WORDS = Object.freeze({
  unaware: 'Knows nothing of you',
  curious: 'Has felt something',
  believer: 'Believes in you',
  follower: 'Follows you',
  refused: 'Chose not to follow',
  lapsed: 'Has stopped following',
});

export class Faith {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.people = new Map();
    this.day = null;
  }

  can(e) {
    if (!e || e.presence || e.species) return false;
    return !isMinor(this.game, e);
  }

  of(id) {
    let r = this.people.get(id);
    if (!r) {
      r = { faith: 0, stance: 'unaware', since: this.game.clock?.day ?? 1, visits: 0, looked: false, prayedDay: 0, sawDay: 0, refusedDay: 0, decidedDay: 0 };
      this.people.set(id, r);
    }
    return r;
  }

  add(e, amount, why = '') {
    if (!this.can(e) || !Number.isFinite(amount) || !amount) return this.of(e?.id || '?').faith;
    const r = this.of(e.id);
    const was = r.stance;
    const before = r.faith;
    r.faith = clamp(Math.round((r.faith + amount) * 10) / 10, 0, 100);
    // Fix round 2, item 5 (DESIGN §55.5): talk, rumour, warnings and drift alone never turn someone
    // against a god they know no wrong of: hearsay stops at WARY_FAITH (half as hard on those who
    // know a kindness); a real wrong (REAL_WHY) or knowing of one lets it fall as far as it goes.
    if (amount < 0 && !REAL_WHY.has(why) && !(this.god.regard?.knows?.(e.id) > 0)) {
      const loss = before - r.faith;
      const soft = this.god.regard?.goodOf?.(e.id) > 0 ? loss / 2 : loss;
      r.faith = Math.max(before - soft, Math.min(before, WARY_FAITH));
      r.faith = Math.round(r.faith * 10) / 10;
    }
    // Step 3: faith gained anywhere is remembered (renown) and feeds might.
    const gained = r.faith - before;
    if (gained > 0) safe(() => this.god.levels?.gain(gained * 0.25, why || 'faith', { might: gained * 0.1 }));
    r.stance = stanceFor(r);
    if (r.stance !== was) {
      r.since = this.game.clock?.day ?? 1;
      this.game.bus?.emit('god_faith', { id: e.id, stance: r.stance, was, faith: r.faith, why });
      if (was === 'follower' || r.stance === 'follower') this.god.recountPool?.();
    }
    return r.faith;
  }

  // Fear of the god (step 3: the ominous signs, a miracle): 0..100. It does not feed the
  // pool; it holds people back from following, and the card shows it. It fades each morning.
  addFear(e, amount) {
    if (!this.can(e) || !Number.isFinite(amount) || !amount) return this.peek(e?.id)?.fear || 0;
    const r = this.of(e.id);
    const was = r.fear || 0;
    r.fear = clamp(Math.round((was + amount) * 10) / 10, 0, 100);
    // Fix round 2, item 5: without a wrong they know of, fear stops at wary.
    if (amount > 0 && !(this.god.regard?.knows?.(e.id) > 0)) r.fear = Math.min(r.fear, Math.max(was, WARY_FEAR));
    this.game.bus?.emit('god_fear', { id: e.id, fear: r.fear });
    return r.fear;
  }

  // Words: what is left of today's gain from words (WORDS_GAIN_A_DAY), then the change.
  addWords(e, delta) {
    if (!this.can(e)) return 0;
    const r = this.of(e.id);
    const day = this.game.clock?.day ?? 1;
    if (r.wordsDay !== day) {
      r.wordsDay = day;
      r.wordsGain = 0;
    }
    let d = delta;
    if (d > 0) {
      d = Math.min(d, Math.max(0, WORDS_GAIN_A_DAY - r.wordsGain));
      r.wordsGain += d;
    }
    this.add(e, d, 'words');
    return d;
  }

  // A gift, a taking: how faith moves by it (the fearful hold back their trust). A new gift's
  // faith comes once a day for each person: giving and taking back over and over earns none.
  onGift(e, kind, share = 0) {
    let k = FAITH_GAIN[kind] ?? 0;
    const r = this.of(e.id);
    const day = this.game.clock?.day ?? 1;
    if (k > 0 && (kind === 'give' || kind === 'change' || kind === 'grow')) {
      if (r.giftDay === day) k = Math.min(k, 1);
      r.giftDay = day;
    }
    if (kind === 'give') k += share / 4;
    if (k > 0 && FEAR.has(e.id)) k *= 0.6;
    if (k > 0 && AWE.has(e.id)) k *= 1.3;
    this.add(e, k, kind);
  }

  // Someone was told of a gift by the one who holds it.
  onTold(e) {
    this.add(e, FAITH_GAIN.told * (AWE.has(e.id) ? 1.3 : 1), 'told');
  }

  // People near a gift at work see it (once a day each).
  onSeen(x, y, by) {
    const day = this.game.clock?.day ?? 1;
    for (const a of this.god.people()) {
      if (a === by || a.state === 'sleep' || !this.can(a)) continue;
      if (Math.hypot(a.x - x, a.y - y) > 140) continue;
      const r = this.of(a.id);
      if (r.sawDay === day) continue;
      r.sawDay = day;
      this.add(a, FAITH_GAIN.saw, 'saw');
    }
  }

  // Their own choice, each morning, once they believe enough. -> 'follow' | 'refuse' | null.
  decide(e, rng = Math.random) {
    if (!this.can(e)) return null;
    const r = this.of(e.id);
    const day = this.game.clock?.day ?? 1;
    if (r.stance === 'follower' || r.decidedDay === day) return null;
    if (r.betrayed) return null; // step 5: they came to the stones to kill it; never again
    if (r.stance === 'refused' && day - r.refusedDay < REFUSE_DAYS) return null;
    const lyra = e.id === COMPANION_ID;
    const need = DECIDE_AT; // fix round 1: Lyra decides as anyone does
    if (r.faith < need) return null;
    r.decidedDay = day;
    let p = (r.faith - need + 10) / 50;
    if (AWE.has(e.id)) p += 0.25;
    if (FEAR.has(e.id)) p -= 0.25;
    void lyra;
    p -= (r.fear || 0) / 250; // step 3: fear holds people back
    const yes = rng() < clamp(p, 0.05, 0.95);
    // Fix round 2, item 5: a no with no wrong known and little fear is "not yet", not a refusal.
    if (!yes && !(this.god.regard?.knows?.(e.id) > 0) && (r.fear || 0) < WARY_FEAR) return null;
    const was = r.stance;
    r.stance = yes ? 'follower' : 'refused';
    if (!yes) r.refusedDay = day;
    // Thinking it over again and still saying no is not news (tester, step 2).
    if (!yes && was === 'refused') return null;
    r.since = day;
    this.game.bus?.emit('god_faith', { id: e.id, stance: r.stance, was, faith: r.faith, why: 'decided' });
    this.god.recountPool?.();
    return yes ? 'follow' : 'refuse';
  }

  // Each morning: everyone who may, decides.
  morning(rng = Math.random) {
    const out = [];
    for (const e of this.god.people()) {
      const d = this.decide(e, rng);
      if (d) out.push({ id: e.id, decision: d });
    }
    return out;
  }

  update() {
    const day = this.game.clock?.day ?? 1;
    const hour = this.game.clock?.hour ?? 12;
    if (this.day == null) this.day = day;
    if (day !== this.day && hour >= 6) {
      this.day = day;
      for (const r of this.people.values()) if (r.fear) r.fear = Math.round(r.fear * 0.85 * 10) / 10;
      const out = this.morning();
      for (const d of out) {
        const e = this.game.entities.get(d.id);
        const name = shortName(e || { id: d.id });
        this.god.note?.(e, d.decision === 'follow' ? 'follow' : 'refuse', { power: null, share: 0 }, null, d.decision === 'follow' ? `${name} has decided to follow you.` : `${name} has decided not to follow you.`);
      }
    }
  }

  // The shrine in a person's day (npc.currentEntry asks after errands and funerals).
  entryFor(npc, base, hour) {
    if (!this.can(npc) || !npc.profile) return null;
    // Fix round 2 (DESIGN §55.1): called to the stones and agreed: the road up and the wait there
    // come before sleep and work (they said yes).
    const called = this.god.calls?.entryFor?.(npc);
    if (called) return called;
    if (base?.activity === 'sleep' || base?.activity === 'lamps') return null;
    const r = this.people.get(npc.id);
    if (!r) return null;
    if ((r.freeUntil ?? 0) > (this.game.clock?.t ?? 0)) return null; // let go from the stones a while ago (§59.4)
    const day = this.game.clock?.day ?? 1;
    // A dream may send someone to look in the morning (dreams.js sets `seekDay`).
    const seeking = r.seekDay === day && hour >= 8 && hour < 11;
    // Once there, they stay a while (STAY_HOURS) to pray, look, and listen.
    const staying = (r.stayUntil ?? 0) > (this.game.clock?.t ?? 0);
    const follower = r.stance === 'follower' && hour >= PRAY_HOURS[0] && hour < PRAY_HOURS[1];
    const looking = !r.looked && (r.stance === 'curious' || r.stance === 'believer') && r.faith >= 20 && hour >= LOOK_HOURS[0] && hour < LOOK_HOURS[1];
    if (!follower && !looking && !seeking && !staying) return null;
    // Step 5: with the stones burned and no other place won back, nobody goes up; a new altar
    // or a claimed statue is where they go instead.
    const place = this.god.uprising ? this.god.uprising.seatPlace() : SHRINE_PLACE;
    if (!place || !this.game.locations?.get?.(place)) return null;
    const prays = r.stance === 'follower';
    const other = place !== SHRINE_PLACE;
    const doing = prays ? (other ? 'praying at the new place' : 'praying at the old shrine') : other ? 'going to look at the new place' : 'going to look at the old stones';
    return { activity: 'pray', at: place, vl: `god-${prays ? 'pray' : 'look'}${other ? '-seat' : ''}`, doing };
  }

  // Lyra's body lives by her own planner (own_life.js), not the villagers' routine: this hands it
  // the villagers' own rule (fix round 1, item 13: no hour of her own): a follower goes in the
  // prayer hours, a dream sends her that morning as it sends anyone. -> a plan entry, or null.
  lyraEntry(a, hour) {
    if (!a || a.id !== COMPANION_ID || !this.can(a)) return null;
    // Step 5: an errand of her own to something old (the curious find more).
    const warn = this.god.warnings?.lyraEntry?.(a, hour);
    if (warn) return warn;
    const r = this.people.get(a.id);
    if (!r || !this.game.locations?.get?.(SHRINE_PLACE) || this.god.shrineless || this.god.seat) return null;
    const called = this.god.calls?.entryFor?.(a);
    if (called) return { from: 0, to: 24, activity: 'visit the old stones', at: SHRINE_PLACE, god: true, called: true };
    const day = this.game.clock?.day ?? 1;
    if (r.seekDay === day && hour >= 8 && hour < 11) return (this._lyraSeek ||= { from: 8, to: 11, activity: 'visit the old stones', at: SHRINE_PLACE, god: true });
    if (r.stance === 'follower' && hour >= PRAY_HOURS[0] && hour < PRAY_HOURS[1]) return (this._lyraGo ||= { from: PRAY_HOURS[0], to: PRAY_HOURS[1], activity: 'visit the old stones', at: SHRINE_PLACE, god: true });
    return null;
  }

  // Someone arrived at the shrine (the god's view sees them there).
  arrived(e) {
    const r0 = this.peek(e.id);
    // A passer-by who knows nothing (or chose against it) does not pray to the stones.
    if (!r0 || r0.faith <= 0 || r0.stance === 'refused' || r0.stance === 'lapsed') return false;
    const r = r0;
    const day = this.game.clock?.day ?? 1;
    if (r.prayedDay === day) return false;
    r.prayedDay = day;
    r.visits++;
    if (!r.looked) r.looked = true;
    if (r.seekDay === day) r.seekDay = 0;
    r.stayUntil = (this.game.clock?.t ?? 0) + STAY_HOURS * (DAY_SECONDS / 24);
    this.add(e, r.stance === 'follower' ? 2 : 4, 'visit');
    return true;
  }

  // The living only: the dead are no one's followers (tester, step 2).
  living(id) {
    const e = this.game.entities?.get?.(id);
    if (!e) return !this.game.entities?.get; // a bare test world with no entities: count it
    return !e.dead && !e.removed && !safe(() => this.game.murder?.isDead?.(id), false);
  }

  followers() {
    return [...this.people].filter(([id, r]) => r.stance === 'follower' && this.living(id)).map(([id]) => id);
  }

  believers() {
    return [...this.people].filter(([id, r]) => (r.stance === 'believer' || r.stance === 'follower') && this.living(id)).map(([id]) => id);
  }

  // A look that never makes a record (cards ask about anyone, children included).
  peek(id) {
    return this.people.get(id) || null;
  }

  poolBonus() {
    return this.followers().length * POOL_PER_FOLLOWER;
  }

  serialize() {
    return { people: [...this.people].map(([id, r]) => ({ id, ...r })), day: this.day };
  }

  deserialize(d) {
    this.people.clear();
    for (const r of d?.people || []) {
      if (!r?.id) continue;
      const e = this.game.entities?.get?.(r.id);
      if (e && isMinor(this.game, e)) continue; // never a child
      const { id, ...rest } = r;
      this.people.set(id, { ...this.of(id), ...rest, faith: clamp(Number(rest.faith) || 0, 0, 100), fear: clamp(Number(rest.fear) || 0, 0, 100) });
    }
    this.day = Number.isFinite(d?.day) ? d.day : null;
  }
}

export { safe as _safe };
