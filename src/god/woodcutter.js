// Oswin Tolley, the woodcutter (god game, step 8; DESIGN §50.1; docs/LORE.md §6). He lives
// under the Tolley flame on Weavers' Row (an existing house: the vale keeps its tiles) with
// Nell, their boy Kit and old Tolley the thatcher, and cuts the coppice at the near edge of
// Whisperwood. He walks only in the god's game (economy.afterBegin places him); the stranger's
// game is unchanged.

export const WOODCUTTER_ID = 'oswin';

export const WOODCUTTER = Object.freeze({
  id: WOODCUTTER_ID,
  name: 'Oswin Tolley',
  role: 'woodcutter',
  faction: 'villager',
  age: 34,
  appearance: {
    skin: 'tan',
    hair: 'auburn',
    hairStyle: 'short',
    accessories: ['beard'],
    beardColor: 'brown',
    outfit: 'tunic',
    top: 'green',
    bottom: 'brown',
    accent: 'leather',
    shoes: 'leather',
    held: 'axe',
    workTool: 'axe', // fix round 3: he swings it at a tree (with no work tool he only stood and looked about)
    build: 'broad',
    eyes: '#5a4a2a',
  },
  personality:
    'Oswin is slow to speak and quick to work, a big quiet man who thinks with his hands. He cuts the coppice the way his grandfather taught him, a stool at a time so it grows back, and he worries about money more than he lets Nell see.',
  traits: ['steady', 'quiet', 'proud of his work', 'worried', 'kind'],
  voice: 'Few words, plain ones. Talks about wood the way other people talk about weather.',
  home: 'tolley_house',
  work: 'whisperwood',
  startOpinion: 10,
  combat: { maxHp: 70, atk: 6, def: 1, reach: 26, freezeVs: ['wolf'], freeze: 0.6 },
  schedule: [
    { from: 21, to: 6, activity: 'sleep', at: 'tolley_house', near: ['bunk', 'bed'] },
    { from: 6, to: 7, activity: 'eat', at: 'tolley_house', doing: 'porridge with Nell and Kit' },
    { from: 7, to: 15, activity: 'work', at: 'whisperwood', doing: 'cutting the coppice' },
    { from: 15, to: 17, activity: 'work', at: 'tolley_house', doing: 'splitting logs in the yard' },
    { from: 17, to: 19, activity: 'eat', at: 'ember_kettle', doing: 'a mug at the Kettle' },
    { from: 19, to: 21, activity: 'rest', at: 'tolley_house', doing: 'home with his family' },
  ],
  facts: [
    { id: 'oswin_coppice', text: 'Oswin Tolley cuts the coppice at the near edge of Whisperwood, a stool at a time so it grows back.', minFamiliarity: 0, topic: 'work' },
    { id: 'oswin_family', text: 'Oswin lives under the Tolley flame on Weavers’ Row with Nell, their boy Kit and old Tolley the thatcher.', minFamiliarity: 0, topic: 'family' },
    { id: 'oswin_rent', text: 'The Tolleys rent their house from Garrick Hale, seven coin a week.', minFamiliarity: 5, topic: 'village' },
  ],
  likes: ['bread', 'stew', 'honey_cake'],
  dislikes: ['slime_gel'],
  greetings: ['Morning.', 'Hm. Morning.', 'Good day for it.'],
  howAreYou: ['Busy. Wood doesn’t cut itself.', 'Well enough.', 'Tired. Good tired.'],
  farewells: ['Mind how you go.', 'Right then.', 'Back to it.'],
  saysOutLoud: ['A stool at a time. Grandfather’s way.', 'Wood’s down a copper again.', 'Kit wants an axe. Not for years.'],
  views: { topics: ['the coppice', 'the price of wood', 'Kit'], week: 'the rent, and the far coppice' },
  lines: {
    day: ['Ash splits clean. Oak sulks.', 'Two more stools before noon.', 'Wood’s wood. Folk always need it.'],
    night: ['Early start tomorrow.', 'Nell’s right. I should rest.'],
    rain: ['Wet wood, wet axe, no sale.', 'Rain. The axe slips in the wet.'],
  },
  gift: { liked: ['That’s good of you.', 'Kit will like that.'], neutral: ['Thanks.'], disliked: ['No use to me, that.'] },
  chatter: ['{name}.', 'Morning, {name}.'],
  pairs: {},
  sleepy: ['Mm... the far stools...'],
  flee: ['Not today!'],
  fight: ['Back! I’ve an axe!'],
  knows: {
    garrick: 'Buys my wood. Owns our roof. Fair, mostly.',
    elda: 'Takes wood for the Kettle when the shop won’t.',
    bram: 'Burns my wood for his charcoal. Lends an axe when mine’s away.',
  },
  family: { parent: [], child: [], spouse: [], sibling: [], ward: [] },
  kin: ['Nell Tolley, his wife', 'Kit, their boy', 'old Tolley the thatcher, his father'],
});
