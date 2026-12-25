// The great ones live in their own ground (god game, fix round 1; DESIGN §51.1). `god.great`.
//
// The author: "I want every single boss to be able to move around freely in their own zone, and
// there wouldn't be a place where they go and then teleport back to their base"; "people should be
// able to kill him even if I don't send them"; "when they get back, their health doesn't get full
// to the maximum."
//
// In a god game the bosses' manager no longer starts and resets one fight at a time. Each great one
// is always out in its zone (its lair, a little wider than the stranger's arena):
//   - roaming: it walks from point to point inside the zone, rests, walks on; outside the zone (a
//     chase carried it out) it walks back. Never a jump home.
//   - fighting: anyone who comes into the zone as its foe (a grown person, however they came: sent,
//     on their own, a raid, a wander), or strikes it, starts a fight. Its own brain fights whoever
//     stands in its ground (kit.pickFoe). Several great ones may fight at once.
//   - calm again: no foe within its reach for CALM_SECONDS, it stops and roams again where it is,
//     keeping every wound. Out of a fight it mends MEND_PER_HOUR of its health a game hour, the
//     same for all eight. Nothing ever sets it back to full.
//   - the fallen: someone down in its ground with no friend standing near for DOWN_GRACE seconds
//     dies of it (the same rule for a hunter and for someone who came alone). Never a child: a
//     great one does not take a child for a foe.
//   - who fought it: every grown person whose blow landed on it in the fight; when it falls they
//     all have the kill (hunts.credit), whether the god sent them or not.
//
//   install()              at begin: zones, the roamers, the hooks
//   zoneOf(id)             { x, y, r }
//   engage(b, foe)         a fight starts now (no heal, no reset)
//   calm(b)                the fight is over; it roams again where it stands
//   fightersOf(id)         ids of the grown who struck it in this fight
//   update(dt)             each world step
//
// Bus: god_great_fight { id, by }, god_great_calm { id, hp }, god_great_dead { id, boss }.

import { BOSSES } from '../bosses/defs.js';
import { DAY_SECONDS, TILE } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { hostileTo, alive } from '../entities/creature_util.js';
import { steerTo, stop, arenaPoint, clearMarkers } from '../bosses/kit.js';
import { clearHazards } from '../bosses/hazards.js';
import { powerOf } from './powers.js';
import { shareWorth } from './prowess.js';

export const CALM_SECONDS = 6; // no foe within reach this long: the fight is over
export const MEND_PER_HOUR = 0.01; // share of its health mended each game hour out of a fight
export const DOWN_GRACE = 6; // s a fallen person lies in its ground before it ends them
// What the god's power is worth against a great one (§59.5; measured: scripts/r18_fix1_fights.mjs).
// `perLevel`: a greater one shrugs off more of it (its own level over Varek's 5).
export const COMPANY = { deal: 3, fade: 0.45, dealMax: 4, take: 4, takeMin: 0.09, perLevel: 0.11 };
export function companyWorth(bossId, all, fights) {
  const k = Math.max(0.4, 1 - COMPANY.perLevel * ((BOSSES[bossId]?.level || 5) - 5));
  const deals = fights > 0 ? Math.max(1, Math.min(COMPANY.dealMax, COMPANY.deal * fights ** -COMPANY.fade) * k) : 1;
  return { deals, takes: Math.max(COMPANY.takeMin, 1 / (1 + COMPANY.take * k * k * all)) };
}
export const HUNTER_EDGE = Object.freeze({ deal: 2, take: 0.4 }); // the hunter against any beast (not a great one)
export const RAID_EDGE = { deal: 0.8, take: 2 }; // by the shares one of them carries
export const ROAM_PACE = 0.4; // of its speed, walking its ground
export const REACH = 72; // px past the zone it still chases a foe (kit.pickFoe)
// How much wider than the stranger's arena each one's ground is (its lair and the land about it).
// The Lake's Hum keeps to its water and the Bone Warden to its crypt.
export const ZONE_MUL = { varek: 1.35, greyjaw: 1.6, mother_of_slimes: 1.5, lakes_hum: 1, bone_warden: 1, hollow_stag: 1.4, storm_echo: 1.4, iron_shepherd: 1.4 };

const HOUR = DAY_SECONDS / 24;

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

const isPersonish = (e) => !!e && e.type === 'actor' && !e.species && !e.boss && !e.presence && !!(e.profile || e.id === 'lyra');
const down = (e) => !!e && !e.dead && !e.removed && (e.downed || e.mode === 'downed' || e.state === 'downed');
const standing = (e) => !!e && !e.removed && !e.dead && alive(e) && !down(e);

export class GreatOnes {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.zones = {}; // id -> { x, y, r, home }
    this.fighters = {}; // id -> Set of person ids who struck it in this fight
    this.downAt = {}; // person id -> clock t when they fell in a great one's ground
    this.scanT = 0;
    this._hooked = false;
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }

  bosses() {
    const B = this.game.bosses;
    return B ? [...B.list.values()].filter((b) => b && !b.removed && b.mode !== 'gone' && !B.isDefeated?.(b.bossId)) : [];
  }

  zoneOf(id) {
    return this.zones[id] || null;
  }

  // At begin (and after a load): each great one's ground, its roamer, the hooks.
  install() {
    const B = this.game.bosses;
    if (!B) return;
    for (const b of B.list.values()) {
      if (!b || b.removed) continue;
      const a = B.arenas?.[b.bossId] || b.arena;
      if (!a) continue;
      if (!this.zones[b.bossId]) {
        const r = Math.round((a.baseR || a.r) * (ZONE_MUL[b.bossId] ?? 1.3));
        const z = { x: a.x, y: a.y, r, home: a.home || { x: a.x, y: a.y } };
        // Its own ground holds where it lies (the Lake's Hum sits off its arena's middle).
        const off = Math.hypot(b.x - z.x, b.y - z.y);
        if (off > z.r * 0.8) z.r = Math.round(off / 0.8);
        this.zones[b.bossId] = z;
        // The brain fights in this ground: its arena is the zone now (the hunt's edge too).
        a.baseR = a.baseR || a.r;
        a.r = r;
        b.arena = a;
      }
      // A save's wounds and place (fix round 1, tester: wounds were lost on a load).
      const was = this._loaded?.[b.bossId];
      if (was && b.mode !== 'gone') {
        if (Number.isFinite(was.hp) && was.hp > 0) b.hp = Math.min(b.maxHp, was.hp);
        const zz = this.zones[b.bossId];
        if (Number.isFinite(was.x) && Number.isFinite(was.y) && zz && Math.hypot(was.x - zz.x, was.y - zz.y) <= zz.r) {
          b.x = was.x;
          b.y = was.y;
        }
        delete this._loaded[b.bossId];
      }
      b.roamer = (bb, dt) => this.roam(bb, dt);
      b.foeOk = (e) => this.foeOk(b, e);
      b.godGreat = true;
    }
    if (this._hooked) return;
    this._hooked = true;
    this.game.bus?.on?.('damage', (ev) => safe(() => this.onDamage(ev)));
    this.game.bus?.on?.('boss_defeated', (p) => safe(() => this.onDefeated(p)));
  }

  // A foe it may fight: a grown person (never a child, never the presence), alive; or anyone who
  // is fighting it right now.
  foeOk(b, e) {
    if (!e || e.presence) return false;
    if (isPersonish(e) && isMinor(this.game, e)) return false;
    if (isPersonish(e)) return !this.stray(b, e);
    return e.fightTarget === b; // a beast set on it (nothing else draws a great one out)
  }

  // Fix round 5 (§59.3): someone who only wandered in (no gift, not sent, not fighting it) is no foe:
  // they get out. Lyra, then everyone who ran to help her, died in the quarry on most first days.
  stray(b, e) {
    if (e.fightTarget === b || (b.struckAt?.[e.id] ?? -99) > this.now - 20) return false;
    return !this.god.giftOf?.(e) && !this.god.hunts?.huntOf?.(e);
  }

  // The god's power against a great one (DESIGN §59.5). Bodies alone are nothing to it: what tells is
  // how much of the god stands round it. The gifted of a company strike it harder, and its blows fall
  // softer on all of them, by the shares they carry together (more of it, less gained by each more).
  companyOf(b) {
    const now = this.now;
    const c = b._godCompany;
    if (c && now - c.at < 0.5 && now >= c.at) return c;
    let all = 0;
    let fights = 0;
    const reach = (this.zones[b.bossId]?.r || 160) + 160;
    for (const e of this.god.people()) {
      if (e.dead || e.downed || Math.hypot(e.x - b.x, e.y - b.y) > reach) continue;
      for (const x of this.god.giftsOf?.(e) || []) {
        all += x.share / 100;
        if (powerOf(x.power)?.fights) fights += x.share / 100;
      }
    }
    return (b._godCompany = { at: now, all, fights, ...companyWorth(b.bossId, all, fights) });
  }

  powerMul(src, tgt) {
    const b = src?.boss ? src : tgt?.boss ? tgt : null;
    if (!b) {
      // Against a raider, the great part of a gift someone carries hits harder and hurts less (§59.2).
      const r = src?.raider ? src : tgt?.raider ? tgt : null;
      // The village's hunter knows the beasts of the wood (§59.1): the wolves of the deep wood had
      // her in the sickbed by nine every morning.
      if (src?.profile?.hunter && tgt?.species) return HUNTER_EDGE.deal;
      if (tgt?.profile?.hunter && src?.species) return HUNTER_EDGE.take;
      const q = r === src ? tgt : src;
      if (!r || !isPersonish(q)) return 1;
      const s = Math.min(1, (this.god.giftsOf?.(q) || []).reduce((n, x) => n + shareWorth(x.share), 0));
      return q === src ? 1 + RAID_EDGE.deal * s : 1 / (1 + RAID_EDGE.take * s);
    }
    const p = b === src ? tgt : src;
    if (!isPersonish(p)) return 1;
    const c = this.companyOf(b);
    if (!(c.all > 0)) return 1;
    if (p === src) return this.god.giftOf?.(p) ? c.deals : 1;
    return c.takes;
  }

  // The living great one whose ground holds this point, or null (Greyjaw's too, by day).
  groundAt(x, y, pad = 0) {
    for (const [id, z] of Object.entries(this.zones)) {
      if (this.game.bosses?.isDefeated?.(id)) continue;
      if (Math.hypot(x - z.x, y - z.y) <= z.r + pad) return id;
    }
    return null;
  }

  // A place whose heart is a great one's ground: nobody's day takes them there (the quarry).
  holds(loc) {
    const c = loc?.center;
    return c ? this.groundAt(c.x, c.y) : null;
  }

  // Grounds a walker keeps out of (world/pathfind.js), as circles: none for a hunter bound for one,
  // a beast, or a great one itself.
  avoidFor(a) {
    if (!isPersonish(a)) return null;
    const h = this.god.hunts?.huntOf?.(a);
    const out = [];
    for (const [id, z] of Object.entries(this.zones)) if (h?.boss !== id && !this.game.bosses?.isDefeated?.(id)) out.push(z);
    return out.length ? out : null;
  }

  onDamage(ev) {
    const t = ev?.target;
    if (!t || !t.boss || !t.godGreat || !(ev.amount > 0)) return;
    const s = ev.source;
    const who = s && (s.type === 'projectile' ? s.owner : s.caster || s.owner || s);
    if (!who || !isPersonish(who) || isMinor(this.game, who)) return;
    (this.fighters[t.bossId] = this.fighters[t.bossId] || new Set()).add(who.id);
    (t.struckAt = t.struckAt || {})[who.id] = this.now;
    if (t.mode === 'idle') this.engage(t, who);
  }

  fightersOf(id) {
    return [...(this.fighters[id] || [])];
  }

  // Struck while it roamed (Boss.hitMul asks): the fight starts and the blow lands.
  provoked(b, source) {
    if (!b || b.mode !== 'idle' || !b.godGreat) return false;
    const who = source?.type === 'projectile' ? source.owner : source;
    if (who && isPersonish(who) && isMinor(this.game, who)) return false;
    this.engage(b, who || null);
    return b.mode === 'fight';
  }

  // A fight starts now: no heal, no reset, wherever it stands.
  engage(b, foe = null) {
    if (!b || b.removed || b.mode === 'fight' || b.mode === 'defeat' || b.mode === 'gone') return false;
    if (BOSSES[b.bossId]?.night && b.mode === 'hidden') return false; // Greyjaw sleeps by day
    b.mode = 'fight';
    b.faction = b.baseFaction;
    b.calmT = 0;
    if (b.veiled && b.bossId !== 'lakes_hum') b.setVeiled(false);
    b.roamMem = null;
    if (foe && this.foeOk(b, foe)) b.target = foe;
    safe(() => b.brain?.start?.(b));
    this.fighters[b.bossId] = this.fighters[b.bossId] || new Set();
    this.game.bus?.emit?.('god_great_fight', { id: b.bossId, by: foe?.id || null });
    return true;
  }

  // The fight is over: it stops where it is and roams again, keeping its wounds.
  calm(b) {
    if (!b || b.mode !== 'fight') return;
    if (b.move) safe(() => b.endMove());
    clearMarkers(b);
    safe(() => clearHazards(this.game, b));
    safe(() => b.dropGuard?.());
    b.mode = 'idle';
    b.target = null;
    b.provokedBy = null;
    b.calmT = 0;
    b.telegraph = 0;
    b.roamMem = { wait: 2 + Math.random() * 2 };
    stop(b);
    safe(() => b.setAnim('idle', true));
    // The Lake's Hum sinks back into its water where it is.
    if (b.bossId === 'lakes_hum') safe(() => b.setVeiled(true));
    this.fighters[b.bossId] = new Set();
    this.game.bus?.emit?.('god_great_calm', { id: b.bossId, hp: b.hp });
  }

  // Walking its own ground (Boss.think, out of a fight).
  roam(b, dt) {
    const z = this.zones[b.bossId];
    // The Lake's Hum moves under its veil (it is never seen until it rises); the others hide still.
    if (!z || (b.veiled && b.bossId !== 'lakes_hum') || b.mode !== 'idle') {
      stop(b);
      return;
    }
    const m = b.roamMem || (b.roamMem = { wait: Math.random() * 3 });
    const fromC = Math.hypot(b.x - z.x, b.y - z.y);
    // Out of its ground (a chase carried it out): it walks back in, never a jump.
    if (fromC > z.r * 0.95) {
      m.to = m.to && Math.hypot(m.to.x - z.x, m.to.y - z.y) < z.r * 0.8 ? m.to : arenaPoint(b, z.x, z.y, 0, z.r * 0.5);
    }
    if (!m.to) {
      m.wait -= dt;
      stop(b);
      if (m.wait > 0) return;
      m.to = arenaPoint(b, z.x, z.y, z.r * 0.1, z.r * 0.85);
      m.since = 0;
      m.lastD = Infinity;
    }
    m.since = (m.since || 0) + dt;
    const d = Math.hypot(m.to.x - b.x, m.to.y - b.y);
    // Stuck (a wall, a tree): it gives up on that point and picks another.
    if (m.since > 8 || d < 6) {
      m.to = null;
      m.wait = 1.5 + Math.random() * 4;
      stop(b);
      return;
    }
    steerTo(b, m.to.x, m.to.y, ROAM_PACE);
  }

  update(dt) {
    const g = this.game;
    if (!g.bosses) return;
    const list = this.bosses();
    for (const b of list) {
      if (!b.roamer) this.install();
      // Out of a fight it mends a little each hour; in a fight, never.
      if (b.mode !== 'fight' && b.mode !== 'defeat' && b.hp < b.maxHp) b.hp = Math.min(b.maxHp, b.hp + (b.maxHp * MEND_PER_HOUR * dt) / HOUR);
    }
    this.scanT -= dt;
    if (this.scanT > 0) return;
    const step = 0.25 - this.scanT;
    this.scanT = 0.25;
    const people = (g.entities?.all?.() || []).filter((e) => isPersonish(e) && !e.removed && !e.dead);
    const now = this.now;
    for (const b of list) {
      const z = this.zones[b.bossId];
      if (!z) continue;
      if (b.mode === 'idle' && (!b.veiled || b.bossId === 'lakes_hum')) {
        // A foe in its ground: it fights.
        const foe = people.find((e) => standing(e) && this.foeOk(b, e) && (hostileTo(g, b, e) || e.fightTarget === b) && Math.hypot(e.x - z.x, e.y - z.y) <= z.r);
        if (foe) this.engage(b, foe);
      } else if (b.mode === 'fight') {
        // A foe in its ground, or one who struck it lately from just outside, keeps it fighting;
        // someone standing off at the edge who can neither reach it nor be reached does not.
        const any = people.some((e) => standing(e) && this.foeOk(b, e) && (hostileTo(g, b, e) || e.fightTarget === b) && (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + 24 || (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + REACH && now - (b.struckAt?.[e.id] ?? -99) < 12)));
        // A foe it felled still lies in its ground: it is not done with them.
        const prey = people.some((e) => down(e) && this.downAt[e.id] != null && Math.hypot(e.x - z.x, e.y - z.y) <= z.r + 40);
        b.calmT = any || prey ? 0 : (b.calmT || 0) + step;
        if (b.calmT >= CALM_SECONDS) this.calm(b);
      }
      // A child in its ground runs out of it, at once (never in a great one's fight: tester).
      for (const e of people) {
        // Fix round 2 (tester): a grown person who wandered in unsent, carrying none of the god's power
        // and not fighting it (Lyra on day 1, every game), gets out too, rather than dying there.
        const stray = !isMinor(g, e) && e.mode !== 'fight' && !this.god.giftOf?.(e) && !this.god.hunts?.huntOf?.(e) && !this.god.raids?.sides?.[e.id];
        if ((!isMinor(g, e) && !stray) || !standing(e) || e.mode === 'flee') continue;
        if (Math.hypot(e.x - z.x, e.y - z.y) > z.r + 40) continue;
        safe(() => e.startFlee?.(b, 8, 'flee', { quiet: true }));
      }
      // The fallen in its ground.
      for (const e of people) {
        if (!down(e)) continue;
        if (Math.hypot(e.x - z.x, e.y - z.y) > z.r + 40) continue;
        if (isMinor(g, e)) continue;
        // Fell in its fight: the count goes on even once it calms (it stays over its prey).
        if (b.mode !== 'fight' && this.downAt[e.id] == null) continue;
        const covered = people.some((o) => o !== e && standing(o) && !hostileTo(g, o, e) && o.mode === 'fight' && Math.hypot(o.x - e.x, o.y - e.y) < 120);
        if (covered) {
          delete this.downAt[e.id];
          continue;
        }
        this.downAt[e.id] = this.downAt[e.id] ?? now;
        if (now - this.downAt[e.id] >= DOWN_GRACE) {
          delete this.downAt[e.id];
          this.fallen(b, e);
        }
      }
    }
  }

  // Someone down in its ground with nobody to cover them: it ends them (the village's own death).
  fallen(b, e) {
    const H = this.god.hunts;
    const h = H?.huntOf?.(e);
    // Fix round 2: someone only asked to come along (on their way) is not in the hunt yet.
    if (h && h.members.includes(e.id)) return H.die(h, e);
    H?.dieAlone?.(e, b.bossId);
    this.game.bus?.emit?.('god_great_dead', { id: e.id, boss: b.bossId });
  }

  onDefeated(p) {
    const id = p?.id;
    if (!id || !this.fighters[id]) return;
    const ids = this.fightersOf(id);
    safe(() => this.god.hunts?.creditAll?.(id, ids));
    delete this.fighters[id];
  }

  serialize() {
    const out = {};
    for (const b of this.bosses()) out[b.bossId] = { hp: Math.round(b.hp), x: Math.round(b.x), y: Math.round(b.y) };
    return { bosses: out };
  }

  deserialize(d) {
    this._loaded = d?.bosses && typeof d.bosses === 'object' ? { ...d.bosses } : null;
  }

  // Tests and checks: walk it to a point at once is never done; this only says where it is.
  where(id) {
    const b = this.game.bosses?.get?.(id);
    const z = this.zones[id];
    if (!b || !z) return null;
    return { x: b.x, y: b.y, mode: b.mode, hp: b.hp, maxHp: b.maxHp, inZone: Math.hypot(b.x - z.x, b.y - z.y) <= z.r + REACH };
  }
}

export { TILE };
