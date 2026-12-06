// Sprite sheets from Hearthlight's own pixel art (proto/DESIGN.md §5). Pure: no DOM, no three.js,
// so the sheet layout, the direction pick and the frame clock are tested in Node.
//
// A look says what to paint:
//   { kind: 'humanoid', id: 'goblin', appearance: { …characters_appearance fields… } }
//   { kind: 'creature', id: 'boar', key: 'boar' }       (a key of CREATURE_SPRITES)
//   optional: anims: ['idle','walk',…] (default: everything the painter has, below)
//             ring: 0 | 1 (an extra outer outline ring, default 1), ringColor
//             scale (world size multiplier, read by billboard.js), shadow (radius in metres)
//
// paintSheet(look) → { w, h, data (RGBA bytes), cell, cols, rows, anchor: { x, y } (feet, in
// cell px), anims: { name: { frames, fps, loop, row: { down, left, right, up } } } }
// Rows are anim × direction (down, left, right, up), columns are frames. Each 32×32 Hearthlight
// frame sits in a CELL×CELL cell with PAD px around it: the outer ring (the outline that makes
// a sprite read against the trees) and an empty gutter, so nearest sampling never bleeds.

import { paintHumanoid, HUMANOID_ANIMS, DIRECTIONS, FRAME, ANCHOR_X, ANCHOR_Y } from '../../../src/art/characters_humanoid.js';
import { paintCreature, CREATURE_ANIMS, CREATURE_SPRITES } from '../../../src/art/creatures_art.js';
import { normalizeAppearance } from '../../../src/art/characters_appearance.js';

export { DIRECTIONS, FRAME };
export const PAD = 2;
export const CELL = FRAME + PAD * 2;
// The anims a billboard can play. Hearthlight's humanoids have all of these; creatures have
// some (each creature's CREATURE_ANIMS row) and fall back by ANIM_FALLBACK.
export const HUMANOID_SET = ['idle', 'walk', 'attack', 'cast', 'hurt', 'down', 'work', 'sit'];
export const ANIM_FALLBACK = Object.freeze({
  run: 'walk',
  cast: 'attack',
  work: 'attack',
  attack: 'idle',
  hurt: 'idle',
  down: 'hurt',
  sit: 'idle',
  sleep: 'down',
});
export const RING_COLOR = [11, 9, 21]; // Hearthlight's --outline (#0b0915)

export function lookKey(look) {
  if (!look) return 'none';
  if (look.id) return `${look.kind}:${look.id}`;
  return `${look.kind}:${JSON.stringify(look.key || look.appearance || {})}`;
}

// Which anims a look has, with their frame tables.
export function animTable(look) {
  if (look.kind === 'creature') {
    const base = CREATURE_SPRITES[look.key];
    if (!base) throw new Error(`unknown creature sprite "${look.key}"`);
    const table = CREATURE_ANIMS[base];
    const want = look.anims || Object.keys(table);
    return Object.fromEntries(want.filter((a) => table[a]).map((a) => [a, table[a]]));
  }
  const want = look.anims || HUMANOID_SET;
  return Object.fromEntries(want.filter((a) => HUMANOID_ANIMS[a]).map((a) => [a, HUMANOID_ANIMS[a]]));
}

// Resolve an anim name against what a sheet has (fallbacks, then idle).
export function resolveAnim(anims, name) {
  let n = name;
  for (let i = 0; i < 4 && n; i++) {
    if (anims[n]) return n;
    n = ANIM_FALLBACK[n];
  }
  return anims.idle ? 'idle' : Object.keys(anims)[0];
}

// One frame painted by Hearthlight's painters: { w, h, px: RGBA bytes }.
export function paintFrame(look, anim, dir, frame) {
  if (look.kind === 'creature') {
    const sp = paintCreature(look.key, anim, dir, frame);
    return { w: sp.w, h: sp.h, px: sp.render() };
  }
  const a =
    look._normal ||
    (look._normal = normalizeAppearance({
      ...(look.appearance || {}),
      key: look.id || '',
    }));
  const sp = paintHumanoid(a, anim, dir, frame);
  return { w: sp.w, h: sp.h, px: sp.render() };
}

// An outer outline ring: every empty pixel next to an opaque one (4-neighbours) becomes the
// ring color. In place on a w×h RGBA buffer.
export function addRing(data, w, h, rgb = RING_COLOR) {
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (solid[i]) continue;
      const n = (x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w]);
      if (!n) continue;
      const o = i * 4;
      data[o] = rgb[0];
      data[o + 1] = rgb[1];
      data[o + 2] = rgb[2];
      data[o + 3] = 255;
    }
  }
  return data;
}

export function paintSheet(look) {
  const table = animTable(look);
  const names = Object.keys(table);
  const cols = Math.max(1, ...names.map((n) => table[n].frames));
  const rows = names.length * DIRECTIONS.length;
  const w = cols * CELL;
  const h = rows * CELL;
  const data = new Uint8ClampedArray(w * h * 4);
  const ring = look.ring ?? 1;
  const cellBuf = new Uint8ClampedArray(CELL * CELL * 4);
  const anims = {};
  let row = 0;
  for (const name of names) {
    const spec = table[name];
    const rowOf = {};
    for (const dir of DIRECTIONS) {
      rowOf[dir] = row;
      for (let f = 0; f < spec.frames; f++) {
        const fr = paintFrame(look, name, dir, f);
        cellBuf.fill(0);
        for (let y = 0; y < fr.h && y < FRAME; y++) {
          for (let x = 0; x < fr.w && x < FRAME; x++) {
            const s = (y * fr.w + x) * 4;
            const d = ((y + PAD) * CELL + (x + PAD)) * 4;
            cellBuf[d] = fr.px[s];
            cellBuf[d + 1] = fr.px[s + 1];
            cellBuf[d + 2] = fr.px[s + 2];
            cellBuf[d + 3] = fr.px[s + 3] >= 128 ? 255 : 0; // binary alpha: billboards alpha-test
          }
        }
        if (ring) addRing(cellBuf, CELL, CELL, look.ringColor || RING_COLOR);
        const ox = f * CELL;
        const oy = row * CELL;
        for (let y = 0; y < CELL; y++) data.set(cellBuf.subarray(y * CELL * 4, (y + 1) * CELL * 4), ((oy + y) * w + ox) * 4);
      }
      row++;
    }
    anims[name] = {
      frames: spec.frames,
      fps: spec.fps,
      loop: !!spec.loop,
      row: rowOf,
    };
  }
  return {
    w,
    h,
    data,
    cell: CELL,
    cols,
    rows,
    anchor: { x: PAD + ANCHOR_X, y: PAD + ANCHOR_Y },
    anims,
  };
}

// The visible height of a sheet's idle-down frame in px above the feet (for health bars,
// pop-ups and the shadow): the top-most opaque row.
export function bodyHeightPx(sheet) {
  const a = sheet.anims.idle || Object.values(sheet.anims)[0];
  const oy = a.row.down * sheet.cell;
  for (let y = 0; y < sheet.cell; y++) {
    for (let x = 0; x < sheet.cell; x++) {
      if (sheet.data[((oy + y) * sheet.w + x) * 4 + 3]) return sheet.anchor.y - y;
    }
  }
  return FRAME - 8;
}

// Which painted direction to show (down = toward the camera, up = away, left/right on screen)
// from an entity's facing and the camera's yaw (proto/DESIGN.md §2.1 angles). `prev` adds
// hysteresis: the frame keeps its direction until the angle is HYST past the 45° border, so a
// sprite never flickers between two directions while turning slowly.
export const HYST = 0.14; // ~8°
export function viewDir(facing, camYaw, prev = null) {
  const d = facing - camYaw;
  const fwd = Math.cos(d); // toward where the camera looks: we see the back
  const right = -Math.sin(d); // toward the camera's right
  const ang = Math.atan2(right, fwd); // 0 = away (up), PI/2 = right, ±PI = toward us (down), -PI/2 = left
  const sector = (a) => {
    const q = Math.abs(a);
    if (q <= Math.PI / 4) return 'up';
    if (q >= (3 * Math.PI) / 4) return 'down';
    return a > 0 ? 'right' : 'left';
  };
  const now = sector(ang);
  if (!prev || prev === now) return now;
  const centre = {
    up: 0,
    right: Math.PI / 2,
    down: Math.PI,
    left: -Math.PI / 2,
  }[prev];
  if (centre == null) return now;
  let off = ang - centre;
  off = Math.atan2(Math.sin(off), Math.cos(off));
  return Math.abs(off) <= Math.PI / 4 + HYST ? prev : now;
}

// The frame index of an anim `elapsed` seconds after it started, at `speed` × its fps.
// Looping anims wrap; one-shots hold their last frame.
export function frameAt(spec, elapsed, speed = 1) {
  if (!spec || spec.frames <= 1) return 0;
  const f = Math.floor(Math.max(0, elapsed) * spec.fps * Math.max(0, speed));
  return spec.loop ? f % spec.frames : Math.min(spec.frames - 1, f);
}

// How long a one-shot anim takes at a speed (seconds), e.g. to hold 'attack' for exactly one play.
export function animDuration(spec, speed = 1) {
  if (!spec) return 0;
  return spec.frames / (spec.fps * Math.max(1e-6, speed));
}

// UV rectangle (u0, v0, du, dv) of a cell, for a texture with flipY (v = 0 at the bottom).
export function cellRect(sheet, col, row) {
  const du = sheet.cell / sheet.w;
  const dv = sheet.cell / sheet.h;
  return [col * du, 1 - (row + 1) * dv, du, dv];
}

export function isDirection(d) {
  return DIRECTIONS.includes(d);
}

// Default anim table spec for a name on a sheet (resolved through fallbacks).
export function specOf(sheet, name) {
  return sheet.anims[resolveAnim(sheet.anims, name)];
}

export { ANCHOR_X, ANCHOR_Y };
