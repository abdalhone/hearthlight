// Round 17, part 2: twice as strong foes (src/core/foe_power.js). Every enemy and boss has twice
// the health, deals twice the damage, has twice the armour and twice the resistance (statuses
// last half as long on it; a damage type it resists gets through half as much). One multiplier.
// The player, Lyra, villagers, guards, companions, pets and harmless wildlife are unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from '../scripts/stats_sim.mjs';
import { SPECIES, spawnCreature } from '../src/entities/monsters.js';
import { BOSSES, BOSS_IDS } from '../src/bosses/defs.js';
import { FOE_POWER, FOE_POWER_DEFAULT, isFoe, foeDamageMul, tuneFoePower } from '../src/core/foe_power.js';
import { Actor } from '../src/entities/entity.js';

const FIGHTERS = Object.keys(SPECIES).filter((k) => SPECIES[k].atk > 0 && !SPECIES[k].pet && !SPECIES[k].village);
const HARMLESS = Object.keys(SPECIES).filter((k) => !FIGHTERS.includes(k));

test('one multiplier: two for health, damage, armour and resistance', () => {
  assert.deepEqual({ ...FOE_POWER_DEFAULT }, { health: 2, damage: 2, armor: 2, resist: 2 });
  assert.deepEqual({ ...FOE_POWER }, { ...FOE_POWER_DEFAULT });
});

test('every creature that fights: twice the health and armour of its species', () => {
  const g = makeGame({ bosses: false });
  assert.ok(FIGHTERS.includes('slime') && FIGHTERS.includes('wolf') && FIGHTERS.includes('bandit') && FIGHTERS.includes('boar'));
  for (const sp of FIGHTERS) {
    const c = spawnCreature(g, sp, 400, 400);
    assert.equal(c.maxHp, SPECIES[sp].hp * 2, `${sp} health`);
    assert.equal(c.hp, c.maxHp, `${sp} starts whole`);
    assert.equal(c.def, SPECIES[sp].def * 2, `${sp} armour`);
    assert.ok(isFoe(c), `${sp} is a foe`);
  }
});

test('harmless creatures and pets are unchanged', () => {
  const g = makeGame({ bosses: false });
  assert.ok(HARMLESS.includes('chicken') && HARMLESS.includes('cat') && HARMLESS.includes('deer') && HARMLESS.includes('rabbit'));
  for (const sp of HARMLESS) {
    const c = spawnCreature(g, sp, 400, 400);
    assert.equal(c.maxHp, SPECIES[sp].hp, `${sp} health`);
    assert.ok(!isFoe(c));
  }
});

test('all eight bosses: twice the health and armour of defs.js', () => {
  const g = makeGame({ level: 15 });
  assert.equal(BOSS_IDS.length, 8);
  for (const id of BOSS_IDS) {
    const b = g.bosses.get(id);
    assert.ok(b, `${id} in the world`);
    assert.equal(b.maxHp, BOSSES[id].hp * 2, `${id} health`);
    assert.equal(b.def, BOSSES[id].def * 2, `${id} armour`);
    assert.ok(isFoe(b));
    assert.equal(foeDamageMul(b), 2);
    // the blow cap follows the doubled health: still 3% of it
    assert.equal(b.capBlow(1e6), Math.ceil(b.maxHp * 0.03));
  }
});

test('a foe hits twice as hard; the player, Lyra and a villager hit as before', () => {
  const g = makeGame({ level: 5, bosses: false });
  const P = g.player;
  const wolf = spawnCreature(g, 'wolf', P.x + 10, P.y);
  const blow = (src, tgt) => {
    tgt.hp = tgt.maxHp;
    tgt.invuln = 0;
    tgt.def = 0;
    return g.combat.damage(src, tgt, 10, { exact: true, crit: false, kind: 'melee' });
  };
  g.stats.get = ((get) => (a, k) => (k === 'dodge' ? 0 : get.call(g.stats, a, k)))(g.stats.get);
  const P0 = { ...P };
  void P0;
  const toPlayer = blow(wolf, P);
  const lyra = g.entities.add(new Actor(g, { id: 'lyra', name: 'Lyra', faction: 'player', maxHp: 50, atk: 7, x: P.x, y: P.y + 30 }));
  const villager = g.entities.add(new Actor(g, { id: 'bram', name: 'Bram', faction: 'villager', maxHp: 50, atk: 7, x: P.x, y: P.y + 40 }));
  const dummy = spawnCreature(g, 'bandit', P.x - 20, P.y);
  dummy.def = 0;
  const pf = g.stats.get(P, 'dmgDealt');
  const lf = g.stats.get(lyra, 'dmgDealt');
  const vf = g.stats.get(villager, 'dmgDealt');
  const wolfF = g.stats.get(wolf, 'dmgDealt');
  // the player's blow on a bandit: no foe multiplier
  assert.equal(blow(P, dummy), Math.round(10 * pf));
  assert.equal(foeDamageMul(P), 1);
  assert.equal(foeDamageMul(lyra), 1);
  assert.equal(foeDamageMul(villager), 1);
  assert.equal(lf, 1);
  assert.equal(vf, 1);
  // the wolf's blow on the player: twice (and its own level threat, as before)
  assert.equal(toPlayer, Math.max(1, Math.round(10 * 2 * wolfF * g.stats.get(P, 'dmgTaken'))));
});

test('player, Lyra and villagers keep their health (no foe power on people)', () => {
  const g = makeGame({ level: 1, bosses: false });
  const P = g.player;
  assert.ok(!P.foePowered && !isFoe(P));
  const lyra = new Actor(g, { id: 'lyra', name: 'Lyra', faction: 'player', maxHp: 50 });
  assert.equal(lyra.maxHp, 50);
  assert.ok(!isFoe(lyra));
  const v = new Actor(g, { id: 'elda', name: 'Elda', faction: 'villager', maxHp: 40 });
  assert.ok(!isFoe(v));
});

test('twice the resistance: statuses last half as long, a resisted type gets through half as much', () => {
  const g = makeGame({ level: 5, bosses: false });
  const P = g.player;
  const wolf = spawnCreature(g, 'wolf', P.x + 30, P.y);
  const st = g.magic.status;
  const a = st.apply(wolf, 'burning', { src: P, potency: 1 });
  assert.ok(a, 'it burns');
  const tuned = a.t;
  st.clear?.(wolf);
  wolf.magicStatus = [];
  wolf.statusImmune = {};
  tuneFoePower({ health: 2, damage: 2, armor: 2, resist: 1 });
  try {
    const b = st.apply(wolf, 'burning', { src: P, potency: 1 });
    assert.ok(Math.abs(tuned * 2 - b.t) < 1e-6, `half as long (${tuned} vs ${b.t})`);
  } finally {
    tuneFoePower();
  }
  const varek = makeGame({ level: 5 }).bosses.get('varek');
  assert.equal(varek.resist.fire, 0.5);
  assert.equal(g.combat.resistMul(varek, null, 'fire'), 0.25, 'fire half again');
  assert.equal(g.combat.resistMul(varek, null, 'frost'), 1, 'no resistance: unchanged');
  const warden = makeGame({ level: 9 }).bosses.get('bone_warden');
  assert.equal(g.combat.resistMul(warden, null, 'light'), 1.3, 'a weakness stays a weakness');
});

test('the multiplier is the one knob: at 1 a boss is as defs.js wrote it', () => {
  tuneFoePower({ health: 1, damage: 1, armor: 1, resist: 1 });
  try {
    const g = makeGame({ level: 5 });
    const b = g.bosses.get('varek');
    assert.equal(b.maxHp, BOSSES.varek.hp);
    assert.equal(foeDamageMul(b), 1);
  } finally {
    tuneFoePower();
  }
});
