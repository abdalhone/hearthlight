// FIGHT's combat module (proto/DESIGN.md §8). This is BASE's PLACEHOLDER: a light swing that
// plays the attack frames and nicks whatever stands in front, a heavy swing, a short roll and a
// guard that slows you, so the skeleton can be played. FIGHT replaces the body of this file
// (and adds files under proto/src/combat/**) and keeps the API and the events below.
//
//   install(game) -> combat system:
//     update(dt, t)                       reads game.input for the player; runs every action
//     attack(e, kind) -> bool             'light' | 'heavy': start one if it can
//     roll(e, dir) -> bool                dir: { x, z } (unit) or null (the way it faces)
//     guard(e, on)                        hold or drop a guard
//     damage(target, amount, info) -> n   apply damage (info: { source, kind, dir }); the dealt amount
//     canAct(e) -> bool                   not busy, alive, not staggered
//     isGuarding(e), isRolling(e), isInvulnerable(e)
//     engaged() -> entity | null          the foe the player is fighting now (the HUD's foe bar)
//   Events it emits (payloads in DESIGN §3): combat:windup, combat:attack, combat:hit, combat:miss,
//   combat:guard, combat:parry, combat:roll, combat:stagger, combat:stamina, combat:down, combat:spare,
//   combat:blind, player:token, foe:seen.
//   Reads stats ONLY through game.mods (DESIGN §9.3): damage, attackSpeed, rollCost, parryWindow…

import { playAnim } from '../core/entities.js';
import { dirOf } from '../core/math.js';

const LIGHT = {
  windup: 0.12,
  active: 0.08,
  recover: 0.22,
  reach: 1.7,
  arc: 1.1,
  damage: 3,
};
const HEAVY = {
  windup: 0.45,
  active: 0.1,
  recover: 0.4,
  reach: 1.9,
  arc: 1.3,
  damage: 7,
};
const ROLL = { time: 0.38, speed: 8.5, cost: 22, iframes: 0.26 };

export function install(game) {
  const { bus, input, entities, mods } = game;
  const t = () => game.loop.time;

  function canAct(e) {
    return !!e && e.alive && !e.busy;
  }

  function attack(e, kind = 'light') {
    if (!canAct(e)) return false;
    const spec = kind === 'heavy' ? HEAVY : LIGHT;
    const speed = mods.value(e.id, 'attackSpeed', 1);
    const total = (spec.windup + spec.active + spec.recover) / speed;
    e.busy = {
      kind: `attack:${kind}`,
      until: t() + total,
      lockMove: true,
      lockFace: false,
      vel: null,
      hitAt: t() + spec.windup / speed,
      spec,
      done: false,
    };
    playAnim(e, 'attack', { time: t(), duration: total, speed: 1.4 * speed });
    bus.emit('combat:windup', {
      attacker: e,
      kind,
      at: t(),
      hitAt: e.busy.hitAt,
    });
    if (e.kind === 'player') bus.emit('player:token', { token: kind, at: t() });
    return true;
  }

  function roll(e, dir = null) {
    if (!canAct(e)) return false;
    const cost = mods.value(e.id, 'rollCost', ROLL.cost);
    if (e.staminaMax > 0 && e.stamina < cost) return false;
    if (e.staminaMax > 0) e.stamina -= cost;
    const d = dir && (dir.x || dir.z) ? dir : dirOf(e.facing);
    const iframes = mods.value(e.id, 'rollIframes', ROLL.iframes);
    e.busy = {
      kind: 'roll',
      until: t() + ROLL.time,
      lockMove: true,
      lockFace: true,
      vel: { x: d.x * ROLL.speed, z: d.z * ROLL.speed },
      invulnUntil: t() + iframes,
    };
    playAnim(e, 'walk', { time: t(), duration: ROLL.time, speed: 2.2 });
    bus.emit('combat:roll', { entity: e, dir: d, at: t() });
    if (e.kind === 'player') bus.emit('player:token', { token: 'roll', dir: d, at: t() });
    return true;
  }

  const guards = new Set();
  function guard(e, on) {
    if (on) guards.add(e.id);
    else guards.delete(e.id);
  }

  function damage(target, amount, info = {}) {
    if (!target || !target.alive || isInvulnerable(target)) return 0;
    let n = amount * mods.value(target.id, 'damageTaken', 1);
    if (guards.has(target.id)) n *= 0.3;
    n = Math.max(0, Math.round(n * 10) / 10);
    target.hp = Math.max(0, target.hp - n);
    target.fx.flash = 1;
    game.hud.popup(String(Math.round(n)), {
      at: target,
      tone: target.kind === 'player' ? 'dmg' : 'info',
    });
    bus.emit('combat:hit', {
      attacker: info.source || null,
      target,
      amount: n,
      kind: info.kind || 'light',
      guarded: guards.has(target.id),
      at: t(),
    });
    if (target.hp <= 0) {
      target.alive = false;
      target.busy = null;
      playAnim(target, 'down', { time: t(), duration: 1e9 });
      bus.emit('combat:down', {
        entity: target,
        by: info.source || null,
        at: t(),
      });
    } else {
      playAnim(target, 'hurt', { time: t(), duration: 0.25 });
    }
    return n;
  }

  const isRolling = (e) => e?.busy?.kind === 'roll';
  const isInvulnerable = (e) => isRolling(e) && t() < (e.busy.invulnUntil ?? 0);
  const isGuarding = (e) => guards.has(e?.id);

  function resolveSwing(e) {
    const b = e.busy;
    if (!b || b.done || !b.kind.startsWith('attack:') || t() < b.hitAt) return;
    b.done = true;
    const kind = b.kind.slice(7);
    const f = dirOf(e.facing);
    let hitAny = false;
    for (const o of entities.all()) {
      if (o === e || !o.alive || o.team === e.team || o.kind === 'pickup' || o.kind === 'prop') continue;
      const dx = o.pos.x - e.pos.x;
      const dz = o.pos.z - e.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > b.spec.reach + o.radius) continue;
      const cos = d > 0.01 ? (dx * f.x + dz * f.z) / d : 1;
      if (cos < Math.cos(b.spec.arc)) continue;
      const base = kind === 'heavy' ? mods.value(e.id, 'heavyDamage', b.spec.damage) : mods.value(e.id, 'damage', b.spec.damage);
      damage(o, base, { source: e, kind });
      hitAny = true;
    }
    bus.emit('combat:attack', { attacker: e, kind, hit: hitAny, at: t() });
    if (!hitAny) bus.emit('combat:miss', { attacker: e, kind, at: t() });
  }

  return {
    name: 'combat',
    placeholder: true,
    update(dt) {
      const p = game.player;
      if (p && p.alive && input.enabled) {
        if (input.pressed('light')) attack(p, 'light');
        else if (input.pressed('heavy')) attack(p, 'heavy');
        if (input.pressed('roll')) {
          const m = p.intent.move;
          roll(p, Math.hypot(m.x, m.z) > 0.1 ? { x: m.x / Math.hypot(m.x, m.z), z: m.z / Math.hypot(m.x, m.z) } : null);
        }
        guard(p, input.down('guard'));
        if (isGuarding(p)) p.moveScale = 0.45;
      }
      for (const e of entities.all()) {
        if (e.busy) resolveSwing(e);
        if (e.fx.flash > 0) e.fx.flash = Math.max(0, e.fx.flash - dt * 6);
        if (e.staminaMax > 0 && !e.busy) e.stamina = Math.min(e.staminaMax, e.stamina + mods.value(e.id, 'staminaRegen', 30) * dt);
      }
    },
    attack,
    roll,
    guard,
    damage,
    canAct,
    isGuarding,
    isRolling,
    isInvulnerable,
    engaged: () => null,
    dispose() {
      guards.clear();
    },
  };
}
