// Houses and families (god game, step 7; DESIGN §49). `god.households`.
//
// Every grown person belongs to one household that lives in a real house in the vale (LORE
// §5's family flames), and so does every child. A household has a head, members (children,
// the old and the sick are its dependants), a shared purse and larder, and what the house
// needs. Each morning, by offline rules: the house eats and burns its firewood, its work
// brings in a little coin (step 8's work and trade will fill and empty the purse instead),
// it buys what it is short of, the roof wears; how it is getting by follows from that
// (comfortable, getting by, struggling, desperate). Hard times heat its quarrels and may send
// someone to the stones.
//
// Families act like families (§49.2): a gift to one changes how their kin see them and the
// god; a death grieves the house (and a head's death passes the flame; children left with no
// grown kin are taken under someone's flame); a follower's choice can divide a family; a
// child's illness drives a parent to the stones. Each household carries a few family threads
// (threads.js) that flare and mend; Claude thinks at the turning points, one call each.
//
//   of(id)                 the household a person belongs to
//   byHouse(locId)         the households living in a house (two flames may share a roof)
//   members(hid)           the living members (entities); dependants(hid)
//   roleOf(id)             head | spouse | partner | child | ward | dependant | member | lodger
//   standing(hid)          'comfortable' | 'getting by' | 'struggling' | 'desperate'
//   needs(hid)             what the house needs now: [{ kind, text }]
//   deposit / spend / stock / draw     the purse and the larder (seams for step 8)
//   fallIll(id, days)      someone sick (a child's illness drives a parent to the stones)
//   moments                the family moments, newest last (the card, the log)

import { HOUSEHOLDS, THREADS, FRAIL, STANDING, EMPTY_HOUSES } from './households_data.js';
import { COMPANION_ID } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { shortName } from './names.js';
import { bondOf, adjust, kinIds, mourners, confidants } from './kin.js';
import { Threads } from './threads.js';
import { FEAR } from './reactions.js';
import { Bonds } from '../ai/social/bonds.js';

const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

export const FOOD_PRICE = 1; // coin for a day's meals for one
export const WOOD_PRICE = 1; // coin for a day's firewood for the house
export const REPAIR_COST = 18; // coin to mend a roof by REPAIR_MEND
export const REPAIR_MEND = 30;
export const WEEK = 7;
export const SICK_CHANCE = 0.03; // a child or a frail elder, each morning
export const SICK_DAYS = [3, 5];
export const GRIEF_DEATH = 85; // a death's grief in those who held them dear

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const r1 = (v) => Math.round(v * 10) / 10;

function freshHouse(d) {
  return {
    id: d.id,
    flame: d.flame,
    house: d.house,
    tenure: d.tenure,
    head: d.head,
    members: [...d.members],
    sleeps: { ...(d.sleeps || {}) },
    kin: [...(d.kin || [])],
    headKin: d.headKin || null, // a background head (Nan Pike), never an entity
    kinEat: Number.isFinite(d.kinEat) ? d.kinEat : (d.kin || []).length * 0.9,
    bg: !(d.members || []).length, // a background flame: nobody the game shows
    store: { coin: d.store.coin, food: d.store.food, firewood: d.store.firewood, repair: d.store.repair, tools: [...d.store.tools], things: [...d.store.things] },
    income: d.income,
    note: d.note,
    gone: [], // { id, name, day } who died under this flame
    joined: [], // flames joined into this one
    lean: 0, // days in a row of going short
  };
}

// "The Reed house"; "The chapel" (its flame is already "the chapel").
export function houseTitle(h) {
  if (!h) return '';
  return /^the /i.test(h.flame) ? h.flame[0].toUpperCase() + h.flame.slice(1) : `The ${h.flame} house`;
}
export function flameWords(h) {
  return /^the /i.test(h.flame) ? `${h.flame}'s flame` : `the ${h.flame} flame`;
}
const NEED_WORDS = Object.freeze({ food: 'food running out', firewood: 'no firewood', repair: 'a leaking roof', sick: 'someone sick', coin: 'no coin' });

export const SMALL_NEWS = new Set(['help', 'debt', 'standing', 'sold', 'trade', 'gift', 'apprentice', 'well', 'child_wish', 'blessed', 'mended']);

export class Households {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.houses = new Map();
    for (const d of HOUSEHOLDS) this.houses.set(d.id, freshHouse(d));
    this.sick = {}; // id -> { until (day), since (day) }
    this.moments = []; // { day, t, house, thread?, kind, text, who, by }
    this.threads = new Threads(this);
    this.threads.seed(THREADS);
    this._day = null;
    this._t = 0;
    this._listening = false;
    this.rand = Math.random;
  }

  get today() {
    return this.game.clock?.day ?? 1;
  }

  entity(id) {
    return this.game.entities?.get?.(id) || null;
  }

  // ---------------------------------------------------------------- who lives where

  all() {
    return [...this.houses.values()];
  }

  get(hid) {
    return this.houses.get(hid) || null;
  }

  of(id) {
    const pid = typeof id === 'string' ? id : id?.id;
    if (!pid) return null;
    for (const h of this.houses.values()) if (h.members.includes(pid)) return h;
    return null;
  }

  byHouse(locId) {
    return this.all().filter((h) => h.house === locId);
  }

  emptyHouse(locId) {
    return EMPTY_HOUSES[locId] || null;
  }

  alive(e) {
    return !!e && !e.dead && !e.removed && !safe(() => this.game.murder?.isDead?.(e.id), false);
  }

  members(hid) {
    const h = typeof hid === 'string' ? this.get(hid) : hid;
    if (!h) return [];
    return h.members.map((id) => this.entity(id)).filter((e) => this.alive(e));
  }

  minor(e) {
    return !!e && safe(() => isMinor(this.game, e), false);
  }

  grown(hid) {
    return this.members(hid).filter((e) => !this.minor(e));
  }

  children(hid) {
    return this.members(hid).filter((e) => this.minor(e));
  }

  dependants(hid) {
    return this.members(hid).filter((e) => this.minor(e) || FRAIL.has(e.id) || this.isSick(e.id));
  }

  // Where a member sleeps (Wys bunks at the guardhouse; a child taken under a flame moves in).
  sleepsAt(id) {
    const h = this.of(id);
    if (!h) return null;
    return h.sleeps[id] || h.house;
  }

  roleOf(id) {
    const h = this.of(id);
    if (!h) return null;
    if (h.tenure === 'lodges' && h.members.length === 1) return 'lodger';
    if (h.head === id) return 'head';
    const e = this.entity(id);
    const head = h.head;
    const b = head ? bondOf(this.god, head, id) : null;
    if (b?.label === 'spouse') return 'spouse';
    if (b?.label === 'partner') return 'partner';
    if (this.minor(e) && b?.label === 'under their flame') return 'ward';
    if (this.minor(e)) return h.adopted?.includes(id) ? 'ward' : 'child';
    if (FRAIL.has(id) || this.isSick(id)) return 'dependant';
    if (b?.label === 'child') return 'grown child';
    if (b?.label === 'parent') return 'parent';
    if (!head && h.headKin) return 'grown child'; // Wys under Nan Pike's flame
    return 'member';
  }

  // A flame with nobody left under it (all died, or the children were taken in elsewhere).
  isEmpty(h) {
    return !!h && !h.bg && !this.members(h).length && !h.kin.length;
  }

  neighbours(a, b) {
    const ha = this.of(a);
    const hb = this.of(b);
    if (!ha || !hb) return false;
    if (ha === hb || ha.house === hb.house) return true;
    const pa = this.housePoint(ha.house);
    const pb = this.housePoint(hb.house);
    return !!pa && !!pb && Math.hypot(pa.x - pb.x, pa.y - pb.y) < 14 * 16;
  }

  housePoint(locId) {
    const L = safe(() => this.game.locations?.get?.(locId));
    return L?.center || null;
  }

  // Every grown person in one household, and every child (a new villager, an old save).
  ensure() {
    const g = this.game;
    for (const e of safe(() => this.god.people(), []) || []) {
      if (e.presence || !this.alive(e) || this.of(e.id)) continue;
      const home = e.id === COMPANION_ID ? 'chandlery' : e.profile?.home;
      let h = null;
      if (this.minor(e)) {
        // A child goes with a parent or whoever's flame they are under.
        for (const k of kinIds(this.god, e.id)) {
          const kh = this.of(k);
          if (kh) {
            h = kh;
            break;
          }
        }
      }
      if (!h && home) h = this.byHouse(home).find((x) => x.tenure !== 'lodges') || null;
      if (!h) {
        const hid = `own_${e.id}`;
        h = freshHouse({ id: hid, flame: String(e.name || e.id).split(' ').pop(), house: home || 'town_square', tenure: 'rents', head: e.id, members: [], store: { coin: 15, food: 7, firewood: 5, repair: 60, tools: [], things: [] }, income: 2, note: 'A household of their own.' });
        this.houses.set(hid, h);
      }
      h.members.push(e.id);
      if (!h.head && !this.minor(e)) h.head = e.id;
    }
    // A head who is gone or a child hands the flame on.
    for (const h of this.houses.values()) this.fixHead(h);
    void g;
  }

  fixHead(h) {
    const headE = h.head && this.entity(h.head);
    if (h.head && h.members.includes(h.head) && (!headE || (this.alive(headE) && !this.minor(headE)))) return h.head;
    if (h.head && !headE && h.members.includes(h.head)) return h.head; // a bare world: keep it
    const grown = this.grown(h);
    const was = h.head;
    // The spouse first, then the eldest grown member (fix round 1: Lyra as anyone).
    const spouse = was ? grown.find((e) => bondOf(this.god, was, e.id)?.label === 'spouse') : null;
    const eldest = grown.sort((x, y) => (y.profile?.age || 0) - (x.profile?.age || 0))[0];
    if (h.headKin && !was) return (h.head = null); // the head is someone the game does not show
    h.head = spouse?.id || eldest?.id || null;
    return h.head;
  }

  // A debt between two people, either way: { from (who owes), to, owed } | null.
  debtBetween(a, b) {
    const t = this.threads.list.find((x) => x.kind === 'debt' && x.owed > 0 && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
    return t ? { from: t.a, to: t.b, owed: t.owed } : null;
  }

  // Step 9 (DESIGN §52.2): a new household lit under a new flame (a young couple, a newcomer)
  // in a house. Its people leave their old households; the parents' house sends a little with
  // them. -> the household, or null.
  found({ members = [], house, flame = null, note = '', tenure = 'owns', store = null, income = 2.5 } = {}) {
    const live = members.filter((id) => this.alive(this.entity(id)) || !this.entity(id));
    if (!live.length || !house) return null;
    const from = this.of(live[0]);
    for (const id of live) {
      const old = this.of(id);
      if (!old) continue;
      old.members = old.members.filter((m) => m !== id);
      delete old.sleeps[id];
      if (old.head === id) old.head = null;
      this.fixHead(old);
    }
    const grown = live.filter((id) => !this.minor(this.entity(id)));
    const head = grown[0] || live[0];
    const e = this.entity(head);
    const parts = String(e?.name || head).replace(/"[^"]*"\s*/g, '').trim().split(' ');
    const name = flame || (parts.length > 1 ? parts[parts.length - 1] : parts[0]);
    let n = 1;
    while (this.houses.has(`flame_${name.toLowerCase()}_${n}`)) n++;
    const hid = `flame_${name.toLowerCase()}_${n}`;
    const h = freshHouse({ id: hid, flame: name, house, tenure, head, members: live, store: store || { coin: 10, food: 6, firewood: 4, repair: 95, tools: [], things: [] }, income, note: note || 'A new flame.' });
    h.founded = this.today;
    // The old house sends a little with them (coin and a few days of food), if it can spare it.
    if (from && !store) {
      const c = Math.min(10, Math.max(0, from.store.coin - 20));
      if (c > 0 && this.spend(from, c, 'a new flame')) this.deposit(h, c, 'from home');
      const f = Math.min(4, Math.max(0, from.store.food - this.eaters(from) * 5));
      if (f > 0) this.stock(h, 'food', this.draw(from, 'food', f));
    }
    this.houses.set(hid, h);
    h.st = this.standing(h);
    this.moment(h, null, 'founded', `${grown.map((id) => shortName(this.entity(id) || { name: id })).join(' and ') || 'They'} lit a new flame: ${houseTitle(h).replace(/^The /, 'the ')}.`, head);
    return h;
  }

  // Step 9: a household moves into another house (a new one, or an empty one).
  move(h, locId) {
    if (!h || !locId || h.house === locId) return h;
    const was = h.house;
    h.house = locId;
    for (const m of Object.keys(h.sleeps)) if (h.sleeps[m] === was || h.sleeps[m] === locId) delete h.sleeps[m];
    h.movedFrom = was;
    const L = safe(() => this.game.locations?.get?.(locId), null);
    h.note = `${h.note ? `${h.note.replace(/ Moved on day \d+ into .*$/, '')} ` : ''}Moved on day ${this.today} into ${String(L?.name || 'a new house').replace(/^The /, 'the ').replace(/^A /, 'a ')}.`;
    if (h.tenure === 'rents' || h.tenure === 'lodges') h.tenure = 'owns';
    this.game.bus?.emit('god_family', { house: h.id, kind: 'moved', to: locId });
    return h;
  }

  // ---------------------------------------------------------------- the purse and the larder

  eaters(h) {
    let n = 0;
    for (const e of this.members(h)) {
      // Step 9: a baby at the breast eats little of the larder (births.eats).
      const w = safe(() => this.god.births?.eats?.(e), null);
      n += w != null ? w : this.minor(e) ? 0.6 : FRAIL.has(e.id) ? 0.8 : 1;
    }
    // Background kin under the flame eat too (Nan Pike and the girls; the Holloways).
    n += h.kinEat || 0;
    return Math.max(0.6, n);
  }

  deposit(hid, coin, why = '') {
    const h = typeof hid === 'string' ? this.get(hid) : hid;
    if (!h || !(coin > 0)) return 0;
    h.store.coin = r1(h.store.coin + coin);
    this.game.bus?.emit('god_household', { id: h.id, what: 'coin', n: coin, why });
    return coin;
  }

  spend(hid, coin, why = '') {
    const h = typeof hid === 'string' ? this.get(hid) : hid;
    if (!h || !(coin > 0) || h.store.coin < coin) return 0;
    h.store.coin = r1(h.store.coin - coin);
    this.game.bus?.emit('god_household', { id: h.id, what: 'coin', n: -coin, why });
    return coin;
  }

  stock(hid, what, n) {
    const h = typeof hid === 'string' ? this.get(hid) : hid;
    if (!h || !(n > 0) || !['food', 'firewood'].includes(what)) return 0;
    h.store[what] = r1(h.store[what] + n);
    return n;
  }

  draw(hid, what, n) {
    const h = typeof hid === 'string' ? this.get(hid) : hid;
    if (!h || !(n > 0) || !['food', 'firewood'].includes(what)) return 0;
    const took = Math.min(h.store[what], n);
    h.store[what] = r1(h.store[what] - took);
    return took;
  }

  // Days of food left for the house.
  foodDays(h) {
    return h.store.food / this.eaters(h);
  }

  needs(hid) {
    const h = typeof hid === 'string' ? this.get(hid) : hid;
    if (!h) return [];
    const out = [];
    const fd = this.foodDays(h);
    if (fd < WEEK - 2) out.push({ kind: 'food', text: fd < 2 ? 'Food: almost none left' : `Food for the week (${Math.floor(fd)} days in)` });
    if (h.store.firewood < 4) out.push({ kind: 'firewood', text: h.store.firewood < 1.5 ? 'Firewood: the hearth is nearly out' : 'Firewood' });
    if (h.store.repair < 50) out.push({ kind: 'repair', text: h.store.repair < 30 ? 'The roof leaks: repairs' : 'Repairs' });
    for (const e of this.members(h)) if (this.isSick(e.id)) out.push({ kind: 'sick', text: `${shortName(e)} is sick` });
    if (h.store.coin < 5) out.push({ kind: 'coin', text: 'Coin' });
    return out;
  }

  standing(hid) {
    const h = typeof hid === 'string' ? this.get(hid) : hid;
    if (!h) return null;
    if (this.isEmpty(h)) return 'empty';
    const s = h.store;
    const fd = this.foodDays(h);
    const sick = this.members(h).some((e) => this.isSick(e.id));
    let i;
    if (fd < 1.5 || (s.coin < 2 && fd < 3) || (s.firewood < 0.5 && s.coin < 2)) i = 3;
    else if (fd < 4 || s.firewood < 2 || s.repair < 35 || s.coin < 6) i = 2;
    else if (fd >= WEEK - 2 && s.coin >= 40 && s.repair >= 65 && s.firewood >= 5) i = 0;
    else i = 1;
    if (sick && i < 2 && s.coin < 20) i++;
    return STANDING[i];
  }

  // One morning of a house's life, by the rules (no Claude).
  keep(h) {
    const s = h.store;
    if (this.isEmpty(h)) return;
    const w = this.game.clock?.weather;
    const cold = w && (w.type === 'rain' || w.type === 'snow' || w.type === 'storm');
    s.food = r1(Math.max(0, s.food - this.eaters(h)));
    s.firewood = r1(Math.max(0, s.firewood - (cold ? 1.5 : 1)));
    s.repair = r1(Math.max(0, s.repair - (w?.type === 'storm' ? 2 : 0.6)));
    // The work they do now (a seam for step 8): a grown worker earns; the sick and grieving less.
    const workers = this.grown(h).filter((e) => !this.isSick(e.id));
    const grieving = this.threads.list.some((t) => t.house === h.id && t.kind === 'grief' && t.heat >= 60);
    // Nobody the game shows (a background flame) earns its own; a flame whose people died earns
    // only what its background kin can (Nan's loom), and nothing with none.
    // Step 8 (DESIGN §50): a house whose people have a trade earns by their working day (the
    // economy's chains bring the coin home); other work (Nan's loom) is paid by the economy too.
    const E = this.god.economy?.running?.() ? this.god.economy : null;
    const byWork = !!E && (E.earnsFor(h) || E.otherFor(h));
    const earn = byWork ? 0 : (h.bg ? h.income : workers.length ? h.income : h.kin.length ? h.income * 0.4 : 0) * (grieving ? 0.5 : 1);
    if (earn > 0) this.deposit(h, earn, 'work');
    // Buy what they are short of: a hearth for a few days, food for the week, more firewood, the
    // roof. With the economy, from the market at the day's price, while it has stock.
    const buy = (what, n) => {
      if (!(n > 0)) return 0;
      if (E) return E.buy(h, what === 'firewood' ? 'wood' : 'food', n);
      const price = what === 'firewood' ? WOOD_PRICE : FOOD_PRICE;
      const can = Math.min(n, Math.floor(s.coin / price));
      return can > 0 && this.spend(h, can * price, what) ? can : 0;
    };
    const low = Math.max(0, 3 - s.firewood);
    if (low > 0) s.firewood = r1(s.firewood + buy('firewood', low));
    const want = Math.max(0, Math.ceil(this.eaters(h) * (WEEK + 1) - s.food));
    if (want > 0) s.food = r1(s.food + buy('food', want));
    const wood = Math.max(0, 6 - s.firewood);
    if (wood > 0) s.firewood = r1(s.firewood + buy('firewood', wood));
    if (s.repair < 55 && s.coin >= REPAIR_COST + 10 && this.spend(h, REPAIR_COST, 'repairs')) s.repair = Math.min(100, s.repair + REPAIR_MEND);
    const st = this.standing(h);
    h.lean = st === 'struggling' || st === 'desperate' ? h.lean + 1 : 0;
    h.was = h.st;
    h.st = st;
    if (h.was && st !== h.was && STANDING.indexOf(st) >= 2 && STANDING.indexOf(h.was) < STANDING.indexOf(st)) {
      const why = this.needs(h).map((n) => NEED_WORDS[n.kind]).filter(Boolean).slice(0, 2).join(' and ');
      this.moment(h, null, 'standing', st === 'desperate' ? `${houseTitle(h)} is desperate${why ? `: ${why}` : ''}.` : `${houseTitle(h)} is struggling${why ? `: ${why}` : ''}.`, h.head);
    }
    // Desperate days send the head to the stones to ask (a believer or the desperate kind).
    if (st === 'desperate' && h.lean >= 2) this.toTheStones(this.entity(h.head), 'want');
  }

  // ---------------------------------------------------------------- the sick

  isSick(id) {
    const s = this.sick[id];
    return !!s && s.until >= this.today;
  }

  fallIll(id, days = null) {
    const e = this.entity(id);
    if (!e || !this.alive(e) || this.isSick(id)) return false;
    const n = days ?? SICK_DAYS[0] + Math.floor(this.rand() * (SICK_DAYS[1] - SICK_DAYS[0] + 1));
    this.sick[id] = { since: this.today, until: this.today + n };
    const h = this.of(id);
    if (!h) return true;
    // A child's illness drives a parent (the one who loves them most) to the stones.
    const minor = this.minor(e);
    const carers = this.grown(h).filter((p) => p.id !== id);
    const carer = carers.sort((a, b) => (bondOf(this.god, b.id, id)?.warmth || 0) - (bondOf(this.god, a.id, id)?.warmth || 0))[0] || null;
    const name = shortName(e);
    this.moment(h, null, 'sick', minor ? `${name} is sick, and ${carer ? shortName(carer) : 'nobody'} sits up with ${minor ? 'the child' : 'them'}.` : `${name} has taken to bed, sick.`, id);
    if (carer && (minor || bondOf(this.god, carer.id, id)?.warmth >= 70)) {
      this.toTheStones(carer, 'sick', id);
      safe(() => this.god.minds?.think?.(carer, {
        kind: 'family',
        about: id,
        feeling: FEAR.has(carer.id) ? 'fear' : 'hope',
        offline: { thought: `${name} is burning up. If anything up there in the stones can hear, I will ask it.`, say: `Hold on, ${name}. I'll be back by noon.` },
        prompt: `${name}${minor ? ', a child in your house,' : ', in your house,'} is sick with a fever. You mean to go up to the old stones in Whisperwood and ask for help.`,
        quiet: true,
      }));
    }
    this.game.bus?.emit('god_family', { house: h.id, kind: 'sick', id });
    return true;
  }

  heal(id, by = 'time') {
    if (!this.sick[id]) return false;
    delete this.sick[id];
    const h = this.of(id);
    const e = this.entity(id);
    // Whoever was going up to ask for them need not go now.
    let asked = false;
    for (const m of h ? this.grown(h) : []) {
      const r = this.god.faith?.peek?.(m.id);
      if (r?.seekFor !== id) continue;
      if (r.seekDay && r.seekDay < this.today) asked = true;
      else if (r.seekWhy === 'sick') r.seekDay = 0;
      r.seekFor = null;
    }
    asked ||= !!this.god.offerings?.asks?.some?.((a) => a.about === id && a.kind === 'heal');
    if (h && e) this.moment(h, null, 'well', by === 'god' ? (asked ? `${shortName(e)}'s fever broke the day the stones were asked. The house remembers that.` : `${shortName(e)}'s fever broke in the night, all at once. Nobody knows why.`) : `${shortName(e)} is well again.`, id);
    if (by === 'god' && h) for (const m of this.grown(h)) if (this.god.faith?.can?.(m)) safe(() => this.god.faith.add(m, 6, 'family_healed'));
    return true;
  }

  // Someone goes up to the stones tomorrow morning (or this one), to look and to ask.
  toTheStones(e, why, about = null) {
    if (!e || !this.alive(e) || this.minor(e) || !this.god.faith?.can?.(e)) return false;
    const r = this.god.faith.of(e.id);
    if (!r || r.stance === 'refused') return false;
    const hour = this.game.clock?.hour ?? 12;
    r.seekDay = hour < 10 ? this.today : this.today + 1;
    r.seekWhy = why;
    if (about) r.seekFor = about;
    this.game.bus?.emit('god_family', { house: this.of(e.id)?.id, kind: 'to_stones', id: e.id, why, about });
    return true;
  }

  // ---------------------------------------------------------------- family moments

  moment(h, thread, kind, text, who = null, by = 'offline', extra = {}) {
    const m = { day: this.today, t: this.game.clock?.t ?? 0, house: h?.id || null, thread: thread?.id || null, kind, text, who, by, ...extra };
    this.moments.push(m);
    if (this.moments.length > 60) this.moments.splice(0, this.moments.length - 60);
    this.god.log.push({ t: m.t, day: m.day, id: who, text, kind: 'family' });
    if (this.god.log.length > 60) this.god.log.shift();
    // Fix round 5: a death is never lost behind other news, and it says what did it.
    if (!this.god.living && kind === 'death') safe(() => this.game.ui?.toast?.(text, 'warn', { key: `god_death_${who}`, ttl: 9 }));
    // Everyday kindnesses and small debts are for the house's card and the Talk panel, not the screen.
    else if (!this.god.living && !SMALL_NEWS.has(kind)) {
      clearTimeout(this._toastTimer);
      const say = () => safe(() => this.game.ui?.toast?.(text, kind === 'death' || kind === 'flare' || kind === 'out' ? 'warn' : 'info'));
      if (Date.now() - (this._toastAt || 0) > 1500) {
        this._toastAt = Date.now();
        say();
      } else this._toastTimer = setTimeout(say, 900);
    }
    this.game.bus?.emit('god_family', { house: m.house, kind, thread: m.thread, text });
    return m;
  }

  momentsOf(hid, n = 4) {
    return this.moments.filter((m) => m.house === hid).slice(-n);
  }

  // ---------------------------------------------------------------- what happens to one touches the others

  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    if (!bus?.on) return;
    bus.on('god_gift', (p) => safe(() => this.onGift(p)));
    bus.on('god_take', (p) => safe(() => this.onTake(p)));
    bus.on('god_faith', (p) => safe(() => this.onFaith(p)));
    for (const ev of ['death', 'villager_killed', 'villager_died']) bus.on(ev, (p) => safe(() => this.onDeath(p?.entity || this.entity(p?.id), p?.cause || ev, { killer: p?.killer || null })));
    bus.on('god_warning_told', (p) => safe(() => adjust(this.god, p.to, p.from, { trust: 3, warmth: 2 }, 'shared a warning')));
    bus.on('god_hunt_won', (p) => safe(() => this.onFoughtTogether(p?.members || [], p?.boss)));
    bus.on('god_hunt_fled', (p) => safe(() => this.onFled(p)));
    bus.on('god_betrayal', (p) => safe(() => p?.phase === 'turned' && this.onTurned(p.id)));
    bus.on('god_chase', (p) => safe(() => p?.id && p?.target && p.go !== false && adjust(this.god, p.target, p.id, { warmth: -20, trust: -15 }, 'came after them')));
    bus.on('god_sign', (p) => safe(() => p?.sign === 'mend' && p.about && this.isSick(p.about) && this.heal(p.about, 'god')));
  }

  // A gift to one changes how their kin see them, and the god.
  onGift(p) {
    if (!p?.id || p.kind === 'shrink') return;
    const e = this.entity(p.id);
    if (!e) return;
    const h = this.of(e.id);
    const name = shortName(e);
    const kin = [...kinIds(this.god, e.id)].map((k) => this.entity(k)).filter((k) => this.alive(k));
    if (!kin.length) return;
    const proud = [];
    const afraid = [];
    for (const k of kin) {
      const fr = this.god.faith?.peek?.(k.id);
      const fearful = FEAR.has(k.id) || (fr?.fear || 0) >= 30 || fr?.stance === 'refused' || (this.god.warnings?.knownCount?.(k.id) || 0) > 0;
      if (fearful) {
        afraid.push(k);
        adjust(this.god, k.id, e.id, { warmth: -4, trust: -3 }, 'the gift frightens them');
        if (this.god.faith?.can?.(k)) safe(() => this.god.faith.addFear(k, 4));
      } else {
        proud.push(k);
        adjust(this.god, k.id, e.id, { warmth: 5, trust: 2 }, 'proud of the gift');
        if (this.god.faith?.can?.(k)) safe(() => this.god.faith.add(k, 3, 'kin_gift'));
      }
    }
    if (p.kind !== 'give' && p.kind !== 'change') return;
    const one = proud[0] || afraid[0];
    const text = afraid.length && !proud.length
      ? `${name}'s family look at ${name} differently since the gift: ${afraid.map(shortName).join(' and ')} ${afraid.length > 1 ? 'are' : 'is'} afraid of what gave it.`
      : afraid.length
        ? `The gift divides ${name}'s house: ${proud.map(shortName).join(' and ')} proud, ${afraid.map(shortName).join(' and ')} afraid.`
        : `${proud.map(shortName).join(' and ')} ${proud.length > 1 ? 'are' : 'is'} proud of ${name}. Something in the stones chose ${name}.`;
    this.moment(h, null, 'gift', text, e.id);
    if (afraid.length && proud.length && h) this.threads.divide(h, afraid[0].id, e.id, 'the gift from the stones');
    if (one) safe(() => this.god.minds?.think?.(one, {
      kind: 'family',
      about: e.id,
      feeling: afraid.includes(one) ? 'fear' : 'awe',
      offline: afraid.includes(one) ? { thought: `${name} came home with something in ${name === 'Lyra' ? 'her' : 'them'} that is not ours.`, say: `${name}… what did that thing give you?` } : { thought: `My ${bondOf(this.god, one.id, e.id)?.label || 'own'}, chosen. I always knew.`, say: `Look at you, ${name}.` },
      prompt: `Someone in your family, ${name}, has been given power by the old forgotten thing in the stones of Whisperwood. You are ${afraid.includes(one) ? 'afraid of it' : 'proud'}.`,
      quiet: true,
    }));
  }

  onTake(p) {
    if (!p?.id || p.lost || p.share) return;
    const e = this.entity(p.id);
    if (!e) return;
    for (const k of kinIds(this.god, e.id)) {
      const ke = this.entity(k);
      if (!this.alive(ke)) continue;
      const fr = this.god.faith?.peek?.(k);
      if ((fr?.fear || 0) >= 30 || FEAR.has(k)) adjust(this.god, k, e.id, { warmth: 3 }, 'glad it was taken back');
      else if (this.god.faith?.can?.(ke)) safe(() => this.god.faith.add(ke, -3, 'kin_taken'));
    }
  }

  // A follower's choice divides a family; two who choose alike draw closer.
  onFaith(p) {
    if (!p?.id || p.stance === p.was || !p.stance) return;
    const e = this.entity(p.id);
    const h = this.of(p.id);
    if (!e || !h) return;
    for (const k of kinIds(this.god, e.id)) {
      const ke = this.entity(k);
      if (!this.alive(ke) || this.minor(ke)) continue;
      const kr = this.god.faith?.peek?.(k);
      const against = kr && (kr.stance === 'refused' || kr.stance === 'lapsed' || (kr.fear || 0) >= 35);
      if (p.stance === 'follower' && against) this.threads.divide(this.of(k) === h ? h : this.of(k) || h, k, e.id, 'following the old stones');
      else if (p.stance === 'refused' && kr?.stance === 'follower') this.threads.divide(h, e.id, k, 'turning from the old stones');
      else if (p.stance === 'follower' && kr?.stance === 'follower') adjust(this.god, k, e.id, { warmth: 3, trust: 2 }, 'they follow it together');
    }
  }

  // A death grieves the house and everyone who held them dear; the flame passes on.
  onDeath(e, cause = '', { silent = false, killer = null } = {}) {
    if (!e?.id || !this.of(e.id)) return;
    if (!e.dead && !safe(() => this.game.murder?.isDead?.(e.id), false) && cause !== 'test') return;
    const h = this.of(e.id);
    if (h.gone.some((x) => x.id === e.id)) return;
    const name = shortName(e);
    h.members = h.members.filter((m) => m !== e.id);
    if (h.sleeps[e.id]) delete h.sleeps[e.id];
    delete this.sick[e.id];
    h.gone.push({ id: e.id, name: e.name || name, day: silent ? 0 : this.today });
    if (h.gone.length > 8) h.gone.shift();
    const wasHead = h.head === e.id;
    if (wasHead) h.head = null;
    this.fixHead(h);
    const who = [...mourners(this.god, e.id)].map((k) => this.entity(k)).filter((k) => this.alive(k));
    // A death from before this game knew of households (an old save): no news, no fresh grief.
    if (silent) {
      if (!this.grown(h).length) for (const c of this.children(h)) this.takeIn(c, h, { silent: true });
      return;
    }
    for (const k of who) this.threads.grieve(k.id, e.id, GRIEF_DEATH * (kinIds(this.god, e.id).has(k.id) ? 1 : 0.6));
    // The house's purse pays for the burying; the larder for the wake.
    this.spend(h, Math.min(h.store.coin, 6), 'burial');
    const widow = who.find((k) => bondOf(this.god, k.id, e.id)?.label === 'spouse' || bondOf(this.god, k.id, e.id)?.label === 'partner');
    const pass = wasHead && h.head ? `${flameWords(h)} passes to ${shortName(this.entity(h.head))}` : '';
    const names = [...who.slice(0, 3).map(shortName), ...(h.kin.length ? [h.headKin ? `${h.headKin} and the family` : 'the family'] : [])];
    // What did it, when the village can tell: a great one, a beast, a raider (a person is the Moot's to find).
    const by = killer || e.lastAttacker || null;
    const how = by && by !== e && !by.profile && by.id !== 'lyra' && by.name ? `, killed by ${/^(the|old)\b/i.test(by.name) || by.boss ? by.name : `a ${String(by.name).toLowerCase()}`}` : '';
    const text = widow
      ? `${name} is dead${how}. ${shortName(widow)} is widowed${pass ? `, and ${pass}` : ''}.`
      : `${name} is dead${how}. ${names.length ? `${cap(names.join(', '))} grieve${names.length === 1 && !h.kin.length ? 's' : ''}.` : 'The house is quiet.'}${pass ? ` ${pass[0].toUpperCase()}${pass.slice(1)}.` : ''}`;
    this.moment(h, null, 'death', text, e.id);
    // Children left with no grown kin under the flame are taken under someone's.
    if (!this.grown(h).length) for (const c of this.children(h)) this.takeIn(c, h);
  }

  // An orphan goes under the flame of whoever loves them best among the grown (never Lyra, who
  // lives for herself; never a house that is desperate), as Pip went under Elda's.
  takeIn(child, from, { silent = false } = {}) {
    const cands = [];
    for (const o of safe(() => this.god.people(), []) || []) {
      if (o === child || !this.alive(o) || this.minor(o) || o.presence) continue;
      const oh = this.of(o.id);
      if (!oh || oh === from || this.standing(oh) === 'desperate') continue;
      const b = bondOf(this.god, o.id, child.id);
      const kin = kinIds(this.god, child.id).has(o.id);
      cands.push([o, (b?.warmth || 0) + (kin ? 60 : 0) + (b?.trust || 0) / 4]);
    }
    cands.sort((a, b) => b[1] - a[1]);
    const to = cands[0]?.[0];
    if (!to) return null;
    const th = this.of(to.id);
    from.members = from.members.filter((m) => m !== child.id);
    th.members.push(child.id);
    (th.adopted ||= []).push(child.id);
    th.sleeps[child.id] = th.house;
    // Their griefs and threads go with them; when the old flame is out, what it had goes too.
    for (const t of this.threads.list) if (t.a === child.id && t.house === from.id) t.house = th.id;
    if (!this.grown(from).length && !from.kin.length && !this.children(from).length) {
      for (const k of ['coin', 'food', 'firewood']) {
        th.store[k] = r1(th.store[k] + from.store[k]);
        from.store[k] = 0;
      }
      th.store.things.push(...from.store.things.splice(0));
    }
    adjust(this.god, to.id, child.id, { warmth: 10, trust: 5 }, 'took them under their flame');
    adjust(this.god, child.id, to.id, { warmth: 10, trust: 10 }, 'was taken under their flame');
    if (silent) return th;
    this.moment(th, null, 'taken_in', `${shortName(to)} has taken ${shortName(child)} under ${flameWords(th)}.`, child.id);
    from.moved = [...(from.moved || []), { id: child.id, to: th.id }].slice(-4);
    this.moments.push({ day: this.today, t: this.game.clock?.t ?? 0, house: from.id, thread: null, kind: 'moved', text: `${shortName(child)} has gone to live under ${flameWords(th)}, with ${shortName(to)}.`, who: child.id, by: 'offline' });
    return th;
  }

  onFoughtTogether(ids, boss) {
    const live = ids.filter((id) => this.alive(this.entity(id)));
    for (const a of live) for (const b of live) if (a !== b) adjust(this.god, a, b, { warmth: 8, trust: 8 }, `fought ${boss || 'a great one'} together`);
    for (const id of live) for (const k of kinIds(this.god, id)) adjust(this.god, k, id, { warmth: 4 }, 'came home from a great one');
  }

  onFled(p) {
    const H = this.god.hunts?.get?.(p?.n);
    if (!H || !p?.id) return;
    for (const m of H.members || []) if (m !== p.id && !(H.fled || []).includes(m)) adjust(this.god, m, p.id, { warmth: -6, trust: -10 }, 'ran from the fight');
  }

  // One who turned on the god divides their family: the faithful among their kin.
  onTurned(id) {
    const e = this.entity(id);
    const h = this.of(id);
    if (!e || !h) return;
    for (const k of kinIds(this.god, id)) {
      const kr = this.god.faith?.peek?.(k);
      if (kr?.stance === 'follower' && (kr.faith || 0) >= 50) this.threads.divide(this.of(k) || h, k, id, 'turning on the stones');
      else adjust(this.god, k, id, { warmth: 2, trust: 3 }, 'stands by them');
    }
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
      this.morning();
    }
    // The sick get well on their own (never fatal: children are never harmed by this).
    for (const id of Object.keys(this.sick)) if (this.sick[id].until < day) this.heal(id, 'time');
    // Deaths the bus did not carry (a bare world, an old save).
    for (const h of this.houses.values()) for (const id of [...h.members]) {
      const e = this.entity(id);
      if (e && (e.dead || safe(() => this.game.murder?.isDead?.(id), false))) this.onDeath(e, 'found');
    }
    this.threads.pump();
  }

  morning() {
    // Step 8: the market's morning first (the carters, the day's prices), then the houses shop.
    safe(() => this.god.economy?.running?.() && this.god.economy.dawn());
    this.ensure();
    for (const h of this.houses.values()) safe(() => this.keep(h));
    // Illness: a child or a frail elder, now and then (never more than one sick in a house).
    for (const h of this.houses.values()) {
      if (this.members(h).some((e) => this.isSick(e.id))) continue;
      for (const e of this.members(h)) {
        if (!(this.minor(e) || FRAIL.has(e.id))) continue;
        if (this.rand() < SICK_CHANCE) {
          this.fallIll(e.id);
          break;
        }
      }
    }
    this.threads.morning();
  }

  // ---------------------------------------------------------------- npc days

  // A member who sleeps away from their schedule's house (a child taken under a flame, two
  // who joined flames).
  entryFor(npc, base) {
    if (!base || (base.activity !== 'sleep' && base.activity !== 'rest' && base.activity !== 'eat')) return null;
    const h = this.of(npc.id);
    // Step 9: a household that moved into another house lives there now (not their old home).
    const moved = h && h.house !== npc.profile?.home && base.at === npc.profile?.home ? h.house : null;
    const at = (base.activity !== 'eat' && h?.sleeps?.[npc.id]) || moved || null;
    if (!at || at === base.at || !this.game.locations?.get?.(at)) return null;
    return { ...base, at };
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    const houses = {};
    for (const h of this.houses.values()) {
      houses[h.id] = { founded: h.founded || null, movedFrom: h.movedFrom || null, flame: h.flame, house: h.house, tenure: h.tenure, head: h.head, members: [...h.members], sleeps: { ...h.sleeps }, kin: [...h.kin], store: { ...h.store, tools: [...h.store.tools], things: [...h.store.things] }, income: h.income, note: h.note, gone: h.gone.slice(-8), joined: [...h.joined], lean: h.lean, adopted: [...(h.adopted || [])], st: h.st || null, headKin: h.headKin, kinEat: h.kinEat, bg: h.bg, moved: h.moved || [] };
    }
    return { v: 1, day: this._day, houses, sick: { ...this.sick }, moments: this.moments.slice(-40), threads: this.threads.serialize(), bonds: this._bonds ? this._bonds.serialize() : null };
  }

  // A step 1–6 save has no households: the village's own are seeded and everyone is placed.
  deserialize(d) {
    if (!d || typeof d !== 'object' || !d.houses) return;
    this._loaded = true;
    const known = new Map(HOUSEHOLDS.map((x) => [x.id, x]));
    this.houses.clear();
    const num = (v, lo, hi, dflt) => (Number.isFinite(v) ? clamp(v, lo, hi) : dflt);
    for (const [id, x] of Object.entries(d.houses)) {
      if (!x || typeof x !== 'object') continue;
      const base = known.get(id);
      const h = freshHouse(base || { id, flame: String(x.flame || id), house: String(x.house || 'town_square'), tenure: 'rents', head: null, members: [], store: { coin: 10, food: 7, firewood: 5, repair: 60, tools: [], things: [] }, income: 2, note: '' });
      h.flame = typeof x.flame === 'string' ? x.flame.slice(0, 40) : h.flame;
      h.house = typeof x.house === 'string' ? x.house : h.house;
      h.tenure = ['owns', 'rents', 'keeps', 'post', 'lodges'].includes(x.tenure) ? x.tenure : h.tenure;
      h.members = Array.isArray(x.members) ? [...new Set(x.members.filter((m) => typeof m === 'string'))] : h.members;
      h.head = typeof x.head === 'string' && h.members.includes(x.head) ? x.head : null;
      h.sleeps = x.sleeps && typeof x.sleeps === 'object' ? Object.fromEntries(Object.entries(x.sleeps).filter(([k, v]) => typeof v === 'string' && h.members.includes(k))) : h.sleeps;
      h.kin = Array.isArray(x.kin) ? x.kin.filter((k) => typeof k === 'string').slice(0, 6) : h.kin;
      const s = x.store || {};
      h.store.coin = num(s.coin, 0, 99999, h.store.coin);
      h.store.food = num(s.food, 0, 9999, h.store.food);
      h.store.firewood = num(s.firewood, 0, 999, h.store.firewood);
      h.store.repair = num(s.repair, 0, 100, h.store.repair);
      if (Array.isArray(s.tools)) h.store.tools = s.tools.filter((t) => typeof t === 'string').slice(0, 8);
      if (Array.isArray(s.things)) h.store.things = s.things.filter((t) => typeof t === 'string').slice(0, 8);
      h.income = num(x.income, 0, 100, h.income);
      h.gone = Array.isArray(x.gone) ? x.gone.filter((g) => g && typeof g.id === 'string').slice(-8) : [];
      h.joined = Array.isArray(x.joined) ? x.joined.filter((j) => typeof j === 'string') : [];
      h.adopted = Array.isArray(x.adopted) ? x.adopted.filter((a) => h.members.includes(a)) : [];
      h.lean = num(x.lean, 0, 999, 0);
      h.st = typeof x.st === 'string' ? x.st : null;
      if (typeof x.headKin === 'string') h.headKin = x.headKin.slice(0, 40);
      if (Number.isFinite(x.kinEat)) h.kinEat = clamp(x.kinEat, 0, 12);
      if (typeof x.bg === 'boolean') h.bg = x.bg;
      h.moved = Array.isArray(x.moved) ? x.moved.filter((m) => m && typeof m.id === 'string').slice(-4) : [];
      if (Number.isFinite(x.founded)) h.founded = x.founded;
      if (typeof x.movedFrom === 'string') h.movedFrom = x.movedFrom;
      this.houses.set(id, h);
    }
    // One household each, whatever a save says.
    const seen = new Set();
    for (const h of this.houses.values()) h.members = h.members.filter((m) => (seen.has(m) ? false : (seen.add(m), true)));
    this.sick = {};
    for (const [id, s] of Object.entries(d.sick || {})) if (s && Number.isFinite(s.until)) this.sick[id] = { since: Number(s.since) || 1, until: s.until };
    this.moments = Array.isArray(d.moments) ? d.moments.filter((m) => m && typeof m.text === 'string').slice(-40) : [];
    this._day = Number.isFinite(d.day) ? d.day : null;
    this.threads.deserialize(d.threads);
    if (Array.isArray(d.bonds) && !this.game.village?.bonds) {
      this._bonds = new Bonds();
      this._bonds.deserialize(d.bonds);
    }
  }

  // After begin: everyone placed (an old save), the threads' people checked.
  afterBegin() {
    this.listen();
    if (this._day == null) this._day = this.today;
    // An old save's dead were dead before there were households: placed quietly in "gone".
    for (const h of this.houses.values()) for (const id of [...h.members]) {
      const e = this.entity(id);
      if (e && (e.dead || safe(() => this.game.murder?.isDead?.(id), false))) this.onDeath(e, 'old', { silent: !this._loaded });
    }
    this.ensure();
    for (const h of this.houses.values()) if (!h.st) h.st = this.standing(h);
    this.threads.check();
  }
}

export { confidants, mourners, kinIds };
