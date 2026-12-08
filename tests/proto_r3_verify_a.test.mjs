// Thornwood Edge, round 3's verifier A (proto/DESIGN.md §17.5): the fight in 3D, played with the
// captured mouse and keys. Each test here failed on proto/r3-merge and passes with its fix. The
// browser half is scripts/proto_r3_verify_a_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const P = (rel) => new URL(`../proto/src/${rel}`, import.meta.url).href;
const THREE = await import('three');
const CAM = await import(P('render/camera.js'));
const { controlPlayer } = await import(P('entities/player.js'));
const { rollSide } = await import(P('combat/kit.js'));

const W = 1280;
const H = 720;
const v = new THREE.Vector3();
// the screen rectangle of an upright box round an entity (its eight corners projected)
function screenBox(cam, e, h, hw) {
  let x0 = 1e9;
  let x1 = -1e9;
  let y0 = 1e9;
  let y1 = -1e9;
  for (const dx of [-hw, hw])
    for (const dz of [-hw, hw])
      for (const y of [0, h]) {
        v.set(e.pos.x + dx, y, e.pos.z + dz).project(cam);
        const sx = (v.x * 0.5 + 0.5) * W;
        const sy = (-v.y * 0.5 + 0.5) * H;
        x0 = Math.min(x0, sx);
        x1 = Math.max(x1, sx);
        y0 = Math.min(y0, sy);
        y1 = Math.max(y1, sy);
      }
  return { x0, x1, y0, y1, d: Math.hypot(e.pos.x - cam.position.x, e.pos.z - cam.position.z) };
}
// the share of `back`'s rectangle that `front` covers
const covered = (front, back) =>
  (Math.max(0, Math.min(front.x1, back.x1) - Math.max(front.x0, back.x0)) * Math.max(0, Math.min(front.y1, back.y1) - Math.max(front.y0, back.y0))) / ((back.x1 - back.x0) * (back.y1 - back.y0));

// The clearing's resting pose (WORLD's palette: yaw 0.22, pitch 0.47, distance 9.4), the player
// at (0, 34) facing north, a goblin `sep` metres away at `psi`, locked on for 4 s.
function lockedRig(sep, psi = 0) {
  const cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 400);
  const rig = CAM.createCameraRig(cam, { noStore: true });
  rig.setBase({ yaw: 0.22, pitch: 0.47, distance: 9.4 });
  const who = { pos: { x: 0, y: 0, z: 34 }, prev: { x: 0, z: 34 }, vel: { x: 0, z: 0 }, alive: true };
  const foe = { pos: { x: Math.sin(psi) * sep, y: 0, z: 34 + Math.cos(psi) * sep }, alive: true, kind: 'foe' };
  rig.follow(who);
  rig.snap();
  rig.lockOn(foe);
  for (let i = 0; i < 240; i++) {
    rig.update(1 / 60);
    rig.apply(1, 1 / 60);
  }
  return { cam, rig, who, foe };
}

test('lock-on at the duel\'s range: the goblin stands clear of the player on screen, not behind them', () => {
  // round 3's verifier A: locked on a goblin a metre away (its stab reaches 1.45 m), the player's
  // body hid a third of it, and half of it closer in (its wind-up, the red blade, behind your head)
  for (const psi of [0, 1.2, -2.0]) {
    for (const sep of [1.0, 1.2, 1.5]) {
      const { cam, who, foe } = lockedRig(sep, psi);
      const p = screenBox(cam, who, 1.75, 0.3); // a grown-up
      const g = screenBox(cam, foe, 1.31, 0.28); // the goblin, 0.75 of one
      const c = g.d > p.d ? covered(p, g) : 0;
      assert.ok(c <= 0.1, `sep ${sep} m, psi ${psi}: the player covers ${(c * 100).toFixed(0)}% of the goblin`);
      assert.ok(g.x0 > 0 && g.x1 < W && p.x0 > 0 && p.x1 < W && g.y0 > 0 && p.y1 < H, 'both on screen');
    }
  }
  // farther away both stay framed, the foe to the right of the player
  for (const sep of [3, 6, 12]) {
    const { cam, who, foe } = lockedRig(sep);
    const p = screenBox(cam, who, 1.75, 0.3);
    const g = screenBox(cam, foe, 1.31, 0.28);
    assert.ok(g.x0 > 0 && g.x1 < W && p.x0 > 0 && p.x1 < W && g.y0 > 0 && p.y1 < H, `sep ${sep}: both on screen`);
    assert.ok(g.x0 + g.x1 > p.x0 + p.x1, `sep ${sep}: the foe to the right`);
  }
});

// a game just big enough for controlPlayer: keys held, the rig's yaw and lock
function fakeGame(rig, keys) {
  return {
    rig,
    loop: { time: 1 },
    input: { enabled: true, axis: () => keys, pressed: () => false, look: { locked: true }, mouse: { inside: false } },
    _aimLast: { x: 0, y: 0, t: 0 },
    combat: { engaged: () => null },
    entities: { all: () => [] },
  };
}

test('locked on, A and D strafe round the foe and S backs straight away, whatever the camera\'s angle', () => {
  // round 3's verifier A: WASD went by the camera, which looks past the player's shoulder at an
  // angle to the line to the foe: D spiralled in toward the goblin, A out and away, and S backed off
  // at a slant. Locked on, they now go by the line to the foe (as the player faces it).
  for (const sep of [1.0, 2.0, 6.0]) {
    const { rig, who, foe } = lockedRig(sep, 0.7);
    who.intent = { move: { x: 0, z: 0 }, face: null };
    who.data = {};
    who.facing = 0;
    who.busy = null;
    const toFoe = { x: foe.pos.x - who.pos.x, z: foe.pos.z - who.pos.z };
    const l = Math.hypot(toFoe.x, toFoe.z);
    for (const [keys, side] of [
      [{ forward: 0, right: -1 }, 'left'],
      [{ forward: 0, right: 1 }, 'right'],
      [{ forward: -1, right: 0 }, 'back'],
      [{ forward: 1, right: 0 }, 'forward'],
    ]) {
      controlPlayer(fakeGame(rig, keys), who);
      const m = who.intent.move;
      assert.equal(rollSide(m, toFoe), side, `sep ${sep}: ${JSON.stringify(keys)}`);
      const along = (m.x * toFoe.x + m.z * toFoe.z) / l / Math.hypot(m.x, m.z);
      if (side === 'left' || side === 'right') assert.ok(Math.abs(along) < 0.05, `sep ${sep}: ${side} strafes round it (toward it by ${along.toFixed(2)})`);
      else assert.ok(Math.abs(Math.abs(along) - 1) < 0.01, `sep ${sep}: ${side} along the line (${along.toFixed(2)})`);
    }
  }
});

test('the goblin\'s hunch is a pose, not a spin: standing, paused or in hit-stop its back keeps one bend', async () => {
  // round 3's verifier A: the hunch was added to the spine, chest and head every frame; the mixer
  // writes a bone only when its clip's value changes, so where the playing clip does not move
  // those bones (the goblin's idle, any frame the clock stands still: a pause, hit-stop) the bend
  // piled up, 0.18 rad a frame: a goblin waiting in the clearing spun its back round and round
  globalThis.self ??= globalThis; // GLTFLoader looks for it; textures stay unloaded in Node
  const { readFileSync } = await import('node:fs');
  const { createLibrary } = await import(P('render/actors3d/library.js'));
  const X = await import(P('render/actors3d/index.js'));
  const FOES = await import(P('ai/foes.js'));
  const buffers = {};
  for (const k of ['knight', 'barbarian', 'mage', 'rogue', 'rogue_hooded', 'anims', 'cur']) buffers[k] = new Uint8Array(readFileSync(new URL(`../proto/assets/${k}.glb`, import.meta.url)));
  const err = console.error;
  console.error = () => {};
  let lib;
  try {
    lib = createLibrary(buffers);
    await lib.ready;
  } finally {
    console.error = err;
  }
  X._setLibrary(lib);
  try {
    const a = X.make(FOES.GOBLIN_LOOK);
    const { spine, chest, head } = a.inst.bones;
    const e = { kind: 'foe', alive: true, busy: null, vel: { x: 0, z: 0 }, animT: 0, fx: {} };
    const pose = () => [spine, chest, head].map((b) => b.quaternion.clone());
    const angle = (q0, q1) => q0.angleTo(q1);
    const frame = (t, dt) => a.update({ x: 0, y: 0, z: 0, facing: 0, fx: e.fx, entity: e, time: t, dt });
    // standing: a second of idle, then the clock stands still for half a second (drawn frames, no time)
    let t = 0;
    for (; t < 1; t += 1 / 60) frame(t, 1 / 60);
    const settled = pose();
    for (let i = 0; i < 30; i++) frame(t, 0);
    const still = pose();
    still.forEach((q, i) => assert.ok(angle(q, settled[i]) < 0.02, `clock still: bone ${i} turned ${angle(q, settled[i]).toFixed(2)} rad`));
    // and walking on, then standing again: the same bend as before
    e.vel.z = 2;
    for (let k = 0; k < 60; k++, t += 1 / 60) frame(t, 1 / 60);
    e.vel.z = 0;
    for (let k = 0; k < 90; k++, t += 1 / 60) frame(t, 1 / 60);
    const again = pose();
    // (the idle's own breathing moves these bones a little; a spin is radians)
    again.forEach((q, i) => assert.ok(angle(q, settled[i]) < 0.15, `standing again: bone ${i} ${angle(q, settled[i]).toFixed(2)} rad from before`));
    a.dispose();
  } finally {
    X._setLibrary(null);
  }
});
