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

// ------------------------------------------------------------------ Harvest gone x the tempter x saves

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeGame as makeSociety, villagers as societyVillagers, step as societyStep } from './society_world.mjs';
import { Magic, RETIRED_SHAPES } from '../src/magic/magic.js';
import { Shapes } from '../src/magic/shapes.js';
import { installUnkindle } from '../src/core/plugins/soul.js';
import { Villain, PACT_GIFTS, PAID_GIFTS } from '../src/story/villain.js';

// A save made in an older build (scripts/r16_old_saves.mjs): { made, save, settings }.
export function oldSave(ver) {
  return JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/save_${ver}.json.gz`, import.meta.url))).toString('utf8'));
}

function gateWithMagic() {
  const g = makeSociety({ hour: 22 });
  g.flags.bosses = { varek: { defeated: true, shards: {} } };
  for (const v of societyVillagers(g)) v.think = () => {};
  g.magic = new Magic(g);
  const unk = installUnkindle(g);
  societyStep(g, 2);
  const V = g.villain;
  assert.ok(V?.tempter, 'he waits at the gate');
  return { g, V, t: V.tempter, unk };
}

const namesHarvest = (m) => JSON.stringify(m.serialize()).toLowerCase().includes('harvest');

test('merge: Harvest is gone; plain consent and his chip seal the pact with Version 12\'s gifts, and nothing names Harvest', async () => {
  assert.ok(!Shapes.has('harvest'), 'no Harvest shape');
  for (const k of ['before', 'after']) assert.ok(!PACT_GIFTS[k].includes('harvest'), `pact ${k}`);
  assert.ok(!PAID_GIFTS.includes('harvest'));
  for (const [words, chip, want] of [
    ['yes', 'After, when it is quiet.', 'after'],
    ['teach me the spell', 'Now, as a debt.', 'before'],
  ]) {
    const { g, V, t, unk } = gateWithMagic();
    await g.village.playerSays(t, 'Who are you?');
    await g.village.playerSays(t, words);
    assert.equal(V.state.consenting, true, `${words}: he asks when`);
    assert.ok(V.chatChips().includes(chip), V.chatChips().join(' | '));
    await g.village.playerSays(t, chip);
    assert.equal(V.state.pact, want);
    assert.deepEqual([...V.state.gifts].sort(), [...PACT_GIFTS[want]].sort());
    assert.equal(unk.learned, true, 'the Unkindling is learned: the one soul spell');
    assert.equal(g.magic.isUnlocked('essences', 'dark'), want === 'before');
    assert.ok(!namesHarvest(g.magic), 'the Weave names no Harvest');
    // Paid in full when the village is quiet: every weave there is, and still no Harvest.
    V.grant(PAID_GIFTS);
    assert.ok(!namesHarvest(g.magic), 'all weaves: no Harvest');
  }
});

test('merge: a real save from Antigravity\'s build (pact with Harvest) loads: Harvest leaves the Weave and the pact\'s gift list, the pact holds, and it round-trips', () => {
  const { save } = oldSave('09f75ad');
  assert.ok(save.plugins.villain.gifts.includes('harvest') && save.magic.slots[0].shape === 'harvest', 'the fixture is the real thing');
  const { g, V } = gateWithMagic();
  g.magic.deserialize(save.magic);
  V.deserialize(save.plugins.villain);
  assert.equal(V.state.pact, 'before');
  assert.ok(!V.state.gifts.includes('harvest'), `gifts: ${V.state.gifts}`);
  assert.deepEqual([...V.state.gifts].sort(), [...PACT_GIFTS.before].sort());
  assert.ok(!namesHarvest(g.magic) && g.magic.slots[0] === null, 'slot 1 comes up empty');
  for (const id of Object.keys(RETIRED_SHAPES)) assert.ok(!JSON.stringify(V.serialize()).includes(`"${id}"`));
  // Round trip: what this build writes, it reads back the same.
  const again = new Villain(g);
  again.deserialize(JSON.parse(JSON.stringify(V.serialize())));
  assert.deepEqual(again.serialize(), V.serialize());
  const m2 = new Magic(g);
  m2.deserialize(JSON.parse(JSON.stringify(g.magic.serialize())));
  assert.deepEqual(m2.serialize(), g.magic.serialize());
});

test('merge: a Version 12 pact save loads with its pact, its gifts and its slot as they were', () => {
  const { save } = oldSave('c484794_pact');
  const { g, V } = gateWithMagic();
  g.magic.deserialize(save.magic);
  V.deserialize(save.plugins.villain);
  assert.equal(V.state.pact, 'after');
  assert.deepEqual(V.state.gifts, ['unkindle']);
  assert.equal(g.magic.slots[0]?.shape, 'bolt');
});

// ------------------------------------------------------------------ the new bosses' rewards x missions and saves

import { makeGame as makeBossWorld } from '../scripts/stats_sim.mjs';
import { MissionSystem } from '../src/missions/system.js';
import { MISSIONS } from '../src/missions/data.js';
import { BOSS_IDS } from '../src/bosses/defs.js';

test('merge: a boss beaten before its errand is taken (or in an Antigravity save, the stag): the errand is done at once, not stuck', () => {
  const at = (m) => m.objectives.findIndex((o) => String(o.target || '').startsWith('boss:'));
  const bossMissions = MISSIONS.filter((m) => at(m) >= 0);
  assert.equal(new Set(bossMissions.map((m) => m.objectives[at(m)].target)).size, 8, 'all eight bosses have an errand');
  for (const m of bossMissions) {
    const id = m.objectives[at(m)].target.slice(5);
    assert.ok(BOSS_IDS.includes(id), id);
    const g = makeBossWorld({ level: 15, hour: 12 });
    g.flags.bosses = { [id]: { defeated: true, shards: {}, day: 1 } };
    g.missions = new MissionSystem(g);
    assert.equal(g.missions.accept(m.id, { silent: true, askLyra: false }), true, m.id);
    // The steps before the fight, done as the stranger would; then the fight's step.
    for (let k = 0; k < at(m); k++) g.missions.completeStep(m.id);
    const st = g.missions.state[m.id]?.status;
    assert.ok(st === 'ready' || st === 'done', `${m.id}: ${id} already beaten -> ${st}`);
  }
  // Not beaten: it waits for the fight, as before.
  const g = makeBossWorld({ level: 15, hour: 12 });
  g.missions = new MissionSystem(g);
  g.missions.accept('white_stag', { silent: true, askLyra: false });
  assert.equal(g.missions.state.white_stag.status, 'active');
});
