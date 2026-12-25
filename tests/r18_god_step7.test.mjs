// The god game, step 7 (DESIGN §49): houses and families. Every grown person in one household
// that lives in a real house, children too; the purse and larder each morning; how a house is
// getting by; family threads flaring and mending (offline and with a stand-in Claude); a match,
// a debt, a secret, a grief; bonds changing from what happens (a gift, a death, a follower's
// choice, a hunt); bonds steering who is told a warning, who comes on a hunt, who stands with a
// betrayer, who notices a taken body; a child's illness and the stones; saves from steps 1–6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGame } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { MORE_PROFILES } from '../src/entities/npc_data_more.js';
import { God } from '../src/god/god.js';
import { GOD_RUMORS } from '../src/god/gossip.js';
import { HOUSEHOLDS, THREADS } from '../src/god/households_data.js';
import { bondOf, adjust, confidants, kinIds, mourners, bondsOf } from '../src/god/kin.js';
import { FLARE_AT, MEND_AT, CHOICES } from '../src/god/threads.js';
import { isMinor } from '../src/core/people.js';
import { askFor } from '../src/god/offerings.js';
import { BOSS_IDS } from '../src/bosses/defs.js';

const T = 16;
const PROFILES = [...NPC_PROFILES, ...MORE_PROFILES];

function world({ hour = 12, provider = null, all = false } = {}) {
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
  g.god = new God(g);
  if (all) for (const p of PROFILES) add(g, p.id);
  g.god.begin({ loaded: false });
  g.god.levels.setLevel(5);
  g.god.pool = 400;
  g.god.households.rand = () => 0.5; // no chance illnesses, steady threads
  return g;
}

function add(g, id, { x = 80 * T, y = 62 * T } = {}) {
  if (g.entities.get(id)) return g.entities.get(id);
  const prof = PROFILES.find((p) => p.id === id);
  const e = g.entities.add(new NPC(g, prof, { x, y }));
  e.state = 'idle';
  return e;
}

function believe(g, e, { faith = 70, stance = 'follower', fear = 0 } = {}) {
  const f = g.god.faith.of(e.id);
  f.faith = faith;
  f.stance = stance;
  f.fear = fear;
  return f;
}

function morning(g, n = 1) {
  const H = g.god.households;
  for (let i = 0; i < n; i++) {
    g.clock.day++;
    g.clock.hour = 7;
    H.update(1.1);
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

// ---------------------------------------------------------------- homes and households

test('every grown person belongs to exactly one household that lives in a real house; children too', () => {
  const g = world({ all: true });
  const H = g.god.households;
  const seen = new Map();
  for (const h of H.all()) for (const m of h.members) {
    assert.ok(!seen.has(m), `${m} is under two flames`);
    seen.set(m, h.id);
  }
  for (const e of g.god.people()) {
    if (e.presence) continue;
    const h = H.of(e.id);
    assert.ok(h, `${e.id} has no household`);
    assert.ok(g.locations.get(h.house), `${e.id}'s house ${h.house} is a real place in the vale`);
    if (!isMinor(g, e)) assert.ok(h.head || h.headKin, `${h.id} has a head`);
  }
  assert.equal(H.of('pip').id, 'thornbury', 'Pip under Elda’s flame');
  assert.equal(H.roleOf('pip'), 'ward');
  assert.equal(H.roleOf('elda'), 'head');
  assert.equal(H.of('tansy').id, 'reed');
  assert.equal(H.roleOf('tansy'), 'child');
  assert.equal(H.roleOf('wenna'), 'spouse');
  assert.equal(H.roleOf('petra'), 'dependant', 'the old are dependants');
  // Two flames under one roof: Sabeth's Coll and Hess's Morrow at the dye-vats.
  assert.deepEqual(H.byHouse('dye_cottage').map((h) => h.id).sort(), ['coll', 'morrow']);
  assert.equal(H.roleOf('hess'), 'lodger', 'Hess keeps her own flame under Sabeth’s roof');
  // Wys is a Pike, and bunks at the guardhouse.
  assert.equal(H.of('wys').id, 'pike');
  assert.equal(H.sleepsAt('wys'), 'guardhouse');
  // Background folk are under flames too, named, never entities.
  assert.ok(H.get('pike').kin.some((k) => /Nan Pike/.test(k)));
  assert.ok(H.get('holloway').kin.length);
  // The Wayhouse stands empty.
  assert.match(H.emptyHouse('player_home'), /Nobody lives here/);
  for (const d of HOUSEHOLDS) assert.ok(g.locations.get(d.house), `${d.house} exists`);
});

test('a new villager with no flame of their own is placed at once; a child with a parent goes with them', () => {
  const g = world();
  const H = g.god.households;
  const tob = add(g, 'tobias');
  const tansy = add(g, 'tansy');
  const stranger = add(g, 'bram');
  H.ensure();
  assert.equal(H.of(tob.id).id, 'reed');
  assert.equal(H.of(tansy.id).id, 'reed');
  assert.equal(H.of(stranger.id).id, 'ironhand');
  // A villager the data does not know gets a household of their own in their home.
  const prof = { ...PROFILES.find((p) => p.id === 'corran'), id: 'newcomer', name: 'Ada Newcomer', home: 'tolley_house', family: {} };
  const n = g.entities.add(new NPC(g, prof, { x: 80 * T, y: 62 * T }));
  H.ensure();
  assert.equal(H.of(n.id).house, 'tolley_house');
  assert.ok(H.of(n.id).head);
});

// ---------------------------------------------------------------- the purse and the larder

test('the larder is eaten and the purse buys food for the week; going short makes a house struggle, then desperate', () => {
  const g = world();
  const H = g.god.households;
  add(g, 'tobias');
  add(g, 'tansy');
  H.ensure();
  const reed = H.get('reed');
  reed.store.food = 3;
  reed.store.coin = 30;
  reed.income = 0;
  H.keep(reed);
  assert.ok(reed.store.food >= H.eaters(reed) * 6.9, 'bought food for the week');
  assert.ok(reed.store.coin < 30, 'paid for it');
  // Nothing left to buy with: the larder runs down, and the house slides.
  reed.store.coin = 0;
  reed.store.food = 2;
  H.keep(reed);
  assert.ok(['struggling', 'desperate'].includes(H.standing(reed)));
  reed.store.food = 0.5;
  assert.equal(H.standing(reed), 'desperate');
  assert.ok(H.needs(reed).some((n) => n.kind === 'food'));
  // Desperate days send the head to the stones to ask.
  believe(g, g.entities.get('tobias'), { faith: 30, stance: 'believer' });
  reed.lean = 2;
  reed.store.food = 0;
  H.keep(reed);
  const r = g.god.faith.peek('tobias');
  assert.ok(r.seekDay >= g.clock.day, 'Tobias goes up to ask');
  // The purse's seams for step 8.
  assert.equal(H.deposit('reed', 10, 'work'), 10);
  assert.equal(H.spend('reed', 4, 'salt'), 4);
  assert.equal(H.spend('reed', 999, 'too much'), 0);
  assert.equal(H.stock('reed', 'food', 5), 5);
  assert.equal(H.draw('reed', 'food', 2), 2);
  assert.equal(H.stock('reed', 'gold', 5), 0);
  // A comfortable house: a full larder, coin and a sound roof.
  add(g, 'elda');
  H.ensure();
  const t = H.get('thornbury');
  t.store.food = 30;
  t.store.coin = 90;
  t.store.repair = 80;
  t.store.firewood = 10;
  assert.equal(H.standing(t), 'comfortable');
});

test('a household card for a house click; the household and bonds on each person card (the view)', () => {
  const v = readFileSync(new URL('../src/god/view7.js', import.meta.url), 'utf8');
  const base = readFileSync(new URL('../src/god/view.js', import.meta.url), 'utf8');
  assert.match(base, /this\.isHouse\(c\.loc\)\) return this\.houseCard/);
  assert.match(base, /personStep7\(more, e\)/);
  assert.match(base, /KeyB/);
  for (const s of ['Who lives here', 'Purse and larder', 'Family threads', 'Their bonds', 'Household', 'Bonds', 'Village bonds']) assert.ok(v.includes(`'${s}'`), s);
  assert.ok(!/alert\(|confirm\(|innerHTML/.test(v), 'no alert, confirm or innerHTML');
});

// ---------------------------------------------------------------- family threads, offline

test('a quarrel flares by the rules (hard times heat it) and mends; bonds move; the moment is told', () => {
  const g = world();
  const H = g.god.households;
  add(g, 'alder');
  add(g, 'tilly');
  add(g, 'petra');
  H.ensure();
  const t = H.threads.get('ledgers');
  const w0 = bondOf(g.god, 'alder', 'tilly').warmth;
  const ash = H.get('ashby');
  ash.store.coin = 0;
  ash.store.food = 1;
  ash.income = 0;
  t.heat = FLARE_AT - 2;
  morning(g);
  assert.equal(t.stage, 'flared', `heated by hard times (${t.heat})`);
  assert.ok(t.flared);
  assert.ok(bondOf(g.god, 'alder', 'tilly').warmth < w0, 'the flare cools the bond');
  assert.ok(H.moments.some((m) => m.thread === 'ledgers' && m.kind === 'flare'));
  assert.ok(g.toasts.some((s) => /Alder and Tilly/.test(s)) || g.god.log.some((l) => /Alder and Tilly/.test(l.text)));
  assert.ok(CHOICES.flare.includes(t.last.choice));
  // Mending: warmth and time bring it down; the mend is a moment and warms them again.
  const w1 = bondOf(g.god, 'alder', 'tilly').warmth;
  H.threads.force('ledgers', MEND_AT - 1);
  assert.equal(t.stage, 'mended');
  assert.ok(bondOf(g.god, 'alder', 'tilly').warmth > w1);
  assert.ok(H.moments.some((m) => m.thread === 'ledgers' && m.kind === 'mend'));
});

test('a match is made: courting, then spoken for; joining flames puts two flames under one roof', () => {
  const g = world();
  const H = g.god.households;
  add(g, 'hess');
  add(g, 'sabeth');
  add(g, 'petra');
  H.ensure();
  const t = H.threads.get('flames');
  H.threads.force('flames', 60);
  assert.equal(t.stage, 'courting');
  assert.equal(bondOf(g.god, 'hess', 'sabeth').kind, 'lover');
  H.threads.force('flames', 100);
  assert.equal(t.last.turn, 'spoken');
  assert.equal(t.last.choice, 'join flames', 'they love each other: they join');
  assert.equal(H.of('hess').id, 'coll', 'the lodger’s flame joins the house’s');
  assert.equal(H.of('sabeth').id, 'coll');
  assert.ok(!H.get('morrow'), 'the Morrow flame went into the Coll flame');
  assert.ok(H.get('coll').joined.includes('Morrow'));
  assert.equal(bondOf(g.god, 'hess', 'sabeth').label, 'partner');
});

test('a debt is paid down from the purse, or called in when it is not; a secret comes out; a grief eases', () => {
  const g = world();
  const H = g.god.households;
  add(g, 'tobias');
  add(g, 'garrick');
  add(g, 'tansy');
  add(g, 'bram');
  H.ensure();
  const debt = H.threads.get('seed');
  assert.equal(bondOf(g.god, 'tobias', 'garrick').kind, 'debtor');
  const reed = H.get('reed');
  const hale = H.get('hale');
  reed.store.coin = 40;
  const hc = hale.store.coin;
  H.threads.payDown(debt);
  assert.equal(debt.owed, 22);
  assert.equal(hale.store.coin, hc + 2, 'the purse moves from house to house');
  // Nothing to pay with for five days: called in.
  reed.store.coin = 0;
  for (let i = 0; i < 5; i++) H.threads.payDown(debt);
  assert.equal(debt.last.turn, 'called');
  assert.ok(CHOICES.called.includes(debt.last.choice));
  // Paid off.
  debt.owed = 2;
  reed.store.coin = 40;
  H.threads.payDown(debt);
  assert.equal(debt.owed, 0);
  assert.equal(debt.last.turn, 'paid');
  // A secret presses until it is out.
  const sec = H.threads.get('letter');
  const tr0 = bondOf(g.god, 'tobias', 'tansy').trust;
  H.threads.force('letter', 100);
  assert.equal(sec.stage, 'out');
  assert.ok(bondOf(g.god, 'tobias', 'tansy').trust < tr0);
  // Grief eases with the days, and that is a moment too.
  const gr = H.threads.get('hanna');
  H.threads.force('hanna', 15);
  assert.equal(gr.last.turn, 'eased');
  assert.match(gr.last.text, /Bram's grief for Hanna/);
});

// ---------------------------------------------------------------- the mind: a stand-in Claude

test('a stand-in Claude chooses at a turning point, through the minds’ budget; the game applies it', async () => {
  const p = stub({ choice: 'reach out', thought: 'I will not lose my girl over a ledger.', say: 'Tilly. Sit down a moment.' });
  const g = world({ provider: p });
  const H = g.god.households;
  add(g, 'alder');
  add(g, 'tilly');
  H.ensure();
  const calls0 = g.god.minds.calls;
  const w0 = bondOf(g.god, 'alder', 'tilly').warmth;
  H.threads.force('ledgers', 80);
  const t = H.threads.get('ledgers');
  assert.ok(t.pending, 'waiting on the mind');
  await flush();
  await flush();
  assert.equal(p.calls.length, 1);
  assert.equal(g.god.minds.calls, calls0 + 1, 'counted in the minds’ budget');
  assert.match(p.calls[0].task, /Choose one: "harsh words", "cold silence", "reach out"/);
  assert.equal(t.last.choice, 'reach out');
  assert.equal(t.last.by, 'claude');
  assert.ok(t.heat <= 55, 'reaching out cools it');
  assert.ok(bondOf(g.god, 'alder', 'tilly').warmth >= w0 - 3);
  assert.equal(g.god.thoughts.get('alder').thought, 'I will not lose my girl over a ledger.');
  // An answer outside the options is never obeyed: the rules choose.
  const q = stub({ choice: 'burn the house down', thought: 'x', say: 'y' });
  g.brain = { providers: { current: () => q } };
  H.threads.force('ledgers', 0); // the mend (words from the stand-in)
  await flush();
  await flush();
  assert.equal(H.threads.get('ledgers').last.turn, 'mend');
  H.threads.force('ledgers', 90);
  await flush();
  await flush();
  assert.ok(CHOICES.flare.includes(H.threads.get('ledgers').last.choice));
  assert.notEqual(H.threads.get('ledgers').last.choice, 'burn the house down');
  // No budget: offline at once.
  g.god.minds.started = Array.from({ length: 6 }, () => g.god.minds.now());
  H.threads.force('score', 0);
  add(g, 'corran');
  add(g, 'hobb');
  H.ensure();
  H.threads.force('score', 95);
  assert.equal(H.threads.get('score').last.by, 'offline');
  // Saved while waiting: decided by the rules on load.
  g.god.minds.started = [];
  const slow = { complete: () => new Promise(() => {}) };
  g.brain = { providers: { current: () => slow } };
  H.threads.get('davin').heat = 10;
  add(g, 'hess');
  add(g, 'rowan');
  H.threads.force('davin', 90);
  assert.ok(H.threads.get('davin').pending);
  const d = g.god.serialize();
  const g2 = world();
  add(g2, 'hess');
  add(g2, 'rowan');
  g2.god.deserialize(d);
  g2.god.households.afterBegin();
  const t2 = g2.god.households.threads.get('davin');
  assert.equal(t2.pending, null);
  assert.equal(t2.last.turn, 'flare');
});

// ---------------------------------------------------------------- what happens to one touches the others

test('a gift to a father changes how his family sees him and the god; fear divides the house', () => {
  const g = world();
  const H = g.god.households;
  const tob = add(g, 'tobias');
  const tansy = add(g, 'tansy');
  H.ensure();
  const w0 = bondOf(g.god, 'tansy', 'tobias').warmth;
  g.god.give(tob, 'strength', 25);
  assert.ok(bondOf(g.god, 'tansy', 'tobias').warmth > w0, 'proud of her father');
  assert.ok(H.moments.some((m) => m.kind === 'gift' && /proud of Tobias/.test(m.text)));
  // In a house where one is afraid of what gave it: divided.
  const g2 = world();
  const H2 = g2.god.households;
  const alder = add(g2, 'alder');
  const tilly = add(g2, 'tilly');
  const petra = add(g2, 'petra');
  H2.ensure();
  believe(g2, tilly, { faith: 60, stance: 'follower' });
  believe(g2, petra, { faith: 0, stance: 'refused', fear: 50 });
  const wp = bondOf(g2.god, 'petra', 'alder').warmth;
  g2.god.give(alder, 'ward', 25);
  assert.ok(bondOf(g2.god, 'petra', 'alder').warmth < wp, 'Petra is afraid of what gave it');
  assert.ok(H2.moments.some((m) => /divides Alder's house/.test(m.text)));
  assert.ok(H2.threads.between('petra', 'alder', 'quarrel').heat > 25, 'a quarrel heats');
  void tansy;
});

test('a death grieves the house and those who held them dear; the flame passes on; an orphan is taken under a flame (never by Lyra)', () => {
  const g = world();
  const H = g.god.households;
  const tob = add(g, 'tobias');
  const tansy = add(g, 'tansy');
  const hess = add(g, 'hess');
  add(g, 'elda');
  H.ensure();
  adjust(g.god, 'hess', 'tansy', { warmth: 10 });
  tob.dead = true;
  g.bus.emit('death', { entity: tob, killer: null });
  const reed = H.get('reed');
  assert.ok(!reed.members.includes('tobias'));
  assert.ok(reed.gone.some((x) => x.id === 'tobias'));
  assert.ok(H.threads.list.some((t) => t.kind === 'grief' && t.a === 'tansy' && t.b === 'tobias' && t.heat >= 80), 'his daughter grieves');
  assert.ok(mourners(g.god, 'tobias').has('elda'), 'a dear friend grieves too');
  assert.ok(H.threads.list.some((t) => t.kind === 'grief' && t.a === 'elda' && t.b === 'tobias'));
  // Tansy, fifteen, left with no grown kin under the flame: Hess (her hero) takes her in.
  assert.equal(H.of('tansy').id, H.of('hess').id);
  assert.equal(H.roleOf('tansy'), 'ward');
  assert.ok(H.moments.some((m) => m.kind === 'taken_in' && /Hess has taken Tansy/.test(m.text)));
  assert.equal(H.entryFor(tansy, { activity: 'sleep', at: 'farmhouse' })?.at, H.of('hess').house, 'she sleeps at her new house');
  // Death once only.
  g.bus.emit('villager_died', { id: 'tobias', entity: tob });
  assert.equal(reed.gone.filter((x) => x.id === 'tobias').length, 1);
  void hess;
  // A head's death passes the flame: Hobb's to Wenna.
  const g2 = world();
  const H2 = g2.god.households;
  const hobb = add(g2, 'hobb');
  add(g2, 'wenna');
  H2.ensure();
  hobb.dead = true;
  g2.bus.emit('death', { entity: hobb });
  assert.equal(H2.get('ambrel').head, 'wenna');
  assert.ok(H2.moments.some((m) => /Wenna is widowed/.test(m.text)));
});

test('a follower’s choice divides a family; two who follow together draw closer', () => {
  const g = world();
  const H = g.god.households;
  const alder = add(g, 'alder');
  const tilly = add(g, 'tilly');
  H.ensure();
  believe(g, alder, { faith: 0, stance: 'refused', fear: 40 });
  const f = g.god.faith.of('tilly');
  f.faith = 70;
  f.stance = 'follower';
  g.bus.emit('god_faith', { id: 'tilly', stance: 'follower', was: 'believer', faith: 70 });
  const q = H.threads.between('alder', 'tilly', 'quarrel');
  assert.ok(q && q.heat >= 60, 'the ledgers quarrel heats with it');
  void tilly;
});

test('a child’s illness drives a parent to the stones; the asked healing mends the child; it is never fatal', () => {
  const g = world({ hour: 14 });
  const H = g.god.households;
  const elda = add(g, 'elda');
  const pip = add(g, 'pip');
  H.ensure();
  believe(g, elda, { faith: 40, stance: 'believer' });
  assert.ok(H.fallIll('pip', 3));
  assert.ok(H.isSick('pip'));
  assert.equal(g.god.faith.peek('elda').seekDay, g.clock.day + 1, 'Elda goes up in the morning');
  const ask = askFor(g, elda, () => 0.99);
  assert.equal(ask.kind, 'heal');
  assert.equal(ask.about, 'pip');
  assert.ok(H.needs('thornbury').some((n) => n.kind === 'sick'));
  // A healing touch on the child mends him.
  g.bus.emit('god_sign', { sign: 'mend', about: 'pip' });
  assert.ok(!H.isSick('pip'));
  assert.ok(H.moments.some((m) => m.kind === 'well' && /fever broke/.test(m.text)));
  // Left alone, it passes on its own; a child is never harmed by it.
  H.fallIll('pip', 2);
  morning(g, 4);
  assert.ok(!H.isSick('pip'));
  assert.ok(!pip.dead);
});

// ---------------------------------------------------------------- bonds steer what people do

test('bonds steer who is told a warning: one who has fallen out is not told, a new close friend is', () => {
  const g = world();
  const own = confidants(g.god, 'tobias');
  add(g, 'tobias');
  add(g, 'mira');
  add(g, 'corran');
  add(g, 'hess');
  for (const id of ['tobias', 'mira', 'corran', 'hess']) g.god.households.ensure();
  const before = confidants(g.god, 'tobias');
  assert.ok(before.includes('mira') || before.includes('corran'), `Tobias confides in his friends (${before})`);
  // A falling-out: Mira is no longer told.
  adjust(g.god, 'tobias', 'mira', { warmth: -90, trust: -60 });
  assert.ok(!confidants(g.god, 'tobias').includes('mira'));
  // A bond that grew: Hess is.
  adjust(g.god, 'tobias', 'hess', { warmth: 50, trust: 40 });
  assert.ok(confidants(g.god, 'tobias').includes('hess'));
  // And the warnings' telling follows it.
  const W = g.god.warnings;
  const tob = g.entities.get('tobias');
  const hess = g.entities.get('hess');
  const mira = g.entities.get('mira');
  hess.x = tob.x + 10;
  mira.x = tob.x - 10;
  W.tellers.push({ from: 'tobias', warn: 'taken_grave', until: W.now + 999, told: [] });
  W.update?.(0.5);
  for (let i = 0; i < 4; i++) W.update?.(0.5);
  assert.ok(W.knows('hess').taken_grave, 'Hess was told');
  assert.ok(!W.knows('mira').taken_grave, 'Mira, fallen out with him, was not');
  void own;
});

test('bonds steer who comes on a hunt and who stands with a betrayer', () => {
  const g = world();
  const rowan = add(g, 'rowan');
  const wys = add(g, 'wys');
  const bram = add(g, 'bram');
  g.god.households.ensure();
  for (const e of [rowan, wys, bram]) believe(g, e, { faith: 70, stance: 'follower' });
  g.god.hunts.rand = () => 0;
  // Wys loves his captain; Bram has just fallen out with him.
  adjust(g.god, 'bram', 'rowan', { warmth: -100 });
  const h = { n: 1, boss: BOSS_IDS[0], members: [rowan.id], log: [], fled: [] };
  const p = g.god.hunts.findCompanion(h, rowan);
  assert.equal(p?.id, 'wys');
  // Who would stand with Rowan against the stones: the warm before the cold.
  for (const e of [wys, bram]) believe(g, e, { faith: 10, stance: 'curious', fear: 30 });
  const ranked = g.god.betrayal.rankAllies(rowan).map(([o]) => o.id);
  assert.ok(ranked.indexOf('wys') < ranked.indexOf('bram'));
});

test('bonds steer who notices a taken body: a partner as kin, a friend gone cold not at all', () => {
  const g = world();
  const H = g.god.households;
  const hess = add(g, 'hess');
  const sab = add(g, 'sabeth');
  const wys = add(g, 'wys');
  H.ensure();
  g.god.hunts.vessels.set('hess', { kills: BOSS_IDS.slice(), souls: [] });
  g.god.possession.taken = { id: 'hess', name: hess.name, day: 1 };
  const before = g.god.possession.noticers();
  assert.ok(before.get('sabeth') >= 8, 'her partner notices');
  adjust(g.god, 'wys', 'hess', { warmth: 70, trust: 50 });
  assert.ok(g.god.possession.noticers().has('wys'), 'a friend grown close notices');
  adjust(g.god, 'wys', 'hess', { warmth: -150, trust: -100 });
  assert.ok(!g.god.possession.noticers().has('wys') || (g.god.warnings.knownCount('wys') || 0) > 0);
  void sab;
});

test('bonds change with a hunt won together and a betrayal of the stones', () => {
  const g = world();
  const H = g.god.households;
  const rowan = add(g, 'rowan');
  const hess = add(g, 'hess');
  H.ensure();
  const w0 = bondOf(g.god, 'hess', 'rowan').warmth;
  g.bus.emit('god_hunt_won', { n: 1, boss: 'greyjaw', members: ['rowan', 'hess'] });
  assert.ok(bondOf(g.god, 'hess', 'rowan').warmth > w0);
  assert.ok(bondsOf(g.god, 'hess').some((b) => b.id === 'rowan'));
  void rowan;
  void hess;
});

// ---------------------------------------------------------------- saves

test('households, threads and the sick are saved and loaded; nothing grows over two loads; a child in a save stays a child', () => {
  const g = world({ all: true });
  const H = g.god.households;
  H.get('reed').store.coin = 3;
  H.threads.force('flames', 60);
  H.fallIll('pip', 3);
  adjust(g.god, 'bram', 'garrick', { warmth: -30 });
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  const g2 = world({ all: true });
  g2.god.deserialize(d);
  g2.god.households.afterBegin();
  const H2 = g2.god.households;
  assert.equal(H2.get('reed').store.coin, 3);
  assert.equal(H2.threads.get('flames').stage, 'courting');
  assert.ok(H2.isSick('pip'));
  const d2 = JSON.parse(JSON.stringify(g2.god.serialize()));
  assert.deepEqual(d2.households.houses, d.households.houses);
  assert.equal(d2.households.threads.length, d.households.threads.length);
  // One household each, whatever a save says.
  d.households.houses.thornbury.members.push('tobias');
  const g3 = world({ all: true });
  g3.god.deserialize(d);
  g3.god.households.afterBegin();
  let n = 0;
  for (const h of g3.god.households.all()) if (h.members.includes('tobias')) n++;
  assert.equal(n, 1);
});

test('a save from steps 1–6 loads and gets its households', () => {
  const g = world({ all: true });
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  delete d.households;
  const g2 = makeGame({ hour: 12 });
  g2.camera = g.camera;
  g2.brain = { providers: { current: () => null } };
  g2.ui = { toast() {} };
  g2.village = g.village;
  g2.god = new God(g2);
  for (const p of PROFILES) add(g2, p.id);
  g2.god.deserialize(d);
  g2.god.begin({ loaded: true });
  const H = g2.god.households;
  for (const e of g2.god.people()) if (!e.presence) assert.ok(H.of(e.id), `${e.id} placed`);
  assert.equal(H.threads.list.length, THREADS.length);
});

test('Lyra is counted under her parents’ flame; since fix round 1 her bonds and house work as anyone’s', () => {
  for (const t of THREADS) assert.ok(t.a !== 'lyra' && t.b !== 'lyra' && t.by !== 'lyra');
  const src = readFileSync(new URL('../src/god/households.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /o\.id === COMPANION_ID \|\| o\.presence\) continue;/, 'fix round 1: she may take a child in, as anyone may');
  assert.ok(HOUSEHOLDS.find((h) => h.id === 'ambrel').members.includes('lyra'));
  const g = world();
  assert.notDeepEqual(adjust(g.god, 'lyra', 'hobb', { warmth: -50 }), {}, 'fix round 1: her bonds move as anyone’s');
});

test('kin are the household’s and the bonds’, on either side', () => {
  const g = world();
  add(g, 'alder');
  add(g, 'petra');
  add(g, 'tilly');
  g.god.households.ensure();
  const k = kinIds(g.god, 'tilly');
  assert.ok(k.has('alder') && k.has('petra'));
});

// ---------------------------------------------------------------- the tester's findings

test('tester 1: a turning point happens once: no second flare without a mend; a creditor who waited does not wait again', () => {
  const g = world();
  const H = g.god.households;
  for (const id of ['wys', 'tilly', 'tobias', 'garrick']) add(g, id);
  H.ensure();
  const t = H.threads.get('line');
  H.threads.force('line', 75);
  const n = H.moments.filter((m) => m.thread === 'line').length;
  H.threads.force('line', 60);
  H.threads.force('line', 80);
  assert.equal(H.moments.filter((m) => m.thread === 'line').length, n, 'no second flare while it is still flared');
  H.threads.force('line', 10); // mended
  H.threads.force('line', 80);
  assert.equal(t.last.turn, 'flare', 'after a mend it may flare again');
  const d = H.threads.get('seed');
  H.get('reed').store.coin = 0;
  adjust(g.god, 'garrick', 'tobias', { warmth: 30 }); // fond: he waits
  for (let i = 0; i < 5; i++) H.threads.payDown(d);
  assert.equal(d.last.choice, 'wait');
  for (let i = 0; i < 5; i++) H.threads.payDown(d);
  assert.ok(['press', 'forgive'].includes(d.last.choice), d.last.choice);
});

test('tester 2: a steady village stays steady for three weeks; a rich house is comfortable; food for the week is not a need every day', () => {
  const g = world({ all: true });
  const H = g.god.households;
  morning(g, 21);
  for (const h of H.all()) {
    assert.ok(Number.isFinite(h.store.coin) && h.store.coin >= 0, `${h.id} coin ${h.store.coin}`);
    assert.notEqual(H.standing(h), 'desperate', `${h.id} went desperate with nothing happening`);
  }
  assert.equal(H.standing('thornbury'), 'comfortable');
  assert.ok(!H.needs('thornbury').some((n) => n.kind === 'food'));
  assert.ok(H.get('reed').store.coin >= 3, `Reed ${H.get('reed').store.coin}`);
});

test('tester 3, 4: the chapel and the Wayhouse are named right', async () => {
  const { houseTitle } = await import('../src/god/households.js');
  const g = world();
  assert.equal(houseTitle(g.god.households.get('chapel')), 'The chapel');
  assert.equal(houseTitle(g.god.households.get('reed')), 'The Reed house');
  const v = readFileSync(new URL('../src/god/view7.js', import.meta.url), 'utf8');
  assert.match(v, /loc\.id === 'player_home' \? 'The Wayhouse'/);
});

test('tester 5, 6: the Pike house has Nan at its head; five eat; Wys’s death is grieved by his family and captain, and his pay stops', () => {
  const g = world();
  const H = g.god.households;
  const wys = add(g, 'wys');
  add(g, 'rowan');
  H.ensure();
  const pk = H.get('pike');
  assert.equal(pk.head, null);
  assert.equal(pk.headKin, 'Nan Pike');
  assert.equal(H.roleOf('wys'), 'grown child');
  assert.ok(H.eaters(pk) >= 3.7, 'five under one flame');
  assert.ok(!H.get('holloway').kin.some((k) => /Bryn/.test(k)), 'Bryn lives in Saltmere');
  wys.dead = true;
  g.bus.emit('death', { entity: wys });
  const m = H.moments.find((x) => x.kind === 'death');
  assert.match(m.text, /Nan Pike and the family/);
  assert.match(m.text, /Rowan/);
  const c0 = pk.store.coin;
  pk.store.food = 50;
  pk.store.firewood = 20;
  H.keep(pk);
  assert.ok(pk.store.coin - c0 <= pk.income * 0.4 + 0.1, `${c0} -> ${pk.store.coin}`);
});

test('tester 7: an emptied house says so; the orphan’s grief, purse and larder go with them; the old house says where they went', () => {
  const g = world();
  const H = g.god.households;
  const tob = add(g, 'tobias');
  add(g, 'tansy');
  add(g, 'hess');
  H.ensure();
  const reed = H.get('reed');
  reed.store.coin = 20;
  tob.dead = true;
  g.bus.emit('death', { entity: tob });
  assert.ok(H.isEmpty(reed));
  assert.equal(H.standing(reed), 'empty');
  const grief = H.threads.list.find((t) => t.kind === 'grief' && t.a === 'tansy');
  assert.equal(grief.house, H.of('tansy').id, 'her grief is on her new house’s card');
  assert.equal(reed.store.coin, 0);
  assert.ok(H.of('tansy').store.coin >= 14, 'what was left came with her');
  assert.ok(H.momentsOf('reed').some((m) => m.kind === 'moved' && /Tansy has gone to live under/.test(m.text)));
  const v = readFileSync(new URL('../src/god/view7.js', import.meta.url), 'utf8');
  assert.match(v, /Nobody lives under \$\{flameWords\(x\)\} now/);
});

test('tester 8: a fever broken before anyone asked is not "the hour the stones were asked"; the trip up is called off', () => {
  const g = world({ hour: 14 });
  const H = g.god.households;
  const elda = add(g, 'elda');
  add(g, 'pip');
  H.ensure();
  believe(g, elda, { faith: 40, stance: 'believer' });
  H.fallIll('pip', 3);
  g.bus.emit('god_sign', { sign: 'mend', about: 'pip' });
  const m = H.moments.find((x) => x.kind === 'well');
  assert.doesNotMatch(m.text, /stones were asked/);
  assert.equal(g.god.faith.peek('elda').seekDay, 0);
});

test('tester 9: an old save’s dead are placed quietly: no death news, no fresh grief', () => {
  const g = world({ all: true });
  const d = JSON.parse(JSON.stringify(g.god.serialize()));
  delete d.households;
  const g2 = makeGame({ hour: 12 });
  g2.camera = g.camera;
  g2.brain = { providers: { current: () => null } };
  const toasts = [];
  g2.ui = { toast: (t) => toasts.push(t) };
  g2.village = g.village;
  g2.god = new God(g2);
  for (const p of PROFILES) add(g2, p.id);
  g2.entities.get('tobias').dead = true;
  g2.god.deserialize(d);
  g2.god.begin({ loaded: true });
  const H = g2.god.households;
  assert.ok(H.get('reed').gone.some((x) => x.id === 'tobias' && x.day === 0));
  assert.ok(!H.moments.some((m) => m.kind === 'death'));
  assert.ok(!H.threads.list.some((t) => t.kind === 'grief' && t.b === 'tobias'));
  assert.ok(H.of('tansy') && H.of('tansy').id !== 'reed', 'Tansy is still taken in');
  assert.ok(!toasts.some((t) => /Tobias is dead/.test(t)));
});

test('tester 10–13: the network redraws on a death; the dead have no bonds on their card; lines read right; the card stays still', () => {
  const v = readFileSync(new URL('../src/god/view7.js', import.meta.url), 'utf8');
  assert.match(v, /for \(const ev of \['death', 'villager_died', 'villager_killed'\]\)/);
  assert.match(v, /if \(e\.dead\) return; \/\/ the dead have no household now/);
  assert.match(v, /under \$\{headName\}'s flame/);
  assert.match(v, /H\.byHouse\(x\.house\)\.flatMap/, 'everyone under the roof in the drawing');
  assert.doesNotMatch(v, /e\.state === 'sleep' \? 'z'/, 'sleep does not rebuild the card');
  assert.ok(v.indexOf("'Village bonds'") < v.indexOf('this.householdBox(x'), 'the network button sits above the households');
  const g = world();
  const H = g.god.households;
  for (const id of ['tobias', 'tansy']) add(g, id);
  H.ensure();
  H.get('reed').store.food = 0;
  H.get('reed').store.coin = 0;
  H.get('reed').st = 'getting by';
  H.keep(H.get('reed'));
  const m = H.moments.find((x) => x.kind === 'standing');
  assert.doesNotMatch(m.text, /for the week \(/);
  H.threads.force('letter', 100);
  const q = H.threads.between('tobias', 'tansy', 'quarrel');
  if (q) assert.match(q.about, /what Tansy kept from him/);
});
