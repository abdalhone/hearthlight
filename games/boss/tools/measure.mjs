// Robot players play whole runs.  node games/boss/tools/measure.mjs [runs]
import { createNight } from '../src/sim.js';
import { newRun, offer, take } from '../src/run.js';
import { autoBuild, createBot } from '../src/bots.js';
import { createRng } from '../src/rng.js';

export function playNight(run, style, seed) {
  const sim = createNight(run, { seed, weird: !!process.env.WEIRD });
  const rng = createRng(seed ^ 0x5bd1);
  const bot = createBot(style, rng);
  while (!sim.over && sim.t < 400) {
    sim.step(1 / 60, bot(sim, 1 / 60));
    sim.events.length = 0;
  }
  if (!sim.over) sim.over = 'fell';
  return sim;
}
export function playRun(style, seed, { cards = 'same', max = Number(process.env.MAX) || 40 } = {}) {
  const run = newRun(seed);
  const rng = createRng(seed + 99);
  const log = [];
  while (run.night <= max) {
    const n = run.night;
    const sim = playNight(run, style, seed * 131 + n);
    const r = sim.finish();
    log.push({ n, left: sim.boss.hp / run.maxHp, t: sim.t, size: r.stats.size, kills: r.stats.kills, escaped: r.stats.escaped, over: sim.over, town: { ...run.town } });
    if (sim.over === 'fell') break;
    const c = offer(run, rng);
    // 'health': only thicker bones (so nothing is ever changed or forgotten)
    if (cards === 'health') run.maxHp += 70;
    if (cards !== 'health') take(run, (c.find((x) => x.id.startsWith('new')) || c[rng.int(c.length)]).id);
    if (cards === 'build') autoBuild(run, rng);
  }
  return { run, log };
}
const avg = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
if (process.argv[1]?.endsWith('measure.mjs')) {
  // each robot in its own process, so it is quick
  const N = Number(process.argv[2]) || 40;
  const { execFile } = await import('node:child_process');
  const KINDS = process.argv[3] ? ['build'] : ['health', 'same', 'build']; // (`measure.mjs 20 build`: only that; WEIRD=1: with the weird powers, as people play it)
  const STYLES = ['sweep', 'slam', 'casual', 'mix', 'fakes'];
  if (!process.argv[3] || process.argv[3] === 'build') {
    const one = (style, cards) => new Promise((res) => execFile(process.execPath, [process.argv[1], N, style, cards], (e, o) => res(o || String(e))));
    const jobs = KINDS.flatMap((c) => STYLES.map((s) => ({ c, s, p: one(s, c) })));
    for (const c of KINDS) {
      console.log(`\n${c === 'build' ? 'cards at random, and all gold spent in the hall at random' : c === 'same' ? 'cards: one of the three at random, no gold spent' : 'cards: only health, so nothing is ever changed or forgotten'} (${N} runs each)`);
      for (const j of jobs.filter((x) => x.c === c)) process.stdout.write(await j.p);
    }
  } else {
    const [, , , style, cards] = process.argv;
    const runs = Array.from({ length: N }, (_, i) => playRun(style, i + 1, { cards }));
    const nights = runs.map((r) => r.log.length).sort((a, b) => a - b);
    const at = (n, f) => avg(runs.map((r) => r.log[n - 1]).filter(Boolean).map(f));
    const some = (n) => runs.some((r) => r.log[n - 1]);
    const all = runs.flatMap((r) => r.log);
    console.log(`${style.padEnd(6)} falls on night ${avg(nights).toFixed(1)} (${nights[0]} to ${nights[N - 1]}) | health left, nights 1-8: ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (some(n) ? `${Math.round(at(n, (x) => x.left) * 100)}%` : '-')).join(' ')} | seconds n1 ${at(1, (x) => x.t).toFixed(0)}, n5 ${some(5) ? at(5, (x) => x.t).toFixed(0) : '-'} | best known after n1 n3 n5: ${[1, 3, 5].map((n) => (some(n) ? `${Math.round(at(n, (x) => Math.max(...Object.values(x.town))) * 100)}%` : '-')).join(' ')} | escape a night ${avg(all.map((x) => x.escaped)).toFixed(1)}`);
  }
}
