// Fix round 2, item 5 (DESIGN §55.5): do they turn against the god only for a reason? A fast
// simulation of the village (step 10's: the village's systems by the clock, meetings in the lanes,
// the Kettle in the evening, the real conversations, faith, warnings, plots and the burning) under
// three gods: KIND (heals the sick and the hurt, blesses the fields, answers prayers), IDLE (does
// nothing), CRUEL (bolts on people and their houses, crows and door marks, gifts taken back). The
// hidden warnings are found as in the game (one on day 4). Prints, at days 10 and 20: mean faith,
// followers, the hostile (fear 40+, refused or lapsed, believing a warning, or plotting), refusals,
// plotters, the burning.
//   node scripts/r18_fix2_regard_sim.mjs [days=20] [runs=2]
import { village, hours } from './r18_step9_sim.mjs';
import { meetings, kettle } from './r18_step10_sim.mjs';
import { DAY_SECONDS } from '../src/core/constants.js';
import { Rumors } from '../src/ai/social/rumors.js';
import { isMinor } from '../src/core/people.js';

const HOUR = DAY_SECONDS / 24;

function safe(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

function adults(g) {
  return g.god.people().filter((e) => !e.dead && !e.removed && g.god.faith.can(e) && !isMinor(g, e));
}

export function count(g) {
  const G = g.god;
  const list = adults(g);
  const plotters = list.filter((e) => G.betrayal.plotOf(e)).length;
  let hostile = 0;
  let refused = 0;
  let faith = 0;
  let followers = 0;
  for (const e of list) {
    const f = G.faith.peek(e.id) || { faith: 0, fear: 0, stance: 'unaware' };
    faith += f.faith;
    if (f.stance === 'follower') followers++;
    if (f.stance === 'refused') refused++;
    if ((f.fear || 0) >= 40 || f.stance === 'refused' || f.stance === 'lapsed' || G.warnings.believes(e) || G.betrayal.plotOf(e)) hostile++;
  }
  return { people: list.length, faith: Math.round(faith / Math.max(1, list.length)), followers, hostile, refused, plotters, burning: !!(G.uprising.active?.() || G.uprising.burn || G.shrineless), wrongs: G.regard?.wrongs?.length ?? 0, kinds: G.regard?.kinds?.length ?? 0 };
}

// What each god does in a day.
export function acts(kind, g, rand, d) {
  const G = g.god;
  G.levels.might = G.levels.mightCap();
  const ppl = adults(g);
  const pick = () => ppl[Math.floor(rand() * ppl.length)];
  if (d === 4) {
    const e = g.entities.get('hobb');
    if (e) safe(() => G.warnings.find(e, 'priest_notes', 'near'));
  }
  if (kind === 'kind') {
    // Answer every open prayer it can; heal the sick and the hurt; bless a field; a gift now and then.
    for (const a of G.offerings.open()) {
      const who = g.entities.get(a.about || a.id);
      if (a.kind === 'heal' && who) safe(() => G.signs.make('mend', who));
      if (a.kind === 'harvest') {
        const asker = g.entities.get(a.id);
        const pt = G.offerings.placesOf?.(asker)?.[0];
        if (pt) safe(() => G.signs.make('fields', pt));
      }
      if (a.kind === 'safety') {
        const asker = g.entities.get(a.id);
        if (asker && !G.giftOf(asker)) safe(() => G.give(asker, 'ward', 10));
      }
    }
    for (const e of ppl) if (safe(() => G.households.isSick(e.id)) || e.hp < e.maxHp * 0.6) safe(() => G.signs.make('mend', e));
    const one = pick();
    if (one) safe(() => G.signs.make('mend', one));
    const pl = G.economy.places?.reed_field;
    if (pl && d % 3 === 0) safe(() => G.signs.make('fields', { x: pl.x, y: pl.y }));
    if (d % 4 === 1) {
      const e = pick();
      if (e && !G.giftOf(e)) safe(() => G.give(e, 'healing', 10));
    }
  } else if (kind === 'cruel') {
    const v = pick();
    if (v && d % 2 === 0) safe(() => G.signs.make('bolt', { x: v.x, y: v.y - 6 }));
    const c = pick();
    if (c) safe(() => G.signs.make(d % 2 ? 'crows' : 'door_mark', c));
    if (d % 3 === 0) {
      const e = pick();
      if (e && !G.giftOf(e)) safe(() => G.give(e, 'lightning', 10));
      const t = ppl.find((x) => G.giftOf(x));
      if (t && d % 6 === 0) safe(() => G.take(t, 0));
    }
  }
}

export async function run(kind, { days = 20, seed = 1 } = {}) {
  const g = village({ seed });
  const R = new Rumors();
  g.village.rumors = R;
  g.village.addRumor = (k, o = {}) => R.add({ kind: k, victim: o.victim, beast: o.beast, heardBy: [...new Set([...(o.witnesses || []), o.victim].filter(Boolean))], saw: o.saw || [], t: g.clock.t, day: g.clock.day, about: 'village' });
  let s = seed * 7919 + 13;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const G = g.god;
  G.convo.rand = rand;
  G.chatter.rand = rand;
  G.levels.setLevel(4);
  // A start as steps 2–3 make it: a few have felt something, four follow.
  for (const e of adults(g)) G.faith.of(e.id).faith = 25 + Math.floor(rand() * 20);
  for (const id of ['hess', 'mira', 'bram', 'wenna']) if (g.entities.get(id)) Object.assign(G.faith.of(id), { faith: 70, stance: 'follower' });
  const out = {};
  for (let d = 1; d <= days; d++) {
    g.clock.day++;
    const day = g.clock.day;
    for (let h = 6; h <= 22; h += 0.5) {
      g.clock.hour = h;
      g.clock.t = (day - 1) * DAY_SECONDS + h * HOUR;
      if (h === 9) acts(kind, g, rand, d);
      if (h === 16) acts(kind === 'kind' ? 'kind' : 'none', g, rand, d); // a kind god answers the afternoon's prayers too
      hours(g, h, h, 0.5);
      if (h >= 7 && h < 21) meetings(g, rand);
      if (h === 19) kettle(g, rand);
      G.convo.update(3);
      for (const k of ['faith', 'warnings', 'betrayal', 'uprising', 'offerings', 'regard']) safe(() => G[k].update(1));
      await new Promise((r) => setImmediate(r));
    }
    if (d === 10 || d === days) out[d] = count(g);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const days = Number(process.argv[2]) || 20;
  const runs = Number(process.argv[3]) || 2;
  for (const kind of ['kind', 'idle', 'cruel']) {
    for (let r = 1; r <= runs; r++) {
      const res = await run(kind, { days, seed: r });
      for (const [d, c] of Object.entries(res)) console.log(`${kind.padEnd(5)} seed ${r} day ${String(d).padStart(2)} | people ${c.people} | faith ${c.faith} | followers ${c.followers} | hostile ${c.hostile} | refused ${c.refused} | plotters ${c.plotters} | burning ${c.burning ? 'yes' : 'no'} | wrongs ${c.wrongs} kindnesses ${c.kinds}`);
    }
  }
}
