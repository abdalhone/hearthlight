// The forest (proto/DESIGN.md §6): instanced low-poly trees (broad oaks with blocky crowns, dark
// pines, thorn trees), bushes, brambles, rocks, grass tufts, flowers and the glowing caps of the
// Thornwood. One InstancedMesh per kind, each instance with its own size, turn and colour shift;
// crowns, bushes and grass sway in the wind in the vertex shader (no work per frame on the CPU).

import * as THREE from 'three';
import { Kit, mix, litMaterial, glowMaterial, matrixOf } from './kit.js';
import { rockGeometry } from './props.js';
import { PAL } from './palette.js';
import { heightAt } from './ground.js';

const cyl = (rt, rb, h, s = 6) => new THREE.CylinderGeometry(rt, rb, h, s, 1);
const cone = (r, h, s = 6) => new THREE.ConeGeometry(r, h, s);
const ico = (r) => new THREE.IcosahedronGeometry(r, 0);

const swayAbove = (from, amp) => (y) => Math.max(0, y - from) * amp;

export function oakGeometry() {
  const k = new Kit({ sway: true });
  k.add(cyl(0.2, 0.34, 2.8, 6), { color: PAL.trunk, at: [0, 1.4, 0], shade: [0.75, 1.05] });
  k.add(cyl(0.06, 0.12, 1.3, 5), { color: PAL.trunk, at: [0.45, 2.5, 0.1], rot: [0, 0, -0.8] });
  const leaf = (base) => (x, y, z, f, nx, ny) => mix(base, PAL.leafB, ny > 0.4 ? 0.45 : 0) ;
  k.add(ico(1.9), { color: leaf(PAL.leafA), at: [0, 3.9, 0], scale: [1.05, 0.82, 1.0], jitter: 0.1, sway: swayAbove(-1, 0.05) });
  k.add(ico(1.35), { color: leaf(PAL.leafC), at: [1.1, 3.3, 0.35], jitter: 0.1, sway: swayAbove(-1, 0.05) });
  k.add(ico(1.4), { color: leaf(PAL.leafC), at: [-0.95, 3.5, -0.4], jitter: 0.1, sway: swayAbove(-1, 0.05) });
  k.add(ico(1.1), { color: leaf(PAL.leafA), at: [0.2, 4.9, 0.1], jitter: 0.1, sway: swayAbove(-1, 0.07) });
  return k.geometry();
}

export function pineGeometry() {
  const k = new Kit({ sway: true });
  k.add(cyl(0.14, 0.26, 2.2, 5), { color: PAL.trunkDark, at: [0, 1.1, 0] });
  const tiers = [
    [1.75, 2.5, 2.3],
    [1.35, 2.2, 3.6],
    [0.95, 1.9, 4.8],
    [0.55, 1.4, 5.8],
  ];
  tiers.forEach(([r, h, y], i) => k.add(cone(r, h, 7), { color: (x, yy, z, f, nx, ny) => mix(i % 2 ? PAL.pineB : PAL.pineA, '#3f6a50', ny > 0.5 ? 0.3 : 0), at: [0, y, 0], jitter: 0.08, shade: [0.72, 1.1], sway: (ly) => (y - 1.2 + ly) * 0.035 }));
  return k.geometry();
}

export function thornGeometry() {
  const k = new Kit({ sway: true });
  const bark = (x, y, z, f) => mix(PAL.thornBark, '#2c2228', (f % 5) / 8);
  k.add(cyl(0.16, 0.32, 3.0, 6), { color: bark, at: [0, 1.5, 0], rot: [0.05, 0, 0.1] });
  k.add(cyl(0.05, 0.12, 1.8, 5), { color: bark, at: [0.55, 3.0, 0], rot: [0, 0, -0.7], sway: 0.02 });
  k.add(cyl(0.05, 0.12, 1.6, 5), { color: bark, at: [-0.5, 2.7, 0.2], rot: [0.2, 0, 0.75], sway: 0.02 });
  k.add(cyl(0.04, 0.1, 1.4, 5), { color: bark, at: [0.1, 3.4, -0.5], rot: [-0.7, 0, 0], sway: 0.02 });
  for (let i = 0; i < 6; i++) k.add(cone(0.04, 0.3, 3), { color: '#241c22', at: [Math.cos(i) * 0.5, 2.4 + i * 0.25, Math.sin(i) * 0.5], rot: [Math.sin(i * 3), i, Math.cos(i * 2)] });
  k.add(ico(1.1), { color: PAL.thornLeaf, at: [0.4, 3.9, 0.1], scale: [1.2, 0.7, 1.0], jitter: 0.14, sway: swayAbove(-1, 0.05) });
  k.add(ico(0.8), { color: mix(PAL.thornLeaf, '#4a3a3a', 0.4), at: [-0.6, 3.5, 0.2], jitter: 0.14, sway: swayAbove(-1, 0.05) });
  return k.geometry();
}

export function bushGeometry() {
  const k = new Kit({ sway: true });
  const c = (x, y, z, f, nx, ny) => mix(PAL.bush, PAL.bushLight, ny > 0.3 ? 0.5 : 0);
  k.add(ico(0.62), { color: c, at: [0, 0.42, 0], scale: [1.1, 0.85, 1], jitter: 0.12, sway: swayAbove(0, 0.04) });
  k.add(ico(0.45), { color: c, at: [0.5, 0.32, 0.18], jitter: 0.12, sway: swayAbove(0, 0.04) });
  k.add(ico(0.42), { color: c, at: [-0.42, 0.3, -0.2], jitter: 0.12, sway: swayAbove(0, 0.04) });
  return k.geometry();
}

export function brambleGeometry() {
  const k = new Kit({ sway: true });
  const c = (x, y, z, f) => mix(PAL.bramble, PAL.brambleLight, (f % 3) / 4);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    k.add(new THREE.OctahedronGeometry(0.42, 0), { color: c, at: [Math.cos(a) * 0.35, 0.36 + (i % 2) * 0.12, Math.sin(a) * 0.35], scale: [0.7, 1.2, 0.7], rot: [Math.sin(a) * 0.5, a, Math.cos(a) * 0.5], jitter: 0.12, sway: swayAbove(0.1, 0.05) });
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9;
    k.add(cone(0.03, 0.26, 3), { color: '#2a1c20', at: [Math.cos(a) * 0.62, 0.45 + (i % 3) * 0.12, Math.sin(a) * 0.62], rot: [Math.sin(a), a, Math.PI / 2 + 0.3] });
  }
  for (let i = 0; i < 4; i++) k.add(ico(0.06), { color: PAL.berry, at: [Math.cos(i * 1.7) * 0.5, 0.62, Math.sin(i * 1.7) * 0.5], jitter: 0 });
  return k.geometry();
}

export function grassGeometry() {
  const k = new Kit({ sway: true });
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0, 0, 0.05, 0, 0, 0, 0.42, 0], 3));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    k.add(blade, {
      color: (x, y, z, f, nx, ny, nz, ly) => mix(PAL.grassBase, PAL.grassTip, 0.55 + (i % 2) * 0.2),
      at: [Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06],
      rot: [0, -a, (i % 2 ? 1 : -1) * 0.28],
      scale: [1, 0.8 + (i % 3) * 0.2, 1],
      jitter: 0.1,
      sway: (ly) => ly * 0.22,
    });
  }
  return k.geometry();
}

export function flowerGeometry() {
  const k = new Kit({ sway: true });
  k.add(cyl(0.012, 0.012, 0.3, 3), { color: PAL.grassBase, at: [0, 0.15, 0], sway: (ly) => (ly + 0.15) * 0.1 });
  k.add(new THREE.OctahedronGeometry(0.07, 0), { color: '#ffffff', at: [0, 0.31, 0], scale: [1, 0.5, 1], jitter: 0, sway: 0.03 });
  return k.geometry();
}

export function leafGeometry() {
  const k = new Kit();
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.09, 0, -0.05, 0.1, 0, 0, -0.06, 0, 0.07], 3));
  k.add(tri, { color: '#ffffff', at: [0, 0.035, 0], rot: [0.08, 0, 0.05], jitter: 0.1 });
  k.add(tri, { color: '#e8e0d0', at: [0.09, 0.03, 0.05], rot: [-0.06, 1.7, 0], scale: 0.8, jitter: 0.1 });
  return k.geometry();
}

export function mushroomGeometry() {
  const k = new Kit();
  k.add(cyl(0.03, 0.04, 0.16, 5), { color: PAL.capStem, at: [0, 0.08, 0], jitter: 0 });
  k.add(new THREE.SphereGeometry(0.1, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), { color: PAL.capGlow, at: [0, 0.15, 0], scale: [1, 0.7, 1], jitter: 0.05 });
  k.add(cyl(0.02, 0.025, 0.1, 4), { color: PAL.capStem, at: [0.12, 0.05, 0.05], jitter: 0 });
  k.add(new THREE.SphereGeometry(0.06, 5, 2, 0, Math.PI * 2, 0, Math.PI / 2), { color: PAL.capGlow, at: [0.12, 0.09, 0.05], scale: [1, 0.7, 1], jitter: 0.05 });
  return k.geometry();
}

const _col = new THREE.Color();
const _m = new THREE.Matrix4();

// An InstancedMesh of a geometry at the given spots ({ x, z, s, r, c }); colour shifts the
// vertex colours a little per instance (c in -1..1, or an index into `palette`).
function instanced(name, geo, material, items, { tint = 0.1, palette = null, sink = 0.05, yScale = 1, cast = true, receive = false } = {}) {
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, items.length));
  mesh.name = name;
  mesh.count = items.length;
  items.forEach((t, i) => {
    const y = heightAt(t.x, t.z) - sink * t.s;
    mesh.setMatrixAt(i, _m.copy(matrixOf({ at: [t.x, y, t.z], rot: [0, t.r, 0], scale: [t.s, t.s * yScale * (t.ys || 1), t.s] })));
    if (palette) _col.set(palette[t.c % palette.length]);
    else {
      const k = 1 + t.c * tint;
      _col.setRGB(k * (1 + t.c * 0.03), k, k * (1 - t.c * 0.04));
    }
    mesh.setColorAt(i, _col);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.computeBoundingSphere();
  return mesh;
}

export function buildFlora(sc) {
  const group = new THREE.Group();
  group.name = 'world:flora';
  const swayMat = litMaterial({ fade: true, sway: true, side: THREE.DoubleSide });
  const kinds = { oak: [], pine: [], thorn: [] };
  for (const t of sc.trees) kinds[t.k].push(t);
  const meshes = {
    oaks: instanced('flora:oak', oakGeometry(), swayMat, kinds.oak, { tint: 0.12 }),
    pines: instanced('flora:pine', pineGeometry(), swayMat, kinds.pine.map((t) => ({ ...t, ys: 1.15 })), { tint: 0.1 }),
    thorns: instanced('flora:thorn', thornGeometry(), swayMat, kinds.thorn, { tint: 0.08 }),
    bushes: instanced('flora:bush', bushGeometry(), swayMat, sc.bushes, { tint: 0.14, receive: true }),
    brambles: instanced('flora:bramble', brambleGeometry(), swayMat, sc.brambles, { tint: 0.1 }),
    rocks: instanced('flora:rock', rockGeometry(7, 0.6), litMaterial({ fade: true }), sc.rocks, { tint: 0.12, sink: 0.15, yScale: 0.8, receive: true }),
    grass: instanced('flora:grass', grassGeometry(), litMaterial({ fade: false, sway: true, side: THREE.DoubleSide }), sc.grass, { tint: 0.16, sink: 0, cast: false }),
    flowers: instanced('flora:flower', flowerGeometry(), litMaterial({ fade: false, sway: true }), sc.flowers, { palette: ['#f3efe6', '#f4d872', '#c9a6ee'], sink: 0, cast: false }),
    litter: instanced('flora:litter', leafGeometry(), litMaterial({ fade: false, side: THREE.DoubleSide }), sc.litter || [], { palette: PAL.litter, sink: 0, cast: false, receive: true }),
    mushrooms: instanced('flora:mushroom', mushroomGeometry(), glowMaterial({ fade: false }), sc.mushrooms, { tint: 0.15, sink: 0, cast: false }),
  };
  // the grass and the flowers never block the view or cast; the rest do
  for (const m of Object.values(meshes)) group.add(m);
  return { group, meshes, counts: Object.fromEntries(Object.entries(meshes).map(([k, m]) => [k, m.count])) };
}
