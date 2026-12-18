// The god game, step 9 (DESIGN §52): births, building as chains of steps, the village growing.
// A couple decides (offline and a stand-in Claude); the pregnancy, the birth, the baby in the
// household, on cards and in saves; babies grow up through the calendar; every never-rule for
// babies and children across the systems; a household's food and work after a birth; a building
// project step by step, each failure cause stopping it and the mind choosing, a household moving
// in; new buildings only on free tiles and never moving an object, kept by position in saves;
// steps 1–8 and fix-round saves gaining the new state; a raid-burned house rebuilt; followers
// raising a statue and the shrine; population held in check over 60 days; Claude calls per day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { village, day, hours, blessing } from '../scripts/r18_step9_sim.mjs';
import { God } from '../src/god/god.js';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { MORE_PROFILES } from '../src/entities/npc_data_more.js';
import { makeGame } from '../scripts/stats_sim.mjs';
import { isMinor, lifeStage } from '../src/core/people.js';
import { Calendar } from '../src/world/calendar.js';
import { Murder } from '../src/murder/murder.js';
import { T } from '../src/world/tiles.js';
import { bondOf, setTag } from '../src/god/kin.js';
import { OPTIONS, KINDS } from '../src/god/building_data.js';
import { CALLS_PER_DAY as BIRTH_CALLS } from '../src/god/births_data.js';
import { CALLS_PER_DAY as BUILD_CALLS } from '../src/god/building_data.js';

function stub(answer) {
  const calls = [];
  return { calls, complete: async (req) => {
    calls.push(req);
    return typeof answer === 'function' ? answer(req) : answer;
  } };
}
const flush = () => new Promise((r) => setTimeout(r, 5));
const comfortable = (g, hid) => {
  const h = g.god.households.get(hid);
  Object.assign(h.store, { coin: 120, food: 40, firewood: 10, repair: 90 });
  return h;
};

// A world, a couple made partners (Mira and Rowan, joined flames), a baby born to them.
function withBaby(g = village()) {
  const B = g.god.births;
  for (const [a, b] of [['mira', 'rowan'], ['rowan', 'mira']]) setTag(g.god, a, b, 'partner');
  g.god.households.threads.join('mira', 'rowan');
  const c = B.couples().find((x) => x.key === 'mira+rowan');
  assert.ok(c, 'Mira and Rowan are a couple');
  comfortable(g, c.house);
  B.conceive(c);
  B.hooks.labour('mira+rowan', 1);
  const baby = B.hooks.born('mira+rowan');
  return { g, B, c, baby };
}

// ---------------------------------------------------------------- a couple decides

test('a couple decides by the offline rules: try when the house is comfortable, wait when it is desperate', () => {
  const g = village();
  const B = g.god.births;
  const c = B.hooks.couple('nell+oswin');
  assert.ok(c && c.bearer === 'nell', 'Oswin and Nell (both on the map since fix round 3)');
  comfortable(g, 'tolley');
  const r = B.decide(c, { force: true });
  assert.ok(['try', 'ask_stones'].includes(r.choice), `chose ${r.choice}`);
  assert.equal(B.couples_[c.key].by, 'offline');
  assert.ok(B.couples_[c.key].tryingUntil >= g.clock.day, 'hoping for a child');
  assert.ok(B.cardFor('oswin').some((t) => /Thought on a child/.test(t)), 'the thought is on his card');
  // A desperate house waits.
  const g2 = village();
  const h2 = g2.god.households.get('tolley');
  Object.assign(h2.store, { coin: 0, food: 0.5, firewood: 0, repair: 20 });
  const r2 = g2.god.births.decide(g2.god.births.hooks.couple('nell+oswin'), { force: true });
  assert.equal(r2.choice, 'wait');
  assert.match(g2.god.births.couples_['nell+oswin'].thought, /Not now/);
});

test('a couple decides with a stand-in Claude: its choice is obeyed, an off-list answer never is; calls are budgeted', async () => {
  const prov = stub({ choice: 'wait', thought: 'Not with the bandits on the road.', say: 'Next spring.' });
  const g = village({ provider: prov });
  const B = g.god.births;
  comfortable(g, 'tolley');
  const before = g.god.minds.calls;
  const r = B.decide(B.hooks.couple('nell+oswin'), { force: true });
  assert.ok(r.pending, 'a call is out');
  await flush();
  assert.equal(prov.calls.length, 1);
  assert.equal(g.god.minds.calls, before + 1, 'counted in the minds’ budget');
  assert.equal(B.couples_['nell+oswin'].choice, 'wait');
  assert.equal(B.couples_['nell+oswin'].by, 'claude');
  assert.match(B.couples_['nell+oswin'].thought, /bandits/);
  // Off the list: the offline choice stands.
  const prov2 = stub({ choice: 'elope', thought: 'x', say: 'y' });
  const g2 = village({ provider: prov2 });
  comfortable(g2, 'tolley');
  g2.god.births.decide(g2.god.births.hooks.couple('nell+oswin'), { force: true });
  await flush();
  assert.equal(g2.god.births.couples_['nell+oswin'].by, 'offline');
  assert.ok(['try', 'ask_stones'].includes(g2.god.births.couples_['nell+oswin'].choice));
});

test('a couple where neither can carry may take in a foundling (Hess and Sabeth); one too old to raise one decides nothing', () => {
  const g = village();
  const B = g.god.births;
  const c = B.hooks.couple('hess+sabeth');
  assert.ok(c?.take && !c.bearer);
  comfortable(g, c.house);
  assert.deepEqual(B.options(c).filter((o) => o !== 'ask_stones'), ['take_in', 'wait']);
  B.resolve(c, 'take_in', 'offline', { thought: 't', say: '' });
  g.clock.day += 2;
  B.morning();
  const kid = Object.values(B.people).find((r) => r.kind === 'foundling');
  assert.ok(kid, 'a foundling came up the road');
  const e = g.entities.get(kid.id);
  assert.ok(e && isMinor(g, e), 'a child');
  assert.ok(g.god.households.get(c.house).members.includes(kid.id), 'under their flame');
  assert.equal(g.god.households.roleOf(kid.id), 'ward');
  assert.ok(!B.couples().some((x) => x.key === 'hobb+wenna'), 'Hobb and Wenna (79 and 76) have no decision to make');
});

// ---------------------------------------------------------------- the pregnancy and the birth

test('the pregnancy runs over game days and shows on the cards; labour brings the healer; the baby is born into the household', () => {
  const g = village();
  const B = g.god.births;
  for (const [a, b] of [['mira', 'rowan'], ['rowan', 'mira']]) setTag(g.god, a, b, 'partner');
  g.god.households.threads.join('mira', 'rowan');
  const c = B.couples().find((x) => x.key === 'mira+rowan');
  const h = comfortable(g, c.house);
  const p = B.conceive(c);
  assert.equal(p.mother, 'mira');
  assert.equal(p.due - p.since, 9, 'three quarters of a twelve-day year');
  assert.match(B.cardFor('mira')[0], /With child: due in 9 days \(day \d+\)/);
  assert.match(B.cardFor('rowan')[0], /Mira is with child by him/);
  // The due day: labour from six, the attendant goes to the house.
  g.clock.day = p.due;
  g.clock.hour = 6.5;
  B._t = 1;
  B.update(0.1);
  assert.ok(p.labour, 'labour');
  assert.ok(p.attend, 'someone attends');
  assert.notEqual(p.attend.id, 'mira', 'not the mother herself (Mira is the healer)');
  const att = g.entities.get(p.attend.id);
  const en = B.entryFor(att, { activity: 'work', at: 'x' }, 9);
  assert.match(en.doing, /attending Mira's labour/);
  assert.equal(en.at, h.house);
  const food0 = h.store.food;
  const coin0 = h.store.coin;
  g.clock.hour = p.birthHour + 0.1;
  B._t = 1;
  B.update(0.1);
  assert.ok(p.done && p.born, 'born');
  const baby = g.entities.get(p.born);
  assert.ok(baby, 'a new person in the world');
  assert.equal(lifeStage(g, baby), 'child');
  assert.equal(B.ageOf(baby), 0);
  assert.ok(isMinor(g, baby), 'a minor to every system');
  assert.ok(h.members.includes(baby.id), 'in the household');
  assert.equal(g.god.households.roleOf(baby.id) === 'child' || g.god.households.roleOf(baby.id) === 'ward', true);
  assert.equal(bondOf(g.god, 'mira', baby.id).label, 'child');
  assert.equal(bondOf(g.god, baby.id, 'rowan').label, 'parent');
  assert.match(baby.name, / (Vale|Fennick)$/, 'the family name');
  assert.ok(g.objects.get(`cradle_${baby.id}`), 'a cradle on free floor in the house');
  assert.match(B.cardFor(baby.id)[0], /Born on day \d+ to Mira and Rowan\. Baby, not a year old\./);
  // The house pays for the lying-in; the mother rests from work.
  assert.ok(h.store.food < food0, 'food for the lying-in');
  assert.ok(h.store.coin <= coin0, 'the midwife’s due');
  assert.equal(g.god.economy.offReason('mira'), 'resting');
  assert.match(B.cardFor('mira').join(' '), /Resting after the birth, until day/);
  assert.ok(g.god.households.moments.some((m) => m.kind === 'birth' && m.house === h.id));
  assert.ok(g.god.growth.events.some((x) => x.kind === 'birth' && x.id === baby.id));
});

test('a hard birth: the mother is weak for days (a healing touch lifts it); the baby is always well', () => {
  const { g, B, baby } = withBaby();
  const g2 = village();
  for (const [a, b] of [['mira', 'rowan'], ['rowan', 'mira']]) setTag(g2.god, a, b, 'partner');
  g2.god.households.threads.join('mira', 'rowan');
  const B2 = g2.god.births;
  comfortable(g2, B2.hooks.couple('mira+rowan').house);
  const p = B2.hooks.conceive('mira+rowan');
  p.hard = true;
  B2.hooks.labour('mira+rowan', 1);
  const b2 = B2.hooks.born('mira+rowan');
  assert.ok(b2 && !b2.dead, 'the baby is born and well');
  assert.equal(B2.rest.mira.why, 'weak');
  assert.match(B2.restingWhy('mira'), /weak after a long labour/);
  B2.bless('mira', 'touch');
  assert.ok(B2.rest.mira.until <= g2.clock.day, 'a healing touch lifts the weakness');
  void g;
  void B;
  void baby;
});

test('the god blesses (an offering taken with a child’s ask, a healing touch); it cannot make a child', () => {
  const g = village();
  const B = g.god.births;
  comfortable(g, 'tolley');
  const c = B.hooks.couple('nell+oswin');
  B.resolve(c, 'try', 'offline', { thought: '', say: '' });
  assert.equal(B.preg.length, 0, 'deciding is not conceiving');
  assert.equal(B.bless('oswin', 'touch'), 1, 'blessed while hoping');
  assert.equal(B.couples_[c.key].blessed, true);
  // The chance doubles; still a chance, decided by the mornings.
  let n = 0;
  B.rand = () => 0.5; // 0.5 < 0.3 * 2 = 0.6: a blessed couple conceives this morning
  g.clock.day++;
  B.morning();
  n = B.preg.filter((p) => !p.done).length;
  assert.equal(n, 1);
  assert.ok(B.preg[0].blessed, 'the pregnancy carries the blessing: an easy birth');
});

// ---------------------------------------------------------------- growing up

test('babies grow up through the calendar: baby, small child, child, youth, grown; their days and looks follow', () => {
  const { g, B, baby } = withBaby();
  const rec = B.people[baby.id];
  const Y = B.yearDays();
  const seen = [];
  for (const years of [0, 3, 7, 14, 16]) {
    g.clock.day = rec.born + years * Y;
    B.morning();
    seen.push(baby.profile.stage);
    assert.equal(baby.profile.age, years, `${years} years old`);
  }
  assert.deepEqual(seen, ['baby', 'small', 'child', 'teen', 'adult']);
  assert.equal(isMinor(g, baby), false, 'grown at sixteen, like Tansy');
  assert.notEqual(baby.profile.schedule[0].from === 0 && baby.profile.schedule.length === 1, true, 'a grown person’s day, not a cradle');
  // The real calendar agrees.
  const g2 = withBaby().g;
  g2.calendar = new Calendar(g2);
  const B2 = g2.god.births;
  const id = Object.keys(B2.people)[0];
  g2.calendar.registerBorn(id, B2.people[id].born, 0);
  g2.clock.day = B2.people[id].born + 5 * g2.calendar.yearDays();
  assert.equal(g2.calendar.ageOf(id), 5);
  const saved = g2.calendar.serialize();
  const cal = new Calendar(g2);
  cal.deserialize(saved);
  assert.equal(cal.ageOf(id), 5, 'saved with the calendar');
});

// ---------------------------------------------------------------- never a baby, never a child

test('never a baby or a child: no gift, offering, hunt, raid, possession, betrayal, bolt, ominous sign, killing, finisher, fight, work or building', () => {
  const { g, baby } = withBaby();
  const G = g.god;
  g.murder = new Murder(g);
  G.levels.level = 6;
  G.levels.might = 999;
  let k = 0;
  for (const kid of [baby, g.entities.get('pip')]) {
    const why = `${kid.id}`;
    kid.x = (30 + 6 * k) * 16; // alone, where a bolt could only mean them
    kid.y = 100 * 16;
    k++;
    assert.equal(G.canEmpower(kid).reason, 'child', `gift ${why}`);
    assert.equal(G.give(kid, 'strength', 10).ok, false, `give ${why}`);
    assert.equal(G.offerings.can(kid), false, `offering ${why}`);
    assert.equal(G.offerings.bring(kid, 'bread').ok, false, `bring ${why}`);
    assert.equal(G.hunts.canSend(kid, 'varek').reason, 'child', `hunt ${why}`);
    assert.equal(G.raids.canSendTo(kid).ok, false, `raid ${why}`);
    assert.equal(G.possession.canTake(kid).reason, 'child', `possession ${why}`);
    assert.equal(G.betrayal.can(kid), false, `betrayal ${why}`);
    assert.equal(G.signs.check('bolt', { x: kid.x, y: kid.y - 4 }).reason, 'child', `bolt ${why}`);
    assert.equal(G.signs.check('crows', kid).reason, 'child', `ominous sign ${why}`);
    assert.equal(g.murder.canKill(kid), false, `kill ${why}`);
    assert.equal(g.murder.die(kid, { cause: 'age' }), null, `death of age ${why}`);
    assert.equal(G.prowess.grant(kid, 1).reason, 'child', `levels ${why}`);
    assert.ok(!G.economy.worker(kid.id), `work ${why}`);
    assert.equal(G.building.canBuild(kid), false, `building ${why}`);
    assert.equal(G.growth.leave([kid.id]).length, 0, `sent away ${why}`);
    for (const id of Object.keys(G.great.zones)) {
      const b = g.bosses?.get?.(id);
      if (b?.foeOk) assert.equal(b.foeOk(kid), false, `a great one's foe ${why}`);
    }
  }
  // A raid's alarm keeps the baby indoors, never standing.
  G.raids.alarm?.();
  assert.notEqual(G.raids.sides?.[baby.id]?.side, 'stand');
  // The finisher (the attack over someone lying down) refuses a child.
  const P = g.player;
  let refused = 0;
  g.murder.finishTarget = () => baby;
  g.murder.refuse = () => refused++;
  P.dead = false;
  g.murder.onAttackPress(P);
  assert.equal(refused, 1, 'the finisher refuses a baby');
  // A baby is never a carrier, a couple, a gift's kin who fights, nor someone who talks.
  assert.equal(G.births.canCarry(baby), false);
  assert.ok(!G.births.couples().some((c) => c.a === baby.id || c.b === baby.id));
  assert.equal(G.chatter.can(baby), false, 'a baby holds no conversation');
  // A save naming a baby as a body or a gift is dropped.
  const d = G.serialize();
  d.gifts.push({ id: baby.id, power: 'strength', share: 10, since: 1 });
  const g2 = village();
  g2.god.births.deserialize(d.births);
  g2.god.births.afterBegin();
  g2.god.deserialize(d);
  assert.equal(g2.god.giftOf(baby.id), null, 'never a gift on a baby, whatever a save says');
});

// ---------------------------------------------------------------- food and work after a birth

test('a household’s food and work after a birth: the baby eats little, the mother rests, then works again', () => {
  const { g, B, c, baby } = withBaby();
  const H = g.god.households;
  const h = H.get(c.house);
  const eatBefore = H.eaters(h) - 0.3;
  assert.equal(B.eats(baby), 0.3, 'a baby at the breast eats little of the larder');
  assert.ok(Math.abs(H.eaters(h) - (eatBefore + 0.3)) < 1e-9);
  // While she rests, no trade's day for her; after the rest days, her work comes back.
  assert.equal(g.god.economy.offReason('mira'), 'resting');
  g.clock.day = B.rest.mira.until + 1;
  g.clock.hour = 6.5;
  B._t = 1;
  B.update(0.1);
  assert.equal(B.restingWhy('mira'), null);
  assert.equal(g.god.economy.offReason('mira'), null);
  // A few mornings of the house's life with the baby: it eats, the larder still holds.
  for (let i = 0; i < 3; i++) day(g);
  assert.ok(H.standing(h) !== 'desperate', H.standing(h));
});

// ---------------------------------------------------------------- saves

test('saves: the baby, the pregnancy and the household come back; nothing doubles over two loads', () => {
  const { g, B, baby } = withBaby();
  // A second pregnancy in flight too (Oswin and Nell).
  comfortable(g, 'tolley');
  B.hooks.conceive('nell+oswin');
  const d = g.god.serialize();
  const load = (data) => {
    const g2 = makeGame({ hour: 10, fresh: true });
    g2.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
    g2.brain = { providers: { current: () => null } };
    g2.ui = { toast() {} };
    g2.village = { rumors: { list: [] }, addRumor: () => null };
    g2.god = new God(g2);
    for (const p of [...NPC_PROFILES, ...MORE_PROFILES]) if (!g2.entities.get(p.id)) g2.entities.add(new NPC(g2, p, { x: 1280, y: 992 })).state = 'idle';
    g2.clock.day = g.clock.day;
    g2.god.deserialize(JSON.parse(JSON.stringify(data)));
    g2.god.begin({ loaded: true });
    return g2;
  };
  const g2 = load(d);
  const b2 = g2.entities.get(baby.id);
  assert.ok(b2, 'the baby is made again');
  assert.equal(b2.name, baby.name);
  assert.ok(isMinor(g2, b2));
  assert.ok(g2.god.households.of(baby.id), 'in a household');
  assert.equal(g2.god.households.of(baby.id).id, g.god.households.of(baby.id).id);
  assert.ok(g2.god.births.preg.some((p) => !p.done && p.key === 'nell+oswin'), 'Nell is still with child');
  assert.ok(g2.objects.get(`cradle_${baby.id}`), 'the cradle where it stood');
  const g3 = load(g2.god.serialize());
  assert.equal(g3.god.people().filter((e) => e.id === baby.id).length, 1);
  assert.equal(Object.keys(g3.god.births.people).length, Object.keys(B.people).length, 'nothing doubles');
  let n = 0;
  for (const h of g3.god.households.all()) n += h.members.filter((m) => m === baby.id).length;
  assert.equal(n, 1, 'one household only');
});

test('steps 1–8 and fix-round saves load and gain the new state', () => {
  const g = village();
  const d = g.god.serialize();
  delete d.births;
  delete d.building;
  delete d.growth;
  const g2 = makeGame({ hour: 10, fresh: true });
  g2.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g2.brain = { providers: { current: () => null } };
  g2.ui = { toast() {} };
  g2.village = { rumors: { list: [] }, addRumor: () => null };
  g2.god = new God(g2);
  for (const p of [...NPC_PROFILES, ...MORE_PROFILES]) if (!g2.entities.get(p.id)) g2.entities.add(new NPC(g2, p, { x: 1280, y: 992 })).state = 'idle';
  g2.god.deserialize(d);
  g2.god.begin({ loaded: true });
  assert.deepEqual(g2.god.births.people, {});
  assert.equal(g2.god.building.projects.length, 0);
  assert.ok(g2.god.growth.history.length >= 1, 'the village’s size is counted from the load');
  assert.ok(g2.god.births.couples().length >= 2, 'its couples can decide');
  assert.equal(g2.god.building.flamesNow(), 38, 'thirty-eight flames, as the lore says');
  // A day goes by in the old save without a hitch.
  const before = g2.god.growth.population();
  g2.clock.day++;
  g2.clock.hour = 5.5;
  hours(g2, 5.5, 20);
  assert.ok(g2.god.growth.population() >= before);
});

// ---------------------------------------------------------------- building

function snapshotObjects(g) {
  return g.objects.all().map((o) => `${o.id}@${o.x},${o.y}`).sort();
}

test('a building project runs step by step, rises in stages on free land, and a household moves in', () => {
  const g = village();
  const Bu = g.god.building;
  const H = g.god.households;
  const h = comfortable(g, 'pike');
  h.store.coin = 200;
  const objs = snapshotObjects(g);
  const P = Bu.propose('house', { for: 'pike', by: 'wys', why: 'too crowded' });
  assert.equal(P.step, 'land');
  const seen = [];
  for (let i = 0; i < 600 && P.state !== 'done'; i++) {
    if (P.waitUntil) P.waitUntil = 0;
    Bu.tick(P);
    if (seen[seen.length - 1] !== P.stage) seen.push(P.stage);
    if (P.stage === 'frame' && !seen.includes('checked')) {
      seen.push('checked');
      assert.ok(g.entities.get(`god_site_${P.n}`), 'the site stands on the map');
    }
  }
  assert.equal(P.state, 'done', JSON.stringify(P.fail));
  for (const st of ['planned', 'marked', 'frame', 'walls', 'roof', 'done']) assert.ok(seen.includes(st), `stage ${st} in ${seen}`);
  const p = P.plot;
  assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= 160 && p.y + p.h <= 120, 'inside the vale');
  for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) assert.ok([T.WALL, T.FLOOR].includes(g.map.tileAt(x, y)));
  assert.equal(g.map.buildingAt(p.x + 1, p.y + 1).id, P.locId);
  assert.ok(g.locations.get(P.locId), 'a place with a name');
  assert.equal(H.get('pike').house, P.locId, 'the household moved in');
  assert.ok(Bu.bedFor('wys') || H.get('pike').members.every((m) => g.objects.get(`bed_${P.locId}_${m}`) || !g.entities.get(m)), 'beds of their own');
  // Not one existing object moved or covered.
  const now = new Set(snapshotObjects(g));
  for (const o of objs) assert.ok(now.has(o), `object ${o} still where it was`);
  // Materials were paid for: wood from the market, thatch from the Tolleys.
  assert.ok(P.have.wood >= P.need.wood - 0.5);
  assert.ok(P.have.thatch >= P.need.thatch);
});

test('new buildings only on free tiles: never on an object, a building, water, the square, a great one’s ground or the stones', () => {
  const g = village();
  const Bu = g.god.building;
  for (let i = 0; i < 4; i++) {
    const p = Bu.findPlot(7, 7, i % 3);
    if (!p) continue;
    for (let y = p.y - 1; y < p.y + p.h + 1; y++) {
      for (let x = p.x - 1; x < p.x + p.w + 1; x++) {
        assert.ok(!g.map.buildingAt(x, y), 'no building');
        assert.ok(!g.objects.tileIndex[g.objects._idx(x, y)]?.length, `no object at ${x},${y}`);
        assert.ok(!g.map.isWater(x, y), 'no water');
      }
    }
    for (const z of Object.values(g.god.great.zones)) assert.ok(Math.hypot((p.x + p.w / 2) * 16 - z.x, (p.y + p.h / 2) * 16 - z.y) > z.r, 'not a great one’s ground');
    // Mark it taken (a project's plot) so the next one looks elsewhere.
    Bu.projects.push({ n: 900 + i, kind: 'house', plot: p, state: 'working', builders: [], stages: KINDS.house.stages });
  }
  const sq = g.locations.get('town_square').bounds;
  assert.equal(Bu.isFree(sq.x + 2, sq.y + 2, 5, 5), false, 'never the square');
  const tree = g.objects.all().find((o) => o.objType === 'tree' && o.tx > 0 && o.ty > 0);
  assert.equal(Bu.isFree(tree.tx - 2, tree.ty - 2, 5, 5), false, 'never on a tree');
});

test('each failure cause stops the chain, and the people involved think and choose among the options', () => {
  const run = (cause, setup, step) => {
    const g = village();
    const Bu = g.god.building;
    const h = comfortable(g, 'reed');
    h.store.coin = 200;
    const P = Bu.propose('house', { for: 'reed', by: 'tobias', why: 'a test' });
    setup(g, P, Bu);
    if (step) P.step = step;
    for (let i = 0; i < 40 && !P.thought; i++) Bu.tick(P);
    assert.ok(P.fail || P.thought, `${cause}: it stopped`);
    assert.equal(P.thought?.cause ?? P.fail?.cause, cause, `${cause}: ${JSON.stringify(P.fail)} ${JSON.stringify(P.thought)}`);
    assert.ok(OPTIONS[cause].includes(P.thought.choice), `${cause}: chose ${P.thought.choice}`);
    assert.equal(P.thought.by, 'offline');
    return P;
  };
  run('no_land', (g, P, Bu) => {
    Bu.findPlot = () => null;
  });
  run('land_taken', (g, P, Bu) => {
    P.plot = Bu.findPlot(7, 7, 0);
    const O = g.objects;
    const rock = Bu.makeObject({ objType: 'rock', tx: P.plot.x + 2, ty: P.plot.y + 2 });
    O.add(rock);
  });
  run('no_coin', (g) => {
    g.god.households.get('reed').store.coin = 0;
  });
  run('no_wood', (g, P) => {
    g.god.economy.stock.wood = 0;
    P.plot = { x: 0, y: 0, w: 7, h: 7, door: 3, tier: 0 };
  }, 'wood');
  run('no_stone', (g, P, Bu) => {
    Bu.quarryUnsafe = () => true;
    P.need.wood = 0;
  }, 'stone');
  run('no_thatch', (g, P, Bu) => {
    Bu.thatchUsed[Math.floor((g.clock.day - 1) / 7)] = 99;
    P.need.wood = 0;
    P.need.stone = 0;
    g.god.households.houses.delete('reed_x');
    Bu.possible = () => ['wait'];
  }, 'thatch');
  run('no_hands', (g, P, Bu) => {
    Bu.canBuild = () => false;
  }, 'hands');
  run('builder_hurt', (g, P, Bu) => {
    P.step = 'build';
    P.si = 1;
    P.stage = 'frame';
    P.plot = Bu.findPlot(7, 7, 0);
    P.builders = ['tobias'];
    const t = g.entities.get('tobias');
    t.hp = 1;
  });
  run('rain', (g, P, Bu) => {
    g.clock.weather = { type: 'rain', intensity: 1 };
    P.si = 1;
    P.stage = 'frame';
    P.plot = Bu.findPlot(7, 7, 0);
  }, 'build');
  run('raid', (g, P, Bu) => {
    g.god.raids.great = { phase: 'raid', outcome: null };
    P.si = 1;
    P.stage = 'frame';
    P.plot = Bu.findPlot(7, 7, 0);
  }, 'build');
  run('flames', (g, P, Bu) => {
    P.newFlame = true;
    P.members = ['tilly', 'wys'];
    Bu.flamesNow = () => 41;
  });
});

test('a stand-in Claude chooses for a stopped project: obeyed when on the list, the rules when not', async () => {
  const prov = stub({ choice: 'wait', thought: 'Garrick’s cart comes Thursday.', say: 'We wait.' });
  const g = village({ provider: prov });
  const Bu = g.god.building;
  comfortable(g, 'reed').store.coin = 200;
  g.god.economy.stock.wood = 0;
  const P = Bu.propose('house', { for: 'reed', by: 'tobias' });
  P.plot = Bu.findPlot(7, 7, 0);
  P.step = 'wood';
  Bu.tick(P);
  assert.equal(P.state, 'thinking');
  await flush();
  assert.equal(P.thought.by, 'claude');
  assert.equal(P.thought.choice, 'wait');
  assert.ok(Bu.callsToday() <= BUILD_CALLS);
  const prov2 = stub({ choice: 'burn_it_down', thought: '', say: '' });
  const g2 = village({ provider: prov2 });
  comfortable(g2, 'reed').store.coin = 200;
  g2.god.economy.stock.wood = 0;
  const P2 = g2.god.building.propose('house', { for: 'reed', by: 'tobias' });
  P2.plot = g2.god.building.findPlot(7, 7, 0);
  P2.step = 'wood';
  g2.god.building.tick(P2);
  await flush();
  assert.equal(P2.thought.by, 'offline');
  assert.ok(OPTIONS.no_wood.includes(P2.thought.choice));
});

test('saves keep new buildings by position; a step 1–8 save has none and gains the module', () => {
  const g = village();
  const Bu = g.god.building;
  comfortable(g, 'pike').store.coin = 200;
  const P = Bu.propose('house', { for: 'pike', by: 'wys' });
  Bu.hooks.advance(P.n);
  assert.equal(P.state, 'done');
  const d = g.god.serialize();
  const g2 = village();
  assert.equal(g2.map.buildingAt(P.plot.x + 1, P.plot.y + 1), null, 'a fresh world has nothing there');
  const objs = new Set(snapshotObjects(g2));
  g2.god.deserialize(JSON.parse(JSON.stringify(d)));
  g2.god.begin({ loaded: true });
  const b = g2.map.buildingAt(P.plot.x + 1, P.plot.y + 1);
  assert.ok(b && b.id === P.locId, 'the house stands where it stood');
  assert.equal(g2.map.tileAt(P.plot.x, P.plot.y), T.WALL);
  assert.equal(g2.god.households.get('pike').house, P.locId);
  for (const o of objs) assert.ok(new Set(snapshotObjects(g2)).has(o), `${o} untouched`);
  // A second load does not stack another building.
  const n = g2.map.buildings.filter((x) => x.id === P.locId).length;
  g2.god.building.afterBegin();
  assert.equal(g2.map.buildings.filter((x) => x.id === P.locId).length, n);
});

test('a raid-burned house: the family lodges with kin, the house is rebuilt, and they go home', () => {
  const g = village();
  const Bu = g.god.building;
  const H = g.god.households;
  comfortable(g, 'reed').store.coin = 150;
  g.god.raids.great = { prize: g.locations.get('farmhouse').center, phase: 'raid', outcome: null };
  Bu.forceBurn = true;
  g.bus.emit('god_raid_took', { land: 'bone_warden' });
  const rec = Bu.burned.farmhouse;
  assert.ok(rec, 'the farmhouse burned');
  const h = H.get('reed');
  assert.ok(h.members.every((m) => h.sleeps[m] && h.sleeps[m] !== 'farmhouse'), 'they sleep elsewhere');
  const P = Bu.active().find((Q) => Q.kind === 'rebuild' && Q.loc === 'farmhouse');
  assert.ok(P, 'a rebuild');
  g.god.raids.great = null;
  Bu.hooks.advance(P.n);
  assert.equal(P.state, 'done');
  assert.equal(Bu.burned.farmhouse, undefined);
  assert.ok(h.members.every((m) => !h.sleeps[m] || h.sleeps[m] === 'farmhouse'), 'home again');
  assert.equal(h.store.repair, 100);
  // A raid can burn a new house too.
  comfortable(g, 'pike').store.coin = 200;
  g.god.economy.stock.wood = 80; // the market restocked (the rebuild bought it out)
  const Q = Bu.propose('house', { for: 'pike', by: 'wys' });
  Bu.hooks.advance(Q.n);
  assert.ok(Bu.burn(Q.locId), 'a new house burns');
});

test('followers who love the god raise a statue, and raise the burned stones again (the shrine back)', () => {
  const g = village();
  const G = g.god;
  const Bu = G.building;
  for (const id of ['aveline', 'tobias', 'garrick']) {
    const r = G.faith.of(id);
    r.stance = 'follower';
    r.faith = 90;
  }
  G.levels.level = 3;
  Bu.rand = () => 0;
  Bu.morning();
  const S = Bu.active().find((P) => P.kind === 'statue');
  assert.ok(S, 'a statue is planned');
  Bu.hooks.advance(S.n);
  assert.equal(S.state, 'done', JSON.stringify(S.fail));
  assert.ok(G.statues.some((s) => s.key === `raised_${S.n}`), 'a new statue among the god’s');
  // The stones burned: the faithful raise them again.
  G.shrineless = true;
  G.shrine.broken = true;
  Bu.morning();
  const R = Bu.active().find((P) => P.kind === 'shrine');
  assert.ok(R, 'the stones will be raised');
  Bu.quarrySafe = true;
  Bu.hooks.advance(R.n);
  assert.equal(R.state, 'done', JSON.stringify(R.fail));
  assert.equal(G.shrine.broken, false);
  assert.equal(G.shrineless, false, 'the god has its stones to speak at again');
  // The statue stands after a load.
  const d = G.serialize();
  const g2 = village();
  g2.god.deserialize(JSON.parse(JSON.stringify(d)));
  g2.god.begin({ loaded: true });
  assert.ok(g2.god.statues.some((s) => s.key === `raised_${S.n}`));
});

// ---------------------------------------------------------------- the village grows, held in check

test('population over 60 days (fast): it grows, held in check; never explodes or dies out, either god', () => {
  for (const mode of ['little', 'blessing']) {
    for (const seed of [1, 2]) {
      const g = village({ seed });
      const start = g.god.growth.population();
      let lo = Infinity;
      let hi = 0;
      for (let d = 1; d <= 60; d++) {
        day(g, mode === 'blessing' ? blessing : null);
        const n = g.god.growth.population();
        lo = Math.min(lo, n);
        hi = Math.max(hi, n);
      }
      const end = g.god.growth.population();
      assert.ok(end >= start, `${mode}/${seed}: it does not die out (${start} → ${end})`);
      assert.ok(hi <= start + 18, `${mode}/${seed}: it does not explode (max ${hi})`);
      assert.ok(lo >= start - 3, `${mode}/${seed}: min ${lo}`);
      assert.ok(g.god.births.log.length >= 1, `${mode}/${seed}: at least one child`);
      assert.ok(g.god.growth.history.length >= 55, 'the size over time is kept');
    }
  }
});

test('Claude calls per in-game day stay within budget (births and building, with a stand-in provider)', async () => {
  const prov = stub((req) => ({ choice: req.schema?.properties?.choice?.enum?.[0] || 'wait', thought: 'ok', say: 'ok' }));
  const g = village({ provider: prov });
  const byDay = {};
  for (let d = 1; d <= 20; d++) {
    const before = prov.calls.length;
    day(g);
    await flush();
    byDay[g.clock.day] = prov.calls.length - before;
  }
  for (const [d, n] of Object.entries(g.god.births.callsByDay)) assert.ok(n <= BIRTH_CALLS, `births day ${d}: ${n}`);
  for (const [d, n] of Object.entries(g.god.building.callsByDay)) assert.ok(n <= BUILD_CALLS, `building day ${d}: ${n}`);
  const total = Object.values(byDay).reduce((a, b) => a + b, 0);
  assert.ok(total / 20 <= 12, `about ${(total / 20).toFixed(1)} calls a day in all`);
});

test('asking at the stones for a child: the follower brings a candle with the ask; taking it is the blessing', () => {
  const g = village();
  const G = g.god;
  const B = G.births;
  const r = G.faith.of('oswin');
  r.stance = 'follower';
  r.faith = 80;
  comfortable(g, 'tolley');
  const c = B.hooks.couple('nell+oswin');
  assert.ok(B.options(c).includes('ask_stones'));
  assert.equal(B.offlineChoice(c), 'ask_stones', 'a devout follower asks');
  B.resolve(c, 'ask_stones', 'offline', { thought: '', say: '' });
  assert.ok(G.faith.of('oswin').seekDay, 'he goes up to the stones');
  g.bus.emit('god_prayer', { id: 'oswin', text: 'hear me' });
  const o = G.offerings.waiting().find((x) => x.id === 'oswin');
  assert.ok(o && o.ask?.kind === 'child', 'a candle with the ask for a child');
  G.offerings.accept(o.n);
  assert.equal(B.couples_[c.key].blessed, true, 'taking it is the blessing');
  assert.equal(B.preg.length, 0, 'the god cannot make a child: still only a chance');
});

// ---------------------------------------------------------------- the tester's findings (step 9)

test('tester 1: "build farther" takes the vale plot it found (its own plot is not "taken")', () => {
  const g = village();
  const Bu = g.god.building;
  const P = Bu.propose('house', { for: 'reed', by: 'tobias' });
  const plot = Bu.findPlot(7, 7, 1);
  P.offerPlot = plot;
  P.fail = { cause: 'no_land' };
  Bu.apply(P, 'build_farther');
  assert.equal(P.plot, plot);
  Bu.stepLand(P);
  assert.equal(P.step, 'coin', JSON.stringify(P.fail));
  assert.equal(P.plot.tier, 1, 'the edge of the vale, not the wilds');
});

test('tester 2: the name the parents chose at the labour is the baby’s name', () => {
  const g = village();
  const B = g.god.births;
  comfortable(g, 'tolley');
  B.hooks.conceive('nell+oswin');
  const p = B.hooks.labour('nell+oswin', 1);
  const chosen = p.nameChoice;
  const baby = B.hooks.born('nell+oswin');
  assert.equal(baby.name.split(' ')[0], chosen);
});

test('tester 3: a burned roof shared by two flames lodges both; a bunk elsewhere is kept; nobody sleeps in the ashes', () => {
  const g = village();
  const Bu = g.god.building;
  const H = g.god.households;
  const morrow = H.get('morrow');
  const coll = H.get('coll');
  Bu.burn('dye_cottage');
  for (const x of [coll, morrow]) for (const m of x.members) assert.ok(x.sleeps[m] && x.sleeps[m] !== 'dye_cottage', `${m} lodges elsewhere`);
  const sab = g.entities.get('sabeth');
  const sp = sab.spotFor({ activity: 'sleep', at: coll.sleeps.sabeth });
  assert.ok(!sp.bed || sp.bed.footprint?.x == null || !g.map.buildingAt(Math.floor(sp.x / 16), Math.floor(sp.y / 16)) || g.map.buildingAt(Math.floor(sp.x / 16), Math.floor(sp.y / 16)).id !== 'dye_cottage', 'not in her own bed in the burned house');
  // The Pike house burns: Wys keeps his bunk at the guardhouse.
  Bu.burn('pike_house');
  assert.equal(H.get('pike').sleeps.wys, 'guardhouse');
  // One rebuild for the shared roof, and both come home.
  const P = Bu.active().filter((Q) => Q.kind === 'rebuild' && Q.loc === 'dye_cottage');
  assert.equal(P.length, 1);
  comfortable(g, P[0].for).store.coin = 200;
  Bu.hooks.advance(P[0].n);
  assert.equal(P[0].state, 'done');
  for (const x of [coll, morrow]) for (const m of x.members) assert.ok(!x.sleeps[m] || x.sleeps[m] === 'dye_cottage', `${m} home`);
});

test('tester 4: a mother resting after a birth stays home even when an errand would take her out', () => {
  const { g } = withBaby();
  const e = g.entities.get('mira');
  const en = g.god.births.entryFor(e, { activity: 'visit', at: 'town_square', doing: 'Taking Petra her knee salve' }, 10);
  assert.equal(en.activity, 'rest');
  assert.match(en.doing, /resting after the birth/);
});

test('tester 5: newcomers lodging at the Kettle are no flames of their own; the count stays within what the Wellstone bears', () => {
  const g = village();
  const Gr = g.god.growth;
  for (let i = 0; i < 6; i++) Gr.hooks.arrive(i);
  assert.ok(g.god.building.flamesNow() <= 41, `${g.god.building.flamesNow()} flames`);
});

test('tester 6: one who went up for a child and stands by the stones leaves the ask', () => {
  const g = village();
  const G = g.god;
  const B = G.births;
  const r = G.faith.of('oswin');
  r.stance = 'follower';
  r.faith = 90;
  comfortable(g, 'tolley');
  B.resolve(B.hooks.couple('nell+oswin'), 'ask_stones', 'offline', { thought: '', say: '' });
  const o = g.entities.get('oswin');
  o.x = G.shrine.x + 80;
  o.y = G.shrine.y;
  B._t = 1;
  B.update(0.1);
  assert.ok(G.offerings.waiting().some((x) => x.id === 'oswin' && x.ask?.kind === 'child'));
});

test('tester 8, 9: a background son or daughter is named for the one shown under the flame; kin lines count people', async () => {
  const { kinCount } = await import('../src/god/growth.js');
  const g = village();
  const h = g.god.households.get('pike');
  assert.equal(kinCount(h), 4, 'Nan and three sisters');
  g.god.growth.leaveKin(h, 'test');
  assert.match(g.god.growth.events.at(-1).text, /^Wys's younger sister/);
  assert.equal(kinCount(h), 3);
});

test('tester 10: plain words (no capital The mid-sentence, him/her, a shed for whom, no Work on a baby’s card)', () => {
  const { g, B } = withBaby();
  const Bu = g.god.building;
  const P = Bu.propose('rebuild', { for: 'coll', by: 'sabeth', loc: 'dye_cottage', why: 'x' });
  assert.match(Bu.what(P), /^the Coll house again$/);
  const S = Bu.propose('shed', { for: 'reed', by: 'tobias' });
  assert.equal(Bu.what(S), 'a shed for the Reed house');
  comfortable(g, 'tolley');
  B.hooks.conceive('nell+oswin');
  void B;
  const g2 = village();
  for (const [a, b] of [['mira', 'rowan'], ['rowan', 'mira']]) setTag(g2.god, a, b, 'partner');
  g2.god.households.threads.join('mira', 'rowan');
  comfortable(g2, g2.god.births.hooks.couple('mira+rowan').house);
  g2.god.births.hooks.conceive('mira+rowan');
  assert.match(g2.god.births.cardFor('rowan')[0], /with child by him/);
});

test('tester 12: in the god game no blow lands on a baby or a child', () => {
  const { g, baby } = withBaby();
  g.god.active = true;
  const wolf = { type: 'actor', id: 'w', faction: 'monster', hp: 10, isAlive: () => true };
  assert.equal(g.combat.canHarm(wolf, baby, true), false);
  assert.equal(g.combat.damage(wolf, baby, 50), 0);
  assert.equal(g.combat.canHarm(wolf, g.entities.get('pip'), true), false);
  assert.ok(baby.hp > 0);
});

test('tester 13: a household that moves says so in its note', () => {
  const g = village();
  const Bu = g.god.building;
  comfortable(g, 'pike').store.coin = 220;
  const P = Bu.propose('house', { for: 'pike', by: 'wys' });
  Bu.hooks.advance(P.n);
  assert.match(g.god.households.get('pike').note, /Moved on day \d+ into the new Pike house\./);
});
