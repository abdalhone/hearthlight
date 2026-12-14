// The old shrine (god game, step 1; DESIGN §43.3, LORE §10): a ring of broken standing
// stones under moss in the deep Whisperwood, just north of the vale where the old Crown path
// leaves it, forgotten for a thousand years. The god woke under it; its presence sits here.
// It is an entity (drawn, lit, clickable), never a change to the vale's tiles.
//
//   SHRINE_ANCHOR       the tile it is placed near (outside the vale: y < 0)
//   placeShrine(game)   find room near the anchor, add the shrine, return it
//   Shrine              draw / getLight / hit(x, y)

import { TILE } from '../core/constants.js';
import { Entity } from '../entities/entity.js';

// Forest floor a few tiles east of the old Crown path (step 2: people walk here to pray, so
// it must be reachable; tile 94,-9 was in the thicket nobody can walk through).
export const SHRINE_ANCHOR = Object.freeze({ tx: 78, ty: -10 });
export const SHRINE_ID = 'god_shrine';
export const SHRINE_PLACE = 'old_shrine';

function open(game, tx, ty) {
  try {
    if (game.map?.inBounds && !game.map.inBounds(tx, ty)) return false;
    if (game.map?.isWater?.(tx, ty)) return false;
    if (game.isBlockedTile?.(tx, ty, null)) return false;
  } catch {
    return false;
  }
  return true;
}

// People can walk there from the village square (step 2's pilgrims).
function reachable(game, tx, ty) {
  const pf = game.pathfinder;
  const sq = game.locations?.get?.('town_square')?.center;
  if (!pf?.find || !sq) return true;
  try {
    return !!pf.find(sq.x, sq.y, tx * TILE + TILE / 2, (ty - 1) * TILE + TILE / 2, { maxNodes: 20000 });
  } catch {
    return true;
  }
}

// The nearest tile to the anchor with a free 3 x 2 patch around it, that people can reach.
export function shrineSpot(game, anchor = SHRINE_ANCHOR) {
  for (let r = 0; r < 14; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = anchor.tx + dx;
        const ty = anchor.ty + dy;
        if (ty >= 0) continue; // never in the vale
        let ok = true;
        for (let y = -1; y <= 0 && ok; y++) for (let x = -1; x <= 1 && ok; x++) ok = open(game, tx + x, ty + y);
        if (ok && reachable(game, tx, ty)) return { tx, ty };
      }
    }
  }
  return { tx: anchor.tx, ty: anchor.ty };
}

export class Shrine extends Entity {
  constructor(game, o = {}) {
    super(game, { ...o, id: SHRINE_ID, solid: false, radius: 18 });
    this.type = 'shrine';
    this.name = 'The old shrine';
    this.place = true;
  }

  get sortY() {
    return this.y + 2;
  }

  update(dt) {
    this.age += dt;
    if (this.struckT > 0) this.struckT = Math.max(0, this.struckT - dt);
  }

  // Is the world point (x, y) on the shrine (for clicks)?
  hit(x, y) {
    return Math.abs(x - this.x) <= 26 && y >= this.y - 30 && y <= this.y + 12;
  }

  draw(ctx, ox, oy, time) {
    if (this.broken) return this.drawBroken(ctx, ox, oy, time);
    const x = Math.round(this.x - ox);
    const y = Math.round(this.y - oy);
    const pulse = 0.5 + 0.5 * Math.sin((time || 0) * 1.3);
    // Moss and old flags under the ring.
    ctx.fillStyle = '#2f4a2a';
    ctx.fillRect(x - 24, y - 6, 48, 12);
    ctx.fillStyle = '#3e5c33';
    ctx.fillRect(x - 20, y - 8, 40, 4);
    ctx.fillStyle = '#5d6a5e';
    ctx.fillRect(x - 10, y - 4, 20, 7);
    ctx.fillStyle = '#4b564c';
    ctx.fillRect(x - 10, y + 2, 20, 1);
    // The broken stones: tall, short, fallen.
    const stones = [
      [-22, -18, 5, 18],
      [-14, -24, 5, 22],
      [13, -21, 5, 19],
      [20, -12, 5, 12],
      [-4, -27, 8, 9], // the lintel's broken half, high on the back stone
    ];
    for (const [sx, sy, w, h] of stones) {
      ctx.fillStyle = '#6f7a72';
      ctx.fillRect(x + sx, y + sy, w, h);
      ctx.fillStyle = '#8b958c';
      ctx.fillRect(x + sx, y + sy, 1, h);
      ctx.fillStyle = '#4c8a3f';
      ctx.fillRect(x + sx, y + sy, w, 2); // moss on top
      ctx.fillRect(x + sx + w - 2, y + sy + 3, 2, Math.max(1, h >> 2));
    }
    ctx.fillStyle = '#55605a';
    ctx.fillRect(x + 6, y + 3, 11, 3); // a fallen stone
    // The altar slab, and the faint light of what sleeps under it.
    ctx.fillStyle = '#7b847c';
    ctx.fillRect(x - 6, y - 9, 12, 6);
    ctx.fillStyle = '#9aa39a';
    ctx.fillRect(x - 6, y - 9, 12, 1);
    if (this.burnT > 0) this.drawFlames(ctx, x, y, time);
    ctx.globalAlpha = 0.35 + 0.4 * pulse;
    ctx.fillStyle = '#cfe6ff';
    ctx.fillRect(x - 2, y - 8, 4, 3);
    ctx.fillRect(x - 1, y - 14 - Math.round(pulse * 2), 2, 2);
    ctx.globalAlpha = 1;
  }

  // Step 5: fire on the stones while a crowd burns them.
  drawFlames(ctx, x, y, time) {
    const t = time || 0;
    for (const [fx, fy, k] of [[-20, -6, 0], [-12, -10, 1.3], [12, -8, 2.1], [19, -4, 3.2], [0, -12, 4.4]]) {
      const f = 0.5 + 0.5 * Math.sin(t * 11 + k);
      const hgt = 5 + Math.round(f * 4);
      ctx.fillStyle = '#ff7a2a';
      ctx.fillRect(x + fx - 2, y + fy - hgt, 5, hgt);
      ctx.fillStyle = '#ffd36a';
      ctx.fillRect(x + fx - 1, y + fy - hgt + 2, 3, hgt - 2);
    }
  }

  // Step 5: the stones broken and burned (DESIGN §47.4): fallen, cracked, black with soot.
  drawBroken(ctx, ox, oy, time) {
    const x = Math.round(this.x - ox);
    const y = Math.round(this.y - oy);
    ctx.fillStyle = '#2a2622';
    ctx.fillRect(x - 26, y - 7, 52, 14);
    ctx.fillStyle = '#3a332c';
    ctx.fillRect(x - 20, y - 9, 40, 4);
    const fallen = [
      [-24, -3, 12, 4],
      [-12, 1, 10, 4],
      [9, -2, 13, 4],
      [17, 3, 8, 3],
      [-4, -8, 9, 3],
    ];
    for (const [sx, sy, w, h] of fallen) {
      ctx.fillStyle = '#4e4f4b';
      ctx.fillRect(x + sx, y + sy, w, h);
      ctx.fillStyle = '#1c1b19';
      ctx.fillRect(x + sx, y + sy, w, 1);
      ctx.fillRect(x + sx + (w >> 1), y + sy, 1, h);
    }
    // One stump still upright, cracked through.
    ctx.fillStyle = '#55564f';
    ctx.fillRect(x - 15, y - 14, 5, 11);
    ctx.fillStyle = '#151412';
    ctx.fillRect(x - 13, y - 14, 1, 11);
    ctx.fillStyle = '#4a4b45';
    ctx.fillRect(x - 6, y - 5, 12, 4); // the altar slab, split
    ctx.fillStyle = '#111';
    ctx.fillRect(x, y - 5, 1, 4);
    if (this.burnT > 0) {
      const f = 0.5 + 0.5 * Math.sin((time || 0) * 9);
      ctx.globalAlpha = 0.5 + 0.4 * f;
      ctx.fillStyle = '#ff8a3a';
      ctx.fillRect(x - 10, y - 6, 3, 3);
      ctx.fillRect(x + 6, y - 3, 3, 3);
      ctx.fillStyle = '#ffd36a';
      ctx.fillRect(x - 9, y - 7, 1, 1);
      ctx.globalAlpha = 1;
    }
  }

  getLight(time) {
    if (!this.broken && this.struckT > 0) return { x: this.x, y: this.y - 10, r: 70, color: '#cfe0ff', intensity: 0.5 + this.struckT, flicker: 0.5, glow: 1 };
    if (!this.broken && this.burnT > 0) return { x: this.x, y: this.y - 8, r: 60, color: '#ff9a4a', intensity: 0.7, flicker: 0.4, glow: 0.8 };
    if (this.broken) return this.burnT > 0 ? { x: this.x, y: this.y - 4, r: 34, color: '#ff9a4a', intensity: 0.45, flicker: 0.4, glow: 0.6 } : null;
    const pulse = 0.5 + 0.5 * Math.sin((time || 0) * 1.3);
    return { x: this.x, y: this.y - 8, r: 30 + pulse * 6, color: '#b8d4ff', intensity: 0.3 + 0.2 * pulse, flicker: 0.05, glow: 0.7 };
  }
}

// The shrine stands in its own small clearing: the wild trees and brush that grew over it
// are cleared once it wakes (out in the wilds only, never in the vale; nothing a story needs).
export function clearAround(game, tx, ty) {
  const objs = game.objects?.all?.() || [];
  const gone = [];
  for (const o of objs) {
    if (o.removed || o.story || o.inventory) continue;
    const otx = o.tx ?? Math.floor(o.x / TILE);
    const oty = o.ty ?? Math.floor(o.y / TILE);
    if (oty >= 0 || otx < tx - 4 || otx > tx + 4 || oty < ty - 4 || oty > ty + 3) continue;
    gone.push(o);
  }
  for (const o of gone) game.objects.remove(o);
  return gone.length;
}

export function placeShrine(game) {
  const had = game.entities?.get?.(SHRINE_ID);
  if (had) return had;
  const s = shrineSpot(game);
  try {
    clearAround(game, s.tx, s.ty);
  } catch (err) {
    console.warn('[god] the shrine clearing failed', err);
  }
  const shrine = new Shrine(game, { x: s.tx * TILE + TILE / 2, y: s.ty * TILE + TILE });
  // A place of its own (step 2): people can be sent there, and its card names it.
  try {
    if (game.locations?.add && !game.locations.get?.(SHRINE_PLACE)) {
      game.locations.add({
        id: SHRINE_PLACE,
        name: 'The old shrine',
        kind: 'ruins',
        bounds: { x: s.tx - 3, y: s.ty - 3, w: 7, h: 5 },
        center: { x: shrine.x, y: shrine.y - 8 },
        description: 'A ring of broken standing stones under a thousand years of moss, at the edge of the deep Whisperwood. Older than the ward; nobody comes here.',
        danger: 1,
        aliases: ['old shrine', 'the old stones', 'old stones', 'shrine in the wood'],
        parent: 'deep_whisperwood',
      });
    }
  } catch (err) {
    console.warn('[god] the shrine could not be named', err);
  }
  return game.entities.add(shrine);
}
