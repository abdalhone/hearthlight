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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (p) => pathToFileURL(path.join(ROOT, 'proto/src', p)).href;
const { createOpponentModel, MODEL } = await import(P('ai/opponent_model.js'));
const { missChance, FAIR, PLANS, planFor, INTENT_MIN } = await import(P('ai/goblin_brain.js'));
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

test('learning: a fixed habit (opens with a light swing, rolls left) is countered more over time', async () => {
  // Eight goblins (the rounds are cheap): in the real clearing (its rim, rocks and den) the fights
  // are closer and it learns the opener by the third or fourth one, so "before" is the openers it
  // saw before its model could hold the habit (the first three), "after" is the 9th to 30th.
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const openers = [];
  const sidesteps = [];
  const rolls = [];
  const early = [];
  const late = [];
  for (const s of seeds) {
    const r = await rounds('habit', s, 8);
    r.bot.stats.windows.forEach((w, i) => (openers[i] ||= []).push(w.countered ? 1 : 0));
    r.bot.stats.windows.forEach((w, i) => (sidesteps[i] ||= []).push(w.sidestepped ? 1 : 0));
    r.bot.stats.rollLog.forEach((w, i) => (rolls[i] ||= []).push(w.punished ? 1 : 0));
    early.push(...r.wins.slice(0, 2));
    late.push(...r.wins.slice(4));
    // what it learned is real, with the counters it uses
    const o = r.snap.observations;
    const op = o.find((x) => x.key === 'opener:light');
    const rs = o.find((x) => x.key === 'roll-side:left');
    assert.ok(op && op.plan === 'sidestep-first-swing' && op.count >= 10, JSON.stringify(op));
    assert.ok(rs && rs.plan === 'circle-to-roll-side' && rs.confidence > 0.6, JSON.stringify(rs));
    assert.ok(r.snap.counters['sidestep-first-swing'].uses > 5 && r.snap.counters['circle-to-roll-side'].landed > 5);
  }
  const firstOpeners = mean(openers.slice(0, 3).flat());
  const laterOpeners = mean(openers.slice(8, 30).flat());
  // its own counter to the opener (the hop aside) goes from never to often
  assert.equal(mean(sidesteps.slice(0, 3).flat()), 0, 'it cannot sidestep an opener it has not seen');
  assert.ok(mean(sidesteps.slice(8, 30).flat()) >= 0.2, `sidestepped later ${mean(sidesteps.slice(8, 30).flat()).toFixed(2)}`);
  const firstRolls = mean(rolls.slice(0, 8).flat());
  const laterRolls = mean(rolls.slice(10, 40).flat());
  assert.ok(laterOpeners >= firstOpeners + 0.1, `opener countered ${firstOpeners.toFixed(2)} -> ${laterOpeners.toFixed(2)}`);
  assert.ok(laterRolls >= firstRolls + 0.1, `rolls punished ${firstRolls.toFixed(2)} -> ${laterRolls.toFixed(2)}`);
  assert.ok(laterOpeners <= 1 - FAIR.missFloor + 0.08, 'never a sure thing');
  assert.ok(mean(early) > mean(late) + 0.2, `the habit wins early (${mean(early).toFixed(2)}) and loses later (${mean(late).toFixed(2)})`);
});

test('learning: a varied player and a patient player win comfortably; a masher is punished', async () => {
  const v = [];
  const pa = [];
  const ma = [];
  let mashCounters = 0;
  for (const s of [1, 2, 3]) {
    v.push(...(await rounds('varied', s, 5)).wins);
    pa.push(...(await rounds('patient', s, 5)).wins);
    const m = await rounds('masher', s, 5);
    ma.push(...m.wins);
    mashCounters += m.snap.counters['stab-recovery'].uses + m.snap.counters['sidestep-second-swing'].uses;
    assert.ok(m.snap.observations.some((o) => o.key === 'mash' && o.plan === 'stab-recovery'));
  }
  assert.ok(mean(v) >= 0.85, `varied wins ${mean(v)}`);
  assert.ok(mean(pa) >= 0.8, `patient wins ${mean(pa)}`);
  assert.ok(mean(ma) <= mean(v) - 0.3, `masher wins ${mean(ma)} (varied ${mean(v)})`);
  assert.ok(mashCounters > 10);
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
  const checked = { sidestep: 0, lunge: 0 };
  let off = 0;
  const intents = r.intents.filter((i) => i.move === 'sidestep' || i.move === 'lunge');
  assert.ok(intents.length > 5, `intents ${intents.length}`);
  for (const i of intents) assert.ok(i.to && Number.isFinite(i.to.x) && Number.isFinite(i.to.z), `intent ${i.move} has no 'to'`);
  // replay one more round and follow each committed move to where it ends
  const A = r.A;
  const gob = r.gob;
  const open = [];
  g.bus.on('ai:intent', (i) => (i.move === 'sidestep' || i.move === 'lunge') && open.push({ ...i }));
  for (let k = 0; k < 3; k++) {
    A.reset(gob, { x: 0, z: 35 });
    for (let n = 0; n < 60 * 40 && g.player.alive && gob.alive; n++) {
      A.step(1, r.bot);
      for (const i of open.slice()) {
        const b = gob.busy;
        const done = i.move === 'sidestep' ? g.loop.time >= i.actsAt + 0.3 && (!b || b.kind !== 'roll') : g.loop.time >= i.actsAt + 0.02;
        if (!done) continue;
        open.splice(open.indexOf(i), 1);
        const d = Math.hypot(gob.pos.x - i.to.x, gob.pos.z - i.to.z);
        checked[i.move]++;
        if (d > 0.6) off++;
      }
    }
  }
  assert.ok(checked.sidestep >= 3 && checked.lunge >= 3, JSON.stringify(checked));
  assert.ok(off <= Math.ceil((checked.sidestep + checked.lunge) * 0.15), `${off} of ${checked.sidestep + checked.lunge} ended over 0.6 m from where the intent said`);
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
