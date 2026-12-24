// The village talks where the god can see it (god game, fix round 1, item 3; DESIGN §51.3; the
// author: "I am still unable to see conversations between the villagers. They do not speak in chat
// or when they get close to each other"). `god.chatter`.
//
// When two people meet (MEET px, both awake, both outdoors or under the same roof, not fighting or
// fleeing) they greet, once in a while (GREET_GAP game hours a pair). If they have a reason, they
// talk: a piece of news one has and the other has not (the village's gossip: the rumor passes, and
// it is said aloud), a friend or kin to ask after, a house in need, the god and its gifts, the work
// and the prices. Each line is shown over the one who says it and kept in the village talk log (L
// opens it). One line on screen at a time, a LINE_GAP apart: no bursts.
//
// Claude: small talk is the game's own rules. Close friends and kin may have one real exchange
// written by Claude a few times a day (CLAUDE_DAY), through ask.js (marked who answered).
//
// Step 10 (DESIGN §53): a meeting with a reason becomes a real conversation (converse.js); this
// module still finds who meets, greets them (never the same greeting twice in a row for a pair)
// and says every line, each conversation in turn, one line on screen at a time.
//
//   update(dt)       meetings, the queue
//   log              [{ t, day, a, b, text, by, kind }] (the last LOG_MAX)
//   say(e, text)     one line into the queue
//   serialize() / deserialize(d)

import { isMinor } from '../core/people.js';
import { DAY_SECONDS } from '../core/constants.js';
import { shortName } from './names.js';
import { askClaude } from './ask.js';
import { RUMOR_KINDS } from '../ai/social/rumors.js';

export const MEET = 34; // px
export const GREET_GAP = 6; // game hours before a pair greets again
export const LINE_GAP = 1.6; // world seconds between lines on screen
export const LOG_MAX = 160; // step 10: whole conversations (the last 80 saved)
export const CLAUDE_DAY = 4; // real conversations Claude may write in a day (step 10: converse_data.js holds the budget)
export const SCREEN_GAP = 1.1; // world seconds between two lines from different conversations on screen
export const URGENT_GAP = 1; // game hours: fresh news of the god is told sooner than a greeting comes again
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

export const GREET = {
  morning: ['Morning, {b}.', 'Up early, {b}?', 'Morning. Sleep well?'],
  day: ['{b}.', 'Good day, {b}.', 'All right, {b}?', 'There you are, {b}.'],
  evening: ['Evening, {b}.', 'Long day, {b}?', 'Evening. Going home?'],
  warm: ['{b}! Come here, you.', 'There\'s my favourite face.', '{b}, I was hoping to see you.'],
  cold: ['{b}.', 'Hm. {b}.'],
  answer: ['Morning.', 'And you.', 'Can\'t complain.', 'Busy, busy.', 'All right, all right.', 'Same as ever.'],
  // Step 10 (tester): the answer fits the hour.
  answerMorning: ['Morning.', 'And to you.', 'Up with the birds.', 'Barely awake.'],
  answerDay: ['And you.', 'Can\'t complain.', 'Busy, busy.', 'All right, all right.', 'Same as ever.'],
  answerEvening: ['Evening.', 'Long one, yes.', 'Home at last.', 'And you. Rest well.'],
};
export const TOPICS = {
  news: { ask: 'Have you heard?', after: ['No! Truly?', 'Hearth keep us.', 'I don\'t believe it.', 'Well. That changes things.'] },
  kin: { ask: ['How is {k} keeping?', 'And {k}? Any better?'], answer: ['Better, thank you for asking.', 'Same as ever. Stubborn.', 'Worried, if I\'m honest.'] },
  need: { ask: ['Is it hard at yours this week?', 'Are you managing, at home?'], answer: ['We\'re short. Rent day frightens me.', 'We\'ll get by. We always do.', 'Don\'t ask. Just… don\'t.'] },
  god: { ask: ['Do you believe it? The voice in the stones?', 'Have you felt it? The thing in the wood?', 'They say it gives power. Does it frighten you?'], yes: ['I do. I felt it.', 'It answered me once.', 'It is real. I know it is.'], no: ['Stones don\'t talk.', 'Keep away from it. I mean it.', 'I don\'t want to know.'] },
  work: { ask: ['How\'s the work?', 'Busy at yours?'], answer: ['Prices are down again.', 'Can\'t keep up, there\'s that much to do.', 'Slow. Too slow.'] },
};

export class Chatter {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.log = [];
    this.queue = []; // { e, text, a, b, kind, by }
    this.met = {}; // 'a|b' -> clock t of their last greeting
    this.nextAt = 0;
    this.screenNext = 0;
    this.convNext = {}; // conversation id -> world t its next line may show
    this.seq = 0;
    this.lastGreet = {}; // pair -> the greeting lines last used (never twice in a row)
    this.t = 0;
    this.claudeDay = null;
    this.claudeN = 0;
    this.rand = () => Math.random();
  }

  get now() {
    return this.game.clock?.t ?? this.t;
  }

  can(e) {
    // Step 9: a baby or a small child does not hold a conversation.
    if (e?.profile?.stage === 'baby' || e?.profile?.stage === 'small') return false;
    return !!e && !e.removed && !e.dead && !e.downed && e.state !== 'sleep' && e.mode !== 'fight' && e.mode !== 'flee' && e.mode !== 'support' && !e.presence && !e.species && !e.boss && !!(e.profile || e.id === 'lyra') && !e._worn;
  }

  sameRoof(a, b) {
    const m = this.game.map;
    const r = (e) => safe(() => m?.buildingAt?.(Math.floor(e.x / 16), Math.floor(e.y / 16)) || null, null);
    return r(a) === r(b);
  }

  update(dt) {
    this.t += dt;
    this.pump();
    if (this.t - (this._scanAt || 0) < 1) return;
    this._scanAt = this.t;
    if (this.queue.length > 14) return;
    const V = this.god.convo;
    const people = this.god.people().filter((e) => this.can(e) && !V?.inTalk?.(e));
    for (let i = 0; i < people.length; i++) {
      for (let j = i + 1; j < people.length; j++) {
        const a = people[i];
        const b = people[j];
        if (Math.abs(a.x - b.x) > MEET || Math.abs(a.y - b.y) > MEET) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) > MEET || !this.sameRoof(a, b)) continue;
        const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
        const since = this.now - (this.met[key] ?? -1e9);
        if (since < GREET_GAP * HOUR && !(since >= URGENT_GAP * HOUR && V?.urgent?.(a, b))) continue;
        if (V?.avoids?.(a, b)) continue;
        this.met[key] = this.now;
        this.meet(a, b);
        return; // one meeting a beat
      }
    }
  }

  warmth(a, b) {
    return safe(() => this.game.village?.bond?.(a.id, b.id)?.affinity, 0) || 0;
  }

  meet(a, b) {
    const w = this.warmth(a, b);
    const kin = safe(() => this.game.village?.isFamily?.(a.id, b.id), false);
    const h = this.game.clock?.hour ?? 12;
    const set = w > 40 || kin ? GREET.warm : w < -20 ? GREET.cold : h < 11 ? GREET.morning : h > 17 ? GREET.evening : GREET.day;
    const name = (e) => shortName(e);
    const conv = `m${++this.seq}`;
    const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    const last = this.lastGreet[key] || [];
    const fresh = (list, fill = (t) => t) => {
      const opts = list.map(fill).filter((t) => !last.includes(t));
      return pick(opts.length ? opts : list.map(fill), this.rand);
    };
    const g1 = fresh(set, (t) => t.replace('{b}', name(b)));
    const g2 = w < -20 ? (last.includes('Hm.') ? '…' : 'Hm.') : fresh(h < 11 ? GREET.answerMorning : h > 17 ? GREET.answerEvening : GREET.answerDay);
    this.lastGreet[key] = [g1, g2];
    this.say(a, g1, { a, b, kind: 'greet', conv });
    this.say(b, g2, { a: b, b: a, kind: 'greet', conv });
    // Step 10 (DESIGN §53): a reason to talk becomes a real conversation, with an outcome.
    const c = safe(() => this.god.convo?.begin?.(a, b, { meet: conv }), null);
    if (c) return;
    if (this.god.convo) {
      // Nothing to say: a greeting is enough, and holds them a moment (no one greets two at once).
      const V = this.god.convo;
      V.talking[a.id] = { until: V.t + LINE_GAP * 2 + 1, with: b.id };
      V.talking[b.id] = { until: V.t + LINE_GAP * 2 + 1, with: a.id };
      return;
    }
    // (Without the conversations module: the fix round's one-line talk.)
    const news = this.newsFor(a, b) || this.newsFor(b, a);
    if (news) return this.tell(news.teller, news.hearer, news.rumor, conv);
    if (w < -20) return;
    const r = this.rand();
    if (r < 0.3) return this.topicGod(a, b);
    if (r < 0.5) return this.topicNeed(a, b);
    if (r < 0.7) return this.topicWork(a, b);
  }

  // A piece of news one has heard and the other has not (the village's own gossip).
  newsFor(a, b) {
    const R = this.game.village?.rumors;
    if (!R?.list) return null;
    const kids = isMinor(this.game, b);
    const known = R.list.filter((r) => r.heardBy?.includes(a.id) && !r.heardBy?.includes(b.id) && r.victim !== b.id && this.now - (r.t ?? 0) < DAY_SECONDS * 2 && !(kids && (RUMOR_KINDS[r.kind]?.adultsOnly || (r.severity || 0) >= 0.8)));
    if (!known.length) return null;
    known.sort((x, y) => (y.severity || 0) - (x.severity || 0));
    return { teller: a, hearer: b, rumor: known[0] };
  }

  tell(a, b, r, conv = null) {
    const R = this.game.village?.rumors;
    let text = safe(() => R?.render?.(r, a.id), null) || null;
    if (!text) return;
    // Their own news in their own mouth: "I saw…", never "Me says…" (tester).
    if (r.victim === a.id) text = String(text).replace(/^me says\b/i, 'I say').replace(/^me\b/i, 'I');
    text = String(text).replace(/^./, (c) => c.toUpperCase());
    this.say(a, `${TOPICS.news.ask} ${text}.`, { a, b, kind: 'news', conv });
    this.say(b, pick(TOPICS.news.after, this.rand), { a: b, b: a, kind: 'news', conv });
    // They pass it on, said aloud (the gossip's own rule: a hearing).
    safe(() => (this.game.village?.onHeard ? this.game.village.onHeard(b.id, r, a.id) : r.heardBy.push(b.id)));
    if (!r.heardBy.includes(b.id)) r.heardBy.push(b.id);
    this.game.bus?.emit('god_village_news', { a: a.id, b: b.id, kind: r.kind });
  }

  topicGod(a, b) {
    const fb = this.god.faith?.peek?.(b.id);
    this.say(a, pick(TOPICS.god.ask, this.rand), { a, b, kind: 'god' });
    const yes = (fb?.faith || 0) >= 35 && (fb?.fear || 0) < 40;
    this.say(b, pick(yes ? TOPICS.god.yes : TOPICS.god.no, this.rand), { a: b, b: a, kind: 'god' });
  }

  topicNeed(a, b) {
    const H = this.god.households;
    const hb = safe(() => H?.of?.(b.id), null);
    const st = hb ? safe(() => H.standing(hb), null) : null;
    if (!st) return;
    this.say(a, pick(TOPICS.need.ask, this.rand), { a, b, kind: 'need' });
    const ans = st === 'desperate' || st === 'struggling' ? TOPICS.need.answer[0] : st === 'getting by' ? TOPICS.need.answer[1] : 'We\'re well, thank the Hearth.';
    this.say(b, ans, { a: b, b: a, kind: 'need' });
  }

  topicWork(a, b) {
    this.say(a, pick(TOPICS.work.ask, this.rand), { a, b, kind: 'work' });
    this.say(b, pick(TOPICS.work.answer, this.rand), { a: b, b: a, kind: 'work' });
  }

  claudeOk() {
    const day = this.game.clock?.day ?? 1;
    if (this.claudeDay !== day) {
      this.claudeDay = day;
      this.claudeN = 0;
    }
    return this.claudeN < CLAUDE_DAY && !!this.game.brain?.providers?.current?.();
  }

  // A real exchange between close friends or kin, written by Claude (one call, four lines at most).
  claudeTalk(a, b) {
    this.claudeN++;
    const who = (e) => `${e.name}${e.profile?.role ? ` (${e.profile.role})` : ''}`;
    const mem = (e) => (this.god.memoryOf?.(e.id) || []).join(' ');
    const rules = 'You write a short, natural conversation between two villagers of Hearthvale (a village game). Answer only with JSON. Plain spoken words, no stage directions, at most four lines in all, each line one or two short sentences.';
    const task = `${who(a)} and ${who(b)} meet in the lane; they are ${safe(() => this.game.village?.isFamily?.(a.id, b.id), false) ? 'family' : 'close friends'}. ${mem(a) ? `${a.name} has on their mind: ${mem(a)}` : ''} ${mem(b) ? `${b.name} has on their mind: ${mem(b)}` : ''} Write what they say to each other, in turn, starting with ${a.name}.`;
    const schema = { type: 'object', properties: { lines: { type: 'array', items: { type: 'string' }, maxItems: 4 } }, required: ['lines'], additionalProperties: false };
    askClaude(this.god, { rules, task, schema, kind: 'chatter' }).then((res) => {
      const lines = res.ok && Array.isArray(res.data?.lines) ? res.data.lines.slice(0, 4) : null;
      if (!lines?.length) return this.topicGod(a, b);
      lines.forEach((t, i) => this.say(i % 2 ? b : a, String(t).slice(0, 160), { a: i % 2 ? b : a, b: i % 2 ? a : b, kind: 'talk', by: 'claude' }));
    }, () => this.topicGod(a, b));
  }

  say(e, text, { a = e, b = null, kind = 'talk', by = 'offline', conv = null, via = null } = {}) {
    if (!e || !text) return;
    this.queue.push({ e, text, a: a?.id, b: b?.id, kind, by, conv, via });
  }

  onScreen(e) {
    const c = this.game.camera;
    if (!c || !Number.isFinite(c.x) || !c.vw) return false;
    return e.x >= c.x - 16 && e.x <= c.x + c.vw + 16 && e.y >= c.y - 24 && e.y <= c.y + c.vh + 16;
  }

  // Each conversation says its lines in turn, a LINE_GAP apart; on screen, two lines from
  // different conversations are at least SCREEN_GAP apart, and the one the god follows goes first.
  pump() {
    if (!this.queue.length) return;
    const f = this.god.cam?.follow;
    const order = f ? [...this.queue].sort((x, y) => (y.a === f.id || y.b === f.id) - (x.a === f.id || x.b === f.id)) : this.queue.slice();
    const heads = new Set();
    let shown = false;
    for (const q of order) {
      const key = q.conv || 'loose';
      if (heads.has(key)) continue;
      heads.add(key);
      if (this.t < (this.convNext[key] ?? 0)) continue;
      // Step 10 (tester): a conversation whose two have parted, or fallen asleep, ends there.
      if (q.conv && !this.together(q)) {
        this.queue = this.queue.filter((x) => x.conv !== q.conv);
        this.dropped = (this.dropped || 0) + 1;
        return this.pump();
      }
      const on = this.onScreen(q.e);
      if (on && (shown || this.t < this.screenNext)) continue;
      this.queue.splice(this.queue.indexOf(q), 1);
      this.convNext[key] = this.t + LINE_GAP;
      this.nextAt = this.t + LINE_GAP;
      if (on) {
        shown = true;
        this.screenNext = this.t + SCREEN_GAP;
      }
      this.show(q);
    }
    if (Object.keys(this.convNext).length > 40) for (const k of Object.keys(this.convNext)) if (this.convNext[k] < this.t - 5 && !this.queue.some((q) => (q.conv || 'loose') === k)) delete this.convNext[k];
  }

  together(q) {
    const e = q.e;
    if (!e || e.dead || e.removed || e.state === 'sleep' || e.downed) return false;
    if (!q.b) return true; // a gathering: each speaks where they sit
    const o = this.game.entities?.get?.(q.b);
    if (!o || o.dead || o.removed || o.state === 'sleep') return false;
    return Math.hypot(e.x - o.x, e.y - o.y) <= MEET * 3 && this.sameRoof(e, o);
  }

  show(q) {
    if (!q.e || q.e.dead || q.e.removed) return;
    safe(() => (typeof q.e.say === 'function' ? q.e.say(q.text, { kind: 'say', talk: true }) : this.game.bubbles?.say?.(q.e, q.text, { kind: 'say', duration: 2.6 })));
    this.log.push({ t: this.now, at: this.t, day: this.game.clock?.day ?? 1, hour: this.game.clock?.hour ?? 12, a: q.a, b: q.b, text: q.text, by: q.by, kind: q.kind, conv: q.conv || null, via: q.via || null });
    if (this.log.length > LOG_MAX) this.log.shift();
    this.game.bus?.emit('god_village_talk', { a: q.a, b: q.b, text: q.text, kind: q.kind, conv: q.conv || null });
  }

  serialize() {
    return { log: this.log.slice(-80), seq: this.seq };
  }

  deserialize(d) {
    this.log = Array.isArray(d?.log) ? d.log.filter((x) => x && typeof x.text === 'string').slice(-80) : [];
    this.seq = Number(d?.seq) || this.log.length;
    this.queue = [];
    this.met = {};
  }
}

export { isMinor };
