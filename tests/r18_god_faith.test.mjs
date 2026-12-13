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

test('followers decide for themselves; the faithful lean in, the fearful away; Lyra wants more', () => {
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
  assert.equal(god.faith.decide(corran, () => 0.5), 'refuse', 'fear at 50: no on an even roll');
  assert.equal(god.faith.decide(corran, () => 0), null, 'a refusal stands for a few days');
  // Once a day.
  const wenna = person(g, 'wenna', 40);
  god.faith.add(wenna, 41);
  god.faith.decide(wenna, () => 0.99);
  assert.equal(god.faith.decide(wenna, () => 0), null);
  // Lyra: her own threshold.
  const lyra = { id: 'lyra', name: 'Lyra', type: 'actor', profile: null };
  const f = new Faith(god);
  f.add(lyra, 60);
  assert.equal(f.decide(lyra, () => 0), null, 'Lyra at 60 does not decide yet');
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
  god.faith.add(a, -50);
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
  assert.ok(/Wenna/.test(calls[0].task) && /remember the songs/.test(calls[0].task));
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
