// Family threads (god game, step 7; DESIGN §49.2). `god.households.threads`.
//
// Each household carries a few threads the game runs every morning by offline rules: a
// quarrel that heats and cools (hard times heat it, warmth cools it), a match being made, a
// debt paid down from the purse (or called in), a secret that presses to come out, a grief
// that eases. At a turning point (a quarrel flares or mends, a match is spoken for, a debt is
// called in or paid, a secret comes out, a grief eases) the game offers a bounded choice:
// offline, the person's nature and the bond decide; with Claude reachable and the minds'
// budget free, ONE call may choose among the same options and give the words. The game
// applies the consequences (bonds, the purse, the household) whatever the answer.
//
//   Thread    { id, house, kind, a, b, by?, about, heat, owed?, overdue?, stage, flared?, last? }
//   divide(h, a, b, about)   a family divided: the quarrel between them heats (made if none)
//   grieve(id, deadId, depth)
//   force(id, heat)          tests and the browser check: set a thread's heat (the next morning turns it)
//   calls                    Claude calls made (tests, the report)

import { STAGES } from './households_data.js';
import { shortName } from './names.js';
import { bondOf, adjust, setTag } from './kin.js';
import { bentOf } from './backstories.js';
import { REACT_LIMIT_MS } from './reactions.js';
import { COMPANION_ID } from '../core/constants.js';
import { pronoun } from '../ai/village_life/errands_data.js';

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const FLARE_AT = 70;
export const MEND_AT = 25;
export const COURT_AT = 50;
export const CALL_IN_DAYS = 5;
export const PAY_A_DAY = 2;
export const EASED_AT = 20;

// The choices at each turning point (the game applies them).
export const CHOICES = Object.freeze({
  flare: ['harsh words', 'cold silence', 'reach out'],
  spoken: ['join flames', 'wait'],
  called: ['press', 'forgive', 'wait'],
  out: ['confess', 'found out'],
});

export function stageOf(t) {
  const rows = STAGES[t.kind] || [[0, '']];
  if (t.kind === 'debt') return t.owed > 0 ? 'owed' : 'paid';
  if (t.kind === 'quarrel' && t.mended && t.heat < 40) return 'mended';
  for (const [at, name] of rows) if (t.heat >= at) return name;
  return rows[rows.length - 1][1];
}

function sayOver(e, text) {
  if (!text || !e) return;
  safe(() => (typeof e.say === 'function' ? e.say(text, { kind: 'say' }) : e.behavior?.say?.(text, { force: true })));
}

export class Threads {
  constructor(H) {
    this.H = H;
    this.god = H.god;
    this.game = H.god.game;
    this.list = [];
    this.calls = 0;
    this.inFlight = 0;
  }

  seed(rows) {
    this.list = rows.map((r) => ({ ...r, heat: r.heat ?? 30, owed: r.owed ?? 0, overdue: 0, flared: false, stage: '', last: null }));
    for (const t of this.list) t.stage = stageOf(t);
  }

  get(id) {
    return this.list.find((t) => t.id === id) || null;
  }

  ofHouse(hid) {
    return this.list.filter((t) => t.house === hid && this.live(t));
  }

  ofPerson(id) {
    return this.list.filter((t) => (t.a === id || t.b === id || t.by === id) && this.live(t));
  }

  // A thread runs only while its people are in the world (a bare test world has a few).
  live(t) {
    const a = this.H.entity(t.a);
    if (!a || !this.H.alive(a)) return false;
    if (t.kind === 'grief') return true;
    const b = t.b && this.H.entity(t.b);
    return !t.b || (!!b && this.H.alive(b));
  }

  name(id) {
    const e = this.H.entity(id);
    return e ? shortName(e) : id ? id[0].toUpperCase() + id.slice(1) : 'someone';
  }

  stress(t) {
    const h = this.H.get(t.house) || this.H.of(t.a);
    const st = h ? h.st || this.H.standing(h) : 'getting by';
    return st === 'desperate' ? 6 : st === 'struggling' ? 3 : st === 'comfortable' ? -1 : 0;
  }

  warmthOf(t) {
    if (!t.b) return 0;
    return ((bondOf(this.god, t.a, t.b)?.warmth || 0) + (bondOf(this.god, t.b, t.a)?.warmth || 0)) / 2;
  }

  between(a, b, kind) {
    return this.list.find((t) => t.kind === kind && ((t.a === a && t.b === b) || (t.a === b && t.b === a))) || null;
  }

  divide(h, a, b, about) {
    if (!a || !b || a === b) return null;
    let t = this.between(a, b, 'quarrel');
    if (!t) {
      t = { id: `div_${a}_${b}`, house: h?.id || this.H.of(a)?.id || null, kind: 'quarrel', a, b, about, heat: 40, owed: 0, overdue: 0, flared: false, stage: '', last: null };
      this.list.push(t);
    }
    this.bump(t, 22);
    adjust(this.god, a, b, { warmth: -5, trust: -4 }, about);
    adjust(this.god, b, a, { warmth: -4, trust: -2 }, about);
    return t;
  }

  grieve(id, deadId, depth) {
    let t = this.list.find((x) => x.kind === 'grief' && x.a === id && x.b === deadId);
    if (!t) {
      t = { id: `grief_${id}_${deadId}`, house: this.H.of(id)?.id || null, kind: 'grief', a: id, b: deadId, about: this.name(deadId), whom: this.name(deadId), heat: 0, owed: 0, overdue: 0, flared: false, stage: '', last: null };
      this.list.push(t);
    }
    t.heat = Math.max(t.heat, clamp(depth, 0, 100));
    t.stage = stageOf(t);
    return t;
  }

  // Heat moves; a crossing turns the thread (at once, the same way a morning does).
  bump(t, n) {
    const was = t.heat;
    t.heat = clamp(t.heat + n, 0, 100);
    this.turns(t, was);
  }

  force(id, heat) {
    const t = this.get(id);
    if (!t) return null;
    const was = t.heat;
    t.heat = clamp(heat, 0, 100);
    this.turns(t, was);
    return t;
  }

  // ---------------------------------------------------------------- mornings

  morning() {
    for (const t of this.list) {
      if (!this.live(t) || t.pending || t.done) continue;
      const was = t.heat;
      const r = this.H.rand;
      if (t.kind === 'quarrel') {
        t.heat = clamp(t.heat + this.stress(t) + (r() * 8 - 4) - 2 - this.warmthOf(t) / 40 - (t.flared && t.heat >= FLARE_AT ? 4 : 0), 0, 100);
      } else if (t.kind === 'match') {
        if (t.heat < 100) {
          const grieving = this.list.some((g) => g.kind === 'grief' && (g.a === t.a || g.a === t.b) && g.heat >= 60);
          const q = this.between(t.a, t.b, 'quarrel');
          const by = t.by && this.H.alive(this.H.entity(t.by)) ? 1.5 : 0;
          t.heat = grieving ? t.heat : clamp(t.heat + 0.8 + by * 0.55 + (this.warmthOf(t) - 40) / 40 + r() * 1.2 - (q ? q.heat / 30 : 0), 0, 100);
        }
      } else if (t.kind === 'debt') {
        this.payDown(t);
      } else if (t.kind === 'secret') {
        if (t.heat < 100) t.heat = clamp(t.heat + 2 + Math.max(0, this.stress(t)) + r() * 2, 0, 100);
      } else if (t.kind === 'grief') {
        const h = this.H.get(t.house);
        const held = h && this.H.grown(h).length > 1 ? 1 : 0;
        t.heat = clamp(t.heat - 1 - held * 0.5 - (this.stress(t) < 0 ? 0.5 : 0) - (t.heat >= 60 ? 1.5 : 0), 0, 100);
      }
      this.turns(t, was);
    }
  }

  payDown(t) {
    if (!(t.owed > 0)) return;
    const from = this.H.of(t.a);
    const to = this.H.of(t.b);
    if (from && from.store.coin >= PAY_A_DAY + 10) {
      const n = Math.min(PAY_A_DAY, t.owed);
      this.H.spend(from, n, 'debt');
      if (to) this.H.deposit(to, n, 'debt repaid');
      t.owed -= n;
      t.overdue = 0;
      if (t.owed <= 0) this.turn(t, 'paid');
    } else {
      t.overdue = (t.overdue || 0) + 1;
      if (t.overdue >= CALL_IN_DAYS) this.turn(t, 'called');
    }
  }

  // The crossings that make a turning point.
  turns(t, was) {
    if (t.mended && t.heat >= 40) t.mended = false;
    t.stage = stageOf(t);
    if (t.pending) return;
    if (t.kind === 'quarrel') {
      // A flare happens once; it can flare again only after it has mended (tester, step 7).
      if (!t.flared && was < FLARE_AT && t.heat >= FLARE_AT) this.turn(t, 'flare');
      else if (t.flared && was > MEND_AT && t.heat <= MEND_AT) this.turn(t, 'mend');
    } else if (t.kind === 'match') {
      if (was < COURT_AT && t.heat >= COURT_AT) this.turn(t, 'courting');
      if (was < 100 && t.heat >= 100) this.turn(t, 'spoken');
    } else if (t.kind === 'secret') {
      if (was < 100 && t.heat >= 100) this.turn(t, 'out');
    } else if (t.kind === 'grief') {
      if (was > EASED_AT && t.heat <= EASED_AT) this.turn(t, 'eased');
    }
  }

  // ---------------------------------------------------------------- turning points

  offlineChoice(t, turn) {
    const wAB = bondOf(this.god, t.a, t.b)?.warmth || 0;
    const wBA = bondOf(this.god, t.b, t.a)?.warmth || 0;
    if (turn === 'flare') return bentOf(t.a, 'proud') >= 0.5 ? 'cold silence' : wAB >= 50 ? 'reach out' : 'harsh words';
    if (turn === 'spoken') return wAB >= 70 && wBA >= 70 ? 'join flames' : 'wait';
    if (turn === 'called' && t.waited) return wBA >= 40 ? 'forgive' : 'press';
    if (turn === 'called') return wBA >= 60 ? 'wait' : bentOf(t.b, 'ambitious') >= 0.5 || (this.H.of(t.b)?.store.coin ?? 99) < 20 ? 'press' : wBA >= 40 ? 'forgive' : 'press';
    if (turn === 'out') return wAB >= 80 ? 'confess' : 'found out';
    return null;
  }

  // Who makes the choice at a turn: the one who flares, the creditor, the one who kept it.
  chooser(t, turn) {
    if (turn === 'called') return t.b;
    if (turn === 'spoken') return t.a;
    return t.a;
  }

  turn(t, turn) {
    // A creditor who waited once does not wait again: they press or forgive (tester, step 7).
    const options = turn === 'called' && t.waited ? ['press', 'forgive'] : CHOICES[turn] || null;
    const offline = options ? this.offlineChoice(t, turn) : null;
    const who = this.H.entity(this.chooser(t, turn));
    const provider = this.game.brain?.providers?.current?.() || null;
    const M = this.god.minds;
    const prompt = this.promptOf(t, turn);
    if (!provider || !who || !M || M.budgetLeft() <= 0 || this.inFlight >= 3) return this.apply(t, turn, offline, 'offline');
    M.started.push(M.now());
    M.calls++;
    this.calls++;
    this.inFlight++;
    t.pending = { turn, offline };
    const rules = 'You write the inner life of one person in a village family in the world of Halcyre (a village game). Answer only with JSON. Plain words, no stage directions: one short sentence of thought and at most one short sentence said aloud. The game decides what happens; you choose only among the options given.';
    const task = `You are ${who.name}, of Hearthvale${who.profile?.role ? ` (${who.profile.role})` : ''}. ${prompt}${options ? ` Choose one: ${options.map((o) => `"${o}"`).join(', ')}.` : ''}`;
    const schema = { type: 'object', properties: { ...(options ? { choice: { type: 'string', enum: options } } : {}), thought: { type: 'string' }, say: { type: 'string' } }, required: [...(options ? ['choice'] : []), 'thought', 'say'], additionalProperties: false };
    const done = (j) => {
      this.inFlight = Math.max(0, this.inFlight - 1);
      if (!t.pending) return; // resolved already (a load)
      t.pending = null;
      const choice = options && j && options.includes(j.choice) ? j.choice : offline;
      const thought = j ? String(j.thought || '').trim().slice(0, 240) : '';
      const say = j ? String(j.say || '').trim().slice(0, 140) : '';
      this.apply(t, turn, choice, j && (thought || say || (options && options.includes(j.choice))) ? 'claude' : 'offline', { thought, say });
    };
    return Promise.race([Promise.resolve().then(() => provider.complete({ rules, task, schema, tier: 'quick' })), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), REACT_LIMIT_MS))])
      .then((raw) => done(typeof raw === 'string' ? JSON.parse(raw) : raw))
      .catch(() => done(null));
  }

  promptOf(t, turn) {
    const A = this.name(t.a);
    const B = t.b ? this.name(t.b) : '';
    const about = t.about || '';
    if (turn === 'flare') return `The old quarrel with ${B} over ${about} has flared up today, in front of people.`;
    if (turn === 'mend') return `You and ${B} have made up after the quarrel over ${about}.`;
    if (turn === 'courting') return `You and ${B} are courting now; ${about}.`;
    if (turn === 'spoken') return `You and ${B} have come to it: whether to join your flames at the altar.`;
    if (turn === 'called') return `${A} has owed you ${t.owed} coin for days (${about}) and has not paid. Your own house needs it.`;
    if (turn === 'paid') return `${A} has paid you back the last of the debt (${about}).`;
    if (turn === 'out') return `What you kept from ${B} (${about}) cannot stay hidden any longer.`;
    if (turn === 'eased') return `Your grief for ${t.whom || B || about} has eased a little today, for the first time.`;
    return about;
  }

  // The game applies a turning point.
  apply(t, turn, choice, by = 'offline', words = {}) {
    const H = this.H;
    const A = this.name(t.a);
    const B = t.b ? this.name(t.b) : '';
    const h = H.get(t.house) || H.of(t.a);
    let text = '';
    if (turn === 'flare') {
      t.flared = true;
      if (choice === 'harsh words') {
        adjust(this.god, t.a, t.b, { warmth: -10, trust: -4 }, 'a quarrel flared');
        adjust(this.god, t.b, t.a, { warmth: -10, trust: -4 }, 'a quarrel flared');
        text = `${A} and ${B} had it out over ${t.about}. Hard words, in front of everyone.`;
      } else if (choice === 'cold silence') {
        adjust(this.god, t.a, t.b, { warmth: -5, trust: -8 }, 'not speaking');
        adjust(this.god, t.b, t.a, { warmth: -5, trust: -8 }, 'not speaking');
        text = `${A} and ${B} are not speaking: ${t.about}.`;
      } else {
        adjust(this.god, t.a, t.b, { warmth: -3 }, 'a quarrel flared');
        t.heat = clamp(t.heat - 25, 0, 100);
        text = `It flared between ${A} and ${B} over ${t.about}, and ${A} reached out before it set.`;
      }
    } else if (turn === 'mend') {
      t.flared = false;
      t.mended = true;
      adjust(this.god, t.a, t.b, { warmth: 8, trust: 5 }, 'made it up');
      adjust(this.god, t.b, t.a, { warmth: 8, trust: 5 }, 'made it up');
      text = `${A} and ${B} have made it up (${t.about}).`;
    } else if (turn === 'courting') {
      setTag(this.god, t.a, t.b, 'crush');
      setTag(this.god, t.b, t.a, 'crush');
      adjust(this.god, t.a, t.b, { warmth: 6, trust: 4 }, 'courting');
      adjust(this.god, t.b, t.a, { warmth: 6, trust: 4 }, 'courting');
      text = `${A} and ${B} are courting, and the whole village knows it.${t.by && H.alive(H.entity(t.by)) ? ` ${this.name(t.by)} is very pleased with ${pronoun(t.by, 'him') === 'them' ? 'themselves' : `${pronoun(t.by, 'him')}self`.replace('herself', 'herself').replace('himself', 'himself')}.` : ''}`;
    } else if (turn === 'spoken') {
      if (choice === 'join flames') {
        for (const [x, y] of [[t.a, t.b], [t.b, t.a]]) {
          setTag(this.god, x, y, 'crush', false);
          setTag(this.god, x, y, 'partner');
          adjust(this.god, x, y, { warmth: 8, trust: 8 }, 'joined flames');
        }
        const merged = this.join(t.a, t.b);
        text = `${A} and ${B} will join flames at the altar${merged ? `: one ${merged.flame} flame now, under one roof` : ''}.`;
        t.done = true;
      } else {
        t.heat = 85;
        text = `${A} and ${B} are not ready to join flames yet.`;
      }
    } else if (turn === 'called') {
      if (choice === 'forgive') {
        const owed = t.owed;
        t.owed = 0;
        adjust(this.god, t.a, t.b, { warmth: 15, trust: 10 }, 'forgave the debt');
        text = `${B} forgave ${A} the debt (${owed} coin).`;
      } else if (choice === 'wait') {
        t.overdue = 0;
        t.waited = true;
        adjust(this.god, t.a, t.b, { warmth: 4 }, 'waits for the debt');
        text = `${B} will wait for what ${A} owes.`;
      } else {
        t.overdue = 0;
        const from = H.of(t.a);
        const n = from ? Math.min(t.owed, Math.floor(from.store.coin)) : 0;
        if (n > 0) {
          H.spend(from, n, 'debt called in');
          const to = H.of(t.b);
          if (to) H.deposit(to, n, 'debt called in');
          t.owed -= n;
        }
        adjust(this.god, t.a, t.b, { warmth: -8, trust: -6 }, 'called in the debt');
        this.divide(H.of(t.b), t.b, t.a, `the debt (${t.about})`);
        text = `${B} has called in ${A}'s debt${n ? `: ${n} coin taken from a thin purse` : ', and there is nothing to take'}.`;
      }
      t.stage = stageOf(t);
    } else if (turn === 'paid') {
      adjust(this.god, t.b, t.a, { trust: 8, warmth: 4 }, 'paid back');
      text = `${A} has paid ${B} the last of what was owed.`;
    } else if (turn === 'out') {
      t.done = true;
      if (choice === 'confess') {
        adjust(this.god, t.b, t.a, { trust: -4, warmth: 2 }, 'told the truth');
        text = `${A} told ${B} what had been kept from ${pronoun(t.b, 'him')}: ${t.about}.`;
      } else {
        adjust(this.god, t.b, t.a, { trust: -15, warmth: -6 }, 'found out');
        const q = this.divide(h, t.b, t.a, `what ${A} kept from ${pronoun(t.b, 'him')}`);
        if (q) q.heat = Math.max(q.heat, 45);
        text = `${B} found out what ${A} kept: ${t.about}.`;
      }
    } else if (turn === 'eased') {
      text = `${A}'s grief for ${t.whom || B || t.about} has eased a little.`;
    }
    t.stage = stageOf(t);
    t.last = { day: H.today, turn, choice: choice || null, text, by };
    const who = H.entity(this.chooser(t, turn));
    if (who && (words.thought || words.say)) {
      this.god.thoughts?.set(who.id, { id: who.id, feeling: 'family', thought: words.thought || '', say: words.say || '', by, kind: 'family', about: t.id, t: this.game.clock?.t ?? 0 });
      if (words.say && who.id !== COMPANION_ID) sayOver(who, words.say);
    }
    H.moment(h, t, turn === 'flare' ? 'flare' : turn, text, t.a, by, { choice: choice || null, thought: words.thought || '' });
    return t;
  }

  // Two who join flames live under one: the lodger's flame goes into the other's house, or
  // the smaller house into the larger. Children come with their parent.
  join(a, b) {
    const H = this.H;
    const ha = H.of(a);
    const hb = H.of(b);
    if (!ha || !hb || ha === hb) return ha || null;
    let into = hb;
    let from = ha;
    if (hb.tenure === 'lodges' || (ha.tenure !== 'lodges' && H.members(ha).length > H.members(hb).length)) {
      into = ha;
      from = hb;
    }
    if (from.members.length !== 1 && from.tenure !== 'lodges') {
      // A house with others in it keeps its flame; only the one joining moves.
      const mover = from.members.includes(a) ? a : b;
      from.members = from.members.filter((m) => m !== mover);
      into.members.push(mover);
      into.sleeps[mover] = into.house;
      H.fixHead(from);
      return into;
    }
    for (const m of from.members) {
      into.members.push(m);
      if (from.house !== into.house) into.sleeps[m] = into.house;
    }
    for (const k of ['coin', 'food', 'firewood']) into.store[k] = Math.round((into.store[k] + from.store[k]) * 10) / 10;
    into.store.tools.push(...from.store.tools);
    into.store.things.push(...from.store.things);
    into.joined.push(from.flame);
    into.income += from.income;
    from.members = [];
    from.head = null;
    from.joinedInto = into.id;
    H.houses.delete(from.id);
    for (const th of this.list) if (th.house === from.id) th.house = into.id;
    return into;
  }

  // Calls in flight when a game is saved are decided as the rules would decide them.
  check() {
    for (const t of this.list) if (t.pending) {
      const p = t.pending;
      t.pending = null;
      this.apply(t, p.turn, p.offline, 'offline');
    }
  }

  pump() {}

  serialize() {
    return this.list.map((t) => ({ id: t.id, house: t.house, kind: t.kind, a: t.a, b: t.b, by: t.by, whom: t.whom, about: t.about, heat: Math.round(t.heat * 10) / 10, owed: t.owed, overdue: t.overdue, flared: t.flared, mended: !!t.mended, waited: !!t.waited, done: !!t.done, last: t.last, pending: t.pending ? { turn: t.pending.turn, offline: t.pending.offline } : null }));
  }

  deserialize(rows) {
    if (!Array.isArray(rows)) return;
    const kinds = new Set(['quarrel', 'match', 'debt', 'secret', 'grief']);
    this.list = rows
      .filter((r) => r && typeof r.id === 'string' && kinds.has(r.kind) && typeof r.a === 'string')
      .map((r) => ({ id: r.id, house: typeof r.house === 'string' ? r.house : null, kind: r.kind, a: r.a, b: typeof r.b === 'string' ? r.b : null, by: typeof r.by === 'string' ? r.by : undefined, whom: typeof r.whom === 'string' ? r.whom.slice(0, 40) : undefined, about: String(r.about || '').slice(0, 160), heat: clamp(Number(r.heat) || 0, 0, 100), owed: Math.max(0, Number(r.owed) || 0), overdue: Math.max(0, Number(r.overdue) || 0), flared: !!r.flared, mended: !!r.mended, waited: !!r.waited, done: !!r.done, last: r.last && typeof r.last.text === 'string' ? r.last : null, pending: r.pending && typeof r.pending.turn === 'string' ? r.pending : null, stage: '' }));
    for (const t of this.list) t.stage = stageOf(t);
  }
}
