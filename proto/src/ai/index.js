// FIGHT's AI module (proto/DESIGN.md §7): the foes, their brains, the opponent model that
// learns the player. This is BASE's PLACEHOLDER: one foe that walks up and circles you, so the
// skeleton has someone to swing at. FIGHT replaces the body of this file (and adds
// opponent_model.js, goblin_brain.js… under proto/src/ai/**) and keeps the API below.
//
//   install(game) -> ai system:
//     update(dt, t)                    every brain thinks (on its own cadence) and sets e.intent
//     spawn(kind, at, opts) -> entity  'goblin' | 'bramble' | … (the story asks: DESIGN §13)
//     foes() -> entity[]               the living foes
//     learners() -> foeId[]            foes with an opponent model (the Ledger reads these)
//     snapshot(foeId) -> LearnerSnapshot | null   what it has learned (DESIGN §7.2), read-only
//     memory() -> object | null        the saved model of a goblin that fled and lived (§12)
//   Events: ai:learned, ai:predict, ai:intent, ai:outadapted, ai:habit, foe:seen, foe:flee,
//   foe:escaped, foe:return (payloads in DESIGN §3).

import { facingOf } from '../core/math.js';
import { LOOKS } from '../entities/looks.js';

export function install(game) {
  const { entities } = game;

  function spawn(kind = 'foe', at = game.world.spawns.foe, opts = {}) {
    return entities.add({
      kind: 'foe',
      name: opts.name || 'Placeholder Foe',
      team: 'wild',
      look: kind === 'bramble' ? LOOKS.bramble : LOOKS.goblin,
      pos: { x: at.x, z: at.z },
      facing: at.facing ?? Math.PI,
      speed: 2.6,
      hp: 12,
      radius: 0.32,
      data: { ai: { kind, think: 0 } },
    });
  }

  // The placeholder brain: approach to ~2.4 m, then circle; never attacks.
  function think(e, p) {
    const dx = p.pos.x - e.pos.x;
    const dz = p.pos.z - e.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    e.intent.face = facingOf(dx, dz);
    if (d > 12) {
      e.intent.move.x = 0;
      e.intent.move.z = 0;
    } else if (d > 2.6) {
      e.intent.move.x = (dx / d) * 0.8;
      e.intent.move.z = (dz / d) * 0.8;
    } else {
      // circle: perpendicular, a little outward when too close
      const out = d < 2 ? -0.5 : 0;
      e.intent.move.x = (-dz / d) * 0.5 + (dx / d) * out;
      e.intent.move.z = (dx / d) * 0.5 + (dz / d) * out;
    }
  }

  spawn('foe');

  return {
    name: 'ai',
    placeholder: true,
    update(dt) {
      const p = game.player;
      for (const e of entities.ofKind('foe')) {
        if (!e.alive || !p) {
          e.intent.move.x = e.intent.move.z = 0;
          continue;
        }
        const a = e.data.ai;
        a.think -= dt;
        if (a.think <= 0) {
          a.think = 0.1; // brains think about every 0.1 s (DESIGN §7.3)
          think(e, p);
        }
      }
    },
    spawn,
    foes: () => entities.ofKind('foe').filter((e) => e.alive),
    learners: () => [],
    snapshot: () => null,
    memory: () => null,
    dispose() {},
  };
}
