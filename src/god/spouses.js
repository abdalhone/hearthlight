// Background spouses brought into the village (god game, fix round 3; DESIGN §56.1; docs/LORE.md
// §5). Before this round a man the game showed could have a child with a wife who lived only in
// a line of his household's kin ("Nell Tolley, his wife"): the player saw a man have a baby
// alone. Now every background wife or husband of someone the game shows, living in Hearthvale,
// walks the map as a real villager with her name, age, house, work and card, before any child
// can come. A baby is born only to two people the player can see and click.
//
//   SPOUSES                 the spouses to bring in: { id, of, profile }
//   bringInSpouses(god)     each one placed at home (idempotent: new games, old saves, loads):
//                           a real NPC, a spouse bond both ways, the household's member (the
//                           kin line gone), a bed of her own beside her husband's
//
// Nell is the only one today (Oswin Tolley's wife). The Holloways are a background flame with
// nobody the game shows: no couple of theirs can have a child the player would see.

import { ensureVillagers } from '../entities/npc.js';
import { ensureCharacter } from '../art/characters_art.js';
import { makeObject } from '../world/objects.js';
import { setTag, adjust, bondOf } from './kin.js';
import { makeProfile, placePerson, refreshPerson } from './newfolk.js';

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export const NELL = Object.freeze({
  id: 'nell',
  name: 'Nell Tolley',
  role: 'spinner, of the volunteer watch',
  faction: 'villager',
  age: 24,
  sex: 'f',
  appearance: {
    skin: 'light',
    hair: 'ginger',
    hairStyle: 'braid',
    outfit: 'dress',
    top: 'blue',
    bottom: 'brown',
    accent: 'leather',
    shoes: 'leather',
    held: 'none',
    build: 'slim',
    eyes: '#4a6a3a',
  },
  personality:
    'Nell came up the road from Brindlecombe at five, one of the fourteen let in during the Greywinter, and married into the thatchers’ house. Quick, warm, sharp with anyone who looks down on the Brindlecombe children. She spins at the door with one eye on Kit and turns out for the watch when the whistle blows.',
  traits: ['quick', 'warm', 'proud', 'loyal', 'watchful'],
  voice: 'Quick and warm, a Brindlecombe lilt she never lost. Teases Oswin for his silences.',
  home: 'tolley_house',
  work: 'tolley_house',
  startOpinion: 15,
  combat: { maxHp: 50, atk: 3, def: 1, reach: 22 },
  schedule: [
    { from: 21, to: 6, activity: 'sleep', at: 'tolley_house', near: ['bed'] },
    { from: 6, to: 7, activity: 'eat', at: 'tolley_house', doing: 'porridge with Oswin and Kit' },
    { from: 7, to: 10, activity: 'work', at: 'tolley_house', doing: 'spinning at the door, an eye on Kit' },
    { from: 10, to: 12, activity: 'wander', at: 'town_square', doing: 'at the market with her yarn' },
    { from: 12, to: 13, activity: 'eat', at: 'tolley_house', doing: 'bread and cheese at home' },
    { from: 13, to: 16.5, activity: 'work', at: 'tolley_house', doing: 'spinning and mending at home' },
    { from: 16.5, to: 18, activity: 'socialize', at: 'town_square', doing: 'talking at the well' },
    { from: 18, to: 21, activity: 'rest', at: 'tolley_house', doing: 'home with Oswin and Kit' },
  ],
  facts: [
    { id: 'nell_brindlecombe', text: 'Nell Tolley came to Hearthvale from Brindlecombe at five, one of the fourteen children let in during the Greywinter.', minFamiliarity: 0, topic: 'people' },
    { id: 'nell_family', text: 'Nell is Oswin Tolley’s wife; they live under the Tolley flame on Weavers’ Row with their boy Kit and old Tolley the thatcher.', minFamiliarity: 0, topic: 'family' },
    { id: 'nell_watch', text: 'Nell Tolley is one of the volunteers who turn out for the watch when the whistle blows.', minFamiliarity: 5, topic: 'village' },
  ],
  likes: ['honey_cake', 'bread', 'flower'],
  dislikes: ['slime_gel'],
  greetings: ['Morning!', 'Well, look who it is.', 'Mind the yarn.'],
  howAreYou: ['Busy. Kit’s into everything.', 'Well, thanks.', 'Tired, but Oswin’s worse.'],
  farewells: ['Off you go, then.', 'Mind how you go.', 'See you at the well.'],
  saysOutLoud: ['Kit! Not the axe!', 'Oswin, eat something.', 'Brindlecombe wool’s better. Don’t tell anyone.'],
  lines: {
    day: ['Spin, spin.', 'Kit wants to be a woodcutter. Heaven help me.', 'Wool’s up a copper at the market.'],
    night: ['Home, before the bell.', 'Oswin’s snoring already.'],
    rain: ['Wet wool, cross Nell.', 'Rain. Good spinning weather.'],
  },
  gift: { liked: ['Oh, that’s lovely.', 'Kit will love that.'], neutral: ['Thank you.'], disliked: ['Hm. Well. Thanks.'] },
  chatter: ['{name}!', 'Morning, {name}.'],
  pairs: {},
  sleepy: ['Mm… Kit, back to bed…'],
  flee: ['Kit! Inside!'],
  fight: ['Back! I’m of the watch!'],
  knows: {
    oswin: 'My husband. Says ten words a day and means all of them.',
    hobb: 'He let me in when I was five. I don’t know what to feel about that.',
    sabeth: 'One of the fourteen, like me.',
  },
  family: { parent: [], child: [], spouse: ['oswin'], sibling: [], ward: [] },
  kin: ['Oswin Tolley, her husband', 'Kit, their boy', 'old Tolley the thatcher, her husband’s father'],
});

// Every background spouse of someone the game shows, who lives in Hearthvale.
// Background children of a couple the game shows (tester, fix round 3: "Kit, their boy" was talked
// of at every breakfast and never seen). Brought in like the spouses, a child of four.
export const KIN_CHILDREN = Object.freeze([{ id: 'kit', name: 'Kit Tolley', sex: 'm', age: 4, parents: ['nell', 'oswin'], house: 'tolley', line: /^Kit\b/ }]);

export const SPOUSES = Object.freeze([{ id: 'nell', of: 'oswin', house: 'tolley', profile: NELL, bed: { x: 75, y: 75 } }]);
export const SPOUSE_IDS = new Set(SPOUSES.map((s) => s.id));

// Bring each one in (a new game, a step 7–10 save, a load). Idempotent.
export function bringInSpouses(god) {
  const g = god?.game;
  if (!g) return [];
  const out = [];
  for (const s of SPOUSES) {
    const mate = safe(() => g.entities?.get?.(s.of), null);
    if (!mate) continue; // her husband is not in this world (the stranger's game)
    if (god.economy?.mem?.[`__${s.id}Gone`]) continue; // she died or left, and stays so
    let e = safe(() => g.entities.get(s.id), null);
    if (!e) {
      safe(() => g.atlas && ensureCharacter(g.atlas, s.id, s.profile.appearance));
      safe(() => ensureVillagers(g, [s.profile]));
      e = safe(() => g.entities.get(s.id), null);
      if (!e) continue;
      e.state = e.state || 'idle';
      e.broughtIn = true;
      // A body made after the load: if she died in the saved game, her body again.
      const rec = g.murder?.dead?.[s.id];
      if (rec) safe(() => g.murder.restoreBody(rec));
    }
    // Married: the bond both ways (it never weakens below a marriage's warmth on its own).
    if (bondOf(god, s.id, s.of)?.label !== 'spouse') {
      setTag(god, s.id, s.of, 'spouse');
      setTag(god, s.of, s.id, 'spouse');
      adjust(god, s.id, s.of, { warmth: 70, trust: 70 }, 'her husband');
      adjust(god, s.of, s.id, { warmth: 70, trust: 70 }, 'his wife');
    }
    const mf = mate.profile?.family;
    if (mf) mf.spouse = [...new Set([...(mf.spouse || []), s.id])];
    // Under the same flame: a member now, no longer a line of kin.
    const H = god.households;
    const h = H?.get?.(s.house) || H?.of?.(s.of);
    if (h) {
      for (const other of H.all?.() || []) if (other !== h) other.members = other.members.filter((x) => x !== s.id);
      if (!h.members.includes(s.id)) h.members.push(s.id);
      const first = s.profile.name.split(' ')[0];
      const before = (h.kin || []).length;
      h.kin = (h.kin || []).filter((k) => !new RegExp(`^${first}\\b`).test(String(k)));
      // An old save counted her at the table as kin: she eats as a member now.
      if (h.kin.length < before && Number.isFinite(h.kinEat)) h.kinEat = Math.max(0, Math.round((h.kinEat - 0.8) * 10) / 10);
    }
    safe(() => placeBed(g, s));
    out.push(e);
  }
  for (const k of KIN_CHILDREN) {
    const e = safe(() => bringInChild(god, k), null);
    if (e) out.push(e);
  }
  return out;
}

const yearOf = (g) => safe(() => g.calendar?.yearDays?.(), null) || g.settings?.yearDays || 12;

// A background child brought in: a real child of the house (minor by age, never anything else).
function bringInChild(god, k) {
  const g = god.game;
  if (!k.parents.every((id) => g.entities?.get?.(id))) return null;
  if (god.economy?.mem?.[`__${k.id}Gone`]) return null;
  const H = god.households;
  const h = H?.get?.(k.house);
  if (!h) return null;
  // Their age: born before the first morning (the calendar keeps it, so they grow).
  if (!g.calendar?.born?.[k.id]) safe(() => g.calendar?.registerBorn?.(k.id, 1, k.age));
  let e = safe(() => g.entities.get(k.id), null);
  if (!e) {
    const age = safe(() => g.calendar?.ageOf?.(k.id), null) ?? k.age;
    const prof = makeProfile({ id: k.id, name: k.name, sex: k.sex, age, home: h.house, parents: k.parents, kind: 'kin' });
    const L = safe(() => g.locations?.get?.(h.house), null);
    e = placePerson(g, prof, L?.center || null);
    if (!e) return null;
    e.broughtIn = true;
  }
  safe(() => refreshKin(god));
  for (const p of k.parents) {
    if (bondOf(god, p, k.id)?.label !== 'child') {
      setTag(god, p, k.id, 'child');
      setTag(god, k.id, p, 'parent');
      adjust(god, p, k.id, { warmth: 85, trust: 60 }, 'their boy');
      adjust(god, k.id, p, { warmth: 85, trust: 85 }, 'a parent');
    }
    const pf = g.entities.get(p)?.profile?.family;
    if (pf) pf.child = [...new Set([...(pf.child || []), k.id])];
  }
  if (e.profile?.family) e.profile.family.parent = [...k.parents];
  for (const other of H.all?.() || []) if (other !== h) other.members = other.members.filter((x) => x !== k.id);
  if (!h.members.includes(k.id)) h.members.push(k.id);
  const before = (h.kin || []).length;
  h.kin = (h.kin || []).filter((x) => !k.line.test(String(x)));
  if (h.kin.length < before && Number.isFinite(h.kinEat)) h.kinEat = Math.max(0, Math.round((h.kinEat - 0.5) * 10) / 10);
  return e;
}

// Each morning (and on load): their age, day and look for today.
export function refreshKin(god) {
  const g = god?.game;
  if (!g) return;
  const Y = yearOf(g);
  for (const k of KIN_CHILDREN) {
    const e = safe(() => g.entities.get(k.id), null);
    const h = god.households?.of?.(k.id) || god.households?.get?.(k.house);
    if (!e || !h) continue;
    const b = g.calendar?.born?.[k.id];
    safe(() => refreshPerson(g, e, { born: b ? b.day - (b.age || 0) * Y : 1 - k.age * Y, home: h.house }, Y));
  }
}

// A bed of her own beside her husband's (two sleepers never share one bed's drawing).
function placeBed(g, s) {
  const O = g.objects;
  const id = `bed_${s.id}`;
  if (!O?.add || O.get?.(id) || !s.bed) return;
  const fp = { x: s.bed.x, y: s.bed.y, w: 1, h: 2 };
  const free = (tx, ty) => {
    if (!g.map?.inBounds?.(tx, ty)) return false;
    const t = g.map.tileAt(tx, ty);
    if (t !== 5 && t !== 12 && t !== 13) return false;
    const list = O.tileIndex?.[O._idx(tx, ty)];
    return !list?.length && !safe(() => O.doorAt?.(tx, ty), null);
  };
  if (!free(fp.x, fp.y) || !free(fp.x, fp.y + 1)) {
    // Elsewhere on the house's floor.
    const b = (g.map?.buildings || []).find((x) => x.id === s.profile.home);
    const I = b?.interior;
    let found = null;
    for (let y = I?.y ?? 0; I && y < I.y + I.h - 1 && !found; y++) for (let x = I.x; x < I.x + I.w && !found; x++) if (free(x, y) && free(x, y + 1) && !(b.doorTiles || []).some((d) => d.tx === x)) found = { x, y };
    if (!found) return;
    fp.x = found.x;
    fp.y = found.y;
  }
  O.add(makeObject(g, { objType: 'bed', id, footprint: fp, owner: s.id, name: `${s.profile.name.split(' ')[0]}’s bed`, variant: 'honey', sleepSide: 'left' }));
}
