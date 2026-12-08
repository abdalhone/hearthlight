// The ambience by place (proto/DESIGN.md §18), in the ambience group:
//   edge      crickets, a soft wind, the lanterns' hum
//   path      wind in the leaves, an owl now and then, fewer crickets
//   clearing  the campfire's crackle, louder as you come close (and heard from the path's end)
// Long beds (wind, leaves, hum) loop and crossfade by place; the crickets, the owl and the fire's
// pops are scheduled a little ahead each frame.
//
//   const amb = createAmbience(engine);
//   amb.tick({ area, listener, fire })   // fire: { x, z } the campfire
//   amb.state                            // { area, levels, fire, chirps, owls, pops } for checks

import { tone, noise } from '../../../src/ui/synth.js';
import { spatialize } from './engine.js';

// How much of each bed a place has (0..1).
export const PLACES = Object.freeze({
  edge: { wind: 0.5, leaves: 0.12, hum: 1, crickets: 1, owl: 0 },
  path: { wind: 0.65, leaves: 0.9, hum: 0, crickets: 0.35, owl: 1 },
  clearing: { wind: 0.4, leaves: 0.4, hum: 0, crickets: 0.55, owl: 0.4 },
});
const LOOKAHEAD = 0.8;

// The campfire's loudness at a distance (pure): full within 2 m, nothing past 18 m.
export function fireLevel(d) {
  if (!Number.isFinite(d)) return 0;
  const k = 1 - Math.max(0, d - 2) / 16;
  return k <= 0 ? 0 : k * k;
}

export function createAmbience(engine) {
  let beds = null;
  let nextChirp = 0;
  let nextOwl = 0;
  let nextPop = 0;
  const state = { area: null, levels: { wind: 0, leaves: 0, hum: 0, crickets: 0, owl: 0 }, fire: 0, chirps: 0, owls: 0, pops: 0 };

  function loopNoise(ctx, filt, gainValue) {
    const src = ctx.createBufferSource();
    src.buffer = engine.nodes.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filt.type;
    f.frequency.value = filt.freq;
    f.Q.value = filt.q ?? 0.7;
    const g = ctx.createGain();
    g.gain.value = gainValue;
    src.connect(f).connect(g);
    src.start(ctx.currentTime, Math.random());
    return { src, f, g };
  }

  function lfo(ctx, rate, depth, param) {
    const o = ctx.createOscillator();
    o.frequency.value = rate;
    const d = ctx.createGain();
    d.gain.value = depth;
    o.connect(d).connect(param);
    o.start();
    return o;
  }

  function build() {
    const { ctx } = engine;
    const out = engine.group('ambience');
    const bed = (name) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      return g;
    };
    beds = { wind: bed('wind'), leaves: bed('leaves'), hum: bed('hum'), fire: bed('fire'), spots: bed('spots') };
    beds.spots.gain.value = 1;
    // wind: low, breathing noise
    const w = loopNoise(ctx, { type: 'lowpass', freq: 420 }, 0.16);
    w.g.connect(beds.wind);
    lfo(ctx, 0.07, 0.08, w.g.gain);
    lfo(ctx, 0.05, 160, w.f.frequency);
    // leaves: a higher hiss in gusts
    const l = loopNoise(ctx, { type: 'bandpass', freq: 2600, q: 0.6 }, 0.05);
    l.g.connect(beds.leaves);
    lfo(ctx, 0.13, 0.035, l.g.gain);
    // the lanterns: a faint warm hum
    for (const [f, gv] of [
      [110, 0.006],
      [220, 0.003],
      [331, 0.0015],
    ]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = gv;
      o.connect(g).connect(beds.hum);
      o.start();
    }
    // the fire's low rumble (its pops are scheduled); panned toward it
    const r = loopNoise(ctx, { type: 'lowpass', freq: 240 }, 0.12);
    beds.firePan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (beds.firePan) {
      r.g.connect(beds.firePan).connect(beds.fire);
    } else r.g.connect(beds.fire);
    lfo(ctx, 0.9, 0.04, r.g.gain);
    const t = ctx.currentTime;
    nextChirp = t + 0.3;
    nextOwl = t + 6;
    nextPop = t + 0.1;
  }

  function chirp(t, pan, gain) {
    const { ctx } = engine;
    const g = ctx.createGain();
    g.gain.value = gain;
    let tail = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      tail = p;
    }
    tail.connect(beds.spots);
    const f = 4100 + Math.random() * 800;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) tone(ctx, g, t + i * 0.045, { type: 'sine', freq: f, dur: 0.022, a: 0.004, gain: 0.5 });
    setTimeout(() => tail.disconnect(), (t - ctx.currentTime + 1) * 1000);
    state.chirps++;
  }

  function owl(t, pan) {
    const { ctx } = engine;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (p.pan) p.pan.value = pan;
    p.connect(beds.spots);
    const hoo = (at, f, d) => tone(ctx, p, at, { type: 'sine', freq: f, to: f * 0.9, dur: d, a: 0.08, gain: 0.05, release: d * 0.5, vibrato: { rate: 5, cents: 10, delay: 0.05 } });
    hoo(t, 392, 0.32);
    hoo(t + 0.5, 370, 0.22);
    hoo(t + 0.78, 370, 0.5);
    setTimeout(() => p.disconnect(), (t - ctx.currentTime + 2) * 1000);
    state.owls++;
  }

  function pop(t, level) {
    const { ctx } = engine;
    noise(ctx, beds.fire, t, engine.nodes.noise, { dur: 0.012 + Math.random() * 0.02, gain: (0.12 + Math.random() * 0.25) * level, filter: { type: 'highpass', freq: 1200 + Math.random() * 2500 }, offset: Math.random() * 1.5 });
    state.pops++;
  }

  // A new target only when it changes by more than `step` (no pile of automation events, one
  // a frame, on the audio thread).
  const aims = new Map();
  function aim(param, v, tc, step) {
    const was = aims.get(param);
    if (was != null && Math.abs(was - v) <= step) return;
    aims.set(param, v);
    param.setTargetAtTime(v, engine.ctx.currentTime, tc);
  }

  const amb = {
    state,
    tick({ area, listener, fire } = {}) {
      if (!engine.unlocked) return;
      if (!beds) build();
      const { ctx } = engine;
      if (ctx.state !== 'running') return;
      const t = ctx.currentTime;
      const place = PLACES[area] || PLACES.edge;
      state.area = area || state.area;
      for (const k of ['wind', 'leaves', 'hum']) {
        aim(beds[k].gain, place[k], 1.5, 0);
        state.levels[k] = place[k];
      }
      state.levels.crickets = place.crickets;
      state.levels.owl = place.owl;
      // the fire: by distance, panned toward it
      const sp = fire && listener ? spatialize(fire, listener) : null;
      const fl = sp ? fireLevel(sp.dist) : 0;
      state.fire = fl;
      aim(beds.fire.gain, fl, 0.4, 0.02);
      if (beds.firePan && sp) aim(beds.firePan.pan, sp.pan, 0.3, 0.03);
      if (nextChirp < t - 1) nextChirp = t;
      while (nextChirp < t + LOOKAHEAD) {
        if (place.crickets > 0.01) chirp(nextChirp, (Math.random() * 2 - 1) * 0.7, 0.012 * place.crickets * (0.5 + Math.random()));
        nextChirp += 0.18 + Math.random() * 0.5 / Math.max(0.3, place.crickets);
      }
      if (nextOwl < t + LOOKAHEAD) {
        if (place.owl > 0.01 && Math.random() < place.owl) owl(Math.max(t, nextOwl), (Math.random() * 2 - 1) * 0.8);
        nextOwl = Math.max(t, nextOwl) + 14 + Math.random() * 18;
      }
      if (nextPop < t - 1) nextPop = t;
      while (nextPop < t + LOOKAHEAD) {
        if (fl > 0.02) pop(nextPop, fl);
        nextPop += 0.04 + Math.random() * 0.22;
      }
    },
  };
  return amb;
}
