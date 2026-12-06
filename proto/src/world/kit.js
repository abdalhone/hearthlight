// WORLD's mesh kit: low-poly pieces merged into a few big vertex-coloured meshes (one draw call
// each), and the materials every world mesh shares (proto/DESIGN.md §6).
//
//   const k = new Kit();
//   k.add(new THREE.BoxGeometry(1, 2, 1), { color: '#7a5a40', at: [x, y, z], rot: [0, a, 0], jitter: 0.08 });
//   const geo = k.geometry();                    // non-indexed, position + normal + color (+ aSway)
//   litMaterial({ fade, sway })                  // flat-shaded Lambert with vertex colours
//   glowMaterial({ fade })                       // unlit (windows, lantern cores, glowing caps)
//   WORLD_UNIFORMS                               // uTime, uWind, uEye, uFocus, uFadeR (set per frame)
//
// Two shader touches, shared by every world material:
//   sway  tree crowns, bushes and grass move in the wind (per-vertex aSway, phase by position)
//   fade  whatever stands between the camera and the player (a cottage wall, a tree's crown)
//         dissolves in a dither around the line of sight, and anything right in front of the lens
//         too, so the flat characters are never hidden and the camera never looks through leaves.

import * as THREE from 'three';

export const WORLD_UNIFORMS = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  uEye: { value: new THREE.Vector3(0, 5, -8) },
  uFocus: { value: new THREE.Vector3(0, 1, 0) },
  uFadeR: { value: 2.0 },
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _c2 = new THREE.Color();

// A tiny deterministic hash in [0, 1) (face jitter).
export function hash01(a, b = 0) {
  let h = (Math.imul(a | 0, 2654435761) ^ Math.imul((b | 0) + 0x9e37, 1597334677)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export function matrixOf({ at = [0, 0, 0], rot = [0, 0, 0], scale = 1 } = {}) {
  _p.set(at[0], at[1], at[2]);
  _q.setFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ'));
  if (typeof scale === 'number') _s.set(scale, scale, scale);
  else _s.set(scale[0], scale[1], scale[2]);
  return _m.compose(_p, _q, _s);
}

export class Kit {
  constructor({ sway = false } = {}) {
    this.pos = [];
    this.col = [];
    this.sway = sway ? [] : null;
    this.faces = 0;
  }
  // Add a geometry. color: a CSS colour or (x, y, z, faceIndex) => colour; jitter: per-face
  // lightness spread; shade: [bottom, top] multipliers along y in the piece's own space;
  // sway: (localY) => amplitude in metres (the wind), or a number.
  add(geo, { color = '#888', at, rot, scale, matrix = null, jitter = 0.06, shade = null, sway = 0, seed = 0 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const p = g.attributes.position.array;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < p.length; i += 3) {
      minY = Math.min(minY, p[i]);
      maxY = Math.max(maxY, p[i]);
    }
    const local = p.slice();
    g.applyMatrix4(matrix || matrixOf({ at, rot, scale }));
    const q = g.attributes.position.array;
    const span = maxY - minY || 1;
    for (let v = 0; v < q.length / 3; v += 3) {
      const face = this.faces++;
      const ly = (local[v * 3 + 1] + local[v * 3 + 4] + local[v * 3 + 7]) / 3;
      if (typeof color === 'function') {
        // the face's centre (world) and its normal in the piece's own space
        const ax = local[v * 3 + 3] - local[v * 3];
        const ay = local[v * 3 + 4] - local[v * 3 + 1];
        const az = local[v * 3 + 5] - local[v * 3 + 2];
        const bx = local[v * 3 + 6] - local[v * 3];
        const by = local[v * 3 + 7] - local[v * 3 + 1];
        const bz = local[v * 3 + 8] - local[v * 3 + 2];
        let nx = ay * bz - az * by;
        let ny = az * bx - ax * bz;
        let nz = ax * by - ay * bx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        const cx = (q[v * 3] + q[v * 3 + 3] + q[v * 3 + 6]) / 3;
        const cy = (q[v * 3 + 1] + q[v * 3 + 4] + q[v * 3 + 7]) / 3;
        const cz = (q[v * 3 + 2] + q[v * 3 + 5] + q[v * 3 + 8]) / 3;
        _c.set(color(cx, cy, cz, face, nx, ny, nz, ly));
      } else _c.set(color);
      let k = 1 + (hash01(face, seed) - 0.5) * 2 * jitter;
      if (shade) k *= shade[0] + (shade[1] - shade[0]) * ((ly - minY) / span);
      for (let j = 0; j < 3; j++) {
        const o = (v + j) * 3;
        this.pos.push(q[o], q[o + 1], q[o + 2]);
        this.col.push(_c.r * k, _c.g * k, _c.b * k);
        if (this.sway) {
          const lyv = local[o + 1];
          this.sway.push(typeof sway === 'function' ? sway(lyv, minY, maxY) : sway);
        }
      }
    }
    g.dispose();
    return this;
  }
  get vertexCount() {
    return this.pos.length / 3;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.sway) g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// Mix two CSS colours (t 0..1) into a hex string (palette helpers).
export function mix(a, b, t) {
  _c.set(a);
  _c2.set(b);
  return '#' + _c.lerp(_c2, t).getHexString();
}

// ---------------------------------------------------------------- shared shader touches

const FADE_PARS = /* glsl */ `
uniform vec3 uEye;
uniform vec3 uFocus;
uniform float uFadeR;
varying vec3 vTwWorld;
// a 4x4 ordered-dither threshold (Bayer) in 0..1: 2x2 Bayer of the low bits, then the high bits
float twBayer(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  vec2 lo = mod(q, 2.0);
  vec2 hi = floor(q * 0.5);
  float m = 4.0 * mod(2.0 * lo.x + 3.0 * lo.y, 4.0) + mod(2.0 * hi.x + 3.0 * hi.y, 4.0);
  return (m + 0.5) / 16.0;
}`;
const FADE_MAIN = /* glsl */ `
  {
    vec3 twAB = uFocus - uEye;
    vec3 twAP = vTwWorld - uEye;
    float twT = clamp(dot(twAP, twAB) / max(dot(twAB, twAB), 1e-4), 0.0, 1.0);
    float twD = length(twAP - twAB * twT);
    float twFade = (1.0 - smoothstep(uFadeR * 0.5, uFadeR, twD)) * step(twT, 0.94) * step(0.03, twT);
    twFade = max(twFade, 1.0 - smoothstep(2.0, 5.0, length(twAP)));
    // 1.07: a fully faded surface is fully gone (no leftover grid of dots)
    if (twFade > 0.0 && twFade * 1.07 > twBayer(gl_FragCoord.xy)) discard;
  }`;
const VERT_PARS = /* glsl */ `
uniform float uTime;
uniform float uWind;
varying vec3 vTwWorld;
#ifdef TW_SWAY
attribute float aSway;
#endif`;
const VERT_SWAY = /* glsl */ `
  #ifdef TW_SWAY
  {
    vec4 twO = vec4(0.0, 0.0, 0.0, 1.0);
    #ifdef USE_INSTANCING
    twO = instanceMatrix * twO;
    #endif
    float twPh = twO.x * 0.37 + twO.z * 0.23;
    float twA = aSway * uWind;
    transformed.x += sin(uTime * 1.35 + twPh) * twA;
    transformed.z += cos(uTime * 1.05 + twPh * 1.3) * twA * 0.6;
  }
  #endif`;
const VERT_WORLD = /* glsl */ `
  {
    vec4 twW = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
    twW = instanceMatrix * twW;
    #endif
    vTwWorld = (modelMatrix * twW).xyz;
  }`;

export function patchWorldShader(material, { fade = true, sway = false, key = 'lit' } = {}) {
  material.defines = { ...(material.defines || {}) };
  if (fade) material.defines.TW_FADE = '';
  if (sway) material.defines.TW_SWAY = '';
  material.onBeforeCompile = (shader) => {
    for (const k of Object.keys(WORLD_UNIFORMS)) shader.uniforms[k] = WORLD_UNIFORMS[k];
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_SWAY}\n${VERT_WORLD}`);
    if (fade)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FADE_PARS}`).replace('void main() {', `void main() {\n#ifdef TW_FADE\n${FADE_MAIN}\n#endif`);
  };
  material.customProgramCacheKey = () => `tw-world-${key}-${fade ? 'f' : ''}${sway ? 's' : ''}`;
  return material;
}

export function litMaterial({ fade = true, sway = false, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side });
  return patchWorldShader(m, { fade, sway, key: 'lit' });
}

export function glowMaterial({ fade = true, sway = false } = {}) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  return patchWorldShader(m, { fade, sway, key: 'glow' });
}

// A soft round spot (glows, light pools): an RGBA DataTexture made in JS (no canvas, so Node can
// build it too). Linear falloff to the edge, brighter core.
export function softSpotTexture(size = 64, power = 1.8) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
      const a = Math.pow(1 - d, power);
      const o = (y * size + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Dispose everything under an object (geometries, materials, their textures).
export function disposeTree(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose(); // its instance buffers
    if (o.isLight) o.dispose?.(); // a shadow-casting light's shadow map
    o.geometry?.dispose?.();
    if (o.material)
      for (const m of [].concat(o.material)) {
        for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) u.value.dispose();
        m.dispose?.();
      }
  });
}
