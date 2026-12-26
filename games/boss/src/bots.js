// Robot players, to measure the game (tools/measure.mjs) and to play it in the checks.
//   createBot('sweep' | 'slam' | 'leap' | ... | 'mix' | 'fakes', rng)  ->  (sim, dt) => input
import { DOORS } from './data.js';
import { buy, ITEM_IDS, priceOf } from './dungeon.js';
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Spends the gold at random: gates, walls and traps by the doors, helpers in the middle.
export function autoBuild(run, rng) {
  for (let i = 0, miss = 0; i < 60 && miss < 14; i++) {
    const k = rng.pick(ITEM_IDS);
    if (priceOf(run, k) > run.gold) {
      miss++;
      continue;
    }
    const d = rng.pick(DOORS);
    const a = rng.range(0, 7);
    const mid = k === 'soldier' || k === 'mage' || k === 'tower';
    const at = k === 'gate' ? d : mid ? { x: rng.range(-9, 9), z: rng.range(-4, 16) } : { x: d.x * 0.7 + Math.sin(a) * 5, z: d.z * 0.8 + Math.cos(a) * 5 };
    if (buy(run, k, at.x, at.z, rng.int(2)).why) miss++;
  }
}

// 'casual' is a new player: mixes a little, is slow, and does not run after those who flee.
export function createBot(style, rng) {
  let hold = {};
  let plan = null; // { id, fakeAt }
  let wait = 0;
  let last = [];
  return function bot(sim, dt) {
    const b = sim.boss;
    const live = sim.heroes.filter((h) => h.alive && !h.out && h.state !== 'enter');
    wait -= dt;
    const act = b.act;
    // the mixers run after those who flee; everyone else goes for the nearest
    const smart = style === 'mix' || style === 'fakes' || style === 'casual';
    let foe = null;
    let bs = 1e9;
    for (const h of live) {
      let s = d2(h, b) - (h.state === 'fooled' || h.state === 'held' ? 4 : 0);
      if (smart && style !== 'casual' && h.fleeing) s -= 7 - 0.15 * Math.min(...DOORS.map((d) => d2(d, h)));
      if (s < bs) {
        bs = s;
        foe = h;
      }
    }
    const input = { mx: 0, mz: 0, yaw: b.yaw, hold };
    if (!foe) {
      hold = {};
      return { ...input, hold };
    }
    const d = d2(foe, b);
    const yaw = Math.atan2(foe.x - b.x, foe.z - b.z);
    input.yaw = yaw;
    if (d > 2.4) {
      input.mx = Math.sin(yaw);
      input.mz = Math.cos(yaw);
    }
    if (act?.phase === 'wind' && plan) {
      if (plan.fakeAt && act.t >= act.wind * plan.fakeAt) {
        hold = {};
        plan = null;
        wait = 0.05;
      }
    } else if (!act) {
      hold = {};
      plan = null;
      if (wait <= 0) {
        const can = (id) => sim.atk[id] && b.cds[id] <= 0;
        const fits = { sweep: d < sim.atk.sweep.r, slam: d < 5.8, leap: d > 4 && d < 12, breath: d < 8, hands: d < 9 };
        let id = null;
        if (!smart) id = can(style) && (fits[style] || (style === 'leap' && d < 12)) ? style : null;
        else {
          const ok = Object.keys(fits).filter((a) => can(a) && fits[a]);
          // the less they know it and the less lately it was used, the better
          const w = ok.map((a) => 1.15 - sim.town[a] * 0.8 - (last.includes(a) ? 0.35 : 0) + (foe.fleeing && a === 'leap' ? 1 : 0) + rng.next() * 0.35);
          id = ok[w.indexOf(Math.max(...w))] || null;
        }
        if (id) {
          hold = { [id]: true };
          const known = sim.town[id];
          const near = live.filter((h) => d2(h, b) < 6 && h.state === 'fight').length;
          const fake = style === 'fakes' && known > 0.35 && near >= 1 && b.quick <= 0 && rng.chance(0.55 * (1 - sim.town.fake * 0.6));
          plan = { id, fakeAt: fake ? 0.7 : 0 };
          if (!fake) last = [id, ...last].slice(0, 2);
          wait = style === 'casual' ? rng.range(0.35, 1) : rng.range(0.05, 0.25); // a person is not a machine
        }
      }
    }
    void wrap;
    return { ...input, hold };
  };
}
