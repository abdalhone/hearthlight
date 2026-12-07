// Thornwood Edge, WORLD (proto/DESIGN.md §6): the map and its walkable region, collisions and
// sight, the ground's height, the seeded forest, the world system's install and dispose in Node,
// the camera's feel within its limits (cut-ins and establishing shots too), the cut-ins fired
// from facts on the bus (slow motion cooperative with others), the place-name event, the small
// props, and the how-to key map. The browser half is scripts/proto_world_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { modelNamePattern } = await import('./proto_model_words.mjs');
const P = (rel) => new URL(`../proto/src/${rel}`, import.meta.url).href;

const THREE = await import('three');
const L = await import(P('world/layout.js'));
const G = await import(P('world/ground.js'));
const W = await import(P('world/index.js'));
const CIN = await import(P('world/cinema.js'));
const OV = await import(P('world/overlay.js'));
const TERRAIN = await import(P('world/terrain.js'));
const PAL = await import(P('world/palette.js'));
const CAM = await import(P('render/camera.js'));
const { createEvents } = await import(P('core/events.js'));
const { createEntities } = await import(P('core/entities.js'));
const { globalTint } = await import(P('render/billboard.js'));

const R = 0.35; // a person's radius
const spawnList = () => Object.entries(L.SPAWNS).flatMap(([k, v]) => (Array.isArray(v) ? v.map((p, i) => [`${k}[${i}]`, p]) : [[k, v]]));

// ---------------------------------------------------------------- the map

test('layout: every named place stands on walkable ground, clear of solids, in the right area', () => {
  const solids = G.createSolids();
  const want = { player: 'edge', peddler: 'edge', hunter: 'edge', bandit: 'edge', person: 'edge', foe: 'path', gate: 'path', goblin: 'clearing', goblinReturn: 'clearing', fire: 'clearing', den: 'clearing' };
  for (const [name, p] of spawnList()) {
    assert.ok(L.walkable(p.x, p.z, R - 0.01), `${name} walkable`);
    if (name === 'fire' || name === 'den') continue; // places of things, not of people
    const e = { pos: { x: p.x, z: p.z }, radius: R };
    solids.collide(e);
    assert.ok(Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 1e-6, `${name} is not inside a solid`);
    const base = name.replace(/\[\d+\]$/, '');
    if (want[base]) assert.equal(L.areaAt(p), want[base], `${name} area`);
  }
  for (const k of ['rats', 'chest', 'flee']) for (const p of L.SPAWNS[k]) assert.equal(L.areaAt(p), 'clearing', k);
  for (const [k, a] of Object.entries(L.AREAS)) {
    assert.equal(L.areaAt(a), k, `the ${k} centre is the ${k}`);
    assert.ok(a.name && a.r > 0);
  }
  // DESIGN §6: the village edge around (0, 0), the path north, the clearing near (0, 40)
  assert.ok(Math.hypot(L.AREAS.edge.x, L.AREAS.edge.z) < 3);
  assert.ok(Math.hypot(L.AREAS.clearing.x, L.AREAS.clearing.z - 40) < 1);
});

test('layout: every named place can be reached on foot from the start (a flood fill)', () => {
  const solids = G.createSolids();
  const S = 0.5;
  const { minX, maxX, minZ, maxZ } = L.BOUNDS;
  const nx = Math.round((maxX - minX) / S) + 1;
  const nz = Math.round((maxZ - minZ) / S) + 1;
  const free = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = minX + i * S;
      const z = minZ + j * S;
      if (!L.walkable(x, z, R)) continue;
      const e = { pos: { x, z }, radius: R };
      solids.collide(e);
      free[j * nx + i] = Math.hypot(e.pos.x - x, e.pos.z - z) < 0.02 ? 1 : 0;
    }
  const cell = (p) => [Math.round((p.x - minX) / S), Math.round((p.z - minZ) / S)];
  const seen = new Uint8Array(nx * nz);
  const [si, sj] = cell(L.SPAWNS.player);
  const q = [[si, sj]];
  seen[sj * nx + si] = 1;
  while (q.length) {
    const [i, j] = q.pop();
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = i + di;
      const b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const k = b * nx + a;
      if (!free[k] || seen[k]) continue;
      seen[k] = 1;
      q.push([a, b]);
    }
  }
  for (const [name, p] of spawnList()) {
    if (name === 'fire' || name === 'den') continue;
    const [i, j] = cell(p);
    let ok = false;
    for (let dj = -1; dj <= 1 && !ok; dj++) for (let di = -1; di <= 1 && !ok; di++) ok = !!seen[(j + dj) * nx + (i + di)];
    assert.ok(ok, `${name} reachable`);
  }
});

test('layout: the dirt path is open from the village to the clearing; the fence opens only at the gate', () => {
  const solids = G.createSolids();
  for (let z = -9; z <= 34; z += 0.5) {
    const x = L.pathX(z);
    assert.ok(L.walkable(x, z, R), `path walkable at z ${z}`);
    const e = { pos: { x, z }, radius: 0.6 };
    solids.collide(e);
    assert.ok(Math.hypot(e.pos.x - x, e.pos.z - z) < 1e-6, `nothing solid on the path at z ${z}`);
  }
  // walking north: through the gate, but not through the fence beside it
  const walk = (x) => {
    const e = { pos: { x, z: 6 }, radius: R };
    for (let i = 0; i < 200; i++) {
      e.pos.z += 0.05;
      solids.collide(e);
    }
    return e.pos.z;
  };
  assert.ok(walk(1) > 12, 'through the gate');
  assert.ok(walk(8) < L.FENCE_Z, 'the fence holds');
  assert.ok(walk(-9) < L.FENCE_Z, 'the fence holds on the other side');
});

test('collide: out of cottages, round the well, back onto walkable ground', () => {
  const solids = G.createSolids();
  const c = L.cottageBox(L.COTTAGES[0]);
  const e = { pos: { x: c.x, z: c.z }, radius: R };
  solids.collide(e);
  assert.ok(Math.abs(e.pos.x - c.x) >= c.hw + R - 1e-6 || Math.abs(e.pos.z - c.z) >= c.hd + R - 1e-6, 'out of the cottage');
  const w = { pos: { x: L.WELL.x + 0.2, z: L.WELL.z }, radius: R };
  solids.collide(w);
  assert.ok(Math.hypot(w.pos.x - L.WELL.x, w.pos.z - L.WELL.z) >= L.WELL.r + R - 1e-6, 'round the well');
  for (const [x, z] of [
    [40, 20],
    [-25, 30],
    [0, 80],
    [16.9, 40],
    [-14, 20],
    [0, -30],
  ]) {
    const o = { pos: { x, z }, radius: R };
    solids.collide(o);
    assert.ok(L.walkable(o.pos.x, o.pos.z, R - 1e-3), `(${x}, ${z}) brought back: ${o.pos.x.toFixed(2)}, ${o.pos.z.toFixed(2)}`);
  }
});

test('sight: blocked by a cottage, the thorn tree and the trunks at the wood edge; never by the fence', () => {
  const sc = L.scatter();
  const solids = G.createSolids(L.trunkCircles(sc.trees));
  const c = L.cottageBox(L.COTTAGES[0]);
  assert.equal(solids.lineOfSight({ x: c.x + c.hw + 3, z: c.z }, { x: c.x - c.hw - 3, z: c.z }), false, 'a cottage');
  const t = L.THORN_TREE;
  assert.equal(solids.lineOfSight({ x: t.x - 3, z: t.z }, { x: t.x + 3, z: t.z }), false, 'the thorn tree');
  assert.equal(solids.lineOfSight({ x: 1, z: -6 }, { x: 1, z: 8 }), true, 'down the square');
  assert.equal(solids.lineOfSight({ x: 8, z: 7 }, { x: 8, z: 12 }), true, 'over the fence');
  assert.equal(solids.lineOfSight({ x: 0, z: 40 }, { x: 5, z: 44 }), true, 'across the clearing');
});

test('ground: flat wherever one walks, the same heights as the mesh, hills beyond', () => {
  for (let i = 0; i < 600; i++) {
    const x = L.BOUNDS.minX + ((i * 7.31) % (L.BOUNDS.maxX - L.BOUNDS.minX));
    const z = L.BOUNDS.minZ + ((i * 3.17) % (L.BOUNDS.maxZ - L.BOUNDS.minZ));
    if (L.walkable(x, z)) assert.equal(G.heightAt(x, z), 0, `flat at ${x}, ${z}`);
  }
  const { X0, Z0, CELL, NX, NZ } = G.GRID;
  for (let k = 0; k < 400; k++) {
    const i = (k * 37) % (NX + 1);
    const j = (k * 53) % (NZ + 1);
    assert.ok(Math.abs(G.heightAt(X0 + i * CELL, Z0 + j * CELL) - G.vertexHeight(i, j)) < 1e-5, 'vertex heights match');
  }
  // the terrain mesh's vertices are those heights
  const ground = TERRAIN.buildGround();
  const pos = ground.geometry.attributes.position.array;
  for (let v = 0; v < pos.length; v += 3 * 997) assert.ok(Math.abs(pos[v + 1] - G.heightAt(pos[v], pos[v + 2])) < 1e-4, 'mesh = heightAt');
  assert.ok(G.heightAt(-40, 60) > 1.5 && G.heightAt(40, 20) > 1.5, 'hills beyond the wood');
  ground.geometry.dispose();
  ground.material.dispose();
});

test('the forest: seeded, outside the walkable region, never where the camera stands in the village', () => {
  const a = L.scatter();
  const b = L.scatter();
  assert.deepEqual(a.trees.slice(0, 20), b.trees.slice(0, 20), 'the same forest every run');
  assert.ok(a.trees.length > 400, `trees ${a.trees.length}`);
  assert.ok(a.bushes.length > 120 && a.rocks.length > 60 && a.grass.length > 1000);
  for (const t of a.trees) {
    assert.ok(L.outsideBy(t.x, t.z) >= 1.6 - 1e-9, 'trees stand off the walkable ground');
    assert.ok(!(t.z < -4 && Math.abs(t.x) < 15), 'no tree where the village camera stands');
  }
  for (const k of ['oak', 'pine', 'thorn']) assert.ok(a.trees.some((t) => t.k === k), k);
  const low = L.scatter(L.LAYOUT_SEED, { quality: 'low' });
  assert.ok(low.trees.length < a.trees.length && low.grass.length < a.grass.length, 'fewer on low quality');
});

// ---------------------------------------------------------------- the world system

function fakeGame({ skipIntro = true, rig = true, session = 1 } = {}) {
  const bus = createEvents();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 400);
  const panels = new Set();
  const reasons = new Set();
  const game = {
    options: { skipIntro, quality: 'auto' },
    session,
    bus,
    three: { THREE, scene, camera },
    loop: {
      time: 0,
      timeScale: 1,
      get paused() {
        return reasons.size > 0;
      },
      get pauseReasons() {
        return [...reasons];
      },
    },
    hud: { isOpen: (id) => panels.has(id), _panels: panels },
    _reasons: reasons,
    cutins: [],
  };
  if (rig) {
    game.rig = CAM.createCameraRig(camera);
    game.cutin = (o) => {
      game.cutins.push(o);
      return game.rig.cutin(o);
    };
  }
  return game;
}

test('world: installs in Node with the whole API, few draw calls, and leaves nothing behind', () => {
  const game = fakeGame();
  const before = game.three.scene.children.length;
  const w = W.install(game);
  for (const k of ['root', 'groundAt', 'collide', 'lineOfSight', 'bounds', 'spawns', 'areas', 'areaAt', 'update', 'render', 'dispose', 'walkable', 'nearestWalkable', 'shot', 'addProp', 'debug']) assert.ok(k in w, k);
  let draws = 0;
  let tris = 0;
  let instanced = 0;
  w.root.traverse((o) => {
    if (!(o.isMesh || o.isPoints)) return;
    draws++;
    if (o.isInstancedMesh) instanced += o.count;
    const g = o.geometry;
    const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (!o.isPoints) tris += o.isInstancedMesh ? n * o.count : n;
  });
  assert.ok(draws <= 30, `draw objects ${draws}`);
  assert.ok(tris < 260000, `triangles ${tris}`);
  assert.ok(instanced > 3000, `instances ${instanced}`);
  const d = w.debug();
  assert.ok(d.flora.oaks > 100 && d.flora.pines > 100 && d.flora.thorns > 20);
  assert.ok(game.three.scene.fog && game.three.scene.background, 'fog and a background');
  assert.equal(w.groundAt(0, 0), 0);
  w.render(1, 1 / 60);
  w.dispose();
  assert.equal(game.three.scene.children.length, before, 'the scene is empty again');
  assert.equal(game.three.scene.fog, null);
  assert.equal('#' + globalTint.getHexString(), '#ffffff', 'the sprites lose the dusk tint');
});

test('world: walking north crosses the places in order, each once (world:area), and the mood follows', () => {
  const game = fakeGame();
  const w = W.install(game);
  game.entities = createEntities({ bus: game.bus, world: w });
  game.player = game.entities.add({ id: 'player', kind: 'player', pos: { ...L.SPAWNS.player } });
  const seen = [];
  game.bus.on('world:area', (e) => seen.push(e.area));
  for (let z = L.SPAWNS.player.z; z <= 42; z += 0.25) {
    game.player.pos.x = L.pathX(z);
    game.player.prev.x = game.player.pos.x;
    game.player.pos.z = game.player.prev.z = z;
    w.update(1 / 60, 0);
  }
  assert.deepEqual(seen, ['edge', 'path', 'clearing']);
  assert.equal(w.area, 'clearing', 'world.area is live');
  for (const z of [-6, 9, 20, 30, 40]) {
    const wt = W.placeWeights({ z });
    assert.ok(Math.abs(wt.edge + wt.path + wt.clearing - 1) < 1e-9);
  }
  w.dispose();
});

test('world: the flat characters catch the warm light they stand in, and only there', () => {
  const game = fakeGame();
  const w = W.install(game);
  const lamp = L.LANTERNS.find((l) => l.kind === 'post');
  const at = w.lightAt(lamp.x, lamp.z);
  assert.ok(at.r > 1.3 && at.r > at.g && at.g > at.b && at.b >= 1, `warm under a lantern ${JSON.stringify(at)}`);
  assert.ok(at.r <= 1 + W.WARM.max + 1e-9, 'capped');
  const fire = w.lightAt(L.FIRE.x + 1.5, L.FIRE.z);
  assert.ok(fire.r > 1.3, 'warm by the fire');
  for (const p of [{ x: 0, z: 20 }, { x: 4, z: 38 }, { x: -12, z: -8 }]) {
    const d = w.lightAt(p.x, p.z);
    assert.deepEqual([d.r, d.g, d.b], [1, 1, 1], `no light in the dark at ${p.x},${p.z}`);
  }
  // many lamps together stay under the cap
  const probe = W.lightProbe(Array.from({ length: 6 }, () => ({ x: 0, z: 0, pool: 3, kind: 'post' })));
  const c = probe(0, 0, new THREE.Color());
  assert.ok(c.r <= 1 + W.WARM.max + 1e-9 && c.r >= c.g);
  w.dispose();
});

test('world: small props for others (a chest that opens, the sealed note, a bag) come and go cleanly', () => {
  const game = fakeGame();
  const w = W.install(game);
  const chest = w.addProp('chest', L.SPAWNS.chest[0]);
  const note = w.addProp('note', { x: 1, z: 40 });
  const bag = w.addProp('bag', { x: 2, z: 41 });
  assert.equal(w.placed().length, 3);
  chest.open();
  for (let i = 0; i < 60; i++) w.render(1, 1 / 30);
  assert.ok(chest._lid.rotation.x < -1.5, 'the lid swung open');
  note.remove();
  bag.remove();
  assert.equal(w.placed().length, 1);
  w.dispose();
  assert.equal(w.placed().length, 0);
});

// ---------------------------------------------------------------- the camera's feel

test('camera feel: the numbers, every cut-in preset and both establishing shots stay within the limits', () => {
  const C = CAM.CAMERA;
  assert.ok(C.pitch >= CAM.PITCH_MIN && C.pitch <= CAM.PITCH_MAX);
  assert.ok(C.distance >= CAM.ZOOM_MIN && C.distance <= CAM.ZOOM_MAX);
  assert.ok(CAM.DIST_MIN >= 1 && CAM.ZOOM_MIN >= CAM.DIST_MIN); // the 3D round: a closer action camera
  for (const [k, s] of Object.entries(CIN.SHOTS)) {
    assert.ok(s.pitch >= CAM.PITCH_MIN && s.pitch <= CAM.PITCH_MAX, `${k} pitch`);
    assert.ok(Math.abs(s.yawOffset) <= CAM.SWING_MAX, `${k} yaw`);
    assert.ok(s.distance >= CAM.DIST_MIN && s.distance <= CAM.DIST_MAX, `${k} distance`);
    assert.ok(s.duration > 0.3 && s.duration < 3.5, `${k} is short`);
  }
  for (const pl of Object.values(PAL.PLACES)) {
    assert.ok(pl.cam.pitch >= CAM.PITCH_MIN && pl.cam.pitch <= CAM.PITCH_MAX);
    assert.ok(Math.abs(pl.cam.yaw - C.baseYaw) <= 0.1, 'per-place yaw stays near the base (WASD keeps its sense)');
  }
  for (let t = 0; t <= 180; t += 0.5) {
    for (const p of [CIN.introPose(t, C.baseYaw), CIN.endPose(t, { pos: { x: 3, y: 0, z: 2 } }, C.baseYaw)]) {
      const q = CAM.clampPose({ ...p }, C.baseYaw);
      assert.ok(Math.abs(q.yaw - p.yaw) < 1e-9 && Math.abs(q.pitch - p.pitch) < 1e-9 && Math.abs(q.distance - p.distance) < 1e-9, `shot at ${t}s within limits`);
    }
  }
});

test('cut-ins: the camera takes the side from which neither flat character (nor the note) hides the other', () => {
  const base = CAM.CAMERA.baseYaw;
  const spread = (o, who, sub) => Math.abs(Math.sin(base + o - Math.atan2(sub.x - who.x, sub.z - who.z)));
  const who = { x: 0, z: 0 };
  // a subject straight ahead along the base view, a little to either side, behind, or beside
  for (const sub of [{ x: Math.sin(base) * 8, z: Math.cos(base) * 8 }, { x: 2, z: 8 }, { x: -2, z: 8 }, { x: 0.5, z: -6 }, { x: 6, z: 0.5 }]) {
    for (const mag of [0.24, 0.38]) {
      const o = CIN.sideOffset(base, who, sub, mag);
      assert.equal(Math.abs(o), mag, 'keeps the preset size');
      assert.ok(spread(o, who, sub) >= spread(-o, who, sub) - 1e-9, 'the better side');
      assert.ok(Math.abs(o) <= CAM.SWING_MAX);
    }
  }
  // straight ahead: either side gives the same spread, so the preset's sign stands
  const ahead = { x: Math.sin(base) * 8, z: Math.cos(base) * 8 };
  assert.equal(CIN.sideOffset(base, who, ahead, 0.36), 0.36);
  assert.equal(CIN.sideOffset(base, who, ahead, -0.36), -0.36);
  // the subject on the player (a Ledger stage-up): the preset as it is
  assert.equal(CIN.sideOffset(base, who, { x: 0.1, z: 0.1 }, -0.14), -0.14);
  assert.equal(CIN.sideOffset(base, null, ahead, 0.2), 0.2);
});

test('cut-ins: a moment framed twice keeps the better framing, whoever asked first', async () => {
  const rig = CAM.createCameraRig(new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 400));
  const a = rig.cutin({ target: { x: 0, z: 5 }, duration: 2, priority: 2, kind: 'a' });
  const b = await rig.cutin({ target: { x: 0, z: 5 }, duration: 2 }); // priority 1: ignored
  assert.equal(b, false);
  assert.equal(rig.cut.kind, 'a');
  const c = rig.cutin({ target: { x: 0, z: 5 }, duration: 2, priority: 2, kind: 'c' }); // equal: replaces
  assert.equal(await a, false);
  assert.equal(rig.cut.kind, 'c');
  rig.endCut();
  assert.equal(await c, true);
  // WORLD's threat over another module's plain cut-in on the same goblin (FIGHT's, say), in
  // either order: WORLD's framing stands
  for (const fightFirst of [true, false]) {
    const game = fakeGame();
    const w = W.install(game);
    game.player = { id: 'player', kind: 'player', pos: { x: 0, y: 0, z: 33 } };
    game.rig.follow(game.player);
    const gob = { id: 'gob', kind: 'foe', name: 'Thornwood Goblin', tags: new Set(['learner']), pos: { x: 1.5, y: 0, z: 41 }, alive: true };
    const fight = () => game.cutin({ target: gob, duration: 1.5, distance: 6.2, letterbox: true });
    if (fightFirst) fight();
    game.bus.emit('foe:seen', { foe: gob, first: true });
    if (!fightFirst) fight();
    assert.equal(game.rig.cut?.kind, 'threat', `fight first: ${fightFirst}`);
    w.dispose();
  }
});

test('camera rig: a cut-in frames both, pulling back when they stand apart; a shot blends in within the limits', async () => {
  const near = CAM.cutFraming({ x: 0, z: 3 }, { x: 0, z: 0 }, { focus: 0.5, distance: 6 });
  const far = CAM.cutFraming({ x: 0, z: 15 }, { x: 0, z: 0 }, { focus: 0.5, distance: 6 });
  assert.ok(far.distance > near.distance + 5, 'pulls back');
  assert.ok(Math.abs(near.z - 1.5) < 1e-9);
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 400);
  const rig = CAM.createCameraRig(cam);
  rig.follow({ pos: { x: 0, y: 0, z: 0 } });
  rig.snap();
  rig.setShot({ target: { x: 0, y: 2, z: 5 }, yaw: rig.baseYaw + 2, pitch: 0.05, distance: 40, weight: 1 });
  rig.apply(1);
  assert.ok(Math.abs(rig.yaw - rig.baseYaw) <= CAM.SWING_MAX + 1e-9, 'drawn yaw clamped');
  assert.ok(rig.pitch >= CAM.PITCH_MIN - 1e-9 && rig.distance <= CAM.DIST_MAX + 1e-9, 'drawn pitch and distance clamped');
  // the billboards and WASD read the drawn pose while a shot is on, the follow pose after
  rig.setShot({ target: { x: 0, y: 2, z: 5 }, yaw: rig.baseYaw + 0.3, pitch: 0.32, distance: 12, weight: 1 });
  rig.apply(1);
  assert.ok(Math.abs(rig.yaw - (rig.baseYaw + 0.3)) < 1e-9);
  rig.setShot(null);
  rig.apply(1);
  assert.ok(Math.abs(rig.yaw - rig.baseYaw) < 1e-9);
  // the wheel stays in its own range
  for (let i = 0; i < 30; i++) rig.zoom(-1);
  for (let i = 0; i < 200; i++) rig.update(1 / 60, {});
  assert.ok(rig.distance >= CAM.ZOOM_MIN - 1e-6, `zoom in stops at ${CAM.ZOOM_MIN}`);
});

// ---------------------------------------------------------------- the cut-ins

function cinemaGame() {
  const game = fakeGame();
  const w = W.install(game);
  game.world = w;
  game.entities = createEntities({ bus: game.bus, world: w });
  game.player = game.entities.add({ id: 'player', kind: 'player', pos: { x: 0, z: 33 } });
  game.rig.follow(game.player);
  game.rig.snap();
  const steps = (n, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) {
      game.loop.time += dt * game.loop.timeScale;
      game.rig.update(dt * game.loop.timeScale, {});
      w.render(1, dt);
    }
  };
  return { game, w, steps };
}

test('cut-ins: a learning foe first seen gets the threat shot once; a warm-up kind gets a short one once', async () => {
  const { game, w, steps } = cinemaGame();
  const gob = game.entities.add({ kind: 'foe', name: 'Thornwood Goblin', pos: { x: 1, z: 42 } });
  game.bus.emit('foe:seen', { foe: gob, first: true });
  assert.equal(game.cutins.at(-1)?.kind, 'threat');
  assert.ok(game.rig.cutting);
  steps(150);
  assert.ok(!game.rig.cutting, 'it ends');
  game.bus.emit('foe:seen', { foe: gob, first: true });
  assert.equal(game.cutins.length, 1, 'never twice for the same foe');
  const rat = game.entities.add({ kind: 'foe', name: 'Bramble Rat', look: { id: 'tw-rat' }, pos: { x: -2, z: 30 } });
  const rat2 = game.entities.add({ kind: 'foe', name: 'Bramble Rat', look: { id: 'tw-rat' }, pos: { x: 2, z: 30 } });
  steps(80);
  game.bus.emit('foe:seen', { foe: rat, first: true });
  game.bus.emit('foe:seen', { foe: rat2, first: true });
  assert.deepEqual(
    game.cutins.map((c) => c.kind),
    ['threat', 'threatSmall'],
  );
  steps(100);
  w.dispose();
});

test('cut-ins: the finishing hit stops time, slows it, and gives it back; only the player\'s last blow counts', async () => {
  const { game, w, steps } = cinemaGame();
  const a = game.entities.add({ kind: 'foe', name: 'Bramble Rat', pos: { x: 1, z: 35 } });
  const b = game.entities.add({ kind: 'foe', name: 'Bramble Rat', pos: { x: 2, z: 36 } });
  game.bus.emit('combat:down', { entity: a, by: b });
  assert.equal(game.cutins.length, 0, 'not by someone else');
  a.alive = false;
  game.bus.emit('combat:down', { entity: a, by: game.player });
  assert.equal(game.cutins.length, 0, 'not while another foe stands near');
  b.alive = false;
  game.bus.emit('combat:down', { entity: b, by: game.player });
  assert.equal(game.cutins.at(-1)?.kind, 'finish');
  w.render(1, 0.05);
  assert.ok(game.loop.timeScale < 0.1, `hit-stop ${game.loop.timeScale}`);
  w.render(1, 0.1);
  w.render(1, 0.1);
  assert.ok(game.loop.timeScale > 0.1 && game.loop.timeScale < 0.6, `slow motion ${game.loop.timeScale}`);
  for (let i = 0; i < 120; i++) steps(1, 1 / 60);
  assert.equal(game.loop.timeScale, 1, 'full speed again');
  // a beaten goblin struck down for good (FIGHT's combat:finish) gets its own finishing shot
  game.rig.endCut();
  for (let i = 0; i < 120; i++) steps(1, 1 / 60);
  const gob = game.entities.add({ kind: 'foe', name: 'Thornwood Goblin', pos: { x: 0.5, z: 34 } });
  const n = game.cutins.length;
  game.bus.emit('combat:finish', { entity: gob, by: game.player, witnesses: [], at: game.loop.time });
  assert.equal(game.cutins.length, n + 1);
  assert.equal(game.cutins.at(-1)?.kind, 'finish');
  for (let i = 0; i < 200; i++) steps(1, 1 / 60);
  assert.equal(game.loop.timeScale, 1);
  w.dispose();
});

test('cut-ins: slow motion never overrides or undoes someone else\'s time scale; none under a pausing panel', async () => {
  const { game, w, steps } = cinemaGame();
  const gob = game.entities.add({ kind: 'foe', name: 'Thornwood Goblin', pos: { x: 1, z: 35 } });
  game._reasons.add('panel:levelup');
  game.bus.emit('foe:seen', { foe: gob, first: true });
  assert.equal(game.cutins.length, 0, 'no cut-in while a pausing panel is open');
  game._reasons.clear();
  game.loop.timeScale = 0.5; // FIGHT's own hit-stop, say
  gob.alive = false;
  game.bus.emit('combat:down', { entity: gob, by: game.player });
  w.render(1, 0.05);
  assert.equal(game.loop.timeScale, 0.5, 'left alone');
  for (let i = 0; i < 100; i++) w.render(1, 0.05);
  assert.equal(game.loop.timeScale, 0.5, 'not reset to 1 either');
  game.loop.timeScale = 1;
  steps(200);
  w.dispose();
});

test('cut-ins: the hook frames the sealed note when it lies near; the intro and the end are establishing shots', async () => {
  const { game, w, steps } = cinemaGame();
  w.addProp('note', { x: 1.5, z: 36 });
  game.bus.emit('story:beat', { beat: 'hook', from: 'clearing' });
  const c = game.cutins.at(-1);
  assert.equal(c?.kind, 'hook');
  assert.ok(Math.abs(c.target.pos.x - 1.5) < 1e-6 && Math.abs(c.target.pos.z - 36) < 1e-6, 'the note is the subject');
  steps(200);
  game.bus.emit('chapter:end', { chapter: 1, ending: 'x' });
  for (let i = 0; i < 120; i++) w.render(1, 1 / 20);
  assert.ok(w.cinema.state.ending > 0.9, 'the end shot is in');
  assert.ok(Math.abs(game.rig.yaw - game.rig.baseYaw) <= CAM.SWING_MAX + 1e-9);
  w.dispose();
  // a fresh page with the title up: the intro shot holds until the chapter starts
  const g2 = fakeGame({ skipIntro: false });
  g2.hud._panels.add('title');
  const w2 = W.install(g2);
  g2.rig.follow({ pos: { x: 0, y: 0, z: -6 } });
  g2.rig.snap();
  for (let i = 0; i < 30; i++) w2.render(1, 1 / 30);
  assert.equal(w2.cinema.state.intro, 1);
  g2.hud._panels.delete('title');
  g2.bus.emit('chapter:start', { chapter: 1 });
  for (let i = 0; i < 90; i++) w2.render(1, 1 / 30);
  assert.equal(w2.cinema.state.intro, 0, 'glided down into the game');
  // a story that never says chapter:start still lets the camera go once play runs
  const g3 = fakeGame({ skipIntro: false });
  const w3 = W.install(g3);
  for (let i = 0; i < 120; i++) w3.render(1, 1 / 30);
  assert.equal(w3.cinema.state.intro, 0, 'no card, no pause: the intro lets go');
  w2.dispose();
  w3.dispose();
});

// ---------------------------------------------------------------- words and rules

test('how-to: the key map covers the controls, and never names the Ledger before it wakes', () => {
  const keys = OV.KEYMAP.flatMap((r) => r.keys);
  for (const k of ['W', 'A', 'S', 'D', 'Space', 'Shift', 'E', 'Enter', 'Esc', 'I', 'C', 'Left click', 'Right click']) assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes('L'), 'no L key');
  const html = OV.keymapHtml();
  assert.ok(!/ledger/i.test(html), 'no Ledger');
  assert.ok(/tw-world-keymap/.test(html) && /<kbd/.test(html));
  // inert without a document
  const ov = OV.createOverlay({ hud: {} });
  ov.area('The Forest Path');
  ov.dispose();
});

test('world code: no Math.random (the place is seeded), no model names, no series wording', () => {
  const dir = path.join(ROOT, 'proto/src/world');
  for (const f of readdirSync(dir)) {
    const src = readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/Math\.random\(/.test(src), `${f}: Math.random`);
    assert.ok(!modelNamePattern().test(src), `${f}: model name`);
    assert.ok(!/DANGER DETECTED|HIDDEN SYSTEM EVENT|Follow for Episode/.test(src), `${f}: series wording`);
  }
  const css = readFileSync(path.join(ROOT, 'proto/styles/world.css'), 'utf8');
  assert.ok(!/(^|\})\s*\.(?!tw-)[a-z]/m.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'world.css rules are tw- scoped');
});
