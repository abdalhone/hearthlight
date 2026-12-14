// The Hollow Stag: a great frost-antlered stag born where the Hollow Wind lingered
// in the eastern meadow. It bounds in wide arcs, lowers its frost-rimed antlers for
// a long charge, breathes freezing mist in a cone, stomps to send out a ring of rime,
// and in Phase 2 calls hail down in marked circles while dashing in pairs.

import { addMarker, hitShape, angleTo, dist, steerTo, orbit, faceTarget, stop, dashStep, shake, particles, sound, flashLight } from './kit.js';
import { spawnHazard } from './hazards.js';

const quick = (b) => (b.phase >= 2 ? 0.82 : 1);

function frostPatch(b, x, y, r = 14, life = 4.2) {
  spawnHazard(b.game, { kind: 'frost', owner: b, palette: 'frost', x, y, r, life, mul: 0.25, tick: 0.65, knockback: 20 });
}

export const stagBrain = {
  init(b) {
    b.mem.orbitDir = 1;
    b.mem.nextAt = 1.0;
  },

  start(b) {
    sound(b, 'boss_howl', { volume: 0.7, pitch: 0.65 });
    b.cool('charge', 2.4);
    b.cool('breath', 4.0);
    b.cool('stomp', 6.5);
    b.cool('hail', 5.0);
    b.mem.nextAt = b.t + 1.0;
  },

  update(b, dt) {
    b.speedMul = b.phase >= 2 ? 1.22 : 1.05;
    const t = b.target;
    if (!t) {
      steerTo(b, b.arena.x, b.arena.y, 0.7);
      return;
    }
    const d = dist(b, t);
    faceTarget(b, t);
    if (b.t >= b.mem.nextAt) {
      if (b.phase >= 2 && b.ready('hail')) return void b.startMove('hail');
      if (d < 46 && b.ready('stomp')) return void b.startMove('stomp');
      if (d < 64 && b.ready('breath')) return void b.startMove('breath');
      if (d > 52 && d < 185 && b.ready('charge')) return void b.startMove('charge');
    }
    if (Math.random() < dt * 0.22) b.mem.orbitDir *= -1;
    if (d > 85) steerTo(b, t.x, t.y, 1);
    else orbit(b, t, 68, 0.9, b.mem.orbitDir);
  },

  onPhase(b, phase) {
    if (phase === 2) {
      sound(b, 'boss_howl', { volume: 0.9, pitch: 0.75 });
      flashLight(b, b.x, b.y - 14, 95, '#9fe3ff', 0.85, 0.5);
      b.cool('hail', 1.2);
    }
  },

  moves: {
    charge: {
      windup: (b, m) => (m.data.chain ? 0.45 : 0.72) * quick(b),
      active: 0.52,
      recover: (b, m) => (m.data.chainNext ? 0.14 : 0.65),
      cooldown: (b) => (b.phase >= 2 ? 3.8 : 5.2),
      anim: { windup: 'telegraph', active: 'charge', recover: 'idle' },
      begin(b, m) {
        m.angle = b.target ? angleTo(b, b.target) : 0;
        m.mk = addMarker(b, { kind: 'line', x: b.x, y: b.y, angle: m.angle, len: 175, w: 22, dur: m.dur, color: '#9fe3ff', edge: '#ffffff' });
        sound(b, 'boss_roar', { volume: 0.4, pitch: 1.5 });
      },
      windupTick(b, m, dt, k) {
        if (k < 0.68 && b.target) {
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
        m.trail = 0;
        b.faceX = m.ux < 0 ? -1 : 1;
        m.data.chainNext = b.phase >= 2 && !m.data.chain && Math.random() < 0.6;
      },
      activeTick(b, m, dt) {
        const blocked = dashStep(b, m.ux, m.uy, 300, dt);
        hitShape(b, { kind: 'circle', x: b.x, y: b.y, r: b.radius + 7 }, { mul: 1.2, knockback: 230, heavy: true, hitSet: m.hitSet, push: { x: m.ux, y: m.uy } });
        m.trail += dt;
        if (m.trail > 0.1) {
          m.trail = 0;
          frostPatch(b, b.x, b.y, 11, 3.2);
        }
        if (Math.hypot(b.x - m.sx, b.y - m.sy) >= 175 || (blocked && m.t > 0.05)) m.endActive = true;
      },
      end(b, m) {
        if (m.data.chainNext && b.mode === 'fight') b.startMove('charge', { chain: true });
        else b.mem.nextAt = b.t + 0.9;
      },
    },

    breath: {
      windup: (b) => 0.68 * quick(b),
      active: 0.25,
      recover: 0.5,
      cooldown: 4.2,
      anim: { windup: 'telegraph', active: 'attack', recover: 'idle' },
      begin(b, m) {
        m.angle = b.target ? angleTo(b, b.target) : 0;
        m.mk = addMarker(b, { kind: 'cone', x: b.x, y: b.y, angle: m.angle, range: 78, arc: 1.4, dur: m.dur, color: '#9fe3ff', edge: '#ffffff' });
      },
      windupTick(b, m, dt, k) {
        if (k < 0.55 && b.target) {
          m.angle = angleTo(b, b.target);
          faceTarget(b, b.target);
        }
        m.mk.angle = m.angle;
        m.mk.x = b.x;
        m.mk.y = b.y;
      },
      strike(b, m) {
        sound(b, 'boss_swing', { pitch: 1.35 });
        hitShape(b, m.mk, { mul: 1.1, kind: 'magic', knockback: 160, hitSet: m.hitSet });
        particles(b, 'magic', b.x + Math.cos(m.angle) * 24, b.y + Math.sin(m.angle) * 24, { count: 18, color: '#9fe3ff', speed: 70, life: 0.6 });
        frostPatch(b, b.x + Math.cos(m.angle) * 38, b.y + Math.sin(m.angle) * 38, 16, 4.5);
      },
      end(b) {
        b.mem.nextAt = b.t + 0.8;
      },
    },

    stomp: {
      windup: (b) => 0.85 * quick(b),
      active: 0.2,
      recover: 0.75,
      cooldown: 6.5,
      anim: { windup: 'raise', active: 'slam', recover: 'idle' },
      begin(b, m) {
        m.mk = addMarker(b, { kind: 'circle', x: b.x, y: b.y, r: 48, dur: m.dur, follow: b, color: '#9fe3ff', edge: '#ffffff' });
      },
      strike(b, m) {
        hitShape(b, { kind: 'circle', x: b.x, y: b.y, r: 48 }, { mul: 1.35, knockback: 220, launch: 80, heavy: true, hitSet: m.hitSet });
        shake(b, 3.5, 0.3);
        sound(b, 'boss_slam', { pitch: 1.15 });
        flashLight(b, b.x, b.y - 6, 80, '#9fe3ff', 0.8, 0.3);
        spawnHazard(b.game, { kind: 'ring', owner: b, x: b.x, y: b.y, r0: 26, r1: 112, life: 0.9, mul: 0.55, knockback: 140, palette: 'frost' });
      },
      end(b) {
        b.mem.nextAt = b.t + 0.8;
      },
    },

    hail: {
      windup: 0.55,
      active: 0.35,
      recover: 0.5,
      cooldown: 7.5,
      anim: { windup: 'raise', active: 'attack', recover: 'idle' },
      strike(b) {
        const t = b.target || (b.game.player?.presence ? null : b.game.player);
        if (!t) return;
        sound(b, 'boss_howl', { pitch: 1.3, volume: 0.7 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
          const r = i === 0 ? 0 : 22 + Math.random() * 48;
          spawnHazard(b.game, {
            kind: 'eruption',
            owner: b,
            palette: 'frost',
            x: t.x + Math.cos(a) * r,
            y: t.y + Math.sin(a) * r,
            r: 17,
            delay: 0.9 + i * 0.14,
            mul: 0.85,
            knockback: 90,
            markColor: '#9fe3ff',
            onLand: (h) => {
              if (b.mode === 'fight') frostPatch(b, h.x, h.y, 12, 3.5);
            },
          });
        }
      },
      end(b) {
        b.mem.nextAt = b.t + 0.8;
      },
    },
  },

  defeat(b) {
    if (b.anim !== 'defeat') b.setAnim('defeat', true);
    if (b.defeatT > 0.3 && Math.random() < 0.35) particles(b, 'magic', b.x + (Math.random() - 0.5) * 20, b.y - 8, { count: 2, color: '#9fe3ff', speed: 24, life: 0.6 });
    return b.defeatT >= 2.4;
  },

  light(b, time) {
    const L = b.mem.light || (b.mem.light = { x: 0, y: 0, r: 64, color: '#9fe3ff', intensity: 0.55, flicker: 0.06 });
    L.x = b.x;
    L.y = b.y - 16;
    L.intensity = (0.45 + 0.1 * Math.sin(time * 2.5)) * (b.mode === 'defeat' ? Math.max(0, 1 - b.defeatT / 2.4) : 1);
    return L;
  },
};
