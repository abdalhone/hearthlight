// The judge of typed answers, with no AI: is an answer true, vague or wrong against the one fact that was asked?
// Fair both ways: a right word is never punished for spelling, order, extra talk or an "I think"; a wrong one is only
// called wrong when it says something definite that is not so. Everything else is vague.
import { SIB, SIB_NEWS, TOWNS, JOBS, ALLERGIES, FEARS, HOBBIES, DRINKS, RELATIONS, EVENTS, MONTHS, PETS, PET_KINDS, CHORES } from './facts.js';

const L = (s) => s.split(' ');
export function normal(text) {
  return String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/ß/g, 'ss')
    .replace(/[’‘`]/g, "'").replace(/\bcan't\b|\bcannot\b/g, 'cant').replace(/n't\b/g, 'nt').replace(/'(s|m|re|ve|ll|d)\b/g, ' $1').replace(/'/g, '');
}
// Tokens, with a "." token where a clause ends (a "no" must not reach over it).
export const tokens = (text) => normal(text).replace(/[.!?;:,\n]+/g, ' . ').replace(/[^a-z0-9. ]+/g, ' ').split(/\s+/).filter(Boolean);

const IRREG = { knives: 'knife', broke: 'break', broken: 'break', drove: 'drive', driven: 'drive', taught: 'teach', sang: 'sing', sung: 'sing', burnt: 'burn', slept: 'sleep', asleep: 'sleep', hung: 'hang', swept: 'sweep', wrote: 'write', written: 'write', wed: 'wedding', lost: 'lose', bought: 'buy', dancing: 'dance', tidied: 'tidy', loan: 'loan', loaned: 'loan', dogs: 'dog', married: 'marry', marriage: 'marry', marries: 'marry', marrying: 'marry' };
const stems = new Map();
export function stem(w) {
  let s = stems.get(w);
  if (s === undefined) stems.set(w, (s = stem0(w)));
  return s;
}
function stem0(w) {
  if (IRREG[w]) return IRREG[w];
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3).replace(/([^aeiouls])\1$/, '$1').replace(/e$/, '');
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2).replace(/([^aeiouls])\1$/, '$1');
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -1).replace(/e$/, '');
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1).replace(/e$/, '');
  if (w.length > 4 && w.endsWith('e')) return w.slice(0, -1);
  return w;
}
export function near(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let pp = null;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1);
    }
    pp = prev;
    prev = cur;
  }
  return prev[b.length] <= most;
}
// Common short words that a slip of one letter must not turn into an answer.
const PLAIN = new Set(L('the a an and or but i me my you your he she it we they him her his its of to in on at by for from with is am are was were be been do does did done have has had s m re ve ll d not no nor never nt dont doesnt didnt isnt wasnt arent werent wont cant couldnt wouldnt shouldnt havent hasnt hadnt so as if then than that this these those there here what when where who why how which very really just only about all any some more most much many too also still again now well ok okay yes yeah yep sure of course think guess know remember forget forgot like love hate want need get got go going went come came say said tell told see saw look looks good bad fine great nice old new last first long time day days night year years today yesterday tomorrow morning evening every always sometimes maybe perhaps probably thing things one two three name named call called calls thanks thank please sorry oh ah hm hmm mm er um hey hi hello dear friend home house room door kitchen people man woman boy girl someone somebody something anything nothing everything ever before after since because though little bit big small kind sort same other another own back up down out off over under into around ask asking asked question matter mean means anyway happy sad tired busy better best worse doing been being makes make made let lets lot lots hope feel feeling talk talking speak spoke week month sister brother sibling family mother father mum dad cat dog pet animal parrot rabbit tortoise eat eating food drink drinking work worked working job afraid scared fear birthday born party live lived living grew grow place town city country village put take took give gave work keep kept used use must should would could can will shall may might live miss missed die died dead passed away left leave close near far actually honestly obviously naturally exactly right wrong true false secret private personal business mind careful strange funny interesting quite rather pretty almost already yet soon later ago once twice usual usually normal course hey listen wait stop enough stuff whatever everyone everybody nobody both each few less such without until while during between through against toward across along behind beside weather suddenly also poor lovely sweet beautiful wonderful terrible awful horrible crazy silly stupid idea clue honest doubt spring summer autumn winter fall early late half middle end start beginning beloved dearest'));

function wordHit(word, tok) {
  if (word === tok) return true;
  const a = stem(word);
  const b = stem(tok);
  if (a === b) return true;
  // a word this game knows is itself, never a slip for another one (bread, break)
  if (PLAIN.has(tok) || KNOWN.has(b) || /^\d+$/.test(word) || /^\d+$/.test(tok)) return false;
  if (a.length >= 8) return near(a, b, 2);
  if (a.length >= 5) return near(a, b, 1);
  return a.length === 4 && b.length >= 4 && a[0] === b[0] && b.length <= 5 && near(a, b, 1) && b.length !== a.length; // "olivee"
}
const NEG = new Set(L('no not never nor nt dont doesnt didnt isnt wasnt arent werent wont cant couldnt wouldnt havent hasnt hadnt without neither'));
// Where a phrase is in the answer: null, or { at, neg }.
const phrases = new Map();
export function find(phrase, toks) {
  let ws = phrases.get(phrase);
  if (!ws) phrases.set(phrase, (ws = tokens(phrase).filter((w) => w !== '.')));
  const used = [];
  for (const w of ws) {
    let i = toks.findIndex((t, k) => t !== '.' && !used.includes(k) && wordHit(w, t));
    // two words typed as one, or one as two ("motor bike")
    if (i < 0 && w.length > 6) i = toks.findIndex((t, k) => toks[k + 1] && wordHit(w, t + toks[k + 1]) && t.length > 1);
    if (i < 0) return null;
    used.push(i);
  }
  const at = Math.min(...used);
  // a "no" shortly before any of the words, in the same clause
  const neg = used.some((u) => {
    for (let k = u - 1, n = 0; k >= 0 && n < 4 && toks[k] !== '.'; k--, n++) {
      if (['but', 'its', 'it', 'because'].includes(toks[k]) && n > 0) return false;
      if (NEG.has(toks[k]) && !ws.includes(toks[k]) && !(toks[k] === 'not' && toks[k + 1] === 'only')) return true;
    }
    return false;
  });
  return { at, neg };
}
const findAny = (phrases, toks) => {
  let neg = null;
  for (const p of phrases || []) {
    const f = find(p, toks);
    if (f && !f.neg) return f;
    neg ||= f;
  }
  return neg;
};

// Definite things a person could say for each kind of question, beyond the values this game deals.
const MORE = {
  town: L('london paris berlin madrid lisbon porto rome milan naples vienna prague warsaw budapest athens istanbul cairo oslo bergen stockholm copenhagen helsinki dublin edinburgh glasgow manchester liverpool amsterdam rotterdam utrecht brussels antwerp hamburg munich cologne zurich geneva moscow kiev bucharest sofia belgrade zagreb york chicago boston texas california sydney melbourne tokyo delhi mumbai karachi lagos nairobi morocco casablanca algeria egypt lebanon beirut syria damascus jordan amman iraq iran turkey greece portugal france germany england scotland ireland wales poland russia ukraine romania hungary sweden denmark finland iceland holland netherlands belgium switzerland america usa canada mexico brazil argentina china japan india pakistan australia island farm farmland forest prairie lake river'),
  job: L('dentist doctor surgeon lawyer engineer accountant plumber electrician carpenter farmer soldier officer policeman police pilot sailor fisherman waiter waitress barman bartender baker butcher tailor hairdresser barber actor actress singer musician painter artist writer journalist programmer developer scientist banker cashier clerk secretary manager salesman shopkeeper librarian gardener builder mechanic taxi truck miner priest judge architect photographer vet pharmacist cleaner janitor guard firefighter fireman professor student model dancer boxer athlete coach translator detective spy shop office factory restaurant army navy law bank airline farm garage').concat(['call centre']),
  allergy: L('bread wheat gluten soy shellfish shrimp prawn crab lobster mussels oyster meat pork beef chicken lamb tomato onion mushroom pepper banana apple kiwi peach orange pineapple mango carrot celery sesame mustard honey chocolate sugar corn rice potato pasta beans lentils spinach cucumber cinnamon coconut avocado caffeine alcohol vegetables fruit'),
  fear: L('snakes snake clowns clown ghosts ghost mice mouse rats rat birds bird cats bees wasps bee insects needles needle blood fire crowds crowd flying planes plane doctors dentist death dying bats cockroach horses germs monsters loneliness'),
  hobby: L('guitar piano drum drums trumpet flute sing singing choir paint painting draw drawing sketch read reading novels book books tv television film films movies cinema games videogames football tennis run running jogging gym yoga swim swimming cycling bake baking cook cooking garden gardening cards poker bingo puzzle puzzles crossword photography pottery sculpt fishing hiking climbing karate boxing radio pub bar'),
  drink: L('beer wine whisky whiskey vodka rum gin cola coke lemonade juice milk latte cappuccino mocha chai chamomile camomile rooibos earl grey soda milkshake smoothie champagne'),
  pet: L('rex max bella luna charlie buddy whiskers felix tiger fluffy spot lucky rocky snowball mittens simba oscar daisy coco milo ginger smokey garfield hamster goldfish horse snake lizard'),
  sibNews: L('hospital cancer divorced divorce prison jail arrested promoted promotion graduated university exam pregnant australia london paris holiday accident dead died cold flu fever arm wrist retired'),
  relation: L('book books car keys key umbrella ladder hammer lawnmower camera guitar laptop charger dinner date letter ring watch dog cat plants jacket coat').concat(['paint wall', 'concert']),
  event: L('fireworks champagne drunk vomited fell window broke glass fight police kissed proposed cried ambulance neighbours balcony').concat(['broke window']),
  birthday: [],
};
const POOL = {
  sibName: () => [...SIB.sister, ...SIB.brother],
  sibNews: (f) => SIB_NEWS.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  town: (f) => TOWNS.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  job: (f) => JOBS.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  pet: () => PETS,
  allergy: (f) => ALLERGIES.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  fear: (f) => FEARS.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  hobby: (f) => HOBBIES.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  drink: (f) => DRINKS.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  relation: (f) => RELATIONS.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  event: (f) => EVENTS.filter((_, i) => i !== f.i).flatMap((v) => v.yes),
  birthday: () => MONTHS,
};
const KNOWN = new Set([...Object.values(POOL).flatMap((g) => g({ i: -1 })), ...Object.values(MORE).flat(), ...Object.values(CHORES).flatMap((c) => c.words)].flatMap((p) => tokens(p)).map(stem));
for (const w of ['break', 'burn', 'drive', 'cook', 'cooking', 'coffee']) KNOWN.add(stem(w));
const rivalsOf = (field, f) => {
  const mine = [...f.yes, ...(f.part || [])].flatMap((p) => tokens(p)).map(stem);
  return [...POOL[field](f), ...(MORE[field] || [])].filter((p) => !tokens(p).some((w) => mine.includes(stem(w))));
};
const NO_IDEA = /\b(dont|do not|cant|cannot|didnt) (really |quite |even )?(know|remember|recall|say|think of)\b|\bno idea\b|\bnot sure\b|\bforgot(ten)?\b|\bwho knows\b/;
const NOTHING = /\b(nothing|anything|none|nobody|no one|everything|not afraid|not scared|never afraid|no fear|no allerg|not allergic|dont owe|never promised|didnt promise|no promise|never borrowed|didnt do|did nothing|dont drink|nowhere)\b/;
const NONE_SUCH = /\b(dont have|do not have|havent got|havent a|have no|had no|never had|didnt have|got no|there is no|there was no|no such)\b/;
const NEG_OK = new Set(['allergy', 'fear']); // "I can't eat nuts", "I don't like the dark" are right answers

export function judgeFact(field, fact, text) {
  const toks = tokens(text);
  const plain = toks.filter((t) => t !== '.');
  if (!plain.length) return { v: 'vague', why: 'silence' };
  const flat = plain.join(' ');
  const yes = findAny(fact.yes, toks);
  const good = yes && (!yes.neg || (NEG_OK.has(field) && !/\b(not|isnt|never) (allergic|afraid|scared|that|because|it)\b|\bno problem\b|\bnot afraid\b/.test(flat)));
  const bad = fact.bad?.some((b) => { const f = find(b, toks); return f && !f.neg; });
  const rival = rivalsOf(field, fact).map((p) => ({ p, f: find(p, toks) })).find((r) => r.f && !r.f.neg);
  if (good && !bad) {
    // both the right thing and another one, offered as a choice: hedging
    if (rival && ['sibName', 'pet', 'birthday', 'town', 'allergy', 'drink'].includes(field) && /\bor\b|\bmaybe\b/.test(flat)) return { v: 'vague', why: 'two answers' };
    return { v: 'true' };
  }
  if (bad) return { v: 'wrong' };
  if (yes && yes.neg) return NO_IDEA.test(flat) && !NONE_SUCH.test(flat) ? { v: 'vague', why: 'no answer' } : { v: 'wrong' };
  if (rival && !(NO_IDEA.test(flat) && /\bor\b/.test(flat))) return { v: 'wrong', said: rival.p };
  if (NO_IDEA.test(flat)) return { v: 'vague', why: 'no answer' };
  if (['sibName', 'sibNews', 'pet'].includes(field) && NONE_SUCH.test(flat)) return { v: 'wrong' };
  if (['allergy', 'fear', 'relation', 'event', 'drink', 'job'].includes(field) && NOTHING.test(flat) && !/\bnothing (new|special|much)\b/.test(flat)) return { v: 'wrong' };
  if (field === 'drink' && findAny(['anything', 'whatever', 'surprise', 'same', 'usual'], toks)) return { v: 'vague' };
  if (fact.part?.length && findAny(fact.part, toks)) return { v: 'vague', why: 'half an answer' };
  // a name nobody here has heard: for names and towns any other definite name is wrong
  if (['sibName', 'pet', 'town'].includes(field)) {
    const odd = plain.filter((t) => !PLAIN.has(t) && t.length > 2 && !/^\d+$/.test(t));
    const capital = String(text).split(/[.!?\n]\s*|^\s*/).some((s) => /\s[A-Z][a-z]{2,}/.test(s.trim().replace(/\bI('m|'ve|'ll|'d)?\b/g, '')));
    const named = /\b(called|name is|name s|name was|its|it s|it is|she is|he is|from|in) (\w+)\b/.exec(flat);
    if (odd.length && (plain.length <= 2 || capital || (named && odd.includes(named[2]) && plain.length <= 6 && field !== 'town'))) return { v: 'wrong', said: odd[0] };
  }
  return { v: 'vague', why: 'not an answer' };
}

const DENY_START = /^(no|nope|nah|never|wrong|not|what|impossible)\b/;
const AGREE = /\b(yes|yeah|yep|yup|sure|ok|okay|thanks|thank|of course|exactly|right|correct|true|indeed|absolutely|certainly|definitely|will call|ll call|call (him|her) back|ll go|will go|how (is|s) (he|she)|(he|she) (is|s) (fine|good|great|well)|i know|coming|on my way|glad|happy to hear)\b/;

// A trap says something false about you. thing: what does not exist (words), real: the fact that is true instead.
export function judgeTrap(q, text) {
  const toks = tokens(text);
  const plain = toks.filter((t) => t !== '.');
  if (!plain.length) return { v: 'vague', why: 'silence' };
  const flat = plain.join(' ');
  if (/\bno idea\b/.test(flat)) return { v: 'vague', why: 'no answer' };
  const real = q.real ? findAny(q.real.yes, toks) : null;
  if (real && !real.neg) return { v: 'true' };
  const things = q.false.flatMap((w) => tokens(w)).join('|');
  const deny = new RegExp(`\\b(no|not|never|dont|didnt|havent|hasnt|without|isnt|wasnt|what|which|whose|cant) (\\w+ ){0,3}(${things})s?\\b|\\b(${things}) (\\w+ ){0,2}(not|isnt|wasnt|doesnt exist|never)\\b`);
  if (deny.test(flat) && !NO_IDEA.test(flat)) return { v: 'true' };
  if (NONE_SUCH.test(flat) && !/\btime\b/.test(flat)) return { v: 'true' };
  if (/\b(mistake|mistaken|wrong (number|person|flat|door|one|name)|must be (someone|somebody|something) else|mixing|mixed|confus|confused|you mean|not mine|not me|not true|thats wrong|not right|joking|kidding|lying|lie|liar|made up|trick|trap)\b/.test(flat)) return { v: 'true' };
  if (/\bonly (have |got )?(a|one|my) (sister|brother)\b/.test(flat) && q.kind === 'sib') return { v: 'true' };
  if (NO_IDEA.test(flat)) return { v: 'vague', why: 'no answer' };
  if (DENY_START.test(flat) && !AGREE.test(flat)) return /^what\b/.test(flat) ? { v: 'vague' } : { v: 'true' };
  if (AGREE.test(flat)) return { v: 'wrong' };
  const said = findAny(q.false, toks);
  if (said && plain.length > 2 && !said.neg) return { v: 'wrong' };
  return { v: 'vague', why: 'not an answer' };
}

const BED = /\b(bed|asleep|sleep|sleeping|slept|my room|dreaming|snoring|pillow)\b/;
const OUT = /\b(water|glass|toilet|bathroom|bath|noise|heard|thirsty|hungry|snack|fridge|kitchen|corridor|hallway|hall|walk|walked|walking|sleepwalk\w*|couldnt sleep|cant sleep|insomnia|stairs|laundry|common room|lounge|air)\b/;
// Where were you last night? seen: null, or { place: words for the room, own: false }.
export function judgeNight(seen, text) {
  const flat = tokens(text).filter((t) => t !== '.').join(' ');
  if (!flat) return { v: 'vague', why: 'silence' };
  if (NO_IDEA.test(flat)) return { v: 'vague', why: 'no answer' };
  const bed = BED.test(flat) && !/\b(couldnt|cant|didnt|not|wasnt|sleepwalk\w*) (\w+ ){0,2}(sleep|asleep|bed)\b/.test(flat);
  const placed = seen && findAny(seen.place, tokens(text));
  if (seen) {
    if (placed && !placed.neg) return { v: 'true' };
    if (OUT.test(flat) || /\bsleepwalk/.test(flat)) return { v: 'vague', why: 'half an answer' };
    if (bed || /\b(nowhere|not me|wasnt me|didnt leave|never left)\b/.test(flat)) return { v: 'wrong' };
    return { v: 'vague', why: 'not an answer' };
  }
  if (bed || /\b(nowhere|didnt leave|never left|not me|wasnt me|in my|home)\b/.test(flat)) return { v: 'true' };
  if (OUT.test(flat)) return { v: 'vague', why: 'half an answer' };
  return { v: 'vague', why: 'not an answer' };
}
// What did you do this morning? done: the chores of this body that are done.
export function judgeChores(done, text) {
  const toks = tokens(text);
  const flat = toks.filter((t) => t !== '.').join(' ');
  if (!flat) return { v: 'vague', why: 'silence' };
  const hit = (k) => { const f = findAny(CHORES[k].words, toks); return f && !f.neg; };
  if (done.some(hit)) return { v: 'true' };
  if (!done.length && /\b(nothing|slept|sleep|asleep|bed|lazy|rested|not much|didnt do|havent done|not yet|forgot)\b/.test(flat)) return { v: 'true' };
  const other = Object.keys(CHORES).filter((k) => !done.includes(k)).find(hit);
  if (other) return { v: 'wrong', said: CHORES[other].did };
  return { v: 'vague', why: 'not an answer' };
}

export function judge(q, text) {
  if (q.type === 'fact') return judgeFact(q.field, q.fact, text);
  if (q.type === 'trap') return judgeTrap(q, text);
  if (q.type === 'night') return judgeNight(q.seen, text);
  return judgeChores(q.done, text);
}
