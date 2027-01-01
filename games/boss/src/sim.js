// One night in the hall: the rules, with no picture and no sound (pure, seeded, 60 steps a second).
//   const sim = createNight(run, { seed });
//   sim.step(dt, input)    input: { mx, mz (where to walk, world), yaw (where you look), target (the hero you are locked on, or none), hold: {attack: bool} }
//   sim.events             what happened, for the view, the sound and the words (the reader empties it)
//   sim.over               null | 'won' | 'fell'
//   sim.finish()           gives the run back with the night in it
import { ATTACK_IDS, BOSS, CLASSES, DOORS, HALL, MAX_IN_HALL, PILLARS, TAP, ATTACKS } from './data.js';
import { attackOf, late, makeParty } from './run.js';
import { createHabits, fade, see, teach } from './knowledge.js';
import { createRng } from './rng.js';
import { POWER_IDS, QUIRK_IDS, QUIRKS, TWISTS, twistOf } from './weird.js';
import { createWays, GATE_TIME, goldOf, WALL_TIME, wallBox } from './dungeon.js';

const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const FRONT = -HALL.z + 4.2; // the throne's steps

const SAY_HABIT = {
  open: { sweep: 'It opens with the sweep!', slam: 'It opens with the slam!', leap: 'It jumps first. Move!', breath: 'Fire first. Spread out!', hands: 'Watch the floor first!' },
  after: { sweep: 'The sweep comes next!', slam: 'It always slams now!', leap: 'Now it leaps!', breath: 'Now the fire!', hands: 'Now the hands!' },
};
const SAY_LEARN = {
  sweep: 'Duck when it draws back!', slam: 'It lifts the blade, then roll!', leap: 'Never stand still for the leap!', breath: 'Spread out for the fire!', hands: 'Leave the ground that glows!', fake: 'It is bluffing. Wait for it!', trap: 'Mind the plates in the floor!',
};
const SAY_FLEE = ['I will tell them everything!', 'They must hear of this!', 'Run! I know how it fights!', 'I am getting out!'];

export function createNight(run, { seed = run.seed + run.night * 7919, party = null, weird = false } = {}) {
  const rng = createRng(seed);
  const habits = createHabits(run.habits);
  habits.startNight();
  const town = { ...run.town };
  const atk = Object.fromEntries(run.owned.map((a) => [a, attackOf(run, a)]));
  const events = [];
  const emit = (type, o = {}) => events.push({ type, ...o });
  // the odd things have dice of their own, so a night without them stays the same night
  const odd = createRng(seed ^ 0x77a1);
  const twist = weird ? twistOf(run) : 'quiet';
  const tw = TWISTS[twist];
  let came = party || makeParty(run, rng);
  if (twist === 'giants') came = came.filter((_, i) => i % 2 === 0);
  const all = came.map((h, i) => ({
    ...h, id: i, c: { ...CLASSES[h.kind] }, w: null, size: 1, gold: 1, push: 1, seen: { ...h.seen },
    x: 0, z: 0, y: 0, yaw: Math.PI, vx: 0, vz: 0, vy: 0, state: 'wait', t: 0, alive: true, out: false,
    base: { hp: h.maxHp, dmg: h.dmg, brave: h.brave }, next: rng.range(0.3, 1.4), plan: null, side: rng.chance(0.5) ? 1 : -1, slow: 0, healIn: rng.range(3, 6), fleeing: false, punish: false, stumble: 0,
  }));
  const waiting = [...all];
  const boss = { x: 0, z: FRONT + 4.6, y: 0, yaw: 0, hp: run.maxHp, maxHp: run.maxHp, act: null, cds: Object.fromEntries(ATTACK_IDS.map((a) => [a, 0])), quick: 0, moving: 0, buffer: null, power: null, powerT: 0, reach: 1, size: 1, pace: 1 };
  // what stands in the hall
  const of = (k) => run.things.filter((t) => t.k === k);
  const traps = of('spikes').map((t) => ({ x: t.x, z: t.z, arm: 0, fire: -1 }));
  const walls = of('wall').map((t) => ({ x: t.x, z: t.z, r: t.r, left: WALL_TIME, full: WALL_TIME }));
  const tars = of('tar').map((t) => ({ x: t.x, z: t.z }));
  const towers = of('tower').map((t) => ({ x: t.x, z: t.z, next: rng.range(0.5, 2) }));
  const gates = {};
  for (const d of DOORS) {
    const n = of('gate').filter((t) => t.door === d.name).length;
    gates[d.name] = { n, left: n * GATE_TIME, full: n * GATE_TIME, x: d.x, z: d.z };
  }
  const grow = 1 + 0.055 * (late(run.night) - 1);
  const minions = [...of('soldier'), ...of('mage')].map((t, i) => {
    const hp = (t.k === 'soldier' ? 56 : 36) * grow;
    return { id: `m${i}`, kind: t.k, x: t.x, z: t.z, home: { x: t.x, z: t.z }, y: 0, yaw: 0, hp, maxHp: hp, alive: true, next: rng.range(0.4, 1.4), swing: 0, t: 0, moveX: 0, moveZ: 0 };
  });
  const ways = createWays(walls);
  const doorWay = {};
  let bossWay = null;
  let bossWayAt = -1;
  const used = new Set();
  const stats = { kills: 0, escaped: 0, fooled: 0, bestFool: 0, bestBlow: 0, taken: 0, doorKill: 0, wiseKill: 0, dodged: 0, size: all.length, gold: 0, minionKills: 0 };
  const fates = [];
  const sim = { t: 0, run, boss, heroes: [], all, waiting, shots: [], traps, walls, tars, towers, gates, minions, events, over: null, killer: null, stats, fates, town, atk, step, finish, area, habits, weird, twist, change };
  let enterIn = 0.9;
  let endIn = -1;
  let prevHold = {};
  let sayAt = 0;
  let firstHit = false;

  if (twist === 'ears') for (const h of all) for (const k in h.know) h.know[k] *= 0.5;
  // ---- the weird ones ----
  function change(h, id) {
    const q = QUIRKS[id] || {};
    const k = h.hp / h.maxHp;
    const c = CLASSES[h.kind];
    h.w = id;
    h.size = q.size || 1;
    h.gold = q.gold || 1;
    h.push = q.push || 1;
    h.maxHp = Math.round(h.base.hp * (q.hp || 1));
    h.hp = h.maxHp * k;
    h.dmg = h.base.dmg;
    h.brave = id === 'golden' ? false : h.base.brave;
    h.c.speed = c.speed * (q.speed || 1) * (twist === 'rush' ? 1.3 : 1);
    h.c.range = c.range + (id === 'giant' && !c.shot ? 0.5 : 0);
    h.c.flee = id === 'golden' ? 0.95 : c.flee;
    h.ghost = 0;
    h.puff = 0;
    h.oddT = odd.range(1.5, 3.5);
  }
  if (weird) {
    // (your powers help you more than theirs help them: measured, and made even here)
    const more = 1 + Math.min(0.2, 0.035 * (run.night - 1));
    for (const h of all) {
      h.base.hp = h.hp = h.maxHp = Math.round(h.maxHp * more);
      h.base.dmg = h.dmg *= more;
    }
    const part = run.night === 1 ? 0 : Math.min(0.75, 0.35 + run.night * 0.03);
    const lucky = run.night === 1 ? 1 : 0; // one of the first two, so you meet them at once
    for (const h of all) {
      const id = tw.all || (odd.chance(part) ? odd.pick(QUIRK_IDS) : h.id === lucky ? odd.pick(['tiny', 'bouncy', 'head', 'dizzy', 'chicken']) : null);
      if (id || twist === 'rush') change(h, id);
    }
  }
  let changeIn = twist === 'storm' ? 4 : odd.range(9, 15);
  const later = []; // echoes of your blows
  function power() {
    const list = POWER_IDS.filter((p) => p !== boss.power && !(run.free && p === 'midas'));
    boss.power = odd.pick(list);
    boss.powerT = odd.range(24, 32);
    boss.reach = boss.power === 'big' ? 1.25 : boss.power === 'small' ? 0.92 : 1;
    boss.size = boss.power === 'big' ? 1.25 : boss.power === 'small' ? 0.68 : 1;
    boss.pace = (boss.power === 'big' ? 0.9 : boss.power === 'small' ? 1.3 : 1) * (twist === 'rush' ? 1.15 : 1);
    emit('power', { id: boss.power });
  }
  function stepWeird(dt) {
    boss.powerT -= dt;
    // (never in the middle of a blow)
    if (boss.powerT <= 0 && !boss.act && sim.t > 1.5) power();
    changeIn -= dt;
    if (changeIn <= 0) {
      changeIn = twist === 'storm' ? odd.range(2, 4) : odd.range(10, 17);
      const who = inHall().filter((h) => h.state === 'fight' && !h.fleeing);
      if (who.length) {
        const h = odd.pick(who);
        change(h, odd.pick(QUIRK_IDS.filter((q) => q !== h.w)));
        emit('mutate', { h, id: h.w });
      }
    }
    for (let i = later.length - 1; i >= 0; i--) {
      const l = later[i];
      l.t -= dt;
      if (l.t > 0) continue;
      later.splice(i, 1);
      emit('echo', { area: l.s, id: l.id });
      for (const h of inHall()) if (inside(l.s, h)) hurt(h, l.dmg, 'echo', l.push, l.s, false, true);
    }
    for (const h of inHall()) {
      if (boss.power === 'frost' && dist(h, boss) < 4) h.slow = Math.max(h.slow, 0.2);
      if (boss.power === 'magnet' && boss.act?.phase === 'wind' && h.state === 'fight') {
        const d = dist(h, boss);
        if (d < 10 && d > 2.2) {
          h.x += ((boss.x - h.x) / d) * 4.5 * dt;
          h.z += ((boss.z - h.z) / d) * 4.5 * dt;
          outOfWalls(h);
        }
      }
      if (boss.power === 'bowl' && h.state === 'fly' && h.y > 0)
        for (const o of inHall()) if (o !== h && o.state !== 'fly' && o.state !== 'down' && dist(o, h) < 1.4 * h.size) {
          emit('bowled', { h: o });
          hurt(o, 9 * grow, 'bowl', 7, h, false, true);
        }
      if (h.w === 'ghost') {
        h.oddT -= dt;
        h.ghost = h.oddT < 1.2 ? 1 : 0;
        if (h.oddT <= 0) h.oddT = odd.range(3.6, 5);
      } else if (h.w === 'blink' && h.state === 'fight' && !(h.swing > 0) && !h.fleeing) {
        h.oddT -= dt;
        if (h.oddT <= 0) {
          h.oddT = odd.range(4, 6.5);
          const a = h.c.shot ? odd.range(-3, 3) : boss.yaw + Math.PI + odd.range(-0.5, 0.5);
          const d = h.c.shot ? h.c.range : 2.1;
          emit('blink', { h, x: h.x, z: h.z });
          h.x = boss.x + Math.sin(a) * d;
          h.z = boss.z + Math.cos(a) * d;
          keepIn(h, 0.4);
          outOfWalls(h);
          h.next = Math.max(h.next, 0.5);
        }
      }
    }
  }
  // A bomb hurts everyone around it: its friends much, you a little.
  function boom(h) {
    emit('boom', { h, r: 3.8 });
    for (const o of inHall()) if (o !== h && dist(o, h) < 3.8) hurt(o, 24 * grow, 'bomb', 7, h, false, true);
    if (dist(boss, h) < 3.8) hurtBoss(run.maxHp * 0.02, h, 'bomb');
  }
  function double(h) {
    for (const s of [-1, 1]) {
      const o = { ...h, know: { ...h.know }, seen: { ...h.seen }, c: { ...h.c }, id: all.length, name: `${h.name} ${s < 0 ? 'one' : 'two'}`, alive: true, state: 'fly', fleeing: false, plan: null, t: 0, hp: 1, maxHp: 1, y: 0.3, vy: 6, vx: s * 4, vz: odd.range(-3, 3), swing: 0, x0: null };
      change(o, 'tiny');
      o.hp = o.maxHp = Math.max(1, Math.round(h.base.hp * 0.3));
      o.gold = 0.5;
      all.push(o);
      sim.heroes.push(o);
      stats.size++;
    }
    emit('double', { h });
  }

  const inHall = () => sim.heroes.filter((h) => h.alive && !h.out);
  function say(h, text, urgent = false) {
    if (!urgent && sim.t < sayAt) return;
    sayAt = sim.t + 1.9;
    emit('say', { h, text });
  }

  // ---- where an attack lands ----
  function area(a, act = boss.act) {
    const fx = Math.sin(boss.yaw);
    const fz = Math.cos(boss.yaw);
    const r = a.r * boss.reach;
    if (a.shape === 'arc' || a.shape === 'cone') return { shape: a.shape, x: boss.x, z: boss.z, yaw: boss.yaw, r, half: a.half };
    if (a.shape === 'disc') return { shape: 'disc', x: boss.x + fx * a.ahead, z: boss.z + fz * a.ahead, r };
    return { shape: 'disc', x: act?.tx ?? boss.x, z: act?.tz ?? boss.z, r };
  }
  function inside(s, h, more = 0) {
    const d = Math.hypot(h.x - s.x, h.z - s.z);
    if (d > s.r + 0.35 + more) return false;
    if (s.shape === 'disc' || d < 1.3) return true;
    return Math.abs(wrap(Math.atan2(h.x - s.x, h.z - s.z) - s.yaw)) < s.half + more * 0.2;
  }
  // Leap and hands go where you look; somebody near that line pulls them a little.
  function aimFar(act, yaw, target = null) {
    const a = act.a;
    const reach = a.shape === 'leap' ? a.reach : a.ahead + 3;
    let bestH = null;
    let bestS = 0.42;
    if (target?.alive && !target.out) {
      bestH = target; // locked on: exactly there, as far as it reaches
    } else for (const h of inHall()) {
      const d = dist(h, boss);
      const off = Math.abs(wrap(Math.atan2(h.x - boss.x, h.z - boss.z) - yaw));
      if (d > reach + 1.5 || off > 0.42) continue;
      const s = off + d * 0.012 - (h.fleeing ? 0.15 : 0);
      if (s < bestS) {
        bestS = s;
        bestH = h;
      }
    }
    const d = bestH ? Math.min(reach, dist(bestH, boss)) : Math.min(reach, 7);
    const y = bestH ? Math.atan2(bestH.x - boss.x, bestH.z - boss.z) : yaw;
    act.tx = clamp(boss.x + Math.sin(y) * d, -HALL.x + 1.2, HALL.x - 1.2);
    act.tz = clamp(boss.z + Math.cos(y) * d, FRONT, HALL.z - 1.2);
    act.face = y;
  }

  // ---- your attacks ----
  function begin(id, yaw, target) {
    const a = atk[id];
    if (!a || boss.cds[id] > 0) {
      if (a) emit('notyet', { id });
      return false;
    }
    const wind = a.wind * (boss.quick > 0 ? 0.62 : 1);
    boss.act = { id, a, phase: 'wind', t: 0, wind, let: false, struck: 0, face: yaw };
    if (a.shape === 'leap' || a.shape === 'far') aimFar(boss.act, yaw, target);
    emit('wind', { id, wind });
    think(id, a, wind);
    return true;
  }
  // Every hero sees the wind-up and makes up their mind, by what they know.
  function think(id, a, wind) {
    const exp = habits.expect();
    const guess = exp ? (exp.what === id ? 0.22 : -0.28) * exp.sure : 0;
    const impact = wind + (a.air || 0);
    let caller = false;
    for (const h of inHall()) {
      h.plan = null;
      if (h.state === 'fly' || h.state === 'down' || h.state === 'held' || h.state === 'enter' || h.stumble > 0 || h.w === 'chicken') continue;
      const k = clamp((h.know[id] || 0) + guess, 0, 1);
      const pRoll = ramp(k, 0.38, 0.92) * 0.87 * (h.fleeing ? 0.6 : 1);
      const pDuck = ramp(k, 0.16, 0.42) * 0.85;
      let kind = null;
      if (rng.chance(pRoll)) kind = h.c.shield && (id === 'sweep' || id === 'breath') ? 'block' : 'roll';
      else if (rng.chance(pDuck)) kind = 'duck';
      if (!kind) continue;
      const patient = rng.chance((h.know.fake || 0) * 0.8);
      h.plan = { id, kind, patient, at: patient ? impact - 0.08 : impact - rng.range(0.24, 0.36), habit: guess > 0.08, bait: k > 0.82 && rng.chance(0.65) && !h.c.shot && !h.fleeing, t: 0 };
      if (guess > 0.1 && !caller && kind !== 'duck') {
        caller = true;
        say(h, (exp.after ? SAY_HABIT.after : SAY_HABIT.open)[id], true);
      }
    }
    if (exp && exp.what !== id && exp.sure > 0.55 && inHall().length) emit('surprise', {});
  }
  function fake() {
    const act = boss.act;
    const early = act.t < act.wind * 0.38;
    const s = area(act.a, act);
    let n = 0;
    for (const h of inHall()) {
      const p = h.plan;
      h.plan = null;
      if (!early && p && !p.patient && p.kind !== 'block' && inside(s, h, 1.4) && (h.state === 'fight' || h.state === 'roll' || h.state === 'duck')) {
        n++;
        const away = Math.atan2(h.x - boss.x, h.z - boss.z);
        h.state = 'fooled';
        h.t = 1.15;
        h.safe = false;
        h.vx = Math.sin(away + h.side * 0.9) * 4;
        h.vz = Math.cos(away + h.side * 0.9) * 4;
        emit('fooled', { h });
      }
      if (dist(h, boss) < 15 && !early) learn(h, 'fake', n > 0 && h.state === 'fooled', 0.8);
    }
    used.add('fake');
    stats.fooled += n;
    stats.bestFool = Math.max(stats.bestFool, n);
    emit('fake', { id: act.id, n, early });
    if (!early) boss.quick = 1.3;
    boss.act = { ...act, phase: 'back', t: 0, rest: 0.16 };
  }
  function learn(h, topic, felt, weight = 1) {
    const before = h.know[topic] || 0;
    // (weight: a second look at the same blow teaches less)
    if (weight < 1 && !rng.chance(weight)) return;
    see(h, topic, felt);
    const now = h.know[topic];
    if ((before < 0.3 && now >= 0.3) || (before < 0.6 && now >= 0.6)) {
      if (rng.chance(0.6) && sim.t >= sayAt) say(h, SAY_LEARN[topic]);
      else emit('learned', { h, topic });
    }
  }
  function strike(act) {
    const { a, id } = act;
    const s = area(a, act);
    const again = act.struck > 0;
    act.struck++;
    if (!again) {
      habits.note(id);
      used.add(id);
      boss.cds[id] = a.cd;
    }
    let hits = 0;
    let kills = 0;
    const seen = inHall();
    for (const h of seen) {
      const near = inside(s, h);
      let felt = false;
      if (near) {
        const r = hurt(h, a.dmg * (again ? 0.65 : 1) * rng.range(0.92, 1.08), id, a.push, s);
        if (r !== 'missed') {
          hits++;
          felt = r !== 'blocked';
          if (!h.alive) kills++;
          else if (a.hold && h.state !== 'fly') {
            h.state = 'held';
            h.t = a.hold;
            emit('held', { h });
          }
        }
      }
      if (h.alive && !again && dist(h, boss) < 16) learn(h, id, felt);
      // the wisest wait for the end of it and strike in the gap
      if (h.alive && h.plan?.bait && h.state !== 'fly' && h.state !== 'held') {
        h.punish = true;
        h.next = 0;
      }
      h.plan = null;
    }
    stats.bestBlow = Math.max(stats.bestBlow, kills);
    if (boss.power === 'echo') later.push({ s, id, t: 0.6, dmg: a.dmg * 0.4, push: a.push });
    emit('strike', { id, area: s, hits, kills, again });
  }
  function breathe(act, dt) {
    act.tick = (act.tick || 0) - dt;
    if (act.tick > 0) return;
    act.tick = 0.13;
    const s = area(act.a, act);
    for (const h of inHall()) {
      if (!inside(s, h)) continue;
      const was = h.alive;
      const r = hurt(h, act.a.dmg / 10, 'breath', 0, s, true);
      if (r === 'missed') continue;
      h.slow = 1.3;
      if (was && !h.alive) act.kills = (act.kills || 0) + 1;
      if (h.alive && !act[`f${h.id}`]) {
        act[`f${h.id}`] = 1;
        see(h, 'breath', true);
      }
    }
    stats.bestBlow = Math.max(stats.bestBlow, act.kills || 0);
  }

  function hurt(h, dmg, by, push, from, soft = false, wild = false) {
    if (!h.alive || h.state === 'enter') return 'missed';
    if (h.ghost) {
      if (!soft && !wild) emit('through', { h });
      return 'missed';
    }
    if (h.w === 'head' && by === 'slam') dmg *= 1.6;
    push *= h.push;
    if (h.state === 'roll' && h.safe) {
      if (!h.told) {
        h.told = true;
        stats.dodged++;
        emit('dodged', { h, id: by, habit: h.knewHabit });
        if (!h.knewHabit && rng.chance(0.35)) say(h, rng.pick(['Knew it!', 'Too slow!', 'They told me about that one!']));
      }
      return 'missed';
    }
    let blocked = false;
    if (h.state === 'block' && by !== 'slam' && by !== 'leap') {
      dmg *= 0.2;
      push = 0;
      blocked = true;
      if (!h.told) {
        h.told = true;
        emit('blocked', { h, id: by });
      }
    } else if (h.state === 'duck') {
      dmg *= 0.5;
      push *= 0.3;
      if (!h.told) {
        h.told = true;
        emit('ducked', { h });
      }
    } else if (h.state === 'fooled') dmg *= 1.5;
    else if (h.state === 'held') dmg *= 1.35;
    h.hp -= dmg;
    if (!firstHit && ATTACKS[by]) {
      firstHit = true;
      habits.hitFirst(h.kind);
    }
    const src = wild ? from : boss;
    const away = Math.atan2(h.x - src.x, h.z - src.z);
    if (h.w === 'puffer' && !soft && ++h.puff) {
      h.size = Math.min(2.2, 1 + h.puff * 0.22);
      h.dmg = h.base.dmg * (1 + h.puff * 0.12);
      if (h.puff >= 5) push = 16;
    }
    emit('hit', { h, dmg, by, soft, blocked, dead: h.hp <= 0, crit: h.state === 'fooled' || h.state === 'held' });
    if (h.hp <= 0) {
      kill(h, by);
      h.vx = Math.sin(away) * Math.max(push, 2) * 0.8;
      h.vz = Math.cos(away) * Math.max(push, 2) * 0.8;
      h.vy = push ? 6.2 : 1.5;
      return 'hit';
    }
    const light = twist === 'moon' || twist === 'ice' ? 0.08 : 0.2;
    if (!blocked && push && (wild || h.w === 'bouncy' || h.puff >= 5 || dmg > h.maxHp * light)) {
      h.state = 'fly';
      h.vx = Math.sin(away) * push * 0.75;
      h.vz = Math.cos(away) * push * 0.75;
      h.vy = 5.2;
      h.bounces = h.w === 'bouncy' ? 3 : 0;
      if (h.puff >= 5) {
        h.vy = 9;
        h.bounces = 2;
        h.puff = 0;
        h.size = 1;
        h.dmg = h.base.dmg;
        emit('pop', { h });
      }
      h.punish = false;
    }
    return blocked ? 'blocked' : 'hit';
  }
  function kill(h, by) {
    const door = Math.min(...DOORS.map((d) => dist(d, h)));
    h.alive = false;
    h.state = 'dead';
    h.t = 0;
    stats.kills++;
    if (h.fleeing && door < 5) stats.doorKill++;
    const gold = Math.round(goldOf(run.night, h.fleeing) * h.gold * (twist === 'rain' ? 1.5 : 1) * (boss.power === 'midas' ? 1.5 : 1));
    stats.gold += gold;
    if (by === 'minion' || by === 'tower') stats.minionKills++;
    if (h.know[by] >= 0.85) stats.wiseKill++;
    boss.hp = Math.min(boss.maxHp, boss.hp + (BOSS.perKill + run.night * 0.7) * (boss.power === 'hungry' ? 3 : 1));
    const taught = teach(town, h, false);
    fates.push({ name: h.name, kind: h.kind, fate: 'dead', taught });
    emit('died', { h, by, gold });
    if (h.w === 'bomb') boom(h);
    if (h.w === 'split') double(h);
    if (boss.power === 'thunder') {
      const o = inHall().filter((x) => x.state !== 'enter' && dist(x, h) < 10).sort((a, b) => dist(a, h) - dist(b, h))[0];
      if (o) {
        emit('zap', { h: o, from: h });
        hurt(o, 20 * grow, 'thunder', 0, h, false, true);
      }
    }
    const left = inHall();
    // some lose heart when friends fall
    if (all.length > 3 && !waiting.length)
      for (const o of left) if (!o.fleeing && !o.brave && rng.chance(left.length <= 2 ? 0.4 : 0.1)) flee(o);
  }
  function flee(h) {
    h.fleeing = true;
    h.punish = false;
    let bestD = DOORS[0];
    let bs = 1e9;
    for (const d of DOORS) {
      const s = dist(d, h) - dist(d, boss) * 0.45;
      if (s < bs) {
        bs = s;
        bestD = d;
      }
    }
    h.door = bestD;
    emit('flee', { h });
    say(h, rng.pick(SAY_FLEE), true);
  }
  function escape(h) {
    h.out = true;
    stats.escaped++;
    const taught = teach(town, h, true);
    fates.push({ name: h.name, kind: h.kind, fate: 'escaped', taught });
    emit('escaped', { h, taught });
  }
  function hurtBoss(dmg, h, how) {
    if (sim.over || boss.hp <= 0) return;
    if (boss.act?.phase === 'air') return;
    boss.hp -= dmg;
    stats.taken += dmg;
    emit('bosshit', { dmg, h, how });
    if (boss.hp <= 0) {
      boss.hp = 0;
      sim.killer = { name: h.name, kind: h.kind, know: { ...h.know } };
      boss.act = null;
      sim.over = 'fell';
      emit('fell', { h });
    }
  }

  // ---- one step ----
  function step(dt, input) {
    sim.t += dt;
    if (sim.over === 'fell') {
      for (const h of inHall()) h.state = h.state === 'fight' ? 'cheer' : h.state;
      for (const h of sim.heroes) if (h.state === 'fly' || h.state === 'dead') fall(h, dt);
      return;
    }
    stepBoss(dt, input);
    if (weird) stepWeird(dt);
    // the door: they come in one after another, never more than ten at once
    enterIn -= dt;
    if (waiting.length && enterIn <= 0 && inHall().length < MAX_IN_HALL) {
      const h = waiting.shift();
      const d = run.night < 3 ? DOORS[0] : DOORS[sim.heroes.length % DOORS.length];
      h.from = d;
      h.x = d.x + (d.x ? Math.sign(d.x) * 2.6 : rng.range(-0.8, 0.8));
      h.z = d.z + (d.x ? rng.range(-0.8, 0.8) : 2.6);
      h.state = 'enter';
      h.t = 0;
      sim.heroes.push(h);
      emit('enter', { h });
      enterIn = sim.heroes.length < Math.min(all.length, MAX_IN_HALL) ? 0.38 : 1.6;
    }
    for (const h of sim.heroes) stepHero(h, dt);
    for (const m of minions) stepMinion(m, dt);
    stepShots(dt);
    for (const w of towers) {
      w.next -= dt;
      if (w.next > 0) continue;
      const foe = inHall().filter((h) => h.state !== 'enter' && dist(h, w) < 13).sort((a, b) => dist(a, w) - dist(b, w))[0];
      w.next = foe ? 2 : 0.3;
      if (foe) bolt(w, foe, 11 * grow, 2.6);
    }
    for (const h of inHall()) if (tars.some((t) => dist(h, t) < 2.4)) h.slow = Math.max(h.slow, 0.15);
    for (const t of traps) {
      t.arm -= dt;
      if (t.fire >= 0) {
        t.fire -= dt;
        if (t.fire < 0) {
          t.arm = 5;
          emit('spikes', { trap: t });
          used.add('trap');
          for (const h of inHall()) {
            if (dist(h, t) < 1.35 && h.state !== 'fly') hurt(h, 26 * (1 + 0.05 * run.night), 'trap', 3, t);
            if (h.alive && dist(h, t) < 9) learn(h, 'trap', dist(h, t) < 1.35);
          }
        }
      } else if (t.arm <= 0 && inHall().some((h) => h.state !== 'fly' && dist(h, t) < 1.05)) t.fire = 0.22;
    }
    if (!waiting.length && !inHall().length) {
      if (endIn < 0) {
        endIn = 1.5;
        emit('clear', {});
      }
      endIn -= dt;
      if (endIn <= 0) sim.over = 'won';
    }
  }

  function stepBoss(dt, input) {
    const hold = input.hold || {};
    for (const k in boss.cds) boss.cds[k] = Math.max(0, boss.cds[k] - dt * (boss.power === 'small' ? 1.6 : 1));
    boss.quick = Math.max(0, boss.quick - dt);
    // a press while busy is kept for a moment
    for (const id of run.owned) if (hold[id] && !prevHold[id]) boss.buffer = { id, t: 0.3 };
    prevHold = { ...hold };
    if (boss.buffer) {
      boss.buffer.t -= dt;
      if (!boss.act) {
        const id = boss.buffer.id;
        boss.buffer = null;
        if (begin(id, input.yaw, input.target) && (!hold[id] || input.tap?.[id])) boss.act.let = true;
      } else if (boss.buffer.t <= 0) boss.buffer = null;
    }
    const act = boss.act;
    let speed = BOSS.speed * boss.pace;
    let face = null;
    let turn = 15;
    if (act) {
      const { a } = act;
      act.t += dt;
      face = act.face;
      if (act.phase === 'wind') {
        speed *= 0.42;
        turn = 11;
        if (a.shape === 'leap' || a.shape === 'far') aimFar(act, input.yaw, input.target);
        else act.face = input.yaw;
        face = act.face;
        if (input.tap?.[act.id]) act.let = true;
        if (!hold[act.id] && !act.let) {
          if (act.t <= TAP) act.let = true;
          else {
            fake();
            return;
          }
        }
        if (act.t >= act.wind) {
          act.t = 0;
          if (a.shape === 'leap') {
            act.phase = 'air';
            act.x0 = boss.x;
            act.z0 = boss.z;
            emit('launch', { tx: act.tx, tz: act.tz });
          } else if (a.shape === 'cone') {
            act.phase = 'breathe';
            habits.note('breath');
            used.add('breath');
            boss.cds.breath = a.cd;
            for (const h of inHall()) if (dist(h, boss) < 16) learn(h, 'breath', false);
            emit('breathe', {});
          } else {
            act.phase = 'strike';
            strike(act);
          }
        }
      } else if (act.phase === 'air') {
        speed = 0;
        const k = Math.min(1, act.t / a.air);
        boss.x = act.x0 + (act.tx - act.x0) * k;
        boss.z = act.z0 + (act.tz - act.z0) * k;
        boss.y = Math.sin(Math.PI * k) * 3.4;
        if (k >= 1) {
          boss.y = 0;
          act.phase = 'strike';
          act.t = 0;
          strike(act);
        }
      } else if (act.phase === 'breathe') {
        speed *= 0.25;
        turn = 1.9;
        act.face = input.yaw;
        face = act.face;
        breathe(act, dt);
        if (act.t >= a.lasts) {
          act.phase = 'rest';
          act.t = 0;
          for (const h of inHall()) {
            if (h.plan?.bait) {
              h.punish = true;
              h.next = 0;
            }
            h.plan = null;
          }
        }
      } else if (act.phase === 'strike') {
        speed *= 0.12;
        turn = 2.5;
        if (a.twice && act.struck < 2) {
          act.face = input.yaw;
          turn = 7;
          if (act.t >= 0.42) {
            act.t = 0;
            strike(act);
          }
        } else if (act.t >= 0.12) {
          act.phase = 'rest';
          act.t = 0;
          act.rest = a.rest;
        }
      } else {
        speed *= act.phase === 'back' ? 0.8 : 0.3;
        turn = 5;
        if (act.t >= (act.rest ?? a.rest)) boss.act = null;
      }
    }
    const m = Math.hypot(input.mx || 0, input.mz || 0);
    // locked on and standing: turn to that hero
    if (face == null && m <= 0.05 && input.target) face = Math.atan2(input.target.x - boss.x, input.target.z - boss.z);
    boss.moving = 0;
    if (m > 0.05 && speed > 0) {
      boss.moving = speed;
      boss.x += (input.mx / Math.max(1, m)) * speed * dt;
      boss.z += (input.mz / Math.max(1, m)) * speed * dt;
      if (face == null) face = Math.atan2(input.mx, input.mz);
    }
    if (face != null) {
      const d = wrap(face - boss.yaw);
      boss.yaw = wrap(boss.yaw + clamp(d, -turn * dt, turn * dt));
    }
    if (boss.act?.phase !== 'air') keepIn(boss, BOSS.r);
  }

  function keepIn(o, r) {
    o.x = clamp(o.x, -HALL.x + r * 0.7, HALL.x - r * 0.7);
    o.z = clamp(o.z, FRONT, HALL.z - r * 0.7);
    for (const p of PILLARS) {
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      const min = p.r + r * 0.7;
      if (d < min && d > 0.001) {
        o.x = p.x + ((o.x - p.x) / d) * min;
        o.z = p.z + ((o.z - p.z) / d) * min;
      }
    }
  }
  function outOfWalls(o) {
    for (const w of walls) {
      if (w.left <= 0) continue;
      const [bx, bz] = wallBox(w);
      const dx = o.x - w.x;
      const dz = o.z - w.z;
      const px = bx + 0.38 - Math.abs(dx);
      const pz = bz + 0.38 - Math.abs(dz);
      if (px <= 0 || pz <= 0) continue;
      if (px < pz) o.x += (dx < 0 ? -1 : 1) * px;
      else o.z += (dz < 0 ? -1 : 1) * pz;
    }
    for (const t of towers) {
      const d = dist(o, t);
      if (d < 1.2 && d > 0.001) {
        o.x = t.x + ((o.x - t.x) / d) * 1.2;
        o.z = t.z + ((o.z - t.z) / d) * 1.2;
      }
    }
  }
  // A blow at a wall or a gate, by h. True when it gives way.
  function bash(h, what, dt) {
    h.yaw += wrap(Math.atan2(what.x - h.x, what.z - h.z) - h.yaw) * Math.min(1, dt * 10);
    h.bashT = (h.bashT || 0) - dt;
    if (h.bashT <= 0) {
      h.bashT = 0.8;
      emit('swing', { h, time: 0.3 });
      emit('bash', { h, what });
    }
    what.left -= dt * (h.slow > 0 ? 0.6 : 1);
    if (what.left > 0) return false;
    what.left = 0;
    if (what.r != null) ways.drop(what);
    for (const k in doorWay) delete doorWay[k];
    bossWayAt = -1;
    emit('broke', { what, h });
    return true;
  }
  function fall(h, dt) {
    h.x += h.vx * dt;
    h.z += h.vz * dt;
    if (h.y > 0 || h.vy > 0) {
      h.vy -= (twist === 'moon' ? 7 : 19) * dt;
      h.y = Math.max(0, h.y + h.vy * dt);
    }
    if (h.y <= 0) {
      const f = Math.exp(-(twist === 'ice' ? 1.3 : 7) * dt);
      h.vx *= f;
      h.vz *= f;
    }
    keepIn(h, 0.4);
  }

  // ---- the heroes ----
  function stepHero(h, dt) {
    if (h.out) return;
    h.t += h.state === 'dead' || h.state === 'enter' ? dt : -dt;
    h.slow = Math.max(0, h.slow - dt);
    h.stumble = Math.max(0, h.stumble - dt);
    h.moveX = h.moveZ = 0;
    if (h.state === 'dead') return fall(h, dt);
    if (h.state === 'enter') {
      const d = h.from;
      const tx = d.x ? d.x - Math.sign(d.x) * 2.5 : h.x;
      const tz = d.x ? h.z : d.z - 2.5;
      go(h, tx, tz, h.c.speed, dt, false);
      if (h.t > 1.3 || Math.hypot(tx - h.x, tz - h.z) < 0.3) h.state = 'fight';
      return;
    }
    if (h.state === 'fly') {
      const up = h.y;
      const sink = h.vy;
      fall(h, dt);
      if (h.y <= 0 && up > 0 && h.bounces-- > 0) {
        h.vy = Math.max(3, -sink * 0.8);
        h.y = 0.01;
        emit('boing', { h });
        return;
      }
      if (h.y <= 0 && up > 0) {
        outOfWalls(h);
        h.state = 'down';
        h.t = 0.95;
        emit('land', { h });
      }
      return;
    }
    if (h.state === 'down' || h.state === 'held' || h.state === 'fooled') {
      if (h.state === 'down' && twist === 'ice') fall(h, dt);
      if (h.state === 'fooled' && h.t > 0.75) fall(h, dt);
      if (h.t <= 0) wake(h);
      return;
    }
    if (h.state === 'roll') {
      h.safeT -= dt;
      if (h.safeT <= 0) h.safe = false;
      h.x += h.vx * dt;
      h.z += h.vz * dt;
      outOfWalls(h);
      keepIn(h, 0.4);
      if (h.t <= 0) wake(h);
      return;
    }
    if (h.state === 'block' || h.state === 'duck') {
      h.yaw = Math.atan2(boss.x - h.x, boss.z - h.z);
      if (h.t <= 0) wake(h);
      return;
    }
    // their answer to your wind-up
    if (h.plan) {
      h.plan.t += dt;
      if (h.plan.t >= h.plan.at) {
        answer(h);
        if (h.state !== 'fight') return;
      }
    }
    if (!h.fleeing && !h.brave && h.hp < h.maxHp * h.c.flee) flee(h);
    if (!h.fleeing && !waiting.length && all.length > 1 && h.hp < h.maxHp * 0.65 && inHall().length === 1) flee(h);
    if (h.fleeing) {
      const d = h.door;
      const close = Math.hypot(d.x - h.x, d.z - h.z) < 2.2;
      const gate = gates[d.name];
      if (close && gate.left > 0) {
        bash(h, gate, dt);
        return;
      }
      go(h, close ? d.x * 1.2 : d.x, close ? d.z + (d.x ? 0 : 3) : d.z, h.c.speed * 0.88, dt, !close);
      if (Math.abs(h.x) > HALL.x + 0.5 || h.z > HALL.z + 0.5) escape(h);
      return;
    }
    fight(h, dt);
  }
  function wake(h) {
    h.state = 'fight';
    h.safe = false;
    h.told = false;
    h.next = Math.max(h.next, 0.25);
  }
  function answer(h) {
    const p = h.plan;
    const act = boss.act;
    if (!act || act.id !== p.id || act.phase === 'rest') {
      h.plan = null;
      return;
    }
    const s = area(act.a, act);
    if (!inside(s, h, 0.7)) {
      p.at += 0.05;
      if (p.at > 3) h.plan = null;
      return;
    }
    h.told = false;
    h.knewHabit = p.habit;
    if (p.kind === 'block') {
      h.state = 'block';
      h.t = act.id === 'breath' ? 1.7 : 0.6;
      emit('guard', { h });
      return;
    }
    if (p.kind === 'duck') {
      h.state = 'duck';
      h.t = 0.55;
      return;
    }
    // roll: the short way out
    let dir;
    if (s.shape === 'cone') {
      const side = Math.sign(wrap(Math.atan2(h.x - s.x, h.z - s.z) - s.yaw)) || h.side;
      dir = s.yaw + (side * Math.PI) / 2;
    } else dir = Math.atan2(h.x - s.x, h.z - s.z) + (s.shape === 'arc' ? h.side * 0.35 : 0);
    // never into a wall
    const nx = h.x + Math.sin(dir) * 3.4;
    const nz = h.z + Math.cos(dir) * 3.4;
    if (Math.abs(nx) > HALL.x - 0.5 || nz > HALL.z - 0.5 || nz < FRONT) dir += (h.side * Math.PI) / 2.2;
    h.state = 'roll';
    h.t = 0.44;
    h.safe = p.patient ? rng.chance(0.5) : true;
    h.safeT = 0.42;
    h.vx = Math.sin(dir) * 7.8;
    h.vz = Math.cos(dir) * 7.8;
    h.yaw = dir;
    emit('roll', { h });
  }
  function go(h, tx, tz, speed, dt, bounds = true) {
    let dx = tx - h.x;
    let dz = tz - h.z;
    let d = Math.hypot(dx, dz);
    if (d < 0.08) return d;
    if (bounds && ways.any && ways.hits(h.x, h.z, tx, tz)) {
      let f;
      if (h.fleeing) f = doorWay[h.door.name] ||= ways.field(h.door.x * 0.95, Math.min(h.door.z, HALL.z - 1));
      else {
        if (bossWayAt < 0 || sim.t - bossWayAt > 0.3) {
          bossWayAt = sim.t;
          bossWay = ways.field(boss.x, boss.z);
        }
        f = bossWay;
      }
      const n = ways.next(f, h.x, h.z);
      if (n?.wall?.left > 0) {
        bash(h, n.wall, dt);
        return d;
      }
      if (n) {
        dx = n.x - h.x;
        dz = n.z - h.z;
        d = Math.max(0.3, Math.hypot(dx, dz));
      }
    }
    dx /= d;
    dz /= d;
    if (h.w === 'dizzy' && d > 1) {
      const a = Math.sin(sim.t * 2.6 + h.id * 2) * 0.95;
      [dx, dz] = [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
    }
    // keep apart from the others; those who know the fire keep further apart
    if (bounds) {
      const room = 1.15 + (h.fleeing ? 0 : (h.know.breath || 0) * 1.9);
      for (const o of sim.heroes) {
        if (o === h || !o.alive || o.out) continue;
        const ox = h.x - o.x;
        const oz = h.z - o.z;
        const q = Math.hypot(ox, oz);
        if (q < room && q > 0.001) {
          const w = ((room - q) / room) * 1.4;
          dx += (ox / q) * w;
          dz += (oz / q) * w;
        }
      }
      if ((h.know.trap || 0) > 0.35)
        for (const t of traps) {
          const ox = h.x - t.x;
          const oz = h.z - t.z;
          const q = Math.hypot(ox, oz);
          if (q < 2.4 && q > 0.001) {
            dx += (ox / q) * (2.4 - q) * 1.6 * h.know.trap - (oz / q) * 0.5 * h.side;
            dz += (oz / q) * (2.4 - q) * 1.6 * h.know.trap + (ox / q) * 0.5 * h.side;
          }
        }
    }
    const n = Math.hypot(dx, dz) || 1;
    const v = Math.min(speed * (h.slow > 0 ? 0.45 : 1), d / dt);
    h.moveX = (dx / n) * v;
    h.moveZ = (dz / n) * v;
    h.x += h.moveX * dt;
    h.z += h.moveZ * dt;
    if (bounds) {
      outOfWalls(h);
      if (!h.fleeing || (Math.abs(h.x) < HALL.x - 2 && h.z < HALL.z - 2)) keepIn(h, 0.4);
      const q = dist(h, boss);
      if (q < BOSS.r + 0.35 && q > 0.001 && boss.y < 1) {
        h.x = boss.x + ((h.x - boss.x) / q) * (BOSS.r + 0.35);
        h.z = boss.z + ((h.z - boss.z) / q) * (BOSS.r + 0.35);
      }
    }
    const want = Math.atan2(h.moveX, h.moveZ);
    h.yaw += wrap(want - h.yaw) * Math.min(1, dt * 12);
    return d;
  }
  // A minion in the way is fought first.
  function minionNear(h) {
    if (!minions.length) return null;
    const reach = h.c.shot ? 4.5 : 3.2;
    let best = null;
    let bd = Math.min(reach, dist(h, boss) - 0.3);
    for (const m of minions) {
      if (!m.alive) continue;
      const q = dist(m, h);
      if (q < bd) {
        bd = q;
        best = m;
      }
    }
    return best;
  }
  function brawl(h, m, dt) {
    const d = dist(h, m);
    h.next -= dt;
    h.yaw += wrap(Math.atan2(m.x - h.x, m.z - h.z) - h.yaw) * Math.min(1, dt * 10);
    if (h.swing > 0) {
      h.swing -= dt;
      if (h.swing <= 0) {
        if (d < 4.8) hurtMinion(m, h.dmg * 1.5, h);
        h.next = h.c.every * rng.range(0.8, 1.1);
      }
      return;
    }
    if (d > 1.5 && !h.c.shot) go(h, m.x, m.z, h.c.speed * 0.85, dt);
    else if (h.next <= 0) {
      h.swing = 0.36;
      emit('swing', { h, time: 0.36 });
    }
  }
  function hurtMinion(m, dmg, h) {
    if (!m.alive) return;
    m.hp -= dmg;
    emit('mhit', { m, dmg, h });
    if (m.hp <= 0) {
      m.alive = false;
      m.t = 0;
      emit('mdied', { m });
    }
  }
  function stepMinion(m, dt) {
    m.t += dt;
    m.moveX = m.moveZ = 0;
    if (!m.alive || m.t < 1) return; // (they rise from the floor)
    m.next -= dt;
    const far = m.kind === 'mage';
    let foe = null;
    let bs = 1e9;
    for (const h of sim.heroes) {
      if (!h.alive || h.out || h.state === 'enter') continue;
      const v = dist(h, m) - (h.fleeing ? 9 : 0);
      if (v < bs) {
        bs = v;
        foe = h;
      }
    }
    const speed = (far ? 3.4 : 4.6) * dt;
    const walk = (x, z) => {
      const a = Math.atan2(x - m.x, z - m.z);
      let dx = Math.sin(a);
      let dz = Math.cos(a);
      for (const o of minions) {
        const q = dist(o, m);
        if (o !== m && o.alive && q < 1.2 && q > 0.01) {
          dx += ((m.x - o.x) / q) * 0.9;
          dz += ((m.z - o.z) / q) * 0.9;
        }
      }
      const n = Math.hypot(dx, dz) || 1;
      m.moveX = (dx / n) * (speed / dt);
      m.moveZ = (dz / n) * (speed / dt);
      m.x += m.moveX * dt;
      m.z += m.moveZ * dt;
      keepIn(m, 0.4);
      m.yaw += wrap(Math.atan2(dx, dz) - m.yaw) * Math.min(1, dt * 10);
    };
    if (!foe) {
      if (dist(m, m.home) > 0.6) walk(m.home.x, m.home.z);
      return;
    }
    const d = dist(foe, m);
    if (m.swing > 0) {
      m.yaw += wrap(Math.atan2(foe.x - m.x, foe.z - m.z) - m.yaw) * Math.min(1, dt * 12);
      m.swing -= dt;
      if (m.swing <= 0) {
        m.next = far ? 2.4 : 1.6;
        if (far) bolt(m, foe, 9 * grow);
        else if (d < 2.6) hurt(foe, 7 * grow, 'minion', 0, m);
      }
      return;
    }
    if (d > (far ? 11 : 1.5)) walk(foe.x, foe.z);
    else {
      m.yaw += wrap(Math.atan2(foe.x - m.x, foe.z - m.z) - m.yaw) * Math.min(1, dt * 10);
      if (m.next <= 0) {
        m.swing = 0.38;
        emit('mswing', { m });
      }
    }
  }
  // a cold bolt of yours, from a bone mage or a tower
  function bolt(from, foe, dmg, y = 1.4) {
    const a = Math.atan2(foe.x + (foe.moveX || 0) * 0.3 - from.x, foe.z + (foe.moveZ || 0) * 0.3 - from.z);
    sim.shots.push({ kind: 'cold', mine: true, by: from.kind ? 'minion' : 'tower', x: from.x, z: from.z, y, vx: Math.sin(a) * 15, vz: Math.cos(a) * 15, dmg, life: 1.4 });
    emit('shoot', { kind: 'cold' });
  }
  function fight(h, dt) {
    const foe = h.punish ? null : minionNear(h);
    if (foe) return brawl(h, foe, dt);
    const c = h.c;
    const d = dist(h, boss);
    const ang = Math.atan2(h.x - boss.x, h.z - boss.z);
    if (h.w === 'chicken' && boss.act?.phase === 'wind' && d < 9) {
      h.swing = 0;
      if (rng.chance(dt * 2)) say(h, 'Bawk! Bawk!');
      go(h, clamp(boss.x + Math.sin(ang) * 11, -HALL.x + 1, HALL.x - 1), clamp(boss.z + Math.cos(ang) * 11, FRONT + 1, HALL.z - 1), c.speed * 1.35, dt);
      return;
    }
    const whom = habits.whom();
    h.next -= dt;
    const faceBoss = () => {
      h.yaw += wrap(Math.atan2(boss.x - h.x, boss.z - h.z) - h.yaw) * Math.min(1, dt * 10);
    };
    // in the middle of a blow
    if (h.swing > 0) {
      h.swing -= dt;
      faceBoss();
      if (h.swing <= 0) {
        if (c.shot) {
          const v = c.shot === 'arrow' ? 17 : 11;
          const lead = c.shot === 'arrow' ? 0.25 : 0;
          const a = Math.atan2(boss.x + (boss.vx || 0) * lead - h.x, boss.z - h.z) + (h.w === 'dizzy' ? odd.range(-0.5, 0.5) : 0);
          sim.shots.push({ kind: c.shot, x: h.x, z: h.z, y: 1.3, vx: Math.sin(a) * v, vz: Math.cos(a) * v, dmg: h.dmg, h, life: 2.2 });
          emit('shoot', { h, kind: c.shot });
        } else if (h.w === 'dizzy' && odd.chance(0.5) && oops(h)) {
          // (that was a friend)
        } else if (d < c.range + 1.0) {
          const behind = c.behind && Math.abs(wrap(ang - boss.yaw)) > 1.9;
          const gap = h.punish;
          hurtBoss(h.dmg * (behind ? 1.7 : 1) * (gap ? 1.8 : 1), h, gap ? 'gap' : behind ? 'back' : 'melee');
          if (gap) emit('gap', { h });
          if (boss.power === 'belly' && boss.hp > 0) {
            emit('boing', { h });
            h.state = 'fly';
            h.bounces = 1;
            h.vx = Math.sin(ang) * 9;
            h.vz = Math.cos(ang) * 9;
            h.vy = 5;
          }
        }
        h.punish = false;
        h.next = c.every * rng.range(0.85, 1.2) * (run.night === 1 ? 1.35 : 1);
      }
      return;
    }
    if (c.heals) {
      h.healIn -= dt;
      if (h.healIn <= 0) {
        const who = inHall().filter((o) => o.hp < o.maxHp * 0.7 && !o.fleeing).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        h.healIn = who ? 6.5 : 1;
        if (who) {
          who.hp = Math.min(who.maxHp, who.hp + who.maxHp * 0.28);
          emit('heal', { h, who });
          return;
        }
      }
    }
    if (c.shot) {
      // far fighters keep their distance; those who know the leap never stand still
      const keep = c.range + (whom?.what === h.kind ? 2 : 0);
      const know = h.know.leap || 0;
      const a = ang + (know > 0.3 ? h.side * 0.5 : 0);
      const far = Math.abs(d - keep) > 1.6;
      if (far || know > 0.3) {
        go(h, clamp(boss.x + Math.sin(a) * keep, -HALL.x + 1.4, HALL.x - 1.4), clamp(boss.z + Math.cos(a) * keep, FRONT + 1, HALL.z - 1.4), c.speed * (far ? 0.9 : 0.55), dt);
        if (know > 0.3 && rng.chance(dt * 0.25)) h.side *= -1;
      } else faceBoss();
      if (h.next <= 0 && d < c.range + 5) {
        h.swing = 0.42;
        emit('swing', { h, time: 0.42 });
      }
      return;
    }
    // close fighters. Those who know the sweep stay out of its reach between their own blows
    const ready = h.next <= 0.35;
    const wise = Math.max(h.know.sweep || 0, h.know.slam || 0);
    const reach = atk.sweep.r + 0.9;
    let want = c.range * 0.92;
    if (!ready && wise > 0.45 && !h.punish) want = Math.max(want, c.range + (reach - c.range) * ramp(wise, 0.45, 0.75));
    let a = ang;
    if (c.behind) {
      const back = wrap(boss.yaw + Math.PI - ang);
      a = ang + clamp(back, -0.9, 0.9);
    } else a = ang + h.side * 0.12;
    const speed = c.speed * (h.punish ? 1.55 : d > 6 ? 1.05 : 0.85);
    if (Math.abs(d - want) > 0.35 || (c.behind && Math.abs(wrap(boss.yaw + Math.PI - ang)) > 0.7)) go(h, boss.x + Math.sin(a) * want, boss.z + Math.cos(a) * want, speed, dt);
    else faceBoss();
    if (h.next <= 0 && d < c.range + 0.45) {
      h.swing = h.punish ? 0.2 : 0.36;
      emit('swing', { h, time: h.swing });
    }
  }
  // A dizzy one hits whoever of its own side stands closest.
  function oops(h) {
    const o = inHall().filter((x) => x !== h && x.state !== 'enter' && dist(x, h) < 3).sort((a, b) => dist(a, h) - dist(b, h))[0];
    if (!o) return false;
    emit('oops', { h, o });
    hurt(o, h.dmg * 2.5, 'friend', 4, h, false, true);
    if (o.alive) say(o, rng.pick(['Hey! That was me!', 'Wrong one!', 'Watch it!']));
    return true;
  }
  function stepShots(dt) {
    for (const s of sim.shots) {
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      if (s.mine) {
        const h = sim.heroes.find((o) => o.alive && !o.out && o.state !== 'enter' && o.state !== 'fly' && Math.hypot(o.x - s.x, o.z - s.z) < 0.75);
        if (h) {
          s.life = 0;
          hurt(h, s.dmg, s.by, 0, s);
        }
      } else {
        const m = minions.find((o) => o.alive && Math.hypot(o.x - s.x, o.z - s.z) < 0.6);
        if (m) {
          s.life = 0;
          hurtMinion(m, s.dmg, s.h);
        }
      }
      if (s.life > 0 && !s.mine && Math.hypot(s.x - boss.x, s.z - boss.z) < 1.25 && boss.y < 1.5) {
        s.life = 0;
        hurtBoss(s.dmg, s.h, s.kind);
      } else if (Math.abs(s.x) > HALL.x || Math.abs(s.z) > HALL.z) s.life = 0;
    }
    if (sim.shots.some((s) => s.life <= 0)) sim.shots = sim.shots.filter((s) => s.life > 0);
  }

  // The night goes into the run (won or lost).
  function finish() {
    const before = { ...run.town };
    fade(town, used);
    run.town = town;
    if (stats.escaped) run.habits = habits.toJSON();
    run.kills += stats.kills;
    run.escaped += stats.escaped;
    if (!stats.escaped && sim.over === 'won') stats.bonus = Math.round(stats.gold * 0.25);
    run.gold += stats.gold + (stats.bonus || 0);
    if (sim.over === 'won') run.night += 1;
    return { before, after: { ...town }, fates, stats, killer: sim.killer };
  }
  return sim;
}
