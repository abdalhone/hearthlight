// Round 16, verifier B: what the independent play found on the merged head (DESIGN §41.6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeGame } from './murder_world.mjs';
import { Magic, STARTER_WEAVE } from '../src/magic/magic.js';

const oldSave = (ver) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/save_${ver}.json.gz`, import.meta.url))).toString('utf8'));
const shapes = (m) => m.slots.slice(0, m.slotCount).map((w) => (w ? `${w.shape}:${w.essences.join('+')}` : null));

// The author's own Antigravity save is the case: Harvest was his only weave, on slot 1. The base
// dropped it and left the bar with nothing on it (four empty slots on the computer, a lone "New"
// on a phone): a stranger at level 9 with nothing to cast until he finds the Spellbook.
test('verify-b: a real Antigravity save whose only weave was Harvest continues with the Spark a new game starts with, and round-trips', () => {
  const { save } = oldSave('09f75ad');
  assert.equal(save.magic.slots[0]?.shape, 'harvest', 'the fixture is the real thing');
  assert.ok(save.magic.slots.slice(1).every((w) => !w), 'and Harvest was its only weave');
  const g = makeGame({ hour: 12 });
  const m = new Magic(g);
  m.deserialize(save.magic);
  assert.deepEqual(shapes(m), ['bolt:raw', null, null, null], 'slot 1 holds Spark again, not nothing');
  assert.equal(m.slots[0].name, STARTER_WEAVE.name);
  assert.doesNotMatch(JSON.stringify(m.serialize()), /harvest/i, 'nothing of Harvest is kept');
  // Saved and read again in this build: the same, and Spark is not added twice.
  const m2 = new Magic(g);
  m2.deserialize(JSON.parse(JSON.stringify(m.serialize())));
  assert.deepEqual(shapes(m2), shapes(m));
});

test('verify-b: a save with Harvest beside another weave leaves the Harvest slot empty; a save with an empty bar and no Harvest stays empty', () => {
  const g = makeGame({ hour: 12 });
  const m = new Magic(g);
  m.deserialize({
    unlocked: { shapes: ['bolt', 'harvest', 'beam'], essences: ['raw', 'dark'], twists: [], prices: [] },
    slots: [{ shape: 'harvest', essences: ['dark'], twists: [] }, null, { shape: 'beam', essences: ['dark'], twists: [] }, null],
  });
  assert.deepEqual(shapes(m), [null, null, 'beam:dark', null], 'the player still has a weave: nothing is put in for him');
  const m3 = new Magic(g);
  m3.deserialize({ unlocked: { shapes: ['bolt'], essences: ['raw'], twists: [], prices: [] }, slots: [null, null, null, null] });
  assert.deepEqual(shapes(m3), [null, null, null, null], 'a bar the player emptied himself is his choice');
});
