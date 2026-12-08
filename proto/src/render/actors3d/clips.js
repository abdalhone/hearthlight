// The 3D actors' animation logic (proto/DESIGN.md §5a.2), pure: no three.js, no DOM, tested in
// Node (tests/proto_3d.test.mjs). The actor (actor.js) feeds it what the entity is doing and
// gets back the clips to play, with their weights and times; the mixer only draws that.
//
//   const anim = createAnimState({ scale, gait })     one per actor
//   anim.step(dt, input) -> layers [{ clip, weight, time, mask }]
//   attackKnots(busy, meta, opts) / warp(knots, t)    an attack clip, time-warped to the kit
//   locomotion(localF, localS, speed, gait)           walk/run/strafe/backpedal blend
//
// The combat kit decides the timing; animation follows. An attack's clip is time-warped so its
// wind-up lasts exactly the kit's wind-up (holding a readable raised pose before the blow), its
// hit frame (where the blade moves fastest, measured by scripts/proto_assets.mjs) lands exactly at
// the kit's `hitAt`, and the swing passes through within the kit's active window.

import META from '../../../assets/clips.json' with { type: 'json' };

export const CLIP_META = META;
export const clipMeta = (name) => META[name] || null;

// Which clip an attack plays: by the move's name (the kit's key, `busy.k`), the player's light
// combo step, or a look's own table (looks3d.js `attacks`).
export const ATTACK_CLIPS = Object.freeze({
  light: ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Stab'],
  heavy: '2H_Melee_Attack_Chop',
  stab: '1H_Melee_Attack_Stab',
  lunge: '1H_Melee_Attack_Stab',
  feint: '1H_Melee_Attack_Slice_Diagonal',
  dirt: 'Throw',
  cut: '1H_Melee_Attack_Slice_Diagonal',
  hack: '2H_Melee_Attack_Chop',
  knife: '1H_Melee_Attack_Stab',
  slash: '1H_Melee_Attack_Slice_Horizontal',
  bite: '1H_Melee_Attack_Stab',
});

export function attackClip(busy, table = null) {
  const k = busy?.k || 'light';
  const t = (table && table[k]) || ATTACK_CLIPS[k] || ATTACK_CLIPS.stab;
  if (Array.isArray(t)) return t[Math.max(0, Math.min(t.length - 1, (busy?.combo || 1) - 1))];
  return t;
}

// ---- piecewise-linear time warps ----

// knots: [[t, clipTime], ...] with t strictly increasing. Outside the knots: held at the ends.
export function warp(knots, t) {
  if (!knots.length) return 0;
  if (t <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++) {
    const [t1, c1] = knots[i];
    if (t <= t1) {
      const [t0, c0] = knots[i - 1];
      return t1 > t0 ? c0 + ((c1 - c0) * (t - t0)) / (t1 - t0) : c1;
    }
  }
  return knots[knots.length - 1][1];
}

// The warp of an attack: kit times (busy: start, dashAt, hitAt, activeEnd, until) to clip times.
// opts.player: the raise is cut shorter (the player's wind-ups are quick, so the clip starts a
// little into its own raise); a foe's raise is shown whole and held (readable).
export function attackKnots(busy, meta, { player = false, feint = false } = {}) {
  const start = busy.start;
  const hitAt = busy.hitAt;
  const activeEnd = Math.max(hitAt + 1e-3, busy.activeEnd ?? hitAt);
  const until = Math.max(activeEnd + 1e-3, busy.until ?? activeEnd);
  const W = Math.max(1e-3, hitAt - start);
  const top = meta.top ?? meta.hit * 0.85;
  const hit = meta.hit;
  const swingEnd = Math.max(hit + 1e-3, meta.swingEnd ?? hit + 0.08);
  const c0 = player ? Math.max(0, top - 0.32) : 0;
  // the readable hold: the raise is reached by windEnd and the blow falls from there (a dash, the
  // goblin's lunge, carries the body between dashAt and hitAt while the blade stays up)
  const dashAt = busy.dashAt != null && busy.dashAt < hitAt - 0.02 ? busy.dashAt : null;
  const fall = Math.min(0.07, 0.3 * W);
  const windEnd = dashAt != null ? dashAt : Math.max(start + 0.5 * W, hitAt - fall);
  const tail = Math.min(meta.duration * 0.94, Math.max(swingEnd + 0.05, meta.duration * 0.94));
  if (feint) {
    // a feint shows the raise and pulls back: never a blow
    return [
      [start, c0],
      [start + W * 0.8, top],
      [until, c0 + (top - c0) * 0.2],
    ];
  }
  const k = [
    [start, c0],
    [start + 0.55 * (windEnd - start), c0 + 0.86 * (top - c0)],
    [windEnd, top],
  ];
  if (dashAt != null) k.push([hitAt - Math.min(0.05, (hitAt - dashAt) * 0.5), top + (hit - top) * 0.4]);
  k.push([hitAt, hit], [activeEnd, swingEnd], [until, tail]);
  // strictly increasing times (degenerate kits)
  for (let i = 1; i < k.length; i++) if (k[i][0] <= k[i - 1][0]) k[i][0] = k[i - 1][0] + 1e-4;
  return k;
}

// When the blade starts to fall (kit time): the knot the clip leaves its raised pose from toward
// the hit frame. A swing's whoosh starts here, so it peaks with the blow at `hitAt` (SOUND).
export function swingAt(busy, meta, opts = {}) {
  if (!busy || !meta || busy.hitAt == null) return busy?.hitAt ?? 0;
  const k = attackKnots({ start: busy.start ?? busy.hitAt - 0.3, ...busy }, meta, opts);
  const i = k.findIndex(([, c]) => c === meta.hit);
  return i > 0 ? k[i - 1][0] : busy.hitAt;
}

// Where each gait's feet touch down, as a share of the clip's loop: [left, right] (measured on the
// toes in Node: tests/proto_r3_merge.test.mjs checks these against assets/anims.glb). A footfall
// sounds as the playing clip passes one of them (SOUND hears the body's own gait).
export const PLANTS = Object.freeze({
  Walking_A: [0.125, 0.625],
  Walking_B: [0.096, 0.6],
  Walking_C: [0.121, 0.771],
  Walking_Backwards: [0.542, 0.067],
  Running_A: [0.183, 0.683],
  Running_B: [0.125, 0.625],
  Running_Strafe_Left: [0.175, 0.683],
  Running_Strafe_Right: [0.179, 0.671],
});

// The feet that touched down between two phases of a loop (0..1, a wrap allowed): [0 | 1, ...].
export function plantsBetween(plants, p0, p1) {
  if (!plants || !(p1 !== p0)) return [];
  const out = [];
  const span = (((p1 - p0) % 1) + 1) % 1; // forward distance (a loop goes one way)
  if (span > 0.5) return out; // a jump (a new clip, a time set by hand) is not a step
  for (let f = 0; f < plants.length; f++) {
    const d = (((plants[f] - p0) % 1) + 1) % 1;
    if (d > 0 && d <= span) out.push(f);
  }
  return out;
}

// ---- locomotion ----

// How fast each gait's feet carry the body at scale 1 (measured: clips.json `speed`).
export const GAITS = Object.freeze({
  walk: 'Walking_A',
  sneak: 'Walking_B',
  stroll: 'Walking_C',
  run: 'Running_A',
  jog: 'Running_B',
  back: 'Walking_Backwards',
  left: 'Running_Strafe_Left',
  right: 'Running_Strafe_Right',
});
export const RATE_MIN = 0.55;
export const RATE_MAX = 2.4; // past this the feet blur: a little slide is the lesser evil

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// clip rate so the feet keep to the ground: ground speed / the clip's own speed at this scale
export function gaitRate(clip, speed, scale = 1) {
  const s = (META[clip]?.speed || 1) * scale;
  return Math.max(RATE_MIN, Math.min(RATE_MAX, speed / Math.max(0.05, s)));
}

// localF / localS: the velocity in the actor's own frame (forward, LEFT; m/s). Returns clips
// with weights that sum to 1. gait: { walk, run, runFrom, runTo } (looks3d.js).
export function locomotion(localF, localS, speed, gait = {}, scale = 1) {
  const walk = gait.walk || GAITS.walk;
  const run = gait.run || GAITS.run;
  // a walk's feet carry ~0.6 m/s at rate 1, a run's ~3.5 (the pack's short legs): past a slow
  // walk the run takes over, so the feet keep to the ground
  const runFrom = gait.runFrom ?? 1.1;
  const runTo = gait.runTo ?? 2.0;
  if (speed < 0.12) return [{ clip: gait.idle || 'Idle', w: 1, rate: 1 }];
  const l = Math.hypot(localF, localS) || 1;
  const f = localF / l;
  const s = localS / l;
  const out = [];
  const add = (clip, w, rate) => w > 1e-3 && out.push({ clip, w, rate });
  // four directions, squared cosines: crisp, and they sum to 1
  const wf = f > 0 ? f * f : 0;
  const wb = f < 0 ? f * f : 0;
  const wl = s > 0 ? s * s : 0;
  const wr = s < 0 ? s * s : 0;
  const rk = smooth(runFrom, runTo, speed);
  add(walk, wf * (1 - rk), gaitRate(walk, speed, scale));
  add(run, wf * rk, gaitRate(run, speed, scale));
  add(GAITS.back, wb, gaitRate(GAITS.back, speed, scale));
  add(GAITS.left, wl, gaitRate(GAITS.left, speed, scale));
  add(GAITS.right, wr, gaitRate(GAITS.right, speed, scale));
  // the idle fades in under a slow shuffle
  const iw = 1 - smooth(0.12, 0.9, speed);
  const tot = out.reduce((a, o) => a + o.w, 0) || 1;
  for (const o of out) o.w = (o.w / tot) * (1 - iw);
  if (iw > 1e-3) out.push({ clip: gait.idle || 'Idle', w: iw, rate: 1 });
  return out;
}

// The roll's clip, by its direction in the actor's own frame.
export function dodgeClip(localF, localS) {
  if (Math.abs(localF) >= Math.abs(localS)) return localF >= 0 ? 'Dodge_Forward' : 'Dodge_Backward';
  return localS >= 0 ? 'Dodge_Left' : 'Dodge_Right';
}

// ---- the state machine with crossfades ----

// What the actor is doing this frame (the actor builds it from the entity):
//   time         game time
//   busy         the entity's action (FIGHT: kind, k, start, hitAt, activeEnd, until, dashAt, dir, combo, spec)
//   alive, guarding, anim (e.anim), animT
//   localF, localS, speed   the body's velocity in its own frame
//   turn         rad/s the body turns (turning in place shuffles the feet)
//   cue          { name, at, duration } a one-shot gesture (PickUp, Interact, Cheer…)
//   player       the player (its wind-ups are quick)
export const FADE = Object.freeze({
  loco: 0.18,
  attack: 0.07,
  roll: 0.06,
  hurt: 0.05,
  block: 0.05,
  guard: 0.12,
  dead: 0.15,
  cue: 0.2,
  back: 0.16, // from a one-shot back to moving
});

// Bones of the upper body (a guard held while walking keeps the legs walking).
export const UPPER = Object.freeze(['spine', 'chest', 'upperarml', 'lowerarml', 'wristl', 'handl', 'handslotl', 'upperarmr', 'lowerarmr', 'wristr', 'handr', 'handslotr', 'head']);

export function createAnimState({ scale = 1, gait = {}, attacks = null, idle = null } = {}) {
  const groups = []; // { key, weight, target, fade, clips: [{ clip, w, time, rate, loop, mask }] }
  let current = null;
  let hurtFlip = 0;
  let lastHurtKey = '';
  let deathClip = null;
  const g = { idle: idle || gait.idle || 'Idle', ...gait };

  function groupFor(key, fade) {
    let grp = groups.find((x) => x.key === key);
    if (!grp) {
      grp = { key, weight: groups.length ? 0 : 1, target: 1, fade, clips: [] };
      groups.push(grp);
    }
    grp.target = 1;
    grp.fade = fade;
    if (current && current !== grp) {
      // the outgoing state fades out as fast as the new one comes in (a true crossfade)
      current.target = 0;
      current.fade = fade;
    }
    current = grp;
    return grp;
  }
  // a looping clip keeps its own clock across frames (by name inside the group)
  function loopClip(grp, clip, w, rate, dt, mask = null) {
    let c = grp.clips.find((x) => x.clip === clip && x.mask === mask);
    if (!c) {
      const d = META[clip]?.duration || 1;
      // a gait joins in step with what the group already plays (same phase share)
      const lead = grp.clips.find((x) => x.loop && x.w > 0.05);
      const phase = lead ? (lead.time / (META[lead.clip]?.duration || 1)) % 1 : 0;
      c = { clip, w: 0, time: phase * d, rate, loop: true, mask };
      grp.clips.push(c);
    }
    c.w = w;
    c.rate = rate;
    c.live = true;
    const d = META[clip]?.duration || 1;
    c.time = (c.time + dt * rate) % d;
    return c;
  }
  function oneShot(grp, clip, time, w = 1, mask = null) {
    let c = grp.clips.find((x) => x.clip === clip && x.mask === mask);
    if (!c) {
      c = { clip, w, time, rate: 0, loop: false, mask };
      grp.clips.push(c);
    }
    c.w = w;
    c.time = Math.max(0, Math.min(META[clip]?.duration ?? 1, time));
    c.live = true;
    return c;
  }

  function step(dt, s) {
    const b = s.busy;
    const t = s.time;
    const bs = b ? (b.start ?? s.busyStart ?? t) : t; // FIGHT's hurt, stagger and block carry no start
    for (const grp of groups) if (grp === current) for (const c of grp.clips) c.live = false;
    if (!s.alive) {
      if (!deathClip) deathClip = (s.deathSeed ?? 0) % 2 ? 'Death_B' : 'Death_A';
      const grp = groupFor('dead', FADE.dead);
      oneShot(grp, deathClip, s.animT ?? 0);
    } else {
      deathClip = null;
      if (b && b.kind && b.kind.startsWith('attack:')) {
        const clip = attackClip(b, attacks);
        const meta = META[clip];
        const grp = groupFor(`attack:${b.start}`, FADE.attack);
        if (meta) oneShot(grp, clip, warp(attackKnots(b, meta, { player: !!s.player, feint: !!b.spec?.feint }), t));
      } else if (b && b.kind === 'roll') {
        const d = b.dir || { x: 0, z: 1 };
        const clip = dodgeClip(d.x * s.fwdX + d.z * s.fwdZ, d.x * s.leftX + d.z * s.leftZ);
        const grp = groupFor(`roll:${b.start}`, FADE.roll);
        const k = (t - b.start) / Math.max(0.05, b.until - b.start);
        oneShot(grp, clip, Math.min(1, k) * (META[clip]?.duration ?? 0.4) * 0.98);
      } else if (b && (b.kind === 'hurt' || b.kind === 'stagger')) {
        const key = `${b.kind}:${bs}`;
        if (key !== lastHurtKey) {
          lastHurtKey = key;
          hurtFlip++;
        }
        const clip = b.kind === 'stagger' ? 'Hit_B' : hurtFlip % 2 ? 'Hit_A' : 'Hit_B';
        const grp = groupFor(key, FADE.hurt);
        const dur = META[clip]?.duration ?? 0.6;
        const len = Math.max(0.12, (b.until ?? t) - bs);
        // the reaction's strongest part plays over the stun, the rest blends away after
        const k = ((t - bs) / len) * 0.75;
        oneShot(grp, clip, Math.min(dur * 0.75, k * dur));
      } else if (b && b.kind === 'block') {
        const grp = groupFor(`block:${bs}`, FADE.block);
        const k = Math.min(1, (t - bs) / 0.22);
        oneShot(grp, 'Block_Hit', k * (META.Block_Hit?.duration ?? 1) * 0.6);
      } else if (s.cue && t - s.cue.at < s.cue.duration && s.speed < 0.6) {
        const c = s.cue;
        const grp = groupFor(`cue:${c.name}:${c.at}`, FADE.cue);
        const dur = META[c.name]?.duration ?? 1;
        if (c.loop) loopClip(grp, c.name, 1, 1, dt);
        else oneShot(grp, c.name, ((t - c.at) / c.duration) * dur * (c.share ?? 0.95));
      } else {
        // moving, standing, guarding
        const grp = groupFor(s.guarding ? 'guard' : 'loco', s.guarding ? FADE.guard : current && current.key !== 'loco' && current.key !== 'guard' ? FADE.back : FADE.loco);
        const parts = locomotion(s.localF || 0, s.localS || 0, s.speed || 0, g, scale);
        // turning in place: a small shuffle of the feet
        const turning = Math.min(1, Math.abs(s.turn || 0) / 6) * (1 - Math.min(1, (s.speed || 0) / 0.8));
        if (turning > 0.05) {
          for (const p of parts) p.w *= 1 - turning * 0.7;
          parts.push({ clip: g.walk || GAITS.walk, w: turning * 0.7, rate: 1.3 });
        }
        if (s.guarding) {
          const still = 1 - smooth(0.15, 0.9, s.speed || 0);
          if (still > 0.99) loopClip(grp, 'Blocking', 1, 1, dt);
          else {
            for (const p of parts) loopClip(grp, p.clip, p.w, p.rate, dt);
            // the arms stay up behind the shield while the legs walk
            loopClip(grp, 'Blocking', 6, 1, dt, 'upper');
          }
        } else for (const p of parts) loopClip(grp, p.clip, p.w, p.rate, dt);
      }
    }
    // the current group's clips not asked for this frame drop out; the fades advance
    if (current) current.clips = current.clips.filter((c) => c.live !== false || !c.loop);
    for (const grp of groups) {
      const rate = dt / Math.max(1e-3, grp.fade);
      grp.weight = grp.target > grp.weight ? Math.min(grp.target, grp.weight + rate) : Math.max(grp.target, grp.weight - rate);
    }
    for (let i = groups.length - 1; i >= 0; i--) if (groups[i] !== current && groups[i].weight <= 1e-4) groups.splice(i, 1);
    // normalise the groups' weights (two crossfades at once)
    const tot = groups.reduce((a, x) => a + x.weight, 0) || 1;
    const layers = [];
    for (const grp of groups) {
      const gw = grp.weight / tot;
      for (const c of grp.clips) if (c.w > 1e-4 && gw > 1e-4) layers.push({ clip: c.clip, weight: gw * c.w, time: c.time, mask: c.mask || null, group: grp.key });
    }
    return layers;
  }

  return {
    step,
    get state() {
      return current ? current.key.split(':')[0] : null;
    },
    get groups() {
      return groups.map((x) => ({ key: x.key, weight: +x.weight.toFixed(3), target: x.target, clips: x.clips.map((c) => c.clip) }));
    },
  };
}
