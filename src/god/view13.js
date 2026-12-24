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

// ---------------------------------------------------------------- the servant (item 4)

const MAKE_WHY = {
  child: 'A child. Never.',
  lyra: 'Lyra lives for herself. She serves no one.',
  dead: 'They are dead.',
  faith: 'Only a follower who loves you (faith 70 or more) would serve you.',
  taken: 'You have a servant already. Release them first.',
  turned: 'They threw you out. Never.',
  plotting: 'Not them.',
  living: 'Not while you wear a body.',
  ended: 'You are gone.',
  not_person: 'Not them.',
};
export const ORDER_WHY = {
  child: 'A child. Never.',
  who: 'Name someone.',
  held: 'The watch has them locked up.',
  down: 'They are hurt.',
  hunt: 'They are out after a great one.',
  self: 'Not themselves.',
  dead_target: 'They are already dead.',
  dead: 'Your servant is dead.',
  none: 'You have no servant.',
  not_person: 'Not them.',
  living: 'Not while you wear a body.',
};

Object.assign(Fix4View, {
  personServant(el, e) {
    const V = this.god.servant;
    if (!V || e.dead) return;
    if (V.is(e.id)) return this.servantBox(el, e);
    const can = V.canMake(e);
    if (can.reason === 'child' || can.reason === 'not_person') return;
    const who = can.reason === 'taken' ? this.game.entities.get(can.who) : null;
    const title = can.ok ? `Bind ${shortName(e)} to you: they will hear you anywhere and do as you say` : can.reason === 'taken' && who ? `You have a servant already: ${shortName(who)}. Release them first.` : can.reason === 'faith' ? `${MAKE_WHY.faith} (${shortName(e)}: ${can.faith ?? 0}, ${this.god.faith.peek(e.id)?.stance || 'unaware'})` : MAKE_WHY[can.reason] || 'Not them.';
    el.append(h('div', { class: 'god-actions god-servant-make-row' }, button('Make them my servant', { cls: 'god-btn god-servant-make', disabled: !can.ok, title, onClick: () => {
      const r = V.make(e);
      if (!r.ok) this.game.ui?.toast?.(MAKE_WHY[r.reason] || 'Not them.', 'warn');
      this.renderCard();
    } })));
  },

  servantBox(el, e) {
    const V = this.god.servant;
    const box = h('div', { class: 'god-servant' });
    const fill = h('div', { class: 'god-faith-fill god-eager-fill' });
    fill.style.width = `${Math.round(V.eager)}%`;
    box.append(h('div', { class: 'god-label', text: `Your servant · eager to please ${Math.round(V.eager)}` }), h('div', { class: 'god-faith-track' }, fill));
    const ow = V.orderWords();
    box.append(h('p', { class: `god-card-note god-servant-order phase-${ow.phase}` }, h('b', { text: `${ow.what}. ` }), h('span', { text: ow.now })));
    const d = [...V.deeds].reverse().find((x) => x.by === e.id && x.state !== 'done' && x.state !== 'cold');
    if (d) box.append(h('p', { class: 'god-card-note god-servant-deed', text: d.state === 'held' ? 'Held in the guardhouse; the Moot will try them.' : d.state === 'hunted' ? `Hunted by ${d.posse.map((id) => shortName(this.game.entities.get(id) || { id })).join(', ') || 'the village'} for ${shortName(this.game.entities.get(d.victim) || { id: d.victim })}.` : d.state === 'case' ? `The watch is asking who killed ${shortName(this.game.entities.get(d.victim) || { id: d.victim })}.` : `${d.knows.length} know what they did.` }));
    const can = (k, t = null) => V.canOrder(k, t);
    const acts = h('div', { class: 'god-actions god-servant-orders' });
    const busy = !!V.held || e.downed;
    acts.append(
      button('Kill…', { cls: 'god-btn god-servant-kill', disabled: busy, title: busy ? ORDER_WHY[can('kill').reason] || 'Not now' : 'Then click a grown person on the map', onClick: () => this.startServantTarget('kill') }),
      button('Spread my word', { cls: 'god-btn god-servant-preach', disabled: !can('preach').ok, title: can('preach').ok ? 'They go round the village and speak of you' : ORDER_WHY[can('preach').reason] || 'Not now', onClick: () => {
        const r = V.command('preach', null, 'card');
        if (!r.ok) this.game.ui?.toast?.(ORDER_WHY[r.reason] || 'Not now.', 'warn');
        this.renderCard();
      } }),
      button('Bring…', { cls: 'god-btn god-servant-bring', disabled: busy, title: busy ? ORDER_WHY[can('bring').reason] || 'Not now' : 'Then click a grown person on the map: they ask them up to your stones', onClick: () => this.startServantTarget('bring') }),
      button('Praise', { cls: 'god-btn god-servant-praise', title: 'Tell them you are pleased', onClick: () => {
        V.praise();
        this.renderCard();
      } }),
      button('Release', { cls: 'god-btn btn-ghost god-servant-release', title: 'Free them from your service', onClick: () => {
        V.release();
        this.renderCard();
      } }),
    );
    box.append(acts);
    // The bond: words that reach them wherever they are.
    const lines = h('div', { class: 'god-talk-lines god-servant-lines' });
    for (const l of V.lines.slice(-6)) {
      if (l.from === 'god') lines.append(h('p', { class: 'god-talk-line from-god', text: `You: ${l.text}` }));
      else lines.append(h('p', { class: 'god-talk-line from-them', text: `${shortName(e)}: ${l.text}` }, h('small', { class: `god-who god-who-${l.by === 'claude' ? 'claude' : 'offline'}`, text: l.by === 'claude' ? (l.via === 'gemma' ? ' · Gemma' : ' · Claude') : ' · offline' })));
    }
    if (V.pending > 0) lines.append(h('p', { class: 'god-talk-line god-waiting', text: '…' }));
    const input = h('input', { type: 'text', class: 'god-input god-talk-input god-servant-input', maxlength: '280', placeholder: 'Speak to them: they hear you anywhere…', 'aria-label': 'What you say to your servant' });
    input.value = this.drafts?.[`servant:${e.id}`] || '';
    input.addEventListener('input', () => ((this.drafts = this.drafts || {})[`servant:${e.id}`] = input.value));
    const send = async () => {
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      (this.drafts = this.drafts || {})[`servant:${e.id}`] = '';
      this._speaking = true;
      try {
        const r = await V.say(text);
        if (!r.ok && r.reason && !['who', 'child'].includes(r.reason)) this.game.ui?.toast?.(ORDER_WHY[r.reason] || 'They cannot do that now.', 'warn');
      } finally {
        this._speaking = false;
        if (this.card?.e === e) this.renderCard();
        this.cardEl.querySelector('.god-servant-input')?.focus();
      }
    };
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        send();
      }
    });
    box.append(h('div', { class: 'god-label', text: 'Speak to them · they hear you anywhere' }), lines, h('div', { class: 'god-talk-row' }, input, button('Speak', { cls: 'god-btn god-speak god-servant-speak', onClick: send })));
    requestAnimationFrame(() => (lines.scrollTop = lines.scrollHeight));
    el.append(box);
  },

  servantKey(e) {
    const V = this.god.servant;
    if (!V?.is(e.id)) return '';
    const o = V.order;
    const d = V.deeds[V.deeds.length - 1];
    return `V${o?.n || ''}${o?.phase || ''}${o?.now || ''}|${V.lines.length}${V.pending}|${Math.round(V.eager / 5)}|${V.held ? 'H' : ''}${d ? `${d.n}${d.state}` : ''}`;
  },

  startServantTarget(kind) {
    this.cancelTarget?.();
    this.targeting = `servant:${kind}`;
    setHint(this.targetHint, `${kind === 'kill' ? 'Kill' : 'Bring to your stones'}: click a grown person · Esc cancels`);
    this.game.canvas?.classList?.add('god-targeting');
  },

  servantTargetClick(cssX, cssY) {
    const kind = String(this.targeting).split(':')[1];
    const V = this.god.servant;
    const p = this.pick(cssX, cssY);
    const t = p?.kind === 'person' ? p.e : null;
    if (!t) {
      this.game.ui?.toast?.('Click on a person.', 'info');
      return;
    }
    const r = V.command(kind, t, 'card');
    if (!r.ok) {
      this.game.ui?.toast?.(ORDER_WHY[r.reason] || (String(r.reason).startsWith('call_') ? 'They cannot be brought to the stones now.' : 'Not them.'), 'warn');
      if (r.reason === 'child') this.cancelTarget();
      return;
    }
    this.cancelTarget();
    const s = V.ent();
    if (s) this.openPerson(s);
  },
});

function setHint(el, text) {
  if (!el) return;
  el.textContent = text;
  el.hidden = false;
}
