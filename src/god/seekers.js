// The seekers (god game, fix round 4, item 2; DESIGN §57.2). `god.seekers`.
//
// The author (Version 30): "Still hating me is very easy: remove the thing in the map that would
// make them hate me and make them very rare, and it shouldn't be the job for everyone to find it;
// make it so there are people who try to find out if you are bad or not."
//
// One to three grown people set out, by their nature, to find out what answers at the stones: the
// keeper of the chapel (what speaks there is not the Hearth), the old midwife (a doubter: she has
// sat with too many dying to take a voice on trust), the captain of the watch (he lost two men this
// spring and wants to know if the stones could have saved them). Nobody else goes looking.
//
// A seeker searches the places the old warnings lie (warnings.HIDDEN), one search a day at most; a
// search may turn up nothing (warnings.SEARCH_FIND), and after two empty searches of a place they
// try another. Each day, and whenever they find something, they weigh it against what they have
// seen the god do (regard.js, fix round 2's item 5: a warning alone only makes people wary):
//   wrong known + a warning found (or wrongs of weight 3+)  -> 'bad'   they have made up their mind
//   kindnesses known (2+, or 1 to someone who already trusts it), no wrong -> 'good' (won over)
//   a warning found, no wrong                               -> 'wary'  they keep watching
// A seeker tells only those close to them (warnings.js); the god sees who they are (their card,
// the "Looking into you" list) and can win them over by helping them and theirs.
//
//   choose()                 pick them (once; a save keeps them)
//   is(id) / of(id) / list() who seeks
//   plan(day)                today's searches (warnings.planDay asks)
//   missed(e, warn)          a search turned up nothing
//   onFind(e, warn)          they found one: weigh it now
//   weigh(e)                 -> 'good' | 'bad' | 'wary' | null
//   words(id)                the card's lines { head, why, now }
//   serialize() / deserialize(d)
//
// Never a child: a child is never chosen, and a save that says so is not believed.

import { isMinor } from '../core/people.js';
import { bentOf } from './backstories.js';
import { shortName } from './names.js';
import { WARNINGS, HIDDEN } from './warnings.js';

export const MAX_SEEKERS = 3;
export const SEARCH_A_DAY = 0.6; // a seeker still looking sets out on most days
export const TRIES = 2; // empty searches of a place before they try another
export const WIN_GOOD = 2; // kindnesses known (and no wrong) that win a seeker over
export const BAD_WRONG = 1; // weight of wrongs known that, with a warning found, decides them
export const BAD_ALONE = 3; // weight of wrongs known that decides them without a warning

// Who seeks, by nature, in the order they are chosen; why, in a line for their card.
export const SEEKER_NATURE = Object.freeze({
  aveline: 'Keeper of the chapel: what answers at the old stones is not the Hearth, and she means to know what it is.',
  petra: 'A doubter by nature: she has sat with too many dying to take a voice in the stones on trust.',
  rowan: 'He lost Davin and Edric this spring: he wants to know whether the stones could have saved them, or would have taken them.',
});

// Where they look, in their words.
export const SEARCH_WHY = Object.freeze({
  priest_notes: 'searching the chapel for old writings about the stones',
  marked_bones: 'searching the wood off the Crown path for old signs',
  waystone: 'looking for the old waystones by the way below',
});

export const PLACE_WORDS = Object.freeze({
  priest_notes: 'the chapel',
  marked_bones: 'the wood off the Crown path',
  waystone: 'the way below',
});

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

const lower = (s) => String(s).charAt(0).toLowerCase() + String(s).slice(1);

export class Seekers {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.all = {}; // id -> { since, why, tries: { warn: n }, verdict, verdictDay, lastSearch }
    this.chosen = false;
    this.rand = () => Math.random();
    this._day = null;
  }

  get today() {
    return this.game.clock?.day ?? 1;
  }

  grown(e) {
    return !!e && !e.dead && !e.removed && !isMinor(this.game, e) && !!this.god.faith?.can?.(e) && !!e.profile;
  }

  // Pick them, once: those whose nature it is, then (if none are here) the most curious doubter.
  choose() {
    if (this.chosen) return this.list();
    for (const id of Object.keys(SEEKER_NATURE)) {
      if (Object.keys(this.all).length >= MAX_SEEKERS) break;
      const e = this.game.entities?.get?.(id);
      if (this.grown(e)) this.all[id] = { since: this.today, why: SEEKER_NATURE[id], tries: {}, verdict: null, verdictDay: null, lastSearch: null };
    }
    const grownNow = (this.god.people?.() || []).filter((e) => this.grown(e) && e.id !== 'lyra');
    if (!Object.keys(this.all).length && grownNow.length >= 8) {
      const best = grownNow.map((e) => ({ e, s: bentOf(e.id, 'curious') + (1 - bentOf(e.id, 'devout')) / 2 })).sort((a, b) => b.s - a.s)[0];
      if (best) this.all[best.e.id] = { since: this.today, why: 'Curious, and no believer: wants to know what is really under the stones.', tries: {}, verdict: null, verdictDay: null, lastSearch: null };
    }
    // Chosen once somebody is (a village not yet peopled tries again later).
    this.chosen = Object.keys(this.all).length > 0;
    return this.list();
  }

  is(id) {
    const r = this.all[typeof id === 'string' ? id : id?.id];
    if (!r) return false;
    const e = this.game.entities?.get?.(typeof id === 'string' ? id : id.id);
    return !e || (!e.dead && !e.removed);
  }
  of(id) {
    return this.all[typeof id === 'string' ? id : id?.id] || null;
  }
  list() {
    return Object.keys(this.all).filter((id) => this.is(id));
  }
  looking(id) {
    const r = this.of(id);
    return !!r && this.is(id) && r.verdict !== 'good' && r.verdict !== 'bad';
  }

  // Today's searches: a seeker still looking goes to the next place they have not exhausted.
  plan(day = this.today) {
    const W = this.god.warnings;
    if (!W || day < 2) return [];
    this.choose();
    const out = [];
    for (const id of this.list()) {
      if (!this.looking(id)) continue;
      const e = this.game.entities.get(id);
      if (!e || !W.can(e) || safe(() => this.god.hunts?.huntOf?.(e))) continue;
      if (safe(() => this.god.servant?.is?.(id), false)) continue; // fix round 4: bound to the god, they no longer wonder
      if (this.rand() >= SEARCH_A_DAY) continue;
      const r = this.of(id);
      const known = W.knows(id);
      const warn = HIDDEN.find((w) => known[w] !== 'found' && (r.tries[w] || 0) < TRIES && (!WARNINGS[w].nearBoss || this.game.bosses?.status?.(WARNINGS[w].nearBoss) === 'defeated'));
      if (!warn) continue;
      const from = 10 + Math.floor(this.rand() * 4);
      out.push(W.errandAdd(id, warn, { from, to: from + 2, why: SEARCH_WHY[warn], search: true }));
      r.lastSearch = { warn, day, found: null };
    }
    return out;
  }

  missed(e, warn) {
    const r = this.of(e?.id);
    if (!r) return;
    r.tries[warn] = (r.tries[warn] || 0) + 1;
    r.lastSearch = { warn, day: this.today, found: false };
    safe(() => this.god.minds.think(e, { kind: 'seeker', feeling: 'wary', about: warn, quiet: true, offline: { thought: `Nothing in ${PLACE_WORDS[warn] || 'there'} today. Whatever answers at the stones, I will find out what it is.`, say: '' } }));
  }

  onFind(e, warn) {
    const r = this.of(e?.id);
    if (!r) return;
    r.lastSearch = { warn, day: this.today, found: true };
    this.weigh(e);
  }

  // What they make of it all: the warnings they found against what they saw the god do.
  verdictFor(id) {
    const Rg = this.god.regard;
    const wrongs = safe(() => Rg.knows(id), 0) || 0;
    const good = safe(() => Rg.goodOf(id), 0) || 0;
    const found = Object.values(safe(() => this.god.warnings.knows(id), {}) || {}).filter((x) => x === 'found').length;
    const trust = (this.god.faith?.peek?.(id)?.faith || 0) >= 60 || !!this.god.giftOf?.(id);
    if ((wrongs >= BAD_WRONG && found) || wrongs >= BAD_ALONE) return 'bad';
    if (!wrongs && (good >= WIN_GOOD || (good >= 1 && trust))) return 'good';
    if (found) return 'wary';
    return null;
  }

  weigh(e) {
    if (!e) return null;
    const r = this.of(e.id);
    if (!r || !this.is(e.id)) return null;
    const v = this.verdictFor(e.id);
    if (v === r.verdict) return v;
    // A mind made up stays made up, unless the god does wrong after winning them over.
    if (r.verdict === 'bad') return r.verdict;
    if (r.verdict === 'good' && v !== 'bad') return r.verdict;
    r.verdict = v;
    r.verdictDay = this.today;
    if (!v) return v;
    const F = this.god.faith;
    const nm = shortName(e);
    const W = this.god.warnings;
    const what = Object.keys(W?.knows?.(e.id) || {}).filter((w) => W.knows(e.id)[w] === 'found').map((w) => lower(WARNINGS[w].name))[0];
    if (v === 'bad') {
      safe(() => F.addFear(e, 12));
      safe(() => F.add(e, -10, 'seeker'));
      const t = what ? `I found ${what}, and I have seen what the stones do. It is what the old ones warned of.` : 'I have seen what the stones do. I do not need old writings to tell me.';
      this.god.remember?.(e.id, t, 'seeker');
      safe(() => this.god.minds.think(e, { kind: 'seeker', feeling: 'fear', about: 'verdict', offline: { thought: t, say: 'I know what it is now.' }, prompt: `You have been trying to find out what answers at the old stones in Whisperwood. ${what ? `You found ${what}: ${WARNINGS[Object.keys(W.knows(e.id))[0]]?.text || ''}. ` : ''}And you have seen it do harm: ${this.god.regard?.wrongWords?.(e.id) || 'harm to people here'}. You have made up your mind it is danger. What do you think, and what do you say aloud?` }));
      this.note(`${nm} has decided what you are: danger. ${nm} will tell those close.`, e.id);
    } else if (v === 'good') {
      safe(() => F.add(e, 10, 'seeker'));
      safe(() => F.addFear(e, -10));
      const t = what ? `I found ${what}. Old fear. What I have seen the stones do is help us.` : 'I went looking for the harm in the stones. What I found is the good they have done us.';
      this.god.remember?.(e.id, t, 'seeker');
      safe(() => this.god.minds.think(e, { kind: 'seeker', feeling: 'awe', about: 'verdict', offline: { thought: t, say: 'I was wrong to fear it.' }, prompt: `You have been trying to find out whether what answers at the old stones in Whisperwood is good or bad. ${what ? `You found ${what}, an old warning. ` : ''}But you have seen it help: ${this.kindWords(e.id)}. You have made up your mind it has been good to the village. What do you think, and what do you say aloud?` }));
      this.note(`${nm} has decided what you are: good to the village. ${nm} has stopped looking.`, e.id);
    } else if (v === 'wary') {
      const t = `${what ? `${WARNINGS[Object.keys(W.knows(e.id)).find((w) => W.knows(e.id)[w] === 'found')]?.name || 'An old warning'}.` : 'An old warning.'} Old words. I will watch what the stones do before I believe them.`;
      this.god.remember?.(e.id, t, 'seeker');
      this.note(`${nm} found an old warning about you, and is watching what you do before believing it.`, e.id, true); // the find itself was just told (warnings.js)
    }
    this.game.bus?.emit('god_seeker', { id: e.id, verdict: v });
    return v;
  }

  kindWords(id) {
    const k = (this.god.regard?.kinds || []).filter((x) => x.knows.includes(id)).slice(-3).map((x) => x.kind.replace(/_/g, ' '));
    return k.length ? k.join(', ') : 'kindness to people here';
  }

  note(text, id = null, quiet = false) {
    this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.today, id, text, kind: 'seeker' });
    if (this.god.log.length > 60) this.god.log.shift();
    if (!quiet) safe(() => this.game.ui?.toast?.(text, 'info', { god: true }));
  }

  // Each second: the day's weighing (the warnings plan the searches each morning).
  update() {
    if (!this.chosen) this.choose();
    const day = this.today;
    if (this._day === day) return;
    this._day = day;
    for (const id of this.list()) safe(() => this.weigh(this.game.entities.get(id)));
  }

  // The card's lines.
  words(id) {
    const r = this.of(id);
    if (!r || !this.is(id)) return null;
    const W = this.god.warnings;
    const found = Object.keys(W?.knows?.(id) || {}).filter((w) => W.knows(id)[w] === 'found');
    let now = 'Has not searched anywhere yet.';
    if (r.verdict === 'bad') now = 'Has made up their mind: the stones are danger. Tells those close to them.';
    else if (r.verdict === 'good') now = 'Has made up their mind: the stones have been good to them. Stopped looking.';
    else if (r.verdict === 'wary') now = `Found ${lower(WARNINGS[found[0]]?.name || 'an old warning')}; wary, and watching what you do before believing it.`;
    else if (r.lastSearch) now = r.lastSearch.found === false ? `Searched ${PLACE_WORDS[r.lastSearch.warn] || 'somewhere'} on day ${r.lastSearch.day}: found nothing.` : `Means to search ${PLACE_WORDS[r.lastSearch.warn] || 'somewhere'} (day ${r.lastSearch.day}).`;
    const head = r.verdict === 'good' || r.verdict === 'bad' ? 'Tried to find out what the stones are' : 'Trying to find out what the stones are';
    return { head, why: r.why, now, verdict: r.verdict };
  }

  serialize() {
    return { chosen: this.chosen, all: this.all };
  }

  deserialize(d) {
    this.all = {};
    this.chosen = false;
    if (!d || typeof d !== 'object') return;
    this.chosen = !!d.chosen;
    for (const [id, r] of Object.entries(d.all || {})) {
      if (typeof id !== 'string' || !r || typeof r !== 'object') continue;
      const e = this.game.entities?.get?.(id);
      if (e && isMinor(this.game, e)) continue; // never a child
      const tries = {};
      for (const [w, n] of Object.entries(r.tries || {})) if (WARNINGS[w] && Number.isFinite(n)) tries[w] = Math.max(0, Math.min(9, n));
      this.all[id] = { since: Number(r.since) || 1, why: String(r.why || SEEKER_NATURE[id] || ''), tries, verdict: ['good', 'bad', 'wary'].includes(r.verdict) ? r.verdict : null, verdictDay: Number.isFinite(r.verdictDay) ? r.verdictDay : null, lastSearch: r.lastSearch && WARNINGS[r.lastSearch.warn] ? { warn: r.lastSearch.warn, day: Number(r.lastSearch.day) || 1, found: r.lastSearch.found === true ? true : r.lastSearch.found === false ? false : null } : null };
    }
    if (Object.keys(this.all).length > MAX_SEEKERS) this.all = Object.fromEntries(Object.entries(this.all).slice(0, MAX_SEEKERS));
  }
}
