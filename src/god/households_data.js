// The households of Hearthvale (god game, step 7; DESIGN §49; docs/LORE.md §5 "Its people",
// the family flames). Pure data: who lives under which flame, in which house, who owns or
// rents it, what is stored in it, and the family threads each household carries.
//
// A household is a flame on the chapel altar. Grown children stay under their parents' flame
// until they light their own (Lyra is counted with the Ambrels). Two flames can share a roof
// (Hess keeps the Morrow flame at Sabeth's dye-vats). The people the game shows are the
// members; `kin` are the background folk under the same flame (Nan Pike and Wys's sisters),
// named, never entities.
//
//   HOUSEHOLDS[id]   { id, flame, house, tenure, head, members, sleeps?, kin?, store, income, note }
//     tenure          'owns' | 'rents' | 'keeps' (the chapel, for the village) | 'post' (the
//                     guardhouse, the Moot's) | 'lodges' (under another flame's roof)
//     sleeps          { id: location } for members who sleep away from the house (Wys)
//     store           { coin, food (days of meals for the house), firewood (days), repair
//                     (the house's state, 0..100), tools: [], things: [] }
//     income          coin a day from the work they do now (a seam: step 8's work and trade
//                     fill and empty the purse instead)
//   THREADS          family threads the game runs (quarrel, match, debt, secret, grief)
//
// Notes and thread words are public knowledge only: they reach Claude's prompts, so no secret
// (LORE §9.10) is written here.

export const TENURE_WORDS = Object.freeze({
  owns: 'their own',
  rents: 'rented',
  keeps: 'kept for the village',
  post: "the watch's post, the Moot's roof",
  lodges: 'under another flame’s roof',
});

export const HOUSEHOLDS = Object.freeze([
  {
    id: 'ambrel', flame: 'Ambrel', house: 'chandlery', tenure: 'owns', head: 'hobb', members: ['hobb', 'wenna', 'lyra'],
    store: { coin: 34, food: 15, firewood: 8, repair: 70, tools: ['the lamplighter’s ladder', 'candle moulds', 'bee-skeps'], things: ['the Ambrel family candle', 'Wenna’s songbook'] },
    income: 4.5, note: 'Chandler and beekeeper. Lyra is counted under her parents’ flame; she has never lit her own.',
  },
  {
    id: 'thornbury', flame: 'Thornbury', house: 'ember_kettle', tenure: 'owns', head: 'elda', members: ['elda', 'pip'],
    store: { coin: 90, food: 30, firewood: 12, repair: 80, tools: ['the great kettle', 'the bread oven'], things: ['Gerda Mead’s fire, never let out', 'Tam’s sea-chest'] },
    income: 7, note: 'The Ember Kettle. Pip has been under Elda’s flame since the night of the ferry.',
  },
  {
    id: 'ironhand', flame: 'Ironhand', house: 'smithy', tenure: 'owns', head: 'bram', members: ['bram'],
    store: { coin: 60, food: 6, firewood: 6, repair: 75, tools: ['the anvil', 'Abel Ironhand’s hammers'], things: ['Hanna’s candle, lit every week'] },
    income: 5, note: 'A widower’s house. The forge is never quite cold.',
  },
  {
    id: 'vale', flame: 'Vale', house: 'guardhouse', tenure: 'post', head: 'rowan', members: ['rowan'],
    store: { coin: 28, food: 8, firewood: 7, repair: 60, tools: ['the watch’s spears', 'the whistle'], things: ['the key to his mother’s shut cottage'] },
    income: 3, note: 'The guardhouse, the Moot’s roof. His mother’s cottage on the bounds path has stood shut eight years.',
  },
  {
    id: 'fennick', flame: 'Fennick', house: 'herbalist', tenure: 'rents', head: 'mira', members: ['mira'],
    store: { coin: 22, food: 7, firewood: 5, repair: 65, tools: ['the still', 'drying racks'], things: ['her grandmother’s herbal'] },
    income: 3, note: 'Rents the shop from the Moot. Herbs hang from every beam.',
  },
  {
    id: 'reed', flame: 'Reed', house: 'farmhouse', tenure: 'owns', head: 'tobias', members: ['tobias', 'tansy'],
    store: { coin: 9, food: 9, firewood: 6, repair: 45, tools: ['the plough', 'the pitchfork'], things: ['June’s place at the table, kept'] },
    income: 3, note: 'The bandits took the sheep. June’s place is kept for her.',
  },
  {
    id: 'chapel', flame: 'the chapel', house: 'chapel', tenure: 'keeps', head: 'aveline', members: ['aveline'],
    store: { coin: 25, food: 8, firewood: 6, repair: 70, tools: ['the dusk bell’s rope'], things: ['the family flames’ altar', 'the old herbals'] },
    income: 2.5, note: 'She keeps the chapel for the village, and the village keeps her.',
  },
  {
    id: 'hale', flame: 'Hale', house: 'general_store', tenure: 'owns', head: 'garrick', members: ['garrick'],
    store: { coin: 120, food: 10, firewood: 8, repair: 80, tools: ['the cart', 'the scales'], things: ['Edric’s coat, still on its peg'] },
    income: 6, note: 'Gale’s Goods. Edric’s place was here until the spring.',
  },
  {
    id: 'coll', flame: 'Coll', house: 'dye_cottage', tenure: 'owns', head: 'sabeth', members: ['sabeth'],
    store: { coin: 30, food: 9, firewood: 7, repair: 65, tools: ['the dye-vats', 'the paddle'], things: ['the old Dunning flame'] },
    income: 3, note: 'The old Dunning flame, left to her with the dye-vats.',
  },
  {
    id: 'morrow', flame: 'Morrow', house: 'dye_cottage', tenure: 'lodges', head: 'hess', members: ['hess'],
    store: { coin: 18, food: 5, firewood: 2, repair: 65, tools: ['her bow', 'snares'], things: ['Davin’s knife'] },
    income: 3, note: 'Hess keeps the Morrow flame burning under Sabeth’s roof. One roof, two flames.',
  },
  {
    id: 'ashby', flame: 'Ashby', house: 'ashby_house', tenure: 'owns', head: 'alder', members: ['alder', 'petra', 'tilly'],
    store: { coin: 80, food: 20, firewood: 10, repair: 85, tools: ['the Moot’s ledgers'], things: ['Petra’s birthing bag', 'Tilly’s first tongs'] },
    income: 5, note: 'The Reeve’s house. Three generations, and a war at every supper.',
  },
  {
    id: 'dell', flame: 'Dell', house: 'net_shed', tenure: 'owns', head: 'corran', members: ['corran'],
    store: { coin: 15, food: 8, firewood: 4, repair: 50, tools: ['nets', 'the boat'], things: ['the stones board'] },
    income: 2.5, note: 'The net-shed on his dock. He sleeps among the nets.',
  },
  {
    id: 'pike', flame: 'Pike', house: 'pike_house', tenure: 'rents', head: null, members: ['wys'], sleeps: { wys: 'guardhouse' },
    headKin: 'Nan Pike', kinEat: 2.8,
    kin: ['Nan Pike, the weaver, his mother (the head of the house)', 'his three younger sisters'],
    store: { coin: 12, food: 8, firewood: 4, repair: 55, tools: ['Nan’s loom'], things: ['a wooden flute'] },
    income: 5.2, note: 'Five under one flame on Weavers’ Row. Wys bunks at the guardhouse and brings his pay home.',
  },
  // Background flames the village talks about: their houses stand in the vale.
  {
    id: 'holloway', flame: 'Holloway', house: 'holloway_house', tenure: 'owns', head: null, members: [],
    headKin: 'Abner Holloway', kinEat: 2,
    kin: ['Abner Holloway, the cooper', 'Rose Holloway'],
    store: { coin: 40, food: 12, firewood: 8, repair: 70, tools: ['the cooper’s adze'], things: ['letters from Bryn'] },
    income: 4, note: 'Coopers. Their Bryn is a scribe in Saltmere now. They still will not sell a barrel to Lyra.',
  },
  // Step 8 (DESIGN §50.1): the woodcutter's household. Oswin cuts the coppice; Kit and old Tolley
  // are background kin under the flame. Fix round 3 (§56.1): Nell, his wife, walks the map
  // (src/god/spouses.js). They rent from the Hales.
  {
    id: 'tolley', flame: 'Tolley', house: 'tolley_house', tenure: 'rents', head: 'oswin', members: ['oswin', 'nell'],
    kinEat: 1.4,
    kin: ['Kit, their boy', 'old Tolley the thatcher, his father'], // Kit walks the map (spouses.js KIN_CHILDREN): his line goes
    store: { coin: 40, food: 22, firewood: 9, repair: 60, tools: ['the felling axe', 'a splitting maul', 'thatching spars'], things: ['Nell’s Brindlecombe shawl', 'old Tolley’s silver buckle'] },
    income: 4.5, note: 'Woodcutters and thatchers on Weavers’ Row. Oswin cuts the near coppice; they rent the house from Garrick Hale.',
  },
]);

// The Wayhouse: the stranger's flame; nobody lives there in the god's game.
export const EMPTY_HOUSES = Object.freeze({
  player_home: 'Aveline relit its flame from the road-candle for a stranger who never came. Nobody lives here now.',
});

// Who is a dependant: the old, the frail, the sick (the sick are added as they fall ill).
export const FRAIL = Object.freeze(new Set(['wenna', 'petra', 'corran']));

// Family threads. kind: quarrel | match | debt | secret | grief. a/b: the two people (by: a
// matchmaker). heat: a quarrel's heat, a match's progress, a secret's pressure, a grief's depth
// (0..100); owed: a debt's coin. Words are what the village could know.
export const THREADS = Object.freeze([
  { id: 'stone', house: 'ambrel', kind: 'quarrel', a: 'wenna', b: 'alder', heat: 45, about: 'whether the Moot should ask Lyra to marry the stone' },
  { id: 'unsaid', house: 'ambrel', kind: 'secret', a: 'hobb', b: 'wenna', heat: 20, about: 'forty-one years, and one thing each has never said' },
  { id: 'bread', house: 'thornbury', kind: 'quarrel', a: 'elda', b: 'garrick', heat: 30, about: 'the bread war: whose loaf is a copper cheaper' },
  { id: 'reel', house: 'fennick', kind: 'match', a: 'mira', b: 'rowan', by: 'elda', heat: 20, about: 'Elda means to get Mira and the Captain into the same reel' },
  { id: 'hanna', house: 'ironhand', kind: 'grief', a: 'bram', b: null, whom: 'Hanna', heat: 40, about: 'Hanna, whose candle Aveline lights every week' },
  { id: 'seed', house: 'reed', kind: 'debt', a: 'tobias', b: 'garrick', owed: 24, heat: 30, about: 'seed corn on credit since the sheep were taken' },
  { id: 'letter', house: 'reed', kind: 'secret', a: 'tansy', b: 'tobias', heat: 35, about: 'something of June’s Tansy keeps from her father, to spare him' },
  { id: 'edric', house: 'hale', kind: 'grief', a: 'garrick', b: null, whom: 'Edric', heat: 55, about: 'Edric, killed on the road this spring' },
  { id: 'flames', house: 'coll', kind: 'match', a: 'hess', b: 'sabeth', by: 'petra', heat: 55, about: 'whether Hess and Sabeth will join flames (Petra is taking bets)' },
  { id: 'davin', house: 'morrow', kind: 'quarrel', a: 'hess', b: 'rowan', heat: 50, about: 'Davin’s death, which she lays at the Captain’s door' },
  { id: 'ledgers', house: 'ashby', kind: 'quarrel', a: 'alder', b: 'tilly', heat: 40, about: 'the ledgers against the forge' },
  { id: 'mockery', house: 'ashby', kind: 'quarrel', a: 'petra', b: 'alder', heat: 25, about: 'his mother mocking the Reeve in public' },
  { id: 'score', house: 'dell', kind: 'quarrel', a: 'corran', b: 'hobb', heat: 20, about: 'the stones score: 1,204 to 1,203, and both dispute it' },
  { id: 'line', house: 'pike', kind: 'quarrel', a: 'wys', b: 'tilly', heat: 35, about: 'a line in the dirt at the hammer-throw' },
]);

// Thread stages by kind and heat.
export const STAGES = Object.freeze({
  quarrel: [[70, 'flared'], [40, 'simmering'], [0, 'quiet']],
  match: [[100, 'spoken for'], [50, 'courting'], [0, 'hoping']],
  debt: [[0, 'owed']],
  secret: [[100, 'out'], [60, 'pressing'], [0, 'kept']],
  grief: [[60, 'raw'], [20, 'aching'], [0, 'eased']],
});

// The words of a household's state, best first.
export const STANDING = Object.freeze(['comfortable', 'getting by', 'struggling', 'desperate']);
