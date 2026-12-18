// The god's screen, step 9 (DESIGN §52.4): births, building and the village growing. A person's
// card says who is with child and when it is due, a baby's birth and age, a mother resting, and
// the building project they work on (its stages, what holds it up, their last thought). A house's
// card says the same for the house. A building site is clickable. P opens the village view: the
// people by household, who is with child and when it is due, the births and deaths of late, every
// building project and its stage and what holds it up, and the village's size over time. Every
// panel has its ✕ and closes with Esc; text goes in through textContent only. Mixed into GodView.

import { h, button, clear } from '../ui/dom.js';
import { shortName } from './names.js';
import { houseTitle } from './households.js';
import { isMinor, lifeStage } from '../core/people.js';
import { STAGE_WORDS, OPTION_WORDS } from './building_data.js';
import { stageWord } from './newfolk.js';
import { kinCount } from './growth.js';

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
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const STATE_WORDS = Object.freeze({ working: 'going ahead', stopped: 'stopped', thinking: 'thinking it over', waiting: 'waiting', done: 'finished', abandoned: 'given up' });

export const Step9View = {
  mountStep9() {
    this.villEl = null;
    this._villKey = '';
    this.game.bus.on('god_build', () => {
      if (this.villEl) this._villKey = '';
    });
    this.game.bus.on('god_birth', () => {
      if (this.villEl) this._villKey = '';
    });
  },

  // ---------------------------------------------------------------- a project, drawn

  stageStrip(sum) {
    const strip = h('ol', { class: 'god-build-strip', 'aria-label': 'Stages' });
    for (const st of sum.steps) {
      const li = h('li', { class: `${st.done ? 'done' : ''}${st.now ? ' now' : ''}`, text: st.word });
      if (st.now && sum.frac > 0) li.style.setProperty('--frac', `${Math.round(sum.frac * 100)}%`);
      strip.append(li);
    }
    return strip;
  },

  projectBox(sum, { title = true } = {}) {
    const B = this.god.building;
    const box = h('section', { class: 'god-build', 'data-project': String(sum.n), 'data-stage': sum.stage, 'data-state': sum.state });
    if (title) box.append(h('div', { class: 'god-label', text: `Building · ${sum.title}` }));
    box.append(this.stageStrip(sum));
    const now = sum.state === 'done' ? `Finished on day ${sum.doneDay}.` : sum.state === 'abandoned' ? 'Given up.' : sum.step === 'build' ? (sum.frac > 0 ? `${cap(sum.stageWord)}: ${Math.round(sum.frac * 100)}% of this stage.` : `Starting on ${sum.stageWord}.`) : `Now: ${sum.stepWord}.`;
    box.append(h('p', { class: 'god-build-now', text: sum.state === 'done' || sum.state === 'abandoned' ? now : `${now} ${cap(STATE_WORDS[sum.state] || sum.state)}.` }));
    if (sum.held) box.append(h('p', { class: 'god-build-held', text: `Held up: ${sum.held}.` }));
    const mats = [];
    for (const k of ['wood', 'stone', 'thatch']) if (sum.need[k] > 0) mats.push(`${k} ${Math.round(sum.have[k])}/${Math.round(sum.need[k])}`);
    const who = sum.builders.map((id) => safe(() => shortName(this.game.entities.get(id)), id)).filter(Boolean);
    box.append(h('p', { class: 'god-build-mats', text: `${mats.length ? `Materials: ${mats.join(', ')}. ` : ''}${who.length ? `Building: ${who.join(', ')}.` : 'Nobody building yet.'}` }));
    if (sum.thought) box.append(h('blockquote', { class: 'god-thought' }, h('span', { text: `“${sum.thought.text}”` }), h('small', { class: `god-who god-who-${sum.thought.by === 'claude' ? 'claude' : 'offline'}`, text: ` → ${OPTION_WORDS[sum.thought.choice] || sum.thought.choice} · ${sum.thought.by === 'claude' ? 'Claude answered' : 'offline rules'}` })));
    void B;
    return box;
  },

  // ---------------------------------------------------------------- the person's card

  personStep9(el, e) {
    const Bi = this.god.births;
    const Bu = this.god.building;
    if (!Bi || !Bu || e.presence || e.dead) return;
    const lines = [...(safe(() => Bi.cardFor(e.id), []) || []), ...(safe(() => this.god.growth?.cardFor?.(e.id), []) || [])];
    const sum = safe(() => Bu.cardFor(e.id), null);
    if (!lines.length && !sum) return;
    const box = h('section', { class: 'god-person-family9' });
    if (lines.length) {
      box.append(h('div', { class: 'god-label', text: Bi.people[e.id] ? (Bi.people[e.id].kind === 'foundling' ? 'Taken in' : 'A child of the village') : this.god.growth?.people?.[e.id] ? 'Came from the road' : 'Family' }));
      for (const t of lines) box.append(h('p', { class: `god-card-note god-birth-line${/With child|with child/.test(t) ? ' god-with-child' : ''}`, text: t }));
    }
    if (sum) box.append(this.projectBox(sum));
    el.append(box);
  },

  houseKey9(x) {
    const Bu = this.god.building;
    const P = Bu?.projectFor?.(x.id) || Bu?.active?.().find((Q) => Q.loc === x.house);
    const p = this.god.births?.preg?.find((q) => !q.done && q.house === x.id);
    return `${P ? `${P.n}${P.stage}${P.state[0]}${Math.round(P.progress * 10)}` : ''}${p ? `p${p.due}${p.labour ? 'l' : ''}` : ''}${Bu?.burned?.[x.house] ? 'B' : ''}`;
  },

  // A house's card: who is with child there, a baby's arrival, the project for the house.
  houseStep9(el, loc) {
    const H = this.god.households;
    const Bi = this.god.births;
    const Bu = this.god.building;
    if (!H || !Bi || !Bu) return;
    const out = [];
    const seen = new Set(); // two flames under one roof share one project (tester: it showed twice)
    for (const x of H.byHouse(loc.id)) {
      for (const p of Bi.preg) if (!p.done && p.house === x.id) out.push(h('p', { class: 'god-card-note god-with-child', text: `${p.motherName} is with child: due ${p.due - Bi.today <= 0 ? 'today' : `on day ${p.due}`}${p.labour ? ' (in labour now)' : ''}.` }));
      const P = Bu.projectFor(x.id) || Bu.active().find((Q) => Q.loc === loc.id);
      if (P && !seen.has(P.n)) {
        seen.add(P.n);
        out.push(this.projectBox(Bu.summary(P)));
      }
    }
    const built = Bu.houses[loc.id];
    if (built) out.unshift(h('p', { class: 'god-card-note', text: `Built in your time (finished day ${Bu.projects.find((P) => P.n === built.n)?.doneDay ?? '?'}), on land that was free.` }));
    if (Bu.burned[loc.id]) out.unshift(h('p', { class: 'god-card-note god-build-held', text: `Burned on day ${Bu.burned[loc.id].day}. The family lodges elsewhere until it is rebuilt.` }));
    if (out.length) el.append(h('section', { class: 'god-house9' }, ...out));
  },

  projectCard(el, close, n) {
    const Bu = this.god.building;
    const P = Bu?.projects.find((Q) => Q.n === n);
    if (!P) return this.closeCard();
    const sum = Bu.summary(P);
    this.cardLive = { key: () => `${P.stage}|${P.state}|${Math.round(P.progress * 20)}|${P.step}|${P.thought?.day || ''}|${P.builders.join(',')}`, keyAt: '' };
    this.cardLive.keyAt = this.cardLive.key();
    el.dataset.kind = 'project';
    const by = P.by && this.game.entities.get(P.by);
    el.append(close, h('h2', { class: 'god-card-title', text: sum.title }), h('p', { class: 'god-card-sub', text: `${by ? `${shortName(by)}'s plan` : 'The Moot’s plan'} · begun day ${P.day}${P.why ? ` · ${P.why}` : ''}` }));
    el.append(this.projectBox(sum, { title: false }));
    const hist = P.history.slice(-4).reverse();
    for (const x of hist) el.append(h('p', { class: 'god-moment', text: `Day ${x.day}: ${x.text}` }));
  },

  // ---------------------------------------------------------------- the village view (P)

  openVillage() {
    if (this.villEl) return this.closeVillage();
    if (this.talkEl) this.closeTalkLog?.();
    if (this.econEl) this.closeEconomy?.();
    if (this.netEl) this.closeNetwork?.();
    const close = button('', { cls: 'god-close', title: 'Close (Esc)', aria: 'Close', onClick: () => this.closeVillage() });
    close.append(h('span', { text: '✕' }));
    this.villBody = h('div', { class: 'god-vill-body' });
    this.villEl = h('div', { class: 'god-econ god-vill', role: 'dialog', 'aria-label': 'The village' }, close, h('h2', { class: 'god-card-title', text: 'Hearthvale, as it grows' }), (this.villSub = h('p', { class: 'god-econ-sub' })), this.villBody);
    this.villEl.classList.toggle('with-card', !!this.card);
    document.body.classList.add('god-econ-open');
    this.el.append(this.villEl);
    this._villKey = '';
    this.refreshVillage(true);
    this.game.bus?.emit('god_village', { open: true });
  },

  closeVillage() {
    if (!this.villEl) return;
    this.villEl.remove();
    this.villEl = null;
    if (!this.econEl) document.body.classList.remove('god-econ-open');
    this.game.bus?.emit('god_village', { open: false });
  },

  villKey() {
    const G = this.god;
    return `${this.game.clock?.day}:${Math.floor((this.game.clock?.hour || 0) / 2)}:${G.growth.population()}:${G.births.preg.map((p) => `${p.n}${p.labour ? 'l' : ''}${p.done ? 'd' : ''}`).join(',')}:${G.building.projects.map((P) => `${P.n}${P.stage}${P.state[0]}${Math.round(P.progress * 4)}`).join(',')}:${G.growth.events.length}`;
  },

  refreshVillage(force = false) {
    if (!this.villEl) return;
    const key = this.villKey();
    if (!force && key === this._villKey) return;
    if (!force && this.villEl.matches(':hover')) return;
    this._villKey = key;
    this.villEl.classList.toggle('with-card', !!this.card);
    const G = this.god;
    const H = G.households;
    const Bi = G.births;
    const Bu = G.building;
    const Gr = G.growth;
    const row = Gr.census();
    setTextV(this.villSub, `Day ${row.day} · ${row.pop} people (${row.kids} children${row.babies ? `, ${row.babies} under two` : ''}) and ${row.bg} more in the background · ${row.houses} households · ${row.flames ?? '?'} flames on the altar of the ${41 + (Bu.wardThin || 0)} the Wellstone bears`);
    clear(this.villBody);
    // Left: size over time, who is with child, births and deaths, building.
    const left = h('div', { class: 'god-econ-col' });
    const size = h('section', { class: 'god-vill-size' }, h('div', { class: 'god-label', text: 'The village’s size over time' }), this.sizeChart(Gr.history));
    left.append(size);
    const preg = Bi.preg.filter((p) => !p.done);
    const ps = h('section', { class: 'god-vill-preg' }, h('div', { class: 'god-label', text: preg.length ? 'With child' : 'With child · nobody now' }));
    const pl = h('ul', { class: 'god-econ-list' });
    for (const p of preg) {
      const m = this.game.entities.get(p.mother);
      const left2 = p.due - Bi.today;
      pl.append(h('li', {}, m ? this.villLink(m) : h('span', { text: p.motherName }), h('small', { text: ` · ${p.labour ? 'in labour now' : left2 <= 0 ? 'due today' : `due day ${p.due} (in ${left2} day${left2 === 1 ? '' : 's'})`}${p.father ? ` · with ${p.fatherName}` : ''}${p.blessed ? ' · blessed' : ''} · ${houseTitle(H.get(p.house) || { flame: '?' })}` })));
    }
    const hope = Bi.couples().filter((c) => (Bi.couples_[c.key]?.tryingUntil || 0) >= Bi.today && !preg.some((p) => p.key === c.key));
    for (const c of hope) pl.append(h('li', { class: 'dim' }, h('span', { text: `${Bi.name(c.a)} and ${Bi.name(c.b)}` }), h('small', { text: ' · hoping for a child' })));
    ps.append(pl);
    left.append(ps);
    const ev = Gr.events.slice(-8).reverse();
    const es = h('section', { class: 'god-vill-events' }, h('div', { class: 'god-label', text: 'Births, deaths, comings and goings of late' }));
    if (!ev.length) es.append(h('p', { class: 'god-card-note', text: 'Nothing yet.' }));
    const el2 = h('ul', { class: 'god-econ-list' });
    const KW = { birth: 'born', death: 'died', arrived: 'came', left: 'left' };
    for (const x of ev) {
      const e = x.id && this.game.entities.get(x.id);
      const ori = x.kind === 'birth' || x.kind === 'arrived' ? Bi.originWords(x.id) || Gr.originWords?.(x.id) : null;
      const kw = x.kind === 'arrived' && Bi.people[x.id]?.kind === 'foundling' ? 'taken in' : KW[x.kind] || x.kind;
      el2.append(h('li', { class: `ev-${x.kind}` }, h('small', { text: `Day ${x.day} · ${kw} · ` }), e && !e.removed ? this.villLink(e, x.name) : h('span', { text: x.name || '' }), ori ? h('small', { text: ` · ${ori}` }) : null));
    }
    es.append(el2);
    left.append(es);
    // Right: building projects, then the people by household.
    const right = h('div', { class: 'god-econ-col' });
    // Under way first, then the last finished; a project given up shows only the day it was given up.
    const projs = Bu.projects.filter((P) => (P.state === 'abandoned' ? (P.history[P.history.length - 1]?.day ?? P.day) === Bu.today : P.state !== 'done' || Bu.today - (P.doneDay ?? 0) <= 6)).slice(-8).reverse();
    const bs = h('section', { class: 'god-vill-build' }, h('div', { class: 'god-label', text: projs.length ? 'Building' : 'Building · nothing under way' }));
    for (const P of projs) {
      const sum = Bu.summary(P);
      const head = h('div', { class: 'god-vill-proj-head' }, button(sum.title, { cls: 'god-link', onClick: () => {
        this.closeVillage();
        this.card = { kind: 'project', n: P.n };
        this.renderCard();
        if (P.plot) this.god.cam.centerOn?.((P.plot.x + P.plot.w / 2) * 16, (P.plot.y + P.plot.h / 2) * 16);
      } }), h('small', { text: P.state === 'done' ? ` · finished on day ${P.doneDay}` : ` · ${STAGE_WORDS[P.stage] || P.stage} · ${STATE_WORDS[P.state] || P.state}` }));
      const box = h('div', { class: 'god-vill-proj', 'data-project': String(P.n), 'data-state': P.state }, head, this.stageStrip(sum));
      if (sum.held && P.state !== 'done') box.append(h('small', { class: 'god-build-held', text: `Held up: ${sum.held}` }));
      bs.append(box);
    }
    right.append(bs);
    const hs = h('section', { class: 'god-vill-houses' }, h('div', { class: 'god-label', text: 'The people, by household' }));
    const ul = h('ul', { class: 'god-econ-list god-vill-hl' });
    for (const x of H.all()) {
      if (H.isEmpty(x) || x.bg) continue;
      const li = h('li', { 'data-house': x.id });
      const loc = safe(() => this.game.locations.get(x.house), null);
      li.append(button(houseTitle(x), { cls: 'god-link god-vill-house', onClick: () => {
        this.closeVillage();
        if (loc) this.openHouse?.(loc);
      } }), h('small', { text: ' · ' }));
      const mem = H.members(x);
      mem.forEach((m, i) => {
        const tag = [];
        if (Bi.pregnancyOf(m.id)?.mother === m.id) tag.push('with child');
        if (Bi.people[m.id]) tag.push(stageWord(Bi.ageOf(m) ?? 0), Bi.originWords(m.id));
        else if (Gr.people?.[m.id]?.parents?.length) tag.push(...[isMinor(this.game, m) ? stageWord(Bi.ageOf(m) ?? 0) : null, Gr.originWords?.(m.id)].filter(Boolean));
        else if (isMinor(this.game, m)) tag.push(lifeStage(this.game, m) === 'teen' ? 'youth' : 'child');
        li.append(...[this.villLink(m), tag.length ? h('small', { class: 'god-vill-tag', text: ` (${tag.join(', ')})` }) : null, i < mem.length - 1 ? h('span', { text: ', ' }) : null].filter(Boolean));
      });
      if (x.kin?.length) li.append(h('small', { text: ` + ${kinCount(x)} more` }));
      ul.append(li);
    }
    hs.append(ul);
    right.append(hs);
    this.villBody.append(left, right);
  },

  villLink(e, name = null) {
    return button(name || shortName(e), { cls: 'god-link', onClick: () => {
      this.closeVillage();
      this.openPerson(e);
    } });
  },

  sizeChart(hist) {
    const w = 300;
    const ht = 70;
    const pts = hist.slice(-60);
    const svg = s('svg', { class: 'god-vill-chart', width: w, height: ht, viewBox: `0 0 ${w} ${ht}`, role: 'img', 'aria-label': 'The village’s size over time' });
    if (!pts.length) return svg;
    const hi = Math.max(10, ...pts.map((r) => r.pop)) * 1.35;
    const x = (i) => (pts.length <= 1 ? w / 2 : 22 + (i / (pts.length - 1)) * (w - 30));
    const y = (v) => ht - 12 - (v / hi) * (ht - 20);
    svg.append(s('line', { x1: 20, y1: ht - 12, x2: w - 4, y2: ht - 12, stroke: 'currentColor', 'stroke-opacity': 0.3 }));
    const path = (k, cls) => s('path', { d: pts.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[k] || 0).toFixed(1)}`).join(''), fill: 'none', class: cls, 'stroke-width': 1.6 });
    svg.append(path('pop', 'pop'), path('kids', 'kids'));
    const last = pts[pts.length - 1];
    const lab = s('text', { x: 2, y: y(last.pop) + 4, class: 'lab' });
    lab.textContent = String(last.pop);
    svg.append(lab);
    const d0 = s('text', { x: 22, y: ht - 1, class: 'lab' });
    d0.textContent = `day ${pts[0].day}`;
    const d1 = s('text', { x: w - 40, y: ht - 1, class: 'lab' });
    d1.textContent = `day ${last.day}`;
    svg.append(d0);
    if (last.day !== pts[0].day) svg.append(d1);
    const key = s('text', { x: 22, y: 8, class: 'lab' });
    key.textContent = 'people · children';
    svg.append(key);
    return svg;
  },
};

function setTextV(el, t) {
  if (el && el.textContent !== t) el.textContent = t;
}
