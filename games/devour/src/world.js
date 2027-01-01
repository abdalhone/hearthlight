// One land: ground, trees, rocks, camps, the ruler's ring of stones. All made in code.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { R } from './data.js';
import { createRng } from './rng.js';
import { layout, START, THRONE } from './sim.js';
import { seeThrough, windy } from './surface.js';

export const LOOKS = {
  wood: { a: '#4f7a35', b: '#7d9a45', dirt: '#8a6c48', fog: '#a9c9c4', sun: '#ffe6b8', sunK: 2.9, sky: '#bfe0ff', low: '#4a5a34', hemi: 1.5, trees: ['pine', 'round'], leaf: ['#3f7a3a', '#5f9a3c', '#86a83c'], bark: '#6b4a32', grass: '#7fae45', rock: '#8d8f93', air: '#fff2a8', tint: '#fff6e0' },
  bones: { a: '#8c7b5c', b: '#a8946c', dirt: '#6f5c46', fog: '#c9b28f', sun: '#ffd49a', sunK: 2.7, sky: '#e8cfa8', low: '#5f4c3a', hemi: 1.3, trees: ['dead'], leaf: ['#7a6a55'], bark: '#6a5a4c', grass: '#b8a45e', rock: '#b9ae98', air: '#ffe7b0', tint: '#fff0d8' },
  snow: { a: '#b9cbe0', b: '#dbe6f2', dirt: '#93a3b8', fog: '#c7d9ee', sun: '#fff1dc', sunK: 2.2, sky: '#cfe3ff', low: '#7f93b8', hemi: 1.4, trees: ['pine', 'dead'], leaf: ['#9fbfd6', '#c4d8e8', '#6f9aa8'], bark: '#5a4b44', grass: '#9fb4c9', rock: '#8fa0b8', air: '#ffffff', fall: true, tint: '#eaf3ff' },
  ember: { a: '#6a5450', b: '#87604f', dirt: '#b0562c', fog: '#a8604a', sun: '#ffc08a', sunK: 3, sky: '#e0a088', low: '#6a3c38', hemi: 2, trees: ['dead'], leaf: ['#33262a'], bark: '#2e2426', grass: '#8a4a2c', rock: '#4a3c40', air: '#ff8a3c', up: true, tint: '#ffe2cc' },
  void: { a: '#665c96', b: '#8878b4', dirt: '#4c4278', fog: '#5a4c90', sun: '#e6d8ff', sunK: 2.8, sky: '#b0a4ee', low: '#5c4c88', hemi: 2, trees: ['crystal'], leaf: ['#9a6cff', '#5fd0ff', '#ff7ad0'], bark: '#4a3c80', grass: '#8a6ce0', rock: '#5a4c90', air: '#b9a0ff', up: true, tint: '#f0e6ff' },
};

const paint = (g, color) => {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g.index ? g.toNonIndexed() : g;
};
const join = (list) => {
  const g = mergeGeometries(list);
  g.computeVertexNormals(); // (flat faces: the low-poly look of the bodies)
  return g;
};
const tree = {
  pine: (l, leaf) => join([paint(new THREE.CylinderGeometry(0.16, 0.26, 1.4, 6).translate(0, 0.7, 0), l.bark), ...[[1.55, 1.9, 1.7], [1.2, 1.7, 2.8], [0.8, 1.6, 3.9]].map(([r, h, y], i) => paint(new THREE.ConeGeometry(r, h, 7).rotateY(i).translate(0, y, 0), leaf))]),
  round: (l, leaf) => join([paint(new THREE.CylinderGeometry(0.17, 0.3, 2, 6).translate(0, 1, 0), l.bark), ...[[0, 2.9, 0, 1.35], [0.9, 2.5, 0.3, 0.9], [-0.7, 2.6, -0.5, 1]].map(([x, y, z, r]) => paint(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), leaf))]),
  dead: (l) => join([paint(new THREE.CylinderGeometry(0.1, 0.28, 3, 6).translate(0, 1.5, 0), l.bark), ...[0.4, 2.3, 4.4].map((a, i) => paint(new THREE.CylinderGeometry(0.03, 0.1, 1.5, 5).translate(0, 0.75, 0).rotateZ(0.9).rotateY(a).translate(0, 1.5 + i * 0.5, 0), l.bark))]),
  crystal: (l, leaf) => join([[0, 0, 0, 1], [0.5, 0.5, 0.3, 0.55], [-0.5, -0.45, 0.2, 0.65]].map(([x, t, z, s]) => paint(new THREE.CylinderGeometry(0, 0.5, 3.6, 5).rotateZ(-t).scale(s, s, s).translate(x, 1.5 * s, z), leaf))),
};

export function buildWorld(scene, n, lookName) {
  const l = LOOKS[lookName];
  const g = new THREE.Group();
  const rng = createRng(n * 977 + 3);
  const { camps, solid } = layout(n);
  const mats = [];
  const keep = (m) => (mats.push(m), m);
  // ground: patches of two colours, trodden paths between the camps
  const geo = new THREE.PlaneGeometry(190, 190, 110, 110).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const A = new THREE.Color(l.a);
  const B = new THREE.Color(l.b);
  const D = new THREE.Color(l.dirt);
  const c = new THREE.Color();
  const wave = (x, z) => Math.sin(x * 0.17 + n) * Math.cos(z * 0.13 - n) + 0.6 * Math.sin(x * 0.41 + z * 0.33) + 0.35 * Math.sin(x * 0.9 - z * 1.1);
  const way = [START, camps[1], camps[3], camps[5], THRONE].map((p) => [p.x, p.z]);
  const side = [[camps[0], camps[2]], [camps[2], camps[3]], [camps[4], camps[3]], [camps[4], camps[6]], [camps[6], THRONE], [START, camps[0]]].map((p) => p.map((q) => [q.x, q.z]));
  const lines = [...way.slice(1).map((p, i) => [way[i], p]), ...side];
  const toLine = (x, z, [[ax, az], [bx, bz]]) => {
    const dx = bx - ax;
    const dz = bz - az;
    const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * k, z - az - dz * k);
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const d = Math.hypot(x, z);
    c.copy(A).lerp(B, Math.max(0, Math.min(1, 0.5 + wave(x, z) * 0.45)));
    let path = 9;
    for (const p of lines) path = Math.min(path, toLine(x, z, p));
    for (const k of camps) path = Math.min(path, Math.hypot(x - k.x, z - k.z) - 3.5);
    path = Math.min(path, Math.hypot(x - THRONE.x, z - THRONE.z) - 9);
    c.lerp(D, Math.max(0, Math.min(0.85, (2.4 + wave(x * 2, z * 2) * 0.4 - path) * 0.6)));
    c.multiplyScalar(0.92 + 0.16 * rng.next()).toArray(col, i * 3);
    // hills outside, flat inside
    pos.setY(i, d > R + 3 ? Math.min(9, (d - R - 3) * 0.28) * (0.8 + 0.3 * wave(x, z)) : 0);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, keep(new THREE.MeshLambertMaterial({ vertexColors: true })));
  ground.receiveShadow = true;
  g.add(ground);

  const o = new THREE.Object3D();
  const many = (geom, mat, list, { shadow = true, tint } = {}) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geom, mat, list.length);
    list.forEach((p, i) => {
      o.position.set(p.x, p.y || 0, p.z);
      o.rotation.set(p.rx || 0, p.turn || 0, p.rz || 0);
      o.scale.setScalar(p.s || 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (tint) m.setColorAt(i, c.set(tint(p)));
    });
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    g.add(m);
    return m;
  };
  const flat = keep(seeThrough(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  if (l.trees[0] === 'crystal') {
    flat.emissive = new THREE.Color('#5a3cb0');
    flat.emissiveIntensity = 0.5;
  }
  // trees inside, and a thick wood around
  const trees = solid.filter((s) => s.tree).map((s) => ({ ...s, s: 0.85 + rng.next() * 0.35 }));
  for (let i = 0; i < 230; i++) {
    const a = rng.range(0, 6.2832);
    const d = R + 2.5 + rng.next() ** 1.4 * 32;
    const x = Math.sin(a) * d;
    const z = Math.cos(a) * d;
    trees.push({ x, z, y: d > R + 3 ? Math.min(9, (d - R - 3) * 0.28) * (0.8 + 0.3 * wave(x, z)) - 0.3 : 0, turn: a * 7, s: 1 + rng.next() * 0.8 });
  }
  const sorts = l.trees.flatMap((t) => l.leaf.map((leaf) => [t, leaf]));
  sorts.forEach(([t, leaf], k) => many(tree[t](l, leaf), flat, trees.filter((_, i) => i % sorts.length === k)));
  // rocks, and the ring of stones of the ruler
  const rockMat = keep(seeThrough(new THREE.MeshLambertMaterial({ color: l.rock, flatShading: true })));
  const rock = new THREE.IcosahedronGeometry(1, 1);
  const rp = rock.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const k = 0.85 + 0.3 * Math.abs(Math.sin(rp.getX(i) * 7 + rp.getY(i) * 5 + rp.getZ(i) * 9));
    rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * 0.8, rp.getZ(i) * k);
  }
  many(rock, rockMat, solid.filter((s) => !s.tree && !s.hut && !s.stone).map((s) => ({ ...s, y: s.r * 0.25, s: s.r })));
  many(new THREE.BoxGeometry(1.3, 4.6, 0.8, 1, 3, 1), rockMat, solid.filter((s) => s.stone).map((s) => ({ ...s, y: 1.9, rz: Math.sin(s.turn * 9) * 0.12 })));
  // camps: tents of cloth, or great ribs
  const tent = join([paint(new THREE.ConeGeometry(1.7, 2.3, 4).rotateY(Math.PI / 4).translate(0, 1.15, 0), '#b0503c'), paint(new THREE.ConeGeometry(0.75, 1.5, 3).translate(0, 0.72, 1.05), '#3a2424')]);
  many(tent, flat, solid.filter((s) => s.hut === 'men').map((s) => ({ ...s, turn: s.turn + Math.PI })));
  const rib = join(Array.from({ length: 5 }, (_, i) => [1, -1].map((k) => paint(new THREE.TorusGeometry(1.15, 0.1, 5, 8, 2).rotateZ(0.2).scale(k, 1, 1).translate(0, 0.2, i * 0.55 - 1.1), '#e9e0c8'))).flat());
  many(rib, keep(seeThrough(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))), solid.filter((s) => s.hut === 'bones').map((s) => ({ ...s, s: 1.15 })));
  const logs = join([0, 1.05, 2.1].map((a) => paint(new THREE.CylinderGeometry(0.11, 0.13, 1.5, 6).rotateZ(Math.PI / 2 - 0.25).rotateY(a).translate(0, 0.25, 0), '#4a3326')));
  many(logs, flat, camps.map((k) => ({ x: k.x, z: k.z })));
  // grass
  const blade = (x, z, t, h) => new THREE.PlaneGeometry(0.09, h, 1, 1).translate(0, h / 2, 0).rotateX(0.2).rotateY(t).translate(x, 0, z);
  const tuft = mergeGeometries([0, 1.3, 2.5, 3.7, 5].map((t, i) => blade(Math.sin(t) * 0.12, Math.cos(t) * 0.12, t, 0.32 + (i % 3) * 0.12)));
  const nr = tuft.attributes.normal;
  for (let i = 0; i < nr.count; i++) nr.setXYZ(i, 0, 1, 0);
  const tufts = [];
  for (let i = 0; i < 1900; i++) {
    const a = rng.range(0, 6.2832);
    const d = Math.sqrt(rng.next()) * (R + 3);
    const x = Math.sin(a) * d;
    const z = Math.cos(a) * d;
    let path = 9;
    for (const p of lines) path = Math.min(path, toLine(x, z, p));
    if (path < 1.8 || camps.some((k) => Math.hypot(k.x - x, k.z - z) < 4) || Math.hypot(x - THRONE.x, z - THRONE.z) < 9) continue;
    tufts.push({ x, z, turn: a * 3, s: 0.8 + rng.next() * 0.9, k: rng.next() });
  }
  const gc = new THREE.Color(l.grass);
  const grass = many(tuft, keep(windy(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 0.28)), tufts, { shadow: false, tint: (p) => gc.clone().multiplyScalar(0.75 + p.k * 0.5) });
  scene.add(g);
  return {
    l, camps, solid, grass, full: tufts.length,
    dispose() {
      g.removeFromParent();
      g.traverse((m) => {
        m.geometry?.dispose();
        m.isInstancedMesh && m.dispose();
      });
      for (const m of mats) m.dispose();
    },
  };
}
