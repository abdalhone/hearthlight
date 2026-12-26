// Robot players, with no AI: how far does each way of playing get?   node games/floor/tests/robots.mjs [games] [kind…]
import { Game } from '../src/game.js';
import { SPOTS } from '../src/layout.js';
import { makePeople, ITEM_FIELDS, FIELDS, CHORES } from '../src/facts.js';
import { pathToFileURL } from 'node:url';

const DT = 1 / 12;
export function play(kind, seed) {
  const g = new Game({ seed });
  const strangers = makePeople(seed + 5000);
  const r = (() => { let a = seed * 31 + 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  const search = kind === 'searcher' || kind === 'forgetful';
  const reply = (q) => {
    const known = g.known(g.body);
    if (q.type === 'chores') return q.done.length ? `I ${CHORES[q.done[0]].did}` : 'nothing yet';
    if (q.type === 'night') return kind === 'silent' ? 'why do you ask' : q.seen ? `I was in ${g.placeName(q.seen.room)}, I heard a noise` : 'in bed, asleep';
    if (kind === 'silent') return "I don't remember";
    if (kind === 'guesser') return q.type === 'trap' ? (r() < 0.5 ? 'yes, thanks' : 'no, that is not right') : strangers[Math.floor(r() * 5)].facts[q.field].s;
    // from its own notes only; the forgetful one uses them two times out of three
    if (known.includes(q.field) && (kind === 'searcher' || r() < 0.67)) return q.type === 'trap' ? `No. ${q.fact.t}` : q.fact.s;
    return "I don't remember";
  };
  let plan = 0;
  for (let steps = 0; steps < 900000; steps++) {
    if (g.phase === 'over') break;
    if (g.phase === 'enter') { const c = g.alive.slice().sort((a, b) => g.known(b).length - g.known(a).length); g.enter(c[0]); plan = 0; continue; }
    if (g.q) { g.answer(reply(g.q)); if (g.pendingFinal) g.afterFinal(); continue; }
    if (g.phase === 'meeting') { const t = g.others.slice().sort((a, b) => g.others.reduce((s, i) => s + g.susp[i][b] - g.susp[i][a], 0))[0]; g.blame(search && g.others.length > 1 ? t : null); g.closeMeeting(); continue; }
    if (g.canLeave) { g.leaveBody(); continue; }
    if (g.busy) { const b = g.busy; if (b.zone && b.t / b.dur >= b.zone[0] + 0.05) g.releaseUse(); }
    else if (!g.mine.queue.length && !g.others.some((i) => g.actors[i].asking) && ['night', 'morning', 'day'].includes(g.phase) && g.t > 0.5) {
      if (g.phase !== 'night' && g.choresLeft.length) { const u = g.usables().find((x) => x.id === g.choresLeft[0]); if (Math.hypot(u.sx - g.mine.x, u.sz - g.mine.z) < 1) g.startUse(u); else g.goTo(u.sx, u.sz); }
      else if (search && plan < 400) {
        // its own things first, by night or when alone; then those of the next one, at night
        const next = g.others.slice().sort((a, b) => g.known(b).length - g.known(a).length || a - b)[0];
        const want = (p) => SPOTS.find((s) => s.room === g.people[p].room && !ITEM_FIELDS[s.kind].every((f) => g.known(p).includes(f)));
        const late = g.phase === 'night' && g.nightLen - g.t < 11;
        let s = want(g.body);
        if (s && g.phase !== 'night' && g.seers().length) s = null;
        if (!s && g.phase === 'night' && g.t > 10 && !late && g.actors[next].stir < 45) s = want(next);
        if (s) { plan++; g.goTo(s.sx, s.sz, g.spotUse(s)); } else if (g.phase === 'night' && (late || !want(next))) g.goTo(...Object.values((({ sx, sz }) => ({ sx, sz }))(g.usables().find((u) => u.id === 'bed'))), { type: 'bed', id: 'bed', ...g.usables().find((u) => u.id === 'bed') });
      } else if (g.phase === 'night') g.sleepNow();
    }
    g.update(DT);
  }
  return { won: !!g.won, over: g.phase === 'over', bodies: g.stats.bodies, day: g.day, ...g.stats, log: g.blameLog };
}
export function many(kind, n, from = 1) {
  const R = Array.from({ length: n }, (_, i) => play(kind, from + i));
  const avg = (k) => +(R.reduce((s, x) => s + x[k], 0) / n).toFixed(1);
  return { kind, games: n, won: R.filter((x) => x.won).length, caughtInFirstBody: R.filter((x) => !x.won && x.bodies === 1).length, days: avg('day'), bodies: avg('bodies'), right: avg('right'), vague: avg('vague'), wrong: avg('wrong'), accused: avg('accused'), stuck: R.filter((x) => !x.over).length };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = +process.argv[2] || 40;
  const kinds = process.argv.slice(3);
  console.table((kinds.length ? kinds : ['silent', 'guesser', 'forgetful', 'searcher']).map((k) => many(k, n)));
}
