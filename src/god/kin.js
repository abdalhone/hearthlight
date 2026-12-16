// The relationship network the god sees (god game, step 7; DESIGN §49.3). It stands on the
// village's own directed bond graph (`village.bonds`, src/ai/social/bonds.js, seeded from
// LORE §6's relationship map, drifting with talk, favours and rumours), and names each bond the
// way a family would: kin, lover, friend, rival, enemy, debtor, neighbour. Warmth is the bond's
// affinity (-100..100), trust its trust (0..100).
//
//   bondOf(god, a, b)        { warmth, trust, tags, kind, label } (how a stands toward b) | null
//   adjust(god, a, b, d, why) warmth / trust changes (Lyra's own side is her mind's: untouched)
//   bondsOf(god, id, n)      the people who matter to id, closest first: [{ id, ...bond }]
//   confidants(god, id)      who id would tell a secret: their backstory's trusted, then kin
//                            and friends they trust; never an enemy, the dead, or a child
//   mourners(god, id)        who grieves id: kin and the dearest friends
//   kinIds(god, id)          family on either side of the bond, and the household's
//
// A bare world (tests) has no village: a Bonds of its own, seeded the same way, stands in.

import { Bonds } from '../ai/social/bonds.js';
import { FAMILY_TAGS } from '../ai/social/bonds_data.js';
import { COMPANION_ID } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { backstoryOf } from './backstories.js';

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export const KINDS = Object.freeze(['kin', 'lover', 'friend', 'rival', 'enemy', 'debtor', 'neighbour']);
export const KIND_WORDS = Object.freeze({ kin: 'kin', lover: 'love', friend: 'friend', rival: 'rival', enemy: 'enemy', debtor: 'debt', neighbour: 'neighbour' });
const LABELS = Object.freeze({ spouse: 'spouse', partner: 'partner', parent: 'parent', child: 'child', ward: 'under their flame', sibling: 'sibling', family: 'family', crush: 'sweet on', mentor: 'teacher', apprentice: 'apprentice', friend: 'friend', rival: 'rival', grudge: 'grudge', enemy: 'enemy', lover: 'lover', debtor: 'owes', creditor: 'is owed by' });
export const ENEMY_AT = -40;
export const CLOSE_AT = 55;

// The village's bond graph, or a stand-in of the household's own.
export function graph(god) {
  const v = god?.game?.village;
  if (v?.bonds?.get && v?.bonds?.adjust) return v.bonds;
  const H = god?.households;
  if (H) return (H._bonds ||= new Bonds());
  return (god._kinBonds ||= new Bonds());
}

function raw(god, a, b) {
  if (!a || !b || a === b) return null;
  const v = god?.game?.village;
  if (typeof v?.bond === 'function' && v?.bonds?.get) return safe(() => v.bond(a, b), null);
  return graph(god).get(a, b);
}

export function bondOf(god, a, b) {
  const r = raw(god, a, b);
  if (!r) return null;
  const back = raw(god, b, a);
  const tags = r.tags || [];
  const both = new Set([...tags, ...(back?.tags || [])]);
  const H = god?.households;
  const debt = H?.debtBetween?.(a, b) || null;
  let kind = null;
  let label = '';
  const fam = tags.find((t) => FAMILY_TAGS.has(t) && t !== 'partner') || (back?.tags || []).find((t) => FAMILY_TAGS.has(t) && t !== 'partner');
  if (both.has('spouse') || both.has('partner') || both.has('lover')) {
    kind = both.has('spouse') ? 'kin' : 'lover';
    label = both.has('spouse') ? 'spouse' : 'partner';
  } else if (fam) {
    kind = 'kin';
    label = LABELS[tags.find((t) => FAMILY_TAGS.has(t)) || 'family'] || 'family';
  } else if (r.affinity <= ENEMY_AT || tags.includes('enemy')) {
    kind = 'enemy';
    label = 'enemy';
  } else if (tags.includes('crush')) {
    kind = 'lover';
    label = 'sweet on';
  } else if (tags.includes('rival') || tags.includes('grudge')) {
    kind = 'rival';
    label = tags.includes('grudge') ? 'grudge' : 'rival';
  } else if (debt) {
    kind = 'debtor';
    label = debt.from === a ? 'owes' : 'is owed by';
  } else if (tags.includes('friend') || tags.includes('mentor') || tags.includes('apprentice') || r.affinity >= CLOSE_AT) {
    kind = 'friend';
    label = LABELS[tags.find((t) => t === 'mentor' || t === 'apprentice') || 'friend'];
  } else if (H?.neighbours?.(a, b)) {
    kind = 'neighbour';
    label = 'neighbour';
  }
  if (both.has('crush') && kind === 'kin') label = label || 'kin';
  return { warmth: Math.round(r.affinity), trust: Math.round(r.trust), tags: [...tags], kind, label: label || kind || '', note: r.note || '' };
}

// Warmth and trust move with what happens. Lyra's own side is her mind's (she lives for herself).
export function adjust(god, a, b, d = {}, why = '') {
  if (!a || !b || a === b) return {}; // fix round 1: Lyra's bonds move as anyone's
  const ch = {};
  if (Number.isFinite(d.warmth) && d.warmth) ch.affinity = d.warmth;
  if (Number.isFinite(d.trust) && d.trust) ch.trust = d.trust;
  if (!Object.keys(ch).length) return {};
  const v = god?.game?.village;
  const out = typeof v?.adjustBond === 'function' && v?.bonds?.adjust ? safe(() => v.adjustBond(a, b, ch, why), {}) : graph(god).adjust(a, b, ch, why);
  if (out && Object.keys(out).length) {
    if (god?._confCache) god._confCache.t = -1;
    god?.game?.bus?.emit?.('god_bond', { a, b, changes: out, why });
  }
  return out || {};
}

export function setTag(god, a, b, tag, on = true) {
  if (!a || !b || a === b) return;
  const v = god?.game?.village;
  const B = v?.bonds?.setTag ? v.bonds : graph(god);
  safe(() => B.setTag(a, b, tag, on));
}

function people(god) {
  return safe(() => god.people(), []) || [];
}

function alive(e) {
  return !!e && !e.dead && !e.removed;
}

// Who matters to id, closest first (kin first, then by how strongly they feel either way).
export function bondsOf(god, id, n = 8) {
  const out = [];
  for (const o of people(god)) {
    if (o.id === id || o.presence || !alive(o)) continue;
    const b = bondOf(god, id, o.id);
    if (!b?.kind) continue;
    out.push({ id: o.id, ...b });
  }
  // Kin and love first; then whoever they feel most strongly about, and those at odds or in debt
  // are never crowded out by mild friends.
  const rank = (b) => (b.kind === 'kin' ? 300 : b.kind === 'lover' ? 250 : b.kind === 'enemy' ? 90 : b.kind === 'rival' || b.kind === 'debtor' ? 45 : 0) + Math.abs(b.warmth) + b.trust / 4;
  return out.sort((x, y) => rank(y) - rank(x)).slice(0, n);
}

// Family on either side of the bond, and those under the same flame.
export function kinIds(god, id) {
  const out = new Set();
  if (!id) return out;
  const e = god?.game?.entities?.get?.(id);
  const fam = e?.profile?.family || {};
  for (const k of ['child', 'spouse', 'parent', 'sibling', 'ward']) for (const x of fam[k] || []) out.add(x);
  for (const o of people(god)) {
    if (o.id === id) continue;
    if (safe(() => o.isKinOf?.(id), false)) out.add(o.id);
    const b = bondOf(god, id, o.id);
    if (b?.kind === 'kin' || b?.label === 'spouse' || b?.label === 'partner') out.add(o.id);
  }
  const H = god?.households;
  const hh = H?.of?.(id);
  if (hh) for (const m of hh.members) if (m !== id) out.add(m);
  out.delete(id);
  return out;
}

// Who id would tell a secret to, most trusted first: their backstory's few (unless the bond has
// soured to enmity), then kin and friends they trust. Never a child, never the dead.
export function confidants(god, id, n = 4) {
  // Asked every world step by the warnings' tellers: one look a game second is enough.
  const now = Math.floor(god?.game?.clock?.t ?? 0);
  const C = (god._confCache ||= { t: -1, m: new Map() });
  if (C.t !== now) {
    C.t = now;
    C.m.clear();
  }
  const key = `${id}|${n}`;
  if (C.m.has(key)) return C.m.get(key).slice();
  const out = confidantsNow(god, id, n);
  C.m.set(key, out);
  return out.slice();
}

function confidantsNow(god, id, n) {
  const g = god?.game;
  const own = backstoryOf(id)?.trusts || [];
  const score = new Map();
  for (const t of own) score.set(t, 200);
  for (const o of people(god)) {
    if (o.id === id || !alive(o) || o.presence) continue;
    const b = bondOf(god, id, o.id);
    if (!b) continue;
    if (b.warmth <= ENEMY_AT + 10 || b.trust < 35) {
      score.delete(o.id); // a soured bond is not told, whatever the old trust was
      continue;
    }
    const s = (score.get(o.id) || 0) + b.trust + b.warmth / 2 + (b.kind === 'kin' || b.kind === 'lover' ? 25 : 0);
    if (score.has(o.id) || (b.trust >= 75 && b.warmth >= 45)) score.set(o.id, s);
  }
  return [...score.entries()]
    .filter(([tid]) => {
      const e = g?.entities?.get?.(tid);
      return !e || (alive(e) && !safe(() => isMinor(g, e), false));
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([tid]) => tid);
}

// Who grieves id: kin, a lover, and friends who held them dear.
export function mourners(god, id) {
  const out = new Set(kinIds(god, id));
  for (const o of people(god)) {
    if (o.id === id || !alive(o)) continue;
    const b = bondOf(god, o.id, id);
    if (b && (b.kind === 'lover' || b.warmth >= 65 || b.tags.includes('apprentice') || b.tags.includes('mentor'))) out.add(o.id);
  }
  return out;
}

// How id stands toward someone else, as a number for the old choices (-1..1).
export function warmth(god, a, b) {
  const r = raw(god, a, b);
  return r ? r.affinity / 100 : 0;
}
