// Levels for people (god game, fix round 1; DESIGN §51.7). `god.prowess`.
//
// The author: "make me able to see levels and to give levels, and for the villagers to be able to
// level up"; "I don't think Hess can level up"; "they only get stronger by levels and the powers I
// give them". Every grown person has a level (1 up, no top) and experience. They earn it by
// fighting: blows that land on a foe, a raider or beast brought down, a great one killed (the most
// by far), a fight lived through. The god may grant levels (`grant`, might from its store). Each
// level is real strength in the body, shown on the card: more health, harder blows, a tougher hide.
// Children are never levelled for fighting (they never fight); a save from before has everyone at 1.
//
// Fight experience (item 6, `fx`): what each person has learned of each foe they fought: the
// wind-ups they have seen (`seen[kind]`), what hurt them (`hurt[kind]`), how many fights. The npc
// reads `dodgeChance(e, foe)` and `keepAway(e, foe)` (npc.js fightStep): a wind-up they have seen
// before, they may step out of; a foe that hurt them, they keep further from. Every fight teaches.
//
//   levelOf(e) / xpOf(e) / need(level)
//   gain(e, xp, why)             -> levels gained
//   grant(e, n = 1)              the god's gift of levels -> { ok, reason, cost }
//   apply(e)                     the level into the body (idempotent)
//   strength(e)                  how strong they are, for danger sense (level + gifts)
//   learn(e, foe, what)          'seen' (a wind-up) | 'hurt' | 'fight'
//   dodgeChance(e, foe)          0..0.6
//   serialize() / deserialize(d)

import { shortName } from './names.js';
import { isMinor } from '../core/people.js';
import { BOSSES } from '../bosses/defs.js';
import { scaleOf } from './powers.js';

// Fix round 2 (DESIGN §55.2): what a fighting weave at a share does over a fight, as a part of the
// whole power: its blow (scaleOf.dmg) over its wait between casts (scaleOf.gap), against 100%.
// 100%: 1; 75%: 0.37; 50%: 0.13; 25% and less: next to nothing (the great one's hide takes the first part of every blow, HIDE). (Measured: one at 50% lightning dealt about 0.13 of what one
// at 100% dealt, and never killed a great one at full health in any fight of the table.)
export const HIDE = 1; // a great one's hide takes about this much of every gift's blow (scaleOf.dmg units)
export function shareWorth(share) {
  const a = scaleOf(share);
  const full = scaleOf(100);
  const v = (Math.max(0, a.dmg - HIDE) / a.gap) / ((full.dmg - HIDE) / full.gap);
  return Math.max(0.01, Math.round(v * 1000) / 1000);
}

// A great one's hide against a power: its resist for the power's essence (lightning is storm;
// strength's blows are iron), 1 when it has none.
export function resistOf(bossId, p) {
  const r = bossId ? BOSSES[bossId]?.resist : null;
  if (!r || !p) return 1;
  const el = p.kind === 'weave' ? p.weave?.essences?.[0] : p.id === 'strength' ? 'iron' : null;
  const v = el ? r[el] : null;
  return Number.isFinite(v) ? v : 1;
}

export const XP = Object.freeze({ hit: 0.25, kill: 14, raider: 18, great: 90, fight: 6, survive: 25 });
export const PER_LEVEL = Object.freeze({ hp: 0.14, atk: 1.2, def: 0.5 }); // health x(1 + 0.14 a level), might +1.2, armour +0.5
export const GRANT_COST = 6; // might for each level the god grants, times the level reached
export const DODGE = Object.freeze({ seen: 0.09, cap: 0.6, perLevel: 0.012 });

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export function need(level) {
  return Math.round(60 * level + 20 * level * level);
}

export function foeKind(foe) {
  return String(foe?.bossId || foe?.species || foe?.id || 'foe');
}

export class Prowess {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.people = new Map(); // id -> { level, xp, applied: { hp, atk, def }, fx: { kind: { seen, hurt, fights } } }
    this._listening = false;
  }

  rec(id) {
    const k = typeof id === 'string' ? id : id?.id;
    if (!k) return null;
    let r = this.people.get(k);
    if (!r) {
      r = { level: 1, xp: 0, applied: null, fx: {} };
      this.people.set(k, r);
    }
    return r;
  }

  need(level) {
    return need(level);
  }

  levelOf(e) {
    const k = typeof e === 'string' ? e : e?.id;
    return this.people.get(k)?.level || 1;
  }

  xpOf(e) {
    const k = typeof e === 'string' ? e : e?.id;
    return this.people.get(k)?.xp || 0;
  }

  can(e) {
    return !!e && !e.removed && !e.dead && !e.species && !e.boss && !e.presence && !!(e.profile || e.id === 'lyra') && !isMinor(this.game, e);
  }

  gain(e, xp, why = 'fight') {
    if (!this.can(e) || !(xp > 0)) return 0;
    const r = this.rec(e.id);
    r.xp += xp;
    let up = 0;
    while (r.xp >= need(r.level)) {
      r.xp -= need(r.level);
      r.level++;
      up++;
    }
    if (up) {
      this.apply(e);
      this.game.bus?.emit?.('god_level_up', { id: e.id, level: r.level, why });
      safe(() => this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: e.id, text: `${shortName(e)} grew stronger: level ${r.level}.`, kind: 'level' }));
    }
    return up;
  }

  // The god lays levels on them (might, from its store): no limit but the might it has.
  grant(e, n = 1) {
    if (!this.can(e)) return { ok: false, reason: e && isMinor(this.game, e) ? 'child' : 'not_person' };
    if (this.god.ended) return { ok: false, reason: 'ended' };
    n = Math.max(1, Math.floor(Number(n) || 1));
    const r = this.rec(e.id);
    let cost = 0;
    for (let k = 1; k <= n; k++) cost += GRANT_COST * (r.level + k);
    const L = this.god.levels;
    if (L && !L.canSpend?.(cost)) return { ok: false, reason: 'might', cost };
    L?.spend?.(cost);
    r.level += n;
    this.apply(e);
    this.game.bus?.emit?.('god_level_up', { id: e.id, level: r.level, why: 'god' });
    safe(() => this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: e.id, text: `You made ${shortName(e)} stronger: level ${r.level}.`, kind: 'level' }));
    return { ok: true, cost, level: r.level };
  }

  // The level (and what they carry from a great one: drops.js) into the body. Their own numbers
  // are kept once (`base`, saved), so a load or a second call never stacks anything.
  apply(e) {
    if (!e || e.removed || !this.can(e)) return;
    const r = this.rec(e.id);
    if (!r.base) {
      const old = r.applied || { hp: 0, atk: 0, def: 0 };
      r.base = { hp: (e.maxHp || 0) - old.hp, atk: (e.atk || 0) - old.atk, def: (e.def || 0) - old.def };
    }
    const lv = Math.max(1, r.level) - 1;
    const carry = safe(() => this.god.drops?.bonusOf?.(e), null) || { hp: 0, atk: 0, def: 0 };
    const add = { hp: Math.round(r.base.hp * PER_LEVEL.hp * lv) + (carry.hp || 0), atk: Math.round(PER_LEVEL.atk * lv * 10) / 10 + (carry.atk || 0), def: Math.round(PER_LEVEL.def * lv * 10) / 10 + (carry.def || 0) };
    const was = r.applied || { hp: 0 };
    e.maxHp = r.base.hp + add.hp;
    e.atk = r.base.atk + add.atk;
    e.def = r.base.def + add.def;
    if (add.hp > was.hp) e.hp = Math.min(e.maxHp, (e.hp || 0) + (add.hp - was.hp));
    else e.hp = Math.min(e.hp || 0, e.maxHp);
    r.applied = add;
  }

  // How strong they are, for weighing a danger: their level and what the god put in them.
  // Fix round 2 (DESIGN §55.2): every gift counts; a fighting weave by what it really does at its
  // share (`shareWorth`: 50% lightning strikes about a fifth as hard as 100% over a fight, measured:
  // softer blows and a longer wait between them); against a named great one, each gift by that great
  // one's hide (`resistOf`: lightning hardly marks the Thundercrown), and what they have learned of
  // it before (fight experience) a little.
  strength(e, bossId = null, { hide = true } = {}) {
    if (!e) return 0;
    const gifts = this.god.giftsOf ? this.god.giftsOf(e) : [this.god.giftOf?.(e)].filter(Boolean);
    // Measured against the fight table (scripts/r18_fix1_fights.mjs; tester's fights): a level is
    // worth less than a gift that fights, and a healer or a ward holds a group up.
    const L = this.levelOf(e);
    let s = 0.5 * L + 0.01 * L * L; // health and might both grow with a level, so its worth grows too
    s += safe(() => this.god.drops?.relicPower?.(e), 0) || 0; // a relic holds a little of the god
    for (const g of gifts) {
      const p = this.god.powerOf?.(g.power);
      if (g.power === 'healing') s += (g.share / 100) * 4;
      else if (g.power === 'ward') s += (g.share / 100) * 3.5;
      else if (p?.fights) s += 5 * (p.kind === 'weave' ? shareWorth(g.share) : g.share / 100) * (hide ? resistOf(bossId, p) : 1);
      else s += (g.share / 100) * 1.5;
    }
    if (bossId) s *= 1 + this.knows(e, bossId);
    return Math.round(s * 10) / 10;
  }

  // How long they can stand in front of a great one (a lone fighter's measure, hunts.soloOdds):
  // 1 + their level's worth + what shields or mends them; fighting gifts do not hold them up.
  hold(e) {
    if (!e) return 0;
    const gifts = this.god.giftsOf ? this.god.giftsOf(e) : [this.god.giftOf?.(e)].filter(Boolean);
    const L = this.levelOf(e);
    let n = 1 + 0.5 * L + 0.01 * L * L + (safe(() => this.god.drops?.relicPower?.(e), 0) || 0);
    for (const g of gifts) {
      if (g.power === 'healing') n += (g.share / 100) * 4;
      else if (g.power === 'ward') n += (g.share / 100) * 3.5;
    }
    return Math.round(n * 100) / 100;
  }

  // What they have learned of a great one before (fights, wind-ups seen): 0..0.15.
  knows(e, bossId) {
    const f = this.fxOf(e, { bossId });
    return Math.min(0.15, 0.015 * ((f.seen || 0) + 2 * (f.fights || 0)));
  }

  // How hard they can strike it, in whole fighting gifts (a great one must fall before the fight
  // wears out: hunts.PUNCH). A level adds a little to their own blows.
  punch(e, bossId = null) {
    if (!e) return 0;
    const gifts = this.god.giftsOf ? this.god.giftsOf(e) : [this.god.giftOf?.(e)].filter(Boolean);
    let n = 0.01 * this.levelOf(e);
    for (const g of gifts) {
      const p = this.god.powerOf?.(g.power);
      if (!p?.fights) continue;
      n += (p.kind === 'weave' ? shareWorth(g.share) : (0.6 * g.share) / 100) * resistOf(bossId, p);
    }
    return Math.round(n * 100) / 100;
  }

  // ---------------------------------------------------------------- what a fight teaches

  learn(e, foe, what) {
    if (!this.can(e) || !foe) return;
    const r = this.rec(e.id);
    const k = foeKind(foe);
    const f = r.fx[k] || (r.fx[k] = { seen: 0, hurt: 0, fights: 0 });
    if (what === 'seen') f.seen = Math.min(20, f.seen + 1);
    else if (what === 'hurt') f.hurt = Math.min(20, f.hurt + 1);
    else if (what === 'fight') f.fights++;
  }

  fxOf(e, foe) {
    const r = this.people.get(typeof e === 'string' ? e : e?.id);
    return r?.fx?.[foeKind(foe)] || { seen: 0, hurt: 0, fights: 0 };
  }

  // A wind-up they have seen before, they may step out of (more as they see more, and rise).
  dodgeChance(e, foe) {
    const f = this.fxOf(e, foe);
    const all = Object.values(this.people.get(e?.id)?.fx || {}).reduce((n, x) => n + x.seen, 0);
    return Math.min(DODGE.cap, DODGE.seen * f.seen + 0.02 * Math.min(10, all) + DODGE.perLevel * (this.levelOf(e) - 1));
  }

  // A foe that has hurt them, they keep further from (px more than they would).
  keepAway(e, foe) {
    return Math.min(40, this.fxOf(e, foe).hurt * 6);
  }

  // ---------------------------------------------------------------- listening

  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    bus?.on?.('damage', (ev) => safe(() => this.onDamage(ev)));
    bus?.on?.('death', (ev) => safe(() => this.onDeath(ev)));
  }

  onDamage(ev) {
    if (!ev || !(ev.amount > 0)) return;
    const s = ev.source;
    const who = s && (s.type === 'projectile' ? s.owner : s.caster || s.owner || s);
    const t = ev.target;
    if (who && t && who !== t && this.can(who) && (t.species || t.boss || t.raider)) {
      this.gain(who, Math.min(8, ev.amount * XP.hit), 'fight');
      if (!this._fought) this._fought = new WeakMap();
      const seen = this._fought.get(who) || new Set();
      if (!seen.has(t)) {
        seen.add(t);
        this._fought.set(who, seen);
        this.learn(who, t, 'fight');
        this.gain(who, XP.fight, 'fight');
      }
    }
    // Hurt by a foe: they remember what did it (and, if it was a wind-up's blow, they saw it).
    if (t && this.can(t) && who && (who.species || who.boss || who.raider)) {
      this.learn(t, who, 'hurt');
      if (who.boss && who.move) this.learn(t, who, 'seen');
    }
  }

  onDeath(ev) {
    const dead = ev?.entity;
    const k = ev?.killer;
    const who = k && (k.type === 'projectile' ? k.owner : k);
    if (!dead || dead.boss || !who || !this.can(who)) return;
    if (dead.species || dead.raider) this.gain(who, dead.raider ? XP.raider : XP.kill, 'kill');
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return [...this.people].map(([id, r]) => ({ id, level: r.level, xp: Math.round(r.xp * 10) / 10, fx: r.fx, base: r.base || null }));
  }

  deserialize(d) {
    this.people.clear();
    for (const r of Array.isArray(d) ? d : []) {
      if (!r?.id) continue;
      const e = this.game.entities?.get?.(r.id);
      if (e && isMinor(this.game, e)) continue;
      const fx = {};
      for (const [k, v] of Object.entries(r.fx || {})) fx[k] = { seen: Number(v?.seen) || 0, hurt: Number(v?.hurt) || 0, fights: Number(v?.fights) || 0 };
      const b = r.base && Number(r.base.hp) > 0 ? { hp: Number(r.base.hp), atk: Number(r.base.atk) || 0, def: Number(r.base.def) || 0 } : null;
      this.people.set(r.id, { level: Math.max(1, Math.floor(Number(r.level) || 1)), xp: Math.max(0, Number(r.xp) || 0), applied: null, fx, base: b });
    }
  }

  afterBegin() {
    // A load: the body's numbers come back from their own base, then the level on top.
    for (const [id, r] of this.people) {
      const e = this.game.entities?.get?.(id);
      if (!e) continue;
      const hp = e.hp;
      if (r.base) {
        e.maxHp = r.base.hp;
        e.atk = r.base.atk;
        e.def = r.base.def;
        r.applied = { hp: 0, atk: 0, def: 0 };
      }
      this.apply(e);
      if (Number.isFinite(hp)) e.hp = Math.min(e.maxHp, hp); // a load heals nobody
    }
  }
}
