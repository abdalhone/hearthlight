// Thornwood Edge, round 2's merge (proto/DESIGN.md §17): where the new goblin (FIGHT: predictions,
// the slip, five new counters, growth with your build) meets round 2's polish (the Ledger's late
// wake, the edge marks, the see-through). Node only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBuild } from './proto_duel_sim.mjs';
import { arena, bots } from './proto_fight_sim.mjs';

const P = (p) => new URL(`../proto/src/${p}`, import.meta.url).href;
const { windupAt, EDGE_MARK } = await import(P('combat/hud.js'));
const { ROLL } = await import(P('combat/kit.js'));

// ---------------------------------------------------------------- the edge mark and the new plans

test('edge mark: whom a blow is for decides, not where it aims (a lunge to where your roll ends is at you)', () => {
  const p = { id: 'player', kind: 'player', team: 'player', alive: true, pos: { x: 0, z: 0 } };
  const foe = (extra = {}) => ({ id: 'g', kind: 'foe', team: 'wild', alive: true, pos: { x: 0, z: -3 }, facing: 0, ...extra });
  const rollEnd = { x: ROLL.speed * ROLL.time * 0.9, z: 0 }; // where a roll to the side ends
  assert.ok(Math.hypot(rollEnd.x, rollEnd.z) > EDGE_MARK.aimTo, 'it aims beyond the near ring');
  assert.ok(windupAt(foe({ busy: { kind: 'attack:lunge', aim: rollEnd, target: 'player' } }), p), 'for you: marked');
  assert.ok(!windupAt(foe({ busy: { kind: 'attack:lunge', aim: { x: 0.4, z: 0.2 }, target: 'ally-1' } }), p), 'for the one beside you: not marked');
  assert.ok(!windupAt(foe({ pos: { x: 0, z: -(EDGE_MARK.range + 1) }, busy: { kind: 'attack:lunge', aim: rollEnd, target: 'player' } }), p), 'still only within range');
  // a blow whose maker says nothing falls back to where it aims (round 2's rule)
  assert.ok(!windupAt(foe({ busy: { kind: 'attack:lunge', aim: rollEnd } }), p));
});

test('edge mark: every blow the new goblin winds up in a duel is marked as at you, its counters to your roll included', async () => {
  const byPlan = {};
  for (const [type, seed] of [
    ['habit', 1],
    ['habit', 2],
    ['changer', 1],
    ['clicker', 1],
    ['masher', 1],
  ]) {
    const A = await arena({ seed });
    const g = A.game;
    applyBuild(g, 'typical');
    const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
    const bot = bots.createBot(type, { seed: seed * 13 + 1 });
    g.bus.on('combat:windup', ({ attacker, kind }) => {
      if (attacker !== gob) return;
      const k = attacker.busy?.plan || `(${kind})`;
      const o = (byPlan[k] ||= { n: 0, marked: 0 });
      o.n++;
      if (windupAt(attacker, g.player)) o.marked++;
    });
    for (let r = 0; r < 5; r++) {
      A.reset(gob, { x: 0, z: 35 });
      A.fight(90, bot, gob);
    }
    A.dispose();
  }
  for (const plan of ['circle-to-roll-side', 'slip-the-beat', 'wait-out-flurry']) assert.ok(byPlan[plan]?.n > 0, `${plan} was used (${JSON.stringify(byPlan)})`);
  for (const [plan, o] of Object.entries(byPlan)) assert.equal(o.marked, o.n, `${plan}: ${o.marked} of ${o.n} marked`);
});

// ---------------------------------------------------------------- the Ledger's wake and the new goblin

const { chapterGame } = await import('./proto_chapter_sim.mjs');

// The new goblin flees and gets away early in most first runs (it grows with you and runs before
// it loses). Round 2's late wake counted a goblin that got away as a fight that was over, so the
// Ledger woke in an empty clearing at minute 4 while the goblin was due back (10 of 12 chapter-bot
// runs). A foe that got away unbeaten is met again: it wakes the Ledger in that fight; the quiet
// is for a fight that is truly over.
test('ledger wake with the new goblin: one that got away wakes it when it comes back and fights; one beaten early, in the quiet', async () => {
  let inFight = 0;
  let late = 0;
  for (const seed of [1, 2, 3, 7, 10]) {
    const S = await chapterGame({ seed });
    const g = S.game;
    const log = [];
    g.bus.on('foe:escaped', (e) => e.foe?.data?.ai?.kind === 'goblin' && log.push(['escaped', g.loop.time]));
    g.bus.on('foe:return', () => log.push(['return', g.loop.time]));
    g.bus.on('combat:down', (e) => e.entity?.data?.ai?.kind === 'goblin' && log.push(['down', g.loop.time]));
    let woke = null;
    g.bus.on('ledger:stage', (e) => {
      if (e.stage !== 1) return;
      const p = g.player;
      const near = g.ai.learners().some((id) => {
        const s = g.ai.snapshot(id);
        const f = g.entities.get(id);
        return s?.alive && f && Math.hypot(f.pos.x - p.pos.x, f.pos.z - p.pos.z) <= 8;
      });
      woke = { t: g.loop.time, near };
    });
    const r = await S.playChapter({ maxMinutes: 25 });
    S.dispose();
    assert.ok(r.ended, `seed ${seed}: the chapter ends`);
    assert.ok(woke, `seed ${seed}: the Ledger wakes in a first run (${JSON.stringify(log)})`);
    const escaped = log.find((x) => x[0] === 'escaped');
    const back = log.find((x) => x[0] === 'return');
    if (escaped && back && back[1] > 240) {
      // it got away before it could wake it: it waits for the goblin, never wakes while it is away
      assert.ok(!(woke.t > escaped[1] && woke.t < back[1]), `seed ${seed}: not while the goblin is away (woke ${woke.t.toFixed(1)} s, away ${escaped[1].toFixed(1)}–${back[1].toFixed(1)} s)`);
      if (woke.t >= back[1]) {
        assert.ok(woke.near, `seed ${seed}: in the fight with the goblin that came back`);
        inFight++;
      }
    } else if (!woke.near) late++;
  }
  assert.ok(inFight >= 3, `most runs wake in the fight with the goblin that came back (${inFight})`);
  assert.ok(late >= 1, `a goblin beaten before minute 4 still wakes it, in the quiet after (${late})`);
});

// The same rule with the Ledger's stand-in learner (no page, no story): whom it waits for.
const { createEvents } = await import(P('core/events.js'));
const { createMods } = await import(P('core/mods.js'));
const { createRng } = await import(P('core/rng.js'));
const { createStore } = await import(P('core/store.js'));
const { createEntities } = await import(P('core/entities.js'));
const { createInteractions } = await import(P('core/interact.js'));
const ledgerMod = await import(P('ledger/index.js'));
const { LEDGER } = await import(P('ledger/gates.js'));

function smallGame() {
  const bus = createEvents();
  const open = new Map();
  const listeners = new Map();
  const game = {
    options: { skipIntro: true },
    session: 1,
    seed: 7,
    bus,
    mods: createMods(),
    store: createStore(),
    rng: createRng(7),
    loop: { time: 0, paused: false },
    get time() {
      return game.loop.time;
    },
    input: { on: (a, fn) => (listeners.set(a, fn), () => listeners.delete(a)) },
    hud: {
      slot: () => ({}),
      banner() {},
      toast() {},
      popup() {},
      prompt() {},
      letterbox() {},
      panel(o) {
        const h = { id: o.id, setTitle() {}, close: () => open.delete(o.id) };
        open.set(o.id, h);
        return h;
      },
      closePanel: (id) => open.delete(id),
      closeTop: () => false,
      isOpen: (id) => open.has(id),
      panels: () => [...open.keys()],
    },
    interact: createInteractions(),
    world: { spawns: { chest: [] }, groundAt: () => 0 },
    rig: { cutting: false },
    cutin: () => Promise.resolve(true),
    pause() {},
    resume() {},
  };
  game.entities = createEntities({ bus, mods: game.mods });
  game.player = game.entities.add({ id: 'player', kind: 'player', team: 'player', pos: { x: 0, z: 0 }, hp: 30 });
  game.foe = game.entities.add({ id: 'goblin-1', kind: 'foe', name: 'Thornwood Goblin', team: 'wild', pos: { x: 0, z: 2 }, hp: 20, data: { ai: { kind: 'goblin' } } });
  game.ai = { placeholder: true, foes: () => [game.foe], learners: () => [], snapshot: () => null };
  game.ledger = ledgerMod.install(game);
  return game;
}
function play(game, seconds, dt = 0.25) {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    game.loop.time += dt;
    game.ledger.update(dt, game.loop.time);
  }
}
function habitFight(game, n = 8) {
  for (let i = 0; i < n; i++) {
    play(game, 2);
    game.bus.emit('player:token', { token: 'light', at: game.loop.time, foeId: game.foe.id });
  }
}
const pastMinute4 = (game) => play(game, LEDGER.awaken.minPlay - game.ledger.test.core.playTime + LEDGER.awaken.quietFor + 2);

test('ledger wake: a goblin that got away unbeaten is waited for; one let go after it was beaten is not', () => {
  // it got away unbeaten: no wake in the quiet while it is away…
  let game = smallGame();
  habitFight(game);
  game.foe.alive = false; // gone from the fight
  game.bus.emit('foe:escaped', { foe: game.foe, remembers: true });
  pastMinute4(game);
  play(game, 30);
  assert.equal(game.ledger.stage, 0, 'it waits for the goblin to come back');
  // …it comes back, remembering you, and wakes it in that fight
  game.foe.alive = true;
  game.bus.emit('foe:return', { foe: game.foe, remembers: true });
  habitFight(game, 3);
  play(game, 0.5);
  assert.equal(game.ledger.stage, 1, 'woke in the fight with the goblin that came back');
  assert.ok(game.ledger.lines().some((l) => /^It is /.test(l.text)), 'its words are the fight’s, in the present');

  // beaten, spared and let go: it will not be back, so the quiet after minute 4 wakes it
  game = smallGame();
  habitFight(game);
  game.foe.alive = false;
  game.bus.emit('combat:down', { entity: game.foe, by: game.player });
  game.bus.emit('foe:escaped', { foe: game.foe, remembers: true });
  pastMinute4(game);
  assert.equal(game.ledger.stage, 1, 'woke in the quiet');
  assert.ok(game.ledger.lines().every((l) => /^It (watched|learned|measured|heard|listened)\b/.test(l.text)), 'told in the past');
});

// ---------------------------------------------------------------- one see-through with FIGHT's

const THREE = await import('three');
const see = await import(P('world/see_through.js'));
const { SEE_THROUGH } = await import(P('combat/index.js'));

function seeGame() {
  const bus = createEvents();
  const mods = createMods();
  const entities = createEntities({ bus, mods });
  const camera = new THREE.PerspectiveCamera(45, 1280 / 720, 0.1, 100);
  const game = { bus, mods, entities, three: { camera }, renderer: { width: 1280, height: 720 }, view: { of: () => ({ heightM: 1.5 }) } };
  game.player = entities.add({ id: 'player', kind: 'player', team: 'player', pos: { x: 0, z: 0 }, hp: 30, look: { id: 'p' } });
  camera.position.set(0, 3.6, -7.8); // the follow camera: behind (south of) the player, above
  camera.lookAt(0, 1.05, 0);
  return game;
}
const settle = (st, n = 60) => {
  for (let i = 0; i < n; i++) st.render(1 / 30);
};

test('see-through: one rule with FIGHT\'s: nothing hides you or the foe you fight; a foe in the way thins only as far as you do', () => {
  assert.equal(see.SEE.rate, SEE_THROUGH.rate, 'FIGHT\'s easing');
  assert.equal(see.SEE.foeAlpha, SEE_THROUGH.alpha, 'a foe thins as far as the player in front of one');
  assert.ok(see.SEE.foeAlpha > see.SEE.alpha, 'a foe\'s glint stays more readable than a bystander');
  // the goblin slipped round to the lens's side of you: it thins (you are never hidden), to 0.55
  let game = seeGame();
  let st = see.createSeeThrough(game);
  const gob = game.entities.add({ id: 'goblin', kind: 'foe', team: 'wild', pos: { x: 0.15, z: -1.6 }, hp: 40, look: { id: 'g' } });
  game.combat = { engaged: () => gob };
  settle(st);
  assert.ok(Math.abs(gob.fx.alpha - SEE_THROUGH.alpha) < 0.01, `the goblin in front of you: ${gob.fx.alpha}`);
  assert.equal(game.player.fx.alpha ?? 1, 1, 'the player is FIGHT\'s, never touched here');
  // it steps beyond you (FIGHT thins you then): whole again here
  gob.pos.z = 1.5;
  settle(st);
  assert.equal(gob.fx.alpha, 1, 'beyond you it is whole');
  // the hunter at your side stands in front of the goblin you fight, not in front of you: she thins
  const hunter = game.entities.add({ id: 'hunter', kind: 'ally', team: 'player', pos: { x: 1.4, z: -0.4 }, hp: 30, look: { id: 'h' } });
  gob.pos.x = 1.6;
  gob.pos.z = 2.2;
  settle(st);
  assert.ok(Math.abs(hunter.fx.alpha - see.SEE.alpha) < 0.01, `the ally in front of the goblin: ${hunter.fx.alpha}`);
  assert.equal(gob.fx.alpha, 1, 'the foe you fight is never thinned for standing behind someone');
  // and a cur in front of the goblin: thins as a foe does
  const cur = game.entities.add({ id: 'cur', kind: 'foe', team: 'wild', pos: { x: 1.5, z: 0.6 }, hp: 9, look: { id: 'c' } });
  hunter.pos.x = -4;
  settle(st);
  assert.ok(Math.abs(cur.fx.alpha - SEE_THROUGH.alpha) < 0.01, `a cur in front of the goblin: ${cur.fx.alpha}`);
  assert.equal(hunter.fx.alpha, 1);
  // a beaten foe's body is combat's to fade: never touched
  cur.alive = false;
  cur.fx.alpha = 1;
  settle(st);
  assert.equal(cur.fx.alpha, 1);
  st.dispose();
  // a bandit fighting you in front of you: a foe's thinning, not a bystander's
  game = seeGame();
  st = see.createSeeThrough(game);
  const bandit = game.entities.add({ id: 'bandit', kind: 'person', team: 'outlaw', pos: { x: 0.1, z: -1.6 }, hp: 30, look: { id: 'b' } });
  const peddler = game.entities.add({ id: 'peddler', kind: 'person', team: 'village', pos: { x: -0.2, z: -1.2 }, hp: 30, look: { id: 'q' } });
  settle(st);
  assert.ok(Math.abs(bandit.fx.alpha - SEE_THROUGH.alpha) < 0.01, `bandit: ${bandit.fx.alpha}`);
  assert.ok(Math.abs(peddler.fx.alpha - see.SEE.alpha) < 0.01, `a person at peace: ${peddler.fx.alpha}`);
  st.dispose();
});

// ---------------------------------------------------------------- the new plans in the Ledger's words

const words = await import(P('ledger/words.js'));
const { PLANS } = await import(P('ai/goblin_brain.js'));

test('ledger words: every plan the goblin can name, the five new ones too, is told both ways: what it will do, and (a foe beaten or gone) what it meant to do', async () => {
  for (const p of PLANS) {
    assert.ok(/^It /.test(words.PLAN_WORDS[p] || ''), `${p}: its words`);
    assert.ok(/^It /.test(words.PLAN_WORDS_PAST[p] || ''), `${p}: its words in the past`);
    assert.ok(!/\bwill\b/.test(words.PLAN_WORDS_PAST[p]), `${p}: no "will" in the past: ${words.PLAN_WORDS_PAST[p]}`);
  }
  for (const bad of ['dead', 'kill', 'intent', 'lying', 'lies', 'liar', 'betray']) assert.ok(!new RegExp(`\\b${bad}\\b`, 'i').test(JSON.stringify(words.PLAN_WORDS_PAST)), bad);
  // real snapshots of the new goblin: the habits its new counters answer
  const seen = new Set();
  for (const type of ['masher', 'clicker', 'habit']) {
    const A = await arena({ seed: 3 });
    const g = A.game;
    applyBuild(g, 'typical');
    const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
    const bot = bots.createBot(type, { seed: 40 });
    for (let r = 0; r < 4; r++) {
      A.reset(gob, { x: 0, z: 35 });
      A.fight(90, bot, gob);
    }
    const snap = g.ai.snapshot(gob.id);
    A.dispose();
    for (const o of snap.observations) {
      if (!o.plan) continue;
      seen.add(o.plan);
      const now = words.lineFor(o, 2, 2);
      const then = words.lineFor(o, 2, 2, { past: true });
      assert.ok(now.includes(words.PLAN_WORDS[o.plan]), now);
      assert.ok(then.includes(words.PLAN_WORDS_PAST[o.plan]), then);
      const n = o.count === 1 ? 'once' : o.count === 2 ? 'twice' : `${o.count}`;
      assert.ok(now.includes(n) && then.includes(n), `the same count both ways: ${now} | ${then}`);
      assert.ok(!/\bwill\b|has seen|has counted/.test(then), `told in the past: ${then}`);
    }
  }
  for (const p of ['wait-out-flurry', 'slip-the-beat']) assert.ok(seen.has(p), `${p} named by a real snapshot (${[...seen]})`);
});

// ---------------------------------------------------------------- a staged goblin and its growth

// GROWTH's browser check stages a goblin that must live through a long fight (9999 health) and a
// player who cannot fall (9999). The new goblin grows with what the player carries when it wakes
// (DESIGN §7.6), so the staged numbers were replaced on its wake: it woke at 40, fled and got away,
// and the Ledger had no fight to wake in. A scene that sets a learner's numbers by hand grows it
// for the player as staged first (`ai.test.grow`); then its wake leaves them.
test('a staged goblin: grown first for the player as staged, its wake keeps the numbers a scene gave it', async () => {
  const stage = async (growFirst) => {
    const A = await arena({ seed: 3 });
    const g = A.game;
    const gob = g.ai.spawn('goblin', { x: g.player.pos.x, z: g.player.pos.z + 5, facing: Math.PI });
    g.player.hp = g.player.hpMax = 9999;
    if (growFirst) g.ai.test.grow(gob);
    gob.hp = gob.hpMax = 9999;
    let escaped = false;
    g.bus.on('foe:escaped', () => (escaped = true));
    const bot = bots.createBot('habit', { seed: 3 });
    for (let i = 0; i < 40 * 60; i++) {
      A.step(1, bot);
      g.player.hp = Math.max(g.player.hp, 100);
    }
    const out = { hpMax: gob.hpMax, escaped, mode: gob.data.ai.mode };
    A.dispose();
    return out;
  };
  const naive = await stage(false);
  assert.ok(naive.hpMax < 100, `set before its growth, the wake regrows it (${JSON.stringify(naive)})`);
  const staged = await stage(true);
  assert.equal(staged.hpMax, 9999, JSON.stringify(staged));
  assert.ok(!staged.escaped && staged.mode === 'fight', `it fights on (${JSON.stringify(staged)})`);
});
