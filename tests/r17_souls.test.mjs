// Round 17, part 3: a boss's soul (src/bosses/soul_take.js, soul_powers.js). The prompt only
// under 15% and only on a boss; the contest (strong bosses struggle; a blow, letting go or a
// roll ends it; a soul pulled back to nothing breaks free); taking it kills the boss and gives
// its power, a soul card pick, a permanent boost and coldfire; Varek dies as a person; every
// power works; finishing or sparing stays as it was; saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, step, foe } from './helpers/power_world.mjs';
import { BOSS_IDS } from '../src/bosses/defs.js';
import { POWERS, SOUL_BOOSTS } from '../src/bosses/soul_powers.js';
import { SOUL_AT, contest, bossSoulStrength } from '../src/bosses/soul_take.js';
import { soulCardsOf } from '../src/cards/data.js';
import { installUnkindle } from '../src/core/plugins/soul.js';

function fightAt(id, level = 15) {
  const g = makeWorld({ level });
  g.bosses.startFight(id);
  const b = g.bosses.get(id);
  assert.ok(b && b.mode === 'fight', `${id} fights`);
  const P = g.player;
  P.x = b.x + (b.radius || 10) + 20;
  P.y = b.y;
  P.hp = P.maxHp = 9999;
  return { g, b, P };
}

function pullToEnd(g, b, secs = 20) {
  const st = g.soulTake;
  st.hold(true);
  for (let i = 0; i < secs * 30 && st.channel !== null || (i === 0); i++) {
    b.x = b.home?.x ?? b.x;
    step(g, 1 / 30);
    if (!st.channel && i > 0) break;
  }
  st.hold(false);
}

test('eight powers, eight boosts, three soul cards each', () => {
  for (const id of BOSS_IDS) {
    assert.ok(POWERS[id] && POWERS[id].name && POWERS[id].cd > 0 && typeof POWERS[id].use === 'function', id);
    assert.ok(SOUL_BOOSTS[id]?.words, id);
    assert.equal(soulCardsOf(id).length, 3, id);
  }
  assert.equal(new Set(BOSS_IDS.map((id) => POWERS[id].id)).size, 8);
});

test('the prompt shows only on a boss under 15%, in reach and in sight', () => {
  const { g, b, P } = fightAt('greyjaw');
  const st = g.soulTake;
  b.hp = b.maxHp * 0.5;
  step(g, 1 / 30);
  assert.equal(st.candidate, null);
  assert.equal(st.why, 'strong');
  b.hp = b.maxHp * (SOUL_AT - 0.01);
  P.x = b.x + 200;
  step(g, 1 / 30);
  assert.equal(st.candidate, null);
  P.x = b.x + (b.radius || 10) + 20;
  P.y = b.y;
  b.soulHeld = false;
  step(g, 1 / 30);
  assert.equal(st.candidate, b, 'its soul shows');
  // never on a creature that is not a boss
  const g2 = makeWorld();
  const w = foe(g2, 'wolf', 14, 0);
  w.hp = 1;
  step(g2, 1 / 30);
  assert.equal(g2.soulTake.candidate, null);
});

test('a strong boss struggles back; the contest grows with its strength', () => {
  const easy = contest(0.5);
  const hard = contest(1.6);
  assert.ok(!easy.struggles && hard.struggles);
  assert.ok(hard.dur > easy.dur && hard.jerk > easy.jerk);
  assert.ok(bossSoulStrength({ info: { level: 11 } }) > bossSoulStrength({ info: { level: 4 } }));
});

test('taking a soul: the boss dies; its power, a soul card pick, a boost and coldfire are yours', () => {
  const { g, b, P } = fightAt('greyjaw', 15);
  installUnkindle(g, { fx: false, view: false });
  const atk0 = g.stats.get(P, 'atk');
  b.hp = b.maxHp * 0.1;
  const seen = [];
  for (const ev of ['soul_begin', 'soul_struggle', 'soul_end', 'boss_soul_taken', 'boss_defeated']) g.bus.on(ev, (p) => seen.push([ev, p]));
  pullToEnd(g, b);
  const end = seen.find(([e]) => e === 'soul_end')?.[1];
  assert.equal(end?.outcome, 'taken', JSON.stringify(seen.map(([e, p]) => [e, p.outcome, p.why])));
  assert.equal(g.soulTake.active, POWERS.greyjaw.id);
  assert.equal(g.cards.soulsOwed[0], 'greyjaw');
  assert.equal(g.cards.offer().soul, 'greyjaw');
  assert.ok(g.stats.get(P, 'atk') > atk0, 'permanent boost');
  assert.ok(g.unkindle.coldfire.bar > 0, 'coldfire fed');
  step(g, 3);
  assert.ok(g.bosses.isDefeated('greyjaw'));
  assert.ok(b.dead || b.removed || b.mode === 'gone', 'it died');
  assert.ok(seen.some(([e, p]) => e === 'boss_defeated' && p.soul));
});

test('a blow on you, letting go or a roll ends the pull; the boss is held while it lasts', () => {
  const { g, b, P } = fightAt('varek', 15);
  b.hp = b.maxHp * 0.1;
  const st = g.soulTake;
  st.hold(true);
  step(g, 0.2);
  assert.ok(st.channel, 'pulling');
  assert.ok(b.soulHeld && !b.move, 'held');
  const other = foe(g, 'bandit', 0, 30);
  P.invuln = 0;
  g.combat.damage(other, P, 5, { exact: true, crit: false });
  assert.equal(st.channel, null, 'a blow ends it');
  assert.ok(!b.soulHeld);
  step(g, 0.1);
  assert.ok(st.channel, 'held again');
  st.hold(false);
  step(g, 1 / 30);
  assert.equal(st.channel, null, 'let go');
});

test('too strong a soul for a weak hand tears free and the boss fights on', () => {
  const { g, b, P } = fightAt('iron_shepherd', 1);
  b.hp = b.maxHp * 0.1;
  const hp0 = b.hp;
  const st = g.soulTake;
  st.playerPower = () => 12; // a level-1 stranger against the Shepherd
  let out = null;
  g.bus.on('soul_end', (p) => (out = p.outcome));
  st.hold(true);
  for (let i = 0; i < 30 * 25 && out == null; i++) step(g, 1 / 30);
  assert.equal(out, 'freed');
  assert.ok(b.hp > hp0 && b.mode === 'fight');
  assert.ok(!st.candidateFor(P), 'not again at once');
});

test('finishing a boss the normal way stays possible (no soul, no boost)', () => {
  const { g, b, P } = fightAt('greyjaw', 15);
  b.hp = 1;
  b.invuln = 0;
  b.guardT = 0;
  g.combat.damage(P, b, 50, { exact: true, crit: false });
  step(g, 4);
  assert.ok(g.bosses.isDefeated('greyjaw'));
  assert.deepEqual(g.soulTake.taken, {});
  assert.equal(g.cards.pending(), 0);
});

test('Varek beaten the normal way yields and walks off; his soul taken, he dies as a person', () => {
  {
    const { g, b, P } = fightAt('varek', 15);
    b.hp = 1;
    b.invuln = 0;
    g.combat.damage(P, b, 50, { exact: true, crit: false });
    step(g, 8);
    assert.ok(!g.flags.varek_killed);
  }
  const { g, b } = fightAt('varek', 15);
  const killed = [];
  g.bus.on('villager_killed', (p) => killed.push(p));
  const { Murder } = awaitMurder;
  g.murder = new Murder(g);
  b.hp = b.maxHp * 0.1;
  pullToEnd(g, b);
  step(g, 3);
  assert.equal(killed.length, 1, 'a killing');
  assert.equal(killed[0].id, 'varek');
  assert.equal(killed[0].cause, 'unkindled');
  assert.ok(g.flags.varek_killed);
  assert.ok(g.murder.dead.varek, 'his record');
});

const awaitMurder = await import('../src/murder/murder.js');

test('every power goes off: a mark, a hit, a cooldown', () => {
  for (const id of BOSS_IDS) {
    const g = makeWorld({ level: 10 });
    const P = g.player;
    const st = g.soulTake;
    st.taken[id] = 1;
    st.powers = [POWERS[id].id];
    st.active = POWERS[id].id;
    const w = foe(g, 'bandit', 24, 0);
    w.maxHp = w.hp = 99999;
    P.faceToward(w.x, w.y);
    const h0 = w.hp;
    let shown = 0;
    assert.ok(st.usePower({ x: w.x, y: w.y }), id);
    assert.ok(!st.powerReady(), `${id} cools down`);
    assert.ok(!st.usePower(), `${id} not twice`);
    for (let i = 0; i < 90; i++) {
      w.x = P.x + 24;
      w.y = P.y;
      if (w.knock) w.knock.x = w.knock.y = 0;
      step(g, 1 / 30);
      shown = Math.max(shown, g.cardFx.zones.length + g.cardFx.minions.length);
    }
    if (id === 'bone_warden') assert.ok(g.cardFx.shield > 0 || st.shieldUntil > 0, id);
    else assert.ok(w.hp < h0, `${id} hit (${h0} -> ${w.hp})`);
    assert.ok(shown > 0, `${id} shows`);
  }
});

test('the boosts are permanent and saved; the powers are saved', () => {
  const g = makeWorld();
  const st = g.soulTake;
  st.taken = { varek: 3, lakes_hum: 4 };
  st.powers = [POWERS.varek.id, POWERS.lakes_hum.id];
  st.active = POWERS.lakes_hum.id;
  const d = JSON.parse(JSON.stringify(st.serialize()));
  const g2 = makeWorld();
  const hp0 = g2.stats.get(g2.player, 'maxHp');
  g2.soulTake.deserialize(d);
  assert.deepEqual(g2.soulTake.taken, { varek: 3, lakes_hum: 4 });
  assert.equal(g2.soulTake.active, POWERS.lakes_hum.id);
  assert.equal(g2.stats.get(g2.player, 'maxHp'), hp0 + 20);
  g2.soulTake.deserialize(null);
  assert.deepEqual(g2.soulTake.taken, {});
});

// ------------------------------------------------------------------ the tester's findings (round 17)

test('tester #2/#3: a struggle never throws you out of reach; a stalemate tears free in the end', async () => {
  const { pullNet } = await import('../src/bosses/soul_take.js');
  const { g, b, P } = fightAt('storm_echo', 8);
  b.hp = b.maxHp * 0.1;
  const st = g.soulTake;
  st.playerPower = () => bossSoulStrength(b) / 2.2; // the old stalemate ratio
  assert.ok(pullNet(2.2) <= 0.02, 'reads as too strong');
  const x0 = P.x;
  let out = null;
  g.bus.on('soul_end', (p) => (out = p));
  st.hold(true);
  for (let i = 0; i < 30 * 30 && !out; i++) step(g, 1 / 30);
  assert.ok(Math.abs(P.x - x0) < 4, `not thrown back (${P.x - x0})`);
  assert.equal(out?.outcome, 'freed', JSON.stringify(out));
});

test('tester #4/#5: the Gravelight Shield turns only foes\' shots, holds 6 s, and keeps its own count', async () => {
  const { Actor } = await import('../src/entities/entity.js');
  const g = makeWorld({ level: 10 });
  const P = g.player;
  const st = g.soulTake;
  st.taken.bone_warden = 1;
  st.powers = [POWERS.bone_warden.id];
  st.active = POWERS.bone_warden.id;
  g.cards.held.set('weaveward', 1);
  st.usePower();
  const lyra = g.entities.add(new Actor(g, { id: 'lyra', name: 'Lyra', faction: 'player', maxHp: 50, x: P.x - 60, y: P.y }));
  g.companion = lyra;
  const shot = g.combat.shoot(lyra, P.x + 80, P.y, 'bolt', { lock: 0 });
  shot.x = P.x + 2;
  shot.y = P.y;
  step(g, 1 / 30);
  assert.notEqual(shot.owner, P, "Lyra's bolt is not turned");
  const t0 = g.cardFx.tempShield;
  assert.ok(t0 > 40);
  g.bus.emit('spell_cast', { caster: P, plan: null, cast: null });
  assert.equal(g.cardFx.tempShield, t0, 'Woven Guard does not cut it');
  step(g, 6.3);
  P.invuln = 0;
  const w = foe(g, 'bandit', 14, 0);
  const hp = P.hp;
  g.cardFx.shield = 0;
  g.combat.damage(w, P, 10, { exact: true, crit: false });
  assert.ok(P.hp < hp, 'gone after 6 s');
});

test('tester #7: a power\'s wind-up ring is no ward', () => {
  const g = makeWorld({ level: 10 });
  const st = g.soulTake;
  st.taken.varek = 1;
  st.powers = [POWERS.varek.id];
  st.active = POWERS.varek.id;
  st.usePower();
  assert.ok(!g.cardFx.zones.some((z) => z.kind === 'ward'));
  assert.ok(g.cardFx.zones.some((z) => z.kind === 'windring'));
});

test('tester #8: opening a panel breaks the pull', () => {
  const { g, b } = fightAt('greyjaw', 15);
  b.hp = b.maxHp * 0.1;
  g.soulTake.hold(true);
  step(g, 0.2);
  assert.ok(g.soulTake.channel);
  g.bus.emit('ui_open', { panel: 'character' });
  assert.equal(g.soulTake.channel, null);
  assert.ok(!g.soulTake.holding, 'X must be pressed again');
});

test('tester #10: cooldowns survive a save', () => {
  const g = makeWorld();
  const st = g.soulTake;
  st.taken.varek = 1;
  st.powers = [POWERS.varek.id];
  st.active = POWERS.varek.id;
  st.usePower();
  g.cardFx.cool('wind', 50);
  const d = JSON.parse(JSON.stringify(st.serialize()));
  const g2 = makeWorld();
  g2.soulTake.deserialize(d);
  assert.ok(g2.soulTake.cooldownLeft(POWERS.varek.id) > 7);
  assert.ok(!g2.cardFx.ready('wind'));
});
