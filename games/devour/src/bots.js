// A robot player, to measure how hard it is.
import { dist } from './sim.js';
export function createBot(rng, skill = 0.7) {
  let roll = 0;
  return (sim, dt) => {
    const u = sim.you;
    roll -= dt;
    const list = sim.units.filter((o) => o.alive && o.team !== 'you' && !o.timed);
    const body = sim.units.filter((o) => o.state === 'dead' && !o.you && !o.timed && dist(o, u) < 9)[0];
    const ready = sim.life.lvl >= sim.land.level + 3;
    const low = u.hp < u.maxHp * 0.4;
    const near = list.filter((o) => dist(o, u) < 12 && o.state !== 'idle');
    let o = body && near.length < 2 ? body : near.length ? near.sort((a, b) => dist(a, u) + (sim.weak(a) ? -4 : 0) - dist(b, u) - (sim.weak(b) ? -4 : 0))[0] : list.filter((x) => (ready ? true : !x.ruler)).sort((a, b) => dist(a, u) - (ready && a.ruler ? 60 : 0) - dist(b, u) + (ready && b.ruler ? 60 : 0))[0];
    if (sim.portal) o = sim.portal;
    if (!near.length && u.hp < u.maxHp * 0.6 && !body && !sim.portal) return { mx: 0, mz: 0, yaw: u.yaw };
    if (!o) return { mx: 0, mz: 0, yaw: u.yaw };
    const a = Math.atan2(o.x - u.x, o.z - u.z);
    const d = dist(o, u);
    const press = {};
    const danger = list.some((x) => x.act && x.act.t > x.act.wind * 0.75 && dist(x, u) < 8);
    if (danger && roll <= 0) {
      roll = 1.1;
      if (rng.chance(skill)) press.roll = 1;
    }
    if (near.length && d < 7) sim.life.slots.forEach((id, i) => rng.chance(dt * 2.5) && (press[`p${i}`] = 1));
    const side = press.roll ? 1.4 : low && near.length > 1 ? 1.1 : 0;
    const go = d > 1.6 || press.roll ? 1 : 0;
    return { mx: Math.sin(a + side) * go, mz: Math.cos(a + side) * go, yaw: a, target: o.alive ? o : null, press, hold: { bite: d < 4 && o !== sim.portal && rng.chance(0.25 + skill * 0.6) } };
  };
}
