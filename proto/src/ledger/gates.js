// The Ledger's gates and numbers, all in one place (proto/DESIGN.md §10, the brief's "The Ledger
// is earned over time"). Tune here. Times are seconds of PLAY time: game time while the game runs
// (a pause, a panel that pauses, a hidden tab: none of them count). Tests and browser checks
// fast-forward the clock through `game.ledger.test` (a hook no player ever sees).

export const STAGES = Object.freeze(['', 'Whispers', 'Tallies', 'Foresight', 'Truth-sense']);
export const STAGE_NUMERAL = Object.freeze(['', 'I', 'II', 'III', 'IV']);

export const LEDGER = Object.freeze({
  // Stage 1: the awakening. Never in the first minutes, never outside a learning foe's fight,
  // and only once the foe's model has truly learned something.
  awaken: Object.freeze({
    minPlay: 240, // at least 4 minutes of play
    minSamples: 6, // the foe's model has seen at least 6 of your actions…
    minTrue: 1, // …and one of its predictions came true
    trueConfidence: 0.3, // a prediction this sure counts when the next action matches it
    // The fight ended before minute 4 (the foe beaten or gone) after it had fought you and truly
    // learned you: the Ledger wakes later, at the first quiet moment after minute 4, telling what
    // it watched. Quiet: no foe within `quietFoe` m, no cut-in, no card or panel open, the player
    // on their feet, and all of that for `quietFor` seconds of play.
    quietFoe: 12,
    quietFor: 1.2,
  }),
  // A moment (the awakening, a stage-up) in a fight takes your view: a cut-in, ink over the screen.
  // It waits for a lull of the fight (the level-up pick's: no blow winding up or landing within
  // `lullNear` m for `lullAfter` s of play, you not mid-swing or mid-roll, no cut-in running) and the
  // fight holds its breath while it plays: time at `hold.scale` for `hold.ms` of real time (the
  // cut-in ends with it and the ink starts to fade), then back to full over `hold.backMs`. A fight
  // is near when a foe, or someone fighting you, stands within `fightNear` m.
  moment: Object.freeze({ fightNear: 12, lullNear: 8, lullAfter: 0.9, hold: Object.freeze({ scale: 0.06, ms: 2000, backMs: 400 }) }),
  // Asleep, its clock is the player's own play across runs (Play again, a reload): saved this often
  // (seconds of play) and when a run ends, so a chapter that ends before minute 4 is not lost.
  savePlayEvery: 5,
  // Stage 2: the meter full (out-adapting several times) and 5 minutes after the awakening.
  toTallies: Object.freeze({ meter: 60, minAfter: 300 }),
  // Stage 3: rare in a first run: the meter full again by out-adapting after Tallies, enough
  // separate out-adapts, and 4 minutes after Tallies.
  toForesight: Object.freeze({ meter: 100, minAfter: 240, minOutadapts: 8 }),
  // Stage 4: never before the hook; the meter full once more, a minute after Foresight.
  toTruth: Object.freeze({ meter: 60, minAfter: 60 }),
  // What fills the hidden meter (DESIGN §10.1); only while the Ledger is awake (stage 1..3).
  gain: Object.freeze({
    outadapted: 10, // it predicted you (confidence >= 0.5) and you did something else
    outadaptedConf: 6, // + this × the prediction's confidence
    habit: 15, // a counted habit of yours fell below half its peak
    beaten: 25, // a learning foe beaten
    escaped: 8, // a learning foe fled and got away
    steadyQuill: 0.3, // per Steady Quill card level: +30% to every gain
  }),
  // Foresight (DESIGN §10.3): fair by construction.
  foresight: Object.freeze({
    minConfidence: 0.6,
    minLead: 0.15, // the foe acts at least this long after it commits
    ms: 350, // how long the ghost shows (mods 'foresightMs' raises it)…
    maxMs: 900, // …never longer
    cooldown: 6, // seconds between two ghosts…
    cooldownPerCard: 1.5, // …Long Sight shortens it…
    minCooldown: 3, // …never below this
  }),
  // Truth-sense (DESIGN §10.4).
  truth: Object.freeze({ threshold: 0.5, flickerMs: 1600 }),
  // How much it reads (mods 'ledgerClarity', 'ledgerReach'; Focus raises both).
  clarity: 1, // base: lines per foe = 1 + floor(clarity)
  reach: 14, // base metres it reads a foe from
  popMs: 5200, // the small slip it pops when it has something new
  keepLines: 60,
});

// The tunable gates for a stage-up from `stage` (null at the last stage).
export function gateFor(stage, G = LEDGER) {
  if (stage === 1) return { meter: G.toTallies.meter, minAfter: G.toTallies.minAfter };
  if (stage === 2) return { meter: G.toForesight.meter, minAfter: G.toForesight.minAfter, minOutadapts: G.toForesight.minOutadapts };
  if (stage === 3) return { meter: G.toTruth.meter, minAfter: G.toTruth.minAfter, hook: true };
  return null;
}
