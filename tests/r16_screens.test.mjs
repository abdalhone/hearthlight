// Round 16, screens and tools (DESIGN §41.4): the scan's items 1, 10, 14, 19, 20, 22, 23, 30,
// 36, 37, 42, 43, 45 (and the tests 39 asked for: the handoff's items 2 and 3, "H calls for
// help" and "remove the right-button icon"). Every test here fails on the base (ee8eda4); the
// browser half is scripts/r16_screens_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeGame, step, px, put, villagers, holdLyra, downBy } from './murder_world.mjs';
import { pauseItems } from '../src/ui/overlays.js';
import { MENU_ICONS, CONTROLS, controlsFor, HOW_TO_PLAY } from '../src/ui/content.js';
import { ICONS } from '../src/ui/icons.js';
import { Input } from '../src/core/input.js';
import { Weaving } from '../src/ui/weaving.js';
import { makeMagicStub } from './helpers/magic_stub.mjs';
import { LockOn } from '../src/core/lock_on.js';
import { FINISH_HOLD } from '../src/murder/data.js';
import { DAY_SECONDS } from '../src/core/constants.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(path.join(ROOT, p), 'utf8');

// ---------- just enough DOM for dom.js, the toasts, the Notices panel and the board ----------

function installFakeDom() {
  const saved = { document: globalThis.document, Node: globalThis.Node, requestAnimationFrame: globalThis.requestAnimationFrame };
  class FakeNode {}
  class El extends FakeNode {
    constructor(tag) {
      super();
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.attrs = {};
      const style = {};
      style.setProperty = (k, v) => (style[k] = v);
      style.removeProperty = (k) => delete style[k];
      this.style = style;
      this.dataset = {};
      this.listeners = {};
      this.hidden = false;
      this._text = '';
      const set = new Set();
      this._cls = set;
      this.classList = { add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), toggle: (c, on) => ((on ?? !set.has(c)) ? set.add(c) : set.delete(c)), contains: (c) => set.has(c) };
      this.offsetWidth = 100;
      this.offsetHeight = 20;
    }
    set className(v) {
      this._cls.clear();
      for (const c of String(v).split(/\s+/).filter(Boolean)) this._cls.add(c);
    }
    get className() {
      return [...this._cls].join(' ');
    }
    set textContent(v) {
      this.children = [];
      this._text = String(v);
    }
    get textContent() {
      return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
    }
    append(...cs) {
      for (const c of cs) {
        if (c && typeof c === 'object') c.parent = this;
        this.children.push(c);
      }
    }
    appendChild(c) {
      this.append(c);
      return c;
    }
    prepend(...cs) {
      this.children.unshift(...cs);
    }
    remove() {
      this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    }
    removeChild(c) {
      this.children.splice(this.children.indexOf(c), 1);
    }
    get firstChild() {
      return this.children[0] || null;
    }
    get childNodes() {
      return this.children;
    }
    setAttribute(k, v) {
      this.attrs[k] = v;
    }
    getAttribute(k) {
      return this.attrs[k] ?? null;
    }
    removeAttribute(k) {
      delete this.attrs[k];
    }
    addEventListener(k, fn) {
      (this.listeners[k] = this.listeners[k] || []).push(fn);
    }
    click() {
      for (const fn of this.listeners.click || []) fn({ target: this });
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
    }
    all() {
      const out = [];
      const walk = (e) => {
        for (const c of e.children) {
          if (c && typeof c === 'object') {
            out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      return this.all().find((e) => (cls ? e.classList.contains(cls) : e.tagName === sel.toUpperCase())) || null;
    }
    querySelectorAll(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      return this.all().filter((e) => (cls ? e.classList.contains(cls) : e.tagName === sel.toUpperCase()));
    }
  }
  globalThis.Node = FakeNode;
  globalThis.document = { createElement: (t) => new El(t), getElementById: () => null, head: new El('head'), addEventListener() {}, createTreeWalker: () => ({ nextNode: () => null }), createRange: () => ({}) };
  globalThis.requestAnimationFrame = () => 0;
  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  };
}

const buttonsIn = (el, re) => el.all().filter((e) => e.tagName === 'BUTTON' && re.test(e.textContent));

function fakeUi({ fallen = false, state = 'playing', w = 1280, hgt = 720, t = 1000 } = {}) {
  const g = { state, clock: { t }, player: { id: 'player', downed: fallen }, survival: { isFallen: () => fallen } };
  const ui = {
    game: g,
    inited: true,
    stack: [],
    opened: [],
    root: { clientWidth: w, clientHeight: hgt, getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: hgt }) },
    openModal(p) {
      this.stack.push(p);
      this.opened.push(p.id);
    },
    closeModal(p) {
      const i = this.stack.indexOf(p);
      if (i >= 0) this.stack.splice(i, 1);
    },
    top() {
      return this.stack[this.stack.length - 1] || null;
    },
  };
  g.ui = ui;
  return ui;
}

const keyH = () => ({ code: 'KeyH', key: 'h', target: null, preventDefault() {
  this.pd = true;
}, stopPropagation() {
  this.sp = true;
} });

// ---------- #1 (handoff item 2): H while you are down calls for help, never Notices ----------

test('#1: H while down is left alone for the call for help; Notices cannot open by key or bell', async () => {
  const restore = installFakeDom();
  try {
    const { UI } = await import('../src/ui/ui.js');
    const { Toasts } = await import('../src/ui/toast.js');
    const down = fakeUi({ fallen: true });
    down.toasts = new Toasts(down);
    const e = keyH();
    const took = UI.prototype.onNoticesKey.call(down, e);
    assert.equal(took, false, 'H is not taken while down');
    assert.ok(!e.sp && !e.pd, 'no stopPropagation / preventDefault: the fall screen hears H (as in Version 12)');
    UI.prototype.openNotices.call(down); // the bell (or anything else) while down
    assert.deepEqual(down.opened, [], 'Notices never opens while down');
    // Standing: H opens it, and H again closes it.
    const up = fakeUi({ fallen: false });
    up.toasts = new Toasts(up);
    up.openNotices = UI.prototype.openNotices;
    const e2 = keyH();
    assert.equal(UI.prototype.onNoticesKey.call(up, e2), true);
    assert.ok(e2.sp && e2.pd);
    assert.deepEqual(up.opened, ['notices']);
    UI.prototype.onNoticesKey.call(up, keyH());
    assert.equal(up.stack.length, 0, 'H again closes it');
    // Another panel on top: H is not Notices' then.
    up.stack.push({ id: 'spellbook' });
    const e3 = keyH();
    assert.equal(UI.prototype.onNoticesKey.call(up, e3), false);
    assert.ok(!e3.sp);
  } finally {
    restore();
  }
});

test('#1: Notices open when you fall closes (closeNotices; the bus and the step loop call it)', async () => {
  const restore = installFakeDom();
  try {
    const { UI } = await import('../src/ui/ui.js');
    const { Toasts } = await import('../src/ui/toast.js');
    const ui = fakeUi();
    ui.toasts = new Toasts(ui);
    UI.prototype.openNotices.call(ui);
    assert.equal(ui.top()?.id, 'notices');
    ui.game.player.downed = true;
    assert.equal(UI.prototype.closeNotices.call(ui), true);
    assert.equal(ui.stack.length, 0);
    assert.match(src('src/ui/ui.js'), /bus\.on\('fallen', \(p\) => p\?\.entity === g\.player && this\.closeNotices\(\)\)/);
  } finally {
    restore();
  }
});

// ---------- #19, #42: one way in — the bell in the corner, never the menu ----------

test('#19: the menu has no Notices (the corner bell is one tap away); no menu icon for it', () => {
  const ui = { toasts: {}, openSpellbook() {}, openInventory() {}, openMissions() {}, openNotices() {}, hud: { weaving: { available: () => true } } };
  const ids = pauseItems({ magic: {} }, ui).map((i) => i.id);
  assert.ok(!ids.includes('notices'), ids.join());
  assert.ok(!('notices' in MENU_ICONS));
});

test('#42: the corner button is a bell with a visible word, not the mission line\'s scroll', () => {
  assert.ok(ICONS.bell, 'a bell icon');
  assert.notDeepEqual(ICONS.bell, ICONS.scroll);
  const hud = src('src/ui/hud.js');
  const line = hud.split('\n').find((l) => /hud-notices/.test(l) && /h\('button'|button\(/.test(l));
  assert.ok(line, 'the corner button');
  assert.match(line, /icon\('bell'\)/);
  assert.match(line, /hud-btn-label', text: 'Notices'/);
  assert.match(line, /'aria-label': 'Notices'/);
  const css = src('src/styles.css');
  assert.match(css, /\.hud-notices \.hud-btn-label \{\s*display: block;/, 'its word shows on every screen');
  assert.match(css, /\.player-down \.hud-notices \{\s*display: none !important;/, 'it steps aside while you are down');
  // The phone HUD allow-list admits the bell (DESIGN §24, decision 3), and the menu check
  // still forbids anything the HUD already shows.
  assert.match(src('scripts/phone_check.mjs'), /'\.hud-notices'/);
});

// ---------- #22: game-time stamps, saved, refreshed while open, styles in the stylesheet ----------

test('#22: a notice is stamped with the game clock; "ago" counts game time', async () => {
  const restore = installFakeDom();
  try {
    const { Toasts } = await import('../src/ui/toast.js');
    const ui = fakeUi({ t: 1234.5 });
    const T = new Toasts(ui);
    T.show('Bandit slain', 'item');
    assert.equal(T.history.length, 1);
    assert.equal(T.history[0].gt, 1234.5, 'the game clock, not Date.now()');
    const { noticeAgo, noticeClock } = await import('../src/ui/notices.js');
    const min = DAY_SECONDS / 1440;
    assert.equal(noticeAgo(100, 100 + 0.5 * min), 'just now');
    assert.equal(noticeAgo(100, 100 + 12 * min), '12 min ago');
    assert.equal(noticeAgo(100, 100 + 3 * 60 * min), '3 h ago');
    assert.equal(noticeAgo(DAY_SECONDS * 0.9, DAY_SECONDS * 1.95), 'yesterday');
    assert.equal(noticeAgo(10, DAY_SECONDS * 3 + 10), '3 days ago');
    assert.equal(noticeClock(((19 + 42.5 / 60) / 24) * DAY_SECONDS, (20 / 24) * DAY_SECONDS), '7:42 PM');
    assert.equal(noticeClock((8 / 24) * DAY_SECONDS, DAY_SECONDS * 2), 'Day 1, 8:00 AM');
    // A keyed notice updated in place is one entry, with the latest words.
    T.show('+1 Wood', 'item', { key: 'wood' });
    T.show('+2 Wood', 'item', { key: 'wood' });
    assert.equal(T.history.length, 2);
    assert.equal(T.history[1].text, '+2 Wood');
  } finally {
    restore();
  }
});

test('#22: the last 50 notices are saved with the game and come back on load; a new game starts empty', async () => {
  const restore = installFakeDom();
  try {
    const { Toasts } = await import('../src/ui/toast.js');
    const { noticesPlugin, NOTICE_KEEP } = await import('../src/ui/notices.js');
    const { PluginRegistry } = await import('../src/ai/plugins/registry.js');
    assert.equal(NOTICE_KEEP, 50);
    const ui = fakeUi({ t: 500 });
    ui.toasts = new Toasts(ui);
    for (let i = 0; i < 60; i++) ui.toasts.show(`Notice ${i}`, i % 2 ? 'good' : 'warn');
    const game = { bus: { on() {}, emit() {} }, actions: { register() {} }, ui };
    const reg = new PluginRegistry(game);
    reg.register(noticesPlugin(ui));
    reg.installAll();
    for (let i = 0; i < 60; i++) ui.toasts.show(`Notice ${i}`, i % 2 ? 'good' : 'warn');
    const saved = JSON.parse(JSON.stringify(reg.serialize()));
    assert.equal(saved.notices.length, 50);
    assert.equal(saved.notices[49].text, 'Notice 59', 'the newest kept');
    assert.equal(saved.notices[0].text, 'Notice 10');
    assert.equal(saved.notices[0].gt, 500);
    // Reload: a fresh UI's log comes back from the save.
    const ui2 = fakeUi({ t: 900 });
    ui2.toasts = new Toasts(ui2);
    const reg2 = new PluginRegistry({ ...game, ui: ui2 });
    reg2.register(noticesPlugin(ui2));
    reg2.installAll();
    reg2.deserialize(saved);
    assert.equal(ui2.toasts.history.length, 50);
    assert.equal(ui2.toasts.history[49].text, 'Notice 59');
    // A save from before (no notices) or junk loads to an empty log, never a crash; a notice
    // raised while the save loads (before the plugins' turn) is kept after the saved ones.
    const ui3 = fakeUi({ t: 900 });
    ui3.toasts = new Toasts(ui3);
    const reg3 = new PluginRegistry({ ...game, ui: ui3 });
    reg3.register(noticesPlugin(ui3));
    reg3.installAll();
    reg3.deserialize({ notices: 'junk' });
    assert.deepEqual(ui3.toasts.history, []);
    reg3.installAll();
    ui3.toasts.show('Raised while loading', 'info');
    reg3.deserialize(saved);
    assert.equal(ui3.toasts.history.length, 50, 'still the last 50');
    assert.equal(ui3.toasts.history.at(-1).text, 'Raised while loading');
    assert.equal(ui3.toasts.history.at(-2).text, 'Notice 59');
  } finally {
    restore();
  }
});

test('#22: the open panel keeps "ago" fresh and grows as notices come; no inline styles', async () => {
  const restore = installFakeDom();
  try {
    const { Toasts } = await import('../src/ui/toast.js');
    const { buildNotices } = await import('../src/ui/notices.js');
    const ui = fakeUi({ t: 1000 });
    ui.toasts = new Toasts(ui);
    ui.toasts.show('The guards saw that', 'warn');
    const panel = buildNotices(ui);
    const ago = () => panel.body.querySelectorAll('.notice-ago').map((e) => e.textContent);
    assert.deepEqual(ago(), ['just now']);
    ui.game.clock.t += (DAY_SECONDS / 1440) * 10; // ten game minutes
    panel.tick(1);
    assert.deepEqual(ago(), ['10 min ago']);
    ui.toasts.show('Level up!', 'good');
    panel.tick(1);
    assert.deepEqual(ago(), ['just now', '10 min ago'], 'newest first, added while open');
    assert.ok(!panel.el.all().some((e) => e.attrs.style), 'no inline style attributes');
    assert.match(src('src/styles.css'), /\.notice-row \{/);
  } finally {
    restore();
  }
});

// ---------- #23: on a phone a burst of notices is through in about Version 12's time ----------

function burst(w, hgt) {
  return (async () => {
    const { Toasts } = await import('../src/ui/toast.js');
    const ui = fakeUi({ w, hgt, state: 'title' }); // (no placement: the stack's own place)
    const T = new Toasts(ui);
    T.show('Bandit slain', 'item');
    T.show('+24 xp', 'good');
    T.show('Level up!', 'good');
    T.show('Mission step done', 'quest', { title: 'Mission' });
    const last = T.show('The guards saw that', 'warn');
    let t = 0;
    while (last.queued && t < 40) {
      T.update(0.1);
      t += 0.1;
    }
    return { t, last, T };
  })();
}

test('#23: five notices at once on a phone: the last shows within ~13.5 s (it was ~19 s)', async () => {
  const restore = installFakeDom();
  try {
    for (const [w, hgt] of [
      [390, 844],
      [844, 390],
    ]) {
      const { t, last, T } = await burst(w, hgt);
      assert.ok(t <= 13.5, `${w}x${hgt}: the last notice waited ${t.toFixed(1)} s`);
      // Alone now, it keeps the longer life the author asked for.
      assert.equal(T.lifeOf(last), last.life);
      assert.ok(last.life >= 7);
    }
    // On a computer four show at once: each keeps its longer life.
    const { t } = await burst(1280, 720);
    assert.ok(t < 0.2, 'the computer shows the fifth at once (the oldest gave way)');
  } finally {
    restore();
  }
});

// ---------- #14 (handoff item 3), #45: right click and the help texts ----------

test('#14: no right-click mark on the skill bar, and no text says right click casts', () => {
  assert.ok(!/hb-rmb/.test(src('src/ui/hud.js')), 'hud.js builds no hb-rmb');
  assert.ok(!/hb-rmb/.test(src('src/styles.css')), 'no hb-rmb CSS');
  const keys = Object.fromEntries(controlsFor('keys'));
  for (const [what, how] of Object.entries(keys)) assert.ok(!/right click|right button|small mouse/i.test(`${what} ${how}`), `${what}: ${how}`);
  assert.ok(!('Choose a weave' in keys), 'nothing to choose on mouse and keys');
  assert.match(controlsFor('pad').find(([w]) => w === 'Choose a weave')[1], /LT \/ RB/);
  assert.ok(!/right mouse|small mouse/i.test(src('src/ui/coach.js')));
  const d224 = src('DESIGN.md').split('### 22.5')[0].split('### 22.4')[1];
  assert.ok(!/right (button|click) casts the|marked with a small mouse/i.test(d224), 'DESIGN §22.4 no longer says the right button casts a weave');
  assert.match(d224, /right button casts nothing/i);
  assert.match(keys['Cast a weave'], /1 – 6/);
  assert.match(keys['Cast a weave'], /click on its slot/);
});

function weaveWorld() {
  const subs = new Map();
  const g = {
    state: 'playing',
    paused: false,
    hitStop: 0,
    time: 0,
    bus: { on: (t, fn) => (subs.has(t) || subs.set(t, []), subs.get(t).push(fn), () => {}), emit: (t, p) => (subs.get(t) || []).forEach((fn) => fn(p)) },
    player: { x: 100, y: 100, facing: { x: 1, y: 0 }, isAlive: () => true, faceToward() {} },
    companion: { id: 'lyra', type: 'actor', x: 130, y: 100, isAlive: () => true },
    entities: { all: () => [g.player, g.companion] },
    combat: { isHostile: () => false },
    ui: { isModalOpen: () => false },
  };
  g.input = new Input(g);
  g.magic = makeMagicStub(g, { slots: [{ shape: 'bolt', essences: [], twists: [] }, { shape: 'nova', essences: [], twists: [] }, null, null, null, null] });
  return g;
}

test('#14: the wheel, Q and R choose no weave on mouse and keys; the gamepad\'s LT / RB still do', () => {
  const g = weaveWorld();
  const w = new Weaving(g);
  const stepW = () => {
    g.time += 1 / 60;
    w.update(1 / 60);
    g.magic.update(1 / 60);
    g.input.endFrame();
  };
  w.selected = 0;
  g.input._onKeyDown({ code: 'KeyR', key: 'r', target: null, preventDefault() {} });
  stepW();
  g.input._onKeyUp?.({ code: 'KeyR', key: 'r', target: null });
  assert.equal(w.selected, 0, 'R on a keyboard chooses nothing');
  g.input.wheelSteps = 1;
  stepW();
  assert.equal(w.selected, 0, 'the wheel chooses nothing');
  assert.equal(g.input.wheelSteps, 0, 'its steps are drained, not saved for later');
  // A gamepad: RB moves the choice RT casts.
  g.input.lastDevice = 'gamepad';
  g.input.edge.add('slot_next');
  stepW();
  assert.equal(w.selected, 1, 'RB on a gamepad moves it');
});

test('#45: How to play gives the charge\'s real cost', () => {
  const text = HOW_TO_PLAY.find((s) => s.id === 'weaving').text;
  assert.ok(!/twice the mana/.test(text));
  assert.match(text, /up to two and a half times the mana \(three times with the Charge twist/);
});

// ---------- #30: a notice you took can be given back at the board ----------

test('#30: at the notice board, a notice you took shows with "Give it back" (the journal\'s abandon)', async () => {
  const restore = installFakeDom();
  try {
    const g = makeGame({ hour: 12 });
    const { ensureMissions } = await import('../src/missions/plugin.js');
    ensureMissions(g);
    const ms = g.missions;
    ms.state.pips_lessons = { status: 'done', step: 0 };
    assert.ok(ms.journal().board.some((c) => c.id === 'lost_biscuit'), 'Pip\'s notice is up');
    assert.ok(ms.accept('lost_biscuit'));
    const board = g.objects.get('notice_board');
    put(g.player, board.x, board.y + 20);
    const view = await import('../src/ui/missions_view.js');
    const sign = { id: 'sign', body: document.createElement('div') };
    let confirms = 0;
    g.ui = { stack: [sign], toast() {}, confirm: () => (confirms++, Promise.resolve(true)) };
    view.onMissionEvent(g, 'ui_open', { panel: 'sign' });
    const give = buttonsIn(sign.body, /Give it back/);
    assert.equal(give.length, 1, 'one "Give it back" for the one notice taken');
    give[0].click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(confirms, 1, 'asked once, in the game\'s own dialog');
    assert.ok(!['active', 'ready'].includes(ms.status('lost_biscuit')), `given back (${ms.status('lost_biscuit')})`);
    assert.ok(!ms.journal().active.some((c) => c.id === 'lost_biscuit'));
    assert.ok(ms.journal().board.some((c) => c.id === 'lost_biscuit'), 'and pinned up again');
    assert.equal(buttonsIn(sign.body, /Give it back/).length, 0);
    assert.equal(buttonsIn(sign.body, /Take the notice/).length >= 1, true);
  } finally {
    restore();
  }
});

// ---------- #10: a body found while you carry it stays where it dropped, after a reload ----------

function carryHobb(g) {
  const hobb = g.entities.get('hobb');
  const bed = hobb.ownBed();
  hobb.getIntoBed(bed);
  const bedAt = { x: Math.round(hobb.x), y: Math.round(hobb.y) };
  const rec = g.murder.kill(hobb, g.player, { silent: true });
  put(g.player, hobb.x, hobb.y);
  g.murder.bodyInteract(hobb, g.player, 'lift');
  assert.equal(g.player.carrying?.id, 'hobb', 'lifted');
  return { hobb, rec, bedAt };
}

function reload(g, id) {
  const npc = g.entities.get(id).serialize();
  const murder = JSON.parse(JSON.stringify(g.murder.serialize()));
  const g2 = makeGame({ hour: 12 });
  const v2 = g2.entities.get(id);
  v2.deserialize(npc);
  g2.murder.deserialize(murder);
  return v2;
}

test('#10: found mid-carry by a villager who sees it: the body lies where it dropped, also after reload', () => {
  const g = makeGame({ hour: 12 });
  for (const v of villagers(g)) if (v.id !== 'wys' && v.id !== 'hobb') put(v, px(141), px(101));
  holdLyra(g, px(150), px(112));
  const { hobb, rec, bedAt } = carryHobb(g);
  // Carried out into the square at noon; Wys of the watch is standing there.
  put(g.player, px(82), px(58));
  const wys = g.entities.get('wys');
  put(wys, g.player.x + 40, g.player.y);
  wys.think = () => {};
  wys.faceToward?.(g.player.x, g.player.y);
  for (let i = 0; i < 40 && g.player.carrying; i++) {
    g.murder.scanCarry();
    step(g, 0.05);
  }
  assert.equal(g.player.carrying?.id ?? null, null, 'the body dropped from your arms');
  assert.ok(rec.foundAt != null, 'found');
  const drop = { x: Math.round(hobb.x), y: Math.round(hobb.y) };
  assert.ok(Math.hypot(drop.x - bedAt.x, drop.y - bedAt.y) > 100, 'far from the bed');
  assert.ok(Math.hypot(rec.x - drop.x, rec.y - drop.y) < 2, `saved where it dropped (${rec.x},${rec.y} vs ${drop.x},${drop.y})`);
  assert.equal(g.murder.carrying?.id ?? null, null);
  const h2 = reload(g, 'hobb');
  assert.ok(h2.dead);
  assert.ok(Math.hypot(h2.x - drop.x, h2.y - drop.y) < 2, `after reload at ${Math.round(h2.x)},${Math.round(h2.y)}, not in bed ${bedAt.x},${bedAt.y}`);
});

test('#10: found mid-carry by the watch\'s alarm (a kill seen earlier): the same', () => {
  const g = makeGame({ hour: 12 });
  for (const v of villagers(g)) if (v.id !== 'hobb') put(v, px(141), px(101));
  holdLyra(g, px(150), px(112));
  const { hobb, rec, bedAt } = carryHobb(g);
  put(g.player, px(70), px(70));
  step(g, 0.2);
  // Someone had seen the kill; the word reaches the watch while you are still carrying him.
  rec.seen = [{ id: 'tilly', clarity: 'clear', d: 30 }];
  rec.known = 'witnessed';
  g.murder.raiseAlarm(rec, 'rowan');
  assert.equal(g.player.carrying?.id ?? null, null, 'dropped when the alarm went up');
  const drop = { x: Math.round(hobb.x), y: Math.round(hobb.y) };
  assert.ok(Math.hypot(rec.x - drop.x, rec.y - drop.y) < 2, 'saved where it dropped');
  const h2 = reload(g, 'hobb');
  assert.ok(Math.hypot(h2.x - drop.x, h2.y - drop.y) < 2, `after reload at ${Math.round(h2.x)},${Math.round(h2.y)}, not in bed ${bedAt.x},${bedAt.y}`);
});

// ---------- #43: no lock-on mark over the killing scene ----------

test('#43: the finisher\'s killing scene clears the lock-on, and gives it back after', () => {
  const g = makeGame({ hour: 12 });
  for (const v of villagers(g)) if (v.id !== 'bram' && v.id !== 'tilly') {
    put(v, px(141) + Math.random() * 20, px(101));
    v.think = () => {};
  }
  holdLyra(g, px(150), px(112));
  g.lock = new LockOn(g);
  g.settings.finishers = 'full';
  g.progression = g.progression || {};
  g.progression.points = { might: 6 };
  const v = g.entities.get('bram');
  const other = g.entities.get('tilly');
  v.think = () => {};
  other.think = () => {};
  put(g.player, px(62), px(14));
  put(v, g.player.x + 14, g.player.y);
  put(other, g.player.x - 30, g.player.y + 10);
  g.player.faceToward(v.x, v.y);
  assert.ok(g.lock.set(other), 'locked on someone else first');
  downBy(g, v);
  g.input.down = (a) => a === 'attack';
  assert.equal(g.murder.onAttackPress(g.player), true);
  let scene = null;
  g.bus.on('finisher', () => (scene = g._finisherScene));
  for (let t = 0; t < FINISH_HOLD + 0.4 && !scene; t += 1 / 20) step(g, 1 / 20, 1 / 20);
  g.input.down = () => false;
  assert.ok(scene, 'the scene plays');
  assert.equal(g.lock.target?.id ?? null, null, 'no lock while it plays');
  g.lock.set(other); // a lock taken during the scene lets go at once
  step(g, 0.1, 1 / 20);
  assert.equal(g.lock.target?.id ?? null, null);
  for (let i = 0; i < 120 && !scene.removed; i++) step(g, 1 / 20, 1 / 20);
  assert.ok(scene.removed);
  assert.equal(g.lock.target?.id ?? null, 'tilly', 'the lock comes back on the one still standing');
});

// ---------- #36, #20, #37: serve.mjs and play.bat ----------

const get = (port, p) =>
  new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', () => resolve(0));
  });

test('#36: the server listens on this computer only, serves no hidden file, keeps to its folder', async () => {
  const { startServer, resolveServed } = await import('../scripts/serve.mjs');
  const server = await startServer(0);
  try {
    assert.equal(server.address().address, '127.0.0.1', 'not every network');
    const port = server.address().port;
    assert.equal(await get(port, '/index.html'), 200);
    for (const p of ['/.git', '/.git/config', '/.gitattributes', '/dist/.hidden', '/%2egit/config', '/scripts/../.gitignore']) assert.notEqual(await get(port, p), 200, p);
  } finally {
    server.close();
  }
  if (typeof resolveServed === 'function') {
    const base = path.join(path.sep, 'games', 'hearthlight');
    assert.equal(resolveServed(base, '/..%2Fhearthlight-main.zip'), null, 'a sibling whose name starts the same');
    assert.equal(resolveServed(base, '/../hearthlight-main/x'), null);
    assert.equal(resolveServed(base, '/%E0%A4%A'), null, 'a broken escape');
    assert.equal(resolveServed(base, '/dist/'), path.join(base, 'dist', 'index.html'));
  }
});

const run = (args, ms = 2500) =>
  new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.mjs'), ...args], { cwd: ROOT });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => p.kill(), ms);
    p.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });

test('#20: a busy port says so plainly and exits 2 (play.bat then explains and waits)', async () => {
  const blocker = http.createServer(() => {});
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  try {
    const port = blocker.address().port;
    const r = await run([String(port)]);
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, new RegExp(`Port ${port} is already in use`));
    assert.ok(!/at Server\.|node:net/.test(r.out), 'no stack trace');
  } finally {
    blocker.close();
  }
});

test('#20, #37: play.bat builds first and stops on a failed build, on the game\'s own port; npm run dev still serves', async () => {
  const bat = src('play.bat');
  const lines = bat.split(/\r?\n/);
  const build = lines.findIndex((l) => /scripts\\build\.mjs/.test(l));
  const serve = lines.findIndex((l) => /scripts\\serve\.mjs/.test(l));
  assert.ok(build > 0 && serve > build, 'build, then serve');
  assert.match(lines[build + 1], /if errorlevel 1 goto buildfailed/);
  assert.match(bat, /:buildfailed[\s\S]*pause/);
  const port = Number(bat.match(/set "PORT=(\d+)"/)?.[1]);
  const { GAME_PORT, DEV_PORT } = await import('../scripts/serve.mjs');
  assert.equal(port, GAME_PORT);
  assert.notEqual(port, 5173, 'not Vite\'s common default');
  assert.match(lines[serve], /%PORT% --open/);
  assert.match(bat, /if errorlevel 2 goto busy/);
  assert.ok(!/localhost:5173/.test(bat));
  assert.match(src('.gitattributes'), /\*\.bat text eol=crlf/);
  // npm run dev: the same entry point, its own default port, Windows-safe entry check (0bf880f).
  assert.equal(JSON.parse(src('package.json')).scripts.dev, 'node scripts/serve.mjs');
  assert.equal(DEV_PORT, 5173);
  assert.match(src('scripts/serve.mjs'), /path\.resolve\(process\.argv\[1\]\) === fileURLToPath\(import\.meta\.url\)/);
  const free = await new Promise((r) => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.mjs'), String(free)], { cwd: ROOT });
  try {
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    for (let i = 0; i < 50 && !/dev server/.test(out); i++) await new Promise((r) => setTimeout(r, 50));
    assert.match(out, new RegExp(`127\\.0\\.0\\.1:${free}`));
    assert.equal(await get(free, '/index.html'), 200);
  } finally {
    p.kill();
  }
});
