// The god game (step 1; DESIGN §43). `game.god`.
//
// The player is no longer a body. They are an old, forgotten power waking under a ruined
// shrine in Whisperwood (docs/LORE.md §10), who looks down on the land and acts only through
// the people it empowers. This module holds the god's state and its rules:
//
//   active                    true in a god game (a new game; an old save stays the stranger's)
//   pool                      how much power the god has to give, in percent of one whole power
//   given()                   how much of it is out in people now
//   gifts                     Map person id -> { power, share, since }
//   canEmpower(e)             -> { ok, reason }: an adult person, alive, here (never a child)
//   give(e, powerId, share)   -> { ok, reason }: a new gift, or the same power raised or lowered
//   take(e, toShare = 0)      -> { ok, reason }: take back part (down to a smaller share) or all
//   giftOf(e)                 the gift a person holds, or null
//   speed / paused            the world's pace: x1, x2, x4, or paused (stepsPerFrame)
//   begin({ loaded })         the presence takes its seat; Lyra lives her own life
//   update(dt)                one world step: gifts at work, the night's raids
//   serialize() / deserialize(d)
//
// The god's presence: game.player still exists (hundreds of systems read it), but in a god
// game it is no body at all. It sits at the shrine, hidden, never drawn, never harmed, never a
// target, never anyone's companion, and does nothing (presence.js). What the world needs a
// point of view for (which creatures sleep, who may be moved off-screen, where things spawn)
// follows the god's eye instead (focus.js).

import { POWERS, POOL_START, isShare, fits, bodyEffect } from './powers.js';
import { shortName } from './names.js';
import { COMPANION_ID } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { GodCamera } from './god_camera.js';
import { makePresence } from './presence.js';
import { placeShrine } from './shrine.js';
import { GiftUse } from './use.js';
import { Raids } from './raids.js';
import { react } from './reactions.js';
import { Faith, POOL_MAX } from './faith.js';
import { Dreams } from './dreams.js';
import { atShrine, prayerFor } from './talk.js';
import { installGodGossip, credit } from './gossip.js';

export const SPEEDS = Object.freeze([1, 2, 4]);

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export { shortName } from './names.js';

export function isPerson(e) {
  return !!e && e.type === 'actor' && (e.id === COMPANION_ID || !!e.profile) && !e.species && !e.boss && !e.presence;
}

export class God {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.pool = POOL_START;
    this.gifts = new Map();
    this.speed = 1;
    this.paused = false;
    this.log = []; // what happened with gifts: { t, day, id, text, kind }
    this.thoughts = new Map(); // person id -> the last thing they thought about a gift
    this.cam = new GodCamera(game);
    this.use = new GiftUse(this);
    this.raids = new Raids(this);
    this.shrine = null;
    this.openingSeen = false;
    // Step 2 (DESIGN §44): faith and followers, dreams, words and prayers at the shrine.
    this.basePool = POOL_START;
    this.faith = new Faith(this);
    this.dreams = new Dreams(this);
    this.talks = []; // { id, from: 'god'|'them', text, thought?, by?, t }
    this.prayers = []; // { id, text, day, t }
    this._t = 0;
  }

  // The pool: what the god woke with, and five more for each follower (step 2), to POOL_MAX.
  recountPool() {
    this.pool = Math.min(POOL_MAX, this.basePool + this.faith.poolBonus());
    this.game.bus?.emit('god_pool', { pool: this.pool });
    return this.pool;
  }

  // Faith hears of what happens (once, at begin).
  _listen() {
    if (this._listening) return;
    this._listening = true;
    const g = this.game;
    installGodGossip(this); // the god in the village's talk (DESIGN §44.8)
    if (this._creditedLoaded) Object.assign(this._gossip.credited, this._creditedLoaded);
    g.bus?.on('god_told', (p) => {
      const to = g.entities.get(p?.to);
      if (to) this.faith.onTold(to);
    });
    g.bus?.on('god_gift_used', (p) => {
      const by = g.entities.get(p?.id);
      if (by) this.faith.onSeen(by.x, by.y, by);
    });
  }

  // ---------------------------------------------------------------- start

  begin({ loaded = false } = {}) {
    const g = this.game;
    this.active = true;
    g.flags.god_game = true;
    this._listen();
    makePresence(g);
    this.shrine = placeShrine(g);
    // The presence sits where it woke.
    if (g.player && this.shrine) {
      g.player.x = this.shrine.x;
      g.player.y = this.shrine.y + 4;
    }
    // Nobody walks with a god. Lyra lives her own life and has never met you.
    safe(() => g.party?.release?.('god', { quiet: true }));
    const L = g.lyra;
    const au = L?.mind?.autonomy;
    if (au && au.companionship !== 'apart' && au.companionship !== 'gone') safe(() => au.setCompanionship('apart', 'She lives her own life in Hearthvale.', { apartReason: 'own_life', silent: true }));
    g.camera.follow(null);
    for (const [id] of this.gifts) this._apply(g.entities.get(id));
    this.cam.start(loaded ? null : this.shrine);
    g.bus?.emit('god_begin', { loaded });
  }

  // ---------------------------------------------------------------- rules

  given() {
    let n = 0;
    for (const g of this.gifts.values()) n += g.share;
    return n;
  }

  left() {
    return Math.max(0, this.pool - this.given());
  }

  people() {
    return (this.game.entities?.all?.() || []).filter((e) => isPerson(e) && !e.removed);
  }

  giftOf(e) {
    const id = typeof e === 'string' ? e : e?.id;
    return (id && this.gifts.get(id)) || null;
  }

  canEmpower(e) {
    const g = this.game;
    if (!e || e.removed) return { ok: false, reason: 'nobody' };
    if (e === g.player || e.presence) return { ok: false, reason: 'self' };
    if (!isPerson(e)) return { ok: false, reason: 'not_person' };
    if (isMinor(g, e)) return { ok: false, reason: 'child' };
    // Down is not dead (they may yet be carried to Mira): a gift may still be laid on them.
    if (e.dead || safe(() => this.game.murder?.isDead?.(e.id), false)) return { ok: false, reason: 'dead' };
    return { ok: true };
  }

  give(e, powerId, share) {
    const can = this.canEmpower(e);
    if (!can.ok) return can;
    if (!POWERS[powerId]) return { ok: false, reason: 'no_power' };
    share = Number(share);
    if (!isShare(share)) return { ok: false, reason: 'bad_share' };
    const had = this.gifts.get(e.id) || null;
    // One gift a person this step: a different power replaces the old one.
    const current = had ? had.share : 0;
    if (!fits(this.pool, this.given(), share, current)) return { ok: false, reason: 'pool' };
    if (had && had.power === powerId && had.share === share) return { ok: false, reason: 'same' };
    if (had) this._unapply(e);
    const rec = { power: powerId, share, since: this.game.clock?.day ?? 1 };
    this.gifts.set(e.id, rec);
    this._apply(e);
    const kind = !had ? 'give' : had.power !== powerId ? 'change' : share > had.share ? 'grow' : 'shrink';
    this.note(e, kind, rec, had);
    this.faith.onGift(e, kind, share);
    react(this.game, e, { kind, power: powerId, share, was: had?.share || 0 });
    this.game.bus?.emit('god_gift', { id: e.id, power: powerId, share, kind });
    return { ok: true, kind };
  }

  // Take back part of a gift (down to a smaller share) or all of it (toShare 0).
  take(e, toShare = 0) {
    const had = this.giftOf(e);
    if (!had) return { ok: false, reason: 'none' };
    toShare = Number(toShare) || 0;
    if (toShare && (!isShare(toShare) || toShare >= had.share)) return { ok: false, reason: 'bad_share' };
    this._unapply(e);
    const kind = toShare ? 'take_part' : 'take_all';
    if (toShare) {
      this.gifts.set(e.id, { ...had, share: toShare });
      this._apply(e);
    } else this.gifts.delete(e.id);
    this.note(e, kind, { power: had.power, share: toShare }, had);
    this.faith.onGift(e, kind, toShare);
    react(this.game, e, { kind, power: had.power, share: toShare, was: had.share });
    this.game.bus?.emit('god_take', { id: e.id, power: had.power, share: toShare, was: had.share });
    return { ok: true, kind };
  }

  note(e, kind, rec, had, own = null) {
    const p = POWERS[rec?.power] || POWERS[had?.power];
    const name = shortName(e);
    const what = p?.name || 'power';
    const text = own ||
      (kind === 'give' ? `You gave ${name} ${what} (${rec.share}%).`
      : kind === 'change' ? `You took ${name}'s ${POWERS[had.power]?.name || 'gift'} and gave ${what} (${rec.share}%).`
      : kind === 'grow' ? `You gave ${name} more ${what}: ${had.share}% → ${rec.share}%.`
      : kind === 'shrink' || kind === 'take_part' ? `You took part of ${name}'s ${what} back: ${had.share}% → ${rec.share}%.`
      : `You took all of ${name}'s ${what} back.`);
    this.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: e.id, text, kind });
    if (this.log.length > 60) this.log.shift();
    // One notice at a time: quick changes in a row say only the last (the log keeps them all).
    const now = Date.now();
    clearTimeout(this._toastTimer);
    const say = () => {
      this._toastAt = Date.now();
      safe(() => this.game.ui?.toast?.(text, kind.startsWith('take') || kind === 'refuse' ? 'warn' : 'good'));
    };
    if (now - (this._toastAt || 0) > 1500) say();
    else this._toastTimer = setTimeout(say, 900);
  }

  // What a gift does to the body while it is held (speed); weaves are cast by use.js.
  _apply(e) {
    const rec = e && this.gifts.get(e.id);
    if (!rec) return;
    e.gift = rec;
    if (rec.power === 'speed') {
      const S = this.game.stats;
      if (S?.isManaged?.(e)) {
        // Lyra's pace is the stat pipeline's (it rewrites speed): the gift is a source there.
        this._speedSource();
        S.refresh(e);
      } else {
        if (!Number.isFinite(e._godBaseSpeed)) e._godBaseSpeed = e.speed;
        e.speed = e._godBaseSpeed * bodyEffect('speed', rec.share).speedMul;
      }
    }
  }

  _speedSource() {
    const S = this.game.stats;
    if (!S?.addSource || this._speedSrc) return;
    this._speedSrc = true;
    S.addSource('god_gift', 'A gift', (a) => {
      const r = a?.gift;
      if (!r || r.power !== 'speed' || !this.active) return null;
      return { add: {}, pct: { speed: bodyEffect('speed', r.share).speedMul - 1 } };
    }, 60);
  }

  _unapply(e) {
    if (!e) return;
    if (e.gift?.power === 'speed' && this.game.stats?.isManaged?.(e)) {
      e.gift = null;
      this.game.stats.refresh(e);
    }
    if (Number.isFinite(e._godBaseSpeed)) {
      e.speed = e._godBaseSpeed;
      e._godBaseSpeed = undefined;
    }
    e.gift = null;
    e.magicPower = undefined;
  }

  // ---------------------------------------------------------------- time

  setSpeed(s) {
    if (SPEEDS.includes(s)) {
      this.speed = s;
      this.paused = false;
    }
    this.game.bus?.emit('god_time', { speed: this.speed, paused: this.paused });
  }

  togglePause() {
    this.paused = !this.paused;
    this.game.bus?.emit('god_time', { speed: this.speed, paused: this.paused });
  }

  stepsPerFrame() {
    return this.paused ? 0 : this.speed;
  }

  // One world step (called once per world step, so x4 runs it four times).
  update(dt) {
    if (!this.active) return;
    const g = this.game;
    // People who died or left lose their gift back to the pool (and the view hears of it).
    for (const [id, rec] of this.gifts) {
      const e = g.entities.get(id);
      if (!e || e.removed || e.dead) {
        this.gifts.delete(id);
        if (e) this._unapply(e);
        this.log.push({ t: g.clock?.t ?? 0, day: g.clock?.day ?? 1, id, text: `${e ? shortName(e) : id} is gone; your ${POWERS[rec.power]?.name || 'power'} came back to you.`, kind: 'lost' });
        g.bus?.emit('god_take', { id, power: rec.power, share: 0, was: rec.share, lost: true });
      }
    }
    this.use.update(dt);
    this.raids.update(dt);
    this.faith.update(dt);
    this.dreams.update(dt);
    // Who stands at the shrine: once a day each, they pray aloud, and the god hears.
    this._t += dt;
    if (this._t >= 1) {
      this._t = 0;
      // News of the god spreads in the village's talk; hearing it moves faith.
      safe(() => credit(this));
      // The dead drop out of the followers: the pool follows (tester, step 2).
      const fol = this.faith.followers().length;
      if (fol !== this._folCount) {
        this._folCount = fol;
        this.recountPool();
      }
      for (const e of this.people()) {
        if (e.state === 'sleep' || e.dead || e.downed || e.state === 'downed' || !this.faith.can(e) || !atShrine(g, e)) continue;
        if (!this.faith.arrived(e)) continue;
        const text = prayerFor(g, e);
        safe(() => (typeof e.say === 'function' ? e.say(text, { kind: 'whisper' }) : e.behavior?.say?.(text, { force: true })));
        this.prayers.push({ id: e.id, text, day: g.clock?.day ?? 1, t: g.clock?.t ?? 0 });
        if (this.prayers.length > 30) this.prayers.shift();
        g.bus?.emit('god_prayer', { id: e.id, text });
      }
    }
    // The presence keeps its seat.
    const p = g.player;
    if (p && this.shrine) {
      p.x = this.shrine.x;
      p.y = this.shrine.y + 4;
    }
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return {
      v: 1,
      pool: this.pool,
      gifts: [...this.gifts].map(([id, r]) => ({ id, power: r.power, share: r.share, since: r.since })),
      speed: this.speed,
      log: this.log.slice(-30),
      openingSeen: this.openingSeen,
      cam: this.cam.serialize(),
      raids: this.raids.serialize(),
      basePool: this.basePool,
      faith: this.faith.serialize(),
      dreams: this.dreams.serialize(),
      talks: this.talks.slice(-40),
      prayers: this.prayers.slice(-20),
      heard: this._gossip ? Object.keys(this._gossip.credited).slice(-400) : [],
    };
  }

  deserialize(d) {
    if (!d) return;
    this.basePool = Number.isFinite(d.basePool) ? d.basePool : Number.isFinite(d.pool) ? Math.min(d.pool, POOL_START) : POOL_START;
    this.faith.deserialize(d.faith);
    this.dreams.deserialize(d.dreams);
    this.talks = Array.isArray(d.talks) ? d.talks.slice(-40) : [];
    this.prayers = Array.isArray(d.prayers) ? d.prayers.slice(-20) : [];
    this._creditedLoaded = Object.fromEntries((Array.isArray(d.heard) ? d.heard : []).map((k) => [k, 1]));
    if (this._gossip) Object.assign(this._gossip.credited, this._creditedLoaded);
    this.recountPool();
    this.gifts.clear();
    for (const r of d.gifts || []) {
      if (!r?.id || !POWERS[r.power] || !isShare(r.share)) continue;
      const e = this.game.entities?.get?.(r.id);
      if (e && isMinor(this.game, e)) continue; // never a child, whatever a save says
      this.gifts.set(r.id, { power: r.power, share: r.share, since: r.since ?? 1 });
    }
    // A save never holds more than the pool.
    while (this.given() > this.pool && this.gifts.size) this.gifts.delete([...this.gifts.keys()].pop());
    this.speed = SPEEDS.includes(d.speed) ? d.speed : 1;
    this.log = Array.isArray(d.log) ? d.log.slice(-30) : [];
    this.openingSeen = !!d.openingSeen;
    this.cam.deserialize(d.cam);
    this.raids.deserialize(d.raids);
  }
}
