// What you put in your hall: the shop's list, where things may stand, and the way around them (pure).
//   run.things: [{ k, x, z, r (turned), door, paid }]
import { DOORS, HALL, PILLARS } from './data.js';

export const ITEMS = Object.freeze({
  wall: { name: 'Bone wall', price: 12, text: 'Heroes must walk around it or break it. You step over it.', r: 2 },
  spikes: { name: 'Spikes', price: 15, text: 'Stabs heroes who step on it. Move it, and they forget where it is.', r: 1.1 },
  tar: { name: 'Black tar', price: 18, text: 'Heroes who cross it go at half speed.', r: 2.3 },
  gate: { name: 'Iron gate', price: 28, text: 'On a door. Holds a runner for 5 seconds. Up to three on each door.', r: 0 },
  soldier: { name: 'Bone soldier', price: 35, text: 'Fights beside you and hunts those who run. Rises again every night.', r: 0.6 },
  mage: { name: 'Bone mage', price: 48, text: 'Throws cold bolts from far. Rises again every night.', r: 0.6 },
  tower: { name: 'Skull tower', price: 60, text: 'Shoots the nearest hero every two seconds. It cannot be broken.', r: 0.9 },
});
export const ITEM_IDS = Object.freeze(Object.keys(ITEMS));
export const MOST = 60;
export const GATE_TIME = 5;
export const WALL_TIME = 4;
export const countOf = (run, k) => run.things.filter((t) => t.k === k).length;
const FIGHTS = ['soldier', 'mage', 'tower']; // helpers get dear quickly: you must still fight
// every one of a kind costs a little more than the last
// (nothing costs anything in the endless gold game)
export const priceOf = (run, k) => (run.free ? 0 : Math.round(ITEMS[k].price * Math.pow(FIGHTS.includes(k) ? 1.42 : 1.14, countOf(run, k))));
// the gold a hero carries
export const goldOf = (night, running) => Math.round((7 + night * 0.9) * (running ? 1.5 : 1));

export const nearDoor = (x, z) => DOORS.reduce((a, d) => (Math.hypot(d.x - x, d.z - z) < Math.hypot(a.x - x, a.z - z) ? d : a));
// Where a thing really lands when you point at x, z.
export function snap(k, x, z, r = 0) {
  if (k === 'gate') {
    const d = nearDoor(x, z);
    return { k, x: d.x, z: d.z, door: d.name, r: d.x ? 1 : 0 };
  }
  if (k === 'wall') return r ? { k, x: Math.floor(x) + 0.5, z: Math.round(z), r: 1 } : { k, x: Math.round(x), z: Math.floor(z) + 0.5, r: 0 };
  return { k, x: Math.round(x * 2) / 2, z: Math.round(z * 2) / 2, r: 0 };
}
// Why it cannot stand there, or null when it can.
export function blocked(run, t) {
  const most = run.free ? 100 : MOST;
  if (run.things.length >= most) return `The hall is full (${most} things)`;
  if (t.k === 'gate') return run.things.filter((o) => o.k === 'gate' && o.door === t.door).length >= 3 ? 'This door has three gates already' : null;
  const [w, d] = t.k === 'wall' ? (t.r ? [0.5, 2] : [2, 0.5]) : [ITEMS[t.k].r, ITEMS[t.k].r];
  if (Math.abs(t.x) + w > HALL.x || t.z + d > HALL.z || t.z - d < -HALL.z + 6) return 'Not there';
  if (DOORS.some((q) => Math.hypot(q.x - t.x, q.z - t.z) < 3.6 + (t.k === 'wall' ? 1 : 0))) return 'Too close to the door';
  if (PILLARS.some((p) => Math.abs(p.x - t.x) < w + p.r && Math.abs(p.z - t.z) < d + p.r)) return 'A pillar stands there';
  for (const o of run.things) {
    if (o.k === 'gate') continue;
    const [ow, od] = o.k === 'wall' ? (o.r ? [0.5, 2] : [2, 0.5]) : [ITEMS[o.k].r * 0.8, ITEMS[o.k].r * 0.8];
    if (Math.abs(o.x - t.x) < w * 0.9 + ow - 0.05 && Math.abs(o.z - t.z) < d * 0.9 + od - 0.05) return 'Something stands there';
  }
  return null;
}
export function buy(run, k, x, z, r) {
  const t = snap(k, x, z, r);
  const price = priceOf(run, k);
  const why = blocked(run, t) || (run.gold < price ? `Not enough gold: it costs ${price}` : null);
  if (why) return { why };
  run.gold -= price;
  run.things.push({ ...t, paid: price });
  return { t };
}
// The thing at a place (for taking it back), or null.
export function thingAt(run, x, z) {
  let best = null;
  let bd = 1.6;
  for (const t of run.things) {
    const d = t.k === 'wall' ? Math.max(0, Math.abs(t.x - x) - (t.r ? 0.5 : 2)) + Math.max(0, Math.abs(t.z - z) - (t.r ? 2 : 0.5)) : Math.max(0, Math.hypot(t.x - x, t.z - z) - (t.k === 'gate' ? 1.5 : ITEMS[t.k].r));
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return best;
}
// Move a thing: take it out of the hall, then put it down somewhere else, or back where it was.
export function lift(run, t) {
  run.things.splice(run.things.indexOf(t), 1);
}
export function putDown(run, old, x, z, r) {
  const t = { ...snap(old.k, x, z, r), paid: old.paid };
  const why = blocked(run, t);
  if (why) return { why };
  run.things.push(t);
  return { t };
}
export function takeBack(run, t) {
  run.things.splice(run.things.indexOf(t), 1);
  run.gold += t.paid || 0;
}

// ---- the way around walls: a map of 1 m squares, and the distance of each to a goal ----
const W = Math.ceil(HALL.x * 2) + 2;
const D = HALL.z * 2 + 2;
const OX = Math.floor(-HALL.x) - 1;
const OZ = -HALL.z - 1;
const cell = (x, z) => Math.max(0, Math.min(W - 1, Math.floor(x) - OX)) + Math.max(0, Math.min(D - 1, Math.floor(z) - OZ)) * W;
const AROUND = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];
export function createWays(walls) {
  const wallAt = new Array(W * D).fill(null);
  const solid = new Uint8Array(W * D);
  for (let i = 0; i < W * D; i++) {
    const x = (i % W) + OX + 0.5;
    const z = Math.floor(i / W) + OZ + 0.5;
    if (Math.abs(x) > HALL.x || Math.abs(z) > HALL.z || PILLARS.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 0.35)) solid[i] = 1;
  }
  const cellsOf = (w) => [-1.5, -0.5, 0.5, 1.5].map((k) => cell(w.x + (w.r ? 0 : k), w.z + (w.r ? k : 0)));
  for (const w of walls) for (const c of cellsOf(w)) wallAt[c] = w;
  const ways = {
    get any() {
      return walls.some((w) => w.left > 0);
    },
    drop(w) {
      for (const c of cellsOf(w)) if (wallAt[c] === w) wallAt[c] = null;
    },
    // Is a wall on the straight line?
    hits(x0, z0, x1, z1) {
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.45);
      for (let i = 1; i <= n; i++) if (wallAt[cell(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n)]) return true;
      return false;
    },
    // Distances to a goal. Breaking a wall counts as a long way round.
    field(x, z) {
      const f = new Float32Array(W * D).fill(1e9);
      const heap = [];
      const push = (d, i) => {
        let k = heap.push([d, i]) - 1;
        while (k > 0) {
          const p = (k - 1) >> 1;
          if (heap[p][0] <= heap[k][0]) break;
          [heap[p], heap[k]] = [heap[k], heap[p]];
          k = p;
        }
      };
      const pop = () => {
        const top = heap[0];
        const end = heap.pop();
        if (heap.length) {
          heap[0] = end;
          for (let k = 0; ; ) {
            const a = k * 2 + 1;
            if (a >= heap.length) break;
            const c = a + 1 < heap.length && heap[a + 1][0] < heap[a][0] ? a + 1 : a;
            if (heap[k][0] <= heap[c][0]) break;
            [heap[c], heap[k]] = [heap[k], heap[c]];
            k = c;
          }
        }
        return top;
      };
      const s = cell(x, z);
      f[s] = 0;
      push(0, s);
      while (heap.length) {
        const [d, i] = pop();
        if (d > f[i]) continue;
        const cx = i % W;
        const cz = (i - cx) / W;
        for (const [ax, az, len] of AROUND) {
          const nx = cx + ax;
          const nz = cz + az;
          if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
          const j = nx + nz * W;
          if (solid[j]) continue;
          // no cutting corners
          if (ax && az && (solid[cx + nz * W] || solid[nx + cz * W] || wallAt[cx + nz * W] || wallAt[nx + cz * W])) continue;
          const e = d + len + (wallAt[i] ? 15 : 0);
          if (e < f[j] - 1e-4) {
            f[j] = e;
            push(e, j);
          }
        }
      }
      return f;
    },
    // The next step from here: { x, z, wall (it stands in the way: break it) }
    next(f, x, z) {
      const i = cell(x, z);
      const cx = i % W;
      const cz = (i - cx) / W;
      let best = null;
      let bd = f[i];
      for (const [ax, az] of AROUND) {
        const nx = cx + ax;
        const nz = cz + az;
        if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
        const j = nx + nz * W;
        if (ax && az && (solid[cx + nz * W] || solid[nx + cz * W] || wallAt[cx + nz * W] || wallAt[nx + cz * W])) continue;
        // a step into a wall costs the breaking of it
        const v = f[j] + (wallAt[j] ? 15 : 0);
        if (f[j] < 1e8 && v < bd + (wallAt[j] ? 1.1 : -1e-4) && (!best || v < best.v)) best = { v, x: nx + OX + 0.5, z: nz + OZ + 0.5, wall: wallAt[j] };
      }
      return best;
    },
  };
  return ways;
}
export const wallBox = (w) => (w.r ? [0.4, 2] : [2, 0.4]);
