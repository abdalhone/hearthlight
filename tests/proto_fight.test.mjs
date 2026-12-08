// FIGHT's tests (proto/DESIGN.md §7–§8): the opponent model learns and decays, the goblin counters
// a fixed habit more over time and loses to a varied or patient player, it stays fair (reaction
// delay, miss floor, readable wind-ups, Foresight's lead), every skill flag changes combat, the
// player's kit (combo timing, mashing, heavy guard break, roll, guard, parry), the fall and
// getting up, the THREAT banner, and the goblin's memory (escape, return, spare, finish).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { arena, bots, memoryBackend } from './proto_fight_sim.mjs';
import { duel as duelRounds, table as duelTable, applyBuild } from './proto_duel_sim.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (p) => pathToFileURL(path.join(ROOT, 'proto/src', p)).href;
const { createOpponentModel, MODEL } = await import(P('ai/opponent_model.js'));
const { missChance, FAIR, PLANS, planFor, INTENT_MIN, PLAN_MIN, SURE, sureOf, FLURRY } = await import(P('ai/goblin_brain.js'));
const { GROWS, growthOf, GOBLIN_KIT } = await import(P('ai/foes.js'));
const { PLAN_WORDS } = await import(P('ledger/words.js'));
const { FLAGS } = await import(P('core/mods.js'));
const { createStore, KEYS } = await import(P('core/store.js'));
const { EVENTS } = await import(P('core/events.js'));
const kit = await import(P('combat/kit.js'));
const { fallenLines } = await import(P('combat/index.js'));

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ------------------------------------------------------------------ the opponent model

test('model: learns an opener, a roll side and a reaction, with honest counts and rising confidence', () => {
  const m = createOpponentModel();
  let t = 0;
  const conf = [];
  const learned = [];
  for (let i = 0; i < 10; i++) {
    t += 2.5;
    const r = m.observe('light', { at: t, dist: 1.6, combo: 1 });
    learned.push(...r.learned.map((o) => `${o.key}:${o.count}`));
    m.noteWindup(t + 0.4);
    m.observe('roll-left', { at: t + 0.62, dist: 1.8, sinceWindup: 0.22 });
    conf.push(m.opener().confidence);
  }
  assert.equal(m.opener().token, 'light');
  assert.equal(m.opener().count, 10);
  assert.ok(conf.every((c, i) => i === 0 || c >= conf[i - 1]), `confidence rises: ${conf}`);
  assert.ok(conf[0] < 0.3 && conf[9] > 0.7, `${conf[0]} -> ${conf[9]}`);
  assert.equal(m.rollSide().side, 'left');
  assert.equal(m.reaction().token, 'roll');
  assert.ok(near(m.reaction().delay, 0.22, 0.01), 'it measures how long after its wind-up you roll');
  // ai:learned steps: new, 3, 5, 8
  for (const k of ['opener:light:1', 'opener:light:3', 'opener:light:5', 'opener:light:8']) assert.ok(learned.includes(k), k);
  const obs = m.observations();
  const o = obs.find((x) => x.key === 'opener:light');
  assert.equal(o.count, 10);
  assert.equal(o.kind, 'opener');
  assert.equal(o.subject, 'light');
  assert.ok(o.share === 1 && o.confidence > 0.7 && o.since === 2.5);
  // a roll that answers a wind-up is a reaction, never an opener
  assert.ok(!obs.some((x) => x.key === 'opener:roll-left'));
});

test('model: the n-gram predicts the next action (orders 1 and 2)', () => {
  const m = createOpponentModel();
  let t = 0;
  for (let i = 0; i < 12; i++) {
    t += 3;
    m.observe('light', { at: t, dist: 1.5 });
    m.observe('light', { at: t + 0.45, dist: 1.5, combo: 2 });
    m.observe('heavy', { at: t + 0.9, dist: 1.6 });
  }
  t += 3;
  m.observe('light', { at: t, dist: 1.5 });
  m.observe('light', { at: t + 0.45, dist: 1.5, combo: 2 });
  const p = m.predict();
  assert.equal(p.next, 'heavy', 'order 2: light > light -> heavy');
  assert.deepEqual(p.given, ['light', 'light']);
  assert.ok(p.confidence > 0.5, String(p.confidence));
  assert.ok(m.observations().some((o) => o.key === 'after:light>light' && o.kind === 'next'));
});

test('model: counts decay, a changed habit is noticed (ai:habit), wrong confident guesses are out-adapts', () => {
  const m = createOpponentModel();
  let t = 0;
  for (let i = 0; i < 12; i++) {
    t += 2;
    m.observe('light', { at: t, dist: 1.6 });
  }
  const before = m.opener();
  assert.equal(before.token, 'light');
  const outs = [];
  const habits = [];
  for (let i = 0; i < 12; i++) {
    t += 2;
    const r = m.observe('heavy', { at: t, dist: 1.9 });
    if (r.outadapted) outs.push(r.outadapted);
    habits.push(...r.habits);
  }
  assert.equal(m.opener().token, 'heavy', 'the new habit wins');
  const lightObs = m.observations().find((o) => o.key === 'opener:light');
  assert.equal(lightObs.count, 12, 'the raw count stays honest');
  assert.ok(lightObs.share < 0.5 && lightObs.confidence < 0.2, `old habit faded: share ${lightObs.share}`);
  assert.ok(outs.length >= 2 && outs[0].predicted === 'light' && outs[0].actual === 'heavy' && outs[0].confidence >= MODEL.outadaptConfidence);
  assert.ok(habits.some((h) => h.key === 'opener:light' && h.peakShare >= 0.5 && h.share < h.peakShare / 2), JSON.stringify(habits));
});

test('model: a coin flip is not a habit; waiting is never an out-adapt', () => {
  const m = createOpponentModel();
  let t = 0;
  for (let i = 0; i < 20; i++) {
    t += 2;
    m.observe('light', { at: t, dist: 1.6 });
    m.noteWindup(t + 0.3);
    m.observe(i % 2 ? 'roll-left' : 'roll-right', { at: t + 0.5 });
  }
  assert.ok(m.rollSide().confidence < 0.3, `50/50 sides: ${m.rollSide().confidence}`);
  const r = m.observe('wait', { at: t + 3, dist: 2 });
  assert.equal(r.outadapted, null);
});

test('model: toJSON / fromJSON keep everything it learned; the same tokens give the same model', () => {
  const feed = (m) => {
    let t = 0;
    for (let i = 0; i < 15; i++) {
      t += 1.7;
      m.observe(i % 3 ? 'light' : 'heavy', { at: t, dist: 1.5 + (i % 3) * 0.3, combo: 1, mash: i % 4 === 0 });
      m.noteWindup(t + 0.3);
      m.observe(i % 5 ? 'roll-left' : 'guard', { at: t + 0.55 });
      m.tick(t + 1.5);
    }
  };
  const a = createOpponentModel();
  const b = createOpponentModel();
  feed(a);
  feed(b);
  assert.deepEqual(a.toJSON(), b.toJSON(), 'deterministic');
  const j = JSON.parse(JSON.stringify(a.toJSON()));
  const c = createOpponentModel({ json: j });
  assert.equal(c.samples, a.samples);
  const strip = (obs) => obs.map(({ since, ...o }) => o);
  assert.deepEqual(strip(c.observations()), strip(a.observations()));
  assert.ok(c.observations().every((o) => o.since === -1), 'remembered from before');
});

// ------------------------------------------------------------------ fights with bots

async function rounds(type, seed, n, { seconds = 90 } = {}) {
  const A = await arena({ seed });
  const g = A.game;
  const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  const bot = bots.createBot(type, { seed: seed * 13 + 1 });
  const wins = [];
  const intents = [];
  g.bus.on('ai:intent', (e) => intents.push(e));
  for (let r = 0; r < n; r++) {
    A.reset(gob, { x: 0, z: 35 });
    const o = A.fight(seconds, bot, gob);
    wins.push(o.winner === 'player' ? 1 : 0);
  }
  return { A, g, gob, bot, wins, intents, snap: g.ai.snapshot(gob.id), fair: g.ai.test.fair };
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// The duel at the build you meet it with (DESIGN §7.3, §7.6): 12 rounds per bot against one
// goblin that keeps what it learned, at the typical level-3 build, over 8 seeds.
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const tables = new Map();
async function tableOf(type, build = 'typical') {
  const k = `${type}:${build}`;
  if (!tables.has(k)) tables.set(k, await duelTable(type, { seeds: SEEDS, rounds: 12, build }));
  return tables.get(k);
}

test('learning: at the build you meet it with, a fixed habit (light opener, roll left) wins its first rounds and loses later ones', async () => {
  const openers = [];
  const sidesteps = [];
  const rolls = [];
  const early = [];
  const late = [];
  let rollPlans = 0;
  for (const s of SEEDS) {
    const r = await duelRounds({ type: 'habit', seed: s, rounds: 12, build: 'typical' });
    r.bot.stats.windows.forEach((w, i) => (openers[i] ||= []).push(w.countered ? 1 : 0));
    r.bot.stats.windows.forEach((w, i) => (sidesteps[i] ||= []).push(w.sidestepped ? 1 : 0));
    r.bot.stats.rollLog.forEach((w, i) => (rolls[i] ||= []).push(w.punished ? 1 : 0));
    early.push(...r.wins.slice(0, 3));
    late.push(...r.wins.slice(6));
    // what it learned is real, with the counters it uses
    const o = r.snap.observations;
    const op = o.find((x) => x.key === 'opener:light');
    const rs = o.find((x) => x.key === 'roll-side:left');
    assert.ok(op && op.plan === 'sidestep-first-swing' && op.count >= 10, JSON.stringify(op));
    assert.ok(rs && rs.confidence > 0.6, JSON.stringify(rs));
    // the lunge to the roll's end needs the timing too (you roll when it winds up): a player
    // caught swinging through its wind-ups blurs that, and then it claims no plan for the side
    if (rs.plan === 'circle-to-roll-side') rollPlans++;
    else assert.equal(rs.plan, planFor(rs, r.g.ai.model(r.gob.id)));
    assert.ok(r.snap.counters['sidestep-first-swing'].uses > 5 && r.snap.counters['circle-to-roll-side'].landed > 5, JSON.stringify(r.snap.counters));
    r.A.dispose();
  }
  assert.ok(rollPlans >= SEEDS.length - 2, `the roll side's plan held in ${rollPlans} of ${SEEDS.length} duels`);
  assert.ok(mean(early) >= 0.6, `rounds 1-3: the habit wins ${mean(early).toFixed(2)} (>= 0.6)`);
  assert.ok(mean(late) <= 0.3, `rounds 7-12: the habit wins ${mean(late).toFixed(2)} (<= 0.3)`);
  // its own counter to the opener (the slip aside) goes from never to often
  assert.equal(mean(sidesteps.slice(0, 3).flat()), 0, 'it cannot slip an opener it has not seen');
  assert.ok(mean(sidesteps.slice(20, 60).flat()) >= 0.2, `slipped later ${mean(sidesteps.slice(20, 60).flat()).toFixed(2)}`);
  const firstOpeners = mean(openers.slice(0, 3).flat());
  const laterOpeners = mean(openers.slice(20, 60).flat());
  const firstRolls = mean(rolls.slice(0, 8).flat());
  const laterRolls = mean(rolls.slice(30, 90).flat());
  assert.ok(laterOpeners >= firstOpeners + 0.1, `opener countered ${firstOpeners.toFixed(2)} -> ${laterOpeners.toFixed(2)}`);
  assert.ok(laterRolls >= firstRolls + 0.1, `rolls punished ${firstRolls.toFixed(2)} -> ${laterRolls.toFixed(2)}`);
  assert.ok(laterOpeners <= 1 - FAIR.missFloor + 0.08, 'never a sure thing');
});

test('learning: a masher and a steady clicker lose once it has them; a varied, a patient and a changing player win', async () => {
  const masher = await tableOf('masher');
  assert.ok(masher.all <= 0.3 && masher.from4 <= 0.2, `masher ${masher.all.toFixed(2)} overall, ${masher.from4.toFixed(2)} from round 4`);
  assert.ok(masher.counters['wait-out-flurry']?.uses > 20, JSON.stringify(masher.counters));
  const clicker = await tableOf('clicker');
  assert.ok(clicker.r7to12 <= 0.35, `clicker rounds 7-12 ${clicker.r7to12.toFixed(2)}`);
  assert.ok(clicker.counters['slip-the-beat']?.landed > 50, JSON.stringify(clicker.counters));
  const varied = await tableOf('varied');
  assert.ok(varied.all >= 0.75, `varied ${varied.all.toFixed(2)}`);
  const patient = await tableOf('patient');
  assert.ok(patient.all >= 0.7, `patient ${patient.all.toFixed(2)}`);
  // the game's lesson: read what it learned, change, win
  const changer = await tableOf('changer');
  assert.ok(changer.all >= 0.65, `changer ${changer.all.toFixed(2)}`);
  assert.ok(changer.switches >= 1, `the changer changed its habit ${changer.switches} times a duel`);
  for (const t of [masher, clicker, varied, patient, changer]) assert.equal(t.draws, 0, `${t.type}: every round has a winner`);
});

test('learning: growth still matters: the same bots at level 1 with no gear do worse than at the typical build', async () => {
  let typical = 0;
  let level1 = 0;
  for (const type of ['masher', 'habit', 'clicker', 'varied', 'patient', 'changer']) {
    const a = await tableOf(type, 'typical');
    const b = await tableOf(type, 'level1');
    assert.ok(b.all <= a.all + 1e-9, `${type}: level 1 wins ${b.all.toFixed(2)}, typical ${a.all.toFixed(2)}`);
    assert.ok(b.hpLeft < a.hpLeft, `${type}: health left at level 1 ${b.hpLeft.toFixed(2)}, typical ${a.hpLeft.toFixed(2)}`);
    typical += a.all;
    level1 += b.all;
  }
  assert.ok(level1 < typical, `wins summed over the bots: level 1 ${level1.toFixed(2)}, typical ${typical.toFixed(2)}`);
});

test('learning: every plan the snapshot names is one the brain really uses (the Ledger quotes them)', () => {
  // rolls to the left, but never in answer to a wind-up: it knows the side, not when you roll, so
  // it cannot lunge where the roll ends (that needs both): no plan for it
  const m = createOpponentModel();
  let t = 0;
  for (let i = 0; i < 12; i++) {
    t += 2;
    m.observe('roll-left', { at: t, dist: 2 });
    m.noteWindup(t + 0.5);
    t += 0.4;
    m.observe('light', { at: t + 0.4, dist: 1.6, sinceWindup: 0.3, combo: 1 }); // a trade, not a roll
  }
  m.tick(t + 5);
  const side = m.observations().find((o) => o.key === 'roll-side:left');
  assert.ok(side.confidence >= 0.3 && m.reactionConfidence('roll') < 0.3);
  assert.equal(planFor(side, m), null, 'no lunge to the roll side without knowing you roll on its wind-up');
  // rolls left IN ANSWER to its wind-up: both known, the lunge to the roll's end, for both lines
  const r = createOpponentModel();
  t = 0;
  for (let i = 0; i < 10; i++) {
    t += 2;
    r.noteWindup(t);
    r.observe('roll-left', { at: t + 0.25, dist: 2, sinceWindup: 0.25 });
  }
  const rs = r.observations().find((o) => o.key === 'roll-side:left');
  const re = r.observations().find((o) => o.key === 'reaction:roll');
  assert.equal(planFor(rs, r), 'circle-to-roll-side');
  assert.equal(planFor(re, r), 'circle-to-roll-side', 'it lunges where the roll ends (the brain feints only while the side is unknown)');
  // rolls on its wind-up, to random sides: it feints to draw the roll
  const f = createOpponentModel();
  t = 0;
  const sides = ['left', 'right', 'back', 'left', 'right', 'back', 'right', 'left', 'back', 'right'];
  for (const sd of sides) {
    t += 2;
    f.noteWindup(t);
    f.observe(`roll-${sd}`, { at: t + 0.25, dist: 2, sinceWindup: 0.25 });
  }
  assert.equal(planFor(f.observations().find((o) => o.key === 'reaction:roll'), f), 'feint-bait');
});

// Each counter its predictions drive, against the habit it answers (DESIGN §7.3): used, landing,
// with true counts; every plan a snapshot names is one the brain used.
const SCENES = [
  { name: 'clicker', type: 'clicker', plans: ['slip-the-beat'] },
  { name: 'masher', type: 'masher', plans: ['wait-out-flurry'] },
  { name: 'heavy opener, roll right', type: 'habit', habit: { opener: 'heavy', answer: 'right' }, plans: ['punish-heavy-windup', 'outstep-heavy', 'meet-the-roll', 'circle-to-roll-side'] },
  { name: 'light opener, parry', type: 'habit', habit: { opener: 'light', answer: 'parry' }, plans: ['dirt-on-guard', 'flank-guard', 'sidestep-first-swing'] },
  { name: 'light opener, roll left', type: 'habit', plans: ['sidestep-first-swing', 'circle-to-roll-side', 'lunge-impatient'] },
  { name: 'patient', type: 'patient', plans: ['feint-bait'] },
];
const NEW_PLANS = ['slip-the-beat', 'wait-out-flurry', 'outstep-heavy', 'meet-the-roll', 'flank-guard'];
const MOVES = new Set(['keep-distance', 'close-in', 'sidestep-second-swing']); // a range it keeps, a hop the stab's plan stands for
const scenes = new Map();
async function scene(sc, seed) {
  const k = `${sc.name}:${seed}`;
  if (scenes.has(k)) return scenes.get(k);
  const A = await arena({ seed });
  const g = A.game;
  applyBuild(g, 'typical');
  const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  const bot = bots.createBot(sc.type, { seed: seed * 13 + 1, habit: sc.habit || null });
  const named = new Set(); // plans its snapshot named, round by round
  const moves = new Set(); // plans its decisions carried (movement plans are not commitments)
  const slips = [];
  g.bus.on('combat:windup', (e) => e.attacker === gob && e.kind === 'slip' && slips.push({ at: e.at, hitAt: e.hitAt, glint: !!gob.data.fight.windupGlint }));
  for (let r = 0; r < 8; r++) {
    A.reset(gob, { x: 0, z: 35 });
    for (let i = 0; i < 60 * 90 && g.player.alive && gob.alive && gob.data.ai.mode !== 'flee'; i++) {
      A.step(1, bot);
      if (gob.data.ai.plan) moves.add(gob.data.ai.plan);
    }
    for (const o of g.ai.snapshot(gob.id).observations) if (o.plan) named.add(o.plan);
  }
  const out = { snap: g.ai.snapshot(gob.id), named, moves, slips, fair: g.ai.test.fair };
  A.dispose();
  scenes.set(k, out);
  return out;
}

test('counters: each plan its predictions drive is used against the habit it answers, with true counts', async () => {
  const used = new Set();
  for (const sc of SCENES) {
    for (const seed of [1, 2]) {
      const r = await scene(sc, seed);
      for (const [p, c] of Object.entries(r.snap.counters)) {
        assert.ok(c.landed <= c.uses && c.missed <= c.uses, `${sc.name}: ${p} ${JSON.stringify(c)}`);
        if (c.uses) used.add(p);
      }
      for (const p of sc.plans) assert.ok(r.snap.counters[p].uses > 0, `${sc.name} (seed ${seed}): ${p} never used ${JSON.stringify(r.snap.counters)}`);
      // the Ledger quotes only what it does: every plan a snapshot named was used (a range it
      // keeps is a movement, not a commitment: it shows in its decisions)
      for (const p of r.named) if (!MOVES.has(p) && (NEW_PLANS.includes(p) || sc.plans.includes(p))) assert.ok(r.snap.counters[p].uses > 0, `${sc.name}: the snapshot named ${p}, the brain never used it`);
    }
  }
  for (const p of NEW_PLANS) assert.ok(used.has(p), `${p} used somewhere`);
  // the ones that hit: a slip into a beat and into a flurry lands most times
  const clicker = (await scene(SCENES[0], 1)).snap.counters['slip-the-beat'];
  const masher = (await scene(SCENES[1], 1)).snap.counters['wait-out-flurry'];
  assert.ok(clicker.landed >= clicker.uses * 0.5 && masher.landed >= masher.uses * 0.5, JSON.stringify({ clicker, masher }));
});

test('counters: every plan has its Ledger words, plain and true', () => {
  for (const p of PLANS) assert.ok(typeof PLAN_WORDS[p] === 'string' && /^It /.test(PLAN_WORDS[p]), p);
  assert.equal(new Set(PLANS).size, PLANS.length);
  assert.equal(PLANS.length, 15);
});

test('fair: a slip crouches first, winds up readably, hesitates at least 15%; it never acts on a press it has not seen', async () => {
  const r = await scene(SCENES[0], 1);
  assert.ok(r.slips.length > 30, `slips ${r.slips.length}`);
  for (const sl of r.slips) {
    assert.ok(sl.hitAt - sl.at >= 0.3 - 1e-9, `slip wind-up ${sl.hitAt - sl.at}`);
    assert.ok(sl.glint, 'the red glint');
  }
  const c = r.snap.counters['slip-the-beat'];
  assert.ok(c.missed / c.uses >= 0.1, `hesitations ${c.missed}/${c.uses}`);
  assert.ok(r.fair.minSeenAge >= FAIR.reaction - 1e-9);
  // the crouch: every slip's hop comes >= 0.15 s after it committed (its ai:intent lead)
  const A = await arena({ seed: 3 });
  const g = A.game;
  applyBuild(g, 'typical');
  const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  const bot = bots.createBot('clicker', { seed: 40 });
  const tells = [];
  let tellAt = null;
  // it never reads the model's newest guess: only predictBefore(now - its delay) (the model its
  // brain reads: what it has seen, a reaction delay late; verifier A, round 2)
  const L = g.ai.test.seenModel?.(gob.id) || g.ai.model(gob.id);
  let thinking = false;
  const think = gob.brain.think;
  gob.brain.think = (v) => {
    thinking = true;
    try {
      return think(v);
    } finally {
      thinking = false;
    }
  };
  const predict = L.predict;
  L.predict = () => {
    assert.ok(!thinking, 'the brain asked for a guess fresher than its view');
    return predict();
  };
  const pb = L.predictBefore;
  const asked = [];
  L.predictBefore = (cut) => {
    if (thinking) asked.push(g.loop.time - cut);
    return pb(cut);
  };
  for (let r2 = 0; r2 < 6; r2++) {
    A.reset(gob, { x: 0, z: 35 });
    for (let i = 0; i < 60 * 60 && g.player.alive && gob.alive && gob.data.ai.mode !== 'flee'; i++) {
      A.step(1, bot);
      if (gob.busy?.kind === 'tell' && tellAt == null) tellAt = g.loop.time - 1 / 60;
      if (gob.busy?.k === 'slip' && tellAt != null) {
        tells.push(gob.busy.start - tellAt);
        tellAt = null;
      }
      if (!gob.busy) tellAt = null;
    }
  }
  assert.ok(tells.length > 10, `slips seen ${tells.length}`);
  for (const x of tells) assert.ok(x >= 0.15 - 1e-6, `crouch ${x}`);
  assert.ok(asked.length > 100 && Math.min(...asked) >= FAIR.reaction - 1e-9, `predictBefore asked ${Math.min(...asked)} s back`);
  A.dispose();
});

test('model: the beat of chained swings, the flurry, and the guess as it stood a reaction ago', () => {
  const m = createOpponentModel();
  let t = 0;
  for (let i = 0; i < 10; i++) {
    for (let c = 1; c <= 3; c++) {
      m.observe('light', { at: t, combo: c, dist: 1.5 });
      t += c < 3 ? 0.45 : 0.66;
    }
  }
  const b = m.beat();
  assert.ok(near(b.every, 0.45, 0.01) && b.spread < 0.01 && near(b.after3, 0.66, 0.01) && b.confidence > 0.8 && b.count === 20, JSON.stringify(b));
  // an uneven rhythm is no beat
  const u = createOpponentModel();
  t = 0;
  for (let i = 0; i < 30; i++) {
    u.observe('light', { at: t, combo: (i % 3) + 1, dist: 1.5 });
    t += i % 2 ? 0.32 : 0.8;
  }
  assert.ok(u.beat().confidence < PLAN_MIN, JSON.stringify(u.beat()));
  // a flurry: rushed swings, one as the last one's stumble ends
  const f = createOpponentModel();
  t = 0;
  for (let i = 0; i < 12; i++) {
    f.observe('light', { at: t, combo: 1, mash: i > 0, dist: 1.2 });
    t += 0.72;
  }
  assert.ok(near(f.flurry().every, 0.72, 0.01) && f.mash().share >= FLURRY, JSON.stringify([f.flurry(), f.mash()]));
  // predictBefore: never the guess made after `cut`
  const p = createOpponentModel();
  p.observe('light', { at: 1, combo: 1 });
  p.observe('heavy', { at: 2 });
  p.observe('light', { at: 3, combo: 1 });
  assert.equal(p.predictBefore(0.5), null);
  assert.deepEqual(p.predictBefore(2.5), p.predictBefore(2));
  assert.notDeepEqual(p.predictBefore(2.99)?.given, p.predictBefore(3)?.given);
  // toJSON keeps the beat
  const j = createOpponentModel({ json: JSON.parse(JSON.stringify(m.toJSON())) });
  assert.deepEqual(j.beat(), m.beat());
});

test('learning: it bets on a habit as far as it has seen it (sureOf), and plans follow', () => {
  assert.ok(sureOf(0.9, 3) < PLAN_MIN, 'a hunch from three samples');
  assert.ok(sureOf(0.9, 40) > 0.8, 'a certainty from forty');
  assert.ok(near(sureOf(0.5, SURE.count), 0.5 * (1 - Math.exp(-1)), 1e-3));
  const o = { key: 'opener:light', kind: 'opener', subject: 'light', confidence: 0.8 };
  assert.equal(planFor({ ...o, count: 2 }), null);
  assert.equal(planFor({ ...o, count: 12 }), 'sidestep-first-swing');
  // a flurry is waited out; a few rushed swings are stabbed into
  assert.equal(planFor({ key: 'mash', kind: 'mash', subject: 'mash', confidence: 0.8, count: 30, share: 0.8 }), 'wait-out-flurry');
  assert.equal(planFor({ key: 'mash', kind: 'mash', subject: 'mash', confidence: 0.8, count: 30, share: 0.3 }), 'stab-recovery');
  // what follows what: the move it expects next
  const nx = (sub) => ({ key: `after:${sub}`, kind: 'next', subject: sub, confidence: 0.6, count: 5 });
  assert.equal(planFor(nx('light>heavy')), 'outstep-heavy');
  assert.equal(planFor(nx('light>roll-left')), 'meet-the-roll');
  assert.equal(planFor(nx('wait>guard')), 'flank-guard');
  assert.equal(planFor(nx('light>roll-forward')), null);
  assert.equal(planFor(nx('roll-left>light')), null);
});

test('growth: the goblin grows by part of what your levels gave you (a little by level alone), never mid-fight', async () => {
  assert.deepEqual({ ...growthOf({ hpMax: 30, damage: 3 }), key: 0 }, { hp: 1, damage: 1, key: 0 });
  // levels left unspent: only the floor (GROWS.perLevel)
  const bare = growthOf({ hpMax: 30, damage: 3, level: 4 });
  assert.ok(near(bare.hp, 1 + 3 * GROWS.perLevel.hp, 1e-3) && near(bare.damage, 1 + 3 * GROWS.perLevel.damage, 1e-3), JSON.stringify(bare));
  // its health follows your blow, its blows your health, by GROWS.share
  const t = growthOf({ hpMax: 56, damage: 5.5 });
  assert.ok(near(t.hp, 1 + GROWS.share * (5.5 / 3 - 1), 1e-3) && near(t.damage, 1 + GROWS.share * (56 / 30 - 1), 1e-3), JSON.stringify(t));
  assert.ok(t.hp < 5.5 / 3 && t.damage < 56 / 30, 'part of it: the rest is yours');
  assert.equal(growthOf({ hpMax: 999, damage: 99 }).hp, GROWS.max);
  assert.equal(growthOf({ hpMax: 10, damage: 1 }).hp, 1, 'never below a new player\'s goblin');
  const A = await arena({ seed: 2 });
  const g = A.game;
  // level 4 with nothing spent: the floor's goblin, far from a level-4 build's
  g.growth = { level: 4 };
  const plain = g.ai.spawn('goblin', { x: 6, z: 40, facing: Math.PI });
  assert.equal(plain.hpMax, Math.round(40 * bare.hp));
  applyBuild(g, 'typical'); // level 3, its points spent
  const t3 = growthOf({ hpMax: 56, damage: 5.5, level: 3 });
  assert.equal(t3.hp, t.hp, 'a spent build is past the floor');
  const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  assert.equal(gob.hpMax, Math.round(40 * t.hp));
  assert.equal(gob.hp, gob.hpMax);
  assert.ok(near(gob.data.fight.might, t.damage));
  g.entities.remove(plain);
  // its stab lands for its might
  const p = g.player;
  p.pos.x = p.prev.x = 0;
  p.pos.z = p.prev.z = 38.8;
  gob.data.ai.mode = 'hold';
  const hits = [];
  g.bus.on('combat:hit', (e) => e.attacker === gob && hits.push(e.amount));
  g.combat.attack(gob, 'stab', { aim: p.pos, miss: 0 });
  A.step(60);
  assert.ok(hits.length === 1 && near(hits[0], GOBLIN_KIT.stab.damage * t.damage, 0.11), JSON.stringify(hits));
  // a stronger player mid-fight changes nothing until it stands at full health again
  gob.hp = 30;
  g.mods.set('player', 'card:keenEdge', { add: { damage: 2 } });
  gob.data.ai.mode = 'fight';
  A.step(30);
  assert.equal(gob.hpMax, Math.round(40 * t.hp));
  g.bus.emit('combat:retry', { entity: p, at: g.loop.time });
  const t2 = growthOf({ hpMax: p.hpMax, damage: g.mods.value('player', 'damage', 3), level: 3 });
  assert.equal(gob.hpMax, Math.round(40 * t2.hp));
  assert.ok(gob.hpMax > Math.round(40 * t.hp) && gob.hp === gob.hpMax);
  A.dispose();
});

test('kit: a counter blow makes the target reel, both ways; a heavy that finds nothing stumbles; a slip hops untouchable while its stab winds up', async () => {
  const D = await duel();
  const { g, p, foe } = D;
  // a heavy into thin air: a longer recovery
  foe.pos.z = foe.prev.z = 30;
  tap(D, 'heavy');
  const b = p.busy;
  assert.ok(b && b.k === 'heavy');
  const plain = b.until;
  D.A.step(60);
  assert.ok(b.stumble, 'it stumbled');
  assert.ok(near(b.until - plain, kit.HEAVY.missRecover, 1e-6));
  // the goblin's slip: untouchable through most of the hop, a wind-up of 0.3 s with the glint
  foe.pos.z = foe.prev.z = 21.4;
  foe.pos.x = foe.prev.x = 0;
  p.busy = null;
  D.A.step(5);
  const s0 = g.loop.time;
  const sl = g.combat.attack(foe, 'slip', { aim: p.pos, dir: { x: 1, z: 0 }, miss: 0 });
  assert.ok(sl && sl.hitAt - s0 >= 0.3 - 1e-9 && foe.data.fight.windupGlint);
  D.A.step(3);
  assert.ok(g.combat.isInvulnerable(foe), 'untouchable while it hops');
  assert.ok(foe.pos.x > 0.1, 'it hops aside');
  D.A.step(30);
  assert.ok(!g.combat.isInvulnerable(foe));
  D.A.dispose();
  // a counter both ways: the goblin's stab into a fumbled swing makes the player reel
  const E = await duel();
  E.p.busy = null;
  tap(E, 'light', 2);
  tap(E, 'light', 2); // a mash: fumbled
  assert.ok(E.p.busy?.fumbled);
  E.A.step(16); // into the recovery
  E.foe.busy = null;
  E.g.combat.attack(E.foe, 'stab', { aim: E.p.pos, miss: 0, windup: 0.3 });
  const reels = [];
  E.g.bus.on('combat:stagger', (x) => reels.push(x));
  E.A.step(40);
  assert.ok(reels.some((x) => x.entity === E.p && near(x.until - (E.g.loop.time - 40 / 60), 0, 1)), 'the player reels');
  E.A.dispose();
});

test('fair: it sees you >= 220 ms late, misses at least 15% when sure, winds up readably, Foresight gets a lead', async () => {
  assert.equal(missChance(1), FAIR.missFloor);
  assert.equal(missChance(5), FAIR.missFloor);
  for (let c = 0; c <= 1; c += 0.05) assert.ok(missChance(c) >= 0.15 && missChance(c) <= missChance(Math.max(0, c - 0.05)) + 1e-12);
  const r = await rounds('habit', 5, 8);
  assert.ok(r.fair.thinks > 300);
  assert.ok(r.fair.minSeenAge >= FAIR.reaction - 1e-9, `youngest view ${r.fair.minSeenAge}`);
  for (const w of r.fair.windups) assert.ok(w.hitAt - w.at >= 0.3 - 1e-9, `wind-up ${w.hitAt - w.at}`);
  assert.ok(r.intents.length > 5);
  for (const i of r.intents) {
    assert.ok(i.confidence >= INTENT_MIN, `intent at ${i.confidence}`);
    assert.ok(i.actsAt - i.at >= 0.15 - 1e-9, `lead ${i.actsAt - i.at}`);
    assert.ok(PLANS.includes(i.plan) && typeof i.against === 'string');
  }
  // the miss floor holds in play: of its confident committed counters, some still fail
  let tried = 0;
  let failed = 0;
  for (const p of PLANS) {
    tried += r.snap.counters[p].uses;
    failed += r.snap.counters[p].missed;
  }
  assert.ok(tried > 30 && failed > 0, `counters ${tried}, hesitations ${failed}`);
});

test('fair: Foresight is told where the move takes it (ai:intent `to`), and the move goes there', async () => {
  // The Ledger's ghost shows "where the move will take it" (DESIGN §10.3). It guessed: a sidestep
  // always to one side (the hop goes to whichever side is open, often the other), a lunge always
  // straight at you (the lunge for a habitual roll goes where the roll ends). A ghost on the wrong
  // side is no aid at all: it sends you into the move.
  const r = await rounds('habit', 4, 8);
  const g = r.g;
  // a hop aside: a sidestep or a slip (its hop, while its stab winds up), and a lunge
  const MOVED = new Set(['sidestep', 'slip', 'lunge']);
  const checked = { sidestep: 0, slip: 0, lunge: 0 };
  let off = 0;
  const intents = r.intents.filter((i) => MOVED.has(i.move));
  assert.ok(intents.length > 5, `intents ${intents.length}`);
  for (const i of intents) assert.ok(i.to && Number.isFinite(i.to.x) && Number.isFinite(i.to.z), `intent ${i.move} has no 'to'`);
  // replay more rounds and follow each committed move to where it ends
  const A = r.A;
  const gob = r.gob;
  const open = [];
  g.bus.on('ai:intent', (i) => MOVED.has(i.move) && open.push({ ...i }));
  for (let k = 0; k < 4; k++) {
    A.reset(gob, { x: 0, z: 35 });
    for (let n = 0; n < 60 * 40 && g.player.alive && gob.alive && gob.data.ai.mode !== 'flee'; n++) {
      A.step(1, r.bot);
      for (const i of open.slice()) {
        const b = gob.busy;
        const done =
          i.move === 'sidestep'
            ? g.loop.time >= i.actsAt + 0.3 && (!b || b.kind !== 'roll')
            : i.move === 'slip'
              ? g.loop.time >= i.actsAt + GOBLIN_KIT.slip.hop.time + 0.005 // the hop is over, the dart not begun
              : g.loop.time >= i.actsAt + 0.02;
        if (!done) continue;
        open.splice(open.indexOf(i), 1);
        // a move it never made (a hit stopped it, it hesitated) says nothing about where it goes
        if (i.move === 'slip' && !(b && b.k === 'slip')) continue;
        const d = Math.hypot(gob.pos.x - i.to.x, gob.pos.z - i.to.z);
        checked[i.move]++;
        if (d > 0.6) off++;
      }
    }
  }
  const hops = checked.sidestep + checked.slip;
  assert.ok(hops >= 3 && checked.lunge >= 3, JSON.stringify(checked));
  assert.ok(off <= Math.ceil((hops + checked.lunge) * 0.15), `${off} of ${hops + checked.lunge} ended over 0.6 m from where the intent said`);
});

test('fair: over many confident attacks the miss rate stays near the floor, never below it', async () => {
  const A = await arena({ seed: 3 });
  const g = A.game;
  const p = g.player;
  p.pos.x = 0;
  p.pos.z = 30;
  const gob = g.ai.spawn('goblin', { x: 0, z: 31.2, facing: Math.PI });
  gob.data.ai.mode = 'home'; // no brain: the test drives its attacks
  gob.data.ai.post = { x: 0, z: 31.2 };
  let hits = 0;
  let whiffs = 0;
  g.bus.on('combat:hit', ({ attacker }) => attacker === gob && hits++);
  g.bus.on('combat:miss', ({ attacker, whiff }) => attacker === gob && whiff && whiffs++);
  for (let i = 0; i < 400; i++) {
    p.hp = p.hpMax;
    p.pos.x = p.prev.x = 0;
    p.pos.z = p.prev.z = 30;
    p.busy = null;
    gob.stamina = gob.staminaMax;
    gob.pos.x = 0;
    gob.pos.z = 31.2;
    gob.busy = null;
    g.combat.attack(gob, 'stab', { aim: p.pos, miss: missChance(1), plan: 'stab-recovery', confidence: 1 });
    A.step(60);
  }
  const rate = whiffs / (hits + whiffs);
  assert.ok(hits + whiffs >= 380, `${hits + whiffs}`);
  assert.ok(rate >= 0.11 && rate <= 0.2, `miss rate ${rate.toFixed(3)} (floor ${FAIR.missFloor})`);
  A.dispose();
});

// ------------------------------------------------------------------ the player's kit

async function duel({ seed = 4, foeHp = 400, kitOf = null } = {}) {
  const A = await arena({ seed, systems: ['combat'] });
  const g = A.game;
  const p = g.player;
  p.pos.x = p.prev.x = 0;
  p.pos.z = p.prev.z = 20;
  p.facing = 0;
  const foe = g.entities.add({ kind: 'foe', team: 'wild', name: 'Straw Goblin', pos: { x: 0, z: 21.4 }, facing: Math.PI, hp: foeHp, stamina: 100, radius: 0.3, data: { fight: { kit: kitOf || (await import(P('ai/foes.js'))).GOBLIN_KIT, poise: 0 } } });
  const ev = [];
  for (const n of EVENTS) g.bus.on(n, (e) => ev.push([n, e]));
  return { A, g, p, foe, ev, of: (n) => ev.filter((x) => x[0] === n).map((x) => x[1]) };
}
const press = (g, a) => g.input.inject(a, true);
const release = (g, a) => g.input.inject(a, false);
const tap = (D, a, steps = 1) => {
  press(D.g, a);
  D.A.step(1);
  release(D.g, a);
  if (steps > 1) D.A.step(steps - 1);
};

test('kit: three light swings chain in rhythm; pressing early is a mash (fumbled, sloppy, starts over)', async () => {
  const D = await duel();
  const { g, p } = D;
  tap(D, 'light');
  assert.equal(p.busy.kind, 'attack:light');
  assert.equal(p.busy.combo, 1);
  // wait for the combo window, then chain
  while (!g.combat.comboState().open) D.A.step(1);
  tap(D, 'light');
  assert.equal(p.busy.combo, 2);
  while (!g.combat.comboState().open) D.A.step(1);
  tap(D, 'light');
  assert.equal(p.busy.combo, 3);
  D.A.step(80);
  const toks = D.of('player:token').filter((x) => x.token === 'light');
  assert.deepEqual(
    toks.map((x) => x.combo),
    [1, 2, 3],
  );
  assert.ok(toks.every((x) => x.mash === false && x.dist > 1 && x.dist < 3), JSON.stringify(toks));
  const hits = D.of('combat:hit').filter((h) => h.attacker === p);
  assert.equal(hits.length, 3);
  assert.ok(hits[2].amount > hits[0].amount * 1.4, 'the third swing hits harder');
  // a mash: a press during the wind-up fumbles the swing and the next one is combo 1, mashed
  tap(D, 'light');
  const until0 = p.busy.until;
  tap(D, 'light');
  assert.ok(p.busy.fumbled && p.busy.until > until0 + 0.2, 'a fumbled swing recovers longer');
  for (let i = 0; i < 120 && !(p.busy && p.busy.mash); i++) D.A.step(1);
  const last = D.of('player:token').filter((x) => x.token === 'light').pop();
  assert.equal(last.mash, true);
  assert.equal(last.combo, 1);
  D.A.dispose();
});

test('kit: the heavy winds up slowly and breaks a guard; a roll is untouchable for a moment and costs stamina', async () => {
  const D = await duel();
  const { g, p, foe } = D;
  g.combat.guard(foe, true);
  tap(D, 'heavy');
  const w = D.of('combat:windup').find((x) => x.attacker === p);
  assert.ok(w.hitAt - w.at >= 0.45, 'readable');
  D.A.step(90);
  assert.ok(D.of('combat:guard').some((x) => x.entity === foe && x.broken), 'guard broken');
  assert.ok(D.of('combat:stagger').some((x) => x.entity === foe));
  // the roll
  const st0 = p.stamina;
  p.intent.move.x = 1;
  p.intent.move.z = 0;
  tap(D, 'roll');
  assert.ok(g.combat.isRolling(p) && g.combat.isInvulnerable(p));
  assert.ok(p.stamina < st0 - 20);
  assert.equal(g.combat.damage(p, 5, { source: foe }), 0, 'untouchable');
  D.A.step(Math.ceil(kit.ROLL.iframes * 60) + 1);
  assert.ok(g.combat.isRolling(p) && !g.combat.isInvulnerable(p), 'only for a moment');
  const tok = D.of('player:token').find((x) => x.token.startsWith('roll-'));
  assert.equal(tok.token, 'roll-left', 'facing the foe (+z), +x is your left');
  D.A.dispose();
});

test('kit: guard blocks from the front and drinks stamina; a press just before the hit parries and staggers', async () => {
  const D = await duel();
  const { g, p, foe } = D;
  const st0 = p.stamina;
  press(g, 'guard');
  D.A.step(30);
  assert.ok(p.fx.lean < 0 && p.fx.squash < 1, 'a held guard shows: braced and leaning back');
  g.combat.attack(foe, 'stab', { aim: p.pos });
  D.A.step(40);
  assert.equal(p.hp, p.hpMax, 'blocked');
  assert.ok(p.stamina < st0, 'a block costs stamina');
  assert.ok(D.of('combat:guard').some((x) => x.entity === p && !x.perfect));
  release(g, 'guard');
  D.A.step(30);
  assert.ok(p.fx.lean === 0 && p.fx.squash === 1, 'the guard pose goes with the guard');
  // the parry: the guard press lands inside the window before the hit
  foe.busy = null;
  g.combat.attack(foe, 'stab', { aim: p.pos });
  const hitAt = foe.busy.hitAt;
  while (g.loop.time < hitAt - 0.08) D.A.step(1);
  press(g, 'guard');
  D.A.step(20);
  assert.ok(D.of('combat:parry').some((x) => x.entity === p && x.perfect));
  assert.ok(D.of('combat:stagger').some((x) => x.entity === foe), 'the attacker reels');
  assert.equal(p.hp, p.hpMax);
  D.A.dispose();
});

test('kit: the player falls, a card offers to get up; getting up restores and moves you back, the goblin keeps what it learned', async () => {
  const A = await arena({ seed: 9 });
  const g = A.game;
  const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  const bot = bots.createBot('habit', { seed: 3 });
  let r;
  for (let i = 0; i < 6 && (!r || r.winner !== 'foe'); i++) {
    A.reset(gob, { x: 0, z: 35 });
    r = A.fight(120, bot, gob);
  }
  assert.equal(r.winner, 'foe');
  const samples = g.ai.snapshot(gob.id).samples;
  A.step(90);
  assert.ok(g.hud.isOpen('fallen'), 'the fallen card');
  const killer = g.entities.ofKind('foe')[0];
  let retried = 0;
  g.bus.on('combat:retry', () => retried++);
  g.hud.closePanel('fallen', 'escape'); // every panel closes: closing it gets you up
  assert.equal(retried, 1);
  assert.ok(g.player.alive && g.player.hp === g.player.hpMax);
  assert.ok(Math.hypot(g.player.pos.x - killer.pos.x, g.player.pos.z - killer.pos.z) >= 6, 'a few steps back from it');
  assert.equal(g.ai.snapshot(gob.id).samples, samples, 'it keeps what it learned');
  assert.equal(gob.data.ai.mode, 'home');
  A.dispose();
});

test('kit: the "You fell" card speaks of learning only for a foe that learns, and names a person as a person', async () => {
  // the words (pure)
  const gob = fallenLines({ name: 'Thornwood Goblin', learns: true }).join(' ');
  assert.match(gob, /^The Thornwood Goblin stands over you\. It has not forgotten how you fought\./);
  assert.match(gob, /What it learned, it keeps\./);
  for (const fell of [{ name: 'Bramble Cur' }, { name: 'Isolde Varrow', person: true }, { name: 'Corvin Slate', person: true, learns: false }, undefined]) {
    const text = fallenLines(fell).join(' ');
    assert.ok(!/learn|forgotten/i.test(text), `${fell?.name}: no word of learning: ${text}`);
    assert.match(text, /Get up and try again a little way back\./);
  }
  assert.equal(fallenLines({ name: 'Isolde Varrow', person: true })[0], 'Isolde Varrow stands over you.', 'a person is not "The Isolde Varrow"');
  assert.equal(fallenLines({ name: 'Bramble Cur' })[0], 'The Bramble Cur stands over you.');
  assert.equal(fallenLines(null)[0], 'The forest goes quiet.');
  // in play: a cur (it never learns) downs you; the card says nothing of learning
  const A = await arena({ seed: 4 });
  const g = A.game;
  const shown = [];
  const card = g.hud.card;
  g.hud.card = (o) => (shown.push(o), card(o));
  const cur = g.ai.spawn('bramble', { x: 0, z: 36.2, facing: Math.PI });
  A.reset(cur, { x: 0, z: 35 });
  g.player.hp = 1;
  for (let i = 0; i < 60 * 30 && !g.hud.isOpen('fallen'); i++) A.step(1);
  assert.ok(g.hud.isOpen('fallen'), 'the fallen card');
  assert.deepEqual(g.player.data.fight.fellTo, { name: cur.name.replace(/^The /, ''), person: false, learns: false });
  const lines = shown.find((o) => o.id === 'fallen').lines.join(' ');
  assert.ok(!/learn|forgotten/i.test(lines), lines);
  assert.ok(lines.startsWith(`The ${cur.name.replace(/^The /, '')} stands over you.`), lines);
  A.dispose();
});

// ------------------------------------------------------------------ growth reaches combat (every flag)

const FLAG_TESTS = {
  async riposte(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:riposte', { flags: { riposte: 1 } });
    D.g.combat.attack(D.foe, 'stab', { aim: D.p.pos });
    while (D.g.loop.time < D.foe.busy.hitAt - 0.06) D.A.step(1);
    press(D.g, 'guard');
    D.A.step(30);
    const hp = D.foe.hp;
    D.A.dispose();
    return hp;
  },
  async rollSlash(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:rollSlash', { flags: { rollSlash: 1 } });
    D.p.intent.move.x = 0;
    D.p.intent.move.z = 1;
    D.foe.pos.x = 0.9;
    tap(D, 'roll', 40);
    const hp = D.foe.hp;
    D.A.dispose();
    return hp;
  },
  async secondWind(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:secondWind', { flags: { secondWind: 1 } });
    D.g.combat.damage(D.p, D.p.hpMax * 0.8, { source: D.foe });
    const hp = D.p.hp;
    D.A.dispose();
    return -hp;
  },
  async heavyThird(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:heavyThird', { flags: { heavyThird: 1 } });
    tap(D, 'light');
    for (let i = 0; i < 2; i++) {
      while (!D.g.combat.comboState().open) D.A.step(1);
      tap(D, 'light');
    }
    D.A.step(60);
    const hp = D.foe.hp;
    D.A.dispose();
    return hp;
  },
  async quickStep(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:quickStep', { flags: { quickStep: 1 } });
    const s0 = D.p.stamina;
    tap(D, 'roll');
    const cost = s0 - D.p.stamina;
    const len = D.p.busy.until - D.p.busy.start;
    D.A.dispose();
    return cost + len * 10;
  },
  async ironGuard(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:ironGuard', { flags: { ironGuard: 1 } });
    press(D.g, 'guard');
    D.A.step(30);
    D.g.combat.attack(D.foe, 'stab', { aim: D.p.pos });
    D.A.step(40);
    const st = D.p.stamina;
    D.A.dispose();
    return -st;
  },
  async bleedingEdge(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:bleedingEdge', { flags: { bleedingEdge: 1 } });
    tap(D, 'light', 240);
    const hp = D.foe.hp;
    D.A.dispose();
    return hp;
  },
  async sureFooting(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:sureFooting', { flags: { sureFooting: 1 } });
    press(D.g, 'guard');
    D.A.step(30);
    D.g.combat.attack(D.foe, 'stab', { aim: D.p.pos });
    let blockStun = 0;
    for (let i = 0; i < 40; i++) {
      D.A.step(1);
      if (D.p.busy?.kind === 'block') blockStun++;
    }
    D.A.dispose();
    return blockStun;
  },
  async dirtWise(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:dirtWise', { flags: { dirtWise: 1 } });
    const s = D.g.combat.blind(D.p, D.foe, 1.6);
    D.A.dispose();
    return s;
  },
  async lastStand(on) {
    const D = await duel();
    if (on) D.g.mods.set('player', 'card:lastStand', { flags: { lastStand: 1 } });
    D.p.hp = D.p.hpMax * 0.2;
    D.g.mods.set('player', 'test:nocrit', { add: { critChance: -1 } });
    tap(D, 'light', 40);
    const hp = D.foe.hp;
    D.A.dispose();
    return hp;
  },
};

test('growth: every skill flag in FLAGS changes combat (DESIGN §9.4)', async () => {
  assert.deepEqual(Object.keys(FLAG_TESTS).sort(), Object.keys(FLAGS).sort(), 'a test for every flag');
  for (const [name, fn] of Object.entries(FLAG_TESTS)) {
    const off = await fn(false);
    const on = await fn(true);
    assert.ok(on < off - 1e-6, `${name}: with ${on} vs without ${off}`);
  }
});

test('growth: stats reach combat only through mods (damage, hpMax keeps the share, rollCost, parryWindow, damageTaken, attackSpeed)', async () => {
  const D = await duel();
  const { g, p } = D;
  p.hp = p.hpMax / 2;
  g.mods.set('player', 'stat:vitality', { add: { hpMax: 10 }, mul: { damageTaken: 0.5 } });
  assert.equal(p.hpMax, 40);
  assert.equal(p.hp, 20, 'keeps the share');
  g.mods.set('player', 'stat:agility', { add: { staminaMax: 20, rollCost: -8 }, mul: { attackSpeed: 1.25 } });
  assert.equal(p.staminaMax, 120);
  assert.equal(g.combat.damage(p, 4, { source: D.foe }), 2, 'damageTaken');
  const s0 = p.stamina;
  tap(D, 'roll');
  assert.ok(near(s0 - p.stamina, kit.ROLL.cost - 8, 0.01), `roll cost ${s0 - p.stamina}`);
  D.A.step(40);
  p.facing = 0;
  D.A.step(60);
  tap(D, 'light');
  assert.ok(near(p.busy.hitAt - p.busy.start, kit.LIGHT[0].windup / 1.25, 1e-6), 'attackSpeed');
  D.A.step(60);
  g.mods.set('player', 'stat:strength', { add: { damage: 3 }, mul: { critChance: 0 } });
  D.foe.pos.x = D.foe.prev.x = p.pos.x;
  D.foe.pos.z = D.foe.prev.z = p.pos.z + 1.4;
  D.foe.busy = null;
  p.facing = 0;
  const before = D.foe.hp;
  tap(D, 'light', 40);
  assert.ok(near(before - D.foe.hp, 6, 1e-6), `damage ${before - D.foe.hp}`);
  g.mods.set('player', 'stat:focus', { add: { parryWindow: 0.1 } });
  assert.ok(near(g.mods.value('player', 'parryWindow', kit.GUARD.parryWindow), 0.25));
  D.A.dispose();
});

// ------------------------------------------------------------------ the goblin: sight, memory, spare and finish

test('foes: the THREAT banner on first sight; warm-up curs do not learn', async () => {
  const A = await arena({ seed: 2, playerAt: { x: 0, z: 22 } });
  const g = A.game;
  const cur = g.ai.spawn('bramble', { x: 0, z: 28, facing: Math.PI });
  const gob = g.ai.spawn('goblin', { x: 0, z: 42, facing: Math.PI });
  const seen = [];
  g.bus.on('foe:seen', (e) => seen.push([e.foe.data.ai.kind, e.first]));
  A.step(30);
  assert.deepEqual(seen, [['bramble', true]]);
  assert.ok(g.hud.calls.some((c) => c[0] === 'banner' && c[1].tone === 'threat' && c[1].title === 'Bramble Cur'));
  g.combat.damage(cur, 99, { source: g.player }); // the warm-up is over (the goblin watched it)
  g.player.pos.z = 31;
  A.step(30);
  assert.ok(seen.some(([k, f]) => k === 'goblin' && f));
  const b = g.hud.calls.find((c) => c[0] === 'banner' && c[1].title === 'Thornwood Goblin');
  assert.ok(b && b[1].kicker === 'Threat' && /watches how you fight/.test(b[1].sub));
  assert.deepEqual(g.ai.learners(), [gob.id], 'only the goblin learns');
  assert.equal(g.ai.snapshot(cur.id), null);
  assert.equal(g.ai.model(cur.id), null);
  A.dispose();
});

test('foes: the curs first, then the goblin: it watches while they fight you, and wakes when they are down (or you come close or strike it)', async () => {
  // In the real clearing the curs stand at the path's end, inside the clearing: a person who
  // follows a cur that backs off after its bite walks into the goblin's sight with the curs still
  // biting (the browser play: three curs and the goblin at once, two falls). The brief: warm-up
  // foes, THEN the learning goblin. It is sly: it watches how you fight them.
  const A = await arena({ seed: 3, playerAt: { x: 0, z: 31 } });
  const g = A.game;
  const gob = g.ai.spawn('goblin', { x: 0, z: 42, facing: Math.PI });
  const curs = [g.ai.spawn('bramble', { x: -1.5, z: 33, facing: Math.PI }), g.ai.spawn('bramble', { x: 1.5, z: 33, facing: Math.PI })];
  const seen = [];
  g.bus.on('foe:seen', (e) => seen.push(e.foe.data.ai.kind));
  A.step(60);
  assert.ok(curs.every((c) => c.data.ai.mode === 'fight'), 'the curs fight you');
  assert.ok(!seen.includes('goblin') && gob.data.ai.mode === 'idle', `the goblin waits (seen ${seen})`);
  // the curs go down: now it comes (its banner, its cut-in)
  for (const c of curs) g.combat.damage(c, 99, { source: g.player });
  A.step(30);
  assert.ok(seen.includes('goblin') && gob.data.ai.mode === 'fight', 'then it wakes');
  A.dispose();
  // it never stands idle while you are on it: within reach, or struck, it wakes at once
  const B = await arena({ seed: 3, playerAt: { x: 0, z: 31 } });
  const h = B.game;
  const gob2 = h.ai.spawn('goblin', { x: 0, z: 42, facing: Math.PI });
  h.ai.spawn('bramble', { x: 0, z: 33, facing: Math.PI });
  B.step(20);
  assert.equal(gob2.data.ai.mode, 'idle');
  h.combat.damage(gob2, 2, { source: h.player });
  B.step(10);
  assert.equal(gob2.data.ai.mode, 'fight', 'struck: it wakes');
  B.dispose();
});

test('view: the player thins while the foe it fights stands just behind it on screen, and comes back after', async () => {
  const A = await arena({ seed: 4, playerAt: { x: 0, z: 30 } });
  const g = A.game;
  const cur = g.ai.spawn('bramble', { x: 0, z: 31.6, facing: Math.PI });
  cur.data.ai.mode = 'hold';
  g.rig.yaw = 0; // the camera looks north: the cur is right behind the player on screen
  A.step(30);
  assert.equal(g.combat.engaged(), cur);
  assert.ok(g.player.fx.alpha < 0.6, `thinned: ${g.player.fx.alpha}`);
  cur.pos.x = cur.prev.x = 2.2; // off to the side: nothing hidden
  A.step(40);
  assert.equal(g.player.fx.alpha, 1);
  // the camera swings: the same spot in the world can be hidden or not
  cur.pos.x = cur.prev.x = 0.9;
  g.rig.yaw = -0.4;
  A.step(40);
  assert.equal(g.player.fx.alpha, 1, 'seen past the player when the camera swings');
  g.rig.yaw = 0.4;
  A.step(40);
  assert.ok(g.player.fx.alpha < 0.6, 'hidden again from the other side');
  // an alpha FIGHT did not set is left alone
  cur.pos.x = cur.prev.x = 3;
  A.step(40);
  g.player.fx.alpha = 0.7;
  A.step(10);
  assert.equal(g.player.fx.alpha, 0.7);
  A.dispose();
});

test('memory: it flees when losing, escapes with its model; a new goblin comes back knowing you; finishing it forgets', async () => {
  const backend = memoryBackend();
  const store = createStore(backend);
  const A = await arena({ seed: 6, store });
  const g = A.game;
  const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  const bot = bots.createBot('varied', { seed: 2 });
  const evs = [];
  for (const n of ['foe:flee', 'foe:escaped', 'foe:return']) g.bus.on(n, (e) => evs.push([n, e.remembers]));
  A.reset(gob, { x: 0, z: 35 });
  A.fight(30, bot, gob); // a varied player wins its first round comfortably: it flees
  for (let i = 0; i < 600 && !gob.removed; i++) A.step(1, i < 30 ? bot : null);
  assert.ok(evs.some((e) => e[0] === 'foe:flee'));
  assert.ok(evs.some((e) => e[0] === 'foe:escaped' && e[1] === true), JSON.stringify(evs));
  const mem = g.ai.memory();
  assert.ok(mem && mem.v === 1 && mem.escapes === 1 && mem.model.v === 1 && mem.savedAt > 0);
  const raw = JSON.parse(backend.getItem(KEYS.goblinMemory));
  assert.equal(raw.escapes, 1);
  // later (or after Play again, or a reload): a goblin that remembers
  const again = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  assert.ok(evs.some((e) => e[0] === 'foe:return' && e[1] === true));
  const snap = g.ai.snapshot(again.id);
  assert.ok(snap.remembers && snap.samples > 10 && snap.observations.some((o) => o.key === 'opener:light' && o.since === -1));
  A.dispose();
  // a new session in the same browser also remembers; beating and finishing it forgets
  const B = await arena({ seed: 7, store });
  const h = B.game;
  const g2 = h.ai.spawn('goblin', { x: 0, z: 36.2, facing: Math.PI });
  assert.ok(h.ai.snapshot(g2.id).remembers);
  h.player.pos.z = 35;
  h.player.facing = 0;
  g2.data.ai.mode = 'home';
  h.combat.damage(g2, 999, { source: h.player });
  assert.equal(g2.alive, false);
  assert.ok(h.hud.calls.some((c) => c[0] === 'toast' && /Spare it/.test(c[1])));
  B.step(5);
  tap({ g: h, A: B }, 'light', 30);
  assert.ok(g2.data.fight.finished);
  assert.equal(h.ai.memory(), null, 'finished: it forgets');
  B.dispose();
});

test('spare: E on a beaten goblin lets it go (witnesses named); it slinks off and keeps its memory', async () => {
  const store = createStore(memoryBackend());
  const A = await arena({ seed: 8, store, playerAt: { x: 0, z: 35 } });
  const g = A.game;
  const gob = g.ai.spawn('goblin', { x: 0, z: 36.5, facing: Math.PI });
  const hunter = g.entities.add({ kind: 'person', name: 'Hunter', team: 'village', pos: { x: 3, z: 33 } });
  g.player.facing = 0;
  gob.data.ai.mode = 'fight';
  const spared = [];
  g.bus.on('combat:spare', (e) => spared.push(e));
  g.combat.damage(gob, 999, { source: g.player });
  A.step(2);
  assert.equal(g.interact.current?.id, `spare:${gob.id}`, 'E offers to spare it');
  tap({ g, A }, 'use', 2);
  assert.equal(spared.length, 1);
  assert.deepEqual(
    spared[0].witnesses.map((w) => w.name),
    ['Hunter'],
  );
  assert.ok(hunter);
  assert.ok(gob.alive && gob.data.ai.mode === 'flee' && gob.data.ai.spared);
  for (let i = 0; i < 900 && !gob.removed; i++) A.step(1);
  assert.ok(gob.removed, 'it got away');
  assert.ok(g.ai.memory(), 'spared and alive: it remembers');
  A.dispose();
});

test('snapshot: the shape the Ledger reads (DESIGN §7.2), only what the model holds', async () => {
  const r = await rounds('habit', 2, 3);
  const s = r.snap;
  for (const k of ['foeId', 'name', 'alive', 'remembers', 'samples', 'observations', 'prediction', 'counters']) assert.ok(k in s, k);
  assert.equal(s.name, 'Thornwood Goblin');
  assert.deepEqual(Object.keys(s.counters).sort(), [...PLANS].sort());
  for (const o of s.observations) {
    for (const k of ['key', 'kind', 'subject', 'count', 'share', 'confidence', 'plan', 'since']) assert.ok(k in o, `${o.key}.${k}`);
    assert.ok(['opener', 'next', 'roll-side', 'reaction', 'spacing', 'mash', 'guard'].includes(o.kind), o.kind);
    assert.ok(Number.isInteger(o.count) && o.count > 0 && o.share >= 0 && o.share <= 1 && o.confidence >= 0 && o.confidence <= 1);
    assert.equal(o.plan, planFor(o, r.g.ai.model(r.gob.id)));
  }
  for (let i = 1; i < s.observations.length; i++) assert.ok(s.observations[i - 1].confidence >= s.observations[i].confidence, 'strongest first');
  assert.ok(s.prediction && typeof s.prediction.next === 'string');
  // a copy: changing it changes nothing
  s.observations.length = 0;
  assert.ok(r.g.ai.snapshot(r.gob.id).observations.length > 3);
});
