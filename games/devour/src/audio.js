// All sound is made in code: no files. (building blocks after src/ui/synth.js)
const MIN = 0.0001;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createAudio(levels) {
  let ctx = null;
  let master, music, effects, noiseBuf, limiter, room;
  let want = 'none';
  let size = 0; // how big the fight is, 0..1
  let danger = 0;
  let nextAt = 0;
  let step = 0;
  const last = {};
  const lv = { music: 0.45, effects: 0.7, muted: false, ...levels };

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    limiter.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = 0.75;
    master.connect(limiter);
    music = ctx.createGain();
    effects = ctx.createGain();
    music.connect(master);
    effects.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a stone hall: a long soft echo
    room = ctx.createConvolver();
    const len = ctx.sampleRate * 2;
    const imp = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const b = imp.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp = lp * 0.6 + (Math.random() * 2 - 1) * 0.4;
        b[i] = lp * Math.pow(1 - i / len, 3);
      }
    }
    room.buffer = imp;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    music.connect(room);
    effects.connect(room);
    room.connect(wet).connect(master);
    set({});
  }
  function set(p) {
    Object.assign(lv, p);
    if (!ctx) return;
    music.gain.setTargetAtTime(lv.muted ? 0 : lv.music * 0.8, ctx.currentTime, 0.05);
    effects.gain.setTargetAtTime(lv.muted ? 0 : lv.effects, ctx.currentTime, 0.05);
  }
  function env(out, t, a, peak, dur) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(MIN, t);
    g.gain.linearRampToValueAtTime(Math.max(MIN, peak), t + a);
    g.gain.exponentialRampToValueAtTime(MIN, t + Math.max(a + 0.01, dur));
    g.connect(out);
    return g;
  }
  function filt(t, dur, f) {
    const n = ctx.createBiquadFilter();
    n.type = f.type || 'lowpass';
    n.frequency.setValueAtTime(f.freq, t);
    if (f.to) n.frequency.exponentialRampToValueAtTime(f.to, t + dur);
    n.Q.value = f.q ?? 0.8;
    return n;
  }
  function tone(out, t, o) {
    const s = ctx.createOscillator();
    s.type = o.type || 'sine';
    s.frequency.setValueAtTime(o.f, t);
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + (o.slide || o.d));
    if (o.det) s.detune.value = o.det;
    const g = env(out, t, o.a ?? 0.005, o.g, o.d);
    if (o.lp) s.connect(filt(t, o.d, o.lp)).connect(g);
    else s.connect(g);
    s.start(t);
    s.stop(t + o.d + 0.05);
  }
  function noise(out, t, o) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.connect(filt(t, o.d, o.lp || { freq: 1000 })).connect(env(out, t, o.a ?? 0.002, o.g, o.d));
    s.start(t, Math.random() * 1.5);
    s.stop(t + o.d + 0.05);
  }
  function bell(out, t, f, g, d, ratio = 2.76) {
    tone(out, t, { f, g, d });
    tone(out, t, { f: f * ratio, g: g * 0.4, d: d * 0.6 });
    tone(out, t, { f: f * 5.4, g: g * 0.18, d: d * 0.3 });
  }

  const S = {
    step: (o, t) => {
      tone(o, t, { f: 72, to: 38, d: 0.22, g: 0.3 });
      noise(o, t, { d: 0.1, g: 0.07, lp: { freq: 500 } });
    },
    wind: (o, t) => {
      tone(o, t, { type: 'sawtooth', f: 48, to: 92, d: 0.6, a: 0.25, g: 0.13, lp: { freq: 260, to: 700 } });
      noise(o, t, { d: 0.55, a: 0.35, g: 0.06, lp: { type: 'bandpass', freq: 300, to: 1100 } });
    },
    sweep: (o, t) => {
      noise(o, t, { d: 0.3, a: 0.06, g: 0.4, lp: { type: 'bandpass', freq: 500, to: 2200, q: 1.4 } });
      tone(o, t, { type: 'triangle', f: 160, to: 70, d: 0.25, g: 0.16 });
    },
    slam: (o, t) => {
      tone(o, t, { f: 95, to: 28, d: 0.8, g: 0.75 });
      noise(o, t, { d: 0.5, g: 0.45, lp: { freq: 1500, to: 120 } });
      noise(o, t + 0.12, { d: 0.7, a: 0.1, g: 0.12, lp: { freq: 700 } });
    },
    launch: (o, t) => noise(o, t, { d: 0.6, a: 0.2, g: 0.24, lp: { type: 'bandpass', freq: 250, to: 900 } }),
    breathe: (o, t) => {
      noise(o, t, { d: 1.5, a: 0.12, g: 0.34, lp: { type: 'bandpass', freq: 900, to: 500, q: 0.6 } });
      tone(o, t, { type: 'sawtooth', f: 62, to: 48, d: 1.4, a: 0.1, g: 0.18, lp: { freq: 420 } });
      tone(o, t, { f: 1180, to: 900, d: 1.3, a: 0.2, g: 0.02 });
    },
    hands: (o, t) => {
      for (let i = 0; i < 9; i++) noise(o, t + i * 0.035, { d: 0.05, g: 0.2, lp: { type: 'bandpass', freq: 900 + Math.random() * 1800, q: 5 } });
      tone(o, t, { type: 'sawtooth', f: 60, to: 120, d: 0.7, g: 0.13, lp: { freq: 400 } });
    },
    hit: (o, t) => {
      tone(o, t, { f: 190, to: 60, d: 0.14, g: 0.32 });
      noise(o, t, { d: 0.09, g: 0.28, lp: { freq: 2400, to: 400 } });
    },
    block: (o, t) => bell(o, t, 520 + Math.random() * 80, 0.13, 0.4, 1.51),
    died: (o, t) => {
      tone(o, t, { type: 'triangle', f: 330, to: 90, d: 0.5, g: 0.13 });
      noise(o, t, { d: 0.25, g: 0.16, lp: { freq: 700 } });
    },
    bosshit: (o, t) => {
      noise(o, t, { d: 0.06, g: 0.2, lp: { type: 'bandpass', freq: 1300 + Math.random() * 500, q: 3 } });
      tone(o, t, { type: 'triangle', f: 240, to: 170, d: 0.08, g: 0.1 });
    },
    gap: (o, t) => {
      bell(o, t, 300, 0.2, 0.4, 1.41);
      noise(o, t, { d: 0.15, g: 0.26, lp: { freq: 3000 } });
    },
    dodge: (o, t) => {
      noise(o, t, { d: 0.18, a: 0.04, g: 0.13, lp: { type: 'bandpass', freq: 1400, to: 700 } });
      tone(o, t, { f: 660, d: 0.1, g: 0.06 });
      tone(o, t + 0.08, { f: 990, d: 0.16, g: 0.06 });
    },
    fooled: (o, t) => [392, 523, 659, 784].forEach((f, i) => tone(o, t + i * 0.055, { type: 'triangle', f, d: 0.22, g: 0.11 })),
    flee: (o, t) => [784, 740, 784, 740].forEach((f, i) => tone(o, t + i * 0.09, { type: 'square', f, d: 0.08, g: 0.045, lp: { freq: 2500 } })),
    escaped: (o, t) => [392, 370, 311, 247].forEach((f, i) => bell(o, t + i * 0.17, f, 0.1, 0.8, 2.01)),
    enter: (o, t) => noise(o, t, { d: 0.12, g: 0.05, lp: { freq: 900 } }),
    door: (o, t) => {
      noise(o, t, { d: 1, a: 0.1, g: 0.2, lp: { type: 'bandpass', freq: 160, to: 90, q: 2 } });
      tone(o, t + 0.75, { f: 80, to: 40, d: 0.5, g: 0.4 });
    },
    arrow: (o, t) => noise(o, t, { d: 0.13, a: 0.01, g: 0.1, lp: { type: 'bandpass', freq: 2600, to: 1300, q: 2 } }),
    bolt: (o, t) => tone(o, t, { f: 520, to: 940, d: 0.25, g: 0.06 }),
    heal: (o, t) => [523, 659, 784].forEach((f, i) => tone(o, t + i * 0.07, { f, d: 0.4, g: 0.045 })),
    spikes: (o, t) => noise(o, t, { d: 0.12, g: 0.24, lp: { type: 'bandpass', freq: 3200, to: 1200, q: 3 } }),
    boing: (o, t) => tone(o, t, { type: 'triangle', f: 160, to: 520, d: 0.22, g: 0.16 }),
    pop: (o, t) => tone(o, t, { type: 'sawtooth', f: 620, to: 90, d: 0.9, g: 0.07 }),
    gulp: (o, t) => {
      tone(o, t, { f: 300, to: 90, d: 0.16, g: 0.4 });
      tone(o, t + 0.13, { f: 210, to: 55, d: 0.22, g: 0.45 });
      noise(o, t, { d: 0.1, g: 0.25, lp: { freq: 900, to: 200 } });
    },
    bash: (o, t) => {
      tone(o, t, { type: 'triangle', f: 150, to: 80, d: 0.12, g: 0.2 });
      noise(o, t, { d: 0.08, g: 0.2, lp: { type: 'bandpass', freq: 800, q: 2 } });
    },
    broke: (o, t) => {
      noise(o, t, { d: 0.45, g: 0.32, lp: { freq: 1900, to: 200 } });
      tone(o, t, { f: 120, to: 45, d: 0.4, g: 0.3 });
    },
    build: (o, t) => {
      tone(o, t, { f: 110, to: 55, d: 0.2, g: 0.4 });
      bell(o, t + 0.05, 587, 0.06, 0.4, 2.1);
    },
    no: (o, t) => tone(o, t, { type: 'square', f: 130, to: 110, d: 0.14, g: 0.06, lp: { freq: 700 } }),
    clear: (o, t) => [146.8, 220, 293.7, 440].forEach((f, i) => bell(o, t + i * 0.13, f, 0.13, 1.8, 2)),
    fell: (o, t) => {
      tone(o, t, { f: 110, to: 30, d: 2.2, g: 0.5 });
      [220, 207, 174, 146].forEach((f, i) => tone(o, t + 0.2 + i * 0.35, { type: 'triangle', f, d: 1.2, g: 0.12 }));
    },
    click: (o, t) => bell(o, t, 440, 0.07, 0.25, 2.1),
    forget: (o, t) => [659, 554, 440, 330].forEach((f, i) => bell(o, t + i * 0.09, f, 0.07, 0.7, 2.4)),
  };
  function play(name, gain = 1) {
    if (!ctx || !S[name] || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.004;
    if (t - (last[name] || -9) < 0.05) return;
    last[name] = t;
    const g = ctx.createGain();
    g.gain.value = gain;
    g.connect(effects);
    S[name](g, t);
    setTimeout(() => g.disconnect(), 3500);
  }

  // ---- music: slow and hollow between nights; in the fight, drums that grow with the party ----
  const CHORDS = [[38, 50, 53, 57], [34, 46, 53, 58], [31, 43, 50, 58], [33, 45, 49, 52]];
  const TUNE = [74, null, 72, 69, null, 70, 69, null, 65, null, 67, 69, null, null, 64, null];
  const RIFF = [0, 0, 12, 0, 3, 0, 5, 3];
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    const fight = want === 'fight';
    const beat = fight ? 60 / (104 + size * 22) / 2 : 60 / 66 / 2;
    if (nextAt < ctx.currentTime - 0.3) nextAt = ctx.currentTime + 0.05;
    while (nextAt < ctx.currentTime + 0.25) {
      if (want !== 'none') (fight ? war : calm)(nextAt, step, beat);
      nextAt += beat;
      step++;
    }
  }
  function calm(t, n, beat) {
    const e = n % 16;
    const c = CHORDS[Math.floor(n / 16) % 4];
    if (e === 0)
      for (const m of c) for (const det of [-6, 6]) tone(music, t, { type: 'triangle', f: hz(m + (m < 40 ? 12 : 0)), det, a: 1.2, d: beat * 17, g: 0.035, lp: { freq: 800 } });
    const m = TUNE[(e + Math.floor(n / 64) * 5) % 16];
    if (m && (n * 7) % 5 !== 0) bell(music, t, hz(m), 0.045, 2.4, 2);
    if (e === 0 || e === 10) tone(music, t, { f: 65, to: 40, d: 0.7, g: 0.16 });
  }
  function war(t, n, beat) {
    const e = n % 8;
    const c = CHORDS[Math.floor(n / 16) % 4];
    const root = c[0];
    if ([0, 3, 6].includes(e) || (size > 0.5 && e === 7)) {
      tone(music, t, { f: 110, to: 45, d: 0.25, g: 0.34 });
      noise(music, t, { d: 0.05, g: 0.07, lp: { freq: 900 } });
    }
    if (e === 4 || (size > 0.35 && e === 2)) noise(music, t, { d: 0.13, g: 0.12, lp: { type: 'bandpass', freq: 1300, q: 0.7 } });
    if (size > 0.2) noise(music, t, { d: 0.03, g: e % 2 ? 0.025 : 0.045, lp: { type: 'highpass', freq: 6000 } });
    tone(music, t, { type: 'sawtooth', f: hz(root + RIFF[e]), d: beat * 0.92, g: 0.12, lp: { freq: 380 + size * 500, to: 200 } });
    if (n % 16 === 0 || (size > 0.6 && n % 16 === 8)) for (const m of c.slice(1)) tone(music, t, { type: 'sawtooth', f: hz(m), det: 7, a: 0.05, d: beat * 7, g: 0.032, lp: { freq: 900 + size * 900, to: 400 } });
    if (size > 0.45 && (n >> 5) % 2) {
      const m = [74, 77, 76, 74, 72, 69, 70, 69][e];
      if (e % 2 === 0) tone(music, t, { type: 'square', f: hz(m), a: 0.02, d: beat * 1.9, g: 0.022, lp: { freq: 1500 } });
    }
    if (danger > 0 && e % 4 === 0) tone(music, t, { type: 'triangle', f: hz(root + 25), d: beat * 2, g: 0.07 * danger });
  }
  return {
    unlock, set, play, tick, lv,
    music(kind, s = 0, d = 0) {
      if (kind !== want) {
        want = kind;
        step = 0;
      }
      size = s;
      danger = d;
    },
    pause: (on) => ctx && (on ? ctx.suspend() : ctx.resume()).catch(() => {}),
    get state() {
      return { on: !!ctx, state: ctx?.state, want, size, step };
    },
  };
}
