// The god's screen, step 8 (DESIGN §50.4): each person's work on their card (their trade, the
// task and the step they are on, why it stopped, their last thought and what they chose), and
// the village economy (E, or a card's button): today's prices and their trend, who is
// struggling and why, and the work being done right now. Mixed into GodView (view.js). Every
// panel has its ✕ and closes with Esc; text goes in through textContent only.

import { h, button, clear } from '../ui/dom.js';
import { shortName } from './names.js';
import { houseTitle } from './households.js';
import { GOODS, GOOD_IDS, TRADES } from './economy_data.js';
import { STEP_WORDS } from './economy.js';
import { isMinor } from '../core/people.js';

const SVG = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  return el;
}
function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
function setText(el, t) {
  if (el && el.textContent !== t) el.textContent = t;
}

const STATE_WORDS = Object.freeze({ working: 'working', thinking: 'thinking', done: 'done for the day', stopped: 'stopped', off: 'not working', idle: 'not yet' });
const ARROW = Object.freeze({ up: '▲', down: '▼', steady: '·' });

export const Step8View = {
  mountStep8() {
    this.econEl = null;
    this._econKey = '';
    this.game.bus.on('god_work_thought', () => {
      if (this.econEl) this.refreshEconomy(true);
    });
  },

  // ---------------------------------------------------------------- the person's card

  personStep8(el, e) {
    const E = this.god.economy;
    if (!E || e.presence || e.dead) return;
    const box = h('section', { class: 'god-person-work' });
    const minor = safe(() => isMinor(this.game, e), false);
    // Fix round 1 (item 13): Lyra's card reads like anyone's (a trade, or none of her own).
    if (minor && (e.profile?.stage === 'baby' || e.profile?.stage === 'small')) return; // step 9: no Work for a baby
    if (minor) {
      const ap = E.apprentices[e.id];
      box.append(h('div', { class: 'god-label', text: 'Work' }), h('p', { class: 'god-card-note', text: ap ? `A child, learning ${ap.what} with ${E.name(ap.with)}. Never dangerous work.` : 'A child: chores and play, never a trade’s dangerous work.' }));
      el.append(box);
      return;
    }
    const sum = E.summary(e.id);
    if (!sum) {
      // A grown person with no trade (Petra, retired): said so, not left blank (tester, step 8).
      box.append(h('div', { class: 'god-label', text: 'Work' }), h('p', { class: 'god-card-note', text: `No trade of their own now${e.profile?.role ? ` (${e.profile.role})` : ''}. The house lives on what the others bring in.` }));
      el.append(box);
      return;
    }
    const head = h('div', { class: 'god-work-head' }, h('div', { class: 'god-label', text: `Work · ${sum.trade}${sum.changed ? ' (for a wage at Reed Farm now)' : ''}` }), button('Village work', { cls: 'god-btn god-econ-btn', key: 'E', title: 'The village’s work and trade (E)', onClick: () => this.openEconomy() }));
    const task = h('p', { class: 'god-work-task' });
    const step = h('div', { class: 'god-work-steps' });
    const fail = h('p', { class: 'god-work-fail' });
    const thought = h('blockquote', { class: 'god-thought god-work-thought' });
    const extra = h('p', { class: 'god-card-note god-work-extra' });
    box.append(head, task, step, fail, thought, extra);
    el.append(box);
    this.cardLive.work = { id: e.id, task, step, fail, thought, extra, key: '' };
    this.updateWork(e);
  },

  // Live: the task, the step strip, why it stopped and the thought, without rebuilding the card.
  updateWork(e) {
    const W = this.cardLive?.work;
    const E = this.god.economy;
    if (!W || !E || W.id !== e.id) return;
    const sum = E.summary(e.id);
    if (!sum) return;
    const job = E.jobOf(e.id);
    setText(W.task, `${sum.state === 'thinking' ? 'Thinking · ' : ''}${cap(sum.task)}`);
    W.task.dataset.state = sum.state;
    const key = job ? `${job.n}:${job.i}:${job.steps.length}:${job.state}` : 'none';
    if (key !== W.key) {
      W.key = key;
      clear(W.step);
      if (job && job.steps.length) {
        job.steps.forEach((st, k) => {
          const cls = k < job.i ? 'done' : k === job.i ? (job.state === 'thinking' ? 'stuck' : job.state === 'working' ? 'now' : job.state === 'stopped' ? 'stuck' : 'done') : 'todo';
          W.step.append(h('i', { class: `god-step god-step-${cls}`, title: `${STEP_WORDS[st.k] || st.k} (${fmtHour(st.from)})`, 'data-k': st.k }));
        });
        const cur = job.steps[Math.min(job.i, job.steps.length - 1)];
        W.step.append(h('small', { class: 'god-step-label', text: job.state === 'off' ? '' : job.state === 'done' || job.state === 'stopped' ? `The day’s work is over (${job.steps.length} steps)` : `Step ${Math.min(job.i + 1, job.steps.length)} of ${job.steps.length}: ${STEP_WORDS[cur?.k] || cur?.k || ''}` }));
      }
    }
    const f = sum.fail;
    setText(W.fail, f ? `${f.decision ? 'A decision' : 'Stopped'}: ${f.text}.` : '');
    W.fail.hidden = !f;
    const th = sum.thought;
    const tkey = th ? `${th.t}:${th.choice}:${th.by}` : job?.pending ? 'pending' : '';
    if (W.tkey !== tkey) {
      W.tkey = tkey;
      clear(W.thought);
      if (job?.pending) W.thought.append(h('span', { text: '…' }), h('small', { text: 'thinking it over' }));
      else if (th) W.thought.append(h('span', { text: `“${th.text}”` }), h('small', { class: 'god-work-choice', text: `→ ${th.choice}${th.by === 'claude' ? ' · their own thought (Claude)' : ' · their own thought'}` }));
      W.thought.hidden = !th && !job?.pending;
    }
    const held = Object.entries(sum.held || {}).filter(([, n]) => n > 0).map(([g, n]) => `${Math.round(n)} ${GOODS[g]?.word || g}`);
    const days = sum.history.slice(-5);
    const good = days.filter((d) => d.ok).length;
    setText(W.extra, [sum.strong ? 'Works with a strength that is not their own (your gift).' : '', held.length ? `Holding ${held.join(', ')} at home to sell.` : '', days.length ? `Good days: ${good} of the last ${days.length}.` : '', sum.second ? 'Evenings at the Kettle too.' : '', E.moot.owes[e.id] ? `The Moot owes them ${E.moot.owes[e.id]} coin in wages.` : ''].filter(Boolean).join(' '));
  },

  // ---------------------------------------------------------------- the economy view

  openEconomy() {
    if (this.econEl) return this.closeEconomy();
    if (this.villEl) this.closeVillage?.(); // step 9
    if (this.talkEl) this.closeTalkLog?.();
    if (this.netEl) this.closeNetwork();
    const E = this.god.economy;
    if (!E) return;
    const close = button('', { cls: 'god-close', title: 'Close (Esc)', aria: 'Close', onClick: () => this.closeEconomy() });
    close.append(h('span', { text: '✕' }));
    this.econBody = h('div', { class: 'god-econ-body' });
    this.econEl = h('div', { class: 'god-econ', role: 'dialog', 'aria-label': 'The village’s work and trade' }, close, h('h2', { class: 'god-card-title', text: 'Hearthvale’s work and trade' }), this.econSub = h('p', { class: 'god-econ-sub' }), this.econBody);
    this.econEl.classList.toggle('with-card', !!this.card);
    document.body.classList.add('god-econ-open');
    this.el.append(this.econEl);
    this._econKey = '';
    this.refreshEconomy(true);
    this.game.bus?.emit('god_economy', { open: true });
  },

  closeEconomy() {
    if (!this.econEl) return;
    this.econEl.remove();
    this.econEl = null;
    document.body.classList.remove('god-econ-open');
    this.game.bus?.emit('god_economy', { open: false });
  },

  econKey() {
    const E = this.god.economy;
    const jobs = [...E.jobs.values()].map((j) => `${j.id}${j.i}${j.state[0]}${j.thought?.t || ''}`).join('');
    return `${this.game.clock?.day}:${Math.floor((this.game.clock?.hour || 0) * 2)}:${GOOD_IDS.map((g) => E.price(g)).join(',')}:${jobs}`;
  },

  refreshEconomy(force = false) {
    if (!this.econEl) return;
    const E = this.god.economy;
    const key = this.econKey();
    if (!force && key === this._econKey) return;
    // Not under the mouse: a rebuild would swap a link out from under a click.
    if (!force && this.econEl.matches(':hover')) return;
    this._econKey = key;
    this.econEl.classList.toggle('with-card', !!this.card);
    const day = this.game.clock?.day ?? 1;
    setText(this.econSub, `Day ${day}, ${fmtHour(this.game.clock?.hour ?? 12)} · the Moot’s chest ${Math.round(E.moot.coin)} coin · prices move with what is in the village and what it needs`);
    clear(this.econBody);
    // Prices today.
    const prices = h('section', { class: 'god-econ-prices' }, h('div', { class: 'god-label', text: 'Prices today' }));
    const tbl = h('table', { class: 'god-econ-table' });
    tbl.append(h('tr', {}, h('th', { text: 'Good' }), h('th', { text: 'Price' }), h('th', { text: 'Usual' }), h('th', { text: 'Trend' }), h('th', { text: 'In stock' })));
    for (const g of GOOD_IDS) {
      const t = E.trend(g);
      const p = E.price(g);
      const d = GOODS[g];
      const tr = h('tr', { 'data-good': g, class: p >= d.base * 1.3 ? 'dear' : p <= d.base * 0.7 ? 'cheap' : '' });
      tr.append(h('td', { text: cap(d.word) }), h('td', { class: 'num', text: p.toFixed(2) }), h('td', { class: 'num dim', text: String(d.base) }), h('td', { class: `trend ${t.dir}` }, h('span', { text: `${ARROW[t.dir]} ${t.dir === 'steady' ? 'steady' : `${t.by > 0 ? '+' : ''}${Math.round(t.by * 100)}%`}` }), this.spark(E.hist[g] || [], p)), h('td', { class: 'num', text: String(Math.round(E.stock[g])) }));
      tbl.append(tr);
    }
    prices.append(tbl);
    if (E.events.length) prices.append(h('p', { class: 'god-econ-events', text: E.events.slice(-2).map((x) => `Day ${x.day}: ${x.text}`).join(' ') }));
    // Who is struggling, and why.
    const poor = h('section', { class: 'god-econ-poor' }, h('div', { class: 'god-label', text: 'Who is struggling, and why' }));
    const list = E.struggling();
    if (!list.length) poor.append(h('p', { class: 'god-card-note', text: 'Nobody, today. Every house is getting by.' }));
    const ul = h('ul', { class: 'god-econ-list' });
    for (const x of list.slice(0, 6)) {
      const loc = safe(() => this.game.locations.get(x.h.house));
      ul.append(h('li', {}, button(houseTitle(x.h), { cls: 'god-link', onClick: () => {
        this.closeEconomy();
        if (loc) this.openHouse(loc);
      } }), h('span', { class: `god-standing-word god-standing-${x.st.replace(/ /g, '-')}`, text: ` ${x.st}` }), h('small', { text: x.why.length ? ` · ${x.why.join('; ')}` : '' })));
    }
    poor.append(ul);
    // The work being done right now.
    const work = h('section', { class: 'god-econ-work' }, h('div', { class: 'god-label', text: 'The work right now' }));
    const wl = h('ul', { class: 'god-econ-list god-econ-jobs' });
    for (const id of Object.keys(TRADES)) {
      const o = this.game.entities.get(id);
      const sum = E.summary(id);
      if (!o || !sum || o.dead) continue;
      wl.append(h('li', { 'data-id': id, 'data-state': sum.state }, button(shortName(o), { cls: 'god-link', onClick: () => {
        this.closeEconomy();
        this.openPerson(o);
      } }), h('small', { class: 'god-econ-trade', text: ` ${sum.trade} · ` }), h('span', { class: `god-econ-state ${sum.state}`, text: STATE_WORDS[sum.state] || sum.state }), h('small', { text: sum.task.startsWith(STATE_WORDS[sum.state] || '\u0000') ? sum.task.slice((STATE_WORDS[sum.state] || '').length).replace(/^: /, ' · ') : ` · ${sum.task}` })));
    }
    work.append(wl);
    // Their last thoughts.
    const th = E.thoughts.slice(-3).reverse();
    if (th.length) {
      const tq = h('section', { class: 'god-econ-thoughts' }, h('div', { class: 'god-label', text: 'What they thought' }));
      for (const t of th) tq.append(h('p', { class: 'god-econ-thought' }, h('b', { text: `${E.name(t.id)}: ` }), h('span', { text: `“${t.text}” ` }), h('small', { text: `→ ${t.choice}${t.by === 'claude' ? ' (Claude)' : ''}` })));
      work.append(tq);
    }
    this.econBody.append(h('div', { class: 'god-econ-col' }, prices, poor), h('div', { class: 'god-econ-col' }, work));
  },

  spark(hist, now) {
    const pts = [...hist.slice(-7), now];
    const w = 46;
    const ht = 14;
    const lo = Math.min(...pts);
    const hi = Math.max(...pts);
    const svg = s('svg', { class: 'god-spark', width: w, height: ht, viewBox: `0 0 ${w} ${ht}`, 'aria-hidden': 'true' });
    const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, pts.length - 1)) * (w - 2) + 1).toFixed(1)},${(hi === lo ? ht / 2 : ht - 2 - ((v - lo) / (hi - lo)) * (ht - 4)).toFixed(1)}`).join('');
    svg.append(s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }));
    return svg;
  },
};

function fmtHour(hr) {
  const H = Math.floor(hr);
  const m = Math.floor((hr - H) * 60);
  return `${String(H).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function cap(t) {
  t = String(t || '');
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}
