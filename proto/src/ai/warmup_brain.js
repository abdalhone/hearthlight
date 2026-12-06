// The warm-up foes' brain (proto/DESIGN.md §7.3): a bramble cur. It does NOT learn: no model,
// no prediction, the same simple habits every time, so the difference from the goblin is felt.
// It closes in, circles a little, bites with a readable wind-up, backs off after a bite. Fair
// like every brain: it sees the player as of >= 220 ms ago (the view the AI hands it).

import { facingOf } from '../core/math.js';
import { FAIR, missChance } from './goblin_brain.js';

export function createWarmupBrain({ rng, kit }) {
  const s = { biteReady: 0.6 + rng.next() * 0.8, circleDir: rng.next() < 0.5 ? 1 : -1, flipAt: 0, backUntil: 0 };
  return {
    state: s,
    counters: {},
    think(v) {
      const e = v.self;
      const t = v.t;
      const sn = v.seen;
      if (!sn || !sn.alive) return { action: 'hold', move: { x: 0, z: 0 }, face: null };
      const age = Math.min(0.3, Math.max(0, t - sn.t));
      const ex = { x: sn.x + sn.vx * age, z: sn.z + sn.vz * age };
      let dx = ex.x - e.pos.x;
      let dz = ex.z - e.pos.z;
      const d = Math.hypot(dx, dz) || 0.001;
      dx /= d;
      dz /= d;
      const face = facingOf(dx, dz);
      if (t >= s.flipAt) {
        s.flipAt = t + 1.5 + rng.next() * 2;
        if (rng.next() < 0.4) s.circleDir = -s.circleDir;
      }
      const lat = { x: -dz * s.circleDir, z: dx * s.circleDir };
      if (t < s.backUntil) return { action: 'back-off', move: { x: -dx * 0.8 + lat.x * 0.4, z: -dz * 0.8 + lat.z * 0.4 }, face };
      if (t >= s.biteReady && d <= kit.bite.reach + 0.35) {
        s.biteReady = t + 1.3 + rng.next() * 1.2;
        s.backUntil = t + kit.bite.windup + kit.bite.active + kit.bite.recover + 0.5;
        return { action: 'bite', aim: ex, face, move: { x: 0, z: 0 }, plan: null, confidence: 0, miss: Math.max(FAIR.missFloor, missChance(0) - 0.07) };
      }
      if (d > 2.2) return { action: 'approach', move: { x: dx, z: dz }, face };
      return { action: 'circle', move: { x: lat.x * 0.6 + dx * 0.35, z: lat.z * 0.6 + dz * 0.35 }, face };
    },
    reset() {
      s.backUntil = 0;
    },
  };
}
