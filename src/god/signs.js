// Signs (god game, step 3; DESIGN §45.2). Things the god does in the world that people see,
// think about and talk about, so they would know it is real: a statue that turns to face
// someone, candles lit at the stones, a wind in the clearing, crows circling a house, a light
// over the shrine at night, a healing touch, the fields blessed, a mark on a door, a tree
// struck by a bolt, the dead well by the stones running again.
//
// Each sign has a level it needs, a cost in might, and must be made within the god's reach
// (from the stones; levels.js). It leaves a MARK in the world for a while: everyone awake who
// comes within sight of it sees it once. Seeing moves faith (and fear: the ominous signs
// frighten, most of all the fearful); the first who see it think about it (minds.js: Claude,
// budgeted, or their own lines) and it becomes village news (gossip.js), and hearing the news
// moves faith too. The game decides what happens; the mind only says what they think.
//
//   SIGNS[id]               { id, name, level, cost, target, sees, faith, fear, lasts, blurb }
//   Signs                   god.signs
//     check(id, target)     -> { ok, reason, point }  (level, might, reach, night, target)
//     make(id, target)      -> { ok, reason, mark }
//     candlesLit / wellRuns the shrine's lasting states
//     update(dt)            who sees the marks (once a second)
//   SignFx                  the layer that draws the marks and their light
//   DeadWell                the old well-ring by the stones, dry a thousand years

import { TILE, DAY_SECONDS, COMPANION_ID } from '../core/constants.js';
import { Entity } from '../entities/entity.js';
import { AWE, FEAR } from './reactions.js';
import { reachPx, levelInfo } from './levels.js';
import { shortName } from './names.js';
import { isIndoors } from './raids.js';

const HOUR = DAY_SECONDS / 24;

export const SIGNS = Object.freeze({
  statue_turn: { id: 'statue_turn', name: 'Turn a statue', level: 1, cost: 2, target: 'statue', sees: 150, faith: 4, fear: 3, lasts: 24 * HOUR, rumor: 'god_sign_statue', blurb: 'A statue turns its worn face toward the nearest person.' },
  statue_move: { id: 'statue_move', name: 'Move a statue', level: 1, cost: 3, target: 'statue', sees: 150, faith: 5, fear: 4, lasts: 24 * HOUR, rumor: 'god_sign_statue', blurb: 'A statue steps one stride toward the nearest person (or back home).' },
  candles: { id: 'candles', name: 'Candles at the stones', level: 1, cost: 1, target: 'none', sees: 130, faith: 3, fear: 0, lasts: 24 * HOUR, rumor: 'god_sign_candles', blurb: 'Light the old candle-stubs in the ring, or snuff them.' },
  wind: { id: 'wind', name: 'A wind in the clearing', level: 1, cost: 1, target: 'none', sees: 170, faith: 2, fear: 1, lasts: 0.5 * HOUR, rumor: 'god_sign_wind', blurb: 'A breath of wind through the clearing when the wood is still.' },
  crows: { id: 'crows', name: 'Crows over a house', level: 2, cost: 4, target: 'person', sees: 170, faith: 3, fear: 8, lasts: 2 * HOUR, rumor: 'god_sign_crows', ominous: true, blurb: 'Crows circle over someone, or over their roof.' },
  shrine_light: { id: 'shrine_light', name: 'A light over the shrine', level: 2, cost: 5, target: 'none', sees: 1100, faith: 5, fear: 2, lasts: 2 * HOUR, rumor: 'god_sign_light', night: true, blurb: 'A pale pillar of light over the stones, seen from the vale at night.' },
  mend: { id: 'mend', name: 'A healing touch', level: 2, cost: 5, target: 'person', sees: 140, faith: 6, fear: 0, lasts: 0.5 * HOUR, rumor: 'god_sign_mend', blurb: 'Close someone\'s wounds and lift their fever. (Children too: healing is no burden.)' },
  bless_fields: { id: 'bless_fields', name: 'Bless the fields', level: 2, cost: 5, target: 'point', sees: 200, faith: 4, fear: 0, lasts: 6 * HOUR, rumor: 'god_sign_fields', blurb: 'The rows stand greener where you look. Answers a prayer for the harvest.' },
  door_mark: { id: 'door_mark', name: 'A mark on a door', level: 3, cost: 6, target: 'person', sees: 70, faith: 3, fear: 6, lasts: 72 * HOUR, rumor: 'god_sign_door', ominous: true, blurb: 'A burned sign of the stones on their door, there in the morning.' },
  bolt: { id: 'bolt', name: 'A bolt from the sky', level: 4, cost: 10, target: 'point', sees: 320, faith: 6, fear: 10, lasts: 72 * HOUR, rumor: 'god_sign_bolt', ominous: true, blurb: 'Lightning out of a clear sky strikes whatever you choose: a person, a raider, a great one, a house, a tree, or the bare ground.' },
  well: { id: 'well', name: 'The dead well runs', level: 4, cost: 15, target: 'well', sees: 200, faith: 12, fear: 2, lasts: 1e9, rumor: 'god_sign_well', blurb: 'The old well-ring by the stones, dry for a thousand years, fills with water again.' },
});
export const SIGN_IDS = Object.freeze(Object.keys(SIGNS));

const LINES = {
  statue_turn: { awe: 'The statue turned to look at me. It knows me.', fear: 'That statue moved. It was facing the other way. I swear it.', plain: 'Wasn\'t that statue facing the other way?' },
  statue_move: { awe: 'The stone came closer. As if it wanted to be near us.', fear: 'Stone does not walk. Stone does not walk!', plain: 'That statue was over there yesterday. Who moved it?' },
  candles: { awe: 'Someone lit the candles at the stones. No one was here.', fear: 'Candles, burning, and nobody to light them.', plain: 'Who lit these? There\'s no one up here.' },
  wind: { awe: 'Did you feel that? Like a breath.', fear: 'Wind, and not a leaf moving anywhere else.', plain: 'Strange wind.' },
  crows: { awe: 'Crows, circling. A sign, surely.', fear: 'Crows over the roof. That means a death. It always means a death.', plain: 'Look at all those crows.' },
  shrine_light: { awe: 'A light over the old wood! Something is up there.', fear: 'There\'s a light over the old stones. Bar the door.', plain: 'What is that light, up in the wood?' },
  mend: { awe: 'The pain is gone. Just gone. Thank you, whoever you are.', fear: 'It closed my wound. What will it want for that?', plain: 'My wound… it\'s closed. How?' },
  mend_seen: { awe: 'Did you see? Healed, like that. The Hearth is with us.', fear: 'Healed by nothing. By nothing! That isn\'t right.', plain: 'Healed, just like that. I saw it.' },
  bless_fields: { awe: 'The rows stand green as spring. We are blessed.', fear: 'The field greened overnight. That is not natural.', plain: 'Look at the field. Greener than yesterday.' },
  door_mark: { awe: 'A mark on my door, like the old stones. I am chosen.', fear: 'Someone burned a mark on my door in the night.', plain: 'What is this mark on the door?' },
  bolt: { awe: 'Lightning out of a clear sky. It is real. It is all real.', fear: 'It split the tree! Out of a clear sky!', plain: 'A bolt from nowhere. The tree is split clean.' },
  well: { awe: 'Water in the old well. A thousand years dry, and water!', fear: 'The dead well is running. Dead things should stay dead.', plain: 'The old well by the stones has water in it.' },
};

const ASKS = {
  statue_turn: 'You just saw a weathered stone statue turn by itself to face you.',
  statue_move: 'You just saw a weathered stone statue shift a stride toward you, by itself.',
  candles: 'You just saw old candle-stubs at the forgotten stones in Whisperwood burning, with nobody there to light them.',
  wind: 'A wind just passed through the still clearing of the old stones, though nothing else stirred.',
  crows: 'Crows are circling over you and your roof, many more than you have ever seen.',
  shrine_light: 'At night you see a pale pillar of light standing over the old stones in Whisperwood.',
  mend: 'Your wounds closed by themselves and your fever lifted, out of nowhere.',
  mend_seen: 'You just saw someone near you healed by nothing at all: their wounds closed and their fever lifted.',
  bless_fields: 'The fields stand suddenly greener, as if blessed.',
  door_mark: 'There is a mark burned on your door like the shapes on the old stones in Whisperwood, and nobody saw who made it.',
  bolt: 'A bolt of lightning came out of a clear sky and struck near you.',
  well: 'The old dry well-ring beside the forgotten stones in Whisperwood, dry for a thousand years, has filled with water.',
};

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export function feelingFor(e, sign) {
  if (FEAR.has(e?.id)) return 'fear';
  if (AWE.has(e?.id)) return sign?.ominous ? 'surprise' : 'awe';
  return sign?.ominous ? 'fear' : 'surprise';
}

// How much a sign moves someone who sees it: { faith, fear }.
export function effectOn(e, sign) {
  let faith = sign.faith;
  let fear = sign.fear;
  if (AWE.has(e?.id)) {
    faith *= 1.3;
    fear *= 0.5;
  }
  if (FEAR.has(e?.id)) {
    faith *= 0.6;
    fear *= 1.6;
  }
  return { faith: Math.round(faith * 10) / 10, fear: Math.round(fear * 10) / 10 };
}

// ---------------------------------------------------------------- the dead well

export class DeadWell extends Entity {
  constructor(game, x, y) {
    super(game, { id: 'god_well', x, y, solid: false, radius: 10 });
    this.type = 'well';
    this.name = 'The dead well';
  }

  get sortY() {
    return this.y;
  }

  update(dt) {
    this.age += dt;
  }

  hit(x, y) {
    return Math.abs(x - this.x) <= 11 && y >= this.y - 14 && y <= this.y + 5;
  }

  draw(ctx, ox, oy, time) {
    const x = Math.round(this.x - ox);
    const y = Math.round(this.y - oy);
    const runs = !!this.game.god?.signs?.wellRuns;
    ctx.fillStyle = '#5a605a';
    ctx.fillRect(x - 9, y - 9, 18, 10);
    ctx.fillStyle = '#7a827a';
    ctx.fillRect(x - 9, y - 9, 18, 2);
    ctx.fillStyle = runs ? '#3f78b8' : '#1e221e';
    ctx.fillRect(x - 6, y - 7, 12, 5);
    if (runs) {
      const p = 0.5 + 0.5 * Math.sin((time || 0) * 2.4);
      ctx.globalAlpha = 0.5 + 0.4 * p;
      ctx.fillStyle = '#bfe4ff';
      ctx.fillRect(x - 4 + Math.round(p * 4), y - 6, 2, 1);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#4c8a3f';
      ctx.fillRect(x - 8, y - 9, 4, 1);
      ctx.fillRect(x + 3, y - 2, 5, 1);
    }
  }
}

// ---------------------------------------------------------------- the layer that draws them

export class SignFx extends Entity {
  constructor(game) {
    super(game, { id: 'god_signs_fx', solid: false });
    this.type = 'layer';
  }

  get sortY() {
    return 1e9; // over everything (crows, light)
  }

  update(dt) {
    this.age += dt;
    const c = this.game.camera;
    if (c) {
      this.x = c.x + c.vw / 2;
      this.y = c.y + c.vh / 2;
    }
  }

  draw(ctx, ox, oy, time) {
    const signs = this.game.god?.signs;
    if (!signs) return;
    const t = time || 0;
    // While the god chooses where a sign falls: the ring of its reach around the stones.
    const view = this.game.godView;
    const s0 = this.game.god.shrine;
    if (view?.targeting && s0) {
      const r = reachPx(this.game.god.levels.level);
      if (Number.isFinite(r)) {
        const cx = Math.round(s0.x - ox);
        const cy = Math.round(s0.y - oy);
        ctx.globalAlpha = 0.1;
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.8 + 0.2 * Math.sin(t * 3);
        ctx.strokeStyle = '#1a1206';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 3;
        ctx.setLineDash?.([8, 5]);
        ctx.stroke();
        ctx.setLineDash?.([]);
        ctx.globalAlpha = 1;
      }
    }
    // Candles at the stones.
    const s = this.game.god.shrine;
    if (s && signs.candlesLit) {
      for (const [dx, dy] of [[-17, -3], [-9, -1], [9, -1], [16, -3], [0, -11]]) {
        const fl = Math.sin(t * 9 + dx) > 0 ? 1 : 0;
        ctx.fillStyle = '#e8e2cc';
        ctx.fillRect(Math.round(s.x + dx - ox), Math.round(s.y + dy - oy), 2, 3);
        ctx.fillStyle = fl ? '#ffd36b' : '#ffae3d';
        ctx.fillRect(Math.round(s.x + dx - ox), Math.round(s.y + dy - oy) - 2 - fl, 2, 2);
      }
    }
    for (const m of signs.marks) {
      const left = m.until - (this.game.clock?.t ?? 0);
      if (left <= 0) continue;
      const age = (this.game.clock?.t ?? 0) - m.at;
      const p = this.pointOf(m);
      const x = Math.round(p.x - ox);
      const y = Math.round(p.y - oy);
      switch (m.sign) {
        case 'crows': {
          // Bigger birds with a pale edge, so they read over grass and roofs (tester, step 3).
          for (let i = 0; i < 9; i++) {
            const a = t * (0.9 + i * 0.07) + i * 0.7;
            const r = 16 + (i % 3) * 8;
            const cx = Math.round(x + Math.cos(a) * r);
            const cy = Math.round(y - 40 + Math.sin(a) * r * 0.45);
            const flap = Math.sin(t * 12 + i) > 0 ? 2 : 0;
            ctx.fillStyle = 'rgba(230,230,240,0.55)';
            ctx.fillRect(cx - 5, cy - flap - 1, 11, 1);
            ctx.fillStyle = '#0d0d10';
            ctx.fillRect(cx - 5, cy - flap, 4, 2);
            ctx.fillRect(cx - 1, cy - 1, 3, 3);
            ctx.fillRect(cx + 2, cy - flap, 4, 2);
          }
          break;
        }
        case 'wind': {
          ctx.fillStyle = '#9cc46a';
          for (let i = 0; i < 9; i++) {
            const a = t * 2 + i * 0.7;
            ctx.fillRect(Math.round(x + Math.cos(a) * (20 + i * 4)), Math.round(y - 10 + Math.sin(a * 1.3) * 10), 2, 1);
          }
          break;
        }
        case 'shrine_light': {
          const k = Math.min(1, age / 3) * Math.min(1, left / 6);
          ctx.globalAlpha = 0.22 * k;
          ctx.fillStyle = '#d8ecff';
          ctx.fillRect(x - 6, y - 220, 12, 214);
          ctx.globalAlpha = 0.45 * k;
          ctx.fillRect(x - 2, y - 220, 4, 214);
          ctx.globalAlpha = 1;
          break;
        }
        case 'mend':
        case 'bless_fields': {
          ctx.fillStyle = m.sign === 'mend' ? '#9cf0a8' : '#d6f27a';
          const n = m.sign === 'mend' ? 6 : 14;
          const r = m.sign === 'mend' ? 10 : 40;
          for (let i = 0; i < n; i++) {
            const a = i * 2.4 + t;
            const up = ((t * 12 + i * 7) % 24);
            ctx.globalAlpha = 0.8 - up / 30;
            ctx.fillRect(Math.round(x + Math.cos(a) * r * ((i % 3) + 1) / 3), Math.round(y - 4 - up), 1, 2);
          }
          ctx.globalAlpha = 1;
          break;
        }
        case 'door_mark': {
          ctx.fillStyle = '#2a1408';
          ctx.fillRect(x - 3, y - 13, 7, 1);
          ctx.fillRect(x, y - 16, 1, 7);
          ctx.fillRect(x - 2, y - 15, 1, 1);
          ctx.fillRect(x + 2, y - 11, 1, 1);
          ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 2);
          ctx.fillStyle = '#ffb070';
          ctx.fillRect(x, y - 13, 1, 1);
          ctx.globalAlpha = 1;
          break;
        }
        case 'bolt': {
          if (age < 1.2) {
            ctx.globalAlpha = 1 - age / 1.2;
            ctx.fillStyle = '#eaf6ff';
            let bx = x;
            for (let yy = y - 200; yy < y - 20; yy += 12) {
              const nx = bx + (((yy * 7) % 9) - 4);
              ctx.fillRect(Math.min(bx, nx), yy, Math.abs(nx - bx) + 2, 12);
              bx = nx;
            }
            ctx.globalAlpha = 1;
          }
          // The split, blackened trunk.
          ctx.fillStyle = '#1a1512';
          ctx.fillRect(x - 1, y - 30, 2, 26);
          ctx.fillRect(x - 3, y - 6, 6, 3);
          if (age < 60) {
            ctx.globalAlpha = 0.4;
            ctx.fillStyle = '#9a9a9a';
            ctx.fillRect(x - 1 + Math.round(Math.sin(t * 3) * 2), y - 34 - ((t * 10) % 14), 2, 2);
            ctx.globalAlpha = 1;
          }
          break;
        }
        case 'statue_turn':
        case 'statue_move': {
          if (age < 2.5) {
            ctx.globalAlpha = 0.6 * (1 - age / 2.5);
            ctx.fillStyle = '#c9b78f';
            for (let i = 0; i < 5; i++) ctx.fillRect(x - 8 + i * 4, y - 2 - ((age * 10 + i * 3) % 6), 2, 1);
            ctx.globalAlpha = 1;
          }
          break;
        }
        default:
          break;
      }
    }
  }

  pointOf(m) {
    if (m.follow) {
      const e = this.game.entities.get(m.follow);
      if (e && !e.removed) return { x: e.x, y: e.y };
    }
    return { x: m.x, y: m.y };
  }

  getLight(time) {
    const signs = this.game.god?.signs;
    if (!signs) return null;
    const out = [];
    const s = this.game.god.shrine;
    const now = this.game.clock?.t ?? 0;
    if (s && signs.candlesLit) out.push({ x: s.x, y: s.y - 6, r: 46, color: '#ffc46b', intensity: 0.55, flicker: 0.15, glow: 0.6 });
    for (const m of signs.marks) {
      if (m.until <= now) continue;
      if (m.sign === 'shrine_light') out.push({ x: m.x, y: m.y - 40, r: 150, color: '#d8ecff', intensity: 0.8, flicker: 0.03, glow: 1 });
      if (m.sign === 'bolt' && now - m.at < 2) out.push({ x: m.x, y: m.y - 20, r: 180, color: '#eaf6ff', intensity: 1, flicker: 0, glow: 1 });
      if (m.sign === 'mend') out.push({ x: m.x, y: m.y - 8, r: 26, color: '#9cf0a8', intensity: 0.4, flicker: 0.1, glow: 0.5 });
    }
    if (signs.wellRuns && this.game.god.well) out.push({ x: this.game.god.well.x, y: this.game.god.well.y - 4, r: 22, color: '#9fd0ff', intensity: 0.3, flicker: 0.05, glow: 0.4 });
    return out.length ? out : null;
  }
}

// ---------------------------------------------------------------- the rules

export class Signs {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.marks = []; // { n, sign, x, y, at, until, about, follow, seen: {id: 1}, seers }
    this.candlesLit = false;
    this.wellRuns = false;
    this.made = 0;
    this._n = 0;
    this._t = 0;
  }

  level() {
    return this.god.levels?.level ?? 1;
  }

  inReach(x, y, level = this.level()) {
    const s = this.god.shrine;
    if (!s) return false;
    return Math.hypot(x - s.x, y - s.y) <= reachPx(level) + 1e-6;
  }

  // The point a sign happens at, for a target (or the reason it cannot).
  pointFor(def, target) {
    const g = this.game;
    const s = this.god.shrine;
    if (def.target === 'none') return s ? { x: s.x, y: s.y - 6 } : null;
    if (def.target === 'statue') return target?.type === 'statue' && !target.removed ? { x: target.x, y: target.y, statue: target } : null;
    if (def.target === 'well') {
      const w = this.god.well;
      return w && (!target || target === w) ? { x: w.x, y: w.y, well: w } : null;
    }
    if (def.target === 'person') {
      const e = target;
      if (!e || e.removed || e.type !== 'actor' || e.species || e.presence || e.dead) return null;
      if (!(e.profile || e.id === COMPANION_ID)) return null;
      if (def.id === 'door_mark') {
        const home = e.profile?.home && (g.map?.buildings || []).find((b) => b.id === e.profile.home);
        const d = home?.doorTiles?.[0];
        if (!d) return null;
        return { x: d.tx * TILE + TILE / 2, y: d.ty * TILE + TILE - 1, person: e, door: home.id };
      }
      return { x: e.x, y: e.y, person: e };
    }
    if (def.target === 'point') {
      const x = target?.x;
      const y = target?.y;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (def.id === 'bolt') {
        // Fix round 1, item 12 (DESIGN §51.12; the author: "I should be able to put bolts into
        // anything"): whatever is under the point: someone (a person, a raider, a beast, a great
        // one), a house, a tree, or the ground itself.
        const actors = (g.entities?.all?.() || []).filter((e) => e && e.type === 'actor' && !e.removed && !e.dead && !e.presence && !e.veiled && Math.hypot(e.x - x, e.y - 6 - y) < 20);
        actors.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
        const who = actors[0];
        if (who) return { x: who.x, y: who.y, hit: who, person: who.species || who.boss ? null : who, what: 'actor' };
        const house = safe(() => g.map?.buildingAt?.(Math.floor(x / TILE), Math.floor(y / TILE)), null);
        if (house) return { x, y, house, what: 'house' };
        const tree = safe(() => g.objects?.inRadius?.(x, y, 20, (o) => o.objType === 'tree' && !o.removed && !o._fall && !o._godStruck), []) || [];
        tree.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
        if (tree[0]) return { x: tree[0].x, y: tree[0].y, tree: tree[0], what: 'tree' };
        return { x, y, what: 'ground' };
      }
      return { x, y };
    }
    return null;
  }

  check(id, target = null) {
    const def = SIGNS[id];
    if (!def) return { ok: false, reason: 'no_sign' };
    // Step 5: a god with no shrine works no signs (dreams only) until it wins back a place.
    if (this.god.shrineless || this.god.ended) return { ok: false, reason: 'shrine' };
    if (this.level() < def.level) return { ok: false, reason: 'level', need: def.level };
    if (def.night && !this.game.clock?.isNight) return { ok: false, reason: 'night' };
    if (id === 'well' && this.wellRuns) return { ok: false, reason: 'done' };
    const pt = this.pointFor(def, target);
    if (!pt) return { ok: false, reason: 'target' };
    // Never frighten a child with an ominous sign laid on them.
    if (def.ominous && pt.person && !this.god.faith.can(pt.person)) return { ok: false, reason: 'child' };
    if (!this.inReach(pt.x, pt.y)) return { ok: false, reason: 'reach' };
    if (!this.god.levels.canSpend(def.cost)) return { ok: false, reason: 'might', cost: def.cost };
    return { ok: true, point: pt };
  }

  // The god makes a sign. The game decides what it does; people see it as they come by.
  make(id, target = null) {
    const can = this.check(id, target);
    if (!can.ok) return can;
    const def = SIGNS[id];
    const pt = can.point;
    const g = this.game;
    const now = g.clock?.t ?? 0;
    // What it does in the world.
    let about = pt.person?.id || null;
    let follow = null;
    let what = def.name;
    if (id === 'statue_turn' || id === 'statue_move') {
      const st = pt.statue;
      const near = this.nearestPerson(st.x, st.y, 260);
      let changed;
      if (id === 'statue_turn') changed = near ? st.faceToward(near.x, near.y) : ((st.face = (st.face + 4) % 8), (st.moving = 1.2), true);
      else {
        const home = { x: st.home.tx * TILE + TILE / 2, y: st.home.ty * TILE + TILE - 2 };
        changed = near ? st.stepToward(near.x, near.y) : false;
        if (!changed && (st.off.x || st.off.y)) changed = st.stepToward(home.x, home.y);
      }
      if (!changed) return { ok: false, reason: 'still' };
      pt.x = st.x;
      pt.y = st.y;
      about = near?.id || null;
      what = id === 'statue_turn' ? `${st.name} turned${near ? ` to face ${shortName(near)}` : ''}` : `${st.name} moved${near ? ` toward ${shortName(near)}` : ''}`;
      this.god.statesChanged = true;
    } else if (id === 'candles') {
      this.candlesLit = !this.candlesLit;
      what = this.candlesLit ? 'The candles at the stones are lit' : 'The candles at the stones are snuffed';
      // Snuffing is seen by no one as a wonder; only a lighting leaves a mark.
      if (!this.candlesLit) {
        this.god.levels.spend(def.cost);
        this.note(`You snuffed the candles at the stones.`);
        g.bus?.emit('god_sign', { sign: id, lit: false });
        return { ok: true, mark: null };
      }
    } else if (id === 'crows') {
      follow = isIndoors(g, pt.person.x, pt.person.y) ? null : pt.person.id;
    } else if (id === 'mend') {
      const e = pt.person;
      if (e.maxHp > 0) e.hp = e.maxHp;
      if (e.sick) e.sick = false;
      if (e.downed && typeof e.revive === 'function') safe(() => e.revive());
      safe(() => g.particles?.emit?.('heal', e.x, e.y - 10, { count: 10 }));
      follow = e.id;
    } else if (id === 'bolt') {
      if (pt.tree) pt.tree._godStruck = true;
      if (pt.hit) {
        // It strikes them: a great one takes it as any blow (it starts a fight if it roamed); a
        // person or a beast is hurt badly.
        const t = pt.hit;
        const amount = t.boss ? Math.max(40, t.maxHp * 0.03) : Math.max(12, (t.maxHp || 60) * 0.4);
        safe(() => g.combat?.damage?.(null, t, amount, { kind: 'magic', magic: true, element: 'storm', knockback: 160 }));
        what = `A bolt struck ${t.boss ? String(t.info?.name || t.name).replace(/^The /, 'the ') : t.species ? `a ${String(t.name || t.species).toLowerCase()}` : shortName(t)}`;
      } else if (pt.house) what = `A bolt struck ${pt.house.name ? pt.house.name.replace(/^The /, 'the ') : 'a house'}`;
      else if (pt.tree) what = 'A bolt split a tree';
      else what = 'A bolt struck the bare ground';
      safe(() => g.particles?.emit?.('spark', pt.x, pt.y - 20, { count: 20 }));
      safe(() => g.camera?.shake?.(4, 0.4));
    } else if (id === 'well') {
      this.wellRuns = true;
    }
    this.god.levels.spend(def.cost);
    const m = { n: ++this._n, sign: id, x: pt.x, y: pt.y, at: now, until: now + def.lasts, about, follow, door: pt.door || null, seen: {}, seers: 0 };
    this.marks.push(m);
    if (this.marks.length > 40) this.marks.splice(0, this.marks.length - 40);
    this.made++;
    this.note(`${what}.`);
    g.bus?.emit('god_sign', { sign: id, about, x: pt.x, y: pt.y, n: m.n });
    // The one it was laid on sees it at once (a healing touch, crows over them, if awake).
    if (pt.person && this.canSee(pt.person, m, def, true)) this.see(pt.person, m, def);
    this.look(m, def);
    return { ok: true, mark: m };
  }

  note(text) {
    const g = this.game;
    this.god.log.push({ t: g.clock?.t ?? 0, day: g.clock?.day ?? 1, id: null, text, kind: 'sign' });
    if (this.god.log.length > 60) this.god.log.shift();
    safe(() => g.ui?.toast?.(text, 'info'));
  }

  nearestPerson(x, y, r) {
    let best = null;
    let bd = r;
    for (const e of this.god.people()) {
      if (e.dead || e.state === 'sleep' || !this.god.faith.can(e)) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  canSee(e, m, def, laidOn = false) {
    if (!e || e.dead || e.removed || e.state === 'sleep' || e.downed || !this.god.faith.can(e)) return false;
    if (m.seen[e.id]) return false;
    const p = m.follow ? this.game.entities.get(m.follow) || m : m;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (!laidOn && d > def.sees) return false;
    // Indoors nobody sees the sky or the stones; the one a sign is laid on feels it anyway.
    if (!laidOn && isIndoors(this.game, e.x, e.y)) {
      // Under a roof only someone in the same house sees what happens in it (a healing touch).
      const b = (x, y) => safe(() => this.game.map?.buildingAt?.(Math.floor(x / TILE), Math.floor(y / TILE)), null);
      const here = b(e.x, e.y);
      if (m.sign !== 'mend' || !here || here !== b(p.x, p.y)) return false;
    }
    if (def.night && !this.game.clock?.isNight) return false;
    return true;
  }

  // Who sees a mark now.
  look(m, def = SIGNS[m.sign]) {
    if (!def) return 0;
    const now = this.game.clock?.t ?? 0;
    if (m.until <= now) return 0;
    let n = 0;
    for (const e of this.god.people()) {
      if (!this.canSee(e, m, def)) continue;
      this.see(e, m, def);
      n++;
    }
    return n;
  }

  see(e, m, def) {
    m.seen[e.id] = 1;
    m.seers++;
    const eff = effectOn(e, def);
    // The same kind of sign again the same day means less (tester, step 3: candles lit and
    // snuffed twenty times made a believer in a minute): full the first time, half the
    // second, nothing after, for each person, each kind, each day.
    const r = this.god.faith.of(e.id);
    const day = this.game.clock?.day ?? 1;
    if (!r.signsSeen || r.signsSeen.day !== day) r.signsSeen = { day };
    const times = (r.signsSeen[m.sign] = (r.signsSeen[m.sign] || 0) + 1);
    const k = times === 1 ? 1 : times === 2 ? 0.5 : 0;
    eff.faith *= k;
    eff.fear *= k;
    // Fix round 2, item 5 (tester): a bolt or an ominous sign is no wonder to those it was a wrong to
    // (regard.js turns them): it adds no faith.
    if ((def.ominous || m.sign === 'bolt') && this.god.regard?.knows?.(e.id) > 0) eff.faith = Math.min(0, eff.faith);
    this.god.faith.add(e, eff.faith, 'sign');
    if (eff.fear) this.god.faith.addFear(e, eff.fear);
    const feeling = feelingFor(e, def);
    const L = (m.sign === 'mend' && m.about && m.about !== e.id ? LINES.mend_seen : LINES[m.sign]) || LINES.wind;
    const say = feeling === 'awe' ? L.awe : feeling === 'fear' ? L.fear : L.plain;
    const wronged = (def.ominous || m.sign === 'bolt') ? this.god.regard?.wrongWords?.(e.id) : null;
    const thought = wronged ? `${wronged.charAt(0).toUpperCase()}${wronged.slice(1)}. Whatever is in the stones, it is no friend of ours.` : feeling === 'fear' ? 'Something is out there, and it wants us to know it.' : feeling === 'awe' ? 'It is real. Whatever is in the old stones, it is real.' : feeling === 'wary' ? 'That was no Weave I know. Something old is showing itself.' : 'I saw it with my own eyes. I need to tell someone.';
    // The first few think about it aloud (Claude, budgeted); the rest quietly.
    const ask = m.sign === 'mend' && m.about && m.about !== e.id ? ASKS.mend_seen : ASKS[m.sign];
    this.god.minds.think(e, { kind: 'sign', about: m.sign, feeling, offline: { thought, say }, prompt: m.seers <= 2 ? ask : null, quiet: m.seers > 3 });
    this.game.bus?.emit('god_sign_seen', { id: e.id, sign: m.sign, n: m.n, faith: eff.faith, fear: eff.fear });
    // Step 5: to someone who knows a warning, an ominous sign proves it; a kind one pushes back.
    if (k > 0) safe(() => this.god.warnings?.onSign?.(e, !!def.ominous));
    // Wenna, seeing a sign, may remember the old verse.
    if (e.id === 'wenna') safe(() => this.god.warnings?.remember?.(e, 0.2));
    // News: the first to see it carries it; those near hear it first.
    if (m.seers === 1) this.god.gossip?.(def.rumor, e.id, { witnesses: this.god.people().filter((a) => a !== e && m.seen[a.id]).map((a) => a.id) });
  }

  update(dt) {
    this._t += dt;
    if (this._t < 1) return;
    this._t = 0;
    const now = this.game.clock?.t ?? 0;
    for (const m of this.marks) if (m.until > now) this.look(m);
    // Old marks go (the well and the candles keep their states).
    if (this.marks.length && this.marks[0].until < now - DAY_SECONDS) this.marks = this.marks.filter((m) => m.until > now - DAY_SECONDS);
  }

  serialize() {
    return {
      candlesLit: this.candlesLit,
      wellRuns: this.wellRuns,
      made: this.made,
      marks: this.marks.slice(-30).map((m) => ({ ...m, seen: Object.keys(m.seen) })),
      n: this._n,
      struck: this.marks.filter((m) => m.sign === 'bolt').map((m) => ({ x: m.x, y: m.y })),
    };
  }

  deserialize(d) {
    this.candlesLit = !!d?.candlesLit;
    this.wellRuns = !!d?.wellRuns;
    this.made = Number(d?.made) || 0;
    this._n = Number(d?.n) || 0;
    this.marks = [];
    for (const m of d?.marks || []) {
      if (!SIGNS[m?.sign] || !Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
      this.marks.push({ ...m, seen: Object.fromEntries((Array.isArray(m.seen) ? m.seen : []).map((id) => [id, 1])), seers: Number(m.seers) || 0 });
    }
    // The trees a bolt split stay split.
    for (const s of d?.struck || []) {
      const t = safe(() => this.game.objects?.inRadius?.(s.x, s.y, 4, (o) => o.objType === 'tree'), [])?.[0];
      if (t) t._godStruck = true;
    }
  }
}

export function levelNameFor(n) {
  return levelInfo(n).name;
}
