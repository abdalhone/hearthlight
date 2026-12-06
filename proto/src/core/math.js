// Small math on the ground plane (proto/DESIGN.md §2.1). Pure.
//
// The world is three.js's: metres, y up, the ground is the x–z plane. An angle on the ground
// (`facing`, a camera's `yaw`) is in radians with direction (sin a, cos a) in (x, z): 0 looks
// toward +z, PI/2 toward +x. `facingOf(dx, dz)` turns a direction into that angle.

export const TAU = Math.PI * 2;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Angle in (-PI, PI].
export function wrapAngle(a) {
  a = ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return a === -Math.PI ? Math.PI : a;
}
export const angleDiff = (a, b) => wrapAngle(a - b);
export const facingOf = (dx, dz) => Math.atan2(dx, dz);
export const dirOf = (a) => ({ x: Math.sin(a), z: Math.cos(a) });

// Turn `from` toward `to` by at most `maxStep` radians.
export function turnToward(from, to, maxStep) {
  const d = angleDiff(to, from);
  if (Math.abs(d) <= maxStep) return wrapAngle(to);
  return wrapAngle(from + Math.sign(d) * maxStep);
}

// Frame-rate independent exponential approach: the share of the gap closed in dt seconds
// when `rate` is how much of it closes per second (e.g. 8 = quick, 2 = lazy).
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
export const dist = (a, b) => Math.sqrt(dist2(a, b));
export const len = (x, z) => Math.sqrt(x * x + z * z);

// The camera-relative move vector for WASD: forward/right in -1..1, camera yaw → world (x, z),
// normalised so diagonals are not faster.
export function cameraRelative(forward, right, yaw) {
  // camera looks along (sin yaw, cos yaw); its right is (-cos yaw, sin yaw) (three.js, y up)
  let x = Math.sin(yaw) * forward - Math.cos(yaw) * right;
  let z = Math.cos(yaw) * forward + Math.sin(yaw) * right;
  const l = len(x, z);
  if (l > 1) {
    x /= l;
    z /= l;
  }
  return { x, z };
}
