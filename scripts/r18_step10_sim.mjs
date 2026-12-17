// Step 10's numbers (DESIGN §53.7): conversations and Claude calls per in-game day, outcomes by
// kind, and no offline line twice in a row for a pair, over a fast simulation. The village's
// systems run by the clock (as step 9's simulation), and people meet by a simple model: every half
// hour each awake person may run into another (kin and neighbours likelier), and in the evening
// a few go to the Ember Kettle. Their meetings go through the real chatter and conversations.
//   node scripts/r18_step10_sim.mjs [days=10] [runs=3] [--claude]
import { village, hours } from './r18_step9_sim.mjs';
import { DAY_SECONDS } from '../src/core/constants.js';
import { Rumors } from '../src/ai/social/rumors.js';

const HOUR = DAY_SECONDS / 24;

// A stand-in Claude that answers at once with the first outcome it is offered and two lines.
export function standIn() {
  const calls = [];
  return {
    calls,
    complete: async (req) => {
      calls.push(req);
      const out = req.schema?.properties?.outcome?.enum || ['none'];
      const who = req.schema?.properties?.lines?.items?.properties?.who?.enum || ['a', 'b'];
      return { lines: [{ who: who[0], say: 'Stand-in words, the first.' }, { who: who[1], say: 'Stand-in words, the second.' }], outcome: out[0] };
    },
  };
}

function awake(g, e) {
  return !!e && !e.dead && !e.removed && g.god.chatter.can({ ...e, state: 'idle', profile: e.profile, id: e.id, x: e.x, y: e.y }) && !(e.profile?.stage === 'baby' || e.profile?.stage === 'small');
}

// One half hour of meetings.
export function meetings(g, rand, { p = 0.15 } = {}) {
  const G = g.god;
  const C = G.chatter;
  const ppl = G.people().filter((e) => awake(g, e));
  const H = G.households;
  for (const a of ppl) {
    if (rand() > p) continue;
    const ha = H.of(a.id);
    const pool = ppl.filter((b) => b !== a);
    if (!pool.length) continue;
    // Kin and neighbours likelier.
    const w = pool.map((b) => (H.of(b.id) === ha ? 3 : H.neighbours?.(a.id, b.id) ? 2 : 1));
    let r = rand() * w.reduce((s, x) => s + x, 0);
    let b = pool[0];
    for (let i = 0; i < pool.length; i++) {
      r -= w[i];
      if (r <= 0) {
        b = pool[i];
        break;
      }
    }
    if (G.convo.inTalk(a) || G.convo.inTalk(b) || G.convo.avoids(a, b)) continue;
    const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
    if (g.clock.t - (C.met[key] ?? -1e9) < 6 * HOUR && !G.convo.urgent(a, b)) continue;
    C.met[key] = g.clock.t;
    C.meet(a, b);
  }
  // The lines are said in turn (the talk's own clock moves on).
  for (let i = 0; i < 40; i++) {
    C.t += 1;
    G.convo.t += 1;
    C.pump();
  }
}

// An evening at the Kettle: a few grown people gather and talk together.
export function kettle(g, rand) {
  const G = g.god;
  const L = g.locations.get('ember_kettle');
  const ppl = G.people().filter((e) => awake(g, e) && !e.profile?.stage?.match?.(/child|youth/));
  const n = 3 + Math.floor(rand() * 3);
  const here = [];
  while (here.length < n && ppl.length) here.push(ppl.splice(Math.floor(rand() * ppl.length), 1)[0]);
  for (const e of here) {
    e.x = L.center.x + (rand() - 0.5) * 32;
    e.y = L.center.y + (rand() - 0.5) * 32;
  }
  return G.convo.scanGroups();
}

// A god who acts: a few followers from the start (as steps 2–3 would make them), and each day a
// doing of its own the village talks about (a gift, a sign, a dream told, an offering kept, a
// miracle); a warning found on day 4; a betrayer brooding from day 6.
export function godActs(g, rand, d) {
  const G = g.god;
  const adults = G.people().filter((e) => G.faith.can(e) && !e.dead);
  if (d === 1) for (const id of ['hess', 'mira', 'bram', 'wenna']) {
    const e = g.entities.get(id);
    if (!e) continue;
    const f = G.faith.of(id);
    f.faith = 70;
    f.stance = 'follower';
  }
  const kinds = ['god_gift', 'god_sign_candles', 'god_dream_told', 'god_offering_kept', 'god_sign_bolt', 'god_miracle', 'god_sign_fields'];
  const who = adults[Math.floor(rand() * adults.length)];
  if (who) G.gossip?.(kinds[d % kinds.length], who.id, { witnesses: [] });
  if (d === 4) {
    const e = g.entities.get('hobb');
    if (e) G.warnings?.find?.(e, 'priest_notes', 'near');
  }
  if (d === 6) {
    const e = g.entities.get('hess');
    if (e && !G.betrayal.plotOf(e)) G.betrayal.force(e, 'brooding');
  }
}

export async function simulate({ days = 10, seed = 1, claude = false, acts = true } = {}) {
  const prov = claude ? standIn() : null;
  const g = village({ seed, provider: prov });
  // The village's own gossip store (the real one), so news passes and bends as in the game.
  const R = new Rumors();
  g.village.rumors = R;
  g.village.addRumor = (kind, o = {}) => R.add({ kind, victim: o.victim, beast: o.beast, heardBy: [...new Set([...(o.witnesses || []), o.victim].filter(Boolean))], saw: o.saw || [], t: g.clock.t, day: g.clock.day, about: 'village' });
  let s = seed * 7919 + 13;
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.god.convo.rand = rand;
  g.god.chatter.rand = rand;
  const perDay = [];
  const pairs = {}; // key -> [lines of each conversation, in order] (offline only)
  const t0 = Date.now();
  g.bus.on('god_conversation', (p) => {
    const c = g.god.convo.byId(p.id);
    if (!c || c.members || c.by !== 'offline') return;
    const key = c.a < c.b ? `${c.a}|${c.b}` : `${c.b}|${c.a}`;
    (pairs[key] ||= []).push(c.lines.map((l) => l.text));
  });
  for (let d = 1; d <= days; d++) {
    g.clock.day++;
    const day = g.clock.day;
    if (acts) godActs(g, rand, d);
    for (let h = 6; h <= 22; h += 0.5) {
      g.clock.hour = h;
      g.clock.t = (day - 1) * DAY_SECONDS + h * HOUR;
      hours(g, h, h, 0.5);
      if (h >= 7 && h < 21) meetings(g, rand);
      if (h === 19) kettle(g, rand);
      g.god.convo.update(3);
      await new Promise((r) => setImmediate(r)); // Claude's answers come back between half hours
    }
    const S = g.god.convo.stats[day] || { convs: 0, groups: 0, claude: 0, byKind: {}, byOutcome: {} };
    const L = g.god.claudeLedger?.day === day ? g.god.claudeLedger : { calls: 0, byKind: {} };
    perDay.push({ day, convs: S.convs, groups: S.groups, claude: L.byKind?.talk || 0, claudeAll: L.calls || 0, byKind: { ...S.byKind }, byOutcome: { ...S.byOutcome }, byTopic: { ...S.byTopic } });
  }
  // No offline line twice in a row for a pair (consecutive conversations share no line).
  const repeats = [];
  for (const [k, list] of Object.entries(pairs)) {
    for (let i = 1; i < list.length; i++) {
      const prev = new Set(list[i - 1]);
      for (const t of list[i]) if (prev.has(t)) repeats.push(`${k}: ${t}`);
    }
  }
  return { g, perDay, repeats, ms: Date.now() - t0, calls: prov?.calls?.length || 0 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const days = Number(process.argv[2] || 10);
  const runs = Number(process.argv[3] || 3);
  const claude = process.argv.includes('--claude');
  const acts = !process.argv.includes('--quiet');
  for (let r = 1; r <= runs; r++) {
    const { perDay, repeats, ms, g } = await simulate({ days, seed: r, claude, acts });
    const tot = { convs: 0, groups: 0, claude: 0, byKind: {} };
    for (const d of perDay) {
      tot.convs += d.convs;
      tot.groups += d.groups;
      tot.claude += d.claude;
      for (const [k, v] of Object.entries(d.byKind)) tot.byKind[k] = (tot.byKind[k] || 0) + v;
    }
    console.log(`run ${r} (${ms} ms, ${claude ? 'stand-in Claude' : 'offline'}): ${days} days, ${tot.convs} conversations (${tot.groups} groups), per day ${perDay.map((d) => d.convs).join(' ')}; Claude calls per day ${perDay.map((d) => d.claude).join(' ')} (max ${Math.max(...perDay.map((d) => d.claude))}); repeats ${repeats.length}`);
    console.log('  outcomes by kind:', JSON.stringify(tot.byKind));
    const byO = {};
    for (const d of perDay) for (const [k, v] of Object.entries(d.byOutcome)) byO[k] = (byO[k] || 0) + v;
    console.log('  outcomes:', JSON.stringify(byO));
    const byT = {};
    for (const d of perDay) for (const [k, v] of Object.entries(d.byTopic || {})) byT[k] = (byT[k] || 0) + v;
    console.log('  topics:', JSON.stringify(byT));
    const pl = g.god.convo.plans;
    console.log('  plans:', pl.map((p) => `${p.kind}:${p.state}`).join(' '));
    if (repeats.length) console.log('  e.g.', repeats.slice(0, 3));
  }
}
