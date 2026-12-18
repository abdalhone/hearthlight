// Jobs and the village economy (god game, step 8; DESIGN §50). `god.economy`.
//
// The author: "The game should try to do the mission without AI ... He will wake up, take his
// axe, try to cut wood. If he finds the tree, he cuts it. If he doesn't, there was a problem ...
// Now we get to the AI. The AI will be the brain, the thinking pattern."
//
// Every working person has a trade (economy_data.js TRADES). Each morning the game plans their
// working day as a chain of steps it runs by rules, visibly on the map (npc.currentEntry asks
// `entryFor`): wake, take the tool from home, walk to the work, do it (only if the thing is
// there), carry the goods, sell them to a buyer who is really there at the day's price, bring
// the coin home, pay rent and dues, buy food for the family. Each step can fail for a real
// reason in the world, and a failed step stops the chain.
//
// Then the person thinks (§50.2): the game sets their offline answer at once from rules (their
// nature, what they know, the world), and, when Claude is reachable and the budget allows, ONE
// call chooses among the same options and gives the words. The answer becomes the next steps by
// rules ("find out why", "go farther", "borrow one", "sell to someone else", "hold the goods",
// "wait", "ask the god"...). They also think at real decision points (the rent, a trade that keeps
// failing, a dear price, a child to apprentice), not only on failures.
//
// The market (§50.3): goods with stock and prices that move with supply and demand; the rest of
// the vale brings and takes some each morning; households buy food and firewood from it through
// the step-7 purse and larder (households.keep asks `buy`). Rent and dues go to whoever owns the
// house and to the Moot, which pays the watch, the Reeve and the chapel. Ripples are real: the
// woodcutter's bad week empties the wood stock, so the forge has no charcoal and the Kettle
// cooks less. The god's acts touch it (blessed fields, a gift of strength, a raid driven off) and
// so do the great ones (Greyjaw's pack keeps hunters and woodcutters from the far wood).
//
//   jobOf(id)            today's job: { id, steps, i, state, fail, thought, carry, coin, ... }
//   entryFor(npc, b, h)  the step in their day (npc.currentEntry)
//   price(g) / trend(g)  the day's price, and its move over the last days
//   buy(h, good, n)      a household buys (households.keep): -> n bought
//   struggling()         who is struggling, and why (the economy view)
//   hooks                tests and the browser check: trees(place, n, why), away(id, why, days),
//                        lend(owner, tool, to), stock(good, n)

import { GOODS, GOOD_IDS, WHOLESALE, PRICE_MIN, PRICE_MAX, PRICE_FELL, PRICE_DEAR, BACKGROUND, PLACES, TRADES, OTHER_INCOME, RENT, DUES, DUES_EVERY, MOOT_START, MOOT_IN, SAFE_APPRENTICE, CAUSES, OPTIONS } from './economy_data.js';
import { WOODCUTTER, WOODCUTTER_ID } from './woodcutter.js';
import { shortName } from './names.js';
import { bondOf } from './kin.js';
import { bentOf } from './backstories.js';
import { REACT_LIMIT_MS } from './reactions.js';
import { COMPANION_ID, TILE } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { ensureVillagers } from '../entities/npc.js';
import { ensureCharacter } from '../art/characters_art.js';
import { makeObject } from '../world/objects.js';
import { houseTitle } from './households.js';
import * as ST from './stands.js';

export const CALLS_PER_DAY = 10; // Claude calls the economy may make in one in-game day
export const IN_FLIGHT = 2;
export const THINKS_PER_DAY = 3; // a person stops to think at most this often in a day
export const STRENGTH = 1.5; // a gift of strength: more wood, more ore, more fish
export const PACK_EVERY = 3; // while Greyjaw lives, his pack is in the far wood one day in three
export const HELD_MAX = 30;
export const APPRENTICE_AGE = 12; // a child younger than this is not sent to learn a trade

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
const r2 = (v) => Math.round(v * 100) / 100;

function sayOver(e, text, kind = 'say') {
  if (!text || !e) return;
  safe(() => (typeof e.say === 'function' ? e.say(text, { kind }) : e.behavior?.say?.(text, { force: true, kind })));
}

// The words of a step, for the card and the map.
const STEP_WORDS = Object.freeze({
  wake: 'waking',
  tool: 'taking the tool from home',
  walk: 'walking to work',
  supply: 'buying what the work needs',
  work: 'working',
  carry: 'carrying the goods',
  sell: 'selling',
  home: 'bringing the coin home',
  dues: 'paying the rent and dues',
  food: 'buying food for the family',
  ask: 'asking why',
  borrow: 'borrowing',
  fetch: 'fetching it back',
  wait: 'waiting',
  rest: 'resting at home',
  keep: 'keeping the shop',
  wage: 'collecting the wage',
  mend: 'mending at home',
  stones: 'going up to the stones',
  second: 'a second job at the Kettle',
});
export { STEP_WORDS };

export class Economy {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.stock = {};
    this.prices = {};
    this.hist = {}; // good -> last 8 mornings' prices
    for (const g of GOOD_IDS) {
      this.stock[g] = GOODS[g].target;
      this.prices[g] = GOODS[g].base;
      this.hist[g] = [GOODS[g].base];
    }
    this.kettle = { food: 10, fish: 6, wood: 4 }; // Elda's larder (she buys for the kitchen)
    this.places = {};
    for (const [id, p] of Object.entries(PLACES)) this.places[id] = { n: p.start, why: null, blessed: 0 };
    this.felled = {}; // fix round 3: tree id -> the day its stump stands again (stands.js)
    this.moot = { coin: MOOT_START, owes: {} };
    this.jobs = new Map(); // id -> today's job
    this.mem = {}; // id -> { known: {cause: {day, text}}, history: [{day, ok, cause, coin}], held: {good: n}, second, changed, lastDecide: {kind: day} }
    this.lent = {}; // `${hid}:${tool}` -> { to, day }
    this.away = {}; // id -> { why, until }
    this.arrears = {}; // household id -> coin of rent owed
    this.apprentices = {}; // child id -> { with, day, what }
    this.thoughts = []; // newest last: { day, t, id, cause, choice, text, say, by }
    this.calls = 0;
    this.callsByDay = {};
    this.inFlight = 0;
    this.seq = 0;
    this._day = null;
    this._t = 0;
    this._listening = false;
    this.events = []; // what moved the market: { day, text }
    this.raid = null; // { land, day } while a raid is on
    this.hooks = {
      trees: (place, n, why = null) => this.setPlace(place, n, why),
      away: (id, why = 'away', days = 1) => this.setAway(id, why, days),
      lend: (hid, tool, to) => this.lendTool(hid, tool, to),
      stock: (good, n) => {
        if (GOODS[good]) this.stock[good] = Math.max(0, n);
        this.reprice(true);
      },
    };
  }

  get today() {
    return this.game.clock?.day ?? 1;
  }
  get hour() {
    return this.game.clock?.hour ?? 12;
  }
  entity(id) {
    return this.game.entities?.get?.(id) || null;
  }
  get H() {
    return this.god.households;
  }
  alive(e) {
    return !!e && !e.dead && !e.removed && !safe(() => this.game.murder?.isDead?.(e.id), false);
  }
  name(id) {
    if (id === 'common_room') return 'the common room';
    const e = typeof id === 'string' ? this.entity(id) : null;
    return e ? shortName(e) : typeof id === 'string' && id ? id[0].toUpperCase() + id.slice(1) : 'someone';
  }

  // ---------------------------------------------------------------- the market

  price(g) {
    return this.prices[g] ?? GOODS[g]?.base ?? 1;
  }

  // The price the stock says today (the morning moves the price halfway to it).
  fair(g) {
    const d = GOODS[g];
    if (!d) return 1;
    const r = Math.sqrt(d.target / Math.max(this.stock[g], d.target * 0.08));
    return d.base * clamp(r, PRICE_MIN, PRICE_MAX);
  }

  reprice(now = false) {
    for (const g of GOOD_IDS) {
      const f = this.fair(g);
      this.prices[g] = r2(now ? f : this.prices[g] + (f - this.prices[g]) * 0.6);
    }
  }

  // The move over the last days: 'up' | 'down' | 'steady', and by how much (a share).
  trend(g) {
    const h = this.hist[g] || [];
    const was = h.length > 3 ? h[h.length - 4] : h[0];
    const now = this.price(g);
    if (!was) return { dir: 'steady', by: 0 };
    const by = (now - was) / was;
    return { dir: by > 0.08 ? 'up' : by < -0.08 ? 'down' : 'steady', by: r2(by) };
  }

  // Who stocks a good: the Kettle's ale is Elda's, the rest is Garrick's shop.
  shopOf(g) {
    return g === 'ale' ? this.H?.of('elda') || this.H?.get('thornbury') : this.H?.of('garrick') || this.H?.get('hale');
  }

  // A household buys from the market at the day's price. Returns how many it got.
  buy(h, g, n) {
    if (!h || !(n > 0) || !GOODS[g]) return 0;
    const p = this.price(g);
    const can = Math.min(n, this.stock[g], Math.floor((h.store.coin / p) * 10) / 10);
    if (!(can > 0)) return 0;
    const cost = r1(can * p);
    if (!this.H.spend(h, cost, g)) return 0;
    this.stock[g] = r1(this.stock[g] - can);
    const shop = this.shopOf(g);
    if (shop && shop !== h && this.H.members(shop).length) this.H.deposit(shop, cost, `sold ${g}`);
    else if (!shop || !this.H.members(shop).length) this.moot.coin = r1(this.moot.coin + cost); // the Moot keeps a dead man's shop
    return r1(can);
  }

  // The rest of the vale each morning: some of each good comes in (paid for by the shop at the
  // wholesale price), some goes out (paid to the shop at the day's price).
  background() {
    for (const g of GOOD_IDS) {
      const b = BACKGROUND[g];
      const shop = this.shopOf(g);
      const p = this.price(g);
      // Dear goods draw more carters; cheap ones fewer (supply answers the price, a little).
      const net = b.supply * clamp(p / GOODS[g].base, 0.6, 1.5) - b.demand * clamp(GOODS[g].base / p, 0.7, 1.3);
      if (net > 0) {
        let n = net;
        const cost = r1(n * p * WHOLESALE);
        if (shop && cost > 0) {
          if (shop.store.coin >= cost + 15) this.H.spend(shop, cost, `bought ${g}`);
          else n *= 0.5; // the shop cannot pay the carters: half comes
        }
        this.stock[g] = r1(this.stock[g] + n);
      } else if (net < 0) {
        const out = Math.min(this.stock[g], -net);
        this.stock[g] = r1(this.stock[g] - out);
        if (shop && out > 0) this.H.deposit(shop, r1(out * p), `sold ${g}`);
      }
    }
    // The Moot takes tolls and the other flames' dues.
    this.moot.coin = r1(this.moot.coin + MOOT_IN);
  }

  // ---------------------------------------------------------------- places, the god, the great ones

  setPlace(id, n, why = null) {
    const p = this.places[id];
    if (!p) return false;
    if (why != null) p.why = why;
    if (this.realStand(id)) {
      // Real trees (fix round 3): fell standing ones down to n (stumps that grow back), or raise
      // stumps up to n. The number is always what stands.
      const want = Math.max(0, Math.round(n));
      let up = ST.standing(this.game, id);
      for (let i = up.length - 1; i >= want; i--) {
        ST.fell(this.game, up[i]);
        this.felled[up[i].id] = this.today + ST.REGROW_DAYS;
      }
      if (up.length < want) {
        for (const t of ST.treesOf(this.game, id)) {
          if (ST.standing(this.game, id).length >= want) break;
          if (!ST.isStanding(t)) {
            this.felled[t.id] = this.today;
            ST.regrow(this.game, { [t.id]: this.today }, this.today);
            delete this.felled[t.id];
          }
        }
      }
      this.syncStand(id);
      return true;
    }
    p.n = Math.max(0, n);
    return true;
  }

  setAway(id, why = 'away', days = 1) {
    if (!id) return false;
    if (days <= 0) delete this.away[id];
    else this.away[id] = { why, until: this.today + days - 1 };
    return true;
  }

  lendTool(hid, tool, to) {
    const h = this.H?.get(hid);
    if (!h || !tool) return false;
    this.lent[`${hid}:${tool}`] = { to, day: this.today };
    return true;
  }

  // Greyjaw's pack in the far wood today (while he lives): one day in three, by the day.
  packOut(day = this.today) {
    const st = safe(() => this.game.bosses?.status?.('greyjaw'), null);
    if (st === 'defeated') return false;
    if (!this.game.bosses && !this.forcePack) return false;
    if (this.forcePack === day) return true;
    return ((day * 7 + 3) % PACK_EVERY) === 0;
  }

  raidOn() {
    const G = this.god.raids?.great;
    return !!G && G.phase && G.phase !== 'over' ? G : null;
  }

  // Why a place cannot be reached today (null when it can).
  closed(placeId) {
    const P = PLACES[placeId];
    if (!P) return null;
    const G = this.raidOn();
    if (G && P.beyond) return 'road_closed';
    if (P.beyond && (P.kind === 'trees' || P.kind === 'game') && this.packOut()) return 'pack';
    return null;
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    if (!bus?.on) return;
    bus.on('god_sign', (p) => safe(() => p?.sign === 'bless_fields' && this.onBless(p)));
    bus.on('god_raid', (p) => safe(() => this.onRaid(p)));
    bus.on('god_raid_took', (p) => safe(() => this.onRaidTook(p)));
    bus.on('god_raid_over', (p) => safe(() => this.onRaidOver(p)));
    bus.on('god_gift', (p) => safe(() => this.onGift(p)));
  }

  note(text) {
    // The same news twice in a day is said once (tester: the raid line twice in the work panel).
    if (this.events.some((x) => x.day === this.today && x.text === text)) return;
    this.events.push({ day: this.today, text });
    if (this.events.length > 12) this.events.shift();
  }

  onBless() {
    const f = this.places.reed_field;
    f.n = Math.min(PLACES.reed_field.max + 30, f.n + 25);
    f.blessed = this.today + 3;
    this.note('The Reed field stands greener: more to harvest, and food will be cheaper.');
  }

  onRaid(p) {
    this.raid = { land: p?.land || null, day: this.today };
    this.note('A raid: the roads beyond the bell-reach are closed while it lasts.');
  }

  onRaidTook(p) {
    const what = String(p?.what || '');
    if (/stores|bread|meal/.test(what) || p?.land === 'varek') {
      this.stock.food = r1(this.stock.food * 0.7);
      this.stock.ale = r1(this.stock.ale * 0.5);
      this.kettle.food = r1(this.kettle.food * 0.5);
      this.note('The raid took the Kettle’s stores: food is dear.');
    } else if (/turnip|field|crop/.test(what) || p?.land === 'mother_of_slimes') {
      this.places.reed_field.n = r1(this.places.reed_field.n * 0.5);
      this.note('The raid trampled the Reed field: less to harvest.');
    }
    this.reprice(true);
  }

  onRaidOver(p) {
    this.raid = null;
    if (p?.outcome === 'stood') this.note('The raid was driven off: the stores are safe, and the roads open again.');
  }

  onGift(p) {
    if (!p?.id || p.power !== 'strength' || !TRADES[p.id]) return;
    this.note(`${this.name(p.id)} works with a strength that is not their own.`);
  }

  strong(id) {
    const gift = safe(() => this.god.giftOf?.(id), null);
    return !!gift && gift.power === 'strength';
  }

  // ---------------------------------------------------------------- who works today

  worker(id) {
    const e = this.entity(id);
    if (!e || !this.alive(e) || e.presence) return null;
    if (e.id === COMPANION_ID) return null; // Lyra lives for herself
    if (safe(() => isMinor(this.game, e), false)) return null; // never a child's chain
    return e;
  }

  offReason(id) {
    const e = this.entity(id);
    if (!e || !this.alive(e)) return 'gone';
    if (this.H?.isSick?.(id)) return 'sick';
    if (safe(() => this.god.hunts?.huntOf?.(e), null)) return 'hunting';
    const L = this.god.living;
    if (L && (L === id || L.id === id || L.e === e || L.body === id)) return 'possessed';
    if (this.away[id] && this.away[id].until >= this.today) return 'away';
    // An errand of their own (step 5: a deer track to the marked bones) comes before the trade.
    if (this.storyErrand(id)) return 'errand';
    // Step 9: a mother resting after a birth (or labouring); a builder on a building day.
    if (safe(() => this.god.births?.restingWhy?.(id), null)) return 'resting';
    if (safe(() => this.god.building?.buildingToday?.(id), false)) return 'building';
    return null;
  }

  storyErrand(id) {
    return !!safe(() => this.god.warnings?.errandOf?.(id, this.hour), null);
  }

  memOf(id) {
    return (this.mem[id] ||= { known: {}, history: [], held: {}, second: false, changed: null, lastDecide: {} });
  }

  jobOf(id) {
    return this.jobs.get(id) || null;
  }

  // The day's chain, by the trade. Hours are the game's clock.
  plan(id) {
    const T = this.tradeOf(id);
    if (!T) return null;
    const e = this.worker(id);
    if (!e) return null;
    const M = this.memOf(id);
    const home = this.H?.sleepsAt?.(id) || e.profile?.home || 'town_square';
    const job = { id, trade: M.changed || id, day: this.today, n: ++this.seq, steps: [], i: 0, state: 'working', fail: null, thought: null, carry: null, coin: 0, thinks: 0, out: 1, why: null, at: null, done: false };
    const off = this.offReason(id);
    if (off) {
      job.state = 'off';
      job.why = off;
      return job;
    }
    const add = (k, from, to, at, extra = {}) => job.steps.push({ k, from, to, at, ...extra });
    add('wake', 6, 6.5, home);
    add('tool', 6.5, 7, home);
    if (T.kind === 'gather') {
      // A woodcutter goes to the nearest stand that still has trees (fix round 3).
      const at = this.standFor(T) || T.place;
      add('walk', 7, 8, PLACES[at]?.loc || home, { place: at });
      add('work', 8, 12, PLACES[at]?.loc || home, { place: at });
      add('carry', 12, 13, null);
      add('sell', 13, 14, null);
    } else if (T.kind === 'make') {
      add('walk', 7, 7.5, T.at);
      add('supply', 7.5, 8, T.at);
      add('work', 8, 12, T.at);
      add('carry', 12, 13, null);
      add('sell', 13, 14, null);
    } else if (T.kind === 'serve') {
      add('walk', 7, 7.5, T.at);
      add('supply', 7.5, 8, T.at);
      add('work', 8, 13, T.at);
      add('sell', 13, 15, T.at);
    } else if (T.kind === 'keep') {
      add('walk', 7, 7.5, T.at);
      add('keep', 7.5, 14, T.at);
    } else {
      add('walk', 7, 7.5, T.at);
      add('work', 7.5, 13, T.at);
      add('wage', 13, 14, 'ashby_house');
    }
    add('home', 14, 15, home);
    if (this.today % DUES_EVERY === 0) add('dues', 15, 15.5, home);
    add('food', 15.5, 16.5, 'general_store');
    if (M.second && M.second >= this.today - 6) add('second', 17, 20, 'ember_kettle');
    else if (M.second) M.second = false; // a week of evenings at the Kettle, then it ends
    // A dear price: they may work longer (a thought, not a failure; at most every 3 days).
    return job;
  }

  tradeOf(id) {
    const M = this.mem[id];
    if (M?.changed === 'farmhand') return { trade: 'farmhand', kind: 'wage', tool: null, at: 'reed_farm', wage: 2.2, payer: 'reed', dangerous: false, verb: 'working Reed Farm for a wage', where: 'the farm' };
    return TRADES[id] || null;
  }

  // ---------------------------------------------------------------- the stands (fix round 3)

  // Real trees on the map stand behind a stand's number when the world has them.
  realStand(pid) {
    return PLACES[pid]?.kind === 'trees' && ST.treesOf(this.game, pid).length > 0;
  }

  // The nearest stand (in the trade's order) with a tree standing and the way open; else null.
  standFor(T, after = null) {
    const list = T?.stands;
    if (!list) return null;
    const from = after ? list.indexOf(after) + 1 : 0;
    for (const pid of list.slice(Math.max(0, from))) {
      if (this.closed(pid)) continue;
      if ((this.places[pid]?.n || 0) >= 1) return pid;
    }
    return null;
  }

  // A stand's number follows its standing trees (the morning, and each tree felled).
  syncStand(pid) {
    if (!this.realStand(pid)) return;
    const p = this.places[pid];
    p.n = Math.min(PLACES[pid].max, ST.standing(this.game, pid).length);
  }

  // The tree they are at (or the nearest standing one to them).
  targetTree(job, s, e) {
    let t = s.tree ? safe(() => this.game.objects.get(s.tree), null) : null;
    if (!ST.isStanding(t)) {
      t = ST.nearestStanding(this.game, s.place, e?.x ?? 0, e?.y ?? 0);
      s.tree = t?.id || null;
    }
    return t;
  }

  // Fell the next tree of the day's work when its time has come (and he is at it, if anyone is
  // watching: never a tree falling with the woodcutter across the wood).
  fellDue(job, s, force = false) {
    if (!s.fells || (s.felled || 0) >= s.fells) return;
    const due = force ? s.fells : Math.min(s.fells, Math.floor(((this.hour - s.from) / Math.max(0.5, s.to - s.from)) * (s.fells + 0.6)));
    const e = this.entity(job.id);
    // Kept from the trees (a raid sends him indoors, he ran to help someone, an errand): no tree falls
    // without him (tester, fix round 3); what he did not cut is not carried.
    const elsewhere = !!e && ((e.mode && e.mode !== 'routine') || (e.r?.key && !String(e.r.key).includes(`work-${job.id}-`)));
    if (elsewhere) {
      if (force) this.cutShort(job, s, e);
      return;
    }
    let guard = 0;
    while ((s.felled || 0) < due && guard++ < 8) {
      const t = this.targetTree(job, s, e);
      if (!t) break;
      const seen = safe(() => e?.visibleToPlayer?.(64), false);
      if (!force && seen && Math.hypot(e.x - t.x, e.y - t.y) > 30) break; // still walking to it
      ST.fell(this.game, t, ST.REGROW_DAYS, e && e.x > t.x ? -1 : 1);
      this.felled[t.id] = this.today + ST.REGROW_DAYS;
      s.felled = (s.felled || 0) + 1;
      (job.trees ||= []).push(t.id);
      s.tree = null;
      this.targetTree(job, s, e);
      this.syncStand(s.place);
      if (e && seen) sayOver(e, ['Timber!', 'Down she goes.', 'Mind out!'][s.felled % 3]);
    }
  }

  // Why there is nothing to cut, in words: this stand, and every farther one (tester, fix round 3).
  noTreesWords(T, pid) {
    const P = PLACES[pid];
    const stumps = this.realStand(pid) ? ` (${ST.treesOf(this.game, pid).length} stumps, growing back)` : '';
    const others = (T?.stands || []).filter((x) => x !== pid);
    if (!others.length) return `no trees left standing at ${P.name}${stumps}`;
    if (this.standFor(T, pid)) return `no trees left standing at ${P.name}${stumps}`;
    const why = others.map((x) => `${PLACES[x].name.replace(/,.*$/, '')} ${this.closed(x) ? (this.closed(x) === 'pack' ? 'has Greyjaw’s pack in it' : 'is shut by a raid') : 'is cut out too'}`);
    return `no trees left standing at ${P.name}${stumps}, and ${why.join(', and ')}`;
  }

  cutShort(job, s, e) {
    const done = s.felled || 0;
    if (job.carry && s.fells) {
      job.carry.n = r1(job.carry.n * (done / s.fells));
      if (!(job.carry.n > 0)) job.carry = null;
    }
    job.cutShort = { felled: done, of: s.fells, why: e?.mode === 'help' ? 'he went to help someone' : 'something kept him from the trees' };
    s.fells = done;
  }

  // ---------------------------------------------------------------- running the chain

  // The economy runs when the god's world ticks it (a test of step 7 alone does not).
  running() {
    return this._tick != null && this._tick >= this.today - 1;
  }

  // The morning, once a day, whoever comes first (the households wait for the market's).
  dawn() {
    const day = this.today;
    if (this._day === day) return false;
    this._day = day;
    this.morning();
    return true;
  }

  update(dt) {
    this._tick = this.today;
    this._t += dt;
    if (this._t < 0.5) return;
    this._t = 0;
    const day = this.today;
    const hour = this.hour;
    if (this._day == null) this._day = day;
    if (day !== this._day && hour >= 5.5) this.dawn();
    if (this.away) for (const [id, a] of Object.entries(this.away)) if (a.until < day) delete this.away[id];
    for (const job of this.jobs.values()) safe(() => this.run(job));
  }

  morning() {
    this.ensure();
    this.background();
    // Step 9: fields dug in this game bring food to market each morning (building.js).
    if (this.fieldBonus > 0) this.stock.food = r1(this.stock.food + this.fieldBonus);
    // The places grow back (a blessed field twice as fast).
    // Felled trees whose day has come stand again (fix round 3: the stands are real trees).
    safe(() => ST.regrow(this.game, this.felled, this.today));
    for (const [id, p] of Object.entries(this.places)) {
      const P = PLACES[id];
      if (this.realStand(id)) {
        this.syncStand(id);
        if (p.n >= P.max * 0.5) p.why = null;
        continue;
      }
      const grow = P.regrow * (p.blessed >= this.today ? 2 : 1);
      p.n = r1(Math.min(Math.max(P.max, p.n), p.n + grow));
      if (p.n >= P.max * 0.5) p.why = null;
    }
    this.reprice();
    for (const g of GOOD_IDS) {
      this.hist[g].push(this.price(g));
      if (this.hist[g].length > 8) this.hist[g].shift();
    }
    // The Moot pays what it owes the watch when its chest allows (tester, step 8).
    for (const [id, n] of Object.entries(this.moot.owes)) {
      const oh = this.H?.of(id);
      if (!oh || this.moot.coin < n + 20) continue;
      this.moot.coin = r1(this.moot.coin - n);
      this.H.deposit(oh, n, 'wages the Moot owed');
      delete this.moot.owes[id];
    }
    // Households with no chain today pay their rent and dues by rule, and other work pays.
    for (const h of this.H?.all?.() || []) safe(() => this.houseDay(h));
    // Calls in flight from yesterday are decided as the rules would.
    for (const job of this.jobs.values()) if (job.pending) this.resolve(job, job.pending.offline, 'offline', {});
    this.jobs.clear();
    for (const id of Object.keys(TRADES)) {
      const job = this.plan(id);
      if (job) this.jobs.set(id, job);
    }
    for (const job of this.jobs.values()) safe(() => this.decideMorning(job));
  }

  houseDay(h) {
    if (!h || this.H.isEmpty?.(h)) return;
    const other = OTHER_INCOME[h.id] || 0;
    if (other > 0) this.H.deposit(h, other, 'other work');
    // Apprentices earn their keep (a safe trade only).
    for (const [cid, a] of Object.entries(this.apprentices)) if (this.H.of(cid) === h && a) this.H.deposit(h, 0.5, 'an apprentice’s keep');
    if (this.today % DUES_EVERY !== 0) return;
    const payer = this.payerOf(h);
    if (payer && this.jobs.get(payer)?.state === 'working') return; // paid on the way home (the dues step)
    this.payDues(h, null);
  }

  // Does a house earn by its people's working days (and not by step 7's number)?
  earnsFor(h) {
    return !!h && h.members.some((m) => TRADES[m] && this.alive(this.entity(m)) && !safe(() => isMinor(this.game, this.entity(m)), false));
  }
  otherFor(h) {
    return !!h && (OTHER_INCOME[h.id] || 0) > 0;
  }

  // Who pays the house's rent: its head's chain, or any worker in it.
  payerOf(h) {
    if (h.head && TRADES[h.head]) return h.head;
    return h.members.find((m) => TRADES[m]) || null;
  }

  // Pay rent and dues. Returns { ok, short } (short: the coin missing).
  payDues(h, job) {
    const rent = RENT[h.id];
    const due = (rent?.coin || 0) + (['keeps', 'post', 'lodges'].includes(h.tenure) ? 0 : DUES) + (this.arrears[h.id] || 0);
    if (due <= 0) return { ok: true, short: 0 };
    if (h.store.coin < due) return { ok: false, short: r1(due - h.store.coin), due };
    this.H.spend(h, due, 'rent and dues');
    const r = (rent?.coin || 0) + (this.arrears[h.id] || 0);
    if (rent && r > 0) {
      if (rent.to === 'moot') this.moot.coin = r1(this.moot.coin + r);
      else {
        const L = this.H.get(rent.to);
        if (L) this.H.deposit(L, r, `rent from ${houseTitle(h)}`);
      }
    }
    this.moot.coin = r1(this.moot.coin + DUES);
    delete this.arrears[h.id];
    void job;
    return { ok: true, short: 0 };
  }

  run(job) {
    if (job.state !== 'working' && job.state !== 'thinking') return;
    // Sent away, fallen sick or gone after a great one in the middle of the day: the work stops.
    const off = this.offReason(job.id);
    if (off && off !== 'gone' && this.hour >= 6) {
      if (job.pending) job.pending = null;
      job.state = 'off';
      job.why = off;
      return;
    }
    if (job.state !== 'working') return;
    const hour = this.hour;
    let guard = 0;
    while (job.state === 'working' && job.i < job.steps.length && guard++ < 30) {
      const s = job.steps[job.i];
      if (!s.entered) {
        if (hour < s.from) return;
        s.entered = true;
        const ok = this.enter(job, s);
        if (!ok) return; // a failure: they stop and think
        if (job.state !== 'working') return;
      }
      if ((s.k === 'work' || s.k === 'fetch') && s.fells) this.fellDue(job, s);
      if (hour < s.to) return;
      this.finish(job, s);
      job.i++;
    }
    if (job.state === 'working' && job.i >= job.steps.length) this.endDay(job, true);
  }

  // The step's check and its effect when it begins. false: it failed (the chain stops).
  enter(job, s) {
    const e = this.entity(job.id);
    const T = this.tradeOf(job.id);
    const H = this.H;
    const h = H?.of(job.id);
    if (!e || !this.alive(e) || !T || !h) {
      job.state = 'off';
      job.why = 'gone';
      return false;
    }
    switch (s.k) {
      case 'wake':
        return true;
      case 'tool': {
        if (!T.tool) return true;
        const th = T.toolAt ? H.get(T.toolAt) || h : h;
        const has = th.store.tools.includes(T.tool) || th.store.things.includes(T.tool);
        const lent = this.lent[`${th.id}:${T.tool}`];
        if (!has) return this.fail(job, s, 'no_tool', `${T.tool} is not in the house`);
        if (lent && !job.borrowed) return this.fail(job, s, 'no_tool', `${T.tool} was lent to ${this.name(lent.to)}`, { lent: { ...lent }, lentKey: `${th.id}:${T.tool}` });
        return true;
      }
      case 'walk': {
        if (s.place) {
          const c = this.closed(s.place);
          if (c) return this.fail(job, s, c, c === 'pack' ? `Greyjaw’s pack is in the wood near ${PLACES[s.place].name}` : 'a raid has closed the road');
        }
        return true;
      }
      case 'supply':
        return this.supply(job, s, T, h);
      case 'work':
        return this.work(job, s, T, h);
      case 'carry':
        return true;
      case 'fetch':
        if (s.wood) {
          const p = this.places.near_coppice;
          if (this.realStand('near_coppice')) this.syncStand('near_coppice');
          if (p.n < 1) return this.fail(job, s, 'no_trees', 'no trees left standing at the near coppice', { place: 'near_coppice' });
          if (this.realStand('near_coppice')) {
            s.place = 'near_coppice';
            s.fells = 1;
            s.felled = 0;
            s.from = s.from ?? this.hour;
            this.targetTree(job, s, this.entity(job.id));
          } else p.n = r1(p.n - 1);
        }
        return true;
      case 'borrow':
        if (s.from && !this.buyerHere(s.from)) return this.fail(job, s, 'no_tool', `${this.name(s.from)} is not there to lend it`);
        return true;
      case 'sell':
        return this.sell(job, s, T, h);
      case 'keep': {
        if (safe(() => this.game.occupation?.burned?.('general_store'), null)) return this.fail(job, s, 'shop_shut', 'the shop has burned');
        const G = this.raidOn();
        if (G && RAID_PRIZE[G.land] === 'general_store') return this.fail(job, s, 'shop_shut', 'a raid is at the door');
        return true;
      }
      case 'wage': {
        const wage = T.wage || 2;
        if (T.payer) {
          const ph = H.get(T.payer);
          if (!ph || ph.store.coin < wage + 5) return this.fail(job, s, 'no_wage', `${houseTitle(ph)} cannot pay today`);
          H.spend(ph, wage, 'a farmhand');
        } else {
          if (this.moot.coin < wage) return this.fail(job, s, 'no_wage', 'the Moot’s chest is empty');
          this.moot.coin = r1(this.moot.coin - wage);
        }
        job.coin = r1(job.coin + wage);
        return true;
      }
      case 'home':
        if (job.coin > 0) {
          H.deposit(h, job.coin, 'work');
          job.earned = r1((job.earned || 0) + job.coin);
          job.coin = 0;
        }
        if (job.carry?.n > 0 && s.hold) {
          const M = this.memOf(job.id);
          M.held[job.carry.good] = Math.min(HELD_MAX, r1((M.held[job.carry.good] || 0) + job.carry.n));
          job.carry = null;
        }
        return true;
      case 'dues': {
        const r = this.payDues(h, job);
        if (r.ok) return true;
        return this.fail(job, s, 'rent', `${r.due} coin is due and the purse holds ${Math.floor(h.store.coin)}`, { short: r.short, decision: true });
      }
      case 'food': {
        const want = Math.max(0, Math.ceil(H.eaters(h) * 8 - h.store.food));
        if (want <= 0) return true;
        if (this.stock.food < 1) return this.fail(job, s, 'no_food', 'the shop has no food left');
        const can = this.buy(h, 'food', want);
        if (can > 0) H.stock(h, 'food', can);
        if (can < want * 0.4 && H.foodDays(h) < 3) return this.fail(job, s, 'no_coin', `food for ${Math.floor(H.foodDays(h))} days and ${Math.floor(h.store.coin)} coin`, { decision: true });
        return true;
      }
      case 'second': {
        const th = H.get('thornbury');
        if (th && th.store.coin > 30 && this.alive(this.entity('elda'))) {
          H.spend(th, 1.5, 'a second pair of hands');
          H.deposit(h, 1.5, 'a second job');
        }
        return true;
      }
      default:
        return true;
    }
  }

  finish(job, s) {
    const H = this.H;
    const h = H?.of(job.id);
    if (s.k === 'ask' && s.learn) {
      const M = this.memOf(job.id);
      M.known[s.learn.cause] = { day: this.today, text: s.learn.text };
      job.learned = s.learn.text;
      sayOver(this.entity(job.id), s.learn.say || s.learn.text);
    }
    if (s.k === 'mend' && h) h.store.repair = Math.min(100, h.store.repair + 6);
    if ((s.k === 'work' || s.k === 'fetch') && s.fells) this.fellDue(job, s, true); // the day's last trees before he goes
    if (s.k === 'fetch' && s.lentKey) delete this.lent[s.lentKey];
    if (s.k === 'stones') safe(() => H.toTheStones(this.entity(job.id), 'work'));
  }

  // Buy (or draw) what the work needs. Short: the work is smaller, or it fails.
  supply(job, s, T, h) {
    const uses = T.uses || {};
    let frac = 1;
    let sum = 0; // the Kettle cooks with what it has: less, not nothing (tester, step 8)
    const short = [];
    for (const [g, n] of Object.entries(uses)) {
      let have = 0;
      if (T.kind === 'serve') {
        have = Math.min(this.kettle[g] || 0, n);
        this.kettle[g] = r1((this.kettle[g] || 0) - have);
      }
      if (have < n) {
        const got = this.buy(h, g, n - have);
        have += got;
      }
      if (have < n) short.push(g);
      if (T.kind === 'serve') sum += have / n;
      else frac = Math.min(frac, have / n);
    }
    if (T.kind === 'serve') frac = Object.keys(uses).length ? sum / Object.keys(uses).length : 1;
    if (T.ore) {
      const q = this.places[T.ore];
      const need = T.out >= 0.5 ? 1 : 0.4;
      const closed = this.closed(T.ore) && q.n < need;
      if (q.n < need || closed) {
        short.push('ore');
        frac = Math.min(frac, q.n / need);
      }
      q.n = r1(Math.max(0, q.n - need * Math.min(1, frac)));
    }
    if (T.waxFrom) {
      // The chandler's wax comes from the hives, through the beekeeper's work.
      const w = this.memOf(T.waxFrom).wax || 0;
      const need = 2;
      const got = Math.min(w, need);
      this.memOf(T.waxFrom).wax = r1(w - got);
      if (got < need) short.push('wax');
      frac = Math.min(frac, Math.max(0.25, got / need)); // tallow makes up a little
    }
    job.out = r2(job.out * frac);
    job.supplied = r2(frac);
    if (frac < 0.25 && !s.retry) {
      const what = short.map((g) => (g === 'wood' && T.trade.includes('smith') ? 'charcoal (no wood to burn it from)' : g)).join(' and ');
      return this.fail(job, s, 'no_input', `no ${what} to work with`, { short });
    }
    return true;
  }

  work(job, s, T, h) {
    const w = this.game.clock?.weather;
    const wet = !!w && (w.type === 'rain' || w.type === 'storm') && (w.intensity ?? 1) > 0.3;
    if (T.outdoor && wet && !s.wet) return this.fail(job, s, 'weather', 'it is raining hard');
    const strong = this.strong(job.id) ? STRENGTH : 1;
    const mul = (s.wet ? 0.6 : 1) * (s.longer ? 1.4 : 1) * (s.part || 1) * job.out * strong;
    if (s.alt) {
      // Something else to sell: what they can gather or make besides their own trade.
      job.carry = { good: s.altGood || T.alt?.good || 'food', n: r1((s.altOut || T.alt?.out || 1) * (s.wet ? 0.6 : 1) * strong) };
      return true;
    }
    if (s.fetched) {
      job.carry = { good: T.good, n: r1(T.out * 0.5 * strong) };
      return true;
    }
    if (T.kind === 'gather') {
      const pid = s.place || T.place;
      const p = this.places[pid];
      const P = PLACES[pid];
      if (this.realStand(pid)) this.syncStand(pid);
      if (!p || p.n < 1) return this.fail(job, s, P?.kind === 'trees' ? 'no_trees' : 'no_resource', P?.kind === 'trees' ? this.noTreesWords(T, pid) : `nothing to take at ${P?.name || 'the place'}`, { place: pid });
      let took = Math.min(p.n, Math.max(0.5, T.take * mul));
      if (this.realStand(pid)) {
        // Whole trees, felled one by one over the work (fellDue), each a stump that grows back.
        took = Math.max(1, Math.min(p.n, Math.round(T.take * mul)));
        s.fells = took;
        s.felled = 0;
        this.targetTree(job, s, this.entity(job.id));
      } else p.n = r1(p.n - took);
      let n = r1(took * (T.per || 1));
      // The woodcutter's own hearth is fed first.
      if (T.good === 'wood' && h.store.firewood < 6) {
        const keep = Math.min(n, 1.5);
        this.H.stock(h, 'firewood', keep);
        n = r1(n - keep);
      }
      job.carry = { good: T.good, n };
      if (T.wax) this.memOf(job.id).wax = r1((this.memOf(job.id).wax || 0) + took * 2);
      return true;
    }
    if (T.kind === 'make' || T.kind === 'serve') {
      job.carry = { good: T.good, n: r1(T.out * mul) };
      if (!(job.carry.n > 0)) return this.fail(job, s, 'no_input', 'nothing to work with');
      return true;
    }
    return true; // the watch, the Reeve, the chapel: the work is being there
  }

  // A buyer who is really there.
  buyerHere(id) {
    if (id === 'common_room') {
      const G = this.raidOn();
      return !(G && RAID_PRIZE[G.land] === 'ember_kettle');
    }
    const b = this.entity(id);
    if (!b || !this.alive(b)) return false;
    if (this.away[id] && this.away[id].until >= this.today) return false;
    if (this.H?.isSick?.(id)) return false;
    if (safe(() => this.god.hunts?.huntOf?.(b), null)) return false;
    if (id === 'garrick' && safe(() => this.game.occupation?.burned?.('general_store'), null)) return false;
    return true;
  }

  // Does this buyer take this good today?
  takes(id, g) {
    if (id === 'garrick') return g !== 'ale';
    if (id === 'elda') return ['food', 'fish', 'wood'].includes(g) && (this.kettle[g] || 0) < 16;
    if (id === 'aveline') return g === 'candles';
    if (id === 'common_room') return g === 'ale';
    return false;
  }

  sell(job, s, T, h) {
    const c = job.carry;
    if (!c || !(c.n > 0)) return true; // nothing to sell (the watch)
    const g = c.good;
    // What they held at home from other days goes to market with today's (tester, step 8).
    const M = this.memOf(job.id);
    if ((M.held[g] || 0) > 0 && !s.heldIn) {
      c.n = r1(c.n + M.held[g]);
      job.heldIn = M.held[g];
      M.held[g] = 0;
      s.heldIn = true;
    }
    // The dead buy nothing: the usual buyer is the first living one.
    const buyers = (s.buyer ? [s.buyer] : (s.alt ? ['garrick', 'elda'] : T.buyers || ['garrick']).filter((b) => this.takes(b, g))).filter((b) => b === 'common_room' || this.alive(this.entity(b)));
    // They go to their usual buyer; if that one is not there, they stop and think.
    const here = buyers.filter((b) => this.buyerHere(b));
    const p = this.price(g);
    if (!buyers.length || !here.length || !this.buyerHere(buyers[0])) {
      const first = buyers[0] || T.buyers?.[0] || 'garrick';
      const dead = first !== 'common_room' && !this.alive(this.entity(first));
      return this.fail(job, s, 'buyer_away', first === 'common_room' ? 'the common room is empty' : dead ? `nobody buys ${GOODS[g].word} now ${this.name(first)} is dead` : `${this.name(first)} is not there`, { buyer: first, dead });
    }
    if (p < GOODS[g].base * PRICE_FELL && !s.anyway && T.kind !== 'serve') return this.fail(job, s, 'price_fell', `${cap(GOODS[g].word)} ${GOODS[g].pl ? 'fetch' : 'fetches'} ${p.toFixed(2)} a piece today, against the usual ${GOODS[g].base}`, { buyer: here[0], price: p });
    // A buyer who cannot pay: they stop and think (tester, step 8: goods went for nothing).
    const owe = c.n * p * WHOLESALE;
    if (!s.credit && here[0] !== 'common_room' && this.purseOfBuyer(here[0]) < owe * 0.5) return this.fail(job, s, 'cant_pay', `${this.name(here[0])} cannot pay for it today`, { buyer: here[0] });
    return this.sellTo(job, here[0], c, p, !!s.credit);
  }

  // The coin a buyer can spend (the chapel's candles are the Moot's).
  purseOfBuyer(id) {
    if (id === 'aveline') return Math.max(0, this.moot.coin - 5);
    const bh = this.H.of(id);
    return bh ? Math.max(0, bh.store.coin - 5) : 0;
  }

  sellTo(job, buyer, c, p, credit = false) {
    const H = this.H;
    const g = c.good;
    const n = c.n;
    if (buyer === 'common_room') {
      // Elda serves the common room: the ale goes to market as the Kettle's, sold through the day.
      this.stock.ale = r1(this.stock.ale + n);
      job.sold = { good: g, n, to: buyer, price: p, coin: r1(n * p) };
      job.carry = null;
      return true;
    }
    // The chapel's candles are the village's: the Moot pays for them.
    const bh = buyer === 'aveline' ? null : H.of(buyer);
    const coin = r1(n * p * WHOLESALE);
    let paid = bh ? Math.min(coin, Math.max(0, bh.store.coin - 5)) : 0;
    if (bh && paid > 0) H.spend(bh, paid, `bought ${g}`);
    if (buyer === 'aveline') {
      paid = Math.min(coin, Math.max(0, this.moot.coin - 5));
      this.moot.coin = r1(this.moot.coin - paid);
    }
    if (buyer === 'elda') this.kettle[g] = r1((this.kettle[g] || 0) + n);
    else if (buyer === 'aveline') {
      // The chapel takes what it burns in a week; the rest goes on to the shop.
      const keep = Math.min(n, 4);
      const rest = r1(n - keep);
      if (rest > 0) this.stock[g] = r1(this.stock[g] + rest);
    } else this.stock[g] = r1(this.stock[g] + n);
    if (credit && coin - paid >= 1) this.debt(buyer === 'aveline' ? 'alder' : buyer, job.id, r1(coin - paid), `${GOODS[g].word} taken on credit`);
    job.coin = r1(job.coin + paid);
    job.sold = { good: g, n, to: buyer, price: p, coin: paid };
    job.carry = null;
    this.reprice(false);
    return true;
  }

  // The day's end: a good day or a failed one, remembered.
  endDay(job, ok) {
    if (job.done) return;
    job.done = true;
    job.state = ok ? 'done' : 'stopped';
    const M = this.memOf(job.id);
    // A good day is one that brought something home, whatever went wrong on the way; only a real
    // failure (not a decision) is remembered as the cause (tester, step 8).
    const fail = job.fails?.length ? job.fails[job.fails.length - 1] : null;
    const good = (job.earned || 0) > 0 || !!job.sold || (ok && !fail);
    M.history.push({ day: job.day, ok: good, cause: good ? null : fail || null, coin: r1(job.earned || 0) });
    if (M.history.length > 7) M.history.shift();
  }

  // ---------------------------------------------------------------- when a step fails: the mind

  fail(job, s, cause, text, extra = {}) {
    job.fail = { cause, step: s.k, text, day: this.today, hour: r1(this.hour), ...extra };
    if (!extra.decision) (job.fails ||= []).push(cause);
    const e = this.entity(job.id);
    if (job.thinks >= THINKS_PER_DAY) {
      // Enough for one day: home.
      this.applyChoice(job, cause, 'wait', extra);
      return false;
    }
    job.thinks++;
    job.state = 'thinking';
    const options = (OPTIONS[cause] || ['wait']).filter((o) => this.possible(job, cause, o, extra));
    const offline = this.offlineChoice(job, cause, options, extra);
    this.ask(job, e, cause, options, offline, extra);
    return false;
  }

  // A decision point that is not a failure (the morning: a dear price, a trade that keeps failing,
  // a child to apprentice).
  decide(job, kind, text, extra = {}) {
    const M = this.memOf(job.id);
    M.lastDecide[kind] = this.today;
    job.fail = { cause: kind, step: job.steps[job.i]?.k || 'wake', text, day: this.today, hour: r1(this.hour), decision: true, ...extra };
    job.state = 'thinking';
    const options = (OPTIONS[kind] || []).filter((o) => this.possible(job, kind, o, extra));
    const offline = this.offlineChoice(job, kind, options, extra);
    this.ask(job, this.entity(job.id), kind, options, offline, extra);
  }

  decideMorning(job) {
    if (job.state !== 'working') return;
    const T = this.tradeOf(job.id);
    const M = this.memOf(job.id);
    const last = (k, n) => (M.lastDecide[k] || -99) > this.today - n;
    // A trade that keeps failing for a lasting cause.
    const bad = M.history.slice(-5).filter((x) => !x.ok && x.cause && CAUSES[x.cause] && !OPTIONS_DECISIONS.has(x.cause) && x.cause !== 'weather');
    if (bad.length >= 3 && !last('failing', 7)) return this.decide(job, 'failing', `the work has failed ${bad.length} of the last 5 days (${CAUSES[bad[bad.length - 1].cause] || bad[bad.length - 1].cause})`);
    // A child to apprentice, when the house is struggling (never dangerous work).
    const h = this.H.of(job.id);
    if (h && h.head === job.id && ['struggling', 'desperate'].includes(this.H.standing(h)) && h.lean >= 3 && !last('apprentice', 14)) {
      const child = this.H.children(h).find((c) => !this.apprentices[c.id] && (c.profile?.age || 0) >= APPRENTICE_AGE);
      if (child) return this.decide(job, 'apprentice', `${shortName(child)} is old enough to learn a trade, and the house is ${this.H.standing(h)}`, { child: child.id });
    }
    // A dear price: work longer?
    if (T?.good && this.price(T.good) >= GOODS[T.good].base * PRICE_DEAR && !last('dear', 3)) return this.decide(job, 'dear', `${GOODS[T.good].word} ${GOODS[T.good].pl ? 'fetch' : 'fetches'} ${this.price(T.good).toFixed(2)} today, well above the usual ${GOODS[T.good].base}`);
  }

  // Can this option be done at all now? (the game offers only what is possible)
  possible(job, cause, o, extra) {
    const T = this.tradeOf(job.id);
    const h = this.H.of(job.id);
    if (o === 'sell something else') return !!T?.alt;
    if (o === 'go farther') return T?.stands && cause !== 'pack' ? !!this.standFor(T, extra?.place) : !!T?.far || (cause === 'no_resource' && T?.place === 'lake');
    if (o === 'ask the god') return !!this.god.faith?.can?.(this.entity(job.id)) && this.god.faith.of(job.id)?.stance !== 'refused';
    if (o === 'borrow one') return !!this.lenderFor(job);
    if (o === 'get it back') return !!extra.lent;
    if (o === 'sell to someone else') return !!this.otherBuyer(job, extra.buyer);
    if (o === 'sell the family’s things') return (h?.store.things.length || 0) > 0;
    if (o === 'take on a debt') return !!this.lenderOfCoin(job);
    if (o === 'take a second job') return !this.memOf(job.id).second && job.id !== 'elda';
    if (o === 'ask the Reeve') return job.id !== 'alder'; // the Reeve does not ask himself
    if (o === 'hold the goods') {
      const g = job.carry?.good || this.tradeOf(job.id)?.good;
      return !PERISH.has(g) && (this.memOf(job.id).held[g] || 0) < HELD_MAX * 0.8;
    }
    if (o === 'buy what there is') return (extra.short || []).some((g) => GOODS[g] && this.stock[g] >= 0.5);
    if (o === 'give credit') return !!extra.buyer && extra.buyer !== 'common_room';
    if (o === 'change trade') return job.id !== 'tobias' && !this.memOf(job.id).changed;
    if (o === 'work longer') return T?.kind === 'gather' || T?.kind === 'make';
    if (o === 'send the child to learn') return !!extra.child && !!this.masterFor(job, extra.child);
    if (o === 'fetch it myself') return (this.places.near_coppice?.n || 0) >= 1 && T?.trade?.includes('smith');
    if (o === 'ask a neighbour') return !!this.neighbourFor(job);
    return true;
  }

  lenderFor(job) {
    const T = this.tradeOf(job.id);
    if (!T?.tool) return null;
    // Never from the one who has your own (tester, step 8): you would ask for it back.
    const holder = Object.entries(this.lent).find(([k]) => k.endsWith(`:${T.tool}`))?.[1]?.to;
    // An axe, a bow, nets: the smith lends iron; a neighbour lends what they have.
    if (/axe|maul/.test(T.tool) && job.id !== 'bram' && holder !== 'bram' && this.buyerHere('bram')) return 'bram';
    for (const x of this.H.all()) {
      if (x === this.H.of(job.id)) continue;
      if (x.store.tools.includes(T.tool) && x.head && x.head !== holder && this.buyerHere(x.head)) return x.head;
    }
    return null;
  }

  otherBuyer(job, not) {
    const T = this.tradeOf(job.id);
    const g = job.carry?.good || T?.good;
    const list = ['garrick', 'elda', 'aveline', ...(T?.buyers || [])];
    return list.find((b) => b !== not && this.takes(b, g) && this.buyerHere(b)) || null;
  }

  lenderOfCoin(job) {
    const H = this.H;
    const owed = H.threads.list.filter((t) => t.kind === 'debt' && t.a === job.id && t.owed > 0).reduce((n, t) => n + t.owed, 0);
    if (owed > 40) return null;
    const hale = H.get('hale');
    if (job.id !== 'garrick' && hale && hale.store.coin > 40 && this.alive(this.entity('garrick'))) return 'garrick';
    return null;
  }

  neighbourFor(job) {
    const H = this.H;
    const mine = H.of(job.id);
    let best = null;
    let bw = -1;
    for (const x of H.all()) {
      if (x === mine || !x.head || H.isEmpty(x)) continue;
      const st = H.standing(x);
      if (st === 'struggling' || st === 'desperate' || x.store.coin < 25) continue;
      const w = (bondOf(this.god, x.head, job.id)?.warmth || 0) + (H.neighbours(job.id, x.head) ? 20 : 0);
      if (w > bw && w >= 10) {
        bw = w;
        best = x.head;
      }
    }
    return best;
  }

  // A safe master, the one the child is closest to first (their guardian's own trade, if safe).
  masterFor(job, child) {
    void job;
    const ok = Object.keys(SAFE_APPRENTICE).filter((m) => m !== child && this.alive(this.entity(m)) && !this.H.isSick(m));
    ok.sort((a, b) => (bondOf(this.god, child, b)?.warmth || 0) - (bondOf(this.god, child, a)?.warmth || 0));
    return ok[0] || null;
  }

  // The rules' answer: their nature, what they know, the world.
  offlineChoice(job, cause, options, extra = {}) {
    const has = (o) => options.includes(o);
    const pick = (...os) => os.find(has) || options[0] || 'wait';
    const M = this.memOf(job.id);
    const knows = M.known[cause] && M.known[cause].day >= this.today - 3;
    const h = this.H.of(job.id);
    const poor = (h?.store.coin ?? 0) < 12;
    const T = this.tradeOf(job.id);
    switch (cause) {
      case 'no_tool':
        return extra.lent && this.buyerHere(extra.lent.to) ? pick('get it back', 'borrow one', 'wait') : pick('borrow one', 'get it back', 'wait');
      case 'no_trees':
      case 'no_resource':
        if (!knows) return pick('find out why', 'go farther', 'wait');
        if (T?.stands ? this.standFor(T, extra.place) : T?.far && !this.closed(T.far) && (this.places[T.far]?.n || 0) >= 1) return pick('go farther', 'sell something else', 'wait');
        return poor ? pick('sell something else', 'ask the god', 'wait') : pick('wait', 'sell something else');
      case 'weather':
        return poor ? pick('work in the wet', 'wait for it to pass') : this.hour < 10 ? pick('wait for it to pass', 'mend at home') : pick('mend at home', 'wait for it to pass');
      case 'road_closed':
        return poor ? pick('sell something else', 'wait') : pick('wait', 'ask the watch');
      case 'pack':
        return bentOf(job.id, 'reckless') >= 0.5 ? pick('go farther', 'wait') : poor ? pick('sell something else', 'wait') : pick('wait', 'sell something else');
      case 'no_input':
        return (extra.short || []).every((g) => GOODS[g] && this.stock[g] > 0) ? pick('buy what there is', 'wait') : pick('fetch it myself', 'buy what there is', 'wait');
      case 'buyer_away':
        if (has('sell to someone else')) return 'sell to someone else';
        return !knows ? pick('find out why', 'hold the goods') : pick('hold the goods', 'wait for them');
      case 'cant_pay':
        return pick('sell to someone else', 'give credit', 'hold the goods');
      case 'price_fell':
        if (!knows) return pick('find out why', 'sell anyway');
        return poor ? pick('sell anyway') : pick('hold the goods', 'sell something else', 'sell anyway');
      case 'no_wage':
        return bentOf(job.id, 'dutiful') >= 0.5 || job.id === 'rowan' || job.id === 'wys' ? pick('work anyway', 'ask the Reeve') : pick('ask the Reeve', 'work anyway');
      case 'shop_shut':
        return pick('wait', 'find out why');
      case 'no_food':
        return pick('ask a neighbour', 'go to the farm', 'ask the god');
      case 'no_coin':
        return pick('ask a neighbour', 'take on a debt', 'sell the family’s things', 'go without');
      case 'rent':
        if (this.H.standing(h) === 'desperate' && has('ask the god') && (this.god.faith?.peek?.(job.id)?.faith || 0) >= 40) return 'ask the god';
        return this.arrears[h?.id] ? pick('take on a debt', 'sell the family’s things', 'ask for time') : pick('take on a debt', 'ask for time', 'sell the family’s things');
      case 'failing':
        return pick('take a second job', 'go on');
      case 'dear':
        return poor || bentOf(job.id, 'ambitious') >= 0.5 ? pick('work longer', 'as usual') : pick('as usual', 'work longer');
      case 'apprentice':
        return this.H.standing(h) === 'desperate' ? pick('send the child to learn', 'keep the child home') : pick('keep the child home');
      default:
        return pick('wait');
    }
  }

  // Their thought: offline now; ONE Claude call (budgeted) may choose among the same options.
  ask(job, e, cause, options, offline, extra) {
    const provider = this.game.brain?.providers?.current?.() || null;
    const Mi = this.god.minds;
    const day = this.today;
    const used = this.callsByDay[day] || 0;
    const words = this.offlineWords(job, cause, offline, extra);
    if (!provider || !e || !Mi || Mi.budgetLeft() <= 0 || used >= CALLS_PER_DAY || this.inFlight >= IN_FLIGHT) {
      this.resolve(job, offline, 'offline', words);
      return;
    }
    Mi.started.push(Mi.now());
    Mi.calls++;
    this.calls++;
    this.callsByDay[day] = used + 1;
    for (const k of Object.keys(this.callsByDay)) if (Number(k) < day - 10) delete this.callsByDay[k];
    this.inFlight++;
    const n = job.n;
    job.pending = { cause, offline, options, extra, words };
    const T = this.tradeOf(job.id);
    const h = this.H.of(job.id);
    const rules = 'You are the thinking mind of one working person in a village in the world of Halcyre (a village game). The game runs their day by rules; you decide only what they do next, choosing among the options given, and say why in their own plain words. Answer only with JSON: one short sentence of thought and at most one short sentence said aloud. No stage directions.';
    const task = `You are ${e.name}, ${T?.trade || 'a villager'} of Hearthvale${e.profile?.traits ? `, who is ${e.profile.traits.slice(0, 3).join(', ')}` : ''}. ${this.situation(job, cause, extra, h)} Choose one: ${options.map((o) => `"${o}"`).join(', ')}.`;
    const schema = { type: 'object', properties: { choice: { type: 'string', enum: options }, thought: { type: 'string' }, say: { type: 'string' } }, required: ['choice', 'thought', 'say'], additionalProperties: false };
    const done = (j) => {
      this.inFlight = Math.max(0, this.inFlight - 1);
      if (!job.pending || job.n !== n || this.jobs.get(job.id) !== job) return; // the day moved on
      const p = job.pending;
      const choice = j && options.includes(j.choice) ? j.choice : p.offline;
      const thought = j ? String(j.thought || '').trim().slice(0, 240) : '';
      const say = j ? String(j.say || '').trim().slice(0, 140) : '';
      this.resolve(job, choice, j && options.includes(j.choice) && (thought || say) ? 'claude' : 'offline', thought || say ? { thought: thought || p.words.thought, say: say || p.words.say } : p.words);
    };
    return Promise.race([Promise.resolve().then(() => provider.complete({ rules, task, schema, tier: 'quick' })), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), REACT_LIMIT_MS))])
      .then((raw) => done(typeof raw === 'string' ? JSON.parse(raw) : raw))
      .catch(() => done(null));
  }

  // What the person sees (the prompt): public knowledge only.
  situation(job, cause, extra, h) {
    const T = this.tradeOf(job.id);
    const f = job.fail;
    const coin = Math.floor(h?.store.coin ?? 0);
    const food = h ? Math.floor(this.H.foodDays(h)) : 0;
    const known = this.memOf(job.id).known[cause];
    const g = T?.good;
    const priceLine = g ? ` ${cap(GOODS[g].word)} ${GOODS[g].pl ? 'fetch' : 'fetches'} ${this.price(g).toFixed(2)} a piece today (usually ${GOODS[g].base}; ${this.trend(g).dir}).` : '';
    const base = `Your house has ${coin} coin and food for ${food} days.${priceLine}${known ? ` You found out earlier: ${known.text}` : ''}`;
    if (f?.decision) return `${cap(f.text)}. ${base} What do you do?`;
    const st = job.steps[job.i];
    return `Today, ${st ? this.doing(job, st) : 'at work'}, you could not go on: ${f?.text || CAUSES[cause]}. ${base} What do you do now?`;
  }

  fartherWords(job, extra = {}) {
    const T = this.tradeOf(job.id);
    const nx = T?.stands ? this.standFor(T, extra?.place || job.fail?.place) : T?.far;
    return nx ? `${cap(PLACES[nx].name)}, then.` : 'Farther out, then.';
  }

  offlineWords(job, cause, choice, extra) {
    const f = job.fail;
    const why = f?.text || CAUSES[cause] || cause;
    const lines = {
      'find out why': [`${cap(why)}. That’s not usual. I should find out why.`, 'Something’s wrong. I’ll ask.'],
      'go farther': [`${cap(why)}. ${this.fartherWords(job, extra)}`, 'Farther out, then.'],
      'sell something else': ['If this won’t do, something else will.', 'I’ll bring something else instead.'],
      wait: ['Nothing for it today. Tomorrow.', 'Tomorrow, then.'],
      'wait for it to pass': ['Rain like this passes. I’ll wait it out.', 'Let it pass.'],
      'work in the wet': ['We can’t afford a lost day. Wet or not.', 'Wet or not, it needs doing.'],
      'mend at home': ['No use in this. The roof wants mending anyway.', 'Home, then. The roof.'],
      'borrow one': [`${cap(why)}. I’ll borrow one.`, 'Can I borrow yours, today?'],
      'get it back': [`${cap(why)}. I need it back.`, 'I need it back today.'],
      'sell to someone else': [`${cap(why)}. Someone else will buy.`, 'I’ll try elsewhere.'],
      'wait for them': ['They’ll be back. I’ll wait.', 'I’ll wait.'],
      'hold the goods': ['I won’t give it away. It keeps.', 'It keeps. I’ll hold it.'],
      'sell anyway': ['Low or not, we need the coin.', 'Fine. Take it.'],
      'buy what there is': ['Half a fire is better than a cold one.', 'Whatever you have, then.'],
      'fetch it myself': ['No wood for the forge? I’ll cut some myself.', 'I’ll fetch it myself.'],
      'work anyway': ['The watch is the watch, paid or not.', 'Paid or not.'],
      'ask the Reeve': ['The Moot owes me. The Reeve can answer for it.', 'Reeve, a word.'],
      'ask the watch': ['The Captain will know when the road opens.', 'Is the road open?'],
      'ask the god': ['If the old stones listen, now is the time.', 'I’ll ask at the stones.'],
      'ask a neighbour': ['Neighbours help. I’d help them.', 'Could you spare a little?'],
      'go to the farm': ['The Reeds will sell from the larder.', 'To the farm, then.'],
      'take on a debt': ['A debt. Better than the roof over us.', 'I’ll owe it. I’ll pay it.'],
      'sell the family’s things': ['Things are things. We need the coin.', 'It was only a thing.'],
      'ask for time': ['I’ll ask for a week. Just a week.', 'Could it wait a week?'],
      'go without': ['We’ll tighten our belts.', 'We’ll manage.'],
      'go on': ['It turns. It always turns.', 'Keep at it.'],
      'take a second job': ['An evening at the Kettle would cover it.', 'Evenings at the Kettle, then.'],
      'change trade': ['This trade won’t feed us now. The farm needs hands.', 'I’ll work the farm.'],
      'work longer': ['The price is good. A few hours more.', 'Longer today.'],
      'as usual': ['Good price. Same work.', 'Same as ever.'],
      'send the child to learn': ['A trade will feed them better than I can now.', 'You’ll learn a good trade.'],
      'keep the child home': ['Not yet. Let them be a child a while.', 'Not yet.'],
    };
    const l = lines[choice] || ['Let me think.', ''];
    void extra;
    return { thought: l[0], say: l[1] };
  }

  // The answer: the thought on the card, the words aloud, the next steps by rules.
  resolve(job, choice, by, words) {
    const cause = job.pending?.cause || job.fail?.cause;
    const extra = job.pending?.extra || job.fail || {};
    job.pending = null;
    const rec = { day: this.today, t: this.game.clock?.t ?? 0, id: job.id, cause, choice, text: words.thought || '', say: words.say || '', by, why: job.fail?.text || '' };
    job.thought = rec;
    this.thoughts.push(rec);
    if (this.thoughts.length > 40) this.thoughts.shift();
    const e = this.entity(job.id);
    if (rec.say) sayOver(e, rec.say);
    this.game.bus?.emit('god_work_thought', { ...rec });
    if (job.state !== 'thinking') return;
    job.state = 'working';
    this.applyChoice(job, cause, choice, extra);
  }

  // The rules turn a choice into the rest of the day.
  applyChoice(job, cause, choice, extra = {}, follow = null) {
    const H = this.H;
    const h = H.of(job.id);
    const T = this.tradeOf(job.id);
    const home = H.sleepsAt(job.id) || 'town_square';
    const now = Math.max(this.hour, job.steps[job.i]?.from ?? 6);
    const cur = job.steps[job.i];
    const rest = follow ? follow.rest : job.steps.slice(job.i + 1).filter((s) => ['home', 'dues', 'food', 'second'].includes(s.k));
    let t = follow ? follow.t : now;
    const steps = follow ? follow.steps : [];
    const add = (k, dur, at, x = {}) => {
      steps.push({ k, from: r2(t), to: r2(t + dur), at, ...x });
      t += dur;
    };
    const tail = () => {
      for (const s of rest) {
        const dur = s.to - s.from;
        add(s.k, dur, s.at, { hold: s.hold });
      }
    };
    const sellAfter = (x = {}) => {
      add('carry', 0.75, null, x);
      add('sell', 0.75, null, x);
    };
    const giveUp = (hold = false) => {
      if (hold && job.carry?.n > 0) rest.forEach((s) => s.k === 'home' && (s.hold = true));
      add('rest', 0.5, home);
      tail();
    };
    if (cur) cur.done = true;
    switch (choice) {
      case 'find out why': {
        const learn = this.explain(job, cause, extra);
        add('ask', 1, learn.at, { learn });
        // Then the rules' next move, knowing why (no second call).
        const M = this.memOf(job.id);
        M.known[cause] = { day: this.today, text: learn.text };
        const opts = (OPTIONS[cause] || []).filter((o) => o !== 'find out why' && this.possible(job, cause, o, extra));
        const next = this.offlineChoice(job, cause, opts, extra);
        job.next = next;
        // Then what they do, knowing it (the rules' follow-up: no second call).
        return this.applyChoice(job, cause, next, extra, { t, steps, rest });
      }
      case 'go farther': {
        // The next stand with trees standing (the far coppice, then the near wilds), fix round 3.
        const far = (T?.stands && this.standFor(T, extra?.place || job.fail?.place)) || T?.far || T?.place;
        add('walk', 1.25, PLACES[far]?.loc, { place: far });
        add('work', Math.max(1, 13.5 - t), PLACES[far]?.loc, { place: far, part: 0.8 });
        sellAfter();
        tail();
        break;
      }
      case 'sell something else': {
        const a = T?.alt;
        const at = PLACES[T?.place]?.loc || home;
        add('work', 2, at, { alt: true, altGood: a?.good, altOut: a?.out });
        sellAfter({ alt: true });
        tail();
        break;
      }
      case 'wait':
      case 'go without':
        giveUp(cause === 'buyer_away');
        break;
      case 'wait for it to pass':
        add('rest', 2, home);
        add('walk', 0.75, cur?.at || home, { place: cur?.place });
        add('work', 2, cur?.at || home, { place: cur?.place, part: 0.5, retry: true });
        if (T?.kind !== 'wage') sellAfter();
        tail();
        break;
      case 'work in the wet':
        add('work', Math.max(1, (cur?.to || 12) - t), cur?.at, { place: cur?.place, wet: true });
        if (T?.kind !== 'wage') sellAfter();
        tail();
        break;
      case 'mend at home':
        add('mend', 2, home);
        tail();
        break;
      case 'borrow one': {
        const from = this.lenderFor(job);
        add('borrow', 0.75, H.sleepsAt(from) || 'smithy', { from });
        job.borrowed = from;
        this.continueWork(job, add, () => t, sellAfter, tail, cur, 0.75);
        break;
      }
      case 'get it back': {
        const L = extra.lent;
        const key = extra.lentKey || null;
        add('fetch', 0.75, H.sleepsAt(L?.to) || home, { lentKey: key });
        job.borrowed = 'back';
        this.continueWork(job, add, () => t, sellAfter, tail, cur, 0.75);
        break;
      }
      case 'sell to someone else': {
        const to = this.otherBuyer(job, extra.buyer);
        add('carry', 0.5, this.placeOfBuyer(to), { buyer: to });
        add('sell', 0.75, this.placeOfBuyer(to), { buyer: to });
        tail();
        break;
      }
      case 'wait for them':
        add('wait', 2, this.placeOfBuyer(extra.buyer));
        add('sell', 0.5, this.placeOfBuyer(extra.buyer), { buyer: extra.buyer });
        tail();
        break;
      case 'hold the goods':
        giveUp(true);
        break;
      case 'give credit':
        add('sell', 0.5, cur?.at || this.placeOfBuyer(extra.buyer), { buyer: extra.buyer, credit: true, anyway: true });
        tail();
        break;
      case 'sell anyway':
        add('sell', 0.5, cur?.at || this.placeOfBuyer(extra.buyer), { anyway: true });
        tail();
        break;
      case 'buy what there is':
        add('supply', 0.25, cur?.at, { retry: true });
        add('work', Math.max(1, 12 - t), cur?.at, { part: 1 });
        sellAfter();
        tail();
        break;
      case 'fetch it myself': {
        add('walk', 1, 'whisperwood', { place: 'near_coppice' });
        add('fetch', 1, 'whisperwood', { wood: true });
        add('walk', 1, T?.at || home);
        add('work', 2, T?.at || home, { part: 0.5, fetched: true });
        sellAfter();
        tail();
        break;
      }
      case 'work anyway':
        if (T?.wage) this.moot.owes[job.id] = r1((this.moot.owes[job.id] || 0) + T.wage);
        add('rest', 0.25, cur?.at || home);
        tail();
        break;
      case 'ask the Reeve':
        add('ask', 1, 'ashby_house', { learn: { cause, text: this.moot.coin > 0 ? 'The Reeve paid half from the Moot’s last coin.' : 'The Reeve says the Moot has nothing until the dues come in.', at: 'ashby_house' } });
        if (this.moot.coin > 1) {
          const half = r1(Math.min(this.moot.coin, (T?.wage || 2) / 2));
          this.moot.coin = r1(this.moot.coin - half);
          job.coin = r1(job.coin + half);
        }
        tail();
        break;
      case 'ask the watch':
        add('ask', 1, 'guardhouse', { learn: { cause, text: 'The Captain says the road opens when the raid is gone.', at: 'guardhouse' } });
        add('rest', 0.5, home);
        tail();
        break;
      case 'ask the god':
        add('stones', 0.5, home);
        tail();
        break;
      case 'ask a neighbour': {
        const nb = this.neighbourFor(job);
        const nh = H.of(nb);
        add('ask', 1, H.sleepsAt(nb) || 'town_square', { learn: { cause, text: `${this.name(nb)} helped, and will be paid back.`, at: H.sleepsAt(nb) } });
        if (nh && h) {
          const give = Math.min(10, Math.max(0, nh.store.coin - 20));
          if (give > 0 && H.spend(nh, give, 'helped a neighbour')) {
            H.deposit(h, give, 'a neighbour’s help');
            this.debt(job.id, nb, give, `${this.name(nb)}’s help when the purse was empty`);
          }
        }
        if (cause === 'no_food' || cause === 'no_coin') add('food', 0.75, 'general_store', { again: true });
        tail();
        break;
      }
      case 'go to the farm': {
        add('walk', 1, 'farmhouse');
        add('ask', 0.5, 'farmhouse', { learn: { cause, text: 'The Reeds sold from their own larder.', at: 'farmhouse' } });
        const rh = H.get('reed');
        if (rh && h && rh !== h) {
          const n = Math.min(Math.max(0, rh.store.food - H.eaters(rh) * 6), H.eaters(h) * 4, Math.floor(h.store.coin));
          if (n > 0 && H.spend(h, n, 'food from the farm')) {
            H.deposit(rh, n, 'sold from the larder');
            H.draw(rh, 'food', n);
            H.stock(h, 'food', n);
          }
        }
        tail();
        break;
      }
      case 'take on a debt': {
        const lender = this.lenderOfCoin(job);
        const need = Math.max(8, Math.ceil((extra.short || 0) + 5));
        if (lender && h && H.spend(H.of(lender), need, `lent to ${houseTitle(h)}`)) {
          H.deposit(h, need, 'a loan');
          this.debt(job.id, lender, need, cause === 'rent' ? 'the rent, the week it fell short' : 'a loan when the purse was empty');
        }
        if (cause === 'rent') add('dues', 0.5, home, { again: true });
        else if (cause === 'no_coin') add('food', 0.75, 'general_store', { again: true });
        this.dropDone(rest, cause);
        tail();
        break;
      }
      case 'sell the family’s things': {
        const thing = h?.store.things.shift();
        if (thing) {
          const hale = H.get('hale');
          const coin = 12;
          if (hale && hale.store.coin > coin + 10) H.spend(hale, coin, 'bought a family’s thing');
          H.deposit(h, coin, `sold ${thing}`);
          H.moment(h, null, 'sold', `${houseTitle(h)} sold ${thing} to make ends meet.`, job.id);
        }
        add('carry', 0.5, 'general_store');
        if (cause === 'rent') add('dues', 0.5, home, { again: true });
        else if (cause === 'no_coin') add('food', 0.75, 'general_store', { again: true });
        this.dropDone(rest, cause);
        tail();
        break;
      }
      case 'ask for time': {
        const r = RENT[h?.id];
        const was = this.arrears[h.id] || 0;
        this.arrears[h.id] = r1(was + (r?.coin || 0) + DUES);
        add('ask', 0.75, r?.to && r.to !== 'moot' ? H.get(r.to)?.house || home : 'ashby_house', { learn: { cause, text: was ? 'They gave one more week, and not gladly.' : 'They gave a week.', at: home } });
        if (was && r?.to && r.to !== 'moot') {
          const landlordHead = H.get(r.to)?.head;
          if (landlordHead) this.debt(job.id, landlordHead, this.arrears[h.id], 'rent behind', true);
          delete this.arrears[h.id];
        }
        this.dropDone(rest, cause);
        tail();
        break;
      }
      case 'go on':
      case 'as usual':
      case 'keep the child home':
        // The day as planned, from here.
        if (cur) cur.done = false;
        job.steps = job.steps.map((s, k) => (k < job.i ? s : { ...s, entered: false }));
        job.state = 'working';
        return;
      case 'take a second job':
        this.memOf(job.id).second = this.today;
        if (cur) cur.done = false;
        job.steps = job.steps.map((s, k) => (k < job.i ? s : { ...s, entered: false }));
        if (!job.steps.some((s) => s.k === 'second')) job.steps.push({ k: 'second', from: 17, to: 20, at: 'ember_kettle' });
        return;
      case 'change trade':
        this.memOf(job.id).changed = 'farmhand';
        H.moment(h, null, 'trade', `${this.name(job.id)} has put down the old trade and works Reed Farm for a wage.`, job.id);
        giveUp();
        break;
      case 'work longer': {
        const w = job.steps.find((s, k) => k >= job.i && s.k === 'work');
        if (w) {
          w.longer = true;
          w.to = Math.min(w.to + 1.5, 14);
        }
        if (cur) cur.done = false;
        job.steps = job.steps.map((s, k) => (k < job.i ? s : { ...s, entered: false }));
        return;
      }
      case 'send the child to learn': {
        const child = extra.child;
        const master = this.masterFor(job, child);
        if (child && master && !TRADES[child]) {
          this.apprentices[child] = { with: master, day: this.today, what: SAFE_APPRENTICE[master] };
          H.moment(h, null, 'apprentice', `${this.name(child)} goes to learn ${SAFE_APPRENTICE[master]} with ${this.name(master)}.`, child);
        }
        if (cur) cur.done = false;
        job.steps = job.steps.map((s, k) => (k < job.i ? s : { ...s, entered: false }));
        return;
      }
      default:
        giveUp();
    }
    job.steps = [...job.steps.slice(0, job.i + 1), ...steps];
    job.i++;
  }

  continueWork(job, add, now, sellAfter, tail, cur, used) {
    const T = this.tradeOf(job.id);
    void used;
    // Back to the planned work from the step that failed (the tool), with what is left of the day.
    const plan = job.steps.slice(job.i);
    const work = plan.find((s) => s.k === 'work');
    const walk = plan.find((s) => s.k === 'walk');
    const supply = plan.find((s) => s.k === 'supply');
    if (walk) add('walk', 0.75, walk.at, { place: walk.place });
    if (supply) add('supply', 0.25, supply.at);
    if (work) add('work', Math.max(1, (work.to || 12) - now()), work.at, { place: work.place, part: 0.75 });
    if (T?.kind === 'gather' || T?.kind === 'make') sellAfter();
    else if (T?.kind === 'serve') add('sell', 1, T.at);
    else if (T?.kind === 'wage') add('wage', 0.5, 'ashby_house');
    void cur;
    tail();
  }

  dropDone(rest, cause) {
    // A decision on the dues or the food: the step is redone after; do not run it twice.
    for (let k = rest.length - 1; k >= 0; k--) if ((cause === 'rent' && rest[k].k === 'dues') || (cause === 'no_coin' && rest[k].k === 'food')) rest.splice(k, 1);
  }

  debt(a, b, owed, about, merge = false) {
    const H = this.H;
    let t = H.threads.list.find((x) => x.kind === 'debt' && x.a === a && x.b === b && x.owed > 0);
    if (t) t.owed = r1(t.owed + owed);
    else {
      t = { id: `debt_${a}_${b}_${this.today}`, house: H.of(a)?.id || null, kind: 'debt', a, b, about, heat: 30, owed: r1(owed), overdue: 0, flared: false, stage: 'owed', last: null };
      H.threads.list.push(t);
    }
    void merge;
    H.moment(H.of(a), t, 'debt', `${this.name(a)} owes ${this.name(b)} ${Math.round(t.owed)} coin now: ${about}.`, a);
    return t;
  }

  placeOfBuyer(id) {
    if (id === 'common_room' || id === 'elda') return 'ember_kettle';
    if (id === 'garrick') return 'general_store';
    if (id === 'aveline') return 'chapel';
    return this.H?.sleepsAt?.(id) || 'town_square';
  }

  // "Find out why": what they learn, from the world as it is.
  explain(job, cause, extra) {
    const T = this.tradeOf(job.id);
    if (cause === 'no_trees' || cause === 'no_resource') {
      const pid = extra.place || T?.place;
      const P = PLACES[pid];
      const p = this.places[pid];
      const days = Math.max(1, Math.ceil((P.max * 0.5 - p.n) / P.regrow));
      const who = p.why ? ` ${cap(p.why)}.` : '';
      return { cause, at: 'ember_kettle', text: `${cap(P.name)} is ${P.kind === 'trees' ? 'cut out' : 'empty'}.${who} It comes back in about ${days} day${days > 1 ? 's' : ''}.`, say: `${cap(P.name)}’s bare. ${days} day${days > 1 ? 's' : ''} before it’s worth going back.` };
    }
    if (cause === 'buyer_away') {
      const b = extra.buyer;
      const a = this.away[b];
      if (!this.alive(this.entity(b))) return { cause, at: this.placeOfBuyer(b), text: `${this.name(b)} is dead. Someone else will have to buy.`, say: `${this.name(b)}… gone. Who buys now?` };
      const why = a ? a.why : this.H.isSick(b) ? 'sick in bed' : 'not in the village today';
      return { cause, at: this.placeOfBuyer(b), text: `${this.name(b)} is away: ${why}.`, say: `${this.name(b)}’s ${why}. Right.` };
    }
    if (cause === 'price_fell') {
      const g = job.carry?.good || T?.good;
      const st = this.stock[g];
      const d = GOODS[g];
      const B = BACKGROUND[g];
      const why = st > d.target * 1.3 ? `the shop is full of ${d.word}: ${Math.round(st)} in stock, when ${d.target} is usual` : B.demand < B.supply ? `people do not need ${d.word} the way they did` : 'the shop is buying less';
      return { cause, at: 'general_store', text: `${cap(d.word)} ${d.pl ? 'are' : 'is'} cheap because ${why}.`, say: `The shop’s full of ${d.word}. Nobody’s buying.` };
    }
    if (cause === 'shop_shut') return { cause, at: 'general_store', text: 'The shop is shut today.', say: 'Shut. Today of all days.' };
    return { cause, at: 'ember_kettle', text: CAUSES[cause] || cause, say: '' };
  }

  // ---------------------------------------------------------------- the step in their day

  entryFor(npc, base, hour) {
    const job = this.jobs.get(npc.id);
    // A day's work done or stopped: never back to the old fixed schedule's "work" (tester, fix
    // round 3: with every stand cut out Oswin went and swung his axe at nothing until three).
    if (job && (job.state === 'done' || job.state === 'stopped') && base?.activity === 'work' && !this.storyErrand(npc.id)) {
      const home = this.H?.sleepsAt?.(npc.id) || npc.profile?.home;
      if (home && this.game.locations?.get?.(home)) return { activity: 'rest', at: home, vl: `work-over-${npc.id}-${job.n}`, doing: job.state === 'done' ? 'home, the day’s work done' : `home: ${job.fail?.text || 'the work stopped for the day'}` };
    }
    if (!job || job.state === 'off' || job.state === 'done' || job.state === 'stopped') return null;
    if (this.storyErrand(npc.id)) return null; // their own errand first (and never a jump to work)
    if (base && base.activity === 'sleep' && hour >= 20) return null;
    const s = job.steps[job.i];
    if (!s || hour < 5.5 || hour >= 21) return null;
    const T = this.tradeOf(npc.id);
    const at = s.at || this.placeOfBuyer(s.buyer || (s.alt ? 'garrick' : T?.buyers?.[0] || 'garrick'));
    if (!at || !this.game.locations?.get?.(at)) return null;
    const P = s.place ? PLACES[s.place] : null;
    // At a real stand: beside the tree they are felling, facing it (fix round 3).
    const tree = s.fells && (s.k === 'work' || s.k === 'fetch') ? this.targetTree(job, s, npc) : null;
    const spot = tree ? ST.workSpot(this.game, tree) : P && (s.k === 'work' || s.k === 'walk' || s.k === 'fetch') ? this.spotOf(s.place, npc) : null;
    const thinking = job.state === 'thinking';
    const doing = thinking ? `thinking: ${job.fail?.text || 'something is wrong'}` : this.doing(job, s);
    const activity = thinking ? 'rest' : s.k === 'work' || s.k === 'fetch' || s.k === 'keep' || s.k === 'second' || s.k === 'mend' ? 'work' : s.k === 'rest' || s.k === 'wait' ? 'rest' : 'rest';
    // Fix round 3: the work is seen. Gathering and making is done with the hands (a swing, even
    // with no tool drawn); the watch, the Reeve, the chapel and the shop walk their round.
    const busy = activity === 'work' && !thinking && (T?.kind === 'gather' || T?.kind === 'make' || T?.kind === 'serve' || s.k === 'fetch' || s.k === 'mend');
    const roam = activity === 'work' && !thinking && !busy;
    return { activity, at, spot, busy, roam, vl: `work-${npc.id}-${job.n}-${job.i}${thinking ? 't' : ''}${tree ? `-${tree.id}` : ''}`, doing };
  }

  spotOf(pid, npc) {
    const P = PLACES[pid];
    if (!P) return null;
    const salt = (npc.id.charCodeAt(0) % 5) - 2;
    return { x: (P.tile[0] + salt * 0.6) * TILE + TILE / 2, y: (P.tile[1] + 0.5) * TILE };
  }

  doing(job, s) {
    const T = this.tradeOf(job.id);
    const P = s.place ? PLACES[s.place] : null;
    switch (s.k) {
      case 'wake':
        return 'up before the light';
      case 'tool':
        return T?.tool ? `taking ${T.tool} from home` : 'getting ready';
      case 'walk':
        return `walking to ${P?.name || T?.where || 'work'}`;
      case 'supply':
        return `buying ${Object.keys(T?.uses || {}).join(' and ') || 'what the work needs'}`;
      case 'work':
        return s.alt ? `${T?.alt?.what || 'other work'}` : P ? `${T?.verb || 'working'} at ${P.name}` : T?.verb || 'working';
      case 'carry':
        return job.carry ? `carrying ${job.carry.n} ${GOODS[job.carry.good]?.word || ''} to ${this.name(s.buyer || T?.buyers?.[0])}` : 'on the way';
      case 'sell':
        return job.carry ? `selling ${GOODS[job.carry.good]?.word || ''}` : job.sold ? `sold ${job.sold.n} ${GOODS[job.sold.good]?.word || ''}` : 'selling';
      case 'home':
        return job.coin > 0 ? `bringing ${job.coin} coin home` : 'going home';
      case 'dues':
        return 'paying the rent and dues';
      case 'food':
        return 'buying food for the family';
      case 'ask':
        return s.learn ? `asking why (${s.learn.at === 'ember_kettle' ? 'at the Kettle' : 'at the door'})` : 'asking';
      case 'borrow':
        return `borrowing from ${this.name(s.from)}`;
      case 'fetch':
        return s.wood ? 'cutting wood for the forge' : 'fetching the tool back';
      case 'keep':
        return 'keeping the shop';
      case 'wage':
        return 'collecting the wage from the Moot';
      case 'second':
        return 'an evening’s work at the Kettle';
      case 'stones':
        return 'going up to the stones to ask';
      default:
        return STEP_WORDS[s.k] || s.k;
    }
  }

  // The card: trade, task, the step and how many, the last thought.
  summary(id) {
    const T = this.tradeOf(id);
    if (!T) return null;
    const job = this.jobs.get(id);
    const M = this.mem[id];
    const steps = job?.steps || [];
    const s = steps[job?.i ?? 0];
    const state = !job ? 'idle' : job.state;
    const task = !job ? 'not working today' : job.state === 'off' ? OFF_WORDS[job.why] || 'not working today' : job.state === 'done' ? (job.sold ? `sold ${job.sold.n} ${GOODS[job.sold.good]?.word || ''}${job.earned ? `, ${job.earned} coin home` : ''}` : job.earned ? `${job.earned} coin home` : 'done for the day') : job.state === 'stopped' ? 'stopped for the day' : this.hour < 6 ? 'asleep; work starts at six' : s ? this.doing(job, s) : 'done';
    return {
      trade: T.trade,
      state,
      task,
      step: job && s ? { n: Math.min(job.i + 1, steps.length), of: steps.length, k: s.k } : null,
      fail: job?.fail || null,
      thought: job?.thought || this.thoughts.filter((x) => x.id === id).slice(-1)[0] || null,
      held: M?.held || {},
      history: M?.history || [],
      strong: this.strong(id),
      changed: M?.changed || null,
      second: !!M?.second,
    };
  }

  // Who is struggling, and why (the economy view).
  struggling() {
    const H = this.H;
    const out = [];
    for (const h of H?.all?.() || []) {
      if (H.isEmpty(h)) continue;
      const st = H.standing(h);
      const why = [];
      for (const id of h.members) {
        const j = this.jobs.get(id);
        if (j?.fail && !j.fail.decision) why.push(`${this.name(id)}: ${j.fail.text}`);
        const M = this.mem[id];
        const bad = (M?.history || []).slice(-5).filter((x) => !x.ok).length;
        if (bad >= 2 && !j?.fail) why.push(`${this.name(id)}'s work failed ${bad} of 5 days`);
      }
      if (this.arrears[h.id]) why.push(`rent behind (${this.arrears[h.id]} coin)`);
      const debts = H.threads.list.filter((t) => t.kind === 'debt' && t.owed > 0 && h.members.includes(t.a));
      for (const d of debts) why.push(`owes ${this.name(d.b)} ${Math.round(d.owed)}`);
      for (const n of H.needs(h)) if (n.kind !== 'repair') why.push(n.kind === 'coin' ? 'little coin' : n.text.toLowerCase());
      if (st === 'struggling' || st === 'desperate' || (why.length && this.arrears[h.id])) out.push({ h, st, why: why.slice(0, 3) });
    }
    return out.sort((a, b) => (b.st === 'desperate') - (a.st === 'desperate'));
  }

  // ---------------------------------------------------------------- the woodcutter, an old save

  ensure() {
    if (!this.god.active && !this.game.__testGod) return;
    // The Tolleys' door is shut to the stranger; in the god's game Oswin lives there and must
    // be able to walk out to the coppice (tester-free find: he stood at home all day on camera).
    const door = safe(() => this.game.objects?.get?.('door_tolley_house'), null);
    if (door?.state?.locked) door.state.locked = false;
    // His look (the atlas builds the vale's people at boot; he comes later) and a real bed in
    // place of the shut house's guest bunk, so he sleeps like everyone else (tester, step 8).
    safe(() => this.game.atlas && ensureCharacter(this.game.atlas, WOODCUTTER_ID, WOODCUTTER.appearance));
    safe(() => this.placeBed());
    if (this.entity(WOODCUTTER_ID) || this.mem.__oswinGone) return;
    safe(() => ensureVillagers(this.game, [WOODCUTTER]));
    const e = this.entity(WOODCUTTER_ID);
    if (e) {
      e.state = e.state || 'idle';
      safe(() => this.H?.ensure?.());
      // Made after the load (fix round 1, tester): his level, and if he died, his body.
      safe(() => this.god.prowess?.apply?.(e));
      const rec = this.game.murder?.dead?.[WOODCUTTER_ID];
      if (rec) safe(() => this.game.murder.restoreBody(rec));
    }
  }

  placeBed() {
    const O = this.game.objects;
    const had = O?.get?.('bed_oswin');
    // Fix round 3: the 'guest' quilt was never painted as a bed (it drew nothing): a patchwork one.
    if (had && had.sprite === 'prop:bed:guest') had.sprite = 'prop:bed:patch';
    if (!O?.add || had) return;
    const bunk = (O.all?.() || []).find((o) => o.objType === 'bunk' && !o.removed && (o.footprint?.x ?? o.tx) === 74 && (o.footprint?.y ?? o.ty) === 75);
    if (bunk) O.remove(bunk);
    O.add(makeObject(this.game, { objType: 'bed', id: 'bed_oswin', footprint: { x: 74, y: 75, w: 1, h: 2 }, owner: WOODCUTTER_ID, name: 'Oswin’s bed', variant: 'patch', sleepSide: 'right' }));
  }

  afterBegin() {
    this.listen();
    this.ensure();
    safe(() => ST.restoreFelled(this.game, this.felled)); // the stumps stay stumps over a load
    for (const id of Object.keys(PLACES)) if (this.realStand(id)) this.syncStand(id);
    if (this._day == null) this._day = this.today;
    // A new game, an old save (steps 1–7) or a load: today's jobs from now on.
    if (!this.jobs.size) {
      for (const id of Object.keys(TRADES)) {
        const job = this.plan(id);
        if (job) this.jobs.set(id, job);
      }
      for (const job of this.jobs.values()) {
        // Steps whose hours have passed are skipped quietly on a load or a late start.
        if (this.hour >= 6.5) {
          while (job.i < job.steps.length && job.steps[job.i].to <= this.hour) {
            job.steps[job.i].entered = true;
            job.steps[job.i].skipped = true;
            job.i++;
          }
          if (job.i >= job.steps.length) job.state = 'done';
        }
      }
    }
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    const jobs = {};
    for (const [id, j] of this.jobs) {
      jobs[id] = { id, trade: j.trade, day: j.day, n: j.n, i: j.i, state: j.state === 'thinking' ? 'working' : j.state, why: j.why, steps: j.steps.map((s) => ({ ...s, learn: s.learn ? { ...s.learn } : undefined })), fail: j.fail, thought: j.thought, carry: j.carry, coin: j.coin, thinks: j.thinks, out: j.out, earned: j.earned || 0, sold: j.sold || null, borrowed: j.borrowed || null, pending: j.pending ? { cause: j.pending.cause, offline: j.pending.offline, words: j.pending.words } : null, done: !!j.done };
    }
    return { v: 1, day: this._day, tick: this._tick ?? null, stock: { ...this.stock }, prices: { ...this.prices }, hist: JSON.parse(JSON.stringify(this.hist)), kettle: { ...this.kettle }, places: JSON.parse(JSON.stringify(this.places)), felled: { ...this.felled }, moot: { coin: this.moot.coin, owes: { ...this.moot.owes } }, jobs, mem: JSON.parse(JSON.stringify(this.mem)), lent: { ...this.lent }, away: { ...this.away }, arrears: { ...this.arrears }, apprentices: { ...this.apprentices }, thoughts: this.thoughts.slice(-20), calls: this.calls, callsByDay: { ...this.callsByDay }, seq: this.seq, events: this.events.slice(-12) };
  }

  // A step 1–7 save has no economy: the market is seeded and today's jobs planned at begin.
  deserialize(d) {
    if (!d || typeof d !== 'object' || !d.stock) return;
    const num = (v, lo, hi, dflt) => (Number.isFinite(v) ? clamp(v, lo, hi) : dflt);
    for (const g of GOOD_IDS) {
      this.stock[g] = num(d.stock?.[g], 0, 9999, this.stock[g]);
      this.prices[g] = num(d.prices?.[g], GOODS[g].base * PRICE_MIN, GOODS[g].base * PRICE_MAX, this.prices[g]);
      const h = d.hist?.[g];
      this.hist[g] = Array.isArray(h) ? h.filter(Number.isFinite).slice(-8) : [this.prices[g]];
      if (!this.hist[g].length) this.hist[g] = [this.prices[g]];
    }
    for (const k of ['food', 'fish', 'wood']) this.kettle[k] = num(d.kettle?.[k], 0, 999, this.kettle[k]);
    for (const id of Object.keys(PLACES)) {
      const p = d.places?.[id];
      if (p) this.places[id] = { n: num(p.n, 0, 999, this.places[id].n), why: typeof p.why === 'string' ? p.why.slice(0, 120) : null, blessed: num(p.blessed, 0, 1e6, 0) };
    }
    this.felled = {};
    for (const [id, day] of Object.entries(d.felled || {})) if (typeof id === 'string' && /^tree@-?\d+,-?\d+$/.test(id) && Number.isFinite(day)) this.felled[id] = day;
    this.moot = { coin: num(d.moot?.coin, 0, 99999, MOOT_START), owes: d.moot?.owes && typeof d.moot.owes === 'object' ? { ...d.moot.owes } : {} };
    this.mem = d.mem && typeof d.mem === 'object' ? JSON.parse(JSON.stringify(d.mem)) : {};
    for (const M of Object.values(this.mem)) {
      if (!M || typeof M !== 'object') continue;
      M.known ||= {};
      M.history = Array.isArray(M.history) ? M.history.slice(-7) : [];
      M.held ||= {};
      M.lastDecide ||= {};
    }
    this.lent = d.lent && typeof d.lent === 'object' ? { ...d.lent } : {};
    this.away = d.away && typeof d.away === 'object' ? { ...d.away } : {};
    this.arrears = d.arrears && typeof d.arrears === 'object' ? { ...d.arrears } : {};
    this.apprentices = d.apprentices && typeof d.apprentices === 'object' ? Object.fromEntries(Object.entries(d.apprentices).filter(([k, v]) => v && !TRADES[k] && SAFE_APPRENTICE[v.with])) : {};
    this.thoughts = Array.isArray(d.thoughts) ? d.thoughts.filter((t) => t && typeof t.id === 'string').slice(-20) : [];
    this.calls = num(d.calls, 0, 1e9, 0);
    this.callsByDay = d.callsByDay && typeof d.callsByDay === 'object' ? { ...d.callsByDay } : {};
    this.seq = num(d.seq, 0, 1e9, 0);
    this.events = Array.isArray(d.events) ? d.events.filter((x) => x && typeof x.text === 'string').slice(-12) : [];
    this._day = Number.isFinite(d.day) ? d.day : null;
    this._tick = Number.isFinite(d.tick) ? d.tick : null;
    this.jobs.clear();
    for (const [id, j] of Object.entries(d.jobs || {})) {
      if (!j || !TRADES[id] || !Array.isArray(j.steps)) continue;
      const job = { id, trade: j.trade || id, day: num(j.day, 0, 1e6, this.today), n: num(j.n, 0, 1e9, ++this.seq), i: num(j.i, 0, 99, 0), state: ['working', 'done', 'stopped', 'off'].includes(j.state) ? j.state : 'working', why: j.why || null, steps: j.steps.filter((s) => s && typeof s.k === 'string').slice(0, 40), fail: j.fail || null, thought: j.thought || null, carry: j.carry && GOODS[j.carry.good] ? j.carry : null, coin: num(j.coin, 0, 9999, 0), thinks: num(j.thinks, 0, 9, 0), out: num(j.out, 0, 5, 1), earned: num(j.earned, 0, 9999, 0), sold: j.sold || null, borrowed: j.borrowed || null, pending: null, done: !!j.done };
      // A call in flight when the game was saved: decided offline on load, as the rules would.
      if (j.pending && typeof j.pending.offline === 'string') {
        job.state = 'thinking';
        job.pending = { cause: j.pending.cause, offline: j.pending.offline, words: j.pending.words || { thought: '', say: '' } };
        this.jobs.set(id, job);
        this.resolve(job, job.pending.offline, 'offline', job.pending.words);
        continue;
      }
      this.jobs.set(id, job);
    }
  }
}

const PERISH = new Set(['food', 'fish', 'ale']); // these do not keep: never held
const OPTIONS_DECISIONS = new Set(['rent', 'failing', 'dear', 'apprentice']);
const RAID_PRIZE = Object.freeze({ varek: 'ember_kettle', bone_warden: 'farmhouse', mother_of_slimes: 'reed_farm', greyjaw: 'town_square' });
const OFF_WORDS = Object.freeze({ resting: 'resting at home (a new baby)', building: 'building today', errand: 'on an errand of their own', sick: 'sick in bed: no work today', hunting: 'away after a great one', possessed: 'not themselves', away: 'away from the village', gone: 'gone' });
function cap(s) {
  s = String(s || '');
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
