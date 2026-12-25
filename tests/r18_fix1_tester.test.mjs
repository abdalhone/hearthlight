// Fix round 1, the tester's findings (reports/r18_fix1.md, "Tester findings"): each fixed with a test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, step as simStep } from '../scripts/stats_sim.mjs';
import { makeGame as makeVillage, step as villageStep } from './murder_world.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { God } from '../src/god/god.js';
import { strangerOnly } from '../src/god/stranger_only.js';
import { ODDS_AT, ALONE_AT, KILL_T } from '../src/god/hunts.js';
import { WOODCUTTER_ID } from '../src/god/woodcutter.js';

const T = 16;
const DT = 1 / 30;

function world({ hour = 12, level = 5 } = {}) {
  const g = makeGame({ hour });
  g.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => null } };
  const toasts = [];
  g.ui = { toast: (t) => toasts.push(t) };
  g.toasts = toasts;
  g.god = new God(g);
  g.god.begin({ loaded: false });
  g.god.levels.setLevel(level);
  g.god.pool = 5000;
  return g;
}

function person(g, id, { gifts = [['lightning', 100]], level = 1, x = 80 * T, y = 62 * T } = {}) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  const e = g.entities.get(id) || g.entities.add(new NPC(g, prof, { x, y }));
  e.x = x;
  e.y = y;
  e.state = 'idle';
  const f = g.god.faith.of(e.id);
  f.faith = 95;
  f.stance = 'follower';
  g.god.prowess.rec(e.id).level = level;
  g.god.prowess.apply(e);
  e.hp = e.maxHp;
  for (const [p, s] of gifts) assert.ok(g.god.give(e, p, s, { add: true }).ok, `${p} to ${id}`);
  return e;
}

function run(g, seconds) {
  for (let t = 0; t < seconds; t += DT) {
    simStep(g, DT);
    g.god.update(DT);
  }
}

function village() {
  const g = makeVillage({ hour: 10 });
  const toasts = [];
  const was = g.ui?.toast?.bind(g.ui);
  if (g.ui) g.ui.toast = (t, ...a) => (toasts.push(t), was?.(t, ...a));
  g.toasts = toasts;
  g.god = new God(g);
  g.god.begin({ loaded: false });
  return g;
}

test('tester 1: Lyra dies once in a great one\'s ground (no loop of deaths and grief), and keeps a villager\'s day', () => {
  const g = village();
  const L = g.companion;
  assert.ok(L, 'Lyra is in the vale');
  let deaths = 0;
  g.bus.on('god_hunt_dead', () => deaths++);
  L.hp = 0;
  L.downed = true;
  L.mode = 'downed';
  g.god.hunts.dieAlone(L, 'mother_of_slimes');
  for (let i = 0; i < 200; i++) {
    villageStep(g, 1 / 20);
    g.god.update(1 / 20);
    if (i % 40 === 0) g.god.hunts.dieAlone(L, 'mother_of_slimes'); // great.js would ask again
  }
  assert.equal(deaths, 1, 'one death');
  assert.equal(L.dead, true);
  assert.ok(g.murder.dead.lyra, 'the village buries her like anyone');
  assert.equal(g.toasts.filter((t) => /Lyra died fighting/.test(t)).length, 1);
  // No stranger for her to judge; no wandering the wilds as a companion.
  const g2 = village();
  const L2 = g2.companion;
  assert.equal(L2.mind?.autonomy?.recordDeed?.('abandoned_downed', {}), null, 'no "Lyra saw that"');
  assert.equal(L2.behavior.setDirective({ type: 'explore', location: 'whisperwood' }).ok, false, 'she does not go exploring');
  assert.ok(!['explore', 'patrol', 'guard'].includes(L2.behavior.directive?.type));
});

test('tester 2: a save keeps the great ones\' wounds and a raid in progress', () => {
  const g = world();
  const b = g.bosses.get('iron_shepherd');
  b.hp = 5000;
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  assert.equal(d.great.bosses.iron_shepherd.hp, 5000);
  const g2 = world();
  g2.god.deserialize(d);
  g2.god.great.install();
  assert.equal(g2.bosses.get('iron_shepherd').hp, 5000, 'the wound is still there after a load');
  b.hp = b.maxHp; // the sim's world is shared between games
  // A raid on when saved comes on again after the load.
  const g3 = world({ hour: 23 });
  assert.ok(g3.god.raids.warnGreat('varek', { n: 4 }).ok);
  const d3 = JSON.parse(JSON.stringify(g3.god.serialize()));
  assert.deepEqual(d3.raids.on, { land: 'varek', n: 4 });
  const g4 = world({ hour: 23 });
  g4.god.deserialize(d3);
  run(g4, 0.2);
  assert.ok(g4.god.raids.great && g4.god.raids.great.phase !== 'over', 'the raid goes on');
  assert.equal(g4.god.raids.great.n, 4);
});

function forget(g, e) {
  g.entities.byId.delete(e.id);
  g.entities.list = g.entities.list.filter((x) => x !== e);
}

test('tester 2: the woodcutter made after a load stays dead if he died, and keeps his level', () => {
  const g = village();
  const E = g.god.economy;
  let oswin = g.entities.get(WOODCUTTER_ID);
  assert.ok(oswin, 'Oswin walks in the god game');
  g.god.prowess.rec(oswin.id).level = 30;
  g.god.prowess.apply(oswin);
  const big = oswin.maxHp;
  assert.ok(big > 200);
  // As after a load: the entity is made again (the save does not hold him) while his record stays.
  forget(g, oswin);
  E.ensure();
  oswin = g.entities.get(WOODCUTTER_ID);
  assert.ok(oswin && !oswin.removed);
  assert.equal(oswin.maxHp, big, 'his level is in his body again');
  // Dead before the save: dead after it.
  g.murder.die(oswin, { cause: 'boss:mother_of_slimes', silent: false, unmarked: false });
  forget(g, oswin);
  E.ensure();
  const again = g.entities.get(WOODCUTTER_ID);
  assert.ok(!again || again.dead, 'he does not rise from the dead');
});

test('tester 3: the raid warning wakes everyone and keeps them up; who stands and who runs is said', () => {
  const g = world({ hour: 23 });
  const sq = g.locations.get('town_square').center;
  const rowan = person(g, 'rowan', { level: 6, x: sq.x + 10, y: sq.y });
  const elda = g.entities.get('elda') || g.entities.add(new NPC(g, NPC_PROFILES.find((p) => p.id === 'elda'), { x: sq.x - 30, y: sq.y }));
  elda.x = sq.x - 30;
  elda.y = sq.y;
  for (const e of [rowan, elda]) e.state = 'sleep';
  g.god.raids.warnGreat('varek', { n: 3 });
  assert.notEqual(elda.state, 'sleep', 'one with no gift wakes too');
  assert.equal(g.god.raids.sides.elda.side, 'hide');
  const entry = g.god.raids.entryFor(elda, null, 23.5);
  assert.equal(entry.activity, 'rest', 'awake indoors, not abed');
  assert.ok(g.toasts.some((t) => /stands to meet the raid/.test(t)), g.toasts.join(' | '));
});

test('tester 4: no stranger-era notices in the god game (birthdays, searches, cries, "Lyra saw that")', () => {
  const g = { god: { active: true, living: null } };
  for (const [text, kind, key] of [
    ['Tilly\'s birthday today: 18.', 'info', 'birthday:tilly'],
    ['Left her lying hurt: “Walked away while I lay knocked out.”', 'warn', 'deed:abandoned_downed'],
    ['The watch is searching for Hess.', 'warn', 'search:hess'],
    ['Word goes round Hearthvale: Hess is missing.', 'warn', 'missing:hess'],
    ['Hess has turned up safe.', 'good', 'found:hess'],
    ['A muffled cry for help, from Whisperwood.', 'warn', ''],
    ['Someone is shouting for help, over by Whisperwood!', 'warn', ''],
  ]) assert.equal(strangerOnly(g, text, kind, key ? { key } : {}), true, text);
  assert.equal(strangerOnly(g, 'Rowan stands to meet the raid.', 'good', { key: 'god_raid_sides' }), false, 'the god\'s own news shows');
});

test('tester 5: a child in a great one\'s ground runs out of it', () => {
  const g = world();
  const z = g.god.great.zoneOf('mother_of_slimes');
  const prof = NPC_PROFILES.find((p) => p.id === 'pip');
  const pip = g.entities.get('pip') || g.entities.add(new NPC(g, prof, { x: z.x, y: z.y }));
  pip.x = z.x + 20;
  pip.y = z.y;
  pip.state = 'idle';
  pip.mode = 'routine';
  g.god.great.update(0.3);
  assert.equal(pip.mode, 'flee', 'she runs');
  assert.equal(pip.fleeFrom, g.bosses.get('mother_of_slimes'));
});

test('danger sense matches the fights (§59.5): the author\'s three go against Varek; the unready do not; the seasoned do', () => {
  // Half lightning, half fire, and a healer with a little ward (the author's own team, level 1).
  const g = world();
  const trio = [person(g, 'bram', { gifts: [['lightning', 50]], level: 1 }), person(g, 'tobias', { gifts: [['fire', 50]], level: 1, x: 81 * T }), person(g, 'mira', { gifts: [['healing', 25], ['ward', 10]], level: 1, x: 82 * T })];
  assert.ok(g.god.hunts.groupOdds(trio, 'varek', { counts: false, touches: 0 }).odds >= ODDS_AT, 'they beat him 3 times of 3 in the real fight');
  assert.ok(g.god.hunts.groupOdds(trio, 'iron_shepherd', { counts: false, touches: 0 }).odds < ODDS_AT, 'and lost to the Iron Shepherd 3 of 3');
  // Alone, without the god's hand: nobody of level 1 goes, whatever they carry.
  for (const id of Object.keys(KILL_T)) assert.ok(g.god.hunts.soloOdds(trio[0], id, { counts: false, touches: 0 }).odds < ALONE_AT, `alone against ${id}`);
  // Those without a gift never count themselves able.
  const g1 = world();
  const plain = ['rowan', 'hess', 'wys'].map((id, i) => person(g1, id, { gifts: [], level: 3, x: (80 + i) * T }));
  assert.equal(g1.god.hunts.groupOdds(plain, 'varek').odds, 0);
  // Four with whole gifts at level 8 may go against Varek, the Mother and Greyjaw.
  const g2 = world();
  const four = [
    person(g2, 'rowan', { gifts: [['lightning', 100], ['ward', 100]], level: 8 }),
    person(g2, 'wys', { gifts: [['fire', 100], ['strength', 100]], level: 8, x: 81 * T }),
    person(g2, 'bram', { gifts: [['strength', 100], ['lightning', 100]], level: 8, x: 82 * T }),
    person(g2, 'mira', { gifts: [['healing', 100], ['ward', 100]], level: 8, x: 83 * T }),
  ];
  for (const id of ['varek', 'greyjaw', 'mother_of_slimes', 'lakes_hum', 'bone_warden']) assert.ok(g2.god.hunts.groupOdds(four, id).odds >= ODDS_AT, `the strong four may go against ${id}`);
  // A seasoned fighter (level 45, three gifts) may go alone against the Mother.
  const g3 = world();
  const vet = person(g3, 'rowan', { gifts: [['lightning', 100], ['strength', 100], ['healing', 100]], level: 45 });
  assert.ok(g3.god.hunts.soloOdds(vet, 'mother_of_slimes').odds >= ALONE_AT);
});

test('tester 7: someone striking a great one from just outside its ground is not "shut out" of the fight', () => {
  const g = world();
  const rowan = person(g, 'rowan', { gifts: [['lightning', 100], ['healing', 100]], level: 20 });
  const H = g.god.hunts;
  H.findCompanion = (h) => ((h.odds = 2), null);
  const r = H.send(rowan, 'mother_of_slimes', 'card');
  const h = r.hunt;
  const b = g.bosses.get('mother_of_slimes');
  const z = g.god.great.zoneOf('mother_of_slimes');
  h.phase = 'fight';
  h.done = false;
  h.outcome = null;
  // It fights at the edge of its ground; he strikes it from just beyond the edge.
  for (let t = 0; t < 40; t += 0.5) {
    b.x = z.x + z.r * 0.9;
    b.y = z.y;
    rowan.x = z.x + z.r + 40;
    rowan.y = z.y;
    rowan.hp = rowan.maxHp;
    (b.struckAt = b.struckAt || {})[rowan.id] = g.clock.t;
    g.clock.t += 0.5;
    H.fightTick(h);
  }
  assert.ok(!h.log.some((l) => /no way onto/.test(l.text)), h.log.map((l) => l.text).join(' | '));
  assert.ok(!h.fled.includes(rowan.id));
});

test('tester 7-9: messages say what is true (no speaking to a great one, Varek yields, sentence case)', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  assert.doesNotMatch(read('god/hunts.js'), /You can speak to/);
  assert.doesNotMatch(read('god/view4.js'), /Waiting in its place/);
  assert.match(read('god/drops.js'), /where he yielded/);
  assert.match(read('god/households.js'), /cap\(names\.join/);
  assert.doesNotMatch(read('god/prowess.js'), /split\(' '\)\[0\]/, 'names, not titles ("Captain")');
});

test('tester 10: the Lake\'s Hum lies inside its own ground and moves under its veil', () => {
  const g = world();
  const b = g.bosses.get('lakes_hum');
  const z = g.god.great.zoneOf('lakes_hum');
  assert.ok(Math.hypot(b.x - z.x, b.y - z.y) <= z.r, 'inside its ground');
  const was = { x: b.x, y: b.y };
  b.mode = 'idle';
  b.roamMem = { wait: 0 };
  let moved = 0;
  for (let i = 0; i < 300; i++) {
    g.god.great.roam(b, DT);
    b.x += (b.vx || b.moveIntent?.x || 0) * DT;
    moved = Math.max(moved, Math.hypot(b.x - was.x, b.y - was.y));
  }
  assert.ok(b.roamMem.to || moved > 0, 'it picks somewhere to go');
});

test('tester 9: taking a body that held one great one says so (not "eight"); the HUD shows their level', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  assert.doesNotMatch(read('god/view6.js'), /a body that has held eight great ones\.'/);
  assert.match(read('ui/hud.js'), /g\.god\?\.living && p\.wearing/);
  assert.doesNotMatch(read('god/possession.js'), /bench in the chandlery/);
  const g = world();
  const garrick = person(g, 'garrick', { level: 30 });
  g.god.hunts.grantKills(garrick, ['varek']);
  const lines = g.god.possession.endingLines(garrick).join(' ');
  assert.match(lines, /A great one fell to these hands/);
  assert.doesNotMatch(lines, /Eight great ones/);
});

test('tester 11: followers called to the stones re-read their day at once (not back to bed); the yield is told before a death', async () => {
  const g = world({ hour: 2 });
  const s = g.god.shrine;
  const hess = person(g, 'hess', { level: 3, x: s.x + 30, y: s.y + 30 });
  hess.state = 'sleep';
  hess.r = hess.r || {};
  hess.r.key = 'sleep-key';
  const out = g.god.betrayal.callDefenders();
  assert.ok(out.includes('hess'));
  assert.equal(hess.r.key, null, 'their routine is read again');
  assert.equal(g.god.betrayal.defendEntry(hess).doing, 'standing at the stones for you');
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/god/betrayal.js', import.meta.url), 'utf8');
  const fail = src.slice(src.indexOf('  fail(p, e, why) {'), src.indexOf('  end(p, outcome) {'));
  assert.ok(fail.indexOf('was beaten back from the stones and yielded') < fail.indexOf('struck ${name} down at the stones'), 'yielded, then struck down');
});

test('tester 12: a thought from the offline mind says why', async () => {
  const { whoAnswered } = await import('../src/god/ask.js');
  const g = world();
  const rowan = person(g, 'rowan');
  const quick = g.god.minds.think(rowan, { kind: 'sign', offline: { thought: 'Huh.', say: '' } });
  assert.match(whoAnswered(quick), /^Offline rules · a passing thought/);
  const asked = g.god.minds.think(rowan, { kind: 'sign', offline: { thought: 'Huh.', say: '' }, prompt: 'Something happened.' });
  assert.match(whoAnswered(asked), /^Offline rules · Offline mind: no Claude here/);
});

test('tester 14: raid chat lines do not repeat in a raid; gossip never says "Me says"; plain words in miracle blurbs; news said once', async () => {
  const { RaidChat, OFFLINE } = await import('../src/god/raid_chat.js');
  const g = world({ hour: 23 });
  const rc = new RaidChat(g.god);
  const seen = new Set();
  for (let i = 0; i < OFFLINE.defender.kind.length; i++) seen.add(rc.offlineLine({ role: 'defender' }, { kind: 1 }, 'heart'));
  assert.equal(seen.size, OFFLINE.defender.kind.length, 'every line before any again');
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  assert.match(read('god/chatter.js'), /replace\(\/\^me says\\b\/i, 'I say'\)/, 'their own news in their own mouth');
  assert.match(read('god/miracles.js'), /chain: 'that leaps from one to the next'/);
  const E = g.god.economy;
  const n = E.events.length;
  E.onRaid({ land: 'varek' });
  E.onRaid({ land: 'varek' });
  assert.equal(E.events.length, n + 1, 'the raid line once');
  assert.doesNotMatch(read('god/betrayal.js'), /I want \$\{bs\.want\.replace\(\/\^To \//);
  assert.doesNotMatch(read('styles/god.css'), /\.god-card-sub \{[^}]*capitalize/, 'job lines in sentence case');
});

test('tester 15: a hurt with no source does not throw', () => {
  const g = world();
  const rowan = person(g, 'rowan');
  assert.doesNotThrow(() => rowan.onHurt(null));
});

test('check finding: a betrayer on the way to the stones (or someone on a hunt) takes no side in a raid', () => {
  const g = world({ hour: 2 });
  const sq = g.locations.get('town_square').center;
  const rowan = person(g, 'rowan', { level: 6, x: sq.x, y: sq.y });
  g.god.faith.of('rowan').faith = 40;
  g.god.betrayal.force(rowan, 'moving');
  g.god.raids.warnGreat('varek', { n: 3 });
  assert.equal(g.god.raids.sides.rowan, undefined, 'his night is the stones');
});

test('screenshot finding: someone keeping indoors who then joins a hunt goes on the hunt; the hiding are not "standing" in the raid chat', async () => {
  const g = world({ hour: 23 });
  const sq = g.locations.get('town_square').center;
  const elda = g.entities.get('elda') || g.entities.add(new NPC(g, NPC_PROFILES.find((p) => p.id === 'elda'), { x: sq.x, y: sq.y }));
  elda.x = sq.x;
  elda.y = sq.y + 20;
  g.god.raids.warnGreat('varek', { n: 3 });
  assert.equal(g.god.raids.sides.elda.side, 'hide');
  assert.equal(g.god.raids.entryFor(elda, null, 23).activity, 'rest');
  g.god.hunts.huntOf = (e) => (e === elda ? { n: 1 } : null);
  assert.equal(g.god.raids.entryFor(elda, null, 23), null, 'the hunt comes first');
  delete g.god.hunts.huntOf;
  g.god.raids.startGreat();
  const m = g.god.raidChat.members().find((x) => x.id === 'elda');
  assert.ok(!m || m.role === 'hiding');
});

test('screenshot finding: joining a hunt re-reads their day at once', () => {
  const g = world();
  const H = g.god.hunts;
  H.findCompanion = (h) => ((h.odds = 2), null);
  const a = person(g, 'rowan', { level: 10 });
  const b = person(g, 'hess', { level: 10, x: 82 * T });
  const first = H.send(a, 'mother_of_slimes', 'card');
  b.r = b.r || {};
  b.r.key = 'indoors';
  H.rand = () => 0;
  const r = H.send(b, 'mother_of_slimes', 'card');
  assert.equal(r.hunt, first.hunt);
  assert.equal(b.r.key, null);
});
