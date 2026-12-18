// The god game, step 8 (DESIGN §50): jobs and the economy. Each trade's working day runs by
// rules as a chain of steps; each failure has a real cause in the world and stops the chain;
// the person thinks (offline rules, or a stand-in Claude choosing among the same options) on
// failures and at decision points; prices move with supply and demand; purses, rent and food;
// ripples between trades; the god's acts, raids and Greyjaw touch it; children never work
// dangerous work; saves from steps 1–7 load and gain jobs and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { MORE_PROFILES } from '../src/entities/npc_data_more.js';
import { God } from '../src/god/god.js';
import { TRADES, GOODS, OPTIONS, SAFE_APPRENTICE } from '../src/god/economy_data.js';
import { CALLS_PER_DAY } from '../src/god/economy.js';
import { isMinor } from '../src/core/people.js';
import { COMPANION_ID } from '../src/core/constants.js';

const PROFILES = [...NPC_PROFILES, ...MORE_PROFILES];

function world({ provider = null, hour = 5 } = {}) {
  const g = makeGame({ hour, fresh: true }); // fix round 3: its own trees (a felled stand is real now)
  g.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => provider } };
  g.ui = { toast() {} };
  g.village = { rumors: { list: [] }, addRumor: () => null };
  g.god = new God(g);
  for (const p of PROFILES) {
    if (g.entities.get(p.id)) continue;
    const e = g.entities.add(new NPC(g, p, { x: 80 * 16, y: 62 * 16 }));
    e.state = 'idle';
  }
  g.god.begin({ loaded: false });
  g.god.households.rand = () => 0.5;
  g.god.economy.forcePack = -1; // no pack unless a test asks
  g.god.economy.packOut = function (day = this.today) {
    return this.forcePack === day;
  };
  return g;
}

// Run the clock from one hour to another (the economy and the houses tick).
function hours(g, from, to, step = 0.25) {
  const E = g.god.economy;
  const H = g.god.households;
  for (let h = from; h <= to + 1e-9; h += step) {
    g.clock.hour = h;
    E.update(0.6);
    H.update(1.1);
  }
}
function nextDay(g) {
  g.clock.day++;
  g.clock.hour = 5.5;
  hours(g, 5.5, 5.75);
}
function stub(answer) {
  const calls = [];
  return { calls, complete: async (req) => {
    calls.push(req);
    return typeof answer === 'function' ? answer(req) : answer;
  } };
}
const flush = () => new Promise((r) => setTimeout(r, 5));

test('the woodcutter: placed in the Tolley house; his day runs wake, axe, coppice, cut, carry, sell, home, food', () => {
  const g = world();
  const E = g.god.economy;
  const H = g.god.households;
  const o = g.entities.get('oswin');
  assert.ok(o, 'Oswin walks in the god game');
  assert.equal(H.of('oswin').id, 'tolley');
  assert.equal(H.of('oswin').house, 'tolley_house');
  nextDay(g);
  const seen = [];
  for (let h = 5.75; h <= 17; h += 0.25) {
    hours(g, h, h);
    const j = E.jobOf('oswin');
    const k = j.steps[Math.min(j.i, j.steps.length - 1)]?.k;
    if (seen[seen.length - 1] !== k) seen.push(k);
    if (h === 9) {
      const en = E.entryFor(o, { activity: 'work', at: 'whisperwood' }, 9);
      assert.equal(en.at, 'whisperwood');
      assert.ok(en.spot && Math.hypot(en.spot.x / 16 - 72, en.spot.y / 16 - 36) < 9, 'at the near coppice (fix round 3: beside a real tree of the stand)');
      assert.match(en.doing, /cutting wood at the near coppice/);
    }
  }
  for (const k of ['wake', 'tool', 'walk', 'work', 'carry', 'sell', 'home', 'food']) assert.ok(seen.includes(k), `${k} in ${seen}`);
  const j = E.jobOf('oswin');
  assert.equal(j.state, 'done');
  assert.ok(j.sold?.n > 0 && j.sold.to === 'garrick', 'sold wood to Garrick');
  assert.ok(j.earned > 0, 'coin brought home');
});

test('every trade runs its chain by rules on a quiet day, and none of them is a child or Lyra', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 21);
  for (const id of Object.keys(TRADES)) {
    const j = E.jobOf(id);
    assert.ok(j, id);
    assert.ok(['done', 'stopped'].includes(j.state), `${id}: ${j.state} ${j.fail?.cause}`);
    const e = g.entities.get(id);
    assert.ok(!isMinor(g, e), `${id} is grown`);
  }
  const done = Object.keys(TRADES).filter((id) => E.jobOf(id).state === 'done' && !E.jobOf(id).fail);
  assert.ok(done.length >= 13, `most trades have a good day: ${done}`);
  assert.equal(E.jobOf(COMPANION_ID), null);
  for (const id of ['pip', 'tansy']) assert.equal(E.jobOf(id), null);
  assert.ok(E.jobOf('rowan').earned > 0, 'the watch is paid by the Moot');
});

test('a tree run out stops the chain; he thinks: find out why (at the Kettle), then go farther', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 6.25); // fix round 3: the day planned at the near coppice (it had trees at dawn)
  E.hooks.trees('near_coppice', 0, 'the Holloways cut it for barrel staves');
  hours(g, 6.5, 8.25);
  const j = E.jobOf('oswin');
  assert.equal(j.fail.cause, 'no_trees');
  assert.equal(j.thought.choice, 'find out why');
  assert.equal(j.thought.by, 'offline');
  assert.ok(j.steps.some((s) => s.k === 'ask' && /barrel staves/.test(s.learn.text)));
  hours(g, 8.5, 17);
  assert.ok(j.steps.some((s) => s.k === 'work' && s.place === 'far_coppice'), 'went farther');
  assert.ok(j.sold?.n > 0, 'and sold the far wood');
  assert.match(E.memOf('oswin').known.no_trees.text, /cut out/);
  // The next day (fix round 3: the near stand is stumps, growing back) he plans the far stand at once.
  nextDay(g);
  hours(g, 5.75, 8.25);
  assert.equal(E.places.near_coppice.n, 0, 'the near coppice is still stumps');
  assert.ok(E.jobOf('oswin').steps.some((s) => s.k === 'work' && s.place === 'far_coppice'), 'straight to the far coppice');
  assert.equal(E.jobOf('oswin').fail, null);
});

test('each failure cause is real and stops the chain', () => {
  // The axe lent.
  let g = world();
  let E = g.god.economy;
  nextDay(g);
  E.hooks.lend('tolley', 'the felling axe', 'hobb');
  hours(g, 5.75, 6.75);
  assert.equal(E.jobOf('oswin').fail.cause, 'no_tool');
  assert.ok(['borrow one', 'get it back'].includes(E.jobOf('oswin').thought.choice));
  hours(g, 7, 17);
  assert.ok(E.jobOf('oswin').sold, 'with a borrowed or fetched axe he still works');
  // The buyer away: sells to someone else.
  g = world();
  E = g.god.economy;
  nextDay(g);
  E.hooks.away('garrick', 'gone to Saltmere with the cart', 1);
  hours(g, 5.75, 17);
  const j = E.jobOf('sabeth'); // only Garrick buys cloth
  assert.equal(j.fail.cause, 'buyer_away');
  assert.ok(['find out why', 'hold the goods'].includes(j.thought.choice));
  assert.equal(E.jobOf('oswin').sold.to, 'elda', 'the woodcutter sold to the Kettle instead');
  // Rain stops outdoor work.
  g = world();
  E = g.god.economy;
  nextDay(g);
  g.clock.weather = { type: 'rain', intensity: 1 };
  hours(g, 5.75, 8.25);
  assert.equal(E.jobOf('tobias').fail.cause, 'weather');
  assert.equal(E.jobOf('bram').fail, null, 'the forge is indoors');
  // No charcoal for the forge (no wood in the village).
  g = world();
  E = g.god.economy;
  nextDay(g);
  E.hooks.stock('wood', 0);
  E.kettle.wood = 0;
  hours(g, 5.75, 7.75);
  assert.equal(E.jobOf('bram').fail.cause, 'no_input');
  assert.match(E.jobOf('bram').fail.text, /charcoal/);
  // The price fell.
  g = world();
  E = g.god.economy;
  nextDay(g);
  E.hooks.stock('cloth', 200);
  hours(g, 5.75, 13.25);
  assert.equal(E.jobOf('sabeth').fail.cause, 'price_fell');
  // A raid closes the road beyond the bell-reach.
  g = world();
  E = g.god.economy;
  nextDay(g);
  g.god.raids.great = { phase: 'fight', land: 'varek' };
  hours(g, 5.75, 7.25);
  assert.equal(E.jobOf('hess').fail.cause, 'road_closed');
  assert.equal(E.jobOf('oswin').fail, null, 'the near coppice is inside the ward');
  // Greyjaw's pack in the far wood.
  g = world();
  E = g.god.economy;
  nextDay(g);
  E.forcePack = g.clock.day;
  hours(g, 5.75, 7.25);
  assert.equal(E.jobOf('hess').fail.cause, 'pack');
  // The Moot's chest empty.
  g = world();
  E = g.god.economy;
  nextDay(g);
  E.moot.coin = 0;
  hours(g, 5.75, 13.25);
  assert.equal(E.jobOf('rowan').fail.cause, 'no_wage');
  assert.equal(E.jobOf('rowan').thought.choice, 'work anyway');
});

test('a stand-in Claude chooses among the options; an off-list answer is never obeyed; the budget counts', async () => {
  const p = stub((req) => {
    if (/Oswin/.test(req.task)) return { choice: 'sell something else', thought: 'No trees. Mushrooms, then.', say: 'Mushrooms it is.' };
    return { choice: 'burn the shop down', thought: 'x', say: 'x' };
  });
  const g = world({ provider: p });
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 6.25); // fix round 3: the day planned at the near coppice (it had trees at dawn)
  E.hooks.trees('near_coppice', 0);
  hours(g, 6.5, 8.25);
  const j = E.jobOf('oswin');
  assert.equal(j.state, 'thinking');
  assert.ok(j.pending);
  await flush();
  assert.ok(p.calls.length >= 1);
  assert.match(p.calls[0].task, /Choose one: "find out why", "go farther", "sell something else", "wait"/);
  await flush();
  assert.equal(j.thought.choice, 'sell something else');
  assert.equal(j.thought.by, 'claude');
  assert.equal(E.calls, p.calls.length);
  assert.ok(g.god.minds.calls >= E.calls, 'through the minds’ budget');
  hours(g, 8.5, 17);
  assert.equal(j.sold?.good, 'food', 'sold mushrooms and nuts');
  // An off-list answer: the offline choice stands.
  nextDay(g);
  E.hooks.away('garrick', 'away', 1);
  hours(g, 5.75, 13.5);
  await flush();
  const s = E.jobOf('sabeth');
  assert.ok(OPTIONS.buyer_away.includes(s.thought.choice));
  assert.equal(s.thought.by, 'offline');
});

test('no provider or no budget: offline; at most CALLS_PER_DAY calls a day', async () => {
  const p = stub({ choice: 'wait', thought: 'Tomorrow.', say: 'Tomorrow.' });
  const g = world({ provider: p });
  const E = g.god.economy;
  nextDay(g);
  g.god.minds.budgetLeft = () => 99;
  E.callsByDay[g.clock.day] = CALLS_PER_DAY;
  hours(g, 5.75, 6.25); // fix round 3: the day planned at the near coppice (it had trees at dawn)
  E.hooks.trees('near_coppice', 0);
  hours(g, 6.5, 8.25);
  assert.equal(p.calls.length, 0);
  assert.equal(E.jobOf('oswin').thought.by, 'offline');
});

test('saved while a thought is in flight: decided offline on load', async () => {
  const p = { complete: () => new Promise(() => {}) };
  const g = world({ provider: p });
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 6.25); // fix round 3: the day planned at the near coppice (it had trees at dawn)
  E.hooks.trees('near_coppice', 0);
  hours(g, 6.5, 8.25);
  assert.ok(E.jobOf('oswin').pending);
  const save = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  g2.clock.day = g.clock.day;
  g2.clock.hour = 8.25;
  g2.god.deserialize(save);
  const j = g2.god.economy.jobOf('oswin');
  assert.equal(j.pending, null);
  assert.equal(j.thought.choice, 'find out why');
  assert.equal(j.state, 'working');
});

test('prices move with supply and demand; a dear price is a decision (work longer)', () => {
  const g = world();
  const E = g.god.economy;
  const base = E.price('wood');
  E.hooks.stock('wood', 200);
  assert.ok(E.price('wood') < base * 0.7, 'too much wood: cheap');
  E.hooks.stock('wood', 5);
  assert.ok(E.price('wood') > base * 1.5, 'little wood: dear');
  nextDay(g);
  const j = E.jobOf('oswin');
  assert.equal(j.fail?.cause, 'dear');
  assert.ok(['work longer', 'as usual'].includes(j.thought.choice));
  assert.equal(j.state, 'working', 'a decision does not stop the day');
  assert.ok(E.trend('wood').dir === 'up');
});

test('purses, rent and food: the rent day pays the landlord and the Moot; a short purse is a decision (a debt)', () => {
  const g = world();
  const E = g.god.economy;
  const H = g.god.households;
  while ((g.clock.day + 1) % 7 !== 0) g.clock.day++;
  nextDay(g);
  const hale = H.get('hale');
  const tolley = H.get('tolley');
  tolley.store.coin = 2;
  const was = hale.store.coin;
  const owedBefore = H.threads.list.filter((t) => t.kind === 'debt' && t.a === 'oswin').length;
  hours(g, 5.75, 17);
  const j = E.jobOf('oswin');
  const th = E.thoughts.find((t) => t.id === 'oswin' && t.cause === 'rent');
  assert.ok(th, 'he thought about the rent');
  assert.ok(['take on a debt', 'sell the family’s things', 'ask for time'].includes(th.choice));
  if (th.choice === 'take on a debt') assert.ok(H.threads.list.filter((t) => t.kind === 'debt' && t.a === 'oswin').length > owedBefore);
  assert.ok(hale.store.coin !== was, 'Hale’s purse moved (rent or wood)');
  assert.ok(H.foodDays(tolley) >= 3, 'food for the family');
  void j;
});

test('ripples: the woodcutter’s bad week empties the wood, the forge goes cold and the Kettle cooks less', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 21);
  const eldaGood = E.jobOf('elda').sold.n;
  for (let d = 0; d < 6; d++) {
    nextDay(g);
    E.hooks.trees('near_coppice', 0);
    E.hooks.trees('far_coppice', 0);
    E.hooks.stock('wood', Math.min(E.stock.wood, 4));
    hours(g, 5.75, 21);
  }
  assert.ok(E.price('wood') > GOODS.wood.base * 1.5, `wood is dear: ${E.price('wood')}`);
  const bramDays = E.memOf('bram').history.slice(-6);
  assert.ok(bramDays.some((d) => d.cause === 'no_input'), 'the forge had no charcoal');
  assert.ok((E.jobOf('elda').sold?.n || 0) < eldaGood, 'the Kettle cooked less');
});

test('the god’s acts and the great ones: blessed fields, a gift of strength, a raid on the stores, Greyjaw', () => {
  const g = world();
  const E = g.god.economy;
  const f0 = E.places.reed_field.n;
  g.bus.emit('god_sign', { sign: 'bless_fields' });
  assert.ok(E.places.reed_field.n > f0);
  nextDay(g);
  E.hooks.trees('near_coppice', 6); // fix round 3: six real trees standing at the near coppice both days
  hours(g, 5.75, 13);
  const plain = E.jobOf('oswin').sold.n;
  g.god.gifts.set('oswin', { power: 'strength', share: 10 });
  nextDay(g);
  E.hooks.trees('near_coppice', 6);
  hours(g, 5.75, 13);
  assert.ok(E.jobOf('oswin').sold.n > plain, 'more wood with strength');
  const fp = E.price('food');
  g.bus.emit('god_raid_took', { land: 'varek', what: 'the Kettle’s stores: bread, ale and a sack of meal' });
  assert.ok(E.price('food') > fp, 'the stores burned: food dears');
});

test('never a child working; an apprentice only to a safe trade', () => {
  const g = world();
  const E = g.god.economy;
  const H = g.god.households;
  for (const id of Object.keys(TRADES)) assert.ok(!isMinor(g, g.entities.get(id)));
  const reed = H.get('reed');
  reed.store.coin = 0;
  reed.store.food = 0;
  reed.lean = 4;
  nextDay(g);
  reed.store.coin = 0;
  reed.store.food = 0;
  reed.lean = 4;
  E.jobs.clear();
  E.jobs.set('tobias', E.plan('tobias'));
  E.decideMorning(E.jobOf('tobias'));
  const th = E.thoughts.find((t) => t.cause === 'apprentice');
  assert.ok(th);
  if (th.choice === 'send the child to learn') {
    const a = E.apprentices.tansy;
    assert.ok(SAFE_APPRENTICE[a.with], 'a safe trade');
    assert.ok(!TRADES.tansy && !E.jobOf('tansy'));
  }
});

test('saves: a round trip; a step 1–7 save gains jobs and prices', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 10);
  E.hooks.stock('wood', 12);
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  g2.clock.day = g.clock.day;
  g2.clock.hour = 10;
  g2.god.deserialize(d);
  assert.equal(g2.god.economy.stock.wood, 12);
  assert.equal(g2.god.economy.jobOf('oswin').i, E.jobOf('oswin').i);
  // An old save: no economy key.
  delete d.economy;
  const g3 = world();
  g3.god.deserialize(d);
  g3.god.economy.jobs.clear();
  g3.god.economy.afterBegin();
  assert.ok(g3.god.economy.jobOf('oswin'));
  assert.equal(g3.god.economy.price('wood'), GOODS.wood.base);
  assert.ok(g3.entities.get('oswin'));
});

test('the Tolleys’ door is open to Oswin in the god game, so he can walk out to the coppice', () => {
  const g = world();
  const door = g.objects.get('door_tolley_house');
  assert.ok(door);
  assert.equal(door.state.locked, false);
});

// ---------------------------------------------------------------- the tester's findings

// His look is built in the browser (the browser check reads the atlas); here, his bed.
test('tester 9: Oswin has his own bed, and sleeps in it', () => {
  const g = world();
  const o = g.entities.get('oswin');
  assert.equal(o.ownBed()?.id, 'bed_oswin');
  g.clock.hour = 23;
  for (let i = 0; i < 400; i++) o.update(0.1);
  assert.equal(o.state, 'sleep');
});

test('tester 2: held goods go to market with the next sale; food and fish are never held', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  E.memOf('oswin').held.wood = 9;
  hours(g, 5.75, 17);
  assert.equal(E.memOf('oswin').held.wood || 0, 0);
  assert.ok(E.jobOf('oswin').sold.n >= 9, 'today’s wood and the held wood');
  const j = { id: 'corran', carry: { good: 'fish', n: 3 } };
  assert.equal(E.possible(j, 'buyer_away', 'hold the goods', {}), false);
});

test('tester 3: a lent axe is fetched back, never borrowed from the man who holds it', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  E.hooks.lend('tolley', 'the felling axe', 'bram');
  hours(g, 5.75, 17);
  assert.equal(E.jobOf('oswin').thought.choice, 'get it back');
  assert.equal(E.lent['tolley:the felling axe'], undefined, 'the axe is home');
  assert.ok(E.jobOf('oswin').sold);
  nextDay(g);
  hours(g, 5.75, 8);
  assert.equal(E.jobOf('oswin').fail, null);
});

test('tester 4: a day that brought coin home is a good day; decisions never count as failures', () => {
  const g = world();
  const E = g.god.economy;
  for (let d = 0; d < 4; d++) {
    nextDay(g);
    E.hooks.away('garrick', 'away', 1);
    E.kettle.wood = 0; // the Kettle's woodpile has room each day
    hours(g, 5.75, 21);
  }
  const days = E.memOf('oswin').history.slice(-4);
  assert.ok(days.every((x) => x.ok), JSON.stringify(days)); // he sold to the Kettle each day
  assert.ok(!E.thoughts.some((t) => t.id === 'oswin' && t.cause === 'failing'));
});

test('tester 5: a buyer who cannot pay is a failure to think about, not goods for nothing', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 12.75);
  g.god.households.get('hale').store.coin = 3;
  hours(g, 13, 17);
  const s = E.jobOf('sabeth');
  assert.ok(E.thoughts.some((t) => t.id === 'sabeth' && t.cause === 'cant_pay'));
  // Given on credit, the debt is written down; never goods for nothing.
  if (s.sold && s.sold.coin < 1) assert.ok(g.god.households.threads.list.some((t) => t.kind === 'debt' && t.a === 'garrick' && t.b === 'sabeth' && t.owed > 0));
});

test('tester 6: no "buy what there is" with nothing to buy; the Kettle cooks less, not nothing', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  E.hooks.stock('wood', 0);
  E.kettle.wood = 0;
  hours(g, 5.75, 6.25); // fix round 3: the day planned at the near coppice (it had trees at dawn)
  E.hooks.trees('near_coppice', 0);
  hours(g, 6.5, 15);
  assert.ok(!E.thoughts.some((t) => t.id === 'bram' && t.choice === 'buy what there is'));
  assert.ok(E.jobOf('elda').sold?.n > 0, 'cooked with the food and fish there was');
});

test('tester 7: a dead buyer is dead: sellers go to the next living buyer, and his shop’s coin goes to the Moot', () => {
  const g = world();
  const E = g.god.economy;
  const gar = g.entities.get('garrick');
  gar.dead = true;
  nextDay(g);
  const moot = E.moot.coin;
  hours(g, 5.75, 17);
  assert.equal(E.jobOf('oswin').sold?.to, 'elda');
  assert.ok(!E.thoughts.some((t) => /away: not in the village/.test(t.text)));
  assert.ok(E.moot.coin !== moot);
});

test('tester 11 and 12: the Reeve never asks himself; texts are plain (no doubled causes, plurals)', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  assert.equal(E.possible({ id: 'alder' }, 'no_wage', 'ask the Reeve', {}), false);
  E.hooks.stock('herbs', 200);
  hours(g, 5.75, 17);
  const t = E.thoughts.find((x) => x.id === 'mira');
  assert.ok(t);
  assert.match(t.why, /Herbs fetch/);
  assert.doesNotMatch(E.memOf('mira').known.price_fell?.text || 'Herbs are', /Herbs is|too much herbs/);
});

test('tester 14: someone sent away in the middle of the day stops working', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 9);
  E.hooks.away('garrick', 'gone to Saltmere', 1);
  hours(g, 9.25, 10);
  assert.equal(E.jobOf('garrick').state, 'off');
  assert.match(E.summary('garrick').task, /away/);
});

test('an errand of their own (step 5) comes before the trade: the work steps aside', () => {
  const g = world();
  const E = g.god.economy;
  nextDay(g);
  hours(g, 5.75, 8.5);
  g.god.warnings.errandAdd('hess', 'marked_bones', { from: 8, to: 14, why: 'following a deer track' });
  assert.equal(E.entryFor(g.entities.get('hess'), { activity: 'work', at: 'whisperwood' }, 9), null);
  hours(g, 8.75, 9.5);
  assert.equal(E.jobOf('hess').state, 'off');
  assert.match(E.summary('hess').task, /errand of their own/);
});
