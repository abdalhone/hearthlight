// Statues (god game, step 3; DESIGN §45.2). Weathered stone figures the god can turn and
// move: its first hands. Two stand at the old shrine (as old as the stones, faces worn away),
// one on the green by the well, one by the chapel door. They are entities (drawn, clickable,
// saved by key), never a change to the vale's tiles; they never block a path.
//
//   STATUE_SPOTS            where each stands (the shrine's by offset, the vale's by tile)
//   placeStatues(game)      add them (once), return them
//   Statue                  face (one of 8 directions), off (tiles from home, at most MOVE_MAX)
//     faceToward(x, y)      turn to look at a point -> true if it turned
//     stepToward(x, y)      move one tile toward a point (or home) -> true if it moved

import { TILE } from '../core/constants.js';
import { Entity } from '../entities/entity.js';

export const MOVE_MAX = 2; // tiles a statue can be moved from where it stood
export const STATUE_SPOTS = Object.freeze([
  { key: 'shrine_w', name: 'A worn statue at the stones', near: 'shrine', dx: -3, dy: -1, text: 'A figure of grey stone at the edge of the ring, older than the village. Its face is worn smooth; its hands were once held out.' },
  { key: 'shrine_e', name: 'A mossy statue at the stones', near: 'shrine', dx: 3, dy: -1, text: 'A kneeling figure under a coat of moss, at the edge of the ring. Someone, long ago, knelt like this here.' },
  { key: 'green', name: 'The weathered statue on the green', near: 'tile', tx: 74, ty: 63, text: 'A weathered stone figure on the green by the well. Nobody remembers who it was; children sit on its plinth.' },
  { key: 'chapel', name: 'The old statue by the chapel', near: 'tile', tx: 94, ty: 55, text: 'A worn stone figure beside the chapel, older than the chapel. Aveline says it was a saint; Petra says it was not.' },
]);

// The eight directions, 0 = facing south (toward the viewer), clockwise.
export const DIRS = Object.freeze([
  [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1],
]);

export function dirToward(dx, dy) {
  if (!dx && !dy) return 0;
  let best = 0;
  let bd = -Infinity;
  const len = Math.hypot(dx, dy);
  for (let i = 0; i < DIRS.length; i++) {
    const [a, b] = DIRS[i];
    const d = (a * dx + b * dy) / (len * Math.hypot(a, b));
    if (d > bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

function open(game, tx, ty) {
  try {
    if (game.map?.inBounds && !game.map.inBounds(tx, ty)) return false;
    if (game.map?.isWater?.(tx, ty)) return false;
    if (game.map?.buildingAt?.(tx, ty)) return false;
    if (game.isBlockedTile?.(tx, ty, null)) return false;
  } catch {
    return false;
  }
  return true;
}

function freeNear(game, tx, ty, { wilds = false } = {}) {
  for (let r = 0; r < 6; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx;
        const y = ty + dy;
        if (!wilds && y < 0) continue;
        if (open(game, x, y)) return { tx: x, ty: y };
      }
    }
  }
  return { tx, ty };
}

export class Statue extends Entity {
  constructor(game, spot, home) {
    super(game, { id: `god_statue_${spot.key}`, x: home.tx * TILE + TILE / 2, y: home.ty * TILE + TILE - 2, solid: false, radius: 8 });
    this.type = 'statue';
    this.key = spot.key;
    this.name = spot.name;
    this.text = spot.text;
    this.home = { tx: home.tx, ty: home.ty };
    this.off = { x: 0, y: 0 };
    this.face = 0;
    this.kneel = spot.key === 'shrine_e';
    this.moving = 0; // a little shake while it turns or moves
  }

  get sortY() {
    return this.y;
  }

  get tx() {
    return this.home.tx + this.off.x;
  }

  get ty() {
    return this.home.ty + this.off.y;
  }

  place() {
    this.x = this.tx * TILE + TILE / 2;
    this.y = this.ty * TILE + TILE - 2;
  }

  update(dt) {
    this.age += dt;
    if (this.moving > 0) this.moving = Math.max(0, this.moving - dt);
  }

  hit(x, y) {
    return Math.abs(x - this.x) <= 9 && y >= this.y - 26 && y <= this.y + 4;
  }

  faceToward(x, y) {
    const d = dirToward(x - this.x, y - this.y);
    if (d === this.face) return false;
    this.face = d;
    this.moving = 1.2;
    return true;
  }

  // One tile toward a point, never more than MOVE_MAX from home, never onto blocked ground.
  stepToward(x, y) {
    const sx = Math.sign(Math.round((x - this.x) / TILE));
    const sy = Math.sign(Math.round((y - this.y) / TILE));
    const tries = [[sx, sy], [sx, 0], [0, sy]].filter(([a, b]) => a || b);
    for (const [ax, ay] of tries) {
      const nx = this.off.x + ax;
      const ny = this.off.y + ay;
      if (Math.abs(nx) > MOVE_MAX || Math.abs(ny) > MOVE_MAX) continue;
      if (!open(this.game, this.home.tx + nx, this.home.ty + ny)) continue;
      this.off = { x: nx, y: ny };
      this.place();
      this.moving = 1.5;
      return true;
    }
    return false;
  }

  draw(ctx, ox, oy, time) {
    const shake = this.moving > 0 ? Math.round(Math.sin((time || 0) * 40)) : 0;
    const x = Math.round(this.x - ox) + shake;
    const y = Math.round(this.y - oy);
    const [fx, fy] = DIRS[this.face];
    // Plinth.
    ctx.fillStyle = '#4e534f';
    ctx.fillRect(x - 7, y - 4, 14, 5);
    ctx.fillStyle = '#6c736d';
    ctx.fillRect(x - 7, y - 4, 14, 1);
    const stone = '#8a918a';
    const dark = '#646b65';
    const top = this.kneel ? y - 17 : y - 23;
    // Body (a robed figure).
    ctx.fillStyle = stone;
    ctx.fillRect(x - 4, top + 6, 8, y - 4 - (top + 6));
    ctx.fillStyle = dark;
    ctx.fillRect(x + (fx >= 0 ? 3 : -4), top + 6, 1, y - 4 - (top + 6));
    // Head.
    ctx.fillStyle = stone;
    ctx.fillRect(x - 3 + fx, top, 6, 6);
    // Face: worn eyes on the side it looks to (none from behind).
    if (fy >= 0) {
      ctx.fillStyle = '#3d423e';
      if (fx === 0) {
        ctx.fillRect(x - 2, top + 2, 1, 1);
        ctx.fillRect(x + 1, top + 2, 1, 1);
      } else ctx.fillRect(x + fx * 2 + fx, top + 2, 1, 1);
    } else {
      ctx.fillStyle = dark;
      ctx.fillRect(x - 3, top + 1, 6, 2); // the back of a hooded head
    }
    // The arm held out the way it faces.
    ctx.fillStyle = stone;
    if (fx) ctx.fillRect(fx > 0 ? x + 4 : x - 8, top + 8 + (fy > 0 ? 1 : fy < 0 ? -1 : 0), 4, 2);
    else ctx.fillRect(x - 1, top + 8 + (fy > 0 ? 2 : 0), 2, 3);
    // Moss and weather.
    ctx.fillStyle = '#4c8a3f';
    ctx.fillRect(x - 3 + fx, top, 3, 1);
    ctx.fillRect(x - 4, y - 6, 3, 2);
  }
}

export function placeStatues(game) {
  const out = [];
  const shrine = game.god?.shrine;
  for (const spot of STATUE_SPOTS) {
    const id = `god_statue_${spot.key}`;
    const had = game.entities?.get?.(id);
    if (had) {
      out.push(had);
      continue;
    }
    let home;
    if (spot.near === 'shrine') {
      if (!shrine) continue;
      const stx = Math.floor(shrine.x / TILE);
      const sty = Math.floor((shrine.y - 1) / TILE);
      home = freeNear(game, stx + spot.dx, sty + spot.dy, { wilds: true });
    } else home = freeNear(game, spot.tx, spot.ty);
    const s = new Statue(game, spot, home);
    out.push(game.entities.add(s));
  }
  return out;
}
