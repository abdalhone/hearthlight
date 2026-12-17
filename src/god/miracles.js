// Miracles of the god's own (god game, step 3; DESIGN §45.4). Rarely, at the last level of
// power, the god can make a power that is in no book: composed from the Weave's own parts
// (a shape, one or two essences, up to two twists), given a name and a look (a colour and a
// glyph), then given in a share like any other power. It is rare: it needs MIRACLE_LEVEL, it
// costs MIRACLE_COST might, and one can be made only every MIRACLE_DAYS days. People who see
// it used are struck by it (faith and fear, once each) and it is news.
//
//   MIRACLE_SHAPES / MIRACLE_TWISTS / MIRACLE_COLORS / MIRACLE_GLYPHS   the parts on offer
//   Miracles                god.miracles
//     check()               -> { ok, reason, days? }  (level, might, cooldown, how many)
//     compose(o)            o: { name, shape, essences, twists, color, glyph } -> { ok, reason, power }
//     list                  the god's own powers (saved; registered again on load)

import { validateWeave, compileWeave } from '../magic/compile.js';
import { essenceIds } from '../magic/essences.js';
import { registerPower, powerOf } from './powers.js';
import { AWE, FEAR } from './reactions.js';
import { shortName } from './names.js';

export const MIRACLE_LEVEL = 5;
export const MIRACLE_COST = 60;
export const MIRACLE_DAYS = 3;
export const MAX_MIRACLES = 6;
export const MIRACLE_SHAPES = Object.freeze(['bolt', 'beam', 'nova', 'orb', 'rain', 'blast', 'throw', 'bind', 'ward']);
export const MIRACLE_TWISTS = Object.freeze(['multishot', 'split', 'pierce', 'bounce', 'chain', 'homing', 'echo', 'big', 'burst', 'linger', 'swift']);
export const MIRACLE_COLORS = Object.freeze(['#f2d36b', '#ff6fa8', '#6fe3ff', '#b48cff', '#7dff9a', '#ff8a3d', '#e8f0ff', '#ff4b4b']);
export const MIRACLE_GLYPHS = Object.freeze(['✶', '☽', '✦', '◈', '☉', '❂', '△', '◎']);
export const SEEN_FAITH = 8;
export const SEEN_FEAR = 6;

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export function miracleEssences() {
  return safe(() => essenceIds(), ['raw', 'fire', 'storm', 'frost', 'light', 'dark', 'nature']).filter((e) => e !== 'song');
}

// A name is letters (any alphabet), with spaces, ' and - between (tester, step 3: "!!" and an
// emoji passed as names).
function cleanName(s) {
  return String(s || '').replace(/[^\p{L}\p{M}' -]/gu, '').replace(/\s+/g, ' ').replace(/^[' -]+|[' -]+$/g, '').slice(0, 24);
}

function letters(s) {
  return (String(s).match(/\p{L}/gu) || []).length;
}

function nameKey(s) {
  return String(s).toLowerCase().replace(/[^\p{L}]/gu, '');
}

// Fix round 1, item 11 (DESIGN §51.11; the author: "the naming of the skills I was making as the
// stranger should be the same system of naming when I make miracles"): a miracle is named the way
// the Spellbook names a weave (magic/naming.js through the compiler: "[twist] [essence] [shape]",
// "Piercing Solar Beam"); no free text. Two that would share a name take II, III.
const NUMERALS = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII'];
export function weaveNameOf(o = {}) {
  const plan = safe(() => compileWeave({ shape: o.shape, essences: (o.essences || []).filter(Boolean), twists: (o.twists || []).filter(Boolean) }, { maxEssences: 2, maxTwists: 2 }), null);
  return plan && plan.ok !== false && plan.autoName ? plan.autoName : null;
}

export class Miracles {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.list = []; // { id, name, shape, essences, twists, color, glyph, day }
    this.lastDay = -99;
    this.seen = {}; // `${powerId}:${personId}` -> 1
    this.newsDay = {}; // powerId -> day it was last news
    this._listening = false;
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    this.game.bus?.on('god_gift_used', (p) => {
      const pw = powerOf(p?.power);
      if (!pw?.miracle) return;
      const by = this.game.entities.get(p.id);
      if (by) this.witness(by, pw);
    });
  }

  daysLeft() {
    const day = this.game.clock?.day ?? 1;
    return Math.max(0, this.lastDay + MIRACLE_DAYS - day);
  }

  check() {
    const lv = this.god.levels;
    if (lv.level < MIRACLE_LEVEL) return { ok: false, reason: 'level', need: MIRACLE_LEVEL };
    if (this.list.length >= MAX_MIRACLES) return { ok: false, reason: 'many' };
    const days = this.daysLeft();
    if (days > 0) return { ok: false, reason: 'cooldown', days };
    if (!lv.canSpend(MIRACLE_COST)) return { ok: false, reason: 'might', cost: MIRACLE_COST };
    return { ok: true };
  }

  // Check a composition without making it -> { ok, reason }.
  // The Weave's name for these parts (numbered if one of the god's own already has it).
  nameFor(o = {}) {
    const base = weaveNameOf(o);
    if (!base) return null;
    for (const n of NUMERALS) if (!this.list.some((m) => nameKey(m.name) === nameKey(base + n))) return base + n;
    return null;
  }

  validate(o = {}) {
    if (!MIRACLE_SHAPES.includes(o.shape)) return { ok: false, reason: 'shape' };
    const ess = [...new Set((o.essences || []).filter(Boolean))];
    const allowed = miracleEssences();
    if (!ess.length || ess.length > 2 || ess.some((e) => !allowed.includes(e))) return { ok: false, reason: 'essences' };
    const tw = [...new Set((o.twists || []).filter(Boolean))];
    if (tw.length > 2 || tw.some((t) => !MIRACLE_TWISTS.includes(t))) return { ok: false, reason: 'twists' };
    if (!MIRACLE_COLORS.includes(o.color)) return { ok: false, reason: 'color' };
    if (!MIRACLE_GLYPHS.includes(o.glyph)) return { ok: false, reason: 'glyph' };
    const v = safe(() => validateWeave({ shape: o.shape, essences: ess, twists: tw }, { maxEssences: 2, maxTwists: 2 }), { ok: false });
    if (!v.ok) return { ok: false, reason: 'weave', detail: v.reason };
    const name = this.nameFor({ shape: o.shape, essences: ess, twists: tw });
    if (!name) return { ok: false, reason: 'name_taken' };
    void letters;
    return { ok: true, def: { name, shape: o.shape, essences: ess, twists: tw, color: o.color, glyph: o.glyph } };
  }

  register(def) {
    const ess = def.essences.join(' and ');
    // Plain words (tester: "a Nova of frost and storm, chain.").
    const TW = { multishot: 'thrown many at once', split: 'that splits', pierce: 'that passes through', bounce: 'that bounces', chain: 'that leaps from one to the next', homing: 'that seeks its mark', echo: 'that strikes twice', big: 'made great', burst: 'that bursts', linger: 'that lingers', swift: 'made swift' };
    const tw = def.twists.length ? `, ${def.twists.map((t) => TW[t] || t).join(' and ')}` : '';
    return registerPower({
      id: def.id,
      name: def.name,
      kind: 'weave',
      fights: def.shape !== 'ward',
      color: def.color,
      glyph: def.glyph,
      miracle: true,
      weave: { shape: def.shape, essences: def.essences, twists: def.twists },
      blurb: `Your own: a ${String(def.shape).toLowerCase()} of ${ess}${tw}. It is in no book; nobody has seen it before.`,
    });
  }

  compose(o = {}) {
    const can = this.check();
    if (!can.ok) return can;
    const v = this.validate(o);
    if (!v.ok) return v;
    const day = this.game.clock?.day ?? 1;
    const slug = v.def.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 16) || 'own';
    const def = { ...v.def, id: `miracle_${this.list.length + 1}_${slug}`, day };
    const power = this.register(def);
    if (!power) return { ok: false, reason: 'weave' };
    this.god.levels.spend(MIRACLE_COST);
    this.list.push(def);
    this.lastDay = day;
    const text = `You made a power of your own: ${def.glyph} ${def.name}. It is in no book.`;
    this.god.log.push({ t: this.game.clock?.t ?? 0, day, id: null, text, kind: 'miracle' });
    safe(() => this.game.ui?.toast?.(text, 'good'));
    this.game.bus?.emit('god_miracle', { id: def.id, name: def.name });
    return { ok: true, power };
  }

  // Someone used it: those near see a thing no one has ever seen (once each), and talk.
  witness(by, pw) {
    const day = this.game.clock?.day ?? 1;
    let n = 0;
    for (const a of this.god.people()) {
      if (a === by || a.dead || a.state === 'sleep' || !this.god.faith.can(a)) continue;
      if (Math.hypot(a.x - by.x, a.y - by.y) > 220) continue;
      const key = `${pw.id}:${a.id}`;
      if (this.seen[key]) continue;
      this.seen[key] = 1;
      n++;
      this.god.faith.add(a, SEEN_FAITH * (AWE.has(a.id) ? 1.3 : FEAR.has(a.id) ? 0.6 : 1), 'miracle');
      this.god.faith.addFear(a, SEEN_FEAR * (FEAR.has(a.id) ? 1.6 : AWE.has(a.id) ? 0.5 : 1));
      const feeling = FEAR.has(a.id) ? 'fear' : AWE.has(a.id) ? 'awe' : 'surprise';
      this.god.minds.think(a, {
        kind: 'miracle',
        about: pw.id,
        feeling,
        offline: { thought: 'That was no weave anyone ever taught. Something new walked into the world just now.', say: feeling === 'fear' ? 'What IS that? What did they do?' : `${pw.glyph || ''} What… what was that light?`.trim() },
        prompt: n <= 2 ? `You just saw ${shortName(by)} use a power nobody has ever seen, called "${pw.name}" by whatever gave it: ${pw.blurb}` : null,
        quiet: n > 3,
      });
      this.game.bus?.emit('god_miracle_seen', { id: a.id, power: pw.id, by: by.id });
    }
    if (n && this.newsDay[pw.id] !== day) {
      this.newsDay[pw.id] = day;
      this.god.gossip?.('god_miracle', by.id, { witnesses: Object.keys(this.seen).filter((k) => k.startsWith(`${pw.id}:`)).map((k) => k.split(':')[1]).slice(0, 8) });
    }
    return n;
  }

  serialize() {
    return { list: this.list, lastDay: this.lastDay, seen: Object.keys(this.seen).slice(-400), newsDay: this.newsDay };
  }

  deserialize(d) {
    this.list = [];
    for (const m of Array.isArray(d?.list) ? d.list : []) {
      if (!m?.id || !String(m.id).startsWith('miracle_')) continue;
      const v = { ...m, essences: Array.isArray(m.essences) ? m.essences : [], twists: Array.isArray(m.twists) ? m.twists : [] };
      if (!MIRACLE_SHAPES.includes(v.shape) || !v.essences.length) continue;
      v.name = cleanName(v.name) || 'Nameless';
      if (!MIRACLE_COLORS.includes(v.color)) v.color = MIRACLE_COLORS[0];
      if (!MIRACLE_GLYPHS.includes(v.glyph)) v.glyph = MIRACLE_GLYPHS[0];
      if (this.register(v) || powerOf(v.id)) this.list.push(v);
    }
    this.lastDay = Number.isFinite(d?.lastDay) ? d.lastDay : -99;
    this.seen = Object.fromEntries((Array.isArray(d?.seen) ? d.seen : []).map((k) => [k, 1]));
    this.newsDay = d?.newsDay && typeof d.newsDay === 'object' ? { ...d.newsDay } : {};
  }
}
