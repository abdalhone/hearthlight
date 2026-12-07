// The 3D characters' library (proto/DESIGN.md §5a.1): parses the bundled glTF files once (five
// KayKit bodies, one shared animation library for their rig, the cur), and makes a posable copy
// of a body for each look: its own pieces shown or hidden, its atlas repainted, extras attached.
//
//   const lib = createLibrary(buffers)       buffers: { knight, barbarian, mage, rogue, rogue_hooded, anims, cur } (Uint8Array)
//   await lib.ready                          parsed (rejects if WebGL-side parsing failed)
//   lib.instance(spec, lookId) -> { model, height, bones, material, mixer, clips, extras, blade }
//   lib.clip(name) / lib.clipNames()
//
// Nothing here reads the game: actor.js wraps an instance behind the Billboard's interface.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { OPTIONAL } from './looks3d.js';
import { UPPER } from './clips.js';
import { buildExtras } from './extras.js';

const BODY_KEYS = ['knight', 'barbarian', 'mage', 'rogue', 'rogue_hooded', 'cur'];

function toArrayBuffer(u8) {
  if (u8 instanceof ArrayBuffer) return u8;
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
}

// Repaint swatch cells of an 8x4 gradient atlas, keeping each pixel's brightness relative to its
// cell's mean (pure on RGBA bytes: tested).
export function recolourAtlas(data, w, h, recolour, { cols = 8, rows = 4, whole = null } = {}) {
  const cw = w / cols;
  const ch = h / rows;
  const paint = (x0, y0, x1, y1, hex) => {
    const c = new THREE.Color(hex);
    const tr = Math.round(c.r * 255);
    const tg = Math.round(c.g * 255);
    const tb = Math.round(c.b * 255);
    let sum = 0;
    let n = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        n++;
      }
    const mean = Math.max(1, sum / Math.max(1, n));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        const k = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / mean;
        data[i] = Math.min(255, Math.round(tr * k));
        data[i + 1] = Math.min(255, Math.round(tg * k));
        data[i + 2] = Math.min(255, Math.round(tb * k));
      }
  };
  if (whole) paint(0, 0, w, h, whole);
  for (const [cell, hex] of Object.entries(recolour || {})) {
    const [cx, cy] = cell.split(',').map(Number);
    paint(Math.round(cx * cw), Math.round(cy * ch), Math.round((cx + 1) * cw), Math.round((cy + 1) * ch), hex);
  }
  return data;
}

function canvasFor(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return null;
}

export function createLibrary(buffers) {
  const bodies = {};
  const clips = new Map();
  const atlases = new Map(); // lookId -> texture
  const lib = {
    bodies,
    ready: null,
    loaded: false,
    clip: (name) => clips.get(name) || null,
    clipNames: () => [...clips.keys()],
    instance,
  };

  lib.ready = (async () => {
    const loader = new GLTFLoader();
    const parse = (u8) => loader.parseAsync(toArrayBuffer(u8), '');
    const anims = await parse(buffers.anims);
    for (const c of anims.animations) {
      clips.set(c.name, c);
      // an upper-body copy (a guard held while walking)
      const upper = c.tracks.filter((t) => UPPER.includes(t.name.split('.')[0]));
      if (upper.length) clips.set(`${c.name}#upper`, new THREE.AnimationClip(`${c.name}#upper`, c.duration, upper));
    }
    for (const key of BODY_KEYS) {
      if (!buffers[key]) continue;
      const g = await parse(buffers[key]);
      const scene = g.scene;
      let map = null;
      const optional = new Set(OPTIONAL[key] || []);
      const box = new THREE.Box3();
      scene.updateMatrixWorld(true);
      scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = false;
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); // the sample fox has none
        if (!map && o.material?.map) map = o.material.map;
        if (o.isSkinnedMesh) {
          // the body's height: its skinned pieces as the bones place them (quantised geometry keeps
          // its scale in the bind matrices, so the raw positions say nothing of size)
          o.computeBoundingBox();
          box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld));
        }
      });
      if (key === 'cur') for (const c of g.animations) clips.set(`cur:${c.name}`, c);
      bodies[key] = { scene, map, height: Math.max(0.1, box.max.y - Math.min(0, box.min.y)), optional };
    }
    lib.loaded = true;
    return lib;
  })();

  function atlasFor(body, spec, lookId) {
    const key = `${lookId}|${body.map?.uuid || 'none'}`;
    if (atlases.has(key)) return atlases.get(key);
    let tex = body.map;
    const img = body.map?.image;
    const w = img?.width || 0;
    const h = img?.height || 0;
    if ((spec.recolour || spec.tintWhole) && img && w && h) {
      const c = canvasFor(w, h);
      const ctx = c?.getContext?.('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const id = ctx.getImageData(0, 0, w, h);
        if (spec.body === 'cur') recolourAtlas(id.data, w, h, null, { whole: spec.tintWhole || '#3a3230' });
        else recolourAtlas(id.data, w, h, spec.recolour);
        ctx.putImageData(id, 0, 0);
        tex = new THREE.CanvasTexture(c);
        tex.flipY = body.map.flipY;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.needsUpdate = true;
      }
    }
    atlases.set(key, tex);
    return tex;
  }

  function instance(spec, lookId = 'look') {
    const body = bodies[spec.body];
    if (!body) return null;
    const model = cloneSkinned(body.scene);
    model.name = `actor3d:${lookId}`;
    const map = atlasFor(body, spec.body === 'cur' ? { ...spec, tintWhole: spec.tintWhole || '#7a5440' } : spec, lookId);
    const material = new THREE.MeshLambertMaterial({ map, flatShading: false });
    material.name = `actor:${lookId}`;
    const show = new Set(spec.show || []);
    const byName = new Map();
    const bones = {};
    model.traverse((o) => {
      if (o.name) byName.set(o.name, o);
      if (o.isBone) bones[o.name] = o;
      if (o.isMesh) {
        o.material = material;
        o.frustumCulled = false; // a skinned body's box is its bind pose; it is one draw anyway
        o.castShadow = false;
        o.receiveShadow = false;
        if (body.optional.has(o.name)) o.visible = show.has(o.name);
      }
    });
    // (each piece keeps its own Skeleton: quantisation put each piece's scale into its own
    // inverse bind matrices, so they cannot share one; Actor3D.dispose frees their bone textures)
    const find = (n) => byName.get(n) || null;
    const named = {
      head: bones.head,
      chest: bones.chest,
      spine: bones.spine,
      hips: bones.hips,
      handslotr: bones.handslotr,
      handslotl: bones.handslotl,
    };
    const extras = { meshes: [], glint: [], blade: null, tip: null };
    for (const kind of spec.extras || []) {
      const r = buildExtras(kind, { bones: named, model, material, find, boneByName: (n) => bones[n] || null });
      extras.meshes.push(...r.meshes);
      extras.glint.push(...r.glint);
      if (r.blade) extras.blade = r.blade;
      if (r.tip) extras.tip = r.tip;
    }
    const blade = extras.blade || (spec.blade ? find(spec.blade) : null);
    const scale = spec.height / body.height;
    model.scale.setScalar(scale);
    const mixer = new THREE.AnimationMixer(model);
    return { model, height: spec.height, scale, bones: named, allBones: bones, material, mixer, extras, blade, find, body: spec.body, library: lib };
  }

  return lib;
}
