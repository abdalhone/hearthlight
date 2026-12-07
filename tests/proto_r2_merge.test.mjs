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
