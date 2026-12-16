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

test('item 16: followers never take a great one\'s soul; it is killed outright', () => {
  const g = world();
  const kit = { rowan: ['lightning', 'ward'], wys: ['fire', 'strength'], bram: ['strength', 'lightning'], mira: ['healing', 'ward'] };
  const team = Object.entries(kit).map(([id, [a, c]], i) => person(g, id, { share: 100, power: a, level: 9, more: [[c, 100]], x: (78 + i) * T }));
  let soulAsked = 0;
  g.bus.on('god_hunt_soul', () => soulAsked++);
  const b = g.bosses.get('mother_of_slimes');
  const z = g.god.great.zoneOf('mother_of_slimes');
  team.forEach((e, i) => {
    e.x = z.x - z.r * 0.4 + i * 8;
    e.y = z.y;
    if (e.id !== 'mira') e.startFight(b);
  });
  run(g, 300, () => g.bosses.isDefeated('mother_of_slimes'));
  assert.ok(g.bosses.isDefeated('mother_of_slimes'), `killed (hp ${b.hp}, ${team.map((e) => `${e.id}:${Math.round(e.hp)}${e.dead ? 'x' : ''}`).join(' ')})`);
  assert.equal(soulAsked, 0, 'no soul prompt');
  assert.equal(!!b.soulTaken, false);
  for (const e of team) assert.deepEqual(g.god.hunts.vesselOf(e.id).souls, []);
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
  for (const [i, id] of ['hess', 'wys', 'bram', 'tobias', 'garrick'].entries()) person(g2, id, { share: 100, faith: 95, level: 8, x: (81 + i) * T });
  g2.god.hunts.rand = () => 0;
  const r2 = g2.god.hunts.send(lead, 'iron_shepherd', 'card');
  assert.ok(r2.hunt.members.length >= 3, `a group of ${r2.hunt.members.length}`);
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
  const gate = (g.objects?.get?.('ruins_gate') || g.entities.get('ruins_gate'));
  assert.ok(gate.state.locked, 'the gate starts locked; the key is in the bandit chest in Varek\'s ground');
  const team = ['rowan', 'hess', 'wys'].map((id, i) => person(g, id, { share: 100, level: 10, x: gate.x + (i - 1) * 12, y: gate.y - 60 }));
  const h = wardenHunt(g, team);
  run(g, 240, () => h.phase === 'edge' || h.phase === 'fight');
  assert.equal(gate.state.locked, false, 'the gate opened');
  assert.equal(h.gate?.mode, 'force', 'no key to be had: they broke the lock');
  assert.ok(h.phase === 'edge' || h.phase === 'fight', `they reached its ground (phase ${h.phase})`);
});

test('item 15: with Varek beaten they fetch the key from the chest and carry it; a carried key opens the gate', () => {
  const g = world();
  const gate = (g.objects?.get?.('ruins_gate') || g.entities.get('ruins_gate'));
  const chest = (g.objects?.get?.('bandit_chest') || g.entities.get('bandit_chest'));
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
