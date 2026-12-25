// The hidden warnings (god game, step 5; DESIGN §47.1). The author: "I want some hidden things
// in the map, in the life, that would tell them that I am danger to them … They are able to
// find it. Maybe not the person I'm talking to, maybe someone else. Some signs, things that they
// will think about, they will talk about."
//
// Seven things in the world tell the truth about the one under the stones (docs/LORE.md §14):
// what the old listeners did to the people who fed them. Each is a place or a thing that people
// come upon in their own lives: at work (Aveline in her chapel), wandering (a boar chased, a
// deer track followed), on a hunt (the waystone by the way below, guarded by the Bone Warden),
// after a raid (the watch following the pack's tracks into the wood), at a funeral (the old
// grave behind the chapel), on a visit to the stones (the carving under the altar slab), or in
// memory (Wenna's half-remembered verse, sung aloud). Lyra and the curious find more. Never a
// child: no child is sent on an errand, finds one, or is told one by this game (Pip's drawing
// is found by the grown people who look after him).
//
// Finding one: they think about it (Claude, one call through the minds; offline lines by who
// they are), it moves their fear and faith (the devout may deny it, the afraid take it worst),
// they tell the people they trust when they meet them, and the truth spreads by meeting with
// the village's own gossip (GOD_RUMORS `god_warn_*`; hearing it moves fear and faith a little).
// The god sees a notice when a warning is found and cannot stop a finding; words at the stones,
// dreams, signs and gifts can push back on what it did to someone (or make it worse).
//
//   WARNINGS[id]           { name, where, text, weight, finders, route, … }
//   Warnings               god.warnings
//     place()              the things themselves (entities), once
//     find(e, id, how)     someone comes upon it -> the find record, or null
//     knows(id)            -> { warnId: 'found' | 'heard' } for one person
//     knownCount(id)       how many warnings a person knows of
//     villageBelief()      { people, believe, ratio, fear } (the burning reads it)
//     entryFor(npc, b, h)  a day's errand that takes someone to one (npc.currentEntry)
//     onWords / onDream / onSign / onGift   push back, or make it worse
//
// Bus: god_warning { id, by, how, first }, god_warning_told { id, from, to }.
//
// Fix round 4, item 2 (DESIGN §57.2; the author: "remove the thing in the map that would make them
// hate me and make them very rare, and it shouldn't be the job for everyone to find it; make it so
// there are people who try to find out if you are bad or not"). Only three of the seven are still
// in the world (HIDDEN: the priest's notes under the chapel floor, the marked bones in a hollow off
// the Crown path, the waystone past the Bone Warden), well hidden. The other four are old tales now
// (`old: true`): kept so a save that knows one still reads, never placed and never found again.
// Ordinary people never go looking: no errand takes them to one, and they stumble on one almost
// never (STUMBLE_RATE). The seekers (seekers.js) go looking, search (SEARCH_FIND), weigh what they
// find against what they have seen the god do, and tell only those close to them.

import { TILE, COMPANION_ID, DAY_SECONDS } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { Entity } from '../entities/entity.js';
import { backstoryOf, bentOf } from './backstories.js';
import { confidants } from './kin.js';
import { shortName } from './names.js';
import { tone } from './talk.js';

export const FEAR_FIND = 9; // fear for finding a warning, x its weight (by nature)
export const FAITH_FIND = 6; // faith lost for finding one, x its weight (the devout lose less)
export const FIND_RADIUS = 30; // px: close enough to come upon it
export const NEAR_RATE = 0.02; // a second, standing near it, x (0.5 + curious); Lyra x2
export const LIFE_RATE = 0.07; // a day, for each warning, for each who might come upon it
export const ERRANDS_A_DAY = 2;
export const TELL_REACH = 90; // px: close enough to tell someone you trust
export const BELIEVE_FEAR = 25; // fear at which someone who knows a warning believes it
// Fix round 4: the three still in the world; a passer-by's chance a second (x (0.5 + curious)) of
// stumbling on one, standing right by it (about one day in a hundred spent beside it); a seeker's
// chance that a search of the right place turns it up; a hunter's chance at the waystone.
export const HIDDEN = Object.freeze(['priest_notes', 'marked_bones', 'waystone']);
export const STUMBLE_RATE = 0.0001;
export const SEARCH_FIND = 0.12; // fix round 5: at 0.5 both seekers had the sheet by the third day
export const HUNT_FIND = 0.04;
export const SEEN_ENOUGH = 3; // wrongs known (weight) that make the warnings' truth plain without them

export const WARNINGS = Object.freeze({
  priest_notes: {
    found: "a dead priest's notes",
    name: "A dead priest's notes",
    where: 'under a loose flag in the chapel floor, over the old undercroft',
    tile: [84, 52],
    indoor: true,
    weight: 3,
    route: 'work',
    finders: ['aveline', 'hobb', 'bram', 'mira'],
    why: { aveline: 'sweeping the chapel', hobb: 'trimming the chapel candles', bram: 'mending the chapel door', mira: 'fetching candles for the sick', any: 'in the chapel' },
    text: 'Brother Anselm, keeper of the chapel before Mother Rhoswen, wrote it and hid it: "They come down from the old stones with light in their hands and they are glad. A season later they are hollow. It does not want worship. It wants a door. Whoever it fills, it keeps. If you read this, do not go up there."',
    rumor: { text: "{v} found old Brother Anselm's notes under the chapel floor: the old stones want a door, not a worshipper, and whoever it fills, it keeps", you: '{v} found a dead priest\'s warning about the stones' },
  },
  shrine_carving: {
    old: true, // fix round 4: an old tale now, no longer in the world
    found: 'a carving',
    name: 'A carving under the altar slab',
    where: 'at the old stones, under the altar slab',
    atShrine: true,
    weight: 2,
    route: 'stones',
    finders: [],
    why: { any: 'kneeling at the stones' },
    text: 'Cut into the underside of the altar slab, older than any script: a ring of small figures with their hands held out, and one tall figure with no face stepping into one of them like a man into a coat.',
    rumor: { text: '{v} saw what is cut under the altar at the old stones: a faceless thing stepping into a person like a coat', you: '{v} saw a carving under the stones' },
  },
  taken_grave: {
    old: true, // fix round 4: an old tale now, no longer in the world
    found: 'a grave of the taken',
    name: 'A grave of the taken',
    where: 'in the long grass behind the chapel',
    tile: [96, 43],
    weight: 3,
    route: 'funeral',
    finders: ['aveline', 'hobb', 'petra'],
    why: { aveline: 'tending the graves', hobb: 'on the lamp-round', petra: 'visiting her dead', any: 'behind the chapel' },
    text: 'An old stone half sunk in the grass: seven names cut and each one struck through. Under them, in a different hand: "Taken at the stones. Not dead. Taken. They walked home and were not them."',
    rumor: { text: '{v} found an old grave behind the chapel: seven names struck through, "taken at the stones, not dead, taken"', you: '{v} found a grave of the taken' },
  },
  wenna_verse: {
    old: true, // fix round 4: an old tale now, no longer in the world
    name: "Wenna's half-remembered verse",
    where: 'in old Wenna Ambrel\'s memory',
    memory: 'wenna',
    weight: 2,
    route: 'memory',
    finders: ['wenna'],
    why: { any: 'remembering' },
    text: '"Milk for the listener, bread for the stone, / never your name and never your own; / give it your hands and it gives you a light, / and walks home in your shoes some night."',
    rumor: { text: "{v} remembered an old song about the stones: give it your hands and it walks home in your shoes", you: '{v} sang an old song about the stones' },
  },
  child_drawing: {
    old: true, // fix round 4: an old tale now, no longer in the world
    found: 'Pip\'s drawing of "the man in the stones"',
    name: 'A child\'s drawing of "the man in the stones"',
    where: 'in Pip\'s hideout behind the chapel woodpile',
    tile: [82, 52],
    weight: 1,
    route: 'wander',
    finders: ['elda', 'aveline', 'tobias'],
    why: { elda: 'looking for Pip at his hideout', aveline: 'stacking the chapel woodpile', tobias: 'bringing firewood', any: 'behind the chapel woodpile' },
    text: 'Charcoal on a board: a ring of stones, a tall man made of stones with no face, and inside him, small, a person with an open mouth. Underneath, in Pip\'s big letters: THE MAN IN THE STONES WEARS PEOPLE. (He had it from Wenna\'s old song.)',
    rumor: { text: "{v} found Pip's drawing of \"the man in the stones\" who wears people; the child had it from an old song", you: "{v} found Pip's drawing" },
  },
  waystone: {
    found: "a Lanternwright waystone's warning",
    name: 'A Lanternwright waystone',
    where: 'by the way below, where the Bone Warden keeps watch',
    nearBoss: 'bone_warden',
    weight: 3,
    route: 'hunt',
    finders: ['hess', 'lyra'],
    why: { hess: 'running the far wards', lyra: 'reading old stones', any: 'by the way below' },
    text: 'A waystone in Lanternwright script, worn but clear to those who read it: "Past here the listeners sleep. Wake none. What they lend, they take back with the hand that held it." Under it, the ring of five stones, cut as a warning.',
    rumor: { text: '{v} read a Lanternwright waystone by the way below: the listeners in old stones take back what they lend, with the hand that held it', you: '{v} read a waystone\'s warning' },
  },
  marked_bones: {
    found: 'bones with a mark',
    name: 'Bones with a mark',
    where: 'in a hollow off the Crown path in Whisperwood',
    tile: [71, -5],
    weight: 2,
    route: 'raid',
    finders: ['hess', 'tobias', 'wys', 'rowan'],
    why: { hess: 'following a deer track', tobias: 'chasing a boar', wys: 'following the pack\'s tracks', rowan: 'following the pack\'s tracks', any: 'off the Crown path' },
    text: 'Old bones in a ring in a hollow, the brow of the skull cut with the mark of the five stones; among them a rusted knife, as if someone had come up here to kill something under the stones and never came down.',
    rumor: { text: '{v} found old bones off the Crown path, a skull cut with the mark of the old stones and a knife beside it', you: '{v} found marked bones in the wood' },
  },
});
export const WARNING_IDS = Object.freeze(Object.keys(WARNINGS));

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

function sayOver(e, text, kind = 'say') {
  if (!text || !e) return;
  safe(() => (typeof e.say === 'function' ? e.say(text, { kind }) : e.behavior?.say?.(text, { force: true, kind })));
}

const awake = (e) => !!e && !e.dead && !e.removed && !e.downed && e.state !== 'downed' && e.state !== 'sleep';

// What they think, by who they are (offline; Claude rewrites it in their voice).
export function offlineThought(e, id) {
  const W = WARNINGS[id];
  const bs = backstoryOf(e.id);
  const k = (n) => bentOf(e.id, n);
  if (e.id === COMPANION_ID) return { feeling: 'wary', thought: `${W.name}. I knew it had a shape I didn't like. Now I know the shape.`, say: 'So that is what it wants. Of course it is.' };
  if (k('devout') >= 0.6) return { feeling: 'fear', thought: `${W.name}. Hearth keep us… no. It cannot be true of what answered me. Can it?`, say: 'This is old fear. Old fear, nothing more.' };
  if (k('ambitious') >= 0.55) return { feeling: 'wary', thought: `${W.name}. So it takes back what it lends. Then whatever holds its power should hold it first.`, say: 'Interesting. Very interesting.' };
  if (k('afraid') >= 0.5) return { feeling: 'fear', thought: `${W.name}. Things that give always want something back. Now I know what.`, say: 'No. No, no. I have to tell someone.' };
  if (k('proud') >= 0.55) return { feeling: 'fear', thought: `${W.name}. Nobody wears me. Nobody.`, say: 'We will see who wears whom.' };
  if (k('desperate') >= 0.55) return { feeling: 'fear', thought: `${W.name}. I asked it for help. What did I give it?`, say: `Oh, what have I done…${bs?.need ? '' : ''}` };
  return { feeling: 'fear', thought: `${W.name}. Something under those stones is not what we thought.`, say: 'I need to sit down.' };
}

// The things themselves: small, easy to miss, drawn in the world; the god sees a ring once found.
export class WarningThing extends Entity {
  constructor(game, id, x, y) {
    super(game, { id: `god_warn_${id}`, x, y, solid: false, radius: 6 });
    this.type = 'warning';
    this.warn = id;
    this.name = WARNINGS[id].name;
  }
  get sortY() {
    return this.y - 1;
  }
  update(dt) {
    this.age += dt;
  }
  hit(x, y) {
    return Math.abs(x - this.x) <= 9 && y >= this.y - 12 && y <= this.y + 5;
  }
  draw(ctx, ox, oy, time) {
    const x = Math.round(this.x - ox);
    const y = Math.round(this.y - oy);
    const id = this.warn;
    if (id === 'taken_grave') {
      ctx.fillStyle = '#5f6660';
      ctx.fillRect(x - 4, y - 10, 8, 10);
      ctx.fillStyle = '#7d847d';
      ctx.fillRect(x - 4, y - 10, 8, 1);
      ctx.fillStyle = '#3b403c';
      for (let i = 0; i < 3; i++) ctx.fillRect(x - 3, y - 8 + i * 2, 6, 1);
      ctx.fillStyle = '#4c7a3c';
      ctx.fillRect(x - 5, y - 1, 10, 2);
    } else if (id === 'marked_bones') {
      ctx.fillStyle = '#d9d2bd';
      ctx.fillRect(x - 5, y - 2, 4, 1);
      ctx.fillRect(x + 1, y - 1, 5, 1);
      ctx.fillRect(x - 2, y - 5, 4, 3);
      ctx.fillStyle = '#7a2e2e';
      ctx.fillRect(x - 1, y - 5, 2, 1);
      ctx.fillStyle = '#7d6a55';
      ctx.fillRect(x + 3, y - 3, 3, 1);
    } else if (id === 'waystone') {
      ctx.fillStyle = '#6d6a77';
      ctx.fillRect(x - 3, y - 14, 6, 14);
      ctx.fillStyle = '#8f8c9b';
      ctx.fillRect(x - 3, y - 14, 1, 14);
      ctx.fillStyle = '#c9d8ff';
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin((time || 0) * 2);
      ctx.fillRect(x - 1, y - 11, 2, 1);
      ctx.fillRect(x - 1, y - 8, 2, 1);
      ctx.globalAlpha = 1;
    } else if (id === 'priest_notes' || id === 'child_drawing') {
      ctx.fillStyle = id === 'priest_notes' ? '#d8cfae' : '#b79a6c';
      ctx.fillRect(x - 3, y - 3, 6, 4);
      ctx.fillStyle = '#3a3226';
      ctx.fillRect(x - 2, y - 2, 4, 1);
      ctx.fillRect(x - 2, y, 3, 1);
    }
    // Once found, the god sees it: a thin red ring.
    if (this.game.god?.warnings?.found?.[id]) {
      ctx.strokeStyle = 'rgba(230,80,70,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x + 0.5, y - 2.5, 10, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

export class Warnings {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.found = {}; // warnId -> { by, day, how, finders: [ids] }
    this.people = {}; // personId -> { warnId: 'found'|'heard' }
    this.errands = []; // { id, warn, day, from, to, why }
    this.tellers = []; // { from, warn, rumor, told: [ids], until }
    this.spots = {}; // warnId -> { x, y }
    this.things = {};
    this.day = null;
    this.pushed = { soothed: 0, worse: 0 };
    this.rand = () => Math.random();
    this._t = 0;
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }
  get today() {
    return this.game.clock?.day ?? 1;
  }

  seeker(id) {
    return !!this.god.seekers?.is?.(id);
  }

  can(e) {
    return !!e && !e.presence && !e.species && this.god.faith.can(e) && !isMinor(this.game, e) && (e.id === COMPANION_ID || !!e.profile);
  }

  // The routes that are events: a funeral at the chapel (the grave behind it), a hunt at the
  // Bone Warden's edge (the waystone it guards), a night raid (the watch follow the pack's
  // tracks into the wood next morning: the bones).
  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    // Fix round 4: the grave behind the chapel is an old tale now (no funeral finds it), and a
    // hunter at the Bone Warden's edge has their mind on the fight: a seeker reads the waystone,
    // anyone else only rarely.
    bus?.on('god_hunt', (p) => safe(() => {
      if (p?.boss !== WARNINGS.waystone.nearBoss || (p.phase !== 'edge' && p.phase !== 'fight')) return;
      const h = this.god.hunts?.get?.(p.n);
      for (const id of h?.members || []) {
        const e = this.game.entities.get(id);
        if (!e || !this.can(e) || e.dead || this.knows(e.id).waystone === 'found') continue;
        if (this.seeker(e.id) || this.rand() < HUNT_FIND) this.find(e, 'waystone', 'on the hunt by the way below');
      }
    }));
    bus?.on('god_raid', (p) => {
      if (!p?.great) this.raidDay = this.today;
    });
  }

  // ---------------------------------------------------------------- where they are

  spotOf(id) {
    if (this.spots[id]) return this.spots[id];
    const W = WARNINGS[id];
    const g = this.game;
    let p = null;
    if (W.atShrine) {
      const s = this.god.shrine;
      p = s ? { x: s.x + 1, y: s.y - 3 } : null;
    } else if (W.nearBoss) {
      const a = safe(() => g.bosses?.arenas?.[W.nearBoss] || g.bosses?.arenaFor?.(W.nearBoss));
      if (a) {
        const ang = Math.atan2(60 * TILE - a.y, 80 * TILE - a.x);
        p = this.open(a.x + Math.cos(ang) * (a.r + 3.5 * TILE), a.y + Math.sin(ang) * (a.r + 3.5 * TILE));
      }
    } else if (W.tile) p = this.open(W.tile[0] * TILE + TILE / 2, W.tile[1] * TILE + TILE - 2, W.indoor);
    if (p) this.spots[id] = p;
    return p;
  }

  // The nearest open tile to a point (indoors allowed for an indoor thing).
  open(x, y, indoor = false) {
    const g = this.game;
    const tx0 = Math.floor(x / TILE);
    const ty0 = Math.floor(y / TILE);
    for (let r = 0; r < 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = tx0 + dx;
          const ty = ty0 + dy;
          const bad = safe(() => (g.map?.inBounds && !g.map.inBounds(tx, ty)) || g.map?.isWater?.(tx, ty) || (!indoor && g.map?.buildingAt?.(tx, ty)) || g.isBlockedTile?.(tx, ty, null), false);
          if (!bad) return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE - 2 };
        }
      }
    }
    return { x, y };
  }

  place() {
    const g = this.game;
    for (const id of HIDDEN) {
      const p = this.spotOf(id);
      if (!p || g.entities?.get?.(`god_warn_${id}`)) continue;
      safe(() => (this.things[id] = g.entities.add(new WarningThing(g, id, p.x, p.y))));
    }
  }

  // ---------------------------------------------------------------- knowing

  knows(id) {
    return this.people[typeof id === 'string' ? id : id?.id] || {};
  }
  knownCount(id) {
    return Object.keys(this.knows(id)).length;
  }
  foundCount() {
    return Object.keys(this.found).length;
  }
  weightKnown(id) {
    return Object.keys(this.knows(id)).reduce((s, w) => s + (WARNINGS[w]?.weight || 1), 0);
  }

  // How many grown people believe the warnings: they know one and fear the god.
  villageBelief() {
    const ppl = this.god.people().filter((e) => this.can(e) && !e.dead);
    let believe = 0;
    let fear = 0;
    for (const e of ppl) {
      const r = this.god.faith.peek(e.id);
      const f = r?.fear || 0;
      fear += f;
      if (this.believes(e)) believe++;
    }
    const n = ppl.length || 1;
    return { people: ppl.length, believe, ratio: believe / n, fear: fear / n };
  }

  believes(e) {
    const r = this.god.faith.peek(e.id);
    // Fix round 2, item 5: a warning is believed against the god only by someone who knows a real wrong
    // of it; to one who knows only its kindness it is an old tale ("the stones healed my boy").
    if (this.god.regard && !(this.god.regard.knows(e.id) > 0)) return false;
    const devoted = r?.stance === 'follower' && (r?.faith || 0) >= 60;
    // Fix round 4: with the warnings rare, someone who has seen enough harm for themselves (wrongs of
    // weight SEEN_ENOUGH) believes what the warnings say without reading them.
    if ((this.god.regard?.knows?.(e.id) || 0) >= SEEN_ENOUGH && (r?.fear || 0) >= BELIEVE_FEAR && !devoted) return true;
    return !!this.knownCount(e.id) && (r?.fear || 0) >= BELIEVE_FEAR && !devoted;
  }

  // ---------------------------------------------------------------- finding

  find(e, id, how = 'near') {
    const W = WARNINGS[id];
    if (!W || !this.can(e) || e.dead) return null;
    const mine = (this.people[e.id] ||= {});
    if (mine[id] === 'found') return null;
    const first = !this.found[id];
    const rec = (this.found[id] ||= { by: e.id, day: this.today, how, finders: [] });
    rec.finders.push(e.id);
    mine[id] = 'found';
    // Fear and faith, by who they are.
    const f = this.god.faith.of(e.id);
    const devout = bentOf(e.id, 'devout');
    const deny = devout * Math.min(1, f.faith / 100);
    const fearK = (1 + 0.8 * bentOf(e.id, 'afraid')) * (1 - 0.5 * deny);
    this.god.faith.addFear(e, FEAR_FIND * W.weight * fearK);
    this.god.faith.add(e, -FAITH_FIND * W.weight * (1 - 0.6 * deny), 'warning');
    // They think about it: one call (through the minds' budget), their own lines first.
    const off = offlineThought(e, id);
    const bs = backstoryOf(e.id);
    safe(() => this.god.minds.think(e, {
      kind: 'warning',
      feeling: off.feeling,
      about: id,
      offline: { thought: off.thought, say: off.say },
      prompt: `You just came upon something ${how === 'errand' || how === 'near' ? 'by chance' : how}: ${W.name.toLowerCase()} ${W.where}. It says (or shows): ${W.text} You know an old power under the stones in Whisperwood has been giving people gifts.${bs ? ` About you: ${bs.line} You need: ${bs.need} You want: ${bs.want}` : ''} What do you think, and what do you say aloud?`,
    }));
    // The god sees it found (a notice), and cannot stop it.
    const text = id === 'wenna_verse' ? (e.id === 'wenna' ? 'Wenna remembered an old verse about the stones, and sang it aloud.' : `${shortName(e)} heard old Wenna sing a verse about the stones.`) : `${shortName(e)} ${first ? 'found' : 'was shown'} ${W.found}${first ? ` ${W.where}` : `, which ${shortName(this.game.entities?.get?.(rec.by) || { id: rec.by })} found`}.`;
    // Those who only heard Wenna sing it are one notice with hers, not one each.
    if (!(id === 'wenna_verse' && e.id !== 'wenna' && how === 'hearing Wenna sing')) this.note(text, e.id);
    // They tell the people they trust, as they meet them, and only those (fix round 4: no word to
    // the whole village; step 10's talk passes it on only between people close to each other).
    this.tellers.push({ from: e.id, warn: id, rumor: null, told: [], until: this.now + 3 * DAY_SECONDS });
    if (this.tellers.length > 40) this.tellers.shift();
    this.game.bus?.emit('god_warning', { id, by: e.id, how, first });
    safe(() => this.god.seekers?.onFind?.(e, id)); // a seeker weighs it against what they have seen
    // Wenna sings it aloud: whoever stands near hears it too.
    if (id === 'wenna_verse' && e.id === 'wenna') {
      const heard = [];
      sayOver(e, 'Milk for the listener, bread for the stone…', 'say');
      for (const o of this.god.people()) {
        if (o === e || !this.can(o) || !awake(o) || Math.hypot(o.x - e.x, o.y - e.y) > 140) continue;
        if (!this.knows(o.id).wenna_verse) {
          this.find(o, 'wenna_verse', 'hearing Wenna sing');
          heard.push(shortName(o));
        }
      }
      if (heard.length) this.note(`${heard.join(', ')} heard her sing it.`, e.id);
    }
    return rec;
  }

  note(text, id = null) {
    const g = this.game;
    this.god.log.push({ t: this.now, day: this.today, id, text, kind: 'warning' });
    if (this.god.log.length > 60) this.god.log.shift();
    safe(() => g.ui?.toast?.(text, 'warn'));
  }

  // Hearing it (the village's talk): counted once, as known.
  heard(personId, warnId) {
    const who = this.game.entities?.get?.(personId);
    if (!WARNINGS[warnId] || (who && isMinor(this.game, who))) return; // never a child
    const mine = (this.people[personId] ||= {});
    if (!mine[warnId]) mine[warnId] = 'heard';
  }

  // At the stones (a pilgrim, a burner, a betrayer): the carving under the altar slab.
  atStones(e, bonus = 0) {
    if (WARNINGS.shrine_carving.old) return false; // fix round 4: an old tale, no longer under the slab
    if (!this.can(e) || this.knows(e.id).shrine_carving === 'found' || this.god.shrineless) return false;
    const p = 0.12 * (0.5 + bentOf(e.id, 'curious')) + bonus;
    if (this.rand() >= p) return false;
    this.find(e, 'shrine_carving', 'kneeling at the stones');
    return true;
  }

  // Wenna remembers: when she hears of the god, sees a sign, or stands at the stones.
  remember(e, p = 0.2) {
    if (WARNINGS.wenna_verse.old) return false; // fix round 4: the verse is one of the old tales now
    if (!e || e.id !== 'wenna' || this.knows('wenna').wenna_verse || !awake(e)) return false;
    if (this.rand() >= p) return false;
    this.find(e, 'wenna_verse', 'remembering an old song');
    return true;
  }

  // ---------------------------------------------------------------- their days

  // Each morning: who comes upon what, in their own day (an errand of their own: a boar chased,
  // a grave tended). The louder the god, the more people look. Never a child; the waystone only
  // once its guardian is beaten (else a hunt there finds it).
  planDay() {
    // Fix round 4: ordinary people never go looking. Only the seekers plan a search (seekers.js);
    // the curious, the watch after a raid and Lyra no longer set out for one.
    const day = this.today;
    if (day < 2) return [];
    const out = safe(() => this.god.seekers?.plan?.(day), []) || [];
    if (this.errands.length > 30) this.errands = this.errands.slice(-30);
    return out;
  }

  // An errand that takes someone to a warning (or a betrayer's visit: betrayal.js adds them).
  errandAdd(id, warn, { from, to, why, day = this.today, search = false } = {}) {
    const x = { id, warn, day, from, to, why: why || WARNINGS[warn]?.why?.any || '' };
    if (search) x.search = true; // a seeker's search: it may turn up nothing (SEARCH_FIND)
    this.errands = this.errands.filter((o) => !(o.id === id && o.day === day));
    this.errands.push(x);
    return x;
  }

  errandOf(id, hour) {
    const day = this.today;
    return this.errands.find((x) => x.id === id && x.day === day && hour >= x.from && hour < x.to && !x.done) || null;
  }

  entryFor(npc, base, hour) {
    if (!this.can(npc) || base?.activity === 'sleep') return null;
    const x = this.errandOf(npc.id, hour);
    if (!x) return null;
    const p = this.spotOf(x.warn);
    if (!p) return null;
    return { activity: 'hunt', at: npc.profile?.home, spot: { x: p.x, y: p.y + 6 }, face: { x: p.x, y: p.y }, vl: `god-warn-${x.warn}-${x.day}`, doing: x.why };
  }

  // Lyra's own day: on an errand of her own she goes to the place nearest it.
  lyraEntry(a, hour) {
    const x = this.errandOf(COMPANION_ID, hour);
    if (!x) return null;
    const p = this.spotOf(x.warn);
    const loc = p && safe(() => this.game.locations?.at?.(p.x, p.y));
    if (!loc) return null;
    return (this._lyraEntry && this._lyraEntry.at === loc.id && this._lyraEntry.from === x.from) ? this._lyraEntry : (this._lyraEntry = { from: x.from, to: x.to, activity: 'look into something old', at: loc.id, god: true });
  }

  // ---------------------------------------------------------------- each second

  update(dt) {
    this._t += dt;
    if (this._t < 1) return;
    this._t = 0;
    const c = this.game.clock;
    const day = this.today;
    if (this.day == null) this.day = day;
    if (day !== this.day && (c?.hour ?? 12) >= 7) {
      this.day = day;
      safe(() => this.planDay());
    }
    const hour = c?.hour ?? 12;
    // Near one: standing by it a while, anyone may come upon it; an errand finds it at once.
    for (const e of this.god.people()) {
      if (!this.can(e) || !awake(e)) continue;
      const mine = this.knows(e.id);
      const x = this.errandOf(e.id, hour);
      const seeker = this.seeker(e.id);
      for (const id of HIDDEN) {
        const W = WARNINGS[id];
        if (mine[id] === 'found') continue;
        const p = this.spotOf(id);
        if (!p) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        const lyra = e.id === COMPANION_ID;
        if (x && x.warn === id && d <= (lyra ? 260 : FIND_RADIUS + 14)) {
          x.done = true;
          // A seeker's search may turn up nothing: it is well hidden (fix round 4).
          if (x.search && this.rand() >= SEARCH_FIND) safe(() => this.god.seekers?.missed?.(e, id));
          else this.find(e, id, x.why || 'errand');
          continue;
        }
        // Passing by: a seeker keeps their eyes open; anyone else almost never sees it.
        if (d > (W.indoor && seeker ? 48 : FIND_RADIUS)) continue;
        const rate = (seeker ? NEAR_RATE : STUMBLE_RATE) * (0.5 + bentOf(e.id, 'curious'));
        if (this.rand() < rate) this.find(e, id, W.why[e.id] || W.why.any);
      }
    }
    // Telling the people they trust, as they meet them (never a child).
    for (const t of this.tellers) {
      if (t.until < this.now) continue;
      const from = this.game.entities.get(t.from);
      if (!awake(from)) continue;
      // Step 7: whom they would tell is their bonds' (their trusted few, and kin and friends
      // they trust; never one they have fallen out with).
      for (const tid of confidants(this.god, t.from)) {
        if (t.told.includes(tid)) continue;
        if (this.knows(tid)[t.warn]) {
          t.told.push(tid); // they know it already: nothing to tell
          continue;
        }
        const to = this.game.entities.get(tid);
        if (!to || !this.can(to) || !awake(to) || Math.hypot(to.x - from.x, to.y - from.y) > TELL_REACH) continue;
        t.told.push(tid);
        this.tell(from, to, t);
      }
    }
  }

  tell(from, to, t) {
    const v = this.game.village;
    const r = t.rumor && v?.rumors?.list?.find?.((x) => x.id === t.rumor);
    if (r) {
      if (typeof v.rumors.hear === 'function') safe(() => v.rumors.hear(r, to.id, from.id, () => 0.5));
      if (!r.heardBy.includes(to.id)) r.heardBy.push(to.id);
    }
    this.heard(to.id, t.warn);
    sayOver(from, `${shortName(to)}. Not here. I found something… about the old stones.`, 'whisper');
    this.game.bus?.emit('god_warning_told', { id: t.warn, from: from.id, to: to.id });
  }

  // ---------------------------------------------------------------- pushing back

  // Words at the stones to someone who knows: kind words soothe, hard words prove it.
  onWords(e, text) {
    if (!this.knownCount(e?.id)) return 0;
    const k = tone(text).kind;
    if (k > 0) return this.soothe(e, 6);
    if (k < 0) return this.worsen(e, 8);
    return 0;
  }
  onDream(e, text) {
    if (!this.knownCount(e?.id)) return 0;
    const k = tone(text).kind;
    if (k > 0) return this.soothe(e, 5);
    if (k < 0) return this.worsen(e, 8);
    return 0;
  }
  onSign(e, ominous) {
    if (!this.knownCount(e?.id)) return 0;
    return ominous ? this.worsen(e, 4) : this.soothe(e, 3);
  }
  onGift(e) {
    if (!this.knownCount(e?.id)) return 0;
    // The devout take a gift as proof the warnings lie; the afraid as the thread it pulls.
    return bentOf(e.id, 'devout') >= bentOf(e.id, 'afraid') ? this.soothe(e, 5) : this.worsen(e, 5);
  }
  soothe(e, n) {
    this.pushed.soothed++;
    this.god.faith.addFear(e, -n);
    return -n;
  }
  worsen(e, n) {
    this.pushed.worse++;
    this.god.faith.addFear(e, n);
    return n;
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return { found: this.found, people: this.people, errands: this.errands.slice(-20), tellers: this.tellers.slice(-20), day: this.day, pushed: this.pushed };
  }

  deserialize(d) {
    if (!d || typeof d !== 'object') return;
    const ok = (id) => typeof id === 'string' && !!WARNINGS[id];
    const minor = (pid) => {
      const e = this.game.entities?.get?.(pid);
      return !!e && isMinor(this.game, e);
    };
    this.found = {};
    for (const [id, r] of Object.entries(d.found || {})) if (ok(id) && r && typeof r.by === 'string' && !minor(r.by)) this.found[id] = { by: r.by, day: Number(r.day) || 1, how: String(r.how || ''), finders: (Array.isArray(r.finders) ? r.finders : [r.by]).filter((x) => typeof x === 'string' && !minor(x)) };
    this.people = {};
    for (const [pid, m] of Object.entries(d.people || {})) {
      if (minor(pid) || !m || typeof m !== 'object') continue;
      const k = {};
      // "Found" only for a warning that is found; otherwise it was heard (a save may disagree).
      for (const [w, how] of Object.entries(m)) if (ok(w) && (how === 'found' || how === 'heard')) k[w] = how === 'found' && !this.found[w] ? 'heard' : how;
      this.people[pid] = k;
    }
    this.errands = (Array.isArray(d.errands) ? d.errands : []).filter((x) => x && ok(x.warn) && typeof x.id === 'string' && !minor(x.id));
    this.tellers = (Array.isArray(d.tellers) ? d.tellers : []).filter((x) => x && ok(x.warn) && typeof x.from === 'string' && !minor(x.from)).map((x) => ({ ...x, told: Array.isArray(x.told) ? x.told : [] }));
    this.day = Number.isFinite(d.day) ? d.day : null;
    this.pushed = { soothed: Number(d.pushed?.soothed) || 0, worse: Number(d.pushed?.worse) || 0 };
  }
}
