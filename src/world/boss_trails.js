import { TILE } from '../core/constants.js';

// Bosses you can find (DESIGN §32.4, round 14: "the first boss, it's really hard to get.
// Before I didn't see any bosses. I just walked around and saw them."). Every boss now
// leaves a trail you can follow before you ever meet it:
//   - people talk: the villagers who would know say so ("Heard anything out there?");
//   - the notice board warns of three of them from the first morning;
//   - the world shows it: slime smears up the quarry trail, claw-scored trunks on the
//     way to the den, the bandits' toll board on the shore trail, the dock that thrums at
//     night, bones scattered at the ruins gate (look at one and you know what it means);
//   - and once you have heard of a boss it has a mark on your map (ui/world_map.js), the
//     first one (the Mother of Slimes, the nearest and the slowest) from the first day.
// The hearing itself lives in game.travel (travel.js: hear / known); this module holds
// what is said and where the signs stand, and decides when a boss becomes known.

export const FIRST_BOSS = 'mother_of_slimes';

export const TRAILS = {
  mother_of_slimes: {
    name: 'The Mother of Slimes',
    where: "the deepest rain-pool in Stonecut Quarry, up the quarry trail from Reed Farm",
    place: 'stonecut_quarry',
    signs: [
      [30, 51],
      [28, 42],
      [26, 34],
      [22, 25],
    ],
    sign: { objType: 'trail_slime', name: 'Slime trail', text: "A smear of glistening slime as wide as a cart, dragged up the quarry trail and back. Whatever made it is far bigger than the slimes in the shallows. It came from the quarry's deepest rain-pool." },
    tellers: {
      tilly: "There's a SLIME in the quarry the size of a CART. I named it the Mother. The deepest pool, up the trail past the farm. Da won't let me go.",
      bram: "Hmph. Something big in the quarry's deep pool. Ate my ore-cart's wheel. The quarry trail, past Reed Farm.",
      tansy: "Slime trails on the quarry trail every morning now. Big ones. Up past our north field. Dad says don't. I say don't too.",
      tobias: "Something drags itself down from the quarry at night and back by morning. You can see the trail it leaves. I don't go up there any more.",
    },
  },
  varek: {
    name: 'Varek One-Eye',
    where: "the bandit camp on the hill north-east of Mirror Lake, up the shore trail past the dock",
    place: 'bandit_camp',
    signs: [[118, 37]],
    sign: { objType: 'sign', name: 'Toll board', text: 'A board nailed to a pine on the shore trail, in a careful hand: "TOLL. Pay at the hill. No one is hurt who pays." Under it, a knot of grey wool. The camp is up the trail, on the hill above the lake.' },
    tellers: {
      rowan: "Varek One-Eye and his crew. The camp's on the hill north-east of the lake, up the shore trail past Corran's dock. Do not go up there on your own.",
      wys: 'The bandits! On the hill past the lake! I have their camp circled on the map. Three times. Citizen.',
      garrick: "The toll on the hill. Polite robbery, but robbery. Their camp's up the shore trail, past the dock. One eye, that one, and he never misses with it.",
      elda: "Rowan's bandits are up on the hill past the lake, love. They come down for the road, not for us. So far.",
    },
  },
  greyjaw: {
    name: 'Greyjaw',
    where: 'a den in the deep wood north of Berry Hollow, in Whisperwood; it hunts only after dark',
    place: 'whisperwood',
    signs: [
      [103, 18],
      [100, 12],
    ],
    sign: { objType: 'trail_claws', name: 'Scored trunk', text: "Four claw-gouges in the bark, higher than your head, and grey hair caught in the sap. Something marks this trail as its own. The marks run north, toward a den past Berry Hollow. Hess says it only hunts after dark." },
    tellers: {
      hess: "A grey wolf, big as a pony. Its den's in the deep wood north of Berry Hollow. Only hunts after dark. Its claw marks are on the trees along the trail; read them and turn round.",
      tobias: "Lost two ewes this month. Hess says it's the grey one, up past Berry Hollow. Comes out at night.",
      rowan: "Hess has a grey wolf north of Berry Hollow. If she says it's big, it's big. Not at night.",
      pip: "There's a WOLF in the wood that's as big as a HORSE and it's grey and it only comes out at NIGHT. Hess saw it. North of the berry bushes.",
    },
  },
  lakes_hum: {
    name: "The Lake's Hum",
    where: 'under the island in the middle of Mirror Lake, off the end of the dock',
    place: 'mirror_lake',
    signs: [[121, 51]],
    sign: { objType: 'trail_hum', name: 'Humming planks', text: 'The end of the dock thrums under your boots, a note too low to hear, only feel. It comes from the water round the island, and the fish have gone from it.' },
    tellers: {
      corran: "Lake's been humming at night. Round the island. Fish won't bite within a cast of it. Something's down there.",
      elda: "Corran says the lake hums round the island at night. Corran says a lot of things. But he's stopped fishing there.",
      pip: 'The lake SINGS at night! By the island! Corran says don\'t listen. I listened.',
      mira: "The lake-wort by the island has gone black at the roots. Something in the water there is wrong.",
    },
  },
  bone_warden: {
    name: 'The Bone Warden',
    where: "the lower hall of the Sunken Ruins, south-west of Reed Farm, behind the iron-bound gate",
    place: 'sunken_ruins',
    signs: [
      [21, 89],
      [28, 90],
    ],
    sign: { objType: 'trail_bones', name: 'Scattered bones', text: "Bones by the ruins gate, old and dry, and some not so old. Things walk in the ruins' halls, and something at the bottom of the stair keeps them walking." },
    tellers: {
      aveline: 'The Sunken Ruins. Things walk the lower hall, and something at the bottom of the stair keeps them walking. The gate is south-west of the farm. Not after dark.',
      mira: "Skeletons in the ruins, and something below them. Aveline won't say what. South-west of the farm, by the marsh.",
      petra: "The ruins, duckling. South-west, past the farm. They took Maren. Something at the bottom keeps the dead on their feet.",
    },
  },
  // Round 16 (DESIGN §41.2): the three great ones of the wider world. Their signs stand out
  // there, along each one's own track (wilds.js bossSites places them; worldgen.js only the
  // vale's), past a warning post where the track leaves the road.
  hollow_stag: {
    name: 'The Hollow Stag',
    where: 'the Rime Hollow, high in the deep Whisperwood, down a track west off the Crown path below the treeline',
    place: 'rime_hollow',
    signs: [
      [59, -121],
      [53, -123],
    ],
    sign: { objType: 'trail_claws', name: 'Rimed trunk', text: 'Bark stripped from a pine in long pale strokes, higher than your head, and the wood under it white with rime on a dry day. Antlers did that. The cold comes from further west, down the track.' },
    tellers: {
      hess: "There's a white stag in the high wood, west off the Crown path below the treeline, where the hollow wind comes down. It isn't a stag. It's the wind with legs on. I blazed the turning. Read the blaze and keep walking up.",
      mira: "The herbs in the high wood west of the Crown path come down frostbitten in the middle of a dry week. Hess says it's the white stag's hollow. I don't pick there any more.",
      tansy: "Hess showed me the white stag's hollow from the Crown path. We didn't go down the track. The cold came up it to meet us. I'm not scared, I'm cold.",
      wenna: "Hess says a hollow wind has stood up in the high wood and walks about as a stag. Keep your flame lit, child. That wind took enough of ours.",
    },
  },
  storm_echo: {
    name: 'The Thundercrown',
    where: 'Bell Hill, a bald hill in the pines east of the Owlsend track, north of the Cinderwick fork',
    place: 'bell_hill',
    signs: [
      [203, -39],
      [209, -41],
    ],
    sign: { objType: 'standing_stone', variant: 'broken', name: 'Scorched stone', text: 'A stone of some old ring, rolled down off the hill. One face is scorched black in a star, and the pine needles round it are burned to the ground in a circle. Up the track the air smells like a struck flint.' },
    tellers: {
      corran: "North of the fork there's a bell that rings on a hill with no wind and no ringer. Carters heard it on clear nights. Then the lightning came down where it rang. They go round by Brightwater now.",
      garrick: "Two of the Cinderwick carters lost horses to lightning off a hill east of the Owlsend track, under a clear sky. They say a bell rang first. I've stopped asking them to come that way.",
      tilly: 'There is a BELL on a hill past the fork that rings by ITSELF and the lightning comes down. Da says it is Lanternwright work. I want to see how it hangs on nothing.',
      aveline: "The old teaching speaks of Lanternwright bells hung in rings of stone to catch the thunder. The carters say one rings on a hill past the fork. Some of their work outlives its reasons.",
    },
  },
  iron_shepherd: {
    name: 'The Iron Shepherd',
    where: "the Broken Fold, at the east end of the far fields, down a drovers' track from the King's Road past the bridge",
    place: 'broken_fold',
    signs: [
      [192, 96],
      [208, 103],
    ],
    sign: { objType: 'standing_stone', variant: 'broken', name: 'Struck stone', text: 'A field stone with a bright gouge across it, as if struck with a blade taller than a man. Rust flakes lie in the grass, and round prints, each the size of a shield, go east along the track and come back again.' },
    tellers: {
      bram: "There's iron walking in the far fields, east past the bridge. Forgesung, older than any smith I know of, and it rings when it moves. It keeps a broken waystone. It doesn't want company.",
      hobb: "There's a waystone at the end of the far fields older than the King's Road, broken in two. Something walks round it now, Bram says, like a shepherd round a fold. A stone should be kept. Not like that.",
      tobias: "The old drovers took sheep across the far fields to a fold by a broken stone. Nobody drives there now. Something iron walks a ring round that stone and lets nothing in.",
      garrick: "The drovers' track off the east road ends at a broken waystone and a walking heap of iron. Don't sell it scrap, don't sell it anything. Just don't go.",
    },
  },
};

// What villagers say of the roads beyond the vale (once they have told you their boss).
export const ROAD_TALK = {
  garrick: "West, the King's Road runs past a dead waystone and the Long Mile, which still burns, to a fork: Saltmere one way, Brindlecombe the other. East it bends round the lake to the Cinderwick fork. Mind the hill above it.",
  hess: "The Crown path starts at the heart of Whisperwood and climbs a day and a half to the ring. Camp at the treeline, by the tarn; my lean-to's still there. Not at night. Not without a candle.",
  petra: "Brindlecombe. A day and a half west, past the fork. Doors still open. Don't go in the houses, duckling. Or do, and come back and tell me.",
  sabeth: 'Brindlecombe. West, past the Long Mile, up the old lane at the fork. I have not been back. I will not go back.',
  hobb: "The waystones. One in three still burns. The Long Mile does, west, and the fork's, east; you can sleep under those. The one a mile out was dead till Lyra lit it.",
  corran: "Road round the lake goes up to the fork. Carters sleep under the burning stone there. North of it, the Owlsend track. Nobody's come down it since midsummer.",
  rowan: "Past the fork the bandits watch both roads from a lookout on the hill. If you go east, go by day.",
  elda: "Carters from Cinderwick used to stop at the fork and come on here for supper. The oil track's buried now. I miss the gossip.",
  alder: "Brindlecombe is a dead village. There is nothing there for you. Leave it.",
  tobias: "The road west's bad past the ford. Turned boars on the heath. I'd not go without Hess.",
  tansy: "Hess took me to the Long Mile once. The stone burns. You can feel it on your face. Then we came straight back.",
  wenna: 'The mountain gives and the mountain takes, and it never gives for nothing. That is all I will say of the Hollowcrown.',
  bram: "Cinderwick oil. Best there is. The track's buried in shale since spring, east past the fork.",
  aveline: 'The Crown Ring is where they found you. Lyra and Hess. Up the Crown path, above the trees. Nine stones.',
  wys: 'There is a LOOKOUT on the hill above the fork. I have marked it. On the map. Citizen.',
  mira: 'Moonpetals grow at a marker stone up the Crown path, in the deep wood. Bring me some, if you go.',
  pip: 'The Crown Ring is where you FELL OUT OF THE SKY. Tilly says. It\'s up the mountain. Can I come?',
  tilly: "Cinderwick's got a fire that's been burning two hundred years. TWO HUNDRED. East past the fork. I'm going one day.",
};

// Every boss's arena center in world px (worldgen's spawns.bosses, else the boss def).
export function bossPoint(game, id) {
  const w = game?.spawns?.bosses?.[id] || game?.world?.spawns?.bosses?.[id];
  if (w?.center) return { x: w.center.x, y: w.center.y };
  try {
    const a = game?.bosses?.arenaFor?.(id);
    if (a) return { x: a.x, y: a.y };
  } catch {
    /* no boss manager */
  }
  return null;
}

// Map marks for the bosses you have heard of.
export function bossMarks(game) {
  const t = game?.travel;
  if (!t) return [];
  const out = [];
  for (const id of Object.keys(TRAILS)) {
    if (!t.known(id)) continue;
    const pt = bossPoint(game, id);
    if (!pt) continue;
    const slain = !!(game.bosses?.isDefeated?.(id) || game.flags?.[`boss_${id}_defeated`] || game.flags?.[`${id}_defeated`]);
    out.push({ kind: 'boss', id, x: pt.x, y: pt.y, label: TRAILS[id].name, slain });
  }
  return out;
}

// The trail signs the world builds into the vale (worldgen.js calls this).
export function trailSigns() {
  const out = [];
  for (const [boss, T] of Object.entries(TRAILS)) {
    T.signs.forEach(([tx, ty], k) => out.push({ boss, tx, ty, id: `trail_${boss}_${k + 1}`, ...T.sign }));
  }
  return out;
}

// The rumor a villager tells when asked "Heard anything out there?": the first boss of
// theirs you have not heard of (and it goes on your map), else the roads beyond the vale.
export function rumorFor(game, npcId) {
  const t = game?.travel;
  for (const [id, T] of Object.entries(TRAILS)) {
    const line = T.tellers[npcId];
    if (!line || t?.known(id)) continue;
    t?.hear(id, npcId);
    return { lines: [line, `(Marked on your map: ${T.name}.)`], boss: id };
  }
  if (ROAD_TALK[npcId]) return { lines: [ROAD_TALK[npcId]], boss: null };
  for (const [id, T] of Object.entries(TRAILS)) if (T.tellers[npcId]) return { lines: [T.tellers[npcId]], boss: id };
  return null;
}

export function hasRumor(npcId) {
  return !!ROAD_TALK[npcId] || Object.values(TRAILS).some((T) => !!T.tellers[npcId]);
}

// Hooks into the world's events: what you read and look at, missions offered, places
// seen. Installed by travel.js's plugin.
export function onTrailEvent(game, type, p) {
  const t = game?.travel;
  if (!t) return;
  if (type === 'object_looked' || type === 'sign_read') {
    const o = p?.obj || p?.sign;
    if (!o) return;
    if (o.trailBoss && t.hear(o.trailBoss, 'sign')) note(game, o.trailBoss);
    // The notice board warns of the quarry pools, the camp and the ruins.
    if (o.id === 'notice_board') {
      let n = 0;
      for (const id of ['mother_of_slimes', 'varek', 'bone_warden']) if (t.hear(id, 'board')) n++;
      if (n) toast(game, 'Marked on your map: what the notice board warns of (N, or Menu → Map).');
    }
  } else if (type === 'mission_offered' || type === 'mission_accepted') {
    const m = game.missions?.get?.(p?.id || p?.mission?.id);
    for (const o of m?.objectives || []) {
      const tg = String(o.target || '');
      if (tg.startsWith('boss:') && t.hear(tg.slice(5), 'mission')) note(game, tg.slice(5));
    }
  } else if (type === 'mission_completed') {
    // After the first lesson the village starts talking about the Mother of Slimes.
    if ((p?.id || p?.mission?.id) === 'first_spark' && t.hear(FIRST_BOSS, 'village')) note(game, FIRST_BOSS, true);
  }
}

// Seeing an arena from close by is hearing of it too (every half second or so).
export function checkSight(game) {
  const t = game?.travel;
  const pl = game?.player;
  if (!t || !pl) return;
  for (const id of Object.keys(TRAILS)) {
    if (t.known(id)) continue;
    const pt = bossPoint(game, id);
    if (pt && Math.hypot(pt.x - pl.x, pt.y - pl.y) < 14 * TILE && t.hear(id, 'seen')) note(game, id);
  }
}

// One running notice per boss (round 16): its key is the one the warning before its arena
// uses (bosses/manager.js warnApproach), so on a phone, where notices wait their turn, the
// warning takes this one's place at once instead of queueing behind it.
export const bossNoticeKey = (id) => `boss:${id}`;

function note(game, id, first = false) {
  const T = TRAILS[id];
  if (!T) return;
  // The warning before its arena (manager.warnApproach) may be up under this key already: a
  // stranger who walks up the track unannounced is warned at nine tiles and sees the clearing
  // at six. The mark then waits its turn as a notice of its own and never takes the warning's
  // words off the screen (round 16 merge, DESIGN §41.0).
  const key = bossNoticeKey(id);
  const warned = (game?.ui?.toasts?.items || []).some((t) => t && t.key === key && !t.leaving && t.kind === 'warn');
  toast(game, first ? `The village is talking about ${T.name}: ${T.where}. Marked on your map.` : `Marked on your map: ${T.name}, ${T.where}.`, warned ? { title: T.name } : { key, title: T.name });
}

function toast(game, text, opts) {
  try {
    game.ui?.toast?.(text, 'quest', opts);
  } catch {
    /* ui optional */
  }
}
