// What you keep for ever: level, gifts, everything in your belly, and which powers sit in your slots.
import { GIFT_IDS, GIFTS, needXp, rankOf, slotsAt } from './data.js';

export const newLife = () => ({ v: 1, lvl: 1, xp: 0, owed: 0, gifts: {}, belly: {}, slots: [], land: 1, open: 1, eaten: 0, deaths: 0, time: 0 });
export const rank = (life, id) => rankOf(life.belly[id] || 0);
export const slotCount = (life) => slotsAt(life.lvl);
const g = (life, id) => life.gifts[id] || 0;

export const stats = (life) => ({
  maxHp: Math.round((100 + 14 * (life.lvl - 1)) * (1 + 0.15 * g(life, 'belly'))),
  bite: 11 * (1 + 0.14 * (life.lvl - 1)) * (1 + 0.15 * g(life, 'teeth')),
  might: 11 * (1 + 0.14 * (life.lvl - 1)) * (1 + 0.12 * g(life, 'might')),
  speed: 6.2 * (1 + 0.06 * g(life, 'legs')),
  cool: 0.92 ** g(life, 'mind'),
  gulp: 0.3 + 0.04 * g(life, 'jaw'),
  heal: 0.1 + 0.03 * g(life, 'blood'),
  size: Math.min(1.7, 0.85 + 0.035 * (life.lvl - 1)),
});

// n: how many of it you ate at once. Says what it did, for the words on the screen.
export function eat(life, id, n = 1) {
  const before = rank(life, id);
  life.belly[id] = (life.belly[id] || 0) + n;
  life.eaten++;
  const now = rank(life, id);
  let slot = -1;
  if (!before && life.slots.length < slotCount(life)) slot = life.slots.push(id) - 1;
  return { fresh: !before, up: before && now > before ? now : 0, slot };
}
export function gainXp(life, xp) {
  life.xp += xp;
  let ups = 0;
  while (life.xp >= needXp(life.lvl)) {
    life.xp -= needXp(life.lvl);
    life.lvl++;
    life.owed++;
    ups++;
  }
  // a new place is filled at once with the strongest power that waits in your belly
  while (life.slots.length < slotCount(life)) {
    const next = Object.keys(life.belly).filter((p) => !life.slots.includes(p)).sort((a, b) => life.belly[b] - life.belly[a])[0];
    if (!next) break;
    life.slots.push(next);
  }
  return ups;
}
// Put a power in a slot. If it sits in another one already, the two change places.
export function equip(life, id, slot) {
  if (!life.belly[id] || slot >= slotCount(life)) return false;
  const at = life.slots.indexOf(id);
  const old = life.slots[slot];
  if (at >= 0) {
    if (!old) return false;
    life.slots[at] = old;
    life.slots[slot] = id;
  } else life.slots[Math.min(slot, life.slots.length)] = id;
  return true;
}
export function offerGifts(life, rng) {
  const bag = GIFT_IDS.filter((id) => !GIFTS[id].max || g(life, id) < GIFTS[id].max);
  const out = [];
  while (out.length < 3) out.push(bag.splice(rng.int(bag.length), 1)[0]);
  return out;
}
export function takeGift(life, id) {
  life.gifts[id] = g(life, id) + 1;
  life.owed = Math.max(0, life.owed - 1);
}
