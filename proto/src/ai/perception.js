// What a foe may know of the player (proto/DESIGN.md §7.3): the player AS SEEN AT LEAST
// `delay` SECONDS AGO. Every fixed step the AI records the player's state here; a brain reads the
// newest record that is at least its reaction delay old (220 ms, more when it is staggered),
// so no foe ever reacts to something faster than a person could. Pure: testable in Node.
//
//   const per = createPerception();
//   per.record(player, t, combat)        every step (ai.update)
//   per.seen(t, delay) -> record | null   the player as seen `delay` seconds ago (or older)
//   record: { t, x, z, vx, vz, facing, alive, hp (share), busy, phase, combo, fumbled,
//             guarding, rolling, rollDir, staggered, recovering, busyUntil, openUntil, start, hitAt, mash, blind }

export const KEEP = 2.5; // seconds of history

export function createPerception() {
  const buf = [];
  return {
    record(p, t, combat = null) {
      if (!p) return;
      const b = p.busy;
      let phase = null;
      if (b && b.kind && b.kind.startsWith('attack:')) phase = t < b.hitAt ? 'windup' : t < b.activeEnd ? 'active' : 'recover';
      buf.push({
        t,
        x: p.pos.x,
        z: p.pos.z,
        vx: p.vel.x,
        vz: p.vel.z,
        facing: p.facing,
        alive: p.alive,
        hp: p.hpMax > 0 ? p.hp / p.hpMax : 1,
        busy: b ? (b.kind.startsWith('attack:') ? b.kind : b.kind) : null,
        attack: b && b.kind.startsWith('attack:') ? b.k : null,
        phase,
        combo: b && b.kind === 'attack:light' ? b.combo : 0,
        fumbled: !!(b && b.fumbled),
        guarding: combat ? !!combat.isGuarding(p) : false,
        blind: combat?.blindedUntil ? combat.blindedUntil(p) > t : false, // rubbing dirt from its eyes
        rolling: !!(b && b.kind === 'roll'),
        rollDir: b && b.kind === 'roll' ? { ...b.dir } : null,
        rollEnds: b && b.kind === 'roll' ? b.until : null,
        staggered: !!(b && (b.kind === 'stagger' || b.kind === 'hurt')),
        recovering: !!(b && b.kind.startsWith('attack:') && t >= b.activeEnd),
        busyUntil: b && b.kind.startsWith('attack:') ? b.until : null, // when the swing it saw ends (its known length)
        openUntil: b && (b.kind.startsWith('attack:') || b.kind === 'stagger' || b.kind === 'hurt') ? b.until : null, // a recovery or a reel: how long it lasts (a known length)
        start: b && b.kind.startsWith('attack:') ? b.start : null, // when the swing it sees began
        hitAt: b && b.kind.startsWith('attack:') ? b.hitAt : null, // when its blow lands (the kit's numbers)
        mash: !!(b && b.mash), // a swing a rushed press started
      });
      while (buf.length && buf[0].t < t - KEEP) buf.shift();
    },
    // The newest record at least `delay` old. Never a fresher one.
    seen(t, delay) {
      const cut = t - delay;
      for (let i = buf.length - 1; i >= 0; i--) if (buf[i].t <= cut + 1e-9) return buf[i];
      return null;
    },
    // Records between two ages (the brain looks back at what it saw, e.g. "did it attack lately?").
    since(t, delay, span) {
      const hi = t - delay;
      const lo = hi - span;
      return buf.filter((r) => r.t <= hi + 1e-9 && r.t >= lo);
    },
    clear() {
      buf.length = 0;
    },
    get size() {
      return buf.length;
    },
  };
}
