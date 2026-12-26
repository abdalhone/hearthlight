// The apartment floor in 3D: walls, floors, furniture (one mesh per colour texture), and the few pieces the free packs lack.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROOMS, WALLS, PROPS, wallParts, STATIONS } from '../layout.js';
import { paint } from './people.js';

const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cyl = (r0, r1, h, x, y, z, c, seg = 14) => paint(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), c);

// Pieces made in code, at the origin.
const MADE = {
  washer: () => [box(1.7, 1.9, 1.6, 0, 0.95, 0, '#f1f3f2'), box(1.6, 0.22, 0.04, 0, 1.68, 0.81, '#c3ccd0'), paint(new THREE.TorusGeometry(0.48, 0.08, 8, 24).translate(0, 0.86, 0.82), '#9aa7ad'), paint(new THREE.CircleGeometry(0.44, 24).translate(0, 0.86, 0.83), '#3f6f8c'), cyl(0.07, 0.07, 0.06, 0.55, 1.68, 0.84, '#e0694b')],
  chute: () => [box(1.3, 2.3, 0.7, 0, 1.15, 0, '#6d7f77'), box(0.95, 0.75, 0.08, 0, 1.45, 0.38, '#93a79c'), box(0.5, 0.08, 0.1, 0, 1.7, 0.46, '#e4dfcf'), box(0.8, 0.22, 0.04, 0, 2.05, 0.37, '#e8c15a')],
  plant: () => {
    const o = [cyl(0.36, 0.27, 0.55, 0, 0.27, 0, '#c96f4a'), cyl(0.32, 0.32, 0.04, 0, 0.54, 0, '#4a352a')];
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4;
      const t = 0.35 + (i % 4) * 0.17;
      const g = new THREE.SphereGeometry(0.2, 8, 6).scale(0.75, 2.6 - (i % 3) * 0.35, 0.3).translate(0, 0.5, 0).rotateX(t).rotateY(a).translate(0, 0.55, 0);
      o.push(paint(g, i % 3 ? '#4f8a54' : '#6aa563'));
    }
    return o;
  },
  letter: () => [paint(new THREE.BoxGeometry(0.62, 0.02, 0.42).rotateY(0.25), '#fbf5e4'), paint(new THREE.BoxGeometry(0.12, 0.022, 0.12).rotateY(0.25).translate(0.16, 0.004, -0.1), '#d0574a')],
  phone: () => [paint(new THREE.BoxGeometry(0.26, 0.05, 0.5).rotateY(-0.3).translate(0, 0.02, 0), '#22252e'), paint(new THREE.BoxGeometry(0.22, 0.01, 0.44).rotateY(-0.3).translate(0, 0.052, 0), '#7fd0e6')],
  plank: () => [],
  tv: () => [box(2.1, 0.5, 0.7, 0, 0.25, 0, '#7a5638'), box(1.9, 1.05, 0.1, 0, 1.15, 0, '#23262e'), box(1.76, 0.92, 0.02, 0, 1.15, 0.06, '#41617a')],
  rack: () => {
    const o = [];
    for (const s of [-1, 1]) o.push(box(0.07, 1.6, 0.07, s * 1.2, 0.8, 0, '#dfe3e2'), box(0.07, 0.07, 0.7, s * 1.2, 0.04, 0, '#dfe3e2'));
    o.push(box(2.4, 0.05, 0.05, 0, 1.55, 0, '#dfe3e2'));
    [['#d8574b', 0.55], ['#e9d9a8', 0.45], ['#4f7fa8', 0.6], ['#f3f1ea', 0.5]].forEach(([c, w], i) => o.push(box(w, 0.75 - (i % 2) * 0.15, 0.06, -0.85 + i * 0.58, 1.18 + (i % 2) * 0.07, 0, c)));
    return o;
  },
  mail: () => {
    const o = [box(1.8, 1.0, 0.25, 0, 1.2, 0, '#8a7f6c')];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) o.push(box(0.5, 0.38, 0.05, -0.57 + i * 0.57, 0.97 + j * 0.45, -0.14, '#c9b98f'), box(0.26, 0.04, 0.06, -0.57 + i * 0.57, 1.05 + j * 0.45, -0.15, '#4a4236'));
    return o;
  },
  board: () => [box(1.6, 1, 0.08, 0, 0.75, 0, '#c79a63'), box(0.4, 0.5, 0.03, -0.45, 0.8, -0.05, '#fbf7e8'), box(0.5, 0.35, 0.03, 0.1, 0.7, -0.05, '#f2d76a'), box(0.3, 0.4, 0.03, 0.55, 0.85, -0.05, '#a9cfe0')],
};

export function buildFloor(propsScene) {
  const group = new THREE.Group();
  const vc = new THREE.MeshLambertMaterial({ vertexColors: true });
  const solid = [];
  const flat = [];
  for (const r of ROOMS) {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    flat.push(box(w, 0.3, d, cx, -0.15, cz, r.floor));
    const c2 = '#' + new THREE.Color(r.floor).multiplyScalar(0.93).getHexString();
    const c3 = '#' + new THREE.Color(r.floor).multiplyScalar(1.06).getHexString();
    if (r.tiles) {
      for (let x = r.x0; x < r.x1; x++) for (let z = r.z0; z < r.z1; z++) if ((x + z) & 1) flat.push(box(0.98, 0.012, 0.98, x + 0.5, 0.004, z + 0.5, r.tiles));
    } else if (r.kind !== 'hall') {
      // floor boards
      let k = 0;
      for (let z = r.z0; z < r.z1 - 0.01; z += 0.5) for (let x = r.x0 - (k % 3) * 0.9; x < r.x1; x += 2.8, k++) {
        const a = Math.max(r.x0, x);
        const b = Math.min(r.x1, x + 2.77);
        if (b > a && (k * 7) % 5 < 3) flat.push(box(b - a, 0.01, 0.47, (a + b) / 2, 0.004, z + 0.25, (k * 3) % 4 ? c2 : c3));
      }
    } else {
      flat.push(box(w - 1.6, 0.02, 1.7, cx, 0.006, cz, '#8c4f4a'), box(w - 1.6, 0.022, 0.12, cx, 0.006, cz - 0.7, '#d2a55d'), box(w - 1.6, 0.022, 0.12, cx, 0.006, cz + 0.7, '#d2a55d'));
    }
  }
  const T = 0.2;
  const TOP = '#4a3d47';
  const colourAt = (x, z) => ROOMS.find((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)?.wall;
  for (const w of WALLS)
    for (const [a, b] of wallParts(w)) {
      const L = b - a;
      const m = (a + b) / 2;
      // each side of a wall in the colour of its own room, cut at the rooms' edges
      const cuts = [a, ...[-22, -15, -14, -6, 6, 14, 22].filter((v) => w.a === 'h' && v > a && v < b), b];
      for (let i = 1; i < cuts.length; i++) {
        const l = cuts[i] - cuts[i - 1];
        const c = (cuts[i] + cuts[i - 1]) / 2;
        for (const s of [-1, 1]) {
          const hex = w.a === 'h' ? colourAt(c, w.z + s * 0.5) : colourAt(w.x + s * 0.5, c);
          const g = w.a === 'h' ? [l, w.h, T / 2, c, w.h / 2, w.z + (s * T) / 4] : [T / 2, w.h, l, w.x + (s * T) / 4, w.h / 2, c];
          solid.push(box(...g, hex || '#5d4f5a'));
          if (hex && w.h > 1) solid.push(w.a === 'h' ? box(l, 0.22, 0.05, c, 0.11, w.z + s * (T / 2 + 0.02), '#f0e8d8') : box(0.05, 0.22, l, w.x + s * (T / 2 + 0.02), 0.11, c, '#f0e8d8'));
        }
      }
      solid.push(w.a === 'h' ? box(L + T, 0.07, T + 0.06, m, w.h + 0.03, w.z, TOP) : box(T + 0.06, 0.07, L + T, w.x, w.h + 0.03, m, TOP));
    }
  // windows in the back wall: they show the hour (lit from outside)
  const glass = new THREE.MeshBasicMaterial({ color: '#bfe3f2' });
  const panes = [];
  for (const x of [-15.6, -12.4, 7.6, 20.4, -4.9 + 3.6, 3.4]) {
    if (Math.abs(x) < 6) continue;
    solid.push(box(1.5, 1.5, 0.1, x, 1.95, -8.86, '#f4eee0'), box(1.75, 0.1, 0.3, x, 1.15, -8.78, '#f4eee0'));
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), glass);
    p.position.set(x, 1.95, -8.8);
    panes.push(p);
    group.add(p);
    solid.push(box(0.06, 1.3, 0.04, x, 1.95, -8.79, '#f4eee0'), box(1.3, 0.06, 0.04, x, 1.95, -8.79, '#f4eee0'));
  }
  // furniture
  const byMat = new Map();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  propsScene.updateMatrixWorld(true);
  for (const p of PROPS) {
    q.setFromAxisAngle(up, p.rot ?? (p.r * Math.PI) / 2);
    m4.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
    if (MADE[p.m]) {
      for (const g of MADE[p.m]()) solid.push(g.applyMatrix4(m4));
      continue;
    }
    const src = propsScene.getObjectByName(p.m);
    if (!src) throw new Error(`no model ${p.m}`);
    src.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld).applyMatrix4(m4);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      const key = o.material.map || o.material;
      if (!byMat.has(key)) byMat.set(key, []);
      byMat.get(key).push(g.index ? g.toNonIndexed() : g);
    });
  }
  const addMesh = (gs, mat, cast) => {
    const mesh = new THREE.Mesh(mergeGeometries(gs), mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  addMesh(flat, vc, false);
  addMesh(solid, vc, true);
  for (const [map, gs] of byMat) addMesh(gs, new THREE.MeshLambertMaterial(map.isTexture ? { map } : { color: map.color }), true);
  return { group, glass, stations: STATIONS };
}
