// The player: the entity and its controller (proto/DESIGN.md §2.3). BASE owns movement and
// aim; FIGHT owns everything the player DOES (attacks, roll, guard), reading game.input and
// writing e.busy / e.moveScale (DESIGN §8.1).
//
//   const p = spawnPlayer(game, spawn)       // the entity, game.player
//   controlPlayer(game, p)                   // every step, before the systems: WASD -> intent
//
// WASD moves relative to the camera's yaw. The mouse aims: the ground point under the pointer
// becomes game.aim and the player faces it. When the pointer is off the game view (or has not
// moved for a while and the player walks) the player faces the way it walks.

import { cameraRelative, facingOf } from '../core/math.js';
import { LOOKS } from './looks.js';

export const PLAYER = Object.freeze({
  speed: 3.6, // m/s walking
  turnRate: 22, // rad/s: the aim is crisp
  radius: 0.34,
  hp: 30,
  stamina: 100,
  aimIdle: 1.6, // seconds without pointer movement before walking turns the player again
});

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

export function controlPlayer(game, p) {
  const { input, rig } = game;
  const a = input.enabled ? input.axis() : { forward: 0, right: 0 };
  const mv = cameraRelative(a.forward, a.right, rig.yaw);
  p.intent.move.x = mv.x;
  p.intent.move.z = mv.z;
  const m = input.mouse;
  const now = game.loop.time;
  if (m.inside && (m.x !== game._aimLast.x || m.y !== game._aimLast.y)) {
    game._aimLast.x = m.x;
    game._aimLast.y = m.y;
    game._aimLast.t = now;
  }
  const g = m.inside ? rig.groundAt(m.ndcX, m.ndcY, p.pos.y || 0) : null;
  game.aim = g
    ? { x: g.x, z: g.z, valid: true }
    : {
        x: p.pos.x + Math.sin(p.facing) * 3,
        z: p.pos.z + Math.cos(p.facing) * 3,
        valid: false,
      };
  rig.setAim(g);
  const walking = Math.abs(mv.x) + Math.abs(mv.z) > 0.01;
  const pointerFresh = m.inside && now - game._aimLast.t < PLAYER.aimIdle;
  if (g && (pointerFresh || !walking)) {
    const dx = g.x - p.pos.x;
    const dz = g.z - p.pos.z;
    if (dx * dx + dz * dz > 0.04) p.intent.face = facingOf(dx, dz);
  } else if (walking) {
    p.intent.face = facingOf(mv.x, mv.z);
  }
}
