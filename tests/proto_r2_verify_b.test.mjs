// Thornwood Edge, round 2's verifier B: the whole chapter played several ways (fast, slow, sparing,
// killing) and the polish it rests on. Node only; the browser half is
// scripts/proto_r2_verify_b_check.mjs. Each test here failed on proto/r2-merge (990fd31) before
// its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterGame } from './proto_chapter_sim.mjs';

const P = (p) => new URL(`../proto/src/${p}`, import.meta.url).href;
const { LEDGER } = await import(P('ledger/gates.js'));
const { createLedgerCore } = await import(P('ledger/core.js'));

// ---------------------------------------------------------------- a fast player meets the Ledger

// A player who walks straight up the path (no talk, a quick pace) ends the chapter in about two
// minutes of play: the goblin has learned them (dozens of actions seen, predictions come true), but
// minute 4 never comes in that run, and Play again started the Ledger's clock over, so such a player
// never met the Ledger at all, however many runs they played (measured: 3 runs of 1.9 to 2.2
// minutes each, seeds 1, 3 and 4, no awakening). The four minutes are the player's own play: while
// the Ledger sleeps, the play it has seen is kept with its stage, and it wakes in a later run.
test('ledger: a fast player whose chapters end before minute 4 still meets the Ledger in a later run, never before 4 minutes of their play', async () => {
  const S = await chapterGame({ seed: 1 });
  const g = S.game;
  const runs = [];
  for (let run = 1; run <= 3; run++) {
    const r = { run, wake: null, goblinSeen: null };
    g.bus.on('foe:seen', (e) => e.foe?.data?.ai?.kind === 'goblin' && r.goblinSeen == null && (r.goblinSeen = g.loop.time));
    g.bus.on('ledger:stage', (e) => e.stage === 1 && !r.wake && (r.wake = { at: g.loop.time, play: g.ledger.test.core.playTime, beat: g.story.beat }));
    const t0 = g.loop.time;
    const res = await S.playChapter({ maxMinutes: t0 / 60 + 8, style: 'varied', pace: 'quick', talk: false });
    Object.assign(r, { ended: res.ended, minutes: (g.loop.time - t0) / 60, learned: [...g.ledger.test.core.foes.keys()].some((id) => g.ledger.test.core.learned(id)), stage: g.ledger.stage });
    runs.push(r);
    if (g.ledger.stage >= 1) break;
    g.restart(); // Play again
  }
  const first = runs[0];
  assert.ok(first.ended && first.minutes < LEDGER.awaken.minPlay / 60, `the first run is a fast one (${first.minutes.toFixed(2)} min)`);
  assert.ok(first.learned, 'the goblin truly learned the player in it');
  assert.equal(first.stage, 0, 'minute 4 never came in it: no Ledger yet');
  const woke = runs.find((r) => r.wake);
  assert.ok(woke, `the Ledger wakes in a later run (${JSON.stringify(runs.map((r) => ({ run: r.run, min: +r.minutes.toFixed(2), stage: r.stage })))})`);
  assert.ok(woke.run > 1 && woke.wake.play >= LEDGER.awaken.minPlay, `at ${woke.wake.play.toFixed(1)} s of the player's play`);
  assert.ok(woke.goblinSeen != null && woke.wake.at > woke.goblinSeen, 'never before that run’s goblin fight');
  S.dispose();
});

test('ledger: asleep, the play it has seen comes back with its stage; once awake, each run’s gates start over', () => {
  const asleep = createLedgerCore({ stage: 0, played: 131.5 });
  assert.equal(asleep.playTime, 131.5, 'asleep: the play already seen counts toward minute 4');
  asleep.tick(LEDGER.awaken.minPlay - 131.5);
  assert.ok(asleep.playTime >= LEDGER.awaken.minPlay);
  const awake = createLedgerCore({ stage: 1, meter: 30, played: 500 });
  assert.equal(awake.playTime, 0, 'awake: the next stage’s time gate counts from this run');
  assert.ok(awake.blockers().includes('time'));
  assert.equal(createLedgerCore({ stage: 0, played: -5 }).playTime, 0);
  assert.equal(createLedgerCore({ stage: 0, played: 'x' }).playTime, 0);
});

// ---------------------------------------------------------------- Truth-sense at his first words

const { createStore } = await import(P('core/store.js'));
const { memoryBackend } = await import('./proto_chapter_sim.mjs');
const ledgerMod = await import(P('ledger/index.js'));

// In a later run with stage IV kept, the peddler's words and heart differ from the start (DESIGN
// §10.4): the Ledger should flicker at his first words. Talk to him and his first words are the
// opener and his gifts ("a draught for the road… The clearing is a fine place to camp": the water
// and the trap, his most false words of all); PEOPLE published the discord only for a reply to
// something typed, so a player who opened his talk and read them saw no flicker at all.
test('truth-sense: stage IV kept, the peddler’s first words when you talk to him flicker (before you type anything)', async () => {
  const store = createStore(memoryBackend());
  store.set(ledgerMod.LEDGER_KEY, { v: 1, stage: 4, meter: 0, outadapts: 0, savedAt: 1 });
  const S = await chapterGame({ seed: 2, store });
  const g = S.game;
  assert.equal(g.ledger.stage, 4);
  const flick = [];
  g.bus.on('ledger:flicker', (e) => flick.push(e.personId));
  const ped = g.people.get('peddler');
  g.player.pos.x = ped.pos.x;
  g.player.pos.z = ped.pos.z - 1.4;
  for (let i = 0; i < 10; i++) S.step();
  g.people.open('peddler');
  for (let i = 0; i < 10; i++) S.step();
  assert.equal(g.story.beat, 'edge', 'at the edge, long before any hook');
  assert.deepEqual(flick, ['peddler'], 'his first words flicker');
  g.people.close();
  // the hunter's and the bandit's first words agree with their hearts: nothing
  for (const id of ['hunter', 'bandit']) {
    g.people.open(id);
    for (let i = 0; i < 5; i++) S.step();
    g.people.close();
  }
  assert.deepEqual(flick, ['peddler']);
  S.dispose();
});

test('truth-sense: in a first run his first words at the edge never flicker (stage IV waits for the hook)', async () => {
  const S = await chapterGame({ seed: 2 });
  const g = S.game;
  const flick = [];
  g.bus.on('ledger:flicker', (e) => flick.push(e.personId));
  g.ledger.test.fastForward(LEDGER.awaken.minPlay + 10);
  g.people.open('peddler');
  for (let i = 0; i < 10; i++) S.step();
  g.people.close();
  assert.equal(flick.length, 0);
  S.dispose();
});

// ---------------------------------------------------------------- the edge mark under thrown dirt

// A tiny element for FIGHT's HUD in Node: what createFightHud touches, nothing more.
class El {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.style = {};
    this.hidden = false;
    this.nodeType = 1;
    this._cls = new Set();
  }
  set className(v) {
    this._cls = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get className() {
    return [...this._cls].join(' ');
  }
  get classList() {
    const c = this._cls;
    return { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), toggle: (x, on) => ((on ?? !c.has(x)) ? c.add(x) : c.delete(x), c.has(x)), contains: (x) => c.has(x) };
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
  set innerHTML(v) {
    this.children = [];
  }
  set textContent(v) {
    this._text = v;
  }
  get textContent() {
    return this._text;
  }
  // enough for the HUD shell (ui/hud.js) too
  get dataset() {
    return (this._data ||= {});
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get firstChild() {
    return this.children[0] || null;
  }
  get offsetWidth() {
    return 200;
  }
  get offsetHeight() {
    return 24;
  }
  getBoundingClientRect() {
    const r = this.rect || { left: 0, top: 0, right: 0, bottom: 0 };
    return { ...r, width: r.right - r.left, height: r.bottom - r.top };
  }
  setAttribute() {}
  addEventListener() {}
  querySelector() {
    return null;
  }
}
const { createFightHud } = await import(P('combat/hud.js'));
const { createEvents } = await import(P('core/events.js'));

// The goblin's thrown dirt blinds you: a murk near-black at the screen's edges (combat/hud.js,
// styles/fight.css). A glint there is lost in it, yet the edge mark (drawn over the murk) still
// glowed red at the edge, pointing at the unseen foe winding up: more than the glint would say,
// which is all the mark may say (DESIGN §8). Blinded, the mark fades with the murk.
test('edge mark: blinded by thrown dirt, the mark says no more than the murk lets a glint say', () => {
  const had = { document: globalThis.document, window: globalThis.window };
  globalThis.document = { createElement: (t) => new El(t) };
  globalThis.window = { innerWidth: 1280, innerHeight: 720 };
  try {
    const bus = createEvents();
    const slots = { fight: new El('div'), foe: new El('div') };
    const player = { id: 'player', kind: 'player', team: 'player', alive: true, hp: 30, hpMax: 30, stamina: 10, staminaMax: 10, pos: { x: 0, y: 0, z: 0 }, data: { fight: {} } };
    const game = {
      bus,
      player,
      loop: { time: 10, paused: false },
      hud: { slot: (n) => slots[n] },
      // the camera looks north: a foe south of you is behind the lens
      rig: { yaw: 0, toScreen: (p) => ({ x: 640, y: 400, visible: p.z >= 0 }) },
      view: { of: () => ({ heightM: 1.2 }) },
    };
    const hud = createFightHud(game, { engaged: () => null, comboState: () => ({ step: 0, open: false, fumbled: false }) });
    const gob = { id: 'gob', kind: 'foe', team: 'wild', alive: true, pos: { x: 0, y: 0, z: -2 }, facing: 0, data: {} };
    const windUp = () => {
      gob.busy = { kind: 'attack:lunge', hitAt: game.loop.time + 0.6, target: 'player' };
      bus.emit('combat:windup', { attacker: gob, kind: 'lunge', at: game.loop.time, hitAt: gob.busy.hitAt });
    };
    const mark = () => {
      const m = slots.fight.children.find((c) => c._cls.has('tw-fight-marks')).children[0];
      return m && !m.hidden ? +(m.style.opacity ?? 1) : 0;
    };
    // seeing: a blow from behind shows at the bottom edge, whole
    windUp();
    hud.render(1 / 60);
    assert.equal(mark(), 1, 'seeing, the mark shows');
    // blinded (the murk at its darkest): no mark
    game.loop.time += 1;
    player.data.fight.blindUntil = game.loop.time + 1.2;
    windUp();
    hud.render(1 / 60);
    assert.equal(mark(), 0, `blinded, no mark (opacity ${mark()})`);
    // the murk clearing (its last half second): the mark comes back with the view
    game.loop.time += 0.95;
    windUp();
    hud.render(1 / 60);
    const clearing = mark();
    assert.ok(clearing > 0 && clearing <= 0.55, `clearing: ${clearing}`);
    hud.dispose();
  } finally {
    globalThis.document = had.document;
    globalThis.window = had.window;
  }
});

// ---------------------------------------------------------------- the Ledger's moment in a fight

const { STEP } = await import('./proto_chapter_sim.mjs');

// The awakening (and a stage-up) in the goblin's fight takes your view: a cut-in close on you (the
// HUD and the edge marks hidden under it) and ink over the screen for 2.6 s. The fight ran on under
// it, and the wake came whenever the gates opened, mid-exchange as often as not: measured with the
// chapter bot, 33 in-fight wakes (12 seeds x 3 styles): in 16 a blow was winding up near you, and
// in 10 the goblin struck you, unseen, during the moment (up to 18 of 30 health). Now a moment in
// a fight waits for a lull of it (the level-up pick's), and the fight holds its breath while it
// plays: time all but stops for its length in real time, the cut-in ends with it, then time comes
// back. Played here on a real-time loop (each call one frame of 1/60 s; game time moves by
// loop.timeScale, as core/loop.js does).
test('ledger: a moment in a fight comes at a lull, and no blow lands while it holds your view', async () => {
  // (the numbers as LEDGER.moment holds them; spelled out so the measure also runs on a build without it)
  const M = LEDGER.moment || { lullNear: 8, lullAfter: 0.9, hold: { scale: 0.06, ms: 2000 } };
  const H = M.hold;
  const rows = [];
  for (const [seed, style] of [
    [2, 'first'],
    [9, 'first'],
    [10, 'varied'],
    [1, 'varied'],
    [6, 'first'],
    [11, 'varied'],
  ]) {
    const S = await chapterGame({ seed });
    const g = S.game;
    const raw = S.step;
    let acc = 0;
    let real = 0;
    S.step = () => {
      if (g.paused) return raw();
      real += STEP;
      g.ledger.render(1, STEP);
      acc += STEP * g.loop.timeScale;
      if (acc < STEP - 1e-9) return true; // a frame with no game step: time held
      acc -= STEP;
      return raw();
    };
    let wake = null;
    const winds = [];
    const hits = [];
    g.bus.on('ledger:stage', (e) => {
      if (e.stage !== 1 || wake) return;
      const p = g.player;
      const near = g.entities.all().some((o) => o.kind === 'foe' && o.alive && !o.removed && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 12);
      wake = { t: g.loop.time, real, near, scale: g.loop.timeScale };
    });
    g.bus.on('combat:windup', (e) => {
      const p = g.player;
      if (e.attacker && e.attacker.team !== p.team) winds.push({ t: g.loop.time, d: Math.hypot(e.attacker.pos.x - p.pos.x, e.attacker.pos.z - p.pos.z) });
    });
    g.bus.on('combat:hit', (e) => e.target === g.player && hits.push({ real, amount: e.amount }));
    await S.playChapter({ maxMinutes: 14, style });
    if (wake?.near) {
      const blowsBefore = winds.filter((w) => w.t > wake.t - M.lullAfter && w.t <= wake.t && w.d < M.lullNear).length;
      const unseen = hits.filter((h) => h.real >= wake.real && h.real <= wake.real + H.ms / 1000);
      rows.push({ seed, style, blowsBefore, unseen: unseen.length, dmg: unseen.reduce((a, h) => a + h.amount, 0), held: wake.scale, back: g.loop.timeScale });
    }
    S.dispose();
  }
  assert.ok(rows.length >= 4, `in-fight wakes measured: ${JSON.stringify(rows)}`);
  for (const r of rows) {
    assert.equal(r.blowsBefore, 0, `a lull of the fight: ${JSON.stringify(r)}`);
    assert.equal(r.unseen, 0, `no blow lands while the moment holds your view: ${JSON.stringify(r)}`);
    assert.ok(r.held <= H.scale + 1e-9, `the fight holds its breath: ${JSON.stringify(r)}`);
    assert.equal(r.back, 1, 'and time comes back');
  }
});

// ---------------------------------------------------------------- the window across an escape

const { lineFor } = await import(P('ledger/words.js'));

// A slower first run meets the goblin after minute 4, so the Ledger wakes in its FIRST fight; then
// the goblin flees and gets away (most runs) and comes back remembering you. The window then showed
// the same goblin twice: the one that got away still in the present ("It is measuring the distance
// you like."), never rewritten because a foe gone is never in reach, and the one that came back;
// and once that one was beaten, its own section mixed tenses (lines of observations that had left
// its top stayed as they were: "It is measuring the distance you like." beside "It measured the
// distance you liked."). Now a foe gone or beaten is told in the past at once, the window shows
// only what a foe holds now, and the goblin that comes back takes the place of the one that left.
test('ledger: the window tells one goblin, in one tense: past once it got away or fell, replaced by the one that came back', async () => {
  for (const seed of [1, 3, 4]) {
    const S = await chapterGame({ seed });
    const g = S.game;
    g.ledger.test.fastForward(230); // a slower player: minute 4 passes before the goblin's fight
    const seen = [];
    const look = (tag) => {
      const v = g.ledger.test.view();
      seen.push({ tag, foes: v.foes.map((f) => ({ foeId: f.foeId, texts: f.lines.map((l) => l.text) })) });
    };
    const learnerIds = new Set();
    g.bus.on('foe:escaped', ({ foe }) => (learnerIds.add(foe.id), look('escaped')));
    g.bus.on('foe:return', ({ foe }) => (learnerIds.add(foe.id), setImmediate(() => look('return'))));
    g.bus.on('chapter:end', () => look('end'));
    await S.playChapter({ maxMinutes: 12, style: 'first', pace: 'human' });
    const tag = (t) => seen.find((x) => x.tag === t);
    assert.ok(tag('escaped') && tag('return') && tag('end'), `seed ${seed}: woke in the first fight, it got away and came back (${seen.map((x) => x.tag)})`);
    // the one that got away: told in the past at once
    const esc = tag('escaped').foes[0];
    const past = (foeId, text) => {
      const s = g.ai.snapshot(foeId);
      return s.observations.some((o) => lineFor(o, 1, 1, { past: true }) === text);
    };
    assert.ok(esc && esc.texts.length && esc.texts.every((t) => past(esc.foeId, t)), `seed ${seed}: gone, told in the past: ${JSON.stringify(esc)}`);
    // back again: one goblin in the window
    assert.ok(tag('return').foes.length <= 1, `seed ${seed}: one goblin after it came back: ${JSON.stringify(tag('return').foes)}`);
    // beaten: one goblin, every line in the past, none twice
    const end = tag('end').foes;
    assert.equal(end.length, 1, `seed ${seed}: one goblin at the end: ${JSON.stringify(end)}`);
    assert.ok(end[0].texts.every((t) => past(end[0].foeId, t)), `seed ${seed}: one tense, the past: ${JSON.stringify(end[0].texts)}`);
    S.dispose();
  }
});

// ---------------------------------------------------------------- speech and the lines at the top

const { createHud } = await import(P('ui/hud.js'));

// Talk to the peddler: his hail ("Friend! A moment, a moment!") is said over his head, and his
// gifts come with a toast at the top centre ("Ambrose gives you a healing draught and a map…"):
// the hail sat under the toast's box, the two lines on top of each other, neither readable (the
// browser at 1280x720, the peddler a little ahead of you). A person's words keep clear of the
// toasts and the banner too, as they do of the quest line, the health box and the corner.
test('speech: a person\'s words never sit under a toast or the banner', () => {
  const root = new El('div');
  root.ownerDocument = { createElement: (t) => new El(t) };
  // a flat projection: 100 px a metre, the world's origin in the middle of a 1280x720 view
  const hud = createHud(root, { project: (q) => ({ x: 640 + q.x * 100, y: 360 - (q.y || 0) * 100, visible: true }) });
  const at = (n) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(n.style.transform || '');
    return { left: +m[1] - 100, right: +m[1] + 100, top: +m[2] - 24, bottom: +m[2] };
  };
  const over = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  for (const slot of ['toasts', 'banner']) {
    const el = hud.slot(slot);
    el.rect = { left: 430, right: 850, top: 150, bottom: 194 };
    if (slot === 'toasts') hud.toast('Ambrose gives you a healing draught and a map of the forest path.');
    else hud.banner({ kicker: 'Threat', title: 'Thornwood Goblin' });
    // his head projects onto that line (y 360 - 1.9 m x 100 = 170)
    const n = hud.popup('Friend! A moment, a moment!', { at: { x: 0, y: 0, z: 0 }, height: 1.9, rise: 0, ms: 3000, className: 'tw-pop-say', group: 'say', max: 2 });
    hud.render(1280, 720);
    assert.equal(over(at(n), el.rect), 0, `${slot}: the words ${JSON.stringify(at(n))} keep clear of it ${JSON.stringify(el.rect)}`);
    hud.reset();
  }
});

// ---------------------------------------------------------------- the pick, the fall and the chat

// A level-up waiting for a lull when you fall: the lull came (no blow for 0.9 s) before the
// "You fell" card's breath (1.3 s), so the pick opened over your body, paused the game, and the card
// that says you fell waited behind it (browser, 1280x720: the pick stayed alone for 4 s).
test('picks: no pick opens while you are down: the "You fell" card comes first, the pick once you are up', async () => {
  const S = await chapterGame({ seed: 5 });
  const g = S.game;
  const gob = g.ai.spawn('goblin', { x: g.player.pos.x, z: g.player.pos.z + 2, facing: Math.PI });
  gob.data.ai.mode = 'hold';
  const run = (sec) => {
    for (let i = 0; i < sec * 60; i++) S.step();
  };
  run(0.2);
  g.combat.damage(g.player, 999, { source: gob });
  g.growth.test.xp(25); // a level-up the moment you fall
  run(3);
  assert.ok(g.hud.isOpen('fallen'), `the "You fell" card is up: ${g.hud.panels()}`);
  assert.ok(!g.hud.isOpen('levelup'), `no pick over your fall: ${g.hud.panels()}`);
  g.hud.press('fallen', 'Get up');
  run(2);
  assert.ok(g.player.alive);
  assert.ok(g.hud.isOpen('levelup'), `up again, the pick: ${g.hud.panels()}`);
  S.dispose();
});

// A level-up while you type in the chat: the pick (a pausing panel, not a card) opened over the
// chat but the text box kept the keys, so 1, 2 and 3 typed into the chat ("Hello th1") instead of
// picking (browser, 1280x720). A panel that holds the game takes the keys from a text box.
test('picks: a pausing panel takes the keys from a text box (1, 2, 3 pick, they do not type)', () => {
  const root = new El('div');
  const input = new El('input');
  input.tagName = 'INPUT';
  const doc = { createElement: (t) => new El(t), activeElement: input };
  input.blur = () => {
    input.blurred = true;
    doc.activeElement = null;
  };
  root.ownerDocument = doc;
  const hud = createHud(root, {});
  hud.panel({ id: 'talk', pauses: false }); // the chat: never takes the keys
  assert.ok(!input.blurred, 'a panel that does not pause leaves the text box alone');
  hud.panel({ id: 'levelup', pauses: true });
  assert.ok(input.blurred, 'the pick takes the keys');
});
