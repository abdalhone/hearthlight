// Round 2, verifier A: the goblin played against like a person who tries to break it. Each test
// here failed on proto/r2-merge (990fd31) and names what was broken.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { arena, bots } from './proto_fight_sim.mjs';
import { applyBuild } from './proto_duel_sim.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (p) => pathToFileURL(path.join(ROOT, 'proto/src', p)).href;
const { GOBLIN_KIT } = await import(P('ai/foes.js'));

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
// The farthest its lunge can strike from where it stands: the dash and the blade (the kit's numbers).
const REACH = GOBLIN_KIT.lunge.dash.max + GOBLIN_KIT.lunge.reach;

// One goblin, rounds of a bot that keeps one habit, at the typical build (DESIGN §7.6).
async function habitDuel(habit, { seed = 1, rounds = 12, onGame = null } = {}) {
  const A = await arena({ seed });
  const g = A.game;
  applyBuild(g, 'typical');
  const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  const bot = bots.createBot('habit', { seed: seed * 13 + 1, habit });
  onGame?.(g, gob);
  const wins = [];
  for (let r = 0; r < rounds; r++) {
    A.reset(gob, { x: 0, z: 35 });
    const o = A.fight(90, bot, gob);
    wins.push(o.winner === 'player' ? 1 : 0);
  }
  A.dispose();
  return { wins };
}

// The lunges it makes to meet a roll (circle-to-roll-side, meet-the-roll): where it stood, where it
// aimed, and whether the blow found you.
function rollLunges(g, gob, out) {
  let cur = null;
  g.bus.on('combat:windup', ({ attacker, kind }) => {
    cur = null;
    if (attacker !== gob || kind !== 'lunge') return;
    const b = gob.busy;
    if (b?.plan !== 'circle-to-roll-side' && b?.plan !== 'meet-the-roll') return;
    cur = { plan: b.plan, from: { x: gob.pos.x, z: gob.pos.z }, aim: { ...b.aim }, hit: false, whiff: false };
    out.push(cur);
  });
  g.bus.on('combat:attack', ({ attacker, hit }) => {
    if (attacker === gob && cur) cur.hit = !!hit;
  });
  g.bus.on('combat:miss', ({ attacker, whiff }) => {
    if (attacker === gob && cur && whiff) cur.whiff = true; // its own miss chance, not where it aimed
  });
}

test('a player who always rolls BACK: the goblin never lunges at a roll end it cannot reach, and its lunge meets the roll', async () => {
  // Before: against a back roll it aimed 5.5 to 5.8 m away (a roll back from 3 m), past what its
  // dash and blade can reach (REACH, 4.85 m), and every such lunge stumbled into the player's
  // answer; a roll into the clearing's rim (which slides a body along it) it aimed at the wall.
  const lunges = [];
  for (const seed of [1, 2]) await habitDuel({ opener: 'light', answer: 'back' }, { seed, onGame: (g, gob) => rollLunges(g, gob, lunges) });
  assert.ok(lunges.length >= 30, `it meets the habit's rolls (${lunges.length} lunges)`);
  const far = lunges.filter((l) => Math.hypot(l.aim.x - l.from.x, l.aim.z - l.from.z) > REACH + 1e-6);
  assert.equal(far.length, 0, `no lunge aimed beyond its reach (${far.length} of ${lunges.length}: ${far.slice(0, 3).map((l) => Math.hypot(l.aim.x - l.from.x, l.aim.z - l.from.z).toFixed(2)).join(', ')} m)`);
  const fair = lunges.filter((l) => !l.whiff);
  const landed = mean(fair.map((l) => (l.hit ? 1 : 0)));
  assert.ok(landed >= 0.45, `most of its lunges where a back roll ends find the player (${landed.toFixed(2)} of ${fair.length})`);
});

test('a player who always rolls back loses more over time, like the one who always rolls left (DESIGN §7.3)', async () => {
  // Before: the back-roll habit (light opener, roll back) won 0.56 of rounds 7-12 over 8 seeds,
  // the left-roll habit 0.10: a habit the goblin had counted, and named, that it could not answer.
  const byRound = Array.from({ length: 12 }, () => []);
  for (let seed = 1; seed <= 8; seed++) {
    const { wins } = await habitDuel({ opener: 'light', answer: 'back' }, { seed });
    wins.forEach((w, i) => byRound[i].push(w));
  }
  const early = mean(byRound.slice(0, 3).flat());
  const late = mean(byRound.slice(6).flat());
  assert.ok(early >= 0.6, `it wins its first rounds (${early.toFixed(2)})`);
  assert.ok(late <= 0.4, `and loses most later ones (rounds 7-12: ${late.toFixed(2)})`);
  assert.ok(late <= early - 0.3, `it loses more over time (${early.toFixed(2)} -> ${late.toFixed(2)})`);
});
