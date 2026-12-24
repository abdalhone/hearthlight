// Fix round 4, item 2 (DESIGN §57.2): warnings rare, and only seekers look for them. The fix-round-2
// village (step 10's systems by the clock, meetings, the Kettle, real conversations, faith, warnings,
// plots and the burning) under three gods (KIND, IDLE, CRUEL: r18_fix2_regard_sim's acts), but with
// nothing forced: the hidden warnings are found only as the game finds them (errands walked: the
// person is set at the spot for the errand's hours; hunts, funerals, the stones). Prints, at days 10
// and 20: mean faith, the hostile, refusals, plotters, the burning, warnings found, who knows one.
//   node scripts/r18_fix4_regard_sim.mjs [days=20] [runs=3] [--md]
// The same file runs on the code before this round (it reads only what both have).
import { village, hours } from './r18_step9_sim.mjs';
import { meetings, kettle } from './r18_step10_sim.mjs';
import { count, acts } from './r18_fix2_regard_sim.mjs';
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

// Errands are walked: whoever has one this hour stands at its spot (then the warnings' own update decides).
function walk(g) {
  const W = g.god.warnings;
  for (const e of g.god.people()) {
    const x = safe(() => W.errandOf(e.id, g.clock.hour));
    if (!x) continue;
    const p = safe(() => W.spotOf(x.warn));
    if (p) {
      e.x = p.x;
      e.y = p.y + 4;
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
  G.warnings.rand = rand;
  G.levels.setLevel(4);
  for (const e of adults(g)) G.faith.of(e.id).faith = 25 + Math.floor(rand() * 20);
  for (const id of ['hess', 'mira', 'bram', 'wenna']) if (g.entities.get(id)) Object.assign(G.faith.of(id), { faith: 70, stance: 'follower' });
  const out = {};
  const home = new Map(G.people().map((e) => [e.id, { x: e.x, y: e.y }]));
  for (let d = 1; d <= days; d++) {
    g.clock.day++;
    const day = g.clock.day;
    for (let h = 6; h <= 22; h += 0.5) {
      g.clock.hour = h;
      g.clock.t = (day - 1) * DAY_SECONDS + h * HOUR;
      if (h === 9 || h === 16) {
        // Nothing forced: the fix-round-2 sim's day-4 find is held off.
        const W = G.warnings;
        const find = W.find;
        if (d === 4) W.find = () => null;
        acts(h === 9 ? kind : kind === 'kind' ? 'kind' : 'none', g, rand, d);
        W.find = find;
      }
      hours(g, h, h, 0.5);
      for (const e of G.people()) {
        const p = home.get(e.id);
        if (p) Object.assign(e, { x: p.x, y: p.y });
      }
      walk(g);
      if (h >= 7 && h < 21) meetings(g, rand);
      if (h === 19) kettle(g, rand);
      G.convo.update(3);
      for (let i = 0; i < 4; i++) safe(() => G.warnings.update(1));
      if (G.seekers) safe(() => G.seekers.update(1));
      for (const k of ['faith', 'betrayal', 'uprising', 'offerings', 'regard']) safe(() => G[k].update(1));
      await new Promise((r) => setImmediate(r));
    }
    if (d === 10 || d === days) {
      const c = count(g);
      const W = G.warnings;
      c.found = Object.keys(W.found).length;
      c.know = adults(g).filter((e) => W.knownCount(e.id)).length;
      c.finders = [...new Set(Object.values(W.found).flatMap((r) => r.finders))].length;
      c.seekers = G.seekers ? G.seekers.list().length : 0;
      c.wary = adults(g).filter((e) => (G.faith.peek(e.id)?.fear || 0) >= 20).length;
      out[d] = c;
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const days = Number(process.argv[2]) || 20;
  const runs = Number(process.argv[3]) || 3;
  const md = process.argv.includes('--md');
  const rows = [];
  for (const kind of ['kind', 'idle', 'cruel']) {
    for (let r = 1; r <= runs; r++) {
      const res = await run(kind, { days, seed: r });
      for (const [d, c] of Object.entries(res)) {
        rows.push({ kind, r, d: Number(d), ...c });
        if (!md) console.log(`${kind.padEnd(5)} seed ${r} day ${String(d).padStart(2)} | people ${c.people} | faith ${c.faith} | hostile ${c.hostile} | refused ${c.refused} | plotters ${c.plotters} | burning ${c.burning ? 'yes' : 'no'} | warnings found ${c.found} (by ${c.finders}) | know one ${c.know} | wary ${c.wary} | seekers ${c.seekers}`);
      }
    }
  }
  if (md) {
    console.log('| God | Day | Faith (mean) | Hostile | Refused | Plotters | Burning | Warnings found | People who know one | Wary (fear 20+) | Seekers |');
    console.log('|---|---|---|---|---|---|---|---|---|---|---|');
    for (const kind of ['kind', 'idle', 'cruel']) for (const d of [10, days]) {
      const rs = rows.filter((x) => x.kind === kind && x.d === d);
      const avg = (k) => (rs.reduce((s, x) => s + x[k], 0) / rs.length).toFixed(1).replace(/\.0$/, '');
      console.log(`| ${kind} | ${d} | ${avg('faith')} | ${avg('hostile')} of ${avg('people')} | ${avg('refused')} | ${avg('plotters')} | ${rs.filter((x) => x.burning).length}/${rs.length} | ${avg('found')} | ${avg('know')} | ${avg('wary')} | ${avg('seekers')} |`);
    }
  }
}
