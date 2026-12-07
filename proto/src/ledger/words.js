// The Ledger's words (proto/DESIGN.md §10.2). Every line is built from ONE observation of a
// foe's opponent model, read from game.ai.snapshot() at the moment it is written: a count in a
// line is that observation's `count`, a plan in a line is its `plan`. Clarity decides how much it
// says (naming a side, a count, a share), never what is true. Our own words; never the series'.

const TOKEN = {
  light: 'a light swing',
  heavy: 'a heavy blow',
  'roll-left': 'a roll to the left',
  'roll-right': 'a roll to the right',
  'roll-back': 'a roll back',
  'roll-forward': 'a roll forward',
  guard: 'your guard',
  wait: 'waiting',
};
const SIDE = { left: 'to the left', right: 'to the right', back: 'backward', forward: 'forward' };
const REACT = {
  roll: 'you roll when it winds up',
  guard: 'you raise your guard when it winds up',
  trade: 'you swing back when it winds up',
  none: 'you stand still when it winds up',
};
const SPACING = { close: 'close in', mid: 'at arm’s length', far: 'from far off' };

// What it will do, in words, for each PLAN code FIGHT publishes (DESIGN §7.2).
export const PLAN_WORDS = Object.freeze({
  'sidestep-first-swing': 'It will sidestep your first swing.',
  'punish-heavy-windup': 'It will strike while your heavy blow winds up.',
  'sidestep-second-swing': 'It will step aside from your second swing.',
  'stab-recovery': 'It will stab into the moment after a rushed swing.',
  'lunge-impatient': 'It grows impatient: it will lunge, and leave itself open.',
  'circle-to-roll-side': 'It will lunge where your roll ends.',
  'dirt-on-guard': 'It will throw dirt when you hide behind your guard.',
  'keep-distance': 'It will keep out of your reach.',
  'close-in': 'It will crowd you.',
  'feint-bait': 'It will feint to draw out your answer.',
  // the counters its predictions drive (FIGHT, round 2)
  'slip-the-beat': 'It has caught your rhythm: it will slip the swing that comes next and cut in after it.',
  'wait-out-flurry': 'It will let your rushed swings pass, and strike the stumble after each.',
  'outstep-heavy': 'It will step out of your heavy blow’s reach and strike while you recover.',
  'meet-the-roll': 'It will be waiting where your roll ends.',
  'flank-guard': 'It will come at you from the side your guard leaves open.',
});
export const planWords = (plan) => PLAN_WORDS[plan] || (plan ? 'It has a plan for that.' : '');

// The same plans told of a foe that no longer fights you (beaten, or gone): what it meant to do.
export const PLAN_WORDS_PAST = Object.freeze({
  'sidestep-first-swing': 'It meant to sidestep your first swing.',
  'punish-heavy-windup': 'It meant to strike while your heavy blow wound up.',
  'sidestep-second-swing': 'It meant to step aside from your second swing.',
  'stab-recovery': 'It meant to stab into the moment after a rushed swing.',
  'lunge-impatient': 'It grew impatient: it meant to lunge, and leave itself open.',
  'circle-to-roll-side': 'It meant to lunge where your roll ended.',
  'dirt-on-guard': 'It meant to throw dirt when you hid behind your guard.',
  'keep-distance': 'It meant to keep out of your reach.',
  'close-in': 'It meant to crowd you.',
  'feint-bait': 'It meant to feint to draw out your answer.',
  'slip-the-beat': 'It had caught your rhythm: it meant to slip the swing that came next and cut in after it.',
  'wait-out-flurry': 'It meant to let your rushed swings pass, and strike the stumble after each.',
  'outstep-heavy': 'It meant to step out of your heavy blow’s reach and strike while you recovered.',
  'meet-the-roll': 'It meant to be waiting where your roll ended.',
  'flank-guard': 'It meant to come at you from the side your guard left open.',
});
export const planWordsPast = (plan) => PLAN_WORDS_PAST[plan] || (plan ? 'It had a plan for that.' : '');

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const a = (k) => (k === 'roll-left' || k === 'roll-right' || k === 'roll-back' || k === 'roll-forward' ? TOKEN[k] : TOKEN[k] || k);

// Whispers (stage 1): vague, still true. clarity >= 2 names the subject a little more.
function whisper(o, clarity) {
  const s = o.subject;
  switch (o.kind) {
    case 'opener':
      if (s === 'light') return 'It is watching your first swing.';
      if (s === 'heavy') return 'It is watching the heavy blow you open with.';
      if (s === 'guard') return 'It is watching you raise your guard first.';
      return clarity >= 2 ? `It is watching how you open: ${a(s)}.` : 'It is watching how you begin.';
    case 'roll-side':
      return clarity >= 2 ? `It is watching you roll ${SIDE[s] || s}.` : 'It is watching which way you roll.';
    case 'reaction':
      return clarity >= 2 ? `It is learning what you do when it winds up: ${REACT[s] ? REACT[s].replace(/^you /, '').replace(' when it winds up', '') : s}.` : 'It is learning what you do when it winds up.';
    case 'spacing':
      return 'It is measuring the distance you like.';
    case 'mash':
      return 'It hears your swings come too fast.';
    case 'guard':
      return 'It is learning your patience.';
    case 'next': {
      const [from] = String(s).split('>');
      return `It listens for what follows ${a(from)}.`;
    }
    default:
      return null;
  }
}

// Whispers for a foe that no longer fights you (beaten, or gone): what it watched while it did.
// The same observations, told in the past: still only what its model really holds.
function whisperPast(o, clarity) {
  const s = o.subject;
  switch (o.kind) {
    case 'opener':
      if (s === 'light') return 'It watched your first swing.';
      if (s === 'heavy') return 'It watched the heavy blow you opened with.';
      if (s === 'guard') return 'It watched you raise your guard first.';
      return clarity >= 2 ? `It watched how you opened: ${a(s)}.` : 'It watched how you began.';
    case 'roll-side':
      return clarity >= 2 ? `It watched you roll ${SIDE[s] || s}.` : 'It watched which way you rolled.';
    case 'reaction':
      return clarity >= 2 ? `It learned what you did when it wound up: ${REACT_PAST[s] || s}.` : 'It learned what you did when it wound up.';
    case 'spacing':
      return 'It measured the distance you liked.';
    case 'mash':
      return 'It heard your swings come too fast.';
    case 'guard':
      return 'It learned your patience.';
    case 'next': {
      const [from] = String(s).split('>');
      return `It listened for what followed ${a(from)}.`;
    }
    default:
      return null;
  }
}
const REACT_PAST = { roll: 'you rolled', guard: 'you raised your guard', trade: 'you swung back', none: 'you stood still' };

// Tallies (stage 2+): counts and the plan. `past`: the foe no longer fights you: what it saw, and
// what it meant to do (the same count, the same plan).
function tally(o, clarity, past = false) {
  const s = o.subject;
  const n = o.count;
  const saw = past ? 'saw' : 'has seen';
  let seen;
  switch (o.kind) {
    case 'opener':
      seen = past ? `It saw you open with ${a(s)} ${times(n)}.` : `It has seen you open with ${a(s)} ${times(n)}.`;
      break;
    case 'roll-side':
      seen = `It ${saw} you roll ${SIDE[s] || s} ${times(n)}.`;
      break;
    case 'reaction':
      seen = past ? `It saw that ${REACT_PAST[s] ? `${REACT_PAST[s]} when it wound up` : s}: ${times(n)}.` : `It has seen that ${REACT[s] || s}: ${times(n)}.`;
      break;
    case 'spacing':
      seen = `It ${saw} you strike ${SPACING[s] || s} ${times(n)}.`;
      break;
    case 'mash':
      seen = `It ${past ? 'counted' : 'has counted'} ${n} swing${n === 1 ? '' : 's'} you rushed before the last one ended.`;
      break;
    case 'guard':
      seen = `It ${saw} you hold back close in and wait ${times(n)}.`; // waiting or guarding: both count
      break;
    case 'next': {
      const [from, to] = String(s).split('>');
      seen = `After ${a(from)} it ${saw} ${a(to)} come next ${times(n)}.`;
      break;
    }
    default:
      return null;
  }
  if (clarity >= 2 && o.kind !== 'mash' && o.kind !== 'guard' && Number.isFinite(o.share)) seen = seen.replace(/\.$/, ` (${shareWords(o.share)}).`);
  const plan = o.plan ? ` ${past ? planWordsPast(o.plan) : planWords(o.plan)}` : '';
  return seen + plan;
}

function shareWords(share) {
  if (share >= 0.85) return 'nearly every time';
  if (share >= 0.6) return 'most times';
  if (share >= 0.4) return 'often';
  return 'now and then';
}

// The line for one observation at a stage, or null when it has nothing true to say about it.
// `past`: the foe no longer fights you (its snapshot says it is not alive): Whispers tell what it
// watched rather than what it is watching; Tallies what it saw and meant to do.
export function lineFor(obs, stage, clarity = 1, { past = false } = {}) {
  if (!obs || stage < 1) return null;
  if (stage === 1) return past ? whisperPast(obs, clarity) : whisper(obs, clarity);
  return tally(obs, clarity, past);
}

// The facts a line rests on (tests check them against the snapshot).
export function factsOf(obs, stage) {
  return stage >= 2 ? { count: obs.count, plan: obs.plan || null } : { count: null, plan: null };
}

// Words for the moments (our own; never the series').
export const MOMENTS = Object.freeze({
  awaken: { kicker: 'Something opens behind your eyes', title: 'The Ledger', sub: 'It keeps account of what they learn of you' },
  // the fight ended before it could wake: it wakes in the quiet after, with what it watched
  awakenLate: { kicker: 'In the quiet, something opens behind your eyes', title: 'The Ledger', sub: 'It kept account while you fought' },
  stage: {
    2: { kicker: 'A page turns', title: 'Tallies', sub: 'It counts now, and knows their plans' },
    3: { kicker: 'The ink runs ahead', title: 'Foresight', sub: 'A breath before they act, you see it' },
    4: { kicker: 'The page grows warm', title: 'Truth-sense', sub: 'It stirs when words and heart part ways' },
  },
  first: 'You are being counted. Now you can count back.',
  firstLate: 'You were counted while you fought. Now you can count back.',
  stageLine: {
    2: 'The marks become numbers. The numbers become plans.',
    3: 'Where they are certain of you, you will see them move before they move.',
    4: 'It cannot tell you why. Only that something said is not something meant.',
  },
  waiting: 'A page waits to turn.',
  empty: 'No one near is learning you.',
  flicker: 'The Ledger flickers.',
});
