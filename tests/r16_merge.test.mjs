// Round 16, the merge (DESIGN §41.0): the seams between the base, bosses, talk and screens.
// Each test here proves one seam the three builders could not see from their own branch:
//   - the whole game bundles cleanly once the three are joined;
//   - Lyra's boss memory (bosses) against the forgiveness rule (talk): she can turn mid-fight;
//   - Harvest's removal (base) against the tempter's consent and chips (talk) and saves;
//   - the boss warning (bosses) against the toast queue and Notices history (screens);
//   - the offline notices (talk) against the toast queue and Notices history (screens);
//   - the new bosses' rewards (bosses) against missions, BOSS_REWARDS and the shop.
// The browser half is scripts/r16_story.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeGame, step, put } from './murder_world.mjs';
import { BossManager } from '../src/bosses/manager.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ------------------------------------------------------------------ the bundle

test('merge: the joined game bundles with no warnings (no duplicate class member hides a method)', async () => {
  const { build } = await import('esbuild');
  const r = await build({ entryPoints: [path.join(ROOT, 'src/main.js')], bundle: true, format: 'iife', target: ['es2020'], write: false, logLevel: 'silent' });
  const words = r.warnings.map((w) => `${w.location?.file}:${w.location?.line} ${w.text}`);
  assert.deepEqual(words, []);
});

// ------------------------------------------------------------------ Lyra's boss memory x forgiveness

// A real Varek fight on the real vale, Lyra at the stranger's side when it starts.
function varekFight() {
  const g = makeGame({ hour: 12 });
  g.bosses = new BossManager(g);
  g.bosses.onWorldBuilt();
  const b = g.bosses.get('varek');
  const a = g.bosses.arenas.varek;
  const P = g.player;
  const L = g.companion;
  put(P, a.x - 20, a.y);
  put(L, a.x - 36, a.y);
  P.maxHp = 5000;
  P.hp = 5000;
  g.bosses.begin('varek');
  return { g, b, P, L };
}

function beat(g, b) {
  const L = g.companion;
  const n0 = (L.mind.memory.all?.() || []).length;
  b.hp = 0;
  g.bosses.onDefeatBegin(b);
  g.bosses.runTimers(5);
  return (L.mind.memory.all?.() || []).slice(n0).map((m) => m.text);
}

test('merge: Lyra joins a boss fight, is struck on purpose until she turns on you; the boss falls: no "together"', () => {
  const { g, b, P, L } = varekFight();
  assert.equal(g.bosses.active?.lyraSelf, 'joined', 'she joined of her own verdict');
  for (let i = 0; i < 8; i++) {
    P.hp = P.maxHp;
    L.hp = L.maxHp;
    put(L, P.x + 16, P.y);
    g.combat.damage(P, L, 4, { kind: 'melee' });
    step(g, 1.5);
  }
  assert.ok(g.bosses.active, 'the fight is still on');
  const state = L.mind.companionship;
  assert.ok(L.behavior.fightBack || (state !== 'together' && state !== 'wary'), `she turned: ${state}`);
  const said = [];
  const say0 = L.mind.say;
  L.mind.say = (t, o) => (said.push(t), say0?.call(L.mind, t, o));
  const mems = beat(g, b);
  assert.ok(!mems.some((t) => /together/.test(t)), `no "together" after she turned: ${JSON.stringify(mems)}`);
  assert.ok(!said.some((t) => /Varek/.test(t) && /down|beat|done/i.test(t)), `no cheerful win line: ${JSON.stringify(said)}`);
});

test('merge: a stray hit or two forgiven (talk) leaves her memory of the fight whole: "together"', () => {
  const { g, b, P, L } = varekFight();
  for (let i = 0; i < 2; i++) {
    L.hp = L.maxHp;
    put(L, P.x + 16, P.y);
    g.combat.damage(P, L, 3, { exact: true, crit: false, kind: 'melee' });
    step(g, 1.5);
  }
  assert.ok(!L.behavior.fightBack, 'two strays are forgiven: she does not fight you');
  const mems = beat(g, b);
  assert.deepEqual(mems, ['We beat Varek One-Eye together.']);
});
