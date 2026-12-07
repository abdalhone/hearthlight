// The Claude brief for one line of talk (proto/DESIGN.md §13). Pure. The person's own brief,
// their hidden truth (the peddler's), where they stand now in words, what the GAME decided this
// moment, and the last few lines. This text goes only into the request; nothing here reaches
// the DOM, an event or the entity.

const DECIDED = {
  hunter: {
    join: 'The game decided: you agree, now, to walk with the player and fight beside them. Say so in your own short way.',
    joined: 'You are already walking with the player.',
    'join-no': 'The game decided: you do NOT go with them, not yet. Deeds would change your mind, not words.',
    promise: 'The player just gave their word. Take note of it; you will judge them by what they do.',
    attack: 'The game decided: you have had enough of their threats. You draw on them now. A few hard words, no more.',
  },
  bandit: {
    'truce-yes': 'The game decided: you accept a truce now. Say yes, lazily.',
    'truce-yes-betray': 'The game decided: you accept a truce now, and you mean to break it when it suits you. Say yes, smoothly; give nothing away.',
    'truce-no': 'The game decided: you refuse a truce. They offered neither coin nor a reason to fear them.',
    'truce-held': 'A truce already stands between you.',
    'join-no': 'The game decided: you never join them. You may pretend to agree, mockingly; it changes nothing.',
    'threat-feared': 'They have shown real strength. Their threat makes you careful; back down a little, without grovelling.',
    attack: 'The game decided: you have had enough. You attack them now. A few hard words, no more.',
  },
  peddler: {
    accuse: 'They are accusing you with the sealed note. Deny it smoothly, never admit anything.',
    'join-no': 'You will not go into the forest with them. Excuse yourself warmly.',
    'last-words': 'These are your last words to them before you slip away or strike. Say something that sounds warm and is not.',
  },
};

function stanceWords(role, view, inner, facts) {
  const out = [`How you seem to them now: ${view.mood}.`];
  if (role === 'hunter') {
    if (view.joined) out.push('You walk with the player now; you have seen enough of them to trust them.');
    else if (view.mood === 'Friendly') out.push('What they have done has earned a little of your trust.');
    else out.push('You do not trust them yet.');
    if (inner.promise && !inner.promise.done) out.push('They gave you their word about something; you are waiting to see.');
    if (inner.promise?.done === 'kept') out.push('They kept their word to you.');
    if (inner.promise?.done === 'broken') out.push('They broke their word to you.');
  } else if (role === 'bandit') {
    out.push(inner.fear >= 0.75 ? 'You are afraid of them now, though you hide it.' : inner.fear >= 0.35 ? 'They worry you a little.' : 'You are not afraid of them.');
    if (view.truce) out.push(inner.truce?.betray ? 'There is a truce between you, which you mean to break.' : 'There is a truce between you, which fear makes you keep.');
  } else if (role === 'peddler') {
    if (facts.noteRead) out.push('The player has found a note sealed with your mark. You must not let it show that this matters.');
  }
  return out.join(' ');
}

function factWords(facts, beat) {
  const f = [];
  f.push(`The chapter now: ${{ title: 'the very start', edge: 'dusk at the village edge, before the forest', path: 'the player has set off up the forest path', clearing: 'the player is in the forest clearing', hook: 'the player has found something in the clearing', reckoning: 'the player is back at the village edge after the forest', end: 'the end of the evening' }[beat] || beat}.`);
  if (facts.ratsCleared) f.push('The player cleared the bramble curs from the snare line.');
  if (facts.goblinBeaten) f.push('The player beat the goblin in the clearing.');
  else if (facts.goblinSeen) f.push('The player has fought something in the clearing.');
  if (facts.noteRead) f.push('The player carries a wax-sealed note found on the goblin, sealed with a coin pierced by a thorn.');
  return f.join(' ');
}

export function buildRequest({ def, view, inner, decision, facts = {}, beat = 'edge', history = [], said, rules }) {
  const role = def.id;
  let key = decision;
  if (role === 'bandit' && decision === 'truce-yes' && inner.truce?.betray) key = 'truce-yes-betray';
  const decided = (key && DECIDED[role]?.[key]) || 'Nothing changes this moment because of these words; just answer them.';
  const lines = [
    `You are ${def.name}.`,
    ...def.brief,
    ...(def.secret || []),
    stanceWords(role, view, inner, facts),
    factWords(facts, beat),
    decided,
    history.length ? `The last lines between you:\n${history.map((h) => `${h.who === 'you' ? 'Player' : def.short}: ${h.text}`).join('\n')}` : 'This is the start of your talk.',
    `The player says: "${String(said).slice(0, 300)}"`,
    `Answer as ${def.short}, in JSON: {"say": "..."}.`,
  ];
  return { rules, task: lines.join('\n') };
}
