// The Thornwood Goblin's brain (proto/DESIGN.md §7.3): a utility brain that reads its opponent
// model and counters the player's habits. Pure and seeded (the AI hands it a forked rng), so a
// fight replays exactly in Node.
//
//   const brain = createGoblinBrain({ model, rng, kit });
//   brain.think(view) -> decision
//     view: { self, t, seen (the player as seen >= 220 ms ago: ai/perception.js), delay, model,
//             room(x, z) -> bool (optional: can it stand there? the walkable ground, no solid),
//             canFlee (optional, default true) }
//     decision: { action: 'approach' | 'circle' | 'back-off' | 'stab' | 'lunge' | 'feint' | 'dirt' |
//                 'sidestep' | 'flee' | 'hold', move {x,z}, face, aim {x,z}, dir {x,z}, tell,
//                 plan (a PLAN code or null), against (the predicted token), confidence, miss }
//   brain.counters  { [PLAN]: { active, uses, landed, missed } }
//   planFor(obs, model)  the counter the brain uses against an observation now (snapshot's `plan`)
//
// What it does, every ~0.1 s, scoring each choice: approach, circle, back off, stab, lunge,
// feint, throw dirt, sidestep the predicted attack, flee when badly hurt. A prediction's
// confidence raises the score of its counter:
//   sidestep-first-swing   it expects your opener (a light swing): it hops aside as you close in,
//                          then stabs into the swing's recovery
//   punish-heavy-windup    the same against a heavy opener (its long wind-up and recovery)
//   sidestep-second-swing  you mash: it hops aside from the next swing of the flurry
//   stab-recovery          a mashed (fumbled) swing has a long recovery: it stabs into it
//   circle-to-roll-side    you roll the same way after its wind-up, after the same delay: its
//                          lunge goes where your roll ends, timed for the end of your roll's
//                          untouchable moment
//   feint-bait             you answer a wind-up the same way: it fakes one to draw it
//   dirt-on-guard          you guard and wait: it throws dirt in your eyes
//   lunge-impatient        you are patient: it grows impatient and commits to a lunge that leaves
//                          it open (this is how a patient player wins)
//   keep-distance / close-in   it fights at the range you like least
// Predictions drive counters (its n-gram's guess of your next move, as it stood when it last SAW
// you: model.predictBefore(now − its reaction delay); never a press it has not seen):
//   slip-the-beat          your light swings keep a steady beat: it crouches, then hops aside
//                          just as the swing it expects lands (timed to your rhythm), its stab
//                          winding up through the hop, and darts in to stab your recovery
//   wait-out-flurry        you rush your swings (a flurry): it waits just beyond your reach,
//                          lets a rushed swing pass (or slips it) and strikes the stumble after
//   outstep-heavy          it expects a heavy blow: it keeps out of its reach, steps back as it
//                          winds up, and strikes the long recovery of the blow that found nothing
//   meet-the-roll          it expects a roll to one side next: its lunge goes where the roll
//                          ends, timed for the end of the roll's untouchable moment
//   flank-guard            it expects your guard: it circles to the side the guard leaves open
//                          and stabs from there (dirt when it is ready: dirt-on-guard)
// Fair (§7.3): it only sees the player as of FAIR.reaction ago (more when staggered); every
// counter or attack it commits to has a miss chance that falls as confidence rises but never
// below FAIR.missFloor; every attack has a readable wind-up; stamina limits it. A goblin: quick,
// dirty, cowardly when losing; no magic.

import { facingOf, angleDiff } from '../core/math.js';
import { sideDir, ROLL, GUARD, HEAVY } from '../combat/kit.js';

const GUARD_ARC = GUARD.arc; // a guard covers this far either side of where you face

export const FAIR = Object.freeze({
  reaction: 0.22, // seconds: the youngest view of the player a brain ever gets
  staggered: 0.15, // more while staggered or hurt
  think: 0.1, // seconds between decisions
  missFloor: 0.15,
  missBase: 0.55,
  missSlope: 0.6,
  tell: 0.15, // the crouch before a sidestep (Foresight's ai:intent needs >= 0.15 s)
});
export const PLAN_MIN = 0.3; // an observation this sure has a counter in use
// It bets on a habit only as far as it has SEEN it: what it acts on is the model's confidence
// times its experience of that habit, 1 − exp(−count / SURE.count). A habit seen a handful of
// times is a hunch (its counters come late, clumsy, often not at all); seen dozens of times, a
// certainty. (The n-gram's guess of the next move carries its own evidence.)
// It needs more of the rarer moves (how you open an exchange, which way you roll, what you do
// when it winds up: a handful a round) than of your swings (dozens a round) before it bets.
export const SURE = Object.freeze({ count: 12, opener: 20, 'roll-side': 20, reaction: 20 });
export const experience = (count, kind = null) => 1 - Math.exp(-Math.max(0, count || 0) / (SURE[kind] || SURE.count));
export const sureOf = (confidence, count, kind = null) => Math.round((confidence || 0) * experience(count, kind) * 1000) / 1000;
export const INTENT_MIN = 0.6; // ai:intent (Foresight) only for predictions this sure
export const PLANS = Object.freeze([
  'sidestep-first-swing',
  'stab-recovery',
  'sidestep-second-swing',
  'lunge-impatient',
  'circle-to-roll-side',
  'dirt-on-guard',
  'keep-distance',
  'close-in',
  'punish-heavy-windup',
  'feint-bait',
  // counters its predictions drive (round 2)
  'slip-the-beat',
  'wait-out-flurry',
  'outstep-heavy',
  'meet-the-roll',
  'flank-guard',
]);
// A mash share this high is a flurry (most of your swings rushed): it waits it out.
export const FLURRY = 0.5;
// The slip: its hop starts this long before the blow it expects lands (its untouchable moment,
// 0.27 s, covers the blow); it gives up on a beat that would need a crouch longer than SLIP.maxTell.
export const SLIP = Object.freeze({ lead: 0.18, latest: 0.04, maxTell: 0.42, ready: 0.5, land: 2.4, landClose: 2.0, leadBeat: 0.21, retreat: 0.55 });
// The light swing's wind-up as the goblin knows it (the kit's numbers are no secret): when the
// blow of a swing that starts lands.
const SWING_HIT = 0.13;
const BAIT_DRIFT = 1.5; // m/s: it drifts in during its crouch when it baits your opener
// You roll on its every wind-up: it feints again and again; after this many rolls it saw within
// `within` seconds, it strikes for real (rolls cost stamina; it has seen you tire).
export const WINDED = Object.freeze({ rolls: 3, within: 3.2, again: 0.75 });

// The chance a committed counter or attack fails: falls as confidence rises, never below the floor.
export function missChance(confidence = 0) {
  const c = Math.max(0, Math.min(1, confidence || 0));
  return Math.max(FAIR.missFloor, FAIR.missBase - FAIR.missSlope * c);
}

// The side a lunge can meet a roll at: known only when both are known, which way you roll AND
// that you roll when it winds up (the timing), and never 'forward'. The brain's own test.
export function knownRollSide(model) {
  if (!model) return null;
  const rs = model.rollSide();
  const rollC = sureOf(model.reactionConfidence('roll'), model.reactionCount ? model.reactionCount('roll') : 99, 'reaction');
  return rs.side && rs.side !== 'forward' && sureOf(rs.confidence, rs.count, 'roll-side') >= PLAN_MIN && rollC >= PLAN_MIN ? rs.side : null;
}

// The counter used against an observation, when it is sure enough (DESIGN §7.2 `plan`). With the
// model, it is exactly the counter the brain uses (the Ledger quotes it: it must be true): a roll
// side only once the timing is known too (then the lunge meets the roll); a roll on its wind-up
// draws a feint while the side is unknown, the lunge once it is known.
// A flurry it knows (most of your swings rushed, seen often enough to bet on).
export function flurryKnown(model) {
  const m = model?.mash?.();
  return !!(m && sureOf(m.confidence, m.count) >= PLAN_MIN && m.share >= FLURRY);
}
// A steady beat of chained light swings it can time a slip to.
export function beatKnown(model) {
  const b = model?.beat?.();
  return !!(b && b.every && sureOf(b.confidence, b.count) >= PLAN_MIN);
}

export function planFor(obs, model = null) {
  if (!obs) return null;
  const sure = obs.kind === 'next' ? obs.confidence : sureOf(obs.confidence, obs.count, obs.kind);
  if (!(sure >= PLAN_MIN)) return null;
  const k = obs.key;
  // what follows what (its n-gram): the counter to the move it expects next
  if (obs.kind === 'next') {
    const [from, to] = String(obs.subject).split('>');
    if (to === 'light') return from === 'light' && beatKnown(model) && !flurryKnown(model) ? 'slip-the-beat' : null; // a flurry it waits out instead
    if (to === 'heavy') return 'outstep-heavy';
    if (to === 'guard') return 'flank-guard';
    // a roll it expects next: the lunge to where it ends (the reaction it knows, or this guess)
    if (to && to.startsWith('roll-') && to !== 'roll-forward') return model && knownRollSide(model) === to.slice(5) ? 'circle-to-roll-side' : 'meet-the-roll';
    return null;
  }
  if (k === 'opener:light') return 'sidestep-first-swing';
  if (k === 'opener:heavy') return 'punish-heavy-windup';
  if (k === 'opener:guard') return 'dirt-on-guard';
  if (k.startsWith('roll-side:')) return !model || knownRollSide(model) === obs.subject ? 'circle-to-roll-side' : null;
  if (k === 'reaction:roll') return model && knownRollSide(model) ? 'circle-to-roll-side' : 'feint-bait';
  if (k === 'reaction:guard') return 'dirt-on-guard';
  if (k === 'mash') return (obs.share ?? 0) >= FLURRY ? 'wait-out-flurry' : 'stab-recovery';
  if (k === 'guard:patient') return 'lunge-impatient';
  // the range it keeps against yours; it claims none while a flurry's or a beat's own range may
  // take its place (the Ledger only says what is always true)
  if (k === 'spacing:close') return model && (flurryKnown(model) || beatKnown(model)) ? null : 'keep-distance';
  if (k === 'spacing:far') return model && (flurryKnown(model) || beatKnown(model)) ? null : 'close-in';
  return null;
}

const ROLL_DIST = ROLL.speed * ROLL.time;
// The farthest a lunge can strike from where it stands: its dash and its blade (a body it aims at
// farther off is out of reach when the blow lands).
export const lungeReach = (kit) => (kit?.lunge?.dash?.max ?? 0) + (kit?.lunge?.reach ?? 0);
// Where a body moving `dist` metres along `dir` from `from` ends, when what blocks its way turns
// it: like the world's push-out, a body that meets the rim or a rock slides along it (the nearest
// free turn of its way, at the part of its speed that goes that way). `room(x, z)`: can a body
// stand there. Without `room`, a straight line.
const SLIDE_TURNS = [0.35, 0.7, 1.05, 1.4];
export function slideAlong(from, dir, dist, room = null, step = 0.15) {
  let x = from.x;
  let z = from.z;
  let left = Math.max(0, dist);
  while (left > 1e-6) {
    const s = Math.min(step, left);
    left -= s;
    let nx = x + dir.x * s;
    let nz = z + dir.z * s;
    if (room && !room(nx, nz)) {
      let found = false;
      for (const turn of SLIDE_TURNS) {
        for (const sg of [1, -1]) {
          const c = Math.cos(turn * sg);
          const sn = Math.sin(turn * sg);
          const tx = dir.x * c - dir.z * sn;
          const tz = dir.x * sn + dir.z * c;
          const k = s * Math.cos(turn);
          if (room(x + tx * k, z + tz * k)) {
            nx = x + tx * k;
            nz = z + tz * k;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      if (!found) break; // stopped dead
    }
    x = nx;
    z = nz;
  }
  return { x, z };
}

export function createGoblinBrain({ model, rng, kit }) {
  const s = {
    follow: null, // a planned next move: { at, until, make(view) }
    imp: 0, // impatience (grows against a patient player)
    lastSidestep: -9,
    dirtReady: 0,
    feintReady: 0,
    attackReady: 0.8,
    circleDir: 1,
    circleFlipAt: 0,
    hesitateUntil: 0,
    lastSeenAttackAt: -9,
    guardSeenSince: null,
    rollsSeen: [], // when it saw you start a roll (each roll once)
    lastRollEnds: null,
    slipReady: 0, // the next slip (it needs its feet under it between two)
    slipped: null, // the swing it last slipped (its start time): one slip per swing
    retreatUntil: -1, // after a slip's dart: out of reach
  };
  const counters = Object.fromEntries(PLANS.map((p) => [p, { active: false, uses: 0, landed: 0, missed: 0 }]));

  function refreshActive() {
    for (const p of PLANS) counters[p].active = false;
    for (const o of model.observations()) {
      const p = planFor(o, model);
      if (p) counters[p].active = true;
    }
  }

  // Where the player is now, as far as it can guess from what it saw (its own extrapolation).
  function estimate(v) {
    const sn = v.seen;
    const age = Math.max(0, v.t - sn.t);
    if (sn.rolling && sn.rollDir) {
      const left = Math.max(0, Math.min(age, (sn.rollEnds ?? sn.t) - sn.t));
      const sp = ROLL.speed;
      return { x: sn.x + sn.rollDir.x * sp * left, z: sn.z + sn.rollDir.z * sp * left };
    }
    const k = Math.min(age, 0.35);
    return { x: sn.x + sn.vx * k, z: sn.z + sn.vz * k };
  }

  function think(v) {
    const e = v.self;
    const t = v.t;
    const sn = v.seen;
    const kitS = kit;
    if (!sn || !sn.alive) return { action: 'hold', move: { x: 0, z: 0 }, face: null };
    refreshActive();
    const ex = estimate(v);
    let dx = ex.x - e.pos.x;
    let dz = ex.z - e.pos.z;
    const d = Math.hypot(dx, dz) || 0.001;
    dx /= d;
    dz /= d;
    const face = facingOf(dx, dz);
    const stam = e.stamina;
    const hpS = e.hpMax > 0 ? e.hp / e.hpMax : 1;
    if (sn.attack) s.lastSeenAttackAt = sn.t;
    // the rolls it saw: three in a breath and you are winded (a roll tires; it has seen you tire)
    if (sn.rolling && sn.rollEnds != null && sn.rollEnds !== s.lastRollEnds) {
      s.lastRollEnds = sn.rollEnds;
      s.rollsSeen.push(sn.t);
      if (s.rollsSeen.length > 6) s.rollsSeen.shift();
    }
    const winded = s.rollsSeen.filter((x) => sn.t - x <= WINDED.within).length >= WINDED.rolls;
    s.windedNow = winded;
    if (sn.guarding) s.guardSeenSince ??= sn.t;
    else s.guardSeenSince = null;

    // what it has learned, as far as it has seen it (sureOf: confidence × experience)
    const sure = (o, kind = null) => ({ ...o, confidence: sureOf(o.confidence, o.count, kind) });
    const op = sure(model.opener(), 'opener');
    const rs = sure(model.rollSide(), 'roll-side');
    const ms = sure(model.mash());
    const pa = sure(model.patience());
    const sp = sure(model.spacing());
    const rcount = (r) => (model.reactionCount ? model.reactionCount(r) : 99);
    const rollC = sureOf(model.reactionConfidence('roll'), rcount('roll'), 'reaction');
    const guardC = sureOf(model.reactionConfidence('guard'), rcount('guard'), 'reaction');
    const rollDelay = model.reactionDelay('roll');

    const mk = (o) => ({ move: { x: 0, z: 0 }, face, confidence: 0, plan: null, against: null, ...o });
    const attack = (kind, plan, conf, extra = {}) => mk({ action: kind, plan, confidence: plan ? conf : 0, miss: missChance(plan ? conf : 0), aim: extra.aim || ex, ...extra });

    // the lunge that meets a roll where it ends (circle-to-roll-side); null when that end is
    // beyond its lunge from here (a roll back from where it stands: closeIn first)
    const rollLunge = (plan, side = rs.side, conf = null) => {
      const r = rollDelay ?? 0.22;
      const toFoe = { x: e.pos.x - ex.x, z: e.pos.z - ex.z };
      const dir = sideDir(side, toFoe);
      // hit as the roll's untouchable moment ends: the wind-up is timed to its delay (>= 0.3 s)
      const windup = Math.max(0.3, r + ROLL.iframes + 0.1 - kitS.lunge.dash.time);
      const along = Math.min(ROLL_DIST, ROLL.speed * Math.max(0, windup + kitS.lunge.dash.time - r));
      // a roll into the clearing's rim or a rock slides along it (as a body does): it aims where
      // the roll really ends, not past the rim nor at the wall
      const aim = slideAlong(ex, dir, along, v.room);
      // its dash and its blade reach only so far (lungeReach): it never lunges at a roll's end it
      // cannot reach (it would only stumble into your answer)
      if (Math.hypot(aim.x - e.pos.x, aim.z - e.pos.z) > lungeReach(kitS)) return null;
      return attack('lunge', plan, conf ?? Math.min(rs.confidence, rollC), { aim, windup, against: `roll-${side}` });
    };
    // a roll it knows ends out of its lunge's reach from here: it closes in until it can meet it
    // (no commitment: a walk in, under the score of any opening it sees)
    const closeIn = (plan, side, conf) => mk({ action: 'approach', move: { x: dx, z: dz }, plan, against: `roll-${side}`, confidence: conf, closeIn: true });

    // a follow-up planned by the last move (a commitment of its own: it counts as a use)
    if (s.follow) {
      const f = s.follow;
      if (t >= f.at) {
        s.follow = null;
        if (t <= f.until) {
          const dec = f.make({ ex, d, sn });
          if (dec) {
            if (dec.plan && counters[dec.plan]) counters[dec.plan].uses++;
            return dec;
          }
        }
      }
    }

    const cands = [];
    const add = (score, dec) => cands.push({ score: score + rng.next() * 0.06, dec });

    // flee: badly hurt and losing (a coward)
    // (once it has got away from you this run and come back, it does not run again: it came
    // back to finish this, and the chapter's note waits on it: view.canFlee false)
    if (v.canFlee !== false && hpS < 0.3 && sn.hp > hpS + 0.1) add(2.0, mk({ action: 'flee' })); // above every counter: a coward first

    const canStep = stam >= kitS.roll.cost && t - s.lastSidestep > 1.1 && t >= s.hesitateUntil;
    const fresh = sn.t - s.lastSeenAttackAt >= 1.1;
    const openDist = sp.opener ?? sp.mean ?? 1.75;
    const closing = -(sn.vx * dx + sn.vz * dz); // the player's speed toward it
    // the side it hops and circles to: the open one (a hop into the clearing's rim or a rock goes
    // nowhere and leaves it standing in your swing)
    let lateral = { x: -dz * s.circleDir, z: dx * s.circleDir };
    if (v.room && !v.room(e.pos.x + lateral.x * ROLL_DIST, e.pos.z + lateral.z * ROLL_DIST)) {
      const other = { x: -lateral.x, z: -lateral.z };
      if (v.room(e.pos.x + other.x * ROLL_DIST, e.pos.z + other.z * ROLL_DIST)) {
        s.circleDir = -s.circleDir;
        s.circleFlipAt = t + 1.2;
        lateral = other;
      }
    }
    const stepAside = (plan, against, conf, drift = null) =>
      mk({
        action: 'sidestep',
        dir: lateral,
        tell: FAIR.tell,
        drift, // it keeps drifting in during the crouch (the bait)
        plan,
        against,
        confidence: conf,
        miss: missChance(conf),
      });

    // 0. what it expects you to do next, as it stood when it last saw you (never sooner)
    const pr = model.predictBefore ? model.predictBefore(t - (v.delay ?? FAIR.reaction)) : model.predict();
    const expects = (tok) => !!(pr && pr.next === tok && pr.confidence >= PLAN_MIN);
    const bt = model.beat ? sure(model.beat()) : null;
    const flurry = ms.confidence >= PLAN_MIN && ms.share >= FLURRY;
    const reachOf = (k = 1) => (k >= 3 ? 1.95 : 1.75) + (e.radius || 0.3) + 0.05; // your swing's reach on it
    const slipFree = stam >= kitS.slip.stamina && t >= s.slipReady && t >= s.hesitateUntil;
    // A slip: crouch (the tell), then hop aside just before the blow it expects lands, the stab
    // winding up through the hop; it darts in as you recover. `hit`: when it expects the blow.
    const slip = (plan, against, conf, hit, land = SLIP.land, lead = SLIP.lead) => {
      // the hop starts `lead` before the blow, or later (its untouchable moment still covers the
      // blow) when the crouch it owes would not fit
      const tell = Math.max(FAIR.tell, hit - lead - t);
      if (!(t + tell <= hit - SLIP.latest + 1e-9 && tell <= SLIP.maxTell)) return null;
      // aside, and in or out so it lands just beyond your next swing and within a dart of you
      // (SLIP.land): from far it hops in on a slant, from close it hops out
      const hop = kitS.slip.hop.speed * Math.min(kitS.slip.hop.time, kitS.slip.windup);
      let dir = lateral;
      let bestErr = Infinity;
      for (let k = -1.2; k <= 1.21; k += 0.2) {
        const hl = Math.hypot(1, k);
        const ux = (lateral.x + dx * k) / hl;
        const uz = (lateral.z + dz * k) / hl;
        const lx = e.pos.x + ux * hop;
        const lz = e.pos.z + uz * hop;
        if (v.room && !v.room(lx, lz)) continue;
        const err = Math.abs(Math.hypot(ex.x - lx, ex.z - lz) - land);
        if (err < bestErr) {
          bestErr = err;
          dir = { x: ux, z: uz };
        }
      }
      return mk({ action: 'slip', tell, dir, aim: ex, plan, against, confidence: conf, miss: missChance(conf), windup: kitS.slip.windup });
    };
    // you keep a beat it knows: it trades no plain blow with it (your next swing lands first)
    const beatOn = !!(bt && bt.every && bt.confidence >= PLAN_MIN && expects('light'));
    const rhythmic = beatOn && !flurry;
    // 0a. a steady beat of chained light swings: slip the next one (timed to your rhythm), stab
    //     your recovery. It keeps the last swing of the chain it SAW (its start and its step: what
    //     it saw 0.22 s late) and counts on from it by your beat; a reel or a roll starts the
    //     chain over at its first swing, the beat goes on.
    if (sn.attack === 'light' && !sn.mash && sn.start != null) s.anchor = { start: sn.start, combo: sn.combo || 1 };
    const anchor = rhythmic && s.anchor && t - s.anchor.start <= 1.8 ? s.anchor : null;
    if (anchor && d <= 2.7) {
      const conf = Math.min(bt.confidence, pr.confidence);
      const broken = !!(sn.staggered || sn.rolling || (sn.busy && !sn.attack));
      let start = anchor.start;
      let combo = anchor.combo;
      let hit = null;
      for (let i = 0; i < 4; i++) {
        start += combo >= 3 ? Math.max(bt.every, bt.after3 ?? 0.66) : bt.every;
        combo = combo >= 3 || broken ? 1 : combo + 1;
        if (start + SWING_HIT - SLIP.latest - t >= FAIR.tell - 1e-9) {
          hit = start + SWING_HIT;
          break;
        }
      }
      const key = hit == null ? null : Math.round(start * 20); // one slip per swing it expects
      const inReach = d <= 2.8;
      const dec = hit != null && key !== s.slipped && inReach && slipFree ? slip('slip-the-beat', 'light', conf, hit, SLIP.landClose, SLIP.leadBeat) : null;
      if (dec) add(1.05 + 0.4 * conf, { ...dec, swing: key });
    }

    // 0b. a flurry (most swings rushed): it waits at the edge of your reach and lets each rushed
    //     swing pass (a slip), striking the stumble after it. A rushed swing starts the moment the
    //     one before it (or the reel its stab caused) ends: it knows how long those last.
    if (flurry && d <= 2.9) {
      const conf = ms.confidence;
      let next = null;
      if (sn.attack === 'light' && sn.busyUntil != null) next = sn.fumbled || sn.mash ? sn.busyUntil : sn.start + (model.flurry?.().every ?? 0.72);
      else if (sn.staggered && sn.openUntil != null) next = sn.openUntil;
      if (next != null && next + SWING_HIT < t + FAIR.tell + SLIP.latest) next += model.flurry?.().every ?? 0.72; // too soon: the one after
      const key = next == null ? null : Math.round(next * 20);
      if (next != null && key !== s.slipped && slipFree && d <= 2.8) {
        const dec = slip('wait-out-flurry', 'light', conf, next + SWING_HIT, SLIP.landClose);
        if (dec) add(1.0 + 0.3 * conf, { ...dec, swing: key });
      }
    }

    // 0c. it expects a heavy blow: out of its reach before it comes, back as it winds up, and
    //     into the long recovery of a blow that found nothing
    const heavyNext = expects('heavy');
    if (sn.attack === 'heavy' && (heavyNext || op.token === 'heavy') && sn.hitAt != null) {
      const conf = heavyNext ? pr.confidence : op.confidence;
      if (t < sn.hitAt + 0.02 && d < 2.9) {
        // it winds up: step back out of its reach (2.0 m and your size)
        add(1.0 + 0.4 * conf, mk({ action: 'back-off', move: { x: -dx, z: -dz }, plan: 'outstep-heavy', against: 'heavy', confidence: conf, hurry: true }));
      } else if (sn.recovering && d <= kitS.stab.reach + kitS.stab.dash.max + 0.35 && stam >= kitS.stab.stamina) {
        add(1.05 + 0.3 * conf, attack('stab', 'outstep-heavy', conf, { against: 'heavy' }));
      } else if (sn.recovering && d <= 3.8 && stam >= kitS.lunge.stamina) {
        add(0.9 + 0.3 * conf, attack('lunge', 'outstep-heavy', conf, { against: 'heavy', aim: ex }));
      }
    }

    // 1. it expects your opener: it steps into your reach to draw the swing, and hops aside as
    //    the blow comes (or as you close in yourself). It knows where you open from: it times a
    //    slip to the moment your swing (or your heavy, a slower blow) will land, so its stab
    //    winds up through the hop and lands in the swing's recovery.
    if (canStep && fresh && (op.token === 'light' || op.token === 'heavy') && op.confidence >= PLAN_MIN && !sn.rolling) {
      const plan = op.token === 'light' ? 'sidestep-first-swing' : 'punish-heavy-windup';
      const gap = d - openDist;
      const own = (e.vel?.x || 0) * dx + (e.vel?.z || 0) * dz; // its own speed toward you
      const rel = closing + Math.max(0, own);
      // baiting (it walks in): crouch a hand's width outside your reach and drift in, so your
      // swing comes as the hop starts; you closing in: hop as you arrive
      const baiting = closing < 0.6;
      const soon = baiting ? gap <= 0.22 : gap <= 0.12 || (rel > 0.4 && gap / rel <= 0.22);
      const pressIn = baiting ? (gap <= 0.32 && gap > -0.05 ? Math.max(0, gap) / BAIT_DRIFT : null) : rel > 0.4 && gap > 0 ? gap / rel : null;
      const blowAt = pressIn == null ? null : t + pressIn + (op.token === 'light' ? SWING_HIT : HEAVY.windup) + 0.03;
      const sl = blowAt != null && slipFree && !sn.attack && d <= openDist + 1.0 ? slip(plan, op.token, op.confidence, blowAt) : null;
      if (sl) add(0.62 + 0.6 * op.confidence, { ...sl, drift: baiting ? { x: dx * BAIT_DRIFT, z: dz * BAIT_DRIFT } : null });
      else if (soon && d <= openDist + 1.0) add(0.5 + 0.6 * op.confidence, stepAside(plan, op.token, op.confidence, baiting ? { x: dx * BAIT_DRIFT, z: dz * BAIT_DRIFT } : null));
      else if (closing < 0.5 && d <= openDist + 1.8 && d > openDist) add(0.45 + 0.4 * op.confidence, mk({ action: 'approach', move: { x: dx * 0.36, z: dz * 0.36 }, plan, against: op.token, confidence: op.confidence, bait: true }));
    }
    // 2. you mash: hop aside from the next swing of the flurry. It knows how long a swing takes:
    //    the crouch lasts until just before the next blow is due (a longer, readable tell)
    if (canStep && !flurry && ms.confidence >= PLAN_MIN && sn.attack === 'light' && sn.busyUntil && d < 2.5) {
      const nextHit = sn.busyUntil + 0.13;
      const tell = Math.max(FAIR.tell, Math.min(0.5, nextHit - 0.1 - t));
      if (nextHit - t > 0.1) add(0.5 + 0.6 * ms.confidence, { ...stepAside('sidestep-second-swing', 'light', ms.confidence), tell });
    }

    // 2b. you mash: it times a stab to land in the sloppy recovery of the swing it sees
    if (!flurry && ms.confidence >= PLAN_MIN && sn.attack === 'light' && sn.busyUntil && !sn.recovering && d <= kitS.stab.reach + 0.75 && stam >= kitS.stab.stamina) {
      const windup = Math.min(0.6, Math.max(0.3, sn.busyUntil - 0.1 - t - kitS.stab.dash.time));
      add(0.62 + 0.4 * ms.confidence, attack('stab', 'stab-recovery', ms.confidence, { windup, against: 'light' }));
    }

    // 3. an opening it can see: a recovery, a stagger, the end of a roll (one that lasts until its
    //    stab lands: a reel it sees ending is no opening any more; it knows how long a reel lasts)
    const stabLands = t + kitS.stab.windup + kitS.stab.dash.time;
    const open = (sn.recovering || sn.staggered) && (sn.openUntil == null || sn.openUntil + 0.12 >= stabLands || !(beatOn || flurry));
    if (open && d <= kitS.stab.reach + 0.6 && stam >= kitS.stab.stamina) {
      let plan = null;
      let c = 0;
      if (sn.fumbled && ms.confidence >= PLAN_MIN) {
        plan = 'stab-recovery';
        c = ms.confidence;
      } else if (sn.attack === 'heavy' && op.token === 'heavy' && op.confidence >= PLAN_MIN) {
        plan = 'punish-heavy-windup';
        c = op.confidence;
      }
      add(0.74 + 0.2 * c, attack('stab', plan, c));
    }

    // 4. it knows how you answer a wind-up (or guesses the roll that comes next)
    const rollKnown = !!knownRollSide(model);
    if (rollKnown && t >= s.attackReady && d >= 1.2 && d <= 3.8 && stam >= kitS.lunge.stamina && !sn.rolling) {
      const c = Math.min(rollC, rs.confidence);
      const lg = rollLunge('circle-to-roll-side');
      if (lg) add(0.5 + 0.45 * c, lg);
      else add(0.4 + 0.3 * c, closeIn('circle-to-roll-side', rs.side, c));
    }
    const rollNext = pr && pr.confidence >= PLAN_MIN && pr.next.startsWith('roll-') && pr.next !== 'roll-forward' ? pr.next.slice(5) : null;
    if (!rollKnown && rollNext && t >= s.attackReady && d >= 1.2 && d <= 3.8 && stam >= kitS.lunge.stamina && !sn.rolling && !sn.attack) {
      const lg = rollLunge('meet-the-roll', rollNext, pr.confidence);
      if (lg) add(0.55 + 0.45 * pr.confidence, lg);
      else add(0.4 + 0.3 * pr.confidence, closeIn('meet-the-roll', rollNext, pr.confidence));
    }
    if (t >= s.feintReady && d >= 1.3 && d <= 3.0 && stam >= kitS.feint.stamina + kitS.stab.stamina && Math.max(rollC, guardC) >= PLAN_MIN && !sn.rolling && !rollKnown) {
      const c = Math.max(rollC, guardC);
      add(0.42 + 0.45 * c, mk({ action: 'feint', plan: 'feint-bait', against: rollC >= guardC ? 'roll' : 'guard', confidence: c, miss: 0, aim: ex }));
    }

    // 5. a guard it sees, or one it expects (you open with it, raise it when it winds up, or its
    //    n-gram says it comes next): dirt in your eyes first (a guard does not stop dirt)
    const guardNext = expects('guard');
    const guardKnown = guardNext || guardC >= PLAN_MIN || (op.token === 'guard' && op.confidence >= PLAN_MIN);
    if ((sn.guarding || guardKnown) && !sn.blind && t >= s.dirtReady && d <= 3.9 && stam >= kitS.dirt.stamina) {
      const c = Math.max(pa.confidence, guardC, guardNext ? pr.confidence : 0, op.token === 'guard' ? op.confidence : 0);
      const held = s.guardSeenSince != null && sn.t - s.guardSeenSince > 1.0 ? 0.15 : 0;
      add((sn.guarding ? 0.3 : 0.2) + 0.55 * c + held, attack('dirt', c >= PLAN_MIN ? 'dirt-on-guard' : null, c, { against: 'guard' }));
    }
    // 5b. it expects your guard and you are blind with its dirt (or the dirt is not ready): round to
    //     the side the guard leaves open (it covers GUARD_ARC either side of where you face) and
    //     stab from there
    if (guardNext && (sn.blind || t < s.dirtReady) && d <= 3.6) {
      const conf = pr.confidence;
      const off = Math.abs(angleDiff(facingOf(e.pos.x - sn.x, e.pos.z - sn.z), sn.facing ?? 0));
      if ((sn.blind || off > GUARD_ARC + 0.1) && d <= kitS.stab.reach + kitS.stab.dash.max && stam >= kitS.stab.stamina) add(0.95 + 0.3 * conf, attack('stab', 'flank-guard', conf, { against: 'guard' }));
      else add(0.5 + 0.3 * conf, mk({ action: 'circle', move: { x: lateral.x + dx * (d > 2.2 ? 0.35 : -0.15), z: lateral.z + dz * (d > 2.2 ? 0.35 : -0.15) }, plan: 'flank-guard', against: 'guard', confidence: conf, flank: true }));
    }

    // 6. impatience against patience: a committed lunge that leaves it open
    const still = Math.hypot(sn.vx, sn.vz) < 0.8;
    if (d < 3.8 && !sn.attack && (sn.guarding || still)) s.imp += FAIR.think * (0.22 + 0.9 * pa.confidence);
    else s.imp = Math.max(0, s.imp - 0.05);
    if (s.imp >= 1 && d >= 1.5 && d <= 3.7 && stam >= kitS.lunge.stamina) add(0.95, attack('lunge', pa.confidence >= PLAN_MIN ? 'lunge-impatient' : null, pa.confidence, { aim: ex, impatient: true }));

    // 7. plain attacks, on a goblin's rhythm (it mostly waits for you to commit); never a trade
    //    with a rhythm it knows (your next swing would land first): it steps out of its reach
    if ((rhythmic || flurry) && !open) {
      // no plain blow into a rhythm: it hovers at the edge of your reach and waits for a swing to slip
    } else if (t >= s.attackReady) {
      // a stab trades badly with a free hand (your light swing winds up in 0.13 s, its stab in 0.3
      // and more: yours lands first): it stabs only a body that is busy (rolling, blocking,
      // recovering); a player who will not swing at all is the impatient lunge's (6.)
      const busyBody = !!(sn.busy && !(sn.attack && sn.phase === 'windup'));
      if (d <= kitS.stab.reach + 0.25 && stam >= kitS.stab.stamina && busyBody) add(0.5, attack('stab', null, 0));
      // a plain lunge from afar, never at one it knows rolls away from its wind-up (its roll-lunge
      // or its feint is the answer to that: 4.)
      else if (d >= 2.0 && d <= 3.5 && stam >= kitS.lunge.stamina && rollC < PLAN_MIN && rng.next() < 0.3) add(0.36, attack('lunge', null, 0, { aim: ex }));
    }

    // 7b. just after a slip's dart: back out of the reach of the swing that follows (a slip it
    //     can time still beats it)
    if (t < (s.retreatUntil ?? -1) && d < 2.6) add(1.2, mk({ action: 'back-off', move: { x: -dx * 0.9 + lateral.x * 0.3, z: -dz * 0.9 + lateral.z * 0.3 }, hurry: true }));

    // 8. moving: the range it likes (or the one you like least)
    let ring = [1.9, 2.8];
    if (flurry) ring = [1.2, 1.9]; // in your reach: each rushed swing is one more to slip
    else if (rhythmic) ring = [1.8, 2.4]; // the edge of your reach: close enough to slip in
    else if (sp.bucket === 'close' && sp.confidence >= PLAN_MIN) ring = [2.5, 3.2];
    else if (sp.bucket === 'far' && sp.confidence >= PLAN_MIN) ring = [1.3, 1.9];
    const ringPlan = rhythmic || flurry ? null : ring[0] === 2.5 ? 'keep-distance' : ring[0] === 1.3 ? 'close-in' : null;
    const ringConf = ringPlan ? sp.confidence : 0;
    if (t >= s.circleFlipAt) {
      s.circleFlipAt = t + 1.2 + rng.next() * 1.8;
      if (rng.next() < 0.45) s.circleDir = -s.circleDir;
    }
    const lowStam = stam < Math.min(kitS.stab.stamina + 2, (e.staminaMax || 60) * 0.25);
    if (d > ring[1] + 0.3) add(0.4, mk({ action: 'approach', move: { x: dx, z: dz }, plan: ringPlan, confidence: ringConf }));
    else if (d < ring[0] - 0.2 || lowStam) add(lowStam ? 0.58 : 0.42, mk({ action: 'back-off', move: { x: -dx * 0.9 + lateral.x * 0.3, z: -dz * 0.9 + lateral.z * 0.3 }, plan: ringPlan, confidence: ringConf }));
    else {
      const inOut = d > (ring[0] + ring[1]) / 2 ? 0.25 : -0.25;
      add(0.3, mk({ action: 'circle', move: { x: lateral.x * 0.75 + dx * inOut, z: lateral.z * 0.75 + dz * inOut }, plan: ringPlan, confidence: ringConf }));
    }

    cands.sort((a, b) => b.score - a.score);
    let dec = cands[0].dec;

    // a slip is one committed move (the hop and its stab): it rolls its miss now, and a miss is a
    // visible hesitation (no hop, no blow)
    if (dec.action === 'slip') {
      counters[dec.plan].uses++;
      s.slipped = dec.swing ?? null;
      if (rng.next() < dec.miss) {
        counters[dec.plan].missed++;
        s.hesitateUntil = t + 0.6;
        dec = mk({ action: 'circle', move: { x: lateral.x * 0.5, z: lateral.z * 0.5 }, hesitated: dec.plan });
      } else {
        s.slipReady = t + dec.tell + SLIP.ready;
        s.lastSidestep = t;
        // after its dart it springs back out of reach of the swing that follows
        s.retreatUntil = t + dec.tell + kitS.slip.windup + kitS.slip.dash.time + SLIP.retreat;
        dec.miss = 0;
      }
      return dec;
    }
    if (dec.swing != null) s.slipped = dec.swing; // one answer per swing it sees
    // a committed counter that is not an attack (a sidestep) rolls its miss now: it hesitates
    if (dec.action === 'sidestep' && dec.plan) {
      counters[dec.plan].uses++;
      if (rng.next() < dec.miss) {
        counters[dec.plan].missed++;
        s.hesitateUntil = t + 0.6;
        dec = mk({ action: 'circle', move: { x: lateral.x * 0.5, z: lateral.z * 0.5 }, hesitated: dec.plan });
      } else {
        s.lastSidestep = t;
        const plan = dec.plan;
        const conf = dec.confidence;
        // then the follow-up: into your recovery (or where your roll will end)
        s.follow = {
          at: t + FAIR.tell + kitS.roll.time,
          until: t + FAIR.tell + kitS.roll.time + 0.45,
          make: ({ d: dd }) => {
            const lg = rollKnown && dd <= 3.6 ? rollLunge('circle-to-roll-side') : null;
            if (lg) return lg;
            if (dd <= kitS.stab.reach + 0.7) return attack('stab', plan, conf);
            return null;
          },
        };
      }
    } else if (dec.plan && (dec.action === 'stab' || dec.action === 'lunge' || dec.action === 'dirt' || dec.action === 'feint')) counters[dec.plan].uses++;

    // bookkeeping for what it chose
    if (dec.action === 'stab' || dec.action === 'lunge') s.attackReady = t + 1.5 + rng.next() * 1.5;
    if (dec.action === 'lunge' && dec.impatient) s.imp = 0;
    if (dec.action === 'dirt') {
      s.dirtReady = t + 9;
      // then, while you rub your eyes: the stab (from your open side when it expects your guard)
      s.follow = {
        at: t + kitS.dirt.windup + kitS.dirt.active + kitS.dirt.recover,
        until: t + 2.2,
        make: ({ d: dd, sn: seen }) => {
          const plan = seen?.blind && expects('guard') ? 'flank-guard' : dec.plan;
          const conf = plan === 'flank-guard' ? pr.confidence : dec.confidence;
          return dd <= kitS.stab.reach + 0.5 ? attack('stab', plan, conf) : dd <= 3.5 ? attack('lunge', plan, conf) : null;
        },
      };
    }
    if (dec.action === 'feint') {
      const against = dec.against;
      const conf = dec.confidence;
      // against a roller: feint after feint until it has seen you tire, then the real blow
      s.feintReady = t + (against === 'roll' ? WINDED.again : 3.2);
      s.follow = {
        at: t + kitS.feint.windup + kitS.feint.recover,
        until: t + 1.2,
        make: ({ d: dd }) => {
          if (against === 'guard' && dd <= 3.9 && t >= s.dirtReady) {
            s.dirtReady = t + 9;
            return attack('dirt', 'feint-bait', conf);
          }
          if (against === 'roll' && !s.windedNow) return null; // not yet: another feint
          if (dd <= kitS.stab.reach + 0.5) return attack('stab', 'feint-bait', conf);
          if (dd <= 3.5) return attack('lunge', 'feint-bait', conf);
          return null;
        },
      };
    }
    return dec;
  }

  return {
    counters,
    state: s,
    think,
    reset() {
      s.follow = null;
      s.imp = 0;
      s.hesitateUntil = 0;
      s.attackReady = 0.8;
    },
  };
}
