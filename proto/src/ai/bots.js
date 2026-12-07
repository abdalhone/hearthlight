// Bots that play the player (tests and browser checks only; never part of play). A bot presses
// the game's own actions through game.input.inject (the keys a person would press) and steers
// through player.intent (where a person's WASD and mouse would point). It sees only what is on
// screen (where the foe is, whether it winds up) and reacts after a human-like delay; with dirt
// in its eyes it sees no wind-up and no opening (it still swings where the foe stands).
//
//   const bot = createBot('habit' | 'varied' | 'patient' | 'masher' | 'clicker' | 'changer', { seed, targets? });
//   game.ai.test.bot = bot.step;          // runs at the start of every AI step
//   bot.stats                             // what happened: openers, countered openers, rolls, hits…
//
// 'habit':   ALWAYS opens an exchange with a light swing, and rolls LEFT whenever the foe winds up.
// 'varied':  mixes its openers (light, heavy, waiting, guarding), rolls to random sides or parries,
//            and punishes openings with a timed combo.
// 'patient': waits just outside reach, guard up, until the foe commits; rolls aside; punishes.
// 'masher':  walks in and clicks as fast as it can.
// 'clicker': walks in and clicks on the combo's beat (every ~0.45 s: each press chains), never
//            rolls or guards: a steady rhythm, the easiest thing to read.
// 'changer': plays one fixed habit (an opener and an answer to the wind-up) and switches to the
//            next whenever the foe counters it twice in a row: what a player reading the Ledger
//            does. Its habits, in turn: light opener + roll left, heavy opener + roll right,
//            patience + roll back, light opener + parry (HABITS below).

import { createRng } from '../core/rng.js';
import { facingOf } from '../core/math.js';
import { sideDir } from '../combat/kit.js';

export const BOT_REACTION = 0.2;
// The changer's habits, in the order it tries them. opener: what it opens an exchange with
// ('light' | 'heavy' | 'wait': hold back just outside reach and punish what it commits);
// answer: what it does when the foe winds up (a roll to a side, or 'parry').
export const HABITS = Object.freeze([
  Object.freeze({ opener: 'light', answer: 'left' }),
  Object.freeze({ opener: 'heavy', answer: 'right' }),
  Object.freeze({ opener: 'wait', answer: 'back' }),
  Object.freeze({ opener: 'light', answer: 'parry' }),
]);
export const BEAT = Object.freeze({ every: 0.45, jitter: 0.03 }); // the clicker's rhythm (seconds)

export function createBot(type = 'habit', { seed = 1, reaction = BOT_REACTION, targets = null, habit = null } = {}) {
  const rng = createRng(seed);
  const held = new Map(); // action -> release at game time
  const st = {
    phase: 'approach',
    until: 0,
    reacted: null, // the wind-up it already answered (its start time)
    openerAt: null,
    plan: null,
    guardUntil: 0,
    comboPresses: 0,
    lastMash: 0,
    side: 'left',
    habit: habit || (type === 'habit' || type === 'changer' ? HABITS[0] : null), // 'habit': another fixed habit when given
    habitIndex: 0,
    streak: 0,
    lastClick: -9,
    beat: BEAT.every,
  };
  const stats = {
    type,
    openers: 0,
    openerKinds: {},
    countered: 0, // openers the foe sidestepped or punished within 1.2 s
    sidestepped: 0, // openers that missed because the foe hopped aside
    punished: 0, // openers answered by a hit on the bot within 1.2 s
    rolls: 0,
    rollsPunished: 0, // rolls answered by a hit within 0.9 s
    parries: 0,
    hitsTaken: 0,
    hitsDealt: 0,
    windows: [], // [{ at, countered }] per opener, in order
    rollLog: [], // [{ at, side, punished }] per answer to a wind-up (a roll, or 'parry')
    switches: [], // the changer: [{ at, to }] each time it changed its habit
  };
  let wired = null;

  function press(game, action, t, holdFor = 0.05) {
    game.input.inject(action, true);
    held.set(action, t + holdFor);
  }
  function releaseDue(game, t) {
    for (const [a, until] of held) {
      if (t >= until) {
        game.input.inject(a, false);
        held.delete(a);
      }
    }
  }

  function wire(game) {
    if (wired === game.bus) return;
    wired = game.bus;
    const bus = game.bus;
    bus.on('combat:miss', ({ attacker, dodgedBy, at }) => {
      if (attacker?.kind !== 'player' || st.openerAt == null) return;
      if (at - st.openerAt < 0.4 && dodgedBy === 'sidestep') {
        const w = stats.windows[stats.windows.length - 1];
        if (w && !w.countered) {
          w.countered = true;
          w.sidestepped = true;
          stats.countered++;
          stats.sidestepped++;
        }
      }
    });
    bus.on('combat:hit', ({ attacker, target, at }) => {
      if (target?.kind === 'player') {
        stats.hitsTaken++;
        if (st.openerAt != null && at - st.openerAt <= 1.2) {
          const w = stats.windows[stats.windows.length - 1];
          if (w && !w.countered) {
            w.countered = true;
            stats.countered++;
            stats.punished++;
          }
        }
        const r = stats.rollLog[stats.rollLog.length - 1];
        if (r && at - r.at <= 0.9 && !r.punished) {
          r.punished = true;
          stats.rollsPunished++;
        }
      } else if (attacker?.kind === 'player') stats.hitsDealt++;
    });
    bus.on('combat:parry', ({ entity }) => {
      if (entity?.kind === 'player') stats.parries++;
    });
  }

  // what it fights: the foes (or, given `targets(game)`, those: e.g. a person who turned on you)
  function target(game) {
    const p = game.player;
    let best = null;
    let bd = 1e9;
    for (const e of targets ? targets(game) : game.entities.ofKind('foe')) {
      if (!e.alive || e.data?.ai?.mode === 'flee') continue;
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best ? { e: best, d: bd } : null;
  }

  // Walk where it means to, like a person would: one who backs away from a foe does not press
  // into the trees at the clearing's rim but turns along the open ground (the nearest turn of the
  // wanted way with room a stride ahead).
  let world = null;
  function steer(p, dx, dz, k = 1) {
    const l = Math.hypot(dx, dz) || 1;
    let x = dx / l;
    let z = dz / l;
    if (world?.walkable) {
      const r = (p.radius || 0.34) + 0.05;
      const ok = (ax, az) => world.walkable(p.pos.x + ax * 0.9, p.pos.z + az * 0.9, r);
      if (!ok(x, z)) {
        found: for (const turn of [0.4, 0.8, 1.2, 1.6]) {
          for (const sgn of [1, -1]) {
            const c = Math.cos(turn * sgn);
            const sn = Math.sin(turn * sgn);
            const tx = x * c - z * sn;
            const tz = x * sn + z * c;
            if (ok(tx, tz)) {
              x = tx;
              z = tz;
              break found;
            }
          }
        }
      }
    }
    p.intent.move.x = x * k;
    p.intent.move.z = z * k;
  }

  // Thrown dirt in its eyes: a person cannot see a wind-up or an opening through it.
  let blindUntil = 0;
  // the foe's wind-up as a person sees it: after `reaction`, while it still winds up
  function windupSeen(e, t) {
    if (t < blindUntil) return null;
    const b = e.busy;
    if (!b || !b.kind || !b.kind.startsWith('attack:')) return null;
    if (t - b.start < reaction || t >= b.hitAt) return null;
    if (st.reacted === b.start) return null;
    return b;
  }
  const vulnerable = (e, t) => {
    if (t < blindUntil) return false;
    const b = e.busy;
    if (!b) return false;
    if (b.kind === 'stagger' || b.kind === 'hurt') return true;
    return b.kind.startsWith('attack:') && t >= b.activeEnd + 0.05;
  };

  function rollTo(game, p, e, side, t) {
    const toFoe = { x: e.pos.x - p.pos.x, z: e.pos.z - p.pos.z };
    const d = sideDir(side, toFoe);
    p.intent.move.x = d.x;
    p.intent.move.z = d.z;
    press(game, 'roll', t);
    stats.rolls++;
    stats.rollLog.push({ at: t, side, punished: false });
  }

  function opener(game, p, kind, t) {
    stats.openers++;
    stats.openerKinds[kind] = (stats.openerKinds[kind] || 0) + 1;
    st.openerAt = t;
    stats.windows.push({ at: t, kind, countered: false });
    if (kind === 'light') press(game, 'light', t);
    else if (kind === 'heavy') press(game, 'heavy', t);
  }

  function comboOpen(game) {
    const c = game.combat?.comboState?.();
    return !!(c && c.open);
  }

  const steps = {
    habit(game, p, tg, t) {
      const { e, d } = tg;
      const H = st.habit || HABITS[0];
      if (st.parryAt != null && t >= st.parryAt) {
        press(game, 'guard', t, Math.max(0.05, st.parryUntil - t));
        st.parryAt = null;
      }
      // the habit's answer to a wind-up: always the same roll (or always a parry)
      const w = windupSeen(e, t);
      if (w && (!p.busy || p.busy.kind === 'block') && p.stamina >= (H.answer === 'parry' ? 10 : 24)) {
        st.reacted = w.start;
        if (H.answer === 'parry') {
          st.parryAt = Math.max(t, w.hitAt - 0.1);
          st.parryUntil = w.hitAt + 0.15;
          stats.rollLog.push({ at: t, side: 'parry', punished: false });
        } else rollTo(game, p, e, H.answer, t);
        st.phase = 'reset';
        st.backed = false;
        st.until = t + (H.opener === 'wait' ? 1.2 : 1.9);
        return;
      }
      const reach = H.opener === 'heavy' ? 1.85 : 1.65;
      const open = (kind) => {
        p.intent.move.x = p.intent.move.z = 0;
        opener(game, p, kind, t);
        st.phase = 'opened';
        st.until = t + (kind === 'heavy' ? 1.3 : 1.1);
        st.comboPresses = 1;
      };
      if (H.opener === 'wait' && st.phase !== 'opened') {
        // patience: hold just outside its reach; strike only what it leaves open
        if (vulnerable(e, t) && !p.busy) {
          if (d <= 1.85) return open('light');
          if (d <= 4) return steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
        }
        if (d > 2.7) steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z, 0.8);
        else if (d < 2.0) steer(p, p.pos.x - e.pos.x, p.pos.z - e.pos.z, 0.6);
        else p.intent.move.x = p.intent.move.z = 0;
        return;
      }
      if (st.phase === 'approach') {
        steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
        if (d <= reach && !p.busy) open(H.opener);
      } else if (st.phase === 'opened') {
        p.intent.move.x = p.intent.move.z = 0;
        if (H.opener !== 'heavy' && comboOpen(game) && st.comboPresses < 3 && d < 2.2) {
          press(game, 'light', t);
          st.comboPresses++;
        }
        if (t >= st.until) {
          st.phase = 'reset';
          st.backed = false;
          st.until = t + (H.opener === 'wait' ? 0.6 : 1.6);
        }
      } else {
        // back off a step and let the exchange end; if it comes into reach once the lull is
        // long enough, the habit opens again (the same way)
        const lull = t >= st.until - 0.2;
        if (lull && d <= reach && !p.busy) return open(H.opener);
        if (d < 3.0 && !st.backed) steer(p, p.pos.x - e.pos.x, p.pos.z - e.pos.z);
        else {
          st.backed = true;
          p.intent.move.x = p.intent.move.z = 0;
        }
        if (t >= st.until && d >= 2.4) {
          st.phase = 'approach';
          st.backed = false;
        }
      }
    },

    // the combo's beat: a press every ~0.45 s while in reach (each one chains), nothing else
    clicker(game, p, tg, t) {
      const { e, d } = tg;
      if (d > 1.5) steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      else p.intent.move.x = p.intent.move.z = 0;
      if (d <= 1.9 && t - st.lastClick >= st.beat) {
        st.lastClick = t;
        st.beat = BEAT.every + (rng.next() * 2 - 1) * BEAT.jitter;
        if (!st.openerAt || t - st.openerAt > 2) opener(game, p, 'light', t);
        else press(game, 'light', t, 0.04);
      }
    },

    // one habit at a time; two counters in a row and it changes (the next of HABITS)
    changer(game, p, tg, t) {
      st.habit ||= HABITS[0];
      // what came of each exchange, in order: an opener countered (sidestepped, or a hit back
      // within 1.2 s), an answer to a wind-up punished (a hit within 0.9 s)
      const done = [];
      for (const w of stats.windows) if (!w.judged && (w.countered || t - w.at > 1.2)) done.push(w);
      for (const r of stats.rollLog) if (!r.judged && (r.punished || t - r.at > 0.9)) done.push(r);
      done.sort((a, b) => a.at - b.at);
      for (const x of done) {
        x.judged = true;
        const hit = !!(x.countered || x.punished);
        st.streak = hit ? (st.streak || 0) + 1 : 0;
        if (st.streak >= 2) {
          st.streak = 0;
          st.habitIndex = ((st.habitIndex || 0) + 1) % HABITS.length;
          st.habit = HABITS[st.habitIndex];
          st.phase = 'reset';
          st.until = t + 0.8;
          stats.switches.push({ at: t, to: st.habit });
        }
      }
      steps.habit(game, p, tg, t);
    },

    varied(game, p, tg, t) {
      const { e, d } = tg;
      if (st.parryAt != null && t >= st.parryAt) {
        press(game, 'guard', t, Math.max(0.05, st.parryUntil - t));
        st.parryAt = null;
      }
      const w = windupSeen(e, t);
      if (w && (!p.busy || p.busy.kind === 'block')) {
        st.reacted = w.start;
        const r = rng.next();
        if (r < 0.42 && p.stamina >= 24) {
          const side = rng.pick(['left', 'right', 'back', 'left', 'right']);
          rollTo(game, p, e, side, t);
        } else if (r < 0.85 && p.stamina >= 20) {
          // a parry: guard pressed just before the blow lands (a person learns the rhythm)
          st.parryAt = Math.max(t, w.hitAt - 0.1);
          st.parryUntil = w.hitAt + 0.15;
        } else if (p.stamina >= 24) rollTo(game, p, e, 'back', t);
        st.phase = 'punish';
        st.until = t + 1.4;
        return;
      }
      // punish a goblin that is open (close in first)
      if (vulnerable(e, t) && d > 1.85 && d <= 4 && !p.busy) {
        steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
        return;
      }
      if (vulnerable(e, t) && d <= 1.85 && !p.busy) {
        if (e.busy?.kind === 'stagger' && rng.next() < 0.35 && d <= 1.9) press(game, 'heavy', t);
        else press(game, 'light', t);
        st.comboPresses = 1;
        st.phase = 'combo';
        st.until = t + 0.9;
        return;
      }
      if (st.phase === 'combo') {
        p.intent.move.x = p.intent.move.z = 0;
        if (comboOpen(game) && st.comboPresses < 3 && d < 2.3) {
          press(game, 'light', t);
          st.comboPresses++;
        }
        if (t >= st.until) {
          st.phase = 'reset';
          st.until = t + 0.6 + rng.next() * 1.2;
        }
        return;
      }
      if (st.phase === 'punish') {
        // after answering a wind-up: close in on its recovery
        if (d > 1.7) steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
        else p.intent.move.x = p.intent.move.z = 0;
        if (t >= st.until) st.phase = 'reset';
        return;
      }
      if (st.phase === 'reset') {
        if (d < 3.2) steer(p, p.pos.x - e.pos.x + (rng.next() - 0.5), p.pos.z - e.pos.z, 0.9);
        else p.intent.move.x = p.intent.move.z = 0;
        if (t >= st.until) {
          st.phase = 'approach';
          st.plan = rng.pick(['light', 'heavy', 'wait', 'guard', 'light', 'wait']);
          st.guardUntil = t + 1.5 + rng.next() * 1.5;
        }
        return;
      }
      // approach with this exchange's plan
      const plan = st.plan || 'light';
      if (plan === 'wait' || plan === 'guard') {
        // patience: hold just outside its reach and let it come
        if (d > 2.7) steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z, 0.8);
        else if (d < 2.0) steer(p, p.pos.x - e.pos.x, p.pos.z - e.pos.z, 0.6);
        else p.intent.move.x = p.intent.move.z = 0;
        if (plan === 'guard' && !held.has('guard')) press(game, 'guard', t, 0.6);
        if (t >= st.guardUntil) {
          st.phase = 'reset';
          st.until = t + 0.4;
        }
        return;
      }
      steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      const reach = plan === 'heavy' ? 1.85 : 1.6 + rng.next() * 0.15;
      if (d <= reach && !p.busy) {
        p.intent.move.x = p.intent.move.z = 0;
        opener(game, p, plan, t);
        st.comboPresses = 1;
        st.phase = plan === 'light' ? 'combo' : 'punish';
        st.until = t + 1.0;
      }
    },

    patient(game, p, tg, t) {
      const { e, d } = tg;
      const w = windupSeen(e, t);
      if (w && (!p.busy || p.busy.kind === 'block') && p.stamina >= 24) {
        st.reacted = w.start;
        st.side = st.side === 'left' ? 'right' : 'left';
        rollTo(game, p, e, w.k === 'lunge' ? st.side : rng.pick(['left', 'right', 'back']), t);
        st.phase = 'punish';
        st.until = t + 1.5;
        return;
      }
      if (vulnerable(e, t) && !p.busy) {
        if (d <= 1.85) {
          press(game, 'light', t);
          st.comboPresses = 1;
          st.phase = 'combo';
          st.until = t + 0.9;
          return;
        }
        if (d <= 4) {
          steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
          return;
        }
      }
      if (st.phase === 'combo') {
        p.intent.move.x = p.intent.move.z = 0;
        if (comboOpen(game) && st.comboPresses < 3 && d < 2.3) {
          press(game, 'light', t);
          st.comboPresses++;
        }
        if (t >= st.until) st.phase = 'wait';
        return;
      }
      if (st.phase === 'punish') {
        if (d > 1.6 && vulnerable(e, t)) steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
        else p.intent.move.x = p.intent.move.z = 0;
        if (t >= st.until) st.phase = 'wait';
        return;
      }
      // wait just outside its reach, guard up
      if (d > 2.8) steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z, 0.8);
      else if (d < 2.1) steer(p, p.pos.x - e.pos.x, p.pos.z - e.pos.z, 0.7);
      else p.intent.move.x = p.intent.move.z = 0;
    },

    masher(game, p, tg, t) {
      const { e, d } = tg;
      if (d > 1.5) steer(p, e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      else p.intent.move.x = p.intent.move.z = 0;
      if (d <= 1.9 && t - st.lastMash >= 0.09) {
        st.lastMash = t;
        if (!st.openerAt || t - st.openerAt > 2) opener(game, p, 'light', t);
        else press(game, 'light', t, 0.03);
      }
    },
  };

  const bot = {
    type,
    stats,
    state: st,
    step(game, dt, t) {
      wire(game);
      world = game.world || null;
      releaseDue(game, t);
      const p = game.player;
      if (!p || !p.alive) return;
      blindUntil = game.combat?.blindedUntil?.(p) || 0;
      const tg = target(game);
      if (!tg) {
        p.intent.move.x = p.intent.move.z = 0;
        return;
      }
      p.intent.face = facingOf(tg.e.pos.x - p.pos.x, tg.e.pos.z - p.pos.z);
      steps[type](game, p, tg, t);
    },
    // the counter rate on the opener, per window of `n` openers
    counterRates(n = 6) {
      const out = [];
      for (let i = 0; i + n <= stats.windows.length; i += n) {
        const w = stats.windows.slice(i, i + n);
        out.push(+(w.filter((x) => x.countered).length / n).toFixed(2));
      }
      return out;
    },
  };
  return bot;
}
