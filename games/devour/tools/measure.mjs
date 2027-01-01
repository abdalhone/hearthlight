// Robots play whole runs, skills side by side.  node games/devour/tools/measure.mjs [runs] [seconds each skill]
import { execFile } from 'node:child_process';
import { createBot } from '../src/bots.js';
import { ROOMS } from '../src/data.js';
import { createRng } from '../src/rng.js';
import { buy, enter, newRun, newSoul, offerScars, takeScar } from '../src/run.js';
import { createSim } from '../src/sim.js';
const N = Number(process.argv[2]) || 12;
const LIMIT = (Number(process.argv[3]) || 45) * 1000;
const one = process.argv[4];
if (!one) {
  const job = (s) => new Promise((res) => execFile(process.execPath, [process.argv[1], N, LIMIT / 1000, s], (e, o, er) => res(o + (e ? er : ''))));
  for (const t of await Promise.all(['0.3', '0.6', '0.9', '1'].map(job))) process.stdout.write(t);
} else {
  const soul = newSoul();
  const end = Date.now() + LIMIT;
  const rows = [];
  const by = {};
  const great = {};
  for (let n = 1; n <= N && Date.now() < end; n++) {
    const rng = createRng(n * 31 + 5);
    const run = newRun(soul, rng);
    const bot = createBot(rng, Number(one));
    let sim;
    for (;;) {
      sim = createSim(run, soul);
      while (!sim.over && sim.t < 420 && Date.now() < end) {
        sim.step(1 / 60, bot(sim, 1 / 60));
        sim.events.length = 0;
        while (run.owed && sim.won) (takeScar(run, offerScars(run, soul, rng)[0]), sim.refresh());
      }
      if (sim.great) (great[sim.great.kind] ||= []).push(`${sim.over === 'next' ? 'won' : sim.over ? 'lost' : 'STUCK'} ${sim.t.toFixed(0)}s`);
      if (sim.over !== 'next' || (run.land === 2 && run.room > ROOMS)) break;
      enter(run, sim.next);
    }
    if (sim.over === 'dead') by[sim.by.kind] = (by[sim.by.kind] || 0) + 1;
    rows.push(`${sim.over === 'next' ? 'WIN' : `${run.land + 1}.${run.room}`}(${(run.time / 60).toFixed(0)}m L${run.lvl})`);
    for (const id of ['tooth', 'flesh', 'lungs', 'cup', 'tooth', 'flesh']) buy(soul, id);
  }
  console.log(`skill ${one}: ${rows.join(' ')}\n   killers ${JSON.stringify(by)}\n   great ${Object.entries(great).map(([k, v]) => `${k}: ${v.join(', ')}`).join(' | ')}`);
}
