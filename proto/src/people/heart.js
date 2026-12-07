// A person's heart (proto/DESIGN.md §13): trust, fear and what they have decided, moved ONLY by
// the game (events and the rule-based reading of the player's words), never by Claude. Pure:
// no DOM, no game object; tests drive it directly.
//
//   const h = createHeart(CAST.hunter);
//   h.hear(reading, ctx) -> { decision, changed }   ctx: { strength, beat, askActive, ratsCleared, goblinBeaten }
//   h.deed(kind, ctx)    -> { changed, emits: [deedKind…] }
//   h.mood()             -> 'Friendly' | 'Wary' | 'Cold' | 'Hostile'   (the SHOWN word)
//   h.discord()          -> 0..1   words and heart differ (the Ledger's Truth-sense; never why)
//   h.wantsToJoin()      -> bool   (the hunter, once her trust is earned)
//   h.view()             -> what may be shown: { mood, joined, truce: bool, hostile, gone }
//
// Ceilings are enforced here, whatever is said: the bandit's trust never rises above zero; the
// hunter's trust from words alone never passes Wary; the peddler's heart never warms. Decisions
// (join, truce, attack) are the game's: a reply that claims more is not acted on (index.js).

import { MOODS } from './cast.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function moodOf(trust, { hostile = false, friendlyAt = 0.45 } = {}) {
  if (hostile) return 'Hostile';
  if (trust >= friendlyAt) return 'Friendly';
  if (trust >= -0.3) return 'Wary';
  if (trust >= -0.85) return 'Cold';
  return 'Hostile';
}

// What a promise to the hunter is about: what it names (her snare line, or the missing travellers
// and what takes them), else what she asked for; only something still undone can be promised
// (ctx.ratsCleared, ctx.goblinBeaten: the game's facts). Nothing left to do: no promise is held,
// so none can be "broken" at the reckoning.
export function promiseAbout(text, ctx = {}) {
  const t = String(text || '');
  const open = { snares: !ctx.ratsCleared, travellers: !ctx.goblinBeaten };
  const named = /\b(?:snares?|curs?|dogs?|rats?)\b/.test(t) ? 'snares' : /\b(?:travell?ers?|goblin|clearing|missing|cousin|petra)\b/.test(t) ? 'travellers' : null;
  const first = named || (ctx.askActive ? 'snares' : 'travellers');
  if (open[first]) return first;
  const other = first === 'snares' ? 'travellers' : 'snares';
  return open[other] ? other : null;
}

export function createHeart(def) {
  const role = def.id;
  const H = def.heart;
  const s = {
    deedTrust: 0,
    wordTrust: 0,
    fear: H.fear ?? 0,
    hostile: false,
    joined: false,
    truce: null, // { betray: bool, at }
    promise: null, // { about, at }
    revealed: false, // the peddler unmasked (the reckoning)
    gone: false,
    beside: 0, // foes beaten beside her (counts, capped)
    spared: 0,
    hurtBy: 0,
    lastWords: false,
  };

  const trust = () => {
    const words = Math.min(s.wordTrust, H.wordCap ?? 0);
    return clamp((H.trust ?? 0) + s.deedTrust + words, -1, H.trustCeiling ?? 1);
  };

  const heart = {
    role,
    // internal; tests read it, nothing shows it
    get trust() {
      return trust();
    },
    get fear() {
      return s.fear;
    },
    get state() {
      return s;
    },

    mood() {
      if (role === 'peddler' && !s.revealed) return H.surface || 'Friendly';
      if (role === 'bandit' && s.truce && !s.hostile) return 'Wary'; // he plays along
      return moodOf(trust(), { hostile: s.hostile, friendlyAt: H.friendlyAt });
    },

    discord() {
      if (s.gone) return 0;
      if (role === 'peddler') return s.lastWords ? 1 : s.revealed ? 0.9 : 0.8;
      if (role === 'bandit' && s.truce && s.truce.betray && !s.hostile) return 0.6;
      return 0;
    },

    wantsToJoin() {
      return role === 'hunter' && !s.joined && !s.hostile && !s.gone && trust() >= H.friendlyAt;
    },

    // What the player said, read by rules (reading.js). ctx.strength: 0 none shown, 1 some foes
    // beaten, 2 the goblin beaten. Returns the game's decision for this line (or null).
    hear(reading, ctx = {}) {
      const tags = reading?.tags || new Set();
      const before = heart.mood();
      let decision = null;
      const strength = ctx.strength || 0;
      if (role === 'hunter') {
        if (tags.has('kindness')) s.wordTrust += 0.08;
        if (tags.has('greet')) s.wordTrust += 0.02;
        if (tags.has('gift')) s.wordTrust += 0.03;
        if (tags.has('promise')) {
          s.wordTrust += 0.05;
          const about = s.promise ? null : promiseAbout(reading?.text, ctx);
          if (about) {
            s.promise = { about, at: ctx.at ?? 0 };
            decision = 'promise';
          }
        }
        if (tags.has('threat')) s.deedTrust -= 0.25;
        if (tags.has('insult')) s.deedTrust -= 0.15;
        if (tags.has('lie')) s.deedTrust -= 0.2;
        if (tags.has('join')) decision = heart.wantsToJoin() && ctx.canJoin !== false ? 'join' : s.joined ? 'joined' : 'join-no';
        // threatened and insulted until her heart turns (the card would read Hostile): she draws on
        // you, so Hostile always means she fights
        if (!s.hostile && moodOf(trust(), { friendlyAt: H.friendlyAt }) === 'Hostile') {
          s.hostile = true;
          decision = 'attack';
        }
      } else if (role === 'bandit') {
        if (tags.has('kindness')) s.wordTrust += 0.03;
        if (tags.has('threat')) {
          if (strength > 0) s.fear = clamp(s.fear + (strength >= 2 ? 0.35 : 0.22), 0, 1);
          else {
            s.fear = clamp(s.fear + 0.06, 0, 1);
            s.deedTrust -= 0.1;
          }
        }
        if (tags.has('lie')) s.fear = clamp(s.fear - 0.1, 0, 1);
        if (tags.has('insult')) s.deedTrust -= 0.15;
        if ((tags.has('truce') || tags.has('gift')) && !s.hostile) {
          if (s.truce) decision = 'truce-held';
          else if (tags.has('gift') || s.fear >= 0.35) {
            // He takes it, and means to break it unless he is truly afraid.
            s.truce = { betray: s.fear < 0.75, at: ctx.at ?? 0 };
            decision = 'truce-yes';
          } else decision = 'truce-no';
        }
        if (tags.has('join')) decision = 'join-no'; // never, whatever is said or replied
        if (!decision && tags.has('threat') && strength > 0) decision = 'threat-feared';
        if (!s.truce && !s.hostile && trust() <= -1 && s.fear < 0.5) {
          s.hostile = true;
          decision = 'attack';
        }
      } else if (role === 'peddler') {
        // His heart never moves; only what he will do does.
        if (tags.has('accuse') && ctx.noteRead) decision = 'accuse';
        if (tags.has('join')) decision = 'join-no';
      }
      return { decision, changed: heart.mood() !== before };
    },

    // Things that happened (events the game saw). Returns the deeds to report (story:deed kinds).
    deed(kind, ctx = {}) {
      const before = heart.mood();
      const emits = [];
      if (role === 'hunter') {
        if (kind === 'help') {
          s.deedTrust += 0.3;
          emits.push('help');
          if (s.promise && s.promise.about === 'snares' && !s.promise.done) {
            s.promise.done = 'kept';
            s.deedTrust += 0.2;
            emits.push('promise-kept');
          }
        } else if (kind === 'goblin-beaten') {
          s.deedTrust += 0.05;
          if (s.promise && s.promise.about === 'travellers' && !s.promise.done) {
            s.promise.done = 'kept';
            s.deedTrust += 0.2;
            emits.push('promise-kept');
          }
        } else if (kind === 'spare') {
          if (s.spared < 2) {
            s.spared++;
            s.deedTrust += 0.25;
            emits.push('spare');
          }
        } else if (kind === 'fought-beside') {
          if (s.beside < 3) {
            s.beside++;
            s.deedTrust += 0.12;
          }
        } else if (kind === 'hurt') {
          s.hurtBy++;
          s.deedTrust -= 0.4;
          if (s.joined && s.hurtBy >= 2) s.joined = false;
          if (s.hurtBy >= 2) s.hostile = true;
        } else if (kind === 'reckoning') {
          if (s.promise && !s.promise.done) {
            s.promise.done = 'broken';
            s.deedTrust -= 0.3;
            emits.push('promise-broken');
          }
        }
      } else if (role === 'bandit') {
        if (kind === 'foe-beaten-near') s.fear = clamp(s.fear + 0.12, 0, 1);
        else if (kind === 'goblin-beaten') s.fear = clamp(s.fear + 0.3, 0, 1);
        else if (kind === 'hurt') {
          s.hostile = true;
          s.truce = null;
        } else if (kind === 'spare') s.fear = clamp(s.fear + 0.05, 0, 1);
      } else if (role === 'peddler') {
        if (kind === 'revealed') s.revealed = true;
        else if (kind === 'hurt') {
          s.revealed = true;
          s.hostile = true;
        }
      }
      if (kind === 'gone') s.gone = true;
      return { changed: heart.mood() !== before, emits };
    },

    join() {
      if (!heart.wantsToJoin()) return false;
      s.joined = true;
      return true;
    },
    leave() {
      s.joined = false;
    },
    turnHostile() {
      s.hostile = true;
      if (role === 'peddler') s.revealed = true;
      s.joined = false;
    },
    // The bandit at the reckoning: break the truce, keep it out of fear, or simply attack.
    reckon() {
      if (role !== 'bandit' || s.hostile || s.gone) return 'none';
      if (s.fear >= 0.75) return 'leave';
      if (s.truce) return s.truce.betray ? 'betray' : 'leave';
      return s.fear >= 0.5 ? 'leave' : 'attack';
    },
    setLastWords() {
      s.lastWords = true;
    },
    view() {
      return { mood: heart.mood(), joined: s.joined, truce: !!s.truce, hostile: s.hostile, gone: s.gone };
    },
  };
  return heart;
}

export { MOODS };
