// The god's screen, step 6 (DESIGN §48): what a full vessel means (the card's vessel bar, a
// line in the HUD), "Take this body" on a full vessel's card, the pouring scene, the ending at
// dawn with "Live as them", the cast-out scene, and sending followers against a person who
// turned. Mixed into GodView (view.js). Every panel has its ✕; nothing uses alert or confirm;
// text goes in through textContent only. The person's faith number is never shown here.

import { h, button, clear } from '../ui/dom.js';
import { shortName } from './names.js';
import { FULL_VESSEL, POUR_SECONDS, causeWords } from './possession.js';
import { pronoun } from '../ai/village_life/errands_data.js';

const WHY_NOT_TAKE = Object.freeze({
  vessel: 'Their vessel is not full: all eight great ones first.',
  child: 'A child. Never.',
  busy: 'They are out on a hunt.',
  hurt: 'They are down.',
  danger: 'Not while your stones are under attack.',
  turned: 'They threw you out. They will never hold you now.',
  taken: 'You already live in a body.',
  pouring: 'You are already pouring yourself out.',
  dead: 'Gone.',
  ended: 'You are gone.',
});
const WHY_NOT_SEND = Object.freeze({
  not_follower: 'Only a follower would go',
  busy: 'Out on a hunt',
  chasing: 'Already going after them',
  hurt: 'Down',
  recent: 'Would not go before',
  child: 'A child is never sent',
});

function heldWords(n) {
  const k = Math.max(0, Math.min(8, Number(n) || 0));
  if (k >= 8) return 'a body that has held all eight great ones';
  if (!k) return 'a body that has held no great one: a vessel barely begun';
  return `a body that has held ${k === 1 ? 'one great one' : `${k} great ones`} of eight`;
}

export const Step6View = {
  mountStep6() {
    this.vesselLine = h('div', { class: 'god-power-text god-vessel-line', hidden: true });
    this.power?.append(this.vesselLine);
    this.pourEl = null;
    this.takenEl = null;
    this.castEl = null;
    this.game.bus.on('god_possess', (p) => {
      if (p?.phase === 'pour') this.showPour(p.id);
      else if (p?.phase === 'taken') this.showTaken();
      else if (p?.phase === 'ending' && this.takenEl) this.showTaken(true);
      else if (p?.phase === 'cast_out') this.showCastOut(p.id, p.causes || []);
      else if (p?.phase === 'live') this.hideForLiving();
    });
    for (const ev of ['god_chase', 'god_betrayal']) this.game.bus.on(ev, () => {
      if (this.card?.kind === 'person' && !this.choose && !this.typingInCard()) this.renderCard();
    });
    const P = this.god.possession;
    if (P.taken && !P.taken.worn) this.showTaken();
    if (P.living) this.hideForLiving();
    this.refreshStep6(true);
  },

  // The HUD: who among your people could hold you now.
  refreshStep6(force = false) {
    if (!this.vesselLine) return;
    const H = this.god.hunts;
    const P = this.god.possession;
    const full = P.taken || P.attempting ? [] : [...this.god.gifts.keys(), ...this.god.faith.followers()].filter((id, i, a) => a.indexOf(id) === i).map((id) => this.game.entities.get(id)).filter((e) => e && !e.dead && H.vesselOf(e.id).vessel >= FULL_VESSEL && !P.turned(e));
    const key = full.map((e) => e.id).join(',');
    if (!force && key === this._s6Key) return;
    this._s6Key = key;
    this.vesselLine.hidden = !full.length;
    this.vesselLine.textContent = full.length ? `Full vessel: ${full.map(shortName).join(', ')} (could hold you)` : '';
  },

  // A person's card: what a full vessel means, "Take this body", and sending against a person.
  personStep6(el, e) {
    const G = this.god;
    const P = G.possession;
    const v = G.hunts.vesselOf(e.id);
    if (!e.dead && G.faith.can(e) && (v.kills || G.giftOf(e))) {
      if (P.canTake(e).reason !== 'turned' && (G.faith.peek(e.id)?.stance === 'follower' || v.vessel >= FULL_VESSEL)) {
        const can = P.canTake(e);
        const R = P.riskOf(e);
        const chance = Math.round(R.risk * 100);
        if (v.vessel >= FULL_VESSEL) el.append(h('p', { class: 'god-card-note god-full-vessel', text: 'A full vessel: their body could hold all of you. You can enter only if they believe in you wholly and nothing they carry wards them. If not, you will be thrown out, and they will know what you are.' }));
        // Fix round 1 (item 18): any follower, with the risk shown.
        el.append(h('p', { class: `god-card-note god-take-risk${chance ? ' risky' : ''}`, text: `${chance ? `Risk of failing: ${chance}% (their vessel is ${v.vessel}%): you may be thrown out, or their body may break under you and they die.` : 'Their vessel is full: no risk from the body.'}${R.causes.length ? ` And something in them resists: ${R.causes.map((c) => causeWords(c, e.id)).join('; ')}.` : ''}` }));
        const b = button('Take this body', { cls: 'god-btn god-give god-take-body', disabled: !can.ok, title: can.ok ? `Pour yourself into ${shortName(e)} and live as them` : WHY_NOT_TAKE[can.reason] || 'Not now', onClick: () => {
          const r = P.attempt(e);
          if (!r.ok) this.game.ui?.toast?.(WHY_NOT_TAKE[r.reason] || 'Not now.', 'warn');
        } });
        el.append(h('div', { class: 'god-actions' }, b));
      } else if (v.kills && v.vessel < FULL_VESSEL) el.append(h('p', { class: 'god-card-note god-vessel-note', text: `At ${FULL_VESSEL}% they could hold you safely. ${8 - v.kills} great one${8 - v.kills === 1 ? '' : 's'} more.` }));
    }
    if (e.dead) return;
    const B = G.betrayal;
    // The one who turned: send your people after them.
    if (B.quarry().includes(e.id)) {
      const row = h('div', { class: 'god-shares god-chase-row' });
      let n = 0;
      for (const o of G.people()) {
        if (o === e || !G.faith.can(o) || G.faith.peek(o.id)?.stance !== 'follower') continue;
        const r = B.canSendAgainst(o, e.id);
        if (!r.ok && !['busy', 'chasing', 'hurt', 'recent'].includes(r.reason)) continue;
        n++;
        const btn = button(shortName(o), { cls: 'god-share god-chase', disabled: !r.ok, title: r.ok ? `Send ${shortName(o)} after ${shortName(e)}. They choose whether to go.` : WHY_NOT_SEND[r.reason] || r.reason, onClick: () => {
          const s = B.sendAgainst(o, e.id);
          if (!s.ok) this.game.ui?.toast?.(WHY_NOT_SEND[s.reason] || 'They cannot go.', 'warn');
          this.renderCard();
        } });
        btn.dataset.who = o.id;
        row.append(btn);
      }
      const going = B.chases.filter((c) => c.target === e.id && c.phase === 'going').map((c) => shortName(this.game.entities.get(c.id) || { id: c.id }));
      el.append(h('div', { class: 'god-label', text: `Send your people against ${shortName(e)}` }), n ? row : h('p', { class: 'god-card-note', text: 'Nobody follows you who could go.' }));
      if (going.length) el.append(h('p', { class: 'god-card-note', text: `Going after ${shortName(e)}: ${going.join(', ')}.` }));
      return;
    }
    // A follower's card: the ones who turned, as a target to send them against.
    if (G.faith.peek(e.id)?.stance === 'follower') {
      for (const id of B.quarry()) {
        const t = this.game.entities.get(id);
        if (!t || t === e) continue;
        const r = B.canSendAgainst(e, id);
        el.append(h('div', { class: 'god-label', text: 'Send against…' }), h('div', { class: 'god-shares' }, button(`${shortName(t)} · turned on you`, { cls: 'god-share god-send god-send-person', disabled: !r.ok, title: r.ok ? `Send ${shortName(e)} after ${shortName(t)}` : WHY_NOT_SEND[r.reason] || r.reason, onClick: () => {
          const s = B.sendAgainst(e, id);
          if (!s.ok) this.game.ui?.toast?.(WHY_NOT_SEND[s.reason] || 'They cannot go.', 'warn');
          this.renderCard();
        } })));
      }
    }
  },

  // ---------------------------------------------------------------- the scenes

  veil(on) {
    if (on && !this.veilEl) {
      this.veilEl = h('div', { class: 'god-scene-veil', 'aria-hidden': 'true' });
      this.el.append(this.veilEl);
    } else if (!on && this.veilEl) {
      this.veilEl.remove();
      this.veilEl = null;
    }
  },

  scene(cls, title, lines, acts, onClose) {
    const close = button('', { cls: 'god-close', title: 'Close (Esc)', aria: 'Close', onClick: onClose });
    close.append(h('span', { text: '✕' }));
    const el = h('div', { class: `god-ending god-scene ${cls}`, role: 'dialog', 'aria-label': title }, close, h('h2', { class: 'god-ending-title', text: title }));
    for (const l of lines) el.append(h('p', { class: 'god-card-text', text: l }));
    if (acts) el.append(acts);
    this.el.append(el);
    return el;
  },

  // The pouring: a few seconds, the person's last thought, then the game's verdict.
  showPour(id) {
    const e = this.game.entities.get(id);
    this.closeCard?.();
    this.pourEl?.remove();
    const bar = h('div', { class: 'god-pour-fill' });
    const thought = h('blockquote', { class: 'god-thought god-pour-thought' }, h('span', { text: '…' }));
    this.pourEl = h('div', { class: 'god-ending god-scene god-pour', role: 'dialog', 'aria-label': 'Pouring' }, h('h2', { class: 'god-ending-title', text: `You pour yourself into ${e ? shortName(e) : 'them'}` }), h('p', { class: 'god-card-text', text: `Everything you are, out of the stones and down through the dark wood, into ${heldWords(e ? this.god.hunts.vesselOf(e.id).kills : 0)}.` }), thought, h('div', { class: 'god-faith-track god-pour-track' }, bar));
    this.veil(true);
    this.el.append(this.pourEl);
    if (e) this.god.cam.setFollow(e);
    const t0 = performance.now();
    const tick = () => {
      if (!this.pourEl) return;
      const k = Math.min(1, (performance.now() - t0) / (POUR_SECONDS * 1000));
      bar.style.width = `${Math.round(k * 100)}%`;
      const th = this.god.thoughts.get(id);
      if (th?.kind === 'taken') thought.firstChild.textContent = th.pending ? '…' : `“${th.thought}”`;
      if (k >= 1) {
        this.pourEl.remove();
        this.pourEl = null;
        this.veil(false);
        this.god.possession.resolve();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },

  // The ending at dawn; then "Live as them".
  showTaken(again = false) {
    const T = this.god.possession.taken;
    if (!T) return;
    if (this.takenEl && !again) return;
    this.takenEl?.remove();
    this.closeCard?.();
    this.veil(true);
    const live = () => {
      this.takenEl?.remove();
      this.takenEl = null;
      this.veil(false);
      this.god.possession.live();
    };
    const lines = [...(T.ending || [])];
    if (T.closing?.length) lines.push(...T.closing);
    const acts = h('div', { class: 'god-actions' }, button(`Live as ${shortName({ name: T.name, id: T.id })}`, { cls: 'god-btn god-give god-live', title: 'Wake in their body and live their life', onClick: live }));
    if (T.closing?.length) acts.append(h('small', { class: 'god-faith-num', text: 'the last lines by Claude' }));
    this.takenEl = this.scene('god-taken', 'Dawn', lines, acts, live);
  },

  showCastOut(id, causes) {
    const e = this.game.entities.get(id);
    const name = e ? shortName(e) : 'They';
    this.castEl?.remove();
    const close = () => {
      this.castEl?.remove();
      this.castEl = null;
    };
    const why = causes.map((c) => causeWords(c, id)).filter(Boolean);
    const turned = !!this.god.betrayal.plotOf(id)?.castOut;
    const he = pronoun(id, 'he');
    const s3 = he === 'they' ? '' : 's';
    const acts = h('div', { class: 'god-actions' }, button('Look', { cls: 'god-btn', onClick: () => {
      if (e) this.god.cam.setFollow(e);
      close();
      if (e) this.openPerson(e);
    } }), button('Back to the stones', { cls: 'god-btn btn-ghost', onClick: close }));
    this.castEl = this.scene('god-cast', 'Thrown out', [`${name} would not hold you. Something in ${name} closed like a fist${why.length ? `: ${why.join('; ')}` : ''}, and you were flung back up through the dark wood into the stones.`, `You tore every scrap of your power back out of ${name} as you went. ${name} know${s3} what you are now.`, turned ? 'Call your people, send them after the one who turned (their card), and use the signs within your reach.' : `${name} want${s3} nothing more to do with you, and will not come for you. ${pronoun(id, 'He')} will never hold you now.`], acts, close);
  },

  hideForLiving() {
    this.closeCard?.();
    this.veil(false);
    for (const k of ['pourEl', 'takenEl', 'castEl']) {
      this[k]?.remove();
      this[k] = null;
    }
    if (this.el) this.el.hidden = true;
    this.game.uiRoot?.classList?.remove('god-mode');
    this.game.root?.classList?.remove?.('god-mode');
    this.game.ui?.onLiving?.();
  },

  sceneOpen() {
    return !!(this.pourEl || this.takenEl || this.castEl);
  },
};
