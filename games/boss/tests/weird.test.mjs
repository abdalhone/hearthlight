// The weird powers: they do what their words say, and a night without them is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNight } from '../src/sim.js';
import { newRun } from '../src/run.js';
import { createBot } from '../src/bots.js';
import { createRng } from '../src/rng.js';
import { POWER_IDS, QUIRK_IDS, TWISTS, twistOf } from '../src/weird.js';

const play = (run, opts, each = () => {}) => {
  const s = createNight(run, { seed: 5, ...opts });
  const bot = createBot('mix', createRng(3));
  const seen = [];
  while (!s.over && s.t < 300) {
    s.step(1 / 60, bot(s, 1 / 60));
    for (const e of s.events.splice(0)) seen.push(e);
    each(s);
    for (const o of [s.boss, ...s.heroes]) assert.ok(Number.isFinite(o.x + o.z + o.y + o.hp), 'every place and number stays a number');
  }
  return { s, seen };
};
const late = (n, seed = 4) => ({ ...newRun(seed), night: n, maxHp: 3000, owned: ['sweep', 'slam', 'leap', 'breath', 'hands'] });

test('without them nothing odd happens', () => {
  const { s, seen } = play(late(8), {});
  assert.ok(s.heroes.every((h) => !h.w));
  assert.ok(!seen.some((e) => ['mutate', 'power', 'boom', 'echo'].includes(e.type)));
});
test('every twist comes once before one comes twice, and night 1 is quiet', () => {
  const run = newRun(9);
  assert.equal(twistOf(run, 1), 'quiet');
  const n = Object.keys(TWISTS).length;
  assert.equal(new Set(Array.from({ length: n }, (_, i) => twistOf(run, i + 2))).size, n);
  assert.equal(twistOf(run, 7), twistOf(run, 7));
});
test('whole nights with every power end, and everyone is dead or gone', () => {
  const kinds = new Set();
  const powers = new Set();
  for (let n = 2; n < 26; n++) {
    const { s, seen } = play(late(n, n), { weird: true, seed: n });
    assert.ok(s.over, `night ${n} ends`);
    for (const h of s.heroes) kinds.add(h.w);
    for (const e of seen) if (e.type === 'power') powers.add(e.id);
    if (s.over === 'won') {
      assert.ok(s.all.every((h) => !h.alive || h.out));
      assert.equal(s.stats.kills + s.stats.escaped, s.stats.size);
    }
    s.finish();
  }
  for (const q of QUIRK_IDS) assert.ok(kinds.has(q), q);
  for (const p of POWER_IDS) assert.ok(powers.has(p), p);
});
// two or three who stand near you, and you slam the first
const scene = (quirks) => {
  const run = late(6);
  const s = createNight(run, { seed: 8, weird: true });
  for (let i = 0; i < 240; i++) s.step(1 / 60, { yaw: 0, hold: {} });
  s.events.length = 0;
  s.boss.powerT = 999;
  s.boss.power = null;
  s.boss.x = s.boss.z = 0;
  s.heroes.forEach((h, i) => Object.assign(h, { x: 15, z: -18 + i, state: 'fight', fleeing: false, plan: null, know: {}, next: 9 }));
  quirks.forEach((q, i) => {
    s.change(s.heroes[i], q);
    Object.assign(s.heroes[i], { x: i * 1.3, z: 3, next: 9, brave: true });
    s.heroes[i].c.flee = 0; // (they stay, however badly hurt)
  });
  return s;
};
const slam = (s, secs = 2) => {
  const ev = [];
  for (let t = 0; t < secs; t += 1 / 60) {
    s.step(1 / 60, { yaw: 0, hold: t < 0.02 ? { slam: 1 } : {} });
    ev.push(...s.events.splice(0));
  }
  return ev;
};
test('a bomb takes its friends with it', () => {
  const s = scene(['bomb', null]);
  s.heroes[0].hp = 1;
  const friend = s.heroes[1];
  friend.x = 0; friend.z = 8.5; // out of reach of the slam
  s.heroes[0].z = 6;
  const hp = friend.hp;
  const ev = slam(s, 1.2);
  assert.ok(ev.some((e) => e.type === 'boom'));
  assert.ok(friend.hp < hp);
});
test('a double leaves two tiny ones, which count', () => {
  const s = scene(['split']);
  const n = s.stats.size;
  s.heroes[0].hp = 1;
  slam(s, 1.2);
  assert.equal(s.stats.size, n + 2);
  assert.equal(s.heroes.filter((h) => h.w === 'tiny').length >= 2, true);
});
test('a ghost that fades cannot be hit', () => {
  const s = scene(['ghost']);
  const h = s.heroes[0];
  const hp = h.hp;
  const ev = [];
  for (let t = 0; t < 1.1; t += 1 / 60) {
    h.ghost = 1;
    h.oddT = 1;
    s.step(1 / 60, { yaw: 0, hold: t < 0.02 ? { slam: 1 } : {} });
    ev.push(...s.events.splice(0));
  }
  assert.ok(ev.some((e) => e.type === 'through'));
  assert.equal(h.hp, hp);
});
test('a short tap of a finger strikes, however late the game hears of it', () => {
  const s = scene([null]);
  const ev = [];
  for (let t = 0; t < 1.5; t += 1 / 60) {
    s.step(1 / 60, { yaw: 0, hold: t < 0.4 ? { slam: 1 } : {}, tap: t > 0.39 && t < 0.42 ? { slam: 1 } : {} });
    ev.push(...s.events.splice(0));
  }
  assert.ok(ev.some((e) => e.type === 'strike' && e.id === 'slam'));
  assert.ok(!ev.some((e) => e.type === 'fake'));
});
