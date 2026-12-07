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

// ---------------------------------------------------------------- 3. speech pop-ups

// A tiny DOM, enough for the HUD shell's pop-ups and panels.
class El {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.parent = null;
    this.style = {};
    this.dataset = {};
    this.cls = new Set();
    this.textContent = '';
    this.rect = null;
  }
  set className(v) {
    this.cls = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get className() {
    return [...this.cls].join(' ');
  }
  get classList() {
    const c = this.cls;
    return {
      add: (...a) => a.forEach((x) => c.add(x)),
      remove: (...a) => a.forEach((x) => c.delete(x)),
      toggle: (x, on) => ((on ?? !c.has(x)) ? c.add(x) : c.delete(x), c.has(x)),
      contains: (x) => c.has(x),
    };
  }
  appendChild(n) {
    n.parent = this;
    this.children.push(n);
    return n;
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get firstChild() {
    return this.children[0] || null;
  }
  set innerHTML(v) {
    this.children = [];
  }
  setAttribute() {}
  addEventListener() {}
  querySelector() {
    return null;
  }
  getBoundingClientRect() {
    const r = this.rect || { left: 0, top: 0, right: 0, bottom: 0 };
    return { ...r, width: r.right - r.left, height: r.bottom - r.top };
  }
  get offsetWidth() {
    return 200;
  }
  get offsetHeight() {
    return 24;
  }
}
const { createHud } = await import(P('ui/hud.js'));
function domHud() {
  const root = new El('div');
  root.ownerDocument = { createElement: (t) => new El(t) };
  // a flat projection: 100 px a metre, the world's origin in the middle of a 1280x720 view
  const hud = createHud(root, { project: (p) => ({ x: 640 + p.x * 100, y: 360 - (p.y || 0) * 100, visible: true }) });
  const pops = () => hud.layer.children.find((c) => c.cls.has('tw-popups')).children;
  const at = (n) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(n.style.transform || '');
    return m ? { x: +m[1], y: +m[2] } : null;
  };
  return { hud, pops, at };
}
const say = (hud, text, x = 0) => hud.popup(text, { at: { x, y: 0, z: 0 }, ms: 2600, rise: 0.25, height: 2.1, className: 'tw-pop-say', group: 'say', max: 2 });

test('speech: at most two at once, the newest first; the one before is dimmed, an older one fades out', () => {
  const { hud, pops, at } = domHud();
  const a = say(hud, 'Isolde: Watch the left!');
  hud.update(0.3);
  const b = say(hud, 'Corvin: Truce is over, pilgrim.');
  hud.render(1280, 720);
  assert.ok(b.cls.has('tw-pop-say') && !b.cls.has('tw-pop-older') && a.cls.has('tw-pop-older'), 'the earlier one is the older');
  assert.ok(+a.style.opacity < 0.6 && +b.style.opacity === 1, `older ${a.style.opacity}, newest ${b.style.opacity}`);
  // newest first: both over the same place, the newest keeps it and the older makes way below
  assert.ok(at(b).y < at(a).y, `newest y ${at(b).y}, older y ${at(a).y}`);
  assert.equal(at(b).y, 360 - 2.1 * 100 - 0, 'the newest stands where its speaker is');
  // a third: the first fades out quickly and is gone; never more than two to read
  hud.update(0.3);
  const c = say(hud, 'Ambrose: Friend, wait!');
  hud.render(1280, 720);
  assert.equal(pops().length, 3, 'the first is still fading');
  hud.update(0.2);
  hud.render(1280, 720);
  assert.ok(+a.style.opacity < 0.5, `the first fades (${a.style.opacity})`);
  hud.update(0.2);
  hud.render(1280, 720);
  assert.deepEqual(pops(), [b, c], 'gone after a moment');
  assert.ok(b.cls.has('tw-pop-older') && !c.cls.has('tw-pop-older'));
  // a burst: never more than two above a quarter of full strength at once
  for (let i = 0; i < 6; i++) {
    say(hud, `line ${i}`, i % 2);
    for (let k = 0; k < 4; k++) {
      hud.update(0.05);
      hud.render(1280, 720);
      assert.ok(pops().filter((n) => +n.style.opacity > 0.25).length <= 2);
    }
  }
  // when the newest ends first, the one before it is no longer dimmed
  const { hud: h2, pops: p2 } = domHud();
  const old = say(h2, 'long line');
  h2.popup('short', { at: { x: 0, y: 0, z: 0 }, ms: 300, group: 'say', max: 2, className: 'tw-pop-say' });
  h2.update(0.4);
  h2.render(1280, 720);
  assert.equal(p2().length, 1);
  assert.ok(!old.cls.has('tw-pop-older') && +old.style.opacity === 1);
  // other pop-ups (damage, XP) are not speech: no group, no limit
  const { hud: h3, pops: p3 } = domHud();
  for (let i = 0; i < 4; i++) h3.popup(String(i + 1), { at: { x: 0, y: 0, z: 0 }, tone: 'dmg' });
  h3.render(1280, 720);
  assert.equal(p3().filter((n) => +n.style.opacity === 1).length, 4);
});

test('speech: never under the chat (a side panel): it moves out the shortest way', () => {
  const { hud, at } = domHud();
  const talk = hud.panel({ id: 'talk', pauses: false, className: 'tw-talk' });
  talk.el.rect = { left: 700, right: 1260, top: 300, bottom: 700 }; // bottom right, as people.css puts it
  const n = say(hud, 'Corvin: Pilgrim.', 2); // over x 840, y 150..: it would sit on the chat
  hud.popup('Isolde: Watch the left!', { at: { x: 1.5, y: -1.6, z: 0 }, ms: 2600, className: 'tw-pop-say', group: 'say', max: 2 });
  hud.render(1280, 720);
  for (const p of hud.layer.children.find((c) => c.cls.has('tw-popups')).children) {
    const q = at(p);
    const r = { left: q.x - 100, right: q.x + 100, top: q.y - 24, bottom: q.y };
    const over = r.left < 1260 && r.right > 700 && r.top < 700 && r.bottom > 300;
    assert.ok(!over, `a pop-up at ${JSON.stringify(r)} sits under the chat`);
  }
  assert.ok(at(n));
  // a pausing card is not a side panel: pop-ups hide under it instead (the CSS below)
});

test('speech: under a card (title, how-to, note, end, pause, You fell) or the pick, no pop-up, no E prompt, no person card', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../proto/styles/hud.css', import.meta.url), 'utf8');
  const rule = (sel) => new RegExp(`\\.tw-hud:has\\(~ \\.tw-panels > \\.tw-panel-wrap\\.tw-modal > :is\\(\\.tw-card, \\.tw-levelup\\)\\) ${sel}\\s*\\{\\s*(opacity: 0|visibility: hidden);`).test(css);
  assert.ok(rule('\\.tw-popups'), 'pop-ups out of sight under a card');
  assert.ok(rule(':is\\(\\.tw-slot-prompt, \\.tw-slot-person\\)'), 'the E prompt and the person card too');
  // every card the chapter opens is a hud.card (class tw-card), so the rule covers each of them
  const src = await Promise.all(['story/index.js', 'combat/index.js', 'main.js'].map((f) => readFile(new URL(`../proto/src/${f}`, import.meta.url), 'utf8')));
  const ids = src.join('\n').match(/hud\.card\(\{\s*id: '([a-z]+)'/g).map((m) => /'([a-z]+)'/.exec(m)[1]);
  for (const id of ['title', 'howto', 'hook', 'end', 'pause', 'fallen']) assert.ok(ids.includes(id), `${id} is a hud.card (${ids.join(', ')})`);
  // and the people's words go through the 'say' group of two
  const people = await readFile(new URL('../proto/src/people/index.js', import.meta.url), 'utf8');
  assert.match(people, /group: 'say', max: 2/);
  assert.ok(/hud\.popup\(text, \{[^}]*className: 'tw-pop-say', \.\.\.SAY \}\)/.test(people));
});

// ---------------------------------------------------------------- 5. two level-ups back to back

const { pickIntroHtml } = await import(P('growth/panels.js'));

test('picks: two level-ups at once: the first card says "1 more waiting", the second opens after a short beat', () => {
  const game = fakeGame();
  const opened = [];
  game.bus.on('growth:offer', (e) => opened.push({ level: e.level, t: game.time }));
  game.growth.test.xp(50); // 20 + 30: two levels at once
  assert.equal(game.growth.level, 3);
  assert.equal(game.growth.pending, 2);
  assert.ok(game.hud.isOpen('levelup'), 'the first pick opens');
  // the card says another waits (and never when none does)
  assert.match(pickIntroHtml(game.growth.pending - 1), /1 more waiting/);
  assert.doesNotMatch(pickIntroHtml(0), /waiting/);
  assert.match(pickIntroHtml(2), /2 more waiting/);
  const first = game.growth.test.core.offer();
  game.growth.pick(first.cards[0].id);
  assert.ok(!game.hud.isOpen('levelup'), 'picked: the card closes');
  // not at once: a short beat of play first
  step(game, 0.4);
  assert.ok(!game.hud.isOpen('levelup'), 'no second card right on top of the first');
  step(game, 0.5);
  assert.ok(game.hud.isOpen('levelup'), 'then the second opens');
  assert.equal(opened.length, 2);
  assert.ok(opened[1].t - opened[0].t >= 0.8 - 1e-9, `${(opened[1].t - opened[0].t).toFixed(2)} s apart`);
  assert.equal(opened[1].level, 3);
  game.growth.pick(game.growth.test.core.offer().cards[0].id);
  step(game, 2);
  assert.ok(!game.hud.isOpen('levelup'), 'nothing more waits');
  assert.equal(game.growth.pending, 0);
});
