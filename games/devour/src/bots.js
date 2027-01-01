// A robot that plays. skill 0..1: how often it rolls in time, and how greedy it is.
import { dist, wrap } from './sim.js';
export function createBot(rng, skill) {
  const seen = new Map();
  let think = 0;
  let side = 1;
  return (sim, dt) => {
    const u = sim.you;
    const i = { mx: 0, mz: 0, yaw: u.yaw, target: null, press: {}, hold: {} };
    const go = (x, z, away = 0) => {
      const a = Math.atan2(x - u.x, z - u.z) + away;
      i.mx = Math.sin(a);
      i.mz = Math.cos(a);
    };
    if (sim.won) {
      const g = sim.gates[0];
      if (g) go(g.x, g.z);
      return i;
    }
    const prey = sim.prey();
    const foes = sim.foes().sort((a, b) => dist(a, u) - dist(b, u));
    const broken = sim.units.find((o) => o.team === 'foe' && o.state === 'broken' && o.alive);
    const danger = foes.filter((f) => f.state === 'attack' && dist(f, u) < 7).length;
    if (prey && (prey.state === 'down' || danger === 0 || prey.k.great)) {
      i.press.eat = 1;
      return i;
    }
    const o = foes[0];
    if (!o) {
      if (broken) go(broken.x, broken.z);
      else go(0, -8);
      return i;
    }
    i.target = o;
    // is something about to land?
    let roll = false;
    for (const f of foes) {
      const a = f.atk;
      if (!a || f.state !== 'attack') continue;
      const left = a.wind - a.t;
      const key = `${f.id}:${a.id}:${Math.round((sim.t - a.t) * 5)}`;
      const reach = a.kind === 'leap' || a.kind === 'charge' ? 14 : (a.reach || a.r + (a.ahead || 0) || 0) + (a.move || 0) + 1;
      const at = a.kind === 'leap' ? left + a.act : left;
      if (at < 0.2 && at > -0.05 && dist(f, u) < reach && !seen.has(key)) {
        seen.set(key, 1);
        if (rng.chance(0.25 + 0.7 * skill)) roll = true;
      }
    }
    for (const z of sim.zones) if (z.team === 'foe' && z.t < 0.3 && dist(z, u) < z.r + 0.4 && !z.seen) (z.seen = 1), (roll ||= rng.chance(0.3 + 0.65 * skill));
    for (const r of sim.rings) if (!r.seen && r.at > 0 && dist(r, u) - r.at < 2 && dist(r, u) > r.at) (r.seen = 1), (roll ||= rng.chance(0.25 + 0.65 * skill));
    for (const s of sim.shots) if (s.team === 'foe' && !s.seen && dist(s, u) < s.speed * 0.2 + 0.9) (s.seen = 1), (roll ||= rng.chance(0.25 + 0.65 * skill));
    if ((think -= dt) < 0) {
      think = rng.range(0.6, 1.6);
      side *= rng.chance(0.3) ? -1 : 1;
    }
    if (roll) {
      go(o.x, o.z, side * 1.4);
      i.press.roll = 1;
      return i;
    }
    const d = dist(o, u) - o.r;
    if (u.hp < u.maxHp * 0.42 && sim.run.flasks > 0 && u.state === 'free') {
      if (d > 5 || o.state === 'attack' && o.atk.t > o.atk.wind || rng.chance(0.02)) i.press.drink = 1;
      else go(o.x, o.z, Math.PI);
      return i;
    }
    const open = o.state !== 'attack' || o.atk.t > o.atk.wind + o.atk.act || o.atk.wind - o.atk.t > 0.55;
    if (d < 2.4) {
      if (open && u.st > 25 + 20 * skill) i.press[o.state === 'down' || rng.chance(0.15) ? 'heavy' : 'light'] = 1;
      else go(o.x, o.z, side * 1.57);
    } else go(o.x, o.z, open ? 0 : side * 0.9);
    if (d < 7 && rng.chance(dt * 1.5)) sim.run.slots.forEach((id, n) => !(u.cds[id] > 0) && (i.press[`p${n}`] = 1));
    void wrap;
    return i;
  };
}
