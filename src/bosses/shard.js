// Glyph-shards (DESIGN §22.3): a glowing, slowly turning Lanternwright glyph in the
// palette of what it teaches. Walking into one unlocks that part of the Weave through
// game.magic.unlock(kind, id, source) (or, when the magic runtime is not in this build,
// keeps it in game.flags.pendingUnlocks for the runtime to pick up), and shows the reveal.
//
//   dropGlyphShard(game, kind, id, x, y, { source, boss, rise }) -> GlyphShard
//   dryGroundNear(game, x, y) -> { x, y }: where a drop at (x, y) can be walked up to
//   grantGlyph(game, kind, id, source) -> 'magic' | 'pending' | 'known'

import { Entity } from '../entities/entity.js';
import { drawGlyph } from '../art/bosses_art.js';
import { GLYPH_PALETTE } from './defs.js';

const COLLECT_RADIUS = 10;
const MAGNET_RADIUS = 30;
const DRIFT_SPEED = 70; // px/s: a shard that came down over water floats to the shore

// Round 16 (scan #11, the author's "lake boss loot in the water"): nothing a boss leaves
// lies in water, nor inside a wall. The nearest open, dry ground to (x, y): the centre of
// the closest tile that is neither water nor blocked, searched ring by ring out to
// `maxTiles`; (x, y) itself when it is already dry, or when nothing dry is that near.
export function dryGroundNear(game, x, y, maxTiles = 14) {
  const map = game?.map;
  if (!map || !Number.isFinite(x) || !Number.isFinite(y)) return { x, y };
  const T = 16;
  const ok = (tx, ty) => {
    try {
      if (map.inBounds && !map.inBounds(tx, ty)) return false;
      if (map.isWater?.(tx, ty)) return false;
      return !game.isBlockedTile?.(tx, ty, null);
    } catch {
      return false;
    }
  };
  const tx0 = Math.floor(x / T);
  const ty0 = Math.floor(y / T);
  if (ok(tx0, ty0)) return { x, y };
  for (let r = 1; r <= maxTiles; r++) {
    let best = null;
    let bd = Infinity;
    for (let ty = ty0 - r; ty <= ty0 + r; ty++) {
      for (let tx = tx0 - r; tx <= tx0 + r; tx++) {
        if (Math.max(Math.abs(tx - tx0), Math.abs(ty - ty0)) !== r || !ok(tx, ty)) continue;
        const cx = tx * T + T / 2;
        const cy = ty * T + T / 2;
        const d = Math.hypot(cx - x, cy - y);
        if (d < bd) {
          bd = d;
          best = { x: cx, y: cy };
        }
      }
    }
    if (best) return best;
  }
  return { x, y };
}
export const SOUL_GONE = 3.2; // s: the soul-rise's whole length (vendor soul-rise meta.duration)

let seq = 1;

export function glyphPalette(game, kind, id) {
  // The magic runtime's own palette wins (so the shard matches the weave it teaches).
  try {
    const m = game?.magic;
    const reg = m?.essences || m?.registry?.essences || m?.ESSENCES;
    const p = kind === 'essence' ? reg?.[id]?.palette : null;
    if (p && p.core && p.glow) return { core: p.core, glow: p.glow, spark: p.spark || p.core, deep: p.deep || p.glow };
  } catch {
    /* fall back to our own colors */
  }
  return GLYPH_PALETTE[kind === 'essence' ? id : 'twist'] || GLYPH_PALETTE.twist;
}

// Unlock through the magic runtime when there is one; otherwise remember it for later.
export function grantGlyph(game, kind, id, source) {
  const m = game?.magic;
  if (m && typeof m.unlock === 'function') {
    try {
      const had = hasUnlocked(m, kind, id);
      m.unlock(kind, id, source);
      return had ? 'known' : 'magic';
    } catch (err) {
      console.error('[shard] unlock failed', kind, id, err);
    }
  }
  if (!game.flags) game.flags = {};
  const list = (game.flags.pendingUnlocks = Array.isArray(game.flags.pendingUnlocks) ? game.flags.pendingUnlocks : []);
  if (list.some((u) => u && u.kind === kind && u.id === id)) return 'known';
  list.push({ kind, id, source });
  try {
    game.bus?.emit?.('magic_unlocked', { kind, id, source, pending: true });
  } catch {
    /* listeners must not break a pickup */
  }
  return 'pending';
}

function hasUnlocked(m, kind, id) {
  const u = m.realUnlocked || m.unlocked; // the real sets while "Try all magic" runs
  if (!u) return false;
  const set = u[kind] || u[`${kind}s`] || u[kind === 'essence' ? 'essences' : kind === 'twist' ? 'twists' : 'shapes'];
  return !!(set && typeof set.has === 'function' && set.has(id));
}

export class GlyphShard extends Entity {
  constructor(game, o = {}) {
    super(game, { id: `shard${seq++}`, x: o.x, y: o.y, solid: false, radius: 5 });
    this.type = 'glyph'; // not a 'pickup': Lyra's loot runs leave the player's glyphs alone
    this.glyph = true;
    this.kind = o.kind;
    this.glyphId = o.id;
    this.source = o.source || 'shard';
    this.bossId = o.boss || null;
    this.z = o.rise ? 2 : 10;
    this.vz = o.rise ? 120 + Math.random() * 30 : 0;
    this.vx = o.vx ?? 0;
    this.vy = o.vy ?? 0;
    // Round 15 (DESIGN §40.14): a shard freed from a dying body never leaps from it into you.
    // The body's soul rises and fades upward (pixelfx soul-rise, SOUL_GONE s); until it has,
    // the shard only rises and hovers where it came out: it is neither pulled to you nor
    // taken by touch then.
    this.collectDelay = o.rise ? Math.max(o.collectDelay ?? 1.1, SOUL_GONE) : o.collectDelay ?? 1.1;
    this.pullAfter = this.collectDelay;
    this.collected = false;
    this.pal = glyphPalette(game, this.kind, this.glyphId);
    this.spin = Math.random() * Math.PI * 2;
    this._light = { x: 0, y: 0, r: 46, color: this.pal.glow, intensity: 0.85, flicker: 0.08 };
  }

  get label() {
    return `${this.kind} glyph: ${this.glyphId}`;
  }

  isAlive() {
    return false;
  }

  canInteract() {
    return false;
  }

  update(dt) {
    super.update(dt);
    if (this.collected) return;
    this.spin += dt * 2.2;
    // Pops up out of whatever freed it, then hovers.
    if (this.vz !== 0 || this.z > 10) {
      this.vz -= 260 * dt;
      this.z += this.vz * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.z <= 10 && this.vz < 0) {
        this.z = 10;
        this.vz = 0;
        this.vx = this.vy = 0;
      }
    }
    // Come to rest over water (or in a wall)? It floats to the nearest dry ground, where
    // the stranger can walk up to it (round 16, scan #11).
    if (!this.shoreChecked && this.vz === 0 && this.z <= 10) {
      this.shoreChecked = true;
      const s = dryGroundNear(this.game, this.x, this.y);
      if (s.x !== this.x || s.y !== this.y) this.drift = s;
    }
    if (this.drift) {
      const dx = this.drift.x - this.x;
      const dy = this.drift.y - this.y;
      const d = Math.hypot(dx, dy);
      const step = DRIFT_SPEED * dt;
      if (d <= step) {
        this.x = this.drift.x;
        this.y = this.drift.y;
        this.drift = null;
      } else {
        this.x += (dx / d) * step;
        this.y += (dy / d) * step;
      }
    }
    if (Math.random() < dt * 5) {
      try {
        this.game.particles?.emit?.('sparkle', this.x + (Math.random() - 0.5) * 8, this.y - this.z - 4, { count: 1, color: this.pal.spark, speed: 8, life: 0.7 });
      } catch {
        /* cosmetic */
      }
    }
    if (this.age < this.collectDelay) return;
    const p = this.game.player;
    if (!p || p.removed || !(p.isAlive?.() ?? true)) return;
    const dx = p.x - this.x;
    const dy = p.y - 4 - this.y;
    const d = Math.hypot(dx, dy);
    if (d <= COLLECT_RADIUS) {
      this.collect(p);
      return;
    }
    if (d <= MAGNET_RADIUS && this.age >= this.pullAfter) {
      const step = Math.min(d, (50 + (MAGNET_RADIUS - d) * 4) * dt);
      this.x += (dx / d) * step;
      this.y += (dy / d) * step;
    }
  }

  collect(actor) {
    if (this.collected) return false;
    this.collected = true;
    const g = this.game;
    const result = grantGlyph(g, this.kind, this.glyphId, this.source);
    g.entities?.remove?.(this);
    try {
      g.particles?.emit?.('levelup', this.x, this.y - this.z, { count: 20, color: this.pal.glow });
      g.lighting?.flash?.({ x: this.x, y: this.y - 10, r: 90, color: this.pal.glow, intensity: 0.9, duration: 0.5 });
      g.bosses?.sfx?.play?.('glyph', { volume: 1 });
    } catch {
      /* cosmetic */
    }
    g.bus?.emit?.('glyph_shard', { kind: this.kind, id: this.glyphId, source: this.source, boss: this.bossId, actor, result, palette: this.pal });
    return true;
  }

  getLight(time) {
    if (this.collected) return null;
    const L = this._light;
    L.x = this.x;
    L.y = this.y - this.z - 4;
    L.intensity = 0.75 + 0.15 * Math.sin((time || 0) * 3);
    return L;
  }

  drawShadow(ctx, ox, oy) {
    if (this.collected) return;
    const x = Math.round(this.x - ox);
    const y = Math.round(this.y - oy);
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#100a1c';
    ctx.beginPath();
    ctx.ellipse(x, y, 5, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = this.pal.glow;
    ctx.beginPath();
    ctx.ellipse(x, y, 9, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, ox, oy, time) {
    if (this.collected) return;
    const bob = Math.sin((time || 0) * 2.4 + this.spin * 0.1) * 1.5;
    const x = Math.round(this.x - ox);
    const y = Math.round(this.y - oy - this.z + bob);
    drawGlyph(ctx, this.game.atlas, this.kind, this.glyphId, x, y, { spin: this.spin, pal: this.pal, time });
  }

  serialize() {
    return { id: this.id, kind: this.kind, glyphId: this.glyphId, x: this.x, y: this.y };
  }
}

export function dropGlyphShard(game, kind, id, x, y, opts = {}) {
  if (!game?.entities?.add || !kind || !id) return null;
  return game.entities.add(new GlyphShard(game, { kind, id, x, y, ...opts }));
}
