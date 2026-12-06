// A SMALL STAND-IN for FIGHT's opponent model, used only while game.ai is BASE's placeholder
// (no learner exists yet), so the Ledger works and is testable alone. It follows the contract of
// proto/DESIGN.md §7.2 (learners(), snapshot(foeId)) and publishes the same events FIGHT's real
// model does (ai:predict, ai:learned, ai:outadapted, ai:habit), from the player's real tokens.
// Once FIGHT's real AI is installed (game.ai.placeholder is false) this file is never used.
//
// It learns little: openers, roll sides, mashing, and an order-1 n-gram for the prediction.

const LULL = 1.4; // seconds without an action: the next one opens an exchange
const MASH_GAP = 0.32; // two light swings closer than this: mashing
const STEPS = [1, 3, 5, 8, 12, 17, 23, 30];
const PLAN = { 'opener:light': 'sidestep-first-swing', 'opener:heavy': 'punish-heavy-windup', 'opener:guard': 'dirt-on-guard', mash: 'stab-recovery' };

function table() {
  return { n: {}, w: {}, since: {}, peak: {} };
}
function bump(t, v, at) {
  for (const k in t.w) t.w[k] *= 0.92;
  t.w[v] = (t.w[v] || 0) + 1;
  t.n[v] = (t.n[v] || 0) + 1;
  if (t.since[v] == null) t.since[v] = at;
}
function share(t, v) {
  let s = 0;
  for (const k in t.w) s += t.w[k];
  return s > 0 ? (t.w[v] || 0) / s : 0;
}
const conf = (t, v) => {
  const s = share(t, v);
  const dom = Math.max(0, Math.min(1, (s - 0.35) / 0.3));
  return Math.round(s * (1 - Math.exp(-(t.w[v] || 0) / 2.5)) * dom * 1000) / 1000;
};
const round = (x) => Math.round(x * 1000) / 1000;

export function normalizeToken(tk) {
  const t = tk?.token;
  if (t === 'roll') {
    const d = tk.dir || {};
    if (Math.abs(d.x || 0) > Math.abs(d.z || 0)) return d.x > 0 ? 'roll-right' : 'roll-left';
    return (d.z || 0) > 0 ? 'roll-forward' : 'roll-back';
  }
  return t || null;
}

export function createStandInLearner({ bus, foe, clock = () => 0 }) {
  const T = { opener: table(), 'roll-side': table(), mash: table() };
  const bi = {};
  let last = null;
  let lastAt = -Infinity;
  let samples = 0;
  const foeId = foe.id;

  function observations() {
    const out = [];
    for (const v in T.opener.n) out.push(obs('opener', `opener:${v}`, v, T.opener));
    for (const v in T['roll-side'].n) out.push(obs('roll-side', `roll-side:${v}`, v, T['roll-side']));
    if (T.mash.n.mash) out.push(obs('mash', 'mash', 'mash', T.mash));
    for (const ctx in bi) {
      if (ctx === '^') continue; // the exchange's start is the opener, counted above
      let best = null;
      for (const k in bi[ctx].w) if (!best || bi[ctx].w[k] > bi[ctx].w[best]) best = k;
      if (best && bi[ctx].n[best] >= 2) out.push(obs('next', `after:${ctx}>${best}`, `${ctx}>${best}`, bi[ctx], best));
    }
    out.sort((a, b) => b.confidence - a.confidence || b.count - a.count || (a.key < b.key ? -1 : 1));
    return out;
  }
  function obs(kind, key, subject, t, v = subject) {
    const confidence = conf(t, v);
    return { key, kind, subject, count: t.n[v], share: round(share(t, v)), confidence, plan: confidence >= 0.3 ? PLAN[key] || null : null, since: t.since[v] };
  }
  // The next action given what came last (an exchange's opener when there is no row for it).
  function predict(ctx = last || '^') {
    const row = bi[ctx] && Object.keys(bi[ctx].w).length ? bi[ctx] : bi['^'];
    if (!row) return null;
    let best = null;
    for (const k in row.w) if (!best || row.w[k] > row.w[best]) best = k;
    return best ? { next: best, confidence: conf(row, best), given: row === bi[ctx] ? ctx : '^' } : null;
  }

  function onToken(tk) {
    const token = normalizeToken(tk);
    if (!token || token === 'step-in' || token === 'step-out') return;
    const at = Number.isFinite(tk.at) ? tk.at : clock();
    const before = new Map(observations().map((o) => [o.key, o.count]));
    const opening = at - lastAt > LULL;
    const pred = predict(opening ? '^' : last || '^');
    if (opening) bump(T.opener, token, at);
    if (token.startsWith('roll-')) bump(T['roll-side'], token.slice(5), at);
    if (token === 'light') bump(T.mash, last === 'light' && at - lastAt < MASH_GAP ? 'mash' : 'timed', at);
    const ctx = opening ? '^' : last || '^';
    (bi[ctx] ||= table());
    bump(bi[ctx], token, at);
    samples++;
    if (pred && pred.confidence >= 0.5 && pred.next !== token) bus.emit('ai:outadapted', { foeId, predicted: pred.next, actual: token, confidence: pred.confidence, at });
    last = token;
    lastAt = at;
    for (const o of observations()) {
      const b = before.get(o.key) || 0;
      if (STEPS.some((s) => b < s && o.count >= s)) bus.emit('ai:learned', { foeId, obs: o });
    }
    // habits: a share that peaked >= 0.5 over 4+ samples and fell below half of it
    for (const [kind, t] of Object.entries(T)) {
      for (const v in t.n) {
        const s = share(t, v);
        if (t.n[v] >= 4 && s > (t.peak[v] || 0)) t.peak[v] = s;
        else if ((t.peak[v] || 0) >= 0.5 && s < t.peak[v] / 2) {
          bus.emit('ai:habit', { foeId, key: kind === 'mash' ? 'mash' : `${kind}:${v}`, peakShare: round(t.peak[v]), share: round(s) });
          t.peak[v] = s;
        }
      }
    }
    const p = predict();
    if (p) bus.emit('ai:predict', { foeId, ...p });
  }

  const off = bus.on('player:token', onToken);
  return {
    standIn: true,
    foeId,
    learners: () => (samples > 0 ? [foeId] : []), // a learner once it has seen you act
    snapshot(id) {
      if (id !== foeId) return null;
      return {
        foeId,
        name: foe.name || 'Foe',
        alive: foe.alive !== false,
        remembers: false,
        samples,
        observations: observations(),
        prediction: predict(),
        counters: {},
      };
    },
    dispose: off,
  };
}
