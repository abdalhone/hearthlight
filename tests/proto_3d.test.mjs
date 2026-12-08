// Thornwood Edge in 3D (proto/DESIGN.md §5a): the models and their licences, the animation
// controller (states, crossfades, gaits), attack clips time-warped onto the combat kit (the hit
// frame inside the active window, the wind-up exactly the kit's, the goblin's readable), the
// camera's spring, collision and lock-on, and the 3D actor keeping the Billboard's interface.
// The browser half is scripts/proto_3d_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (rel) => new URL(`../proto/src/${rel}`, import.meta.url).href;
const A = (f) => path.join(ROOT, 'proto/assets', f);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

const C = await import(P('render/actors3d/clips.js'));
const CAM = await import(P('render/camera.js'));
const KIT = await import(P('combat/kit.js'));
const FOES = await import(P('ai/foes.js'));
const L3 = await import(P('render/actors3d/looks3d.js'));

// ---------------------------------------------------------------- the models and their licences

test('assets: the sources pinned by sha256, the committed files are the script\'s, licences and credits present', async () => {
  const { SOURCES, CLIPS, BODIES } = await import(new URL('../scripts/proto_assets.mjs', import.meta.url).href);
  const man = JSON.parse(readFileSync(A('MANIFEST.json'), 'utf8'));
  for (const [name, s] of Object.entries(SOURCES)) {
    assert.match(s.sha256, /^[0-9a-f]{64}$/, name);
    assert.ok(s.url.startsWith('https://raw.githubusercontent.com/'), `${name}: from raw.githubusercontent.com`);
    assert.equal(man.sources[name], s.sha256, `${name}: the manifest names the same source`);
  }
  for (const [f, h] of Object.entries(man.outputs)) assert.equal(sha(readFileSync(A(f))), h, `${f}: the committed file is the one the script wrote`);
  for (const b of BODIES) assert.ok(existsSync(A(`${b.toLowerCase()}.glb`)), b);
  assert.ok(existsSync(A('anims.glb')) && existsSync(A('cur.glb')));
  // one shared animation library, not five copies: the bodies carry no animations
  const glbJson = (f) => {
    const b = readFileSync(A(f));
    return JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString());
  };
  for (const b of BODIES) assert.equal((glbJson(`${b.toLowerCase()}.glb`).animations || []).length, 0, `${b}: no animations of its own`);
  const lib = glbJson('anims.glb');
  assert.deepEqual(lib.animations.map((a) => a.name).sort(), [...CLIPS].sort());
  assert.equal((lib.meshes || []).length, 0, 'the library is the rig alone');
  // the atlas is small, the geometry quantised
  const knight = glbJson('knight.glb');
  assert.ok((knight.extensionsUsed || []).includes('KHR_mesh_quantization'));
  const total = Object.keys(man.outputs).filter((f) => f.endsWith('.glb')).reduce((a, f) => a + statSync(A(f)).size, 0);
  assert.ok(total < 2.6 * 1024 * 1024, `the models stay small (${(total / 1048576).toFixed(2)} MB)`);
  const lic = readFileSync(A('KAYKIT_LICENSE.txt'), 'utf8');
  assert.match(lic, /CC0/);
  const credits = readFileSync(path.join(ROOT, 'proto/CREDITS.md'), 'utf8');
  assert.match(credits, /Kay Lousberg/);
  assert.match(credits, /CC-BY 4\.0/);
  assert.match(credits, /tomkranis/);
  // the package pins the optimiser exactly
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const d of ['@gltf-transform/core', '@gltf-transform/functions', '@gltf-transform/extensions']) assert.match(pkg.devDependencies[d] || '', /^\d+\.\d+\.\d+$/, `${d} pinned exactly`);
});

test('assets: every clip the game asks for was measured (hit frames for attacks, foot speed for gaits)', () => {
  for (const names of Object.values(C.ATTACK_CLIPS)) for (const n of [names].flat()) {
    const m = C.clipMeta(n);
    assert.ok(m, n);
    assert.ok(m.hit > 0 && m.hit < m.duration && m.top <= m.hit && m.swingEnd > m.hit, `${n}: ${JSON.stringify(m)}`);
  }
  for (const n of Object.values(C.GAITS)) assert.ok(C.clipMeta(n)?.speed > 0.2, `${n} speed`);
  for (const n of ['Idle', 'Blocking', 'Block_Hit', 'Hit_A', 'Hit_B', 'Death_A', 'Death_B', 'Dodge_Forward', 'Dodge_Backward', 'Dodge_Left', 'Dodge_Right', 'PickUp', 'Interact', 'Cheer']) assert.ok(C.clipMeta(n), n);
});

// ---------------------------------------------------------------- time-warp onto the kit

// A busy record the way combat/index.js startAttack makes it.
function busyFor(spec, k, { start = 10, combo = 1, windup = null } = {}) {
  const w = windup ?? spec.windup;
  const dash = spec.dash ? spec.dash.time : 0;
  const hitAt = start + w + dash;
  const activeEnd = hitAt + (spec.active || 0);
  return { kind: `attack:${k}`, k, spec, start, dashAt: start + w, hitAt, activeEnd, until: activeEnd + (spec.recover || 0), combo };
}

const MOVES = [
  ...KIT.LIGHT.map((s, i) => ({ who: 'player', k: 'light', spec: s, combo: i + 1 })),
  { who: 'player', k: 'heavy', spec: KIT.HEAVY },
  ...['stab', 'lunge', 'dirt'].map((k) => ({ who: 'goblin', k, spec: FOES.GOBLIN_KIT[k] })),
  { who: 'cur', k: 'bite', spec: FOES.CUR_KIT.bite },
  ...Object.entries(FOES.PERSON_KITS).flatMap(([role, kit]) => Object.keys(kit).filter((k) => k !== 'moves').map((k) => ({ who: role, k, spec: kit[k] }))),
];

test('time-warp: every attack lands its hit frame exactly at the kit\'s hitAt and swings through inside the active window', () => {
  for (const m of MOVES) {
    const b = busyFor(m.spec, m.k, { combo: m.combo || 1 });
    const clip = C.attackClip(b);
    const meta = C.clipMeta(clip);
    const kn = C.attackKnots(b, meta, { player: m.who === 'player' });
    const label = `${m.who} ${m.k}${m.combo ? m.combo : ''} (${clip})`;
    assert.ok(Math.abs(C.warp(kn, b.hitAt) - meta.hit) < 1e-9, `${label}: the hit frame at hitAt`);
    // the swing (hit frame to its end) plays inside the active window
    for (let t = b.hitAt; t <= b.activeEnd + 1e-9; t += 0.005) {
      const c = C.warp(kn, t);
      assert.ok(c >= meta.hit - 1e-9 && c <= meta.swingEnd + 1e-9, `${label}: ${t.toFixed(3)} -> ${c.toFixed(3)}`);
    }
    // the wind-up lasts exactly the kit's: the blow never shows before hitAt
    for (let t = b.start; t < b.hitAt - 1e-6; t += 0.004) assert.ok(C.warp(kn, t) < meta.hit, `${label}: no early blow at ${(t - b.start).toFixed(3)}`);
    // monotonic: the clip never plays backwards
    let last = -1;
    for (let t = b.start; t <= b.until; t += 0.004) {
      const c = C.warp(kn, t);
      assert.ok(c >= last - 1e-9, `${label}: monotonic`);
      last = c;
    }
  }
  // the light combo is chop -> slice -> stab, the heavy the two-handed chop
  assert.deepEqual([1, 2, 3].map((c) => C.attackClip({ k: 'light', combo: c })), ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Stab']);
  assert.equal(C.attackClip({ k: 'heavy' }), '2H_Melee_Attack_Chop');
});

test('time-warp: the goblin\'s wind-ups stay readable (>= 0.3 s, the raised pose held before the blow)', () => {
  for (const [k, spec] of Object.entries(FOES.GOBLIN_KIT)) {
    if (k === 'roll' || !spec.windup) continue;
    // the brain may time a wind-up; combat never lets it under 0.3 s
    for (const w of [spec.windup, 0.3]) {
      const b = busyFor(spec, k, { windup: Math.max(0.3, w) });
      const meta = C.clipMeta(C.attackClip(b, L3.LOOKS3D['tw-goblin'].attacks));
      const kn = C.attackKnots(b, meta, { feint: !!spec.feint });
      assert.ok(b.hitAt - b.start >= 0.3 - 1e-9, `${k}: wind-up ${b.hitAt - b.start}`);
      if (spec.feint) continue;
      // time spent at or above 86 % of the raise before the blow
      let held = 0;
      for (let t = b.start; t < b.hitAt; t += 0.002) if (C.warp(kn, t) >= meta.top * 0.86 && C.warp(kn, t) < meta.hit) held += 0.002;
      assert.ok(held >= 0.12, `${k}: the raised pose shows ${held.toFixed(3)} s`);
    }
  }
});

// ---------------------------------------------------------------- the animation controller

const sum = (layers) => layers.reduce((a, l) => a + l.weight, 0);
function stepFor(anim, s, seconds, dt = 1 / 60) {
  let out = [];
  const t0 = s.time;
  for (let t = 0; t < seconds - 1e-9; t += dt) out = anim.step(dt, { ...s, time: t0 + t });
  return out;
}

test('controller: idle, walk, run by speed; strafe and backpedal; weights always sum to 1', () => {
  const anim = C.createAnimState({ scale: 0.8 });
  const base = { time: 0, alive: true, busy: null, speed: 0, localF: 0, localS: 0, fwdX: 0, fwdZ: 1, leftX: 1, leftZ: 0 };
  let L = stepFor(anim, base, 0.5);
  assert.equal(anim.state, 'loco');
  assert.equal(L[0].clip, 'Idle');
  assert.ok(Math.abs(sum(L) - 1) < 1e-6);
  L = stepFor(anim, { ...base, speed: 0.95, localF: 0.95 }, 0.4);
  assert.ok(L.some((l) => l.clip === 'Walking_A' && l.weight > 0.5), 'walks slowly');
  L = stepFor(anim, { ...base, speed: 1.6, localF: 1.6 }, 0.4);
  assert.ok(L.some((l) => l.clip === 'Walking_A') && L.some((l) => l.clip === 'Running_A'), 'a brisk walk blends into the run');
  L = stepFor(anim, { ...base, speed: 5, localF: 5 }, 0.4);
  assert.ok(L.some((l) => l.clip === 'Running_A' && l.weight > 0.9), 'runs');
  L = stepFor(anim, { ...base, speed: 3, localF: 0, localS: 3 }, 0.4);
  assert.ok(L.some((l) => l.clip === 'Running_Strafe_Left' && l.weight > 0.9), 'strafes left (+left)');
  L = stepFor(anim, { ...base, speed: 3, localF: -3, localS: 0 }, 0.4);
  assert.ok(L.some((l) => l.clip === 'Walking_Backwards' && l.weight > 0.9), 'backpedals');
  assert.ok(Math.abs(sum(L) - 1) < 1e-6);
  // the feet keep to the ground: the clip's rate is ground speed over its own speed
  const r = C.gaitRate('Walking_A', 1.2, 0.8);
  assert.ok(Math.abs(r - 1.2 / (C.clipMeta('Walking_A').speed * 0.8)) < 1e-9);
  assert.equal(C.gaitRate('Running_A', 50, 0.8), C.RATE_MAX);
});

test('controller: an attack crossfades in quickly, then back; roll, hurt, block, guard, death pick their clips', () => {
  const anim = C.createAnimState({ scale: 0.8 });
  const base = { time: 0, alive: true, busy: null, speed: 0, localF: 0, localS: 0, fwdX: 0, fwdZ: 1, leftX: 1, leftZ: 0 };
  stepFor(anim, base, 0.5);
  const b = busyFor(KIT.LIGHT[0], 'light', { start: 0.5 });
  let L = anim.step(1 / 60, { ...base, time: 0.5 + 1 / 60, busy: b, player: true });
  assert.equal(anim.state, 'attack');
  const atk = L.find((l) => l.clip === '1H_Melee_Attack_Chop');
  assert.ok(atk && atk.weight > 0.1 && atk.weight < 0.5, `crossfading in (${atk?.weight})`);
  assert.ok(Math.abs(sum(L) - 1) < 1e-6, 'the crossfade keeps the sum');
  L = stepFor(anim, { ...base, time: 0.5 + 2 / 60, busy: b, player: true }, 0.1);
  assert.ok(L.find((l) => l.clip === '1H_Melee_Attack_Chop').weight > 0.99, `in by ${C.FADE.attack} s`);
  // back to standing: the attack fades out over FADE.back
  L = anim.step(1 / 60, { ...base, time: 1 });
  assert.equal(anim.state, 'loco');
  assert.ok(L.some((l) => l.clip === '1H_Melee_Attack_Chop'), 'still fading out');
  L = stepFor(anim, { ...base, time: 1.02 }, 0.4);
  assert.ok(!L.some((l) => l.clip === '1H_Melee_Attack_Chop'), 'faded out');
  // a roll to the left of the body plays Dodge_Left
  const roll = { kind: 'roll', start: 2, until: 2.4, dir: { x: 1, z: 0 } };
  L = stepFor(anim, { ...base, time: 2, busy: roll }, 0.15);
  assert.ok(L.some((l) => l.clip === 'Dodge_Left' && l.weight > 0.9));
  L = stepFor(anim, { ...base, time: 3, busy: { kind: 'roll', start: 3, until: 3.4, dir: { x: 0, z: -1 } } }, 0.15);
  assert.ok(L.some((l) => l.clip === 'Dodge_Backward' && l.weight > 0.9));
  L = stepFor(anim, { ...base, time: 4, busy: { kind: 'hurt', until: 4.24 }, busyStart: 4 }, 0.12);
  assert.ok(L.some((l) => /^Hit_[AB]$/.test(l.clip) && l.weight > 0.9));
  L = stepFor(anim, { ...base, time: 5, busy: { kind: 'block', until: 5.16 }, busyStart: 5 }, 0.1);
  assert.ok(L.some((l) => l.clip === 'Block_Hit' && l.weight > 0.9));
  L = stepFor(anim, { ...base, time: 6, guarding: true }, 0.4);
  assert.ok(L.some((l) => l.clip === 'Blocking' && !l.mask && l.weight > 0.9), 'a held guard');
  L = stepFor(anim, { ...base, time: 7, guarding: true, speed: 1.6, localF: 1.6 }, 0.4);
  assert.ok(L.some((l) => l.clip === 'Blocking' && l.mask === 'upper'), 'guard walking: the arms stay up');
  assert.ok(L.some((l) => /^(Walking|Running)_A$/.test(l.clip)), '…while the legs walk');
  L = stepFor(anim, { ...base, time: 8, alive: false, animT: 0.3 }, 0.4);
  assert.ok(L.some((l) => /^Death_[AB]$/.test(l.clip) && l.weight > 0.9));
  L = stepFor(anim, { ...base, time: 9, cue: { name: 'PickUp', at: 9, duration: 0.9 } }, 0.4);
  assert.ok(L.some((l) => l.clip === 'PickUp' && l.weight > 0.9));
});

// ---------------------------------------------------------------- the camera

test('camera spring: frame-rate independent (20 fps and 144 fps take the same path)', () => {
  const run = (fps) => {
    const st = { x: 0, v: 0 };
    const pts = [];
    for (let i = 0; i < fps; i++) {
      CAM.springStep(st, 10, 9, 1 / fps);
      if ((i + 1) % (fps / 4) === 0) pts.push(st.x);
    }
    return pts;
  };
  const a = run(20);
  const b = run(144);
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) < 0.02, `${a[i]} vs ${b[i]}`);
  assert.ok(a[a.length - 1] > 9.9, 'arrives');
  // critically damped: never past the target
  const st = { x: 0, v: 0 };
  for (let i = 0; i < 300; i++) {
    CAM.springStep(st, 1, 9, 1 / 60);
    assert.ok(st.x <= 1 + 1e-9);
  }
});

test('camera collision: the sphere cast stops before a wall, a trunk, a crown and the ground; never inside', () => {
  const shapes = CAM.cameraShapes({
    colliders: { boxes: [{ x: 0, z: -4, hw: 3, hd: 0.2, h: 2, kind: 'fence' }], circles: [{ x: 5, z: -4, r: 0.4, h: 6, kind: 'tree' }] },
    trees: [{ x: -5, z: -4, s: 1, k: 'oak' }],
  });
  const from = { x: 0, y: 1.4, z: 0 };
  const behind = { x: 0, y: 1.8, z: -8 };
  const t = CAM.castCamera(from, behind, 0.3, shapes);
  assert.ok(t > 0 && t < 0.5, `the wall stops it (${t})`);
  const at = { x: from.x + (behind.x - from.x) * t, y: from.y + (behind.y - from.y) * t, z: from.z + (behind.z - from.z) * t };
  assert.equal(CAM.insideAny(at, shapes, 0.29), null, 'the lens stops outside');
  // over the wall, a clear line
  assert.equal(CAM.castCamera(from, { x: 0, y: 3.5, z: -8 }, 0.3, shapes), 1);
  // a trunk and an oak's crown
  assert.ok(CAM.castCamera({ x: 5, y: 1.4, z: 0 }, { x: 5, y: 2, z: -8 }, 0.3, shapes) < 0.6, 'trunk');
  assert.ok(CAM.castCamera({ x: -5, y: 4, z: 1 }, { x: -5, y: 4, z: -9 }, 0.3, shapes) < 0.5, 'crown');
  // the ground: never under a hill
  const hill = (x, z) => (z < -3 ? 3 : 0);
  const g = CAM.castCamera({ x: 20, y: 1.4, z: 0 }, { x: 20, y: 1.6, z: -8 }, 0.3, shapes, hill);
  assert.ok(g < 0.5, `hill ${g}`);
});

test('camera rig: collision in the game\'s own rig keeps the lens out of the fence; the mouse never shakes or lags it', async () => {
  const THREE = await import('three');
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
  const rig = CAM.createCameraRig(cam, { noStore: true });
  const fence = { x: 0, z: 7, hw: 6, hd: 0.12, h: 1.1, kind: 'fence' };
  rig.setWorld({ colliders: { boxes: [fence], circles: [] } });
  const who = { pos: { x: 0, y: 0, z: 8 }, vel: { x: 0, z: 0 }, alive: true };
  rig.follow(who);
  rig.snap();
  rig.yaw = 0; // looking north: the eye stands south of the player, past the fence
  for (let pitch = -0.3; pitch < 1.1; pitch += 0.1) {
    rig.look(0, (pitch - rig.pitch) / (CAM.SENS_BASE * rig.settings().sensitivity));
    for (let i = 0; i < 20; i++) {
      rig.update(1 / 60);
      rig.apply(1, 1 / 60);
      const p = cam.position;
      assert.equal(CAM.insideAny(p, rig.shapes, 0.2), null, `pitch ${pitch.toFixed(1)}: the lens at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} is outside the fence`);
    }
  }
  // sensitivity and invert-Y: a small API a Settings screen calls
  assert.equal(rig.setSensitivity(9), CAM.SENS_MAX);
  assert.equal(rig.setSensitivity(1.5), 1.5);
  const p0 = rig.pitch;
  rig.setInvertY(true);
  rig.look(0, 50);
  assert.ok(rig.pitch < p0, 'inverted: the mouse down looks up');
  assert.deepEqual(rig.settings(), { sensitivity: 1.5, invertY: true });
});

test('lock-on: the near foe in the middle of the view; never a person at peace; Tab cycles; attacks assist within a cone', () => {
  const player = { id: 'p', pos: { x: 0, z: 0 }, alive: true, look: {} };
  const mk = (id, x, z, extra = {}) => ({ id, kind: 'foe', team: 'wild', pos: { x, z }, alive: true, look: {}, ...extra });
  const left = mk('left', 4, 5); // +x is the camera's left when it looks north
  const mid = mk('mid', 0, 7);
  const right = mk('right', -4, 5);
  const friend = mk('friend', 0, 2, { kind: 'person', team: 'village' });
  const bandit = mk('bandit', -1, 1.5, { kind: 'person', team: 'outlaw' });
  const dead = mk('dead', 0, 1, { alive: false });
  assert.equal(CAM.pickLockTarget(player, [left, mid, right, friend, dead], 0).id, 'mid');
  assert.equal(CAM.pickLockTarget(player, [friend, dead], 0), null);
  assert.equal(CAM.pickLockTarget(player, [bandit, friend], 0).id, 'bandit', 'a person who stands against you can be locked');
  // Tab: left to right on screen, round again
  const order = [];
  let cur = left;
  for (let i = 0; i < 3; i++) order.push((cur = CAM.nextLockTarget(player, cur, [left, mid, right], 0)).id);
  assert.deepEqual(order, ['mid', 'right', 'left']);
  // soft assist: a foe within reach and the cone turns the swing; else the given way
  const near = mk('near', 1, 2);
  const r = CAM.assistFacing(player, [near, friend], 0);
  assert.equal(r.target.id, 'near');
  assert.ok(Math.abs(r.facing - Math.atan2(1, 2)) < 1e-9);
  assert.equal(CAM.assistFacing(player, [mk('behind', 0, -2)], 0).target, null);
  assert.equal(CAM.assistFacing(player, [mk('far', 0, 9)], 0).facing, 0);
});

// ---------------------------------------------------------------- the adapter

test('adapter: a 3D body keeps the Billboard\'s interface; Billboard() gives one once the models are ready; the goblin glints', async () => {
  globalThis.self ??= globalThis; // GLTFLoader looks for it; textures stay unloaded in Node
  const THREE = await import('three');
  const { createLibrary } = await import(P('render/actors3d/library.js'));
  const X = await import(P('render/actors3d/index.js'));
  const { Billboard, setActorFactory } = await import(P('render/billboard.js'));
  const { BILLBOARD_API } = await import(P('render/actors3d/actor.js'));
  const buffers = {};
  for (const k of ['knight', 'barbarian', 'mage', 'rogue', 'rogue_hooded', 'anims', 'cur']) buffers[k] = new Uint8Array(readFileSync(A(`${k}.glb`)));
  const err = console.error;
  console.error = () => {}; // "couldn't load texture": Node has no images
  let lib;
  try {
    lib = createLibrary(buffers);
    await lib.ready;
  } finally {
    console.error = err;
  }
  X._setLibrary(lib);
  setActorFactory((look, o) => X.make(look, o));
  try {
    const looks = [
      (await import(P('entities/looks.js'))).LOOKS.player,
      FOES.GOBLIN_LOOK,
      FOES.CUR_LOOK,
      ...Object.values((await import(P('people/cast.js'))).CAST || {}).map((c) => c.look).filter(Boolean),
    ];
    for (const look of looks) {
      const a = new Billboard(look);
      assert.ok(a.is3d, `${look.id}: a 3D body`);
      for (const k of BILLBOARD_API) assert.ok(k in a, `${look.id}: ${k}`);
      assert.ok(a.root instanceof THREE.Object3D);
      a.update({ x: 1, y: 0, z: 2, facing: 0.5, camYaw: 0, camPitch: 0.4, anim: 'idle', elapsed: 0, speed: 1, fx: { flash: 0.5, alpha: 0.6 } });
      assert.equal(a.root.position.x, 1);
      assert.ok(a.topOf().y > a.heightM, 'topOf above the head');
      assert.ok(a.material.transparent && Math.abs(a.material.opacity - 0.6) < 1e-9, 'the see-through');
      a.update({ fx: { hidden: true } });
      assert.equal(a.root.visible, false);
      a.dispose();
    }
    // the goblin's height and its glint on a wind-up
    const gob = new Billboard(FOES.GOBLIN_LOOK);
    assert.ok(gob.heightM < 1.45 && gob.heightM > 1.1, `the goblin stands about 0.75 of a grown-up (${gob.heightM})`);
    const b = busyFor(FOES.GOBLIN_KIT.stab, 'stab', { start: 1 });
    const e = { kind: 'foe', alive: true, busy: b, vel: { x: 0, z: 0 }, animT: 0, fx: {} };
    for (let t = 1; t < 1.2; t += 1 / 60) gob.update({ x: 0, y: 0, z: 0, facing: 0, fx: e.fx, entity: e, time: t, dt: 1 / 60 });
    assert.ok(gob.glintK > 0.9, `the blade and the eyes glint (${gob.glintK})`);
    const eye = gob.inst.extras.glint.find((g) => !g.emissive);
    assert.ok(eye.material.color.r > 0.9 && eye.material.color.g < 0.4, 'the eyes go red');
    assert.equal(gob.anim.state, 'attack');
    // the sprite fallback stays: { sprite: true } never asks for a body
    setActorFactory(null);
    X._setLibrary(null);
    assert.equal(X.make(FOES.GOBLIN_LOOK), null, 'no library: billboards');
  } finally {
    setActorFactory(null);
    X._setLibrary(null);
  }
});
