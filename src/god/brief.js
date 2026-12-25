// What a mind is told before it speaks for someone (god game; DESIGN §59.7; the author: "stupid text
// with no knowledge of the character or the power that it possesses or the place that it's at …
// it does not even understand that it's in front of a tomb, a temple"). Every prompt that speaks for a
// person in the god game is built from these, so none of them speaks from nothing.
//
//   whoIs(god, e)      name, age, work, family, nature, what they need, want and fear for
//   whereIs(god, e)    the place, and what the old stones are when they stand there
//   theVoice(god, e)   what the voice is to them, what it can do, what it has done that they know of
//   saidSoFar(god, id, n)   the talk between them and the voice, oldest first
//   personBrief(god, e)     the first three and what is on their mind, as one block

import { shortName } from './names.js';
import { bondsOf, kinIds } from './kin.js';
import { backstoryOf } from './backstories.js';
import { powerOf } from './powers.js';
import { COMPANION_ID } from '../core/constants.js';
import { atStones } from './stones.js';

function safe(fn, d = null) {
  try {
    const v = fn();
    return v === undefined ? d : v;
  } catch {
    return d;
  }
}
const ent = (god, id) => god.game.entities?.get?.(id) || null;
const nameOf = (god, id) => {
  const e = ent(god, id);
  return e ? shortName(e) : String(id);
};
const list = (a) => a.join(', ').replace(/, ([^,]*)$/, ' and $1');

export function whoIs(god, e) {
  if (!e) return '';
  const p = e.profile || {};
  const age = safe(() => god.game.calendar?.ageOf?.(e.id)) ?? p.age;
  const role = p.role || (e.id === COMPANION_ID ? 'a weaver of light, Maren Ashgrove\'s pupil, who lives her own life and trusts slowly' : 'villager');
  const S = safe(() => backstoryOf(e.id));
  const kin = [...(safe(() => kinIds(god, e.id), new Set()) || [])].map((id) => ent(god, id)).filter((x) => x && !x.dead).slice(0, 5).map(shortName);
  const near = (safe(() => bondsOf(god, e.id, 5), []) || []).filter((b) => b.kind !== 'kin').slice(0, 3).map((b) => `${nameOf(god, b.id)} (${b.label || b.kind})`);
  return [
    `You are ${e.name}${age ? `, ${Math.floor(age)} years old` : ''}, ${role} in Hearthvale, a small village in a valley with a forest, a lake and wolves about it.`,
    S?.line || p.bio || '',
    p.traits?.length ? `By nature you are ${p.traits.slice(0, 5).join(', ')}.` : '',
    S ? `You need: ${S.need} You want: ${S.want} Good in you: ${S.good} Bad in you: ${S.bad}` : '',
    kin.length ? `Your family: ${list(kin)}.` : 'You have no family left here.',
    near.length ? `Others who matter to you: ${list(near)}.` : '',
  ].filter(Boolean).join(' ');
}

export function whereIs(god, e) {
  const c = god.game.clock;
  const when = c ? `Day ${c.day}, ${c.hour < 5 || c.hour >= 21 ? 'night' : c.hour < 11 ? 'morning' : c.hour < 14 ? 'midday' : c.hour < 18 ? 'afternoon' : 'evening'}.` : '';
  if (e && atStones(god.game, e)) {
    const how = god.shrine?.broken ? 'The village broke and burned them; soot and split stone.' : 'Moss a thousand years thick, and quiet, even when the wood is full of wolves.';
    return `You stand at the old stones: the ruined temple in the deep Whisperwood, north of the village. Five broken standing stones round a cracked altar slab. ${how} Something very old lies under the slab, and it is what is speaking to you now. ${when}`;
  }
  const at = e ? safe(() => god.game.locations?.at?.(e.x, e.y)?.name, '') : '';
  return `${at ? `You are at ${at}, in Hearthvale` : 'You are in Hearthvale'}, away from the old stones in Whisperwood. ${when}`;
}

const KIND_WORDS = {
  mend: (w) => `healed ${w || 'someone'}`,
  fields: () => 'blessed the fields',
  well: () => 'sweetened the well',
  raid: (w) => `helped save ${w || 'the village'} from the raiders`,
};

// What the voice is, and what this one person has seen or heard of it (never what they do not know).
export function theVoice(god, e = null) {
  const id = e?.id;
  const out = ['The voice belongs to an old, nameless power under those stones. It has no body and no hands. It sees the valley from above, and it speaks only at the stones and in dreams.'];
  const gifts = e ? safe(() => god.giftsOf(e), []) || [] : [];
  if (gifts.length) out.push(`It has put its power in you: ${list(gifts.map((g) => `${powerOf(g.power)?.name?.toLowerCase() || g.power} (${g.share >= 100 ? 'the whole of its strength' : g.share >= 50 ? 'a great part of its strength' : g.share >= 25 ? 'a good part of its strength' : 'only a spark'})`))}. You can use it whenever you need to.`);
  else if (e) out.push('It has given you no power.');
  const others = (safe(() => god.people(), []) || []).filter((p) => p !== e && !p.dead && god.giftOf?.(p)).slice(0, 5);
  if (others.length) out.push(`People it has given power to: ${list(others.map((p) => `${shortName(p)} (${list(god.giftsOf(p).map((g) => powerOf(g.power)?.name?.toLowerCase() || g.power))})`))}.`);
  const R = god.regard;
  const good = [...new Set((R?.kinds || []).filter((k) => !id || k.knows.includes(id)).slice(-5).map((k) => KIND_WORDS[k.kind]?.(k.about === id ? 'you' : k.about ? nameOf(god, k.about) : '') || null).filter(Boolean))];
  if (good.length) out.push(`Good you know it did: it ${list(good)}.`);
  const bad = id ? safe(() => R?.wrongWords?.(id)) : null;
  if (bad) out.push(`Harm you know it did: ${bad}.`);
  const beaten = Object.keys(god.great?.zones || {}).filter((b) => safe(() => god.game.bosses?.isDefeated?.(b), false)).length;
  if (beaten) out.push(`Its people have beaten ${beaten} of the great beasts of the valley.`);
  const f = id ? safe(() => god.faith?.peek?.(id)) : null;
  if (f) out.push(`${f.stance === 'follower' ? 'You follow it' : f.stance === 'refused' ? 'You have turned your back on it' : f.stance === 'believer' ? 'You believe in it, but have not chosen to follow it' : 'You are not sure of it yet'}: your faith is ${Math.round(f.faith)} of 100${f.fear >= 15 ? `, and you fear it (${Math.round(f.fear)} of 100)` : ''}.`);
  if (safe(() => god.servant?.is?.(id), false)) out.push('You are its bound servant: you hear it wherever you are and you obey it.');
  return out.join(' ');
}

export function saidSoFar(god, id, n = 12) {
  return (god.talks || []).filter((t) => t.id === id && t.text).slice(-n).map((t) => `${t.from === 'god' ? 'Voice' : 'You'}: ${t.text}`).join('\n');
}

export function personBrief(god, e) {
  if (!e || !god) return '';
  const mind = safe(() => god.memoryOf(e.id, 4), []) || [];
  const doing = e.r?.entry?.doing;
  return [whoIs(god, e), whereIs(god, e), theVoice(god, e), doing ? `You are now: ${doing}.` : '', mind.length ? `On your mind lately: ${mind.join(' ')}` : ''].filter(Boolean).join('\n');
}
