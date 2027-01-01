import assert from 'node:assert/strict';
import test from 'node:test';
import { createBot } from '../src/bots.js';
import { A, ALTAR, BLOWS, GATES, KINDS, LANDS, POWERS, ROOMS, SCARS } from '../src/data.js';
import { createRng } from '../src/rng.js';
import { buy, eat, enter, equip, gainXp, gatesAfter, newRun, newSoul, offerScars, slotCount, stats, takeScar } from '../src/run.js';
import { createSim, ROLL } from '../src/sim.js';

const DT = 1 / 60;
const idle = (o = {}) => ({ mx: 0, mz: 0, yaw: Math.PI, target: null, press: {}, hold: {}, ...o });
const fresh = (patch = {}, seed = 3) => {
  const soul = newSoul();
  const run = Object.assign(newRun(soul, createRng(seed)), patch);
  return { soul, run, sim: createSim(run, soul) };
};
const go = (sim, secs, i = idle()) => {
  const log = [];
  for (let t = 0; t < secs; t += DT) {
    sim.step(DT, i);
    i.press = {};
    log.push(...sim.events.splice(0));
  }
  return log;
};
// one enemy right before you, asleep on its feet
const one = (g, hp = 1) => {
  const o = g.sim.units[1];
  g.sim.units.length = 2;
  Object.assign(o, { x: g.sim.you.x, z: g.sim.you.z - 1.5, stun: 99, state: 'move', hp: o.maxHp * hp });
  return o;
};

test('the data holds together', () => {
  for (const [id, k] of Object.entries(KINDS)) {
    assert.ok(POWERS[k.power], `${id} gives a power`);
    for (const m of k.moves) assert.ok(A[m], `${id} knows ${m}`);
  }
  for (const [id, a] of Object.entries(A)) {
    assert.ok(!a.next || A[a.next], `${id} goes on with something real`);
    assert.ok(!a.dmg || a.wind >= 0.3 || a.min > a.max || a.kind === 'charge', `${id} can be seen coming`);
    if (a.kind === 'ring') assert.ok(a.wide > 5, `${id} has a size`);
  }
  for (const l of LANDS) for (const k of [...l.packs.flat(), ...l.elite, ...l.great]) assert.ok(KINDS[k], k);
  const given = new Set(Object.values(KINDS).map((k) => k.power));
  for (const p of Object.keys(POWERS)) assert.ok(given.has(p), `somebody gives ${p}`);
});

test('you begin with no power at all', () => {
  const { run } = fresh();
  assert.equal(run.slots.length, 0);
  assert.equal(slotCount(run), 1);
});

test('blows cost stamina; without it you cannot strike', () => {
  const g = fresh();
  one(g);
  go(g.sim, 0.1, idle({ press: { light: 1 } }));
  assert.ok(g.sim.you.st < g.sim.you.maxSt);
  go(g.sim, 1);
  g.sim.you.st = 0;
  g.sim.you.rest = 1;
  go(g.sim, 0.1, idle({ press: { light: 1 } }));
  assert.equal(g.sim.you.state, 'free');
});

test('three blows follow each other, the third is the heaviest', () => {
  const g = fresh();
  const o = one(g);
  o.hp = o.maxHp = 9999;
  o.poise = o.maxPoise = 9999;
  const hits = [];
  for (let i = 0; i < 3; i++) hits.push(go(g.sim, 0.5, idle({ press: { light: 1 } })).find((e) => e.type === 'hit')?.dmg);
  assert.ok(hits[2] > hits[0] * 1.3, hits.join());
});

test('a heavy blow held longer hurts far more', () => {
  const blow = (secs) => {
    const g = fresh();
    const o = one(g);
    o.hp = o.maxHp = 9999;
    o.poise = o.maxPoise = 9999;
    const log = go(g.sim, secs, idle({ press: { heavy: 1 }, hold: { heavy: 1 } }));
    return [...log, ...go(g.sim, 1)].find((e) => e.type === 'hit').dmg;
  };
  assert.ok(blow(1.2) > blow(0.02) * 1.5);
});

test('whoever falls kneels; you devour him and have his power', () => {
  const g = fresh();
  const o = one(g, 0.01);
  go(g.sim, 0.7, idle({ press: { light: 1 } }));
  assert.equal(o.state, 'broken');
  const log = go(g.sim, 1.4, idle({ press: { eat: 1 } }));
  assert.ok(log.some((e) => e.type === 'eaten' && e.fresh));
  assert.equal(g.run.slots[0], o.k.power);
  assert.ok(g.soul.marrow > 0);
});

test('whoever reels can be torn, but not swallowed', () => {
  const g = fresh();
  const o = one(g);
  o.hp = o.maxHp = 500;
  o.stun = 0;
  o.state = 'down';
  o.t = 0;
  o.long = 3;
  const log = go(g.sim, 1, idle({ press: { eat: 1 } }));
  assert.ok(log.some((e) => e.type === 'rip'));
  assert.ok(o.alive && o.hp < 450);
});

test('a roll at the right moment saves you and makes the next blow stronger', () => {
  const g = fresh();
  const o = one(g);
  Object.assign(o, { stun: 0, state: 'move', cool: 0, yaw: 0 });
  let log = [];
  for (let i = 0; i < 400 && !(o.atk && o.atk.wind - o.atk.t < 0.12); i++) log.push(...go(g.sim, DT));
  const hp = g.sim.you.hp;
  log = go(g.sim, 0.6, idle({ press: { roll: 1 }, mx: 0, mz: -1 }));
  assert.ok(log.some((e) => e.type === 'perfect'), log.map((e) => e.type).join());
  assert.equal(g.sim.you.hp, hp);
  assert.ok(g.sim.you.edge > 0);
  assert.ok(ROLL.safe[1] < ROLL.t, 'the end of a roll is not safe');
});

test('standing still gets you killed, and it is said by whom', () => {
  const g = fresh({ room: 4 });
  g.sim.units[1].x = 0;
  g.sim.units[1].z = 12;
  go(g.sim, 90);
  assert.equal(g.sim.over, 'dead');
  assert.ok(g.sim.by.k.name);
  assert.equal(g.soul.deaths, 1);
});

test('every power can be used', () => {
  for (const id of Object.keys(POWERS)) {
    const g = fresh({ room: 3, slots: [id], belly: { [id]: 5 } });
    const o = g.sim.units[1];
    Object.assign(o, { x: 0, z: 11, hp: 5000, maxHp: 5000, state: 'move' });
    const log = go(g.sim, 4, idle({ press: { p0: 1 }, target: o }));
    assert.ok(log.some((e) => e.type === 'cast'), id);
    assert.ok(Number.isFinite(g.sim.you.x + g.sim.you.z + g.sim.you.hp), id);
    if (!['rage', 'blade', 'still', 'grasp'].includes(id)) assert.ok(log.some((e) => e.type === 'hit'), `${id} hurts`);
  }
});

test('the great ones rise, and change at half their life', () => {
  for (const kind of LANDS.flatMap((l) => l.great)) {
    const land = LANDS.findIndex((l) => l.great.includes(kind));
    const g = fresh({ land, room: ROOMS + 1, great: [kind, kind, kind] });
    g.sim.you.z = 5;
    assert.ok(go(g.sim, 3).some((e) => e.type === 'great'));
    const o = g.sim.great;
    g.sim.you.hp = g.sim.you.maxHp = 1e6;
    o.hp = o.maxHp * 0.53;
    o.safe = 0;
    o.stun = 30; // (the robot is no fighter: hold him still for it)
    let log = [];
    for (let i = 0; i < 40 && o.phase < 2; i++) log.push(...go(g.sim, 0.5, idle({ press: { light: 1 }, target: o, mx: Math.sign(o.x - g.sim.you.x), mz: Math.sign(o.z - g.sim.you.z) })));
    assert.equal(o.phase, 2, kind);
    o.stun = 0;
    log = go(g.sim, 50);
    const used = new Set(log.filter((e) => e.type === 'wind').map((e) => e.m.id));
    assert.ok(used.size >= 4, `${kind} uses ${[...used]}`);
    assert.ok([...used].some((m) => A[m].late), `${kind} has something new`);
  }
});

test('levels give scars and room for more powers', () => {
  const { run, soul } = fresh();
  const before = stats(run, soul).dmg;
  gainXp(run, 2000);
  assert.ok(run.lvl >= 12);
  assert.equal(slotCount(run), 5);
  const offer = offerScars(run, soul, createRng(1));
  assert.equal(new Set(offer).size, 3);
  takeScar(run, 'edge');
  assert.ok(stats(run, soul).dmg > before);
  for (const id of Object.keys(SCARS)) takeScar(run, id);
});

test('powers change places', () => {
  const { run, soul } = fresh({ lvl: 5 });
  for (const p of ['fire', 'frost', 'bolt', 'step']) eat(run, soul, p);
  assert.deepEqual(run.slots, ['fire', 'frost', 'bolt']);
  equip(run, 'step', 0);
  equip(run, 'bolt', 1);
  assert.deepEqual(run.slots, ['step', 'bolt', 'frost']);
});

test('gates lead to the great one and on to the next land', () => {
  const { run } = fresh();
  for (let i = 1; i < ROOMS; i++) {
    const g = gatesAfter(run, createRng(i));
    assert.equal(new Set(g).size, 2);
    assert.ok(g.every((x) => GATES[x]));
    enter(run, g[0]);
  }
  assert.deepEqual(gatesAfter(run, createRng(1)), ['great']);
  enter(run, 'great');
  assert.deepEqual(gatesAfter(run, createRng(1)), ['land']);
  enter(run, 'land');
  assert.equal(run.land, 1);
  assert.equal(run.room, 1);
});

test('marrow buys things that stay', () => {
  const soul = newSoul();
  assert.ok(!buy(soul, 'flesh'));
  soul.marrow = 1000;
  for (const id of Object.keys(ALTAR)) assert.ok(buy(soul, id), id);
  soul.known.push('fire');
  const run = newRun(soul, createRng(1));
  assert.equal(stats(run, soul).maxHp, 110);
  assert.equal(run.flasks, 4);
  assert.deepEqual(run.slots, ['fire']);
  assert.equal(offerScars(run, soul, createRng(2)).length, 4);
});

test('a robot can play whole gates; nobody leaves the arena or turns into nothing', () => {
  for (const seed of [1, 2, 3]) {
    const soul = newSoul();
    const rng = createRng(seed);
    const run = newRun(soul, rng);
    const bot = createBot(rng, 1);
    for (let gate = 0; gate < 4; gate++) {
      const sim = createSim(run, soul);
      for (let i = 0; i < 60 * 150 && !sim.over; i++) {
        sim.step(DT, bot(sim, DT));
        sim.events.length = 0;
        while (run.owed && sim.won) takeScar(run, offerScars(run, soul, rng)[0]);
        for (const u of sim.units) assert.ok(Math.hypot(u.x, u.z) < 25 && Number.isFinite(u.hp), u.kind || 'you');
      }
      assert.ok(sim.over, 'it ends');
      if (sim.over === 'dead') break;
      enter(run, sim.next);
    }
  }
});
void BLOWS;
