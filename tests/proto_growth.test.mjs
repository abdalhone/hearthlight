// Thornwood Edge, GROWTH's tests (proto/DESIGN.md §9, §10): XP and levels, stat effects, the
// 1-of-3 picks, loot and gear, and the Ledger: its gates over time, its meter, that it only ever
// says true things, Foresight's fairness and Truth-sense never telling an intent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { modelNamePattern } from './proto_model_words.mjs';

const P = (p) => new URL(`../proto/src/${p}`, import.meta.url).href;
const { createEvents, known } = await import(P('core/events.js'));
const { createMods, STATS, FLAGS } = await import(P('core/mods.js'));
const { createRng } = await import(P('core/rng.js'));
const { createStore } = await import(P('core/store.js'));
const { createEntities } = await import(P('core/entities.js'));
const { createInteractions } = await import(P('core/interact.js'));
const data = await import(P('growth/data.js'));
const { createGrowth } = await import(P('growth/core.js'));
const growthMod = await import(P('growth/index.js'));
const ledgerMod = await import(P('ledger/index.js'));
const { LEDGER, STAGES } = await import(P('ledger/gates.js'));
const { createLedgerCore } = await import(P('ledger/core.js'));
const { lineFor, PLAN_WORDS } = await import(P('ledger/words.js'));
const { createStandInLearner } = await import(P('ledger/standin.js'));

// ---------------------------------------------------------------- a small game without a page

function fakeHud() {
  const open = new Map();
  const hud = {
    calls: [],
    slot: () => ({}),
    banner() {},
    toast(t, o) {
      hud.calls.push(['toast', t, o?.tone]);
    },
    popup(t, o) {
      hud.calls.push(['popup', t, o?.tone]);
    },
    prompt() {},
    letterbox() {},
    panel(o) {
      if (open.has(o.id)) return open.get(o.id);
      const h = { id: o.id, closed: false, setTitle() {}, close: (r = 'closed') => (open.delete(o.id), (h.closed = true), o.onClose?.(r)) };
      open.set(o.id, h);
      hud.calls.push(['panel', o.id, !!o.pauses]);
      return h;
    },
    closePanel: (id, r) => (open.has(id) ? (open.get(id).close(r), true) : false),
    closeTop: () => false,
    isOpen: (id) => open.has(id),
    panels: () => [...open.keys()],
  };
  return hud;
}

// opts.ai: 'placeholder' (the Ledger's stand-in learns from player:token) or a fake learner API
function fakeGame({ seed = 7, store = createStore(), ai = 'placeholder', chest = [] } = {}) {
  const bus = createEvents();
  const listeners = new Map();
  const game = {
    options: { skipIntro: true },
    session: 1,
    seed,
    bus,
    mods: createMods(),
    store,
    rng: createRng(seed),
    loop: { time: 0, paused: false },
    get time() {
      return game.loop.time;
    },
    input: {
      on: (a, fn) => (listeners.set(a, fn), () => listeners.delete(a)),
      fire: (a) => listeners.get(a)?.(true),
    },
    hud: fakeHud(),
    interact: createInteractions(),
    world: { spawns: { chest }, groundAt: () => 0 },
    cuts: 0,
    cutin() {
      game.cuts++;
      return Promise.resolve(true);
    },
    pause() {},
    resume() {},
  };
  game.entities = createEntities({ bus, mods: game.mods });
  game.player = game.entities.add({ id: 'player', kind: 'player', team: 'player', pos: { x: 0, z: 0 }, hp: 30 });
  const foe = game.entities.add({ id: 'goblin-1', kind: 'foe', name: 'Thornwood Goblin', team: 'wild', pos: { x: 0, z: 2 }, hp: 20, data: { ai: { kind: 'goblin' } } });
  game.foe = foe;
  if (ai === 'placeholder') game.ai = { placeholder: true, foes: () => [foe], learners: () => [], snapshot: () => null };
  else game.ai = ai;
  game.growth = growthMod.install(game);
  game.ledger = ledgerMod.install(game);
  return game;
}
function step(game, seconds = 1 / 60) {
  game.loop.time += seconds;
  game.growth.update(seconds, game.loop.time);
  game.ledger.update(seconds, game.loop.time);
}
const token = (game, t) => game.bus.emit('player:token', { token: t, at: game.loop.time, foeId: game.foe.id });
// n actions, `dt` apart; each is its own exchange when dt > 1.4 s
function actions(game, list, dt = 2) {
  for (const t of list) {
    step(game, dt);
    token(game, t);
  }
}

// ---------------------------------------------------------------- XP and levels

test('xp: the curve, levels, points; a whole chapter gives 4 to 6 levels', () => {
  const g = createGrowth({ rng: createRng(1) });
  assert.equal(g.level, 1);
  assert.equal(g.xpNext, data.XP_CURVE[0]);
  let r = g.gainXp(data.XP_CURVE[0] - 1);
  assert.equal(r.levels, 0);
  r = g.gainXp(1);
  assert.equal(r.levels, 1);
  assert.equal(g.level, 2);
  assert.equal(g.points, data.POINTS_PER_LEVEL);
  assert.equal(g.pending, 1);
  // two levels at once queue two picks
  r = g.gainXp(data.XP_CURVE[1] + data.XP_CURVE[2]);
  assert.equal(r.levels, 2);
  assert.equal(g.pending, 3);
  // a first run: three warm-up foes, the goblin beaten once and again, out-adapts (capped),
  // two habits, a spare, two good deeds and the hook
  const run = 3 * data.XP.foe + data.XP.learner + data.XP.learnerAgain + data.XP.outadaptedCap * data.XP.outadapted + 2 * data.XP.habit + data.XP.spare + 2 * data.XP.deed.help + data.XP.deed.hook;
  const h = createGrowth({ rng: createRng(2) });
  h.gainXp(run);
  assert.ok(h.level - 1 >= 4 && h.level - 1 <= 6, `levels gained ${h.level - 1} from ${run} XP`);
  // a thin run (no extras) still gets a few
  const thin = createGrowth({ rng: createRng(3) });
  thin.gainXp(3 * data.XP.foe + data.XP.learner + data.XP.deed.hook);
  assert.ok(thin.level >= 3, `thin run reaches ${thin.level}`);
});

test('xp: comes only from facts GROWTH listens to, with pop-ups; a level-up pauses for the pick', () => {
  const game = fakeGame();
  const gains = [];
  game.bus.on('xp:gain', (e) => gains.push(e));
  game.bus.emit('combat:down', { entity: game.entities.add({ kind: 'foe', pos: { x: 3, z: 3 } }), by: game.player });
  assert.equal(gains.at(-1).amount, data.XP.foe);
  // a foe downed by someone else gives nothing…
  game.bus.emit('combat:down', { entity: game.entities.add({ kind: 'foe', pos: { x: 3, z: 3 } }), by: { id: 'stranger', kind: 'person', team: 'village' } });
  assert.equal(gains.length, 1);
  // …but your ally's blow at your side is yours to learn from (the hunter, team 'player')
  game.bus.emit('combat:down', { entity: game.entities.add({ kind: 'foe', pos: { x: 3, z: 3 } }), by: { id: 'hunter', kind: 'ally', team: 'player' } });
  assert.equal(gains.length, 2);
  gains.pop();
  // the goblin: the big one, then less when beaten again
  game.bus.emit('combat:down', { entity: game.foe, by: game.player });
  assert.equal(gains.at(-1).amount, data.XP.learner);
  assert.ok(game.hud.calls.some((c) => c[0] === 'panel' && c[1] === 'levelup' && c[2]), 'the pick pauses');
  game.bus.emit('combat:down', { entity: game.foe, by: game.player });
  assert.equal(gains.at(-1).amount, data.XP.learnerAgain);
  game.bus.emit('story:deed', { kind: 'help' });
  assert.equal(gains.at(-1).amount, data.XP.deed.help);
  game.bus.emit('story:deed', { kind: 'promise-broken' });
  assert.equal(gains.at(-1).reason, 'deed:help', 'a broken promise earns nothing');
  // out-adapting is capped
  for (let i = 0; i < 40; i++) game.bus.emit('ai:outadapted', { foeId: game.foe.id, predicted: 'light', actual: 'heavy', confidence: 0.7 });
  assert.equal(gains.filter((g) => g.reason === 'outadapted').length, data.XP.outadaptedCap);
  assert.ok(game.hud.calls.some((c) => c[0] === 'popup' && c[2] === 'xp'));
  for (const e of gains) assert.ok(known('xp:gain') && e.amount > 0 && e.total >= e.amount);
});

test('stats: each point is a mods source combat reads; take back only what was spent just now', () => {
  const game = fakeGame();
  game.growth.test.xp(data.XP_CURVE[0] + data.XP_CURVE[1]); // two levels: 4 points
  assert.equal(game.growth.points, 2 * data.POINTS_PER_LEVEL);
  const m = game.mods;
  const before = { dmg: m.value('player', 'damage', 3), hp: m.value('player', 'hpMax', 30), as: m.value('player', 'attackSpeed', 1), pw: m.value('player', 'parryWindow', 0.15), rc: m.value('player', 'rollCost', 24) };
  game.growth.open('character');
  assert.ok(game.growth.spend('strength'));
  assert.ok(game.growth.spend('vitality'));
  assert.ok(game.growth.spend('agility'));
  assert.ok(game.growth.spend('focus'));
  assert.ok(!game.growth.spend('focus'), 'no points left');
  assert.equal(m.value('player', 'damage', 3), before.dmg + 0.5);
  assert.equal(m.value('player', 'heavyDamage', 7), 7 + 1.2);
  assert.equal(m.value('player', 'hpMax', 30), before.hp + 6);
  assert.ok(m.value('player', 'attackSpeed', 1) > before.as);
  assert.equal(m.value('player', 'rollCost', 24), before.rc - 1.5);
  assert.ok(Math.abs(m.value('player', 'parryWindow', 0.15) - (before.pw + 0.01)) < 1e-9);
  assert.equal(m.value('player', 'ledgerReach', 14), 16);
  assert.ok(game.growth.unspend('focus'));
  assert.equal(game.growth.points, 1);
  assert.equal(m.value('player', 'ledgerReach', 14), 14);
  // a reopened panel cannot take back older points
  game.hud.closePanel('character');
  game.growth.open('character');
  assert.ok(!game.growth.unspend('strength'));
  // before the Ledger wakes, nothing in the panel hints at it
  for (const n of data.STAT_NAMES) {
    const info = data.STAT_INFO[n];
    assert.ok(!/ledger/i.test(info.blurb) && !info.lines(3, false).some((l) => /ledger/i.test(l)), `${n}: no hint of the Ledger`);
  }
  assert.ok(data.STAT_INFO.focus.lines(1, true).some((l) => /Ledger/.test(l)), 'awake: Focus names it');
  // every stat writes only names combat or the Ledger reads
  for (const n of data.STAT_NAMES) {
    const src = data.statSource(n, 3);
    for (const k of [...Object.keys(src.add || {}), ...Object.keys(src.mul || {})]) assert.ok(k in STATS, `${n}: ${k}`);
  }
});

// ---------------------------------------------------------------- the 1-of-3 pick

test('picks: about 20 cards of our own, each saying exactly what it does in our names', () => {
  assert.ok(data.CARDS.length >= 20, `${data.CARDS.length} cards`);
  const ids = new Set();
  for (const c of data.CARDS) {
    assert.ok(!ids.has(c.id), `unique ${c.id}`);
    ids.add(c.id);
    assert.ok(['skill', 'boon', 'ledger'].includes(c.kind));
    assert.ok(data.RARITIES.includes(c.rarity));
    assert.ok(c.max >= 1 && c.text.length > 12 && /\.$/.test(c.text), c.id);
    for (const k of Object.keys(c.mods?.add || {})) assert.ok(k in STATS, `${c.id} ${k}`);
    for (const k of Object.keys(c.mods?.mul || {})) assert.ok(k in STATS, `${c.id} ${k}`);
    for (const k of Object.keys(c.mods?.flags || {})) assert.ok(k in FLAGS, `${c.id} ${k}`);
    if (c.kind === 'ledger') assert.ok(c.minStage >= 1, `${c.id}: never before the awakening`);
    else assert.ok(c.mods, `${c.id} changes something`);
  }
  // every flag FIGHT implements is reachable by a card
  for (const f of Object.keys(FLAGS)) assert.ok(data.CARDS.some((c) => c.mods?.flags?.[f]), `a card grants ${f}`);
  for (const r of data.RARITIES) assert.ok(data.CARDS.some((c) => c.rarity === r), r);
});

test('picks: three distinct offers, no card held at max, one reroll per level, keys 1/2/3 and R', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = createGrowth({ rng: createRng(seed) });
    g.gainXp(10000); // every level: many picks
    let n = 0;
    while (g.pending > 0) {
      const o = g.offer();
      assert.equal(new Set(o.cards.map((c) => c.id)).size, o.cards.length, 'distinct');
      assert.equal(o.cards.length, 3);
      for (const c of o.cards) assert.ok((g.held.get(c.id) || 0) < data.CARD_BY_ID[c.id].max, `${c.id} not maxed`);
      assert.ok(o.cards.every((c) => c.kind !== 'ledger'), 'no Ledger cards while it sleeps');
      const first = o.cards.map((c) => c.id);
      const r = g.reroll();
      assert.ok(r && r.rerolled);
      assert.ok(r.cards.every((c) => !first.includes(c.id)), 'a reroll shows other cards');
      assert.equal(g.reroll(), false, 'only once per level');
      assert.equal(g.pick('nope'), null);
      const pick = g.pick(r.cards[seed % 3].id);
      assert.ok(pick && pick.card.level >= 1);
      n++;
    }
    assert.equal(n, data.MAX_LEVEL - 1);
  }
  // a card at max is never offered again
  const g = createGrowth({ rng: createRng(5) });
  g.held.set('keenEdge', data.CARD_BY_ID.keenEdge.max);
  g.held.set('riposte', 1);
  for (let i = 0; i < 200; i++) assert.ok(g.draw(3).every((c) => c.id !== 'keenEdge' && c.id !== 'riposte'));
  // in the game: the panel pauses; 1/2/3 pick, R rerolls once, Esc leaves the pick waiting
  const game = fakeGame();
  const offers = [];
  game.bus.on('growth:offer', (e) => offers.push(e));
  game.growth.test.xp(data.XP_CURVE[0]);
  assert.ok(game.hud.isOpen('levelup'));
  assert.equal(offers.length, 1);
  game.input.fire('reroll');
  assert.equal(offers.length, 2);
  assert.ok(offers[1].rerolled);
  game.input.fire('reroll');
  assert.equal(offers.length, 2, 'R twice: still one reroll');
  game.hud.closePanel('levelup', 'escape');
  assert.equal(game.growth.pending, 1, 'closing leaves the pick waiting');
  game.growth.offer();
  assert.deepEqual(offers.at(-1).cards, offers[1].cards, 'the same offer comes back (no free reroll by closing)');
  assert.ok(offers.at(-1).rerolled);
  const want = offers[1].cards[1];
  const picks = [];
  game.bus.on('growth:pick', (e) => picks.push(e));
  game.input.fire('pick2');
  assert.equal(picks[0].card.id, want.id);
  assert.ok(!game.hud.isOpen('levelup'));
  assert.equal(game.growth.held()[0].id, want.id);
  const src = data.cardSource(data.CARD_BY_ID[want.id], 1);
  if (src) assert.deepEqual(game.mods.summary('player').flags, { ...(src.flags || {}) });
});

test('picks: Ledger cards only after the awakening, only while they can do something', () => {
  for (const stage of [0, 1, 2, 3, 4]) {
    const g = createGrowth({ rng: createRng(9), ledgerStage: () => stage });
    const el = g.eligible().filter((c) => c.kind === 'ledger').map((c) => c.id);
    if (stage === 0) assert.deepEqual(el, []);
    if (stage >= 1) assert.ok(el.includes('clearInk'));
    assert.equal(el.includes('turnedPage'), stage >= 1 && stage <= 3, `turnedPage at ${stage}`);
    assert.equal(el.includes('longSight'), stage >= 3, `longSight at ${stage}`);
    assert.equal(el.includes('sharpHeart'), stage >= 4, `sharpHeart at ${stage}`);
  }
});

// ---------------------------------------------------------------- loot and gear

test('loot: rarity odds, lootFind, who drops what; equip swaps and writes gear:<slot>', () => {
  const g = createGrowth({ rng: createRng(11) });
  const count = (lf) => {
    const c = { plain: 0, fine: 0, rare: 0 };
    for (let i = 0; i < 4000; i++) c[g.rollRarity(lf)]++;
    return c;
  };
  const c0 = count(0);
  const c2 = count(2);
  assert.ok(c0.plain > c0.fine && c0.fine > c0.rare && c0.rare > 0, JSON.stringify(c0));
  assert.ok(c2.rare > c0.rare * 1.4 && c2.plain < c0.plain, JSON.stringify(c2));
  for (let i = 0; i < 200; i++) assert.notEqual(g.rollGear('learner').rarity, 'plain', 'the goblin drops fine or better');
  let drops = 0;
  for (let i = 0; i < 1000; i++) drops += g.rollGear('foe') ? 1 : 0;
  assert.ok(drops > 350 && drops < 550, `foe drops ${drops}/1000`);
  for (const b of data.GEAR) {
    assert.ok(data.SLOTS.includes(b.slot) && data.GEAR_RARITIES.includes(b.rarity) && b.text.length > 3, b.base);
    for (const k of [...Object.keys(b.mods.add || {}), ...Object.keys(b.mods.mul || {})]) assert.ok(k in STATS, `${b.base} ${k}`);
  }
  for (const s of data.SLOTS) for (const r of data.GEAR_RARITIES) assert.ok(data.GEAR.some((b) => b.slot === s && b.rarity === r), `${s} ${r}`);

  const game = fakeGame();
  const ev = [];
  for (const n of ['loot:drop', 'loot:pickup', 'gear:equip', 'gear:unequip']) game.bus.on(n, () => ev.push(n));
  const knife = game.growth.test.give('notched-knife');
  // E picks it up (priority 2), an empty slot wears it at once
  step(game);
  const use = game.interact.resolve(game.player);
  assert.ok(use && use.priority === 2 && /Pick up Notched Knife/.test(use.label));
  use.use(game);
  assert.equal(game.growth.equipped().weapon.id, knife.id);
  assert.equal(game.mods.value('player', 'damage', 3), 3.5, 'better gear feels better at once');
  const blade = game.growth.test.give('thorn-etched-blade');
  game.growth.test.pickUpAll();
  assert.equal(game.growth.inventory().length, 1, 'a worn slot: it goes to the bag');
  assert.ok(game.growth.equip(blade.id));
  assert.equal(game.growth.equipped().weapon.id, blade.id);
  assert.equal(game.growth.inventory()[0].id, knife.id, 'the old piece goes to the bag');
  assert.equal(game.mods.value('player', 'damage', 3), 4.5);
  assert.equal(game.mods.flag('player', 'bleedingEdge'), 1);
  assert.ok(game.growth.unequip('weapon'));
  assert.equal(game.mods.value('player', 'damage', 3), 3);
  assert.deepEqual(ev, ['loot:drop', 'loot:pickup', 'gear:equip', 'loot:drop', 'loot:pickup', 'gear:unequip', 'gear:equip', 'gear:unequip']);
});

test('loot: the world chest opens on E once and gives fine gear or better', () => {
  const game = fakeGame({ chest: [{ x: 1, z: 0 }] });
  step(game);
  const use = game.interact.resolve(game.player);
  assert.ok(use && use.label === 'Open the chest');
  use.use(game);
  step(game);
  const loot = game.interact.resolve(game.player);
  assert.ok(loot && /Pick up/.test(loot.label));
  loot.use(game);
  const it = Object.values(game.growth.equipped()).find(Boolean);
  assert.ok(it && it.rarity !== 'plain');
  step(game);
  assert.ok(!game.interact.resolve(game.player), 'opened: offered no more');
});

test('determinism: the same seed gives the same offers and drops', () => {
  const run = (seed) => {
    const g = createGrowth({ rng: createRng(seed) });
    g.gainXp(400);
    const out = [];
    while (g.pending) {
      const o = g.offer();
      out.push(o.cards.map((c) => c.id).join(','));
      g.pick(o.cards[0].id);
    }
    for (let i = 0; i < 10; i++) out.push(g.rollGear('chest')?.base);
    return out.join('|');
  };
  assert.equal(run(42), run(42));
  assert.notEqual(run(42), run(43));
});

// ---------------------------------------------------------------- the Ledger: earned over time

// Fight the stand-in learner: open with a light swing, again and again (a habit it predicts).
function habitFight(game, n = 8) {
  actions(
    game,
    Array.from({ length: n }, () => 'light'),
    2,
  );
}

test('ledger: asleep at the start: no window, no key, no lines, nothing in the first minutes', () => {
  const game = fakeGame();
  assert.equal(game.ledger.stage, 0);
  game.input.fire('ledger');
  assert.ok(!game.hud.isOpen('ledger'), 'L does nothing yet');
  assert.equal(game.ledger.open(), null);
  // a long habit fight in the first minutes: it has learned, a prediction came true, still asleep
  habitFight(game, 12);
  assert.ok(game.loop.time < LEDGER.awaken.minPlay);
  assert.equal(game.ledger.stage, 0);
  assert.deepEqual(game.ledger.lines(), []);
  assert.equal(game.cuts, 0);
});

test('ledger: wakes only in the fight, after 4 minutes, once the model learned 6 things and one prediction came true', () => {
  // play time passes, but no fight: asleep
  let game = fakeGame();
  game.ledger.test.fastForward(LEDGER.awaken.minPlay + 30);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 0, 'no fight, no awakening');
  // a fight with too little learned: asleep
  actions(game, ['light', 'heavy', 'roll', 'light'], 2);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 0, 'fewer than 6 observations');
  // far from the foe: asleep
  game.foe.pos.z = 40;
  habitFight(game, 8);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 0, 'not in the fight');
  game.foe.pos.z = 2;
  step(game, 0.3);
  const stages = [];
  game.bus.on('ledger:stage', (e) => stages.push(e));
  assert.equal(game.ledger.stage, 1, 'back in the fight: it wakes');
  // the moment: a cut-in, its first lines, the key from now on
  game = fakeGame();
  const st = [];
  game.bus.on('ledger:stage', (e) => st.push(e));
  habitFight(game, 8);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 0, 'learned, but too early');
  game.ledger.test.fastForward(LEDGER.awaken.minPlay);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 1);
  assert.deepEqual(st, [{ stage: 1, name: 'Whispers' }]);
  assert.equal(game.cuts, 1, 'a short cut-in');
  assert.ok(game.ledger.lines().length >= 1, 'the first line writes itself');
  game.ledger.close();
  game.input.fire('ledger');
  assert.ok(game.hud.isOpen('ledger'), 'L opens it now');
  game.input.fire('ledger');
  assert.ok(!game.hud.isOpen('ledger'), 'and closes it');
});

test('ledger: a prediction must come TRUE: a player the model never predicted right does not wake it', () => {
  const game = fakeGame();
  game.ledger.test.fastForward(LEDGER.awaken.minPlay + 10);
  // never the same action twice in a row, in a cycle the order-1 model guesses wrong every time
  actions(game, ['heavy', 'light', 'roll', 'guard', 'light', 'guard', 'heavy', 'roll', 'wait', 'light', 'heavy', 'wait', 'guard'], 0.5);
  step(game, 0.3);
  const f = game.ledger.test.core.foes.get(game.foe.id);
  assert.ok(f.samples >= 6);
  assert.equal(f.trues, 0);
  assert.equal(game.ledger.stage, 0);
});

function awake(game) {
  game.ledger.test.fastForward(LEDGER.awaken.minPlay);
  habitFight(game, 8);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 1);
}

test('ledger: Tallies needs the meter (out-adapting) AND five minutes after the awakening', () => {
  const game = fakeGame();
  awake(game);
  // break the habit: a roll where it expects the light swing → ai:outadapted
  const meters = [];
  game.bus.on('ledger:meter', (e) => meters.push(e));
  let n = 0;
  while (game.ledger.meter < game.ledger.meterMax && n < 40) {
    actions(game, ['light', 'light', 'light', 'light', 'roll'], 0.3);
    n++;
  }
  assert.equal(game.ledger.meter, game.ledger.meterMax, 'the meter fills by out-adapting');
  assert.ok(meters.length && meters.every((m) => m.reason === 'outadapted' || m.reason === 'habit'));
  step(game, 0.3);
  assert.equal(game.ledger.stage, 1, 'full, but its time has not come');
  assert.deepEqual(game.ledger.blockers(), ['time']);
  game.ledger.test.fastForward(LEDGER.toTallies.minAfter);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 2);
  assert.equal(game.ledger.meter, 0, 'the meter starts over');
  // the time gate holds even with a full meter from the start
  const L = createLedgerCore({ stage: 1 });
  L.fill();
  assert.ok(!L.ready());
  L.tick(LEDGER.toTallies.minAfter - 1);
  assert.ok(!L.ready());
  L.tick(1);
  assert.ok(L.ready());
});

test('ledger: Ledger cards speed the meter but never skip a stage or its gate', () => {
  const L = createLedgerCore({ stage: 1 });
  const a = L.gain('outadapted', 1);
  L.meter = 0;
  L.quill = 1;
  const b = L.gain('outadapted', 1);
  assert.ok(Math.abs(b - a * (1 + LEDGER.gain.steadyQuill)) < 1e-9, 'Steady Quill: +30%');
  L.fill();
  assert.equal(L.meter, L.meterMax);
  assert.ok(!L.stageUp(), 'A Page Turns fills the meter, not the time gate');
  // Foresight needs enough separate out-adapts since Tallies, not just a full meter
  const F = createLedgerCore({ stage: 2 });
  F.fill();
  F.tick(LEDGER.toForesight.minAfter);
  assert.deepEqual(F.blockers(), ['outadapts']);
  for (let i = 0; i < LEDGER.toForesight.minOutadapts; i++) F.gain('outadapted', 0.6);
  assert.equal(F.stageUp(), 3);
  // never two stages at once
  assert.equal(F.stage, 3);
  assert.ok(!F.ready());
  // the card in the game: never offered before the awakening (above); at stage 1 it fills, not stages
  const game = fakeGame();
  awake(game);
  game.ledger.applyCard({ id: 'turnedPage' });
  assert.equal(game.ledger.meter, game.ledger.meterMax);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 1);
  assert.ok(!game.ledger.stageUp(), 'stageUp() refuses while a gate is shut');
});

test('ledger: Truth-sense never before the hook; its first flicker is on a person whose words and heart differ', () => {
  const L = createLedgerCore({ stage: 3 });
  L.fill();
  L.tick(10000);
  assert.deepEqual(L.blockers(), ['hook']);
  assert.ok(!L.flicker(1), 'no flicker before stage 4');
  L.hookSeen = true;
  assert.equal(L.stageUp(), 4);
  assert.ok(L.flicker(0.8));
  assert.ok(!L.flicker(0.3), 'below the threshold');
  // in the game: the hook is any of PEOPLE's facts for the note
  const game = fakeGame();
  game.ledger.test.core.stage = 3;
  game.ledger.test.core.stageAt = 0;
  game.ledger.applyCard({ id: 'turnedPage' });
  game.ledger.test.fastForward(10000);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 3, 'no hook yet');
  const flick = [];
  game.bus.on('ledger:flicker', (e) => flick.push(e));
  game.bus.emit('person:discord', { personId: 'peddler', strength: 0.9, at: game.time });
  assert.equal(flick.length, 0);
  game.bus.emit('item:pickup', { item: 'sealed-note' });
  step(game, 0.3);
  assert.equal(game.ledger.stage, 4);
  game.bus.emit('person:discord', { personId: 'peddler', strength: 0.9, at: game.time });
  game.bus.emit('person:discord', { personId: 'hunter', strength: 0.2, at: game.time });
  assert.deepEqual(
    flick.map((f) => f.personId),
    ['peddler'],
  );
  assert.deepEqual(Object.keys(flick[0]).sort(), ['personId', 'until'], 'a flicker says who and how long, nothing else');
  // Sharp Heart lowers the threshold
  game.mods.set('player', 'card:sharpHeart', data.cardSource(data.CARD_BY_ID.sharpHeart, 1));
  game.bus.emit('person:discord', { personId: 'bandit', strength: 0.4, at: game.time });
  assert.equal(flick.at(-1).personId, 'bandit');
});

test('ledger: Truth-sense never tells an intent (no Ledger text, event or line carries one)', async () => {
  const game = fakeGame();
  const out = [];
  for (const n of ['ledger:line', 'ledger:flicker', 'ledger:stage', 'ledger:meter', 'ledger:foresight']) game.bus.on(n, (e) => out.push(JSON.stringify(e)));
  game.ledger.test.core.stage = 4;
  game.bus.emit('person:discord', { personId: 'peddler', strength: 1, at: 0, intent: 'wants you dead in the forest' });
  const words = await import(P('ledger/words.js'));
  const all = [...out, JSON.stringify(words.MOMENTS), JSON.stringify(words.PLAN_WORDS), (await readFile(new URL('../proto/src/ledger/window.js', import.meta.url), 'utf8')).replace(/\/\/.*$/gm, '')].join('\n');
  for (const bad of ['dead', 'kill', 'intent', 'lying', 'lies', 'liar', 'betray', 'sent the goblin']) assert.ok(!new RegExp(`\\b${bad}\\b`, 'i').test(all), `"${bad}" never appears`);
});

test('ledger: Play again keeps its stage and the way toward the next (and nothing else of GROWTH), a reload too', () => {
  const store = createStore();
  let game = fakeGame({ store });
  awake(game);
  // out-adapt it a little: the hidden meter and the out-adapts of this stage
  for (let n = 0; n < 40 && game.ledger.meter < 20; n++) actions(game, ['light', 'light', 'light', 'light', 'roll'], 0.3);
  const meter = game.ledger.meter;
  const outs = game.ledger.test.core.outadaptsInStage;
  assert.ok(meter >= 20 && meter < game.ledger.meterMax && outs > 0, `meter ${meter}, out-adapts ${outs}`);
  game.growth.test.xp(100);
  game.ledger.dispose();
  game.growth.dispose();
  game = fakeGame({ store });
  assert.equal(game.ledger.stage, 1, 'the stage is kept');
  // the Ledger's own growth is kept with its stage (a normal run gives 25 to 55 of the 60 Tallies
  // needs, and Foresight asks for 8 out-adapts: started over every run, no player ever got there)
  assert.equal(game.ledger.meter, meter, 'the hidden meter is kept');
  assert.equal(game.ledger.test.core.outadaptsInStage, outs, 'so are the out-adapts counted toward the next stage');
  assert.ok(game.ledger.blockers().includes('time'), 'its time gate starts over with the run');
  assert.equal(game.growth.level, 1, 'levels are not');
  assert.deepEqual(game.growth.inventory(), []);
  // a kept stage: the key works from the start, the next gate counts from this run's start
  game.input.fire('ledger');
  assert.ok(game.hud.isOpen('ledger'));
  assert.deepEqual(store.get(ledgerMod.LEDGER_KEY).stage, 1);
});

// ---------------------------------------------------------------- the Ledger only says true things

// A fake FIGHT AI around the stand-in model, as FIGHT's real AI publishes it.
test('ledger: every line comes from one observation, with its count and plan as they were then', () => {
  const game = fakeGame();
  game.ledger.test.fastForward(LEDGER.awaken.minPlay);
  const checked = [];
  game.bus.on('ledger:line', (l) => {
    const snap = game.ledger.test.source().snapshot(l.foeId);
    const o = snap.observations.find((x) => x.key === l.obsKey);
    assert.ok(o, `line from a real observation: ${l.obsKey}`);
    const line = game.ledger.lines().at(-1);
    assert.equal(line.text, l.text);
    if (l.stage >= 2) {
      assert.equal(line.count, o.count, `${l.text}`);
      assert.equal(line.plan, o.plan || null);
      assert.ok(l.text.includes(o.count === 1 ? 'once' : o.count === 2 ? 'twice' : String(o.count)), `count in words: ${l.text}`);
      if (o.plan) assert.ok(l.text.includes(PLAN_WORDS[o.plan]), `plan in words: ${l.text}`);
    }
    checked.push(l);
  });
  habitFight(game, 8);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 1);
  // stage 2 by the hook (time skipped by the test hook), then a long mixed fight
  game.ledger.applyCard({ id: 'turnedPage' });
  game.ledger.test.fastForward(LEDGER.toTallies.minAfter);
  step(game, 0.3);
  assert.equal(game.ledger.stage, 2);
  const rng = createRng(3);
  for (let i = 0; i < 80; i++) {
    step(game, rng.range(0.2, 2.2));
    token(game, rng.pick(['light', 'light', 'light', 'heavy', 'roll', 'guard']));
    if (i % 5 === 0) step(game, 2.1); // the slow refresh rewrites changed counts
  }
  assert.ok(checked.length >= 6, `${checked.length} lines checked`);
  assert.ok(checked.some((l) => l.stage === 1) && checked.some((l) => l.stage === 2));
});

test('ledger: words: whispers are vague, tallies give the count and the plan; clarity adds detail, never new facts', () => {
  const o = { key: 'opener:light', kind: 'opener', subject: 'light', count: 4, share: 0.8, confidence: 0.7, plan: 'sidestep-first-swing' };
  assert.equal(lineFor(o, 1), 'It is watching your first swing.');
  assert.equal(lineFor(o, 2), 'It has seen you open with a light swing 4 times. It will sidestep your first swing.');
  assert.equal(lineFor(o, 2, 2), 'It has seen you open with a light swing 4 times (most times). It will sidestep your first swing.');
  assert.equal(lineFor(o, 0), null);
  assert.ok(!/\d/.test(lineFor({ ...o, key: 'roll-side:left', kind: 'roll-side', subject: 'left' }, 1)), 'whispers carry no numbers');
  assert.equal(lineFor({ ...o, key: 'roll-side:left', kind: 'roll-side', subject: 'left', plan: 'circle-to-roll-side', count: 2 }, 2), 'It has seen you roll to the left twice. It will lunge where your roll ends.');
  assert.equal(lineFor({ ...o, plan: null, count: 1 }, 3), 'It has seen you open with a light swing once.');
  // patience counts waiting close in AND guarding (FIGHT's model): the line never says it was all
  // behind a guard (a player who only stood still was never once "behind your guard")
  const pat = lineFor({ key: 'guard:patient', kind: 'guard', subject: 'patient', count: 7, share: 0.9, plan: 'lunge-impatient' }, 2);
  assert.ok(!/guard/.test(pat) && /7 times/.test(pat), pat);
  // every PLAN FIGHT publishes has words
  for (const p of ['sidestep-first-swing', 'stab-recovery', 'sidestep-second-swing', 'lunge-impatient', 'circle-to-roll-side', 'dirt-on-guard', 'keep-distance', 'close-in', 'punish-heavy-windup', 'feint-bait']) assert.ok(PLAN_WORDS[p], p);
  for (const kind of ['opener', 'roll-side', 'reaction', 'spacing', 'mash', 'guard', 'next']) {
    const sub = { opener: 'heavy', 'roll-side': 'back', reaction: 'guard', spacing: 'close', mash: 'mash', guard: 'patient', next: 'light>roll-left' }[kind];
    for (const st of [1, 2]) assert.ok(lineFor({ key: `${kind}:${sub}`, kind, subject: sub, count: 3, share: 0.5 }, st), `${kind} @${st}`);
  }
});

// ---------------------------------------------------------------- Foresight is fair

test('foresight: only at stage 3, only confident, never before the event, short, never past the act, with a cooldown', () => {
  const L = createLedgerCore({ stage: 2 });
  const evt = (at, conf = 0.8, lead = 0.4) => ({ foeId: 'g', move: 'lunge', against: 'light', confidence: conf, at, actsAt: at + lead });
  assert.equal(L.foresight(evt(1), 1), null, 'stage 2: nothing');
  L.stage = 3;
  assert.equal(L.foresight(evt(1, 0.59), 1), null, 'not confident enough');
  assert.equal(L.foresight(evt(1, 0.9, 0.1), 1), null, 'too little lead: unfair to show');
  assert.equal(L.foresight(evt(2), 1.5), null, 'never before the event');
  const g = L.foresight(evt(2), 2, { ms: 350 });
  assert.ok(g && Math.abs(g.until - 2.35) < 1e-9);
  assert.equal(L.foresight(evt(3), 3), null, 'cooldown');
  assert.equal(L.foresight(evt(2 + LEDGER.foresight.cooldown - 0.01), 2 + LEDGER.foresight.cooldown - 0.01), null);
  const g2 = L.foresight(evt(9, 0.9, 0.2), 9, { ms: 5000 });
  assert.ok(g2 && g2.until <= 9.2 + 1e-9, 'never past the moment it acts');
  const g3 = L.foresight(evt(20, 0.9, 3), 20, { ms: 5000 });
  assert.ok(Math.abs(g3.until - 20.9) < 1e-9, 'never longer than 900 ms');
  // Long Sight: the cooldown shortens, never below 3 s
  L.sight = 5;
  assert.equal(L.cooldown(), LEDGER.foresight.minCooldown);
  // in the game: only on FIGHT's ai:intent, for a learner in reach
  const game = fakeGame();
  game.ledger.test.core.stage = 3;
  const seen = [];
  game.bus.on('ledger:foresight', (e) => seen.push(e));
  game.foe.look = { kind: 'creature', id: 'x', key: 'goblin' }; // drawn only when three is there
  game.bus.emit('ai:intent', { foeId: game.foe.id, move: 'lunge', against: 'light', confidence: 0.8, at: game.time, actsAt: game.time + 0.3 });
  assert.equal(seen.length, 0, 'not a learner yet: the stand-in has no samples');
  habitFight(game, 3);
  game.bus.emit('ai:intent', { foeId: game.foe.id, move: 'lunge', against: 'light', confidence: 0.8, at: game.time, actsAt: game.time + 0.3 });
  assert.equal(seen.length, 1);
  assert.ok(seen[0].until <= game.time + 0.3 + 1e-9);
  game.mods.set('player', 'card:longSight', data.cardSource(data.CARD_BY_ID.longSight, 1));
  step(game, LEDGER.foresight.cooldown);
  game.bus.emit('ai:intent', { foeId: game.foe.id, move: 'stab', confidence: 0.7, at: game.time, actsAt: game.time + 2 });
  assert.ok(Math.abs(seen[1].until - (game.time + 0.5)) < 1e-9, 'Long Sight: 350 + 150 ms');
  // the ghost stands where FIGHT says the move takes it (ai:intent `to`), not on a guessed side:
  // a hop to your LEFT shows on your left, a lunge at where your roll ends shows there
  const foe = { x: 0, z: 0 };
  const you = { x: 0, z: 3 };
  const hop = ledgerMod.ghostSpot(foe, you, { move: 'sidestep', to: { x: 1.57, z: 0.1 } });
  assert.deepEqual([hop.x, hop.z], [1.57, 0.1]);
  const hop2 = ledgerMod.ghostSpot(foe, you, { move: 'sidestep', to: { x: -1.57, z: 0.1 } });
  assert.deepEqual([hop2.x, hop2.z], [-1.57, 0.1], 'the other side when it hops the other way');
  const lunge = ledgerMod.ghostSpot(foe, you, { move: 'lunge', to: { x: 2.4, z: 2.2 } });
  assert.deepEqual([lunge.x, lunge.z], [2.4, 2.2]);
});

// ---------------------------------------------------------------- the stand-in and the contract

test('stand-in: publishes the §7.2 snapshot shape and the ai:* events FIGHT publishes', () => {
  const bus = createEvents();
  const foe = { id: 'f', name: 'Foe', alive: true };
  let t = 0;
  const s = createStandInLearner({ bus, foe, clock: () => t });
  const ev = { learned: 0, predict: 0, outadapted: 0 };
  bus.on('ai:learned', () => ev.learned++);
  bus.on('ai:predict', () => ev.predict++);
  bus.on('ai:outadapted', () => ev.outadapted++);
  for (let i = 0; i < 8; i++) {
    t += 2;
    bus.emit('player:token', { token: 'light', at: t });
  }
  t += 0.2;
  bus.emit('player:token', { token: 'roll', at: t, dir: { x: -1, z: 0 } });
  const snap = s.snapshot('f');
  for (const k of ['foeId', 'name', 'alive', 'remembers', 'samples', 'observations', 'prediction', 'counters']) assert.ok(k in snap, k);
  assert.equal(snap.samples, 9);
  const op = snap.observations.find((o) => o.key === 'opener:light');
  for (const k of ['key', 'kind', 'subject', 'count', 'share', 'confidence', 'plan', 'since']) assert.ok(k in op, k);
  assert.equal(op.count, 8);
  assert.equal(op.plan, 'sidestep-first-swing');
  assert.ok(snap.observations.some((o) => o.key === 'roll-side:left'));
  assert.ok(ev.learned >= 3 && ev.predict >= 8 && ev.outadapted === 1, JSON.stringify(ev));
  s.dispose();
});

test('the real AI: the Ledger reads game.ai when it is not a placeholder, and never the stand-in', () => {
  const obs = [{ key: 'opener:light', kind: 'opener', subject: 'light', count: 7, share: 0.9, confidence: 0.8, plan: 'sidestep-first-swing', since: 0 }];
  const ai = { placeholder: false, learners: () => ['goblin-1'], snapshot: (id) => (id === 'goblin-1' ? { foeId: id, name: 'Thornwood Goblin', alive: true, samples: 9, observations: obs, prediction: null, counters: {} } : null), foes: () => [] };
  const game = fakeGame({ ai });
  game.ledger.test.fastForward(LEDGER.awaken.minPlay);
  game.bus.emit('ai:predict', { foeId: 'goblin-1', next: 'light', confidence: 0.6, given: '^' });
  step(game, 0.1);
  game.bus.emit('player:token', { token: 'light', at: game.time, foeId: 'goblin-1' });
  step(game, 0.3);
  assert.equal(game.ledger.stage, 1);
  assert.equal(game.ledger.lines()[0].obsKey, 'opener:light');
  assert.equal(game.ledger.test.source(), ai);
});

// ---------------------------------------------------------------- words and events

test('events: GROWTH emits only names on the list; our own words, no model names, no series wording', async () => {
  const files = [];
  for (const dir of ['growth', 'ledger']) for (const f of await readdir(new URL(`../proto/src/${dir}/`, import.meta.url))) files.push(`proto/src/${dir}/${f}`);
  files.push('proto/styles/growth.css', 'proto/styles/ledger.css');
  for (const f of files) {
    const src = await readFile(new URL(`../${f}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/emit\('([a-z]+:[a-z-]+)'/g)) assert.ok(known(m[1]), `${f}: ${m[1]}`);
    for (const bad of [modelNamePattern(), /HIDDEN SYSTEM/i, /DANGER DETECTED/i, /Follow for Episode/i, /\bPUNCH\b/, /\b(Liam|Jason|Emily)\b/]) assert.ok(!bad.test(src), `${f}: ${bad}`);
    assert.ok(!/\balert\(|\bconfirm\(/.test(src), `${f}: no alert/confirm`);
    if (f.endsWith('.js') && !f.includes('window.js')) assert.ok(!/Math\.random/.test(src), `${f}: seeded randomness only`);
  }
  assert.ok(STAGES.join(',') === ',Whispers,Tallies,Foresight,Truth-sense');
});
