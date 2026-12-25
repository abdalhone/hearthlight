// The god's screen (god game, step 1; DESIGN §43.2): the HUD (your power, your people, the
// time and its pace), the cards (a person, a place, the shrine), the gift chooser and the
// opening at the shrine. Keyboard and mouse only (the game is for computers).
//
//   W A S D / arrows   pan          wheel        zoom (toward the mouse)
//   drag (any button)  pan          screen edge  pan
//   click              a person's card, a place's card, the shrine's card
//   F                  follow the person whose card is open (again: let go)
//   Home               back to the shrine        H   Notices (the game's log, as always)
//   Space              pause / go on       1 / 2 / 3   x1 / x2 / x4
//   G                  give a power (the open card)          Esc   close what is open
//
// Every panel has its ✕ and closes with Esc. Text goes in through textContent only.

import { midHeight, headHeight } from '../art/body_size.js';
import { h, button, setText, clear, appendAll } from '../ui/dom.js';
import { powerOf, SHARES, fits } from './powers.js';
import { isPerson } from './god.js';
import { ageOf } from '../core/people.js';
import { COMPANION_ID } from '../core/constants.js';
import { STANCE_WORDS } from './faith.js';
import { shortName } from './names.js';
import { theName as theHuntName } from './hunts.js';
import { atShrine, speak, MAX_WORDS } from './talk.js';
import { MAX_DREAM } from './dreams.js';
import { Step3View } from './view3.js';
import { Step4View } from './view4.js';
import { Step5View } from './view5.js';
import { Step6View } from './view6.js';
import { Step7View } from './view7.js';
import { Step8View } from './view8.js';
import { Fix1View } from './view9.js';
import { Step9View } from './view10.js';
import { Step10View } from './view11.js';
import { Fix2View } from './view12.js';
import { Fix4View } from './view13.js';
import { allPowerIds } from './powers.js';

const OPENING = [
  'Moss. Cold stone. A long dark with no edges.',
  'Once, people sang to you here. Then the Song broke, the lamps went out across the world, and they forgot your name. So did you.',
  'Something stirs under the old shrine in Whisperwood. It is you.',
  'You have no hands now. But below the trees there is a village, and in it, people. You could give them a little of what you are.',
];

const ACTIVITY = {
  sleep: 'Sleeping',
  rest: 'Resting at home',
  work: 'At work',
  farm: 'Working the fields',
  socialize: 'With the neighbours',
  wander: 'Out walking',
  eat: 'Eating',
  pray: 'Praying',
  patrol: 'On patrol',
  lamps: 'Lighting the lamps',
  fish: 'Fishing',
  hunt: 'Hunting',
  shop: 'Minding the shop',
  errand: 'On an errand',
};

const FEEL = { awe: 'In awe', fear: 'Frightened', surprise: 'Startled', wary: 'Wary', loss: 'Bereft', relief: 'Relieved' };

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

// The god's own name (Settings → Game → Your name).
export function godNameOf(game) {
  return String(game?.settings?.godName || '').trim() || 'The Nameless One';
}

function cap(s) {
  const t = String(s || '');
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

function typing(t) {
  const tag = t?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!t?.isContentEditable;
}

export class GodView {
  constructor(game) {
    this.game = game;
    this.god = game.god;
    this.el = null;
    this.card = null; // { kind: 'person'|'place'|'shrine', e?, loc? }
    this.choose = null; // { power, share } while the gift chooser is open
    this.hover = null;
    this.refreshT = 0;
    this.opening = null;
    this._bound = false;
  }

  // ---------------------------------------------------------------- build

  mount() {
    const g = this.game;
    if (this.el) return;
    g.uiRoot.classList.add('god-mode');
    g.root?.classList?.add?.('god-mode');
    this.power = h('div', { class: 'god-power' });
    this.powerFill = h('div', { class: 'god-power-fill' });
    this.powerText = h('div', { class: 'god-power-text' });
    this.powerName = h('div', { class: 'god-label god-name' });
    this.faithText = h('div', { class: 'god-power-text god-faith-line' });
    this.power.append(this.powerName, h('div', { class: 'god-power-track' }, this.powerFill), this.powerText, this.faithText);

    this.clockText = h('div', { class: 'god-clock-text' });
    this.speedBtns = {};
    const speeds = h('div', { class: 'god-speeds', role: 'group', 'aria-label': 'Time' });
    this.pauseBtn = button('', { cls: 'god-speed god-pause', title: 'Pause (Space)', aria: 'Pause', onClick: () => this.god.togglePause() });
    this.pauseBtn.append(h('span', { class: 'god-pause-glyph', text: '❚❚' }));
    speeds.append(this.pauseBtn);
    for (const [i, s] of [1, 2, 4].entries()) {
      const b = button(`x${s}`, { cls: 'god-speed', title: `Speed x${s} (${i + 1})`, onClick: () => this.god.setSpeed(s) });
      this.speedBtns[s] = b;
      speeds.append(b);
    }
    this.clock = h('div', { class: 'god-clock' }, this.clockText, speeds);

    this.peopleList = h('div', { class: 'god-people-list' });
    this.prayerList = h('div', { class: 'god-prayer-list' });
    this.prayersBox = h('div', { class: 'god-prayers', hidden: true }, h('div', { class: 'god-label', text: 'Prayers' }), this.prayerList);
    // At night, who sleeps and can be sent a dream (they are under roofs, out of sight).
    this.sleepList = h('div', { class: 'god-sleep-list' });
    this.sleepBox = h('div', { class: 'god-sleepers', hidden: true }, h('div', { class: 'god-label god-sleep-label', text: 'Asleep now · send a dream' }), this.sleepList);
    this.people = h('div', { class: 'god-people' }, h('div', { class: 'god-label', text: 'Your people' }), this.peopleList, this.prayersBox, this.sleepBox);

    const shrineBtn = button('The shrine', { cls: 'god-btn god-home', title: 'Back to the shrine (Home)', onClick: () => this.goHome() });
    this.top = h('div', { class: 'god-top' }, this.power, this.clock, shrineBtn);
    this.hint = h('div', { class: 'god-hint', text: 'Drag: look around · Wheel: zoom · Click a person or a house · B: bonds · E: work · L: talk · Space: pause · 1 2 3: speed · Home: the shrine' });
    this.cardEl = h('aside', { class: 'god-card', hidden: true, role: 'dialog', 'aria-label': 'Card' });
    this.sel = h('div', { class: 'god-sel', hidden: true, 'aria-hidden': 'true' });
    this.hov = h('div', { class: 'god-hov', hidden: true, 'aria-hidden': 'true' });
    this.el = h('div', { class: 'god-ui' }, this.sel, this.hov, this.top, this.people, this.hint, this.cardEl);
    g.uiRoot.append(this.el);
    this.mountStep3();
    this.mountStep4();
    this.mountStep5();
    this.mountStep6();
    this.mountStep7();
    this.mountStep8();
    this.mountStep9();
    this.mountFix4(); // fix round 4: the seekers, the servant
    this.bind();
    this.refresh();
  }

  bind() {
    if (this._bound) return;
    this._bound = true;
    const g = this.game;
    const canvas = g.canvas;
    const cam = this.god.cam;
    const rel = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    this._onKey = (e) => this.onKey(e, true);
    this._onKeyUp = (e) => this.onKey(e, false);
    window.addEventListener('keydown', this._onKey, true);
    window.addEventListener('keyup', this._onKeyUp, true);
    window.addEventListener('blur', () => {
      for (const k in cam.keys) cam.keys[k] = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      if (!this.live() || this.opening) return;
      const p = rel(e);
      cam.dragStart(p.x, p.y);
      this._downBtn = e.button;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.live()) return;
      const p = rel(e);
      const over = e.target === canvas;
      cam.mouse = over ? p : null;
      if (cam.drag) cam.dragMove(p.x, p.y);
      else if (over) this.hover = this.pick(p.x, p.y)?.e || null;
      else this.hover = null;
    });
    canvas.addEventListener('pointerleave', () => {
      cam.mouse = null;
      this.hover = null;
    });
    window.addEventListener('pointerup', (e) => {
      if (!cam.drag) return;
      const moved = cam.dragEnd();
      if (!moved && e.target === canvas && this._downBtn === 0 && this.live() && !this.opening) {
        const p = rel(e);
        this.click(p.x, p.y);
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.live() || this.opening) return;
        e.preventDefault();
        const p = rel(e);
        this._wheel = (this._wheel || 0) + e.deltaY * (e.deltaMode === 1 ? 40 : 1);
        if (Math.abs(this._wheel) >= 60) {
          cam.zoom(this._wheel < 0 ? 1 : -1, p.x, p.y);
          this._wheel = 0;
        }
      },
      { passive: false },
    );
    g.bus.on('god_gift', () => this.refresh());
    g.bus.on('god_take', () => {
      this.refresh();
      if (this.card && !this.choose && this.card.kind !== 'signs') this.renderCard();
    });
    g.bus.on('god_time', () => this.refresh());
    g.bus.on('god_reaction', () => this.refreshCard());
    for (const ev of ['god_faith', 'god_pool', 'god_prayer', 'god_dream_read', 'god_answer', 'god_told']) g.bus.on(ev, () => {
      this.refresh();
      // Fix round 4: a card with its own live key (Signs) is not rebuilt for every faith change.
      if (this.card && !this.choose && !this._speaking && !this.typingInCard() && this.card.kind !== 'signs') this.renderCard();
    });
  }

  typingInCard() {
    const a = document.activeElement;
    return !!a && this.cardEl?.contains(a) && typing(a);
  }

  live() {
    const g = this.game;
    return !!g.god?.active && !g.god.living && g.state === 'playing' && !(g.ui?.stack?.length > 0) && !this.pourEl && !this.takenEl;
  }

  onKey(e, down) {
    const g = this.game;
    if (!g.god?.active || g.god.living || g.state !== 'playing') return;
    // Esc in a card's box (words, a dream, a miracle's name) closes the card at once (tester, step 3).
    if (typing(e.target)) {
      // Step 10 (tester): Esc in the talk log's filters closes the log.
      if (down && e.code === 'Escape' && this.talkEl?.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        e.target.blur?.();
        this.closeTalkLog();
        return;
      }
      if (down && e.code === 'Escape' && this.card && this.cardEl?.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        e.target.blur?.();
        this.closeCard();
      }
      return;
    }
    const cam = this.god.cam;
    const dirs = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
    if (dirs[e.code]) {
      cam.keys[dirs[e.code]] = down && !(g.ui?.stack?.length > 0) && !this.opening;
      if (down && cam.keys[dirs[e.code]]) cam.follow = null;
      if (!(g.ui?.stack?.length > 0)) e.preventDefault();
      return;
    }
    if (!down) return;
    if (this.opening) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.nextOpening(e.code === 'Escape');
      }
      return;
    }
    if (g.ui?.stack?.length > 0) return; // the menu or Settings is open: its own keys
    if (e.code === 'Escape' && this.targeting) {
      e.preventDefault();
      e.stopPropagation();
      this.cancelTarget();
      return;
    }
    // Step 6: the pouring holds every key; Esc on the dawn lives as them, on the cast-out closes it.
    if (this.pourEl) {
      e.preventDefault();
      return;
    }
    if (e.code === 'Escape' && (this.takenEl || this.castEl)) {
      e.preventDefault();
      e.stopPropagation();
      this.takenEl?.querySelector('.god-close')?.click();
      this.castEl?.querySelector('.god-close')?.click();
      return;
    }
    if (this.takenEl) {
      e.preventDefault();
      return;
    }
    // Step 5: the ending closes to look at the world.
    if (e.code === 'Escape' && this.endingEl && !this.endingEl.hidden) {
      e.preventDefault();
      e.stopPropagation();
      this.endingEl.hidden = true;
      return;
    }
    // The god is gone: only looking around and Esc (tester, step 5: X, M, Space and 1–3 worked).
    if (this.god.ended && e.code !== 'Escape') {
      e.preventDefault();
      return;
    }
    // Step 9: the village view closes first; step 8: the village's work and trade; then step 7's bonds.
    if (e.code === 'Escape' && this.villEl) {
      e.preventDefault();
      e.stopPropagation();
      this.closeVillage();
      return;
    }
    if (e.code === 'Escape' && this.talkEl) {
      e.preventDefault();
      e.stopPropagation();
      this.closeTalkLog();
      return;
    }
    if (e.code === 'Escape' && this.econEl) {
      e.preventDefault();
      e.stopPropagation();
      this.closeEconomy();
      return;
    }
    if (e.code === 'Escape' && this.netEl) {
      e.preventDefault();
      e.stopPropagation();
      this.closeNetwork();
      return;
    }
    if (e.code === 'Escape' && (this.card || this.choose)) {
      e.preventDefault();
      e.stopPropagation(); // not the pause menu too
      if (this.choose) this.closeChooser();
      else this.closeCard();
      return;
    }
    const k = e.code;
    if (k === 'Space') {
      e.preventDefault();
      this.god.togglePause();
    } else if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') {
      e.preventDefault();
      this.god.setSpeed([1, 2, 4][Number(k.slice(5)) - 1]);
    } else if (k === 'KeyF') {
      const t = this.card?.kind === 'person' ? this.card.e : null;
      if (t) cam.setFollow(cam.follow === t ? null : t);
      this.refreshCard();
    } else if (k === 'Home') {
      e.preventDefault();
      this.goHome();
    }
    else if (k === 'KeyG') {
      if (this.card?.kind === 'person') this.openChooser();
    } else if (k === 'KeyX') this.toggleSigns();
    else if (k === 'KeyB') this.openNetwork(); // step 7: the village's bonds (V is Hearthvale today)
    else if (k === 'KeyE') this.openEconomy(); // step 8: the village's work and trade
    else if (k === 'KeyL') this.openTalkLog(); // fix round 1: the village's talk
    else if (k === 'KeyP') this.openVillage(); // step 9: the village as it grows
    else if (k === 'KeyM') this.openMiracle(); else if (k === 'Equal' || k === 'NumpadAdd') cam.zoom(1);
    else if (k === 'Minus' || k === 'NumpadSubtract') cam.zoom(-1);
  }

  goHome() {
    const s = this.god.shrine;
    if (!s) return;
    this.god.cam.follow = null;
    this.god.cam.centerOn(s.x, s.y - 10);
  }

  // ---------------------------------------------------------------- picking

  // What is under a screen point: a person or creature (people first), the shrine, a place.
  pick(cssX, cssY) {
    const g = this.game;
    const w = g.renderer.cssToWorld(cssX, cssY);
    const list = g.entities.all();
    let best = null;
    let bd = 13 * 13;
    for (const e of list) {
      if (e.type !== 'actor' || e.removed || e.hidden || e.presence) continue;
      if (e.dead && !isPerson(e)) continue;
      const dx = e.x - w.x;
      // Fix round 4 (tester): someone asleep lies along their bed: low and wide, and clickable there.
      const lying = e.state === 'sleep' && isPerson(e);
      const dy = e.y - (lying ? 4 : midHeight(e)) - w.y; // a child's middle is lower (fix round 3)
      let d2 = dx * dx + dy * dy * 0.6;
      if (!isPerson(e)) d2 *= 1.6; // people first
      // The body drawn under the cursor wins (a child in front of a grown person, fix round 3).
      const hh = lying ? 10 : headHeight(e);
      const half = lying ? 11 : e._body && e._body.stage !== 'grown' ? 3 + 5 * e._body.height : 7;
      if (Math.abs(dx) <= half && w.y <= e.y + 1 && w.y >= e.y - hh) d2 *= 0.3;
      if (d2 < bd) {
        bd = d2;
        best = e;
      }
    }
    if (best) return { kind: isPerson(best) ? 'person' : 'creature', e: best, w };
    // Step 9: a building site (its project's card).
    for (const P of this.god.building?.active?.() || []) {
      const site = g.entities.get(`god_site_${P.n}`);
      if (site?.hit?.(w.x, w.y)) return { kind: 'project', n: P.n, w };
    }
    // Step 3: a statue, the dead well (before the shrine they stand beside).
    for (const st of this.god.statues || []) if (st.hit(w.x, w.y)) return { kind: 'statue', e: st, w };
    if (this.god.well?.hit?.(w.x, w.y)) return { kind: 'well', e: this.god.well, w };
    // Step 5: a warning once found (before that the god does not know what it is looking at).
    for (const id of Object.keys(this.god.warnings?.found || {})) {
      const t = g.entities.get(`god_warn_${id}`);
      if (t?.hit?.(w.x, w.y)) return { kind: 'warning', e: t, id, w };
    }
    if (this.god.shrine?.hit?.(w.x, w.y)) return { kind: 'shrine', e: this.god.shrine, w };
    const loc = safe(() => g.locations?.at?.(w.x, w.y));
    return loc ? { kind: 'place', loc, w } : null;
  }

  click(cssX, cssY) {
    if (this.targeting) return this.targetClick(cssX, cssY);
    const p = this.pick(cssX, cssY);
    if (!p) return this.closeCard();
    this.choose = null;
    if (p.kind === 'person' || p.kind === 'creature' || p.kind === 'statue') this.card = { kind: p.kind, e: p.e };
    else if (p.kind === 'well') this.card = { kind: 'well' };
    else if (p.kind === 'shrine') this.card = { kind: 'shrine' };
    else if (p.kind === 'warning') this.card = { kind: 'warning', id: p.id, e: p.e };
    else if (p.kind === 'project') this.card = { kind: 'project', n: p.n };
    else this.card = { kind: 'place', loc: p.loc };
    this.renderCard();
  }

  // Open a person's card (the people list, tests).
  openPerson(e) {
    if (!e) return;
    this.choose = null;
    this.card = { kind: isPerson(e) ? 'person' : 'creature', e };
    this.renderCard();
  }

  closeCard() {
    if (this.card?.kind === 'miracle' && this.mir) this.mir.name = this.cardEl.querySelector('.god-mir-name')?.value ?? this.mir.name;
    this.card = null;
    this.choose = null;
    this.cardEl.hidden = true;
    clear(this.cardEl);
  }

  openChooser({ add = false } = {}) {
    const e = this.card?.e;
    if (!e || !this.god.canEmpower(e).ok) return;
    const had = this.god.giftOf(e);
    this.choose = { power: had?.power || 'lightning', share: null, add: !!(add && had) };
    this.renderCard();
  }

  closeChooser() {
    this.choose = null;
    this.renderCard();
  }

  // ---------------------------------------------------------------- the opening

  playOpening() {
    const g = this.game;
    this.god.paused = false;
    this.openingIndex = 0;
    this.lineEl = h('p', { class: 'god-opening-line' });
    const skip = button('Skip', { cls: 'btn-ghost god-opening-skip', onClick: () => this.nextOpening(true) });
    const next = h('p', { class: 'god-opening-next', text: 'Click, Space or Enter to go on' });
    this.opening = h('div', { class: 'god-opening', role: 'dialog', 'aria-label': 'The waking' }, h('div', { class: 'god-opening-box' }, this.lineEl, next), skip);
    this.opening.addEventListener('click', (e) => {
      if (e.target === skip || skip.contains(e.target)) return;
      this.nextOpening(false);
    });
    this.el.append(this.opening);
    setText(this.lineEl, OPENING[0]);
    this.lineEl.classList.add('in');
    g.bus.emit('god_opening', { line: 0 });
  }

  nextOpening(skip = false) {
    if (!this.opening) return;
    this.openingIndex++;
    if (skip || this.openingIndex >= OPENING.length) {
      this.opening.remove();
      this.opening = null;
      this.god.openingSeen = true;
      this.game.ui?.toast?.('Click a grown person to give them a little of your power.', 'info');
      this.game.bus.emit('god_opening_done', {});
      return;
    }
    this.lineEl.classList.remove('in');
    void this.lineEl.offsetWidth;
    setText(this.lineEl, OPENING[this.openingIndex]);
    this.lineEl.classList.add('in');
    this.game.bus.emit('god_opening', { line: this.openingIndex });
  }

  // ---------------------------------------------------------------- HUD

  refresh() {
    if (!this.el) return;
    const god = this.god;
    const given = god.given();
    setText(this.powerName, `${godNameOf(this.game)} · your power`);
    this.powerFill.style.width = `${Math.min(100, (given / Math.max(1, god.pool)) * 100)}%`;
    setText(this.powerText, given > god.pool ? `Over by ${given - god.pool}% · ${given}% in people (of ${god.pool}%)` : `${god.pool - given}% left to give · ${given}% in people (of ${god.pool}%)`);
    const fol = god.faith.followers().length;
    const bel = god.faith.believers().length;
    const felt = [...god.faith.people.values()].filter((r) => r.faith > 0).length;
    setText(this.faithText, felt ? `${fol} follower${fol === 1 ? '' : 's'} · ${bel} believe · ${felt} have felt you` : 'Nobody has felt you yet.');
    clear(this.prayerList);
    const prayers = god.prayers.slice(-3).reverse();
    this.prayersBox.hidden = !prayers.length;
    for (const pr of prayers) {
      const who = this.game.entities.get(pr.id);
      const b = button('', { cls: 'god-prayer', title: 'Look at them', onClick: () => {
        if (who) {
          this.openPerson(who);
          this.god.cam.setFollow(who);
        }
      } });
      b.append(h('b', { text: `${who ? shortName(who) : pr.id}: ` }), h('span', { text: `“${pr.text}”` }));
      this.prayerList.append(b);
    }
    for (const [s, b] of Object.entries(this.speedBtns)) b.classList.toggle('on', !god.paused && god.speed === Number(s));
    this.pauseBtn.classList.toggle('on', god.paused);
    // Your people.
    clear(this.peopleList);
    if (!god.gifts.size) this.peopleList.append(h('div', { class: 'god-empty', text: 'Nobody carries your power yet.' }));
    for (const [id, gift] of god.gifts) {
      const e = this.game.entities.get(id);
      if (!e) continue;
      const p = powerOf(gift.power);
      const row = button('', { cls: 'god-person-row', title: `${e.name}: ${p?.name} ${gift.share}%`, onClick: () => {
        this.openPerson(e);
        this.god.cam.setFollow(e);
      } });
      const dot = h('i', { class: 'god-dot' });
      dot.style.background = p?.color || '#fff';
      row.append(dot, h('span', { class: 'god-person-name', text: e.name }), h('span', { class: 'god-person-gift', text: `${p?.name || ''} ${gift.share}%` }));
      this.peopleList.append(row);
    }
    this.refreshStep3?.();
    this.refreshStep4?.(true);
  }

  update(dt) {
    if (!this.el || !this.game.god?.active) return;
    if (this.game.god.living) {
      if (!this.el.hidden) this.hideForLiving();
      return;
    }
    const g = this.game;
    // Fix round 1: the raid's answers come one at a time, paused or not; the talk log follows.
    try {
      this.refreshTalkLog?.();
      this.followShift10?.(); // step 10
      g.god.raidChat?.update?.();
    } catch {
      /* cosmetic */
    }
    const c = g.clock;
    const paused = this.god.paused ? ' · paused' : '';
    setText(this.clockText, `Day ${c.day} · ${c.timeString()} · ${c.phase}${paused}`);
    // Keep the gift marks' layers where the god looks (paused or not).
    for (const id of ['god_marks_under', 'god_marks_over', 'god_signs_fx']) {
      const l = g.entities.get(id);
      if (l) {
        l.x = g.camera.x + g.camera.vw / 2;
        l.y = g.camera.y + g.camera.vh / 2;
      }
    }
    this.place(this.sel, this.card?.e && this.card.kind !== 'shrine' ? this.card.e : null, 'sel');
    this.place(this.hov, this.hover && this.hover !== this.card?.e ? this.hover : null, 'hov');
    this.refreshT -= dt;
    if (this.refreshT <= 0) {
      this.refreshT = 0.3;
      this.refreshCard(true);
      this.refreshEconomy(); // step 8: when the work or the prices move
      this.refreshVillage?.(); // step 9: births, building, the village's size
    }
    // Step 3: the level and might bars, offerings and asks, when they change.
    this.s3T = (this.s3T ?? 0) - dt;
    if (this.s3T <= 0) {
      this.s3T = 0.5;
      const lv = this.god.levels;
      const key = `${lv.level}|${Math.floor(lv.might)}|${Math.floor(lv.renown)}|${this.god.offerings.waiting().map((o) => o.n).join(',')}|${this.god.offerings.open().map((a) => a.n).join(',')}|${this.game.clock?.day}`;
      if (key !== this._s3Key) {
        this._s3Key = key;
        this.refreshStep3();
      }
    }
    // Step 4: hunts and raids, when they change.
    this.s4T = (this.s4T ?? 0) - dt;
    if (this.s4T <= 0) {
      this.s4T = 0.5;
      this.refreshStep4();
      this.refreshStep5?.();
      this.refreshStep6?.();
      this.refreshFix4?.();
    }
    this.sleepT = (this.sleepT ?? 0) - dt;
    if (this.sleepT <= 0) {
      this.sleepT = 1.5;
      this.refreshSleepers();
    }
  }

  refreshSleepers() {
    if (!this.sleepBox) return;
    const night = !!this.game.clock?.isNight;
    const list = night ? this.god.people().filter((e) => this.god.dreams.canDream(e).ok) : [];
    const key = list.map((e) => e.id).join(',') + this.god.dreams.left();
    if (key === this._sleepKey) return;
    this._sleepKey = key;
    this.sleepBox.hidden = !list.length;
    setText(this.sleepBox.querySelector('.god-sleep-label'), `Asleep now · ${this.god.dreams.left()} dream${this.god.dreams.left() === 1 ? '' : 's'} left`);
    clear(this.sleepList);
    for (const e of list.slice(0, 10)) {
      this.sleepList.append(button(shortName(e), { cls: 'god-sleeper', title: 'Send them a dream', onClick: () => {
        this.openPerson(e);
        this.god.cam.follow = null;
        this.god.cam.centerOn(e.x, e.y);
      } }));
    }
  }

  place(el, e, kind) {
    if (!e || e.removed || !this.game.renderer) {
      el.hidden = true;
      return;
    }
    const r = this.game.renderer;
    const p = r.worldToCss(e.x, e.y - midHeight(e));
    const size = Math.max(16, ((e._body && e._body.stage !== 'grown' ? 12 + 8 * e._body.height : 20) * r.scale) / r.dpr);
    el.hidden = false;
    el.style.transform = `translate(${Math.round(p.x - size / 2)}px, ${Math.round(p.y - size / 2)}px)`;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.dataset.kind = kind;
  }

  // ---------------------------------------------------------------- cards

  doingOf(e) {
    const g = this.game;
    if (e.dead) return 'Dead';
    if (e.downed) return 'Fallen, hurt';
    if (e.mode === 'fight' && e.fightTarget) return `Fighting ${e.fightTarget.name || e.fightTarget.species || 'something'}`;
    if (e.mode === 'flee') return `Running from ${e.fleeFrom?.name || e.fleeFrom?.species || 'danger'}`;
    if (e.mode === 'help') return 'Helping someone';
    if (e.mode === 'patient') return 'Abed in the sickroom';
    if (e.state === 'sleep') return 'Sleeping';
    // On a hunt: said at once, even paused before their day is read again (fix round 1).
    const hu = safe(() => this.god.hunts?.huntOf?.(e));
    if (hu && hu.phase !== 'home' && !(e.r?.entry?.vl || '').startsWith('god-hunt')) return `With the hunt for ${theHuntName(hu.boss)}`;
    const doing = e.r?.entry?.doing;
    if (doing) return cap(doing);
    if (e.id === COMPANION_ID) {
      const s = safe(() => e.behavior?.status?.());
      if (typeof s === 'string' && s) return cap(s);
      if (s?.text) return cap(s.text);
      return 'Living her own day';
    }
    return ACTIVITY[e.activity] || (e.activity ? String(e.activity).replace(/_/g, ' ') : 'About the village');
  }

  moodOf(e) {
    if (e.dead) return '—';
    const th = this.god.thoughts.get(e.id);
    const fresh = th && (this.game.clock?.t ?? 0) - th.t < 900 * 0.5;
    if (e.mode === 'fight') return 'Fierce';
    if (e.mode === 'flee') return 'Afraid';
    if (e.maxHp > 0 && e.hp / e.maxHp < 0.5) return 'Hurt';
    if (fresh && FEEL[th.feeling]) return FEEL[th.feeling];
    if (e.state === 'sleep') return 'Asleep';
    // Step 3: a sacrifice that hurt, and fear of the god.
    if (this.god.offerings?.costOf(e.id)) return 'Going without';
    if ((this.god.faith.peek(e.id)?.fear || 0) >= 30) return 'Uneasy';
    return 'Calm';
  }

  refreshCard(soft = false) {
    if (!this.card) return;
    // Never rebuild a card under the player's typing, nor the miracle composer (step 3).
    if (soft && (this.card.kind === 'miracle' || this.typingInCard())) return;
    // A soft refresh (a few times a second) only rewrites the live lines, so buttons
    // under the mouse are not rebuilt.
    if (soft && this.cardLive?.key) {
      // A great one's card (step 4): rebuilt only when what it offers changes.
      if (this.cardLive.key() !== this.cardLive.keyAt) return this.renderCard();
      if (this.cardLive.live) return this.cardLive.live(); // fix round 4: a card's live line, nothing rebuilt
      const b = this.cardLive.boss;
      if (this.cardLive.hp) setText(this.cardLive.hp, b && !b.removed ? `${Math.max(0, Math.round(b.hp))} / ${b.maxHp}` : '—');
      return;
    }
    if (soft && this.cardLive) {
      const e = this.card.e;
      // Arrived at the shrine, fell asleep at night, woke: the card's actions change.
      if (e && this.card.kind === 'person' && this.cardState(e) !== this.cardLive.state && !this.typingInCard()) return this.renderCard();
      if (e && this.cardLive.doing) setText(this.cardLive.doing, this.doingOf(e));
      if (e && this.cardLive.mood) setText(this.cardLive.mood, this.moodOf(e));
      if (e && this.cardLive.hp) setText(this.cardLive.hp, `${Math.max(0, Math.round(e.hp))} / ${e.maxHp}`);
      if (this.cardLive.place) setText(this.cardLive.place, this.placeName(e) || '—');
      if (e && this.cardLive.work) this.updateWork(e); // step 8: the step they are on, the thought
      if (e && this.cardLive.talk) this.updateTalk10?.(e); // step 10: the conversation as it is said
      return;
    }
    this.renderCard();
  }

  // What the card offers now (Speak at the shrine, a dream at night): rebuilt when it changes.
  cardState(e) {
    return `${atShrine(this.game, e) ? 'S' : ''}${this.god.dreams.canDream(e).ok ? 'D' : ''}${this.god.faith.peek(e.id)?.stance || ''}${e.dead ? 'X' : ''}${e.downed ? 'd' : ''}${this.god.offerings?.waitingOf(e.id)?.n || ''}${this.god.hunts?.huntOf(e)?.phase || ''}${this.god.hunts?.vesselOf(e.id).kills || ''}${this.god.betrayal?.quarry?.().join('') || ''}${this.god.possession?.wardsOf?.(e).length || ''}${this.god.hunts?.vesselOf(e.id).kills ? this.god.possession.judge(e).causes.join('') + (this.god.possession.canTake(e).reason || '') : ''}${this.servantKey?.(e) || ''}`;
  }

  placeName(e) {
    return safe(() => this.game.locations?.at?.(e.x, e.y)?.name, '') || '';
  }

  renderCard() {
    const el = this.cardEl;
    clear(el);
    this.cardLive = null;
    const c = this.card;
    if (!c) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.classList.remove('choosing', 'talking');
    const close = button('', { cls: 'god-close', title: 'Close (Esc)', aria: 'Close', onClick: () => this.closeCard() });
    close.append(h('span', { text: '✕' }));
    el.dataset.kind = c.kind;
    if (c.kind === 'warning') return this.warningCard(el, close);
    if (c.kind === 'shrine' && this.god.shrine?.broken) {
      el.append(close, h('h2', { class: 'god-card-title', text: 'The broken stones' }), h('p', { class: 'god-card-sub', text: 'Deep Whisperwood · burned' }));
      this.shrineStep5(el);
      return;
    }
    if (c.kind === 'shrine') {
      el.append(close, h('h2', { class: 'god-card-title', text: 'The old shrine' }), h('p', { class: 'god-card-sub', text: 'Deep Whisperwood · your home' }), h('p', { class: 'god-card-text', text: `A ring of broken stones under a thousand years of moss. Nobody comes here now. Under the altar slab something old is awake again: you, ${godNameOf(this.game)}. Your presence sits here.` }));
      this.shrineActs(el);
      return;
    }
    if (c.kind === 'signs') return this.signsCard(el, close);
    if (c.kind === 'miracle') return this.miracleCard(el, close);
    if (c.kind === 'statue') return this.statueCard(el, close, c.e);
    if (c.kind === 'well') return this.wellCard(el, close);
    if (c.kind === 'boss') return this.bossCard(el, close);
    if (c.kind === 'raid') return this.raidCard(el, close); // fix round 1: the raid's group chat
    if (c.kind === 'project') return this.projectCard(el, close, c.n); // step 9: a building site
    if (c.kind === 'place' && this.isHouse(c.loc)) return this.houseCard(el, close, c.loc); // step 7
    if (c.kind === 'place') {
      const loc = c.loc;
      const people = this.god.people().filter((p) => safe(() => this.game.locations.at(p.x, p.y)?.id) === loc.id);
      const list = h('ul', { class: 'god-card-list' });
      for (const p of people.slice(0, 12)) {
        const li = h('li', {}, button(p.name, { cls: 'god-link', onClick: () => this.openPerson(p) }));
        list.append(li);
      }
      appendAll(el, [close, h('h2', { class: 'god-card-title', text: loc.name || 'A place' }), h('p', { class: 'god-card-sub', text: String(loc.kind || 'place').replace(/_/g, ' ') }), loc.description ? h('p', { class: 'god-card-text', text: loc.description }) : null, h('div', { class: 'god-label', text: people.length ? 'Here now' : 'Nobody here now' }), people.length ? list : null]);
      return;
    }
    const e = c.e;
    if (c.kind === 'creature' && e.boss && e.bossId) {
      this.card = { kind: 'boss', id: e.bossId };
      el.dataset.kind = 'boss';
      return this.bossCard(el, close);
    }
    if (c.kind === 'creature') {
      el.append(close, h('h2', { class: 'god-card-title', text: e.name || e.species }), h('p', { class: 'god-card-sub', text: e.raider ? 'Come out of the dark toward the village' : 'A creature of the land' }), h('p', { class: 'god-card-text', text: `Health ${Math.max(0, Math.round(e.hp))} / ${e.maxHp}. You give power only to people.` }));
      if (e.raider) el.append(h('div', { class: 'god-actions' }, button('Speak to the raid', { cls: 'god-btn god-raid-chat-open', onClick: () => this.openRaidChat() })));
      return;
    }
    const age = ageOf(this.game, e);
    const gift = this.god.giftOf(e);
    const can = this.god.canEmpower(e);
    const role = e.profile?.role || (e.id === COMPANION_ID ? 'weaver' : 'villager');
    const doing = h('span', { text: this.doingOf(e) });
    const mood = h('span', { text: this.moodOf(e) });
    const hp = h('span', { text: `${Math.max(0, Math.round(e.hp))} / ${e.maxHp}` });
    const place = h('span', { text: this.placeName(e) || '—' });
    this.cardLive = { doing, mood, hp, place };
    const rows = h(
      'dl',
      { class: 'god-facts' },
      h('dt', { text: 'Doing' }), h('dd', {}, doing),
      h('dt', { text: 'Where' }), h('dd', {}, place),
    );
    // Step 5: a ward carried at the neck is something the god can see (a tell; never the plan).
    // Step 6: a sharp follower's own charm and Mother Aveline's blessing ward them too.
    const wards = this.god.possession?.wardsOf?.(e) || [];
    if (wards.length) rows.append(h('dt', { text: 'Carries' }), h('dd', { class: 'god-ward', text: wards.join('; ') }));
    const p = gift && powerOf(gift.power);
    const giftEl = h('div', { class: 'god-gift' });
    if (gift) {
      // Fix round 1 (item 7): every gift they hold.
      const all = this.god.giftsOf(e);
      giftEl.append(h('div', { class: 'god-label', text: all.length > 1 ? `Your gifts · ${all.length}` : 'Your gift' }));
      for (const g of all) {
        const pp = powerOf(g.power);
        const dot = h('i', { class: 'god-dot' });
        dot.style.background = pp?.color || '#ccc';
        giftEl.append(h('div', { class: 'god-gift-name' }, dot, h('span', { text: `${pp?.name || g.power} · ${g.share}%` })));
      }
    } else if (can.ok) giftEl.append(h('div', { class: 'god-label', text: 'Your gift' }), h('div', { class: 'god-gift-none', text: 'None yet.' }));
    const th = this.god.thoughts.get(e.id);
    const thought = th?.thought && !th.pending ? h('blockquote', { class: 'god-thought' }, h('span', { text: `“${th.thought}”` })) : null;
    const follow = button(this.god.cam.follow === e ? 'Following' : 'Follow', { cls: `god-btn${this.god.cam.follow === e ? ' on' : ''}`, key: 'F', onClick: () => {
      this.god.cam.setFollow(this.god.cam.follow === e ? null : e);
      this.renderCard();
    } });
    const actions = h('div', { class: 'god-actions' }, follow);
    if (can.ok) actions.append(button(gift ? 'Change the gift' : 'Give a power', { cls: 'god-btn god-give', key: 'G', onClick: () => this.openChooser() }));
    if (can.ok && gift) actions.append(button('Add another gift', { cls: 'god-btn god-give-more', title: 'Lay another power on them beside what they hold', onClick: () => this.openChooser({ add: true }) }));
    el.append(close, h('h2', { class: 'god-card-title', text: e.name }), h('p', { class: 'god-card-sub' }, h('span', { text: `${age != null ? `${age} · ` : ''}${role} · health ` }), hp, h('span', { text: ' · ' }), mood));
    if (can.reason === 'child') el.append(h('p', { class: 'god-card-note', text: 'A child. You will not lay power on a child.' }));
    // Faith (step 2): how much they believe, and where they stand.
    let faithEl = null;
    if (this.god.faith.can(e) && e.dead) faithEl = h('p', { class: 'god-card-note', text: 'Gone. Whatever they believed went with them.' });
    else if (this.god.faith.can(e)) {
      const fr = this.god.faith.of(e.id);
      const fill = h('div', { class: 'god-faith-fill' });
      fill.style.width = `${fr.faith}%`;
      faithEl = h('div', { class: 'god-faith' }, h('div', { class: 'god-label', text: `Faith · ${STANCE_WORDS[fr.stance] || fr.stance}` }), h('div', { class: 'god-faith-track' }, fill), h('small', { class: 'god-faith-num', text: `${Math.round(fr.faith)} / 100${fr.fear >= 1 ? ` · fear of you ${Math.round(fr.fear)}` : ''}` }));
    }
    appendAll(el, [faithEl, giftEl, rows, thought]);
    // Fix round 5 (the author: "messages for every other villager"): the card is this one person.
    // First what you do with them (speak, give, call, send); all the rest (their house, work, bonds,
    // story, signs) is folded under "More about them", closed until it is asked for.
    if (!this.choose) {
      const talk = this.talkBox(e);
      if (talk) el.append(talk);
      el.classList.toggle('talking', !!talk);
      const dream = this.dreamBox(e);
      if (dream) el.append(dream);
      this.personOffer?.(el, e);
      if (this.god.servant?.is?.(e.id)) this.personServant?.(el, e); // fix round 4: the servant's orders
      this.personSeeker?.(el, e); // fix round 4: a seeker looking into you
    }
    el.append(actions);
    if (!this.choose) {
      this.personFix2?.(el, e); // fix round 2: Call to the stones, and the answer
      if (!this.god.servant?.is?.(e.id)) this.personServant?.(el, e); // Make them my servant
      this.personFix1(el, e); // fix round 1: their level, Send to the raid
      const fold = (key, words, fill) => {
        const d = h('details', { class: `god-more god-more-${key}` }, h('summary', { class: 'god-label', text: words }));
        this._open = this._open || {};
        d.open = !!this._open[key];
        d.addEventListener('toggle', () => (this._open[key] = d.open));
        fill(d);
        if (d.childNodes.length > 1) el.append(d);
        return d;
      };
      // A hunt they are on now, or the one who turned on you: in sight; the rest is folded.
      if (this.god.hunts.huntOf?.(e)) this.personStep4(el, e);
      else fold('hunt', 'Send against a great one', (d) => this.personStep4(d, e));
      if (this.god.betrayal?.quarry?.().includes(e.id)) this.personStep6(el, e);
      else {
        const full = (this.god.hunts.vesselOf(e.id)?.vessel || 0) >= 100; // a full vessel: open, in sight
        if (full && this._open?.vessel === undefined) (this._open ||= {}).vessel = true;
        const body = fold(full ? 'vessel' : 'body', 'Take their body', (d) => this.personStep6(d, e));
        if (full && body.parentNode === el) el.insertBefore(body, actions); // the thing all eight were killed for: above the buttons
      }
      const more = fold('more', `More about ${shortName(e)}`, () => {});
      this.personStep9(more, e); // step 9: with child, a baby, the building they work on
      this.personStep8(more, e);
      this.personStep10?.(more, e); // what they keep to themselves; a plot told to you
      this.personStep3(more, e);
      this.personStep5(more, e);
      this.personStep7(more, e);
      if (more.childNodes.length > 1) el.append(more);
    }
    this.cardLive.state = this.cardState(e);
    if (gift) el.append(this.takeRow(e, gift));
    // Choosing: the card shows only the person and the chooser, so it fits a 720-line screen.
    el.classList.toggle('choosing', !!(this.choose && can.ok));
    if (this.choose && can.ok) el.append(this.chooser(e, gift));
  }

  // Words at the shrine (step 2): only while they stand there.
  talkBox(e) {
    if (!this.god.faith.can(e) || !atShrine(this.game, e) || e.dead || e.downed || e.state === 'downed' || e.state === 'sleep') return null;
    const box = h('div', { class: 'god-talk' }, h('div', { class: 'god-label', text: 'Speak to them, from the stones' }));
    const lines = h('div', { class: 'god-talk-lines' });
    for (const t of this.god.talks.filter((x) => x.id === e.id).slice(-8)) {
      lines.append(h('p', { class: `god-talk-line from-${t.from}`, text: t.from === 'god' ? `You: ${t.text}` : `${shortName(e)}: ${t.text}` }));
    }
    const input = h('input', { type: 'text', class: 'god-input god-talk-input', maxlength: String(MAX_WORDS), placeholder: 'Say something…', 'aria-label': 'What you say' });
    input.value = this.drafts?.[`talk:${e.id}`] || '';
    input.addEventListener('input', () => ((this.drafts = this.drafts || {})[`talk:${e.id}`] = input.value));
    const send = async () => {
      const text = input.value.trim();
      if (!text) return;
      // One answer at a time from each person; someone else can be spoken to meanwhile.
      this._speakingTo = this._speakingTo || new Set();
      if (this._speakingTo.has(e.id)) {
        this.game.ui?.toast?.(`${shortName(e)} is still answering.`, 'info');
        return;
      }
      this._speakingTo.add(e.id);
      this._speaking = true;
      input.value = '';
      (this.drafts = this.drafts || {})[`talk:${e.id}`] = '';
      sendBtn.disabled = true;
      // What you said shows at once; their answer follows it.
      lines.append(h('p', { class: 'god-talk-line from-god', text: `You: ${text}` }));
      lines.scrollTop = lines.scrollHeight;
      try {
        const r = await speak(this.game, e, text);
        if (!r.ok) this.game.ui?.toast?.(r.reason === 'not_here' || r.reason === 'left' ? 'They are no longer at the stones to answer.' : 'They cannot hear you.', 'warn');
      } finally {
        this._speakingTo.delete(e.id);
        this._speaking = this._speakingTo.size > 0;
        if (this.card?.e === e) this.renderCard();
        this.cardEl.querySelector('.god-talk-input')?.focus();
      }
    };
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        send();
      }
    });
    const sendBtn = button('Speak', { cls: 'god-btn god-speak', onClick: send });
    box.append(lines, h('div', { class: 'god-talk-row' }, input, sendBtn));
    // The newest words in sight (tester, step 2).
    requestAnimationFrame(() => (lines.scrollTop = lines.scrollHeight));
    return box;
  }

  // A dream (step 2): at night, to someone asleep.
  dreamBox(e) {
    const can = this.god.dreams.canDream(e);
    if (!can.ok) {
      if (can.reason === 'spent' && this.game.clock?.isNight) return h('p', { class: 'god-card-note', text: 'You have no more dreams to send tonight.' });
      if (can.reason === 'dreaming') return h('p', { class: 'god-card-note god-dreaming', text: 'They are dreaming your dream.' });
      return null;
    }
    const box = h('div', { class: 'god-dream' }, h('div', { class: 'god-label', text: `Send a dream · ${this.god.dreams.left()} left tonight` }));
    const input = h('input', { type: 'text', class: 'god-input god-dream-input', maxlength: String(MAX_DREAM), placeholder: 'What they dream…', 'aria-label': 'The dream' });
    input.value = this.drafts?.[`dream:${e.id}`] || '';
    input.addEventListener('input', () => ((this.drafts = this.drafts || {})[`dream:${e.id}`] = input.value));
    const send = () => {
      const r = this.god.dreams.send(e, input.value);
      if (!r.ok) {
        this.game.ui?.toast?.(r.reason === 'empty' ? 'A dream needs a few words.' : 'That dream cannot be sent now.', 'warn');
        return;
      }
      (this.drafts = this.drafts || {})[`dream:${e.id}`] = '';
      this.game.ui?.toast?.(`${shortName(e)} dreams. They will wake with it.`, 'good');
      this.renderCard();
    };
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        send();
      }
    });
    box.append(h('div', { class: 'god-talk-row' }, input, button('Send', { cls: 'god-btn god-send-dream', onClick: send })));
    return box;
  }

  takeRow(e, gift) {
    const row = h('div', { class: 'god-take' }, h('div', { class: 'god-label', text: 'Take it back' }));
    const btns = h('div', { class: 'god-shares' });
    for (const s of SHARES.filter((s) => s < gift.share)) btns.append(button(`to ${s}%`, { cls: 'god-share god-take-part', title: `Leave them ${s}%`, onClick: () => this.god.take(e, s) }));
    btns.append(button('All', { cls: 'god-share god-take-all', title: 'Take all of it back', onClick: () => this.god.take(e, 0) }));
    row.append(btns);
    return row;
  }

  chooser(e, gift) {
    const god = this.god;
    const ch = this.choose;
    const box = h('div', { class: 'god-chooser' }, h('div', { class: 'god-label', text: ch.add ? 'Another power, beside what they hold' : 'Which power' }));
    const grid = h('div', { class: 'god-powers' });
    const held = new Set(god.giftsOf(e).map((x) => x.power));
    if (ch.add && gift && ch.power === gift.power) ch.power = allPowerIds().find((id) => !held.has(id)) || ch.power;
    for (const id of allPowerIds()) {
      if (ch.add && gift && id === gift.power) continue; // the first gift is changed with "Change the gift"
      const p = powerOf(id);
      const b = button('', { cls: `god-power-btn${ch.power === id ? ' on' : ''}`, title: p.blurb, onClick: () => {
        ch.power = id;
        ch.share = null;
        this.renderCard();
      } });
      b.dataset.power = id;
      const dot = h('i', { class: 'god-dot' });
      dot.style.background = p.color;
      b.append(dot, h('span', { text: p.miracle ? `${p.glyph || ''} ${p.name}`.trim() : p.name }), h('small', { text: p.miracle ? 'Your own' : p.kind === 'weave' ? 'Weave' : 'Body' }));
      grid.append(b);
    }
    box.append(grid, h('p', { class: 'god-card-text god-blurb', text: powerOf(ch.power).blurb }));
    const L = god.levels.info;
    box.append(h('div', { class: 'god-label', text: `How much of it · ${god.left() + (gift ? gift.share : 0)}% you can give them · level ${L.n}: up to ${L.maxShare}%, ${L.people} people` }));
    if (!gift && god.gifts.size >= L.people) box.append(h('p', { class: 'god-card-note', text: `At level ${L.n} only ${L.people} people can carry your power at once. Rise, or take a gift back.` }));
    const shares = h('div', { class: 'god-shares' });
    const extraOf = (pw) => (god.extra.get(e.id) || []).find((x) => x.power === pw) || null;
    const same = ch.add ? extraOf(ch.power) : gift;
    const current = same ? same.share : 0;
    for (const s of SHARES) {
      const lvOk = s <= L.maxShare || (same && s <= same.share);
      const ppl = !!gift || god.gifts.size < L.people;
      const ok = lvOk && ppl && fits(god.pool, god.given(), s, current) && !(same && same.power === ch.power && same.share === s);
      const b = button(`${s}%`, { cls: `god-share${ch.share === s ? ' on' : ''}${lvOk ? '' : ' locked'}`, disabled: !ok, title: ok ? `${s}% of ${powerOf(ch.power).name}` : !lvOk ? `Needs level ${god.levelFor('share', s)}` : !ppl ? 'Too many people carry your power for your level' : 'Not enough power', onClick: () => {
        ch.share = s;
        this.renderCard();
      } });
      b.dataset.share = String(s);
      shares.append(b);
    }
    box.append(shares);
    const give = button(ch.share ? `Give ${powerOf(ch.power).name} ${ch.share}%` : 'Choose how much', { cls: 'god-btn god-confirm', disabled: !ch.share, onClick: () => {
      const r = god.give(e, ch.power, ch.share, { add: !!ch.add });
      if (!r.ok) this.game.ui?.toast?.(r.reason === 'pool' ? 'You do not have that much power to give.' : r.reason === 'level' ? `That share needs level ${r.need}.` : r.reason === 'people' ? `At your level no more people can carry your power (level ${r.need}).` : 'That cannot be given.', 'warn');
      this.choose = null;
      this.renderCard();
    } });
    const cancel = button('Cancel', { cls: 'god-btn btn-ghost', onClick: () => this.closeChooser() });
    box.append(h('div', { class: 'god-actions' }, give, cancel));
    return box;
  }
}

Object.assign(GodView.prototype, Step3View);
Object.assign(GodView.prototype, Step4View);
Object.assign(GodView.prototype, Step5View);
Object.assign(GodView.prototype, Step6View);
Object.assign(GodView.prototype, Step7View);
Object.assign(GodView.prototype, Step8View);
Object.assign(GodView.prototype, Fix1View);
Object.assign(GodView.prototype, Step9View);
Object.assign(GodView.prototype, Step10View);
Object.assign(GodView.prototype, Fix2View);
Object.assign(GodView.prototype, Fix4View); // fix round 4: seekers, the servant
 // fix round 2: the call to the stones // step 10: the village talking (after the fix round's log, which it replaces)
