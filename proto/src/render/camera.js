// The third-person action camera (proto/DESIGN.md §4.2, §5a.4). BASE wrote the first one; the 3D
// round rebuilt it for real 3D characters: the player looks around freely with the mouse.
//
//   const rig = createCameraRig(camera);        // camera: a THREE.PerspectiveCamera
//   rig.follow(entity)                          // whom to follow (the player)
//   rig.look(dx, dy)                            // mouse movement (CSS px): turns the view at once
//   rig.update(dt, { moving, pointerX })        // every fixed step (game time); pointerX: the
//                                               // free mouse (?mouselock=0) swings the view
//   rig.apply(alpha, realDt)                    // every render: places the THREE camera
//   rig.yaw / rig.pitch / rig.distance          // as drawn (WASD reads yaw)
//   rig.baseYaw                                 // the player's own view (cut-ins turn around it)
//   rig.setBase({ yaw, pitch, distance })       // WORLD: the place's resting pitch and distance
//   rig.zoom(steps)                             // mouse wheel: +1 out, -1 in, within limits
//   rig.setWorld({ colliders, trees, groundAt }) // what the camera must never go inside
//   rig.lockOn(entity | null) / rig.locked      // frames the player and a foe (Q, middle mouse)
//   rig.settings() / rig.setSensitivity(v) / rig.setInvertY(on)   // a Settings screen calls these
//   rig.addTrauma(0..1) / rig.shake(strength, seconds)   // camera shake (trauma: hits, parries)
//   rig.kickFov(degrees)                        // a short widening (a roll)
//   rig.cutin({...}) -> Promise / rig.endCut() / rig.setShot(shot | null)   // WORLD's cinema
//   rig.groundAt(ndcX, ndcY) / rig.toScreen({x,y,z}, w, h)
//
// Feel: the look point follows the player on a critically damped spring (frame-rate independent:
// no jitter at low frame rates), a little ahead of where they move and with a slight shoulder
// offset (the player stands a little left of centre). The mouse turns the view directly (no lag,
// no smoothing to fight). After a moment without the mouse while walking, the view eases back
// behind the player. Pitch stays within PITCH_MIN..PITCH_MAX. Collision: a sphere cast from the
// look point back to the eye against the world's solids and the forest's trunks and crowns keeps
// the lens out of every mesh (pulls in at once, eases back out slowly); WORLD's dissolve still
// thins whatever stands between the lens and the player. Shake uses a trauma model (offset grows
// with trauma squared, smooth noise, decays in real time): it never makes the view swim.
//
// Cut-ins and establishing shots work as before (WORLD's world/cinema.js): a cut frames the
// player and a subject around the player's own view (`baseYaw`) within SWING_MAX, and hands back
// smoothly by easing to the follow pose.
//
// Angles follow core/math.js: yaw 0 looks toward +z (north), PI/2 toward +x; a camera looking
// along +z has +x on its LEFT. Pitch is how far the camera looks down (radians).

import * as THREE from 'three';
import { clamp, damp, lerp, wrapAngle, angleDiff, facingOf } from '../core/math.js';

export const CAMERA = {
  baseYaw: 0.2, // where the view starts (the village looks north, a slight side angle)
  pitch: 0.34, // ~19° down: the resting pitch (WORLD's places nudge it)
  distance: 6.6,
  height: 1.78, // the look point: just over the player's head (the player stands low in the frame)
  shoulder: 0.62, // metres the view sits to the player's right (the player a little left)
  lead: 0.28, // seconds of the player's velocity the look point runs ahead…
  leadMax: 1.1, // …at most this far
  followOmega: 9, // the look point's spring (1/s): quick, never snappy
  followOmegaY: 6,
  turnRate: 14, // the view's pose catches up with what it wants (1/s)
  recentreAfter: 1.3, // seconds without the mouse before the view eases behind a walking player
  recentreRate: 0.9, // (1/s)
  lockRate: 7, // how quickly the view turns to frame a locked foe (1/s)
  cutRate: 3, // how quickly a cut-in moves to its framing (1/s), unless the cut says
  sensitivity: 1, // mouse: × SENS_BASE radians per CSS px
  radius: 0.3, // the lens's sphere (collision)
  easeOut: 2.6, // collision: the lens comes in at once, and goes back out this slowly (1/s)
  fovKickDecay: 5,
  traumaDecay: 1.5, // trauma lost per second (real time)
  shakeMax: 0.32, // metres of offset at full trauma
  shakeRoll: 0.035, // radians of roll at full trauma
};
export const SENS_BASE = 0.0026; // radians per CSS px at sensitivity 1
export const SENS_MIN = 0.2;
export const SENS_MAX = 3;
export const SWING_MAX = 0.42; // a cut-in's or a shot's yaw stays within this of the player's view
export const PITCH_MIN = -0.32; // looking up a little (the canopy, the sky)
export const PITCH_MAX = 1.1; // ~63° down
export const DIST_MIN = 1.2; // any pose (collision may pull closer still)
export const DIST_MAX = 14;
export const ZOOM_MIN = 3.2; // the wheel's own range
export const ZOOM_MAX = 9.5;

// Enforce the limits on a cut-in's or a shot's pose: yaw within SWING_MAX of base, pitch and
// distance in range. (The follow pose has no yaw limit: the player looks anywhere.)
export function clampPose(pose, baseYaw) {
  const off = clamp(angleDiff(pose.yaw, baseYaw), -SWING_MAX, SWING_MAX);
  pose.yaw = wrapAngle(baseYaw + off);
  pose.pitch = clamp(pose.pitch, PITCH_MIN, PITCH_MAX);
  pose.distance = clamp(pose.distance, DIST_MIN, DIST_MAX);
  return pose;
}

// The camera's eye for a pose looking at `target` (pure: tested).
export function eyeOf(target, { yaw, pitch, distance }) {
  const back = Math.cos(pitch) * distance;
  return {
    x: target.x - Math.sin(yaw) * back,
    y: target.y + Math.sin(pitch) * distance,
    z: target.z - Math.cos(yaw) * back,
  };
}

// With the mouse free (`?mouselock=0`), the pointer's horizontal place (-1..1, right = +) swings
// the view toward it, with a dead zone, at most SWING_MAX (the first version's feel). A camera
// looking along +z has +x on its LEFT, so a pointer on the right lowers the yaw.
export const SWING_DEAD = 0.3;
export function swingFor(pointerX, dead = SWING_DEAD) {
  if (pointerX == null || !Number.isFinite(pointerX)) return 0;
  const a = Math.abs(pointerX);
  if (a <= dead) return 0;
  return -Math.sign(pointerX) * ((a - dead) / (1 - dead)) * SWING_MAX;
}

// Where a cut-in looks and from how far (pure: tested). `subject` and `who` are points.
export function cutFraming(subject, who, { focus = 0.5, distance = 6.5, height = 1.2 } = {}) {
  const tx = who.x + (subject.x - who.x) * focus;
  const tz = who.z + (subject.z - who.z) * focus;
  const sep = Math.hypot(subject.x - who.x, subject.z - who.z);
  return {
    x: tx,
    y: (subject.y || 0) + height,
    z: tz,
    // both must fit: about 0.75 m of distance per metre apart past 3 m
    distance: Math.max(distance, distance + (sep - 3) * 0.75),
  };
}

// A critically damped spring step (pure: tested): moves `st.x` toward `target` with velocity
// `st.v`; frame-rate independent (the same path at 20 fps as at 144).
export function springStep(st, target, omega, dt) {
  const x = st.x - target;
  const o = omega * dt;
  const ex = Math.exp(-o);
  const temp = (st.v + omega * x) * dt;
  st.v = (st.v - omega * temp) * ex;
  st.x = target + (x + temp) * ex;
  return st;
}

// ---- collision (pure: tested) ----

// Turn the world's solids and the forest into the shapes the lens must stay out of:
//   boxes { x, z, hw, hd, y0, y1 }, cylinders { x, z, r, y0, y1 }, spheres { x, y, z, r }
// Trees: a trunk and a crown by kind (world/flora.js sizes); scatter trees carry s (scale).
export function cameraShapes({ colliders = null, trees = [] } = {}) {
  const boxes = [];
  const cyls = [];
  const spheres = [];
  for (const b of colliders?.boxes || []) {
    // a cottage's roof rises over its walls: the whole box stands to its ridge
    boxes.push({ x: b.x, z: b.z, hw: b.hw, hd: b.hd, y0: -1, y1: b.h ?? 2 });
  }
  for (const c of colliders?.circles || []) {
    if (c.kind === 'tree' && c.fromTrees) continue;
    cyls.push({ x: c.x, z: c.z, r: c.r, y0: -1, y1: c.h ?? 1.5 });
  }
  for (const t of trees) {
    const s = t.s || 1;
    const ys = t.ys || 1;
    if (t.k === 'pine') {
      cyls.push({ x: t.x, z: t.z, r: 0.26 * s, y0: -1, y1: 2.2 * s * ys });
      // the tiers: wide low, narrow high
      cyls.push({ x: t.x, z: t.z, r: 1.55 * s, y0: 1.3 * s * ys, y1: 3.3 * s * ys });
      cyls.push({ x: t.x, z: t.z, r: 1.05 * s, y0: 3.3 * s * ys, y1: 5.2 * s * ys });
      cyls.push({ x: t.x, z: t.z, r: 0.6 * s, y0: 5.2 * s * ys, y1: 6.6 * s * ys });
    } else if (t.k === 'thorn') {
      cyls.push({ x: t.x, z: t.z, r: 0.32 * s, y0: -1, y1: 3 * s * ys });
      spheres.push({ x: t.x + 0.1 * s, y: 3.75 * s * ys, z: t.z, r: 1.35 * s });
    } else {
      cyls.push({ x: t.x, z: t.z, r: 0.34 * s, y0: -1, y1: 2.8 * s * ys });
      spheres.push({ x: t.x, y: 3.9 * s * ys, z: t.z, r: 2.05 * s });
      spheres.push({ x: t.x + 1.1 * s, y: 3.3 * s * ys, z: t.z + 0.35 * s, r: 1.4 * s });
      spheres.push({ x: t.x - 0.95 * s, y: 3.5 * s * ys, z: t.z - 0.4 * s, r: 1.45 * s });
    }
  }
  return { boxes, cyls, spheres };
}

// A ray (o + d·t, t in 0..1) against a sphere grown by r: the first t it enters, or null.
function raySphere(o, d, c, R) {
  const fx = o.x - c.x;
  const fy = o.y - c.y;
  const fz = o.z - c.z;
  const a = d.x * d.x + d.y * d.y + d.z * d.z;
  const b = 2 * (fx * d.x + fy * d.y + fz * d.z);
  const cc = fx * fx + fy * fy + fz * fz - R * R;
  if (cc <= 0) return 0; // starts inside
  const disc = b * b - 4 * a * cc;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}
// …against a vertical cylinder (radius R, y0..y1), grown by r.
function rayCyl(o, d, c, r) {
  const R = c.r + r;
  const y0 = c.y0 - r;
  const y1 = c.y1 + r;
  const fx = o.x - c.x;
  const fz = o.z - c.z;
  const inside = fx * fx + fz * fz <= R * R && o.y >= y0 && o.y <= y1;
  if (inside) return 0;
  let best = null;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-12) {
    const b = 2 * (fx * d.x + fz * d.z);
    const cc = fx * fx + fz * fz - R * R;
    const disc = b * b - 4 * a * cc;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0 && t <= 1) {
        const y = o.y + d.y * t;
        if (y >= y0 && y <= y1) best = t;
      }
    }
  }
  // the caps
  if (Math.abs(d.y) > 1e-12) {
    for (const yc of [y1, y0]) {
      const t = (yc - o.y) / d.y;
      if (t < 0 || t > 1) continue;
      const x = fx + d.x * t;
      const z = fz + d.z * t;
      if (x * x + z * z <= R * R && (best == null || t < best)) best = t;
    }
  }
  return best;
}
// …against an axis-aligned box grown by r (slab test).
function rayBox(o, d, b, r) {
  const min = [b.x - b.hw - r, b.y0 - r, b.z - b.hd - r];
  const max = [b.x + b.hw + r, b.y1 + r, b.z + b.hd + r];
  const oo = [o.x, o.y, o.z];
  const dd = [d.x, d.y, d.z];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dd[i]) < 1e-12) {
      if (oo[i] < min[i] || oo[i] > max[i]) return null;
      continue;
    }
    let a = (min[i] - oo[i]) / dd[i];
    let bb = (max[i] - oo[i]) / dd[i];
    if (a > bb) [a, bb] = [bb, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, bb);
    if (t0 > t1) return null;
  }
  return t0;
}

// The share (0..1) of the way from `from` to `to` a sphere of `radius` can travel before it
// touches any shape (1: the whole way). Ground: `groundAt(x, z)` keeps it above the hills.
export function castCamera(from, to, radius, shapes, groundAt = null) {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  let t = 1;
  const minX = Math.min(from.x, to.x) - radius - 3;
  const maxX = Math.max(from.x, to.x) + radius + 3;
  const minZ = Math.min(from.z, to.z) - radius - 3;
  const maxZ = Math.max(from.z, to.z) + radius + 3;
  const near = (x, z, ext) => x + ext >= minX && x - ext <= maxX && z + ext >= minZ && z - ext <= maxZ;
  for (const b of shapes.boxes) {
    if (!near(b.x, b.z, Math.max(b.hw, b.hd))) continue;
    const h = rayBox(from, d, b, radius);
    if (h != null && h < t) t = h;
  }
  for (const c of shapes.cyls) {
    if (!near(c.x, c.z, c.r)) continue;
    const h = rayCyl(from, d, c, radius);
    if (h != null && h < t) t = h;
  }
  for (const s of shapes.spheres) {
    if (!near(s.x, s.z, s.r)) continue;
    const h = raySphere(from, d, s, s.r + radius);
    if (h != null && h < t) t = h;
  }
  if (groundAt) {
    // march the line: the lens stays `radius` above the ground
    const n = 12;
    for (let i = 1; i <= n; i++) {
      const k = (i / n) * t;
      const x = from.x + d.x * k;
      const z = from.z + d.z * k;
      const y = from.y + d.y * k;
      if (y < groundAt(x, z) + radius) {
        t = Math.max(0, ((i - 1) / n) * t);
        break;
      }
    }
  }
  return Math.max(0, t);
}

// Is a point inside any shape (checks: the lens is never inside a mesh)?
export function insideAny(p, shapes, margin = 0) {
  for (const b of shapes.boxes) if (Math.abs(p.x - b.x) < b.hw + margin && Math.abs(p.z - b.z) < b.hd + margin && p.y > b.y0 - margin && p.y < b.y1 + margin) return b.kind || 'box';
  for (const c of shapes.cyls) if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 < (c.r + margin) ** 2 && p.y > c.y0 - margin && p.y < c.y1 + margin) return 'cylinder';
  for (const s of shapes.spheres) if ((p.x - s.x) ** 2 + (p.y - s.y) ** 2 + (p.z - s.z) ** 2 < (s.r + margin) ** 2) return 'sphere';
  return null;
}

// ---- lock-on and aim assist (pure: tested) ----

// Who can be locked on: awake foes and people who stand against you, alive, within `range`.
export function lockable(e, player) {
  if (!e || e === player || e.removed || !e.alive || !e.look) return false;
  if (e.kind === 'foe') return true;
  return e.kind === 'person' && e.team === 'outlaw';
}

// The best target to lock: near and near the middle of the view.
export function pickLockTarget(player, candidates, camYaw, { range = 16 } = {}) {
  let best = null;
  let bs = Infinity;
  for (const e of candidates) {
    if (!lockable(e, player)) continue;
    const dx = e.pos.x - player.pos.x;
    const dz = e.pos.z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > range) continue;
    const off = Math.abs(angleDiff(facingOf(dx, dz), camYaw));
    if (off > 1.5 && d > 4) continue; // behind the camera and not close
    const score = d + off * 6;
    if (score < bs) {
      bs = score;
      best = e;
    }
  }
  return best;
}

// Tab: the next target to the right of the current one on screen (wrapping round).
export function nextLockTarget(player, current, candidates, camYaw, { range = 16 } = {}) {
  const list = [];
  for (const e of candidates) {
    if (!lockable(e, player)) continue;
    const dx = e.pos.x - player.pos.x;
    const dz = e.pos.z - player.pos.z;
    if (Math.hypot(dx, dz) > range) continue;
    // right of the view = a lower yaw: sort by how far right
    list.push({ e, a: -angleDiff(facingOf(dx, dz), camYaw) });
  }
  if (!list.length) return null;
  list.sort((p, q) => p.a - q.a);
  const i = list.findIndex((x) => x.e === current);
  return list[(i + 1) % list.length].e;
}

// Where an attack goes when nothing is locked: the foe in front (within a cone around `dir`, the
// way the player pushes or the camera looks) and within reach, else `dir` itself.
export function assistFacing(player, candidates, dir, { reach = 3.4, cone = 0.9 } = {}) {
  let best = null;
  let bs = Infinity;
  for (const e of candidates) {
    if (!lockable(e, player)) continue;
    const dx = e.pos.x - player.pos.x;
    const dz = e.pos.z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > reach + (e.radius || 0.3)) continue;
    const off = Math.abs(angleDiff(facingOf(dx, dz), dir));
    if (off > cone) continue;
    const score = d + off * 2.5;
    if (score < bs) {
      bs = score;
      best = e;
    }
  }
  return best ? { facing: facingOf(best.pos.x - player.pos.x, best.pos.z - player.pos.z), target: best } : { facing: dir, target: null };
}

// smooth noise for the shake (sum of sines at odd ratios: never repeats visibly)
function noise(t, seed) {
  return (Math.sin(t * 17.3 + seed) + Math.sin(t * 29.1 + seed * 2.1) * 0.6 + Math.sin(t * 41.7 + seed * 3.7) * 0.35) / 1.95;
}

const STORE_KEY = 'thornwood.camera';
function loadSettings() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
    const s = raw ? JSON.parse(raw) : null;
    return s && typeof s === 'object' ? s : {};
  } catch {
    return {};
  }
}
function saveSettings(s) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch {
    /* private window: the settings live for this page only */
  }
}

export function createCameraRig(camera, opts = {}) {
  const cfg = { ...CAMERA, ...opts };
  const saved = opts.noStore ? {} : loadSettings();
  const settings = {
    sensitivity: clamp(Number.isFinite(saved.sensitivity) ? saved.sensitivity : cfg.sensitivity, SENS_MIN, SENS_MAX),
    invertY: !!saved.invertY,
  };
  const target = { x: 0, y: cfg.height, z: 0 };
  const prevTarget = { ...target };
  const spring = { x: { x: 0, v: 0 }, y: { x: cfg.height, v: 0 }, z: { x: 0, v: 0 } };
  const lead = { x: 0, z: 0 };
  const base = { yaw: cfg.baseYaw, pitch: cfg.pitch, distance: cfg.distance };
  const free = { yaw: cfg.baseYaw, pitch: cfg.pitch }; // the player's own view
  const pose = { yaw: free.yaw, pitch: free.pitch, distance: base.distance };
  const prevPose = { ...pose };
  const drawn = { yaw: pose.yaw, pitch: pose.pitch, distance: pose.distance, shot: false };
  let zoomDist = cfg.distance;
  let zoomOff = 0; // the wheel's offset from the place's resting distance
  let who = null;
  let aim = null;
  let cut = null;
  let shot = null;
  let lock = null;
  let focus = null; // someone the view frames without a lock (a talk)
  let lastLook = -1e9; // game time of the last mouse look
  let time = 0;
  let realT = 0;
  let trauma = 0;
  let fovKick = 0;
  let baseFov = camera?.fov || 45;
  let collDist = null; // the lens's distance after collision (per frame, real time)
  let shapes = { boxes: [], cyls: [], spheres: [] };
  let groundFn = null;
  let blendBack = 0; // after a cut-in: a slower, smooth hand-back
  let swing = 0; // the free mouse's swing (?mouselock=0)
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const v = new THREE.Vector3();
  const listeners = { cutin: new Set(), cutout: new Set() };
  const stats = { pulledIn: 0, lastCast: 1 };

  function lookPoint() {
    if (!who) return null;
    return { x: who.pos.x, y: (who.pos.y || 0) + cfg.height, z: who.pos.z };
  }

  const rig = {
    camera,
    config: cfg,
    stats,
    get yaw() {
      return drawn.shot ? drawn.yaw : pose.yaw;
    },
    set yaw(v) {
      // tests and old callers may set the yaw directly
      pose.yaw = prevPose.yaw = free.yaw = drawn.yaw = wrapAngle(v);
    },
    get pitch() {
      return drawn.shot ? drawn.pitch : pose.pitch;
    },
    get distance() {
      return drawn.shot ? drawn.distance : pose.distance;
    },
    get baseYaw() {
      return free.yaw;
    },
    get basePose() {
      return { ...base };
    },
    get cutting() {
      return !!cut;
    },
    get cut() {
      return cut ? { until: cut.until, kind: cut.kind || null, priority: cut.priority, letterbox: cut.letterbox } : null;
    },
    get time() {
      return time;
    },
    get locked() {
      return lock && lock.alive && !lock.removed ? lock : null;
    },
    get trauma() {
      return trauma;
    },
    get collisionDistance() {
      return collDist;
    },
    follow(e) {
      who = e;
      rig.snapTarget();
    },
    snapTarget() {
      const lp = lookPoint();
      if (!lp) return;
      spring.x = { x: lp.x, v: 0 };
      spring.y = { x: lp.y, v: 0 };
      spring.z = { x: lp.z, v: 0 };
      lead.x = lead.z = 0;
      Object.assign(target, lp);
      Object.assign(prevTarget, lp);
    },
    setAim(p) {
      aim = p;
    },
    setBase({ yaw = null, pitch = base.pitch, distance = base.distance } = {}) {
      if (yaw != null) base.yaw = wrapAngle(yaw);
      base.pitch = clamp(pitch * 0.8, 0.1, 0.8); // the 3D view sits a little lower than the sprites' did
      base.distance = clamp(distance * 0.78, ZOOM_MIN, ZOOM_MAX); // the places' numbers were set for flat sprites
    },
    // Jump to the settled pose now (a restart, a teleport, getting up).
    snap() {
      rig.snapTarget();
      free.yaw = who ? wrapAngle(base.yaw) : free.yaw;
      free.pitch = base.pitch;
      pose.yaw = free.yaw;
      pose.pitch = free.pitch;
      zoomDist = clamp(base.distance + zoomOff, ZOOM_MIN, ZOOM_MAX);
      pose.distance = zoomDist;
      Object.assign(prevPose, pose);
      collDist = null;
    },
    // Mouse look: CSS px of movement. Turns the view at once (no smoothing to fight).
    look(dx, dy) {
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const k = SENS_BASE * settings.sensitivity;
      const dyaw = lock ? 0 : -dx * k; // a locked view keeps the foe framed
      const dpitch = dy * k * (settings.invertY ? -1 : 1);
      free.yaw = wrapAngle(free.yaw + dyaw);
      free.pitch = clamp(free.pitch + dpitch, PITCH_MIN, PITCH_MAX);
      if (!cut) {
        pose.yaw = wrapAngle(pose.yaw + dyaw);
        prevPose.yaw = wrapAngle(prevPose.yaw + dyaw);
        const np = clamp(pose.pitch + dpitch, PITCH_MIN, PITCH_MAX);
        prevPose.pitch += np - pose.pitch;
        pose.pitch = np;
      }
      if (Math.abs(dx) + Math.abs(dy) > 0.5) lastLook = time;
    },
    settings: () => ({ ...settings }),
    setSensitivity(v) {
      if (!Number.isFinite(+v)) return settings.sensitivity;
      settings.sensitivity = clamp(+v, SENS_MIN, SENS_MAX);
      if (!opts.noStore) saveSettings(settings);
      return settings.sensitivity;
    },
    setInvertY(on) {
      settings.invertY = !!on;
      if (!opts.noStore) saveSettings(settings);
      return settings.invertY;
    },
    zoom(steps) {
      zoomOff = clamp(zoomOff + steps * 0.6, ZOOM_MIN - base.distance, ZOOM_MAX - base.distance);
    },
    setWorld({ colliders = null, trees = [], groundAt = null } = {}) {
      shapes = cameraShapes({ colliders, trees });
      groundFn = groundAt;
      collDist = null;
    },
    get shapes() {
      return shapes;
    },
    // Frame someone over the player's shoulder (a talk) until null; a lock wins over it.
    setFocus(e) {
      focus = e && !e.removed ? e : null;
    },
    get focus() {
      return focus;
    },
    lockOn(e) {
      lock = e && e.alive && !e.removed ? e : null;
      return lock;
    },
    addTrauma(x) {
      trauma = clamp(trauma + (x || 0), 0, 1);
    },
    // old callers: a shake of `strength` (metres) for `seconds`
    shake(strength = 0.15, seconds = 0.25) {
      rig.addTrauma(clamp(strength * 1.6 + seconds * 0.4, 0, 0.8));
    },
    kickFov(deg = 4) {
      fovKick = Math.max(fovKick, deg);
    },
    // A short framed moment (see the file's head). Resolves true when it ends, false when a newer
    // cut-in replaces it. A lower priority never replaces a running one.
    cutin({ target: t, duration = 1.6, distance = 6.5, pitch = 0.36, yawOffset = 0.25, letterbox = true, rate = cfg.cutRate, focus = 0.5, height = 1.2, kind = null, priority = 1 } = {}) {
      if (cut && priority < cut.priority) return Promise.resolve(false);
      if (cut) cut.resolve(false);
      return new Promise((resolve) => {
        cut = { target: t, until: time + duration, pose: { distance, pitch, yawOffset }, rate, focus, height, kind, priority, resolve, letterbox };
        for (const fn of listeners.cutin) fn(cut);
      });
    },
    endCut() {
      if (!cut) return;
      const c = cut;
      cut = null;
      blendBack = 1;
      c.resolve(true);
      for (const fn of listeners.cutout) fn(c);
    },
    setShot(s) {
      shot = s && s.weight > 0 ? s : null;
    },
    on(name, fn) {
      listeners[name]?.add(fn);
      return () => listeners[name]?.delete(fn);
    },
    update(dt, { moving = null, pointerX = null } = {}) {
      time += dt;
      Object.assign(prevTarget, target);
      Object.assign(prevPose, pose);
      if (cut && time >= cut.until) rig.endCut();
      if (lock && (!lock.alive || lock.removed || (who && Math.hypot(lock.pos.x - who.pos.x, lock.pos.z - who.pos.z) > 22))) lock = null;
      zoomDist = clamp(base.distance + zoomOff, ZOOM_MIN, ZOOM_MAX);
      const want = { yaw: free.yaw, pitch: free.pitch, distance: zoomDist };
      let tx;
      let ty;
      let tz;
      let rate = cfg.turnRate;
      if (cut) {
        const p = cut.target?.pos || cut.target || { x: 0, y: 0, z: 0 };
        const q = who?.pos || p;
        const f = cutFraming(p, q, cut);
        tx = f.x;
        ty = f.y;
        tz = f.z;
        want.yaw = free.yaw + cut.pose.yawOffset;
        want.pitch = cut.pose.pitch;
        want.distance = clamp(f.distance, DIST_MIN, DIST_MAX);
        rate = cut.rate;
      } else if (who) {
        const lp = lookPoint();
        // the lead: where the player goes, smoothed
        const vx = who.vel?.x || 0;
        const vz = who.vel?.z || 0;
        let lx = vx * cfg.lead;
        let lz = vz * cfg.lead;
        const ll = Math.hypot(lx, lz);
        if (ll > cfg.leadMax) {
          lx *= cfg.leadMax / ll;
          lz *= cfg.leadMax / ll;
        }
        const kl = damp(2.5, dt);
        lead.x += (lx - lead.x) * kl;
        lead.z += (lz - lead.z) * kl;
        tx = lp.x + lead.x;
        ty = lp.y;
        tz = lp.z + lead.z;
        const speed = Math.hypot(vx, vz);
        const isMoving = moving ?? speed > 0.8;
        const framed = lock || (focus && !focus.removed ? focus : null);
        if (framed) {
          // frame the player and the foe (or the one you talk to): look from behind the player,
          // toward them
          const dx = framed.pos.x - who.pos.x;
          const dz = framed.pos.z - who.pos.z;
          const sep = Math.hypot(dx, dz);
          if (sep > 0.3) {
            // look past the player's shoulder at the foe: turned a little left of the line to it,
            // so the foe stands to the right of the player on screen (never hidden behind them)
            // (at the duel's range, about a metre, the angle grows to 0.95 rad so the foe stands
            // clear of the player's body; locked on, the keys go by the line to the foe, not by
            // this angle: entities/player.js)
            const toFoe = facingOf(dx, dz) + clamp(Math.atan2(1.25, sep), 0.12, 0.95);
            free.yaw = wrapAngle(free.yaw + angleDiff(toFoe, free.yaw) * damp(cfg.lockRate, dt));
          }
          // the look point leans toward the foe, never so far the player leaves the frame
          const shift = Math.min(1.8, sep * 0.3);
          if (sep > 0.3) {
            tx += (dx / sep) * shift;
            tz += (dz / sep) * shift;
          }
          want.yaw = free.yaw;
          want.distance = lock ? clamp(zoomDist + Math.max(0, sep - 3) * 0.3, ZOOM_MIN, ZOOM_MAX + 2) : clamp(Math.min(zoomDist, 4.6) + Math.max(0, sep - 2.5) * 0.4, ZOOM_MIN, ZOOM_MAX); // a talk comes a little closer
          free.pitch += (clamp(free.pitch, 0.18, 0.55) - free.pitch) * damp(3, dt);
          want.pitch = free.pitch;
        } else if (isMoving && time - lastLook > cfg.recentreAfter) {
          // the view eases back behind a walking player (never while they come toward the lens)
          const heading = facingOf(vx, vz);
          const off = angleDiff(heading, free.yaw);
          if (Math.abs(off) < 2.3) {
            const k = damp(cfg.recentreRate * clamp(speed / 3.6, 0.3, 1.2), dt) * (1 - Math.abs(off) / 2.3);
            free.yaw = wrapAngle(free.yaw + off * k);
          }
          free.pitch += (base.pitch - free.pitch) * damp(0.5, dt);
          want.yaw = free.yaw;
          want.pitch = free.pitch;
        }
      }
      // the free mouse swings the view toward the pointer (only when the game passes it)
      swing = lerp(swing, cut || lock ? 0 : swingFor(pointerX), damp(2, dt));
      if (!cut && !lock) want.yaw = wrapAngle(want.yaw + swing);
      if (tx != null) {
        // the look point's spring (frame-rate independent; a cut-in moves at its own rate)
        if (cut) {
          const k = damp(Math.max(4, cut.rate * 1.3), dt);
          spring.x.x += (tx - spring.x.x) * k;
          spring.y.x += (ty - spring.y.x) * k;
          spring.z.x += (tz - spring.z.x) * k;
          spring.x.v = spring.y.v = spring.z.v = 0;
        } else {
          const om = blendBack > 0 ? lerp(cfg.followOmega, 4, blendBack) : cfg.followOmega;
          springStep(spring.x, tx, om, dt);
          springStep(spring.y, ty, cfg.followOmegaY, dt);
          springStep(spring.z, tz, om, dt);
        }
        target.x = spring.x.x;
        target.y = spring.y.x;
        target.z = spring.z.x;
      }
      if (blendBack > 0) {
        blendBack = Math.max(0, blendBack - dt / 0.9);
        rate = lerp(rate, 3.5, blendBack);
      }
      const kp = damp(rate, dt);
      pose.yaw = wrapAngle(pose.yaw + angleDiff(want.yaw, pose.yaw) * kp);
      pose.pitch += (want.pitch - pose.pitch) * kp;
      pose.distance += (want.distance - pose.distance) * damp(cut ? rate : 6, dt);
      pose.pitch = clamp(pose.pitch, PITCH_MIN, PITCH_MAX);
      pose.distance = clamp(pose.distance, DIST_MIN, DIST_MAX);
      if (cut) clampPose(pose, free.yaw);
      void aim;
    },
    // Place the THREE camera for this frame (alpha: interpolation between the last two steps;
    // realDt: real seconds since the last frame, for the collision's ease and the shake).
    apply(alpha = 1, realDt = 1 / 60) {
      const rdt = clamp(Number.isFinite(realDt) ? realDt : 1 / 60, 0, 0.1);
      realT += rdt;
      const tg = {
        x: lerp(prevTarget.x, target.x, alpha),
        y: lerp(prevTarget.y, target.y, alpha),
        z: lerp(prevTarget.z, target.z, alpha),
      };
      const p = {
        yaw: wrapAngle(prevPose.yaw + angleDiff(pose.yaw, prevPose.yaw) * alpha),
        pitch: lerp(prevPose.pitch, pose.pitch, alpha),
        distance: lerp(prevPose.distance, pose.distance, alpha),
      };
      let shoulderK = cut ? 0 : 1;
      if (shot) {
        const w = clamp(shot.weight, 0, 1);
        tg.x = lerp(tg.x, shot.target.x, w);
        tg.y = lerp(tg.y, shot.target.y, w);
        tg.z = lerp(tg.z, shot.target.z, w);
        p.yaw = wrapAngle(p.yaw + angleDiff(shot.yaw, p.yaw) * w);
        p.pitch = lerp(p.pitch, shot.pitch, w);
        p.distance = lerp(p.distance, shot.distance, w);
        clampPose(p, free.yaw);
        shoulderK *= 1 - w;
      }
      drawn.yaw = p.yaw;
      drawn.pitch = p.pitch;
      drawn.distance = p.distance;
      drawn.shot = !!shot;
      // the shoulder: the view sits to the player's right (camera right = (-cos yaw, sin yaw))
      const rx = -Math.cos(p.yaw);
      const rz = Math.sin(p.yaw);
      const sh = cfg.shoulder * shoulderK * clamp((p.distance - 1.5) / 3, 0, 1);
      tg.x += rx * sh;
      tg.z += rz * sh;
      // collision, first leg: the shoulder and the lead never put the look point inside a wall
      // (cast from the player's head out to it)
      if (who && !cut && (!shot || shot.weight < 0.5)) {
        const hx = lerp(who.prev?.x ?? who.pos.x, who.pos.x, alpha);
        const hz = lerp(who.prev?.z ?? who.pos.z, who.pos.z, alpha);
        const head = { x: hx, y: (who.pos.y || 0) + cfg.height, z: hz };
        const t1 = castCamera(head, tg, cfg.radius, shapes, groundFn);
        if (t1 < 1) {
          const k = Math.max(0, t1 - 0.02);
          tg.x = head.x + (tg.x - head.x) * k;
          tg.y = head.y + (tg.y - head.y) * k;
          tg.z = head.z + (tg.z - head.z) * k;
        }
      }
      let eye = eyeOf(tg, p);
      // collision, second leg: from the look point back to the eye
      if (!shot || shot.weight < 0.5) {
        const frac = castCamera(tg, eye, cfg.radius, shapes, groundFn);
        stats.lastCast = frac;
        const full = p.distance;
        const allowed = Math.max(0.25, full * frac);
        // pull in at once (never inside a mesh, not for one frame), ease back out slowly
        if (collDist == null || allowed < collDist) collDist = allowed;
        else collDist += (allowed - collDist) * (1 - Math.exp(-cfg.easeOut * rdt));
        if (collDist < full - 1e-3) {
          stats.pulledIn++;
          eye = eyeOf(tg, { ...p, distance: collDist });
        }
      } else collDist = null;
      // the shake: trauma squared, smooth noise, decaying in real time
      trauma = Math.max(0, trauma - cfg.traumaDecay * rdt);
      const s = trauma * trauma;
      let roll = 0;
      let sx = 0;
      let sy = 0;
      if (s > 1e-4) {
        sx = noise(realT * 2.2, 1.3) * cfg.shakeMax * s;
        sy = noise(realT * 2.2, 7.9) * cfg.shakeMax * s * 0.8;
        roll = noise(realT * 2.2, 4.4) * cfg.shakeRoll * s;
      }
      camera.position.set(eye.x + rx * sx, eye.y + sy, eye.z + rz * sx);
      camera.up.set(0, 1, 0);
      camera.lookAt(tg.x + rx * sx, tg.y + sy, tg.z + rz * sx);
      if (roll) camera.rotateZ(roll);
      // the FOV kick (a roll widens the view a moment)
      fovKick = Math.max(0, fovKick - fovKick * (1 - Math.exp(-cfg.fovKickDecay * rdt)) - 0.2 * rdt);
      const fov = baseFov + fovKick;
      if (camera.isPerspectiveCamera && Math.abs(camera.fov - fov) > 1e-3) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
      rig.lookAt = tg;
      rig.eye = eye;
      return p;
    },
    setBaseFov(f) {
      baseFov = f;
    },
    lookAt: { ...target },
    eye: { ...target },
    groundAt(ndcX, ndcY, y = 0) {
      ndc.set(ndcX, ndcY);
      ray.setFromCamera(ndc, camera);
      ground.constant = -y;
      const pt = ray.ray.intersectPlane(ground, hit);
      return pt ? { x: pt.x, z: pt.z } : null;
    },
    toScreen(pt, w, h) {
      v.set(pt.x, pt.y || 0, pt.z).project(camera);
      return {
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        visible: v.z > -1 && v.z < 1,
      };
    },
  };
  return rig;
}
