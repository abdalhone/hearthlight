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
    return { done: { ...this.done }, count: this.count };
  }

  deserialize(d) {
    this.done = d?.done && typeof d.done === 'object' ? { ...d.done } : {};
    this.count = Number(d?.count) || 0;
  }
}
