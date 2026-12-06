// What people made and left (proto/DESIGN.md §6): three cottages, the fence and its gate,
// lanterns, the peddler's cart, the well, the hunter's woodpile, a signpost, the fallen log, the
// goblin's den with travellers' bags, the campfire ring, boulders, and the old thorn tree.
// Everything is merged into one lit mesh and one glowing mesh (windows, lantern cores), so the
// whole village costs two draw calls (plus the shadow pass).

import * as THREE from 'three';
import { Kit, matrixOf, mix, litMaterial, glowMaterial, hash01 } from './kit.js';
import { PAL } from './palette.js';
import { COTTAGES, LANTERNS, CART, WELL, WOODPILE, DEN, FIRE, THORN_TREE, SOLIDS, FENCE_Z, GATE_HALF, VILLAGE, pathX } from './layout.js';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 8, open = false, t0 = 0, tl = Math.PI * 2) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open, t0, tl);
const cone = (r, h, s = 6) => new THREE.ConeGeometry(r, h, s);
const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
const dode = (r) => new THREE.DodecahedronGeometry(r, 0);

// Compose a parent matrix with a local placement.
const M = (parent, opts) => new THREE.Matrix4().copy(parent).multiply(matrixOf(opts));
const T = (x, y, z, ry = 0) => new THREE.Matrix4().copy(matrixOf({ at: [x, y, z], rot: [0, ry, 0] }));

// A rock with its corners pushed about (deterministic), flat-shaded.
export function rockGeometry(seed = 1, r = 0.6) {
  const d0 = dode(r);
  const g = d0.index ? d0.toNonIndexed() : d0;
  const p = g.attributes.position.array;
  const seen = new Map();
  for (let i = 0; i < p.length; i += 3) {
    const k = `${p[i].toFixed(3)},${p[i + 1].toFixed(3)},${p[i + 2].toFixed(3)}`;
    let f = seen.get(k);
    if (f == null) seen.set(k, (f = 0.78 + hash01(seen.size, seed) * 0.42));
    p[i] *= f;
    p[i + 1] *= f * 0.8;
    p[i + 2] *= f;
  }
  g.attributes.position.needsUpdate = true;
  return g;
}

function cottage(lit, glow, c, lights) {
  const P = T(c.x, 0, c.z, c.door);
  const { w, d, wall, roof } = c;
  const oh = 0.4;
  const stone = (x, y, z, n) => mix(PAL.stoneDark, PAL.stone, hash01(n, 5));
  // foundation and walls
  lit.add(box(w + 0.3, 0.32, d + 0.3), { color: stone, matrix: M(P, { at: [0, 0.16, 0] }), jitter: 0.1 });
  lit.add(box(w, wall, d), { color: c.plaster, matrix: M(P, { at: [0, 0.3 + wall / 2, 0] }), jitter: 0.04, shade: [0.82, 1.04] });
  // half-timbering: corner posts, a belt beam, braces on the sides
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) lit.add(box(0.18, wall + 0.05, 0.18), { color: PAL.timber, matrix: M(P, { at: [(sx * w) / 2, 0.3 + wall / 2, (sz * d) / 2] }) });
  for (const sz of [-1, 1]) lit.add(box(w + 0.06, 0.14, 0.08), { color: PAL.timber, matrix: M(P, { at: [0, 0.3 + wall * 0.62, (sz * d) / 2 + 0.02 * sz] }) });
  for (const sx of [-1, 1]) {
    lit.add(box(0.08, 0.14, d + 0.06), { color: PAL.timber, matrix: M(P, { at: [(sx * w) / 2 + 0.02 * sx, 0.3 + wall * 0.62, 0] }) });
    lit.add(box(0.07, 0.12, Math.hypot(d * 0.42, wall * 0.5)), { color: PAL.timber, matrix: M(P, { at: [(sx * w) / 2 + 0.03 * sx, 0.3 + wall * 0.32, -d * 0.2], rot: [Math.atan2(wall * 0.5, d * 0.42), 0, 0] }) });
  }
  // the roof: two slabs meeting at the ridge (ridge along the width), gables, a chimney
  const run = d / 2 + oh;
  const slope = Math.hypot(run, roof);
  const ang = Math.atan2(roof, run);
  const roofCol = c.roofKind === 'slate' ? PAL.slate : PAL.thatch;
  const roofDark = c.roofKind === 'slate' ? mix(PAL.slate, '#2a2a3a', 0.4) : PAL.thatchDark;
  const top = 0.3 + wall;
  for (const sz of [-1, 1]) {
    lit.add(box(w + oh * 2, 0.24, slope), {
      color: (x, y, z, f, nx, ny) => (ny > 0.5 ? roofCol : roofDark),
      matrix: M(P, { at: [0, top + roof / 2, (sz * run) / 2], rot: [sz * ang, 0, 0] }),
      jitter: 0.1,
    });
  }
  lit.add(box(w + oh * 2 + 0.1, 0.22, 0.3), { color: roofDark, matrix: M(P, { at: [0, top + roof + 0.02, 0] }) }); // ridge
  const gable = new THREE.BufferGeometry();
  gable.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -d / 2, 0, 0, d / 2, 0, roof, 0], 3));
  for (const sx of [-1, 1]) {
    const g2 = gable.clone();
    if (sx < 0) {
      // face outward on both sides
      const a = g2.attributes.position.array;
      [a[0], a[1], a[2], a[3], a[4], a[5]] = [a[3], a[4], a[5], a[0], a[1], a[2]];
    }
    lit.add(g2, { color: c.plaster, matrix: M(P, { at: [(sx * w) / 2, top, 0] }), jitter: 0.02 });
  }
  lit.add(box(0.6, 1.7, 0.6), { color: stone, matrix: M(P, { at: [w * 0.28, top + roof * 0.55, -d * 0.18] }), jitter: 0.12 });
  lit.add(box(0.72, 0.14, 0.72), { color: PAL.stoneDark, matrix: M(P, { at: [w * 0.28, top + roof * 0.55 + 0.85, -d * 0.18] }) });
  // the door, its step, and a lamp beside it (lit by the layout's LANTERNS)
  const doorX = -w * 0.12;
  lit.add(box(1.0, 1.85, 0.1), { color: PAL.timber, matrix: M(P, { at: [doorX, 0.3 + 0.92, d / 2 + 0.03] }) });
  lit.add(box(0.82, 1.7, 0.06), { color: PAL.woodDark, matrix: M(P, { at: [doorX, 0.3 + 0.86, d / 2 + 0.08] }), jitter: 0.12 });
  lit.add(box(1.2, 0.18, 0.6), { color: PAL.stone, matrix: M(P, { at: [doorX, 0.09, d / 2 + 0.4] }) });
  // windows: warm light inside a dark frame with a cross
  const win = (lx, ly, lz, ry) => {
    const W = M(P, { at: [lx, ly, lz], rot: [0, ry, 0] });
    glow.add(box(0.66, 0.58, 0.05), { color: (x, y) => mix(PAL.windowDeep, PAL.window, 0.5 + (y - ly) * 0.8), matrix: W, jitter: 0.05 });
    lit.add(box(0.82, 0.1, 0.1), { color: PAL.timber, matrix: new THREE.Matrix4().copy(W).multiply(matrixOf({ at: [0, 0.34, 0.03] })) });
    lit.add(box(0.82, 0.1, 0.1), { color: PAL.timber, matrix: new THREE.Matrix4().copy(W).multiply(matrixOf({ at: [0, -0.34, 0.03] })) });
    lit.add(box(0.1, 0.66, 0.1), { color: PAL.timber, matrix: new THREE.Matrix4().copy(W).multiply(matrixOf({ at: [0.37, 0, 0.03] })) });
    lit.add(box(0.1, 0.66, 0.1), { color: PAL.timber, matrix: new THREE.Matrix4().copy(W).multiply(matrixOf({ at: [-0.37, 0, 0.03] })) });
    lit.add(box(0.05, 0.6, 0.06), { color: PAL.timber, matrix: new THREE.Matrix4().copy(W).multiply(matrixOf({ at: [0, 0, 0.04] })) });
    lit.add(box(0.66, 0.05, 0.06), { color: PAL.timber, matrix: new THREE.Matrix4().copy(W).multiply(matrixOf({ at: [0, 0, 0.04] })) });
    // a window box with flowers under the front ones
    if (ry === 0) {
      lit.add(box(0.8, 0.16, 0.22), { color: PAL.woodPale, matrix: new THREE.Matrix4().copy(W).multiply(matrixOf({ at: [0, -0.45, 0.12] })) });
      for (let i = 0; i < 4; i++) lit.add(ico(0.07), { color: ['#e8c8f0', '#f4e08a', '#f2a0a8', '#ffffff'][i], matrix: new THREE.Matrix4().copy(W).multiply(matrixOf({ at: [-0.27 + i * 0.18, -0.33, 0.14] })) });
    }
  };
  const wy = 0.3 + wall * 0.5;
  win(w * 0.26, wy, d / 2 + 0.02, 0);
  win(-w * 0.38, wy, d / 2 + 0.02, 0);
  win(w / 2 + 0.02, wy, 0, Math.PI / 2);
  win(-w / 2 - 0.02, wy, 0, -Math.PI / 2);
  win(0, wy, -d / 2 - 0.02, Math.PI);
  // the glow a window throws on the ground in front of it
  const front = new THREE.Vector3(0, 0, d / 2 + 1.1).applyMatrix4(P);
  lights.push({ x: front.x, y: 0.05, z: front.z, kind: 'window', pool: 1.6, glow: 0 });
}

function lantern(lit, glow, l, lights) {
  const h = l.kind === 'gate' ? 1.95 : l.kind === 'door' ? 2.1 : l.kind === 'cart' ? 2.35 : 2.25;
  const P = T(l.x, 0, l.z, hash01(Math.round(l.x * 10), 3) * 6.28);
  if (l.kind === 'post') {
    lit.add(box(0.36, 0.24, 0.36), { color: PAL.stoneDark, matrix: M(P, { at: [0, 0.12, 0] }) });
    lit.add(box(0.12, 2.5, 0.12), { color: PAL.woodDark, matrix: M(P, { at: [0, 1.25, 0] }) });
    lit.add(box(0.6, 0.07, 0.07), { color: PAL.woodDark, matrix: M(P, { at: [0.26, 2.45, 0] }) });
  } else if (l.kind === 'cart') {
    lit.add(box(0.08, 2.6, 0.08), { color: PAL.woodDark, matrix: M(P, { at: [0, 1.3, 0] }) });
  } else if (l.kind === 'door') {
    lit.add(box(0.06, 0.06, 0.4), { color: PAL.timber, matrix: M(P, { at: [0, h + 0.25, 0] }) });
  }
  const lx = l.kind === 'post' ? 0.5 : 0;
  const ly = l.kind === 'post' ? 2.12 : h;
  lit.add(box(0.26, 0.05, 0.26), { color: PAL.timber, matrix: M(P, { at: [lx, ly + 0.2, 0] }) });
  lit.add(box(0.26, 0.05, 0.26), { color: PAL.timber, matrix: M(P, { at: [lx, ly - 0.17, 0] }) });
  lit.add(cone(0.2, 0.16, 4), { color: PAL.timber, matrix: M(P, { at: [lx, ly + 0.3, 0], rot: [0, Math.PI / 4, 0] }) });
  glow.add(box(0.17, 0.3, 0.17), { color: PAL.lantern, matrix: M(P, { at: [lx, ly, 0] }), jitter: 0.02 });
  const at = new THREE.Vector3(lx, ly, 0).applyMatrix4(P);
  lights.push({ x: at.x, y: at.y, z: at.z, kind: l.kind, pool: l.kind === 'cart' ? 3.4 : 2.6, glow: 1 });
}

function fence(lit) {
  const gx = pathX(FENCE_Z);
  const runs = [
    [VILLAGE.minX - 0.5, gx - GATE_HALF],
    [gx + GATE_HALF, VILLAGE.maxX + 0.5],
  ];
  let n = 0;
  for (const [a, b] of runs) {
    const posts = Math.max(2, Math.round((b - a) / 2) + 1);
    const step = (b - a) / (posts - 1);
    for (let i = 0; i < posts; i++) {
      const x = a + i * step;
      const gate = (i === posts - 1 && a < gx) || (i === 0 && a > gx);
      const hh = gate ? 1.7 : 1.15;
      const tilt = gate ? 0 : (hash01(n++, 41) - 0.5) * 0.12;
      lit.add(box(gate ? 0.22 : 0.15, hh, gate ? 0.22 : 0.15), { color: PAL.wood, matrix: matrixOf({ at: [x, hh / 2, FENCE_Z], rot: [tilt, 0, tilt * 0.6] }), jitter: 0.1 });
      if (!gate) lit.add(cone(0.11, 0.14, 4), { color: PAL.woodDark, matrix: matrixOf({ at: [x, hh + 0.07, FENCE_Z], rot: [0, Math.PI / 4, 0] }) });
      if (i > 0) {
        for (const ry of [0.42, 0.85]) lit.add(box(step + 0.1, 0.09, 0.06), { color: (x2, y2, z2, f) => mix(PAL.wood, PAL.woodPale, hash01(f, 43) * 0.5), matrix: matrixOf({ at: [x - step / 2, ry, FENCE_Z + 0.05], rot: [0, 0, (hash01(n++, 47) - 0.5) * 0.06] }), jitter: 0.08 });
      }
    }
  }
  // the gate's two leaves, swung open toward the forest
  for (const side of [-1, 1]) {
    const hx = gx + side * GATE_HALF;
    const ang = side * -1.25;
    const P = T(hx, 0, FENCE_Z, ang);
    for (const ry of [0.35, 0.95]) lit.add(box(0.08, 0.1, GATE_HALF * 0.9), { color: PAL.woodPale, matrix: M(P, { at: [0, ry, (GATE_HALF * 0.9) / 2 + 0.1] }) });
    for (let k = 0; k < 4; k++) lit.add(box(0.07, 1.1, 0.16), { color: PAL.wood, matrix: M(P, { at: [0, 0.62, 0.3 + k * 0.6] }), jitter: 0.12 });
  }
}

function cart(lit) {
  const P = T(CART.x, 0, CART.z, 0);
  // bed, sides, wheels, shafts
  lit.add(box(1.8, 0.16, 3.0), { color: PAL.woodPale, matrix: M(P, { at: [0, 0.82, 0] }) });
  for (const sx of [-1, 1]) lit.add(box(0.1, 0.42, 3.0), { color: PAL.wood, matrix: M(P, { at: [sx * 0.9, 1.08, 0] }), jitter: 0.1 });
  lit.add(box(1.8, 0.42, 0.1), { color: PAL.wood, matrix: M(P, { at: [0, 1.08, 1.5] }) });
  for (const sx of [-1, 1]) {
    lit.add(cyl(0.58, 0.58, 0.12, 10), { color: PAL.woodDark, matrix: M(P, { at: [sx * 1.0, 0.58, 0.2], rot: [0, 0, Math.PI / 2] }) });
    lit.add(cyl(0.12, 0.12, 0.2, 6), { color: PAL.stoneDark, matrix: M(P, { at: [sx * 1.04, 0.58, 0.2], rot: [0, 0, Math.PI / 2] }) });
    lit.add(box(0.08, 0.08, 1.8), { color: PAL.wood, matrix: M(P, { at: [sx * 0.55, 0.62, -2.1], rot: [-0.18, 0, 0] }) });
  }
  // a striped canvas cover over hoops: warm and inviting
  const cover = cyl(0.92, 0.92, 2.7, 10, true, -Math.PI / 2, Math.PI);
  lit.add(cover, { color: (x, y, z, f) => (Math.floor(f / 2) % 2 ? PAL.canvasRed : PAL.canvasCream), matrix: M(P, { at: [0, 1.05, 0.05], rot: [-Math.PI / 2, 0, 0], scale: [1, 1, 0.95] }), jitter: 0.05 });
  // goods: crates, sacks, a jar
  lit.add(box(0.6, 0.5, 0.6), { color: PAL.woodPale, matrix: M(P, { at: [-1.45, 0.25, -0.9], rot: [0, 0.3, 0] }) });
  lit.add(box(0.5, 0.42, 0.5), { color: PAL.wood, matrix: M(P, { at: [-1.42, 0.71, -0.88], rot: [0, -0.2, 0] }) });
  lit.add(ico(0.32), { color: '#b9a27a', matrix: M(P, { at: [-1.35, 0.28, 0.1], scale: [1, 0.85, 1] }) });
  lit.add(ico(0.27), { color: '#a8936c', matrix: M(P, { at: [-1.5, 0.24, 0.65], scale: [1, 0.8, 1] }) });
  lit.add(cyl(0.16, 0.2, 0.42, 7), { color: '#5b7aa0', matrix: M(P, { at: [-0.4, 1.12, -1.2] }) });
}

function well(lit) {
  const P = T(WELL.x, 0, WELL.z, 0.4);
  lit.add(cyl(0.95, 1.0, 0.82, 10), { color: (x, y, z, f) => mix(PAL.stoneDark, PAL.stone, hash01(f, 51)), matrix: M(P, { at: [0, 0.41, 0] }), jitter: 0.12 });
  lit.add(cyl(0.72, 0.72, 0.04, 10), { color: '#1d2440', matrix: M(P, { at: [0, 0.7, 0] }) });
  for (const sx of [-1, 1]) lit.add(box(0.14, 1.7, 0.14), { color: PAL.woodDark, matrix: M(P, { at: [sx * 0.8, 1.2, 0] }) });
  lit.add(cyl(0.07, 0.07, 1.8, 6), { color: PAL.wood, matrix: M(P, { at: [0, 1.6, 0], rot: [0, 0, Math.PI / 2] }) });
  for (const sz of [-1, 1]) lit.add(box(2.0, 0.08, 0.9), { color: PAL.thatch, matrix: M(P, { at: [0, 2.12, sz * 0.36], rot: [sz * 0.55, 0, 0] }), jitter: 0.1 });
  lit.add(cyl(0.16, 0.13, 0.24, 7), { color: PAL.wood, matrix: M(P, { at: [0.25, 1.15, 0] }) });
}

function woodpile(lit) {
  const P = T(WOODPILE.x, 0, WOODPILE.z, 0);
  let n = 0;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6 - row * 2; i++) {
      const x = -0.85 + row * 0.18 + i * 0.36 + (row ? 0.17 : 0) * 0;
      lit.add(cyl(0.16, 0.16, 0.9, 7), {
        color: (x2, y2, z2, f, nx, ny, nz, ly) => (Math.abs(ny) > 0.9 ? PAL.woodPale : PAL.trunk),
        matrix: M(P, { at: [x + row * 0.36, 0.17 + row * 0.29, 0], rot: [Math.PI / 2, (hash01(n++, 61) - 0.5) * 0.2, 0] }),
      });
    }
  }
  lit.add(cyl(0.34, 0.38, 0.5, 8), { color: (x, y, z, f, nx, ny) => (ny > 0.9 ? PAL.woodPale : PAL.trunk), matrix: M(P, { at: [1.0, 0.25, -0.2] }) });
  lit.add(box(0.06, 0.06, 0.7), { color: PAL.woodPale, matrix: M(P, { at: [1.0, 0.68, -0.3], rot: [0.9, 0.4, 0] }) });
  lit.add(box(0.05, 0.18, 0.22), { color: '#9aa0aa', matrix: M(P, { at: [1.0, 0.5, -0.12], rot: [0.9, 0.4, 0] }) });
  // a drying rack with a pelt
  lit.add(box(0.08, 1.4, 0.08), { color: PAL.woodDark, matrix: M(P, { at: [-1.4, 0.7, -0.6] }) });
  lit.add(box(0.08, 1.4, 0.08), { color: PAL.woodDark, matrix: M(P, { at: [-1.4, 0.7, 0.6] }) });
  lit.add(box(0.06, 0.06, 1.3), { color: PAL.woodDark, matrix: M(P, { at: [-1.4, 1.36, 0] }) });
  lit.add(box(0.05, 0.8, 0.9), { color: '#8a6a50', matrix: M(P, { at: [-1.4, 0.95, 0], rot: [0, 0, 0.12] }), jitter: 0.12 });
}

function den(lit) {
  const P = T(DEN.x, 0, DEN.z, -2.5); // its mouth faces the clearing's middle
  for (const sx of [-1, 0, 1]) lit.add(cyl(0.06, 0.08, 2.8, 5), { color: PAL.woodDark, matrix: M(P, { at: [sx * 1.3, 1.1, -0.2], rot: [0.62, 0, sx * 0.06] }) });
  lit.add(box(3.0, 0.1, 2.5), { color: (x, y, z, f) => mix('#5a4434', '#6e5440', hash01(f, 71)), matrix: M(P, { at: [0, 1.05, -0.25], rot: [0.66, 0, 0] }), jitter: 0.14 });
  lit.add(box(0.2, 1.2, 1.9), { color: PAL.woodDark, matrix: M(P, { at: [-1.45, 0.6, -0.5], rot: [0, 0, 0.05] }), jitter: 0.1 });
  lit.add(box(2.4, 0.08, 1.4), { color: '#4b3b2c', matrix: M(P, { at: [0, 0.05, -0.4] }) }); // bedding
  // travellers' bags (blue, green, red): what the goblin took
  lit.add(ico(0.34), { color: '#4a5a8e', matrix: M(P, { at: [0.6, 0.3, 0.2], scale: [1, 0.8, 0.9] }) });
  lit.add(ico(0.28), { color: '#4f7046', matrix: M(P, { at: [1.1, 0.24, 0.55], scale: [1, 0.75, 1] }) });
  lit.add(ico(0.3), { color: '#8e3e3a', matrix: M(P, { at: [-0.4, 0.26, 0.4], scale: [1.1, 0.75, 0.9] }) });
  lit.add(box(0.5, 0.36, 0.34), { color: '#6b4e36', matrix: M(P, { at: [0.1, 0.18, 0.8], rot: [0, 0.4, 0] }) });
  // bones
  for (let i = 0; i < 5; i++) lit.add(cyl(0.04, 0.04, 0.42, 5), { color: '#d9d0bc', matrix: M(P, { at: [-1.0 + i * 0.22, 0.05, 1.0 + hash01(i, 73) * 0.4], rot: [Math.PI / 2, hash01(i, 79) * 3, 0] }) });
  // a trophy pole with a little skull and rags
  lit.add(box(0.08, 2.0, 0.08), { color: PAL.woodDark, matrix: M(P, { at: [1.7, 1.0, 1.1] }) });
  lit.add(ico(0.14), { color: '#d9d0bc', matrix: M(P, { at: [1.7, 2.05, 1.1] }) });
  lit.add(box(0.04, 0.5, 0.2), { color: '#8e3e3a', matrix: M(P, { at: [1.72, 1.6, 1.18], rot: [0, 0, 0.2] }) });
}

function fireRing(lit) {
  const P = T(FIRE.x, 0, FIRE.z, 0);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    lit.add(rockGeometry(i + 11, 0.22), { color: (x, y, z, f) => mix(PAL.stoneDark, PAL.stone, hash01(f, 83)), matrix: M(P, { at: [Math.cos(a) * 0.72, 0.1, Math.sin(a) * 0.72], rot: [0, a, 0] }) });
  }
  for (const a of [0.3, 1.9, 3.4]) lit.add(cyl(0.09, 0.11, 1.1, 6), { color: (x, y, z, f, nx, ny) => (Math.abs(ny) > 0.9 ? PAL.ember : '#2e2420'), matrix: M(P, { at: [0, 0.16, 0], rot: [Math.PI / 2 - 0.35, a, 0] }) });
  // a log seat and a spit
  lit.add(cyl(0.22, 0.24, 1.6, 7), { color: (x, y, z, f, nx, ny) => (Math.abs(ny) > 0.9 ? PAL.woodPale : PAL.trunk), matrix: M(P, { at: [-1.6, 0.22, 0.4], rot: [Math.PI / 2, 0.5, 0] }) });
  for (const sx of [-1, 1]) lit.add(box(0.05, 1.0, 0.05), { color: PAL.woodDark, matrix: M(P, { at: [sx * 0.8, 0.5, 0] }) });
  lit.add(box(1.8, 0.04, 0.04), { color: PAL.woodDark, matrix: M(P, { at: [0, 0.95, 0] }) });
}

function thornTree(lit) {
  const P = T(THORN_TREE.x, 0, THORN_TREE.z, 0.7);
  const bark = (x, y, z, f) => mix(PAL.thornBark, '#2a2026', hash01(f, 89) * 0.6);
  lit.add(cyl(0.34, 0.6, 3.2, 7), { color: bark, matrix: M(P, { at: [0, 1.6, 0], rot: [0.06, 0, -0.08] }) });
  lit.add(cyl(0.22, 0.34, 2.6, 6), { color: bark, matrix: M(P, { at: [0.25, 4.2, 0.1], rot: [0.1, 0, 0.22] }) });
  const branches = [
    [0.4, 3.0, 0, 0.9, 0.3, 2.4],
    [-0.3, 2.6, 0.2, -1.0, 2.2, 2.2],
    [0.1, 4.8, -0.2, 0.7, -2.4, 2.0],
    [0.5, 5.2, 0.3, -0.6, 1.1, 1.8],
    [0.1, 3.6, -0.3, 1.1, 4.0, 1.9],
    [0.6, 5.6, 0, 0.4, -0.6, 1.4],
  ];
  let n = 0;
  for (const [x, y, z, tilt, yaw, len] of branches) {
    const B = M(P, { at: [x, y, z], rot: [0, yaw, 0] });
    const Bt = new THREE.Matrix4().copy(B).multiply(matrixOf({ rot: [0, 0, tilt] })).multiply(matrixOf({ at: [0, len / 2, 0] }));
    lit.add(cyl(0.05, 0.13, len, 5), { color: bark, matrix: Bt });
    // thorns along it
    for (let k = 0; k < 4; k++) {
      const Tk = new THREE.Matrix4().copy(B).multiply(matrixOf({ rot: [0, 0, tilt] })).multiply(matrixOf({ at: [0, len * (0.25 + k * 0.2), 0], rot: [0, hash01(n, 97) * 6.28, 1.2] }));
      lit.add(cone(0.035, 0.24, 3), { color: '#2a2026', matrix: Tk.multiply(matrixOf({ at: [0, 0.12, 0] })) });
      n++;
    }
  }
  // rags of lost travellers caught on the thorns
  lit.add(box(0.03, 0.55, 0.22), { color: '#7a3a3c', matrix: M(P, { at: [1.6, 3.4, 0.4], rot: [0, 0.4, 0.15] }) });
  lit.add(box(0.03, 0.4, 0.18), { color: '#46557e', matrix: M(P, { at: [-1.3, 4.1, -0.6], rot: [0, -0.3, -0.1] }) });
  // roots
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    lit.add(cyl(0.05, 0.16, 1.2, 5), { color: bark, matrix: M(P, { at: [Math.cos(a) * 0.55, 0.12, Math.sin(a) * 0.55], rot: [0, -a, Math.PI / 2 - 0.25] }) });
  }
}

function smallThings(lit) {
  // boulders, the standing stone, the stump, the log, a barrel: from the SOLIDS list
  for (const c of SOLIDS.circles) {
    if (c.kind === 'rock') {
      const tall = c.id === 'standing-stone';
      lit.add(rockGeometry(Math.round(c.x * 13 + c.z), 1), {
        color: (x, y, z, f, nx, ny) => (ny > 0.55 ? mix(PAL.rock, PAL.rockMoss, 0.7) : mix(PAL.rock, PAL.stoneDark, hash01(f, 101) * 0.6)),
        matrix: matrixOf({ at: [c.x, tall ? 1.05 : c.h * 0.36, c.z], rot: [0, c.x, tall ? 0.06 : 0], scale: tall ? [0.85, 2.6, 0.7] : [c.r * 1.05, c.h * 0.95, c.r * 1.05] }),
        jitter: 0.1,
      });
    } else if (c.kind === 'stump') {
      lit.add(cyl(c.r * 0.9, c.r, 0.5, 8), { color: (x, y, z, f, nx, ny) => (ny > 0.9 ? PAL.woodPale : PAL.trunk), matrix: matrixOf({ at: [c.x, 0.25, c.z] }) });
      lit.add(ico(0.12), { color: PAL.capGlow, matrix: matrixOf({ at: [c.x + 0.4, 0.08, c.z + 0.2], scale: [1, 0.4, 1] }) });
    } else if (c.kind === 'barrel') {
      lit.add(cyl(0.44, 0.4, 1.0, 9), { color: PAL.wood, matrix: matrixOf({ at: [c.x, 0.5, c.z] }), jitter: 0.12 });
      for (const y of [0.2, 0.8]) lit.add(cyl(0.46, 0.46, 0.06, 9), { color: '#3a3a44', matrix: matrixOf({ at: [c.x, y, c.z] }) });
    }
  }
  const log = SOLIDS.boxes.find((b) => b.kind === 'log');
  if (log) {
    lit.add(cyl(log.hd, log.hd * 1.05, log.hw * 2, 8), { color: (x, y, z, f, nx, ny) => (Math.abs(ny) > 0.9 ? PAL.woodPale : mix(PAL.trunk, PAL.rockMoss, hash01(f, 103) * 0.5)), matrix: matrixOf({ at: [log.x, log.hd, log.z], rot: [0, 0, Math.PI / 2] }) });
    lit.add(cyl(0.06, 0.09, 0.8, 5), { color: PAL.trunk, matrix: matrixOf({ at: [log.x - 0.5, log.hd + 0.4, log.z + 0.1], rot: [0.3, 0, 0.5] }) });
  }
  // a signpost at the forest's edge (arrows, no words)
  const S = T(-4.3, 0, 10.6, 0.3);
  lit.add(box(0.14, 2.0, 0.14), { color: PAL.woodDark, matrix: M(S, { at: [0, 1.0, 0] }) });
  lit.add(box(0.9, 0.22, 0.06), { color: PAL.woodPale, matrix: M(S, { at: [0.3, 1.7, 0.06], rot: [0, 0, 0.05] }) });
  lit.add(box(0.8, 0.2, 0.06), { color: PAL.wood, matrix: M(S, { at: [-0.25, 1.35, 0.06], rot: [0, 0, -0.08] }) });
  // crates by the east cottage
  lit.add(box(0.7, 0.6, 0.7), { color: PAL.woodPale, matrix: matrixOf({ at: [13.2, 0.3, 6.6], rot: [0, 0.3, 0] }) });
}

export function buildProps() {
  const lit = new Kit();
  const glow = new Kit();
  const lights = [];
  for (const c of COTTAGES) cottage(lit, glow, c, lights);
  for (const l of LANTERNS) lantern(lit, glow, l, lights);
  fence(lit);
  cart(lit);
  well(lit);
  woodpile(lit);
  den(lit);
  fireRing(lit);
  thornTree(lit);
  smallThings(lit);
  const litMesh = new THREE.Mesh(lit.geometry(), litMaterial({ fade: true, side: THREE.DoubleSide }));
  litMesh.name = 'world:props';
  litMesh.castShadow = true;
  litMesh.receiveShadow = true;
  const glowMesh = new THREE.Mesh(glow.geometry(), glowMaterial({ fade: true }));
  glowMesh.name = 'world:props-glow';
  return { litMesh, glowMesh, lights, faces: lit.faces + glow.faces };
}
