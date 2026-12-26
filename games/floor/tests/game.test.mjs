import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, RULES, VOTE_AT } from '../src/game.js';
import { FIELDS, ITEM_FIELDS } from '../src/facts.js';
import { many } from './robots.mjs';

const start = (seed = 3, body = 0) => {
  const g = new Game({ seed });
  g.enter(body);
  g.t = g.nightLen;
  g.update(0.1); // morning of day 1
  return g;
};
const asked = (g, field, asker = 1) => (g.q = { type: 'fact', field, fact: g.me.facts[field], asker, hints: [], text: '?' });

test('a true answer lowers suspicion, a vague one raises it more each time, a wrong one raises it a lot and is remembered', () => {
  const g = start();
  g.susp[1][0] = 20;
  asked(g, 'town'); assert.equal(g.answer(g.me.facts.town.s).v, 'true'); assert.equal(g.susp[1][0], 20 + RULES.true);
  asked(g, 'job'); const a = g.answer('this and that').d;
  asked(g, 'job'); const b = g.answer('this and that').d;
  assert.ok(a > 0 && b > a);
  asked(g, 'pet'); const w = g.answer('Samantha').d;
  assert.ok(w > b);
  assert.ok(g.known(0).includes('pet'), 'the truth goes into the notebook');
  assert.match(g.mem[1][0], /Samantha/);
});
test('a right answer stays right whatever an AI says; an AI may only help an unclear one', () => {
  const g = start();
  asked(g, 'town'); assert.equal(g.answer(g.me.facts.town.s, 'wrong').v, 'true');
  asked(g, 'town'); assert.equal(g.answer('that place with the smell I told you about', 'true').v, 'true');
});
test('the hints are what was found, and nothing else', () => {
  const g = start();
  assert.deepEqual(g.hints({ type: 'fact', field: 'town' }), []);
  g.learn(0, ITEM_FIELDS.photo);
  assert.deepEqual(g.hints({ type: 'fact', field: 'town' }), [g.me.facts.town.t]);
  assert.equal(new Set(Object.values(ITEM_FIELDS).flat()).size, FIELDS.length);
});
test('they accuse only with a majority; a true last answer saves, any other ends it', () => {
  for (const [say, over] of [[(g) => g.q.fact.s, false], [() => 'I do not know', true]]) {
    const g = start();
    for (const i of g.others) g.susp[i][0] = 5;
    g.susp[1][0] = g.susp[2][0] = VOTE_AT + 20;
    g.startMeeting(); g.blame(null);
    assert.equal(g.meeting.accused, null, 'two of four are not enough');
    g.meeting.step = 'talk'; g.susp[3][0] = VOTE_AT + 20; g.blame(null);
    assert.equal(g.meeting.accused, 0);
    g.closeMeeting(); assert.ok(g.q.final);
    g.answer(say(g)); g.afterFinal();
    assert.equal(g.phase === 'over', over);
  }
});
test('a body can be left only after three days; the last one left wins', () => {
  const g = start();
  g.phase = 'night'; g.bodyDays = 2; assert.equal(g.leaveBody(), false);
  g.bodyDays = 3; assert.equal(g.leaveBody(), true); assert.equal(g.phase, 'enter');
  g.alive = [2]; g.enter(2); assert.equal(g.won, true);
});
test('a saved day goes on as it was', () => {
  const g = new Game({ seed: 9 });
  let save = null;
  g.on((t) => { if (t === 'save') save = JSON.parse(JSON.stringify(g.toJSON())); });
  g.enter(1); g.learn(1, ['town']); g.t = g.nightLen; g.update(0.1);
  const h = new Game({ save });
  assert.deepEqual([h.day, h.body, h.phase, h.known(1), h.people.map((p) => p.name)], [1, 1, 'morning', ['town'], g.people.map((p) => p.name)]);
  assert.deepEqual(h.susp, g.susp);
});
test('robots: without searching you are caught, with notes you can win, and no game gets stuck', () => {
  const s = many('silent', 6);
  const g = many('guesser', 6);
  const n = many('searcher', 6);
  assert.equal(s.won + g.won, 0);
  assert.ok(n.won >= 5, `searcher won ${n.won}`);
  assert.equal(s.stuck + g.stuck + n.stuck, 0);
});
