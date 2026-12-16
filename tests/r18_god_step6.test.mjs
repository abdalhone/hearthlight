// The god game, step 6 (DESIGN §48): taking a body. "Take this body" only on a full vessel;
// success only with full belief and nothing warding them (each refusal cause on its own); the
// ending at dawn, then living in the body with the stranger's controls (their look, health,
// weapon, the god's gift at full strength; the god's view and powers gone) and saves; their kin
// and friends noticing over days; cast out: the power ripped back, the betrayer's move (straight
// to the stones, or rousing the village first), sending followers against a person, both
// outcomes; never a child; saves from steps 1-5; offline and a stand-in Claude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { God } from '../src/god/god.js';
import { GOD_RUMORS } from '../src/god/gossip.js';
import { FULL_FAITH, SHARP_WARD, BLESSING, NOTICE_LINES, stageOf } from '../src/god/possession.js';
import { godEye, focusOf } from '../src/god/focus.js';
import { COMPANION_ID, DAY_SECONDS } from '../src/core/constants.js';
import { buildSayTask } from '../src/ai/social/village_prompt.js';
import { readFileSync } from 'node:fs';
import { BOSS_IDS } from '../src/bosses/defs.js';

const T = 16;
const EIGHT = BOSS_IDS.slice();

function world({ hour = 12, level = 5, provider = null } = {}) {
  const g = makeGame({ hour });
  g.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow(e) {
    this.target = e;
  }, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => provider } };
  const toasts = [];
  g.ui = { toast: (t) => toasts.push(t) };
  g.toasts = toasts;
  const list = [];
  g.village = { rumors: { list }, addRumor: (kind, o) => {
    const r = { id: `r${list.length + 1}`, kind, victim: o.victim, heardBy: [...new Set([...(o.witnesses || []), o.victim].filter(Boolean))], valence: GOD_RUMORS[kind]?.valence ?? 0 };
    list.push(r);
    return r;
  } };
  g.clock.skipTo = function (h) {
    if (h <= this.hour) this.day++;
    this.hour = h;
  };
  g.god = new God(g);
  g.god.begin({ loaded: false });
  g.god.levels.setLevel(level);
  g.god.pool = 400;
  return g;
}

function person(g, id, { share = 0, power = 'lightning', faith = 95, stance = 'follower', fear = 0, x, y, kills = [] } = {}) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  const s = g.god.shrine;
  const e = g.entities.add(new NPC(g, prof, { x: x ?? 80 * T, y: y ?? 62 * T }));
  e.state = 'idle';
  const f = g.god.faith.of(e.id);
  if (share) {
    const r = g.god.give(e, power, share);
    assert.ok(r.ok, `gift to ${id}: ${r.reason}`);
  }
  f.faith = faith;
  f.stance = stance;
  f.fear = fear;
  if (kills.length) {
    g.god.hunts.grantKills(e, kills); // fix round 1: the vessel and the levels the kills brought
  }
  void s;
  return e;
}

const vessel = (g, id, o = {}) => person(g, id, { share: 50, kills: EIGHT, ...o });
function tick(g, seconds, dt = 0.5) {
  for (let t = 0; t < seconds; t += dt) {
    g.clock.t += dt;
    g.god.update(dt);
  }
}
function stub(answer) {
  const calls = [];
  return { calls, complete: async (req) => {
    calls.push(req);
    return typeof answer === 'function' ? answer(req) : answer;
  } };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

// ---------------------------------------------------------------- when you can try

test('take this body: any follower (fix round 1: a risk below a full vessel), never a child, never the dead', () => {
  const g = world();
  const P = g.god.possession;
  const seven = person(g, 'hess', { share: 50, kills: EIGHT.slice(0, 7) });
  assert.equal(P.canTake(seven).ok, true, 'fix round 1 (item 18): seven of eight may be tried'); assert.ok(P.riskOf(seven).risk > 0, 'with a risk');
  const full = vessel(g, 'rowan');
  assert.equal(g.god.hunts.vesselOf('rowan').vessel, 100);
  assert.deepEqual(P.canTake(full), { ok: true });
  // A child, even one a save says holds eight great ones.
  const pip = g.entities.add(new NPC(g, NPC_PROFILES.find((p) => p.id === 'pip'), { x: 80 * T, y: 62 * T }));
  g.god.hunts.vessels.set('pip', { kills: EIGHT.slice(), souls: [] });
  assert.equal(P.canTake(pip).reason, 'child');
  assert.equal(P.attempt(pip).ok, false);
  full.dead = true;
  assert.equal(P.canTake(full).reason, 'dead');
});

test('the card shows what a full vessel means and the HUD line names them; never the faith number in the step 6 view', () => {
  const src = readFileSync(new URL('../src/god/view6.js', import.meta.url), 'utf8');
  assert.match(src, /A full vessel: their body could hold all of you/);
  assert.match(src, /Full vessel: \$\{full\.map\(shortName\)\.join\(', '\)\} \(could hold you\)/);
  assert.doesNotMatch(src, /faith\.of\(|\.faith\b\s*\)/, 'the view never prints a faith number');
});

// ---------------------------------------------------------------- the rules

test('success needs full belief and no ward: a devoted follower with nothing at the neck', () => {
  const g = world();
  const e = vessel(g, 'rowan', { faith: FULL_FAITH });
  assert.deepEqual(g.god.possession.judge(e), { ok: true, causes: [] });
});

test('each refusal cause on its own: not a follower, faith not whole, fear, doubt from the warnings, a plan, a ward', () => {
  const cause = (setup) => {
    const g = world();
    const e = vessel(g, 'rowan');
    setup(g, e);
    return g.god.possession.judge(e).causes;
  };
  assert.deepEqual(cause((g) => (g.god.faith.of('rowan').stance = 'believer')), ['stance']);
  assert.deepEqual(cause((g) => (g.god.faith.of('rowan').faith = FULL_FAITH - 1)), ['faith']);
  assert.deepEqual(cause((g) => (g.god.faith.of('rowan').fear = 30)), ['fear', 'ward'].filter((c) => c === 'fear'));
  // Doubt: knowing a warning and fearing the god a little.
  assert.deepEqual(cause((g) => {
    g.god.warnings.people.rowan = { taken_grave: 'heard' };
    g.god.faith.of('rowan').fear = 12;
  }), ['doubt']);
  // Knowing a warning without fear is no doubt.
  assert.deepEqual(cause((g) => (g.god.warnings.people.rowan = { taken_grave: 'heard' })), []);
  // A plan against the god (step 5), whose ward (iron and salt) also wards them.
  assert.deepEqual(cause((g, e) => g.god.betrayal.force(e, 'brooding')), ['plot']);
  assert.deepEqual(cause((g, e) => g.god.betrayal.force(e, 'armed')), ['plot', 'ward']);
});

test('wards: a sharp follower\'s own charm, Mother Aveline\'s blessing (three days), the betrayer\'s iron and salt; all shown as Carries', () => {
  const g = world();
  const P = g.god.possession;
  // Elda is curious (0.6): once she knows a warning she sews a charm into her hem.
  const elda = vessel(g, 'elda');
  assert.deepEqual(P.wardsOf(elda), []);
  g.god.warnings.people.elda = { priest_notes: 'heard' };
  assert.deepEqual(P.wardsOf(elda), [SHARP_WARD]);
  assert.ok(P.judge(elda).causes.includes('ward'));
  // Aveline, knowing what the stones are, blesses those she trusts each morning.
  const av = person(g, 'aveline', { faith: 10, stance: 'curious' });
  const bram = vessel(g, 'bram');
  g.god.warnings.people.aveline = { priest_notes: 'found' };
  g.clock.hour = 8;
  g.clock.day = 2;
  tick(g, 1);
  assert.deepEqual(P.wardsOf(bram), [BLESSING]);
  assert.ok(P.isBlessed('aveline'));
  g.clock.day = 2 + 3;
  assert.deepEqual(P.wardsOf(bram), [], 'a blessing lasts three days');
  void av;
  const view = readFileSync(new URL('../src/god/view.js', import.meta.url), 'utf8');
  assert.match(view, /possession\?\.wardsOf\?\.\(e\)/);
});

// ---------------------------------------------------------------- success, the ending, the body

test('the attempt: the world holds while the god pours; their last thought (offline); the game decides; the dawn', () => {
  const g = world();
  const e = vessel(g, 'rowan');
  const P = g.god.possession;
  const r = P.attempt(e);
  assert.ok(r.ok && r.verdict.ok);
  assert.equal(g.god.paused, true);
  assert.equal(g.god.thoughts.get('rowan').kind, 'taken');
  assert.equal(P.canTake(e).reason, 'pouring');
  assert.equal(P.resolve(), 'taken');
  assert.equal(P.taken.id, 'rowan');
  assert.equal(P.taken.worn, false);
  assert.equal(g.god.living, null, 'not yet living: the dawn first');
  const text = P.taken.ending.join(' ');
  assert.match(text, /Dawn over Hearthvale/);
  assert.match(text, /Rowan opens his eyes/);
  assert.match(text, /Eight great ones/);
  assert.match(text, /You are Rowan now\./);
});

test('the ending reads what happened: kin, Lyra (who knows nothing), the faithful, a kin who knows the warnings', () => {
  const g = world();
  const tilly = person(g, 'tilly', { faith: 70 });
  const bram = vessel(g, 'bram');
  const L = g.lyra || g.entities.get(COMPANION_ID);
  void L;
  g.god.warnings.people.tilly = { taken_grave: 'heard' };
  // Tilly is Bram's kin? If not, use any follower: the ending's kin line follows the bond.
  const kin = g.god.hunts.kinOf(bram);
  g.god.possession.attempt(bram);
  g.god.possession.resolve();
  const text = g.god.possession.taken.ending.join(' ');
  if (kin.has('tilly')) assert.match(text, /Tilly/);
  assert.match(text, /of your faithful will climb to the stones|Nobody will climb/);
  void tilly;
});

test('live as them: the stranger\'s body in their skin, their health and weapon, the gift at full strength; the god\'s eye gone', () => {
  const g = world({ hour: 14 });
  const e = vessel(g, 'rowan');
  const P = g.god.possession;
  P.attempt(e);
  P.resolve();
  assert.equal(godEye(g), true);
  assert.ok(P.live());
  const p = g.player;
  assert.equal(g.god.living.id, 'rowan');
  assert.equal(godEye(g), false, 'the god\'s eye is closed');
  assert.equal(focusOf(g), p, 'the world is watched from the body');
  assert.equal(p.presence, false);
  assert.equal(p.hidden, false);
  assert.equal(p.name, e.name);
  assert.equal(p.spriteKey, e.spriteKey);
  assert.equal(p.faction, 'player');
  assert.ok(p.maxHp >= e.maxHp - 1 && p.maxHp > 150, `their health with the levels the great ones brought (${p.maxHp})`);
  assert.ok(p.atk > e.atk - 5, 'their might and the watch\'s spear');
  assert.match(P.taken.weapon, /spear/);
  // Lightning, at full strength, in the first weave slot.
  assert.equal(g.magic.slots[0].shape, 'bolt');
  assert.deepEqual(g.magic.slots[0].essences, ['storm']);
  assert.equal(p.magicPower, 3);
  // The worn one is hidden, silent, never solid, and goes where the body goes.
  assert.equal(e.hidden, true);
  assert.equal(e.solid, false);
  p.x += 40;
  e.update(0.1);
  assert.equal(e.x, p.x);
  // Dawn, at their home.
  assert.equal(g.clock.hour, 6);
  // The god's powers are gone.
  assert.equal(g.god.canEmpower(person(g, 'bram')).reason, 'living');
  assert.equal(g.god.possession.canTake(e).reason, 'taken');
  // The god's own systems are quiet: no prayers, no pilgrims while living.
  const prayers = g.god.prayers.length;
  tick(g, 3);
  assert.equal(g.god.prayers.length, prayers);
});

test('body gifts in the body at full strength: speed, strength, healing through the stat pipeline', () => {
  for (const [power, stat, check] of [['speed', 'speed', (v, b) => v > b * 1.7], ['healing', 'hpRegen', (v) => v >= 6], ['strength', 'dmgDealt', (v) => v >= 3]]) {
    const g = world();
    const e = vessel(g, 'rowan', { power });
    g.god.possession.attempt(e);
    g.god.possession.resolve();
    g.god.possession.live();
    const v = g.stats.get(g.player, stat);
    assert.ok(check(v, g.god.possession.taken.base.speed), `${power}: ${stat} ${v}`);
  }
});

test('saves: a game saved in the body loads in the body (and the dawn before Live loads as the dawn)', () => {
  const g = world();
  const e = vessel(g, 'rowan');
  g.god.possession.attempt(e);
  g.god.possession.resolve();
  const atDawn = JSON.parse(JSON.stringify(g.god.serialize()));
  g.god.possession.live();
  g.player.x += 64;
  g.player.hp = 100;
  g.god.possession.notice.tilly = { n: 55, stage: 'wary', day: 1, met: 0 };
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  // Load into a new world.
  const g2 = world();
  vessel(g2, 'rowan');
  person(g2, 'tilly', { faith: 50, stance: 'believer' });
  g2.god.deserialize(d);
  g2.god.begin({ loaded: true });
  assert.equal(g2.god.living.id, 'rowan');
  assert.equal(g2.player.presence, false);
  assert.equal(g2.player.name, e.name);
  assert.equal(Math.round(g2.player.x), Math.round(g.player.x));
  assert.equal(g2.player.hp, 100);
  assert.equal(g2.god.possession.notice.tilly.stage, 'wary');
  // Saved and loaded again: nothing grows.
  const max = g2.player.maxHp;
  const g3 = world();
  vessel(g3, 'rowan');
  g3.god.deserialize(JSON.parse(JSON.stringify(g2.god.serialize())));
  g3.god.begin({ loaded: true });
  assert.equal(g3.player.maxHp, max);
  // At the dawn, before Live: taken but not worn.
  const g4 = world();
  vessel(g4, 'rowan');
  g4.god.deserialize(atDawn);
  g4.god.begin({ loaded: true });
  assert.equal(g4.god.possession.taken.id, 'rowan');
  assert.equal(g4.god.living, null);
  assert.ok(g4.player.presence);
});

test('an attempt saved mid-pour is decided as it was on load', () => {
  const g = world();
  const e = vessel(g, 'rowan', { faith: 50 });
  g.god.possession.attempt(e);
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world();
  vessel(g2, 'rowan', { faith: 50 });
  g2.god.deserialize(d);
  g2.god.begin({ loaded: true });
  assert.equal(g2.god.possession.attempting, null);
  assert.equal(g2.god.possession.castOuts[0]?.id, 'rowan');
  assert.equal(g2.god.giftOf('rowan'), null);
});

// ---------------------------------------------------------------- noticing

test('family and friends notice over the days; the warnings point at the person; Claude is never needed', () => {
  const g = world();
  const e = vessel(g, 'rowan');
  const mira = person(g, 'mira', { faith: 40, stance: 'believer' }); // Rowan trusts Mira and she him
  const wys = person(g, 'wys', { faith: 40, stance: 'believer' }); // Rowan trusts Wys
  const pip = g.entities.add(new NPC(g, NPC_PROFILES.find((p) => p.id === 'pip'), { x: 80 * T, y: 62 * T }));
  g.god.warnings.people.wys = { taken_grave: 'heard', marked_bones: 'found' };
  const P = g.god.possession;
  P.attempt(e);
  P.resolve();
  P.live();
  const who = P.noticers();
  assert.ok(who.has('mira') && who.has('wys'));
  assert.ok(!who.has('pip'), 'never a child');
  // Mornings: each day they notice more; Wys, who knows the warnings, faster.
  for (let d = 2; d <= 5; d++) {
    g.clock.day = d;
    g.clock.hour = 8;
    tick(g, 1);
  }
  assert.ok(P.notice.wys.n > P.notice.mira.n, 'the warnings point at the person');
  assert.notEqual(P.notice.mira.stage, 'easy');
  // Meeting them: a word to your face (their own line by stage) and more noticing.
  g.player.x = mira.x + 10;
  g.player.y = mira.y;
  const before = P.notice.mira.n;
  tick(g, 4);
  assert.ok(P.notice.mira.n > before);
  const th = g.god.thoughts.get('mira');
  assert.equal(th.kind, 'notice');
  assert.ok(NOTICE_LINES[P.notice.mira.stage].includes(th.say) || NOTICE_LINES[stageOf(before)].includes(th.say));
  // Enough days, and they know: afraid, and they tell whom they trust.
  for (let d = 6; d <= 14; d++) {
    g.clock.day = d;
    tick(g, 1);
  }
  assert.equal(P.notice.wys.stage, 'knows');
  assert.ok(g.god.faith.peek('wys').fear >= 20);
  assert.ok(g.god.log.some((l) => /Wys knows you are not/.test(l.text)));
  void pip;
});

test('talking to someone who knows the one you wear: they call you by that name, and say what they see (Claude brief and offline)', () => {
  const g = world();
  const e = vessel(g, 'rowan');
  const mira = person(g, 'mira', { faith: 40, stance: 'believer' });
  const P = g.god.possession;
  P.attempt(e);
  P.resolve();
  P.live();
  P.notice.mira = { n: 60, stage: 'wary', day: 0, met: 0 };
  const note = P.talkNote(mira);
  assert.equal(note.stage, 'wary');
  assert.ok(NOTICE_LINES.wary.includes(note.line));
  assert.match(note.brief, /To you they are .*Rowan/);
  const task = buildSayTask({ id: 'mira', profile: mira.profile, opinion: 50, opinionLabel: 'warm', familiarity: 60, text: 'Morning.', wearing: note.brief });
  assert.match(task, /not a stranger/);
  assert.doesNotMatch(task, /stranger found on the Hollowcrown/);
});

// ---------------------------------------------------------------- cast out

test('cast out: the power ripped back at once, they know now and turn (to the stones at once when nobody knows the warnings)', () => {
  const g = world();
  const e = vessel(g, 'rowan', { faith: 70 });
  const P = g.god.possession;
  const given = g.god.given();
  P.attempt(e);
  assert.equal(P.resolve(), 'cast_out');
  assert.equal(g.god.giftOf(e), null, 'the take-back, total');
  assert.equal(g.god.given(), given - 50);
  const f = g.god.faith.peek('rowan');
  assert.equal(f.faith, 0);
  assert.equal(f.stance, 'refused');
  assert.ok(f.fear >= 40);
  assert.equal(g.god.paused, false, 'the god\'s view returns');
  const plot = g.god.betrayal.plotOf(e);
  assert.ok(plot.castOut);
  assert.equal(plot.choice, 'strike');
  assert.equal(plot.stage, 'moving');
  assert.ok(g.god.log.some((l) => l.kind === 'cast_out'));
  // Never again: the god cannot try them twice.
  assert.equal(P.canTake(e).reason, 'turned', 'still a full vessel, but never again (finding: the card offered it after a cast-out)');
  assert.ok(P.judge(e).causes.includes('plot'));
  // Their entry: walking to the stones.
  const en = g.god.betrayal.entryFor(e, null, 12);
  assert.match(en.vl, /^god-betray-/);
});

test('cast out with the warnings known: they rouse the village on the green first; the village hears and may gather', () => {
  const g = world();
  const e = vessel(g, 'rowan', { faith: 95 });
  g.god.warnings.found.taken_grave = { by: 'rowan', day: 1, how: 'x', finders: ['rowan'] };
  g.god.warnings.people.rowan = { taken_grave: 'found' };
  g.god.faith.of('rowan').fear = 12; // doubt
  const crowd = ['aveline', 'tobias', 'garrick', 'hobb'].map((id) => person(g, id, { faith: 20, stance: 'curious', fear: 20 }));
  const P = g.god.possession;
  P.attempt(e);
  assert.equal(P.resolve(), 'cast_out');
  const plot = g.god.betrayal.plotOf(e);
  assert.equal(plot.choice, 'rouse');
  assert.equal(plot.stage, 'rousing');
  assert.match(g.god.betrayal.entryFor(e, null, 12).vl, /^god-rouse-/);
  tick(g, DAY_SECONDS / 24 + 2);
  assert.equal(plot.stage, 'moving');
  for (const c of crowd) {
    assert.equal(g.god.warnings.knows(c.id).taken_grave, 'heard', `${c.id} heard`);
    assert.ok(g.god.faith.peek(c.id).fear > 20);
  }
  const U = g.god.uprising.active();
  assert.ok(U, 'the village gathers with torches');
  assert.ok(!U.crowd.includes('rowan'));
});

test('send against a person: a follower decides; never a child, never Lyra; the one who turned is held on the road', () => {
  const g = world();
  const s = g.god.shrine;
  const e = vessel(g, 'rowan', { faith: 70, x: s.x, y: s.y + 400 });
  const bram = person(g, 'bram', { share: 50, power: 'strength', faith: 80, x: s.x + 20, y: s.y + 380 });
  const shy = person(g, 'mira', { faith: 40, fear: 40, stance: 'believer' });
  g.god.possession.attempt(e);
  g.god.possession.resolve();
  const B = g.god.betrayal;
  assert.deepEqual(B.quarry(), ['rowan']);
  const pip = g.entities.add(new NPC(g, NPC_PROFILES.find((p) => p.id === 'pip'), { x: 80 * T, y: 62 * T }));
  assert.equal(B.canSendAgainst(pip, 'rowan').reason, 'child');
  assert.equal(B.canSendAgainst(shy, 'rowan').reason, 'not_follower');
  const r = B.sendAgainst(bram, 'rowan');
  assert.ok(r.ok);
  assert.equal(r.chase.phase, 'going');
  assert.equal(B.canSendAgainst(bram, 'rowan').reason, 'chasing');
  const en = B.entryFor(bram, null, 12);
  assert.match(en.vl, /^god-chase-/);
  assert.ok(Math.hypot(en.spot.x - e.x, en.spot.y - e.y) < 30, 'they go to where the one who turned is');
  // They meet: the fight on the road, and the betrayer stands to fight.
  bram.x = e.x + 20;
  bram.y = e.y;
  tick(g, 1);
  const plot = B.plotOf(e);
  assert.ok(plot.fight, 'a fight on the road');
  assert.ok(plot.fight.hp < plot.fight.hpMax);
  assert.match(B.entryFor(e, null, 12).vl, /-held$/);
});

function castOutRun({ chasers = 0, bolts = 0, level = 5, share = 50 } = {}) {
  const g = world({ level });
  const s = g.god.shrine;
  const e = vessel(g, 'rowan', { faith: 60, x: s.x, y: s.y + 400 });
  const ids = ['bram', 'hess', 'tobias'].slice(0, chasers);
  const hs = ids.map((id, i) => person(g, id, { share, power: 'strength', faith: 80, x: s.x + 30 * i, y: s.y + 380 }));
  g.god.possession.attempt(e);
  g.god.possession.resolve();
  const B = g.god.betrayal;
  const p = B.plotOf(e);
  for (const h of hs) assert.equal(B.sendAgainst(h, 'rowan').chase.phase, 'going');
  let t = 0;
  let left = bolts;
  while (t < 150 && !p.done && !g.god.ended) {
    const dt = 0.5;
    t += dt;
    const held = p.heldAt != null && g.clock.t - p.heldAt < 2;
    const d = Math.hypot(s.x - e.x, s.y - e.y);
    if (d > 30 && !(p.fight?.stun > 0) && !held) e.y -= Math.min(20, d - 30);
    for (const h of hs) {
      if (!B.chaseOf(h)) continue;
      const dd = Math.hypot(e.x - h.x, e.y - h.y);
      if (dd > 20) {
        h.x += ((e.x - h.x) / dd) * Math.min(25, dd - 20);
        h.y += ((e.y - h.y) / dd) * Math.min(25, dd - 20);
      }
    }
    if (left && p.fight && t % 10 < dt) {
      g.bus.emit('god_sign', { sign: 'bolt', x: e.x, y: e.y });
      left--;
    }
    g.clock.t += dt;
    g.god.update(dt);
  }
  return { g, p, B };
}

test('cast out, both outcomes: alone, the one who turned breaks the stones with the god in them (the step 5 ending)', () => {
  const { g, p } = castOutRun();
  assert.equal(p.outcome, 'won');
  assert.equal(g.god.ended.by, 'rowan');
  assert.equal(g.god.ended.how, 'cast_out');
  assert.equal(g.god.stepsPerFrame(), 0, 'the world stops');
  const v5 = readFileSync(new URL('../src/god/view5.js', import.meta.url), 'utf8');
  assert.match(v5, /would not let you in, and knew you after/);
});

test('cast out, both outcomes: three strong followers sent after them, or followers and bolts, beat them back; they are exposed', () => {
  for (const o of [{ chasers: 3, share: 100 }, { chasers: 2, bolts: 2 }, { chasers: 3, bolts: 1 }]) {
    const { g, p, B } = castOutRun(o);
    assert.equal(p.outcome, 'failed', JSON.stringify(o));
    assert.equal(g.god.ended, null);
    assert.ok(B.exposed.rowan);
    assert.ok(B.chases.filter((c) => c.target === 'rowan').some((c) => c.outcome === 'won'), 'those still standing won');
  }
});

test('the one who turned hits back: one follower, or three weak ones with no sign, are beaten back and the stones fall', () => {
  for (const o of [{ chasers: 1 }, { chasers: 3, share: 25 }]) {
    const { g, B } = castOutRun(o);
    assert.ok(B.chases.every((x) => x.outcome === 'beaten' || x.outcome === 'over'), JSON.stringify(B.chases));
    assert.ok(B.chases.some((x) => x.outcome === 'beaten'));
    assert.equal(g.god.ended?.how, 'cast_out');
  }
});

// ---------------------------------------------------------------- never a child; old saves; offline and Claude

test('never a child: a save naming a child as the body, a noticer or a cast-out is dropped', () => {
  const g = world();
  g.entities.add(new NPC(g, NPC_PROFILES.find((p) => p.id === 'pip'), { x: 80 * T, y: 62 * T }));
  g.god.possession.deserialize({ taken: { id: 'pip', name: 'Pip', worn: true }, castOuts: [{ id: 'pip', day: 1, causes: ['faith'] }], notice: { pip: { n: 90 } }, blessed: { pip: 1 } });
  assert.equal(g.god.possession.taken, null);
  assert.deepEqual(g.god.possession.castOuts, []);
  assert.deepEqual(g.god.possession.notice, {});
  assert.deepEqual(g.god.possession.blessed, {});
  assert.equal(g.god.living, null);
});

test('saves from steps 1-5 load with none of step 6: no body, nobody cast out, the god\'s eye open', () => {
  const g = world();
  vessel(g, 'rowan');
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  delete d.possession;
  const g2 = world();
  vessel(g2, 'rowan');
  g2.god.deserialize(d);
  g2.god.begin({ loaded: true });
  assert.equal(g2.god.possession.taken, null);
  assert.deepEqual(g2.god.possession.castOuts, []);
  assert.equal(godEye(g2), true);
  assert.ok(g2.player.presence);
  assert.deepEqual(g2.god.possession.canTake(g2.entities.get('rowan')), { ok: true });
});

test('a stand-in Claude: the closing lines of the dawn, the last thought; bounded, and the game still decides', async () => {
  const provider = stub((req) => (/closing lines/.test(req.rules) ? { lines: ['The sun is warm on borrowed skin.', 'Nobody knows.'] } : { thought: 'I give it everything.', say: '' }));
  const g = world({ provider });
  const e = vessel(g, 'rowan', { faith: 50 }); // not full belief: Claude cannot change the verdict
  const r = g.god.possession.attempt(e);
  assert.equal(r.verdict.ok, false);
  await flush();
  await flush();
  assert.equal(g.god.thoughts.get('rowan').by, 'claude');
  assert.equal(g.god.possession.resolve(), 'cast_out');
  // A devoted one: the dawn's closing lines come from Claude.
  const g2 = world({ provider });
  const e2 = vessel(g2, 'rowan');
  g2.god.possession.attempt(e2);
  g2.god.possession.resolve();
  await flush();
  await flush();
  assert.deepEqual(g2.god.possession.taken.closing, ['The sun is warm on borrowed skin.', 'Nobody knows.']);
  assert.equal(g2.god.possession.taken.endingBy, 'claude');
  assert.ok(g2.god.minds.calls >= 2, 'through the minds\' budget');
});

test('a stand-in Claude chooses the betrayer\'s move within the two the game allows; a follower decides whether to go', async () => {
  const provider = stub((req) => (req.schema?.properties?.choice ? { choice: req.schema.properties.choice.enum.includes('strike') ? 'strike' : 'go', say: 'Now.', thought: 'Now or never.' } : { thought: 't', say: '' }));
  const g = world({ provider });
  const e = vessel(g, 'rowan', { faith: 95 });
  g.god.warnings.found.taken_grave = { by: 'rowan', day: 1, how: 'x', finders: ['rowan'] };
  g.god.warnings.people.rowan = { taken_grave: 'found' };
  g.god.faith.of('rowan').fear = 12;
  g.god.possession.attempt(e);
  g.god.possession.resolve();
  const p = g.god.betrayal.plotOf(e);
  assert.equal(p.choice, 'rouse', 'offline first');
  await flush();
  await flush();
  assert.equal(p.choice, 'strike');
  assert.equal(p.choiceBy, 'claude');
  assert.equal(p.stage, 'moving');
  // A follower in the band asks Claude whether to go.
  const tob = person(g, 'tobias', { share: 10, faith: 60 });
  const r = g.god.betrayal.sendAgainst(tob, 'rowan');
  assert.ok(r.ok);
  assert.ok(r.chase.score >= 0.35 && r.chase.score <= 0.95, `in the band: ${r.chase.score}`);
  await flush();
  await flush();
  assert.equal(r.chase.phase, 'going');
  assert.equal(r.chase.by, 'claude');
});

test('offline, a quiet week in a body: no errors, no prompts, the body keeps its health and stays where it is', () => {
  const g = world();
  const e = vessel(g, 'rowan');
  for (const id of ['mira', 'wys', 'alder', 'bram']) person(g, id, { faith: 30, stance: 'believer' });
  g.god.possession.attempt(e);
  g.god.possession.resolve();
  g.god.possession.live();
  for (let d = 2; d <= 8; d++) {
    g.clock.day = d;
    for (const h of [7, 9, 12, 18]) {
      g.clock.hour = h;
      tick(g, 2);
    }
  }
  assert.equal(g.god.living.id, 'rowan');
  assert.ok(g.player.hp > 0);
  assert.equal(g.god.ended, null);
});

test('the danger box keeps its buttons while the same danger goes on (a click lost to a redraw mid-fight)', () => {
  const v5 = readFileSync(new URL('../src/god/view5.js', import.meta.url), 'utf8');
  assert.match(v5, /setDanger\(title, text, e\)/);
  assert.doesNotMatch(v5, /dangerBox\.append\(/, 'nothing rebuilds the box but setDanger');
});

test('the body dies: the person is dead for good, the god falls back into its stones with its eye open; never the stranger\'s death', () => {
  const g = world();
  const e = vessel(g, 'rowan');
  const P = g.god.possession;
  P.attempt(e);
  P.resolve();
  P.live();
  const r = P.bodyDied({ cause: 'wolf' });
  assert.deepEqual(r, { lost: 'rowan' });
  assert.equal(e.dead, true);
  assert.equal(e.hidden, false, 'the body lies where it fell');
  assert.equal(g.god.living, null);
  assert.equal(godEye(g), true);
  assert.ok(g.player.presence);
  assert.equal(g.player.x, g.god.shrine.x);
  assert.ok(g.god.log.some((l) => /body died with you in it/.test(l.text)));
  // Saved and loaded: still lost, the god free to try another full vessel one day.
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  assert.equal(d.possession.lost[0].id, 'rowan');
  const hess = vessel(g, 'hess');
  assert.deepEqual(P.canTake(hess), { ok: true });
  const surv = readFileSync(new URL('../src/survival/survival.js', import.meta.url), 'utf8');
  assert.match(surv, /g\.god\?\.living && P === g\.player\) return safe\(\(\) => g\.god\.possession\.bodyDied\(rec\)/);
});

// ---------------------------------------------------------------- the step 6 tester's findings

test('tester 1: T never talks to the body you wear', async () => {
  const { nearestTalkTarget } = await import('../src/ui/chat_target.js');
  const g = world();
  const e = vessel(g, 'rowan');
  g.god.possession.attempt(e);
  g.god.possession.resolve();
  g.god.possession.live();
  e.update(0.1);
  const t = nearestTalkTarget(g);
  assert.notEqual(t?.id, 'rowan');
});

test('tester 2: in a body nobody walks with you; People stays down', async () => {
  const src = readFileSync(new URL('../src/core/party.js', import.meta.url), 'utf8');
  assert.match(src, /invite\(e, \{ text = '', by = PLAYER_ID \} = \{\}\) \{\n    e = this\.entity\(e\);\n    \/\/ The god game, step 6[^\n]*\n    if \(this\.game\?\.god\?\.active\) return \{ decision: 'refuse'/);
  const ui = readFileSync(new URL('../src/ui/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /if \(this\.game\.god\?\.living\) \{\n      this\.toast\(`You know these people as/);
  const ov = readFileSync(new URL('../src/ui/overlays.js', import.meta.url), 'utf8');
  assert.match(ov, /game\?\.god\?\.living\) for \(let i = items\.length - 1; i >= 0; i--\) if \(items\[i\]\.id === 'people'\)/);
});

test('tester 3: their look and name stay on the body (a reload put the stranger\'s sprite back)', () => {
  const g = world();
  const e = vessel(g, 'rowan');
  g.god.possession.attempt(e);
  g.god.possession.resolve();
  g.god.possession.live();
  g.player.spriteKey = 'player';
  g.player.name = 'Traveler';
  tick(g, 1);
  assert.equal(g.player.spriteKey, e.spriteKey);
  assert.equal(g.player.name, e.name);
  assert.equal(g.god.possession.taken.short, 'Rowan');
});

test('tester 4: the body you wear never comes to its own rescue', async () => {
  const { canRespond } = await import('../src/survival/rescue.js');
  const sv = { jobs: new Map(), patients: new Set(), falls: new Map(), game: {} };
  assert.equal(canRespond(sv, { _worn: {}, hp: 10 }), false);
});

test('tester 5 and 9: no god card behind the dawn; the HUD names no full vessel once one is taken', () => {
  const v = readFileSync(new URL('../src/god/view.js', import.meta.url), 'utf8');
  assert.match(v, /!this\.pourEl && !this\.takenEl;/);
  const v6 = readFileSync(new URL('../src/god/view6.js', import.meta.url), 'utf8');
  assert.match(v6, /this\.veil\(true\)/);
  assert.match(v6, /P\.taken \|\| P\.attempting \? \[\]/);
});

test('tester 6 and 7: no power for one who threw you out, and no "0 great ones more" on their card', () => {
  const g = world();
  const t = vessel(g, 'tobias', { faith: 60 });
  g.god.possession.attempt(t);
  g.god.possession.resolve();
  assert.equal(g.god.canEmpower(t).reason, 'turned');
  assert.equal(g.god.give(t, 'lightning', 10).ok, false);
  const v6 = readFileSync(new URL('../src/god/view6.js', import.meta.url), 'utf8');
  assert.match(v6, /else if \(v\.kills && v\.vessel < FULL_VESSEL\)/);
});

test('tester 8: Lyra thrown out does not come for you, and the scene says so', () => {
  const g = world();
  const L = g.entities.get(COMPANION_ID);
  const v6 = readFileSync(new URL('../src/god/view6.js', import.meta.url), 'utf8');
  assert.match(v6, /want\$\{s3\} nothing more to do with you, and will not come for you/);
  if (!L) return;
  g.god.hunts.vessels.set(L.id, { kills: EIGHT.slice(), souls: [] });
  const f = g.god.faith.of(L.id);
  f.faith = 95;
  f.stance = 'follower';
  f.fear = 30;
  g.god.possession.attempt(L);
  g.god.possession.resolve();
  assert.equal(g.god.betrayal.plotOf(L), null);
});

test('tester 10: the causes and the noticers\' thoughts use the person\'s own pronouns', async () => {
  const { causeWords } = await import('../src/god/possession.js');
  assert.equal(causeWords('faith', 'tobias'), 'his faith is not whole');
  assert.equal(causeWords('fear', 'mira'), 'she is afraid of you');
  const g = world();
  const e = vessel(g, 'rowan');
  const mira = person(g, 'mira', { faith: 40, stance: 'believer' });
  const P = g.god.possession;
  P.attempt(e);
  P.resolve();
  P.live();
  P.notice.mira = { n: 55, stage: 'wary', day: 0, met: 0 };
  P.meet(mira, P.notice.mira);
  assert.match(g.god.thoughts.get('mira').thought, /That is not how he looks at me/);
});

test('the cast-out scene is drawn after the turn, so it says what they really do', () => {
  const g = world();
  const t = vessel(g, 'tobias', { faith: 60 });
  let plotAtScene = null;
  g.bus.on('god_possess', (p) => {
    if (p.phase === 'cast_out') plotAtScene = g.god.betrayal.plotOf('tobias');
  });
  g.god.possession.attempt(t);
  g.god.possession.resolve();
  assert.ok(plotAtScene?.castOut);
});
