// Draws every entity that has a `look` (proto/DESIGN.md §5, §5a). BASE owns it. It only READS
// entities (position, facing, anim, fx, busy, velocity); nobody draws a character any other way.
// Each one is a 3D body (render/actors3d) once the models are ready, else a flat billboard (the
// fallback, and `?quality=low`): both have the Billboard's interface.
//
//   const view = createActorsView({ scene, entities, bus, clock, isGuarding })
//   view.render(alpha, rig)     // every frame: interpolated position, facing, the body's clips
//   view.of(entity)             // its Billboard or 3D actor (or null): topOf() for HUD anchors
//   view.cue(entity, name, s)   // a one-shot gesture on a 3D body (PickUp, Interact, Cheer…)
//   view.dispose()
//
// A body is made the first time an entity with a look is drawn (entity:spawn may come before the
// look is set), and dropped on entity:remove. Changing e.look swaps it; the 3D models becoming
// ready swaps every billboard for its body.

import { Billboard, localLightFn } from './billboard.js';
import { onReady } from './actors3d/index.js';
import { lerpPos } from '../core/entities.js';
import { wrapAngle, angleDiff } from '../core/math.js';
import { STEP } from '../core/loop.js';

export function createActorsView({ scene, entities, bus = null, clock = null, isGuarding = null }) {
  const boards = new Map(); // entity id -> { bb, look }
  const p = { x: 0, y: 0, z: 0 };
  let lastT = null;
  const offs = [];
  if (bus) {
    offs.push(bus.on('entity:remove', ({ entity }) => drop(entity.id)));
    // gestures: picking things up, talking, a level won
    const player = () => entities.all().find((e) => e.kind === 'player') || null;
    const cuePlayer = (name, s) => {
      const pl = player();
      if (pl) view.cue(pl, name, s);
    };
    // the sealed note is read (Interact); anything else is picked up
    offs.push(bus.on('item:pickup', ({ item } = {}) => (item === 'sealed-note' ? cuePlayer('Interact', 1.2) : cuePlayer('PickUp', 0.9))));
    offs.push(bus.on('loot:pickup', () => cuePlayer('PickUp', 0.9)));
    offs.push(bus.on('talk:open', () => cuePlayer('Interact', 0.8)));
    offs.push(bus.on('growth:level', () => cuePlayer('Cheer', 1.3)));
    offs.push(bus.on('combat:spare', () => cuePlayer('Interact', 0.8)));
  }
  // the models became ready: every billboard gives way to its body
  offs.push(
    onReady(() => {
      for (const [id, b] of [...boards]) if (!b.bb.is3d) drop(id);
    }),
  );

  function drop(id) {
    const b = boards.get(id);
    if (!b) return;
    b.bb.dispose();
    boards.delete(id);
  }

  const view = {
    render(alpha, rig) {
      const camYaw = rig.yaw;
      const camPitch = rig.pitch;
      // the body's clock: game time, interpolated like the positions (slow motion slows it)
      const now = clock ? clock() : null;
      const time = now != null ? now - STEP * (1 - alpha) : null;
      const dt = time != null && lastT != null ? Math.max(0, Math.min(0.1, time - lastT)) : 1 / 60;
      if (time != null) lastT = time;
      const light = localLightFn();
      for (const e of entities.all()) {
        if (!e.look) continue;
        let b = boards.get(e.id);
        if (b && b.look !== e.look) {
          drop(e.id);
          b = null;
        }
        if (!b) {
          b = { bb: new Billboard(e.look), look: e.look };
          // a 3D body's feet: each one that lands is heard (SOUND), as the eye sees it land
          if (b.bb.is3d && bus) {
            const ent = e;
            b.bb.onStep = (foot) => bus.emit('body:step', { entity: ent, foot });
          }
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
          // what a 3D body reads besides (a billboard ignores these)
          entity: e,
          time,
          dt,
          guarding: isGuarding ? !!isGuarding(e) : false,
          localLight: light,
        });
      }
    },
    of(e) {
      return boards.get(typeof e === 'string' ? e : e?.id)?.bb || null;
    },
    cue(e, name, seconds = 1) {
      const bb = view.of(e);
      if (bb && bb.is3d) bb.cue(name, seconds);
    },
    count: () => boards.size,
    count3d: () => [...boards.values()].filter((b) => b.bb.is3d).length,
    dispose() {
      offs.forEach((f) => f?.());
      for (const id of [...boards.keys()]) drop(id);
    },
  };
  return view;
}
