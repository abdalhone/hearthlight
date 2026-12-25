// The village talking, step 10 (DESIGN §53; the author: "I am still unable to see conversations
// between the villagers. They do not speak in chat or when they get close to each other"; "a
// villager's day should run by the game's rules, without AI; the AI is the brain, the thinking
// pattern, when something goes wrong and when they think"). `god.convo`.
//
// It deepens the fix round's greetings (chatter.js, which still finds who meets): when two people
// meet and one has a reason, they hold a short conversation of two to six lines. The game's rules
// choose who talks, the topic and what is at stake from their real lives (the purse and larder,
// work and a failed step, a birth or a house going up, a death, a raid, a great one, the god and
// its doings, a warning, a follower's power, love, a quarrel, a secret, a betrayer's whisper),
// and what comes of it, from the fixed list the topic offers (OUTCOMES; Claude may only pick from
// it). The words are the offline rules' (varied; a pair never hears the same line twice in a row)
// or, for close bonds and weighty topics, Claude's: one budgeted call writes the whole exchange as
// both people (ask.js, marked who answered). Each line goes over the speaker's head one at a time
// (chatter's queue) and into the talk log.
//
// Talk changes things: bonds warm or cool, news passes (who told whom; it may bend a little),
// faith rises or falls, a warning is passed on, a plan is made and carried out by the rules (lend
// coin, bring food, help build, go to the stones together, join a hunt, keep apart), a quarrel
// starts or is made up, two grow fond (step 9's matches read it), a betrayer's whisper wins
// someone over or is refused and reported. People remember the conversations that mattered
// (MEM_MAX each), refer back to them, keep or tell secrets, and remember a lie when the truth
// comes out. Places gather people (the Kettle in the evening, the square by day, the Moot, a
// funeral, a birth, the stones) and three or more talk together there.
//
// Children talk (play, chores, the great ones as stories, the god as their parents speak of it)
// and are talked about, but no conversation recruits a child to a plot, offers, sends or harms
// one, or empowers one; their outcomes are only CHILD_OUTCOMES. Babies do not talk (chatter.can).
//
//   begin(a, b, { meet, topic })  a conversation if one has a reason, else null
//   group(place, members)         a group conversation
//   reasons(a, b)                 every reason either has, weighed
//   byId(id) / of(id, n)          conversations
//   memOf(id) / secretsOf(id)     what they remember and keep
//   inTalk(e) / partnerOf(e)      for the npc's day: stand and face
//   update(dt)                    plans due, gatherings, Claude in flight
//   serialize() / deserialize(d)

import { isMinor } from '../core/people.js';
import { DAY_SECONDS } from '../core/constants.js';
import { shortName } from './names.js';
import { urgent } from './urgent.js';
import { askClaude } from './ask.js';
import { bondOf, adjust, setTag, confidants, kinIds, mourners } from './kin.js';
import { bentOf } from './backstories.js';
import { WARNINGS } from './warnings.js';
import { GOD_RUMORS } from './gossip.js';
import { powerOf } from './powers.js';
import { RUMOR_KINDS } from '../ai/social/rumors.js';
import * as D from './converse_data.js';

const HOUR = DAY_SECONDS / 24;
// What someone says of the god: as they say it, as the hearer remembers it ("you told me…"), and
// as the log tells it.
const GOD_GISTS = {
  for: [
    ['the stones were warm under my hand', 'the stones were warm under your hand', 'the stones were warm under {a}\'s hand'],
    ['it answered me, once', 'it answered you, once', 'it answered {a} once'],
    ['it gave power to one of ours; I saw it', 'it gave power to one of ours, and you saw it', 'it gave power to one of the village'],
    ['it watches over us', 'it watches over us', 'it watches over the village'],
  ],
  against: [
    ['the shrine is cursed', 'the shrine is cursed', 'the shrine is cursed'],
    ['the stones want something of us', 'the stones want something of us', 'the stones want something of the village'],
    ['it sends our people off to die', 'it sends our people off to die', 'it sends people off to die'],
    ['nothing that old gives for free', 'nothing that old gives for free', 'nothing that old gives for free'],
  ],
  unsure: [
    ['I felt something in the wood, and I don\'t know what it is', 'you felt something in the wood', '{a} felt something in the wood'],
    ['something up there is awake', 'something up there is awake', 'something up there is awake'],
    ['the old stones feel different lately', 'the old stones feel different lately', 'the old stones feel different lately'],
  ],
};
const LINE_SECONDS = 1.7; // a line's turn in the talk (chatter's LINE_GAP and a little)

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());
const lower = (s) => String(s || '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
const keyOf = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\.\./g, '.').replace(/\?\./g, '?').replace(/!\./g, '!').trim();

export class Converse {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.convs = [];
    this.mem = {}; // id -> [{ day, t, with, topic, outcome, gist, lie?, from? }]
    this.secrets = {}; // id -> [{ key, text, about, from, day, told: [] }]
    this.heard = {}; // id -> [{ rid, from, day }] a bent version they were told
    this.plans = [];
    this.avoid = {}; // pair key -> day until
    this.quarrels = {}; // pair key -> day it started
    this.lastLines = {}; // pair key -> the lines of their last conversation
    this.lastTopic = {}; // pair key -> topic
    this.chains = {}; // rumor id -> [{ from, to, day, bent }]
    this.talking = {}; // id -> { until, with }
    this.faithMoved = {}; // id -> { day, n } (talk's faith changes today)
    this.griefTalks = {}; // 'id:dead' -> times they talked of that death
    this.calls = new Set(); // conversations whose Claude call this session made (in flight)
    this.groupAt = {}; // gathering id -> clock t
    this.stats = {}; // day -> { convs, groups, claude, byOutcome, byKind, byTopic }
    this.claudeDay = null;
    this.claudeN = 0;
    this.inFlight = 0;
    this.pending = []; // { id, a, b, topic, members } (decided offline on load)
    this.seq = 0;
    this.t = 0;
    this._scanAt = 0;
    this._listening = false;
    this.rand = () => Math.random();
    this.hooks = this.makeHooks();
  }

  get now() {
    return this.game.clock?.t ?? this.t;
  }
  get today() {
    return this.game.clock?.day ?? 1;
  }
  get hour() {
    return this.game.clock?.hour ?? 12;
  }

  // ---------------------------------------------------------------- who they are

  ent(id) {
    return typeof id === 'string' ? this.game.entities?.get?.(id) || null : id || null;
  }
  name(e) {
    const x = this.ent(e);
    return x ? shortName(x) : String(e || 'someone');
  }
  minor(e) {
    return !!e && safe(() => isMinor(this.game, e), false);
  }
  bond(a, b) {
    return safe(() => bondOf(this.god, a.id || a, b.id || b), null) || { warmth: 0, trust: 50, kind: null, label: '', tags: [] };
  }
  warm(a, b) {
    return this.bond(a, b).warmth || 0;
  }
  faithOf(e) {
    return this.god.faith?.peek?.(e.id) || { faith: 0, fear: 0, stance: 'unaware' };
  }
  isKin(a, b) {
    return safe(() => kinIds(this.god, a.id).has(b.id), false);
  }
  forGod(e) {
    const f = this.faithOf(e);
    return (f.faith || 0) >= 40 && (f.fear || 0) < 40;
  }
  againstGod(e) {
    const f = this.faithOf(e);
    return (f.fear || 0) >= 35 || f.stance === 'refused' || (this.god.warnings?.knownCount?.(e.id) || 0) > 0;
  }
  inTalk(e) {
    const r = this.talking[e?.id];
    return !!r && r.until > this.t && !(r.since && Date.now() - r.since > 45000);
  }
  partnerOf(e) {
    const r = this.talking[e?.id];
    if (!r || r.until <= this.t) return null;
    if (r.since && Date.now() - r.since > 45000) return null; // Claude never kept them standing longer
    return this.ent(r.with);
  }
  avoids(a, b) {
    return (this.avoid[keyOf(a.id, b.id)] || 0) >= this.today;
  }
  byId(id) {
    return this.convs.find((c) => c.id === id) || null;
  }
  of(id, n = 3) {
    return this.convs.filter((c) => c.a === id || c.b === id || c.members?.includes(id)).slice(-n);
  }
  memOf(id) {
    return this.mem[id] || [];
  }
  secretsOf(id) {
    return this.secrets[id] || [];
  }
  dayStats(day = this.today) {
    return (this.stats[day] ||= { convs: 0, groups: 0, claude: 0, byOutcome: {}, byKind: {}, byTopic: {} });
  }

  // ---------------------------------------------------------------- news

  rumors() {
    return this.game.village?.rumors?.list || [];
  }
  tplOf(r) {
    return r.tpl || r.text || GOD_RUMORS[r.kind]?.text || RUMOR_KINDS[r.kind]?.text || '';
  }
  versionOf(r, id) {
    return r.versions?.[id] || this.tplOf(r);
  }
  newsText(r, speaker, version = null) {
    const R = this.game.village?.rumors;
    let t = null;
    if (typeof R?.render === 'function') t = safe(() => R.render(r, speaker.id, version ? { version } : {}), null);
    if (!t) {
      const v = r.victim ? (r.victim === speaker.id ? 'I' : this.name(r.victim)) : 'someone';
      t = String(version || this.versionOf(r, speaker.id)).replace(/\{v\}/g, v).replace(/\{beast\}/g, r.beast || 'a beast').replace(/\{lyra\}/g, 'Lyra').replace(/\{stranger\}/g, 'the stranger');
    }
    if (r.victim && r.victim !== speaker.id) t = String(t).replace(new RegExp(`\\b${r.victim}\\b`, 'g'), this.name(r.victim));
    t = String(t).replace(/^me says\b/i, 'I say').replace(/(^|[;,:] |and |, )me (?=[a-z])/gi, '$1I ').replace(/\s+/g, ' ').trim();
    return t.replace(/[.!]$/, '');
  }
  childSafe(r) {
    return !(RUMOR_KINDS[r.kind]?.adultsOnly || GOD_RUMORS[r.kind]?.adultsOnly || (r.severity || 0) >= 0.8 || String(r.kind).startsWith('god_warn'));
  }
  knows(r, id) {
    return Array.isArray(r.heardBy) && r.heardBy.includes(id);
  }
  // News the teller has and the hearer has not, freshest god news first.
  newsFor(s, h, { god = null } = {}) {
    const kid = this.minor(h) || this.minor(s);
    const out = [];
    for (const r of this.rumors()) {
      if (!this.knows(r, s.id) || this.knows(r, h.id) || r.victim === h.id) continue;
      if (kid && !this.childSafe(r)) continue;
      const isGod = !!GOD_RUMORS[r.kind];
      // A warning travels only as a warning (the warnings' own rules), never as news (tester, step 10).
      if (String(r.kind).startsWith('god_warn')) continue;
      // A child hears of the god only as their parents speak of it (DESIGN §53.6).
      if (kid && isGod) continue;
      if (god === true && !isGod) continue;
      if (god === false && isGod) continue;
      const age = this.now - (Number.isFinite(r.t) ? r.t : this.now);
      if (age > DAY_SECONDS * 2) continue;
      out.push([(r.severity || 0.3) * 2 - age / DAY_SECONDS + (isGod ? 0.5 : 0), r, age]);
    }
    out.sort((x, y) => y[0] - x[0]);
    return out.length ? { rumor: out[0][1], age: out[0][2] } : null;
  }

  // The rumor passes from s to h, face to face; it may bend a little (once, from a straight teller).
  pass(r, s, h) {
    const R = this.game.village?.rumors;
    const straight = this.tplOf(r);
    const told = this.versionOf(r, s.id);
    if (typeof R?.hear === 'function') safe(() => R.hear(r, h.id, s.id, this.rand));
    if (!Array.isArray(r.heardBy)) r.heardBy = [];
    if (!r.heardBy.includes(h.id)) r.heardBy.push(h.id);
    r.versions ||= {};
    let now = r.versions[h.id] || told;
    if (now === straight && told === straight && this.rand() < 0.3) {
      const rule = D.BEND.find(([re]) => re.test(straight));
      if (rule) {
        const outs = rule[1];
        now = straight.replace(rule[0], outs[Math.floor(this.rand() * outs.length)]);
      }
    }
    if (now !== straight) r.versions[h.id] = now;
    const bent = now !== straight;
    const chain = (this.chains[r.id] ||= []);
    chain.push({ from: s.id, to: h.id, day: this.today, bent });
    if (chain.length > 12) chain.shift();
    if (bent) {
      const list = (this.heard[h.id] ||= []);
      list.push({ rid: r.id, from: s.id, day: this.today });
      if (list.length > 4) list.shift();
    }
    safe(() => this.game.village?.onHeard?.(h.id, r, s.id));
    if (String(r.kind).startsWith('god_warn_')) safe(() => this.god.warnings?.heard?.(h.id, r.kind.slice(9)));
    this.game.bus?.emit('god_village_news', { a: s.id, b: h.id, kind: r.kind, bent });
    return { bent, text: this.newsText(r, h, now !== straight ? now : null) };
  }

  // ---------------------------------------------------------------- reasons

  reasons(a, b) {
    const out = [];
    for (const [s, h] of [[a, b], [b, a]]) this.reasonsOf(s, h, out);
    return out;
  }

  reasonsOf(s, h, out) {
    const add = (topic, weight, facts = {}) => {
      if (weight > 0) out.push({ topic, s, h, weight, facts });
    };
    const G = this.god;
    const kidS = this.minor(s);
    const kidH = this.minor(h);
    const kid = kidS || kidH;
    // News first (it is anyone's, a child's too when it is child-safe).
    const gn = !kid && this.newsFor(s, h, { god: true });
    if (gn) add('godnews', 2.6 + Math.max(0, 1 - gn.age / (12 * HOUR)) * 1.5 + (gn.rumor.severity || 0), { ex: gn.rumor.victim === s.id ? 'own' : 'ex', rumor: gn.rumor, news: this.newsText(gn.rumor, s), told: this.newsText(gn.rumor, { id: 'narrator' }) });
    const nw = this.newsFor(s, h, { god: kid ? null : false });
    if (nw) add('news', 1 + (nw.rumor.severity || 0.3) * 1.5, { ex: nw.rumor.victim === s.id ? 'own' : 'ex', rumor: nw.rumor, news: this.newsText(nw.rumor, s), told: this.newsText(nw.rumor, { id: 'narrator' }) });
    // The great ones (children tell them as stories).
    const beast = this.liveBeast();
    if (kid) {
      if (kidS && kidH) add('play', 1.4 + this.rand() * 0.4, nw ? { news: this.newsText(nw.rumor, s), rumor: nw.rumor } : {});
      if (kidH && !kidS && this.isKin(s, h)) add('chores', 1.3);
      if (beast && kidS) add('stories', 1 + this.rand() * 0.4, { beast });
      if (kidS && kidH) {
        const par = this.parentOf(s);
        if (par) add('godkid', 1.05, { k: this.kinWord(par, s), gist: this.forGod(par) ? 'the stones look after us' : 'the stones are bad and we mustn\'t go near' });
      }
      return;
    }
    // A betrayer's whisper (step 5): only between two, never to a child.
    const plot = G.betrayal?.plotOf?.(s);
    if (plot && !plot.reportedBy && (plot.stage === 'brooding' || plot.stage === 'gathering') && !plot.allies.includes(h.id) && !(plot.asked || []).includes(h.id) && G.betrayal.can(h) && !G.betrayal.plotOf(h)) {
      const ranked = safe(() => G.betrayal.rankAllies(s), []) || [];
      const me = ranked.find(([o]) => o.id === h.id);
      const why = (plot.reasons || []).find((x) => ['learned', 'fear', 'grudge', 'doubt'].includes(x.kind));
      if (me) add('whisper', 4 + me[1], { plot, score: me[1], stake: lower(why?.text || 'it wants a door, not a worshipper.') });
    }
    // The truth comes out: they were told a bent version, and here is one who saw it.
    for (const x of this.heard[s.id] || []) {
      const r = this.rumors().find((q) => q.id === x.rid);
      if (!r || x.from === h.id) continue;
      if ((r.saw || []).includes(h.id) || r.victim === h.id) {
        add('truth', 1.6, { rumor: r, third: this.name(x.from), thirdId: x.from, bent: this.newsText(r, s, r.versions?.[s.id]), true: this.newsText(r, h, this.tplOf(r)) });
        break;
      }
    }
    // The household's purse and larder.
    const H = G.households;
    const hs = safe(() => H?.of?.(s.id), null);
    const hh = safe(() => H?.of?.(h.id), null);
    const st = hs ? safe(() => H.standing(hs), null) : null;
    if ((st === 'struggling' || st === 'desperate') && hs !== hh) {
      const say = { food: 'the larder\'s near empty', firewood: 'the hearth\'s nearly out', repair: 'the roof leaks', coin: 'the coin jar\'s empty' };
      const needs = (safe(() => H.needs(hs), []) || []).map((n) => say[n.kind] || lower(n.text)).slice(0, 2);
      add('purse', st === 'desperate' ? 3.2 : 2, { stake: needs.length ? `${needs.join(', and ')}.` : 'we\'ve nothing put by.', house: this.houseName(hs), hid: hs.id, standing: st });
    }
    // Work: a step that failed today (step 8).
    const job = safe(() => G.economy?.jobOf?.(s.id), null);
    if (job?.fail && job.fail.day === this.today && !job.fail.decision) add('work', 1.8, { cause: lower(job.fail.text || 'it stopped'), causeId: job.fail.cause });
    // A birth, or a child on the way (step 9).
    const B = G.births;
    const born = (B?.log || []).filter((x) => x.day >= this.today - 2).slice(-1)[0];
    const preg = (B?.preg || []).find((p) => !p.done && p.since >= this.today - 3);
    if (born) {
      const near = hs?.id === born.house || hh?.id === born.house;
      const ownB = hs?.id === born.house;
      add('birth', 1.3 + (near ? 1 : 0), { ex: ownB ? 'own' : 'ex', about: `the new baby, ${born.name?.split(' ')[0] || 'a little one'}`, baby: born.name?.split(' ')[0] || 'the baby', house: this.houseName(H?.get?.(born.house)), stake: `${(born.parents || []).join(' and ')} have a baby, ${born.name?.split(' ')[0] || 'a little one'}.`, blessed: !!(B.preg || []).find((p) => p.born === born.id)?.blessed, house_id: born.house });
    } else if (preg) {
      const ownP = hs?.id === preg.house;
      add('birth', 1.1 + (ownP ? 1 : 0), { ex: ownP ? 'pregOwn' : 'preg', mother: String(preg.motherName || 'she').split(' ')[0], due: Math.max(1, preg.due - this.today), about: `${preg.motherName}'s child on the way`, baby: 'the baby', house: this.houseName(H?.get?.(preg.house)), stake: `${preg.motherName} is with child, due on day ${preg.due}.`, blessed: !!preg.blessed, house_id: preg.house });
    }
    // Building (step 9).
    const P = (G.building?.projects || []).filter((x) => x.state !== 'done' && x.state !== 'abandoned').sort((x, y) => (y.for === hs?.id) - (x.for === hs?.id))[0];
    if (P) add('building', 1 + (P.for && (P.for === hs?.id || P.for === hh?.id) ? 1.2 : 0) + (P.state === 'stopped' || P.state === 'thinking' ? 0.4 : 0), { stake: lower(safe(() => G.building.what(P), 'a house') || 'a house'), cause: P.fail?.text ? cap(P.fail.text) : 'Wood and coin, as ever.', project: P });
    // A death (in the last three days).
    const death = this.lastDeath();
    if (death) {
      const mourns = safe(() => mourners(G, death.id).has(s.id), false);
      const gk = `${s.id}:${death.id}`;
      if ((this.griefTalks[gk] || 0) < D.GRIEF_TALKS && (mourns || this.today - death.day <= 1)) add('grief', (mourns ? 3 : 1.2) - (this.today - death.day) * 0.3, { dead: death.name, deadId: death.id, stake: death.how || 'Gone, just like that.', byGod: !!death.byGod, griefKey: gk });
    }
    // Danger: a raid, a hunt out, a great one alive.
    const R = G.raids;
    const lastRaid = (R?.history || []).slice(-1)[0];
    const raidNow = safe(() => R.on(), false);
    const hunt = (G.hunts?.active?.() || [])[0];
    if (raidNow || (lastRaid && lastRaid.day >= this.today - 1)) add('danger', 2.2, { stake: raidNow ? 'The raiders are in the village now!' : lastRaid?.outcome === 'saved' || lastRaid?.outcome === 'won' ? 'We beat the raiders off, this time.' : 'The raiders took what they wanted.', about: 'the raid', beast: beast || 'the raiders', saved: lastRaid?.outcome === 'saved' || lastRaid?.outcome === 'won', hunt });
    else if (hunt) add('danger', 1.6, { stake: `They've gone after ${this.beastName(hunt.boss)}.`, about: `the hunt for ${this.beastName(hunt.boss)}`, beast: this.beastName(hunt.boss), hunt });
    else if (beast && this.rand() < 0.3) add('danger', 0.8, { stake: `They say ${beast} is still out there.`, about: beast, beast });
    // The god.
    const fs = this.faithOf(s);
    const fh = this.faithOf(h);
    if (G.faith?.can?.(s) && ((fs.faith || 0) >= 25 || (fs.fear || 0) >= 25)) {
      const pro = this.forGod(s) && !this.againstGod(s);
      const side = pro ? 'for' : this.againstGod(s) ? 'against' : 'unsure';
      const [gist, gistYou, gist3] = this.pickOne(GOD_GISTS[side]);
      add('god', 1.1 + Math.abs((fs.faith || 0) - (fh.faith || 0)) / 60 + (fs.fear || 0) / 120, { gist, gistYou, gist3, pro, side });
    }
    // Fix round 4 (§57.4): the god's servant, sent to spread its word, tells the one they came to.
    const pr = safe(() => G.servant?.preachFacts?.(s, h), null);
    if (pr) add('praise', 6, pr);
    // A warning found in the world (step 5) spreads by talk.
    const W = G.warnings;
    // Fix round 4 (§57.2): only the one who found it tells, and only to someone close (their trusted
    // few, kin and friends they trust); hearsay is not passed on again.
    const known = Object.keys(safe(() => W.knows(s.id), {}) || {}).filter((w) => WARNINGS[w] && W.knows(s.id)[w] === 'found' && !(W.knows(h.id) || {})[w]);
    if (known.length && G.faith?.can?.(h) && safe(() => confidants(G, s.id).includes(h.id), false)) {
      const w = known[0];
      const gist = lower(String(WARNINGS[w].rumor?.you || WARNINGS[w].name).replace(/\{v\}/g, 'I'));
      const nm = String(WARNINGS[w].name || 'an old warning');
      add('warning', 1.6 + (fs.fear || 0) / 60 + (this.bond(s, h).trust || 50) / 200, { warn: w, gist: this.warnGist(w), name: nm.charAt(0).toLowerCase() + nm.slice(1), said: gist });
    }
    // A follower's power or level (the curious one asks).
    const gift = G.giftOf?.(h);
    const lv = safe(() => G.prowess?.levelOf?.(h), 1) || 1;
    if ((gift || lv >= 3) && G.faith?.can?.(s)) add('follower', 1 + (gift ? 0.3 : 0) + bentOf(s.id, 'curious') * 0.5, { power: gift ? powerOf(gift.power)?.name?.toLowerCase() || 'a power' : 'strength', level: lv, stake: gift ? `They say you can call ${powerOf(gift.power)?.name?.toLowerCase() || 'a power'} now, ${this.name(h)}.` : `They say you've grown strong, ${this.name(h)}. Level ${lv}, the watch says.` });
    // Love (step 9's matches read the fondness).
    const bs = this.bond(s, h);
    const bh = this.bond(h, s);
    if (this.unattached(s) && this.unattached(h) && !this.isKin(s, h) && this.ageGap(s, h) <= 12 && (bs.warmth >= 20 || bs.tags?.includes?.('crush'))) add('love', 1.1 + bs.warmth / 40 + (bs.tags?.includes?.('crush') ? 0.8 : 0), {});
    // A quarrel: a grudge, a rivalry, an enemy, a debt overdue, a quarrel lately.
    const debt = safe(() => H.debtBetween(s.id, h.id), null);
    const qDay = this.quarrels[keyOf(s.id, h.id)];
    const sour = bs.kind === 'enemy' || bs.kind === 'rival' || bs.tags?.includes?.('grudge') || bs.warmth <= -25;
    if (sour || (debt && debt.to === s.id) || qDay != null) {
      const stake = debt && debt.to === s.id ? `you still owe us ${Math.round(debt.owed)} coin.` : qDay != null ? 'what you said to me.' : bs.tags?.includes?.('grudge') ? 'what you did. I\'ve not forgotten.' : 'the way you look at me.';
      const why = debt && debt.to === s.id ? 'a debt' : qDay != null ? 'what was said' : bs.tags?.includes?.('grudge') ? 'an old grudge' : 'bad blood';
      add('quarrel', 1.3 + Math.abs(bs.warmth) / 60 + (qDay != null ? 0.4 : 0), { stake: cap(stake), debt, since: qDay, why });
    }
    // A secret of their own, to one they trust; or someone else's, to tell or to keep.
    const own = this.ownSecret(s, h);
    if (own && safe(() => confidants(G, s.id, 4).includes(h.id), false)) add('secret', 1.5, { secret: own.text, retell: own.retell, key: own.key, owner: s.id });
    const held = this.secretsOf(s.id).find((x) => x.about !== h.id && x.about !== s.id && !(x.told || []).includes(h.id) && !this.secretsOf(h.id).some((y) => y.key === x.key));
    if (held && !this.minor(h)) {
      const chance = this.tellChance(s, held);
      if (chance >= 0.2) add('gossip', 0.6 + chance * 1.2, { secret: held.retell || held.text, retell: held.retell, key: held.key, owner: held.about, third: this.name(held.about), chance });
    }
    // Children: grown people talk about theirs.
    const kids = hs ? safe(() => H.children(hs), []) || [] : [];
    if (kids.length) add('kids', 1.1, { k: shortName(kids[0]) });
    void bh;
  }

  pickOne(list) {
    return list[Math.floor(this.rand() * list.length)];
  }

  liveBeast() {
    const B = this.game.bosses;
    const ids = safe(() => this.god.hunts?.known?.(), []) || [];
    for (const id of ids) if (safe(() => B?.status?.(id), 'alive') !== 'defeated') return this.beastName(id);
    return null;
  }
  beastName(id) {
    const b = safe(() => this.game.bosses?.get?.(id), null);
    const n = b?.name || (id ? cap(String(id).replace(/_/g, ' ')) : 'the beast');
    return n.replace(/^The /, 'the ');
  }
  houseName(h) {
    if (!h) return 'their house';
    const L = safe(() => this.game.locations?.get?.(h.house), null);
    const n = L?.name || h.name || 'their house';
    return /^(the|their) /i.test(n) ? `the ${n.replace(/^(the|their) /i, '')}` : `the ${n}`;
  }
  parentOf(c) {
    const fam = c.profile?.family?.parent || [];
    for (const id of fam) {
      const p = this.ent(id);
      if (p && !p.dead) return p;
    }
    const H = this.god.households;
    const h = safe(() => H?.of?.(c.id), null);
    const head = h?.head && this.ent(h.head);
    return head && head !== c && !this.minor(head) ? head : null;
  }
  kinWord(par, c) {
    const lbl = this.bond(c, par).label;
    if (lbl === 'parent' || lbl === 'family') return par.profile?.sex === 'f' || /\b(mother|ma|wife)\b/i.test(par.profile?.role || '') ? 'ma' : 'da';
    return shortName(par);
  }
  warnGist(w) {
    const W = WARNINGS[w];
    const t = String(W?.rumor?.text || W?.text || W?.name || 'something old').replace(/^\{v\} (found|saw|says|read|heard) /, '').replace(/\{v\}/g, 'someone');
    const cut = t.split(/[:;]/).slice(-1)[0].trim();
    return lower(cut.length > 12 && cut.length < 120 ? cut : W?.name || 'something old');
  }
  lastDeath() {
    const G = this.god;
    const ev = (G.growth?.events || []).filter((x) => x.kind === 'death' && x.day >= this.today - 3).slice(-1)[0];
    const m = (G.households?.moments || []).filter((x) => x.kind === 'death' && x.day >= this.today - 3).slice(-1)[0];
    const pick = ev && (!m || ev.day >= m.day) ? { id: ev.id, name: ev.name, day: ev.day } : m ? { id: m.who, name: this.name(m.who), day: m.day, how: m.text } : null;
    if (!pick) return null;
    pick.name = String(pick.name || 'them').split(' ')[0];
    pick.byGod = this.rumors().some((r) => r.kind === 'god_hunt_dead' && r.victim === pick.id);
    return pick;
  }
  unattached(e) {
    if (this.minor(e)) return false;
    const gr = this.god.growth;
    if (gr?.unattached) return safe(() => gr.unattached(e), false);
    return false;
  }
  ageGap(a, b) {
    const age = (e) => safe(() => this.game.calendar?.ageOf?.(e.id), null) ?? e.profile?.age ?? 30;
    return Math.abs(age(a) - age(b));
  }
  tellChance(s, held) {
    const b = this.bond(s, held.about);
    let p = 0.15 + 0.35 * bentOf(s.id, 'curious') + (D.TALKERS.has(s.id) ? 0.3 : 0) - (b.trust - 50) / 150 - (this.isKin(s, this.ent(held.about) || { id: held.about }) ? 0.35 : 0) - bentOf(s.id, 'devout') * 0.15;
    if (b.warmth <= -20) p += 0.25;
    return Math.max(0, Math.min(0.95, p));
  }
  // A thing true of them they keep to themselves (DESIGN §53.3).
  ownSecret(s, h) {
    const G = this.god;
    const has = (key) => this.secretsOf(h.id).some((x) => x.key === key);
    const mk = (kind, third = null, gist = null) => {
      const key = `${s.id}:${kind}${third ? `:${third}` : ''}`;
      if (has(key)) return null;
      const sub = (t) => t.replace('{third}', third ? this.name(third) : 'them').replace('{gist}', gist || 'something old').replace('{owner}', this.name(s));
      return { key, kind, text: lower(sub(D.SECRET_WORDS[kind])), retell: sub(D.SECRET_RETELL[kind]) };
    };
    for (const o of G.people?.() || []) {
      if (o === s || o === h || o.dead || this.minor(o)) continue;
      const b = this.bond(s, o);
      if ((b.tags?.includes?.('crush') || b.warmth >= 60) && this.unattached(s) && this.unattached(o) && !this.isKin(s, o)) {
        const x = mk('fond', o.id);
        if (x) return x;
        break;
      }
    }
    const H = G.households;
    const hs = safe(() => H?.of?.(s.id), null);
    const debt = (H?.threads?.list || []).find((t) => t.kind === 'debt' && t.owed > 0 && t.a === s.id && t.b !== h.id);
    if (debt) {
      const x = mk('debt', debt.b);
      if (x) return x;
    }
    const f = this.faithOf(s);
    if (f.stance === 'follower' && (f.fear || 0) >= 30) {
      const x = mk('doubt');
      if (x) return x;
    }
    const w = Object.keys(safe(() => G.warnings.knows(s.id), {}) || {})[0];
    if (w && WARNINGS[w]) {
      const x = mk('warning', null, this.warnGist(w));
      if (x) return x;
    }
    if (hs && safe(() => H.standing(hs), '') === 'desperate') {
      const x = mk('hunger');
      if (x) return x;
    }
    return null;
  }

  // ---------------------------------------------------------------- beginning one

  begin(a, b, { meet = null, topic = null, force = false } = {}) {
    if (!a || !b || a === b || a.dead || b.dead || a.removed || b.removed) return null;
    if (!force && (this.inTalk(a) || this.inTalk(b))) return null;
    if (!force && (urgent(this.game, a) || urgent(this.game, b))) return null; // §59.1: an errand is not stopped for a chat
    if (this.avoids(a, b) && !force) return null;
    const list = this.reasons(a, b).filter((r) => !topic || r.topic === topic);
    if (!list.length) return null;
    const key = keyOf(a.id, b.id);
    let best = null;
    let bw = -Infinity;
    for (const r of list) {
      const w = r.weight + this.rand() * 0.6 - (this.lastTopic[key] === r.topic ? 0.8 : 0);
      if (w > bw) {
        bw = w;
        best = r;
      }
    }
    if (!best || (!force && !topic && best.weight < D.REASON_MIN)) return null;
    return this.hold(best, { meet });
  }

  allowed(ctx) {
    const kid = this.minor(ctx.s) || this.minor(ctx.h) || (ctx.members || []).some((m) => this.minor(m));
    let list = (D.TOPIC_OUTCOMES[ctx.topic] || ['none']).filter((o) => this.possible(ctx, o));
    if (kid) list = list.filter((o) => D.CHILD_OUTCOMES.has(o));
    // Fix round 2, item 5 (DESIGN §55.5): talk turns someone against the god only when one of them
    // knows a real wrong of it (the teller tells it). A warning to someone who knows only kindness from
    // it is met with doubt ("the stones healed my boy"): it is not taken up.
    const R = this.god.regard;
    if (R) {
      const wrong = R.knows(ctx.s?.id) > 0 || R.knows(ctx.h?.id) > 0;
      if (!wrong) list = list.filter((o) => o !== 'faith_down' && !(o === 'doubt' && R.goodOf(ctx.h?.id) > 0));
      if (!wrong && R.goodOf(ctx.h?.id) > 0) list = list.filter((o) => o !== 'warning');
    }
    return list.length ? list : ['none'];
  }

  possible(ctx, o) {
    const { s, h, facts: f } = ctx;
    const G = this.god;
    const H = G.households;
    const grown = !this.minor(s) && !this.minor(h);
    switch (o) {
      case 'plan_lend': {
        const hh = safe(() => H.of(h.id), null);
        return grown && !!hh && hh.id !== f.hid && (hh.store?.coin || 0) >= 12 && !this.planFor('lend', h.id, s.id);
      }
      case 'plan_food': {
        const hh = safe(() => H.of(h.id), null);
        return grown && !!hh && hh.id !== f.hid && (safe(() => H.foodDays(hh), 0) || 0) >= 6 && !this.planFor('food', h.id, s.id);
      }
      case 'plan_build':
        return grown && !!f.project && !f.project.builders?.includes?.(h.id) && !!safe(() => G.building.canBuild(h), false) && !this.planFor('build', h.id);
      case 'plan_stones':
        return grown && !!G.faith?.can?.(s) && !!G.faith?.can?.(h) && (this.faithOf(s).faith || 0) >= 30 && (this.faithOf(h).faith || 0) >= 20 && !G.shrine?.broken && this.faithOf(h).stance !== 'refused';
      case 'plan_hunt':
        return grown && !!f.hunt && safe(() => G.hunts.canSend(s, f.hunt.boss).ok, false) && !f.hunt.members?.includes?.(s.id);
      case 'plan_avoid':
        return true;
      case 'faith_up':
      case 'faith_down':
      case 'doubt': {
        // Talk moves one person's faith at most FAITH_TALKS times a day (the steps 2–9 balance holds).
        const who = ctx.topic === 'follower' ? s : h;
        return grown && !!G.faith?.can?.(who) && this.faithMoves(who) < D.FAITH_TALKS;
      }
      case 'warning':
        return grown && !!f.warn && !!G.faith?.can?.(h);
      case 'praise_lie':
        return grown && (safe(() => G.regard.knows(h.id), 0) || 0) > 0;
      case 'share_why':
        return !!f.causeId && !!safe(() => G.economy.tradeOf(h.id), null);
      case 'fond':
        return grown && this.unattached(s) && this.unattached(h) && !this.isKin(s, h) && this.ageGap(s, h) <= 12;
      case 'news':
        return !!f.rumor && (!(this.minor(h) || this.minor(s)) || this.childSafe(f.rumor));
      case 'won_over':
        return grown && !!f.plot && !f.plot.done && !G.servant?.is?.(h.id); // fix round 4: a servant is never won over
      case 'refused':
      case 'reported':
        return grown && !!f.plot && !f.plot.done;
      case 'confided':
      case 'secret_told':
      case 'secret_kept':
        return grown;
      default:
        return true;
    }
  }

  faithMoves(e) {
    const r = this.faithMoved[e.id];
    return r && r.day === this.today ? r.n : 0;
  }
  movedFaith(e) {
    const r = this.faithMoved[e.id];
    this.faithMoved[e.id] = r && r.day === this.today ? { day: r.day, n: r.n + 1 } : { day: this.today, n: 1 };
  }

  planFor(kind, a, b = null) {
    return this.plans.some((p) => p.kind === kind && p.a === a && (b == null || p.b === b) && p.state === 'planned');
  }

  // The rules' own choice from the list.
  decide(ctx, allowed) {
    const { s, h, topic, facts: f } = ctx;
    const can = (o) => allowed.includes(o);
    const r = this.rand();
    const wh = this.warm(h, s);
    const fh = this.faithOf(h);
    const first = (...os) => os.find(can) || allowed[0];
    switch (topic) {
      case 'purse':
        if (wh >= 25 || this.isKin(h, s)) return first('plan_lend', 'plan_food', 'warm');
        if (wh >= 5) return first('plan_food', 'warm');
        return first(wh >= -10 ? 'warm' : 'cool', 'cool');
      case 'work':
        return first('share_why', wh >= 0 ? 'warm' : 'cool');
      case 'birth':
        if (f.blessed && can('faith_up')) return 'faith_up';
        if (can('fond') && wh >= 30 && r < 0.45) return 'fond';
        return first('warm');
      case 'building': {
        const head = f.project?.for ? this.god.households?.get?.(f.project.for)?.head : null;
        const toHead = head ? this.warm(h, { id: head }) : 0;
        if (can('plan_build') && (toHead >= 20 || (head && this.isKin(h, { id: head })) || r < 0.3)) return 'plan_build';
        return first(wh >= -5 ? 'warm' : 'cool');
      }
      case 'grief':
        if (wh <= -15) return first('quarrel', 'warm');
        if (f.byGod && can('faith_down')) return 'faith_down';
        return first('warm');
      case 'danger':
        if (can('plan_hunt') && ((this.faithOf(s).faith || 0) >= 50 || bentOf(s.id, 'proud') + bentOf(s.id, 'ambitious') >= 0.7)) return 'plan_hunt';
        if (f.saved && can('faith_up') && (fh.faith || 0) >= 15) return 'faith_up';
        if (can('doubt') && ((fh.fear || 0) >= 25 || (fh.faith || 0) < 15)) return 'doubt';
        return first('warm');
      case 'god':
        if (f.pro) {
          if (can('plan_stones') && r < 0.35) return 'plan_stones';
          if ((fh.faith || 0) >= 15 || this.bond(h, s).trust >= 60 || bentOf(h.id, 'devout') >= 0.5 || bentOf(h.id, 'curious') >= 0.5) return first('faith_up', 'none');
          return first('none');
        }
        if (f.side === 'unsure') {
          if (bentOf(h.id, 'curious') >= 0.5 || bentOf(h.id, 'devout') >= 0.5) return first('faith_up', 'none');
          if ((fh.fear || 0) >= 30 || bentOf(h.id, 'afraid') >= 0.5) return first('doubt', 'none');
          return first('none');
        }
        if (bentOf(h.id, 'devout') >= 0.6 && (fh.faith || 0) >= 60) return first('none');
        if ((fh.faith || 0) >= 50 && this.bond(h, s).trust < 60) return first('none');
        if ((fh.fear || 0) >= 20 || bentOf(h.id, 'afraid') >= 0.4) return first('doubt', 'faith_down', 'none');
        return first('faith_down', 'none');
      case 'godnews': {
        const def = GOD_RUMORS[f.rumor?.kind] || {};
        const dark = (f.rumor?.valence ?? def.valence ?? 0) < 0 || (def.fear || 0) >= 2;
        const spinAgainst = this.againstGod(s) && !this.forGod(s);
        if (dark || spinAgainst) {
          if (bentOf(h.id, 'devout') >= 0.6 && (fh.faith || 0) >= 55) return first('news');
          return first((fh.fear || 0) >= 20 ? 'doubt' : 'faith_down', 'news');
        }
        if ((fh.fear || 0) >= 45 && bentOf(h.id, 'afraid') >= 0.4) return first('doubt', 'news');
        return first('faith_up', 'news');
      }
      case 'praise': {
        // Fix round 4: a hearer who knows a harm the god did takes the servant for a liar; others
        // weigh it by their nature and by the good they have seen of it.
        if (can('praise_lie')) return 'praise_lie';
        const good = safe(() => this.god.regard.goodOf(h.id), 0) || 0;
        const k = 0.35 + bentOf(h.id, 'devout') * 0.4 + bentOf(h.id, 'curious') * 0.2 + good * 0.15 + (fh.faith || 0) / 200 + this.bond(h, s).trust / 400 - bentOf(h.id, 'proud') * 0.25;
        return r < k ? first('faith_up', 'none') : first('none');
      }
      case 'warning':
        if (bentOf(h.id, 'devout') >= 0.6 && (fh.faith || 0) >= 60) return first('none');
        return first((fh.fear || 0) >= 20 ? 'doubt' : 'warning', 'warning');
      case 'follower': {
        const fs = this.faithOf(s);
        if (bentOf(s.id, 'proud') + bentOf(s.id, 'ambitious') >= 0.8 && this.warm(s, h) < 30) return first('cool');
        if ((fs.faith || 0) >= 10 || bentOf(s.id, 'curious') >= 0.5) return first('faith_up', 'warm');
        return first('warm');
      }
      case 'love':
        return first(wh >= 22 ? 'fond' : 'cool');
      case 'quarrel': {
        const since = f.since != null ? this.today - f.since : 9;
        const soft = bentOf(s.id, 'devout') + bentOf(h.id, 'devout') - bentOf(s.id, 'proud') - bentOf(h.id, 'proud');
        if (this.warm(s, h) <= -45) return first('plan_avoid', 'quarrel');
        if (since >= 1 && r < 0.4 + soft * 0.3) return first('make_up');
        return first('quarrel');
      }
      case 'secret':
        return first(wh >= 10 ? 'confided' : 'cool');
      case 'gossip':
        return first(r < (f.chance ?? 0.3) ? 'secret_told' : 'secret_kept');
      case 'truth':
        return first('lie_found');
      case 'whisper':
        if ((f.score || 0) >= 0.45) return first('won_over');
        if ((fh.faith || 0) >= 40 || bentOf(h.id, 'devout') >= 0.5) return first('reported', 'refused');
        return first('refused');
      case 'play':
        if (f.rumor && can('news') && r < 0.4) return 'news';
        return first(r < 0.18 ? 'cool' : 'warm');
      case 'chores':
      case 'kids':
        return first(r < 0.65 ? 'warm' : 'none');
      default:
        return first('warm', 'none');
    }
  }

  // A conversation held: the outcome decided (rules, or Claude from the list), the words queued.
  hold(reason, { meet = null, outcome = null } = {}) {
    const { s, h, topic, facts } = reason;
    const ctx = { s, h, topic, facts, members: null };
    const allowed = this.allowed(ctx);
    if (outcome && !allowed.includes(outcome)) return null; // the list holds, even for a test
    const offline = outcome || this.decide(ctx, allowed);
    const c = { id: meet || `c${++this.seq}`, n: ++this.seq, day: this.today, hour: this.hour, t: this.now, a: s.id, b: h.id, topic, outcome: null, by: 'offline', allowed, lines: [], summary: '', place: this.placeOf(s), weight: Math.round(reason.weight * 10) / 10 };
    this.convs.push(c);
    if (this.convs.length > D.CONV_MAX) this.convs.shift();
    const close = this.warm(s, h) >= 40 || this.warm(h, s) >= 40 || this.isKin(s, h) || topic === 'whisper';
    if (!outcome && D.WEIGHTY.has(topic) && close && !this.minor(s) && !this.minor(h) && this.claudeOk()) {
      this.askFor(c, ctx, allowed, offline);
      return c;
    }
    this.finish(c, ctx, offline, this.offlineLines(c, ctx, offline), 'offline');
    return c;
  }

  // ---------------------------------------------------------------- the words

  fill(tpl, ctx) {
    const { s, h, facts } = ctx;
    let miss = false;
    const out = String(tpl).replace(/\{(\w+)\}/g, (m, k) => {
      if (k === 'a') return this.name(s);
      if (k === 'b') return this.name(h);
      let v = facts?.[k];
      if (v == null && /^[A-Z]/.test(k)) v = facts?.[k.toLowerCase()] != null ? cap(facts[k.toLowerCase()]) : null;
      if (v == null || v === '') {
        miss = true;
        return '';
      }
      return String(v);
    });
    return miss ? null : clean(out);
  }

  // One line from a slot, never one this pair heard in their last conversation, nor one already said.
  line(list, ctx, used) {
    const opts = (list || []).map((t) => this.fill(t, ctx)).filter(Boolean);
    if (!opts.length) return null;
    const fresh = opts.filter((t) => !used.has(t));
    const pool = fresh.length ? fresh : opts;
    const t = pool[Math.floor(this.rand() * pool.length)];
    used.add(t);
    return t;
  }

  offlineLines(c, ctx, outcome) {
    const { s, h, topic } = ctx;
    const W = D.WORDS[topic];
    if (!W) return [];
    const key = keyOf(s.id, h.id);
    const used = new Set(this.lastLines[key] || []);
    const out = [];
    const say = (who, text) => text && out.push({ who, id: who === 'a' ? s.id : h.id, text });
    // A conversation that mattered, referred back to (only by the one who heard it).
    const back = this.callbackFor(s, h);
    if (back) {
      const g = { ...ctx, facts: { ...ctx.facts, gist: back.gist } };
      say('a', this.line(back.lie ? D.CALLBACK.lie : D.CALLBACK.open, g, used));
      say('b', this.line(back.changed || back.lie ? D.CALLBACK.changed : D.CALLBACK.same, g, used));
    }
    // One whole exchange (each line answers the one before), never one whose lines the pair heard
    // last time; three lines (open, reply, the close) or five (the whole of it, then the close).
    const list = (W[ctx.facts?.ex] || W.ex || []).map((ex) => ex.map((t) => this.fill(t, ctx))).filter((ex) => ex.every(Boolean));
    if (!list.length) return out;
    const fresh = list.filter((ex) => !ex.some((t) => used.has(t)));
    const ex = (fresh.length ? fresh : list)[Math.floor(this.rand() * (fresh.length || list.length))];
    for (const t of ex) used.add(t);
    let long = back ? false : D.WEIGHTY.has(topic) || this.rand() < 0.5;
    if (topic === 'truth') long = true;
    if (topic === 'gossip' && outcome === 'secret_kept') long = false; // kept: it is never said
    say('a', ex[0]);
    say('b', ex[1]);
    if (long) {
      say('a', ex[2]);
      say('b', ex[3]);
    }
    const closeBy = W.closeBy?.[outcome] || 'b';
    say(closeBy, this.line(W.close?.[outcome] || W.close?.warm || W.close?.none, ctx, used));
    if (long && out.length < D.MAX_LINES && this.warm(s, h) >= 45 && this.rand() < 0.5) say(closeBy === 'a' ? 'b' : 'a', this.line(['Mind how you go.', 'Take care, {b}.', 'See you, then.', 'Good. Good.'], closeBy === 'a' ? ctx : { ...ctx, s: h, h: s }, used));
    return out.slice(0, D.MAX_LINES);
  }

  callbackFor(s, h) {
    const mine = this.memOf(s.id).filter((m) => m.with === h.id && m.gist && !m.said && (this.today > m.day || this.now - m.t > 4 * HOUR)).slice(-1)[0];
    if (!mine || this.rand() > 0.55) return null;
    // Their view since: did the one who said it change?
    let changed = false;
    if (mine.topic === 'god' || mine.topic === 'godnews') {
      const pro = this.forGod(h);
      changed = (mine.outcome === 'faith_up' && !pro) || ((mine.outcome === 'faith_down' || mine.outcome === 'doubt') && pro);
    }
    return { gist: mine.gist, lie: !!mine.lie, changed };
  }

  // ---------------------------------------------------------------- Claude

  claudeOk() {
    if (this.claudeDay !== this.today) {
      this.claudeDay = this.today;
      this.claudeN = 0;
    }
    return this.claudeN < D.CLAUDE_DAY && this.inFlight < D.CLAUDE_IN_FLIGHT && !!this.game.brain?.providers?.current?.();
  }

  briefOf(e) {
    const role = e.profile?.role ? ` (${e.profile.role})` : '';
    const mind = [...(this.god.memoryOf?.(e.id, 3) || []), ...this.memOf(e.id).slice(-2).map((m) => `${this.name(m.with)} told me ${m.gist}`)].join(' ');
    return { who: `${e.name || shortName(e)}${role}`, mind };
  }

  askFor(c, ctx, allowed, offline) {
    this.claudeN++;
    this.inFlight++;
    this.dayStats().claude++;
    const { s, h, topic, facts } = ctx;
    const A = this.briefOf(s);
    const B = this.briefOf(h);
    const bond = this.bond(s, h);
    this.pending.push({ id: c.id, a: s.id, b: h.id, topic, offline });
    this.calls.add(c.id);
    // Held while Claude thinks, by real time (x4 runs world time four times faster).
    this.talking[s.id] = { until: Infinity, with: h.id, since: Date.now() };
    this.talking[h.id] = { until: Infinity, with: s.id, since: Date.now() };
    const stake = [facts.stake, facts.news, facts.gist, facts.cause, facts.secret].filter(Boolean)[0] || '';
    const rules = 'You write a short, natural conversation between two villagers of Hearthvale, a village in a game. Answer only with JSON. Plain spoken words, no stage directions, no narration, 2 to 6 lines in all, each line one or two short sentences, as the people themselves would say it. Choose what comes of it ONLY from the outcomes listed; never invent one.';
    const task = `${A.who} and ${B.who} meet ${c.place || 'in the lane'}. ${A.who.split(' ')[0]} feels ${bond.label || (bond.warmth >= 40 ? 'close' : bond.warmth <= -20 ? 'cold' : 'easy')} toward ${B.who.split(' ')[0]}. The talk is about ${D.TOPIC_LABEL[topic] || topic}${stake ? `: ${stake}` : ''}. ${A.mind ? `${A.who.split(' ')[0]} has on their mind: ${A.mind}` : ''} ${B.mind ? `${B.who.split(' ')[0]} has on their mind: ${B.mind}` : ''} What can come of it: ${allowed.map((o) => `"${o}" (${D.OUTCOMES[o]?.say || o})`).join('; ')}. Write what they say in turn, starting with ${A.who.split(' ')[0]}; mark each line "a" (${A.who.split(' ')[0]}) or "b" (${B.who.split(' ')[0]}), and choose the outcome.`;
    const schema = { type: 'object', properties: { lines: { type: 'array', items: { type: 'object', properties: { who: { type: 'string', enum: ['a', 'b'] }, say: { type: 'string' } }, required: ['who', 'say'], additionalProperties: false }, maxItems: D.MAX_LINES }, outcome: { type: 'string', enum: allowed } }, required: ['lines', 'outcome'], additionalProperties: false };
    const T0 = c.n;
    const done = (res) => {
      if (this.calls.delete(c.id)) this.inFlight = Math.max(0, this.inFlight - 1); // only a call of this session's
      const p = this.pending.findIndex((x) => x.id === c.id);
      if (p < 0 || c.n !== T0 || c.outcome) return; // decided offline already (a load)
      this.pending.splice(p, 1);
      const out = res?.ok ? this.validate(res.data, allowed) : null;
      if (!out) return this.finish(c, ctx, offline, this.offlineLines(c, ctx, offline), 'offline', res?.why || 'upstream');
      const lines = out.lines.map((l) => ({ who: l.who, id: l.who === 'a' ? s.id : h.id, text: l.say }));
      // Claude's words only when there are two lines at least; else the rules' words (marked so).
      if (lines.length >= 2) {
        c.via = res.via || null; // fix round 4: Gemma, or Claude after Gemma did not
        c.fell = res.fell || null;
        this.finish(c, ctx, out.outcome, lines, 'claude');
      } else this.finish(c, ctx, out.outcome, this.offlineLines(c, ctx, out.outcome), 'offline', 'bad_reply');
    };
    askClaude(this.god, { rules, task, schema, kind: 'talk' }).then(done, () => done(null));
  }

  // Claude's answer, held to the list: an outcome outside it is never obeyed.
  validate(data, allowed, whos = ['a', 'b']) {
    if (!data || typeof data !== 'object') return null;
    const outcome = allowed.includes(data.outcome) ? data.outcome : null;
    if (!outcome) return null;
    const cut = (t) => {
      const c = clean(String(t).replace(/\{\w*\}/g, '').replace(/\s+([,.!?])/g, '$1'));
      if (c.length <= 160) return c;
      const w = c.slice(0, 160).replace(/\s+\S*$/, '');
      return `${w}…`;
    };
    const lines = (Array.isArray(data.lines) ? data.lines : []).filter((l) => l && whos.includes(l.who) && typeof l.say === 'string' && l.say.trim()).slice(0, D.MAX_LINES).map((l) => ({ who: l.who, say: cut(l.say) })).filter((l) => l.say);
    return { outcome, lines };
  }

  // ---------------------------------------------------------------- the end of it

  finish(c, ctx, outcome, lines, by, why = null) {
    const { s, h } = ctx;
    if (!c.allowed.includes(outcome)) outcome = this.decide(ctx, c.allowed);
    c.outcome = outcome;
    c.by = by;
    if (why) c.why = why;
    c.lines = lines.map((l) => ({ id: l.id, text: l.text }));
    c.summary = this.apply(c, ctx, outcome);
    // The words, one at a time over their heads (chatter's queue), kept in the log.
    const C = this.god.chatter;
    for (const l of lines) {
      const sp = this.ent(l.id);
      const to = l.id === s.id ? h : s;
      if (sp && C) C.say(sp, l.text, { a: sp, b: to, kind: 'conv', by, conv: c.id, via: c.via || null });
    }
    const span = this.t + lines.length * LINE_SECONDS + 1.5;
    if (!c.members) {
      this.talking[s.id] = { until: span, with: h.id };
      this.talking[h.id] = { until: span, with: s.id };
    } else for (const id of c.members) this.talking[id] = { until: span, with: c.members.find((x) => x !== id) };
    const key = c.members ? null : keyOf(s.id, h.id);
    if (key && by === 'offline') {
      this.lastLines[key] = lines.map((l) => l.text);
      const ks = Object.keys(this.lastLines);
      if (ks.length > 500) delete this.lastLines[ks[0]];
    }
    if (key) this.lastTopic[key] = c.topic;
    const S = this.dayStats();
    S.convs++;
    if (c.members) S.groups++;
    S.byOutcome[outcome] = (S.byOutcome[outcome] || 0) + 1;
    const kind = D.OUTCOMES[outcome]?.kind || 'none';
    S.byKind[kind] = (S.byKind[kind] || 0) + 1;
    S.byTopic[c.topic] = (S.byTopic[c.topic] || 0) + 1;
    this.game.bus?.emit('god_conversation', { id: c.id, a: c.a, b: c.b, members: c.members || null, topic: c.topic, outcome, by });
    return c;
  }

  remember(e, rec) {
    if (!e || this.minor(e) && !D.CHILD_OUTCOMES.has(rec.outcome)) return;
    const list = (this.mem[e.id] ||= []);
    list.push({ day: this.today, t: Math.round(this.now), ...rec });
    if (list.length > D.MEM_MAX) list.shift();
  }

  keepSecret(holder, sec) {
    const list = (this.secrets[holder.id] ||= []);
    if (list.some((x) => x.key === sec.key)) return;
    list.push({ key: sec.key, text: sec.text, retell: sec.retell || null, about: sec.about, from: sec.from, day: this.today, told: [] });
    if (list.length > D.SECRET_MAX) list.shift();
  }

  // What the conversation changes, by the rules; returns the log's summary.
  apply(c, ctx, o) {
    const { s, h, topic, facts: f } = ctx;
    const G = this.god;
    const A = this.name(s);
    const B = this.name(h);
    const H = G.households;
    const both = (dw, dt, why) => {
      adjust(G, s.id, h.id, { warmth: dw, trust: dt }, why);
      adjust(G, h.id, s.id, { warmth: dw, trust: dt }, why);
    };
    const giver = c.members ? null : (D.WORDS[topic]?.closeBy?.[o] === 'a' ? s : h);
    let effect = '';
    let mattered = o !== 'none' && (o !== 'warm' || D.WEIGHTY.has(topic));
    if (topic === 'grief' && f.griefKey) this.griefTalks[f.griefKey] = (this.griefTalks[f.griefKey] || 0) + 1;
    // News of the god is said aloud whatever comes of it: the hearer has heard it now.
    if (topic === 'godnews' && f.rumor && o !== 'news' && !this.knows(f.rumor, h.id)) this.pass(f.rumor, s, h);
    switch (o) {
      case 'warm':
        both(D.WARM_STEP, 2, `talked: ${D.TOPIC_LABEL[topic]}`);
        effect = 'they parted warmer';
        break;
      case 'cool':
        adjust(G, h.id, s.id, { warmth: -D.WARM_STEP, trust: -3 }, `talked: ${D.TOPIC_LABEL[topic]}`);
        adjust(G, s.id, h.id, { warmth: -2 }, `talked: ${D.TOPIC_LABEL[topic]}`);
        effect = `${topic === 'follower' ? A : B} cooled`;
        break;
      case 'fond':
        both(7, 3, 'grew fond');
        if (this.warm(s, h) >= 45 && this.warm(h, s) >= 45 && this.unattached(s) && this.unattached(h)) {
          setTag(G, s.id, h.id, 'crush');
          setTag(G, h.id, s.id, 'crush');
        }
        effect = 'they grew fond of each other';
        break;
      case 'quarrel':
        both(-9, -6, 'quarrelled');
        if (this.warm(s, h) < -5) setTag(G, s.id, h.id, 'grudge');
        if (this.warm(h, s) < -5) setTag(G, h.id, s.id, 'grudge');
        this.quarrels[keyOf(s.id, h.id)] = this.today;
        effect = 'a quarrel started';
        break;
      case 'make_up':
        both(11, 5, 'made up');
        setTag(G, s.id, h.id, 'grudge', false);
        setTag(G, h.id, s.id, 'grudge', false);
        delete this.quarrels[keyOf(s.id, h.id)];
        delete this.avoid[keyOf(s.id, h.id)];
        effect = 'they made up';
        break;
      case 'plan_avoid':
        this.avoid[keyOf(s.id, h.id)] = this.today + D.AVOID_DAYS;
        both(-3, -2, 'keeping apart');
        effect = `they will keep apart until day ${this.today + D.AVOID_DAYS}`;
        break;
      case 'news': {
        const r = f.rumor;
        if (r) {
          const p = this.pass(r, s, h);
          effect = `${B} heard it${p.bent ? ' (it grew in the telling)' : ''}`;
        }
        break;
      }
      case 'share_why': {
        const M = safe(() => G.economy.memOf(h.id), null);
        if (M) (M.known ||= {})[f.causeId] = this.today;
        effect = `${B} learned why`;
        break;
      }
      case 'praise_lie': {
        adjust(G, h.id, s.id, { warmth: -8, trust: -15 }, 'lied about the stones');
        G.remember?.(h.id, `${A} told me the stones are kind. I know what they did. ${A} speaks for it.`, 'talk');
        effect = `${B} knows the harm the stones did, and took ${A} for a liar`;
        break;
      }
      case 'lie_found': {
        const r = f.rumor;
        adjust(G, s.id, f.thirdId, { warmth: -5, trust: -12 }, 'lied to me');
        if (r?.versions) delete r.versions[s.id];
        this.heard[s.id] = (this.heard[s.id] || []).filter((x) => x.rid !== r?.id);
        this.remember(s, { with: f.thirdId, topic, outcome: o, gist: `${f.bent}`, lie: true });
        effect = `${A} found out ${f.third} had made it bigger`;
        mattered = false; // kept above, about the liar
        break;
      }
      case 'confided':
        this.keepSecret(h, { key: f.key, text: f.secret, retell: f.retell, about: s.id, from: s.id });
        both(2, 4, 'shared a secret');
        effect = `${B} keeps ${A}'s secret now`;
        break;
      case 'secret_told': {
        const sec = this.secretsOf(s.id).find((x) => x.key === f.key);
        if (sec) (sec.told ||= []).push(h.id);
        this.keepSecret(h, { key: f.key, text: f.secret, retell: f.retell, about: f.owner, from: s.id });
        adjust(G, f.owner, s.id, { trust: -10, warmth: -4 }, 'told my secret');
        effect = `${B} knows ${f.third}'s secret now; word got back to ${f.third}`;
        break;
      }
      case 'secret_kept':
        adjust(G, f.owner, s.id, { trust: 5, warmth: 2 }, 'kept my secret');
        effect = `${A} kept ${f.third}'s secret`;
        break;
      case 'faith_up': {
        const who = topic === 'follower' ? s : h;
        safe(() => G.regard?.tell(topic === 'follower' ? h : s, who)); // the good the teller saw, too
        G.faith?.add?.(who, D.FAITH_STEP, 'talk');
        this.movedFaith(who);
        effect = `${this.name(who)}'s faith rose`;
        break;
      }
      case 'faith_down':
        safe(() => G.regard?.tell(s, h)); // what the teller saw of it, the hearer now knows
        G.faith?.add?.(h, -D.FAITH_STEP, 'talk');
        this.movedFaith(h);
        effect = `${B}'s faith fell`;
        break;
      case 'doubt':
        safe(() => G.regard?.tell(s, h));
        G.faith?.addFear?.(h, D.FEAR_STEP);
        G.faith?.add?.(h, -1.5, 'talk');
        this.movedFaith(h);
        effect = `a doubt was planted in ${B}`;
        break;
      case 'warning': {
        safe(() => G.warnings.heard(h.id, f.warn));
        const r = this.rumors().find((x) => x.kind === `god_warn_${f.warn}`);
        if (r && !this.knows(r, h.id)) this.pass(r, s, h);
        G.faith?.addFear?.(h, 3);
        effect = `${B} learned of ${f.name}`;
        break;
      }
      case 'plan_lend':
      case 'plan_food':
      case 'plan_build':
      case 'plan_stones':
      case 'plan_hunt':
        effect = this.plan(o, c, ctx);
        break;
      case 'won_over': {
        const p = f.plot;
        if (p && !p.allies.includes(h.id)) p.allies.push(h.id);
        (p.asked ||= []).push(h.id);
        G.remember?.(h.id, `${A} told me what the stones are. I have sworn to go with them and break them.`, 'betray');
        this.game.bus?.emit('god_plot', { id: s.id, stage: p.stage, allies: p.allies.slice(), by: 'talk' });
        effect = `${B} was won over`;
        break;
      }
      case 'refused':
        (f.plot.asked ||= []).push(h.id);
        adjust(G, h.id, s.id, { trust: -8, warmth: -4 }, 'a whisper against the stones');
        effect = `${B} refused, and said nothing`;
        break;
      case 'reported': {
        const p = f.plot;
        (p.asked ||= []).push(h.id);
        if (!p.reportedBy) {
          p.reportedBy = h.id;
          p.reportedDay = this.today;
        }
        adjust(G, h.id, s.id, { trust: -15, warmth: -10 }, 'plots against the stones');
        safe(() => H.toTheStones(h, `to tell you what ${A} plans`));
        const text = `${B} refused ${A}'s whisper, and is coming up to tell you: ${A} means to break your stones.`;
        G.log.push({ t: this.now, day: this.today, id: h.id, text, kind: 'warn' });
        if (G.log.length > 60) G.log.shift();
        safe(() => this.game.ui?.toast?.(text, 'warn', { god: true }));
        G.remember?.(h.id, `${A} asked me to help break the stones. I said no, and I will tell it.`, 'mind');
        effect = `${B} refused and will tell you`;
        break;
      }
      default:
        effect = 'nothing changed';
    }
    // What mattered is remembered by both (the hearer keeps the gist of what was said).
    const gistT = D.GIST[topic]?.[o];
    if (mattered && gistT) {
      const gist = this.fill(gistT, ctx) || lower(D.OUTCOMES[o]?.say || '');
      this.remember(h, { with: s.id, topic, outcome: o, gist });
      this.remember(s, { with: h.id, topic, outcome: o, gist: this.fill(D.GIST[topic]?.[o], { ...ctx, s: h, h: s }) || gist, said: true });
      if (D.WEIGHTY.has(topic) && !this.minor(h)) G.remember?.(h.id, `${A} told me ${gist}.`, 'talk');
    }
    void giver;
    if (topic === 'praise') safe(() => G.servant?.onPreached?.(c, ctx, o)); // fix round 4: the servant's order
    return this.summarize(c, ctx, o, effect);
  }

  summarize(c, ctx, o, effect) {
    const { s, h, topic, facts: f } = ctx;
    const A = this.name(s);
    const B = this.name(h);
    const claim = {
      god: (f.gist3 && this.fill(f.gist3, ctx)) || f.gist,
      godnews: f.news,
      news: f.news,
      warning: `of ${f.name}`,
      purse: `of the trouble at ${f.house}`,
      work: `why the work stopped (${f.cause})`,
      birth: `about ${f.about || 'a birth'}`,
      building: `about ${f.stake}`,
      grief: `of ${f.dead}`,
      danger: `about ${f.about || f.beast || 'the danger'}`,
      follower: `about ${B}'s ${f.power}`,
      love: 'about how they feel',
      quarrel: `about ${f.why || 'bad blood'}`,
      secret: 'a secret',
      gossip: `${f.third}'s secret`,
      truth: `what ${f.third} said`,
      whisper: 'of breaking the stones',
      praise: null,
      kids: `about ${f.k}`,
      play: null,
      chores: 'their chores',
      stories: `about ${f.beast}`,
      godkid: f.gist,
    }[topic];
    const told = topic === 'god' || topic === 'godnews' || topic === 'news' || topic === 'godkid';
    const verb = told ? 'told' : topic === 'praise' ? 'spoke for the stones to' : topic === 'follower' ? 'asked' : topic === 'quarrel' ? 'had it out with' : topic === 'whisper' ? 'whispered to' : topic === 'play' ? 'played with' : 'talked with';
    const what = told ? (f.told || claim) : claim;
    const tail = !what ? '' : told ? ` that ${what}` : /^(of|about|why|how)\b/.test(what) ? ` ${what}` : ` about ${what}`;
    return clean(`${A} ${verb} ${B}${tail}: ${effect}.`);
  }

  // ---------------------------------------------------------------- plans

  plan(kind, c, ctx) {
    const { s, h, facts: f } = ctx;
    const A = this.name(s);
    const B = this.name(h);
    const G = this.god;
    const H = G.households;
    const at = this.hour < 18 ? this.now + HOUR : this.now + (24 - this.hour + 8) * HOUR;
    const p = { n: ++this.seq, kind: kind.slice(5), a: null, b: null, at, day: this.today, state: 'planned', conv: c.id };
    let text = '';
    if (kind === 'plan_lend' || kind === 'plan_food') {
      p.a = h.id; // the one who gives
      p.b = s.id;
      p.from = safe(() => H.of(h.id).id, null);
      p.to = f.hid;
      p.amount = kind === 'plan_lend' ? Math.min(D.LEND_MAX, Math.floor((safe(() => H.get(p.from).store.coin, 0) || 0) * 0.3)) : D.FOOD_GIFT;
      text = kind === 'plan_lend' ? `${B} will lend ${A} ${p.amount} coin` : `${B} will bring food to ${f.house}`;
    } else if (kind === 'plan_build') {
      p.a = h.id;
      p.project = f.project?.n;
      p.at = this.hour >= 7 && this.hour < 16 ? this.now : at;
      text = `${B} will help build ${f.stake}`;
    } else if (kind === 'plan_stones') {
      p.a = s.id;
      p.b = h.id;
      p.at = this.now;
      text = `${A} and ${B} will go up to the stones together`;
    } else if (kind === 'plan_hunt') {
      p.a = s.id;
      p.hunt = f.hunt?.n;
      p.at = this.now;
      text = `${A} will join the hunt for ${f.beast}`;
    }
    this.plans.push(p);
    if (this.plans.length > D.PLAN_MAX) this.plans.splice(0, this.plans.length - D.PLAN_MAX);
    if (p.at <= this.now) this.carry(p);
    return text;
  }

  // A plan carried out by the game's rules.
  carry(p) {
    if (p.state !== 'planned') return false;
    const G = this.god;
    const H = G.households;
    const a = this.ent(p.a);
    const b = p.b && this.ent(p.b);
    if (!a || a.dead || a.removed || (b && (b.dead || b.removed)) || this.minor(a) || (b && this.minor(b))) {
      p.state = 'dropped';
      return false;
    }
    p.state = 'done';
    p.doneDay = this.today;
    const sayOver = (e, t) => safe(() => (typeof e.say === 'function' ? e.say(t, { kind: 'say' }) : null));
    switch (p.kind) {
      case 'lend': {
        const from = H?.get?.(p.from);
        const to = H?.get?.(p.to);
        if (!from || !to || (from.store.coin || 0) < p.amount || p.amount <= 0) return (p.state = 'dropped'), false;
        H.spend(from, p.amount, `lent to ${this.name(b)}`);
        H.deposit(to, p.amount, `lent by ${this.name(a)}`);
        safe(() => G.economy.debt(p.b, p.a, p.amount, `a loan ${this.name(a)} offered when they talked`));
        H.moment(to, null, 'help', `${this.name(a)} lent ${this.name(b)} ${p.amount} coin, as promised.`, p.a);
        sayOver(a, 'Here. As I said. Pay me when you can.');
        break;
      }
      case 'food': {
        const from = H?.get?.(p.from);
        const to = H?.get?.(p.to);
        if (!from || !to) return (p.state = 'dropped'), false;
        const n = Math.min(p.amount, Math.max(0, (from.store.food || 0) - 4));
        if (n <= 0) return (p.state = 'dropped'), false;
        H.draw(from, 'food', n);
        H.stock(to, 'food', n);
        H.moment(to, null, 'help', `${this.name(a)} brought food to ${this.houseName(to)}, as promised.`, p.a);
        sayOver(a, 'I brought a basket. Don\'t argue.');
        break;
      }
      case 'build': {
        const P = (G.building?.projects || []).find((x) => x.n === p.project);
        if (!P || P.state === 'done' || P.state === 'abandoned' || !safe(() => G.building.canBuild(a), false)) return (p.state = 'dropped'), false;
        if (!P.builders.includes(a.id)) P.builders.push(a.id);
        P.helpers[a.id] = 'bond';
        safe(() => G.building.note(P, `${this.name(a)} came to help, as they said they would.`, 'quiet'));
        break;
      }
      case 'stones': {
        const ok1 = safe(() => H.toTheStones(a, b ? `to go up with ${this.name(b)}` : 'to see for myself'), false);
        const ok2 = b ? safe(() => H.toTheStones(b, `to go up with ${this.name(a)}`), false) : true;
        if (!ok1 && !ok2) p.state = 'dropped';
        break;
      }
      case 'hunt': {
        const hunt = (G.hunts?.active?.() || []).find((x) => x.n === p.hunt);
        if (!hunt) return (p.state = 'dropped'), false;
        const r = safe(() => G.hunts.join(hunt, a, 'talk'), null);
        if (!r?.joined) p.state = 'dropped';
        break;
      }
      default:
        break;
    }
    this.game.bus?.emit('god_talk_plan', { kind: p.kind, a: p.a, b: p.b, state: p.state });
    return p.state === 'done';
  }

  // ---------------------------------------------------------------- groups

  placeOf(e) {
    const L = safe(() => this.game.locations?.at?.(e.x, e.y), null);
    if (!L?.name) return 'in the lane';
    const n = lower(L.name).replace(/^(?!the )/, 'the ');
    return L.indoor || L.kind === 'building' || L.kind === 'home' ? `in ${n}` : `on ${n}`.replace(/^on the (wilds|whisperwood|south meadow)/, 'in the $1');
  }

  // Who is gathered there now.
  gathered(gp) {
    const g = this.game;
    const C = this.god.chatter;
    let pt = null;
    let rect = null;
    if (gp.loc) {
      const L = safe(() => g.locations.get(gp.loc), null);
      if (!L) return [];
      rect = L.bounds;
      pt = L.center;
    } else if (gp.shrine) {
      const sh = this.god.shrine;
      if (!sh || sh.broken) return [];
      pt = { x: sh.x, y: sh.y };
    } else if (gp.birth) {
      const born = (this.god.births?.log || []).filter((x) => x.day === this.today).slice(-1)[0];
      const L = born && safe(() => g.locations.get(this.god.households.get(born.house)?.house), null);
      if (!L) return [];
      rect = L.bounds;
      pt = L.center;
    }
    if (!pt) return [];
    return (this.god.people() || []).filter((e) => {
      if (!(C?.can ? C.can(e) : !e.dead) || this.inTalk(e)) return false;
      if (rect) {
        const tx = Math.floor(e.x / 16);
        const ty = Math.floor(e.y / 16);
        return tx >= rect.x && tx < rect.x + rect.w && ty >= rect.y && ty < rect.y + rect.h;
      }
      return Math.hypot(e.x - pt.x, e.y - pt.y) <= D.GROUP_REACH;
    });
  }

  scanGroups() {
    const hr = this.hour;
    for (const gp of D.GATHER) {
      if (hr < gp.from || hr >= gp.to) continue;
      if (gp.dues && this.today % 7 !== 0) continue;
      if (gp.death && !this.lastDeath()) continue;
      if (this.now - (this.groupAt[gp.id] ?? -1e9) < D.GROUP_GAP_H * HOUR) continue;
      const here = this.gathered(gp);
      if (here.length < D.GROUP_MIN) continue;
      this.groupAt[gp.id] = this.now;
      if (gp.id === 'moot' || gp.id === 'square') this.groupAt.square = this.groupAt.moot = this.now;
      return this.group(gp, here);
    }
    return null;
  }

  // A group conversation: three to five, turns, the same kinds of outcome, one Claude call at most.
  group(gp, here) {
    here = here.filter((e) => !urgent(this.game, e));
    const grown = here.filter((e) => !this.minor(e));
    const kids = here.filter((e) => this.minor(e));
    const G = this.god;
    // What gathers them: a toast (a birth, a house built, a great one beaten), a speech, an argument,
    // a funeral, or the evening's talk.
    const believers = grown.filter((e) => this.forGod(e) && !this.againstGod(e));
    const doubters = grown.filter((e) => this.againstGod(e) && !this.forGod(e));
    const born = (G.births?.log || []).filter((x) => x.day >= this.today - 1).slice(-1)[0];
    const built = (G.building?.projects || []).filter((P) => P.state === 'done' && (P.doneDay ?? P.day) >= this.today - 1).slice(-1)[0];
    const won = this.rumors().find((r) => r.kind === 'god_hunt_won' && this.now - (r.t ?? this.now) < DAY_SECONDS);
    let kind = 'talk';
    let honour = null;
    let third = null;
    if (gp.kind === 'funeral') {
      kind = 'funeral';
      third = this.lastDeath()?.name || 'them';
    } else if (believers.length && doubters.length && grown.length >= 3 && this.rand() < 0.6) kind = 'argument';
    else if (gp.kind !== 'stones' && (born || built || won) && grown.length >= 3) {
      kind = 'toast';
      if (won) {
        honour = won.victim;
        third = this.name(won.victim);
      } else if (born) third = `${born.name?.split(' ')[0]} and ${(born.parents || [])[0] || 'the family'}`;
      else third = lower(safe(() => G.building.what(built), 'the new roof') || 'the new roof');
    } else if (believers.length && ((G.faith?.peek?.(believers[0].id)?.faith || 0) >= 60 || gp.kind === 'stones')) kind = 'speech_for';
    else if (doubters.length && ((G.faith?.peek?.(doubters[0].id)?.fear || 0) >= 45 || (G.warnings?.knownCount?.(doubters[0].id) || 0) > 0)) kind = 'speech_against';
    // Members: a faith matter is for grown people only; children stand by for a toast or the talk.
    const kidsOk = kind === 'toast' || kind === 'funeral' || (kind === 'talk' && (gp.kind === 'square' || gp.kind === 'birth'));
    const pool = kidsOk ? [...grown, ...kids] : grown;
    let members = pool.slice(0, D.GROUP_MAX);
    if (kind === 'argument') members = [believers[0], doubters[0], ...grown.filter((e) => e !== believers[0] && e !== doubters[0])].slice(0, D.GROUP_MAX);
    if (kind === 'speech_for') members = [believers[0], ...pool.filter((e) => e !== believers[0])].slice(0, D.GROUP_MAX);
    if (kind === 'speech_against') members = [doubters[0], ...pool.filter((e) => e !== doubters[0])].slice(0, D.GROUP_MAX);
    if (members.length < D.GROUP_MIN) return null;
    const sp = members[0];
    const anyKid = members.some((m) => this.minor(m));
    const news = this.rumors().find((r) => this.knows(r, sp.id) && members.some((m) => !this.knows(r, m.id)) && this.childSafe(r) && !String(r.kind).startsWith('god_warn') && !(anyKid && GOD_RUMORS[r.kind]));
    const lastRaid = (G.raids?.history || []).slice(-1)[0];
    const saved = lastRaid && lastRaid.day >= this.today - 3 && (lastRaid.outcome === 'saved' || lastRaid.outcome === 'won');
    const died = this.rumors().some((r) => r.kind === 'god_hunt_dead');
    const gist = kind === 'speech_for' ? (saved ? 'it saved our people in the raid' : won ? 'it gave our people the strength to kill a great one' : 'it watches over this village') : died ? 'it sends our people off to die' : 'it wants something of us, and it will take it';
    const facts = { third, news: news ? this.newsText(news, sp) : null, rumor: news || null, gist };
    const topic = 'group';
    const allowed = kind === 'toast' ? ['toast', 'warm'] : kind === 'argument' ? ['argument', 'none'] : kind === 'speech_for' || kind === 'speech_against' ? ['speech', 'none'] : news ? ['news', 'warm'] : ['warm', 'none'];
    const offline = allowed[0];
    const c = { id: `g${++this.seq}`, n: ++this.seq, day: this.today, hour: this.hour, t: this.now, a: sp.id, b: members[1].id, members: members.map((m) => m.id), topic, kind, place: gp.name, gather: gp.id, outcome: null, by: 'offline', allowed, lines: [], summary: '' };
    this.convs.push(c);
    if (this.convs.length > D.CONV_MAX) this.convs.shift();
    const ctx = { s: sp, h: members[1], topic, facts, members, kind, honour, place: gp.kind };
    if (grown.length >= 3 && members.every((m) => !this.minor(m)) && this.claudeOk()) {
      this.askGroup(c, ctx, allowed, offline);
      return c;
    }
    this.finishGroup(c, ctx, offline, this.groupLines(ctx), 'offline');
    return c;
  }

  groupLines(ctx) {
    const G = D.WORDS.group;
    const used = new Set();
    const out = [];
    const ms = ctx.members;
    const f = ctx.facts;
    const kindW = ctx.kind === 'talk' ? (f.news ? G.news : G[ctx.place] || G.kettle) : ctx.kind === 'funeral' ? G.funeral : G[ctx.kind] || G.kettle;
    const sayL = (e, list) => {
      const t = this.line(list, { s: e, h: ms[0] === e ? ms[1] : ms[0], facts: f }, used);
      if (t) out.push({ id: e.id, text: t });
    };
    // Each answers by who they are: a child as a child; in a matter of the stones, by their side.
    const turnFor = (e) => {
      if (this.minor(e)) return G.kid;
      if (ctx.kind === 'argument' || ctx.kind === 'speech_for' || ctx.kind === 'speech_against') {
        const pro = this.forGod(e) && !this.againstGod(e);
        const anti = this.againstGod(e) && !this.forGod(e);
        const agrees = ctx.kind === 'speech_against' ? anti : pro;
        const against = ctx.kind === 'speech_against' ? pro : anti;
        return agrees ? G.sideFor : against ? G.sideAgainst : G.sideNone;
      }
      return kindW.turn;
    };
    sayL(ms[0], kindW.open);
    if (ctx.kind === 'argument') {
      sayL(ms[1], G.argument.against);
      sayL(ms[0], G.argument.for);
      for (const m of ms.slice(2, 4)) sayL(m, G.sideNone);
      sayL(ms[ms.length > 2 ? 2 : 1], G.argument.close);
      return out.slice(0, D.MAX_LINES);
    }
    const turns = Math.min(ms.length - 1, 4);
    for (let i = 0; i < turns; i++) sayL(ms[1 + i], turnFor(ms[1 + i]));
    sayL(this.minor(ms[0]) ? ms.find((m) => !this.minor(m)) || ms[0] : ms[0], kindW.close);
    return out.slice(0, D.MAX_LINES);
  }

  askGroup(c, ctx, allowed, offline) {
    this.claudeN++;
    this.inFlight++;
    this.dayStats().claude++;
    const ms = ctx.members;
    const letters = 'abcde';
    this.pending.push({ id: c.id, members: c.members, topic: 'group', offline });
    this.calls.add(c.id);
    for (const m of ms) this.talking[m.id] = { until: Infinity, with: (ms[0] === m ? ms[1] : ms[0]).id, since: Date.now() };
    const people = ms.map((m, i) => `"${letters[i]}" ${this.briefOf(m).who}`).join(', ');
    const rules = 'You write a short, natural conversation among villagers of Hearthvale, a village in a game, gathered together. Answer only with JSON. Plain spoken words, no stage directions, 3 to 6 lines in all, each line one or two short sentences. Choose what comes of it ONLY from the outcomes listed; never invent one.';
    const task = `At ${c.place}: ${people}. ${ctx.kind === 'toast' ? `Someone raises a toast to ${ctx.facts.third}.` : ctx.kind === 'argument' ? `"a" believes in the old power in the stones; "b" fears it. They argue.` : ctx.kind === 'speech_for' ? '"a" speaks up for the old power in the stones.' : ctx.kind === 'speech_against' ? '"a" speaks up against the old power in the stones.' : ctx.kind === 'funeral' ? `They remember ${ctx.facts.third}, who has died.` : ctx.facts.news ? `"a" brings news: ${ctx.facts.news}.` : 'An ordinary evening\'s talk.'} What can come of it: ${allowed.map((o) => `"${o}" (${D.OUTCOMES[o]?.say || o})`).join('; ')}. Mark each line with the speaker's letter, and choose the outcome.`;
    const schema = { type: 'object', properties: { lines: { type: 'array', items: { type: 'object', properties: { who: { type: 'string', enum: letters.slice(0, ms.length).split('') }, say: { type: 'string' } }, required: ['who', 'say'], additionalProperties: false }, maxItems: D.MAX_LINES }, outcome: { type: 'string', enum: allowed } }, required: ['lines', 'outcome'], additionalProperties: false };
    const T0 = c.n;
    const done = (res) => {
      if (this.calls.delete(c.id)) this.inFlight = Math.max(0, this.inFlight - 1);
      const p = this.pending.findIndex((x) => x.id === c.id);
      if (p < 0 || c.n !== T0 || c.outcome) return;
      this.pending.splice(p, 1);
      const out = res?.ok ? this.validate(res.data, allowed, letters.slice(0, ms.length).split('')) : null;
      if (!out) return this.finishGroup(c, ctx, offline, this.groupLines(ctx), 'offline');
      const lines = out.lines.map((l) => ({ id: ms[letters.indexOf(l.who)]?.id, text: l.say })).filter((l) => l.id);
      if (lines.length >= 2) this.finishGroup(c, ctx, out.outcome, lines, 'claude');
      else this.finishGroup(c, ctx, out.outcome, this.groupLines(ctx), 'offline');
    };
    askClaude(this.god, { rules, task, schema, kind: 'talk' }).then(done, () => done(null));
  }

  finishGroup(c, ctx, outcome, lines, by) {
    if (!c.allowed.includes(outcome)) outcome = c.allowed[0];
    const G = this.god;
    const ms = ctx.members;
    const names = ms.map((m) => this.name(m));
    const pairs = (fn) => {
      for (const x of ms) for (const y of ms) if (x !== y) fn(x, y);
    };
    let effect = '';
    switch (outcome) {
      case 'toast': {
        const hon = ctx.honour && this.ent(ctx.honour);
        pairs((x, y) => adjust(G, x.id, y.id, { warmth: 2 }, 'a toast together'));
        if (hon) for (const x of ms) if (x !== hon) adjust(G, x.id, hon.id, { warmth: 5, trust: 2 }, 'a toast to them');
        effect = `everyone warmed${hon ? ` to ${this.name(hon)}` : ''}`;
        break;
      }
      case 'argument': {
        const [x, y] = ms;
        adjust(G, x.id, y.id, { warmth: -8, trust: -4 }, 'argued over the stones');
        adjust(G, y.id, x.id, { warmth: -8, trust: -4 }, 'argued over the stones');
        const bel = ms.filter((m) => this.forGod(m)).length;
        const dou = ms.filter((m) => this.againstGod(m) && !this.forGod(m)).length;
        const d = bel > dou ? 2 : bel < dou ? -2 : 0;
        for (const m of ms.slice(2)) {
          if (d) G.faith?.add?.(m, d, 'talk');
          G.faith?.addFear?.(m, 2);
        }
        effect = `${names[0]} and ${names[1]} fell out over the stones${d ? `; the rest ${d > 0 ? 'leaned toward the stones' : 'were frightened off them'}` : ''}`;
        break;
      }
      case 'speech': {
        const d = ctx.kind === 'speech_for' ? 3 : -3;
        for (const m of ms.slice(1)) {
          G.faith?.add?.(m, d, 'talk');
          if (d < 0) G.faith?.addFear?.(m, 2);
        }
        effect = `the listeners' faith ${d > 0 ? 'rose' : 'fell'}`;
        break;
      }
      case 'news': {
        const r = ctx.facts.rumor;
        if (r) for (const m of ms.slice(1)) if (!this.knows(r, m.id)) this.pass(r, ms[0], m);
        effect = 'the news went round the table';
        break;
      }
      case 'warm':
        pairs((x, y) => adjust(G, x.id, y.id, { warmth: ctx.kind === 'funeral' ? 3 : 1 }, ctx.kind === 'funeral' ? 'grieved together' : 'an evening together'));
        effect = ctx.kind === 'funeral' ? 'they grieved together, and grew closer' : 'a good hour together';
        break;
      default:
        effect = 'nothing much changed';
    }
    c.outcome = outcome;
    c.by = by;
    c.lines = lines.map((l) => ({ id: l.id, text: l.text }));
    const what = { toast: `toasted ${ctx.facts.third}`, argument: 'argued about the stones', speech_for: 'heard a speech for the stones', speech_against: 'heard a speech against the stones', funeral: `remembered ${ctx.facts.third}`, talk: ctx.facts.news ? 'shared the news' : 'talked' }[ctx.kind];
    c.summary = clean(`At ${c.place}, ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} ${what}: ${effect}.`);
    for (const m of ms) this.remember(m, { with: ms[0] === m ? ms[1].id : ms[0].id, topic: 'group', outcome, gist: ctx.kind === 'toast' ? `we drank to ${ctx.facts.third}` : ctx.kind === 'argument' ? 'we argued over the stones' : ctx.kind.startsWith('speech') ? ctx.facts.gist : 'we sat together' });
    const C = G.chatter;
    for (const l of lines) {
      const sp = this.ent(l.id);
      if (sp && C) C.say(sp, l.text, { a: sp, b: null, kind: 'conv', by, conv: c.id });
    }
    const span = this.t + lines.length * LINE_SECONDS + 1.5;
    for (const m of ms) this.talking[m.id] = { until: span, with: (ms[0] === m ? ms[1] : ms[0]).id };
    const S = this.dayStats();
    S.convs++;
    S.groups++;
    S.byOutcome[outcome] = (S.byOutcome[outcome] || 0) + 1;
    const kind = D.OUTCOMES[outcome]?.kind || 'none';
    S.byKind[kind] = (S.byKind[kind] || 0) + 1;
    S.byTopic.group = (S.byTopic.group || 0) + 1;
    this.game.bus?.emit('god_conversation', { id: c.id, members: c.members, topic: 'group', kind: ctx.kind, outcome, by });
    return c;
  }

  // ---------------------------------------------------------------- the god's acts become talk

  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    if (!bus?.on) return;
    bus.on('god_dream_read', (p) => {
      if (p?.refused || !p?.id || (p.delta ?? 0) < 0) return;
      safe(() => this.god.gossip?.('god_dream_told', p.id, { witnesses: [] }));
    });
    bus.on('god_offering_taken', (p) => {
      if (!p?.accepted || p.quiet || !p.id) return;
      safe(() => this.god.gossip?.('god_offering_kept', p.id, { witnesses: [] }));
    });
  }

  // Fresh news of the god's doings: the one who has it seeks someone to tell (chatter asks).
  urgent(a, b) {
    for (const [s, h] of [[a, b], [b, a]]) {
      if (this.minor(h) || this.minor(s)) continue;
      const n = this.newsFor(s, h, { god: true });
      if (n && n.age < 6 * HOUR) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- time

  update(dt) {
    this.t += dt;
    this.listen();
    if (this.t - this._scanAt < 2) return;
    this._scanAt = this.t;
    for (const p of this.plans) if (p.state === 'planned' && p.at <= this.now) this.carry(p);
    if (!this.god.chatter || (this.god.chatter.queue?.length || 0) < 8) this.scanGroups();
    for (const id of Object.keys(this.talking)) if (this.talking[id].until < this.t - 5 || (this.talking[id].since && Date.now() - this.talking[id].since > 60000)) delete this.talking[id];
    const old = this.today - 14;
    for (const d of Object.keys(this.stats)) if (Number(d) < old) delete this.stats[d];
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return {
      seq: this.seq,
      convs: this.convs.slice(-40).map((c) => ({ ...c, lines: (c.lines || []).slice(0, D.MAX_LINES) })),
      mem: this.mem,
      secrets: this.secrets,
      heard: this.heard,
      plans: this.plans.filter((p) => p.state === 'planned' || p.doneDay >= this.today - 2).map((p) => ({ ...p })),
      avoid: this.avoid,
      quarrels: this.quarrels,
      lastLines: Object.fromEntries(Object.entries(this.lastLines).slice(-300)),
      lastTopic: Object.fromEntries(Object.entries(this.lastTopic).slice(-300)),
      chains: Object.fromEntries(Object.entries(this.chains).slice(-30)),
      groupAt: this.groupAt,
      faithMoved: this.faithMoved,
      griefTalks: Object.fromEntries(Object.entries(this.griefTalks).slice(-200)),
      stats: this.stats,
      claude: { day: this.claudeDay, n: this.claudeN },
      pending: this.pending.map((p) => ({ ...p })),
    };
  }

  deserialize(d) {
    const o = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
    d = o(d);
    this.seq = Number(d.seq) || 0;
    this.convs = (Array.isArray(d.convs) ? d.convs : []).filter((c) => c && typeof c.id === 'string').slice(-40);
    const lists = (x, max) => Object.fromEntries(Object.entries(o(x)).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.filter((y) => y && typeof y === 'object').slice(-max)]));
    this.mem = lists(d.mem, D.MEM_MAX);
    this.secrets = lists(d.secrets, D.SECRET_MAX);
    this.heard = lists(d.heard, 4);
    this.plans = (Array.isArray(d.plans) ? d.plans : []).filter((p) => p && typeof p.kind === 'string').slice(-D.PLAN_MAX);
    this.avoid = { ...o(d.avoid) };
    this.quarrels = { ...o(d.quarrels) };
    this.lastLines = lists(d.lastLines, D.MAX_LINES + 2);
    this.lastTopic = { ...o(d.lastTopic) };
    this.chains = lists(d.chains, 12);
    this.groupAt = { ...o(d.groupAt) };
    this.faithMoved = { ...o(d.faithMoved) };
    this.griefTalks = { ...o(d.griefTalks) };
    this.calls = new Set();
    this.stats = { ...o(d.stats) };
    this.claudeDay = d.claude?.day ?? null;
    this.claudeN = Math.max(0, Math.min(D.CLAUDE_DAY, Number(d.claude?.n) || 0));
    this.inFlight = 0;
    this.talking = {};
    // A conversation in flight at the save is decided offline on load.
    this.pending = [];
    for (const p of Array.isArray(d.pending) ? d.pending : []) {
      const c = this.byId(p?.id);
      if (c && !c.outcome) {
        c.outcome = 'none';
        c.by = 'offline';
        c.summary = c.summary || 'They were talking when the day was saved; nothing came of it.';
      }
    }
  }

  // ---------------------------------------------------------------- hooks (tests and checks)

  makeHooks() {
    return {
      talk: (a, b, topic = null) => this.begin(this.ent(a), this.ent(b), { topic, force: true }),
      // A conversation on a topic, from a to b, ending in the given outcome (if the topic's list
      // offers it now): -> the conversation, or null.
      outcome: (a, b, topic, outcome) => {
        const A = this.ent(a);
        const B = this.ent(b);
        const r = this.reasons(A, B).find((x) => x.topic === topic && x.s === A) || this.reasons(A, B).find((x) => x.topic === topic);
        return r ? this.hold(r, { outcome }) : null;
      },
      gather: (id) => {
        const gp = D.GATHER.find((x) => x.id === id);
        if (!gp) return null;
        const here = this.gathered(gp);
        return here.length >= D.GROUP_MIN ? this.group(gp, here) : null;
      },
    };
  }
}

export { D as CONVERSE };
