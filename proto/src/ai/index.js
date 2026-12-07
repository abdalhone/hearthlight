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
import { FOES, kindOf, growthOf } from './foes.js';
import { loadMemory, saveMemory, forgetMemory } from './memory.js';

export { FOES, PLANS, planFor, FAIR };

const ESCAPE = { dist: 17, burrow: 6, cornered: 1.6 }; // burrow: at its forest edge it slips into the trees when you are this far behind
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
  'slip-the-beat': 'light',
  'wait-out-flurry': 'light',
  'outstep-heavy': 'heavy',
  'flank-guard': 'guard',
};

export function install(game) {
  const { bus, entities } = game;
  const baseRng = game.rng || createRng(game.seed || 1);
  const per = createPerception();
  const learners = new Map(); // foeId -> { e, model, brain, lastPred, gone }
  const seenKinds = new Set();
  const sys = { auto: false, returnAt: null, spawns: 0, escapes: 0 };
  // A learning foe gets away at most this many times a run; after that it fights to the end.
  const MAX_ESCAPES = 1;
  const fair = { minSeenAge: Infinity, thinks: 0, attacks: 0, windups: [] };
  const now = () => game.loop.time;
  const dist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

  // What the player's levels have given them, as a foe feels it: their health and their light
  // swing (combat's numbers through game.mods), against a new player's. A learning foe grows by
  // part of it (ai/foes.js GROWS; DESIGN §7.6): set when it spawns and again whenever it stands at
  // full health about to fight (it wakes, it went home and rested, you got up), never mid-fight.
  const playerPower = () => {
    const p = game.player;
    if (!p) return {};
    return { hpMax: p.hpMax || 30, damage: game.mods ? game.mods.value(p.id, 'damage', 3) : 3, level: Math.max(1, Math.floor(game.growth?.level || 1)) };
  };
  function grow(e) {
    const a = e.data.ai;
    const def = FOES[a.kind];
    if (!def?.learns) return;
    const g = growthOf(playerPower());
    if (a.scale && a.scale.key === g.key) return;
    const full = e.hp >= e.hpMax;
    const hpMax = Math.round(def.hp * g.hp);
    e.hpMax = hpMax;
    e.hp = full ? hpMax : Math.min(hpMax, e.hp);
    e.data.fight.might = g.damage;
    a.scale = g;
  }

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
      // two copies of what it learned: `model`, everything it has seen (the Ledger, the snapshot,
      // its memory), and `seen`, the same fed only as its eyes allow: each of your actions (and its
      // own wind-ups, to keep their order) once it is at least its reaction delay old (feed(), at
      // each think). Its brain reads `seen`: it never acts on a press it has not seen yet.
      const model = createOpponentModel();
      const seen = createOpponentModel();
      const mem = loadMemory(game.store);
      if (mem) {
        model.fromJSON(mem.model);
        seen.fromJSON(mem.model);
        e.data.ai.remembers = true;
        e.data.ai.escapes = mem.escapes || 1;
      }
      const brain = createGoblinBrain({ model: seen, rng, kit: def.kit });
      e.brain = brain;
      learners.set(e.id, { e, model, seen, q: [], brain, lastPred: null, gone: false });
      grow(e);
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
    L.q.push({ at: Number.isFinite(tk.at) ? tk.at : now(), tk });
    if (L.q.length > 400) feed(L, L.q[L.q.length - 400].at); // never more than its memory of a fight
    const foeId = L.e.id;
    for (const o of r.learned) bus.emit('ai:learned', { foeId, obs: { ...o, plan: planFor(o, L.model) } });
    if (r.outadapted) bus.emit('ai:outadapted', { foeId, predicted: r.outadapted.predicted, actual: r.outadapted.actual, confidence: r.outadapted.confidence, at: tk.at });
    for (const h of r.habits) bus.emit('ai:habit', { foeId, key: h.key, peakShare: h.peakShare, share: h.share });
    const p = r.prediction;
    if (p && (!L.lastPred || L.lastPred.next !== p.next || Math.abs(L.lastPred.confidence - p.confidence) >= 0.1)) {
      L.lastPred = p;
      bus.emit('ai:predict', { foeId, next: p.next, confidence: p.confidence, given: p.given });
    }
  }

  // What its eyes have brought it by `cut` (now − its reaction delay): your actions and its own
  // wind-ups, in the order they came, into the model its brain reads.
  function feed(L, cut) {
    while (L.q.length && L.q[0].at <= cut + 1e-9) {
      const x = L.q.shift();
      if (x.windup) L.seen.noteWindup(x.at);
      else L.seen.observe(x.tk.token, x.tk);
    }
    L.seen.tick(cut);
  }

  // ---- sight, the THREAT banner ----
  function wake(e) {
    const a = e.data.ai;
    a.mode = 'fight';
    if (e.hp >= e.hpMax) grow(e);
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
      // it bares its teeth: the threat first seen (the cut-in is WORLD's, from foe:seen; one
      // cut-in system, DESIGN §6.4; without a world, a plain one)
      const t = now();
      e.busy = { kind: 'taunt', until: t + 1.3, lockMove: true, lockFace: false, vel: null };
      e.anim = 'attack';
      e.animT = 0;
      e.animHold = t + 0.6;
      if (!game.world?.shot) game.cutin?.({ target: e, duration: 1.5, distance: 6.2, letterbox: true });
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
    // `to`: where the committed move takes it (the Ledger's Foresight ghost stands there): a hop
    // to the side it really chose, a lunge's or a stab's dash toward its real aim (DESIGN §7.4)
    const intent = (actsAt, to) => {
      if (!L || !dec.plan || !(dec.confidence >= INTENT_MIN) || !(actsAt - t >= 0.15 - 1e-9)) return;
      bus.emit('ai:intent', { foeId: e.id, move: dec.action, against: dec.against || AGAINST[dec.plan] || null, confidence: dec.confidence, at: t, actsAt, plan: dec.plan, to });
    };
    const kitOf = FOES[a.kind]?.kit || {};
    switch (dec.action) {
      case 'approach':
      case 'circle':
      case 'back-off': {
        const k = dec.hurry || (dec.action === 'approach' && !dec.bait) ? 1 : dec.action === 'circle' ? 0.7 : dec.bait ? 1 : 0.85;
        const mx = dec.move?.x || 0;
        const mz = dec.move?.z || 0;
        const ml = Math.hypot(mx, mz);
        // round what blocks the way (a rock, the den, the clearing's rim), at the same pace
        const m = ml > 1e-6 ? steer(e, mx, mz) : { x: 0, z: 0 };
        e.intent.move.x = m.x * ml * k;
        e.intent.move.z = m.z * ml * k;
        break;
      }
      case 'stab':
      case 'lunge':
      case 'feint':
      case 'dirt':
      case 'bite': {
        const b = game.combat?.attack(e, dec.action, { aim: dec.aim, target: game.player?.id, miss: dec.miss ?? 0, plan: dec.plan, against: dec.against || AGAINST[dec.plan] || null, confidence: dec.confidence || 0, windup: dec.windup });
        if (b && typeof b === 'object') {
          fair.attacks++;
          let to = { x: e.pos.x, z: e.pos.z };
          const dash = kitOf[dec.action]?.dash;
          if (dash && b.aim) {
            const dx = b.aim.x - e.pos.x;
            const dz = b.aim.z - e.pos.z;
            const l = Math.hypot(dx, dz) || 1;
            const want = Math.min(dash.max, Math.max(0.6, l - (dash.stop ?? 0.7)));
            to = { x: e.pos.x + (dx / l) * want, z: e.pos.z + (dz / l) * want };
          }
          intent(b.hitAt, to);
        }
        break;
      }
      case 'sidestep': {
        const tell = Math.max(0.15, dec.tell ?? FAIR.tell);
        e.busy = { kind: 'tell', until: t + tell, lockMove: true, lockFace: true, vel: dec.drift ? { x: dec.drift.x, z: dec.drift.z } : null };
        e.fx.squash = 0.86;
        a.pendingStep = { at: t + tell, dir: dec.dir, plan: dec.plan };
        const hop = (kitOf.roll?.speed || 0) * (kitOf.roll?.time || 0);
        const sx = e.pos.x + (dec.drift?.x || 0) * tell;
        const sz = e.pos.z + (dec.drift?.z || 0) * tell;
        intent(t + tell, dec.dir ? { x: sx + dec.dir.x * hop, z: sz + dec.dir.z * hop } : { x: sx, z: sz });
        break;
      }
      case 'slip': {
        // the crouch (its tell, >= 0.15 s), then the hop with the stab winding up (combat's 'slip')
        const tell = Math.max(0.15, dec.tell ?? FAIR.tell);
        e.busy = { kind: 'tell', until: t + tell, lockMove: true, lockFace: true, vel: dec.drift ? { x: dec.drift.x, z: dec.drift.z } : null };
        e.fx.squash = 0.86;
        a.pendingSlip = { at: t + tell, dir: dec.dir, plan: dec.plan, against: dec.against, confidence: dec.confidence, windup: dec.windup };
        const hop = (kitOf.slip?.hop?.speed || 0) * Math.min(kitOf.slip?.hop?.time || 0, kitOf.slip?.windup || 0);
        const sx = e.pos.x + (dec.drift?.x || 0) * tell;
        const sz = e.pos.z + (dec.drift?.z || 0) * tell;
        intent(t + tell, dec.dir ? { x: sx + dec.dir.x * hop, z: sz + dec.dir.z * hop } : { x: sx, z: sz });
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
    a.burrow = null; // chosen afresh, away from where the player stands now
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
    if (L) sys.escapes++;
    bus.emit('foe:escaped', { foe: e, remembers: !!L });
    game.hud.toast(`The ${shortName(e)} got away. It will remember you.`, { tone: 'warn', ms: 2600 });
    entities.remove(e);
    if (sys.auto && a.kind === 'goblin') sys.returnAt = now() + RETURN_AFTER;
  }

  // Where a fleeing foe runs: the world's forest edges (`spawns.flee`, just inside the walkable
  // rim), the one that leads most away from the player; it keeps that choice while it runs. A
  // point outside the walkable region would pin it against the rim and it would never escape.
  function burrowOf(e, p) {
    const a = e.data.ai;
    if (a.burrow) return a.burrow;
    const w = game.world;
    const flee = w?.spawns?.flee;
    if (flee?.length) {
      let best = null;
      let bs = -Infinity;
      for (const f of flee) {
        const score = (p ? dist(f, p.pos) : 0) - dist(f, e.pos) * 0.6;
        if (score > bs) {
          bs = score;
          best = f;
        }
      }
      a.burrow = { x: best.x, z: best.z };
      return a.burrow;
    }
    const b = w?.bounds || { minX: -30, maxX: 30, minZ: -14, maxZ: 62 };
    const post = a.post;
    let out = { x: Math.max(b.minX + 1, Math.min(b.maxX - 1, post.x + (post.x >= 0 ? 6 : -6))), z: Math.min(b.maxZ - 1, post.z + 16) };
    if (w?.nearestWalkable) out = w.nearestWalkable(out.x, out.z, (e.radius || 0.35) + 0.2);
    a.burrow = { x: out.x, z: out.z };
    return a.burrow;
  }

  // A way round what blocks: the wanted direction, or the nearest turn of it (up to 100 degrees,
  // the side it turned last first) with room a stride ahead. A foe never runs on the spot against
  // a rock, the den or the clearing's rim.
  const STEER_TURNS = [0.35, 0.7, 1.05, 1.4, 1.75];
  function steer(e, mx, mz) {
    const l = Math.hypot(mx, mz) || 1;
    mx /= l;
    mz /= l;
    const room = roomFor(e);
    const look = 0.9;
    if (!room || room(e.pos.x + mx * look, e.pos.z + mz * look)) return { x: mx, z: mz };
    const a = e.data.ai;
    const first = a.steerSide || 1;
    for (const turn of STEER_TURNS) {
      for (const sgn of [first, -first]) {
        const c = Math.cos(turn * sgn);
        const sn = Math.sin(turn * sgn);
        const x = mx * c - mz * sn;
        const z = mx * sn + mz * c;
        if (room(e.pos.x + x * look, e.pos.z + z * look)) {
          a.steerSide = sgn;
          return { x, z };
        }
      }
    }
    return { x: mx, z: mz };
  }

  // Whether a body of `e`'s size could stand at (x, z): on walkable ground, clear of solids. The
  // brain asks before a hop or a circle, so it never sidesteps into the clearing's rim or a rock.
  function roomFor(e) {
    const w = game.world;
    if (!w?.walkable) return null;
    const r = e.radius || 0.35;
    const cs = w.colliders || { boxes: [], circles: [] };
    return (x, z) => {
      if (!w.walkable(x, z, r)) return false;
      for (const c of cs.circles) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return false;
      for (const b of cs.boxes) if (Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r) return false;
      return true;
    };
  }

  // Another foe (one that does not learn) fighting you close by, or about to (it sees you): the
  // goblin waits its turn.
  const WATCH = { close: 4, near: 10 };
  function othersFighting(e, p) {
    for (const o of entities.ofKind('foe')) {
      const mode = o.data?.ai?.mode;
      if (o === e || !o.alive || o.removed || learners.has(o.id) || (mode !== 'fight' && mode !== 'idle')) continue;
      const d = dist(o.pos, p.pos);
      if (d <= (mode === 'fight' ? WATCH.near : Math.min(WATCH.near, FOES[o.data.ai.kind]?.sight ?? 0))) return true;
    }
    return false;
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
    // a slip's crouch is over: the hop, its stab winding up (aimed where it sees you)
    if (a.pendingSlip && t >= a.pendingSlip.at) {
      if (e.busy?.kind === 'tell') e.busy = null;
      const ps = a.pendingSlip;
      a.pendingSlip = null;
      e.fx.squash = 1;
      const seen = per.seen(t, FAIR.reaction);
      if (e.alive && seen && game.combat) {
        const b = game.combat.attack(e, 'slip', { aim: { x: seen.x, z: seen.z }, target: game.player?.id, dir: ps.dir, miss: 0, plan: ps.plan, against: ps.against, confidence: ps.confidence, windup: ps.windup });
        if (b && typeof b === 'object') fair.attacks++;
      }
    }
    // while a slip winds up it keeps its eyes on you (as seen, 0.22 s late): the dart goes there
    if (e.busy && e.busy.k === 'slip' && t < e.busy.dashAt) {
      const seen = per.seen(t, FAIR.reaction);
      if (seen) e.busy.aim = { x: seen.x, z: seen.z };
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
        if (p.alive && dp <= def.sight && (!game.world?.lineOfSight || game.world.lineOfSight(e.pos, p.pos))) {
          // the curs first, then the goblin: a learner lets the warm-up foes have their go and
          // watches how you fight them (sly); it comes once they are down, or at once when you
          // come close or strike it
          if (def.learns && dp > WATCH.close && e.hp >= e.hpMax && othersFighting(e, p)) {
            e.intent.face = facingOf(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
            return;
          }
          wake(e);
        }
        return;
      }
      case 'home': {
        const dh = dist(e.pos, post);
        if (dh < 0.6) {
          a.mode = 'idle';
          grow(e);
          e.hp = e.hpMax;
          e.stamina = e.staminaMax;
          e.intent.face = post.facing;
          e.intent.move.x = e.intent.move.z = 0;
          return;
        }
        const hm = steer(e, post.x - e.pos.x, post.z - e.pos.z);
        e.intent.move.x = hm.x;
        e.intent.move.z = hm.z;
        e.intent.face = facingOf(hm.x, hm.z);
        if (p.alive && dp <= def.sight * 0.6 && dist(post, p.pos) < def.leash) a.mode = 'fight';
        return;
      }
      case 'flee': {
        const bur = burrowOf(e, p);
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
        // away from you while you are close, else for its forest edge; round what blocks the way
        const wa = dp < 4 ? 0.55 : 0.2;
        const fm = steer(e, ax * wa + bx * (1 - wa), az * wa + bz * (1 - wa));
        e.intent.move.x = fm.x;
        e.intent.move.z = fm.z;
        e.intent.face = facingOf(fm.x, fm.z);
        if (dp > ESCAPE.dist || (bl < 1.4 && dp > ESCAPE.burrow) || !p.alive) {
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
            game.combat?.attack(e, 'stab', { aim: { x: seen.x, z: seen.z }, target: game.player?.id, miss: FAIR.missBase });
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
    if (L) feed(L, t - delay);
    const dec = e.brain.think({ self: e, t, seen, delay, model: L?.seen || null, room: roomFor(e), canFlee: sys.escapes < MAX_ESCAPES });
    if (dec) apply(e, dec, t);
  }

  // ---- events ----
  const offs = [
    bus.on('player:token', onToken),
    bus.on('combat:windup', ({ attacker, at, hitAt }) => {
      if (!attacker || attacker.kind === 'player') return;
      if (fair.windups.length < 400) fair.windups.push({ id: attacker.id, at, hitAt });
      const L = learners.get(attacker.id);
      if (L) {
        L.model.noteWindup(at);
        L.q.push({ at, windup: true });
      }
    }),
    bus.on('combat:hit', ({ attacker }) => {
      const L = attacker ? learners.get(attacker.id) : null;
      const plan = L && attacker.busy?.plan;
      if (plan && L.brain.counters[plan]) L.brain.counters[plan].landed++;
    }),
    // thrown dirt that found your eyes: the counter it was for landed
    bus.on('combat:blind', ({ by }) => {
      const L = by ? learners.get(by.id) : null;
      const plan = L && by.busy?.plan;
      if (plan && L.brain.counters[plan]) L.brain.counters[plan].landed++;
    }),
    bus.on('combat:miss', ({ attacker, dodgedBy, whiff }) => {
      // its own blow whiffed from the miss chance (DESIGN §7.2: `missed` counts these too)
      const W = whiff && attacker ? learners.get(attacker.id) : null;
      const wp = W && attacker.busy?.plan;
      if (wp && W.brain.counters[wp]) W.brain.counters[wp].missed++;
      if (!attacker || attacker.kind !== 'player' || dodgedBy !== 'sidestep') return;
      for (const L of learners.values()) {
        const plan = L.e.busy?.kind === 'roll' ? L.e.busy.plan : null;
        if (plan && L.brain.counters[plan]) L.brain.counters[plan].landed++;
      }
    }),
    bus.on('combat:down', ({ entity }) => {
      if (!entity || entity.kind !== 'foe') return;
      if (entity.data?.fight?.spareable) {
        // the finishing shot is WORLD's (combat:down); without a world, a plain cut-in
        if (!game.world?.shot) game.cutin?.({ target: entity, duration: 1.3, distance: 5.5, letterbox: true });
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
        grow(e);
        e.hp = e.hpMax;
        e.stamina = e.staminaMax;
        e.busy = null;
        e.data.ai.mode = 'home';
        e.data.ai.pendingStep = null;
        e.data.ai.pendingSlip = null;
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
      const observations = L.model.observations().map((o) => ({ ...o, plan: planFor(o, L.model) }));
      const counters = {};
      for (const p of PLANS) {
        const c = L.brain.counters[p];
        // the hop from the next swing answers the mash, with the stab into its recovery
        const active = observations.some((o) => o.plan === p || (p === 'sidestep-second-swing' && o.plan === 'stab-recovery'));
        counters[p] = { active, uses: c.uses, landed: c.landed, missed: c.missed };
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
      // a learner grown again for the player as they stand now (checks and tests)
      grow: (e) => e && learners.has(e.id) && grow(e),
      // the model its brain reads: what it has seen, a reaction delay late (tests)
      seenModel: (foeId) => learners.get(foeId)?.seen || null,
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
