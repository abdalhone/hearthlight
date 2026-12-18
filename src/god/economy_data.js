// Jobs and the village economy (god game, step 8; DESIGN §50; docs/LORE.md §5 "Its economy").
// Pure data: the goods and their prices, the trades (every working person's day as a chain of
// steps), the places work is done (the coppice stands, the field, the lake...), rent and dues,
// and what a person can choose when a step fails or a decision comes. The game runs all of it
// by rules (economy.js); Claude only chooses among these options and gives the words.
//
// Units: food is a day's meals for one, wood a day's firewood for a house, ale a meal-and-mug at
// the Kettle, candles one candle, the rest one piece. Prices are in coin.

// The goods. base: the usual price; target: the stock at which the price is the usual one.
export const GOODS = Object.freeze({
  wood: { name: 'wood', base: 1, target: 50, word: 'wood' },
  food: { name: 'food', base: 1, target: 120, word: 'food' },
  tools: { pl: true, name: 'tools', base: 8, target: 8, word: 'tools' },
  cloth: { name: 'cloth', base: 5, target: 10, word: 'cloth' },
  candles: { pl: true, name: 'candles', base: 0.5, target: 40, word: 'candles' },
  fish: { name: 'fish', base: 0.8, target: 24, word: 'fish' },
  herbs: { pl: true, name: 'herbs', base: 2, target: 12, word: 'herbs' },
  ale: { pl: true, name: 'ale', base: 1, target: 24, word: 'ale and meals' },
});
export const GOOD_IDS = Object.freeze(Object.keys(GOODS));

export const WHOLESALE = 0.8; // a buyer pays this share of the day's price to the one who sells
export const PRICE_MIN = 0.45; // the price never falls below this share of the usual...
export const PRICE_MAX = 3; // ...or rises above this many times it
export const PRICE_FELL = 0.7; // below this share of the usual, a seller stops and thinks
export const PRICE_DEAR = 1.3; // above it a good is dear (a seller may work longer)

// What the rest of the vale does each morning (the other flames, the carters from Saltmere, the
// Kettle's travellers): it brings some of each good to market and takes some away. The people
// the game shows make the difference, so their bad week moves the price.
export const BACKGROUND = Object.freeze({
  wood: { supply: 13, demand: 2 },
  food: { supply: 31, demand: 6 },
  tools: { supply: 0.2, demand: 1.2 },
  cloth: { supply: 0.3, demand: 1.1 },
  candles: { supply: 2, demand: 8 },
  fish: { supply: 1, demand: 1.4 },
  herbs: { supply: 0.2, demand: 2.2 },
  ale: { supply: 0, demand: 11 },
});

// Where work is done. Stands of trees grow back slowly (the near coppice inside the ward, the far
// one out in the hem); the field, the lake, the hives, the herb-banks, the deer, the quarry's ore
// and the dye-plants refill each morning up to their most. `beyond`: outside the bell-reach (a
// raid or Greyjaw's pack can close the way).
export const PLACES = Object.freeze({
  near_coppice: { name: 'the near coppice', loc: 'whisperwood', tile: [72, 36], kind: 'trees', start: 10, max: 12, regrow: 2.2, beyond: false },
  far_coppice: { name: 'the far coppice, out in the hem', loc: 'whisperwood', tile: [60, 22], kind: 'trees', start: 12, max: 14, regrow: 1.6, beyond: true },
  // Fix round 3 (§56.3): when both coppices are cut out, the near wilds past the wood's north edge.
  wild_stand: { name: 'the near wilds past the wood’s north edge', loc: 'whisperwood', tile: [61, -4], kind: 'trees', start: 14, max: 16, regrow: 1.4, beyond: true },
  reed_field: { name: 'the Reed field', loc: 'reed_farm', tile: [36, 60], kind: 'crop', start: 40, max: 60, regrow: 6, beyond: false },
  lake: { name: 'Mirror Lake', loc: 'mirror_lake', tile: [112, 50], kind: 'fish', start: 30, max: 40, regrow: 5, beyond: false },
  hives: { name: 'the hives', loc: 'wenna_hives', tile: [90, 34], kind: 'honey', start: 10, max: 14, regrow: 1.6, beyond: false },
  herb_banks: { name: 'the herb-banks at the wood’s edge', loc: 'whisperwood', tile: [84, 38], kind: 'herbs', start: 10, max: 14, regrow: 2.4, beyond: false },
  deep_wood: { name: 'the deep wood', loc: 'whisperwood', tile: [76, 18], kind: 'game', start: 12, max: 16, regrow: 3, beyond: true },
  quarry: { name: 'the quarry’s ore', loc: 'stonecut_quarry', tile: [18, 18], kind: 'ore', start: 10, max: 14, regrow: 1.2, beyond: true },
  dye_beds: { name: 'the dye-beds', loc: 'dye_cottage', tile: [121, 80], kind: 'dye', start: 6, max: 8, regrow: 1, beyond: false },
});

// The trades. Each working person's day (economy.js turns it into steps):
//   kind     gather (take from a place, sell) | make (buy what the work needs, make, sell) |
//            serve (the Kettle: cook and serve the common room) | keep (the shop) |
//            wage (the watch, the Reeve, the chapel: paid by the Moot)
//   tool     what they take from home (it must be in the house: h.store.tools or things); toolAt:
//            the household it is kept in, when not their own (Wys's spear is at the guardhouse)
//   place    PLACES id (gather), or the location they work at; far: where to go when it is empty
//   good/out the goods and how many on a good day; uses: { good: n } bought for the work
//   buyers   who buys, in order (they must really be there); 'common_room' for the Kettle
//   outdoor  rain stops it; dangerous: never a child's work
//   alt      something else they could make and sell when theirs will not sell
export const TRADES = Object.freeze({
  oswin: { trade: 'woodcutter', kind: 'gather', tool: 'the felling axe', place: 'near_coppice', far: 'far_coppice', stands: ['near_coppice', 'far_coppice', 'wild_stand'], take: 2.5, good: 'wood', per: 3.5, buyers: ['garrick', 'elda'], outdoor: true, dangerous: true, alt: { good: 'food', out: 2, what: 'mushrooms and hazelnuts from the wood' }, verb: 'cutting wood', where: 'the coppice' },
  tobias: { trade: 'farmer', kind: 'gather', tool: 'the pitchfork', place: 'reed_field', take: 5, good: 'food', per: 1, buyers: ['elda', 'garrick'], outdoor: true, dangerous: false, alt: { good: 'wood', out: 2, what: 'hedge-wood from the field edge' }, verb: 'harvesting', where: 'the field' },
  corran: { trade: 'fisherman', kind: 'gather', tool: 'nets', place: 'lake', take: 4, good: 'fish', per: 1, buyers: ['elda', 'garrick'], outdoor: true, dangerous: true, alt: { good: 'food', out: 1, what: 'eels from under the dock' }, verb: 'fishing', where: 'the lake' },
  hess: { trade: 'hunter', kind: 'gather', tool: 'her bow', place: 'deep_wood', take: 3, good: 'food', per: 1, buyers: ['elda', 'garrick'], outdoor: true, dangerous: true, alt: { good: 'herbs', out: 1, what: 'roots she knows in the hem' }, verb: 'hunting', where: 'the deep wood' },
  wenna: { trade: 'beekeeper', kind: 'gather', tool: 'bee-skeps', place: 'hives', take: 1, good: 'food', per: 1, buyers: ['elda', 'garrick'], outdoor: true, dangerous: false, wax: true, verb: 'tending the bees', where: 'the hives' },
  mira: { trade: 'herbalist', kind: 'gather', tool: 'drying racks', place: 'herb_banks', take: 2, good: 'herbs', per: 1.2, buyers: ['garrick'], outdoor: true, dangerous: false, alt: { good: 'candles', out: 2, what: 'rush-lights' }, verb: 'gathering herbs', where: 'the herb-banks' },
  bram: { trade: 'smith', kind: 'make', tool: 'the anvil', at: 'smithy', ore: 'quarry', uses: { wood: 3 }, good: 'tools', out: 0.8, buyers: ['garrick'], dangerous: true, verb: 'at the forge', where: 'the forge' },
  tilly: { trade: 'smith’s apprentice', kind: 'make', tool: 'Tilly’s first tongs', at: 'smithy', ore: 'quarry', uses: { wood: 1 }, good: 'tools', out: 0.3, buyers: ['garrick'], dangerous: true, verb: 'at the forge with Bram', where: 'the forge' },
  hobb: { trade: 'chandler', kind: 'make', tool: 'candle moulds', at: 'chandlery', waxFrom: 'wenna', good: 'candles', out: 10, buyers: ['aveline', 'garrick'], dangerous: false, verb: 'dipping candles', where: 'the chandlery' },
  sabeth: { trade: 'dyer', kind: 'gather', tool: 'the dye-vats', place: 'dye_beds', take: 1, good: 'cloth', per: 0.8, buyers: ['garrick'], outdoor: false, dangerous: false, alt: { good: 'candles', out: 2, what: 'mended things for neighbours' }, verb: 'dyeing cloth', where: 'the vats' },
  elda: { trade: 'innkeeper', kind: 'serve', tool: 'the great kettle', at: 'ember_kettle', uses: { food: 4, fish: 3, wood: 2 }, good: 'ale', out: 12, buyers: ['common_room'], dangerous: false, verb: 'cooking at the Kettle', where: 'the Kettle' },
  garrick: { trade: 'merchant', kind: 'keep', tool: 'the scales', at: 'general_store', dangerous: false, verb: 'keeping the shop', where: 'the shop' },
  rowan: { trade: 'captain of the watch', kind: 'wage', tool: 'the whistle', at: 'town_square', wage: 2.5, dangerous: true, verb: 'on watch', where: 'the square' },
  wys: { trade: 'watchman', kind: 'wage', tool: 'the watch’s spears', toolAt: 'vale', at: 'town_square', wage: 3, dangerous: true, verb: 'on watch', where: 'the square' },
  alder: { trade: 'Reeve', kind: 'wage', tool: 'the Moot’s ledgers', at: 'ashby_house', wage: 2, dangerous: false, collects: true, verb: 'at the ledgers', where: 'the ledgers' },
  aveline: { trade: 'keeper of the chapel', kind: 'wage', tool: 'the dusk bell’s rope', at: 'chapel', wage: 2.5, dangerous: false, verb: 'keeping the chapel', where: 'the chapel' },
});

// What else a household earns that is nobody's chain (Nan Pike's loom, the Holloways' barrels,
// old Tolley's thatching, Petra's midwifery fees): a day's coin, by rules.
export const OTHER_INCOME = Object.freeze({ pike: 4, holloway: 4, tolley: 1, ashby: 1 });

// Rent each week to whoever owns the house (a household id, or 'moot'), and the Moot's dues: one
// coin a week from every flame that keeps its own roof. The Moot pays the watch, the Reeve and
// the chapel, and takes tolls and the other flames' dues besides (MOOT_IN a day).
export const RENT = Object.freeze({ fennick: { to: 'moot', coin: 6 }, pike: { to: 'ashby', coin: 7 }, tolley: { to: 'hale', coin: 7 } });
export const DUES = 1;
export const DUES_EVERY = 7; // rent and dues fall on every 7th day
export const MOOT_START = 70;
export const MOOT_IN = 9;

// Children are never given dangerous work. A child may be sent to learn a safe trade.
export const SAFE_APPRENTICE = Object.freeze({ sabeth: 'the dye-vats', hobb: 'the chandlery', elda: 'the Kettle kitchen', mira: 'the herb shop' });

// Why a step fails, in words.
export const CAUSES = Object.freeze({
  no_tool: 'the tool is not at home',
  no_trees: 'no trees left standing',
  no_resource: 'nothing there to take',
  weather: 'the rain',
  road_closed: 'the road is closed',
  pack: 'Greyjaw’s pack is in the wood',
  no_input: 'nothing to work with',
  buyer_away: 'the buyer is not there',
  cant_pay: 'the buyer cannot pay',
  price_fell: 'the price has fallen',
  no_wage: 'the Moot’s chest is empty',
  shop_shut: 'the shop is shut',
  no_food: 'no food to buy',
  no_coin: 'not enough coin',
  rent: 'the rent is due and the purse is short',
  failing: 'the work has failed too many days',
  dear: 'the price is high',
});

// What a person can choose, by cause (the game turns each into steps).
export const OPTIONS = Object.freeze({
  no_tool: ['borrow one', 'get it back', 'wait'],
  no_trees: ['find out why', 'go farther', 'sell something else', 'wait'],
  no_resource: ['find out why', 'go farther', 'sell something else', 'wait', 'ask the god'],
  weather: ['wait for it to pass', 'work in the wet', 'mend at home'],
  road_closed: ['wait', 'sell something else', 'ask the watch'],
  pack: ['wait', 'go farther', 'sell something else', 'ask the god'],
  no_input: ['buy what there is', 'fetch it myself', 'wait'],
  buyer_away: ['sell to someone else', 'wait for them', 'hold the goods', 'find out why'],
  cant_pay: ['sell to someone else', 'give credit', 'hold the goods'],
  price_fell: ['sell anyway', 'hold the goods', 'sell something else', 'find out why'],
  no_wage: ['work anyway', 'ask the Reeve', 'wait'],
  shop_shut: ['wait', 'find out why'],
  no_food: ['ask a neighbour', 'go to the farm', 'ask the god'],
  no_coin: ['ask a neighbour', 'take on a debt', 'sell the family’s things', 'go without'],
  // Decision points (not failures).
  rent: ['take on a debt', 'sell the family’s things', 'ask for time', 'ask the god'],
  failing: ['go on', 'take a second job', 'change trade'],
  dear: ['work longer', 'as usual'],
  apprentice: ['send the child to learn', 'keep the child home'],
});
