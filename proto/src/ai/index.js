// FIGHT's AI module (proto/DESIGN.md §7): the foes, their brains, and the opponent model that
// learns the player.
//
//   install(game) -> ai system:
//     update(dt, t)                    every brain thinks (on its own cadence) and sets e.intent
//     spawn(kind, at, opts) -> entity  'goblin' | 'bramble' (the story asks: DESIGN §13)
//     foes() -> entity[]               the living foes
//     learners() -> foeId[]            foes with an opponent model (the Ledger reads these)
//     snapshot(foeId) -> LearnerSnapshot | null   what it has learned (DESIGN §7.2), read-only
//     memory() -> object | null        the saved model of a goblin that fled and lived (§12)
//     model(foeId)                     the live model (tests; the Ledger reads snapshot() only)
//     test                             hooks for tests and checks (a bot, the fairness record)
//   Events: ai:learned, ai:predict, ai:intent, ai:outadapted, ai:habit, foe:seen, foe:flee,
//   foe:escaped, foe:return (payloads in DESIGN §3).
//
// Foes wake when they see the player (sight range and line of sight), fight, go home when the
// player leaves their leash, and (the goblin) flee when badly hurt and losing. A goblin that
// escapes keeps its model (ai/memory.js) and comes back knowing you. Each brain sees the
// player through ai/perception.js: as of at least 220 ms ago, more while staggered.
// When the story is BASE's placeholder (this branch alone), the AI stages the clearing itself
// (three bramble curs and the goblin at the world's spawns) and brings an escaped goblin back
// after a while; with PEOPLE's story, the story calls spawn() at its beats.

import { createRng } from '../core/rng.js';
import { facingOf } from '../core/math.js';
import { createOpponentModel } from './opponent_model.js';
import { createGoblinBrain, FAIR, INTENT_MIN, PLANS, planFor } from './goblin_brain.js';
import { createWarmupBrain } from './warmup_brain.js';
import { createPerception } from './perception.js';
import { FOES, kindOf } from './foes.js';
import { loadMemory, saveMemory, forgetMemory } from './memory.js';

export { FOES, PLANS, planFor, FAIR };

const ESCAPE = { dist: 17, burrow: 9, cornered: 1.6 };
const RETURN_AFTER = 40; // seconds (placeholder story only: PEOPLE's story decides when)
const AGAINST = {
  'sidestep-first-swing': 'light',
  'punish-heavy-windup': 'heavy',
  'stab-recovery': 'light',
  'sidestep-second-swing': 'light',
  'dirt-on-guard': 'guard',
  'lunge-impatient': 'wait',
  'feint-bait': 'roll',
  'keep-distance': 'step-in',
  'close-in': 'step-out',
};

export function install(game) {
  const { bus, entities } = game;
  const baseRng = game.rng || createRng(game.seed || 1);
  const per = createPerception();
  const learners = new Map(); // foeId -> { e, model, brain, lastPred, gone }
  const seenKinds = new Set();
  const sys = { auto: false, returnAt: null, spawns: 0 };
  const fair = { minSeenAge: Infinity, thinks: 0, attacks: 0, windups: [] };
  const now = () => game.loop.time;
  const dist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

  function spawn(kind = 'bramble', at = null, opts = {}) {
    const k = kindOf(kind);
    const def = FOES[k];
    const sp = game.world?.spawns || {};
    const place = at || (k === 'goblin' ? sp.goblin : sp.foe) || { x: 0, z: 10, facing: Math.PI };
    sys.spawns++;
    const rng = baseRng.fork(`${k}:${sys.spawns}`);
    const e = entities.add({
      kind: 'foe',
      name: opts.name || def.name,
      team: 'wild',
      look: def.look,
      pos: { x: place.x, z: place.z },
      facing: place.facing ?? Math.PI,
      speed: def.speed,
      hp: def.hp,
      stamina: def.stamina,
      radius: def.radius,
      turnRate: 10,
      data: {
        ai: { kind: k, mode: 'idle', post: { x: place.x, z: place.z, facing: place.facing ?? Math.PI }, think: rng.next() * FAIR.think, remembers: false, escapes: 0 },
        fight: { kit: def.kit, spareable: !!def.spareable, poise: def.poise || 0, regen: def.regen ?? 30 },
      },
    });
    if (def.learns) {
      const model = createOpponentModel();
      const mem = loadMemory(game.store);
      if (mem) {
        model.fromJSON(mem.model);
        e.data.ai.remembers = true;
        e.data.ai.escapes = mem.escapes || 1;
      }
      const brain = createGoblinBrain({ model, rng, kit: def.kit });
      e.brain = brain;
      learners.set(e.id, { e, model, brain, lastPred: null, gone: false });
      if (mem) bus.emit('foe:return', { foe: e, remembers: true });
    } else {
      e.brain = createWarmupBrain({ rng, kit: def.kit });
    }
    return e;
  }

  // ---- what the model hears ----
  function onToken(tk) {
    const L = tk.foeId ? learners.get(tk.foeId) : null;
    if (!L || L.gone || !L.e.alive) return;
    const r = L.model.observe(tk.token, tk);
    const foeId = L.e.id;
    for (const o of r.learned) bus.emit('ai:learned', { foeId, obs: { ...o, plan: planFor(o) } });
    if (r.outadapted) bus.emit('ai:outadapted', { foeId, predicted: r.outadapted.predicted, actual: r.outadapted.actual, confidence: r.outadapted.confidence, at: tk.at });
    for (const h of r.habits) bus.emit('ai:habit', { foeId, key: h.key, peakShare: h.peakShare, share: h.share });
    const p = r.prediction;
    if (p && (!L.lastPred || L.lastPred.next !== p.next || Math.abs(L.lastPred.confidence - p.confidence) >= 0.1)) {
      L.lastPred = p;
      bus.emit('ai:predict', { foeId, next: p.next, confidence: p.confidence, given: p.given });
    }
  }

  // ---- sight, the THREAT banner ----
  function wake(e) {
    const a = e.data.ai;
    a.mode = 'fight';
    const first = !seenKinds.has(a.kind);
    seenKinds.add(a.kind);
    bus.emit('foe:seen', { foe: e, first });
    if (!first && !(a.kind === 'goblin' && !a.bannered)) return;
    a.bannered = true;
    const def = FOES[a.kind];
    game.hud.banner({
      kicker: def.threat.kicker,
      title: e.name,
      sub: a.remembers ? 'It remembers you' : def.threat.sub,
      tone: 'threat',
      ms: 3200,
    });
    if (a.kind === 'goblin') {
      // a short cut-in: the threat first seen
      const t = now();
      e.busy = { kind: 'taunt', until: t + 1.3, lockMove: true, lockFace: false, vel: null };
      e.anim = 'attack';
      e.animT = 0;
      e.animHold = t + 0.6;
      game.cutin?.({ target: e, duration: 1.5, distance: 6.2, letterbox: true });
    }
  }

  // ---- doing what a brain decided ----
  function apply(e, dec, t) {
    const a = e.data.ai;
    const L = learners.get(e.id);
    a.last = dec.action;
    a.plan = dec.plan || null;
    e.intent.move.x = 0;
    e.intent.move.z = 0;
    if (dec.face != null) e.intent.face = dec.face;
    const intent = (actsAt) => {
      if (!L || !dec.plan || !(dec.confidence >= INTENT_MIN) || !(actsAt - t >= 0.15 - 1e-9)) return;
      bus.emit('ai:intent', { foeId: e.id, move: dec.action, against: dec.against || AGAINST[dec.plan] || null, confidence: dec.confidence, at: t, actsAt, plan: dec.plan });
    };
    switch (dec.action) {
      case 'approach':
      case 'circle':
      case 'back-off': {
        const k = dec.action === 'approach' && !dec.bait ? 1 : dec.action === 'circle' ? 0.7 : dec.bait ? 1 : 0.85;
        e.intent.move.x = (dec.move?.x || 0) * k;
        e.intent.move.z = (dec.move?.z || 0) * k;
        break;
      }
      case 'stab':
      case 'lunge':
      case 'feint':
      case 'dirt':
      case 'bite': {
        const b = game.combat?.attack(e, dec.action, { aim: dec.aim, miss: dec.miss ?? 0, plan: dec.plan, against: dec.against || AGAINST[dec.plan] || null, confidence: dec.confidence || 0, windup: dec.windup });
        if (b && typeof b === 'object') {
          fair.attacks++;
          intent(b.hitAt);
        }
        break;
      }
      case 'sidestep': {
        const tell = Math.max(0.15, dec.tell ?? FAIR.tell);
        e.busy = { kind: 'tell', until: t + tell, lockMove: true, lockFace: true, vel: dec.drift ? { x: dec.drift.x, z: dec.drift.z } : null };
        e.fx.squash = 0.86;
        a.pendingStep = { at: t + tell, dir: dec.dir, plan: dec.plan };
        intent(t + tell);
        break;
      }
      case 'flee':
        startFlee(e, false);
        break;
      default:
        break;
    }
  }

  function startFlee(e, spared) {
    const a = e.data.ai;
    if (a.mode === 'flee') return;
    a.mode = 'flee';
    a.spared = !!spared;
    e.speed = FOES[a.kind].fleeSpeed || e.speed * 1.2;
    bus.emit('foe:flee', { foe: e, remembers: learners.has(e.id) });
    game.hud.toast(spared ? `The ${shortName(e)} scrambles up and runs.` : `The ${shortName(e)} breaks and runs!`, { tone: 'warn', ms: 2400 });
  }
  const shortName = (e) => (e.name || 'foe').replace(/^Thornwood /, '').toLowerCase();

  function escape(e) {
    const a = e.data.ai;
    const L = learners.get(e.id);
    if (L) {
      const mem = loadMemory(game.store);
      saveMemory(game.store, L.model, { escapes: (mem?.escapes || a.escapes || 0) + 1 });
      L.gone = true;
    }
    bus.emit('foe:escaped', { foe: e, remembers: !!L });
    game.hud.toast(`The ${shortName(e)} got away. It will remember you.`, { tone: 'warn', ms: 2600 });
    entities.remove(e);
    if (sys.auto && a.kind === 'goblin') sys.returnAt = now() + RETURN_AFTER;
  }

  function burrowOf(e) {
    const b = game.world?.bounds || { minX: -30, maxX: 30, minZ: -14, maxZ: 62 };
    const post = e.data.ai.post;
    return { x: Math.max(b.minX + 1, Math.min(b.maxX - 1, post.x + (post.x >= 0 ? 6 : -6))), z: Math.min(b.maxZ - 1, post.z + 16) };
  }

  // ---- one foe, one step ----
  function stepFoe(e, dt, t, p) {
    const a = e.data.ai;
    const def = FOES[a.kind];
    if (e.busy?.kind === 'taunt' && t >= e.busy.until) e.busy = null;
    // a sidestep's tell is over: the hop
    if (a.pendingStep && t >= a.pendingStep.at) {
      if (e.busy?.kind === 'tell') e.busy = null;
      const ps = a.pendingStep;
      a.pendingStep = null;
      e.fx.squash = 1;
      if (game.combat?.roll(e, ps.dir) && e.busy) e.busy.plan = ps.plan || null;
    }
    if (!e.alive) {
      e.intent.move.x = e.intent.move.z = 0;
      return;
    }
    if (!p) return;
    const dp = dist(e.pos, p.pos);
    const post = a.post;
    switch (a.mode) {
      case 'hold': {
        // held still by the story or a check (a scene, a test target): no brain, no sight
        e.intent.move.x = e.intent.move.z = 0;
        return;
      }
      case 'idle': {
        e.intent.move.x = e.intent.move.z = 0;
        if (p.alive && dp <= def.sight && (!game.world?.lineOfSight || game.world.lineOfSight(e.pos, p.pos))) wake(e);
        return;
      }
      case 'home': {
        const dh = dist(e.pos, post);
        if (dh < 0.6) {
          a.mode = 'idle';
          e.hp = e.hpMax;
          e.stamina = e.staminaMax;
          e.intent.face = post.facing;
          e.intent.move.x = e.intent.move.z = 0;
          return;
        }
        e.intent.move.x = (post.x - e.pos.x) / dh;
        e.intent.move.z = (post.z - e.pos.z) / dh;
        e.intent.face = facingOf(post.x - e.pos.x, post.z - e.pos.z);
        if (p.alive && dp <= def.sight * 0.6 && dist(post, p.pos) < def.leash) a.mode = 'fight';
        return;
      }
      case 'flee': {
        const bur = burrowOf(e);
        let ax = e.pos.x - p.pos.x;
        let az = e.pos.z - p.pos.z;
        const al = Math.hypot(ax, az) || 1;
        ax /= al;
        az /= al;
        let bx = bur.x - e.pos.x;
        let bz = bur.z - e.pos.z;
        const bl = Math.hypot(bx, bz) || 1;
        bx /= bl;
        bz /= bl;
        const mx = ax * 0.55 + bx * 0.45;
        const mz = az * 0.55 + bz * 0.45;
        const ml = Math.hypot(mx, mz) || 1;
        e.intent.move.x = mx / ml;
        e.intent.move.z = mz / ml;
        e.intent.face = facingOf(mx, mz);
        if (dp > ESCAPE.dist || (bl < 1.2 && dp > ESCAPE.burrow) || !p.alive) {
          escape(e);
          return;
        }
        // cornered: a desperate stab (never when it was spared)
        a.think -= dt;
        if (a.think <= 0) {
          a.think = FAIR.think;
          const seen = per.seen(t, FAIR.reaction);
          if (!a.spared && seen && dist(e.pos, seen) < ESCAPE.cornered && !e.busy && e.stamina >= 10 && baseRng.next() < 0.35) {
            e.intent.face = facingOf(seen.x - e.pos.x, seen.z - e.pos.z);
            game.combat?.attack(e, 'stab', { aim: { x: seen.x, z: seen.z }, miss: FAIR.missBase });
          }
        }
        return;
      }
      default:
        break;
    }
    // fight
    if (!p.alive) {
      // the player fell: it stands over them, then wanders back
      e.intent.move.x = e.intent.move.z = 0;
      return;
    }
    if (dist(post, p.pos) > def.leash && dp > 6) {
      a.mode = 'home';
      return;
    }
    a.think -= dt;
    if (a.think > 0 || e.busy) return;
    a.think = FAIR.think;
    const staggered = !!(e.data.fight?.staggerUntil > t);
    const delay = FAIR.reaction + (staggered ? FAIR.staggered : 0);
    const seen = per.seen(t, delay);
    if (!seen) return;
    fair.thinks++;
    fair.minSeenAge = Math.min(fair.minSeenAge, t - seen.t);
    const L = learners.get(e.id);
    const dec = e.brain.think({ self: e, t, seen, delay, model: L?.model || null });
    if (dec) apply(e, dec, t);
  }

  // ---- events ----
  const offs = [
    bus.on('player:token', onToken),
    bus.on('combat:windup', ({ attacker, at, hitAt }) => {
      if (!attacker || attacker.kind === 'player') return;
      if (fair.windups.length < 400) fair.windups.push({ id: attacker.id, at, hitAt });
      const L = learners.get(attacker.id);
      if (L) L.model.noteWindup(at);
    }),
    bus.on('combat:hit', ({ attacker }) => {
      const L = attacker ? learners.get(attacker.id) : null;
      const plan = L && attacker.busy?.plan;
      if (plan && L.brain.counters[plan]) L.brain.counters[plan].landed++;
    }),
    bus.on('combat:miss', ({ attacker, dodgedBy }) => {
      if (!attacker || attacker.kind !== 'player' || dodgedBy !== 'sidestep') return;
      for (const L of learners.values()) {
        const plan = L.e.busy?.kind === 'roll' ? L.e.busy.plan : null;
        if (plan && L.brain.counters[plan]) L.brain.counters[plan].landed++;
      }
    }),
    bus.on('combat:down', ({ entity }) => {
      if (!entity || entity.kind !== 'foe') return;
      if (entity.data?.fight?.spareable) {
        game.cutin?.({ target: entity, duration: 1.3, distance: 5.5, letterbox: true });
        game.hud.toast(`The ${shortName(entity)} is beaten. Spare it (E), or strike to finish it.`, { tone: 'info', ms: 4200 });
      }
    }),
    bus.on('combat:spare', ({ entity }) => {
      if (!entity || entity.kind !== 'foe') return;
      entity.alive = true;
      entity.hp = Math.max(1, Math.round(entity.hpMax * 0.1));
      entity.animHold = 0;
      entity.anim = 'idle';
      startFlee(entity, true);
    }),
    bus.on('combat:finish', ({ entity }) => {
      if (!entity || !learners.has(entity.id)) return;
      forgetMemory(game.store);
      const f = entity.data.fight;
      f.removeAt = now() + 10;
    }),
    bus.on('combat:retry', () => {
      per.clear();
      for (const e of entities.ofKind('foe')) {
        if (!e.alive) continue;
        e.hp = e.hpMax;
        e.stamina = e.staminaMax;
        e.busy = null;
        e.data.ai.mode = 'home';
        e.data.ai.pendingStep = null;
        e.brain?.reset?.();
      }
    }),
    bus.on('game:ready', () => {
      // BASE's placeholder story stages nothing: stage the clearing here (see the header)
      if (!game.story || !game.story.placeholder) return;
      sys.auto = true;
      const sp = game.world?.spawns || {};
      for (const r of sp.rats || []) spawn('bramble', r);
      spawn('goblin', sp.goblin);
    }),
  ];

  const api = {
    name: 'ai',
    update(dt, t = now()) {
      const p = game.player;
      if (p) per.record(p, t, game.combat);
      if (api.test.bot) {
        try {
          api.test.bot(game, dt, t);
        } catch (err) {
          console.error('[ai] test bot', err);
        }
      }
      for (const e of entities.ofKind('foe')) {
        if (!e.data.ai) continue;
        stepFoe(e, dt, t, p);
      }
      for (const L of learners.values()) if (!L.gone) L.model.tick(t);
      if (sys.returnAt != null && t >= sys.returnAt && p && p.alive) {
        const g = game.world?.spawns?.goblin;
        if (g && dist(p.pos, g) > 11) {
          sys.returnAt = null;
          spawn('goblin', g);
        }
      }
    },
    spawn,
    foes: () => entities.ofKind('foe').filter((e) => e.alive),
    learners: () => [...learners.keys()],
    model: (foeId) => learners.get(foeId)?.model || null,
    brain: (foeId) => learners.get(foeId)?.brain || null,
    snapshot(foeId) {
      const L = learners.get(foeId);
      if (!L) return null;
      const observations = L.model.observations().map((o) => ({ ...o, plan: planFor(o) }));
      const counters = {};
      for (const p of PLANS) {
        const c = L.brain.counters[p];
        const via = p === 'sidestep-second-swing' ? 'stab-recovery' : p; // both answer the mash
        counters[p] = { active: observations.some((o) => o.plan === via), uses: c.uses, landed: c.landed, missed: c.missed };
      }
      const pr = L.model.predict();
      return {
        foeId,
        name: L.e.name,
        alive: !!L.e.alive && !L.gone,
        escaped: L.gone,
        remembers: !!L.e.data.ai.remembers,
        samples: L.model.samples,
        observations,
        prediction: pr ? { ...pr } : null,
        counters,
      };
    },
    memory: () => loadMemory(game.store),
    forget: () => forgetMemory(game.store),
    // hooks for tests and checks (never shown to a player)
    test: {
      bot: null, // fn(game, dt, t): runs at the start of every AI step, before combat reads input
      fair,
      perception: per,
      sys,
    },
    dispose() {
      offs.forEach((f) => f());
      learners.clear();
      per.clear();
    },
  };
  return api;
}
