// Toasts: short notices that stack under the quest line and fade on their own.
// Repeated pickups merge into one growing toast ("+5 Wood") instead of a flood.
// In play the stack keeps clear of speech bubbles, the player, Lyra and the HUD: it
// takes the first free slot under the quest line (or low on the screen), stays put
// while that slot stays free, and waits out of sight (not aging) when nothing is free.
// A phone shows one notice at a time (the rest wait their turn, not aging); a tap on a
// notice puts it away. While a panel is open, notices wait for it to close, except
// the answer to a tap in it (raised within ANSWER_WINDOW of a tap or key in the
// panel: "Game saved", "Not enough coin"), which shows along the bottom edge, clear
// of the panel's title and close button. The world's news (Lyra leaving, a mission
// step) never covers a panel's buttons.

import { godEye } from '../god/focus.js';
import { h, icon, setText } from './dom.js';
import { placeStack } from './village_view.js';
import { holderOf } from '../core/party.js';
import { NOTICE_ICON, NOTICE_KEEP, stampNotice } from './notices.js';

const ICON_FOR = NOTICE_ICON;
// How long a notice stays: longer than Version 12's when it is alone on screen (the author
// asked for notices that do not vanish so fast)...
const LIFE = { info: 5.5, good: 5.5, warn: 7, quest: 8, lyra: 6, item: 4 };
// ...but on a phone, which shows one at a time, a notice with others waiting behind it keeps
// Version 12's time, so a burst of five is through in about Version 12's 11-13 s, not 17-19
// (round 16, scan #23). Every notice is kept in Notices besides.
const LIFE_WAITING = { info: 3.6, good: 3.6, warn: 5, quest: 6, lyra: 4.5, item: 2.6 };
const MAX_VISIBLE = 4;
const MAX_VISIBLE_SMALL = 1; // phones: one at a time, the others wait their turn
const PLACE_EVERY = 0.1;
const HOLD_AFTER_PRESS = 250; // ms the stack stays put after a press on it ends (its click lands)
const ANSWER_WINDOW = 2500; // ms after a tap in a panel: a notice then is its answer

// HUD pieces the stack must never cover (the chat is handled on its own).
// Also the fallen screen (its Call for help is the one thing to tap then) and the move
// stick (a notice over it took the thumb meant for walking or crawling).
const HUD_SELECTOR = '.hud .card, .hud-btn, .quest-line, .listen-prompt, .interact-prompt, .cmdbar, .orders-btn, .tbtn, .jobs-menu, .fps, .sv-fallen, .stick-zone .stick';

// Where an element's words actually are (a block heading is wider than its text).
function textBox(el) {
  if (!el) return null;
  let box = null;
  try {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      range.selectNodeContents(n);
      const b = range.getBoundingClientRect();
      if (!b.width) continue;
      box = box ? { left: Math.min(box.left, b.left), top: Math.min(box.top, b.top), right: Math.max(box.right, b.right), bottom: Math.max(box.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    }
  } catch {
    return el.getBoundingClientRect();
  }
  return box ? { ...box, width: box.right - box.left, height: box.bottom - box.top } : null;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class Toasts {
  constructor(ui) {
    this.ui = ui;
    this.el = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    // A tap puts a notice away (and lets the next one in).
    this.el.addEventListener('click', (e) => {
      const el = e.target.closest?.('.toast');
      const t = el && this.items.find((x) => x.el === el);
      if (t) this._leave(t);
    });
    // A finger (or the mouse) pressed on a notice holds the stack where it is until the
    // press is over: it never slides out from under the tap that would put it away (the
    // stack is re-placed ten times a second to keep clear of moving bubbles and people).
    this.pressed = false;
    this.releasedAt = -Infinity;
    this.el.addEventListener('pointerdown', () => {
      this.pressed = true;
    });
    if (typeof document !== 'undefined') {
      const up = () => {
        if (!this.pressed) return;
        this.pressed = false;
        this.releasedAt = now();
      };
      document.addEventListener('pointerup', up, true);
      document.addEventListener('pointercancel', up, true);
    }
    this.items = [];
    // Every notice, for the Notices panel (notices.js): { text, kind, title, gt } with gt the
    // game clock it was raised at; the newest NOTICE_KEEP, saved with the game.
    /** @type {{ text: string, kind: string, title: string|null, gt: number|null }[]} */
    this.history = [];
    this.historyVersion = 0;
    this.placeT = 0;
    this.placed = false; // inline position in use (else the stylesheet places the stack)
    this.lastY = null;
    this.lastX = null;
    this.waiting = false; // no free slot: hidden, and not aging
    this.panelMode = null; // a panel is open: 'one-up' | 'on-head' (see setPanelMode)
    this._bubbles = [];
    // When the player last tapped (or pressed a key) in a panel: a notice raised just
    // after is the answer to it and shows at once; any other waits for the panel to close.
    this.lastPanelAct = -Infinity;
    if (typeof document !== 'undefined') {
      const note = (e) => {
        if (e.target?.closest?.('.layer-modal, .modal-layer')) this.lastPanelAct = now();
      };
      document.addEventListener('pointerdown', note, true);
      document.addEventListener('keydown', note, true);
    }
  }

  // Is a notice raised now the answer to something done in the open panel? (Her
  // answers in her Mind, where the Ask row is, always are.)
  answersPanel() {
    return !!this.ui.stack?.length && now() - this.lastPanelAct < ANSWER_WINDOW;
  }

  maxVisible() {
    const root = this.ui.root;
    const w = root?.clientWidth || 1280;
    const hgt = root?.clientHeight || 720;
    return w < 640 || hgt < 520 ? MAX_VISIBLE_SMALL : MAX_VISIBLE;
  }

  // kind: info | good | warn | quest | lyra | item. key merges updates into one toast.
  show(text, kind = 'info', { key = null, iconUrl = null, title = null } = {}) {
    const msg = String(text ?? '').trim();
    if (!msg) return null;
    if (key) {
      const same = this.items.find((t) => t.key === key && !t.leaving);
      if (same) {
        // A keyed toast is one running notice: its words, title and tone all follow the latest.
        setText(same.textEl, msg);
        if (same.titleEl) setText(same.titleEl, title || '');
        if (kind !== same.kind) {
          same.el.classList.remove(`toast-${same.kind}`);
          same.el.classList.add(`toast-${kind}`);
          same.kind = kind;
          same.life = LIFE[kind] ?? 3.6;
        }
        same.text = msg;
        same.age = 0;
        this.noteHistory(same, msg, kind, title);
        same.el.classList.remove('bump');
        void same.el.offsetWidth; // restart the bump animation
        same.el.classList.add('bump');
        return same;
      }
    }
    const last = this.items[this.items.length - 1];
    if (last && !last.leaving && last.text === msg) {
      last.age = 0;
      return last;
    }
    const ic = iconUrl ? h('img', { class: 'px-icon toast-icon item-img', alt: '', src: iconUrl }) : icon(ICON_FOR[kind] || 'scroll', 'toast-icon');
    const textEl = h('span', { class: 'toast-text', text: msg });
    // Keyed toasts always carry a title slot, so a later update can add or change it.
    const titleEl = title || key ? h('strong', { class: 'toast-title', text: title || '' }) : null;
    const body = titleEl ? h('div', { class: 'toast-body' }, titleEl, textEl) : textEl;
    const el = h('div', { class: `toast toast-${kind}`, title: 'Tap to put away' }, ic, body);
    const t = { el, textEl, titleEl, text: msg, kind, key, age: 0, life: LIFE[kind] ?? 3.6, leaving: false, inPanel: this.answersPanel() || (kind === 'lyra' && this.ui.top?.()?.id === 'mind') };
    this.items.push(t);
    this.el.appendChild(el);
    // Kept in Notices (stamped with the game's clock).
    this.noteHistory(t, msg, kind, title);
    this.placeT = 0; // place the grown stack on the next step
    // Too many waiting: the oldest go (a phone keeps a short queue, not a flood).
    const cap = this.maxVisible() === MAX_VISIBLE_SMALL ? 4 : MAX_VISIBLE;
    while (this.items.filter((x) => !x.leaving).length > cap) {
      const old = this.items.find((x) => !x.leaving);
      this._leave(old);
    }
    this.queue();
    return t;
  }

  // Log a notice in Notices; a keyed notice updated in place updates its one entry ("+5 Wood"
  // grows), unless it changed its tone: a boss's map mark that became the warning before its
  // arena is two things the game told you, and Notices keeps both (round 16 merge, §41.0).
  noteHistory(t, msg, kind, title) {
    const entry = stampNotice(this.ui?.game, { text: msg, kind, title });
    if (t?.hist && this.history.includes(t.hist) && t.hist.kind === entry.kind) Object.assign(t.hist, entry);
    else {
      this.history.push(entry);
      if (t) t.hist = entry;
      if (this.history.length > NOTICE_KEEP) this.history.splice(0, this.history.length - NOTICE_KEEP);
    }
    this.historyVersion++;
  }

  // A saved log back (or an empty one for a new game).
  setHistory(list) {
    this.history = Array.isArray(list) ? list.slice(-NOTICE_KEEP) : [];
    this.historyVersion++;
  }

  // How long notice t stays now: on a phone, Version 12's time while others wait behind it.
  lifeOf(t) {
    if (this.maxVisible() !== MAX_VISIBLE_SMALL) return t.life;
    const waiting = this.items.some((x) => x !== t && !x.leaving && x.queued);
    return waiting ? Math.min(t.life, LIFE_WAITING[t.kind] ?? 3.6) : t.life;
  }

  _leave(t) {
    if (!t || t.leaving) return;
    t.leaving = true;
    t.el.classList.add('leaving');
    setTimeout(() => {
      t.el.remove();
      const i = this.items.indexOf(t);
      if (i >= 0) this.items.splice(i, 1);
    }, 320);
  }

  // Only so many notices show at once (one on a phone): the rest wait their turn.
  // While a panel is open, only notices raised since it opened may show.
  queue() {
    const max = this.maxVisible();
    const panel = !!this.ui.stack?.length;
    let n = 0;
    for (const t of this.items) {
      if (t.leaving) continue;
      const ok = (!panel || t.inPanel) && n < max;
      if (ok) n++;
      t.queued = !ok;
      t.el.classList.toggle('queued', !ok);
    }
  }

  clear() {
    for (const t of [...this.items]) this._leave(t);
  }

  // Put away the running notice under `key` (it no longer holds: the one it named is up, or
  // dead). A key ending in '*' puts away every notice whose key starts with the rest.
  dismiss(key) {
    if (!key) return false;
    const prefix = key.endsWith('*') ? key.slice(0, -1) : null;
    let any = false;
    for (const t of [...this.items]) {
      if (t.leaving || !t.key || (prefix != null ? !t.key.startsWith(prefix) : t.key !== key)) continue;
      this._leave(t);
      any = true;
    }
    return any;
  }

  // Is a press on the stack under way (or just over, its click still to come)?
  held() {
    return this.pressed || now() - this.releasedAt < HOLD_AFTER_PRESS;
  }

  update(dt) {
    // A notice from inside a panel goes back to waiting like any other once it closes.
    if (!this.ui.stack?.length) for (const t of this.items) t.inPanel = false;
    this.queue();
    this.placeT -= dt;
    if (this.placeT <= 0 && !this.held()) {
      this.placeT = PLACE_EVERY;
      this.place();
    }
    if (this.waiting) return;
    for (let i = 0; i < this.items.length; i++) {
      const t = this.items[i];
      // A notice waiting its turn (no room for it yet) does not age.
      if (t.leaving || t.deferred || t.queued) continue;
      t.age += dt;
      if (t.age >= this.lifeOf(t)) this._leave(t);
    }
  }

  // ---------- keeping clear ----------

  setDeferred(t, on) {
    if (t.deferred === on) return;
    t.deferred = on;
    t.el.classList.toggle('deferred', on);
  }

  unplace() {
    for (const t of this.items) this.setDeferred(t, false);
    this.setPanelMode(null);
    if (!this.placed && !this.waiting) return;
    this.placed = false;
    this.waiting = false;
    this.lastY = null;
    this.lastX = null;
    const st = this.el.style;
    st.top = st.left = st.bottom = st.transform = st.visibility = '';
    this.el.classList.remove('placed');
  }

  // A panel is open. 'one-up': only the newest notice shows, in the stylesheet's place.
  // 'on-head': the newest notice becomes an opaque banner laid over the panel's title
  // row, from its left edge to the close button. `box` is { x, y, w, h } relative to
  // the UI root. null: the stylesheet's way.
  setPanelMode(mode, box = null) {
    const st = this.el.style;
    if (!mode) {
      if (!this.panelMode) return;
      this.panelMode = null;
      this.el.classList.remove('on-head', 'one-up');
      st.removeProperty('top');
      st.left = st.width = st.transform = '';
      st.removeProperty('--head-h');
      return;
    }
    this.panelMode = mode;
    this.el.classList.toggle('on-head', mode === 'on-head');
    this.el.classList.toggle('one-up', mode === 'one-up');
    // The newest notice still showing is the one on screen; the others age unseen.
    const live = this.items.filter((t) => !t.leaving && !t.queued);
    for (const t of this.items) t.el.classList.toggle('head-pick', t === live[live.length - 1]);
    if (!box) return;
    st.setProperty('top', `${Math.round(box.y)}px`, 'important'); // over .modal-open's !important
    st.left = `${Math.round(box.x)}px`;
    st.width = `${Math.round(box.w)}px`;
    st.transform = 'none';
    st.setProperty('--head-h', `${Math.round(box.h)}px`);
  }

  // Notices while a panel is open. The whole stack shows above the panel when it fits
  // (a short panel), else only the newest notice does. With no room above, a desktop
  // keeps that notice in the stylesheet's place on the panel's top edge if it covers
  // neither the title nor the close button; otherwise (and always on a phone) it
  // becomes the banner over the title row.
  placeOverPanel() {
    const ui = this.ui;
    const root = ui.root;
    const top = ui.top?.();
    if (!top?.el || !top.head || !root) {
      this.unplace();
      return;
    }
    // A phone: the newest notice raised in the panel sits along the bottom edge (the
    // stylesheet's .modal-open rule); the panel's title and ✕ stay clear.
    if (this.maxVisible() === MAX_VISIBLE_SMALL) {
      this.unplace();
      return;
    }
    const rb = root.getBoundingClientRect();
    const room = top.el.getBoundingClientRect().top - rb.top - 14;
    // Measured in the stylesheet's layout, all in one step (nothing paints between).
    this.unplace();
    if (room >= this.el.offsetHeight) return;
    const live = this.items.filter((t) => !t.leaving && !t.queued);
    const newest = live[live.length - 1];
    if (!newest) return;
    this.setPanelMode('one-up');
    if (room >= newest.el.offsetHeight + 8) return;
    const cr = top.closeBtn?.getBoundingClientRect?.();
    if (this.maxVisible() !== MAX_VISIBLE_SMALL) {
      const nr = newest.el.getBoundingClientRect();
      const hit = (a, b) => !!a && !!b && b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      if (!hit(nr, cr) && !hit(nr, textBox(top.head.querySelector('.panel-heading')))) return;
    }
    const hr = top.head.getBoundingClientRect();
    const x = hr.left - rb.left + 4;
    const right = cr && cr.width ? cr.left - rb.left - 6 : hr.right - rb.left - 4;
    this.setPanelMode('on-head', { x, y: hr.top - rb.top + 4, w: Math.max(120, right - x), h: Math.max(32, hr.height - 8) });
  }

  // Everything the stack must keep clear of, in CSS px relative to the UI root.
  obstacles(root, rootBox) {
    const g = this.ui.game;
    const rel = (r) => ({ x: r.left - rootBox.left, y: r.top - rootBox.top, w: r.width, h: r.height });
    const out = [];
    for (const el of root.querySelectorAll(HUD_SELECTOR)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push(rel(r));
    }
    // The speakers' bubbles, and the player and whoever walks with them.
    try {
      for (const b of g.bubbles?.screenRects?.(this._bubbles) || []) out.push(b);
    } catch {
      /* bubbles are optional */
    }
    for (const a of [g.player, holderOf(g)]) {
      if (!a || a.removed || !g.renderer?.worldToCss) continue;
      try {
        const p0 = g.renderer.worldToCss(a.x - 9, a.y - 28);
        const p1 = g.renderer.worldToCss(a.x + 9, a.y + 3);
        out.push({ x: p0.x, y: p0.y, w: p1.x - p0.x, h: p1.y - p0.y });
      } catch {
        /* no renderer yet */
      }
    }
    return out;
  }

  // Put the stack where it covers nothing that matters. Only in play with no panel open:
  // panels sit over the world (and its bubbles), and the stylesheet places notices there.
  // When the whole stack fits nowhere, the oldest notices show first and the rest wait
  // their turn; when not even one fits, they all wait out of sight.
  place() {
    const ui = this.ui;
    const g = ui.game;
    const root = ui.root;
    const live = this.items.filter((t) => !t.leaving && !t.queued);
    // A god game (DESIGN §43): notices sit under the god's top bar (god.css).
    if (godEye(g) && !ui.stack?.length) {
      this.unplace();
      return;
    }
    if (live.length && ui.stack?.length) {
      this.placeOverPanel();
      return;
    }
    if (!root || !live.length || g?.state !== 'playing' || ui.stack?.length) {
      this.unplace();
      return;
    }
    const W = root.clientWidth;
    const H = root.clientHeight;
    if (!W || !H) return;
    const rootBox = root.getBoundingClientRect();
    const obstacles = this.obstacles(root, rootBox);
    // The open chat takes its side of the screen: the stack centers in what is left.
    let left = 0;
    let right = W;
    let bottom = H - 8;
    const chat = ui.chat?.isOpen?.() ? ui.chat.el : null;
    if (chat) {
      const r = chat.getBoundingClientRect();
      const c = { x: r.left - rootBox.left, y: r.top - rootBox.top, w: r.width, h: r.height };
      if (c.x > W * 0.3) right = c.x;
      else if (c.y > H * 0.25) bottom = Math.min(bottom, c.y - 6);
      else left = c.x + c.w;
    }
    this.placed = true;
    this.el.classList.add('placed');
    const st = this.el.style;
    let spot = null;
    for (let k = live.length; k >= 1 && !spot; k--) {
      for (let i = 0; i < live.length; i++) this.setDeferred(live[i], i >= k);
      const w = this.el.offsetWidth;
      const hgt = this.el.offsetHeight;
      if (!w || !hgt) return;
      // Centered first, then along the left or right edge.
      const xs = [Math.round(left + Math.max(6, (right - left - w) / 2)), Math.round(left + 8), Math.round(right - w - 8)].filter((x, i, a) => a.indexOf(x) === i && x >= left && x + w <= right + 1);
      if (this.lastX !== null && xs.includes(this.lastX)) xs.sort((a, b) => (a === this.lastX ? -1 : b === this.lastX ? 1 : 0));
      for (const x of xs) {
        spot = placeStack({ w, h: hgt, viewW: W, top: 8, bottom, obstacles, prefer: x === this.lastX ? this.lastY : null, x, step: 6, pad: 6 });
        if (spot) break;
      }
    }
    if (!spot) {
      // Nowhere free right now (a crowd of bubbles): wait out of sight, not aging.
      for (const t of live) this.setDeferred(t, false);
      this.waiting = true;
      st.visibility = 'hidden';
      return;
    }
    this.waiting = false;
    this.lastY = spot.y;
    this.lastX = spot.x;
    st.visibility = '';
    st.top = `${Math.round(spot.y)}px`;
    st.left = `${Math.round(spot.x)}px`;
    st.bottom = 'auto';
    st.transform = 'none';
  }
}
