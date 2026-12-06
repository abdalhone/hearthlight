// Draws every entity that has a `look` as a billboard (proto/DESIGN.md §5). BASE owns it.
// It only READS entities (position, facing, anim, fx); nobody draws a character any other way.
//
//   const view = createActorsView({ scene, entities, bus });
//   view.render(alpha, rig)     // every frame: interpolated position, camera-facing, frames
//   view.of(entity)             // its Billboard (or null): topOf() for HUD anchors
//   view.dispose()
//
// A billboard is made the first time an entity with a look is drawn (entity:spawn may come
// before the look is set), and dropped on entity:remove. Changing e.look swaps the billboard.

import { Billboard } from './billboard.js';
import { lerpPos } from '../core/entities.js';
import { wrapAngle, angleDiff } from '../core/math.js';

export function createActorsView({ scene, entities, bus = null }) {
  const boards = new Map(); // entity id -> { bb, look }
  const p = { x: 0, y: 0, z: 0 };
  const offRemove = bus?.on('entity:remove', ({ entity }) => drop(entity.id));

  function drop(id) {
    const b = boards.get(id);
    if (!b) return;
    b.bb.dispose();
    boards.delete(id);
  }

  return {
    render(alpha, rig) {
      const camYaw = rig.yaw;
      const camPitch = rig.pitch;
      for (const e of entities.all()) {
        if (!e.look) continue;
        let b = boards.get(e.id);
        if (b && b.look !== e.look) {
          drop(e.id);
          b = null;
        }
        if (!b) {
          b = { bb: new Billboard(e.look), look: e.look };
          scene.add(b.bb.root);
          boards.set(e.id, b);
        }
        lerpPos(e, alpha, p);
        const facing = wrapAngle(e.prevFacing + angleDiff(e.facing, e.prevFacing) * alpha);
        b.bb.update({
          x: p.x,
          y: p.y,
          z: p.z,
          facing,
          camYaw,
          camPitch,
          anim: e.anim,
          elapsed: e.animT,
          speed: e.animSpeed,
          fx: e.visible ? e.fx : { hidden: true },
        });
      }
    },
    of(e) {
      return boards.get(typeof e === 'string' ? e : e?.id)?.bb || null;
    },
    count: () => boards.size,
    dispose() {
      offRemove?.();
      for (const id of [...boards.keys()]) drop(id);
    },
  };
}
