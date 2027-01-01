// What you keep for ever (soul), and what you lose when you die (run).
import { ALTAR, altarCost, GATES, LANDS, needXp, ROOMS, SCARS, slotsAt } from './data.js';

export const newSoul = () => ({ v: 2, marrow: 0, altar: {}, known: [], deaths: 0, wins: 0, best: 0, slain: {} });
export const newRun = (soul, rng) => {
  const run = { v: 2, seed: rng.int(1e9), land: 0, room: 1, gate: 'scar', great: LANDS.map((l) => rng.pick(l.great)), lvl: 1, xp: 0, owed: 0, scars: {}, belly: {}, slots: [], bonus: 0, hp: null, flasks: 3 + (soul.altar.cup || 0), cups: 3 + (soul.altar.cup || 0), time: 0, eaten: 0, marrow: 0, refused: false };
  if (soul.altar.memory && soul.known.length) eat(run, soul, rng.pick(soul.known));
  return run;
};
const s = (run, id) => run.scars[id] || 0;
export const stats = (run, soul) => ({
  maxHp: 100 + 10 * (soul.altar.flesh || 0) + 22 * s(run, 'vigor') + 5 * (run.lvl - 1) + run.bonus,
  stamina: 100 + 10 * (soul.altar.lungs || 0) + 22 * s(run, 'breath'),
  regen: 42 + 9 * s(run, 'breath'),
  dmg: 20 * (1 + 0.06 * (soul.altar.tooth || 0)) * (1 + 0.16 * s(run, 'edge')) * (1 + 0.07 * (run.lvl - 1)),
  might: 20 * (1 + 0.22 * s(run, 'might')) * (1 + 0.09 * (run.lvl - 1)),
  armour: 0.89 ** s(run, 'iron'),
  cool: 0.85 ** s(run, 'mind'),
  reach: 1 + 0.14 * s(run, 'reach'),
});
export const rank = (run, id) => Math.min(5, run.belly[id] || 0);
export const slotCount = (run) => slotsAt(run.lvl);
export function eat(run, soul, id) {
  const fresh = !run.belly[id];
  const before = rank(run, id);
  run.belly[id] = (run.belly[id] || 0) + 1;
  if (!soul.known.includes(id)) soul.known.push(id);
  let slot = -1;
  if (fresh && run.slots.length < slotCount(run)) slot = run.slots.push(id) - 1;
  return { fresh, slot, up: !fresh && rank(run, id) > before ? rank(run, id) : 0 };
}
export function gainXp(run, xp) {
  let ups = 0;
  run.xp += xp;
  while (run.xp >= needXp(run.lvl)) {
    run.xp -= needXp(run.lvl);
    run.lvl++;
    run.owed++;
    ups++;
    while (run.slots.length < slotCount(run)) {
      const next = Object.keys(run.belly).filter((p) => !run.slots.includes(p)).sort((a, b) => run.belly[b] - run.belly[a])[0];
      if (!next) break;
      run.slots.push(next);
    }
  }
  return ups;
}
// A power goes into a slot. If it sits in another one already, the two change places.
export function equip(run, id, slot) {
  if (!run.belly[id] || slot >= slotCount(run)) return false;
  const at = run.slots.indexOf(id);
  const old = run.slots[slot];
  if (at >= 0) {
    if (!old) return false;
    run.slots[at] = old;
    run.slots[slot] = id;
  } else run.slots[Math.min(slot, run.slots.length)] = id;
  return true;
}
export function offerScars(run, soul, rng) {
  const bag = Object.keys(SCARS).filter((id) => s(run, id) < (SCARS[id].max || 9) && !(id === 'last' && run.refused));
  const out = [];
  while (out.length < 3 + (soul.altar.fate || 0)) out.push(bag.splice(rng.int(bag.length), 1)[0]);
  return out;
}
export function takeScar(run, id) {
  run.scars[id] = s(run, id) + 1;
  run.owed = Math.max(0, run.owed - 1);
  if (id === 'cup') (run.cups++, run.flasks++);
}
export const isGreat = (run) => run.room > ROOMS;
// two gates after every fight; before the great one there is only his
export function gatesAfter(run, rng) {
  if (run.room === ROOMS) return ['great'];
  if (run.room > ROOMS) return ['land'];
  const ids = Object.keys(GATES);
  const a = rng.pick(ids);
  return [a, rng.pick(ids.filter((x) => x !== a))];
}
export function enter(run, gate) {
  if (gate === 'land') {
    run.land++;
    run.room = 1;
    run.gate = 'scar';
    if (run.land > 2) run.great.push(run.great[run.land - 3]);
  } else {
    run.room++;
    run.gate = gate;
  }
}
export function reward(run, soul, st) {
  const g = run.gate;
  if (g === 'scar') run.owed++;
  if (g === 'hunt') run.owed += 2;
  if (g === 'blood') run.bonus += 14;
  if (g === 'cup') (run.cups++, (run.flasks = run.cups));
  if (g === 'bones') gainMarrow(run, soul, 30 + 12 * run.land);
  return g;
}
export function gainMarrow(run, soul, n) {
  run.marrow += n;
  soul.marrow += n;
}
export function buy(soul, id) {
  const have = soul.altar[id] || 0;
  const c = altarCost(id, have);
  if (have >= ALTAR[id].max || soul.marrow < c) return false;
  soul.marrow -= c;
  soul.altar[id] = have + 1;
  return true;
}
