// Taking a body (god game, step 6; DESIGN §48). The author: "I have an objective that I will
// take someone's body and live as them. That objective is not needed to be known to them." "I
// can't get into their bodies yet because they wouldn't be able to handle my power, so I will
// need them to kill the bosses." And: "if someone kills every boss and I try to take over his
// body but he doesn't have full belief in me, or he carries something that wards him, I would
// be unable to enter his body: I'll get kicked out, and maybe he'll try to kill me. I'll take my
// power back from him instantly and try to attack him with other followers, and he may destroy
// the temple."
//
// A follower whose vessel is full (all eight great ones, step 4's vessel at 100%) can be tried.
// The game decides, by rules the card never shows as numbers:
//   - full belief: a follower, faith at FULL_FAITH or more, fear of the god under FEAR_MAX, no
//     doubt from the warnings (they know none, or their fear is under DOUBT_FEAR), no plan
//     against the god (step 5), never exposed or cast out before;
//   - nothing wards them: a betrayer's iron and salt (step 5), a sharp follower's own charm (the
//     curious who know a warning sew one into a hem), Mother Aveline's blessing (she gives it,
//     for three days, to those she trusts once she knows what the stones are).
// Success: an ending scene, then "Live as them": the stranger's body and controls in their
// skin, at their home, with the god's view and powers gone. Their kin and friends notice over
// the days (offline lines by stage, one budgeted Claude call each time someone first speaks to
// you in a day). Failure: cast out. The god's power is ripped back at once (the take-back,
// total), they know now and turn (betrayal.turn: to the stones at once, alone or with allies,
// or first rousing the village if the warnings are known), and the god can send its other
// followers against them (betrayal.sendAgainst).
//
//   canTake(e)        -> { ok, reason }: may the god try (a full vessel; never a child)
//   judge(e)          -> { ok, causes: [...] }: what the attempt would find (the game's rule)
//   wardsOf(e)        -> [text]: what wards them (shown on the card as "Carries")
//   attempt(e)        the pouring begins (the view plays it; resolve() ends it)
//   resolve()         -> 'taken' | 'cast_out'
//   live()            wear the body: the stranger's controls in their skin
//   update(dt)        blessings; while living: who notices, the body's upkeep
//   talkNote(e)       what a noticer brings to a talk with you (village.js asks)
//
// Bus: god_possess { id, phase: 'pour'|'taken'|'cast_out'|'live', causes? }, god_notice { id, stage }.

import { COMPANION_ID, DAY_SECONDS, TILE } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { shortName } from './names.js';
import { backstoryOf, bentOf } from './backstories.js';
import { confidants, bondOf } from './kin.js';
import { powerOf, scaleOf, bodyEffect, weaveFor } from './powers.js';
import { pronoun, PLACE_PHRASE } from '../ai/village_life/errands_data.js';
import { DEEP_LIMIT_MS } from './reactions.js';
import { WARNINGS } from './warnings.js';
import { gearFor } from './hunts.js';
import { makePresence } from './presence.js';

export const FULL_VESSEL = 100; // step 4's vessel (12.5 a great one): all eight
export const FULL_FAITH = 90;
export const FEAR_MAX = 25; // fear of the god at or over this is no full belief
export const DOUBT_FEAR = 10; // knowing a warning and fearing the god this much is doubt
export const BLESS_DAYS = 3;
export const POUR_SECONDS = 4.5; // real seconds of the pouring scene
export const NOTICE = Object.freeze({ kin: 12, trust: 8, warned: 4, near: 0.12, warnMul: 0.25, meet: 3 });
export const STAGES = Object.freeze([[0, 'easy'], [20, 'uneasy'], [50, 'wary'], [80, 'knows']]);
export const NEAR = 90; // px: close enough to watch how you walk and talk
export const SHARP_WARD = 'a rowan twig and a bent nail sewn into the hem';
export const BLESSING = 'Mother Aveline\'s blessing, a chalk mark on the brow';
export const CAUSE_WORDS = Object.freeze({
  stance: 'they do not follow you',
  faith: 'their faith is not whole',
  fear: 'they are afraid of you',
  doubt: 'the warnings put doubt in them',
  plot: 'they mean you harm',
  ward: 'something they carry wards them',
  vessel: 'their body could not hold all of you',
  body: 'their body broke under you',
});
// Fix round 1, item 18 (DESIGN §51.18; the author: "I cannot try to take someone's body if they
// don't have the full maximum"): the god may try any follower's body at any time. Below a full
// vessel the chance of failing grows with what is missing: VESSEL_RISK at an empty vessel (0%),
// nothing at a full one. A failure is half the time being cast out, half the body failing (they die
// of it; the god is flung back into its stones). The risk is shown on the card before trying.
export const VESSEL_RISK = 0.9;
export function vesselRisk(vessel) {
  return Math.max(0, Math.min(VESSEL_RISK, ((100 - (vessel || 0)) / 100) * VESSEL_RISK));
}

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
// The causes in words, with the person's own pronouns (tester: "their faith" for Tobias).
export function causeWords(c, id) {
  const he = pronoun(id, 'he');
  const his = pronoun(id, 'his');
  const they = he === 'they';
  const s = (v, v3) => (they ? v : v3);
  return ({
    stance: `${he} ${s('do', 'does')} not follow you`,
    faith: `${his} faith is not whole`,
    fear: `${he} ${s('are', 'is')} afraid of you`,
    doubt: `the warnings put doubt in ${pronoun(id, 'him')}`,
    plot: `${he} ${s('mean', 'means')} you harm`,
    ward: `something ${he} ${s('carry', 'carries')} wards ${pronoun(id, 'him')}`,
  })[c] || CAUSE_WORDS[c] || '';
}

export function stageOf(n) {
  let s = 'easy';
  for (const [at, name] of STAGES) if ((n || 0) >= at) s = name;
  return s;
}

// What a noticer says to the face they know, by how far they have come (offline).
export const NOTICE_LINES = Object.freeze({
  easy: ['Morning. You slept, then?', 'There you are.', 'You look well. Better than well.'],
  uneasy: ['You are quiet today. Quieter than you are.', 'Something about you… no. Never mind.', 'You walk like someone else this morning.', 'When did you start doing that with your hands?'],
  wary: ['Who taught you to look at people like that?', 'Do not stand so close to me.', 'You did not answer to your own name just now.', 'Your eyes are wrong. In the light, they are wrong.'],
  knows: ['You are not who you are wearing.', 'What are you? What did you do with them?', 'I know what came down from the stones. Get away from me.', 'Give them back.'],
});
const NOTICE_THOUGHTS = Object.freeze({
  easy: 'Same as ever. Isn\'t it?',
  uneasy: 'Something is different. I cannot put a name to it.',
  wary: 'That is not how they look at me. That is not how they speak.',
  knows: 'That is not them. Something looks out of their eyes.',
});

// The person's last thoughts before the god pours in (offline), by the verdict and their nature.
export function lastThought(e, verdict) {
  const bs = backstoryOf(e.id);
  if (!verdict.ok) {
    if (verdict.causes.includes('ward')) return 'Something pressing. The charm is cold against my skin. No. NO.';
    if (verdict.causes.includes('plot')) return 'It wants in. I knew it would. Not me. Never me.';
    if (verdict.causes.includes('doubt')) return 'The notes, the grave… this is what they meant. It wants to wear me.';
    return 'Too much. Too close. Get out of me.';
  }
  if (bs?.lean === 'devout') return 'At last. Whatever it asks, I am already open.';
  if (bs?.lean === 'desperate') return 'Take it, then. Take all of it, only let it mean something.';
  if (bs?.lean === 'ambitious') return 'This is what it was all for. I can hold it. I can hold all of it.';
  return 'It is so warm. It is so very warm. I am… I…';
}

// How many great ones the body brought down (its vessel's kills).
function T0kills(G, e) {
  return Math.max(0, Math.min(8, Number(safe(() => G.hunts.vesselOf(e.id).kills, 0)) || 0));
}

export class Possession {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.attempting = null; // { id, verdict, t, real }
    this.taken = null; // { id, name, day, worn, dawned, causes, ending, endingBy, kills, power }
    this.castOuts = []; // { id, day, causes }
    this.notice = {}; // id -> { n, stage, day, met }
    this.blessed = {}; // id -> day given
    this.bared = {}; // id -> day they took off what warded them, because the god asked (DESIGN §60)
    this.body = null; // { x, y, hp } kept for saves
    this.rand = () => Math.random();
    this._t = 0;
    this.day = null;
    this._srcAdded = false;
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }
  get today() {
    return this.game.clock?.day ?? 1;
  }
  get living() {
    return this.taken?.worn ? this.taken : null;
  }

  // ---------------------------------------------------------------- the rules

  vesselOf(e) {
    return safe(() => this.god.hunts.vesselOf(e.id).vessel, 0) || 0;
  }

  canTake(e) {
    const g = this.game;
    const G = this.god;
    if (!e || e.removed) return { ok: false, reason: 'nobody' };
    if (G.ended) return { ok: false, reason: 'ended' };
    if (this.taken) return { ok: false, reason: 'taken' };
    // One who threw the god out, or turned on it, will never hold it.
    if (this.castOuts.some((c) => c.id === e.id) || G.betrayal?.exposed?.[e.id] || G.betrayal?.plotOf?.(e)?.castOut) return { ok: false, reason: 'turned' };
    if (this.attempting) return { ok: false, reason: 'pouring' };
    if (e.presence || e === g.player) return { ok: false, reason: 'self' };
    if (isMinor(g, e)) return { ok: false, reason: 'child' }; // never a child, whatever happens
    if (!G.faith.can(e) || (!e.profile && e.id !== COMPANION_ID)) return { ok: false, reason: 'not_person' };
    if (e.dead || safe(() => g.murder?.isDead?.(e.id), false)) return { ok: false, reason: 'dead' };
    // Fix round 1 (item 18): no full vessel needed; the risk grows below it (riskOf).
    if (G.hunts?.huntOf?.(e)) return { ok: false, reason: 'busy' };
    if (e.downed || e.state === 'downed') return { ok: false, reason: 'hurt' };
    if (G.betrayal?.fight?.() || G.uprising?.active?.()) return { ok: false, reason: 'danger' };
    return { ok: true };
  }

  // One who threw the god out, or turned on it: never a vessel, never given power again.
  turned(e) {
    const id = typeof e === 'string' ? e : e?.id;
    const B = this.god.betrayal;
    return !!id && (this.castOuts.some((c) => c.id === id) || !!B?.plotOf?.(id)?.castOut);
  }

  // What a ward-carrier has on them (each is shown on their card as "Carries").
  wardsOf(e) {
    const id = typeof e === 'string' ? e : e?.id;
    if (!id) return [];
    const out = [];
    const b = safe(() => this.god.betrayal.wardOf(id));
    if (b) out.push(b);
    if (this.sharp(id)) out.push(SHARP_WARD);
    if (this.isBlessed(id)) out.push(BLESSING);
    return out;
  }

  // A sharp follower's own ward: the curious who know what the stones are sew a charm in.
  sharp(id) {
    return this.bared[id] == null && bentOf(id, 'curious') >= 0.6 && (this.god.warnings?.knownCount?.(id) || 0) > 0 && !isMinor(this.game, this.game.entities?.get?.(id));
  }

  // Full belief: wholly the god's. They hide nothing from it and plan nothing against it.
  wholly(e) {
    const f = this.god.faith.peek(e?.id);
    return !!f && f.stance === 'follower' && (f.faith || 0) >= FULL_FAITH && (f.fear || 0) < DOUBT_FEAR && !f.betrayed;
  }

  // Asked at the stones to take off a charm or a blessing (DESIGN §60: a charm nobody could ever
  // take off made a full vessel useless for good). A betrayer's iron and salt stays on.
  canBare(e) {
    if (!this.sharp(e?.id) && !this.isBlessed(e?.id)) return { ok: false, reason: 'none' };
    const f = this.god.faith.peek(e.id) || {};
    return f.stance === 'follower' && (f.fear || 0) < FEAR_MAX ? { ok: true } : { ok: false, reason: 'ward' };
  }

  bare(e) {
    if (!this.canBare(e).ok) return false;
    this.bared[e.id] = this.today;
    delete this.blessed[e.id];
    this.god.log.push({ t: this.now, day: this.today, id: e.id, text: `${shortName(e)} took off what warded them, because you asked.`, kind: 'possess' });
    return true;
  }

  isBlessed(id) {
    const d = this.blessed[id];
    return d != null && this.today - d < BLESS_DAYS;
  }

  judge(e) {
    const f = this.god.faith.peek(e.id) || { faith: 0, fear: 0, stance: 'unaware' };
    const causes = [];
    if (f.stance !== 'follower') causes.push('stance');
    if ((f.faith || 0) < FULL_FAITH) causes.push('faith');
    if ((f.fear || 0) >= FEAR_MAX) causes.push('fear');
    if ((this.god.warnings?.knownCount?.(e.id) || 0) > 0 && (f.fear || 0) >= DOUBT_FEAR) causes.push('doubt');
    const B = this.god.betrayal;
    if (B?.plotOf?.(e) || B?.allyOf?.(e) || B?.exposed?.[e.id] || f.betrayed || this.castOuts.some((c) => c.id === e.id)) causes.push('plot');
    if (this.wardsOf(e).length) causes.push('ward');
    return { ok: !causes.length, causes };
  }

  // What trying now risks, shown on the card: the shortfall of the vessel, and what the god would
  // find in them (faith, fear, wards…). -> { vessel, risk (0..1), causes, sure }
  riskOf(e) {
    const vessel = this.vesselOf(e);
    const v = this.judge(e);
    const risk = vesselRisk(vessel);
    return { vessel, risk, causes: v.causes, sure: !v.causes.length && risk === 0 };
  }

  // ---------------------------------------------------------------- the attempt

  attempt(e, rand = Math.random) {
    const can = this.canTake(e);
    if (!can.ok) return can;
    const verdict = this.judge(e);
    // Item 18: below a full vessel, a roll against what is missing.
    const risk = vesselRisk(this.vesselOf(e));
    if (verdict.ok && risk > 0 && rand() < risk) {
      verdict.ok = false;
      verdict.causes = [rand() < 0.5 ? 'vessel' : 'body'];
    }
    this.attempting = { id: e.id, verdict, t: this.now, real: Date.now() };
    this.god.paused = true; // the world holds its breath while the god pours itself in
    const off = lastThought(e, verdict);
    const bs = backstoryOf(e.id);
    safe(() => this.god.minds?.think?.(e, { kind: 'taken', feeling: verdict.ok ? 'awe' : 'fear', offline: { thought: off, say: '' }, quiet: true, prompt: `The old power in the stones, which has given you a share of itself and made you strong enough to kill all eight great ones of the land, is pouring itself into you now, all of it, to live in your body.${bs ? ` About you: ${bs.line}` : ''} ${verdict.ok ? 'You do not resist; you are wholly its.' : `Something in you resists (${verdict.causes.map((c) => CAUSE_WORDS[c]).join('; ')}).`} Your last thought before it reaches you.` }));
    this.game.bus?.emit('god_possess', { id: e.id, phase: 'pour' });
    return { ok: true, verdict };
  }

  resolve() {
    const A = this.attempting;
    if (!A) return null;
    this.attempting = null;
    const e = this.game.entities.get(A.id);
    if (!e || e.dead) {
      this.god.paused = false;
      return null;
    }
    if (!A.verdict.ok && A.verdict.causes.length === 1 && A.verdict.causes[0] === 'body') return this.bodyBroke(e);
    return A.verdict.ok ? this.succeed(e) : this.castOut(e, A.verdict.causes);
  }

  // Item 18: a body too small for the god breaks under it. They die of it (a body, a funeral, the
  // grief); the god is flung back into its stones and may try another one day.
  bodyBroke(e) {
    const G = this.god;
    const name = shortName(e);
    G.paused = false;
    if (G.giftOf(e)) safe(() => G.take(e, 0));
    const rec = safe(() => this.game.murder?.die?.(e, { cause: 'god_vessel', silent: false, unmarked: true }), null);
    if (!rec) {
      e.dead = true;
      e.hp = 0;
      this.game.bus?.emit('death', { entity: e, killer: null });
    }
    this.lost = this.lost || [];
    G.log.push({ t: this.now, day: this.today, id: e.id, text: `${name}'s body could not hold you. It broke, and you fell back into your stones.`, kind: 'possess' });
    safe(() => this.game.ui?.toast?.(`${name}'s body broke under you. ${name} is dead.`, 'warn', { god: true }));
    this.game.bus?.emit('god_possess', { id: e.id, phase: 'body_broke' });
    return 'body_broke';
  }

  succeed(e) {
    const G = this.god;
    const v = G.hunts.vesselOf(e.id);
    const gift = G.giftOf(e);
    this.taken = { id: e.id, name: e.name, short: shortName(e), day: this.today, worn: false, dawned: false, kills: v.kills, souls: v.souls, power: gift?.power || null, ending: null, endingBy: 'offline' };
    this.taken.ending = this.endingLines(e);
    G.paused = true;
    G.log.push({ t: this.now, day: this.today, id: e.id, text: `You poured yourself into ${shortName(e)}, and ${pronoun(e.id, 'he')} held you.`, kind: 'taken' });
    this.game.bus?.emit('god_possess', { id: e.id, phase: 'taken' });
    this.askEnding(e);
    safe(() => this.game.save?.save?.('taken'));
    return 'taken';
  }

  // The ending scene's words: offline first (everything that happened), Claude may rewrite the
  // closing lines once.
  endingLines(e) {
    const g = this.game;
    const G = this.god;
    const name = shortName(e);
    const he = pronoun(e.id, 'he');
    const He = pronoun(e.id, 'He');
    const his = pronoun(e.id, 'his');
    const they = he === 'they';
    const kin = [...(safe(() => G.hunts.kinOf(e), new Set()) || [])].map((id) => g.entities.get(id)).filter((k) => k && !k.dead);
    const hid = e.profile?.home;
    const home = PLACE_PHRASE[hid] || (safe(() => g.locations?.get?.(hid)?.name, '') ? `the ${String(g.locations.get(hid).name).replace(/^the /i, '')}` : 'the house');
    const L = [];
    L.push('Dawn over Hearthvale. Smoke from the Kettle\'s chimney, a cockerel somewhere past the green, the ward-stones grey with dew.');
    L.push(`In ${home}, ${name} opens ${his} eyes. Behind them, older than the hills, you look out.`);
    const grown = kin.filter((k) => !isMinor(g, k));
    const kids = kin.filter((k) => isMinor(g, k));
    if (grown.length) L.push(`${shortName(grown[0])} says ${his} name, and ${he} answer${they ? '' : 's'} in ${his} own voice. It is easy. It is so easy.`);
    else L.push(`Nobody is there to say ${his} name. ${He} say${they ? '' : 's'} it once, aloud, to hear how it sounds in ${his} mouth.`);
    if (kids.length) L.push(`${kids.map(shortName).join(' and ')} ${kids.length > 1 ? 'are' : 'is'} still asleep. You let ${kids.length > 1 ? 'them' : 'the child'} sleep.`);
    const L2 = g.entities.get(COMPANION_ID);
    if (L2 && !L2.dead) L.push('Up the lane, Lyra is already at her work. She does not look up. She knows nothing of what came down from the stones, and she never will, if you are careful.');
    const fol = G.faith.followers().filter((id) => id !== e.id).length;
    L.push(fol ? `This afternoon ${fol} of your faithful will climb to the stones, and kneel, and find them quiet.` : 'Nobody will climb to the stones today. They are only stones now.');
    const fell = T0kills(G, e);
    L.push(fell >= 8 ? 'Eight great ones fell to these hands. They are your hands now.' : fell > 0 ? `${fell === 1 ? 'A great one' : `${['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][fell]} great ones`} fell to these hands. They are your hands now.` : 'These hands never brought down a great one. They are your hands now.');
    const W = G.warnings;
    const knowers = kin.filter((k) => (W?.knownCount?.(k.id) || 0) > 0 && !isMinor(g, k));
    if (knowers.length) L.push(`${shortName(knowers[0])} knows what the old stones are. ${shortName(knowers[0])} will be watching.`);
    if (this.castOuts.length) L.push(`You remember ${shortName(g.entities.get(this.castOuts[0].id) || { id: this.castOuts[0].id })}, who would not let you in. This one did.`);
    L.push(`You are ${name} now.`);
    return L;
  }

  askEnding(e) {
    const provider = this.game.brain?.providers?.current?.() || null;
    const M = this.god.minds;
    if (!provider || (M && M.budgetLeft() <= 0)) return;
    M?.started.push(M.now());
    if (M) M.calls++;
    const T = this.taken;
    const rules = 'You write the closing lines of one ending of a village game (Halcyre). Plain words, quiet, no stage directions, no names that are not given. Answer only with JSON.';
    const task = `An old, forgotten power under ruined stones in Whisperwood has just taken the body of ${e.name}${backstoryOf(e.id) ? ` (${backstoryOf(e.id).line})` : ''}, who killed all eight great ones of the land for it. It is dawn. What happened, in the game's own words: ${T.ending.join(' ')} Write two or three closing sentences, the power now looking out of ${e.name}'s eyes, about to live as them. Nobody knows yet.`;
    const schema = { type: 'object', properties: { lines: { type: 'array', items: { type: 'string' }, maxItems: 3 } }, required: ['lines'], additionalProperties: false };
    Promise.race([provider.complete({ rules, task, schema, tier: 'default' }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), DEEP_LIMIT_MS))]).then((raw) => { // taking a body: a big moment
      const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const lines = (Array.isArray(j?.lines) ? j.lines : []).map((s) => String(s).trim().slice(0, 240)).filter(Boolean).slice(0, 3);
      if (!lines.length || this.taken !== T) return;
      T.closing = lines;
      T.endingBy = 'claude';
      this.game.bus?.emit('god_possess', { id: T.id, phase: 'ending' });
    }, () => {});
  }

  // ---------------------------------------------------------------- cast out

  castOut(e, causes) {
    const G = this.god;
    const name = shortName(e);
    this.castOuts.push({ id: e.id, day: this.today, causes: causes.slice() });
    G.paused = false;
    // The power is ripped back at once: the existing take-back, total.
    if (G.giftOf(e)) safe(() => G.take(e, 0));
    const r = G.faith.of(e.id);
    r.betrayed = true;
    r.stance = 'refused';
    r.refusedDay = this.today;
    G.faith.add(e, -r.faith, 'cast_out');
    G.faith.addFear(e, 40);
    G.recountPool?.();
    safe(() => this.game.camera?.shake?.(6, 0.8));
    const why = causes.map((c) => causeWords(c, e.id)).filter(Boolean);
    G.log.push({ t: this.now, day: this.today, id: e.id, text: `${name} threw you out${why.length ? ` (${why.join('; ')})` : ''}. You tore your power back out of ${pronoun(e.id, 'him')}. ${pronoun(e.id, 'He')} know${pronoun(e.id, 'he') === 'they' ? '' : 's'} what you are now.`, kind: 'cast_out' });
    safe(() => this.game.ui?.toast?.(`${name} threw you out. ${pronoun(e.id, 'He')} know${pronoun(e.id, 'he') === 'they' ? '' : 's'} what you are now.`, 'warn'));
    sayOver(e, 'GET OUT OF ME!', 'shout');
    // They turn on the god (step 5's night at the stones, with this betrayer, now), before the
    // scene is drawn, so it says what they really do.
    safe(() => G.betrayal.turn(e, { causes }));
    this.game.bus?.emit('god_possess', { id: e.id, phase: 'cast_out', causes: causes.slice() });
    return 'cast_out';
  }

  // ---------------------------------------------------------------- living as them

  live() {
    const T = this.taken;
    if (!T || T.worn) return false;
    const g = this.game;
    T.worn = true;
    this.god.paused = false;
    if (!T.dawned) {
      T.dawned = true;
      const h = g.clock?.hour ?? 6;
      if (!(h >= 5.5 && h < 8)) safe(() => g.clock.skipTo(6));
      const e = g.entities.get(T.id);
      const home = e && safe(() => (e.locFor ? e.locFor(e.profile?.home) : g.locations?.get?.(e.profile?.home)));
      const c = home?.center;
      if (e && c) {
        e.x = c.x;
        e.y = c.y;
      }
    }
    this.wear();
    this.game.bus?.emit('god_possess', { id: T.id, phase: 'live' });
    safe(() => g.save?.save?.('live'));
    return true;
  }

  // The stranger's body, in their skin: their look, name, health, might and weapon, the god's
  // gift at its full strength. The person's own entity is kept (everyone's records name it) but
  // worn: hidden, silent, never solid, carried where the body is.
  wear() {
    const T = this.taken;
    const g = this.game;
    const p = g.player;
    const e = T && g.entities.get(T.id);
    if (!p || !e) return false;
    // No longer the presence (presence.js put these on the object itself).
    for (const k of ['update', 'draw', 'drawShadow', 'getLight', 'canInteract']) if (Object.prototype.hasOwnProperty.call(p, k)) delete p[k];
    p.presence = false;
    p.hidden = false;
    p.solid = true;
    p.faction = 'player';
    p.invuln = 0;
    p.name = e.name;
    p.wearing = e.id;
    if (e.spriteKey) p.spriteKey = e.spriteKey;
    const B = this.body;
    p.x = B && Number.isFinite(B.x) ? B.x : e.x;
    p.y = B && Number.isFinite(B.y) ? B.y : e.y;
    p.dead = false;
    p.downed = false;
    if (p.state === 'downed') safe(() => p.setState('idle'));
    // Their body's own numbers (with the vessel's growth and the road's weapon).
    const gear = safe(() => gearFor(e), null);
    T.weapon = gear?.text || T.weapon || null;
    const base = { maxHp: Math.max(30, Math.round(e.maxHp || 60)), atk: Math.max(4, Math.round((e.atk || 6) - (e.huntGear?.atk || 0) + (gear?.atk || 0))), def: Math.max(0, Math.round((e.def || 0) - (e.huntGear?.def || 0) + (gear?.def || 0))), speed: Math.max(50, Math.round(e._godBaseSpeed || e.speed || 60)) };
    T.base = base;
    const S = g.stats;
    if (S?.manage) {
      this.bodySource();
      S.manage(p, base);
      S.refresh(p);
    } else {
      p.maxHp = base.maxHp;
      p.atk = base.atk;
      p.def = base.def;
      p.speed = base.speed;
    }
    p.hp = B && Number.isFinite(B.hp) ? Math.min(p.maxHp, Math.max(1, B.hp)) : p.maxHp;
    // The god's gift, at full strength: a weave in the first slot, a body gift in the body.
    const power = T.power && powerOf(T.power);
    if (power?.kind === 'weave') {
      const M = g.magic;
      const w = weaveFor(T.power, 100);
      if (M && w) {
        safe(() => M.unlock('shape', w.shape, 'god'));
        for (const es of w.essences) safe(() => M.unlock('essence', es, 'god'));
        const r = safe(() => M.setSlot(0, { id: w.id, name: power.name, shape: w.shape, essences: w.essences, twists: w.twists }), null);
        T.slotted = !!r?.ok;
      }
      p.magicPower = scaleOf(100).dmg;
    } else p.magicPower = undefined;
    // The worn one: no mind of their own while you are in them.
    this.park(e);
    this.wornEntity = e;
    g.camera?.follow?.(p);
    safe(() => g.camera?.snap?.());
    return true;
  }

  bodySource() {
    const S = this.game.stats;
    if (!S?.addSource || this._srcAdded) return;
    this._srcAdded = true;
    S.addSource('god_body', 'The god within', (a) => {
      if (!this.living || a !== this.game.player) return null;
      const id = this.taken.power;
      if (!id) return null;
      const out = { add: {}, pct: {}, mul: {} };
      if (id === 'speed') out.pct.speed = bodyEffect('speed', 100).speedMul - 1;
      if (id === 'healing') out.add.hpRegen = bodyEffect('healing', 100).regen;
      if (id === 'strength') out.mul.dmgDealt = bodyEffect('strength', 100).damageMul;
      return out;
    }, 65);
  }

  park(e) {
    if (!e || e._worn) return;
    const p = this.game.player;
    e._worn = { solid: e.solid };
    e.worn = true;
    e.hidden = true;
    e.solid = false;
    const self = this;
    e.update = function wornUpdate(dt) {
      this.age = (this.age || 0) + dt;
      if (p) {
        this.x = p.x;
        this.y = p.y;
      }
      this.moveIntent && ((this.moveIntent.x = 0), (this.moveIntent.y = 0));
      this.hp = this.maxHp;
      void self;
    };
    e.draw = () => {};
    e.drawShadow = () => {};
    e.say = () => {};
    safe(() => this.game.bubbles?.clear?.(e)); // nothing they were saying hangs over the body
    e.canInteract = () => false;
    e.getLight = () => null;
  }

  // The body dies (survival.js asks): the person is dead for good (a body, a funeral, their
  // family's grief), and the god is flung back into its stones with its eye open again. It may
  // try another full vessel one day.
  bodyDied(rec = null) {
    const T = this.taken;
    const g = this.game;
    const G = this.god;
    if (!T) return null;
    const e = g.entities.get(T.id);
    const p = g.player;
    const at = p ? { x: p.x, y: p.y } : null;
    this.lost = (this.lost || []).concat([{ id: T.id, day: this.today, cause: rec?.cause || null }]).slice(-6);
    this.taken = null;
    this.body = null;
    this.wornEntity = null;
    if (e) {
      for (const k of ['update', 'draw', 'drawShadow', 'say', 'canInteract', 'getLight']) if (Object.prototype.hasOwnProperty.call(e, k)) delete e[k];
      e.hidden = false;
      e.solid = e._worn?.solid ?? true;
      e._worn = null;
      e.worn = false;
      if (at) {
        e.x = at.x;
        e.y = at.y;
      }
      const r = safe(() => g.murder?.die?.(e, { cause: 'god_body', silent: false, unmarked: false }), null);
      if (!r) {
        e.dead = true;
        e.hp = 0;
        e.solid = false;
        safe(() => e.setState?.('dead'));
        g.bus?.emit('death', { entity: e, killer: null });
      }
    }
    // The god's eye again: the presence back at the stones, its screen, its pace.
    if (p) {
      p.wearing = null;
      p.magicPower = undefined;
      p.dead = false;
      p.downed = false;
      p.hp = p.maxHp;
      safe(() => p.setState?.('idle'));
    }
    safe(() => makePresence(g));
    if (p && G.shrine) {
      p.x = G.shrine.x;
      p.y = G.shrine.y + 4;
    }
    G.paused = false;
    safe(() => g.camera?.follow?.(null));
    safe(() => G.cam.start(G.shrine));
    const V = g.godView;
    if (V?.el) {
      V.el.hidden = false;
      g.uiRoot?.classList?.add('god-mode');
      g.root?.classList?.add?.('god-mode');
    }
    safe(() => g.ui?.onGameStart?.(false));
    const name = e ? shortName(e) : 'The one you wore';
    G.log.push({ t: this.now, day: this.today, id: T.id, text: `${name}'s body died with you in it. You fell back into the stones. ${name} is dead.`, kind: 'lost' });
    safe(() => g.ui?.toast?.(`${name}'s body died with you in it. You are back in the stones.`, 'warn'));
    g.bus?.emit('god_possess', { id: T.id, phase: 'lost' });
    safe(() => g.save?.save?.('lost'));
    return { lost: T.id };
  }

  // ---------------------------------------------------------------- each step

  update(dt) {
    this._t += dt;
    if (this._t < 0.5) return;
    const step = this._t;
    this._t = 0;
    const hour = this.game.clock?.hour ?? 12;
    if (this.day !== this.today && hour >= 7) {
      this.day = this.today;
      safe(() => this.morning());
    }
    if (this.living) safe(() => this.livingTick(step));
  }

  morning() {
    // Mother Aveline, once she knows what the stones are, blesses those she trusts (and herself).
    const av = this.game.entities.get('aveline');
    if (av && !av.dead && !av._worn && (this.god.warnings?.knownCount?.('aveline') || 0) > 0 && !(this.god.faith.peek('aveline')?.stance === 'follower' && (this.god.faith.peek('aveline')?.faith || 0) >= 60)) {
      for (const id of ['aveline', ...(backstoryOf('aveline')?.trusts || [])]) {
        const o = this.game.entities.get(id);
        // One who took her mark off for the god does not take another for a while.
        if (this.bared[id] != null && this.today - this.bared[id] < BLESS_DAYS) continue;
        if (o && !o.dead && !isMinor(this.game, o) && id !== this.taken?.id) this.blessed[id] = this.today;
      }
    }
    if (!this.living) return;
    // Living as them: the ones who know them best notice, a little more each day; the warnings
    // they know point at the person now.
    for (const [id, w] of this.noticers()) {
      const k = (this.notice[id] ||= { n: 0, stage: 'easy', day: 0, met: 0 });
      const warned = this.god.warnings?.knownCount?.(id) || 0;
      this.bump(id, w * (1 + NOTICE.warnMul * warned));
      k.met = 0;
    }
  }

  // Who would notice, and how much a day: kin, those who trust them or are trusted by them,
  // anyone who knows a warning (a little). Grown people only.
  noticers() {
    const g = this.game;
    const T = this.taken;
    const out = new Map();
    if (!T) return out;
    const e = g.entities.get(T.id);
    const kin = safe(() => this.god.hunts.kinOf(e), new Set()) || new Set();
    const mine = backstoryOf(T.id)?.trusts || [];
    for (const o of this.god.people()) {
      if (o.id === T.id || o.dead || isMinor(g, o) || o.presence) continue;
      let w = 0;
      // Step 7: closeness is the bonds': kin and lovers, then whom they confide in either way
      // (a bond gone cold is not close), then a dear friend.
      const b = bondOf(this.god, o.id, T.id);
      if (kin.has(o.id) || (b?.kind === 'lover' && b.label === 'partner')) w = NOTICE.kin;
      else if (mine.includes(o.id) || confidants(this.god, o.id, 6).includes(T.id) || confidants(this.god, T.id, 6).includes(o.id)) w = NOTICE.trust;
      else if (b && b.warmth >= 65) w = NOTICE.trust * 0.75;
      else if ((this.god.warnings?.knownCount?.(o.id) || 0) > 0) w = NOTICE.warned;
      if (w) out.set(o.id, w);
    }
    return out;
  }

  bump(id, n) {
    const k = (this.notice[id] ||= { n: 0, stage: 'easy', day: 0, met: 0 });
    k.n = Math.max(0, Math.min(100, k.n + n));
    const s = stageOf(k.n);
    if (s !== k.stage) {
      const was = k.stage;
      k.stage = s;
      this.onStage(id, s, was);
    }
    return k;
  }

  onStage(id, stage) {
    const o = this.game.entities.get(id);
    const T = this.taken;
    if (!o || !T) return;
    const name = shortName(o);
    if (stage === 'knows') {
      // They know now: afraid, and they tell whom they trust.
      this.god.faith.addFear(o, 20);
      for (const t of confidants(this.god, id)) if (t !== T.id && this.notice[t]?.stage !== 'knows') this.bump(t, 15);
      this.note(`${name} knows you are not ${T.name}.`, id);
    } else if (stage === 'wary') this.note(`${name} watches you too closely now.`, id);
    else if (stage === 'uneasy') this.note(`${name} has begun to wonder about you.`, id);
    this.game.bus?.emit('god_notice', { id, stage });
  }

  note(text, id = null) {
    this.god.log.push({ t: this.now, day: this.today, id, text, kind: 'notice' });
    if (this.god.log.length > 60) this.god.log.shift();
    safe(() => this.game.ui?.toast?.(text, 'info'));
  }

  livingTick(dt) {
    const g = this.game;
    const p = g.player;
    const T = this.taken;
    if (!p || !T) return;
    this.body = { x: p.x, y: p.y, hp: p.hp };
    // The worn one stays with the body, whatever else moved them.
    const e = g.entities.get(T.id);
    if (e && !e._worn) this.park(e);
    // Their look and name stay on the body (tester: a reload put the stranger's sprite back).
    if (e?.spriteKey && p.spriteKey !== e.spriteKey) p.spriteKey = e.spriteKey;
    if (p.name !== e?.name && e?.name) p.name = e.name;
    const who = this.noticers();
    for (const [id] of who) {
      const o = g.entities.get(id);
      if (!o || !standing(o) || o.state === 'sleep' || o.hidden) continue;
      if (Math.hypot(o.x - p.x, o.y - p.y) > NEAR) continue;
      const k = (this.notice[id] ||= { n: 0, stage: 'easy', day: 0, met: 0 });
      this.bump(id, NOTICE.near * dt);
      // The first meeting of the day: a word to your face, in their own way (Claude: one call).
      if (k.day !== this.today) {
        k.day = this.today;
        this.bump(id, NOTICE.meet);
        this.meet(o, k);
      }
    }
  }

  meet(o, k) {
    const T = this.taken;
    const list = NOTICE_LINES[k.stage];
    const say = list[Math.floor(this.rand() * list.length)];
    const they = pronoun(T.id, 'he');
    const thought = NOTICE_THOUGHTS[k.stage].replace(/\bthey\b/g, they).replace(/\bthem\b/g, pronoun(T.id, 'him')).replace(/\bThey\b/g, pronoun(T.id, 'He')).replace(/\b(he|she) look\b/g, '$1 looks').replace(/\b(he|she) speak\b/g, '$1 speaks');
    const bs = backstoryOf(o.id);
    safe(() => this.god.minds.think(o, { kind: 'notice', feeling: k.stage === 'knows' ? 'fear' : k.stage === 'easy' ? 'surprise' : 'doubt', offline: { thought, say }, prompt: `You meet ${T.name}, whom you know well${bs ? ` (you: ${bs.line})` : ''}. Since ${T.day === this.today ? 'this morning' : `day ${T.day}`}, ${T.name} has been ${k.stage === 'easy' ? 'just as ever, maybe a little too well' : k.stage === 'uneasy' ? 'not quite themself, in small ways you cannot name' : k.stage === 'wary' ? 'wrong: the eyes, the walk, the way they answer to their name' : 'someone else wearing their face; you are sure of it now and afraid'}. You do not know what the old stones are${(this.god.warnings?.knownCount?.(o.id) || 0) ? ', only what the warnings said' : ''}. What do you think, and what do you say to their face?` }));
    this.game.bus?.emit('god_notice', { id: o.id, stage: k.stage, met: true });
  }

  // What someone brings to a talk with the one you wear (village.js reads it).
  talkNote(e) {
    const T = this.living;
    if (!T || !e) return null;
    const k = this.notice[e.id];
    const stage = k?.stage || 'easy';
    const known = this.noticers().has(e.id);
    const how = stage === 'easy' ? 'just as ever' : stage === 'uneasy' ? 'not quite themself lately, in small ways you cannot name' : stage === 'wary' ? 'wrong somehow: the eyes, the walk, how they answer to their own name; you keep your distance' : 'not who they seem: something else wears their face, and you are afraid of it';
    const brief = `The person speaking to you is ${T.name}${known ? ', whom you know well' : ''}. To you they are ${T.name}, not a stranger: call them ${shortName({ name: T.name, id: T.id })}. They seem ${how}. Never say what the old power is or that it is inside them unless you have come to believe it.`;
    const list = NOTICE_LINES[stage];
    return { stage, brief, line: stage !== 'easy' && known ? list[Math.floor(this.rand() * list.length)] : null };
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    const p = this.game.player;
    if (this.living && p) this.body = { x: p.x, y: p.y, hp: p.hp };
    return {
      taken: this.taken ? { ...this.taken } : null,
      attempting: this.attempting ? { id: this.attempting.id, verdict: this.attempting.verdict } : null,
      castOuts: this.castOuts.slice(-10),
      lost: this.lost || [],
      notice: this.notice,
      bared: { ...this.bared },
      blessed: this.blessed,
      body: this.body,
      day: this.day,
    };
  }

  deserialize(d) {
    if (!d || typeof d !== 'object') return;
    const g = this.game;
    const ok = (id) => {
      const e = g.entities?.get?.(id);
      return typeof id === 'string' && !!e && !isMinor(g, e);
    };
    const T = d.taken;
    this.taken = T && ok(T.id) ? { id: T.id, short: shortName(g.entities.get(T.id)), name: String(T.name || g.entities.get(T.id)?.name || T.id), day: Number(T.day) || 1, worn: !!T.worn, dawned: !!T.dawned, kills: Number(T.kills) || 0, souls: Array.isArray(T.souls) ? T.souls : [], power: powerOf(T.power) ? T.power : null, ending: Array.isArray(T.ending) ? T.ending.map(String).slice(0, 14) : null, closing: Array.isArray(T.closing) ? T.closing.map(String).slice(0, 3) : null, endingBy: T.endingBy === 'claude' ? 'claude' : 'offline', weapon: typeof T.weapon === 'string' ? T.weapon : null } : null;
    if (this.taken && !this.taken.ending) this.taken.ending = safe(() => this.endingLines(g.entities.get(this.taken.id)), []);
    this.castOuts = (Array.isArray(d.castOuts) ? d.castOuts : []).filter((c) => c && ok(c.id)).map((c) => ({ id: c.id, day: Number(c.day) || 1, causes: Array.isArray(c.causes) ? c.causes.filter((x) => CAUSE_WORDS[x]) : [] }));
    this.lost = (Array.isArray(d.lost) ? d.lost : []).filter((x) => x && typeof x.id === 'string').slice(-6);
    this.notice = {};
    for (const [id, k] of Object.entries(d.notice && typeof d.notice === 'object' ? d.notice : {})) if (ok(id)) this.notice[id] = { n: Math.max(0, Math.min(100, Number(k?.n) || 0)), stage: stageOf(Number(k?.n) || 0), day: Number(k?.day) || 0, met: 0 };
    this.bared = {};
    for (const [id, day] of Object.entries(d.bared && typeof d.bared === 'object' ? d.bared : {})) if (ok(id)) this.bared[id] = Number(day) || 0;
    this.blessed = {};
    for (const [id, day] of Object.entries(d.blessed && typeof d.blessed === 'object' ? d.blessed : {})) if (ok(id)) this.blessed[id] = Number(day) || 0;
    const B = d.body;
    this.body = B && Number.isFinite(B.x) && Number.isFinite(B.y) ? { x: B.x, y: B.y, hp: Number(B.hp) || null } : null;
    this.day = Number.isFinite(d.day) ? d.day : null;
    // An attempt saved mid-pour is decided as it was (the game had decided it when it began).
    const A = d.attempting;
    if (!this.taken && A && ok(A.id) && A.verdict && typeof A.verdict === 'object') this.attempting = { id: A.id, verdict: { ok: !!A.verdict.ok, causes: (Array.isArray(A.verdict.causes) ? A.verdict.causes : []).filter((x) => CAUSE_WORDS[x]) }, t: 0, real: 0 };
    if (this.attempting && !this.attempting.verdict.ok && !this.attempting.verdict.causes.length) this.attempting.verdict.causes = ['faith'];
  }
}

void DAY_SECONDS;
void TILE;
void WARNINGS;
