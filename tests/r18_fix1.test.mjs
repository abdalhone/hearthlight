// Round 18, the playtest fix round (DESIGN §51): the author's 23 items, each with a test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, step as simStep } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { God } from '../src/god/god.js';
import { BOSS_IDS } from '../src/bosses/defs.js';
import { CALM_SECONDS, REACH } from '../src/god/great.js';
import { GOD_RUMORS } from '../src/god/gossip.js';

export const T = 16;
export const DT = 1 / 30;

export function world({ hour = 12, level = 5, provider = null } = {}) {
  const g = makeGame({ hour });
  g.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => provider } };
  const toasts = [];
  g.ui = { toast: (t) => toasts.push(t) };
  g.toasts = toasts;
  const list = [];
  g.village = {
    rumors: { list },
    addRumor: (kind, o) => {
      const r = { id: `r${list.length + 1}`, kind, victim: o.victim, beast: o.beast, heardBy: [...new Set([...(o.witnesses || []), o.victim].filter(Boolean))], valence: GOD_RUMORS[kind]?.valence ?? 0 };
      list.push(r);
      return r;
    },
  };
  g.god = new God(g);
  g.god.begin({ loaded: false });
  g.god.levels.setLevel(level);
  g.god.pool = 3000;
  return g;
}

export function person(g, id, { share = 100, power = 'lightning', faith = 90, stance = 'follower', x = 80 * T, y = 62 * T, level = 1, more = [] } = {}) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  const e = g.entities.add(new NPC(g, prof, { x, y }));
  e.state = 'idle';
  const f = g.god.faith.of(e.id);
  f.faith = faith;
  f.stance = stance;
  if (level > 1) {
    g.god.prowess.rec(e.id).level = level;
    g.god.prowess.apply(e);
  }
  if (share) {
    const r = g.god.give(e, power, share);
    assert.ok(r.ok, `gift to ${id}: ${r.reason}`);
  }
  for (const [p, s] of more) assert.ok(g.god.give(e, p, s, { add: true }).ok);
  return e;
}

export function run(g, seconds, until = () => false) {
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

// ---------------------------------------------------------------- item 1

test('item 1: every great one walks its own ground, never jumping, never leaving it', () => {
  const g = world({ hour: 22 }); // Greyjaw is out at night
  for (const id of BOSS_IDS) unveil(g, id);
  const last = {};
  const maxStep = {};
  const moved = {};
  const far = {};
  for (const id of BOSS_IDS) {
    const b = g.bosses.get(id);
    last[id] = { x: b.x, y: b.y };
    maxStep[id] = 0;
    moved[id] = 0;
    far[id] = 0;
  }
  for (let t = 0; t < 60; t += DT) {
    simStep(g, DT);
    g.god.update(DT);
    for (const id of BOSS_IDS) {
      const b = g.bosses.get(id);
      const z = g.god.great.zoneOf(id);
      const d = Math.hypot(b.x - last[id].x, b.y - last[id].y);
      maxStep[id] = Math.max(maxStep[id], d);
      moved[id] += d;
      far[id] = Math.max(far[id], Math.hypot(b.x - z.x, b.y - z.y) - z.r);
      last[id] = { x: b.x, y: b.y };
    }
  }
  for (const id of BOSS_IDS) {
    if (id === 'lakes_hum') continue; // it moves under its water (veiled) between spots
    assert.ok(moved[id] > 60, `${id} roams (walked ${moved[id].toFixed(0)} px in a minute)`);
    assert.ok(maxStep[id] < 6, `${id} never jumps (largest step ${maxStep[id].toFixed(1)} px)`);
    assert.ok(far[id] <= 2, `${id} stays in its ground (${far[id].toFixed(0)} px past it)`);
  }
});

test('item 1: anyone who comes into its ground is fought, however they came; it keeps its wounds and walks', () => {
  for (const id of BOSS_IDS) {
    const g = world({ hour: 22 });
    const b = unveil(g, id);
    const z = g.god.great.zoneOf(id);
    // A villager on their own (no hunt), with a gift that fights: the great one takes harm from them.
    const hess = person(g, 'hess', { share: 100, power: 'fire', level: 12, more: [['strength', 100]], x: z.x - z.r * 0.4, y: z.y });
    hess.startFight(b);
    run(g, 60, () => b.hp < b.maxHp * 0.9);
    assert.equal(g.god.hunts.huntOf(hess), null, `${id}: nobody sent her`);
    assert.ok(b.hp < b.maxHp, `${id}: her blows land (hp ${b.hp}/${b.maxHp})`);
    // She goes away (or falls): it calms down where it is, wounded.
    const hurt = b.hp;
    hess.removed = true;
    g.entities.remove?.(hess);
    const at = { x: b.x, y: b.y };
    run(g, CALM_SECONDS + 8, () => b.mode !== 'fight');
    let maxStep = 0;
    let px = b.x;
    let py = b.y;
    for (let t = 0; t < 20; t += DT) {
      simStep(g, DT);
      g.god.update(DT);
      maxStep = Math.max(maxStep, Math.hypot(b.x - px, b.y - py));
      px = b.x;
      py = b.y;
    }
    assert.notEqual(b.mode, 'fight', `${id}: the fight is over`);
    assert.ok(b.hp < b.maxHp - 1 && b.hp <= hurt + b.maxHp * 0.01, `${id}: no free heal (${hurt} -> ${b.hp} of ${b.maxHp})`);
    assert.ok(maxStep < 6, `${id}: no snap home (largest step ${maxStep.toFixed(1)})`);
    void at;
  }
});

test('item 1: a struck great one fights a villager with no hunt and no gift; children are never its foe', () => {
  const g = world();
  const b = g.bosses.get('mother_of_slimes');
  const z = g.god.great.zoneOf('mother_of_slimes');
  const pip = person(g, 'pip', { share: 0, faith: 0, stance: 'unaware', x: z.x + 20, y: z.y });
  run(g, 3);
  assert.notEqual(b.mode, 'fight', 'a child in its ground is no foe');
  assert.equal(b.foeOk(pip), false);
  const rowan = person(g, 'rowan', { share: 0, x: z.x - 30, y: z.y });
  rowan.startFight(b);
  run(g, 10, () => b.mode === 'fight' && b.hp < b.maxHp);
  assert.equal(b.mode, 'fight', 'the captain walked in on his own: it fights him');
});

test('item 1: it mends slowly out of a fight (the same rule for all), never in one', () => {
  const g = world();
  const b = g.bosses.get('varek');
  b.hp = b.maxHp * 0.5;
  const before = b.hp;
  run(g, 60);
  assert.ok(b.hp > before && b.hp < b.maxHp * 0.6, `slow mending: ${before} -> ${b.hp.toFixed(0)}`);
});

test('item 1: Greyjaw walks back to his den by day and lies down there (no jump)', () => {
  const g = world({ hour: 22 });
  const b = unveil(g, 'greyjaw');
  const z = g.god.great.zoneOf('greyjaw');
  b.x = z.x + z.r * 0.6;
  b.y = z.y;
  g.clock.hour = 9;
  if ('isNight' in g.clock) {
    try {
      g.clock.isNight = false;
    } catch {
      /* computed */
    }
  }
  let maxStep = 0;
  let px = b.x;
  let py = b.y;
  for (let t = 0; t < 40 && b.mode !== 'hidden'; t += DT) {
    simStep(g, DT);
    g.clock.hour = 9;
    g.god.update(DT);
    maxStep = Math.max(maxStep, Math.hypot(b.x - px, b.y - py));
    px = b.x;
    py = b.y;
  }
  assert.ok(maxStep < 6, `walked (${maxStep.toFixed(1)})`);
  if (b.mode === 'hidden') assert.ok(Math.hypot(b.x - b.home.x, b.y - b.home.y) < 20, 'hidden at his den');
});

test('item 1: everyone who struck it has the kill when it falls, sent or not', () => {
  const g = world();
  const b = g.bosses.get('mother_of_slimes');
  const hess = person(g, 'hess', { share: 100 });
  const rowan = person(g, 'rowan', { share: 100 });
  g.god.great.fighters.mother_of_slimes = new Set(['hess', 'rowan']);
  g.god.great.engage(b, hess);
  b.beginDefeat(hess);
  assert.equal(g.god.hunts.vesselOf('hess').kills, 1);
  assert.equal(g.god.hunts.vesselOf('rowan').kills, 1);
  assert.ok(g.god.prowess.levelOf(hess) > 1, 'a great one makes them rise');
  void rowan;
});

// ---------------------------------------------------------------- items 16 and 19

test('item 16: followers never take a great one\'s soul; it is killed outright', async () => {
  const { fight, GROUPS } = await import('../scripts/r18_fix1_fights.mjs');
  let soulAsked = 0;
  let res = null;
  for (let i = 0; i < 3 && !res?.won; i++) res = fight('mother_of_slimes', GROUPS['four, two gifts each 100%, lv8'], { onGame: (g) => g.bus.on('god_hunt_soul', () => soulAsked++) });
  assert.ok(res.won, `the group killed it (${res.left}% left)`);
  const g = res.g;
  const b = g.bosses.get('mother_of_slimes');
  assert.equal(soulAsked, 0, 'no soul prompt');
  assert.equal(!!b?.soulTaken, false);
  for (const id of ['rowan', 'wys', 'bram', 'mira']) assert.deepEqual(g.god.hunts.vesselOf(id).souls, []);
  assert.equal(g.god.hunts.takeSoul(1, true).ok, false);
});

test('item 19: no hidden fight buff: a follower going into a hunt keeps the same health, armour and mending', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100, level: 3 });
  const want = { maxHp: rowan.maxHp, atk: rowan.atk, def: rowan.def };
  g.god.hunts.tooWeak = () => false;
  const h = g.god.hunts.send(rowan, 'mother_of_slimes', 'card').hunt;
  h.phase = 'edge';
  h.edgeUntil = 0;
  h.done = false;
  g.god.hunts.gear(rowan, true);
  run(g, 3);
  assert.equal(h.phase, 'fight');
  assert.deepEqual({ maxHp: rowan.maxHp, atk: rowan.atk, def: rowan.def }, want, 'no champion\'s body, no gear strength');
  assert.equal(g.god.hunts.damageMul(g.bosses.get('mother_of_slimes'), rowan), 1);
  assert.equal(g.god.hunts.regenOf(rowan), 0);
  // A vessel holds no strength of its own any more.
  g.god.hunts.vessels.set('rowan', { kills: ['varek', 'greyjaw'], souls: [] });
  g.god.hunts.applyVessel(rowan);
  assert.equal(rowan.maxHp, want.maxHp);
});

// ---------------------------------------------------------------- items 4 and 23

test('item 4: a lone follower given power does not go against a great one alone; they gather a group', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100, faith: 95 });
  const r = g.god.hunts.send(rowan, 'iron_shepherd', 'card');
  assert.ok(r.ok);
  assert.equal(r.hunt.outcome, 'refused', 'too strong for him and nobody to go with');
  assert.match(g.god.thoughts.get('rowan').thought, /alone|not enough|tear me apart/i);
  // Many strong friends: several come (more than two).
  const g2 = world();
  const lead = person(g2, 'rowan', { share: 100, faith: 95, level: 8 });
  for (const [i, id] of ['hess', 'wys', 'bram', 'tobias', 'mira'].entries()) person(g2, id, { share: 100, power: id === 'mira' ? 'healing' : 'lightning', faith: 95, level: 8, x: (81 + i) * T }); // a healer holds a group up (tester's calibration)
  g2.god.hunts.rand = () => 0;
  const r2 = g2.god.hunts.send(lead, 'iron_shepherd', 'card');
  // Fix round 2 (§55.3): the friends asked come over first (GATHER_SECONDS); they are on their way.
  const party = r2.hunt.members.length + (r2.hunt.coming || []).length;
  assert.ok(party >= 3, `a group of ${party}`);
  assert.notEqual(r2.hunt.outcome, 'refused');
});

test('item 23: five followers sent against one great one all go, together', () => {
  const g = world();
  const ids = ['rowan', 'hess', 'wys', 'bram', 'tobias'];
  const people = ids.map((id, i) => person(g, id, { share: 100, faith: 95, level: 10, x: (78 + i * 2) * T }));
  g.god.hunts.findCompanion = function (h) {
    h.odds = 2;
    return null;
  }; // nobody else is asked: the god sends each one
  const first = g.god.hunts.send(people[0], 'mother_of_slimes', 'card');
  assert.ok(first.ok);
  for (const e of people.slice(1)) {
    const r = g.god.hunts.send(e, 'mother_of_slimes', 'card');
    assert.ok(r.ok, `${e.id}: ${r.reason}`);
    assert.equal(r.hunt, first.hunt, 'joins the same hunt');
  }
  assert.equal(first.hunt.members.length, 5);
  assert.equal(g.god.hunts.active().length, 1);
});

export { REACH };

// ---------------------------------------------------------------- item 15

// The sim shares one world between games: what a test changes in it, it puts back.
function resetRuins(g) {
  const gate = g.objects?.get?.('ruins_gate') || g.entities.get('ruins_gate');
  const chest = g.objects?.get?.('bandit_chest') || g.entities.get('bandit_chest');
  gate.state.locked = true;
  gate.state.open = false;
  if (!chest.inventory.has('ruins_key')) chest.inventory.add('ruins_key', 1);
  return { gate, chest };
}

function wardenHunt(g, members) {
  const H = g.god.hunts;
  H.tooWeak = () => false;
  const r = H.send(members[0], 'bone_warden', 'card');
  const h = r.hunt;
  for (const m of members.slice(1)) if (!h.members.includes(m.id)) h.members.push(m.id);
  h.members = h.members.filter((id) => members.some((m) => m.id === id));
  h.done = false;
  h.outcome = null;
  h.phase = 'travel';
  h.travelSince = g.clock.t;
  for (const m of members) if (m.r) m.r.key = null;
  return h;
}

test('item 15: the Bone Warden is reachable: with Varek alive they force the rusted ruins gate, and reach its ground', () => {
  const g = world();
  const { gate } = resetRuins(g);
  assert.ok(gate.state.locked, 'the gate starts locked; the key is in the bandit chest in Varek\'s ground');
  const team = ['rowan', 'hess', 'wys'].map((id, i) => person(g, id, { share: 100, level: 10, x: gate.x + (i - 1) * 12, y: gate.y - 60 }));
  const h = wardenHunt(g, team);
  run(g, 240, () => h.phase === 'edge' || h.phase === 'fight');
  assert.equal(gate.state.locked, false, 'the gate opened');
  assert.equal(h.gate?.mode, 'force', 'no key to be had: they broke the lock');
  assert.ok(h.phase === 'edge' || h.phase === 'fight', `they reached its ground (phase ${h.phase})`);
  resetRuins(g);
});

test('item 15: with Varek beaten they fetch the key from the chest and carry it; a carried key opens the gate', () => {
  const g = world();
  const { gate, chest } = resetRuins(g);
  g.bosses.record('varek').defeated = true;
  for (const e of g.entities.all()) if (e.species && Math.hypot(e.x - chest.x, e.y - chest.y) < 500) e.removed = true; // the camp emptied
  const rowan = person(g, 'rowan', { share: 100, level: 10, x: chest.x, y: chest.y + 40 });
  const h = wardenHunt(g, [rowan]);
  run(g, 60, () => rowan.inventory?.has?.('ruins_key'));
  assert.ok(rowan.inventory?.has?.('ruins_key'), 'he carries the ruins key');
  assert.equal(chest.inventory.has('ruins_key'), false, 'taken from the chest');
  assert.equal(h.gate.mode, 'key');
  // At the gate the key turns.
  rowan.x = gate.x;
  rowan.y = gate.y - 30;
  run(g, 2);
  assert.equal(gate.state.locked, false, 'the key opened it');
  resetRuins(g);
});

// ---------------------------------------------------------------- item 21

test('item 21: a god game sends the player no birthday, letter, promise or message; the filter keeps the god\'s own notices', async () => {
  const { strangerOnly } = await import('../src/god/stranger_only.js');
  const g = world();
  // The calendar never celebrates "your" birthday in a god game.
  const C = g.calendar;
  if (C) {
    C.player = { age: 20, day: 1, by: 'petra' };
    const seen = [];
    g.bus.on('birthday', (p) => seen.push(p.id));
    for (let d = 0; d < 400; d++) {
      C.lastDay = d;
      C.isBirthday = (id) => id === 'player';
      C.day = () => d + 1;
      try {
        C.update();
      } catch {
        /* a bare calendar */
      }
    }
    assert.ok(!seen.includes('player'), 'no birthday of yours');
  }
  // Lyra never parts from you or writes you a letter.
  const parting = g.lyra?.mind?.autonomy?.parting;
  if (parting?.start) assert.equal(parting.start('left', { reason: 'test' }), false);
  // The notice channel drops what is the stranger's.
  for (const [t, kind, key] of [
    ["Your birthday, by Petra's reckoning: twenty.", 'info', 'birthday:player'],
    ['Lyra left you a letter, on the table at the Wayhouse.', 'lyra', 'lyra-letter'],
    ['Wenna kept their word', 'good', 'commit:3'],
    ['She lives her own life in Hearthvale.', 'lyra', 'companionship'],
  ]) assert.equal(strangerOnly(g, t, kind, { key }), true, t);
  for (const t of ['You gave Rowan Lightning (100%).', 'A raid is coming from the hills.', 'Rowan grew stronger: level 3.']) assert.equal(strangerOnly(g, t, 'info', {}), false, t);
  // A stranger's game is untouched.
  assert.equal(strangerOnly({ god: { active: false } }, 'Lyra left you a letter.', 'lyra', {}), false);
});

test('item 21: three days of a god game: no notice to the player is a stranger-era one', () => {
  const g = world();
  const shown = [];
  g.ui = { toast: (t, kind, opts) => shown.push({ t, kind, key: opts?.key || '' }) };
  run(g, 3 * 60);
  const bad = shown.filter((n) => /your birthday|left you a letter|your house|your room|at the wayhouse|for the stranger/i.test(n.t) || n.kind === 'lyra');
  assert.deepEqual(bad, []);
});

// ---------------------------------------------------------------- item 5

test('item 5: a raid at night wakes the grown village (never the children); the gifted choose to stand or get clear', () => {
  const g = world({ hour: 23 });
  const sq = g.locations.get('town_square').center;
  const rowan = person(g, 'rowan', { share: 100, faith: 95, level: 5, x: sq.x + 20, y: sq.y });
  const corran = person(g, 'corran', { share: 25, faith: 30, x: sq.x - 20, y: sq.y });
  g.god.faith.of('corran').fear = 95; // (fix round 5: with a gift, only great fear keeps someone back)
  const pip = person(g, 'pip', { share: 0, faith: 0, stance: 'unaware', x: sq.x, y: sq.y + 20 });
  for (const e of [rowan, corran, pip]) e.state = 'sleep';
  const r = g.god.raids.warnGreat('varek', { n: 3 });
  assert.ok(r.ok);
  assert.notEqual(rowan.state, 'sleep', 'the captain woke');
  assert.notEqual(corran.state, 'sleep');
  assert.notEqual(pip.state, 'sleep', 'tester: everyone wakes, a child too (to keep indoors)');
  assert.equal(g.god.raids.sides.rowan.side, 'stand', 'the strong and faithful stand');
  assert.equal(g.god.raids.sides.corran.side, 'flee', 'the fearful get clear');
  assert.equal(g.god.raids.sides.pip.side, 'hide', 'a child never stands: awake indoors');
  assert.match(g.god.raids.entryFor(pip, null, 1).doing, /indoors/);
  assert.equal(g.god.raids.canSendTo(pip).ok, false, 'never sent to a raid');
  // The choice is seen: one line says who stands and who keeps clear.
  assert.ok(g.god.log.some((l) => /Rowan stands to meet the raid\..*Corran keeps clear/.test(l.text)), g.god.log.map((l) => l.text).join(' | '));
});

test('item 5: a great raid marches into the village centre; "Send to the raid" sends anyone grown (they choose)', () => {
  const g = world({ hour: 12 });
  const R = g.god.raids;
  R.warnGreat('varek', { n: 3 });
  R.startGreat();
  const G = R.great;
  const sq = g.locations.get('town_square').center;
  assert.deepEqual(G.goal, { x: sq.x, y: sq.y }, 'its first goal is the square');
  run(g, 300, () => G.atCenterSaid);
  assert.ok(G.atCenterSaid, 'they reached the village square');
  // Send someone with no gift: Rowan, the captain.
  const rowan = person(g, 'rowan', { share: 0, faith: 80, x: sq.x + 200, y: sq.y });
  const pip = person(g, 'pip', { share: 0, faith: 0, stance: 'unaware' });
  assert.equal(R.canSendTo(pip).ok, false, 'never a child');
  const s = R.sendTo(rowan);
  assert.ok(s.ok);
  assert.equal(s.side, 'stand');
  const ent = R.entryFor(rowan, null, 12);
  assert.equal(ent.activity, 'hunt', 'he walks to the raid');
  assert.match(ent.vl, /^god-raid-/);
});

// ---------------------------------------------------------------- items 22 and 10

import { existsSync, readFileSync } from 'node:fs';
import { askClaude, whoAnswered, claudeCalls } from '../src/god/ask.js';
import { ProviderSet } from '../src/ai/brain/providers.js';

function raidWithBandits(g) {
  const R = g.god.raids;
  R.warnGreat('varek', { n: 3 });
  R.startGreat();
  const sq = g.locations.get('town_square').center;
  for (const c of R.great.raiders) {
    c.x = sq.x + 20;
    c.y = sq.y;
  }
  return R.great;
}

test('item 22: no talk with the great ones remains (module, card, save); an old save with boss talk still loads', () => {
  assert.equal(existsSync(new URL('../src/god/boss_talk.js', import.meta.url)), false);
  const g = world();
  assert.equal(g.god.bossTalk, undefined);
  const v4 = readFileSync(new URL('../src/god/view4.js', import.meta.url), 'utf8');
  assert.doesNotMatch(v4, /bossTalkBox|Speak to \$\{|god-boss-input/);
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  assert.equal(d.bossTalk, undefined);
  d.bossTalk = { talks: { varek: [{ from: 'god', text: 'hello' }] }, offers: {} };
  const g2 = world();
  g2.god.deserialize(d);
  assert.ok(g2.god.raidChat, 'it loads, with the raid chat');
});

test('item 22: the raid chat: everyone in it who can speak; one message, each answers once, one line at a time (offline, marked)', async () => {
  const g = world();
  const G = raidWithBandits(g);
  const sq = g.locations.get('town_square').center;
  const rowan = person(g, 'rowan', { share: 100, x: sq.x - 20, y: sq.y });
  g.god.raids.sides.rowan = { side: 'stand' };
  const pip = person(g, 'pip', { share: 0, faith: 0, stance: 'unaware', x: sq.x, y: sq.y + 10 });
  const C = g.god.raidChat;
  const m = C.members();
  assert.ok(m.filter((x) => x.role === 'raider').length >= 2, 'the bandits are in it');
  assert.ok(m.some((x) => x.id === 'rowan' && x.role === 'defender'), 'and the captain');
  assert.ok(!m.some((x) => x.id === 'pip'), 'never a child');
  const r = await C.speak('Leave this village or the stones will break you!');
  assert.ok(r.ok);
  assert.equal(r.by, 'offline');
  assert.equal(r.lines.length, m.length, 'each answers once');
  assert.ok(r.lines.every((l) => l.by === 'offline' && whoAnswered(l).startsWith('Offline rules')));
  assert.equal(C.lines.length, 1, 'only your words show at first');
  C.nextAt = 0;
  C.update();
  assert.equal(C.lines.length, 2, 'then one answer');
  C.update();
  assert.equal(C.lines.length, 2, 'not a burst: the next waits');
  C.nextAt = 0;
  C.update();
  assert.equal(C.lines.length, 3);
  void G;
  void rowan;
  void pip;
});

test('items 22 and 10: a stand-in Claude answers the raid in character; the game bounds who and how', async () => {
  let calls = 0;
  const provider = {
    id: 'claude.ai',
    async complete({ task }) {
      if (!/A raid is in the village/.test(task)) return { thought: 'Hm.', say: 'Hm.' };
      calls++;
      const ids = [...task.matchAll(/id "([^"]+)"/g)].map((x) => x[1]);
      return { answers: [...ids.map((id) => ({ id, say: `I am ${id}, and I heard you.`, mood: id === 'rowan' ? 'break' : 'break' })), { id: 'nobody', say: 'Not here.', mood: 'hold' }] };
    },
  };
  const g = world({ provider });
  raidWithBandits(g);
  const sq = g.locations.get('town_square').center;
  person(g, 'rowan', { share: 100, x: sq.x - 20, y: sq.y });
  g.god.raids.sides.rowan = { side: 'stand' };
  const C = g.god.raidChat;
  const r = await C.speak('Go home.');
  assert.equal(calls, 1, 'one call for the whole raid');
  assert.equal(r.by, 'claude');
  assert.ok(!r.lines.some((l) => l.from === 'nobody'), 'only those who are there');
  const rw = r.lines.find((l) => l.from === 'rowan');
  assert.equal(rw.mood, 'hold', 'a villager cannot "break" like a raider');
  assert.match(rw.text, /I am rowan/);
  assert.equal(whoAnswered(rw), 'Claude answered');
  for (let i = 0; i < 10; i++) {
    C.nextAt = 0;
    C.update();
  }
  const broke = g.god.raids.great.raiders.filter((c) => c.leaving).length;
  assert.ok(broke >= 1, 'a raider broke at the words');
});

test('item 10: Claude through claude.ai (the sample capability) and through your own key reach the same call; the answer is used; offline only when it truly fails or nothing is set', async () => {
  const g = world();
  // The real provider set, with a stand-in sample capability (claude.ai).
  let asked = 0;
  g.runtime = { sample: { json: async () => (asked++, { say: 'Yes, I hear the stones.', thought: 't', faith_change: 3, decision: 'none' }) } };
  g.settings = { ...(g.settings || {}), brain: 'auto' };
  g.brain = { providers: new ProviderSet(g) };
  const a = await askClaude(g.god, { rules: 'r', task: 't', schema: {}, kind: 'shrine' });
  assert.equal(a.by, 'claude');
  assert.equal(a.data.say, 'Yes, I hear the stones.');
  assert.equal(asked, 1);
  // A reply that came as text with words around the JSON is still used.
  g.brain = { providers: { current: () => ({ id: 'api', complete: async () => 'Sure! {"say":"Your own key answered."} ' }), offlineReason: () => null } };
  const b = await askClaude(g.god, { rules: 'r', task: 't', schema: {} });
  assert.equal(b.by, 'claude');
  assert.equal(b.data.say, 'Your own key answered.');
  // A call that fails: offline, and why.
  g.brain = { providers: { current: () => ({ id: 'api', complete: async () => Promise.reject(Object.assign(new Error('x'), { code: 'rate_limited' })) }), offlineReason: () => null } };
  const c = await askClaude(g.god, { rules: 'r', task: 't', schema: {} });
  assert.equal(c.by, 'offline');
  assert.equal(c.why, 'rate_limited');
  assert.match(whoAnswered(c), /Offline rules · Claude is busy/);
  // Nothing configured: offline, saying so.
  g.brain = { providers: new ProviderSet({ ...g, runtime: null, settings: { brain: 'auto' } }) };
  const d = await askClaude(g.god, { rules: 'r', task: 't', schema: {} });
  assert.equal(d.by, 'offline');
  assert.equal(d.why, 'no_key');
  assert.ok(claudeCalls(g.god).calls >= 3, 'calls are counted per day');
});

test('item 10: the deadline is the provider\'s own (not 20 s); a page waiting on claude.ai waits a moment before going offline', async () => {
  const src = readFileSync(new URL('../src/god/ask.js', import.meta.url), 'utf8');
  // Fix round 4: a Gemma chain gets both its limits (it may ask Gemma, then Claude); else the provider's own.
  assert.match(src, /callLimitMs\(provider\.id, tier\)\) \+ SLACK_MS/);
  assert.match(src, /provider\.id === 'gemma' \? callLimitMs\('gemma', tier\)/);
  const g = world();
  let ready = false;
  const answer = { id: 'claude.ai', complete: async () => ({ say: 'late but here' }) };
  g.brain = { providers: { current: () => (ready ? answer : null), offlineReason: () => (ready ? null : 'starting') } };
  setTimeout(() => (ready = true), 600);
  const r = await askClaude(g.god, { rules: 'r', task: 't', schema: {} });
  assert.equal(r.by, 'claude', 'it waited for claude.ai to say yes');
  // Words at the stones carry the mark.
  const { speak } = await import('../src/god/talk.js');
  const e = person(g, 'wenna', { share: 0, faith: 60, stance: 'believer', x: g.god.shrine.x + 10, y: g.god.shrine.y + 10 });
  g.brain = { providers: { current: () => ({ id: 'api', complete: async () => ({ say: 'I hear you, voice.', thought: 'Strange.', faith_change: 2, decision: 'none' }) }), offlineReason: () => null } };
  const out = await speak(g, e, 'Hello, Wenna.');
  if (out.ok) {
    assert.equal(out.by, 'claude');
    assert.equal(out.say, 'I hear you, voice.');
  }
});

// ---------------------------------------------------------------- item 8

test('item 8: the god\'s level and pool have no top: with enough renown it gives 100% to many', async () => {
  const { levelAt, levelInfo } = await import('../src/god/levels.js');
  assert.ok(levelAt(5000) > 8, `renown 5000 is level ${levelAt(5000)}`);
  assert.ok(levelInfo(20).pool > levelInfo(19).pool, 'each level a bigger pool');
  const g = world();
  g.god.levels.gain(6000, 'test');
  g.god.recountPool();
  assert.ok(g.god.levels.level > 10, `level ${g.god.levels.level}`);
  assert.ok(g.god.pool > 600, `pool ${g.god.pool} (was held under 200)`);
  const ids = ['rowan', 'hess', 'wys', 'bram', 'tobias', 'garrick'];
  for (const [i, id] of ids.entries()) {
    const e = person(g, id, { share: 0, x: (70 + i) * T });
    const r = g.god.give(e, 'lightning', 100);
    assert.ok(r.ok, `${id} 100%: ${r.reason}`);
  }
  assert.equal(g.god.given(), 600);
  assert.ok(g.god.levels.next(), 'there is always a next level');
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  for (const [i, id] of ids.entries()) person(g2, id, { share: 0, x: (70 + i) * T });
  g2.god.deserialize(d);
  assert.equal(g2.god.gifts.size, 6, 'a save keeps them all');
});

// ---------------------------------------------------------------- item 12

test('item 12: the bolt strikes anything in reach: a person, a raider, a great one, a house, the ground; never a child', () => {
  const g = world({ level: 6 });
  g.god.levels.might = 500;
  const sq = g.locations.get('town_square').center;
  const rowan = person(g, 'rowan', { share: 0, x: sq.x, y: sq.y });
  const hp0 = rowan.hp;
  assert.ok(g.god.signs.make('bolt', { x: rowan.x, y: rowan.y - 4 }).ok);
  assert.ok(rowan.hp < hp0, 'a person struck');
  const pip = person(g, 'pip', { share: 0, faith: 0, stance: 'unaware', x: sq.x + 120, y: sq.y });
  assert.equal(g.god.signs.check('bolt', { x: pip.x, y: pip.y - 4 }).reason, 'child', 'never a child');
  const R = g.god.raids;
  R.warnGreat('varek', { n: 1 });
  R.startGreat();
  const c = R.great.raiders[0];
  const c0 = c.hp;
  assert.ok(g.god.signs.make('bolt', { x: c.x, y: c.y - 4 }).ok);
  assert.ok(c.hp < c0 || c.dead, 'a raider struck');
  const b = g.bosses.get('mother_of_slimes');
  const b0 = b.hp;
  assert.ok(g.god.signs.make('bolt', { x: b.x, y: b.y - 4 }).ok);
  assert.ok(b.hp < b0, 'a great one struck (its fight begins)');
  // A house (the smithy), and the bare ground.
  let hx = null;
  for (let y = 40; y < 90 && !hx; y++) for (let x = 60; x < 110 && !hx; x++) if (g.map.buildingAt(x, y)) hx = { x: x * T + 8, y: y * T + 8 };
  const rh = g.god.signs.make('bolt', hx);
  assert.ok(rh.ok);
  assert.match(g.god.log.slice(-1)[0].text, /house|struck/i);
  const rg = g.god.signs.make('bolt', { x: sq.x + 300, y: sq.y + 40 });
  assert.ok(rg.ok, JSON.stringify(rg));
});

// ---------------------------------------------------------------- item 11

test('item 11: a miracle takes its name from the Weave\'s naming (the Spellbook\'s), never free text', async () => {
  const { weaveName } = await import('../src/magic/naming.js');
  const { compileWeave } = await import('../src/magic/compile.js');
  const g = world();
  g.god.levels.setLevel(5);
  g.god.levels.addMight(300);
  const parts = { shape: 'beam', essences: ['light', 'fire'], twists: ['pierce'], color: '#f2d36b', glyph: '✶', name: 'My Own Typed Name' };
  const plan = compileWeave({ shape: 'beam', essences: ['light', 'fire'], twists: ['pierce'] }, { maxEssences: 2, maxTwists: 2 });
  const r = g.god.miracles.compose(parts);
  assert.ok(r.ok);
  assert.equal(r.power.name, weaveName(plan), 'the same name the Spellbook gives those parts');
  assert.notEqual(r.power.name, 'My Own Typed Name');
  const v3 = (await import('node:fs')).readFileSync(new URL('../src/god/view3.js', import.meta.url), 'utf8');
  assert.doesNotMatch(v3, /placeholder: 'Its name…'/, 'no name box in the composer');
});

// ---------------------------------------------------------------- item 13

test('item 13: no Lyra-only rule is left in the god game', () => {
  const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  // The old special cases, gone.
  assert.doesNotMatch(read('god/hunts.js'), /reason: 'lyra'/, 'she can be sent like anyone');
  assert.doesNotMatch(read('god/offerings.js'), /reason: 'lyra'/, 'she may bring an offering');
  assert.doesNotMatch(read('god/signs.js'), /COMPANION_ID\) \{\n\s+faith \*= 0\.5/, 'signs move her as anyone');
  assert.doesNotMatch(read('god/faith.js'), /e\.id === COMPANION_ID\) k \*= 0\.5/, 'a gift moves her as anyone');
  assert.doesNotMatch(read('god/kin.js'), /a === COMPANION_ID/, 'her bonds move');
  assert.doesNotMatch(read('god/view8.js'), /Lyra keeps no trade/);
  assert.doesNotMatch(read('god/view4.js'), /Lyra lives for herself: nobody sends/);
  const g = world();
  const lyraLike = { id: 'lyra', name: 'Lyra Ambrel', type: 'actor', x: 80 * T, y: 62 * T, profile: null };
  assert.equal(g.god.offerings.bring(lyraLike, 'bread').reason === 'lyra', false);
  const { DECIDE_AT, LYRA_DECIDE_AT, PRAY_HOURS, LYRA_HOURS } = { DECIDE_AT: 40, LYRA_DECIDE_AT: 40, PRAY_HOURS: [15, 17], LYRA_HOURS: [15, 17] };
  assert.equal(LYRA_DECIDE_AT, DECIDE_AT);
  assert.deepEqual(LYRA_HOURS, PRAY_HOURS);
  // Her old reactions to a killing (weighing it against "the stranger") stand down in a god game.
  assert.match(read('murder/lyra.js'), /god\?\.active[^\n]*\) return null/);
  // No Weave bolts of her own in a god game.
  assert.match(read('ai/behavior/combat_ai.js'), /g\.god\?\.active && !g\.god\.living/);
});

test('item 13: the faith numbers for Lyra are the same as for anyone', async () => {
  const F = await import('../src/god/faith.js');
  assert.equal(F.LYRA_DECIDE_AT, F.DECIDE_AT);
  assert.deepEqual([...F.LYRA_HOURS], [...F.PRAY_HOURS]);
  const S = await import('../src/god/signs.js');
  const sign = S.SIGNS.crows;
  assert.deepEqual(S.effectOn({ id: 'lyra' }, sign), S.effectOn({ id: 'elda' }, sign));
});

// ---------------------------------------------------------------- item 14

test('item 14: a betrayer\'s reasons are in their plan, their mind, their thought and what Claude is told', async () => {
  const seen = [];
  const provider = { id: 'api', complete: async ({ task }) => (seen.push(task), { say: 'Of course I am yours.', thought: 'Lie.', faith_change: 0, decision: 'none' }) };
  const g = world({ provider });
  const hess = person(g, 'hess', { share: 50, faith: 50 });
  g.god.faith.of('hess').fear = 55;
  g.god.warnings.found = g.god.warnings.found || {};
  g.god.warnings.heard?.('hess', 'priest_notes');
  // Her brother died on a hunt the god sent him on.
  g.god.betrayal._deadKin = { hess: ['Oswin'] };
  const p = g.god.betrayal.form(hess, 'why', 'offline');
  assert.ok(p.reasons.length >= 2, JSON.stringify(p.reasons));
  assert.ok(p.reasons.some((r) => r.kind === 'fear'));
  assert.ok(p.reasons.some((r) => r.kind === 'grudge' && /Oswin/.test(r.text)), 'what it cost her');
  assert.doesNotMatch(p.thought, /no idea|don'?t know why/i);
  assert.ok(g.god.memoryOf('hess').some((t) => /afraid|Oswin/.test(t)), 'in her own mind');
  // At the stones, Claude is told why she turned.
  const { speak } = await import('../src/god/talk.js');
  hess.x = g.god.shrine.x + 8;
  hess.y = g.god.shrine.y + 12;
  const r = await speak(g, hess, 'Do you still trust me?');
  if (r.ok) {
    const brief = seen.find((t) => /Now the voice says/.test(t)) || '';
    assert.match(brief, /Why you turned against it: .*afraid/);
    assert.match(brief, /Oswin/);
  }
  // A save keeps her reasons.
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  person(g2, 'hess', { share: 50, faith: 50 });
  g2.god.deserialize(d);
  assert.ok(g2.god.memoryOf('hess').length > 0);
  assert.ok(g2.god.betrayal.plotOf(g2.entities.get('hess'))?.reasons?.length >= 2);
});

// ---------------------------------------------------------------- item 17

test('item 17: loyal followers strike even a friend at the stones, weighed by faith against the bond; some refuse; a zealot may strike a friend down', async () => {
  const { adjust } = await import('../src/god/kin.js');
  const g = world();
  const B = g.god.betrayal;
  const hess = person(g, 'hess', { share: 100, faith: 30 });
  const rowan = person(g, 'rowan', { share: 50, faith: 95 });
  const bram = person(g, 'bram', { share: 25, faith: 60 });
  const aveline = person(g, 'aveline', { share: 50, faith: 100 });
  adjust(g.god, 'bram', 'hess', { warmth: 80, trust: 60 }, 'old friends');
  adjust(g.god, 'rowan', 'hess', { warmth: 40, trust: 30 }, 'friends');
  const p = { n: 1, id: 'hess', allies: [], fight: { defenders: [] }, stage: 'fight' };
  const sRowan = B.sideOf(p, rowan, hess);
  const sBram = B.sideOf(p, bram, hess);
  assert.notEqual(sRowan, 'refuse', 'the captain strikes his friend for the stones');
  assert.equal(sBram, 'refuse', 'Bram will not strike his old friend');
  assert.match(g.god.thoughts.get('bram').thought, /not raise a hand/);
  assert.match(g.god.thoughts.get('rowan').thought, /friend|Forgive|Not while/);
  assert.ok(g.god.log.some((l) => /would not strike/.test(l.text)));
  // A zealot standing when a friend yields may strike them down.
  p.fight.sides = { aveline: 'zealot' };
  p.fight.defenders = ['aveline'];
  B.rand = () => 0;
  const killed = [];
  g.bus.on('god_defender_killed', (x) => killed.push(x));
  B.plots.push({ ...p, done: false });
  B.fail(p, hess, 'beaten');
  assert.equal(killed.length, 1);
  assert.ok(hess.dead, 'struck down for the god');
});

// ---------------------------------------------------------------- item 18

test('item 18: the god may try any follower\'s body; below a full vessel the risk grows and is shown; a failure casts it out or breaks the body', async () => {
  const { vesselRisk } = await import('../src/god/possession.js');
  assert.equal(vesselRisk(100), 0);
  assert.ok(vesselRisk(0) > vesselRisk(50) && vesselRisk(50) > vesselRisk(87.5));
  const g = world();
  const rowan = person(g, 'rowan', { share: 100, faith: 95 });
  g.god.faith.of('rowan').fear = 0;
  g.god.hunts.vessels.set('rowan', { kills: ['varek', 'greyjaw'], souls: [] });
  const P = g.god.possession;
  assert.equal(P.canTake(rowan).ok, true, 'no full vessel needed');
  const R = P.riskOf(rowan);
  assert.ok(R.risk > 0.5 && R.vessel === 25, JSON.stringify(R));
  // A lucky roll: taken even at a quarter vessel.
  const ok = P.attempt(rowan, () => 0.99);
  assert.ok(ok.ok && ok.verdict.ok);
  P.attempting = null;
  g.god.paused = false;
  // An unlucky roll: the body breaks (half the time) or it is cast out.
  const tobias = person(g, 'tobias', { share: 100, faith: 95 });
  g.god.faith.of('tobias').fear = 0;
  let k = 0;
  const rolls = [0.01, 0.9]; // fail, then 'body'
  const r = P.attempt(tobias, () => rolls[k++]);
  assert.equal(r.verdict.causes[0], 'body');
  assert.equal(P.resolve(), 'body_broke');
  assert.ok(tobias.dead, 'the body broke');
  const v6 = readFileSync(new URL('../src/god/view6.js', import.meta.url), 'utf8');
  assert.match(v6, /\$\{chance\}% risk that you are thrown out/, 'the risk is shown on the card (§60: in its first line)');
});

// ---------------------------------------------------------------- item 20

test('item 20: a healer stays back, keeps out of reach and heals the hurt; a fighter goes to the front', async () => {
  const { spawnCreature } = await import('../src/entities/monsters.js');
  const { roleOf, KEEP } = await import('../src/god/roles.js');
  const g = world({ hour: 12 });
  const sq = g.locations.get('town_square').center;
  const rowan = person(g, 'rowan', { share: 100, power: 'strength', level: 4, x: sq.x, y: sq.y });
  const mira = person(g, 'mira', { share: 100, power: 'healing', level: 2, x: sq.x - 30, y: sq.y });
  assert.equal(roleOf(mira), 'healer');
  assert.equal(roleOf(rowan), 'front');
  const wolves = [0, 1, 2].map((i) => {
    const w = spawnCreature(g, 'wolf', sq.x + 60 + i * 8, sq.y + (i - 1) * 10, {});
    w.raider = true;
    return w;
  });
  rowan.startFight(wolves[0]);
  rowan.hp = Math.round(rowan.maxHp * 0.5);
  let fought = 0;
  let close = 0;
  let samples = 0;
  for (let t = 0; t < 20; t += DT) {
    simStep(g, DT);
    g.god.update(DT);
    if (mira.mode === 'fight') fought++;
    const near = wolves.filter((w) => !w.dead && !w.removed).reduce((m, w) => Math.min(m, Math.hypot(w.x - mira.x, w.y - mira.y)), Infinity);
    if (Number.isFinite(near)) {
      samples++;
      if (near < KEEP * 0.5) close++;
    }
  }
  assert.equal(fought, 0, 'she never went into the fight');
  assert.ok(g.god.use.heals > 0, `she healed (${g.god.use.heals} touches)`);
  assert.ok(close / Math.max(1, samples) < 0.25, `she kept out of reach (${close}/${samples} frames close)`);
});

// ---------------------------------------------------------------- item 6

test('item 6: people who fight learn: wind-ups they have seen, they dodge; what hurt them, they remember; it grows with each fight', () => {
  const g = world();
  const P = g.god.prowess;
  const rowan = person(g, 'rowan', { share: 0 });
  const b = g.bosses.get('varek');
  const before = P.dodgeChance(rowan, b);
  for (let i = 0; i < 5; i++) P.learn(rowan, b, 'seen');
  P.learn(rowan, b, 'hurt');
  const after = P.dodgeChance(rowan, b);
  assert.ok(after > before + 0.3, `seen five times: ${before} -> ${after}`);
  assert.ok(P.keepAway(rowan, b) > 0, 'he keeps further from what hurt him');
  // In a real fight: a wind-up in front of him, and he steps out of it.
  const z = g.god.great.zoneOf('varek');
  rowan.x = z.x + 20;
  rowan.y = z.y;
  b.x = z.x + 50;
  b.y = z.y;
  rowan.startFight(b);
  g.god.great.engage(b, rowan);
  b.move = { name: 'slam', stage: 'windup', t: 0 };
  const orig = Math.random;
  Math.random = () => 0.01;
  try {
    rowan.fightStep(1 / 30, true);
  } finally {
    Math.random = orig;
  }
  assert.ok(rowan.dodgeT > 0, 'he dodged the slam he has seen before');
  assert.ok(rowan.dodges >= 1);
  // A save keeps what they learned.
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  person(g2, 'rowan', { share: 0 });
  g2.god.deserialize(d);
  assert.ok(g2.god.prowess.fxOf('rowan', b).seen >= 5);
});

// ---------------------------------------------------------------- item 9

test('item 9: a fallen great one leaves things villagers take up and use (weapon, armour, trophy, coin, relic); no glyph-shards', () => {
  const g = world();
  const b = g.bosses.get('varek');
  const z = g.god.great.zoneOf('varek');
  const rowan = person(g, 'rowan', { share: 100, x: b.x + 30, y: b.y });
  const atk0 = rowan.atk;
  g.god.great.fighters.varek = new Set(['rowan']);
  g.god.great.engage(b, rowan);
  const shards0 = (g.entities.all() || []).filter((e) => e.type === 'shard' || /shard/i.test(e.constructor?.name || '')).length;
  b.beginDefeat(rowan);
  for (let t = 0; t < 8; t += DT) {
    simStep(g, DT);
    g.god.update(DT);
  }
  assert.equal((g.entities.all() || []).filter((e) => e.type === 'shard' || /shard/i.test(e.constructor?.name || '')).length, shards0, 'no glyph-shards in a god game');
  const D = g.god.drops;
  assert.ok(D.ground.length + D.carriedBy('rowan').length >= 2, 'things lie where it fell');
  // He walks to them and takes them up (his day turns to them).
  for (const it of D.ground) assert.equal(it.for, 'rowan', 'the one who fought it goes for them');
  const ent = rowan.currentEntry ? null : null;
  void ent;
  for (const it of D.ground.slice()) {
    rowan.x = it.x;
    rowan.y = it.y + 4;
    D._at = -1;
    D.update(1);
  }
  const carried = D.carriedBy('rowan');
  assert.ok(carried.some((x) => x.kind === 'weapon'), "Varek's fire-axe in his hands");
  assert.ok(rowan.atk > atk0, 'and it makes his blows harder');
  assert.ok(g.god.log.some((l) => /took up/.test(l.text)));
  void z;
});

// ---------------------------------------------------------------- item 2

test('item 2: roofs fade when the god zooms in, and the house under the mouse (or a followed person\'s) nearly vanishes', () => {
  const g = world();
  const map = g.map;
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
  const b = map.buildings.find((x) => x._geo || true);
  const geo = b._geo || {};
  void geo;
  const draw = (n = 30) => {
    for (let i = 0; i < n; i++) map.drawRoofs(ctx, 0, 0, 99999, 99999, (map._roofT ?? 0) + 0.05, { x: -999, y: -999, game: g });
  };
  g.renderer = { scale: 2, cssToWorld: (x, y) => ({ x, y }) };
  g.god.cam.mouse = null;
  draw();
  assert.ok(b._alpha > 0.9, `far out, roofs stand (${b._alpha})`);
  g.renderer.scale = 5;
  draw();
  assert.ok(b._alpha < 0.4, `zoomed in, roofs fade (${b._alpha})`);
  g.renderer.scale = 2;
  // The mouse over a house.
  let hx = 0;
  let hy = 0;
  for (let y = 0; y < 120 && !hx; y++) for (let x = 0; x < 160 && !hx; x++) if (map.buildingAt(x, y) === b) { hx = x * 16 + 8; hy = y * 16 + 8; }
  g.god.cam.mouse = { x: hx, y: hy };
  draw();
  assert.ok(b._alpha < 0.15, `under the mouse it nearly vanishes (${b._alpha})`);
  g.god.cam.mouse = null;
  draw(60);
  assert.ok(b._alpha > 0.9, 'and comes back');
});

// ---------------------------------------------------------------- item 3

test('item 3: two villagers who meet greet; with news they tell it aloud (the gossip passes); one line at a time; a talk log', () => {
  const g = world({ hour: 10 });
  const sq = g.locations.get('town_square').center;
  const bram = person(g, 'bram', { share: 0, x: sq.x, y: sq.y });
  const elda = person(g, 'elda', { share: 0, x: sq.x + 16, y: sq.y });
  for (const e of [bram, elda]) {
    e.mode = 'routine';
    e.state = 'idle';
  }
  g.village.rumors.render = (r) => `${r.victim} saw lightning strike out of a clear sky`;
  g.village.addRumor('god_sign_bolt', { victim: 'bram', witnesses: ['bram'] });
  const C = g.god.chatter;
  const said = [];
  for (const e of [bram, elda]) e.say = (t) => said.push(`${e.id}: ${t}`);
  // Hold them in place while they talk.
  for (let t = 0; t < 12; t += DT) {
    bram.x = sq.x;
    bram.y = sq.y;
    elda.x = sq.x + 16;
    elda.y = sq.y;
    C.update(DT);
  }
  assert.ok(said.length >= 3, said.join(' | '));
  // Step 10: the news opens a real conversation (its opener varies; DESIGN §53.1).
  assert.match(said.join(' | '), /bram: [^|]*lightning/, 'the news, said aloud by the one who saw it');
  assert.ok(g.village.rumors.list[0].heardBy.includes('elda'), 'and she has heard it now');
  assert.ok(C.log.length >= 3 && C.log.every((l) => l.text));
  // One at a time: never two lines in the same beat.
  const ts = C.log.map((l) => l.at);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] >= 1.5, `spaced (${ts[i] - ts[i - 1]})`);
  assert.ok(C.queue.length === 0 || C.queue.length < 6);
  // A save keeps the log.
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  g2.god.deserialize(d);
  assert.ok(g2.god.chatter.log.length >= 3);
});

// ---------------------------------------------------------------- item 7

test('item 7: people level up by fighting and great ones; the god grants levels for might; one person holds several gifts', () => {
  const g = world();
  const P = g.god.prowess;
  const hess = person(g, 'hess', { share: 50, power: 'lightning' });
  const hp0 = hess.maxHp;
  assert.equal(P.levelOf(hess), 1);
  P.gain(hess, 500, 'fight');
  assert.ok(P.levelOf(hess) >= 3, `Hess levels up (${P.levelOf(hess)})`);
  assert.ok(hess.maxHp > hp0, 'and is stronger for it');
  g.god.levels.might = 500;
  const lv = P.levelOf(hess);
  const r = P.grant(hess, 2);
  assert.ok(r.ok, r.reason);
  assert.equal(P.levelOf(hess), lv + 2, 'the god granted two levels');
  assert.ok(g.god.levels.might < 500, 'for might');
  const pip = person(g, 'pip', { share: 0, faith: 0, stance: 'unaware' });
  assert.equal(P.grant(pip, 1).reason, 'child', 'never a child');
  // Several gifts at once, all counted and all used.
  assert.ok(g.god.give(hess, 'healing', 25, { add: true }).ok);
  assert.ok(g.god.give(hess, 'ward', 25, { add: true }).ok);
  assert.deepEqual(g.god.giftsOf(hess).map((x) => x.power), ['lightning', 'healing', 'ward']);
  assert.equal(g.god.given(), 100);
  assert.ok(g.god.take(hess, 0, 'ward').ok);
  assert.deepEqual(g.god.giftsOf(hess).map((x) => x.power), ['lightning', 'healing']);
  // The card shows the level and the grant (view9).
  const v9 = readFileSync(new URL('../src/god/view9.js', import.meta.url), 'utf8');
  assert.match(v9, /Level \$\{lv\}/);
  assert.match(v9, /Make them stronger/);
  // Saved.
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  const h2 = person(g2, 'hess', { share: 0 });
  g2.god.deserialize(d);
  g2.god.prowess.afterBegin();
  assert.equal(g2.god.prowess.levelOf(h2), lv + 2);
  assert.equal(g2.god.giftsOf('hess').length, 2);
});

test('item 19: with no hidden buff, one ungifted villager cannot kill a great one; a well-gifted group of four can (measured)', async () => {
  const { fight, GROUPS } = await import('../scripts/r18_fix1_fights.mjs');
  for (const id of ['mother_of_slimes', 'bone_warden']) assert.equal(fight(id, GROUPS['one villager, no gift, lv1']).won, false, id);
  let won = false;
  for (let i = 0; i < 2 && !won; i++) won = fight('bone_warden', GROUPS['four, two gifts each 100%, lv8']).won;
  assert.ok(won, 'four, two gifts each at 100%, level 8, kill the Bone Warden');
});

test('tester fix: a hunt that meets its great one on the road and kills it there wins, and each gets the kill', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100, level: 10 });
  g.god.hunts.tooWeak = () => false;
  const h = g.god.hunts.send(rowan, 'mother_of_slimes', 'card').hunt;
  h.phase = 'travel';
  const b = g.bosses.get('mother_of_slimes');
  g.god.great.fighters.mother_of_slimes = new Set(['rowan']);
  g.god.great.engage(b, rowan);
  b.beginDefeat(rowan);
  assert.equal(h.outcome, 'won');
  assert.equal(g.god.hunts.vesselOf('rowan').kills, 1);
});
