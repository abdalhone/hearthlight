// The player: the entity and its controller (proto/DESIGN.md §2.3, §5a.3). BASE owns movement
// and facing; FIGHT owns everything the player DOES (attacks, roll, guard), reading game.input
// and writing e.busy / e.moveScale (DESIGN §8.1).
//
//   const p = spawnPlayer(game, spawn)       // the entity, game.player
//   controlPlayer(game, p)                   // every step, before the systems: WASD -> intent
//
// WASD moves relative to the camera's view, with quick starts and stops (core/entities.js) and
// the body turning fast and smooth toward where it goes. Out of a fight, a walk that keeps going
// becomes a run (RUN); in a fight the pace is the kit's.
//
// Where the player faces:
//   - locked on (Q / middle mouse; the camera's rig.locked): toward the foe, so WASD strafes and
//     backs away facing it;
//   - an attack pressed: toward the locked foe, else the foe in front within a cone and reach
//     (soft assist), else where the player pushes, else where the camera looks;
//   - otherwise the way it walks.
// With the mouse free (not captured, or `?mouselock=0`), the old aim still works: the ground point
// under the pointer becomes game.aim and the player faces it.

import { cameraRelative, facingOf, angleDiff } from '../core/math.js';
import { assistFacing } from '../render/camera.js';
import { LOOKS } from './looks.js';

export const PLAYER = Object.freeze({
  speed: 3.6, // m/s walking: the kit's pace in a fight
  turnRate: 22, // rad/s: crisp (the 3D body eases the last few degrees)
  radius: 0.34,
  hp: 30,
  stamina: 100,
  aimIdle: 1.6, // seconds without pointer movement before walking turns the player again
});
// Out of a fight a walk that keeps going becomes a run.
export const RUN = Object.freeze({ speed: 5.2, after: 0.45, calm: 9, rampUp: 3.2, rampDown: 9 });

export function spawnPlayer(game, spawn = game.world.spawns.player) {
  return game.entities.add({
    id: 'player',
    kind: 'player',
    name: 'You',
    team: 'player',
    look: LOOKS.player,
    pos: { x: spawn.x, z: spawn.z },
    facing: spawn.facing ?? 0,
    speed: PLAYER.speed,
    turnRate: PLAYER.turnRate,
    radius: PLAYER.radius,
    hp: PLAYER.hp,
    stamina: PLAYER.stamina,
  });
}

// Is a fight near (no running then)?
function inFight(game, p) {
  const foe = game.combat?.engaged?.();
  if (foe && foe.alive) return true;
  if (game.rig?.locked) return true;
  for (const e of game.entities?.all?.() || []) {
    if (!e.alive || e === p) continue;
    // a person counts once armed to fight (FIGHT's combat.arm), not for standing against you
    if (e.kind !== 'foe' && !(e.kind === 'person' && e.team === 'outlaw' && e.data?.fight?.kit)) continue;
    const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    const mode = e.data?.ai?.mode;
    if (d < RUN.calm && mode !== 'idle' && mode !== 'home') return true;
  }
  return false;
}

export function controlPlayer(game, p) {
  const { input, rig } = game;
  const dt = 1 / 60;
  const a = input.enabled ? input.axis() : { forward: 0, right: 0 };
  // locked on, the keys go by the line to the foe (W toward it, A and D round it, S straight
  // back), not by the camera, which looks past the shoulder at an angle to that line (round 3's
  // verifier A: by the camera, D spiralled in toward the goblin and A out away from it)
  const locked = rig.locked;
  const ldx = locked ? locked.pos.x - p.pos.x : 0;
  const ldz = locked ? locked.pos.z - p.pos.z : 0;
  const basis = locked && ldx * ldx + ldz * ldz > 0.09 ? facingOf(ldx, ldz) : rig.yaw;
  const mv = cameraRelative(a.forward, a.right, basis);
  p.intent.move.x = mv.x;
  p.intent.move.z = mv.z;
  const walking = Math.abs(mv.x) + Math.abs(mv.z) > 0.01;
  const now = game.loop?.time ?? 0;
  const ctl = p.data.control || (p.data.control = { moveFor: 0, pace: PLAYER.speed });
  // the pace: a run out of a fight, the kit's walk in one
  ctl.moveFor = walking ? ctl.moveFor + dt : 0;
  const fight = inFight(game, p);
  const wantPace = !fight && ctl.moveFor > RUN.after ? RUN.speed : PLAYER.speed;
  ctl.pace += (wantPace - ctl.pace) * Math.min(1, dt * (wantPace > ctl.pace ? RUN.rampUp : RUN.rampDown));
  p.speed = ctl.pace;
  ctl.running = ctl.pace > PLAYER.speed + 0.3;

  const lookMode = !!input.look?.locked; // the mouse looks around (pointer lock)
  const lock = rig.locked || null;
  const camFacing = rig.yaw;
  const m = input.mouse;
  // the free mouse: the ground point under the pointer (the old aim)
  let g = null;
  if (!lookMode) {
    if (m.inside && (m.x !== game._aimLast.x || m.y !== game._aimLast.y)) {
      game._aimLast.x = m.x;
      game._aimLast.y = m.y;
      game._aimLast.t = now;
    }
    g = m.inside ? rig.groundAt(m.ndcX, m.ndcY, p.pos.y || 0) : null;
  }
  const facingNow = p.intent.face ?? p.facing;
  game.aim = g
    ? { x: g.x, z: g.z, valid: true }
    : { x: p.pos.x + Math.sin(facingNow) * 3, z: p.pos.z + Math.cos(facingNow) * 3, valid: false };
  rig.setAim?.(g);

  // an attack pressed now goes somewhere sensible
  const attacking = input.enabled && (input.pressed('light') || input.pressed('heavy'));
  const busyAttack = p.busy && p.busy.kind && p.busy.kind.startsWith('attack:');
  if (lock) {
    p.intent.face = facingOf(lock.pos.x - p.pos.x, lock.pos.z - p.pos.z);
  } else if (attacking && (lookMode || !g)) {
    const dir = walking ? facingOf(mv.x, mv.z) : camFacing;
    const r = assistFacing(p, game.entities?.all?.() || [], dir);
    ctl.assist = r.target;
    p.intent.face = r.facing;
    // a fresh swing turns at once (a chained one keeps turning at the body's rate)
    if (!p.busy || p.busy.kind === 'block') p.facing = r.facing;
  } else if (busyAttack && ctl.assist && ctl.assist.alive && !ctl.assist.removed) {
    // during the wind-up the swing tracks the foe it went for
    p.intent.face = facingOf(ctl.assist.pos.x - p.pos.x, ctl.assist.pos.z - p.pos.z);
  } else if (!lookMode && g) {
    const pointerFresh = m.inside && now - game._aimLast.t < PLAYER.aimIdle;
    if (pointerFresh || !walking) {
      const dx = g.x - p.pos.x;
      const dz = g.z - p.pos.z;
      if (dx * dx + dz * dz > 0.04) p.intent.face = facingOf(dx, dz);
    } else if (walking) p.intent.face = facingOf(mv.x, mv.z);
  } else if (walking) {
    p.intent.face = facingOf(mv.x, mv.z);
    ctl.assist = null;
  } else if (!busyAttack) ctl.assist = null;
  // a hard turn while running bleeds a little speed (the body plants and turns)
  if (walking && ctl.running && Math.abs(angleDiff(facingOf(mv.x, mv.z), p.facing)) > 2.2) ctl.pace = Math.max(PLAYER.speed, ctl.pace - 1.2);
}
