// Levels of power (god game, step 3; DESIGN §45.1). `god.levels`.
//
// The god woke weak. It rises as the world remembers it: faith gained, prayers heard,
// offerings taken, the deeds of the people who carry its power. That memory is RENOWN
// (it only grows); its level follows. Each level opens more: how far its acts reach from the
// stones, how big a share it may give, how many people may carry it at once, dreams a night,
// the pool it starts from, which signs it can make, and at the last level, miracles of its own.
// MIGHT is what it spends on signs and miracles: fed by prayers, offerings, faith and each
// morning's followers, up to a cap that grows with the level.
//
//   LEVELS[n-1]            { n, name, at, reach, maxShare, people, dreams, pool, mightCap, brings }
//   levelAt(renown)        the level a renown reaches
//   Levels                 level, renown, might; gain(n, why), spend(n), canSpend(n),
//                          setLevel(n) (tests and checks), next(), serialize() / deserialize(d)

import { TILE, DAY_SECONDS } from '../core/constants.js';

// Reach is in tiles from the shrine. The shrine stands just north of the vale (tile 78,-10);
// the vale is 160 x 120 tiles: 14 is the clearing, 50 the north of the vale, 110 nearly all of
// it, Infinity everywhere.
export const LEVELS = Object.freeze([
  Object.freeze({ n: 1, name: 'A whisper', at: 0, reach: 14, maxShare: 10, people: 3, dreams: 3, pool: 30, mightCap: 20, brings: 'Tiny acts at the stones: turn or move a statue, light the candles, a wind in the clearing. Gifts of 10%.' }),
  Object.freeze({ n: 2, name: 'A murmur', at: 40, reach: 50, maxShare: 25, people: 4, dreams: 4, pool: 40, mightCap: 40, brings: 'Reach the north of the vale. Gifts of 25%, 4 people, 4 dreams a night. Crows, a light over the shrine, a healing touch, blessed fields.' }),
  Object.freeze({ n: 3, name: 'A voice', at: 120, reach: 110, maxShare: 50, people: 6, dreams: 5, pool: 55, mightCap: 70, brings: 'Reach the whole vale. Gifts of 50%, 6 people, 5 dreams a night. A mark on a door.' }),
  Object.freeze({ n: 4, name: 'A presence', at: 250, reach: Infinity, maxShare: 100, people: 8, dreams: 6, pool: 75, mightCap: 110, brings: 'Reach everywhere. The whole power (100%), 8 people, 6 dreams a night. A bolt from the sky on anything, the dead well running.' }),
  Object.freeze({ n: 5, name: 'A power', at: 420, reach: Infinity, maxShare: 100, people: 10, dreams: 7, pool: 100, mightCap: 160, brings: 'Miracles of your own: a power that is in no book. 10 people, 7 dreams a night.' }),
]);
// Fix round 1, item 8 (DESIGN §51.8; the author: "leveling should have no limit"): past the five
// named levels the god keeps rising with faith, offerings and deeds, without end. Each further level
// needs more renown and brings a bigger pool (+60), more people (+2), more might (+50) and a dream
// more every second level; a share is still at most 100% of one whole power, so a large enough pool
// gives 100% to many people at once.
export const MAX_LEVEL = Infinity;
export const NAMED_LEVELS = LEVELS.length;
const RISEN = ['A dominion', 'An old god', 'A god remembered', 'A god of the vale', 'A god of Halcyre'];
const BEYOND = new Map();
function beyond(n) {
  if (BEYOND.has(n)) return BEYOND.get(n);
  const k = n - NAMED_LEVELS;
  const name = k <= RISEN.length ? RISEN[k - 1] : `${RISEN[RISEN.length - 1]}, ${k - RISEN.length + 1} times over`;
  const L = Object.freeze({ n, name, at: 420 + 220 * k + 30 * k * (k - 1), reach: Infinity, maxShare: 100, people: 10 + 2 * k, dreams: 7 + Math.floor(k / 2), pool: 100 + 60 * k, mightCap: 160 + 50 * k, brings: `A pool of ${100 + 60 * k}, ${10 + 2 * k} people, more might. There is no top.` });
  BEYOND.set(n, L);
  return L;
}
export const SHRINELESS_LEVEL = 2; // the level a god with no shrine is held at (uprising.js)
export const MIGHT_START = 10;
// How much renown each thing brings (and might, where it feeds both).
export const RENOWN = Object.freeze({
  faith: 0.25, // for each point of faith gained, anywhere
  prayer: 2, // a prayer heard at the stones
  deed: 3, // a gift used against a foe (once a day for each person)
  answered: 8, // an ask granted
});
export const MIGHT = Object.freeze({
  faith: 0.1,
  prayer: 2,
  morning: 2, // each morning, and as much again for each follower
  hour: 0.5, // a little each game hour, on its own
});

export function levelAt(renown) {
  let n = 1;
  for (const L of LEVELS) if (renown >= L.at) n = L.n;
  if (n < NAMED_LEVELS) return n;
  while (renown >= beyond(n + 1).at && n < 10000) n++;
  return n;
}

export function levelInfo(n) {
  n = Math.max(1, Math.round(n) || 1);
  return n <= NAMED_LEVELS ? LEVELS[n - 1] : beyond(n);
}

// Reach in world pixels (Infinity at the top).
export function reachPx(n) {
  const r = levelInfo(n).reach;
  return Number.isFinite(r) ? r * TILE : Infinity;
}

export class Levels {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.renown = 0;
    this.might = MIGHT_START;
    this.level = 1;
    this.day = null;
    this.hourT = 0;
    this.deedDay = {}; // id -> day a deed last counted
  }

  // Step 5: a god with no shrine is held at SHRINELESS_LEVEL (its pool, share, people, dreams).
  get info() {
    return levelInfo(this.god?.shrineless ? Math.min(this.level, SHRINELESS_LEVEL) : this.level);
  }

  next() {
    return levelInfo(this.level + 1); // fix round 1: there is always a next
  }

  mightCap() {
    return this.info.mightCap;
  }

  // Renown (and might) for something that happened. Returns the level (it may have risen).
  gain(n, why = '', { might = 0 } = {}) {
    if (!Number.isFinite(n) || n <= 0) return this.level;
    this.renown = Math.round((this.renown + n) * 100) / 100;
    if (might > 0) this.addMight(might);
    this._recheck(why);
    return this.level;
  }

  addMight(n) {
    if (!Number.isFinite(n) || !n) return this.might;
    this.might = Math.max(0, Math.min(this.mightCap(), Math.round((this.might + n) * 100) / 100));
    return this.might;
  }

  canSpend(n) {
    return this.might + 1e-9 >= n;
  }

  spend(n) {
    if (!this.canSpend(n)) return false;
    this.might = Math.max(0, Math.round((this.might - n) * 100) / 100);
    this.game.bus?.emit('god_might', { might: this.might });
    return true;
  }

  _recheck(why) {
    const was = this.level;
    const now = levelAt(this.renown);
    if (now <= was) return;
    this.level = now;
    this.god.recountPool?.();
    const L = this.info;
    const text = `You rise: level ${L.n}, ${L.name}. ${L.brings}`;
    this.god.log?.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: null, text, kind: 'level' });
    try {
      this.game.ui?.toast?.(`You rise: level ${L.n}, ${L.name}.`, 'good');
    } catch {
      /* a notice is cosmetic */
    }
    this.game.bus?.emit('god_level', { level: now, was, why });
  }

  // Tests and checks: jump to a level (renown set to its threshold).
  setLevel(n) {
    const L = levelInfo(n);
    if (L.at > this.renown) this.renown = L.at;
    this._recheck('set');
    this.might = Math.max(this.might, Math.min(this.mightCap(), this.might));
    return this.level;
  }

  // A deed: a gift used against a foe; once a day for each person.
  onDeed(id) {
    const day = this.game.clock?.day ?? 1;
    if (!id || this.deedDay[id] === day) return false;
    this.deedDay[id] = day;
    this.gain(RENOWN.deed, 'deed', { might: 1 });
    return true;
  }

  // Each world step: a little might each hour; each morning, more for followers.
  update(dt) {
    const c = this.game.clock;
    const hourSec = DAY_SECONDS / 24;
    this.hourT += dt;
    if (this.hourT >= hourSec) {
      this.hourT -= hourSec;
      this.addMight(MIGHT.hour);
    }
    const day = c?.day ?? 1;
    if (this.day == null) this.day = day;
    if (day !== this.day && (c?.hour ?? 12) >= 6) {
      this.day = day;
      const fol = this.god.faith?.followers?.().length || 0;
      this.addMight(MIGHT.morning * (1 + fol));
    }
  }

  serialize() {
    return { renown: this.renown, might: this.might, day: this.day, deedDay: this.deedDay };
  }

  // A save from steps 1 and 2 has no levels: its renown is folded from the faith it holds
  // (a long-played save does not start over at the bottom).
  deserialize(d, { faithPeople = null } = {}) {
    if (d && Number.isFinite(d.renown)) {
      this.renown = Math.max(0, d.renown);
      this.level = levelAt(this.renown);
      this.might = Math.max(0, Math.min(this.mightCap(), Number(d.might) || 0));
      this.day = Number.isFinite(d.day) ? d.day : null;
      this.deedDay = d.deedDay && typeof d.deedDay === 'object' ? { ...d.deedDay } : {};
      return;
    }
    let sum = 0;
    for (const r of faithPeople || []) sum += Math.max(0, Number(r?.faith) || 0);
    this.renown = Math.round(sum * RENOWN.faith * 100) / 100;
    this.level = levelAt(this.renown);
    this.might = Math.min(this.mightCap(), MIGHT_START);
    this.day = null;
    this.deedDay = {};
  }
}
