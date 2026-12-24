// Step 10 (DESIGN §53): the village talking, the data. Topics with their offline words, the fixed
// list of outcomes each topic offers, the gathering places, and how news bends as it passes.
//
// A topic's words are slots said in turn: `open` (the one with the reason), `reply` (the other),
// `more` (the first again), `answer`, then a closing line chosen by the outcome (`close[outcome]`,
// said by `closeBy[outcome]` or the hearer). Placeholders: {a} {b} the two (short names), {k} kin,
// {house}, {good}, {cause}, {beast}, {baby}, {dead}, {news}, {gist}, {sign}, {power}, {level},
// {secret}, {third}, {stake}. Every slot has three or more lines, so a pair never hears the same
// line twice in a row (the pair's last conversation is kept and avoided).

export const CONV_MAX = 60; // conversations kept (40 saved)
export const MEM_MAX = 6; // conversations that mattered, per person
export const SECRET_MAX = 4; // secrets a person holds (their own and others')
export const PLAN_MAX = 20;
export const CLAUDE_DAY = 4; // conversations (pairs and groups together) Claude may write a day
export const CLAUDE_IN_FLIGHT = 1;
export const REASON_MIN = 1;
export const GRIEF_TALKS = 2; // times one person talks of one death // below this, two people only greet (and maybe small talk)
export const GROUP_GAP_H = 3; // game hours before a place gathers a group again
export const GROUP_MIN = 3;
export const GROUP_MAX = 5;
export const AVOID_DAYS = 3;
export const LEND_MAX = 8; // coin lent in a plan
export const FOOD_GIFT = 3; // days of food brought
export const FAITH_STEP = 4;
export const FAITH_TALKS = 2; // times a day talk may move one person's faith
export const FEAR_STEP = 5;
export const WARM_STEP = 5;
export const MAX_LINES = 6;

// The outcome kinds, with plain words for Claude's list and the log. `kind` groups them for counts.
export const OUTCOMES = {
  warm: { kind: 'bond', say: 'they part warmer toward each other' },
  cool: { kind: 'bond', say: 'they part cooler toward each other' },
  fond: { kind: 'bond', say: 'they grow fond of each other' },
  quarrel: { kind: 'bond', say: 'a quarrel starts' },
  make_up: { kind: 'bond', say: 'they make up' },
  news: { kind: 'rumour', say: 'the news passes on' },
  share_why: { kind: 'rumour', say: 'the hearer learns why the work stopped' },
  lie_found: { kind: 'rumour', say: 'the hearer finds out they were told a lie' },
  praise_lie: { kind: 'faith', say: 'the hearer knows the harm the god did, and takes the teller for a liar' },
  secret_told: { kind: 'secret', say: 'a secret is told on' },
  secret_kept: { kind: 'secret', say: 'a secret is kept' },
  confided: { kind: 'secret', say: 'a secret is shared in trust' },
  faith_up: { kind: 'faith', say: "the hearer's faith in the god rises" },
  faith_down: { kind: 'faith', say: "the hearer's faith in the god falls" },
  doubt: { kind: 'faith', say: 'a doubt (and fear) is planted in the hearer' },
  warning: { kind: 'faith', say: 'a hidden warning about the god is passed on' },
  plan_lend: { kind: 'plan', say: 'a plan: lend coin to the house in need' },
  plan_food: { kind: 'plan', say: 'a plan: bring food to the struggling house' },
  plan_build: { kind: 'plan', say: 'a plan: help build' },
  plan_stones: { kind: 'plan', say: 'a plan: go up to the old stones together' },
  plan_hunt: { kind: 'plan', say: 'a plan: join the hunt' },
  plan_avoid: { kind: 'plan', say: 'a plan: keep away from each other' },
  won_over: { kind: 'betrayal', say: 'the hearer is won over to the plot' },
  refused: { kind: 'betrayal', say: 'the hearer refuses and keeps quiet' },
  reported: { kind: 'betrayal', say: 'the hearer refuses and goes to tell the stones' },
  toast: { kind: 'bond', say: 'a toast warms everyone to the one honoured' },
  speech: { kind: 'faith', say: 'a speech moves the listeners' },
  argument: { kind: 'bond', say: 'an argument divides them' },
  none: { kind: 'none', say: 'nothing changes' },
};
export const OUTCOME_KINDS = Object.freeze(['bond', 'rumour', 'secret', 'faith', 'plan', 'betrayal', 'none']);
// What a child may come out of a conversation with (DESIGN §53.6): never a plan, a plot, faith, a secret.
export const CHILD_OUTCOMES = new Set(['warm', 'cool', 'news', 'none']);

export const TOPIC_LABEL = {
  purse: 'money and the larder', work: 'work and prices', birth: 'a birth', building: 'building', grief: 'a death', danger: 'danger', god: 'the god', godnews: "the god's doings", warning: 'a warning', follower: 'a follower', love: 'love', quarrel: 'a quarrel', secret: 'a secret', gossip: 'a secret told', truth: 'the truth', news: 'news', whisper: 'a whisper', praise: "the god's servant's word", kids: 'children', play: 'play', chores: 'chores', stories: 'stories', godkid: 'the god (a child)', group: 'a gathering', small: 'small talk',
};

// The fixed list each topic offers (Claude picks only from it; the rules filter it to what is possible).
export const TOPIC_OUTCOMES = {
  purse: ['plan_lend', 'plan_food', 'warm', 'cool'],
  work: ['share_why', 'warm', 'cool'],
  birth: ['warm', 'faith_up', 'fond', 'news'],
  building: ['plan_build', 'warm', 'cool'],
  grief: ['warm', 'faith_down', 'quarrel'],
  danger: ['plan_hunt', 'faith_up', 'doubt', 'warm'],
  god: ['faith_up', 'faith_down', 'doubt', 'plan_stones', 'none'],
  godnews: ['faith_up', 'faith_down', 'doubt', 'news'],
  warning: ['warning', 'doubt', 'none'],
  follower: ['faith_up', 'cool', 'warm'],
  love: ['fond', 'cool'],
  quarrel: ['quarrel', 'make_up', 'plan_avoid'],
  secret: ['confided', 'cool'],
  gossip: ['secret_told', 'secret_kept'],
  truth: ['lie_found', 'none'],
  praise: ['faith_up', 'praise_lie', 'none'], // fix round 4: the god's servant spreading its word
  news: ['news'],
  whisper: ['won_over', 'refused', 'reported'],
  kids: ['warm', 'none'],
  play: ['warm', 'cool', 'news'],
  chores: ['warm', 'none'],
  stories: ['warm', 'none'],
  godkid: ['warm', 'none'],
};
// Topics worth Claude's words (with a close bond): weighty ones.
export const WEIGHTY = new Set(['purse', 'grief', 'danger', 'god', 'warning', 'love', 'quarrel', 'secret', 'whisper', 'godnews']);
// Never said in a group (they are between two people only).
export const PRIVATE = new Set(['whisper', 'secret', 'gossip', 'love', 'truth']);
// The topics a child may be part of (as speaker or hearer).
export const CHILD_TOPICS = new Set(['play', 'chores', 'stories', 'godkid', 'news', 'kids']);

// Gathering places (DESIGN §53.4): where, when and what kind of gathering.
export const GATHER = [
  { id: 'kettle', loc: 'ember_kettle', from: 17, to: 23, name: 'the Ember Kettle', kind: 'kettle' },
  { id: 'square', loc: 'town_square', from: 8, to: 17, name: 'the square', kind: 'square' },
  { id: 'moot', loc: 'town_square', from: 10, to: 12, name: 'the Moot on the square', kind: 'moot', dues: true },
  { id: 'funeral', loc: 'chapel', from: 9, to: 18, name: 'the chapel, for a funeral', kind: 'funeral', death: true },
  { id: 'birth', loc: null, from: 8, to: 20, name: 'a house with a new baby', kind: 'birth', birth: true },
  { id: 'stones', loc: null, from: 6, to: 20, name: 'the old stones', kind: 'stones', shrine: true },
];
export const GROUP_REACH = 72; // px from a gathering's middle (a place without bounds)

// How news bends a little as it passes (god news and village news that the gossip's own rules
// do not grow). A teller who heard it straight may bend it once.
export const BEND = [
  [/swears a stone statue turned and looked right at them/, ['says a statue spoke to them', 'swears a statue wept']],
  [/found candles burning at the old stones with nobody there/, ['saw the old stones light their own candles', 'found a hundred candles lit at the stones']],
  [/saw lightning strike out of a clear sky/, ['was nearly struck by lightning out of a clear sky', 'saw the sky split over the vale']],
  [/saw a pillar of light over the old stones in the night/, ['saw the whole wood lit up like day', 'saw a fire in the sky over the stones']],
  [/crows circled over (.+?) like a cloud/, ['crows followed $1 home', 'a hundred crows sat on $1\'s roof']],
  [/'s wounds closed by themselves, nobody near/, ['was dying, and got up whole', 'was healed by a light']],
  [/the fields stood greener overnight/, ['the wheat came up a foot in a night', 'the fields are blessed, every one']],
  [/left an offering at the old stones and asked, and it came true/, ['asked the stones for a thing and got twice over', 'bargained with the old stones']],
  [/killed (.+?) with the power from the old stones/, ['tore $1 apart with their bare hands', 'killed $1 alone, with fire from the stones']],
  [/came running back from (.+?), bleeding/, ['barely got away from $1 alive', 'was half eaten by $1']],
  [/drove off a (.+?) with a power nobody ever taught them/, ['killed a whole pack with a power out of nowhere', 'scared off a $1 with lightning']],
  [/says something old put a power in their hands, out of nowhere/, ['has made a bargain with something in the wood', 'was given a power by the stones in the night']],
  [/walks up to the old stones in Whisperwood every afternoon now, to pray/, ['sleeps up at the old stones now', 'talks to the stones like they were kin']],
  [/swears the old stones in Whisperwood spoke to them/, ['heard the stones call them by name', 'had the stones tell them things']],
  [/dreamed of the old stones/, ['dreams of the old stones every night', 'was called to the stones in a dream']],
  [/told everyone of a dream the stones sent them/, ['says the stones walk in their dreams', 'says the stones gave them a dream to tell']],
  [/the old stones took their offering/, ['the stones ate their offering whole', 'the stones took their offering and asked for more']],
  [/has gone missing, and nobody knows why/, ['has vanished clean away']],
  [/was found dead/, ['was found dead, and not by any accident']],
];

// ---------------------------------------------------------------- the words

const T = {};
// Each topic's words are whole exchanges (`ex`: [open, reply, more, answer], each a reply to the
// line before; tester, step 10), with variants for who is speaking (`own`, `preg`, `pregOwn`), and
// closing lines chosen by the outcome (`close[outcome]`, said by `closeBy[outcome]`). Three lines
// are open, reply and the close; five are the whole exchange and the close.

T.purse = {
  ex: [
    ['{b}, I won\'t lie to you. We\'re short at ours.', 'How short?', '{Stake}', 'That\'s hard.'],
    ['Rent day\'s coming and the jar is near empty, {b}.', 'Since when?', 'Since the prices went up. {Stake}', 'Hearth keep you.'],
    ['The larder\'s down to crusts, {b}. I don\'t know what to do.', 'Oh, love. Why didn\'t you say?', 'I\'m ashamed to. {Stake}', 'There\'s no shame in it.'],
    ['Can I tell you something? We\'re struggling. Really struggling.', 'Is it the prices?', 'Prices, and everything. {Stake}', 'We\'ve all been there.'],
  ],
  close: {
    plan_lend: ['Here. I\'ll bring you some coin within the hour. Pay me when you can.', 'Let me lend you something. No, don\'t argue.', 'I can spare a few coin. I\'ll come by.'],
    plan_food: ['I\'ll bring a basket over. We\'ve more than we need this week.', 'Don\'t come to ours: I\'ll bring it. Bread and a bit of meat.', 'I\'ll send food over. That\'s settled.'],
    warm: ['You\'re not alone in it. Remember that.', 'Come and eat with us if it gets bad.', 'I\'ll keep an ear open for work for you.'],
    cool: ['Well. Everyone has their troubles.', 'I\'ve my own mouths to feed, {a}.', 'Maybe spend less at the Kettle, then.'],
  },
  closeBy: { plan_lend: 'b', plan_food: 'b', warm: 'b', cool: 'b' },
};

T.work = {
  ex: [
    ['Lost the whole morning today, {b}.', 'What happened?', '{Cause}.', 'That\'s the way of it lately.'],
    ['You won\'t believe the day I\'ve had.', 'Why, what went wrong?', '{Cause}. That\'s the long and short of it.', 'Hm. I hadn\'t heard.'],
    ['Work stopped dead on me today.', 'Stopped? How?', 'Simple: {cause}.', 'Same story everywhere.'],
    ['Another wasted day, {b}.', 'Again? Tell me.', 'It\'s this: {cause}.', 'Prices are all over the place too.'],
  ],
  close: {
    share_why: ['So that\'s why. I\'ll know, if it happens to me.', 'Good to know. I\'d not have guessed.', 'Then I won\'t waste my morning on it.'],
    warm: ['It\'ll turn. It always does.', 'Come for a drink. You\'ve earned one.', 'Tomorrow\'s another day, {a}.'],
    cool: ['Sounds like you didn\'t try very hard.', 'Everyone has a bad day. Stop moaning.', 'Hm. Excuses.'],
  },
  closeBy: { share_why: 'b', warm: 'b', cool: 'b' },
};

T.birth = {
  ex: [
    ['Have you seen {baby}, the new one at {house}? Tiny thing.', 'I have! Is the mother well?', 'Well enough, they say.', 'Hearth bless them.'],
    ['There\'s a new little one at {house}!', 'I heard! Who came for the birth?', 'Petra, and all went as it should.', 'Children are the best of us.'],
    ['Did you hear? {Stake}', 'Another mouth, in times like these.', 'The whole lane came to look, all the same.', 'Well. The village needs them.'],
    ['{Stake} I can hardly believe it.', 'Oh, that\'s lovely news.', 'They\'re worn out, but happy.', 'A new flame for the altar, soon.'],
  ],
  own: [
    ['Have you seen our {baby}, {b}? Tiny thing.', 'Not yet! Is everyone well?', 'Tired, but well. All went as it should.', 'Hearth bless you all.'],
    ['We have a baby, {b}! {Baby}!', 'Congratulations! How are you sleeping?', 'Sleeping? What\'s that?', 'Ha! It gets better. A little.'],
    ['Come and see {baby} when you can.', 'I will. What a blessing.', 'Small as a loaf, and twice as loud.', 'That\'s the best kind.'],
  ],
  preg: [
    ['Did you hear? {Mother} is expecting.', 'No! When is it due?', 'In about {due} days, they say.', 'Hearth keep her.'],
    ['There\'s to be a baby at {house}.', 'That\'s lovely news.', '{Mother} is keeping well, they say.', 'Good. Children are the best of us.'],
    ['A little one on the way at {house}!', 'Another mouth, in times like these.', 'Even so. It\'s good news.', 'It is. You\'re right.'],
  ],
  pregOwn: [
    ['We\'re to have a baby, {b}!', 'Oh! When?', 'In about {due} days.', 'Hearth bless you both.'],
    ['I\'ve news, {b}. There\'s a baby coming at ours.', 'That\'s wonderful! Are you ready?', 'Not a bit. Ha!', 'Nobody ever is.'],
    ['There\'s to be a little one at ours, {b}.', 'Truly? How wonderful.', 'We\'re glad. Frightened, but glad.', 'That\'s how it should be.'],
  ],
  close: {
    warm: ['I\'ll bring something round.', 'We should all look in on them.', 'It does you good, news like that.'],
    faith_up: ['They say the stones blessed it. Maybe they do listen.', 'They went up to the stones and asked. And now look.', 'Something up there was kind to them. I\'ll believe that.'],
    fond: ['You\'d make a good parent, you know.', 'Do you ever think of it? Children?', 'It makes you think, doesn\'t it. About us.'],
  },
  closeBy: { warm: 'b', faith_up: 'b', fond: 'b' },
};

T.building = {
  ex: [
    ['They\'re putting up {stake}.', 'How\'s it coming?', 'Slow. They need more hands.', 'Hard work, building.'],
    ['Seen the work on {stake}?', 'About time. Who\'s doing the work?', 'The family, and whoever will help.', 'Well, it\'s needed.'],
    ['There\'s building going on, {b}: {stake}.', 'Where are they finding the coin?', 'Scraping it together. {Cause}', 'Mm. Times like these.'],
    ['Walls going up for {stake}.', 'Good for the village.', 'If it ever gets done. {Cause}', 'It will. These things do.'],
  ],
  close: {
    plan_build: ['I\'ll go and lend a hand.', 'Tell them I\'ll come and carry.', 'I\'ve two good arms. I\'ll help.'],
    warm: ['Nice to see something going up for once.', 'Good for them.', 'That\'s the Hearthvale I know.'],
    cool: ['Not my roof, not my problem.', 'They\'ll want our coin next.', 'I\'ve no time for it.'],
  },
  closeBy: { plan_build: 'b', warm: 'b', cool: 'b' },
};

T.grief = {
  ex: [
    ['I can\'t stop thinking about {dead}.', 'Nor can I.', 'They didn\'t deserve it.', 'No. They didn\'t.'],
    ['It\'s not the same without {dead}.', 'Oh, {a}. Come here.', 'I keep expecting to see them.', 'Grief takes its own time.'],
    ['Did you go to see {dead} laid out?', 'I did. It was too soon.', 'We had words, the last time. I wish we hadn\'t.', 'They knew you cared. Don\'t carry it.'],
    ['{Dead}. I still can\'t believe it.', 'I keep expecting to see them.', 'I keep thinking someone could have stopped it.', 'Don\'t. Don\'t do that to yourself.'],
  ],
  close: {
    warm: ['Come and sit with us tonight. Don\'t be alone.', 'We\'ll get through it together.', 'I\'m here. Whenever you need.'],
    faith_down: ['That thing in the stones sent them to it. Don\'t tell me it didn\'t.', 'Some god. It took them and gave nothing back.', 'I\'ll not pray to anything that lets this happen.'],
    quarrel: ['Don\'t you dare tell me how to grieve.', 'You never liked them anyway.', 'Easy for you to say. Leave me be.'],
  },
  closeBy: { warm: 'b', faith_down: 'a', quarrel: 'a' },
};

T.danger = {
  ex: [
    ['{Stake}', 'I know.', 'Someone has to do something.', 'Someone always does, in the end.'],
    ['{Stake} It frightens me, {b}.', 'Keep your door barred.', 'If it comes for the children…', 'Not while the watch stands.'],
    ['Have you heard, {b}? {Stake}', 'Hearth keep us.', 'The watch can\'t hold them alone.', 'We stand together, or not at all.'],
    ['I keep thinking about it. {Stake}', 'It\'ll come again, won\'t it.', 'I keep hearing it at night.', 'Mm. So do I.'],
  ],
  close: {
    plan_hunt: ['Then I\'m going with them. I\'ll not wait for it to come here.', 'I\'ll join the hunt. Someone has to.', 'Count me in. I\'m going after it.'],
    faith_up: ['It saved us, the thing in the stones. I saw its power with my own eyes.', 'Whatever gave them that power, it\'s on our side.', 'The stones look after their own. I\'m sure of it now.'],
    doubt: ['And the stones? They didn\'t lift a finger.', 'What good is a god that lets that happen?', 'I\'m frightened, {a}. Of all of it.'],
    warm: ['Stay close to us. Safer together.', 'We look after each other. That\'s all.', 'Come to ours if it happens again.'],
  },
  closeBy: { plan_hunt: 'a', faith_up: 'b', doubt: 'b', warm: 'b' },
};

T.god = {
  ex: [
    ['Do you believe it, {b}? The voice in the stones?', 'Why do you ask?', 'Because {gist}.', 'I don\'t know what to think.'],
    ['I went up to the old stones again.', 'And?', 'I tell you, {gist}.', 'It\'s old, whatever it is.'],
    ['Have you felt it? Something in the wood, watching?', 'I\'ve wondered.', 'All I know is {gist}.', 'Mother Aveline wouldn\'t like this talk.'],
    ['Can I ask you something? About the old stones.', 'Keep your voice down. Go on.', 'I swear {gist}.', 'Maybe.'],
  ],
  close: {
    faith_up: ['Then I\'ll go up and see for myself.', 'I believe you. I think I always did.', 'You\'ve given me something to think on. Something good.'],
    faith_down: ['I\'ll keep away from it. And you should too.', 'You\'ve frightened me off it for good.', 'No. Whatever it is, I don\'t want it.'],
    doubt: ['That frightens me more than I can say.', 'What does it want with us, then?', 'Something that old doesn\'t give for nothing.'],
    plan_stones: ['Come up with me, then. We\'ll both see.', 'Let\'s go together. I\'d not go alone.', 'Walk up with me?'],
    none: ['Well. Each to their own.', 'Let\'s talk of something else.', 'I\'ll think on it.'],
  },
  closeBy: { faith_up: 'b', faith_down: 'b', doubt: 'b', plan_stones: 'a', none: 'b' },
};

const NEWS_OWN = [
  ['Listen, {b}. {News}.', 'You? Truly?', 'With my own eyes.', 'What can it mean?'],
  ['I have to tell someone. {News}.', 'When was this?', 'Not a few hours ago.', 'Hearth keep us.'],
  ['You\'ll not believe what happened to me. {News}.', 'I don\'t believe it.', 'It\'s true. I swear it.', 'Well. That changes things.'],
];

T.godnews = {
  ex: [
    ['Have you heard? {News}.', 'No! Truly?', 'This very day.', 'Hearth keep us.'],
    ['You\'ll not believe it: {news}.', 'Who told you that?', 'One who saw it.', 'Well. That changes things.'],
    ['Listen. {News}.', 'When?', 'Not a few hours ago.', 'What can it mean?'],
    ['They\'re all saying {news}.', 'I don\'t believe it.', 'Ask anyone.', 'Something\'s stirring.'],
  ],
  own: NEWS_OWN,
  close: {
    faith_up: ['It\'s real, then. Whatever\'s up there, it\'s real and it\'s with us.', 'A sign. It has to be a sign.', 'I\'ll go up and leave a candle.'],
    faith_down: ['That\'s no god. That\'s something that wants something.', 'Keep away from those stones, {b}. I mean it.', 'No good comes of a power like that.'],
    doubt: ['I\'ll not sleep tonight.', 'It frightens me, {a}.', 'What does it want from us?'],
    news: ['I\'ll tell the others.', 'Everyone will be talking.', 'Wait till the Kettle hears.'],
  },
  closeBy: { faith_up: 'b', faith_down: 'a', doubt: 'b', news: 'b' },
};

// Fix round 4 (§57.4): the god's servant tells people good things of the god (the "Spread my word" order).
T.praise = {
  ex: [
    ['{b}, a word. The voice at the stones is with us.', 'Is it, now?', 'It watches over this village. {Gist}.', 'You sound very sure.'],
    ['Have you been up to the old stones, {b}?', 'Not lately. Why?', 'You should. {Gist}.', 'And you speak for it now?'],
    ['I have to tell you something good, {b}.', 'Go on.', '{Gist}. I know it in my bones.', 'Bones can be wrong, {a}.'],
    ['{b}! Listen. The stones are kind to us.', 'Kind? How?', '{Gist}.', 'Hm. Maybe.'],
  ],
  close: {
    faith_up: ['Then I\'ll go up and see for myself.', 'Maybe it is. I\'ll think on it.', 'I want to believe you, {a}.'],
    praise_lie: ['Kind? I know what it did. Don\'t lie to me, {a}.', 'You speak for that thing? After what it did?', 'Save your breath. I saw what the stones are.'],
    none: ['Words, {a}. Just words.', 'I\'ll believe it when it does something for me.', 'If you say so.'],
  },
  closeBy: { faith_up: 'b', praise_lie: 'b', none: 'b' },
};

T.warning = {
  ex: [
    ['{b}. Not here. I found something… about the old stones.', 'What is it?', '{Gist}.', 'That can\'t be true.'],
    ['Come closer. I have to tell someone.', 'You look pale.', 'It says {gist}.', 'Who else knows?'],
    ['You know the old stones? I know what\'s been written of them.', 'Tell me.', 'I saw it myself: {gist}.', 'Why are you telling me?'],
    ['I need to tell you a thing, and you\'ll think me mad.', 'Go on, then.', 'Old as the hills: {gist}.', 'Hush.'],
  ],
  close: {
    warning: ['Then it\'s not what it says it is. Hearth help us.', 'I\'ll keep my eyes open. And my door shut.', 'I\'ll not forget that. Not ever.'],
    doubt: ['I don\'t want to believe it. But I do, a little.', 'Now I\'ll be frightened of every shadow.', 'You\'ve put a cold thing in me.'],
    none: ['Old wives\' tales, {a}.', 'You\'ve been at the Kettle too long.', 'I\'ll believe it when I see it.'],
  },
  closeBy: { warning: 'b', doubt: 'b', none: 'b' },
};

T.follower = {
  ex: [
    ['They say you\'ve a power now, {b}.', 'It\'s true.', 'What does it feel like?', 'Like a fire in the hands.'],
    ['{Stake}', 'Who told you?', 'Everyone\'s saying it. Where did it come from? Truly?', 'From the stones. I know it.'],
    ['Is it true, what they say about you?', 'Keep your voice down. Yes.', 'Does it hurt?', 'Not as you\'d think.'],
    ['Show me. The power. Just once.', 'It\'s not a thing for showing.', 'Could it happen to me?', 'I don\'t rightly know.'],
  ],
  close: {
    faith_up: ['Then the stones are real. I\'ll go up myself.', 'Maybe it would give me something, if I asked.', 'I believe it now. Seeing you.'],
    cool: ['Must be nice. Some of us still work for a living.', 'Don\'t think it makes you better than us.', 'Hm. Power goes to people\'s heads.'],
    warm: ['I\'m glad it chose you. You\'ll do good with it.', 'Be careful with it, that\'s all.', 'We\'re proud of you, you know.'],
  },
  closeBy: { faith_up: 'a', cool: 'a', warm: 'a' },
};

T.love = {
  ex: [
    ['{b}. I was hoping I\'d see you.', 'Were you, now?', 'I was. I think about you, you know.', 'I think about you too.'],
    ['You look well today, {b}.', 'Oh, stop it.', 'I mean it.', 'Then… thank you.'],
    ['Walk with me a while?', 'I\'d like that.', 'You\'re easy to talk to.', 'So are you.'],
    ['I saved you a seat at the Kettle last night.', 'I saw. I\'m sorry I was late.', 'Will you come to the dance on the green?', 'I might.'],
  ],
  close: {
    fond: ['Then meet me after the dusk bell.', 'I\'ll walk you home tonight.', 'Tomorrow, then. Same place.'],
    cool: ['I\'m spoken for, {a}. In my heart.', 'You\'re kind. But no.', 'Let\'s just be friends, {a}.'],
  },
  closeBy: { fond: 'b', cool: 'b' },
};

T.quarrel = {
  ex: [
    ['Oh. It\'s you.', 'What now?', '{Stake}', 'That\'s not how it was.'],
    ['I\'ve a bone to pick with you, {b}.', 'Here we go.', 'I\'ll say it plain. {Stake}', 'You always twist it.'],
    ['Don\'t think I\'ve forgotten, {b}.', 'Not this again.', 'Everyone saw. {Stake}', 'Fine. Maybe I was wrong.'],
    ['We need to talk. Now.', 'Say it, then.', 'You know what I mean. {Stake}', 'Oh, come on.'],
  ],
  close: {
    quarrel: ['Get out of my sight.', 'I\'m done with you, {b}.', 'Don\'t speak to me again.'],
    make_up: ['Let\'s leave it. I\'m sorry. Truly.', 'Shake on it? Life\'s too short.', 'All right. All right. Friends again.'],
    plan_avoid: ['Just keep out of my way, then.', 'I\'ll keep to my side of the lane. You keep to yours.', 'Best we stay apart a while.'],
  },
  closeBy: { quarrel: 'a', make_up: 'b', plan_avoid: 'a' },
};

T.secret = {
  ex: [
    ['Can you keep a secret, {b}?', 'Of course.', '{Secret}', 'Oh.'],
    ['I need to tell someone. Swear you\'ll not repeat it.', 'I swear it.', 'The truth is, {secret}', 'That\'s a lot to carry.'],
    ['You\'re the only one I trust with this.', 'You know you can.', 'It\'s this: {secret}', 'I\'d never have guessed.'],
    ['Promise me this stays between us.', 'What is it?', 'I\'ve not told a soul: {secret}', 'Your secret\'s safe.'],
  ],
  close: {
    confided: ['Thank you. I feel lighter.', 'I knew I could tell you.', 'Not a word, mind.'],
    cool: ['Why burden me with it?', 'I wish you\'d not told me.', 'That\'s your business, not mine.'],
  },
  closeBy: { confided: 'a', cool: 'b' },
};

T.gossip = {
  ex: [
    ['Can I tell you something about {third}?', 'Go on.', '{Secret}.', 'No!'],
    ['Promise you\'ll not say I told you.', 'I promise.', 'Between us: {secret}.', 'I\'ll not breathe a word.'],
    ['You\'ll never guess what {third} told me.', 'What?', 'Well. {Secret}.', 'Truly?'],
    ['I shouldn\'t say. But…', 'Oh?', 'It\'s this: {secret}.', 'Does anyone else know?'],
  ],
  close: {
    secret_told: ['Not a word, now.', 'You didn\'t hear it from me.', 'Keep it close.'],
    secret_kept: ['No. That\'s not mine to tell. Forget I spoke.', 'I promised. I\'ll not.', 'Never mind. It\'s nothing.'],
  },
  closeBy: { secret_told: 'a', secret_kept: 'a' },
};

T.truth = {
  ex: [
    ['{third} told me {bent}. Is it true?', 'Who told you that?', '{third} did.', 'No. The truth is: {true}.'],
    ['I heard {bent}. You were there?', 'I was. That\'s not how it was.', '{third} said so, at the well.', 'It was this: {true}. Nothing more.'],
    ['They say {bent}. You saw it?', 'Hm. Not quite.', 'It was {third} who told me.', 'I saw it. {True}.'],
    ['Was it really like {third} said? {Bent}?', 'No.', 'Then how was it?', '{True}.'],
  ],
  close: {
    lie_found: ['Then {third} lied to me. I\'ll remember that.', 'So {third} made it bigger. I\'ll not trust that mouth again.', 'I should have known. {third} always adds a bit.'],
    none: ['Well. Near enough.', 'Stories grow.', 'Hm. People talk.'],
  },
  closeBy: { lie_found: 'a', none: 'a' },
};

T.news = {
  ex: [
    ['Have you heard? {News}.', 'No! Truly?', 'It\'s all over the village.', 'Who\'d have thought.'],
    ['Did you hear? {News}.', 'Hearth keep us.', 'I had it from someone who knows.', 'Poor souls.'],
    ['Listen to this: {news}.', 'I don\'t believe it.', 'Ask anyone.', 'Hm.'],
    ['News, {b}: {news}.', 'Well. That changes things.', 'This morning, it was.', 'I\'ll keep an ear open.'],
  ],
  own: NEWS_OWN,
  close: { news: ['I\'ll pass it on.', 'Wait till I tell the others.', 'Everyone will want to know.'] },
  closeBy: { news: 'b' },
};

T.whisper = {
  ex: [
    ['{b}. Not here. Walk with me, away from the others.', 'What is it?', 'The thing in the stones. It isn\'t what it says. {Stake}', 'You can\'t mean it.'],
    ['Can I trust you, {b}? Truly?', 'You know you can.', 'It wants us. Our bodies. {Stake}', 'Who else knows?'],
    ['I need to ask you something, and you mustn\'t tell.', 'Say it.', 'I mean to break those stones, one night. {Stake}', 'That\'s madness.'],
    ['You\'ve felt it too, haven\'t you. What it is.', 'Felt what?', 'Someone has to stop it before it takes one of us. {Stake}', 'Go on.'],
  ],
  close: {
    won_over: ['Then I\'m with you. Say when.', 'All right. I\'ll come. Hearth forgive us.', 'I\'ve thought the same. I\'ll stand with you.'],
    refused: ['No. I want no part of it. And I never heard it.', 'Leave me out of this.', 'I\'ll forget you said it. Don\'t ask me again.'],
    reported: ['No. And it will hear of this, {a}. From me.', 'I\'ll not let you. I\'ll tell the stones myself.', 'Break the stones? No. Never. And I\'ll say so.'],
  },
  closeBy: { won_over: 'b', refused: 'b', reported: 'b' },
};

T.kids = {
  ex: [
    ['{k} is growing like a weed.', 'They grow so fast.', 'Too fast. I want better for them than we had.', 'We all do.'],
    ['Have you seen {k} lately? Up to mischief.', 'Ha! That one\'s a handful.', 'I worry, with the way things are.', 'They\'ll be fine.'],
    ['{k} asked me where the stars go at night.', 'Ha! What did you say?', 'I said ask Mother Aveline.', 'Wise.'],
    ['Have you seen {k} running about with the others?', 'I have. Happy as a lark.', 'At least they\'re happy.', 'That\'s all we can ask.'],
  ],
  close: {
    warm: ['Bring {k} round to play.', 'They\'re a blessing. Even the noise.', 'You\'ve done well with that one.'],
    none: ['Well. Off I go.', 'I\'d best get back.', 'Same time tomorrow, then.'],
  },
  closeBy: { warm: 'b', none: 'a' },
};

T.play = {
  ex: [
    ['{b}! Want to play hide and seek?', 'Yes!', 'You hide first. I\'ll count.', 'No peeking!'],
    ['Race you to the well!', 'You\'re on!', 'Ready… go!', 'Not fair, you started early!'],
    ['Bet you can\'t catch me!', 'Bet I can!', 'You\'re it!', 'Not for long!'],
    ['Come and see what I found!', 'What is it?', 'A beetle, a huge one!', 'Ew! Let me see!'],
  ],
  close: {
    warm: ['You\'re my best friend.', 'Tomorrow again?', 'That was the best game ever.'],
    cool: ['I\'m not playing with you any more.', 'You always win. It\'s not fair.', 'Go away, then.'],
    news: ['Did you hear? {News}.', 'Guess what? {News}.', 'Know what? {News}.'],
  },
  closeBy: { warm: 'a', cool: 'b', news: 'a' },
};

T.chores = {
  ex: [
    ['Have you done your chores, {b}?', 'Yes, all of them!', 'Good. Then you can play.', 'Thank you!'],
    ['Fetch the water, would you, {b}?', 'Aww. In a minute.', 'Now, please.', 'All right, all right.'],
    ['Did you feed the hens, {b}?', 'Almost done!', 'Then finish, and you can play.', 'Can I play after?'],
    ['Mind your jobs before you play, {b}.', 'Do I have to?', 'You do.', 'Fine.'],
  ],
  close: {
    warm: ['That\'s my good one.', 'You\'re a help, you know that?', 'Back by the dusk bell, mind.'],
    none: ['Go on, then.', 'And don\'t dawdle.', 'Off with you.'],
  },
  closeBy: { warm: 'a', none: 'a' },
};

T.stories = {
  ex: [
    ['Tell me about {beast} again!', 'Sit down and I\'ll tell you.', 'How big is it?', 'As big as the chapel.'],
    ['Is {beast} real?', 'Oh, it\'s real all right.', 'Has anyone ever beaten it?', 'The brave ones try.'],
    ['Do you think {beast} eats children?', 'Not while the watch stands.', 'Will it come here?', 'Not if we keep the lamps lit.'],
    ['I\'m going to fight {beast} when I\'m big.', 'Are you now? Brave one.', 'What does it look like?', 'Like a bad dream.'],
  ],
  close: {
    warm: ['Tell me another one tomorrow!', 'I\'m not scared. Much.', 'You tell the best stories.'],
    none: ['Now off you go.', 'That\'s enough for today.', 'Run along.'],
  },
  closeBy: { warm: 'a', none: 'b' },
};

T.godkid = {
  ex: [
    ['My {k} says there\'s a god in the old stones.', 'Mine says it\'s just old rocks.', 'My {k} says {gist}.', 'Spooky.'],
    ['Is there really something in the old stones?', 'I heard that too.', 'My {k} says {gist}.', 'I\'m not scared.'],
    ['My {k} says the stones talk.', 'My ma says don\'t go near.', 'Mine says {gist}.', 'Let\'s not talk about it.'],
    ['Do you believe in the stones?', 'I don\'t know.', 'My {k} says {gist}.', 'Really?'],
  ],
  close: {
    warm: ['Let\'s go play.', 'Want to share my apple?', 'Race you home.'],
    none: ['I have to go home.', 'Bye!', 'See you tomorrow.'],
  },
  closeBy: { warm: 'a', none: 'b' },
};

// Group gatherings: who speaks first, the turns, and the close; the evening's talk by the place.
T.group = {
  toast: {
    open: ['A toast! To {third}!', 'Raise your cups. To {third}.', 'Quiet, all of you. To {third}!'],
    turn: ['To {third}!', 'Hear, hear!', 'Long may it last.', 'And to all of us.', 'Drink, then!'],
    close: ['Good folk, all of you.', 'Another round!', 'That\'s Hearthvale for you.'],
  },
  speech_for: {
    open: ['Listen to me, all of you. The stones are with us.', 'I\'ll say it plain: something in the stones watches over us.', 'You all saw it. {Gist}. That\'s no accident.'],
    close: ['Go up and see for yourselves.', 'That\'s all I\'ll say.', 'It\'s with us. I know it.'],
  },
  speech_against: {
    open: ['Listen. Whatever is in those stones, it\'s not our friend.', 'I\'ll say it if nobody else will: keep away from the stones.', 'Something that old gives nothing for free. {Gist}.'],
    close: ['Mark my words.', 'Don\'t say I didn\'t warn you.', 'That\'s all.'],
  },
  argument: {
    open: ['The stones gave Hearthvale power. Admit it.', 'It watches over us, whatever you say.', 'I\'ve seen what it gives. It\'s with us.'],
    against: ['It sends our people off to die!', 'You\'re a fool if you trust that thing.', 'Nothing that old gives for free.'],
    for: ['It gave us power when we needed it!', 'Say that at the stones, I dare you.', 'You\'d spit on a gift.'],
    close: ['Enough! Out, the pair of you.', 'This village will tear itself apart over those stones.', 'Fine. Believe what you like.'],
  },
  // Listeners answer by their own side.
  sideFor: ['I believe it.', 'I saw it too.', 'That\'s right.', 'Aye, it\'s true.'],
  sideAgainst: ['Hm.', 'Nonsense.', 'I\'ll believe it when I see it.', 'Hush, you\'ll call it down.'],
  sideNone: ['Maybe so.', 'Go on.', 'Stop it, both of you.', 'Not here, please.'],
  kid: ['Ha!', 'Can I have some?', 'Mm-hm.', 'Really?'],
  kettle: {
    open: ['Long day, wasn\'t it?', 'Who\'s buying the next round?', 'My feet ache. Every one of them.', 'Another round over here!'],
    turn: ['Hm.', 'Aye.', 'Long day it was.', 'Ha!', 'Same again here!', 'Mm, it was.'],
    close: ['Well. Same again tomorrow.', 'I\'d best be home.', 'Good night, all.'],
  },
  square: {
    open: ['Busy day on the square.', 'Have you seen the prices at Garrick\'s?', 'Fine weather for it, at least.'],
    turn: ['Mm.', 'Aye.', 'Ha!', 'Isn\'t it just.', 'Dear as ever.'],
    close: ['Well, back to it.', 'Mind how you go, all.', 'I\'d best get on.'],
  },
  moot: {
    open: ['The Moot will want its dues today.', 'Who\'s speaking first at the Moot?', 'Rent day again, already.'],
    turn: ['Mm.', 'Aye.', 'Don\'t remind me.', 'Alder will want it in coin.'],
    close: ['Well, let\'s get it done.', 'Same as every week.', 'Come on, then.'],
  },
  birth: {
    open: ['What a little thing it is.', 'Look at those fingers!', 'Hush, it\'s sleeping.'],
    turn: ['Bless it.', 'Hearth keep it.', 'Aww.', 'It has the family\'s nose.'],
    close: ['Let them rest, now.', 'Come, we\'ll leave them be.', 'A good day.'],
  },
  stones: {
    open: ['Quiet up here, isn\'t it.', 'You can feel it, up here.', 'The moss is warm. Feel it.'],
    turn: ['Mm.', 'Hush.', 'I feel it too.', 'Let\'s not stay long.'],
    close: ['Come, let\'s go down.', 'I\'ll come back tomorrow.', 'Enough. Down we go.'],
  },
  funeral: {
    open: ['To {third}. The best of us.', '{Third} would have laughed at us, sitting here so glum.', 'I keep thinking of {third}.'],
    turn: ['Aye.', 'To them.', 'Hearth keep them.', 'I miss them already.'],
    close: ['We\'ll keep their flame.', 'Go gently, all of you.', 'Come, let\'s get home.'],
  },
  news: {
    open: ['Did you hear? {News}.', 'Listen, all of you: {news}.', 'You\'ll never guess. {News}.'],
    turn: ['Who told you?', 'I heard.', 'No!', 'Hearth keep us.', 'Is it true?'],
    close: ['Well. That\'s the news.', 'Mark it, all of you.', 'Strange times.'],
  },
};

export const WORDS = T;

// Small talk between two people with no reason (the fix round's greetings, kept): see chatter.js.
// The gist a hearer keeps of what was said, per topic and outcome, for "you told me…".
export const GIST = {
  god: { faith_up: '{gistYou}', faith_down: '{gistYou}', doubt: '{gistYou}', plan_stones: 'we would go up to the stones together', none: '{gistYou}' },
  godnews: { faith_up: 'the stones are with us', faith_down: 'that power is no god', doubt: 'the stones frightened you', news: '{told}' },
  danger: { plan_hunt: 'you would join the hunt', faith_up: 'the stones saved us in the raid', doubt: 'the stones did nothing for us', warm: 'we look after each other' },
  warning: { warning: '{gist}', doubt: '{gist}', none: 'you had found something at the stones' },
  purse: { plan_lend: 'you would lend us coin', plan_food: 'you would bring food', warm: 'we were not alone in it', cool: 'you had your own mouths to feed' },
  building: { plan_build: 'you would help build', warm: 'it was good to see something going up', cool: 'it was not your roof' },
  grief: { warm: 'you were there for me', faith_down: 'the stones sent {dead} to die', quarrel: 'I never liked {dead}' },
  quarrel: { quarrel: 'you were done with me', make_up: 'we were friends again', plan_avoid: 'we should keep apart' },
  love: { fond: 'you thought about me', cool: 'we should just be friends' },
  whisper: { won_over: 'we would break the stones', refused: 'you wanted no part of it', reported: 'you would tell the stones' },
  secret: { confided: 'your secret ({retell})', cool: 'I should not have told you' },
  news: { news: '{told}' },
  birth: { faith_up: 'the stones blessed the baby', fond: 'you thought of children, of us', warm: 'children are the best of us', news: '{stake}' },
  follower: { faith_up: 'the power came from the stones', cool: 'power goes to people\'s heads', warm: 'you were proud of me' },
  work: { share_why: '{cause}', warm: 'it would turn', cool: 'I was making excuses' },
  truth: { lie_found: '{third} lied about it', none: 'stories grow' },
  praise: { faith_up: 'the stones watch over us', praise_lie: 'the stones are kind, and it was a lie', none: 'the stones are kind' },
};
// "You told me…" and the answers (changed or not).
export const CALLBACK = {
  open: ['You told me {gist}.', 'Remember? You said {gist}.', 'You said {gist}, the other day.', 'I keep thinking of what you said: {gist}.'],
  same: ['And I meant it.', 'I did. I still think so.', 'I stand by it.'],
  changed: ['Did I? I\'m not so sure now.', 'I did. I\'ve thought again since.', 'I said a lot of things.'],
  lie: ['You told me {gist}. It wasn\'t true.', 'I\'ve not forgotten what you told me. It was a lie.', 'You lied to me, {b}. About {gist}.'],
};

// Things a person may hold as their own secret, by what is true of them.
export const SECRET_WORDS = {
  fond: 'I\'m sweet on {third}. Don\'t laugh.',
  debt: 'we owe {third} more than we can pay.',
  doubt: 'I pray at the stones, but I\'m afraid of it.',
  warning: 'I saw something at the stones I can\'t forget: {gist}.',
  plot: 'I mean to break the stones one night.',
  hunger: 'we\'ve not eaten properly in days.',
};
// The same secret, told on by someone else.
export const SECRET_RETELL = {
  fond: '{owner} is sweet on {third}',
  debt: '{owner} owes {third} more than they can pay',
  doubt: '{owner} prays at the stones, but is afraid of it',
  warning: '{owner} saw something at the stones: {gist}',
  plot: '{owner} means to break the stones one night',
  hunger: '{owner}\'s house has not eaten properly in days',
};
// Who tells what they were told (beyond their bent): the village's known talkers.
export const TALKERS = new Set(['elda', 'hobb', 'petra', 'tansy', 'garrick', 'nan']);
