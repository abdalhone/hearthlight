// The god's screen, fix round 2 (DESIGN §55): "Call to the stones" on the card of anyone who carries
// one of the god's gifts, and the call's answer ("Called to the stones: coming / refused, and why").
// The odds a person feels against each great one are on the "Send against…" buttons (view4.js).
// Text goes in through textContent only; nothing uses alert or confirm. Mixed into GodView (view.js).

import { h, button } from '../ui/dom.js';
import { shortName } from './names.js';
import { WHY_WORDS } from './calls.js';

const CALL_WHY_NOT = {
  child: 'A child. Never.',
  no_gift: 'Only those who carry your power feel your call. In a dream, anyone may.',
  dead: 'They are dead.',
  hurt: 'They are down.',
  hunt: 'They are out after a great one.',
  coming: 'They are already on their way to the stones.',
  waiting: 'They are waiting at the stones.',
  here: 'They are at the stones now.',
  recent: 'They said no a moment ago. Give it a while.',
  shrine: 'You have no stones to call them to.',
  ended: 'You are gone.',
  not_person: 'Not them.',
};

export function callLine(r, name) {
  if (!r) return null;
  if (r.answer === 'dream') return 'Called to the stones: asleep, they hear it as a dream.';
  if (r.answer === 'coming') return `Called to the stones${r.how === 'dream' ? ' (a dream)' : ''}: coming.`;
  if (r.answer === 'waiting') return 'Called to the stones: here, waiting for your words.';
  if (r.answer === 'refused') return `Called to the stones${r.how === 'dream' ? ' (a dream)' : ''}: refused (${WHY_WORDS[r.why] || 'their own reasons'}).`;
  if (r.answer === 'missed') return `Called to the stones: ${name} never got there.`;
  return null;
}

export const Fix2View = {
  personFix2(el, e) {
    const G = this.god;
    if (!G.calls || !G.faith.can(e) || e.dead) return;
    const r = G.calls.of(e.id);
    const line = callLine(r, shortName(e));
    if (line && (r.answer !== 'refused' || G.calls.now - r.at < G.calls.hours(6))) el.append(h('p', { class: `god-card-note god-call-line god-call-${r.answer}`, text: line }));
    if (!G.giftOf(e)) return;
    // Fix round 2, item 6: with the stones down, ask a follower to raise them.
    if (G.shrineless && G.faith.peek(e.id)?.stance === 'follower') {
      const P = G.building?.active?.().find((x) => x.kind === 'shrine');
      const on = P && (P.by === e.id || P.builders.includes(e.id));
      el.append(h('div', { class: 'god-actions god-shrine-row' }, button(on ? 'Raising your stones' : 'Raise my stones', { cls: 'god-btn god-raise-stones', disabled: !!on, title: on ? 'They are at it' : `Ask ${shortName(e)} to raise your stones again (they ask others to help)`, onClick: () => {
        const r = G.building.askShrine(e, 'card');
        this.game.ui?.toast?.(r.ok ? `${shortName(e)} will raise your stones.` : r.reason === 'afraid' ? `${shortName(e)} is too afraid.` : 'They cannot now.', r.ok ? 'good' : 'warn');
        this.renderCard();
      } })));
    }
    const can = G.calls.canCall(e, 'card');
    if (!can.ok && (can.reason === 'here' || can.reason === 'waiting')) return;
    el.append(h('div', { class: 'god-actions god-call-row' }, button('Call to the stones', { cls: 'god-btn god-call', disabled: !can.ok, title: can.ok ? `Order ${shortName(e)} to come to the stones. The power in them feels the pull; they choose whether to come.` : CALL_WHY_NOT[can.reason] || can.reason, onClick: () => {
      const res = G.calls.call(e, 'card');
      if (!res.ok) this.game.ui?.toast?.(CALL_WHY_NOT[res.reason] || 'They cannot hear you now.', 'warn');
      this.renderCard();
    } })));
  },
};
