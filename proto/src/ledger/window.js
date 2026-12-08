// The Ledger's look (proto/DESIGN.md §10; styles/ledger.css): its window (a hud.panel that never
// pauses), the slip it pops when it has something new, the moment of a stage-up, the sigil in the
// corner, and a soft quill-and-heartbeat sound. Dark parchment, ink that writes itself, a slight
// shimmer: never the HUD's look. Its words are in words.js; nothing here decides what is true.

import { STAGES, STAGE_NUMERAL } from './gates.js';
import { MOMENTS } from './words.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Ink that writes itself: each character fades in after the one before.
export function inkHTML(text, { delay = 0, speed = 18 } = {}) {
  let i = 0;
  return [...String(text)]
    .map((ch) => {
      if (ch === ' ') return ' ';
      const d = (delay + (i++ * 1000) / speed / 1000).toFixed(3);
      return `<span class="tw-ink-ch" style="animation-delay:${d}s">${esc(ch)}</span>`;
    })
    .join('');
}

// The window's body. state: { stage, foes: [{ foeId, name, lines: [{ text, obsKey, fresh }] }],
// waiting, flicker, note }.
export function renderWindow(body, state) {
  const { stage } = state;
  body.innerHTML = '';
  const page = document.createElement('div');
  page.className = `tw-ledger-page tw-ledger-s${stage}${state.flicker ? ' tw-ledger-flicker' : ''}`;
  const pages = [1, 2, 3, 4]
    .map((n) => `<span class="tw-ledger-mark${n <= stage ? ' tw-on' : ''}" title="${n <= stage ? esc(STAGES[n]) : 'An unopened page'}">${n <= stage ? STAGE_NUMERAL[n] : '·'}</span>`)
    .join('');
  let html = `<div class="tw-ledger-head"><span class="tw-ledger-sigil" aria-hidden="true"></span><div><div class="tw-ledger-stage">${esc(STAGES[stage] || '')}</div><div class="tw-ledger-marks">${pages}</div></div></div>`;
  if (!state.foes.length) html += `<p class="tw-ledger-line tw-ledger-quiet">${esc(MOMENTS.empty)}</p>`;
  let delay = 0;
  for (const f of state.foes) {
    html += `<section class="tw-ledger-foe" data-foe="${esc(f.foeId)}"><h3 class="tw-ledger-name">${esc(f.name)}</h3>`;
    for (const l of f.lines) {
      html += `<p class="tw-ledger-line${l.fresh ? ' tw-fresh' : ''}" data-obs="${esc(l.obsKey)}">${l.fresh ? inkHTML(l.text, { delay }) : esc(l.text)}</p>`;
      if (l.fresh) delay += 0.25;
    }
    html += '</section>';
  }
  if (state.note) html += `<p class="tw-ledger-line tw-ledger-note">${inkHTML(state.note, { delay })}</p>`;
  if (state.waiting) html += `<p class="tw-ledger-line tw-ledger-quiet">${esc(MOMENTS.waiting)}</p>`;
  html += `<p class="tw-ledger-foot"><span class="tw-key">L</span> close</p>`;
  page.innerHTML = html;
  body.appendChild(page);
}

// The slip it pops by itself (slot 'ledger'): one fresh line, then it fades. Closable.
export function showSlip(slot, { text, kicker = 'The Ledger', ms = 5200, onClose = null }) {
  slot.querySelector('.tw-ledger-slip')?.remove();
  const s = document.createElement('div');
  s.className = 'tw-ledger-slip';
  s.innerHTML = `<button type="button" class="tw-ledger-x" aria-label="Close" title="Close">×</button><div class="tw-ledger-kicker">${esc(kicker)}</div><p class="tw-ledger-line">${inkHTML(text)}</p><div class="tw-ledger-hint"><span class="tw-key">L</span> open the Ledger</div>`;
  slot.appendChild(s);
  let gone = false;
  const close = () => {
    if (gone) return;
    gone = true;
    s.classList.add('tw-out');
    setTimeout(() => s.remove(), 450);
    onClose?.();
  };
  s.querySelector('.tw-ledger-x').addEventListener('click', close);
  s.addEventListener('pointerdown', (e) => e.stopPropagation());
  const timer = setTimeout(close, ms);
  return {
    el: s,
    close() {
      clearTimeout(timer);
      close();
    },
  };
}

// The moment of an awakening or a stage-up: ink spreading over the screen, a title writing itself.
export function showMoment(root, { kicker, title, sub, stage, ms = 2600 }) {
  root.querySelector('.tw-ledger-moment')?.remove();
  const m = document.createElement('div');
  m.className = `tw-ledger-moment tw-ledger-s${stage}`;
  m.setAttribute('aria-live', 'polite');
  m.innerHTML = `<div class="tw-ledger-bloom"></div><div class="tw-ledger-moment-box"><div class="tw-ledger-kicker">${esc(kicker)}</div><div class="tw-ledger-moment-title">${inkHTML(title, { speed: 10, delay: 0.25 })}</div><div class="tw-ledger-moment-sub">${inkHTML(sub, { delay: 0.9, speed: 30 })}</div></div>`;
  root.appendChild(m);
  setTimeout(() => m.classList.add('tw-out'), ms);
  setTimeout(() => m.remove(), ms + 700);
  return m;
}

// The sigil in the corner (only once it is awake): a small eye of ink; it flickers on Truth-sense.
export function renderSigil(slot, { stage, flicker = false, onClick }) {
  let s = slot.querySelector('.tw-ledger-chip');
  if (stage < 1) {
    s?.remove();
    return null;
  }
  if (!s) {
    s = document.createElement('button');
    s.type = 'button';
    s.className = 'tw-ledger-chip';
    s.addEventListener('pointerdown', (e) => e.stopPropagation());
    s.addEventListener('click', () => onClick?.());
    slot.appendChild(s);
  }
  s.title = `The Ledger: ${STAGES[stage]} (L)`;
  s.innerHTML = `<span class="tw-ledger-sigil" aria-hidden="true"></span><span class="tw-ledger-chip-text">${STAGE_NUMERAL[stage]}</span><span class="tw-key">L</span>`;
  s.classList.toggle('tw-ledger-flicker', !!flicker);
  return s;
}

// A soft quill scratch and a heartbeat, made with WebAudio (no files). Silent when audio is off.
// The game's audio engine routes it (routeInkSound, proto/src/audio): through its effects group,
// so the volume, mute and the pause apply; silent before the player's first click.
let ctx = null;
let route = null;
export function routeInkSound(fn) {
  route = typeof fn === 'function' ? fn : null;
}
export function inkSound(kind = 'quill') {
  try {
    let dest = null;
    if (route) {
      const r = route();
      if (!r) return;
      ctx = r.ctx;
      dest = r.out;
    } else {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      ctx ||= new AC();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      dest = ctx.destination;
    }
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    out.connect(dest);
    if (kind === 'heart') {
      for (const [dt, f] of [
        [0, 58],
        [0.22, 52],
      ]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, t + dt);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + dt);
        g.gain.exponentialRampToValueAtTime(0.22, t + dt + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.2);
        o.connect(g).connect(dest);
        o.start(t + dt);
        o.stop(t + dt + 0.25);
      }
      return;
    }
    // quill: a few short bursts of filtered noise
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.5 + 0.5 * Math.sin(i / 900));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    src.connect(bp).connect(g).connect(dest);
    src.start(t);
    src.stop(t + 0.5);
  } catch {
    /* no sound is fine */
  }
}
