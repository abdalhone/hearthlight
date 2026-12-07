// The music (proto/DESIGN.md §18): original, generated in code, never a copy of a tune. Three
// layers on one clock (84 beats a minute, in D dorian):
//   dusk   always: a soft pad over a slow four-chord turn, a low root, and a sparse music-box
//          line that wanders the scale and rests every fourth bar
//   tense  a foe has seen you: a low drone on D and A that breathes, a soft heartbeat, now and
//          then a far glassy note
//   fight  while you fight (and a few seconds after): a frame drum, a rim tick, a low ostinato
// Each layer has its own gain; layers fade in and out (tense 2 s / 3 s, fight 0.6 s / 4 s). The
// dusk layer steps back a little while the fight plays. Quiet on purpose: nothing loud or tiring.
//
//   const music = createMusic(engine, { seed });
//   music.tick()                       // every frame: schedules the next ~0.7 s
//   music.set({ tense, fight })        // booleans: which layers want to be heard
//   music.state                         // { tense, fight, bar, notes } for checks

import { tone, noise, fm, midiToFreq } from '../../../src/ui/synth.js';
import { createRng } from '../core/rng.js';

export const BPM = 84;
const EIGHTH = 60 / BPM / 2;
const LOOKAHEAD = 0.7; // s: frames in headless Chromium come seldom; the browser is ahead anyway

// Two bars per chord; the turn is eight bars (chords as MIDI notes; the first is the root).
export const CHORDS = Object.freeze([
  [50, 57, 60, 64, 65], // D minor with a ninth
  [46, 53, 57, 62], // B flat, major seventh
  [41, 48, 57, 60, 64], // F, major seventh
  [45, 52, 55, 60, 62], // A minor, seventh and an added fourth
]);
// The music box's notes: D dorian, from D4 up an octave and a bit.
export const SCALE = Object.freeze([62, 64, 65, 67, 69, 71, 72, 74, 76]);
// The fight's low ostinato over each chord's root (in eighths).
const OSTINATO = [0, 0, 3, 0, 5, 0, 3, 2];
const DRUM = [1, 0, 0, 0.6, 0.8, 0, 0.5, 0]; // a frame drum's accents in a bar of eighths
const RIM = [0, 0, 1, 0, 0, 0, 1, 0.5];

// Pure, for tests: which chord a bar plays, and the next note of the wandering line.
export const chordOf = (bar) => CHORDS[Math.floor(bar / 2) % CHORDS.length];
export function nextIndex(i, r) {
  const step = r < 0.35 ? -1 : r < 0.7 ? 1 : r < 0.82 ? -2 : r < 0.94 ? 2 : 0;
  return Math.max(0, Math.min(SCALE.length - 1, i + step));
}

export function createMusic(engine, { seed = 7 } = {}) {
  const rng = createRng(seed >>> 0);
  let layers = null; // { dusk, tense, fight } gain nodes
  let drone = null;
  let nextAt = 0; // ctx time of the next eighth
  let step = 0; // eighths since the music began
  let line = 4; // the music box's place in SCALE
  const want = { tense: false, fight: false };
  const state = { started: false, tense: 0, fight: 0, bar: 0, notes: 0 };

  function build() {
    const { ctx } = engine;
    const out = engine.group('music');
    layers = {};
    for (const k of ['dusk', 'tense', 'fight']) {
      layers[k] = ctx.createGain();
      layers[k].gain.value = k === 'dusk' ? 0 : 0;
      layers[k].connect(out);
    }
    // the dusk layer comes up slowly at the start
    // (the first tick fades it in over a few seconds)
    // the tense drone: two low sines that breathe (always running, heard only with its layer)
    const dg = ctx.createGain();
    dg.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.18;
    const depth = ctx.createGain();
    depth.gain.value = 0.025;
    lfo.connect(depth).connect(dg.gain);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    dg.connect(lp).connect(layers.tense);
    const oscs = [38, 45, 50].map((m, i) => {
      const o = ctx.createOscillator();
      o.type = i === 2 ? 'triangle' : 'sine';
      o.frequency.value = midiToFreq(m);
      o.detune.value = i === 1 ? 4 : 0;
      o.connect(dg);
      o.start();
      return o;
    });
    lfo.start();
    drone = { oscs, lfo };
    nextAt = ctx.currentTime + 0.15;
    state.started = true;
  }

  const aims = new Map(); // node -> the level it is fading to (a new fade only on a change)
  function fade(node, on, up, down) {
    const was = aims.get(node) ?? 0;
    if (was === on) return;
    aims.set(node, on);
    node.gain.setTargetAtTime(on, engine.ctx.currentTime, on > was ? up : down);
  }

  function schedule(t) {
    const { ctx } = engine;
    const bar = Math.floor(step / 8);
    const e = step % 8;
    const chord = chordOf(bar);
    const root = chord[0];
    state.bar = bar;
    // ---- dusk ----
    if (e === 0 && bar % 2 === 0) {
      // the pad: two bars per chord, a slow swell
      const len = EIGHTH * 16;
      for (const m of chord.slice(1)) {
        for (const det of [-5, 5]) tone(ctx, layers.dusk, t, { type: 'triangle', freq: midiToFreq(m), detune: det, dur: len + 0.6, a: 1.4, gain: 0.018, release: 1.6, filter: { type: 'lowpass', freq: 1100 } });
      }
      tone(ctx, layers.dusk, t, { type: 'sine', freq: midiToFreq(root - 12 < 33 ? root : root - 12), dur: len, a: 0.6, gain: 0.07, release: 1.2 });
      state.notes++;
    }
    // the music box: sparse, resting every fourth bar
    if (bar % 4 !== 3) {
      const p = e === 0 ? 0.55 : e % 2 === 0 ? 0.28 : 0.12;
      if (rng.next() < p) {
        line = nextIndex(line, rng.next());
        let m = SCALE[line];
        // lean toward the chord on the bar's first beat
        if (e === 0 && !chord.some((c) => (c - m) % 12 === 0)) m = chord[1 + Math.floor(rng.next() * (chord.length - 1))] + 12;
        fm(ctx, layers.dusk, t, { freq: midiToFreq(m), ratio: 3.01, index: 0.9, dur: 1.5, gain: 0.03, a: 0.004 });
        state.notes++;
      }
    }
    // ---- tense ----
    if (state.tense > 0.01 || want.tense) {
      if (e === 0 || e === 4) {
        tone(ctx, layers.tense, t, { type: 'sine', freq: 58, to: 42, dur: 0.18, gain: 0.12 });
        tone(ctx, layers.tense, t + 0.2, { type: 'sine', freq: 52, to: 40, dur: 0.16, gain: 0.08 });
      }
      if (e === 6 && bar % 2 === 1 && rng.next() < 0.6) fm(ctx, layers.tense, t, { freq: midiToFreq(rng.next() < 0.5 ? 81 : 86), ratio: 1.5, index: 0.6, dur: 2.6, a: 0.6, gain: 0.018 });
    }
    // ---- fight ----
    if (state.fight > 0.01 || want.fight) {
      const d = DRUM[e];
      if (d) {
        tone(ctx, layers.fight, t, { type: 'sine', freq: 95, to: 52, dur: 0.22, gain: 0.16 * d });
        noise(ctx, layers.fight, t, engine.nodes.noise, { dur: 0.08, gain: 0.05 * d, filter: { type: 'bandpass', freq: 320, q: 1 }, offset: rng.next() });
      }
      if (RIM[e]) noise(ctx, layers.fight, t, engine.nodes.noise, { dur: 0.03, gain: 0.03 * RIM[e], filter: { type: 'highpass', freq: 3200 }, offset: rng.next() });
      tone(ctx, layers.fight, t, { type: 'sawtooth', freq: midiToFreq(root - 12 + OSTINATO[e] + (root < 45 ? 12 : 0)), dur: EIGHTH * 0.9, gain: 0.035, filter: { type: 'lowpass', freq: 420 } });
    }
  }

  const music = {
    state,
    get layers() {
      return layers;
    },
    set({ tense, fight } = {}) {
      if (tense != null) want.tense = !!tense;
      if (fight != null) want.fight = !!fight;
    },
    tick() {
      if (!engine.unlocked) return;
      if (!layers) build();
      const { ctx } = engine;
      if (ctx.state !== 'running') return; // suspended: the clock stands; pick up where it stopped
      const tenseOn = want.tense && !want.fight ? 1 : want.fight ? 0.35 : 0;
      fade(layers.tense, tenseOn, 2 / 3, 1);
      fade(layers.fight, want.fight ? 1 : 0, 0.2, 1.3);
      fade(layers.dusk, want.fight ? 0.55 : 1, 1.5, 1.2);
      state.tense = layers.tense.gain.value;
      state.fight = layers.fight.gain.value;
      if (nextAt < ctx.currentTime - 0.5) nextAt = ctx.currentTime + 0.05; // after a long stall: no burst of catch-up notes
      while (nextAt < ctx.currentTime + LOOKAHEAD) {
        schedule(nextAt);
        nextAt += EIGHTH;
        step++;
      }
    },
    dispose() {
      try {
        drone?.oscs.forEach((o) => o.stop());
        drone?.lfo.stop();
      } catch {
        /* stopped already */
      }
    },
  };
  return music;
}
