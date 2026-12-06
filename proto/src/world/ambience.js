// Light and life in the air (proto/DESIGN.md §6): lantern and window glows, warm pools of light
// on the ground, fireflies in the wood, chimney smoke, the campfire's flames and embers, and the
// two real point lights (the fire, the peddler's cart lantern) that flicker. Everything moves in
// shaders from one time uniform: a few draw calls, almost no work per frame.

import * as THREE from 'three';
import { PAL } from './palette.js';
import { softSpotTexture, hash01 } from './kit.js';
import { COTTAGES, FIRE, CLEARING, THORN_TREE, outsideBy, pathX } from './layout.js';
import { heightAt } from './ground.js';

// Air uniforms shared by the point sprites: time, the fog (they fade into it), pixel scale.
export const AIR = {
  uTime: { value: 0 },
  uScale: { value: 600 }, // drawing-buffer px per metre at 1 m (height / (2 tan(fov/2)))
  uFogColor: { value: new THREE.Color(PAL.fogEdge) },
  uFogNear: { value: 20 },
  uFogFar: { value: 80 },
};

const POINT_VERT = /* glsl */ `
uniform float uTime;
uniform float uScale;
uniform float uFogNear;
uniform float uFogFar;
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
attribute float aMode; // 0 glow (flicker), 1 firefly (wander, blink), 2 smoke (rise), 3 ember (rise fast)
varying vec3 vColor;
varying float vAlpha;
varying float vFog;
void main() {
  vec3 p = position;
  float a = 1.0;
  float s = aSize;
  float t = uTime + aPhase * 17.0;
  if (aMode < 0.5) {
    s *= 0.9 + 0.07 * sin(t * 7.3) + 0.05 * sin(t * 17.1 + 1.3);
    a = 0.85 + 0.15 * sin(t * 5.1);
  } else if (aMode < 1.5) {
    p += vec3(sin(t * 0.43) * 1.1 + sin(t * 1.7) * 0.25, sin(t * 0.9) * 0.45, cos(t * 0.37) * 1.1 + cos(t * 1.3) * 0.2);
    a = smoothstep(0.15, 0.9, sin(t * 1.1) * 0.5 + 0.5);
  } else if (aMode < 2.5) {
    float k = fract(uTime * 0.07 + aPhase);
    p += vec3(sin(k * 6.0 + aPhase * 9.0) * 0.4 + k * 1.2, k * 4.5, k * 0.5);
    s *= 0.6 + k * 1.9;
    a = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.45, 1.0, k)) * 0.5;
  } else {
    float k = fract(uTime * 0.55 + aPhase);
    p += vec3(sin(k * 9.0 + aPhase * 20.0) * 0.25, k * 2.4, cos(k * 7.0 + aPhase * 13.0) * 0.25);
    s *= 1.0 - k * 0.7;
    a = (1.0 - k) * step(0.02, k);
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, s * uScale / max(0.5, -mv.z));
  vColor = aColor;
  vAlpha = a;
  vFog = smoothstep(uFogNear, uFogFar * 1.15, -mv.z);
}`;

const GLOW_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vFog;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float core = pow(1.0 - r, 2.2);
  float halo = pow(1.0 - r, 1.5) * 0.16;
  gl_FragColor = vec4(vColor * (core + halo) * vAlpha * (1.0 - vFog * 0.85), 1.0);
  #include <colorspace_fragment>
}`;

const SMOKE_FRAG = /* glsl */ `
uniform vec3 uFogColor;
varying vec3 vColor;
varying float vAlpha;
varying float vFog;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float a = (1.0 - r * r) * vAlpha;
  gl_FragColor = vec4(mix(vColor, uFogColor, vFog), a);
  #include <colorspace_fragment>
}`;

function pointsMaterial(frag, additive) {
  return new THREE.ShaderMaterial({
    uniforms: AIR,
    vertexShader: POINT_VERT,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

function pointsGeometry(items) {
  const n = items.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const phase = new Float32Array(n);
  const mode = new Float32Array(n);
  const c = new THREE.Color();
  items.forEach((p, i) => {
    pos.set([p.x, p.y, p.z], i * 3);
    c.set(p.color).multiplyScalar(p.k ?? 1);
    col.set([c.r, c.g, c.b], i * 3);
    size[i] = p.size;
    phase[i] = p.phase ?? hash01(i, 5);
    mode[i] = p.mode ?? 0;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  g.setAttribute('aMode', new THREE.BufferAttribute(mode, 1));
  // the points move in the shader: never cull them by their resting place
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 20), 400);
  return g;
}

export function buildAmbience({ lights, mushrooms = [], quality = 'high' }) {
  const group = new THREE.Group();
  group.name = 'world:ambience';
  const low = quality === 'low';
  const glows = [];
  // lantern cores and windows' halos
  for (const l of lights) {
    if (l.glow) glows.push({ x: l.x, y: l.y, z: l.z, color: PAL.lantern, size: l.kind === 'cart' ? 0.95 : 0.75, k: 1.0 });
  }
  for (const c of COTTAGES) {
    // a faint halo in front of each lit window (the front two)
    const fx = Math.sin(c.door);
    const fz = Math.cos(c.door);
    const sx = Math.cos(c.door);
    const sz = -Math.sin(c.door);
    for (const off of [c.w * 0.26, -c.w * 0.38]) glows.push({ x: c.x + fx * (c.d / 2 + 0.2) + sx * off, y: 0.3 + c.wall * 0.5, z: c.z + fz * (c.d / 2 + 0.2) + sz * off, color: PAL.windowDeep, size: 0.9, k: 0.35 });
  }
  // the fire's glow and the mushrooms' faint light
  glows.push({ x: FIRE.x, y: 0.6, z: FIRE.z, color: PAL.fire, size: 3.4, k: 0.9 });
  glows.push({ x: FIRE.x, y: 0.35, z: FIRE.z, color: PAL.ember, size: 1.8, k: 1 });
  mushrooms.forEach((m, i) => i % 2 === 0 && glows.push({ x: m.x, y: 0.15, z: m.z, color: PAL.capGlow, size: 0.55, k: 0.5 }));
  const glowPts = new THREE.Points(pointsGeometry(glows), pointsMaterial(GLOW_FRAG, true));
  glowPts.name = 'ambience:glows';
  glowPts.renderOrder = 5;
  group.add(glowPts);

  // fireflies: along the forest path's edges, round the clearing, near the thorn tree
  const flies = [];
  for (let i = 0; i < (low ? 40 : 90); i++) {
    const h = hash01(i, 21);
    let x;
    let z;
    if (h < 0.45) {
      z = 10 + hash01(i, 23) * 22;
      x = pathX(z) + (hash01(i, 25) < 0.5 ? -1 : 1) * (3.5 + hash01(i, 27) * 6);
    } else if (h < 0.9) {
      const a = hash01(i, 29) * Math.PI * 2;
      const r = CLEARING.r - 2 + hash01(i, 31) * 9;
      x = CLEARING.x + Math.cos(a) * r;
      z = CLEARING.z + Math.sin(a) * r;
    } else {
      x = THORN_TREE.x + (hash01(i, 33) - 0.5) * 5;
      z = THORN_TREE.z + (hash01(i, 35) - 0.5) * 5;
    }
    flies.push({ x, y: heightAt(x, z) + 0.6 + hash01(i, 37) * 2.0, z, color: hash01(i, 39) < 0.8 ? '#d6ff86' : '#ffe39a', size: 0.11, mode: 1, k: 1.3 });
  }
  const flyPts = new THREE.Points(pointsGeometry(flies), pointsMaterial(GLOW_FRAG, true));
  flyPts.name = 'ambience:fireflies';
  flyPts.renderOrder = 6;
  group.add(flyPts);

  // chimney smoke and the fire's embers
  const smoke = [];
  for (const c of COTTAGES) {
    const fx = Math.sin(c.door);
    const fz = Math.cos(c.door);
    const sx = Math.cos(c.door);
    const sz = -Math.sin(c.door);
    // the chimney sits at (w*0.28, -d*0.18) in the cottage's own frame
    const x = c.x + sx * c.w * 0.28 - fx * c.d * 0.18;
    const z = c.z + sz * c.w * 0.28 - fz * c.d * 0.18;
    const y = 0.3 + c.wall + c.roof * 0.55 + 0.95;
    for (let i = 0; i < (low ? 6 : 12); i++) smoke.push({ x, y, z, color: '#8a86a0', size: 0.9, mode: 2, phase: i / (low ? 6 : 12) });
  }
  const smokePts = new THREE.Points(pointsGeometry(smoke), pointsMaterial(SMOKE_FRAG, false));
  smokePts.name = 'ambience:smoke';
  smokePts.renderOrder = 4;
  group.add(smokePts);
  const embers = [];
  for (let i = 0; i < (low ? 10 : 22); i++) embers.push({ x: FIRE.x + (hash01(i, 41) - 0.5) * 0.6, y: 0.3, z: FIRE.z + (hash01(i, 43) - 0.5) * 0.6, color: PAL.ember, size: 0.07, mode: 3, phase: hash01(i, 45), k: 1.6 });
  const emberPts = new THREE.Points(pointsGeometry(embers), pointsMaterial(GLOW_FRAG, true));
  emberPts.name = 'ambience:embers';
  emberPts.renderOrder = 6;
  group.add(emberPts);

  // pools of warm light on the ground under lanterns and in front of windows
  const pools = lights.filter((l) => l.pool > 0);
  pools.push({ x: FIRE.x, z: FIRE.z, pool: 7.5, kind: 'fire' });
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const spot = softSpotTexture(64, 1.6);
  const poolMat = new THREE.MeshBasicMaterial({ map: spot, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, pools.length);
  poolMesh.name = 'ambience:pools';
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  pools.forEach((p, i) => {
    const r = p.pool * 2;
    m4.makeScale(r, 1, r).setPosition(p.x, heightAt(p.x, p.z) + 0.03, p.z);
    poolMesh.setMatrixAt(i, m4);
    col.set(p.kind === 'fire' ? PAL.fire : p.kind === 'window' ? PAL.windowDeep : PAL.lantern).multiplyScalar(p.kind === 'fire' ? 0.42 : p.kind === 'window' ? 0.2 : p.kind === 'cart' ? 0.36 : 0.28);
    poolMesh.setColorAt(i, col);
  });
  poolMesh.instanceMatrix.needsUpdate = true;
  poolMesh.instanceColor.needsUpdate = true;
  poolMesh.renderOrder = 3;
  group.add(poolMesh);

  // the campfire's flames: a few unlit cones that flicker
  const flames = new THREE.Group();
  flames.name = 'ambience:flames';
  flames.position.set(FIRE.x, 0.12, FIRE.z);
  const flameMat = (color, o) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameParts = [
    [0.34, 0.95, PAL.fire, 0.85, 0, 0],
    [0.24, 0.75, '#ffb347', 0.9, 0.1, 0.05],
    [0.2, 0.6, '#ffe08a', 0.95, -0.1, -0.05],
    [0.14, 0.5, '#fff2c0', 1, 0.02, 0.12],
  ].map(([r, h, c, o, x, z], i) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), flameMat(c, o));
    m.position.set(x, h / 2, z);
    m.userData = { h, phase: i * 1.7 };
    flames.add(m);
    return m;
  });
  group.add(flames);

  // the two real lights: the fire, and the peddler's lantern (the warmest light at the edge)
  const fireLight = new THREE.PointLight(PAL.fire, 34, 17, 1.4);
  fireLight.position.set(FIRE.x, 1.3, FIRE.z);
  const cart = lights.find((l) => l.kind === 'cart');
  const cartLight = new THREE.PointLight(PAL.lantern, 10, 10, 1.5);
  if (cart) cartLight.position.set(cart.x - 0.3, cart.y + 0.1, cart.z - 0.3);
  group.add(fireLight, cartLight);

  let t = 0;
  return {
    group,
    counts: { glows: glows.length, fireflies: flies.length, smoke: smoke.length, embers: embers.length, pools: pools.length },
    lights: { fire: fireLight, cart: cartLight },
    update(realDt) {
      t += realDt;
      AIR.uTime.value = t;
      const f = 0.82 + 0.1 * Math.sin(t * 9.1) + 0.06 * Math.sin(t * 23.7 + 1.1) + 0.04 * Math.sin(t * 3.3);
      fireLight.intensity = 34 * f;
      cartLight.intensity = 10 * (0.94 + 0.04 * Math.sin(t * 6.7) + 0.02 * Math.sin(t * 15.1));
      for (const m of flameParts) {
        const k = 0.85 + 0.2 * Math.sin(t * 11 + m.userData.phase) + 0.1 * Math.sin(t * 27 + m.userData.phase * 2);
        m.scale.set(1 + 0.08 * Math.sin(t * 13 + m.userData.phase), k, 1 + 0.08 * Math.cos(t * 12 + m.userData.phase));
        m.position.y = (m.userData.h * k) / 2;
        m.rotation.y = t * 0.6 + m.userData.phase;
      }
    },
  };
}

export { outsideBy };
