// The woodcutter's stands are real trees (god game, fix round 3; DESIGN §56.3; the author: "there's
// a guy who should cut trees, but he's literally going to the same place each day and just
// sitting there").
//
// Before this round a stand was only a number (`economy.places[id].n`): Oswin walked to one tile
// at the near coppice every day and stood there (no tool in hand, so he never swung), while the
// number went down and up again. Now each stand of trees is the standing trees within STAND_R
// tiles of its place on the map (the near coppice, the far coppice out in the hem, and the near
// wilds past the wood's north edge), its number is how many stand, and the woodcutter walks to a
// standing tree, swings his axe at it, and fells it: it goes over and leaves a stump, which grows
// back in REGROW_DAYS days (saved, by the tree's id: the world keeps its positions).
//
//   treesOf(game, pid)          the tree objects of a stand (cached; standing or felled)
//   standing(game, pid)         the standing ones
//   nearestStanding(game, pid, x, y)
//   workSpot(game, tree)        a free spot beside the tree to swing from, and the way to face
//   fell(game, tree, days, dir) the tree goes over (no logs on the ground: he carries the wood)
//   regrow(game, felled, day)   stumps whose day has come stand again (not under anyone's feet)

import { PLACES } from './economy_data.js';
import { TILE } from '../core/constants.js';

export const STAND_R = 7; // tiles around the place's tile
export const REGROW_DAYS = 4; // a felled tree stands again after this many days

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

const cache = new WeakMap(); // game.objects -> { pid: [trees] }

export function treesOf(game, pid) {
  const P = PLACES[pid];
  const O = game?.objects;
  if (!P || P.kind !== 'trees' || !O?.all) return [];
  let c = cache.get(O);
  if (!c) cache.set(O, (c = {}));
  if (c[pid] && c[pid].every((t) => !t.removed)) return c[pid];
  const [tx, ty] = P.tile;
  const r2 = STAND_R * STAND_R;
  const list = (O.all() || []).filter((o) => o.objType === 'tree' && !o.removed && !o.story && (o.tx - tx) ** 2 + (o.ty - ty) ** 2 <= r2);
  list.sort((a, b) => (a.tx - tx) ** 2 + (a.ty - ty) ** 2 - ((b.tx - tx) ** 2 + (b.ty - ty) ** 2));
  c[pid] = list;
  return list;
}

export const isStanding = (t) => !!t && !t.removed && !t.state?.depleted && !t._fall;

export function standing(game, pid) {
  return treesOf(game, pid).filter(isStanding);
}

export function nearestStanding(game, pid, x, y, skip = null) {
  let best = null;
  let bd = Infinity;
  for (const t of standing(game, pid)) {
    if (t === skip) continue;
    const d = (t.x - x) ** 2 + (t.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return best;
}

// Where to stand to swing at a tree: the free tile below it (facing up), else a side, else above.
export function workSpot(game, tree) {
  const tx = tree.tx ?? Math.floor(tree.x / TILE);
  const ty = tree.ty ?? Math.floor((tree.y - 1) / TILE);
  const free = (x, y) => !safe(() => game.isBlockedTile?.(x, y), true) && !safe(() => game.map?.isSolidTile?.(x, y), false);
  for (const [dx, dy, face] of [[0, 1, 'up'], [1, 0, 'left'], [-1, 0, 'right'], [0, -1, 'down']]) {
    if (free(tx + dx, ty + dy)) return { x: (tx + dx) * TILE + TILE / 2 + (dx ? -dx * 3 : 0), y: (ty + dy) * TILE + (dy > 0 ? 6 : TILE / 2 + 2), face, tree: tree.id };
  }
  return { x: tree.x, y: tree.y + 8, face: 'up', tree: tree.id };
}

// The tree goes over (away from the axe) and leaves its stump; it stands again in `days` days.
export function fell(game, tree, days = REGROW_DAYS, dir = 1) {
  if (!isStanding(tree)) return false;
  const ok = typeof tree.fell === 'function' ? tree.fell(dir, null) : false;
  if (!ok) {
    tree.state.depleted = true;
  }
  const t = game?.clock?.t ?? 0;
  // The world's own regrowth waits past ours (ours goes by the day, saved by the economy).
  tree.state.regrowAt = t + (days + 2) * 900;
  safe(() => tree.markDirty?.());
  safe(() => tree._changed?.(true));
  safe(() => game.audio?.play?.('chop', { x: tree.x, y: tree.y, volume: 0.6 }));
  return true;
}

// Stumps whose day has come stand again. felled: { treeId: day } (edited in place).
export function regrow(game, felled, day) {
  const O = game?.objects;
  let n = 0;
  for (const [id, d] of Object.entries(felled || {})) {
    if (d > day) continue;
    const t = safe(() => O?.get?.(id), null);
    if (!t || t.removed) {
      delete felled[id];
      continue;
    }
    if (!t.state?.depleted) {
      delete felled[id];
      continue;
    }
    // Never on top of someone standing there: tomorrow, then.
    const busy = safe(() => typeof t._canRegrowNow === 'function' && !t._canRegrowNow(), false);
    if (busy) {
      felled[id] = day + 1;
      continue;
    }
    if (typeof t._regrow === 'function') t._regrow();
    else {
      t.state.depleted = false;
      t.state.regrowAt = 0;
    }
    t._fall = null;
    safe(() => t.markDirty?.());
    delete felled[id];
    n++;
  }
  return n;
}

// A saved stump made a stump again on load (a tree the world's own save did not keep).
export function restoreFelled(game, felled) {
  const O = game?.objects;
  for (const id of Object.keys(felled || {})) {
    const t = safe(() => O?.get?.(id), null);
    if (t && !t.removed && !t.state.depleted) {
      t.state.depleted = true;
      t.state.regrowAt = (game?.clock?.t ?? 0) + 99 * 900;
    }
  }
}
