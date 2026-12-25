// The god game, step 2 (DESIGN §44): faith and followers' own decisions, the pool growing with
// followers, pilgrims at the shrine and their prayers, words at the shrine (offline and with a
// stand-in Claude), dreams, never a child, and saves of all of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, step as simStep } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { God } from '../src/god/god.js';
import { POOL_START } from '../src/god/powers.js';
import { Faith, BELIEVE_AT, DECIDE_AT, POOL_PER_FOLLOWER, PRAY_HOURS, LOOK_HOURS, SHRINE_PLACE, stanceFor } from '../src/god/faith.js';
import { atShrine, tone, offlineAnswer, speak, prayerFor, SHRINE_REACH } from '../src/god/talk.js';
import { DREAMS_A_NIGHT } from '../src/god/dreams.js';

const VX = 80 * 16;
const VY = 60 * 16;

function world({ hour = 12 } = {}) {
  const g = makeGame({ hour });
  g.camera = { x: VX - 200, y: VY - 120, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false };
  g.brain = { providers: { current: () => null } };
  g.god = new God(g);
  g.god.begin({ loaded: false });
  return g;
}

function person(g, id, dx = 0, dy = 0) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  return g.entities.add(new NPC(g, prof, { x: VX + dx, y: VY + dy }));
}

function atTheShrine(g, e) {
  const s = g.god.shrine;
  e.x = s.x + 10;
  e.y = s.y - 6;
  e.state = 'idle';
}

test('faith: gifts, takings and telling move it; the stance follows', () => {
  const g = world();
  const god = g.god;
  const tobias = person(g, 'tobias');
  const corran = person(g, 'corran', 20);
  assert.equal(god.faith.of('tobias').stance, 'unaware');
  god.give(tobias, 'strength', 10);
  const f = god.faith.of('tobias').faith;
  assert.ok(f > 0 && god.faith.of('tobias').stance === 'curious', String(f));
  god.give(corran, 'ward', 10);
  assert.ok(god.faith.of('corran').faith < f, 'the fearful trust less');
  god.take(tobias, 0);
  assert.ok(god.faith.of('tobias').faith < f, 'taking it back costs faith');
  god.faith.add(tobias, 60);
  assert.equal(god.faith.of('tobias').stance, 'believer');
  assert.equal(stanceFor({ faith: BELIEVE_AT - 1, stance: 'curious' }), 'curious');
  assert.equal(stanceFor({ faith: 10, stance: 'follower' }), 'lapsed');
  // Told by the gifted one.
  const elda = person(g, 'elda', 40);
  g.bus.emit('god_told', { id: 'tobias', to: 'elda' });
  assert.ok(god.faith.of('elda').faith > 0);
});

test('never a child: no faith, no pilgrimage, no dream, no words', async () => {
  const g = world({ hour: 23 });
  const god = g.god;
  const pip = person(g, 'pip');
  god.faith.add(pip, 50);
  assert.equal(god.faith.of('pip').faith, 0);
  assert.equal(god.faith.entryFor(pip, { activity: 'wander' }, 13.5), null);
  pip.state = 'sleep';
  assert.equal(god.dreams.canDream(pip).ok, false);
  atTheShrine(g, pip);
  const r = await speak(g, pip, 'hello');
  assert.equal(r.ok, false);
});

test('followers decide for themselves; the faithful lean in, the fearful away; Lyra as anyone', () => {
  const g = world();
  const god = g.god;
  const aveline = person(g, 'aveline');
  const corran = person(g, 'corran', 20);
  god.faith.add(aveline, DECIDE_AT - 1);
  assert.equal(god.faith.decide(aveline, () => 0), null, 'not yet');
  god.faith.add(aveline, 10);
  assert.equal(god.faith.decide(aveline, () => 0.5), 'follow', 'awe at 49: yes on an even roll');
  assert.equal(god.faith.of('aveline').stance, 'follower');
  god.faith.add(corran, 50);
  // Fix round 2, item 5: a no is a refusal only with a reason (here, a wrong he knows of).
  assert.equal(god.faith.decide(corran, () => 0.5), null, 'with no reason, a no is "not yet"');
  god.faith.of('corran').decidedDay = 0;
  god.regard.addWrong('crows', 'corran');
  assert.equal(god.faith.decide(corran, () => 0.5), 'refuse', 'fear at 50: no on an even roll');
  assert.equal(god.faith.decide(corran, () => 0), null, 'a refusal stands for a few days');
  // Once a day.
  const wenna = person(g, 'wenna', 40);
  god.faith.add(wenna, 41);
  god.faith.decide(wenna, () => 0.99);
  assert.equal(god.faith.decide(wenna, () => 0), null);
  // Lyra: fix round 1 (item 13): the same threshold as anyone.
  const lyra = { id: 'lyra', name: 'Lyra', type: 'actor', profile: null };
  const f = new Faith(god);
  f.add(lyra, 60);
  assert.notEqual(f.decide(lyra, () => 0), null, 'Lyra at 60 decides, as anyone would');
});

test('the pool grows by five for each follower and shrinks when one lapses', () => {
  const g = world();
  const god = g.god;
  assert.equal(god.pool, POOL_START);
  const a = person(g, 'aveline');
  const b = person(g, 'bram', 20);
  god.faith.add(a, 60);
  god.faith.add(b, 60);
  god.faith.decide(a, () => 0);
  god.faith.decide(b, () => 0);
  assert.equal(god.pool, POOL_START + 2 * POOL_PER_FOLLOWER);
  god.faith.add(a, -50, 'talk');
  assert.equal(god.faith.of('aveline').stance, 'follower', 'talk alone never makes someone lapse (fix round 2)');
  god.faith.add(a, -50, 'wrong');
  assert.equal(god.faith.of('aveline').stance, 'lapsed');
  assert.equal(god.pool, POOL_START + POOL_PER_FOLLOWER);
});

test('the shrine is a place; followers pray there in the afternoon, the curious look once, a visit lasts', () => {
  const g = world({ hour: PRAY_HOURS[0] + 0.5 });
  const god = g.god;
  assert.ok(g.locations.get(SHRINE_PLACE), 'a named place');
  const bram = person(g, 'bram');
  god.faith.add(bram, 60);
  god.faith.decide(bram, () => 0);
  const e = god.faith.entryFor(bram, { activity: 'socialize' }, PRAY_HOURS[0] + 0.5);
  assert.equal(e.at, SHRINE_PLACE);
  assert.equal(e.activity, 'pray');
  assert.equal(god.faith.entryFor(bram, { activity: 'sleep' }, PRAY_HOURS[0] + 0.5), null, 'never instead of sleep');
  assert.equal(god.faith.entryFor(bram, { activity: 'work' }, 9), null, 'not in the morning');
  const mira = person(g, 'mira', 30);
  god.faith.add(mira, 25);
  assert.ok(god.faith.entryFor(mira, { activity: 'work' }, LOOK_HOURS[0] + 0.5), 'the curious go to look');
  // Arriving: a prayer the god hears, once a day; then they stay a while.
  atTheShrine(g, mira);
  assert.ok(atShrine(g, mira));
  const heard = [];
  g.bus.on('god_prayer', (p) => heard.push(p));
  god.update(1.1);
  assert.equal(heard.length, 1);
  assert.ok(god.prayers.length === 1 && god.prayers[0].text);
  god.update(1.1);
  assert.equal(heard.length, 1, 'once a day');
  assert.ok(god.faith.entryFor(mira, { activity: 'work' }, 16), 'still there: the visit lasts');
  assert.ok(typeof prayerFor(g, mira) === 'string');
});

test('words at the shrine: only there; kind words raise faith, harsh words lower it', async () => {
  const g = world();
  const god = g.god;
  const tobias = person(g, 'tobias');
  assert.equal((await speak(g, tobias, 'hello')).reason, 'not_here');
  atTheShrine(g, tobias);
  assert.equal(SHRINE_REACH > 0, true);
  assert.equal(tone('I will protect you').kind, 1);
  assert.equal(tone('Kneel and obey me').kind, -1);
  assert.ok(tone('Who are you?').ask);
  const before = god.faith.of('tobias').faith;
  const r = await speak(g, tobias, 'I will protect your fields. Thank you for coming.');
  assert.ok(r.ok && r.by === 'offline' && r.say);
  assert.ok(god.faith.of('tobias').faith > before);
  const mid = god.faith.of('tobias').faith;
  await speak(g, tobias, 'Kneel and obey me or suffer.');
  assert.ok(god.faith.of('tobias').faith < mid);
  assert.equal(god.talks.filter((t) => t.id === 'tobias').length, 4);
  assert.ok(offlineAnswer(g, { id: 'lyra' }, 'hello').say);
});

test('words at the shrine with a stand-in Claude: one call, its answer, its decision', async () => {
  const g = world();
  const god = g.god;
  const wenna = person(g, 'wenna');
  atTheShrine(g, wenna);
  god.faith.add(wenna, 40);
  const calls = [];
  g.brain.providers.current = () => ({ async complete(req) {
    calls.push(req);
    return { say: 'I remember the old songs. I will sing them for you.', thought: 'It came back.', faith_change: 12, decision: 'follow' };
  } });
  const r = await speak(g, wenna, 'Do you remember the songs?');
  assert.equal(calls.length, 1);
  assert.ok(/Wenna/.test(calls[0].rules) && /remember the songs/.test(calls[0].task));
  assert.equal(r.by, 'claude');
  assert.equal(god.faith.of('wenna').stance, 'follower');
  assert.ok(god.pool > POOL_START);
  // A wild number is clamped.
  g.brain.providers.current = () => ({ complete: async () => ({ say: 'Never.', thought: 'No.', faith_change: -999, decision: 'leave' }) });
  const r2 = await speak(g, wenna, 'Obey.');
  assert.equal(r2.delta, -15);
  assert.equal(god.faith.of('wenna').stance, 'refused');
});

test('dreams: at night, to someone asleep, a few a night, read when they wake', async () => {
  const g = world({ hour: 23 });
  const god = g.god;
  const people = ['tobias', 'bram', 'elda', 'mira', 'hobb'].map((id, i) => person(g, id, i * 20));
  for (const p of people) p.state = 'sleep';
  const awake = person(g, 'rowan', 200);
  awake.state = 'idle';
  assert.equal(god.dreams.canDream(awake).reason, 'awake');
  assert.equal(god.dreams.send(people[0], '').reason, 'empty');
  assert.ok(god.dreams.send(people[0], 'A light in the old wood, calling you to help.').ok);
  assert.equal(god.dreams.canDream(people[0]).reason, 'dreaming', 'one a night each');
  for (let i = 1; i < DREAMS_A_NIGHT; i++) assert.ok(god.dreams.send(people[i], 'Come to the stones.').ok);
  assert.equal(god.dreams.canDream(people[DREAMS_A_NIGHT]).reason, 'spent');
  // Morning: they wake and the dream is read.
  g.clock.hour = 7.5;
  people[0].state = 'idle';
  const read = [];
  g.bus.on('god_dream_read', (p) => read.push(p));
  god.dreams.update();
  await new Promise((r) => setImmediate(r));
  assert.equal(read.length, 1);
  assert.equal(read[0].by, 'offline');
  assert.ok(god.faith.of('tobias').faith > 0);
  // By day nobody can be sent one.
  assert.equal(god.dreams.canDream(people[3]).reason, 'day');
});

test('a dream with a stand-in Claude sends them to the shrine that morning', async () => {
  const g = world({ hour: 23 });
  const god = g.god;
  const mira = person(g, 'mira');
  mira.state = 'sleep';
  god.dreams.send(mira, 'The stones remember your mother.');
  g.brain.providers.current = () => ({ complete: async () => ({ wake: 'Mother? No. The stones.', thought: 'I have to see.', faith_change: 10, seek: true }) });
  g.clock.hour = 8.5;
  mira.state = 'idle';
  god.dreams.update();
  await new Promise((r) => setTimeout(r, 5));
  const rec = god.faith.of('mira');
  assert.equal(rec.seekDay, g.clock.day);
  assert.ok(god.faith.entryFor(mira, { activity: 'work' }, 9), 'she goes to look this morning');
});

test('step 2 is saved and restored (faith, dreams waiting, words, prayers, the pool)', () => {
  const g = world({ hour: 23 });
  const god = g.god;
  const a = person(g, 'aveline');
  const t = person(g, 'tobias', 20);
  person(g, 'pip', 40);
  god.faith.add(a, 60);
  god.faith.decide(a, () => 0);
  t.state = 'sleep';
  god.dreams.send(t, 'Come.');
  god.prayers.push({ id: 'aveline', text: 'Keep every flame lit.', day: 1 });
  const d = JSON.parse(JSON.stringify(god.serialize()));
  d.faith.people.push({ id: 'pip', faith: 80, stance: 'follower' }); // a tampered save
  const g2 = world({ hour: 23 });
  person(g2, 'aveline');
  person(g2, 'tobias', 20);
  person(g2, 'pip', 40);
  g2.god.deserialize(d);
  assert.equal(g2.god.faith.of('aveline').stance, 'follower');
  assert.equal(g2.god.pool, POOL_START + POOL_PER_FOLLOWER);
  assert.ok(g2.god.dreams.pending.has('tobias'));
  assert.equal(g2.god.prayers.length, 1);
  assert.equal(g2.god.faith.people.has('pip'), false, 'never a child');
  // A step 1 save (no faith) loads with the pool it had.
  const g3 = world();
  g3.god.deserialize({ pool: 30, gifts: [] });
  assert.equal(g3.god.pool, POOL_START);
});

test('the walk: a villager sent to pray reaches the shrine by the paths', () => {
  const g = world({ hour: 15.2 });
  const god = g.god;
  const c = g.locations.get(SHRINE_PLACE).center;
  const sq = g.locations.get('town_square').center;
  const p = g.pathfinder.find(sq.x, sq.y, c.x, c.y, { maxNodes: 20000 });
  assert.ok(p && p.length, 'a path from the square to the shrine');
  void god;
  void simStep;
});

// ---------------------------------------------------------------- the step 2 tester's findings

import { WORDS_GAIN_A_DAY } from '../src/god/faith.js';
import { shortName } from '../src/god/names.js';

test('finding 1: a pilgrim off screen is never set down at the shrine; they walk', () => {
  const g = world({ hour: 15.1 });
  const god = g.god;
  const bram = person(g, 'bram');
  god.faith.add(bram, 60);
  god.faith.decide(bram, () => 0);
  // The god watches the shrine; Bram is far away in the village.
  const s = god.shrine;
  g.camera.x = s.x - 200;
  g.camera.y = s.y - 120;
  g.god.active = true;
  for (let i = 0; i < 40; i++) simStep(g, 1 / 30);
  assert.ok(Math.hypot(bram.x - s.x, bram.y - s.y) > 300, `${Math.round(bram.x)},${Math.round(bram.y)} is not at the shrine yet`);
  assert.equal(bram.r?.key, 'vl:god-pray');
});

test('finding 2: a dead follower is no follower; the pool shrinks', () => {
  const g = world();
  const god = g.god;
  const mira = person(g, 'mira');
  god.faith.add(mira, 60);
  god.faith.decide(mira, () => 0);
  assert.equal(god.pool, 35);
  mira.dead = true;
  god.update(1.1);
  assert.deepEqual(god.faith.followers(), []);
  assert.equal(god.pool, 30);
});

test('finding 3: words raise faith at most WORDS_GAIN_A_DAY a day; gifts given over and over earn none', async () => {
  const g = world();
  const god = g.god;
  const bram = person(g, 'bram');
  atTheShrine(g, bram);
  for (let i = 0; i < 14; i++) await speak(g, bram, 'Thank you. I will protect you, friend.');
  assert.ok(god.faith.of('bram').faith <= WORDS_GAIN_A_DAY + 4 + 0.01, String(god.faith.of('bram').faith));
  const hobb = person(g, 'hobb', 30);
  for (let i = 0; i < 6; i++) {
    god.give(hobb, 'ward', 5);
    god.take(hobb, 0);
  }
  assert.equal(god.faith.of('hobb').faith, 0, 'give and take again and again earns nothing');
});

test('finding 5: a passer-by who knows nothing does not pray', () => {
  const g = world();
  const god = g.god;
  const sabeth = person(g, 'sabeth');
  atTheShrine(g, sabeth);
  god.update(1.1);
  assert.equal(god.prayers.length, 0);
  assert.equal(god.faith.of('sabeth').faith, 0);
});

test('finding 9: names without titles (Aveline, not Sister)', () => {
  assert.equal(shortName({ name: 'Sister Aveline' }), 'Aveline');
  assert.equal(shortName({ name: 'Captain Rowan Vale' }), 'Rowan');
  assert.equal(shortName({ name: 'Garrick "Gale" Hale' }), 'Garrick');
});

test('finding 10: an answer is not given to someone who left or was struck down meanwhile', async () => {
  const g = world();
  const god = g.god;
  const bram = person(g, 'bram');
  atTheShrine(g, bram);
  let release;
  g.brain.providers.current = () => ({ complete: () => new Promise((r) => (release = r)) });
  const p = speak(g, bram, 'Will you follow me?');
  bram.x += 600;
  release({ say: 'Yes.', thought: 'Yes.', faith_change: 15, decision: 'follow' });
  const r = await p;
  assert.equal(r.ok, false);
  assert.equal(god.faith.of('bram').faith, 0);
  assert.notEqual(god.faith.of('bram').stance, 'follower');
  // Down: no words at all.
  atTheShrine(g, bram);
  bram.downed = true;
  assert.equal((await speak(g, bram, 'hello')).reason, 'cannot');
});

test('finding 12: saying no again is not news; a card never makes a child a record; a cold dream is still felt', async () => {
  const g = world({ hour: 23 });
  const god = g.god;
  const corran = person(g, 'corran');
  god.regard.addWrong('door_mark', 'corran'); // fix round 2: a refusal needs a reason
  god.faith.add(corran, 50);
  assert.equal(god.faith.decide(corran, () => 0.99), 'refuse');
  g.clock.day += 5;
  assert.equal(god.faith.decide(corran, () => 0.99), null, 'still no, no notice');
  assert.equal(god.faith.peek('tansy'), null);
  const elda = person(g, 'elda', 30);
  elda.state = 'sleep';
  god.dreams.send(elda, 'Kneel and obey me or suffer.');
  g.clock.hour = 8;
  elda.state = 'idle';
  god.dreams.update();
  await new Promise((r) => setImmediate(r));
  assert.ok(god.faith.of('elda').faith > 0, 'she has felt something');
});

// ---------------------------------------------------------------- the weak spots fixed (round 18)

import { sheltered, QUIET_RADIUS } from '../src/god/shelter.js';
import { scanTarget } from '../src/entities/creature_ai.js';
import { spawnCreature } from '../src/entities/monsters.js';
import { GOD_RUMORS, HEARD_FAITH, credit } from '../src/god/gossip.js';
import { RUMOR_KINDS } from '../src/ai/social/rumors.js';
import { LYRA_HOURS } from '../src/god/faith.js';
import { GOD_LAYOUT, SETTINGS_LAYOUT, layoutFor, SETTING_ROWS } from '../src/ui/settings_panel.js';

test('the stones keep a pilgrim: no beast starts a fight with them on the road or near the shrine', () => {
  const g = world({ hour: 15.2 });
  const god = g.god;
  const bram = person(g, 'bram');
  const wolf = spawnCreature(g, 'wolf', bram.x + 40, bram.y);
  assert.equal(scanTarget(wolf, 200), bram, 'an ordinary walker is prey');
  bram.r = { ...(bram.r || {}), key: 'vl:god-pray' };
  assert.equal(sheltered(g, bram), true);
  assert.equal(scanTarget(wolf, 200), null, 'a pilgrim is left alone');
  bram.r.key = 'work@smithy';
  atTheShrine(g, bram);
  wolf.x = bram.x + 40;
  wolf.y = bram.y;
  assert.equal(sheltered(g, bram), true, `within ${QUIET_RADIUS} px of the shrine`);
  assert.equal(scanTarget(wolf, 200), null);
  void god;
});

test('Lyra goes to the stones in her own hour once she follows, and in the morning a dream sends her', () => {
  const g = world({ hour: 17.5 });
  const god = g.god;
  const lyra = { id: 'lyra', name: 'Lyra', type: 'actor', profile: null, x: 0, y: 0 };
  god.faith.add(lyra, 80);
  assert.equal(god.faith.lyraEntry(lyra, 17.5), null, 'not a follower yet');
  god.faith.of('lyra').stance = 'follower';
  const e = god.faith.lyraEntry(lyra, LYRA_HOURS[0] + 0.5);
  assert.equal(e.at, SHRINE_PLACE);
  assert.equal(e.god, true);
  assert.equal(god.faith.lyraEntry(lyra, LYRA_HOURS[0] + 0.6), e, 'the same entry for the hour (her day keeps it)');
  assert.equal(god.faith.lyraEntry(lyra, 12), null);
  god.faith.of('lyra').seekDay = g.clock.day;
  assert.equal(god.faith.lyraEntry(lyra, 9.5).at, SHRINE_PLACE);
  // On her way she is under the stones' quiet too.
  assert.equal(sheltered(g, { x: 0, y: 0, behavior: { own: { day: { entry: e } } } }), true);
});

test("the god in the village's talk: deeds become news; hearing it moves faith, once each", () => {
  const g = world();
  const god = g.god;
  for (const k of Object.keys(GOD_RUMORS)) assert.ok(RUMOR_KINDS[k], k);
  const added = [];
  const list = [];
  g.village = { rumors: { list }, addRumor: (kind, o) => {
    const r = { id: `r${list.length + 1}`, kind, victim: o.victim, heardBy: [...o.witnesses], valence: GOD_RUMORS[kind].valence };
    list.push(r);
    added.push(kind);
    return r;
  } };
  const tobias = person(g, 'tobias');
  const elda = person(g, 'elda', 30);
  elda.state = 'idle';
  god.give(tobias, 'fire', 10);
  assert.ok(added.includes('god_gift'), 'a gift is news');
  assert.ok(list[0].heardBy.includes('elda'), 'Elda saw it');
  const before = god.faith.of('elda').faith;
  credit(god);
  const after = god.faith.of('elda').faith;
  assert.ok(after >= before + HEARD_FAITH - 0.01, `${before} -> ${after}`);
  credit(god);
  assert.equal(god.faith.of('elda').faith, after, 'once for each piece of news');
  // Spread to someone else: they gain too.
  const mira = person(g, 'mira', 300);
  list[0].heardBy.push('mira');
  credit(god);
  assert.ok(god.faith.of('mira').faith > 0);
  god.take(tobias, 0);
  assert.ok(added.includes('god_taken'));
});

test("a god's Settings: no dying, finishers, stat points, weaves, touch, mission line or zoom; the stranger keeps all", () => {
  const keys = (L) => Object.values(L).flat().flatMap((gr) => gr.keys);
  const acts = (L) => Object.values(L).flat().flatMap((gr) => gr.actions || []);
  const god = keys(GOD_LAYOUT);
  for (const k of ['deathMode', 'finishers', 'touchScale', 'leftHanded', 'touchBuzz', 'aimGuideIdle', 'showQuestLine', 'zoom', 'voices', 'voiceVol', 'playerName', 'companionName']) assert.ok(!god.includes(k), k);
  for (const k of ['godName', 'cloudSave', 'yearDays', 'oldAge', 'musicVol', 'sfxVol', 'brain', 'modelTier', 'apiModel', 'villageAi', 'uiSize', 'reduceMotion', 'showFps', 'textSpeed', 'showThoughts']) assert.ok(god.includes(k), k);
  assert.ok(!acts(GOD_LAYOUT).some((a) => ['resetPoints', 'freePoints', 'trialMagic'].includes(a)));
  for (const k of god) assert.ok(keys(SETTINGS_LAYOUT).includes(k) || SETTING_ROWS[k], `${k} is a real setting`);
  assert.equal(layoutFor({ map: {}, god: { active: true } }), GOD_LAYOUT);
  assert.equal(layoutFor({ map: null, god: { active: false } }), GOD_LAYOUT, 'from the title: a new game is a god');
  assert.equal(layoutFor({ map: {}, god: { active: false } }), SETTINGS_LAYOUT, "an old save: the stranger's");
});
