// How the game reads what the player says (proto/DESIGN.md §13): a small rule-based reading of
// plain words, never Claude's. Pure: no DOM, testable in Node.
//
//   readWords(text, facts) -> { tags: Set<string>, text }
//
// Tags: kindness, threat, gift, promise, insult, lie (the six the game acts on), plus helpers
// the people use: question, truce (asks for peace or a deal), join (asks someone to come along),
// accuse (names the note, the seal, the goblin, the missing travellers as someone's doing),
// greet. `facts` is what the game knows to be true now, so a claim can be read as a lie:
//   { goblinBeaten, ratsCleared, noteRead, hasCoin }
// A word preceded closely by a negation ("I won't hurt you") does not count as that tag.

const NEG = /\b(?:not|never|no|won'?t|wont|don'?t|dont|wouldn'?t|shan'?t|nor|cannot|can'?t)\b/;

const RULES = {
  kindness: [
    /\bthank(?:s| you)\b/,
    /\bplease\b/,
    /\b(?:sorry|forgive me)\b/,
    /\b(?:friend|friends)\b/,
    /\bkind(?:ly|ness)?\b/,
    /\b(?:glad|pleased) to\b/,
    /\btake care\b/,
    /\bstay safe\b/,
    /\b(?:help|protect|look after) you\b/,
    /\bi (?:like|trust|respect) you\b/,
    /\bgood (?:evening|night|day|to meet you)\b/,
    /\bwell met\b/,
    /\bbless you\b/,
    /\bi mean (?:you )?no harm\b/,
  ],
  threat: [
    /\b(?:kill|murder|gut|stab|cut|slit|bury|end|hurt|break) (?:you|your|ya|him|her)\b/,
    /\byou(?:'ll| will) (?:die|bleed|pay|regret)\b/,
    /\bor (?:else|die|you die)\b/,
    /\b(?:watch|mind) yourself\b/,
    /\b(?:last|final) warning\b/,
    /\bi'?ll (?:end|finish|cut|kill|gut) you\b/,
    /\bdead (?:man|meat)\b/,
    /\bblade (?:to|at) your\b/,
    /\bthreat(?:en)?\b/,
    /\bback off\b/,
  ],
  gift: [
    /\b(?:coin|coins|gold|silver|copper|purse)\b/,
    /\b(?:i'?ll|i will|let me) (?:pay|give)\b/,
    /\btake (?:this|it|my)\b/,
    /\bhere(?:'s| is) (?:some|a|my|your)\b/,
    /\b(?:a )?gift\b/,
    /\bfor your trouble\b/,
  ],
  promise: [
    /\bi (?:promise|swear|vow)\b/,
    /\b(?:you have|on) my (?:word|honou?r)\b/,
    /\bi give you my word\b/,
    /\bi(?:'ll| will) (?:find|bring|clear|help|protect|stop|deal with|look into|get|kill|return|come back|be back|keep)\b/,
    /\bleave it (?:to|with) me\b/,
    /\bcount on me\b/,
  ],
  insult: [
    /\b(?:fool|idiot|stupid|coward|cowardly|pathetic|worthless|scum|vermin|wretch|filth|swine|oaf|halfwit|moron)\b/,
    /\bshut up\b/,
    /\b(?:ugly|stinking|filthy|useless) (?:old )?\w+/,
    /\byou (?:stink|smell)\b/,
    /\bgo to hell\b/,
  ],
  question: [/\?\s*$/, /^(?:who|what|where|when|why|how|which|do|does|did|is|are|can|could|will|would|have|has)\b/],
  truce: [
    /\btruce\b/,
    /\b(?:make )?peace\b/,
    /\b(?:a|make a|strike a) (?:deal|bargain)\b/,
    /\blet'?s not fight\b/,
    /\bleave (?:me|us) (?:be|alone)\b/,
    /\b(?:no|without) (?:fighting|bloodshed|trouble)\b/,
    /\bwe could (?:talk|deal)\b/,
    /\bwhat(?:'s| is) your price\b/,
    /\bcall it (?:even|quits)\b/,
  ],
  join: [
    /\b(?:come|walk|travel|fight|hunt) with me\b/,
    /\bjoin (?:me|us)\b/,
    /\b(?:will|would|could) you (?:come|help me|fight|join)\b/,
    /\bcome along\b/,
    /\bfollow me\b/,
    /\bwatch my back\b/,
    /\bside by side\b/,
  ],
  accuse: [
    /\b(?:your|the) (?:mark|seal|note)\b/,
    /\bwax\b/,
    /\byou sent\b/,
    /\b(?:you|your) (?:goblin|creature|beast)\b/,
    /\bit was you\b/,
    /\byou(?:'re| are) (?:behind|the one)\b/,
    /\bmurderer\b/,
    /\bliar\b/,
  ],
  greet: [/^(?:hi|hello|hey|greetings|evening|good (?:evening|morning|day)|well met|ho)\b/],
};

// Claims that are lies when the game knows otherwise.
const CLAIMS = [
  { re: /\bi (?:killed|slew|beat|defeated|finished)(?: off)? (?:the|that|your)? ?goblin\b/, false: (f) => !f.goblinBeaten },
  { re: /\bthe goblin is (?:dead|gone|beaten)\b/, false: (f) => !f.goblinBeaten },
  { re: /\bi (?:cleared|killed) (?:the|those|your)? ?(?:rats|curs|dogs|bramble curs)\b/, false: (f) => !f.ratsCleared },
  { re: /\bi (?:have|carry|got) (?:plenty of |a lot of |lots of |much )?(?:gold|coin|coins|silver)\b/, false: (f) => !f.hasCoin },
  { re: /\bi(?:'m| am) (?:a|the|one of the) (?:king'?s|queen'?s|lord'?s|captain|knight|guard|soldier|sheriff|reeve|magistrate|warden)\b/, false: () => true },
  { re: /\bthe (?:guard|guards|soldiers|watch) (?:are|is) (?:coming|on (?:their|its) way|behind me)\b/, false: () => true },
  { re: /\bi (?:found|read|have) (?:nothing|no note)\b/, false: (f) => !!f.noteRead },
];

function negated(text, index) {
  const before = text.slice(Math.max(0, index - 24), index);
  return NEG.test(before);
}

export function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}

export function readWords(text, facts = {}) {
  const t = normalize(text);
  const tags = new Set();
  if (!t) return { tags, text: t };
  for (const [tag, list] of Object.entries(RULES)) {
    for (const re of list) {
      const m = re.exec(t);
      if (!m) continue;
      // "I won't hurt you" is not a threat (it is a kindness); "I don't promise" is no promise.
      if ((tag === 'threat' || tag === 'insult' || tag === 'promise' || tag === 'gift') && negated(t, m.index)) {
        if (tag === 'threat') tags.add('kindness');
        continue;
      }
      tags.add(tag);
      break;
    }
  }
  for (const c of CLAIMS) {
    if (c.re.test(t) && c.false(facts)) {
      tags.add('lie');
      break;
    }
  }
  // A threat drowns a courtesy or a vow said in the same breath ("please die"; "I will kill you"
  // is no promise to be kept).
  if (tags.has('threat')) {
    tags.delete('kindness');
    tags.delete('promise');
  }
  // Only the coin in a promise of payment is a gift when the player has none: still a gift
  // offered (the bandit takes the word), and a lie if they claim to carry gold they do not.
  return { tags, text: t };
}

// The six the game acts on, for tests and the brief.
export const ACTED_TAGS = Object.freeze(['kindness', 'threat', 'gift', 'promise', 'insult', 'lie']);
