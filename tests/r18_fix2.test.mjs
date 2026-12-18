// Round 18, fix round 2 (DESIGN §55): the call to the stones; sizing up a great one with every gift,
// the god's healing and its wounds; going alone; friends who come over; great ones' levels on a
// person's scale. The author (Version 27): "to talk to make them come to my shrine, like as an order";
// "I give someone 50% lightning … they still did not accept to go to a boss that is level 4 while they
// are level 5, and I will be healing them"; "they should refuse every raid if they are alone" (a complaint).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, step as simStep } from '../scripts/stats_sim.mjs';
import { fight } from '../scripts/r18_fix1_fights.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { God } from '../src/god/god.js';
import { GOD_RUMORS } from '../src/god/gossip.js';
import { isCall, WAIT_HOURS } from '../src/god/calls.js';
import { callLine } from '../src/god/view12.js';
import { ALONE_AT, ODDS_AT, GATHER_SECONDS, STD_TOUCHES, shownLevelOf, oddsWord, KILL_T } from '../src/god/hunts.js';
import { shareWorth } from '../src/god/prowess.js';
import { kinIds } from '../src/god/kin.js';
import { isMinor } from '../src/core/people.js';

const T = 16;
const DT = 1 / 30;

function world({ hour = 12, level = 5, might = 100 } = {}) {
  const g = makeGame({ hour });
  g.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => null } };
  const toasts = [];
  g.ui = { toast: (t) => toasts.push(t) };
  g.toasts = toasts;
  const list = [];
  g.village = {
    rumors: { list },
    addRumor: (kind, o) => {
      const r = { id: `r${list.length + 1}`, kind, victim: o.victim, heardBy: [o.victim].filter(Boolean), valence: GOD_RUMORS[kind]?.valence ?? 0 };
      list.push(r);
      return r;
    },
  };
  g.god = new God(g);
  g.god.begin({ loaded: false });
  g.god.levels.setLevel(level);
  g.god.levels.might = might;
  g.god.pool = 3000;
  return g;
}

function person(g, id, { gifts = [['lightning', 100]], faith = 90, stance = 'follower', x = 80 * T, y = 62 * T, level = 1 } = {}) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  const e = g.entities.get(id) || g.entities.add(new NPC(g, prof, { x, y }));
  e.x = x;
  e.y = y;
  e.state = 'idle';
  e.dead = false;
  e.downed = false;
  if (g.god.giftOf(e)) g.god.take(e, 0);
  if (e.r) e.r.entry = null;
  g.god.prowess.rec(e.id).level = level;
  g.god.prowess.apply(e);
  e.hp = e.maxHp;
  for (const [i, [p, s]] of gifts.entries()) assert.ok(g.god.give(e, p, s, { add: i > 0 }).ok, `gift ${p} to ${id}`);
  const f = g.god.faith.of(e.id); // after the gifts (a gift moves faith)
  f.faith = faith;
  f.stance = stance;
  f.fear = 0;
  return e;
}

function run(g, seconds, until = () => false) {
  for (let t = 0; t < seconds; t += DT) {
    simStep(g, DT);
    g.god.update(DT);
    if (until()) return t;
  }
  return seconds;
}

function unveil(g, id) {
  const b = g.bosses.get(id);
  if (b.mode === 'hidden') {
    b.mode = 'idle';
    b.setVeiled(false);
  }
  return b;
}

// Nobody else in the village will come: a lone decision.
function noFriends(g) {
  g.god.hunts.findCompanion = function (h) {
    h.coming = [];
    return null;
  };
}

// ---------------------------------------------------------------- 1. the call to the stones

test('call: the card button: a follower who carries a gift feels the pull, comes up to the stones, waits, then goes back to their day', () => {
  const g = world({ hour: 10 });
  const C = g.god.calls;
  C.rand = () => 0.5;
  const rowan = person(g, 'rowan', { faith: 90 });
  const r = C.call(rowan, 'card');
  assert.ok(r.ok && r.yes, `he comes (${r.reason || r.rec?.why})`);
  assert.equal(C.of(rowan).answer, 'coming');
  assert.match(callLine(C.of(rowan), 'Rowan'), /Called to the stones: coming/);
  assert.ok(g.toasts.some((t) => /Called to the stones: Rowan is coming/.test(t)), 'a notice');
  assert.equal(g.god.thoughts.get('rowan').kind, 'call');
  // His day is the road up, before work.
  const en = rowan.currentEntry();
  assert.equal(en.at, 'old_shrine');
  assert.match(en.doing, /called/);
  // He walks there by the real roads.
  run(g, 260, () => C.of(rowan).answer === 'waiting');
  assert.equal(C.of(rowan).answer, 'waiting', 'he reached the stones and waits');
  assert.match(callLine(C.of(rowan), 'Rowan'), /waiting for your words/);
  assert.ok(g.god.log.some((l) => /has come to the stones and waits/.test(l.text)));
  assert.ok(C.of(rowan).waitUntil - C.now >= C.hours(WAIT_HOURS) - 2, 'he waits a while');
  // The god can speak to him there (the card's talk box reads atShrine).
  assert.match(rowan.currentEntry().doing, /waiting at the stones/);
  // The wait runs out: back to his day.
  C.of(rowan).waitUntil = C.now - 1;
  C.update();
  assert.equal(C.of(rowan).answer, 'done');
  assert.equal(C.entryFor(rowan), null, 'back to his own day');
});

test('call: only those who carry a gift have the button; children are never called, by the card or in a dream', () => {
  const g = world({ hour: 10 });
  const C = g.god.calls;
  const hess = person(g, 'hess', { gifts: [] });
  assert.equal(C.canCall(hess, 'card').reason, 'no_gift');
  const prof = NPC_PROFILES.find((p) => p.id === 'pip');
  const pip = g.entities.get('pip') || g.entities.add(new NPC(g, prof, { x: 80 * T, y: 62 * T }));
  assert.ok(isMinor(g, pip));
  assert.equal(C.canCall(pip, 'card').reason, 'child');
  assert.equal(C.canCall(pip, 'dream').reason, 'child');
  assert.equal(C.heard(pip, 'Come to my shrine', 'dream'), null, 'a child who dreams it does not go');
  assert.equal(C.of(pip), null);
  assert.equal(C.call(pip, 'card').ok, false);
});

test('call: each reason to refuse is weighed and said (night, a raid, a great one by the road, beasts, work, a child to mind, wounds, fear, doubt)', () => {
  const g = world({ hour: 10 });
  const C = g.god.calls;
  C.rand = () => 0.999; // whatever their will, this time they refuse: the reason is what we read
  const why = (setup, who = 'rowan', opts = {}) => {
    const e = person(g, who, opts);
    C.list.delete(e.id);
    const undo = setup(e) || (() => {});
    const r = C.call(e, 'card');
    undo();
    assert.ok(r.ok, r.reason);
    return { why: C.of(e).why, thought: g.god.thoughts.get(e.id).thought, e };
  };
  const R = g.god.raids;
  // A raid.
  let w = why(() => {
    const was = R.on;
    R.on = () => true;
    return () => (R.on = was);
  });
  assert.equal(w.why, 'raid');
  assert.match(w.thought, /Raiders/);
  // A great one's ground on the road (the Mother's quarry between him and the stones).
  const z = g.god.great.zoneOf('mother_of_slimes');
  unveil(g, 'mother_of_slimes');
  w = why(() => {}, 'rowan', { x: z.x, y: z.y + z.r * 0.3 });
  assert.equal(w.why, 'great');
  assert.match(w.thought, /Mother of Slimes roams by the road/);
  // Beasts about.
  w = why((e) => {
    const all = g.entities.all.bind(g.entities);
    g.entities.all = () => [...all(), { type: 'actor', species: 'wolf', hostile: true, x: e.x + 40, y: e.y }];
    return () => (g.entities.all = all);
  });
  assert.equal(w.why, 'beasts');
  // Work.
  w = why((e) => {
    e.r.entry = { activity: 'work', at: 'smithy' };
  });
  assert.equal(w.why, 'work');
  assert.match(w.thought, /work/);
  // Wounds.
  w = why((e) => {
    e.hp = e.maxHp * 0.3;
  });
  assert.equal(w.why, 'hurt');
  // Fear of the god.
  w = why((e) => {
    g.god.faith.of(e.id).fear = 70;
  });
  assert.equal(w.why, 'fear');
  // Doubt: one who has only felt something.
  w = why(() => {}, 'wys', { stance: 'curious', faith: 20 });
  assert.equal(w.why, 'doubt');
  assert.match(w.thought, /Stones do not call people/);
  assert.ok(g.village.rumors.list.some((x) => x.kind === 'god_called' && x.victim === 'wys'), 'a doubter tells others the stones called them');
  assert.match(callLine(C.of(w.e), 'Wys'), /refused \(they do not believe\)/);
  // A child to mind: a small child of theirs at their side and nobody else grown there.
  const pipProf = NPC_PROFILES.find((p) => p.id === 'pip');
  const pip = g.entities.get('pip') || g.entities.add(new NPC(g, pipProf, { x: 80 * T, y: 62 * T }));
  const parent = g.god.people().find((p) => !isMinor(g, p) && kinIds(g.god, p.id).has('pip'));
  if (parent) {
    const grown = [...kinIds(g.god, parent.id)].map((id) => g.entities.get(id)).filter((k) => k && !isMinor(g, k));
    for (const k of grown) k.x += 2000;
    w = why(() => {
      pip.x = parent.x + 20;
      pip.y = parent.y;
    }, parent.id, { x: parent.x, y: parent.y });
    for (const k of grown) k.x -= 2000;
    assert.equal(w.why, 'child');
    assert.match(w.thought, /can't leave Pip/);
  }
  // Night, awake.
  const g2 = world({ hour: 23 });
  g2.god.calls.rand = () => 0.999;
  const r2 = person(g2, 'rowan');
  g2.god.calls.call(r2, 'card');
  assert.equal(g2.god.calls.of(r2).why, 'night');
  assert.match(g2.god.thoughts.get('rowan').thought, /dark/);
});

test('call: a follower nearly always comes; a believer often; a doubter rarely', () => {
  const g = world({ hour: 10 });
  const C = g.god.calls;
  const f = person(g, 'rowan', { stance: 'follower', faith: 80 });
  const b = person(g, 'hess', { stance: 'believer', faith: 55 });
  const d = person(g, 'wys', { stance: 'curious', faith: 25 });
  const sf = C.weigh(f, 'card').score;
  const sb = C.weigh(b, 'card').score;
  const sd = C.weigh(d, 'card').score;
  assert.ok(sf >= 0.9, `follower ${sf} ${JSON.stringify(C.weigh(f, 'card'))}`);
  assert.ok(sb >= 0.55 && sb < sf, `believer ${sb}`);
  assert.ok(sd <= 0.25, `doubter ${sd} ${JSON.stringify(C.weigh(d, 'card'))}`);
});

test('call: a sleeper hears the card\'s call as a dream and decides when they wake', () => {
  const g = world({ hour: 2 });
  const C = g.god.calls;
  C.rand = () => 0.1;
  const rowan = person(g, 'rowan');
  rowan.state = 'sleep';
  const r = C.call(rowan, 'card');
  assert.ok(r.ok);
  assert.equal(C.of(rowan).answer, 'dream');
  assert.match(callLine(C.of(rowan), 'Rowan'), /hear it as a dream/);
  C.update();
  assert.equal(C.of(rowan).answer, 'dream', 'still asleep: undecided');
  // Morning: he wakes with it.
  g.clock.hour = 7;
  rowan.state = 'idle';
  C.update();
  assert.equal(C.of(rowan).answer, 'coming', 'the night is no reason in a dream: he goes in the morning');
  assert.equal(C.of(rowan).how, 'dream');
});

test('call: dream words ("come to my shrine", "come to the stones", "come to me") are read by the game\'s rules; the dreamer weighs them on waking', async () => {
  for (const t of ['Come to my shrine.', 'come to the stones at dawn', 'Come to me, Rowan', 'Walk up to the old shrine', 'Visit my stones']) assert.ok(isCall(t), t);
  for (const t of ['Do not come to the stones', 'Stay away from my shrine', 'Kill Greyjaw', 'I love you', 'come home']) assert.ok(!isCall(t), t);
  const g = world({ hour: 1 });
  const C = g.god.calls;
  C.rand = () => 0.1;
  const hess = person(g, 'hess', { gifts: [] }); // no gift: a dream can still call
  hess.state = 'sleep';
  assert.ok(g.god.dreams.send(hess, 'Come to my shrine. I am waiting.').ok);
  g.clock.hour = 7;
  hess.state = 'idle';
  const out = await g.god.dreams.wake(hess, { text: 'Come to my shrine. I am waiting.', night: 0 });
  assert.equal(out.called, 'coming');
  assert.equal(C.of(hess).how, 'dream');
  assert.equal(hess.currentEntry().at, 'old_shrine');
});

test('call: saves keep who is coming and who waits; a child in an old save is dropped', () => {
  const g = world({ hour: 10 });
  const C = g.god.calls;
  C.rand = () => 0.1;
  const rowan = person(g, 'rowan');
  C.call(rowan, 'card');
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  assert.ok(Array.isArray(d.calls) && d.calls.some((x) => x.id === 'rowan' && x.answer === 'coming'));
  d.calls.push({ id: 'pip', answer: 'coming', at: 0, until: 0 });
  const g2 = world({ hour: 10 });
  const pipProf = NPC_PROFILES.find((p) => p.id === 'pip');
  if (!g2.entities.get('pip')) g2.entities.add(new NPC(g2, pipProf, { x: 80 * T, y: 62 * T }));
  g2.god.deserialize(d);
  assert.equal(g2.god.calls.of('rowan').answer, 'coming');
  assert.equal(g2.god.calls.of('pip'), null, 'never a child');
});

// ---------------------------------------------------------------- 2. sizing up a fight

test('odds: a level-5 follower with 50% lightning, the god able to heal, goes against a great one they can beat (Varek, at a tenth of his health) and refuses one that would kill them (the Mother)', () => {
  const g = world();
  noFriends(g);
  const H = g.god.hunts;
  const rowan = person(g, 'rowan', { gifts: [['lightning', 50]], level: 5, faith: 90 });
  const varek = unveil(g, 'varek');
  varek.hp = Math.round(varek.maxHp * 0.1);
  const o = H.soloOdds(rowan, 'varek');
  assert.ok(o.heal.counts, 'the god can heal: level 5, 100 might, he trusts it');
  assert.ok(o.odds >= ALONE_AT, `odds ${o.odds}`);
  const r = H.send(rowan, 'varek', 'card');
  assert.ok(r.ok);
  assert.notEqual(r.hunt.outcome, 'refused');
  assert.equal(r.hunt.alone, true);
  assert.equal(r.hunt.members.length, 1);
  assert.match(g.god.thoughts.get('rowan').thought, /Alone, but the stones are with me|close my wounds/);
  // The Mother at full health: 50% lightning never kills her (measured), healed or not.
  const g2 = world();
  noFriends(g2);
  const r2p = person(g2, 'rowan', { gifts: [['lightning', 50]], level: 5, faith: 90 });
  const o2 = g2.god.hunts.soloOdds(r2p, 'mother_of_slimes');
  assert.ok(o2.odds < 0.6, `hopeless: ${o2.odds}`);
  assert.equal(oddsWord(o2.odds), 'hopeless');
  const r2 = g2.god.hunts.send(r2p, 'mother_of_slimes', 'card');
  assert.equal(r2.hunt.outcome, 'refused');
  assert.match(g2.god.thoughts.get('rowan').thought, /Not alone against the Mother of Slimes, and nobody would come/);
});

test('odds: every gift counts (all shares, not only the first); a fighting share by what it really does', () => {
  const g = world();
  const P = g.god.prowess;
  const one = person(g, 'rowan', { gifts: [['lightning', 50]], level: 5 });
  const two = person(g, 'hess', { gifts: [['lightning', 50], ['ward', 50]], level: 5, x: 82 * T });
  const three = person(g, 'wys', { gifts: [['lightning', 50], ['fire', 100]], level: 5, x: 84 * T });
  assert.ok(P.strength(two) > P.strength(one), 'the ward counts');
  assert.ok(P.hold(two) > P.hold(one), 'a ward holds them up');
  assert.ok(P.punch(three, 'varek') > P.punch(one, 'varek'), 'the second fighting gift strikes too');
  assert.ok(g.god.hunts.will(three, 'mother_of_slimes') > g.god.hunts.will(one, 'mother_of_slimes'), 'all shares in their will');
  // 50% lightning is about an eighth of 100% over a fight (measured), not a half.
  assert.ok(shareWorth(50) > 0.1 && shareWorth(50) < 0.2, String(shareWorth(50)));
  assert.equal(shareWorth(100), 1);
  // Against a great one's hide: lightning hardly marks the Thundercrown.
  assert.ok(P.punch(one, 'storm_echo') < P.punch(one, 'varek') / 2);
});

test('odds: the god\'s healing counts only when it can really pay, reach the lair, and is trusted', () => {
  const g = world({ might: 100 });
  const H = g.god.hunts;
  const rowan = person(g, 'rowan', { level: 5, faith: 90 });
  assert.equal(H.godHeal([rowan], 'lakes_hum').counts, true);
  const healed = H.soloOdds(rowan, 'lakes_hum').odds;
  g.god.levels.might = 10; // two touches
  const h2 = H.godHeal([rowan], 'lakes_hum');
  assert.equal(h2.counts, false);
  assert.equal(h2.why, 'might');
  assert.ok(H.soloOdds(rowan, 'lakes_hum').odds < healed / 2, 'without it he lasts far less');
  g.god.levels.might = 100;
  g.god.faith.of('rowan').faith = 20;
  assert.equal(H.godHeal([rowan], 'lakes_hum').why, 'trust', 'he does not trust what he has not felt');
  // Once healed by the stones, he trusts it.
  assert.ok(g.god.signs.make('mend', rowan).ok);
  assert.equal(H.godHeal([rowan], 'lakes_hum').counts, true, 'healed before: trusted');
  // A weak god: no healing touch yet; or the lair out of its reach.
  const g3 = world({ level: 1 });
  const r3 = person(g3, 'rowan', { gifts: [['lightning', 10]] });
  assert.equal(g3.god.hunts.godHeal([r3], 'lakes_hum').why, 'level');
  const g4 = world({ level: 2, might: 40 });
  const r4 = person(g4, 'rowan', { gifts: [['lightning', 25]] });
  assert.equal(g4.god.hunts.godHeal([r4], 'iron_shepherd').why, 'reach', 'the far lands are out of a murmur\'s reach');
});

test('odds: a wounded great one counts for less', () => {
  const g = world();
  const H = g.god.hunts;
  const rowan = person(g, 'rowan', { level: 5 });
  const b = unveil(g, 'greyjaw');
  b.hp = b.maxHp;
  const full = H.soloOdds(rowan, 'greyjaw').odds;
  const fullG = H.groupOdds([rowan, person(g, 'hess', { x: 82 * T })], 'greyjaw').odds;
  b.hp = b.maxHp * 0.4;
  assert.ok(H.soloOdds(rowan, 'greyjaw').odds > full * 2, 'alone');
  assert.ok(H.groupOdds([rowan, g.entities.get('hess')], 'greyjaw').odds > fullG * 1.5, 'a group');
  b.hp = b.maxHp;
});

// ---------------------------------------------------------------- 3. going alone

test('alone: a strong lone follower goes alone (the stones with them); without the god\'s healing they would not', () => {
  const g = world();
  const H = g.god.hunts;
  const rowan = person(g, 'rowan', { level: 8, faith: 90 });
  let asked = 0;
  const real = H.findCompanion.bind(H);
  H.findCompanion = (h, e) => {
    asked++;
    return real(h, e);
  };
  const r = H.send(rowan, 'lakes_hum', 'card');
  assert.ok(r.ok);
  assert.equal(r.hunt.phase, 'prepare');
  assert.equal(r.hunt.alone, true);
  assert.equal(asked, 0, 'nobody asked: he goes alone');
  assert.equal(r.hunt.heal, true);
  assert.match(g.god.thoughts.get('rowan').thought, /Alone, but the stones are with me/);
  // A god with no might for the touch: the same man would not go alone.
  const g2 = world({ might: 0 });
  noFriends(g2);
  const r2p = person(g2, 'rowan', { level: 8 });
  assert.ok(g2.god.hunts.soloOdds(r2p, 'lakes_hum').odds < ALONE_AT);
  assert.equal(g2.god.hunts.send(r2p, 'lakes_hum', 'card').hunt.outcome, 'refused');
});

test('alone: a weak lone follower asks friends, who come over in the gathering time, and they go together if strong enough', () => {
  const g = world({ might: 0 });
  const H = g.god.hunts;
  H.rand = () => 0;
  const rowan = person(g, 'rowan', { level: 3, faith: 95 });
  const friends = ['hess', 'wys', 'bram', 'mira'].map((id, i) => person(g, id, { level: 8, gifts: id === 'mira' ? [['healing', 100], ['ward', 100]] : [['fire', 100], ['strength', 100]], faith: 95, x: (86 + i * 2) * T, y: 66 * T }));
  const r = H.send(rowan, 'varek', 'card');
  assert.ok(r.ok);
  assert.equal(r.hunt.phase, 'prepare');
  assert.ok((r.hunt.coming || []).length >= 1, 'friends are on their way');
  assert.deepEqual(r.hunt.members, ['rowan'], 'not decided before they come');
  assert.match(g.god.thoughts.get('rowan').thought, /Not alone against Varek/);
  const coming = r.hunt.coming.slice();
  // They walk over to him.
  const first = coming.map((id) => g.entities.get(id)).map((p) => Math.hypot(p.x - rowan.x, p.y - rowan.y));
  run(g, GATHER_SECONDS + 3, () => !r.hunt.coming.length);
  for (const id of coming) assert.ok(r.hunt.members.includes(id), `${id} came over and joined`);
  const moved = coming.map((id) => g.entities.get(id)).some((p, i) => Math.hypot(p.x - rowan.x, p.y - rowan.y) < first[i] - 4);
  assert.ok(moved, 'they walked toward him');
  assert.notEqual(r.hunt.outcome, 'refused', `a strong group goes (odds ${r.hunt.odds})`);
  void friends;
});

test('alone: a weak group stays home when the friends have come', () => {
  const g = world({ might: 0 });
  const H = g.god.hunts;
  H.rand = () => 0;
  // Only weak friends in the village who would answer.
  for (const p of g.god.people()) if (!['rowan', 'hess', 'wys'].includes(p.id)) g.god.faith.of(p.id).faith = 0;
  const rowan = person(g, 'rowan', { level: 2, faith: 95, gifts: [['lightning', 50]] });
  person(g, 'hess', { level: 1, gifts: [['lightning', 25]], faith: 95, x: 84 * T });
  person(g, 'wys', { level: 1, gifts: [['fire', 25]], faith: 95, x: 86 * T });
  const r = H.send(rowan, 'iron_shepherd', 'card');
  assert.ok((r.hunt.coming || []).length >= 1, 'he asked');
  run(g, GATHER_SECONDS + 3, () => r.hunt.done);
  assert.equal(r.hunt.outcome, 'refused');
  assert.ok(r.hunt.members.length >= 2, 'they had come over');
  assert.match(g.god.thoughts.get('rowan').thought, /not enough of us/i);
});

// ---------------------------------------------------------------- 4. levels mean the same thing

test('levels: each great one shows the level at which one person with one whole fighting gift and the god\'s healing has even odds (the measured table)', () => {
  const expect = { varek: 5, greyjaw: 4, mother_of_slimes: 8, lakes_hum: 2, bone_warden: 4, hollow_stag: 1, iron_shepherd: 2, storm_echo: 2 };
  for (const [id, lv] of Object.entries(expect)) assert.equal(shownLevelOf(id).level, lv, id);
  assert.equal(shownLevelOf('storm_echo').gift, 'fire', 'lightning hardly marks the Thundercrown');
  // In the game: a person of that level with that gift and 20 touches feels it even (or better);
  // one level less, worse.
  const g = world({ might: STD_TOUCHES * 5 });
  const H = g.god.hunts;
  for (const id of Object.keys(KILL_T)) {
    const { level, gift } = shownLevelOf(id);
    unveil(g, id).hp = g.bosses.get(id).maxHp;
    const e = person(g, 'rowan', { level, gifts: [[gift, 100]], faith: 90 });
    const o = H.soloOdds(e, id);
    assert.ok(o.odds >= 1 && o.odds < 1.6, `${id} at its level: ${o.odds}`);
    assert.equal(oddsWord(o.odds), o.odds >= ALONE_AT ? 'in their favour' : 'even');
    g.god.take(e, 0);
  }
  assert.equal(oddsWord(1.1), 'even');
  assert.equal(oddsWord(0.8), 'hard');
  assert.equal(oddsWord(0.3), 'hopeless');
  assert.equal(oddsWord(2), 'in their favour');
});

test('levels: the group rule stays fix round 1\'s measured one (ODDS_AT), with the god\'s healing added', () => {
  const g = world({ might: 0 });
  const H = g.god.hunts;
  const four = [
    person(g, 'rowan', { gifts: [['lightning', 100], ['ward', 100]], level: 8 }),
    person(g, 'wys', { gifts: [['fire', 100], ['strength', 100]], level: 8, x: 81 * T }),
    person(g, 'bram', { gifts: [['strength', 100], ['lightning', 100]], level: 8, x: 82 * T }),
    person(g, 'mira', { gifts: [['healing', 100], ['ward', 100]], level: 8, x: 83 * T }),
  ];
  for (const id of Object.keys(KILL_T)) assert.ok(H.groupOdds(four, id).odds >= ODDS_AT, `the group that won every fight may go against ${id}`);
  const weak = [person(g, 'hess', { gifts: [['lightning', 50]], level: 3, x: 84 * T }), person(g, 'tobias', { gifts: [['fire', 50]], level: 3, x: 85 * T })];
  const without = H.groupOdds(weak, 'varek').odds;
  g.god.levels.might = 100;
  const withHeal = H.groupOdds(weak, 'varek').odds;
  assert.ok(withHeal > without, 'the god\'s healing adds');
});

// ---------------------------------------------------------------- the measured fights

test('fights: the god\'s healing really happens in the fight when cast; without it the same fighter loses', () => {
  const healed = fight('lakes_hum', [{ id: 'rowan', level: 8, gifts: [['lightning', 100]] }], { heal: true, might: 100 });
  assert.ok(healed.touches >= 1, 'the healing touch was cast in the fight');
  assert.equal(healed.won, true, `won (left ${healed.left}%)`);
  const alone = fight('lakes_hum', [{ id: 'rowan', level: 8, gifts: [['lightning', 100]] }]);
  assert.equal(alone.won, false, 'without the god\'s healing he falls');
  // 50% lightning at level 5 never kills a great one at full health, even healed (measured).
  const weak = fight('mother_of_slimes', [{ id: 'rowan', level: 5, gifts: [['lightning', 50]] }], { heal: true, might: 100 });
  assert.equal(weak.won, false);
});

// ---------------------------------------------------------------- 5. they hate the god only for a reason

import { WARY_FAITH, WARY_FEAR } from '../src/god/regard.js';
import { run as regardRun } from '../scripts/r18_fix2_regard_sim.mjs';

test('item 5: a god who only helps for 20 game days gains faith; nobody plots, no burning, nobody hostile', async () => {
  const res = await regardRun('kind', { days: 20, seed: 1 });
  for (const d of [10, 20]) {
    const c = res[d];
    assert.equal(c.plotters, 0, `day ${d}: plotters`);
    assert.equal(c.burning, false, `day ${d}: no burning`);
    assert.equal(c.hostile, 0, `day ${d}: hostile`);
    assert.equal(c.refused, 0, `day ${d}: refused`);
    assert.ok(c.faith >= 60, `day ${d}: faith ${c.faith}`);
    assert.equal(c.wrongs, 0);
    assert.ok(c.kinds > 5, 'the village knows of its kindnesses');
  }
});

test('item 5: a bad deed turns those who know of it (the one it was done to, kin, those who saw), in proportion; those far off only when told', () => {
  const g = world({ level: 4, might: 100 });
  const G = g.god;
  const v = person(g, 'tobias', { gifts: [], faith: 60, stance: 'believer' });
  const seer = person(g, 'hess', { gifts: [], faith: 60, stance: 'believer', x: v.x + 60 });
  const far = person(g, 'wys', { gifts: [], faith: 60, stance: 'believer', x: v.x + 3000 });
  assert.ok(G.signs.make('bolt', { x: v.x, y: v.y - 6 }).ok);
  const w = G.regard.wrongs.at(-1);
  assert.equal(w.kind, 'bolt_person');
  assert.ok(G.regard.knows('tobias') >= 3 && G.regard.knows('hess') >= 3, 'he suffered it, she saw it');
  assert.equal(G.regard.knows('wys'), 0, 'far off, she knows nothing');
  // Talk against the god can now take faith below wary for those who know.
  G.faith.add(seer, -50, 'talk');
  assert.ok(G.faith.peek('hess').faith < WARY_FAITH, 'she saw it: talk may turn her');
  G.faith.add(far, -50, 'talk');
  assert.ok(G.faith.peek('wys').faith >= WARY_FAITH, 'hearsay alone does not');
  // Told by one who saw it, she knows it too.
  G.regard.tell('hess', 'wys');
  assert.ok(G.regard.knows('wys') > 0);
  // In proportion: crows weigh less than a bolt.
  G.signs.make('crows', far);
  assert.ok(G.regard.wrongs.at(-1).weight < w.weight);
  // A refusal needs a reason now; Tobias has one.
  assert.ok(G.regard.hasReason('tobias'));
});

test('item 5: a warning alone makes someone wary but never hostile; to one who knows a kindness it is met with doubt', () => {
  const g = world({ level: 4 });
  const G = g.god;
  const e = person(g, 'tobias', { gifts: [['lightning', 100]], faith: 50, stance: 'follower' });
  G.warnings.find(e, 'taken_grave');
  G.warnings.heard(e.id, 'priest_notes');
  for (let i = 0; i < 10; i++) {
    G.faith.addFear(e, 15);
    G.faith.add(e, -10, 'warning');
  }
  const f = G.faith.peek('tobias');
  assert.ok(f.fear <= WARY_FEAR, `fear ${f.fear}: wary at most`);
  assert.ok(f.faith >= WARY_FAITH, `faith ${f.faith}`);
  assert.equal(f.stance, 'follower', 'he still follows');
  assert.equal(G.warnings.believes(e), false, 'he does not believe it against a god that did him no wrong');
  assert.equal(G.betrayal.eligible(e), false, 'no reason to plot');
  // He knows a kindness: talk of the warning does not take with him.
  const hess = person(g, 'hess', { gifts: [], faith: 20, stance: 'curious', x: e.x + 20 });
  assert.ok(G.signs.make('mend', e).ok);
  assert.ok(G.regard.goodOf('tobias') > 0);
  const allowed = G.convo.allowed({ s: hess, h: e, topic: 'warning', facts: { warn: 'taken_grave' } });
  assert.ok(!allowed.includes('warning') && !allowed.includes('doubt'), `allowed: ${allowed}`);
  const allowed2 = G.convo.allowed({ s: hess, h: e, topic: 'god', facts: {} });
  assert.ok(!allowed2.includes('faith_down'), 'no faith_down without a wrong');
});

test('item 5: people in trouble pray for help from home; it shows; answering it raises faith and is told about', () => {
  const g = world({ level: 4, might: 100, hour: 10 });
  const G = g.god;
  const e = person(g, 'tobias', { gifts: [], faith: 30, stance: 'curious' });
  const hh = G.households.of('tobias');
  assert.ok(hh, 'he has a house');
  G.households.fallIll('tobias', 2);
  const n = G.regard.trouble();
  assert.ok(n >= 1, 'an ask from trouble');
  const ask = G.offerings.open().find((a) => a.id === 'tobias');
  assert.ok(ask && ask.kind === 'heal' && ask.home, JSON.stringify(ask));
  assert.ok(g.toasts.some((t) => /Tobias prays to you for help/.test(t)), 'a notice');
  assert.equal(G.thoughts.get('tobias').kind, 'ask');
  const f0 = G.faith.peek('tobias').faith;
  const r0 = g.village.rumors.list.length;
  assert.ok(G.signs.make('mend', e).ok);
  assert.equal(ask.status, 'granted');
  assert.ok(G.faith.peek('tobias').faith > f0 + 10, 'faith grows');
  assert.ok(g.village.rumors.list.slice(r0).some((x) => x.kind === 'god_answered'), 'he tells others');
  assert.ok(G.regard.goodOf('tobias') >= 1);
});

test('item 5 (check finding): someone only asked to come along who falls in a great one\'s ground is no hunt death and no wrong of the god\'s', () => {
  const g = world({ might: 0 });
  const H = g.god.hunts;
  H.rand = () => 0;
  const rowan = person(g, 'rowan', { level: 3, faith: 95 });
  person(g, 'hess', { level: 8, gifts: [['fire', 100]], faith: 95, x: 90 * T });
  const r = H.send(rowan, 'varek', 'card');
  const asked = (r.hunt.coming || [])[0];
  assert.ok(asked, 'someone is on their way');
  const e = g.entities.get(asked);
  const b = unveil(g, 'mother_of_slimes');
  g.god.great.fallen(b, e);
  assert.ok(!r.hunt.dead.includes(asked), 'not dead in the hunt');
  assert.equal(g.god.regard.wrongs.filter((w) => w.kind === 'hunt_death').length, 0, 'no wrong of the god');
});

test('item 5: dead on the god\'s errand weighs less when the god healed them in that hunt', () => {
  const g = world();
  const G = g.god;
  const rowan = person(g, 'rowan', { level: 8, faith: 90 });
  noFriends(g);
  const r = G.hunts.send(rowan, 'lakes_hum', 'card');
  assert.ok(G.signs.make('mend', rowan).ok);
  G.hunts.die(r.hunt, rowan);
  const w = G.regard.wrongs.find((x) => x.kind === 'hunt_death');
  assert.ok(w && w.weight < 1, JSON.stringify(w));
});

// ---------------------------------------------------------------- the tester's findings

test('tester 1: a grown person who wanders into a great one\'s ground unsent and ungifted (Lyra on day 1) gets out of it', () => {
  const g = world();
  const z = g.god.great.zoneOf('mother_of_slimes');
  unveil(g, 'mother_of_slimes');
  const tob = person(g, 'tobias', { gifts: [], x: z.x + 10, y: z.y });
  tob.mode = 'routine';
  g.god.great.update(0.3);
  assert.equal(tob.mode, 'flee', 'he runs out');
  const rowan = person(g, 'rowan', { x: z.x - 10, y: z.y }); // carries a gift: may stand and fight
  rowan.mode = 'routine';
  g.god.great.update(0.3);
  assert.notEqual(rowan.mode, 'flee');
});

test('tester 2: a bolt or crows turn the victim, kin and witnesses (faith falls, fear rises, their thought says why); it adds no faith', () => {
  const g = world({ level: 6, might: 100 });
  const G = g.god;
  const tob = person(g, 'tobias', { gifts: [], faith: 60, stance: 'believer' });
  const hess = person(g, 'hess', { gifts: [], faith: 60, stance: 'believer', x: tob.x + 50 });
  assert.ok(G.signs.make('bolt', { x: tob.x, y: tob.y - 6 }).ok);
  const ft = G.faith.peek('tobias');
  assert.ok(ft.faith <= 40, `the one struck: faith ${ft.faith}`);
  assert.ok(ft.fear >= 15, `fear ${ft.fear}`);
  assert.match(G.thoughts.get('tobias').thought, /It struck me with lightning/);
  assert.ok(G.faith.peek('hess').faith < 60, 'the one who saw it');
  const mira = person(g, 'mira', { gifts: [], faith: 60, stance: 'believer', x: tob.x + 900 });
  assert.ok(G.signs.make('crows', mira).ok);
  assert.ok(G.faith.peek('mira').faith < 60, `crows on her: ${G.faith.peek('mira').faith}`);
});

test('tester 3: "in their favour" means they go alone; a party counts the leader\'s own odds and what friends add', () => {
  assert.equal(oddsWord(ALONE_AT), 'in their favour');
  assert.equal(oddsWord(ALONE_AT - 0.01), 'even');
  const g = world();
  const H = g.god.hunts;
  const hess = person(g, 'hess', { level: 2, faith: 95 });
  const wys = person(g, 'wys', { level: 1, gifts: [['lightning', 25]], faith: 95, x: 82 * T });
  const solo = H.soloOdds(hess, 'lakes_hum').odds;
  const party = H.partyOdds([hess, wys], 'lakes_hum', 'hess').odds;
  assert.ok(party >= (solo / ALONE_AT) * ODDS_AT, `friends never make it look worse (${party} vs ${solo})`);
});

test('tester 5: the shown level says the gift it is measured with (fire against the Thundercrown)', () => {
  assert.equal(shownLevelOf('storm_echo').gift, 'fire');
  const g = world({ might: 100 });
  const e = person(g, 'rowan', { level: 2, gifts: [['fire', 100]], faith: 90 });
  assert.ok(g.god.hunts.soloOdds(e, 'storm_echo').odds >= 1, 'with fire, even at its level');
  const l = person(g, 'bram', { level: 2, gifts: [['lightning', 100]], faith: 90, x: 82 * T });
  assert.ok(g.god.hunts.soloOdds(l, 'storm_echo').odds < 0.6, 'with lightning, hopeless');
});

test('tester 6: someone who would not come anyway names their doubt, not the smallest thing in the way', () => {
  const g = world({ hour: 10 });
  const C = g.god.calls;
  C.rand = () => 0.99;
  const tob = person(g, 'tobias', { stance: 'refused', faith: 5 });
  tob.r.entry = { activity: 'work', at: 'farm' };
  C.call(tob, 'card');
  assert.notEqual(C.of(tob).why, 'work');
  assert.ok(['doubt', 'fear'].includes(C.of(tob).why), C.of(tob).why);
});

// ---------------------------------------------------------------- 6. one follower can raise the stones

import { shrineDays } from '../scripts/r18_fix2_shrine_sim.mjs';

test('item 6: with exactly one follower the stones stand again within days, with and without the god\'s ask; a dream can ask it', async () => {
  const a = shrineDays({ seed: 1 });
  assert.ok(a.days && a.days <= 8, `unasked: ${JSON.stringify(a)}`);
  const b = shrineDays({ seed: 1, ask: true, faith: 40 });
  assert.ok(b.days && b.days <= 8, `asked: ${JSON.stringify(b)}`);
  // The dream's words ask it.
  const g = world({ hour: 1 });
  const G = g.god;
  G.shrineless = true;
  const hess = person(g, 'hess', { gifts: [], faith: 40 });
  hess.state = 'sleep';
  g.clock.hour = 7;
  hess.state = 'idle';
  const out = await G.dreams.wake(hess, { text: 'Raise my stones again.', night: 0 });
  assert.equal(out.shrine, true);
  assert.ok(G.building.active().some((P) => P.kind === 'shrine' && P.by === 'hess'), 'the project is hers');
  // A child is never asked.
  const prof = NPC_PROFILES.find((p) => p.id === 'pip');
  const pip = g.entities.get('pip') || g.entities.add(new NPC(g, prof, { x: 80 * T, y: 62 * T }));
  assert.equal(G.building.askShrine(pip).ok, false);
});
