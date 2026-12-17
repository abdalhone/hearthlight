// Building (god game, step 9; DESIGN §52.2). Public words only; the rules are in building.js.

// What each kind of project is, what it needs and how it rises. `w`, `h`: the footprint in
// tiles (walls included). `wood`, `stone`, `thatch`: materials. `work`: builder-days a stage.
export const KINDS = Object.freeze({
  house: { name: 'a new house', w: 7, h: 7, wood: 30, stone: 16, thatch: 10, coin: 6, stages: ['marked', 'frame', 'walls', 'roof'], work: [1, 3, 4, 3], beds: 3 },
  rebuild: { name: 'the burned house rebuilt', wood: 22, stone: 0, thatch: 10, coin: 4, stages: ['cleared', 'frame', 'roof'], work: [1, 3, 3] },
  repair: { name: 'the roof mended', wood: 6, stone: 0, thatch: 5, coin: 0, stages: ['roof'], work: [1.5] },
  shed: { name: 'a shed', w: 4, h: 4, wood: 12, stone: 0, thatch: 4, coin: 0, stages: ['marked', 'frame', 'walls', 'roof'], work: [0.5, 1, 1.5, 1], beds: 0 },
  field: { name: 'a new field', w: 6, h: 5, wood: 4, stone: 0, thatch: 0, coin: 0, stages: ['marked', 'dug', 'sown'], work: [0.5, 2, 1.5] },
  statue: { name: 'a statue for the stones', w: 1, h: 1, wood: 2, stone: 10, thatch: 0, coin: 0, stages: ['marked', 'carved', 'raised'], work: [0.5, 2.5, 1] },
  shrine: { name: 'the stones raised again', wood: 6, stone: 14, thatch: 0, coin: 0, stages: ['cleared', 'raised', 'kindled'], work: [1, 3, 1] },
});

export const STAGE_WORDS = Object.freeze({
  planned: 'planned',
  marked: 'marked ground',
  cleared: 'ground cleared',
  frame: 'the frame up',
  walls: 'walls up',
  roof: 'the roof on',
  dug: 'dug',
  sown: 'sown',
  carved: 'carved',
  raised: 'raised',
  kindled: 'kindled',
  done: 'finished',
});

// The chain a project runs (by rules; each step can fail for a real reason).
export const STEPS = Object.freeze(['land', 'coin', 'wood', 'stone', 'thatch', 'hands', 'build', 'move']);
export const STEP_WORDS = Object.freeze({ land: 'find free land', coin: 'put the coin together', wood: 'buy wood', stone: 'fetch stone from the quarry', thatch: 'buy thatch', hands: 'find builders', build: 'build', move: 'move in' });

// Why a step stops (each real in the world) and what they may choose then.
export const CAUSES = Object.freeze({
  no_land: 'no free land near the village',
  land_taken: 'the ground they marked is taken',
  no_coin: 'not enough coin',
  no_wood: 'no wood for sale',
  no_stone: 'the quarry is not safe',
  no_thatch: 'no thatch to be had',
  no_hands: 'nobody free to build',
  builder_hurt: 'the builder is hurt or away',
  rain: 'rain',
  raid: 'a raid',
  flames: 'the Wellstone can bear no more flames',
});

export const OPTIONS = Object.freeze({
  no_land: ['build_farther', 'share_roof', 'ask_moot', 'wait'],
  land_taken: ['build_farther', 'ask_moot', 'wait'],
  no_coin: ['borrow_kin', 'ask_moot', 'build_smaller', 'ask_god', 'wait'],
  no_wood: ['fetch_wood', 'pay_dear', 'wait'],
  no_stone: ['go_anyway', 'timber_instead', 'wait'],
  no_thatch: ['straw_from_farm', 'wait'],
  no_hands: ['ask_neighbours', 'send_for_builder', 'work_alone', 'wait'],
  builder_hurt: ['ask_neighbours', 'send_for_builder', 'work_alone', 'wait'],
  rain: ['wait', 'work_anyway'],
  raid: ['wait', 'stand_guard'],
  flames: ['share_roof', 'ask_moot', 'leave_vale'],
});

export const OPTION_WORDS = Object.freeze({
  build_farther: 'build farther out, at the edge',
  share_roof: 'share a roof with kin for now',
  ask_moot: 'ask the Moot',
  borrow_kin: 'borrow from kin',
  build_smaller: 'build smaller',
  ask_god: 'ask at the stones',
  fetch_wood: 'cut the wood ourselves',
  pay_dear: 'pay what it costs',
  go_anyway: 'go to the quarry anyway',
  timber_instead: 'build in timber instead',
  straw_from_farm: 'buy straw from Reed Farm',
  ask_neighbours: 'ask the neighbours to help',
  send_for_builder: 'send for a builder from Brightwater',
  work_alone: 'work on alone, slower',
  work_anyway: 'work on in the wet',
  stand_guard: 'stand guard by the site',
  leave_vale: 'go down to Brightwater',
  wait: 'wait',
});

export const PRICES = Object.freeze({ stone: 0, thatch: 0.6, wage: 2 }); // thatch from the Tolleys a bundle; a helper's day
export const CALLS_PER_DAY = 4; // building's Claude calls a day (shared minds budget)
export const THINKS_PER_DAY = 2; // stops to think a project a day
export const FLAMES_START = 38; // LORE §5: thirty-eight family flames burn on the altar
export const FLAMES_BEAR = 41; // the Wellstone bears forty-one on its own
export const WORK_HOURS = [7, 16];
