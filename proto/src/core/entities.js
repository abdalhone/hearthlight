// Entities: everyone and everything that moves (proto/DESIGN.md §2.2). Pure: no three.js, no
// DOM, so movement and the registry are tested in Node. The render side (a billboard per
// entity) lives in render/actors_view.js and only READS these fields.
//
//   const ents = createEntities({ bus, mods, world });
//   const e = ents.add({ kind: 'foe', name: 'Thornwood Goblin', look, pos: { x, z }, … });
//   ents.get(id) / ents.all() / ents.ofKind('person') / ents.near(pos, r, filter)
//   ents.remove(e)                       // marks removed, emits entity:remove, gone after the step
//   ents.integrate(dt, time)             // movement, collisions, anim clocks (main.js, every step)
//   playAnim(e, 'attack', { time, duration, speed })   // a one-shot anim that holds the sprite
//
// The fields every builder may rely on are in makeEntity() below; per-builder state goes in
// e.data.<owner> (data.fight, data.ai, data.growth, data.ledger, data.people, data.story,
// data.world), never in new top-level fields, so two builders never collide.

import { clamp, damp, turnToward, len } from './math.js';

let nextId = 1;

export function makeEntity(spec = {}) {
  const pos = { x: spec.pos?.x ?? 0, y: spec.pos?.y ?? 0, z: spec.pos?.z ?? 0 };
  const e = {
    id: spec.id || `${spec.kind || 'thing'}-${nextId++}`,
    kind: spec.kind || 'prop', // 'player' | 'foe' | 'person' | 'ally' | 'pickup' | 'prop'
    name: spec.name || '',
    team: spec.team || (spec.kind === 'player' ? 'player' : spec.kind === 'foe' ? 'wild' : 'village'),
    tags: new Set(spec.tags || []),
    // where it is (metres; y up; the ground is x–z) and where it was last step (render lerp)
    pos,
    prev: { ...pos },
    vel: { x: 0, z: 0 },
    facing: spec.facing ?? 0,
    prevFacing: spec.facing ?? 0,
    radius: spec.radius ?? 0.35,
    solid: spec.solid ?? true, // pushes and is pushed by other solid entities
    speed: spec.speed ?? 3.2, // walk speed, m/s (mods 'moveSpeed' multiplies it)
    turnRate: spec.turnRate ?? 12, // rad/s toward intent.face
    // what it wants this step: set by the player controller (player) or a brain (AI)
    intent: { move: { x: 0, z: 0 }, face: null, run: false },
    // an action that owns the body (FIGHT): { kind, until, lockMove, lockFace, vel: {x,z} }
    busy: null,
    moveScale: 1, // this step only (guarding slows): reset to 1 after integrate
    // how it looks (render/actors_view.js reads these)
    look: spec.look || null,
    anim: 'idle',
    animT: 0, // seconds since the anim started
    animSpeed: 1,
    animHold: 0, // game time until which a one-shot anim (playAnim) keeps the sprite
    fx: {}, // billboard fx (render/billboard.js): flash, tint, alpha, squash, lean, spin, lift…
    visible: spec.visible ?? true,
    // life (FIGHT reads and writes; others read)
    hp: spec.hp ?? 10,
    hpMax: spec.hpMax ?? spec.hp ?? 10,
    stamina: spec.stamina ?? 0,
    staminaMax: spec.staminaMax ?? spec.stamina ?? 0,
    alive: true,
    removed: false,
    brain: spec.brain || null, // AI: see DESIGN §7.3
    data: { ...(spec.data || {}) },
  };
  return e;
}

export function createEntities({ bus = null, mods = null, world = null } = {}) {
  const list = [];
  const byId = new Map();
  let pending = false;
  const ents = {
    world,
    add(spec) {
      const e = spec && spec.intent && spec.prev ? spec : makeEntity(spec);
      if (byId.has(e.id)) throw new Error(`entity id "${e.id}" is taken`);
      list.push(e);
      byId.set(e.id, e);
      bus?.emit('entity:spawn', { entity: e });
      return e;
    },
    remove(e) {
      const ent = typeof e === 'string' ? byId.get(e) : e;
      if (!ent || ent.removed) return;
      ent.removed = true;
      pending = true;
      bus?.emit('entity:remove', { entity: ent });
    },
    get: (id) => byId.get(id) || null,
    all: () => list.filter((e) => !e.removed),
    ofKind: (kind) => list.filter((e) => !e.removed && e.kind === kind),
    near(pos, r, filter = null) {
      const r2 = r * r;
      const out = [];
      for (const e of list) {
        if (e.removed) continue;
        const d2 = (e.pos.x - pos.x) ** 2 + (e.pos.z - pos.z) ** 2;
        if (d2 <= r2 && (!filter || filter(e))) out.push(e);
      }
      return out;
    },
    count: () => list.length,
    // Movement for one fixed step (main.js calls it after every system's update).
    integrate(dt, time = 0) {
      for (const e of list) {
        if (e.removed) continue;
        e.prev.x = e.pos.x;
        e.prev.y = e.pos.y;
        e.prev.z = e.pos.z;
        e.prevFacing = e.facing;
        if (e.busy && e.busy.until != null && time >= e.busy.until) e.busy = null;
        const b = e.busy;
        if (b && b.lockMove) {
          // the action moves the body (a roll, a lunge, a knock-back) or holds it still
          e.vel.x = b.vel ? b.vel.x : 0;
          e.vel.z = b.vel ? b.vel.z : 0;
        } else if (e.alive) {
          let mx = e.intent.move.x || 0;
          let mz = e.intent.move.z || 0;
          const l = len(mx, mz);
          if (l > 1) {
            mx /= l;
            mz /= l;
          }
          const sp = e.speed * e.moveScale * (mods ? mods.value(e.id, 'moveSpeed', 1) : 1);
          // a little acceleration so starts and stops are not robotic, still snappy
          const k = damp(e.kind === 'player' ? 22 : 12, dt);
          e.vel.x += (mx * sp - e.vel.x) * k;
          e.vel.z += (mz * sp - e.vel.z) * k;
        } else {
          e.vel.x = 0;
          e.vel.z = 0;
        }
        e.pos.x += e.vel.x * dt;
        e.pos.z += e.vel.z * dt;
        if (e.alive && !(b && b.lockFace) && e.intent.face != null) e.facing = turnToward(e.facing, e.intent.face, e.turnRate * dt);
        e.moveScale = 1;
      }
      separate(list);
      if (ents.world?.collide) for (const e of list) if (!e.removed && e.solid !== false) ents.world.collide(e);
      if (ents.world?.groundAt) for (const e of list) if (!e.removed) e.pos.y = ents.world.groundAt(e.pos.x, e.pos.z);
      // anim clocks: a one-shot (playAnim) holds until animHold, else walk / idle by speed
      for (const e of list) {
        if (e.removed) continue;
        e.animT += dt;
        if (time < e.animHold) continue;
        const moving = len(e.vel.x, e.vel.z) > 0.25;
        const want = !e.alive ? 'down' : moving ? 'walk' : 'idle';
        if (want !== e.anim) {
          e.anim = want;
          e.animT = 0;
        }
        e.animSpeed = want === 'walk' ? clamp(len(e.vel.x, e.vel.z) / Math.max(0.5, e.speed), 0.6, 1.6) : 1;
      }
      if (pending) {
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].removed) {
            byId.delete(list[i].id);
            list.splice(i, 1);
          }
        }
        pending = false;
      }
    },
    clear() {
      for (const e of list) e.removed = true;
      list.length = 0;
      byId.clear();
    },
  };
  return ents;
}

// Push overlapping solid entities apart (half each; an entity in a locked action is heavier).
function separate(list) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.removed || !a.solid || !a.alive) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.removed || !b.solid || !b.alive) continue;
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const min = a.radius + b.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-4;
      const push = min - d;
      const nx = d2 > 1e-8 ? dx / d : 1;
      const nz = d2 > 1e-8 ? dz / d : 0;
      const wa = a.busy?.lockMove ? 0.25 : 0.5;
      const wb = b.busy?.lockMove ? 0.25 : 0.5;
      const s = wa + wb;
      a.pos.x -= nx * push * (wa / s);
      a.pos.z -= nz * push * (wa / s);
      b.pos.x += nx * push * (wb / s);
      b.pos.z += nz * push * (wb / s);
    }
  }
}

// A one-shot anim that holds the sprite (attack, hurt, cast…) for `duration` seconds of game
// time (default: one play of the anim, which the caller knows from render/sheets.js
// animDuration, or 0.4 s). `speed` scales its frame rate.
export function playAnim(e, name, { time = 0, duration = 0.4, speed = 1 } = {}) {
  e.anim = name;
  e.animT = 0;
  e.animSpeed = speed;
  e.animHold = time + duration;
}

// Interpolated position for rendering (alpha 0..1 between the last two steps).
export function lerpPos(e, alpha, out = { x: 0, y: 0, z: 0 }) {
  out.x = e.prev.x + (e.pos.x - e.prev.x) * alpha;
  out.y = e.prev.y + (e.pos.y - e.prev.y) * alpha;
  out.z = e.prev.z + (e.pos.z - e.prev.z) * alpha;
  return out;
}
