// The god game, step 10 (DESIGN §53): the village talking. A conversation chosen for a reason from
// their lives, its turns and its outcome from the topic's list (offline and with a stand-in Claude,
// which never gets an off-list outcome obeyed); each outcome kind changing the world; a betrayer's
// whisper won and refused and reported; a warning spreading by talk; memory referred back to,
// secrets kept and told, lies found out, all in saves (and older saves gaining the state); a
// group at the Kettle; the god's acts talked about within hours; the children rules on every new
// path; Claude calls per day within budget over a fast 10 days, and no offline line twice in a row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { village } from '../scripts/r18_step9_sim.mjs';
import { simulate } from '../scripts/r18_step10_sim.mjs';
import { Rumors } from '../src/ai/social/rumors.js';
import { God } from '../src/god/god.js';
import { DAY_SECONDS } from '../src/core/constants.js';
import { isMinor } from '../src/core/people.js';
import { bondOf, setTag, adjust, confidants } from '../src/god/kin.js';
import { CONVERSE as D } from '../src/god/converse.js';
import { GOD_RUMORS } from '../src/god/gossip.js';

const GOD = new Set(Object.keys(GOD_RUMORS));

const HOUR = DAY_SECONDS / 24;

function stub(answer) {
  const calls = [];
  return { calls, complete: async (req) => {
    calls.push(req);
    return typeof answer === 'function' ? answer(req) : answer;
  } };
}
const flush = () => new Promise((r) => setTimeout(r, 5));

// The village with its real gossip store, at noon.
function world({ provider = null, hour = 12, seed = 1 } = {}) {
  const g = village({ provider, seed });
  const R = new Rumors();
  g.village.rumors = R;
  g.village.addRumor = (kind, o = {}) => R.add({ kind, victim: o.victim, beast: o.beast, heardBy: [...new Set([...(o.witnesses || []), o.victim].filter(Boolean))], saw: o.saw || [], t: g.clock.t, day: g.clock.day, about: 'village' });
  g.clock.hour = hour;
  g.clock.t = DAY_SECONDS * 0.5;
  g.god.levels.setLevel(6); // gifts of every share (steps 2–3 would have raised it)
  g.god.pool = 3000;
  const C = g.god.convo;
  let s = seed * 31 + 7;
  C.rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return g;
}
const E = (g, id) => g.entities.get(id);
const faith = (g, id, f, stance = f >= 60 ? 'follower' : f >= 30 ? 'believer' : 'curious', fear = 0) => {
  const r = g.god.faith.of(id);
  r.faith = f;
  r.stance = stance;
  r.fear = fear;
  return r;
};
const warmBoth = (g, a, b, w) => {
  const cur = bondOf(g.god, a, b)?.warmth || 0;
  adjust(g.god, a, b, { warmth: w - cur });
  const cur2 = bondOf(g.god, b, a)?.warmth || 0;
  adjust(g.god, b, a, { warmth: w - cur2 });
};
const desperate = (g, hid) => Object.assign(g.god.households.get(hid).store, { coin: 0, food: 0.5, firewood: 0, repair: 20 });
const said = (g, conv) => g.god.chatter.queue.filter((q) => q.conv === conv.id).map((q) => q.text);
function drain(g, seconds = 20) {
  const C = g.god.chatter;
  for (let t = 0; t < seconds; t += 0.25) {
    C.t += 0.25;
    C.pump();
  }
}

// ---------------------------------------------------------------- a conversation, for a reason

test('a conversation is chosen for a reason from their lives: the topic, two to six turns, an outcome from the topic\'s list', () => {
  const g = world();
  desperate(g, 'pike');
  warmBoth(g, 'wys', 'bram', 40);
  const wys = E(g, 'wys');
  const bram = E(g, 'bram');
  const rs = g.god.convo.reasons(wys, bram);
  const purse = rs.find((r) => r.topic === 'purse' && r.s === wys);
  assert.ok(purse, `Wys has a reason: his house is ${g.god.households.standing('pike')}`);
  assert.match(purse.facts.stake, /larder|coin|hearth|roof/i, 'what is at stake is the house\'s real need');
  const c = g.god.convo.begin(wys, bram, { topic: 'purse', force: true });
  assert.ok(c && c.topic === 'purse');
  assert.ok(D.TOPIC_OUTCOMES.purse.includes(c.outcome), c.outcome);
  assert.ok(c.allowed.every((o) => D.TOPIC_OUTCOMES.purse.includes(o)));
  assert.ok(c.lines.length >= 2 && c.lines.length <= 6, `${c.lines.length} turns`);
  assert.ok(c.lines.every((l) => l.id === 'wys' || l.id === 'bram'), 'only the two of them speak');
  assert.ok(new Set(c.lines.map((l) => l.id)).size === 2, 'both speak');
  assert.equal(c.by, 'offline');
  assert.match(c.summary, /Wys talked with Bram/);
  // The lines are queued over their heads, in turn, and land in the talk log one at a time.
  assert.ok(said(g, c).length === c.lines.length);
  drain(g);
  const log = g.god.chatter.log.filter((l) => l.conv === c.id);
  assert.equal(log.length, c.lines.length);
  for (let i = 1; i < log.length; i++) assert.ok(log[i].at - log[i - 1].at >= 1.5, 'one line at a time');
});

test('each topic\'s reason comes from a real part of their lives (steps 2–9)', () => {
  const g = world();
  const G = g.god;
  const has = (a, b, topic) => G.convo.reasons(E(g, a), E(g, b)).some((r) => r.topic === topic && r.s.id === a);
  // A failed step of work today (step 8).
  G.economy.jobs.set('oswin', { id: 'oswin', fail: { cause: 'no_trees', text: 'The near stand is cut out', day: g.clock.day }, steps: [] });
  assert.ok(has('oswin', 'bram', 'work'));
  // A pregnancy (step 9).
  for (const [a, b] of [['mira', 'rowan'], ['rowan', 'mira']]) setTag(G, a, b, 'partner');
  G.households.threads.join('mira', 'rowan');
  const cp = G.births.couples().find((x) => x.key === 'mira+rowan');
  Object.assign(G.households.get(cp.house).store, { coin: 120, food: 40, firewood: 10, repair: 90 });
  G.births.conceive(cp);
  assert.ok(has('elda', 'bram', 'birth'));
  // A house going up (step 9).
  G.building.propose('house', { for: 'pike', by: 'wys', why: 'a roof of their own' });
  assert.ok(has('wys', 'bram', 'building'));
  // A death (step 7's grief).
  G.growth.note('death', 'corran', 'Corran Dell');
  assert.ok(has('hobb', 'bram', 'grief'));
  // The god: a believer talks of it.
  faith(g, 'hess', 75);
  assert.ok(has('hess', 'elda', 'god'));
  // A follower's power.
  faith(g, 'rowan', 80);
  assert.ok(G.give(E(g, 'rowan'), 'lightning', 25).ok);
  assert.ok(has('elda', 'rowan', 'follower'));
  // A debt between them is a quarrel waiting.
  G.economy.debt('wys', 'garrick', 12, 'flour on credit');
  assert.ok(has('garrick', 'wys', 'quarrel'));
});

// ---------------------------------------------------------------- Claude

test('with a stand-in Claude: one call writes the whole exchange as both people, marked; its outcome (from the list) is obeyed', async () => {
  const prov = stub((req) => ({ lines: [{ who: 'a', say: 'The stones were warm, Mira. Warm as a hearth.' }, { who: 'b', say: 'Then I will come up with you.' }, { who: 'a', say: 'Tomorrow, at first light.' }], outcome: req.schema.properties.outcome.enum.includes('plan_stones') ? 'plan_stones' : req.schema.properties.outcome.enum[0] }));
  const g = world({ provider: prov });
  for (const [a, b] of [['rowan', 'mira'], ['mira', 'rowan']]) setTag(g.god, a, b, 'partner');
  faith(g, 'rowan', 75);
  faith(g, 'mira', 40);
  const c = g.god.convo.begin(E(g, 'rowan'), E(g, 'mira'), { topic: 'god', force: true });
  assert.ok(c, 'a conversation');
  await flush();
  assert.equal(prov.calls.length, 1, 'one call');
  assert.deepEqual(prov.calls[0].schema.properties.outcome.enum, c.allowed, 'Claude is offered only the topic\'s list');
  assert.equal(c.by, 'claude');
  assert.ok(c.allowed.includes(c.outcome));
  assert.equal(c.lines[0].text, 'The stones were warm, Mira. Warm as a hearth.');
  assert.equal(c.lines[0].id, 'rowan');
  assert.equal(c.lines[1].id, 'mira');
  assert.ok(g.god.chatter.queue.filter((q) => q.conv === c.id).every((q) => q.by === 'claude'), 'marked who answered');
  assert.equal(g.god.claudeLedger.byKind.talk, 1, 'counted through ask.js');
});

test('Claude never picks an outcome outside the list: an off-list answer is never obeyed (the rules decide)', async () => {
  const prov = stub({ lines: [{ who: 'a', say: 'x' }, { who: 'b', say: 'y' }], outcome: 'murder' });
  const g = world({ provider: prov });
  for (const [a, b] of [['rowan', 'mira'], ['mira', 'rowan']]) setTag(g.god, a, b, 'partner');
  faith(g, 'rowan', 75);
  const c = g.god.convo.begin(E(g, 'rowan'), E(g, 'mira'), { topic: 'god', force: true });
  await flush();
  assert.equal(prov.calls.length, 1);
  assert.equal(c.by, 'offline');
  assert.ok(c.allowed.includes(c.outcome), `the rules chose ${c.outcome}`);
  assert.notEqual(c.outcome, 'murder');
  assert.equal(g.god.convo.validate({ lines: [], outcome: 'fond' }, ['warm', 'cool']), null, 'validate refuses');
  // Offline (no provider) it is the rules' all the way.
  const g2 = world();
  faith(g2, 'rowan', 75);
  const c2 = g2.god.convo.begin(E(g2, 'rowan'), E(g2, 'mira'), { topic: 'god', force: true });
  assert.equal(c2.by, 'offline');
  assert.ok(c2.allowed.includes(c2.outcome));
});

// ---------------------------------------------------------------- outcomes change the world

test('bond outcomes: warmer, cooler; a quarrel starts (a grudge) and is made up', () => {
  const g = world();
  const G = g.god;
  G.economy.debt('wys', 'garrick', 12, 'flour on credit');
  const w0 = bondOf(G, 'wys', 'garrick').warmth;
  const q = G.convo.hooks.outcome('garrick', 'wys', 'quarrel', 'quarrel');
  assert.ok(q, 'a quarrel over the debt');
  assert.ok(bondOf(G, 'wys', 'garrick').warmth < w0, 'cooler');
  assert.ok(bondOf(G, 'garrick', 'wys').tags.includes('grudge') || bondOf(G, 'wys', 'garrick').tags.includes('grudge') || bondOf(G, 'garrick', 'wys').warmth >= -5);
  assert.ok(G.convo.quarrels['garrick|wys'] != null, 'the quarrel is remembered');
  const w1 = bondOf(G, 'wys', 'garrick').warmth;
  g.clock.day++;
  const m = G.convo.hooks.outcome('garrick', 'wys', 'quarrel', 'make_up');
  assert.ok(m, 'made up');
  assert.ok(bondOf(G, 'wys', 'garrick').warmth > w1);
  assert.ok(!bondOf(G, 'wys', 'garrick').tags.includes('grudge'));
  assert.equal(G.convo.quarrels['garrick|wys'], undefined);
  // Keep away: they no longer meet (chatter asks), for a few days.
  const av = G.convo.hooks.outcome('garrick', 'wys', 'quarrel', 'plan_avoid');
  assert.ok(av);
  assert.ok(G.convo.avoids(E(g, 'wys'), E(g, 'garrick')));
  assert.equal(G.convo.begin(E(g, 'wys'), E(g, 'garrick')), null, 'they do not talk while they keep apart');
  // Warm, and cool.
  faith(g, 'rowan', 80);
  assert.ok(G.give(E(g, 'rowan'), 'lightning', 25).ok);
  const b0 = bondOf(G, 'rowan', 'elda').warmth;
  assert.ok(G.convo.hooks.outcome('elda', 'rowan', 'follower', 'warm'));
  assert.ok(bondOf(G, 'rowan', 'elda').warmth > b0);
  const b1 = bondOf(G, 'elda', 'rowan').warmth;
  assert.ok(G.convo.hooks.outcome('elda', 'rowan', 'follower', 'cool'));
  assert.ok(bondOf(G, 'elda', 'rowan').warmth < b1);
});

test('news passes face to face (who told whom), and can bend a little as it passes; the truth comes out later', () => {
  const g = world();
  const G = g.god;
  const R = g.village.rumors;
  const r = g.village.addRumor('god_sign_statue', { victim: 'hobb', witnesses: ['hobb', 'wenna'], saw: ['wenna'] });
  // Wenna (who saw it) tells Bram; the bend forced: he hears a grown version.
  G.convo.rand = () => 0;
  const p = G.convo.pass(r, E(g, 'wenna'), E(g, 'bram'));
  assert.ok(R.knows(r, 'bram'), 'Bram has heard it');
  assert.ok(p.bent, 'it grew in the telling');
  assert.notEqual(r.versions.bram, r.tpl);
  assert.deepEqual(G.convo.chains[r.id].map((x) => [x.from, x.to, x.bent]), [['wenna', 'bram', true]], 'who told whom');
  // A news conversation (offline): Bram tells Elda; she hears his version.
  G.convo.rand = () => 0.99;
  const c = G.convo.hooks.outcome('bram', 'elda', 'godnews', 'news');
  assert.ok(c, 'Bram tells it');
  assert.ok(R.knows(r, 'elda'));
  assert.equal(G.convo.chains[r.id].slice(-1)[0].from, 'bram');
  // Later Bram meets Hobb, who it happened to: the truth comes out, and he remembers the lie.
  g.clock.t += 3 * HOUR;
  G.convo.rand = () => 0.5;
  const t0 = bondOf(G, 'bram', 'wenna').trust;
  const tr = G.convo.hooks.outcome('bram', 'hobb', 'truth', 'lie_found');
  assert.ok(tr, 'the truth');
  assert.match(tr.summary, /made it bigger/);
  assert.ok(bondOf(G, 'bram', 'wenna').trust < t0, 'trust in the one who bent it falls');
  assert.ok(G.convo.memOf('bram').some((m) => m.lie && m.with === 'wenna'), 'he remembers the lie');
});

test('faith outcomes: an opinion about the god spreads (faith up or down, a doubt planted), at most twice a day for one person', () => {
  const g = world();
  const G = g.god;
  faith(g, 'hess', 80);
  faith(g, 'elda', 30);
  const f0 = G.faith.peek('elda').faith;
  const up = G.convo.hooks.outcome('hess', 'elda', 'god', 'faith_up');
  assert.ok(up);
  assert.ok(G.faith.peek('elda').faith > f0, 'Elda\'s faith rose');
  assert.match(up.summary, /Hess told Elda that .*: Elda's faith rose/);
  // A doubter: Bram, who fears it, tells Mira the shrine is cursed.
  faith(g, 'bram', 10, 'curious', 60);
  G.regard.addWrong('bolt_house', 'bram'); // fix round 2: he knows a wrong of it (and tells it)
  faith(g, 'mira', 40);
  const m0 = G.faith.peek('mira').faith;
  const down = G.convo.hooks.outcome('bram', 'mira', 'god', 'faith_down');
  assert.ok(down);
  assert.ok(G.faith.peek('mira').faith < m0);
  const fear0 = G.faith.peek('mira').fear || 0;
  const doubt = G.convo.hooks.outcome('bram', 'mira', 'god', 'doubt');
  assert.ok(doubt, 'a doubt planted');
  assert.ok((G.faith.peek('mira').fear || 0) > fear0);
  // Twice today already: no more faith from talk for Mira today.
  assert.equal(G.convo.hooks.outcome('bram', 'mira', 'god', 'faith_down'), null, 'the list no longer offers it today');
  g.clock.day++;
  assert.ok(G.convo.hooks.outcome('bram', 'mira', 'god', 'faith_down'), 'tomorrow it can again');
});

test('a plan forms and is carried out by the game\'s rules: lend coin, bring food, help build, go to the stones together', () => {
  const g = world({ hour: 10 });
  const G = g.god;
  const H = G.households;
  desperate(g, 'pike');
  warmBoth(g, 'wys', 'garrick', 60);
  const pike0 = H.get('pike').store.coin;
  const hale0 = H.get('hale').store.coin;
  const lend = G.convo.hooks.outcome('wys', 'garrick', 'purse', 'plan_lend');
  assert.ok(lend, 'Garrick will lend');
  const p = G.convo.plans.find((x) => x.kind === 'lend');
  assert.equal(p.state, 'planned');
  g.clock.t += 2 * HOUR;
  G.convo._scanAt = -9;
  G.convo.update(0.1);
  assert.equal(p.state, 'done', 'carried out an hour later');
  assert.equal(H.get('pike').store.coin, pike0 + p.amount);
  assert.equal(H.get('hale').store.coin, hale0 - p.amount);
  assert.ok(H.debtBetween('wys', 'garrick'), 'and Wys owes it now (a debt thread)');
  // Food.
  desperate(g, 'pike');
  warmBoth(g, 'wys', 'elda', 60);
  Object.assign(H.get('thornbury').store, { food: 40 });
  const food0 = H.get('pike').store.food;
  assert.ok(G.convo.hooks.outcome('wys', 'elda', 'purse', 'plan_food'));
  g.clock.t += 2 * HOUR;
  G.convo._scanAt = -9;
  G.convo.update(0.1);
  assert.ok(H.get('pike').store.food > food0, 'food brought');
  // Help build.
  const P = G.building.propose('house', { for: 'pike', by: 'wys', why: 'a roof of their own' });
  warmBoth(g, 'bram', 'wys', 60);
  const b = G.convo.hooks.outcome('wys', 'bram', 'building', 'plan_build');
  assert.ok(b, 'Bram will help build');
  assert.ok(P.builders.includes('bram'), 'he is among the builders');
  // The stones together.
  faith(g, 'hess', 70);
  faith(g, 'elda', 40);
  const st = G.convo.hooks.outcome('hess', 'elda', 'god', 'plan_stones');
  assert.ok(st);
  assert.ok(G.faith.peek('hess').seekDay >= g.clock.day && G.faith.peek('elda').seekDay >= g.clock.day, 'both mean to go up');
});

test('two grow fond in talk, and step 9\'s matches read it', () => {
  const g = world();
  const G = g.god;
  // Two unattached grown people, close in age, not kin: Bram (52) and Elda (58).
  const bram = E(g, 'bram');
  const elda = E(g, 'elda');
  assert.ok(G.growth.unattached(bram) && G.growth.unattached(elda), 'both free');
  warmBoth(g, 'bram', 'elda', 22);
  const free = G.people().filter((e) => G.growth.unattached(e)).map((e) => e.id);
  for (const x of free) for (const y of free) if (x < y && !(x === 'bram' && y === 'elda')) warmBoth(g, x, y, 0); // only these two are warm
  for (let i = 0; i < 3; i++) {
    g.clock.day++;
    assert.ok(G.convo.hooks.outcome('bram', 'elda', 'love', 'fond'), 'fond');
  }
  assert.ok(bondOf(G, 'bram', 'elda').warmth >= 40);
  G.growth.lastMatch = -99;
  const t = G.growth.maybeMatch();
  assert.ok(t && [t.a, t.b].sort().join() === 'bram,elda', `the village notices them (${t?.a} ${t?.b})`);
});

// ---------------------------------------------------------------- the whisper, the warning

test('a betrayer\'s whisper wins someone over, or is refused, or refused and reported', () => {
  const g = world();
  const G = g.god;
  faith(g, 'hess', 60, 'believer');
  assert.ok(G.give(E(g, 'hess'), 'lightning', 50).ok);
  const p = G.betrayal.force(E(g, 'hess'), 'brooding');
  assert.ok(p, 'Hess broods');
  // Corran fears the god: won over.
  faith(g, 'corran', 5, 'curious', 70);
  const won = G.convo.hooks.outcome('hess', 'corran', 'whisper', 'won_over');
  assert.ok(won, 'whispered');
  assert.ok(p.allies.includes('corran'), 'Corran is with her now');
  assert.ok(G.memoryOf('corran').some((t) => /sworn/.test(t)));
  // Sabeth: refused, said nothing.
  faith(g, 'sabeth', 10);
  const ref = G.convo.hooks.outcome('hess', 'sabeth', 'whisper', 'refused');
  assert.ok(ref);
  assert.ok(!p.allies.includes('sabeth') && !p.reportedBy);
  // Elda believes: refused, and reported.
  faith(g, 'elda', 50, 'believer');
  const rep = G.convo.hooks.outcome('hess', 'elda', 'whisper', 'reported');
  assert.ok(rep);
  assert.equal(p.reportedBy, 'elda');
  assert.ok(G.log.some((l) => /Elda refused Hess's whisper/.test(l.text)), 'the god hears of it');
  assert.ok(G.faith.peek('elda').seekDay >= g.clock.day, 'she goes up to tell it');
  assert.ok(!p.allies.includes('elda'));
  // Tester 17: once reported, she whispers to nobody else, and the first to tell stays the one named.
  faith(g, 'tobias', 10, 'curious', 60);
  assert.equal(G.convo.hooks.outcome('hess', 'tobias', 'whisper', 'won_over'), null);
  assert.equal(p.reportedBy, 'elda');
  // The rules' own choice: high fear wins, faith reports.
  const g2 = world();
  faith(g2, 'hess', 60, 'believer');
  g2.god.give(E(g2, 'hess'), 'lightning', 50);
  g2.god.betrayal.force(E(g2, 'hess'), 'brooding');
  faith(g2, 'elda', 55, 'believer');
  const c2 = g2.god.convo.begin(E(g2, 'hess'), E(g2, 'elda'), { topic: 'whisper', force: true });
  assert.ok(['reported', 'refused'].includes(c2.outcome), c2.outcome);
});

test('a warning found in the world spreads by talk (fix round 4: only from the finder, only to someone close)', () => {
  const g = world();
  const G = g.god;
  const W = G.warnings;
  W.find(E(g, 'hobb'), 'priest_notes', 'near');
  assert.ok(W.knows('hobb').priest_notes);
  const close = confidants(G, 'hobb').find((id) => !W.knows(id).priest_notes && E(g, id));
  const far = G.people().map((e) => e.id).find((id) => id !== 'hobb' && !confidants(G, 'hobb').includes(id) && !isMinor(g, E(g, id)) && G.faith.can(E(g, id)));
  assert.ok(close && far, `${close} ${far}`);
  assert.ok(!G.convo.reasons(E(g, 'hobb'), E(g, far)).some((r) => r.topic === 'warning'), `not to ${far}, who is not close to Hobb`);
  faith(g, close, 20);
  const c = G.convo.begin(E(g, 'hobb'), E(g, close), { topic: 'warning', force: true });
  assert.ok(c && ['warning', 'doubt', 'none'].includes(c.outcome));
  if (c.outcome !== 'none') assert.ok(W.knows(close).priest_notes, `${close} knows it now`);
  // Hearsay is not passed on again by the one who heard it.
  if (W.knows(close).priest_notes === 'heard') assert.ok(!G.convo.reasons(E(g, close), E(g, far)).some((r) => r.topic === 'warning'));
  const other = confidants(G, 'hobb').find((id) => id !== close && !W.knows(id).priest_notes && E(g, id) && !isMinor(g, E(g, id)));
  const c2 = other && G.convo.hooks.outcome('hobb', other, 'warning', 'warning');
  assert.ok(c2, `to ${other}`);
  assert.ok(W.knows(other).priest_notes, `${other} knows it now`);
  assert.match(c2.summary, /learned of/);
});

// ---------------------------------------------------------------- memory and secrets

test('memory: what mattered is referred back to later ("you told me…"); secrets kept and told; all kept in saves', () => {
  const g = world();
  const G = g.god;
  faith(g, 'hess', 80);
  faith(g, 'elda', 30);
  assert.ok(G.convo.hooks.outcome('hess', 'elda', 'god', 'faith_up'));
  const m = G.convo.memOf('elda').find((x) => x.with === 'hess');
  assert.ok(m && m.gist, `Elda remembers: ${m?.gist}`);
  assert.ok(G.memoryOf('elda').some((t) => /Hess told me/.test(t)), 'and it is in her mind for Claude\'s briefs');
  // The next day they meet again: she refers back to it.
  g.clock.day++;
  g.clock.t += DAY_SECONDS;
  G.convo.rand = () => 0.1;
  const c = G.convo.begin(E(g, 'elda'), E(g, 'hess'), { topic: 'god', force: true });
  assert.ok(c);
  assert.ok(c.lines.some((l) => /You told me|You said|what you said/.test(l.text)), c.lines.map((l) => l.text).join(' / '));
  // A secret: Tobias confides his debt to Elda (one he trusts)...
  G.economy.debt('tobias', 'garrick', 30, 'seed corn');
  const conf = G.convo.reasons(E(g, 'tobias'), E(g, 'elda')).find((r) => r.topic === 'secret');
  if (conf) {
    G.convo.hold(conf, { outcome: 'confided' });
  } else {
    G.convo.keepSecret(E(g, 'elda'), { key: 'tobias:debt:garrick', text: 'we owe Garrick more than we can pay.', retell: 'Tobias owes Garrick more than they can pay', about: 'tobias', from: 'tobias' });
  }
  const sec = G.convo.secretsOf('elda').find((x) => x.about === 'tobias');
  assert.ok(sec, 'Elda keeps Tobias\'s secret');
  // ...and Elda (a talker) tells it, or keeps it; either way the owner's trust follows.
  const t0 = bondOf(G, 'tobias', 'elda').trust;
  const told = G.convo.hooks.outcome('elda', 'bram', 'gossip', 'secret_told');
  assert.ok(told, 'told on');
  assert.ok(G.convo.secretsOf('bram').some((x) => x.key === sec.key), 'Bram knows it now');
  assert.ok(bondOf(G, 'tobias', 'elda').trust < t0, 'word got back');
  assert.match(told.lines.map((l) => l.text).join(' '), /Tobias owes Garrick/, 'told in the third person');
  const kept = G.convo.hooks.outcome('elda', 'rowan', 'gossip', 'secret_kept');
  assert.ok(kept);
  assert.ok(!G.convo.secretsOf('rowan').some((x) => x.key === sec.key), 'kept');
  // A save keeps it all.
  const d = JSON.parse(JSON.stringify(G.serialize()));
  const g2 = world();
  g2.god.deserialize(d);
  assert.ok(g2.god.convo.memOf('elda').some((x) => x.with === 'hess'));
  assert.ok(g2.god.convo.secretsOf('bram').some((x) => x.key === sec.key));
  assert.ok(g2.god.convo.convs.length >= 4);
  assert.ok(g2.god.convo.byId(told.id)?.summary);
});

test('steps 1–9 and fix-round saves load and gain the new state; a conversation in flight is decided on load', async () => {
  const g = world();
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  delete d.convo; // a save from before step 10
  d.chatter = { log: [{ t: 1, day: 1, hour: 9, a: 'bram', b: 'elda', text: 'Morning, Elda.', kind: 'greet', by: 'offline' }] }; // the fix round's log
  const g2 = world();
  g2.god.deserialize(d);
  assert.deepEqual(g2.god.convo.convs, []);
  assert.deepEqual(g2.god.convo.memOf('elda'), []);
  assert.equal(g2.god.chatter.log.length, 1, 'the old talk log is kept');
  faith(g2, 'hess', 80);
  assert.ok(g2.god.convo.begin(E(g2, 'hess'), E(g2, 'elda'), { topic: 'god', force: true }), 'and conversations begin');
  // In flight at a save: decided on load.
  const prov = stub(() => new Promise(() => {})); // never answers
  const g3 = world({ provider: prov });
  for (const [a, b] of [['rowan', 'mira'], ['mira', 'rowan']]) setTag(g3.god, a, b, 'partner');
  faith(g3, 'rowan', 75);
  const c = g3.god.convo.begin(E(g3, 'rowan'), E(g3, 'mira'), { topic: 'god', force: true });
  assert.ok(c && !c.outcome, 'waiting for Claude');
  const d3 = JSON.parse(JSON.stringify(g3.god.serialize()));
  const g4 = world();
  g4.god.deserialize(d3);
  assert.equal(g4.god.convo.byId(c.id).outcome, 'none');
  assert.equal(g4.god.convo.pending.length, 0);
});

// ---------------------------------------------------------------- groups

test('a group conversation at the Kettle in the evening: three or more, turns, one outcome moving several bonds', async () => {
  const g = world({ hour: 19 });
  const G = g.god;
  const L = g.locations.get('ember_kettle');
  const ids = ['bram', 'elda', 'rowan', 'garrick'];
  ids.forEach((id, i) => {
    const e = E(g, id);
    e.x = (L.bounds.x + 3 + i) * 16;
    e.y = (L.bounds.y + 6) * 16;
  });
  // A baby born yesterday: a toast.
  for (const [a, b] of [['mira', 'rowan'], ['rowan', 'mira']]) setTag(G, a, b, 'partner');
  G.households.threads.join('mira', 'rowan');
  const cp = G.births.couples().find((x) => x.key === 'mira+rowan');
  Object.assign(G.households.get(cp.house).store, { coin: 120, food: 40, firewood: 10, repair: 90 });
  G.births.conceive(cp);
  G.births.hooks.labour('mira+rowan', 1);
  G.births.hooks.born('mira+rowan');
  const before = bondOf(G, 'bram', 'garrick').warmth;
  const c = G.convo.scanGroups();
  assert.ok(c, 'they gather');
  assert.equal(c.gather, 'kettle');
  assert.ok(c.members.length >= 3 && c.members.every((id) => ids.includes(id)), c.members.join());
  assert.ok(c.lines.length >= 3 && c.lines.length <= 6, `${c.lines.length} turns`);
  assert.ok(new Set(c.lines.map((l) => l.id)).size >= 3, 'three or more speak');
  assert.ok(c.allowed.includes(c.outcome));
  assert.equal(c.outcome, 'toast');
  assert.ok(bondOf(G, 'bram', 'garrick').warmth > before, 'a toast moves bonds');
  assert.match(c.summary, /At the Ember Kettle, .* toasted/);
  // Not again within a few hours.
  assert.equal(G.convo.scanGroups(), null);
  // An argument when a believer and a doubter sit together (one Claude call at most).
  const prov = stub((req) => ({ lines: [{ who: 'a', say: 'It saved us!' }, { who: 'b', say: 'It sends us to die!' }, { who: 'c', say: 'Stop it, both of you.' }], outcome: req.schema.properties.outcome.enum[0] }));
  const g2 = world({ hour: 20, provider: prov });
  ids.forEach((id, i) => {
    const e = E(g2, id);
    e.x = (L.bounds.x + 3 + i) * 16;
    e.y = (L.bounds.y + 6) * 16;
  });
  faith(g2, 'bram', 80);
  faith(g2, 'elda', 5, 'curious', 70);
  g2.god.convo.rand = () => 0.1;
  const c2 = g2.god.convo.scanGroups();
  assert.ok(c2);
  await flush();
  assert.equal(prov.calls.length, 1, 'one call for the whole group');
  assert.ok(['argument', 'speech'].includes(c2.outcome), c2.outcome);
  assert.equal(c2.by, 'claude');
});

// ---------------------------------------------------------------- the god's acts

test('the god\'s acts become things people talk about within hours (a sign, a dream told, an offering taken), for and against', () => {
  const g = world({ hour: 9 });
  const G = g.god;
  // A sign: Hobb saw the candles lit at the stones.
  faith(g, 'hobb', 30);
  faith(g, 'wenna', 30);
  const r = G.gossip('god_sign_candles', 'hobb', { witnesses: [] });
  assert.ok(r, 'news of it');
  const t0 = g.clock.t;
  // Two hours later Hobb runs into Wenna (they greeted this morning: the news is urgent).
  const hobb = E(g, 'hobb');
  const wenna = E(g, 'wenna');
  G.people().forEach((e, i) => {
    e.x = (5 + i * 6) * 16; // everyone else elsewhere, apart
    e.y = 20 * 16;
  });
  for (const e of [hobb, wenna]) {
    e.state = 'idle';
    e.mode = 'routine';
    e.x = 80 * 16;
    e.y = 62 * 16;
  }
  wenna.x += 16;
  G.chatter.met['hobb|wenna'] = t0 - HOUR * 0.5;
  g.clock.t = t0 + 2 * HOUR;
  G.chatter._scanAt = -9;
  G.chatter.update(1.1);
  const c = G.convo.convs.find((x) => x.topic === 'godnews');
  assert.ok(c, 'they talk of it');
  assert.ok(c.t - t0 <= 3 * HOUR, 'within hours');
  assert.ok(r.heardBy.includes('wenna'), 'she has heard it now');
  assert.ok(['faith_up', 'faith_down', 'doubt', 'news'].includes(c.outcome));
  // Against: a frightened teller spins it the other way.
  const g2 = world();
  faith(g2, 'bram', 5, 'curious', 70);
  faith(g2, 'elda', 30);
  g2.god.regard.addWrong('bolt_person', 'bram'); // fix round 2: the bolt was on him: a real wrong
  g2.god.gossip('god_sign_bolt', 'bram', { witnesses: [] });
  const c2 = g2.god.convo.begin(E(g2, 'bram'), E(g2, 'elda'), { topic: 'godnews', force: true });
  assert.ok(['faith_down', 'doubt'].includes(c2.outcome), `a bolt from a frightened man: ${c2.outcome}`);
  // A dream told aloud, an offering the stones took: news too.
  g2.god.convo.listen();
  g2.bus.emit('god_dream_read', { id: 'mira', delta: 4, seek: false });
  g2.bus.emit('god_offering_taken', { id: 'tobias', accepted: true });
  const kinds = g2.village.rumors.list.map((x) => x.kind);
  assert.ok(kinds.includes('god_dream_told') && kinds.includes('god_offering_kept'), kinds.join());
});

// ---------------------------------------------------------------- children

test('children talk (play, chores, stories, the god as their parents speak of it) but no conversation recruits, sends, harms or empowers one; babies do not talk', () => {
  const g = world();
  const G = g.god;
  const pip = E(g, 'pip');
  const tansy = E(g, 'tansy');
  assert.ok(isMinor(g, pip) && isMinor(g, tansy));
  // Everything that could tempt a path to a child.
  faith(g, 'hess', 60, 'believer');
  G.give(E(g, 'hess'), 'lightning', 50);
  const plot = G.betrayal.force(E(g, 'hess'), 'brooding');
  G.warnings.find(E(g, 'hobb'), 'priest_notes', 'near');
  desperate(g, 'thornbury');
  G.building.propose('house', { for: 'pike', by: 'wys', why: 'a roof' });
  faith(g, 'elda', 80);
  g.village.addRumor('god_warn_priest_notes', { victim: 'hobb', witnesses: ['hobb'] });
  const adults = G.people().filter((e) => !isMinor(g, e));
  for (const kid of [pip, tansy]) {
    for (const a of adults) {
      for (const r of G.convo.reasons(a, kid)) {
        assert.ok(D.CHILD_TOPICS.has(r.topic), `${a.id}/${kid.id}: ${r.topic}`);
        const ctx = { s: r.s, h: r.h, topic: r.topic, facts: r.facts, members: null };
        for (const o of G.convo.allowed(ctx)) assert.ok(D.CHILD_OUTCOMES.has(o), `${r.topic} offers ${o} with a child`);
      }
      const c = G.convo.begin(a, kid, { force: true });
      if (c) {
        assert.ok(D.CHILD_OUTCOMES.has(c.outcome), c.outcome);
        assert.notEqual(c.topic, 'whisper');
      }
    }
  }
  assert.ok(!plot.allies.includes('pip') && !plot.allies.includes('tansy'), 'never recruited');
  assert.ok(!G.warnings.knows('pip').priest_notes, 'a warning never told to a child');
  assert.ok(!g.village.rumors.list.find((r) => r.kind === 'god_warn_priest_notes').heardBy.includes('pip'));
  assert.ok(!G.convo.plans.some((p) => [p.a, p.b].includes('pip') || [p.a, p.b].includes('tansy')), 'no plan with a child');
  assert.ok(!G.giftOf(pip) && !G.giftOf(tansy));
  assert.ok(!G.convo.secretsOf('pip').length, 'no secret put on a child');
  // Children together: play.
  const pl = G.convo.begin(pip, tansy, { force: true });
  assert.ok(pl && ['play', 'godkid', 'news', 'stories'].includes(pl.topic), pl?.topic);
  // A group with children: they are there for a toast or the talk, never a speech or an argument.
  const L = g.locations.get('ember_kettle');
  g.clock.hour = 19;
  for (const [i, id] of ['bram', 'elda', 'pip', 'tansy', 'garrick'].entries()) {
    const e = E(g, id);
    e.x = (L.bounds.x + 3 + i) * 16;
    e.y = (L.bounds.y + 6) * 16;
  }
  faith(g, 'bram', 5, 'curious', 70);
  G.convo.rand = () => 0.1;
  const gr = G.convo.scanGroups();
  if (gr && ['argument', 'speech'].includes(gr.outcome)) assert.ok(!gr.members.includes('pip') && !gr.members.includes('tansy'), 'no child in a faith matter');
  // Claude is never asked to write a child's talk.
  const prov = stub({ lines: [{ who: 'a', say: 'x' }, { who: 'b', say: 'y' }], outcome: 'warm' });
  const g2 = world({ provider: prov });
  for (const [a, b] of [['tobias', 'tansy'], ['tansy', 'tobias']]) setTag(g2.god, a, b, 'parent');
  g2.god.convo.begin(E(g2, 'tobias'), E(g2, 'tansy'), { force: true });
  assert.equal(prov.calls.length, 0);
  // A baby does not talk.
  const fake = { id: 'born_x', profile: { stage: 'baby' }, x: 0, y: 0, state: 'idle' };
  assert.equal(G.chatter.can(fake), false);
});

// ---------------------------------------------------------------- budget and repeats

test('over a fast 10-day simulation: Claude calls per in-game day within the budget, conversations every day, no offline line twice in a row for a pair', async () => {
  const run = await simulate({ days: 10, seed: 2, claude: true });
  for (const d of run.perDay) {
    assert.ok(d.claude <= D.CLAUDE_DAY, `day ${d.day}: ${d.claude} calls`);
    assert.ok(d.convs >= 10, `day ${d.day}: ${d.convs} conversations`);
  }
  assert.ok(run.perDay.some((d) => d.claude > 0), 'Claude was asked');
  const off = await simulate({ days: 10, seed: 3, claude: false });
  assert.deepEqual(off.repeats, [], 'no repeated line for a pair');
  const kinds = {};
  for (const d of off.perDay) for (const [k, v] of Object.entries(d.byKind)) kinds[k] = (kinds[k] || 0) + v;
  for (const k of ['bond', 'rumour', 'faith', 'plan', 'secret']) assert.ok(kinds[k] > 0, `${k} outcomes happen (${JSON.stringify(kinds)})`);
  assert.ok(off.perDay.every((d) => d.claude === 0), 'offline: no calls');
});

test('greetings never repeat for a pair twice in a row either', () => {
  const g = world();
  const C = g.god.chatter;
  const a = E(g, 'bram');
  const b = E(g, 'elda');
  let last = null;
  for (let i = 0; i < 6; i++) {
    C.queue = [];
    g.god.convo.talking = {};
    C.meet(a, b);
    const now = C.queue.filter((q) => q.kind === 'greet').map((q) => q.text);
    if (last) for (const t of now) if (t !== '…') assert.ok(!last.includes(t), `"${t}" twice`);
    last = now;
  }
});

void God;
void DAY_SECONDS;

// ---------------------------------------------------------------- the tester's findings (step 10)

test('tester 1: "you told me…" is said only by the one who heard it, never by the one who said it', () => {
  const g = world();
  const G = g.god;
  faith(g, 'hess', 80);
  faith(g, 'elda', 30);
  assert.ok(G.convo.hooks.outcome('hess', 'elda', 'god', 'faith_up'));
  g.clock.day++;
  g.clock.t += DAY_SECONDS;
  G.convo.rand = () => 0.1;
  // Hess (who said it) opens: no callback of her own words.
  const c = G.convo.begin(E(g, 'hess'), E(g, 'elda'), { topic: 'god', force: true });
  assert.ok(c);
  assert.ok(!c.lines.some((l) => l.id === 'hess' && /You told me|You said|what you said/.test(l.text)), c.lines.map((l) => `${l.id}: ${l.text}`).join(' / '));
  // The hearer's callback is in her words to him ("…under your hand", "answered you").
  const m = G.convo.memOf('elda').find((x) => x.with === 'hess' && !x.said);
  assert.ok(m && !/\b(me|my|I)\b/.test(m.gist), `remembered as "${m?.gist}"`);
});

test('tester 3: a conversation whose two have parted or fallen asleep ends; a Claude talk holds them by real time', async () => {
  const g = world();
  const G = g.god;
  faith(g, 'hess', 80);
  const hess = E(g, 'hess');
  const elda = E(g, 'elda');
  const c = G.convo.begin(hess, elda, { topic: 'god', force: true });
  assert.ok(c && c.lines.length >= 3);
  const C = G.chatter;
  C.t += 2;
  C.pump(); // the first line
  elda.x += 400; // she walks off
  drain(g);
  const said = C.log.filter((l) => l.conv === c.id).length;
  assert.ok(said < c.lines.length, `the rest is not said across the lane (${said} of ${c.lines.length})`);
  assert.equal(C.queue.filter((q) => q.conv === c.id).length, 0, 'nothing left waiting');
  // Asleep: the same.
  elda.x = hess.x + 16;
  g.clock.day++;
  const c2 = G.convo.begin(hess, elda, { force: true });
  assert.ok(c2);
  elda.state = 'sleep';
  drain(g);
  assert.ok(C.log.filter((l) => l.conv === c2.id).every((l) => l.a !== 'elda'), 'no line from one asleep');
  elda.state = 'idle';
  // Claude thinking: they stand together, whatever the world's clock does.
  const prov = stub(() => new Promise(() => {}));
  const g2 = world({ provider: prov });
  for (const [a, b] of [['rowan', 'mira'], ['mira', 'rowan']]) setTag(g2.god, a, b, 'partner');
  faith(g2, 'rowan', 75);
  const c3 = g2.god.convo.begin(E(g2, 'rowan'), E(g2, 'mira'), { topic: 'god', force: true });
  assert.ok(c3 && !c3.outcome);
  g2.god.convo.t += 500; // world seconds race ahead at x4
  assert.equal(g2.god.convo.partnerOf(E(g2, 'rowan'))?.id, 'mira', 'still standing with her');
  g2.god.convo.talking.rowan.since = Date.now() - 50000;
  assert.equal(g2.god.convo.partnerOf(E(g2, 'rowan')), null, 'but never longer than 45 real seconds');
});

test('tester 4 and 11: a warning travels only as a warning (and those who hear it know it); children never hear god news', () => {
  const g = world();
  const G = g.god;
  G.warnings.find(E(g, 'hobb'), 'priest_notes', 'near');
  const close = confidants(G, 'hobb').find((id) => E(g, id) && !isMinor(g, E(g, id)));
  const rs = G.convo.reasons(E(g, 'hobb'), E(g, close));
  assert.ok(!rs.some((r) => (r.topic === 'godnews' || r.topic === 'news') && String(r.facts.rumor?.kind).startsWith('god_warn')), rs.map((r) => r.topic).join());
  assert.ok(rs.some((r) => r.topic === 'warning'));
  // A warning rumor passed any other way teaches the warning too.
  const r = g.village.rumors.list.find((x) => x.kind === 'god_warn_priest_notes') || g.village.addRumor('god_warn_priest_notes', { victim: 'hobb', witnesses: ['hobb'] });
  G.convo.pass(r, E(g, 'hobb'), E(g, 'tobias'));
  assert.ok(G.warnings.knows('tobias').priest_notes, 'Tobias knows the warning now');
  // Child-safe god news is still not a child's to hear.
  g.village.addRumor('god_sign_candles', { victim: 'mira', witnesses: ['mira'] });
  for (const kid of ['pip', 'tansy']) assert.ok(!G.convo.reasons(E(g, 'mira'), E(g, kid)).some((x) => x.facts.rumor && GOD.has(x.facts.rumor.kind)), kid);
});

test('tester 5 and 6: a gathering talks as its place does, never names Elda to herself, keeps children out of the Kettle\'s talk; an argument keeps its sides', () => {
  const g = world({ hour: 12 });
  const G = g.god;
  const place = (loc, ids) => {
    const L = g.locations.get(loc);
    ids.forEach((id, i) => {
      const e = E(g, id);
      e.x = (L.bounds.x + 3 + i) * 16;
      e.y = (L.bounds.y + 5) * 16;
    });
  };
  place('town_square', ['bram', 'garrick', 'pip', 'wys']);
  G.convo.rand = () => 0.9;
  const sq = G.convo.scanGroups();
  assert.ok(sq && sq.gather === 'square', sq?.gather);
  assert.ok(!sq.lines.some((l) => /Elda|round|Good night/.test(l.text)), sq.lines.map((l) => l.text).join(' / '));
  // The Kettle at night: Elda there, Pip too.
  const g2 = world({ hour: 20 });
  const L = g2.locations.get('ember_kettle');
  ['elda', 'bram', 'rowan', 'pip', 'garrick'].forEach((id, i) => {
    const e = E(g2, id);
    e.x = (L.bounds.x + 3 + i) * 16;
    e.y = (L.bounds.y + 6) * 16;
  });
  g2.god.convo.rand = () => 0.9;
  const k = g2.god.convo.scanGroups();
  assert.ok(k);
  assert.ok(!k.lines.some((l) => /Elda/.test(l.text)), 'nobody calls for Elda by name');
  if (k.kind === 'talk') assert.ok(!k.members.includes('pip'), 'a child is not in the Kettle\'s evening talk');
  // An argument: the believer speaks for, the doubter against.
  const g3 = world({ hour: 20 });
  ['bram', 'elda', 'rowan', 'garrick'].forEach((id, i) => {
    const e = E(g3, id);
    e.x = (L.bounds.x + 3 + i) * 16;
    e.y = (L.bounds.y + 6) * 16;
  });
  faith(g3, 'bram', 80);
  faith(g3, 'elda', 5, 'curious', 70);
  g3.god.convo.rand = () => 0.1;
  const a = g3.god.convo.scanGroups();
  assert.equal(a?.kind, 'argument');
  const by = (id) => a.lines.filter((l) => l.id === id).map((l) => l.text);
  for (const t of by('bram')) assert.ok(!/fool|die|free/.test(t), `the believer says "${t}"`);
  for (const t of by('elda')) assert.ok(!/gave us|watches over|with us/.test(t), `the doubter says "${t}"`);
  assert.ok(!a.lines.some((l) => /He's right|\. [a-z]/.test(l.text)), a.lines.map((l) => l.text).join(' / '));
});

test('tester 7, 8 and 9: a pregnancy is not talked of as a birth; every exchange answers itself; sentences start with a capital; no ids for names', () => {
  const g = world();
  const G = g.god;
  for (const [a, b] of [['mira', 'rowan'], ['rowan', 'mira']]) setTag(G, a, b, 'partner');
  G.households.threads.join('mira', 'rowan');
  const cp = G.births.couples().find((x) => x.key === 'mira+rowan');
  Object.assign(G.households.get(cp.house).store, { coin: 120, food: 40, firewood: 10, repair: 90 });
  G.births.conceive(cp);
  for (let i = 0; i < 6; i++) {
    G.convo.lastLines = {};
    const c = G.convo.begin(E(g, 'elda'), E(g, 'bram'), { topic: 'birth', force: true });
    assert.ok(c);
    const text = c.lines.map((l) => l.text).join(' / ');
    assert.ok(!/Tiny thing|new little one|Is the mother well|due on day/.test(text), text);
  }
  // Every word set is whole exchanges of four.
  for (const [k, W] of Object.entries(D.WORDS)) {
    if (k === 'group') continue;
    for (const v of ['ex', 'own', 'preg', 'pregOwn']) for (const ex of W[v] || []) assert.equal(ex.length, 4, `${k}.${v}`);
  }
  // Over a fast run: no sentence starts lowercase, no bare id stands for a name.
  return simulate({ days: 3, seed: 4 }).then((run) => {
    const ids = run.g.god.people().map((e) => e.id);
    for (const c of run.g.god.convo.convs) {
      for (const l of c.lines) {
        assert.ok(!/^[a-z]/.test(l.text) && !/[.!?] [a-z]/.test(l.text.replace(/\b(e\.g|i\.e)\./g, '')), `"${l.text}"`);
        for (const id of ids) assert.ok(!new RegExp(`(^|[ ,])${id}\\b`).test(l.text), `${id} in "${l.text}"`);
      }
      if (c.topic === 'god') assert.ok(!/\b(me|my)\b/.test(c.summary), c.summary);
    }
  });
});

test('tester 10 and 16: one death is not the whole village\'s only talk; the children topic happens', async () => {
  const g = world();
  const G = g.god;
  G.growth.note('death', 'corran', 'Corran Dell');
  const hobb = E(g, 'hobb');
  let griefs = 0;
  for (const id of ['bram', 'elda', 'mira', 'rowan', 'garrick', 'wys']) {
    for (let i = 0; i < 3; i++) {
      G.convo.talking = {};
      const c = G.convo.begin(hobb, E(g, id), { topic: 'grief', force: true });
      if (c) griefs++;
    }
  }
  assert.ok(griefs <= 2 * 6 + 2, `${griefs}`);
  assert.ok((G.convo.griefTalks['hobb:corran'] || 0) <= 2, 'Hobb speaks of Corran twice at most');
  const run = await simulate({ days: 6, seed: 3 });
  const topics = {};
  for (const d of run.perDay) for (const [k, v] of Object.entries(d.byTopic || {})) topics[k] = (topics[k] || 0) + v;
  assert.ok(topics.kids > 0, JSON.stringify(topics));
});

test('tester 15 and 18: Claude\'s answer held to its speakers and words; plans never touch a child; the day\'s count loads bounded; a greeting\'s answer fits the hour', async () => {
  const g = world();
  const V = g.god.convo;
  const v = V.validate({ outcome: 'warm', lines: [{ who: 'c', say: 'I am a ghost' }, { who: 'a', say: 'Junk {b} line' }, { who: 'b', say: 'x '.repeat(120) }] }, ['warm']);
  assert.deepEqual(v.lines.map((l) => l.who), ['a', 'b'], 'only the two speak');
  assert.equal(v.lines[0].say, 'Junk line');
  assert.ok(v.lines[1].say.length <= 161 && v.lines[1].say.endsWith('…'), 'cut at a word, marked');
  // One valid line from Claude: the rules' words, not marked Claude.
  const prov = stub({ lines: [{ who: 'a', say: 'Only one.' }], outcome: 'faith_up' });
  const g2 = world({ provider: prov });
  for (const [a, b] of [['rowan', 'mira'], ['mira', 'rowan']]) setTag(g2.god, a, b, 'partner');
  faith(g2, 'rowan', 75);
  const c = g2.god.convo.begin(E(g2, 'rowan'), E(g2, 'mira'), { topic: 'god', force: true });
  await flush();
  assert.equal(c.by, 'offline');
  assert.ok(c.lines.length >= 3);
  // A plan to a child (a tampered save) is dropped.
  V.plans.push({ n: 99, kind: 'lend', a: 'garrick', b: 'pip', from: 'hale', to: 'thornbury', amount: 8, at: 0, state: 'planned' });
  V.carry(V.plans[V.plans.length - 1]);
  assert.equal(V.plans[V.plans.length - 1].state, 'dropped');
  assert.ok(!g.god.households.debtBetween('pip', 'garrick'));
  // The count of calls loads bounded.
  V.deserialize({ claude: { day: 1, n: 99 } });
  assert.ok(V.claudeN <= D.CLAUDE_DAY);
  // Greeting answers by the hour.
  g.clock.hour = 20;
  const C = g.god.chatter;
  C.queue = [];
  C.meet(E(g, 'garrick'), E(g, 'wys'));
  const ans = C.queue.find((q) => q.kind === 'greet' && q.a === 'wys')?.text;
  assert.ok(!/Morning/.test(ans || ''), ans);
});
