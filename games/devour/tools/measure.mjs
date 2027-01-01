// Robots play whole lives.  node games/devour/tools/measure.mjs [lives] [lands] [minutes]
import { execFile } from 'node:child_process';
import { createSim } from '../src/sim.js';
import { newLife, offerGifts, takeGift } from '../src/life.js';
import { createBot } from '../src/bots.js';
import { createRng } from '../src/rng.js';
const N = Number(process.argv[2]) || 6;
const LANDS = Number(process.argv[3]) || 6;
const MIN = Number(process.argv[4]) || 90;
const one = process.argv[5];
if (!one) {
  const job = (s) => new Promise((res) => execFile(process.execPath, [process.argv[1], N, LANDS, MIN, s], (e, o, er) => res(o + (e ? er : ''))));
  for (const t of await Promise.all([0.3, 0.6, 0.9].map(job))) process.stdout.write(t);
} else {
  const rows = [];
  for (let n = 1; n <= N; n++) {
    const rng = createRng(n * 17);
    const life = newLife();
    const log = [];
    let total = 0;
    while (life.land <= LANDS && total < MIN * 60) {
      let t = 0;
      const d0 = life.deaths;
      for (;;) {
        const sim = createSim(life, { seed: n * 100 + life.deaths });
        const bot = createBot(rng, Number(one));
        while (!sim.over && total + sim.t < MIN * 60) {
          sim.step(1 / 60, bot(sim, 1 / 60));
          sim.events.length = 0;
          while (life.owed) { takeGift(life, offerGifts(life, rng)[0]); sim.refresh(); }
        }
        t += sim.t; total += sim.t;
        if (sim.over === 'next' || total >= MIN * 60) break;
      }
      log.push(`${(t / 60).toFixed(0)}m L${life.lvl} d${life.deaths - d0}`);
      life.land++;
    }
    rows.push(log);
  }
  console.log(`skill ${one}: minutes, level at the end, deaths, per land`);
  for (const l of rows) console.log('  ', l.join(' | '));
}
