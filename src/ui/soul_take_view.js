// The boss soul on screen (round 17, src/bosses/soul_take.js): the prompt while a great one's
// soul shows ("Hold X: take its soul", with the odds in words), the pull's bar while you hold,
// and the slot of the power you took (Z, or a click), its cooldown filling. Keys: X held pulls,
// Z uses the power. Neither key does anything else in the game, and neither works while a panel
// is open or you are typing.

import { h } from './dom.js';
import { POWER_BY_ID } from '../bosses/soul_powers.js';
import { bossSoulStrength, pullNet } from '../bosses/soul_take.js';

function typing(e) {
  const t = e?.target;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export class SoulTakeView {
  constructor(game, st) {
    this.game = game;
    this.st = st;
    const root = game.ui?.root;
    this.prompt = h('div', { class: 'soul-prompt', hidden: true, role: 'status' }, h('span', { class: 'soul-key', text: 'X' }), h('span', { class: 'soul-words', text: 'Hold X: take its soul' }), h('i', { class: 'soul-bar' }, h('b')));
    this.slot = h('button', { type: 'button', class: 'soul-slot', hidden: true, title: 'Your boss power (Z)' }, h('span', { class: 'soul-key', text: 'Z' }), h('span', { class: 'soul-slot-name' }), h('i', { class: 'soul-cd' }));
    this.slot.addEventListener('click', () => this.use());
    root?.append(this.prompt, this.slot);
    this.onDown = (e) => {
      if (e.code !== 'KeyX' && e.code !== 'KeyZ') return;
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (game.ui?.isModalOpen?.() || game.state !== 'playing') return;
      if (e.code === 'KeyX') {
        st.hold(true);
        e.preventDefault();
      } else if (!e.repeat) {
        this.use();
        e.preventDefault();
      }
    };
    this.onUp = (e) => {
      if (e.code === 'KeyX') st.hold(false);
    };
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    window.addEventListener('blur', () => st.hold(false));
    this.timer = setInterval(() => this.sync(), 100);
  }

  use() {
    const g = this.game;
    let aim = null;
    try {
      const w = g.input?.mouseAiming?.(30) ? g.input.mouseWorld() : null;
      if (w && Number.isFinite(w.x)) aim = w;
    } catch {
      aim = null;
    }
    return this.st.usePower(aim);
  }

  sync() {
    const st = this.st;
    const c = st.channel;
    const b = c?.boss || st.candidate;
    const show = !!b && this.game.state === 'playing';
    if (this.prompt.hidden === show) this.prompt.hidden = !show;
    if (show) {
      const words = c ? (c.flare > 0 ? 'It fights you: hold on' : `Taking the soul of ${b.info?.name || 'it'}…`) : `Hold X: take the soul of ${b.info?.name || 'it'}${this.odds(b)}`;
      const w = this.prompt.querySelector('.soul-words');
      if (w.textContent !== words) w.textContent = words;
      this.prompt.querySelector('.soul-bar b').style.width = `${Math.round((c?.k || 0) * 100)}%`;
      this.prompt.classList.toggle('pulling', !!c);
      this.prompt.classList.toggle('flare', !!c && c.flare > 0);
    }
    const p = POWER_BY_ID[st.active];
    const has = !!p;
    if (this.slot.hidden === has) this.slot.hidden = !has;
    if (has) {
      const nm = this.slot.querySelector('.soul-slot-name');
      if (nm.textContent !== p.name) nm.textContent = p.name;
      this.slot.style.setProperty('--soul', p.color);
      const left = st.cooldownLeft();
      this.slot.querySelector('.soul-cd').style.height = `${Math.round((left / p.cd) * 100)}%`;
      this.slot.classList.toggle('ready', left <= 0);
      this.slot.title = `${p.name} (Z): ${p.text}`;
    }
  }

  // The contest in words, before you start (the same ratio soul_take.js pulls against).
  odds(b) {
    const r = bossSoulStrength(b) / Math.max(1, this.st.playerPower());
    // From the pull's own rule (tester #3): no headway at all is "too strong".
    if (pullNet(r) <= 0.02) return ' (too strong for you yet)';
    if (r >= 1.5) return ' (it will fight hard)';
    if (r >= 0.75) return ' (it will struggle)';
    return '';
  }
}
