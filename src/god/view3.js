// The god's screen, step 3 (DESIGN §45): the level and might in the HUD (with what the next
// level brings), the signs panel and choosing where a sign falls, the statue and well cards,
// offerings and asks (in the HUD and on the giver's card), signs laid on a person from their
// card, and the composer for a miracle of the god's own. Mixed into GodView (view.js).
// Keys: X the signs, M a miracle of your own, Esc cancels choosing a target. Every panel has
// its ✕; nothing uses alert or confirm; text goes in through textContent only.

import { h, button, setText, clear } from '../ui/dom.js';
import { SIGNS, SIGN_IDS } from './signs.js';
import { LEVELS, levelInfo, reachPx } from './levels.js';
import { OFFERINGS, answerHint } from './offerings.js';
import { MIRACLE_SHAPES, MIRACLE_TWISTS, MIRACLE_COLORS, MIRACLE_GLYPHS, MIRACLE_COST, MIRACLE_LEVEL, miracleEssences } from './miracles.js';
import { shortName } from './names.js';
import { isPerson } from './god.js';

export const WHY = {
  level: (r) => `Needs level ${r.need}`,
  might: (r) => `Needs ${r.cost} might`,
  reach: () => 'Out of your reach (rise to reach farther)',
  night: () => 'Only at night',
  target: () => 'Nothing there to do it to',
  done: () => 'Already done',
  child: () => 'Never on a child',
  still: () => 'It will not move any further that way',
  cooldown: (r) => `Rested in ${r.days} day${r.days === 1 ? '' : 's'}`,
  many: () => 'You have made all you can',
  people: (r) => `Needs level ${r.need} to empower more people`,
  name: () => 'Give it a name: letters only, 2 or more',
  name_taken: () => 'You already have a power by that name',
  essences: () => 'Choose one or two essences',
  shape: () => 'Choose a shape',
  twists: () => 'At most two twists',
  color: () => 'Choose a colour',
  glyph: () => 'Choose a glyph',
  weave: () => 'Those parts do not hold together',
};

export function why(r) {
  const f = r && WHY[r.reason];
  if (r?.reason === 'shrine') return 'You have no shrine: no signs until you win back a place';
  return f ? f(r) : 'Not now';
}

const SHAPE_WORDS = { bolt: 'Bolt', beam: 'Beam', nova: 'Nova', orb: 'Orb', rain: 'Rain', blast: 'Blast', throw: 'Throw', bind: 'Bind', ward: 'Ward' };

export const Step3View = {
  // ---------------------------------------------------------------- HUD

  mountStep3() {
    this.levelLine = h('div', { class: 'god-level-line' });
    this.levelFill = h('div', { class: 'god-level-fill' });
    this.levelNext = h('div', { class: 'god-level-next' });
    this.mightFill = h('div', { class: 'god-might-fill' });
    this.mightText = h('div', { class: 'god-power-text god-might-text' });
    this.levelBox = h(
      'div',
      { class: 'god-level' },
      this.levelLine,
      h('div', { class: 'god-power-track god-level-track' }, this.levelFill),
      this.levelNext,
      h('div', { class: 'god-power-track god-might-track' }, this.mightFill),
      this.mightText,
    );
    this.power.append(this.levelBox);
    this.signsBtn = button('Signs', { cls: 'god-btn god-signs-btn', key: 'X', title: 'Signs in the world (X)', onClick: () => this.toggleSigns() });
    this.miracleBtn = button('Miracle', { cls: 'god-btn god-miracle-btn', key: 'M', title: 'A power of your own (M)', onClick: () => this.openMiracle() });
    this.top.insertBefore(h('div', { class: 'god-acts' }, this.signsBtn, this.miracleBtn), this.top.lastChild);
    this.offerList = h('div', { class: 'god-offer-list' });
    this.offerBox = h('div', { class: 'god-offers', hidden: true }, h('div', { class: 'god-label', text: 'Offerings on the stones' }), this.offerList);
    this.askList = h('div', { class: 'god-ask-list' });
    this.askBox = h('div', { class: 'god-asks', hidden: true }, h('div', { class: 'god-label', text: 'Asked of you' }), this.askList);
    // What waits on the god comes first in the panel (tester, step 3: below the gifts it was out of sight).
    this.people.insertBefore(this.askBox, this.people.firstChild);
    this.people.insertBefore(this.offerBox, this.askBox);
    this.targetHint = h('div', { class: 'god-target-hint', hidden: true });
    this.el.append(this.targetHint);
    for (const ev of ['god_level', 'god_might', 'god_offering', 'god_offering_taken', 'god_ask', 'god_sign', 'god_miracle', 'god_fear']) {
      this.game.bus.on(ev, () => {
        this.refreshStep3();
        if (this.card && !this.choose && !this._speaking && !this.typingInCard() && this.card.kind !== 'miracle' && this.card.kind !== 'signs') this.renderCard(); // fix round 4: Signs keeps its own key
      });
    }
    this.refreshStep3();
  },

  refreshStep3() {
    if (!this.levelBox) return;
    const lv = this.god.levels;
    const L = lv.info;
    const next = lv.next();
    setText(this.levelLine, `Level ${L.n} · ${L.name}`);
    // Step 5: a god with no shrine is held at a lower level than it has risen to.
    if (this.god.shrineless && lv.level > L.n) {
      this.levelFill.style.width = '100%';
      setText(this.levelNext, `Held here with no shrine (you have risen to level ${lv.level}). Win back a place to be worshipped.`);
    } else if (next) {
      const span = next.at - L.at;
      this.levelFill.style.width = `${Math.max(0, Math.min(100, ((lv.renown - L.at) / span) * 100))}%`;
      setText(this.levelNext, `${Math.floor(lv.renown)} / ${next.at} to level ${next.n}. Next: ${next.brings}`);
    } else {
      this.levelFill.style.width = '100%';
      setText(this.levelNext, 'The highest level. Your own miracles are open to you.');
    }
    this.levelBox.title = [...LEVELS, levelInfo(LEVELS.length + 1), levelInfo(LEVELS.length + 2)].map((x) => `Level ${x.n}, ${x.name} (${x.at}): ${x.brings}`).join('\n') + '\n… and on, without end.';
    const cap = lv.mightCap();
    this.mightFill.style.width = `${Math.min(100, (lv.might / cap) * 100)}%`;
    setText(this.mightText, `Might ${Math.floor(lv.might)} / ${cap} · spent on signs`);
    // The people's list sits under the power block, however tall it is.
    const pb = this.power.getBoundingClientRect?.();
    const root = this.el.getBoundingClientRect?.();
    if (pb && root && pb.bottom > 0) {
      const z = this.game.ui?._uiz || 1; // (the panel is zoomed: its own pixels are larger)
      const top = Math.round((pb.bottom - root.top) / z + 8);
      this.people.style.top = `${top}px`;
      this.people.style.maxHeight = `calc(100% - ${top + 60}px)`;
    }
    this.miracleBtn.classList.toggle('locked', lv.level < MIRACLE_LEVEL);
    this.miracleBtn.title = lv.level < MIRACLE_LEVEL ? `A power of your own (M): opens at level ${MIRACLE_LEVEL}` : 'A power of your own (M)';
    // Offerings waiting, with accept and refuse.
    const offs = this.god.offerings.waiting().slice(-4).reverse();
    this.offerBox.hidden = !offs.length;
    clear(this.offerList);
    for (const o of offs) {
      const who = this.game.entities.get(o.id);
      const row = h('div', { class: 'god-offer' });
      const look = button('', { cls: 'god-prayer god-offer-who', title: 'Look at them', onClick: () => who && (this.openPerson(who), this.god.cam.setFollow(who)) });
      look.append(h('b', { text: `${who ? shortName(who) : o.id}: ` }), h('span', { text: o.what }));
      if (o.ask) look.append(h('em', { text: ` · “${o.ask.text}”` })); // never append(null): it writes "null" (tester, step 3)
      const acts = h('div', { class: 'god-offer-acts' }, button('Accept', { cls: 'god-btn god-accept', title: 'Take it: it feeds your might', onClick: () => this.god.offerings.accept(o.n) }), button('Refuse', { cls: 'god-btn btn-ghost god-refuse', title: 'Push it back: they take it home, and feel it', onClick: () => this.god.offerings.refuse(o.n) }));
      row.append(look, acts);
      this.offerList.append(row);
    }
    const asks = this.god.offerings.open().slice(-4).reverse();
    this.askBox.hidden = !asks.length;
    clear(this.askList);
    for (const a of asks) {
      const who = this.game.entities.get(a.id);
      const b = button('', { cls: 'god-prayer god-ask', title: answerHint(a, this.game), onClick: () => who && (this.openPerson(who), this.god.cam.setFollow(who)) });
      b.append(h('b', { text: `${who ? shortName(who) : a.id}: ` }), h('span', { text: `“${a.text}”` }), h('small', { class: 'god-ask-hint', text: `Answer: ${answerHint(a, this.game)} · ${Math.max(0, a.until - (this.game.clock?.day ?? 1)) + 1} day(s)` }));
      this.askList.append(b);
    }
  },

  // ---------------------------------------------------------------- signs

  toggleSigns() {
    if (this.card?.kind === 'signs') return this.closeCard();
    this.cancelTarget();
    this.choose = null;
    this.card = { kind: 'signs' };
    this.renderCard();
  },

  signsCard(el, close) {
    // Fix round 4 (tester): rebuilt only when what it offers changes (it was rebuilt several times a
    // second, and a click on a sign could land on a button that was gone).
    const key = () => `${this.god.levels.info.n}|${SIGN_IDS.map((id) => (this.god.levels.canSpend(SIGNS[id].cost) ? 1 : 0)).join('')}|${this.god.shrineless}|${!!this.god.ended}|${!!this.game.clock?.isNight}|${!!this.god.signs.wellRuns}`;
    this.cardLive = { key, keyAt: key() };
    const subText = () => `Level ${this.god.levels.info.n} · ${Math.floor(this.god.levels.might)} might${this.god.shrineless ? ' · no shrine' : ''}`;
    const sub = h('p', { class: 'god-card-sub god-boss-sub', text: subText() });
    this.cardLive.live = () => (sub.textContent = subText());
    el.append(close, h('h2', { class: 'god-card-title', text: 'Signs' }), sub);
    el.append(h('p', { class: 'god-card-text', text: 'Things you do in the world that people see and talk about. Choose one, then where it falls.' }));
    const list = h('div', { class: 'god-sign-list' });
    for (const id of SIGN_IDS) {
      const s = SIGNS[id];
      const locked = this.god.levels.info.n < s.level;
      let r = { ok: true };
      if (this.god.shrineless || this.god.ended) r = { ok: false, reason: 'shrine' };
      else if (locked) r = { ok: false, reason: 'level', need: s.level };
      else if (!this.god.levels.canSpend(s.cost)) r = { ok: false, reason: 'might', cost: s.cost };
      else if (s.night && !this.game.clock?.isNight) r = { ok: false, reason: 'night' };
      else if (id === 'well' && this.god.signs.wellRuns) r = { ok: false, reason: 'done' };
      const label = id === 'candles' && this.god.signs.candlesLit ? 'Snuff the candles' : s.name;
      const b = button('', { cls: `god-sign-btn${locked ? ' locked' : ''}`, disabled: !r.ok, title: r.ok ? s.blurb : `${why(r)}. ${s.blurb}`, onClick: () => this.pickSign(id) });
      b.dataset.sign = id;
      b.append(h('span', { class: 'god-sign-name', text: label }), h('small', { text: r.ok ? `${s.cost} might` : why(r) }));
      list.append(b);
    }
    el.append(list);
  },

  pickSign(id) {
    const s = SIGNS[id];
    if (!s) return;
    if (s.target === 'none') {
      const r = this.god.signs.make(id);
      if (!r.ok) this.game.ui?.toast?.(why(r), 'warn');
      this.renderCard();
      return;
    }
    this.closeCard();
    this.targeting = id;
    const what = s.target === 'statue' ? 'a statue' : s.target === 'person' ? 'a person' : s.target === 'well' ? 'the dead well by the stones' : 'a place';
    setText(this.targetHint, `${s.name}: click ${what} within your reach (the ring) · Esc cancels`);
    this.targetHint.hidden = false;
    this.game.canvas?.classList?.add('god-targeting');
  },

  cancelTarget() {
    if (!this.targeting) return;
    this.targeting = null;
    this.targetHint.hidden = true;
    this.game.canvas?.classList?.remove('god-targeting');
  },

  // A click while choosing where a sign falls.
  targetClick(cssX, cssY) {
    if (String(this.targeting).startsWith('servant:')) return this.servantTargetClick?.(cssX, cssY); // fix round 4
    const id = this.targeting;
    const s = SIGNS[id];
    const g = this.game;
    const w = g.renderer.cssToWorld(cssX, cssY);
    let target = null;
    if (s.target === 'statue') target = this.statueAt(w.x, w.y, 18);
    else if (s.target === 'well') target = this.god.well?.hit?.(w.x, w.y) || (this.god.well && Math.hypot(w.x - this.god.well.x, w.y - this.god.well.y) < 22) ? this.god.well : null;
    else if (s.target === 'person') {
      const p = this.pick(cssX, cssY);
      target = p?.kind === 'person' ? p.e : null;
    } else target = { x: w.x, y: w.y };
    if (!target) {
      g.ui?.toast?.(s.target === 'statue' ? 'Click on a statue.' : s.target === 'person' ? 'Click on a person.' : 'Click on the dead well.', 'info');
      return;
    }
    const r = this.god.signs.make(id, target);
    if (!r.ok) {
      g.ui?.toast?.(why(r), 'warn');
      return;
    }
    this.cancelTarget();
  },

  statueAt(x, y, r = 14) {
    let best = null;
    let bd = r;
    for (const s of this.god.statues || []) {
      if (s.hit(x, y)) return s;
      const d = Math.hypot(s.x - x, s.y - 12 - y);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  },

  // A statue's card: turn it, move it.
  statueCard(el, close, st) {
    const faces = ['south', 'south-west', 'west', 'north-west', 'north', 'north-east', 'east', 'south-east'];
    el.append(close, h('h2', { class: 'god-card-title', text: st.name }), h('p', { class: 'god-card-sub', text: `A statue · faces ${faces[st.face]}${st.off.x || st.off.y ? ' · moved from its place' : ''}` }), h('p', { class: 'god-card-text', text: st.text }));
    const acts = h('div', { class: 'god-actions' });
    for (const id of ['statue_turn', 'statue_move']) {
      const r = this.god.signs.check(id, st);
      const b = button(`${id === 'statue_turn' ? 'Turn it to someone' : 'Move it a stride'} · ${SIGNS[id].cost}`, { cls: 'god-btn god-statue-act', disabled: !r.ok, title: r.ok ? SIGNS[id].blurb : why(r), onClick: () => {
        const m = this.god.signs.make(id, st);
        if (!m.ok) this.game.ui?.toast?.(why(m), 'warn');
        this.renderCard();
      } });
      b.dataset.sign = id;
      acts.append(b);
    }
    el.append(acts);
    this.statueStep5?.(el, st);
    const r = this.god.signs.check('statue_turn', st);
    if (!r.ok && r.reason === 'reach') el.append(h('p', { class: 'god-card-note', text: `Out of your reach. Rise to level ${this.reachLevel(st)} to move it.` }));
  },

  reachLevel(pt) {
    const s = this.god.shrine;
    const d = s ? Math.hypot(pt.x - s.x, pt.y - s.y) : 0;
    for (const L of LEVELS) if (reachPx(L.n) >= d) return L.n;
    return LEVELS.length;
  },

  wellCard(el, close) {
    const runs = this.god.signs.wellRuns;
    el.append(close, h('h2', { class: 'god-card-title', text: 'The dead well' }), h('p', { class: 'god-card-sub', text: 'By the old stones' }), h('p', { class: 'god-card-text', text: runs ? 'Clear water stands in the old well-ring again, for the first time in a thousand years.' : 'A ring of old stones beside the shrine, choked with moss, dry for a thousand years. Once the people who sang here drew water from it.' }));
    if (!runs) {
      const r = this.god.signs.check('well', this.god.well);
      el.append(h('div', { class: 'god-actions' }, button(`Make it run · ${SIGNS.well.cost}`, { cls: 'god-btn god-well-act', disabled: !r.ok, title: r.ok ? SIGNS.well.blurb : why(r), onClick: () => {
        const m = this.god.signs.make('well', this.god.well);
        if (!m.ok) this.game.ui?.toast?.(why(m), 'warn');
        this.renderCard();
      } })));
    }
  },

  // The shrine card's acts: candles, wind, light; and what lies on the altar.
  shrineActs(el) {
    const acts = h('div', { class: 'god-actions god-shrine-acts' });
    for (const id of ['candles', 'wind', 'shrine_light']) {
      const r = this.god.signs.check(id);
      const label = id === 'candles' ? (this.god.signs.candlesLit ? 'Snuff the candles' : 'Light the candles') : SIGNS[id].name;
      const b = button(`${label} · ${SIGNS[id].cost}`, { cls: 'god-btn god-shrine-act', disabled: !r.ok, title: r.ok ? SIGNS[id].blurb : why(r), onClick: () => {
        const m = this.god.signs.make(id);
        if (!m.ok) this.game.ui?.toast?.(why(m), 'warn');
        this.renderCard();
      } });
      b.dataset.sign = id;
      acts.append(b);
    }
    el.append(h('div', { class: 'god-label', text: 'At the stones' }), acts);
  },

  // ---------------------------------------------------------------- a person's card (step 3)

  // What they left on the stones for you, and what they ask of you (the first part of the card).
  personOffer(el, e) {
    if (!this.god.faith.can(e) && !isPerson(e)) return;
    const off = this.god.offerings;
    const o = off.waitingOf(e.id);
    if (o) {
      const box = h('div', { class: 'god-offer god-offer-card' }, h('div', { class: 'god-label', text: 'Left on the stones for you' }), h('p', { class: 'god-card-text', text: `${o.what}${OFFERINGS[o.kind]?.hurts && o.kind !== 'bread' ? ' (it will cost their house)' : ''}${o.ask ? `, asking: “${o.ask.text}”` : ''}` }));
      box.append(h('div', { class: 'god-actions' }, button('Accept', { cls: 'god-btn god-accept', onClick: () => off.accept(o.n) }), button('Refuse', { cls: 'god-btn btn-ghost god-refuse', onClick: () => off.refuse(o.n) })));
      el.append(box);
    }
    for (const a of off.open().filter((x) => x.id === e.id)) el.append(h('div', { class: 'god-ask-card' }, h('div', { class: 'god-label', text: 'They asked you' }), h('p', { class: 'god-card-text', text: `“${a.text}”` }), h('small', { class: 'god-ask-hint', text: `Answer: ${answerHint(a, this.game)}` })));
  },

  personStep3(el, e) {
    if (!this.god.faith.can(e) && !isPerson(e)) return;
    const off = this.god.offerings;
    const cost = off.costOf(e.id);
    if (cost) el.append(h('p', { class: 'god-card-note god-cost', text: cost.text }));
    // Signs laid on them, from here.
    if (e.dead) return;
    const row = h('div', { class: 'god-shares god-person-signs' });
    for (const id of ['mend', 'crows', 'door_mark']) {
      const s = SIGNS[id];
      if (this.god.levels.level < s.level) continue;
      const r = this.god.signs.check(id, e);
      const b = button(`${s.name} · ${s.cost}`, { cls: 'god-share god-person-sign', disabled: !r.ok, title: r.ok ? s.blurb : why(r), onClick: () => {
        const m = this.god.signs.make(id, e);
        if (!m.ok) this.game.ui?.toast?.(why(m), 'warn');
        this.renderCard();
      } });
      b.dataset.sign = id;
      row.append(b);
    }
    if (row.childNodes.length) el.append(h('div', { class: 'god-label', text: 'A sign for them' }), row);
  },

  // ---------------------------------------------------------------- a miracle of your own

  openMiracle() {
    if (this.card?.kind === 'miracle') return this.closeCard();
    this.cancelTarget();
    this.choose = null;
    this.mir = this.mir || { name: '', shape: 'bolt', essences: ['light'], twists: [], color: MIRACLE_COLORS[0], glyph: MIRACLE_GLYPHS[0] };
    this.card = { kind: 'miracle' };
    this.renderCard();
  },

  miracleCard(el, close) {
    const mi = this.god.miracles;
    const lv = this.god.levels;
    el.append(close, h('h2', { class: 'god-card-title', text: 'A power of your own' }));
    const can = mi.check();
    if (!can.ok && can.reason === 'level') {
      el.append(h('p', { class: 'god-card-sub', text: `Opens at level ${MIRACLE_LEVEL} (you are level ${lv.level})` }), h('p', { class: 'god-card-text', text: `From level ${MIRACLE_LEVEL} you can make a power that is in no book: a shape of the Weave, one or two essences, up to two twists (the Weave names it, as the Spellbook names a weave), a colour and a glyph of your own. It costs ${MIRACLE_COST} might and must rest ${3} days before the next.` }));
      this.miracleOwn(el);
      return;
    }
    const m = this.mir;
    el.append(h('p', { class: 'god-card-sub', text: `${MIRACLE_COST} might · ${Math.floor(lv.might)} now` }));
    const pick = (label, items, isOn, onPick, cls = '', show = (x) => x) => {
      const row = h('div', { class: `god-shares god-mir-row ${cls}` });
      for (const it of items) {
        const b = button(show(it), { cls: `god-share god-mir-opt${isOn(it) ? ' on' : ''}`, onClick: () => {
          onPick(it);
          this.renderCard();
        } });
        b.dataset.v = it;
        if (cls === 'god-mir-colors') {
          b.style.background = it;
          b.title = it;
          b.textContent = isOn(it) ? '✓' : '';
        }
        row.append(b);
      }
      el.append(h('div', { class: 'god-label', text: label }), row);
    };
    // Fix round 1 (item 11): the Weave names it, as the Spellbook names a weave.
    const nm = this.god.miracles.nameFor(m);
    el.append(h('div', { class: 'god-label', text: 'Its name (the Weave names it)' }), h('p', { class: 'god-card-text god-mir-name', text: nm || 'You have one by that name already.' }));
    pick('Shape', MIRACLE_SHAPES, (x) => m.shape === x, (x) => (m.shape = x), '', (x) => SHAPE_WORDS[x] || x);
    pick('Essences (one or two)', miracleEssences(), (x) => m.essences.includes(x), (x) => {
      if (m.essences.includes(x)) m.essences = m.essences.filter((y) => y !== x);
      else m.essences = [...m.essences, x].slice(-2);
    });
    pick('Twists (up to two)', MIRACLE_TWISTS, (x) => m.twists.includes(x), (x) => {
      if (m.twists.includes(x)) m.twists = m.twists.filter((y) => y !== x);
      else m.twists = [...m.twists, x].slice(-2);
    });
    pick('Colour', MIRACLE_COLORS, (x) => m.color === x, (x) => (m.color = x), 'god-mir-colors');
    pick('Glyph', MIRACLE_GLYPHS, (x) => m.glyph === x, (x) => (m.glyph = x), 'god-mir-glyphs');
    const preview = h('p', { class: 'god-card-text god-mir-preview', text: this.miraclePreview() });
    preview.style.color = m.color;
    const make = button('Make it', { cls: 'god-btn god-confirm god-mir-make', onClick: () => {
      const r = mi.compose(m);
      if (!r.ok) {
        this.game.ui?.toast?.(why(r), 'warn');
        return;
      }
      this.mir = null;
      this.closeCard();
    } });
    this.updateMakeBtn(make);
    el.append(h('div', { class: 'god-mir-foot' }, preview, h('div', { class: 'god-actions' }, make, button('Cancel', { cls: 'god-btn btn-ghost', onClick: () => this.closeCard() }))));
    this.miracleOwn(el);
  },

  updateMakeBtn(make) {
    const can = this.god.miracles.check();
    const v = this.god.miracles.validate(this.mir || {});
    const r = !can.ok ? can : v;
    make.disabled = !r.ok;
    make.title = r.ok ? `Make it (${MIRACLE_COST} might)` : why(r);
    setText(make.querySelector('.btn-label') || make, r.ok ? `Make it · ${MIRACLE_COST}` : why(r));
  },

  miraclePreview() {
    const m = this.mir;
    if (!m) return '';
    return `${m.glyph} ${this.god.miracles.nameFor(m) || 'Nameless'}: a ${SHAPE_WORDS[m.shape] || m.shape} of ${m.essences.join(' and ') || '…'}${m.twists.length ? `, ${m.twists.join(' and ')}` : ''}.`;
  },

  miracleOwn(el) {
    const list = this.god.miracles.list;
    if (!list.length) return;
    el.append(h('div', { class: 'god-label', text: 'Your own' }));
    for (const m of list) {
      const row = h('div', { class: 'god-mir-own' });
      const dot = h('i', { class: 'god-dot' });
      dot.style.background = m.color;
      row.append(dot, h('span', { text: `${m.glyph} ${m.name}` }), h('small', { text: ` ${m.shape} of ${m.essences.join(', ')}` }));
      el.append(row);
    }
    const days = this.god.miracles.daysLeft();
    if (days > 0) el.append(h('p', { class: 'god-card-note', text: `The next can be made in ${days} day${days === 1 ? '' : 's'}.` }));
  },

  // The reach ring while choosing where a sign falls (drawn over the world by the HUD).
  reachInfo() {
    if (!this.targeting || String(this.targeting).startsWith('servant:')) return null;
    return { r: reachPx(this.god.levels.level), level: levelInfo(this.god.levels.level) };
  },
};
