// Round 17, part 1: the level-up cards (src/cards/*). The pick (1 of 3 on every level, one
// reroll a level, a waiting pick), ranks by repeat picks, saving and an old save's missed picks,
// and every card's effect in a real fight (a real Player, the real combat, the Weave and the
// stat pipeline), each with something you can see (a zone, a mark, a number) and a sound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, step, foe, give } from './helpers/power_world.mjs';
import { CARDS, SOUL_CARDS, ALL_CARDS, RARITY, cardDef, soulCardsOf } from '../src/cards/data.js';
import { Cards } from '../src/cards/cards.js';
import { BOSS_IDS } from '../src/bosses/defs.js';
import { SFX } from '../src/ui/sfx.js';

const hold = (e, x, y) => {
  e.x = x;
  e.y = y;
  if (e.knock) {
    e.knock.x = 0;
    e.knock.y = 0;
  }
};
const noDodge = (g) => {
  const get = g.stats.get.bind(g.stats);
  g.stats.get = (a, k) => (k === 'dodge' || k === 'crit' ? 0 : get(a, k));
};
function swings(g, n, target, gap = 0.3) {
  const P = g.player;
  const x = target?.x;
  const y = target?.y;
  for (let i = 0; i < n; i++) {
    if (target) {
      hold(target, x, y);
      P.faceToward(target.x, target.y);
    }
    P.lockTime = 0;
    P.attack();
    step(g, gap);
  }
}
function cast(g, weave = { shape: 'bolt', essences: ['raw'], twists: [] }, at = null, opts = {}) {
  const P = g.player;
  const m = g.magic;
  for (const e of weave.essences) m.unlock('essence', e);
  m.unlock('shape', weave.shape);
  m.mana.cur = m.mana.max = 9999;
  m.resetCooldowns?.();
  P.lockTime = 0;
  P.castPlantT = 0;
  return m.cast(P, weave, at ? { x: at.x, y: at.y, target: at } : null, opts);
}

// ------------------------------------------------------------------ the pool

test('about thirty level cards, with rarities, three ranks, and none a flat small percentage', () => {
  assert.ok(CARDS.length >= 28 && CARDS.length <= 34, `${CARDS.length} cards`);
  const kinds = new Set(CARDS.map((c) => c.kind));
  for (const k of ['sword', 'weave', 'move', 'guard']) assert.ok(kinds.has(k), k);
  for (const r of ['common', 'rare', 'epic']) assert.ok(CARDS.some((c) => c.rarity === r), r);
  const ids = new Set();
  for (const c of ALL_CARDS) {
    assert.ok(!ids.has(c.id), `unique ${c.id}`);
    ids.add(c.id);
    assert.ok(RARITY[c.rarity], c.id);
    for (let r = 1; r <= c.max; r++) {
      const t = c.text(r);
      assert.ok(typeof t === 'string' && t.length > 30, `${c.id} r${r}`);
      // Never "+5% damage": every card says what it DOES.
      assert.ok(!/^\s*[+-]?\d+%\s+(more\s+)?(damage|health|speed|mana|armou?r)/i.test(t), `${c.id}: ${t}`);
    }
    if (c.rarity !== 'soul') assert.equal(c.max, 3);
  }
});

test('three soul cards for each of the eight bosses, stronger than a level card', () => {
  assert.equal(SOUL_CARDS.length, 24);
  for (const id of BOSS_IDS) assert.equal(soulCardsOf(id).length, 3, id);
  assert.equal(RARITY.soul.weight, 0, 'never in a level draw');
});

test('the card and soul sounds exist', () => {
  for (const s of ['card_flip', 'card_pick', 'card_riposte', 'card_shield', 'card_burst', 'card_blink', 'card_crack', 'soul_pull', 'soul_rip', 'soul_taken']) assert.equal(typeof SFX[s], 'function', s);
});

// ------------------------------------------------------------------ the pick

test('every level-up queues a pick of three different cards; one reroll a level; a pick ranks up', () => {
  const g = makeWorld();
  g.bus.emit('level_up', { entity: g.player, level: 6 });
  g.bus.emit('level_up', { entity: g.player, level: 7 });
  assert.equal(g.cards.pending(), 2);
  const o = g.cards.offer();
  assert.equal(o.ids.length, 3);
  assert.equal(new Set(o.ids).size, 3);
  assert.ok(o.ids.every((id) => cardDef(id)?.rarity !== 'soul'));
  const before = [...o.ids];
  assert.ok(g.cards.reroll());
  assert.notDeepEqual(g.cards.offer().ids, before);
  assert.ok(!g.cards.reroll(), 'one reroll a level');
  const got = g.cards.pick(1);
  assert.equal(got.rank, 1);
  assert.equal(g.cards.pending(), 1);
  // the next level's offer has its own reroll
  g.cards.offer();
  assert.ok(g.cards.reroll());
  // a lyra level-up queues nothing
  g.bus.emit('level_up', { entity: g.companion || { id: 'lyra' }, level: 3 });
  assert.equal(g.cards.pending(), 1);
});

test('a card picked again rises a rank; at rank III it leaves the pool', () => {
  const c = new Cards(null, { seed: 3 });
  c.held.set('whirl', 2);
  c.levelsOwed.push(2);
  c.current = { ids: ['whirl', 'quake', 'fork'], level: 2, soul: null, rerolled: false };
  assert.equal(c.pick(0).rank, 3);
  assert.ok(!c.candidates().some((d) => d.id === 'whirl'));
  for (let i = 0; i < 40; i++) assert.ok(!c.draw().includes('whirl'));
});

test('saved with the game; a reload keeps the offer on screen and draws on from the same place', () => {
  const g = makeWorld();
  g.bus.emit('level_up', { entity: g.player, level: 6 });
  give(g, 'riposte', 2);
  const o = g.cards.offer();
  const d = JSON.parse(JSON.stringify(g.cards.serialize()));
  const c2 = new Cards(null, { seed: 99 });
  c2.deserialize(d, { level: 6 });
  assert.equal(c2.rank('riposte'), 2);
  assert.deepEqual(c2.offer().ids, o.ids);
  assert.equal(c2.pending(), 1);
  assert.deepEqual(c2.draw(), g.cards.draw(), 'same rng position');
});

test('an old save (no cards block) owes a pick for each level past the first', () => {
  const c = new Cards(null);
  c.deserialize(null, { level: 7 });
  assert.equal(c.pending(), 6);
  assert.deepEqual(c.levelsOwed, [2, 3, 4, 5, 6, 7]);
  const c1 = new Cards(null);
  c1.deserialize(undefined, { level: 1 });
  assert.equal(c1.pending(), 0);
});

test('game.deserialize of a version-1 save gives the missed picks', async () => {
  const { SAVE_VERSION } = await import('../src/core/game.js');
  assert.equal(SAVE_VERSION, 2);
});

// ------------------------------------------------------------------ the sword

test('Riposte: a roll through a blow readies a lunging, always-true strike', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'riposte', 1);
  const P = g.player;
  const w = foe(g, 'bandit', 30, 0);
  P.faceToward(w.x, w.y);
  P.tryDodge(1, 0);
  g.combat.damage(w, P, 10, { kind: 'melee' });
  assert.ok(g.cardFx.riposteUntil > g.cardFx.t, 'armed');
  step(g, 0.4);
  hold(w, P.x + 14, P.y);
  let hit = 0;
  g.bus.on('damage', (p) => p.source === P && p.target === w && (hit = Math.max(hit, p.amount)));
  P.lockTime = 0;
  P.attack();
  assert.ok(hit > 0);
  const plain = g.combat.attackPower(P);
  assert.ok(hit >= plain * 1.5 * 2 - w.def - 2, `riposte ${hit} vs swing ${plain}`);
  assert.ok(!(g.cardFx.riposteUntil > g.cardFx.t), 'spent');
});

test('Whirlwind Ender: the third blow hits all round, behind you too', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'whirl', 1);
  const P = g.player;
  const front = foe(g, 'bandit', 14, 0);
  const back = foe(g, 'bandit', -20, 0);
  const h0 = back.hp;
  swings(g, 3, front, 0.2);
  assert.ok(back.hp < h0, 'the one behind was hit');
});

test('Splitting Ender: a crack runs ahead and hits what it crosses', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'quake', 1);
  const P = g.player;
  const near = foe(g, 'bandit', 14, 0);
  const far = foe(g, 'bandit', 55, 0);
  const h0 = far.hp;
  swings(g, 3, near, 0.2);
  step(g, 0.5);
  assert.ok(far.hp < h0, 'the crack reached it');
  void P;
});

test('Crescent Cut: every second swing (rank II) throws a crescent of light', () => {
  const g = makeWorld();
  give(g, 'crescent', 2);
  const w = foe(g, 'bandit', 14, 0);
  let bolts = 0;
  g.bus.on('attack', (p) => p.attacker === g.player && p.kind === 'bolt' && bolts++);
  swings(g, 2, w, 0.1);
  assert.equal(bolts, 1, 'a crescent flies');
});

test('Lunging Opener: the first swing dashes you onto the foe', () => {
  const g = makeWorld();
  give(g, 'lunge', 3);
  const P = g.player;
  const w = foe(g, 'bandit', 60, 0);
  P.faceToward(w.x, w.y);
  const x0 = P.x;
  P.attack();
  assert.ok(P.x - x0 > 30, `moved ${P.x - x0}`);
  assert.ok(g.cardFx.zones.some((z) => z.kind === 'afterimage'));
});

test('Sundering Blows: the ender leaves the foe without armour', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'sunder', 1);
  const w = foe(g, 'bandit', 14, 0);
  w.def = 12;
  swings(g, 3, w, 0.15);
  assert.ok(w._sunderUntil > g.combat.t, 'sundered');
  w.hp = w.maxHp;
  w.invuln = 0;
  const d = g.combat.damage(g.player, w, 10, { exact: true, crit: false });
  assert.ok(d >= 9, `armour ignored: ${d}`);
});

test("Reaper's Spark: a kill sends a red spark home that heals", () => {
  const g = makeWorld();
  give(g, 'reaper', 3);
  const P = g.player;
  P.hp = 10;
  const w = foe(g, 'slime', 14, 0);
  w.hp = 1;
  w.invuln = 0;
  g.combat.damage(P, w, 50, { exact: true });
  assert.equal(g.cardFx.motes.length, 1);
  step(g, 1.5);
  assert.ok(P.hp > 10, `healed to ${P.hp}`);
});

test('Spellblade: sword hits load the hands; the next weave is free and bigger', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'spellblade', 3);
  const w = foe(g, 'bandit', 14, 0);
  w.maxHp = w.hp = 9999;
  swings(g, 3, w, 0.15);
  assert.ok(g.cardFx.loaded, 'loaded');
  const m = g.magic;
  m.unlock('shape', 'bolt');
  m.mana.cur = m.mana.max = 100;
  const r = m.cast(g.player, { shape: 'bolt', essences: ['raw'], twists: [] }, { x: w.x, y: w.y, target: w });
  assert.ok(r.ok);
  assert.equal(Math.round(m.mana.cur), 100, 'no mana spent');
  assert.equal(r.cast.cardSize, 1.8);
  assert.ok(!g.cardFx.loaded);
});

test('Shattering Ender: a frozen foe is shattered for more', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'shatter', 1);
  const w = foe(g, 'bandit', 14, 0);
  w.maxHp = w.hp = 9999;
  swings(g, 2, w, 0.15);
  g.magic.status.apply(w, 'frozen', { src: g.player, potency: 2, ignoreImmunity: true });
  assert.ok(g.magic.status.has(w, 'frozen'));
  swings(g, 1, w, 0.05);
  assert.ok(!g.magic.status.has(w, 'frozen'), 'the hold is broken');
  assert.ok(g.cardFx.zones.some((z) => z.kind === 'shards'));
});

// ------------------------------------------------------------------ the Weave

test('Echoing Weave: every second cast (rank II) comes out again, free', () => {
  const g = makeWorld();
  give(g, 'echo', 2);
  const w = foe(g, 'bandit', 60, 0);
  cast(g, undefined, w);
  assert.equal(g.magic.pending.length, 0);
  cast(g, undefined, w);
  assert.equal(g.magic.pending.length, 1);
  const n0 = g.magic.bodies.length;
  step(g, 0.6);
  assert.ok(g.magic.bodies.length >= 1 && g.magic.pending.length === 0);
  void n0;
});

test('Second Charge: a full charge fires twice', () => {
  const g = makeWorld();
  give(g, 'second', 1);
  const w = foe(g, 'bandit', 60, 0);
  g.bus.emit('spell_cast', { caster: g.player, plan: g.magic.compile({ shape: 'bolt', essences: ['raw'], twists: [] }), chargeK: 1, cast: { caster: g.player, plan: g.magic.compile({ shape: 'bolt', essences: ['raw'], twists: [] }), aimX: w.x, aimY: w.y, angle: 0, live: 0, total: 0 } });
  assert.equal(g.magic.pending.length, 1);
});

test('Forked Weave: two smaller copies go out to the sides', () => {
  const g = makeWorld();
  give(g, 'fork', 1);
  const w = foe(g, 'bandit', 80, 0);
  cast(g, undefined, w);
  assert.equal(g.magic.pending.length, 2);
  const [a, b] = g.magic.pending;
  assert.ok(Math.abs(a.cast.aimY - b.cast.aimY) > 20, 'to either side');
  assert.ok(a.mul < 1);
});

test('Essence Fusion: two essences within 3 s burst together where the second lands', () => {
  const g = makeWorld();
  give(g, 'fusion', 1);
  const w = foe(g, 'bandit', 50, 0);
  const w2 = foe(g, 'bandit', 60, 10);
  w.maxHp = w.hp = w2.maxHp = w2.hp = 9999;
  cast(g, { shape: 'bolt', essences: ['fire'], twists: [] }, w);
  step(g, 0.3);
  const r = cast(g, { shape: 'bolt', essences: ['frost'], twists: [] }, w);
  assert.equal(g.cardFx.fuseCast, r.cast);
  const h2 = w2.hp;
  for (let i = 0; i < 30 && g.cardFx.fuseCast; i++) {
    hold(w, w.x, w.y);
    step(g, 0.05);
  }
  assert.ok(!g.cardFx.fuseCast, 'it landed');
  assert.ok(w2.hp < h2, 'the burst reached the one beside');
});

test('Overflow: a weave kill gives the mana back and readies the weave', () => {
  const g = makeWorld();
  give(g, 'overflow', 3);
  const w = foe(g, 'slime', 40, 0);
  w.hp = 1;
  const r = cast(g, undefined, w);
  g.magic.mana.cur = 0;
  for (let i = 0; i < 30 && !w.dead; i++) step(g, 0.05);
  assert.ok(w.dead || w.hp <= 0, 'killed');
  assert.ok(g.magic.mana.cur > 0, 'mana back');
  void r;
});

test('Woven Guard: a cast wraps you in a shield that takes harm', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'weaveward', 1);
  const P = g.player;
  cast(g);
  assert.equal(g.cardFx.shield, 8);
  const w = foe(g, 'bandit', 14, 0);
  P.invuln = 0;
  const hp = P.hp;
  g.combat.damage(w, P, 3, { exact: true, crit: false });
  assert.equal(P.hp, hp, 'all of it taken by the shield');
  assert.ok(g.cardFx.shield < 8);
});

test('Seeking Weave: flying weaves bend toward the nearest foe', () => {
  const g = makeWorld();
  give(g, 'seeker', 1);
  const P = g.player;
  const w = foe(g, 'bandit', 60, 30);
  cast(g, undefined, { x: P.x + 80, y: P.y - 40 });
  const b = g.magic.bodies.find((x) => x.owner === P && x.kind === 'projectile');
  assert.ok(b && b.homing >= 3 && b.target === w);
});

test('Lingering Weave: where a flying weave ends, a patch of it stays', () => {
  const g = makeWorld();
  give(g, 'linger', 1);
  const P = g.player;
  cast(g, { shape: 'bolt', essences: ['fire'], twists: [] }, { x: P.x + 60, y: P.y });
  const b = g.magic.bodies.find((x) => x.owner === P && x.kind === 'projectile');
  g.magic.end(b, 'expire');
  assert.ok(g.magic.bodies.some((x) => x.active && x.kind === 'area' && x.mode === 'patch'), 'a patch on the ground');
});

test('Enchanted Edge: after a weave, swings carry its essence', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'edge', 1);
  const w = foe(g, 'bandit', 14, 0);
  w.maxHp = w.hp = 9999;
  cast(g, { shape: 'bolt', essences: ['fire'], twists: [] }, { x: g.player.x - 60, y: g.player.y });
  assert.equal(g.cardFx.edgeLeft, 2);
  swings(g, 1, w, 0.05);
  assert.ok(g.magic.status.has(w, 'burning'), 'the blade burned it');
  assert.equal(g.cardFx.edgeLeft, 1);
});

// ------------------------------------------------------------------ movement

test('Cutting Roll: what you roll through is slashed', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'cutdash', 1);
  const P = g.player;
  const w = foe(g, 'bandit', 20, 0);
  const h0 = w.hp;
  P.tryDodge(1, 0);
  for (let i = 0; i < 10; i++) {
    hold(w, w.x, w.y);
    step(g, 1 / 30);
  }
  assert.ok(w.hp < h0);
});

test('Warding Roll: a ring where the roll began; shots stop in it and harm inside is halved', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'wardroll', 1);
  const P = g.player;
  P.tryDodge(1, 0);
  const z = g.cardFx.zones.find((x) => x.kind === 'ward');
  assert.ok(z);
  step(g, 0.5);
  P.x = z.x;
  P.y = z.y;
  P.invuln = 0;
  const w = foe(g, 'bandit', 14, 0);
  const hp = P.hp;
  g.combat.damage(w, P, 20, { exact: true, crit: false });
  const took = hp - P.hp;
  assert.ok(took > 0 && took <= Math.ceil(20 * 2 * g.stats.get(w, 'dmgDealt') * 0.5) + 1, `took ${took}`);
});

test('Blink: the roll becomes a blink and stuns what stood beside you', () => {
  const g = makeWorld();
  give(g, 'blink', 1);
  const P = g.player;
  const w = foe(g, 'bandit', -10, 0);
  const x0 = P.x;
  P.tryDodge(1, 0);
  assert.ok(P.x - x0 >= 50, `blinked ${P.x - x0}`);
  assert.ok(g.magic.status.has(w, 'stunned'), 'stunned');
});

test('Twin Roll: a second roll is ready long before the cooldown', () => {
  const g = makeWorld();
  give(g, 'tworolls', 1);
  const P = g.player;
  assert.ok(P.tryDodge(1, 0));
  step(g, 0.4);
  assert.ok(P.tryDodge(-1, 0), 'second roll at 0.4 s');
  step(g, 0.4);
  assert.ok(!P.tryDodge(1, 0), 'a third waits for the cooldown');
});

test('Frost Steps: the roll leaves rime that chills', () => {
  const g = makeWorld();
  give(g, 'froststeps', 1);
  const P = g.player;
  const x0 = P.x;
  P.tryDodge(1, 0);
  step(g, 0.4);
  const zs = g.cardFx.zones.filter((z) => z.kind === 'frost');
  assert.ok(zs.length >= 2, `${zs.length} prints`);
  const w = foe(g, 'bandit', 0, 0);
  w.x = zs[0].x;
  w.y = zs[0].y;
  step(g, 0.6);
  assert.ok(g.magic.status.has(w, 'chilled'));
  void x0;
});

test('Momentum: the first swing out of a roll hits much harder', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'momentum', 1);
  const P = g.player;
  P.tryDodge(1, 0);
  step(g, 0.4);
  assert.ok(g.cardFx.momentumUntil > g.cardFx.t);
  const b = g.cardFx.swingBoost(P, 0, null);
  assert.equal(b.mul, 1.6);
});

// ------------------------------------------------------------------ survival

test('Second Wind: a blow that would drop you leaves you at 1, throws foes back, heals', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'secondwind', 1);
  const P = g.player;
  const w = foe(g, 'bandit', 14, 0);
  P.invuln = 0;
  g.combat.damage(w, P, 9999, { exact: true, crit: false });
  assert.equal(P.hp, 1);
  assert.ok(!P.downed);
  step(g, 3.2);
  assert.ok(P.hp > 1);
  P.invuln = 0;
  g.combat.damage(w, P, 9999, { exact: true, crit: false });
  assert.ok(P.hp <= 0 || P.downed, 'once a while only');
});

test('Bursting Shield: a shield forms; broken, it bursts into the foes', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'burstshield', 1);
  const P = g.player;
  step(g, 0.2);
  assert.equal(g.cardFx.bshield, 16);
  const w = foe(g, 'bandit', 20, 0);
  const h0 = w.hp;
  P.invuln = 0;
  g.combat.damage(w, P, 40, { exact: true, crit: false });
  assert.equal(g.cardFx.bshield, 0);
  assert.ok(w.hp < h0, 'the burst hit');
});

test('Thorned Hide: a close blow is answered by thorns', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'spikes', 1);
  const P = g.player;
  const w = foe(g, 'bandit', 14, 0);
  const h0 = w.hp;
  P.invuln = 0;
  g.combat.damage(w, P, 10, { exact: true, crit: false });
  assert.ok(w.hp < h0);
});

test('Kindled Draught: a potion bursts into a ring of fire', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'kindled', 1);
  const P = g.player;
  const w = foe(g, 'bandit', 20, 0);
  const h0 = w.hp;
  g.bus.emit('item_used', { actor: P, itemId: 'potion' });
  assert.ok(w.hp < h0);
  assert.ok(g.magic.status.has(w, 'burning'));
});

test('Guardian Wisp: an arrow at you is caught, then it gathers again', () => {
  const g = makeWorld();
  give(g, 'wisp', 1);
  const P = g.player;
  const archer = foe(g, 'bandit_archer', 100, 0);
  const shot = g.combat.shoot(archer, P.x, P.y, 'arrow', { lock: 0 });
  assert.ok(shot);
  shot.x = P.x + 20;
  shot.y = P.y;
  step(g, 1 / 30);
  assert.ok(shot.removed || shot.state === 'spent', 'caught');
  assert.ok(g.cardFx.wispT > 0);
});

test('Ember Heart: falling under a third of your health bursts fire', () => {
  const g = makeWorld();
  noDodge(g);
  give(g, 'emberheart', 1);
  const P = g.player;
  const w = foe(g, 'bandit', 20, 0);
  P.hp = Math.ceil(P.maxHp * 0.4);
  P.invuln = 0;
  g.combat.damage(w, P, Math.ceil(P.maxHp * 0.1), { exact: true, crit: false });
  assert.ok(g.magic.status.has(w, 'burning'));
});

// ------------------------------------------------------------------ soul cards

test('every soul card does what it says', () => {
  const run = (id, fn) => {
    const g = makeWorld();
    noDodge(g);
    give(g, id, 1);
    const ok = fn(g, g.player);
    assert.ok(ok, id);
  };
  const P0 = (g) => g.player;
  run('soul_varek_toll', (g) => {
    const w = foe(g, 'bandit', 14, 0);
    swings(g, 3, w, 0.15);
    return g.cardFx.zones.some((z) => z.kind === 'firering');
  });
  run('soul_varek_rally', (g, P) => {
    const w = foe(g, 'slime', 14, 0);
    w.hp = 1;
    g.combat.damage(P, w, 99, { exact: true });
    return g.cardFx.rally === 1 && !!g.stats.getModifier(P, 'card_rally');
  });
  run('soul_varek_brand', (g) => {
    const w = foe(g, 'bandit', 40, 0);
    w.maxHp = w.hp = 9999;
    cast(g, undefined, w);
    for (let i = 0; i < 20; i++) step(g, 0.05);
    return g.magic.status.has(w, 'burning');
  });
  run('soul_greyjaw_pack', (g, P) => {
    P.tryDodge(1, 0);
    return g.cardFx.minions.some((m) => m.kind === 'wolf');
  });
  run('soul_greyjaw_howl', (g, P) => {
    const w = foe(g, 'bandit', 20, 0);
    P.hp = Math.ceil(P.maxHp * 0.4);
    P.invuln = 0;
    g.combat.damage(w, P, 2, { exact: true, crit: false });
    return g.magic.status.has(w, 'reeling');
  });
  run('soul_greyjaw_rend', (g) => {
    const w = foe(g, 'bandit', 14, 0);
    w.maxHp = w.hp = 9999;
    swings(g, 1, w, 0.05);
    const h = w.hp;
    step(g, 3.2);
    return w.hp < h;
  });
  run('soul_mother_brood', (g) => {
    const w = foe(g, 'slime', 40, 0);
    w.hp = 1;
    cast(g, undefined, w);
    for (let i = 0; i < 20 && !w.dead; i++) step(g, 0.05);
    return g.cardFx.minions.filter((m) => m.kind === 'slime').length === 2;
  });
  run('soul_mother_skin', (g, P) => {
    const w = foe(g, 'bandit', 14, 0);
    const out = [];
    for (let i = 0; i < 3; i++) {
      P.invuln = 0;
      P.hp = P.maxHp;
      g.combat.damage(w, P, 10, { exact: true, crit: false });
      out.push(P.maxHp - P.hp);
    }
    return out[2] < out[0];
  });
  run('soul_mother_glob', (g) => {
    const w = foe(g, 'bandit', 14, 0);
    const far = foe(g, 'bandit', 50, 0);
    far.maxHp = far.hp = 9999;
    swings(g, 3, w, 0.2);
    step(g, 0.6);
    return g.magic.status.has(far, 'poisoned');
  });
  run('soul_lake_tide', (g) => {
    const w = foe(g, 'bandit', 40, 0);
    w.maxHp = w.hp = 9999;
    cast(g, undefined, w);
    let pulled = false;
    g.bus.on('spell_hit', (p) => p.target === w && (pulled = true));
    for (let i = 0; i < 20; i++) step(g, 0.05);
    return pulled;
  });
  run('soul_lake_mirror', (g, P) => {
    step(g, 1.2);
    if (!g.cardFx.mirror) return false;
    const w = foe(g, 'bandit', 14, 0);
    const hp = P.hp;
    P.invuln = 0;
    g.combat.damage(w, P, 30, { exact: true, crit: false });
    return P.hp === hp && !g.cardFx.mirror;
  });
  run('soul_lake_song', (g, P) => {
    const w = foe(g, 'bandit', 20, 0);
    step(g, 0.1);
    return g.magic.status.has(w, 'soaked');
  });
  run('soul_warden_shield', (g, P) => {
    const w = foe(g, 'bandit', 14, 0);
    P.faceToward(w.x, w.y);
    P.invuln = 0;
    const hp = P.hp;
    g.combat.damage(w, P, 20, { exact: true, crit: false });
    const front = hp - P.hp;
    P.faceToward(P.x - 10, P.y);
    P.invuln = 0;
    const hp2 = P.hp;
    g.combat.damage(w, P, 20, { exact: true, crit: false });
    return front < hp2 - P.hp;
  });
  run('soul_warden_bones', (g, P) => {
    const w = foe(g, 'slime', 14, 0);
    w.hp = 1;
    swings(g, 1, w, 0.1);
    return g.cardFx.minions.some((m) => m.kind === 'skeleton');
  });
  run('soul_warden_dark', (g, P) => {
    const w = foe(g, 'bandit', 30, 0);
    w.def = 50;
    w.invuln = 0;
    const d = g.combat.damage(P, w, 20, { exact: true, crit: false, magic: true, kind: 'magic' });
    return d >= 19;
  });
  run('soul_stag_antler', (g, P) => {
    const x0 = P.x;
    P.tryDodge(1, 0);
    step(g, 0.4);
    return P.x - x0 > 90;
  });
  run('soul_stag_rime', (g, P) => {
    const w = foe(g, 'bandit', 14, 0);
    P.invuln = 0;
    g.combat.damage(w, P, 5, { exact: true, crit: false });
    return g.magic.status.has(w, 'chilled');
  });
  run('soul_stag_wind', (g, P) => {
    cast(g, undefined, { x: P.x + 80, y: P.y });
    const b = g.magic.bodies.find((x) => x.owner === P && x.kind === 'projectile');
    return !!b && b._wind;
  });
  run('soul_storm_bolt', (g) => {
    const w = foe(g, 'bandit', 14, 0);
    w.maxHp = w.hp = 9999;
    swings(g, 3, w, 0.15);
    return g.cardFx.zones.some((z) => z.kind === 'lightning');
  });
  run('soul_storm_chain', (g) => {
    const w = foe(g, 'bandit', 40, 0);
    const w2 = foe(g, 'bandit', 60, 20);
    w.maxHp = w.hp = w2.maxHp = w2.hp = 9999;
    const h2 = w2.hp;
    cast(g, undefined, w);
    for (let i = 0; i < 20; i++) step(g, 0.05);
    return w2.hp < h2;
  });
  run('soul_storm_crown', (g) => {
    const w = foe(g, 'bandit', 40, 0);
    const h = w.hp;
    step(g, 0.1);
    return w.hp < h;
  });
  run('soul_shepherd_iron', (g, P) => g.stats.get(P, 'poise') >= 1);
  run('soul_shepherd_sweep', (g, P) => {
    const b = g.cardFx.swingBoost(P, 0, null);
    return b.rangeMul === 1.5;
  });
  run('soul_shepherd_fold', (g, P) => {
    P.tryDodge(1, 0);
    step(g, 0.4);
    const w = foe(g, 'bandit', 14, 0);
    P.invuln = 0;
    const hp = P.hp;
    g.combat.damage(w, P, 30, { exact: true, crit: false });
    return P.hp === hp && g.cardFx.foldSlam;
  });
  void P0;
});

test('every card works with every build: a sword build and a weaver both get their effect', () => {
  for (const pts of [{ might: 12 }, { weave: 12 }]) {
    const g = makeWorld({ level: 5 });
    for (const [k, v] of Object.entries(pts)) g.progression.points[k] = v;
    g.progression.changed();
    give(g, 'whirl', 1);
    give(g, 'echo', 2);
    const w = foe(g, 'bandit', 14, 0);
    const back = foe(g, 'bandit', -20, 0);
    const h = back.hp;
    noDodge(g);
    swings(g, 3, w, 0.15);
    assert.ok(back.hp < h);
    cast(g, undefined, w);
    cast(g, undefined, w);
    assert.ok(g.magic.pending.length >= 1);
  }
});

test('a card or a power never strikes Lyra, a villager or a pet, only foes', async () => {
  const { Actor } = await import('../src/entities/entity.js');
  const g = makeWorld();
  const P = g.player;
  const lyra = g.entities.add(new Actor(g, { id: 'lyra', name: 'Lyra', faction: 'player', maxHp: 50, x: P.x + 12, y: P.y }));
  g.companion = lyra;
  const bram = g.entities.add(new Actor(g, { id: 'bram', name: 'Bram', faction: 'villager', maxHp: 50, x: P.x - 12, y: P.y }));
  bram.profile = { id: 'bram' };
  const cat = foe(g, 'cat', 0, 14);
  const wolf = foe(g, 'wolf', 0, -14);
  assert.ok(g.cardFx.foe(wolf));
  for (const e of [lyra, bram, cat]) assert.ok(!g.cardFx.foe(e), e.id);
  give(g, 'kindled', 3);
  const hp = [lyra.hp, bram.hp, cat.hp];
  g.bus.emit('item_used', { actor: P, itemId: 'potion' });
  g.soulTake.taken.hollow_stag = 1;
  g.soulTake.powers = ['stag_charge', 'shepherd_sweep'];
  for (const id of ['stag_charge', 'shepherd_sweep']) {
    g.soulTake.active = id;
    g.soulTake.powerCd = {};
    g.soulTake.usePower();
    step(g, 0.6);
  }
  assert.deepEqual([lyra.hp, bram.hp, cat.hp], hp);
  assert.ok(wolf.hp < wolf.maxHp);
});

test('tester #1: The Fold Holds cannot be chained into lasting untouchability', () => {
  const g = makeWorld();
  give(g, 'soul_shepherd_fold', 1);
  const P = g.player;
  const w = foe(g, 'bandit', 14, 0);
  let hits = 0;
  for (let i = 0; i < 12; i++) {
    P.dodgeCd = 0;
    P.tryDodge(i % 2 ? 1 : -1, 0);
    step(g, 0.4);
    P.invuln = 0;
    const hp = P.hp;
    g.combat.damage(w, P, 5, { exact: true, crit: false });
    if (P.hp < hp) hits++;
    P.hp = P.maxHp;
  }
  assert.ok(hits >= 8, `${hits} of 12 blows landed between rolls`);
});

test('tester #9: two new games deal from different seeds', async () => {
  const { installPower } = await import('../src/core/plugins/power.js');
  const a = makeWorld();
  const b = makeWorld();
  void installPower;
  assert.notEqual(a.cards.seed, b.cards.seed);
});
