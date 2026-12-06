// The third-person camera (proto/DESIGN.md §4.2). BASE wrote it; WORLD owns its feel (the
// numbers in CAMERA, the base yaw per place, cut-in framing) and may tune them freely.
//
//   const rig = createCameraRig(camera);        // camera: a THREE.PerspectiveCamera
//   rig.follow(entity)                          // whom to follow (the player)
//   rig.update(dt, { pointerX })                // every fixed step; pointerX: -1..1 or null
//   rig.apply(alpha)                            // every render: places the THREE camera
//   rig.yaw / rig.pitch / rig.distance          // now (billboards and WASD read yaw)
//   rig.setBase({ yaw, pitch, distance })       // where it settles (per place, WORLD)
//   rig.zoom(steps)                             // mouse wheel: +1 out, -1 in, within limits
//   rig.cutin({ target, duration, distance, pitch, yawOffset, letterbox }) -> Promise
//   rig.shake(strength, seconds)
//   rig.groundAt(ndcX, ndcY) -> { x, z } | null  // the ground point under the pointer
//   rig.toScreen({x,y,z}, w, h) -> { x, y, visible }  // CSS px (HUD pop-ups)
//
// It sits behind and above the player at a slight side angle (baseYaw), follows smoothly, and
// swings a little toward the pointer. It NEVER turns past SWING_MAX from its base yaw and its
// pitch stays within PITCH_MIN..PITCH_MAX: flat characters are drawn for a view from the
// side-front, so a camera that orbits behind them, or looks straight down, would show cards
// seen edge-on. `clampPose` is the one place those limits are enforced (tested).
//
// Angles follow core/math.js: yaw 0 looks toward +z (north, into the forest), PI/2 toward +x.

import * as THREE from 'three';
import { clamp, damp, lerp, wrapAngle, angleDiff } from '../core/math.js';

export const CAMERA = {
  baseYaw: 0.2, // the slight side angle (radians)
  pitch: 0.52, // ~30° down
  distance: 9.5,
  height: 1.0, // the point it looks at: this far above the player's feet
  lookAhead: 1.3, // metres it leans toward where the player aims
  followRate: 7, // how quickly it catches up (1/s)
  swingRate: 2.2,
  swingDead: 0.3, // pointer share (0..1 from the centre) with no swing
};
export const SWING_MAX = 0.42; // ±24°
export const PITCH_MIN = 0.3; // ±17°: lower and the ground vanishes behind the characters
export const PITCH_MAX = 0.78; // ±45°: higher and billboards read as cards lying flat
export const DIST_MIN = 6;
export const DIST_MAX = 14;

// Enforce the limits on a pose: yaw within SWING_MAX of base, pitch and distance in range.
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

// Map the pointer's horizontal place (-1..1, right = +) to a yaw offset (radians), with a dead
// zone. The view turns TOWARD the pointer: a camera looking along +z has +x on its LEFT (y up),
// so a pointer on the right lowers the yaw.
export function swingFor(pointerX, dead = CAMERA.swingDead) {
  if (pointerX == null || !Number.isFinite(pointerX)) return 0;
  const a = Math.abs(pointerX);
  if (a <= dead) return 0;
  return -Math.sign(pointerX) * ((a - dead) / (1 - dead)) * SWING_MAX;
}

export function createCameraRig(camera, opts = {}) {
  const cfg = { ...CAMERA, ...opts };
  const target = { x: 0, y: cfg.height, z: 0 };
  const prevTarget = { ...target };
  const base = { yaw: cfg.baseYaw, pitch: cfg.pitch, distance: cfg.distance };
  const pose = { yaw: base.yaw, pitch: base.pitch, distance: base.distance };
  const prevPose = { ...pose };
  let swing = 0;
  let zoomOffset = 0;
  let who = null;
  let aim = null; // { x, z } the player aims at (lookahead)
  let cut = null; // { target, until, pose, resolve, t0, letterbox }
  let shake = { s: 0, until: 0, t: 0 };
  let time = 0;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const v = new THREE.Vector3();
  const listeners = { cutin: new Set(), cutout: new Set() };

  const rig = {
    camera,
    config: cfg,
    get yaw() {
      return pose.yaw;
    },
    get pitch() {
      return pose.pitch;
    },
    get distance() {
      return pose.distance;
    },
    get baseYaw() {
      return base.yaw;
    },
    get cutting() {
      return !!cut;
    },
    follow(e) {
      who = e;
      if (e) {
        target.x = prevTarget.x = e.pos.x;
        target.z = prevTarget.z = e.pos.z;
        target.y = prevTarget.y = (e.pos.y || 0) + cfg.height;
      }
    },
    setAim(p) {
      aim = p;
    },
    setBase({ yaw = base.yaw, pitch = base.pitch, distance = base.distance } = {}) {
      base.yaw = wrapAngle(yaw);
      base.pitch = clamp(pitch, PITCH_MIN, PITCH_MAX);
      base.distance = clamp(distance, DIST_MIN, DIST_MAX);
    },
    // Jump to the settled pose now (a restart, a teleport).
    snap() {
      if (who) {
        target.x = prevTarget.x = who.pos.x;
        target.z = prevTarget.z = who.pos.z;
        target.y = prevTarget.y = (who.pos.y || 0) + cfg.height;
      }
      pose.yaw = base.yaw;
      pose.pitch = base.pitch;
      pose.distance = base.distance + zoomOffset;
      clampPose(pose, base.yaw);
      Object.assign(prevPose, pose);
    },
    zoom(steps) {
      zoomOffset = clamp(zoomOffset + steps * 0.8, DIST_MIN - base.distance, DIST_MAX - base.distance);
    },
    shake(strength = 0.15, seconds = 0.25) {
      shake = {
        s: Math.max(shake.s, strength),
        until: time + seconds,
        t: seconds,
      };
    },
    // A short framed moment: the camera moves to look at `target` (an entity or a point) for
    // `duration` seconds, then returns. Letterbox bars are the HUD's (hud.letterbox), shown by
    // main.js on camera:cutin. Resolves when it ends. A new cut-in replaces the old one.
    cutin({ target: t, duration = 1.6, distance = 6.5, pitch = 0.36, yawOffset = 0.25, letterbox = true } = {}) {
      if (cut) cut.resolve(false);
      return new Promise((resolve) => {
        cut = {
          target: t,
          until: time + duration,
          pose: { distance, pitch, yawOffset },
          resolve,
          letterbox,
        };
        for (const fn of listeners.cutin) fn(cut);
      });
    },
    endCut() {
      if (!cut) return;
      const c = cut;
      cut = null;
      c.resolve(true);
      for (const fn of listeners.cutout) fn(c);
    },
    on(name, fn) {
      listeners[name]?.add(fn);
      return () => listeners[name]?.delete(fn);
    },
    update(dt, { pointerX = null } = {}) {
      time += dt;
      prevTarget.x = target.x;
      prevTarget.y = target.y;
      prevTarget.z = target.z;
      Object.assign(prevPose, pose);
      if (cut && time >= cut.until) rig.endCut();
      let tx = target.x;
      let ty = target.y;
      let tz = target.z;
      let want = {
        yaw: base.yaw,
        pitch: base.pitch,
        distance: base.distance + zoomOffset,
      };
      if (cut) {
        const p = cut.target?.pos || cut.target || { x: 0, y: 0, z: 0 };
        const q = who?.pos || p;
        // frame the moment: halfway between the player and the subject, a little lower and nearer
        tx = (p.x + q.x) / 2;
        tz = (p.z + q.z) / 2;
        ty = (p.y || 0) + cfg.height * 0.9;
        want = {
          yaw: base.yaw + cut.pose.yawOffset,
          pitch: cut.pose.pitch,
          distance: cut.pose.distance,
        };
      } else if (who) {
        tx = who.pos.x;
        tz = who.pos.z;
        ty = (who.pos.y || 0) + cfg.height;
        if (aim) {
          const dx = aim.x - who.pos.x;
          const dz = aim.z - who.pos.z;
          const l = Math.hypot(dx, dz);
          if (l > 0.01) {
            const k = Math.min(1, l / 6) * cfg.lookAhead;
            tx += (dx / l) * k;
            tz += (dz / l) * k;
          }
        }
        swing = lerp(swing, swingFor(pointerX, cfg.swingDead), damp(cfg.swingRate, dt));
        want.yaw = base.yaw + swing;
      }
      const k = damp(cut ? 4 : cfg.followRate, dt);
      target.x += (tx - target.x) * k;
      target.y += (ty - target.y) * k;
      target.z += (tz - target.z) * k;
      const kp = damp(cut ? 3 : 5, dt);
      pose.yaw = wrapAngle(pose.yaw + angleDiff(want.yaw, pose.yaw) * kp);
      pose.pitch += (want.pitch - pose.pitch) * kp;
      pose.distance += (want.distance - pose.distance) * kp;
      clampPose(pose, base.yaw);
    },
    // Place the THREE camera for this frame (alpha: interpolation between the last two steps).
    apply(alpha = 1) {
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
      const eye = eyeOf(tg, p);
      let sx = 0;
      let sy = 0;
      if (shake.s > 0 && time < shake.until) {
        const f = (shake.until - time) / shake.t;
        sx = Math.sin(time * 71) * shake.s * f;
        sy = Math.cos(time * 53) * shake.s * f;
      }
      camera.position.set(eye.x + sx, eye.y + sy, eye.z);
      camera.lookAt(tg.x + sx, tg.y + sy, tg.z);
      camera.updateMatrixWorld();
      return p;
    },
    groundAt(ndcX, ndcY, y = 0) {
      ndc.set(ndcX, ndcY);
      ray.setFromCamera(ndc, camera);
      ground.constant = -y;
      const p = ray.ray.intersectPlane(ground, hit);
      return p ? { x: p.x, z: p.z } : null;
    },
    toScreen(p, w, h) {
      v.set(p.x, p.y || 0, p.z).project(camera);
      return {
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        visible: v.z > -1 && v.z < 1,
      };
    },
  };
  return rig;
}
