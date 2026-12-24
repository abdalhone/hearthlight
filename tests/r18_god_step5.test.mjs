// The god game, step 5 (DESIGN §47): the hidden warnings (each findable by its own route; a
// find moves fear and faith, is told to the people the finder trusts and spreads by meeting;
// words, dreams, signs and gifts push back), backstories for every grown person, betrayal (a
// plan forming from its causes, its tells, its move on the stones, a weak betrayer failing and a
// strong one winning to the game-over ending), the village gathering to burn the shrine, the god
// with no shrine and its limits, winning back a place, never a child, saves from steps 1-4, and
// offline play and a stand-in Claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, step as simStep } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { God } from '../src/god/god.js';
import { GOD_RUMORS, credit } from '../src/god/gossip.js';
import { BACKSTORIES, backstoryOf, BENTS } from '../src/god/backstories.js';
import { WARNINGS, WARNING_IDS, FIND_RADIUS } from '../src/god/warnings.js';
import { LIE_THOUGHT, STONES_MAX } from '../src/god/betrayal.js';
import { SHRINELESS_POOL, SHRINELESS_LEVEL, GATHER_SECONDS, STATUE_COST } from '../src/god/uprising.js';
import { atShrine, speak } from '../src/god/talk.js';
import { COMPANION_ID } from '../src/core/constants.js';
import { readFileSync } from 'node:fs';

const T = 16;

function world({ hour = 12, level = 3, provider = null } = {}) {
  const g = makeGame({ hour });
  g.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => provider } };
  const toasts = [];
  g.ui = { toast: (t) => toasts.push(t) };
  g.toasts = toasts;
  const list = [];
  g.village = { rumors: { list }, addRumor: (kind, o) => {
    const r = { id: `r${list.length + 1}`, kind, victim: o.victim, beast: o.beast, heardBy: [...new Set([...(o.witnesses || []), o.victim].filter(Boolean))], valence: GOD_RUMORS[kind]?.valence ?? 0 };
    list.push(r);
    return r;
  } };
  g.god = new God(g);
  g.god.begin({ loaded: false });
  g.god.levels.setLevel(level);
  g.god.pool = 400;
  return g;
}

function person(g, id, { share = 0, power = 'lightning', faith = 50, stance = 'believer', fear = 0, x = 80 * T, y = 62 * T, kills = [] } = {}) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  const e = g.entities.add(new NPC(g, prof, { x, y }));
  e.state = 'idle';
  const f = g.god.faith.of(e.id);
  f.faith = faith;
  f.stance = stance;
  f.fear = fear;
  if (share) {
    g.god.pool = 400;
    const r = g.god.give(e, power, share);
    assert.ok(r.ok, `gift to ${id}: ${r.reason}`);
    f.faith = faith;
    f.fear = fear;
  }
  if (kills.length) {
    g.god.hunts.grantKills(e, kills); // fix round 1: the vessel and the levels the kills brought
  }
  return e;
}

const DT = 1 / 30;
function tick(g, seconds) {
  for (let t = 0; t < seconds; t += 0.5) g.god.update(0.5);
}
function at(e, p) {
  e.x = p.x;
  e.y = p.y;
}

// ---------------------------------------------------------------- backstories

test('backstories: every grown person has one with good and bad, needs and wants that bear on the god; never a child', () => {
  const grown = NPC_PROFILES.filter((p) => p.age >= 16).map((p) => p.id);
  assert.ok(grown.length >= 15);
  for (const id of [...grown, COMPANION_ID]) {
    const b = backstoryOf(id);
    assert.ok(b, `a backstory for ${id}`);
    for (const k of ['line', 'need', 'want', 'good', 'bad', 'lean']) assert.ok(String(b[k]).length > 8 || k === 'lean', `${id}.${k}`);
    for (const k of BENTS) assert.ok(b.bent[k] >= 0 && b.bent[k] <= 1, `${id} bent ${k}`);
    for (const t of b.trusts) assert.ok(grown.includes(t) || t === COMPANION_ID, `${id} trusts only grown people (${t})`);
  }
  for (const p of NPC_PROFILES.filter((q) => q.age < 16)) assert.equal(backstoryOf(p.id), null, `no backstory for the child ${p.id}`);
  // Different kinds of people: the desperate, the devout, the proud, the afraid, the ambitious.
  const leans = new Set(Object.values(BACKSTORIES).map((b) => b.lean));
  for (const k of ['desperate', 'devout', 'proud', 'afraid', 'ambitious']) assert.ok(leans.has(k), k);
});

// ---------------------------------------------------------------- the warnings, each by its own route

test('warnings: seven of them in the lore; fix round 4: only three in the world (the vale keeps its tiles)', () => {
  const g = world();
  assert.equal(WARNING_IDS.length, 7);
  for (const id of WARNING_IDS) {
    const W = WARNINGS[id];
    if (W.old) {
      assert.ok(!g.entities.get(`god_warn_${id}`), `${id} is an old tale now, not in the world`);
      continue;
    }
    const p = g.god.warnings.spotOf(id);
    assert.ok(p && Number.isFinite(p.x), `${id} has a place`);
    if (!W.nearBoss || g.god.warnings.spotOf(id)) assert.ok(g.entities.get(`god_warn_${id}`) || W.nearBoss, `${id} is in the world`);
  }
  assert.equal(WARNING_IDS.filter((id) => !WARNINGS[id].old).length, 3);
  assert.ok(g.god.warnings.spotOf('marked_bones').y < 0, 'the bones lie in the wood north of the vale');
});

test('warnings: the priest\'s notes found at work (Aveline in her chapel), by standing near them', () => {
  const g = world();
  const av = person(g, 'aveline', { faith: 30 });
  g.god.warnings.rand = () => 0;
  at(av, g.god.warnings.spotOf('priest_notes'));
  tick(g, 1.5);
  assert.equal(g.god.warnings.found.priest_notes?.by, 'aveline');
  assert.equal(g.god.warnings.knows('aveline').priest_notes, 'found');
});

test('warnings: fix round 4: the carving under the altar is an old tale, never found kneeling at the stones', () => {
  const g = world();
  const hobb = person(g, 'hobb', { faith: 40, stance: 'follower' });
  g.god.warnings.rand = () => 0;
  assert.equal(g.god.warnings.atStones(hobb), false);
  assert.ok(!g.god.warnings.found.shrine_carving);
});

test('warnings: fix round 4: no funeral finds a grave; the waystone only on a hunt while the Bone Warden lives, by a seeker or rarely', () => {
  const g = world();
  const petra = person(g, 'petra', { faith: 10 });
  g.god.warnings.rand = () => 0;
  g.bus.emit('funeral', { about: 'x', mourners: ['petra'] });
  assert.ok(!g.god.warnings.found.taken_grave, 'the grave behind the chapel is an old tale now');
  void petra;
  // The waystone: planDay never sends anyone while its guardian lives.
  const hess = person(g, 'hess', { share: 50, faith: 90, stance: 'follower' });
  g.clock.day = 4;
  for (let i = 0; i < 5; i++) g.god.warnings.planDay();
  assert.ok(!g.god.warnings.errands.some((x) => x.warn === 'waystone'), 'no errand to the guarded waystone');
  // A hunt at its edge: a hunter, no seeker, reads it only rarely (HUNT_FIND).
  g.god.warnings.rand = () => 0.5;
  g.god.hunts.list.push({ n: 99, boss: 'bone_warden', members: ['hess'], done: false, phase: 'edge', fled: [], dead: [], log: [] });
  g.bus.emit('god_hunt', { n: 99, boss: 'bone_warden', phase: 'edge' });
  assert.ok(!g.god.warnings.found.waystone, 'her mind is on the fight');
  g.god.warnings.rand = () => 0;
  g.bus.emit('god_hunt', { n: 99, boss: 'bone_warden', phase: 'edge' });
  assert.equal(g.god.warnings.found.waystone?.by, 'hess', 'but now and then');
  void hess;
});

test('warnings: fix round 4: Wenna\'s verse is an old tale; she does not sing it', () => {
  const g = world();
  const wenna = person(g, 'wenna', { faith: 30 });
  g.god.warnings.rand = () => 0;
  assert.equal(g.god.warnings.remember(wenna, 1), false);
  assert.ok(!g.god.warnings.knows('wenna').wenna_verse);
});

test('warnings: fix round 4: ordinary people never go looking (no errand after a raid, none for the curious); a seeker searches', () => {
  const g = world();
  const elda = person(g, 'elda', { faith: 20 });
  const wys = person(g, 'wys', { faith: 20, x: 90 * T });
  const pip = person(g, 'pip', { faith: 0, stance: 'unaware', x: 70 * T });
  const av = person(g, 'aveline', { faith: 20, x: 84 * T });
  g.clock.day = 3;
  g.god.warnings.rand = () => 0;
  g.god.seekers.rand = () => 0;
  g.bus.emit('god_raid', { species: 'wolf', n: 3 });
  const out = g.god.warnings.planDay();
  assert.ok(!out.some((x) => x.warn === 'marked_bones' && ['wys', 'rowan'].includes(x.id)), 'the watch does not follow the pack to the bones');
  for (const x of g.god.warnings.errands) assert.ok(g.god.seekers.is(x.id), `only seekers search (${x.id})`);
  assert.ok(!g.god.warnings.errands.some((x) => x.id === 'pip'), 'never a child on an errand');
  const mine = g.god.warnings.errands.find((x) => x.id === 'aveline');
  assert.ok(mine && mine.search, 'the chapel keeper sets out to search');
  // The day's errand takes her there; arriving, she searches (and with rand 0, finds it).
  g.clock.hour = mine.from;
  const entry = g.god.warnings.entryFor(av, { activity: 'work' }, mine.from);
  assert.ok(entry?.spot && entry.vl.startsWith('god-warn'), 'she walks there (a god- road always walks)');
  at(av, entry.spot);
  g.god.warnings.update(1.1);
  assert.equal(g.god.warnings.found[mine.warn]?.by, 'aveline');
  assert.equal(g.god.warnings.find(pip, 'priest_notes'), null, 'a child never finds one');
  void elda;
  void wys;
});

test('warnings: a find moves fear and faith by nature (the devout less), is noticed, thought about, and told only to the trusted by meeting', () => {
  const g = world();
  const corran = person(g, 'corran', { faith: 50 });
  const bram = person(g, 'bram', { faith: 90, stance: 'follower', x: 60 * T });
  const wenna = person(g, 'wenna', { faith: 40, x: 120 * T });
  g.god.regard.addWrong('crows', 'corran'); // fear sticks only for someone who knows a wrong (fix round 2)
  g.god.regard.addWrong('crows', 'bram');
  g.god.warnings.find(corran, 'marked_bones', 'by chance');
  g.god.warnings.find(bram, 'marked_bones', 'by chance');
  const fc = g.god.faith.of('corran');
  const fb = g.god.faith.of('bram');
  assert.ok(fc.fear > fb.fear, `the afraid fear it more (${fc.fear} > ${fb.fear})`);
  assert.ok(g.toasts.some((t) => /found bones with a mark/i.test(t)), 'the god sees a notice');
  assert.ok(g.god.thoughts.get('corran')?.thought, 'they think about it');
  assert.ok(g.god.log.some((l) => l.kind === 'warning'));
  // Fix round 4: not village news; Corran tells Wenna (whom he trusts) when they meet, and only then.
  assert.ok(!g.village.rumors.list.some((x) => x.kind === 'god_warn_marked_bones'), 'not news for the whole village');
  g.god.warnings.update(1.1);
  assert.ok(!g.god.warnings.knows('wenna').marked_bones, 'not told from across the village');
  wenna.x = corran.x + 40;
  wenna.y = corran.y;
  g.god.warnings.update(1.1);
  assert.equal(g.god.warnings.knows('wenna').marked_bones, 'heard', 'told when they meet');
});

test('warnings: words, dreams, signs and gifts push back on the fear, or make it worse', () => {
  const g = world();
  const tob = person(g, 'tobias', { faith: 50, fear: 40 });
  g.god.regard.addWrong('crows', 'tobias'); // fix round 2: a warning bites only on someone who knows a wrong
  g.god.warnings.find(tob, 'taken_grave');
  const f0 = g.god.faith.of('tobias').fear;
  g.god.warnings.onWords(tob, 'I will keep you safe. I am your friend.');
  assert.ok(g.god.faith.of('tobias').fear < f0, 'kind words soothe');
  const f1 = g.god.faith.of('tobias').fear;
  g.god.warnings.onDream(tob, 'Kneel and obey me or suffer.');
  assert.ok(g.god.faith.of('tobias').fear > f1, 'a hard dream proves it');
  const f2 = g.god.faith.of('tobias').fear;
  g.god.warnings.onSign(tob, true);
  assert.ok(g.god.faith.of('tobias').fear > f2, 'an ominous sign proves it');
  const f3 = g.god.faith.of('tobias').fear;
  g.god.warnings.onSign(tob, false);
  assert.ok(g.god.faith.of('tobias').fear < f3, 'a wonder eases it');
  // Someone who knows nothing: no change.
  const mira = person(g, 'mira', { faith: 50, fear: 10 });
  g.god.warnings.onWords(mira, 'I am your friend');
  assert.equal(g.god.faith.of('mira').fear, 10);
});

// ---------------------------------------------------------------- betrayal

function strongRowan(g, o = {}) {
  g.god.regard.addWrong('door_mark', 'rowan'); // fix round 2: a betrayer needs a real reason
  return person(g, 'rowan', { share: 100, faith: 45, stance: 'follower', fear: 60, kills: ['varek', 'greyjaw', 'mother_of_slimes'], ...o });
}

test('betrayal: a plan forms from its causes (strength, ambition, fear, the warnings); the devout and the weak do not plan', () => {
  const g = world({ level: 4 });
  const rowan = strongRowan(g);
  g.god.warnings.find(rowan, 'marked_bones');
  g.god.warnings.find(rowan, 'priest_notes');
  g.god.faith.of('rowan').faith = 45;
  const bram = person(g, 'bram', { share: 100, faith: 95, stance: 'follower', x: 70 * T });
  const wys = person(g, 'wys', { share: 0, faith: 40, stance: 'follower', fear: 80, x: 90 * T });
  const B = g.god.betrayal;
  assert.ok(B.motiveOf(rowan).motive >= 0.6, `Rowan's motive ${B.motiveOf(rowan).motive}`);
  assert.ok(B.motiveOf(bram).motive < 0.45, `Bram's ${B.motiveOf(bram).motive}`);
  assert.equal(B.eligible(wys), false, 'no power, no plan to kill a god');
  B.morning();
  assert.equal(B.plotOf('rowan')?.stage, 'brooding');
  assert.equal(B.plotOf('bram'), null);
  // Hidden: nothing in the log, no toast says it.
  assert.ok(!g.god.log.some((l) => /plan|betray/i.test(l.text)));
  assert.ok(!g.toasts.some((t) => /plan|betray/i.test(t)));
  // Never a child, never Lyra.
  const pip = person(g, 'pip', { faith: 0, stance: 'unaware', x: 50 * T });
  assert.equal(B.eligible(pip), false);
  assert.equal(B.force(pip), null);
});

test('betrayal: the tells — a dream refused, a lie at the stones, a visit to a warning, talk with allies, a ward carried', async () => {
  const g = world({ level: 4, hour: 12 });
  const rowan = strongRowan(g);
  g.god.warnings.find(rowan, 'marked_bones');
  const wys = person(g, 'wys', { faith: 30, stance: 'believer', fear: 70, x: 90 * T });
  g.god.warnings.find(wys, 'taken_grave');
  const B = g.god.betrayal;
  const p = B.force(rowan, 'brooding');
  // A dream refused: they wake with nothing, and faith does not move.
  const f0 = g.god.faith.of('rowan').faith;
  const r = await g.god.dreams.wake(rowan, { text: 'Come to me, my captain.', night: 'n' });
  assert.equal(r.refused, true);
  assert.equal(g.god.faith.of('rowan').faith, f0);
  assert.ok(g.god.log.some((l) => /said nothing of your dream/.test(l.text)));
  // A lie at the stones: warm words, a guarded thought, and nothing moves.
  at(rowan, { x: g.god.shrine.x, y: g.god.shrine.y + 10 });
  assert.ok(atShrine(g, rowan));
  const s = await speak(g, rowan, 'Are you loyal to me?');
  assert.ok(s.ok);
  assert.ok(s.thought.startsWith(LIE_THOUGHT.split(' It cannot')[0]), 'fix round 1: the lie\'s thought carries their reason'); // item 14
  assert.equal(s.delta, 0);
  assert.equal(p.lies, 1);
  // Next day: gathering — a visit to a warning, allies chosen (offline: the afraid who know).
  g.clock.day += 1;
  B.gather(p, rowan);
  assert.equal(p.stage, 'gathering');
  assert.ok(g.god.warnings.errands.some((x) => x.id === 'rowan' && x.warn === 'marked_bones'), 'he goes to look at the bones again');
  assert.deepEqual(p.allies, ['wys']);
  const meet = B.entryFor(rowan, { activity: 'patrol' }, 18.5);
  assert.ok(meet && /calling on Wys/.test(meet.doing), 'he calls on Wys in the evening');
  // Armed: the ward on his card.
  assert.equal(B.wardOf('rowan'), null);
  B.arm(p, rowan);
  assert.match(B.wardOf('rowan'), /iron and salt/);
});

test('betrayal: a weak betrayer comes to the stones and fails; exposed, they never follow again', () => {
  const g = world({ level: 3 });
  const tilly = person(g, 'tilly', { share: 25, faith: 40, stance: 'follower', fear: 30 });
  const B = g.god.betrayal;
  const p = B.force(tilly, 'moving');
  assert.equal(p.stage, 'moving');
  at(tilly, { x: g.god.shrine.x, y: g.god.shrine.y + 12 });
  tick(g, 1);
  assert.equal(p.stage, 'fight');
  assert.ok(g.toasts.some((t) => /has come to the stones/.test(t)), 'the god sees it at the stones');
  tick(g, STONES_MAX + 2);
  assert.ok(p.done && (p.outcome === 'spent' || p.outcome === 'failed'), `outcome ${p.outcome}`);
  assert.equal(g.god.ended, null, 'the god lives');
  assert.ok(B.exposed.tilly);
  assert.equal(g.god.faith.of('tilly').stance, 'refused');
  g.god.faith.of('tilly').faith = 90;
  assert.equal(g.god.faith.decide(tilly, () => 0), null, 'a betrayer never decides to follow again');
});

test('betrayal: a strong betrayer wins: the stones break with the god in them — the game is over', () => {
  const g = world({ level: 4 });
  const rowan = strongRowan(g);
  g.god.hunts.vessels.get('rowan').souls.push('varek');
  const wys = person(g, 'wys', { faith: 30, fear: 70, x: g.god.shrine.x + 30, y: g.god.shrine.y + 30 });
  const B = g.god.betrayal;
  let fallen = null;
  g.bus.on('god_fallen', (x) => (fallen = x));
  const p = B.force(rowan, 'moving', ['wys']);
  at(rowan, { x: g.god.shrine.x, y: g.god.shrine.y + 12 });
  tick(g, 1);
  assert.equal(p.stage, 'fight');
  tick(g, STONES_MAX);
  assert.equal(p.outcome, 'won');
  assert.ok(g.god.ended && g.god.ended.by === 'rowan');
  assert.equal(fallen?.by, 'rowan');
  assert.equal(g.god.stepsPerFrame(), 0, 'the world stops');
  const d = g.god.serialize();
  assert.equal(d.ended.by, 'rowan', 'the ending is saved');
  void wys;
});

test('betrayal: the god meets it through its followers and its power — taking the gift back, defenders and a bolt turn a strong-enough betrayer', () => {
  const g = world({ level: 4 });
  const hess = person(g, 'hess', { share: 50, faith: 45, stance: 'follower', fear: 50, kills: ['mother_of_slimes'] });
  const bram = person(g, 'bram', { share: 100, power: 'strength', faith: 95, stance: 'follower', x: g.god.shrine.x - 30, y: g.god.shrine.y + 20 });
  const hobb = person(g, 'hobb', { share: 50, faith: 90, stance: 'follower', x: g.god.shrine.x + 30, y: g.god.shrine.y + 20 });
  const B = g.god.betrayal;
  const p = B.force(hess, 'moving');
  at(hess, { x: g.god.shrine.x, y: g.god.shrine.y + 12 });
  tick(g, 1);
  const s0 = B.strikeOf(p, hess);
  g.god.take(hess);
  assert.ok(B.strikeOf(p, hess) < s0, 'taking back the gift weakens the strike');
  const called = B.callDefenders();
  assert.ok(called.includes('bram') && called.includes('hobb'));
  assert.ok(!called.includes('hess'));
  const ent = B.defendEntry(bram);
  assert.ok(ent && ent.vl.startsWith('god-defend'));
  // A bolt within reach stuns and hurts.
  B.onSign({ sign: 'bolt', x: hess.x, y: hess.y });
  assert.ok(p.fight.stun >= 5);
  tick(g, STONES_MAX + 2);
  assert.ok(p.outcome === 'failed' || p.outcome === 'spent', `outcome ${p.outcome}`);
  assert.equal(g.god.ended, null);
});

test('betrayal: with a stand-in Claude, the decision in the band is Claude\'s; the lie at the stones is written knowing the plan', async () => {
  const tasks = [];
  const provider = { complete: async ({ task, schema }) => {
    tasks.push(task);
    if (schema.properties.choice) return { choice: schema.properties.choice.enum.includes('betray') ? 'betray' : schema.properties.choice.enum[0], say: '…', thought: 'I will take it first.' };
    if (schema.properties.allies) return { allies: ['nobody-real'], thought: 'Alone.' };
    if (schema.properties.faith_change) return { say: 'I am yours, always.', thought: 'Liar. I am lying.', faith_change: 15, decision: 'follow' };
    return { thought: 'Hm.', say: 'Hm.' };
  } };
  const g = world({ level: 4, provider });
  const garrick = person(g, 'garrick', { share: 50, faith: 40, stance: 'follower', fear: 40 });
  const B = g.god.betrayal;
  const m = B.motiveOf(garrick).motive;
  assert.ok(m >= 0.45 && m <= 0.8, `in the band: ${m}`);
  assert.equal(B.decide(garrick, B.motiveOf(garrick)), 'asking');
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(B.plotOf('garrick'), 'Claude chose betray');
  at(garrick, { x: g.god.shrine.x, y: g.god.shrine.y + 10 });
  const f0 = g.god.faith.of('garrick').faith;
  const s = await speak(g, garrick, 'Do you love me?');
  assert.equal(s.by, 'claude');
  assert.ok(tasks.some((t) => /secretly decided to come back to these stones/.test(t)), 'Claude knows the plan');
  assert.equal(g.god.faith.of('garrick').faith, f0, 'the game decides: nothing moves');
  assert.equal(g.god.faith.of('garrick').stance, 'follower');
  // Allies Claude names must be real candidates.
  g.clock.day += 1;
  B.gather(B.plotOf('garrick'), garrick);
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(B.plotOf('garrick').allies.every((id) => g.entities.get(id)));
});

// ---------------------------------------------------------------- the temple destroyed

function frightenedVillage(g) {
  const ids = ['aveline', 'rowan', 'alder', 'petra', 'corran', 'tobias', 'elda', 'mira'];
  const out = ids.map((id, i) => person(g, id, { faith: 20, stance: 'curious', fear: 60, x: (76 + i * 2) * T, y: 60 * T }));
  for (const e of out) g.god.warnings.heard(e.id, 'taken_grave');
  // Fix round 2: the village burns the stones for what it knows the god did (a bolt on a house).
  const w = g.god.regard.addWrong('bolt_house', 'aveline');
  for (const e of out) if (!w.knows.includes(e.id)) w.knows.push(e.id);
  g.god.warnings.found.taken_grave = { by: 'aveline', day: 1, how: 'x', finders: ['aveline'] };
  return out;
}

test('the burning: enough of the village believes; Aveline leads them with torches; the stones fall; the god has no shrine', () => {
  const g = world({ level: 4, hour: 18 });
  const crowd = frightenedVillage(g);
  const hobb = person(g, 'hobb', { share: 25, faith: 90, stance: 'follower', x: 70 * T });
  const U = g.god.uprising;
  assert.ok(g.god.warnings.villageBelief().ratio >= 0.5);
  const r = U.check();
  assert.equal(r.decided, 'burn');
  const B = U.active();
  assert.equal(B.leader, 'aveline');
  assert.ok(!B.crowd.includes('hobb'), 'the faithful who do not believe it stay out');
  assert.ok(g.toasts.some((t) => /gathering at the chapel with torches/.test(t)));
  const ent = U.entryFor(crowd[1], { activity: 'work' }, 18);
  assert.equal(ent.at, 'chapel');
  tick(g, GATHER_SECONDS + 1);
  assert.equal(B.phase, 'march');
  for (const e of crowd) at(e, U.entryFor(e, {}, 18).spot);
  tick(g, 1);
  assert.equal(B.phase, 'burn');
  tick(g, 60);
  assert.equal(B.outcome, 'fell');
  assert.equal(g.god.shrineless, true);
  assert.ok(g.god.shrine.broken);
  // Its limits: held at level 2, a smaller pool, no signs, no pilgrims, nobody "at the stones".
  assert.equal(g.god.levels.info.n, SHRINELESS_LEVEL);
  g.god.recountPool();
  assert.ok(g.god.pool <= SHRINELESS_POOL);
  assert.equal(g.god.signs.check('wind').reason, 'shrine');
  assert.equal(g.god.faith.entryFor(hobb, { activity: 'work' }, 15.5), null, 'no pilgrims');
  at(hobb, { x: g.god.shrine.x, y: g.god.shrine.y + 8 });
  assert.equal(atShrine(g, hobb), false, 'no words at the stones');
  hobb.state = 'sleep';
  g.clock.hour = 23;
  assert.ok(g.clock.isNight);
  assert.ok(g.god.dreams.canDream(hobb).ok, `dreams still reach them (${g.god.dreams.canDream(hobb).reason})`);
  // The god lives on.
  assert.equal(g.god.ended, null);
});

test('the burning: followers called to stand and signs break the crowd\'s nerve; words send one home; the stones stand', () => {
  const g = world({ level: 4, hour: 18 });
  const crowd = frightenedVillage(g);
  const bram = person(g, 'bram', { share: 50, faith: 95, stance: 'follower', x: g.god.shrine.x - 20, y: g.god.shrine.y + 20 });
  const hobb = person(g, 'hobb', { share: 25, faith: 90, stance: 'follower', x: g.god.shrine.x + 20, y: g.god.shrine.y + 20 });
  const U = g.god.uprising;
  U.check();
  const B = U.active();
  B.phase = 'burn';
  for (const e of crowd) at(e, U.entryFor(e, {}, 18).spot);
  const called = g.god.betrayal.callDefenders();
  assert.ok(called.includes('bram') && called.includes('hobb'));
  U.rand = () => 0;
  const said = U.onWords(crowd[3], 'Please, go home. I will keep you safe.');
  assert.equal(said, 'left');
  U.onSign({ sign: 'crows', x: g.god.shrine.x, y: g.god.shrine.y });
  tick(g, 40);
  assert.equal(B.outcome, 'broke', `outcome ${B.outcome}, nerve ${B.nerve}, stones ${B.stones}`);
  assert.equal(g.god.shrineless, false);
  assert.ok(B.stones > 0);
  void bram;
  void hobb;
});

test('no shrine: a follower raises a new altar (a dream can ask it); pilgrims go there; the limits lift', async () => {
  const g = world({ level: 4, hour: 8 });
  const bram = person(g, 'bram', { faith: 90, stance: 'follower' });
  g.god.shrineless = true;
  g.god.shrine.broken = true;
  g.god.recountPool();
  assert.equal(g.god.uprising.onDream(bram, 'Raise me an altar by your door.'), true);
  const plan = g.god.uprising.maybeAltar(true);
  assert.equal(plan.id, 'bram');
  const ent = g.god.uprising.entryFor(bram, {}, plan.from);
  assert.ok(ent.vl === 'god-altar');
  at(bram, { x: plan.x, y: plan.y + 10 });
  g.clock.hour = plan.from + 2;
  tick(g, 1);
  assert.equal(g.god.seat?.kind, 'altar');
  assert.equal(g.god.shrineless, false);
  assert.ok(g.entities.get('god_altar'));
  assert.equal(g.god.levels.info.n, 4, 'the level is its own again');
  const pray = g.god.faith.entryFor(bram, { activity: 'work' }, 15.5);
  assert.equal(pray.at, 'god_seat');
  at(bram, g.locations.get('god_seat').center);
  assert.ok(atShrine(g, bram), 'words at the new place');
});

test('no shrine: claim a statue for might; or the followers raise the old stones again', () => {
  const g = world({ level: 4 });
  const hobb = person(g, 'hobb', { faith: 90, stance: 'follower' });
  const bram = person(g, 'bram', { faith: 90, stance: 'follower' });
  g.god.shrineless = true;
  g.god.shrine.broken = true;
  const green = g.god.statues.find((s) => s.key === 'green');
  const shrineSt = g.god.statues.find((s) => s.key === 'shrine_w');
  assert.equal(g.god.uprising.claimStatue(shrineSt).ok, false, 'not a broken statue at the stones');
  g.god.levels.might = 0;
  assert.equal(g.god.uprising.claimStatue(green).reason, 'might');
  g.god.levels.might = STATUE_COST;
  assert.ok(g.god.uprising.claimStatue(green).ok);
  assert.equal(g.god.seat.kind, 'statue');
  assert.equal(g.god.shrineless, false);
  // The old stones raised again.
  const g2 = world({ level: 4, hour: 10 });
  const a = person(g2, 'hobb', { faith: 90, stance: 'follower' });
  const b = person(g2, 'bram', { faith: 90, stance: 'follower' });
  g2.god.shrineless = true;
  g2.god.shrine.broken = true;
  assert.ok(g2.god.uprising.askRaise().ok);
  for (const e of [a, b]) at(e, g2.god.uprising.entryFor(e, {}, 10).spot);
  tick(g2, 210);
  assert.equal(g2.god.shrine.broken, false);
  assert.equal(g2.god.shrineless, false);
  void hobb;
  void bram;
});

// ---------------------------------------------------------------- saves

test('saves: step 5 round-trips (warnings, plans, the broken stones, the seat); step 1-4 saves load with none of it', () => {
  const g = world({ level: 4 });
  const rowan = strongRowan(g);
  g.god.warnings.find(rowan, 'marked_bones');
  g.god.betrayal.force(rowan, 'armed');
  g.god.shrineless = true;
  g.god.shrine.broken = true;
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world({ level: 4 });
  strongRowan(g2);
  g2.god.deserialize(d);
  g2.god.begin({ loaded: true });
  assert.equal(g2.god.warnings.found.marked_bones.by, 'rowan');
  assert.equal(g2.god.betrayal.plotOf('rowan').stage, 'armed');
  assert.equal(g2.god.shrineless, true);
  assert.ok(g2.god.shrine.broken);
  for (const old of [{ pool: 30, gifts: [] }, { pool: 30, gifts: [], faith: { people: [] } }, { pool: 40, gifts: [], faith: { people: [] }, levels: { renown: 50, might: 10 } }, { pool: 40, gifts: [], faith: { people: [] }, levels: { renown: 300, might: 10 }, hunts: { list: [] }, bossTalk: {} }]) {
    const g3 = world();
    g3.god.deserialize(old);
    assert.equal(g3.god.warnings.foundCount(), 0);
    assert.equal(g3.god.betrayal.active().length, 0);
    assert.equal(g3.god.shrineless, false);
    assert.equal(g3.god.ended, null);
  }
});

test('saves: a child is never in a warning, a plan or a crowd, whatever a save says', () => {
  const g = world();
  person(g, 'pip', { faith: 0, stance: 'unaware' });
  g.god.warnings.deserialize({ found: { child_drawing: { by: 'pip', day: 1 } }, people: { pip: { child_drawing: 'found' } }, errands: [{ id: 'pip', warn: 'marked_bones', day: 1, from: 9, to: 11 }] });
  assert.equal(g.god.warnings.found.child_drawing, undefined);
  assert.deepEqual(g.god.warnings.knows('pip'), {});
  assert.equal(g.god.warnings.errands.length, 0);
  g.god.betrayal.deserialize({ plots: [{ n: 1, id: 'pip', stage: 'armed', allies: [] }] });
  assert.equal(g.god.betrayal.active().length, 0);
});

test('offline: a whole week with the god quiet runs, finds things by itself and never sends a child', () => {
  const g = world({ level: 3, hour: 6 });
  for (const id of ['aveline', 'hobb', 'hess', 'tobias', 'wys', 'elda', 'wenna']) person(g, id, { faith: 30, x: (70 + Math.random() * 20) * T });
  person(g, 'pip', { faith: 0, stance: 'unaware' });
  g.god.warnings.rand = (() => {
    let s = 7;
    return () => ((s = (s * 16807) % 2147483647) / 2147483647);
  })();
  for (let d = 2; d < 9; d++) {
    g.clock.day = d;
    g.clock.hour = 8;
    g.god.warnings.update(1.1);
  }
  assert.ok(g.god.warnings.errands.length > 0, 'people come upon things in their own days');
  assert.ok(g.god.warnings.errands.every((x) => x.id !== 'pip'));
  void simStep;
  void DT;
  void FIND_RADIUS;
});

// ---------------------------------------------------------------- the step 5 tester's findings

import { lieFor, LIES_ASKED, OPEN_WORDS } from '../src/god/betrayal.js';
import { CROWD_ANSWERS } from '../src/god/talk.js';
import { why } from '../src/god/view3.js';

test('finding 1: with no shrine every sign is refused, and says why', () => {
  const g = world({ level: 4 });
  g.god.shrineless = true;
  for (const id of ['candles', 'wind', 'crows', 'bolt', 'well', 'statue_turn']) assert.equal(g.god.signs.check(id, g.god.statues[2]).reason, 'shrine', id);
  assert.match(why({ ok: false, reason: 'shrine' }), /no shrine/);
});

test('finding 5 and 6: the lie answers a question as a denial; at the stones to break them, no more lying', async () => {
  assert.ok(LIES_ASKED.includes(lieFor('Do you mean me harm, Alder?', () => 0)));
  assert.ok(!/of course i will/i.test(LIES_ASKED.join(' ')));
  const g = world({ level: 3 });
  const tilly = person(g, 'tilly', { share: 25, faith: 40, stance: 'follower' });
  const p = g.god.betrayal.force(tilly, 'moving');
  at(tilly, { x: g.god.shrine.x, y: g.god.shrine.y + 10 });
  tick(g, 1);
  assert.equal(p.stage, 'fight');
  const s = await speak(g, tilly, 'Stop this, Tilly.');
  assert.ok(OPEN_WORDS.includes(s.say), s.say);
  assert.equal(s.delta, 0);
});

test('finding 7: pronouns by person (Bram is he, Hess is she), and no "Tilly struck until Tilly"', () => {
  const g = world({ level: 5 });
  const bram = person(g, 'bram', { share: 25, faith: 40, stance: 'follower' });
  g.god.betrayal.force(bram, 'moving');
  at(bram, { x: g.god.shrine.x, y: g.god.shrine.y + 10 });
  tick(g, 1);
  assert.ok(g.toasts.some((t) => /He means to break you/.test(t)), g.toasts.join(' | '));
  tick(g, 60);
  assert.ok(!g.god.log.some((l) => /Bram struck until Bram/.test(l.text)));
});

test('finding 8: a follower raising an altar builds it even while the stones are being raised', () => {
  const g = world({ level: 4, hour: 10 });
  const bram = person(g, 'bram', { faith: 90, stance: 'follower' });
  person(g, 'hobb', { faith: 90, stance: 'follower' });
  g.god.shrineless = true;
  g.god.shrine.broken = true;
  assert.ok(g.god.uprising.askRaise().ok);
  const plan = g.god.uprising.maybeAltar(true);
  assert.equal(g.god.uprising.entryFor(bram, {}, 10.5).vl, 'god-altar');
  void plan;
});

test('finding 9: calling your people again while they come writes nothing new', () => {
  const g = world({ level: 4 });
  person(g, 'bram', { faith: 90, stance: 'follower' });
  g.god.betrayal.callDefenders();
  const n = g.god.log.length;
  for (let i = 0; i < 6; i++) g.god.betrayal.callDefenders();
  assert.equal(g.god.log.length, n);
});

test('finding 10: a save mid-burning or mid-fight says what happened; those called stay called', () => {
  const g = world({ level: 4, hour: 18 });
  frightenedVillage(g);
  const bram = person(g, 'bram', { faith: 95, stance: 'follower' });
  g.god.uprising.check();
  g.god.betrayal.callDefenders();
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world({ level: 4, hour: 18 });
  person(g2, 'bram', { faith: 95, stance: 'follower' });
  g2.god.deserialize(d);
  assert.equal(g2.god.uprising.active(), null);
  assert.ok(g2.god.log.some((l) => /went home in the night/.test(l.text)));
  assert.ok(g2.god.betrayal.defending('bram'), 'Bram is still called');
  void bram;
});

test('finding 12: someone in the burning crowd answers as one', async () => {
  const g = world({ level: 4, hour: 18 });
  const crowd = frightenedVillage(g);
  g.god.uprising.check();
  const mira = crowd.find((e) => e.id === 'mira');
  at(mira, { x: g.god.shrine.x, y: g.god.shrine.y + 8 });
  const s = await speak(g, mira, 'Please, I am your friend. Go home.');
  assert.ok(Object.values(CROWD_ANSWERS).flat().includes(s.say), s.say);
});

test('finding 13: a child never "hears" a warning; a save cannot make one a teller or a false finder', () => {
  const g = world();
  person(g, 'pip', { faith: 0, stance: 'unaware' });
  person(g, 'hobb', { faith: 30 });
  g.god.warnings.heard('pip', 'taken_grave');
  assert.deepEqual(g.god.warnings.knows('pip'), {});
  g.god.warnings.deserialize({ found: {}, people: { hobb: { taken_grave: 'found' } }, tellers: [{ from: 'pip', warn: 'taken_grave', told: [] }] });
  assert.equal(g.god.warnings.knows('hobb').taken_grave, 'heard');
  assert.equal(g.god.warnings.tellers.length, 0);
});

test('a warning is news for the grown only: a child near is never made a witness, and the village never passes it to one', () => {
  const g = world();
  person(g, 'pip', { faith: 0, stance: 'unaware' });
  const hobb = person(g, 'hobb', { faith: 30 });
  const r = g.god.gossip('god_warn_taken_grave', hobb.id, { witnesses: ['pip', 'wenna'] });
  assert.ok(!r.heardBy.includes('pip'));
  assert.ok(r.heardBy.includes('wenna'));
  for (const k of Object.keys(GOD_RUMORS).filter((x) => x.startsWith('god_warn_'))) assert.equal(GOD_RUMORS[k].adultsOnly, true, k);
  const src = readFileSync(new URL('../src/ai/social/village.js', import.meta.url), 'utf8');
  assert.equal((src.match(/adultsOnly/g) || []).length >= 3, true, 'every path the village spreads news by asks');
});
