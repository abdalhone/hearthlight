// Round 16, the base (DESIGN §41.1): the scan's fixes that everyone else builds on.
// - Harvest is gone (the author: "i told it to remove the harvest spell"): no shape, body, sound,
//   icon, Spellbook entry, pact gift or soul channel; saves that held it load cleanly.
// - Leech never stun-locks a boss (scan #2).
// - Practice and training dummies never trigger the fear of dark magic (scan #31).
// - Nobody knows the Unkindling by name from day one; dark_suspicion speaks the canon and names
//   what it saw properly (scan #5, #40).
// - The magic tests skip no valid pair (scan #38).
import { test } from 'node:test';
import { FOE_POWER } from '../src/core/foe_power.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Shapes, SHAPES } from '../src/magic/shapes.js';
import { Essences } from '../src/magic/essences.js';
import { SHAPE_IDS, SHAPE_INFO } from '../src/ui/weave_meta.js';
import { SHAPE_GLYPHS } from '../src/ui/weave_icons.js';
import { PLANT_SHAPE } from '../src/magic/balance.js';
import { KIND_UPDATE } from '../src/magic/bodies.js';
import { compileWeave } from '../src/magic/compile.js';
import * as MAGIC from '../src/magic/magic.js';
import { PACT_GIFTS, PAID_GIFTS } from '../src/story/villain.js';
import { STORY, BOOK_CHAPTERS } from '../src/lore/story.js';
import { defaultLorebook } from '../src/lore/lorebook.js';
import * as KNOW from '../src/ai/mind/knowledge.js';
import * as TW from '../src/magic/twists.js';
import * as DARK from '../src/society/dark_suspicion.js';
import { makeGame as simGame, enterArena, step as simStep, buildPoints } from '../scripts/stats_sim.mjs';
import { makeGame, step, px, put, holdLyra, villagers } from './murder_world.mjs';
import { installUnkindle } from '../src/core/plugins/soul.js';
import { Creature } from '../src/entities/monsters.js';
import { Stats } from '../src/core/stats.js';
import { TILE } from '../src/core/constants.js';

// Namespaces, so this file loads on the unfixed base too and each test fails on its own there.
const { retiredIn = () => [] } = MAGIC;
const { KnowledgeStore, RETIRED_LORE = new Set() } = KNOW;
const { TWISTS, LEECH_STAGGER = NaN, LEECH_STAGGER_BOSS = NaN } = TW;
const { practiceOrStraw = () => false, darkTargetOf = () => ({}), withArticle = (x) => x } = DARK;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const walk = (dir, out = []) => {
  for (const d of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const f = `${dir}/${d.name}`;
    if (d.isDirectory()) walk(f, out);
    else if (/\.(m?js|css|html)$/.test(d.name)) out.push(f);
  }
  return out;
};

// ------------------------------------------------------------------ Harvest is gone

test('Harvest is gone from the Weave: no shape, info, icon, plant, body kind, sound or pact gift', () => {
  assert.equal(Shapes.has('harvest'), false, 'no Harvest shape');
  assert.equal(SHAPES.harvest, undefined);
  assert.equal(SHAPE_IDS.includes('harvest'), false, 'not in the Spellbook list');
  assert.equal(SHAPE_INFO.harvest, undefined);
  assert.equal(SHAPE_GLYPHS.harvest, undefined, 'no icon');
  assert.equal(PLANT_SHAPE.harvest, undefined);
  assert.equal(KIND_UPDATE.soul, undefined, 'no soul body');
  assert.equal(Object.keys(SHAPES).length, 15, 'twelve shapes, bind and ward, and the surge: Version 12 again');
  for (const k of ['before', 'after']) assert.equal(PACT_GIFTS[k].includes('harvest'), false, `the ${k} pact gives no Harvest`);
  assert.deepEqual(PACT_GIFTS, { before: ['dark', 'bloodprice', 'unkindle'], after: ['unkindle'] }, 'the pact gives what Version 12 gave');
  assert.equal(PAID_GIFTS.includes('harvest'), false);
  assert.equal(compileWeave({ shape: 'harvest', essences: ['dark'], twists: [] }).ok, false, 'a Harvest weave does not compile');
});

test('nothing in the game refers to the Harvest spell any more (the soul channel, its sound, its lore)', () => {
  const files = [...walk('src'), 'index.html'];
  const bad = [];
  // Harvest as farm work (crops, the Sheaf Moot, a plant's work verb) is the vale's own; the
  // spell's marks are its shape id, its soul channels and its lore.
  const spell = /shapes['"]?\s*,\s*['"]harvest|'harvest'\s*\)|harvest:\s*\[\s*$|harvest:\s*\{\s*name|startSoulBody|releaseSoulBody|soulTargets|_stepHarvest|this\.harvests|soul_harvest|Harvest weave|channeling Harvest|soulRamp|drawSandboxSouls|updateSoul|drawSoul\b|'incompatible'|allowEssences|disallowEssences|disallowTwists|allowTwists/;
  for (const f of files) {
    const lines = read(f).split('\n');
    lines.forEach((l, i) => {
      if (spell.test(l) && !/RETIRED_SHAPES|RETIRED_LORE|retiredIn|Antigravity's build/.test(l)) bad.push(`${f}:${i + 1}: ${l.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(bad, []);
  // The only 'harvest' left in the magic and its screens is the retirement list.
  for (const f of walk('src/magic').concat(walk('src/ui').filter((x) => /weave|spellbook|unkindle|stats_style/.test(x)))) {
    const hits = read(f).split('\n').filter((l) => /harvest/i.test(l) && !/RETIRED_SHAPES|retired|Harvest is no longer|removed Harvest|Harvest, round 16/i.test(l));
    assert.deepEqual(hits, [], f);
  }
});

test('every shape takes every essence: nothing is "incompatible" any more, so no test may skip a pair', () => {
  let n = 0;
  for (const shape of Shapes.ids()) {
    for (const ess of Essences.ids()) {
      const p = compileWeave({ shape, essences: [ess], twists: [] });
      assert.ok(p.ok, `${shape}/${ess}: ${p.reason}`);
      n++;
    }
  }
  assert.equal(n, 15 * 13);
  // The two tests Antigravity loosened skip nothing again (scan #38).
  const fx = read('tests/magic_fx.test.mjs');
  const every = fx.slice(fx.indexOf("test('every shape x every essence"), fx.indexOf('\ntest(', fx.indexOf("test('every shape x every essence") + 10));
  assert.ok(every.length > 100, 'the every-pair test is there');
  assert.doesNotMatch(every, /continue/, 'it skips no pair');
  assert.doesNotMatch(read('tests/magic_combos.test.mjs'), /incompatible/);
  assert.doesNotMatch(read('tests/prices.test.mjs'), /incompatible/);
});

// A save from the author's Antigravity build: Harvest unlocked (the pact gave it), on two hotbar
// slots, in a practice draft and in the trial's slots, and its source noted.
function antigravitySave() {
  return {
    v: 1,
    unlocked: { shapes: ['bolt', 'beam', 'harvest'], essences: ['raw', 'dark', 'frost'], twists: ['multishot', 'leech'], prices: ['bloodprice'] },
    sources: { 'shape:harvest': 'pact', 'shape:beam': 'mission', 'essence:dark': 'pact', 'price:bloodprice': 'pact' },
    slots: [
      { id: 'w1', name: 'Frost Harvest', shape: 'harvest', essences: ['frost'], twists: ['multishot'], prices: [] },
      { id: 'w2', name: 'Spark', shape: 'bolt', essences: ['raw'], twists: [], prices: [] },
      { id: 'w3', name: 'Dark Harvest', shape: 'harvest', essences: ['dark'], twists: ['leech'], prices: [] },
      null,
    ],
    slotCount: 3,
    essenceSlots: 2,
    twistSlots: 2,
    mana: { cur: 20, max: 60 },
    manaBonus: 0,
    trial: null,
    drafts: [{ id: 'd1', shape: 'harvest', essences: ['storm'], twists: [], prices: [] }],
  };
}

test('a save that held Harvest loads cleanly: the shape and its slots drop, the rest stays, one quiet line says so', () => {
  const g = simGame({ level: 9 });
  const toasts = [];
  g.ui = { toast: (text, kind) => toasts.push({ text, kind }) };
  const d = antigravitySave();
  assert.deepEqual(retiredIn(d), ['harvest']);
  g.state = 'title'; // Continue is pressed on the title
  g.magic.deserialize(d);
  assert.equal(toasts.length, 0, 'said once the game is on screen, not over the title');
  g.bus.emit('game_start', { loaded: true });
  const m = g.magic;
  assert.equal(m.unlocked.shapes.has('harvest'), false);
  assert.ok(m.unlocked.shapes.has('beam') && m.unlocked.essences.has('dark') && m.unlocked.twists.has('leech') && m.unlocked.prices.has('bloodprice'), 'every other part stays');
  assert.equal(m.slots[0], null, 'the Harvest slot is empty');
  assert.equal(m.slots[1]?.shape, 'bolt', 'Spark stays where it was');
  assert.equal(m.slots[2], null);
  assert.equal(m.trialDrafts.length, 0, 'the Harvest draft is gone');
  assert.equal(m.sources['shape:harvest'], undefined, 'no stray source');
  assert.equal(m.sources['shape:beam'], 'mission');
  assert.equal(toasts.length, 1, 'one line');
  assert.match(toasts[0].text, /Harvest is no longer part of the Weave/);
  assert.equal(toasts[0].kind, 'info');
  // The hotbar works: cast what is left; the empty slots cast nothing and do not throw.
  for (let i = 0; i < 4; i++) assert.doesNotThrow(() => m.cast(g.player, i, { x: g.player.x + 40, y: g.player.y }));
  assert.ok(m.catalog?.('shapes')?.every?.((e) => e.id !== 'harvest') ?? true, 'the Spellbook lists no Harvest');
  // Saved again, nothing of it is written back.
  const again = JSON.stringify(m.serialize());
  assert.doesNotMatch(again, /harvest/);
  // A save that never had it says nothing.
  const quiet = [];
  g.ui = { toast: (t) => quiet.push(t) };
  g.magic.deserialize(JSON.parse(again));
  g.bus.emit('game_start', { loaded: true });
  assert.equal(quiet.length, 0);
  assert.equal(toasts.length, 1, 'and the first line is not said again');
});

test('a save with Harvest in a "Try all magic" trial, or a Version 12 pact save, loads and keeps the Unkindling', () => {
  const g = makeGame({ hour: 12 });
  g.stats = new Stats(g);
  g.stats.manage(g.player);
  const unk = installUnkindle(g);
  const d = antigravitySave();
  d.trial = { slots: [{ shape: 'harvest', essences: ['dark'], twists: [] }, { shape: 'bolt', essences: ['raw'], twists: [] }] };
  if (g.magic) {
    g.magic.deserialize(d);
    assert.ok(g.magic.trial, 'the trial is back on');
    assert.equal(g.magic.slots[0], null);
    assert.equal(g.magic.slots[1]?.shape, 'bolt');
    assert.doesNotMatch(JSON.stringify(g.magic.serialize()), /harvest/);
  }
  // A Version 12 pact save: the Unkindling learned from the pact; nothing more to give.
  unk.deserialize({ learned: true, learnedFrom: 'pact', learnedDay: 2, tally: 0, prey: { beast: 1, bandit: 0, boss: 0 } });
  assert.equal(unk.learned, true);
  assert.equal(unk.harvests, undefined, 'no soul channels for a weave');
  assert.equal(typeof unk.startSoulBody, 'undefined');
});

// ------------------------------------------------------------------ the Unkindling by name

test('nobody knows the Unkindling by name on day one: no lore names it, Lyra and Aveline included', () => {
  const lore = defaultLorebook();
  const naming = [];
  for (const list of Object.values(STORY)) {
    for (const e of Array.isArray(list) ? list : []) {
      const words = `${e.title || ''} ${e.text || ''} ${(e.aliases || []).join(' ')} ${e.question || ''}`;
      if (/unkindl|soul-rip/i.test(words)) naming.push(e.id);
    }
  }
  assert.deepEqual(naming, [], 'no story entry names it');
  assert.equal(STORY.world?.some?.((e) => e.id === 'soul_harvest_lore') ?? false, false);
  for (const ch of BOOK_CHAPTERS) assert.equal(ch.entries.some((x) => /soul_harvest/.test(JSON.stringify(x))), false, `chapter ${ch.id || ch.title}`);
  for (const who of ['lyra', 'aveline']) {
    const known = lore.knownBy(who).filter((e) => /unkindl/i.test(`${e.title} ${e.text} ${(e.aliases || []).join(' ')}`));
    assert.deepEqual(known.map((e) => e.id), [], `${who} knows nothing by that name`);
  }
});

test('a save whose Lyra was told "The Unkindling" on day one forgets it on load, even in her own words', () => {
  const lore = defaultLorebook();
  assert.ok(RETIRED_LORE.has('soul_harvest_lore'));
  const ks = new KnowledgeStore();
  ks.deserialize(
    {
      n: 4,
      l: [
        { id: 'k1', k: 'lore', src: 'lore', c: 1, t: 0, lore: 'soul_harvest_lore' },
        { id: 'k2', s: 'The Unkindling', x: 'A forbidden working. I rewrote this one myself.', k: 'lore', src: 'lore', c: 1, t: 0, lore: 'soul_harvest_lore', e: 1 },
        { id: 'k3', s: 'Bram', x: 'Bram keeps the forge.', k: 'fact', src: 'told', c: 0.8, t: 0 },
      ],
    },
    lore,
  );
  const all = ks.list.map((k) => `${k.subject}: ${k.text}`).join(' | ');
  assert.doesNotMatch(all, /unkindl|forbidden working/i);
  assert.match(all, /Bram keeps the forge/);
});

// ------------------------------------------------------------------ Leech and bosses (scan #2)

const BOSSES = ['varek', 'greyjaw', 'mother_of_slimes', 'lakes_hum', 'bone_warden', 'hollow_stag', 'storm_echo', 'iron_shepherd'];

// The scan's own probe (scan-code/probes/leech_stun_realmana.mjs), with the mana refilled every
// step: a level-7 weaver spams the weave at the boss for `secs`; the share of the fight the boss
// spends disabled (it cannot move or strike).
function leechSpam(id, weave, secs = 30) {
  const g = simGame({ level: 7, points: buildPoints('weave', 7), seed: 3 });
  const p = enterArena(g, id);
  const b = g.bosses.get(id);
  const m = g.magic;
  m.startTrial();
  m.setSlot(0, weave);
  const at = { x: p.x, y: p.y };
  let dis = 0;
  let moves = 0;
  let last = null;
  const t0 = g.time;
  while (g.time - t0 < secs && b.mode === 'fight') {
    p.hp = p.maxHp;
    p.x = at.x;
    p.y = at.y;
    m.mana.cur = m.mana.max;
    const r = m.canCast?.(0);
    if (!r || r.ok) m.cast(p, 0, { x: b.x, y: b.y - 6, target: b });
    simStep(g);
    if (b.statusFlags?.disabled) dis += 1 / 30;
    if (b.move && b.move !== last) moves++;
    last = b.move;
  }
  return { pct: (100 * dis) / Math.max(1e-6, g.time - t0), moves };
}

test('a Leech weave spammed on full mana never stun-locks a boss: each is disabled at most 15% of the fight, and still attacks', () => {
  const rows = [];
  for (const id of BOSSES) {
    const plain = leechSpam(id, { shape: 'bolt', essences: ['raw'], twists: [] });
    const leech = leechSpam(id, { shape: 'bolt', essences: ['raw'], twists: ['leech'] });
    rows.push(`${id}: ${leech.pct.toFixed(1)}% (${leech.moves} moves; plain ${plain.moves})`);
    assert.ok(leech.pct <= 15, `${id} disabled ${leech.pct.toFixed(1)}% of the time`);
    assert.ok(leech.moves >= plain.moves * 0.6, `${id} keeps fighting: ${leech.moves} moves against ${plain.moves} without Leech`);
  }
  assert.equal(rows.length, BOSSES.length);
});

test('Leech on a boss: a short stagger it can see, never renewed while it lasts, never inside the 1.6 s immunity after it', () => {
  const g = simGame({ level: 7, points: buildPoints('weave', 7), seed: 3 });
  enterArena(g, 'varek');
  const b = g.bosses.get('varek');
  const rt = g.magic;
  const hit = () => TWISTS.leech.onHit({ owner: g.player, dmg: 10 }, b, rt, { dealt: 10 });
  hit();
  const inst = rt.status.get(b, 'staggered');
  assert.ok(inst, 'the boss shows a stagger');
  assert.ok(inst.t <= 0.3, `short on a boss (${inst.t.toFixed(2)} s)`);
  const t1 = inst.t;
  simStep(g);
  hit();
  assert.ok(rt.status.get(b, 'staggered').t < t1, 'a second drink does not renew it');
  for (let i = 0; i < 30 && rt.status.has(b, 'staggered'); i++) simStep(g);
  assert.equal(rt.status.has(b, 'staggered'), false, 'it runs out');
  hit();
  assert.equal(rt.status.has(b, 'staggered'), false, 'immune for a while after');
  for (let i = 0; i < 52; i++) simStep(g);
  hit();
  assert.ok(rt.status.has(b, 'staggered'), 'and staggers again once the immunity is over');
  assert.ok(LEECH_STAGGER_BOSS < LEECH_STAGGER);
});

test('Leech on an ordinary foe keeps a felt stun (about three quarters of a second)', () => {
  const g = simGame({ level: 7, points: buildPoints('weave', 7), seed: 3 });
  const wolf = g.entities.add(new Creature(g, 'wolf', { x: g.player.x + 40, y: g.player.y }));
  TWISTS.leech.onHit({ owner: g.player, dmg: 10 }, wolf, g.magic, { dealt: 10 });
  const inst = g.magic.status.get(wolf, 'staggered');
  // Round 17: a foe has twice the resistance, so every status on it lasts half as long
  // (src/core/foe_power.js): three quarters of a second becomes about four tenths, still felt.
  assert.ok(inst && inst.t >= 0.6 / FOE_POWER.resist, `a wolf reels ${inst?.t?.toFixed(2)} s`);
  assert.ok(wolf.statusFlags?.disabled);
});

// ------------------------------------------------------------------ the fear of dark magic (#31, #5, #40)

const WOODS = { tx: 62, ty: 14 };
function village({ keep = [], hour = 12 } = {}) {
  const g = makeGame({ hour });
  g.stats = new Stats(g);
  g.stats.manage(g.player);
  const unk = installUnkindle(g);
  g.toasts.length = 0;
  for (const v of villagers(g)) {
    v.think = () => {};
    if (keep.includes(v.id)) continue;
    put(v, px(141) + Math.random() * 20, px(101));
  }
  if (!keep.includes('lyra')) holdLyra(g, px(150), px(112));
  put(g.player, px(WOODS.tx), px(WOODS.ty));
  g.player.facing = { x: 1, y: 0 };
  g.player.dir = 'right';
  return { g, unk, sus: unk.suspicion };
}
function near(g, id, dx = 1, dy = 0) {
  const e = id === 'lyra' ? g.companion : g.entities.get(id);
  put(e, g.player.x + dx * TILE, g.player.y + dy * TILE);
  e.faceToward?.(g.player.x, g.player.y);
  return e;
}
const beast = (g, species = 'wolf', dx = 1, dy = 0) => g.entities.add(new Creature(g, species, { x: g.player.x + dx * TILE, y: g.player.y + dy * TILE }));
function hold(g, unk, max = 12) {
  let t = 0;
  while (unk.channel && t < max) {
    unk.update(0.05);
    step(g, 0.05, 0.05);
    unk.suspicion?.update?.(0.05);
    t += 0.05;
  }
}
function watched(g, sus, id) {
  const st = sus.people[id];
  return { dark: st?.dark || null, s: st?.s || 0, fear: st?.fear || 0, rumors: (g.village?.rumors?.list || []).filter((r) => r.kind === 'dark_magic').length };
}

test('practice: the Unkindling lent by "Try all magic", laid on the training dummy before Bram, frightens nobody', () => {
  const { g, unk, sus } = village({ keep: ['bram'] });
  const bram = near(g, 'bram', -2, 0);
  let fled = false;
  bram.startFlee = () => (fled = true);
  g.magic = { trial: { slots: [] } }; // "Try all magic" on (the headless village has no Weave)
  assert.equal(unk.learned, false);
  const dummy = { objType: 'dummy', x: g.player.x + 14, y: g.player.y, removed: false };
  assert.ok(unk.begin(dummy).ok, 'the lent Unkindling takes hold of straw');
  hold(g, unk);
  assert.deepEqual(watched(g, sus, 'bram'), { dark: null, s: 0, fear: 0, rumors: 0 });
  assert.equal(fled, false, 'no flight');
});

test('practice or straw never triggers the fear reaction, whoever watches; a real beast taken does, once', () => {
  const { g, unk, sus } = village({ keep: ['bram'] });
  unk.learn('test');
  const bram = near(g, 'bram', -2, 0);
  let fled = 0;
  bram.startFlee = () => fled++;
  const wolf = beast(g, 'wolf');
  const dummy = { objType: 'dummy', type: 'object', x: g.player.x + 16, y: g.player.y };
  // "Try all magic" on: nothing seen counts, a dark weave or a soul.
  g.magic = { trial: { slots: [] } };
  assert.deepEqual(sus.onSeenDarkMagic(g.player, wolf), []);
  assert.deepEqual(sus.onSeenDarkMagic(g.player, null), []);
  assert.equal(fled, 0, 'nobody runs from practice');
  assert.equal(practiceOrStraw(g, wolf), true);
  g.magic = null;
  // A training dummy (or any prop): straw.
  assert.deepEqual(sus.onSeenDarkMagic(g.player, dummy), []);
  assert.equal(practiceOrStraw(g, dummy), true);
  assert.deepEqual(watched(g, sus, 'bram'), { dark: null, s: 0, fear: 0, rumors: 0 });
  assert.equal(fled, 0);
  // The real thing: a wolf unkindled before his eyes. One reaction: he knows, fears, steps back.
  unk.begin(wolf);
  hold(g, unk);
  assert.ok(wolf.dead);
  const w = watched(g, sus, 'bram');
  assert.equal(w.dark, 'saw');
  assert.ok(w.s >= 70 && w.fear >= 45, JSON.stringify(w));
  assert.equal(w.rumors, 1, 'one piece of news');
  assert.equal(fled, 1, 'he steps back once');
  const events = (g.villageLife?.events || g.events || []).map?.((e) => e.text || e) || [];
  for (const t of events) assert.doesNotMatch(String(t), /forbidden|terror/i);
});

test('dark_suspicion speaks the canon: dangerous, not forbidden; nobody "fled in terror"', () => {
  const src = read('src/society/dark_suspicion.js');
  const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  assert.doesNotMatch(code, /forbidden/i);
  assert.doesNotMatch(code, /fled in terror|in terror/i);
  assert.doesNotMatch(code, /'the air'\s*;?\s*$/m, 'no "the air" target');
});

test('what they saw is named properly: a creature by its kind, a person by name (never this way), nothing as nothing', () => {
  const { g, sus } = village({ keep: ['bram', 'elda'] });
  const elda = near(g, 'elda', -2, 0);
  const bram = near(g, 'bram', 2, 0);
  assert.deepEqual(darkTargetOf(beast(g, 'wolf'), g).a, 'a wolf');
  assert.equal(withArticle('owl'), 'an owl');
  assert.equal(darkTargetOf(bram, g).kind, 'person');
  assert.equal(darkTargetOf(null, g).kind, 'none');
  // A person is murder's own witness system (src/murder/unkindled.js), never this as well.
  assert.deepEqual(sus.onSeenDarkMagic(g.player, bram), []);
  assert.equal(sus.people.elda?.dark ?? null, null);
  // Nothing at all: no "that the air".
  sus.onSeenDarkMagic(g.player, null);
  assert.equal(sus.people.elda?.dark, 'saw');
  const line = sus.openingLine(elda);
  assert.doesNotMatch(line, /the air|that the|bram ironhand/i);
  assert.match(line, /what you did with your bare hand/);
  // A creature.
  sus.people.elda.darkNone = false;
  sus.people.elda.darkBeast = 'wolf';
  assert.match(sus.openingLine(elda), /what you did to that wolf/);
});

test('an Antigravity-build save that wrote "the air" or "bram ironhand" reads as nothing seen and as Bram', () => {
  const { g, sus } = village({ keep: ['bram', 'elda'] });
  sus.deserialize({ people: { elda: { s: 72, fear: 45, dark: 'saw', darkBeast: 'the air' }, tilly: { s: 70, fear: 45, dark: 'saw', darkBeast: 'bram ironhand' } }, darkRumors: [] });
  const elda = g.entities.get('elda');
  assert.doesNotMatch(sus.openingLine(elda), /the air|that the/i);
  assert.equal(sus.people.tilly.darkWho, 'bram');
  assert.match(sus.briefLine('tilly'), /Bram/);
  assert.doesNotMatch(sus.briefLine('tilly'), /bram ironhand|a bram/);
  assert.doesNotMatch(sus.briefLine('elda'), /the air/);
});
