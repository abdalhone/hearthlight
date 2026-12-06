// The ground's height and what is solid on it (proto/DESIGN.md §6). Pure: no three.js, no DOM.
//
//   heightAt(x, z)      the ground's height, exactly what the terrain mesh shows (the same grid,
//                       the same triangle split): 0 everywhere one can walk, hills outside
//   createSolids(trees) -> { collide(e), lineOfSight(a, b), boxes, circles }
//
// Collision keeps an entity's circle out of every solid box and circle, then inside the walkable
// region (layout.js). Sight is blocked only by things taller than a person's eyes (a cottage, the
// cart, a tree, a boulder), never by a fence, a log or the fire.

import { SOLIDS, nearestWalkable, walkable, outsideBy } from './layout.js';
import { hashString } from '../core/rng.js';

// The terrain grid: metres; vertices every CELL m over [X0, X0 + NX*CELL] × [Z0, Z0 + NZ*CELL].
export const GRID = Object.freeze({ X0: -84, Z0: -52, CELL: 2, NX: 84, NZ: 92 });

// Smooth value noise in [-1, 1] (deterministic).
function hash2(ix, iz, salt = 0) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise2(x, z, salt = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, salt);
  const b = hash2(ix + 1, iz, salt);
  const c = hash2(ix, iz + 1, salt);
  const d = hash2(ix + 1, iz + 1, salt);
  return (a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz) * 2 - 1;
}

// The height the grid samples: flat where one walks and a little beyond, rolling hills further
// out (the path runs in a shallow valley; the fog swallows the far slopes).
// FLAT_MARGIN is more than a grid cell's diagonal (2.83 m), so every cell that touches walkable
// ground has all its corners at 0: the ground under anyone's feet is exactly flat.
export const FLAT_MARGIN = 3.0;
export function rawHeight(x, z) {
  const d = outsideBy(x, z);
  if (d < FLAT_MARGIN) return 0;
  const k = Math.min(1, (d - FLAT_MARGIN) / 7);
  const rise = 6.5 * (1 - Math.exp(-(d - FLAT_MARGIN) / 15));
  const n = noise2(x * 0.09, z * 0.09, 3) * 1.6 + noise2(x * 0.23, z * 0.23, 5) * 0.5;
  return Math.max(0, rise + n * k);
}

let H = null; // Float32Array of vertex heights (NX+1)*(NZ+1)
export function heights() {
  if (H) return H;
  const { X0, Z0, CELL, NX, NZ } = GRID;
  H = new Float32Array((NX + 1) * (NZ + 1));
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) H[j * (NX + 1) + i] = rawHeight(X0 + i * CELL, Z0 + j * CELL);
  return H;
}
export function vertexHeight(i, j) {
  const { NX, NZ } = GRID;
  i = Math.max(0, Math.min(NX, i));
  j = Math.max(0, Math.min(NZ, j));
  return heights()[j * (NX + 1) + i];
}

// The ground's height at any point: the same two triangles per cell as the mesh (diagonal from
// the cell's (i, j) corner to its (i+1, j+1) corner).
export function heightAt(x, z) {
  const { X0, Z0, CELL, NX, NZ } = GRID;
  let u = (x - X0) / CELL;
  let v = (z - Z0) / CELL;
  if (u < 0 || v < 0 || u > NX || v > NZ) return 0;
  const i = Math.min(NX - 1, Math.floor(u));
  const j = Math.min(NZ - 1, Math.floor(v));
  u -= i;
  v -= j;
  const ha = vertexHeight(i, j);
  const hb = vertexHeight(i + 1, j);
  const hc = vertexHeight(i + 1, j + 1);
  const hd = vertexHeight(i, j + 1);
  if (ha === 0 && hb === 0 && hc === 0 && hd === 0) return 0;
  return v >= u ? ha + (hc - hd) * u + (hd - ha) * v : ha + (hb - ha) * u + (hc - hb) * v;
}

// A stable small number per name (colour jitter, phases).
export const jitterOf = (name) => (hashString(String(name)) % 1000) / 1000;

// ---------------------------------------------------------------- solids

const SIGHT_MIN_H = 1.45; // shorter things (fences, logs, the fire, a stump) never block sight
const CELL = 4;

export function createSolids(extraCircles = []) {
  const boxes = SOLIDS.boxes.map((b) => ({ ...b }));
  const circles = [...SOLIDS.circles.map((c) => ({ ...c })), ...extraCircles];
  const grid = new Map(); // "ix,iz" -> { boxes: [], circles: [] }
  const key = (ix, iz) => `${ix},${iz}`;
  const cellsOf = (minX, minZ, maxX, maxZ, fn) => {
    const i0 = Math.floor(minX / CELL);
    const i1 = Math.floor(maxX / CELL);
    const j0 = Math.floor(minZ / CELL);
    const j1 = Math.floor(maxZ / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(i, j);
  };
  const put = (list, item, minX, minZ, maxX, maxZ) =>
    cellsOf(minX, minZ, maxX, maxZ, (i, j) => {
      const k = key(i, j);
      let c = grid.get(k);
      if (!c) grid.set(k, (c = { boxes: [], circles: [] }));
      c[list].push(item);
    });
  for (const b of boxes) put('boxes', b, b.x - b.hw, b.z - b.hd, b.x + b.hw, b.z + b.hd);
  for (const c of circles) put('circles', c, c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r);

  // gather what lies in a rectangle (deduplicated by a stamp)
  let stamp = 0;
  const near = (minX, minZ, maxX, maxZ) => {
    stamp++;
    const bs = [];
    const cs = [];
    cellsOf(minX, minZ, maxX, maxZ, (i, j) => {
      const c = grid.get(key(i, j));
      if (!c) return;
      for (const b of c.boxes)
        if (b._s !== stamp) {
          b._s = stamp;
          bs.push(b);
        }
      for (const q of c.circles)
        if (q._s !== stamp) {
          q._s = stamp;
          cs.push(q);
        }
    });
    return { bs, cs };
  };

  function pushOut(e, r) {
    const { bs, cs } = near(e.pos.x - r, e.pos.z - r, e.pos.x + r, e.pos.z + r);
    for (const b of bs) {
      const cx = Math.max(b.x - b.hw, Math.min(e.pos.x, b.x + b.hw));
      const cz = Math.max(b.z - b.hd, Math.min(e.pos.z, b.z + b.hd));
      const dx = e.pos.x - cx;
      const dz = e.pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        e.pos.x = cx + (dx / d) * r;
        e.pos.z = cz + (dz / d) * r;
      } else {
        // the centre is inside the box: out by the nearest side
        const sides = [
          [b.x - b.hw - r - e.pos.x, 0],
          [b.x + b.hw + r - e.pos.x, 0],
          [0, b.z - b.hd - r - e.pos.z],
          [0, b.z + b.hd + r - e.pos.z],
        ];
        let best = sides[0];
        for (const s of sides) if (Math.abs(s[0] + s[1]) < Math.abs(best[0] + best[1])) best = s;
        e.pos.x += best[0];
        e.pos.z += best[1];
      }
    }
    for (const c of cs) {
      const dx = e.pos.x - c.x;
      const dz = e.pos.z - c.z;
      const min = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-6) {
        e.pos.z = c.z - min; // dead centre: step back toward the village
        continue;
      }
      e.pos.x = c.x + (dx / d) * min;
      e.pos.z = c.z + (dz / d) * min;
    }
  }

  // Push an entity's circle out of solid things and keep it in the walkable region.
  function collide(e) {
    const r = e.radius || 0.3;
    pushOut(e, r);
    if (!walkable(e.pos.x, e.pos.z, r)) {
      const n = nearestWalkable(e.pos.x, e.pos.z, r);
      e.pos.x = n.x;
      e.pos.z = n.z;
      pushOut(e, r); // a solid at the rim (a rock, the den) may sit there
    }
  }

  // Nothing tall and solid between two points (eye height).
  function lineOfSight(a, b) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const { bs, cs } = near(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z));
    for (const bx of bs) {
      if ((bx.h ?? 2) < SIGHT_MIN_H) continue;
      let t0 = 0;
      let t1 = 1;
      let hit = true;
      for (const [p, d, lo, hi] of [
        [a.x, dx, bx.x - bx.hw, bx.x + bx.hw],
        [a.z, dz, bx.z - bx.hd, bx.z + bx.hd],
      ]) {
        if (Math.abs(d) < 1e-9) {
          if (p < lo || p > hi) {
            hit = false;
            break;
          }
        } else {
          let ta = (lo - p) / d;
          let tb = (hi - p) / d;
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) {
            hit = false;
            break;
          }
        }
      }
      if (hit) return false;
    }
    const l2 = dx * dx + dz * dz || 1e-9;
    for (const c of cs) {
      if ((c.h ?? 2) < SIGHT_MIN_H) continue;
      const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / l2));
      const px = a.x + dx * t - c.x;
      const pz = a.z + dz * t - c.z;
      if (px * px + pz * pz < c.r * c.r) return false;
    }
    return true;
  }

  return { boxes, circles, collide, lineOfSight };
}
