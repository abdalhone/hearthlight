// The god's screen, step 10 (DESIGN §53.5): the village talking. The talk log (L) shows whole
// conversations, grouped, with the topic and what came of it ("Bram told Elda that the shrine is
// cursed: Elda's faith fell"), filtered by person and by topic; a person's card shows who they
// lately talked with and how it changed them, the conversation they are in now (line by line), and
// what they remember and keep. The god cannot join: it only watches (it speaks at the temple and in
// dreams). ✕, Esc and L close the log; text goes in through textContent only. Mixed into GodView.

import { h, button, clear } from '../ui/dom.js';
import { shortName } from './names.js';
import { TOPIC_LABEL, OUTCOMES } from './converse_data.js';

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
const hhmm = (hour) => {
  const hh = Math.floor(hour || 0);
  return `${String(hh).padStart(2, '0')}:${String(Math.floor(((hour || 0) - hh) * 60)).padStart(2, '0')}`;
};

export const Step10View = {
  openTalkLog() {
    if (this.talkEl) return this.closeTalkLog();
    if (this.villEl) this.closeVillage?.();
    if (this.econEl) this.closeEconomy();
    if (this.netEl) this.closeNetwork();
    const close = button('', { cls: 'god-close', title: 'Close (Esc)', aria: 'Close', onClick: () => this.closeTalkLog() });
    close.append(h('span', { text: '✕' }));
    this.talkFilter = this.talkFilter || { who: '', topic: '' };
    this.talkWho = h('select', { class: 'god-input god-talk-filter god-talk-who', 'aria-label': 'Only conversations with' });
    this.talkTopic = h('select', { class: 'god-input god-talk-filter god-talk-topic', 'aria-label': 'Only conversations about' });
    this.talkWho.addEventListener('change', () => {
      this.talkFilter.who = this.talkWho.value;
      this._talkN = -1;
      this.refreshTalkLog();
    });
    this.talkTopic.addEventListener('change', () => {
      this.talkFilter.topic = this.talkTopic.value;
      this._talkN = -1;
      this.refreshTalkLog();
    });
    // Keys typed into the filters never move the god's eye; Esc closes the log from there too (tester).
    for (const s of [this.talkWho, this.talkTopic]) {
      s.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Escape') {
          ev.preventDefault();
          this.closeTalkLog();
        }
      });
    }
    // New selects are filled afresh (tester: reopened, they stayed empty under an old filter).
    this._talkWhoSig = null;
    this._talkTopicSig = null;
    this.talkBody = h('div', { class: 'god-talklog-body' });
    this.talkBody.addEventListener('mouseenter', () => (this._talkHover = true));
    this.talkBody.addEventListener('mouseleave', () => {
      this._talkHover = false;
      this.refreshTalkLog();
    });
    const filters = h('div', { class: 'god-talk-filters' }, h('label', { class: 'god-label', text: 'Who' }), this.talkWho, h('label', { class: 'god-label', text: 'About' }), this.talkTopic);
    this.talkEl = h('div', { class: 'god-econ god-talklog', role: 'dialog', 'aria-label': 'The village talking' }, close, h('h2', { class: 'god-card-title', text: 'The village talking' }), h('p', { class: 'god-econ-sub', text: 'Whole conversations, newest last, and what came of each. You cannot join them; you can only watch. Click a name for their card.' }), filters, this.talkBody);
    this.el.append(this.talkEl);
    this._talkN = -1;
    this.refreshTalkLog();
  },

  closeTalkLog() {
    if (!this.talkEl) return;
    this.talkEl.remove();
    this.talkEl = null;
    this._talkHover = false;
    this._talkWhoSig = null;
    this._talkTopicSig = null;
    this.followShift10?.(true);
  },

  // The one the god follows stays in the free part of the screen, between the talk log on the left
  // and the card on the right (tester: at 1280x720 their words went under the log).
  followShift10(now = false) {
    const t = performance.now();
    if (!now && t - (this._fsAt || 0) < 250) return;
    this._fsAt = t;
    const cam = this.god.cam;
    if (!cam) return;
    const w = window.innerWidth;
    let L = 0;
    let R = w;
    if (cam.follow) {
      if (this.talkEl) L = Math.max(L, this.talkEl.getBoundingClientRect().right);
      if (this.cardEl && !this.cardEl.hidden && this.card) R = Math.min(R, this.cardEl.getBoundingClientRect().left);
    }
    cam.followShiftCss = R > L + 120 && (L > 0 || R < w) ? (L + R) / 2 - w / 2 : 0;
  },

  // The log's lines grouped by the meeting they belong to, with the conversation's record.
  talkGroups() {
    const log = this.god.chatter?.log || [];
    const V = this.god.convo;
    const groups = [];
    const at = new Map();
    for (const l of log) {
      const key = l.conv || `x${l.t}|${l.a}`;
      let gr = at.get(key);
      if (!gr) {
        gr = { key, lines: [], conv: (l.conv && V?.byId?.(l.conv)) || null, day: l.day, hour: l.hour, ids: new Set() };
        at.set(key, gr);
        groups.push(gr);
      }
      gr.lines.push(l);
      if (l.a) gr.ids.add(l.a);
      if (l.b) gr.ids.add(l.b);
    }
    for (const gr of groups) {
      const c = gr.conv;
      if (c) for (const id of [c.a, c.b, ...(c.members || [])]) if (id) gr.ids.add(id);
      gr.topic = c ? c.topic : 'small';
    }
    return groups;
  },

  fillTalkFilters(groups) {
    const ids = new Set();
    const topics = new Set();
    for (const gr of groups) {
      for (const id of gr.ids) ids.add(id);
      topics.add(gr.topic);
    }
    const opt = (v, t, sel) => {
      const o = h('option', { value: v, text: t });
      if (sel) o.selected = true;
      return o;
    };
    const F = this.talkFilter;
    const people = [...ids].map((id) => this.game.entities.get(id)).filter(Boolean).sort((a, b) => shortName(a).localeCompare(shortName(b)));
    const sigW = `${people.map((e) => e.id).join(',')}|${F.who}`;
    if (this._talkWhoSig !== sigW) {
      this._talkWhoSig = sigW;
      clear(this.talkWho);
      this.talkWho.append(opt('', 'Everyone', !F.who));
      for (const e of people) this.talkWho.append(opt(e.id, shortName(e), F.who === e.id));
    }
    const tl = [...topics].sort();
    const sigT = `${tl.join(',')}|${F.topic}`;
    if (this._talkTopicSig !== sigT) {
      this._talkTopicSig = sigT;
      clear(this.talkTopic);
      this.talkTopic.append(opt('', 'Anything', !F.topic));
      for (const t of tl) this.talkTopic.append(opt(t, TOPIC_LABEL[t] || t, F.topic === t));
    }
  },

  refreshTalkLog() {
    if (!this.talkEl || this._talkHover) return;
    const log = this.god.chatter?.log || [];
    const sig = `${log.length}|${log[log.length - 1]?.t ?? ''}|${this.god.convo?.convs?.length || 0}|${this.god.convo?.convs?.slice(-1)[0]?.outcome || ''}`;
    if (this._talkN === sig) return;
    this._talkN = sig;
    const groups = this.talkGroups();
    this.fillTalkFilters(groups);
    const F = this.talkFilter;
    const shown = groups.filter((gr) => (!F.who || gr.ids.has(F.who)) && (!F.topic || gr.topic === F.topic)).slice(-25);
    clear(this.talkBody);
    if (!log.length) this.talkBody.append(h('p', { class: 'god-card-note', text: 'Nobody has met yet. Watch the lanes.' }));
    else if (!shown.length) this.talkBody.append(h('p', { class: 'god-card-note', text: 'Nothing said like that yet.' }));
    const link = (id) => {
      const e = id && this.game.entities.get(id);
      return e ? button(shortName(e), { cls: 'god-link', onClick: () => this.openPerson(e) }) : h('b', { text: String(id || '?') });
    };
    for (const gr of shown) {
      const c = gr.conv;
      const box = h('div', { class: `god-talk-conv topic-${gr.topic}${c?.members ? ' god-talk-group' : ''}` });
      const head = h('p', { class: 'god-talk-head' });
      head.append(h('small', { text: `Day ${gr.day}, ${hhmm(gr.hour)}` }));
      if (c?.members) {
        head.append(h('span', { text: ` · ${c.place || 'a gathering'} · ` }));
        c.members.forEach((id, i) => {
          if (i) head.append(h('span', { text: i === c.members.length - 1 ? ' and ' : ', ' }));
          head.append(link(id));
        });
      } else {
        const [a, b] = c ? [c.a, c.b] : [gr.lines[0]?.a, gr.lines[0]?.b];
        head.append(h('span', { text: ' · ' }), link(a));
        if (b) head.append(h('span', { text: ' and ' }), link(b));
      }
      head.append(h('span', { class: 'god-talk-topic', text: ` · ${TOPIC_LABEL[gr.topic] || gr.topic}` }));
      if (c?.by === 'claude') head.append(h('small', { class: 'god-who god-who-claude', text: c.via === 'gemma' ? ' · Gemma' : ' · Claude' }));
      box.append(head);
      for (const l of gr.lines) {
        const e = this.game.entities.get(l.a);
        box.append(h('p', { class: `god-talklog-line kind-${l.kind}`, text: `${e ? shortName(e) : l.a}: “${l.text}”` }));
      }
      const waiting = c && (this.god.chatter?.queue || []).some((q) => q.conv === c.id);
      if (c?.summary && !waiting) box.append(h('p', { class: `god-talk-outcome outcome-${OUTCOMES[c.outcome]?.kind || 'none'}`, text: c.summary }));
      else if (waiting) box.append(h('p', { class: 'god-card-note god-talk-going', text: 'Still talking…' }));
      this.talkBody.append(box);
    }
    requestAnimationFrame(() => {
      if (this.talkBody) this.talkBody.scrollTop = this.talkBody.scrollHeight;
    });
  },

  // A person's card: the conversation they are in now, who they lately talked with and how it
  // changed them, what they remember, the secrets they keep; a plot someone told the god about.
  personStep10(el, e) {
    const V = this.god.convo;
    if (!V || e.presence) return;
    const box = h('section', { class: 'god-person-talk10' });
    el.append(box);
    this.cardLive = this.cardLive || {};
    this.cardLive.talk = { id: e.id, box, key: '' };
    this.updateTalk10(e, true);
  },

  talkKey10(e) {
    const V = this.god.convo;
    const C = this.god.chatter;
    const mine = (C?.log || []).filter((l) => l.a === e.id || l.b === e.id).length;
    const p = this.god.betrayal?.plots?.find?.((x) => x.id === e.id && x.reportedBy && !x.done);
    return `${mine}|${V.of(e.id, 3).map((c) => `${c.id}${c.outcome || ''}`).join(',')}|${V.memOf(e.id).length}|${V.secretsOf(e.id).length}|${p ? p.reportedBy : ''}`;
  },

  updateTalk10(e, force = false) {
    const L = this.cardLive?.talk;
    if (!L || L.id !== e.id || !L.box.isConnected && !force) return;
    if (!force && L.box.matches?.(':hover')) return;
    const key = this.talkKey10(e);
    if (!force && key === L.key) return;
    L.key = key;
    const V = this.god.convo;
    const box = L.box;
    clear(box);
    const link = (id) => {
      const x = id && this.game.entities.get(id);
      return x ? button(shortName(x), { cls: 'god-link', onClick: () => this.openPerson(x) }) : h('b', { text: String(id || '?') });
    };
    // A plot someone refused and told of (step 5's whisper, refused and reported).
    const plot = this.god.betrayal?.plots?.find?.((x) => x.id === e.id && x.reportedBy && !x.done);
    if (plot) box.append(h('p', { class: 'god-card-note god-talk-reported', text: `${shortName(this.game.entities.get(plot.reportedBy) || { name: plot.reportedBy })} told you on day ${plot.reportedDay}: ${shortName(e)} means to break your stones.` }));
    // Now: the conversation they are in, line by line as it is said.
    const now = V.convs.slice().reverse().find((c) => (c.a === e.id || c.b === e.id || c.members?.includes(e.id)) && (this.god.chatter?.queue || []).some((q) => q.conv === c.id));
    const list = V.of(e.id, 3).slice().reverse();
    if (!now && !list.length) return;
    box.append(h('div', { class: 'god-label', text: 'Lately talked with' }));
    if (now) {
      const said = (this.god.chatter?.log || []).filter((l) => l.conv === now.id);
      const other = now.members ? null : now.a === e.id ? now.b : now.a;
      const row = h('div', { class: 'god-talk-now' }, h('small', { text: 'Talking now with ' }), other ? link(other) : h('small', { text: now.place || 'a gathering' }), h('small', { text: ` · ${TOPIC_LABEL[now.topic] || now.topic}` }));
      box.append(row);
      for (const l of said.slice(-4)) {
        const x = this.game.entities.get(l.a);
        box.append(h('p', { class: 'god-card-note god-talk-now-line', text: `${x ? shortName(x) : l.a}: “${l.text}”` }));
      }
    }
    for (const c of list) {
      if (c === now) continue;
      const row = h('p', { class: 'god-card-note god-talk-recent' });
      if (c.members) row.append(h('span', { text: `${c.place || 'A gathering'} · ` }));
      else row.append(link(c.a === e.id ? c.b : c.a), h('span', { text: ' · ' }));
      row.append(h('span', { text: `${TOPIC_LABEL[c.topic] || c.topic}, day ${c.day} ${hhmm(c.hour)}` }));
      if (c.summary) row.append(h('span', { class: 'god-talk-changed', text: ` → ${c.summary.split(': ').slice(1).join(': ') || c.summary}` }));
      if (c.by === 'claude') row.append(h('small', { class: 'god-who god-who-claude', text: c.via === 'gemma' ? ' · Gemma' : ' · Claude' }));
      box.append(row);
    }
    // What they keep in mind from talk, and the secrets they hold.
    const m = V.memOf(e.id).filter((x) => x.gist && !x.said).slice(-1)[0];
    if (m) {
      const who = this.game.entities.get(m.with);
      box.append(h('p', { class: 'god-card-note god-talk-mem', text: m.lie ? `Remembers ${who ? shortName(who) : 'someone'} lied: “${m.gist}”.` : `Remembers what ${who ? shortName(who) : 'someone'} told them: “${m.gist}”.` }));
    }
    const sec = V.secretsOf(e.id);
    if (sec.length) box.append(h('p', { class: 'god-card-note god-talk-secret', text: `Keeps ${sec.length === 1 ? 'a secret' : `${sec.length} secrets`}: ${sec.slice(-2).map((x) => `“${x.retell || x.text}”`).join('; ')}` }));
  },
};

export { safe as _safe10 };
