// The ground (proto/DESIGN.md §6): one low-poly terrain mesh (flat-shaded, a colour per face)
// over the grid of ground.js, plus the worn places drawn on it: the dirt path, the village
// square, the clearing's trampled earth, the fire's ash, the den's dirt. Two draw calls.

import * as THREE from 'three';
import { GRID, vertexHeight, noise2 } from './ground.js';
import { PATH, PATH_HALF, pathDist, outsideBy, inVillage, CLEARING, FENCE_Z, SPAWNS, DEN } from './layout.js';
import { PAL, } from './palette.js';
import { hash01, mix, patchWorldShader } from './kit.js';

const _c = new THREE.Color();

// The ground's colour at a point (before per-face jitter).
function groundColor(x, z, h) {
  const out = outsideBy(x, z);
  const n = noise2(x * 0.18, z * 0.18, 11);
  const n2 = noise2(x * 0.45, z * 0.45, 13);
  let col;
  if (z < FENCE_Z - 1 && out < 6) {
    // the village's grass: brighter, a little dry where feet go
    col = mix(PAL.grass, PAL.grassDry, Math.max(0, n) * 0.6);
    if (n2 > 0.55) col = mix(col, PAL.moss, 0.5);
  } else if (out < 1.2) {
    col = mix(PAL.grass, PAL.moss, 0.4 + n * 0.3);
  } else {
    // the forest floor, leaf litter and moss, darker under the trees and up the slopes
    const k = Math.min(1, (out - 1.2) / 6);
    col = mix(mix(PAL.moss, PAL.forestFloor, k), PAL.forestLeaf, Math.max(0, n2) * 0.5);
    if (h > 2) col = mix(col, PAL.hill, Math.min(0.6, (h - 2) / 6));
  }
  return col;
}

export function buildGround() {
  const { X0, Z0, CELL, NX, NZ } = GRID;
  const pos = new Float32Array(NX * NZ * 6 * 3);
  const col = new Float32Array(NX * NZ * 6 * 3);
  let o = 0;
  let face = 0;
  const put = (x, z, c) => {
    const i = Math.round((x - X0) / CELL);
    const j = Math.round((z - Z0) / CELL);
    pos[o] = x;
    pos[o + 1] = vertexHeight(i, j);
    pos[o + 2] = z;
    col[o] = c.r;
    col[o + 1] = c.g;
    col[o + 2] = c.b;
    o += 3;
  };
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const x0 = X0 + i * CELL;
      const z0 = Z0 + j * CELL;
      const x1 = x0 + CELL;
      const z1 = z0 + CELL;
      const tris = [
        [
          [x0, z0],
          [x0, z1],
          [x1, z1],
        ],
        [
          [x0, z0],
          [x1, z1],
          [x1, z0],
        ],
      ];
      for (const t of tris) {
        const cx = (t[0][0] + t[1][0] + t[2][0]) / 3;
        const cz = (t[0][1] + t[1][1] + t[2][1]) / 3;
        const h = (vertexHeight(i, j) + vertexHeight(i + 1, j + 1)) / 2;
        _c.set(groundColor(cx, cz, h));
        const k = 1 + (hash01(face++, 77) - 0.5) * 0.12;
        _c.multiplyScalar(k);
        for (const [x, z] of t) put(x, z, _c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  patchWorldShader(m, { fade: false, key: 'ground' });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'world:ground';
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------- worn places on the ground

// A ribbon along the path's centre line: a strip of faces, edges a little ragged.
function pathRibbon(push) {
  // sample the polyline every ~0.7 m
  const pts = [];
  const END = 35.5; // the dirt fades into the clearing's trampled earth here
  for (let i = 1; i < PATH.length; i++) {
    const [ax, az] = PATH[i - 1];
    const [bx, bz] = PATH[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.7));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const z = az + ((bz - az) * k) / n;
      if (z <= END) pts.push([ax + ((bx - ax) * k) / n, z]);
    }
  }
  // fade the far end into the clearing's trampled earth
  const across = [-1, -0.45, 0.45, 1];
  let prev = null;
  for (let s = 0; s < pts.length; s++) {
    const [x, z] = pts[s];
    const [nx, nz] = pts[Math.min(pts.length - 1, s + 1)];
    const [px, pz] = pts[Math.max(0, s - 1)];
    let tx = nx - px;
    let tz = nz - pz;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    // the side direction (perpendicular on the ground)
    const sx = tz;
    const sz = -tx;
    const row = across.map((a, k) => {
      const edge = Math.abs(a) === 1;
      const rag = edge ? (hash01(s * 7 + k, 31) - 0.5) * 0.5 : (hash01(s * 7 + k, 37) - 0.5) * 0.12;
      const w = PATH_HALF * (z > 30 ? Math.max(0.35, 1 - (z - 30) / (END - 30)) : 1);
      return [x + sx * (a * w + rag * Math.sign(a || 1)), z + sz * (a * w + rag * Math.sign(a || 1))];
    });
    if (prev) {
      for (let k = 0; k < across.length - 1; k++) {
        const edge = k === 0 || k === across.length - 2;
        const base = edge ? PAL.dirtDark : PAL.dirt;
        const c1 = mix(base, PAL.dirtPale, Math.max(0, noise2(x * 0.5, z * 0.5, 17)) * 0.5);
        push([prev[k], row[k], row[k + 1]], c1, s * 13 + k);
        push([prev[k], row[k + 1], prev[k + 1]], c1, s * 13 + k + 5);
      }
    }
    prev = row;
  }
}

// An irregular patch (polygon fan in rings) of a colour, e.g. the square or the trampled clearing.
function patch(push, cx, cz, r, colorIn, colorOut, { segs = 28, rings = 3, seed = 1, rag = 0.18 } = {}) {
  const radius = (a, ring) => r * (ring / rings) * (1 + (noise2(Math.cos(a) * 2 + seed, Math.sin(a) * 2 + seed, seed) * rag) * (ring === rings ? 1 : 0.5));
  for (let ring = 1; ring <= rings; ring++) {
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const p = (a, rr) => [cx + Math.cos(a) * radius(a, rr), cz + Math.sin(a) * radius(a, rr)];
      const t = (ring - 0.5) / rings;
      const c = mix(colorIn, colorOut, t * t);
      if (ring === 1) push([[cx, cz], p(a1, 1), p(a0, 1)], c, seed * 1000 + s);
      else {
        push([p(a0, ring - 1), p(a1, ring - 1), p(a1, ring)], c, seed * 1000 + ring * 50 + s);
        push([p(a0, ring - 1), p(a1, ring), p(a0, ring)], c, seed * 1000 + ring * 50 + s + 25);
      }
    }
  }
}

export function buildWorn() {
  const pos = [];
  const col = [];
  let lift = 0.012;
  const push = (tri, color, seed) => {
    _c.set(color).multiplyScalar(1 + (hash01(seed, 91) - 0.5) * 0.14);
    // keep a front face up: wind the triangle counter-clockwise seen from above
    const [a, b, c] = tri;
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const order = cross > 0 ? [a, c, b] : [a, b, c];
    for (const [x, z] of order) {
      pos.push(x, lift, z);
      col.push(_c.r, _c.g, _c.b);
    }
  };
  // the village square, packed earth where the people stand
  lift = 0.008;
  patch(push, 0.9, 1.6, 6.2, PAL.dirtPale, PAL.trampled, { seed: 3, rings: 3, rag: 0.22 });
  // the clearing's trampled ring and the den's scuffed dirt
  patch(push, CLEARING.x, CLEARING.z + 0.5, 8.8, PAL.trampled, mix(PAL.trampled, PAL.moss, 0.5), { seed: 5, rings: 4, segs: 32, rag: 0.25 });
  lift = 0.016;
  pathRibbon(push);
  lift = 0.02;
  patch(push, DEN.x - 0.6, DEN.z - 1.4, 2.6, PAL.dirtDark, PAL.trampled, { seed: 9, rings: 2, segs: 16 });
  lift = 0.024;
  patch(push, SPAWNS.fire.x, SPAWNS.fire.z, 1.7, PAL.ash, mix(PAL.ash, PAL.dirtDark, 0.6), { seed: 7, rings: 2, segs: 16, rag: 0.3 });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  patchWorldShader(m, { fade: false, key: 'worn' });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'world:worn';
  mesh.receiveShadow = true;
  mesh.renderOrder = -2;
  return mesh;
}

export { inVillage, pathDist };
