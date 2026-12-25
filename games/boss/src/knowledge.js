// What the town knows about you (pure, tested).
//
// 1. For each attack (and for your fakes and your traps) a number from 0 to 1. A hero in the hall
//    carries a copy, sees things (`see`), and gives back what was seen: all of it when they get out
//    alive, a small part when they die (`teach`). What nobody saw tonight fades a little (`fade`).
// 2. Your habits, after proto/src/ai/opponent_model.js: which attack you open with, what follows
//    what, and whom you hit first. Counts fade with every new one, so a habit you drop is forgotten.
//    The town only gets a night's habits when somebody lives to tell them.

export const TOPICS = Object.freeze(['sweep', 'slam', 'leap', 'breath', 'hands', 'fake', 'trap']);
export const SHARE = Object.freeze({ alive: 1, dead: 0.2 });
const clamp = (v) => Math.max(0, Math.min(1, v));

export const freshTown = () => Object.fromEntries(TOPICS.map((t) => [t, 0]));

// A hero sees something once. `felt`: it hit them (a lesson nobody forgets).
export function see(hero, topic, felt = false) {
  const gain = (felt ? 0.22 : 0.11) * (1 - 0.6 * (hero.know[topic] || 0));
  hero.know[topic] = clamp((hero.know[topic] || 0) + gain);
  hero.seen[topic] = (hero.seen[topic] || 0) + gain;
  return gain;
}
// Returns what the town really learned, by topic.
export function teach(town, hero, alive) {
  const out = {};
  for (const t of TOPICS) {
    const s = hero.seen[t] || 0;
    if (!s) continue;
    const before = town[t];
    town[t] = clamp(before + Math.min(0.4, s * (alive ? SHARE.alive : SHARE.dead)) * (1 - before * 0.75));
    out[t] = town[t] - before;
  }
  return out;
}
export function fade(town, usedTonight) {
  for (const t of TOPICS) if (!usedTonight.has(t)) town[t] *= 0.9;
}

const DECAY = 0.9;
const bump = (row, v) => {
  for (const k in row) row[k] *= DECAY;
  row[v] = (row[v] || 0) + 1;
};
const best = (row) => {
  let sum = 0;
  let top = null;
  for (const k in row) {
    sum += row[k];
    if (!top || row[k] > row[top]) top = k;
  }
  if (!top) return null;
  // sure only with a real share and more than a handful of cases
  return { what: top, sure: (row[top] / sum) * (1 - Math.exp(-row[top] / 2)) };
};
export function createHabits(json = null) {
  const h = json ? JSON.parse(JSON.stringify(json)) : { open: {}, after: {}, whom: {} };
  let last = null;
  const api = {
    startNight() {
      last = null;
    },
    // What they expect next: { what, sure, after } or null.
    expect() {
      const g = last ? h.after[last] && best(h.after[last]) : best(h.open);
      return g && g.sure >= 0.45 ? { ...g, after: last } : null;
    },
    note(attack) {
      if (last) bump((h.after[last] ||= {}), attack);
      else bump(h.open, attack);
      last = attack;
    },
    hitFirst: (kind) => bump(h.whom, kind),
    whom() {
      const g = best(h.whom);
      return g && g.sure >= 0.5 ? g : null;
    },
    toJSON: () => JSON.parse(JSON.stringify(h)),
  };
  return api;
}
// The strongest habit, in words for the screen between nights.
export function habitLine(json, nameOf) {
  let top = null;
  const look = (row, say) => {
    const g = best(row || {});
    if (g && g.sure >= 0.45 && (!top || g.sure > top.sure)) top = { sure: g.sure, text: say(g.what) };
  };
  look(json.open, (w) => `You always begin with ${nameOf(w)}.`);
  for (const a in json.after) look(json.after[a], (w) => (a === w ? `${nameOf(w)}, and then ${nameOf(w)} again.` : `After ${nameOf(a)} you always use ${nameOf(w)}.`));
  look(json.whom, (w) => `You go for the ${w} first.`);
  return top?.text || null;
}
