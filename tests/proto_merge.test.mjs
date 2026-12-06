// Thornwood Edge, the merged chapter (proto/DESIGN.md §17): the seams between WORLD, FIGHT,
// GROWTH and PEOPLE, tested with every system installed in WORLD's real place
// (tests/proto_chapter_sim.mjs): the people walk through the gate, one cut-in system, hostile
// people fight with readable wind-ups, the level-up pick waits for a lull, the talk gives the keys
// back to the fight, an ally's blow counts, the goblin gets away at most once, the note lies apart
// from the body, the bundle leaves Hearthlight's villagers out, and a whole first run at a
// person's pace: 4 to 6 level-ups and the Ledger earned over time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { chapterGame, memoryBackend } from './proto_chapter_sim.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (p) => pathToFileURL(path.join(ROOT, 'proto/src', p)).href;
const L = await import(P('world/layout.js'));
const { createStore, KEYS } = await import(P('core/store.js'));
const { LEDGER } = await import(P('ledger/gates.js'));
const { PERSON_KITS } = await import(P('ai/foes.js'));

const run = (S, sec) => {
  for (let i = 0; i < Math.round(sec * 60); i++) S.step();
};
const place = (e, x, z) => {
  e.pos.x = e.prev.x = x;
  e.pos.z = e.prev.z = z;
};

test('world: a person walks from the square to the path through the gate, never into the fence', async () => {
  // pure: the route from the hunter's woodpile to the path's mouth goes by the gate
  const from = L.SPAWNS.hunter;
  const to = { x: 1.5, z: 14 };
  assert.equal(L.clearWalk(from.x, from.z, to.x, to.z), false, 'the straight way is blocked by the fence');
  let at = { ...from };
  const gx = L.pathX(L.FENCE_Z);
  for (let i = 0; i < 200 && Math.hypot(at.x - to.x, at.z - to.z) > 0.3; i++) {
    const w = L.routeStep(at.x, at.z, to.x, to.z);
    const d = Math.hypot(w.x - at.x, w.z - at.z) || 1;
    const nx = at.x + ((w.x - at.x) / d) * Math.min(0.25, d);
    const nz = at.z + ((w.z - at.z) / d) * Math.min(0.25, d);
    // crossing the fence line only inside the gate
    if ((at.z - L.FENCE_Z) * (nz - L.FENCE_Z) <= 0) assert.ok(Math.abs(nx - gx) < L.GATE_HALF, `crossed the fence at x ${nx.toFixed(2)}`);
    at = { x: nx, z: nz };
  }
  assert.ok(Math.hypot(at.x - to.x, at.z - to.z) <= 0.3, `reached the path (${at.x.toFixed(1)}, ${at.z.toFixed(1)})`);
  // in the game: the hunter on her lookout walks out of the square by the gate
  const S = await chapterGame({ seed: 3 });
  const g = S.game;
  place(g.player, 1, 12);
  g.people.notice('path'); // she goes to watch the path's mouth
  run(S, 12);
  const h = g.people.get('hunter');
  assert.ok(h.pos.z > L.FENCE_Z, `she is past the fence (${h.pos.x.toFixed(1)}, ${h.pos.z.toFixed(1)})`);
  S.dispose();
});

test('fight: one cut-in system: the goblin first seen gives one cut-in (WORLD\'s threat), not two', async () => {
  const S = await chapterGame({ seed: 4 });
  const g = S.game;
  const cuts = [];
  g.rig.on('cutin', (c) => cuts.push({ kind: c.kind, at: g.loop.time }));
  g.story.go('clearing');
  const gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin');
  place(g.player, gob.pos.x, gob.pos.z - 7);
  g.player.facing = 0;
  run(S, 1.5);
  assert.equal(gob.data.ai.mode !== 'idle', true, 'it saw you');
  assert.equal(cuts.length, 1, JSON.stringify(cuts));
  assert.equal(cuts[0].kind, 'threat');
  S.dispose();
});

test('people: a person who turns on you fights with readable wind-ups; peaceful people are never struck', async () => {
  for (const kit of Object.values(PERSON_KITS)) for (const [name] of kit.moves) assert.ok(kit[name].windup >= 0.35, name);
  const S = await chapterGame({ seed: 5 });
  const g = S.game;
  const b = g.people.get('bandit');
  const h = g.people.get('hunter');
  // the player's swing at the hunter (at peace) never lands
  place(g.player, h.pos.x, h.pos.z - 1.2);
  g.player.facing = 0;
  const hp0 = h.hp;
  g.combat.attack(g.player, 'light');
  run(S, 1);
  assert.equal(h.hp, hp0, 'the hunter is not struck');
  // the bandit at the reckoning, his truce bought and broken: he swings his own moves
  const windups = [];
  g.bus.on('combat:windup', (w) => w.attacker === b && windups.push(w));
  await g.people.talk('bandit', 'Here is some gold for your trouble. Truce?');
  g.people.notice('note-read');
  g.people.notice('reckoning');
  const ped = g.people.get('peddler');
  place(g.player, ped.pos.x - 1.5, ped.pos.z - 1.5);
  for (let i = 0; i < 60 * 12 && windups.length < 3; i++) {
    if (g.hud.isOpen('levelup')) g.hud.closePanel('levelup');
    S.step();
  }
  assert.ok(windups.length >= 2, `he attacks (${windups.length})`);
  for (const w of windups) {
    assert.ok(['cut', 'hack'].includes(w.kind), w.kind);
    assert.ok(w.hitAt - w.at >= 0.35 - 1e-9, `a readable wind-up (${(w.hitAt - w.at).toFixed(2)} s)`);
  }
  // and he can be fought back (held still a moment: a stagger)
  const bhp = b.hp;
  place(g.player, b.pos.x, b.pos.z - 1.2);
  g.player.facing = 0;
  g.player.busy = null;
  b.busy = null;
  g.combat.stagger(b, 1.5);
  g.combat.attack(g.player, 'light');
  run(S, 0.6);
  assert.ok(b.hp < bhp || !b.alive, 'the player\'s blow lands on the bandit who turned on him');
  S.dispose();
});

test('growth: the level-up pick waits for a lull in the fight, then pauses it', async () => {
  const S = await chapterGame({ seed: 6 });
  const g = S.game;
  g.story.go('clearing');
  const gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin');
  place(g.player, gob.pos.x, gob.pos.z - 1.6);
  gob.data.ai.mode = 'hold';
  // the goblin mid-wind-up beside you when the level comes
  g.combat.attack(gob, 'stab', { aim: g.player.pos });
  g.growth.test.xp(25);
  assert.equal(g.growth.level, 2);
  assert.ok(!g.hud.isOpen('levelup'), 'not mid-blow');
  assert.equal(g.paused, false);
  for (let i = 0; i < 60 * 4 && !g.hud.isOpen('levelup'); i++) S.step();
  assert.ok(g.hud.isOpen('levelup'), 'it opens at the lull');
  assert.ok(g.paused && g.loop.pauseReasons.includes('panel:levelup'));
  assert.ok(!gob.busy || !gob.busy.kind.startsWith('attack:'), 'no blow frozen mid-swing');
  S.dispose();
});

test('people: the talk breaks off when a fight comes close, so the keys are the fight\'s again', async () => {
  const S = await chapterGame({ seed: 7 });
  const g = S.game;
  g.story.go('path');
  const h = g.people.get('hunter');
  run(S, 0.2);
  place(g.player, h.pos.x + 0.5, h.pos.z - 1.4);
  run(S, 0.2);
  g.people.open('hunter');
  assert.ok(g.hud.isOpen('talk'));
  const cur = g.ai.foes()[0];
  place(cur, g.player.pos.x + 2, g.player.pos.z + 2);
  cur.data.ai.mode = 'fight';
  for (let i = 0; i < 60 * 3 && g.hud.isOpen('talk'); i++) S.step();
  assert.ok(!g.hud.isOpen('talk'), 'the talk closed');
  assert.ok(g.hud.text.some((t) => /talk breaks off/i.test(String(t))));
  S.dispose();
});

test('growth and the Ledger: a foe your ally strikes down counts as yours', async () => {
  const S = await chapterGame({ seed: 8 });
  const g = S.game;
  const gains = [];
  g.bus.on('xp:gain', (e) => gains.push(e.reason));
  g.story.go('path');
  const h = g.people.get('hunter');
  const cur = g.ai.foes()[0];
  h.kind = 'ally';
  h.team = 'player';
  g.combat.damage(cur, 999, { source: h });
  assert.ok(gains.includes('foe'), gains.join(','));
  S.dispose();
});

test('fight: the goblin gets away at most once a run; the note falls apart from its body', async () => {
  const S = await chapterGame({ seed: 9, store: createStore(memoryBackend()) });
  const g = S.game;
  const escapes = [];
  g.bus.on('foe:escaped', (e) => escapes.push(e));
  g.story.go('clearing');
  let gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin');
  place(g.player, gob.pos.x, gob.pos.z - 3);
  gob.data.ai.mode = 'fight';
  gob.hp = gob.hpMax * 0.2;
  g.player.hp = g.player.hpMax;
  for (let i = 0; i < 60 * 20 && !escapes.length; i++) S.step();
  assert.equal(escapes.length, 1, 'it fled and got away');
  assert.ok(g.store.get(KEYS.goblinMemory), 'with its memory');
  // it comes back (the story brings it), knowing you, and this time it does not run
  for (let i = 0; i < 60 * 60 && !(gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin' && f.alive)); i++) S.step();
  assert.ok(gob && gob.data.ai.remembers, 'it came back remembering you');
  place(g.player, gob.pos.x, gob.pos.z - 2.2);
  gob.data.ai.mode = 'fight';
  gob.hp = gob.hpMax * 0.2;
  for (let i = 0; i < 60 * 6; i++) S.step();
  assert.notEqual(gob.data.ai.mode, 'flee', 'once back, it fights to the end');
  // beaten: the note lies a stride toward you, apart from the body
  g.combat.damage(gob, 999, { source: g.player });
  run(S, 0.5);
  const note = g.story.note();
  assert.ok(note, 'the sealed note');
  const apart = Math.hypot(note.x - gob.pos.x, note.z - gob.pos.z);
  assert.ok(apart >= 0.8, `apart from the body (${apart.toFixed(2)} m)`);
  assert.ok(g.world.placed().some((h) => h.kind === 'note'), 'WORLD draws it (its glint, the hook\'s framing)');
  place(g.player, note.x + (note.x - gob.pos.x) * 0.5, note.z + (note.z - gob.pos.z) * 0.5);
  S.step();
  assert.equal(g.lastUse?.id, 'story:note', 'E by the note reads the note');
  S.dispose();
});

test('build: the chat\'s providers come without Hearthlight\'s villagers', async () => {
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { build } = require('esbuild');
  const { hearthlightPure } = await import(pathToFileURL(path.join(ROOT, 'scripts/build_proto.mjs')).href);
  const r = await build({ entryPoints: [path.join(ROOT, 'proto/src/main.js')], bundle: true, format: 'iife', write: false, metafile: true, logLevel: 'silent', plugins: [hearthlightPure] });
  const inputs = Object.keys(Object.values(r.metafile.outputs)[0].inputs);
  for (const gone of ['src/entities/npc_data.js', 'src/entities/npc_data_more.js', 'src/entities/npc_lines.js']) assert.ok(!inputs.some((k) => k.endsWith(gone)), `${gone} is not in the bundle`);
  for (const kept of ['src/ai/brain/providers.js', 'src/platform/claude_runtime.js', 'src/art/characters_humanoid.js']) assert.ok(inputs.some((k) => k.endsWith(kept)), `${kept} is in the bundle`);
  assert.ok(!r.outputFiles[0].text.includes('Hess Morrow'), 'no villager of Hearthlight in the page');
});

// A whole first run at a person's pace (the chapter bot). Two runs: fighting with a first-timer's
// habit, and varied.
const runs = [];
test('chapter: a first run from the edge to the end card, at a person\'s pace', async () => {
  for (const [seed, style] of [
    [2, 'first'],
    [3, 'varied'],
  ]) {
    const S = await chapterGame({ seed });
    const r = await S.playChapter({ style, maxMinutes: 25 });
    runs.push(r);
    assert.ok(r.ended, `the chapter ends (${style}, seed ${seed}): ${r.beats.map((b) => b.beat).join(' ')}`);
    assert.ok(['peddler-down', 'peddler-fled'].includes(r.ending), r.ending);
    assert.deepEqual(
      r.beats.map((b) => b.beat),
      ['path', 'clearing', 'hook', 'reckoning', 'end'],
    );
    assert.deepEqual(r.errors, []);
    S.dispose();
  }
});

test('chapter: a first run gives 4 to 6 level-ups', () => {
  assert.ok(runs.length);
  for (const r of runs) {
    const ups = r.level - 1;
    assert.ok(ups >= 4 && ups <= 6, `${ups} level-ups from ${r.totalXp} XP (${r.levels.map((l) => `${l.level}@${l.min}`).join(' ')})`);
    assert.equal(r.picks, ups, 'one pick per level-up');
  }
});

test('chapter: the Ledger is earned over time: nothing in the first minutes, never before the goblin', () => {
  assert.ok(runs.length);
  let woke = 0;
  for (const r of runs) {
    for (const s of r.stages) {
      assert.ok(s.min * 60 >= LEDGER.awaken.minPlay - 1e-6, `${s.name} at ${s.min} min`);
      assert.ok(r.foughtGoblin != null && s.min >= r.foughtGoblin, `${s.name} only once the goblin is met`);
    }
    const w = r.stages.find((s) => s.stage === 1);
    if (w) woke++;
    const t = r.stages.find((s) => s.stage === 2);
    if (t) assert.ok((t.min - w.min) * 60 >= LEDGER.toTallies.minAfter - 1e-6, 'Tallies at least five minutes after the awakening');
    const truth = r.stages.find((s) => s.stage === 4);
    if (truth) assert.ok(truth.min >= r.beats.find((b) => b.beat === 'hook').min, 'Truth-sense never before the hook');
  }
  assert.ok(woke >= 1, 'it wakes in a first run that meets the goblin after the fourth minute');
});
