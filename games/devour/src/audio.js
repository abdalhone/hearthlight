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

  const growl = (o, t, f, d, g) => {
    for (const k of [1, 1.01, 1.52, 2.03]) tone(o, t, { type: 'sawtooth', f: f * k * 1.25, to: f * k * 0.7, d, a: d * 0.18, g: g * 0.3, lp: { type: 'bandpass', freq: 380, to: 210, q: 1.3 } });
    noise(o, t, { d, a: d * 0.2, g: g * 0.55, lp: { type: 'bandpass', freq: 520, to: 240, q: 1.1 } });
    tone(o, t, { f: f * 0.9, to: f * 0.5, d, a: 0.05, g: g * 0.8 });
  };
  const S = {
    swing: (o, t) => noise(o, t, { d: 0.2, a: 0.07, g: 0.2, lp: { type: 'bandpass', freq: 700, to: 2600, q: 1.6 } }),
    heavy: (o, t) => {
      noise(o, t, { d: 0.36, a: 0.15, g: 0.32, lp: { type: 'bandpass', freq: 300, to: 1700, q: 1.3 } });
      tone(o, t, { type: 'triangle', f: 90, to: 50, d: 0.3, a: 0.08, g: 0.14 });
    },
    flesh: (o, t) => {
      const v = 0.9 + Math.random() * 0.25;
      tone(o, t, { f: 170 * v, to: 46, d: 0.17, g: 0.5 });
      noise(o, t, { d: 0.11, g: 0.42, lp: { freq: 2900, to: 300 } });
      noise(o, t + 0.015, { d: 0.16, a: 0.01, g: 0.13, lp: { type: 'bandpass', freq: 1100 * v, to: 500, q: 2 } });
      bell(o, t, 1900 * v, 0.018, 0.25, 1.47);
    },
    crush: (o, t) => {
      S.flesh(o, t);
      tone(o, t, { f: 90, to: 26, d: 0.55, g: 0.7 });
      noise(o, t, { d: 0.3, g: 0.3, lp: { freq: 1400, to: 110 } });
      for (let i = 0; i < 4; i++) noise(o, t + 0.02 + i * 0.03, { d: 0.03, g: 0.18, lp: { type: 'bandpass', freq: 1300 + Math.random() * 1200, q: 6 } });
    },
    clang: (o, t) => {
      const v = 0.94 + Math.random() * 0.12;
      for (const [f, g] of [[612, 0.1], [931, 0.09], [1407, 0.07], [2210, 0.05], [3130, 0.03]]) tone(o, t, { f: f * v, d: 0.55, g });
      noise(o, t, { d: 0.05, g: 0.3, lp: { type: 'highpass', freq: 2500 } });
    },
    ouch: (o, t) => {
      tone(o, t, { f: 120, to: 34, d: 0.4, g: 0.7 });
      noise(o, t, { d: 0.18, g: 0.5, lp: { freq: 1600, to: 200 } });
      growl(o, t, 115, 0.3, 0.16);
    },
    dodge: (o, t) => noise(o, t, { d: 0.3, a: 0.08, g: 0.17, lp: { type: 'bandpass', freq: 500, to: 1300, q: 0.8 } }),
    perfect: (o, t) => {
      bell(o, t, 1174, 0.1, 1.1, 1.5);
      bell(o, t + 0.05, 1760, 0.06, 1.3, 2);
      tone(o, t, { f: 60, to: 40, d: 0.7, g: 0.35 });
    },
    glint: (o, t) => bell(o, t, 2093, 0.022, 0.25, 1.5),
    down: (o, t) => {
      S.clang(o, t);
      tone(o, t, { f: 130, to: 30, d: 0.9, g: 0.6 });
      bell(o, t + 0.03, 220, 0.14, 1.4, 2.4);
    },
    broken: (o, t) => {
      growl(o, t, 78, 0.7, 0.22);
      bell(o, t, 147, 0.16, 1.6, 2.02);
    },
    jaws: (o, t) => {
      growl(o, t, 52, 0.62, 0.55);
      noise(o, t + 0.56, { d: 0.2, g: 0.7, lp: { freq: 2400, to: 160 } });
      tone(o, t + 0.56, { f: 110, to: 24, d: 0.7, g: 0.9 });
      for (let i = 0; i < 7; i++) noise(o, t + 0.57 + i * 0.035, { d: 0.04, g: 0.25, lp: { type: 'bandpass', freq: 700 + Math.random() * 1900, q: 6 } });
    },
    power: (o, t) => [110, 164.8, 220, 329.6].forEach((f, i) => {
      for (const det of [-9, 8]) tone(o, t + i * 0.06, { type: 'sawtooth', f, det, a: 0.25, d: 1.8, g: 0.035, lp: { freq: 500, to: 1500 } });
    }),
    cast: (o, t) => {
      tone(o, t, { type: 'sawtooth', f: 70, to: 210, d: 0.4, a: 0.2, g: 0.13, lp: { freq: 400, to: 1400 } });
      noise(o, t, { d: 0.5, a: 0.2, g: 0.2, lp: { type: 'bandpass', freq: 300, to: 1600, q: 0.8 } });
    },
    slam: (o, t) => {
      tone(o, t, { f: 88, to: 22, d: 1, g: 0.9 });
      noise(o, t, { d: 0.55, g: 0.5, lp: { freq: 1300, to: 90 } });
      noise(o, t + 0.1, { d: 0.8, a: 0.1, g: 0.13, lp: { freq: 600 } });
    },
    bolt: (o, t) => {
      noise(o, t, { d: 0.1, g: 0.6, lp: { type: 'highpass', freq: 1800 } });
      noise(o, t + 0.03, { d: 0.9, g: 0.4, lp: { freq: 900, to: 80 } });
    },
    ice: (o, t) => {
      for (let i = 0; i < 6; i++) bell(o, t + i * 0.025, 1500 + Math.random() * 2500, 0.03, 0.4, 1.7);
      noise(o, t, { d: 0.35, g: 0.25, lp: { type: 'highpass', freq: 2200 } });
    },
    arrow: (o, t) => noise(o, t, { d: 0.16, a: 0.01, g: 0.2, lp: { type: 'bandpass', freq: 2600, to: 1100, q: 2 } }),
    shot: (o, t) => {
      noise(o, t, { d: 0.45, a: 0.05, g: 0.24, lp: { type: 'bandpass', freq: 900, to: 260, q: 0.8 } });
      tone(o, t, { f: 210, to: 90, d: 0.3, g: 0.14 });
    },
    wind: (o, t) => growl(o, t, 92 + Math.random() * 40, 0.4, 0.13),
    roar: (o, t) => {
      growl(o, t, 58, 2.1, 0.85);
      growl(o, t + 0.1, 87, 1.8, 0.4);
      tone(o, t, { f: 44, to: 28, d: 2.2, a: 0.2, g: 0.5 });
    },
    drink: (o, t) => {
      for (let i = 0; i < 3; i++) tone(o, t + 0.25 + i * 0.13, { f: 260, to: 120, d: 0.1, g: 0.2 });
      bell(o, t + 0.66, 523, 0.07, 1.2, 1.5);
      bell(o, t + 0.72, 784, 0.05, 1.3, 1.5);
    },
    no: (o, t) => tone(o, t, { type: 'square', f: 105, to: 82, d: 0.16, g: 0.08, lp: { freq: 500 } }),
    level: (o, t) => [146.8, 220, 293.7, 349.2, 440].forEach((f, i) => bell(o, t + i * 0.11, f, 0.1, 2.2, 2)),
    won: (o, t) => {
      tone(o, t, { f: 73, d: 2.8, a: 0.02, g: 0.5 });
      [146.8, 220, 293.7].forEach((f) => bell(o, t, f, 0.1, 3, 2.02));
    },
    gate: (o, t) => {
      noise(o, t, { d: 1.6, a: 0.3, g: 0.3, lp: { type: 'bandpass', freq: 140, to: 80, q: 2 } });
      tone(o, t + 1, { f: 70, to: 30, d: 1, g: 0.5 });
    },
    dead: (o, t) => {
      bell(o, t, 65.4, 0.5, 5, 2.02);
      bell(o, t + 0.02, 98, 0.25, 4, 2.4);
      for (const f of [130.8, 155.6, 185]) for (const det of [-8, 8]) tone(o, t + 0.5, { type: 'sawtooth', f, det, a: 1.2, d: 4, g: 0.03, lp: { freq: 700, to: 200 } });
    },
    heart: (o, t) => {
      tone(o, t, { f: 62, to: 36, d: 0.16, g: 0.5 });
      tone(o, t + 0.22, { f: 54, to: 32, d: 0.2, g: 0.36 });
    },
    click: (o, t) => bell(o, t, 330, 0.07, 0.4, 2.1),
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
    setTimeout(() => g.disconnect(), 6000);
  }

  // ---- music: a cold choir in the ruins; war drums in a fight; for the great ones, all of it ----
  const CH = [[38, 50, 57, 62, 65], [34, 46, 53, 62, 65], [31, 43, 55, 58, 62], [33, 45, 57, 61, 64]];
  const LAMENT = [69, null, null, 70, null, 69, 65, null, 64, null, null, 62, null, null, null, null, 65, null, 64, null, 62, null, 61, null, 62, null, null, null, null, null, null, null];
  // many mouths: saws through two vowels
  function choir(t, m, d, g, v = 0) {
    for (const det of [-11, 4, 13]) for (const [f, k] of [[v ? 420 : 680, 1], [v ? 900 : 1150, 0.5]]) tone(music, t, { type: 'sawtooth', f: hz(m), det, a: Math.min(1.1, d * 0.3), d, g: g * k, lp: { type: 'bandpass', freq: f, q: 4 } });
  }
  const drum = (t, f, g) => {
    tone(music, t, { f: f * 1.9, to: f * 0.7, slide: 0.1, d: 0.5, g });
    noise(music, t, { d: 0.07, g: g * 0.3, lp: { freq: 1100, to: 200 } });
  };
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    const beat = want === 'great' ? 60 / (132 + size * 14) / 2 : want === 'fight' ? 60 / 112 / 2 : 60 / 52 / 2;
    if (nextAt < ctx.currentTime - 0.3) nextAt = ctx.currentTime + 0.05;
    while (nextAt < ctx.currentTime + 0.25) {
      if (want !== 'none') (want === 'calm' ? calm : war)(nextAt, step, beat);
      nextAt += beat;
      step++;
    }
  }
  function calm(t, n, beat) {
    const c = CH[Math.floor(n / 16) % 4];
    const e = n % 16;
    if (e === 0) {
      for (const det of [-7, 7]) tone(music, t, { type: 'sawtooth', f: hz(c[0]), det, a: 2, d: beat * 18, g: 0.07, lp: { freq: 190 } });
      for (const m of c.slice(2)) choir(t, m, beat * 16, 0.035, 1);
      tone(music, t, { f: 60, to: 34, d: 1.6, g: 0.28 });
    }
    const m = LAMENT[n % 32];
    if (m && Math.floor(n / 32) % 2) choir(t, m + 12, beat * 3.4, 0.03);
    else if (m) bell(music, t, hz(m), 0.045, 3.2, 2.01);
  }
  function war(t, n, beat) {
    const big = want === 'great';
    const e = n % 16;
    const c = CH[Math.floor(n / 16) % 4];
    const root = c[0];
    // drums
    const hits = big ? [0, 3, 6, 8, 11, 12, 14] : [0, 3, 6, 10, 12];
    if (hits.includes(e)) drum(t, e === 0 || e === 8 ? 46 : 62, e === 0 ? 0.55 : 0.32);
    if (big && e % 4 === 2) noise(music, t, { d: 0.16, g: 0.1, lp: { type: 'bandpass', freq: 1700, q: 0.7 } });
    if (big && size > 0.5) noise(music, t, { d: 0.035, g: 0.035, lp: { type: 'highpass', freq: 6500 } });
    // low strings, sawing
    const r = [0, 0, 12, 0, 0, 3, 0, 1][n % 8];
    if (big || e % 2 === 0) for (const det of [-8, 8]) tone(music, t, { type: 'sawtooth', f: hz(root + r), det, a: 0.01, d: beat * (big ? 0.9 : 1.7), g: big ? 0.1 : 0.075, lp: { freq: big ? 620 + size * 400 : 420, to: 200 } });
    if (e === 0) {
      for (const m of c.slice(2)) choir(t, m + (big && size > 0.5 ? 12 : 0), beat * 15, big ? 0.06 : 0.022, big ? 0 : 1);
      // brass
      if (big) for (const m of [root + 12, root + 19]) for (const det of [-6, 6]) tone(music, t, { type: 'sawtooth', f: hz(m), det, a: 0.12, d: beat * 9, g: 0.06, lp: { freq: 500, to: 1300 } });
    }
    if (big && e % 4 === 0 && Math.floor(n / 64) % 2) {
      const m = [74, 77, 76, 74, 73, 74, 70, 69, 67, 70, 69, 65, 64, 65, 62, 61][Math.floor(n / 4) % 16];
      choir(t, m, beat * 4.2, 0.07);
    }
    if (danger > 0 && e % 8 === 0) S.heart(music, t);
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
