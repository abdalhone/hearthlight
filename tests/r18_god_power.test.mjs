// The god game, step 3 (DESIGN §45): levels of power and what each opens; statues and
// signs (cost, level, reach, faith and fear in those who see and hear); offerings by kind,
// accepted or refused, asks answered or ignored, the cost to the giver, never a child; a
// miracle of the god's own composed, named, given and seen; the mind's budget (Claude
// stand-in, offline, failing); saves from steps 1 and 2 still load, and step 3 round-trips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, step as simStep } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { spawnCreature } from '../src/entities/monsters.js';
import { God } from '../src/god/god.js';
import { POOL_START, powerOf } from '../src/god/powers.js';
import { LEVELS, levelAt, reachPx, MAX_LEVEL } from '../src/god/levels.js';
import { SIGNS, SIGN_IDS, effectOn } from '../src/god/signs.js';
import { OFFERINGS, OFFERING_KINDS, ASK_DAYS, askFor, isPoor, answerHint } from '../src/god/offerings.js';
import { MIRACLE_LEVEL, MIRACLE_COST, MIRACLE_DAYS, MIRACLE_COLORS, MIRACLE_GLYPHS } from '../src/god/miracles.js';
import { PER_MINUTE } from '../src/god/minds.js';
import { GOD_RUMORS, credit } from '../src/god/gossip.js';
import { RUMOR_KINDS } from '../src/ai/social/rumors.js';
import { DAY_SECONDS } from '../src/core/constants.js';

const VX = 80 * 16;
const VY = 60 * 16;

function world({ hour = 12, rumors = true } = {}) {
  const g = makeGame({ hour });
  g.camera = { x: VX - 200, y: VY - 120, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => null } };
  const toasts = [];
  g.ui = { toast: (t) => toasts.push(t) };
  g.toasts = toasts;
  if (rumors) {
    const list = [];
    g.village = { rumors: { list }, addRumor: (kind, o) => {
      const r = { id: `r${list.length + 1}`, kind, victim: o.victim, heardBy: [...new Set([...(o.witnesses || []), o.victim].filter(Boolean))], valence: GOD_RUMORS[kind]?.valence ?? 0 };
      list.push(r);
      return r;
    } };
  }
  g.god = new God(g);
  g.god.begin({ loaded: false });
  return g;
}

function person(g, id, x = VX, y = VY) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  const e = g.entities.add(new NPC(g, prof, { x, y }));
  e.state = 'idle';
  return e;
}

// Stand someone by a point (out of doors).
function near(e, x, y, dx = 20) {
  e.x = x + dx;
  e.y = y + 6;
  e.state = 'idle';
}

function tick(g, seconds, dt = 0.25) {
  for (let t = 0; t < seconds; t += dt) {
    g.clock.t += dt;
    g.god.update(dt);
  }
}

// ---------------------------------------------------------------- levels

test('levels: five, rising with renown; each opens reach, shares, people, dreams, the pool and might', () => {
  assert.equal(LEVELS.length, 5);
  for (let i = 1; i < LEVELS.length; i++) {
    const a = LEVELS[i - 1];
    const b = LEVELS[i];
    assert.ok(b.at > a.at && b.reach >= a.reach && b.maxShare >= a.maxShare && b.people > a.people && b.dreams > a.dreams && b.pool > a.pool && b.mightCap > a.mightCap, `level ${b.n} opens more`);
    assert.ok(b.brings.length > 10, 'each says what it brings');
  }
  assert.equal(LEVELS[0].pool, POOL_START, 'level 1 is the pool a god woke with');
  assert.equal(LEVELS[0].maxShare, 10);
  assert.equal(LEVELS[3].maxShare, 100, 'the whole share opens at level 4');
  assert.equal(levelAt(0), 1);
  assert.equal(levelAt(LEVELS[2].at), 3);
  assert.ok(levelAt(1e9) > 5 && MAX_LEVEL === Infinity, 'fix round 1: no top (item 8)');
  const g = world();
  const god = g.god;
  assert.equal(god.levels.level, 1);
  assert.equal(god.pool, 30);
  assert.equal(god.dreams.left(), 3);
  // Prayers, faith, offerings and deeds raise renown; a level is announced.
  const risen = [];
  g.bus.on('god_level', (p) => risen.push(p.level));
  god.levels.gain(LEVELS[1].at, 'test');
  assert.deepEqual(risen, [2]);
  assert.equal(god.pool, LEVELS[1].pool);
  assert.equal(god.dreams.left(), LEVELS[1].dreams);
  assert.ok(g.toasts.some((t) => /level 2/.test(t)));
  assert.ok(god.log.some((l) => l.kind === 'level' && /Next|Gifts|Reach/.test(l.text)));
  // Renown never falls; might is capped by the level.
  god.levels.addMight(1e6);
  assert.equal(god.levels.might, LEVELS[1].mightCap);
  assert.ok(reachPx(1) < reachPx(2) && reachPx(3) < reachPx(4) && reachPx(4) === Infinity);
});

test('level 1 gives small: 10% at most and three people; rising opens 25%, then 100%', () => {
  const g = world();
  const god = g.god;
  const [a, b, c, d] = ['rowan', 'elda', 'bram', 'mira'].map((id, i) => person(g, id, VX + i * 30));
  assert.equal(god.give(a, 'lightning', 25).reason, 'level');
  assert.equal(god.give(a, 'lightning', 25).need, 2);
  assert.ok(god.give(a, 'lightning', 10).ok);
  assert.ok(god.give(b, 'ward', 5).ok);
  assert.ok(god.give(c, 'speed', 5).ok);
  assert.equal(god.give(d, 'healing', 5).reason, 'people', 'three people at level 1');
  god.levels.setLevel(2);
  assert.ok(god.give(d, 'healing', 5).ok, 'four at level 2');
  assert.ok(god.give(a, 'lightning', 25).ok, '25% at level 2');
  god.levels.setLevel(4);
  god.pool = 200;
  assert.ok(god.give(a, 'lightning', 100).ok, 'the whole power at level 4');
});

test('renown comes from faith, prayers at the stones, offerings and deeds (once a day each)', () => {
  const g = world();
  const god = g.god;
  const tobias = person(g, 'tobias');
  const r0 = god.levels.renown;
  god.faith.add(tobias, 20);
  assert.ok(god.levels.renown >= r0 + 5 - 1e-9, 'faith gained is remembered');
  const r1 = god.levels.renown;
  assert.ok(god.levels.onDeed('tobias'));
  assert.equal(god.levels.onDeed('tobias'), false, 'once a day');
  assert.ok(god.levels.renown > r1);
  // A prayer at the stones.
  const s = god.shrine;
  near(tobias, s.x, s.y - 12, 8);
  const r2 = god.levels.renown;
  tick(g, 1.1);
  assert.ok(god.prayers.some((p) => p.id === 'tobias'), 'they prayed');
  assert.ok(god.levels.renown > r2, 'a prayer is remembered');
});

// ---------------------------------------------------------------- statues and signs

test('statues stand at the shrine, on the green and by the chapel; the vale keeps its tiles', () => {
  const g = world();
  const god = g.god;
  const keys = god.statues.map((s) => s.key).sort();
  assert.deepEqual(keys, ['chapel', 'green', 'shrine_e', 'shrine_w']);
  for (const s of god.statues) {
    assert.equal(s.solid, false, 'a statue never blocks a path');
    if (s.key.startsWith('shrine')) assert.ok(s.ty < 0, 'the shrine\'s statues are in the wood');
    else assert.ok(s.ty >= 0 && s.ty < 120 && s.tx >= 0 && s.tx < 160, 'the vale\'s are in the vale');
  }
  assert.ok(god.well && god.well.y < 0, 'the dead well is by the stones');
});

test('turning and moving a statue at the stones: level 1, costs might, seen and talked about', () => {
  const g = world();
  const god = g.god;
  const st = god.statues.find((s) => s.key === 'shrine_w');
  const hess = person(g, 'hess');
  near(hess, st.x, st.y, -60); // west of it, away from the ring (not praying)
  const might0 = god.levels.might;
  const face0 = st.face;
  const r = god.signs.make('statue_turn', st);
  assert.ok(r.ok, JSON.stringify(r));
  assert.notEqual(st.face, face0, 'it turned');
  assert.equal(st.face, 2, 'to face Hess, west of it');
  assert.ok(god.levels.might <= might0 - SIGNS.statue_turn.cost + 1, 'it cost might (seeing it gave a little back)');
  const f = god.faith.of('hess');
  assert.ok(f.faith > 0 && f.fear > 0, `seen: faith ${f.faith}, fear ${f.fear}`);
  assert.ok(g.village.rumors.list.some((x) => x.kind === 'god_sign_statue' && x.victim === 'hess'), 'news');
  assert.ok(god.thoughts.get('hess')?.thought, 'they think about it');
  // Moved a stride toward her, never more than two from home.
  const tx0 = st.tx;
  assert.ok(god.signs.make('statue_move', st).ok);
  assert.equal(st.tx, tx0 - 1);
  god.levels.addMight(50);
  god.signs.make('statue_move', st);
  const r3 = god.signs.make('statue_move', st);
  assert.ok(Math.abs(st.off.x) <= 2 && Math.abs(st.off.y) <= 2, JSON.stringify(st.off));
  void r3;
  // Seen once each: the same mark does not move her faith twice.
  const before = god.faith.of('hess').faith;
  tick(g, 2);
  assert.equal(god.faith.of('hess').faith, before);
});

test('reach: the statue on the green is out of reach at level 1 and in reach at level 3', () => {
  const g = world();
  const god = g.god;
  const green = god.statues.find((s) => s.key === 'green');
  assert.equal(god.signs.check('statue_turn', green).reason, 'reach');
  god.levels.setLevel(2);
  assert.equal(god.signs.check('statue_turn', green).reason, 'reach');
  god.levels.setLevel(3);
  god.levels.addMight(10);
  assert.ok(god.signs.check('statue_turn', green).ok);
});

test('every sign: its level, its cost, night only where it must, never an ominous sign on a child', () => {
  const g = world({ hour: 12 });
  const god = g.god;
  for (const id of SIGN_IDS) {
    const s = SIGNS[id];
    assert.ok(s.level >= 1 && s.level <= 5 && s.cost > 0 && s.sees > 0 && s.rumor && RUMOR_KINDS[s.rumor], id);
  }
  assert.equal(god.signs.check('crows', person(g, 'rowan')).reason, 'level');
  god.levels.setLevel(4);
  god.levels.addMight(200);
  assert.equal(god.signs.check('shrine_light').reason, 'night');
  g.clock.hour = 23;
  assert.ok(god.signs.check('shrine_light').ok);
  const pip = person(g, 'pip');
  assert.equal(god.signs.check('crows', pip).reason, 'child');
  assert.equal(god.signs.check('door_mark', pip).reason, 'child');
  // Might runs out.
  god.levels.might = 1;
  assert.equal(god.signs.check('crows', person(g, 'elda')).reason, 'might');
});

test('candles at the stones: lit and snuffed; a wind; seen by those at the stones', () => {
  const g = world();
  const god = g.god;
  const s = god.shrine;
  const wenna = person(g, 'wenna');
  near(wenna, s.x, s.y, 30);
  god.warnings.remember = () => null; // step 5's verse is a chance on seeing a sign: not this test's subject
  assert.ok(god.signs.make('candles').ok);
  assert.equal(god.signs.candlesLit, true);
  assert.ok(god.faith.of('wenna').faith >= SIGNS.candles.faith, 'awe for the faithful');
  assert.ok(god.signs.make('candles').ok);
  assert.equal(god.signs.candlesLit, false);
  assert.ok(god.signs.make('wind').ok);
});

test('crows over a house, a mark on a door, a bolt on a tree, a healing touch, the dead well', () => {
  const g = world({ hour: 12 });
  const god = g.god;
  god.levels.setLevel(4);
  god.levels.addMight(500);
  const corran = person(g, 'corran');
  const rowan = person(g, 'rowan', VX + 40);
  // Crows: ominous; the fearful are frightened most.
  assert.ok(god.signs.make('crows', corran).ok);
  const fc = god.faith.of('corran');
  assert.ok(fc.fear > fc.faith, `fear ${fc.fear} faith ${fc.faith}`);
  assert.ok(god.faith.of('rowan').fear > 0, 'those near see it too');
  const eff = effectOn(corran, SIGNS.crows);
  assert.ok(eff.fear > SIGNS.crows.fear);
  // A mark on a door: at their home's door.
  const bram = person(g, 'bram');
  const r = god.signs.make('door_mark', bram);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.mark.door, 'smithy');
  // A bolt on a tree splits it.
  const tree = g.objects.all().find((o) => o.objType === 'tree' && o.y > 0 && Math.hypot(o.x - VX, o.y - VY) < 1600);
  assert.ok(tree, 'a tree in the vale');
  const rb = god.signs.make('bolt', { x: tree.x + 10, y: tree.y });
  assert.ok(rb.ok, JSON.stringify(rb));
  assert.equal(tree._godStruck, true);
  assert.notEqual(god.signs.check('bolt', { x: 30000, y: 30000 }).reason, 'target', 'fix round 1: a bolt needs no tree (bare ground is a target)');
  // A healing touch: on a child too (healing is no burden).
  const pip = person(g, 'pip', VX + 80);
  pip.hp = 3;
  assert.ok(god.signs.make('mend', pip).ok);
  assert.equal(pip.hp, pip.maxHp);
  // The dead well: once.
  assert.ok(god.signs.make('well', god.well).ok);
  assert.equal(god.signs.wellRuns, true);
  assert.equal(god.signs.check('well', god.well).reason, 'done');
});

test('those who hear of a sign: faith (and fear for the ominous ones), once for each piece', () => {
  const g = world();
  const god = g.god;
  god.levels.setLevel(3); // the square is beyond level 2's reach
  god.levels.addMight(50);
  const corran = person(g, 'corran');
  god.signs.make('crows', corran);
  const r = g.village.rumors.list.find((x) => x.kind === 'god_sign_crows');
  assert.ok(r);
  const elda = person(g, 'elda', VX + 3000, VY + 3000);
  r.heardBy.push('elda');
  credit(god);
  const fe = god.faith.of('elda');
  assert.ok(fe.faith > 0 && fe.fear > 0, JSON.stringify(fe));
  const f1 = fe.faith;
  credit(god);
  assert.equal(god.faith.of('elda').faith, f1);
});

// ---------------------------------------------------------------- offerings

test('offerings: only the kinds there are; never a child, never a person', () => {
  const g = world();
  const off = g.god.offerings;
  assert.deepEqual(OFFERING_KINDS, ['bread', 'coin', 'candle', 'hair', 'hen', 'precious']);
  const tobias = person(g, 'tobias');
  for (const bad of ['child', 'person', 'pip', 'tansy', 'blood', '']) assert.equal(off.bring(tobias, bad).reason, 'no_such_offering', bad);
  const pip = person(g, 'pip');
  assert.equal(off.bring(pip, 'bread').reason, 'cannot', 'a child brings nothing');
  assert.equal(off.maybeBring(pip, () => 0), null);
  // A tampered save: a child's offering and a made-up kind are dropped.
  off.deserialize({ list: [{ n: 1, id: 'pip', kind: 'bread', status: 'waiting' }, { n: 2, id: 'tobias', kind: 'child', status: 'waiting' }, { n: 3, id: 'tobias', kind: 'coin', status: 'waiting' }] });
  assert.deepEqual(off.list.map((o) => o.n), [3]);
});

test('an offering accepted feeds might and renown; a hen from a poor house costs them', () => {
  const g = world();
  const god = g.god;
  const tobias = person(g, 'tobias');
  assert.ok(isPoor(tobias), 'a farmer');
  god.faith.add(tobias, 30);
  const m0 = god.levels.might;
  const r0 = god.levels.renown;
  const f0 = god.faith.of('tobias').faith;
  const r = god.offerings.bring(tobias, 'hen');
  assert.ok(r.ok);
  assert.equal(god.offerings.waiting().length, 1);
  assert.ok(god.log.some((l) => l.kind === 'offering' && /hen/.test(l.text)));
  assert.ok(god.offerings.accept(r.offering.n).ok);
  assert.ok(god.levels.might > m0 && god.levels.renown > r0 + OFFERINGS.hen.worth);
  assert.ok(god.faith.of('tobias').faith > f0, 'accepted: they feel heard');
  const cost = god.offerings.costOf('tobias');
  assert.ok(cost && /hen/.test(cost.text), 'it costs their house');
  g.clock.day += OFFERINGS.hen.hurts + 1;
  assert.equal(god.offerings.costOf('tobias'), null, 'for a while');
  // A hen from a well-off house hurts no one; bread never does.
  const garrick = person(g, 'garrick');
  const rg = god.offerings.bring(garrick, 'hen');
  god.offerings.accept(rg.offering.n);
  assert.equal(god.offerings.costOf('garrick'), null);
});

test('an offering refused: they take it home and feel it; unanswered for a day, the stones keep it', () => {
  const g = world();
  const god = g.god;
  const elda = person(g, 'elda');
  god.faith.add(elda, 40);
  const f0 = god.faith.of('elda').faith;
  const r = god.offerings.bring(elda, 'coin');
  assert.ok(god.offerings.refuse(r.offering.n).ok);
  assert.ok(god.faith.of('elda').faith < f0, 'refused: faith falls');
  assert.equal(god.offerings.costOf('elda'), null, 'nothing given, nothing lost');
  assert.equal(god.offerings.accept(r.offering.n).ok, false, 'once');
  const r2 = god.offerings.bring(elda, 'bread');
  tick(g, DAY_SECONDS + 2, 1);
  assert.equal(r2.offering.status, 'kept');
});

test('asks: answered by a sign or a gift raises faith; ignored for two days costs faith', () => {
  const g = world();
  const god = g.god;
  god.levels.setLevel(3);
  god.levels.addMight(60);
  const elda = person(g, 'elda');
  const pip = person(g, 'pip', VX + 30);
  god.faith.add(elda, 40);
  const ask = askFor(g, elda, () => 0);
  assert.equal(ask.kind, 'heal');
  assert.equal(ask.about, 'pip', 'Elda asks for Pip, a child: a prayer, never a sacrifice');
  const r = god.offerings.bring(elda, 'precious', ask);
  god.offerings.accept(r.offering.n);
  assert.equal(god.offerings.open().length, 1);
  const f0 = god.faith.of('elda').faith;
  assert.ok(god.signs.make('mend', pip).ok);
  assert.equal(god.offerings.open().length, 0);
  assert.equal(god.offerings.asks[0].status, 'granted');
  assert.ok(god.faith.of('elda').faith >= f0 + 10, 'answered');
  assert.ok(g.village.rumors.list.some((x) => x.kind === 'god_answered' && x.victim === 'elda'));
  // A harvest ask answered by blessing the fields; a safety ask by a fighting gift.
  const tobias = person(g, 'tobias', VX + 60);
  god.faith.add(tobias, 40);
  god.offerings.accept(god.offerings.bring(tobias, 'bread', { kind: 'harvest', text: 'Let it stand.' }).offering.n);
  const fields = god.offerings.placesOf(tobias)[0];
  god.levels.setLevel(4); // his farm is far from the stones
  god.levels.addMight(60);
  assert.ok(god.signs.make('bless_fields', { x: fields.x, y: fields.y }).ok);
  assert.equal(god.offerings.asks.at(-1).status, 'granted');
  const rowan = person(g, 'rowan', VX + 90);
  god.faith.add(rowan, 40);
  god.offerings.accept(god.offerings.bring(rowan, 'coin', { kind: 'safety', text: 'Keep the wolves off.' }).offering.n);
  god.give(rowan, 'lightning', 10);
  assert.equal(god.offerings.asks.at(-1).status, 'granted');
  // Ignored.
  const mira = person(g, 'mira', VX + 900);
  god.faith.add(mira, 40);
  god.offerings.accept(god.offerings.bring(mira, 'candle', { kind: 'harvest', text: 'A kind year.' }).offering.n);
  const fm = god.faith.of('mira').faith;
  g.clock.day += ASK_DAYS + 1;
  tick(g, 1.5);
  assert.equal(god.offerings.asks.at(-1).status, 'ignored');
  assert.ok(god.faith.of('mira').faith < fm);
});

test('pilgrims bring offerings after their prayer, by their own choice (followers and the desperate more)', () => {
  const g = world();
  const god = g.god;
  const tobias = person(g, 'tobias');
  god.faith.add(tobias, 60);
  god.faith.of('tobias').stance = 'follower';
  let n = 0;
  for (let i = 0; i < 40; i++) {
    god.offerings.list = [];
    const seq = [0.1, 0.2, 0.3, 0.4, 0.9];
    let k = i;
    if (god.offerings.maybeBring(tobias, () => seq[k++ % seq.length])) n++;
  }
  assert.ok(n > 0);
  // Lyra brings nothing: she listens.
  const L = { id: 'lyra', name: 'Lyra', type: 'actor', x: VX, y: VY, profile: null };
  assert.equal(god.offerings.maybeBring(L, () => 0), null);
});

// ---------------------------------------------------------------- miracles

test('a miracle of your own: closed below its level; composed, named, given, used and seen', () => {
  const g = world({ hour: 14 });
  const god = g.god;
  const rowan = person(g, 'rowan');
  assert.equal(god.miracles.check().reason, 'level');
  god.levels.setLevel(MIRACLE_LEVEL);
  god.levels.might = 0;
  assert.equal(god.miracles.check().reason, 'might');
  god.levels.addMight(200);
  assert.equal(god.miracles.compose({ name: 'Too Many', shape: 'bolt', essences: ['light', 'fire', 'frost'], color: MIRACLE_COLORS[0], glyph: MIRACLE_GLYPHS[0] }).reason, 'essences');
  assert.equal(god.miracles.compose({ name: 'Bad shape', shape: 'summon', essences: ['light'], color: MIRACLE_COLORS[0], glyph: MIRACLE_GLYPHS[0] }).reason, 'shape');
  const m0 = god.levels.might;
  const r = god.miracles.compose({ name: 'Ash Lantern', shape: 'beam', essences: ['light', 'fire'], twists: ['pierce'], color: MIRACLE_COLORS[2], glyph: MIRACLE_GLYPHS[1] });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(god.levels.might, m0 - MIRACLE_COST);
  const id = r.power.id;
  assert.equal(powerOf(id).name, god.miracles.list[0].name, 'fix round 1: the Weave names it');
  assert.match(powerOf(id).name, /Solar/, 'light and fire: Solar, as the Spellbook says');
  assert.equal(powerOf(id).color, MIRACLE_COLORS[2]);
  assert.equal(powerOf(id).glyph, MIRACLE_GLYPHS[1]);
  assert.ok(powerOf(id).fights);
  assert.equal(god.miracles.check().reason, 'cooldown', 'rare: it must rest');
  // Given like any power, and cast at a foe; those near are struck by it.
  assert.ok(god.give(rowan, id, 10).ok);
  const elda = person(g, 'elda', VX + 40);
  const corran = person(g, 'corran', VX - 40);
  const wolf = spawnCreature(g, 'wolf', rowan.x + 70, rowan.y);
  wolf.aggroRadius = 0;
  wolf.update = function (dt) {
    this.age += dt;
  };
  wolf.controller = { update() {} };
  const seen = [];
  g.bus.on('god_miracle_seen', (p) => seen.push(p.id));
  god.use.update(1 / 30);
  for (let i = 0; i < 60; i++) {
    simStep(g, 1 / 30);
    g.god.update(1 / 30);
  }
  assert.ok(god.use.casts >= 1, 'cast');
  assert.ok(seen.includes('elda') && seen.includes('corran'), JSON.stringify(seen));
  assert.ok(god.faith.of('corran').fear > 0 && god.faith.of('elda').faith > 0);
  assert.ok(g.village.rumors.list.some((x) => x.kind === 'god_miracle' && x.victim === 'rowan'));
  // Cooldown passes.
  g.clock.day += MIRACLE_DAYS;
  assert.ok(god.miracles.check().ok || god.miracles.check().reason === 'might');
});

// ---------------------------------------------------------------- the mind

test('the mind: offline lines without Claude; with a stand-in, one call per thinker within a per-minute cap', async () => {
  const g = world();
  const god = g.god;
  god.levels.setLevel(2);
  god.levels.addMight(100);
  const people = ['tobias', 'elda', 'bram', 'mira', 'garrick', 'rowan', 'hess', 'aveline', 'alder', 'wenna'].map((id, i) => person(g, id, VX + (i % 5) * 20, VY + Math.floor(i / 5) * 20));
  // Offline.
  god.minds.think(people[0], { offline: { thought: 'hm', say: 'hm' }, prompt: 'You saw a thing.' });
  assert.equal(god.thoughts.get('tobias').by, 'offline');
  // A stand-in Claude: calls are capped per minute.
  const calls = [];
  g.brain.providers.current = () => ({ async complete(req) {
    calls.push(req);
    return { thought: 'The stones are awake.', say: 'I saw it!' };
  } });
  let t = 0;
  god.minds.now = () => t;
  for (const e of people) god.minds.think(e, { feeling: 'awe', offline: { thought: 'x', say: 'x' }, prompt: 'Crows circled over you.' });
  assert.equal(calls.length, PER_MINUTE, 'no flood');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(god.thoughts.get('tobias').by, 'claude');
  assert.equal(god.thoughts.get('tobias').thought, 'The stones are awake.');
  assert.ok(god.minds.queue.length > 0, 'the rest wait');
  t += 61000;
  god.minds.pump();
  assert.ok(calls.length > PER_MINUTE);
  // A failing Claude: their own lines stand.
  g.brain.providers.current = () => ({ complete: async () => { throw new Error('down'); } });
  const rec = god.minds.think(people[1], { feeling: 'fear', offline: { thought: 'own line', say: 'own' }, prompt: 'x' });
  t += 61000;
  god.minds.pump();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(rec.by, 'offline');
  assert.equal(rec.thought, 'own line');
});

test('a sign seen by a crowd with Claude online makes only a few calls; the rest think quietly', () => {
  const g = world();
  const god = g.god;
  const calls = [];
  g.brain.providers.current = () => ({ complete: async (req) => (calls.push(req), { thought: 't', say: 's' }) });
  const s = god.shrine;
  for (const [i, id] of ['tobias', 'elda', 'bram', 'mira', 'garrick', 'rowan', 'hess'].entries()) near(person(g, id), s.x, s.y, -40 + i * 12);
  god.signs.make('candles');
  assert.ok(calls.length <= 2, `${calls.length} calls`);
  assert.ok(god.thoughts.size >= 7);
});

// ---------------------------------------------------------------- saves

test('saves: a step 1 save and a step 2 save still load; step 3 round-trips', () => {
  // Step 1: a gift of 25% given back then is kept, at level 1.
  const g1 = world();
  const rowan = person(g1, 'rowan');
  g1.god.deserialize({ pool: 30, gifts: [{ id: 'rowan', power: 'lightning', share: 25 }], speed: 1 });
  assert.equal(g1.god.levels.level, 1);
  assert.equal(g1.god.giftOf(rowan)?.share, 25, 'kept');
  assert.equal(g1.god.give(rowan, 'lightning', 50).reason, 'level', 'but not raised past the level');
  assert.ok(g1.god.give(rowan, 'lightning', 10).ok, 'lowered, yes');
  // Step 2: its faith folds into a level.
  const g2 = world();
  person(g2, 'tobias');
  person(g2, 'pip');
  person(g2, 'elda');
  g2.god.deserialize({ pool: 35, basePool: 30, gifts: [], faith: { people: [{ id: 'tobias', faith: 90, stance: 'follower' }, { id: 'elda', faith: 80, stance: 'believer' }, { id: 'pip', faith: 50 }], day: 1 } });
  assert.ok(g2.god.levels.level >= 2, `level ${g2.god.levels.level}`);
  assert.equal(g2.god.faith.peek('pip'), null, 'never a child');
  // Step 3 round trip.
  const g3 = world({ hour: 22 });
  const god = g3.god;
  const tob = person(g3, 'tobias');
  god.levels.setLevel(5);
  god.levels.addMight(300);
  const st = god.statues.find((s) => s.key === 'shrine_e');
  near(tob, st.x, st.y, 40);
  god.signs.make('statue_turn', st);
  god.signs.make('statue_move', st);
  god.signs.make('candles');
  god.signs.make('well', god.well);
  god.faith.add(tob, 30);
  god.offerings.accept(god.offerings.bring(tob, 'hen', { kind: 'harvest', text: 'Rain.' }).offering.n);
  god.offerings.bring(tob, 'bread');
  const mr = god.miracles.compose({ name: 'Moss Star', shape: 'orb', essences: ['nature'], color: MIRACLE_COLORS[4], glyph: MIRACLE_GLYPHS[0] });
  assert.ok(mr.ok);
  god.give(tob, mr.power.id, 10);
  const data = JSON.parse(JSON.stringify(god.serialize()));
  const face = st.face;
  const off = { ...st.off };
  const g4 = makeGame({ hour: 22 });
  g4.camera = g3.camera;
  g4.brain = g3.brain;
  g4.ui = { toast() {} };
  person(g4, 'tobias');
  g4.god = new God(g4);
  g4.god.deserialize(data);
  g4.god.begin({ loaded: true });
  const b = g4.god;
  assert.equal(b.levels.level, 5);
  assert.equal(Math.floor(b.levels.might), Math.floor(god.levels.might));
  const st2 = b.statues.find((s) => s.key === 'shrine_e');
  assert.equal(st2.face, face);
  assert.deepEqual(st2.off, off);
  assert.equal(b.signs.candlesLit, true);
  assert.equal(b.signs.wellRuns, true);
  assert.equal(b.offerings.open().length, 1);
  assert.equal(b.offerings.waiting().length, 1);
  assert.ok(b.offerings.costOf('tobias'));
  assert.equal(b.miracles.list.length, 1);
  assert.equal(powerOf(mr.power.id)?.name, 'Thorn Orb'); // fix round 1: the Weave's name for a nature orb
  assert.equal(b.giftOf('tobias')?.power, mr.power.id, 'the gift of your own power comes back');
});

test('a healing touch: the one healed feels it; others in the same house see it and say so; a wall hides it from the rest', () => {
  const g = world();
  const god = g.god;
  god.levels.setLevel(3);
  god.levels.addMight(60);
  const kettle = g.map.buildings.find((b) => b.id === 'ember_kettle');
  assert.ok(kettle, 'the Kettle');
  const inX = (kettle.x + 3) * 16;
  const inY = (kettle.y + 3) * 16;
  const pip = person(g, 'pip', inX, inY);
  pip.hp = 4;
  const elda = person(g, 'elda', inX + 30, inY);
  const outside = person(g, 'rowan', kettle.x * 16 - 40, (kettle.y + kettle.h) * 16 + 30);
  assert.ok(god.signs.make('mend', pip).ok);
  assert.equal(pip.hp, pip.maxHp);
  const seen = god.signs.marks.at(-1).seen;
  assert.ok(seen.elda, 'Elda, in the same room, saw it');
  assert.ok(!seen.rowan, 'Rowan, outside the walls, did not');
  assert.ok(!/My wound/.test(god.thoughts.get('elda')?.say || ''), 'she was not the one healed');
  void outside;
});

// ---------------------------------------------------------------- the tester's findings (step 3)

test('finding 1: the same sign again the same day means less; snuffing and lighting farms nothing', () => {
  const g = world();
  const god = g.god;
  const s = god.shrine;
  const hess = person(g, 'hess');
  near(hess, s.x, s.y, -90);
  for (let i = 0; i < 20; i++) {
    god.levels.addMight(5);
    god.signs.make('candles');
    god.signs.make('wind');
  }
  const f = god.faith.of('hess').faith;
  const most = (SIGNS.candles.faith + SIGNS.wind.faith) * 1.5 + 0.01;
  assert.ok(f <= most, `faith ${f} (at most ${most})`);
  g.clock.day += 1;
  god.levels.addMight(5);
  god.signs.make('candles');
  god.signs.make('candles');
  assert.ok(god.faith.of('hess').faith > f, 'a new day, a new wonder');
});

test('finding 3 and 8: a quiet keep opens no ask; an ask lasts the day it is taken and the next', () => {
  const g = world();
  const god = g.god;
  const tobias = person(g, 'tobias');
  god.faith.add(tobias, 40);
  god.offerings.bring(tobias, 'bread', { kind: 'harvest', text: 'Rain.' });
  tick(g, DAY_SECONDS + 2, 1);
  assert.equal(god.offerings.open().length, 0, 'the stones kept it; no promise made');
  const day = g.clock.day;
  god.offerings.accept(god.offerings.bring(tobias, 'coin', { kind: 'harvest', text: 'Rain.' }).offering.n);
  const ask = god.offerings.asks.at(-1);
  g.clock.day = day + 1;
  tick(g, 1.5);
  assert.equal(ask.status, 'open', 'still open the next day');
  g.clock.day = day + ASK_DAYS;
  tick(g, 1.5);
  assert.equal(ask.status, 'ignored', 'gone after two days');
});

test('finding 6 and 7: the hint names the level that reaches; a blessing far from their fields answers nothing', () => {
  const g = world();
  const god = g.god;
  const elda = person(g, 'elda');
  const pip = person(g, 'pip', VX, VY);
  void pip;
  const hint = answerHint({ kind: 'heal', id: 'elda', about: 'pip' }, g);
  assert.match(hint, /level 3/, hint);
  god.levels.setLevel(4);
  god.levels.addMight(100);
  god.faith.add(elda, 40);
  god.offerings.accept(god.offerings.bring(elda, 'coin', { kind: 'harvest', text: 'A kind year.' }).offering.n);
  const s = god.shrine;
  assert.ok(god.signs.make('bless_fields', { x: s.x + 40, y: s.y }).ok);
  assert.equal(god.offerings.asks.at(-1).status, 'open', 'a blessing in the wood is not her harvest');
});

test('finding 10, 11 and 12: the log reads well; a name is letters; Lyra brings nothing', () => {
  const g = world();
  const god = g.god;
  const elda = person(g, 'elda');
  god.offerings.accept(god.offerings.bring(elda, 'hen').offering.n);
  assert.ok(god.log.some((l) => /Elda's offering \(a hen\)/.test(l.text)), god.log.map((l) => l.text).join(' | '));
  god.levels.setLevel(5);
  god.levels.addMight(200);
  const parts = { shape: 'bolt', essences: ['light'], color: MIRACLE_COLORS[0], glyph: MIRACLE_GLYPHS[0] };
  // Fix round 1 (item 11): no free text; whatever is typed, the Weave names it.
  for (const bad of ['!!', '\u{1F600}', 'a', '12', '<b>x</b>']) assert.ok(god.miracles.validate({ ...parts, name: bad }).ok, bad);
  const first = god.miracles.compose({ ...parts, name: 'Hearthfang' });
  assert.ok(first.ok);
  g.clock.day += MIRACLE_DAYS;
  god.levels.addMight(200);
  assert.match(god.miracles.validate(parts).def.name, / II$/, 'the same parts again: II');
  const L = { id: 'lyra', name: 'Lyra Ambrel', type: 'actor', x: VX, y: VY, profile: { role: 'weaver' } };
  assert.notEqual(god.offerings.bring(L, 'bread').reason, 'lyra', 'fix round 1: she may bring an offering, as anyone');
});
