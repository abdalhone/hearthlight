// The sky and the light (proto/DESIGN.md §6): a dusk sky dome (deep indigo overhead, the last
// orange and pink where the sun went down in the west, a pale moon, a few stars), the fog it
// melts into, one warm low sun that casts the trees' long shadows, and a soft sky/ground fill.
// The shadow camera follows the player (snapped to its texels, so shadows never shimmer), and the
// shadow map is drawn only when it moves (the casters stand still).

import * as THREE from 'three';
import { PAL } from './palette.js';
import { hash01 } from './kit.js';

// The sun sits low in the west: +x is the screen's left when the camera looks north.
export const SUN_DIR = new THREE.Vector3(0.83, 0.4, 0.39).normalize();
export const MOON_DIR = new THREE.Vector3(-0.55, 0.55, 0.63).normalize();

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // always at the far plane
}`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHigh;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uFog;
uniform vec3 uGlow;
uniform vec3 uPink;
uniform vec3 uSun;
uniform vec3 uMoon;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float e = d.y;
  vec3 c = mix(uHorizon, uMid, smoothstep(0.02, 0.2, e));
  c = mix(c, uHigh, smoothstep(0.18, 0.5, e));
  c = mix(c, uZenith, smoothstep(0.45, 0.95, e));
  // the west still burns a little
  vec2 h = normalize(d.xz + 1e-5);
  float s = max(0.0, dot(h, normalize(uSun.xz)));
  float low = 1.0 - smoothstep(-0.02, 0.32, e);
  c = mix(c, uPink, pow(s, 2.0) * low * 0.55 * smoothstep(0.0, 0.12, e));
  c = mix(c, uGlow, pow(s, 6.0) * (1.0 - smoothstep(-0.03, 0.14, e)) * 0.9);
  // below the horizon (and just above it) the sky is the fog, so the far wood melts into it
  c = mix(uFog, c, smoothstep(-0.02, 0.07, e));
  // a pale moon with a crescent's shadow
  float m = dot(d, uMoon);
  float disc = smoothstep(0.99935, 0.99955, m);
  vec3 off = normalize(uMoon + vec3(0.012, 0.006, -0.008));
  float bite = smoothstep(0.99935, 0.99955, dot(d, off));
  c = mix(c, vec3(0.93, 0.92, 0.86), disc * (1.0 - bite * 0.85));
  c += vec3(0.08, 0.08, 0.12) * pow(max(0.0, m), 400.0);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const STAR_VERT = /* glsl */ `
uniform float uTime;
attribute float aPhase;
attribute float aSize;
varying float vA;
void main() {
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
  float e = normalize(position).y;
  vA = smoothstep(0.18, 0.55, e) * (0.65 + 0.35 * sin(uTime * (0.8 + aPhase) + aPhase * 30.0));
  gl_PointSize = aSize;
}`;
const STAR_FRAG = /* glsl */ `
varying float vA;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  gl_FragColor = vec4(vec3(0.86, 0.88, 1.0) * vA, 1.0);
  #include <colorspace_fragment>
}`;

export function buildSky({ quality = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'world:sky';
  const col = (c) => new THREE.Color(c);
  const uniforms = {
    uZenith: { value: col(PAL.zenith) },
    uHigh: { value: col(PAL.skyHigh) },
    uMid: { value: col(PAL.skyMid) },
    uHorizon: { value: col(PAL.horizon) },
    uFog: { value: col(PAL.fogEdge) },
    uGlow: { value: col(PAL.sunGlow) },
    uPink: { value: col(PAL.sunPink) },
    uSun: { value: SUN_DIR.clone() },
    uMoon: { value: MOON_DIR.clone() },
    uTime: { value: 0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 16),
    new THREE.ShaderMaterial({ uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true }),
  );
  dome.name = 'sky:dome';
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  const n = quality === 'low' ? 120 : 260;
  const pos = new Float32Array(n * 3);
  const phase = new Float32Array(n);
  const size = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = hash01(i, 201) * Math.PI * 2;
    const y = 0.2 + hash01(i, 203) * 0.8;
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 280, y * 280, Math.sin(a) * r * 280], i * 3);
    phase[i] = hash01(i, 205);
    size[i] = 1 + hash01(i, 207) * 1.6;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { uTime: uniforms.uTime }, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  stars.name = 'sky:stars';
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  group.add(stars);
  return { group, uniforms };
}

// The light: a soft sky/ground fill and the low sun with its shadows.
export function buildLights({ shadows = true, mapSize = 2048 } = {}) {
  const hemi = new THREE.HemisphereLight(PAL.hemiSky, PAL.hemiGround, 1.35);
  hemi.name = 'light:hemi';
  const sun = new THREE.DirectionalLight(PAL.sun, 2.4);
  sun.name = 'light:sun';
  sun.castShadow = shadows;
  const SPAN = 26;
  if (shadows) {
    sun.shadow.mapSize.set(mapSize, mapSize);
    const cam = sun.shadow.camera;
    cam.left = -SPAN;
    cam.right = SPAN;
    cam.top = SPAN;
    cam.bottom = -SPAN;
    cam.near = 1;
    cam.far = 150;
    cam.updateProjectionMatrix();
    sun.shadow.bias = -0.0009;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 1.6; // texels: a soft, narrow edge
  }
  // a cool moonlit fill from the other side, so the shadowed faces still have a shape
  const moon = new THREE.DirectionalLight(PAL.moon, 0.45);
  moon.name = 'light:moon';
  moon.position.copy(MOON_DIR).multiplyScalar(50);
  const texel = (SPAN * 2) / mapSize;
  const centre = new THREE.Vector3();
  const lightView = new THREE.Matrix4();
  const inv = new THREE.Matrix4();
  // Centre the shadow's square on a point, snapped to whole texels in the light's own frame. The
  // casters stand still (trees, cottages, props; the flat characters have their own round
  // shadows), so the shadow map is drawn again only when the square moves: it re-centres once the
  // point has wandered RECENTRE metres from its centre (SPAN leaves room for that), or on force.
  // Returns true when it moved (the caller then asks for a new shadow map).
  const RECENTRE = 3.5;
  const last = { x: Infinity, z: Infinity };
  function follow(p, force = false) {
    if (!force && Math.hypot(p.x - last.x, p.z - last.z) < RECENTRE) return false;
    last.x = p.x;
    last.z = p.z;
    lightView.lookAt(SUN_DIR, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
    inv.copy(lightView).invert();
    centre.set(p.x, 0, p.z).applyMatrix4(inv);
    centre.x = Math.round(centre.x / texel) * texel;
    centre.y = Math.round(centre.y / texel) * texel;
    centre.applyMatrix4(lightView);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(SUN_DIR, 70);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
    return true;
  }
  return { hemi, sun, moon, follow };
}
