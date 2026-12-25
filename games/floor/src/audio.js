// Music and sound made in code. Three quiet pieces: day, suspicion, night. Nothing is loaded.
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
export class Sound {
  constructor() { this.music = 0.5; this.effects = 0.6; this.mode = null; this.ctx = null; }
  start(ctx = null) {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!ctx && !A) return;
    this.ctx = ctx || new A();
    const c = this.ctx;
    this.master = c.createDynamicsCompressor();
    this.master.threshold.value = -14;
    this.master.connect(c.destination);
    this.mg = c.createGain();
    this.eg = c.createGain();
    this.mg.connect(this.master);
    this.eg.connect(this.master);
    // a small room: one short echo
    this.echo = c.createDelay(1);
    this.echo.delayTime.value = 0.31;
    const fb = c.createGain();
    fb.gain.value = 0.28;
    const lp = c.createBiquadFilter();
    lp.frequency.value = 1800;
    this.echo.connect(lp); lp.connect(fb); fb.connect(this.echo); fb.connect(this.mg);
    this.volumes();
    this.next = c.currentTime + 0.1;
    this.bar = 0;
  }
  volumes() { if (!this.ctx) return; const t = this.ctx.currentTime; this.mg.gain.setTargetAtTime(this.music * 1.6, t, 0.1); this.eg.gain.setTargetAtTime(this.effects * 1.8, t, 0.05); }
  note(t, midi, dur, gain, { type = 'triangle', cut = 1800, a = 0.01, out = this.mg, wet = true, det = 0 } = {}) {
    const c = this.ctx;
    const o = c.createOscillator();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = hz(midi);
    o.detune.value = det;
    f.frequency.value = cut;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(out);
    if (wet && out === this.mg) g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  hiss(t, dur, gain, freq = 5000, out = this.eg, q = 1) {
    const c = this.ctx;
    this.buf ||= (() => { const b = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = b.getChannelData(0); let s = 7; for (let i = 0; i < d.length; i++) d[i] = ((s = (s * 16807) % 2147483647) / 1073741823.5) - 1; return b; })();
    const n = c.createBufferSource();
    n.buffer = this.buf;
    n.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(g); g.connect(out);
    n.start(t, (t * 0.37) % 0.5);
    n.stop(t + dur + 0.02);
  }
  // Called every frame: writes the next bar a little ahead of time.
  tick(mode) {
    if (!this.ctx) return;
    if (mode !== this.mode) { this.mode = mode; this.bar = 0; }
    const now = this.ctx.currentTime;
    if (this.next < now - 1) this.next = now + 0.05;
    while (this.next < now + 0.6) { this.next += this[mode](this.next, this.bar++); }
  }
  // Day: a soft, slightly crooked kitchen waltz.
  day(t, n) {
    const beat = 0.56;
    const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62], [57, 60, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59]];
    const ch = chords[n % 8];
    this.note(t, ch[0] - 12, beat * 2.6, 0.2, { type: 'sine', cut: 500, wet: false });
    for (const b of [1, 2]) ch.slice(1).forEach((m, i) => this.note(t + beat * b + i * 0.012, m, 0.5, 0.045, { cut: 1500 }));
    const mel = [[76, 0, 1.5], [74, 1.5, 0.5], [72, 2, 1], [69, 0, 2], [71, 2, 1], [74, 0, 1.5], [71, 1.5, 1.5], [67, 0, 2.5], [72, 0, 1], [76, 1, 1], [79, 2, 1], [77, 0, 2], [74, 2, 0.5], [74, 0, 1], [71, 1, 1], [67, 2, 1], [72, 0, 3]];
    const bars = [[0, 1, 2], [3, 4], [5, 6], [7], [8, 9, 10], [11, 12], [13, 14, 15], [16]];
    if (Math.floor(n / 8) % 2 === 0 || n % 8 > 3) for (const i of bars[n % 8]) { const [m, b, d] = mel[i]; this.note(t + b * beat, m, d * beat + 0.5, 0.075, { type: 'triangle', cut: 2400 }); this.note(t + b * beat, m + 12, 0.25, 0.018, { type: 'sine', cut: 4000 }); }
    this.hiss(t + beat, 0.05, 0.03, 6500, this.mg); this.hiss(t + beat * 2, 0.05, 0.02, 6500, this.mg);
    return beat * 3;
  }
  // Suspicion: a low pulse, close notes that rub against each other.
  tense(t, n) {
    const beat = 0.5;
    for (let i = 0; i < 4; i++) { this.note(t + i * beat, 33 + [0, 0, 1, 0][n % 4], 0.42, 0.24, { type: 'sine', cut: 300, wet: false }); if (i % 2 === 0) this.note(t + i * beat + 0.14, 33, 0.25, 0.14, { type: 'sine', cut: 260, wet: false }); }
    const p = [57, 60, 63, 62, 57, 60, 64, 63];
    for (let i = 0; i < 8; i++) if ((i + n) % 3 !== 1) this.note(t + (i * beat) / 2, p[(i + n * 3) % 8] + (n % 4 === 3 ? 1 : 0), 0.28, 0.04, { cut: 1100 });
    this.note(t, 69 + (n % 2), beat * 4.2, 0.025, { type: 'sawtooth', cut: 700, a: 0.8 });
    this.hiss(t + beat, 0.09, 0.05, 2600, this.mg); this.hiss(t + beat * 3, 0.09, 0.05, 2600, this.mg);
    return beat * 4;
  }
  // Night: almost nothing. A long low breath, now and then one far bell.
  night(t, n) {
    this.note(t, [33, 32, 33, 29][n % 4], 6.4, 0.13, { type: 'sine', cut: 220, a: 2.4, wet: false });
    this.note(t + 0.4, [45, 44, 48, 41][n % 4], 5.6, 0.02, { type: 'sawtooth', cut: 330, a: 2.4 });
    if (n % 2) this.note(t + 1.7 + (n % 3) * 0.6, [81, 76, 80, 72][(n >> 1) % 4], 2.6, 0.022, { type: 'sine', cut: 3000 });
    return 6;
  }
  fx(kind) {
    if (!this.ctx || this.ctx.state === 'suspended') return;
    const t = this.ctx.currentTime + 0.005;
    const e = { out: this.eg, wet: false };
    const n = (d, m, l, g, o = {}) => this.note(t + d, m, l, g, { ...e, ...o });
    if (kind === 'click') n(0, 76, 0.07, 0.1, { type: 'square', cut: 1800 });
    else if (kind === 'paper') { this.hiss(t, 0.16, 0.22, 3800, this.eg, 0.6); this.hiss(t + 0.12, 0.2, 0.14, 5200, this.eg, 0.6); }
    else if (kind === 'step') this.hiss(t, 0.05, 0.05, 420, this.eg, 1.5);
    else if (kind === 'ask') { n(0, 67, 0.2, 0.14); n(0.12, 72, 0.3, 0.14); }
    else if (kind === 'true') { n(0, 72, 0.25, 0.13); n(0.1, 76, 0.25, 0.13); n(0.2, 79, 0.5, 0.13); }
    else if (kind === 'vague') { n(0, 65, 0.3, 0.13); n(0.16, 64, 0.5, 0.12); }
    else if (kind === 'wrong') { n(0, 50, 0.6, 0.22, { type: 'sawtooth', cut: 900 }); n(0.02, 51, 0.7, 0.18, { type: 'sawtooth', cut: 800 }); }
    else if (kind === 'chore') { n(0, 74, 0.15, 0.12); n(0.09, 81, 0.3, 0.12); }
    else if (kind === 'seen') { n(0, 63, 0.12, 0.2, { type: 'square', cut: 1300 }); n(0.13, 69, 0.3, 0.2, { type: 'square', cut: 1300 }); }
    else if (kind === 'enter') { for (let i = 0; i < 9; i++) n(i * 0.06, 36 + i * 3, 0.7, 0.1, { type: 'sawtooth', cut: 600 + i * 130 }); this.hiss(t, 0.9, 0.16, 700, this.eg, 0.5); }
    else if (kind === 'leave') { for (let i = 0; i < 9; i++) n(i * 0.07, 62 - i * 3, 0.9, 0.11, { type: 'sawtooth', cut: 1500 - i * 130 }); this.hiss(t + 0.2, 1.2, 0.16, 500, this.eg, 0.5); }
    else if (kind === 'morning') [72, 76, 79, 84].forEach((m, i) => n(i * 0.13, m, 0.8, 0.09));
    else if (kind === 'evening') [64, 60, 57].forEach((m, i) => n(i * 0.2, m, 0.9, 0.12));
    else if (kind === 'whisper') for (let i = 0; i < 5; i++) this.hiss(t + i * 0.09, 0.07, 0.1, 2300 + (i % 3) * 900, this.eg, 2);
    else if (kind === 'lose') [57, 56, 52, 45].forEach((m, i) => n(i * 0.28, m, 1.3, 0.2, { type: 'sawtooth', cut: 900 }));
    else if (kind === 'win') [57, 64, 69, 72, 76, 81].forEach((m, i) => n(i * 0.14, m, 1.6, 0.13));
    else if (kind === 'award') [79, 83, 86].forEach((m, i) => n(i * 0.09, m, 0.6, 0.1));
  }
}
