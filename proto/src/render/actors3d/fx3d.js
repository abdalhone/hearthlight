// The fight's effects on the 3D bodies (proto/DESIGN.md §18.5): slash trails that follow the
// blade through the swing, sparks on a guarded hit and a parry (a parry also flashes), a short
// impact flash on a clean hit, dust on footsteps, rolls and landings; and the camera's trauma and
// FOV kick. Read-only on the game: it listens to FIGHT's events and reads the bodies' bones.
// Everything is drawn in two draws: one ribbon mesh for the trails, one point cloud for the
// particles (a ring buffer, CPU-updated: a few hundred points).
//
//   const fx = createFx3d(game)    (main.js, per session)
//   fx.render(alpha, realDt) / fx.stats() / fx.dispose()

import * as THREE from 'three';

const MAXP = 320;
const TRAIL_N = 14; // samples per trail
const MAX_TRAILS = 6;

const PVERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
uniform float uScale;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PFRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d) * 4.0;
  if (r > 1.0) discard;
  gl_FragColor = vec4(vColor, vAlpha * (1.0 - r));
}`;

export function createFx3d(game) {
  const { bus, three } = game;
  const scene = three?.scene;
  if (!scene) return { render() {}, dispose() {}, stats: () => ({}) };
  const offs = [];
  const group = new THREE.Group();
  group.name = 'fx3d';
  scene.add(group);

  // ---- particles ----
  const pos = new Float32Array(MAXP * 3);
  const col = new Float32Array(MAXP * 3);
  const size = new Float32Array(MAXP);
  const palpha = new Float32Array(MAXP);
  const parts = Array.from({ length: MAXP }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, s0: 0, s1: 0, a0: 0, r: 1, gg: 1, b: 1, add: false }));
  let head = 0;
  const pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  pgeo.setAttribute('aAlpha', new THREE.BufferAttribute(palpha, 1).setUsage(THREE.DynamicDrawUsage));
  const pmatAdd = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, uniforms: { uScale: { value: 300 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pgeo, pmatAdd);
  points.frustumCulled = false;
  points.renderOrder = 5;
  group.add(points);
  // dust is not additive: a second cloud sharing the code
  const dpos = new Float32Array(MAXP * 3);
  const dcol = new Float32Array(MAXP * 3);
  const dsize = new Float32Array(MAXP);
  const dalpha = new Float32Array(MAXP);
  const dparts = Array.from({ length: MAXP }, () => ({ life: 0, max: 1 }));
  let dhead = 0;
  const dgeo = new THREE.BufferGeometry();
  dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3).setUsage(THREE.DynamicDrawUsage));
  dgeo.setAttribute('aColor', new THREE.BufferAttribute(dcol, 3).setUsage(THREE.DynamicDrawUsage));
  dgeo.setAttribute('aSize', new THREE.BufferAttribute(dsize, 1).setUsage(THREE.DynamicDrawUsage));
  dgeo.setAttribute('aAlpha', new THREE.BufferAttribute(dalpha, 1).setUsage(THREE.DynamicDrawUsage));
  const dmat = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, uniforms: { uScale: pmatAdd.uniforms.uScale }, transparent: true, depthWrite: false, fog: false });
  const dust = new THREE.Points(dgeo, dmat);
  dust.frustumCulled = false;
  dust.renderOrder = 4;
  group.add(dust);
  const _c = new THREE.Color();

  function emit(list, i, o) {
    Object.assign(list[i], o);
    list[i].life = o.max;
  }
  function spark(at, { n = 12, color = '#ffd27a', speed = 4.5, up = 1.5, life = 0.35, size: sz = 0.09, g = 9 } = {}) {
    _c.set(color);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.3) * 1.2;
      const sp = speed * (0.5 + Math.random() * 0.7);
      emit(parts, head, { max: life * (0.6 + Math.random() * 0.6), x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + up, vz: Math.sin(a) * Math.cos(e) * sp, g, drag: 2, s0: sz * (0.7 + Math.random() * 0.6), s1: 0, a0: 1, r: _c.r, gg: _c.g, b: _c.b });
      head = (head + 1) % MAXP;
    }
  }
  function flash(at, { color = '#fff3d6', sizeM = 0.5, life = 0.09, a0 = 0.8 } = {}) {
    _c.set(color);
    emit(parts, head, { max: life, x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, s0: sizeM, s1: sizeM * 1.5, a0, r: _c.r, gg: _c.g, b: _c.b });
    head = (head + 1) % MAXP;
  }
  function puff(at, { n = 5, color = '#8a7a66', spread = 0.5, life = 0.7, sizeM = 0.35, up = 0.5, a0 = 0.35 } = {}) {
    _c.set(color);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = spread * (0.4 + Math.random() * 0.8);
      emit(dparts, dhead, { max: life * (0.7 + Math.random() * 0.5), x: at.x + Math.cos(a) * 0.1, y: (at.y || 0) + 0.06, z: at.z + Math.sin(a) * 0.1, vx: Math.cos(a) * sp, vy: up * (0.5 + Math.random()), vz: Math.sin(a) * sp, g: -0.3, drag: 3, s0: sizeM * 0.5, s1: sizeM * (1 + Math.random() * 0.6), a0, r: _c.r, gg: _c.g, b: _c.b });
      dhead = (dhead + 1) % MAXP;
    }
  }

  // ---- slash trails: a ribbon between the hand and the blade's tip ----
  const TRAIL_V = MAX_TRAILS * TRAIL_N * 2;
  const tpos = new Float32Array(TRAIL_V * 3);
  const talpha = new Float32Array(TRAIL_V);
  const tidx = [];
  for (let t = 0; t < MAX_TRAILS; t++)
    for (let i = 0; i < TRAIL_N - 1; i++) {
      const a = (t * TRAIL_N + i) * 2;
      tidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  const tgeo = new THREE.BufferGeometry();
  tgeo.setAttribute('position', new THREE.BufferAttribute(tpos, 3).setUsage(THREE.DynamicDrawUsage));
  tgeo.setAttribute('aAlpha', new THREE.BufferAttribute(talpha, 1).setUsage(THREE.DynamicDrawUsage));
  tgeo.setIndex(tidx);
  const tmat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `attribute float aAlpha; varying float vA; void main(){ vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, vA); }`,
    uniforms: { uColor: { value: new THREE.Color('#fff1d8') } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const trailMesh = new THREE.Mesh(tgeo, tmat);
  trailMesh.frustumCulled = false;
  trailMesh.renderOrder = 6;
  group.add(trailMesh);
  const trails = []; // { id, entity, busy, tips: [], bases: [], until, color }
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  // ---- the fight's facts ----
  const chest = (e) => {
    const bb = game.view?.of(e);
    const h = bb?.heightM || 1.5;
    return { x: e.pos.x, y: (e.pos.y || 0) + h * 0.62, z: e.pos.z };
  };
  const handOf = (e) => {
    const bb = game.view?.of(e);
    if (bb?.is3d) return bb.handPos(tmpA).clone();
    return chest(e);
  };
  const isPlayer = (e) => e?.kind === 'player';
  const counts = { sparks: 0, flashes: 0, trails: 0, dust: 0 };
  offs.push(
    bus.on('combat:hit', ({ target, attacker, guarded, kind, crit }) => {
      if (!target || guarded) return;
      const c = chest(target);
      flash(c, { color: isPlayer(target) ? '#ff8a70' : '#fff1d0', sizeM: crit || kind === 'heavy' ? 0.62 : 0.42, a0: 0.75 });
      spark(c, { n: kind === 'heavy' || crit ? 14 : 8, color: isPlayer(target) ? '#ff7a5a' : '#ffd9a0', speed: 3.2, up: 1, life: 0.28 });
      counts.flashes++;
      // the camera: a heavy blow landed, or a hit taken (FIGHT shakes for that itself)
      if (isPlayer(attacker) && (kind === 'heavy' || crit)) game.rig?.addTrauma?.(0.32);
      else if (isPlayer(attacker)) game.rig?.addTrauma?.(0.08);
    }),
  );
  offs.push(
    bus.on('combat:guard', ({ entity, broken }) => {
      if (!entity) return;
      const at = handOf(entity);
      spark(at, { n: broken ? 18 : 12, color: '#ffe2a0', speed: 5, up: 1.4 });
      counts.sparks++;
      if (isPlayer(entity)) game.rig?.addTrauma?.(broken ? 0.4 : 0.14);
    }),
  );
  offs.push(
    bus.on('combat:parry', ({ entity }) => {
      if (!entity) return;
      const at = handOf(entity);
      spark(at, { n: 26, color: '#fff6d8', speed: 6.5, up: 1.8, life: 0.45, size: 0.11 });
      flash(at, { color: '#ffffff', sizeM: 0.9, life: 0.12, a0: 0.9 });
      counts.sparks++;
      counts.flashes++;
      game.rig?.addTrauma?.(0.38);
    }),
  );
  offs.push(
    bus.on('combat:roll', ({ entity }) => {
      if (!entity) return;
      puff(entity.pos, { n: 7, spread: 1.1, sizeM: 0.45, a0: 0.4 });
      counts.dust++;
      if (isPlayer(entity)) game.rig?.kickFov?.(5);
      const st = feet.get(entity.id);
      if (st) st.rollEnd = entity.busy?.until ?? null;
    }),
  );
  offs.push(
    bus.on('combat:windup', ({ attacker, at }) => {
      if (!attacker) return;
      const bb = game.view?.of(attacker);
      if (!bb?.is3d || !bb.inst?.blade) return;
      if (attacker.busy?.spec?.feint || attacker.busy?.spec?.blind) return;
      // a trail slot for this swing (it draws from just before the hit to just after)
      if (trails.length >= MAX_TRAILS) trails.shift();
      trails.push({ entity: attacker, busy: attacker.busy, tips: [], bases: [], at, heavy: attacker.busy?.k === 'heavy' || attacker.busy?.k === 'hack' });
      counts.trails++;
    }),
  );
  offs.push(bus.on('combat:down', ({ entity }) => entity && puff(entity.pos, { n: 9, spread: 0.9, sizeM: 0.55, life: 0.9 })));

  // ---- footsteps: dust every stride of a run, a landing after a hop or a roll ----
  const feet = new Map(); // id -> { dist, rollEnd, lift }
  function steps(dt) {
    for (const e of game.entities?.all?.() || []) {
      if (!e.look || !e.visible) continue;
      let st = feet.get(e.id);
      if (!st) feet.set(e.id, (st = { dist: 0, rollEnd: null, lift: 0 }));
      const sp = Math.hypot(e.vel?.x || 0, e.vel?.z || 0);
      if (sp > 3.4 && !e.busy) {
        st.dist += sp * dt;
        if (st.dist > 1.25) {
          st.dist = 0;
          puff(e.pos, { n: 2, spread: 0.3, sizeM: 0.28, a0: 0.22, life: 0.55, up: 0.35 });
          counts.dust++;
        }
      } else st.dist = Math.min(st.dist, 0.6);
      const t = game.loop?.time ?? 0;
      if (st.rollEnd != null && t >= st.rollEnd) {
        st.rollEnd = null;
        puff(e.pos, { n: 4, spread: 0.6, sizeM: 0.35, a0: 0.3 });
      }
      const lift = e.fx?.lift || 0;
      if (st.lift > 0.12 && lift < 0.02) puff(e.pos, { n: 4, spread: 0.6, sizeM: 0.32, a0: 0.3 });
      st.lift = lift;
    }
  }
  offs.push(bus.on('entity:remove', ({ entity }) => entity && feet.delete(entity.id)));

  function stepParts(list, P, C, S, A, dt, geo) {
    let live = 0;
    for (let i = 0; i < MAXP; i++) {
      const p = list[i];
      if (p.life <= 0) {
        A[i] = 0;
        S[i] = 0;
        continue;
      }
      p.life -= dt;
      const k = Math.max(0, p.life / p.max);
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr;
      p.vz *= dr;
      p.vy = p.vy * dr - p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      P[i * 3] = p.x;
      P[i * 3 + 1] = p.y;
      P[i * 3 + 2] = p.z;
      C[i * 3] = p.r;
      C[i * 3 + 1] = p.gg;
      C[i * 3 + 2] = p.b;
      S[i] = p.s1 + (p.s0 - p.s1) * k;
      A[i] = p.a0 * k;
      live++;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    return live;
  }

  function stepTrails(t) {
    talpha.fill(0);
    for (let ti = trails.length - 1; ti >= 0; ti--) {
      const tr = trails[ti];
      const b = tr.busy;
      const e = tr.entity;
      const bb = game.view?.of(e);
      const done = !b || e.busy !== b || !bb?.is3d || t > (b.activeEnd ?? 0) + 0.25;
      const drawing = b && t >= b.hitAt - (tr.heavy ? 0.12 : 0.08) && t <= (b.activeEnd ?? b.hitAt) + 0.07 && e.busy === b;
      if (drawing && bb?.is3d) {
        bb.bladeTip(tmpA);
        bb.handPos(tmpB);
        // the ribbon spans the outer two thirds of the blade
        tr.tips.push(tmpA.clone());
        tr.bases.push(tmpB.clone().lerp(tmpA, 0.35));
        if (tr.tips.length > TRAIL_N) {
          tr.tips.shift();
          tr.bases.shift();
        }
        tr.fade = 1;
      } else {
        tr.fade = (tr.fade ?? 1) - 0.12;
        if (tr.tips.length) {
          tr.tips.shift();
          tr.bases.shift();
        }
      }
      if (done && !tr.tips.length) trails.splice(ti, 1);
    }
    trails.forEach((tr, slot) => {
      const n = tr.tips.length;
      for (let i = 0; i < TRAIL_N; i++) {
        const vi = (slot * TRAIL_N + i) * 2;
        const j = Math.max(0, Math.min(n - 1, n - TRAIL_N + i));
        const tip = tr.tips[j];
        const base = tr.bases[j];
        if (!tip) continue;
        tpos.set([base.x, base.y, base.z], vi * 3);
        tpos.set([tip.x, tip.y, tip.z], (vi + 1) * 3);
        const age = n - 1 - j; // 0 = newest
        const a = n > 1 && i >= TRAIL_N - n ? Math.max(0, 1 - age / Math.max(2, n)) * 0.55 * Math.max(0, tr.fade ?? 1) : 0;
        talpha[vi] = a * 0.15;
        talpha[vi + 1] = a;
      }
    });
    tgeo.attributes.position.needsUpdate = true;
    tgeo.attributes.aAlpha.needsUpdate = true;
  }

  let scaleTick = 0;
  return {
    render(alpha, realDt = 1 / 60) {
      const dt = Math.max(0, Math.min(0.1, (realDt || 0) * (game.loop?.paused ? 0 : game.loop?.timeScale ?? 1)));
      const t = game.loop?.time ?? 0;
      if ((scaleTick++ & 31) === 0 && three.renderer) {
        const h = three.renderer.getDrawingBufferSize ? three.renderer.getDrawingBufferSize(new THREE.Vector2()).y : 720;
        pmatAdd.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad((three.camera?.fov || 45) / 2)));
      }
      steps(dt);
      stepParts(parts, pos, col, size, palpha, dt, pgeo);
      stepParts(dparts, dpos, dcol, dsize, dalpha, dt, dgeo);
      stepTrails(t);
    },
    // checks: what has been shown
    stats: () => ({ ...counts, trailsLive: trails.length }),
    // tests and checks
    _emit: { spark, flash, puff },
    dispose() {
      offs.forEach((f) => f?.());
      group.removeFromParent();
      pgeo.dispose();
      dgeo.dispose();
      tgeo.dispose();
      pmatAdd.dispose();
      dmat.dispose();
      tmat.dispose();
    },
  };
}
