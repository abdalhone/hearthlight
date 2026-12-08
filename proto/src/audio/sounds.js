// Every effect in Thornwood Edge, made in code (proto/DESIGN.md §18): each is a little recipe of
// Hearthlight's own WebAudio building blocks (src/ui/synth.js, imported, never edited). A recipe
// is fn(ctx, out, t, o) -> its length in seconds; `o` carries the engine's noise buffer, `pitch`
// (a multiplier) and the sound's own options. `group` is where it plays (effects unless said);
// `gap` is the shortest time between two of the same sound; `vital` sounds (a foe's wind-up, the
// parry) are never dropped when many play at once.

import { tone, noise, fm, midiToFreq } from '../../../src/ui/synth.js';

const N = (o) => o.noise;
const jit = (v, k = 0.06) => v * (1 + (Math.random() * 2 - 1) * k); // a little life between repeats
const off = () => Math.random() * 1.6;

// A wordless syllable through two vowel bands (a person's murmur, the goblin's laugh).
const VOWELS = [
  [730, 1090],
  [530, 1840],
  [400, 2000],
  [570, 840],
  [300, 2300],
  [640, 1190],
];
function syllable(ctx, out, t, { freq, to, dur, gain, vowel, wave = 'sawtooth', vibrato = null }) {
  const [f1, f2] = vowel;
  const osc = ctx.createOscillator();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, to ?? freq), t + dur);
  if (vibrato) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = vibrato.rate;
    const depth = ctx.createGain();
    depth.gain.value = vibrato.cents;
    lfo.connect(depth).connect(osc.detune);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.03, dur * 0.3));
  g.gain.setValueAtTime(gain, t + dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  for (const [f, q, k] of [
    [f1, 6, 1],
    [f2, 9, 0.55],
  ]) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = q;
    const kg = ctx.createGain();
    kg.gain.value = k * 3;
    osc.connect(bp).connect(kg).connect(g);
  }
  g.connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

// Each person's voice: a pitch, a speed and a colour (the vowel bands lean dark or bright).
export const VOICES = Object.freeze({
  hunter: { base: 205, speed: 1.0, bright: 1.05, wave: 'triangle' }, // Isolde: low, even, clipped
  bandit: { base: 112, speed: 0.85, bright: 0.85, wave: 'sawtooth' }, // Corvin: low and gruff
  peddler: { base: 168, speed: 1.25, bright: 1.2, wave: 'sawtooth' }, // Ambrose: quick and warm
  default: { base: 150, speed: 1, bright: 1, wave: 'sawtooth' },
});

// How many syllables a line gets (a short murmur, never the whole sentence).
export const syllablesFor = (text) => Math.max(2, Math.min(7, Math.round(String(text || '').split(/\s+/).filter(Boolean).length / 2) + 1));

export const SOUNDS = {
  // ---- the player's body ----
  step: {
    gap: 0.12,
    fn(ctx, out, t, o) {
      const dirt = o.ground === 'dirt';
      const k = o.foot ? 1 : 0.85;
      if (dirt) {
        noise(ctx, out, t, N(o), { dur: 0.08, gain: 0.16 * k, filter: { type: 'lowpass', freq: jit(1100), to: 380, time: 0.07 }, offset: off(), rate: jit(1, 0.1) });
        tone(ctx, out, t, { type: 'sine', freq: jit(95), to: 60, dur: 0.06, gain: 0.08 * k });
      } else {
        noise(ctx, out, t, N(o), { dur: 0.11, a: 0.01, gain: 0.08 * k, filter: { type: 'bandpass', freq: jit(2400, 0.12), q: 0.9 }, offset: off() });
        noise(ctx, out, t, N(o), { dur: 0.07, gain: 0.06 * k, filter: { type: 'lowpass', freq: 600 }, offset: off() });
      }
      return 0.12;
    },
  },
  swing: {
    gap: 0.08,
    fn(ctx, out, t, o) {
      const v = Math.max(1, Math.min(3, o.variant || 1));
      const [f0, f1, dur, g] = v === 1 ? [700, 2600, 0.15, 0.2] : v === 2 ? [950, 3200, 0.14, 0.2] : [520, 2100, 0.22, 0.27];
      noise(ctx, out, t, N(o), { dur, a: dur * 0.45, gain: g, filter: { type: 'bandpass', freq: f0 * o.pitch, to: f1 * o.pitch, time: dur, q: 1.6 }, offset: off() });
      if (v === 3) tone(ctx, out, t + 0.04, { type: 'sine', freq: 130, to: 80, dur: 0.16, gain: 0.05 });
      return dur;
    },
  },
  'heavy-windup': {
    gap: 0.2,
    fn(ctx, out, t, o) {
      const dur = Math.max(0.25, Math.min(0.7, o.windup || 0.45));
      noise(ctx, out, t, N(o), { dur, a: dur * 0.85, gain: 0.1, filter: { type: 'lowpass', freq: 220, to: 1000, time: dur }, offset: off() });
      tone(ctx, out, t, { type: 'triangle', freq: 70, to: 120, dur, a: dur * 0.7, gain: 0.07 });
      return dur;
    },
  },
  'heavy-swing': {
    gap: 0.15,
    fn(ctx, out, t, o) {
      noise(ctx, out, t, N(o), { dur: 0.3, a: 0.11, gain: 0.3, filter: { type: 'bandpass', freq: 300, to: 1500, time: 0.26, q: 1.2 }, offset: off() });
      tone(ctx, out, t + 0.05, { type: 'sine', freq: 110, to: 55, dur: 0.25, gain: 0.08 });
      return 0.32;
    },
  },
  'hit-flesh': {
    gap: 0.05,
    fn(ctx, out, t, o) {
      const h = o.heavy ? 0.75 : 1;
      tone(ctx, out, t, { type: 'sine', freq: 150 * h * o.pitch, to: 55, dur: 0.13, gain: 0.34 });
      noise(ctx, out, t, N(o), { dur: 0.07, gain: 0.24, filter: { type: 'lowpass', freq: 1700 * h }, offset: off() });
      if (o.crit) fm(ctx, out, t + 0.01, { freq: 880, ratio: 2.5, index: 1.5, dur: 0.25, gain: 0.05 });
      return 0.16;
    },
  },
  'hit-guard': {
    gap: 0.05,
    fn(ctx, out, t, o) {
      fm(ctx, out, t, { freq: jit(520) * o.pitch, ratio: 2.4, index: 3, dur: 0.2, gain: 0.12 });
      noise(ctx, out, t, N(o), { dur: 0.04, gain: 0.22, filter: { type: 'bandpass', freq: 1900, q: 1.5 }, offset: off() });
      tone(ctx, out, t, { type: 'triangle', freq: 240, to: 180, dur: 0.08, gain: 0.08 });
      if (o.broken) noise(ctx, out, t + 0.05, N(o), { dur: 0.18, gain: 0.14, filter: { type: 'lowpass', freq: 800 }, offset: off() });
      return 0.24;
    },
  },
  parry: {
    vital: true,
    gap: 0.1,
    fn(ctx, out, t, o) {
      fm(ctx, out, t, { freq: 1320, ratio: 3.5, index: 2, dur: 0.95, gain: 0.12 });
      fm(ctx, out, t + 0.005, { freq: 1980, ratio: 2.01, index: 1, dur: 0.6, gain: 0.06 });
      noise(ctx, out, t, N(o), { dur: 0.03, gain: 0.14, filter: { type: 'highpass', freq: 4500 }, offset: off() });
      return 1;
    },
  },
  roll: {
    gap: 0.15,
    fn(ctx, out, t, o) {
      noise(ctx, out, t, N(o), { dur: 0.28, a: 0.06, gain: 0.15, filter: { type: 'lowpass', freq: 1300, to: 380, time: 0.28 }, offset: off() });
      tone(ctx, out, t + 0.22, { type: 'sine', freq: 90, to: 55, dur: 0.08, gain: 0.08 });
      return 0.32;
    },
  },
  tired: {
    gap: 0.6,
    fn(ctx, out, t, o) {
      noise(ctx, out, t, N(o), { dur: 0.38, a: 0.05, gain: 0.11, filter: { type: 'bandpass', freq: 850, q: 1.2 }, offset: off() });
      tone(ctx, out, t, { type: 'sine', freq: 190, to: 150, dur: 0.14, gain: 0.05 });
      return 0.4;
    },
  },
  hurt: {
    gap: 0.12,
    fn(ctx, out, t, o) {
      syllable(ctx, out, t, { freq: jit(170), to: 120, dur: 0.16, gain: 0.09, vowel: VOWELS[0] });
      tone(ctx, out, t, { type: 'sine', freq: 120, to: 50, dur: 0.12, gain: 0.2 });
      return 0.2;
    },
  },
  fall: {
    gap: 1,
    fn(ctx, out, t, o) {
      noise(ctx, out, t, N(o), { dur: 0.45, gain: 0.26, filter: { type: 'lowpass', freq: 420 }, offset: off() });
      tone(ctx, out, t, { type: 'sine', freq: 95, to: 38, dur: 0.6, gain: 0.22 });
      fm(ctx, out, t + 0.25, { freq: 147, ratio: 1.5, index: 1, dur: 2.2, gain: 0.06 });
      return 2.4;
    },
  },

  // ---- the goblin ----
  // A short, clear rise as its blade glints red: a fair warning you can hear.
  'gob-windup': {
    vital: true,
    gap: 0.12,
    fn(ctx, out, t, o) {
      const w = Math.max(0.2, Math.min(0.5, o.windup || 0.35));
      tone(ctx, out, t, { type: 'triangle', freq: 880, to: 1480, dur: w * 0.35, gain: 0.13 });
      tone(ctx, out, t + w * 0.4, { type: 'triangle', freq: 1175, to: 1976, dur: w * 0.35, gain: 0.12 });
      noise(ctx, out, t + w * 0.5, N(o), { dur: w * 0.5, a: w * 0.4, gain: 0.06, filter: { type: 'highpass', freq: 4200 }, offset: off() });
      return w;
    },
  },
  'gob-scuff': {
    gap: 0.15,
    fn(ctx, out, t, o) {
      noise(ctx, out, t, N(o), { dur: 0.09, gain: 0.15, filter: { type: 'bandpass', freq: 1400, q: 1 }, offset: off() });
      noise(ctx, out, t + 0.08, N(o), { dur: 0.06, gain: 0.1, filter: { type: 'bandpass', freq: 1100, q: 1 }, offset: off() });
      return 0.16;
    },
  },
  'gob-dirt': {
    gap: 0.3,
    fn(ctx, out, t, o) {
      noise(ctx, out, t, N(o), { dur: 0.13, a: 0.05, gain: 0.16, filter: { type: 'bandpass', freq: 900, to: 1800, time: 0.12, q: 1 }, offset: off() });
      for (let i = 0; i < 6; i++) noise(ctx, out, t + 0.1 + i * 0.035 + Math.random() * 0.02, N(o), { dur: 0.025, gain: 0.07, filter: { type: 'highpass', freq: 2600 }, offset: off() });
      return 0.4;
    },
  },
  'gob-laugh': {
    gap: 2.5,
    fn(ctx, out, t, o) {
      for (let i = 0; i < 4; i++) syllable(ctx, out, t + i * 0.12, { freq: 400 - i * 18, to: 350 - i * 18, dur: 0.09, gain: 0.08, vowel: VOWELS[i % 2 ? 1 : 3], vibrato: { rate: 22, cents: 30 } });
      return 0.6;
    },
  },
  'gob-squeal': {
    gap: 1.5,
    fn(ctx, out, t, o) {
      tone(ctx, out, t, { type: 'sawtooth', freq: 820, to: 1650, slide: 0.18, dur: 0.42, gain: 0.07, filter: { type: 'lowpass', freq: 3000 }, vibrato: { rate: 17, cents: 70, delay: 0.05 } });
      return 0.45;
    },
  },
  'gob-remember': {
    group: 'music',
    gap: 3,
    fn(ctx, out, t, o) {
      fm(ctx, out, t, { freq: 196, ratio: 1.414, index: 4, dur: 1.8, gain: 0.1 });
      tone(ctx, out, t, { type: 'sawtooth', freq: 98, dur: 1.6, a: 0.02, gain: 0.07, release: 1.2, filter: { type: 'lowpass', freq: 650 } });
      tone(ctx, out, t + 0.02, { type: 'sawtooth', freq: 104, dur: 1.5, a: 0.02, gain: 0.05, release: 1.1, filter: { type: 'lowpass', freq: 600 } });
      return 1.9;
    },
  },

  // ---- the Bramble Curs ----
  'cur-growl': {
    gap: 0.8,
    fn(ctx, out, t, o) {
      tone(ctx, out, t, { type: 'sawtooth', freq: jit(72), to: 64, dur: 0.75, a: 0.12, gain: 0.12, release: 0.3, filter: { type: 'lowpass', freq: 420 }, vibrato: { rate: 24, cents: 45, delay: 0.02 } });
      noise(ctx, out, t, N(o), { dur: 0.75, a: 0.15, gain: 0.05, filter: { type: 'lowpass', freq: 320 }, offset: off() });
      return 0.8;
    },
  },
  'cur-bite': {
    gap: 0.1,
    fn(ctx, out, t, o) {
      noise(ctx, out, t, N(o), { dur: 0.04, gain: 0.25, filter: { type: 'bandpass', freq: 2500, q: 1.2 }, offset: off() });
      tone(ctx, out, t, { type: 'square', freq: 300, to: 120, dur: 0.06, gain: 0.05 });
      return 0.08;
    },
  },
  'cur-yelp': {
    gap: 0.2,
    fn(ctx, out, t, o) {
      tone(ctx, out, t, { type: 'triangle', freq: jit(1150), to: 620, dur: 0.18, gain: 0.11, vibrato: { rate: 30, cents: 40, delay: 0 } });
      return 0.2;
    },
  },

  // ---- people ----
  murmur: {
    group: 'voices',
    gap: 0.25,
    fn(ctx, out, t, o) {
      const v = VOICES[o.who] || VOICES.default;
      const n = o.syllables || 3;
      const ask = /\?\s*$/.test(o.text || '');
      let at = t;
      for (let i = 0; i < n; i++) {
        const k = i / Math.max(1, n - 1);
        // a statement falls at its end; a question lifts
        const contour = 1 + (ask ? k * 0.18 : -k * 0.12) + (Math.random() - 0.5) * 0.08;
        const dur = (0.09 + Math.random() * 0.06) / v.speed;
        const vw = VOWELS[(i * 3 + n) % VOWELS.length].map((f) => f * v.bright);
        syllable(ctx, out, at, { freq: v.base * contour, to: v.base * contour * 0.94, dur, gain: 0.055, vowel: vw, wave: v.wave });
        at += dur + (0.02 + Math.random() * 0.03) / v.speed;
      }
      return at - t;
    },
  },
  'chat-send': {
    group: 'effects',
    gap: 0.1,
    fn(ctx, out, t) {
      tone(ctx, out, t, { type: 'sine', freq: 620, to: 880, dur: 0.07, gain: 0.06 });
      return 0.08;
    },
  },
  'chat-recv': {
    group: 'effects',
    gap: 0.1,
    fn(ctx, out, t) {
      fm(ctx, out, t, { freq: 523, ratio: 2, index: 0.6, dur: 0.22, gain: 0.05 });
      fm(ctx, out, t + 0.09, { freq: 659, ratio: 2, index: 0.6, dur: 0.3, gain: 0.045 });
      return 0.4;
    },
  },

  // ---- the interface ----
  'ui-open': {
    gap: 0.06,
    fn(ctx, out, t, o) {
      tone(ctx, out, t, { type: 'triangle', freq: 440, to: 660, dur: 0.07, gain: 0.05 });
      noise(ctx, out, t, N(o), { dur: 0.03, gain: 0.03, filter: { type: 'highpass', freq: 3000 }, offset: off() });
      return 0.08;
    },
  },
  'ui-close': {
    gap: 0.06,
    fn(ctx, out, t) {
      tone(ctx, out, t, { type: 'triangle', freq: 620, to: 400, dur: 0.07, gain: 0.045 });
      return 0.08;
    },
  },
  // the view locks on a foe (Q, the middle button, Tab): a small rising click; letting go falls
  'lock-on': {
    gap: 0.05,
    fn(ctx, out, t, o) {
      const [a, b] = o.off ? [880, 560] : [620, 990];
      tone(ctx, out, t, { type: 'triangle', freq: a, to: b, dur: 0.06, gain: 0.05 });
      noise(ctx, out, t, N(o), { dur: 0.02, gain: 0.025, filter: { type: 'highpass', freq: 3500 }, offset: off() });
      return 0.07;
    },
  },
  'ui-tick': {
    gap: 0.05,
    fn(ctx, out, t) {
      tone(ctx, out, t, { type: 'sine', freq: 990, dur: 0.05, gain: 0.06 });
      return 0.06;
    },
  },
  levelup: {
    gap: 0.5,
    fn(ctx, out, t) {
      [62, 66, 69, 74].forEach((m, i) => tone(ctx, out, t + i * 0.07, { type: 'triangle', freq: midiToFreq(m), dur: 1.5, a: 0.02, gain: 0.06, release: 1.1 }));
      fm(ctx, out, t + 0.3, { freq: 1760, ratio: 2.01, index: 0.8, dur: 0.9, gain: 0.035 });
      return 1.6;
    },
  },
  'card-pick': {
    gap: 0.2,
    fn(ctx, out, t) {
      fm(ctx, out, t, { freq: 784, ratio: 2, index: 1.2, dur: 0.5, gain: 0.08 });
      tone(ctx, out, t, { type: 'triangle', freq: 392, dur: 0.3, gain: 0.06 });
      return 0.5;
    },
  },
  reroll: {
    gap: 0.2,
    fn(ctx, out, t, o) {
      for (let i = 0; i < 4; i++) noise(ctx, out, t + i * 0.05, N(o), { dur: 0.035, gain: 0.07, filter: { type: 'bandpass', freq: 1800 + i * 300, q: 1.4 }, offset: off() });
      tone(ctx, out, t + 0.18, { type: 'triangle', freq: 520, to: 780, dur: 0.1, gain: 0.05 });
      return 0.3;
    },
  },
  loot: {
    gap: 0.08,
    fn(ctx, out, t, o) {
      // brighter for rarer loot: more notes, higher, a shimmer for the rare
      const r = o.rarity === 'rare' || o.rarity === 'epic' || o.rarity === 'legendary' ? 2 : o.rarity === 'fine' || o.rarity === 'uncommon' ? 1 : 0;
      const notes = [
        [81, 86],
        [83, 88, 91],
        [86, 90, 93, 98],
      ][r];
      notes.forEach((m, i) => tone(ctx, out, t + i * 0.06, { type: r ? 'triangle' : 'sine', freq: midiToFreq(m), dur: 0.35 + r * 0.15, gain: 0.05 + r * 0.01 }));
      if (r === 2) fm(ctx, out, t + 0.22, { freq: midiToFreq(98), ratio: 3.01, index: 1.2, dur: 1.1, gain: 0.04 });
      return 0.5 + r * 0.4;
    },
  },
  equip: {
    gap: 0.1,
    fn(ctx, out, t, o) {
      noise(ctx, out, t, N(o), { dur: 0.08, gain: 0.1, filter: { type: 'bandpass', freq: 1200, q: 1 }, offset: off() });
      fm(ctx, out, t + 0.04, { freq: 660, ratio: 1.5, index: 1, dur: 0.22, gain: 0.05 });
      return 0.28;
    },
  },
  chest: {
    gap: 0.5,
    fn(ctx, out, t, o) {
      tone(ctx, out, t, { type: 'sawtooth', freq: 140, to: 230, dur: 0.4, a: 0.05, gain: 0.05, filter: { type: 'lowpass', freq: 700 }, vibrato: { rate: 13, cents: 50, delay: 0 } });
      tone(ctx, out, t + 0.38, { type: 'sine', freq: 115, to: 70, dur: 0.12, gain: 0.16 });
      noise(ctx, out, t + 0.38, N(o), { dur: 0.06, gain: 0.1, filter: { type: 'lowpass', freq: 900 }, offset: off() });
      return 0.55;
    },
  },
  'note-open': {
    gap: 0.5,
    fn(ctx, out, t, o) {
      // the wax cracks, then paper unfolds
      noise(ctx, out, t, N(o), { dur: 0.03, gain: 0.26, filter: { type: 'highpass', freq: 2500 }, offset: off() });
      noise(ctx, out, t + 0.05, N(o), { dur: 0.02, gain: 0.16, filter: { type: 'highpass', freq: 3000 }, offset: off() });
      for (let i = 0; i < 3; i++) noise(ctx, out, t + 0.18 + i * 0.13, N(o), { dur: 0.16, a: 0.06, gain: 0.06, filter: { type: 'bandpass', freq: 3400 - i * 400, q: 0.8 }, offset: off() });
      return 0.6;
    },
  },
  'hook-sting': {
    group: 'music',
    gap: 2,
    fn(ctx, out, t) {
      tone(ctx, out, t, { type: 'sine', freq: 73.4, dur: 2.4, a: 0.05, gain: 0.16, release: 1.8 });
      fm(ctx, out, t, { freq: 293.7, ratio: 1.414, index: 3, dur: 2.2, gain: 0.07 });
      tone(ctx, out, t + 0.15, { type: 'triangle', freq: 311.1, dur: 1.9, a: 0.3, gain: 0.04, release: 1.2 });
      return 2.5;
    },
  },
  'end-swell': {
    group: 'music',
    gap: 3,
    fn(ctx, out, t) {
      [50, 57, 62, 65, 69, 76].forEach((m, i) => tone(ctx, out, t + i * 0.12, { type: 'triangle', freq: midiToFreq(m), dur: 5, a: 1.6, gain: 0.04, release: 2.4, filter: { type: 'lowpass', freq: 1800 } }));
      return 5.8;
    },
  },
};

export const SOUND_NAMES = Object.freeze(Object.keys(SOUNDS));
