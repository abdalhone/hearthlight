// Who lives on the floor. Every new floor gets five new people with twelve true facts each; the facts are spread
// over five things in their room. The game owns these facts: nothing else may change them.
//
// A value: { t: the notebook line, s: the short right answer, yes: [phrases that are right], part: [half an answer] }
// A phrase is right when all of its words are in the answer (spelling slips forgiven, see judge.js).

export const FIELDS = ['sibName', 'sibNews', 'town', 'job', 'pet', 'allergy', 'fear', 'hobby', 'drink', 'relation', 'event', 'birthday'];
export const FIELD_NAMES = { sibName: 'brother or sister', sibNews: 'news of the family', town: 'where you grew up', job: 'your work before', pet: 'your pet', allergy: 'what you cannot eat', fear: 'what you fear', hobby: 'your evenings', drink: 'what you drink', relation: 'between you and a neighbour', event: 'last New Year', birthday: 'your birthday' };
export const ITEM_FIELDS = { photo: ['sibName', 'town'], phone: ['sibNews', 'relation', 'birthday'], diary: ['fear', 'event'], letter: ['job', 'pet'], drawer: ['allergy', 'drink', 'hobby'] };

export const NAMES = {
  f: ['Marta', 'Ines', 'Hana', 'Vera', 'Zoe', 'Paula', 'Greta', 'Amira', 'Signe', 'Rosa'],
  m: ['Tomas', 'Emil', 'Oskar', 'Bruno', 'Idris', 'Felix', 'Anton', 'Marek', 'Samir', 'Hugo'],
};
export const SIB = { sister: ['Nadia', 'Rita', 'Clara', 'Lena', 'Olga', 'Yasmin', 'Judit', 'Elsa'], brother: ['Karim', 'Pavel', 'Jonas', 'Viktor', 'Luis', 'Adam', 'Stefan', 'Milo'] };
export const PETS = ['Biscuit', 'Olive', 'Pepper', 'Captain', 'Noodle', 'Shadow', 'Button', 'Waffle'];
export const PET_KINDS = ['cat', 'dog', 'parrot', 'rabbit', 'tortoise'];

export const SIB_NEWS = [
  { n: 'has broken a leg', yes: ['leg', 'broke bone', 'cast', 'crutches', 'limping'], msg: 'Still in plaster. Six weeks with this stupid leg!' },
  { n: 'has just had a baby', yes: ['baby', 'birth', 'mother', 'father', 'newborn', 'uncle', 'aunt', 'parent'], msg: 'She sleeps two hours, then screams. The baby is perfect.' },
  { n: 'is getting married in June', yes: ['married', 'marry', 'wedding', 'engaged', 'bride', 'groom', 'fiance'], msg: 'June 14th. You ARE coming to the wedding.' },
  { n: 'lost the job at the bank', yes: ['lost job', 'fired', 'unemployed', 'sacked', 'bank', 'out of work', 'looking for work', 'looking for job', 'new job'], msg: 'The bank let me go. Eleven years, and one email.' },
  { n: 'has moved to Canada', yes: ['canada', 'moved', 'abroad', 'overseas', 'emigrated', 'toronto'], msg: 'Canada is so cold that my eyelashes froze.' },
  { n: 'has opened a bakery', yes: ['bakery', 'baker', 'baking', 'bread', 'cakes', 'bake'], msg: 'Bakery is open! I smell of bread all day.' },
];
export const TOWNS = [
  { n: 'Varna', by: 'by the sea', scene: 'sea', yes: ['varna', 'sea', 'coast', 'seaside', 'beach', 'black sea', 'bulgaria'] },
  { n: 'Innsbruck', by: 'in the mountains', scene: 'mountain', yes: ['innsbruck', 'mountain', 'alps', 'austria', 'tyrol'] },
  { n: 'Seville', by: 'where the orange trees grow', scene: 'orange', yes: ['seville', 'sevilla', 'orange trees', 'spain', 'andalusia'] },
  { n: 'Tromso', by: 'where the winter has no sun', scene: 'snow', yes: ['tromso', 'norway', 'arctic', 'far north', 'no sun', 'snow'] },
  { n: 'Venice', by: 'between the canals', scene: 'canal', yes: ['venice', 'canal', 'italy', 'venezia'] },
  { n: 'Tunis', by: 'at the edge of the desert', scene: 'desert', yes: ['tunis', 'tunisia', 'desert'] },
];
export const JOBS = [
  { n: 'a bus driver', yes: ['bus', 'driver', 'drove', 'driving'], letter: 'For twenty years of driving the number 9 bus without one accident' },
  { n: 'a nurse', yes: ['nurse', 'nursing', 'hospital', 'patients'], letter: 'The night ward still talks about you. No nurse since has been as patient' },
  { n: 'a school teacher', yes: ['teacher', 'taught', 'teaching', 'school', 'pupils'], letter: 'Your old class 4B sends its love. They have never had a better teacher' },
  { n: 'a cook on a ship', yes: ['cook', 'chef', 'ship', 'galley', 'cooking'], letter: 'The crew still speaks of your soup. No ship\'s cook has matched it' },
  { n: 'a postman', word: { f: 'a postwoman' }, yes: ['postman', 'postwoman', 'post', 'mail', 'letters', 'mailman', 'delivering letters'], letter: 'The post office thanks you for carrying our letters in all weathers' },
  { n: 'a piano tuner', yes: ['piano', 'tuner', 'tuning', 'tuned'], letter: 'Nobody has tuned the concert hall piano as well since you stopped' },
  { n: 'a locksmith', yes: ['locksmith', 'locks', 'keys'], letter: 'The lock you made for our door has outlived the door. The best locksmith in town' },
];
export const ALLERGIES = [
  { n: 'nuts', yes: ['nuts', 'peanut', 'almond', 'hazelnut', 'walnut'] },
  { n: 'fish', yes: ['fish', 'seafood', 'salmon', 'tuna'] },
  { n: 'milk', yes: ['milk', 'dairy', 'lactose', 'cheese', 'cream', 'butter'] },
  { n: 'eggs', yes: ['egg'] },
  { n: 'strawberries', yes: ['strawberry', 'berries'] },
  { n: 'garlic', yes: ['garlic'] },
];
export const FEARS = [
  { n: 'the lift', yes: ['lift', 'elevator', 'small space', 'closed space', 'tight space', 'trapped', 'stuck'], diary: 'Took the stairs again, all six floors. I will not get into that lift. I hear it breathing.' },
  { n: 'the dark', yes: ['dark', 'darkness', 'night', 'lights out', 'lights off'], diary: 'I slept with the lamp on again. At my age, afraid of the dark!' },
  { n: 'dogs', yes: ['dog'], diary: 'The dog from the third floor looked at me. I stood on the stairs for ten minutes.' },
  { n: 'thunder', yes: ['thunder', 'storm', 'lightning'], diary: 'Thunder all evening. I sat in the bath with a pillow on my head.' },
  { n: 'deep water', yes: ['water', 'drown', 'swimming', 'swim', 'sea', 'lake'], diary: 'They want to go to the lake. I said I had a cold. I cannot go near deep water.' },
  { n: 'spiders', yes: ['spider'], diary: 'A spider in the sink. I washed my cup at the neighbours\' for three days.' },
  { n: 'heights', yes: ['height', 'high place', 'high up', 'falling', 'balcony', 'ladder'], diary: 'I changed the bulb on the ladder and my knees gave way. One metre up! Heights are not for me.' },
];
export const HOBBIES = [
  { n: 'play the violin, badly', yes: ['violin', 'fiddle'], thing: 'a violin bow and a page of notes, "Slowly!!" written over it' },
  { n: 'build model ships', yes: ['model', 'ship', 'boat'], thing: 'a tiny half-built sailing ship and a tube of glue' },
  { n: 'go dancing', yes: ['dance', 'dancing', 'tango', 'salsa'], thing: 'a card from a dance school: "Tango, every evening from eight"' },
  { n: 'play chess by post', yes: ['chess'], thing: 'a pocket chess set and a postcard that says only "Knight to f6"' },
  { n: 'knit socks', yes: ['knit', 'socks', 'wool'], thing: 'three odd knitted socks and a ball of wool' },
  { n: 'watch the stars', yes: ['star', 'telescope', 'astronomy', 'sky', 'planets'], thing: 'a star map and the lens of a small telescope' },
  { n: 'write poems', yes: ['poem', 'poetry', 'verse', 'poet', 'writing', 'write'], thing: 'a pile of poems. They all rhyme "heart" with "apart"' },
];
export const DRINKS = [
  { n: 'black coffee, no sugar', yes: ['black coffee', 'coffee no sugar', 'coffee without sugar', 'coffee without milk', 'coffee no milk', 'coffee black', 'espresso'], part: ['coffee'], bad: ['coffee milk', 'coffee sugar', 'latte', 'cappuccino'], thing: 'a tin of coffee, "BLACK. No sugar, ever" on the lid' },
  { n: 'mint tea with honey', yes: ['mint', 'tea honey', 'peppermint'], part: ['tea'], thing: 'a bag of dried mint for tea, and a sticky jar of honey' },
  { n: 'hot chocolate', yes: ['chocolate', 'cocoa'], part: [], thing: 'six packets of hot chocolate, one of them licked clean' },
  { n: 'hot water with lemon', yes: ['lemon', 'hot water'], part: ['water'], thing: 'a lemon, a small knife, and a cup that never saw tea' },
  { n: 'green tea', yes: ['green tea', 'green', 'matcha', 'sencha'], part: ['tea'], thing: 'a paper box of green tea with a crane on it' },
];
export const RELATIONS = [
  { t: (o) => `You owe ${o} forty euros.`, s: 'the forty euros', yes: ['forty', '40', 'money', 'euros', 'owe', 'debt', 'loan', 'pay you back', 'cash'], msg: (o) => `${o}: And my 40 euros? I am not angry. I am only counting.` },
  { t: (o) => `You promised to repair the bicycle of ${o}.`, s: 'the bicycle you promised to repair', yes: ['bike', 'bicycle', 'wheel', 'cycle'], msg: (o) => `${o}: You promised to repair my bicycle. It is still in two pieces.` },
  { t: (o) => `You borrowed the drill of ${o} and never gave it back.`, s: 'the drill', yes: ['drill'], msg: (o) => `${o}: You still have my drill. I need holes. I have no holes.` },
  { t: (o) => `You promised ${o} to look after the fish in August.`, s: 'the fish, in August', yes: ['fish', 'aquarium', 'goldfish', 'feed'], msg: (o) => `${o}: August is settled then, you feed my fish. Two pinches, not three!` },
  { t: (o) => `You promised ${o} your grandmother's soup recipe.`, s: 'your grandmother\'s soup recipe', yes: ['recipe', 'soup', 'grandmother'], msg: (o) => `${o}: You keep promising your grandmother's soup recipe. I am still hungry.` },
  { t: (o) => `You and ${o} have a secret bet on the football.`, s: 'the bet on the football', yes: ['bet', 'football', 'soccer', 'wager'], msg: (o) => `${o}: The football bet stands. Do not tell the others!` },
];
export const EVENTS = [
  { n: 'set the kitchen curtain on fire', yes: ['curtain', 'fire', 'burn', 'burnt', 'flames'], diary: 'New Year. I set the kitchen curtain on fire with a sparkler. They will never let me forget it.' },
  { n: 'locked everybody out on the roof', yes: ['roof', 'locked'], diary: 'New Year. I shut the roof door behind us with no key. An hour in the snow, all of us, in slippers.' },
  { n: 'sang on the table until it broke', yes: ['sang', 'sing', 'song', 'table', 'singing'], diary: 'New Year. I sang on the kitchen table. In the third verse the table broke.' },
  { n: 'dropped the whole cake down the stairs', yes: ['cake', 'dropped'], diary: 'New Year. I dropped the cake down the stairs. All of it. We ate it off the steps with spoons.' },
  { n: 'slept through midnight in the laundry', yes: ['slept', 'asleep', 'laundry', 'sleeping', 'missed midnight', 'fell asleep'], diary: 'New Year. I sat down in the laundry for a minute and slept through midnight. They took a picture.' },
];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const CHORES = {
  cook: { say: 'Cook the soup', did: 'cooked the soup', words: ['cook', 'soup', 'breakfast', 'lunch', 'stove', 'food', 'kitchen'] },
  dishes: { say: 'Wash the dishes', did: 'washed the dishes', words: ['dishes', 'washing up', 'plates', 'sink', 'washed up'] },
  coffee: { say: 'Wipe the counter', did: 'wiped the counter', words: ['wiped', 'counter', 'cleaned kitchen', 'wipe'] },
  fridge: { say: 'Clear out the fridge', did: 'cleared out the fridge', words: ['fridge', 'refrigerator'] },
  wash: { say: 'Do a wash', did: 'did a wash', words: ['laundry', 'washing', 'clothes', 'machine', 'did wash'] },
  hang: { say: 'Hang up the clothes', did: 'hung up the clothes', words: ['hung', 'hang', 'clothes', 'laundry', 'drying'] },
  rubbish: { say: 'Take out the rubbish', did: 'took out the rubbish', words: ['rubbish', 'trash', 'garbage', 'bins', 'bin', 'waste'] },
  mail: { say: 'Sort the post', did: 'sorted the post', words: ['post', 'mail', 'letters', 'letterbox'] },
  plants: { say: 'Water the big plant', did: 'watered the big plant', words: ['water', 'plant', 'watered', 'flowers'] },
  hallplant: { say: 'Water the corridor plant', did: 'watered the corridor plant', words: ['water', 'plant', 'watered', 'corridor'] },
  books: { say: 'Tidy the common room', did: 'tidied the common room', words: ['tidy', 'tidied', 'books', 'common room', 'cleaned', 'lounge'] },
  sweep: { say: 'Sweep the corridor', did: 'swept the corridor', words: ['sweep', 'swept', 'corridor', 'floor', 'broom', 'hallway'] },
};

// ---- numbers that repeat for the same seed ----
export function rng(seed) {
  let a = seed >>> 0 || 1;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.pick = (l) => l[Math.floor(f() * l.length)];
  f.int = (a0, b0) => a0 + Math.floor(f() * (b0 - a0 + 1));
  f.shuffle = (l) => { const o = [...l]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  f.state = () => a;
  f.set = (v) => { a = v >>> 0; };
  return f;
}

const SKINS = ['#f3c6a5', '#f1bd97', '#e0a67c', '#c98d62', '#a56b45', '#7d5036'];
const HAIRS = ['#c79a55', '#a5522f', '#2a2020', '#54382a', '#7a4a30', '#b9b2a8', '#e2c48a'];
const TOPS = ['#d8574b', '#e0a93b', '#4f8fa8', '#6f8a5a', '#8d6aa8', '#e8e2d2', '#c9744f', '#3f6f8c', '#d98aa0', '#57998a'];
const JEANS = ['#35506f', '#2f3a4a', '#5a7391', '#3b3b46'];
const TROUSERS = ['#c9b28a', '#5b4a3e', '#6c6f5a', '#4a4350'];
const SHOES = ['#f1eee6', '#4a3228', '#d8574b', '#3b3b46', '#e0a93b'];
export const TEMPERS = ['warm', 'dry', 'sharp'];

function makeLook(r, sex, head, top) {
  const kinds = sex === 'f' ? ['hoodie', 'cardigan', 'stripes', 'sweater', 'shirt', 'jacket', 'dress'] : ['hoodie', 'cardigan', 'stripes', 'sweater', 'shirt', 'polo', 'tee', 'jacket'];
  let topKind = r.pick(kinds);
  const look = { head, skin: r.pick(SKINS), hair: r.pick(HAIRS), top, extras: [], shoes: r.pick(SHOES), height: +(0.95 + r() * 0.09).toFixed(3), build: +(0.96 + r() * 0.12).toFixed(3) };
  if (['#a56b45', '#7d5036', '#c98d62'].includes(look.skin)) look.hair = r.pick(['#2a2020', '#241a18', '#54382a', '#b9b2a8']);
  if (head === 'bald') { look.hair = r.pick(['#b9b2a8', '#e6e0d6', '#54382a']); look.build += 0.05; }
  look.bottomKind = r.pick(sex === 'f' ? ['jeans', 'skirt', 'trousers'] : ['jeans', 'jeans', 'trousers', 'shorts']);
  if (topKind === 'dress') { topKind = 'sweater'; look.bottomKind = 'dress'; look.bottom = top; look.under = r.pick(['#f3ead6', '#2f3a4a']); }
  look.topKind = topKind;
  if (!look.bottom) look.bottom = look.bottomKind === 'jeans' ? r.pick(JEANS) : look.bottomKind === 'skirt' ? r.pick(['#4d3b5c', '#8c3f45', '#3f6f5c', '#35506f']) : r.pick(TROUSERS);
  if (look.bottomKind === 'skirt' || look.bottomKind === 'dress') look.tights = r.pick(['#3a3040', null, '#5b4a3e']);
  if (topKind === 'stripes') look.under = r.pick(['#3f6f8c', '#8c3f45', '#2f3a4a', '#f3ead6'].filter((c) => c !== top));
  if (topKind === 'cardigan' || topKind === 'jacket') look.under = r.pick(['#f3ead6', '#fbf7ec', '#e6c36a'].filter((c) => c !== top));
  if (topKind === 'tee' && r() < 0.6) look.under = r.pick(['#fbf7ec', '#e6c36a']);
  if (r() < 0.35) { look.extras.push('glasses'); look.glasses = r.pick(['#2b2b33', '#8c3f45', '#b98a3a']); }
  if (['short', 'clean', 'bald', 'long'].includes(head) && r() < (head === 'clean' ? 0.7 : 0.25)) { look.extras.push('beanie'); look.hat = r.pick(TOPS.filter((c) => c !== top)); }
  if (r() < 0.2 && topKind !== 'hoodie') { look.extras.push('scarf'); look.hat ||= r.pick(TOPS.filter((c) => c !== top)); }
  return look;
}

// Five people for one floor. Everything that tells two of them apart is dealt from shuffled lists: nobody shares an answer.
export function makePeople(seed) {
  const r = rng(seed);
  const rooms = ['r0', 'r1', 'r2', 'r3', 'r4'];
  const heads = r.shuffle([['short', 'm'], ['bald', 'm'], ['bun', 'f'], ['long', 'f'], r() < 0.5 ? ['curly', 'f'] : ['curly', 'm']]);
  const deal = (l) => r.shuffle(l);
  const [nf, nm, tops, news, towns, jobs, pets, all, fears, hobs, months] = [NAMES.f, NAMES.m, TOPS, SIB_NEWS, TOWNS, JOBS, PETS, ALLERGIES, FEARS, HOBBIES, MONTHS].map(deal);
  const sis = deal(SIB.sister);
  const bro = deal(SIB.brother);
  const drinks = deal(DRINKS);
  const events = deal(EVENTS);
  const rels = deal(RELATIONS);
  const chores = deal(Object.keys(CHORES));
  const people = heads.map(([head, sex], i) => ({
    id: i, name: (sex === 'f' ? nf : nm)[i], sex, room: rooms[i], apt: i < 2 ? 1 : i < 4 ? 2 : 3, look: makeLook(r, sex, head, tops[i]), temper: r.pick(TEMPERS), chores: chores.slice(i * 2, i * 2 + 2), facts: {},
  }));
  people.forEach((p, i) => {
    const rel = r() < 0.5 ? 'sister' : 'brother';
    const sib = (rel === 'sister' ? sis : bro)[i];
    const kind = r.pick(PET_KINDS);
    const partner = people[(i + 1 + r.int(0, 3)) % 5];
    const jobN = jobs[i].word?.[p.sex] || jobs[i].n;
    p.sib = { rel, name: sib, other: rel === 'sister' ? 'brother' : 'sister' };
    p.petKind = kind;
    p.partner = partner.id;
    p.facts = {
      sibName: { t: `Your ${rel} is called ${sib}.`, s: sib, yes: [sib] },
      sibNews: { t: `${sib}, your ${rel}, ${news[i].n}.`, s: `${sib} ${news[i].n}`, yes: news[i].yes, i: SIB_NEWS.indexOf(news[i]) },
      town: { t: `You grew up in ${towns[i].n}, ${towns[i].by}.`, s: `${towns[i].n}, ${towns[i].by}`, yes: towns[i].yes, i: TOWNS.indexOf(towns[i]) },
      job: { t: `Before you lived here you were ${jobN}.`, s: jobN, yes: jobs[i].yes, i: JOBS.indexOf(jobs[i]) },
      pet: { t: `You had a ${kind} called ${pets[i]}.`, s: `${pets[i]}, the ${kind}`, yes: [pets[i]], part: [kind] },
      allergy: { t: `You cannot eat ${all[i].n}: it makes you ill.`, s: all[i].n, yes: all[i].yes, i: ALLERGIES.indexOf(all[i]) },
      fear: { t: `You are afraid of ${fears[i].n}.`, s: fears[i].n, yes: fears[i].yes, i: FEARS.indexOf(fears[i]) },
      hobby: { t: `In the evenings you ${hobs[i].n}.`, s: `you ${hobs[i].n}`, yes: hobs[i].yes, i: HOBBIES.indexOf(hobs[i]) },
      drink: { t: `You always drink ${drinks[i].n}.`, s: drinks[i].n, yes: drinks[i].yes, part: drinks[i].part, bad: drinks[i].bad, i: DRINKS.indexOf(drinks[i]) },
      relation: { t: rels[i].t(partner.name), s: rels[i].s, yes: rels[i].yes, i: RELATIONS.indexOf(rels[i]) },
      event: { t: `Last New Year you ${events[i].n}.`, s: `you ${events[i].n}`, yes: events[i].yes, i: EVENTS.indexOf(events[i]) },
      birthday: { t: `Your birthday is in ${months[i]}.`, s: months[i], yes: [months[i], String(MONTHS.indexOf(months[i]) + 1)], i: MONTHS.indexOf(months[i]) },
    };
  });
  return people;
}

// What is written on, or lies in, each thing. Lines of plain text for the panel.
export function itemText(p, kind, people) {
  const f = p.facts;
  const partner = people[p.partner].name;
  if (kind === 'photo') return { title: 'A framed photo', lines: [`On the back, in ink: "${p.name} and ${p.sib.name}, brother${p.sib.rel === 'sister' && p.sex === 'f' ? '' : ''} and sister`.replace('brother and sister', p.sib.rel === 'sister' && p.sex === 'f' ? 'sisters' : p.sib.rel === 'brother' && p.sex === 'm' ? 'brothers' : 'brother and sister') + `. Home, ${TOWNS[f.town.i].n}."`] };
  if (kind === 'phone') return { title: 'The phone', chat: [{ who: `${p.sib.name} (${p.sib.rel})`, text: SIB_NEWS[f.sibNews.i].msg.replace('She sleeps', 'It sleeps') }, { who: partner, text: RELATIONS[f.relation.i].msg(partner).replace(`${partner}: `, '') }, { who: 'Calendar', text: `${f.birthday.s} 9: MY BIRTHDAY. Buy own cake.` }] };
  if (kind === 'diary') return { title: 'A diary', lines: [FEARS[f.fear.i].diary, EVENTS[f.event.i].diary] };
  if (kind === 'letter') return { title: 'A letter on the desk', lines: [`Dear ${p.name},`, `${JOBS[f.job.i].letter}. And we were so sorry to hear about ${f.pet.yes[0]}. What a ${p.petKind} that was!`] };
  return { title: 'The drawer', lines: [`At the front: ${DRINKS[f.drink.i].thing}.`, `Under it: ${HOBBIES[f.hobby.i].thing}.`, `At the back, a doctor's card: "ALLERGY: ${f.allergy.s.toUpperCase()}."`] };
}
