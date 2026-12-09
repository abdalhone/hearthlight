// What the cards do (round 17, src/cards/data.js): one runtime for every card the player holds,
// level cards and soul cards alike. It reads `game.cards.rank(id)` live, so a card works the
// moment it is picked and stops if it is ever lost. Every effect shows: a ring, a trail, a mark,
// a spark, a number, and a sound.
//
// Hooks (each called only when present, so the game runs without the cards):
//   player._swordSwing  swingBoost(P, step, target) -> { mul, crit, rangeMul, arc, heavy, lunge }
//                       onSwing(P, step, target)
//   player.tryDodge     onRoll(P, dx, dy)          player._rollStep  rollMul, onRollStep(P, dt)
//   player._endRoll     onRollEnd(P)
//   combat.damage       absorb(P, dealt, source, opts) -> what still lands on the player
//                       outgoing(P, target, opts) -> { mul, ignoreArmor } for the player's blows
//   bus                 spell_cast, spell_hit, damage, death, item_used, blow_evaded
//   game.magic          spawn and end are wrapped on the instance (seeking, lingering, wind)
// The world draw is a layer entity (CardLayer) over the actors, like the Weave's.

import { Entity } from '../entities/entity.js';
import { P as N } from './data.js';
import { canReach } from '../world/walls.js';
import { COMBO, ROLL } from '../entities/player.js';
import { isFoe } from '../core/foe_power.js';
import { hostileTo } from '../entities/creature_util.js';

const TAU = Math.PI * 2;
const R = (rank, a) => a[Math.max(0, Math.min(a.length - 1, rank - 1))];
const PROJ_MODES = new Set(['fly', 'orb', 'arc']);

// Essence -> the status its edge carries (Enchanted Edge) when the plan names none.
const ESSENCE_STATUS = { fire: 'burning', frost: 'chilled', water: 'soaked', poison: 'poisoned', storm: 'shocked', earth: 'staggered', iron: 'sundered', light: 'dazzled', dark: 'drained', wind: 'slowed' };

export class CardLayer extends Entity {
  constructor(fx) {
    super(fx.game, { id: 'card_layer', solid: false, radius: 0 });
    this.type = 'magic';
    this.fx = fx;
  }
  get sortY() {
    return this.y + 1e6 + 1;
  }
  update() {}
  isAlive() {
    return false;
  }
  canInteract() {
    return false;
  }
  drawShadow(ctx, ox, oy, time) {
    this.fx.drawGround(ctx, ox, oy, time);
  }
  draw(ctx, ox, oy, time) {
    this.fx.drawOver(ctx, ox, oy, time);
  }
}

export class CardFx {
  constructor(game, cards) {
    this.game = game;
    this.cards = cards;
    this.t = 0;
    this.zones = []; // { kind, x, y, r, t, life, ... } things on the ground or in the air
    this.minions = []; // wolf-shades, slimes, skeletons of yours
    this.motes = []; // red sparks flying home
    this.later = []; // { t, fn } hits a beat after a blow
    this.swingN = 0;
    this.swordHits = 0;
    this.swingHits = [];
    this.castN = 0;
    this.shield = 0; // Woven Guard
    this.bshield = 0; // Bursting Shield
    this.bshieldT = 0;
    this.wispT = 0;
    this.lastHarm = new WeakMap(); // foe -> { magic, plan, melee }
    this.layer = null;
    this.installed = false;
    this.rollMul = 1;
    this.stillT = 0;
    this.mirror = false;
    this.skinN = 0;
    this.rally = 0;
    this.cd = Object.create(null);
  }

  r(id) {
    return this.cards?.rank?.(id) || 0;
  }

  get P() {
    return this.game.player;
  }

  ready(name) {
    return !(this.cd[name] > this.t);
  }

  cool(name, s) {
    this.cd[name] = this.t + s;
  }

  // ---------------------------------------------------------------- wiring

  install() {
    if (this.installed) return;
    this.installed = true;
    const g = this.game;
    const bus = g.bus;
    if (g.entities && !this.layer) {
      this.layer = new CardLayer(this);
      g.entities.add(this.layer);
    }
    bus?.on?.('spell_cast', (p) => this.onCast(p));
    bus?.on?.('spell_hit', (p) => this.onSpellHit(p));
    bus?.on?.('damage', (p) => this.onDamage(p));
    bus?.on?.('death', (p) => this.onDeath(p));
    bus?.on?.('item_used', (p) => this.onItem(p));
    bus?.on?.('blow_evaded', (p) => this.onEvaded(p));
    this.wrapMagic();
    g.stats?.addProvider?.('cards', (a) => this.statMods(a));
  }

  statMods(a) {
    if (a !== this.P) return null;
    const out = [];
    if (this.r('soul_shepherd_iron')) out.push({ id: 'card_iron', source: 'cards', label: 'Iron Hide (soul card)', kind: 'buff', add: { poise: 1 } });
    return out;
  }

  wrapMagic() {
    const m = this.game.magic;
    if (!m || m._cardWrapped) return;
    m._cardWrapped = true;
    const spawn = m.spawn.bind(m);
    const end = m.end.bind(m);
    m.spawn = (kind, init, plan, cast, index, emitting) => {
      const b = spawn(kind, init, plan, cast, index, emitting);
      try {
        if (b) this.onBody(b);
      } catch (err) {
        this.warn('spawn', err);
      }
      return b;
    };
    m.end = (b, why) => {
      const was = b && b.active && !b.ending;
      end(b, why);
      try {
        if (was) this.onBodyEnd(b, why);
      } catch (err) {
        this.warn('end', err);
      }
    };
  }

  warn(what, err) {
    if (this._warned?.has(what)) return;
    (this._warned ||= new Set()).add(what);
    console.warn(`[cards] ${what} failed`, err);
  }

  // ---------------------------------------------------------------- helpers

  isMine(a) {
    return !!a && (a === this.P || (a.type === 'projectile' && a.owner === this.P));
  }

  // A foe the cards and powers may strike: a boss, or a creature that fights (src/core/
  // foe_power.js isFoe) and is hostile to you or was provoked by you. Never a person: Lyra,
  // a villager, a guard or whoever walks with you can be harmed in this game, but a card
  // never chooses them (combat.canHarm says yes to them, so it is not asked here).
  foe(e) {
    const g = this.game;
    const P = this.P;
    if (!e || e === P || e.type !== 'actor' || e.removed || !e.isAlive?.()) return false;
    if (e.profile || e === g.companion || e.id === 'lyra' || !isFoe(e)) return false;
    if (e.boss) return e.mode === 'fight'; // never wakes a waiting boss
    try {
      return hostileTo(g, e, P) || hostileTo(g, P, e) || e.provokedBy === P;
    } catch {
      return false;
    }
  }

  foesNear(x, y, r, walls = true) {
    const out = [];
    const list = this.game.entities?.all?.() || [];
    for (const e of list) {
      if (!this.foe(e)) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > r + (e.radius || 5)) continue;
      if (walls && this.game.map && !canReach(this.game, { x, y, z: 0 }, e, x, y, {})) continue;
      out.push(e);
    }
    return out;
  }

  nearestFoe(x, y, r, not = null) {
    let best = null;
    let bd = Infinity;
    for (const e of this.foesNear(x, y, r)) {
      if (e === not) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  swingPower() {
    const c = this.game.combat;
    return c?.attackPower ? c.attackPower(this.P) : this.P?.atk || 6;
  }

  weavePower() {
    return this.game.magic?.powerOf?.(this.P) || 1;
  }

  hit(e, amount, opts = {}) {
    const g = this.game;
    if (!this.foe(e) || !(amount > 0)) return 0;
    try {
      return g.combat?.damage?.(this.P, e, amount, { kind: 'melee', knockback: 60, card: true, ...opts }) || 0;
    } catch (err) {
      this.warn('hit', err);
      return 0;
    }
  }

  status(e, id, opts = {}) {
    try {
      return this.game.magic?.status?.apply?.(e, id, { src: this.P, potency: 1, ...opts }) || null;
    } catch {
      return null;
    }
  }

  knock(e, fromX, fromY, power) {
    if (!e?.knock) return;
    const dx = e.x - fromX;
    const dy = e.y - fromY;
    const l = Math.hypot(dx, dy) || 1;
    const m = Math.max(0.3, e.mass || 1);
    e.knock.x += (dx / l) * power / m;
    e.knock.y += (dy / l) * power / m;
  }

  sfx(name, x, y, o = {}) {
    try {
      this.game.audio?.play?.(name, { x, y, ...o });
    } catch {
      /* sound is optional */
    }
  }

  puff(type, x, y, o) {
    try {
      this.game.particles?.emit?.(type, x, y, o);
    } catch {
      /* look is optional */
    }
  }

  flash(x, y, r, color, intensity = 0.6, duration = 0.25) {
    try {
      this.game.lighting?.flash?.({ x, y, r, color, intensity, duration });
    } catch {
      /* look is optional */
    }
  }

  say(x, y, text, color) {
    try {
      this.game.bubbles?.number?.(x, y, text, color, { kind: 'damage' });
    } catch {
      /* look is optional */
    }
  }

  zone(kind, x, y, r, life, extra = {}) {
    const z = { kind, x, y, r, t: 0, life, ...extra };
    this.zones.push(z);
    if (this.zones.length > 120) this.zones.shift();
    return z;
  }

  after(delay, fn) {
    this.later.push({ t: delay, fn });
  }

  // A weave's cast out again (echo, second charge, a fork to the side): the runtime's own
  // pending emission, free, as an echo twist does it.
  reEmit(cast, delay, mul, angleOff = 0) {
    const m = this.game.magic;
    const P = this.P;
    if (!m || !cast || !P) return false;
    const plan = cast.curPlan || cast.plan;
    if (!plan?.ok) return false;
    const clone = { ...cast, live: 0, total: 0, planted: true, cardEcho: true };
    if (angleOff) {
      const a = (cast.angle ?? Math.atan2((cast.aimY ?? P.y) - P.y, (cast.aimX ?? P.x) - P.x)) + angleOff;
      const d = Math.max(40, Math.hypot((cast.aimX ?? P.x) - P.x, (cast.aimY ?? P.y) - P.y));
      clone.aimX = P.x + Math.cos(a) * d;
      clone.aimY = P.y + Math.sin(a) * d;
      clone.target = null;
      clone.trackTarget = false;
    }
    m.pending.push({ t: delay, cast: clone, plan, mul: (cast.curMul || 1) * mul });
    return true;
  }

  bodiesOf(cast) {
    return (this.game.magic?.bodies || []).filter((b) => b.active && b.cast === cast);
  }

  // ---------------------------------------------------------------- the sword

  swingBoost(P, step, target) {
    this.swingHits.length = 0;
    const out = { mul: 1, crit: undefined, rangeMul: 1, arc: null, heavy: false, lunge: 0 };
    // Riposte: armed by a roll through a blow.
    if (this.r('riposte') && this.riposteUntil > this.t) {
      out.mul *= R(this.r('riposte'), N.riposte.mul);
      out.crit = true;
      out.heavy = true;
      out.lunge += 70;
      this.riposteUntil = 0;
      this.say(P.x, P.y - 30, 'Riposte!', '#ffd36a');
      this.sfx('card_riposte', P.x, P.y);
      this.flash(P.x, P.y - 10, 60, '#ffd36a', 0.8, 0.3);
    }
    // Momentum: out of a roll.
    if (this.r('momentum') && this.momentumUntil > this.t) {
      out.mul *= R(this.r('momentum'), N.momentum.mul);
      this.momentumUntil = 0;
      this.streak(P);
    }
    // The Fold Holds: the swing after a planted roll is a slam.
    if (this.foldSlam) {
      this.foldSlam = false;
      out.mul *= 1.8;
      out.heavy = true;
      this.zone('slam', P.x + P.facing.x * 14, P.y + P.facing.y * 14, 26, 0.35, { color: '#b8c8dc' });
      this.sfx('card_crack', P.x, P.y);
    }
    if (this.r('soul_shepherd_sweep')) out.rangeMul *= 1.5;
    // Lunging Opener: the first blow of a combo dashes in.
    const lr = this.r('lunge');
    if (lr && step === 0) {
      const t = target || this.nearestFoe(P.x + P.facing.x * 30, P.y + P.facing.y * 30, 50);
      if (t) {
        const d = Math.hypot(t.x - P.x, t.y - P.y);
        const go = Math.min(R(lr, N.lunge.dist), d - (t.radius || 5) - 10);
        if (go > 6) {
          const ux = (t.x - P.x) / d;
          const uy = (t.y - P.y) / d;
          const sx = P.x;
          const sy = P.y;
          for (let k = 0; k < go; k += 4) this.game.entities?.moveActor?.(P, ux * Math.min(4, go - k), uy * Math.min(4, go - k));
          P.faceToward?.(t.x, t.y);
          this.zone('afterimage', sx, sy, 6, 0.3, { x2: P.x, y2: P.y, color: '#9fd0ff' });
          this.puff('dust', sx, sy, { count: 6, speed: 30, life: 0.4 });
          this.sfx('dodge', P.x, P.y, { pitch: 1.3 });
        }
      }
    }
    return out;
  }

  // A foe in front within the Lunging Opener's dash (the sword turns to it, not to a tree).
  lungeTarget(P) {
    const lr = this.r('lunge');
    if (!lr) return null;
    const reach = R(lr, N.lunge.dist) + 20;
    const fx = P.facing?.x ?? 0;
    const fy = P.facing?.y ?? 1;
    let best = null;
    let bd = Infinity;
    for (const e of this.foesNear(P.x, P.y, reach)) {
      const dx = e.x - P.x;
      const dy = e.y - P.y;
      const d = Math.hypot(dx, dy) || 1;
      if ((dx * fx + dy * fy) / d < 0.5) continue;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  onSwing(P, step, target) {
    this.swingN++;
    const hits = this.swingHits.slice();
    const ender = step === COMBO.length - 1;
    const fx = P.facing?.x ?? 0;
    const fy = P.facing?.y ?? 1;
    const atk = this.swingPower();
    // Crescent Cut: every second or third swing throws light.
    const cr = this.r('crescent');
    if (cr && this.swingN % R(cr, N.crescent.every) === 0) {
      try {
        const p = this.game.combat?.shoot?.(P, P.x + fx * 120, P.y + fy * 120, 'bolt', { damageMul: R(cr, N.crescent.mul), lock: 0, speed: 230, range: 150 });
        if (p) p.cardCrescent = true;
      } catch (err) {
        this.warn('crescent', err);
      }
      this.puff('sparkle', P.x + fx * 10, P.y - 8 + fy * 6, { count: 5, color: '#fff1a8' });
    }
    // Enchanted Edge: a weave's essence on the blade.
    if (this.edgeLeft > 0) {
      this.edgeLeft--;
      const pal = this.edgePlan?.palette;
      this.zone('arc', P.x, P.y, 26, 0.22, { a: Math.atan2(fy, fx), color: pal?.glow || '#ff7aa8' });
      this.puff('magic', P.x + fx * 16, P.y - 8 + fy * 10, { count: 6, color: pal?.glow || '#ff7aa8' });
    }
    if (!ender) return;
    // --- the combo's third blow
    const wr = this.r('whirl');
    const sweep = this.r('soul_shepherd_sweep');
    if (wr || sweep) {
      const range = (wr ? R(wr, N.whirl.range) : 30) * (sweep ? 1.4 : 1);
      const mul = Math.max(wr ? R(wr, N.whirl.mul) : 0, sweep ? 1.2 : 0);
      for (const e of this.foesNear(P.x, P.y, range)) if (!hits.includes(e)) this.hit(e, atk * mul, { knockback: 160, heavy: true });
      this.zone('whirl', P.x, P.y, range, 0.3, { color: sweep ? '#b8c8dc' : '#ffb86b' });
      this.sfx('swing', P.x, P.y, { pitch: 0.7, volume: 1 });
    }
    const qr = this.r('quake');
    if (qr) {
      const len = R(qr, N.quake.len);
      const mul = R(qr, N.quake.mul);
      const sx = P.x;
      const sy = P.y;
      const done = new Set(hits);
      this.zone('crack', sx, sy, len, 0.7, { a: Math.atan2(fy, fx), color: '#e0a066', seed: this.swingN });
      this.sfx('card_crack', sx + fx * 20, sy + fy * 20);
      for (let i = 1; i <= 3; i++) {
        this.after(0.08 * i, () => {
          const cx = sx + fx * (len * i) / 3;
          const cy = sy + fy * (len * i) / 3;
          this.puff('stone_chip', cx, cy, { count: 5 });
          for (const e of this.foesNear(cx, cy, len / 3)) {
            if (done.has(e)) continue;
            done.add(e);
            this.hit(e, atk * mul, { knockback: 120, launch: 60, heavy: true });
          }
        });
      }
    }
    const sr = this.r('sunder');
    if (sr) {
      for (const e of hits) {
        e._sunderUntil = (this.game.combat?.t ?? 0) + R(sr, N.sunder.secs);
        e._sunderShow = this.t + R(sr, N.sunder.secs);
        this.say(e.x, e.y - 26, 'sundered', '#c9b08a');
      }
      if (hits.length) this.sfx('card_crack', hits[0].x, hits[0].y, { pitch: 1.4, volume: 0.6 });
    }
    const shr = this.r('shatter');
    if (shr) {
      for (const e of hits) {
        const st = this.game.magic?.status;
        const held = ['frozen', 'bound', 'reeling', 'stunned', 'rooted'].filter((id) => st?.has?.(e, id));
        if (!held.length) continue;
        for (const id of held) st.remove?.(e, id);
        this.hit(e, atk * COMBO[2].mul * (R(shr, N.shatter.mul) - 1), { heavy: true, knockback: 200 });
        this.puff('spark', e.x, e.y - 10, { count: 14, color: '#a8f0ff', speed: 90 });
        this.zone('shards', e.x, e.y, 22, 0.4, { color: '#a8f0ff' });
        this.say(e.x, e.y - 30, 'Shattered!', '#a8f0ff');
        this.sfx('card_crack', e.x, e.y, { pitch: 1.8 });
      }
    }
    // Soul cards on the ender.
    if (this.r('soul_varek_toll')) {
      this.zone('firering', P.x, P.y, 36, 3, { color: '#ff8a3d', tick: 0 });
      this.sfx('card_burst', P.x, P.y, { pitch: 1.3, volume: 0.6 });
    }
    if (this.r('soul_mother_glob')) {
      const tx = P.x + fx * 50;
      const ty = P.y + fy * 50;
      this.zone('glob', P.x, P.y, 26, 0.4, { x2: tx, y2: ty, color: '#9ee05a' });
      this.after(0.38, () => {
        this.puff('splash', tx, ty, { count: 12, colors: ['#9ee05a', '#4a2a5e'] });
        for (const e of this.foesNear(tx, ty, 26)) {
          this.hit(e, atk * 0.8, { kind: 'magic', damageType: 'poison', knockback: 40 });
          this.status(e, 'poisoned');
        }
        this.zone('puddle', tx, ty, 26, 1.2, { color: '#9ee05a' });
      });
    }
  }

  streak(P) {
    this.zone('streak', P.x, P.y, 10, 0.35, { color: '#9fffd0' });
    this.puff('dust', P.x, P.y, { count: 6, colors: ['#e8fff4', '#9fffd0'], speed: 40 });
  }

  // ---------------------------------------------------------------- the roll

  onRoll(P, dx, dy) {
    this.rolled = new Set();
    this.rollFrost = 0;
    this.rollMul = this.r('soul_stag_antler') ? 2 : 1;
    // Twin Roll: a second roll comes quickly.
    const tr = this.r('tworolls');
    if (tr) {
      if (!this.twinUsed || this.t - this.lastRollAt > ROLL.cooldown + 0.6) {
        P.dodgeCd = R(tr, N.tworolls.gap);
        this.twinUsed = true;
        this.puff('sparkle', P.x, P.y - 4, { count: 4, color: '#d8e6ff' });
      } else this.twinUsed = false;
    }
    this.lastRollAt = this.t;
    const wr = this.r('wardroll');
    if (wr) {
      this.zone('ward', P.x, P.y, R(wr, N.wardroll.r), R(wr, N.wardroll.secs), { color: '#8fe8ff' });
      this.sfx('card_shield', P.x, P.y, { volume: 0.6 });
    }
    if (this.r('soul_greyjaw_pack')) this.minion('wolf', P.x, P.y, { life: 2.6, dmg: this.swingPower() * 1.5, bites: 1, speed: 170 });
    const br = this.r('blink');
    if (br) {
      const sx = P.x;
      const sy = P.y;
      const dist = R(br, N.blink.dist) * this.rollMul;
      for (let k = 0; k < dist; k += 4) this.game.entities?.moveActor?.(P, dx * Math.min(4, dist - k), dy * Math.min(4, dist - k));
      this.zone('blink', sx, sy, 22, 0.45, { x2: P.x, y2: P.y, color: '#c8b8ff' });
      this.flash(sx, sy - 8, 50, '#c8b8ff', 0.8, 0.3);
      this.puff('magic', sx, sy - 6, { count: 12, color: '#c8b8ff', speed: 40 });
      this.puff('magic', P.x, P.y - 6, { count: 8, color: '#ffffff', speed: 30 });
      this.sfx('card_blink', P.x, P.y);
      for (const e of this.foesNear(sx, sy, 26)) this.status(e, 'stunned', { duration: R(br, N.blink.stun) });
      P.rollT = ROLL.time * 0.75; // the rest of the roll is the landing
    }
  }

  onRollStep(P, dt) {
    void dt;
    const cr = this.r('cutdash');
    const ant = this.r('soul_stag_antler');
    if (cr || ant) {
      for (const e of this.foesNear(P.x, P.y, (P.radius || 5) + 8, false)) {
        if (this.rolled.has(e)) continue;
        this.rolled.add(e);
        const mul = Math.max(cr ? R(cr, N.cutdash.mul) : 0, ant ? 0.6 : 0);
        this.hit(e, this.swingPower() * mul, { knockback: ant ? 260 : 90, launch: ant ? 90 : 0, dirX: P.rollDirX, dirY: P.rollDirY });
        this.puff('hit', e.x, e.y - 8, { count: 6 });
      }
    }
    const fr = this.r('froststeps');
    if (fr) {
      this.rollFrost -= Math.hypot(P.vel?.x || 0, P.vel?.y || 0) * dt + 8 * dt * 10;
      if (this.rollFrost <= 0) {
        this.rollFrost = 8;
        this.zone('frost', P.x, P.y, 9, R(fr, N.froststeps.secs), { color: '#bfefff', tick: 0 });
      }
    }
  }

  onRollEnd(P) {
    this.rollMul = 1;
    const mr = this.r('momentum');
    if (mr) this.momentumUntil = this.t + R(mr, N.momentum.window);
    // The Fold Holds: once every 4 s (a roll every 0.8 s must not make you untouchable).
    if (this.r('soul_shepherd_fold') && this.ready('fold')) {
      this.cool('fold', 4);
      this.foldUntil = this.t + 0.7;
      this.foldSlam = true;
      this.zone('iron', P.x, P.y, 14, 0.7, { follow: true, color: '#b8c8dc' });
      this.sfx('card_shield', P.x, P.y, { pitch: 0.6 });
    }
  }

  onEvaded(p) {
    const P = this.P;
    if (!p || p.target !== P || !this.r('riposte')) return;
    const src = p.source?.type === 'projectile' ? p.source.owner : p.source;
    if (!src || src === P) return;
    if (this.riposteUntil > this.t) return;
    this.riposteUntil = this.t + R(this.r('riposte'), N.riposte.window);
    this.flash(P.x, P.y - 10, 40, '#ffd36a', 0.7, 0.25);
    this.puff('sparkle', P.x, P.y - 12, { count: 8, color: '#ffd36a' });
    this.sfx('card_riposte', P.x, P.y, { pitch: 0.8, volume: 0.6 });
  }

  // ---------------------------------------------------------------- the Weave

  onCast(p) {
    const P = this.P;
    if (!p || p.caster !== P) return;
    const cast = p.cast;
    const plan = p.plan;
    this.castN++;
    this._lastCastPlan = plan;
    const held = !!p.held;
    // Spellblade: the loaded hands.
    if (this.loaded && cast) {
      this.loaded = false;
      const size = R(this.r('spellblade') || 1, N.spellblade.size);
      try {
        const m = this.game.magic;
        const cost = p.chargeK > 0 && m.chargedCost ? m.chargedCost(P, plan, p.chargeK) : m.costOf?.(P, plan) || 0;
        if (cost > 0) m.restoreMana(cost);
      } catch (err) {
        this.warn('spellblade', err);
      }
      for (const b of this.bodiesOf(cast)) {
        b.r *= size;
        b.dmg *= size;
        if (b.r1) b.r1 *= size;
      }
      cast.cardSize = size;
      this.say(P.x, P.y - 32, 'Spellblade!', '#b28cff');
      this.sfx('card_pick', P.x, P.y, { pitch: 0.8, volume: 0.6 });
    }
    // Momentum (weave side).
    if (this.r('momentum') && this.momentumUntil > this.t && cast) {
      this.momentumUntil = 0;
      const mul = R(this.r('momentum'), N.momentum.mul);
      for (const b of this.bodiesOf(cast)) b.dmg *= mul;
      cast.cardMul = (cast.cardMul || 1) * mul;
      this.streak(P);
    }
    // Woven Guard.
    const wg = this.r('weaveward');
    if (wg) {
      const a = R(wg, N.weaveward.shield);
      this.shield = Math.min(a * 3, this.shield + a);
      this.sfx('card_shield', P.x, P.y, { volume: 0.4, pitch: 1.4 });
    }
    // Enchanted Edge.
    const er = this.r('edge');
    if (er) {
      this.edgeLeft = R(er, N.edge.swings);
      this.edgePlan = plan;
    }
    if (!cast || held) return;
    // Echoing Weave.
    const ec = this.r('echo');
    if (ec && this.castN % R(ec, N.echo.every) === 0) {
      this.reEmit(cast, 0.5, R(ec, N.echo.mul));
      this.zone('echo', P.x, P.y, 16, 0.6, { color: plan?.palette?.glow || '#8fd8ff' });
    }
    // Second Charge.
    const sc = this.r('second');
    if (sc && p.chargeK >= 0.99) {
      this.reEmit(cast, 0.28, R(sc, N.second.mul));
      this.say(P.x, P.y - 30, 'Twice!', '#ffe27a');
    }
    // Forked Weave.
    const fk = this.r('fork');
    if (fk) {
      const s = R(fk, N.fork.spread);
      this.reEmit(cast, 0.06, R(fk, N.fork.mul), s);
      this.reEmit(cast, 0.06, R(fk, N.fork.mul), -s);
    }
    // Essence Fusion: two essences within 3 s.
    if (this.r('fusion')) {
      const ess = (plan?.essences || []).filter((e) => e !== 'raw').sort().join('+') || 'raw';
      if (this.lastEss && this.lastEss !== ess && this.t - this.lastEssAt <= 3) {
        this.fuseCast = cast;
        this.fusePrev = this.lastPlan;
        this.say(P.x, P.y - 30, 'Fusing…', '#ff9ad8');
      }
      this.lastEss = ess;
      this.lastEssAt = this.t;
      this.lastPlan = plan;
    }
  }

  onBody(b) {
    const P = this.P;
    if (!P || b.owner !== P || b.kind !== 'projectile' || !PROJ_MODES.has(b.mode)) return;
    const sk = this.r('seeker');
    if (sk) {
      b.homing = Math.max(b.homing || 0, R(sk, N.seeker.homing));
      if (!b.target) b.target = this.nearestFoe(b.x, b.y, 170);
    }
    if (this.r('soul_stag_wind') && !b._wind) {
      b._wind = true;
      b.vx *= 2;
      b.vy *= 2;
      b.speed *= 2;
      b.life *= 0.6;
    }
  }

  onBodyEnd(b, why) {
    const P = this.P;
    if (!P || b.owner !== P || b.kind !== 'projectile' || !PROJ_MODES.has(b.mode)) return;
    const lr = this.r('linger');
    if (lr && (why === 'hit' || why === 'wall' || why === 'expire') && !b._lingered) {
      b._lingered = true;
      const m = this.game.magic;
      const p = m.patch?.(b, b.x, b.y, 18, 'linger');
      if (p) p.life = R(lr, N.linger.secs);
    }
  }

  onSpellHit(p) {
    const P = this.P;
    if (!p || p.caster !== P || !p.target || p.tick) return;
    const t = p.target;
    const b = p.body;
    // Essence Fusion lands.
    if (this.fuseCast && b?.cast === this.fuseCast) {
      const prev = this.fusePrev;
      this.fuseCast = null;
      const fr = this.r('fusion') || 1;
      const r = R(fr, N.fusion.r);
      const amount = (b.dmg || 8) * R(fr, N.fusion.mul);
      const types = [...(p.plan?.dmgTypes || []), ...(prev?.dmgTypes || [])];
      for (const e of this.foesNear(t.x, t.y, r)) {
        this.hit(e, amount, { kind: 'magic', magic: true, damageTypes: types.length ? types.map((x) => ({ type: x.type, share: 1 / types.length })) : null, knockback: 120, heavy: true });
        for (const st of [...(p.plan?.statuses || []), ...(prev?.statuses || [])].slice(0, 2)) this.status(e, st.id);
      }
      this.zone('fusion', t.x, t.y, r, 0.5, { color: p.plan?.palette?.glow || '#ff9ad8', color2: prev?.palette?.glow || '#ffffff' });
      this.flash(t.x, t.y - 8, r * 1.6, '#ff9ad8', 0.9, 0.35);
      this.say(t.x, t.y - 34, 'Fusion!', '#ff9ad8');
      this.sfx('card_burst', t.x, t.y, { pitch: 1.2 });
    }
    if (this.r('soul_varek_brand')) this.status(t, 'burning');
    if (this.r('soul_lake_tide') && b?.cast) {
      const ax = b.cast.aimX ?? b.x;
      const ay = b.cast.aimY ?? b.y;
      this.knock(t, t.x + (t.x - ax), t.y + (t.y - ay), 140);
      this.puff('splash', t.x, t.y, { count: 6 });
    }
    if (this.r('soul_stag_wind') && b) this.knock(t, b.x - (b.vx || 0) * 0.05, b.y - (b.vy || 0) * 0.05, 120);
    if (this.r('soul_storm_chain') && !p._chained) {
      const e2 = this.nearestFoe(t.x, t.y, 70, t);
      if (e2) {
        this.hit(e2, (p.amount || 4) * 0.5, { kind: 'magic', magic: true, damageType: 'storm', knockback: 30 });
        this.zone('bolt', t.x, t.y, 4, 0.25, { x2: e2.x, y2: e2.y, color: '#ffe45c' });
      }
    }
  }

  // ---------------------------------------------------------------- the bus

  onDamage(p) {
    const P = this.P;
    if (!p || !P) return;
    const src = p.source?.type === 'projectile' ? p.source.owner : p.source;
    // The player's blows on foes.
    if (src === P && p.target !== P && p.amount > 0) {
      const t = p.target;
      this.lastHarm.set(t, { magic: !!p.magic, melee: p.kind === 'melee', plan: p.magic ? this.lastPlanOf(p) : null, t: this.t });
      if (p.kind === 'melee' && !p.dot) {
        if (!this.swingHits.includes(t)) this.swingHits.push(t);
        this.swordHits++;
        const sb = this.r('spellblade');
        if (sb && !this.loaded && this.swordHits % R(sb, N.spellblade.hits) === 0) {
          this.loaded = true;
          this.sfx('magic', P.x, P.y, { volume: 0.4 });
        }
        if (this.edgeLeft > 0 && this.edgePlan) {
          const st = this.edgePlan.statuses?.[0]?.id || ESSENCE_STATUS[this.edgePlan.essences?.find((e) => ESSENCE_STATUS[e])];
          if (st) this.status(t, st);
        }
        if (this.r('soul_greyjaw_rend') && !p.card) {
          const per = p.amount / 9;
          for (let i = 1; i <= 3; i++) this.after(i, () => t.isAlive?.() && this.hit(t, per, { dot: true, knockback: 0, kind: 'bleed' }));
          this.puff('blood', t.x, t.y - 8, { count: 4 });
        }
        if (this.r('soul_storm_bolt') && !p.card && this.swordHits % 3 === 0) {
          this.hit(t, this.swingPower() * 1.2, { kind: 'magic', magic: true, damageType: 'storm', heavy: true });
          this.zone('lightning', t.x, t.y, 10, 0.3, { color: '#ffe45c' });
          this.flash(t.x, t.y - 20, 70, '#ffe45c', 0.9, 0.2);
          this.sfx('bolt_hit', t.x, t.y, { pitch: 0.7 });
        }
      }
      return;
    }
    // Blows on the player.
    if (p.target !== P || !(p.amount > 0) || p.dot) return;
    const near = src && src.type === 'actor' && src !== P && Math.hypot(src.x - P.x, src.y - P.y) <= 44;
    const sp = this.r('spikes');
    if (sp && near && this.foe(src)) {
      this.hit(src, p.amount * R(sp, N.spikes.mul), { kind: 'thorns', knockback: 50, noStagger: true });
      this.zone('thorns', P.x, P.y, 14, 0.3, { color: '#a0e07a' });
    }
    if (this.r('soul_stag_rime') && src && this.foe(src)) {
      this.status(src, 'chilled');
      this.puff('sparkle', src.x, src.y - 10, { count: 4, color: '#bfefff' });
    }
    const frac = P.hp / Math.max(1, P.maxHp);
    const before = (P.hp + p.amount) / Math.max(1, P.maxHp);
    const eh = this.r('emberheart');
    if (eh && frac < 1 / 3 && before >= 1 / 3 && this.ready('ember')) {
      this.cool('ember', R(eh, N.emberheart.cd));
      for (const e of this.foesNear(P.x, P.y, 52)) {
        this.hit(e, R(eh, N.emberheart.mul), { kind: 'magic', magic: true, damageType: 'fire', knockback: 160 });
        this.status(e, 'burning');
      }
      this.zone('nova', P.x, P.y, 52, 0.5, { color: '#ff7a4a' });
      this.flash(P.x, P.y - 8, 90, '#ff7a4a', 0.9, 0.4);
      this.sfx('card_burst', P.x, P.y);
    }
    if (this.r('soul_greyjaw_howl') && frac < 0.5 && this.ready('howl')) {
      this.cool('howl', 20);
      for (const e of this.foesNear(P.x, P.y, 72)) {
        this.status(e, 'reeling', { duration: 2 });
        this.knock(e, P.x, P.y, 150);
      }
      this.zone('howl', P.x, P.y, 72, 0.6, { color: '#9fb4d8' });
      this.say(P.x, P.y - 34, 'Howl!', '#9fb4d8');
      this.sfx('card_burst', P.x, P.y, { pitch: 0.6 });
    }
  }

  lastPlanOf(p) {
    return p.weave?.plan || this.game.magic?._lastHitPlan || null;
  }

  onDeath(p) {
    const P = this.P;
    const e = p?.entity;
    if (!P || !e || e === P) return;
    const k = p.killer?.type === 'projectile' ? p.killer.owner : p.killer;
    const last = this.lastHarm.get(e);
    if (k !== P && !(last && this.t - last.t < 2)) return;
    const hr = this.r('reaper');
    if (hr) this.motes.push({ x: e.x, y: e.y - 10, heal: P.maxHp * R(hr, N.reaper.heal), t: 0 });
    if (last?.magic) {
      const ov = this.r('overflow');
      const plan = this._lastCastPlan;
      if (ov && plan) {
        try {
          const m = this.game.magic;
          m.restoreMana((m.costOf?.(P, plan) || 0) * R(ov, N.overflow.mana));
          m.weaveReady?.delete?.(plan.key);
        } catch (err) {
          this.warn('overflow', err);
        }
        this.puff('magic', e.x, e.y - 10, { count: 10, color: '#6fc8ff', speed: 30 });
        this.say(P.x, P.y - 30, 'Overflow', '#6fc8ff');
      }
      if (this.r('soul_mother_brood')) for (let i = 0; i < 2; i++) this.minion('slime', e.x + (i ? 8 : -8), e.y, { life: 10, dmg: this.swingPower() * 0.5, bites: 99, speed: 70, gap: 1 });
    } else if (last?.melee && this.r('soul_warden_bones')) this.minion('skeleton', e.x, e.y, { life: 20, dmg: this.swingPower() * 0.7, bites: 999, speed: 60, gap: 1.2 });
    if (this.r('soul_varek_rally') && this.game.bosses?.active !== undefined) {
      this.rally = Math.min(3, (this.rally || 0) + 1);
      try {
        this.game.stats?.addModifier?.(P, { id: 'card_rally', source: 'cards', label: 'Hill-Chief\'s Rally', kind: 'buff', pct: { swing: 0.12 * this.rally }, t: 10 });
        this.game.combat?.heal?.(P, P, 6);
      } catch (err) {
        this.warn('rally', err);
      }
      this.say(P.x, P.y - 30, `Rally ${this.rally}`, '#ff8a3d');
    }
  }

  onItem(p) {
    const P = this.P;
    if (!p || p.actor !== P) return;
    const def = this.game.items?.def?.(p.itemId);
    const potion = /potion|draught/i.test(p.itemId || '') || def?.type === 'potion';
    const kr = this.r('kindled');
    if (!kr || !potion) return;
    const r = R(kr, N.kindled.r);
    for (const e of this.foesNear(P.x, P.y, r)) {
      this.hit(e, R(kr, N.kindled.mul), { kind: 'magic', magic: true, damageType: 'fire', knockback: 120 });
      this.status(e, 'burning');
    }
    this.zone('nova', P.x, P.y, r, 0.5, { color: '#ffb05c' });
    this.sfx('card_burst', P.x, P.y, { pitch: 1.4, volume: 0.6 });
  }

  // ---------------------------------------------------------------- blows on the player

  // What still lands, from a blow of `dealt` (after armour, the blow cap and any weave ward).
  absorb(P, dealt, source, opts = {}) {
    if (P !== this.P || !(dealt > 0)) return dealt;
    const src = source?.type === 'projectile' ? source.owner : source;
    let d = dealt;
    if (this.r('soul_lake_mirror') && this.mirror && !opts.dot) {
      this.mirror = false;
      this.stillT = 0;
      this.zone('ripple', P.x, P.y, 26, 0.5, { color: '#6fc8ff' });
      this.sfx('splash', P.x, P.y);
      return 0;
    }
    if (this.foldUntil > this.t && !opts.dot) {
      this.puff('spark', P.x, P.y - 10, { count: 6, color: '#b8c8dc' });
      return 0;
    }
    if (this.r('soul_warden_shield') && src && src !== P && !opts.dot) {
      const fx = P.facing?.x ?? 0;
      const fy = P.facing?.y ?? 1;
      const dx = src.x - P.x;
      const dy = src.y - P.y;
      const l = Math.hypot(dx, dy) || 1;
      if ((dx * fx + dy * fy) / l > 0.3) {
        d *= 0.5;
        this.zone('shieldflash', P.x, P.y, 14, 0.25, { a: Math.atan2(fy, fx), color: '#7fb2ff' });
      }
    }
    if (this.r('soul_mother_skin') && !opts.dot) {
      this.skinN++;
      if (this.skinN % 3 === 0) {
        d *= 0.5;
        if (src && this.foe(src)) this.knock(src, P.x, P.y, 160);
        this.zone('jelly', P.x, P.y, 16, 0.35, { color: '#e46aa0' });
      }
    }
    for (const z of this.zones) {
      if (z.kind === 'ward' && Math.hypot(P.x - z.x, P.y - z.y) <= z.r) {
        d *= 0.5;
        z.hitT = this.t;
        break;
      }
    }
    if (this.r('soul_shepherd_iron')) d = Math.max(1, d - 4);
    if (this.tempShield > 0 && this.tempUntil > this.t && d > 0) {
      const took = Math.min(this.tempShield, d);
      this.tempShield -= took;
      d -= took;
      this.puff('sparkle', P.x, P.y - 10, { count: 4, color: '#7fb2ff' });
    }
    if (this.shield > 0 && d > 0) {
      const took = Math.min(this.shield, d);
      this.shield -= took;
      d -= took;
      this.puff('sparkle', P.x, P.y - 10, { count: 4, color: '#a9c8ff' });
    }
    if (this.bshield > 0 && d > 0) {
      const took = Math.min(this.bshield, d);
      this.bshield -= took;
      d -= took;
      if (this.bshield <= 0.01) this.burstShield();
    }
    d = Math.max(0, Math.round(d));
    const sw = this.r('secondwind');
    if (sw && d >= P.hp && P.hp > 1 && this.ready('wind')) {
      this.cool('wind', R(sw, N.secondwind.cd));
      d = Math.max(0, Math.ceil(P.hp) - 1);
      const heal = (P.maxHp * R(sw, N.secondwind.heal)) / 6;
      for (let i = 1; i <= 6; i++) this.after(i * 0.5, () => P.isAlive?.() && this.game.combat?.heal?.(P, P, heal));
      for (const e of this.foesNear(P.x, P.y, 64, false)) this.knock(e, P.x, P.y, 260);
      this.zone('nova', P.x, P.y, 64, 0.6, { color: '#ffef9a' });
      this.flash(P.x, P.y - 10, 110, '#ffef9a', 1, 0.5);
      this.say(P.x, P.y - 36, 'Second wind!', '#ffef9a');
      this.sfx('card_burst', P.x, P.y, { pitch: 1.6 });
      this.game.hitStop = Math.max(this.game.hitStop || 0, 0.15);
    }
    return d;
  }

  burstShield() {
    const P = this.P;
    const br = this.r('burstshield') || 1;
    this.bshield = 0;
    this.bshieldT = R(br, N.burstshield.every);
    for (const e of this.foesNear(P.x, P.y, 50)) {
      this.hit(e, R(br, N.burstshield.blast), { kind: 'magic', magic: true, knockback: 220 });
    }
    this.zone('nova', P.x, P.y, 50, 0.45, { color: '#9fd8ff' });
    this.sfx('card_burst', P.x, P.y, { pitch: 1.2 });
  }

  // The player's own blows: armour ignored by the Warden's gravelight.
  outgoing(P, target, opts = {}) {
    if (P !== this.P) return null;
    if (this.r('soul_warden_dark') && opts.magic) return { ignoreArmor: true };
    return null;
  }

  // ---------------------------------------------------------------- the frame

  minion(kind, x, y, o) {
    this.minions.push({ kind, x, y, z: 0, t: 0, life: o.life, dmg: o.dmg, bites: o.bites, speed: o.speed, gap: o.gap || 1, cd: 0.25, target: null, face: 1 });
    this.puff('smoke', x, y, { count: 4 });
  }

  update(dt) {
    const g = this.game;
    const P = this.P;
    this.t += dt;
    if (this.layer) {
      const c = g.camera;
      if (c && Number.isFinite(c.x)) {
        this.layer.x = c.x + (c.vw || 0) / 2;
        this.layer.y = c.y + (c.vh || 0) / 2;
      } else if (P) {
        this.layer.x = P.x;
        this.layer.y = P.y;
      }
    }
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i];
      l.t -= dt;
      if (l.t > 0) continue;
      this.later.splice(i, 1);
      try {
        l.fn();
      } catch (err) {
        this.warn('later', err);
      }
    }
    if (!P) return;
    this.updateZones(dt);
    this.updateMinions(dt);
    this.updateMotes(dt);
    // Bursting Shield forms.
    const br = this.r('burstshield');
    if (br && this.bshield <= 0) {
      this.bshieldT -= dt;
      if (this.bshieldT <= 0) {
        this.bshield = R(br, N.burstshield.shield);
        this.sfx('card_shield', P.x, P.y);
      }
    }
    // Guardian Wisp.
    const wr = this.r('wisp');
    if (wr) {
      this.wispT = Math.max(0, this.wispT - dt);
      if (this.wispT <= 0 && this.catchShot(P, 34)) this.wispT = R(wr, N.wisp.every);
    }
    // Still Water.
    if (this.r('soul_lake_mirror')) {
      const moving = P.rolling || Math.hypot(P.vel?.x || 0, P.vel?.y || 0) > 6 || P.state === 'attack';
      this.stillT = moving ? 0 : this.stillT + dt;
      if (!this.mirror && this.stillT >= 1) {
        this.mirror = true;
        this.zone('ripple', P.x, P.y, 20, 0.5, { color: '#6fc8ff' });
      }
      if (moving && this.mirror && P.rolling) this.mirror = false;
    }
    // The Hum.
    if (this.r('soul_lake_song') && this.ready('hum')) {
      this.cool('hum', 8);
      for (const e of this.foesNear(P.x, P.y, 60)) {
        this.status(e, 'soaked');
        this.status(e, 'slowed');
      }
      g.combat?.heal?.(P, P, 4);
      this.zone('hum', P.x, P.y, 60, 0.8, { color: '#6fc8ff' });
    }
    // Thundercrown.
    if (this.r('soul_storm_crown') && this.ready('crown')) {
      const e = this.nearestFoe(P.x, P.y, 90);
      if (e) {
        this.cool('crown', 3);
        this.hit(e, this.swingPower() * 0.8 * Math.max(1, Math.sqrt(this.weavePower())), { kind: 'magic', magic: true, damageType: 'storm', knockback: 40 });
        this.zone('bolt', P.x, P.y - 22, 4, 0.25, { x2: e.x, y2: e.y - 8, color: '#ffe45c' });
        this.sfx('bolt_hit', e.x, e.y, { volume: 0.5 });
      }
    }
    if (this.rally > 0 && !g.stats?.getModifier?.(P, 'card_rally')) this.rally = 0;
  }

  // Wisp and ward ring: an enemy arrow, bolt or glob in reach is stopped.
  catchShot(at, r) {
    const m = this.game.magic;
    const P = this.P;
    for (const p of m?.shots || []) {
      if (p.removed || p.state !== 'fly' || !p.owner || p.owner === P) continue;
      if (!this.foe(p.owner)) continue;
      if (Math.hypot(p.x - at.x, p.y - at.y) > r) continue;
      p.state = 'spent';
      p.stateT = 0;
      this.game.entities?.remove?.(p);
      this.puff('sparkle', p.x, p.y - 6, { count: 8, color: '#e8f4ff' });
      this.sfx('card_shield', p.x, p.y, { pitch: 1.8, volume: 0.5 });
      return true;
    }
    for (const h of m?.hazards || []) {
      if (h.done || h.removed || (h.kind !== 'glob' && h.kind !== 'bubble') || h.delay > 0 || (h.z || 0) > 26) continue;
      if (!h.owner || h.owner === P || Math.hypot(h.x - at.x, h.y - at.y) > r) continue;
      try {
        h.end?.();
      } catch {
        /* the hazard ends on its own */
      }
      this.puff('sparkle', h.x, h.y - 6, { count: 8, color: '#e8f4ff' });
      return true;
    }
    return false;
  }

  updateZones(dt) {
    const P = this.P;
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t += dt;
      if (z.follow) {
        z.x = P.x;
        z.y = P.y;
      }
      if (z.kind === 'ward') {
        // Shots that fly into the ring stop.
        this.catchShot(z, z.r);
      } else if (z.kind === 'frost' || z.kind === 'firering') {
        z.tick -= dt;
        if (z.tick <= 0) {
          z.tick = 0.5;
          for (const e of this.foesNear(z.x, z.y, z.r)) {
            if (z.kind === 'frost') this.status(e, 'chilled');
            else {
              this.status(e, 'burning');
              this.hit(e, this.swingPower() * 0.3, { kind: 'magic', magic: true, damageType: 'fire', dot: true, knockback: 0 });
            }
          }
        }
      }
      if (z.t >= z.life) this.zones.splice(i, 1);
    }
  }

  updateMinions(dt) {
    const g = this.game;
    for (let i = this.minions.length - 1; i >= 0; i--) {
      const m = this.minions[i];
      m.t += dt;
      m.cd -= dt;
      if (m.t >= m.life || m.bites <= 0) {
        this.puff('smoke', m.x, m.y, { count: 3 });
        this.minions.splice(i, 1);
        continue;
      }
      if (!m.target || !this.foe(m.target)) m.target = this.nearestFoe(m.x, m.y, 150);
      const t = m.target;
      if (!t) continue;
      const dx = t.x - m.x;
      const dy = t.y - m.y;
      const d = Math.hypot(dx, dy) || 1;
      if (Math.abs(dx) > 1) m.face = dx < 0 ? -1 : 1;
      if (d > 12) {
        const s = Math.min(d - 10, m.speed * dt);
        m.x += (dx / d) * s;
        m.y += (dy / d) * s;
        m.z = m.kind === 'slime' ? Math.abs(Math.sin(m.t * 9)) * 4 : 0;
      } else if (m.cd <= 0) {
        m.cd = m.gap;
        m.bites--;
        this.hit(t, m.dmg, { knockback: 80 });
        this.puff('hit', t.x, t.y - 8, { count: 5 });
        try {
          g.audio?.play?.(m.kind === 'wolf' ? 'hit' : 'swing', { x: t.x, y: t.y, pitch: m.kind === 'slime' ? 1.5 : 0.8 });
        } catch {
          /* sound is optional */
        }
      }
    }
  }

  updateMotes(dt) {
    const P = this.P;
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const o = this.motes[i];
      o.t += dt;
      const dx = P.x - o.x;
      const dy = P.y - 10 - o.y;
      const d = Math.hypot(dx, dy);
      const sp = 60 + o.t * 260;
      if (d <= sp * dt + 4) {
        this.game.combat?.heal?.(P, P, o.heal);
        this.puff('heal', P.x, P.y - 10, { count: 6, color: '#ff6b7a' });
        this.motes.splice(i, 1);
        continue;
      }
      o.x += (dx / d) * sp * dt;
      o.y += (dy / d) * sp * dt;
    }
  }

  // ---------------------------------------------------------------- drawing

  drawGround(ctx, ox, oy, time) {
    for (const z of this.zones) {
      const k = z.life > 0 ? z.t / z.life : 1;
      const fade = Math.max(0, 1 - k);
      const x = Math.round(z.x - ox);
      const y = Math.round(z.y - oy);
      ctx.save();
      switch (z.kind) {
        case 'ward':
        case 'windring': {
          ctx.globalAlpha = 0.25 * fade + (z.hitT && this.t - z.hitT < 0.2 ? 0.3 : 0);
          ctx.fillStyle = z.color;
          ellipse(ctx, x, y, z.r, z.r * 0.5);
          ctx.fill();
          ctx.globalAlpha = 0.8 * Math.min(1, fade * 3);
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 1;
          ellipse(ctx, x, y, z.r, z.r * 0.5);
          ctx.stroke();
          break;
        }
        case 'frost':
          ctx.globalAlpha = 0.55 * fade;
          ctx.fillStyle = z.color;
          ellipse(ctx, x, y, z.r, z.r * 0.45);
          ctx.fill();
          break;
        case 'firering': {
          ctx.globalAlpha = 0.6 * Math.min(1, fade * 2);
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 2;
          ellipse(ctx, x, y, z.r, z.r * 0.5);
          ctx.stroke();
          ctx.fillStyle = '#ffe08a';
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * TAU + time * 0.8;
            const fy = Math.sin(time * 14 + i) * 2;
            ctx.fillRect(Math.round(x + Math.cos(a) * z.r) - 1, Math.round(y + Math.sin(a) * z.r * 0.5 - 2 + fy), 2, 3);
          }
          break;
        }
        case 'crack': {
          ctx.globalAlpha = 0.85 * fade;
          ctx.strokeStyle = '#3a2516';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          const n = 7;
          for (let i = 1; i <= n; i++) {
            const d = (z.r * i) / n;
            const j = ((((z.seed || 1) * 9301 + i * 49297) % 233280) / 233280 - 0.5) * 8;
            ctx.lineTo(x + Math.cos(z.a) * d - Math.sin(z.a) * j, y + Math.sin(z.a) * d + Math.cos(z.a) * j);
          }
          ctx.stroke();
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 1;
          ctx.stroke();
          break;
        }
        case 'puddle':
          ctx.globalAlpha = 0.4 * fade;
          ctx.fillStyle = z.color;
          ellipse(ctx, x, y, z.r, z.r * 0.45);
          ctx.fill();
          break;
        case 'whirl':
        case 'nova':
        case 'hum':
        case 'howl':
        case 'ripple':
        case 'fusion': {
          const rr = z.r * (0.4 + 0.6 * k);
          ctx.globalAlpha = 0.7 * fade;
          ctx.strokeStyle = z.color;
          ctx.lineWidth = z.kind === 'whirl' ? 3 : 2;
          ellipse(ctx, x, y, rr, rr * 0.5);
          ctx.stroke();
          if (z.color2) {
            ctx.strokeStyle = z.color2;
            ellipse(ctx, x, y, rr * 0.7, rr * 0.35);
            ctx.stroke();
          }
          ctx.globalAlpha = 0.18 * fade;
          ctx.fillStyle = z.color;
          ellipse(ctx, x, y, rr, rr * 0.5);
          ctx.fill();
          break;
        }
        default:
          break;
      }
      ctx.restore();
    }
  }

  drawOver(ctx, ox, oy, time) {
    const P = this.P;
    if (!P) return;
    const px = Math.round(P.x - ox);
    const py = Math.round(P.y - oy);
    ctx.save();
    for (const z of this.zones) {
      const k = z.life > 0 ? z.t / z.life : 1;
      const fade = Math.max(0, 1 - k);
      const x = Math.round(z.x - ox);
      const y = Math.round(z.y - oy);
      switch (z.kind) {
        case 'afterimage':
        case 'blink':
        case 'streak': {
          ctx.globalAlpha = 0.6 * fade;
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x, y - 8);
          ctx.lineTo(Math.round((z.x2 ?? z.x + 1) - ox), Math.round((z.y2 ?? z.y) - oy) - 8);
          ctx.stroke();
          if (z.kind === 'blink') {
            ctx.fillStyle = z.color;
            ellipse(ctx, x, y - 8, 8 * fade + 2, 12 * fade + 2);
            ctx.fill();
          }
          break;
        }
        case 'bolt':
        case 'lightning': {
          ctx.globalAlpha = fade;
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          const x1 = z.kind === 'lightning' ? x : x;
          const y1 = z.kind === 'lightning' ? y - 90 : y;
          const x2 = z.kind === 'lightning' ? x : Math.round(z.x2 - ox);
          const y2 = z.kind === 'lightning' ? y - 6 : Math.round(z.y2 - oy);
          ctx.moveTo(x1, y1);
          for (let i = 1; i < 6; i++) {
            const f = i / 6;
            ctx.lineTo(x1 + (x2 - x1) * f + Math.sin(time * 60 + i * 7) * 4, y1 + (y2 - y1) * f);
          }
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.stroke();
          break;
        }
        case 'arc': {
          ctx.globalAlpha = 0.85 * fade;
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y - 8, z.r, z.a - 1, z.a + 1);
          ctx.stroke();
          break;
        }
        case 'glob': {
          const f = Math.min(1, k * 1.05);
          const gx = z.x + (z.x2 - z.x) * f - ox;
          const gy = z.y + (z.y2 - z.y) * f - oy - Math.sin(f * Math.PI) * 26;
          ctx.globalAlpha = 1;
          ctx.fillStyle = z.color;
          ellipse(ctx, Math.round(gx), Math.round(gy) - 6, 4, 4);
          ctx.fill();
          break;
        }
        case 'shards':
        case 'thorns':
        case 'jelly':
        case 'shieldflash':
        case 'echo':
        case 'iron':
        case 'slam': {
          ctx.globalAlpha = 0.8 * fade;
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 2;
          if (z.kind === 'shieldflash') {
            ctx.beginPath();
            ctx.arc(x, y - 8, z.r, z.a - 0.9, z.a + 0.9);
            ctx.stroke();
          } else if (z.kind === 'thorns' || z.kind === 'shards') {
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * TAU;
              const r1 = z.r * (0.5 + 0.6 * k);
              ctx.beginPath();
              ctx.moveTo(x + Math.cos(a) * r1 * 0.5, y - 8 + Math.sin(a) * r1 * 0.5);
              ctx.lineTo(x + Math.cos(a) * r1, y - 8 + Math.sin(a) * r1);
              ctx.stroke();
            }
          } else {
            ellipse(ctx, x, y - 8, z.r * (0.6 + 0.4 * k), z.r * (0.9 + 0.3 * k));
            ctx.stroke();
          }
          break;
        }
        default:
          break;
      }
    }
    // Shields round the player.
    if (!(this.tempUntil > this.t)) this.tempShield = 0;
    const sh = this.shield + this.bshield + (this.tempShield || 0);
    if (sh > 0) {
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(time * 6);
      ctx.strokeStyle = this.bshield > 0 ? '#9fd8ff' : '#a9c8ff';
      ctx.lineWidth = 1 + Math.min(2, sh / 12);
      ellipse(ctx, px, py - 9, 11, 14);
      ctx.stroke();
    }
    if (this.mirror) {
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#6fc8ff';
      ctx.lineWidth = 1;
      ellipse(ctx, px, py, 12 + Math.sin(time * 4) * 2, 5);
      ctx.stroke();
    }
    if (this.riposteUntil > this.t) {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 20);
      ctx.fillStyle = '#ffd36a';
      ctx.fillRect(px + 6, py - 20, 2, 6);
      ctx.fillRect(px + 4, py - 16, 6, 2);
    }
    if (this.loaded) {
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#b28cff';
      for (let i = 0; i < 3; i++) {
        const a = time * 4 + (i * TAU) / 3;
        ctx.fillRect(Math.round(px + Math.cos(a) * 9) - 1, Math.round(py - 10 + Math.sin(a) * 4) - 1, 2, 2);
      }
    }
    if (this.r('wisp')) {
      const a = time * 2.6;
      const ready = this.wispT <= 0;
      ctx.globalAlpha = ready ? 0.95 : 0.3;
      ctx.fillStyle = '#e8f4ff';
      const wx = Math.round(px + Math.cos(a) * 14);
      const wy = Math.round(py - 12 + Math.sin(a) * 6);
      ctx.fillRect(wx - 1, wy - 1, 3, 3);
      if (ready) {
        ctx.globalAlpha = 0.3;
        ellipse(ctx, wx + 0.5, wy + 0.5, 4, 4);
        ctx.fill();
      }
    }
    if (this.r('soul_storm_crown')) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ffe45c';
      for (let i = 0; i < 5; i++) {
        const a = time * 3 + (i * TAU) / 5;
        ctx.fillRect(Math.round(px + Math.cos(a) * 6), Math.round(py - 26 + Math.sin(a) * 2), 1, 2);
      }
    }
    if (this.r('soul_warden_shield')) {
      const a = Math.atan2(P.facing?.y ?? 1, P.facing?.x ?? 0);
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#7fb2ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py - 8, 10, a - 0.7, a + 0.7);
      ctx.stroke();
    }
    // Sundered foes: a cracked shield over them.
    for (const e of this.game.entities?.all?.() || []) {
      if (!(e._sunderShow > this.t) || e.removed || e.dead) continue;
      const ex = Math.round(e.x - ox);
      const ey = Math.round(e.y - oy) - 28 - (e.radius || 5);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#c9b08a';
      ctx.fillRect(ex - 3, ey, 6, 5);
      ctx.fillRect(ex - 2, ey + 5, 4, 1);
      ctx.fillStyle = '#3a2516';
      ctx.fillRect(ex, ey, 1, 3);
      ctx.fillRect(ex - 1, ey + 3, 1, 2);
    }
    // Motes and minions.
    for (const o of this.motes) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ff6b7a';
      ctx.fillRect(Math.round(o.x - ox) - 1, Math.round(o.y - oy) - 1, 3, 3);
    }
    for (const m of this.minions) drawMinion(ctx, this.game, m, ox, oy, time);
    ctx.restore();
  }
}

function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, TAU);
}

const MINION_SPRITE = { wolf: 'wolf_dark', slime: 'slime_rose', skeleton: 'skeleton' };
let drawCharacterFn = null;
export function setMinionPainter(fn) {
  drawCharacterFn = fn;
}

function drawMinion(ctx, game, m, ox, oy, time) {
  const x = Math.round(m.x - ox);
  const y = Math.round(m.y - oy);
  const fade = Math.min(1, (m.life - m.t) / 0.5, m.t / 0.2);
  ctx.globalAlpha = 0.3 * fade;
  ctx.fillStyle = '#100a1c';
  ellipse(ctx, x, y, 5, 2);
  ctx.fill();
  ctx.globalAlpha = 0.75 * fade;
  if (drawCharacterFn && game.atlas) {
    try {
      drawCharacterFn(ctx, game.atlas, MINION_SPRITE[m.kind], 'walk', m.face < 0 ? 'left' : 'right', m.t, x, y - Math.round(m.z || 0), { alpha: 0.75 * fade, flash: 0.25 });
      return;
    } catch {
      /* fall through to the plain shade */
    }
  }
  ctx.fillStyle = m.kind === 'wolf' ? '#9fb4d8' : m.kind === 'slime' ? '#e46aa0' : '#d8d4c8';
  ellipse(ctx, x, y - 5 - (m.z || 0), 5, 4);
  ctx.fill();
  void time;
}
