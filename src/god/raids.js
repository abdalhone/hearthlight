// Foes that come at night (god game, step 1; DESIGN §43.5). So that the god can watch a gift
// at work, a small pack of foes comes out of the dark toward the village once or twice a
// night: wolves most nights, now and then slimes up from the lake or a skeleton from the
// ruins. They come for someone awake: first anyone the god has empowered, else whoever keeps
// the night (the watch on patrol). Raiders may walk into the village (creature_ai reads
// `raider`); at dawn those still alive slink off when nobody is looking.
//
//   Raids.update(dt)   once per world step
//   Raids.raid(opts)   start one now (tests, the browser check): -> { ok, pack, target }

import { TILE } from '../core/constants.js';
import { spawnCreature } from '../entities/monsters.js';
import { setAI } from '../entities/creature_ai.js';
import { alive } from '../entities/creature_util.js';

const RAID_HOURS = [21, 1.5]; // when a night's raids come (game hours)

// Step 4 (DESIGN §46.5): the great raids. A few times a week, more with the god's level and the
// village's fear, a raid comes out of a great one's land (bandits from the hills, things from the
// ruins, slimes from the quarry pools, the packs from the deep wood), by day or by night, with a
// warning first (a horn, a dog, a watchman's shout) and a fight the whole village sees. It goes
// for something (the Kettle's stores, the fields, the hens); if nobody stands, it takes it.
export const RAID_LANDS = Object.freeze({
  varek: { name: 'bandits from the hills', species: ['bandit', 'bandit', 'bandit_archer'], from: [138, 22], prize: 'ember_kettle', takes: 'food', warn: 'horn', warnText: 'A horn on the north-east road! Bandits from the hills!' },
  bone_warden: { name: 'the dead from the ruins', species: ['skeleton'], from: [25, 97], prize: 'farmhouse', takes: 'wound', warn: 'shout', warnText: 'The watch is shouting: bones walking up from the ruins!' },
  mother_of_slimes: { name: 'slimes from the quarry pools', species: ['slime'], from: [17, 16], prize: 'reed_farm', takes: 'crops', warn: 'dog', warnText: "A dog won't stop barking at the north-west fields: slimes!" },
  greyjaw: { name: "Greyjaw's pack", species: ['wolf'], from: [99, 7], prize: 'town_square', takes: 'hen', warn: 'dog', warnText: 'Every dog in the village is howling. Wolves out of the deep wood!' },
});
export const WARN_SECONDS = 22; // world seconds between the warning and the raid
export const TAKE_SECONDS = 12; // at the prize with nobody standing against them: they take it
export const GREAT_HOURS = [9, 23]; // when a great raid may come
export function greatChance(level, fear) {
  return Math.min(0.75, 0.12 + 0.08 * (level || 1) + (fear || 0) / 250);
}
export function greatSize(level, fear) {
  return Math.min(9, 2 + (level || 1) + Math.floor((fear || 0) / 25));
}
const PACKS = [
  { species: 'wolf', n: 3, w: 6 },
  { species: 'slime', n: 3, w: 2 },
  { species: 'skeleton', n: 2, w: 1 },
];

function safe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

// Under a roof (map.buildingAt takes tiles; a point in world px).
export function isIndoors(g, x, y) {
  return !!safe(() => g.map?.buildingAt?.(Math.floor(x / TILE), Math.floor(y / TILE)), false);
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function inNightWindow(h, at) {
  // At or after `at`, within two hours (a night step may jump at x4).
  const d = (h - at + 24) % 24;
  return d >= 0 && d < 2;
}

export class Raids {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.done = {}; // `${day}:${i}` -> true
    this.raiders = new Set();
    this.count = 0;
    this.t = 0;
    // Step 4: the great raids.
    this.plan = null; // { day, hour, land } the day's great raid, when one is coming
    this.rolled = {}; // day -> true
    this.great = null; // the raid on: { land, n, raiders, prize, warnAt, at, phase, saved: {}, hurt: {}, outcome }
    this.history = []; // the last few: { day, land, outcome, n }
    this.rand = () => Math.random();
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    const g = this.game;
    g.bus?.on('death', (p) => safe(() => this.onDeath(p)));
    g.bus?.on('damage', (p) => safe(() => this.onDamage(p)));
  }

  // The village's fear of the god, on average among grown people who have felt it.
  villageFear() {
    const recs = [...(this.god.faith?.people?.values?.() || [])];
    if (!recs.length) return 0;
    return recs.reduce((s, r) => s + (r.fear || 0), 0) / recs.length;
  }

  lands() {
    const g = this.game;
    return Object.keys(RAID_LANDS).filter((id) => g.bosses?.status?.(id) !== 'defeated' && !this.god.bossTalk?.spares?.(id));
  }

  // Each day, once: will a great raid come, and when.
  rollDay() {
    const c = this.game.clock;
    const day = c.day;
    if (this.rolled[day]) return;
    this.rolled[day] = true;
    const keys = Object.keys(this.rolled);
    if (keys.length > 10) for (const k of keys.slice(0, keys.length - 10)) delete this.rolled[k];
    const lands = this.lands();
    if (!lands.length || day < 2) return; // the first day is quiet
    if (this.rand() >= greatChance(this.god.levels?.level, this.villageFear())) return;
    const hour = GREAT_HOURS[0] + this.rand() * (GREAT_HOURS[1] - GREAT_HOURS[0]);
    if (hour < c.hour) return; // the day is too far gone
    this.plan = { day, hour, land: lands[Math.floor(this.rand() * lands.length)] };
  }

  // A great raid from a land: the warning now, the raiders WARN_SECONDS later.
  warnGreat(land = null, { n = null } = {}) {
    const g = this.game;
    if (this.great && this.great.phase !== 'over') return { ok: false, reason: 'on' };
    const id = land && RAID_LANDS[land] ? land : this.lands()[0];
    if (!id) return { ok: false, reason: 'no_land' };
    const L = RAID_LANDS[id];
    const size = n || greatSize(this.god.levels?.level, this.villageFear());
    this.great = { land: id, n: size, raiders: [], prize: null, warnAt: this.t, at: this.t + WARN_SECONDS, phase: 'warned', saved: {}, seen: {}, hurt: {}, outcome: null, day: g.clock?.day ?? 1, prizeT: 0 };
    // Who raises it: a watchman, else anyone awake; a dog has no line of its own.
    const people = this.god.people().filter((e) => !e.dead && !e.downed && e.state !== 'sleep');
    const crier = people.find((e) => e.isGuard) || people[0];
    if (crier && L.warn !== 'dog') safe(() => crier.say?.(L.warn === 'horn' ? 'The horn! To the square!' : 'To arms! Up from the ruins!', { kind: 'shout' }));
    safe(() => g.audio?.play?.(L.warn === 'horn' ? 'horn' : L.warn === 'dog' ? 'dog_bark' : 'alarm'));
    safe(() => g.ui?.toast?.(L.warnText, 'warn', { key: 'god_raid_warn', title: 'A raid is coming' }));
    this.god.log.push({ t: g.clock?.t ?? 0, day: g.clock?.day ?? 1, id: null, text: L.warnText, kind: 'raid' });
    g.bus?.emit('god_raid_warn', { land: id, n: size, warn: L.warn, text: L.warnText, in: WARN_SECONDS });
    return { ok: true, land: id, n: size };
  }

  // The raiders come out at the village's edge toward their land and make for the prize.
  startGreat() {
    const G = this.great;
    const g = this.game;
    if (!G) return null;
    const L = RAID_LANDS[G.land];
    const sq = safe(() => g.locations?.get?.('town_square')?.center, null) || { x: 80 * TILE, y: 60 * TILE };
    const fx = L.from[0] * TILE;
    const fy = L.from[1] * TILE;
    const d = Math.hypot(fx - sq.x, fy - sq.y) || 1;
    const k = Math.min(1, 520 / d);
    const ex = sq.x + (fx - sq.x) * k;
    const ey = sq.y + (fy - sq.y) * k;
    const spot = this.spotNear(ex, ey, 30) || this.spotNear(ex, ey, 70) || this.spotNear(sq.x, sq.y, 300);
    if (!spot) {
      G.phase = 'over';
      G.outcome = 'none';
      return null;
    }
    const prize = safe(() => g.locations?.get?.(L.prize)?.center, null) || sq;
    G.prize = { x: prize.x, y: prize.y };
    G.from = spot;
    for (let i = 0; i < G.n; i++) {
      try {
        const sp = L.species[i % L.species.length];
        const c = spawnCreature(g, sp, spot.x + (this.rand() - 0.5) * 30, spot.y + (this.rand() - 0.5) * 24, { night: true, home: { x: spot.x, y: spot.y } });
        c.raider = true;
        c.greatRaid = G.land;
        c.villager = true; // it walks into the village
        c.leashRadius = Math.max(c.leashRadius || 0, 900);
        c.aggroRadius = Math.max(c.aggroRadius || 0, 110);
        c.home = { x: G.prize.x, y: G.prize.y };
        safe(() => c.walker?.goTo?.(G.prize.x, G.prize.y));
        safe(() => setAI(c, 'return', 0));
        this.raiders.add(c);
        G.raiders.push(c);
      } catch (err) {
        console.warn('[god] a raider could not come', err);
      }
    }
    G.phase = 'on';
    G.startT = this.t;
    this.count++;
    g.bus?.emit('god_raid', { species: L.species[0], n: G.raiders.length, great: true, land: G.land, x: spot.x, y: spot.y });
    return G;
  }

  updateGreat() {
    const G = this.great;
    if (!G || G.phase === 'over') return;
    const g = this.game;
    if (G.phase === 'warned') {
      if (this.t >= G.at) this.startGreat();
      return;
    }
    const left = G.raiders.filter((c) => !c.removed && !c.dead && alive(c) && !c.leaving);
    // Those not fighting keep making for the prize.
    for (const c of left) {
      if (c.target && alive(c.target)) continue;
      if (Math.hypot(c.x - G.prize.x, c.y - G.prize.y) > 40 && !c.walker?.active) safe(() => c.walker?.goTo?.(G.prize.x, G.prize.y));
    }
    if (!left.length) return this.endGreat(G.taken ? 'took' : 'stood');
    // At the prize with nobody standing against them: they take it.
    const atPrize = left.filter((c) => Math.hypot(c.x - G.prize.x, c.y - G.prize.y) < 90);
    if (atPrize.length && !G.taken) {
      const defenders = this.god.people().filter((e) => !e.dead && !e.downed && (e.isGuard || this.god.giftOf(e) || e.mode === 'fight') && Math.hypot(e.x - G.prize.x, e.y - G.prize.y) < 160);
      if (defenders.length) G.prizeT = 0;
      else G.prizeT += 1;
      if (G.prizeT >= TAKE_SECONDS) this.take(G);
    }
    // A raid lasts at most a few game hours.
    if (this.t - (G.startT ?? this.t) > 240) this.endGreat(G.taken ? 'took' : 'faded');
  }

  // Nobody stood: the raid takes what it came for. Never a child.
  take(G) {
    const g = this.game;
    const L = RAID_LANDS[G.land];
    G.taken = L.takes;
    let what = '';
    if (L.takes === 'hen') {
      const hen = (g.entities.all?.() || []).find((e) => e.species === 'chicken' && !e.dead && !e.removed);
      if (hen) {
        hen.removed = true;
        what = 'a hen from the coop';
      } else what = 'what was left in the coop';
    } else if (L.takes === 'wound') {
      const adults = this.god.people().filter((e) => !e.dead && !e.downed && this.god.faith.can(e) && Math.hypot(e.x - G.prize.x, e.y - G.prize.y) < 260);
      const v = adults[0];
      if (v) {
        v.hp = Math.max(1, Math.round(v.maxHp * 0.35));
        what = `${v.name}, wounded`;
        G.wounded = v.id;
      } else what = 'a fright, and the farm\'s gate';
    } else if (L.takes === 'crops') what = 'a field of turnips, trampled and eaten';
    else {
      what = 'the Kettle\'s stores: bread, ale and a sack of meal';
      safe(() => {
        if (g.flags) g.flags.god_raid_food = (g.flags.god_raid_food || 0) + 1;
      });
    }
    G.what = what;
    const text = `${cap(L.name)} took ${what}. Nobody stood against them.`;
    safe(() => g.ui?.toast?.(text, 'warn'));
    this.god.log.push({ t: g.clock?.t ?? 0, day: g.clock?.day ?? 1, id: null, text, kind: 'raid' });
    const seer = this.god.people().find((e) => !e.dead && this.god.faith.can(e));
    if (seer) safe(() => this.god.gossip?.('god_raid_took', seer.id, {}));
    g.bus?.emit('god_raid_took', { land: G.land, what, wounded: G.wounded || null });
    // Done, they go home.
    for (const c of G.raiders) this.sendHome(c);
  }

  sendHome(c) {
    if (!c || c.removed || c.dead) return;
    c.leaving = true;
    c.target = null;
    c.villager = false;
    c.aggroRadius = 0;
    c.provokedBy = null;
    const G = this.great;
    if (G?.from) c.home = { ...G.from };
    safe(() => setAI(c, 'return', 0));
    safe(() => c.walker?.goTo?.(c.home.x, c.home.y));
  }

  endGreat(outcome) {
    const G = this.great;
    if (!G || G.phase === 'over') return;
    const g = this.game;
    G.phase = 'over';
    G.outcome = outcome;
    for (const c of G.raiders) this.sendHome(c);
    const L = RAID_LANDS[G.land];
    const text = outcome === 'stood' ? `The village stood against ${L.name}, and won.` : outcome === 'took' ? `${cap(L.name)} went back with ${G.what}.` : `${cap(L.name)} melted away.`;
    safe(() => g.ui?.toast?.(text, outcome === 'stood' ? 'good' : 'warn'));
    this.god.log.push({ t: g.clock?.t ?? 0, day: g.clock?.day ?? 1, id: null, text, kind: 'raid' });
    if (outcome === 'stood') this.god.levels?.gain?.(8, 'raid', { might: 4 });
    this.history.push({ day: G.day, land: G.land, outcome, n: G.n, saved: Object.keys(G.saved).length, hurt: Object.keys(G.hurt).length, what: G.what || null });
    if (this.history.length > 8) this.history.shift();
    g.bus?.emit('god_raid_over', { land: G.land, outcome, saved: Object.keys(G.saved), hurt: Object.keys(G.hurt) });
  }

  // A raider killed by someone carrying the god's power: those near saw the power save them.
  onDeath(p) {
    const c = p?.entity;
    if (!c?.raider) return;
    const g = this.game;
    let k = p.killer;
    if (k?.type === 'projectile') k = k.owner;
    if (k && !g.entities.get(k.id)) k = null;
    const gifted = k && this.god.giftOf(k) ? k : null;
    if (!gifted) return;
    const day = g.clock?.day ?? 1;
    if (this._nightSaved?.day !== day) this._nightSaved = { day, saved: {}, seen: {} };
    const G = this.great?.phase === 'on' ? this.great : this._nightSaved;
    const was = c._lastTarget || c.target;
    for (const e of this.god.people()) {
      if (e === gifted || e.dead || e.state === 'sleep' || !this.god.faith.can(e)) continue;
      const d = Math.hypot(e.x - c.x, e.y - c.y);
      if (was === e || (was && was.id === e.id)) {
        if (!G.saved[e.id]) {
          G.saved[e.id] = 1;
          this.god.faith.add(e, 12, 'raid_saved');
          this.god.minds?.think?.(e, { kind: 'raid', feeling: 'awe', offline: { thought: `It was on me, and ${e === gifted ? 'I' : gifted.name.split(' ')[0]} struck it down with that light. Whatever is in the stones saved my life.`, say: `${gifted.name.split(' ')[0]}! You saved me!` }, prompt: `A raider was on you, and ${gifted.name} killed it with a power from the old stones.` });
        }
      } else if (d < 170 && !G.seen[e.id]) {
        G.seen[e.id] = 1;
        this.god.faith.add(e, 6, 'raid_seen');
      }
    }
    if (!G.newsSaved && Object.keys(G.saved).length) {
      G.newsSaved = true;
      safe(() => this.god.gossip?.('god_raid_saved', gifted.id, {}));
    }
  }

  // Someone hurt by a follower's power (a weave gone astray): fear, and less faith.
  onDamage(ev) {
    if (!ev || !(ev.amount > 0)) return;
    const s = ev.source;
    const by = s && (s.type === 'projectile' ? s.owner : s.caster || s.owner || s);
    const t = ev.target;
    if (!by || !t || by === t || !this.god.giftOf(by)) return;
    if (!this.god.faith.can(t) || t.raider || t.species) return;
    const G = this.great?.phase === 'on' ? this.great : null;
    const key = `${t.id}:${this.game.clock?.day ?? 1}`;
    this._hurtSeen = this._hurtSeen || {};
    if (this._hurtSeen[key]) return;
    this._hurtSeen[key] = 1;
    this.god.faith.addFear?.(t, 12);
    this.god.faith.add(t, -5, 'raid_hurt');
    if (G) G.hurt[t.id] = by.id;
    this.god.minds?.think?.(t, { kind: 'raid', feeling: 'fear', offline: { thought: `${by.name.split(' ')[0]}'s power hit me. It doesn't care who it burns.`, say: `Watch it, ${by.name.split(' ')[0]}! That hit me!` }, quiet: false });
    safe(() => this.god.gossip?.('god_raid_hurt', by.id, {}));
    this.game.bus?.emit('god_raid_hurt', { id: t.id, by: by.id });
  }

  update(dt) {
    this.t += dt;
    const g = this.game;
    const clock = g.clock;
    if (!clock) return;
    if (this.t - (this._checkedAt ?? -9) >= 1) {
      this._checkedAt = this.t;
      const h = clock.hour;
      // The night of day N runs from its evening into the small hours of day N+1.
      const nightDay = h < 12 ? clock.day - 1 : clock.day;
      RAID_HOURS.forEach((at, i) => {
        const key = `${nightDay}:${i}`;
        if (!this.done[key] && inNightWindow(h, at)) {
          // Someone awake out of doors if there is anyone; in the small hours nobody is, and
          // the pack prowls the village lanes instead (never lost: DESIGN §43.4).
          const r = this.raid();
          if (r.ok || !this.pickTarget()) {
            if (!r.ok) this.prowl();
            this.done[key] = true;
          }
        }
      });
      // Step 4: the great raids (a few a week; by the level and the village's fear).
      safe(() => this.rollDay());
      if (this.plan && this.plan.day === clock.day && clock.hour >= this.plan.hour && !(this.great && this.great.phase !== 'over')) {
        const land = this.plan.land;
        this.plan = null;
        if (this.lands().includes(land)) this.warnGreat(land);
      }
      safe(() => this.updateGreat());
      // Daylight: the pack goes back where it came from.
      if (!clock.isNight && clock.hour > 6) this.dawn();
      // Forget old nights.
      const keys = Object.keys(this.done);
      if (keys.length > 12) for (const k of keys.slice(0, keys.length - 12)) delete this.done[k];
    }
  }

  // Someone awake the pack comes for: an empowered person first, else the night watch,
  // else anyone awake in the open.
  pickTarget() {
    const g = this.game;
    // Awake and out of doors (a pack does not come through walls).
    const indoors = (e) => isIndoors(g, e.x, e.y);
    const awake = (e) => e && !e.removed && !e.dead && alive(e) && e.state !== 'sleep' && !e.presence && !indoors(e);
    for (const id of this.god.gifts.keys()) {
      const e = g.entities.get(id);
      if (awake(e)) return e;
    }
    const people = this.god.people().filter(awake);
    const watch = people.filter((e) => e.isGuard);
    const pool = watch.length ? watch : people;
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  }

  // A walkable spot `dist` px from (x, y), out of the god's sight if it can be.
  spotNear(x, y, dist = 110) {
    const g = this.game;
    let fallback = null;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + Math.random() * 0.3;
      const sx = x + Math.cos(a) * dist;
      const sy = y + Math.sin(a) * dist;
      const tx = Math.floor(sx / TILE);
      const ty = Math.floor(sy / TILE);
      try {
        if (g.map?.inBounds && !g.map.inBounds(tx, ty)) continue;
        if (g.map?.isWater?.(tx, ty)) continue;
        if (g.isBlockedTile?.(tx, ty, null)) continue;
        if (isIndoors(g, sx, sy)) continue;
      } catch {
        continue;
      }
      const seen = g.camera?.inView?.(sx, sy, 24);
      if (!seen) return { x: sx, y: sy };
      if (!fallback) fallback = { x: sx, y: sy };
    }
    return fallback;
  }

  raid({ target = null, species = null, n = null } = {}) {
    const g = this.game;
    const t = target || this.pickTarget();
    if (!t) return { ok: false, reason: 'nobody' };
    let kind = PACKS.find((p) => p.species === species);
    if (!kind) {
      const total = PACKS.reduce((s, p) => s + p.w, 0);
      let r = Math.random() * total;
      kind = PACKS.find((p) => (r -= p.w) < 0) || PACKS[0];
    }
    const spot = this.spotNear(t.x, t.y, 110) || this.spotNear(t.x, t.y, 70);
    if (!spot) return { ok: false, reason: 'no_room' };
    const pack = [];
    for (let i = 0; i < (n || kind.n); i++) {
      try {
        const c = spawnCreature(g, kind.species, spot.x + (Math.random() - 0.5) * 24, spot.y + (Math.random() - 0.5) * 18, { night: true });
        c.raider = true;
        c.leashRadius = Math.max(c.leashRadius || 0, 420);
        c.aggroRadius = Math.max(c.aggroRadius || 0, 130);
        c.target = t;
        c.walker?.stop?.();
        setAI(c, 'chase', 0);
        this.raiders.add(c);
        pack.push(c);
      } catch (err) {
        console.warn('[god] a raider could not come', err);
      }
    }
    this.count++;
    g.bus?.emit('god_raid', { species: kind.species, n: pack.length, target: t.id, x: spot.x, y: spot.y });
    return { ok: pack.length > 0, pack, target: t, species: kind.species };
  }

  // No one awake out of doors: the pack comes into the village lanes and prowls there; whoever
  // steps out meets it (creature_ai finds them: raiders may walk in the village).
  prowl() {
    const g = this.game;
    const r = safe(() => g.locations?.get?.('town_square')?.center, null);
    const at = r ? { x: r.x, y: r.y } : { x: 80 * TILE, y: 60 * TILE };
    const spot = this.spotNear(at.x, at.y, 180) || this.spotNear(at.x, at.y, 120);
    if (!spot) return { ok: false, reason: 'no_room' };
    const kind = PACKS[0];
    const pack = [];
    for (let i = 0; i < kind.n; i++) {
      try {
        const c = spawnCreature(g, kind.species, spot.x + (Math.random() - 0.5) * 24, spot.y + (Math.random() - 0.5) * 18, { night: true });
        c.raider = true;
        c.villager = true; // it wanders the village's lanes
        c.leashRadius = Math.max(c.leashRadius || 0, 420);
        c.aggroRadius = Math.max(c.aggroRadius || 0, 130);
        this.raiders.add(c);
        pack.push(c);
      } catch (err) {
        console.warn('[god] a raider could not come', err);
      }
    }
    this.count++;
    g.bus?.emit('god_raid', { species: kind.species, n: pack.length, target: null, prowl: true, x: spot.x, y: spot.y });
    return { ok: pack.length > 0, pack, target: null, species: kind.species, prowl: true };
  }

  // Daylight: the pack lets go of whoever it was after and goes back where it came from;
  // out of the god's sight it is gone.
  dawn() {
    for (const c of this.raiders) {
      if (c.removed || c.dead) {
        this.raiders.delete(c);
        continue;
      }
      if (c.greatRaid && this.great?.phase !== 'over' && this.great?.raiders?.includes(c)) continue; // a great raid keeps its own time
      if (!c.leaving) {
        c.leaving = true;
        c.target = null;
        c.villager = false;
        c.aggroRadius = 0;
        c.provokedBy = null;
        safe(() => setAI(c, 'return', 0));
        safe(() => c.walker?.goTo?.(c.home.x, c.home.y));
      }
      if (this.game.camera?.inView?.(c.x, c.y, 32)) continue;
      c.removed = true;
      this.raiders.delete(c);
    }
  }

  serialize() {
    return { done: { ...this.done }, count: this.count, plan: this.plan ? { ...this.plan } : null, rolled: { ...this.rolled }, history: this.history.slice(-8) };
  }

  deserialize(d) {
    this.done = d?.done && typeof d.done === 'object' ? { ...d.done } : {};
    this.count = Number(d?.count) || 0;
    // Step 4. A raid on when the game was saved is not saved (its raiders are not); the plan is.
    this.plan = d?.plan && RAID_LANDS[d.plan.land] && Number.isFinite(d.plan.hour) ? { day: d.plan.day, hour: d.plan.hour, land: d.plan.land } : null;
    this.rolled = d?.rolled && typeof d.rolled === 'object' ? { ...d.rolled } : {};
    this.history = Array.isArray(d?.history) ? d.history.slice(-8) : [];
    this.great = null;
  }
}
