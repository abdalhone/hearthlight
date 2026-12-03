// Round 16, the bosses builder (DESIGN §41.2): the scan's boss items.
//   #12  the Mother of Slimes leaps water (walls and cliffs still stop her; she lands dry, in her arena)
//   #11  a boss's drops never lie in water (the Lake's Hum's price shard above all)
//   #13  Lyra remembers a boss fight only if she was there; "together" only if she fought
//   #4 #35 #44  the three new arenas: out in the wider world, the vale as Version 12 had it
//   #18 #34  the three new bosses built like the first five, with rewards of their own
//   #41  the stag's win line fits any season
//   #5   the Iron Shepherd and the storm-bell lore fit the canon
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from '../scripts/stats_sim.mjs';
import { motherBrain } from '../src/bosses/ai_mother.js';
import { TILE } from '../src/core/constants.js';
import { T } from '../src/world/tiles.js';

const tileOf = (v) => Math.floor(v / TILE);

// ------------------------------------------------------------------ #12 the hop

// A strip of water 1..4 tiles across (either way) with dry, open ground on both banks,
// both banks inside her arena (the scan's own case: from (10.5, 17.5) over her pool to (10.5, 11.5)).
function findStrip(g, b) {
  const free = (tx, ty) => !g.isBlockedTile(tx, ty, b) && !g.map.isWater(tx, ty);
  const a = b.arena;
  const inside = (tx, ty) => Math.hypot((tx + 0.5) * TILE - a.x, (ty + 0.5) * TILE - a.y) <= a.r - 4;
  const atx = tileOf(a.x);
  const aty = tileOf(a.y);
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let r = 0; r < 9; r++) {
    for (let ty = aty - r; ty <= aty + r; ty++) {
      for (let tx = atx - r; tx <= atx + r; tx++) {
        if (Math.max(Math.abs(tx - atx), Math.abs(ty - aty)) !== r || !inside(tx, ty)) continue;
        for (const [dx, dy] of dirs) {
          const px = dy;
          const py = dx; // across the line
          if (![0, -1, 1].every((k) => free(tx + px * k, ty + py * k)) || !free(tx - dx, ty - dy)) continue;
          for (let w = 1; w <= 4; w++) {
            let ok = true;
            for (let i = 1; i <= w; i++) if (!g.map.isWater(tx + dx * i, ty + dy * i)) ok = false;
            if (!ok) continue;
            const fx = tx + dx * (w + 1);
            const fy = ty + dy * (w + 1);
            if (!inside(fx, fy) || ![0, -1, 1].every((k) => free(fx + px * k, fy + py * k))) continue;
            return { tx, ty, w, dx, dy, fx, fy };
          }
        }
      }
    }
  }
  return null;
}

// How far along the hop's line (in tiles from where she started) she stands.
const along = (s, b) => (tileOf(b.x) - s.tx) * s.dx + (tileOf(b.y) - s.ty) * s.dy;

function hopOnce(g, b, ticks = 24) {
  const hop = motherBrain.moves.hop;
  const m = { t: 0, hitSet: new Set(), dur: 0.55 };
  hop.begin(b, m);
  hop.strike(b, m);
  for (let i = 0; i < ticks; i++) {
    m.t += 0.55 / 20;
    hop.activeTick(b, m, 0.55 / 20);
  }
  hop.end(b, m);
  return m;
}

function motherAcrossWater() {
  const g = makeGame({ level: 4, hour: 12 });
  const b = g.bosses.get('mother_of_slimes');
  assert.ok(b, 'the Mother is in the world');
  const s = findStrip(g, b);
  assert.ok(s, 'a strip of her own pool water inside her arena, dry ground on both banks');
  b.mode = 'fight';
  b.x = s.tx * TILE + 8;
  b.y = s.ty * TILE + 8;
  const P = g.player;
  P.x = s.fx * TILE + 8;
  P.y = s.fy * TILE + 8;
  b.target = P;
  return { g, b, s, P };
}

test('#12 the Mother of Slimes leaps a pool to the stranger on the far bank, and lands dry inside her arena', () => {
  const { g, b, s } = motherAcrossWater();
  hopOnce(g, b);
  assert.ok(along(s, b) > s.w, `she crossed the water (${along(s, b)} tiles along, the pool is ${s.w} across)`);
  assert.equal(g.map.isWater(tileOf(b.x), tileOf(b.y)), false, 'she stands on dry ground');
  assert.ok(Math.hypot(b.x - b.arena.x, b.y - b.arena.y) <= b.arena.r, 'inside her arena');
  assert.equal(b.flying, false, 'the leap leaves her a walker');
  assert.equal(b.z, 0);
});

test('#12 a wall over the water still stops her: she comes down on dry ground, not in the pool', () => {
  const { g, b, s } = motherAcrossWater();
  // A cliff along the far bank, wider than her body.
  for (let k = -2; k <= 2; k++) g.map.ground[g.map.idx(s.fx + s.dy * k, s.fy + s.dx * k)] = T.ROCK;
  g.map.version++;
  g.player.x += s.dx * TILE;
  g.player.y += s.dy * TILE;
  hopOnce(g, b);
  assert.ok(along(s, b) < s.w + 1, 'the rock stopped her');
  assert.equal(g.map.isWater(tileOf(b.x), tileOf(b.y)), false, 'and she did not land in the water');
});

test('#12 a hop aimed into the middle of a pool comes down on its dry edge (the marked circle tells the truth)', () => {
  const { g, b, s } = motherAcrossWater();
  // The stranger stands in the water (wading would be impossible, but a target can be anywhere).
  g.player.x = (s.tx + s.dx) * TILE + 8;
  g.player.y = (s.ty + s.dy) * TILE + 8;
  const m = hopOnce(g, b);
  assert.equal(g.map.isWater(tileOf(m.tx), tileOf(m.ty)), false, 'the marker is on dry ground');
  assert.equal(g.map.isWater(tileOf(b.x), tileOf(b.y)), false, 'she landed dry');
});

// ------------------------------------------------------------------ #11 drops on dry ground

import { BOSS_IDS } from '../src/bosses/defs.js';
import { step } from '../scripts/stats_sim.mjs';
import { dropGlyphShard } from '../src/bosses/shard.js';

// Tiles the stranger can walk to from (x, y) (4-way, within `span` tiles).
function walkable(g, x, y, span = 40) {
  const start = [tileOf(x), tileOf(y)];
  const seen = new Set([start.join(',')]);
  const q = [start];
  while (q.length) {
    const [cx, cy] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      const k = `${nx},${ny}`;
      if (seen.has(k) || Math.abs(nx - start[0]) > span || Math.abs(ny - start[1]) > span || g.isBlockedTile(nx, ny, g.player)) continue;
      seen.add(k);
      q.push([nx, ny]);
    }
  }
  return seen;
}

function killAt(id, x, y) {
  const g = makeGame({ level: 12, hour: 23 });
  const a = g.bosses.arenaFor(id);
  g.player.invuln = 1e9;
  g.player.x = a.x;
  g.player.y = a.y;
  const b = g.bosses.startFight(id);
  b.x = x;
  b.y = y;
  b.beginDefeat(g.player);
  for (let k = 0; k < 60 * 14; k++) {
    g.player.x = a.x;
    g.player.y = a.y - 600; // out of the shards' reach: they settle on their own
    step(g, 1 / 60);
  }
  const drops = g.entities.list.filter((e) => !e.removed && (e.glyph || e.type === 'pickup'));
  return { g, a, drops };
}

test("#11 the Lake's Hum's price shard (and every gift of hers) lands on her island from every rise spot", () => {
  const g0 = makeGame({ level: 7, hour: 12 });
  const spots = g0.bosses.arenaFor('lakes_hum').spots || [];
  assert.ok(spots.length >= 6, 'she rises at several spots round the island');
  for (const [i, sp] of spots.entries()) {
    const { g, a, drops } = killAt('lakes_hum', sp.x, sp.y);
    const reach = walkable(g, a.x, a.y);
    assert.ok(drops.some((d) => d.glyph && d.kind === 'price'), `spot ${i}: the price shard dropped`);
    for (const d of drops) {
      const t = [tileOf(d.x), tileOf(d.y)];
      assert.equal(g.map.isWater(...t), false, `spot ${i}: ${d.glyph ? d.kind + ':' + d.glyphId : d.itemId} is not in the water`);
      assert.ok(reach.has(t.join(',')), `spot ${i}: ${d.glyph ? d.kind + ':' + d.glyphId : d.itemId} can be walked to from the island`);
    }
  }
});

test('#11 every boss: whatever it leaves lies on dry ground the stranger can walk to', () => {
  for (const id of BOSS_IDS) {
    const g0 = makeGame({ level: 12, hour: 23 });
    const a = g0.bosses.arenaFor(id);
    // Where it stood at home, and the wettest point of its arena (water if it has any).
    let wet = null;
    for (let r = 0; r <= a.r && !wet; r += 8) for (let k = 0; k < 16 && !wet; k++) {
      const x = a.x + Math.cos((k / 16) * Math.PI * 2) * r;
      const y = a.y + Math.sin((k / 16) * Math.PI * 2) * r;
      if (g0.map.isWater(tileOf(x), tileOf(y))) wet = { x, y };
    }
    for (const at of [a.home, wet].filter(Boolean)) {
      const { g, drops } = killAt(id, at.x, at.y);
      assert.ok(drops.length > 0, `${id}: it left something`);
      const reach = walkable(g, a.x, a.y, 48);
      for (const d of drops) {
        const t = [tileOf(d.x), tileOf(d.y)];
        const what = `${id}: ${d.glyph ? d.kind + ':' + d.glyphId : d.itemId}`;
        assert.equal(g.map.isWater(...t), false, `${what} is not in water`);
        assert.equal(g.isBlockedTile(...t, null), false, `${what} is not in a wall`);
        assert.ok(reach.has(t.join(',')), `${what} can be walked to`);
      }
    }
  }
});

test('#11 a glyph-shard that comes down over water floats ashore', () => {
  const g = makeGame({ level: 7, hour: 12 });
  const a = g.bosses.arenaFor('lakes_hum');
  const sp = a.spots[0];
  assert.ok(g.map.isWater(tileOf(sp.x), tileOf(sp.y)), 'the rise spot is water');
  const s = dropGlyphShard(g, 'twist', 'bounce', sp.x, sp.y, { rise: true, vx: 0, vy: 18 });
  g.player.y = a.y - 600;
  for (let k = 0; k < 60 * 6; k++) step(g, 1 / 60);
  assert.equal(g.map.isWater(tileOf(s.x), tileOf(s.y)), false);
});

// ------------------------------------------------------------------ #13 Lyra remembers only what she saw

import { BossManager, LYRA_EARSHOT } from '../src/bosses/manager.js';

// The real BossManager's defeat path on a small stage: Lyra at (lx, ly), the boss and its
// arena at (100, 100), the stranger beside it. `active` is the fight as begin() left it.
function defeatWith({ lx, ly, active, playerAt = { x: 110, y: 100 } }) {
  const remembered = [];
  const said = [];
  const lyra = { id: 'lyra', x: lx, y: ly, downed: false, mind: { remember: (t) => remembered.push(t), say: (t) => said.push(t) } };
  const g = { companion: lyra, player: { id: 'player', ...playerAt }, clock: { day: 3 }, flags: {}, bus: { emit() {} }, audio: null };
  const m = Object.create(BossManager.prototype);
  Object.assign(m, { game: g, arenas: {}, timers: [], sfx: { sting() {} }, ui: null });
  m.record = () => ({ shards: {} });
  const boss = { bossId: 'varek', x: 100, y: 100, arena: { x: 100, y: 100, r: 176 }, info: { name: 'Varek One-Eye', rewards: [] } };
  m.active = { id: 'varek', boss, lyra: 'absent', lyraSelf: 'absent', lyraSaw: false, lyraHit: false, ...active };
  m.onDefeatBegin(boss);
  m.runTimers(5);
  return { remembered, said, m, g, lyra };
}

test('#13 the stranger beats a boss alone while Lyra is far away: she remembers nothing of it', () => {
  const { remembered, said } = defeatWith({ lx: 5000, ly: 5000, active: { lyra: 'absent' } });
  assert.deepEqual(remembered, []);
  assert.deepEqual(said, [], 'and says no win line from across the world');
});

test('#13 Bram walked with you and fought; Lyra was far away: not "together", and not "I watched"', () => {
  const { remembered } = defeatWith({ lx: 5000, ly: 5000, active: { lyra: 'joined', lyraSelf: 'absent' } });
  assert.deepEqual(remembered, []);
});

test('#13 Bram fought; Lyra stood by the arena and watched: "I watched", never "together"', () => {
  const { remembered } = defeatWith({ lx: 160, ly: 120, active: { lyra: 'joined', lyraSelf: 'absent' } });
  assert.equal(remembered.length, 1);
  assert.match(remembered[0], /I watched/);
});

test('#13 Lyra herself joined the fight: "We beat … together"', () => {
  const { remembered } = defeatWith({ lx: 140, ly: 100, active: { lyra: 'joined', lyraSelf: 'joined' } });
  assert.deepEqual(remembered, ['We beat Varek One-Eye together.']);
});

test('#13 Lyra held back (her own verdict) and saw it from the gate: "I watched"', () => {
  const { remembered } = defeatWith({ lx: 420, ly: 100, active: { lyra: 'declined', lyraSelf: 'declined', lyraSaw: true } });
  assert.equal(remembered.length, 1);
  assert.match(remembered[0], /I watched/);
});

test('#13 Lyra came, struck the boss, then fell back far: she fought, so "together"', () => {
  const { remembered } = defeatWith({ lx: 3000, ly: 100, active: { lyra: 'declined', lyraSelf: 'declined', lyraSaw: true, lyraHit: true } });
  assert.deepEqual(remembered, ['We beat Varek One-Eye together.']);
});

test('#13 lyraSay is gated on distance: a line from across the map is not heard', () => {
  const { m, g, lyra } = defeatWith({ lx: 5000, ly: 5000, active: { lyra: 'absent' } });
  const said = [];
  lyra.mind.say = (t) => said.push(t);
  m.lyraSay('Dark. Be careful with it.');
  assert.deepEqual(said, [], 'far: nothing');
  lyra.x = g.player.x + LYRA_EARSHOT - 20;
  lyra.y = g.player.y;
  m.lyraSay('Dark. Be careful with it.');
  assert.deepEqual(said, ['Dark. Be careful with it.'], 'near: heard');
});

// ------------------------------------------------------------------ #4 #35 #44 the arenas

import { generateWorld } from '../src/world/worldgen.js';
import { EventBus } from '../src/core/events.js';
import { RNG } from '../src/core/rng.js';
import { BOSS_SITES, ROADS, inVale } from '../src/world/wilds_layout.js';
import { inBossArena, MissionSystem } from '../src/missions/system.js';

const GAME_SEED = 20261123; // src/core/game.js
let WORLD = null;
function world() {
  if (!WORLD) {
    const g = { bus: new EventBus(), rng: new RNG(7), flags: {}, time: 0, clock: { t: 0, hour: 8 }, entities: { list: [], nearest: () => null } };
    WORLD = generateWorld(g, GAME_SEED);
  }
  return WORLD;
}

test("#35 the vale's tiles are Version 12's exactly (ground and ground details, every tile; every tree back)", () => {
  const m = world().map;
  let h = 0x811c9dc5;
  const mix = (v) => {
    h ^= v & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= (v >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  };
  for (let y = 0; y < 120; y++) for (let x = 0; x < 160; x++) {
    mix(m.ground[m.idx(x, y)]);
    mix(m.deco[m.idx(x, y)]);
  }
  // Measured on Version 12 (c484794) with the same function and seed.
  assert.equal(h.toString(16), '362002c3');
  const trees = world().objects.list.filter((o) => o.objType === 'tree' && inVale(o.tx, o.ty)).length;
  assert.equal(trees, 686, 'the 33 trees the clearings took are standing again');
});

const SITES = Object.entries(BOSS_SITES);
const segDist = (px, py, [ax, ay], [bx, by]) => {
  const vx = bx - ax;
  const vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(px - ax - vx * t, py - ay - vy * t);
};

test('#4 the three new arenas are out in the wider world, well off every road and errand', () => {
  const B = world().spawns.bosses;
  assert.equal(SITES.length, 3);
  for (const [id, S] of SITES) {
    const a = B[id];
    assert.ok(a, `${id} has its arena`);
    const tx = tileOf(a.center.x);
    const ty = tileOf(a.center.y);
    assert.ok(!inVale(tx, ty), `${id} is beyond the vale`);
    for (let y = ty - S.r - 4; y <= ty + S.r + 4; y++) for (let x = tx - S.r - 4; x <= tx + S.r + 4; x++) assert.ok(!inVale(x, y), `${id}'s ground never touches the vale`);
    // Far from every road but its own dead-end track.
    const own = { hollow_stag: 'rime_track', storm_echo: 'bell_track', iron_shepherd: 'fold_track' }[id];
    for (const R of ROADS) {
      if (R.id === own) continue;
      let d = Infinity;
      for (let k = 0; k < R.points.length - 1; k++) d = Math.min(d, segDist(tx, ty, R.points[k], R.points[k + 1]));
      assert.ok(d >= S.r + 14, `${id} is ${d.toFixed(1)} tiles from ${R.id}`);
    }
    // No water in the fight.
    for (let y = ty - S.r; y <= ty + S.r; y++) for (let x = tx - S.r; x <= tx + S.r; x++) {
      if (Math.hypot(x - tx, y - ty) <= S.r) assert.equal(world().map.isWater(x, y), false, `${id}: water at ${x},${y}`);
    }
  }
});

test('#44 every track reaches its clearing on foot, from the warning post by the road', () => {
  const W = world();
  const game = { map: W.map, objects: W.objects };
  const blocked = (x, y) => W.map.isSolidTile(x, y, null) || W.objects.isBlockingTile(x, y, null);
  for (const [id, S] of SITES) {
    const post = W.objects.list.find((o) => o.id === `post_${S.place}`);
    assert.ok(post, `${id}: its warning post stands`);
    assert.equal(post.trailBoss, id, 'reading it marks the boss on the map');
    // Walk from beside the post to the arena's centre.
    let start = null;
    for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]) if (!start && !blocked(post.tx + dx, post.ty + dy)) start = [post.tx + dx, post.ty + dy];
    const goal = `${S.c.x},${S.c.y}`;
    const seen = new Set([start.join(',')]);
    const q = [start];
    let found = false;
    while (q.length && !found) {
      const [cx, cy] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        const k = `${nx},${ny}`;
        if (seen.has(k) || Math.abs(nx - S.c.x) > 90 || Math.abs(ny - S.c.y) > 90 || blocked(nx, ny)) continue;
        seen.add(k);
        if (k === goal) found = true;
        q.push([nx, ny]);
      }
    }
    assert.ok(found, `${id}: the way from the post reaches the clearing`);
    // The track itself ends inside the clearing's open ground, never at water.
    const R = ROADS.find((r) => r.id === { hollow_stag: 'rime_track', storm_echo: 'bell_track', iron_shepherd: 'fold_track' }[id]);
    const end = R.points[R.points.length - 1];
    assert.ok(Math.hypot(end[0] - S.c.x, end[1] - S.c.y) <= S.clearing.rx + 0.5, `${id}: the track ends at the clearing`);
    for (const [x, y] of R.points) assert.equal(W.map.isWater(Math.floor(x), Math.floor(y)), false, `${id}: no track point in water`);
    void game;
  }
});

test('#4 a mission never spawns its foes or finds inside a waiting boss arena', () => {
  const g = makeGame({ level: 1, hour: 12 });
  const a = g.bosses.arenas.hollow_stag;
  assert.equal(inBossArena(g, a.x, a.y), true);
  assert.equal(inBossArena(g, a.x + a.r + TILE, a.y), true, 'nor right at its edge');
  assert.equal(inBossArena(g, a.x + a.r + 3 * TILE, a.y), false);
  // An errand's spawn round a stranger standing at the arena's edge lands outside it.
  const spawnSpot = (...args) => MissionSystem.prototype.spawnSpot.call({ game: g }, ...args);
  g.player.x = a.x + a.r + 2 * TILE;
  g.player.y = a.y;
  let n = 0;
  for (let i = 0; i < 40; i++) {
    const s = spawnSpot(null, 40, 200, i % 3, 3);
    if (!s) continue;
    n++;
    assert.equal(inBossArena(g, s.x, s.y), false, 'spawned outside the arena');
  }
  assert.ok(n > 20, 'and it still finds room');
  g.flags.bosses = { hollow_stag: { defeated: true, shards: {} } };
  assert.equal(inBossArena(g, a.x, a.y), false, 'a beaten boss leaves its clearing to the world');
});

test('#4 before the arena: its name, its level and yours, and the fight only starts inside', () => {
  const g = makeGame({ level: 1, hour: 12 });
  const toasts = [];
  g.ui.toast = (t) => toasts.push(t);
  for (const id of ['hollow_stag', 'storm_echo', 'iron_shepherd']) {
    const a = g.bosses.arenas[id];
    toasts.length = 0;
    g.player.x = a.x + a.r + 6 * TILE;
    g.player.y = a.y;
    g.bosses.checkT = 0;
    g.bosses.update(0.25);
    assert.equal(toasts.length, 1, `${id}: one warning`);
    assert.match(toasts[0], /level \d+\. You are level 1/);
    assert.equal(g.bosses.status(id), 'waiting', 'the boss has not started');
    g.bosses.checkT = 0;
    g.bosses.update(0.25);
    assert.equal(toasts.length, 1, 'said once, not every step');
  }
  // Walking in starts it.
  const a = g.bosses.arenas.hollow_stag;
  g.player.x = a.x;
  g.player.y = a.y + 3 * TILE;
  g.bosses.checkT = 0;
  g.bosses.update(0.25);
  assert.equal(g.bosses.status('hollow_stag'), 'fighting');
});

test('#35 a game saved standing where a clearing used to be: the stranger stands up beside the tree, not inside it', () => {
  const g = makeGame({ level: 1, hour: 12 });
  // A tree the Antigravity build had cut for the stag's meadow clearing (106, 105) is back.
  const tree = g.objects.list.find((o) => o.objType === 'tree' && Math.hypot(o.tx - 106, o.ty - 105) <= 6);
  assert.ok(tree, 'a tree stands in the old clearing again');
  g.player.x = tree.tx * TILE + 8;
  g.player.y = tree.ty * TILE + 8;
  assert.ok(g.entities.blockedAt(g.player, g.player.x, g.player.y), 'saved inside its trunk');
  g.bosses.afterLoad();
  assert.equal(g.entities.blockedAt(g.player, g.player.x, g.player.y), false);
  assert.ok(Math.hypot(g.player.x - tree.tx * TILE, g.player.y - tree.ty * TILE) < 64, 'beside it');
});

// ------------------------------------------------------------------ #18 #34 built like the first five

import { BOSSES } from '../src/bosses/defs.js';
import { TRAILS } from '../src/world/boss_trails.js';
import { BOSS_GEAR, SHOP_STOCK } from '../src/gear/gear_data.js';
import { BOSS_PRICES } from '../src/progression/index.js';
import { STING_ROOTS } from '../src/bosses/sting.js';
import { BOSS_REWARDS, BOSS_NAMES, BOSS_PLACES } from '../src/missions/components.js';
import { MISSIONS } from '../src/missions/data.js';
import { PRICES } from '../src/magic/prices.js';
import { BOSS_SCRIPTS, BOSS_INTRO, LYRA_BOSS_LINES } from '../src/story/scripts_bosses.js';
import { PRICE_GLYPH, PRICE_HINTS } from '../src/ui/stats_style.js';
import { GLYPHS } from '../src/art/faces_art.js';

const NEW3 = ['hollow_stag', 'storm_echo', 'iron_shepherd'];
const FIRST5 = ['varek', 'greyjaw', 'mother_of_slimes', 'lakes_hum', 'bone_warden'];

test('#18 the three new bosses have every part the first five have: trail, tellers, map place, gear, price, sting, names, a mission, an intro', () => {
  for (const id of NEW3) {
    const T0 = TRAILS[id];
    assert.ok(T0 && T0.name && T0.where && T0.place, `${id}: a trail`);
    assert.ok(T0.signs.length >= 2, `${id}: signs on the way`);
    assert.ok(Object.keys(T0.tellers).length >= 3, `${id}: people who tell of it`);
    assert.ok(world().locations.get?.(T0.place) || world().locations.all?.().some((l) => l.id === T0.place), `${id}: its place is on the map`);
    for (const k of T0.signs) assert.ok(world().objects.list.some((o) => o.trailBoss === id && Math.hypot(o.tx - k[0], o.ty - k[1]) <= 3), `${id}: sign near ${k}`);
    assert.ok(BOSS_GEAR[id]?.length, `${id}: gear`);
    assert.ok(BOSS_PRICES[id] && PRICES[BOSS_PRICES[id]], `${id}: a price`);
    assert.ok(Number.isFinite(STING_ROOTS[id]), `${id}: its own sting root`);
    assert.ok(BOSS_REWARDS[id]?.length && BOSS_NAMES[id] && BOSS_PLACES[id], `${id}: mission components know it`);
    assert.ok(MISSIONS.some((m) => m.objectives.some((o) => o.target === `boss:${id}`)), `${id}: a mission points at it`);
    const intro = BOSS_SCRIPTS[BOSS_INTRO[id]];
    assert.ok(intro && intro.steps.some((s) => s.narrate || s.say), `${id}: an intro`);
    for (const kind of ['join', 'decline', 'win', 'warn']) assert.ok(LYRA_BOSS_LINES[kind][id], `${id}: Lyra's ${kind} line`);
    assert.ok(PRICE_HINTS[BOSS_PRICES[id]] && GLYPHS[PRICE_GLYPH[BOSS_PRICES[id]]], `${id}: its price has a hint and a mark of its own`);
    assert.ok(BOSSES[id].warn, `${id}: warned of before its arena`);
  }
  // Every boss's sting has its own key.
  const roots = [...FIRST5, ...NEW3].map((id) => STING_ROOTS[id]);
  assert.equal(new Set(roots).size, roots.length);
});

test('#34 the new bosses reward with things of their own: no glyph a mission gives, a price and gear nobody else gives', () => {
  const missionMagic = new Set(MISSIONS.flatMap((m) => (m.rewards || []).filter((r) => r.magic).map((r) => `${r.magic.kind}:${r.magic.id}`)));
  const missionPrices = new Set(MISSIONS.flatMap((m) => (m.rewards || []).filter((r) => r.price).map((r) => r.price)));
  const missionItems = new Set(MISSIONS.flatMap((m) => (m.rewards || []).filter((r) => r.items).flatMap((r) => r.items.map(([id]) => id))));
  const shopItems = new Set(Object.values(SHOP_STOCK).flat().map((x) => x.id));
  const otherPrices = new Set(FIRST5.map((id) => BOSS_PRICES[id]).filter(Boolean));
  const otherGear = new Set(FIRST5.flatMap((id) => BOSS_GEAR[id] || []));
  for (const id of NEW3) {
    for (const [kind, gid] of BOSSES[id].rewards) {
      assert.ok(!missionMagic.has(`${kind}:${gid}`), `${id}: ${kind} ${gid} is not a mission's`);
      assert.ok(!['frost', 'pierce', 'storm', 'homing', 'iron', 'echo'].includes(gid), `${id}: not ${gid} again`);
    }
    const price = BOSS_PRICES[id];
    assert.ok(!missionPrices.has(price) && !otherPrices.has(price), `${id}: ${price} is its own`);
    for (const item of BOSS_GEAR[id]) {
      assert.ok(!missionItems.has(item) && !shopItems.has(item) && !otherGear.has(item), `${id}: ${item} is its own`);
    }
  }
  assert.equal(new Set(NEW3.map((id) => BOSS_PRICES[id])).size, 3, 'three different prices');
});

test('#34 beaten, each new boss leaves its own gear and its own price shard, on dry ground', () => {
  for (const id of NEW3) {
    const g0 = makeGame({ level: 12, hour: 12 });
    const a = g0.bosses.arenaFor(id);
    const { drops } = killAt(id, a.home.x, a.home.y);
    assert.ok(drops.some((d) => d.glyph && d.kind === 'price' && d.glyphId === BOSS_PRICES[id]), `${id}: ${BOSS_PRICES[id]} shard`);
    for (const item of BOSS_GEAR[id]) assert.ok(drops.some((d) => d.type === 'pickup' && d.itemId === item), `${id}: ${item}`);
  }
});

// ------------------------------------------------------------------ #41 any season

test("#41 the Hollow Stag's win line fits any season (the game starts in autumn)", () => {
  const line = LYRA_BOSS_LINES.win.hollow_stag;
  assert.doesNotMatch(line, /summer|autumn|winter|spring|harvest/i);
  for (const s of BOSS_SCRIPTS.boss_stag.steps) assert.doesNotMatch(String(s.text || s.narrate || ''), /summer|autumn|spring/i);
});

// ------------------------------------------------------------------ A8 tuned to round 15's standard

import { stormBrain } from '../src/bosses/ai_storm.js';
import { shepherdBrain } from '../src/bosses/ai_shepherd.js';

test('A8 the Thundercrown hangs still after a stroke (a blade can reach it), and circles within a lunge between', () => {
  const g = makeGame({ level: 10, hour: 12 });
  const b = g.bosses.startFight('storm_echo');
  b.target = g.player;
  g.player.x = b.x + 60;
  g.player.y = b.y;
  stormBrain.moves.thunder.end(b);
  const at = { x: b.x, y: b.y };
  b.moveIntent = { x: 1, y: 1 };
  stormBrain.update(b, 0.1);
  assert.equal(b.move, null, 'no new stroke while it rings out');
  assert.ok(Math.abs(b.moveIntent.x) + Math.abs(b.moveIntent.y) < 0.01 && b.x === at.x, 'it hangs still');
  assert.equal(BOSSES.storm_echo.atk, 16);
});

test('A8 the Iron Shepherd plants its feet between blows, and its sweep has a gap', () => {
  const g = makeGame({ level: 11, hour: 12 });
  const b = g.bosses.startFight('iron_shepherd');
  b.target = g.player;
  g.player.x = b.x + 30;
  g.player.y = b.y;
  for (const k of Object.keys(b.cd)) b.cd[k] = 0;
  shepherdBrain.moves.sweep.end(b);
  shepherdBrain.update(b, 0.1);
  assert.equal(b.move, null, 'no blow during the breath');
  b.t += 1;
  shepherdBrain.update(b, 0.1);
  assert.ok(b.move, 'then it strikes again');
  const cd = shepherdBrain.moves.sweep.cooldown;
  assert.ok((typeof cd === 'function' ? cd(b) : cd) >= 2.5, 'a breath between sweeps');
});
