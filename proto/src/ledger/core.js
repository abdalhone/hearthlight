// The Ledger's rules, pure (proto/DESIGN.md §10): its stages and their gates, the hidden meter,
// the awakening test, Foresight's fairness and Truth-sense's threshold. No DOM, no game object:
// index.js feeds it facts and play time; the tests drive it directly.
//
//   const L = createLedgerCore({ stage, meter, outadapts, played })   // kept from an earlier run (Play again)
//   L.tick(dt)                                       // play time (only while the game runs)
//   L.noteSamples(foeId, n) / L.notePrediction(foeId, p) / L.noteToken(foeId, token)
//   L.canAwaken(foeId, { inFight }) -> bool          // stage 0 only
//   L.noteFight(foeId) / L.canAwakenLate(foeId, { quiet, ended }) -> bool   // the fight ended early
//   L.awaken() / L.gain(reason, conf) / L.fill() / L.ready() -> bool / L.stageUp() -> stage
//   L.foresight(evt, now, { ms, cards }) -> { until } | null
//   L.flicker(strength, threshold) -> bool

import { LEDGER, gateFor } from './gates.js';

// A kept stage brings its way toward the next stage with it (`meter`, `outadapts`): Play again keeps
// the Ledger's growth; its time gates start over with the run. Asleep (stage 0), its way toward the
// awakening is the player's own play (`played`, seconds): the four minutes are theirs, not one
// run's, so a player whose chapters end before minute 4 still meets it in a later run.
export function createLedgerCore({ stage = 0, meter = 0, outadapts = 0, played = 0, gates = LEDGER } = {}) {
  const G = gates;
  const L = {
    stage: Math.max(0, Math.min(4, stage | 0)),
    meter: 0,
    playTime: 0,
    stageAt: 0, // play time the current stage began (a kept stage counts from the run's start)
    outadaptsInStage: 0,
    hookSeen: false,
    quill: 0, // Steady Quill levels
    sight: 0, // Long Sight levels
    lastGhost: -Infinity,
    foes: new Map(), // foeId -> { samples, preds, trues, fought }
    get meterMax() {
      return gateFor(L.stage, G)?.meter ?? 0;
    },

    tick(dt) {
      if (dt > 0) L.playTime += dt;
    },
    foe(id) {
      let f = L.foes.get(id);
      if (!f) L.foes.set(id, (f = { samples: 0, preds: [], trues: 0, fought: false }));
      return f;
    },
    // It fought you (seen in its fight: within reach and engaged, or close by).
    noteFight(id) {
      L.foe(id).fought = true;
    },
    // Its model truly learned you: enough of your actions seen, a prediction come true.
    learned(id) {
      const f = L.foes.get(id);
      return !!f && f.samples >= G.awaken.minSamples && f.trues >= G.awaken.minTrue;
    },
    noteSamples(id, n) {
      L.foe(id).samples = Math.max(L.foe(id).samples, n | 0);
    },
    // The foe's prediction of your next action ({ next, confidence }), made at game time `at`.
    // Predictions queue up: FIGHT may publish the next one in the same step as your action.
    notePrediction(id, p, at = 0) {
      if (!p || !p.next) return;
      const f = L.foe(id);
      f.preds.push({ next: p.next, confidence: +p.confidence || 0, at });
      if (f.preds.length > 8) f.preds.shift();
    },
    // Your next action came at `at`: did the last prediction made before it come true?
    noteToken(id, token, at = Infinity) {
      const f = L.foe(id);
      const before = f.preds.filter((q) => q.at < at);
      const p = before[before.length - 1];
      if (p && p.confidence >= G.awaken.trueConfidence && p.next === token) f.trues++;
      f.preds = f.preds.filter((q) => q.at >= at);
    },
    // Stage 0 → 1: the brief's awakening, exactly.
    canAwaken(id, { inFight = false } = {}) {
      if (L.stage !== 0 || !inFight) return false;
      return L.playTime >= G.awaken.minPlay && L.learned(id);
    },
    // Stage 0 → 1 after a fight that ended before minute 4: the foe fought you and truly learned
    // you, its fight is over (`ended`: beaten, or gone), minute 4 has passed, and this is a quiet
    // moment (index.js decides what is quiet).
    canAwakenLate(id, { quiet = false, ended = false } = {}) {
      if (L.stage !== 0 || !quiet || !ended) return false;
      return !!L.foes.get(id)?.fought && L.playTime >= G.awaken.minPlay && L.learned(id);
    },
    awaken() {
      if (L.stage !== 0) return false;
      L.stage = 1;
      L.meter = 0;
      L.stageAt = L.playTime;
      L.outadaptsInStage = 0;
      return true;
    },
    // The hidden meter (only while awake and not at the last stage).
    gain(reason, confidence = 0) {
      if (L.stage < 1 || L.stage >= 4) return 0;
      let base = 0;
      if (reason === 'outadapted') {
        base = G.gain.outadapted + G.gain.outadaptedConf * Math.max(0, Math.min(1, confidence));
        L.outadaptsInStage++;
      } else if (reason === 'habit') base = G.gain.habit;
      else if (reason === 'beaten') base = G.gain.beaten;
      else if (reason === 'escaped') base = G.gain.escaped;
      const add = base * (1 + G.gain.steadyQuill * L.quill);
      const before = L.meter;
      L.meter = Math.min(L.meterMax, L.meter + add);
      return L.meter - before;
    },
    // A Page Turns: the meter to its mark (the time gate still holds).
    fill() {
      if (L.stage < 1 || L.stage >= 4) return false;
      L.meter = L.meterMax;
      return true;
    },
    // Every gate of the next stage open?
    ready() {
      const g = gateFor(L.stage, G);
      if (!g || L.stage < 1) return false;
      if (L.meter < g.meter) return false;
      if (L.playTime - L.stageAt < g.minAfter) return false;
      if (g.minOutadapts && L.outadaptsInStage < g.minOutadapts) return false;
      if (g.hook && !L.hookSeen) return false;
      return true;
    },
    // Why not yet (tests, the F3 overlay; never shown to a player).
    blockers() {
      const g = gateFor(L.stage, G);
      if (!g) return ['last stage'];
      const out = [];
      if (L.meter < g.meter) out.push('meter');
      if (L.playTime - L.stageAt < g.minAfter) out.push('time');
      if (g.minOutadapts && L.outadaptsInStage < g.minOutadapts) out.push('outadapts');
      if (g.hook && !L.hookSeen) out.push('hook');
      return out;
    },
    stageUp() {
      if (!L.ready()) return 0;
      L.stage++;
      L.meter = 0;
      L.stageAt = L.playTime;
      L.outadaptsInStage = 0;
      return L.stage;
    },
    // Foresight (DESIGN §10.3): only at stage 3+, only on a confident commitment the foe really
    // made, never before the event, shown for at most maxMs and never past the moment it acts,
    // with a cooldown.
    cooldown() {
      return Math.max(G.foresight.minCooldown, G.foresight.cooldown - G.foresight.cooldownPerCard * L.sight);
    },
    foresight(evt, now, { ms = G.foresight.ms } = {}) {
      if (L.stage < 3 || !evt) return null;
      if (!(evt.confidence >= G.foresight.minConfidence)) return null;
      const at = Number.isFinite(evt.at) ? evt.at : now;
      const actsAt = Number.isFinite(evt.actsAt) ? evt.actsAt : -Infinity;
      if (actsAt - at < G.foresight.minLead) return null;
      if (now < at) return null; // never before the event
      if (now - L.lastGhost < L.cooldown()) return null;
      const show = Math.min(Math.max(0, ms), G.foresight.maxMs) / 1000;
      const until = Math.min(now + show, actsAt);
      if (until <= now) return null;
      L.lastGhost = now;
      return { from: now, until };
    },
    flicker(strength, threshold = G.truth.threshold) {
      return L.stage >= 4 && Number.isFinite(strength) && strength >= threshold;
    },
  };
  if (L.stage >= 1 && L.stage < 4) {
    L.meter = Math.max(0, Math.min(L.meterMax, +meter || 0));
    L.outadaptsInStage = Math.max(0, outadapts | 0);
  }
  if (L.stage === 0) L.playTime = Math.max(0, Number.isFinite(+played) ? +played : 0);
  return L;
}
