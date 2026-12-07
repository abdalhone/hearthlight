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

// Tallies (stage 2+): counts and the plan.
function tally(o, clarity) {
  const s = o.subject;
  const n = o.count;
  let seen;
  switch (o.kind) {
    case 'opener':
      seen = `It has seen you open with ${a(s)} ${times(n)}.`;
      break;
    case 'roll-side':
      seen = `It has seen you roll ${SIDE[s] || s} ${times(n)}.`;
      break;
    case 'reaction':
      seen = `It has seen that ${REACT[s] || s}: ${times(n)}.`;
      break;
    case 'spacing':
      seen = `It has seen you strike ${SPACING[s] || s} ${times(n)}.`;
      break;
    case 'mash':
      seen = `It has counted ${n} swing${n === 1 ? '' : 's'} you rushed before the last one ended.`;
      break;
    case 'guard':
      seen = `It has seen you hold back close in and wait ${times(n)}.`; // waiting or guarding: both count
      break;
    case 'next': {
      const [from, to] = String(s).split('>');
      seen = `After ${a(from)} it has seen ${a(to)} come next ${times(n)}.`;
      break;
    }
    default:
      return null;
  }
  if (clarity >= 2 && o.kind !== 'mash' && o.kind !== 'guard' && Number.isFinite(o.share)) seen = seen.replace(/\.$/, ` (${shareWords(o.share)}).`);
  const plan = o.plan ? ` ${planWords(o.plan)}` : '';
  return seen + plan;
}

function shareWords(share) {
  if (share >= 0.85) return 'nearly every time';
  if (share >= 0.6) return 'most times';
  if (share >= 0.4) return 'often';
  return 'now and then';
}

// The line for one observation at a stage, or null when it has nothing true to say about it.
export function lineFor(obs, stage, clarity = 1) {
  if (!obs || stage < 1) return null;
  return stage === 1 ? whisper(obs, clarity) : tally(obs, clarity);
}

// The facts a line rests on (tests check them against the snapshot).
export function factsOf(obs, stage) {
  return stage >= 2 ? { count: obs.count, plan: obs.plan || null } : { count: null, plan: null };
}

// Words for the moments (our own; never the series').
export const MOMENTS = Object.freeze({
  awaken: { kicker: 'Something opens behind your eyes', title: 'The Ledger', sub: 'It keeps account of what they learn of you' },
  stage: {
    2: { kicker: 'A page turns', title: 'Tallies', sub: 'It counts now, and knows their plans' },
    3: { kicker: 'The ink runs ahead', title: 'Foresight', sub: 'A breath before they act, you see it' },
    4: { kicker: 'The page grows warm', title: 'Truth-sense', sub: 'It stirs when words and heart part ways' },
  },
  first: 'You are being counted. Now you can count back.',
  stageLine: {
    2: 'The marks become numbers. The numbers become plans.',
    3: 'Where they are certain of you, you will see them move before they move.',
    4: 'It cannot tell you why. Only that something said is not something meant.',
  },
  waiting: 'A page waits to turn.',
  empty: 'No one near is learning you.',
  flicker: 'The Ledger flickers.',
});
