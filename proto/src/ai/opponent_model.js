// The opponent model (proto/DESIGN.md §7.1–7.2): what a learning foe knows about how the player
// fights. Pure and deterministic (no randomness, no DOM, no game object): tokens in, counts and
// predictions out, so a fight replays exactly in Node.
//
//   const m = createOpponentModel();
//   const r = m.observe('light', { at, dist, sinceWindup, combo, mash });
//     // r = { learned: [obs], outadapted: { predicted, actual, confidence } | null,
//     //       habits: [{ key, peakShare, share }], prediction: { next, confidence, given } | null }
//   m.noteWindup(at)        the foe started a wind-up (a real attack or a feint: the player cannot tell)
//   m.tick(at)              closes a reaction window nobody answered ('reaction:none')
//   m.predict()             the n-gram's guess of the next action { next, confidence, given }
//   m.opener()              how the player opens an exchange { token, confidence, count }
//   m.reaction()            what the player does after a wind-up { token, confidence, delay }
//   m.rollSide()            which way the player rolls { side, confidence, count }
//   m.mash()                how often light swings come faster than the combo timing { share, confidence }
//   m.patience()            how often the player waits or guards close in { share, confidence }
//   m.spacing()             where the player starts attacks { bucket, mean, confidence }
//   m.beat()                the rhythm of chained light swings { every, spread, after3, confidence, count }
//   m.flurry()              the cadence of rushed (mashed) swings { every, count }
//   m.predictBefore(cut)    the guess as it stood after the last token at or before `cut` (a brain
//                           asks with cut = now − its reaction delay: it never knows a press sooner)
//   m.observations()        every observation, strongest first (DESIGN §7.2 shape, without `plan`)
//   m.toJSON() / createOpponentModel().fromJSON(json)   the goblin's memory (DESIGN §12)
//
// What it keeps:
// - an n-gram predictor (orders 1 and 2) over the player's ACTION tokens (light, heavy,
//   roll-left/right/back/forward, guard, wait), with '^' marking the start of an exchange;
// - openers: the first action (not a wait) of each exchange; an exchange starts after a lull of
//   EXCHANGE_GAP seconds with no action;
// - reactions: what the player does within REACT_WINDOW seconds of the foe's wind-up (roll,
//   guard, trade blows, nothing), with how long it took;
// - roll sides, spacing (the distance at which the player swings), mashing (light swings
//   pressed before the combo's timing), patience (waiting or guarding close in).
// Counting: every observation keeps a raw count (what the Ledger may quote: "4 times") and a
// decayed weight (each new sample of the same kind multiplies the others by DECAY), so shares
// and confidence follow a player who changes habits while the counts stay honest.

export const ACTION_TOKENS = Object.freeze(['light', 'heavy', 'roll-left', 'roll-right', 'roll-back', 'roll-forward', 'guard', 'wait']);
export const MOVE_TOKENS = Object.freeze(['step-in', 'step-out']);
export const TOKENS = Object.freeze([...ACTION_TOKENS, ...MOVE_TOKENS]);
const ACTION = new Set(ACTION_TOKENS);
const ATTACKS = new Set(['light', 'heavy']);

export const MODEL = Object.freeze({
  decay: 0.92, // per new sample of the same kind: a habit fades over ~12 samples
  exchangeGap: 1.4, // seconds without an action: the next action opens a new exchange
  reactWindow: 1.0, // seconds after a wind-up in which an action counts as the reaction
  prior: 0.3, // additive smoothing for confidence (never 100% from a handful)
  evidence: 2.5, // confidence ramps as 1 - exp(-weight / evidence)
  dominance: [0.35, 0.65], // a share below the first counts for nothing, above the second fully
  rateDominance: [0.15, 0.45], // the same for rates (how often you mash, how often you wait):
  // mashing half your swings is a habit, even though half are in rhythm
  learnSteps: [1, 3, 5, 8, 12, 17, 23, 30, 40, 55, 75, 100],
  outadaptConfidence: 0.5, // a wrong prediction this sure is an out-adapt (DESIGN §7.4)
  habitMinPeak: 0.5, // a habit is "counted" once its share peaked at least here…
  habitMinCount: 4, // …over at least this many samples
  spacing: [1.5, 2.3], // close < 1.5 m <= mid < 2.3 m <= far
  // the beat: light swings that follow each other within `chain` seconds; a spread (mean deviation
  // of the interval) of `steady` seconds or more is no rhythm at all
  beat: { chain: 1.0, steady: 0.15, clip: 0.15, ema: 0.3 },
  history: 16, // predictions kept for predictBefore
});

// The value space of each kind (smoothing needs to know how many values a kind can take).
const KIND_VALUES = {
  opener: ['light', 'heavy', 'roll-left', 'roll-right', 'roll-back', 'roll-forward', 'guard'],
  'roll-side': ['left', 'right', 'back', 'forward'],
  reaction: ['roll', 'guard', 'trade', 'none'],
  spacing: ['close', 'mid', 'far'],
  mash: ['mash', 'timed'],
  guard: ['patient', 'active'],
};

function table() {
  return { w: {}, n: {}, since: {}, peak: {} };
}
function bump(t, value, at, decay) {
  for (const k in t.w) t.w[k] *= decay;
  t.w[value] = (t.w[value] || 0) + 1;
  t.n[value] = (t.n[value] || 0) + 1;
  if (t.since[value] == null) t.since[value] = at;
}
const sum = (o) => {
  let s = 0;
  for (const k in o) s += o[k];
  return s;
};
function shareOf(t, v) {
  const tot = sum(t.w);
  return tot > 0 ? (t.w[v] || 0) / tot : 0;
}
// Smoothed share times evidence times dominance: low with a handful of samples, rising toward
// the share, and near nothing when the player splits evenly (a coin flip is not a habit).
function confOf(t, v, values, range = MODEL.dominance) {
  const tot = sum(t.w);
  const w = t.w[v] || 0;
  if (w <= 0) return 0;
  const sm = (w + MODEL.prior) / (tot + MODEL.prior * values);
  const dom = Math.max(0, Math.min(1, (w / tot - range[0]) / (range[1] - range[0])));
  return sm * (1 - Math.exp(-w / MODEL.evidence)) * dom;
}
function best(t) {
  let bv = null;
  let bw = -1;
  for (const k in t.w)
    if (t.w[k] > bw) {
      bw = t.w[k];
      bv = k;
    }
  return bv;
}
const round = (x, k = 1000) => Math.round(x * k) / k;
const bucketOf = (d) => (d < MODEL.spacing[0] ? 'close' : d < MODEL.spacing[1] ? 'mid' : 'far');
const sideOf = (tok) => tok.slice(5); // 'roll-left' -> 'left'

export function createOpponentModel(opts = {}) {
  const decay = opts.decay ?? MODEL.decay;
  const T = {
    opener: table(),
    'roll-side': table(),
    reaction: table(),
    spacing: table(),
    mash: table(),
    guard: table(),
  };
  // n-gram rows: context -> table of next tokens
  let uni = table();
  let bi = {}; // 'light' -> table
  let tri = {}; // 'light>light' -> table
  const st = {
    samples: 0,
    stream: ['^'], // the last two action tokens (or '^' at an exchange start)
    lastActionAt: -Infinity, // last non-wait action
    windupAt: null, // an open reaction window
    windupAnswered: true,
    reactDelay: {}, // response -> EMA of seconds after the wind-up
    openDist: null, // EMA of the distance the player swings from
    openerDist: null, // EMA of the distance the player OPENS an exchange from
    lastPrediction: null, // made after the previous token (what the next will be)
    lastOpener: null, // the opener prediction at the start of an exchange
    history: [], // [{ at, prediction }] the guess standing after each token (predictBefore)
    lastLight: null, // { at, combo } the last light swing (the beat)
    beat: { every: null, spread: 0, after3: null, w: 0, n: 0 },
    flurry: { every: null, n: 0 },
  };

  const kindTotal = (k) => sum(T[k].w);

  function rowPredict(ctx2, ctx1) {
    // blend order 2, order 1 and the unigram by how much each has seen
    const r2 = tri[`${ctx2}>${ctx1}`];
    const r1 = bi[ctx1];
    const w2 = r2 ? sum(r2.w) : 0;
    const w1 = r1 ? sum(r1.w) : 0;
    const wu = sum(uni.w);
    const a2 = w2 >= 2 ? 0.6 : w2 > 0 ? 0.3 : 0;
    const a1 = w1 > 0 ? (1 - a2) * 0.8 : 0;
    const au = 1 - a2 - a1;
    const p = {};
    const add = (row, a, tot) => {
      if (!row || !(tot > 0) || !(a > 0)) return;
      for (const k in row.w) p[k] = (p[k] || 0) + (a * row.w[k]) / tot;
    };
    add(r2, a2, w2);
    add(r1, a1, w1);
    add(uni, au, wu);
    let next = null;
    let pb = 0;
    for (const k in p)
      if (p[k] > pb) {
        pb = p[k];
        next = k;
      }
    if (!next) return null;
    const ctxW = w2 >= 2 ? w2 : w1 || wu;
    const confidence = pb * (1 - Math.exp(-ctxW / (MODEL.evidence * 1.6)));
    return { next, confidence: round(confidence), given: [ctx2, ctx1].filter(Boolean) };
  }

  const model = {
    get samples() {
      return st.samples;
    },
    noteWindup(at) {
      model.tick(at);
      st.windupAt = at;
      st.windupAnswered = false;
    },
    tick(at) {
      if (st.windupAt != null && !st.windupAnswered && at - st.windupAt > MODEL.reactWindow) {
        bump(T.reaction, 'none', at, decay);
        st.windupAnswered = true;
      }
    },
    observe(token, info = {}) {
      const at = info.at ?? 0;
      const out = { learned: [], outadapted: null, habits: [], prediction: null };
      if (!TOKENS.includes(token)) return out;
      const before = snapshotCounts();
      model.tick(at);
      st.samples++;
      const isAction = ACTION.has(token);
      const dist = Number.isFinite(info.dist) ? info.dist : null;

      if (isAction) {
        const waitish = token === 'wait';
        // an answer to the foe's wind-up is a reaction, never how the player opens
        const reacting = st.windupAt != null && !st.windupAnswered && at - st.windupAt <= MODEL.reactWindow;
        const opens = !waitish && !reacting && at - st.lastActionAt >= MODEL.exchangeGap;
        // out-adapted? judged against the prediction that was standing for this token
        const standing = opens ? st.lastOpener : st.lastPrediction;
        if (!waitish && standing && standing.next !== 'wait' && standing.confidence >= MODEL.outadaptConfidence && standing.next !== token) {
          out.outadapted = { predicted: standing.next, actual: token, confidence: standing.confidence, opener: opens };
        }
        if (opens) {
          if (st.stream[st.stream.length - 1] !== '^') st.stream = ['^'];
          bump(T.opener, token, at, decay);
          if (ATTACKS.has(token) && dist != null) st.openerDist = st.openerDist == null ? dist : st.openerDist * 0.7 + dist * 0.3;
        }
        // n-gram (orders 1 and 2) over the action stream
        const [c2, c1] = st.stream.length >= 2 ? st.stream.slice(-2) : [null, st.stream[0]];
        if (c1) {
          bi[c1] ||= table();
          bump(bi[c1], token, at, decay);
        }
        if (c2 && c1) {
          tri[`${c2}>${c1}`] ||= table();
          bump(tri[`${c2}>${c1}`], token, at, decay);
        }
        bump(uni, token, at, decay);
        st.stream = [...st.stream, token].slice(-2);
        if (!waitish) st.lastActionAt = at;

        // reactions to the foe's wind-up
        if (st.windupAt != null && !st.windupAnswered && !waitish) {
          const since = info.sinceWindup ?? at - st.windupAt;
          if (since >= 0 && since <= MODEL.reactWindow) {
            const resp = token.startsWith('roll-') ? 'roll' : token === 'guard' ? 'guard' : 'trade';
            bump(T.reaction, resp, at, decay);
            const prev = st.reactDelay[resp];
            st.reactDelay[resp] = prev == null ? since : prev * 0.75 + since * 0.25;
            st.windupAnswered = true;
          }
        }
        if (token.startsWith('roll-')) bump(T['roll-side'], sideOf(token), at, decay);
        if (ATTACKS.has(token) && dist != null) {
          bump(T.spacing, bucketOf(dist), at, decay);
          st.openDist = st.openDist == null ? dist : st.openDist * 0.8 + dist * 0.2;
        }
        if (token === 'light' && (info.mash || (info.combo || 1) >= 2)) bump(T.mash, info.mash ? 'mash' : 'timed', at, decay);
        if (token === 'light') noteBeat(at, info);
        if (dist == null || dist <= 3.2) {
          if (waitish || token === 'guard') bump(T.guard, 'patient', at, decay);
          else if (ATTACKS.has(token)) bump(T.guard, 'active', at, decay);
        }
      }

      // what it will guess next
      out.prediction = rowPredict(st.stream.length >= 2 ? st.stream[0] : null, st.stream[st.stream.length - 1]);
      st.lastPrediction = out.prediction;
      st.history.push({ at, prediction: out.prediction });
      if (st.history.length > MODEL.history) st.history.shift();
      const op = model.opener();
      st.lastOpener = op.token ? { next: op.token, confidence: op.confidence } : null;

      // which observations are new or crossed a step, which habits faded
      const after = snapshotCounts();
      for (const [key, n] of after) {
        const was = before.get(key) || 0;
        if (MODEL.learnSteps.some((s) => was < s && n >= s)) {
          const o = model.observations().find((x) => x.key === key);
          if (o) out.learned.push(o);
        }
      }
      out.habits = checkHabits();
      return out;
    },

    predict() {
      return rowPredict(st.stream.length >= 2 ? st.stream[0] : null, st.stream[st.stream.length - 1]);
    },
    // The guess as it stood after the last token at or before `cut`: what a foe that sees the
    // player `now − cut` seconds late may know (never a press it has not seen yet).
    predictBefore(cut) {
      for (let i = st.history.length - 1; i >= 0; i--) if (st.history[i].at <= cut + 1e-9) return st.history[i].prediction;
      return null;
    },
    // The rhythm of chained light swings: how long from one to the next (every), how evenly
    // (spread), how long after a third swing the next begins (after3). Confidence: evidence (decayed
    // like every count) times steadiness; an uneven rhythm is no beat.
    beat() {
      const b = st.beat;
      if (b.every == null) return { every: null, spread: null, after3: null, confidence: 0, count: 0 };
      const steady = Math.max(0, Math.min(1, 1 - b.spread / MODEL.beat.steady));
      return { every: round(b.every), spread: round(b.spread), after3: b.after3 == null ? null : round(b.after3), confidence: round((1 - Math.exp(-b.w / MODEL.evidence)) * steady), count: b.n };
    },
    // The cadence of rushed swings (each starts when the fumbled one before it ends).
    flurry() {
      return { every: st.flurry.every == null ? null : round(st.flurry.every), count: st.flurry.n };
    },
    opener() {
      const t = T.opener;
      const token = best(t);
      return {
        token,
        confidence: token ? round(confOf(t, token, KIND_VALUES.opener.length)) : 0,
        count: token ? t.n[token] : 0,
        share: token ? round(shareOf(t, token)) : 0,
      };
    },
    reaction() {
      const t = T.reaction;
      const token = best(t);
      return {
        token,
        confidence: token ? round(confOf(t, token, KIND_VALUES.reaction.length)) : 0,
        delay: token && st.reactDelay[token] != null ? round(st.reactDelay[token]) : null,
        count: token ? t.n[token] : 0,
      };
    },
    // The chance-weighted confidence of one particular reaction (the brain asks "will it roll?").
    reactionConfidence(resp) {
      return round(confOf(T.reaction, resp, KIND_VALUES.reaction.length));
    },
    reactionDelay: (resp) => st.reactDelay[resp] ?? null,
    reactionCount: (resp) => T.reaction.n[resp] || 0,
    rollSide() {
      const t = T['roll-side'];
      const side = best(t);
      return {
        side,
        confidence: side ? round(confOf(t, side, KIND_VALUES['roll-side'].length)) : 0,
        count: side ? t.n[side] : 0,
      };
    },
    mash() {
      return {
        share: round(shareOf(T.mash, 'mash')),
        confidence: round(confOf(T.mash, 'mash', 2, MODEL.rateDominance)),
        count: T.mash.n.mash || 0,
      };
    },
    patience() {
      return {
        share: round(shareOf(T.guard, 'patient')),
        confidence: round(confOf(T.guard, 'patient', 2, MODEL.rateDominance)),
        count: T.guard.n.patient || 0,
      };
    },
    spacing() {
      const b = best(T.spacing);
      return {
        bucket: b,
        mean: st.openDist == null ? null : round(st.openDist, 100),
        opener: st.openerDist == null ? null : round(st.openerDist, 100),
        confidence: b ? round(confOf(T.spacing, b, 3)) : 0,
        count: b ? T.spacing.n[b] : 0,
      };
    },

    // Every observation the model really holds, strongest first (DESIGN §7.2, without `plan`:
    // the brain adds the counter it uses).
    observations() {
      const out = [];
      const push = (kind, prefix, t, values) => {
        for (const v in t.n) {
          if (!t.n[v]) continue;
          if (kind === 'mash' && v !== 'mash') continue;
          if (kind === 'guard' && v !== 'patient') continue;
          out.push({
            key: kind === 'mash' ? 'mash' : `${prefix}:${v}`,
            kind,
            subject: v,
            count: t.n[v],
            share: round(shareOf(t, v)),
            confidence: round(confOf(t, v, values, kind === 'mash' || kind === 'guard' ? MODEL.rateDominance : MODEL.dominance)),
            since: t.since[v],
          });
        }
      };
      push('opener', 'opener', T.opener, KIND_VALUES.opener.length);
      push('roll-side', 'roll-side', T['roll-side'], 4);
      push('reaction', 'reaction', T.reaction, 4);
      push('spacing', 'spacing', T.spacing, 3);
      push('mash', 'mash', T.mash, 2);
      push('guard', 'guard', T.guard, 2);
      // the strongest follow-up of each action (order 1), when it has been seen a few times
      for (const ctx in bi) {
        if (ctx === '^') continue;
        const row = bi[ctx];
        const nx = best(row);
        if (!nx || (row.n[nx] || 0) < 2) continue;
        out.push({
          key: `after:${ctx}>${nx}`,
          kind: 'next',
          subject: `${ctx}>${nx}`,
          count: row.n[nx],
          share: round(shareOf(row, nx)),
          confidence: round(confOf(row, nx, ACTION_TOKENS.length)),
          since: row.since[nx],
        });
      }
      for (const o of out) if (o.kind === 'reaction' && st.reactDelay[o.subject] != null) o.delay = round(st.reactDelay[o.subject]);
      for (const o of out) if (o.kind === 'spacing' && st.openDist != null) o.mean = round(st.openDist, 100);
      out.sort((a, b) => b.confidence - a.confidence || b.count - a.count || (a.key < b.key ? -1 : 1));
      return out;
    },

    toJSON() {
      return JSON.parse(JSON.stringify({ v: 1, T, uni, bi, tri, samples: st.samples, reactDelay: st.reactDelay, openDist: st.openDist, openerDist: st.openerDist, beat: st.beat, flurry: st.flurry }));
    },
    fromJSON(j) {
      if (!j || j.v !== 1) return model;
      for (const k of Object.keys(T)) if (j.T?.[k]) T[k] = fixTable(j.T[k]);
      uni = fixTable(j.uni);
      bi = Object.fromEntries(Object.entries(j.bi || {}).map(([k, v]) => [k, fixTable(v)]));
      tri = Object.fromEntries(Object.entries(j.tri || {}).map(([k, v]) => [k, fixTable(v)]));
      st.samples = j.samples | 0;
      st.reactDelay = { ...(j.reactDelay || {}) };
      st.openDist = Number.isFinite(j.openDist) ? j.openDist : null;
      st.openerDist = Number.isFinite(j.openerDist) ? j.openerDist : null;
      const num = (x) => (Number.isFinite(x) ? x : null);
      if (j.beat) st.beat = { every: num(j.beat.every), spread: num(j.beat.spread) ?? 0, after3: num(j.beat.after3), w: num(j.beat.w) ?? 0, n: j.beat.n | 0 };
      if (j.flurry) st.flurry = { every: num(j.flurry.every), n: j.flurry.n | 0 };
      st.history = [];
      st.lastLight = null;
      // times from another session mean nothing here: everything was seen "before"
      const old = (t) => {
        for (const k in t.since) t.since[k] = -1;
      };
      for (const t of [...Object.values(T), uni, ...Object.values(bi), ...Object.values(tri)]) old(t);
      st.stream = ['^'];
      st.lastActionAt = -Infinity;
      return model;
    },
  };

  // A light swing: does it keep a beat (chained to the one before, within MODEL.beat.chain)?
  function noteBeat(at, info) {
    const c = info.combo || 1;
    const last = st.lastLight;
    const b = st.beat;
    const k = MODEL.beat.ema;
    const gap = last ? at - last.at : Infinity;
    if (gap <= MODEL.beat.chain && c >= 2 && !info.mash) {
      // a chained swing: the beat
      // one late or early swing moves the beat a little, never all the way (clipped)
      const dev = b.every == null ? 0 : Math.min(MODEL.beat.clip, Math.abs(gap - b.every));
      b.spread = b.every == null ? 0 : b.spread * (1 - k) + dev * k;
      const g2 = b.every == null ? gap : Math.max(b.every - MODEL.beat.clip, Math.min(b.every + MODEL.beat.clip, gap));
      b.every = b.every == null ? gap : b.every * (1 - k) + g2 * k;
      b.w = b.w * decay + 1;
      b.n++;
    } else {
      b.w *= decay; // a swing out of any rhythm weakens the one it knew
      if (last && last.combo >= 3 && c === 1 && !info.mash && gap <= MODEL.beat.chain + 0.3) b.after3 = b.after3 == null ? gap : b.after3 * (1 - k) + gap * k;
    }
    if (info.mash && gap <= MODEL.beat.chain) {
      st.flurry.every = st.flurry.every == null ? gap : st.flurry.every * (1 - k) + gap * k;
      st.flurry.n++;
    }
    st.lastLight = { at, combo: c };
  }

  function fixTable(t) {
    const o = table();
    for (const f of ['w', 'n', 'since', 'peak']) for (const [k, v] of Object.entries(t?.[f] || {})) if (Number.isFinite(v)) o[f][k] = v;
    return o;
  }

  function snapshotCounts() {
    const m = new Map();
    for (const o of model.observations()) m.set(o.key, o.count);
    return m;
  }

  // A counted habit (peaked at >= habitMinPeak share over >= habitMinCount samples) whose share
  // fell below half its peak: the player changed it. Fires once per peak.
  function checkHabits() {
    const out = [];
    const kinds = [
      ['opener', 'opener'],
      ['roll-side', 'roll-side'],
      ['reaction', 'reaction'],
      ['spacing', 'spacing'],
      ['mash', 'mash'],
      ['guard', 'guard'],
    ];
    for (const [kind, prefix] of kinds) {
      const t = T[kind];
      for (const v in t.n) {
        if (kind === 'mash' && v !== 'mash') continue;
        if (kind === 'guard' && v !== 'patient') continue;
        const s = shareOf(t, v);
        const pk = t.peak[v] || 0;
        if (t.n[v] >= MODEL.habitMinCount && s > pk) t.peak[v] = s;
        else if (pk >= MODEL.habitMinPeak && s < pk / 2) {
          out.push({ key: kind === 'mash' ? 'mash' : `${prefix}:${v}`, peakShare: round(pk), share: round(s) });
          t.peak[v] = s; // re-arm only when a new peak builds
        }
      }
    }
    return out;
  }

  if (opts.json) model.fromJSON(opts.json);
  return model;
}
