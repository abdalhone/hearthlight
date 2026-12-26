// The rules that matter: what the town learns, what knowing does, fakes, the endless nights.
//   node --test games/boss/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHabits, fade, freshTown, see, teach } from '../src/knowledge.js';
import { attackOf, makeParty, newRun, offer, partySize, take } from '../src/run.js';
import { createNight } from '../src/sim.js';
import { createRng } from '../src/rng.js';
import { CLASSES, MAX_IN_HALL } from '../src/data.js';
import { blocked, buy, lift, putDown, createWays, priceOf, takeBack } from '../src/dungeon.js';
import { upgrade } from '../src/run.js';
import { playNight, playRun } from '../tools/measure.mjs';

const hero = () => ({ know: freshTown(), seen: {} });

test('one who escapes teaches far more than one who dies', () => {
  const learn = (alive) => {
    const h = hero();
    for (let i = 0; i < 4; i++) see(h, 'sweep', true);
    const town = freshTown();
    teach(town, h, alive);
    return town.sweep;
  };
  assert.ok(learn(false) > 0.02, 'the dead teach a little');
  assert.ok(learn(true) > learn(false) * 2.5);
  assert.ok(learn(true) <= 0.4 + 1e-9);
});
test('what nobody saw tonight fades; a changed attack is mostly forgotten', () => {
  const town = { ...freshTown(), sweep: 0.8, leap: 0.8 };
  fade(town, new Set(['sweep']));
  assert.equal(town.sweep, 0.8);
  assert.ok(town.leap < 0.8);
  const run = newRun(1);
  run.town.slam = 0.9;
  take(run, 'change:slam:late');
  assert.ok(run.town.slam < 0.3);
  assert.ok(attackOf(run, 'slam').wind > 1.2);
});
test('habits: a fixed order is expected, a broken one is not', () => {
  const h = createHabits();
  for (let n = 0; n < 4; n++) {
    h.startNight();
    for (let i = 0; i < 4; i++) h.note(i % 2 ? 'slam' : 'sweep');
  }
  h.startNight();
  assert.equal(h.expect().what, 'sweep');
  h.note('sweep');
  assert.equal(h.expect().what, 'slam');
  const m = createHabits();
  const r = createRng(3);
  for (let i = 0; i < 60; i++) m.note(r.pick(['sweep', 'slam', 'leap']));
  assert.ok((m.expect()?.sure || 0) < 0.75);
});

// one sweep at heroes who stand around the boss
function blow(know, { fakeAt = 0, id = 'sweep', fake = 0, n = 300 } = {}) {
  let hits = 0;
  let fooled = 0;
  for (let s = 1; s <= n; s++) {
    const run = newRun(s);
    const h = { name: 'A', kind: 'barbarian', hp: 500, maxHp: 500, dmg: 1, brave: true, know: { ...freshTown(), [id]: know, fake }, seen: {} };
    const sim = createNight(run, { seed: s, party: [h] });
    for (let i = 0; i < 100; i++) sim.step(1 / 60, { yaw: 0 });
    Object.assign(sim.heroes[0], { x: 0, z: sim.boss.z + 2.6, state: 'fight', next: 9 });
    sim.events.length = 0;
    for (let i = 0; i < 70; i++) {
      const hold = fakeAt && sim.boss.act && sim.boss.act.t > sim.boss.act.wind * fakeAt ? {} : i < 60 && !(fakeAt && i > 5 && !sim.boss.act) ? { [id]: true } : {};
      sim.step(1 / 60, { yaw: 0, hold });
      if (fakeAt && i > 5 && !Object.keys(hold).length) break;
    }
    if (sim.events.some((e) => e.type === 'hit' && !e.blocked)) hits++;
    if (sim.events.some((e) => e.type === 'fooled')) fooled++;
  }
  return { hits: hits / n, fooled: fooled / n };
}
test('the better they know an attack, the less it hits', () => {
  const [a, b, c] = [0, 0.6, 1].map((k) => blow(k).hits);
  assert.ok(a > 0.95, `unknown: ${a}`);
  assert.ok(b < a - 0.15 && c < b - 0.2, `${a} ${b} ${c}`);
});
test('a fake fools those who know the attack, not those who do not, and less once they know fakes', () => {
  assert.equal(blow(0, { fakeAt: 0.7 }).fooled, 0);
  const wise = blow(1, { fakeAt: 0.7 }).fooled;
  assert.ok(wise > 0.7, String(wise));
  assert.ok(blow(1, { fakeAt: 0.7, fake: 1 }).fooled < wise * 0.5);
});
test('a quick click is an attack, not a fake', () => {
  const sim = createNight(newRun(2), { seed: 2 });
  for (let i = 0; i < 90; i++) sim.step(1 / 60, { yaw: 0, hold: i < 4 ? { sweep: true } : {} });
  assert.ok(sim.events.some((e) => e.type === 'strike'));
  assert.ok(!sim.events.some((e) => e.type === 'fake'));
});
test('the nights never end: always three cards, parties grow, ten at most in the hall', () => {
  const run = newRun(9);
  const rng = createRng(4);
  for (let n = 1; n <= 80; n++) {
    run.night = n;
    const c = offer(run, rng);
    assert.equal(c.length, 3, `night ${n}`);
    assert.equal(new Set(c.map((x) => x.id)).size, 3);
    take(run, c[rng.int(3)].id);
    for (const h of makeParty(run, rng)) assert.ok(CLASSES[h.kind] && h.hp > 0 && h.name);
  }
  assert.ok(partySize(30) > partySize(10) && partySize(10) > partySize(3));
  run.night = 30;
  run.maxHp = 1e6;
  const sim = createNight(run, { seed: 5 });
  let most = 0;
  for (let i = 0; i < 60 * 40 && !sim.over; i++) {
    sim.step(1 / 60, { yaw: 0 });
    most = Math.max(most, sim.heroes.filter((h) => h.alive && !h.out).length);
  }
  assert.equal(most, MAX_IN_HALL);
});
test('every night ends, and a run can be saved and read back', () => {
  for (let s = 1; s <= 12; s++) {
    const run = JSON.parse(JSON.stringify({ ...newRun(s), night: s }));
    const sim = playNight(run, 'mix', s);
    assert.ok(sim.t < 390, `night ${s} took ${sim.t}`);
    sim.finish();
    assert.doesNotThrow(() => createNight(JSON.parse(JSON.stringify(run)), {}));
  }
});
test('one trick is beaten sooner than mixing', () => {
  const avg = (st) => [1, 2, 3, 4, 5, 6].reduce((a, s) => a + playRun(st, s, { cards: 'health' }).log.length, 0) / 6;
  assert.ok(avg('sweep') + 1.5 < avg('fakes'));
});
test('locked on, a leap goes to that hero and not to a nearer one on the way', () => {
  const run = newRun(3);
  const mk = (name) => ({ name, kind: 'barbarian', hp: 900, maxHp: 900, dmg: 1, brave: true, know: freshTown(), seen: {} });
  const sim = createNight(run, { seed: 3, party: [mk('A'), mk('B')] });
  for (let i = 0; i < 130; i++) sim.step(1 / 60, { yaw: 0 });
  const [a, b] = sim.heroes;
  Object.assign(a, { x: 0, z: sim.boss.z + 4, state: 'held', t: 9 });
  Object.assign(b, { x: 1, z: sim.boss.z + 10, state: 'held', t: 9 });
  const yaw = Math.atan2(b.x - sim.boss.x, b.z - sim.boss.z);
  for (let i = 0; i < 90; i++) sim.step(1 / 60, { yaw, target: b, hold: i < 60 ? { leap: true } : {} });
  assert.ok(sim.events.some((e) => e.type === 'hit' && e.h === b));
  assert.ok(!sim.events.some((e) => e.type === 'hit' && e.h === a));
});

test('the shop: prices, places, and the full price back', () => {
  const run = newRun(1);
  assert.ok(buy(run, 'spikes', 0, 8, 0).why, 'no gold, no spikes');
  run.gold = 200;
  assert.ok(buy(run, 'spikes', 0, 8, 0).t);
  assert.ok(priceOf(run, 'spikes') > 15, 'the next costs more');
  assert.ok(buy(run, 'spikes', 0, 8, 0).why, 'not on top of another');
  assert.ok(blocked(run, { k: 'wall', x: 0, z: 29, r: 0 }), 'not in a doorway');
  for (let i = 0; i < 3; i++) {
    run.gold = 200;
    assert.ok(buy(run, 'gate', 1, 28, 0).t);
  }
  assert.ok(buy(run, 'gate', 1, 28, 0).why, 'three gates on a door at most');
  run.gold = 0;
  const [t] = run.things;
  takeBack(run, t);
  assert.equal(run.gold, t.paid);
});

test('kills pay, and the gold is kept', () => {
  const run = newRun(4);
  const sim = playNight(run, 'mix', 4);
  sim.finish();
  assert.ok(sim.stats.kills > 0 && run.gold >= sim.stats.gold && run.gold > 0);
});

test('a run saved by the older game still opens', () => {
  const run = newRun(4);
  delete run.gold;
  delete run.things;
  run.traps = 3;
  upgrade(run);
  assert.equal(run.gold, 75);
  assert.ok(!playNight(run, 'mix', 4).over.includes('undefined'));
});

test('heroes walk around a wall, and break one that shuts them in', () => {
  const wall = (x, z, r = 0) => ({ x, z, r, left: 4 });
  const walk = (ways, x, z, gx, gz) => {
    const f = ways.field(gx, gz);
    for (let i = 0; i < 200; i++) {
      if (Math.hypot(x - gx, z - gz) < 1.5) return 'there';
      const n = ways.next(f, x, z);
      if (!n) return 'stuck';
      if (n.wall) return 'breaks';
      x = n.x;
      z = n.z;
    }
    return 'lost';
  };
  assert.equal(walk(createWays([wall(0, 5.5)]), 0, 0, 0, 12), 'there');
  const row = Array.from({ length: 12 }, (_, i) => wall(-22 + i * 4, 5.5));
  assert.equal(walk(createWays(row), 0, 0, 0, 12), 'breaks');
});

test('a gate holds a runner', () => {
  const time = (gates) => {
    const run = newRun(9);
    for (const door of ['south', 'east', 'west']) for (let i = 0; i < gates; i++) run.things.push({ k: 'gate', x: 0, z: 0, r: 0, door });
    const sim = createNight(run, { seed: 9 });
    let out = 0;
    let sent = false;
    while (sim.t < 90 && !sim.over) {
      sim.step(1 / 60, { mx: 0, mz: 0, yaw: 0 });
      sim.boss.hp = run.maxHp;
      if (!sent && sim.t > 8) {
        sent = true;
        sim.waiting.length = 0;
        sim.heroes.forEach((h, i) => (i ? ((h.alive = false), (h.state = 'dead')) : (h.hp = h.maxHp * 0.05))); // one runner
      }
      if (sim.stats.escaped && !out) out = sim.t;
    }
    return out;
  };
  const open = time(0);
  if (open) assert.ok(!time(2) || time(2) > open + 8, `${open} then ${time(2)}`);
  else assert.fail('nobody ran');
});

test('a hall full of walls never leaves a hero stuck for good', () => {
  for (let s = 1; s <= 6; s++) {
    const run = newRun(s);
    run.night = 10;
    run.maxHp = 5000;
    run.gold = 5000;
    for (let i = 0; i < 40; i++) buy(run, i % 3 ? 'wall' : 'tower', ((i * 37 * s) % 40) - 20, ((i * 23 * s) % 50) - 22, i % 2);
    const sim = playNight(run, 'mix', s);
    assert.ok(sim.t < 390, `night with walls, seed ${s}: ${sim.t.toFixed(0)} s, ${sim.heroes.filter((h) => h.alive && !h.out).length} left`);
  }
});

test('moving keeps the price; endless gold costs nothing', () => {
  const run = newRun(1);
  run.gold = 50;
  const { t } = buy(run, 'tar', 0, 8, 0);
  const left = run.gold;
  lift(run, t);
  assert.ok(putDown(run, t, 0, 29, 0).why, 'not in a doorway');
  const moved = putDown(run, t, 6, 2, 0).t;
  assert.deepEqual([moved.x, moved.z, moved.paid, run.gold, run.things.length], [6, 2, t.paid, left, 1]);
  const free = { ...newRun(2), free: true };
  assert.ok(buy(free, 'tower', 0, 8, 0).t);
  assert.deepEqual([free.gold, priceOf(free, 'tower')], [0, 0]);
});
