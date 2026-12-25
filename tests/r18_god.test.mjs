// The god game, step 1 (DESIGN §43): the new start without the stranger's body, the god's
// eye (its controls and limits), time and its pace, giving and taking power within the pool,
// never to a child, the share scaling the power, an empowered person using it in a fight,
// reactions (offline and with a stand-in Claude), and saves of gifts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, step as simStep } from '../scripts/stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { spawnCreature } from '../src/entities/monsters.js';
import { compileWeave } from '../src/magic/compile.js';
import { God, SPEEDS, isPerson } from '../src/god/god.js';
import { POWERS, POWER_IDS, SHARES, POOL_START, scaleOf, weaveFor, bodyEffect, fits } from '../src/god/powers.js';
import { GodCamera, clampScale, edgeDir, SCALE_MIN, SCALE_MAX } from '../src/god/god_camera.js';
import { makePresence } from '../src/god/presence.js';
import { focusOf, focusHalf } from '../src/god/focus.js';
import { react, offlineLine, feelingOf, claudeThought } from '../src/god/reactions.js';
import { giftFightsThreat, giftMeleeMul } from '../src/god/use.js';
import { placeShrine, SHRINE_ANCHOR } from '../src/god/shrine.js';
import { GiftMarksOver } from '../src/god/marks.js';
import { viewMetrics } from '../src/render/text_layout.js';

const VX = 80 * 16;
const VY = 60 * 16;

function person(g, id, dx = 0, dy = 0) {
  const prof = NPC_PROFILES.find((p) => p.id === id);
  return g.entities.add(new NPC(g, prof, { x: VX + dx, y: VY + dy }));
}

function world({ hour = 22 } = {}) {
  const g = makeGame({ hour });
  // The bits of the real game the god reads that the sim world leaves out.
  g.camera = { x: VX - 200, y: VY - 120, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: (x, y, m = 0) => x > VX - 200 - m && x < VX + 200 + m && y > VY - 120 - m && y < VY + 120 + m };
  g.brain = { providers: { current: () => null } };
  g.god = new God(g);
  return g;
}

function begin(g) {
  g.god.begin({ loaded: false });
  return g.god;
}

function step(g, seconds, dt = 1 / 30) {
  for (let t = 0; t < seconds; t += dt) {
    simStep(g, dt);
    g.god.update(dt);
  }
}

// ---------------------------------------------------------------- the new start

test('the new start: the presence is no body (hidden, of no side, unharmed, does nothing)', () => {
  const g = world();
  const P = g.player;
  begin(g);
  assert.equal(g.god.active, true);
  assert.equal(P.presence, true);
  assert.equal(P.hidden, true);
  assert.equal(P.solid, false);
  assert.equal(P.faction, 'presence');
  const x = P.x;
  P.moveIntent.x = 1;
  P.update(1);
  assert.equal(P.moveIntent.x, 0, 'it never walks');
  // Nothing harms it, nothing hunts it.
  const wolf = spawnCreature(g, 'wolf', P.x + 10, P.y);
  assert.equal(g.combat.canHarm(wolf, P, true), false);
  assert.equal(g.combat.isHostile(wolf, P), false);
  assert.equal(isPerson(P), false);
  assert.equal(g.god.canEmpower(P).ok, false);
  // It sits at the shrine, outside the vale.
  assert.ok(g.god.shrine, 'a shrine');
  assert.ok(g.god.shrine.y < 0, 'the shrine is in the wilds, north of the vale');
  assert.ok(Math.abs(P.x - g.god.shrine.x) < 1 && x === P.x);
  assert.equal(g.flags.god_game, true);
});

test('the shrine is placed near its anchor, never inside the vale, and found again', () => {
  const g = world();
  const s = placeShrine(g);
  assert.ok(Math.abs(Math.floor(s.x / 16) - SHRINE_ANCHOR.tx) <= 14);
  assert.ok(s.y < 0);
  assert.equal(placeShrine(g), s, 'one shrine');
  assert.ok(s.hit(s.x, s.y - 10) && !s.hit(s.x + 200, s.y));
});

test('what the world is watched from follows the god eye in a god game', () => {
  const g = world();
  assert.equal(focusOf(g), g.player, 'the stranger: the player');
  assert.equal(focusHalf(g), null);
  begin(g);
  const f = focusOf(g);
  assert.equal(f.x, g.camera.x + g.camera.vw / 2);
  assert.ok(focusHalf(g, 10).hw === g.camera.vw / 2 + 10);
});

// ---------------------------------------------------------------- the god's eye

test('the camera: whole-pixel zoom between its limits, toward the mouse; edges; drag; follow', () => {
  assert.equal(clampScale(0), SCALE_MIN);
  assert.equal(clampScale(99), SCALE_MAX);
  assert.equal(clampScale(2.4), 2);
  assert.deepEqual(edgeDir(2, 300, 1280, 720), { x: -1, y: 0 });
  assert.deepEqual(edgeDir(1279, 719, 1280, 720), { x: 1, y: 1 });
  assert.deepEqual(edgeDir(640, 360, 1280, 720), { x: 0, y: 0 });
  assert.deepEqual(edgeDir(NaN, 3, 1280, 720), { x: 0, y: 0 });
  // The renderer takes the god's scale as is.
  assert.equal(viewMetrics(1920, 1080, 1, 1, 240, 1).scale, 1);
  assert.equal(viewMetrics(1920, 1080, 1, 1, 240, null).scale, 5);

  const cam = { x: 0, y: 0, vw: 640, vh: 360, clampToMap() {
    this.x = Math.max(-1000, Math.min(1000, this.x));
    this.y = Math.max(-1000, Math.min(1000, this.y));
  } };
  const renderer = { scale: 2, dpr: 1, resize() {
    this.scale = gc.scale;
    cam.vw = 1280 / this.scale;
    cam.vh = 720 / this.scale;
  }, cssToWorld: (x, y) => ({ x: cam.x + x / renderer.scale, y: cam.y + y / renderer.scale }) };
  const g = { camera: cam, renderer, bus: { emit() {} }, canvas: { clientWidth: 1280, clientHeight: 720 } };
  const gc = new GodCamera(g);
  gc.scale = 2;
  gc.started = true;
  // Keys: 900 CSS px a second at scale 2 is 450 world px a second.
  gc.keys.right = true;
  gc.update(0.1);
  assert.ok(Math.abs(cam.x - 45) < 0.01, `keys pan (${cam.x})`);
  gc.keys.right = false;
  // The world point under the mouse stays put through a zoom.
  const under = renderer.cssToWorld(300, 200);
  assert.equal(gc.zoom(-1, 300, 200), true);
  assert.equal(gc.scale, 1);
  const after = renderer.cssToWorld(300, 200);
  assert.ok(Math.abs(after.x - under.x) < 0.01 && Math.abs(after.y - under.y) < 0.01);
  assert.equal(gc.zoom(-1), false, 'no further out than SCALE_MIN');
  for (let i = 0; i < 10; i++) gc.zoom(1);
  assert.equal(gc.scale, SCALE_MAX);
  // The edges.
  gc.mouse = { x: 1279, y: 360 };
  const x0 = cam.x;
  gc.update(0.1);
  assert.ok(cam.x > x0, 'the right edge pans east');
  gc.mouse = null;
  // A drag pans opposite the hand; a tiny one is a click.
  gc.dragStart(100, 100);
  assert.equal(gc.dragMove(102, 101), false);
  assert.equal(gc.dragEnd(), false);
  const x1 = cam.x;
  gc.dragStart(100, 100);
  gc.dragMove(160, 100);
  assert.equal(gc.dragEnd(), true);
  assert.ok(cam.x < x1);
  // The view stays inside the world.
  gc.panCss(1e7, 1e7);
  assert.equal(cam.x, 1000);
  // Follow, and a pan lets go.
  const who = { x: 300, y: 300 };
  gc.setFollow(who);
  gc.update(1);
  assert.ok(Math.abs(cam.x + cam.vw / 2 - 300) < 30);
  gc.keys.up = true;
  gc.update(0.05);
  assert.equal(gc.follow, null);
  // Saved and restored.
  const d = gc.serialize();
  const gc2 = new GodCamera(g);
  gc2.deserialize(d);
  assert.equal(gc2.scale, gc.scale);
});

test('time: pause, x1, x2, x4 (world steps a frame); nothing else is a speed', () => {
  const g = world();
  const god = g.god;
  assert.deepEqual(SPEEDS, [1, 2, 4]);
  assert.equal(god.stepsPerFrame(), 1);
  god.setSpeed(4);
  assert.equal(god.stepsPerFrame(), 4);
  god.setSpeed(3);
  assert.equal(god.speed, 4, 'x3 is not a speed');
  god.togglePause();
  assert.equal(god.stepsPerFrame(), 0);
  god.setSpeed(2);
  assert.equal(god.paused, false, 'choosing a speed goes on');
  assert.equal(god.stepsPerFrame(), 2);
});

// ---------------------------------------------------------------- giving and taking

test('giving: an adult, within the pool, never a child; one gift a person; take part or all', () => {
  const g = world();
  const god = begin(g);
  const rowan = person(g, 'rowan');
  const elda = person(g, 'elda', 30);
  const bram = person(g, 'bram', 60);
  const pip = person(g, 'pip', -30);
  const tansy = person(g, 'tansy', -60);
  assert.equal(POOL_START, 30);
  assert.deepEqual(SHARES, [5, 10, 25, 50, 100]);
  assert.equal(god.give(pip, 'lightning', 5).reason, 'child');
  assert.equal(god.give(tansy, 'healing', 5).reason, 'child', 'fifteen is a child');
  assert.equal(god.canEmpower(pip).ok, false);
  assert.equal(god.give(rowan, 'lightning', 50).reason, 'level', 'step 3: a level 1 god gives 10% at most');
  assert.equal(god.give(rowan, 'lightning', 7).reason, 'bad_share');
  assert.equal(god.give(rowan, 'nonsense', 5).reason, 'no_power');
  assert.ok(god.give(rowan, 'lightning', 10).ok);
  assert.equal(rowan.gift.power, 'lightning');
  assert.ok(god.give(elda, 'speed', 10).ok);
  assert.ok(elda.speed > elda._godBaseSpeed, 'speed is in the legs');
  assert.equal(god.given(), 20);
  assert.equal(god.left(), 10);
  assert.equal(god.give(bram, 'strength', 25).reason, 'level');
  assert.ok(god.give(bram, 'strength', 10).ok);
  assert.equal(god.left(), 0);
  // Raising one gift counts only the difference; changing a power replaces it.
  assert.equal(god.give(rowan, 'lightning', 25).reason, 'level');
  god.levels.setLevel(2); // step 3: risen, 25% can be given; the pool still says no
  assert.equal(god.give(rowan, 'lightning', 25).reason, 'pool');
  assert.ok(god.take(bram, 5).ok);
  assert.equal(god.giftOf(bram).share, 5);
  assert.equal(god.take(bram, 10).reason, 'bad_share', 'taking back never raises it');
  assert.ok(god.give(rowan, 'fire', 10).ok);
  assert.equal(god.giftOf(rowan).power, 'fire');
  assert.equal(god.given(), 25);
  // All of it back.
  const base = elda._godBaseSpeed;
  assert.ok(god.take(elda, 0).ok);
  assert.equal(elda.speed, base);
  assert.equal(god.giftOf(elda), null);
  assert.equal(elda.gift, null);
  assert.equal(god.take(elda).reason, 'none');
  assert.equal(god.given(), 15);
  assert.ok(god.log.length >= 6);
});

test('a dead person gives the power back to the pool', () => {
  const g = world();
  const god = begin(g);
  const rowan = person(g, 'rowan');
  god.give(rowan, 'ward', 10);
  rowan.dead = true;
  god.update(0.1);
  assert.equal(god.given(), 0);
});

test('the share scales the power: harm, size and how often', () => {
  let prev = null;
  for (const s of SHARES) {
    const k = scaleOf(s);
    if (prev) {
      assert.ok(k.dmg > prev.dmg && k.size > prev.size && k.gap < prev.gap, `${s}% beats the share below`);
    }
    prev = k;
  }
  // Fix round 5 (§59.5): each blow, times how often it comes. 100% is far above 10%, and half is not nothing.
  const over = (s) => scaleOf(s).dmg / scaleOf(s).gap;
  assert.ok(over(100) / over(10) > 3.5, `100% is many times 10% (${over(100) / over(10)})`);
  assert.ok(over(50) / over(100) > 0.5, 'half a gift is more than half as strong');
  assert.ok(bodyEffect('strength', 100).damageMul > bodyEffect('strength', 10).damageMul);
  assert.ok(bodyEffect('healing', 50).regen > bodyEffect('healing', 5).regen);
  assert.equal(fits(30, 20, 10), true);
  assert.equal(fits(30, 25, 10), false);
  assert.equal(fits(30, 30, 25, 25), true, 'the same gift re-given fits');
  // Every weave gift is a real weave the Weave compiles.
  for (const id of POWER_IDS) {
    const w = weaveFor(id, 10);
    if (POWERS[id].kind === 'body') {
      assert.equal(w, null);
      continue;
    }
    const plan = compileWeave(w, { trusted: true });
    assert.ok(plan.ok, `${id}: ${plan.reason}`);
  }
});

// ---------------------------------------------------------------- powers in use

function fightOnce(share) {
  const g = world();
  const god = begin(g);
  const rowan = person(g, 'rowan');
  const wolf = spawnCreature(g, 'wolf', rowan.x + 70, rowan.y);
  wolf.aggroRadius = 0;
  wolf.controller = { update() {} };
  wolf.ai = { ...wolf.ai };
  wolf.update = function (dt) {
    this.age += dt;
  }; // a wolf that stands still, to be measured
  god.levels.setLevel(5); // step 3: the whole power opens with the level
  god.pool = 100; // grown, for the measure
  assert.ok(god.give(rowan, 'lightning', share).ok);
  const hp0 = wolf.hp;
  // One cast, then the bolt's flight.
  god.use.update(1 / 30);
  step(g, 1.2);
  return { g, god, rowan, wolf, lost: hp0 - wolf.hp };
}

test('an empowered person uses their gift on a foe: lightning hits, harder at a bigger share', () => {
  const low = fightOnce(10);
  assert.ok(low.god.use.casts >= 1, 'they cast');
  assert.equal(low.god.use.lastUse.power, 'lightning');
  assert.ok(low.lost > 0, `the wolf is hurt (${low.lost})`);
  const high = fightOnce(100);
  assert.ok(high.lost > low.lost * 2, `100% (${high.lost}) hits much harder than 10% (${low.lost})`);
});

test('a gift that fights makes them stand; with none they run as before; strength hits harder', () => {
  const g = world();
  const god = begin(g);
  const rowan = person(g, 'rowan');
  const elda = person(g, 'elda', 0, 20);
  const wolf = spawnCreature(g, 'wolf', rowan.x + 60, rowan.y);
  assert.equal(giftFightsThreat(elda, wolf), false, 'no gift: no stand');
  god.give(elda, 'lightning', 5);
  assert.equal(giftFightsThreat(elda, wolf), true);
  god.give(elda, 'speed', 5);
  assert.equal(giftFightsThreat(elda, wolf), false, 'speed does not fight');
  god.give(rowan, 'strength', 10);
  assert.ok(giftMeleeMul(rowan).damage > 1 && giftMeleeMul(elda).damage === 1);
  // Through the villager's own eyes: a lightning gift and a wolf near: they fight it.
  god.take(rowan, 0);
  god.give(elda, 'fire', 10);
  elda.state = 'idle';
  elda.perceive();
  assert.equal(elda.mode, 'fight');
  assert.equal(elda.fightTarget, wolf);
});

test('healing mends; sight in the dark calls out a foe at night', () => {
  const g = world({ hour: 23 });
  const god = begin(g);
  const mira = person(g, 'mira');
  const hob = person(g, 'hobb', 20);
  mira.hp = 5;
  hob.hp = 5;
  god.levels.setLevel(2); // step 3: 25% needs level 2
  god.give(mira, 'healing', 25);
  for (let i = 0; i < 30; i++) god.use.update(1 / 30); // where they stand
  assert.ok(mira.hp > 5 && hob.hp > 5, `${mira.hp} ${hob.hp}`);
  const rowan = person(g, 'rowan', 300);
  god.give(rowan, 'darksight', 5);
  spawnCreature(g, 'wolf', rowan.x + 150, rowan.y);
  const before = god.use.casts;
  god.use.update(1.5);
  assert.ok(god.use.casts > before, 'they saw it');
});

test('a night raid comes for someone awake out of doors, an empowered one first', () => {
  const g = world({ hour: 21.2 });
  const god = begin(g);
  const rowan = person(g, 'rowan');
  const elda = person(g, 'elda', 200);
  god.give(elda, 'lightning', 10);
  const r = god.raids.raid();
  assert.ok(r.ok, r.reason);
  assert.equal(r.target, elda);
  assert.ok(r.pack.every((c) => c.raider && c.target === elda));
  void rowan;
  // At its hour it comes by itself, once a night.
  const g2 = world({ hour: 21.1 });
  const god2 = begin(g2);
  person(g2, 'rowan');
  god2.raids.update(1.1);
  assert.equal(god2.raids.count, 1);
  god2.raids.update(1.1);
  assert.equal(god2.raids.count, 1);
});

// ---------------------------------------------------------------- reactions

test('reactions by the game rules, offline: awe, fear, surprise (fix round 1: Lyra as anyone)', () => {
  const g = world();
  begin(g);
  const aveline = person(g, 'aveline');
  const corran = person(g, 'corran');
  const tobias = person(g, 'tobias');
  assert.equal(feelingOf(g, aveline, 'give'), 'awe');
  assert.equal(feelingOf(g, corran, 'give'), 'fear');
  assert.equal(feelingOf(g, tobias, 'give'), 'surprise');
  assert.equal(feelingOf(g, { id: 'lyra' }, 'give'), 'surprise', 'fix round 1: no reaction of her own');
  assert.equal(feelingOf(g, tobias, 'take_all'), 'loss');
  assert.equal(feelingOf(g, corran, 'take_all'), 'relief');
  const o = offlineLine(g, tobias, { kind: 'give' });
  assert.ok(o.say && o.thought);
  const said = [];
  tobias.say = (t) => said.push(t);
  const rec = g.god.give(tobias, 'bind', 5);
  assert.ok(rec.ok);
  assert.ok(said.length >= 1, 'they say something');
  assert.equal(g.god.thoughts.get('tobias').by, 'offline');
});

test('with a stand-in Claude, one call writes their thought; a failing call falls back', async () => {
  const g = world();
  begin(g);
  const wenna = person(g, 'wenna');
  const calls = [];
  g.brain.providers.current = () => ({
    async complete(req) {
      calls.push(req);
      return { thought: 'A warmth like the old songs. Someone is listening.', say: 'Hearth… is that you?' };
    },
  });
  const said = [];
  wenna.say = (t) => said.push(t);
  const rec = await react(g, wenna, { kind: 'give', power: 'ward', share: 5 });
  assert.equal(calls.length, 1, 'one call');
  assert.ok(/Wenna/.test(calls[0].task) && calls[0].schema);
  assert.equal(rec.by, 'claude');
  assert.equal(rec.say, 'Hearth… is that you?');
  assert.ok(said.includes('Hearth… is that you?'));
  g.brain.providers.current = () => ({ async complete() {
    throw new Error('timeout');
  } });
  const rec2 = await react(g, wenna, { kind: 'take_all', power: 'ward', share: 0, was: 5 });
  assert.equal(rec2.by, 'offline');
  assert.ok(rec2.say);
  assert.equal(await claudeThought({ brain: null }, wenna, { kind: 'give' }), null);
});

// ---------------------------------------------------------------- saves

test('gifts are saved and restored; a save never gives a child power nor more than the pool', () => {
  const g = world();
  const god = begin(g);
  const rowan = person(g, 'rowan');
  const elda = person(g, 'elda', 20);
  person(g, 'pip', 40);
  god.give(rowan, 'lightning', 10);
  god.give(elda, 'speed', 5);
  god.setSpeed(2);
  const d = JSON.parse(JSON.stringify(god.serialize()));
  const g2 = world();
  const god2 = g2.god;
  const r2 = person(g2, 'rowan');
  const e2 = person(g2, 'elda', 20);
  person(g2, 'pip', 40);
  god2.deserialize(d);
  begin(g2);
  assert.equal(god2.giftOf('rowan').share, 10);
  assert.equal(r2.gift.power, 'lightning');
  assert.ok(e2.speed > e2._godBaseSpeed);
  assert.equal(god2.speed, 2);
  // A tampered save.
  const bad = { ...d, gifts: [...d.gifts, { id: 'pip', power: 'fire', share: 5 }, { id: 'rowan', power: 'fire', share: 100 }] };
  const g3 = world();
  person(g3, 'rowan');
  person(g3, 'elda', 20);
  person(g3, 'pip', 40);
  g3.god.deserialize(bad);
  assert.equal(g3.god.giftOf('pip'), null, 'never a child');
  assert.ok(g3.god.given() <= g3.god.pool, 'never more than the pool');
});

test('the gift shows: a ring under them and a light over them', () => {
  const g = world();
  const god = begin(g);
  const rowan = person(g, 'rowan');
  god.levels.setLevel(2); // step 3: 25% needs level 2
  god.give(rowan, 'lightning', 25);
  const over = new GiftMarksOver(g);
  const lights = over.getLight();
  assert.equal(lights.length, 1);
  assert.equal(lights[0].color, POWERS.lightning.color);
  const calls = [];
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => calls.push(k)), set: (t, k, v) => ((t[k] = v), true) });
  over.draw(ctx, 0, 0, 1);
  assert.ok(calls.includes('fillRect'));
  void makePresence;
});

// ---------------------------------------------------------------- the tester's findings (round 18)

import { isIndoors } from '../src/god/raids.js';
import { REACT_LIMIT_MS } from '../src/god/reactions.js';

function indoorTile(g) {
  const b = g.map.buildings.find((x) => x.w >= 3 && x.h >= 3);
  return { x: (b.x + Math.floor(b.w / 2)) * 16 + 8, y: (b.y + Math.floor(b.h / 2)) * 16 + 8 };
}

test('finding 1: a raid never comes for someone under a roof, nor spawns under one', () => {
  const g = world({ hour: 21.1 });
  const god = begin(g);
  const at = indoorTile(g);
  assert.equal(isIndoors(g, at.x, at.y), true, 'the tile test sees the roof');
  assert.equal(isIndoors(g, VX, VY - 2000), false);
  const bram = person(g, 'bram');
  bram.x = at.x;
  bram.y = at.y;
  bram.state = 'idle';
  god.give(bram, 'fire', 10);
  const rowan = person(g, 'rowan', 0, 40);
  rowan.state = 'idle';
  assert.equal(isIndoors(g, rowan.x, rowan.y), false, 'Rowan stands outside');
  const r = god.raids.raid();
  assert.ok(r.ok);
  assert.equal(r.target, rowan, 'not the gifted one inside: the one out of doors');
  for (const c of r.pack) assert.equal(isIndoors(g, c.x, c.y), false);
});

test('finding 2: with nobody out of doors the night raid prowls the lanes, never lost', () => {
  const g = world({ hour: 1.5 });
  const god = begin(g);
  const p = person(g, 'rowan');
  p.state = 'sleep';
  god.raids.update(1.1);
  assert.equal(god.raids.count, 1, 'the 1:30 raid came');
  const c = [...god.raids.raiders][0];
  assert.ok(c.raider && c.villager, 'it prowls the village');
  god.raids.update(1.1);
  assert.equal(god.raids.count, 1, 'once');
});

test('finding 3: at daylight raiders let go of their prey and leave', () => {
  const g = world({ hour: 21.1 });
  const god = begin(g);
  const rowan = person(g, 'rowan');
  rowan.state = 'idle';
  const r = god.raids.raid({ target: rowan });
  assert.ok(r.pack.every((c) => c.target === rowan));
  g.clock.hour = 9;
  g.camera.inView = () => true; // watched: they turn away, not vanish
  god.raids.update(1.1);
  assert.ok(r.pack.every((c) => !c.target && c.leaving && c.aggroRadius === 0));
  g.camera.inView = () => false;
  god.raids.update(1.1);
  assert.ok(r.pack.every((c) => c.removed), 'out of sight they are gone');
});

test('finding 6: the speed gift reaches Lyra through the stat pipeline', () => {
  const g = world();
  const god = begin(g);
  const L = g.entities.add(new NPC(g, NPC_PROFILES.find((p) => p.id === 'mira'), { x: VX, y: VY }));
  L.id = 'mira';
  g.stats.manage(L);
  g.stats.refresh(L);
  const before = L.speed;
  god.give(L, 'speed', 10);
  g.stats.refresh(L);
  assert.ok(L.speed > before * 1.15, `${before} -> ${L.speed}`);
  god.take(L, 0);
  g.stats.refresh(L);
  assert.equal(L.speed, before);
  assert.ok(bodyEffect('speed', 5).speedMul >= 1.15, '5% is felt');
});

test('finding 7: a new gift is never told to a child', () => {
  const g = world();
  const god = begin(g);
  const elda = person(g, 'elda');
  const pip = person(g, 'pip', 10);
  pip.state = 'idle';
  const told = [];
  g.bus.on('god_told', (p) => told.push(p));
  god.give(elda, 'fire', 5);
  const rec = god.thoughts.get('elda');
  assert.notEqual(rec.told, 'pip');
});

test('finding 8: a gifted person who dies gives it back, and the view hears of it', () => {
  const g = world();
  const god = begin(g);
  const garrick = person(g, 'garrick');
  god.give(garrick, 'fire', 10);
  const heard = [];
  g.bus.on('god_take', (p) => heard.push(p));
  garrick.dead = true;
  god.update(0.1);
  assert.equal(god.given(), 0);
  assert.equal(heard.length, 1);
  assert.equal(heard[0].lost, true);
  assert.equal(garrick.gift, null);
});

test('finding 9: someone down (not dead) may still be given a gift', () => {
  const g = world();
  const god = begin(g);
  const hess = person(g, 'hess');
  hess.hp = 0;
  hess.downed = true;
  assert.equal(god.canEmpower(hess).ok, true);
  hess.dead = true;
  assert.equal(god.canEmpower(hess).reason, 'dead');
});

test('finding 13: a Claude call that never answers falls back after the limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const g = world();
  begin(g);
  const wenna = person(g, 'wenna');
  g.brain.providers.current = () => ({ complete: () => new Promise(() => {}) });
  const p = react(g, wenna, { kind: 'give', power: 'ward', share: 5 });
  t.mock.timers.tick(REACT_LIMIT_MS + 10);
  const rec = await p;
  assert.equal(rec.by, 'offline');
  assert.equal(rec.pending, false);
});

test('finding 12: quick changes in a row make one notice, not a pile', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const g = world();
  const god = begin(g);
  const toasts = [];
  g.ui = { toast: (x) => toasts.push(x) };
  const rowan = person(g, 'rowan');
  for (let i = 0; i < 10; i++) {
    god.give(rowan, 'fire', 5);
    god.take(rowan, 0);
  }
  t.mock.timers.tick(1000);
  assert.ok(toasts.length <= 2, `${toasts.length} toasts`);
  assert.ok(god.log.length >= 20, 'the log keeps every change');
});
