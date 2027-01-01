// The rules of one land: pure, seeded, 60 steps a second. No drawing, no sound: it only tells what happened.
import { BITE, KINDS, landOf, POWERS, R } from './data.js';
import { eat, gainXp, rank, stats } from './life.js';
import { createRng } from './rng.js';

const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const START = { x: 0, z: 42 };
export const THRONE = { x: 0, z: -37 };

// Trees and rocks to walk around, and where the camps are. The same for the rules and the picture.
export function layout(n) {
  const rng = createRng(n * 7331 + 5);
  const camps = [[-15, 23], [17, 17], [-29, 1], [1, 4], [29, -5], [-18, -19], [19, -24]].map(([x, z], i) => ({ i, x: x + rng.range(-3, 3), z: z + rng.range(-3, 3) }));
  const solid = [];
  for (let k = 0; k < 600 && solid.length < 46; k++) {
    const a = rng.range(0, TAU);
    const d = Math.sqrt(rng.next()) * (R - 3);
    const o = { x: Math.sin(a) * d, z: Math.cos(a) * d, r: rng.range(0.7, 1.5), tree: rng.chance(0.45), turn: rng.range(0, TAU) };
    if (o.tree) o.r = 0.6;
    if (dist(o, START) < 7 || dist(o, THRONE) < 12 || camps.some((c) => dist(c, o) < 6) || solid.some((s) => dist(s, o) < 5)) continue;
    solid.push(o);
  }
  for (const c of camps) {
    c.team = (c.i + n) % 3 === 0 ? 'bones' : 'men';
    const a = rng.range(0, TAU);
    for (const k of [0, 1.1]) solid.push({ x: c.x + Math.sin(a + k) * 6, z: c.z + Math.cos(a + k) * 6, r: 1.2, hut: c.team, turn: a + k });
  }
  for (let i = 0; i < 9; i++) if (i !== 0) {
    const a = (i / 9) * TAU;
    solid.push({ x: THRONE.x + Math.sin(a) * 10, z: THRONE.z + Math.cos(a) * 10, r: 0.8, stone: true, turn: a + rng.range(-0.3, 0.3) });
  }
  return { camps, solid };
}

export function createSim(life, { seed = 1 } = {}) {
  const land = landOf(life.land);
  const soft = land.n === 1 ? 0.85 : 1.2; // (the first land forgives)
  const rng = createRng(seed * 131 + life.land * 977);
  const { camps, solid } = layout(life.land);
  const events = [];
  const emit = (type, o = {}) => events.push({ type, ...o });
  let ids = 1;
  const units = [];
  const shots = [];
  const later = []; // things that happen in a moment: { t, go }
  const clouds = []; // poison, black holes
  const sim = { t: 0, land, life, units, shots, clouds, camps, solid, events, over: null, portal: null, ruler: null, step, you: null, refresh };
  let st = stats(life);

  // ---- who is here ----
  function spawn(kind, lvl, x, z, more = {}) {
    const k = KINDS[kind];
    const hp = Math.round(k.hp * 1.35 * (1 + 0.24 * (lvl - 1)));
    const u = {
      id: ids++, kind, k, team: k.team, lvl, x, z, y: 0, vx: 0, vy: 0, vz: 0, yaw: rng.range(0, TAU), hp, maxHp: hp, dmg: k.dmg * soft * (1 + 0.27 * (lvl - 1)), might: k.dmg * 1.08 * soft * (1 + 0.27 * (lvl - 1)),
      speed: k.speed, power: k.power, rank: 1, size: 1, state: 'idle', t: 0, next: rng.range(0.3, 1.4), pcd: rng.range(2, 5), swing: 0, slow: 0, stun: 0, rage: 0, stone: 0, home: { x, z }, foe: null, alive: true, moveX: 0, moveZ: 0, side: rng.chance(0.5) ? 1 : -1, ...more,
    };
    units.push(u);
    return u;
  }
  const you = {
    id: 0, kind: 'you', you: true, team: 'you', k: { range: 2 }, x: START.x, z: START.z, y: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI, hp: st.maxHp, maxHp: st.maxHp, state: 'free', t: 0, alive: true, size: st.size, speed: st.speed, dmg: st.bite, might: st.might, slow: 0, stun: 0, rage: 0, stone: 0, cds: {}, bite: 0, biteIn: 0, roll: 0, rollCd: 0, safe: 0, moveX: 0, moveZ: 0, moving: false, lvl: life.lvl,
  };
  units.push(you);
  sim.you = you;
  function refresh() {
    st = stats(life);
    const more = st.maxHp - you.maxHp;
    you.maxHp = st.maxHp;
    if (more > 0) you.hp += more;
    Object.assign(you, { size: st.size, speed: st.speed, dmg: st.bite, might: st.might, lvl: life.lvl });
  }
  function fill(c) {
    c.empty = 0;
    c.raid = null;
    const team = c.team;
    const list = land[team];
    const n = 3 + (c.i > 1 ? 1 : 0) + (c.i > 4 || land.n > 2 ? 1 : 0) + Math.min(3, Math.floor(land.n / 3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.range(0, 0.8);
      const d = rng.range(2, 4);
      spawn(i < list.length ? list[(i + c.i) % list.length] : rng.pick(list), land.level + Math.floor(c.i / 2.4) + (rng.chance(0.2) ? 1 : 0), c.x + Math.sin(a) * d, c.z + Math.cos(a) * d, { camp: c });
    }
  }
  camps.forEach(fill);
  const r = land.ruler;
  sim.ruler = spawn(r.kind, land.level + 4, THRONE.x, THRONE.z, { ruler: true, name: r.name, size: 1.75, power: r.power, second: r.second, yaw: 0, pcd: 3 });
  Object.assign(sim.ruler, { hp: sim.ruler.hp * 9, maxHp: sim.ruler.maxHp * 9, dmg: sim.ruler.dmg * 1.5, might: sim.ruler.might * 1.25, rank: 1 + Math.floor(land.n / 3) });

  const foes = (u) => units.filter((o) => o.alive && o.team !== u.team && o.state !== 'gone');
  const near = (u, r, at = u) => foes(u).filter((o) => dist(o, at) < r + o.size * 0.4);
  const closest = (u, r) => near(u, r).sort((a, b) => dist(a, u) - dist(b, u))[0];

  // ---- hurting ----
  function hurt(o, dmg, from, { push = 0, toss = false, src = from, soft = false } = {}) {
    if (!o.alive) return false;
    if (o.you && (o.roll > 0 || o.safe > 0)) {
      if (!soft) emit('dodged', { u: o });
      return false;
    }
    if (o.stone > 0) {
      if (!soft) emit('stone', { u: o });
      return false;
    }
    if (from.rage > 0) dmg *= 1.5;
    if (from.team !== 'you' && o.team !== 'you') dmg *= 0.6; // (their own wars are slow, so you can come and eat)
    o.hp -= dmg;
    if (!o.you && from.alive && o.foe !== from && (from.you || rng.chance(0.4))) o.foe = from;
    if (o.state === 'idle') wake(o, from);
    o.calm = 0;
    if (from.you) from.calm = 0;
    emit('hit', { u: o, dmg, from, soft });
    if (o.hp <= 0) {
      die(o, from);
      return true;
    }
    const a = Math.atan2(o.x - src.x, o.z - src.z);
    if (push && !o.ruler) {
      o.vx = Math.sin(a) * push;
      o.vz = Math.cos(a) * push;
      if (toss) {
        o.vy = 5.5;
        o.state = o.you ? o.state : 'fly';
        o.act = null;
      }
    }
    return true;
  }
  function wake(u, foe) {
    for (const o of units) if (o.alive && !o.you && o.team === u.team && (o === u || (o.camp && o.camp === u.camp)) && o.state === 'idle') {
      o.state = 'fight';
      o.foe = foe;
    }
    if (u.ruler) emit('ruler', { u });
  }
  function die(u, by) {
    u.alive = false;
    u.hp = 0;
    u.t = 0;
    u.act = null;
    u.state = 'dead';
    if (u.you) {
      life.deaths++;
      sim.over = 'dead';
      emit('fell', { by });
      return;
    }
    emit('died', { u, by });
    if (u.timed) return; // (a helper leaves nothing to eat)
    if (by.team === 'you') grow((8 + u.lvl * 3) * 0.4 * (u.ruler ? 5 : 1));
  }
  function grow(xp) {
    const ups = gainXp(life, xp);
    if (!ups) return;
    refresh();
    you.hp = you.maxHp;
    emit('level', { lvl: life.lvl });
  }
  // Down it goes: its life, its strength, its power.
  function swallow(u) {
    const dead = !u.alive;
    u.alive = false;
    u.hp = 0;
    u.state = 'eaten';
    u.t = 0;
    you.hp = Math.min(you.maxHp, you.hp + you.maxHp * (st.heal + (u.ruler ? 0.5 : 0)));
    const got = eat(life, u.power, u.ruler ? 10 : 1);
    emit('eaten', { u, id: u.power, ...got, rank: rank(life, u.power) });
    grow((8 + u.lvl * 3) * (dead ? 0.6 : 1) * (u.ruler ? 5 : 1));
    if (u.ruler) {
      life.open = Math.max(life.open, land.n + 1);
      sim.portal = { ...THRONE, t: 0 };
      emit('open', {});
    }
  }

  // ---- powers: the same for you and for them ----
  const shoot = (u, kind, yaw, speed, dmg, more = {}) => shots.push({ id: ids++, kind, u, x: u.x + Math.sin(yaw) * 0.8, z: u.z + Math.cos(yaw) * 0.8, y: 1.1 * u.size, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, dmg, life: 1.3, ...more });
  const burst = (u, x, z, r, dmg, o = {}) => {
    emit('burst', { x, z, r, color: o.color, id: o.id });
    for (const f of near(u, r, { x, z })) hurt(f, dmg, u, { push: 6, toss: true, src: { x, z }, ...o });
  };
  const after = (t, go) => later.push({ t, go });
  function helper(u, kind, n, secs, more) {
    for (let i = 0; i < n; i++) {
      const a = u.yaw + (i - (n - 1) / 2) * 0.9;
      const h = spawn(kind, Math.max(1, u.lvl - 1), u.x + Math.sin(a) * 2, u.z + Math.cos(a) * 2, { team: u.team, timed: secs, state: 'fight', by: u, ...more });
      emit('helper', { u: h });
    }
  }
  function cast(u, id, rk, aim) {
    const m = u.might * (1 + 0.25 * (rk - 1)) * (u.you ? 1 : 0.9);
    const yaw = aim.yaw;
    u.yaw = yaw;
    emit('cast', { u, id, rank: rk });
    if (id === 'charge') {
      u.dash = { t: 0.38, vx: Math.sin(yaw) * 24, vz: Math.cos(yaw) * 24, hit: new Set(), dmg: m * 1.9 };
    } else if (id === 'whirl') {
      u.whirl = { t: 1.25, next: 0, dmg: m * 0.75, r: 2.9 * Math.sqrt(u.size) };
    } else if (id === 'step') {
      const o = aim.target;
      if (o) {
        emit('blink', { x: u.x, z: u.z, u });
        u.x = o.x - Math.sin(o.yaw) * 1.5;
        u.z = o.z - Math.cos(o.yaw) * 1.5;
        u.yaw = Math.atan2(o.x - u.x, o.z - u.z);
        u.x0 = null;
        hurt(o, m * 3.1, u, { push: 3 });
      }
    } else if (id === 'arrows') {
      const n = 4 + rk;
      for (let i = 0; i < n; i++) shoot(u, 'arrow', yaw + (i - (n - 1) / 2) * 0.13, 20, m * 1.1);
    } else if (id === 'fire') shoot(u, 'fire', yaw, 14, m * 2.5, { boom: 3.1 + 0.2 * rk });
    else if (id === 'frost') {
      const r = 5 + 0.3 * rk;
      emit('burst', { x: u.x, z: u.z, r, id });
      for (const f of near(u, r)) {
        hurt(f, m * 1, u);
        f.stun = Math.max(f.stun, f.you ? 0.9 : f.ruler ? 0.8 : 1.8 + 0.2 * rk);
        f.ice = f.stun;
      }
    } else if (id === 'bolt') {
      const seen = new Set();
      let at = u;
      for (let i = 0; i < 3 + rk; i++) {
        const o = i || !aim.target ? near(u, i ? 6.5 : 10, at).filter((x) => !seen.has(x)).sort((a, b) => dist(a, at) - dist(b, at))[0] : aim.target;
        if (!o) break;
        seen.add(o);
        emit('zap', { from: { x: at.x, z: at.z }, to: { x: o.x, z: o.z } });
        hurt(o, m * 1.8, u);
        at = o;
      }
    } else if (id === 'raise') helper(u, 'bones', u.you ? 1 + Math.ceil(rk / 2) + 0 : 1, 14);
    else if (id === 'twins') helper(u, u.you ? 'rogue' : 'bones', u.you ? 1 + Math.ceil(rk / 2) : 3, 12, u.you ? { twin: true, dmg: st.bite * 0.7, hp: you.maxHp * 0.4, maxHp: you.maxHp * 0.4, size: you.size * 0.8 } : {});
    else if (id === 'drain') {
      const o = aim.target;
      if (o) u.drain = { o, t: 1.6, next: 0, dmg: m * 0.55 };
    } else if (id === 'slam') {
      const r = 3.6 + 0.2 * rk;
      burst(u, u.x + Math.sin(yaw) * 2.6, u.z + Math.cos(yaw) * 2.6, r, m * 2.5, { id });
    } else if (id === 'poison') {
      const o = aim.target || { x: u.x + Math.sin(yaw) * 3, z: u.z + Math.cos(yaw) * 3 };
      clouds.push({ kind: 'poison', u, x: o.x, z: o.z, r: 3.4 + 0.2 * rk, t: 5.5, next: 0, dmg: m * 0.55 });
    } else if (id === 'rage') u.rage = 6 + rk * 0.5;
    else if (id === 'light') {
      for (const o of units) if (o.alive && o.team === u.team && dist(o, u) < 7) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * (0.22 + 0.06 * rk) * (o.ruler ? 0.3 : 1));
      emit('burst', { x: u.x, z: u.z, r: 5, id });
      for (const f of near(u, 5)) hurt(f, m * 0.5, u, { push: 11 });
    } else if (id === 'stone') u.stone = u.you ? 4 + rk * 0.5 : 2.6;
    else if (id === 'time') {
      for (const f of foes(u)) if (dist(f, u) < 26) {
        if (f.you) f.slow = 2.6;
        else {
          f.stun = Math.max(f.stun, f.ruler ? 1.6 : 2.6 + 0.4 * rk);
          f.ice = f.stun;
        }
      }
    } else if (id === 'meteor') {
      const n = u.you ? 4 + rk : 5;
      const list = near(u, 15);
      for (let i = 0; i < n; i++) {
        const o = list.length ? list[i % list.length] : null;
        const x = (o ? o.x : u.x + rng.range(-7, 7)) + rng.range(-1, 1) * (i ? 2 : 0.3);
        const z = (o ? o.z : u.z + rng.range(-7, 7)) + rng.range(-1, 1) * (i ? 2 : 0.3);
        const t = 0.8 + i * 0.22;
        emit('falling', { x, z, r: 2.7, t });
        after(t, () => burst(u, x, z, 2.7, m * 2.2, { id }));
      }
    } else if (id === 'hole') {
      const o = aim.target || { x: u.x + Math.sin(yaw) * 6, z: u.z + Math.cos(yaw) * 6 };
      clouds.push({ kind: 'hole', u, x: o.x, z: o.z, r: 6.5 + 0.3 * rk, t: 2.6, next: 0, dmg: m * 3.2 });
    }
  }

  // ---- moving ----
  function settle(u) {
    const rad = 0.4 * u.size;
    for (const s of solid) {
      const d = Math.hypot(u.x - s.x, u.z - s.z);
      const min = s.r + rad;
      if (d < min && d > 0.001) {
        // slide along it, not only out of it
        u.x = s.x + ((u.x - s.x) / d) * min;
        u.z = s.z + ((u.z - s.z) / d) * min;
      }
    }
    const d = Math.hypot(u.x, u.z);
    if (d > R) {
      u.x *= R / d;
      u.z *= R / d;
    }
  }
  function drift(u, dt) {
    if (u.vx || u.vz) {
      u.x += u.vx * dt;
      u.z += u.vz * dt;
      const f = Math.exp(-(u.y > 0 ? 0.6 : 7) * dt);
      u.vx *= f;
      u.vz *= f;
      if (Math.abs(u.vx) + Math.abs(u.vz) < 0.05) u.vx = u.vz = 0;
    }
    if (u.y > 0 || u.vy > 0) {
      u.vy -= 19 * dt;
      u.y += u.vy * dt;
      if (u.y <= 0) {
        u.y = u.vy = 0;
        emit('land', { u });
        if (u.state === 'fly') {
          u.state = 'fight';
          u.stun = Math.max(u.stun, 0.55);
        }
      }
    }
  }
  // what goes on while somebody does something else: a rush, a spin, a drain
  function ongoing(u, dt) {
    if (u.dash) {
      const d = u.dash;
      d.t -= dt;
      u.x += d.vx * dt;
      u.z += d.vz * dt;
      for (const o of near(u, 1.5 * Math.sqrt(u.size))) if (!d.hit.has(o)) {
        d.hit.add(o);
        hurt(o, d.dmg, u, { push: 7, toss: true });
      }
      if (d.t <= 0) u.dash = null;
    }
    if (u.whirl) {
      const w = u.whirl;
      w.t -= dt;
      w.next -= dt;
      if (w.next <= 0) {
        w.next = 0.22;
        emit('whirl', { u, r: w.r });
        for (const o of near(u, w.r)) hurt(o, w.dmg, u, { push: 1.5 });
      }
      if (w.t <= 0) u.whirl = null;
    }
    if (u.drain) {
      const d = u.drain;
      d.t -= dt;
      d.next -= dt;
      if (!d.o.alive || dist(d.o, u) > 12 || d.t <= 0) u.drain = null;
      else if (d.next <= 0) {
        d.next = 0.22;
        emit('drain', { u, o: d.o });
        if (hurt(d.o, d.dmg, u, { soft: true })) u.hp = Math.min(u.maxHp, u.hp + d.dmg * (u.ruler ? 1 : 0.8));
      }
    }
    u.slow = Math.max(0, u.slow - dt);
    u.rage = Math.max(0, u.rage - dt);
    u.stone = Math.max(0, u.stone - dt);
    u.ice = Math.max(0, (u.ice || 0) - dt);
  }

  // ---- you ----
  function stepYou(dt, input) {
    const u = you;
    for (const k in u.cds) u.cds[k] = Math.max(0, u.cds[k] - dt);
    u.rollCd = Math.max(0, u.rollCd - dt);
    u.safe = Math.max(0, u.safe - dt);
    u.biteIn = Math.max(0, u.biteIn - dt);
    ongoing(u, dt);
    drift(u, dt);
    u.moving = false;
    // four quiet seconds, and you slowly mend
    u.calm = (u.calm || 0) + dt;
    if (u.calm > 4) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.05 * dt);
    u.moveX = u.moveZ = 0;
    if (u.stun > 0) {
      u.stun -= dt;
      return settle(u);
    }
    const press = input.press || {};
    const m = Math.hypot(input.mx || 0, input.mz || 0);
    if (u.roll > 0) {
      u.roll -= dt;
      u.x += Math.sin(u.rollYaw) * 13 * dt;
      u.z += Math.cos(u.rollYaw) * 13 * dt;
      if (u.roll <= 0) u.safe = 0.08;
      return settle(u);
    }
    if (press.roll && u.rollCd <= 0 && !u.dash) {
      u.roll = 0.32;
      u.rollCd = 1;
      u.rollYaw = m > 0.1 ? Math.atan2(input.mx, input.mz) : u.yaw;
      u.yaw = u.rollYaw;
      u.whirl = null;
      emit('roll', { u });
      return;
    }
    const aimAt = (reach, wide) => {
      if (input.target?.alive && dist(input.target, u) < reach + 2) return input.target;
      let best = null;
      let s = 1e9;
      for (const o of near(u, reach)) {
        const off = Math.abs(wrap(Math.atan2(o.x - u.x, o.z - u.z) - input.yaw));
        if (off > wide && dist(o, u) > 2.2) continue;
        const v = dist(o, u) + off * 3.5;
        if (v < s) {
          s = v;
          best = o;
        }
      }
      return best;
    };
    life.slots.forEach((id, i) => {
      if (!press[`p${i}`]) return;
      if (u.cds[id] > 0) return emit('notyet', { i });
      const p = POWERS[id];
      const target = aimAt(Math.max(p.range, 5) + 3, 1.1);
      if (!target && (id === 'step' || id === 'drain')) return emit('notarget', {});
      u.cds[id] = p.cd * st.cool;
      cast(u, id, rank(life, id), { yaw: target && id !== 'whirl' ? Math.atan2(target.x - u.x, target.z - u.z) : input.yaw, target });
    });
    // devour: a snap of the jaws. What is weak enough, or dead already, goes down whole
    if (u.bite > 0) {
      u.bite -= dt;
      if (u.bite <= 0) chomp();
    } else if ((press.bite || input.hold?.bite) && u.biteIn <= 0 && !u.dash && !u.whirl) {
      const body = corpse();
      const o = body || aimAt(4.4, 1.2);
      u.biteAt = o;
      u.bite = 0.13;
      u.biteIn = BITE.every / (u.rage > 0 ? 1.35 : 1);
      if (o) {
        u.yaw = Math.atan2(o.x - u.x, o.z - u.z);
        // a small jump at it
        const gap = dist(o, u) - 1.2 - o.size * 0.4;
        if (gap > 0) {
          u.vx = Math.sin(u.yaw) * Math.min(13, gap * 8);
          u.vz = Math.cos(u.yaw) * Math.min(13, gap * 8);
        }
      } else u.yaw = input.yaw;
      emit('bite', { u });
    }
    if (m > 0.05 && !u.dash) {
      const v = u.speed * (u.slow > 0 ? 0.55 : 1) * (u.rage > 0 ? 1.3 : 1) * (u.bite > 0 ? 0.5 : 1);
      const k = 1 / Math.max(1, m);
      u.moveX = input.mx * k * v;
      u.moveZ = input.mz * k * v;
      u.x += u.moveX * dt;
      u.z += u.moveZ * dt;
      u.moving = true;
      if (u.biteIn < 0.15) u.yaw = wrap(u.yaw + clamp(wrap(Math.atan2(input.mx, input.mz) - u.yaw), -14 * dt, 14 * dt));
    }
    settle(u);
  }
  const corpse = () => units.filter((o) => o.state === 'dead' && !o.you && !o.timed && dist(o, you) < 3.2 + o.size * 0.3).sort((a, b) => !!b.ruler - !!a.ruler || dist(a, you) - dist(b, you))[0];
  const weak = (o) => o.alive && !o.timed && o.stone <= 0 && o.hp <= o.maxHp * (o.ruler ? 0.12 : st.gulp);
  sim.weak = weak;
  function chomp() {
    const reach = BITE.reach + you.size * 0.4;
    const body = corpse();
    const o = you.biteAt;
    if (body && (!o || o === body || !o.alive)) return swallow(body);
    const at = { x: you.x + Math.sin(you.yaw) * 0.7, z: you.z + Math.cos(you.yaw) * 0.7 };
    const hit = near(you, reach - 0.4, at);
    if (!hit.length) return body ? swallow(body) : undefined;
    const first = hit.includes(o) ? o : hit.sort((a, b) => dist(a, at) - dist(b, at))[0];
    if (weak(first)) return swallow(first);
    for (const f of hit) {
      const k = f === first ? 1 : 0.45;
      hurt(f, you.dmg * k * rng.range(0.92, 1.08), you, { push: 2 });
      // it can only bite one dead: the rest waits for the next snap
    }
    you.hp = Math.min(you.maxHp, you.hp + you.maxHp * 0.008);
  }

  // ---- them ----
  function go(u, x, z, speed, dt) {
    let dx = x - u.x;
    let dz = z - u.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.1) return d;
    dx /= d;
    dz /= d;
    for (const s of solid) {
      // around what stands in the way
      const sx = s.x - u.x;
      const sz = s.z - u.z;
      const q = Math.hypot(sx, sz);
      const ahead = sx * dx + sz * dz;
      if (q > s.r + 2.2 || ahead < 0 || ahead > d) continue;
      const w = (1 - (q - s.r) / 2.2) * 1.3;
      const sd = Math.sign(dx * sz - dz * sx) || u.side;
      dx += dz * sd * w;
      dz -= dx * sd * w;
    }
    for (const o of units) {
      if (o === u || !o.alive || o.you) continue;
      const ox = u.x - o.x;
      const oz = u.z - o.z;
      const q = Math.hypot(ox, oz);
      const room = 0.6 * (u.size + o.size);
      if (q < room && q > 0.001) {
        dx += (ox / q) * (1 - q / room) * 1.6;
        dz += (oz / q) * (1 - q / room) * 1.6;
      }
    }
    const n = Math.hypot(dx, dz) || 1;
    const v = Math.min(speed * (u.slow > 0 ? 0.5 : 1) * (u.rage > 0 ? 1.3 : 1), d / dt);
    u.moveX = (dx / n) * v;
    u.moveZ = (dz / n) * v;
    u.x += u.moveX * dt;
    u.z += u.moveZ * dt;
    u.yaw += wrap(Math.atan2(u.moveX, u.moveZ) - u.yaw) * Math.min(1, dt * 11);
    return d;
  }
  const face = (u, o, dt) => (u.yaw += wrap(Math.atan2(o.x - u.x, o.z - u.z) - u.yaw) * Math.min(1, dt * 10));
  function stepUnit(u, dt) {
    u.moveX = u.moveZ = 0;
    if (!u.alive) {
      u.t += dt;
      if (u.state === 'dead') drift(u, dt);
      if (u.t > (u.state === 'eaten' ? 0.6 : u.timed ? 2 : 16)) u.state = 'gone';
      return;
    }
    if (u.timed) {
      u.timed -= dt;
      if (u.timed <= 0) return die(u, u);
    }
    ongoing(u, dt);
    drift(u, dt);
    settle(u);
    if (u.state === 'fly') return;
    if (u.stun > 0) {
      u.stun -= dt;
      u.act = null;
      return;
    }
    if (u.dash || u.whirl) {
      if (u.whirl && u.foe) go(u, u.foe.x, u.foe.z, u.speed * 0.8, dt);
      return;
    }
    u.pcd -= dt;
    u.next -= dt;
    // who to fight: you first, if you are near
    if (!u.foe || !u.foe.alive || dist(u.foe, u) > 30 || rng.chance(dt * 0.5)) u.foe = null;
    if (!u.foe) {
      const o = closest(u, u.ruler ? 11 : u.timed ? 18 : 12);
      if (o) {
        if (u.state === 'idle') wake(u, o);
        u.foe = o;
      }
    }
    const home = u.by?.alive ? u.by : u.home;
    const far = dist(u, home);
    if (u.state === 'fight' && !u.timed && (!u.foe || far > (u.ruler ? 22 : 30))) {
      u.state = 'back';
      u.act = null;
    }
    if (u.state === 'back') {
      go(u, home.x, home.z, u.speed * 1.2, dt);
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.12 * dt);
      if (far < 3) u.state = 'idle';
      else if (u.foe && far < 12) u.state = 'fight';
      return;
    }
    if (u.state === 'idle' || !u.foe) {
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.04 * dt);
      if (u.ruler) return;
      if (far > 4.5) go(u, home.x, home.z, u.speed * (u.timed ? 1 : 0.7), dt);
      else if (u.stroll) {
        if (go(u, u.stroll.x, u.stroll.z, 1.3, dt) < 0.4) u.stroll = null;
      } else if (rng.chance(dt * 0.25)) u.stroll = { x: home.x + rng.range(-4, 4), z: home.z + rng.range(-4, 4) };
      return;
    }
    const o = u.foe;
    const d = dist(u, o) - o.size * 0.3;
    // lifting its arms for a power
    if (u.act) {
      u.act.t += dt;
      face(u, o, dt * (u.act.t < u.act.wind * 0.7 ? 1 : 0.15));
      if (u.act.t >= u.act.wind) {
        const a = u.act;
        u.act = null;
        u.next = Math.max(u.next, 0.7);
        cast(u, a.id, u.rank, { yaw: u.yaw, target: dist(u, o) < 14 ? o : null });
      }
      return;
    }
    if (u.swing > 0) {
      u.swing -= dt;
      face(u, o, dt);
      if (u.swing <= 0) {
        if (u.k.shot) {
          const a = Math.atan2(o.x + (o.moveX || 0) * 0.15 - u.x, o.z + (o.moveZ || 0) * 0.15 - u.z);
          shoot(u, u.k.shot, a, u.k.shot === 'arrow' ? 17 : 12, u.dmg);
          emit('shoot', { u, kind: u.k.shot });
        } else if (d < u.k.range * Math.sqrt(u.size) + 0.9) hurt(o, u.dmg * rng.range(0.9, 1.1), u, { push: u.ruler ? 6 : 1.5 });
        u.next = u.k.every * rng.range(0.85, 1.2) * (u.ruler ? 0.75 : 1);
      }
      return;
    }
    const id = u.ruler && u.turn ? u.second : u.power;
    const p = POWERS[id];
    // (a simple creature may use its power only now and then; those who serve never do)
    if (u.pcd <= 0 && d < p.range && !u.timed && (id !== 'light' || u.hp < u.maxHp * 0.8 || rng.chance(dt))) {
      u.turn = !u.turn;
      u.pcd = p.cd * (u.ruler ? 0.55 : 1.5) * rng.range(0.9, 1.3);
      u.act = { id, t: 0, wind: p.wind * (u.ruler ? 1.1 : 1.15) };
      emit('wind', { u, id, wind: u.act.wind });
      return;
    }
    const reach = u.k.range * (u.k.shot ? 1 : Math.sqrt(u.size));
    if (u.k.shot) {
      const a = Math.atan2(u.x - o.x, u.z - o.z) + u.side * 0.25;
      if (d > reach || d < reach * 0.45) go(u, o.x + Math.sin(a) * reach * 0.8, o.z + Math.cos(a) * reach * 0.8, u.speed * 0.9, dt);
      else face(u, o, dt);
      if (u.next <= 0 && d < reach + 2) {
        u.swing = 0.42;
        emit('swing', { u, time: 0.42 });
      }
      return;
    }
    const a = Math.atan2(u.x - o.x, u.z - o.z) + u.side * 0.15;
    if (d > reach * 0.85) go(u, o.x + Math.sin(a) * reach * 0.7, o.z + Math.cos(a) * reach * 0.7, u.speed * (d > 6 ? 1.1 : 1), dt);
    else face(u, o, dt);
    if (u.next <= 0 && d < reach + 0.3) {
      u.swing = u.ruler ? 0.5 : 0.38;
      emit('swing', { u, time: u.swing });
    }
  }

  // ---- one step ----
  let raidIn = 30;
  function step(dt, input = {}) {
    sim.t += dt;
    life.time += dt;
    if (you.alive) stepYou(dt, input);
    for (const u of [...units]) if (!u.you) stepUnit(u, dt);
    for (const s of shots) {
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      const o = units.find((x) => x.alive && x.team !== s.u.team && Math.hypot(x.x - s.x, x.z - s.z) < 0.55 * x.size + 0.2 && x.y < 2);
      const wall = solid.some((w) => Math.hypot(w.x - s.x, w.z - s.z) < w.r * 0.8);
      if (o || wall || s.life <= 0) {
        s.life = 0;
        if (s.boom) burst(s.u, s.x, s.z, s.boom, s.dmg, { id: 'fire' });
        else if (o) hurt(o, s.dmg, s.u, { push: 1, src: { x: s.x - s.vx, z: s.z - s.vz } });
      }
    }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].life <= 0) shots.splice(i, 1);
    for (let i = later.length - 1; i >= 0; i--) if ((later[i].t -= dt) <= 0) later.splice(i, 1)[0].go();
    for (let i = clouds.length - 1; i >= 0; i--) {
      const c = clouds[i];
      c.t -= dt;
      c.next -= dt;
      if (c.kind === 'hole') {
        for (const o of near(c.u, c.r, c)) {
          const d = dist(o, c);
          const pull = (o.ruler ? 1.2 : o.you ? 3.4 : 7) * dt;
          if (d > 0.6 && !(o.you && o.roll > 0)) {
            o.x += ((c.x - o.x) / d) * Math.min(pull, d);
            o.z += ((c.z - o.z) / d) * Math.min(pull, d);
          }
        }
        if (c.t <= 0) burst(c.u, c.x, c.z, 3.4, c.dmg, { id: 'hole' });
      } else if (c.next <= 0) {
        c.next = 0.5;
        for (const o of near(c.u, c.r, c)) hurt(o, c.dmg, c.u, { soft: true });
      }
      if (c.t <= 0) clouds.splice(i, 1);
    }
    for (let i = units.length - 1; i >= 0; i--) if (units[i].state === 'gone') units.splice(i, 1);
    // camps fill again when you are away
    for (const c of camps) {
      if (units.some((u) => u.camp === c && u.alive)) c.empty = 0;
      else if ((c.empty += dt) > 55 && dist(you, c) > 22) fill(c);
    }
    // now and then one side goes to war
    raidIn -= dt;
    if (raidIn <= 0) {
      raidIn = rng.range(35, 55);
      const from = camps.filter((c) => units.some((u) => u.camp === c && u.alive && u.state === 'idle') && dist(c, you) > 12);
      const a = from.length && rng.pick(from);
      const to = a && camps.filter((c) => c.team !== a.team && units.some((u) => u.camp === c && u.alive)).sort((x, y) => dist(x, a) - dist(y, a))[0];
      if (to) {
        for (const u of units) if (u.camp === a && u.alive) u.home = { x: to.x, z: to.z };
        emit('raid', { team: a.team, x: to.x, z: to.z });
      }
    }
    if (sim.portal) {
      sim.portal.t += dt;
      if (sim.portal.t > 2 && you.alive && dist(you, sim.portal) < 1.6) sim.over = 'next';
    }
  }
  return sim;
}
