// Taking a boss's soul (round 17; the author: "make it so if the health of the boss is lower
// than 15% I can take their souls"). game.soulTake.
//
// Anyone can do it, no pact needed (LORE §2a "At the edge of death"): a great one brought under
// SOUL_AT of its health shows its flame, and a hand that holds X close by (SOUL_REACH, a clear
// line) pulls it out, the way the Unkindling looks: cold threads, the soul drawn toward your
// raised hand. The boss is held while you pull; you stand planted. A strong boss struggles back:
// a flare in its colour, then a jerk that wins back ground (`contest`: its strength against
// yours, the Unkindling's powerOf). A blow on you, letting go, a roll, stepping out of reach or
// falling ends it; a soul pulled right back to nothing breaks free (its flame flares, you are
// thrown back, it mends a little and fights on). Finishing it with a blow, or letting Varek
// yield, stays as it was.
//
// Taken: the boss dies (Varek, a person, through the murder system: a killing with every
// consequence, his sister Sabeth's grief among them), and you get its power (src/bosses/
// soul_powers.js, on Z), one of its three soul cards (game.cards.queueSoul), a permanent stat
// boost (SOUL_BOOSTS through the stat pipeline), and coldfire fed as a boss's soul (the cold
// signs, Aveline and the faithful: §37.9–§37.11). Whoever sees it sees dark magic.
//
// Saved as plugins.souls: { taken: { [bossId]: day }, powers: [id], active: id }.
// Bus: soul_prompt { id, on }, soul_begin { id }, soul_struggle { id }, soul_end { id, outcome:
// 'taken' | 'broken' | 'freed' }, boss_soul_taken { id, power, killing }, soul_pick { id }.

import { Entity } from '../entities/entity.js';
import { canReach } from '../world/walls.js';
import { POWERS, POWER_BY_ID, SOUL_BOOSTS } from './soul_powers.js';
import { BOSS_IDS, bossDef } from './defs.js';

export const SOUL_AT = 0.15; // under this share of its health a boss's soul can be taken
export const SOUL_REACH = 54; // px from its edge
export const SOUL_COOLDOWN = 3; // s after a soul broke free before another try
const TAU = Math.PI * 2;

function safe(fn, d = null) {
  try {
    const v = fn();
    return v === undefined ? d : v;
  } catch (err) {
    console.warn('[souls]', err);
    return d;
  }
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// How hard a boss holds on: a great one of a higher level more.
export function bossSoulStrength(b) {
  const lv = b?.info?.level || bossDef(b?.bossId)?.level || 6;
  return 20 + 3 * lv;
}

// The contest at a ratio of its strength to yours: how long the pull, how often it struggles
// and how much ground each struggle wins back. At 2.3 and more a soul cannot be pulled at all.
export function contest(ratio) {
  const r = clamp(ratio, 0.3, 3);
  return {
    dur: 2 + 1.4 * clamp(r, 0.5, 2.5),
    every: 1.2,
    jerk: 0.06 + 0.1 * clamp(r - 0.5, 0, 2),
    struggles: r >= 0.75,
  };
}

// Can this pull be won at all? Its net progress per struggle (a pull at 0 or less only swings).
export function pullNet(ratio) {
  const k = contest(ratio);
  return k.struggles ? k.every / k.dur - k.jerk : 1;
}

class SoulLayer extends Entity {
  constructor(st) {
    super(st.game, { id: 'soul_layer', solid: false, radius: 0 });
    this.type = 'magic';
    this.st = st;
  }
  get sortY() {
    return this.y + 1e6 + 2;
  }
  update() {}
  isAlive() {
    return false;
  }
  canInteract() {
    return false;
  }
  draw(ctx, ox, oy, time) {
    this.st.draw(ctx, ox, oy, time);
  }
}

export class SoulTake {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.taken = {}; // bossId -> day
    this.powers = []; // power ids, in the order taken
    this.active = null; // the power on Z
    this.powerCd = Object.create(null);
    this.channel = null;
    this.holding = false; // X down (the view sets it; tests call hold())
    this.candidate = null;
    this.freeAt = Object.create(null); // bossId -> t a broken pull may be tried again
    this.layer = null;
    this.installed = false;
    this.shieldUntil = 0;
    this.unshakableUntil = 0;
    this.effects = []; // { t, dur, fn } leaps and dashes in flight
  }

  get cardFx() {
    return this.game.cardFx;
  }

  install() {
    if (this.installed) return;
    this.installed = true;
    const g = this.game;
    if (g.entities && !this.layer) {
      this.layer = new SoulLayer(this);
      g.entities.add(this.layer);
    }
    g.stats?.addSource?.('souls', 'Boss souls', (a) => this.boostOf(a), 32);
    g.stats?.addProvider?.('soul_powers', (a) => (a === g.player && this.unshakableUntil > this.t ? [{ id: 'soul_iron', source: 'souls', label: 'Iron Sweep', kind: 'buff', add: { poise: 1 } }] : null));
    g.bus?.on?.('ui_open', () => {
      if (this.channel) this.breakOff('panel');
      this.holding = false;
    });
    g.bus?.on?.('damage', (p) => {
      // A blow on you ends the pull (a ward's or a card's catch counts as no blow).
      if (this.channel && p?.target === g.player && p.amount > 0 && !p.dot) this.breakOff('hit');
    });
  }

  mountView() {
    if (this.view || typeof document === 'undefined' || !this.game.ui?.root) return;
    import('../ui/soul_take_view.js')
      .then((m) => {
        if (!this.view) this.view = new m.SoulTakeView(this.game, this);
      })
      .catch((err) => console.warn('[souls] view', err));
  }

  boostOf(a) {
    if (!a || a !== this.game.player) return null;
    const add = {};
    for (const id of Object.keys(this.taken)) {
      const b = SOUL_BOOSTS[id];
      if (!b) continue;
      for (const [k, v] of Object.entries(b.add)) add[k] = (add[k] || 0) + v;
    }
    return Object.keys(add).length ? { add } : null;
  }

  powerOf() {
    const g = this.game;
    const P = g.player;
    const sword = safe(() => g.combat?.attackPower?.(P), P?.atk || 6) || 6;
    const weave = 6 * (safe(() => g.magic?.powerOf?.(P), 1) || 1);
    return Math.max(sword, weave);
  }

  playerPower() {
    const g = this.game;
    const u = g.unkindle;
    const p = u?.powerOf ? safe(() => u.powerOf(g.player), null) : null;
    if (Number.isFinite(p) && p > 0) return p;
    const lv = Math.max(1, g.player?.level || 1);
    return 14 + 1.4 * (lv - 1);
  }

  // ---------------------------------------------------------------- who may be taken

  // The boss in reach whose soul is showing, or null (with why not, for tests: `why`).
  candidateFor(P = this.game.player) {
    const g = this.game;
    this.why = null;
    if (!P || !P.isAlive?.() || P.downed) return null;
    const A = g.bosses?.active;
    const list = A?.boss ? [A.boss] : [];
    for (const b of list) {
      if (!b || b.removed || b.mode !== 'fight' || b.veiled || !b.boss) continue;
      if (!(b.hp > 0) || b.hp / b.maxHp >= SOUL_AT) {
        this.why = 'strong';
        continue;
      }
      if ((this.freeAt[b.bossId] || 0) > this.t) {
        this.why = 'recovering';
        continue;
      }
      const d = Math.hypot(b.x - P.x, b.y - P.y) - (b.radius || 10);
      if (d > SOUL_REACH) {
        this.why = 'far';
        continue;
      }
      if (g.map && !safe(() => canReach(g, P, b), true)) {
        this.why = 'wall';
        continue;
      }
      return b;
    }
    return null;
  }

  hold(on) {
    this.holding = !!on;
  }

  // ---------------------------------------------------------------- the frame

  update(dt) {
    const g = this.game;
    const P = g.player;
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
    this.updateEffects(dt);
    this.reflectShots();
    const c = this.channel;
    if (c) return this.updateChannel(c, dt);
    const b = this.candidateFor(P);
    if (b !== this.candidate) {
      this.candidate = b;
      g.bus?.emit?.('soul_prompt', { id: b?.bossId || null, on: !!b });
    }
    if (b && this.holding) this.begin(b);
  }

  begin(b) {
    const g = this.game;
    const P = g.player;
    const ratio = bossSoulStrength(b) / Math.max(1, this.playerPower());
    const k = contest(ratio);
    const chan = g.unkindle?.coldfire?.channelMul ? safe(() => g.unkindle.coldfire.channelMul(), 1) : 1;
    this.channel = { boss: b, id: b.bossId, k: 0, t: 0, ratio, dur: k.dur / Math.max(0.5, chan), every: k.every, jerk: k.jerk, struggles: k.struggles, next: k.every, flare: 0, peak: 0 };
    b.soulHeld = true;
    if (b.move) safe(() => b.endMove());
    safe(() => P.castPose?.(Math.atan2(b.y - P.y, b.x - P.x), 0.4));
    g.bus?.emit?.('soul_begin', { id: b.bossId, ratio });
    this.cardFx?.sfx?.('soul_pull', P.x, P.y);
    return true;
  }

  updateChannel(c, dt) {
    const g = this.game;
    const P = g.player;
    const b = c.boss;
    c.t += dt;
    // What ends it.
    let why = null;
    if (!this.holding) why = 'let_go';
    else if (!P || !P.isAlive?.() || P.downed) why = 'down';
    else if (P.rolling) why = 'roll';
    else if (!b || b.removed || b.mode !== 'fight') why = 'gone';
    else if (Math.hypot(b.x - P.x, b.y - P.y) - (b.radius || 10) > SOUL_REACH + 18) why = 'far';
    else if (g.ui?.isModalOpen?.()) why = 'panel';
    if (why) return this.breakOff(why);
    // You stand to pull; it is held.
    P.lockTime = Math.max(P.lockTime || 0, 0.1);
    if (P.vel) {
      P.vel.x = 0;
      P.vel.y = 0;
    }
    safe(() => P.castPose?.(Math.atan2(b.y - P.y, b.x - P.x), 0.2));
    if (b.move) safe(() => b.endMove());
    b.moveIntent.x = 0;
    b.moveIntent.y = 0;
    // The pull, and its struggle.
    c.k = Math.min(1, c.k + dt / c.dur);
    c.peak = Math.max(c.peak, c.k);
    if (c.struggles) {
      c.next -= dt;
      if (c.next <= 0.3 && c.flare <= 0) {
        c.flare = 0.3; // the tell: its flame flares in its colour
        this.cardFx?.puff?.('spark', b.x, b.y - 16, { count: 10, color: b.info?.accent || '#ffffff', speed: 60 });
      }
      if (c.flare > 0) c.flare -= dt;
      if (c.next <= 0) {
        c.next = c.every;
        c.flare = 0;
        c.k = Math.max(0, c.k - c.jerk);
        g.bus?.emit?.('soul_struggle', { id: b.bossId, k: c.k });
        // The struggle shakes you, it does not throw you out of reach (tester #2).
        this.cardFx?.sfx?.('soul_rip', b.x, b.y, { pitch: 0.6, volume: 0.6 });
        g.camera?.shake?.(2, 0.15);
        if (c.k <= 0 && c.peak > 0.12) return this.freed(c);
      }
    }
    if (c.k >= 1) return this.takeIt(c);
    // A stalemate (a soul about as strong as the hand): it tears free in the end.
    if (c.t > 25) return this.freed(c);
    return null;
  }

  breakOff(why) {
    const c = this.channel;
    if (!c) return;
    this.channel = null;
    if (c.boss) c.boss.soulHeld = false;
    this.game.bus?.emit?.('soul_end', { id: c.id, outcome: 'broken', why });
  }

  // The soul pulled back to nothing: it breaks free and fights on, a little mended.
  freed(c) {
    const g = this.game;
    const b = c.boss;
    const P = g.player;
    this.channel = null;
    b.soulHeld = false;
    b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.04);
    this.freeAt[b.bossId] = this.t + SOUL_COOLDOWN;
    safe(() => this.cardFx?.knock?.(P, b.x, b.y, 220));
    this.cardFx?.zone?.('nova', b.x, b.y, 50, 0.5, { color: b.info?.accent || '#ffffff' });
    this.cardFx?.say?.(b.x, b.y - 40, 'It tore free', b.info?.accent || '#ffffff');
    this.cardFx?.sfx?.('card_burst', b.x, b.y, { pitch: 0.5 });
    safe(() => b.bark?.(b.info?.barks?.hurt || 'Not yet!', 'shout', 0));
    g.bus?.emit?.('soul_end', { id: c.id, outcome: 'freed' });
  }

  // ---------------------------------------------------------------- taken

  takeIt(c) {
    const g = this.game;
    const b = c.boss;
    const P = g.player;
    const id = b.bossId;
    this.channel = null;
    b.soulHeld = false;
    b.soulTaken = true;
    this.taken[id] = g.clock?.day ?? 1;
    const power = POWERS[id];
    if (power && !this.powers.includes(power.id)) this.powers.push(power.id);
    if (power) this.active = power.id;
    g.stats?.touch?.();
    safe(() => g.stats?.refresh?.(P));
    // The look: its soul flies into your hand.
    this.flight = { x: b.x, y: b.y - 18, t: 0, color: b.info?.accent || '#8fe8ff' };
    this.cardFx?.flash?.(P.x, P.y - 10, 120, '#8fe8ff', 1, 0.6);
    this.cardFx?.sfx?.('soul_taken', P.x, P.y);
    g.hitStop = Math.max(g.hitStop || 0, 0.25);
    // It dies (a person through the murder system, at the end of its fall: boss.finishDefeat).
    const killing = !!b.info?.yields;
    safe(() => b.beginDefeat(P));
    // Coldfire takes it as a boss's soul; whoever saw it saw dark magic (never for a person:
    // that is murder's own witnesses).
    const u = g.unkindle;
    const strength = bossSoulStrength(b);
    safe(() => u?.coldfire?.take?.('boss', strength * 3));
    if (u?.prey) u.prey.boss = (u.prey.boss || 0) + 1;
    if (!killing) safe(() => u?.suspicion?.onSeenDarkMagic?.(P, b, { ch: { kind: 'boss', target: b } }));
    // The soul card pick.
    safe(() => g.cards?.queueSoul?.(id));
    g.bus?.emit?.('soul_pick', { id });
    g.bus?.emit?.('soul_end', { id, outcome: 'taken' });
    g.bus?.emit?.('boss_soul_taken', { id, power: power?.id || null, killing, boost: SOUL_BOOSTS[id]?.words || '' });
    const name = b.info?.name || id;
    safe(() => g.ui?.toast?.(`You took the soul of ${name}. ${power ? `${power.name} is yours (Z). ` : ''}${SOUL_BOOSTS[id]?.words || ''}.`, 'good', { title: 'A soul taken', key: `soul_${id}` }));
    return true;
  }

  // Varek, a person (boss.finishDefeat asks): the killing goes through the murder system.
  killPerson(b, killer) {
    const g = this.game;
    // He lies as a man lies (murder's body painter draws a character sprite: the chief's own),
    // whole, not the boss's fading shape.
    b.spriteKey = b.info?.bodySprite || 'bandit_chief';
    b.alpha = 1;
    b.veiled = false;
    const rec = safe(() => g.murder?.kill?.(b, killer || g.player, { cause: 'unkindled', silent: true, unmarked: true }), null);
    if (!rec) return false;
    g.flags.varek_killed = { day: g.clock?.day ?? 1, soul: true };
    // His sister: Sabeth grieves him (she alone knows who he was), whether or not she knows who did it.
    safe(() => {
      const s = g.entities?.get?.('sabeth');
      if (!s || s.dead) return;
      s.mind?.remember?.('Varek is dead. My brother. They found him on the hill with no wound on him, cold as a well stone.', { importance: 9, tags: ['varek', 'grief'], emotion: 'sadness', type: 'event' });
      g.flags.sabeth_grieves = g.clock?.day ?? 1;
    });
    const u = g.unkindle;
    if (u) {
      u.tally = (u.tally || 0) + 1;
      safe(() => u.deaths?.push?.({ id: b.id, t: Math.round(rec.t ?? 0), day: rec.day ?? g.clock?.day ?? 1, hour: g.clock?.hour ?? 0, seen: (rec.seen || []).length > 0 }));
    }
    return true;
  }

  // ---------------------------------------------------------------- the powers

  powerReady(id = this.active) {
    return !!id && !((this.powerCd[id] || 0) > this.t);
  }

  cooldownLeft(id = this.active) {
    return Math.max(0, (this.powerCd[id] || 0) - this.t);
  }

  setActive(id) {
    if (this.powers.includes(id)) this.active = id;
  }

  usePower(aim = null) {
    const g = this.game;
    const P = g.player;
    const p = POWER_BY_ID[this.active];
    if (!p || !P || !P.isAlive?.() || P.downed || P.rolling || this.channel) return false;
    if (!this.powerReady(p.id)) {
      g.audio?.play?.('error');
      return false;
    }
    if (P.statusFlags?.disabled) return false;
    const ok = safe(() => p.use(this, P, aim), false);
    if (ok) {
      this.powerCd[p.id] = this.t + p.cd;
      g.bus?.emit?.('soul_power', { id: p.id, boss: p.boss });
    }
    return ok;
  }

  // A blow with a wind-up you see: a ring that fills, then `fn`.
  windup(P, secs, x, y, r, color, fn) {
    P.lockTime = Math.max(P.lockTime || 0, secs + 0.15);
    this.cardFx?.zone?.('windring', x, y, r, secs, { color });
    safe(() => P.castPose?.(Math.atan2(y - P.y, x - P.x) || 0, secs + 0.1));
    this.cardFx?.after?.(secs, fn);
  }

  leap(P, tx, ty, secs, fn) {
    const sx = P.x;
    const sy = P.y;
    P.lockTime = Math.max(P.lockTime || 0, secs);
    P.invuln = Math.max(P.invuln || 0, secs);
    this.effects.push({
      t: 0,
      dur: secs,
      step: (k) => {
        const nx = sx + (tx - sx) * k;
        const ny = sy + (ty - sy) * k;
        this.game.entities?.moveActor?.(P, nx - P.x, ny - P.y);
        P.z = Math.sin(k * Math.PI) * 22;
      },
      end: () => {
        P.z = 0;
        fn?.();
      },
    });
  }

  dash(P, ux, uy, dist, secs, each) {
    P.lockTime = Math.max(P.lockTime || 0, secs);
    P.invuln = Math.max(P.invuln || 0, secs);
    let done = 0;
    this.effects.push({
      t: 0,
      dur: secs,
      step: (k) => {
        const want = dist * k - done;
        if (want > 0) {
          this.game.entities?.moveActor?.(P, ux * want, uy * want);
          done += want;
        }
        each?.();
      },
      end: () => {},
    });
    this.cardFx?.zone?.('streak', P.x, P.y, 10, secs + 0.2, { x2: P.x + ux * dist, y2: P.y + uy * dist, color: '#9fe3ff' });
  }

  updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.t += dt;
      const k = Math.min(1, e.t / e.dur);
      safe(() => e.step(k));
      if (k >= 1) {
        this.effects.splice(i, 1);
        safe(() => e.end());
      }
    }
  }

  // The Gravelight Shield throws arrows and bolts back.
  reflectShots() {
    if (!(this.shieldUntil > this.t)) return;
    const g = this.game;
    const P = g.player;
    for (const p of g.magic?.shots || []) {
      if (p.removed || p.state !== 'fly' || !p.owner || p.owner === P || p._soulTurned) continue;
      if (!this.cardFx?.foe?.(p.owner)) continue; // never a friend's shot (tester #4)
      if (Math.hypot(p.x - P.x, p.y - P.y) > 22) continue;
      p._soulTurned = true;
      const src = p.owner;
      const sp = (p.speed || Math.hypot(p.vx, p.vy) || 200) * 1.1;
      const a = src && !src.removed ? Math.atan2(src.y - p.y, src.x - p.x) : Math.atan2(-p.vy, -p.vx);
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.angle = a;
      p.traveled = 0;
      p.owner = P;
      p.target = src || null;
      p.homing = 3;
      this.cardFx?.puff?.('sparkle', p.x, p.y - 6, { count: 6, color: '#7fb2ff' });
    }
  }

  // ---------------------------------------------------------------- drawing

  draw(ctx, ox, oy, time) {
    const g = this.game;
    const P = g.player;
    if (!P) return;
    const c = this.channel;
    const px = Math.round(P.x - ox + (P.facing?.x ?? 0) * 5);
    const py = Math.round(P.y - oy - 16);
    ctx.save();
    if (this.candidate && !c) {
      // Its flame shows: a pale flicker over it while it can be taken.
      const b = this.candidate;
      const bx = Math.round(b.x - ox);
      const by = Math.round(b.y - oy - (b.radius || 10) - 18);
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(time * 6);
      ctx.fillStyle = '#8fe8ff';
      ctx.beginPath();
      ctx.moveTo(bx, by - 8);
      ctx.quadraticCurveTo(bx + 5, by - 2, bx, by + 4);
      ctx.quadraticCurveTo(bx - 5, by - 2, bx, by - 8);
      ctx.fill();
    }
    if (c && c.boss) {
      const b = c.boss;
      const bx = Math.round(b.x - ox);
      const by = Math.round(b.y - oy - 14);
      const k = c.k;
      // Threads from its body to your hand, cold and pale; more of them as it comes.
      ctx.strokeStyle = '#8fe8ff';
      ctx.lineWidth = 1;
      const n = 3 + Math.round(k * 4);
      for (let i = 0; i < n; i++) {
        ctx.globalAlpha = 0.25 + 0.5 * k;
        const wob = Math.sin(time * 9 + i * 1.7) * (6 * (1 - k) + 2);
        ctx.beginPath();
        ctx.moveTo(bx + Math.cos(i) * 4, by + Math.sin(i * 2) * 4);
        ctx.quadraticCurveTo((bx + px) / 2 + wob, (by + py) / 2 - 10 + wob, px, py);
        ctx.stroke();
      }
      // The soul itself, drawn out of the body toward you.
      const sx = bx + (px - bx) * k * 0.85;
      const sy = by + (py - by) * k * 0.85;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = c.flare > 0 ? b.info?.accent || '#ffffff' : '#dff8ff';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 4 + 2 * Math.sin(time * 12), 6, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 9, 11, 0, 0, TAU);
      ctx.fill();
      if (c.flare > 0) {
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = b.info?.accent || '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(bx, by, 18 + (0.3 - c.flare) * 30, 20 + (0.3 - c.flare) * 30, 0, 0, TAU);
        ctx.stroke();
      }
      // Your raised hand, cold.
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#bfefff';
      ctx.fillRect(px - 1, py - 1, 3, 3);
    }
    const f = this.flight;
    if (f) {
      f.t += 1 / 60;
      const k = Math.min(1, f.t / 0.6);
      const x = f.x + (P.x - f.x) * k - ox;
      const y = f.y + (P.y - 14 - f.y) * k - oy - Math.sin(k * Math.PI) * 20;
      ctx.globalAlpha = 1 - k * 0.5;
      ctx.fillStyle = '#dff8ff';
      ctx.beginPath();
      ctx.ellipse(x, y, 5, 7, 0, 0, TAU);
      ctx.fill();
      if (k >= 1) this.flight = null;
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- the Character panel

  renderSheet(box) {
    if (typeof document === 'undefined' || !box) return;
    const ids = Object.keys(this.taken);
    if (!ids.length) return;
    const doc = box.ownerDocument || document;
    const sec = doc.createElement('div');
    sec.className = 'chs-souls';
    const h3 = doc.createElement('h3');
    h3.textContent = 'Souls taken';
    sec.append(h3);
    for (const id of ids) {
      const def = bossDef(id);
      const p = POWERS[id];
      const row = doc.createElement('div');
      row.className = `chs-soul${p && this.active === p.id ? ' on' : ''}`;
      const name = doc.createElement('span');
      name.className = 'chs-soul-name';
      name.textContent = `${def?.name || id}: ${p?.name || ''}`;
      const words = doc.createElement('span');
      words.className = 'chs-soul-text';
      words.textContent = `${p?.text || ''} ${SOUL_BOOSTS[id]?.words ? `Always: ${SOUL_BOOSTS[id].words}.` : ''}`;
      row.append(name, words);
      if (p && this.active !== p.id) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-ghost';
        b.textContent = 'Put on Z';
        b.addEventListener('click', () => {
          this.setActive(p.id);
          safe(() => this.game.ui?.character?.render?.());
          this.view?.sync?.(true);
        });
        row.append(b);
      } else if (p) {
        const on = doc.createElement('span');
        on.className = 'chs-soul-on';
        on.textContent = 'On Z';
        row.append(on);
      }
      sec.append(row);
    }
    box.append(sec);
  }

  // ---------------------------------------------------------------- saving

  serialize() {
    const cd = {};
    for (const [k, until] of Object.entries(this.powerCd)) if (until > this.t) cd[k] = Math.round((until - this.t) * 10) / 10;
    const fx = this.cardFx;
    for (const k of ['wind', 'ember', 'howl', 'fold']) if (fx?.cd?.[k] > fx.t) cd[`card:${k}`] = Math.round((fx.cd[k] - fx.t) * 10) / 10;
    return { v: 1, taken: { ...this.taken }, powers: [...this.powers], active: this.active, cd };
  }

  deserialize(d) {
    this.taken = {};
    this.powers = [];
    this.active = null;
    this.channel = null;
    this.powerCd = Object.create(null);
    if (!d || typeof d !== 'object') return;
    for (const [id, day] of Object.entries(d.taken || {})) if (BOSS_IDS.includes(id)) this.taken[id] = Number(day) || 1;
    for (const id of Array.isArray(d.powers) ? d.powers : []) if (POWER_BY_ID[id] && !this.powers.includes(id)) this.powers.push(id);
    this.active = POWER_BY_ID[d.active] ? d.active : this.powers[this.powers.length - 1] || null;
    this.powerCd = Object.create(null);
    for (const [k, left] of Object.entries(d.cd || {})) {
      if (!(Number(left) > 0)) continue;
      if (k.startsWith('card:')) {
        const fx = this.cardFx;
        if (fx) fx.cd[k.slice(5)] = fx.t + Number(left);
      } else this.powerCd[k] = this.t + Number(left);
    }
    this.game.stats?.touch?.();
  }
}
