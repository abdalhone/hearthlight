// Building (god game, step 9; DESIGN §52.2; the author: "it should be able to expand and build
// stuff"). `god.building`.
//
// A project (a new house, a repair, a burned house rebuilt, a shed, a new field, a statue or the
// stones raised again for the god) runs the step-8 way: a chain of steps the game runs by rules,
// visibly on the map. Someone decides it is needed (a grown child with a partner wanting a roof of
// their own, a house too crowded after a birth, a burned house, a roof falling in, the Moot, a
// follower who loves the god); the land is found (only free land: first inside the vale, then its
// edges and the near wilds; never on or under an existing object, never moving one; the vale keeps
// its tile coordinates); the coin is put together; wood is bought at the market, stone fetched from
// the quarry, thatch bought from the Tolleys; builders are found (the house's own grown folk, and
// neighbours who help for coin or for the bond, or a builder sent for); and the building rises in
// stages on the map: marked ground, the frame, the walls, the roof. Each step can fail for a real
// reason (no land, the land taken, no coin, no wood for sale, the quarry unsafe, no thatch, nobody
// to build, a builder hurt or away, rain, a raid, the Wellstone's count), and then the people
// involved stop and think (offline rules at once; one budgeted Claude call may choose among the
// same options) and the rules carry the choice out. A finished house is moved into; the empty
// Wayhouse is taken first when it fits.
//
//   projects               every project (the last done ones too)
//   propose(kind, o)       a new project (o: { for: hid, by: id, why, loc, newFlame, members })
//   findPlot(w, h)         free land for a footprint, or null
//   capacityOf(locId)      how many a house holds
//   houses                 the houses built in this game: locId -> { plot, beds, name, kind }
//   burn(locId, by)        a house burned (a raid): its household lodges with kin, a rebuild starts
//   cardFor(id) / projectOf(id)   lines for a person's card / the project they work on

import { TILE } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { T } from '../world/tiles.js';
import { makeObject } from '../world/objects.js';
import { Entity } from '../entities/entity.js';
import { Statue } from './statues.js';
import { shortName } from './names.js';
import { bondOf, adjust, kinIds } from './kin.js';
import { askChoice } from './hunts.js';
import { houseTitle } from './households.js';
import { KINDS, STAGE_WORDS, CAUSES, OPTIONS, OPTION_WORDS, PRICES, CALLS_PER_DAY, THINKS_PER_DAY, FLAMES_START, FLAMES_BEAR, WORK_HOURS, STEP_WORDS } from './building_data.js';
import { safe } from './newfolk.js';
import { HOUSEHOLDS } from './households_data.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const r1 = (v) => Math.round(v * 10) / 10;
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

const PLOT_GROUND = new Set([T.GRASS, T.DIRT, T.TALL_GRASS, T.SAND, T.HEATH, T.GRAVEL]);
const EDGE_OK = new Set([T.GRASS, T.DIRT, T.TALL_GRASS, T.SAND, T.HEATH, T.GRAVEL, T.COBBLE, T.FLOWERBED, T.DEAD_GRASS]);
const AVOID_KINDS = new Set(['square', 'lake', 'ruins', 'camp', 'road', 'building', 'home', 'dungeon', 'lane']);
const AVOID_IDS = new Set(['reed_farm', 'stonecut_quarry', 'moonpetal_glade', 'wenna_hives', 'mirror_lake']);
// Where to look, in order: the village grounds inside the vale, the rest of the vale near the
// village, then the near wilds just outside the vale's edge.
// Words that ask the village to build (§59.6; talk.js, servant.js).
export const BUILD_WORDS = /\b(?:(?:build|raise|put up|construct|erect|rebuild)\b(?:\s+(?:me|us|them|him|her))?|(?:make|grow)(?:\s+(?:me|us|them|him|her))?\s+(?:a|an|another|some|more|new|two|three)\b)[^.?!]{0,40}\b(?:house|houses|home|homes|cottage|cottages|hut|huts|shelter|statue|temple|shrine|stones|altar|monument)\b/i;
export const HOUSE_EVERY = 3; // days between the houses the village raises of its own accord
export const HOUSE_MAX = 6; // the houses it raises so
const NOT_BUILDERS = /guard|captain|healer|herbalist|chapel|sister|brother|innkeeper|hunter|reeve/i; // (the watch keeps its watch)
export const SHRINE_FAITH = 50; // fix round 2, item 6: a follower who loves the god may start raising the stones alone
export const TIERS = Object.freeze([
  { name: 'inside the village', x0: 44, y0: 34, x1: 118, y1: 86, max: 45 },
  { name: 'at the edge of the vale', x0: 4, y0: 4, x1: 155, y1: 115, max: 60 },
  { name: 'out in the near wilds', x0: -28, y0: -26, x1: 185, y1: 118, max: 90, wilds: true },
]);

// A building site: what stands there while it is built (the stakes, the frame, the scaffold, a
// statue under the chisel, rows dug in a field). Drawn among the people; never blocks a path.
export class BuildSite extends Entity {
  constructor(game, P) {
    super(game, { id: `god_site_${P.n}`, x: (P.plot.x + P.plot.w / 2) * TILE, y: (P.plot.y + P.plot.h) * TILE - 1, solid: false, radius: 4 });
    this.type = 'site';
    this.P = P;
  }

  get sortY() {
    return this.P.stage === 'frame' || this.P.stage === 'marked' ? this.y : this.y + 2;
  }

  update(dt) {
    this.age += dt;
  }

  hit(x, y) {
    const p = this.P.plot;
    return x >= p.x * TILE - 4 && x <= (p.x + p.w) * TILE + 4 && y >= p.y * TILE - 20 && y <= (p.y + p.h) * TILE + 4;
  }

  draw(ctx, ox, oy) {
    const P = this.P;
    if (P.state === 'done' || P.state === 'abandoned') return;
    const p = P.plot;
    const x0 = Math.round(p.x * TILE - ox);
    const y0 = Math.round(p.y * TILE - oy);
    const w = p.w * TILE;
    const h = p.h * TILE;
    const k = P.kind;
    const st = P.stage;
    const frac = clamp(P.progress / Math.max(0.01, P.need?.work?.[P.si] || 1), 0, 1);
    if (k === 'field') {
      ctx.fillStyle = 'rgba(120,84,48,0.55)';
      const rows = st === 'marked' ? 0 : Math.ceil((st === 'dug' ? frac : 1) * p.h);
      for (let r = 0; r < rows; r++) ctx.fillRect(x0 + 2, y0 + r * TILE + 4, w - 4, 8);
      if (st === 'sown') {
        ctx.fillStyle = '#6aa84f';
        for (let r = 0; r < p.h; r++) for (let c = 0; c < Math.floor(frac * p.w * 3); c++) ctx.fillRect(x0 + 4 + (c % (p.w * 3)) * 5, y0 + r * TILE + 5, 2, 3);
      }
      this.stakes(ctx, x0, y0, w, h);
      return;
    }
    if (k === 'statue') {
      this.stakes(ctx, x0 - 4, y0 + 4, 24, 12);
      if (st !== 'marked') {
        const ht = st === 'carved' ? 8 + Math.round(frac * 12) : 22;
        ctx.fillStyle = '#7d847e';
        ctx.fillRect(x0 + 3, y0 + TILE - ht, 10, ht);
        ctx.fillStyle = '#5f655f';
        ctx.fillRect(x0 + 2, y0 + TILE - 3, 12, 3);
      }
      return;
    }
    // The ground marked (stakes and string) until the walls stand.
    if (st === 'marked' || st === 'cleared' || st === 'frame') {
      ctx.fillStyle = 'rgba(150,110,60,0.38)';
      ctx.fillRect(x0 + 2, y0 + 2, w - 4, h - 4);
      this.stakes(ctx, x0, y0, w, h);
      if (st !== 'frame') {
        // A pile of timber and a heap of stone waiting by the plot.
        ctx.fillStyle = '#8a5a2b';
        for (let i = 0; i < 3; i++) ctx.fillRect(x0 + w + 3, y0 + h - 8 - i * 3, 14, 2);
        ctx.fillStyle = '#8a918a';
        ctx.fillRect(x0 - 12, y0 + h - 8, 8, 6);
        ctx.fillRect(x0 - 10, y0 + h - 11, 5, 4);
        return;
      }
    }
    // The frame, as the house will stand in this view: sill beams round the footprint, posts
    // rising on the front wall line (corners first), the wall plate on top, then braces; with the
    // walls up, a ladder and rafters while the roof goes on.
    const wood = '#8a5a2b';
    const dark = '#5e3b1a';
    const lite = '#b07a3e';
    const posts = Math.max(2, Math.round(p.w / 2));
    const done = st !== 'frame';
    const fr = done ? 1 : frac;
    const front = y0 + h - 2; // the foot of the front wall
    const tall = 26; // a storey, seen from above and in front
    if (!done) {
      // Sills on the ground: the back, the sides, the front.
      ctx.fillStyle = dark;
      ctx.fillRect(x0, y0 + 2, w, 3);
      ctx.fillRect(x0, y0 + 2, 3, h - 4);
      ctx.fillRect(x0 + w - 3, y0 + 2, 3, h - 4);
      ctx.fillRect(x0, front - 3, w, 3);
      // The back wall's posts (short, behind), once the front corners stand.
      if (fr > 0.25) {
        ctx.fillStyle = wood;
        for (let i = 0; i <= posts; i++) ctx.fillRect(x0 + Math.round((i / posts) * (w - 3)), y0 + 2 - 12, 3, 14);
        ctx.fillStyle = lite;
        ctx.fillRect(x0, y0 - 10, w, 2);
      }
    }
    const xs = [];
    for (let i = 0; i <= posts; i++) xs.push(x0 + Math.round((i / posts) * (w - 3)));
    const order = [0, posts, ...xs.map((_, i) => i).filter((i) => i !== 0 && i !== posts)];
    const upto = done ? posts + 1 : Math.max(2, Math.ceil(0.15 + fr * 1.6 * (posts + 1)));
    if (!done) {
      ctx.fillStyle = wood;
      for (const i of order.slice(0, upto)) {
        ctx.fillRect(xs[i], front - tall, 3, tall);
        ctx.fillStyle = lite;
        ctx.fillRect(xs[i], front - tall, 1, tall);
        ctx.fillStyle = wood;
      }
      // The side posts' tops at the back corners, joined to the front by the side plates.
      if (fr > 0.45) {
        ctx.fillStyle = dark;
        ctx.fillRect(x0, front - tall, w, 3); // the front wall plate
        ctx.fillRect(x0, y0 - 10, 3, front - tall - (y0 - 10));
        ctx.fillRect(x0 + w - 3, y0 - 10, 3, front - tall - (y0 - 10));
      }
      if (fr > 0.7) {
        // Braces in the front corners.
        ctx.fillStyle = wood;
        for (let k = 0; k < 9; k++) {
          ctx.fillRect(xs[0] + 3 + k, front - tall + 3 + k, 2, 2);
          ctx.fillRect(xs[posts] - 2 - k, front - tall + 3 + k, 2, 2);
        }
      }
      return;
    }
    // Walls up: a ladder at the front corner; rafters only while the thatch goes on (tester: a
    // row of posts floated over the back wall).
    if (st === 'roof') {
      ctx.fillStyle = wood;
      for (let i = 0; i < posts * 2; i++) {
        const px = x0 + Math.round((i / (posts * 2 - 1)) * (w - 2));
        ctx.fillRect(px, y0 - 14, 2, 10);
      }
    }
    ctx.fillStyle = dark;
    ctx.fillRect(x0 + w - 6, front - 34, 2, 34);
    ctx.fillRect(x0 + w - 1, front - 34, 2, 34);
    for (let yy = front - 32; yy < front; yy += 4) ctx.fillRect(x0 + w - 6, yy, 7, 1);
  }

  stakes(ctx, x0, y0, w, h) {
    ctx.fillStyle = '#d9c9a3';
    ctx.fillRect(x0, y0, w, 1);
    ctx.fillRect(x0, y0 + h - 1, w, 1);
    ctx.fillRect(x0, y0, 1, h);
    ctx.fillRect(x0 + w - 1, y0, 1, h);
    ctx.fillStyle = '#6b4a2a';
    for (const [sx, sy] of [[0, 0], [w - 2, 0], [0, h - 4], [w - 2, h - 4]]) ctx.fillRect(x0 + sx, y0 + sy - 3, 2, 6);
  }
}

export class Building {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.projects = [];
    this.houses = {}; // locId -> { plot, beds, name, kind, n, flame }
    this.burned = {}; // locId -> { day, by, hid }
    this.raised = []; // statues raised by followers: { key, tx, ty, by, day }
    this.wardThin = 0; // flames past what the Wellstone bears (the Moot allowed them)
    this.thatchUsed = {}; // week -> bundles the Tolleys have made
    this.callsByDay = {};
    this.thoughts = [];
    this.seq = 0;
    this.rand = Math.random;
    this._day = null;
    this._t = 0;
    this._hour = null;
    this._listening = false;
    // Tests and the browser check: time sped for one project (the chain still runs by its rules;
    // a stop still thinks; a "wait" is a day gone by).
    this.hooks = {
      propose: (kind, o) => this.propose(kind, o),
      advance: (n, until = null, max = 600) => {
        const P = this.projects.find((Q) => Q.n === n);
        if (!P) return null;
        for (let i = 0; i < max && P.state !== 'done' && P.state !== 'abandoned'; i++) {
          if (until && (P.stage === until || P.stages.indexOf(P.stage) > P.stages.indexOf(until))) break;
          if (P.waitUntil) P.waitUntil = 0;
          P.waitHour = 0;
          if (P.state === 'thinking' && !P.pending) P.state = 'working';
          this.tick(P);
        }
        return P;
      },
    };
  }

  get today() {
    return this.game.clock?.day ?? 1;
  }

  get hour() {
    return this.game.clock?.hour ?? 12;
  }

  get H() {
    return this.god.households;
  }

  get E() {
    return this.god.economy;
  }

  entity(id) {
    return safe(() => this.game.entities?.get?.(id), null);
  }

  alive(e) {
    return !!e && !e.dead && !e.removed && !safe(() => this.game.murder?.isDead?.(e.id), false);
  }

  name(id) {
    const e = this.entity(id);
    return e ? shortName(e) : id === 'lyra' ? 'Lyra' : String(id || 'someone');
  }

  makeObject(desc) {
    return safe(() => makeObject(this.game, desc), null);
  }

  // The family flames on the chapel altar (LORE §5: thirty-eight at the start; the Wellstone
  // bears forty-one): one for each household the village keeps, background ones too.
  flamesNow() {
    // A newcomer lodging at the Kettle counts under the Thornbury flame while they stay (LORE §5:
    // travellers lodging at the inn count there), not as a flame of their own (tester, step 9).
    const live = (this.H?.all?.() || []).filter((h) => !this.H.isEmpty(h) && !(h.founded && h.tenure === 'lodges')).length;
    return FLAMES_START + live - HOUSEHOLDS.length;
  }

  // ---------------------------------------------------------------- houses and room

  capacityOf(locId) {
    if (this.houses[locId]) return this.houses[locId].beds ? this.houses[locId].beds + 2 : 2;
    const b = (this.game.map?.buildings || []).find((x) => x.id === locId);
    const I = b?.interior;
    if (!I) return 5;
    return clamp(Math.round((I.w * I.h) / 2.5) + 1, 3, 8);
  }

  // The beds of a household that moved into a house built in this game.
  bedFor(id) {
    const h = this.H?.of(id);
    if (!h || !this.houses[h.house]) return null;
    return this.game.objects?.get?.(`bed_${h.house}_${id}`) || null;
  }

  // ---------------------------------------------------------------- free land

  tileOk(tx, ty, core) {
    const g = this.game;
    const M = g.map;
    if (!M?.inBounds?.(tx, ty)) return false;
    const t = M.tileAt(tx, ty);
    if (core ? !PLOT_GROUND.has(t) : !EDGE_OK.has(t)) return false;
    if (M.buildingAt?.(tx, ty)) return false;
    const O = g.objects;
    if (O?.tileIndex?.[O._idx(tx, ty)]?.length) return false;
    return true;
  }

  // A footprint is free: its ground is open land, nothing stands on it or around it (one tile all
  // round, two below for the door), no building within two tiles, no great one's ground, no
  // statue, stone, well or altar of the god's, no project's plot, and not in a named place that
  // is not open ground (the square, a field, the lake, a camp, a road).
  isFree(x, y, w, h, { wilds = false, skip = null } = {}) {
    const g = this.game;
    for (let ty = y - 1; ty < y + h + 2; ty++) {
      for (let tx = x - 1; tx < x + w + 1; tx++) {
        const core = tx >= x && tx < x + w && ty >= y && ty < y + h;
        if (!this.tileOk(tx, ty, core)) return false;
      }
    }
    if (!wilds && (x < 0 || y < 0 || x + w > 160 || y + h > 120)) return false;
    const M = g.map;
    for (let ty = y - 2; ty < y + h + 2; ty++) for (let tx = x - 2; tx < x + w + 2; tx++) if (M.buildingAt?.(tx, ty)) return false;
    const px = (x + w / 2) * TILE;
    const py = (y + h / 2) * TILE;
    for (const id of Object.keys(this.god.great?.zones || {})) {
      const z = safe(() => this.god.great?.zoneOf?.(id), null);
      if (z && Math.hypot(px - z.x, py - z.y) < z.r + 4 * TILE) return false;
    }
    const s = this.god.shrine;
    if (s && Math.hypot(px - s.x, py - s.y) < 12 * TILE) return false;
    for (const e of g.entities?.all?.() || []) {
      if (e.type === 'actor' || e.removed) continue;
      if (e.x >= (x - 2) * TILE && e.x <= (x + w + 2) * TILE && e.y >= (y - 2) * TILE && e.y <= (y + h + 3) * TILE) return false;
    }
    for (const P of this.projects) {
      if (P === skip || !P.plot || P.state === 'abandoned' || P.state === 'done') continue;
      const q = P.plot;
      if (x < q.x + q.w + 2 && x + w + 2 > q.x && y < q.y + q.h + 3 && y + h + 3 > q.y) return false;
    }
    for (let ty = y; ty < y + h; ty += Math.max(1, h - 1)) {
      for (let tx = x; tx < x + w; tx += Math.max(1, w - 1)) {
        const loc = safe(() => g.locations?.at?.(tx * TILE + 8, ty * TILE + 8), null);
        if (loc && (AVOID_KINDS.has(loc.kind) || AVOID_IDS.has(loc.id))) return false;
      }
    }
    return true;
  }

  // The nearest free land to the square for a footprint, tier by tier (from `fromTier` on).
  findPlot(w, h, fromTier = 0) {
    const cx = 80;
    const cy = 62;
    for (let t = fromTier; t < TIERS.length; t++) {
      const Z = TIERS[t];
      const cands = [];
      for (let y = Z.y0; y <= Z.y1 - h; y++) {
        for (let x = Z.x0; x <= Z.x1 - w; x++) {
          // The wilds tier is only what lies outside the vale.
          if (Z.wilds && x >= 0 && y >= 0 && x + w <= 160 && y + h <= 120) continue;
          if (t === 1 && x >= TIERS[0].x0 && y >= TIERS[0].y0 && x + w <= TIERS[0].x1 && y + h <= TIERS[0].y1) continue;
          const d = Math.hypot(x + w / 2 - cx, y + h / 2 - cy);
          if (d <= Z.max) cands.push([d, x, y]);
        }
      }
      cands.sort((a, b) => a[0] - b[0]);
      for (const [, x, y] of cands) if (this.isFree(x, y, w, h, { wilds: !!Z.wilds })) return { x, y, w, h, door: x + Math.floor(w / 2), tier: t };
    }
    return null;
  }

  // ---------------------------------------------------------------- projects

  active() {
    return this.projects.filter((P) => P.state !== 'done' && P.state !== 'abandoned');
  }

  projectOf(id) {
    return this.active().find((P) => P.builders.includes(id) || P.by === id) || null;
  }

  projectFor(hid) {
    return this.active().find((P) => P.for === hid) || null;
  }

  propose(kind, o = {}) {
    const K = KINDS[kind];
    if (!K) return null;
    if (o.for && this.active().some((P) => P.for === o.for && P.kind === kind)) return null;
    if (o.loc && this.active().some((P) => P.loc === o.loc)) return null;
    const P = {
      n: ++this.seq,
      kind,
      for: o.for || null, // the household it is for (or null: the Moot's, the followers')
      by: o.by || null, // who decided it
      why: o.why || '',
      loc: o.loc || null, // an existing house (a rebuild, a repair)
      plot: o.plot || null,
      tier: o.tier || 0,
      newFlame: !!o.newFlame, // a new household will be founded under it
      flameName: o.flameName || null,
      members: o.members ? [...o.members] : null, // who moves in (a new household)
      payer: o.payer || (o.for ? 'house' : o.moot ? 'moot' : 'gift'),
      need: { wood: K.wood, stone: K.stone, thatch: K.thatch, coin: K.coin, work: [...K.work] },
      have: { wood: 0, stone: 0, thatch: 0, coin: 0 },
      stages: [...K.stages],
      si: -1,
      stage: 'planned',
      progress: 0,
      step: 'land',
      builders: [],
      helpers: {}, // id -> 'coin' | 'bond'
      state: 'working',
      fail: null,
      thought: null,
      thinks: 0,
      thinkDay: this.today,
      day: this.today,
      history: [],
      slow: 1,
      waitUntil: 0,
    };
    if (kind === 'shrine' || kind === 'rebuild' || kind === 'repair') P.step = 'coin';
    this.projects.push(P);
    if (this.projects.length > 40) {
      const old = this.projects.findIndex((x) => x.state === 'done' || x.state === 'abandoned');
      if (old >= 0) this.projects.splice(old, 1);
    }
    this.note(P, `${o.byText || (P.by ? this.name(P.by) : 'The Moot')} ${P.kind === 'shrine' && !P.by ? 'mean' : 'means'} to build ${this.what(P)}${P.why ? `: ${P.why}` : ''}.`);
    this.game.bus?.emit('god_build', { phase: 'proposed', n: P.n, kind });
    return P;
  }

  what(P) {
    if (P.kind === 'rebuild' || P.kind === 'repair') {
      const h = this.H?.byHouse?.(P.loc)?.[0];
      return P.kind === 'rebuild' ? `${h ? houseTitle(h).replace(/^The /, 'the ') : 'the house'} again` : `the roof of ${h ? houseTitle(h).replace(/^The /, 'the ') : 'the house'}`;
    }
    if (P.kind === 'shed' && P.for) {
      const h = this.H?.get(P.for);
      return h ? `a shed for ${houseTitle(h).replace(/^The /, 'the ')}` : KINDS.shed.name;
    }
    if (P.kind === 'house' && P.for) {
      const h = this.H?.get(P.for);
      return h ? `a new house for ${houseTitle(h).replace(/^The /, 'the ')}` : KINDS.house.name;
    }
    return KINDS[P.kind].name;
  }

  title(P) {
    const w = this.what(P);
    return cap(w);
  }

  note(P, text, kind = 'build') {
    P.history.push({ day: this.today, text });
    if (P.history.length > 12) P.history.shift();
    this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.today, id: P.by, text, kind });
    if (this.god.log.length > 60) this.god.log.shift();
    const h = P.for && this.H?.get(P.for);
    if (h) this.H.moments.push({ day: this.today, t: this.game.clock?.t ?? 0, house: h.id, thread: null, kind: 'build', text, who: P.by, by: 'offline' });
    if (!this.god.living && kind !== 'quiet') safe(() => this.game.ui?.toast?.(text, kind === 'warn' ? 'warn' : 'info', { key: `god_build_${P.n}` }));
  }

  // Who pays: the household's purse, the Moot's chest, or nobody (the followers' gift).
  purse(P) {
    if (P.payer === 'house') {
      const h = this.H?.get(P.for);
      return h ? h.store.coin : 0;
    }
    if (P.payer === 'moot') return this.E?.moot?.coin ?? 0;
    return Infinity;
  }

  pay(P, coin, to = null, why = 'building') {
    if (!(coin > 0)) return true;
    if (P.payer === 'gift') return true;
    if (P.payer === 'moot') {
      if (!this.E?.moot || this.E.moot.coin < coin) return false;
      this.E.moot.coin = r1(this.E.moot.coin - coin);
    } else {
      const h = this.H?.get(P.for);
      if (!h || !this.H.spend(h, coin, why)) return false;
    }
    if (to) this.H.deposit(to, coin, why);
    return true;
  }

  // What the materials still to buy will cost (wood at today's price, thatch from the Tolleys).
  costLeft(P) {
    const wood = Math.max(0, P.need.wood - P.have.wood) * (this.E?.price?.('wood') ?? 1);
    const thatch = Math.max(0, P.need.thatch - P.have.thatch) * PRICES.thatch;
    return r1(Math.max(0, P.need.coin - P.have.coin) + wood + thatch);
  }

  // ---------------------------------------------------------------- the chain, by rules

  working() {
    return this.hour >= WORK_HOURS[0] && this.hour < WORK_HOURS[1];
  }

  rain() {
    const w = this.game.clock?.weather;
    return !!w && (w.type === 'rain' || w.type === 'storm' || w.type === 'snow') && (w.intensity ?? 1) > 0.3;
  }

  raidOn() {
    const R = this.god.raids?.great;
    return !!R && !R.outcome && R.phase !== 'warned';
  }

  tick(P) {
    if (P.state === 'done' || P.state === 'abandoned' || P.state === 'thinking') return;
    if (P.waitUntil && this.today < P.waitUntil) {
      P.state = 'waiting';
      return;
    }
    if (P.state === 'waiting' || P.state === 'stopped') {
      P.state = 'working';
      P.fail = null;
    }
    const step = P.step;
    if (step === 'land') return this.stepLand(P);
    if (step === 'coin') return this.stepCoin(P);
    if (step === 'wood') return this.stepWood(P);
    if (step === 'stone') return this.stepStone(P);
    if (step === 'thatch') return this.stepThatch(P);
    if (step === 'hands') return this.stepHands(P);
    if (step === 'build') return this.stepBuild(P);
    if (step === 'move') return this.finish(P);
    return null;
  }

  next(P, step) {
    P.step = step;
    P.fail = null;
    return true;
  }

  stepLand(P) {
    const K = KINDS[P.kind];
    if (P.newFlame && this.flamesNow() >= FLAMES_BEAR + this.wardThin && !P.flameOk) return this.fail(P, 'flames');
    if (P.kind === 'statue') {
      P.plot ||= this.statueSpot();
      if (!P.plot) return this.fail(P, 'no_land');
      return this.next(P, 'coin');
    }
    if (P.plot) {
      // (Its own plot is not "taken": tester, step 9, it pushed every house out to the wilds.)
      if (!this.isFree(P.plot.x, P.plot.y, P.plot.w, P.plot.h, { wilds: P.plot.tier === 2, skip: P })) {
        P.plot = null;
        return this.fail(P, 'land_taken');
      }
      return this.next(P, 'coin');
    }
    const w = P.small ? Math.max(5, K.w - 2) : K.w;
    const h = P.small ? Math.max(5, K.h - 2) : K.h;
    const plot = P.kind === 'field' ? this.fieldSpot(w, h) : this.findPlot(w, h, P.tier || 0);
    if (!plot && (P.tier || 0) >= 2) {
      P.state = 'abandoned';
      this.note(P, `There is no free land left for ${this.what(P)}, not even out in the wilds. They give it up for now.`, 'warn');
      return false;
    }
    if (!plot) return this.fail(P, 'no_land');
    if (plot.tier > (P.tier || 0) && !P.farther) {
      // Only the edge or the wilds are left: they think about it (or the Moot does).
      P.offerPlot = plot;
      return this.fail(P, 'no_land');
    }
    P.plot = plot;
    this.note(P, `They found land for ${this.what(P)} ${TIERS[plot.tier].name}.`, 'quiet');
    return this.next(P, 'coin');
  }

  stepCoin(P) {
    const need = this.costLeft(P);
    if (this.purse(P) < need * 0.6) return this.fail(P, 'no_coin', `${Math.round(need)} coin needed, ${Math.round(Math.min(this.purse(P), 9999))} in hand`);
    // The builder's due and the plot's stakes are paid now.
    if (P.need.coin > P.have.coin && this.pay(P, P.need.coin - P.have.coin, null, 'building')) P.have.coin = P.need.coin;
    return this.next(P, 'wood');
  }

  stepWood(P) {
    const want = Math.max(0, P.need.wood - P.have.wood);
    if (!want) return this.next(P, 'stone');
    const E = this.E;
    const stock = E?.stock?.wood ?? 99;
    if (stock < Math.min(want, 8) && !P.payDear) return this.fail(P, 'no_wood', `${Math.round(stock)} wood in the shop`);
    const got = this.buyWood(P, want);
    if (got <= 0) return this.fail(P, this.purse(P) < (E?.price?.('wood') ?? 1) ? 'no_coin' : 'no_wood');
    P.have.wood = r1(P.have.wood + got);
    if (P.have.wood < P.need.wood - 0.5) return this.fail(P, 'no_wood', `${Math.round(P.have.wood)} of ${P.need.wood} wood`);
    return this.next(P, 'stone');
  }

  buyWood(P, n) {
    const E = this.E;
    if (!E?.stock) {
      // No market (a bare world): wood at the old fixed price.
      const can = Math.min(n, Math.floor(this.purse(P)));
      return can > 0 && this.pay(P, can) ? can : 0;
    }
    const price = E.price('wood') * (P.payDear ? 1.5 : 1);
    const can = r1(Math.min(n, P.payDear ? n : E.stock.wood, this.purse(P) / price));
    if (!(can > 0)) return 0;
    if (!this.pay(P, r1(can * price), E.shopOf?.('wood') && E.shopOf('wood') !== this.H.get(P.for) ? E.shopOf('wood') : null, 'wood')) return 0;
    E.stock.wood = r1(Math.max(0, E.stock.wood - (P.payDear ? Math.min(can, E.stock.wood) : can)));
    return can;
  }

  quarryUnsafe() {
    // The Mother of Slimes' pools are the quarry: while she lives it is not safe; a raid closes it.
    const mother = safe(() => this.god.great?.where?.('mother_of_slimes'), null);
    const alive = mother ? mother.hp > 0 : !safe(() => this.game.flags?.boss_dead_mother_of_slimes, false) && !safe(() => this.game.bosses?.isDefeated?.('mother_of_slimes'), false);
    return this.raidOn() || (alive && !this.quarrySafe);
  }

  stepStone(P) {
    const want = Math.max(0, P.need.stone - P.have.stone);
    if (!want) return this.next(P, 'thatch');
    if (this.quarryUnsafe() && !P.goAnyway) return this.fail(P, 'no_stone');
    // A day's carting from the quarry by one builder (they walk there: entryFor).
    if (!P.builders.length) {
      this.pickBuilders(P);
      if (!P.builders.length) return this.fail(P, 'no_hands');
    }
    P.carting = (P.carting || 0) + 1 / 9;
    if (P.carting < 1) return null;
    P.carting = 0;
    P.have.stone = P.need.stone;
    if (P.goAnyway && this.rand() < 0.25) {
      const b = this.entity(P.builders[0]);
      if (b) {
        P.hurt = { id: b.id, until: this.today + 2 };
        this.note(P, `${shortName(b)} came back from the quarry pools with a slime-burn on one arm.`, 'warn');
      }
    }
    return this.next(P, 'thatch');
  }

  stepThatch(P) {
    const want = Math.max(0, P.need.thatch - P.have.thatch);
    if (!want) return this.next(P, 'hands');
    const week = Math.floor((this.today - 1) / 7);
    const made = this.thatchUsed[week] || 0;
    const tolley = this.H?.get('tolley');
    const can = tolley && !this.H.isEmpty(tolley) ? Math.max(0, 24 - made) : 0;
    if (can < want && !P.straw) return this.fail(P, 'no_thatch', can ? `the Tolleys have ${can} bundles left this week` : 'the thatcher has none');
    const cost = r1(want * (P.straw ? 1 : PRICES.thatch));
    const to = P.straw ? this.H?.get('reed') : tolley;
    if (this.purse(P) < cost) return this.fail(P, 'no_coin', `${Math.round(cost)} coin for thatch`);
    if (!this.pay(P, cost, to, 'thatch')) return this.fail(P, 'no_coin');
    if (!P.straw) this.thatchUsed[week] = made + want;
    P.have.thatch = P.need.thatch;
    return this.next(P, 'hands');
  }

  // Builders: the house's own grown folk, then neighbours and kin who help for the bond (warm) or
  // for coin (a day's wage), and a builder by trade if the village has one. Never a child.
  canBuild(e) {
    if (!e || !this.alive(e) || isMinor(this.game, e) || e.presence) return false;
    if (this.H?.isSick?.(e.id) || this.god.hunts?.huntOf?.(e) || this.god.living === e) return false;
    if (safe(() => this.god.births?.restingWhy?.(e.id), null)) return false;
    const E = this.E;
    if (E?.away?.[e.id] && E.away[e.id].until >= this.today) return false;
    if (this.active().some((Q) => Q.builders.includes(e.id))) return false;
    if (e.hp != null && e.maxHp && e.hp < e.maxHp * 0.5) return false;
    return true;
  }

  stillAble(P, id) {
    const e = this.entity(id);
    if (!e || !this.alive(e) || this.H?.isSick?.(id) || this.god.hunts?.huntOf?.(e)) return false;
    if (P.hurt?.id === id && P.hurt.until >= this.today) return false;
    if (e.hp != null && e.maxHp && e.hp < e.maxHp * 0.5) return false;
    if (safe(() => this.god.births?.restingWhy?.(id), null)) return false;
    const away = this.E?.away?.[id];
    return !(away && away.until >= this.today);
  }

  pickBuilders(P, { neighbours = false } = {}) {
    const want = P.kind === 'house' || P.kind === 'rebuild' ? 3 : 2;
    const own = P.for ? this.H.grown(P.for) : [];
    const keep = P.builders.filter((id) => this.stillAble(P, id));
    P.builders = keep;
    const add = (e, how) => {
      if (P.builders.length >= want || P.builders.includes(e.id) || !this.canBuild(e)) return;
      P.builders.push(e.id);
      if (how) P.helpers[e.id] = how;
    };
    // A builder by trade first (one sent for), then the house's own.
    for (const e of safe(() => this.god.people(), []) || []) if (e.profile?.role === 'builder') add(e, P.for && !this.H.of(e.id)?.members.includes(P.for) ? 'coin' : null);
    for (const e of own) add(e, null);
    if (P.payer === 'gift') {
      // The followers who love the god raise its statue and stones.
      const fol = (this.god.faith?.followers?.() || []).map((id) => this.entity(id)).filter((e) => e && (this.god.faith.peek(e.id)?.faith || 0) >= 50);
      for (const e of fol) add(e, 'faith');
    }
    if (P.builders.length < want && (neighbours || P.payer === 'moot' || !P.builders.length)) {
      const head = P.for ? this.H.get(P.for)?.head : null;
      const cands = (safe(() => this.god.people(), []) || []).filter((e) => this.canBuild(e) && !P.builders.includes(e.id) && (P.for && P.payer !== 'moot' ? true : !NOT_BUILDERS.test(e.profile?.role || '') && e.id !== 'lyra'));
      const score = (e) => (head ? (bondOf(this.god, e.id, head)?.warmth || 0) + (kinIds(this.god, head).has(e.id) ? 40 : 0) + (this.H.neighbours(e.id, head) ? 15 : 0) : 20);
      cands.sort((a, b) => score(b) - score(a));
      for (const e of cands) {
        if (P.builders.length >= want) break;
        const warm = head ? bondOf(this.god, e.id, head)?.warmth || 0 : 0;
        if (warm >= 45) add(e, 'bond');
        else if (this.purse(P) >= PRICES.wage * 3 || P.payer === 'moot') add(e, 'coin');
      }
    }
    return P.builders;
  }

  stepHands(P) {
    this.pickBuilders(P);
    if (!P.builders.length) return this.fail(P, 'no_hands');
    // Into the build: the first stage begins.
    if (P.si < 0) this.toStage(P, 0);
    return this.next(P, 'build');
  }

  stepBuild(P) {
    if (this.raidOn()) return this.fail(P, 'raid');
    const outdoor = P.stage !== 'roof' || P.kind !== 'rebuild';
    if (outdoor && this.rain() && !P.workWet) return this.fail(P, 'rain');
    // Builders still here and able (a builder hurt or away stops the work, and they think).
    const lost = P.builders.filter((id) => !this.stillAble(P, id));
    if (lost.length) {
      P.builders = P.builders.filter((id) => !lost.includes(id));
      return this.fail(P, 'builder_hurt', `${lost.map((id) => this.name(id)).join(' and ')} cannot work`);
    }
    if (!P.builders.length) this.pickBuilders(P);
    if (!P.builders.length) return this.fail(P, 'no_hands');
    // An hour's work: each builder a ninth of a day (a gift of strength makes it half again).
    let rate = 0;
    for (const id of P.builders) {
      const e = this.entity(id);
      if (!e) continue;
      const strong = (this.god.giftsOf?.(e) || []).find((g) => g.power === 'strength');
      rate += (1 / 9) * (strong ? 1 + 0.5 * (strong.share / 100) * 2 : 1);
    }
    rate *= P.slow || 1;
    if (P.workWet && this.rain()) rate *= 0.5;
    P.progress = r1((P.progress + rate) * 100) / 100;
    this.payHelpers(P);
    if (P.progress >= P.need.work[P.si]) {
      if (P.si + 1 >= P.stages.length) return this.next(P, 'move');
      this.toStage(P, P.si + 1);
    }
    this.drawStage(P);
    return true;
  }

  payHelpers(P) {
    const day = this.today;
    if (P.paidDay === day) return;
    P.paidDay = day;
    for (const [id, how] of Object.entries(P.helpers)) {
      if (!P.builders.includes(id)) continue;
      const to = this.H?.of(id);
      if (how === 'coin' && to) this.pay(P, PRICES.wage, to, 'a day building');
      else if (how === 'bond' && P.for) {
        const head = this.H.get(P.for)?.head;
        if (head) adjust(this.god, head, id, { warmth: 3, trust: 3 }, 'helped raise the house');
      }
    }
  }

  toStage(P, i) {
    P.si = i;
    P.stage = P.stages[i];
    P.progress = 0;
    if (i > 0 || P.kind === 'statue' || P.kind === 'field') this.note(P, `${this.title(P)}: ${STAGE_WORDS[P.stage]}.`, 'quiet');
    this.game.bus?.emit('god_build', { phase: 'stage', n: P.n, stage: P.stage });
    this.drawStage(P);
  }

  // ---------------------------------------------------------------- on the map

  drawStage(P) {
    const g = this.game;
    if (P.plot && (P.kind === 'house' || P.kind === 'shed' || P.kind === 'field' || P.kind === 'statue')) {
      if (!g.entities?.get?.(`god_site_${P.n}`) && P.state !== 'done') safe(() => g.entities.add(new BuildSite(g, P)));
    }
    if ((P.kind === 'house' || P.kind === 'shed') && P.plot && (P.stage === 'walls' || P.stage === 'roof')) {
      this.stamp(P);
      const b = (g.map?.buildings || []).find((x) => x.id === P.locId);
      if (b) {
        b.unroofed = P.stage === 'walls';
        b.roofPart = P.stage === 'roof' ? clamp(P.progress / Math.max(0.01, P.need.work[P.si]), 0.08, 1) : null;
      }
    }
    if (P.kind === 'field' && P.plot && P.stage !== 'marked') this.digField(P);
  }

  // Walls, floor, a door, windows and the place's name: a real house on free land.
  stamp(P) {
    const g = this.game;
    const M = g.map;
    const p = P.plot;
    if (!M || !p) return null;
    P.locId ||= `built_${P.n}`;
    const id = P.locId;
    let b = (M.buildings || []).find((x) => x.id === id);
    if (b) return b;
    // Anyone standing on the footprint steps out in front of the door first.
    const out = { x: p.door * TILE + TILE / 2, y: (p.y + p.h + 1) * TILE + 2 };
    for (const e of g.entities?.all?.() || []) {
      if (e.type !== 'actor' || e.removed) continue;
      const tx = Math.floor(e.x / TILE);
      const ty = Math.floor(e.y / TILE);
      if (tx >= p.x && tx < p.x + p.w && ty >= p.y && ty < p.y + p.h) {
        e.x = out.x;
        e.y = out.y;
      }
    }
    for (let y = p.y; y < p.y + p.h; y++) {
      for (let x = p.x; x < p.x + p.w; x++) {
        const edge = y === p.y || x === p.x || x === p.x + p.w - 1 || y >= p.y + p.h - 2;
        M.set(x, y, edge ? T.WALL : T.FLOOR);
        if (M.setDeco) M.setDeco(x, y, 0);
      }
    }
    M.set(p.door, p.y + p.h - 1, T.FLOOR);
    M.set(p.door, p.y + p.h - 2, T.FLOOR);
    const name = this.houseName(P);
    b = M.addBuilding({
      id,
      name,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      doorTiles: [{ tx: p.door, ty: p.y + p.h - 1 }],
      material: P.kind === 'shed' ? 'log' : p.tier === 2 ? 'log' : 'timber',
      roof: { style: 'thatch', lift: 1, chimneys: P.kind === 'shed' ? [] : [p.x + p.w - 2] },
      rug: 'red',
      smoky: P.kind !== 'shed',
      interior: { x: p.x + 1, y: p.y + 1, w: p.w - 2, h: p.h - 3 },
    });
    b.built = P.n;
    const O = g.objects;
    if (O?.add && !O.get?.(`door_${id}`)) {
      const d = this.makeObject({ objType: 'door', id: `door_${id}`, tx: p.door, ty: p.y + p.h - 1, building: id, name: `${name} door` });
      if (d) O.add(d);
    }
    for (const off of [-2, 2]) {
      const c = p.door + off;
      if (c <= p.x || c >= p.x + p.w - 1 || P.kind === 'shed') continue;
      if (O?.add && !O.tileIndex?.[O._idx(c, p.y + p.h - 1)]?.length) {
        const w = this.makeObject({ objType: 'window', id: `window_${id}_${off}`, tx: c, ty: p.y + p.h - 1, variant: 'flowers', name: 'Window' });
        if (w) O.add(w);
      }
    }
    const L = g.locations;
    if (L?.add && !L.get(id)) {
      L.add({ id, name, kind: 'home', indoor: true, parent: 'hearthvale', bounds: { x: p.x, y: p.y, w: p.w, h: p.h }, center: { x: (p.x + p.w / 2) * TILE, y: (p.y + p.h - 3) * TILE + 4 }, description: `${name}, built in the god's time.` });
    }
    this.houses[id] = { plot: { ...p }, beds: KINDS[P.kind].beds || 0, name, kind: P.kind, n: P.n, for: P.for };
    return b;
  }

  houseName(P) {
    if (P.kind === 'shed') {
      const h = P.for && this.H?.get(P.for);
      return h ? `${houseTitle(h).replace(/ house$/, '')} shed`.replace(/^The /, 'The ') : 'A new shed';
    }
    const h = P.for && this.H?.get(P.for);
    const fl = P.flameName || (h && !/^the /i.test(h.flame) ? h.flame : null);
    return fl ? `The new ${fl} house` : 'A new house';
  }

  digField(P) {
    const M = this.game.map;
    const p = P.plot;
    if (!M || !p) return;
    const rows = P.stage === 'dug' ? Math.ceil(clamp(P.progress / P.need.work[P.si], 0, 1) * p.h) : p.h;
    for (let y = p.y; y < p.y + rows; y++) for (let x = p.x; x < p.x + p.w; x++) if (M.tileAt(x, y) !== T.FARMLAND) M.set(x, y, T.FARMLAND);
  }

  statueSpot() {
    // By the green or the chapel, near the old statues: one free tile with room around it.
    for (const [cx, cy] of [[76, 64], [92, 56], [70, 66], [86, 50]]) {
      for (let r = 0; r < 8; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const x = cx + dx;
            const y = cy + dy;
            let ok = true;
            for (let yy = y - 1; yy <= y + 1 && ok; yy++) for (let xx = x - 1; xx <= x + 1 && ok; xx++) if (!this.tileOk(xx, yy, false) || this.game.map?.buildingAt?.(xx, yy)) ok = false;
            if (!ok) continue;
            if ((this.game.entities?.all?.() || []).some((e) => e.type !== 'actor' && !e.removed && Math.abs(e.x - (x * TILE + 8)) < 40 && Math.abs(e.y - (y * TILE + 8)) < 40)) continue;
            return { x, y, w: 1, h: 1, door: x, tier: 0 };
          }
        }
      }
    }
    return null;
  }

  fieldSpot(w, h) {
    // A new field by Reed Farm first, else anywhere free near the village.
    const near = this.findPlotNear(w, h, 34, 56, 22);
    return near || this.findPlot(w, h, 0);
  }

  findPlotNear(w, h, cx, cy, R) {
    const c = [];
    for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) c.push([Math.hypot(x - cx, y - cy), x, y]);
    c.sort((a, b) => a[0] - b[0]);
    for (const [, x, y] of c) if (this.isFree(x, y, w, h)) return { x, y, w, h, door: x, tier: 0 };
    return null;
  }

  // ---------------------------------------------------------------- done

  finish(P) {
    const g = this.game;
    P.state = 'done';
    P.stage = 'done';
    P.doneDay = this.today;
    const site = g.entities?.get?.(`god_site_${P.n}`);
    if (site) site.removed = true;
    if (P.kind === 'house' || P.kind === 'shed') {
      this.stamp(P);
      const b = (g.map?.buildings || []).find((x) => x.id === P.locId);
      if (b) {
        b.unroofed = false;
        b.roofPart = null;
      }
      if (P.kind === 'house') this.moveIn(P);
      else this.note(P, `${this.title(P)} is finished.`);
      if (P.kind === 'shed') {
        const h = this.H.get(P.for);
        if (h) h.store.things = [...new Set([...h.store.things, 'a woodshed'])].slice(0, 8);
      }
    } else if (P.kind === 'rebuild') {
      safe(() => g.occupation?.mend?.(P.loc));
      const rec = this.burned[P.loc];
      delete this.burned[P.loc];
      const hs = (rec?.hids || [rec?.hid]).map((id) => this.H?.get(id)).filter(Boolean);
      const h = hs[0] || this.H?.byHouse?.(P.loc)?.[0];
      for (const x of hs.length ? hs : h ? [h] : []) {
        for (const m of x.members) if (x.sleeps[m] && x.sleeps[m] === (rec?.lodge?.[m] ?? null)) delete x.sleeps[m];
        x.store.repair = 100;
      }
      this.note(P, `${h ? houseTitle(h) : 'The house'} stands again, new rafters and new thatch, and the family is home.`);
    } else if (P.kind === 'repair') {
      const h = this.H?.byHouse?.(P.loc)?.[0];
      if (h) h.store.repair = Math.max(h.store.repair, 90);
      this.note(P, `The roof of ${h ? houseTitle(h).replace(/^The /, 'the ') : 'the house'} is mended.`);
    } else if (P.kind === 'field') {
      this.digField(P);
      const E = this.E;
      if (E?.places?.reed_field) E.fieldBonus = (E.fieldBonus || 0) + 6; // a new field's harvest each morning
      this.houses[`field_${P.n}`] = { plot: { ...P.plot }, kind: 'field', n: P.n, for: P.for };
      this.note(P, `A new field is dug and sown${P.for ? ` for ${houseTitle(this.H.get(P.for)).replace(/^The /, 'the ')}` : ''}.`);
    } else if (P.kind === 'statue') {
      this.raiseStatue(P);
    } else if (P.kind === 'shrine') {
      this.raiseShrine(P);
    }
    this.game.bus?.emit('god_build', { phase: 'done', n: P.n, kind: P.kind, loc: P.locId || P.loc || null });
    return true;
  }

  // A household moves into a finished house (or a new household is founded there).
  moveIn(P) {
    const H = this.H;
    let h = P.for ? H.get(P.for) : null;
    const loc = P.locId;
    if (P.newFlame && P.members?.length) {
      h = H.found({ members: P.members.filter((id) => this.alive(this.entity(id))), house: loc, flame: P.flameName, note: 'A new flame, lit from the Kettle’s fire.' });
      if (h) {
        P.for = h.id;
      }
    } else if (h) H.move(h, loc);
    if (!h) {
      this.note(P, `${this.title(P)} is finished, and stands empty for now.`);
      return;
    }
    this.placeBeds(loc, h);
    this.note(P, `${houseTitle(h)} moved into ${(this.houses[loc]?.name || 'their new house').replace(/^The /, 'the ').replace(/^A /, 'a ')}.`);
    for (const id of P.builders) {
      if (P.helpers[id] === 'bond' && h.head) adjust(this.god, h.head, id, { warmth: 5, trust: 5 }, 'helped raise our roof');
    }
  }

  placeBeds(loc, h) {
    const O = this.game.objects;
    const b = (this.game.map?.buildings || []).find((x) => x.id === loc);
    if (!O?.add || !b?.interior) return 0;
    const I = b.interior;
    let n = 0;
    const who = h.members.filter((id) => !safe(() => this.god.births?.people?.[id], null) || (this.god.births.ageOf(this.entity(id)) ?? 0) >= 2);
    for (const id of who) {
      if (O.get?.(`bed_${loc}_${id}`)) {
        n++;
        continue;
      }
      let placed = false;
      for (let x = I.x; x < I.x + I.w && !placed; x++) {
        for (let y = I.y; y < I.y + I.h - 1 && !placed; y++) {
          if ((b.doorTiles || []).some((d) => d.tx === x)) continue;
          const free = (tx, ty) => this.game.map.tileAt(tx, ty) === T.FLOOR && !O.tileIndex?.[O._idx(tx, ty)]?.length;
          if (!free(x, y) || !free(x, y + 1)) continue;
          const bed = this.makeObject({ objType: 'bed', id: `bed_${loc}_${id}`, footprint: { x, y, w: 1, h: 2 }, owner: id, name: `${this.name(id)}’s bed` });
          if (bed) {
            O.add(bed);
            placed = true;
            n++;
          }
        }
      }
    }
    return n;
  }

  raiseStatue(P) {
    const g = this.game;
    const key = `raised_${P.n}`;
    const p = P.plot;
    const by = P.by && this.entity(P.by);
    const spot = { key, name: `A new statue${by ? `, raised by ${shortName(by)}` : ''}`, text: `New stone, sharp at the edges: a figure with its hands held out, raised for the old power in the stones${by ? ` by ${shortName(by)} and the faithful` : ''}.` };
    if (!g.entities?.get?.(`god_statue_${key}`)) {
      const s = new Statue(g, spot, { tx: p.x, ty: p.y });
      g.entities.add(s);
      (this.god.statues ||= []).push(s);
    }
    if (!this.raised.some((r) => r.key === key)) this.raised.push({ key, tx: p.x, ty: p.y, by: P.by, day: this.today, name: spot.name, text: spot.text });
    for (const id of P.builders) {
      const e = this.entity(id);
      if (e && this.god.faith?.can?.(e)) safe(() => this.god.faith.add(e, 5, 'statue'));
    }
    safe(() => this.god.levels?.gain?.(12, 'statue', { might: 6 }));
    this.note(P, `The faithful raised a new statue for you${by ? `, ${shortName(by)} at their head` : ''}. It is your hands now, as the old ones are.`);
  }

  // Fix round 2, item 6: the god asks a follower to raise its stones (a dream, or "Raise my stones" on
  // their card). A follower (any faith) agrees unless the fear in them is greater; one already at it
  // keeps at it. -> { ok, reason, project }
  askShrine(e, how = 'card') {
    const G = this.god;
    if (!G.shrineless) return { ok: false, reason: 'standing' };
    if (!e || !this.alive(e) || isMinor(this.game, e)) return { ok: false, reason: 'cannot' };
    const f = G.faith?.peek?.(e.id);
    if (!f || f.stance !== 'follower') return { ok: false, reason: 'not_follower' };
    const now = this.active().find((P) => P.kind === 'shrine');
    if (now) {
      if (!now.builders.includes(e.id) && now.by !== e.id) now.builders.push(e.id);
      return { ok: true, reason: 'joined', project: now };
    }
    if ((f.fear || 0) > f.faith) return { ok: false, reason: 'afraid' };
    const P = this.propose('shrine', { by: e.id, why: how === 'dream' ? 'the stones asked it of them in a dream' : 'the stones asked it of them' });
    if (P) safe(() => this.god.thoughts.set(e.id, { id: e.id, feeling: 'awe', thought: 'It asked me to raise its stones. I will, if I have to carry every one of them myself.', say: 'I will raise the stones.', by: 'offline', kind: 'build', t: this.game.clock?.t ?? 0 }));
    return P ? { ok: true, project: P } : { ok: false, reason: 'cannot' };
  }

  // The stones raised again: the god has its shrine back to speak at (DESIGN §47.4, §52.4).
  raiseShrine(P) {
    const G = this.god;
    if (G.shrine) {
      G.shrine.broken = false;
      G.shrine.burnT = 0;
    }
    G._shrineBroken = false;
    G.shrineless = false;
    G.seat = null;
    safe(() => G.uprising?.setSeat?.(null, ''));
    safe(() => G.recountPool());
    for (const id of P.builders) {
      const e = this.entity(id);
      if (e && G.faith?.can?.(e)) safe(() => G.faith.add(e, 8, 'shrine'));
    }
    this.note(P, 'Your followers raised the old stones again and kindled them. You have your shrine back: the stones to speak at, and your full reach.');
    this.game.bus?.emit('god_shrine_raised', { by: P.by });
  }

  // ---------------------------------------------------------------- failure and the mind

  fail(P, cause, detail = '') {
    P.state = 'stopped';
    const text = `${CAUSES[cause]}${detail ? ` (${detail})` : ''}`;
    P.fail = { cause, text, day: this.today, hour: this.hour };
    if (P.thinkDay !== this.today) {
      P.thinkDay = this.today;
      P.thinks = 0;
    }
    if (P.thinks >= THINKS_PER_DAY) {
      // Enough thinking for one day: they stop and try again tomorrow.
      P.waitUntil = this.today + 1;
      P.state = 'waiting';
      return false;
    }
    P.thinks++;
    this.think(P, cause);
    return false;
  }

  thinker(P) {
    const h = P.for && this.H?.get(P.for);
    const ids = [P.by, h?.head, ...(P.builders || [])].filter(Boolean);
    for (const id of ids) {
      const e = this.entity(id);
      if (e && this.alive(e) && !isMinor(this.game, e)) return e;
    }
    return this.entity('alder') || null;
  }

  possible(P, cause) {
    const out = [];
    for (const o of OPTIONS[cause] || ['wait']) {
      if (o === 'build_farther' && !this.findPlot(KINDS[P.kind].w || 5, KINDS[P.kind].h || 5, Math.min(2, (P.tier || 0) + 1))) continue;
      if (o === 'borrow_kin' && !this.lender(P)) continue;
      if (o === 'build_smaller' && (P.kind !== 'house' || P.small)) continue;
      if (o === 'ask_god' && (this.god.shrineless || !this.thinker(P) || this.god.faith?.peek?.(this.thinker(P).id)?.stance !== 'follower')) continue;
      if (o === 'fetch_wood' && !(this.E?.places?.near_coppice?.n >= 3)) continue;
      if (o === 'pay_dear' && this.purse(P) < Math.max(0, P.need.wood - P.have.wood) * (this.E?.price?.('wood') ?? 1) * 1.5) continue;
      if (o === 'straw_from_farm' && !this.H?.get('reed')) continue;
      if (o === 'send_for_builder' && (this.builderSent || (safe(() => this.god.people(), []) || []).some((e) => e.profile?.role === 'builder'))) continue;
      if (o === 'work_alone' && !this.pickBuildersDry(P)) continue;
      if (o === 'share_roof' && !P.newFlame) continue;
      if (o === 'leave_vale' && (!P.newFlame || !(P.members || []).every((id) => this.entity(id)?.profile?.made))) continue; // only people the game made leave the vale
      if (o === 'ask_moot' && P.payer === 'moot' && cause !== 'no_land' && cause !== 'land_taken' && cause !== 'flames') continue;
      if (o === 'ask_moot' && cause === 'no_coin' && (this.E?.moot?.coin ?? 0) < this.costLeft(P) * 0.5) continue;
      out.push(o);
    }
    return out.length ? out : ['wait'];
  }

  pickBuildersDry(P) {
    return (P.for ? this.H.grown(P.for) : []).some((e) => this.canBuild(e) || P.builders.includes(e.id));
  }

  lender(P) {
    const h = P.for && this.H?.get(P.for);
    if (!h?.head) return null;
    const need = this.costLeft(P) - this.purse(P);
    for (const k of kinIds(this.god, h.head)) {
      const kh = this.H.of(k);
      if (kh && kh !== h && kh.store.coin >= need + 15 && (bondOf(this.god, k, h.head)?.warmth || 0) >= 30) return { id: k, h: kh, n: Math.ceil(need) };
    }
    const g = this.H.get('hale');
    if (g && g.store.coin >= need + 30 && h.head !== 'garrick') return { id: 'garrick', h: g, n: Math.ceil(need) };
    return null;
  }

  offlineChoice(P, cause, opts) {
    const has = (o) => opts.includes(o);
    const thinker = this.thinker(P);
    const devout = thinker && this.god.faith?.peek?.(thinker.id)?.stance === 'follower' && (this.god.faith.peek(thinker.id).faith || 0) >= 60;
    switch (cause) {
      case 'no_land':
        if (has('build_farther') && (P.offerPlot || P.kind !== 'house' || P.newFlame)) return 'build_farther';
        if (has('ask_moot')) return 'ask_moot';
        return has('share_roof') ? 'share_roof' : 'wait';
      case 'land_taken':
        return has('build_farther') ? 'build_farther' : 'wait';
      case 'no_coin':
        if (has('borrow_kin') && P.kind !== 'shed') return 'borrow_kin';
        if (has('ask_moot') && (P.kind === 'rebuild' || P.kind === 'repair')) return 'ask_moot';
        if (has('build_smaller')) return 'build_smaller';
        if (has('ask_god') && devout) return 'ask_god';
        return 'wait';
      case 'no_wood':
        if (has('fetch_wood')) return 'fetch_wood';
        return has('pay_dear') && this.purse(P) > 40 ? 'pay_dear' : 'wait';
      case 'no_stone':
        return has('timber_instead') && P.kind !== 'statue' && P.kind !== 'shrine' ? 'timber_instead' : has('go_anyway') && (P.kind === 'shrine' || P.kind === 'statue') ? 'go_anyway' : 'wait';
      case 'no_thatch':
        return has('straw_from_farm') ? 'straw_from_farm' : 'wait';
      case 'no_hands':
      case 'builder_hurt':
        if (has('ask_neighbours')) return 'ask_neighbours';
        if (has('send_for_builder')) return 'send_for_builder';
        return has('work_alone') ? 'work_alone' : 'wait';
      case 'rain':
        return P.kind === 'rebuild' && has('work_anyway') ? 'work_anyway' : 'wait';
      case 'raid':
        return 'wait';
      case 'flames':
        if (has('ask_moot')) return 'ask_moot';
        return has('share_roof') ? 'share_roof' : 'leave_vale';
      default:
        return 'wait';
    }
  }

  callsToday() {
    return this.callsByDay[this.today] || 0;
  }

  think(P, cause) {
    const opts = this.possible(P, cause);
    const offline = this.offlineChoice(P, cause, opts);
    const e = this.thinker(P);
    P.state = 'thinking';
    const words = { thought: this.thoughtWords(P, cause, offline), say: '' };
    const prov = safe(() => this.game.brain?.providers?.current?.(), null);
    const budget = safe(() => this.god.minds?.budgetLeft?.(), 0) > 0;
    if (e && prov && budget && opts.length > 1 && this.callsToday() < CALLS_PER_DAY && !this._inFlight) {
      this.callsByDay[this.today] = this.callsToday() + 1;
      this._inFlight = (this._inFlight || 0) + 1;
      P.pending = { cause, offline, words };
      const task = `You are building ${this.what(P)} in Hearthvale. The step "${STEP_WORDS[P.step]}" has stopped: ${P.fail?.text || CAUSES[cause]}. Choose what to do next: ${opts.map((o) => `"${o}" (${OPTION_WORDS[o]})`).join(', ')}.`;
      askChoice(this.god, e, { task, choices: opts, tier: 'quick' }).then((r) => { // an everyday choice at work
        this._inFlight = Math.max(0, (this._inFlight || 1) - 1);
        if (!P.pending) return;
        const pend = P.pending;
        P.pending = null;
        if (r && opts.includes(r.choice)) this.resolve(P, r.choice, 'claude', { thought: r.thought, say: r.say }, e);
        else this.resolve(P, pend.offline, 'offline', pend.words, e);
      });
      return;
    }
    this.resolve(P, offline, 'offline', words, e);
  }

  thoughtWords(P, cause, choice) {
    const W = {
      no_land: 'There is no room left near the square. Farther out, then, or the Moot must find us a plot.',
      land_taken: 'Someone has put something on the ground we marked. We will have to look again.',
      no_coin: 'Not enough coin for it all. Someone may lend, or we must wait and save.',
      no_wood: 'Garrick has no wood worth the name. The coppice is still standing.',
      no_stone: 'Nobody goes into those quarry pools while the big one lives.',
      no_thatch: 'The Tolleys are out of bundles. The Reeds have straw.',
      no_hands: 'Nobody is free to build. The neighbours might help.',
      builder_hurt: 'We are short a pair of hands. Ask the neighbours.',
      rain: 'Nobody raises a frame in this.',
      raid: 'Not with raiders in the lanes.',
      flames: 'The stone can bear only so many flames. The Moot must say.',
    };
    return `${W[cause] || 'It has stopped.'} → ${OPTION_WORDS[choice]}.`;
  }

  resolve(P, choice, by, words, e) {
    P.thought = { choice, by, text: words?.thought || '', say: words?.say || '', day: this.today, cause: P.fail?.cause || null };
    this.thoughts.push({ n: P.n, id: e?.id || null, text: P.thought.text, choice: OPTION_WORDS[choice], by, day: this.today });
    if (this.thoughts.length > 20) this.thoughts.shift();
    if (e) {
      this.god.thoughts?.set(e.id, { id: e.id, feeling: 'worry', thought: P.thought.text, say: P.thought.say, by, kind: 'build', about: String(P.n), t: this.game.clock?.t ?? 0, why: by === 'offline' ? 'not_asked' : undefined });
      if (P.thought.say && e.state !== 'sleep') safe(() => (typeof e.say === 'function' ? e.say(P.thought.say) : null));
    }
    if (P.state === 'thinking') P.state = 'working';
    this.apply(P, choice);
    this.game.bus?.emit('god_build', { phase: 'thought', n: P.n, choice, by });
  }

  apply(P, choice) {
    const cause = P.fail?.cause;
    switch (choice) {
      case 'build_farther': {
        P.tier = Math.min(2, (P.tier || 0) + 1);
        P.farther = true;
        if (P.offerPlot && P.offerPlot.tier <= P.tier) P.plot = P.offerPlot;
        P.offerPlot = null;
        P.step = 'land';
        break;
      }
      case 'share_roof':
        this.note(P, `${P.members?.length ? P.members.map((m) => this.name(m)).join(' and ') : 'They'} will share a roof with kin for now.`);
        P.state = 'abandoned';
        break;
      case 'leave_vale':
        safe(() => this.god.growth?.leave?.(P.members || [], 'no flame of their own to be had in Hearthvale'));
        P.state = 'abandoned';
        break;
      case 'ask_moot':
        this.askMoot(P, cause);
        break;
      case 'borrow_kin': {
        const L = this.lender(P);
        if (L && P.for) {
          const h = this.H.get(P.for);
          if (this.H.spend(L.h, L.n, 'a loan')) {
            this.H.deposit(h, L.n, 'a loan');
            this.H.threads.list.push({ id: `debt_build_${P.n}_${L.id}`, house: h.id, kind: 'debt', a: h.head, b: L.id, about: 'coin lent for the building', heat: 30, owed: L.n, overdue: 0, flared: false, stage: 'owed', last: null });
            this.note(P, `${this.name(L.id)} lent ${L.n} coin toward ${this.what(P)}.`, 'quiet');
          }
        }
        break;
      }
      case 'build_smaller':
        P.small = true;
        P.need.wood = Math.round(P.need.wood * 0.65);
        P.need.stone = Math.round(P.need.stone * 0.5);
        P.need.thatch = Math.round(P.need.thatch * 0.7);
        P.need.work = P.need.work.map((w) => r1(w * 0.75));
        if (P.plot && P.stage === 'planned') P.plot = null;
        if (P.step !== 'build') P.step = P.plot ? 'coin' : 'land';
        break;
      case 'ask_god': {
        const e = this.thinker(P);
        if (e) safe(() => this.H.toTheStones(e, 'want'));
        P.waitUntil = this.today + 1;
        break;
      }
      case 'fetch_wood': {
        const pl = this.E?.places?.near_coppice;
        const n = Math.min(Math.max(0, P.need.wood - P.have.wood), (pl?.n || 0) * 3.5);
        if (pl) pl.n = Math.max(0, r1(pl.n - n / 3.5));
        P.have.wood = r1(P.have.wood + n);
        P.fetching = this.today;
        this.note(P, `${this.name(P.builders[0] || this.thinker(P)?.id)} took an axe to the coppice for the wood.`, 'quiet');
        break;
      }
      case 'pay_dear':
        P.payDear = true;
        break;
      case 'go_anyway':
        P.goAnyway = true;
        break;
      case 'timber_instead':
        P.need.wood = r1(P.need.wood + P.need.stone * 0.8);
        P.need.stone = 0;
        if (P.step === 'stone') P.step = 'wood';
        break;
      case 'straw_from_farm':
        P.straw = true;
        break;
      case 'ask_neighbours':
        this.pickBuilders(P, { neighbours: true });
        break;
      case 'send_for_builder':
        this.builderSent = this.today;
        safe(() => this.god.growth?.sendForBuilder?.(P));
        P.waitUntil = this.today + 2;
        break;
      case 'work_alone':
        P.alone = true;
        P.slow = 0.6;
        break;
      case 'work_anyway':
        P.workWet = true;
        break;
      case 'stand_guard':
      case 'wait':
      default:
        if (cause === 'rain' || cause === 'raid') P.waitHour = this.hour + 2;
        else P.waitUntil = this.today + 1;
        break;
    }
    if (P.state !== 'abandoned') P.fail = P.state === 'working' ? null : P.fail;
  }

  // The Moot (the Reeve, Alder) answers by rules: a burned house and a roof falling in are helped
  // from the chest; a plot is found on the commons (the edge of the vale); a flame past the
  // Wellstone's count is allowed only while the village is safe and fed (and thins the ward).
  askMoot(P, cause) {
    const E = this.E;
    const moot = E?.moot;
    if (cause === 'no_coin' && moot && (P.kind === 'rebuild' || P.kind === 'repair' || P.kind === 'house')) {
      const n = Math.ceil(Math.min(moot.coin * 0.5, this.costLeft(P) - this.purse(P) + 2));
      if (n > 0 && P.for) {
        moot.coin = r1(moot.coin - n);
        this.H.deposit(this.H.get(P.for), n, 'the Moot');
        this.note(P, `The Moot gave ${n} coin toward ${this.what(P)}.`, 'quiet');
        return;
      }
    }
    if (cause === 'no_land' || cause === 'land_taken') {
      P.tier = Math.min(2, (P.tier || 0) + 1);
      P.farther = true;
      P.step = 'land';
      this.note(P, 'The Moot gave them a plot on the commons at the edge of the vale.', 'quiet');
      return;
    }
    if (cause === 'flames') {
      const danger = safe(() => this.god.growth?.danger?.(), 0) || 0;
      const press = safe(() => this.god.growth?.pressure?.(), 0) || 0;
      if (danger < 0.35 && press < 0.5) {
        P.flameOk = true;
        this.wardThin++;
        this.note(P, 'The Moot allowed one more flame than the Wellstone bears. The ward will be a little thinner for it.', 'warn');
      } else {
        this.note(P, 'The Moot said no: the stone can bear no more flames while the village is in danger.', 'warn');
        P.state = 'abandoned';
      }
      return;
    }
    P.waitUntil = this.today + 1;
  }

  // ---------------------------------------------------------------- what makes a project

  // A raid's bandits fire a house on their way out (the house nearest their prize, new ones too).
  burn(locId, by = 'raiders') {
    if (!locId || this.burned[locId]) return null;
    const all = (this.H?.byHouse?.(locId) || []).filter((x) => !this.H.isEmpty(x));
    const h = all[0] || null;
    this.burned[locId] = { day: this.today, by, hid: h?.id || null, hids: all.map((x) => x.id) };
    safe(() => this.game.occupation?.burn?.(locId, null, { any: true }));
    // Every flame under the roof lodges with kin (or under the chapel roof) until it is raised
    // again; someone who already sleeps elsewhere (Wys at the guardhouse) keeps their bunk.
    for (const x of all) {
      x.store.repair = 0;
      const to = this.lodgingFor(x);
      for (const m of x.members) {
        if (x.sleeps[m] && x.sleeps[m] !== locId) continue;
        x.sleeps[m] = to;
        this.burned[locId].lodge = { ...(this.burned[locId].lodge || {}), [m]: to };
      }
    }
    if (h) {
      const to = h.members.map((m) => h.sleeps[m]).find(Boolean) || 'chapel';
      this.H.moment(h, null, 'burned', `${houseTitle(h)} burned in the raid. They sleep ${to === 'chapel' ? 'under the chapel roof' : `at ${this.H.byHouse(to)[0] ? houseTitle(this.H.byHouse(to)[0]).replace(/^The /, 'the ') : 'a neighbour’s'}`} until it is rebuilt.`, h.head);
      this.propose('rebuild', { for: h.id, by: h.head, loc: locId, why: 'the raid burned it' });
    }
    this.game.bus?.emit('god_build', { phase: 'burned', loc: locId });
    return this.burned[locId];
  }

  lodgingFor(h) {
    for (const k of h.head ? kinIds(this.god, h.head) : []) {
      const kh = this.H.of(k);
      if (kh && kh !== h && !this.burned[kh.house] && !this.H.isEmpty(kh)) return kh.house;
    }
    return 'chapel';
  }

  onRaidTook(p) {
    if (p?.land !== 'varek' && !this.forceBurn) return null;
    const R = this.god.raids;
    const prize = R?.great?.prize;
    if (!prize) return null;
    if (!this.forceBurn && this.rand() >= 0.45) return null;
    this.forceBurn = false;
    let best = null;
    let bd = Infinity;
    for (const h of this.H?.all?.() || []) {
      if (this.H.isEmpty(h) || h.bg || this.burned[h.house]) continue;
      const L = safe(() => this.game.locations.get(h.house), null);
      if (!L?.center) continue;
      const d = Math.hypot(L.center.x - prize.x, L.center.y - prize.y) - (this.houses[h.house] ? 60 : 0);
      if (d < bd && d < 420) {
        bd = d;
        best = h.house;
      }
    }
    return best ? this.burn(best, 'raiders') : null;
  }

  // ---------------------------------------------------------------- the village builds (§59.6)

  // The next house: for the fullest house (they move, and the old one stands empty), else one ready for
  // whoever comes. The Moot pays; its own seasoned timber is most of the wood.
  raiseHouse({ by = 'alder', why = null } = {}) {
    const H = this.H;
    if (!H) return null;
    let best = null;
    let over = 0;
    for (const h of H.all()) {
      if (H.isEmpty(h) || h.bg || this.projectFor(h.id) || this.burned[h.house]) continue;
      const n = safe(() => this.god.births?.room?.(h.id)?.over, 0) || 0;
      if (n > over) {
        over = n;
        best = h;
      }
    }
    const P = best ? this.propose('house', { for: best.id, by, payer: 'moot', why: why || `there are too many of them under one roof` }) : this.propose('house', { by, moot: true, why: why || 'a roof ready for whoever comes to the village' });
    if (!P) return null;
    P.payer = 'moot';
    P.have.wood = Math.round(P.need.wood * 0.7);
    if (this.quarryUnsafe()) {
      // A great one lies in the quarry: this one is timber on a timber sill.
      P.need.stone = 0;
    }
    this.lastHouse = this.today;
    return P;
  }

  // The village's own building, from the first working day on: one house at a time.
  villageBuilds() {
    if (!this.H || this.god.living || this.raidOn()) return null;
    if (this.active().some((P) => P.kind === 'house' || P.kind === 'rebuild' || P.kind === 'shrine')) return null;
    if (this.lastHouse != null && this.today - this.lastHouse < HOUSE_EVERY) return null;
    if (Object.values(this.houses).filter((x) => x.kind === 'house').length >= HOUSE_MAX) return null;
    return this.raiseHouse();
  }

  // Asked by the god, through one who will do it: -> { ok, reason, what, kind }
  canAsk(e, words = '') {
    const kind = /\b(shrine|stones|temple|altar)\b/i.test(words) ? 'shrine' : /\b(statue|monument)\b/i.test(words) ? 'statue' : 'house';
    const what = kind === 'shrine' ? 'raise the old stones again' : kind === 'statue' ? 'raise a statue of it in the village' : 'have a house built in the village';
    const f = e && this.god.faith.peek(e.id);
    if (!e || isMinor(this.game, e)) return { ok: false, reason: 'cannot', what, kind };
    if (!this.god.servant?.is?.(e.id) && (!f || (f.stance !== 'follower' && f.faith < 45))) return { ok: false, reason: 'faith', what, kind };
    if (kind === 'shrine' && !this.god.shrineless) return { ok: false, reason: 'stands', what, kind };
    if (this.active().some((P) => P.kind === kind || (kind === 'house' && P.kind === 'rebuild'))) return { ok: false, reason: 'building', what, kind };
    if (kind === 'house' && !this.findPlot(KINDS.house.w, KINDS.house.h, 0)) return { ok: false, reason: 'land', what, kind };
    return { ok: true, what, kind };
  }

  asked(e, words = '') {
    const c = this.canAsk(e, words);
    if (!c.ok) return c;
    const why = 'the voice at the stones asked for it';
    const P = c.kind === 'house' ? this.raiseHouse({ by: e.id, why }) : this.propose(c.kind, { by: e.id, why });
    if (!P) return { ok: false, reason: 'cannot', kind: c.kind };
    // The one who was asked works on it themselves.
    if (this.canBuild(e)) P.builders.push(e.id);
    return { ok: true, kind: c.kind, P };
  }

  morning() {
    const H = this.H;
    if (!H) return;
    const day = this.today;
    // A roof falling in that the purse cannot mend: the neighbours help (a repair).
    for (const h of H.all()) {
      if (H.isEmpty(h) || h.bg || this.burned[h.house]) continue;
      if (h.store.repair < 22 && h.store.coin < 28 && !this.active().some((P) => P.loc === h.house)) this.propose('repair', { for: h.id, by: h.head, loc: h.house, why: 'the roof is falling in' });
    }
    // Room: a grown child with a partner wants a roof of their own; a crowded house builds bigger
    // (or moves into an empty house first: the Wayhouse).
    for (const h of H.all()) {
      if (H.isEmpty(h) || h.bg || this.projectFor(h.id) || this.burned[h.house]) continue;
      const room = safe(() => this.god.births?.room?.(h.id), null) || { over: 0 };
      const pair = this.youngCouple(h);
      if (pair) {
        const empty = this.flamesNow() < FLAMES_BEAR + this.wardThin ? this.emptyHouse() : null;
        if (empty) {
          const nh = H.found({ members: pair, house: empty, note: 'A new flame, lit from the Kettle’s fire.' });
          if (nh) {
            this.placeBeds(empty, nh);
            H.moment(nh, null, 'moved', `${pair.map((id) => this.name(id)).join(' and ')} lit a flame of their own in ${safe(() => this.game.locations.get(empty).name, 'an empty house')}.`, pair[0]);
          }
          continue;
        }
        if (this.rand() < 0.5) this.propose('house', { for: null, by: pair[0], newFlame: true, members: pair, why: 'a roof of their own', payer: 'house_of', flameName: this.surnameOf(pair[0]) }) && this.fixPayer(h);
        continue;
      }
      if (room.over >= 2 && this.rand() < 0.4) {
        const empty = this.emptyHouse(room.n);
        if (empty && room.n <= this.capacityOf(empty)) {
          H.move(h, empty);
          this.placeBeds(empty, h);
          H.moment(h, null, 'moved', `${houseTitle(h)} moved into ${safe(() => this.game.locations.get(empty).name, 'an empty house')}: there was no room left at home.`, h.head);
          continue;
        }
        if (h.store.coin >= 30) this.propose('house', { for: h.id, by: h.head, why: 'the house is too small for them now' });
      }
    }
    // A newcomer lodging at the Kettle: an empty house if there is one, else the Moot raises one
    // for those it let in (when its chest allows), else they save for their own.
    for (const h of H.all()) {
      if (h.tenure !== 'lodges' || h.house !== 'ember_kettle' || H.isEmpty(h) || this.projectFor(h.id) || !h.founded) continue;
      if (this.flamesNow() >= FLAMES_BEAR + this.wardThin) continue; // a roof of their own is a new flame
      const empty = this.emptyHouse(H.members(h).length);
      if (empty) {
        H.move(h, empty);
        this.placeBeds(empty, h);
        H.moment(h, null, 'moved', `${houseTitle(h)} left their room at the Kettle for ${safe(() => this.game.locations.get(empty).name, 'an empty house')}.`, h.head);
        continue;
      }
      if (day - h.founded >= 2 && (this.E?.moot?.coin ?? 0) >= 70) this.propose('house', { for: h.id, by: 'alder', moot: true, why: `a roof for ${houseTitle(h).replace(/^The /, 'the ')}, let in at the gate` });
      else if (day - h.founded >= 2 && h.store.coin >= 30) this.propose('house', { for: h.id, by: h.head, why: 'a roof of their own, out of the Kettle' });
    }
    // A house that keeps running short of firewood builds a woodshed when it can.
    for (const h of H.all()) {
      if (H.isEmpty(h) || h.bg || this.projectFor(h.id) || this.burned[h.house] || h.store.things.includes('a woodshed')) continue;
      if (h.store.firewood < 3 && h.store.coin >= 24 && this.rand() < 0.12) this.propose('shed', { for: h.id, by: h.head, why: 'somewhere dry for the firewood' });
    }
    // The Moot (every 7th day): a field when food is dear and the village has grown; a spare
    // house when there is no empty one left and people keep coming.
    if (day % 7 === 0) {
      const food = this.E?.price?.('food') ?? 1;
      const pop = safe(() => this.god.growth?.population?.(), 0) || 0;
      if (food >= 1.15 && pop >= 22 && !this.active().some((P) => P.kind === 'field') && this.projects.filter((P) => P.kind === 'field').length < 3) this.propose('field', { by: 'alder', moot: true, why: 'more mouths, and food is dear' });
      if (pop >= 24 && !this.emptyHouse() && (this.E?.moot?.coin ?? 0) >= 120 && !this.active().some((P) => P.kind === 'house' && !P.for) && (safe(() => this.god.growth?.pressure?.(), 0) || 0) < 0.3) this.propose('house', { by: 'alder', moot: true, why: 'a house ready for whoever the village grows into' });
    }
    // Followers who love the god: a statue now and then; the stones raised when they were burned.
    const fol = (this.god.faith?.followers?.() || []).map((id) => this.entity(id)).filter((e) => e && this.alive(e) && !isMinor(this.game, e));
    const devout = fol.filter((e) => (this.god.faith.peek(e.id)?.faith || 0) >= 70).sort((a, b) => (this.god.faith.peek(b.id)?.faith || 0) - (this.god.faith.peek(a.id)?.faith || 0));
    // Fix round 2, item 6 (the author: "my people, one person, can't rebuild the shrine"): one follower
    // who loves the god (SHRINE_FAITH) is enough to start; kin, friends and believers help by the bond.
    const loving = fol.filter((e) => (this.god.faith.peek(e.id)?.faith || 0) >= SHRINE_FAITH).sort((a, b) => (this.god.faith.peek(b.id)?.faith || 0) - (this.god.faith.peek(a.id)?.faith || 0));
    if (this.god.shrineless && loving.length >= 1 && !this.active().some((P) => P.kind === 'shrine')) {
      this.propose('shrine', { by: loving[0].id, why: 'the old stones must stand again' });
    } else if (devout.length >= 2 && (this.god.levels?.level ?? 1) >= 2 && this.raised.length < 3 && !this.active().some((P) => P.kind === 'statue') && (!this.lastStatue || day - this.lastStatue >= 10) && this.rand() < 0.25) {
      this.lastStatue = day;
      this.propose('statue', { by: devout[0].id, why: 'so the village sees it is real' });
    }
  }

  fixPayer(h) {
    const P = this.projects[this.projects.length - 1];
    if (P && P.payer === 'house_of') {
      P.payer = 'house';
      P.for = h.id; // the parents' house pays and holds the plan until the new flame is lit
      P.forNew = true;
    }
    return P;
  }

  surnameOf(id) {
    const e = this.entity(id);
    const parts = String(e?.name || '').replace(/"[^"]*"\s*/g, '').trim().split(' ');
    return parts.length > 1 ? parts[parts.length - 1] : null;
  }

  // Two grown people with a partner bond, living in one of their parents' houses (or apart),
  // neither a head of their own house: they want a roof of their own.
  youngCouple(h) {
    const age = (e) => safe(() => this.game.calendar?.ageOf?.(e.id), null) ?? e.profile?.age ?? 40;
    for (const a of this.H.grown(h)) {
      if (h.head === a.id || age(a) > 45) continue;
      for (const b of safe(() => this.god.people(), []) || []) {
        if (b === a || !this.alive(b) || isMinor(this.game, b) || age(b) > 45) continue;
        const bo = bondOf(this.god, a.id, b.id);
        if (bo?.label !== 'partner' && bo?.label !== 'spouse') continue;
        const hb = this.H.of(b.id);
        if (hb && hb.head === b.id) continue; // the other keeps a house of their own: they live there
        if (this.active().some((P) => P.members?.includes(a.id) || P.members?.includes(b.id))) continue;
        return [a.id, b.id];
      }
    }
    return null;
  }

  // An empty house a household can move into (the Wayhouse first), or null.
  emptyHouse(n = 2) {
    const H = this.H;
    const taken = new Set(H.all().filter((h) => !H.isEmpty(h)).map((h) => h.house));
    const list = ['player_home', ...Object.keys(this.houses).filter((k) => this.houses[k].kind === 'house')];
    for (const h of H.all()) if (H.isEmpty(h) && !list.includes(h.house)) list.push(h.house);
    for (const loc of list) {
      if (taken.has(loc) || this.burned[loc] || !safe(() => this.game.locations.get(loc), null)) continue;
      if (this.capacityOf(loc) >= n) return loc;
    }
    return null;
  }

  // ---------------------------------------------------------------- people's days

  // Builders at the site in working hours (the quarry for stone, the coppice for wood).
  entryFor(npc, base, hour) {
    if (hour < WORK_HOURS[0] || hour >= WORK_HOURS[1]) return null;
    const P = this.active().find((Q) => Q.builders.includes(npc.id) && (Q.step === 'build' || Q.step === 'stone'));
    if (!P || P.state === 'waiting') return null;
    if (P.step === 'stone') return { activity: 'work', at: 'stonecut_quarry', vl: `god-build-stone-${P.n}`, doing: `carting stone for ${this.what(P)}` };
    const spot = this.siteSpot(P, npc);
    if (!spot) return null;
    const at = P.loc || (P.kind === 'shrine' ? 'whisperwood' : safe(() => this.game.locations.at(spot.x, spot.y)?.id, null)) || 'hearthvale';
    return { activity: 'work', at, spot, vl: `god-build-${P.n}-${P.stage}`, doing: `${STAGE_DOING[P.kind]?.[P.stage] || 'building'} (${this.what(P)})` };
  }

  siteSpot(P, npc) {
    if (P.kind === 'rebuild' || P.kind === 'repair') {
      const L = safe(() => this.game.locations.get(P.loc), null);
      return L?.center ? { x: L.center.x + ((npc.jitter || 0.5) - 0.5) * 30, y: L.center.y + 40 } : null;
    }
    if (P.kind === 'shrine') {
      const s = this.god.shrine;
      return s ? { x: s.x + ((npc.jitter || 0.5) - 0.5) * 50, y: s.y + 26 } : null;
    }
    const p = P.plot;
    if (!p) return null;
    const i = Math.max(0, P.builders.indexOf(npc.id));
    // Beside the plot: the left side, the right side, the front by the door (tiles, then pixels).
    const spots = [[p.x - 1, p.y + Math.floor(p.h / 2)], [p.x + p.w, p.y + Math.floor(p.h / 2)], [p.door - 1, p.y + p.h], [p.door + 1, p.y + p.h]];
    const [tx, ty] = spots[i % spots.length];
    return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 + 2 };
  }

  // A builder today keeps away from their trade (economy.offReason asks).
  buildingToday(id) {
    if (this.hour < 6 || this.hour >= WORK_HOURS[1]) return false;
    return this.active().some((P) => P.builders.includes(id) && (P.step === 'build' || P.step === 'stone') && P.state !== 'waiting');
  }

  // ---------------------------------------------------------------- the card

  summary(P) {
    const steps = P.stages.map((s, i) => ({ k: s, word: STAGE_WORDS[s], done: i < P.si || P.state === 'done', now: i === P.si && P.state !== 'done' }));
    const frac = P.si >= 0 ? clamp(P.progress / Math.max(0.01, P.need.work[P.si]), 0, 1) : 0;
    const held = P.state === 'stopped' || P.state === 'thinking' || P.state === 'waiting' ? P.fail?.text || (P.waitUntil > this.today ? 'waiting for tomorrow' : null) : null;
    return { n: P.n, kind: P.kind, title: this.title(P), stage: P.stage, stageWord: STAGE_WORDS[P.stage], step: P.step, stepWord: STEP_WORDS[P.step], state: P.state, frac, steps, held, thought: P.thought, builders: P.builders.slice(), have: { ...P.have }, need: { ...P.need }, plot: P.plot, by: P.by, day: P.day, doneDay: P.doneDay };
  }

  cardFor(id) {
    const P = this.active().find((Q) => Q.builders.includes(id) || Q.by === id || (Q.members || []).includes(id));
    return P ? this.summary(P) : null;
  }

  // ---------------------------------------------------------------- time

  listen() {
    if (this._listening) return;
    this._listening = true;
    this.game.bus?.on?.('god_raid_took', (p) => safe(() => this.onRaidTook(p)));
  }

  update(dt) {
    this._t += dt;
    if (this._t < 1) return;
    this._t = 0;
    const day = this.today;
    if (this._day == null) this._day = day;
    if (day !== this._day && this.hour >= 6) {
      this._day = day;
      safe(() => this.morning());
    }
    // A step an hour of the working day (a time jump runs the hours it skipped, a few at a time).
    const hr = Math.floor(this.hour * 2) / 2;
    if (hr === this._hour) return;
    this._hour = hr;
    if (!this.working()) return;
    safe(() => this.villageBuilds());
    for (const P of this.active()) {
      if (P.waitHour && this.hour < P.waitHour && P.waitHourDay === day) continue;
      if (P.waitHour) {
        if (P.waitHourDay !== day) P.waitHourDay = day;
        if (this.hour < P.waitHour) continue;
        P.waitHour = 0;
      }
      safe(() => this.tick(P));
    }
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return {
      v: 1,
      day: this._day,
      lastHouse: this.lastHouse ?? null,
      seq: this.seq,
      projects: this.projects.slice(-40).map((P) => ({ ...P, pending: P.pending ? { cause: P.pending.cause, offline: P.pending.offline, words: P.pending.words } : null, plot: P.plot ? { ...P.plot } : null, need: { ...P.need, work: [...P.need.work] }, have: { ...P.have }, builders: [...P.builders], helpers: { ...P.helpers }, history: P.history.slice(-8), offerPlot: null })),
      houses: JSON.parse(JSON.stringify(this.houses)),
      burned: { ...this.burned },
      raised: this.raised.map((r) => ({ ...r })),
      wardThin: this.wardThin,
      thatchUsed: { ...this.thatchUsed },
      callsByDay: Object.fromEntries(Object.entries(this.callsByDay).slice(-10)),
      thoughts: this.thoughts.slice(-20),
      builderSent: this.builderSent || null,
      lastStatue: this.lastStatue || null,
    };
  }

  deserialize(d) {
    if (!d || typeof d !== 'object') return;
    const num = (v, lo, hi, dflt) => (Number.isFinite(v) ? clamp(v, lo, hi) : dflt);
    this.seq = num(d.seq, 0, 1e6, 0);
    this._day = Number.isFinite(d.day) ? d.day : null;
    this.projects = (Array.isArray(d.projects) ? d.projects : []).filter((P) => P && KINDS[P.kind] && Number.isFinite(P.n)).map((P) => ({ ...P, builders: Array.isArray(P.builders) ? P.builders.filter((x) => typeof x === 'string') : [], helpers: P.helpers || {}, history: Array.isArray(P.history) ? P.history : [], need: { ...KINDS[P.kind], ...(P.need || {}), work: Array.isArray(P.need?.work) ? P.need.work : [...KINDS[P.kind].work] }, have: { wood: 0, stone: 0, thatch: 0, coin: 0, ...(P.have || {}) }, stages: Array.isArray(P.stages) ? P.stages : [...KINDS[P.kind].stages] }));
    this.houses = d.houses && typeof d.houses === 'object' ? JSON.parse(JSON.stringify(d.houses)) : {};
    this.burned = d.burned && typeof d.burned === 'object' ? { ...d.burned } : {};
    this.raised = Array.isArray(d.raised) ? d.raised.filter((r) => r && typeof r.key === 'string' && Number.isFinite(r.tx)) : [];
    this.wardThin = num(d.wardThin, 0, 50, 0);
    this.thatchUsed = d.thatchUsed && typeof d.thatchUsed === 'object' ? { ...d.thatchUsed } : {};
    this.callsByDay = d.callsByDay && typeof d.callsByDay === 'object' ? { ...d.callsByDay } : {};
    this.thoughts = Array.isArray(d.thoughts) ? d.thoughts.slice(-20) : [];
    this.builderSent = Number.isFinite(d.builderSent) ? d.builderSent : null;
    this.lastStatue = Number.isFinite(d.lastStatue) ? d.lastStatue : null;
    this.lastHouse = Number.isFinite(d.lastHouse) ? d.lastHouse : null;
  }

  // After begin: every house this game built stands again where it stood (by position), the
  // sites of the unfinished, the statues raised; a thought out when saved decided offline.
  afterBegin() {
    this.listen();
    if (this._day == null) this._day = this.today;
    const g = this.game;
    for (const P of this.projects) {
      if ((P.kind === 'house' || P.kind === 'shed') && P.plot && P.locId && (P.state === 'done' || P.stage === 'walls' || P.stage === 'roof')) {
        this.stamp(P);
        const b = (g.map?.buildings || []).find((x) => x.id === P.locId);
        if (b) {
          b.unroofed = P.state !== 'done' && P.stage === 'walls';
          b.roofPart = P.state !== 'done' && P.stage === 'roof' ? clamp(P.progress / Math.max(0.01, P.need.work[P.si]), 0.08, 1) : null;
        }
        if (P.state === 'done' && P.kind === 'house' && P.for) {
          const h = this.H?.get(P.for);
          if (h && h.house === P.locId) this.placeBeds(P.locId, h);
        }
      }
      if (P.kind === 'field' && P.plot && P.si >= 1) this.digField(P);
      if (P.state !== 'done' && P.state !== 'abandoned' && P.plot && P.si >= 0) this.drawStage(P);
      if (P.pending) {
        const pend = P.pending;
        P.pending = null;
        P.state = 'working';
        this.resolve(P, pend.offline, 'offline', pend.words || { thought: '' }, this.thinker(P));
      }
      if (P.state === 'thinking') P.state = 'working';
    }
    for (const r of this.raised) {
      if (g.entities?.get?.(`god_statue_${r.key}`)) continue;
      const s = new Statue(g, { key: r.key, name: r.name || 'A new statue', text: r.text || 'New stone.' }, { tx: r.tx, ty: r.ty });
      const st = this.god._statueState?.[r.key];
      if (st) {
        s.face = Number.isInteger(st.face) && st.face >= 0 && st.face < 8 ? st.face : 0;
        s.off = { x: clamp(Math.round(Number(st.ox) || 0), -2, 2), y: clamp(Math.round(Number(st.oy) || 0), -2, 2) };
        s.place();
      }
      g.entities.add(s);
      (this.god.statues ||= []).push(s);
    }
    for (const [loc, rec] of Object.entries(this.burned)) {
      safe(() => g.occupation?.burn?.(loc, null, { any: true }));
      const h = this.H?.get(rec.hid);
      if (h) {
        const to = this.lodgingFor(h);
        for (const m of h.members) if (!h.sleeps[m] || h.sleeps[m] === h.house) h.sleeps[m] = to;
      }
    }
    // Fields dug in this game keep feeding (an old save of this step).
    const fields = this.projects.filter((P) => P.kind === 'field' && P.state === 'done').length;
    if (this.E && fields) this.E.fieldBonus = fields * 6;
  }
}

const STAGE_DOING = Object.freeze({
  house: { marked: 'staking out the ground', frame: 'raising the frame', walls: 'building the walls', roof: 'thatching the roof' },
  shed: { marked: 'staking out the ground', frame: 'raising the frame', walls: 'building the walls', roof: 'thatching the roof' },
  rebuild: { cleared: 'clearing the burned timbers', frame: 'raising new rafters', roof: 'thatching the roof' },
  repair: { roof: 'mending the roof' },
  field: { marked: 'staking out the field', dug: 'digging the new field', sown: 'sowing the new field' },
  statue: { marked: 'marking the plinth', carved: 'carving the statue', raised: 'raising the statue' },
  shrine: { cleared: 'clearing the burned clearing', raised: 'raising the old stones', kindled: 'kindling the stones' },
});
