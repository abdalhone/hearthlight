// The Iron Shepherd (round 16, DESIGN §41.2; canon LORE §13): forgesung Lanternwright iron
// that keeps a broken waystone at the Broken Fold, east across the far fields. It is no
// road-warden (road-wardens were people). Slow and heavily armored,
// it sweeps a broad iron arc, slams the earth to send shockwaves along marked lines,
// and in Phase 2 raises an iron ward that turns light cuts aside until cracked by
// heavy blows or magic, while calling stone eruptions around its foes.

import { addMarker, hitShape, angleTo, dist, steerTo, faceTarget, stop, dashStep, shake, particles, sound, flashLight } from './kit.js';
import { spawnHazard } from './hazards.js';

const quick = (b) => (b.phase >= 2 ? 0.85 : 1);

export const shepherdBrain = {
  init(b) {
    b.mem.ward = false;
    b.mem.wardT = 0;
  },

  start(b) {
    sound(b, 'boss_clang', { volume: 1, pitch: 0.55 });
    b.cool('slam', 3.5);
    b.cool('rush', 5.5);
    b.cool('spikes', 7.0);
  },

  update(b, dt) {
    b.speedMul = b.phase >= 2 ? 1.15 : 1.0;
    if (b.mem.ward) {
      b.mem.wardT -= dt;
      if (b.mem.wardT <= 0) b.mem.ward = false;
    }
    const t = b.target;
    if (!t) {
      steerTo(b, b.arena.x, b.arena.y, 0.6);
      return;
    }
    const d = dist(b, t);
    faceTarget(b, t);
    // Round 16 (A8): after every blow it plants its feet for a breath before the next (the
    // opening a blade needs: it used to chain sweep, slam and rush with no gap at all).
    if (b.t < (b.mem.breathUntil || 0)) {
      stop(b);
      return;
    }
    if (b.phase >= 2 && b.ready('spikes') && d < 180) return void b.startMove('spikes');
    if (b.ready('slam') && d < 56) return void b.startMove('slam');
    if (b.ready('rush') && d > 68 && d < 175) return void b.startMove('rush');
    if (d < 42 && b.ready('sweep')) return void b.startMove('sweep');
    if (d > 34) steerTo(b, t.x, t.y, 0.9);
    else stop(b);
  },

  hitMul(b, src, amount, opts) {
    if (b.mem.ward && !opts?.heavy && opts?.kind !== 'magic') {
      sound(b, 'boss_clang', { pitch: 1.25, volume: 0.5 });
      particles(b, 'spark', b.x, b.y - 16, { count: 4, color: '#d8e4f0', speed: 45, life: 0.3 });
      return amount * 0.35;
    }
    return amount;
  },

  onPhase(b, phase) {
    if (phase === 2) {
      b.mem.ward = true;
      b.mem.wardT = 10;
      sound(b, 'boss_shield', { pitch: 0.7, volume: 1 });
      flashLight(b, b.x, b.y - 16, 100, '#c8d6e8', 0.9, 0.5);
      b.cool('spikes', 1.2);
    }
  },

  moves: {
    sweep: {
      windup: (b) => 0.72 * quick(b),
      active: 0.16,
      recover: 0.6,
      // Round 16 (A8): a breath between sweeps (was 1.2 s: a blade in reach stood in the next
      // cone for good, and only a weave could touch it).
      cooldown: 2.6,
      anim: { windup: 'telegraph', active: 'attack', recover: 'attack' },
      begin(b, m) {
        m.angle = b.target ? angleTo(b, b.target) : 0;
        m.mk = addMarker(b, { kind: 'cone', x: b.x, y: b.y, angle: m.angle, range: 48, arc: 2.3, dur: m.dur, color: '#b8c8dc', edge: '#ffffff' });
      },
      windupTick(b, m, dt, k) {
        if (k < 0.5 && b.target) {
          m.angle = angleTo(b, b.target);
          faceTarget(b, b.target);
        }
        m.mk.angle = m.angle;
        m.mk.x = b.x;
        m.mk.y = b.y;
      },
      strike(b, m) {
        sound(b, 'boss_swing', { pitch: 0.75 });
        hitShape(b, m.mk, { mul: 1.25, knockback: 200, heavy: true, hitSet: m.hitSet });
      },
      end(b) {
        b.mem.breathUntil = b.t + 0.7;
      },
    },

    slam: {
      windup: (b) => 1.05 * quick(b),
      active: 0.25,
      recover: 0.9,
      cooldown: (b) => (b.phase >= 2 ? 4.5 : 6.0),
      anim: { windup: 'raise', active: 'slam', recover: 'slam' },
      begin(b, m) {
        m.mk = addMarker(b, { kind: 'circle', x: b.x, y: b.y, r: 54, dur: m.dur, follow: b, color: '#b8c8dc', edge: '#ffffff' });
      },
      strike(b, m) {
        hitShape(b, { kind: 'circle', x: b.x, y: b.y, r: 54 }, { mul: 1.45, knockback: 250, launch: 100, heavy: true, hitSet: m.hitSet });
        shake(b, 4.5, 0.35);
        sound(b, 'boss_slam', { pitch: 0.85 });
        particles(b, 'stone_chip', b.x, b.y, { count: 18, color: '#b8c8dc' });
        spawnHazard(b.game, { kind: 'ring', owner: b, x: b.x, y: b.y, r0: 28, r1: 118, life: 0.9, mul: 0.55, knockback: 160, palette: 'iron' });
      },
      end(b) {
        b.mem.breathUntil = b.t + 1.0;
      },
    },

    rush: {
      windup: (b) => 0.85 * quick(b),
      active: 0.55,
      recover: 0.75,
      cooldown: 6.5,
      anim: { windup: 'telegraph', active: 'charge', recover: 'idle' },
      begin(b, m) {
        m.angle = b.target ? angleTo(b, b.target) : 0;
        m.mk = addMarker(b, { kind: 'line', x: b.x, y: b.y, angle: m.angle, len: 160, w: 24, dur: m.dur, color: '#b8c8dc', edge: '#ffffff' });
        sound(b, 'boss_clang', { pitch: 0.7, volume: 0.6 });
      },
      windupTick(b, m, dt, k) {
        if (k < 0.65 && b.target) {
          m.angle = angleTo(b, b.target);
          faceTarget(b, b.target);
        }
        m.mk.angle = m.angle;
        m.mk.x = b.x;
        m.mk.y = b.y;
      },
      strike(b, m) {
        m.ux = Math.cos(m.angle);
        m.uy = Math.sin(m.angle);
        m.sx = b.x;
        m.sy = b.y;
        b.faceX = m.ux < 0 ? -1 : 1;
      },
      activeTick(b, m, dt) {
        const blocked = dashStep(b, m.ux, m.uy, 240, dt);
        hitShape(b, { kind: 'circle', x: b.x, y: b.y, r: b.radius + 8 }, { mul: 1.3, knockback: 240, heavy: true, hitSet: m.hitSet, push: { x: m.ux, y: m.uy } });
        if (Math.hypot(b.x - m.sx, b.y - m.sy) >= 160 || (blocked && m.t > 0.05)) m.endActive = true;
      },
      end(b) {
        b.mem.breathUntil = b.t + 1.0;
      },
    },

    spikes: {
      windup: 0.65,
      active: 0.3,
      recover: 0.55,
      cooldown: 7.5,
      anim: { windup: 'raise', active: 'slam', recover: 'idle' },
      strike(b) {
        const t = b.target || (b.game.player?.presence ? null : b.game.player);
        if (!t) return;
        sound(b, 'boss_slam', { pitch: 0.9 });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.random() * 0.5;
          const r = i === 0 ? 0 : 28 + Math.random() * 34;
          spawnHazard(b.game, {
            kind: 'eruption',
            owner: b,
            palette: 'iron',
            x: t.x + Math.cos(a) * r,
            y: t.y + Math.sin(a) * r,
            r: 18,
            delay: 0.85 + i * 0.14,
            mul: 0.95,
            knockback: 140,
            launch: 80,
            markColor: '#b8c8dc',
          });
        }
      },
      end(b) {
        b.mem.breathUntil = b.t + 0.8;
      },
    },
  },

  defeat(b) {
    if (b.anim !== 'defeat') b.setAnim('defeat', true);
    if (b.defeatT > 0.2 && !b.mem.fell) {
      b.mem.fell = true;
      sound(b, 'boss_clang', { volume: 1, pitch: 0.45 });
      shake(b, 3, 0.35);
    }
    return b.defeatT >= 2.6;
  },

  light(b, time) {
    const L = b.mem.light || (b.mem.light = { x: 0, y: 0, r: 66, color: '#b8c8dc', intensity: 0.55, flicker: 0.04 });
    L.x = b.x;
    L.y = b.y - 18;
    L.intensity = (b.mem.ward ? 0.85 : 0.45 + 0.06 * Math.sin(time * 2)) * (b.mode === 'defeat' ? Math.max(0, 1 - b.defeatT / 2.6) : 1);
    return L;
  },
};
