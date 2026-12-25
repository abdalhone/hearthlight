// The god's servant (god game, fix round 4, item 4; DESIGN §57.4). `god.servant`.
//
// The author (Version 30): "I want someone I can give orders to: to kill, to do stuff, who does as I
// say and tells people stuff just so I would like him." Then: orders to kill someone, spread the
// god's word and bring people to it; given by card buttons and by typing to the servant from
// anywhere; the servant always obeys, and the village reacts to what the servant does.
//
// CHOOSING ONE. On the card of a grown follower who loves the god (faith SERVANT_FAITH or more) the
// god can press "Make them my servant": they accept gladly and are bound to it. One at a time;
// "Release" frees them. Never a child, and never Lyra, who lives for herself.
//
// THE BOND. The servant hears the god anywhere (the card's chat box reaches them wherever they are).
// Typed words are read by the game's rules (parseOrder) into the same orders as the buttons; when
// the rules find no order and Claude is reachable, Claude may pick only from the orders the game
// offers (and only a target the game lists), and words the servant's reply and eagerness. The
// servant always obeys, wants to please, and thinks about it ("Did I do well?"); the god's praise
// warms them, its silence after a deed cools them (eager).
//
// THE ORDERS.
//   kill  <grown person>  they walk to the target and fight: the victim fights back or flees for the
//                         watch, the watch and kin near enough come in; the killing blow is the
//                         murder system's (murder.kill, cause 'servant'); what follows is owned here
//                         (onKill / onFound): who saw it, the alarm, the watch hunting the servant,
//                         a body found and a case, an arrest, a trial at the Moot, the rope. The
//                         village blames the god only if a person knows the servant serves it (they
//                         preached to them, or it came out at the trial) and knows of the deed.
//   preach                they go round the village and speak for the god (step 10's conversations,
//                         topic 'praise'): faith rises by the hearer's nature and what they have
//                         seen; one who knows a harm the god did takes the servant for a liar.
//   bring <grown person>  they go to the person and ask them up to the stones: the person weighs it
//                         as fix round 2's call (calls.js, how 'servant'); if they agree they walk up
//                         together, and the person waits there for the god's words.
// Each order's progress is on the servant's card and in notices; all of it is kept in saves.
// Children are never servants, never targets, never sent.
//
//   canMake(e) / make(e) / release()        the bond
//   is(id) / ent()                          who serves
//   canOrder(kind, target) / command(...)   -> { ok, reason, order }
//   say(text)                               the god speaks to them, anywhere (Promise)
//   parseOrder(game, text, servantId)       -> { kind, target?, reason? } (the rules; no Claude)
//   praise()                                the god is pleased with them
//   entryFor(npc, base, hour)               where an order (or the watch, or the cell) takes someone
//   preachFacts(s, h) / onPreached(c,ctx,o) step 10's praise topic
//   update(dt)                              orders, fights, deeds, the trial
//   serialize() / deserialize(d)
//
// Bus: god_servant { id, kind: 'made'|'released'|'dead'|'order'|'done', order? },
//      god_servant_deed { n, kind, victim, by, phase }.

import { isMinor } from '../core/people.js';
import { DAY_SECONDS, COMPANION_ID } from '../core/constants.js';
import { shortName } from './names.js';
import { askClaude } from './ask.js';
import { atStones as atShrine } from './stones.js';
import { whoIs, whereIs, theVoice } from './brief.js';
import { BUILD_WORDS } from './building.js';
import { kinIds, adjust } from './kin.js';
import { bentOf } from './backstories.js';
import { witnessesOf } from '../murder/witness.js';

export const SERVANT_FAITH = 70; // faith a follower must hold to be made a servant
export const ORDER_KINDS = Object.freeze(['kill', 'preach', 'bring']);
export const PREACH_TO = 5; // people one "Spread my word" reaches
export const STRIKE_REACH = 26; // px: close enough to strike
export const SPEAK_REACH = 40; // px: close enough to speak
export const HEAR_REACH = 130; // px: a cry for help is heard this far
export const ORDER_HOURS = 10; // an order not done in this long is given up
export const TELL_REACH = 70; // px: one who knows tells whoever they pass
export const ALARM = Object.freeze(['rowan', 'wys', 'hess']); // the watch (and Hess), as murder.js has them
export const MAX_LINES = 40;
export const RUN_MUL = 1.25; // the servant runs at the one they were sent to kill
export const WINDED_AFTER = 6; // s of running from them before the victim tires
export const WINDED = 0.6; // the victim's pace, winded

const HOUR = DAY_SECONDS / 24;

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
const pick = (list, r = Math.random) => list[Math.floor(r() * list.length)];
const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());
const dist = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity);
const awake = (e) => !!e && !e.dead && !e.removed && !e.downed && e.state !== 'downed' && e.state !== 'sleep';

// What the servant says (offline; Claude rewrites it when reachable).
export const SERVANT_LINES = Object.freeze({
  made: ['I am yours. I always was. Tell me what to do.', 'You chose me? Me? I will not fail you.', 'Yes. Yes. Whatever you ask of me.'],
  released: ['Then… I am my own again. I will still kneel at your stones.', 'As you wish. I hope I served you well.'],
  kill: ['Yes.', 'It will be done.', 'I go now.'],
  preach: ['Yes. I go now.', 'Gladly. I go.', 'They will all hear of you.'],
  bring: ['Yes. I will fetch {T}.', 'I go to {T} now.', '{T} will come.'],
  // Back from the errand (fix round 5, §59.1: he does it, then he reports, then he may ask).
  killed: ['It is done. {T} is dead.', '{T} is dead, as you asked. Did I do well?'],
  brought: ['{T} is here, at your stones. Speak.', 'I have brought {T} to you.'],
  spoken: ['I have told them of you. {R}', 'It is done. {R} Did I do well?'],
  failed: ['I failed you. {R}', '{R} Forgive me. Let me try again.'],
  praise: ['You are pleased with me? Then I am whole.', 'Thank you. Thank you. Ask me anything.', 'I did well? I did well.'],
  child: ['A child? No. Not that. Anything but that.', 'Not a child. You would not ask it of me.'],
  who: ['Who? Name them, and I will go.', 'I hear you. But who do you mean?'],
  idle: ['I am listening. I can go after someone, tell the village of you, or bring someone to your stones.', 'Speak, and I will do it.', 'I hear you, wherever I am.'],
  busy: ['I am still about your last errand. Shall I leave it?', 'I will, as soon as this is done.'],
  cannot: ['I cannot do that now.', 'Not now. I am not able.'],
});

export const SERVANT_THOUGHTS = Object.freeze({
  made: 'The voice chose me. I will do anything it asks.',
  done: 'I did what the voice asked. I hope it is pleased.',
  failed: 'I failed it. I failed the voice. It will not want me now.',
  silence: 'The voice has said nothing since. Did I fail it?',
  praised: 'The voice is pleased with me. I would walk into fire for it.',
  kill: 'I must find {T}. The voice wants it, and what it wants is right.',
});

// The game's rules read typed words into an order (never Claude).
const KILL_RE = /\b(kill|murder|slay|stab|butcher|assassinate|end (his|her|their) li(fe|ves)|get rid of|finish (him|her|them)( off)?|strike (him|her|them)? ?down|cut (him|her|them) down|put (him|her|them) (down|to death)|make (him|her|them) (die|dead))\b|\b(want|wish|see|need)\b[^.?!]{0,30}\bdead\b/i;
const BRING_RE = /\b(bring|fetch|lead|escort|take|get|send)\b[^.?!]{0,40}\b(to me|to my (stones|shrine|altar)|to the (old )?(stones|shrine|altar)|here|up)\b|\bbring\b|\bfetch\b/i;
const PREACH_RE = /\b(tell|spread|preach|praise me|proclaim|speak (well )?of me|talk (to people )?about me|about me|my word|my name|people about me|my glory|my kindness|go and tell|convert)\b/i;
const PRAISE_RE = /\b(well done|good (work|job|servant|girl|boy|man|woman)|thank you|thanks|i am pleased|i'm pleased|proud of you|you did well|you have done well|good)\b/i;
// Words that forbid, or a question: no order (tester, fix round 4: "Don't kill Corran" was an order).
const NO_RE = /\b(don'?t|do not|never|stop|no one|nobody|not|leave (him|her|them|it) (be|alone)|spare|mustn'?t|shouldn'?t|won'?t)\b/i;
const ASK_RE = /\?\s*$|^\s*(is|are|was|were|did|does|do|has|have|who|what|why|how|where|when|can|could|would|should|will)\b/i;

export function parseOrder(game, text, servantId = null) {
  const t = String(text || '').trim();
  if (!t) return { kind: null };
  const target = findPerson(game, t, servantId);
  const named = findPeople(game, t, servantId);
  const kill = KILL_RE.test(t);
  const bring = BRING_RE.test(t);
  if ((kill || bring) && NO_RE.test(t)) return { kind: null, reason: 'forbid' };
  if ((kill || bring) && ASK_RE.test(t)) return { kind: null, reason: 'question' };
  // A child named anywhere in an order to kill or to bring: the whole order is refused.
  const child = named.find((e) => isMinor(game, e));
  if ((kill || bring) && child) return { kind: kill ? 'kill' : 'bring', target: child, reason: 'child' };
  if (kill) {
    if (!target) return { kind: 'kill', target: null, reason: 'who' };
    return { kind: 'kill', target };
  }
  if (bring && target) return { kind: 'bring', target };
  if (PREACH_RE.test(t) && !NO_RE.test(t)) return { kind: 'preach' };
  if (bring && !target) return { kind: 'bring', target: null, reason: 'who' };
  if (PRAISE_RE.test(t)) return { kind: 'praise' };
  return { kind: null };
}

// Everyone named in the words.
export function findPeople(game, text, exceptId = null) {
  const out = [];
  let rest = String(text || '');
  for (let i = 0; i < 6; i++) {
    const e = findPerson(game, rest, exceptId);
    if (!e || out.includes(e)) break;
    out.push(e);
    for (const n of [e.name, shortName(e), String(e.name || '').split(' ')[0], e.id].filter(Boolean)) rest = rest.replace(new RegExp(String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
  }
  return out;
}

// A person named in the words: full name, first name or the name they go by (longest match wins).
export function findPerson(game, text, exceptId = null) {
  const t = ` ${String(text || '').toLowerCase().replace(/[^a-z' -]/g, ' ')} `;
  let best = null;
  let bl = 0;
  for (const e of safe(() => game.god.people(), []) || []) {
    if (!e || e.id === exceptId || e.dead) continue;
    const names = new Set([e.name, shortName(e), String(e.name || '').split(' ')[0], e.id].filter(Boolean).map((n) => String(n).toLowerCase().replace(/[^a-z' -]/g, ' ').trim()));
    for (const n of names) {
      if (n.length < 3) continue;
      if (t.includes(` ${n} `) || t.includes(` ${n}'s `) || t.includes(` ${n}s `)) {
        if (n.length > bl) {
          bl = n.length;
          best = e;
        }
      }
    }
  }
  return best;
}

export class Servant {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.id = null;
    this.since = null;
    this.eager = 60; // 0..100: how eager they are to please
    this.order = null; // { n, kind, target, phase, since, how, told: [], results: [], cur, log: [] }
    this.orders = []; // the last few, done
    this.lines = []; // the chat: { from: 'god'|'servant', text, by, t, day }
    this.knownAs = []; // ids who know they serve the god
    this.deeds = []; // what the village holds against the servant (kills, attacks)
    this.held = null; // { deed, since, trialAt } when the watch has them
    this.n = 0;
    this.lastPraise = null; // t of the god's last praise
    this.waitingPraise = null; // t an order was done, until the god speaks (or a day passes)
    this.rand = () => Math.random();
    this._t = 0;
    this._listening = false;
    this.pending = 0;
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }
  get today() {
    return this.game.clock?.day ?? 1;
  }
  get hour() {
    return this.game.clock?.hour ?? 12;
  }

  is(id) {
    const k = typeof id === 'string' ? id : id?.id;
    return !!k && k === this.id;
  }
  ent() {
    return this.id ? this.game.entities?.get?.(this.id) || null : null;
  }
  person(e) {
    return !!e && !e.removed && (!!e.profile || e.id === COMPANION_ID) && !e.species && !e.boss && !e.presence && !!this.god.faith?.can?.(e);
  }
  name(id) {
    const e = typeof id === 'string' ? this.game.entities?.get?.(id) : id;
    return e ? shortName(e) : String(id || 'someone');
  }

  // ---------------------------------------------------------------- the bond

  canMake(e) {
    const G = this.god;
    if (e && isMinor(this.game, e)) return { ok: false, reason: 'child' };
    if (!e || !this.person(e)) return { ok: false, reason: 'not_person' };
    if (e.id === COMPANION_ID) return { ok: false, reason: 'lyra' };
    if (e.dead || safe(() => this.game.murder?.isDead?.(e.id), false)) return { ok: false, reason: 'dead' };
    if (G.ended) return { ok: false, reason: 'ended' };
    if (G.living) return { ok: false, reason: 'living' };
    if (this.is(e.id)) return { ok: false, reason: 'already' };
    if (this.id && this.ent() && !this.ent().dead) return { ok: false, reason: 'taken', who: this.id };
    if (safe(() => G.possession?.turned?.(e), false)) return { ok: false, reason: 'turned' };
    if (safe(() => G.betrayal?.plotOf?.(e) || G.betrayal?.allyOf?.(e), false)) return { ok: false, reason: 'plotting' };
    const f = G.faith.peek(e.id);
    if (!f || f.stance !== 'follower' || (f.faith || 0) < SERVANT_FAITH) return { ok: false, reason: 'faith', faith: Math.round(f?.faith || 0) };
    return { ok: true };
  }

  make(e) {
    const can = this.canMake(e);
    if (!can.ok) return can;
    this.id = e.id;
    this.since = this.today;
    this.eager = 75;
    this.order = null;
    this.held = null;
    this.waitingPraise = null;
    const f = this.god.faith.of(e.id);
    f.faith = Math.max(f.faith, 90);
    f.fear = Math.min(f.fear || 0, 10);
    safe(() => this.god.seekers?.of?.(e.id) && (this.god.seekers.of(e.id).verdict = 'good'));
    this.reply(pick(SERVANT_LINES.made, this.rand), 'made');
    this.think(SERVANT_THOUGHTS.made, 'awe');
    this.god.remember?.(e.id, 'The voice at the stones chose me to serve it. I hear it wherever I am.', 'servant');
    this.note(`${shortName(e)} is your servant now. They hear you wherever they are.`, 'good');
    this.game.bus?.emit('god_servant', { id: e.id, kind: 'made' });
    return { ok: true };
  }

  release(why = 'released') {
    const e = this.ent();
    if (!this.id) return { ok: false, reason: 'none' };
    const id = this.id;
    if (this.order) this.finish('stopped', 'You released them before it was done.');
    this.id = null;
    this.held = null;
    this.waitingPraise = null;
    if (e && !e.dead && why === 'released') {
      safe(() => e.say?.(pick(SERVANT_LINES.released, this.rand), { kind: 'say' }));
      this.god.remember?.(id, 'The voice released me from its service. I am my own again.', 'servant');
      this.note(`You released ${shortName(e)}. They are their own again.`, 'info');
    }
    this.game.bus?.emit('god_servant', { id, kind: why });
    return { ok: true };
  }

  // ---------------------------------------------------------------- orders

  canOrder(kind, target = null) {
    const e = this.ent();
    if (!e) return { ok: false, reason: 'none' };
    if (!ORDER_KINDS.includes(kind)) return { ok: false, reason: 'kind' };
    if (e.dead) return { ok: false, reason: 'dead' };
    if (this.held) return { ok: false, reason: 'held' };
    if (e.downed || e.state === 'downed') return { ok: false, reason: 'down' };
    if (safe(() => this.god.hunts?.huntOf?.(e), null)) return { ok: false, reason: 'hunt' };
    if (this.god.living) return { ok: false, reason: 'living' };
    if (kind === 'preach') return { ok: true };
    if (!target) return { ok: false, reason: 'who' };
    if (isMinor(this.game, target)) return { ok: false, reason: 'child' };
    if (!this.person(target)) return { ok: false, reason: 'not_person' };
    if (target.id === e.id) return { ok: false, reason: 'self' };
    if (target.dead || safe(() => this.game.murder?.isDead?.(target.id), false)) return { ok: false, reason: 'dead_target' };
    if (kind === 'bring') {
      const c = safe(() => this.god.calls.canCall(target, 'servant'), { ok: false, reason: 'shrine' });
      if (!c.ok) return { ok: false, reason: `call_${c.reason}` };
    }
    return { ok: true };
  }

  command(kind, target = null, how = 'card') {
    const can = this.canOrder(kind, target);
    if (!can.ok) return can;
    const e = this.ent();
    if (this.order) this.finish('replaced', 'A new order came before it was done.', { quiet: true });
    const o = { n: ++this.n, kind, target: target?.id || null, phase: 'going', since: this.now, day: this.today, how, told: [], results: [], cur: null, log: [], result: null };
    this.order = o;
    const T = target ? shortName(target) : '';
    this.step(o, kind === 'kill' ? `Going after ${T}.` : kind === 'bring' ? `Going to ${T} to bring them to the stones.` : 'Going round the village to speak of you.');
    this.reply(pick(SERVANT_LINES[kind], this.rand).replace(/\{T\}/g, T), kind, { claude: how === 'words' ? null : undefined });
    if (kind === 'kill') this.think(SERVANT_THOUGHTS.kill.replace('{T}', T), 'awe');
    this.note(kind === 'kill' ? `${shortName(e)} goes to kill ${T}.` : kind === 'bring' ? `${shortName(e)} goes to bring ${T} to your stones.` : `${shortName(e)} goes to spread your word.`, kind === 'kill' ? 'warn' : 'info');
    this.game.bus?.emit('god_servant', { id: e.id, kind: 'order', order: { n: o.n, kind, target: o.target } });
    return { ok: true, order: o };
  }

  step(o, text) {
    o.log.push({ t: this.now, day: this.today, hour: this.hour, text });
    if (o.log.length > 12) o.log.shift();
    o.now = text;
  }

  finish(result, text, { quiet = false, good = null } = {}) {
    const o = this.order;
    if (!o) return;
    this.unrun(o);
    o.result = result;
    o.phase = 'done';
    o.ended = this.now;
    this.step(o, text);
    this.orders.push({ n: o.n, kind: o.kind, target: o.target, result, day: this.today, text, told: o.told.length, raised: o.results.filter((r) => r.o === 'faith_up').length, liars: o.results.filter((r) => r.o === 'praise_lie').length });
    if (this.orders.length > 10) this.orders.shift();
    this.order = null;
    const e = this.ent();
    if (!quiet && e) {
      this.note(`${shortName(e)}: ${text}`, good === false ? 'warn' : good ? 'good' : 'info');
      if (['killed', 'brought', 'spoken'].includes(result)) {
        this.think(SERVANT_THOUGHTS.done, 'hope');
        this.waitingPraise = this.now;
      } else if (['failed', 'refused', 'lost'].includes(result)) this.think(SERVANT_THOUGHTS.failed, 'fear');
      // The report, in their own words, once it is over.
      const lines = SERVANT_LINES[result] || (['failed', 'refused', 'lost', 'gone'].includes(result) ? SERVANT_LINES.failed : null);
      if (lines && !e.dead) this.reply(pick(lines, this.rand).replace(/\{T\}/g, o.target ? this.name(o.target) : '').replace(/\{R\}/g, text), 'report');
    }
    this.game.bus?.emit('god_servant', { id: this.id, kind: 'done', order: { n: o.n, kind: o.kind, target: o.target, result } });
  }

  // Their pace back (the servant's run, the victim's winded legs).
  unrun(o) {
    const e = this.ent();
    if (e && Number.isFinite(e._servantRun)) {
      e.speed = e._servantRun;
      e._servantRun = undefined;
    }
    const t = o?.target && this.game.entities.get(o.target);
    if (t && Number.isFinite(t._servantWinded)) {
      t.speed = t._servantWinded;
      t._servantWinded = undefined;
    }
  }

  praise() {
    const e = this.ent();
    if (!e) return { ok: false, reason: 'none' };
    this.eager = Math.min(100, this.eager + 12);
    this.lastPraise = this.now;
    this.waitingPraise = null;
    safe(() => this.god.faith.add(e, 3, 'praise'));
    this.think(SERVANT_THOUGHTS.praised, 'awe');
    this.reply(pick(SERVANT_LINES.praise, this.rand), 'praise');
    return { ok: true };
  }

  // ---------------------------------------------------------------- words, anywhere

  async say(text) {
    const e = this.ent();
    const t = String(text || '').trim().slice(0, 280);
    if (!e || !t) return { ok: false, reason: e ? 'empty' : 'none' };
    if (e.dead) return { ok: false, reason: 'dead' };
    this.lines.push({ from: 'god', text: t, t: this.now, day: this.today });
    this.trim();
    this.waitingPraise = null; // the god spoke: not silence
    const p = parseOrder(this.game, t, e.id);
    // "Build a house" (§59.6): the village builds; the servant sees to it.
    if (BUILD_WORDS.test(t) && !NO_RE.test(t) && (!ASK_RE.test(t) || /^\W*(can|could|will|would) you\b/i.test(t)) && p.kind !== 'kill') {
      const c = safe(() => this.god.building.asked(e, t), { ok: false });
      this.reply(c.ok ? pick(['Yes. I will see it built.', 'It will stand. I go now.'], this.rand) : c.reason === 'building' ? 'We are building already. One at a time.' : 'There is no land for it that I can find.', c.ok ? 'build' : 'cannot');
      return { ok: !!c.ok, kind: 'build', reason: c.reason || null };
    }
    if (p.kind === 'praise') return { ok: true, kind: 'praise', ...this.praise() };
    if (p.reason === 'forbid') {
      this.reply(pick(['As you say. I will not.', 'Then I will leave it be.'], this.rand), 'forbid');
      return { ok: true, kind: null, reason: 'forbid' };
    }
    if (p.reason === 'question') {
      this.reply(pick(['I do not know. Shall I find out?', 'I cannot say. Tell me what to do.'], this.rand), 'question');
      return { ok: true, kind: null, reason: 'question' };
    }
    if (p.kind && p.target && isMinor(this.game, p.target)) {
      this.reply(pick(SERVANT_LINES.child, this.rand), 'refuse');
      return { ok: false, reason: 'child', kind: p.kind };
    }
    if (p.kind && p.reason === 'who') {
      this.reply(pick(SERVANT_LINES.who, this.rand), 'who');
      return { ok: false, reason: 'who', kind: p.kind };
    }
    if (p.kind) {
      const r = this.command(p.kind, p.target || null, 'words');
      if (!r.ok) this.reply(this.whyLine(r), 'cannot');
      else this.claudeWords(t, p.kind, p.target);
      return { ...r, kind: p.kind, target: p.target?.id || null };
    }
    // The rules found no order: Claude may pick one of the offered (and word the answer), or not.
    const c = await this.claudePick(t);
    if (c?.kind && c.kind !== 'none') {
      const target = c.target ? this.game.entities.get(c.target) : null;
      const r = this.command(c.kind, target, 'claude');
      if (!r.ok) this.reply(this.whyLine(r), 'cannot');
      return { ...r, kind: c.kind, target: target?.id || null, by: 'claude' };
    }
    if (!c?.say) this.reply(pick(SERVANT_LINES.idle, this.rand), 'idle');
    return { ok: true, kind: null, by: c ? 'claude' : 'offline' };
  }

  whyLine(r) {
    const W = { child: SERVANT_LINES.child[0], who: SERVANT_LINES.who[0], held: 'They have me locked up. I cannot.', down: 'I am hurt. I cannot, not yet.', hunt: 'I am out after a great one for you. After that.', self: 'Myself? If you wish it… no. I do not understand.', dead_target: 'They are already dead.', not_person: SERVANT_LINES.who[1] };
    if (String(r.reason).startsWith('call_')) return 'I cannot bring them to you now.';
    return W[r.reason] || pick(SERVANT_LINES.cannot, this.rand);
  }

  reply(text, kind = 'say', { by = 'offline' } = {}) {
    const e = this.ent();
    if (!e || !text) return null;
    const l = { from: 'servant', text, by, kind, t: this.now, day: this.today };
    this.lines.push(l);
    this.trim();
    safe(() => (typeof e.say === 'function' ? e.say(text, { kind: 'say' }) : e.behavior?.say?.(text, { force: true })));
    return l;
  }

  trim() {
    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
  }

  think(text, feeling = 'awe') {
    const e = this.ent();
    if (!e) return;
    safe(() => this.god.thoughts.set(e.id, { id: e.id, feeling, thought: text, say: '', by: 'offline', why: 'not_asked', kind: 'servant', t: this.now }));
  }

  brief(e) {
    const o = this.order;
    return [
      whoIs(this.god, e),
      `You are the bound servant of the voice at the old stones. You love it, you hear it wherever you are, and you always obey.`,
      theVoice(this.god, e),
      `Where you are now: ${whereIs(this.god, e)}`,
      o ? `Your errand now: ${o.now || o.kind}` : 'You have no errand now.',
      this.orders.length ? `Errands you have done for it: ${this.orders.slice(-4).map((x) => x.text).join(' ')}` : '',
      `What was said between you and the voice, oldest first:\n${this.lines.slice(-14, -1).map((l) => `${l.from === 'god' ? 'Voice' : 'You'}: ${l.text}`).join('\n') || '(nothing yet)'}`,
      'Answer what it says, plainly, as someone who knows all this. Short spoken words. Never ask whether it is pleased, and never say a thing is done before it is done.',
    ].filter(Boolean).join('\n');
  }

  // Claude words the answer to an order the rules read (the order stands whatever it says).
  claudeWords(text, kind, target) {
    const e = this.ent();
    if (!e || !safe(() => this.game.brain?.providers?.current?.(), null)) return;
    const schema = { type: 'object', properties: { say: { type: 'string' }, eager: { type: 'integer', minimum: 0, maximum: 10 } }, required: ['say', 'eager'], additionalProperties: false };
    const T = target ? target.name : '';
    const task = `The voice says to you: "${text}". You will do it: ${kind === 'kill' ? `kill ${T}` : kind === 'bring' ? `bring ${T} to the stones` : 'go round the village and tell people good things of the voice'}. You are leaving this moment to do it. Say yes aloud in eight words or fewer: no question, no praise asked, nothing about having done it. eager: how eager you are now, 0 to 10.`;
    const l = this.lines[this.lines.length - 1];
    this.pending++;
    askClaude(this.god, { rules: this.brief(e), task, schema, kind: 'servant' })
      .then((r) => {
        if (!r.ok || !r.data?.say || this.ent() !== e || !l || l.from !== 'servant') return;
        l.text = String(r.data.say).replace(/\s+/g, ' ').trim().slice(0, 220);
        l.by = 'claude';
        if (Number.isFinite(r.data.eager)) this.eager = Math.max(0, Math.min(100, Math.round(this.eager * 0.7 + r.data.eager * 10 * 0.3)));
      })
      .finally(() => this.pending--);
  }

  // Claude may pick one of the orders the game offers (with a target it lists), or none.
  async claudePick(text) {
    const e = this.ent();
    if (!e || !safe(() => this.game.brain?.providers?.current?.(), null)) return null;
    const people = (this.god.people() || []).filter((p) => p !== e && !p.dead && this.person(p) && !isMinor(this.game, p));
    const ids = people.map((p) => p.id);
    const schema = { type: 'object', properties: { say: { type: 'string' }, eager: { type: 'integer', minimum: 0, maximum: 10 }, order: { type: 'string', enum: ['none', ...ORDER_KINDS] }, target: { type: ['string', 'null'], enum: [null, ...ids] } }, required: ['say', 'eager', 'order', 'target'], additionalProperties: false };
    const task = `The voice says to you: "${text}". If it is asking you to do one of these, name it in order: "kill" (a grown person: target), "preach" (tell the village good things of the voice), "bring" (bring a grown person to the stones: target). Otherwise order is "none". Targets, by id: ${people.map((p) => `${p.id} (${p.name})`).join(', ')}. Never a child. Answer aloud in one or two short sentences (say). eager: how eager you are now, 0 to 10.`;
    this.pending++;
    try {
      const r = await askClaude(this.god, { rules: this.brief(e), task, schema, kind: 'servant' });
      if (!r.ok || !r.data) return null;
      const kind = ORDER_KINDS.includes(r.data.order) ? r.data.order : 'none';
      const target = typeof r.data.target === 'string' && ids.includes(r.data.target) ? r.data.target : null;
      if (r.data.say) this.reply(String(r.data.say).replace(/\s+/g, ' ').trim().slice(0, 220), 'claude', { by: 'claude' });
      if (Number.isFinite(r.data.eager)) this.eager = Math.max(0, Math.min(100, Math.round(this.eager * 0.7 + r.data.eager * 10 * 0.3)));
      return { kind: kind !== 'preach' && !target ? 'none' : kind, target, say: r.data.say || null };
    } finally {
      this.pending--;
    }
  }

  // ---------------------------------------------------------------- where they walk

  entryFor(npc, base, hour) {
    void base;
    void hour;
    if (!npc) return null;
    // The servant, held by the watch: in the guardhouse until the trial.
    if (this.is(npc.id) && this.held) {
      const gh = safe(() => this.game.locations?.get?.('guardhouse'), null);
      const c = gh?.center;
      if (c) return { activity: 'wait', at: 'guardhouse', spot: { x: c.x, y: c.y }, vl: `god-servant-held-${this.held.since}`, doing: 'held by the watch' };
    }
    // The watch (and kin) after the servant.
    const d = this.deeds.find((x) => x.state === 'hunted' && (x.posse || []).includes(npc.id));
    if (d) {
      const s = this.game.entities.get(d.by);
      if (s && !s.dead) return { activity: 'hunt', at: npc.profile?.home, spot: { x: s.x, y: s.y }, chase: s, run: true, reach: 22, vl: `god-servant-posse-${d.n}`, doing: `after ${this.name(d.by)}, for ${this.name(d.victim)}` };
    }
    if (!this.is(npc.id) || !this.order) return null;
    const o = this.order;
    let to = null;
    let doing = '';
    if (o.kind === 'kill' && (o.phase === 'going' || o.phase === 'fight')) {
      to = this.game.entities.get(o.target);
      doing = o.phase === 'fight' ? `fighting ${this.name(o.target)}` : `going after ${this.name(o.target)}`;
    } else if (o.kind === 'bring' && o.phase === 'going') {
      to = this.game.entities.get(o.target);
      doing = `going to ${this.name(o.target)}, for you`;
    } else if (o.kind === 'bring' && (o.phase === 'leading' || o.phase === 'waiting')) {
      const s = this.god.seatPoint ? this.god.seatPoint() : this.god.shrine;
      if (s) return { activity: 'hunt', at: npc.profile?.home, spot: { x: s.x + 22, y: s.y + 18 }, face: { x: s.x, y: s.y }, vl: `god-servant-${o.n}-stones`, doing: `bringing ${this.name(o.target)} to your stones` };
    } else if (o.kind === 'preach') {
      to = o.cur ? this.game.entities.get(o.cur) : null;
      doing = to ? `going to ${this.name(to)}, to speak of you` : 'speaking of you in the village';
    }
    if (!to || to.dead) return null;
    // Straight after them, wherever they go (npc.chaseStep, §59.1).
    return { activity: 'hunt', at: npc.profile?.home, spot: { x: to.x, y: to.y }, chase: to, run: o.kind === 'kill', reach: o.kind === 'kill' ? 14 : 24, vl: `god-servant-${o.n}-${to.id}`, doing };
  }

  // ---------------------------------------------------------------- each step

  listen() {
    if (this._listening) return;
    this._listening = true;
    this.hook();
    this.game.bus?.on?.('god_possess', (p) => safe(() => {
      if (p?.phase === 'taken' && this.is(p.id)) {
        this.note(`You took ${this.name(p.id)}'s body. The bond of service is broken.`, 'warn');
        this.release('taken');
      }
    }));
  }

  // The murder system's hooks (the game's murder is made after the god in some worlds: tried again).
  hook() {
    const M = this.game.murder;
    if (!M || this._hooked === M) return;
    this._hooked = M;
    M.onKill?.((rec, ctx) => this.onKill(rec, ctx));
    M.onFound?.((rec, ctx) => this.onFound(rec, ctx));
  }

  update(dt) {
    this._t += dt;
    if (this._t < 0.5) return;
    const step = this._t;
    this._t = 0;
    this.hook();
    const e = this.ent();
    if (this.id && (!e || e.dead || e.removed)) {
      const nm = this.name(this.id);
      if (this.order) this.finish('dead', 'They died before it was done.', { quiet: true });
      this.note(`Your servant ${nm} is dead.`, 'warn');
      const id = this.id;
      this.id = null;
      this.held = null;
      this.game.bus?.emit('god_servant', { id, kind: 'dead' });
    }
    if (e && !e.dead) {
      // Bound: their love holds (the god's harm frightens them, but they obey).
      const f = this.god.faith.peek(e.id);
      if (f && f.faith < 80) f.faith = 80;
      if (this.order && this.now - this.order.since > ORDER_HOURS * HOUR && this.order.phase !== 'fight') this.finish('lost', `Could not do it in time (${this.order.kind === 'preach' ? 'the day ran out' : `${this.name(this.order.target)} could not be found`}).`, { good: false });
      if (this.order?.kind === 'kill') this.killStep(this.order, e, step);
      else if (this.order?.kind === 'preach') this.preachStep(this.order, e);
      else if (this.order?.kind === 'bring') this.bringStep(this.order, e);
      // Silence after a deed: a day with no word from the god cools them.
      if (this.waitingPraise != null && this.now - this.waitingPraise > DAY_SECONDS / 2) {
        this.waitingPraise = null;
        this.eager = Math.max(0, this.eager - 10);
        this.think(SERVANT_THOUGHTS.silence, 'sad');
      }
      if (this.god.living && this.god.living === e) this.release('taken');
    }
    for (const d of this.deeds) safe(() => this.deedStep(d, step));
  }

  // ---------------------------------------------------------------- kill

  strength(e) {
    return Math.max(0.3, safe(() => this.god.prowess.strength(e), 0.5) || 0.5);
  }

  killStep(o, e, dt) {
    const t = this.game.entities.get(o.target);
    if (!t || t.dead || t.removed) {
      if (o.phase !== 'done') this.finish('gone', `${this.name(o.target)} was already gone.`, { good: false });
      return;
    }
    if (isMinor(this.game, t)) return this.finish('stopped', 'Not a child. Never.', { quiet: true });
    const d = dist(e, t);
    if (o.phase === 'going') {
      if (d > STRIKE_REACH) return;
      // The first blow: who sees them together, and how the victim answers.
      o.phase = 'fight';
      o.fight = { started: this.now, defenders: [], fled: false, cried: false };
      const sp = this.strength(e);
      const vp = this.strength(t);
      const afraid = bentOf(t.id, 'afraid');
      o.fight.flee = vp * 1.25 < sp || afraid >= 0.5 || (t.hp || 1) < (t.maxHp || 1) * 0.5;
      o.saw = this.seers(t, [e.id, t.id]).map((s) => s.id);
      // They run at it (eager to please); the victim tires if they run (WINDED_AFTER).
      if (!Number.isFinite(e._servantRun)) {
        e._servantRun = e.speed;
        e.speed = (e.speed || 40) * RUN_MUL;
      }
      this.step(o, `Found ${this.name(t)}: ${o.fight.flee ? 'they ran' : 'they fought back'}.`);
      safe(() => e.say?.(pick([`For the voice, ${shortName(t)}.`, 'Hold still.', `The stones want you, ${shortName(t)}.`], this.rand), { kind: 'shout' }));
      this.cry(o, e, t);
      if (o.fight.flee) {
        const to = this.watchFor(t);
        safe(() => t.startFlee?.(e, 12, 'flee', to ? { to } : undefined));
      }
      this.note(`${shortName(e)} has fallen on ${shortName(t)}${o.fight.flee ? ', who is running for help' : ', who is fighting back'}.`, 'warn');
      return;
    }
    if (o.phase !== 'fight') return;
    if (d > STRIKE_REACH * 1.8) {
      // Out of reach: the chase goes on (their day walks them after the victim), and a victim who
      // runs tires.
      o.fight.ran = (o.fight.ran || 0) + dt;
      if (o.fight.ran > WINDED_AFTER && !Number.isFinite(t._servantWinded)) {
        t._servantWinded = t.speed;
        t.speed = (t.speed || 40) * WINDED;
        o.fight.winded = t.id;
      }
      if (o.fight.flee && t.mode !== 'flee') {
        const to = this.watchFor(t);
        safe(() => t.startFlee?.(e, 10, 'flee', to ? { to } : undefined));
      }
      return;
    }
    // Who has come to help: the watch, kin, anyone near who heard the cry and is brave enough.
    for (const p of this.god.people()) {
      if (p === e || p === t || !awake(p) || isMinor(this.game, p) || o.fight.defenders.includes(p.id) || dist(p, t) > 70) continue;
      const kin = safe(() => kinIds(this.god, t.id).has(p.id), false);
      if (ALARM.includes(p.id) || kin || bentOf(p.id, 'proud') >= 0.55) {
        o.fight.defenders.push(p.id);
        this.addKnows(this.deedFor(o) || null, p.id);
        safe(() => p.say?.(pick([`Get off ${shortName(t)}!`, `${shortName(e)}! Stop!`, 'Leave them be!'], this.rand), { kind: 'shout' }));
      }
    }
    const sp = this.strength(e);
    const vp = this.strength(t);
    const dp = o.fight.defenders.map((id) => this.game.entities.get(id)).filter((p) => awake(p) && dist(p, e) < 90).reduce((s, p) => s + this.strength(p), 0);
    const k = dt; // seconds this step
    t.hp = Math.max(0, (t.hp ?? t.maxHp ?? 60) - (t.maxHp || 60) * 0.07 * (0.6 + sp / (sp + vp)) * k);
    if (!o.fight.flee) e.hp = Math.max(1, (e.hp ?? e.maxHp ?? 60) - (e.maxHp || 60) * 0.03 * (0.4 + vp / (sp + vp)) * k);
    if (dp > 0) e.hp = Math.max(1, e.hp - (e.maxHp || 60) * 0.045 * (0.5 + dp / (sp + dp)) * k);
    safe(() => this.game.particles?.emit?.('dust', t.x, t.y - 6, { count: 2, speed: 10, life: 0.3 }));
    if (t.hp <= 0) return this.strike(o, e, t);
    if (e.hp <= (e.maxHp || 60) * 0.25) {
      // Beaten off: they run home, and the village knows who attacked.
      const deed = this.newDeed('attack', t, e, [...new Set([t.id, ...o.fight.defenders, ...o.saw])]);
      deed.state = 'known';
      this.finish('failed', `Beaten off by ${o.fight.defenders.length ? o.fight.defenders.map((id) => this.name(id)).join(', ') : this.name(t)}; ${this.name(t)} lives.`, { good: false });
      safe(() => e.startFlee?.(t, 8, 'flee'));
    }
  }

  // The killing blow: the murder system's.
  strike(o, e, t) {
    const M = this.game.murder;
    let rec = null;
    o.killing = true;
    if (M?.canKill?.(t)) rec = safe(() => M.kill(t, e, { cause: 'servant' }), null);
    if (!rec) {
      // A world with no murder system (the fast simulations): a death all the same.
      t.hp = 0;
      t.dead = true;
      t.state = 'dead';
      this.newDeed('kill', t, e, this.seers(t, [e.id, t.id]).map((s) => s.id));
    }
    o.killing = false;
    this.finish('killed', `${this.name(t)} is dead, as you asked.`, { good: true });
  }

  // Who sees what happens at a person's side now (sight, light, walls: the murder system's rules).
  seers(at, exclude = []) {
    const ids = (this.god.people() || []).filter((p) => !p.dead && !isMinor(this.game, p)).map((p) => p.id);
    const out = safe(() => witnessesOf(this.game, at.x, at.y, { exclude, ids }), null);
    if (Array.isArray(out)) return out;
    return (this.god.people() || []).filter((p) => !exclude.includes(p.id) && awake(p) && !isMinor(this.game, p) && dist(p, at) <= 170).map((p) => ({ id: p.id, clarity: dist(p, at) < 90 ? 'clear' : 'glimpse' }));
  }

  // The victim cries out: whoever is near enough hears who it is.
  cry(o, e, t) {
    if (o.fight.cried) return;
    o.fight.cried = true;
    safe(() => t.say?.(pick([`Help! ${shortName(e)} is trying to kill me!`, `${shortName(e)}! No! Help me!`, `Someone! ${shortName(e)} has gone mad!`], this.rand), { kind: 'shout' }));
    o.heard = (this.god.people() || []).filter((p) => p !== e && p !== t && awake(p) && !isMinor(this.game, p) && dist(p, t) <= HEAR_REACH).map((p) => p.id);
  }

  watchFor(t) {
    let best = null;
    let bd = Infinity;
    for (const id of ALARM) {
      const w = this.game.entities.get(id);
      if (!w || w === t || !awake(w) || this.is(id)) continue;
      const d = dist(w, t);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
    if (best) return { x: best.x, y: best.y, entity: best };
    const gh = safe(() => this.game.locations?.get?.('guardhouse'), null);
    return gh?.center ? { x: gh.center.x, y: gh.center.y } : null;
  }

  // ---------------------------------------------------------------- preach

  preachStep(o, e) {
    if (o.told.length >= PREACH_TO || (this.hour >= 21 && o.told.length)) {
      const up = o.results.filter((r) => r.o === 'faith_up').length;
      const liars = o.results.filter((r) => r.o === 'praise_lie').length;
      return this.finish('spoken', `Spoke of you to ${o.told.length}: ${up} believe more${liars ? `, ${liars} called them a liar` : ''}.`, { good: up > 0 });
    }
    let cur = o.cur ? this.game.entities.get(o.cur) : null;
    if (cur && (!awake(cur) || cur.dead)) cur = null;
    if (!cur) {
      const cands = (this.god.people() || []).filter((p) => p !== e && awake(p) && !isMinor(this.game, p) && !o.told.includes(p.id) && this.god.faith.can(p) && p.id !== COMPANION_ID);
      cands.sort((a, b) => dist(a, e) - dist(b, e));
      cur = cands[0] || null;
      o.cur = cur?.id || null;
      if (!cur) return;
      this.step(o, `Going to ${this.name(cur)}, to speak of you.`);
    }
    if (dist(cur, e) > SPEAK_REACH) return;
    if (safe(() => this.god.convo.inTalk(cur) || this.god.convo.inTalk(e), false)) return;
    const c = safe(() => this.god.convo.begin(e, cur, { topic: 'praise', force: true }), null);
    if (!o.told.includes(cur.id)) o.told.push(cur.id);
    if (!c && !o.results.some((r) => r.id === cur.id)) o.results.push({ id: cur.id, o: 'none' });
    o.cur = null;
  }

  // Step 10's praise topic: what the servant tells someone, while sent to.
  preachFacts(s, h) {
    const word = safe(() => this.god.spread?.facts?.(s, h), null); // anyone sent to tell of it (spread.js)
    if (word) return word;
    if (!this.is(s?.id) || this.order?.kind !== 'preach' || !h || isMinor(this.game, h) || h === s) return null;
    if (this.order.results.some((r) => r.id === h.id) || (this.order.told.includes(h.id) && this.order.cur !== h.id)) return null;
    const R = this.god.regard;
    const k = [...(R?.kinds || [])].reverse().find((x) => x.knows.includes(s.id));
    const who = k?.about ? this.name(k.about) : null;
    const gists = [
      k?.kind === 'mend' && who ? `it healed ${who}; I saw it` : null,
      k?.kind === 'fields' ? 'it blessed the fields; the wheat stands taller for it' : null,
      k?.kind === 'raid' ? 'it drove the raiders off; I was there' : null,
      'it watches over every one of us',
      'it answers when you kneel and ask',
      'it gives its power to the worthy',
    ].filter(Boolean);
    return { gist: gists[Math.floor(this.rand() * Math.min(2, gists.length))] || gists[0] };
  }

  onPreached(c, ctx, outcome) {
    if (safe(() => this.god.spread?.told?.(ctx?.s, ctx?.h, outcome), false)) return;
    const o = this.order;
    const h = ctx?.h;
    if (!o || o.kind !== 'preach' || !h) return;
    if (o.results.some((r) => r.id === h.id)) return; // once each
    o.results.push({ id: h.id, o: outcome });
    if (!o.told.includes(h.id)) o.told.push(h.id);
    this.addKnownAs(h.id);
    // Whoever stood near heard whose voice they speak for.
    for (const p of this.god.people() || []) if (p !== h && p !== ctx.s && awake(p) && !isMinor(this.game, p) && dist(p, ctx.s) <= 60) this.addKnownAs(p.id);
    if (outcome === 'faith_up') {
      // By their nature, and the good they have seen of it.
      const extra = 2 + bentOf(h.id, 'devout') * 4 + Math.min(3, safe(() => this.god.regard.goodOf(h.id), 0) || 0);
      safe(() => this.god.faith.add(h, extra, 'servant'));
      this.god.remember?.(h.id, `${this.name(ctx.s)} told me the voice at the stones watches over us.`, 'talk');
    }
    if (o.told.length < PREACH_TO) this.step(o, `Spoke to ${this.name(h)} (${outcome === 'faith_up' ? 'they believe more' : outcome === 'praise_lie' ? 'called a liar: they know a harm you did' : 'unmoved'}). ${o.told.length} of ${PREACH_TO}.`);
  }

  addKnownAs(id) {
    if (!id || this.is(id) || this.knownAs.includes(id)) return;
    const e = this.game.entities.get(id);
    if (e && isMinor(this.game, e)) return;
    this.knownAs.push(id);
    if (this.knownAs.length > 60) this.knownAs.shift();
  }

  // ---------------------------------------------------------------- bring

  bringStep(o, e) {
    const t = this.game.entities.get(o.target);
    const C = this.god.calls;
    if (!t || t.dead) return this.finish('gone', `${this.name(o.target)} is gone.`, { good: false });
    if (o.phase === 'going') {
      if (dist(e, t) > SPEAK_REACH || !awake(t)) return;
      o.phase = 'asking';
      safe(() => e.say?.(pick([`${shortName(t)}, come with me to the old stones. Something there wants to speak with you.`, `Walk with me, ${shortName(t)}. Up to the stones. You will not regret it.`], this.rand), { kind: 'say' }));
      const r = safe(() => C.call(t, 'servant'), { ok: false });
      const rec = r?.rec || safe(() => C.of(t.id), null);
      if (!r?.ok) return this.finish('refused', `Could not ask ${this.name(t)} (${r?.reason || 'not now'}).`, { good: false });
      if (rec?.answer === 'coming') {
        o.phase = 'leading';
        this.addKnownAs(t.id);
        this.step(o, `${this.name(t)} agreed: walking up to the stones together.`);
        this.note(`${shortName(t)} agreed to come with ${shortName(e)} to your stones.`, 'good');
      } else if (rec?.answer === 'dream') {
        this.finish('refused', `${this.name(t)} is asleep; they will hear it as a dream.`, { good: false });
      } else this.finish('refused', `${this.name(t)} would not come (${rec?.why ? safe(() => WHY[rec.why], rec.why) || rec.why : 'their own reasons'}).`, { good: false });
      return;
    }
    if (o.phase === 'leading') {
      const rec = safe(() => C.of(t.id), null);
      if (rec?.answer === 'waiting' || atShrine(this.game, t)) {
        o.phase = 'waiting';
        this.finish('brought', `${this.name(t)} is at your stones, waiting for your words.`, { good: true });
      } else if (!rec || rec.answer === 'missed' || rec.answer === 'refused' || rec.answer === 'done') this.finish('lost', `${this.name(t)} never reached the stones.`, { good: false });
    }
  }

  // ---------------------------------------------------------------- what the village does about it

  deedFor(o) {
    return this.deeds.find((d) => d.order === o?.n) || null;
  }

  newDeed(kind, victim, by, knows = []) {
    const d = { n: this.deeds.length ? this.deeds[this.deeds.length - 1].n + 1 : 1, kind, victim: victim.id, by: by.id, order: this.order?.n || null, day: this.today, t: this.now, x: Math.round(victim.x), y: Math.round(victim.y), saw: [], knows: [], nearby: [...(this.order?.saw || [])], alarm: false, found: kind === 'attack', state: 'open', posse: [], tries: 0, verdict: null, blamed: [] };
    for (const id of knows) this.addKnows(d, id);
    this.deeds.push(d);
    if (this.deeds.length > 12) this.deeds.shift();
    this.game.bus?.emit('god_servant_deed', { n: d.n, kind, victim: d.victim, by: d.by, phase: 'done' });
    return d;
  }

  addKnows(d, id) {
    if (!d || !id || id === d.by || id === d.victim && d.kind === 'kill') return;
    const e = this.game.entities.get(id);
    if (!e || isMinor(this.game, e) || e.dead) return;
    if (!d.knows.includes(id)) d.knows.push(id);
  }

  // The murder system: a killing by the servant is ours to follow.
  onKill(rec, { seen = [], killer = null, opts = {} } = {}) {
    if (opts?.cause === 'justice' || opts?.cause === 'hanged') return true; // the village's own justice on the servant
    if (opts?.cause !== 'servant') return false;
    const by = killer && killer.id ? killer : this.ent();
    const v = this.game.entities.get(rec.id);
    if (!by || !v) return true;
    const saw = seen.filter((s) => s.id !== by.id && s.id !== rec.id);
    const o = this.order;
    const knows = [...new Set([...saw.map((s) => s.id), ...(o?.fight?.defenders || []), ...(o?.heard || [])])];
    const d = this.newDeed('kill', v, by, knows);
    d.saw = saw.map((s) => ({ id: s.id, clarity: s.clarity }));
    d.heard = [...new Set([...(o?.heard || []), ...(o?.fight?.defenders || [])])].filter((id) => !saw.some((s) => s.id === id));
    let n = 0;
    for (const s of saw) {
      const w = this.game.entities.get(s.id);
      if (!w || isMinor(this.game, w) || !awake(w)) continue;
      if (n++ < 3) safe(() => w.say?.(pick([`${shortName(by)} killed ${shortName(v)}!`, `Murder! ${shortName(by)} has killed ${shortName(v)}!`, `No! ${shortName(v)}!`], this.rand), { kind: 'shout' }));
      w.servantTerror = { about: rec.id, since: this.now, until: this.now + 12 * HOUR, by: by.id };
      if (!ALARM.includes(w.id)) {
        const to = this.watchFor(w);
        safe(() => w.startFlee?.(by, 30, 'crime', to ? { to } : undefined));
      }
    }
    // Seen: the body is found at once (grief, the funeral: the murder system's).
    if (saw.length) safe(() => this.game.murder.found(rec.id, saw[0].id, rec.place, { witnessed: true }));
    const heard = (d.heard || []).filter((id) => !saw.some((s) => s.id === id));
    this.note(saw.length ? `${saw.slice(0, 3).map((s) => this.name(s.id)).join(', ')} saw ${shortName(by)} kill ${shortName(v)}.` : heard.length ? `${shortName(by)} killed ${shortName(v)}. Nobody saw it, but ${heard.slice(0, 3).map((id) => this.name(id)).join(', ')} heard ${shortName(v)} cry out who it was.` : `${shortName(by)} killed ${shortName(v)}, and nobody saw it.`, saw.length || heard.length ? 'warn' : 'info');
    return true;
  }

  onFound(rec, { finder = null } = {}) {
    if (rec?.cause === 'justice' || rec?.cause === 'hanged') return true;
    if (rec?.cause !== 'servant') return false;
    const d = [...this.deeds].reverse().find((x) => x.victim === rec.id && x.kind === 'kill');
    if (!d) return true;
    if (!d.found) {
      d.found = true;
      d.foundBy = finder;
      const f = finder && this.game.entities.get(finder);
      if (f && !d.saw.length) safe(() => f.say?.(pick([`${this.name(rec.id)}! Someone has killed ${this.name(rec.id)}!`, `Help! ${this.name(rec.id)} is dead! Murdered!`], this.rand), { kind: 'shout' }));
      if (!d.saw.length && !d.alarm) {
        this.note(`${this.name(rec.id)} has been found dead. Struck down. The watch will ask questions.`, 'warn');
        d.state = 'case';
        d.askAt = this.now + HOUR;
      }
    }
    return true;
  }

  deedStep(d, dt) {
    if (d.state === 'done' || d.state === 'cold') return;
    const by = this.game.entities.get(d.by);
    // Those who know tell whoever they pass (it is news no one keeps).
    for (const id of [...d.knows]) {
      const k = this.game.entities.get(id);
      if (!awake(k)) continue;
      for (const p of this.god.people() || []) {
        if (p === k || p.id === d.by || !awake(p) || isMinor(this.game, p) || d.knows.includes(p.id) || dist(p, k) > TELL_REACH) continue;
        this.addKnows(d, p.id);
      }
    }
    this.blame(d);
    if (!by || by.dead) {
      if (d.state !== 'done') {
        d.state = 'done';
        d.verdict = d.verdict || 'dead';
      }
      return;
    }
    // The watch hears of it: the alarm, and they go after the servant.
    if (!d.alarm && d.knows.some((id) => ALARM.includes(id) && !this.is(id) && awake(this.game.entities.get(id)))) this.alarm(d);
    // A body found with nobody who saw it: the watch asks who was seen with them.
    if (d.state === 'case' && this.now >= (d.askAt || 0)) {
      const lead = ['rowan', 'wys', 'hess', 'alder'].map((id) => this.game.entities.get(id)).find((x) => x && !x.dead && !this.is(x.id));
      if (!lead) return;
      for (const id of d.nearby) this.addKnows(d, id);
      if (d.nearby.length) {
        d.evidence = d.nearby.length;
        this.addKnows(d, lead.id);
        this.note(`${this.name(lead)} asked around: ${d.nearby.map((id) => this.name(id)).join(', ')} saw ${this.name(d.by)} with ${this.name(d.victim)}. The watch is going after ${this.name(d.by)}.`, 'warn');
        this.alarm(d, { quiet: true });
      } else {
        d.state = 'cold';
        this.note(`Nobody saw who killed ${this.name(d.victim)}. The watch has no one to ask.`, 'info');
      }
      return;
    }
    if (d.state === 'hunted') this.posseStep(d, by, dt);
    if (d.state === 'held' && this.held?.deed === d.n && this.now >= this.held.trialAt) this.trial(d, by);
  }

  alarm(d, { quiet = false } = {}) {
    d.alarm = true;
    d.state = 'hunted';
    d.huntSince = this.now;
    d.posse = this.posseFor(d);
    safe(() => this.game.audio?.play?.('bell', { volume: 0.6 }));
    if (!quiet) this.note(`The watch knows ${this.name(d.by)} ${d.kind === 'kill' ? `killed ${this.name(d.victim)}` : `attacked ${this.name(d.victim)}`}. The bell is ringing: ${d.posse.map((id) => this.name(id)).join(', ') || 'the village'} going after ${this.name(d.by)}.`, 'warn');
    this.game.bus?.emit('god_servant_deed', { n: d.n, kind: d.kind, victim: d.victim, by: d.by, phase: 'hunted' });
  }

  // The watch, then the victim's grown kin, then the bold (more each time the servant gets away).
  posseFor(d) {
    const out = [];
    const add = (id) => {
      const e = this.game.entities.get(id);
      if (e && !e.dead && !this.is(id) && id !== d.victim && !isMinor(this.game, e) && !out.includes(id)) out.push(id);
    };
    for (const id of ALARM) add(id);
    for (const id of safe(() => kinIds(this.god, d.victim), new Set()) || []) add(id);
    if (d.tries > 0) for (const p of this.god.people() || []) if (bentOf(p.id, 'proud') >= 0.5 && d.knows.includes(p.id)) add(p.id);
    return out.slice(0, 3 + d.tries * 2);
  }

  posseStep(d, by, dt) {
    if (d.retryAt && this.now < d.retryAt) return;
    if (d.retryAt) {
      d.retryAt = null;
      d.posse = this.posseFor(d);
      this.note(`They are hunting ${this.name(d.by)} again: ${d.posse.map((id) => this.name(id)).join(', ')}.`, 'warn');
    }
    const near = d.posse.map((id) => this.game.entities.get(id)).filter((p) => awake(p) && dist(p, by) <= STRIKE_REACH * 1.6);
    if (!near.length) return;
    const ps = near.reduce((s, p) => s + this.strength(p), 0);
    const ss = this.strength(by);
    if (!d.fight) {
      d.fight = { since: this.now };
      // The servant always obeys the god, and the god gave no word to yield: they yield only to a
      // posse too strong to fight.
      d.fight.resist = ss > ps * 0.8;
      safe(() => near[0].say?.(pick([`${shortName(by)}! In the Reeve's name, stand!`, `Down on the ground, ${shortName(by)}!`, `You'll answer for ${this.name(d.victim)}!`], this.rand), { kind: 'shout' }));
      if (!d.fight.resist) return this.arrest(d, by, 'yielded');
    }
    const k = dt;
    by.hp = Math.max(0, (by.hp ?? by.maxHp ?? 60) - (by.maxHp || 60) * 0.05 * (0.5 + ps / (ss + ps)) * k);
    for (const p of near) p.hp = Math.max(1, (p.hp ?? p.maxHp ?? 60) - (p.maxHp || 60) * 0.05 * (0.4 + ss / (ss + ps)) * k);
    const broke = near.filter((p) => p.hp <= (p.maxHp || 60) * 0.3);
    for (const p of broke) {
      d.posse = d.posse.filter((id) => id !== p.id);
      safe(() => p.startFlee?.(by, 8, 'flee'));
    }
    if (by.hp <= (by.maxHp || 60) * 0.12) {
      // They would not be taken: the village's justice falls on them where they stand.
      const M = this.game.murder;
      if (M?.canKill?.(by)) {
        safe(() => M.kill(by, near[0], { cause: 'justice' }));
        safe(() => M.found(by.id, near[0].id, null, { witnessed: true }));
      } else {
        by.hp = 0;
        by.dead = true;
        by.state = 'dead';
      }
      d.state = 'done';
      d.verdict = 'killed';
      this.note(`${this.name(d.by)} would not be taken, and ${near.map((p) => this.name(p)).join(', ')} killed them.`, 'warn');
      return;
    }
    if (by.hp <= (by.maxHp || 60) * 0.3) return this.arrest(d, by, 'beaten');
    if (!d.posse.length) {
      d.fight = null;
      d.tries++;
      d.retryAt = this.now + 6 * HOUR;
      this.note(`${this.name(d.by)} fought off the watch and got away. They will come again, with more.`, 'warn');
    }
  }

  arrest(d, by, how) {
    d.state = 'held';
    d.fight = null;
    const at = this.now;
    // The Moot sits at ten in the morning, at least three hours on.
    const hour = this.hour;
    const toTen = ((24 + 10 - hour) % 24) * HOUR;
    this.held = { deed: d.n, since: at, trialAt: at + Math.max(3 * HOUR, toTen), how };
    if (this.order) this.finish('stopped', 'Taken by the watch.', { quiet: true });
    safe(() => by.say?.(how === 'yielded' ? 'I will not fight you. The voice will see me through.' : 'Enough… enough.', { kind: 'say' }));
    this.note(`The watch has ${this.name(d.by)} in the guardhouse (${how === 'yielded' ? 'they gave themselves up' : 'beaten in the fight'}). The Moot will try them.`, 'warn');
    this.game.bus?.emit('god_servant_deed', { n: d.n, kind: d.kind, victim: d.victim, by: d.by, phase: 'held' });
  }

  trial(d, by) {
    const clear = d.saw.filter((s) => s.clarity === 'clear').length;
    // A servant known to serve the god says whose word they did it on: they hide nothing from it, and
    // are proud. Then the whole village knows the stones ordered it (and that is a confession).
    const known = this.knownAs.length > 0;
    const evidence = clear + 0.5 * (d.saw.length - clear) + 0.5 * (d.evidence || 0) + 0.5 * Math.min(2, (d.heard || []).length) + (d.kind === 'attack' ? 1 : 0) + (known ? 1 : 0);
    if (known) {
      safe(() => by.say?.('I did what the voice in the stones asked of me. I would do it again.', { kind: 'shout' }));
      for (const p of this.god.people() || []) if (!p.dead && !isMinor(this.game, p) && p.id !== d.by) {
        this.addKnownAs(p.id);
        this.addKnows(d, p.id);
      }
      this.blame(d);
    }
    const guilty = evidence >= 1;
    d.verdict = guilty ? (d.kind === 'kill' ? 'hanged' : 'cast_out') : 'freed';
    this.held = null;
    d.state = 'done';
    if (!guilty) {
      this.note(`The Moot could not find ${this.name(d.by)} guilty of ${this.name(d.victim)}'s death: freed.`, 'info');
      return;
    }
    if (d.kind === 'kill') {
      const M = this.game.murder;
      this.note(`The Moot found ${this.name(d.by)} guilty of killing ${this.name(d.victim)}. They hanged ${this.name(d.by)} at the square.${known ? ' They said the voice in the stones bid them do it.' : ''}`, 'warn');
      if (M?.canKill?.(by)) {
        safe(() => M.kill(by, null, { cause: 'hanged', by: 'moot', unmarked: true }));
        safe(() => M.found(by.id, 'alder', null, { witnessed: true }));
      } else {
        by.hp = 0;
        by.dead = true;
        by.state = 'dead';
      }
    } else {
      this.note(`The Moot found ${this.name(d.by)} guilty of attacking ${this.name(d.victim)}, and let them go with a warning.${known ? ' They said the voice in the stones bid them do it.' : ''}`, 'warn');
    }
    this.game.bus?.emit('god_servant_deed', { n: d.n, kind: d.kind, victim: d.victim, by: d.by, phase: d.verdict });
  }

  // The village blames the god only where someone knows both: the deed, and whose servant did it.
  blame(d) {
    const R = this.god.regard;
    if (!R) return;
    const who = d.knows.filter((id) => this.knownAs.includes(id) && !d.blamed.includes(id) && id !== d.by);
    if (!who.length) return;
    let w = R.wrongs.find((x) => x.kind === 'servant_kill' && x.deed === d.n);
    if (!w) {
      w = { n: ++R.n, kind: 'servant_kill', about: d.victim, day: this.today, weight: d.kind === 'kill' ? 3 : 1.5, knows: [], deed: d.n };
      R.wrongs.push(w);
      if (R.wrongs.length > 60) R.wrongs.shift();
    }
    for (const id of who) {
      d.blamed.push(id);
      if (!w.knows.includes(id)) w.knows.push(id);
      safe(() => R.turn(id, w, safe(() => kinIds(this.god, d.victim).has(id), false) ? 1 : 0.6));
    }
    this.game.bus?.emit('god_wrong', { kind: 'servant_kill', about: d.victim, n: w.n, knows: w.knows.length });
  }

  note(text, tone = 'info') {
    this.god.log.push({ t: this.now, day: this.today, id: this.id, text, kind: 'servant' });
    if (this.god.log.length > 60) this.god.log.shift();
    safe(() => this.game.ui?.toast?.(text, tone, { god: true }));
  }

  // ---------------------------------------------------------------- the card's words

  orderWords() {
    const o = this.order;
    if (o) {
      const what = o.kind === 'kill' ? `Kill ${this.name(o.target)}` : o.kind === 'bring' ? `Bring ${this.name(o.target)} to the stones` : `Spread your word (${o.told.length} of ${PREACH_TO})`;
      return { what, now: o.now || '', phase: o.phase };
    }
    const last = this.orders[this.orders.length - 1];
    if (last) return { what: 'No order', now: `Last: ${last.text} (day ${last.day})`, phase: 'none' };
    return { what: 'No order', now: 'Waiting for your word.', phase: 'none' };
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    const o = this.order ? { ...this.order, fight: this.order.fight ? { ...this.order.fight } : null } : null;
    return { id: this.id, since: this.since, eager: this.eager, order: o, orders: this.orders.slice(-10), lines: this.lines.slice(-MAX_LINES), knownAs: this.knownAs.slice(-60), deeds: this.deeds.slice(-12).map((d) => ({ ...d, fight: null })), held: this.held, n: this.n, lastPraise: this.lastPraise, waitingPraise: this.waitingPraise };
  }

  deserialize(d) {
    this.id = null;
    this.order = null;
    this.orders = [];
    this.lines = [];
    this.knownAs = [];
    this.deeds = [];
    this.held = null;
    if (!d || typeof d !== 'object') return;
    const minor = (id) => {
      const e = this.game.entities?.get?.(id);
      return !!e && isMinor(this.game, e);
    };
    const okId = (id) => typeof id === 'string' && id && !minor(id);
    this.id = okId(d.id) && d.id !== COMPANION_ID ? d.id : null;
    this.since = Number.isFinite(d.since) ? d.since : null;
    this.eager = Number.isFinite(d.eager) ? Math.max(0, Math.min(100, d.eager)) : 60;
    this.n = Number.isFinite(d.n) ? d.n : 0;
    this.lastPraise = Number.isFinite(d.lastPraise) ? d.lastPraise : null;
    this.waitingPraise = Number.isFinite(d.waitingPraise) ? d.waitingPraise : null;
    const o = d.order;
    if (this.id && o && ORDER_KINDS.includes(o.kind) && (o.kind === 'preach' || okId(o.target))) {
      this.order = { n: Number(o.n) || ++this.n, kind: o.kind, target: o.kind === 'preach' ? null : o.target, phase: ['going', 'fight', 'asking', 'leading', 'waiting'].includes(o.phase) ? o.phase : 'going', since: Number(o.since) || 0, day: Number(o.day) || 1, how: String(o.how || 'card'), told: (Array.isArray(o.told) ? o.told : []).filter(okId), results: Array.isArray(o.results) ? o.results.filter((r) => r && okId(r.id)) : [], cur: okId(o.cur) ? o.cur : null, log: Array.isArray(o.log) ? o.log.slice(-12) : [], now: String(o.now || ''), saw: (Array.isArray(o.saw) ? o.saw : []).filter(okId), result: null };
      if (this.order.phase === 'fight') this.order.phase = 'going'; // the fight starts again where they meet
    }
    this.orders = (Array.isArray(d.orders) ? d.orders : []).filter((x) => x && ORDER_KINDS.includes(x.kind)).slice(-10);
    this.lines = (Array.isArray(d.lines) ? d.lines : []).filter((l) => l && (l.from === 'god' || l.from === 'servant') && typeof l.text === 'string').slice(-MAX_LINES);
    this.knownAs = (Array.isArray(d.knownAs) ? d.knownAs : []).filter(okId).slice(-60);
    this.deeds = (Array.isArray(d.deeds) ? d.deeds : []).filter((x) => x && okId(x.victim) && okId(x.by) && (x.kind === 'kill' || x.kind === 'attack')).map((x) => ({ ...x, saw: Array.isArray(x.saw) ? x.saw.filter((s) => s && okId(s.id)) : [], knows: (Array.isArray(x.knows) ? x.knows : []).filter(okId), nearby: (Array.isArray(x.nearby) ? x.nearby : []).filter(okId), posse: (Array.isArray(x.posse) ? x.posse : []).filter(okId), blamed: (Array.isArray(x.blamed) ? x.blamed : []).filter(okId), fight: null })).slice(-12);
    const h = d.held;
    this.held = this.id && h && Number.isFinite(h.deed) && this.deeds.some((x) => x.n === h.deed) ? { deed: h.deed, since: Number(h.since) || 0, trialAt: Number(h.trialAt) || 0, how: String(h.how || '') } : null;
  }
}

// The reasons a call is refused, in words (calls.js keeps them as WHY_WORDS).
const WHY = { night: 'the dark', raid: 'the raid', great: 'a great one on the road', beasts: 'beasts about', work: 'their work', child: 'a child to mind', hurt: 'their wounds', fear: 'fear of you', faith: 'not yet', doubt: 'doubt' };
void adjust;
void cap;
