// The map of Thornwood Edge (proto/DESIGN.md §6). Pure data and pure functions: no three.js, no
// DOM, so the layout, the walkable region, collisions and sight are tested in Node.
//
// Metres, y up, the ground is x–z. Facing 0 looks north (+z, into the forest). The camera looks
// north too, so +x is on the LEFT of the screen and -x on the right.
//
//   The village edge   z -10 .. 9    a square between three cottages, a well, the peddler's
//                                    cart, the hunter's woodpile; a fence along z = 9 with a gate
//   The forest path    z 9 .. 31     a dirt path that bends through the trees (a corridor)
//   The clearing       around (0, 40), r 13: the goblin's den, a campfire, the thorn tree
//
// Only the WALKABLE region (the square, the corridor, the clearing) can be walked; the forest
// around it is scenery (dense trees, brambles, hills). Things inside it that block are listed in
// SOLIDS (boxes and circles); trees just outside are added as trunks for sight lines.

import { createRng } from '../core/rng.js';

export const LAYOUT_SEED = 0x7407; // the forest is the same every run (it is a place, not a roll)

export const BOUNDS = Object.freeze({ minX: -17, maxX: 17, minZ: -10, maxZ: 54 });

// The village square: an axis-aligned rectangle.
export const VILLAGE = Object.freeze({ minX: -15, maxX: 15, minZ: -10, maxZ: 9 });
export const FENCE_Z = 9; // the fence along the village edge; the gate is where the path crosses
export const GATE_HALF = 2.3;
// The forest path's corridor: |x - pathX(z)| <= CORRIDOR_HALF for z in [CORRIDOR_Z0, CORRIDOR_Z1].
export const CORRIDOR_Z0 = FENCE_Z;
export const CORRIDOR_Z1 = 31;
export const CORRIDOR_HALF = 5;
export const CLEARING = Object.freeze({ x: 0, z: 40, r: 13 });

// The dirt path's centre line, south to north (z strictly increasing).
export const PATH = Object.freeze([
  [0, -16],
  [0.3, -6],
  [0.7, 2],
  [1.0, FENCE_Z],
  [2.2, 13],
  [2.4, 17],
  [1.0, 21],
  [-1.2, 25],
  [-1.0, 29],
  [0, 33],
  [0, 38],
]);
export const PATH_HALF = 1.3; // the dirt's half-width

export function pathX(z) {
  if (z <= PATH[0][1]) return PATH[0][0];
  for (let i = 1; i < PATH.length; i++) {
    const [x1, z1] = PATH[i];
    if (z <= z1) {
      const [x0, z0] = PATH[i - 1];
      const t = (z - z0) / (z1 - z0);
      return x0 + (x1 - x0) * t;
    }
  }
  return PATH[PATH.length - 1][0];
}

// Distance from a point to the path's centre line (polyline).
export function pathDist(x, z) {
  let best = Infinity;
  for (let i = 1; i < PATH.length; i++) {
    const [ax, az] = PATH[i - 1];
    const [bx, bz] = PATH[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const px = ax + dx * t - x;
    const pz = az + dz * t - z;
    best = Math.min(best, px * px + pz * pz);
  }
  return Math.sqrt(best);
}

export const AREAS = Object.freeze({
  edge: Object.freeze({ x: 0, z: -1, r: 11, name: 'The Village Edge' }),
  path: Object.freeze({ x: 1, z: 20, r: 10, name: 'The Forest Path' }),
  clearing: Object.freeze({ x: CLEARING.x, z: CLEARING.z, r: CLEARING.r, name: 'The Thornwood Clearing' }),
});

// Named places (DESIGN §6). Others read these; nobody hard-codes positions.
export const SPAWNS = Object.freeze({
  player: { x: 0.4, z: -6, facing: 0 },
  // the three people at the edge, facing the traveller who comes up from the village
  peddler: { x: 3.4, z: 1.2, facing: Math.PI * 0.92 }, // beside his cart, in its lantern light
  hunter: { x: -4.6, z: 3.6, facing: Math.PI * 0.82 }, // by her woodpile
  bandit: { x: 6.6, z: 7.4, facing: -Math.PI * 0.85 }, // leaning on the fence near the gate
  person: { x: -2.2, z: 1.6, facing: Math.PI }, // the base placeholder person
  foe: { x: 0.5, z: 12, facing: Math.PI }, // the base placeholder foe, just past the gate
  gate: { x: 1.0, z: FENCE_Z, facing: 0 },
  goblin: { x: 0, z: 42, facing: Math.PI },
  goblinReturn: { x: 1.5, z: 51, facing: Math.PI }, // where it walks back in from, remembering you
  rats: [
    { x: -3, z: 28, facing: Math.PI },
    { x: 3, z: 31, facing: Math.PI },
    { x: 0, z: 33, facing: Math.PI },
  ],
  chest: [{ x: 8, z: 44, facing: Math.PI * 0.85 }],
  fire: { x: -5.5, z: 45.5, facing: 0 },
  den: { x: 9.6, z: 47.6, facing: Math.PI },
  // forest edges a fleeing foe runs for (just inside the walkable rim)
  flee: [
    { x: 0, z: 52.5, facing: 0 },
    { x: -11, z: 45.5, facing: -Math.PI / 2 },
    { x: 11.5, z: 36, facing: Math.PI / 2 },
  ],
});

// ---------------------------------------------------------------- the walkable region

// The square's north side is the fence (a solid), so it takes no margin there: the square and
// the corridor overlap at the gate and a body walks from one into the other without a seam.
export function inVillage(x, z, m = 0) {
  return x >= VILLAGE.minX + m && x <= VILLAGE.maxX - m && z >= VILLAGE.minZ + m && z <= VILLAGE.maxZ;
}
export function inCorridor(x, z, m = 0) {
  return z >= CORRIDOR_Z0 - 0.5 && z <= CORRIDOR_Z1 && Math.abs(x - pathX(z)) <= CORRIDOR_HALF - m;
}
export function inClearing(x, z, m = 0) {
  return Math.hypot(x - CLEARING.x, z - CLEARING.z) <= CLEARING.r - m;
}
export function walkable(x, z, m = 0) {
  if (x < BOUNDS.minX + m || x > BOUNDS.maxX - m || z < BOUNDS.minZ + m || z > BOUNDS.maxZ - m) return false;
  return inVillage(x, z, m) || inCorridor(x, z, m) || inClearing(x, z, m);
}

// The nearest point of the walkable region shrunk by `m` (an entity's radius).
export function nearestWalkable(x, z, m = 0) {
  if (walkable(x, z, m)) return { x, z };
  const cands = [];
  cands.push({
    x: clamp(x, VILLAGE.minX + m, VILLAGE.maxX - m),
    z: clamp(z, VILLAGE.minZ + m, VILLAGE.maxZ),
  });
  {
    const zc = clamp(z, CORRIDOR_Z0 - 0.5, CORRIDOR_Z1);
    const px = pathX(zc);
    cands.push({ x: clamp(x, px - CORRIDOR_HALF + m, px + CORRIDOR_HALF - m), z: zc });
  }
  {
    const dx = x - CLEARING.x;
    const dz = z - CLEARING.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    const r = CLEARING.r - m;
    cands.push({ x: CLEARING.x + (dx / d) * r, z: CLEARING.z + (dz / d) * r });
  }
  let best = null;
  let bd = Infinity;
  for (const c of cands) {
    c.x = clamp(c.x, BOUNDS.minX + m, BOUNDS.maxX - m);
    c.z = clamp(c.z, BOUNDS.minZ + m, BOUNDS.maxZ - m);
    const d = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (d < bd && walkable(c.x, c.z, m - 1e-6)) {
      bd = d;
      best = c;
    }
  }
  return best || cands[0];
}

// How far a point is outside the walkable region (0 inside), roughly: used to place scenery.
export function outsideBy(x, z) {
  if (walkable(x, z)) return 0;
  const n = nearestWalkable(x, z);
  return Math.hypot(n.x - x, n.z - z);
}

export function areaAt(p) {
  if (!p) return null;
  const { x, z } = p;
  if (inClearing(x, z, -0.5)) return 'clearing';
  if (z < FENCE_Z && inVillage(x, z, -0.5)) return 'edge';
  if (inCorridor(x, z, -0.5) || (z >= FENCE_Z && z < CLEARING.z && Math.abs(x - pathX(z)) < CORRIDOR_HALF + 2)) return 'path';
  // outside the walkable region: the nearest area by its centre
  let best = null;
  let bd = Infinity;
  for (const [k, a] of Object.entries(AREAS)) {
    const d = Math.hypot(x - a.x, z - a.z) - a.r;
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return bd < 6 ? best : null;
}

// ---------------------------------------------------------------- what stands in the places

// Cottages: centre, footprint (half sizes after rotation), wall and roof heights, the way the door
// faces (radians, DESIGN §2.1) and colours. Doors face the square.
export const COTTAGES = Object.freeze([
  { id: 'cottage-west', x: -11.4, z: -0.6, w: 5.0, d: 4.2, wall: 2.4, roof: 2.0, door: Math.PI / 2, plaster: '#c9b48f', roofKind: 'thatch' },
  { id: 'cottage-east', x: 11.6, z: 2.6, w: 5.4, d: 4.0, wall: 2.5, roof: 2.1, door: -Math.PI / 2, plaster: '#b9a27e', roofKind: 'slate' },
  { id: 'cottage-back', x: 10.4, z: -7.4, w: 4.4, d: 3.8, wall: 2.2, roof: 1.8, door: -Math.PI / 2 + 0.0, plaster: '#c4ad86', roofKind: 'thatch' },
]);

// The footprint of a cottage as an axis-aligned box (it is turned in quarter turns).
export function cottageBox(c) {
  const quarter = Math.round(c.door / (Math.PI / 2));
  const sideways = Math.abs(quarter) % 2 === 1;
  const hw = (sideways ? c.d : c.w) / 2;
  const hd = (sideways ? c.w : c.d) / 2;
  return { x: c.x, z: c.z, hw, hd, h: c.wall + c.roof, kind: 'cottage', id: c.id };
}

export const LANTERNS = Object.freeze([
  { x: 1.0 - GATE_HALF - 0.25, z: FENCE_Z, kind: 'gate' }, // the gate is centred on the path (x 1.0)
  { x: 1.0 + GATE_HALF + 0.25, z: FENCE_Z, kind: 'gate' },
  { x: -2.1, z: -2.6, kind: 'post' },
  { x: 3.0, z: -4.8, kind: 'post' },
  { x: -9.05, z: 0.9, kind: 'door' }, // west cottage's door lamp
  { x: 9.35, z: 3.7, kind: 'door' }, // east cottage's door lamp
  { x: 8.25, z: -6.2, kind: 'door' },
  { x: 4.55, z: 0.75, kind: 'cart' }, // the peddler's cart lantern: the warmest light at the edge
]);

export const CART = Object.freeze({ x: 5.7, z: 2.4, hw: 0.95, hd: 1.55, h: 2.3 });
export const WELL = Object.freeze({ x: -4.9, z: -3.6, r: 0.95 });
export const WOODPILE = Object.freeze({ x: -7.4, z: 4.8, hw: 1.25, hd: 0.5, h: 1.0 });
export const DEN = Object.freeze({ x: SPAWNS.den.x, z: SPAWNS.den.z, hw: 1.7, hd: 1.2, h: 1.9 });
export const FIRE = Object.freeze({ x: SPAWNS.fire.x, z: SPAWNS.fire.z, r: 0.8 });
export const THORN_TREE = Object.freeze({ x: -9.6, z: 34.6, r: 0.6 });

// Everything solid inside (or at the rim of) the walkable region.
function buildSolids() {
  const boxes = [];
  const circles = [];
  for (const c of COTTAGES) boxes.push(cottageBox(c));
  // the fence: two runs from the gate out to the village's sides (posts every 2 m)
  const gx = pathX(FENCE_Z);
  boxes.push({ x: (VILLAGE.minX - 0.5 + gx - GATE_HALF) / 2, z: FENCE_Z, hw: (gx - GATE_HALF - (VILLAGE.minX - 0.5)) / 2, hd: 0.12, h: 1.1, kind: 'fence', id: 'fence-west' });
  boxes.push({ x: (gx + GATE_HALF + VILLAGE.maxX + 0.5) / 2, z: FENCE_Z, hw: (VILLAGE.maxX + 0.5 - (gx + GATE_HALF)) / 2, hd: 0.12, h: 1.1, kind: 'fence', id: 'fence-east' });
  boxes.push({ ...CART, kind: 'cart', id: 'cart' });
  boxes.push({ ...WOODPILE, kind: 'woodpile', id: 'woodpile' });
  boxes.push({ ...DEN, kind: 'den', id: 'den' });
  boxes.push({ x: 3.4, z: 23.6, hw: 1.7, hd: 0.36, h: 0.7, kind: 'log', id: 'log' }); // a fallen log across the path's edge
  circles.push({ ...WELL, kind: 'well', id: 'well', h: 1.0 });
  circles.push({ ...FIRE, kind: 'fire', id: 'fire', h: 0.5 });
  circles.push({ ...THORN_TREE, kind: 'tree', id: 'thorn-tree', h: 7 });
  for (const l of LANTERNS) if (l.kind !== 'cart' && l.kind !== 'door') circles.push({ x: l.x, z: l.z, r: 0.14, kind: 'lantern', id: `lantern-${l.x}-${l.z}`, h: 1.0 }); // a thin pole: never blocks sight
  // boulders and a stump
  circles.push({ x: -1.4, z: 15.8, r: 0.95, kind: 'rock', id: 'boulder-path', h: 1.3 });
  circles.push({ x: -4.3, z: 27.4, r: 0.45, kind: 'stump', id: 'stump', h: 0.5 });
  circles.push({ x: 6.6, z: 33.2, r: 1.0, kind: 'rock', id: 'standing-stone', h: 2.2 });
  circles.push({ x: -11.6, z: 41.5, r: 0.9, kind: 'rock', id: 'rim-rock-w', h: 1.2 });
  circles.push({ x: 10.2, z: 41.0, r: 0.7, kind: 'rock', id: 'rim-rock-e', h: 0.9 });
  circles.push({ x: 4.0, z: 52.2, r: 0.8, kind: 'rock', id: 'rim-rock-n', h: 1.0 });
  circles.push({ x: 12.2, z: -3.0, r: 0.5, kind: 'barrel', id: 'barrel', h: 1.0 });
  return { boxes, circles };
}
export const SOLIDS = buildSolids();

// ---------------------------------------------------------------- scenery placement (seeded)

// Trees, bushes, brambles, rocks, grass and flowers around the walkable region. Deterministic:
// the same forest every run. Each: { x, z, s (scale), r (rotation), k (kind), c (colour shift) }.
export function scatter(seed = LAYOUT_SEED, { quality = 'high' } = {}) {
  const rng = createRng(seed);
  const low = quality === 'low';
  const trees = [];
  const occupied = []; // { x, z, r }: trunks, bushes, rocks
  const treeSpots = []; // crowns keep a little apart
  const treeTooClose = (x, z, r) => {
    for (const o of treeSpots) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) return true;
    return false;
  };
  const blocked = (x, z, r) => {
    for (const o of occupied) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) return true;
    return false;
  };
  const nearSolid = (x, z, r) => {
    for (const b of SOLIDS.boxes) if (Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r) return true;
    for (const c of SOLIDS.circles) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return true;
    return false;
  };
  // the village's own ground (fields and gardens behind the cottages) stays fairly open
  const villageBack = (x, z) => z < FENCE_Z && Math.abs(x) < 26 && z > -24;
  const tries = low ? 2600 : 5200;
  for (let i = 0; i < tries; i++) {
    const x = rng.range(-50, 50);
    const z = rng.range(-26, 104);
    const out = outsideBy(x, z);
    if (out < 1.6) continue;
    if (villageBack(x, z) && rng.next() < 0.82) continue;
    // where the camera stands while the player is in the village: keep it clear of trees
    if (z < -4 && Math.abs(x) < 15) continue;
    // denser in the forest, thinning with distance from where the camera looks
    const far = Math.max(0, Math.abs(x) - 30) / 20 + Math.max(0, z - 80) / 30;
    if (rng.next() < far * 0.7) continue;
    const big = out > 4;
    const s = rng.range(0.8, 1.25) * (big ? rng.range(1, 1.35) : 1);
    const r = 1.4 * s;
    if (treeTooClose(x, z, r) || nearSolid(x, z, 1.5)) continue;
    const roll = rng.next();
    const nearClearing = Math.hypot(x - CLEARING.x, z - CLEARING.z) < CLEARING.r + 10;
    const k = nearClearing && roll < 0.22 ? 'thorn' : z < FENCE_Z - 2 && roll < 0.55 ? 'oak' : roll < 0.5 ? 'pine' : roll < 0.9 ? 'oak' : 'thorn';
    trees.push({ x, z, s, r: rng.range(0, Math.PI * 2), k, c: rng.range(-1, 1) });
    treeSpots.push({ x, z, r: r * 0.8 });
    occupied.push({ x, z, r: 0.45 * s }); // bushes and rocks keep off the trunk only
  }
  const bushes = [];
  const brambles = [];
  for (let i = 0; i < (low ? 1400 : 2800); i++) {
    const x = rng.range(-36, 36);
    const z = rng.range(-16, 70);
    const out = outsideBy(x, z);
    if (out < 0.35 || out > 9) continue;
    if (nearSolid(x, z, 0.9)) continue;
    if (blocked(x, z, 0.5)) continue;
    const thorny = z > 18 && rng.next() < (Math.hypot(x - CLEARING.x, z - CLEARING.z) < CLEARING.r + 6 ? 0.55 : 0.3);
    const s = rng.range(0.6, 1.2) * (out > 3 ? 1.25 : 1);
    (thorny ? brambles : bushes).push({ x, z, s, r: rng.range(0, Math.PI * 2), c: rng.range(-1, 1) });
    occupied.push({ x, z, r: 0.7 * s });
  }
  const rocks = [];
  for (let i = 0; i < (low ? 120 : 220); i++) {
    const x = rng.range(-40, 40);
    const z = rng.range(-18, 80);
    const out = outsideBy(x, z);
    if (out < 0.5) continue;
    if (blocked(x, z, 0.6) || nearSolid(x, z, 0.6)) continue;
    rocks.push({ x, z, s: rng.range(0.35, 1.1) * (out > 5 ? 1.6 : 1), r: rng.range(0, Math.PI * 2), c: rng.range(-1, 1) });
    occupied.push({ x, z, r: 0.5 });
  }
  // grass tufts and flowers: on grass, not on the path, the patches, or under solids
  const grass = [];
  const flowers = [];
  for (let i = 0; i < (low ? 1400 : 3600); i++) {
    const x = rng.range(-30, 30);
    const z = rng.range(-12, 62);
    if (pathDist(x, z) < PATH_HALF + 0.5) continue;
    if (inClearing(x, z) && Math.hypot(x - CLEARING.x, z - CLEARING.z) < 6.2) continue;
    if (inVillage(x, z) && Math.hypot(x - 0.8, z - 1.4) < 6) continue;
    if (nearSolid(x, z, 0.3)) continue;
    const out = outsideBy(x, z);
    if (out > 12) continue;
    const s = rng.range(0.6, 1.25);
    if (z < FENCE_Z && rng.next() < 0.12) flowers.push({ x, z, s, r: rng.range(0, 6.28), c: rng.int(0, 2) });
    else grass.push({ x, z, s, r: rng.range(0, Math.PI * 2), c: rng.range(-1, 1) });
  }
  // fallen leaves on the clearing's trampled floor and along the forest path
  const litter = [];
  for (let i = 0; i < (low ? 160 : 420); i++) {
    const inPath = rng.next() < 0.35;
    const a = rng.range(0, Math.PI * 2);
    const rr = Math.sqrt(rng.next()) * (CLEARING.r - 0.5);
    const z = inPath ? rng.range(FENCE_Z + 1, 33) : CLEARING.z + Math.sin(a) * rr;
    const x = inPath ? pathX(z) + rng.range(-4.5, 4.5) : CLEARING.x + Math.cos(a) * rr;
    if (nearSolid(x, z, 0.2)) continue;
    litter.push({ x, z, s: rng.range(0.7, 1.4), r: rng.range(0, 6.28), c: rng.int(0, 4) });
  }
  // glowing caps in the Thornwood: the clearing's rim, the thorn tree's roots, the path's end
  const mushrooms = [];
  for (let i = 0; i < 180 && mushrooms.length < (low ? 18 : 34); i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = rng.range(CLEARING.r - 1.5, CLEARING.r + 4);
    const x = CLEARING.x + Math.cos(a) * rr;
    const z = CLEARING.z + Math.sin(a) * rr;
    if (nearSolid(x, z, 0.3)) continue;
    mushrooms.push({ x, z, s: rng.range(0.6, 1.3), r: rng.range(0, 6.28) });
  }
  for (let i = 0; i < 8; i++) {
    const a = rng.range(0, Math.PI * 2);
    mushrooms.push({ x: THORN_TREE.x + Math.cos(a) * rng.range(0.9, 1.8), z: THORN_TREE.z + Math.sin(a) * rng.range(0.9, 1.8), s: rng.range(0.6, 1.1), r: rng.range(0, 6.28) });
  }
  return { trees, bushes, brambles, rocks, grass, flowers, mushrooms, litter };
}

// The trunks of the trees nearest the walkable region join the solids for sight lines (a foe
// behind a tree is out of sight). Trees farther out never matter: nothing walks there.
export function trunkCircles(trees) {
  const out = [];
  for (const t of trees) {
    if (outsideBy(t.x, t.z) > 5) continue;
    out.push({ x: t.x, z: t.z, r: (t.k === 'pine' ? 0.28 : t.k === 'thorn' ? 0.3 : 0.36) * t.s, kind: 'tree', h: 6 });
  }
  return out;
}

// ---------------------------------------------------------------- the way through

// Whether a body of radius `r` walks the straight line from a to b without leaving the walkable
// region or touching a solid (sampled every 0.4 m).
export function clearWalk(ax, az, bx, bz, r = 0.34) {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(d / 0.4));
  for (let i = 1; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n;
    const z = az + ((bz - az) * i) / n;
    if (!walkable(x, z, r * 0.8)) return false;
    for (const c of SOLIDS.circles) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return false;
    for (const b of SOLIDS.boxes) if (Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r) return false;
  }
  return true;
}

// The next point to walk toward on the way from a to b: b itself when the straight way is clear;
// else the way the place is joined (the square, the gate, the path's centre line, the clearing),
// so a person or an ally never walks into the fence or the trees between them. Pure.
export function routeStep(ax, az, bx, bz, r = 0.34) {
  if (clearWalk(ax, az, bx, bz, r)) return { x: bx, z: bz };
  const gx = pathX(FENCE_Z);
  const south = { x: gx, z: FENCE_Z - 1.4 };
  const north = { x: gx, z: FENCE_Z + 1.4 };
  const inSquare = (z) => z < FENCE_Z - 0.2;
  // through the gate, from whichever side
  if (inSquare(az) && !inSquare(bz)) {
    if (Math.hypot(ax - south.x, az - south.z) > 0.7 && Math.abs(ax - gx) > GATE_HALF - 0.6) return south;
    return north;
  }
  if (!inSquare(az) && inSquare(bz)) {
    if (az > FENCE_Z + 2.4) {
      const z = Math.max(FENCE_Z + 1.4, az - 2.5);
      return { x: pathX(z), z };
    }
    if (Math.hypot(ax - north.x, az - north.z) > 0.7 && Math.abs(ax - gx) > GATE_HALF - 0.6) return north;
    return south;
  }
  // along the path's centre line, a few steps toward b
  if (!inSquare(az)) {
    const dir = Math.sign(bz - az) || 1;
    const z = Math.max(FENCE_Z + 1.4, Math.min(CLEARING.z, az + dir * 2.5));
    const step = { x: pathX(z), z };
    if (Math.hypot(step.x - ax, step.z - az) > 0.5) return step;
  }
  // inside the square (round a cottage, the cart or the well): the nearest open turn
  const dx = bx - ax;
  const dz = bz - az;
  const l = Math.hypot(dx, dz) || 1;
  for (const turn of [0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) {
    const c = Math.cos(turn);
    const sn = Math.sin(turn);
    const x = ax + ((dx * c - dz * sn) / l) * 1.5;
    const z = az + ((dx * sn + dz * c) / l) * 1.5;
    if (clearWalk(ax, az, x, z, r)) return { x, z };
  }
  return { x: bx, z: bz };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
