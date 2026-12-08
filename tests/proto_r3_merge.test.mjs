// Thornwood Edge, round 3's joins (proto/DESIGN.md §17.4): the sound follows the 3D bodies (a
// footfall per planted foot, other bodies' feet quieter and positional, a swing's whoosh at its
// clip's swing, hits at hitAt, a click for the lock-on), and the Settings screen gains the camera
// (sensitivity and invert-Y through the rig's own API) and the 3D controls in its key map.
// The browser check is scripts/proto_r3_merge_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.__THORNWOOD_NO_BOOT__ = true;
globalThis.self ??= globalThis; // GLTFLoader looks for it
const P = (f) => new URL(`../proto/src/${f}`, import.meta.url).href;
const A = (f) => new URL(`../proto/assets/${f}`, import.meta.url);

const C = await import(P('render/actors3d/clips.js'));
const KIT = await import(P('combat/kit.js'));
const FOES = await import(P('ai/foes.js'));
const sound = await import(P('audio/index.js'));
const { createEvents, known } = await import(P('core/events.js'));
const { createStore } = await import(P('core/store.js'));
const { keyMap, SECTIONS } = await import(P('ui/settings.js'));
const { HOWTO } = await import(P('story/index.js'));

// ---------------------------------------------------------------- feet

test('plants: each gait\'s footfalls are where its toes touch down (measured on assets/anims.glb)', async () => {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const buf = readFileSync(A('anims.glb'));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const err = console.error;
  console.error = () => {};
  let gltf;
  try {
    gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
  } finally {
    console.error = err;
  }
  const rig = gltf.scene;
  const mixer = new THREE.AnimationMixer(rig);
  const toes = ['toesl', 'toesr'].map((n) => rig.getObjectByName(n));
  const v = new THREE.Vector3();
  for (const [name, plants] of Object.entries(C.PLANTS)) {
    const clip = gltf.animations.find((c) => c.name === name);
    assert.ok(clip, name);
    const act = mixer.clipAction(clip);
    act.play();
    const N = 240;
    const ys = [[], []];
    for (let i = 0; i < N; i++) {
      mixer.setTime((clip.duration * i) / N);
      rig.updateMatrixWorld(true);
      toes.forEach((t, k) => ys[k].push(t.getWorldPosition(v).y));
    }
    act.stop();
    mixer.uncacheClip(clip);
    for (let f = 0; f < 2; f++) {
      // the foot is down at its plant (within 1.5 cm of its lowest), and was up shortly before
      const y = ys[f];
      const min = Math.min(...y);
      const i = Math.round(plants[f] * N) % N;
      assert.ok(y[i] <= min + 0.016, `${name} foot ${f}: down at ${plants[f]} (${(y[i] - min).toFixed(3)} m up)`);
      const before = y[(i - Math.round(0.08 * N) + N) % N];
      assert.ok(before > min + 0.015, `${name} foot ${f}: lifted just before its plant`);
    }
  }
  // every gait the bodies walk or run with has its plants
  for (const n of Object.values(C.GAITS)) assert.ok(C.PLANTS[n], n);
});

test('plants: the feet passed between two phases of a loop (a wrap; a jump is no step)', () => {
  assert.deepEqual(C.plantsBetween([0.1, 0.6], 0.05, 0.12), [0]);
  assert.deepEqual(C.plantsBetween([0.1, 0.6], 0.55, 0.65), [1]);
  assert.deepEqual(C.plantsBetween([0.1, 0.6], 0.95, 0.15), [0], 'across the loop');
  assert.deepEqual(C.plantsBetween([0.1, 0.6], 0.2, 0.3), []);
  assert.deepEqual(C.plantsBetween([0.1, 0.6], 0.2, 0.9), [], 'a jump of more than half a loop');
  assert.deepEqual(C.plantsBetween([0.1, 0.6], 0.3, 0.3), []);
});

// ---------------------------------------------------------------- the swing

function busyFor(spec, k, { start = 10, combo = 1 } = {}) {
  const dash = spec.dash ? spec.dash.time : 0;
  const hitAt = start + spec.windup + dash;
  const activeEnd = hitAt + (spec.active || 0);
  return { kind: `attack:${k}`, k, spec, start, dashAt: start + spec.windup, hitAt, activeEnd, until: activeEnd + (spec.recover || 0), combo };
}

test('swing: a whoosh starts where the clip leaves its raised pose, just before the blow at hitAt', () => {
  const moves = [
    ...KIT.LIGHT.map((s, i) => ['player', 'light', s, i + 1]),
    ['player', 'heavy', KIT.HEAVY, 1],
    ...['stab', 'lunge'].map((k) => ['goblin', k, FOES.GOBLIN_KIT[k], 1]),
    ...Object.entries(FOES.PERSON_KITS).flatMap(([role, kit]) => Object.keys(kit).filter((k) => k !== 'moves' && !kit[k].feint).map((k) => [role, k, kit[k], 1])),
  ];
  for (const [who, k, spec, combo] of moves) {
    const b = busyFor(spec, k, { combo });
    const meta = C.clipMeta(C.attackClip(b));
    const s = C.swingAt(b, meta, { player: who === 'player' });
    const label = `${who} ${k}${combo}`;
    assert.ok(s >= b.start && s < b.hitAt, `${label}: inside the wind-up (${s - b.start})`);
    assert.ok(b.hitAt - s <= 0.1 + 1e-9, `${label}: the swing is short (${(b.hitAt - s).toFixed(3)} s)`);
    // from here the clip runs from its raised pose to the hit frame
    const kn = C.attackKnots(b, meta, { player: who === 'player' });
    assert.ok(C.warp(kn, s) >= meta.top - 1e-9 && C.warp(kn, s) < meta.hit, `${label}: the blade is up at the swing's start`);
    assert.ok(Math.abs(C.warp(kn, b.hitAt) - meta.hit) < 1e-9);
  }
});

// ---------------------------------------------------------------- the sound system

function fakeGame({ is3d = true } = {}) {
  globalThis.AudioContext = class {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
    }
  };
  const bus = createEvents();
  const player = { id: 'player', kind: 'player', alive: true, pos: { x: 0, z: 14 }, stamina: 50, staminaMax: 50, busy: null, data: {} };
  const bodies = new Map();
  const game = {
    seed: 3,
    time: 10,
    bus,
    store: createStore(),
    player,
    hud: { isOpen: () => false, root: null, toast() {}, panel: () => ({ closed: true }), closePanel: () => false },
    input: { pressed: () => false },
    three: { camera: { position: { x: 0, z: 4 } } },
    world: { spawns: {}, areaAt: () => 'path' },
    entities: { ofKind: () => [] },
    combat: { engaged: () => null },
    view: { of: (e) => bodies.get(e?.id) || (is3d ? { is3d: true } : null) },
  };
  const sys = sound.install(game);
  const plays = [];
  game.audio.play = (name, o = {}) => (plays.push({ name, t: game.time, ...o }), true);
  return { game, sys, plays, player, bodies, bus };
}

test('feet: the player\'s footfall is its body\'s planted foot; no stride count over a 3D body', () => {
  const { sys, plays, player, bus, game } = fakeGame();
  // walking 10 m with no foot landing: no step (the body has not put a foot down)
  for (let i = 0; i <= 100; i++) {
    player.pos.z = 14 + i * 0.1;
    game.time += 1 / 60;
    sys.update();
  }
  assert.equal(plays.filter((p) => p.name === 'step').length, 0, 'the distance walked is not a footfall');
  bus.emit('body:step', { entity: player, foot: 0 });
  bus.emit('body:step', { entity: player, foot: 1 });
  const steps = plays.filter((p) => p.name === 'step');
  assert.equal(steps.length, 2);
  assert.deepEqual(
    steps.map((p) => p.foot),
    [0, 1],
  );
  assert.ok(!steps[0].at, 'your own feet are not placed in the world (always heard)');
});

test('feet: a flat billboard (?quality=low, the models loading) still steps by the distance walked', () => {
  const { sys, plays, player, game } = fakeGame({ is3d: false });
  for (let i = 0; i <= 60; i++) {
    player.pos.z = 14 + i * 0.1;
    game.time += 1 / 60;
    sys.update();
  }
  assert.ok(plays.filter((p) => p.name === 'step').length >= 4);
});

test('feet: the goblin\'s, the curs\' and the people\'s footfalls sound quieter, placed where they walk', () => {
  const { plays, bus } = fakeGame();
  const gob = { id: 'g', kind: 'foe', alive: true, pos: { x: 3, z: 18 }, data: { ai: { kind: 'goblin' } } };
  const cur = { id: 'c', kind: 'foe', alive: true, pos: { x: -2, z: 20 }, data: { ai: { kind: 'bramble' } } };
  const hunter = { id: 'hunter', kind: 'person', alive: true, pos: { x: 1, z: 12 }, data: { people: { role: 'hunter' } } };
  for (const e of [gob, cur, hunter]) bus.emit('body:step', { entity: e, foot: 0 });
  const steps = plays.filter((p) => p.name === 'step');
  assert.equal(steps.length, 3);
  for (const s of steps) {
    assert.ok(s.at && Number.isFinite(s.at.x), 'positional');
    assert.ok(s.gain > 0 && s.gain < 1, `quieter (${s.gain})`);
    assert.ok(s.gapKey, 'each body its own feet (one body\'s step never hides another\'s)');
  }
  assert.ok(steps[1].gain < steps[0].gain && steps[0].gain < steps[2].gain, 'a cur patters, the goblin pads, a person treads');
  // a fallen body makes no footfall
  const n = plays.length;
  bus.emit('body:step', { entity: { ...gob, alive: false }, foot: 1 });
  assert.equal(plays.length, n);
});

test('swing: the whoosh waits for the body\'s swing on the game\'s clock; a swing cut short is never heard', () => {
  const { sys, plays, player, bodies, bus, game } = fakeGame();
  // the body says where its clip swings (the 3D actor's swingAt)
  bodies.set('player', { is3d: true, swingAt: (b) => b.hitAt - 0.05 });
  player.busy = { kind: 'attack:light', k: 'light', start: 10, hitAt: 10.3, activeEnd: 10.4, until: 10.7, combo: 1 };
  bus.emit('combat:windup', { attacker: player, kind: 'light', at: 10, hitAt: 10.3 });
  bus.emit('player:token', { token: 'light', combo: 1 });
  const swings = () => plays.filter((p) => p.name === 'swing');
  for (let t = 10; t < 10.25 - 1e-9; t += 1 / 60) {
    game.time = t;
    sys.update();
  }
  assert.equal(swings().length, 0, 'not before the clip swings');
  game.time = 10.25;
  sys.update();
  assert.equal(swings().length, 1);
  assert.ok(Math.abs(swings()[0].t - 10.25) < 1e-9);
  assert.equal(swings()[0].variant, 1);
  // the goblin's stab: staggered in its wind-up, its swing is never heard
  const gob = { id: 'g', kind: 'foe', alive: true, pos: { x: 3, z: 18 }, data: { ai: { kind: 'goblin' } } };
  gob.busy = { kind: 'attack:stab', k: 'stab', spec: {}, start: 11, hitAt: 11.4, activeEnd: 11.5, until: 11.9 };
  game.time = 11;
  bus.emit('combat:windup', { attacker: gob, kind: 'stab', at: 11, hitAt: 11.4 });
  assert.ok(plays.some((p) => p.name === 'gob-windup'), 'the wind-up sound starts with the wind-up');
  gob.busy = { kind: 'stagger', until: 12 };
  game.time = 11.5;
  sys.update();
  assert.equal(swings().length, 1, 'no whoosh for a blow that never came');
  // a feint shows its raise and never swings
  gob.busy = { kind: 'attack:feint', k: 'feint', spec: { feint: true }, start: 12, hitAt: 12.3, activeEnd: 12.3, until: 12.6 };
  game.time = 12;
  bus.emit('combat:windup', { attacker: gob, kind: 'feint', at: 12, hitAt: 12.3 });
  game.time = 12.4;
  sys.update();
  assert.equal(swings().length, 1, 'a feint: no whoosh');
  // a real stab: its whoosh at the body's swing, placed at the goblin
  gob.busy = { kind: 'attack:stab', k: 'stab', spec: {}, start: 13, hitAt: 13.4, activeEnd: 13.5, until: 13.9 };
  game.time = 13;
  bus.emit('combat:windup', { attacker: gob, kind: 'stab', at: 13, hitAt: 13.4 });
  game.time = 13.4;
  sys.update();
  assert.equal(swings().length, 2);
  assert.ok(swings()[1].at && swings()[1].at.x === 3, 'placed at the goblin');
});

test('swing: a real 3D body says where its swing starts; the hit sound is on combat:hit (FIGHT emits it at hitAt)', () => {
  const src = readFileSync(new URL('../proto/src/render/actors3d/actor.js', import.meta.url), 'utf8');
  assert.match(src, /swingAt\(busy\)/);
  const combat = readFileSync(new URL('../proto/src/combat/index.js', import.meta.url), 'utf8');
  // the blow resolves once the clock passes hitAt (never before), and the hit is emitted there
  assert.match(combat, /if \(t < b\.hitAt\) return;/);
});

test('lock-on: a small click when the view locks on, another (falling) when it lets go', () => {
  const { plays, bus } = fakeGame();
  bus.emit('camera:lock', { target: { id: 'g' } });
  bus.emit('camera:lock', { target: null });
  const l = plays.filter((p) => p.name === 'lock-on');
  assert.equal(l.length, 2);
  assert.equal(!!l[0].off, false);
  assert.equal(l[1].off, true);
  assert.ok(known('camera:lock') && known('body:step'));
  const main = readFileSync(new URL('../proto/src/main.js', import.meta.url), 'utf8');
  assert.ok((main.match(/bus\.emit\('camera:lock'/g) || []).length >= 3, 'Q / middle, Tab, and a lock that ends on its own all tell the bus');
  // a lock that ends by itself (the foe falls, out of range) is heard letting go, once
  assert.match(main, /if \(heardLock && !rig\.locked\) \{\s*heardLock = null;\s*bus\.emit\('camera:lock', \{ target: null \}\);/);
});

// ---------------------------------------------------------------- the Settings screen

test('settings: a Camera section; the controls list mouse look, Q or the middle button, Tab, the wheel, O and M', () => {
  assert.ok(SECTIONS.some(([id]) => id === 'camera'));
  const rows = keyMap();
  const text = rows.map((r) => r.join(' ')).join('\n');
  assert.match(text, /^Mouse look around/m);
  assert.match(text, /^Q or middle click lock the view on a foe/m);
  assert.match(text, /^Tab the next foe/m);
  assert.match(text, /^Mouse wheel zoom$/m);
  assert.match(text, /^O settings$/m);
  assert.match(text, /^M sound on or off$/m);
  assert.ok(!/ledger/i.test(text), 'no word of the Ledger before it wakes');
  // the pause card's key lines (the how-to) name O and M, and never the Ledger
  const how = HOWTO.map((l) => l.html || l).join('\n');
  assert.match(how, /<b>O<\/b> settings/);
  assert.match(how, /<b>M<\/b> sound on or off/);
  assert.ok(!/ledger/i.test(how));
});

test('settings: the Camera section sets the rig\'s sensitivity and invert-Y through its own API', async () => {
  const { createSettings } = await import(P('ui/settings.js'));
  const { createAudioEngine } = await import(P('audio/engine.js'));
  // the smallest DOM the section needs: elements found by selector, inputs that fire listeners
  const els = {};
  const mk = (sel, props) => {
    const ls = {};
    const el = { ...props, textContent: '', addEventListener: (k, f) => (ls[k] = f), fire: (k) => ls[k]?.() };
    els[sel] = el;
    return el;
  };
  const body = {
    nodeType: 1,
    innerHTML: '',
    dataset: {},
    querySelectorAll: (s) => (s === '.tw-set-tab' ? [] : []),
    querySelector: (s) => {
      if (s === '.tw-set-body') return sec;
      return null;
    },
  };
  const sec = {
    dataset: {},
    set innerHTML(h) {
      this._h = h;
      mk('[data-cam="sensitivity"] input', { value: '100' });
      mk('[data-cam="sensitivity"] .tw-set-val', {});
      mk('[data-cam="invertY"] input', { checked: false });
    },
    get innerHTML() {
      return this._h;
    },
    querySelector: (s) => els[s] || null,
  };
  const calls = [];
  const rig = {
    s: { sensitivity: 1, invertY: false },
    settings() {
      return { ...this.s };
    },
    setSensitivity(v) {
      calls.push(['sens', v]);
      return (this.s.sensitivity = Math.max(0.2, Math.min(3, v)));
    },
    setInvertY(on) {
      calls.push(['inv', on]);
      return (this.s.invertY = !!on);
    },
  };
  const hud = {
    panel(o) {
      const h = { id: o.id, body, closed: false };
      o.render(body, h);
      this.h = h;
      return h;
    },
    isOpen: (id) => id === 'settings',
    closePanel: () => true,
  };
  const s = createSettings({ hud, rig, input: { look: { wanted: true } } }, createAudioEngine({}));
  s.open('camera');
  assert.match(sec.innerHTML, /Mouse speed/);
  assert.match(sec.innerHTML, /Invert up and down/);
  assert.match(sec.innerHTML, /Esc gives it back/);
  const sens = els['[data-cam="sensitivity"] input'];
  sens.value = '150';
  sens.fire('input');
  assert.deepEqual(calls.at(-1), ['sens', 1.5]);
  assert.equal(els['[data-cam="sensitivity"] .tw-set-val'].textContent, '150');
  const inv = els['[data-cam="invertY"] input'];
  inv.checked = true;
  inv.fire('change');
  assert.deepEqual(calls.at(-1), ['inv', true]);
  assert.equal(rig.settings().invertY, true);
});

test('feet: a real 3D body running puts its feet down in turn, at its clip\'s rate (no stride guess)', async () => {
  const { createLibrary } = await import(P('render/actors3d/library.js'));
  const X = await import(P('render/actors3d/index.js'));
  const buffers = {};
  for (const k of ['knight', 'barbarian', 'mage', 'rogue', 'rogue_hooded', 'anims', 'cur']) buffers[k] = new Uint8Array(readFileSync(A(`${k}.glb`)));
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
    const { LOOKS } = await import(P('entities/looks.js'));
    for (const [look, speed] of [
      [LOOKS.player, 3.6],
      [LOOKS.player, 5.2],
      [FOES.GOBLIN_LOOK, 3.0],
      [FOES.CUR_LOOK, 4.0],
    ]) {
      const a = X.make(look);
      const feet = [];
      a.onStep = (f) => feet.push(f);
      const e = { kind: look === LOOKS.player ? 'player' : 'foe', alive: true, busy: null, vel: { x: 0, z: speed }, animT: 0, fx: {} };
      const T = 3;
      for (let t = 0; t < T; t += 1 / 60) a.update({ x: 0, y: 0, z: t * speed, facing: 0, fx: e.fx, entity: e, time: t, dt: 1 / 60 });
      const label = `${look.id} at ${speed} m/s`;
      assert.ok(feet.length >= 4, `${label}: ${feet.length} footfalls`);
      // in turn: left, right, left…
      for (let i = 1; i < feet.length; i++) assert.notEqual(feet[i], feet[i - 1], `${label}: feet in turn`);
      if (!a.quadruped) {
        // as many as the clip's loops put down (two a loop), give or take the first
        const L = a.lastLayers.find((l) => C.PLANTS[l.clip]);
        const meta = C.clipMeta(L.clip);
        const rate = C.gaitRate(L.clip, speed, a._gaitScale);
        const want = (T * rate * 2) / meta.duration;
        assert.ok(Math.abs(feet.length - want) <= 2.5, `${label}: ${feet.length} footfalls, the clip puts down ${want.toFixed(1)}`);
      }
      a.dispose();
    }
  } finally {
    X._setLibrary(null);
  }
});

test('ledger: the hunter swinging beside you does not keep a fight from its lull (a foe\'s blow near you does)', async () => {
  const { chapterGame } = await import('./proto_chapter_sim.mjs');
  const S = await chapterGame({ seed: 3 });
  try {
    const g = S.game;
    const p = g.player;
    const ally = { id: 'ally-t', kind: 'person', team: p.team, alive: true, pos: { x: p.pos.x + 1.2, z: p.pos.z } };
    const foe = { id: 'foe-t', kind: 'foe', team: 'wild', alive: true, pos: { x: p.pos.x - 2, z: p.pos.z + 1 } };
    const wait = (s) => {
      for (let i = 0; i < Math.round(s * 60); i++) S.step();
    };
    wait(1.5);
    assert.equal(g.ledger.test.lull(), true, 'a quiet edge is a lull');
    // the hunter winds up every half second, beside you, at a foe
    for (let i = 0; i < 4; i++) {
      g.bus.emit('combat:windup', { attacker: ally, kind: 'slash', at: g.time, hitAt: g.time + 0.4 });
      wait(0.5);
    }
    assert.equal(g.ledger.test.lull(), true, 'her blows are no threat to you: still a lull');
    // a foe winds up near you: no lull for a moment
    g.bus.emit('combat:windup', { attacker: foe, kind: 'stab', at: g.time, hitAt: g.time + 0.4 });
    wait(0.3);
    assert.equal(g.ledger.test.lull(), false, 'a foe\'s blow near you: no lull');
    wait(1.0);
    assert.equal(g.ledger.test.lull(), true, 'and the lull comes back');
  } finally {
    S.dispose();
  }
});
