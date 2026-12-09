// game.cards (round 17): the level-up pick. On every level the player gains, after the stat
// points, one pick of three cards waits (`owed`); the pick panel (src/ui/cards_view.js) opens
// on its own, pausing the game, and takes 1/2/3 or a click; R draws three new ones once per
// level; Esc or the ✕ leaves it waiting behind the "Level up" chip. A boss's soul (src/bosses/
// soul_take.js) adds a soul pick: one of that boss's three soul cards.
//
//   cards.rank(id)          the rank held (0: not held)
//   cards.owned()           [{ id, rank }] in the order first taken
//   cards.pending()         picks waiting (level picks + soul picks)
//   cards.offer()           the open offer { ids, level, soul, rerolled } (drawn if none)
//   cards.reroll()          once per offer of a level (never a soul pick)
//   cards.pick(i)           take the i-th card: a new card or a rank up
//   cards.queueLevel(lv)    one more pick waits (bus level_up does it)
//   cards.queueSoul(boss)   a soul pick waits
//   serialize() / deserialize(d, { level }) — an old save (no block) owes a pick for each
//                           level past the first: what it missed
//
// Bus: card_offer { offer }, card_picked { id, rank, soul }, cards_changed { pending }.

import { CARDS, RARITY, cardDef, soulCardsOf } from './data.js';

const HAND = 3;

// A small seeded generator whose whole state is one number (saved, so a reload draws on).
function mulberry(st) {
  return () => {
    st.a = (st.a + 0x6d2b79f5) >>> 0;
    let t = st.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Cards {
  constructor(game, { seed = 1717 } = {}) {
    this.game = game;
    this.held = new Map(); // id -> rank, in the order first taken
    this.levelsOwed = []; // levels whose pick waits
    this.soulsOwed = []; // bosses whose soul pick waits
    this.current = null; // { ids, level, soul, rerolled }
    this.seed = seed >>> 0;
    this.draws = 0; // how many hands were drawn
    this.rs = { a: this.seed };
    this.rng = mulberry(this.rs);
  }

  // ---------------------------------------------------------------- reading

  rank(id) {
    return this.held.get(id) || 0;
  }

  has(id) {
    return this.held.has(id);
  }

  owned() {
    return [...this.held.entries()].map(([id, rank]) => ({ id, rank }));
  }

  pending() {
    return this.levelsOwed.length + this.soulsOwed.length;
  }

  // ---------------------------------------------------------------- queueing

  queueLevel(level) {
    this.levelsOwed.push(Math.max(2, Math.floor(level) || 2));
    this._changed();
  }

  queueSoul(bossId) {
    if (!soulCardsOf(bossId).length) return;
    this.soulsOwed.push(bossId);
    this._changed();
  }

  // ---------------------------------------------------------------- the offer

  // A soul pick first (the boss's own three), then the oldest level's.
  offer() {
    if (this.current) return this.current;
    if (this.soulsOwed.length) {
      const boss = this.soulsOwed[0];
      const ids = soulCardsOf(boss)
        .filter((c) => !this.held.has(c.id))
        .map((c) => c.id);
      if (!ids.length) {
        // Every soul card of this boss is held already (a reload, a test): nothing to choose.
        this.soulsOwed.shift();
        this._changed();
        return this.offer();
      }
      this.current = { ids, level: null, soul: boss, rerolled: true };
    } else if (this.levelsOwed.length) {
      this.current = { ids: this.draw(), level: this.levelsOwed[0], soul: null, rerolled: false };
    } else return null;
    this.game?.bus?.emit?.('card_offer', { offer: this.current });
    return this.current;
  }

  // Cards a level may offer: every level card not at its top rank.
  candidates() {
    return CARDS.filter((c) => this.rank(c.id) < c.max);
  }

  // Three different cards, by rarity weight; avoid: ids to leave out if there are enough others.
  draw(avoid = []) {
    this.draws++;
    let pool = this.candidates();
    const fresh = pool.filter((c) => !avoid.includes(c.id));
    if (fresh.length >= HAND) pool = fresh;
    const out = [];
    while (out.length < HAND && pool.length) {
      let tot = 0;
      for (const c of pool) tot += RARITY[c.rarity].weight;
      let r = this.rng() * tot;
      let pickI = pool.length - 1;
      for (let i = 0; i < pool.length; i++) {
        r -= RARITY[pool[i].rarity].weight;
        if (r <= 0) {
          pickI = i;
          break;
        }
      }
      out.push(pool[pickI].id);
      pool = pool.filter((_, i) => i !== pickI);
    }
    return out;
  }

  canReroll() {
    const o = this.current;
    return !!o && !o.soul && !o.rerolled;
  }

  reroll() {
    if (!this.canReroll()) return false;
    const o = this.current;
    o.ids = this.draw(o.ids);
    o.rerolled = true;
    this.game?.bus?.emit?.('card_offer', { offer: o, rerolled: true });
    return true;
  }

  pick(i) {
    const o = this.current || this.offer();
    if (!o) return null;
    const id = o.ids[i];
    const def = cardDef(id);
    if (!def) return null;
    const rank = Math.min(def.max, this.rank(id) + 1);
    this.held.set(id, rank);
    if (o.soul) this.soulsOwed.shift();
    else this.levelsOwed.shift();
    this.current = null;
    this.game?.bus?.emit?.('card_picked', { id, rank, soul: o.soul || null, card: def });
    this._changed();
    return { id, rank, def };
  }

  _changed() {
    this.game?.bus?.emit?.('cards_changed', { pending: this.pending() });
  }

  // ---------------------------------------------------------------- saving

  serialize() {
    return {
      v: 1,
      held: this.owned().map(({ id, rank }) => [id, rank]),
      levelsOwed: [...this.levelsOwed],
      soulsOwed: [...this.soulsOwed],
      current: this.current ? { ...this.current, ids: [...this.current.ids] } : null,
      seed: this.seed,
      rs: this.rs.a,
      draws: this.draws,
    };
  }

  // d null/undefined: a save from before the cards (save version 1). It owes one pick for each
  // level past the first, so nothing the levels would have given is lost.
  deserialize(d, { level = 1 } = {}) {
    this.held = new Map();
    this.levelsOwed = [];
    this.soulsOwed = [];
    this.current = null;
    if (!d || typeof d !== 'object') {
      for (let lv = 2; lv <= Math.max(1, Math.floor(level) || 1); lv++) this.levelsOwed.push(lv);
      this.migrated = this.levelsOwed.length;
      this._changed();
      return;
    }
    for (const row of Array.isArray(d.held) ? d.held : []) {
      const [id, rank] = Array.isArray(row) ? row : [];
      const def = cardDef(id);
      if (def && Number.isFinite(rank) && rank > 0) this.held.set(id, Math.min(def.max, Math.floor(rank)));
    }
    for (const lv of Array.isArray(d.levelsOwed) ? d.levelsOwed : []) if (Number.isFinite(lv)) this.levelsOwed.push(Math.floor(lv));
    for (const b of Array.isArray(d.soulsOwed) ? d.soulsOwed : []) if (soulCardsOf(b).length) this.soulsOwed.push(b);
    this.seed = Number.isFinite(d.seed) ? d.seed >>> 0 : this.seed;
    this.rs.a = Number.isFinite(d.rs) ? d.rs >>> 0 : this.seed;
    this.draws = Number.isFinite(d.draws) ? Math.floor(d.draws) : 0;
    const c = d.current;
    if (c && Array.isArray(c.ids) && c.ids.every((id) => cardDef(id))) {
      // The offer on screen when it was saved comes back as it was (no free reroll by reloading).
      this.current = { ids: [...c.ids], level: c.level ?? null, soul: c.soul || null, rerolled: !!c.rerolled };
    }
    this._changed();
  }
}
