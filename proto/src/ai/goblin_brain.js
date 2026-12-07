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
// Fair (§7.3): it only sees the player as of FAIR.reaction ago (more when staggered); every
// counter or attack it commits to has a miss chance that falls as confidence rises but never
// below FAIR.missFloor; every attack has a readable wind-up; stamina limits it. A goblin: quick,
// dirty, cowardly when losing; no magic.

import { facingOf } from '../core/math.js';
import { sideDir } from '../combat/kit.js';
import { ROLL } from '../combat/kit.js';

export const FAIR = Object.freeze({
  reaction: 0.22, // seconds: the youngest view of the player a brain ever gets
  staggered: 0.15, // more while staggered or hurt
  think: 0.1, // seconds between decisions
  missFloor: 0.15,
  missBase: 0.32,
  missSlope: 0.45,
  tell: 0.15, // the crouch before a sidestep (Foresight's ai:intent needs >= 0.15 s)
});
export const PLAN_MIN = 0.3; // an observation this sure has a counter in use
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
]);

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
  return rs.side && rs.side !== 'forward' && rs.confidence >= PLAN_MIN && model.reactionConfidence('roll') >= PLAN_MIN ? rs.side : null;
}

// The counter used against an observation, when it is sure enough (DESIGN §7.2 `plan`). With the
// model, it is exactly the counter the brain uses (the Ledger quotes it: it must be true): a roll
// side only once the timing is known too (then the lunge meets the roll); a roll on its wind-up
// draws a feint while the side is unknown, the lunge once it is known.
export function planFor(obs, model = null) {
  if (!obs || !(obs.confidence >= PLAN_MIN)) return null;
  const k = obs.key;
  if (k === 'opener:light') return 'sidestep-first-swing';
  if (k === 'opener:heavy') return 'punish-heavy-windup';
  if (k === 'opener:guard') return 'dirt-on-guard';
  if (k.startsWith('roll-side:')) return !model || knownRollSide(model) === obs.subject ? 'circle-to-roll-side' : null;
  if (k === 'reaction:roll') return model && knownRollSide(model) ? 'circle-to-roll-side' : 'feint-bait';
  if (k === 'reaction:guard') return 'dirt-on-guard';
  if (k === 'mash') return 'stab-recovery';
  if (k === 'guard:patient') return 'lunge-impatient';
  if (k === 'spacing:close') return 'keep-distance';
  if (k === 'spacing:far') return 'close-in';
  return null;
}

const ROLL_DIST = ROLL.speed * ROLL.time;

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
    if (sn.guarding) s.guardSeenSince ??= sn.t;
    else s.guardSeenSince = null;

    // what it has learned
    const op = model.opener();
    const rs = model.rollSide();
    const ms = model.mash();
    const pa = model.patience();
    const sp = model.spacing();
    const rollC = model.reactionConfidence('roll');
    const guardC = model.reactionConfidence('guard');
    const rollDelay = model.reactionDelay('roll');

    const mk = (o) => ({ move: { x: 0, z: 0 }, face, confidence: 0, plan: null, against: null, ...o });
    const attack = (kind, plan, conf, extra = {}) => mk({ action: kind, plan, confidence: plan ? conf : 0, miss: missChance(plan ? conf : 0), aim: extra.aim || ex, ...extra });

    // the lunge that meets a roll where it ends (circle-to-roll-side)
    const rollLunge = (plan) => {
      const side = rs.side;
      const r = rollDelay ?? 0.22;
      const toFoe = { x: e.pos.x - ex.x, z: e.pos.z - ex.z };
      const dir = sideDir(side, toFoe);
      // hit as the roll's untouchable moment ends: the wind-up is timed to its delay (>= 0.3 s)
      const windup = Math.max(0.3, r + ROLL.iframes + 0.05 - kitS.lunge.dash.time);
      let along = Math.min(ROLL_DIST, ROLL.speed * Math.max(0, windup + kitS.lunge.dash.time - r));
      // a roll ends where a wall stops it: it aims there, not past the rim
      while (v.room && along > 0.2 && !v.room(ex.x + dir.x * along, ex.z + dir.z * along)) along -= 0.3;
      along = Math.max(0, along);
      const aim = { x: ex.x + dir.x * along, z: ex.z + dir.z * along };
      const conf = Math.min(rs.confidence, rollC);
      return attack('lunge', plan, conf, { aim, windup, against: `roll-${side}` });
    };

    // a follow-up planned by the last move (a commitment of its own: it counts as a use)
    if (s.follow) {
      const f = s.follow;
      if (t >= f.at) {
        s.follow = null;
        if (t <= f.until) {
          const dec = f.make({ ex, d });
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
    if (v.canFlee !== false && hpS < 0.3 && sn.hp > hpS + 0.1) add(1.2, mk({ action: 'flee' }));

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

    // 1. it expects your opener: it steps into your reach to draw the swing, and hops aside as
    //    the blow comes (or as you close in yourself)
    if (canStep && fresh && (op.token === 'light' || op.token === 'heavy') && op.confidence >= PLAN_MIN && !sn.rolling) {
      const plan = op.token === 'light' ? 'sidestep-first-swing' : 'punish-heavy-windup';
      const gap = d - openDist;
      const own = (e.vel?.x || 0) * dx + (e.vel?.z || 0) * dz; // its own speed toward you
      const rel = closing + Math.max(0, own);
      // baiting (it walks in): crouch a hand's width outside your reach and drift in, so your
      // swing comes as the hop starts; you closing in: hop as you arrive
      const baiting = closing < 0.6;
      const soon = baiting ? gap <= 0.22 : gap <= 0.12 || (rel > 0.4 && gap / rel <= 0.22);
      if (soon && d <= openDist + 1.0) add(0.55 + 0.6 * op.confidence, stepAside(plan, op.token, op.confidence, baiting ? { x: dx * 1.5, z: dz * 1.5 } : null));
      else if (closing < 0.5 && d <= openDist + 1.8 && d > openDist) add(0.45 + 0.4 * op.confidence, mk({ action: 'approach', move: { x: dx * 0.36, z: dz * 0.36 }, plan, against: op.token, confidence: op.confidence, bait: true }));
    }
    // 2. you mash: hop aside from the next swing of the flurry. It knows how long a swing takes:
    //    the crouch lasts until just before the next blow is due (a longer, readable tell)
    if (canStep && ms.confidence >= PLAN_MIN && sn.attack === 'light' && sn.busyUntil && d < 2.5) {
      const nextHit = sn.busyUntil + 0.13;
      const tell = Math.max(FAIR.tell, Math.min(0.5, nextHit - 0.1 - t));
      if (nextHit - t > 0.1) add(0.5 + 0.6 * ms.confidence, { ...stepAside('sidestep-second-swing', 'light', ms.confidence), tell });
    }

    // 2b. you mash: it times a stab to land in the sloppy recovery of the swing it sees
    if (ms.confidence >= PLAN_MIN && sn.attack === 'light' && sn.busyUntil && !sn.recovering && d <= kitS.stab.reach + 0.75 && stam >= kitS.stab.stamina) {
      const windup = Math.min(0.6, Math.max(0.3, sn.busyUntil - 0.1 - t - kitS.stab.dash.time));
      add(0.62 + 0.4 * ms.confidence, attack('stab', 'stab-recovery', ms.confidence, { windup, against: 'light' }));
    }

    // 3. an opening it can see: a recovery, a stagger, the end of a roll
    const open = sn.recovering || sn.staggered;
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

    // 4. it knows how you answer a wind-up
    const rollKnown = !!knownRollSide(model);
    if (rollKnown && t >= s.attackReady && d >= 1.2 && d <= 3.8 && stam >= kitS.lunge.stamina && !sn.rolling) add(0.5 + 0.45 * Math.min(rollC, rs.confidence), rollLunge('circle-to-roll-side'));
    if (t >= s.feintReady && d >= 1.3 && d <= 3.0 && stam >= kitS.feint.stamina + kitS.stab.stamina && Math.max(rollC, guardC) >= PLAN_MIN && !sn.rolling && !rollKnown) {
      const c = Math.max(rollC, guardC);
      add(0.42 + 0.45 * c, mk({ action: 'feint', plan: 'feint-bait', against: rollC >= guardC ? 'roll' : 'guard', confidence: c, miss: 0, aim: ex }));
    }

    // 5. you guard and wait: dirt in your eyes
    if (sn.guarding && t >= s.dirtReady && d <= 3.9 && stam >= kitS.dirt.stamina) {
      const c = Math.max(pa.confidence, guardC);
      const held = s.guardSeenSince != null && sn.t - s.guardSeenSince > 1.0 ? 0.15 : 0;
      add(0.3 + 0.55 * c + held, attack('dirt', c >= PLAN_MIN ? 'dirt-on-guard' : null, c));
    }

    // 6. impatience against patience: a committed lunge that leaves it open
    const still = Math.hypot(sn.vx, sn.vz) < 0.8;
    if (d < 3.8 && !sn.attack && (sn.guarding || still)) s.imp += FAIR.think * (0.22 + 0.9 * pa.confidence);
    else s.imp = Math.max(0, s.imp - 0.05);
    if (s.imp >= 1 && d >= 1.5 && d <= 3.7 && stam >= kitS.lunge.stamina) add(0.95, attack('lunge', pa.confidence >= PLAN_MIN ? 'lunge-impatient' : null, pa.confidence, { aim: ex, impatient: true }));

    // 7. plain attacks, on a goblin's rhythm (it mostly waits for you to commit)
    if (t >= s.attackReady) {
      if (d <= kitS.stab.reach + 0.25 && stam >= kitS.stab.stamina) add(0.5, attack('stab', null, 0));
      else if (d >= 2.0 && d <= 3.5 && stam >= kitS.lunge.stamina && rng.next() < 0.3) add(0.36, attack('lunge', null, 0, { aim: ex }));
    }

    // 8. moving: the range it likes (or the one you like least)
    let ring = [1.9, 2.8];
    if (sp.bucket === 'close' && sp.confidence >= PLAN_MIN) ring = [2.5, 3.2];
    else if (sp.bucket === 'far' && sp.confidence >= PLAN_MIN) ring = [1.3, 1.9];
    const ringPlan = ring[0] === 2.5 ? 'keep-distance' : ring[0] === 1.3 ? 'close-in' : null;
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
            if (rollKnown && dd <= 3.6) return rollLunge('circle-to-roll-side');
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
      s.follow = { at: t + kitS.dirt.windup + kitS.dirt.active + kitS.dirt.recover, until: t + 2.2, make: ({ d: dd }) => (dd <= kitS.stab.reach + 0.5 ? attack('stab', dec.plan, dec.confidence) : dd <= 3.5 ? attack('lunge', dec.plan, dec.confidence) : null) };
    }
    if (dec.action === 'feint') {
      s.feintReady = t + 3.2;
      const against = dec.against;
      const conf = dec.confidence;
      s.follow = {
        at: t + kitS.feint.windup + kitS.feint.recover,
        until: t + 1.2,
        make: ({ d: dd }) => {
          if (against === 'guard' && dd <= 3.9 && t >= s.dirtReady) {
            s.dirtReady = t + 9;
            return attack('dirt', 'feint-bait', conf);
          }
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
