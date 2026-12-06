// The WebGL renderer, the scene and the camera object (proto/DESIGN.md §4). BASE owns this file;
// WORLD sets the place's light, fog and sky through the scene it gets (world/index.js).
//
//   const r = createRenderer(container);     // throws WebGLUnavailable when there is no WebGL
//   r.renderer, r.scene, r.camera, r.canvas
//   r.resize()                               // also runs by itself on window / container resize
//   r.onResize(fn)                           // fn(width, height) in CSS px
//   r.render()                               // scene + camera
//   r.info()                                 // { calls, triangles, textures, geometries, w, h, pixelRatio }
//   r.dispose()
//
// Resize-safe: the canvas fills its container by CSS; the drawing buffer follows the
// container's size (ResizeObserver, window resize) times a pixel ratio capped at MAX_DPR, so a
// 4K screen does not draw 4x the pixels of the art's worth.

import * as THREE from 'three';

export const MAX_DPR = 1.5;
export const FOV = 45;

export class WebGLUnavailable extends Error {
  constructor(msg = 'WebGL is not available') {
    super(msg);
    this.name = 'WebGLUnavailable';
  }
}

export function createRenderer(container, { maxDpr = MAX_DPR, antialias = true } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
  } catch (err) {
    throw new WebGLUnavailable(err?.message || String(err));
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x1b1c33, 1);
  const canvas = renderer.domElement;
  canvas.className = 'tw-canvas';
  canvas.tabIndex = 0; // keyboard focus lands on the game, not on a HUD button
  canvas.setAttribute('aria-label', 'Thornwood Edge');
  container.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 400);
  const subs = new Set();
  let w = 0;
  let h = 0;

  function resize() {
    const rect = container.getBoundingClientRect();
    const nw = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    const nh = Math.max(1, Math.round(rect.height || window.innerHeight || 1));
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    if (nw === w && nh === h && renderer.getPixelRatio() === dpr) return;
    w = nw;
    h = nh;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false); // CSS size stays 100% (styles/base.css)
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    for (const fn of [...subs]) {
      try {
        fn(w, h);
      } catch (err) {
        console.error('[renderer] resize listener', err);
      }
    }
  }

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(container);
  }
  window.addEventListener('resize', resize);
  resize();

  return {
    THREE,
    renderer,
    scene,
    camera,
    canvas,
    get width() {
      return w;
    },
    get height() {
      return h;
    },
    resize,
    onResize(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    render() {
      renderer.render(scene, camera);
    },
    info() {
      const i = renderer.info;
      return {
        calls: i.render.calls,
        triangles: i.render.triangles,
        textures: i.memory.textures,
        geometries: i.memory.geometries,
        w,
        h,
        pixelRatio: renderer.getPixelRatio(),
      };
    },
    dispose() {
      ro?.disconnect();
      window.removeEventListener('resize', resize);
      subs.clear();
      renderer.dispose();
      canvas.remove();
    },
  };
}
