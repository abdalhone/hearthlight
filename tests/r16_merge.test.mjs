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
  // Harvest was its only weave: slot 1 comes back with the starting Spark (verifier B, DESIGN §41.6).
  assert.ok(!namesHarvest(g.magic) && g.magic.slots[0]?.shape === 'bolt', 'slot 1 holds Spark, not Harvest');
  for (const id of Object.keys(RETIRED_SHAPES)) assert.ok(!JSON.stringify(V.serialize()).includes(`"${id}"`));
  // Round trip: what this build writes, it reads back the same.
  const again = new Villain(g);
  again.deserialize(JSON.parse(JSON.stringify(V.serialize())));
  assert.deepEqual(again.serialize(), V.serialize());
  const m2 = new Magic(g);
  m2.deserialize(JSON.parse(JSON.stringify(g.magic.serialize())));
  assert.deepEqual(m2.serialize(), g.magic.serialize());
});

test('final merge: the Antigravity save brought over from localhost:5173 (verifier A) continues with Spark on slot 1 (verifier B), and the key stays behind', async () => {
  const { acceptMove, OLD_ORIGIN, MOVE_TYPE } = await import('../src/core/old_address.js');
  const { SAVE_KEY, SETTINGS_KEY } = await import('../src/core/constants.js');
  const { save, settings } = oldSave('09f75ad');
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const keyName = 'hearthlight.apikey.v1';
  const keys = { [SAVE_KEY]: JSON.stringify(save), [SETTINGS_KEY]: JSON.stringify(settings || {}), [keyName]: 'stand-in-not-a-key' };
  const r = acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys } }, storage);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(store.has(keyName), false, 'the API key never moves');
  const moved = JSON.parse(store.get(SAVE_KEY));
  assert.equal(moved.magic.slots[0].shape, 'harvest', 'the save came over as it was');
  const { g, V } = gateWithMagic();
  g.magic.deserialize(moved.magic);
  V.deserialize(moved.plugins.villain);
  assert.equal(g.magic.slots[0]?.shape, 'bolt', 'slot 1 holds Spark, not an empty bar');
  assert.ok(!namesHarvest(g.magic), 'nothing names Harvest');
  assert.equal(V.state.pact, 'before');
  // A second offer never writes over the game it brought.
  assert.equal(acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys } }, storage).why, 'has_save');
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

// ------------------------------------------------------------------ the boss warning (bosses) x the toast queue and Notices (screens)

import { installFakeDom } from './helpers/fake_dom.mjs';
import { Travel } from '../src/world/travel.js';
import { onTrailEvent } from '../src/world/boss_trails.js';
import { TILE } from '../src/core/constants.js';

// A real game with the wilds, its bosses and the trails, and the real notice stack (toast.js) on a
// phone held sideways (844x390: one notice at a time) or a computer.
async function walkUpTrack(id, { phone = true, heard = false } = {}) {
  const { Toasts } = await import('../src/ui/toast.js');
  const g = makeBossWorld({ level: 1, hour: 12 });
  g.travel = new Travel(g);
  const w = phone ? 844 : 1280;
  const hgt = phone ? 390 : 720;
  const ui = { game: g, stack: [], root: { clientWidth: w, clientHeight: hgt, getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: hgt }) }, top: () => null };
  const T = new Toasts(ui);
  T.place = () => {}; // where on the screen is the browser's business (r16_story.mjs looks)
  g.ui = { ...(g.ui || {}), toasts: T, toast: (text, kind, o) => T.show(text, kind, o) };
  // Heard of first: the warning post where its track leaves the road, read (boss_trails.js).
  if (heard) {
    const post = g.objects.list.find((o) => o.trailBoss === id && /^post_/.test(o.id || ''));
    assert.ok(post, `${id}: its warning post`);
    onTrailEvent(g, 'sign_read', { sign: post });
    assert.ok(T.history.some((n) => /Marked on your map/.test(n.text)), 'the post marks it');
  }
  const a = g.bosses.arenas[id];
  const seen = [];
  for (let d = 20; d >= 1; d -= 0.25) {
    g.player.x = a.x + a.r + d * TILE;
    g.player.y = a.y;
    g.bosses.checkT = 0;
    g.bosses.update(0.1);
    g.travel.update(0.1);
    T.update(0.1);
    for (const t of T.items) if (!t.leaving && !t.queued) seen.push(t.text);
  }
  return { g, T, seen };
}

test('merge: walking up a boss track unannounced, the map mark never takes the level warning off the screen; Notices keeps both', async () => {
  const restore = installFakeDom();
  try {
    for (const phone of [true, false]) {
      for (const id of ['hollow_stag', 'storm_echo', 'iron_shepherd']) {
        const { T } = await walkUpTrack(id, { phone });
        const warn = T.items.find((t) => /^Ahead: /.test(t.text));
        assert.ok(warn && !warn.leaving, `${id} (${phone ? 'phone' : 'computer'}): the warning is still up: ${T.items.map((t) => t.text.slice(0, 40)).join(' | ')}`);
        assert.equal(warn.kind, 'warn');
        if (phone) assert.equal(T.items.filter((t) => !t.leaving && !t.queued)[0], warn, 'first in line on a phone');
        const hist = T.history.map((n) => n.text);
        assert.ok(hist.some((s) => /^Ahead: .*You are level 1/.test(s)), `${id}: the warning is in Notices: ${hist.join(' | ')}`);
        assert.ok(hist.some((s) => /Marked on your map/.test(s)), `${id}: and the map mark`);
      }
    }
  } finally {
    restore();
  }
});

test('merge: a boss already marked by a teller: the warning takes the mark\'s place on screen at once, and Notices keeps both', async () => {
  const restore = installFakeDom();
  try {
    const { T } = await walkUpTrack('hollow_stag', { phone: true, heard: true });
    const live = T.items.filter((t) => !t.leaving);
    assert.equal(live.filter((t) => t.key === 'boss:hollow_stag').length, 1, 'one running notice for the stag');
    assert.match(live.find((t) => t.key === 'boss:hollow_stag').text, /^Ahead: /);
    const hist = T.history.map((n) => `${n.kind}:${n.text}`);
    assert.ok(hist.some((s) => /^quest:.*Marked on your map/.test(s) || /^quest:The village is talking/.test(s)), `the mark is kept: ${hist.join(' | ')}`);
    assert.ok(hist.some((s) => /^warn:Ahead: /.test(s)), 'and the warning');
  } finally {
    restore();
  }
});

// ------------------------------------------------------------------ Lyra's boss memory x being down, the call for help, any companion

import { holdLyra, px } from './murder_world.mjs';
import { wolf } from './survival_world.mjs';

const lyraMems = (L) => (L.mind.memory.all?.() || []).map((m) => m.text);

test('merge: down in a boss fight at Lyra\'s side: the fight is lost, she keeps no win, and H\'s call for help brings her', () => {
  const { g, b, P, L } = varekFight();
  const said = [];
  const say0 = L.mind.say;
  L.mind.say = (t, o) => (said.push(t), say0?.call(L.mind, t, o));
  const n0 = lyraMems(L).length;
  // A blow from the boss itself puts the stranger down.
  P.hp = 1;
  g.combat.damage(b, P, 999, { exact: true, crit: false });
  step(g, 0.5);
  assert.ok(g.survival.fallOf(P), 'down');
  assert.equal(g.bosses.active, null, 'the fight is lost');
  assert.equal(b.hp, b.maxHp, 'the boss goes home whole');
  g.bosses.runTimers(5);
  assert.ok(!lyraMems(L).slice(n0).some((t) => /beat|Varek/i.test(t)), `no memory of a win: ${lyraMems(L).slice(n0).join(' | ')}`);
  assert.ok(!said.some((t) => /Varek/.test(t) && /down|beat|done/i.test(t)), `no win line: ${said.join(' | ')}`);
  // H (the death view's Call for help) reaches her.
  const rec = g.survival.fallOf(P);
  rec.t += 60; // past the call's cooldown
  g.survival.callForHelp(P);
  assert.ok([...rec.responders].some((r) => (r?.id || r) === 'lyra'), `she comes: ${[...rec.responders].map((r) => r?.id || r).join(',')}`);
});

test('merge: Bram walks with you into a boss fight, Lyra back in the village: two stray hits forgiven, the boss falls, and Lyra keeps nothing and says nothing', () => {
  const g = makeGame({ hour: 12 });
  g.bosses = new BossManager(g);
  g.bosses.onWorldBuilt();
  const b = g.bosses.get('varek');
  const a = g.bosses.arenas.varek;
  const P = g.player;
  const L = g.companion;
  holdLyra(g, px(80), px(60));
  L.behavior.setDirective?.({ type: 'stay', x: px(80), y: px(60) });
  const bram = g.entities.get('bram');
  bram.opinionOfPlayer = 70;
  put(P, a.x - 20, a.y);
  put(bram, P.x + 16, P.y);
  g.party.invite(bram);
  assert.equal(g.party.holderId, 'bram');
  P.maxHp = P.hp = 5000;
  g.bosses.begin('varek');
  assert.equal(g.bosses.active.lyraSelf, 'absent', 'Lyra is not in this fight');
  for (let i = 0; i < 2; i++) {
    bram.hp = bram.maxHp;
    put(bram, P.x + 16, P.y);
    g.combat.damage(P, bram, 3, { exact: true, crit: false, kind: 'melee' });
    step(g, 1);
  }
  assert.equal(g.party.holderId, 'bram', 'his two strays are forgiven (talk, §16.2a)');
  const said = [];
  L.mind.say = (t) => said.push(t);
  const n0 = lyraMems(L).length;
  b.hp = 0;
  g.bosses.onDefeatBegin(b);
  g.bosses.runTimers(5);
  assert.deepEqual(lyraMems(L).slice(n0).filter((t) => /Varek/.test(t)), [], 'Lyra was not there');
  assert.deepEqual(said, [], 'and is not heard from the village');
  // Down beside him later (a wolf's bite): H's call brings him.
  const w = wolf(g, P.x + 12, P.y);
  P.hp = 1;
  P.invuln = 0; // (the last blow's grace is over)
  g.combat.damage(w, P, 999);
  w.removed = true;
  step(g, 0.5);
  const rec = g.survival.fallOf(P);
  assert.ok(rec, 'down');
  rec.t += 60;
  g.survival.callForHelp(P);
  step(g, 0.2);
  assert.ok([...rec.responders].some((r) => (r?.id || r) === 'bram'), `Bram comes: ${[...rec.responders].map((r) => r?.id || r).join(',')}`);
});

import { installProgression } from '../src/progression/index.js';

test('merge: the Last Stand in a boss fight: down loses the fight, she sees you rise; a fresh fight won burning is one "together", and the burn-out leaves it so', () => {
  const { g, b, P, L } = varekFight();
  installProgression(g);
  g.prices.state.laststand = 'armed';
  const said = [];
  const say0 = L.mind.say;
  L.mind.say = (t, o) => (said.push(t), say0?.call(L.mind, t, o));
  const n0 = lyraMems(L).length;
  P.hp = 1;
  P.invuln = 0;
  g.combat.damage(b, P, 999, { exact: true, crit: false });
  step(g, 0.3);
  assert.equal(g.bosses.active, null, 'down: the fight is lost');
  assert.equal(g.survival.riseInstead(P, 'chosen'), true, 'rises burning');
  assert.ok(!P.downed && P.hp > 0);
  // Back into the clearing: a fresh fight, Lyra still at the stranger's side.
  const a = g.bosses.arenas.varek;
  put(P, a.x - 20, a.y);
  put(L, a.x - 36, a.y);
  g.bosses.begin('varek');
  assert.ok(g.bosses.active, 'a fresh fight');
  b.hp = 0;
  g.bosses.onDefeatBegin(b);
  g.bosses.runTimers(5);
  const mems = lyraMems(L).slice(n0).filter((t) => /Varek/.test(t));
  assert.deepEqual(mems, ['We beat Varek One-Eye together.'], 'one memory of the one win');
  g.survival.burnOut(P);
  g.bosses.runTimers(5);
  assert.deepEqual(lyraMems(L).slice(n0).filter((t) => /Varek/.test(t)), mems, 'her memory of it stands after the burn-out');
});

// ------------------------------------------------------------------ the new bosses' rewards x BOSS_REWARDS and the shop

import { BOSS_REWARDS, isComponent, missionComponents } from '../src/missions/components.js';
import { BOSS_GEAR } from '../src/gear/gear_data.js';
import { BOSS_PRICES } from '../src/progression/index.js';
import { MERCHANTS, shopOf, priceFor } from '../src/world/trade.js';

test('merge: the new bosses\' rewards: BOSS_REWARDS names their own price and gear, no shop sells either, and a merchant who buys the gear pays a real price', () => {
  const g = makeBossWorld({ level: 12, hour: 12 });
  for (const id of ['hollow_stag', 'storm_echo', 'iron_shepherd']) {
    const R = BOSS_REWARDS[id];
    assert.deepEqual(R.map((r) => r.kind).sort(), ['gear', 'price'], `${id}: a price and a piece of gear`);
    assert.equal(R.find((r) => r.kind === 'price').id, BOSS_PRICES[id], `${id}: the price is BOSS_PRICES'`);
    assert.ok(BOSS_GEAR[id].includes(R.find((r) => r.kind === 'gear').id), `${id}: the gear is BOSS_GEAR's`);
    for (const r of R) assert.equal(isComponent(r.kind, r.id), false, 'no Weave glyph, so no mission must grant it');
    for (const item of BOSS_GEAR[id]) {
      for (const m of MERCHANTS) {
        assert.ok(!shopOf(g, m).sells.some((s) => s.id === item), `${m} never sells ${item}`);
        const p = priceFor(g, g.entities.get(m) || m, item, 'sell');
        assert.ok(p === null || (Number.isInteger(p) && p > 0), `${m} pays a real price for ${item}: ${p}`);
      }
    }
  }
  assert.ok(!missionComponents().some((c) => ['rime', 'toll', 'ironbound'].includes(c.id)));
});
