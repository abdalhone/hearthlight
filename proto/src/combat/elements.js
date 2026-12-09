// Magic on your damage (round 4, proto/DESIGN.md §8.3): four elements carried by weapons, relics,
// cards and Rebirth boons (as game.mods flags `ember frost storm void`, their level the potency),
// the statuses they leave on a foe, and the reactions when two meet on one foe. FIGHT's combat
// calls `onHit` for every blow of the player's that lands clean; everything here is plain numbers on
// the foe's own fight bag (`data.fight.el`), deterministic (no randomness), tested in Node.
//
//   const el = createElements(ctx)   ctx: { now, entities, damage, stagger, foesOf, bus, hud, mods, player, isLearner }
//   el.onHit(attacker, target, { heavy, base, kind })   a clean hit: the element(s) it carries land
//   el.update(dt, t)                  burns tick, chill thaws, a freeze ends, an implosion falls
//   el.slow(e) -> 0..1                how much a foe's chill slows its feet and its blows (1 = none)
//   el.frozen(e) -> bool / el.status(e) -> { ember, frost, storm, void, frozen } (the HUD's icons)
//   el.onDown(e)                      a burning foe that falls bursts and spreads its fire
//
//   Ember: burns (damage over time, up to 3 stacks); a burning foe that falls bursts and spreads it.
//   Frost: chill slows (12% a stack); 5 stacks freeze it; a heavy on a frozen foe shatters it.
//   Storm: hits charge it; at 3 a bolt discharges and chains to nearby foes with a short stun.
//   Void:  hits mark it; at 3 marks it implodes after a breath, pulling foes together, and you heal.
//   Reactions (two elements on one foe): Steam Blast (ember+frost), Overload (storm+ember),
//   Shatter-spread (frost+storm), Collapse (void with any).
//
// Fairness (DESIGN §7.3, the goblins included): every hold (a freeze, a storm's stun, a pull, an
// overload's reel) goes through `cc()`: diminishing returns per foe (each within 8 s lasts half the
// last; after three, 4 s of immunity), so nothing is stun-locked; a learner's holds are shorter still.

export const ELEMENT_IDS = Object.freeze(['ember', 'frost', 'storm', 'void']);
export const ELEMENTS = Object.freeze({
  ember: Object.freeze({ id: 'ember', name: 'Ember', color: '#ff7a2a', glow: '#ffb347', text: 'burns; a burning foe that falls bursts and spreads the fire' }),
  frost: Object.freeze({ id: 'frost', name: 'Frost', color: '#7fd8ff', glow: '#d8f6ff', text: 'chills and slows; five chills freeze; a heavy shatters the frozen' }),
  storm: Object.freeze({ id: 'storm', name: 'Storm', color: '#c9a8ff', glow: '#f2e8ff', text: 'charges; at three a bolt leaps to nearby foes and stuns them' }),
  void: Object.freeze({ id: 'void', name: 'Void', color: '#b04cff', glow: '#e3b8ff', text: 'marks; at three the foe implodes, pulling others in, and you heal' }),
});

export const EL = Object.freeze({
  ember: { stacks: 3, seconds: 4, dps: 0.38, tick: 0.5, burst: { radius: 3.2, mult: 1.6 } },
  frost: { per: 1, heavy: 2, max: 5, slow: 0.12, thaw: 3.2, freeze: 1.4, shatter: { mult: 4, radius: 2.4, splash: 1.1 } },
  storm: { per: 1, heavy: 2, at: 3, bolt: 1.1, chain: { count: 2, radius: 5.5, mult: 0.85, stun: 0.32 }, decay: 4 },
  void: { per: 1, heavy: 2, at: 3, delay: 0.28, radius: 4.6, pull: 2.2, mult: 1.25, heal: { flat: 1.5, share: 0.05 }, decay: 5 },
  potency: 0.35, // each level past the first: +35% to the element's damage
  react: { cooldown: 1.4 },
  cc: { window: 8, decay: 0.5, max: 3, immune: 4, learner: 0.7, floor: 0.12 },
});

export const REACTIONS = Object.freeze({
  'ember+frost': Object.freeze({ id: 'steam', name: 'Steam Blast', color: '#f4f4f4', radius: 3.0, mult: 2.2, push: 4 }),
  'ember+storm': Object.freeze({ id: 'overload', name: 'Overload', color: '#ffcf5a', radius: 3.4, mult: 2.5, push: 6.5, reel: 0.45 }),
  'frost+storm': Object.freeze({ id: 'shatter-spread', name: 'Shatter-spread', color: '#bfe9ff', radius: 4.2, mult: 1.7, chill: 2 }),
  'ember+void': Object.freeze({ id: 'collapse', name: 'Collapse', color: '#d36bff', radius: 5.0, mult: 1.6, pull: 2.4 }),
  'frost+void': Object.freeze({ id: 'collapse', name: 'Collapse', color: '#d36bff', radius: 5.0, mult: 1.6, pull: 2.4 }),
  'storm+void': Object.freeze({ id: 'collapse', name: 'Collapse', color: '#d36bff', radius: 5.0, mult: 1.6, pull: 2.4 }),
});
export const reactionOf = (a, b) => (a && b && a !== b ? REACTIONS[[a, b].sort().join('+')] || null : null);

// The elements a player carries now (mods flags), in a fixed order, with their levels.
export function elementsOf(mods, owner) {
  const out = [];
  if (!mods) return out;
  for (const id of ELEMENT_IDS) {
    const lv = mods.flag(owner, id);
    if (lv > 0) out.push({ id, level: lv });
  }
  return out;
}

// Diminishing returns on holds (pure: tested). rec: the foe's { list: [at...], immuneUntil }.
export function ccScale(rec, t, learner = false, C = EL.cc) {
  if (t < (rec.immuneUntil ?? -1e9)) return 0;
  rec.list = (rec.list || []).filter((x) => t - x < C.window);
  if (rec.list.length >= C.max) {
    rec.immuneUntil = t + C.immune;
    rec.list = [];
    return 0;
  }
  const k = Math.pow(C.decay, rec.list.length) * (learner ? C.learner : 1);
  rec.list.push(t);
  return k;
}

export function createElements(ctx) {
  const { now, entities, bus } = ctx;
  const counts = { applied: 0, reactions: 0, bursts: 0, freezes: 0, shatters: 0, chains: 0, implosions: 0, heals: 0, cc: 0, ccDenied: 0 };
  const pendingImplode = []; // { target, at, by, potency }
  const El = (e) => {
    const f = e.data.fight || (e.data.fight = {});
    if (!f.el) f.el = { ember: null, frost: 0, frostAt: -1e9, frozenUntil: 0, storm: 0, stormAt: -1e9, void: 0, voidAt: -1e9, cc: { list: [] }, reactAt: -1e9, last: null };
    return f.el;
  };
  const alive = (o) => o && o.alive && !o.removed;
  const lightOf = (by) => (by && ctx.mods ? ctx.mods.value(by.id, 'damage', 3) : 3);
  const potencyK = (lv) => 1 + EL.potency * Math.max(0, (lv || 1) - 1);
  const near = (at, r, by) => entities.all().filter((o) => alive(o) && ctx.foesOf(by, o) && Math.hypot(o.pos.x - at.x, o.pos.z - at.z) <= r + (o.radius || 0.3));
  const emit = (name, p) => bus.emit(name, { ...p, at: now() });

  // a hold on a foe (freeze, stun, pull, reel), through diminishing returns: the seconds it got
  function cc(o, seconds, kind) {
    const rec = El(o).cc;
    const k = ccScale(rec, now(), !!ctx.isLearner?.(o));
    const s = seconds * k;
    if (s < EL.cc.floor) {
      counts.ccDenied++;
      emit('element:resist', { target: o, kind });
      return 0;
    }
    counts.cc++;
    return s;
  }

  function hit(o, n, by, element, extra = {}) {
    if (!alive(o) || !(n > 0)) return 0;
    return ctx.damage(o, Math.round(n * 10) / 10, { source: by, kind: extra.kind || element, element, ignoreInvuln: !!extra.ignoreInvuln, label: extra.label });
  }

  // ---- each element's mark on one foe ----
  function ember(o, by, lv) {
    const s = El(o);
    const stacks = Math.min(EL.ember.stacks, (s.ember?.stacks || 0) + 1);
    s.ember = { stacks, until: now() + EL.ember.seconds, next: now() + EL.ember.tick, by, lv, acc: 0 };
  }
  function frost(o, by, lv, heavy) {
    const s = El(o);
    const t = now();
    if (t < s.frozenUntil) {
      // a heavy on a frozen foe shatters it
      if (heavy) shatter(o, by, lv);
      return;
    }
    s.frost = Math.min(EL.frost.max, s.frost + (heavy ? EL.frost.heavy : EL.frost.per));
    s.frostAt = t;
    if (s.frost >= EL.frost.max) {
      const secs = cc(o, EL.frost.freeze + 0.2 * (lv - 1), 'freeze');
      s.frost = 0;
      if (secs > 0) {
        s.frozenUntil = t + secs;
        o.busy = { kind: 'frozen', until: t + secs, lockMove: true, lockFace: true, vel: null };
        counts.freezes++;
        emit('element:freeze', { target: o, by, until: t + secs });
      }
    }
  }
  function shatter(o, by, lv) {
    const s = El(o);
    s.frozenUntil = 0;
    if (o.busy?.kind === 'frozen') o.busy = null;
    counts.shatters++;
    const L = lightOf(by) * potencyK(lv);
    emit('element:shatter', { target: o, by });
    hit(o, L * EL.frost.shatter.mult, by, 'frost', { kind: 'shatter', label: `Shatter ${Math.round(L * EL.frost.shatter.mult)}` });
    for (const x of near(o.pos, EL.frost.shatter.radius, by)) if (x !== o) hit(x, L * EL.frost.shatter.splash, by, 'frost', { kind: 'shard' });
  }
  function storm(o, by, lv, heavy) {
    const s = El(o);
    const t = now();
    if (t - s.stormAt > EL.storm.decay) s.storm = 0;
    s.storm += heavy ? EL.storm.heavy : EL.storm.per;
    s.stormAt = t;
    if (s.storm >= EL.storm.at) {
      s.storm = 0;
      discharge(o, by, lv, EL.storm.chain.count + (lv - 1));
    }
  }
  // a bolt on `o`, then chains to the nearest others (each once), each with a short stun
  function discharge(o, by, lv, count, { mult = EL.storm.bolt, label = null } = {}) {
    const L = lightOf(by) * potencyK(lv);
    const path = [o];
    counts.chains++;
    hit(o, L * mult, by, 'storm', { kind: 'bolt', label });
    const st = cc(o, EL.storm.chain.stun, 'stun');
    if (alive(o) && st > 0) ctx.stagger(o, st, by);
    let from = o;
    for (let i = 0; i < count; i++) {
      let best = null;
      let bd = EL.storm.chain.radius;
      for (const x of near(from.pos, EL.storm.chain.radius, by)) {
        if (path.includes(x)) continue;
        const d = Math.hypot(x.pos.x - from.pos.x, x.pos.z - from.pos.z);
        if (d < bd) {
          bd = d;
          best = x;
        }
      }
      if (!best) break;
      path.push(best);
      hit(best, L * EL.storm.chain.mult, by, 'storm', { kind: 'chain' });
      const s2 = cc(best, EL.storm.chain.stun, 'stun');
      if (alive(best) && s2 > 0) ctx.stagger(best, s2, by);
      from = best;
    }
    emit('element:chain', { by, path: path.map((x) => ({ x: x.pos.x, z: x.pos.z, id: x.id })), targets: path });
    return path;
  }
  function voidMark(o, by, lv, heavy) {
    const s = El(o);
    const t = now();
    if (t - s.voidAt > EL.void.decay) s.void = 0;
    s.void += heavy ? EL.void.heavy : EL.void.per;
    s.voidAt = t;
    if (s.void >= EL.void.at && !pendingImplode.some((p) => p.target === o)) {
      s.void = 0;
      pendingImplode.push({ target: o, at: t + EL.void.delay, by, lv });
      emit('element:collapse-start', { target: o, by, at: t + EL.void.delay });
    }
  }
  function implode(p) {
    const o = p.target;
    const by = p.by;
    const at = { x: o.pos.x, z: o.pos.z };
    counts.implosions++;
    const voidT = ctx.mods?.flag(by?.id, 'voidTouched') || 0;
    const radius = EL.void.radius + 1.2 * voidT;
    const L = lightOf(by) * potencyK(p.lv);
    let dealt = 0;
    const pulled = pull(at, radius, EL.void.pull + 0.6 * voidT, by);
    for (const x of [o, ...pulled.filter((x) => x !== o)]) dealt += hit(x, L * EL.void.mult, by, 'void', { kind: 'implode', ignoreInvuln: true });
    emit('element:implode', { target: o, by, at: { ...at }, radius, pulled });
    // a little life back
    if (by && alive(by) && by.kind === 'player') {
      const heal = Math.round((EL.void.heal.flat + EL.void.heal.share * by.hpMax) * (1 + voidT) * 10) / 10;
      const before = by.hp;
      by.hp = Math.min(by.hpMax, by.hp + heal);
      if (by.hp > before) {
        counts.heals++;
        ctx.hud?.popup?.(`+${Math.round(by.hp - before)}`, { at: by, tone: 'heal', ms: 900, className: 'tw-pop-el tw-pop-void' });
        emit('element:heal', { entity: by, amount: by.hp - before });
      }
    }
    return dealt;
  }
  // foes near `at` drawn toward it (a knock-back toward the centre), each through the holds' rule
  function pull(at, radius, strength, by) {
    const out = [];
    for (const x of near(at, radius, by)) {
      const dx = at.x - x.pos.x;
      const dz = at.z - x.pos.z;
      const d = Math.hypot(dx, dz);
      out.push(x);
      if (d < 0.6) continue;
      const s = cc(x, 0.3, 'pull');
      if (s <= 0) continue;
      const sp = Math.min(strength, d - 0.5) / 0.22;
      x.busy = { kind: 'hurt', until: now() + 0.22, lockMove: true, lockFace: true, vel: { x: (dx / d) * sp, z: (dz / d) * sp }, pulled: true };
    }
    return out;
  }

  // ---- reactions ----
  function activeOn(o) {
    const s = El(o);
    const t = now();
    const out = [];
    if (s.ember && t < s.ember.until) out.push('ember');
    if (s.frost > 0 || t < s.frozenUntil) out.push('frost');
    if (s.storm > 0 && t - s.stormAt <= EL.storm.decay) out.push('storm');
    if (s.void > 0 && t - s.voidAt <= EL.void.decay) out.push('void');
    return out;
  }
  function react(o, incoming, by, lv) {
    const s = El(o);
    const t = now();
    if (t - s.reactAt < EL.react.cooldown) return null;
    const on = activeOn(o).filter((x) => x !== incoming);
    if (!on.length) return null;
    const other = on[0];
    const r = reactionOf(other, incoming);
    if (!r) return null;
    s.reactAt = t;
    counts.reactions++;
    const chainK = ctx.mods?.flag(by?.id, 'chainReaction') ? 1.5 : 1;
    fireReaction(r, o, by, lv, chainK, [other, incoming]);
    // Chain Reaction: it leaps once to the nearest other foe
    if (chainK > 1) {
      const nxt = near(o.pos, 6, by).filter((x) => x !== o).sort((a, b) => Math.hypot(a.pos.x - o.pos.x, a.pos.z - o.pos.z) - Math.hypot(b.pos.x - o.pos.x, b.pos.z - o.pos.z))[0];
      if (nxt) fireReaction(r, nxt, by, lv, 1, [other, incoming], true);
    }
    return r;
  }
  function fireReaction(r, o, by, lv, k, pair, chained = false) {
    const s = El(o);
    const L = lightOf(by) * potencyK(lv) * k;
    const radius = r.radius * (k > 1 ? 1.25 : 1);
    const at = { x: o.pos.x, z: o.pos.z };
    // the two statuses are spent
    if (pair.includes('ember')) s.ember = null;
    if (pair.includes('frost')) {
      s.frost = 0;
      if (r.id !== 'shatter-spread') s.frozenUntil = Math.min(s.frozenUntil, now());
    }
    if (pair.includes('storm')) s.storm = 0;
    if (pair.includes('void')) s.void = 0;
    emit('element:reaction', { reaction: r.id, name: r.name, target: o, by, at, radius, pair: pair.slice(), chained });
    ctx.hud?.popup?.(r.name, { at: o, tone: 'reward', ms: 1300, rise: 1.4, className: `tw-pop-react tw-pop-react-${r.id}` });
    const hitList = near(at, radius, by);
    if (!hitList.includes(o) && alive(o)) hitList.unshift(o);
    for (const x of hitList) {
      const n = L * r.mult * (x === o ? 1 : 0.75);
      hit(x, n, by, pair[1], { kind: r.id, ignoreInvuln: true });
      if (!alive(x)) continue;
      if (r.push) {
        const dx = x.pos.x - at.x;
        const dz = x.pos.z - at.z;
        const d = Math.hypot(dx, dz) || 1;
        if (x !== o || d > 0.1) {
          const sp = r.push;
          if (cc(x, 0.25, 'push') > 0) x.busy = { kind: 'hurt', until: now() + 0.25, lockMove: true, lockFace: true, vel: { x: (dx / d) * sp, z: (dz / d) * sp } };
        }
      }
      if (r.reel) {
        const sx = cc(x, r.reel, 'reel');
        if (sx > 0) ctx.stagger(x, sx, by);
      }
      if (r.chill) {
        const sx = El(x);
        sx.frost = Math.min(EL.frost.max - 1, sx.frost + r.chill);
        sx.frostAt = now();
      }
    }
    if (r.pull) {
      pull(at, radius, r.pull, by);
      // the other element spreads to all it drew in
      const spread = pair.find((x) => x !== 'void');
      for (const x of near(at, radius, by)) if (x !== o && spread) apply(x, spread, by, lv, false, false);
    }
  }

  // one element landing on one foe (no reaction check: `react` decides first)
  function apply(o, id, by, lv, heavy, canReact = true) {
    if (!alive(o)) return;
    counts.applied++;
    El(o).last = id;
    if (canReact && react(o, id, by, lv)) return;
    if (!alive(o)) return;
    if (id === 'ember') ember(o, by, lv);
    else if (id === 'frost') frost(o, by, lv, heavy);
    else if (id === 'storm') storm(o, by, lv, heavy);
    else if (id === 'void') voidMark(o, by, lv, heavy);
    emit('element:apply', { target: o, element: id, by });
  }

  const api = {
    counts,
    cc,
    discharge,
    pull,
    // A clean hit of `by` on `o`: the element it carries (several held: they take turns, hit by hit).
    onHit(by, o, { heavy = false, force = null } = {}) {
      if (!by || !o || !alive(o)) return null;
      const held = force ? [{ id: force, level: 1 }] : elementsOf(ctx.mods, by.id);
      if (!held.length) return null;
      const f = by.data.fight || (by.data.fight = {});
      f.elTurn = (f.elTurn || 0) + 1;
      const pick = held[f.elTurn % held.length];
      // Heart of Winter: any blow shatters the frozen, not only a heavy
      const winter = ctx.mods?.flag(by.id, 'winterHeart') > 0;
      apply(o, pick.id, by, pick.level, heavy || (winter && api.frozen(o)));
      return pick.id;
    },
    apply,
    update(dt, t) {
      for (const o of entities.all()) {
        const s = o.data?.fight?.el;
        if (!s || !o.alive) continue;
        // burning
        if (s.ember) {
          if (t >= s.ember.until) s.ember = null;
          else if (t >= s.ember.next) {
            s.ember.next = t + EL.ember.tick;
            const ash = ctx.mods?.flag(s.ember.by?.id, 'ashenCrown') ? 1.25 : 1;
            const n = lightOf(s.ember.by) * EL.ember.dps * EL.ember.tick * s.ember.stacks * potencyK(s.ember.lv) * ash;
            hit(o, Math.max(0.1, n), s.ember.by, 'ember', { kind: 'burn', ignoreInvuln: true });
          }
        }
        // chill thaws a stack at a time
        if (s.frost > 0 && t - s.frostAt > EL.frost.thaw) {
          s.frost = Math.max(0, s.frost - 1);
          s.frostAt = t - EL.frost.thaw * 0.6;
        }
        if (s.frozenUntil && t >= s.frozenUntil) {
          s.frozenUntil = 0;
          if (o.busy?.kind === 'frozen') o.busy = null;
        }
        if (s.storm > 0 && t - s.stormAt > EL.storm.decay) s.storm = 0;
        if (s.void > 0 && t - s.voidAt > EL.void.decay) s.void = 0;
      }
      for (let i = pendingImplode.length - 1; i >= 0; i--) {
        const p = pendingImplode[i];
        if (t < p.at) continue;
        pendingImplode.splice(i, 1);
        if (alive(p.target)) implode(p);
      }
    },
    // A foe that falls while it burns bursts, and the fire spreads to those near it.
    onDown(o) {
      const s = o?.data?.fight?.el;
      if (!s || !s.ember || now() >= s.ember.until) return false;
      const by = s.ember.by;
      const lv = s.ember.lv;
      s.ember = null;
      counts.bursts++;
      const L = lightOf(by) * potencyK(lv);
      emit('element:burst', { target: o, by, at: { x: o.pos.x, z: o.pos.z }, radius: EL.ember.burst.radius });
      for (const x of near(o.pos, EL.ember.burst.radius, by)) {
        hit(x, L * EL.ember.burst.mult, by, 'ember', { kind: 'burst', ignoreInvuln: true });
        if (alive(x)) ember(x, by, lv);
      }
      return true;
    },
    slow(o) {
      const s = o?.data?.fight?.el;
      if (!s) return 1;
      return 1 - EL.frost.slow * Math.min(EL.frost.max - 1, s.frost || 0);
    },
    frozen: (o) => !!o?.data?.fight?.el && now() < (o.data.fight.el.frozenUntil || 0),
    status(o) {
      const s = o?.data?.fight?.el;
      if (!s) return null;
      const t = now();
      return {
        ember: s.ember && t < s.ember.until ? s.ember.stacks : 0,
        frost: s.frost || 0,
        frozen: t < (s.frozenUntil || 0),
        storm: t - s.stormAt <= EL.storm.decay ? s.storm : 0,
        void: t - s.voidAt <= EL.void.decay ? s.void : 0,
        imploding: pendingImplode.some((p) => p.target === o),
      };
    },
    reset() {
      pendingImplode.length = 0;
    },
  };
  return api;
}
