// The god's screen, fix round 4 (DESIGN §57): the seekers (a line on their card, "Trying to find out
// what the stones are", and the "Looking into you" list under your people) and the god's servant
// (servant.js: Make them my servant, Release, the order buttons, the chat box that reaches them
// anywhere, each order's progress). Text goes in through textContent only; nothing uses alert or
// confirm; every panel closes. Mixed into GodView (view.js).

import { h, button, clear } from '../ui/dom.js';
import { shortName } from './names.js';

export const Fix4View = {
  mountFix4() {
    this.seekList = h('div', { class: 'god-seek-list' });
    this.seekBox = h('div', { class: 'god-seekers', hidden: true }, h('div', { class: 'god-label', text: 'Looking into you' }), this.seekList);
    this.people.append(this.seekBox);
    this.refreshFix4(true);
  },

  fix4Key() {
    const S = this.god.seekers;
    const V = this.god.servant;
    return `${(S?.list?.() || []).map((id) => `${id}${S.of(id)?.verdict || ''}`).join(',')}|${V?.id || ''}${V?.order?.kind || ''}${V?.order?.phase || ''}`;
  },

  refreshFix4(force = false) {
    if (!this.seekBox) return;
    const key = this.fix4Key();
    if (!force && key === this._f4Key) return;
    this._f4Key = key;
    const S = this.god.seekers;
    const ids = S?.list?.() || [];
    this.seekBox.hidden = !ids.length;
    clear(this.seekList);
    for (const id of ids) {
      const e = this.game.entities.get(id);
      if (!e) continue;
      const r = S.of(id);
      const tag = r.verdict === 'good' ? 'won over' : r.verdict === 'bad' ? 'decided against you' : r.verdict === 'wary' ? 'wary' : 'looking';
      const b = button('', { cls: `god-prayer god-seek-row seek-${r.verdict || 'looking'}`, title: 'Open their card', onClick: () => this.openPerson(e) });
      b.dataset.id = id;
      b.append(h('b', { text: shortName(e) }), h('small', { text: ` · ${tag}` }));
      this.seekList.append(b);
    }
  },

  // On a person's card: what a seeker is doing (fix round 4, item 2).
  personSeeker(el, e) {
    const w = this.god.seekers?.words?.(e.id);
    if (!w || e.dead) return;
    el.append(h('div', { class: `god-seeker-card seek-${w.verdict || 'looking'}` }, h('div', { class: 'god-label', text: w.head }), h('p', { class: 'god-card-note', text: w.why }), h('p', { class: 'god-card-note god-seeker-now', text: w.now })));
  },
};
