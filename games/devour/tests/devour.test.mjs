import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBot } from '../src/bots.js';
import { KINDS, landOf, POWER_IDS, POWERS } from '../src/data.js';
import { eat, equip, gainXp, newLife, offerGifts, rank, slotCount, takeGift } from '../src/life.js';
import { createRng } from '../src/rng.js';
import { createSim, layout } from '../src/sim.js';

const still = { mx: 0, mz: 0, yaw: 0, target: null, press: {}, hold: {} };
const run = (sim, secs, input = {}) => {
  const seen = [];
  for (let t = 0; t < secs; t += 1 / 60) {
    sim.step(1 / 60, { ...still, ...input, press: t === 0 ? input.press || {} : {} });
    seen.push(...sim.events.splice(0));
  }
  return seen;
};
// one enemy beside you, nobody else
const alone = (life, kind = 'archer', hp = 1) => {
  const sim = createSim(life, { seed: 5 });
  const o = sim.units.find((u) => u.kind === kind && !u.ruler);
  sim.units.splice(0, sim.units.length, sim.you, o);
  sim.camps.length = 0;
  Object.assign(sim.you, { x: 0, z: 0, yaw: 0 });
  Object.assign(o, { x: 0, z: 1.4, hp: o.maxHp * hp, stun: 9 });
  return { sim, o };
};

test('you start with no power at all', () => {
  const life = newLife();
  assert.deepEqual([life.belly, life.slots, slotCount(life)], [{}, [], 1]);
  const sim = createSim(life, { seed: 1 });
  const seen = run(sim, 0.5, { press: { p0: 1 } });
  assert.ok(!seen.some((e) => e.type === 'cast'));
});
test('a weak enemy is swallowed whole and its power is yours', () => {
  const life = newLife();
  const { sim, o } = alone(life, 'archer', 0.1);
  const seen = run(sim, 1, { press: { bite: 1 } });
  const e = seen.find((x) => x.type === 'eaten');
  assert.equal(e?.id, 'arrows');
  assert.ok(e.fresh && life.belly.arrows === 1 && life.slots[0] === 'arrows' && !o.alive);
  o.alive = false;
  assert.ok(run(sim, 0.5, { press: { p0: 1 } }).some((x) => x.type === 'cast' && x.u.you), 'and you can use it');
});
test('a strong enemy is only bitten', () => {
  const life = newLife();
  const { sim, o } = alone(life, 'knight', 1);
  const seen = run(sim, 0.4, { press: { bite: 1 } });
  assert.ok(!seen.some((e) => e.type === 'eaten') && o.hp < o.maxHp && o.alive);
});
test('levels bring slots, and a new slot is filled from the belly', () => {
  const life = newLife();
  for (const id of ['charge', 'fire', 'frost']) eat(life, id);
  assert.equal(life.slots.length, 1);
  while (life.lvl < 15) gainXp(life, 50);
  assert.equal(slotCount(life), 5);
  assert.equal(life.slots.length, 3);
  assert.equal(life.owed, 14);
});
test('eating the same kind again raises the rank', () => {
  const life = newLife();
  for (let i = 0; i < 4; i++) eat(life, 'fire');
  assert.equal(rank(life, 'fire'), 2);
});
test('powers can be swapped between slots, never doubled', () => {
  const life = { ...newLife(), lvl: 6 };
  for (const id of ['charge', 'fire', 'frost', 'bolt']) eat(life, id);
  equip(life, 'bolt', 0);
  equip(life, 'fire', 2);
  assert.equal(new Set(life.slots).size, life.slots.length);
  assert.equal(life.slots[0], 'bolt');
  assert.equal(equip(life, 'bolt', 4), false);
});
test('gifts: three different ones, and taking one pays for it', () => {
  const life = { ...newLife(), owed: 1 };
  const three = offerGifts(life, createRng(2));
  assert.equal(new Set(three).size, 3);
  takeGift(life, three[0]);
  assert.equal(life.owed, 0);
});
test('every power works for you without an error and ends', () => {
  for (const id of POWER_IDS) {
    const life = { ...newLife(), lvl: 10, belly: { [id]: 40 }, slots: [id] };
    const { sim, o } = alone(life, 'knight', 1);
    sim.you.hp = sim.you.maxHp / 2;
    o.z = 3;
    const seen = run(sim, 6, { press: { p0: 1 } });
    assert.ok(seen.some((e) => e.type === 'cast' && e.id === id), id);
    for (const u of sim.units) assert.ok(Number.isFinite(u.x + u.z + u.hp + u.y), id);
  }
});
test('eating the ruler opens the gate to the next land', () => {
  const life = { ...newLife(), lvl: 8 };
  const sim = createSim(life, { seed: 4 });
  const r = sim.ruler;
  sim.units.splice(0, sim.units.length, sim.you, r);
  Object.assign(sim.you, { x: r.x, z: r.z + 1.8, yaw: Math.PI });
  Object.assign(r, { hp: 1, stun: 9 });
  run(sim, 2.5, { press: { bite: 1 }, yaw: Math.PI });
  assert.ok(sim.portal && life.belly.stone && life.open === 2);
  Object.assign(sim.you, { x: sim.portal.x, z: sim.portal.z });
  run(sim, 2);
  assert.equal(sim.over, 'next');
});
test('death keeps your level and your belly', () => {
  const life = { ...newLife(), lvl: 3, belly: { fire: 2 }, slots: ['fire'] };
  const { sim, o } = alone(life, 'knight', 1);
  Object.assign(o, { stun: 0, state: 'fight', foe: sim.you, home: { x: 0, z: 0 } });
  sim.you.hp = 1;
  run(sim, 12);
  assert.equal(sim.over, 'dead');
  assert.deepEqual([life.lvl, life.belly, life.deaths], [3, { fire: 2 }, 1]);
});
test('you cannot be hit while you roll', () => {
  const { sim, o } = alone(newLife(), 'knight', 1);
  Object.assign(o, { stun: 0, state: 'fight', foe: sim.you, home: { x: 0, z: 0 } });
  for (let t = 0; t < 400; t++) {
    const rolled = sim.you.roll > 0;
    const hp = sim.you.hp;
    sim.step(1 / 60, { ...still, press: t % 50 === 0 ? { roll: 1 } : {} });
    if (rolled && sim.you.roll > 0) assert.ok(sim.you.hp >= hp);
  }
});
test('all lands: known kinds and powers, a clear start, a ruler', () => {
  for (let n = 1; n <= 14; n++) {
    const l = landOf(n);
    for (const k of [...l.men, ...l.bones, l.ruler.kind]) assert.ok(KINDS[k], k);
    assert.ok(POWERS[l.ruler.power] && POWERS[l.ruler.second]);
    assert.ok(!layout(n).solid.some((s) => Math.hypot(s.x, s.z - 42) < s.r + 1), `start of land ${n}`);
  }
});
test('the same seed gives the same hunt', () => {
  const go = () => {
    const life = newLife();
    const sim = createSim(life, { seed: 9 });
    const bot = createBot(createRng(3), 0.6);
    for (let i = 0; i < 1800; i++) sim.step(1 / 60, bot(sim, 1 / 60));
    return JSON.stringify([life, sim.units.length, sim.you.x]);
  };
  assert.equal(go(), go());
});
