// Thornwood Edge, round 2 polish (proto/DESIGN.md §6.3, §8, §9.2, §10.1, §10.4, §11): the Ledger
// is not missed when the goblin's fight ends early, Truth-sense in a later run, speech pop-ups,
// the see-through for people between the lens and the player, two level-ups back to back, and the
// edge marker for an unseen wind-up. Node only: a small game without a page, and a tiny DOM where
// the HUD needs one.
import test from 'node:test';
import assert from 'node:assert/strict';

const P = (p) => new URL(`../proto/src/${p}`, import.meta.url).href;
const { createEvents } = await import(P('core/events.js'));
const { createMods } = await import(P('core/mods.js'));
const { createRng } = await import(P('core/rng.js'));
const { createStore } = await import(P('core/store.js'));
const { createEntities } = await import(P('core/entities.js'));
const { createInteractions } = await import(P('core/interact.js'));
const growthMod = await import(P('growth/index.js'));
const ledgerMod = await import(P('ledger/index.js'));
const { LEDGER } = await import(P('ledger/gates.js'));
const { createLedgerCore } = await import(P('ledger/core.js'));
const { lineFor, MOMENTS } = await import(P('ledger/words.js'));

// ---------------------------------------------------------------- a small game without a page

function fakeHud() {
  const open = new Map();
  const hud = {
    calls: [],
    slot: () => ({}),
    banner() {},
    toast(t, o) {
      hud.calls.push(['toast', t, o?.tone]);
    },
    popup(t, o) {
      hud.calls.push(['popup', t, o?.tone]);
    },
    prompt() {},
    letterbox() {},
    panel(o) {
      if (open.has(o.id)) return open.get(o.id);
      const h = { id: o.id, closed: false, setTitle() {}, close: (r = 'closed') => (open.delete(o.id), (h.closed = true), o.onClose?.(r)) };
      open.set(o.id, h);
      hud.calls.push(['panel', o.id, !!o.pauses]);
      return h;
    },
    closePanel: (id, r) => (open.has(id) ? (open.get(id).close(r), true) : false),
    closeTop: () => false,
    isOpen: (id) => open.has(id),
    panels: () => [...open.keys()],
  };
  return hud;
}

function fakeGame({ seed = 7, store = createStore() } = {}) {
  const bus = createEvents();
  const listeners = new Map();
  const game = {
    options: { skipIntro: true },
    session: 1,
    seed,
    bus,
    mods: createMods(),
    store,
    rng: createRng(seed),
    loop: { time: 0, paused: false },
    get time() {
      return game.loop.time;
    },
    input: {
      on: (a, fn) => (listeners.set(a, fn), () => listeners.delete(a)),
      fire: (a) => listeners.get(a)?.(true),
    },
    hud: fakeHud(),
    interact: createInteractions(),
    world: { spawns: { chest: [] }, groundAt: () => 0 },
    rig: { cutting: false },
    cuts: 0,
    cutin() {
      game.cuts++;
      return Promise.resolve(true);
    },
    pause() {},
    resume() {},
  };
  game.entities = createEntities({ bus, mods: game.mods });
  game.player = game.entities.add({ id: 'player', kind: 'player', team: 'player', pos: { x: 0, z: 0 }, hp: 30 });
  const foe = game.entities.add({ id: 'goblin-1', kind: 'foe', name: 'Thornwood Goblin', team: 'wild', pos: { x: 0, z: 2 }, hp: 20, data: { ai: { kind: 'goblin' } } });
  game.foe = foe;
  // BASE's placeholder AI: the Ledger's stand-in learner learns from the player's real tokens
  game.ai = { placeholder: true, foes: () => [foe], learners: () => [], snapshot: () => null };
  game.growth = growthMod.install(game);
  game.ledger = ledgerMod.install(game);
  return game;
}
function step(game, seconds = 1 / 60) {
  game.loop.time += seconds;
  game.growth.update(seconds, game.loop.time);
  game.ledger.update(seconds, game.loop.time);
}
// Play time in steps of `dt` (the Ledger counts play time only while the game runs).
function play(game, seconds, dt = 0.25) {
  for (let t = 0; t < seconds - 1e-9; t += dt) step(game, Math.min(dt, seconds - t));
}
const token = (game, t) => game.bus.emit('player:token', { token: t, at: game.loop.time, foeId: game.foe.id });
function actions(game, list, dt = 2) {
  for (const t of list) {
    step(game, dt);
    token(game, t);
  }
}
// The goblin's fight: open with a light swing, again and again (a habit it predicts and learns).
const habitFight = (game, n = 8) => actions(game, Array.from({ length: n }, () => 'light'), 2);
// The fight is over: the goblin is beaten (its body lies where it fell; its model is kept).
function beat(game) {
  game.foe.alive = false;
  game.foe.hp = 0;
}
const playTime = (game) => game.ledger.test.core.playTime;

// ---------------------------------------------------------------- 1. the Ledger's wake

test('ledger wake: never before 240 s of play, even when the goblin learned you and the fight ended early', () => {
  const game = fakeGame();
  habitFight(game, 8); // ~16 s in: it has seen 8 actions, its predictions came true
  const f = game.ledger.test.core.foes.get(game.foe.id);
  assert.ok(f.samples >= LEDGER.awaken.minSamples && f.trues >= LEDGER.awaken.minTrue && f.fought, `samples ${f.samples}, trues ${f.trues}, fought ${f.fought}`);
  beat(game);
  // walk away in the quiet, minute after minute, up to just before the fourth
  play(game, LEDGER.awaken.minPlay - playTime(game) - 0.5);
  assert.ok(playTime(game) < LEDGER.awaken.minPlay);
  assert.equal(game.ledger.stage, 0, 'asleep before minute 4, however quiet');
  assert.deepEqual(game.ledger.lines(), []);
  assert.equal(game.cuts, 0);
  assert.equal(game.ledger.open(), null);
});

test('ledger wake: in the fight as before (after minute 4, in reach, once it learned you)', () => {
  const game = fakeGame();
  game.ledger.test.fastForward(LEDGER.awaken.minPlay);
  const st = [];
  game.bus.on('ledger:stage', (e) => st.push(e));
  habitFight(game, 8);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 1, 'woke in the fight');
  assert.ok(game.foe.alive !== false, 'the goblin still fights');
  assert.deepEqual(st, [{ stage: 1, name: 'Whispers' }]);
  // its words are the fight's: present tense, from the live model
  const lines = game.ledger.lines();
  assert.ok(lines.length >= 1);
  const snap = game.ledger.test.source().snapshot(game.foe.id);
  for (const l of lines) {
    const o = snap.observations.find((x) => x.key === l.obsKey);
    assert.ok(o, `"${l.text}" rests on a real observation`);
    assert.equal(l.text, lineFor(o, 1, 1));
  }
  assert.ok(lines.some((l) => /^It is /.test(l.text)), lines.map((l) => l.text).join(' | '));
});

test('ledger wake: later, at the first quiet moment after minute 4, when the fight ended early', () => {
  const game = fakeGame();
  habitFight(game, 8);
  beat(game); // beaten at ~16 s: before the change, no Ledger that run
  // not quiet: a card (or the chat, or any panel) open as minute 4 passes
  game.hud.panel({ id: 'talk' });
  play(game, LEDGER.awaken.minPlay - playTime(game) + 5);
  assert.ok(playTime(game) > LEDGER.awaken.minPlay);
  assert.equal(game.ledger.stage, 0, 'never while a panel is open');
  game.hud.closePanel('talk');
  // not quiet: a cut-in running
  game.rig.cutting = true;
  play(game, 5);
  assert.equal(game.ledger.stage, 0, 'never during a cut-in');
  game.rig.cutting = false;
  // not quiet: another foe near
  const cur = game.entities.add({ id: 'cur-1', kind: 'foe', name: 'Bramble Cur', team: 'wild', pos: { x: 3, z: 4 }, hp: 9 });
  play(game, 5);
  assert.equal(game.ledger.stage, 0, 'never with a foe near');
  cur.pos.z = 30; // it wanders off, far beyond reach
  // quiet now: it waits a breath of quiet, then wakes
  const st = [];
  game.bus.on('ledger:stage', (e) => st.push(e));
  step(game, 0.25);
  assert.equal(game.ledger.stage, 0, 'a breath of quiet first');
  play(game, LEDGER.awaken.quietFor + 0.5);
  assert.equal(game.ledger.stage, 1, 'it wakes in the quiet');
  assert.deepEqual(st, [{ stage: 1, name: 'Whispers' }]);
  assert.equal(game.cuts, 1, 'its short cut-in');
  // words that it watched: true ones, from the model, told in the past
  const lines = game.ledger.lines();
  assert.ok(lines.length >= 1, 'its first lines');
  const snap = game.ledger.test.source().snapshot(game.foe.id);
  assert.equal(snap.alive, false);
  for (const l of lines) {
    const o = snap.observations.find((x) => x.key === l.obsKey);
    assert.ok(o, `"${l.text}" rests on a real observation`);
    assert.equal(l.text, lineFor(o, 1, 1, { past: true }));
    assert.ok(/^It (watched|learned|measured|heard|listened)\b/.test(l.text), l.text);
  }
  assert.ok(/while you fought/.test(MOMENTS.awakenLate.sub) && /while you fought/.test(MOMENTS.firstLate));
  // from now on it is the player's: L opens and closes it
  game.ledger.close();
  game.input.fire('ledger');
  assert.ok(game.hud.isOpen('ledger'));
});

test('ledger wake: the goblin that fled and got away early wakes it in the quiet too', () => {
  const game = fakeGame();
  habitFight(game, 8);
  // it fled: gone from the fight (its model kept); the Ledger reads what it watched
  game.foe.pos.z = 60;
  beat(game);
  play(game, LEDGER.awaken.minPlay - playTime(game) + LEDGER.awaken.quietFor + 1);
  assert.equal(game.ledger.stage, 1);
});

test('ledger wake: never without a learned model (too little seen, nothing foreseen, or never fought)', () => {
  // too little seen: four actions, then the fight ends
  let game = fakeGame();
  actions(game, ['light', 'light', 'light', 'light'], 2);
  beat(game);
  play(game, LEDGER.awaken.minPlay + 30, 1);
  assert.equal(game.ledger.stage, 0, 'fewer than 6 of your actions seen');
  // nothing foreseen: a player it never predicted right
  game = fakeGame();
  actions(game, ['heavy', 'light', 'roll', 'guard', 'light', 'guard', 'heavy', 'roll', 'wait', 'light', 'heavy', 'wait', 'guard'], 0.5);
  const f = game.ledger.test.core.foes.get(game.foe.id);
  assert.ok(f.samples >= 6 && f.trues === 0, `samples ${f.samples}, trues ${f.trues}`);
  beat(game);
  play(game, LEDGER.awaken.minPlay + 30, 1);
  assert.equal(game.ledger.stage, 0, 'no prediction came true');
  // swings at the air after it fell are not predictions come true
  game = fakeGame();
  actions(game, ['heavy', 'light', 'roll', 'guard', 'light', 'guard', 'heavy'], 0.5);
  beat(game);
  actions(game, ['light', 'light', 'light', 'light', 'light', 'light'], 0.5);
  assert.equal(game.ledger.test.core.foes.get(game.foe.id).trues, 0, 'nothing counted against a fallen foe');
  play(game, LEDGER.awaken.minPlay + 30, 1);
  assert.equal(game.ledger.stage, 0);
  // never fought: a model that learned (here, fed straight to the core) but no fight seen
  const L = createLedgerCore();
  L.noteSamples('g', 20);
  L.notePrediction('g', { next: 'light', confidence: 0.9 }, 1);
  L.noteToken('g', 'light', 2);
  L.tick(LEDGER.awaken.minPlay + 60);
  assert.ok(L.learned('g'));
  assert.ok(!L.canAwakenLate('g', { quiet: true, ended: true }), 'it must have fought you');
  L.noteFight('g');
  assert.ok(!L.canAwakenLate('g', { quiet: false, ended: true }), 'the moment must be quiet');
  assert.ok(!L.canAwakenLate('g', { quiet: true, ended: false }), 'and its fight over (still standing: met again, it wakes in that fight)');
  assert.ok(L.canAwakenLate('g', { quiet: true, ended: true }));
  // a kept stage never wakes twice
  const K = createLedgerCore({ stage: 1 });
  K.noteFight('g');
  K.noteSamples('g', 20);
  assert.ok(!K.canAwakenLate('g', { quiet: true, ended: true }));
});

// ---------------------------------------------------------------- 2. Truth-sense across runs

test('truth-sense: a later run with stage IV kept flickers at the peddler\'s first words (the Ledger remembers)', () => {
  const store = createStore();
  store.set(ledgerMod.LEDGER_KEY, { v: 1, stage: 4, meter: 0, outadapts: 0, savedAt: 1 });
  const game = fakeGame({ store });
  assert.equal(game.ledger.stage, 4, 'the kept stage');
  const flick = [];
  game.bus.on('ledger:flicker', (e) => flick.push(e));
  // the edge, the first words, long before any hook: PEOPLE's discord for his warm words
  game.bus.emit('person:discord', { personId: 'peddler', strength: 0.8, at: game.time });
  assert.deepEqual(
    flick.map((f) => f.personId),
    ['peddler'],
    'it flickers at once: the Ledger remembers',
  );
  assert.deepEqual(Object.keys(flick[0]).sort(), ['personId', 'until'], 'who and how long, nothing else');
  // and never for words whose heart agrees
  game.bus.emit('person:discord', { personId: 'hunter', strength: 0.2, at: game.time });
  assert.equal(flick.length, 1);
});

test('truth-sense: in a first run the first flicker still comes only after the hook', () => {
  const game = fakeGame();
  const flick = [];
  game.bus.on('ledger:flicker', (e) => flick.push(e));
  const discord = () => game.bus.emit('person:discord', { personId: 'peddler', strength: 1, at: game.time });
  discord(); // stage 0
  // awake, then every stage the meter, the cards and the clock allow, the hook not yet seen
  game.ledger.test.fastForward(LEDGER.awaken.minPlay);
  habitFight(game, 8);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 1);
  discord();
  for (let st = 1; st <= 3; st++) {
    game.ledger.test.core.outadaptsInStage = 99;
    game.ledger.applyCard({ id: 'turnedPage' });
    game.ledger.test.fastForward(100000);
    step(game, 0.3);
    discord();
  }
  assert.equal(game.ledger.stage, 3, 'Truth-sense waits for the hook');
  assert.deepEqual(game.ledger.blockers(), ['hook']);
  assert.equal(flick.length, 0, 'no flicker before the hook');
  game.bus.emit('item:pickup', { item: 'sealed-note' });
  step(game, 0.3);
  assert.equal(game.ledger.stage, 4);
  discord();
  assert.equal(flick.length, 1, 'the first flicker comes after the hook');
});
