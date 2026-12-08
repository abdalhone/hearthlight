// The test game's one audio engine (proto/DESIGN.md §18): WebAudio, every sound made in code (no
// files). Lives for the whole page (a restart keeps it and the music playing).
//
//   const engine = createAudioEngine({ store });
//   engine.unlock()                     // inside the player's first click or key: makes the context
//   engine.play('parry', { at, gain, pitch, variant })   // one effect; false when it did not play
//   engine.group('ambience')            // a group's input node, for long-lived layers (null before unlock)
//   engine.setListener({ x, z, rx, rz })  // where the ears are: the camera's focus, its right hand
//   engine.setMix({ music: 0.4 }) / engine.toggleMute() / engine.mix
//   engine.silence('pause', true)       // any held reason fades everything out and suspends
//   engine.route('effects')             // { ctx, out } for a sound made elsewhere (the Ledger's ink)
//
// The graph: each voice → its own gain and pan → a group (music, effects, ambience, voices) →
// master → the hush (pause and hidden tab) → a gentle limiter → the speakers. Nothing is made and
// nothing plays before unlock(): every call before it is a silent no-op.
//
// Pure helpers (Node tests): mixLevels(mix), spatialize(at, listener), loadMix(store).

import { makeNoiseBuffer } from '../../../src/ui/synth.js';
import { SOUNDS } from './sounds.js';

export const GROUPS = Object.freeze(['music', 'effects', 'ambience', 'voices']);
export const SOUND_KEY = 'thornwood:sound'; // a setting, not a save (DESIGN §12)
export const DEFAULT_MIX = Object.freeze({ master: 0.8, music: 0.5, effects: 0.85, ambience: 0.6, voices: 0.75, muted: false });

const MAX_VOICES = 32; // effects at once; a quieter extra is dropped
const HEAR_FULL = 4; // metres from the ears heard at full volume
const HEAR_FADE = 30; // further metres over which a sound fades to nothing

const clamp01 = (v) => (Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : null);

// The saved mix, cleaned (any missing or broken value takes its default).
export function cleanMix(m = {}) {
  const out = { ...DEFAULT_MIX };
  for (const k of ['master', ...GROUPS]) {
    const v = clamp01(m?.[k]);
    if (v != null) out[k] = v;
  }
  out.muted = !!m?.muted;
  return out;
}
export const loadMix = (store) => cleanMix(store?.get?.(SOUND_KEY, null) || {});

// What each group's gain is (master folded in), 0 when muted.
export function mixLevels(mix) {
  const m = cleanMix(mix);
  const out = { master: m.muted ? 0 : m.master };
  for (const g of GROUPS) out[g] = out.master * m[g];
  return out;
}

// Gain and pan of a sound at `at` ({ x, z }) heard by ears at listener { x, z, rx, rz } (rx, rz:
// the unit vector to the camera's right on the ground). No `at`: in the head (1, 0).
export function spatialize(at, listener) {
  if (!at || !listener || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return { gain: 1, pan: 0, dist: 0 };
  const dx = at.x - listener.x;
  const dz = at.z - listener.z;
  const d = Math.hypot(dx, dz);
  let gain = 1;
  if (d > HEAR_FULL) {
    const k = 1 - (d - HEAR_FULL) / HEAR_FADE;
    gain = k <= 0 ? 0 : k * k;
  }
  const side = dx * (listener.rx ?? 1) + dz * (listener.rz ?? 0);
  const pan = Math.max(-0.8, Math.min(0.8, side / 9));
  return { gain, pan, dist: d };
}

export function createAudioEngine({ store = null, AC = null, onPlay = null } = {}) {
  let mix = loadMix(store);
  const silencers = new Set();
  const lastAt = new Map(); // sound name -> ctx time it last started (its own min gap)
  const voices = []; // end times of effects still sounding
  const played = []; // the last plays, for checks: { name, group, at (ctx time), gain, pan, v (its variant, ground, rarity or voice) }
  let listener = { x: 0, z: 0, rx: 1, rz: 0 };
  let suspendTimer = null;

  const engine = {
    ctx: null,
    unlocked: false,
    nodes: null,
    played,
    get mix() {
      return { ...mix };
    },
    get silenced() {
      return silencers.size > 0;
    },
    get silencers() {
      return [...silencers];
    },
    get listener() {
      return { ...listener };
    },

    // Inside a user gesture only (the browser's rule): the first click or key of the page.
    unlock() {
      if (engine.unlocked) return true;
      const Ctor = AC || globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctor) return false;
      let ctx;
      try {
        ctx = new Ctor();
      } catch {
        return false;
      }
      engine.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      // gentle: catches a pile-up of hits, never squashes the music
      limiter.threshold.value = -10;
      limiter.knee.value = 8;
      limiter.ratio.value = 6;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.22;
      const hush = ctx.createGain();
      hush.gain.value = silencers.size ? 0 : 1;
      const master = ctx.createGain();
      master.connect(hush);
      hush.connect(limiter);
      limiter.connect(ctx.destination);
      const groups = {};
      for (const g of GROUPS) {
        groups[g] = ctx.createGain();
        groups[g].connect(master);
      }
      engine.nodes = { master, hush, limiter, groups, noise: makeNoiseBuffer(ctx, 2) };
      engine.unlocked = true;
      applyMix(true);
      if (ctx.state === 'suspended' && !silencers.size) ctx.resume?.().catch?.(() => {});
      if (silencers.size) ctx.suspend?.().catch?.(() => {});
      return true;
    },

    group(name) {
      return engine.unlocked ? engine.nodes.groups[name] || null : null;
    },

    setListener(l) {
      if (l && Number.isFinite(l.x) && Number.isFinite(l.z)) listener = { x: l.x, z: l.z, rx: l.rx ?? 1, rz: l.rz ?? 0 };
    },

    setMix(patch = {}) {
      mix = cleanMix({ ...mix, ...patch });
      store?.set?.(SOUND_KEY, mix);
      applyMix(false);
      return { ...mix };
    },
    toggleMute() {
      return engine.setMix({ muted: !mix.muted }).muted;
    },
    levels() {
      if (!engine.unlocked) return null;
      const n = engine.nodes;
      const out = { master: n.master.gain.value, hush: n.hush.gain.value, state: engine.ctx.state };
      for (const g of GROUPS) out[g] = n.groups[g].gain.value;
      return out;
    },

    // Any held reason (the pause card, a hidden tab) fades everything out and suspends the
    // context; the last one let go resumes it and fades back in.
    silence(reason, on) {
      const was = silencers.size > 0;
      if (on) silencers.add(reason);
      else silencers.delete(reason);
      const now = silencers.size > 0;
      if (was === now || !engine.unlocked) return now;
      const { ctx } = engine;
      const g = engine.nodes.hush.gain;
      clearTimeout(suspendTimer);
      if (now) {
        g.cancelScheduledValues(ctx.currentTime);
        g.setValueAtTime(g.value, ctx.currentTime);
        g.linearRampToValueAtTime(0, ctx.currentTime + 0.12);
        suspendTimer = setTimeout(() => {
          if (silencers.size) ctx.suspend?.().catch?.(() => {});
        }, 160);
      } else {
        const p = ctx.resume?.();
        const up = () => {
          g.cancelScheduledValues(ctx.currentTime);
          g.setValueAtTime(0, ctx.currentTime);
          g.linearRampToValueAtTime(1, ctx.currentTime + 0.25);
        };
        if (p?.then) p.then(up, up);
        else up();
      }
      return now;
    },

    // One effect. opts: { at {x,z}, gain, pitch, variant, delay (s), group (overrides the sound's), ...its own }
    play(name, opts = {}) {
      const def = SOUNDS[name];
      if (!def || !engine.unlocked || silencers.size) return false;
      const { ctx } = engine;
      const t = ctx.currentTime + 0.005 + Math.max(0, Math.min(2, +opts.delay || 0));
      const gap = def.gap ?? 0.04;
      const gapKey = opts.gapKey ? `${name}:${opts.gapKey}` : name; // e.g. each person's murmur apart
      if (t - (lastAt.get(gapKey) ?? -1e9) < gap) return false;
      const sp = spatialize(opts.at, listener);
      const gain = (opts.gain ?? 1) * sp.gain;
      if (gain < 0.01) return false;
      for (let i = voices.length - 1; i >= 0; i--) if (voices[i] <= t) voices.splice(i, 1);
      // a vital sound (a foe's wind-up: a fair warning) is never dropped for want of voices
      if (voices.length >= MAX_VOICES && gain < 0.8 && !def.vital) return false;
      const group = opts.group || def.group || 'effects';
      const out = ctx.createGain();
      out.gain.value = gain;
      let tail = out;
      if (ctx.createStereoPanner && Math.abs(sp.pan) > 0.02) {
        const p = ctx.createStereoPanner();
        p.pan.value = sp.pan;
        out.connect(p);
        tail = p;
      }
      tail.connect(engine.nodes.groups[group]);
      let dur = 0.5;
      try {
        dur = def.fn(ctx, out, t, { noise: engine.nodes.noise, ...opts, pitch: opts.pitch ?? 1 }) || def.dur || 0.5;
      } catch (err) {
        console.error('[audio]', name, err);
        return false;
      }
      setTimeout(() => {
        try {
          tail.disconnect();
        } catch {
          /* gone already */
        }
      }, (dur + 0.4) * 1000);
      lastAt.set(gapKey, t);
      voices.push(t + dur);
      played.push({ name, group, at: t, gain: +gain.toFixed(3), pan: +sp.pan.toFixed(2), v: opts.ground ?? opts.variant ?? opts.rarity ?? opts.who ?? null, key: opts.gapKey ?? null });
      if (played.length > 200) played.splice(0, played.length - 200);
      try {
        onPlay?.(name, opts);
      } catch {
        /* a listener is a nicety */
      }
      return true;
    },

    // A sound made elsewhere goes through a group (so volume, mute and the hush apply).
    route(group = 'effects') {
      if (!engine.unlocked || silencers.size) return null;
      return { ctx: engine.ctx, out: engine.nodes.groups[group] };
    },
  };

  function applyMix(immediate) {
    if (!engine.unlocked) return;
    const lv = mixLevels(mix);
    const { ctx, nodes } = engine;
    const set = (param, v) => {
      if (immediate) param.value = v;
      else {
        // a short glide with an end (no click, and the level is exactly v once it is over)
        const t = ctx.currentTime;
        param.cancelScheduledValues(t);
        param.setValueAtTime(param.value, t);
        param.linearRampToValueAtTime(v, t + 0.06);
      }
    };
    set(nodes.master.gain, lv.master);
    for (const g of GROUPS) set(nodes.groups[g].gain, cleanMix(mix)[g]);
  }

  return engine;
}
