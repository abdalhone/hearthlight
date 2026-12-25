// Betrayal (god game, step 5; DESIGN §47.3). The author: "Maybe he actually has another idea,
// that he wants to betray me. He wants to find me and kill me to gain more power. Maybe he
// thinks he can do this. Maybe he can't." And: "a betrayer kills you" is a game over.
//
// A grown follower who has grown strong (a share of the god, a vessel of great ones, souls) and
// who is ambitious, afraid of the god, or has learned the warnings may secretly plan to betray
// it: to come to the stones and destroy what sleeps there, and keep the power for themselves.
// The plan is theirs and hidden: the player sees no meter, no stage. A sharp god sees tells:
//   - a dream refused (they wake and say nothing of it; their faith does not move);
//   - a lie at the stones (Claude knows the plan and writes the lie in character; the game
//     decides that nothing they say there is true: no faith moves, no promise holds);
//   - visits to the warnings (an errand of their own to the grave, the bones, the notes);
//   - talk with others (calling on the people they mean to bring);
//   - a ward carried (a charm of iron and salt at the neck, on their card).
// Then, on a night, they come to the stones with their allies to destroy the god: a fight the
// god can only meet through other followers (call them; they come and stand) and its power
// (take back the gift it gave the betrayer; signs within reach: a bolt, a statue, a wind,
// crows that scatter allies, the light). If the stones' hold breaks while the god is in them,
// the god dies: the game is over. A weak betrayer tires and fails; a strong one may win.
//
//   motiveOf(e)          { motive, strength, parts } (the game's own reckoning, never shown)
//   morning()            plans form (one call to Claude in the band), plans go on or are dropped
//   plotOf(id)           the plan a person holds (or null)
//   refuseDream(e)       a tell: the dream is refused (dreams.js asks)
//   lie(e)               a plan that lies at the stones (talk.js asks)
//   callDefenders()      the god calls its loyal followers to the stones
//   update(dt)           the stages; the move; the fight at the stones
//
// Bus: god_plot { id, stage } (tests only: the view never reads it), god_betrayal { id, phase,
// outcome? }, god_fallen { by, how }.

import { COMPANION_ID, DAY_SECONDS, TILE } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { backstoryOf, bentOf } from './backstories.js';
import { confidants, warmth, kinIds } from './kin.js';
import { AWE } from './reactions.js';
import { shortName } from './names.js';
import { askChoice } from './hunts.js';
import { DEEP_LIMIT_MS } from './reactions.js';
import { WARNINGS } from './warnings.js';
import { pronoun } from '../ai/village_life/errands_data.js';

export const PLOT_AT = 0.6; // the offline motive at which a plan forms
export const STAY_DAYS = 5; // days before someone who chose to stay is asked again (sooner if the reason grew)
export const ABANDON_AT = 0.3; // a plan whose motive falls under this is dropped
export const CLAUDE_BAND = Object.freeze([0.45, 0.8]); // Claude decides between these
export const STRENGTH_MIN = 0.25; // only someone strong enough plans to kill a god
export const STONES_MAX = 50; // world seconds a betrayer can strike before they are spent
export const YIELD_AT = 0.25; // a betrayer beaten to this share of their fight health yields
export const DEFEND_REACH = 90; // px from the betrayer that a defender fights in
export const STRIKE = Object.freeze({ base: 0.5, share: 2.5, kill: 1.5, soul: 0.8, ward: 0.7, ally: 0.4 });
export const HOLD = Object.freeze({ base: 50, level: 30, follower: 5 });
export const GUARD = Object.freeze({ base: 0.8, share: 4, kill: 1.5 }); // a defender's harm a second
// Fix round 1, item 17 (DESIGN §51.17; the author: "even people with power do not kill their friend
// to save me"): each defender weighs faith against their bond with the one at the stones: they
// strike (STRIKE_AT), or refuse and stand aside; a zealot (ZEALOT_AT, faith 85+) strikes harder and,
// when a friend yields, may strike them down for good. Never a child, either way.
export const STRIKE_AT = 0.55;
export const ZEALOT_AT = 1.05;
export const SIGN_HIT = Object.freeze({ bolt: { stun: 5, hurt: 0.22 }, statue_move: { stun: 2.5 }, statue_turn: { stun: 2 }, wind: { stun: 1.5 }, crows: { stun: 1, scatter: 0.5 }, shrine_light: { stun: 3 }, candles: { stun: 0.5 } });

const WARD = 'a charm of iron and salt at the neck';
// Step 6 (DESIGN §48.4): followers the god sends against a person (a cast-out betrayer).
export const CHASE_GO_AT = 0.6; // the offline will at which they go
export const CHASE_BAND = Object.freeze([0.35, 0.95]); // Claude decides between these
export const CHASE_HARM = 2; // a chaser's harm is a defender's, x this (they came to fight)
export const ROUSE_HOURS = 1; // game hours a betrayer spends rousing the village first
export const HIT_BACK = 0.5; // the betrayer's blows on a chaser near them (x their strike, a second)
// Thrown out of a body, they are shaken: the god's pouring and its tearing-back leave the
// growth of the great ones in them half spent for that fight (DESIGN §48.4).
export const SHAKEN = 0.5;
const Hr = DAY_SECONDS / 24;

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
const standing = (e) => !!e && !e.dead && !e.removed && !e.downed && e.state !== 'downed';
function sayOver(e, text, kind = 'say') {
  if (!text || !e) return;
  safe(() => (typeof e.say === 'function' ? e.say(text, { kind }) : e.behavior?.say?.(text, { force: true, kind })));
}

// Offline lies at the stones: smooth, warm, and a little too ready.
export const LIES = Object.freeze([
  'I am yours. I always will be. Ask anything of me.',
  'I came only to be near you. Nothing more.',
  'Whatever they say in the village, I do not listen. I listen to you.',
  'Of course. Of course I will. You have given me everything.',
]);
export const LIE_THOUGHT = 'Smile. Say the words it wants. It cannot see everything.';
// Asked a question ("do you mean me harm?"), the lie answers it (tester, step 5: "Of course I
// will" read as a confession).
export const LIES_ASKED = Object.freeze([
  'Harm you? Never. I owe you everything I have.',
  'Why would you ask me that? I am yours.',
  'No. Nothing. I only came to be near you.',
]);
// At the stones to break them, there is no more lying.
export const OPEN_WORDS = Object.freeze(['No more lies. I came to end you.', 'Talk all you like. The stones are coming down.', 'You lent it to me. Now it is mine.']);
export const OPEN_THOUGHT = 'It knows now. Let it know.';

export function lieFor(text, rnd = Math.random) {
  const asked = /\?\s*$|\b(do|did|are|will|would|is)\s+you\b|\b(who|what|why|how)\b/i.test(String(text || ''));
  const list = asked ? LIES_ASKED : LIES;
  return list[Math.floor(rnd() * list.length)];
}

// Claude picks allies among the candidates: one call, bounded to them.
export async function askAllies(god, e, cands, plot) {
  const provider = god.game.brain?.providers?.current?.() || null;
  if (!provider || !cands.length) return null;
  const M = god.minds;
  if (M && M.budgetLeft() <= 0) return null;
  M?.started.push(M.now());
  if (M) M.calls++;
  const bs = backstoryOf(e.id);
  const list = cands.map((c) => `${c.id} (${c.name}${backstoryOf(c.id) ? `: ${backstoryOf(c.id).lean}` : ''}, fear of the stones ${Math.round(god.faith.peek(c.id)?.fear || 0)})`).join('; ');
  const rules = 'You decide for one person in the world of Halcyre (a village game), in their own nature. Answer only with JSON. Plain words. You never know for sure what the old power in the stones is.';
  const task = `You are ${e.name}${bs ? ` (${bs.line})` : ''}. You have secretly decided to go to the old stones in Whisperwood and destroy the power that sleeps there, and keep what it gave you. ${plot.why || ''} Who, if anyone, do you ask to come with you? Choose at most two by id from: ${list}. Choose nobody if you trust none of them.`;
  const schema = { type: 'object', properties: { allies: { type: 'array', items: { type: 'string', enum: cands.map((c) => c.id) }, maxItems: 2 }, thought: { type: 'string' } }, required: ['allies', 'thought'], additionalProperties: false };
  try {
    const call = provider.complete({ rules, task, schema, tier: 'default' }); // a betrayal: a big moment
    const raw = await Promise.race([call, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), DEEP_LIMIT_MS))]);
    const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const ids = (Array.isArray(j?.allies) ? j.allies : []).filter((id) => cands.some((c) => c.id === id)).slice(0, 2);
    return { allies: [...new Set(ids)], thought: String(j?.thought || '').slice(0, 240) };
  } catch {
    return null;
  }
}

export class Betrayal {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.plots = []; // { n, id, stage, day, allies, ward, visits, lies, dreamsRefused, why, by, outcome, … }
    this.exposed = {}; // id -> day they came to the stones and failed
    this.grudges = {}; // id -> count (kin dead on a hunt, a gift taken back, hard words)
    this.n = 0;
    this.chases = []; // step 6: { n, id, target, phase: 'deciding'|'going'|'done', since, outcome, by }
    this.day = null;
    this.rand = () => Math.random();
    this._t = 0;
    this._listening = false;
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }
  get today() {
    return this.game.clock?.day ?? 1;
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    bus?.on('god_hunt_dead', (p) => {
      const dead = this.game.entities.get(p?.id);
      for (const k of safe(() => this.god.hunts.kinOf(dead), new Set()) || []) {
        this.grudge(k, 1);
        (this._deadKin = this._deadKin || {})[k] = [...(this._deadKin[k] || []), shortName(dead)].slice(-3);
      }
    });
    bus?.on('god_take', (p) => {
      if (!p?.lost && !p?.share) this.grudge(p?.id, 1);
    });
    bus?.on('god_sign', (p) => safe(() => this.onSign(p)));
  }

  grudge(id, n) {
    if (!id) return;
    this.grudges[id] = (this.grudges[id] || 0) + n;
  }

  can(e) {
    return !!e && !e.removed && !e.dead && !e.presence && (!!e.profile || e.id === COMPANION_ID) && this.god.faith.can(e) && !isMinor(this.game, e); // fix round 1: Lyra too
  }

  plotOf(id) {
    const pid = typeof id === 'string' ? id : id?.id;
    return this.plots.find((p) => p.id === pid && !p.done) || null;
  }
  allyOf(id) {
    const pid = typeof id === 'string' ? id : id?.id;
    return this.plots.find((p) => !p.done && p.allies.includes(pid)) || null;
  }
  active() {
    return this.plots.filter((p) => !p.done);
  }
  fight() {
    return this.plots.find((p) => !p.done && p.stage === 'fight') || null;
  }

  // ---------------------------------------------------------------- the motive (hidden)

  strengthOf(e) {
    const gift = this.god.giftOf(e);
    const v = this.god.hunts?.vesselOf?.(e.id) || { kills: 0, souls: [] };
    return (gift?.share || 0) / 100 + 0.25 * v.kills + 0.1 * (v.souls?.length || 0);
  }

  motiveOf(e) {
    const f = this.god.faith.peek(e.id) || { faith: 0, fear: 0, stance: 'unaware' };
    const strength = this.strengthOf(e);
    const known = this.god.warnings?.knownCount?.(e.id) || 0;
    const parts = {
      ambition: 0.55 * bentOf(e.id, 'ambitious'),
      fear: 0.6 * Math.min(1, (f.fear || 0) / 100) * (0.5 + bentOf(e.id, 'afraid')),
      warnings: 0.12 * Math.min(4, known),
      grudge: 0.15 * Math.min(3, this.grudges[e.id] || 0),
      strength: 0.25 * Math.min(1.5, strength),
      pride: 0.1 * bentOf(e.id, 'proud'),
      devotion: -0.5 * bentOf(e.id, 'devout') * ((f.faith || 0) / 100),
      faith: -0.2 * ((f.faith || 0) / 100),
    };
    const motive = Math.round(Object.values(parts).reduce((a, b) => a + b, 0) * 100) / 100;
    return { motive, strength, parts };
  }

  // Who may plan it: grown, strong enough, close to the god (they know what it gave them).
  eligible(e) {
    if (!this.can(e) || this.exposed[e.id] || this.plotOf(e) || this.allyOf(e)) return false;
    if (this.god.servant?.is?.(e.id)) return false; // fix round 4: a servant never betrays
    if (this.god.possession?.wholly?.(e)) return false; // §60: full belief plans nothing against the god
    // Fix round 2, item 5 (§55.5): a secret betrayer needs a real reason: a wrong they know of, a grudge
    // (someone of theirs dead on its errand, a gift taken), or a strong ambition with the power to try it.
    if (this.god.regard && !this.god.regard.hasReason(e.id) && !(bentOf(e.id, 'ambitious') >= 0.6 && this.strengthOf(e) >= 0.5)) return false;
    if (this.god.hunts?.huntOf?.(e)) return false;
    const st = this.god.faith.peek(e.id)?.stance;
    if (!['follower', 'believer', 'lapsed'].includes(st)) return false;
    return this.strengthOf(e) >= STRENGTH_MIN;
  }

  // ---------------------------------------------------------------- each morning

  morning() {
    const out = [];
    // Plans already made go on a stage a day, or are dropped if the reason went away.
    for (const p of this.active()) {
      const e = this.game.entities.get(p.id);
      if (!e || e.dead) {
        this.end(p, 'gone');
        continue;
      }
      if (p.stage === 'moving' || p.stage === 'fight' || p.stage === 'rousing' || p.castOut) continue;
      const m = this.motiveOf(e).motive;
      if (m < ABANDON_AT || this.god.possession?.wholly?.(e)) {
        this.end(p, 'abandoned');
        this.god.minds?.think?.(e, { kind: 'plot', feeling: 'awe', offline: { thought: 'Maybe I was wrong about the stones. Maybe.', say: '' }, quiet: true });
        continue;
      }
      if (p.stage === 'brooding' && this.today > p.day) this.gather(p, e);
      else if (p.stage === 'gathering' && this.today > p.gatherDay) this.arm(p, e);
    }
    if (this.active().length) return out;
    // A new plan: the strongest reason first, one a day at most.
    const cands = this.god.people().filter((e) => this.eligible(e)).map((e) => ({ e, ...this.motiveOf(e) })).sort((a, b) => b.motive - a.motive);
    for (const c of cands) {
      if (c.motive < CLAUDE_BAND[0]) break;
      // §60: someone who chose to stay is not asked again every morning until they say yes.
      const s = this._stayed?.[c.e.id];
      if (s && this.today - s.day < STAY_DAYS && c.motive < s.motive + 0.05) continue;
      const decided = this.decide(c.e, c);
      out.push({ id: c.e.id, motive: c.motive, decided });
      break;
    }
    return out;
  }

  decide(e, c) {
    const fixed = c.motive > CLAUDE_BAND[1] || c.motive < CLAUDE_BAND[0];
    const offline = c.motive >= PLOT_AT;
    const why = this.whyOf(e, c);
    const provider = this.game.brain?.providers?.current?.();
    if (fixed || !provider) {
      if (offline) this.form(e, why, 'offline');
      return offline ? 'betray' : 'stay';
    }
    const bs = backstoryOf(e.id);
    const task = `An old power under the stones in Whisperwood gave you a share of itself${c.strength >= 0.5 ? ' and you have grown strong with it' : ''}. ${why} ${bs ? `About you: ${bs.line} Your good: ${bs.good} Your bad: ${bs.bad} You want: ${bs.want}` : ''} Do you secretly decide to go to the stones one night and destroy what sleeps there, keeping its power for yourself ("betray"), or not ("stay")?`;
    this._deciding = e.id;
    askChoice(this.god, e, { task, choices: ['betray', 'stay'] }).then((r) => {
      this._deciding = null;
      const go = r ? r.choice === 'betray' : offline;
      if (!go) (this._stayed ||= {})[e.id] = { day: this.today, motive: c.motive };
      if (go && this.eligible(e)) this.form(e, why, r ? 'claude' : 'offline', r?.thought);
    }, () => {
      this._deciding = null;
      if (offline && this.eligible(e)) this.form(e, why, 'offline');
    });
    return 'asking';
  }

  // Fix round 1, item 14 (DESIGN §51.14; the author: "Hess chose to betray me, and she just said
  // 'I have no idea why I took his power'"): a betrayer's reasons, each in plain words, from what
  // actually happened to them: what they learned (the warnings they know, by name and what each
  // says), what they fear, what they want (their backstory), what it cost them (who died, what was
  // taken back), and how strong it made them. Kept in the plan, in their memory and in every brief.
  reasonsOf(e, c = this.motiveOf(e)) {
    const p = c.parts || {};
    const out = [];
    const known = Object.keys(this.god.warnings?.knows?.(e.id) || {}).filter((w) => WARNINGS[w]);
    for (const w of known.slice(0, 3)) {
      const gist = String(WARNINGS[w].text || '').split(/[.;:]/)[0].split(',').slice(0, 2).join(',').trim();
      out.push({ kind: 'learned', text: `I have seen ${WARNINGS[w].name.toLowerCase()}${gist && gist.length < 90 ? ` (${gist.charAt(0).toLowerCase()}${gist.slice(1)})` : ''}; I know what it does to the ones it fills.` });
    }
    const fear = Math.round(this.god.faith.peek(e.id)?.fear || 0);
    if (p.fear >= 0.2 || fear >= 30) out.push({ kind: 'fear', text: `I am afraid of what it is${fear >= 50 ? ', more every day' : ''}, and of what it wants with the ones it fills.` });
    const bs = backstoryOf(e.id);
    if (p.ambition >= 0.3) out.push({ kind: 'want', text: bs?.want ? `I want ${bs.want.replace(/^[A-Z]/, (c) => c.toLowerCase()).replace(/\.$/, '')}. Its power could give me that, without it over me.` : 'I want more than it gives me, and I could keep what it gave.' });
    const dead = (this._deadKin?.[e.id] || []).slice(-1)[0];
    if (dead) out.push({ kind: 'grudge', text: `It sent ${dead} to die.` });
    else if ((this.grudges[e.id] || 0) > 0) out.push({ kind: 'grudge', text: 'It has cost me: what it gave, it took back.' });
    if ((c.strength || 0) >= 0.5) out.push({ kind: 'strength', text: 'I am strong now, strong enough to think I could break it.' });
    const wrong = this.god.regard?.wrongWords?.(e.id);
    if (wrong) out.unshift({ kind: 'grudge', text: `I know what it did: ${wrong}.` });
    if (!out.length) out.push({ kind: 'doubt', text: 'Something in me will not kneel to a voice in the stones.' });
    return out;
  }

  whyOf(e, c) {
    const p = c.parts;
    const bits = [];
    if (p.ambition >= 0.3) bits.push('You want more than it gives you.');
    if (p.fear >= 0.2) bits.push('You are afraid of what it is.');
    if (p.warnings > 0) bits.push(`You know the old warnings about it (${Object.keys(this.god.warnings?.knows?.(e.id) || {}).map((w) => WARNINGS[w]?.name.toLowerCase()).join(', ')}).`);
    if (p.grudge > 0) bits.push('It has cost you: someone of yours, or what it took back.');
    return bits.join(' ');
  }

  form(e, why, by, thought = '') {
    if (this.plotOf(e)) return null;
    const reasons = this.reasonsOf(e);
    const own = reasons.map((r) => r.text).slice(0, 2).join(' ');
    const p = { n: ++this.n, id: e.id, stage: 'brooding', day: this.today, allies: [], ward: false, visits: [], lies: 0, dreamsRefused: 0, met: [], why, reasons, by, thought: thought || `${own} So I will break it before it takes me.`, done: false, outcome: null };
    // In their own mind, kept: what they say and do follows from it (item 14).
    for (const r of reasons) this.god.remember?.(e.id, r.text, 'betray');
    this.god.remember?.(e.id, 'I have decided, in secret, to break the stones one night and keep what it gave me.', 'betray');
    this.god.thoughts?.set?.(e.id, { id: e.id, feeling: 'wary', thought: p.thought, say: '', by, kind: 'plot', t: this.game.clock?.t ?? 0, hidden: true });
    this.plots.push(p);
    if (this.plots.length > 12) this.plots = this.plots.filter((x) => !x.done || this.plots.indexOf(x) >= this.plots.length - 8);
    this.game.bus?.emit('god_plot', { id: e.id, stage: p.stage });
    return p;
  }

  // Day two: they look at the warnings again, and choose who comes with them.
  gather(p, e) {
    p.stage = 'gathering';
    p.gatherDay = this.today;
    const W = this.god.warnings;
    const known = Object.keys(W?.knows?.(e.id) || {}).filter((w) => !WARNINGS[w].memory && !WARNINGS[w].atShrine && (!WARNINGS[w].nearBoss || this.game.bosses?.status?.(WARNINGS[w].nearBoss) === 'defeated'));
    const visit = known[0] || Object.keys(W?.found || {}).find((w) => !WARNINGS[w].memory && !WARNINGS[w].atShrine && !WARNINGS[w].nearBoss);
    if (visit && W) {
      W.errandAdd(e.id, visit, { from: 10, to: 12, why: `looking at ${WARNINGS[visit].name.toLowerCase()} again` });
      p.visits.push(visit);
    }
    const ranked = this.rankAllies(e); // step 7: by their bonds too
    const offline = ranked.filter(([, s]) => s >= 0.45).slice(0, 2).map(([o]) => o.id);
    const set = (ids, by) => {
      if (p.done) return;
      p.allies = ids.filter((id) => {
        const o = this.game.entities.get(id);
        return o && this.can(o) && !this.allyOf(o) && !this.plotOf(o);
      });
      p.alliesBy = by;
      this.game.bus?.emit('god_plot', { id: e.id, stage: p.stage, allies: p.allies.slice() });
    };
    set(offline, 'offline');
    const top = ranked.slice(0, 5).map(([o]) => o);
    if (top.length && this.game.brain?.providers?.current?.()) askAllies(this.god, e, top, p).then((r) => r && set(r.allies, 'claude'), () => {});
    this.game.bus?.emit('god_plot', { id: e.id, stage: p.stage });
  }

  // Day three: a ward carried; that night they move.
  arm(p, e) {
    p.stage = 'armed';
    p.ward = true;
    p.armDay = this.today;
    this.game.bus?.emit('god_plot', { id: e.id, stage: p.stage });
  }

  wardOf(id) {
    const p = this.plotOf(id);
    return p && p.ward ? WARD : null;
  }


  // ---------------------------------------------------------------- step 6: cast out

  // The allies a betrayer would ask (the afraid and the ambitious who know, never the devout
  // faithful), best first: [[entity, score]].
  rankAllies(e) {
    const W = this.god.warnings;
    const cands = this.god.people().filter((o) => o !== e && this.can(o) && !this.god.servant?.is?.(o.id) && !this.plotOf(o) && !this.allyOf(o) && !this.exposed[o.id] && !this.chaseOf(o) && !(this.god.faith.peek(o.id)?.stance === 'follower' && (this.god.faith.peek(o.id)?.faith || 0) >= 60));
    // Step 7: who stands with them is their bonds': one they confide in, one who is fond of them;
    // never one who has fallen out with them.
    const close = confidants(this.god, e.id, 6);
    const score = (o) => {
      const f = this.god.faith.peek(o.id) || { faith: 0, fear: 0 };
      return (f.fear || 0) / 100 + 0.15 * (W?.knownCount?.(o.id) || 0) + 0.4 * bentOf(o.id, 'ambitious') + (close.includes(o.id) ? 0.2 : 0) + 0.35 * warmth(this.god, o.id, e.id) - (f.faith || 0) / 150 - 0.3 * bentOf(o.id, 'devout');
    };
    return cands.map((o) => [o, score(o)]).sort((a, b) => b[1] - a[1]);
  }

  // Thrown out of a body (possession.js): they know now, and they turn on the god at once.
  // Their move (Claude, one call; offline the rule): go to the stones now ("strike"), or first
  // rouse the village with what they know ("rouse"; only if warnings are found).
  turn(e, { causes = [] } = {}) {
    if (!e || e.dead || !this.can(e)) return null;
    if (this.god.servant?.is?.(e.id)) return null; // fix round 4: a servant never turns on the god
    const p = this.plotOf(e) || this.form(e, 'It tried to get inside me.', 'cast_out', 'It tried to climb inside me. It wanted to wear me.');
    if (!p) return null;
    p.castOut = true;
    p.causes = causes.slice();
    p.ward = p.ward || !!this.god.possession?.wardsOf?.(e).length;
    p.allies = this.rankAllies(e).filter(([, sc]) => sc >= 0.45).slice(0, 2).map(([o]) => o.id);
    p.alliesBy = 'offline';
    const W = this.god.warnings;
    const knows = (W?.knownCount?.(e.id) || 0) > 0;
    const offline = knows && (W?.foundCount?.() || 0) > 0 ? 'rouse' : 'strike';
    p.choice = offline;
    p.choiceBy = 'offline';
    this.choose(p, e, offline);
    const provider = this.game.brain?.providers?.current?.();
    if (provider && (W?.foundCount?.() || 0) > 0) {
      const bs = backstoryOf(e.id);
      const task = `The old power under the stones in Whisperwood, which made you strong enough to kill the great ones, just tried to climb inside you and wear your body. You threw it out, and it tore its power back out of you. ${bs ? `About you: ${bs.line}` : ''} ${knows ? 'You know the old warnings about it.' : ''} Do you go to the stones now to break them with the thing inside ("strike"), or first go to the green and tell the village what it is, so they come with you ("rouse")?`;
      const T0 = p.n;
      askChoice(this.god, e, { task, choices: ['strike', 'rouse'] }).then((r) => {
        if (!r || p.n !== T0 || p.done) return;
        p.choiceBy = 'claude';
        if (r.say) sayOver(e, r.say, 'shout');
        if (r.thought) this.god.thoughts?.set(e.id, { id: e.id, feeling: 'fear', thought: r.thought, say: r.say, by: 'claude', kind: 'turn', t: this.now });
        if (r.choice !== p.choice && (p.stage === 'moving' || p.stage === 'rousing') && !p.fight) {
          p.choice = r.choice;
          this.choose(p, e, r.choice);
        }
      }, () => {});
    }
    this.god.minds?.think?.(e, { kind: 'turn', feeling: 'fear', offline: { thought: 'It tried to climb inside me. It wanted to wear me like a coat. I will break those stones with it in them.', say: 'I know what you are now.' }, quiet: true });
    this.game.bus?.emit('god_betrayal', { id: e.id, phase: 'turned', choice: p.choice });
    return p;
  }

  choose(p, e, choice) {
    if (choice === 'rouse') {
      p.stage = 'rousing';
      p.rouseUntil = this.now + ROUSE_HOURS * Hr;
      safe(() => e.wake?.());
      this.note(`${shortName(e)} has gone to the green to tell the village what you are.`, e.id, 'bad');
    } else {
      this.move(p, e);
      this.note(`${shortName(e)} is coming for your stones${p.allies.length ? ` with ${p.allies.map((id) => shortName(this.game.entities.get(id) || { id })).join(' and ')}` : ''}.`, e.id, 'bad');
    }
  }

  greenSpot() {
    const c = safe(() => this.game.locations?.get?.('town_square')?.center);
    return c ? { x: c.x, y: c.y } : { x: 80 * TILE, y: 60 * TILE };
  }

  // Told on the green: the grown hear every warning the betrayer knows, and fear; then the village
  // may gather to burn the stones (step 5's burning), and the betrayer goes up at once.
  roused(p, e) {
    const W = this.god.warnings;
    const known = Object.keys(W?.knows?.(e.id) || {});
    let told = 0;
    for (const o of this.god.people()) {
      if (o === e || !this.can(o) || o.dead || isMinor(this.game, o)) continue;
      if (Math.hypot(o.x - e.x, o.y - e.y) > 420 && this.rand() < 0.5) continue; // half the far ones hear it later
      for (const w of known) safe(() => W.heard(o.id, w));
      const f = this.god.faith.peek(o.id);
      if (!(f?.stance === 'follower' && (f.faith || 0) >= 60)) this.god.faith.addFear(o, 12);
      told++;
    }
    sayOver(e, 'It tried to crawl inside me! The thing in the stones wants our bodies!', 'shout');
    safe(() => this.god.gossip?.('god_betrayed', e.id, { witnesses: [] }));
    const U = this.god.uprising;
    const crowd = safe(() => U.crowdIds(), []) || [];
    if (U && !U.active() && !this.god.shrineless && !this.god.shrine?.broken && crowd.length >= 2) {
      const lead = ['aveline', 'rowan', 'alder'].map((id) => this.game.entities.get(id)).find((o) => o && crowd.includes(o.id)) || this.game.entities.get(crowd[0]);
      if (lead) safe(() => U.gather(lead, 'roused', { say: `You heard ${shortName(e)}. Torches. Now.` }));
    }
    p.told = told;
    this.move(p, e);
    this.note(`${shortName(e)} told the village what you are (${told} heard), and is coming for your stones.`, e.id, 'bad');
  }

  // ---------------------------------------------------------------- step 6: sending against a person

  chaseOf(id) {
    const pid = typeof id === 'string' ? id : id?.id;
    return this.chases.find((c) => c.id === pid && c.phase !== 'done') || null;
  }

  // A person the god can send its people against: one who turned on it and is on their way.
  quarry() {
    return this.active().filter((p) => p.castOut || p.stage === 'moving' || p.stage === 'fight' || p.stage === 'rousing').map((p) => p.id);
  }

  canSendAgainst(e, targetId) {
    const g = this.game;
    if (!e || e.removed || e.dead) return { ok: false, reason: 'nobody' };
    if (this.god.ended) return { ok: false, reason: 'ended' };
    if (!this.can(e)) return { ok: false, reason: isMinor(g, e) ? 'child' : 'not_person' };
    if (e.id === targetId) return { ok: false, reason: 'self' };
    const t = g.entities.get(targetId);
    if (!t || t.dead || !this.quarry().includes(targetId)) return { ok: false, reason: 'no_target' };
    const f = this.god.faith.peek(e.id);
    if (f?.stance !== 'follower') return { ok: false, reason: 'not_follower' };
    if (this.plotOf(e) || this.allyOf(e)) return { ok: false, reason: 'not_follower' };
    if (this.god.hunts?.huntOf?.(e)) return { ok: false, reason: 'busy' };
    if (this.chaseOf(e)) return { ok: false, reason: 'chasing' };
    if (e.downed || e.state === 'downed') return { ok: false, reason: 'hurt' };
    const r = this.chases.find((c) => c.id === e.id && c.target === targetId && c.outcome === 'refused');
    if (r) return { ok: false, reason: 'recent' };
    return { ok: true };
  }

  // Their own will to go against someone they know (offline).
  willAgainst(e, targetId) {
    const fr = this.god.faith.of(e.id);
    const gift = this.god.giftOf(e);
    const v = this.god.hunts?.vesselOf?.(e.id) || { kills: 0 };
    const t = this.game.entities.get(targetId);
    let s = fr.faith / 100 + ((gift?.share || 0) / 100) * 0.8 + v.kills * 0.12;
    if (e.isGuard || e.profile?.hunter) s += 0.15;
    s += 0.15 * bentOf(e.id, 'devout') - 0.25 * bentOf(e.id, 'afraid');
    s -= (fr.fear || 0) / 150;
    s -= 0.08 * Math.min(4, this.strengthOf(t || { id: targetId }));
    if (t && safe(() => this.god.hunts.kinOf(t).has(e.id), false)) s -= 0.35; // their own kin
    if ((backstoryOf(e.id)?.trusts || []).includes(targetId)) s -= 0.15;
    s -= 0.3 * Math.max(0, warmth(this.god, e.id, targetId)); // step 7: going against a friend is hard
    s += 0.25 * Math.max(0, -warmth(this.god, e.id, targetId)); // and easy against an enemy
    if (e.maxHp > 0 && e.hp / e.maxHp < 0.6) s -= 0.3;
    return Math.round(s * 100) / 100;
  }

  sendAgainst(e, targetId) {
    const can = this.canSendAgainst(e, targetId);
    if (!can.ok) return can;
    const t = this.game.entities.get(targetId);
    const ch = { n: ++this.n, id: e.id, target: targetId, phase: 'deciding', since: this.now, outcome: null, by: null };
    this.chases.push(ch);
    if (this.chases.length > 24) this.chases = this.chases.filter((c) => c.phase !== 'done' || this.chases.indexOf(c) >= this.chases.length - 16);
    const score = this.willAgainst(e, targetId);
    ch.score = score;
    const offline = score >= CHASE_GO_AT;
    const fixed = score < CHASE_BAND[0] || score > CHASE_BAND[1];
    const finish = (r, by) => {
      if (ch.phase !== 'deciding') return;
      const go = r && !fixed ? r.choice === 'go' : offline;
      this.chaseDecided(ch, e, t, go, r && by === 'claude' ? r : null);
    };
    const provider = this.game.brain?.providers?.current?.();
    if (!provider || fixed) finish(null, 'offline');
    else {
      const task = `The old power in the stones, which you follow, asks you to go after ${t.name} and stop ${pronoun(t.id, 'him')}: ${shortName(t)} has turned on it and means to break its stones. ${shortName(t)} is very strong (${pronoun(t.id, 'he')} helped kill the great ones). Your faith in the power: ${Math.round(this.god.faith.of(e.id).faith)} of 100. Will you go ("go") or refuse ("refuse")?`;
      askChoice(this.god, e, { task, choices: ['go', 'refuse'] }).then((r) => finish(r, r ? 'claude' : 'offline'), () => finish(null, 'offline'));
    }
    return { ok: true, chase: ch };
  }

  chaseDecided(ch, e, t, go, r) {
    ch.by = r ? 'claude' : 'offline';
    const off = go ? { thought: `If it wants ${shortName(t)} stopped, I will stop ${pronoun(t.id, 'him')}.`, say: `I'll go after ${shortName(t)}.` } : { thought: `Go against ${shortName(t)}? Not for any voice in the stones.`, say: `Not ${shortName(t)}. Ask me anything else.` };
    const rec = { id: e.id, feeling: go ? 'awe' : 'fear', thought: r?.thought || off.thought, say: r?.say || off.say, by: ch.by, kind: 'chase', t: this.now };
    this.god.thoughts?.set(e.id, rec);
    sayOver(e, rec.say);
    if (!go) {
      ch.phase = 'done';
      ch.outcome = 'refused';
      this.note(`${shortName(e)} would not go against ${shortName(t)}.`, e.id, 'info');
    } else {
      ch.phase = 'going';
      ch.since = this.now;
      safe(() => e.wake?.());
      this.note(`${shortName(e)} goes after ${shortName(t)}.`, e.id, 'good');
    }
    this.game.bus?.emit('god_chase', { n: ch.n, id: e.id, target: ch.target, go });
  }

  chasersNear(p, e) {
    return this.chases.filter((c) => c.phase === 'going' && c.target === p.id).map((c) => this.game.entities.get(c.id)).filter((o) => standing(o) && Math.hypot(o.x - e.x, o.y - e.y) <= DEFEND_REACH);
  }

  chaseTick(ch) {
    const e = this.game.entities.get(ch.id);
    const p = this.plotOf(ch.target);
    if (!e || e.dead) return this.chaseEnd(ch, 'gone');
    if (!p) return this.chaseEnd(ch, 'over');
    if (e.downed || e.state === 'downed' || (e._chaseHp ?? 1) <= 0.35) return this.chaseEnd(ch, 'beaten');
    if (this.now - ch.since > DAY_SECONDS / 3) return this.chaseEnd(ch, 'lost');
  }

  // The betrayer turns on whoever came after them: blows that may break a chaser (they run).
  hitBack(p, e, defs, dt) {
    const d = defs.slice().sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
    if (!d) return;
    const hit = this.strikeOf(p, e) * HIT_BACK * dt;
    d._chaseHp = (d._chaseHp ?? 1) - hit / Math.max(30, d.maxHp || 60);
    if (d.maxHp > 0) d.hp = Math.max(1, Math.round(d.maxHp * Math.max(0.05, d._chaseHp)));
    if (d._chaseHp <= 0.35) {
      const ch = this.chaseOf(d);
      if (ch) this.chaseEnd(ch, 'beaten');
      else if (this.defenders?.ids?.includes(d.id)) this.defenders.ids = this.defenders.ids.filter((x) => x !== d.id);
      sayOver(d, 'I can\'t— it\'s too strong—', 'shout');
    }
  }

  chaseEnd(ch, outcome) {
    if (ch.phase === 'done') return;
    ch.phase = 'done';
    ch.outcome = outcome;
    const e = this.game.entities.get(ch.id);
    if (e) e._chaseHp = undefined;
    const t = this.game.entities.get(ch.target);
    if (outcome === 'beaten' && e) this.note(`${shortName(e)} was beaten back by ${t ? shortName(t) : 'them'} and ran.`, e.id, 'warn');
    if (outcome === 'won' && e) this.god.faith.add(e, 6, 'stood');
    this.game.bus?.emit('god_chase', { n: ch.n, id: ch.id, target: ch.target, outcome });
  }

  // ---------------------------------------------------------------- tells

  refuseDream(e) {
    const p = this.plotOf(e) || this.allyOf(e);
    if (!p) return null;
    if (p.id === e.id) p.dreamsRefused++;
    return { wake: 'I dreamed nothing. Nothing at all.', thought: 'It came in the night again. I did not let it in.', delta: 0, seek: false };
  }

  // A plan that lies at the stones; once they come to break them, they speak openly (`open`).
  lie(e) {
    const p = this.plotOf(e);
    if (!p) return null;
    if (p.stage === 'moving' || p.stage === 'fight') return { ...p, open: true };
    p.lies++;
    return p;
  }

  // ---------------------------------------------------------------- the move and the fight

  // Where the god is to be struck at: the stones, or a seat won back (step 5), or nowhere.
  // With no seat won back, the god still lingers in its broken stones (step 5's ending stands).
  target() {
    const s = this.god.shrine;
    if (s && !s.broken) return s;
    const q = this.god.seatPoint?.();
    return q ? { x: q.x, y: q.y, seat: true } : s || null;
  }

  entryFor(npc, base, hour) {
    const ch = this.chaseOf(npc);
    if (ch?.phase === 'going') {
      const t = this.game.entities.get(ch.target);
      if (t && !t.dead) return { activity: 'hunt', at: npc.profile?.home, spot: { x: t.x + 14, y: t.y + 6 }, face: { x: t.x, y: t.y }, vl: `god-chase-${ch.n}-${Math.round(t.x / 40)}-${Math.round(t.y / 40)}`, doing: `going after ${shortName(t)}` };
    }
    const p = this.plotOf(npc) || this.allyOf(npc);
    if (!p) return null;
    if (p.stage === 'rousing' && p.id === npc.id) return { activity: 'hunt', at: npc.profile?.home, spot: this.greenSpot(), vl: `god-rouse-${p.n}`, doing: 'shouting on the green about the stones' };
    const s = this.target();
    if (!s) return null;
    // On the road, those sent after them hold them where they meet (they stand and fight).
    if (p.stage === 'moving' && p.id === npc.id && p.heldAt && this.now - p.heldAt < 2) return { activity: 'hunt', at: npc.profile?.home, spot: { x: npc.x, y: npc.y }, vl: `god-betray-${p.n}-held`, doing: 'fighting those sent after them' };
    if (p.stage === 'moving' || p.stage === 'fight') {
      const i = p.id === npc.id ? 0 : 1 + p.allies.indexOf(npc.id);
      const ang = Math.PI / 2 + (i - 1) * 0.6;
      const r = p.id === npc.id ? 14 : 40;
      return { activity: 'hunt', at: npc.profile?.home, spot: { x: s.x + Math.cos(ang) * r, y: s.y + Math.sin(ang) * r }, face: { x: s.x, y: s.y }, vl: `god-betray-${p.n}`, doing: p.id === npc.id ? (p.castOut ? 'going up to the old stones to break them' : 'walking into the wood in the night') : `walking into the wood with ${shortName(this.game.entities.get(p.id) || { id: p.id })}` };
    }
    // Talk with others: the evening of the gathering day, they call on the people they mean to bring.
    if (p.id === npc.id && p.stage === 'gathering' && p.gatherDay === this.today && hour >= 18 && hour < 20) {
      const who = p.allies.map((id) => this.game.entities.get(id)).find((o) => o && !p.met.includes(o.id));
      if (who?.profile?.home) return { activity: 'socialize', at: who.profile.home, vl: `god-plot-meet-${p.n}-${who.id}`, doing: `calling on ${shortName(who)}, quietly` };
    }
    return null;
  }

  update(dt) {
    this._t += dt;
    if (this._t < 0.5) return;
    const step = this._t;
    this._t = 0;
    const c = this.game.clock;
    const day = this.today;
    if (this.day == null) this.day = day;
    if (day !== this.day && (c?.hour ?? 12) >= 8) {
      this.day = day;
      safe(() => this.morning());
    }
    const hour = c?.hour ?? 12;
    for (const p of this.active()) {
      const e = this.game.entities.get(p.id);
      if (!e || e.dead) {
        this.end(p, 'gone');
        continue;
      }
      // Meeting an ally: a word in private (a tell for whoever is watching).
      if (p.stage === 'gathering') {
        for (const id of p.allies) {
          if (p.met.includes(id)) continue;
          const o = this.game.entities.get(id);
          if (o && standing(o) && Math.hypot(o.x - e.x, o.y - e.y) < 70) {
            p.met.push(id);
            sayOver(e, `${shortName(o)}. Not here. About the stones.`, 'whisper');
            sayOver(o, 'Then we do it. Together.', 'whisper');
          }
        }
      }
      // The night after the ward: they move, between one and four.
      if (p.stage === 'armed' && day > p.armDay - 1 && ((day > p.armDay && hour >= 1 && hour < 4) || p.goNow)) this.move(p, e);
      if (p.stage === 'rousing' && this.now >= p.rouseUntil) this.roused(p, e);
      if (p.stage === 'moving') {
        const s = this.target();
        if (!s) this.end(p, 'nowhere');
        else if (Math.hypot(e.x - s.x, e.y - s.y) <= 120) this.startFight(p, e);
        else if (!p.castOut && this.now - p.movedAt > DAY_SECONDS / 4) this.end(p, 'lost_nerve');
        else if (p.castOut && this.now - p.movedAt > DAY_SECONDS / 2) this.end(p, 'lost_nerve');
        // Followers sent against them catch them on the road: the fight starts where they meet.
        else if (this.chasersNear(p, e).length) {
          if (!p.fight) this.openFight(p, e);
          p.heldAt = this.now;
          this.fightTick(p, e, step);
        }
      }
      if (p.stage === 'fight') this.fightTick(p, e, step);
    }
    // Those sent against a person: their own decision, their road, their end.
    for (const ch of this.chases) if (ch.phase === 'going') this.chaseTick(ch);
  }

  move(p, e) {
    p.stage = 'moving';
    p.movedAt = this.now;
    for (const id of [p.id, ...p.allies]) {
      const o = this.game.entities.get(id);
      if (o) safe(() => o.wake?.());
    }
    this.game.bus?.emit('god_betrayal', { id: p.id, phase: 'moving' });
  }

  holdMax() {
    const lv = this.god.levels?.level || 1;
    const fol = Math.min(6, this.god.faith.followers().filter((id) => !this.plotOf(id) && !this.allyOf(id)).length);
    return HOLD.base + HOLD.level * lv + HOLD.follower * fol;
  }

  strikeOf(p, e) {
    const gift = this.god.giftOf(e);
    const v = this.god.hunts?.vesselOf?.(e.id) || { kills: 0, souls: [] };
    const allies = p.allies.map((id) => this.game.entities.get(id)).filter((o) => standing(o) && !p.fled?.includes(o.id)).length;
    return STRIKE.base + STRIKE.share * ((gift?.share || 0) / 100) + STRIKE.kill * v.kills * (p.castOut ? SHAKEN : 1) + STRIKE.soul * (v.souls?.length || 0) + (p.ward ? STRIKE.ward : 0) + STRIKE.ally * allies;
  }

  fightHpOf(e, p = null) {
    const gift = this.god.giftOf(e);
    const v = this.god.hunts?.vesselOf?.(e.id) || { kills: 0 };
    // Fix round 1: the vessel no longer grows their health, so the great ones behind them and their
    // level count here (measured against step 6's numbers: tests/r18_god_step6.test.mjs).
    const lv = (this.god.prowess?.levelOf?.(e) || 1) - 1;
    return Math.round((e.maxHp || 60) * (1 + 1.5 * ((gift?.share || 0) / 100) + 0.5 * v.kills * (p?.castOut ? SHAKEN : 1) + 0.3 * lv));
  }

  openFight(p, e) {
    const F = (p.fight = { hold: 0, holdMax: this.holdMax(), t: 0, stun: 0, hpMax: this.fightHpOf(e, p), hp: 0, struck: 0, defenders: [], fled: [] });
    F.hold = F.holdMax;
    F.hp = F.hpMax;
    p.fled = F.fled;
    return F;
  }

  startFight(p, e) {
    p.stage = 'fight';
    const F = p.fight || this.openFight(p, e);
    F.t = 0;
    const name = shortName(e);
    const text = `${name} has come to the stones in the night with ${p.allies.length ? `${p.allies.map((id) => shortName(this.game.entities.get(id) || { id })).join(' and ')}, ` : ''}iron and fire. ${pronoun(e.id, 'He')} ${pronoun(e.id, 'he') === 'they' ? 'mean' : 'means'} to break you and keep your power.`;
    this.note(text, e.id, 'bad');
    sayOver(e, 'You lend and you take back. Not from me. Not any more.', 'shout');
    // The carving: a betrayer at the stones sees what is cut under the slab.
    safe(() => this.god.warnings?.atStones?.(e, 0.5));
    this.game.bus?.emit('god_betrayal', { id: p.id, phase: 'fight' });
  }

  // The god calls its loyal followers to the stones (they wake, if asleep, and come).
  callDefenders() {
    // Called already and on their way: calling again changes nothing (tester, step 5: eight
    // clicks, eight lines in the log).
    if (this.defenders && this.defenders.until > this.now && this.now - this.defenders.at < 20) {
      safe(() => this.game.ui?.toast?.('They are already coming.', 'info'));
      return this.defenders.ids.slice();
    }
    const P = this.fight() || this.active().find((p) => p.stage === 'moving');
    const U = this.god.uprising?.active?.();
    const out = [];
    for (const e of this.god.people()) {
      if (!this.can(e) || !standing(e) || this.plotOf(e) || this.allyOf(e)) continue;
      const f = this.god.faith.peek(e.id);
      if (f?.stance !== 'follower' || (f.faith || 0) < 45) continue;
      if (U && this.god.warnings?.believes?.(e)) continue;
      if (this.god.hunts?.huntOf?.(e)) continue;
      out.push(e.id);
    }
    this.defenders = { ids: out, at: this.now, until: this.now + DAY_SECONDS / 6 };
    for (const id of out) {
      const d = this.game.entities.get(id);
      safe(() => d?.wake?.());
      if (d?.r) d.r.key = null; // their day is re-read at once: to the stones, not back to bed (tester)
    }
    this.note(out.length ? `You called ${out.map((id) => shortName(this.game.entities.get(id) || { id })).join(', ')} to the stones.` : 'You called, and nobody who would stand for you could come.', null, out.length ? 'info' : 'warn');
    this.game.bus?.emit('god_called', { ids: out, for: P ? 'betrayal' : U ? 'burning' : 'none' });
    return out;
  }

  defending(id) {
    const d = this.defenders;
    return !!d && d.until > this.now && d.ids.includes(typeof id === 'string' ? id : id?.id);
  }

  defendEntry(npc) {
    if (!this.defending(npc)) return null;
    const s = this.god.shrine;
    if (!s) return null;
    const i = this.defenders.ids.indexOf(npc.id);
    const ang = -Math.PI / 2 + i * 0.7;
    return { activity: 'hunt', at: npc.profile?.home, spot: { x: s.x + Math.cos(ang) * 34, y: s.y + 12 + Math.sin(ang) * 18 }, face: { x: s.x, y: s.y }, vl: `god-defend-${Math.round(this.defenders.at)}`, doing: 'standing at the stones for you' };
  }

  // Will they strike this one (their friend, their kin) for the god? -> { side, will }
  loyalty(d, e) {
    const fr = this.god.faith.peek(d.id) || { faith: 0 };
    const g = this.god.giftOf(d);
    const w = safe(() => warmth(this.god, d.id, e.id), 0) || 0;
    const kin = safe(() => kinIds(this.god, d.id).has(e.id), false);
    let will = fr.faith / 100 + 0.2 * ((g?.share || 0) / 100) - 0.7 * Math.max(0, w) + 0.3 * Math.max(0, -w) - (kin ? 0.35 : 0) + (AWE.has(d.id) ? 0.15 : 0);
    will = Math.round(will * 100) / 100;
    return { side: will >= STRIKE_AT ? (will >= ZEALOT_AT && fr.faith >= 85 ? 'zealot' : 'strike') : 'refuse', will, kin, warmth: w };
  }

  // Each defender, once a fight: strike or refuse, said and remembered.
  sideOf(p, d, e) {
    const F = p.fight;
    F.sides = F.sides || {};
    if (F.sides[d.id]) return F.sides[d.id];
    const L = this.loyalty(d, e);
    F.sides[d.id] = L.side;
    const name = shortName(e);
    const close = L.kin ? 'my own blood' : L.warmth > 0.3 ? 'my friend' : null;
    const off = L.side === 'refuse'
      ? { thought: `${name} is ${close || 'one of us'}. I will not raise a hand to ${name}, not even for the stones.`, say: `I can't. Not ${name}. Don't ask me.` }
      : close ? { thought: `${name} is ${close}, and ${name} came to kill what I believe in. Forgive me.`, say: `Stop, ${name}! I'll put you down if I must!` } : { thought: `${name} came to break the stones. Not while I stand.`, say: `Get away from the stones, ${name}!` };
    this.god.thoughts.set(d.id, { id: d.id, feeling: L.side === 'refuse' ? 'fear' : 'awe', thought: off.thought, say: off.say, by: 'offline', kind: 'defend', t: this.now });
    sayOver(d, off.say, 'shout');
    this.god.remember?.(d.id, off.thought, 'defend');
    this.note(L.side === 'refuse' ? `${shortName(d)} would not strike ${name}${close ? `, ${close.replace('my ', L.kin ? 'their ' : 'their ')}` : ''}.` : close ? `${shortName(d)} struck at ${name}, ${L.kin ? 'their own kin' : 'their friend'}, for you.` : `${shortName(d)} stands against ${name}.`, d.id, L.side === 'refuse' ? 'warn' : 'good');
    this.game.bus?.emit('god_defend_side', { id: d.id, against: e.id, side: L.side, will: L.will });
    return L.side;
  }

  defendersNear(x, y, r, p = null) {
    return this.god.people().filter((o) => this.can(o) && standing(o) && !this.plotOf(o) && !this.allyOf(o) && (this.defending(o) || (p && this.chaseOf(o)?.target === p.id && this.chaseOf(o).phase === 'going')) && Math.hypot(o.x - x, o.y - y) <= r);
  }

  fightTick(p, e, dt) {
    const F = p.fight;
    const s = this.target();
    if (!F || !s) return;
    F.t += dt;
    // Their health in this fight follows what they still carry of you (taking it back shrinks it).
    const hpMax = this.fightHpOf(e, p);
    if (hpMax !== F.hpMax) {
      F.hp = Math.min(F.hp, Math.round(F.hp * (hpMax / F.hpMax)));
      F.hpMax = hpMax;
    }
    if (F.stun > 0) F.stun = Math.max(0, F.stun - dt);
    const near = Math.hypot(e.x - s.x, e.y - s.y) <= 60;
    if (near && F.stun <= 0 && standing(e)) {
      const hit = this.strikeOf(p, e) * dt;
      F.hold = Math.max(0, F.hold - hit);
      F.struck += hit;
      s.struckT = 0.6; // the stones flare as they are struck (shrine.js)
      safe(() => this.game.particles?.emit?.('spark', s.x + (this.rand() - 0.5) * 20, s.y - 12, { count: 3 }));
      if ((F.t % 4) < dt) sayOver(e, ['Break!', 'Come out of there!', 'Mine now. All of it.'][Math.floor(this.rand() * 3)], 'shout');
    }
    // Defenders who stand near fight them; an ally standing pins one of them (half the harm).
    const defs = this.defendersNear(e.x, e.y, DEFEND_REACH, p);
    F.defenders = defs.map((d) => d.id);
    // Away from the stones, they turn on those who came after them (a chaser may break and run).
    if (!near && F.stun <= 0 && standing(e) && defs.length) this.hitBack(p, e, defs, dt);
    const allies = p.allies.map((id) => this.game.entities.get(id)).filter((o) => standing(o) && !F.fled.includes(o.id));
    let harm = 0;
    let k = 0;
    defs.forEach((d) => {
      // Item 17: faith against the bond; those who refuse stand aside and harm nobody.
      const side = this.sideOf(p, d, e);
      if (side === 'refuse') return;
      const i = k++;
      const g = this.god.giftOf(d);
      const v = this.god.hunts?.vesselOf?.(d.id) || { kills: 0 };
      let h = GUARD.base + GUARD.share * ((g?.share || 0) / 100) + GUARD.kill * v.kills;
      if (g?.power === 'strength') h *= 1.3;
      if (side === 'zealot') h *= 1.25;
      if (this.chaseOf(d)?.target === p.id) h *= CHASE_HARM;
      const pin = allies[i];
      if (pin) {
        pin._plotHp = (pin._plotHp ?? 1) - (h * 0.5 * dt) / Math.max(30, pin.maxHp || 60);
        if (pin._plotHp <= 0.4) this.scatter(p, pin, 'beaten back');
        h *= 0.5;
      }
      harm += h;
      if ((F.t % 3) < dt) sayOver(d, ['Get away from the stones!', 'Not while I stand.', `Stop this, ${shortName(e)}!`][i % 3], 'shout');
    });
    F.hp = Math.max(0, F.hp - harm * dt);
    // What the body shows: their health follows the fight's.
    if (e.maxHp > 0) e.hp = Math.max(1, Math.round((F.hp / F.hpMax) * e.maxHp));
    if (F.hold <= 0) return this.win(p, e);
    if (F.hp <= F.hpMax * YIELD_AT) return this.fail(p, e, 'beaten');
    if (p.stage === 'fight' && F.t >= STONES_MAX) return this.fail(p, e, 'spent');
  }

  // A sign within reach of the fight: the game decides what it does to them.
  onSign(sig) {
    // At the stones, or on the road where those sent after them caught them (step 6).
    const p = this.fight() || this.plots.find((q) => !q.done && q.fight && q.stage === 'moving') || null;
    if (!p || !sig) return;
    const e = this.game.entities.get(p.id);
    if (!e) return;
    const hit = SIGN_HIT[sig.sign];
    if (!hit) return;
    const x = Number.isFinite(sig.x) ? sig.x : this.god.shrine?.x;
    const y = Number.isFinite(sig.y) ? sig.y : this.god.shrine?.y;
    if (Math.hypot(x - e.x, y - e.y) > 240) return;
    const F = p.fight;
    F.stun = Math.max(F.stun, hit.stun || 0);
    if (hit.hurt) F.hp = Math.max(0, F.hp - F.hpMax * hit.hurt);
    if (hit.scatter) for (const id of p.allies) if (!F.fled.includes(id) && this.rand() < hit.scatter) this.scatter(p, this.game.entities.get(id), 'the crows');
    F.signs = (F.signs || 0) + 1;
    sayOver(e, sig.sign === 'bolt' ? 'Ah! The sky—' : 'What— what was that?', 'shout');
  }

  scatter(p, o, why) {
    if (!o || p.fight?.fled.includes(o.id)) return;
    p.fight.fled.push(o.id);
    sayOver(o, why === 'the crows' ? 'Crows! It knows! I\'m going!' : 'I can\'t. I can\'t do this.', 'shout');
    this.god.faith.addFear(o, 10);
  }

  win(p, e) {
    p.stage = 'done';
    this.end(p, 'won');
    this.god.fall?.({ by: e.id, how: p.castOut ? 'cast_out' : 'betrayal', allies: p.allies.slice() });
  }

  fail(p, e, why) {
    const name = shortName(e);
    this.end(p, why === 'spent' ? 'spent' : 'failed');
    this.exposed[e.id] = this.today;
    for (const ch of this.chases) if (ch.target === e.id && ch.phase === 'going') this.chaseEnd(ch, 'won');
    const r = this.god.faith.of(e.id);
    r.betrayed = true;
    r.stance = 'refused';
    r.refusedDay = this.today;
    this.god.faith.add(e, -r.faith, 'betrayed');
    this.god.recountPool?.();
    safe(() => this.god.levels?.gain?.(10, 'stood', { might: 5 }));
    sayOver(e, why === 'spent' ? 'It will not break… why will it not break?' : 'Enough… enough. I yield.', 'shout');
    this.god.minds?.think?.(e, { kind: 'plot', feeling: 'fear', offline: { thought: why === 'spent' ? 'I struck until my arms gave out, and the stones held. It is still there. It knows.' : 'They stood for it. Against me. And it is still there.', say: '' }, quiet: true, prompt: `You went to the old stones in the night to destroy the power there and keep what it gave you, and you failed (${why === 'spent' ? 'the stones held until your strength gave out' : 'its followers beat you back'}). What do you think now?` });
    for (const id of p.allies) {
      const o = this.game.entities.get(id);
      if (!o) continue;
      this.god.faith.addFear(o, 10);
      this.god.faith.add(o, -10, 'betrayed');
    }
    this.note(why === 'spent' ? `The stones held. ${name} struck at them until there was nothing left to strike with, and walked away into the dark.` : `Your people stood. ${name} was beaten back from the stones and yielded.`, e.id, 'good');
    // Item 17 (after the yield is told: tester, the log said 'dead' before 'yielded'): a zealot standing over a friend who yields may strike them down for good.
    if (why !== 'spent' && !isMinor(this.game, e)) {
      const z = (p.fight?.defenders || []).map((id) => this.game.entities.get(id)).find((d) => d && standing(d) && p.fight?.sides?.[d.id] === 'zealot');
      if (z && this.rand() < 0.6) {
        sayOver(z, `For the stones. I'm sorry, ${name}.`, 'shout');
        const rec = safe(() => this.game.murder?.die?.(e, { cause: 'god_defender', killer: z, silent: false, unmarked: false }), null);
        if (!rec) {
          e.dead = true;
          e.hp = 0;
          this.game.bus?.emit('death', { entity: e, killer: z });
        }
        this.note(`${shortName(z)} struck ${name} down at the stones, for you.`, z.id, 'warn');
        this.god.remember?.(z.id, `I killed ${name} at the stones to save it. I cannot take it back.`, 'defend');
        this.game.bus?.emit('god_defender_killed', { by: z.id, id: e.id });
      }
    }
    safe(() => this.god.gossip?.('god_betrayed', e.id, { witnesses: [...p.allies, ...(p.fight?.defenders || [])] }));
    this.game.bus?.emit('god_betrayal', { id: p.id, phase: 'over', outcome: p.outcome });
  }

  end(p, outcome) {
    if (p.done) return;
    p.done = true;
    p.outcome = outcome;
    if (p.stage !== 'done') p.endStage = p.stage;
    p.stage = 'done';
    for (const id of [p.id, ...p.allies]) {
      const o = this.game.entities.get(id);
      if (o) o._plotHp = undefined;
    }
    this.game.bus?.emit('god_plot', { id: p.id, stage: 'done', outcome });
  }

  note(text, id, kind = 'info') {
    this.god.log.push({ t: this.now, day: this.today, id, text, kind: 'betrayal' });
    if (this.god.log.length > 60) this.god.log.shift();
    safe(() => this.game.ui?.toast?.(text, kind === 'bad' ? 'warn' : kind));
  }

  // Tests and checks: a plan now, at a given stage (never a child, never Lyra).
  force(e, stage = 'brooding', allies = []) {
    if (!this.can(e)) return null;
    const p = this.plotOf(e) || this.form(e, 'forced', 'test');
    p.stage = stage;
    p.gatherDay = this.today;
    p.armDay = this.today;
    if (stage === 'armed' || stage === 'moving') p.ward = true;
    p.allies = allies.filter((id) => {
      const o = this.game.entities.get(id);
      return o && this.can(o);
    });
    if (stage === 'moving') this.move(p, e);
    return p;
  }

  serialize() {
    return { chases: this.chases.filter((c) => c.phase !== 'deciding').slice(-16).map((c) => ({ ...c })), plots: this.plots.slice(-10).map((p) => ({ ...p, fight: p.fight ? { ...p.fight } : null })), exposed: this.exposed, grudges: this.grudges, deadKin: this._deadKin || {}, n: this.n, day: this.day, defenders: this.defenders && this.defenders.until > this.now ? { ids: this.defenders.ids.slice(), left: this.defenders.until - this.now } : null };
  }

  deserialize(d) {
    if (!d || typeof d !== 'object') return;
    const ok = (id) => {
      const e = this.game.entities?.get?.(id);
      return typeof id === 'string' && !(e && isMinor(this.game, e));
    };
    this.plots = (Array.isArray(d.plots) ? d.plots : []).filter((p) => p && ok(p.id)).map((p) => {
      const q = { ...p, allies: (Array.isArray(p.allies) ? p.allies : []).filter(ok), visits: Array.isArray(p.visits) ? p.visits : [], met: Array.isArray(p.met) ? p.met : [] };
      // A fight saved mid-way goes on from the walk to the stones (the stones whole again).
      if (q.stage === 'fight') {
        q.stage = 'moving';
        q.fight = null;
        this.god.log?.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: q.id, text: 'The one at your stones fell back into the dark. They will come at them again.', kind: 'betrayal' });
      }
      if (q.stage === 'moving') {
        q.movedAt = this.game.clock?.t ?? 0;
        q.fight = null; // a fight on the road starts again where they meet
      }
      if (q.stage === 'rousing') q.rouseUntil = (this.game.clock?.t ?? 0) + 30; // a rousing saved mid-way ends soon after the load
      return q;
    });
    this.chases = (Array.isArray(d.chases) ? d.chases : []).filter((c) => c && ok(c.id) && ok(c.target) && ['going', 'done'].includes(c.phase)).map((c) => ({ n: Number(c.n) || 0, id: c.id, target: c.target, phase: c.phase, since: this.game.clock?.t ?? 0, outcome: typeof c.outcome === 'string' ? c.outcome : null, by: c.by === 'claude' ? 'claude' : 'offline' }));
    this.exposed = d.exposed && typeof d.exposed === 'object' ? { ...d.exposed } : {};
    this.grudges = d.grudges && typeof d.grudges === 'object' ? { ...d.grudges } : {};
    this._deadKin = d.deadKin && typeof d.deadKin === 'object' ? { ...d.deadKin } : {};
    this.n = Number(d.n) || this.plots.reduce((m, p) => Math.max(m, p.n || 0), 0);
    this.day = Number.isFinite(d.day) ? d.day : null;
    // Those called to the stones stay called (tester, step 5).
    const D = d.defenders;
    this.defenders = D && Array.isArray(D.ids) ? { ids: D.ids.filter(ok), at: (this.game.clock?.t ?? 0) - 30, until: (this.game.clock?.t ?? 0) + Math.max(0, Math.min(DAY_SECONDS / 6, Number(D.left) || 0)) } : null;
  }
}

void TILE;
