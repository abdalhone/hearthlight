// The player's powers (round 4, proto/DESIGN.md §8.4): what the cards, the relics and the Rebirth
// boons do in a fight, beyond plain numbers. Each one is a game.mods flag (its level the strength)
// that FIGHT's combat (index.js) asks at the right moment; everything strikes through combat's own
// rules (`ctx.pass`, `ctx.damage`), so a foe's dodge, guard and parry still count. Deterministic.
//
//   const pw = createPowers(ctx)   ctx: { now, mods, bus, hud, entities, foesOf, damage, stagger,
//                                         pass(e, opts), elements, player(), isLearner, game }
//   pw.onSwing(e, b)          a swing of the player's resolved: the third arm's slashes follow it
//   pw.onLanded(e, o, dealt, info)   a blow of the player's landed clean (echo, frenzy, sky bolt)
//   pw.onKill(e, o, excess)   a foe fell to the player (lifesteal, overkill)
//   pw.onParry(p, attacker)   a parry (thunder parry, riposte stays in combat)
//   pw.heavyStart(p, b)       a heavy begins: does it become a ground slam?
//   pw.onHeavy(p, b)          a heavy lands its blow: the slam, the executioner
//   pw.ward(p, attacker)      a blow about to land on the player: the third arm may parry it
//   pw.update(dt, t)          scheduled strikes, orbiting blades, frenzy's decay
//
// Flags (core/mods.js FLAGS): thirdArm (1: a slash with every swing, two with a heavy; 2: two and
// three; 3: it also parries a blow for you every 6 s), echo, orbit, frenzy, slam, titan, execute,
// thunderParry, vampiric, overkill, stormborn, rollSlash, secondWind (the Phoenix Heart).

export const ARM = Object.freeze({ mult: 0.5, gap: 0.11, first: 0.12, reach: 0.4, arc: 1.15, ward: 6 });
export const armSlashes = (lv, heavy) => (lv <= 0 ? 0 : heavy ? (lv >= 2 ? 3 : 2) : lv >= 2 ? 2 : 1);
export const ECHO = Object.freeze({ every: [3, 2, 2], mult: [0.6, 0.6, 0.85], delay: 0.26 });
export const ORBIT = Object.freeze({ radius: 1.45, band: 0.6, speed: 4.2, every: 0.55, mult: 0.42, width: 0.42, y: 1.0 });
export const orbitCount = (lv) => (lv > 0 ? 1 + lv : 0);
export function orbitAngles(t, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(t * ORBIT.speed + (i * Math.PI * 2) / n);
  return out;
}
export const FRENZY = Object.freeze({ per: 0.05, move: 0.03, base: 3, perLevel: 2, decay: 2.2 });
export const SLAM = Object.freeze({ after: 0.7, radius: 3.0, perLevel: 0.6, mult: 0.9, stagger: 0.45 });
export const EXECUTE = Object.freeze({ below: 0.22, learner: 0.15, perLevel: 0.05, slow: 0.3, slowFor: 0.45 });
export const LIFESTEAL = Object.freeze({ share: 0.1, perLevel: 0.05 });
export const OVERKILL = Object.freeze({ range: 7, share: 0.5, delay: 0.16 });
export const SKYBOLT = Object.freeze({ every: 4, mult: 1.4 });
export const PHOENIX = Object.freeze({ radius: 3.2, mult: 2 });

export function createPowers(ctx) {
  const { now, mods, bus } = ctx;
  const queue = []; // { at, fn } strikes that follow a swing (they outlive the swing's own state)
  const counts = { arm: 0, armHits: 0, echo: 0, orbitHits: 0, frenzyMax: 0, slams: 0, executes: 0, thunder: 0, lifesteal: 0, overkill: 0, skybolt: 0, ward: 0, phoenix: 0 };
  const st = { landed: 0, echoN: 0, frenzy: 0, frenzyAt: -1e9, orbitHit: new Map(), orbitN: 0, wardAt: -1e9, bolts: 0 };
  const flag = (e, n) => (e && mods ? mods.flag(e.id, n) : 0);
  const alive = (o) => o && o.alive && !o.removed;
  const later = (dt, fn) => queue.push({ at: now() + dt, fn });
  const emit = (name, p) => bus.emit(name, { ...p, at: now() });
  const lightOf = (e) => (mods ? mods.value(e.id, 'damage', 3) : 3);

  function setFrenzy(p, n) {
    const lv = flag(p, 'frenzy');
    const max = FRENZY.base + FRENZY.perLevel * Math.max(0, lv - 1);
    const s = Math.max(0, Math.min(max, n));
    if (s === st.frenzy) return;
    st.frenzy = s;
    counts.frenzyMax = Math.max(counts.frenzyMax, s);
    if (s > 0) mods.set(p.id, 'power:frenzy', { mul: { attackSpeed: 1 + FRENZY.per * s, moveSpeed: 1 + FRENZY.move * s } });
    else mods.clear(p.id, 'power:frenzy');
    emit('power:frenzy', { entity: p, stacks: s, max });
  }

  const api = {
    counts,
    state: st,
    // the third arm: a slash (or more) a breath after each of your swings, in your arc
    onSwing(e, b) {
      const lv = flag(e, 'thirdArm');
      if (!lv || !b || b.armDone) return 0;
      b.armDone = true;
      const heavy = b.k === 'heavy';
      const n = armSlashes(lv, heavy);
      for (let i = 0; i < n; i++) {
        later(ARM.first + ARM.gap * i, () => {
          if (!alive(e)) return;
          counts.arm++;
          emit('arm:slash', { entity: e, index: i, of: n, heavy });
          const r = ctx.pass(e, { spec: b.spec, k: b.k, mult: ARM.mult, reach: (b.spec.reach || 1.8) + ARM.reach, arc: Math.max(b.spec.arc || 1, ARM.arc), kind: 'arm', combo: b.combo });
          counts.armHits += r.hits;
        });
      }
      return n;
    },
    onLanded(e, o, dealt, info = {}) {
      if (!e || e.kind !== 'player' || !(dealt > 0)) return;
      if (info.kind === 'echo' || info.kind === 'orbit' || info.element) return;
      st.landed++;
      // frenzy: faster with every hit
      if (flag(e, 'frenzy')) {
        st.frenzyAt = now();
        setFrenzy(e, st.frenzy + 1);
      }
      // echo strikes: every few hits replays as a spectral echo
      const ev = flag(e, 'echo');
      if (ev && info.kind !== 'arm') {
        st.echoN++;
        const i = Math.min(ECHO.every.length - 1, ev - 1);
        if (st.echoN % ECHO.every[i] === 0) {
          const n = Math.round(dealt * ECHO.mult[i] * 10) / 10;
          later(ECHO.delay, () => {
            if (!alive(o)) return;
            counts.echo++;
            emit('power:echo', { entity: e, target: o });
            const d = ctx.damage(o, n, { source: e, kind: 'echo', label: `Echo ${Math.max(1, Math.round(n))}` });
            if (d > 0) ctx.elements?.onHit(e, o, {});
          });
        }
      }
      // Stormborn: every fourth hit calls a bolt down on what you hit
      if (flag(e, 'stormborn') && info.kind !== 'arm') {
        st.bolts++;
        if (st.bolts % SKYBOLT.every === 0 && alive(o)) {
          counts.skybolt++;
          emit('power:skybolt', { entity: e, target: o });
          ctx.elements?.discharge(o, e, flag(e, 'storm') || 1, 1, { mult: SKYBOLT.mult, label: 'Skybolt' });
        }
      }
    },
    onKill(e, o, excess = 0) {
      if (!e || e.kind !== 'player') return;
      const vl = flag(e, 'vampiric');
      if (vl && alive(e)) {
        const heal = Math.round(e.hpMax * (LIFESTEAL.share + LIFESTEAL.perLevel * (vl - 1)) * 10) / 10;
        const before = e.hp;
        e.hp = Math.min(e.hpMax, e.hp + heal);
        if (e.hp > before) {
          counts.lifesteal++;
          ctx.hud?.popup?.(`+${Math.round(e.hp - before)}`, { at: e, tone: 'heal', ms: 900 });
          emit('power:lifesteal', { entity: e, from: o, amount: e.hp - before });
        }
      }
      if (flag(e, 'overkill')) {
        let best = null;
        let bd = OVERKILL.range;
        for (const x of ctx.entities.all()) {
          if (x === o || !alive(x) || !ctx.foesOf(e, x)) continue;
          const d = Math.hypot(x.pos.x - o.pos.x, x.pos.z - o.pos.z);
          if (d < bd) {
            bd = d;
            best = x;
          }
        }
        if (best) {
          const n = Math.max(1, Math.round((excess + lightOf(e) * OVERKILL.share * 2) * 10) / 10);
          const from = { x: o.pos.x, z: o.pos.z };
          later(OVERKILL.delay, () => {
            if (!alive(best)) return;
            counts.overkill++;
            emit('power:overkill', { entity: e, from, target: best });
            ctx.damage(best, n, { source: e, kind: 'overkill', label: `Overkill ${Math.round(n)}` });
          });
        }
      }
    },
    onParry(p, attacker) {
      const lv = flag(p, 'thunderParry');
      if (!lv || !alive(attacker)) return;
      counts.thunder++;
      emit('power:thunder', { entity: p, target: attacker });
      ctx.elements?.discharge(attacker, p, lv, 2 + lv, { mult: 1.5, label: 'Thunder' });
    },
    // a heavy started just after a roll (or any heavy with Titan's Blood) becomes a ground slam
    heavyStart(p, b) {
      const lv = flag(p, 'slam');
      const titan = flag(p, 'titan');
      const f = p.data.fight || {};
      if ((lv && now() - (f.rollEndAt ?? -1e9) <= SLAM.after) || titan) b.slam = Math.max(1, lv || 1);
      return !!b.slam;
    },
    onHeavy(p, b) {
      if (b.slam) {
        counts.slams++;
        const r = SLAM.radius + SLAM.perLevel * Math.max(0, b.slam - 1);
        emit('power:slam', { entity: p, at: { x: p.pos.x, z: p.pos.z }, radius: r });
        ctx.game?.rig?.addTrauma?.(0.55);
        const dmg = mods.value(p.id, 'heavyDamage', 7) * SLAM.mult;
        for (const o of ctx.entities.all()) {
          if (!alive(o) || !ctx.foesOf(p, o)) continue;
          if (Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) > r + (o.radius || 0.3)) continue;
          const d = ctx.damage(o, dmg, { source: p, kind: 'slam', label: `Slam ${Math.round(dmg)}` });
          if (d > 0) ctx.elements?.onHit(p, o, { heavy: true });
          if (alive(o)) {
            const s = ctx.elements ? ctx.elements.cc(o, SLAM.stagger, 'slam') : SLAM.stagger;
            if (s > 0) ctx.stagger(o, s, p);
          }
        }
      }
    },
    // The executioner: a heavy on a weakened foe ends it, with a short slow moment
    execute(p, o) {
      const lv = flag(p, 'execute');
      if (!lv || !alive(o) || !(o.hpMax > 0)) return false;
      const learner = !!ctx.isLearner?.(o);
      const below = (learner ? EXECUTE.learner : EXECUTE.below) + EXECUTE.perLevel * (lv - 1);
      if (o.hp / o.hpMax > below) return false;
      counts.executes++;
      emit('power:execute', { entity: p, target: o });
      ctx.game?.world?.shot?.('finish', o);
      ctx.damage(o, o.hp + 0.1, { source: p, kind: 'execute', label: 'Executed', ignoreInvuln: true, crit: true });
      return true;
    },
    // The third arm, grown strong (level 3), parries a blow for you every few seconds.
    ward(p, attacker) {
      if (flag(p, 'thirdArm') < 3) return false;
      if (now() - st.wardAt < ARM.ward) return false;
      st.wardAt = now();
      counts.ward++;
      emit('arm:ward', { entity: p, attacker });
      return true;
    },
    // Phoenix Heart (Second Wind made loud): fire bursts round you as you rise.
    phoenix(p) {
      counts.phoenix++;
      emit('power:phoenix', { entity: p, at: { x: p.pos.x, z: p.pos.z }, radius: PHOENIX.radius });
      const n = lightOf(p) * PHOENIX.mult;
      for (const o of ctx.entities.all()) {
        if (!alive(o) || !ctx.foesOf(p, o)) continue;
        if (Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) > PHOENIX.radius + (o.radius || 0.3)) continue;
        ctx.damage(o, n, { source: p, kind: 'phoenix', element: 'ember', ignoreInvuln: true });
        if (alive(o)) ctx.elements?.apply(o, 'ember', p, 1, false, false);
      }
    },
    orbitHits(p, t) {
      const lv = flag(p, 'orbit');
      if (!lv || !alive(p)) return 0;
      const n = orbitCount(lv);
      const angs = orbitAngles(t, n);
      let hits = 0;
      for (const o of ctx.entities.all()) {
        if (!alive(o) || !ctx.foesOf(p, o)) continue;
        const dx = o.pos.x - p.pos.x;
        const dz = o.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (Math.abs(d - ORBIT.radius) > ORBIT.band + (o.radius || 0.3)) continue;
        const a = Math.atan2(dz, dx);
        const touch = angs.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < ORBIT.width + (o.radius || 0.3) / Math.max(0.5, d));
        if (!touch) continue;
        if (t - (st.orbitHit.get(o.id) ?? -1e9) < ORBIT.every) continue;
        st.orbitHit.set(o.id, t);
        const dealt = ctx.damage(o, Math.round(lightOf(p) * ORBIT.mult * 10) / 10, { source: p, kind: 'orbit' });
        if (dealt > 0) {
          hits++;
          counts.orbitHits++;
          st.orbitN++;
          if (st.orbitN % 3 === 0) ctx.elements?.onHit(p, o, {});
        }
      }
      return hits;
    },
    update(dt, t) {
      for (let i = queue.length - 1; i >= 0; i--) {
        if (t < queue[i].at) continue;
        const q = queue.splice(i, 1)[0];
        q.fn();
      }
      const p = ctx.player();
      if (!p) return;
      api.orbitHits(p, t);
      if (st.frenzy > 0 && (t - st.frenzyAt > FRENZY.decay || !flag(p, 'frenzy') || !p.alive)) setFrenzy(p, 0);
    },
    pending: () => queue.length,
    reset() {
      queue.length = 0;
      st.orbitHit.clear();
    },
  };
  return api;
}
