// The god game, step 4 (DESIGN §46): followers hunt the great ones (setting out by choice or
// refusing, the real road, the fight by the game's rules, losing at a low share and winning
// with a strong one, a group or a grown vessel, fleeing, dying), vessels and boss souls for
// followers, talking to the great ones and their bargains (offline and with a stand-in Claude),
// Varek as a person, the great raids (by level and fear, warnings, outcomes, faith and fear from
// what is seen), never a child, and saves from steps 1-3 still loading.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, step as simStep } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { God } from '../src/god/god.js';
import { BOSSES, BOSS_IDS } from '../src/bosses/defs.js';
import { GO_AT, KILL_SHARE, bossInWords, SOUL_AT } from '../src/god/hunts.js';
import { BOSS_MINDS, offlineBossAnswer, askedFor, TRUCE_DAYS, SPARE_DAYS } from '../src/god/boss_talk.js';
import { RAID_LANDS, greatChance, greatSize, WARN_SECONDS, TAKE_SECONDS } from '../src/god/raids.js';
import { GOD_RUMORS } from '../src/god/gossip.js';
import { readFileSync } from 'node:fs';
import { RUMOR_KINDS } from '../src/ai/social/rumors.js';

const T = 16;

function world({ hour = 12, level = 5, provider = null } = {}) {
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

function person(g, id, { share = 100, power = 'lightning', faith = 90, stance = 'follower', x = 80 * T, y = 62 * T, kills = [] } = {}) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  const e = g.entities.add(new NPC(g, prof, { x, y }));
  e.state = 'idle';
  const f = g.god.faith.of(e.id);
  f.faith = faith;
  f.stance = stance;
  if (share) {
    const r = g.god.give(e, power, share);
    assert.ok(r.ok, `gift to ${id}: ${r.reason}`);
  }
  if (kills.length) {
    g.god.hunts.vessels.set(e.id, { kills: kills.slice(), souls: [] });
    g.god.hunts.applyVessel(e);
  }
  return e;
}

const DT = 1 / 30;
function run(g, h, seconds = 1500) {
  for (let t = 0; t < seconds && !h.done; t += DT) {
    simStep(g, DT);
    g.god.update(DT);
  }
  return h;
}

// Straight to the edge (the road is tested on its own), then the fight.
function fightNow(g, id, members) {
  const H = g.god.hunts;
  const r = H.send(members[0], id, 'card');
  assert.ok(r.ok, `sent: ${r.reason}`);
  const h = r.hunt;
  for (const m of members.slice(1)) if (!h.members.includes(m.id)) h.members.push(m.id);
  h.members = h.members.filter((mid) => members.some((m) => m.id === mid));
  const a = H.arena(id);
  const b = g.bosses.get(id);
  if (b.mode === 'hidden') {
    b.mode = 'idle';
    b.setVeiled(false);
  }
  members.forEach((m, i) => {
    m.x = a.x - a.r - 10 + i * 8;
    m.y = a.y;
    H.gear(m, true);
  });
  h.phase = 'edge';
  h.edgeUntil = 0;
  return h;
}

// ---------------------------------------------------------------- setting out

test('setting out: they choose by faith, share, nature and fear; the weak-willed refuse', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100, faith: 90 });
  const corran = person(g, 'corran', { share: 10, faith: 40, x: 82 * T });
  g.god.faith.of('corran').fear = 40;
  assert.ok(g.god.hunts.will(rowan, 'mother_of_slimes') >= GO_AT, 'a strong follower wants to go');
  assert.ok(g.god.hunts.will(corran, 'iron_shepherd') < GO_AT, 'a fearful man with little power does not');
  const yes = g.god.hunts.send(rowan, 'mother_of_slimes', 'card');
  assert.ok(yes.ok);
  assert.equal(yes.hunt.phase, 'prepare', 'offline, the decision is made at once');
  const no = g.god.hunts.send(corran, 'greyjaw', 'card');
  assert.ok(no.ok);
  assert.equal(no.hunt.outcome, 'refused');
  assert.ok(g.god.thoughts.get('corran')?.thought, 'they think about it');
  assert.equal(g.god.hunts.canSend(corran, 'greyjaw').reason, 'recent', 'not asked again the same day');
});

test('setting out: never a child, never someone with no gift, never a stranger to the god', () => {
  const g = world();
  const pip = person(g, 'pip', { share: 0, faith: 0, stance: 'unaware' });
  assert.equal(g.god.hunts.canSend(pip, 'varek').ok, false);
  assert.equal(g.god.hunts.canSend(pip, 'varek').reason, 'child');
  const bram = person(g, 'bram', { share: 0 });
  assert.equal(g.god.hunts.canSend(bram, 'varek').reason, 'no_gift');
  const hess = person(g, 'hess', { share: 25, faith: 90 });
  const lyra = Object.create(hess);
  lyra.id = 'lyra';
  assert.equal(g.god.hunts.canSend(lyra, 'varek').reason, 'lyra', 'Lyra lives for herself');
  const wys = person(g, 'wys', { share: 25, faith: 10, stance: 'curious' });
  assert.equal(g.god.hunts.canSend(wys, 'varek').reason, 'not_follower');
  // A save that says a child is a vessel is cleaned.
  g.god.hunts.deserialize({ vessels: [{ id: 'pip', kills: ['varek'], souls: [] }] });
  assert.equal(g.god.hunts.vesselOf('pip').kills, 0);
});

test('setting out: the great ones the god knows of grow with its level', () => {
  const g = world({ level: 1 });
  const low = g.god.hunts.known();
  g.god.levels.setLevel(4);
  const high = g.god.hunts.known();
  assert.ok(high.length === BOSS_IDS.length, 'at level 4 it knows them all');
  assert.ok(low.length < high.length, 'at level 1 only those near the stones');
});

test('setting out: Claude decides within the game\'s bounds (a stand-in)', async () => {
  let calls = 0;
  const provider = { complete: async (o) => (o.schema?.properties?.choice ? (calls++, { choice: 'refuse', say: 'Not today.', thought: 'I have a daughter.' }) : { thought: 'Warm hands.', say: 'Oh.' }) };
  const g = world({ provider });
  // A middling will: Claude's answer counts.
  const hess = person(g, 'hess', { share: 25, faith: 50 });
  const r = g.god.hunts.send(hess, 'varek', 'card');
  await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(calls, 1, 'one call for the decision');
  assert.equal(r.hunt.outcome, 'refused');
  assert.equal(g.god.thoughts.get('hess').by, 'claude');
  // A will far past the band: the game decides whatever Claude says.
  const rowan = person(g, 'rowan', { share: 100, faith: 100, x: 82 * T, kills: ['greyjaw', 'lakes_hum'] });
  const r2 = g.god.hunts.send(rowan, 'varek', 'card');
  await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(r2.hunt.phase, 'prepare');
});

test('setting out: words at the stones and a dream that name a great one urge them', () => {
  assert.equal(bossInWords('Go and kill the Mother of Slimes'), 'mother_of_slimes');
  assert.equal(bossInWords('face Varek One-Eye'), 'varek');
  assert.equal(bossInWords('I love the lake'), null, 'an everyday word is not its name');
  assert.equal(bossInWords("The Lake's Hum"), 'lakes_hum');
  const g = world();
  const rowan = person(g, 'rowan');
  assert.equal(g.god.hunts.heard(rowan, 'The weather is fine', 'words'), null);
  const r = g.god.hunts.heard(rowan, 'Go and kill Greyjaw for me.', 'dream');
  assert.ok(r?.ok);
  assert.equal(r.hunt.how, 'dream');
  assert.equal(r.hunt.boss, 'greyjaw');
});

// ---------------------------------------------------------------- the road

test('the road: they prepare at home (gear), walk to the arena\'s edge on foot, and wait there', () => {
  const g = world();
  const rowan = person(g, 'rowan');
  const atk0 = rowan.atk;
  const h = g.god.hunts.send(rowan, 'mother_of_slimes', 'card').hunt;
  const a = g.god.hunts.arena('mother_of_slimes');
  let maxStep = 0;
  let px = rowan.x;
  let py = rowan.y;
  let sawTravel = false;
  for (let t = 0; t < 400 && h.phase !== 'edge'; t += DT) {
    simStep(g, DT);
    g.god.update(DT);
    maxStep = Math.max(maxStep, Math.hypot(rowan.x - px, rowan.y - py));
    px = rowan.x;
    py = rowan.y;
    if (h.phase === 'travel') sawTravel = true;
  }
  assert.ok(sawTravel);
  assert.equal(h.phase, 'edge');
  assert.ok(rowan.atk > atk0, 'gear from home');
  assert.ok(rowan.huntGear?.text);
  assert.ok(maxStep < 8, `walked, never moved in a jump (largest step ${maxStep.toFixed(1)} px)`);
  const d = Math.hypot(rowan.x - a.x, rowan.y - a.y);
  assert.ok(d > a.r && d < a.r + 120, 'at the edge, not inside');
  assert.match(g.toasts.join(' '), /edge of the Mother of Slimes' ground/);
});

// ---------------------------------------------------------------- the fight

test('the fight: one follower at a low share loses (flees or falls)', () => {
  for (let i = 0; i < 3; i++) {
    const g = world();
    const rowan = person(g, 'rowan', { share: 10 });
    const h = run(g, fightNow(g, 'mother_of_slimes', [rowan]));
    assert.notEqual(h.outcome, 'won', `run ${i}: lost`);
    assert.equal(g.bosses.status('mother_of_slimes'), 'waiting', 'it goes home whole');
    assert.equal(g.god.hunts.vesselOf('rowan').kills, 0);
  }
});

test('the fight: a strong share can win (the lower great ones), and it is the game\'s combat', () => {
  let wins = 0;
  let hits = 0;
  for (let i = 0; i < 5 && wins < 1; i++) {
    const g = world();
    g.bus.on('damage', (ev) => {
      if (ev.target?.bossId === 'varek') hits++;
    });
    const rowan = person(g, 'rowan', { share: 100 });
    const h = run(g, fightNow(g, 'varek', [rowan]));
    if (h.outcome === 'won') wins++;
  }
  assert.ok(wins >= 1, 'won at least once in five');
  assert.ok(hits > 10, 'by blows through combat.damage');
});

test('the fight: a group can win where one at their shares would not', () => {
  const g0 = world();
  const alone = person(g0, 'rowan', { share: 50 });
  assert.notEqual(run(g0, fightNow(g0, 'mother_of_slimes', [alone])).outcome, 'won', 'one at 50% loses');
  let wins = 0;
  for (let i = 0; i < 6 && wins < 1; i++) {
    const g = world();
    const a = person(g, 'rowan', { share: 50 });
    const b = person(g, 'hess', { share: 50, x: 81 * T });
    const h = run(g, fightNow(g, 'mother_of_slimes', [a, b]));
    if (h.outcome === 'won') {
      wins++;
      for (const m of [a, b]) if (!h.fled.includes(m.id) && !m.dead) assert.equal(g.god.hunts.vesselOf(m.id).kills, 1, 'each who stood gets the kill');
    }
  }
  assert.ok(wins >= 1, 'two at 50% win');
});

test('the fight: a grown vessel beats a great one a fresh follower cannot', () => {
  const g1 = world();
  const fresh = person(g1, 'rowan', { share: 100 });
  const h1 = run(g1, fightNow(g1, 'bone_warden', [fresh]));
  assert.notEqual(h1.outcome, 'won', 'fresh, the Warden is too much');
  let won = 0;
  for (let i = 0; i < 5 && !won; i++) {
    const g2 = world();
    const grown = person(g2, 'rowan', { share: 100, kills: ['varek', 'greyjaw', 'lakes_hum', 'mother_of_slimes'] });
    const h2 = run(g2, fightNow(g2, 'bone_warden', [grown]));
    if (h2.outcome === 'won') {
      won++;
      assert.equal(g2.bosses.status('bone_warden'), 'defeated');
    }
  }
  assert.ok(won, 'four great ones in them, it falls');
});

test('the fight: the fallen left alone die for real; their family grieve and fear', () => {
  const g = world();
  const tobias = person(g, 'tobias', { share: 5, faith: 95 });
  const kin = (tobias.profile.family?.spouse || tobias.profile.family?.child || tobias.profile.family?.sibling || [])[0];
  let k = null;
  if (kin && NPC_PROFILES.find((p) => p.id === kin)) {
    k = person(g, kin, { share: 0, faith: 50, stance: 'believer', x: 70 * T });
    if (k.profile.age != null && k.profile.age < 16) k = null;
  }
  const h = fightNow(g, 'mother_of_slimes', [tobias]);
  h.fleeAsked.tobias = 'stand'; // he will not run
  h.lastStand = { tobias: true };
  run(g, h);
  assert.ok(tobias.dead, 'dead');
  assert.ok(h.dead.includes('tobias'));
  assert.ok(g.village.rumors.list.some((r) => r.kind === 'god_hunt_dead'), 'the village hears');
  if (k) {
    assert.ok(g.god.faith.of(k.id).faith < 50, 'family faith falls');
    assert.ok(g.god.faith.of(k.id).fear > 0, 'and they fear it');
  }
});

test('the fight: the wounded decide to flee by their nature (offline) and Claude when it answers', async () => {
  const g = world();
  const corran = person(g, 'corran', { share: 25, faith: 90 });
  const h = fightNow(g, 'varek', [corran]);
  run(g, h, 600);
  // He is fearful (FEAR): he runs when it goes badly, and does not win.
  assert.notEqual(h.outcome, 'won');
  assert.ok(h.fled.includes('corran'), 'he fled');
  assert.ok(!corran.dead, 'and lives');
});

// ---------------------------------------------------------------- vessels and souls

test('vessels: each great one adds to the vessel, health and might; the soul when it is taken', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100 });
  const hp0 = rowan.maxHp;
  const atk0 = rowan.atk;
  let won = null;
  for (let i = 0; i < 6 && !won; i++) {
    const gg = i ? world() : g;
    const r = i ? person(gg, 'rowan', { share: 100 }) : rowan;
    const h = fightNow(gg, 'lakes_hum', [r]);
    // The god says take it when it shows.
    gg.bus.on('god_hunt_soul', (p) => {
      if (p.open) gg.god.hunts.takeSoul(p.n, true);
    });
    run(gg, h);
    if (h.outcome === 'won') won = { g: gg, r, h };
  }
  assert.ok(won, 'won once');
  const v = won.g.god.hunts.vesselOf('rowan');
  assert.equal(v.kills, 1);
  assert.equal(v.vessel, KILL_SHARE);
  assert.deepEqual(v.souls, ['lakes_hum'], 'its soul, at the god\'s word');
  assert.ok(won.r.maxHp > hp0 && won.r.atk >= atk0 + 2, 'stronger of their own');
  assert.ok(won.g.god.log.some((l) => /took its soul/.test(l.text)));
});

test('vessels: a soul taken by a follower gives them its power in their fights', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100, kills: ['varek'] });
  g.god.hunts.vessels.get('rowan').souls.push('varek');
  let strikes = 0;
  g.bus.on('god_soul_strike', () => strikes++);
  const h = fightNow(g, 'mother_of_slimes', [rowan]);
  run(g, h, 120);
  assert.ok(strikes >= 1, "Varek's Fire-Axe Slam in Rowan's hands");
});

test('vessels: silent, the one nearest decides about the soul by their nature', () => {
  const g = world();
  const aveline = person(g, 'aveline', { share: 100, faith: 95 });
  const h = fightNow(g, 'varek', [aveline]);
  g.god.hunts.openSoul(h, g.bosses.get('varek'));
  g.god.hunts.resolveSoul(h, null, 'them');
  assert.equal(h.soul.taken, false, 'the faithful will not take a man\'s soul');
});

// ---------------------------------------------------------------- Varek is a person

test('Varek is a person: beaten, he yields and walks off; his soul taken, he is killed through the murder system', () => {
  const g = world();
  const killed = [];
  g.murder = { kill: (v, killer, o) => (killed.push({ v, killer, o }), (v.dead = true), { t: 0 }), die: () => null };
  g.soulTake = { killPerson: (b, killer) => !!g.murder.kill(b, killer, { cause: 'unkindled' }) };
  const rowan = person(g, 'rowan', { share: 100, faith: 100, kills: ['greyjaw', 'lakes_hum'] });
  const h = fightNow(g, 'varek', [rowan]);
  g.bus.on('god_hunt_soul', (p) => {
    if (p.open) g.god.hunts.takeSoul(p.n, true);
  });
  run(g, h);
  assert.equal(h.outcome, 'won');
  assert.equal(killed.length, 1, 'a killing, with its consequences');
  assert.equal(killed[0].killer, rowan, "Rowan's hand");
  // Beaten without the soul: he yields.
  const g2 = world();
  const r2 = person(g2, 'rowan', { share: 100, faith: 100, kills: ['greyjaw', 'lakes_hum'] });
  const h2 = fightNow(g2, 'varek', [r2]);
  g2.bus.on('god_hunt_soul', (p) => {
    if (p.open) g2.god.hunts.takeSoul(p.n, false);
  });
  let yielded = null;
  g2.bus.on('boss_defeated', (p) => (yielded = p.yielded));
  run(g2, h2);
  assert.equal(h2.outcome, 'won');
  assert.equal(yielded, true, 'he yields');
});

// ---------------------------------------------------------------- talking to the great ones

test('boss talk: each in its own character; only some can bargain', () => {
  for (const id of BOSS_IDS) assert.ok(BOSS_MINDS[id]?.voice, id);
  assert.equal(BOSS_MINDS.mother_of_slimes.bargains.length, 0, 'the Mother is not a person');
  assert.ok(BOSS_MINDS.varek.bargains.includes('spare_village'));
  assert.equal(askedFor('Let them go and I will pay'), 'truce');
  assert.equal(askedFor('Leave the village alone'), 'spare_village');
  const m = offlineBossAnswer('mother_of_slimes', 'Leave the village alone, please');
  assert.equal(m.bargain, 'none');
  assert.match(m.say, /…/);
  const v = offlineBossAnswer('varek', 'Leave the village alone and name your price');
  assert.equal(v.bargain, 'spare_village');
  assert.ok(v.price >= BOSS_MINDS.varek.price.spare_village);
});

test('boss talk: only through a follower at its edge; a bargain offered, paid and kept (offline)', async () => {
  const g = world();
  const T2 = g.god.bossTalk;
  const rowan = person(g, 'rowan');
  assert.equal(T2.canTalk('varek').ok, false, 'nobody there');
  const h = fightNow(g, 'varek', [rowan]);
  h.edgeUntil = Infinity;
  assert.ok(T2.canTalk('varek').ok);
  const r = await T2.speak('varek', 'Let my people walk away. What is your price?');
  assert.ok(r.ok);
  assert.equal(r.by, 'offline');
  assert.ok(r.offer, 'he offers');
  g.god.levels.might = 0;
  assert.equal(T2.answer('varek', true).reason, 'might', 'not without the might');
  g.god.levels.might = 100;
  const a = T2.answer('varek', true);
  assert.ok(a.ok && a.accepted);
  assert.ok(g.god.levels.might < 100, 'paid');
  assert.equal(h.truce, r.offer.kind);
  run(g, h, 60);
  assert.ok(h.phase === 'home' || h.done, 'they go home whole');
  assert.equal(g.god.hunts.canSend(rowan, 'varek').ok, false, 'no hunt while the bargain holds');
});

test('boss talk: a stand-in Claude answers in character; the game bounds the bargain and the price', async () => {
  let task = '';
  const provider = { complete: async (o) => ((task = o.task), { say: '…hungry… you…', mood: 'hungry', bargain: 'truce', price: 1 }) };
  const g = world({ provider });
  const rowan = person(g, 'rowan');
  const h = fightNow(g, 'mother_of_slimes', [rowan]);
  h.edgeUntil = Infinity;
  const r = await g.god.bossTalk.speak('mother_of_slimes', 'What are you?');
  assert.equal(r.by, 'claude');
  assert.match(task, /NOT a person/);
  assert.equal(r.offer, null, 'the Mother cannot bargain, whatever Claude says');
  const provider2 = { complete: async () => ({ say: 'Pay me.', mood: 'calm', bargain: 'spare_village', price: 2 }) };
  g.brain.providers.current = () => provider2;
  const v = person(g, 'hess', { x: 81 * T });
  const hv = fightNow(g, 'varek', [v]);
  hv.edgeUntil = Infinity;
  const r2 = await g.god.bossTalk.speak('varek', 'Leave the village alone.');
  assert.equal(r2.offer.kind, 'spare_village');
  assert.equal(r2.offer.price, BOSS_MINDS.varek.price.spare_village, 'never below its price');
  g.god.levels.might = 100;
  g.god.bossTalk.answer('varek', true);
  assert.ok(g.god.bossTalk.spares('varek'), 'no raids from the hills');
  assert.equal(g.god.hunts.truces.varek.until, (g.clock.day ?? 1) + SPARE_DAYS - 1);
  void TRUCE_DAYS;
});

// ---------------------------------------------------------------- raids

test('raids: more likely and bigger with the level and the village\'s fear', () => {
  assert.ok(greatChance(1, 0) < greatChance(5, 0));
  assert.ok(greatChance(3, 0) < greatChance(3, 60));
  assert.ok(greatChance(5, 100) <= 0.75);
  assert.ok(greatSize(1, 0) < greatSize(5, 50));
  // A few a week at level 3 with a little fear.
  const perWeek = greatChance(3, 20) * 7;
  assert.ok(perWeek >= 2 && perWeek <= 4.5, `about ${perWeek.toFixed(1)} a week`);
  for (const L of Object.values(RAID_LANDS)) assert.ok(L.warnText && L.species.length && L.prize);
});

test('raids: a warning first, then a raid from a great one\'s land; nobody standing, it takes', () => {
  const g = world({ level: 3 });
  const R = g.god.raids;
  const warns = [];
  g.bus.on('god_raid_warn', (p) => warns.push(p));
  const w = R.warnGreat('varek', { n: 3 });
  assert.ok(w.ok);
  assert.equal(warns.length, 1);
  assert.match(warns[0].text, /horn/i);
  assert.equal(R.great.phase, 'warned');
  for (let t = 0; t < WARN_SECONDS + 1; t += 0.25) R.update(0.25);
  assert.equal(R.great.phase, 'on');
  assert.equal(R.great.raiders.length, 3);
  assert.ok(R.great.raiders.every((c) => c.species.startsWith('bandit')));
  // Nobody stands: at the prize they take.
  for (const c of R.great.raiders) {
    c.x = R.great.prize.x + 10;
    c.y = R.great.prize.y;
  }
  for (let t = 0; t < TAKE_SECONDS + 2; t += 0.25) R.update(0.25);
  assert.ok(R.great.taken, 'they took the Kettle\'s stores');
  assert.match(g.toasts.join(' '), /Nobody stood/);
});

test('raids: those a gift saves gain faith; those a gift hurts gain fear; never a child wounded', () => {
  const g = world();
  const R = g.god.raids;
  const rowan = person(g, 'rowan', { share: 50 });
  const elda = person(g, 'elda', { share: 0, faith: 10, stance: 'curious', x: 81 * T });
  R.warnGreat('greyjaw', { n: 2 });
  R.startGreat();
  const wolf = R.great.raiders[0];
  wolf.target = elda;
  wolf.x = elda.x + 20;
  wolf.y = elda.y;
  const f0 = g.god.faith.of('elda').faith;
  g.combat.kill(wolf, rowan);
  assert.ok(g.god.faith.of('elda').faith >= f0 + 10, 'saved: faith');
  assert.ok(g.village.rumors.list.some((r) => r.kind === 'god_raid_saved'));
  // Hurt by the power: fear.
  const fear0 = g.god.faith.of('elda').fear || 0;
  g.bus.emit('damage', { source: rowan, target: elda, amount: 5 });
  assert.ok(g.god.faith.of('elda').fear > fear0);
  // The ruins' raid wounds a grown person, never a child.
  const pip = person(g, 'pip', { share: 0, faith: 0, stance: 'unaware', x: 25 * T, y: 53 * T });
  R.endGreat('faded');
  R.warnGreat('bone_warden', { n: 1 });
  R.startGreat();
  R.take(R.great);
  assert.ok(!R.great.wounded || R.great.wounded !== 'pip');
  assert.equal(pip.hp, pip.maxHp);
});

test('raids: a beaten great one or a bargain sends no more raids from its land', () => {
  const g = world();
  const R = g.god.raids;
  assert.ok(R.lands().includes('varek'));
  g.god.hunts.truces.varek = { until: (g.clock.day ?? 1) + 3, kind: 'spare_village', spare: true };
  assert.ok(!R.lands().includes('varek'));
  g.bosses.record('greyjaw').defeated = true;
  assert.ok(!R.lands().includes('greyjaw'));
});

test('raids: rumors of hunts and raids are the village\'s kinds', () => {
  for (const k of ['god_hunt_out', 'god_hunt_won', 'god_hunt_fled', 'god_hunt_dead', 'god_truce', 'god_raid_saved', 'god_raid_hurt', 'god_raid_took']) {
    assert.ok(GOD_RUMORS[k], k);
    assert.ok(RUMOR_KINDS[k], k);
  }
});

// ---------------------------------------------------------------- saves

test('saves: step 4 round-trips; saves from steps 1-3 load with no hunts', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100, kills: ['varek'] });
  g.god.hunts.vessels.get('rowan').souls.push('varek');
  g.god.hunts.send(rowan, 'mother_of_slimes', 'card');
  g.god.hunts.truces.greyjaw = { until: 9, kind: 'truce', spare: true };
  g.god.raids.plan = { day: 3, hour: 14, land: 'varek' };
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  person(g2, 'rowan', { share: 100 });
  g2.god.deserialize(d);
  assert.deepEqual(g2.god.hunts.vesselOf('rowan').souls, ['varek']);
  assert.equal(g2.god.hunts.active().length, 1);
  assert.equal(g2.god.hunts.truces.greyjaw.until, 9);
  assert.equal(g2.god.raids.plan.land, 'varek');
  // Steps 1, 2, 3: no hunts, no vessels, no raids' plan; nothing breaks.
  for (const old of [{ pool: 30, gifts: [] }, { pool: 30, gifts: [], faith: { people: [] } }, { pool: 40, gifts: [], faith: { people: [] }, levels: { renown: 50, might: 10 } }]) {
    const g3 = world();
    g3.god.deserialize(old);
    assert.equal(g3.god.hunts.active().length, 0);
    assert.equal(g3.god.hunts.vessels.size, 0);
    assert.equal(g3.god.raids.plan, null);
  }
});

// ---------------------------------------------------------------- the step 4 tester's findings

test('finding 1: health, might and armour are the same after any number of saves and loads (vessel, mid-fight body)', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100, kills: ['varek'] });
  const want = { maxHp: rowan.maxHp, atk: rowan.atk, def: rowan.def };
  g.god.hunts.body(rowan, true); // mid-fight: the champion's body is on
  let saved = JSON.parse(JSON.stringify(g.god.serialize()));
  let kept = { maxHp: rowan.maxHp, atk: rowan.atk, def: rowan.def }; // what a save of the villager keeps
  for (let i = 0; i < 3; i++) {
    const g2 = world();
    const r2 = person(g2, 'rowan', { share: 100 });
    Object.assign(r2, kept);
    g2.god.deserialize(saved);
    g2.god.hunts.afterBegin();
    assert.deepEqual({ maxHp: r2.maxHp, atk: r2.atk, def: r2.def }, want, `load ${i + 1}`);
    saved = JSON.parse(JSON.stringify(g2.god.serialize()));
    kept = { maxHp: r2.maxHp, atk: r2.atk, def: r2.def };
  }
});

test('finding 2: a warning or an everyday word is never an urging', () => {
  const g = world();
  const rowan = person(g, 'rowan');
  for (const t of ["Don't go near Greyjaw.", 'Go home to your mother tonight.', 'Go to the lake and fish.', 'Never fight the Iron Shepherd, it is too strong.', 'Stay away from Varek.', 'The storm is coming, go inside.']) assert.equal(g.god.hunts.heard(rowan, t, 'words'), null, t);
  assert.ok(g.god.hunts.heard(rowan, 'Go and kill the Mother of Slimes.', 'words')?.ok);
});

test('finding 3: the HUD lists every hunt in hand, a waiting soul first', async () => {
  const { huntRows } = await import('../src/god/view4.js');
  const list = Array.from({ length: 6 }, (_, i) => ({ n: i + 1, done: false, soul: i === 0 ? { open: true } : null, t: 0 }));
  list.push({ n: 7, done: true, homeSince: 0, t: 0 }, { n: 8, done: true, homeSince: 0, t: 0 }, { n: 9, done: true, homeSince: 0, t: 0 });
  const rows = huntRows({ list }, 10);
  assert.equal(rows.filter((r) => !r.done).length, 6, 'all six');
  assert.equal(rows[0].n, 1, 'the soul prompt first');
  assert.equal(rows.filter((r) => r.done).length, 2);
});

test('finding 4: called back mid-fight is no defeat (no lockout, no "wounded" for the unhurt); the fallen are carried out', () => {
  const g = world();
  const rowan = person(g, 'rowan', { share: 100 });
  const h = fightNow(g, 'varek', [rowan]);
  for (let t = 0; t < 4 && h.phase !== 'fight'; t += DT) {
    simStep(g, DT);
    g.god.update(DT);
  }
  assert.equal(h.phase, 'fight');
  rowan.hp = rowan.maxHp;
  g.god.hunts.callBack(h.n);
  assert.equal(h.outcome, 'called');
  assert.equal(g.god.hunts.refusedAt['rowan:varek'], undefined, 'he can be sent again');
  assert.ok(!h.log.some((l) => /wounded|lost against/.test(l.text)), h.log.map((l) => l.text).join(' | '));
  assert.ok(h.log.some((l) => /at your call/.test(l.text)));
  assert.equal(g.bosses.status('varek'), 'waiting', 'he goes home whole');
});

test('finding 5 and 6: Varek beaten is spared, not "killed"; silent, nobody takes a man\'s soul', () => {
  let done = null;
  for (let i = 0; i < 4 && !done; i++) {
    const g = world();
    const rowan = person(g, 'rowan', { share: 100, faith: 100, kills: ['greyjaw', 'lakes_hum'] });
    const h = fightNow(g, 'varek', [rowan]);
    run(g, h);
    if (h.outcome === 'won') done = { g, h };
  }
  assert.ok(done, 'won once');
  const { g, h } = done;
  assert.equal(h.soul?.taken, false, 'the god said nothing: his soul stays');
  assert.ok(h.log.some((l) => /yielded and walked off/.test(l.text)), h.log.map((l) => l.text).join(' | '));
  assert.ok(!h.log.some((l) => /killed Varek/.test(l.text)));
  assert.doesNotMatch(g.god.thoughts.get('rowan')?.thought || '', /is dead/);
});

test('finding 7: the raids\' words have no doubled "the"', () => {
  const g = world();
  const R = g.god.raids;
  for (const land of Object.keys(RAID_LANDS)) {
    R.warnGreat(land, { n: 1 });
    R.startGreat();
    R.take(R.great);
    R.endGreat('took');
    R.warnGreat(land, { n: 1 });
    R.startGreat();
    R.endGreat('faded');
  }
  const all = [...g.toasts, ...g.god.log.map((l) => l.text)].join(' | ');
  assert.doesNotMatch(all, /\b[Tt]he the\b|The Greyjaw|The bandits|The slimes/);
});

test('finding 8: family on either side of the bond is known (Tobias -> Tansy)', () => {
  const g = world();
  const tobias = person(g, 'tobias', { share: 10 });
  person(g, 'tansy', { share: 0, faith: 0, stance: 'unaware', x: 70 * T });
  assert.ok(g.god.hunts.kinOf(tobias).has('tansy'));
});

test('finding 9 and 10: long words wrap in the talk, the great one\'s card is in sentence case, the raid box has room', async () => {
  const css = readFileSync(new URL('../src/styles/god.css', import.meta.url), 'utf8');
  assert.match(css, /\.god-talk-line \{\s*overflow-wrap: anywhere;/);
  assert.match(css, /\.god-card-sub\.god-boss-sub \{\s*text-transform: none;/);
  assert.match(css, /\.god-raid-box \{\s*display: grid;/);
  const v4 = readFileSync(new URL('../src/god/view4.js', import.meta.url), 'utf8');
  assert.match(v4, /→ \$\{midName\(hu\.boss\)\}/);
  const g = world();
  const rowan = person(g, 'rowan');
  const h = fightNow(g, 'varek', [rowan]);
  h.phase = 'travel';
  rowan.x = g.god.hunts.edgeSpot(h, rowan).x;
  rowan.y = g.god.hunts.edgeSpot(h, rowan).y;
  g.god.hunts.step(h);
  assert.match(g.toasts.join(' '), /speak to him now/);
});
