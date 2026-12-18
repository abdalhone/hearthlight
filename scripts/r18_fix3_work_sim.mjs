// Fix round 3 (DESIGN §56.3): every worker over 10 game days. The god's village systems run by the
// clock (households, economy, births, building, growth) on a fresh world with its real trees.
// For each worker and day: what they did (the work done, where), or why they did not work.
//   node scripts/r18_fix3_work_sim.mjs [days=10] [seed=1] [--md]
import { village, day } from './r18_step9_sim.mjs';
import { TRADES, PLACES, GOODS } from '../src/god/economy_data.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const DAYS = Number(args[0]) || 10;
const SEED = Number(args[1]) || 1;
const MD = process.argv.includes('--md');

export function simulate(days = DAYS, seed = SEED) {
  const g = village({ seed });
  const E = g.god.economy;
  const Bu = g.god.building;
  const rows = {}; // id -> [{ day, did, units, where, idle, why }]
  const ids = Object.keys(TRADES);
  for (const b of ['builders']) rows[b] = [];
  for (const id of ids) rows[id] = [];
  // A house going up from day 1 (the Reeds want a roof of their own), so the builders are measured too.
  const done = (P) => (P.state === 'done' ? P.stages.length : (P.si || 0) + Math.min(1, (P.progress || 0) / Math.max(0.01, P.need?.work?.[P.si || 0] || 1)));
  for (let d = 0; d < days; d++) {
    if (d === 0) {
      Object.assign(g.god.households.get('reed').store, { coin: 200, food: 40 });
      Bu.hooks.propose('shed', { for: 'reed', by: 'tobias', why: 'a shed for the plough' });
    }
    const before = Object.fromEntries(Bu.projects.map((P) => [P.n, done(P)]));
    day(g);
    for (const id of ids) {
      const j = E.jobs.get(id);
      const T = E.tradeOf(id);
      const r = { day: g.clock.day, units: 0, unit: '', where: '', idle: false, why: '', state: j?.state || 'none' };
      if (!j) {
        r.idle = true;
        r.why = 'no work planned';
      } else if (j.state === 'off' && j.why === 'building') {
        // Off their trade for the day because they are building (the builders' row measures it).
        const P = Bu.projectOf?.(id) || Bu.projects.find((Q) => Q.builders?.includes(id));
        r.units = 'b';
        r.unit = 'building';
        r.where = P ? `building ${P.kind} #${P.n}` : 'building';
      } else if (j.state === 'off') {
        r.idle = true;
        r.why = j.why;
      } else {
        const works = j.steps.filter((s) => (s.k === 'work' || s.k === 'keep' || s.k === 'fetch') && s.entered && !s.skipped);
        const places = [...new Set(works.map((s) => (s.place ? PLACES[s.place]?.name : s.at) || T?.where).filter(Boolean))];
        r.where = places.join(' → ');
        if (j.trees?.length) {
          r.units = j.trees.length;
          r.unit = 'trees felled';
        } else if (j.sold?.n) {
          r.units = j.sold.n;
          r.unit = `${GOODS[j.sold.good]?.word || j.sold.good} sold`;
        } else if (T?.kind === 'wage' || T?.kind === 'keep') {
          const h = works.reduce((a, s) => a + Math.max(0, s.to - s.from), 0);
          r.units = Math.round(h * 10) / 10;
          r.unit = T.kind === 'keep' ? 'hours keeping the shop' : 'hours on duty';
        } else if (j.carry?.n) {
          r.units = j.carry.n;
          r.unit = 'goods carried';
        }
        if (j.earned) r.coin = j.earned;
        if (!(r.units > 0) && r.units !== 'b') {
          r.idle = true;
          r.why = j.fail ? `${j.fail.cause}: ${j.fail.text}${j.thought ? ` → ${j.thought.choice}` : ''}` : j.state;
        } else if (j.fail && !j.fail.decision) r.note = `${j.fail.cause} → ${j.thought?.choice || '?'}`;
      }
      rows[id].push(r);
    }
    // The step-9 builders: progress on any project today, and who worked on it.
    const moved = Bu.projects.filter((P) => done(P) > (before[P.n] ?? 0));
    const prog = moved.map((P) => `${P.kind} #${P.n}: ${P.stage} (${P.builders.map((b) => g.entities.get(b)?.name?.split(' ')[0] || b).join(', ')})`);
    const units = Math.round(moved.reduce((a, P) => a + done(P) - (before[P.n] ?? 0), 0) * 100) / 100;
    const stuck = Bu.projects.filter((P) => P.state !== 'done' && P.state !== 'abandoned' && !(done(P) > (before[P.n] ?? 0))).map((P) => `#${P.n} ${P.state}${P.fail ? ` (${P.fail.cause || P.fail})` : ''}`);
    rows.builders.push({ day: g.clock.day, units, unit: 'stages of building done', where: prog.join(', '), idle: !moved.length && Bu.projects.some((P) => P.state !== 'done' && P.state !== 'abandoned'), why: stuck.join(', ') || 'nothing to build' });
  }
  return { g, rows };
}

function name(g, id) {
  return id === 'builders' ? 'builders (step 9)' : g.entities.get(id)?.name || id;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { g, rows } = simulate();
  const days = rows.oswin.map((r) => r.day);
  if (MD) {
    console.log(`| Worker | Trade | ${days.map((d) => `Day ${d}`).join(' | ')} | Idle days (why) |`);
    console.log(`|---|---|${days.map(() => '---').join('|')}|---|`);
  }
  for (const [id, rs] of Object.entries(rows)) {
    const T = TRADES[id];
    const cells = rs.map((r) => (r.idle ? `idle` : r.units === 'b' ? 'built' : `${r.units}${r.where && id === 'oswin' ? ` (${r.where.replace(/^the /, '')})` : ''}`));
    const idle = rs.filter((r) => r.idle).map((r) => `day ${r.day}: ${r.why}`);
    if (MD) console.log(`| ${name(g, id)} | ${T?.trade || 'building'}${rs[0]?.unit ? ` (${rs.find((r) => r.unit)?.unit || ''})` : ''} | ${cells.join(' | ')} | ${idle.join('; ') || 'none'} |`);
    else console.log(`${name(g, id).padEnd(22)} ${cells.join('  ')}   ${idle.join('; ')}`);
  }
}
