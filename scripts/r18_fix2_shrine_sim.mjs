// Fix round 2, item 6 (DESIGN §55.6): with exactly one follower, how many game days until the stones
// stand again? Without the god's ask (a follower at faith 60 starts it), and with it (a follower at
// faith 40, below the bar, asked by "Raise my stones").   node scripts/r18_fix2_shrine_sim.mjs [runs=3]
import { village, day } from './r18_step9_sim.mjs';

export function shrineDays({ seed = 1, ask = false, faith = 60, max = 30 } = {}) {
  const g = village({ seed });
  const G = g.god;
  for (const e of G.people()) Object.assign(G.faith.of(e.id), { faith: 0, stance: 'unaware' });
  const one = g.entities.get('hess');
  Object.assign(G.faith.of('hess'), { faith, stance: 'follower' });
  G.shrineless = true;
  if (G.shrine) G.shrine.broken = true;
  if (ask) G.building.askShrine(one, 'card');
  for (let d = 1; d <= max; d++) {
    day(g);
    if (!G.shrineless) return { days: d, builders: (G.building.projects.find((P) => P.kind === 'shrine')?.builders || []).length };
  }
  return { days: null, state: G.building.projects.find((P) => P.kind === 'shrine')?.state, fail: G.building.projects.find((P) => P.kind === 'shrine')?.fail };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const runs = Number(process.argv[2]) || 3;
  for (const [name, o] of [['no ask, faith 60', {}], ['asked, faith 40', { ask: true, faith: 40 }]]) {
    for (let s = 1; s <= runs; s++) console.log(name, 'seed', s, JSON.stringify(shrineDays({ seed: s, ...o })));
  }
}
