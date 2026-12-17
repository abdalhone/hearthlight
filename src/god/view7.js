// The god's screen, step 7 (DESIGN §49): the household card (click a house: who lives there,
// their roles, how they are getting by, the larder and purse, what the house needs, its family
// threads, a small drawing of the bonds inside it), the household and bonds on each person's
// card, and the village's bond network (B, or a card's button). Mixed into GodView (view.js).
// Every panel has its ✕ and closes with Esc; text goes in through textContent only.

import { h, button, clear } from '../ui/dom.js';
import { shortName } from './names.js';
import { TENURE_WORDS } from './households_data.js';
import { houseTitle, flameWords } from './households.js';
import { bondOf, bondsOf, KIND_WORDS } from './kin.js';
import { isMinor } from '../core/people.js';
import { COMPANION_ID } from '../core/constants.js';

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

const KIND_LABEL = Object.freeze({ quarrel: 'Quarrel', match: 'A match', debt: 'A debt', secret: 'A secret', grief: 'Grief' });
const ROLE_WORDS = Object.freeze({ head: 'head of the house', spouse: 'spouse', partner: 'partner', child: 'child', ward: 'under their flame', 'grown child': 'grown child', parent: 'parent', dependant: 'dependant', member: 'member', lodger: 'keeps their own flame here' });
export const BOND_COLORS = Object.freeze({ kin: '#f2cf7a', lover: '#f28fb0', friend: '#8fd18f', rival: '#e8a25a', enemy: '#e0604f', debtor: '#b8a2e8', neighbour: '#9fb4c8' });

function repairWord(n) {
  return n >= 75 ? 'sound' : n >= 50 ? 'worn' : n >= 30 ? 'leaking' : 'falling in';
}

export const Step7View = {
  mountStep7() {
    this.netEl = null;
    this.game.bus.on('god_family', () => {
      if (this.card?.kind === 'place' && !this.choose) this.refreshCard(true);
    });
    // A death redraws an open network (tester, step 7: the dead stayed in it).
    for (const ev of ['death', 'villager_died', 'villager_killed']) this.game.bus.on(ev, () => {
      if (!this.netEl) return;
      this.closeNetwork();
      this.openNetwork();
    });
  },

  // ---------------------------------------------------------------- the household card

  isHouse(loc) {
    const H = this.god.households;
    return !!loc && !!H && (H.byHouse(loc.id).length > 0 || !!H.emptyHouse(loc.id) || !!this.god.building?.houses?.[loc.id]);
  },

  houseKey(loc) {
    const H = this.god.households;
    return H.byHouse(loc.id).map((x) => `${x.id}:${x.head}:${x.members.join(',')}:${H.standing(x)}:${Math.round(x.store.coin)}:${Math.round(H.foodDays(x))}:${Math.round(x.store.firewood)}:${Math.round(x.store.repair)}:${H.threads.ofHouse(x.id).map((t) => `${t.stage}${Math.round(t.heat / 10)}`).join('')}:${H.momentsOf(x.id, 1)[0]?.t || 0}:${H.members(x).map((e) => (H.isSick(e.id) ? 's' : '-')).join('')}:${this.houseKey9?.(x) || ''}`).join('|');
  },

  houseCard(el, close, loc) {
    const H = this.god.households;
    const list = H.byHouse(loc.id);
    this.cardLive = { key: () => this.houseKey(loc), keyAt: this.houseKey(loc) };
    el.dataset.kind = 'house';
    const live = list.filter((x) => !H.isEmpty(x));
    const sub = live.length ? `${loc.name || loc.id} · ${live.length > 1 ? 'two flames under one roof' : TENURE_WORDS[live[0].tenure] || ''}` : `${loc.id === 'player_home' ? 'The Wayhouse' : loc.name || ''} · empty`;
    const title = live.length ? live.map(houseTitle).join(' · ') : loc.id === 'player_home' ? 'The Wayhouse' : list.length ? houseTitle(list[0]) : loc.name || 'A house';
    el.append(close, h('h2', { class: 'god-card-title', text: title }), h('p', { class: 'god-card-sub god-house-sub', text: sub }));
    if (!list.length) {
      el.append(h('p', { class: 'god-card-text', text: H.emptyHouse(loc.id) || 'Built in your time. Nobody lives here yet.' }));
      this.houseStep9?.(el, loc); // step 9
      return;
    }
    // The network's button first, so it is never below the fold at 720 lines.
    el.append(h('div', { class: 'god-actions god-house-acts' }, button('Village bonds', { cls: 'god-btn god-net-btn', key: 'B', title: 'Who is close to whom in the village (B)', onClick: () => this.openNetwork() })));
    this.houseStep9?.(el, loc); // step 9: with child here, the house's building project
    for (const x of list) el.append(H.isEmpty(x) ? this.emptyBox(x) : this.householdBox(x, live.length > 1));
  },

  // A flame with nobody left under it: who is gone, and where the children went.
  emptyBox(x) {
    const H = this.god.households;
    const box = h('section', { class: 'god-house', 'data-house': x.id });
    box.append(h('p', { class: 'god-card-text', text: `Nobody lives under ${flameWords(x)} now.` }));
    if (x.gone.length) box.append(h('p', { class: 'god-house-gone', text: `Gone: ${x.gone.map((r) => `${shortName(r)}${r.day ? ` (day ${r.day})` : ''}`).join(', ')}` }));
    for (const m of H.momentsOf(x.id, 3).reverse()) box.append(h('p', { class: 'god-moment', text: `Day ${m.day}: ${m.text}` }));
    return box;
  },

  householdBox(x, titled) {
    const H = this.god.households;
    const g = this.game;
    const box = h('section', { class: 'god-house', 'data-house': x.id });
    const st = H.standing(x);
    if (titled) box.append(h('div', { class: 'god-house-name', text: `${x.flame} · ${TENURE_WORDS[x.tenure] || ''}` }));
    box.append(h('div', { class: `god-standing god-standing-${st.replace(/ /g, '-')}`, text: st[0].toUpperCase() + st.slice(1) }));
    if (x.note) box.append(h('p', { class: 'god-card-text god-house-note', text: x.note }));
    const lately = H.momentsOf(x.id, 2);
    if (lately.length) {
      box.append(h('div', { class: 'god-label', text: 'Lately' }));
      for (const m of lately.reverse()) box.append(h('p', { class: 'god-moment', text: `Day ${m.day}: ${m.text}` }, m.thought ? h('small', { text: ` “${m.thought}”${m.by === 'claude' ? ' (Claude)' : ''}` }) : null));
    }
    // Who lives here.
    box.append(h('div', { class: 'god-label', text: 'Who lives here' }));
    const ul = h('ul', { class: 'god-house-people' });
    for (const id of x.members) {
      const e = g.entities.get(id);
      if (!e || e.dead) continue;
      const role = H.roleOf(id);
      const headName = x.head ? shortName(g.entities.get(x.head) || { id: x.head }) : x.headKin;
      const bits = [role === 'ward' && headName ? `under ${headName}'s flame` : ROLE_WORDS[role] || role];
      if (H.isSick(id)) bits.push('sick');
      if (x.sleeps[id] && x.sleeps[id] !== x.house) bits.push(`sleeps at the ${safe(() => g.locations.get(x.sleeps[id])?.name, x.sleeps[id]).replace(/^The /, '').toLowerCase()}`);
      ul.append(h('li', {}, button(e.name, { cls: 'god-link', onClick: () => this.openPerson(e) }), h('span', { class: 'god-house-role', text: ` · ${bits.join(', ')}` })));
    }
    for (const k of x.kin) ul.append(h('li', { class: 'god-house-kin', text: k }));
    box.append(ul);
    if (x.gone.length) box.append(h('p', { class: 'god-house-gone', text: `Gone: ${x.gone.map((r) => `${shortName(r)}${r.day ? ` (day ${r.day})` : ''}`).join(', ')}` }));
    // The larder and purse.
    const s0 = x.store;
    const fd = H.foodDays(x);
    box.append(h('div', { class: 'god-label', text: 'Purse and larder' }));
    box.append(h('dl', { class: 'god-facts god-house-store' },
      h('dt', { text: 'Purse' }), h('dd', { text: `${Math.floor(s0.coin)} coin` }),
      h('dt', { text: 'Larder' }), h('dd', { text: `food for ${Math.floor(fd)} day${Math.floor(fd) === 1 ? '' : 's'}` }),
      h('dt', { text: 'Firewood' }), h('dd', { text: `${Math.floor(s0.firewood)} day${Math.floor(s0.firewood) === 1 ? '' : 's'}` }),
      h('dt', { text: 'The house' }), h('dd', { text: repairWord(s0.repair) }),
      s0.things.length || s0.tools.length ? h('dt', { text: 'Keeps' }) : null, s0.things.length || s0.tools.length ? h('dd', { text: [...s0.things, ...s0.tools].slice(0, 4).join('; ') }) : null,
    ));
    const needs = H.needs(x);
    box.append(h('p', { class: `god-house-needs${needs.length ? ' short' : ''}`, text: needs.length ? `Needs: ${needs.map((n) => n.text).join(' · ')}` : 'Needs nothing pressing this week.' }));
    // Family threads.
    const th = H.threads.ofHouse(x.id);
    if (th.length) {
      box.append(h('div', { class: 'god-label', text: 'Family threads' }));
      const tl = h('ul', { class: 'god-threads' });
      for (const t of th) tl.append(h('li', { class: `god-thread god-thread-${t.kind}`, 'data-thread': t.id }, h('b', { text: `${KIND_LABEL[t.kind] || t.kind} · ${this.threadWho(t)} · ${t.stage}` }), h('span', { text: t.kind === 'debt' && t.owed > 0 ? ` (${t.owed} coin): ${t.about}` : `: ${t.about}` })));
      box.append(tl);
    }
    // The bonds inside the house (and the nearest outside it).
    const people = H.members(x);
    if (people.length) {
      box.append(h('div', { class: 'god-label', text: 'Their bonds' }));
      box.append(this.netSvg(this.houseNodes(x), { w: 330, h: 160, small: true }));
    }
    return box;
  },

  threadWho(t) {
    const n = (id) => (id ? shortName(this.game.entities.get(id) || { id }) : '');
    if (t.kind === 'grief') return `${n(t.a)} for ${t.whom || n(t.b)}`;
    if (t.kind === 'debt') return `${n(t.a)} owes ${n(t.b)}`;
    return t.b ? `${n(t.a)} and ${n(t.b)}` : n(t.a);
  },

  // A house's members and the one or two closest people outside it for each.
  houseNodes(x) {
    const H = this.god.households;
    // Everyone under the roof (two flames share the dye-vats), then their nearest outside it.
    const ids = new Set(H.byHouse(x.house).flatMap((y) => H.members(y)).map((e) => e.id));
    for (const id of [...ids]) for (const b of bondsOf(this.god, id, 3)) if (ids.size < 9 && (b.kind === 'kin' || b.kind === 'lover' || Math.abs(b.warmth) >= 60)) ids.add(b.id);
    return [...ids].map((id) => this.game.entities.get(id)).filter(Boolean);
  },

  // ---------------------------------------------------------------- a person's card

  personStep7(el, e) {
    const H = this.god.households;
    if (!H || e.presence) return;
    if (e.dead) return; // the dead have no household now, and their bonds are memories
    const x = H.of(e.id);
    const box = h('section', { class: 'god-person-house' });
    if (x) {
      const role = H.roleOf(e.id);
      const loc = safe(() => this.game.locations.get(x.house));
      const st = H.standing(x);
      const head = x.head && x.head !== e.id ? this.game.entities.get(x.head) : null;
      const headName = head ? shortName(head) : !x.head ? x.headKin : null;
      box.append(h('div', { class: 'god-label', text: 'Household' }));
      const line = h('div', { class: 'god-house-line' }, button(houseTitle(x), { cls: 'god-link god-house-link', title: loc ? `Open ${loc.name}` : '', onClick: () => loc && this.openHouse(loc) }), h('span', { text: ` · ${role === 'ward' && headName ? `under ${headName}'s flame` : ROLE_WORDS[role] || role}${headName && role !== 'ward' ? ` (head: ${headName})` : ''} · ` }), h('span', { class: `god-standing-word god-standing-${st.replace(/ /g, '-')}`, text: st }));
      box.append(line);
      if (H.isSick(e.id)) box.append(h('p', { class: 'god-card-note', text: 'Sick in bed. A healing touch would mend them, if your reach covers their home.' }));
    }
    const bonds = bondsOf(this.god, e.id, 6);
    if (bonds.length) {
      box.append(h('div', { class: 'god-label', text: 'Bonds' }));
      const ul = h('ul', { class: 'god-bonds' });
      for (const b of bonds) {
        const o = this.game.entities.get(b.id);
        if (!o) continue;
        const bar = h('i', { class: 'god-bond-bar' });
        const fill = h('i', { class: `god-bond-fill${b.warmth < 0 ? ' cold' : ''}` });
        fill.style.width = `${Math.min(50, Math.abs(b.warmth) / 2)}%`;
        fill.style.left = b.warmth < 0 ? `${50 - Math.min(50, Math.abs(b.warmth) / 2)}%` : '50%';
        fill.style.background = BOND_COLORS[b.kind] || '#ccc';
        bar.append(fill);
        ul.append(h('li', { class: `god-bond god-bond-${b.kind}`, 'data-id': b.id, title: `${b.label}: warmth ${b.warmth}, trust ${b.trust}` }, button(shortName(o), { cls: 'god-link', onClick: () => this.openPerson(o) }), h('span', { class: 'god-bond-kind', text: b.label || KIND_WORDS[b.kind] }), bar, h('span', { class: 'god-bond-num', text: `${b.warmth > 0 ? '+' : ''}${b.warmth} · trust ${b.trust}` })));
      }
      box.append(ul);
    }
    const th = H.threads.ofPerson(e.id).filter((t) => t.kind !== 'grief' || t.heat > 20);
    if (th.length) box.append(h('p', { class: 'god-person-threads', text: th.slice(0, 2).map((t) => `${KIND_LABEL[t.kind]} (${t.stage}): ${t.about}`).join(' · ') }));
    if (box.childNodes.length) el.append(box);
  },

  openHouse(loc) {
    if (!loc) return;
    this.choose = null;
    this.card = { kind: 'place', loc };
    this.renderCard();
  },

  // ---------------------------------------------------------------- the network

  openNetwork() {
    if (this.netEl) return this.closeNetwork();
    if (this.villEl) this.closeVillage?.(); // step 9: one panel at a time (tester)
    if (this.econEl) this.closeEconomy(); // step 8: one panel at a time (tester, step 8)
    if (this.talkEl) this.closeTalkLog?.(); // fix round 1: the bonds and the talk never stack
    const H = this.god.households;
    if (!H) return;
    const people = this.god.people().filter((e) => !e.dead && !e.presence);
    // Households together round the ring, so families sit side by side.
    const order = [];
    for (const x of H.all()) for (const e of H.members(x)) if (people.includes(e) && !order.includes(e)) order.push(e);
    for (const e of people) if (!order.includes(e)) order.push(e);
    const close = button('', { cls: 'god-close', title: 'Close (Esc)', aria: 'Close', onClick: () => this.closeNetwork() });
    close.append(h('span', { text: '✕' }));
    const legend = h('div', { class: 'god-net-legend' });
    for (const k of ['kin', 'lover', 'friend', 'rival', 'enemy', 'debtor']) {
      const dot = h('i', { class: 'god-dot' });
      dot.style.background = BOND_COLORS[k];
      legend.append(h('span', {}, dot, h('span', { text: KIND_WORDS[k] })));
    }
    const vw = this.game.canvas?.clientWidth || window.innerWidth;
    const vh = this.game.canvas?.clientHeight || window.innerHeight;
    const w = Math.min(860, vw - 80);
    const ht = Math.min(600, vh - 300);
    this.netEl = h('div', { class: 'god-net', role: 'dialog', 'aria-label': 'Village bonds' }, close, h('h2', { class: 'god-card-title', text: 'Who is close to whom' }), h('p', { class: 'god-card-sub', text: 'Lines: how they stand with each other. Thicker is stronger; dashed is cold. Click a name for their card.' }), this.netSvg(order, { w, h: ht }), legend);
    this.el.append(this.netEl);
    this.game.bus?.emit('god_network', { open: true });
  },

  closeNetwork() {
    if (!this.netEl) return;
    this.netEl.remove();
    this.netEl = null;
    this.game.bus?.emit('god_network', { open: false });
  },

  // A ring of people; a line for each pair that matters (the stronger side of the pair).
  netSvg(people, { w = 330, h: ht = 200, small = false } = {}) {
    const svg = s('svg', { class: `god-net-svg${small ? ' small' : ''}`, width: w, height: ht, viewBox: `0 0 ${w} ${ht}`, role: 'img', 'aria-label': 'Bonds' });
    const n = people.length;
    const cx = w / 2;
    const cy = ht / 2;
    const rx = w / 2 - (small ? 46 : 80);
    const ry = ht / 2 - (small ? 22 : 30);
    const pos = new Map();
    people.forEach((e, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      pos.set(e.id, { x: n === 1 ? cx : cx + Math.cos(a) * rx, y: n === 1 ? cy : cy + Math.sin(a) * ry });
    });
    const lines = s('g', { class: 'god-net-lines' });
    let count = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const A = people[i];
        const B = people[j];
        const ab = bondOf(this.god, A.id, B.id);
        const ba = bondOf(this.god, B.id, A.id);
        const b = [ab, ba].filter((x) => x?.kind).sort((x, y) => Math.abs(y.warmth) - Math.abs(x.warmth))[0];
        if (!b) continue;
        if (!small && b.kind === 'neighbour') continue;
        if (!small && b.kind === 'friend' && b.warmth < 65) continue;
        const p = pos.get(A.id);
        const q = pos.get(B.id);
        const cold = b.warmth < 0 || b.kind === 'enemy' || b.kind === 'rival';
        lines.append(s('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, stroke: BOND_COLORS[b.kind] || '#999', 'stroke-width': (0.8 + Math.abs(b.warmth) / 30).toFixed(1), 'stroke-opacity': cold ? 0.85 : 0.6, 'stroke-dasharray': cold ? '5 4' : null, 'data-a': A.id, 'data-b': B.id, 'data-kind': b.kind }));
        count++;
      }
    }
    svg.append(lines);
    const nodes = s('g', { class: 'god-net-nodes' });
    for (const e of people) {
      const p = pos.get(e.id);
      const minor = safe(() => isMinor(this.game, e), false);
      const gEl = s('g', { class: 'god-net-node', 'data-id': e.id, transform: `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`, tabindex: 0 });
      const H = this.god.households;
      const st = H?.of(e.id) ? H.standing(H.of(e.id)) : null;
      gEl.append(s('rect', { x: -26, y: small ? -19 : -24, width: 52, height: small ? 26 : 32, class: 'god-net-hit' })); // a name is easy to click
      gEl.append(s('circle', { r: small ? 5 : 7, class: `god-net-dot${st === 'desperate' || st === 'struggling' ? ' poor' : ''}${e.id === COMPANION_ID ? ' lyra' : ''}${minor ? ' minor' : ''}` }));
      const t = s('text', { y: small ? -8 : -11, 'text-anchor': 'middle', class: 'god-net-name' });
      t.textContent = shortName(e);
      gEl.append(t);
      gEl.addEventListener('click', () => {
        this.closeNetwork();
        this.openPerson(e);
      });
      nodes.append(gEl);
    }
    svg.append(nodes);
    svg.dataset.lines = String(count);
    return svg;
  },
};

export { clear };
