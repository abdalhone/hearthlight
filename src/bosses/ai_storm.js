// The Thundercrown: an ancient Lanternwright storm-bell hovering over a carved stone
// ring in deep Whisperwood. It orbits its target, fires storm bolts along marked lines,
// calls down thunder-strikes in marked circles, and unleashes an expanding shock ring.
// Phase 2: faster orbit, triple-fan lightning bolts, and double thunder-strikes. After every
// stroke it hangs still while the bell rings out (round 16, A8): a sword's opening.

import { addMarker, hitShape, angleTo, dist, orbit, steerTo, faceTarget, stop, shake, particles, sound, flashLight } from './kit.js';
import { spawnHazard } from './hazards.js';

const quick = (b) => (b.phase >= 2 ? 0.82 : 1);

export const stormBrain = {
  init(b) {
    b.mem.orbitDir = 1;
    b.mem.nextAt = 1.0;
  },

  start(b) {
    sound(b, 'boss_clang', { volume: 0.9, pitch: 0.7 });
    b.cool('bolt', 1.8);
    b.cool('thunder', 3.5);
    b.cool('nova', 6.5);
    b.mem.nextAt = b.t + 1.0;
  },

  update(b, dt) {
    b.speedMul = b.phase >= 2 ? 1.15 : 1.0;
    const t = b.target;
    if (!t) {
      steerTo(b, b.arena.x, b.arena.y, 0.7);
      return;
    }
    const d = dist(b, t);
    faceTarget(b, t);
    if (b.t >= b.mem.nextAt) {
      if (d < 56 && b.ready('nova')) return void b.startMove('nova');
      if (b.ready('thunder')) return void b.startMove('thunder');
      if (b.ready('bolt') && d < 210) return void b.startMove('bolt');
    }
    // Round 16 (A8): while the bell rings out after a stroke it hangs still and low, the
    // opening a blade needs (it used to circle 78 px out, beyond any sword's reach, so a
    // sword could only touch it during its ring). Between strokes it circles closer.
    if (b.t < (b.mem.hangUntil || 0)) {
      stop(b);
      return;
    }
    if (Math.random() < dt * 0.3) b.mem.orbitDir *= -1;
    if (d > 110) steerTo(b, t.x, t.y, 1);
    else orbit(b, t, 56, 0.85, b.mem.orbitDir);
  },

  onPhase(b, phase) {
    if (phase === 2) {
      sound(b, 'boss_clang', { volume: 1, pitch: 0.9 });
      sound(b, 'boss_beam', { pitch: 1.2 });
      flashLight(b, b.x, b.y - 18, 120, '#ffe45c', 1, 0.6);
      b.cool('thunder', 1.0);
    }
  },

  moves: {
    bolt: {
      windup: (b) => 0.78 * quick(b),
      active: 0.25,
      recover: 0.5,
      cooldown: (b) => (b.phase >= 2 ? 2.8 : 3.8),
      anim: { windup: 'telegraph', active: 'attack', recover: 'idle' },
      begin(b, m) {
        const base = b.target ? angleTo(b, b.target) : 0;
        m.angles = b.phase >= 2 ? [base - 0.34, base, base + 0.34] : [base];
        m.mks = m.angles.map((a) => addMarker(b, { kind: 'line', x: b.x, y: b.y, angle: a, len: 210, w: 16, dur: m.dur, color: '#ffe45c', edge: '#ffffff' }));
        sound(b, 'boss_clang', { volume: 0.5, pitch: 1.4 });
      },
      windupTick(b, m, dt, k) {
        if (k < 0.6 && b.target) {
          const base = angleTo(b, b.target);
          faceTarget(b, b.target);
          m.angles = b.phase >= 2 ? [base - 0.34, base, base + 0.34] : [base];
        }
        m.mks.forEach((mk, i) => {
          mk.x = b.x;
          mk.y = b.y;
          mk.angle = m.angles[i];
        });
      },
      strike(b, m) {
        sound(b, 'boss_beam', { pitch: 1.35 });
        for (const a of m.angles) {
          hitShape(b, { kind: 'line', x: b.x, y: b.y, angle: a, len: 210, w: 16 }, { mul: 1.15, kind: 'magic', knockback: 140, hitSet: new Set() });
          particles(b, 'spark', b.x + Math.cos(a) * 40, b.y + Math.sin(a) * 40, { count: 12, color: '#ffe45c', speed: 90, life: 0.45 });
        }
        flashLight(b, b.x, b.y - 16, 100, '#ffe45c', 0.9, 0.25);
        shake(b, 2, 0.2);
      },
      end(b) {
        b.mem.nextAt = b.t + 1.3;
        b.mem.hangUntil = b.t + 1.1;
      },
    },

    thunder: {
      windup: 0.5,
      active: 0.3,
      recover: 0.45,
      cooldown: (b) => (b.phase >= 2 ? 4.6 : 6.2),
      anim: { windup: 'telegraph', active: 'attack', recover: 'idle' },
      strike(b) {
        const t = b.target || (b.game.player?.presence ? null : b.game.player);
        if (!t) return;
        const count = b.phase >= 2 ? 5 : 3;
        sound(b, 'boss_clang', { pitch: 1.1, volume: 0.7 });
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
          const r = i === 0 ? 0 : 28 + Math.random() * 44;
          spawnHazard(b.game, {
            kind: 'eruption',
            owner: b,
            palette: 'storm',
            x: t.x + Math.cos(a) * r,
            y: t.y + Math.sin(a) * r,
            r: 20,
            delay: 0.85 + i * 0.16,
            mul: 1.0,
            knockback: 130,
            launch: 80,
            markColor: '#ffe45c',
          });
        }
      },
      end(b) {
        b.mem.nextAt = b.t + 1.4;
        b.mem.hangUntil = b.t + 1.2;
      },
    },

    nova: {
      windup: (b) => 0.9 * quick(b),
      active: 0.25,
      recover: 0.65,
      cooldown: 7.5,
      anim: { windup: 'telegraph', active: 'attack', recover: 'idle' },
      begin(b, m) {
        m.mk = addMarker(b, { kind: 'ring', x: b.x, y: b.y, r: 96, dur: m.dur, follow: b, color: '#ffe45c', edge: '#ffffff' });
        sound(b, 'boss_clang', { pitch: 0.8, volume: 0.8 });
      },
      strike(b, m) {
        stop(b);
        hitShape(b, { kind: 'circle', x: b.x, y: b.y, r: 42 }, { mul: 1.25, kind: 'magic', knockback: 220, heavy: true, hitSet: m.hitSet });
        spawnHazard(b.game, { kind: 'ring', owner: b, x: b.x, y: b.y, r0: 22, r1: 120, life: 0.85, mul: 0.6, knockback: 170, palette: 'storm' });
        sound(b, 'boss_burst', { pitch: 1.2 });
        flashLight(b, b.x, b.y - 16, 120, '#ffe45c', 1, 0.35);
        shake(b, 3, 0.25);
      },
      end(b) {
        b.mem.nextAt = b.t + 1.5;
        b.mem.hangUntil = b.t + 1.4;
      },
    },
  },

  defeat(b) {
    if (b.anim !== 'defeat') b.setAnim('defeat', true);
    if (b.defeatT > 0.2 && !b.mem.rang) {
      b.mem.rang = true;
      sound(b, 'boss_clang', { volume: 1, pitch: 0.55 });
    }
    b.alpha = Math.max(0, 1 - Math.max(0, b.defeatT - 1.2) / 1.4);
    if (Math.random() < 0.35) particles(b, 'spark', b.x + (Math.random() - 0.5) * 18, b.y - 16, { count: 2, color: '#ffe45c', speed: 40, life: 0.5 });
    return b.defeatT >= 2.6;
  },

  light(b, time) {
    const L = b.mem.light || (b.mem.light = { x: 0, y: 0, r: 78, color: '#ffe45c', intensity: 0.7, flicker: 0.14 });
    L.x = b.x;
    L.y = b.y - 20;
    L.intensity = (0.6 + 0.15 * Math.sin(time * 8)) * (b.mode === 'defeat' ? b.alpha : 1);
    return L;
  },
};
