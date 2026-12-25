import test from 'node:test';
import assert from 'node:assert/strict';
import { SPOTS, STATIONS, SEATS, BEDS, MEETING, findPath, walkable, roomAt } from '../src/layout.js';

test('every place that is used can be reached on foot, in its own room', () => {
  const places = [...SPOTS.map((s) => [`${s.room} ${s.kind}`, s]), ...Object.entries(STATIONS), ...SEATS.map((s, i) => [`seat ${i}`, s]), ...Object.entries(BEDS).map(([k, b]) => [k, { ...b, room: k }])];
  for (const [name, s] of places) {
    assert.ok(walkable(s.sx, s.sz), `${name} stands in something`);
    assert.equal(roomAt(s.sx, s.sz), s.room, name);
    const p = findPath(-12, 0, s.sx, s.sz);
    assert.ok(p && Math.hypot(p.at(-1).x - s.sx, p.at(-1).z - s.sz) < 0.01, `${name} not reached`);
  }
  for (const m of MEETING) assert.ok(findPath(-12, 0, m.x, m.z), 'meeting');
});
