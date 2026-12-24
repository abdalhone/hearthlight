// How a person takes a god's gift (god game, step 1; DESIGN §43.3). By the game's rules:
// the faithful feel awe (Aveline, Wenna, Bram and Hobb pray at the Hearth), the superstitious
// fear it (Corran reads cold signs; Petra has seen eighty winters of things that take), the
// rest are startled; Lyra, a weaver, knows it is no Weave of hers and is wary and curious.
// They may tell someone near them. If Claude is reachable, one call writes what they think
// (one or two lines); without Claude, or if the call fails, their own lines below are used.
//
//   feelingOf(game, e, kind)          -> 'awe' | 'fear' | 'surprise' | 'wary' | 'loss' | 'relief'
//   offlineLine(game, e, o)           -> { feeling, say, thought }
//   react(game, e, { kind, power, share, was })  bubbles, a telling, the thought (async Claude)

import { shortName } from './names.js';
import { powerOf } from './powers.js';
import { COMPANION_ID } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { viaOf } from '../ai/brain/providers.js';

// How long a reaction waits for Claude before their own lines answer.
export const REACT_LIMIT_MS = 20000;
export const DEEP_LIMIT_MS = 60000; // fix round 4: a big moment's call (the deep model thinks longer)

export const AWE = new Set(['aveline', 'wenna', 'bram', 'hobb']);
export const FEAR = new Set(['corran', 'petra']);

const SAY = {
  awe: ['Hearth keep me… something has answered.', 'I feel it in my hands. Like a lamp lit inside.', 'Thank you. Whoever you are. Thank you.'],
  fear: ['No. No, something has got into me.', 'Cold hands on my heart… what is this?', "This isn't mine. Take it away, take it away."],
  surprise: ['What… what was that?', 'My hands are humming. Why are my hands humming?', 'Did anyone else feel that?'],
  wary: ["That's not Weave I wove. Whose is this?", "Something old just touched me. I don't like not knowing what.", 'This has a shape I have never drawn.'],
  loss: ['It’s gone. Just like that.', 'Cold again. Was it ever real?', 'Wait, no, come back…'],
  relief: ['It’s gone. Good. Good.', 'Hearth be thanked, it let me go.'],
  less: ['It’s… less. Fading.', 'Something is draining out of me.'],
  more: ['More of it. It burns bright now.', 'It keeps growing!'],
};

const THINK = {
  awe: 'Something answered a prayer I never said aloud. I should tell Aveline… or should I keep it?',
  fear: 'Something has put its hand on me. Things that give always want something back.',
  surprise: "Something gave me a power. I don't know who, or why, or what it wants.",
  wary: 'An old power, older than the Weave I know. It chose me. I want to know why before I trust it.',
  loss: 'It was taken away as quickly as it came. Did I do something wrong?',
  relief: 'It let me go. I hope it never comes back.',
};

const TELL = {
  awe: ['{name}… something touched me. A blessing, I think.', 'You will not believe me, {name}, but I have been given something.'],
  fear: ['{name}, something has got into me. Stay close.', "{name}, don't let me out of your sight tonight."],
  surprise: ['{name}! Look at my hands. Something happened to me.', '{name}, you felt that? No? Only me, then.'],
  wary: ['{name}, if anything strange happens to you, come to me first.'],
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function first(e) {
  return shortName(e);
}

export function feelingOf(game, e, kind = 'give') {
  const id = e?.id;
  const taking = kind === 'take_all';
  if (taking) return FEAR.has(id) ? 'relief' : 'loss';
  if (AWE.has(id)) return 'awe';
  if (FEAR.has(id)) return 'fear';
  return 'surprise';
}

export function offlineLine(game, e, o = {}) {
  const feeling = feelingOf(game, e, o.kind);
  let say;
  if (o.kind === 'take_part' || o.kind === 'shrink') say = pick(SAY.less);
  else if (o.kind === 'grow') say = pick(SAY.more);
  else say = pick(SAY[feeling] || SAY.surprise);
  return { feeling, say, thought: THINK[feeling] || THINK.surprise };
}

// Someone near who hears about it (an awake adult within ~9 tiles), or null.
function confidant(game, e) {
  const list = game.entities?.all?.() || [];
  let best = null;
  let bd = 140 * 140;
  for (const a of list) {
    if (a === e || a.type !== 'actor' || a.species || a.removed || a.dead || a.presence || a.state === 'sleep') continue;
    if (!(a.profile || a.id === COMPANION_ID) || isMinor(game, a)) continue;
    const d2 = (a.x - e.x) ** 2 + (a.y - e.y) ** 2;
    if (d2 < bd) {
      bd = d2;
      best = a;
    }
  }
  return best;
}

function sayOver(game, e, text, kind = 'say') {
  if (!text) return;
  try {
    if (typeof e.say === 'function') e.say(text, { kind });
    else if (typeof e.behavior?.say === 'function') e.behavior.say(text, { force: true, kind });
  } catch {
    /* a bubble is cosmetic */
  }
}

// The Claude call: one short JSON answer, or null.
export async function claudeThought(game, e, o) {
  const provider = game.brain?.providers?.current?.();
  if (!provider) return null;
  const p = powerOf(o.power);
  const what =
    o.kind === 'take_all' ? `the ${p?.name || 'power'} it gave you has just been taken away, all of it`
    : o.kind === 'take_part' || o.kind === 'shrink' ? `part of the ${p?.name || 'power'} it gave you has just been taken back (from ${o.was}% to ${o.share}%)`
    : o.kind === 'grow' ? `the ${p?.name || 'power'} in you has just grown (from ${o.was}% to ${o.share}%)`
    : `you have just been given a power you did not ask for: ${p?.name || 'a power'} (${p?.blurb || ''}), a ${o.share}% share of it`;
  const who = e.id === COMPANION_ID ? 'Lyra, a young Weave-woman of Hearthvale who lives her own life' : `${e.name}, a villager of Hearthvale${e.profile?.role ? ` (${e.profile.role})` : ''}`;
  const rules = 'You write the inner voice of a person in the world of Halcyre (a pixel-art village game). Answer only with JSON. Plain words, no stage directions, never more than two short sentences each.';
  const task = `You are ${who}. Something unseen and old (you do not know what; you have never met it) has touched you: ${what}. Feeling by your nature: ${feelingOf(game, e, o.kind)}. Write what you think to yourself, and the few words you say aloud.`;
  const schema = { type: 'object', properties: { thought: { type: 'string' }, say: { type: 'string' } }, required: ['thought', 'say'], additionalProperties: false };
  try {
    const call = provider.complete({ rules, task, schema, tier: 'quick' });
    const raw = await Promise.race([call, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), REACT_LIMIT_MS))]);
    const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const thought = String(r?.thought || '').trim().slice(0, 240);
    const say = String(r?.say || '').trim().slice(0, 140);
    if (!thought && !say) return null;
    const v = viaOf(raw);
    return { thought, say, via: v.via, fell: v.fell };
  } catch {
    return null;
  }
}

export function react(game, e, o = {}) {
  const off = offlineLine(game, e, o);
  const rec = { id: e.id, feeling: off.feeling, thought: off.thought, say: off.say, by: 'offline', kind: o.kind, t: game.clock?.t ?? 0 };
  game.god?.thoughts?.set(e.id, rec);
  // The body answers at once: a start, a glow, a word.
  try {
    game.bubbles?.icon?.(e, off.feeling === 'fear' ? 'sweat' : '!');
  } catch {
    /* cosmetic */
  }
  const provider = game.brain?.providers?.current?.();
  if (!provider) sayOver(game, e, off.say, off.feeling === 'fear' ? 'shout' : 'say');
  // Someone near may hear of it (a new gift only).
  if (o.kind === 'give' || o.kind === 'change') {
    const c = confidant(game, e);
    const lines = TELL[off.feeling];
    if (c && lines) {
      rec.told = c.id;
      setTimeout(() => {
        if (e.removed || e.dead) return;
        sayOver(game, e, pick(lines).replace('{name}', first(c)));
        game.bus?.emit('god_told', { id: e.id, to: c.id });
      }, 2600);
    }
  }
  game.bus?.emit('god_reaction', { ...rec });
  if (!provider) return Promise.resolve(rec);
  rec.pending = true;
  return claudeThought(game, e, o).then((r) => {
    rec.pending = false;
    if (r) {
      rec.thought = r.thought || rec.thought;
      rec.say = r.say || rec.say;
      rec.by = 'claude';
      rec.via = r.via || null;
      rec.fell = r.fell || null;
    }
    sayOver(game, e, rec.say, rec.feeling === 'fear' ? 'shout' : 'say');
    game.bus?.emit('god_reaction', { ...rec });
    return rec;
  });
}
