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
