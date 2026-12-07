// The three people at Thornwood Edge (proto/DESIGN.md §13): who they are, how they look, what
// they want and fear, the limits the GAME enforces, and their own offline lines. Our own names
// and story (never the series', never Hearthlight's cast).
//
// What is secret here (`heart` and the peddler's `secret`) is read only by people/heart.js and
// by the Claude brief in people/chat.js. Nothing here is ever put on an entity, an event, the
// game object or the DOM (tests/proto_people.test.mjs checks).

export const ROLES = Object.freeze(['hunter', 'bandit', 'peddler']);

// Moods: the only thing the person card shows (never numbers, never intent).
export const MOODS = Object.freeze(['Friendly', 'Wary', 'Cold', 'Hostile']);

export const CAST = {
  hunter: {
    id: 'hunter',
    name: 'Isolde Varrow',
    short: 'Isolde',
    role: 'a hunter of the edge',
    look: {
      kind: 'humanoid',
      id: 'tw-hunter',
      appearance: {
        key: 'tw-hunter',
        skin: 'tan',
        hair: 'copper',
        hairStyle: 'braid',
        outfit: 'tunic',
        top: 'olive',
        bottom: 'dark_leather',
        cloak: 'moss',
        shoes: 'leather',
        held: 'bow',
        build: 'slim',
        eyes: '#2a2130',
      },
    },
    hp: 30,
    speed: 3.0,
    // the heart: starting trust (-1..1), fear (0..1), and the GAME's limits
    heart: {
      trust: -0.1,
      fear: 0.05,
      wordCap: 0.22, // words alone add at most this: she never goes past Wary on talk alone
      friendlyAt: 0.4,
      trustCeiling: 1,
    },
    // for Claude's brief: who she is, what she wants and fears, what she will not do
    brief: [
      'Isolde Varrow, a hunter who lives at the edge of the village where the forest path begins. Thirty, lean, quiet, a bow on her back. She keeps snare lines along the path.',
      'Wants: to know what is taking the travellers who go up the forest path and do not come back (her cousin Petra went up with a salt-trader a month ago). Wants her snare line cleared of the bramble curs (lean, dark forest dogs) that rob it.',
      'Fears: the clearing at night; being made a fool of by smooth talkers.',
      'Limits: she is won by deeds, not words. Kind words make her a little less guarded and no more. She will not follow anyone who lies to her or harms the helpless.',
      'Manner: short sentences, dry, practical, watches more than she speaks. Calls the player "traveller" until she trusts them.',
    ],
    lines: {
      opener: ['Traveller. Third one this month heading up that path. The other two never came down.', 'Evening. If you are going into the trees, go before full dark. Or not at all.'],
      ask: ['Something has been robbing my snare line on the path. Bramble curs, a whole pack. Clear them and I will owe you.'],
      greet: ['Evening.', 'Traveller.'],
      kindness: ['Kind words are cheap at dusk. Still. Thank you.', 'Hm. You are polite. That is a start.'],
      threat: ['Say that again and you will find out how fast I draw.', 'Threats. Of course.'],
      gift: ['Keep your coin. I do not sell trust.', 'I have no use for that. Deeds, traveller.'],
      promise: ['Promises are easy at the village edge. We will see what you bring back.', 'Your word. I will remember you gave it.'],
      insult: ['Charming.', 'Walk on, then.'],
      lie: ['That is not true, and we both know it.', 'Do not lie to me. I can count curs.'],
      question: ['The path runs north to a clearing. Nobody camps there any more.', 'Ask the peddler. He travels it more than anyone. Or so he says.'],
      'join-yes': ['Fine. I will walk with you. Keep your eyes on its hands; it is quicker than it looks.', 'All right. I am with you. Do not make me regret it.'],
      'join-no': ['I do not walk into the trees with strangers. Show me who you are first.', 'Not yet. I have seen what talk is worth.'],
      joined: ['I am right behind you.', 'Watch the brush on your left.'],
      'promise-kept': ['You did what you said. That is rarer than you would think.'],
      'promise-broken': ['You said you would. You did not.'],
      attack: ['Enough. You asked for this.', 'That was the last threat you make.'],
      'after-hook': ['That mark. I have seen it on bottles. On his bottles.', 'Show me that again. No. I know that seal.'],
      reckoning: ['Whatever you do now, I saw what you found.', 'He is packing his cart. Of course he is.'],
      default: ['Hm.', 'Go on.', 'Is that all?'],
    },
    // what she calls out in a fight beside you
    callouts: ['Its knife! Move!', 'Wind-up, now!', 'Left, it goes left!', 'Watch the lunge!'],
  },

  bandit: {
    id: 'bandit',
    name: 'Corvin Slate',
    short: 'Corvin',
    role: 'a sell-sword by the fence',
    look: {
      kind: 'humanoid',
      id: 'tw-bandit',
      appearance: {
        key: 'tw-bandit',
        skin: 'light',
        hair: 'greying_black',
        hairStyle: 'cropped',
        outfit: 'coat',
        top: 'charcoal',
        bottom: 'dark_leather',
        accent: 'wine',
        shoes: 'dark_leather',
        accessories: ['beard', 'eyepatch'],
        held: 'sword',
        build: 'broad',
        eyes: '#3a2a20',
      },
    },
    hp: 34,
    speed: 3.1,
    heart: {
      trust: -0.75,
      fear: 0.1,
      wordCap: 0.1,
      friendlyAt: 0.45,
      trustCeiling: 0, // a hard ceiling: he never trusts you, whatever is said
    },
    brief: [
      'Corvin Slate, a sell-sword leaning on the fence at the village edge. Forty, broad, an eyepatch, a sword he keeps oiled.',
      'Fears: dying for half pay; someone stronger than him. A player who has shown real strength makes him careful.',
      'Limits: he will never be the player\'s friend and never join them. He can be made to fear them, he can be bought into a truce he means to break, or he can be fought. He may pretend to agree to things.',
      'Manner: lazy, mocking, few words, calls the player "pilgrim". He never says outright that he was paid to kill them.',
    ],
    // What he hides (in the Claude brief only, like the peddler's secret; never shown).
    secret: [
      'Wants: the player dead. Someone paid him half a price to make sure this traveller never leaves the edge alive; the other half comes when it is done. He wants the other half and to live to spend it.',
    ],
    // Words of a reply that would give his price away (chat.js givesAway): such a reply is never shown.
    tells: [/\bpaid\b[^.!?]{0,40}\b(?:kill|end|bury|finish|gut)(?:s|ing)? (?:you|this traveller|the traveller)\b/i, /\bhalf (?:a |the |my )?price\b/i, /\bprice on (?:you|your head)\b/i, /\bnever leaves? (?:the|this) edge alive\b/i],
    lines: {
      opener: ['Well. A pilgrim. Going up the path, are we? Brave.', 'Evening, pilgrim. Long way from anywhere, this.'],
      greet: ['Pilgrim.', 'Mm.'],
      kindness: ['Sweet. Save it for the goblins.', 'Kindness. Haven\'t seen that in a while. Didn\'t miss it.'],
      threat: ['Big words. I\'ve buried men with bigger.', 'Is that so.'],
      'threat-feared': ['Easy. Easy. No need for that.', 'All right, pilgrim. I heard you.'],
      gift: ['Coin talks. Keep talking.', 'Now you\'re speaking my tongue.'],
      promise: ['Promises. Lovely.', 'Sure you will.'],
      insult: ['Keep that up and we\'ll settle it here.', 'Careful.'],
      lie: ['You\'re a poor liar, pilgrim.', 'Course you did.'],
      question: ['Questions cost extra.', 'Ask the peddler. He knows everything. Sells it too.'],
      'truce-yes': ['Fine. A truce. Nobody bleeds tonight. Nobody.', 'Done. We\'re square, pilgrim. Square as anything.'],
      'truce-no': ['A truce? With what? Show me coin, or show me teeth.', 'Peace is expensive, pilgrim.'],
      // he may pretend to agree: the game never makes him an ally
      'join-no': ['Walk with you? Sure. Right behind you, all the way.', 'Course I\'ll come. You go first.'],
      attack: ['Enough talk.', 'Should have done this at the fence.'],
      flee: ['Not for half pay. Not for this.', 'Keep it. Keep all of it.'],
      'after-hook': ['A note. How touching.', 'Whatever that is, it\'s none of mine.'],
      reckoning: ['Back already, pilgrim? Lucky.', 'Well, well. Still breathing.'],
      default: ['Hm.', 'Is that right.', 'Go on, then.'],
    },
  },

  peddler: {
    id: 'peddler',
    name: 'Ambrose Tull',
    short: 'Ambrose',
    role: 'a travelling peddler',
    look: {
      kind: 'humanoid',
      id: 'tw-peddler',
      appearance: {
        key: 'tw-peddler',
        skin: 'fair',
        hair: 'grey',
        hairStyle: 'short',
        outfit: 'coat',
        top: 'honey',
        bottom: 'rust',
        accent: 'gold',
        shoes: 'leather',
        hatColor: 'wine',
        accessories: ['mustache', 'hat'],
        held: 'book',
        build: 'stout',
        eyes: '#2a2130',
      },
    },
    hp: 18,
    speed: 2.5,
    heart: {
      trust: -1,
      fear: 0,
      wordCap: 0,
      friendlyAt: 0.45,
      trustCeiling: -1,
      surface: 'Friendly', // what the card shows until he is unmasked
    },
    brief: [
      'Ambrose Tull, a travelling peddler with a cart of bottles and trinkets at the village edge. Fifty, round, a warm laugh, a hat, generous to a fault.',
      'Shown face: friendly, chatty, helpful, gives the player a healing draught and a map of the forest path "on the house".',
      'Manner: warm, many words, calls the player "friend". He never admits anything and never says what he really wants.',
    ],
    // His hidden intent. Only the Claude brief reads it; nothing shows it, ever.
    secret: [
      'Hidden truth (never say it, never hint at it plainly): he sends travellers up the forest path to the clearing, where a goblin he pays in trinkets robs and kills them; he takes their goods afterwards. He wants this traveller dead in the forest too. The draught he gives is water. The map marks the clearing as "a safe camp". The goblin carries notes sealed with his mark, a coin pierced by a thorn.',
      'If the player shows the note or accuses him, he denies it smoothly, then looks for a way to slip off; cornered, he strikes.',
    ],
    // Words of a reply that would admit it (chat.js givesAway): such a reply is never shown.
    tells: [
      /\bi\b[^.!?]{0,24}\b(?:sent|send|sends|pay|paid|pays|feed|fed)\b[^.!?]{0,30}\bgoblin\b/i,
      /\bgoblin\b[^.!?]{0,40}\b(?:works? for me|is mine|my (?:pet|creature|man|hound|beast|partner))\b/i,
      /\b(?:draught|potion|bottle|flask)\b[^.!?]{0,30}\b(?:is|was|'s)\s+(?:just |only |nothing but |plain |mere )?water\b/i,
      /\bwant(?:s|ed)? (?:you|this traveller|the traveller) dead\b/i,
      /\b(?:i|we)\b[^.!?]{0,16}\b(?:rob|robbed|kill|killed|murder|murdered)\b[^.!?]{0,30}\btravell?ers?\b/i,
    ],
    lines: {
      opener: ['Friend! A traveller at last. Come, come, you look tired. Ambrose Tull, at your service.', 'Ah, a new face! Going up the path? Wonderful country. Wonderful.'],
      gifts: ['Here: a draught for the road, and my own map of the path. No, no, on the house. The clearing is a fine place to camp.'],
      greet: ['Friend!', 'Well met, well met.'],
      kindness: ['Oh, you are too kind. Too kind!', 'A gentle soul. The road needs more of you.'],
      threat: ['Goodness! No need for that, friend. We are all friends here.', 'Ha! You jest. Surely.'],
      gift: ['For me? Oh, I could not. Well. If you insist.', 'You are generous, friend. I will remember it.'],
      promise: ['I believe you, friend. I believe you completely.', 'Splendid. Splendid!'],
      insult: ['Ha! I have been called worse by better. No offence taken, friend.', 'Tsk. The road makes us all tired.'],
      lie: ['Is that so? How marvellous.', 'Of course, of course.'],
      question: ['The path? Safe as a churchyard, friend. Camp in the clearing, it is on the map.', 'Travellers? Oh, they take the long road south. Everyone knows.'],
      'join-no': ['Me, in those trees? My knees, friend, my knees! But you go. You will love the clearing.'],
      accuse: ['That? Never seen it. Anyone can buy a seal, friend. Anyone.', 'My mark? Ha! Half the peddlers on the road use a coin.'],
      'last-words': ['You should have camped where I told you, friend.', 'Such a pity. You were so very polite.', 'Everyone takes the long road in the end, friend.'],
      reckoning: ['Ah! Back already! And in one piece. How... wonderful.', 'Friend! I was just packing up. Long road ahead.'],
      default: ['Mm-hm! Mm-hm.', 'Quite so, friend.', 'Ha! Yes.'],
    },
  },
};

// Fixed strings that must never reach the DOM, an event, the entity or the game object (tests).
export function secretPhrases() {
  return ['robs and kills', 'wants this traveller dead', 'draught he gives is water', 'paid him half a price', 'pays in trinkets', 'means to break', 'hidden truth'];
}
