// The rules of one place. No drawing here. 60 steps a second, seeded.
import { A, BLOWS, GATES, harder, KINDS, landOf, POWERS, R } from './data.js';
import { eat, gainMarrow, gainXp, gatesAfter, isGreat, rank, reward, stats } from './run.js';
import { createRng } from './rng.js';

const TAU = Math.PI * 2;
export const wrap = (a) => a - TAU * Math.round(a / TAU);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ROLL = { t: 0.6, safe: [0.03, 0.43], far: 5.4, cost: 17 };
const DRINK = 1.05;
const EAT = 1.15;

// pillars, tombs and broken walls: the same for the rules and the picture
export function layout(run) {
  const rng = createRng(run.seed + run.land * 97 + run.room * 13);
  const great = isGreat(run);
  const solid = [];
  const n = great ? 5 : 9;
  for (let i = 0, tries = 0; i < n && tries < 200; tries++) {
    const a = rng.range(0, TAU);
    const d = great ? rng.range(R * 0.82, R * 0.94) : rng.range(6.5, R * 0.9);
    const o = { x: Math.sin(a) * d, z: Math.cos(a) * d, r: rng.range(0.7, 1.15), kind: rng.int(3), turn: rng.range(0, TAU) };
    if (Math.hypot(o.x, o.z - 15) < 5 || Math.hypot(o.x, o.z + R) < 7.5 || solid.some((s) => dist(s, o) < 4.5)) continue;
    solid.push(o);
    i++;
  }
  return { solid };
}

export function createSim(run, soul) {
  const rng = createRng(run.seed + run.land * 1013 + run.room * 31 + 7);
  const land = landOf(run);
  const hard = harder(run);
  const { solid } = layout(run);
  const events = [];
  const emit = (type, o = {}) => events.push({ type, ...o });
  let st = stats(run, soul);
  let ids = 1;
  const units = [];
  const shots = [];
  const zones = []; // { x, z, r, t: until it bursts, dmg, zone, team }
  const rings = []; // { x, z, at, speed, max, dmg, ring }
  const sim = { t: 0, run, soul, land, units, shots, zones, rings, solid, events, gates: [], won: false, over: null, great: null, intro: 0, still: 0, refresh, step, you: null, st: () => st };

  function spawn(kind, x, z, o = {}) {
    const k = KINDS[kind];
    const hp = Math.round(k.hp * hard.hp * (o.elite ? 2.1 : 1));
    const u = {
      id: ids++, kind, k, team: 'foe', x, z, y: 0, yaw: Math.atan2(-x, 15 - z), hp, maxHp: hp, poise: k.poise * (o.elite ? 1.5 : 1), maxPoise: k.poise * (o.elite ? 1.5 : 1), dmg: hard.dmg * (o.elite ? 1.2 : k.great ? 0.78 + 0.05 * Math.min(2, run.land) : 1.25), h: k.h * (o.elite ? 1.18 : 1), r: 0.42 * (k.h / 1.8) ** 1.1, state: 'wait', t: 0, alive: true, atk: null, cool: rng.range(0.5, 1.6), cds: {}, slow: 0, stun: 0, vx: 0, vz: 0, mx: 0, mz: 0, side: rng.chance(0.5) ? 1 : -1, calm: rng.range(0, 1), phase: 1, ...o,
    };
    units.push(u);
    return u;
  }
  const you = {
    id: 0, you: true, team: 'you', x: 0, z: 15, y: 0, yaw: Math.PI, hp: run.hp ?? st.maxHp, maxHp: st.maxHp, st: st.stamina, maxSt: st.stamina, state: 'free', t: 0, alive: true, h: 1.82, r: 0.4, mx: 0, mz: 0, vx: 0, vz: 0, atk: null, combo: 0, comboT: 0, safe: 0, rest: 0, cds: {}, rage: 0, blade: 0, edge: 0, slow: 0, queue: null, queueT: 0, charge: 0, run: false,
  };
  you.hp = Math.min(you.hp, you.maxHp);
  sim.you = you;
  units.push(you);
  if (isGreat(run)) {
    const kind = run.great[run.land];
    sim.great = spawn(kind, 0, -9, { state: 'sleep', cool: 1 });
    sim.great.yaw = 0;
  } else {
    const list = [...rng.pick(land.packs.slice(Math.max(0, run.room - 2), run.room + 2))];
    if (run.land === 0 && run.room === 1) list.splice(0, 9, 'hollow', 'hollow');
    if (run.land > 2) list.push(rng.pick(land.packs)[0]);
    if (GATES[run.gate]?.hard) {
      list.splice(1, 1);
      const e = spawn(rng.pick(land.elite), 0, -8, { elite: true });
      e.name = `${rng.pick(['Ulric', 'Maren', 'Sable', 'Corvin', 'Isolde', 'Brannoc', 'Theda'])}, ${e.k.name}`;
    }
    list.forEach((k, i) => {
      const a = Math.PI + (i - (list.length - 1) / 2) * 0.75;
      const d = rng.range(6, 11);
      spawn(k, Math.sin(a) * d, Math.cos(a) * d);
    });
  }

  function refresh() {
    const old = st;
    st = stats(run, soul);
    you.maxHp = st.maxHp;
    you.maxSt = st.stamina;
    if (st.maxHp > old.maxHp) you.hp += st.maxHp - old.maxHp;
    run.hp = you.hp;
  }
  const foes = () => units.filter((u) => u.team === 'foe' && u.alive && u.state !== 'broken' && u.state !== 'sleep');
  sim.foes = foes;

  // ---- harm ----
  function hurtYou(dmg, from, { slow = 0, push = 5, src = from } = {}) {
    if (!you.alive || you.state === 'eat' || sim.won) return false;
    if (you.state === 'roll' && you.t > ROLL.safe[0] && you.t < ROLL.safe[1]) {
      if (!you.perfect) {
        you.perfect = true;
        you.edge = 3;
        you.st = Math.min(you.maxSt, you.st + 25);
        emit('perfect', { u: you, from });
        const c = run.scars.cinder;
        if (c) blast(you.x, you.z, 3.6, st.might * 1.6 * c, 'fire', 30);
      }
      return false;
    }
    if (you.safe > 0) return false;
    dmg = dmg * st.armour * (you.rage > 0 ? 0.8 : 1);
    you.hp -= dmg;
    you.slow = Math.max(you.slow, slow);
    you.safe = 0.35;
    you.queue = null;
    const a = Math.atan2(you.x - src.x, you.z - src.z);
    emit('hurt', { u: you, dmg, from });
    if (you.hp <= 0) {
      if (run.scars.last && !run.refused) {
        run.refused = true;
        you.hp = you.maxHp * 0.4;
        you.safe = 2;
        emit('refuse', { u: you });
      } else {
        you.hp = 0;
        you.alive = false;
        you.state = 'dead';
        you.t = 0;
        sim.over = 'dead';
        sim.by = from;
        soul.deaths++;
        emit('dead', { u: you, from });
        return true;
      }
    }
    if (!(you.state === 'blow' && you.atk.heavy && dmg < you.maxHp * 0.25)) {
      you.state = 'hurt';
      you.t = 0;
      you.long = dmg > you.maxHp * 0.28 ? 0.62 : 0.34;
      you.atk = null;
      you.vx = Math.sin(a) * push * (1 + dmg / 30);
      you.vz = Math.cos(a) * push * (1 + dmg / 30);
    }
    return true;
  }
  function hurtFoe(u, dmg, poise, { heavy = false, src = you, soft = false } = {}) {
    if (!u.alive || u.state === 'broken' || u.safe > 0) return false;
    if (u.state === 'sleep' || u.state === 'wait') wake(u);
    // a shield in front
    const front = Math.abs(wrap(Math.atan2(src.x - u.x, src.z - u.z) - u.yaw)) < 1;
    if (u.k.guard && front && !heavy && !soft && (u.state === 'move') && u.stun <= 0) {
      dmg *= 1 - u.k.guard;
      poise *= 0.6;
      emit('block', { u });
    }
    const down = u.state === 'down';
    if (down) dmg *= 1.25;
    u.hp -= dmg;
    emit('hit', { u, dmg, heavy, soft });
    if (run.scars.leech && !soft) you.hp = Math.min(you.maxHp, you.hp + 1.2 * run.scars.leech);
    if (u.hp <= 0) return (fall(u), true);
    if (!down) {
      u.poise -= poise;
      u.calmT = 0;
      if (u.poise <= 0) {
        u.state = 'down';
        u.t = 0;
        u.long = u.k.great ? 3.4 : 2.3;
        u.atk = null;
        u.poise = u.maxPoise;
        emit('down', { u });
      } else if (!u.k.great && !soft && (heavy || !u.atk || u.atk.t < u.atk.wind * 0.45) && u.maxPoise < 60) {
        u.state = 'flinch';
        u.t = 0;
        u.atk = null;
        const a = Math.atan2(u.x - src.x, u.z - src.z);
        u.vx = Math.sin(a) * (heavy ? 6 : 3.5);
        u.vz = Math.cos(a) * (heavy ? 6 : 3.5);
      }
    }
    if (u.k.great && u.phase === 1 && u.hp < u.maxHp * 0.52) {
      u.phase = 2;
      u.state = 'roar';
      u.t = 0;
      u.atk = null;
      u.safe = 2;
      u.poise = u.maxPoise;
      emit('phase', { u });
    }
    return true;
  }
  // no life left: he kneels. Devour him before he turns to ash
  function fall(u) {
    u.hp = 0;
    u.atk = null;
    u.state = 'broken';
    u.t = 0;
    u.stun = 0;
    emit('broken', { u });
    if (u.timed) {
      u.alive = false;
      u.state = 'ash';
    }
  }
  function wake(u) {
    for (const o of units) if (o.team === 'foe' && (o.state === 'wait' || o === u)) {
      o.state = 'move';
      o.t = 0;
    }
  }
  function blast(x, z, r, dmg, zone, poise = 25, slow = 0) {
    emit('burst', { x, z, r, zone, mine: true });
    for (const u of foes()) if (Math.hypot(u.x - x, u.z - z) < r + u.r) {
      if (slow) u.stun = Math.max(u.stun, u.k.great ? slow * 0.35 : slow);
      hurtFoe(u, dmg, poise, { src: { x, z }, soft: true });
    }
  }
  const inArc = (u, o, reach, arc) => {
    const d = dist(u, o) - o.r;
    return d < reach && (d < 0.5 || Math.abs(wrap(Math.atan2(o.x - u.x, o.z - u.z) - u.yaw)) < arc + o.r / Math.max(1, d));
  };

  // ---- you ----
  const near = (d, pick = foes()) => pick.filter((o) => dist(o, you) < d).sort((a, b) => dist(a, you) - dist(b, you));
  // what the jaw can take now: the broken first, then those who reel
  sim.prey = () => near(3.1 + 0.6, units.filter((u) => u.team === 'foe' && u.alive && (u.state === 'broken' || u.state === 'down') && dist(u, you) - u.r < 2.5)).sort((a, b) => (b.state === 'broken') - (a.state === 'broken'))[0];
  function face(input, far = 5) {
    const t = input.target?.alive && dist(input.target, you) < 14 ? input.target : null;
    if (t) return Math.atan2(t.x - you.x, t.z - you.z);
    const want = input.mx || input.mz ? Math.atan2(input.mx, input.mz) : input.yaw;
    const o = near(far, units.filter((u) => u.team === 'foe' && u.alive && u.state !== 'sleep')).map((u) => [u, Math.abs(wrap(Math.atan2(u.x - you.x, u.z - you.z) - want))]).filter(([, a]) => a < 1.2).sort((a, b) => a[1] - b[1])[0];
    return o ? Math.atan2(o[0].x - you.x, o[0].z - you.z) : want;
  }
  function blow(b, input) {
    if (you.st <= 0) return;
    you.st -= b.cost;
    you.rest = 0.55;
    you.yaw = face(input);
    you.state = 'blow';
    you.t = 0;
    you.atk = { ...b, t: 0, hit: new Set(), power: 0, held: !!b.heavy };
    emit('swing', { u: you, heavy: b.heavy });
  }
  function start(what, input) {
    if (what === 'light') {
      if (you.run || you.after > 0) return blow(BLOWS.lunge, input);
      if (you.comboT <= 0) you.combo = 0;
      blow(BLOWS.light[you.combo], input);
      you.combo = (you.combo + 1) % 3;
      you.comboT = 1;
    } else if (what === 'heavy') blow(BLOWS.heavy, input);
    else if (what === 'roll') {
      if (you.st <= 0) return;
      you.st -= ROLL.cost;
      you.rest = 0.5;
      you.state = 'roll';
      you.t = 0;
      you.atk = null;
      you.perfect = false;
      const move = input.mx || input.mz;
      you.dir = move ? Math.atan2(input.mx, input.mz) : you.yaw + Math.PI;
      you.back = !move;
      if (move) you.yaw = you.dir;
      emit('roll', { u: you });
    } else if (what === 'drink') {
      if (run.flasks <= 0) return emit('empty', {});
      you.state = 'drink';
      you.t = 0;
      you.drunk = false;
      emit('drink', { u: you });
    } else if (what === 'eat') {
      const p = sim.prey();
      if (!p) return emit('noprey', {});
      you.state = 'eat';
      you.t = 0;
      you.prey = p;
      you.bit = false;
      you.yaw = Math.atan2(p.x - you.x, p.z - you.z);
      p.held = true;
      emit('eat', { u: p });
    } else cast(Number(what[1]), input);
  }
  function cast(i, input) {
    const id = run.slots[i];
    if (!id) return;
    if (you.cds[id] > 0) return emit('notyet', { i });
    const t = input.target?.alive ? input.target : near(14)[0];
    if (['step', 'pounce', 'drain', 'moon'].includes(id) && !t) return emit('notarget', {});
    you.cds[id] = POWERS[id].cd * st.cool;
    const yaw = face(input, 14);
    const k = 1 + 0.25 * (rank(run, id) - 1);
    const m = st.might * k;
    you.yaw = yaw;
    you.state = 'cast';
    you.t = 0;
    you.long = 0.55;
    you.cast = { id, t: 0.18, yaw, k, m, o: t };
    emit('cast', { u: you, id });
  }
  const ahead = (u, d, yaw = u.yaw) => ({ x: u.x + Math.sin(yaw) * d, z: u.z + Math.cos(yaw) * d });
  function unleash({ id, yaw, k, m, o }) {
    const mine = { team: 'you', from: you };
    if (id === 'grasp') for (const s of [-1, 1]) {
      const p = ahead(you, 1.6, yaw + s * 1.3);
      const h = spawn('hollow', p.x, p.z, { team: 'you', timed: 14, state: 'move', cool: 0.3, dmg: k * st.might / 20 });
      h.hp = h.maxHp = 80 * k;
      emit('rise', { u: h });
    } else if (id === 'charge') you.dash = { t: 0.42, v: 20, yaw, dmg: m * 2.2, hit: new Set(), poise: 70 };
    else if (id === 'quake') for (let i = 0; i < 4; i++) zones.push({ ...ahead(you, 2.2 + i * 2.1, yaw), r: 1.8 + i * 0.25, t: 0.08 + i * 0.11, dmg: m * 1.9, zone: 'rock', poise: 45, ...mine });
    else if (id === 'rage') you.rage = 9;
    else if (id === 'step') {
      emit('blink', { u: you, x: you.x, z: you.z });
      const p = ahead(o, -(o.r + 1.1));
      you.x = p.x;
      you.z = p.z;
      you.yaw = Math.atan2(o.x - you.x, o.z - you.z);
      you.safe = 0.5;
      hurtFoe(o, m * 3.4, 45, { heavy: true });
    } else if (id === 'volley') for (let i = 0; i < 7; i++) shoot(you, 'arrow', yaw + (i - 3) * 0.11, 24, m * 0.75, { team: 'you', poise: 9 });
    else if (id === 'fire') shoot(you, 'fire', yaw, 15, m * 3.6, { team: 'you', boom: 3.2, big: true, poise: 40 });
    else if (id === 'frost') blast(you.x, you.z, 6.5, m * 1.6, 'ice', 20, 2.6 + 0.3 * k);
    else if (id === 'bolt') near(13).slice(0, 5).forEach((f, i) => zones.push({ x: f.x, z: f.z, on: f, r: 1.5, t: 0.15 + i * 0.14, dmg: m * 2.3, zone: 'bolt', poise: 30, ...mine }));
    else if (id === 'drain') {
      hurtFoe(o, m * 2.6, 25, { heavy: true });
      you.hp = Math.min(you.maxHp, you.hp + m * 1.3);
      emit('drain', { u: o });
    } else if (id === 'pounce') you.leap = { x0: you.x, z0: you.z, o, t: 0, dmg: m * 2.8 };
    else if (id === 'blade') you.blade = 10;
    else if (id === 'moon') for (let i = 0; i < 6; i++) {
      const a = yaw + (i - 2.5) * 0.22;
      shoot({ ...you, ...ahead(you, -1 - (i % 2)) }, 'moon', a, 13, m * 1.7, { team: 'you', through: true, lives: 1.9, homing: 1.3, r: 0.9, poise: 22 });
    } else if (id === 'still') sim.still = 3.2 + 0.5 * k;
    else if (id === 'roots') for (let l = 0; l < 8; l++) for (let i = 0; i < 6; i++) zones.push({ ...ahead(you, 1.8 + i * 1.7, yaw + (l * TAU) / 8), r: 1.25, t: 0.06 + i * 0.07, dmg: m * 2, zone: 'root', poise: 35, ...mine });
    else if (id === 'hole') zones.push({ ...ahead(you, 5, yaw), r: 6.5, t: 2.4, dmg: m * 5.5, zone: 'hole', poise: 60, pull: 7, ...mine });
  }
  function shoot(u, kind, yaw, speed, dmg, o = {}) {
    const p = { x: u.x + Math.sin(yaw) * (u.r + 0.5), z: u.z + Math.cos(yaw) * (u.r + 0.5) };
    shots.push({ kind, team: 'foe', from: u, ...p, y: Math.min(1.5, u.h * 0.6), yaw, speed, dmg, life: o.lives || 1.9, r: 0.35, poise: 10, hit: new Set(), ...o });
    emit('shoot', { u, kind });
  }
  function strike(a) {
    const rage = you.rage > 0 ? 1.5 : 1;
    const held = a.heavy ? 1 + 0.75 * a.power : 1;
    const third = a.end ? 1 + 0.45 * (run.scars.third || 0) : 1;
    const dmg = st.dmg * a.k * held * third * rage * (you.edge > 0 ? 1.5 : 1) * (you.blade > 0 ? 1.45 : 1);
    for (const u of foes()) {
      if (a.hit.has(u) || !inArc(you, u, a.reach * st.reach, a.arc)) continue;
      a.hit.add(u);
      if (a.heavy && run.scars.chill) u.slow = Math.max(u.slow, 3);
      if (hurtFoe(u, dmg * rng.range(0.95, 1.05), a.poise * held, { heavy: a.heavy || a.end })) {
        for (const id in you.cds) you.cds[id] -= 0.35;
        emit('struck', { u, heavy: a.heavy || a.end, edge: you.edge > 0 });
      }
    }
  }
  function youStep(dt, input) {
    const u = you;
    u.t += dt;
    for (const k of ['safe', 'rage', 'blade', 'edge', 'slow', 'comboT', 'queueT', 'after']) u[k] = Math.max(0, (u[k] || 0) - dt);
    for (const id in u.cds) u.cds[id] -= dt;
    if ((u.rest -= dt) <= 0 && !u.run) u.st = Math.min(u.maxSt, u.st + st.regen * dt * (u.state === 'free' ? 1 : 0.6));
    if (!u.alive) return;
    for (const k in input.press) if (input.press[k]) {
      u.queue = k;
      u.queueT = 0.32;
    }
    if (u.queueT <= 0) u.queue = null;
    const speed = (u.rage > 0 ? 6 : 5) * (u.slow > 0 ? 0.6 : 1);
    const len = Math.min(1, Math.hypot(input.mx, input.mz));
    const a = len ? Math.atan2(input.mx, input.mz) : 0;
    let vx = 0;
    let vz = 0;
    u.run = false;
    const go = () => {
      if (!u.queue) return false;
      const q = u.queue;
      u.queue = null;
      const was = u.state;
      start(q, input);
      return u.state !== was || u.t === 0;
    };
    if (u.state === 'free') {
      if (!go()) {
        // roll held on: run
        u.run = !!input.hold.roll && len > 0.5 && u.st > 1;
        if (u.run) {
          u.st -= 13 * dt;
          u.rest = 0.3;
        }
        const v = u.run ? speed * 1.55 : speed * (0.35 + 0.65 * len);
        if (len) {
          vx = Math.sin(a) * v;
          vz = Math.cos(a) * v;
        }
        const lock = input.target?.alive && !u.run;
        if (lock || len) {
          const want = lock ? Math.atan2(input.target.x - u.x, input.target.z - u.z) : a;
          u.yaw = wrap(u.yaw + clamp(wrap(want - u.yaw), -14 * dt, 14 * dt));
        }
      }
    } else if (u.state === 'roll') {
      const k = Math.min(1, u.t / ROLL.t);
      const v = (ROLL.far / ROLL.t) * 1.5 * (1 - k * 0.66) * (u.back ? 0.75 : 1);
      vx = Math.sin(u.dir) * v;
      vz = Math.cos(u.dir) * v;
      if (u.t >= ROLL.t) {
        u.state = 'free';
        u.after = 0.18;
      }
    } else if (u.state === 'blow') {
      const b = u.atk;
      const fast = u.rage > 0 ? 1.3 : 1;
      // a heavy blow waits while you hold the button
      if (b.held && input.hold.heavy && b.t >= b.wind * 0.7 && b.power < 1) {
        b.power = Math.min(1, b.power + dt / 0.75);
        u.yaw = wrap(u.yaw + clamp(wrap(face(input) - u.yaw), -4 * dt, 4 * dt));
        if (b.power >= 1) emit('full', { u });
      } else {
        if (b.t >= b.wind * 0.7) b.held = false;
        b.t += dt * fast;
      }
      const on = b.t >= b.wind && b.t < b.wind + b.act;
      if (b.t > b.wind * 0.55 && b.t < b.wind + b.act) {
        const o = input.target?.alive ? input.target : near(6)[0];
        const room = o ? dist(u, o) - o.r - u.r - 0.25 : 9;
        const v = Math.min((b.move * (1 + b.power * 0.8)) / (b.wind * 0.45 + b.act), Math.max(0, room) * 12);
        vx = Math.sin(u.yaw) * v;
        vz = Math.cos(u.yaw) * v;
      }
      if (on && !b.cut) {
        b.cut = true;
        emit('cut', { u, heavy: b.heavy, power: b.power });
        if (u.blade > 0) shoot(u, 'wave', u.yaw, 16, st.might * 1.1 * (1 + 0.25 * (rank(run, 'blade') - 1)), { team: 'you', through: true, lives: 0.8, r: 1, poise: 12 });
      }
      if (on) strike(b);
      const done = b.t - b.wind - b.act;
      if (done > b.free && u.queue && (u.queue !== 'light' || done > b.free)) go();
      else if (done > 0.04 && u.queue === 'roll') go();
      else if (done > b.rec) {
        u.state = 'free';
        u.atk = null;
      }
    } else if (u.state === 'hurt') {
      if (u.t > u.long) u.state = 'free';
      else if (u.t > u.long * 0.6 && u.queue === 'roll') go();
    } else if (u.state === 'drink') {
      if (len) {
        vx = Math.sin(a) * speed * 0.35;
        vz = Math.cos(a) * speed * 0.35;
      }
      if (!u.drunk && u.t > 0.62) {
        u.drunk = true;
        run.flasks--;
        u.hp = Math.min(u.maxHp, u.hp + 30 + u.maxHp * 0.25);
        emit('healed', { u });
      }
      if (u.t > DRINK) u.state = 'free';
    } else if (u.state === 'eat') {
      const p = u.prey;
      const d = dist(u, p);
      const stop = p.r + 0.85;
      if (d > stop && u.t < 0.35) {
        u.x += ((p.x - u.x) / d) * Math.min(d - stop, 10 * dt);
        u.z += ((p.z - u.z) / d) * Math.min(d - stop, 10 * dt);
      }
      if (!u.bit && u.t > 0.62) {
        u.bit = true;
        p.held = false;
        if (p.state === 'broken') swallow(p);
        else {
          // torn, not dead
          const dmg = st.dmg * (p.k.great ? 5 : 6.5) * (1 + 0.5 * (run.scars.rip || 0));
          u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.05 * (1 + (run.scars.maw || 0)));
          emit('rip', { u: p, dmg });
          p.state = 'move';
          p.cool = 0.9;
          hurtFoe(p, dmg, 0, { heavy: true });
        }
      }
      if (u.t > EAT) {
        u.state = 'free';
        u.safe = 0.5;
      }
    } else if (u.state === 'cast') {
      u.cast.t -= dt;
      if (u.cast.t <= 0 && !u.cast.done) {
        u.cast.done = true;
        unleash(u.cast);
      }
      if (u.t > u.long && !u.leap && !u.dash) u.state = 'free';
    }
    if (u.dash) {
      const d = u.dash;
      u.safe = 0.1;
      vx = Math.sin(d.yaw) * d.v;
      vz = Math.cos(d.yaw) * d.v;
      for (const o of foes()) if (!d.hit.has(o) && dist(o, u) < o.r + 1.3) {
        d.hit.add(o);
        hurtFoe(o, d.dmg, d.poise, { heavy: true });
      }
      if ((d.t -= dt) <= 0) u.dash = null;
    }
    if (u.leap) {
      const l = u.leap;
      l.t += dt / 0.5;
      u.safe = 0.1;
      const k = Math.min(1, l.t);
      const ex = l.o.x - Math.sin(u.yaw) * (l.o.r + 0.8);
      const ez = l.o.z - Math.cos(u.yaw) * (l.o.r + 0.8);
      u.x = l.x0 + (ex - l.x0) * k;
      u.z = l.z0 + (ez - l.z0) * k;
      u.y = Math.sin(k * Math.PI) * 2.6;
      if (k >= 1) {
        u.y = 0;
        u.leap = null;
        blast(u.x + Math.sin(u.yaw), u.z + Math.cos(u.yaw), 2.6, l.dmg, 'rock', 45);
      }
    }
    u.mx = vx;
    u.mz = vz;
    u.x += (vx + u.vx) * dt;
    u.z += (vz + u.vz) * dt;
    u.vx *= Math.exp(-8 * dt);
    u.vz *= Math.exp(-8 * dt);
  }
  function swallow(p) {
    p.alive = false;
    p.state = 'eaten';
    p.t = 0;
    run.eaten++;
    const got = eat(run, soul, p.k.power);
    you.hp = Math.min(you.maxHp, you.hp + you.maxHp * (p.k.great ? 1 : 0.07 * (1 + 0.8 * (run.scars.maw || 0))));
    if (run.scars.feast) you.cds = {};
    const m = Math.round((p.k.great ? 70 : p.elite ? 22 : 4 + p.k.xp * 0.2) * (1 + run.land * 0.35));
    gainMarrow(run, soul, m);
    emit('eaten', { u: p, id: p.k.power, marrow: m, ...got });
    if (p.k.great) {
      soul.slain[p.kind] = (soul.slain[p.kind] || 0) + 1;
      if (p.kind === 'hunger') soul.wins++;
    }
    const ups = gainXp(run, p.k.xp * (p.elite ? 2 : 1));
    if (ups) {
      refresh();
      emit('level', { lvl: run.lvl });
    }
  }

  // ---- them ----
  function choose(u, d) {
    const list = u.k.moves.map((id) => A[id]).filter((m) => d - u.r >= m.min - 0.5 && d - u.r <= m.max && !(u.cds[m.id] > 0) && (!m.late || u.phase > 1) && m.id !== u.last);
    if (!list.length) return null;
    // the blows of the second half come more often
    return rng.pick(list.flatMap((m) => (m.late ? [m, m] : [m])));
  }
  function attack(u, m, o) {
    u.state = 'attack';
    u.t = 0;
    u.last = m.id;
    if (m.cool) u.cds[m.id] = m.cool;
    const fast = u.phase > 1 ? 1.12 : 1;
    u.atk = { ...m, t: 0, wind: m.wind / fast, rec: (m.rec + (m.next ? 0 : m.rest || 0)) / fast, hit: new Set(), o, shotsLeft: 0 };
    emit('wind', { u, m });
  }
  const hurt = (u, o, dmg, opt) => (o.you ? hurtYou(dmg * u.dmg, u, opt) : harmAlly(o, dmg * u.dmg));
  function harmAlly(o, dmg) {
    o.hp -= dmg;
    emit('hit', { u: o, dmg, soft: true });
    if (o.hp <= 0) fall(o);
    return true;
  }
  const marks = (u) => (u.team === 'foe' ? units.filter((o) => o.team === 'you' && o.alive) : foes());
  function land_(u, a) {
    const o = a.o;
    const yaw = u.yaw;
    const p = a.ahead ? ahead(u, a.ahead * (u.h / (u.k.great ? 3.9 : 2.35))) : u;
    emit('cut', { u, m: a });
    if (a.kind === 'slam' || a.kind === 'leap') {
      emit('burst', { x: p.x, z: p.z, r: a.r, zone: a.quake ? 'rock' : 'dust', u });
      for (const q of marks(u)) if (Math.hypot(q.x - p.x, q.z - p.z) < a.r + q.r * 0.5) u.team === 'you' ? hurtFoe(q, a.dmg * u.dmg, 20, { src: u }) : hurt(u, q, a.dmg, { push: 8, src: p });
    }
    if (a.kind === 'shot') for (let i = 0; i < (a.n || 1); i++) shoot(u, a.shot, yaw + (a.n > 1 ? (i / (a.n - 1) - 0.5) * a.spread : 0), a.speed, a.dmg * u.dmg, { homing: a.homing, boom: a.boom, slow: a.slow, lives: a.lives, r: a.shot === 'moon' ? 0.8 : u.k.great ? 0.45 : 0.3, big: u.k.great });
    if (a.kind === 'wave') shoot(u, 'wave', yaw, a.speed, a.dmg * u.dmg * 0.9, { lives: 1.7, r: 1.15, through: true, big: true });
    if (a.kind === 'ring') for (let i = 0; i < (a.n || 1); i++) rings.push({ x: u.x, z: u.z, at: -(i * (a.gap || 0)) * a.speed, speed: a.speed, max: a.wide, dmg: a.dmg * u.dmg, ring: a.ring, slow: a.slow, from: u, hit: false });
    if (a.kind === 'rain') for (let i = 0; i < a.n; i++) {
      const lead = i % 3 === 0;
      const s = lead ? 0 : rng.range(1.5, 6);
      const w = rng.range(0, TAU);
      zones.push({ x: o.x + o.mx * 0.3 + Math.sin(w) * s, z: o.z + o.mz * 0.3 + Math.cos(w) * s, late: lead ? o : null, r: a.r, t: a.delay + i * (a.gap || 0.05), long: a.delay, dmg: a.dmg * u.dmg, zone: a.zone, team: 'foe', from: u });
    }
    if (a.kind === 'line') for (let l = 0; l < a.lines; l++) for (let i = 0; i < a.n; i++) zones.push({ ...ahead(u, u.r + 1.2 + i * 2, yaw + (a.spread > 6 ? (l * TAU) / a.lines : (l / (a.lines - 1) - 0.5) * a.spread)), r: a.r, t: a.delay + i * a.gap, long: a.delay, dmg: a.dmg * u.dmg, zone: a.zone, team: 'foe', from: u });
    if (a.kind === 'summon') for (let i = 0; i < a.n && foes().length < 7; i++) {
      const q = ahead(u, 2.4, yaw + (i ? 1.2 : -1.2));
      const h = spawn(a.who, q.x, q.z, { state: 'move', cool: 1.2, raised: true });
      h.hp = h.maxHp = Math.round(h.maxHp * 0.6);
      emit('rise', { u: h });
    }
    if (a.kind === 'maw') {
      emit('burst', { x: u.x, z: u.z, r: a.r, zone: 'hole', u });
      if (dist(you, u) < a.r + 0.6 && hurt(u, you, a.dmg, { push: 10 })) {
        u.hp = Math.min(u.maxHp, u.hp + u.maxHp * a.heal);
        emit('drain', { u: you, to: u });
      }
    }
  }
  function foeStep(u, dt) {
    u.t += dt;
    u.safe = Math.max(0, (u.safe || 0) - dt);
    for (const id in u.cds) u.cds[id] -= dt;
    u.slow = Math.max(0, u.slow - dt);
    u.mx = u.mz = 0;
    u.x += u.vx * dt;
    u.z += u.vz * dt;
    u.vx *= Math.exp(-9 * dt);
    u.vz *= Math.exp(-9 * dt);
    if (u.timed && (u.timed -= dt) <= 0) return fall(u);
    if (u.state === 'eaten' || u.state === 'ash' || u.held || u.state === 'sleep') return;
    if (u.state === 'broken') {
      if (!u.k.great && u.t > (u.elite ? 20 : 7)) {
        u.alive = false;
        u.state = 'ash';
        u.t = 0;
        gainMarrow(run, soul, 2);
        emit('ash', { u });
      }
      return;
    }
    if (u.stun > 0) {
      u.stun -= dt;
      return;
    }
    if (sim.still > 0 && u.team === 'foe') return;
    if (u.slow > 0) dt *= 0.55;
    u.calmT = (u.calmT || 0) + dt;
    if (u.calmT > 3.5) u.poise = Math.min(u.maxPoise, u.poise + u.maxPoise * 0.25 * dt);
    if (u.state === 'wait') {
      if (dist(u, you) < 12.5) wake(u);
      return;
    }
    if (u.state === 'down') {
      if (u.t > u.long) {
        u.state = 'move';
        u.cool = 0.3;
      }
      return;
    }
    if (u.state === 'flinch') {
      if (u.t > 0.42) {
        u.state = 'move';
        u.cool = Math.min(u.cool, 0.5);
      }
      return;
    }
    if (u.state === 'roar') {
      if (u.t > 2) {
        u.state = 'move';
        u.cool = 0.2;
      }
      return;
    }
    const mates = marks(u);
    if (!mates.length) return;
    let o = u.foe?.alive && mates.includes(u.foe) ? u.foe : null;
    if (!o || (u.calm -= dt) < 0) {
      u.calm = 1.5;
      o = mates.sort((a, b) => dist(a, u) - dist(b, u))[0];
      if (u.team === 'foe' && u.k.great) o = you;
      u.foe = o;
    }
    const d = dist(u, o);
    const to = Math.atan2(o.x - u.x, o.z - u.z);
    const turn = (v) => (u.yaw = wrap(u.yaw + clamp(wrap(to - u.yaw), -v * dt, v * dt)));
    const go = (yaw, v) => {
      u.mx = Math.sin(yaw) * v;
      u.mz = Math.cos(yaw) * v;
      u.x += u.mx * dt;
      u.z += u.mz * dt;
    };
    if (u.state === 'attack') {
      const a = u.atk;
      const was = a.t;
      a.t += dt;
      if (a.t < a.wind) {
        turn(a.t < a.wind * 0.72 ? (u.k.great ? 3.6 : 4.2) : 0.9);
        if (a.pull) {
          const g = a.pull * 0.5 * clamp(1.6 - d / 14, 0, 1);
          if (you.state !== 'roll') {
            you.x -= Math.sin(to) * g * dt;
            you.z -= Math.cos(to) * g * dt;
          }
        }
        if (a.kind === 'blink' && !a.gone && a.t > a.wind * 0.4) {
          a.gone = true;
          emit('blink', { u, x: u.x, z: u.z });
          const p = ahead(o, -(u.r + o.r + (u.k.great ? 1.8 : 1)), o.you ? o.yaw : to);
          u.x = p.x;
          u.z = p.z;
          u.yaw = Math.atan2(o.x - u.x, o.z - u.z);
        }
        if (a.kind === 'leap' && !a.to && a.t > a.wind * 0.85) {
          const s = Math.max(0, d - u.r - 0.4);
          a.to = { x0: u.x, z0: u.z, x: u.x + Math.sin(to) * s + o.mx * 0.25, z: u.z + Math.cos(to) * s + o.mz * 0.25 };
        }
        if (a.move && a.t > a.wind * 0.75 && a.kind !== 'leap' && d > u.r + o.r + 0.5) go(u.yaw, (a.move / (a.wind * 0.25 + a.act)) * 0.8);
      } else if (a.t < a.wind + a.act) {
        const k = (a.t - a.wind) / a.act;
        if (was < a.wind && !['leap'].includes(a.kind)) land_(u, a);
        if (a.kind === 'leap') {
          u.x = a.to.x0 + (a.to.x - a.to.x0) * k;
          u.z = a.to.z0 + (a.to.z - a.to.z0) * k;
          u.y = Math.sin(k * Math.PI) * (a.high || 1.3);
        } else if (a.kind === 'charge') {
          turn(1.1);
          go(u.yaw, a.speed);
          if (Math.hypot(u.x, u.z) > R - 1.5) a.t = a.wind + a.act;
          for (const q of mates) if (!a.hit.has(q) && dist(q, u) < a.reach) {
            a.hit.add(q);
            u.team === 'you' ? hurtFoe(q, a.dmg * u.dmg, 20, { src: u }) : hurt(u, q, a.dmg, { push: 9 });
          }
        } else if (a.reach) {
          if (a.move && (d > u.r + o.r + 0.4)) go(u.yaw, (a.move / (a.wind * 0.25 + a.act)) * 0.9);
          for (const q of mates) if (!a.hit.has(q) && inArc(u, q, a.reach * (u.elite ? 1.12 : 1), a.arc)) {
            if (u.team === 'you') {
              a.hit.add(q);
              hurtFoe(q, a.dmg * u.dmg, 14, { src: u });
            } else if (hurt(u, q, a.dmg, { slow: a.slow }) || !q.you) a.hit.add(q);
          }
        }
      } else {
        if (a.kind === 'leap' && u.y) {
          u.y = 0;
          land_(u, a);
        }
        if (a.t > a.wind + a.act + a.rec) {
          const n = a.next && A[a.next];
          if (n && d < (n.max || 9) + 6 && (u.phase > 1 || !n.late)) attack(u, n, o);
          else {
            u.state = 'move';
            u.cool = u.k.great ? rng.range(0.25, 0.9) / u.phase : rng.range(0.7, 1.9) * (u.elite ? 0.6 : 1);
          }
        }
      }
      return;
    }
    // walking: near, or around you while another one fights
    turn(u.k.great ? 4 : 6);
    u.cool -= dt;
    const busy = u.team === 'foe' && units.filter((q) => q.team === 'foe' && q.state === 'attack').length >= (u.k.great ? 9 : run.land + run.room < 3 ? 1 : 2);
    if (u.cool <= 0 && !busy && Math.abs(wrap(to - u.yaw)) < 0.7) {
      const m = choose(u, d);
      if (m) return attack(u, m, o);
    }
    const sp = u.k.speed * (u.phase > 1 ? 1.15 : 1);
    const best = u.k.far || (busy && !u.k.great ? 4.6 : u.r + o.r + 1.1);
    if (d > best + 0.6) go(to + (busy ? u.side * 0.5 : 0), sp * (d > 7 || u.k.beast ? 1.25 : 0.85));
    else if (d < best - 1.6) go(to + Math.PI, sp * 0.6);
    else if (u.k.great ? u.cool > 0.2 : true) go(to + u.side * 1.57, sp * 0.42);
    if (rng.chance(dt * 0.3)) u.side *= -1;
  }

  function collide(u) {
    if (u.y > 0.5) return;
    for (const s of solid) {
      const d = dist(u, s);
      const m = u.r + s.r;
      if (d < m && d > 0) {
        if (u.k?.great) continue;
        u.x = s.x + ((u.x - s.x) / d) * m;
        u.z = s.z + ((u.z - s.z) / d) * m;
      }
    }
    const e = Math.hypot(u.x, u.z);
    if (e > R - u.r) {
      u.x *= (R - u.r) / e;
      u.z *= (R - u.r) / e;
    }
  }
  function step(dt, input) {
    sim.t += dt;
    run.time += dt;
    if (sim.great?.state === 'sleep' && dist(sim.great, you) < 17) {
      // the great one rises: nobody can touch anybody for a moment
      sim.great.state = 'roar';
      sim.great.t = 0;
      sim.great.safe = 2;
      sim.intro = 2.6;
      emit('great', { u: sim.great });
    }
    sim.intro = Math.max(0, sim.intro - dt);
    sim.still = Math.max(0, sim.still - dt);
    youStep(dt, input);
    for (const u of [...units]) if (!u.you) foeStep(u, dt);
    for (const u of units) if (u.alive) collide(u);
    // nobody stands in anybody
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i];
      const b = units[j];
      if (!a.alive || !b.alive || a.y > 0.6 || b.y > 0.6 || (a.you && (a.state === 'roll' || a.leap))) continue;
      const d = dist(a, b);
      const m = (a.r + b.r) * 0.95;
      if (d < m && d > 0.001) {
        const w = a.r / (a.r + b.r);
        const px = ((a.x - b.x) / d) * (m - d);
        const pz = ((a.z - b.z) / d) * (m - d);
        a.x += px * (1 - w);
        a.z += pz * (1 - w);
        b.x -= px * w;
        b.z -= pz * w;
      }
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (sim.still > 0 && s.team === 'foe') continue;
      const aim = s.team === 'foe' ? you : foes().filter((u) => !s.hit.has(u)).sort((a, b) => dist(a, s) - dist(b, s))[0];
      if (s.homing && aim) s.yaw = wrap(s.yaw + clamp(wrap(Math.atan2(aim.x - s.x, aim.z - s.z) - s.yaw), -s.homing * dt, s.homing * dt));
      s.x += Math.sin(s.yaw) * s.speed * dt;
      s.z += Math.cos(s.yaw) * s.speed * dt;
      s.life -= dt;
      let end = s.life <= 0 || Math.hypot(s.x, s.z) > R + 3 || (!s.through && solid.some((o) => dist(o, s) < o.r));
      for (const o of s.team === 'foe' ? units.filter((u) => u.team === 'you' && u.alive) : foes()) {
        if (s.hit.has(o) || dist(o, s) > o.r + s.r + 0.1) continue;
        if (s.boom) {
          end = true;
          break;
        }
        if (o.you ? hurtYou(s.dmg, s.from, { slow: s.slow, src: { x: s.x - Math.sin(s.yaw), z: s.z - Math.cos(s.yaw) } }) : s.team === 'you' ? hurtFoe(o, s.dmg, s.poise, { src: s, soft: true }) : harmAlly(o, s.dmg)) {
          s.hit.add(o);
          if (!s.through) end = true;
        } else if (o.you && !s.through) s.hit.add(o);
      }
      if (end) {
        shots.splice(i, 1);
        if (s.boom) {
          if (s.team === 'you') blast(s.x, s.z, s.boom, s.dmg, 'fire', s.poise);
          else {
            emit('burst', { x: s.x, z: s.z, r: s.boom, zone: 'fire' });
            if (dist(you, s) < s.boom + 0.3) hurtYou(s.dmg, s.from, { src: s });
          }
        } else emit('spent', { s });
      }
    }
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i];
      if (sim.still > 0 && z.team === 'foe') continue;
      z.t -= dt;
      if (z.on?.alive) (z.x = z.on.x), (z.z = z.on.z);
      // the first of a rain follows you until shortly before
      if (z.late && z.t > z.long * 0.55) (z.x = z.late.x + z.late.mx * 0.25), (z.z = z.late.z + z.late.mz * 0.25);
      if (z.pull) for (const u of foes()) {
        const d = dist(u, z);
        if (d < z.r + 2 && d > 0.6) {
          const g = z.pull * (u.k.great ? 0.12 : 1);
          u.x += ((z.x - u.x) / d) * g * dt;
          u.z += ((z.z - u.z) / d) * g * dt;
          u.slow = 0.3;
        }
      }
      if (z.t > 0) continue;
      zones.splice(i, 1);
      if (z.team === 'you') blast(z.x, z.z, z.zone === 'hole' ? 4 : z.r, z.dmg, z.zone, z.poise);
      else {
        emit('burst', { x: z.x, z: z.z, r: z.r, zone: z.zone });
        for (const o of units) if (o.team === 'you' && o.alive && dist(o, z) < z.r + o.r * 0.4) o.you ? hurtYou(z.dmg, z.from, { src: z }) : harmAlly(o, z.dmg);
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      if (sim.still > 0) break;
      r.at += r.speed * dt;
      if (r.at > r.max) {
        rings.splice(i, 1);
        continue;
      }
      if (r.at > 0 && !r.hit && Math.abs(dist(you, r) - r.at) < 0.45) {
        // (a wave passes once: rolling through it is enough)
        hurtYou(r.dmg, r.from, { slow: r.slow, src: r });
        r.hit = true;
      }
    }
    for (let i = units.length - 1; i >= 0; i--) if (!units[i].you && !units[i].alive && units[i].t > 1.6) units.splice(i, 1);
    if (!sim.won && you.alive && !units.some((u) => u.team === 'foe' && u.alive)) {
      sim.won = true;
      shots.length = zones.length = rings.length = 0;
      const got = isGreat(run) ? 'great' : reward(run, soul);
      if (got === 'great') {
        run.owed += 1;
        run.flasks = run.cups;
      }
      soul.best = Math.max(soul.best, run.land * 5 + run.room);
      refresh();
      if (got === 'blood') you.hp = you.maxHp;
      const list = gatesAfter(run, rng);
      sim.gates = list.map((gate, i) => ({ gate, x: list.length > 1 ? (i ? 5 : -5) : 0, z: -R + 2.2 }));
      emit('won', { got });
    }
    if (sim.won && sim.t > 0.5 && you.state !== 'eat') for (const g of sim.gates) if (Math.hypot(g.x - you.x, g.z - you.z) < 1.9 && !run.owed) {
      run.hp = you.hp;
      sim.over = 'next';
      sim.next = g.gate;
    }
    run.hp = you.hp;
  }
  return sim;
}
