// Thornwood Edge, round 2's verifier B: the whole chapter played several ways (fast, slow, sparing,
// killing) and the polish it rests on. Node only; the browser half is
// scripts/proto_r2_verify_b_check.mjs. Each test here failed on proto/r2-merge (990fd31) before
// its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterGame } from './proto_chapter_sim.mjs';

const P = (p) => new URL(`../proto/src/${p}`, import.meta.url).href;
const { LEDGER } = await import(P('ledger/gates.js'));
const { createLedgerCore } = await import(P('ledger/core.js'));

// ---------------------------------------------------------------- a fast player meets the Ledger

// A player who walks straight up the path (no talk, a quick pace) ends the chapter in about two
// minutes of play: the goblin has learned them (dozens of actions seen, predictions come true), but
// minute 4 never comes in that run, and Play again started the Ledger's clock over, so such a player
// never met the Ledger at all, however many runs they played (measured: 3 runs of 1.9 to 2.2
// minutes each, seeds 1, 3 and 4, no awakening). The four minutes are the player's own play: while
// the Ledger sleeps, the play it has seen is kept with its stage, and it wakes in a later run.
test('ledger: a fast player whose chapters end before minute 4 still meets the Ledger in a later run, never before 4 minutes of their play', async () => {
  const S = await chapterGame({ seed: 1 });
  const g = S.game;
  const runs = [];
  for (let run = 1; run <= 3; run++) {
    const r = { run, wake: null, goblinSeen: null };
    g.bus.on('foe:seen', (e) => e.foe?.data?.ai?.kind === 'goblin' && r.goblinSeen == null && (r.goblinSeen = g.loop.time));
    g.bus.on('ledger:stage', (e) => e.stage === 1 && !r.wake && (r.wake = { at: g.loop.time, play: g.ledger.test.core.playTime, beat: g.story.beat }));
    const t0 = g.loop.time;
    const res = await S.playChapter({ maxMinutes: t0 / 60 + 8, style: 'varied', pace: 'quick', talk: false });
    Object.assign(r, { ended: res.ended, minutes: (g.loop.time - t0) / 60, learned: [...g.ledger.test.core.foes.keys()].some((id) => g.ledger.test.core.learned(id)), stage: g.ledger.stage });
    runs.push(r);
    if (g.ledger.stage >= 1) break;
    g.restart(); // Play again
  }
  const first = runs[0];
  assert.ok(first.ended && first.minutes < LEDGER.awaken.minPlay / 60, `the first run is a fast one (${first.minutes.toFixed(2)} min)`);
  assert.ok(first.learned, 'the goblin truly learned the player in it');
  assert.equal(first.stage, 0, 'minute 4 never came in it: no Ledger yet');
  const woke = runs.find((r) => r.wake);
  assert.ok(woke, `the Ledger wakes in a later run (${JSON.stringify(runs.map((r) => ({ run: r.run, min: +r.minutes.toFixed(2), stage: r.stage })))})`);
  assert.ok(woke.run > 1 && woke.wake.play >= LEDGER.awaken.minPlay, `at ${woke.wake.play.toFixed(1)} s of the player's play`);
  assert.ok(woke.goblinSeen != null && woke.wake.at > woke.goblinSeen, 'never before that run’s goblin fight');
  S.dispose();
});

test('ledger: asleep, the play it has seen comes back with its stage; once awake, each run’s gates start over', () => {
  const asleep = createLedgerCore({ stage: 0, played: 131.5 });
  assert.equal(asleep.playTime, 131.5, 'asleep: the play already seen counts toward minute 4');
  asleep.tick(LEDGER.awaken.minPlay - 131.5);
  assert.ok(asleep.playTime >= LEDGER.awaken.minPlay);
  const awake = createLedgerCore({ stage: 1, meter: 30, played: 500 });
  assert.equal(awake.playTime, 0, 'awake: the next stage’s time gate counts from this run');
  assert.ok(awake.blockers().includes('time'));
  assert.equal(createLedgerCore({ stage: 0, played: -5 }).playTime, 0);
  assert.equal(createLedgerCore({ stage: 0, played: 'x' }).playTime, 0);
});

// ---------------------------------------------------------------- Truth-sense at his first words

const { createStore } = await import(P('core/store.js'));
const { memoryBackend } = await import('./proto_chapter_sim.mjs');
const ledgerMod = await import(P('ledger/index.js'));

// In a later run with stage IV kept, the peddler's words and heart differ from the start (DESIGN
// §10.4): the Ledger should flicker at his first words. Talk to him and his first words are the
// opener and his gifts ("a draught for the road… The clearing is a fine place to camp": the water
// and the trap, his most false words of all); PEOPLE published the discord only for a reply to
// something typed, so a player who opened his talk and read them saw no flicker at all.
test('truth-sense: stage IV kept, the peddler’s first words when you talk to him flicker (before you type anything)', async () => {
  const store = createStore(memoryBackend());
  store.set(ledgerMod.LEDGER_KEY, { v: 1, stage: 4, meter: 0, outadapts: 0, savedAt: 1 });
  const S = await chapterGame({ seed: 2, store });
  const g = S.game;
  assert.equal(g.ledger.stage, 4);
  const flick = [];
  g.bus.on('ledger:flicker', (e) => flick.push(e.personId));
  const ped = g.people.get('peddler');
  g.player.pos.x = ped.pos.x;
  g.player.pos.z = ped.pos.z - 1.4;
  for (let i = 0; i < 10; i++) S.step();
  g.people.open('peddler');
  for (let i = 0; i < 10; i++) S.step();
  assert.equal(g.story.beat, 'edge', 'at the edge, long before any hook');
  assert.deepEqual(flick, ['peddler'], 'his first words flicker');
  g.people.close();
  // the hunter's and the bandit's first words agree with their hearts: nothing
  for (const id of ['hunter', 'bandit']) {
    g.people.open(id);
    for (let i = 0; i < 5; i++) S.step();
    g.people.close();
  }
  assert.deepEqual(flick, ['peddler']);
  S.dispose();
});

test('truth-sense: in a first run his first words at the edge never flicker (stage IV waits for the hook)', async () => {
  const S = await chapterGame({ seed: 2 });
  const g = S.game;
  const flick = [];
  g.bus.on('ledger:flicker', (e) => flick.push(e.personId));
  g.ledger.test.fastForward(LEDGER.awaken.minPlay + 10);
  g.people.open('peddler');
  for (let i = 0; i < 10; i++) S.step();
  g.people.close();
  assert.equal(flick.length, 0);
  S.dispose();
});
