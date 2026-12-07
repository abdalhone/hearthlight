// Billboards: Hearthlight's flat pixel characters standing in the 3D world (proto/DESIGN.md §5).
// Shared by every builder; the internals are BASE's (ask before changing them), the look of the
// world around them is WORLD's.
//
//   const bb = new Billboard(look);          // look: see sheets.js (humanoid or creature)
//   scene.add(bb.root);
//   bb.update({ x, y, z, facing, camYaw, camPitch, anim, elapsed, speed, fx });
//   bb.dispose();
//
// Each billboard turns to face the camera about the vertical axis and leans back by TILT of the
// camera's pitch (pivoting at the feet, so they never sink into the ground). It shows the painted
// direction (down/left/right/up) that matches its facing relative to the camera, and plays the
// anim's frames by its own clock (`elapsed` since the anim started). Textures: one canvas sheet
// per look, nearest filtering, no mipmaps, binary alpha (alpha test), an outer outline ring.
// A soft round shadow lies on the ground under each one.
//
// fx (all optional): flash 0..1 (mix toward flashColor, a hit), flashColor '#fff', tint '#rrggbb'
// (multiplies: dusk, poison), alpha 0..1, squash (scale y; x gets 1/squash^0.5), lean (radians,
// about the feet, + = toward its facing on screen), spin (radians, about the body's middle: a
// roll), lift (metres up: a hop, a knock-back), dir ('down'|'left'|'right'|'up': force a
// direction), hidden (true: not drawn), shadow (0..1 opacity multiplier).

import * as THREE from 'three';
import { paintSheet, lookKey, viewDir, frameAt, resolveAnim, cellRect, bodyHeightPx, CELL } from './sheets.js';

export const PX = 1 / 16; // metres per sprite pixel: a 32 px frame is 2 m, a grown-up ~1.5 m tall
export const TILT = 0.5; // share of the camera's pitch a billboard leans back
export const SHADOW_OPACITY = 0.42;

const sheets = new Map(); // lookKey -> { sheet, texture, heightPx }
let sharedPlane = null;
let shadowGeo = null;
let shadowMat = null;

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined' && typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// The sheet of a look, painted once and kept (a restart reuses it).
export function sheetFor(look) {
  const key = lookKey(look);
  let entry = sheets.get(key);
  if (entry) return entry;
  const sheet = paintSheet(look);
  const canvas = makeCanvas(sheet.w, sheet.h);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(sheet.w, sheet.h);
  img.data.set(sheet.data);
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  entry = { sheet, texture, heightPx: bodyHeightPx(sheet), canvas };
  sheets.set(key, entry);
  return entry;
}

export function preloadLooks(looks) {
  for (const l of looks) if (l) sheetFor(l);
}

export function sheetCount() {
  return sheets.size;
}

function plane() {
  if (sharedPlane) return sharedPlane;
  sharedPlane = new THREE.PlaneGeometry(CELL * PX, CELL * PX);
  return sharedPlane;
}

function shadowTexture() {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.75)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shadowParts() {
  if (!shadowGeo) {
    shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
  }
  if (!shadowMat) {
    shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture(),
      color: 0x07060f,
      transparent: true,
      opacity: SHADOW_OPACITY,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: true,
    });
  }
  return { geo: shadowGeo, mat: shadowMat };
}

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform vec4 uRect;
varying vec2 vUv;
void main() {
  vUv = uRect.xy + uv * uRect.zw;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D map;
uniform vec3 uTint;
uniform vec3 uFlashColor;
uniform float uFlash;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(map, vUv);
  if (c.a < 0.5) discard;
  vec3 col = mix(c.rgb * uTint, uFlashColor, uFlash);
  gl_FragColor = vec4(col, uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function makeMaterial(texture) {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uFlashColor: { value: new THREE.Color(1, 1, 1) },
      uFlash: { value: 0 },
      uAlpha: { value: 1 },
    },
  ]);
  uniforms.map = { value: texture };
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: true,
    side: THREE.DoubleSide,
  });
}

// World-wide tint for every billboard (WORLD sets the place's light on the sprites: dusk, fire).
export const globalTint = new THREE.Color(1, 1, 1);
// The light where a billboard stands (WORLD: a lantern's pool, the campfire): fn(x, z, out) sets
// `out` to a multiplier on top of globalTint. None set: globalTint alone.
let localLight = null;
export function setLocalLight(fn) {
  localLight = typeof fn === 'function' ? fn : null;
}
export const localLightFn = () => localLight;

// The 3D characters (render/actors3d, DESIGN §18) stand in for billboards once their models are
// ready: `new Billboard(look)` then returns a 3D body with the same interface (root, update,
// topOf, dispose, heightM), so callers that make their own (the Ledger's Foresight ghost) need
// not know. { sprite: true } always gives the flat sprite; { shadow: false } (no ground shadow)
// marks a ghost, drawn translucent and pale. None set, or `?quality=low`: billboards.
let actorFactory = null;
export function setActorFactory(fn) {
  actorFactory = typeof fn === 'function' ? fn : null;
}
const _l = new THREE.Color();

const _c = new THREE.Color();

export class Billboard {
  constructor(look, { shadow = true, sprite = false } = {}) {
    if (!sprite && actorFactory) {
      const a = actorFactory(look, { shadow, ghost: shadow === false });
      if (a) return a; // eslint-disable-line no-constructor-return
    }
    this.look = look;
    const entry = sheetFor(look);
    this.sheet = entry.sheet;
    this.scale = look.scale ?? 1;
    this.heightM = entry.heightPx * PX * this.scale; // feet to the top of the head
    this.root = new THREE.Group();
    this.root.name = `billboard:${look.id || look.key || look.kind}`;
    this.holder = new THREE.Group();
    this.holder.rotation.order = 'YXZ';
    this.leaner = new THREE.Group();
    this.pivot = new THREE.Group();
    this.material = makeMaterial(entry.texture);
    this.mesh = new THREE.Mesh(plane(), this.material);
    this.mesh.frustumCulled = false; // the root moves; a 2 m quad is cheaper to draw than to cull wrong
    // The plane's anchor (the feet pixel) sits at the origin of the leaner; the pivot (spin) at
    // the middle of the body.
    const ax = this.sheet.anchor.x;
    const ay = this.sheet.anchor.y;
    const mid = (entry.heightPx / 2) * PX;
    this.pivot.position.y = mid;
    this.mesh.position.set((CELL / 2 - ax) * PX, (ay - CELL / 2) * PX - mid, 0);
    this.pivot.add(this.mesh);
    this.leaner.add(this.pivot);
    this.holder.add(this.leaner);
    this.holder.scale.setScalar(this.scale);
    this.root.add(this.holder);
    if (shadow && look.shadow !== 0) {
      const { geo, mat } = shadowParts();
      this.shadow = new THREE.Mesh(geo, mat);
      const r = (look.shadow ?? (look.kind === 'creature' ? 0.36 : 0.42)) * this.scale;
      this.shadow.scale.set(r * 2, 1, r * 1.5);
      this.shadow.position.y = 0.015;
      this.shadow.renderOrder = -1;
      this.root.add(this.shadow);
    }
    this.dir = 'down';
    this.anim = 'idle';
    this.frame = 0;
    this._rectKey = '';
    this.update({});
  }

  // Everything is optional; missing values keep the last ones.
  update({ x, y, z, facing = 0, camYaw = 0, camPitch = 0.5, anim = this.anim, elapsed = 0, speed = 1, fx = null } = {}) {
    const f = fx || {};
    if (x !== undefined) this.root.position.set(x, (y || 0) + (f.lift || 0), z);
    this.root.visible = !f.hidden;
    if (f.hidden) return;
    // Face the camera (yaw), lean back by a share of its pitch.
    this.holder.rotation.set(-camPitch * TILT, camYaw + Math.PI, 0);
    // Direction frame and the anim's frame.
    const dir = f.dir || viewDir(facing, camYaw, this.dir);
    this.dir = dir;
    const name = resolveAnim(this.sheet.anims, anim);
    const spec = this.sheet.anims[name];
    this.anim = anim;
    this.frame = frameAt(spec, elapsed, speed);
    const key = `${name}|${dir}|${this.frame}`;
    if (key !== this._rectKey) {
      this._rectKey = key;
      const r = cellRect(this.sheet, this.frame, spec.row[dir]);
      this.material.uniforms.uRect.value.set(r[0], r[1], r[2], r[3]);
    }
    // Pose.
    const sq = f.squash ?? 1;
    this.leaner.scale.set(1 / Math.sqrt(Math.max(0.2, sq)), sq, 1);
    // A lean toward the facing reads on screen as a tilt to the left or right (none when it
    // faces toward or away from the camera: that lean would be along the line of sight).
    const side = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    this.leaner.rotation.z = -(f.lean || 0) * side;
    this.pivot.rotation.z = f.spin || 0;
    const u = this.material.uniforms;
    u.uFlash.value = Math.max(0, Math.min(1, f.flash || 0));
    if (f.flashColor) u.uFlashColor.value.set(f.flashColor);
    else u.uFlashColor.value.setRGB(1, 1, 1);
    if (f.tint) u.uTint.value.set(f.tint).multiply(globalTint);
    else u.uTint.value.copy(globalTint);
    if (localLight) {
      localLight(this.root.position.x, this.root.position.z, _l.setRGB(1, 1, 1));
      u.uTint.value.multiply(_l);
    }
    const alpha = f.alpha ?? 1;
    u.uAlpha.value = alpha;
    const transparent = alpha < 0.999;
    if (this.material.transparent !== transparent) {
      this.material.transparent = transparent;
      this.material.depthWrite = !transparent;
    }
    if (this.shadow) {
      this.shadow.position.y = 0.015 - (f.lift || 0);
      this.shadow.visible = (f.shadow ?? 1) > 0.02 && alpha > 0.1;
    }
  }

  // World position of the top of the head (health bars, pop-ups, speech).
  topOf(out = new THREE.Vector3()) {
    return out.set(this.root.position.x, this.root.position.y + this.heightM + 0.15, this.root.position.z);
  }

  dispose() {
    this.root.removeFromParent();
    this.material.dispose(); // the sheet's texture stays cached for the next one
  }
}

// Tests and checks: how many sheets and what colour the global tint is.
export function _debug() {
  return {
    sheets: sheets.size,
    tint: '#' + _c.copy(globalTint).getHexString(),
  };
}
