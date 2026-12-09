// The level-up pick on screen (round 17, src/cards/cards.js). It opens on its own a moment
// after a level (or a boss's soul), pausing the game: three cards side by side, each with its
// art, name, rarity, kind and what it does at the rank it would reach. Keys 1/2/3 or a click
// pick; R draws three new ones, once per level; Esc or the close button leaves the pick waiting
// behind the "Level up" chip at the top of the screen, which opens it again. The Character
// panel gets a "Cards" box: every card held, its rank and what it does.

import { h, button, clear } from './dom.js';
import { makePanel } from './modal.js';
import { cardDef, RARITY, KIND_LABEL, rankWord } from '../cards/data.js';
import { bossDef } from '../bosses/defs.js';

function safe(fn, d = null) {
  try {
    const v = fn();
    return v === undefined ? d : v;
  } catch (err) {
    console.warn('[cards]', err);
    return d;
  }
}

// A small painted mark for each kind of card (no emoji: the game draws its own faces).
export function paintCardArt(canvas, def) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const c = def.color || '#ffffff';
  const g = ctx.createRadialGradient(W / 2, H / 2, 2, W / 2, H / 2, W / 2);
  g.addColorStop(0, `${c}55`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = c;
  ctx.strokeStyle = c;
  ctx.lineWidth = 3;
  ctx.lineCap = 'square';
  const px = (x, y, w = 3, hh = 3) => ctx.fillRect(Math.round(x), Math.round(y), w, hh);
  switch (def.kind) {
    case 'sword':
      for (let i = 0; i < 9; i++) px(10 + i * 3, 36 - i * 3, 3, 3);
      ctx.fillStyle = '#ffffff';
      for (let i = 2; i < 9; i++) px(11 + i * 3, 36 - i * 3, 1, 1);
      ctx.fillStyle = c;
      px(8, 32, 10, 3);
      px(11, 29, 3, 10);
      break;
    case 'weave':
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        px(24 + Math.cos(a) * 12 - 1, 24 + Math.sin(a) * 12 - 1);
        px(24 + Math.cos(a + 0.4) * 6 - 1, 24 + Math.sin(a + 0.4) * 6 - 1, 2, 2);
      }
      ctx.fillStyle = '#ffffff';
      px(22, 22, 4, 4);
      break;
    case 'move':
      for (let i = 0; i < 4; i++) {
        ctx.globalAlpha = 0.3 + i * 0.22;
        px(8 + i * 6, 22, 5, 4);
      }
      ctx.globalAlpha = 1;
      px(32, 18, 4, 12);
      px(36, 21, 3, 6);
      px(39, 23, 2, 2);
      break;
    case 'guard':
    default:
      px(14, 12, 20, 4);
      px(14, 12, 4, 16);
      px(30, 12, 4, 16);
      px(17, 28, 4, 4);
      px(27, 28, 4, 4);
      px(21, 32, 6, 4);
      ctx.fillStyle = '#ffffff';
      px(22, 18, 4, 4);
      break;
  }
  if (def.rarity === 'soul') {
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < 5; i++) px(38 + (i % 2) * 2, 4 + i * 3, 2, 2);
    ctx.globalAlpha = 1;
  }
}

export class CardsView {
  constructor(game) {
    this.game = game;
    this.panel = null;
    this.chip = null;
    this.openAt = null; // seconds of real time until it opens by itself
    this.deferred = false;
    this.onKey = (e) => this.key(e);
    const bus = game.bus;
    bus?.on?.('level_up', (p) => {
      if (p?.entity === game.player) this.soon(1.3);
    });
    bus?.on?.('cards_changed', () => this.syncChip());
    bus?.on?.('soul_pick', () => this.soon(0.6));
    bus?.on?.('game_start', () => {
      // A save that owes picks (an old save's missed levels): the chip says so; it opens on its own once.
      this.syncChip();
      if (game.cards?.pending?.() > 0) this.soon(2);
    });
  }

  get cards() {
    return this.game.cards;
  }

  isOpen() {
    const ui = this.game.ui;
    return !!this.panel && !!ui?.stack?.includes(this.panel);
  }

  soon(s) {
    this.deferred = false;
    if (typeof setTimeout !== 'function') return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.tick(), Math.max(0, s) * 1000);
  }

  canOpen() {
    const g = this.game;
    const ui = g.ui;
    const P = g.player;
    if (!ui || !P || g.state !== 'playing') return false;
    if (ui.isModalOpen?.() || ui.chat?.typing) return false;
    if (P.downed || P.dead || !P.isAlive?.()) return false;
    if (g.story?.active || g.story?.coversScreen?.()) return false;
    if (g.finisher?.playing || g.murder?.scene?.playing) return false;
    return true;
  }

  // Real time, paused or not: open once nothing stands in the way.
  tick() {
    this.timer = null;
    if (!this.cards?.pending?.() || this.deferred || this.isOpen()) return;
    if (!this.canOpen()) {
      this.timer = setTimeout(() => this.tick(), 500);
      return;
    }
    this.open();
  }

  open() {
    const g = this.game;
    const ui = g.ui;
    const cards = this.cards;
    if (!ui || !cards || !cards.pending()) return false;
    if (this.isOpen()) return true;
    // Never while you are down (the chip waits; tester #11).
    const P = g.player;
    if (!P || P.downed || P.dead || !P.isAlive?.()) {
      g.audio?.play?.('error');
      return false;
    }
    const offer = cards.offer();
    if (!offer) return false;
    const top = ui.top?.();
    if (top && top.id !== 'pause') ui.closeModal(top, true);
    const panel = makePanel({ id: 'cards', title: 'Choose a card', subtitle: '', iconName: 'scroll', cls: 'panel-wide panel-cards', closeLabel: 'Later' });
    panel.pauses = true;
    panel.onClose = () => {
      window.removeEventListener('keydown', this.onKey, true);
      this.panel = null;
      if (this.cards?.pending?.()) this.deferred = true;
      this.syncChip();
    };
    this.panel = panel;
    this.render();
    ui.openModal(panel);
    window.addEventListener('keydown', this.onKey, true);
    g.audio?.play?.('card_flip');
    this.syncChip();
    return true;
  }

  key(e) {
    if (!this.isOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const k = e.key;
    if (k === '1' || k === '2' || k === '3') {
      e.preventDefault();
      e.stopPropagation();
      this.choose(Number(k) - 1);
    } else if (k === 'r' || k === 'R') {
      e.preventDefault();
      e.stopPropagation();
      this.reroll();
    }
  }

  reroll() {
    if (!this.cards?.reroll?.()) {
      this.game.audio?.play?.('error');
      return false;
    }
    this.game.audio?.play?.('card_flip', { pitch: 0.85 });
    this.render(true);
    return true;
  }

  choose(i) {
    const g = this.game;
    const got = this.cards?.pick?.(i);
    if (!got) return false;
    g.audio?.play?.('card_pick');
    const words = got.rank > 1 ? `${got.def.name} ${rankWord(got.rank)}` : got.def.name;
    safe(() => g.ui?.toast?.(`${words}: ${got.def.text(got.rank).split('. ')[0].replace(/\.+$/, '')}.`, 'good', { title: got.def.rarity === 'soul' ? 'Soul card' : 'Card' }));
    try {
      const P = g.player;
      g.particles?.emit?.('levelup', P.x, P.y - 10, { count: 18, colors: [got.def.color, '#ffffff'] });
    } catch {
      /* look only */
    }
    if (this.cards.pending()) {
      this.cards.offer();
      this.render(true);
    } else {
      g.ui?.closeModal?.(this.panel, true);
    }
    const cv = g.ui?.character;
    if (cv?.isOpen?.()) safe(() => cv.render());
    return true;
  }

  render(flip = false) {
    const p = this.panel;
    const cards = this.cards;
    if (!p || !cards) return;
    const o = cards.offer();
    if (!o) return;
    const boss = o.soul ? bossDef(o.soul)?.name || 'the boss' : null;
    const left = cards.pending();
    p.setTitle(o.soul ? `A soul card from ${boss}` : `Level ${o.level}: choose a card`, o.soul ? 'Its soul is yours. Take one of its three ways of fighting.' : `One of three, beside your stat points.${left > 1 ? ` ${left} picks waiting.` : ''}`);
    clear(p.body);
    const row = h('div', { class: `cards-row${flip ? ' cards-flip' : ''}` });
    o.ids.forEach((id, i) => {
      const def = cardDef(id);
      if (!def) return;
      const now = cards.rank(id);
      const next = Math.min(def.max, now + 1);
      const art = h('canvas', { class: 'lvcard-art', width: 48, height: 48 });
      paintCardArt(art, def);
      const rar = RARITY[def.rarity] || RARITY.common;
      const btn = h(
        'button',
        { type: 'button', class: `lvcard lvcard-${def.rarity} lvcard-kind-${def.kind}`, style: `--card:${def.color};--rar:${rar.color}`, 'data-card': id, 'aria-label': `${i + 1}: ${def.name}` },
        h('span', { class: 'lvcard-key', text: String(i + 1) }),
        art,
        h('span', { class: 'lvcard-name', text: `${def.name}${next > 1 ? ` ${rankWord(next)}` : ''}` }),
        h('span', { class: 'lvcard-meta', text: `${rar.label} · ${KIND_LABEL[def.kind] || def.kind}${now > 0 ? ` · rank ${now} → ${next}` : ''}` }),
        h('span', { class: 'lvcard-text', text: def.text(next) }),
      );
      btn.addEventListener('click', () => this.choose(i));
      row.append(btn);
    });
    p.body.append(row);
    clear(p.foot);
    if (!o.soul) {
      const rb = button(o.rerolled ? 'Rerolled' : 'Reroll (R)', { cls: 'btn-ghost', disabled: !cards.canReroll(), title: 'Draw three new cards, once a level' });
      rb.addEventListener('click', () => this.reroll());
      p.foot.append(rb);
    }
    const later = button('Later (Esc)', { cls: 'btn-ghost', title: 'Leave the pick waiting: the "Level up" chip at the top opens it again' });
    later.addEventListener('click', () => this.game.ui?.closeModal?.(this.panel));
    p.foot.append(h('span', { class: 'cards-hint', text: 'Keys 1, 2, 3 or a click to choose' }), later);
  }

  // The chip at the top of the screen while a pick waits and the panel is shut.
  syncChip() {
    const root = this.game.ui?.root;
    if (!root || typeof document === 'undefined') return;
    const n = this.cards?.pending?.() || 0;
    const show = n > 0 && !this.isOpen();
    if (!this.chip && show) {
      this.chip = h('button', { type: 'button', class: 'card-chip', title: 'Choose your level-up card' });
      this.chip.addEventListener('click', () => {
        this.deferred = false;
        this.open();
      });
      root.append(this.chip);
    }
    if (!this.chip) return;
    this.chip.hidden = !show;
    const soul = this.cards?.soulsOwed?.length > 0;
    this.chip.textContent = soul ? `Soul card${n > 1 ? ` (${n})` : ''}` : `Level up${n > 1 ? ` (${n})` : ''}: choose a card`;
    this.chip.classList.toggle('card-chip-soul', soul);
  }

  // The Character panel's box: every card held.
  wrapCharacter() {
    if (this.wrapped) return;
    const cv = this.game?.ui?.character;
    if (!cv || typeof cv.render !== 'function') return;
    const orig = cv.render.bind(cv);
    const self = this;
    cv.render = function cardsRender(...args) {
      const r = orig(...args);
      safe(() => self.renderSheet(cv));
      return r;
    };
    this.wrapped = true;
  }

  renderSheet(cv) {
    const body = cv?.panel?.body;
    if (!body) return;
    const grid = body.querySelector('.chs') || body;
    let box = grid.querySelector('.chs-cards');
    if (!box) {
      box = h('section', { class: 'chs-box chs-wide chs-cards' });
      grid.append(box);
    }
    clear(box);
    const held = this.cards?.owned?.() || [];
    const n = this.cards?.pending?.() || 0;
    box.append(h('h3', null, h('span', { text: 'Cards' }), h('span', { class: 'chs-h-note', text: held.length ? `${held.length} held` : 'one each level' })));
    if (n > 0) {
      const b = button(`Choose a card (${n} waiting)`, { cls: 'btn-ember' });
      b.addEventListener('click', () => this.open());
      box.append(b);
    }
    if (!held.length) box.append(h('p', { class: 'chs-cards-none', text: 'Each level brings one pick of three cards. They change how you fight.' }));
    const list = h('ul', { class: 'chs-cards-list' });
    for (const { id, rank } of held) {
      const def = cardDef(id);
      if (!def) continue;
      const art = h('canvas', { class: 'lvcard-art lvcard-art-small', width: 48, height: 48 });
      paintCardArt(art, def);
      list.append(h('li', { class: `chs-card lvcard-${def.rarity}`, style: `--card:${def.color}`, title: def.text(rank) }, art, h('span', { class: 'chs-card-name', text: `${def.name}${rank > 1 ? ` ${rankWord(rank)}` : ''}` }), h('span', { class: 'chs-card-text', text: def.text(rank) })));
    }
    box.append(list);
    safe(() => this.game.soulTake?.renderSheet?.(box));
  }
}
