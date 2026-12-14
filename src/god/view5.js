// The god's screen, step 5 (DESIGN §47): the warnings found (a notice, then a list in the HUD;
// a found warning can be clicked in the world), the danger at the stones (a betrayer come to
// break them; a crowd with torches) with Look and Call your people, a person's backstory and
// what they know, the ward a betrayer carries (a tell; the plan itself is never shown), the
// broken stones and how to win back a place, and the ending when a betrayer wins. Mixed into
// GodView (view.js). Every panel has its ✕ (the ending's closes to look at the world); nothing
// uses alert or confirm; text goes in through textContent only.

import { h, button, clear } from '../ui/dom.js';
import { WARNINGS } from './warnings.js';
import { backstoryOf, LEAN_WORDS } from './backstories.js';
import { STATUE_COST } from './uprising.js';
import { shortName } from './names.js';

const lower = (s) => String(s).charAt(0).toLowerCase() + String(s).slice(1);

export const Step5View = {
  mountStep5() {
    this.dangerBox = h('div', { class: 'god-danger-box', hidden: true, role: 'status' });
    this.warnList = h('div', { class: 'god-warn-list' });
    this.warnBox = h('div', { class: 'god-warns', hidden: true }, h('div', { class: 'god-label', text: 'Warnings found' }), this.warnList);
    this.people.insertBefore(this.dangerBox, this.people.firstChild);
    this.people.append(this.warnBox);
    this.nowhere = h('div', { class: 'god-power-text god-nowhere', hidden: true });
    this.power?.append(this.nowhere);
    const again = () => {
      this.refreshStep5(true);
      // Only the cards this news changes are drawn again (a statue's or a person's buttons must
      // not be pulled from under the mouse by every telling in the village).
      const k = this.card?.kind;
      if ((k === 'warning' || k === 'shrine') && !this.choose && !this.typingInCard()) this.renderCard();
    };
    for (const ev of ['god_warning', 'god_warning_told', 'god_betrayal', 'god_burning', 'god_shrine_fell', 'god_seat', 'god_called']) this.game.bus.on(ev, again);
    this.game.bus.on('god_fallen', () => this.showEnding());
    this.refreshStep5(true);
    if (this.god.ended) this.showEnding();
  },

  step5Key() {
    const W = this.god.warnings;
    const B = this.god.betrayal.fight();
    const U = this.god.uprising.active();
    const R = this.god.uprising.raise;
    const C = this.turnedPlot();
    const ch = this.god.betrayal.chases.filter((c) => c.phase === 'going').length;
    return `${C ? `${C.id}${C.stage}${C.fight ? Math.round(C.fight.hp) : ''}${ch}` : ''}|${Object.keys(W.found).join(',')}|${Object.keys(W.found).map((w) => Object.values(W.people).filter((m) => m[w]).length).join('.')}|${B ? `${B.id}${Math.round(B.fight.hold)}${Math.round(B.fight.hp)}${B.fight.defenders.length}` : ''}|${U ? `${U.phase}${Math.round(U.stones)}${U.crowd.length - U.left.length}` : ''}|${this.god.shrineless}${this.god.seat?.kind || ''}|${R ? Math.floor(R.progress) : ''}`;
  },

  refreshStep5(force = false) {
    if (!this.warnBox) return;
    const key = this.step5Key();
    if (!force && key === this._s5Key) return;
    this._s5Key = key;
    const G = this.god;
    const W = G.warnings;
    // The warnings found, newest first: who found what, and how many know of it now.
    const found = Object.entries(W.found).sort((a, b) => b[1].day - a[1].day);
    this.warnBox.hidden = !found.length;
    clear(this.warnList);
    for (const [id, r] of found) {
      const by = this.game.entities.get(r.by);
      const knowers = Object.values(W.people).filter((m) => m[id]).length;
      const row = button('', { cls: 'god-prayer god-warn-row', title: 'Look at it', onClick: () => this.openWarning(id) });
      row.dataset.warn = id;
      row.append(h('b', { text: WARNINGS[id].name }), h('small', { text: ` · ${by ? shortName(by) : r.by}, day ${r.day} · ${knowers} know${knowers === 1 ? 's' : ''}` }));
      this.warnList.append(row);
    }
    // The danger at the stones: a betrayer, a crowd; step 6: one who turned, on their way.
    const P = G.betrayal.fight();
    const U = G.uprising.active();
    const C = !P ? this.turnedPlot() : null;
    if (C) {
      const e = this.game.entities.get(C.id);
      const nm = e ? shortName(e) : C.id;
      const going = G.betrayal.chases.filter((c) => c.target === C.id && c.phase === 'going').map((c) => shortName(this.game.entities.get(c.id) || { id: c.id }));
      const F = C.fight;
      this.setDanger(C.stage === 'rousing' ? `${nm} is telling the village what you are` : `${nm} is coming for your stones`, `${F ? `${nm} ${Math.round((100 * F.hp) / F.hpMax)}% · ` : ''}${going.length ? `${going.join(', ')} going after ${nm}` : `send your people after ${nm} (their card)`}`, e);
    } else if (P) {
      const e = this.game.entities.get(P.id);
      const F = P.fight;
      const allies = P.allies.filter((id) => !F.fled.includes(id)).map((id) => shortName(this.game.entities.get(id) || { id }));
      this.setDanger(`${e ? shortName(e) : P.id} at your stones`, `The stones hold: ${Math.round((100 * F.hold) / F.holdMax)}% · ${e ? shortName(e) : ''} ${Math.round((100 * F.hp) / F.hpMax)}%${allies.length ? ` · with ${allies.join(', ')}` : ''} · ${F.defenders.length ? `${F.defenders.length} stand for you` : 'nobody stands for you'}`, e);
    } else if (U) {
      const n = U.crowd.length - U.left.length;
      const lead = this.game.entities.get(U.leader);
      const what = U.phase === 'gather' ? `${n} gathering at the chapel with torches, ${lead ? shortName(lead) : ''} at their head` : U.phase === 'march' ? `${n} marching up the Crown path with torches` : `The stones: ${Math.round(U.stones)}% · ${n} breaking and burning them${U.defenders?.length ? ` · ${U.defenders.length} stand for you` : ''}`;
      this.setDanger(U.phase === 'burn' ? 'They are burning your stones' : 'They mean to burn your stones', what, lead);
    } else this.dangerBox.hidden = true;
    // A god with no shrine: said under the power bar.
    if (this.nowhere) {
      this.nowhere.hidden = !G.shrineless && !G.seat;
      this.nowhere.textContent = G.shrineless ? 'No shrine: held at level 2, no signs, dreams only' : G.seat ? `Worshipped at ${G.seat.kind === 'altar' ? 'a new altar' : 'a claimed statue'}` : '';
    }
  },

  // The danger box: only its words change while the same danger goes on, so Look and Call your
  // people are never pulled from under the mouse (step 6: a click lost to a redraw mid-fight).
  setDanger(title, text, e) {
    const B = this.dangerBox;
    B.hidden = false;
    const who = e?.id || '';
    if (!this._danger || this._danger.who !== who || !B.contains(this._danger.acts)) {
      clear(B);
      const tEl = h('b');
      const sEl = h('span');
      const acts = this.dangerActs(e);
      B.append(tEl, sEl, acts);
      this._danger = { who, tEl, sEl, acts };
    }
    if (this._danger.tEl.textContent !== title) this._danger.tEl.textContent = title;
    if (this._danger.sEl.textContent !== text) this._danger.sEl.textContent = text;
  },

  // Step 6: one who threw the god out and is on their way (or rousing the village first).
  turnedPlot() {
    return this.god.betrayal.active().find((p) => p.castOut && (p.stage === 'moving' || p.stage === 'rousing')) || null;
  },

  dangerActs(e) {
    const acts = h('div', { class: 'god-danger-acts' });
    acts.append(button('Look', { cls: 'god-btn god-danger-look', title: 'Look at it', onClick: () => {
      if (e && !e.dead) this.god.cam.setFollow(e);
      else if (this.god.shrine) {
        this.god.cam.follow = null;
        this.god.cam.centerOn(this.god.shrine.x, this.god.shrine.y);
      }
    } }), button('Call your people', { cls: 'god-btn god-give god-call', title: 'Call your followers to stand at the stones', onClick: () => {
      this.god.betrayal.callDefenders();
      this.refreshStep5(true);
    } }));
    return acts;
  },

  openWarning(id) {
    const thing = this.game.entities.get(`god_warn_${id}`);
    this.choose = null;
    this.card = { kind: 'warning', id, e: thing || null };
    this.renderCard();
    const p = this.god.warnings.spotOf(id);
    const by = this.game.entities.get(this.god.warnings.found[id]?.by);
    if (WARNINGS[id].memory && by) this.god.cam.setFollow(by);
    else if (p) {
      this.god.cam.follow = null;
      this.god.cam.centerOn(p.x, p.y);
    }
  },

  warningCard(el, close) {
    const id = this.card.id;
    const W = WARNINGS[id];
    const r = this.god.warnings.found[id];
    el.append(close, h('h2', { class: 'god-card-title', text: W.name }), h('p', { class: 'god-card-sub god-boss-sub', text: W.where.charAt(0).toUpperCase() + W.where.slice(1) }), h('p', { class: 'god-card-text god-warn-text', text: W.text }));
    if (!r) return;
    const know = Object.entries(this.god.warnings.people).filter(([, m]) => m[id]);
    const list = h('div', { class: 'god-warn-who' });
    for (const [pid, m] of know) {
      const how = m[id];
      const p = this.game.entities.get(pid);
      if (!p) continue;
      list.append(button(`${shortName(p)}${how === 'found' ? ' (found it)' : ''}`, { cls: 'god-link', onClick: () => this.openPerson(p) }));
    }
    el.append(h('div', { class: 'god-label', text: `Who knows · ${know.length}` }), list, h('p', { class: 'god-card-note', text: 'You cannot unmake it. Kind words at the stones, a dream, a gift or a wonder can ease their fear; a hard word or an ominous sign proves it.' }));
  },

  // A person's card: who they are; what they know; the ward at their neck.
  personStep5(el, e) {
    const bs = backstoryOf(e.id);
    const W = this.god.warnings;
    if (bs && this.god.faith.can(e)) {
      const d = h('details', { class: 'god-backstory' });
      d.open = !!this._bsOpen;
      d.addEventListener('toggle', () => (this._bsOpen = d.open));
      d.append(h('summary', { class: 'god-label', text: `Who they are · ${LEAN_WORDS[bs.lean] || bs.lean}` }), h('p', { class: 'god-card-text', text: bs.line }), h('p', { class: 'god-bs-line', text: `Needs: ${lower(bs.need)} Wants: ${lower(bs.want)}` }), h('p', { class: 'god-bs-line', text: `Good: ${lower(bs.good)} Bad: ${lower(bs.bad)}` }));
      el.append(d);
    }
    // The ward (a tell) is with the first facts on the card (view.js); here what they know.
    const exposed = this.god.betrayal.exposed[e.id];
    const known = W.knows(e.id);
    const ids = Object.keys(known);
    if (!exposed && !ids.length) return;
    const facts = h('dl', { class: 'god-facts god-facts-5' });
    if (ids.length) facts.append(h('dt', { text: 'Knows' }), h('dd', { text: ids.map((w) => `${lower(WARNINGS[w].name)}${known[w] === 'found' ? ' (found it)' : ''}`).join('; ') }));
    if (exposed) facts.append(h('dt', { text: 'Betrayed' }), h('dd', { text: `came to the stones to kill you on day ${exposed}` }));
    el.append(facts);
  },

  // The broken stones: what was lost, and how to win back a place.
  shrineStep5(el) {
    const G = this.god;
    const U = G.uprising;
    if (!G.shrine?.broken) return false;
    el.append(h('p', { class: 'god-card-text', text: G.seat ? `Your stones lie broken and black. You are worshipped now at ${G.seat.kind === 'altar' ? 'a new altar a follower raised' : 'a statue you claimed'}.` : 'They broke your stones and burned the clearing. You are a god with no shrine: held at level 2, a smaller pool, no pilgrims, no words at the stones, no signs. Dreams still reach them. Win back a place: a follower may raise you an altar (a dream can ask it), you can claim a statue in the vale, or your people can raise these stones again.' }));
    const acts = h('div', { class: 'god-actions' });
    if (U.raise) acts.append(h('p', { class: 'god-card-note', text: `Your people are raising the stones: ${Math.floor(U.raise.progress)}% (they work by day).` }));
    else {
      const n = U.raisers().length;
      acts.append(button('Ask your people to raise the stones', { cls: 'god-btn god-give god-raise', disabled: !n, title: n ? `${n} follower${n === 1 ? '' : 's'} would come and work here by day` : 'No follower who would come', onClick: () => {
        const r = U.askRaise();
        if (!r.ok) this.game.ui?.toast?.('Nobody will come to raise them.', 'warn');
        this.renderCard();
      } }));
    }
    el.append(acts);
    return true;
  },

  statueStep5(el, st) {
    const G = this.god;
    if (!G.shrineless || String(st.key).startsWith('shrine')) return;
    const has = G.levels.canSpend(STATUE_COST);
    const fol = G.faith.followers().length;
    el.append(h('div', { class: 'god-actions' }, button(`Make it your seat · ${STATUE_COST} might`, { cls: 'god-btn god-give god-claim', disabled: !has || !fol, title: !fol ? 'You need a follower to kneel here' : has ? 'Your people will pray to you here' : `You need ${STATUE_COST} might`, onClick: () => {
      const r = G.uprising.claimStatue(st);
      if (!r.ok) this.game.ui?.toast?.(r.reason === 'might' ? `You need ${STATUE_COST} might.` : 'You cannot take it now.', 'warn');
      this.renderCard();
    } })));
  },

  // The ending: a betrayer broke the stones with the god in them.
  showEnding() {
    const E = this.god.ended;
    if (!E || this.endingEl) return;
    const by = E.by && this.game.entities.get(E.by);
    const name = by ? shortName(by) : 'Someone';
    const close = button('', { cls: 'god-close', title: 'Close (Esc)', aria: 'Close', onClick: () => {
      this.endingEl.hidden = true;
    } });
    close.append(h('span', { text: '✕' }));
    this.endingEl = h('div', { class: 'god-ending', role: 'dialog', 'aria-label': 'The end' }, close, h('h2', { class: 'god-ending-title', text: 'The stones are broken' }), h('p', { class: 'god-card-text', text: E.how === 'cast_out' ? `${name} would not let you in, and knew you after. ${name} came to the stones and broke them with you in them. What you were is gone, back into the dark under the moss, and this time nothing will wake it.` : `${name} came in the night and broke the stones with you in them. What you lent, ${name} keeps; what you were is gone, back into the dark under the moss, and this time nothing will wake it.` }), h('p', { class: 'god-card-note', text: `Day ${E.day}. Your story ends here.` }), h('div', { class: 'god-actions' }, button('Begin again', { cls: 'god-btn god-give god-begin-again', title: 'Back to the title, for a new god', onClick: () => location.reload() }), button('Look at the world', { cls: 'god-btn btn-ghost', onClick: () => (this.endingEl.hidden = true) })));
    this.el.append(this.endingEl);
  },
};
