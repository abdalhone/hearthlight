// Step 9's numbers (DESIGN §52.5): the village at 10, 30 and 60 in-game days, with a god who
// does little and one who blesses a lot. A fast simulation: the god's village systems run by
// the clock (households, economy, births, building, growth), without drawing or walking.
//   node scripts/r18_step9_sim.mjs [days=60] [runs=3]
import { makeGame } from './stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { MORE_PROFILES } from '../src/entities/npc_data_more.js';
import { God } from '../src/god/god.js';

export function village({ seed = 1, provider = null, hour = 5, fresh = true } = {}) {
  const g = makeGame({ hour, seed, fresh });
  g.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => provider } };
  g.ui = { toast() {} };
  g.village = { rumors: { list: [] }, addRumor: () => null };
  g.god = new God(g);
  for (const p of [...NPC_PROFILES, ...MORE_PROFILES]) {
    if (g.entities.get(p.id)) continue;
    const e = g.entities.add(new NPC(g, p, { x: 80 * 16, y: 62 * 16 }));
    e.state = 'idle';
  }
  g.god.begin({ loaded: false });
  let s = seed * 9301 + 49297;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (const k of ['households', 'births', 'building', 'growth']) g.god[k].rand = rand;
  g.god.economy.forcePack = -1;
  g.god.economy.packOut = function (day = this.today) { return this.forcePack === day; };
  return g;
}

// Run the village's systems from `from` to `to` hours of today (half-hour steps).
export function hours(g, from, to, step = 0.5) {
  const G = g.god;
  for (let h = from; h <= to + 1e-9; h += step) {
    g.clock.hour = h;
    G.economy.update(0.6);
    G.households.update(1.1);
    G.births.update(1.1);
    G.building.update(1.1);
    G.growth.update(1.1);
    G.minds.pump();
  }
}

export function day(g, acts = null) {
  g.clock.day++;
  g.clock.hour = 5.5;
  hours(g, 5.5, 22);
  if (acts) acts(g);
}

// A god who blesses a lot: the fields blessed every third day, a healing touch on every mother
// with child and every couple hoping, strength on a builder, the stones' offerings taken.
export function blessing(g) {
  const G = g.god;
  if (g.clock.day % 3 === 0) {
    const pl = G.economy.places.reed_field;
    if (pl) pl.blessed = g.clock.day + 3;
    G.economy.stock.food += 20;
  }
  for (const c of G.births.couples()) {
    G.births.bless(c.a, 'touch');
  }
  for (const o of G.offerings.waiting()) G.offerings.accept(o.n);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const days = Number(process.argv[2] || 60);
  const runs = Number(process.argv[3] || 3);
  for (const mode of ['little', 'blessing']) {
    const rows = [];
    for (let r = 1; r <= runs; r++) {
      const g = village({ seed: r });
      const at = {};
      const t0 = Date.now();
      for (let d = 1; d <= days; d++) {
        day(g, mode === 'blessing' ? blessing : null);
        if ([10, 30, 60].includes(d)) {
          const G = g.god;
          const c = G.growth.census();
          at[d] = { pop: c.pop, kids: c.kids, babies: c.babies, bg: c.bg, houses: c.houses, flames: c.flames, built: c.built, births: G.births.log.length, deaths: G.growth.events.filter((x) => x.kind === 'death').length, arrived: G.growth.events.filter((x) => x.kind === 'arrived').length, left: G.growth.events.filter((x) => x.kind === 'left').length, projects: G.building.projects.filter((P) => P.state === 'done').length + '/' + G.building.projects.length, preg: G.births.preg.filter((p) => !p.done).length };
        }
      }
      rows.push({ run: r, ms: Date.now() - t0, ...at });
    }
    console.log(`\n== a god who ${mode === 'little' ? 'does little' : 'blesses a lot'} ==`);
    for (const row of rows) {
      console.log(`run ${row.run} (${row.ms} ms)`);
      for (const d of [10, 30, 60]) if (row[d]) console.log(`  day ${d}:`, JSON.stringify(row[d]));
    }
  }
}
