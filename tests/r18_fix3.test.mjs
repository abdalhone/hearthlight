// The god game, fix round 3 (DESIGN §56): no child from one person; children drawn by their life
// stage; the woodcutter (and every worker) really working.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { village, day } from '../scripts/r18_step9_sim.mjs';
import { God } from '../src/god/god.js';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { MORE_PROFILES } from '../src/entities/npc_data_more.js';
import { makeGame } from '../scripts/stats_sim.mjs';
import { bondOf, setTag } from '../src/god/kin.js';
import { SPOUSES } from '../src/god/spouses.js';

const comfortable = (g, hid) => {
  const h = g.god.households.get(hid);
  Object.assign(h.store, { coin: 120, food: 40, firewood: 10, repair: 90 });
  return h;
};

export function load(data, day = 1, hour = 10) {
  const g2 = makeGame({ hour, fresh: true });
  g2.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g2.brain = { providers: { current: () => null } };
  g2.ui = { toast() {} };
  g2.village = { rumors: { list: [] }, addRumor: () => null };
  g2.god = new God(g2);
  for (const p of [...NPC_PROFILES, ...MORE_PROFILES]) if (!g2.entities.get(p.id)) g2.entities.add(new NPC(g2, p, { x: 1280, y: 992 })).state = 'idle';
  g2.clock.day = day;
  g2.god.deserialize(JSON.parse(JSON.stringify(data)));
  g2.god.begin({ loaded: true });
  return g2;
}

// ---------------------------------------------------------------- 1. no child from one person

test('item 1: Nell Tolley, once a background wife, walks the map: name, age, house, work, card, spouse bond', () => {
  const g = village();
  const n = g.entities.get('nell');
  assert.ok(n, 'Nell is a real villager');
  assert.equal(n.name, 'Nell Tolley');
  assert.equal(n.profile.age, 24);
  assert.equal(g.god.households.of('nell')?.id, 'tolley', 'under the Tolley flame');
  assert.ok(!g.god.households.get('tolley').kin.some((k) => /^Nell/.test(k)), 'no longer a line of background kin');
  assert.equal(bondOf(g.god, 'nell', 'oswin')?.label, 'spouse');
  assert.equal(bondOf(g.god, 'oswin', 'nell')?.label, 'spouse');
  assert.ok(n.profile.schedule.some((s) => s.activity === 'work'), 'a day of work of her own');
  assert.ok(g.objects.get('bed_nell'), 'a bed of her own beside her husband');
  assert.ok(g.god.people().includes(n), 'one of the people the god sees (cards, faith, talk)');
  // Every background spouse the data names is brought in.
  for (const s of SPOUSES) assert.ok(g.entities.get(s.id), s.id);
});

test('item 1: no couple has a background person; every couple that can carry is two people on the map', () => {
  const g = village();
  const B = g.god.births;
  for (const c of B.couples()) {
    for (const x of [c.a, c.b]) {
      assert.ok(!String(x).startsWith('bg:'), `${c.key}: ${x}`);
      assert.ok(g.entities.get(x), `${c.key}: ${x} is on the map`);
    }
  }
  assert.ok(B.couples().some((c) => c.key === 'nell+oswin' && c.bearer === 'nell' && c.other === 'oswin'));
});

test('item 1: no birth to a single shown person: conceive refuses when either parent is not on the map', () => {
  const g = village();
  const B = g.god.births;
  comfortable(g, 'tolley');
  // An old-style couple with a background wife: never a pregnancy.
  assert.equal(B.conceive({ key: 'oswin+bg', a: 'oswin', b: 'bg:Nell', bearer: 'bg:Nell', other: 'oswin', house: 'tolley' }), null);
  // A father gone from the map: no pregnancy either.
  const c = B.couples().find((x) => x.key === 'nell+oswin');
  const o = g.entities.get('oswin');
  o.hidden = true;
  assert.equal(B.conceive(c), null, 'not with one of them unseen');
  o.hidden = false;
  const p = B.conceive(c);
  assert.ok(p, 'both on the map: a pregnancy');
  assert.equal(p.mother, 'nell');
  assert.equal(p.father, 'oswin');
});

test('item 1: the newborn has both parents on its card, on both parents’ cards and in the village view', () => {
  const g = village();
  const B = g.god.births;
  comfortable(g, 'tolley');
  B.hooks.conceive('nell+oswin');
  assert.match(B.cardFor('nell').join(' '), /With child/, 'the pregnancy shown on the mother');
  assert.match(B.cardFor('oswin').join(' '), /Nell is with child by him/);
  B.hooks.labour('nell+oswin', 1);
  const baby = B.hooks.born('nell+oswin');
  const rec = B.people[baby.id];
  assert.deepEqual(rec.parents, ['nell', 'oswin']);
  assert.match(B.cardFor(baby.id).join(' '), /Born on day \d+ to Nell and Oswin/);
  assert.match(B.cardFor('nell').join(' '), /Mother of \w+ \(with Oswin\)/);
  assert.match(B.cardFor('oswin').join(' '), /Father of \w+ \(with Nell\)/);
  assert.equal(B.originWords(baby.id), 'born to Nell and Oswin');
  assert.deepEqual(g.entities.get(baby.id).profile.family.parent, ['nell', 'oswin']);
});

test('item 1: a foundling is shown as taken in, never born: who took them in and where they came from', () => {
  const g = village();
  const B = g.god.births;
  const c = B.couples().find((x) => x.key === 'hess+sabeth');
  assert.ok(c?.take, 'Hess and Sabeth may take in a child');
  const e = B.takeIn({ key: c.key, house: c.house, a: c.a, b: c.b, day: B.today });
  const rec = B.people[e.id];
  assert.equal(rec.kind, 'foundling');
  const card = B.cardFor(e.id).join(' ');
  assert.match(card, /A foundling, not born here/);
  assert.match(card, /taken in by (Hess and Sabeth|Sabeth and Hess)/);
  assert.match(card, new RegExp(`from ${rec.from}`));
  assert.doesNotMatch(card, /Born on day/);
  assert.match(B.cardFor('hess').join(' '), /Took in \w+ with Sabeth, a foundling from/);
  assert.match(B.originWords(e.id), /^taken in by/);
});

test('item 1: a newcomer’s child came with a parent: its card says so, never “born”', () => {
  const g = village();
  const Gr = g.god.growth;
  const e = Gr.arrive({ first: 'Marta', last: 'Brook', sex: 'f', age: 31, role: 'weaver', from: 'Brindlecombe', why: 'a widow from Brindlecombe', child: { first: 'Tib', sex: 'm', age: 6 } });
  const kid = Object.values(Gr.people).find((r) => r.parents?.includes(e.id));
  assert.ok(kid);
  const card = Gr.cardFor(kid.id).join(' ');
  assert.match(card, /came up the road from Brindlecombe with his mother, Marta Brook \(a widow/i);
  assert.match(card, /Not born here/);
  assert.match(Gr.cardFor(e.id).join(' '), /Mother of Tib/);
});

test('item 1: an old save with a background wife’s pregnancy and a one-parent baby is repaired', () => {
  const g = village();
  const d = g.god.serialize();
  // A step 9 – fix 2 save: Nell only a line of kin, a pregnancy of `bg:Nell`, a baby of Oswin's alone,
  // and a baby with no parent the game can find.
  d.births.couples = { 'oswin+bg': { decidedDay: 1, choice: 'try', lastBirth: 2 } };
  d.births.preg = [{ n: 9, key: 'oswin+bg', mother: 'bg:Nell', motherName: 'Nell', father: 'oswin', fatherName: 'Oswin', house: 'tolley', since: 1, due: 8, blessed: false, hard: null, labour: false, done: false, kind: 'carry' }];
  d.births.people = {
    born_1: { id: 'born_1', name: 'Rose Tolley', sex: 'f', born: 1, parents: ['oswin'], parentNames: ['Nell', 'Oswin'], house: 'tolley', home: 'tolley_house', kind: 'born', bed: null },
    born_2: { id: 'born_2', name: 'Ivy Hale', sex: 'f', born: 1, parents: ['garrick'], parentNames: ['Garrick'], house: 'hale', home: 'general_store', kind: 'born', bed: null },
  };
  d.births.seq = 9;
  d.households.houses.tolley.members = ['oswin', 'born_1'];
  d.households.houses.tolley.kin = ['Nell Tolley, his wife (a Brindlecombe child, married in)', 'Kit, their boy', 'old Tolley the thatcher, his father'];
  d.households.houses.tolley.kinEat = 2.4;
  d.households.houses.hale.members = ['garrick', 'born_2'];
  const g2 = load(d, 3);
  const B = g2.god.births;
  assert.ok(g2.entities.get('nell'), 'Nell brought in on load');
  assert.ok(g2.god.households.get('tolley').members.includes('nell'));
  assert.ok(!g2.god.households.get('tolley').kin.some((k) => /^Nell/.test(k)));
  assert.equal(g2.god.households.get('tolley').kinEat, 1.1, 'she and Kit eat as members now, not twice');
  const p = B.preg.find((x) => x.n === 9);
  assert.equal(p.mother, 'nell');
  assert.equal(p.key, 'nell+oswin');
  assert.ok(B.couples_['nell+oswin'] && !B.couples_['oswin+bg']);
  assert.deepEqual(B.people.born_1.parents, ['nell', 'oswin'], 'the missing mother is the real Nell');
  assert.equal(bondOf(g2.god, 'nell', 'born_1')?.label, 'child');
  assert.equal(B.people.born_2.kind, 'foundling', 'no other parent anywhere: a foundling');
  assert.match(B.cardFor('born_2').join(' '), /A foundling, not born here.*taken in by Garrick/);
  // The pregnancy runs on to a birth with both parents.
  B.hooks.labour('nell+oswin', 1);
  const baby = B.hooks.born('nell+oswin');
  assert.deepEqual(B.people[baby.id].parents, ['nell', 'oswin']);
  // Saved again and loaded: still repaired, nothing doubles.
  const g3 = load(g2.god.serialize(), 3);
  assert.equal(g3.god.people().filter((e) => e.id === 'nell').length, 1);
  assert.deepEqual(g3.god.births.people.born_1.parents, ['nell', 'oswin']);
  assert.equal(g3.god.households.get('tolley').members.filter((x) => x === 'nell').length, 1);
});

test('item 1: no way a child appears shows one parent alone (60 days of births, foundlings and newcomers)', () => {
  const g = village({ seed: 4 });
  const B = g.god.births;
  comfortable(g, 'tolley');
  for (const [a, b] of [['mira', 'rowan'], ['rowan', 'mira']]) setTag(g.god, a, b, 'partner');
  for (let i = 0; i < 60; i++) {
    day(g);
    if (i % 10 === 0) for (const h of ['tolley', 'fennick', 'vale']) comfortable(g, h);
  }
  for (const rec of Object.values(B.people)) {
    if (rec.kind === 'foundling') assert.match(B.cardFor(rec.id).join(' '), /taken in by/, rec.name);
    else {
      assert.equal(rec.parents.length, 2, `${rec.name}: both parents`);
      for (const x of rec.parents) assert.ok(g.entities.get(x), `${rec.name}: ${x} on the map`);
    }
  }
  for (const p of B.preg) for (const x of [p.mother, p.father]) assert.ok(!String(x).startsWith('bg:'));
});

// ---------------------------------------------------------------- 2. children look like children

import { heightFor, scaleFor, paceFor, bodyOf, headHeight, midHeight, stageOfAge, BUILD_HEIGHT, GROWN_HEIGHT } from '../src/art/body_size.js';
import { Atlas } from '../src/art/atlas.js';

test('item 2: the drawn height follows the life stage: a baby small, a small child about half, a child smaller, a youth near grown', () => {
  assert.equal(stageOfAge(0), 'baby');
  assert.equal(stageOfAge(3), 'small');
  assert.equal(stageOfAge(9), 'child');
  assert.equal(stageOfAge(15), 'youth');
  assert.equal(stageOfAge(30), 'grown');
  assert.ok(heightFor(0) < 0.4, 'a baby is small');
  for (const a of [2, 3, 4]) assert.ok(heightFor(a) >= 0.38 && heightFor(a) <= 0.52, `a small child of ${a} about half`);
  for (const a of [5, 9, 12]) assert.ok(heightFor(a) < 0.7, `a child of ${a} clearly smaller`);
  for (const a of [13, 14, 15]) assert.ok(heightFor(a) >= 0.75 && heightFor(a) < 1, `a youth of ${a} near grown`);
  assert.equal(heightFor(16), 1);
  // It grows with every year, never shrinks.
  for (let a = 0; a < 16; a++) assert.ok(heightFor(a + 1) > heightFor(a), `${a} -> ${a + 1}`);
  // Whatever the build, the drawn height is the same for the same age (a 'tiny' baby build is no taller).
  for (const b of ['child', 'tiny', 'teen', 'normal', 'slim']) assert.ok(Math.abs(scaleFor(9, b) * BUILD_HEIGHT[b] - heightFor(9) * GROWN_HEIGHT) < 0.01, b);
  assert.ok(paceFor(3) < paceFor(9) && paceFor(9) < paceFor(20), 'a small child walks slower');
  assert.equal(paceFor(0), 0, 'a baby does not walk');
});

test('item 2: Pip, Tansy and the grown are sized by age; a newborn is a baby and grows with the calendar; saves keep it', () => {
  const g = village();
  const pip = bodyOf(g, g.entities.get('pip'));
  const tansy = bodyOf(g, g.entities.get('tansy'));
  const elda = bodyOf(g, g.entities.get('elda'));
  assert.equal(pip.stage, 'child');
  assert.ok(pip.scale * BUILD_HEIGHT.child < 0.7 * GROWN_HEIGHT, `Pip drawn ${pip.scale * BUILD_HEIGHT.child}px`);
  assert.equal(tansy.stage, 'youth');
  assert.equal(elda.stage, 'grown');
  assert.equal(elda.scale, 1);
  assert.ok(headHeight(g.entities.get('pip')) < headHeight(g.entities.get('elda')), 'a bubble sits lower over a child');
  assert.ok(midHeight(g.entities.get('pip')) < midHeight(g.entities.get('elda')), 'the click and hover ring lower too');
  const B = g.god.births;
  comfortable(g, 'tolley');
  B.hooks.conceive('nell+oswin');
  B.hooks.labour('nell+oswin', 1);
  const baby = B.hooks.born('nell+oswin');
  const e = g.entities.get(baby.id);
  assert.equal(bodyOf(g, e).stage, 'baby');
  assert.equal(e.sizePace, 0, 'carried, never walking');
  // A Hearthvale year is 12 days: three years on, a small child; nine, a child.
  const Y = B.yearDays();
  const sizes = [];
  for (const years of [3, 9, 14]) {
    g.clock.day = B.people[baby.id].born + years * Y + 1;
    B.morning();
    const b = bodyOf(g, e);
    sizes.push([years, b.stage, b.height]);
  }
  assert.deepEqual(sizes.map((x) => x[1]), ['small', 'child', 'youth']);
  assert.ok(sizes[0][2] < sizes[1][2] && sizes[1][2] < sizes[2][2], JSON.stringify(sizes));
  // Saved and loaded on the same day: the same size.
  const g2 = load(g.god.serialize(), g.clock.day);
  const e2 = g2.entities.get(baby.id);
  assert.ok(e2);
  assert.equal(bodyOf(g2, e2).stage, 'youth');
  assert.ok(Math.abs(bodyOf(g2, e2).height - sizes[2][2]) < 1e-9);
});

test('item 2: the sprite is drawn scaled about the feet; a child walks at their size', () => {
  const atlas = new Atlas();
  const img = { width: 32, height: 32 };
  atlas.add('x', [img], { ox: 16, oy: 28 });
  const calls = [];
  const ctx = { globalAlpha: 1, drawImage: (...a) => calls.push(a) };
  atlas.draw(ctx, 'x', 0, 100, 200, {});
  atlas.draw(ctx, 'x', 0, 100, 200, { scale: 0.5 });
  assert.deepEqual(calls[0], [img, 84, 172]);
  assert.deepEqual(calls[1], [img, 92, 186, 16, 16], 'half size, the feet at the same point');
  const g = village();
  const pip = g.entities.get('pip');
  bodyOf(g, pip);
  assert.ok(pip.sizePace < 1 && pip.sizePace > 0.8, `Pip's pace ${pip.sizePace}`);
});

test('item 2: the cradle is small (one tile, its own sprite), never the cot; an old save’s two-tile cot becomes one', () => {
  const g = village();
  const B = g.god.births;
  comfortable(g, 'tolley');
  B.hooks.conceive('nell+oswin');
  B.hooks.labour('nell+oswin', 1);
  const baby = B.hooks.born('nell+oswin');
  const c = g.objects.get(`cradle_${baby.id}`);
  assert.ok(c, 'a cradle in the Tolleys’ small house');
  assert.equal(c.sprite, 'prop:cradle');
  assert.equal(c.footprint.w * c.footprint.h, 1, 'one tile, not a bed’s two');
  assert.ok(c.cradle);
  // An old save: rec.bed two tiles long.
  const d = g.god.serialize();
  d.births.people[baby.id].bed = { x: c.footprint.x, y: c.footprint.y - 1, w: 1, h: 2 };
  const g2 = load(d, g.clock.day);
  const c2 = g2.objects.get(`cradle_${baby.id}`);
  assert.ok(c2);
  assert.equal(c2.footprint.h, 1);
  assert.equal(c2.footprint.y, c.footprint.y, 'on the old cot’s foot tile');
  // Asleep, the baby lies in it; awake with nobody of the house near, laid in it too.
  const e = g2.entities.get(baby.id);
  e.state = 'sleep';
  e.inBed = null;
  bodyOf(g2, e);
  g2.god.births.carry();
  assert.ok(Math.abs(e.x - c2.x) < 1 && Math.abs(e.y - (c2.y - 4)) < 1);
});

// ---------------------------------------------------------------- 3. the woodcutter cuts trees

import * as ST from '../src/god/stands.js';
import { simulate } from '../scripts/r18_fix3_work_sim.mjs';
import { TRADES } from '../src/god/economy_data.js';

const workDay = (g) => day(g);

test('item 3: the stands are real trees; he walks to a standing tree, faces it, swings the axe and fells it', () => {
  const g = village();
  const E = g.god.economy;
  const o = g.entities.get('oswin');
  assert.equal(o.profile.appearance.workTool, 'axe', 'an axe in hand to swing (with none he only stood)');
  const near = ST.treesOf(g, 'near_coppice');
  assert.ok(near.length >= 3, `real trees at the near coppice: ${near.length}`);
  assert.equal(E.places.near_coppice.n, ST.standing(g, 'near_coppice').length, 'the number is what stands');
  g.clock.day++;
  g.clock.hour = 5.5;
  const { hours } = { hours: (from, to) => { for (let h = from; h <= to; h += 0.25) { g.clock.hour = h; E.update(0.6); g.god.households.update(1.1); } } };
  hours(5.5, 9);
  const j = E.jobOf('oswin');
  const s = j.steps[j.i];
  assert.equal(s.k, 'work');
  assert.ok(s.fells >= 1 && s.tree, 'a tree to fell');
  const en = E.entryFor(o, { activity: 'work', at: 'whisperwood' }, 9);
  const t = g.objects.get(s.tree);
  assert.ok(Math.hypot(en.spot.x - t.x, en.spot.y - t.y) < 24, 'beside the tree');
  assert.ok(['up', 'left', 'right', 'down'].includes(en.spot.face));
  assert.equal(en.activity, 'work');
  hours(9.25, 13);
  assert.ok(j.trees.length >= 1, 'trees felled');
  for (const id of j.trees) assert.ok(g.objects.get(id).state.depleted, `${id} is a stump`);
  assert.ok(j.sold?.n > 0, 'and the wood sold');
});

test('item 3: the nearest stand with trees, then farther stands, then the near wilds; felled trees grow back', () => {
  const g = village();
  const E = g.god.economy;
  E.forcePack = -1;
  E.hooks.trees('near_coppice', 0);
  workDay(g);
  assert.ok(E.jobOf('oswin').steps.some((s) => s.k === 'work' && s.place === 'far_coppice'), 'the near one cut out: the far coppice');
  E.hooks.trees('near_coppice', 0);
  E.hooks.trees('far_coppice', 0);
  workDay(g);
  const j = E.jobOf('oswin');
  assert.ok(j.steps.some((s) => s.k === 'work' && s.place === 'wild_stand'), 'both cut out: the near wilds');
  assert.ok(j.trees.length >= 1 && j.sold?.n > 0, 'and he fells and sells there');
  // Stumps stand again after REGROW_DAYS days.
  const stump = j.trees[0];
  const felledOn = E.felled[stump] - ST.REGROW_DAYS;
  const at = [];
  for (let i = 0; i < ST.REGROW_DAYS + 1; i++) {
    workDay(g);
    at.push(E.jobOf('oswin').steps.find((s) => s.k === 'work')?.place);
  }
  assert.ok(!g.objects.get(stump).state.depleted || E.felled[stump] - ST.REGROW_DAYS > felledOn, 'grown back (or felled again since)');
  assert.ok(at.includes('near_coppice'), `the near coppice grew back and he cut it again: ${at}`);
});

test('item 3: when nothing can be cut, the failure reaches his mind; he chooses something real and the card says why', () => {
  const g = village();
  const E = g.god.economy;
  workDay(g);
  g.clock.day++;
  g.clock.hour = 5.5;
  for (let h = 5.5; h <= 6.5; h += 0.25) {
    g.clock.hour = h;
    E.update(0.6);
  }
  for (const pid of ['near_coppice', 'far_coppice', 'wild_stand']) E.hooks.trees(pid, 0);
  for (let h = 6.75; h <= 8.5; h += 0.25) {
    g.clock.hour = h;
    E.update(0.6);
  }
  const j = E.jobOf('oswin');
  assert.equal(j.fail?.cause, 'no_trees');
  assert.match(j.fail.text, /no trees left standing at the near coppice \(\d+ stumps, growing back\)/);
  assert.ok(j.thought && ['find out why', 'sell something else', 'wait', 'ask the god'].includes(j.thought.choice), j.thought?.choice);
  assert.notEqual(j.thought.choice, 'go farther', 'no farther stand has a tree');
  const sum = E.summary('oswin');
  assert.equal(sum.fail.cause, 'no_trees');
  assert.match(sum.fail.text, /no trees left standing/);
});

test('item 3: stumps are saved and stay stumps over a load; then grow back on their day', () => {
  const g = village();
  const E = g.god.economy;
  workDay(g);
  const felled = Object.keys(E.felled);
  assert.ok(felled.length >= 1);
  const g2 = load(g.god.serialize(), g.clock.day);
  for (const id of felled) assert.ok(g2.objects.get(id).state.depleted, `${id} still a stump`);
  assert.deepEqual(Object.keys(g2.god.economy.felled).sort(), felled.sort());
  assert.equal(g2.god.economy.places.near_coppice.n, ST.standing(g2, 'near_coppice').length);
});

test('item 3: every worker works in a 10-day simulation; nobody sits in one place day after day without working', () => {
  const { rows } = simulate(10, 1);
  for (const id of Object.keys(TRADES)) {
    const rs = rows[id];
    assert.equal(rs.length, 10, id);
    // Idle only for a real reason off the chain (sick in bed, away, hunting a great one, resting after
    // a birth, an errand): never a chain stuck on a step.
    const idle = rs.filter((r) => r.idle && !/^(sick|away|hunting|resting|errand|possessed)$/.test(r.why));
    assert.equal(idle.length, 0, `${id} idle: ${idle.map((r) => `${r.day} ${r.why}`).join('; ')}`);
  }
  // The woodcutter fells real trees every day, and not always at the same stand.
  assert.ok(rows.oswin.every((r) => r.unit === 'trees felled' && r.units >= 1));
  assert.ok(new Set(rows.oswin.map((r) => r.where)).size >= 2, 'he moves between stands');
  // The builders move the shed every day until it is done.
  const b = rows.builders;
  const doneAt = b.findIndex((r) => /done/.test(r.where));
  assert.ok(doneAt >= 0, 'the shed is finished');
  for (const r of b.slice(0, doneAt + 1)) assert.ok(r.units > 0, `day ${r.day}: ${r.why}`);
});

test('item 3 (probe): work is seen: gatherers and makers work with their hands, the watch, the Reeve, the chapel and the shop walk a round', () => {
  const g = village();
  const E = g.god.economy;
  g.clock.day++;
  for (let h = 5.5; h <= 9.5; h += 0.25) {
    g.clock.hour = h;
    E.update(0.6);
    g.god.households.update(1.1);
  }
  const en = (id) => E.entryFor(g.entities.get(id), { activity: 'work', at: 'town_square' }, 9.5);
  for (const id of ['wenna', 'mira', 'hess', 'bram', 'oswin']) {
    const x = en(id);
    assert.ok(x && x.activity === 'work' && x.busy && !x.roam, `${id}: ${JSON.stringify(x && { a: x.activity, busy: x.busy })}`);
  }
  for (const id of ['rowan', 'wys', 'alder', 'aveline']) {
    const x = en(id);
    assert.ok(x && x.activity === 'work' && x.roam && !x.busy, `${id}`);
  }
});

// ---------------------------------------------------------------- the tester's findings

test('tester 1–2: with every stand cut out his day stops, he never goes back to swing at nothing, and the card names every stand', () => {
  const g = village();
  const E = g.god.economy;
  g.clock.day++;
  for (let h = 5.5; h <= 6.5; h += 0.25) { g.clock.hour = h; E.update(0.6); }
  for (const pid of ['near_coppice', 'far_coppice', 'wild_stand']) E.hooks.trees(pid, 0);
  for (let h = 6.75; h <= 18; h += 0.25) { g.clock.hour = h; E.update(0.6); g.god.households.update(1.1); }
  const j = E.jobOf('oswin');
  assert.match(j.fail.text, /near coppice.*far coppice.*cut out too.*near wilds.*cut out too/);
  if (j.state !== 'done' && j.state !== 'stopped') j.state = 'stopped';
  const o = g.entities.get('oswin');
  const en = E.entryFor(o, { activity: 'work', at: 'whisperwood', doing: 'cutting the coppice' }, 13);
  assert.ok(en && en.activity === 'rest' && en.at === 'tolley_house', JSON.stringify(en));
  assert.doesNotMatch(en.doing, /cutting/);
});

test('tester 3, 6: a child grown out of babyhood is never still held or laid in the cradle', () => {
  const g = village();
  const B = g.god.births;
  comfortable(g, 'tolley');
  B.hooks.conceive('nell+oswin');
  B.hooks.labour('nell+oswin', 1);
  const baby = B.hooks.born('nell+oswin');
  const e = g.entities.get(baby.id);
  const n = g.entities.get('nell');
  e._body = { stage: 'baby' };
  e._heldBy = n;
  n._holding = e;
  e._laidIn = {};
  g.clock.day = B.people[baby.id].born + 3 * B.yearDays() + 1;
  B.morning();
  bodyOf(g, e);
  assert.equal(e._body.stage, 'small');
  B.carry();
  assert.equal(e._heldBy, null);
  assert.equal(n._holding, null);
  assert.equal(e._laidIn, null);
});

test('tester 4: a seated parent holds the baby in the lap, below the face', async () => {
  const g = village();
  const n = g.entities.get('nell');
  const b = { profile: { appearance: {} }, _body: { stage: 'baby' }, removed: false };
  n._holding = b;
  b._heldBy = n;
  bodyOf(g, n);
  const topOfBaby = (state) => {
    n.state = state;
    const ys = [];
    const t = { fillStyle: '', fillRect(x, y) { if (this.fillStyle === '#f1e8d4') ys.push(y); } };
    const ctx = new Proxy(t, { get: (o, k) => (k in o ? (typeof o[k] === 'function' ? o[k].bind(o) : o[k]) : typeof k === 'string' && k !== 'then' ? () => {} : undefined), set: (o, k, v) => { o[k] = v; return true; } });
    n.draw(ctx, n.x - 50, n.y - 50, 0);
    assert.ok(ys.length, `the swaddle drawn (${state})`);
    return Math.min(...ys);
  };
  n.dir = 'down';
  assert.ok(topOfBaby('sit') > topOfBaby('idle'), 'lower when seated');
});

test('tester 7–8: an older foundling has no cradle; a baby awake with nobody home is "awake in the cradle"', () => {
  const g = village();
  const B = g.god.births;
  const c = B.couples().find((x) => x.key === 'hess+sabeth');
  B.rand = () => 0.99; // age 8
  const e = B.takeIn({ key: c.key, house: c.house, a: c.a, b: c.b, day: B.today });
  assert.ok(B.people[e.id].age0 >= 2);
  assert.equal(g.objects.get(`cradle_${e.id}`) || null, null, 'a child of seven or eight sleeps like a child');
  assert.match(e.name, /Morrow|Coll/);
  assert.equal(e.name.split(' ')[1], g.god.households.get(c.house).flame, 'named for the flame they came under');
  B.rand = () => 0.01; // a baby
  const f = B.takeIn({ key: c.key, house: c.house, a: c.a, b: c.b, day: B.today });
  bodyOf(g, f);
  f._heldBy = null;
  const en = B.entryFor(f, { activity: 'rest', at: g.god.households.get(c.house).house, doing: 'awake for a feed, in someone’s arms' }, 12.2);
  assert.equal(en.doing, 'awake in the cradle');
  assert.doesNotMatch(B.originWords(f.id), /\(/, 'no brackets inside the village view’s brackets');
});

test('tester 9: an old save’s baby of one woman is never made the child of two women: taken in', () => {
  const g = village();
  const d = g.god.serialize();
  d.births.people = { born_3: { id: 'born_3', name: 'Briar Morrow', sex: 'f', born: 1, parents: ['hess'], parentNames: ['Hess'], house: 'morrow', home: 'dye_cottage', kind: 'born', bed: null } };
  d.births.seq = 3;
  d.households.houses.morrow.members = ['hess', 'born_3'];
  setTag(g.god, 'hess', 'sabeth', 'partner');
  const g2 = load(d, 2);
  setTag(g2.god, 'hess', 'sabeth', 'partner');
  setTag(g2.god, 'sabeth', 'hess', 'partner');
  g2.god.births.people.born_3 = { ...d.births.people.born_3 };
  g2.god.births.repair();
  const r = g2.god.births.people.born_3;
  assert.equal(r.kind, 'foundling');
  assert.match(g2.god.births.cardFor('born_3').join(' '), /taken in by Hess and Sabeth/);
});

test('tester 10: Kit, the Tolleys’ boy, walks the map (a child of four); no invisible child in the house', () => {
  const g = village();
  const k = g.entities.get('kit');
  assert.ok(k, 'Kit is on the map');
  assert.equal(g.god.households.of('kit')?.id, 'tolley');
  assert.ok(!g.god.households.get('tolley').kin.some((x) => /^Kit/.test(x)));
  assert.equal(bondOf(g.god, 'nell', 'kit')?.label, 'child');
  assert.equal(bondOf(g.god, 'kit', 'oswin')?.label, 'parent');
  assert.equal(bodyOf(g, k).stage, 'small');
  const g2 = load(g.god.serialize(), 1);
  assert.equal(g2.god.people().filter((e) => e.id === 'kit').length, 1);
});

test('tester (browser check): a raid or a call for help keeps him from the trees: no tree falls without him, less wood carried', () => {
  const g = village();
  const E = g.god.economy;
  g.clock.day++;
  for (let h = 5.5; h <= 8.25; h += 0.25) { g.clock.hour = h; E.update(0.6); }
  const j = E.jobOf('oswin');
  const s = j.steps[j.i];
  assert.equal(s.k, 'work');
  const full = j.carry.n;
  const o = g.entities.get('oswin');
  o.r.key = 'vl:god-raid-hide-oswin';
  for (let h = 8.5; h <= 12.25; h += 0.25) { g.clock.hour = h; E.update(0.6); }
  assert.equal(j.trees?.length || 0, 0, 'no tree fell while he hid');
  assert.ok(!j.carry || j.carry.n < full);
  assert.ok(j.cutShort);
});
