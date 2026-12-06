// The camera's big moments (proto/DESIGN.md §6.3), WORLD's: the letterboxed cut-ins and the
// real-time establishing shots behind the title card and the chapter's end.
//
//   const cinema = createCinema(game, world);
//   cinema.shot(kind, subject) -> Promise | null    // a cut-in by its preset (SHOTS)
//   cinema.update(dt), cinema.render(realDt), cinema.dispose()
//
// Cut-ins come from facts on the bus, so no other module needs to ask for them:
//   threat   foe:seen (first sight of a learning foe; a warm-up foe's kind once a session)
//   return   foe:return (the goblin back, remembering you)
//   finish   combat:down (or combat:finish, a beaten foe struck down for good) of a foe by the
//            player, when it was a learning foe or the last foe standing near: a hit-stop, then
//            slow motion while the camera closes in
//   hook     story:beat 'hook' or item:pickup 'sealed-note'
//   ledger   on request only (GROWTH may call world.shot('ledger', player) for a stage-up)
// None starts while a pausing panel is open, and a lesser one never cuts over a running one.
//
// Slow motion writes game.loop.timeScale cooperatively: it only writes while the scale is 1 or
// the value it wrote itself, and puts back 1 only if the scale is still its own (FIGHT's
// hit-stop does the same, so neither undoes the other).
//
// Establishing shots run in real time while the game is paused behind a card:
//   intro    until the chapter starts (the title and the how-to): from just inside the gate, a
//            slow creep up the forest path toward the dark wood, then a glide back down into the
//            player's view
//   end      after chapter:end: the camera rises behind the player and looks into the dark wood

import { clamp, smooth01, angleDiff } from '../core/math.js';
import { SPAWNS, AREAS } from './layout.js';

export const SHOTS = Object.freeze({
  threat: { duration: 1.6, distance: 6.6, pitch: 0.34, yawOffset: 0.36, rate: 4.2, focus: 0.62, priority: 2 },
  threatSmall: { duration: 1.0, distance: 7.4, pitch: 0.38, yawOffset: 0.3, rate: 4.6, focus: 0.55, priority: 1 },
  return: { duration: 1.7, distance: 6.4, pitch: 0.33, yawOffset: -0.36, rate: 4.2, focus: 0.62, priority: 2 },
  finish: { duration: 0.6, distance: 5.2, pitch: 0.35, yawOffset: -0.3, rate: 11, focus: 0.55, priority: 3, slow: { stopMs: 110, scale: 0.3, ms: 1250 }, shake: [0.1, 0.22] },
  hook: { duration: 2.6, distance: 4.6, pitch: 0.62, yawOffset: 0.38, rate: 3.2, focus: 0.85, priority: 3 },
  ledger: { duration: 1.7, distance: 5.6, pitch: 0.4, yawOffset: -0.14, rate: 4, focus: 0.3, priority: 2 },
});

// A cut's yaw offset (pure: tested): the side, ±|mag| around the base yaw, from which the player
// and the subject stand furthest apart on screen, so a flat character never hides the other (or
// the sealed note). The preset's sign wins a tie; a subject on the player keeps the preset.
export function sideOffset(baseYaw, who, subject, mag) {
  if (!who || !subject) return mag;
  const dx = subject.x - who.x;
  const dz = subject.z - who.z;
  if (Math.hypot(dx, dz) < 0.3) return mag;
  const bearing = Math.atan2(dx, dz);
  const spread = (o) => Math.abs(Math.sin(angleDiff(baseYaw + o, bearing)));
  return spread(-mag) > spread(mag) + 1e-6 ? -mag : mag;
}

// The establishing shots' poses (pure: tested against the camera's limits).
export function introPose(t, baseYaw) {
  // from just inside the gate, up the forest path into the dark wood: the gate's two lanterns
  // flank the title, the people of the square stand behind the lens (none cut by the frame's
  // edge), and the camera creeps toward the trees
  return {
    target: { x: 1.4 + Math.sin(t * 0.06) * 0.6, y: 2.2, z: 14 + Math.min(2.5, t * 0.1) },
    yaw: baseYaw - 0.08 + Math.sin(t * 0.05) * 0.07,
    pitch: 0.32,
    distance: 12,
  };
}
// The end: behind the player, low, looking into the dark wood; the camera looks at the ground a
// little behind the player, so the player stands in the upper third, above the end card.
export function endPose(t, player, baseYaw) {
  const p = player?.pos || SPAWNS.player;
  return {
    target: { x: p.x - Math.sin(baseYaw) * 1.5, y: (p.y || 0) + 0.05, z: p.z - Math.cos(baseYaw) * 1.5 },
    yaw: baseYaw - 0.06 + Math.sin(t * 0.04) * 0.05,
    pitch: 0.34,
    distance: 10 - Math.min(1.4, t * 0.05),
  };
}

const MODAL = (game) => (game.loop?.pauseReasons || []).some((r) => r.startsWith('panel:') || r === 'hidden');

export function createCinema(game, world) {
  const { bus } = game;
  const offs = [];
  const seen = new Set(); // foe ids (and warm-up kinds) already given a threat shot
  let current = null; // { kind, priority, started }
  let lastEnd = -1e9;
  let lastHookAt = -1e9;
  let slow = null; // { phase, t, cfg }
  let wrote = null; // the timeScale this module last wrote
  let realT = 0;
  let intro = { on: !(game.options?.skipIntro || game.session > 1), w: 0, out: 0, t: 0 };
  let ending = { on: false, t: 0, w: 0, delay: 0 };

  const rig = () => game.rig || null;
  const player = () => game.player || null;
  const isLearner = (foe) => {
    if (!foe) return false;
    try {
      if (game.ai?.learners?.().includes(foe.id)) return true;
    } catch {
      /* a placeholder may not know */
    }
    return !!(foe.tags?.has?.('learner') || /goblin/i.test(foe.name || '') || foe.data?.ai?.learns);
  };

  function setScale(v) {
    const loop = game.loop;
    if (!loop || typeof loop.timeScale !== 'number') return;
    if (v === 1) {
      if (wrote != null && loop.timeScale === wrote) loop.timeScale = 1;
      wrote = null;
      return;
    }
    if (loop.timeScale === 1 || loop.timeScale === wrote) {
      loop.timeScale = v;
      wrote = v;
    }
  }

  function shot(kind, subject = null) {
    const cfg = SHOTS[kind];
    const r = rig();
    if (!cfg || !r || typeof game.cutin !== 'function') return null;
    if (MODAL(game) && kind !== 'hook') return null;
    if (intro.on || ending.on) return null;
    const now = game.loop?.time ?? 0;
    // a running cut-in (WORLD's or anyone's: game.cutin without a priority counts 1) is not cut
    // over by a lesser or equal one
    if (r.cutting && cfg.priority <= (r.cut?.priority ?? 1)) return null;
    if (!current && now - lastEnd < 1.2 && cfg.priority < 3) return null;
    const target = subject || player();
    if (!target) return null;
    current = { kind, priority: cfg.priority, started: now };
    if (cfg.slow) slow = { phase: 'stop', t: 0, cfg: cfg.slow };
    if (cfg.shake) r.shake(cfg.shake[0], cfg.shake[1]);
    const who = player()?.pos;
    const yawOffset = sideOffset(r.baseYaw, who, target.pos || target, cfg.yawOffset);
    const p = game.cutin({ target, kind, letterbox: true, ...cfg, yawOffset });
    Promise.resolve(p).then((done) => {
      if (current?.kind === kind && (done || !r.cutting)) {
        current = null;
        lastEnd = game.loop?.time ?? 0;
      }
    });
    return p;
  }

  // ---- facts on the bus ----
  offs.push(
    bus.on('foe:seen', ({ foe, first } = {}) => {
      if (!foe || first === false) return;
      if (isLearner(foe)) {
        if (seen.has(foe.id)) return;
        seen.add(foe.id);
        shot('threat', foe);
      } else {
        const kind = `kind:${foe.look?.id || foe.name || foe.kind}`;
        if (seen.has(kind)) return;
        seen.add(kind);
        shot('threatSmall', foe);
      }
    }),
  );
  offs.push(
    bus.on('foe:return', ({ foe } = {}) => {
      if (foe) shot('return', foe);
    }),
  );
  const finishing = ({ entity, by } = {}) => {
    if (!entity || entity.kind !== 'foe') return;
    const me = player();
    const byPlayer = by && (by === me || by.kind === 'player' || by.id === 'player');
    if (!byPlayer) return;
    const others = (game.entities?.ofKind?.('foe') || []).filter((f) => f !== entity && f.alive && Math.hypot(f.pos.x - entity.pos.x, f.pos.z - entity.pos.z) < 16);
    if (isLearner(entity) || others.length === 0) shot('finish', entity);
  };
  // the blow that beats it, and (FIGHT's branch) the blow that strikes a beaten foe down for good
  offs.push(bus.on('combat:down', finishing));
  offs.push(bus.on('combat:finish', finishing));
  const hook = (subject) => {
    const now = game.loop?.time ?? 0;
    if (now - lastHookAt < 4) return;
    lastHookAt = now;
    shot('hook', subject || player());
  };
  // the hook frames the sealed note when WORLD placed one near the player (world.addProp('note'))
  const noteNear = () => {
    const me = player();
    if (!me) return null;
    let best = null;
    let bd = 12;
    for (const h of world.placed?.() || []) {
      if (h.kind !== 'note') continue;
      const p = h.object.position;
      const d = Math.hypot(p.x - me.pos.x, p.z - me.pos.z);
      if (d < bd) {
        bd = d;
        best = { pos: { x: p.x, y: p.y, z: p.z } };
      }
    }
    return best;
  };
  offs.push(bus.on('story:beat', ({ beat } = {}) => beat === 'hook' && hook(noteNear())));
  offs.push(bus.on('item:pickup', ({ item } = {}) => item === 'sealed-note' && hook(noteNear())));
  offs.push(
    bus.on('chapter:start', () => {
      if (intro.on) intro.out = 1e-6; // begin the glide down into the game
    }),
  );
  offs.push(
    bus.on('chapter:end', () => {
      ending = { on: true, t: 0, w: 0, delay: 1.1 };
      rig()?.endCut?.();
    }),
  );

  // ---- real time: slow motion and the establishing shots ----
  function render(realDt = 1 / 60) {
    const dt = clamp(realDt || 0, 0, 0.25);
    realT += dt;
    // slow motion: a short stop, then slow, easing back to full speed
    if (slow) {
      slow.t += dt * 1000;
      const c = slow.cfg;
      if (slow.phase === 'stop') {
        setScale(0.04);
        if (slow.t >= c.stopMs) slow = { ...slow, phase: 'slow', t: 0 };
      } else {
        const k = slow.t / c.ms;
        if (k >= 1) {
          setScale(1);
          slow = null;
        } else setScale(k < 0.65 ? c.scale : c.scale + (1 - c.scale) * smooth01((k - 0.65) / 0.35));
      }
    }
    const r = rig();
    if (!r?.setShot) return;
    // the intro: drift while the cards are up, then glide into the follow pose
    if (intro.on) {
      intro.t += dt;
      // a story that never says chapter:start must not keep the camera: once play runs with no
      // card up for a moment, glide down anyway
      const cardUp = game.hud?.isOpen?.('title') || game.hud?.isOpen?.('howto');
      if (!intro.out && !cardUp && !game.loop?.paused) {
        intro.idle = (intro.idle || 0) + dt;
        if (intro.idle > 0.6) intro.out = 1e-6;
      } else intro.idle = 0;
      if (intro.out > 0) {
        intro.out += dt;
        intro.w = 1 - smooth01(intro.out / 1.8);
        if (intro.w <= 0.001) {
          intro.on = false;
          r.setShot(null);
          return;
        }
      } else intro.w = 1;
      r.setShot({ ...introPose(intro.t, r.baseYaw), weight: intro.w });
      return;
    }
    if (ending.on) {
      ending.t += dt;
      const t = Math.max(0, ending.t - ending.delay);
      ending.w = smooth01(t / 2.8);
      r.setShot({ ...endPose(t, player(), r.baseYaw), weight: ending.w });
    }
  }

  return {
    shot,
    render,
    get state() {
      return {
        cut: current?.kind || null,
        slow: slow ? slow.phase : null,
        intro: intro.on ? +intro.w.toFixed(3) : 0,
        ending: ending.on ? +ending.w.toFixed(3) : 0,
        seen: [...seen],
        realT,
      };
    },
    // tests and checks: drive the intro's end, or jump an establishing shot's clock
    _skipIntro() {
      intro = { on: false, w: 0, out: 0, t: 0 };
      rig()?.setShot?.(null);
    },
    dispose() {
      for (const off of offs) off?.();
      if (slow || wrote != null) setScale(1);
      slow = null;
      rig()?.setShot?.(null);
      rig()?.endCut?.();
    },
  };
}

export { AREAS };
