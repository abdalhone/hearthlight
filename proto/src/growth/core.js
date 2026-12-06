// GROWTH's rules, pure (proto/DESIGN.md §9): XP and levels, stat points, the 1-of-3 offers with
// one reroll per level, held cards, loot rolls, the bag and the three gear slots. No DOM, no
// game object: index.js wires it to the bus, the HUD and game.mods; the tests drive it directly.
//
//   const g = createGrowth({ rng, ledgerStage: () => n });
//   g.gainXp(amount)            -> { levels: n }   (levels gained; picks and points queue up)
//   g.spend(stat) / g.unspend(stat)                -> bool
//   g.offer()                   -> three distinct cards (the pending pick's offer, made once)
//   g.reroll()                  -> three new cards, once per level; false when used
//   g.pick(id)                  -> { card, level } | null
//   g.rollGear(kind, lootFind)  -> an item
//   g.addItem(item) / g.equip(uid) / g.unequip(slot) / g.drop(uid)
//   g.sources()                 -> { 'stat:strength': {...}, 'card:riposte': {...}, 'gear:weapon': {...} }

import { XP_CURVE, MAX_LEVEL, POINTS_PER_LEVEL, xpFor, STAT_NAMES, statSource, CARDS, CARD_BY_ID, CARD_WEIGHT, cardSource, GEAR, SLOTS, GEAR_RARITIES, gearOdds, DROPS, BAG_SIZE } from './data.js';

export function createGrowth({ rng, ledgerStage = () => 0 } = {}) {
  if (!rng) throw new Error('createGrowth needs an rng');
  const pickRng = rng.fork ? rng.fork('picks') : rng;
  const lootRng = rng.fork ? rng.fork('loot') : rng;
  let uid = 0;

  const g = {
    level: 1,
    xp: 0, // toward the next level
    total: 0, // all XP this run
    points: 0, // unspent stat points
    stats: Object.fromEntries(STAT_NAMES.map((n) => [n, 0])),
    held: new Map(), // card id -> level
    pending: 0, // level-up picks not made yet
    current: null, // { level, cards, rerolled } the open offer of the oldest pending pick
    bag: [],
    slots: Object.fromEntries(SLOTS.map((s) => [s, null])),
    get xpNext() {
      return g.level >= MAX_LEVEL ? Infinity : xpFor(g.level);
    },

    gainXp(amount) {
      const a = Math.max(0, Math.round(amount));
      g.total += a;
      g.xp += a;
      let levels = 0;
      while (g.level < MAX_LEVEL && g.xp >= xpFor(g.level)) {
        g.xp -= xpFor(g.level);
        g.level++;
        g.points += POINTS_PER_LEVEL;
        g.pending++;
        levels++;
      }
      if (g.level >= MAX_LEVEL) g.xp = 0;
      return { amount: a, levels };
    },

    spend(stat) {
      if (!(stat in g.stats) || g.points <= 0) return false;
      g.points--;
      g.stats[stat]++;
      return true;
    },
    unspend(stat) {
      if (!(stat in g.stats) || g.stats[stat] <= 0) return false;
      g.stats[stat]--;
      g.points++;
      return true;
    },

    // ---- the 1-of-3 pick ----
    // Cards that may be offered now: not held at max, and (Ledger cards) only once the Ledger is
    // awake and only while the card can still do something at its stage.
    eligible() {
      const st = ledgerStage();
      return CARDS.filter((c) => (g.held.get(c.id) || 0) < c.max && st >= c.minStage && st <= c.maxStage);
    },
    draw(n = 3, avoid = []) {
      let pool = g.eligible();
      // a reroll shows other cards when there are enough to choose from
      const fresh = pool.filter((c) => !avoid.includes(c.id));
      if (fresh.length >= n) pool = fresh;
      const out = [];
      while (out.length < n && pool.length) {
        const tot = pool.reduce((s, c) => s + CARD_WEIGHT[c.rarity], 0);
        let r = pickRng.next() * tot;
        let i = 0;
        for (; i < pool.length - 1; i++) {
          r -= CARD_WEIGHT[pool[i].rarity];
          if (r < 0) break;
        }
        out.push(pool[i]);
        pool = pool.filter((_, j) => j !== i);
      }
      return out.map((c) => offerOf(c));
    },
    offer() {
      if (g.pending <= 0) return null;
      if (!g.current) g.current = { level: g.level - g.pending + 1, cards: g.draw(3), rerolled: false };
      return g.current;
    },
    reroll() {
      const cur = g.offer();
      if (!cur || cur.rerolled) return false;
      cur.cards = g.draw(
        3,
        cur.cards.map((c) => c.id),
      );
      cur.rerolled = true;
      return cur;
    },
    pick(id) {
      const cur = g.offer();
      if (!cur) return null;
      const c = cur.cards.find((x) => x.id === id);
      if (!c) return null;
      const def = CARD_BY_ID[id];
      g.held.set(id, Math.min(def.max, (g.held.get(id) || 0) + 1));
      g.pending--;
      g.current = null;
      return { card: { ...c, level: g.held.get(id) }, level: cur.level };
    },

    // ---- loot ----
    rollRarity(lootFind = 0, min = 'plain') {
      const o = gearOdds(lootFind);
      let r = lootRng.next() * 100;
      let rarity = r < o.plain ? 'plain' : r < o.plain + o.fine ? 'fine' : 'rare';
      if (GEAR_RARITIES.indexOf(rarity) < GEAR_RARITIES.indexOf(min)) rarity = min;
      return rarity;
    },
    // kind: 'foe' | 'learner' | 'chest' | 'person'. Returns an item or null (no drop).
    rollGear(kind = 'foe', lootFind = 0, { force = false } = {}) {
      const d = DROPS[kind] || DROPS.foe;
      if (!force && lootRng.next() >= d.chance) return null;
      const rarity = g.rollRarity(lootFind, d.min);
      // prefer a slot that is empty, then any: what drops should matter
      const empty = SLOTS.filter((s) => !g.slots[s] && !g.bag.some((i) => i.slot === s));
      const slot = empty.length && lootRng.next() < 0.6 ? empty[Math.floor(lootRng.next() * empty.length)] : SLOTS[Math.floor(lootRng.next() * SLOTS.length)];
      let bases = GEAR.filter((b) => b.slot === slot && b.rarity === rarity);
      if (!bases.length) bases = GEAR.filter((b) => b.rarity === rarity);
      const b = bases[Math.floor(lootRng.next() * bases.length)];
      return makeItem(b);
    },
    makeItem,
    addItem(item) {
      if (!item) return false;
      if (g.bag.length >= BAG_SIZE) return false;
      g.bag.push(item);
      return true;
    },
    find(id) {
      return g.bag.find((i) => i.id === id) || Object.values(g.slots).find((i) => i && i.id === id) || null;
    },
    equip(id) {
      const i = g.bag.findIndex((x) => x.id === id);
      if (i < 0) return null;
      const item = g.bag[i];
      const old = g.slots[item.slot];
      g.bag.splice(i, 1);
      if (old) g.bag.splice(i, 0, old);
      g.slots[item.slot] = item;
      return { item, old };
    },
    unequip(slot) {
      const item = g.slots[slot];
      if (!item || g.bag.length >= BAG_SIZE) return null;
      g.slots[slot] = null;
      g.bag.push(item);
      return item;
    },
    discard(id) {
      const i = g.bag.findIndex((x) => x.id === id);
      if (i < 0) return null;
      return g.bag.splice(i, 1)[0];
    },

    // Everything as game.mods sources (index.js writes them; a null source is cleared).
    sources() {
      const out = {};
      for (const n of STAT_NAMES) out[`stat:${n}`] = g.stats[n] ? statSource(n, g.stats[n]) : null;
      for (const c of CARDS) out[`card:${c.id}`] = cardSource(c, g.held.get(c.id) || 0);
      for (const s of SLOTS) out[`gear:${s}`] = g.slots[s] ? g.slots[s].mods : null;
      return out;
    },
  };

  function offerOf(c) {
    const lv = g.held.get(c.id) || 0;
    return { id: c.id, name: c.name, kind: c.kind, rarity: c.rarity, text: c.text, level: lv + 1, max: c.max };
  }
  function makeItem(b) {
    return { id: `item-${++uid}`, base: b.base, name: b.name, slot: b.slot, rarity: b.rarity, icon: b.icon, text: b.text, mods: b.mods };
  }
  return g;
}

export { XP_CURVE };
