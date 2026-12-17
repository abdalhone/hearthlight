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
export const REASON_MIN = 1; // below this, two people only greet (and maybe small talk)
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
  purse: 'money and the larder', work: 'work and prices', birth: 'a birth', building: 'building', grief: 'a death', danger: 'danger', god: 'the god', godnews: "the god's doings", warning: 'a warning', follower: 'a follower', love: 'love', quarrel: 'a quarrel', secret: 'a secret', gossip: 'a secret told', truth: 'the truth', news: 'news', whisper: 'a whisper', kids: 'children', play: 'play', chores: 'chores', stories: 'stories', godkid: 'the god (a child)', group: 'a gathering', small: 'small talk',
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

T.purse = {
  open: ['{b}, I won\'t lie to you. We\'re short at ours.', 'Rent day\'s coming and the jar is near empty, {b}.', 'The larder\'s down to crusts, {b}. I don\'t know what to do.', 'Can I tell you something? We\'re struggling. Really struggling.'],
  reply: ['How short?', 'Since when?', 'Oh, love. Why didn\'t you say?', 'Is it the prices?'],
  more: ['{Stake}', 'It\'s this: {stake}', 'Honestly? {Stake}', 'I\'ll tell you how it is. {Stake}'],
  answer: ['That\'s hard.', 'Hearth keep you.', 'We\'ve all been there.', 'Mm. I know it.'],
  close: {
    plan_lend: ['Here. I\'ll bring you some coin in the morning. Pay me when you can.', 'Let me lend you something. No, don\'t argue.', 'I can spare a few coin. I\'ll come by.'],
    plan_food: ['I\'ll bring a basket over. We\'ve more than we need this week.', 'Come by ours. No: I\'ll bring it. Bread and a bit of meat.', 'I\'ll send food over tonight. That\'s settled.'],
    warm: ['You\'re not alone in it. Remember that.', 'Come and eat with us if it gets bad.', 'I\'ll keep an ear open for work for you.'],
    cool: ['Well. Everyone has their troubles.', 'I\'ve my own mouths to feed, {a}.', 'Maybe spend less at the Kettle, then.'],
  },
  closeBy: { plan_lend: 'b', plan_food: 'b', warm: 'b', cool: 'b' },
};

T.work = {
  open: ['Lost the whole morning today, {b}.', 'You won\'t believe the day I\'ve had.', 'Work stopped dead on me today.', 'Another wasted day, {b}.'],
  reply: ['What happened?', 'Why, what went wrong?', 'Again?', 'Tell me.'],
  more: ['{Cause}.', 'It\'s this: {cause}.', '{Cause}. That\'s the long and short of it.', 'Simple: {cause}.'],
  answer: ['That\'s the way of it lately.', 'Prices are all over the place too.', 'Same story everywhere.', 'Hm. I hadn\'t heard.'],
  close: {
    share_why: ['So that\'s why. I\'ll know, if it happens to me.', 'Good to know. I\'d not have guessed.', 'Then I won\'t waste my morning on it.'],
    warm: ['It\'ll turn. It always does.', 'Come for a drink. You\'ve earned one.', 'Tomorrow\'s another day, {a}.'],
    cool: ['Sounds like you didn\'t try very hard.', 'Everyone has a bad day. Stop moaning.', 'Hm. Excuses.'],
  },
  closeBy: { share_why: 'b', warm: 'b', cool: 'b' },
};

T.birth = {
  open: ['Have you seen {baby}? Tiny thing.', 'There\'s a new little one at {house}!', 'Did you hear? {stake}', '{stake} I can hardly believe it.'],
  reply: ['I heard! Is the mother well?', 'Hearth bless them.', 'Another mouth, in times like these.', 'Oh, that\'s lovely news.'],
  more: ['Well enough, they say.', 'Petra says all went as it should.', 'The whole lane came to look.', 'They\'re worn out, but happy.'],
  answer: ['Children are the best of us.', 'I remember mine at that age.', 'The village needs them.', 'A new flame for the altar, soon.'],
  close: {
    warm: ['It does you good, news like that.', 'Let\'s bring them something.', 'We should all look in on them.'],
    faith_up: ['They say the stones blessed it. Maybe they do listen.', 'They went up to the stones and asked. And now look.', 'Something up there was kind to them. I\'ll believe that.'],
    fond: ['You\'d make a good parent, you know.', 'Do you ever think of it? Children?', 'It makes you think, doesn\'t it. About us.'],
    news: ['I must tell the others.', 'Wait till Elda hears.', 'Everyone will want to know.'],
  },
  closeBy: { warm: 'a', faith_up: 'b', fond: 'a', news: 'b' },
};

T.building = {
  open: ['They\'re putting up {stake}.', 'Seen the work on {stake}?', 'There\'s building going on, {b}: {stake}.', 'Walls going up for {stake}.'],
  reply: ['How\'s it coming?', 'About time.', 'Who\'s doing the work?', 'Where are they finding the coin?'],
  more: ['Slow. They need more hands.', 'It\'s stopped and started. {cause}', 'The frame\'s up, the rest to come.', 'They could use help, honestly.'],
  answer: ['It\'s good for the village.', 'Hard work, building.', 'Mm. Times like these.', 'Well, it\'s needed.'],
  close: {
    plan_build: ['I\'ll go and lend a hand.', 'Tell them I\'ll come and carry, tomorrow.', 'I\'ve two good arms. I\'ll help.'],
    warm: ['Nice to see something going up for once.', 'Good for them.', 'That\'s the Hearthvale I know.'],
    cool: ['Not my roof, not my problem.', 'They\'ll want our coin next.', 'I\'ve no time for it.'],
  },
  closeBy: { plan_build: 'b', warm: 'b', cool: 'b' },
};

T.grief = {
  open: ['I can\'t stop thinking about {dead}.', 'It\'s not the same without {dead}.', 'Did you go to see {dead} laid out?', '{dead}. I still can\'t believe it.'],
  reply: ['Nor can I.', 'Oh, {a}. Come here.', 'It was too soon.', 'I keep expecting to see them.'],
  more: ['The house is so quiet now.', 'They didn\'t deserve it.', 'We had words, the last time. I wish we hadn\'t.', 'I keep thinking someone could have stopped it.'],
  answer: ['Grief takes its own time.', 'Don\'t carry it alone.', 'They\'d not want you like this.', 'Mm.'],
  close: {
    warm: ['Come and sit with us tonight. Don\'t be alone.', 'We\'ll get through it together.', 'I\'m here. Whenever you need.'],
    faith_down: ['That thing in the stones sent them to it. Don\'t tell me it didn\'t.', 'Some god. It took them and gave nothing back.', 'I\'ll not pray to anything that lets this happen.'],
    quarrel: ['Don\'t you dare tell me how to grieve.', 'You never liked them anyway.', 'Easy for you to say. Leave me be.'],
  },
  closeBy: { warm: 'b', faith_down: 'a', quarrel: 'a' },
};

T.danger = {
  open: ['{stake}', '{stake} It frightens me, {b}.', 'Have you heard, {b}? {stake}', 'I keep thinking about it. {stake}'],
  reply: ['I know.', 'Keep your door barred.', 'It\'ll come again, won\'t it.', 'Hearth keep us.'],
  more: ['Someone has to do something.', 'If it comes for the children…', 'The watch can\'t hold them alone.', 'I keep hearing it at night.'],
  answer: ['We stand together, or not at all.', 'Mm. I know.', 'Hearth keep us.', 'Someone always does, in the end.'],
  close: {
    plan_hunt: ['Then I\'m going with them. I\'ll not wait for it to come here.', 'I\'ll join the hunt. Someone has to.', 'Count me in. We go together.'],
    faith_up: ['It saved us, the thing in the stones. I saw its power with my own eyes.', 'Whatever gave them that power, it\'s on our side.', 'The stones look after their own. I\'m sure of it now.'],
    doubt: ['And the stones? They didn\'t lift a finger.', 'What good is a god that lets that happen?', 'I\'m frightened, {a}. Of all of it.'],
    warm: ['Stay close to us. Safer together.', 'We look after each other. That\'s all.', 'Come to ours if it happens again.'],
  },
  closeBy: { plan_hunt: 'a', faith_up: 'b', doubt: 'b', warm: 'b' },
};

T.god = {
  open: ['Do you believe it, {b}? The voice in the stones?', 'I went up to the old stones again.', 'Have you felt it? Something in the wood, watching?', 'They say it gives power to those it likes. Do you believe that?', 'Can I ask you something? About the old stones.'],
  reply: ['Why do you ask?', 'I\'ve wondered.', 'Keep your voice down.', 'Go on.'],
  more: ['{Gist}.', 'I tell you, {gist}.', 'All I know is {gist}.', 'I swear {gist}.'],
  answer: ['Maybe.', 'I don\'t know what to think.', 'Mother Aveline wouldn\'t like it.', 'It\'s old, whatever it is.'],
  close: {
    faith_up: ['Then I\'ll go up and see for myself.', 'I believe you. I think I always did.', 'You\'ve given me something to think on. Something good.'],
    faith_down: ['I\'ll keep away from it. And you should too.', 'You\'ve frightened me off it for good.', 'No. Whatever it is, I don\'t want it.'],
    doubt: ['That frightens me more than I can say.', 'What does it want with us, then?', 'Something that old doesn\'t give for nothing.'],
    plan_stones: ['Come up with me, then. Tomorrow. We\'ll both see.', 'Let\'s go together. I\'d not go alone.', 'Walk up with me in the morning?'],
    none: ['Well. Each to their own.', 'Let\'s talk of something else.', 'I\'ll think on it.'],
  },
  closeBy: { faith_up: 'b', faith_down: 'b', doubt: 'b', plan_stones: 'a', none: 'b' },
};

T.godnews = {
  open: ['Have you heard? {news}.', 'You\'ll not believe it: {news}.', 'Listen. {news}.', 'They\'re all saying {news}.'],
  reply: ['No! Truly?', 'I don\'t believe it.', 'Who told you that?', 'When?'],
  more: ['This very day.', 'Not a few hours ago.', 'Ask anyone.', 'I had it from one who saw.'],
  answer: ['Hearth keep us.', 'What can it mean?', 'Well. That changes things.', 'Something\'s stirring.'],
  close: {
    faith_up: ['It\'s real, then. Whatever\'s up there, it\'s real and it\'s with us.', 'A sign. It has to be a sign.', 'I\'ll go up and leave a candle.'],
    faith_down: ['That\'s no god. That\'s something that wants something.', 'Keep away from those stones, {b}. I mean it.', 'No good comes of a power like that.'],
    doubt: ['I\'ll not sleep tonight.', 'It frightens me, {a}.', 'What does it want from us?'],
    news: ['I\'ll tell the others.', 'Everyone will be talking.', 'Wait till the Kettle hears.'],
  },
  closeBy: { faith_up: 'b', faith_down: 'a', doubt: 'b', news: 'b' },
};

T.warning = {
  open: ['{b}. Not here. I found something… about the old stones.', 'Come closer. I have to tell someone.', 'You know the old stones? I\'ve seen what\'s cut there.', 'I need to tell you a thing, and you\'ll think me mad.'],
  reply: ['What is it?', 'You look pale.', 'Tell me.', 'Go on, then.'],
  more: ['{Gist}.', 'It says {gist}.', 'I saw it myself: {gist}.', 'Old as the hills: {gist}.'],
  answer: ['That can\'t be true.', 'Who else knows?', 'Why are you telling me?', 'Hush.'],
  close: {
    warning: ['Then it\'s not what it says it is. Hearth help us.', 'I\'ll keep my eyes open. And my door shut.', 'I\'ll not forget that. Not ever.'],
    doubt: ['I don\'t want to believe it. But I do, a little.', 'Now I\'ll be frightened of every shadow.', 'You\'ve put a cold thing in me.'],
    none: ['Old wives\' tales, {a}.', 'You\'ve been at the Kettle too long.', 'I\'ll believe it when I see it.'],
  },
  closeBy: { warning: 'b', doubt: 'b', none: 'b' },
};

T.follower = {
  open: ['They say you\'ve a power now, {b}.', '{stake}', 'Is it true, what they say about you?', 'Show me. The power. Just once.'],
  reply: ['It\'s true.', 'Who told you?', 'Keep your voice down.', 'It\'s not a thing for showing.'],
  more: ['What does it feel like?', 'Where did it come from? Truly?', 'Does it hurt?', 'Could it happen to me?'],
  answer: ['Like a fire in the hands.', 'From the stones. I know it.', 'Not as you\'d think.', 'I don\'t rightly know.'],
  close: {
    faith_up: ['Then the stones are real. I\'ll go up myself.', 'Maybe it would give me something, if I asked.', 'I believe it now. Seeing you.'],
    cool: ['Must be nice. Some of us still work for a living.', 'Don\'t think it makes you better than us.', 'Hm. Power goes to people\'s heads.'],
    warm: ['I\'m glad it chose you. You\'ll do good with it.', 'Be careful with it, that\'s all.', 'We\'re proud of you, you know.'],
  },
  closeBy: { faith_up: 'a', cool: 'a', warm: 'a' },
};

T.love = {
  open: ['{b}. I was hoping I\'d see you.', 'You look well today, {b}.', 'Walk with me a while?', 'I saved you a seat at the Kettle last night.'],
  reply: ['Oh, stop it.', 'I\'d like that.', 'You\'re blushing, {a}.', 'Well, hello to you too.'],
  more: ['I mean it.', 'I think about you, you know.', 'Will you come to the dance on the green?', 'You\'re easy to talk to.'],
  answer: ['So are you.', 'I might.', 'Don\'t tease me.', 'I think about you too.'],
  close: {
    fond: ['Then meet me after the dusk bell.', 'I\'ll walk you home tonight.', 'Tomorrow, then. Same place.'],
    cool: ['I\'m spoken for, {a}. In my heart.', 'You\'re kind. But no.', 'Let\'s just be friends, {a}.'],
  },
  closeBy: { fond: 'b', cool: 'b' },
};

T.quarrel = {
  open: ['Oh. It\'s you.', 'I\'ve a bone to pick with you, {b}.', 'Don\'t think I\'ve forgotten, {b}.', 'We need to talk. Now.'],
  reply: ['What now?', 'Here we go.', 'Not this again.', 'Say it, then.'],
  more: ['{stake}', 'You know what I mean. {stake}', 'I\'ll say it plain. {stake}', 'Everyone saw. {stake}'],
  answer: ['That\'s not how it was.', 'You always twist it.', 'Fine. Maybe I was wrong.', 'Oh, come on.'],
  close: {
    quarrel: ['Get out of my sight.', 'I\'m done with you, {b}.', 'Don\'t speak to me again.'],
    make_up: ['Let\'s leave it. I\'m sorry. Truly.', 'Shake on it? Life\'s too short.', 'All right. All right. Friends again.'],
    plan_avoid: ['Just keep out of my way, then.', 'I\'ll keep to my side of the lane. You keep to yours.', 'Best we stay apart a while.'],
  },
  closeBy: { quarrel: 'a', make_up: 'b', plan_avoid: 'a' },
};

T.secret = {
  open: ['Can you keep a secret, {b}?', 'I need to tell someone. Swear you\'ll not repeat it.', 'You\'re the only one I trust with this.', 'Promise me this stays between us.'],
  reply: ['Of course.', 'You know I can.', 'I swear it.', 'What is it?'],
  more: ['{Secret}', 'The truth is, {secret}', 'It\'s this: {secret}', 'I\'ve not told a soul: {secret}'],
  answer: ['Oh.', 'I\'d never have guessed.', 'Your secret\'s safe.', 'That\'s a lot to carry.'],
  close: {
    confided: ['Thank you. I feel lighter.', 'I knew I could tell you.', 'Not a word, mind.'],
    cool: ['Why burden me with it?', 'I wish you\'d not told me.', 'That\'s your business, not mine.'],
  },
  closeBy: { confided: 'a', cool: 'b' },
};

T.gossip = {
  open: ['Can I tell you something about {third}?', 'Promise you\'ll not say I told you.', 'You\'ll never guess what {third} told me.', 'I shouldn\'t say. But…'],
  reply: ['Go on.', 'What?', 'You shouldn\'t, then.', 'Oh?'],
  more: ['{Secret}', 'Well. {Secret}', 'Between us: {secret}', 'It\'s this: {secret}'],
  answer: ['No!', 'Truly?', 'I\'ll not breathe a word.', 'Does anyone else know?'],
  close: {
    secret_told: ['Not a word, now.', 'You didn\'t hear it from me.', 'Keep it close.'],
    secret_kept: ['No. That\'s not mine to tell. Forget I spoke.', 'I promised. I\'ll not.', 'Never mind. It\'s nothing.'],
  },
  closeBy: { secret_told: 'a', secret_kept: 'a' },
  // When the secret is kept, the hearer never hears it: the third slot is replaced.
  kept: ['…no. Never mind.', 'No. I gave my word.', 'Forget it. It isn\'t mine to say.'],
};

T.truth = {
  open: ['{third} told me {bent}. Is it true?', 'I heard {bent}. You were there?', 'They say {bent}. You saw it?', 'Was it really like {third} said? {bent}?'],
  reply: ['Who told you that?', 'No. That\'s not how it was.', 'I was there.', 'Hm. Not quite.'],
  more: ['{third} did.', 'It was {third}.', '{third}, at the well.', 'Everyone. {third} first.'],
  answer: ['The truth is: {true}.', 'It was this: {true}.', 'I saw it. {true}. Nothing more.', 'No. {true}.'],
  close: {
    lie_found: ['Then {third} lied to me. I\'ll remember that.', 'So {third} made it bigger. I\'ll not trust that mouth again.', 'I should have known. {third} always adds a bit.'],
    none: ['Well. Near enough.', 'Stories grow.', 'Hm. People talk.'],
  },
  closeBy: { lie_found: 'a', none: 'a' },
};

T.news = {
  open: ['Have you heard? {news}.', 'Did you hear? {news}.', 'Listen to this: {news}.', 'News, {b}: {news}.'],
  reply: ['No! Truly?', 'Hearth keep us.', 'I don\'t believe it.', 'Well. That changes things.'],
  more: ['It\'s all over the village.', 'I had it from someone who knows.', 'Ask anyone.', 'This morning, it was.'],
  answer: ['Who\'d have thought.', 'Hm.', 'I\'ll keep an ear open.', 'Poor souls.'],
  close: { news: ['I\'ll pass it on.', 'Wait till I tell the others.', 'Everyone will want to know.'] },
  closeBy: { news: 'b' },
};

T.whisper = {
  open: ['{b}. Not here. Walk with me, away from the others.', 'Can I trust you, {b}? Truly?', 'I need to ask you something, and you mustn\'t tell.', 'You\'ve felt it too, haven\'t you. What it is.'],
  reply: ['What is it?', 'You\'re frightening me.', 'Say it.', 'Felt what?'],
  more: ['The thing in the stones. It isn\'t what it says. {Stake}', 'It wants us. Our bodies. {Stake}', 'I mean to break those stones, one night. {Stake}', 'Someone has to stop it before it takes one of us. {Stake}'],
  answer: ['You can\'t mean it.', 'That\'s madness.', 'Who else knows?', 'Go on.'],
  close: {
    won_over: ['Then I\'m with you. Say when.', 'All right. I\'ll come. Hearth forgive us.', 'I\'ve thought the same. I\'ll stand with you.'],
    refused: ['No. I want no part of it. And I never heard it.', 'Leave me out of this.', 'I\'ll forget you said it. Don\'t ask me again.'],
    reported: ['No. And it will hear of this, {a}. From me.', 'I\'ll not let you. I\'ll tell the stones myself.', 'You\'d kill the thing that gave you everything? No.'],
  },
  closeBy: { won_over: 'b', refused: 'b', reported: 'b' },
};

T.kids = {
  open: ['{k} is growing like a weed.', 'How are the little ones, {b}?', '{k} asked me where the stars go at night.', 'Have you seen {k} running about with the others?'],
  reply: ['Ha! That one\'s a handful.', 'Wearing you out, I bet.', 'They grow so fast.', 'Bless them.'],
  more: ['They grow up too fast.', 'I want better for them than we had.', 'I worry, with the way things are.', 'At least they\'re happy.'],
  answer: ['That\'s all we can ask.', 'They\'ll be fine. They\'re ours.', 'Mm. I worry too.', 'Ha. Wise.'],
  close: {
    warm: ['Bring {k} round to play.', 'They\'re a blessing. Even the noise.', 'We\'re lucky, you and I.'],
    none: ['Well. Off I go.', 'I\'d best get back.', 'Same time tomorrow, then.'],
  },
  closeBy: { warm: 'b', none: 'a' },
};

T.play = {
  open: ['{b}! Want to play hide and seek?', 'Race you to the well!', 'Bet you can\'t catch me!', 'Come and see what I found!'],
  reply: ['Yes!', 'You\'re on!', 'I\'m faster than you!', 'What is it?'],
  more: ['You\'re it!', 'A beetle, a huge one!', 'No cheating this time.', 'Shh, hide!'],
  answer: ['Not fair!', 'Ew! Let me see!', 'I wasn\'t cheating!', 'Ready or not!'],
  close: {
    warm: ['You\'re my best friend.', 'Tomorrow again?', 'That was the best game ever.'],
    cool: ['I\'m not playing with you any more.', 'You always win. It\'s not fair.', 'Go away, then.'],
    news: ['Did you hear? {news}.', 'My da says {news}.', 'Guess what? {news}.'],
  },
  closeBy: { warm: 'a', cool: 'b', news: 'a' },
};

T.chores = {
  open: ['Have you done your chores, {b}?', 'Fetch the water, would you, {b}?', 'Did you feed the hens, {b}?', 'Mind your jobs before you play, {b}.'],
  reply: ['Yes!', 'Aww. In a minute.', 'Almost done!', 'Do I have to?'],
  more: ['Good. Then off you go.', 'Now, please.', 'Good lad. Good girl.', 'You do.'],
  answer: ['Fine.', 'Thank you!', 'Can I play after?', 'All right, all right.'],
  close: {
    warm: ['That\'s my good one.', 'Off you go, then. Back by the bell.', 'You\'re a help, you know that?'],
    none: ['Go on, then.', 'And don\'t dawdle.', 'Back before dusk.'],
  },
  closeBy: { warm: 'a', none: 'a' },
};

T.stories = {
  open: ['Tell me about {beast} again!', 'Is {beast} real?', 'Do you think {beast} eats children?', 'I\'m going to fight {beast} when I\'m big.'],
  reply: ['Oh, it\'s real all right.', 'Real as you and me.', 'The watch have seen its tracks.', 'Sit down and I\'ll tell you.'],
  more: ['How big is it?', 'Has anyone ever beaten it?', 'Will it come here?', 'What does it look like?'],
  answer: ['As big as the chapel.', 'The brave ones try.', 'Not while the watch stands.', 'Like a bad dream.'],
  close: {
    warm: ['Tell me another one tomorrow!', 'I\'m not scared. Much.', 'You tell the best stories.'],
    none: ['Now off to bed with you.', 'That\'s enough for today.', 'Off you go.'],
  },
  closeBy: { warm: 'a', none: 'b' },
};

T.godkid = {
  open: ['My {k} says there\'s a god in the old stones.', 'Is there really a monster in the wood, a stone one?', '{k} says the stones talk.', 'Do you believe in the stones?'],
  reply: ['Mine says it\'s just old rocks.', 'I heard that too.', 'Ma says don\'t go near.', 'I don\'t know.'],
  more: ['{Gist}.', 'Da says {gist}.', 'They say {gist}.', 'I heard {gist}.'],
  answer: ['Spooky.', 'I\'m not scared.', 'Let\'s not talk about it.', 'Really?'],
  close: {
    warm: ['Let\'s go play.', 'Want to share my apple?', 'Race you home.'],
    none: ['I have to go home.', 'Bye!', 'See you tomorrow.'],
  },
  closeBy: { warm: 'a', none: 'b' },
};

// Group gatherings: who speaks first, the turns, and the close.
T.group = {
  toast: {
    open: ['A toast! To {third}!', 'Raise your cups. To {third}.', 'Quiet, all of you. To {third}!'],
    turn: ['To {third}!', 'Hear, hear!', 'Long may it last.', 'And to all of us.', 'Drink, then!'],
    close: ['Good folk, all of you.', 'Another round, Elda!', 'That\'s Hearthvale for you.'],
  },
  speech_for: {
    open: ['Listen to me, all of you. The stones are with us.', 'I\'ll say it plain: something in the stones watches over us.', 'You all saw it. {gist}. That\'s no accident.'],
    turn: ['I believe it.', 'Maybe so.', 'I saw it too.', 'Hm.', 'Go on.'],
    close: ['Go up and see for yourselves.', 'That\'s all I\'ll say.', 'It\'s with us. I know it.'],
  },
  speech_against: {
    open: ['Listen. Whatever is in those stones, it\'s not our friend.', 'I\'ll say it if nobody else will: keep away from the stones.', 'Something that old gives nothing for free. {gist}.'],
    turn: ['Hush, you\'ll call it down.', 'He\'s right.', 'I\'ve thought the same.', 'Nonsense.', 'Go on.'],
    close: ['Mark my words.', 'Don\'t say I didn\'t warn you.', 'That\'s all.'],
  },
  argument: {
    open: ['The stones gave Hearthvale power. Admit it.', 'You\'re a fool if you trust that thing.', 'Say that again, I dare you.'],
    turn: ['It saved us in the raid!', 'It sends people off to die!', 'Stop it, both of you.', 'Not here, please.', 'You don\'t know anything.'],
    close: ['Enough! Out, the pair of you.', 'This village will tear itself apart over those stones.', 'Fine. Believe what you like.'],
  },
  talk: {
    open: ['Long day, wasn\'t it?', 'Who\'s buying the next round?', '{stake}', 'My feet ache. Every one of them.'],
    turn: ['Hm.', 'Aye.', 'Long day it was.', 'Ha!', 'Same again, Elda.', 'Mm, it was.'],
    close: ['Well. Same again tomorrow.', 'I\'d best be home.', 'Good night, all.'],
  },
  news: {
    open: ['Did you hear? {news}.', 'Listen, all of you: {news}.', 'You\'ll never guess. {news}.'],
    turn: ['Who told you?', 'I heard.', 'No!', 'Hearth keep us.', 'Is it true?'],
    close: ['Well. Same again tomorrow.', 'I\'d best be home.', 'Good night, all.'],
  },
};

export const WORDS = T;

// Small talk between two people with no reason (the fix round's greetings, kept): see chatter.js.
// The gist a hearer keeps of what was said, per topic and outcome, for "you told me…".
export const GIST = {
  god: { faith_up: '{gist}', faith_down: '{gist}', doubt: '{gist}', plan_stones: 'we would go up to the stones together', none: '{gist}' },
  godnews: { faith_up: 'the stones are with us', faith_down: 'that power is no god', doubt: 'the stones frightened you', news: '{news}' },
  danger: { plan_hunt: 'you would join the hunt', faith_up: 'the stones saved us in the raid', doubt: 'the stones did nothing for us', warm: 'we look after each other' },
  warning: { warning: '{gist}', doubt: '{gist}', none: 'you had found something at the stones' },
  purse: { plan_lend: 'you would lend us coin', plan_food: 'you would bring food', warm: 'we were not alone in it', cool: 'you had your own mouths to feed' },
  building: { plan_build: 'you would help build', warm: 'it was good to see something going up', cool: 'it was not your roof' },
  grief: { warm: 'you were there for me', faith_down: 'the stones sent {dead} to die', quarrel: 'I never liked {dead}' },
  quarrel: { quarrel: 'you were done with me', make_up: 'we were friends again', plan_avoid: 'we should keep apart' },
  love: { fond: 'you thought about me', cool: 'we should just be friends' },
  whisper: { won_over: 'we would break the stones', refused: 'you wanted no part of it', reported: 'you would tell the stones' },
  secret: { confided: '{secret}', cool: 'I should not have told you' },
  news: { news: '{news}' },
  birth: { faith_up: 'the stones blessed the baby', fond: 'you thought of children, of us', warm: 'children are the best of us', news: '{stake}' },
  follower: { faith_up: 'the power came from the stones', cool: 'power goes to people\'s heads', warm: 'you were proud of me' },
  work: { share_why: '{cause}', warm: 'it would turn', cool: 'I was making excuses' },
  truth: { lie_found: '{third} lied about it', none: 'stories grow' },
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
