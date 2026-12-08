// Thornwood Edge, the base (proto/DESIGN.md §1–§5, §11, §12, §14–§15): the core modules every
// builder codes against, the camera's limits, the billboard sheets, the systems' API shapes
// (so a builder's replacement keeps the contract), the build, and Hearthlight left alone.
// The browser half is scripts/proto_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { modelNamePattern } = await import('./proto_model_words.mjs');
const P = (rel) => new URL(`../proto/src/${rel}`, import.meta.url).href;

const { createEvents, EVENTS, known } = await import(P('core/events.js'));
const { createLoop, STEP } = await import(P('core/loop.js'));
const { createInput, BINDINGS, MENU } = await import(P('core/input.js'));
const { createRng } = await import(P('core/rng.js'));
const { createStore, KEYS } = await import(P('core/store.js'));
const { createMods, STATS, FLAGS, LIMITS } = await import(P('core/mods.js'));
const { createEntities, makeEntity, playAnim, lerpPos } = await import(P('core/entities.js'));
const { createInteractions } = await import(P('core/interact.js'));
const { cameraRelative, facingOf, wrapAngle } = await import(P('core/math.js'));
const CAM = await import(P('render/camera.js'));
const S = await import(P('render/sheets.js'));

// ---------------------------------------------------------------- events

test('events: on/off/once, a throwing listener never stops the others', () => {
  const errs = [];
  const bus = createEvents({ onError: (n, e) => errs.push([n, e.message]) });
  const got = [];
  const off = bus.on('combat:hit', (e) => got.push(['a', e.n]));
  bus.on('combat:hit', () => {
    throw new Error('boom');
  });
  bus.on('combat:hit', (e) => got.push(['c', e.n]));
  bus.once('combat:hit', (e) => got.push(['once', e.n]));
  assert.equal(bus.emit('combat:hit', { n: 1 }), 3);
  off();
  bus.emit('combat:hit', { n: 2 });
  assert.deepEqual(got, [
    ['a', 1],
    ['c', 1],
    ['once', 1],
    ['c', 2],
  ]);
  assert.equal(errs.length, 2);
  bus.clear();
  assert.equal(bus.count('combat:hit'), 0);
});

test('events: the list holds every builder block, and the code emits only known names', () => {
  for (const n of ['ai:learned', 'ai:intent', 'ai:outadapted', 'xp:gain', 'growth:offer', 'growth:pick', 'ledger:stage', 'ledger:foresight', 'person:discord', 'story:deed', 'camera:cutin']) assert.ok(known(n), n);
  assert.equal(new Set(EVENTS).size, EVENTS.length, 'no duplicates');
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      if (f.isDirectory()) walk(path.join(d, f.name));
      else if (f.name.endsWith('.js')) files.push(path.join(d, f.name));
    }
  };
  walk(path.join(ROOT, 'proto/src'));
  const unknown = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\bemit\(\s*['"]([a-z]+:[a-z-]+)['"]/g)) if (!known(m[1])) unknown.push(`${path.relative(ROOT, f)}: ${m[1]}`);
  }
  assert.deepEqual(unknown, []);
});

// ---------------------------------------------------------------- loop

function fakeClock() {
  let t = 0;
  return { now: () => t, advance: (ms) => (t += ms) };
}

test('loop: fixed steps, pause stops game time, no burst after a pause, backlog dropped', () => {
  const clock = fakeClock();
  let steps = 0;
  const loop = createLoop({ update: () => steps++, now: clock.now, raf: () => 1, caf: () => {} });
  loop.start();
  loop._tickForTest(0.06); // 60 ms -> 3 steps of 1/60
  assert.equal(steps, 3);
  assert.ok(Math.abs(loop.time - 3 * STEP) < 1e-9);
  loop._tickForTest(0.2); // a long frame: at most MAX_STEPS, the rest dropped (never a spiral)
  assert.equal(steps, 8);
  loop.pause('esc');
  loop.pause('panel:x');
  loop._tickForTest(0.1);
  assert.equal(steps, 8, 'paused: no update');
  assert.ok(loop.paused);
  loop.resume('esc');
  assert.ok(loop.paused, 'another reason still holds it');
  loop.resume('panel:x');
  assert.ok(!loop.paused);
  loop._tickForTest(0.02);
  assert.equal(steps, 9, 'no burst of catch-up steps after the pause');
  loop.timeScale = 0;
  const before = steps;
  loop._tickForTest(0.05);
  assert.equal(steps, before, 'timeScale 0 freezes');
  assert.ok(loop.stats.frames >= 4 && loop.stats.cpuMs >= 0);
});

// ---------------------------------------------------------------- input

function fakeTarget() {
  const map = new Map();
  return {
    addEventListener: (t, fn) => (map.get(t) || map.set(t, new Set()).get(t)).add(fn),
    removeEventListener: (t, fn) => map.get(t)?.delete(fn),
    fire: (t, ev) => [...(map.get(t) || [])].forEach((fn) => fn({ preventDefault() {}, ...ev })),
  };
}

test('input: held keys and edges per step, menu keys only as listeners, typing is never an action', () => {
  const win = fakeTarget();
  const input = createInput({ target: win, clock: () => 1.5 });
  win.fire('keydown', { code: 'KeyW', target: {} });
  assert.ok(input.down('forward') && input.pressed('forward'));
  assert.deepEqual(input.axis(), { forward: 1, right: 0 });
  input.endStep();
  assert.ok(input.down('forward') && !input.pressed('forward'));
  win.fire('keyup', { code: 'KeyW', target: {} });
  assert.ok(!input.down('forward') && input.released('forward'));
  // menu keys: L fires a listener, never the held set; not while typing
  let ledger = 0;
  input.on('ledger', () => ledger++);
  win.fire('keydown', { code: 'KeyL', target: {} });
  win.fire('keydown', { code: 'KeyL', target: { tagName: 'INPUT' } });
  assert.equal(ledger, 1);
  assert.ok(!input.down('ledger'));
  // typing in the chat: WASD are letters, Esc still works
  let esc = 0;
  input.on('escape', () => esc++);
  win.fire('keydown', { code: 'KeyA', target: { tagName: 'TEXTAREA' } });
  win.fire('keydown', { code: 'Escape', target: { tagName: 'INPUT' } });
  assert.ok(!input.down('left'));
  assert.equal(esc, 1);
  // bots
  input.inject('guard', true);
  assert.equal(input.pressedAt('guard'), 1.5);
  input.clear();
  assert.ok(!input.down('guard'));
  for (const k of ['ledger', 'inventory', 'character', 'pick1', 'pick2', 'pick3', 'reroll']) assert.ok(MENU.has(k), k);
  assert.equal(BINDINGS.KeyL, 'ledger');
  assert.equal(BINDINGS.KeyI, 'inventory');
  assert.equal(BINDINGS.KeyC, 'character');
  input.dispose();
});

// ---------------------------------------------------------------- rng, store

test('rng: the same seed replays, forks are independent and stable', () => {
  const a = createRng(42);
  const b = createRng(42);
  const xs = Array.from({ length: 5 }, () => a.next());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b.next()));
  assert.equal(createRng(42).fork('goblin').next(), createRng(42).fork('goblin').next());
  assert.notEqual(createRng(42).fork('goblin').next(), createRng(42).fork('rats').next());
  const r = createRng(7);
  r.next();
  const st = r.state;
  const v = r.next();
  r.setState(st);
  assert.equal(r.next(), v);
});

test('store: only the goblin memory and the Ledger\'s stage are saves; a broken storage plays the same', () => {
  // two saves (DESIGN §12): the goblin's memory (FIGHT) and the Ledger's stage (GROWTH); the
  // chat's settings are the player's choice, not a save
  assert.deepEqual(Object.keys(KEYS).sort(), ['chatSettings', 'goblinMemory', 'ledger']);
  assert.ok(Object.values(KEYS).every((k) => k.startsWith('thornwood:')));
  const mem = createStore({
    m: new Map(),
    getItem(k) {
      return this.m.get(k) ?? null;
    },
    setItem(k, v) {
      this.m.set(k, v);
    },
    removeItem(k) {
      this.m.delete(k);
    },
  });
  assert.ok(mem.set(KEYS.goblinMemory, { v: 1, model: { n: 3 } }));
  assert.deepEqual(mem.get(KEYS.goblinMemory), { v: 1, model: { n: 3 } });
  const broken = createStore({
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('full');
    },
    removeItem() {
      throw new Error('blocked');
    },
  });
  assert.equal(broken.get(KEYS.goblinMemory, 'none'), 'none');
  assert.equal(broken.set(KEYS.goblinMemory, 1), false);
  broken.remove(KEYS.goblinMemory);
  const none = createStore(); // Node: no localStorage -> memory
  assert.equal(none.persistent, false);
  assert.ok(none.set('thornwood:x', 1) && none.get('thornwood:x') === 1);
});

// ---------------------------------------------------------------- mods

test('mods: add then multiply, limits, flags add up, change events', () => {
  const mods = createMods();
  const seen = [];
  mods.onChange((o, s) => seen.push(`${o}/${s}`));
  mods.set('player', 'stat:strength', { add: { damage: 1.5 } });
  mods.set('player', 'gear:weapon', { add: { damage: 2 }, mul: { attackSpeed: 1.1 } });
  mods.set('player', 'card:riposte', { flags: { riposte: 1 } });
  mods.set({ id: 'player' }, 'card:riposte-2', { flags: { riposte: 1 } });
  assert.equal(mods.value('player', 'damage', 4), 7.5);
  assert.ok(Math.abs(mods.value('player', 'attackSpeed', 1) - 1.1) < 1e-12);
  assert.equal(mods.flag('player', 'riposte'), 2);
  assert.equal(mods.flag('goblin', 'riposte'), 0);
  mods.set('player', 'card:haste', { mul: { attackSpeed: 5 } });
  assert.equal(mods.value('player', 'attackSpeed', 1), LIMITS.attackSpeed[1], 'clamped');
  mods.set('player', 'card:iframes', { add: { rollIframes: 5 } });
  assert.equal(mods.value('player', 'rollIframes', 0.26), LIMITS.rollIframes[1]);
  mods.clear('player', 'gear:weapon');
  assert.equal(mods.value('player', 'damage', 4), 5.5);
  assert.deepEqual(mods.summary('player').flags, { riposte: 2 });
  assert.ok(seen.includes('player/gear:weapon'));
  const v = mods.version;
  mods.reset();
  assert.ok(mods.version > v);
  assert.equal(mods.value('player', 'damage', 4), 4);
  // the shared vocabulary every builder reads
  for (const s of ['damage', 'heavyDamage', 'attackSpeed', 'hpMax', 'staminaMax', 'staminaRegen', 'rollCost', 'rollIframes', 'parryWindow', 'moveSpeed', 'lootFind', 'ledgerClarity', 'ledgerReach', 'foresightMs', 'truthSense']) assert.ok(s in STATS, s);
  for (const f of ['riposte', 'rollSlash', 'secondWind', 'heavyThird']) assert.ok(f in FLAGS, f);
  const warned = [];
  createMods({ warn: (m) => warned.push(m) }).value('p', 'nonsense', 1);
  assert.equal(warned.length, 1);
});

// ---------------------------------------------------------------- entities

test('entities: movement by intent and speed, actions own the body, separation, world, anims', () => {
  const bus = createEvents();
  const mods = createMods();
  const collided = [];
  const world = { collide: (e) => collided.push(e.id), groundAt: () => 0.25 };
  const ents = createEntities({ bus, mods, world });
  const spawned = [];
  bus.on('entity:spawn', ({ entity }) => spawned.push(entity.id));
  const p = ents.add({ id: 'player', kind: 'player', pos: { x: 0, z: 0 }, speed: 4 });
  const f = ents.add({ kind: 'foe', pos: { x: 10, z: 0 } });
  assert.deepEqual(spawned, ['player', f.id]);
  assert.throws(() => ents.add({ id: 'player' }), /taken/);
  p.intent.move.z = 1;
  let t = 0;
  for (let i = 0; i < 60; i++) ents.integrate(1 / 60, (t += 1 / 60));
  assert.ok(p.pos.z > 3.3 && p.pos.z < 4.01, `one second at 4 m/s: ${p.pos.z}`);
  assert.equal(p.anim, 'walk');
  assert.equal(p.pos.y, 0.25, 'the ground height');
  assert.ok(collided.includes('player'));
  // moveSpeed (GROWTH via mods) and moveScale (FIGHT: guarding)
  mods.set('player', 'boots', { mul: { moveSpeed: 1.5 } });
  p.pos.z = 0;
  p.vel.z = 6;
  ents.integrate(1 / 60, (t += 1 / 60));
  assert.ok(p.vel.z > 4.5, 'faster with the boots');
  // a roll owns the body
  p.busy = { kind: 'roll', until: t + 0.3, lockMove: true, lockFace: true, vel: { x: 8, z: 0 } };
  const x0 = p.pos.x;
  const face = p.facing;
  p.intent.face = 2;
  ents.integrate(1 / 60, (t += 1 / 60));
  assert.ok(p.pos.x - x0 > 0.12 && p.facing === face);
  for (let i = 0; i < 30; i++) ents.integrate(1 / 60, (t += 1 / 60));
  assert.equal(p.busy, null, 'cleared at until');
  // separation
  const a = ents.add({ kind: 'person', pos: { x: 20, z: 20 }, radius: 0.4 });
  const b = ents.add({ kind: 'person', pos: { x: 20.1, z: 20 }, radius: 0.4 });
  ents.integrate(1 / 60, (t += 1 / 60));
  assert.ok(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) >= 0.79);
  // a one-shot anim holds, then walk/idle take over
  playAnim(f, 'attack', { time: t, duration: 0.3 });
  ents.integrate(1 / 60, (t += 1 / 60));
  assert.equal(f.anim, 'attack');
  for (let i = 0; i < 30; i++) ents.integrate(1 / 60, (t += 1 / 60));
  assert.equal(f.anim, 'idle');
  f.alive = false;
  ents.integrate(1 / 60, (t += 1 / 60));
  assert.equal(f.anim, 'down');
  // removal
  ents.remove(f);
  assert.ok(!ents.all().includes(f));
  ents.integrate(1 / 60, (t += 1 / 60));
  assert.equal(ents.get(f.id), null);
  assert.deepEqual(lerpPos({ prev: { x: 0, y: 0, z: 0 }, pos: { x: 2, y: 0, z: 4 } }, 0.5), { x: 1, y: 0, z: 2 });
  assert.ok(makeEntity({ kind: 'foe' }).data && makeEntity({}).intent.move);
});

test('interact: one thing to use, in range, by priority, then the nearest; offers last one step', () => {
  const ia = createInteractions();
  const player = { alive: true, pos: { x: 0, z: 0 } };
  const used = [];
  ia.offer({ id: 'talk', at: { pos: { x: 1, z: 0 } }, label: 'Talk', priority: 1, use: () => used.push('talk') });
  ia.offer({ id: 'loot', at: { x: 1.8, z: 0 }, label: 'Pick up', priority: 2, use: () => used.push('loot') });
  ia.offer({ id: 'far', at: { x: 9, z: 0 }, label: 'Far', priority: 9, use: () => {} });
  assert.equal(ia.resolve(player).id, 'loot');
  assert.equal(ia.resolve(player), null, 'offers last one step');
  ia.offer({ id: 'a', at: { x: 1, z: 0 }, label: 'A', use: () => {} });
  ia.offer({ id: 'b', at: { x: 0.5, z: 0 }, label: 'B', use: () => {} });
  assert.equal(ia.resolve(player).id, 'b');
  assert.equal(ia.resolve({ alive: false, pos: { x: 0, z: 0 } }), null);
});

// ---------------------------------------------------------------- camera and math

test('camera: a cut-in or a shot stays within its swing; the view never looks straight down or up', () => {
  // (the 3D round: the follow view turns freely with the mouse; cut-ins and shots keep their limits)
  const pose = { yaw: 3, pitch: 1.4, distance: 40 };
  CAM.clampPose(pose, 0.2);
  assert.ok(Math.abs(pose.yaw - 0.2) <= CAM.SWING_MAX + 1e-9);
  assert.equal(pose.pitch, CAM.PITCH_MAX);
  assert.equal(pose.distance, CAM.DIST_MAX);
  assert.ok(CAM.PITCH_MAX < 1.2 && CAM.PITCH_MIN > -0.5, 'never straight down, never straight up');
  assert.ok(CAM.SWING_MAX < Math.PI / 6);
  // the free mouse (?mouselock=0): the pointer on the right turns the view right (yaw down)
  assert.ok(CAM.swingFor(1) < 0 && CAM.swingFor(-1) > 0);
  assert.equal(Math.abs(CAM.swingFor(1)), CAM.SWING_MAX);
  assert.equal(CAM.swingFor(0.1), 0, 'dead zone');
  assert.equal(CAM.swingFor(null), 0);
  // the eye is behind (south of) and above the target
  const eye = CAM.eyeOf({ x: 0, y: 1, z: 0 }, { yaw: 0, pitch: 0.5, distance: 10 });
  assert.ok(eye.z < -8 && eye.y > 5 && Math.abs(eye.x) < 1e-9);
});

test('camera rig: follows, the mouse turns the view (right is right), cut-ins resolve', async () => {
  const THREE = await import('three');
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 400);
  const rig = CAM.createCameraRig(cam, { noStore: true });
  const who = { pos: { x: 3, y: 0, z: 5 } };
  rig.follow(who);
  rig.snap();
  const y0 = rig.yaw;
  rig.look(200, 0); // the mouse moves right: the view turns right (yaw down: +x is the camera's left)
  assert.ok(rig.yaw < y0 - 0.3, 'turned right at once');
  rig.look(-200, 0);
  for (let i = 0; i < 120; i++) rig.update(1 / 60);
  rig.apply(1, 1 / 60);
  assert.ok(cam.position.z < who.pos.z && cam.position.y > 2, 'behind and above');
  const g = rig.groundAt(0, 0);
  assert.ok(g && Math.hypot(g.x - who.pos.x, g.z - who.pos.z) < 6.5, 'the screen centre looks just past the player');
  const s = rig.toScreen({ x: who.pos.x, y: 1, z: who.pos.z }, 1280, 720);
  assert.ok(s.visible && s.x > 300 && s.x < 980);
  let ended = false;
  const p = rig.cutin({ target: { pos: { x: 3, y: 0, z: 9 } }, duration: 0.5 }).then((v) => (ended = v));
  for (let i = 0; i < 40; i++) rig.update(1 / 60, {});
  await p;
  assert.equal(ended, true);
  assert.ok(!rig.cutting);
});

test('math: WASD is camera-relative, diagonals are not faster', () => {
  const f = cameraRelative(1, 0, 0);
  assert.ok(Math.abs(f.z - 1) < 1e-9 && Math.abs(f.x) < 1e-9);
  const r = cameraRelative(0, 1, 0);
  assert.ok(Math.abs(r.x + 1) < 1e-9, 'D walks toward the camera right (-x when it looks north)');
  const d = cameraRelative(1, 1, 0.7);
  assert.ok(Math.hypot(d.x, d.z) <= 1 + 1e-9);
  assert.ok(Math.abs(facingOf(1, 0) - Math.PI / 2) < 1e-9);
});

// ---------------------------------------------------------------- billboard sheets

test('sheets: Hearthlight frames in outlined cells, the right direction for the camera, frame clocks', () => {
  const gob = S.paintSheet({ kind: 'humanoid', id: 't-gob', appearance: { skin: '#7fa04e', build: 'small', bigEars: true, held: 'dagger', hairStyle: 'bald' } });
  for (const a of ['idle', 'walk', 'attack', 'hurt', 'down']) assert.ok(gob.anims[a], a);
  assert.equal(gob.cell, S.CELL);
  assert.equal(gob.rows, Object.keys(gob.anims).length * 4);
  assert.equal(gob.data.length, gob.w * gob.h * 4);
  // binary alpha and a dark ring around the figure
  let ring = 0;
  let soft = 0;
  for (let i = 3; i < gob.data.length; i += 4) {
    const a = gob.data[i];
    if (a !== 0 && a !== 255) soft++;
    if (a === 255 && gob.data[i - 3] === S.RING_COLOR[0] && gob.data[i - 2] === S.RING_COLOR[1] && gob.data[i - 1] === S.RING_COLOR[2]) ring++;
  }
  assert.equal(soft, 0);
  assert.ok(ring > 500, `outline pixels: ${ring}`);
  assert.ok(S.bodyHeightPx(gob) > 14 && S.bodyHeightPx(gob) < 30);
  const rat = S.paintSheet({ kind: 'creature', id: 't-wolf', key: 'wolf_dark' });
  assert.ok(rat.anims.walk && rat.anims.attack);
  assert.equal(S.resolveAnim(rat.anims, 'cast'), 'attack');
  assert.throws(() => S.paintSheet({ kind: 'creature', id: 'x', key: 'nope' }));
  // direction relative to the camera (camera yaw 0 looks north, +x on its left)
  assert.equal(S.viewDir(0, 0), 'up');
  assert.equal(S.viewDir(Math.PI, 0), 'down');
  assert.equal(S.viewDir(Math.PI / 2, 0), 'left');
  assert.equal(S.viewDir(-Math.PI / 2, 0), 'right');
  assert.equal(S.viewDir(Math.PI / 4 + 0.05, 0, 'up'), 'up', 'hysteresis keeps the frame near the border');
  assert.equal(S.viewDir(0.3, 0.3), 'up', 'relative to the camera, not the world');
  const walk = gob.anims.walk;
  assert.equal(S.frameAt(walk, 0), 0);
  assert.equal(S.frameAt(walk, (walk.frames + 1) / walk.fps), 1, 'loops');
  assert.equal(S.frameAt(gob.anims.attack, 99), gob.anims.attack.frames - 1, 'one-shots hold');
  const r = S.cellRect(gob, 1, 2);
  assert.ok(r[0] > 0 && r[2] > 0 && r[1] >= 0 && r[1] + r[3] <= 1 + 1e-9);
});

// ---------------------------------------------------------------- the systems' API shapes

const API = {
  world: ['root', 'groundAt', 'collide', 'lineOfSight', 'bounds', 'spawns', 'areas', 'areaAt', 'update', 'render', 'dispose'],
  ai: ['update', 'spawn', 'foes', 'learners', 'snapshot', 'memory', 'dispose'],
  combat: ['update', 'attack', 'roll', 'guard', 'damage', 'canAct', 'isGuarding', 'isRolling', 'isInvulnerable', 'engaged', 'dispose'],
  people: ['update', 'list', 'get', 'nearest', 'mood', 'discord', 'talk', 'open', 'close', 'dispose'],
  story: ['update', 'beat', 'go', 'dispose'],
  growth: ['update', 'level', 'xp', 'xpNext', 'points', 'stats', 'held', 'offer', 'inventory', 'equipped', 'open', 'dispose'],
  ledger: ['update', 'stage', 'meter', 'meterMax', 'lines', 'open', 'close', 'toggle', 'isOpen', 'dispose'],
  sound: ['update', 'render', 'dispose', 'engine', 'music', 'ambience', 'settings'], // SOUND (DESIGN §18)
};

function fakeHud() {
  const open = new Map();
  return {
    calls: [],
    slot: () => ({ innerHTML: '', appendChild() {} }),
    banner(o) {
      this.calls.push(['banner', o]);
    },
    toast() {},
    popup(t, o) {
      this.calls.push(['popup', t, o?.tone]);
    },
    prompt() {},
    letterbox() {},
    panel(o) {
      const h = { id: o.id, close: (r = 'closed') => (open.delete(o.id), o.onClose?.(r)) };
      open.set(o.id, h);
      this.calls.push(['panel', o.id, !!o.pauses]);
      return h;
    },
    card(o) {
      return this.panel({ pauses: true, ...o });
    },
    closePanel: (id) => (open.has(id) ? (open.get(id).close(), true) : false),
    closeTop: () => false,
    isOpen: (id) => open.has(id),
    panels: () => [...open.keys()],
  };
}

async function fakeGame({ skipIntro = true } = {}) {
  const THREE = await import('three');
  const bus = createEvents();
  const listeners = new Map();
  const game = {
    options: { skipIntro, chat: 'offline' },
    session: 1,
    seed: 7,
    bus,
    mods: createMods(),
    store: createStore(),
    rng: createRng(7),
    loop: { time: 0, paused: false },
    input: {
      enabled: true,
      on: (a, fn) => (listeners.set(a, fn), () => listeners.delete(a)),
      pressed: () => false,
      down: () => false,
      pressedAt: () => -Infinity,
      _fire: (a) => listeners.get(a)?.(true),
    },
    hud: fakeHud(),
    interact: createInteractions(),
    three: { THREE, scene: new THREE.Scene() },
    pause() {},
    resume() {},
    cutin: () => Promise.resolve(true),
  };
  const world = await import(P('world/index.js'));
  game.world = world.install(game);
  game.entities = createEntities({ bus, mods: game.mods, world: game.world });
  game.player = game.entities.add({ id: 'player', kind: 'player', team: 'player', pos: { ...game.world.spawns.player }, hp: 30, stamina: 100 });
  return game;
}

test('systems: every module installs on a plain game and keeps the API of DESIGN §6–§13', async () => {
  const game = await fakeGame();
  assert.deepEqual(
    API.world.filter((k) => !(k in game.world)),
    [],
    'world API',
  );
  const main = await import(P('main.js'));
  assert.deepEqual(
    main.SYSTEMS.map(([n]) => n),
    ['ai', 'combat', 'people', 'story', 'growth', 'ledger', 'sound'],
  );
  for (const [name, mod] of main.SYSTEMS) {
    const sys = mod.install(game);
    game[name] = sys;
    const missing = API[name].filter((k) => !(k in sys));
    assert.deepEqual(missing, [], `${name} API`);
    assert.equal(sys.name, name);
  }
  // a minute of steps with nobody pressing anything: nothing throws
  for (let i = 0; i < 600; i++) {
    game.loop.time += 1 / 60;
    for (const [name] of main.SYSTEMS) game[name].update?.(1 / 60, game.loop.time);
    game.interact.resolve(game.player);
    game.entities.integrate(1 / 60, game.loop.time);
  }
  // placeholder answers are inert, never throw
  assert.ok(Array.isArray(game.ai.learners()));
  assert.ok(typeof game.people.discord('anyone') === 'number');
  assert.ok(Array.isArray(game.ledger.lines()));
  assert.ok(['Friendly', 'Wary', 'Cold', 'Hostile'].includes(game.people.mood('anyone')));
  const reply = await game.people.talk(game.people.list()[0]?.id, 'hello');
  assert.ok(typeof reply.text === 'string' && ['claude', 'offline', 'stand-in'].includes(reply.source));
  for (const [name] of [...main.SYSTEMS].reverse()) game[name].dispose?.();
  game.world.dispose();
});

test('systems: the title card holds the game until the how-to is closed (no skipintro)', async () => {
  const game = await fakeGame({ skipIntro: false });
  const story = await import(P('story/index.js'));
  let started = 0;
  game.bus.on('chapter:start', () => started++);
  game.story = story.install(game);
  const cards = game.hud.calls.filter((c) => c[0] === 'panel');
  assert.ok(cards.length >= 1 && cards[0][2], 'the first card pauses');
  // close every card in turn (Esc or a button), until the chapter starts
  for (let i = 0; i < 5 && !started; i++) game.hud.closePanel(game.hud.panels()[0]);
  assert.equal(started, 1);
  game.world.dispose();
});

test('systems: a level-up pauses for the pick (the GROWTH seam)', async () => {
  const game = await fakeGame();
  const growth = await import(P('growth/index.js'));
  game.growth = growth.install(game);
  let leveled = 0;
  game.bus.on('growth:level', () => leveled++);
  for (let i = 0; i < 6 && !leveled; i++) game.bus.emit('combat:down', { entity: { kind: 'foe', pos: { x: 0, z: 0 } }, by: game.player });
  assert.equal(leveled, 1);
  const pick = game.hud.calls.find((c) => c[0] === 'panel' && c[1] === 'levelup');
  assert.ok(pick && pick[2], 'the pick panel pauses the game');
  assert.ok(game.hud.calls.some((c) => c[0] === 'popup' && c[2] === 'xp'));
  game.growth.dispose();
  game.world.dispose();
});

test('main: address options', async () => {
  const main = await import(P('main.js'));
  assert.deepEqual(main.readOptions('?skipintro&seed=12&debug&chat=standin'), { skipIntro: true, seed: 12, debug: true, chat: 'standin', quality: 'auto', mouselock: true });
  assert.deepEqual(main.readOptions(''), { skipIntro: false, seed: null, debug: false, chat: 'auto', quality: 'auto', mouselock: true });
  assert.equal(main.readOptions('?mouselock=0').mouselock, false);
});

// ---------------------------------------------------------------- the build, the scripts, Hearthlight untouched

test('build: single-file pages with three.js bundled, the CSS in order, nothing fetched but fonts', async () => {
  const { buildProto, sheetOrder } = await import(new URL('../scripts/build_proto.mjs', import.meta.url).href);
  const order = await sheetOrder();
  assert.deepEqual(order.slice(0, 2), ['base.css', 'hud.css']);
  assert.ok(['fight.css', 'growth.css', 'ledger.css', 'people.css', 'world.css'].every((f) => order.includes(f)));
  const out = mkdtempSync(path.join(os.tmpdir(), 'tw-build-'));
  try {
    const r = await buildProto({ out });
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.devDependencies.three, r.three, 'the exact pinned version');
    assert.match(pkg.devDependencies.three, /^\d+\.\d+\.\d+$/);
    assert.equal(pkg.scripts['build:proto'], 'node scripts/build_proto.mjs');
    assert.match(r.standalone, /^<!doctype html>/);
    assert.ok(r.standalone.includes('<div id="thornwood"></div>'));
    assert.ok(!/<html|<head|<body/.test(r.artifact), 'the artifact page is content only');
    for (const page of [r.standalone, r.artifact]) {
      assert.ok(!/<script[^>]+src=/.test(page), 'no external script');
      assert.ok(!/type="module"/.test(page), 'one bundled script');
      assert.ok(!/<link[^>]+stylesheet[^>]+href="(?!https:\/\/fonts\.googleapis\.com)/.test(page), 'only the font sheet is linked');
      assert.ok(page.includes(`three.js ${r.three}`), 'the licence banner');
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('scripts: the test game has its own port and page; play-thornwood.bat builds, installs three, serves', async () => {
  const serve = await import(new URL('../scripts/serve.mjs', import.meta.url).href);
  assert.equal(serve.PROTO_PORT, 41764);
  assert.notEqual(serve.PROTO_PORT, serve.GAME_PORT);
  assert.equal(serve.GAME_PORT, 41763, "Hearthlight's port is unchanged");
  assert.ok(serve.resolveServed(ROOT, '/dist/proto/').endsWith(path.join('dist', 'proto', 'index.html')));
  const bat = readFileSync(path.join(ROOT, 'play-thornwood.bat'), 'utf8');
  assert.ok(bat.includes('\r\n'), 'CRLF line endings');
  assert.match(bat, /set "PORT=41764"/);
  assert.match(bat, /node_modules\\three\\package\.json/);
  assert.match(bat, /scripts\\build_proto\.mjs/);
  assert.match(bat, /scripts\\serve\.mjs %PORT% --open --page=dist\/proto\//);
  assert.ok(!/PORT=41763|serve\.mjs 41763/.test(bat), "never Hearthlight's port");
  const upd = readFileSync(path.join(ROOT, 'scripts/update.mjs'), 'utf8');
  assert.match(upd, /\['esbuild', 'three'\]/, 'update.bat installs when three.js is missing');
});

test('words: no model names, no series wording in the test game', () => {
  const MODEL_NAME = modelNamePattern();
  assert.ok(MODEL_NAME.test(readFileSync(path.join(ROOT, 'src/core/settings.js'), 'utf8')), 'the guard is live: it finds the one identifier kept on purpose');
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      if (f.isDirectory()) walk(path.join(d, f.name));
      else files.push(path.join(d, f.name));
    }
  };
  walk(path.join(ROOT, 'proto'));
  files.push(path.join(ROOT, 'scripts/build_proto.mjs'), path.join(ROOT, 'scripts/proto_check.mjs'), path.join(ROOT, 'play-thornwood.bat'));
  const bad = [];
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    if (MODEL_NAME.test(s)) bad.push(`${path.relative(ROOT, f)}: model name`);
    if (/DANGER DETECTED|HIDDEN SYSTEM EVENT|Follow for Episode|\bLiam\b|\bJason\b|\bEmily\b/.test(s) && !f.endsWith('DESIGN.md')) bad.push(`${path.relative(ROOT, f)}: series wording`);
  }
  assert.deepEqual(bad, []);
});
