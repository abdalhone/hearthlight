// The floor: rooms, walls, furniture, what can be used and where. Pure data and path finding (no three.js).
// x grows to the right, z towards the camera. One unit is about 0.8 m (a person stands 2.2 units tall).

export const ROOMS = [
  { id: 'r0', kind: 'bedroom', apt: 1, x0: -22, x1: -14, z0: -9, z1: -2, floor: '#b98d5f', wall: '#8fb0ad' },
  { id: 'r1', kind: 'bedroom', apt: 1, x0: -14, x1: -6, z0: -9, z1: -2, floor: '#a97d55', wall: '#c9a27e' },
  { id: 'kitchen', kind: 'kitchen', name: 'Kitchen', x0: -6, x1: 6, z0: -9, z1: -2, floor: '#d9d2c2', wall: '#d8b765', tiles: '#c5bcaa' },
  { id: 'r2', kind: 'bedroom', apt: 2, x0: 6, x1: 14, z0: -9, z1: -2, floor: '#a97d55', wall: '#a7a3c9' },
  { id: 'r3', kind: 'bedroom', apt: 2, x0: 14, x1: 22, z0: -9, z1: -2, floor: '#b98d5f', wall: '#9dba8c' },
  { id: 'hall', kind: 'hall', name: 'Corridor', x0: -22, x1: 22, z0: -2, z1: 2, floor: '#7c6f74', wall: '#7c6f74' },
  { id: 'r4', kind: 'bedroom', apt: 3, x0: -15, x1: -6, z0: 2, z1: 9, floor: '#b0845a', wall: '#c98f86' },
  { id: 'lounge', kind: 'lounge', name: 'Common room', x0: -6, x1: 6, z0: 2, z1: 9, floor: '#9b7350', wall: '#7f9a8a' },
  { id: 'laundry', kind: 'laundry', name: 'Laundry', x0: 6, x1: 14, z0: 2, z1: 9, floor: '#b9c4c6', wall: '#7d9db0', tiles: '#a7b4b7' },
];
export const BEDROOMS = ROOMS.filter((r) => r.kind === 'bedroom');
export const roomById = Object.fromEntries(ROOMS.map((r) => [r.id, r]));
export function roomAt(x, z) {
  for (const r of ROOMS) if (x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) return r.id;
  return null;
}

// Walls: along x (h) or along z (v). `gaps` are doorways [from, to].
const D = 1.0; // half a doorway
const door = (c) => [c - D, c + D];
export const DOORS = { r0: -18, r1: -10, kitchen: 0, r2: 10, r3: 18, r4: -10.5, lounge: 0, laundry: 10 };
export const WALLS = [
  { a: 'h', z: -9, from: -22, to: 22, h: 3, gaps: [] },
  { a: 'h', z: -2, from: -22, to: 22, h: 0.45, gaps: [door(-18), door(-10), [-1.6, 1.6], door(10), door(18)] },
  { a: 'h', z: 2, from: -22, to: -15, h: 0.45, gaps: [] },
  { a: 'h', z: 2, from: 14, to: 22, h: 0.45, gaps: [] },
  { a: 'h', z: 2, from: -15, to: 14, h: 1.25, gaps: [door(-10.5), [-1.6, 1.6], door(10)] },
  { a: 'h', z: 9, from: -15, to: 14, h: 0.35, gaps: [] },
  { a: 'v', x: -22, from: -9, to: -2, h: 2.4, gaps: [] },
  { a: 'v', x: -22, from: -2, to: 2, h: 0.45, gaps: [] },
  { a: 'v', x: 22, from: -9, to: -2, h: 2.4, gaps: [] },
  { a: 'v', x: 22, from: -2, to: 2, h: 0.45, gaps: [] },
  { a: 'v', x: -14, from: -9, to: -2, h: 2.4, gaps: [[-4.6, -2.8]] },
  { a: 'v', x: -6, from: -9, to: -2, h: 2.4, gaps: [] },
  { a: 'v', x: 6, from: -9, to: -2, h: 2.4, gaps: [] },
  { a: 'v', x: 14, from: -9, to: -2, h: 2.4, gaps: [[-4.6, -2.8]] },
  { a: 'v', x: -15, from: 2, to: 9, h: 1.25, gaps: [] },
  { a: 'v', x: -6, from: 2, to: 9, h: 1.25, gaps: [] },
  { a: 'v', x: 6, from: 2, to: 9, h: 1.25, gaps: [] },
  { a: 'v', x: 14, from: 2, to: 9, h: 1.25, gaps: [] },
];

// Half sizes on the floor of the pieces that stand in the way.
const SIZE = {
  bed_single_A: [0.8, 1.5], bed_single_B: [0.8, 1.5], cabinet_medium: [1, 0.5], cabinet_medium_decorated: [1, 0.5], cabinet_small: [0.5, 0.5],
  table_small: [0.5, 0.5], table_medium: [1, 1], table_medium_long: [1.5, 1], table_low: [1.2, 0.75], armchair: [0.9, 0.8], armchair_pillows: [0.9, 0.8],
  couch_pillows: [1.5, 0.8], lamp_standing: [0.3, 0.3], cactus_medium_A: [0.4, 0.4], k_kitchentable_A_large: [1.5, 1], k_oven: [1, 1], k_fridge_A_decorated: [1, 1],
  k_kitchencounter_sink: [1, 1], k_kitchencounter_straight_A: [1, 1], k_kitchencounter_straight_A_decorated: [1, 1], k_kitchencounter_straight_B: [1, 1],
  k_stove_multi_decorated: [1, 1], k_crate: [0.6, 0.6], washer: [0.9, 0.9], chute: [0.7, 0.5], plant: [0.55, 0.55], chair_A: [0.35, 0.35], chair_B: [0.35, 0.35], chair_C: [0.35, 0.35], chair_stool: [0.3, 0.3], k_table_round_B: [1.5, 1.5], tv: [1.1, 0.4], rack: [1.3, 0.35], lift: [1.2, 0.3], mail: [0.9, 0.25], board: [0, 0],
};

// m: model, x, z, y, r (quarter turns), s scale, solid
export const PROPS = [];
const put = (m, x, z, o = {}) => PROPS.push({ m, x, z, y: o.y || 0, r: o.r || 0, s: o.s || 1, solid: o.solid ?? (!!SIZE[m] && !o.y), room: o.room });

// Search spots, beds, seats, chore places.
export const SPOTS = []; // {room, kind, x, z (where the thing is), sx, sz (where you stand), y}
export const BEDS = {}; // room -> {x, z, y, r, sx, sz}
export const SEATS = []; // {room, x, z, r (facing), y}
export const SPOT_KINDS = ['photo', 'diary', 'phone', 'letter', 'drawer'];

function bedroom(id, v) {
  const r = roomById[id];
  const w = r.x1 - r.x0;
  const f = v.flip ? -1 : 1; // mirrored left to right
  const cx = (r.x0 + r.x1) / 2;
  const X = (lx) => cx + f * lx;
  const Z = (lz) => r.z0 + lz;
  const e = w / 2;
  // the bed in a back corner, its head to the wall
  put(v.bed, X(-e + 1.15), Z(1.75), { r: 0 });
  BEDS[id] = { x: X(-e + 1.15), z: Z(1.75), sx: X(-e + 2.6), sz: Z(2.6) };
  put(v.rug, X(0.2), Z(4.1), { s: 1.15 });
  // night table with the diary
  put('table_small', X(-e + 2.65), Z(0.75));
  put('lamp_table', X(-e + 2.45), Z(0.6), { y: 1, s: 0.75 });
  put('book_single', X(-e + 2.85), Z(1.0), { y: 1, s: 1.2 });
  SPOTS.push({ room: id, kind: 'diary', x: X(-e + 2.85), z: Z(1.0), y: 1.1, sx: X(-e + 2.75), sz: Z(1.85) });
  // chest of drawers with the photo on it
  put('cabinet_medium', X(0.75), Z(0.7));
  SPOTS.push({ room: id, kind: 'drawer', x: X(0.35), z: Z(0.95), y: 0.6, sx: X(0.25), sz: Z(1.75) });
  put(v.frame, X(1.25), Z(0.7), { y: 1, s: 1.15 });
  SPOTS.push({ room: id, kind: 'photo', x: X(1.25), z: Z(0.7), y: 1.4, sx: X(1.35), sz: Z(1.75) });
  put(v.art, X(0.5), Z(0.12), { y: 2.1 });
  // the desk with the letter
  put('table_medium', X(e - 1.2), Z(1.3));
  put('chair_B', X(e - 1.2), Z(2.65), { r: 2, solid: false });
  put('book_set', X(e - 0.75), Z(0.75), { y: 1 });
  put('letter', X(e - 1.45), Z(1.6), { y: 1.01 });
  SPOTS.push({ room: id, kind: 'letter', x: X(e - 1.45), z: Z(1.6), y: 1.05, sx: X(e - 2.6), sz: Z(1.9) });
  if (id !== 'r4') put('shelf_B_small_decorated', X(e - 1.2), Z(0.02), { y: 2.0 }); // (its back wall is cut low)
  // the armchair with the phone on a small table
  put(v.seat, X(-e + 1.3), Z(5.4), { r: f });
  SEATS.push({ room: id, x: X(-e + 1.45), z: Z(5.4), r: f, y: 0.12, sx: X(-e + 2.6), sz: Z(5.4) });
  put('table_small', X(e - 1), Z(5.6), { s: 0.8 });
  put('phone', X(e - 1), Z(5.6), { y: 0.81 });
  SPOTS.push({ room: id, kind: 'phone', x: X(e - 1), z: Z(5.6), y: 0.9, sx: X(e - 2), sz: Z(5.5) });
  put('lamp_standing', X(-e + 0.6), Z(4.05), { s: 0.95 });
  put(v.plant, X(e - 0.7), Z(3.8), { s: 0.9 });
}
bedroom('r0', { bed: 'bed_single_A', rug: 'rug_oval_A', frame: 'pictureframe_standing_A', art: 'pictureframe_large_B', seat: 'armchair_pillows', plant: 'cactus_medium_A' });
bedroom('r1', { bed: 'bed_single_B', rug: 'rug_rectangle_stripes_B', frame: 'pictureframe_standing_B', art: 'pictureframe_medium', seat: 'armchair', plant: 'plant', flip: true });
bedroom('r2', { bed: 'bed_single_A', rug: 'rug_rectangle_A', frame: 'pictureframe_standing_B', art: 'pictureframe_large_A', seat: 'armchair', plant: 'plant' });
bedroom('r3', { bed: 'bed_single_B', rug: 'rug_oval_B', frame: 'pictureframe_standing_A', art: 'pictureframe_large_B', seat: 'armchair_pillows', plant: 'cactus_medium_A', flip: true });
bedroom('r4', { bed: 'bed_single_A', rug: 'rug_rectangle_stripes_A', frame: 'pictureframe_standing_A', art: 'plank', seat: 'armchair_pillows', plant: 'plant' });

// kitchen
put('k_fridge_A_decorated', -4.8, -7.9);
put('k_kitchencounter_straight_A_decorated', -2.8, -7.95);
put('k_oven', -0.8, -7.95);
put('k_kitchencounter_straight_B', 1.2, -7.95);
put('k_kitchencounter_sink', 3.2, -7.95);
put('k_kitchencounter_straight_A', 5, -7.95, { s: 0.98 });
put('k_dishrack_plates', 5, -7.9, { y: 1, s: 0.8 });
put('shelf_B_large_decorated', 1.4, -8.95, { y: 2 });
put('k_table_round_B', 0, -4.35, { s: 0.95 });
put('k_plate', -0.7, -4.65, { y: 0.96, s: 0.8 });
put('k_plate', 0.7, -4.05, { y: 0.96, s: 0.8 });
put('k_bowl', 0.1, -4.45, { y: 0.96, s: 0.8 });
export const TABLE = { x: 0, z: -4.35 };
export const MEETING = [0, 1, 2, 3, 4].map((i) => {
  const a = Math.PI / 2 + (i * Math.PI * 2) / 5;
  const x = TABLE.x + Math.cos(a) * 2.15;
  const z = TABLE.z + Math.sin(a) * 1.95;
  return { x, z, a: Math.atan2(TABLE.x - x, TABLE.z - z) };
});
for (const s of MEETING) PROPS.push({ m: 'chair_A', x: s.x, z: s.z, y: 0, r: 0, rot: s.a, s: 1, solid: false });

// common room
put('rug_rectangle_B', 0, 5.4, { s: 1.6 });
put('couch_pillows', 0, 8.0, { r: 2 });
put('table_low', 0, 5.1);
put('book_set', 0.6, 5.0, { y: 0.5 });
put('armchair', -3.4, 5.4, { r: 1 });
put('armchair_pillows', 3.4, 5.4, { r: 3 });
put('tv', -3.6, 2.75, {});
put('plant', 5.2, 2.9, { s: 1.35 });
put('plant', -5.2, 8.2, { s: 1.1 });
put('lamp_standing', 5.2, 8.1);
SEATS.push({ room: 'lounge', x: -0.75, z: 7.8, r: 2, y: 0.12, sx: -0.8, sz: 6.5 }, { room: 'lounge', x: 0.75, z: 7.8, r: 2, y: 0.12, sx: 0.8, sz: 6.5 }, { room: 'lounge', x: -3.25, z: 5.4, r: 1, y: 0.12, sx: -2, sz: 5.4 }, { room: 'lounge', x: 3.25, z: 5.4, r: 3, y: 0.12, sx: 2, sz: 5.4 });

// laundry
put('washer', 7.3, 3.2);
put('washer', 9.4 + 2.6, 3.2);
put('rack', 9.6, 7.4);
put('k_crate', 13, 5.6);
put('cabinet_medium', 7.3, 7.9, { r: 2 });

// corridor
put('chute', 21.2, -1.3);
put('plant', -21.2, 1.2, { s: 1.2 });
put('plant', 21.2, 1.2);
put('mail', -14, 1.72);
put('board', 5, 1.95, { solid: false });
put('rug_rectangle_stripes_B', -4, 0, { s: 0.9 });
put('rug_rectangle_stripes_B', 4, 0, { s: 0.9 });

// Where chores are done: sx, sz is where you stand.
export const STATIONS = {
  cook: { x: -0.8, z: -7.4, y: 1.4, sx: -0.8, sz: -6.55, room: 'kitchen' },
  dishes: { x: 3.2, z: -7.4, y: 1.4, sx: 3.2, sz: -6.55, room: 'kitchen' },
  coffee: { x: 1.2, z: -7.4, y: 1.4, sx: 1.2, sz: -6.55, room: 'kitchen' },
  fridge: { x: -4.8, z: -7, y: 1.6, sx: -4.8, sz: -6.4, room: 'kitchen' },
  wash: { x: 7.3, z: 3.2, y: 1.2, sx: 7.4, sz: 4.7, room: 'laundry' },
  hang: { x: 9.6, z: 7.4, y: 1.4, sx: 9.6, sz: 6.5, room: 'laundry' },
  rubbish: { x: 21.2, z: -1.2, y: 1.2, sx: 20.1, sz: -0.4, room: 'hall' },
  mail: { x: -14, z: 1.7, y: 1.2, sx: -14, sz: 0.8, room: 'hall' },
  plants: { x: 5.2, z: 2.9, y: 1.4, sx: 4.1, sz: 3.6, room: 'lounge' },
  hallplant: { x: -21.2, z: 1.2, y: 1.4, sx: -20.2, sz: 0.4, room: 'hall' },
  books: { x: 0.6, z: 5.0, y: 0.7, sx: 1.8, sz: 4.4, room: 'lounge' },
  sweep: { x: 6.5, z: 0, y: 0.1, sx: 6.5, sz: 0, room: 'hall' },
};

// ---------------------------------------------------------------- walking
export const CELL = 0.25;
const GX0 = -22.5;
const GZ0 = -9.5;
const GW = Math.round(45 / CELL);
const GH = Math.round(19 / CELL);
const grid = new Uint8Array(GW * GH);
const R = 0.3; // a person's half width
function block(x0, z0, x1, z1) {
  for (let j = Math.max(0, Math.floor((z0 - R - GZ0) / CELL)); j <= Math.min(GH - 1, Math.floor((z1 + R - GZ0) / CELL)); j++)
    for (let i = Math.max(0, Math.floor((x0 - R - GX0) / CELL)); i <= Math.min(GW - 1, Math.floor((x1 + R - GX0) / CELL)); i++) {
      const cx = GX0 + (i + 0.5) * CELL;
      const cz = GZ0 + (j + 0.5) * CELL;
      if (cx > x0 - R && cx < x1 + R && cz > z0 - R && cz < z1 + R) grid[j * GW + i] = 1;
    }
}
export function wallParts(w) {
  const out = [];
  let a = w.from;
  for (const [g0, g1] of [...w.gaps].sort((p, q) => p[0] - q[0])) {
    if (g0 > a) out.push([a, g0]);
    a = g1;
  }
  if (a < w.to) out.push([a, w.to]);
  return out;
}
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) if (!roomAt(GX0 + (i + 0.5) * CELL, GZ0 + (j + 0.5) * CELL)) grid[j * GW + i] = 1;
for (const w of WALLS) for (const [a, b] of wallParts(w)) (w.a === 'h' ? block(a, w.z - 0.1, b, w.z + 0.1) : block(w.x - 0.1, a, w.x + 0.1, b));
for (const p of PROPS) {
  if (!p.solid || !SIZE[p.m]) continue;
  const [hx, hz] = SIZE[p.m].map((v) => v * p.s);
  const t = p.r % 2 !== 0;
  block(p.x - (t ? hz : hx), p.z - (t ? hx : hz), p.x + (t ? hz : hx), p.z + (t ? hx : hz));
}
const cellOf = (x, z) => [Math.floor((x - GX0) / CELL), Math.floor((z - GZ0) / CELL)];
export function walkable(x, z) {
  const [i, j] = cellOf(x, z);
  return i >= 0 && j >= 0 && i < GW && j < GH && !grid[j * GW + i];
}
export function nearestFree(x, z) {
  if (walkable(x, z)) return { x, z };
  for (let r = 1; r < 24; r++) {
    let best = null;
    for (let a = 0; a < 32; a++) {
      const nx = x + Math.cos((a * Math.PI) / 16) * r * CELL;
      const nz = z + Math.sin((a * Math.PI) / 16) * r * CELL;
      if (walkable(nx, nz)) { best = { x: nx, z: nz }; break; }
    }
    if (best) return best;
  }
  return null;
}
function clear(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.ceil(d / 0.1);
  for (let i = 0; i <= n; i++) if (!walkable(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
  return true;
}
// A* over the grid, then straightened. Returns [{x,z}…] or null.
export function findPath(x0, z0, x1, z1) {
  const s = nearestFree(x0, z0);
  const t = nearestFree(x1, z1);
  if (!s || !t) return null;
  if (clear(s.x, s.z, t.x, t.z)) return [t];
  const [si, sj] = cellOf(s.x, s.z);
  const [ti, tj] = cellOf(t.x, t.z);
  const g = new Float32Array(GW * GH).fill(Infinity);
  const from = new Int32Array(GW * GH).fill(-1);
  const heap = [];
  const push = (k, f) => {
    heap.push([f, k]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[i][0] <= heap[c][0]) break;
        [heap[c], heap[i]] = [heap[i], heap[c]];
        i = c;
      }
    }
    return top[1];
  };
  const sk = sj * GW + si;
  const tk = tj * GW + ti;
  g[sk] = 0;
  push(sk, 0);
  const done = new Uint8Array(GW * GH);
  while (heap.length) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    if (k === tk) break;
    const i = k % GW;
    const j = (k / GW) | 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
        const nk = nj * GW + ni;
        if (grid[nk] || (di && dj && (grid[j * GW + ni] || grid[nj * GW + i]))) continue;
        const c = g[k] + (di && dj ? 1.414 : 1);
        if (c < g[nk]) {
          g[nk] = c;
          from[nk] = k;
          push(nk, c + Math.hypot(ti - ni, tj - nj));
        }
      }
  }
  if (from[tk] < 0) return null;
  const pts = [];
  for (let k = tk; k !== sk; k = from[k]) pts.push({ x: GX0 + ((k % GW) + 0.5) * CELL, z: GZ0 + (((k / GW) | 0) + 0.5) * CELL });
  pts.reverse();
  pts[pts.length - 1] = t;
  const out = [];
  let cur = s;
  let i = 0;
  while (i < pts.length) {
    let far = i;
    for (let k = Math.min(pts.length - 1, i + 40); k > i; k--) if (clear(cur.x, cur.z, pts[k].x, pts[k].z)) { far = k; break; }
    out.push(pts[far]);
    cur = pts[far];
    i = far + 1;
  }
  return out;
}
