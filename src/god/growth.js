// The village grows (god game, step 9; DESIGN §52.3). `god.growth`.
//
// Population moves with births (births.js), deaths, people leaving and the odd newcomer from the
// wider world (a traveller who stays, a widow from Brindlecombe with her child, a builder sent for
// from Brightwater), held in check by food, coin, land and danger, so the village neither
// explodes nor dies out on its own:
//   pressure()   -1 (room to grow) .. 1 (full): the price of food, how the houses are getting by,
//                how crowded they are, the flames against what the Wellstone bears, and the
//                village's size against what the vale feeds;
//   danger()     0 .. 1: raids of late, deaths to the great ones, the ward thinned past its count.
// Each morning, by rules: a newcomer may come when there is room and the vale is safe (they keep
// threshold night under the chapel roof, as the lore says, then live in an empty house or lodge
// at the Kettle); when the village is full or a house desperate for long, someone the game made
// (or a background son or daughter) goes down to Brightwater; two grown people with no partner who
// like each other may start courting (a step-7 match: courting, then joining flames). It keeps
// the village's size over time (history) and the births and deaths of late (events), for the
// village view.
//
//   population()      the people the game shows, living (babies and newcomers too)
//   history           [{ day, pop, kids, babies, houses, flames, births, deaths }]
//   events            [{ day, kind: birth|death|arrived|left, id, name, text }]
//   people            the newcomers this game made (saved; made again on load)

import { isMinor } from '../core/people.js';
import { shortName } from './names.js';
import { bondOf, setTag, adjust, kinIds } from './kin.js';
import { houseTitle } from './households.js';
import { makeProfile, placePerson, refreshPerson, ageFrom, looksFor, safe } from './newfolk.js';
import { FLAMES_BEAR } from './building_data.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const FEEDS = 34; // how many the vale's fields and trades feed easily (the people the game shows)
export const NEWCOMER_CHANCE = 0.05;
export const COMER_GAP = 6; // days between newcomers // a morning's chance of a newcomer when there is room
export const LEAVE_CHANCE = 0.06; // a morning's chance someone leaves when the village is full
export const MATCH_GAP = 8; // days between new matches the village starts

// Newcomers (LORE §5: people let in from outside keep threshold night under the chapel roof).
const COMERS = Object.freeze([
  { first: 'Marta', last: 'Brook', sex: 'f', age: 31, role: 'weaver', from: 'Brindlecombe', why: 'a widow from Brindlecombe', child: { first: 'Tib', sex: 'm', age: 6 } },
  { first: 'Jonah', last: 'Fell', sex: 'm', age: 27, role: 'carter', from: 'Brightwater', why: 'a carter who stayed' },
  { first: 'Ysolde', last: 'Marsh', sex: 'f', age: 23, role: 'herb-gatherer', from: 'Saltmere', why: 'a traveller from Saltmere who stayed' },
  { first: 'Aldo', last: 'Penn', sex: 'm', age: 35, role: 'cooper', from: 'Cinderwick', why: 'a cooper from Cinderwick, looking for work' },
  { first: 'Gwen', last: 'Tarrow', sex: 'f', age: 29, role: 'shepherd', from: 'the hill farms', why: 'a shepherd off the hill farms, burned out by bandits' },
  { first: 'Ewan', last: 'Lark', sex: 'm', age: 24, role: 'farmhand', from: 'Brightwater', why: 'a farmhand looking for a place' },
]);
const BUILDER = Object.freeze({ first: 'Rook', last: 'Mason', sex: 'm', age: 40, role: 'builder', from: 'Brightwater', why: 'a builder sent for from Brightwater' });

// How many people a household's background kin lines stand for ("his three younger sisters" is
// three; tester, step 9: lines were counted, not people).
const NUMS = { two: 2, three: 3, four: 4, five: 5, six: 6 };
export function kinCount(h) {
  let n = 0;
  for (const k of h?.kin || []) {
    const m = /\b(two|three|four|five|six)\b/i.exec(k);
    n += m && /s\b|s,|s$/.test(k.split(',')[0]) ? NUMS[m[1].toLowerCase()] : 1;
  }
  return n;
}

const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

export class Growth {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.history = [];
    this.events = [];
    this.people = {}; // id -> { id, name, sex, born, age0, arrived, role, from, house, home, kind: 'newcomer', left }
    this.comers = 0;
    this.lastRaid = -99;
    this.lastMatch = -99;
    this.leftKin = 0;
    this.expected = []; // { day, kind: 'builder'|'comer' }
    this.seq = 0;
    this.rand = Math.random;
    this._day = null;
    this._t = 0;
    this._listening = false;
    // Tests and the browser check: newcomers now (a larger village to measure).
    this.hooks = {
      arrive: (i = null) => this.arrive(COMERS[(i ?? this.comers) % COMERS.length], {}),
      crowd: (n) => {
        const out = [];
        for (let i = 0; i < n; i++) {
          const c = COMERS[i % COMERS.length];
          out.push(this.arrive({ ...c, first: i < COMERS.length ? c.first : `${c.first} ${['the younger', 'of the hills', 'from the road'][i % 3]}`.split(' ')[0], child: null }));
        }
        return out.filter(Boolean);
      },
      builder: () => this.arrive(BUILDER),
    };
  }

  get today() {
    return this.game.clock?.day ?? 1;
  }

  get H() {
    return this.god.households;
  }

  entity(id) {
    return safe(() => this.game.entities?.get?.(id), null);
  }

  alive(e) {
    return !!e && !e.dead && !e.removed && !safe(() => this.game.murder?.isDead?.(e.id), false);
  }

  yearDays() {
    return safe(() => this.game.calendar?.yearDays?.(), null) || this.game.settings?.yearDays || 12;
  }

  living() {
    return (safe(() => this.god.people(), []) || []).filter((e) => this.alive(e) && !e.presence);
  }

  population() {
    return this.living().length;
  }

  // ---------------------------------------------------------------- the checks

  danger() {
    let d = 0;
    const since = this.today - this.lastRaid;
    if (since <= 1) d += 0.5;
    else if (since <= 4) d += 0.3;
    else if (since <= 8) d += 0.12;
    const deaths = this.events.filter((x) => x.kind === 'death' && this.today - x.day <= 6).length;
    d += Math.min(0.35, deaths * 0.12);
    d += Math.min(0.3, (this.god.building?.wardThin || 0) * 0.1);
    if (this.god.raids?.great && !this.god.raids.great.outcome) d += 0.3;
    return clamp(d, 0, 1);
  }

  pressure() {
    const H = this.H;
    let p = 0;
    const food = safe(() => this.god.economy?.price?.('food'), null);
    if (Number.isFinite(food)) p += clamp((food - 1) * 0.8, -0.25, 0.5);
    const houses = (H?.all?.() || []).filter((h) => !H.isEmpty(h) && !h.bg);
    if (houses.length) {
      const bad = houses.filter((h) => ['struggling', 'desperate'].includes(H.standing(h))).length / houses.length;
      p += bad * 0.6 - 0.1;
      let over = 0;
      for (const h of houses) over += safe(() => this.god.births?.room?.(h.id)?.over, 0) || 0;
      p += Math.min(0.3, over * 0.06);
    }
    const flames = safe(() => this.god.building?.flamesNow?.(), 38) ?? 38;
    if (flames >= FLAMES_BEAR) p += 0.15;
    const pop = this.population();
    p += clamp((pop - FEEDS) / FEEDS, -0.3, 0.6);
    return clamp(p, -1, 1);
  }

  // ---------------------------------------------------------------- events

  note(kind, id, name, text = null) {
    const ev = { day: this.today, kind, id, name, text };
    this.events.push(ev);
    if (this.events.length > 60) this.events.shift();
    return ev;
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    if (!bus?.on) return;
    for (const ev of ['death', 'villager_killed', 'villager_died']) {
      bus.on(ev, (p) => safe(() => {
        const e = p?.entity || this.entity(p?.id);
        if (!e || !(e.profile || e.id === 'lyra') || this.events.some((x) => x.kind === 'death' && x.id === e.id)) return;
        if (!e.dead && !safe(() => this.game.murder?.isDead?.(e.id), false)) return;
        this.note('death', e.id, e.name || e.id);
      }));
    }
    bus.on('god_raid', () => {
      this.lastRaid = this.today;
    });
    bus.on('god_raid_warn', () => {
      this.lastRaid = this.today;
    });
  }

  // ---------------------------------------------------------------- newcomers and leavers

  // Where a newcomer can live: an empty house (the Wayhouse first), else lodging at the Kettle.
  homeFor() {
    const B = this.god.building;
    const empty = B?.flamesNow?.() < FLAMES_BEAR + (B?.wardThin || 0) ? B?.emptyHouse?.() : null;
    return empty ? { house: empty, own: true } : { house: 'ember_kettle', own: false };
  }

  arrive(spec, { reason = null } = {}) {
    const id = `kin_${++this.seq}`;
    const Y = this.yearDays();
    const rec = { id, name: `${spec.first} ${spec.last}`, sex: spec.sex, age0: spec.age, arrived: this.today, born: this.today - spec.age * Y, role: spec.role, from: spec.from, why: reason || spec.why, kind: 'newcomer', house: null, home: null };
    const where = this.homeFor();
    rec.home = where.house;
    this.people[id] = rec;
    const e = this.make(rec);
    if (!e) {
      delete this.people[id];
      return null;
    }
    const H = this.H;
    let h = null;
    if (where.own) h = H.found({ members: [id], house: where.house, flame: spec.last, note: `${rec.why}, let in on threshold night.`, store: { coin: 18, food: 7, firewood: 4, repair: 70, tools: [], things: [] }, income: spec.role === 'builder' ? 3 : 2.5 });
    else h = H.found({ members: [id], house: 'ember_kettle', flame: spec.last, tenure: 'lodges', note: `${rec.why}, lodging at the Kettle.`, store: { coin: 14, food: 4, firewood: 2, repair: 100, tools: [], things: [] }, income: 2.2 });
    rec.house = h?.id || null;
    // The first night under the chapel roof (threshold night).
    if (h) h.sleeps[id] = 'chapel';
    rec.threshold = this.today;
    this.note('arrived', id, rec.name, `${rec.name}, ${rec.why}, came into the vale and was let in.`);
    if (h) H.moment(h, null, 'arrived', `${rec.name}, ${rec.why}, was let in at the gate. ${spec.sex === 'f' ? 'She' : 'He'} keeps threshold night under the chapel roof, then ${where.own ? `lives at ${safe(() => this.game.locations.get(where.house).name, 'an empty house')}` : 'lodges at the Kettle'}.`, id);
    // A child who came with them (a widow's boy): under their flame.
    if (spec.child) {
      const cid = `kin_${++this.seq}`;
      const crec = { id: cid, name: `${spec.child.first} ${spec.last}`, sex: spec.child.sex, age0: spec.child.age, arrived: this.today, born: this.today - spec.child.age * Y, role: null, from: spec.from, why: `${spec.first}'s child`, kind: 'newcomer', house: rec.house, home: rec.home, parents: [id] };
      this.people[cid] = crec;
      const ce = this.make(crec);
      if (ce && h) {
        h.members.push(cid);
        h.sleeps[cid] = 'chapel';
        setTag(this.god, id, cid, 'child');
        setTag(this.god, cid, id, 'parent');
        adjust(this.god, id, cid, { warmth: 90, trust: 70 }, 'her child');
        adjust(this.god, cid, id, { warmth: 85, trust: 85 }, 'a parent');
        this.note('arrived', cid, crec.name);
      }
    }
    // Everyone grown nods at a newcomer (a little warmth from the nearest houses).
    for (const o of this.living().slice(0, 30)) if (o.id !== id && !isMinor(this.game, o) && H.neighbours(o.id, id)) adjust(this.god, o.id, id, { warmth: 8, trust: 5 }, 'a newcomer');
    this.comers++;
    if (spec.role !== 'builder') this.lastComer = this.today;
    this.game.bus?.emit('god_growth', { kind: 'arrived', id });
    return e;
  }

  // Who a newcomer's child came with (fix round 3: never shown as a newborn of one parent).
  originWords(id) {
    const rec = this.people[id];
    if (!rec) return null;
    const ps = (rec.parents || []).map((x) => this.people[x]?.name || safe(() => this.game.entities.get(x).name, null)).filter(Boolean);
    if (!ps.length) return `came from ${rec.from}`;
    const par = this.people[rec.parents[0]];
    const rel = par?.sex === 'f' ? 'mother' : 'father';
    return `came up the road from ${rec.from} with ${rec.sex === 'f' ? 'her' : 'his'} ${rel}, ${ps[0]}${/widow/.test(par?.why || '') ? ` (a widow: the ${rel === 'mother' ? 'father' : 'mother'} died in ${rec.from})` : ''}`;
  }

  cardFor(id) {
    const rec = this.people[id];
    if (!rec) return [];
    const out = [];
    if (rec.parents?.length) out.push(`${cap(this.originWords(id))}, on day ${rec.arrived}. Not born here.`);
    else out.push(`Came to Hearthvale from ${rec.from} on day ${rec.arrived}: ${rec.why}.`);
    for (const k of Object.values(this.people)) if ((k.parents || []).includes(id)) out.push(`${rec.sex === 'f' ? 'Mother' : 'Father'} of ${k.name.split(' ')[0]}, who came with ${rec.sex === 'f' ? 'her' : 'him'}.`);
    return out;
  }

  make(rec) {
    const Y = this.yearDays();
    const age = rec.age0 + ageFrom(rec.arrived, this.today, Y);
    const prof = makeProfile({ id: rec.id, name: rec.name, sex: rec.sex, age, home: rec.home, kind: 'newcomer', role: rec.role || undefined, parents: rec.parents || [], looks: looksFor(rec.id, rec.sex), personality: `${rec.name}, ${rec.why}. Came to Hearthvale from ${rec.from}.`, facts: [{ id: `${rec.id}_from`, text: `${rec.name} came to Hearthvale from ${rec.from}: ${rec.why}.`, minFamiliarity: 0, topic: 'people' }], work: rec.role === 'builder' ? 'town_square' : undefined, doing: rec.role ? `about the village (${rec.role})` : undefined });
    const L = safe(() => this.game.locations?.get?.(rec.home), null);
    const e = placePerson(this.game, prof, L?.center || null);
    if (!e) return null;
    safe(() => this.game.calendar?.registerBorn?.(rec.id, rec.arrived, rec.age0));
    refreshPerson(this.game, e, { ...rec, born: rec.born }, Y);
    return e;
  }

  // Someone goes down to Brightwater: only people the game made (a newcomer, a grown child born
  // here) or a background son or daughter of a house; never a child alone, never a canon villager.
  leave(ids, why = 'the village has no room for them') {
    const gone = [];
    for (const id of ids) {
      const e = this.entity(id);
      const rec = this.people[id] || this.god.births?.people?.[id];
      if (!e || !rec || isMinor(this.game, e)) continue;
      const h = this.H?.of(id);
      const kids = h ? this.H.children(h).filter((c) => kinIds(this.god, id).has(c.id) && (this.H.grown(h).length <= 1)) : [];
      for (const x of [e, ...kids]) {
        if (h) {
          h.members = h.members.filter((m) => m !== x.id);
          delete h.sleeps[x.id];
          this.H.fixHead(h);
        }
        x.removed = true;
        const r = this.people[x.id] || this.god.births?.people?.[x.id];
        if (r) r.left = this.today;
        this.note('left', x.id, x.name, `${x.name} went down to Brightwater: ${why}.`);
        gone.push(x.id);
      }
      if (h) this.H.moment(h, null, 'left', `${shortName(e)} went down the Bright Road to Brightwater: ${why}.`, id);
    }
    if (gone.length) this.game.bus?.emit('god_growth', { kind: 'left', ids: gone });
    return gone;
  }

  // A background son or daughter of a house goes (the Pike girls, the Holloways' boy): the house
  // eats less, and the village notes it.
  leaveKin(h, why) {
    if (!h?.kin?.length) return null;
    const NUM = ['one', 'two', 'three', 'four', 'five'];
    let name = null;
    for (let i = 0; i < h.kin.length && !name; i++) {
      const k = h.kin[i];
      const m = /^(his|her|their) (two|three|four|five) (younger |older )?(sisters|brothers|daughters|sons)$/i.exec(k);
      if (m) {
        const n = NUM.indexOf(m[2].toLowerCase()) + 1;
        const noun = m[4].replace(/s$/, '');
        name = `the eldest of ${m[1].toLowerCase()} ${m[3] || ''}${m[4]}`.replace(/\s+/g, ' ');
        h.kin[i] = n - 1 >= 2 ? `${m[1]} ${NUM[n - 2]} ${m[3] || ''}${m[4]}`.replace(/\s+/g, ' ') : `${m[1]} ${m[3] || ''}${noun}`.replace(/\s+/g, ' ');
        // "his" is the one the game shows under the flame (Wys), not its head (Nan Pike).
        const shown = (h.members || []).map((id) => this.entity(id)).find((e) => e && this.alive(e));
        const head = shown ? shortName(shown) : h.head ? shortName(this.entity(h.head) || { name: h.head }) : 'the house';
        name = `${head === 'the house' ? 'A' : `${head}'s`} ${m[3] || ''}${noun}`.replace(/\s+/g, ' ').replace(/^(\w)/, (c) => c.toUpperCase());
      }
    }
    if (!name) {
      const who = h.kin.find((k) => /\b(son|daughter|boy|girl)\b/i.test(k) && h.kin.length > 1);
      if (!who) return null;
      h.kin = h.kin.filter((k) => k !== who);
      name = who.split(',')[0];
    }
    h.kinEat = Math.max(0, (h.kinEat || 0) - 0.9);
    this.leftKin++;
    this.note('left', null, name, `${name} (${houseTitle(h)}) went down to Brightwater: ${why}.`);
    this.H.moment(h, null, 'left', `${name} went down to Brightwater to find work: ${why}.`, h.head);
    return name;
  }

  sendForBuilder(P) {
    if (this.expected.some((x) => x.kind === 'builder')) return false;
    this.expected.push({ day: this.today + 2, kind: 'builder', n: P?.n || null });
    return true;
  }

  // ---------------------------------------------------------------- matches

  unattached(e) {
    if (!this.alive(e) || isMinor(this.game, e) || e.presence) return false;
    const age = safe(() => this.game.calendar?.ageOf?.(e.id), null) ?? e.profile?.age;
    if (!Number.isFinite(age) || age < 18 || age > 60) return false;
    if (e.profile?.role === 'keeper of the Chapel of the Hearth' || e.id === 'aveline') return false;
    for (const o of this.living()) {
      const b = bondOf(this.god, e.id, o.id);
      if (b && (b.label === 'spouse' || b.label === 'partner' || b.label === 'sweet on')) return false;
    }
    if ((this.H?.threads?.list || []).some((t) => t.kind === 'match' && !t.done && (t.a === e.id || t.b === e.id))) return false;
    return true;
  }

  maybeMatch() {
    if (this.today - this.lastMatch < MATCH_GAP) return null;
    const free = this.living().filter((e) => this.unattached(e));
    let best = null;
    let bw = 25;
    for (const a of free) {
      for (const b of free) {
        if (a.id >= b.id || kinIds(this.god, a.id).has(b.id)) continue;
        const aa = safe(() => this.game.calendar?.ageOf?.(a.id), null) ?? a.profile?.age;
        const ba = safe(() => this.game.calendar?.ageOf?.(b.id), null) ?? b.profile?.age;
        if (Math.abs(aa - ba) > 12) continue;
        const w = Math.min(bondOf(this.god, a.id, b.id)?.warmth ?? 0, bondOf(this.god, b.id, a.id)?.warmth ?? 0);
        if (w > bw) {
          bw = w;
          best = [a, b];
        }
      }
    }
    if (!best) return null;
    this.lastMatch = this.today;
    const [a, b] = best;
    const t = { id: `match_${a.id}_${b.id}`, house: this.H.of(a.id)?.id || null, kind: 'match', a: a.id, b: b.id, by: null, about: 'the village has noticed', heat: 30, owed: 0, overdue: 0, flared: false, stage: '', last: null };
    this.H.threads.list.push(t);
    adjust(this.god, a.id, b.id, { warmth: 5 }, 'noticed each other');
    adjust(this.god, b.id, a.id, { warmth: 5 }, 'noticed each other');
    this.H.moment(this.H.of(a.id), null, 'match', `${shortName(a)} and ${shortName(b)} have been seen walking out together after the dusk bell.`, a.id);
    return t;
  }

  // ---------------------------------------------------------------- time

  update(dt) {
    this._t += dt;
    if (this._t < 1) return;
    this._t = 0;
    const day = this.today;
    const hour = this.game.clock?.hour ?? 12;
    if (this._day == null) this._day = day;
    if (day !== this._day && hour >= 6) {
      this._day = day;
      safe(() => this.morning());
    }
  }

  morning() {
    const H = this.H;
    // Threshold night is over: newcomers sleep at home from today.
    for (const rec of Object.values(this.people)) {
      if (rec.left) continue;
      const h = H?.of(rec.id);
      if (h && h.sleeps[rec.id] === 'chapel' && this.today > rec.threshold) delete h.sleeps[rec.id];
      if (h) rec.home = h.house;
      const e = this.entity(rec.id);
      if (e) refreshPerson(this.game, e, rec, this.yearDays());
    }
    // Someone sent for (a builder from Brightwater) arrives.
    for (const x of this.expected.filter((y) => y.day <= this.today)) {
      this.expected.splice(this.expected.indexOf(x), 1);
      if (x.kind === 'builder') this.arrive(BUILDER);
    }
    const press = this.pressure();
    const danger = this.danger();
    // A newcomer when there is room and the vale is safe.
    if (press < 0.15 && danger < 0.4 && this.comers < COMERS.length && this.today - (this.lastComer ?? -99) >= COMER_GAP) {
      const chance = NEWCOMER_CHANCE * (1 - press) * (1 - danger);
      if (this.rand() < chance) this.arrive(COMERS[this.comers % COMERS.length]);
    }
    // Someone goes down to Brightwater when the village is full or a house desperate for long.
    if (press > 0.45 || danger > 0.7) {
      if (this.rand() < LEAVE_CHANCE * (1 + press)) {
        const made = this.living().filter((e) => (this.people[e.id] || this.god.births?.people?.[e.id]) && !isMinor(this.game, e));
        if (made.length) this.leave([made[Math.floor(this.rand() * made.length)].id], press > 0.45 ? 'there is not enough to go round' : 'the raids');
        else {
          const h = (H?.all?.() || []).filter((x) => x.kin?.length > 1).sort((a, b) => (b.lean || 0) - (a.lean || 0))[0];
          if (h) this.leaveKin(h, 'there is not enough to go round');
        }
      }
    }
    for (const h of H?.all?.() || []) if ((h.lean || 0) >= 5 && h.kin?.length > 1 && this.rand() < 0.2) this.leaveKin(h, `${houseTitle(h)} cannot feed everyone`);
    this.maybeMatch();
    this.census();
  }

  census() {
    const ppl = this.living();
    const kids = ppl.filter((e) => isMinor(this.game, e));
    const babies = ppl.filter((e) => (safe(() => this.god.births?.ageOf?.(e), null) ?? e.profile?.age ?? 9) < 2);
    const H = this.H;
    const row = {
      day: this.today,
      pop: ppl.length,
      kids: kids.length,
      babies: babies.length,
      bg: (H?.all?.() || []).reduce((n, h) => n + (H.isEmpty(h) ? 0 : kinCount(h)), 0),
      houses: (H?.all?.() || []).filter((h) => !H.isEmpty(h)).length,
      flames: safe(() => this.god.building?.flamesNow?.(), null),
      built: Object.values(this.god.building?.houses || {}).filter((x) => x.kind === 'house').length,
      births: this.events.filter((x) => x.kind === 'birth' && x.day === this.today - 1).length,
      deaths: this.events.filter((x) => x.kind === 'death' && x.day === this.today - 1).length,
    };
    const last = this.history[this.history.length - 1];
    if (last?.day === row.day) this.history[this.history.length - 1] = row;
    else this.history.push(row);
    if (this.history.length > 120) this.history.shift();
    return row;
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return { v: 1, day: this._day, seq: this.seq, history: this.history.slice(-120), events: this.events.slice(-60), people: JSON.parse(JSON.stringify(this.people)), comers: this.comers, lastComer: this.lastComer ?? null, lastRaid: this.lastRaid, lastMatch: this.lastMatch, leftKin: this.leftKin, expected: this.expected.map((x) => ({ ...x })) };
  }

  deserialize(d) {
    if (!d || typeof d !== 'object') return;
    const num = (v, lo, hi, dflt) => (Number.isFinite(v) ? clamp(v, lo, hi) : dflt);
    this._day = Number.isFinite(d.day) ? d.day : null;
    this.seq = num(d.seq, 0, 1e6, 0);
    this.history = Array.isArray(d.history) ? d.history.filter((r) => r && Number.isFinite(r.day)).slice(-120) : [];
    this.events = Array.isArray(d.events) ? d.events.filter((x) => x && typeof x.kind === 'string').slice(-60) : [];
    this.people = {};
    for (const [id, r] of Object.entries(d.people || {})) if (r && /^kin_\d+$/.test(id) && typeof r.name === 'string' && Number.isFinite(r.arrived)) this.people[id] = { ...r, id };
    this.comers = num(d.comers, 0, 99, 0);
    this.lastComer = Number.isFinite(d.lastComer) ? d.lastComer : null;
    this.lastRaid = num(d.lastRaid, -99, 1e6, -99);
    this.lastMatch = num(d.lastMatch, -99, 1e6, -99);
    this.leftKin = num(d.leftKin, 0, 99, 0);
    this.expected = Array.isArray(d.expected) ? d.expected.filter((x) => x && Number.isFinite(x.day)) : [];
  }

  afterBegin() {
    this.listen();
    if (this._day == null) this._day = this.today;
    for (const rec of Object.values(this.people)) {
      if (rec.left) continue;
      const h = this.H?.get(rec.house) || this.H?.of(rec.id);
      if (h) rec.home = h.house;
      this.make(rec);
      if (h && !this.H.of(rec.id)) h.members.push(rec.id);
    }
    if (!this.history.length) this.census();
  }
}
