// New people in the god's village (god game, step 9; DESIGN §52.1, §52.3): a baby born to a
// couple, a foundling taken in, a newcomer from the wider world. Each is a real villager (an
// NPC with a profile the game makes), placed at their household's house, saved by the module
// that made them (births or growth) and made again on load. They grow older with the calendar
// (calendar.born) and change their days and their looks with their life stage: a baby sleeps in
// its cradle, a small child stays home, a child plays about the lanes, a grown one keeps a day of
// their own. Babies and children are minors to every system (people.js isMinor): never
// killable, empowered, sacrificed, offered, sent, taken, possessed or put in a fight.
//
//   makeProfile(spec)        a profile from { id, name, sex, age, home, role, looks, parents, kind }
//   placePerson(game, prof)  the NPC in the world at their home (or the given spot) -> entity
//   ageFrom(born, day, Y)    a person's age on `day`, born on day `born` in a Y-day year
//   stageFor(age)            'baby' 0–1, 'small' 2–4, then people.js's stages
//   refreshPerson(game, e, rec)  age, schedule and looks for today (called each morning)

import { ensureCharacter } from '../art/characters_art.js';
import { NPC, ensureVillagers } from '../entities/npc.js';
import { LOOKS } from './births_data.js';

export function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const pick = (list, n) => list[n % list.length];

// A person's age on `day`, born on day `born` (a year of Y days; the birthday is the day of the
// year they were born on, as the calendar counts it).
export function ageFrom(born, day, Y = 12) {
  if (!Number.isFinite(born) || !Number.isFinite(day) || day <= born) return 0;
  return Math.floor((day - born) / Math.max(1, Y));
}

export function stageFor(age) {
  if (!Number.isFinite(age)) return 'adult';
  if (age < 2) return 'baby';
  if (age < 5) return 'small';
  if (age < 13) return 'child';
  if (age < 16) return 'teen';
  if (age < 65) return 'adult';
  return age < 80 ? 'elder' : 'frail';
}

const STAGE_WORDS = Object.freeze({ baby: 'baby', small: 'small child', child: 'child', teen: 'youth', adult: 'grown', elder: 'elder', frail: 'elder' });
export function stageWord(age) {
  return STAGE_WORDS[stageFor(age)];
}

// Their day by life stage. `home` is their household's house (a location id).
export function scheduleFor(stage, home, rec = {}) {
  // A baby sleeps in the cradle, and is awake in someone's arms in the evening (fix round 3).
  if (stage === 'baby') {
    return [
      { from: 0, to: 12, activity: 'sleep', at: home },
      { from: 12, to: 13.5, activity: 'rest', at: home, doing: 'awake for a feed, in someone’s arms' },
      { from: 13.5, to: 18.5, activity: 'sleep', at: home },
      { from: 18.5, to: 20.5, activity: 'rest', at: home, doing: 'awake, in someone’s arms' },
      { from: 20.5, to: 24, activity: 'sleep', at: home },
    ];
  }
  if (stage === 'small') {
    return [
      { from: 0, to: 7.5, activity: 'sleep', at: home },
      { from: 7.5, to: 12, activity: 'rest', at: home, doing: 'playing on the floor at home' },
      { from: 12, to: 13, activity: 'eat', at: home },
      { from: 13, to: 15, activity: 'sleep', at: home },
      { from: 15, to: 19, activity: 'rest', at: home, doing: 'at home with the family' },
      { from: 19, to: 24, activity: 'sleep', at: home },
    ];
  }
  if (stage === 'child' || stage === 'teen') {
    return [
      { from: 0, to: 7.5, activity: 'sleep', at: home },
      { from: 7.5, to: 8.5, activity: 'eat', at: home },
      { from: 8.5, to: 12, activity: 'wander', at: 'town_square', doing: 'playing in the square' },
      { from: 12, to: 13, activity: 'eat', at: home },
      { from: 13, to: 16, activity: 'wander', at: 'hearthvale', doing: 'running about the lanes' },
      { from: 16, to: 18.5, activity: 'rest', at: home, doing: 'helping at home' },
      { from: 18.5, to: 19.5, activity: 'eat', at: home },
      { from: 19.5, to: 24, activity: 'sleep', at: home },
    ];
  }
  const work = rec.work || 'town_square';
  return [
    { from: 0, to: 6, activity: 'sleep', at: home },
    { from: 6, to: 7, activity: 'eat', at: home },
    { from: 7, to: 15.5, activity: rec.work ? 'work' : 'wander', at: work, doing: rec.doing || 'about the village' },
    { from: 15.5, to: 18, activity: 'rest', at: home },
    { from: 18, to: 19.5, activity: 'socialize', at: 'ember_kettle', doing: 'at the Kettle' },
    { from: 19.5, to: 21.5, activity: 'rest', at: home },
    { from: 21.5, to: 24, activity: 'sleep', at: home },
  ];
}

function buildFor(stage, sex) {
  if (stage === 'baby' || stage === 'small') return 'tiny';
  if (stage === 'child') return 'child';
  if (stage === 'teen') return 'teen';
  return sex === 'f' ? 'slim' : 'normal';
}

// Looks that run in the family (a parent's skin and hair), else the village's mix.
export function looksFor(id, sex, parents = [], game = null) {
  const n = hash(String(id));
  const ps = parents.map((p) => safe(() => game?.entities?.get?.(p)?.profile?.appearance, null)).filter(Boolean);
  const skin = ps.length ? ps[n % ps.length].skin || pick(LOOKS.skin, n) : pick(LOOKS.skin, n >> 3);
  const hair = ps.length ? ps[(n >> 2) % ps.length].hair || pick(LOOKS.hair, n) : pick(LOOKS.hair, n >> 5);
  return { skin, hair, cloth: pick(LOOKS.cloth, n >> 7), cloth2: pick(LOOKS.cloth, n >> 9), style: sex === 'f' ? pick(['long', 'braid', 'ponytail', 'bun', 'curly'], n >> 11) : pick(['short', 'curly', 'tufts', 'cropped', 'fringe'], n >> 11) };
}

export function appearanceFor(stage, sex, looks) {
  const small = stage === 'baby' || stage === 'small';
  return {
    skin: looks.skin,
    hair: looks.hair,
    hairStyle: small ? 'tufts' : looks.style,
    outfit: small ? 'tunic' : sex === 'f' && stage !== 'child' ? 'dress' : 'tunic',
    top: looks.cloth,
    bottom: looks.cloth2 === looks.cloth ? 'brown' : looks.cloth2,
    accent: 'leather',
    shoes: 'leather',
    held: 'none',
    build: buildFor(stage, sex),
    eyeStyle: small || stage === 'child' ? 'big' : undefined,
    blush: small || undefined,
  };
}

// The words a person the game made may say (a baby only babbles).
function linesFor(stage, rec) {
  if (stage === 'baby') return { day: ['Ba.', 'Mm-mm.'], night: ['…'], rain: ['…'] };
  if (stage === 'small') return { day: ['Look!', 'Mine!', 'Up! Up!'], night: ['Not sleepy.'], rain: ['Wet!'] };
  if (stage === 'child' || stage === 'teen') return { day: ['Race you to the well!', 'I saw a fox by the farm!', 'Mam says I can stay out till the bell.'], night: ['The bell went. Home.'], rain: ['Puddles!'] };
  return { day: rec.says || ['Good day.', 'Busy day.', 'Fair weather for it.'], night: ['Late. Home soon.'], rain: ['Wet again.'] };
}

export function makeProfile(spec) {
  const { id, name, sex = 'f', age = 0, home, kind = 'born' } = spec;
  const stage = stageFor(age);
  const looks = spec.looks || looksFor(id, sex, spec.parents || []);
  const fam = { parent: [...(spec.parents || [])], child: [], spouse: [...(spec.spouse || [])], sibling: [...(spec.siblings || [])], ward: [] };
  return {
    id,
    name,
    sex,
    made: kind, // 'born' | 'foundling' | 'newcomer' (step 9: a person the game made)
    role: spec.role || (stage === 'adult' || stage === 'elder' ? 'villager' : stageWord(age)),
    faction: 'villager',
    age,
    looks,
    appearance: appearanceFor(stage, sex, looks),
    personality: spec.personality || (stage === 'baby' ? 'A new baby of Hearthvale: sleeps, feeds, and holds a finger tight.' : 'A person of Hearthvale with a life of their own.'),
    traits: spec.traits || (stage === 'baby' ? ['new', 'small'] : ['steady', 'kind']),
    voice: spec.voice || 'Plain words.',
    home,
    work: spec.work || home,
    workDoing: spec.doing || null,
    startOpinion: 30,
    schedule: scheduleFor(stage, home, { work: spec.work, doing: spec.doing }),
    facts: spec.facts || [],
    likes: [],
    dislikes: [],
    greetings: stage === 'baby' ? ['…'] : ['Hello.', 'Morning.'],
    howAreYou: ['Well enough.'],
    farewells: ['Bye now.'],
    saysOutLoud: [],
    lines: linesFor(stage, spec),
    gift: { liked: ['Oh!'], neutral: ['Thanks.'], disliked: ['Hm.'] },
    chatter: ['{name}.'],
    pairs: {},
    sleepy: ['Mm…'],
    flee: stage === 'adult' ? ['Run!'] : ['Mam!'],
    fight: ['Back!'],
    knows: {},
    family: fam,
    kin: [],
    combat: stage === 'adult' ? { maxHp: 50, atk: 3, def: 1, reach: 22 } : undefined,
  };
}

// The NPC in the world (or the one already there), its look painted.
export function placePerson(game, prof, spot = null) {
  const had = safe(() => game.entities?.get?.(prof.id), null);
  if (had) return had;
  safe(() => game.atlas && ensureCharacter(game.atlas, prof.spriteKey || prof.id, prof.appearance));
  let e = null;
  if (spot && game.entities?.add) e = safe(() => game.entities.add(new NPC(game, prof, { x: spot.x, y: spot.y })), null);
  if (!e) {
    safe(() => ensureVillagers(game, [prof]));
    e = safe(() => game.entities?.get?.(prof.id), null);
  }
  if (e) {
    e.state = e.state || 'idle';
    e.made = prof.made;
  }
  return e;
}

// Their age, stage, day and look for today (each morning, and on load).
export function refreshPerson(game, e, rec, Y = 12) {
  if (!e?.profile || !rec) return null;
  const day = game.clock?.day ?? 1;
  const age = Number.isFinite(rec.born) ? ageFrom(rec.born, day, Y) : rec.age ?? e.profile.age ?? 0;
  const p = e.profile;
  const stage = stageFor(age);
  const was = p.stage;
  p.age = age;
  p.home = rec.home || p.home;
  if (was !== stage || p.schedule?.[0]?.at !== p.home) {
    p.stage = stage;
    p.schedule = scheduleFor(stage, p.home, { work: rec.work, doing: rec.doing });
    p.lines = linesFor(stage, rec);
    if (stage !== 'baby' && stage !== 'small' && stage !== 'child' && stage !== 'teen' && /baby|child|youth/.test(p.role || '')) p.role = rec.role || 'villager';
    else if (!rec.role) p.role = stageWord(age);
    if (was && was !== stage) {
      // A new look for a new stage (a fresh sprite key: the atlas paints once per key).
      p.appearance = appearanceFor(stage, p.sex, p.looks || looksFor(p.id, p.sex));
      p.spriteKey = `${p.id}_${stage}`;
      safe(() => game.atlas && ensureCharacter(game.atlas, p.spriteKey, p.appearance));
      e.spriteKey = p.spriteKey;
      if (e.combat == null && stage === 'adult') e.maxHp = Math.max(e.maxHp || 0, 50);
    }
    if (e.r) e.r.key = null; // re-read their day at once
  }
  return { age, stage, grew: !!was && was !== stage };
}
