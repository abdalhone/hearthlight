// The god game, fix round 5 (DESIGN §59): what a mind is told, orders at the stones, the village
// building by itself, raids fought to the end, and nothing of the AI on the screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { village } from '../scripts/r18_step9_sim.mjs';
import { speak, orderIn } from '../src/god/talk.js';
import { whoIs, whereIs, theVoice, saidSoFar } from '../src/god/brief.js';
import { BUILD_WORDS, HOUSE_EVERY } from '../src/god/building.js';
import { LEAVE_WORDS } from '../src/god/calls.js';
import { RAID_EDGE, HUNTER_EDGE } from '../src/god/great.js';
import { shareWorth } from '../src/god/prowess.js';
import { SEARCH_FIND } from '../src/god/warnings.js';
import { VillageLife } from '../src/ai/village_life/village_life.js';
import { takePathBudget, resetPathBudget } from '../src/entities/npc_walker.js';

const SRC = new URL('../src/', import.meta.url);
const read = (p) => readFileSync(new URL(p, SRC), 'utf8');

function atStones(g, id, { faith = 70, stance = 'follower' } = {}) {
  const e = g.entities.get(id);
  Object.assign(g.god.faith.of(id), { faith, stance });
  e.x = g.god.shrine.x + 12;
  e.y = g.god.shrine.y + 10;
  e.state = 'idle';
  return e;
}
function strong(g) {
  g.god.levels.setLevel(5);
  g.god.recountPool();
}
function mind(g, answer = { say: 'Aye.', thought: 'So.', faith_change: 0, decision: 'none' }) {
  const calls = [];
  g.brain = g.brain || {};
  g.brain.providers = { current: () => ({ id: 'api', complete: async (a) => (calls.push(a), answer) }) };
  return calls;
}

test('§59.7: a mind is told who they are, where they stand, what the voice is, and what was said before', async () => {
  const g = village();
  strong(g);
  const e = atStones(g, 'tobias');
  assert.ok(g.god.give(e, 'lightning', 25).ok);
  const calls = mind(g);
  await speak(g, e, 'What do you know of me?');
  await speak(g, e, 'And the harvest?');
  const words = calls.filter((c) => /speaking with it now/.test(c.rules));
  assert.equal(words.length, 2);
  const { rules, task } = words[1];
  assert.match(rules, /You are Tobias Reed, \d+ years old, farmer/);
  assert.match(rules, /You need: .* You want: /);
  assert.match(rules, /the ruined temple in the deep Whisperwood/);
  assert.match(rules, /It has put its power in you: lightning/);
  assert.match(rules, /do not ask again who it is/);
  assert.match(task, /Voice: What do you know of me\?\nYou: Aye\./, 'the talk so far, in order');
  assert.match(task, /Now the voice says: "And the harvest\?"/);
  assert.equal((task.match(/And the harvest\?/g) || []).length, 1, 'the newest words once');
});

test('§59.7: the same person away from the stones is not told they stand at them; a brief never breaks on nobody', () => {
  const g = village();
  const e = g.entities.get('elda');
  assert.match(whereIs(g.god, e), /away from the old stones/);
  assert.match(theVoice(g.god, e), /It has given you no power/);
  assert.match(whoIs(g.god, e), /Elda/);
  assert.equal(whoIs(g.god, null), '');
  assert.equal(saidSoFar(g.god, 'elda'), '');
});

test('§59.8: "go and tell people about me" is an order: yes, then they go and do it, then they report', async () => {
  const g = village();
  const e = atStones(g, 'tobias');
  const calls = mind(g);
  const r = await speak(g, e, 'Go and tell people about me.');
  assert.deepEqual(r.order, { kind: 'spread', ok: true });
  assert.match(calls.at(-1).task, /you go to do it as soon as you have answered/);
  const S = g.god.spread;
  assert.ok(S.of('tobias'));
  // Someone to tell, near by.
  const h = g.entities.get('hess');
  h.x = e.x + 200;
  h.y = e.y;
  h.state = 'idle';
  S.update(1);
  const en = S.entryFor(e);
  assert.match(en.vl, /^god-spread-/);
  assert.equal(en.chase, g.entities.get(S.of('tobias').cur), 'straight to them');
  const before = g.god.faith.of('hess').faith;
  S.told(e, h, 'faith_up');
  assert.ok(g.god.faith.peek('hess').faith > before, 'believed');
  for (const id of ['elda', 'wenna']) S.told(e, g.entities.get(id), null);
  S.update(1);
  assert.equal(S.of('tobias'), null, 'done');
  assert.match(g.god.talks.at(-1).text, /I told 3 of them/, 'the report comes after the deed');
  // A save keeps an errand.
  S.ask(e);
  const kept = JSON.parse(JSON.stringify(S.serialize()));
  S.deserialize(kept);
  assert.ok(S.of('tobias'));
});

test('§59.8: only an order is an order; a doubter and Lyra say no; the words that let someone go', () => {
  const g = village();
  const e = atStones(g, 'tobias');
  for (const t of ["Don't tell anyone about me", 'What do people tell about me?', 'Tell me about your farm', 'Tell me what people say of me', 'What people live here?', 'I like your house', 'Make yourself at home', 'Tell them to come here', 'Did they build a house?']) assert.equal(orderIn(g.god, e, t), null, t);
  for (const t of ['Go and tell people about me', 'Spread the word', 'tell everyone what I did', 'Preach my name to the village', 'Can you tell people about me?', 'Go to the village and talk to everyone about me', 'go tell everyone']) assert.equal(orderIn(g.god, e, t)?.kind, 'spread', t);
  Object.assign(g.god.faith.of('tobias'), { faith: 10, stance: 'unaware' });
  assert.equal(orderIn(g.god, e, 'Go and tell people about me').ok, false);
  const L = g.entities.get('lyra');
  if (L) assert.equal(orderIn(g.god, L, 'Go and tell people about me').ok, false);
  for (const t of ['You may go', 'Go home', 'You can leave now']) assert.ok(LEAVE_WORDS.test(t), t);
  assert.ok(!LEAVE_WORDS.test('Where did you go yesterday?'));
});

test('§59.6: the village raises a house of its own accord, one at a time, and one when the god asks', () => {
  const g = village();
  const B = g.god.building;
  g.clock.day = 2;
  const P = B.villageBuilds();
  assert.ok(P, 'a first house');
  assert.equal(P.kind, 'house');
  assert.equal(P.payer, 'moot');
  assert.equal(B.villageBuilds(), null, 'one at a time');
  P.state = 'done';
  assert.equal(B.villageBuilds(), null, `not again for ${HOUSE_EVERY} days`);
  g.clock.day = 2 + HOUSE_EVERY;
  const e = atStones(g, 'tobias');
  assert.ok(BUILD_WORDS.test('Build a house for them'));
  for (const t of ['Can you build a house for them?', 'Grow them a new home', 'Raise my stones again', 'make a statue of me']) assert.equal(orderIn(g.god, e, t)?.kind, 'build', t);
  const o = orderIn(g.god, e, 'Build a house for them');
  assert.equal(o.kind, 'build');
  assert.equal(o.ok, true);
  o.go();
  const mine = B.active().find((x) => x.kind === 'house');
  assert.ok(mine, 'asked for at the stones, begun');
  assert.ok(mine.builders.includes('tobias'), 'the one asked works on it');
  assert.equal(orderIn(g.god, e, 'Build another house').ok, false, 'one at a time, said plainly');
});

test('§59.2: defenders hold the square until the raid is on them, then every one of them goes for a raider, to the last', () => {
  const g = village();
  strong(g);
  const R = g.god.raids;
  for (const id of ['bram', 'tobias']) {
    Object.assign(g.god.faith.of(id), { faith: 85, stance: 'follower' });
    const e = g.entities.get(id);
    e.state = 'idle';
    assert.ok(g.god.give(e, id === 'bram' ? 'lightning' : 'fire', 50).ok);
  }
  assert.ok(R.warnGreat('varek', { n: 4 }).ok);
  for (const id of ['bram', 'tobias', 'rowan', 'wys', 'hess']) assert.equal(R.sides[id]?.side, 'stand', `${id} stands`);
  const bram = g.entities.get('bram');
  assert.equal(R.entryFor(bram).vl, 'god-raid-muster');
  R.startGreat();
  assert.equal(R.great.raiders.length, 4);
  assert.equal(R.met(), false, 'still at the edge of the village');
  assert.equal(R.entryFor(bram).vl, 'god-raid-muster', 'together in the square');
  const [a, ...rest] = R.great.raiders;
  a.x = R.great.center.x + 60;
  a.y = R.great.center.y;
  assert.equal(R.met(), true);
  const en = R.entryFor(bram);
  assert.equal(en.chase, R.targetFor(bram));
  // One down: on to the next, wherever it is, until none is left.
  for (const c of [a, ...rest]) {
    const t = R.targetFor(bram);
    assert.ok(t && !t.dead, 'someone still to fight');
    c.dead = true;
    c.hp = 0;
  }
  assert.equal(R.targetFor(bram), null, 'the whole raid');
  // What a gift is worth against a raider.
  const G = g.god.great;
  const foe = { raider: true };
  assert.ok(Math.abs(G.powerMul(bram, foe) - (1 + RAID_EDGE.deal * shareWorth(50))) < 1e-9);
  assert.ok(G.powerMul(foe, bram) < 0.6);
  assert.equal(G.powerMul(foe, g.entities.get('elda')), 1);
});

test('§59.3: a great one\'s ground is known, and nobody\'s ordinary day leads onto it', () => {
  const g = village();
  const z = g.god.great.zones.mother_of_slimes;
  assert.ok(z);
  assert.equal(g.god.great.groundAt(z.x, z.y), 'mother_of_slimes');
  assert.equal(g.god.great.groundAt(80 * 16, 60 * 16), null, 'the square is nobody\'s ground');
  assert.ok(g.god.great.avoidFor(g.entities.get('tobias'))?.length, 'a walker keeps out of it');
});

test('§59.1: every step of the world has its own allowance of path searches (x4 shares one game.time)', () => {
  resetPathBudget();
  const g = { time: 5, clock: { t: 100 } };
  let n = 0;
  while (takePathBudget(g)) n++;
  assert.ok(n >= 1);
  assert.equal(takePathBudget(g), false);
  g.clock.t += 1 / 60;
  assert.equal(takePathBudget(g), true, 'the next step of the same frame');
});

test('§59.9: nothing of the AI on the god\'s screens; the size setting reaches them; other people\'s talk is not on a card', () => {
  for (const f of readdirSync(new URL('god/', SRC)).filter((x) => /^view\d*\.js$/.test(x))) {
    const s = read(`god/${f}`).split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n').replace(/\/\/ .*$/gm, '');
    assert.doesNotMatch(s, /Listening…|whoAnswered|tryWords|mind_try|Gemma|Gemini|Claude answered|\(Claude\)/, f);
  }
  assert.doesNotMatch(read('god/ask.js'), /toast\?\.\(/, 'no notice of a try');
  assert.match(read('styles.css'), /\.ui-zoomed > \.god-ui > :not\(\.god-sel\)/);
  assert.doesNotMatch(read('god/view11.js'), /Lately talked with|Talking now with/);
  assert.match(read('god/view.js'), /fold\('more', `More about/);
});

test('§59.1: the hunter is a match for the beasts of the wood, not for a great one', () => {
  const g = village();
  const G = g.god.great;
  const hess = g.entities.get('hess');
  assert.equal(G.powerMul(hess, { species: 'wolf' }), HUNTER_EDGE.deal);
  assert.equal(G.powerMul({ species: 'wolf' }, hess), HUNTER_EDGE.take);
  assert.equal(G.powerMul({ species: 'wolf' }, g.entities.get('elda')), 1);
});

test('§59.10: there is one sheet: the second seeker was shown it, and one search in eight turns it up', () => {
  const g = village();
  const said = [];
  g.ui.toast = (t) => said.push(t);
  assert.ok(SEARCH_FIND < 0.2);
  g.god.warnings.find(g.entities.get('aveline'), 'priest_notes', 'a search');
  g.god.warnings.find(g.entities.get('petra'), 'priest_notes', 'a search');
  assert.equal(said.filter((t) => /under a loose flag/.test(t)).length, 1);
  assert.ok(said.some((t) => /Petra was shown a dead priest's notes, which Aveline found/.test(t)), said.join(' | '));
});

test('§59.1, §59.3: nobody alive is "missing", and no errand or search leads onto a great one\'s ground', () => {
  const g = village();
  const life = new VillageLife(g);
  const hess = g.entities.get('hess');
  assert.equal(life.awayOnPurpose('hess'), true);
  hess.downed = true;
  assert.equal(life.awayOnPurpose('hess'), false, 'the fallen are looked for');
  hess.downed = false;
  assert.equal(life.startSearch('hess', 'rowan'), null);
  assert.equal(life.heldGround('stonecut_quarry'), true);
  assert.equal(life.heldGround('town_square'), false);
  g.god.active = false;
  assert.equal(life.heldGround('stonecut_quarry'), false, 'the stranger\'s game is as it was');
});

// ---------------------------------------------------------------- §60: a full vessel you can really enter

const EIGHT = ['varek', 'greyjaw', 'mother_of_slimes', 'lakes_hum', 'bone_warden', 'hollow_stag', 'storm_echo', 'iron_shepherd'];
function champion(g, id, f = {}) {
  strong(g);
  const e = atStones(g, id, { faith: 96 });
  Object.assign(g.god.faith.of(id), { fear: 0, ...f });
  g.god.hunts.vessels.set(id, { kills: EIGHT.slice(), souls: [] });
  return e;
}

test('§60: someone of full belief never plots against the god, and drops a plan already made', () => {
  const g = village();
  const e = champion(g, 'hess');
  assert.ok(g.god.give(e, 'lightning', 50).ok);
  const B = g.god.betrayal;
  Object.assign(g.god.faith.of('hess'), { faith: 70 });
  assert.equal(B.eligible(e), true, 'strong and ambitious, not wholly the god\'s');
  B.form(e, 'I want more.', 'offline');
  assert.ok(g.god.possession.judge(e).causes.includes('plot'));
  Object.assign(g.god.faith.of('hess'), { faith: 96, fear: 0, stance: 'follower' });
  assert.equal(B.eligible(e), false);
  g.clock.day++;
  B.morning();
  assert.deepEqual(g.god.possession.judge(e), { ok: true, causes: [] });
});

test('§60: someone who chose to stay is not asked again every morning until they betray', async () => {
  let asked = 0;
  const g = village();
  const e = champion(g, 'hess', { faith: 80 });
  g.god.give(e, 'lightning', 50); // which adds faith of its own
  Object.assign(g.god.faith.of('hess'), { faith: 75, fear: 0 });
  assert.equal(g.god.betrayal.eligible(e), true);
  g.brain.providers.current = () => ({ id: 'api', complete: async (a) => (/betray|share of itself/.test(String(a.task)) && asked++, { choice: 'stay', thought: 'No.' }) });
  for (let d = 0; d < 4; d++) {
    g.clock.day++;
    g.god.betrayal.morning();
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.equal(asked, 1);
});

test('§60: a charm can be taken off at the stones, and stays off; a frightened one keeps it; a save remembers', async () => {
  const g = village();
  const P = g.god.possession;
  const id = g.god.people().map((e) => e.id).find((x) => x !== 'lyra' && (g.god.warnings.people[x] = { priest_notes: 'found' }) && P.sharp(x));
  assert.ok(id, 'a curious one who knows a warning');
  const e = champion(g, id);
  assert.deepEqual(P.judge(e).causes, ['ward']);
  g.god.faith.of(id).fear = 40;
  assert.equal(orderIn(g.god, e, 'Take off your charm').ok, false);
  g.god.faith.of(id).fear = 0;
  mind(g);
  const r = await speak(g, e, 'Take off your charm.');
  assert.deepEqual(r.order, { kind: 'bare', ok: true });
  assert.deepEqual(P.judge(e), { ok: true, causes: [] });
  const kept = JSON.parse(JSON.stringify(P.serialize()));
  P.bared = {};
  P.deserialize(kept);
  assert.equal(P.sharp(id), false);
  assert.equal(orderIn(g.god, e, 'Take off your charm'), null, 'nothing left to take off');
});
