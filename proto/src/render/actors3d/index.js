// The 3D actors' switch (proto/DESIGN.md §5a): whether characters are drawn as 3D bodies or as
// the flat billboards (the fallback), and the one place that makes either.
//
//   start3d({ assets, quality })   at boot: parse the bundled models (async; billboards until ready)
//   make(look, opts) -> Actor3D | null    a 3D body for this look, when ready (else null: billboard)
//   status() -> 'off' | 'loading' | 'ready' | 'failed'
//   onReady(fn)                    called once the library is ready (the view swaps its billboards)
//
// The models come from the page (scripts/build_proto.mjs puts the optimised glTF files in a
// script before the game: window.__THORNWOOD_ASSETS__ = { knight: '<base64>', … }), so the game's
// modules stay importable in Node and the bundle without them still runs (as billboards).
// `?quality=low` keeps the billboards.

import { createLibrary } from './library.js';
import { spec3dFor } from './looks3d.js';
import { Actor3D } from './actor.js';

let lib = null;
let state = 'off';
let failure = null;
const waiters = new Set();

function decode(b64) {
  if (b64 instanceof Uint8Array) return b64;
  if (typeof b64 !== 'string') return null;
  if (typeof atob === 'function') {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export function pageAssets() {
  return typeof globalThis !== 'undefined' ? globalThis.__THORNWOOD_ASSETS__ || null : null;
}

export function start3d({ assets = pageAssets(), quality = 'auto' } = {}) {
  if (lib || state === 'failed') return lib?.ready || Promise.resolve(null);
  if (quality === 'low' || !assets || !assets.anims) {
    state = 'off';
    return Promise.resolve(null);
  }
  const buffers = {};
  for (const [k, v] of Object.entries(assets)) buffers[k] = decode(v);
  state = 'loading';
  lib = createLibrary(buffers);
  return lib.ready.then(
    () => {
      state = 'ready';
      for (const fn of [...waiters]) {
        try {
          fn();
        } catch (err) {
          console.error('[actors3d] onReady', err);
        }
      }
      waiters.clear();
      return lib;
    },
    (err) => {
      state = 'failed';
      failure = String(err?.message || err);
      console.error('[actors3d] the 3D characters could not load; billboards instead:', err);
      lib = null;
      return null;
    },
  );
}

export const status = () => state;
export const failureMessage = () => failure;
export const library = () => (state === 'ready' ? lib : null);

export function onReady(fn) {
  if (state === 'ready') {
    fn();
    return () => {};
  }
  waiters.add(fn);
  return () => waiters.delete(fn);
}

export function make(look, opts = {}) {
  if (state !== 'ready' || !lib) return null;
  const spec = spec3dFor(look);
  if (!spec) return null;
  const inst = lib.instance(spec, look?.id || spec.body);
  if (!inst) return null;
  return new Actor3D(look, spec, inst, opts);
}

// Tests: put a parsed library in (Node has no page assets).
export function _setLibrary(l) {
  lib = l;
  state = l ? 'ready' : 'off';
}
