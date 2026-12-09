// FIGHT's combat module (proto/DESIGN.md §8): every blow in the game resolves here.
//
//   install(game) -> combat system:
//     update(dt, t)                       reads game.input for the player; runs every action
//     attack(e, kind, opts) -> bool       the player: 'light' | 'heavy'; a foe: a move of its kit
//                                         ('stab', 'lunge', 'feint', 'dirt', 'bite'…), opts:
//                                         { aim {x,z}, miss (0..1), plan, against, confidence }
//     roll(e, dir) -> bool                dir: { x, z } (unit) or null; a foe's roll is its sidestep
//     guard(e, on)                        hold or drop a guard
//     damage(target, amount, info) -> n   apply damage (info: { source, kind, dir, crit }); the dealt amount
//     canAct(e) -> bool                   alive, not busy
//     isGuarding(e), isRolling(e), isInvulnerable(e)
//     engaged() -> entity | null          the foe the player is fighting now (the HUD's foe bar)
//     blind(target, by, seconds)          thrown dirt (the goblin's)
//     spare(foe) / retry()                the player lets a beaten foe go / gets up after falling
//     arm(e, role) -> moves               a person who fights gets readable moves (PERSON_KITS)
//     test                                hooks for checks (never shown to a player)
//   Events (payloads in DESIGN §3): combat:windup, combat:attack, combat:hit, combat:miss,
//   combat:guard, combat:parry, combat:roll, combat:stagger, combat:blind, combat:stamina,
//   combat:down, combat:finish, combat:spare, combat:retry, player:token.
//
// The player's kit: a three-swing light combo with timing (a press in the combo window chains;
// a press before it is a mash: a fumbled, longer recovery), a heavy with a slow wind-up that
// breaks a guard, a roll with a short untouchable window that costs stamina, a guard that drinks
// stamina and a parry (a guard press just before the hit). Stats, gear and picked skills reach
// it ONLY through game.mods (DESIGN §9.3–9.4). Randomness only from game.rng (crits, misses).

import { playAnim } from '../core/entities.js';
import { createRng } from '../core/rng.js';
import { dirOf, facingOf, angleDiff, len, damp } from '../core/math.js';
import {
  LIGHT,
  COMBO,
  HEAVY,
  ROLL,
  GUARD,
  HURT,
  STAMINA,
  CRIT,
  COUNTER,
  BLIND,
  SECOND_WIND,
  RIPOSTE,
  ROLL_SLASH,
  BLEED,
  LAST_STAND,
  HEAVY_THIRD,
  QUICK_STEP,
  IRON_GUARD,
  DIRT_WISE,
  SPARE,
  phaseOf,
  rollSide,
} from './kit.js';
import { createFightHud } from './hud.js';
import { PERSON_KITS } from '../ai/foes.js';
import { WEAPONS, weaponKindOf, lightSpec, heavySpec, swingDamage } from './weapons.js';
import { createElements, elementsOf } from './elements.js';
import { createPowers, armSlashes } from './powers.js';

export { phaseOf, rollSide };

const PLAYER_HP = 30;
const PLAYER_STAMINA = 100;
const WAIT = { after: 0.8, again: 1.2, within: 3 };
const STEP = { delta: 1.0, within: 6 };
// The player's sprite never hides the foe it fights: it thins while that foe stands just beyond it,
// in the camera's line (metres along the view, metres to the side, the alpha it eases to).
export const SEE_THROUGH = Object.freeze({ near: 0.15, far: 2.8, side: 0.95, alpha: 0.55, rate: 12 });

// The "You fell" card's words: who stands over you, and a word about learning only for a foe that
// learns (the goblin keeps its model; the curs and the people learn nothing). A person is named as
// a person ("Isolde Varrow", never "The Isolde Varrow"). Pure (tests/proto_fight.test.mjs).
export function fallenLines(fell) {
  const back = 'Get up and try again a little way back.';
  if (!fell?.name) return ['The forest goes quiet.', back];
  if (fell.person) return [`${fell.name} stands over you.`, back];
  if (fell.learns) return [`The ${fell.name} stands over you. It has not forgotten how you fought.`, `${back} What it learned, it keeps.`];
  return [`The ${fell.name} stands over you.`, back];
}

export function install(game) {
  const { bus, input, entities, mods } = game;
  const now = () => game.loop.time;
  const rng = (game.rng || createRng(game.seed || 1)).fork('combat');
  const guards = new Set();
  const state = {
    engaged: null,
    engagedAt: -1e9,
    lastFoughtAt: -1e9,
    fallenAt: null,
    fallenCard: false,
    tok: { ref: null, refFoe: null, lastAct: -1e9, lastWait: -1e9 },
    staminaShown: -1,
  };
  const F = (e) => {
    if (!e.data.fight) e.data.fight = {};
    return e.data.fight;
  };
  const isPlayer = (e) => e && e.kind === 'player';
  // People at peace (team 'village') are never struck. A person who stands against you (the
  // bandit, or anyone turned hostile: team 'outlaw') can be fought, by you and your ally only;
  // foes of the wild leave people alone.
  const struckPerson = (e, o) => o.kind === 'person' && (o.team === 'village' || e.team !== 'player');
  const foesOf = (e, o) => o !== e && !o.removed && o.team !== e.team && o.kind !== 'pickup' && o.kind !== 'prop' && !struckPerson(e, o);

  // ---- the player's numbers follow growth (mods), keeping the current share ----
  function refreshPlayer() {
    const p = game.player;
    if (!p) return;
    const f = F(p);
    const hpMax = Math.max(1, Math.round(mods.value(p.id, 'hpMax', f.baseHp ?? PLAYER_HP)));
    const stMax = Math.max(10, Math.round(mods.value(p.id, 'staminaMax', f.baseStamina ?? PLAYER_STAMINA)));
    if (hpMax !== p.hpMax) {
      const share = p.hpMax > 0 ? p.hp / p.hpMax : 1;
      p.hpMax = hpMax;
      p.hp = p.alive ? Math.max(1, Math.round(hpMax * share * 10) / 10) : 0;
    }
    if (stMax !== p.staminaMax) {
      const share = p.staminaMax > 0 ? p.stamina / p.staminaMax : 1;
      p.staminaMax = stMax;
      p.stamina = stMax * share;
    }
  }
  if (game.player) {
    const f = F(game.player);
    f.baseHp = game.player.hpMax || PLAYER_HP;
    f.baseStamina = game.player.staminaMax || PLAYER_STAMINA;
    if (!game.player.staminaMax) {
      game.player.staminaMax = PLAYER_STAMINA;
      game.player.stamina = PLAYER_STAMINA;
    }
  }
  refreshPlayer();
  const offMods = mods.onChange((owner) => {
    if (owner === '*' || owner === 'player' || owner === game.player?.id) refreshPlayer();
  });

  // ---- small helpers ----
  const flag = (e, name) => (e ? mods.flag(e.id, name) : 0);
  function spend(e, n) {
    if (!(e.staminaMax > 0) || !(n > 0)) return;
    e.stamina = Math.max(0, e.stamina - n);
    F(e).spentAt = now();
  }
  function setBusy(e, b) {
    e.busy = b;
    return b;
  }
  function dist(a, b) {
    return Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
  }
  function toward(a, b) {
    return { x: b.pos.x - a.pos.x, z: b.pos.z - a.pos.z };
  }
  function canAct(e) {
    return !!e && e.alive && !e.removed && !e.busy;
  }
  const isRolling = (e) => e?.busy?.kind === 'roll';
  // untouchable: early in a roll, early in a slip's hop (a foe's move), or just after getting up
  const isInvulnerable = (e) => !!e && ((e.busy && (isRolling(e) || e.busy.hopUntil != null) && now() < (e.busy.invulnUntil ?? 0)) || now() < (e.data?.fight?.invulnUntil ?? -1));
  const isGuarding = (e) => !!e && guards.has(e.id) && e.alive && (!e.busy || e.busy.kind === 'block');

  function guard(e, on) {
    if (!e) return;
    const was = guards.has(e.id);
    if (on) {
      guards.add(e.id);
      if (!was) F(e).guardAt = isPlayer(e) && input.pressedAt ? Math.max(input.pressedAt('guard'), now() - 0.05) : now();
    } else guards.delete(e.id);
  }

  function token(name, extra = {}) {
    const p = game.player;
    const foe = engaged();
    const at = now();
    const payload = {
      token: name,
      at,
      dist: foe ? +dist(p, foe).toFixed(2) : null,
      sinceWindup: foe && F(foe).lastWindupAt != null && at - F(foe).lastWindupAt < 2 ? +(at - F(foe).lastWindupAt).toFixed(3) : null,
      combo: extra.combo ?? null,
      ...extra,
      foeId: foe ? foe.id : null,
    };
    if (name !== 'wait' && name !== 'step-in' && name !== 'step-out') state.tok.lastAct = at;
    if (name === 'step-in' || name === 'step-out') state.tok.lastAct = Math.max(state.tok.lastAct, at - WAIT.after + 0.3);
    bus.emit('player:token', payload);
    return payload;
  }

  // ---- attacks ----
  // the player's moves are the worn weapon's (weapons.js; the sword is round 3's kit exactly)
  const weaponKind = (e) => (isPlayer(e) ? weaponKindOf(mods, e.id) : null);
  function specFor(e, kind, combo = 1) {
    if (isPlayer(e)) {
      if (kind === 'heavy') return heavySpec(weaponKind(e));
      if (kind === 'light') return lightSpec(weaponKind(e), combo);
    }
    if (!F(e).kit) {
      if (kind === 'heavy') return HEAVY;
      if (kind === 'light') return LIGHT[Math.max(0, Math.min(2, combo - 1))];
    }
    return F(e).kit?.[kind] || null;
  }

  function attack(e, kind = 'light', opts = {}) {
    if (!e || !e.alive) return false;
    if (isPlayer(e) && kind === 'light') return pressLight(e, true);
    if (!canAct(e)) return false;
    return startAttack(e, kind, opts);
  }

  function startAttack(e, kind, opts = {}) {
    const t = now();
    const combo = opts.combo || 1;
    const spec = specFor(e, kind, combo);
    if (!spec) return false;
    if (e.staminaMax > 0 && spec.stamina && e.stamina < Math.min(spec.stamina, 4)) return false;
    // the player: the weapon's own pace; a foe: chilled blows wind up slower (Frost, more readable)
    const speed = mods.value(e.id, 'attackSpeed', 1) * (isPlayer(e) ? WEAPONS[weaponKind(e)]?.speed || 1 : elements.slow(e));
    // a foe may time its wind-up (the goblin's lunge into a roll), never under 0.3 s: readable
    const windup = (opts.windup != null && !isPlayer(e) ? Math.max(0.3, opts.windup) : spec.windup || 0) / speed;
    const dash = spec.dash ? spec.dash.time : 0;
    const hitAt = t + windup + dash;
    const activeEnd = hitAt + (spec.active || 0) / speed;
    const until = activeEnd + (spec.recover || 0) / speed;
    if (opts.aim) e.facing = facingOf(opts.aim.x - e.pos.x, opts.aim.z - e.pos.z);
    const f = F(e);
    const b = setBusy(e, {
      kind: `attack:${kind}`,
      k: kind,
      spec,
      start: t,
      dashAt: t + windup,
      hitAt,
      activeEnd,
      until,
      lockMove: true,
      lockFace: !isPlayer(e) && !spec.track,
      vel: null,
      done: false,
      combo,
      mash: !!opts.mash,
      plan: opts.plan || null,
      against: opts.against || null,
      confidence: opts.confidence ?? 0,
      miss: opts.miss ?? 0,
      aim: opts.aim ? { x: opts.aim.x, z: opts.aim.z } : null,
      // whom the blow is for (an entity id), when its maker says: the edge mark asks this, not
      // where it aims (a lunge to where your roll will end aims a roll's length from you)
      target: opts.target ?? null,
      riposte: !!opts.riposte,
      from: { x: e.pos.x, z: e.pos.z },
    });
    // the player's dash (the daggers' Shadow Dash): untouchable for most of it
    if (isPlayer(e) && spec.dash) {
      b.hopUntil = b.hitAt;
      b.invulnUntil = b.dashAt + (spec.dash.iframes ?? 0);
    }
    if (isPlayer(e) && kind === 'heavy') powers.heavyStart(e, b);
    // a slip: the body hops aside while the blow winds up (untouchable for most of the hop)
    if (spec.hop && !isPlayer(e) && opts.dir && (opts.dir.x || opts.dir.z)) {
      const l = Math.hypot(opts.dir.x, opts.dir.z) || 1;
      b.vel = { x: (opts.dir.x / l) * spec.hop.speed, z: (opts.dir.z / l) * spec.hop.speed };
      b.hopVel = b.vel;
      b.hopUntil = t + Math.min(spec.hop.time, windup);
      b.invulnUntil = t + Math.min(spec.hop.iframes, windup);
    }
    if (spec.stamina) spend(e, spec.stamina * (opts.mash ? COMBO.mashStamina : 1));
    f.lastWindupAt = t;
    f.lastAttackAt = t;
    playAnim(e, spec.anim || 'attack', { time: t, duration: until - t, speed: spec.animSpeed ?? (isPlayer(e) ? 1.4 * speed : 1) });
    // the wind-up pose: a held frame and a glint (readable, every attack: DESIGN §7.3)
    if (!isPlayer(e) && windup > 0) f.windupGlint = { from: t, to: t + windup };
    bus.emit('combat:windup', { attacker: e, kind, at: t, hitAt });
    if (isPlayer(e)) {
      if (kind === 'light') {
        f.comboStep = combo;
        f.comboUntil = until + COMBO.after;
      } else {
        f.comboStep = 0;
        f.comboUntil = 0;
      }
      token(kind, kind === 'light' ? { combo, mash: !!opts.mash } : {});
    }
    return b;
  }

  // A left click: chain, mash or start. Returns whether a swing started now.
  function pressLight(p, start = true) {
    const t = now();
    const f = F(p);
    const b = p.busy;
    if (b && b.kind === 'attack:light') {
      const winStart = b.activeEnd + (b.until - b.activeEnd) * COMBO.window;
      if (t >= winStart && !b.fumbled && b.combo < 3) {
        p.busy = null; // the chain cancels the rest of the recovery
        return !!startAttack(p, 'light', { combo: b.combo + 1 });
      }
      if (t >= winStart && b.combo >= 3) {
        f.queued = { kind: 'light', at: t, mash: false, combo: 1 };
        return false;
      }
      // pressed before the window: a mash
      if (!b.fumbled) {
        b.fumbled = true;
        b.until += COMBO.fumble;
        f.comboUntil = 0;
      }
      f.queued = { kind: 'light', at: t, mash: true, combo: 1 };
      return false;
    }
    if (b) {
      f.buffer = { kind: 'light', at: t };
      return false;
    }
    if (!start) return false;
    const combo = f.comboUntil > t && f.comboStep > 0 && f.comboStep < 3 ? f.comboStep + 1 : 1;
    return !!startAttack(p, 'light', { combo });
  }

  // ---- roll ----
  function roll(e, dir = null) {
    if (!canAct(e)) return false;
    const t = now();
    const spec = isPlayer(e) || !F(e).kit?.roll ? ROLL : F(e).kit.roll;
    const qs = flag(e, 'quickStep');
    let cost = mods.value(e.id, 'rollCost', spec.cost);
    if (qs) cost = Math.max(4, cost * Math.max(0.4, 1 - QUICK_STEP.cost * qs));
    if (e.staminaMax > 0 && e.stamina < cost) return false;
    spend(e, cost);
    let d = dir && (dir.x || dir.z) ? dir : null;
    if (!d) {
      const fw = dirOf(e.facing);
      d = { x: -fw.x, z: -fw.z }; // standing still: a back-step
    }
    const l = Math.hypot(d.x, d.z) || 1;
    d = { x: d.x / l, z: d.z / l };
    const time = spec.time * (qs ? Math.max(0.6, 1 - QUICK_STEP.time * qs) : 1);
    const iframes = isPlayer(e) ? mods.value(e.id, 'rollIframes', spec.iframes) : spec.iframes;
    const speed = (spec.speed * spec.time) / time; // the same distance, quicker
    setBusy(e, {
      kind: 'roll',
      start: t,
      until: t + time,
      lockMove: true,
      lockFace: true,
      vel: { x: d.x * speed, z: d.z * speed },
      invulnUntil: t + iframes,
      from: { x: e.pos.x, z: e.pos.z },
      dir: d,
    });
    guards.delete(e.id);
    playAnim(e, 'walk', { time: t, duration: time, speed: 2.4 });
    bus.emit('combat:roll', { entity: e, dir: d, at: t });
    if (isPlayer(e)) {
      const foe = engaged();
      const ref = foe ? toward(e, foe) : dirOf(e.facing);
      const side = rollSide(d, ref);
      token(`roll-${side}`, { dir: d });
      F(e).rolledAt = t;
      F(e).rollPending = { from: { x: e.pos.x, z: e.pos.z }, until: t + time };
    }
    return true;
  }

  function stagger(e, seconds, by = null, push = null) {
    if (!e.alive) return;
    const t = now();
    guards.delete(e.id);
    setBusy(e, { kind: 'stagger', until: t + seconds, lockMove: true, lockFace: true, vel: push });
    playAnim(e, 'hurt', { time: t, duration: seconds });
    F(e).staggerUntil = t + seconds;
    bus.emit('combat:stagger', { entity: e, by, until: t + seconds });
  }

  function blind(target, by, seconds = BLIND.seconds) {
    if (!target || !target.alive) return 0;
    const dw = flag(target, 'dirtWise');
    const s = seconds * (dw ? Math.pow(DIRT_WISE.mult, dw) : 1);
    const until = now() + s;
    F(target).blindUntil = Math.max(F(target).blindUntil || 0, until);
    bus.emit('combat:blind', { entity: target, by, until });
    return s;
  }

  // ---- damage ----
  function damage(target, amount, info = {}) {
    if (!target || !target.alive || target.removed) return 0;
    if (!info.ignoreInvuln && isInvulnerable(target)) return 0;
    const t = now();
    let n = amount * mods.value(target.id, 'damageTaken', 1);
    n = Math.max(0, Math.round(n * 10) / 10);
    if (n <= 0) return 0;
    const before = target.hp;
    target.hp = Math.max(0, Math.round((target.hp - n) * 10) / 10);
    target.fx.flash = 1;
    target.fx.flashColor = isPlayer(target) ? '#ff6b5e' : '#fff2d0';
    const src = info.source || null;
    if (src) {
      state.lastFoughtAt = t;
      if (isPlayer(target) || isPlayer(src)) state.engaged = isPlayer(target) ? src : target;
      if (isPlayer(src) || isPlayer(target)) state.engagedAt = t;
    }
    // the number's colour says what dealt it: an element's own, the third arm's, an echo's
    const elCls = info.element ? ` tw-pop-el tw-pop-${info.element}` : info.kind === 'arm' ? ' tw-pop-arm' : info.kind === 'echo' ? ' tw-pop-echo' : '';
    game.hud.popup(info.label || String(Math.max(1, Math.round(n))), {
      at: target,
      tone: isPlayer(target) ? 'dmg' : info.crit ? 'reward' : 'info',
      ms: info.crit ? 1100 : 900,
      className: `${info.crit || info.kind === 'execute' ? 'tw-pop-big' : ''}${elCls}`.trim(),
    });
    if (isPlayer(target)) game.rig?.shake?.(info.kind === 'lunge' ? 0.35 : 0.22, 0.25);
    bus.emit('combat:hit', {
      attacker: src,
      target,
      amount: n,
      kind: info.kind || 'light',
      guarded: !!info.guarded,
      crit: !!info.crit,
      element: info.element || null,
      at: t,
    });
    // a second wind (once per fight) catches the player before the fall
    if (isPlayer(target)) {
      const sw = flag(target, 'secondWind');
      const f = F(target);
      if (sw && !f.secondWindUsed && target.hp > 0 && target.hp < target.hpMax * SECOND_WIND.below) {
        f.secondWindUsed = true;
        const heal = Math.round(target.hpMax * SECOND_WIND.heal * Math.min(2, sw) * 10) / 10;
        target.hp = Math.min(target.hpMax, target.hp + heal);
        target.stamina = target.staminaMax;
        game.hud.popup('Phoenix Heart', { at: target, tone: 'heal', ms: 1400 });
        powers.phoenix(target);
      }
    }
    if (target.hp <= 0) down(target, src, Math.max(0, n - before));
    return n;
  }

  function down(e, by, excess = 0) {
    const t = now();
    e.alive = false;
    e.busy = null;
    guards.delete(e.id);
    const f = F(e);
    f.downAt = t;
    f.bleed = null;
    playAnim(e, 'down', { time: t, duration: 1e9 });
    bus.emit('combat:down', { entity: e, by: by || null, at: t });
    if (isPlayer(e)) {
      state.fallenAt = t;
      state.fallenCard = false;
    } else if (!f.spareable) {
      f.removeAt = t + 4; // a warm-up foe fades and is gone
    }
    if (state.engaged === e) state.engaged = null;
    // a burning foe bursts; your kill feeds your powers (lifesteal, overkill)
    if (!isPlayer(e)) {
      elements.onDown(e);
      if (isPlayer(by)) powers.onKill(by, e, excess);
    }
  }

  // ---- one strike lands (or not) ----
  function inArc(e, o, reach, arc, from = e.pos, facing = e.facing) {
    const dx = o.pos.x - from.x;
    const dz = o.pos.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d > reach + (o.radius || 0.3)) return false;
    if (d < 0.25) return true;
    const f = dirOf(facing);
    return (dx * f.x + dz * f.z) / d >= Math.cos(arc);
  }

  function baseDamage(e, b) {
    const spec = b.spec;
    let dmg;
    if (isPlayer(e)) {
      if (b.k === 'heavy') dmg = mods.value(e.id, 'heavyDamage', spec.damage) * (spec.mult || 1);
      else {
        dmg = mods.value(e.id, 'damage', spec.damage);
        let mult = spec.mult || 1;
        if (b.combo === 3 && flag(e, 'heavyThird')) mult = HEAVY_THIRD.mult;
        if (b.mash) mult *= COMBO.mashMult;
        dmg *= mult;
      }
      const ls = flag(e, 'lastStand');
      if (ls && e.hp < e.hpMax * LAST_STAND.below) dmg *= LAST_STAND.mult + LAST_STAND.perLevel * (ls - 1);
    } else dmg = (spec.damage || 0) * (F(e).might || 1); // a foe that grows with you (ai/foes.js GROWS)
    if (b.riposte) dmg *= RIPOSTE.mult;
    if (b.passMult != null) dmg *= b.passMult;
    return dmg;
  }

  function knock(o, from, strength) {
    if (!o.alive || !(strength > 0)) return;
    const dx = o.pos.x - from.pos.x;
    const dz = o.pos.z - from.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    const t = now();
    const v = { x: (dx / l) * strength, z: (dz / l) * strength };
    if (o.busy && (o.busy.kind === 'stagger' || o.busy.kind === 'hurt' || o.busy.kind === 'block')) o.busy.vel = v;
    else if (!o.busy || !o.busy.kind.startsWith('attack:') || o.busy.k !== 'lunge')
      setBusy(o, { kind: 'hurt', until: t + HURT.stun, lockMove: true, lockFace: true, vel: v });
  }

  // Returns 'hit' | 'guard' | 'parry' | 'roll' | 'sidestep' | 'whiff' | 'finish' | null.
  function strike(e, o, b) {
    const t = now();
    const spec = b.spec;
    if (!o.alive) {
      // a beaten foe that can be spared: a blow now finishes it
      if (isPlayer(e) && F(o).spareable && !F(o).spared && !F(o).finished) {
        F(o).finished = true;
        o.fx.flash = 1;
        bus.emit('combat:finish', { entity: o, by: e, witnesses: witnesses(e), at: t });
        return 'finish';
      }
      return null;
    }
    if (isInvulnerable(o)) return isPlayer(o) ? 'roll' : 'sidestep';
    if (b.miss > 0 && rng.next() < b.miss) return 'whiff';
    // the executioner: a heavy on a weakened foe ends it
    if (isPlayer(e) && b.k === 'heavy' && !b.passKind && powers.execute(e, o)) return 'hit';
    if (spec.blind) {
      blind(o, e, spec.blind);
      return 'hit';
    }
    const facingOk = Math.abs(angleDiff(facingOf(e.pos.x - o.pos.x, e.pos.z - o.pos.z), o.facing)) <= GUARD.arc;
    let dmg = baseDamage(e, b);
    if (isGuarding(o) && facingOk) {
      const pw = mods.value(o.id, 'parryWindow', GUARD.parryWindow);
      const ga = F(o).guardAt ?? -1e9;
      if (b.k !== 'heavy' && !spec.breaksGuard && t - ga <= pw + 1e-9) {
        // a parry: no damage, the attacker reels
        bus.emit('combat:parry', { entity: o, attacker: e, perfect: true, at: t });
        game.hud.popup('Parry', { at: o, tone: 'reward', ms: 900 });
        stagger(e, GUARD.parryStagger, o);
        F(o).guardAt = -1e9; // one parry per press
        if (isPlayer(o)) powers.onParry(o, e);
        const rp = flag(o, 'riposte');
        if (rp && e.alive && dist(o, e) <= RIPOSTE.reach + (e.radius || 0.3)) {
          const r = { k: 'light', spec: LIGHT[0], combo: 1, riposte: true };
          const n = Math.round(baseDamage(o, r) * (1 + 0.5 * (rp - 1)) * 10) / 10;
          damage(e, n, { source: o, kind: 'riposte', label: `Riposte ${Math.round(n)}` });
        }
        return 'parry';
      }
      if (b.k === 'heavy' || spec.breaksGuard) {
        bus.emit('combat:guard', { entity: o, attacker: e, perfect: false, broken: true, at: t });
        stagger(o, GUARD.breakStagger, e);
        damage(o, dmg * 0.5, { source: e, kind: b.k, guarded: true });
        game.hud.popup('Guard broken', { at: o, tone: 'warn', ms: 900 });
        return 'hit';
      }
      const ig = flag(o, 'ironGuard');
      let cost = dmg * GUARD.costPerDamage * mods.value(o.id, 'guardCost', 1);
      if (ig) cost *= Math.pow(IRON_GUARD.cost, ig);
      if ((o.staminaMax || 0) <= 0 || o.stamina >= cost) {
        spend(o, cost);
        bus.emit('combat:guard', { entity: o, attacker: e, perfect: false, at: t });
        game.hud.popup('Blocked', { at: o, tone: 'info', ms: 700 });
        o.fx.flash = 0.5;
        o.fx.flashColor = '#cfe4ff';
        const light = b.k !== 'lunge' && b.k !== 'heavy';
        if (!(light && flag(o, 'sureFooting'))) setBusy(o, { kind: 'block', until: t + GUARD.blockStun, lockMove: true, lockFace: true, vel: null });
        if (ig && e.alive) knock(e, o, IRON_GUARD.push);
        return 'guard';
      }
      // the stamina ran out: the guard breaks
      spend(o, o.stamina);
      bus.emit('combat:guard', { entity: o, attacker: e, perfect: false, broken: true, at: t });
      stagger(o, GUARD.breakStagger, e);
      damage(o, dmg * 0.5, { source: e, kind: b.k, guarded: true });
      return 'hit';
    }
    // the third arm, grown strong, turns a blow aside (every few seconds)
    if (isPlayer(o) && powers.ward(o, e)) {
      bus.emit('combat:guard', { entity: o, attacker: e, perfect: false, ward: true, at: t });
      game.hud.popup('Warded', { at: o, tone: 'reward', ms: 900, className: 'tw-pop-arm' });
      if (e.alive) knock(e, o, 3);
      return 'guard';
    }
    // a clean hit
    let crit = false;
    if (isPlayer(e) && !b.mash) {
      const cc = mods.value(e.id, 'critChance', CRIT.base);
      if (rng.next() < cc) {
        crit = true;
        dmg *= CRIT.mult;
      }
    }
    const ob = o.busy;
    const counter = !!(ob && ob.kind.startsWith('attack:') && t >= ob.activeEnd);
    if (counter) dmg *= COUNTER.mult;
    const dealt = damage(o, dmg, { source: e, kind: b.passKind || b.k, crit, counter, dir: dirOf(e.facing) });
    // magic on your damage, and the powers a landed blow feeds
    if (isPlayer(e) && dealt > 0 && o.alive) elements.onHit(e, o, { heavy: b.k === 'heavy' });
    if (isPlayer(e) && dealt > 0) powers.onLanded(e, o, dealt, { kind: b.passKind || b.k });
    if (dealt > 0 && o.alive && !elements.frozen(o)) {
      const poise = F(o).poise || 0; // a foe mid-lunge shrugs off light blows
      const lungeing = o.busy && o.busy.k === 'lunge' && t < o.busy.activeEnd;
      const reel = Math.max(spec.staggers || 0, counter ? COUNTER.stagger : 0); // caught recovering: it reels
      if (reel && !lungeing) stagger(o, reel, e, null);
      if (!lungeing && (spec.push || 0) > poise) knock(o, e, spec.push || 1.5);
      if (isPlayer(e) && b.k === 'light') {
        const be = flag(e, 'bleedingEdge');
        if (be) F(o).bleed = { until: t + BLEED.seconds, dps: BLEED.dps * be, by: e, acc: 0, next: t + BLEED.tick };
      }
    }
    return 'hit';
  }

  // strikes that follow a swing (they outlive its busy state: a chained combo cuts the recovery)
  const sched = [];
  const later = (dt, fn) => sched.push({ at: now() + dt, fn });
  function segDist(p, a, c) {
    const vx = c.x - a.x;
    const vz = c.z - a.z;
    const l2 = vx * vx + vz * vz || 1e-6;
    const k = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / l2));
    return Math.hypot(p.x - (a.x + vx * k), p.z - (a.z + vz * k));
  }
  // One more strike of a swing (powers.js and the weapons' multi): every foe in the arc, through
  // strike()'s rules (a dodge, a guard, a parry); `beyond`: only those past the swing's own reach.
  function pass(e, o) {
    const t = now();
    const b = { k: o.k || 'light', spec: o.spec, combo: o.combo || 1, mash: !!o.mash, miss: 0, passMult: o.mult ?? 1, passKind: o.kind || null, start: t, hitAt: t, activeEnd: t };
    let hits = 0;
    for (const x of entities.all()) {
      if (!foesOf(e, x) || !x.alive) continue;
      if (!inArc(e, x, o.reach, o.arc)) continue;
      if (o.beyond && inArc(e, x, o.spec.reach, o.spec.arc)) continue;
      const r = strike(e, x, b);
      if (r === 'hit') hits++;
      if (r === 'parry') break;
    }
    return { hits };
  }

  function resolve(e) {
    const b = e.busy;
    if (!b || !b.kind.startsWith('attack:') || b.done) return;
    const t = now();
    // a slip's hop ends (its blow still winds up)
    if (b.hopVel && b.vel === b.hopVel && t >= b.hopUntil) b.vel = null;
    // a dash (the lunge) carries the body between the wind-up and the hit
    if (b.spec.dash && t >= b.dashAt && t < b.hitAt) {
      if (!b.vel && isPlayer(e)) {
        // the player's dash: straight on the way it faces, its full length
        const f = dirOf(e.facing);
        const sp = b.spec.dash.dist / b.spec.dash.time;
        b.vel = { x: f.x * sp, z: f.z * sp };
      }
      if (!b.vel) {
        const aim = b.aim || { x: e.pos.x + Math.sin(e.facing), z: e.pos.z + Math.cos(e.facing) };
        const dx = aim.x - e.pos.x;
        const dz = aim.z - e.pos.z;
        const l = Math.hypot(dx, dz) || 1;
        e.facing = facingOf(dx, dz);
        const want = Math.min(b.spec.dash.max, Math.max(0.6, l - (b.spec.dash.stop ?? 0.7)));
        const sp = want / b.spec.dash.time;
        b.vel = { x: (dx / l) * sp, z: (dz / l) * sp };
      }
      return;
    }
    if (t < b.hitAt) return;
    b.done = true;
    b.vel = null;
    b.lockFace = true;
    if (b.spec.feint) {
      bus.emit('combat:attack', { attacker: e, kind: b.k, hit: false, feint: true, at: t });
      return;
    }
    const reach = b.spec.reach;
    const arc = b.spec.arc;
    let hit = false;
    let dodgedBy = null;
    let whiff = false;
    const struck = new Set();
    const one = (o) => {
      struck.add(o.id);
      const r = strike(e, o, b);
      if (r === 'hit' || r === 'guard' || r === 'parry' || r === 'finish') hit = true;
      else if (r === 'roll' || r === 'sidestep') dodgedBy = r;
      else if (r === 'whiff') whiff = true;
      return r;
    };
    for (const o of entities.all()) {
      if (!foesOf(e, o)) continue;
      if (!o.alive && !(isPlayer(e) && F(o).spareable)) continue;
      if (!inArc(e, o, reach, arc)) continue;
      if (one(o) === 'parry') break;
    }
    // a dash that cuts every foe it passed (the daggers' Shadow Dash)
    if (b.spec.pathCut && b.from) {
      for (const o of entities.all()) {
        if (struck.has(o.id) || !foesOf(e, o) || !o.alive) continue;
        if (segDist(o.pos, b.from, e.pos) > b.spec.pathCut + (o.radius || 0.3)) continue;
        one(o);
      }
      bus.emit('power:dashcut', { entity: e, from: { ...b.from }, to: { x: e.pos.x, z: e.pos.z }, at: t });
    }
    if (isPlayer(e)) {
      // the swing's further strikes (the daggers' second blade, the whirlwind's second turn, the
      // crescent's flying edge), each through the same rules
      for (const m of b.spec.multi || []) {
        later(m.dt, () => {
          if (!e.alive) return;
          if (m.wave) bus.emit('power:wave', { entity: e, from: { x: e.pos.x, z: e.pos.z }, facing: e.facing, reach: m.reach, arc: m.arc, at: now() });
          pass(e, { spec: b.spec, k: b.k, combo: b.combo, mult: m.mult ?? 1, reach: m.reach ?? reach, arc: m.arc ?? arc, beyond: !!m.beyond, kind: m.wave ? 'wave' : b.k, mash: b.mash });
        });
      }
      if (b.spec.special) bus.emit('weapon:special', { entity: e, weapon: weaponKind(e), special: b.spec.special, at: t });
      if (b.k === 'heavy') powers.onHeavy(e, b);
      powers.onSwing(e, b);
    }
    if (hit && b.spec.hitRecover != null) b.until = Math.min(b.until, b.activeEnd + b.spec.hitRecover); // it landed: it springs back
    if (!hit && b.spec.missRecover) {
      b.until += b.spec.missRecover; // overreached: a stumble
      b.stumble = true;
      if (e.animHold < b.until) e.animHold = b.until;
    }
    bus.emit('combat:attack', { attacker: e, kind: b.k, hit, at: t, plan: b.plan || null });
    if (!hit) bus.emit('combat:miss', { attacker: e, kind: b.k, at: t, ...(dodgedBy ? { dodgedBy } : {}), ...(whiff ? { whiff: true } : {}) });
  }

  // A roll that ends leaves a slash (the rollSlash skill).
  function rollEnded(p, rp) {
    const lv = flag(p, 'rollSlash');
    if (!lv) return;
    const a = rp.from;
    const bx = p.pos.x;
    const bz = p.pos.z;
    const vx = bx - a.x;
    const vz = bz - a.z;
    const l2 = vx * vx + vz * vz || 1e-6;
    let any = false;
    for (const o of entities.all()) {
      if (!foesOf(p, o) || !o.alive) continue;
      const k = Math.max(0, Math.min(1, ((o.pos.x - a.x) * vx + (o.pos.z - a.z) * vz) / l2));
      const d = Math.hypot(o.pos.x - (a.x + vx * k), o.pos.z - (a.z + vz * k));
      if (d > ROLL_SLASH.width + (o.radius || 0.3)) continue;
      const n = Math.round(mods.value(p.id, 'damage', LIGHT[0].damage) * (ROLL_SLASH.mult + ROLL_SLASH.perLevel * (lv - 1)) * 10) / 10;
      const dealt = damage(o, n, { source: p, kind: 'slash', label: `Slash ${Math.round(n)}` });
      if (dealt > 0 && o.alive) elements.onHit(p, o, {});
      any = true;
    }
    bus.emit('power:rollcut', { entity: p, from: { x: a.x, z: a.z }, to: { x: bx, z: bz }, hit: any, at: now() });
    if (any) bus.emit('combat:attack', { attacker: p, kind: 'slash', hit: true, at: now() });
  }

  function witnesses(by) {
    const out = [];
    const at = by?.pos || game.player?.pos;
    if (!at) return out;
    for (const o of entities.near(at, SPARE.witnesses)) {
      if (o.kind !== 'person' && o.kind !== 'ally') continue;
      if (!o.alive) continue;
      if (game.world?.lineOfSight && !game.world.lineOfSight(o.pos, at)) continue;
      out.push(o);
    }
    return out;
  }

  function spare(foe) {
    const f = F(foe);
    if (foe.alive || !f.spareable || f.spared || f.finished) return false;
    f.spared = true;
    bus.emit('combat:spare', { entity: foe, by: game.player, witnesses: witnesses(game.player), at: now() });
    game.hud.toast(`You let the ${foe.name || 'foe'} go.`, { tone: 'info', ms: 2200 });
    return true;
  }

  // ---- the foe the player fights now ----
  function engaged() {
    const p = game.player;
    if (!p) return null;
    const e = state.engaged;
    if (e && e.alive && !e.removed && dist(p, e) < 9 && now() - state.engagedAt < 6) return e;
    // otherwise the nearest awake foe close by
    let bestE = null;
    let bd = 7.5;
    for (const o of entities.ofKind('foe')) {
      if (!o.alive || o.removed || o.data?.ai?.mode === 'idle' || o.data?.ai?.mode === 'flee' || o.data?.ai?.mode === 'home') continue;
      const d = dist(p, o);
      if (d < bd) {
        bd = d;
        bestE = o;
      }
    }
    if (bestE) {
      state.engaged = bestE;
      state.engagedAt = now();
    }
    return bestE;
  }

  // ---- the player's step: input -> actions, and the movement tokens ----
  function playerStep(p, t) {
    const f = F(p);
    if (!p.alive) return;
    if (input.enabled !== false) {
      if (input.pressed('light')) pressLight(p);
      else if (input.pressed('heavy')) {
        if (canAct(p)) startAttack(p, 'heavy');
        else f.buffer = { kind: 'heavy', at: t };
      }
      if (input.pressed('roll')) {
        const m = p.intent.move;
        const ml = Math.hypot(m.x, m.z);
        if (!roll(p, ml > 0.1 ? { x: m.x / ml, z: m.z / ml } : null)) f.buffer = { kind: 'roll', at: t, dir: ml > 0.1 ? { x: m.x / ml, z: m.z / ml } : null };
      }
      const want = input.down('guard');
      if (want && !guards.has(p.id) && (!p.busy || p.busy.kind === 'block')) {
        guard(p, true);
        token('guard');
      } else if (!want && guards.has(p.id)) guard(p, false);
    }
    // queued and buffered presses start when the body is free
    if (!p.busy) {
      if (f.queued && t - f.queued.at < 1) {
        const q = f.queued;
        f.queued = null;
        startAttack(p, q.kind, { combo: q.combo || 1, mash: q.mash });
      } else if (f.buffer && t - f.buffer.at <= COMBO.buffer) {
        const q = f.buffer;
        f.buffer = null;
        if (q.kind === 'light') pressLight(p);
        else if (q.kind === 'heavy') startAttack(p, 'heavy');
        else if (q.kind === 'roll') roll(p, q.dir);
      }
    }
    if (f.buffer && t - f.buffer.at > COMBO.buffer) f.buffer = null;
    if (isGuarding(p)) p.moveScale = GUARD.moveScale;
    // a roll that just ended
    if (f.rollPending && t >= f.rollPending.until && (!p.busy || p.busy.kind !== 'roll')) {
      f.rollEndAt = t;
      rollEnded(p, f.rollPending);
      f.rollPending = null;
      state.tok.ref = null;
    }
    // movement tokens: stepping in or out on foot, waiting close in
    const foe = engaged();
    const tk = state.tok;
    if (!foe) {
      tk.ref = null;
      return;
    }
    const d = dist(p, foe);
    if (tk.refFoe !== foe || tk.ref == null || isRolling(p)) {
      tk.refFoe = foe;
      tk.ref = d;
    } else if (d < STEP.within && !p.busy) {
      if (tk.ref - d >= STEP.delta) {
        tk.ref = d;
        token('step-in');
      } else if (d - tk.ref >= STEP.delta) {
        tk.ref = d;
        token('step-out');
      }
    }
    if (d <= WAIT.within && !p.busy && t - tk.lastAct >= WAIT.after && t - tk.lastWait >= WAIT.again) {
      tk.lastWait = t;
      token('wait');
    }
  }

  // ---- the fall, and getting up ----
  function openFallen() {
    state.fallenCard = true;
    const p = game.player;
    game.hud.card({
      id: 'fallen',
      kicker: 'The forest wins this one',
      title: 'You fell',
      lines: fallenLines(p?.data?.fight?.fellTo),
      className: 'tw-fight-fallen',
      buttons: [
        { label: 'Get up', primary: true },
        { label: 'Play again', onClick: () => (setTimeout(() => game.restart?.(), 0), undefined) },
      ],
      onClose: (why) => {
        if (why !== 'reset') retry();
      },
    });
  }
  function retry() {
    const p = game.player;
    if (!p || p.alive) return;
    const t = now();
    const foe = state.engaged;
    // a few steps back from whoever stood over you, toward the village (south, -z)
    if (foe) {
      let dx = p.pos.x - foe.pos.x;
      let dz = p.pos.z - foe.pos.z - 1.5;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      p.pos.x = foe.pos.x + dx * 7;
      p.pos.z = foe.pos.z + dz * 7;
    } else p.pos.z -= 5;
    if (game.world?.collide) game.world.collide(p);
    p.prev.x = p.pos.x;
    p.prev.z = p.pos.z;
    p.alive = true;
    p.hp = p.hpMax;
    p.stamina = p.staminaMax;
    p.busy = null;
    p.anim = 'idle';
    p.animHold = 0;
    F(p).blindUntil = 0;
    F(p).secondWindUsed = false;
    F(p).invulnUntil = t + 1.5;
    state.fallenAt = null;
    state.fallenCard = false;
    state.engaged = null;
    game.rig?.snap?.();
    bus.emit('combat:retry', { entity: p, at: t });
  }

  // ---- how an action looks on the billboard (fx: DESIGN §5) ----
  // FIGHT writes lean, spin, squash and lift only while it owns the body, and puts them back after.
  function pose(e, t) {
    const b = e.busy;
    const f = e.data.fight;
    if (!b && e.alive && isGuarding(e)) {
      // a held guard: braced, a little lower, leaning back behind the blade
      F(e).posed = true;
      e.fx.spin = 0;
      e.fx.lift = 0;
      e.fx.lean = -0.14;
      e.fx.squash = 0.93;
      return;
    }
    if (!b || !e.alive) {
      if (f && f.posed) {
        f.posed = false;
        e.fx.lean = 0;
        e.fx.spin = 0;
        e.fx.squash = 1;
        e.fx.lift = 0;
      }
      return;
    }
    const fx = e.fx;
    F(e).posed = true;
    if (b.kind === 'roll') {
      const k = Math.min(1, (t - b.start) / Math.max(0.05, b.until - b.start));
      // a roll: the sprite tumbles once toward the way it goes on screen, low to the ground
      const yaw = game.rig?.yaw ?? 0;
      const sx = b.dir.x * -Math.cos(yaw) + b.dir.z * Math.sin(yaw); // screen right of the camera
      const sign = sx >= 0 ? -1 : 1;
      if (isPlayer(e)) {
        fx.spin = sign * k * Math.PI * 2;
        fx.squash = 0.82;
        fx.lift = 0;
      } else {
        // a goblin's sidestep is a hop, not a tumble
        fx.spin = 0;
        fx.squash = 0.9;
        fx.lift = Math.sin(k * Math.PI) * 0.28;
      }
      fx.lean = 0;
    } else if (b.kind.startsWith('attack:')) {
      fx.spin = 0;
      fx.lift = 0;
      if (t < b.hitAt) {
        // the wind-up: drawn back, a little lower (readable); a slip hops aside meanwhile
        fx.lean = b.spec.dash && t >= b.dashAt ? 0.45 : -0.22;
        fx.squash = b.spec.dash && t >= b.dashAt ? 0.92 : 0.94;
        if (b.hopUntil != null && t < b.hopUntil) fx.lift = Math.sin(Math.min(1, (t - b.start) / Math.max(0.05, b.hopUntil - b.start)) * Math.PI) * 0.28;
      } else if (t < b.activeEnd + 0.06) {
        fx.lean = 0.3;
        fx.squash = 1.04;
      } else {
        fx.lean = 0.08;
        fx.squash = 1;
      }
    } else if (b.kind === 'hurt' || b.kind === 'stagger') {
      fx.spin = 0;
      fx.lift = 0;
      fx.lean = b.kind === 'stagger' ? -0.32 + Math.sin(t * 30) * 0.05 : -0.2;
      fx.squash = 0.96;
    } else if (b.kind === 'block') {
      fx.lean = -0.1;
      fx.squash = 0.95;
    }
  }

  // ---- the player thins while the foe it fights stands just behind it on screen ----
  function seeThrough(p, dt) {
    const foe = engaged();
    let want = 1;
    if (foe && foe.alive && p.alive && !foe.removed) {
      const yaw = game.rig?.yaw ?? 0;
      const dx = foe.pos.x - p.pos.x;
      const dz = foe.pos.z - p.pos.z;
      const along = dx * Math.sin(yaw) + dz * Math.cos(yaw); // away from the camera
      const side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      if (along > SEE_THROUGH.near && along < SEE_THROUGH.far && Math.abs(side) < SEE_THROUGH.side) want = SEE_THROUGH.alpha;
    }
    const f = F(p);
    if (want === 1 && !f.seeThrough) return; // never touches an alpha FIGHT did not set
    const a = p.fx.alpha ?? 1;
    const k = 1 - Math.exp(-SEE_THROUGH.rate * dt);
    p.fx.alpha = a + (want - a) * k;
    f.seeThrough = true;
    if (want === 1 && p.fx.alpha > 0.99) {
      p.fx.alpha = 1;
      f.seeThrough = false;
    }
  }

  // ---- the fight HUD (slots fight and foe; DOM only in the browser) ----
  const hudView = createFightHud(game, { engaged, isGuarding, comboState: () => comboState() });
  function comboState() {
    const p = game.player;
    if (!p) return null;
    const f = F(p);
    const t = now();
    const b = p.busy;
    let open = false;
    if (b && b.kind === 'attack:light' && !b.fumbled && b.combo < 3) open = t >= b.activeEnd + (b.until - b.activeEnd) * COMBO.window;
    else if (!b && f.comboUntil > t && f.comboStep > 0 && f.comboStep < 3) open = true;
    return { step: b && b.kind === 'attack:light' ? b.combo : f.comboUntil > t ? f.comboStep : 0, open, fumbled: !!(b && b.fumbled) };
  }

  // ---- magic on your damage, and the powers (round 4) ----
  const ctxFor = {
    now,
    entities,
    bus,
    hud: game.hud,
    mods,
    game,
    foesOf,
    damage: (o, n, info) => damage(o, n, info),
    stagger: (o, s, by) => stagger(o, s, by),
    isLearner: (o) => !!game.ai?.learners?.()?.includes?.(o.id),
    player: () => game.player,
  };
  const elements = createElements(ctxFor);
  const powers = createPowers({ ...ctxFor, elements, pass: (e, o) => pass(e, o) });

  const api = {
    name: 'combat',
    update(dt, t = now()) {
      const p = game.player;
      if (p) playerStep(p, t);
      for (let i = 0; i < sched.length; i++) {
        if (t < sched[i].at) continue;
        const q = sched.splice(i--, 1)[0];
        q.fn();
      }
      elements.update(dt, t);
      powers.update(dt, t);
      for (const e of entities.all()) {
        const f = e.data.fight || null;
        if (e.busy) {
          resolve(e);
          // knock-backs and slides slow down
          const b = e.busy;
          if (b && b.vel && (b.kind === 'hurt' || b.kind === 'stagger' || b.kind === 'block')) {
            const k = 1 - damp(HURT.pushDecay, dt);
            b.vel.x *= k;
            b.vel.z *= k;
          }
          if (b && b.kind.startsWith('attack:') && isPlayer(e) && t >= b.hitAt) b.lockFace = true;
        }
        if (e.fx.flash > 0) e.fx.flash = Math.max(0, e.fx.flash - dt * 5);
        // a chilled foe's feet slow too (Frost)
        if (f?.el && !isPlayer(e)) e.moveScale = Math.min(e.moveScale ?? 1, elements.slow(e));
        pose(e, t);
        // the wind-up tint: a readable red glint while a foe winds up
        if (f && f.windupGlint) {
          if (t < f.windupGlint.to && e.busy && e.busy.kind.startsWith('attack:')) e.fx.tint = '#ffb0a0';
          else {
            f.windupGlint = null;
            e.fx.tint = null;
          }
        }
        // stamina comes back when you are not spending it
        if (e.staminaMax > 0 && e.alive && (!e.busy || e.busy.kind === 'block') && t - (f?.spentAt ?? -1e9) >= STAMINA.delay) {
          const r = mods.value(e.id, 'staminaRegen', f?.regen ?? STAMINA.regen) * (isGuarding(e) ? GUARD.regenShare : 1);
          e.stamina = Math.min(e.staminaMax, e.stamina + r * dt);
        }
        // bleeding
        if (f && f.bleed && e.alive) {
          if (t >= f.bleed.until) f.bleed = null;
          else {
            f.bleed.acc += f.bleed.dps * dt;
            if (t >= f.bleed.next) {
              f.bleed.next = t + BLEED.tick;
              const n = Math.round(f.bleed.acc * 10) / 10;
              f.bleed.acc = 0;
              if (n > 0) damage(e, n, { source: f.bleed.by, kind: 'bleed', ignoreInvuln: true });
            }
          }
        }
        // the beaten fade away (warm-up foes)
        if (f && f.removeAt && t >= f.removeAt) {
          e.fx.alpha = Math.max(0, (e.fx.alpha ?? 1) - dt * 2);
          if (e.fx.alpha <= 0) entities.remove(e);
        }
      }
      if (p) seeThrough(p, dt);
      // a beaten foe that can be spared offers it on E (story objects' priority: DESIGN §2.6)
      if (p && p.alive) {
        for (const o of entities.ofKind('foe')) {
          const f = o.data.fight;
          if (o.alive || !f || !f.spareable || f.spared || f.finished || t - (f.downAt ?? 0) > SPARE.window) continue;
          game.interact.offer({ id: `spare:${o.id}`, at: o.pos, label: `Spare the ${(o.name || 'foe').replace(/^The /, '')}`, range: SPARE.range, priority: 3, use: () => spare(o) });
        }
      }
      // once per fight: the second wind comes back after a quiet spell
      if (p && t - state.lastFoughtAt > SECOND_WIND.quiet && !engaged()) F(p).secondWindUsed = false;
      // the fall: a card after a breath
      if (p && !p.alive && state.fallenAt != null && !state.fallenCard && t - state.fallenAt >= 1.3) openFallen();
      // stamina worth drawing
      if (p && p.staminaMax > 0) {
        const s = Math.round((p.stamina / p.staminaMax) * 20);
        if (s !== state.staminaShown) {
          state.staminaShown = s;
          bus.emit('combat:stamina', { entity: p, stamina: p.stamina, staminaMax: p.staminaMax });
        }
      }
    },
    render(alpha, realDt) {
      hudView.render(realDt);
    },
    attack,
    roll,
    guard,
    damage,
    canAct,
    isGuarding,
    isRolling,
    isInvulnerable,
    engaged,
    blind,
    stagger,
    spare,
    retry,
    phaseOf: (e) => phaseOf(e?.busy, now()),
    // A person who fights gets a kit of readable moves (ai/foes.js PERSON_KITS): returns its
    // weighted move names, for attack(e, name). Idempotent.
    arm(e, role) {
      const kit = PERSON_KITS[role];
      if (!e || !kit) return null;
      F(e).kit = kit;
      return kit.moves;
    },
    blindedUntil: (e) => e?.data?.fight?.blindUntil || 0,
    comboState,
    // round 4: the worn weapon, the elements on a foe, the powers (the HUD, the 3D body, checks)
    weapon: () => WEAPONS[weaponKind(game.player)] || WEAPONS.sword,
    weaponKind: () => weaponKind(game.player),
    elementsHeld: () => (game.player ? elementsOf(mods, game.player.id) : []),
    status: (e) => elements.status(e),
    frozen: (e) => elements.frozen(e),
    elements: null,
    powers: null,
    // What the player's offence is worth as a foe feels it, in "light swings of a new player's
    // sword" (3): the weapon's swing, the third arm's slashes, an element's share (ai/foes.js GROWS)
    offense() {
      const p = game.player;
      if (!p) return 3;
      const kind = weaponKind(p);
      const sw = swingDamage(kind, { light: mods.value(p.id, 'damage', 3), heavy: mods.value(p.id, 'heavyDamage', 7) });
      const sword = swingDamage('sword', { light: 3, heavy: 7 });
      let v = 3 * (sw.dps / sword.dps);
      const arm = flag(p, 'thirdArm');
      if (arm) v *= 1 + 0.5 * armSlashes(arm, false);
      const els = elementsOf(mods, p.id);
      if (els.length) v *= 1 + 0.18 * els.reduce((a, x) => a + Math.min(3, x.level), 0);
      if (flag(p, 'echo')) v *= 1.15 + 0.08 * flag(p, 'echo');
      if (flag(p, 'orbit')) v *= 1.1 + 0.05 * flag(p, 'orbit');
      return Math.round(v * 100) / 100;
    },
    // hooks for tests and checks; a player never sees them
    test: {
      state,
      openFallen,
      witnesses,
      pass: (e, o) => pass(e, o),
      sched,
    },
    dispose() {
      guards.clear();
      offMods();
      hudView.dispose();
    },
  };
  // remember who downed the player (the fallen card names it)
  const offs = [
    bus.on('combat:down', ({ entity, by }) => {
      if (isPlayer(entity) && by) F(entity).fellTo = { name: (by.name || 'foe').replace(/^The /, ''), person: by.kind === 'person', learns: !!game.ai?.learners?.()?.includes?.(by.id) };
    }),
  ];
  api.elements = elements;
  api.powers = powers;
  const disposeBase = api.dispose;
  api.dispose = () => {
    offs.forEach((f) => f());
    disposeBase();
  };
  return api;
}
