// WORLD's module (proto/DESIGN.md §6). This is BASE's PLACEHOLDER: flat ground, a dirt path,
// a few boxes, dusk light and fog, so the other builders can work. WORLD replaces the body of
// this file (and adds files under proto/src/world/**) and keeps the API below.
//
//   install(game) -> world system:
//     root                         a THREE.Group added to game.three.scene
//     groundAt(x, z) -> y          the ground's height (flat: 0)
//     collide(e)                   push an entity's circle out of solid things, keep it in bounds
//     lineOfSight(a, b) -> bool    nothing solid between two points (sight, ranged throws)
//     bounds                       { minX, maxX, minZ, maxZ }
//     spawns                       named places: { player, goblin, rats: [...], hunter, bandit,
//                                  peddler, person, foe, chest: [...] } each { x, z, facing }
//     areas                        { edge: { x, z, r, name }, path: …, clearing: … }
//     areaAt(pos) -> 'edge' | 'path' | 'clearing' | null
//     update(dt, t), render(alpha), dispose()
//
// Coordinates: metres, y up. The village edge is around (0, 0); the forest path runs north
// (+z) to the clearing near (0, 40). The camera's base yaw looks north (render/camera.js).

import * as THREE from 'three';
import { globalTint } from '../render/billboard.js';

export const BOUNDS = Object.freeze({
  minX: -30,
  maxX: 30,
  minZ: -14,
  maxZ: 62,
});
export const SPAWNS = Object.freeze({
  player: { x: 0, z: -3, facing: 0 },
  person: { x: 3.5, z: 2.5, facing: Math.PI },
  hunter: { x: -4.5, z: 3, facing: Math.PI * 0.8 },
  bandit: { x: 6, z: 6, facing: -Math.PI * 0.8 },
  peddler: { x: 2.5, z: 1.5, facing: Math.PI },
  foe: { x: 0, z: 10, facing: Math.PI },
  goblin: { x: 0, z: 42, facing: Math.PI },
  rats: [
    { x: -3, z: 28, facing: Math.PI },
    { x: 3, z: 31, facing: Math.PI },
    { x: 0, z: 33, facing: Math.PI },
  ],
  chest: [{ x: 8, z: 44, facing: Math.PI }],
});
export const AREAS = Object.freeze({
  edge: { x: 0, z: 0, r: 11, name: 'The Village Edge' },
  path: { x: 0, z: 20, r: 9, name: 'The Forest Path' },
  clearing: { x: 0, z: 40, r: 13, name: 'The Thornwood Clearing' },
});

// Solid things: axis-aligned boxes { x, z, hw, hd, h } (centre, half-width, half-depth, height)
// and circles { x, z, r }.
const BOXES = [
  { x: -9, z: -1, hw: 2.2, hd: 1.8, h: 2.6, color: 0x7b5a44 }, // cottage
  { x: 10, z: 1, hw: 1.8, hd: 2.2, h: 2.4, color: 0x84604a }, // cottage
  { x: -6, z: 14, hw: 0.8, hd: 0.8, h: 1.1, color: 0x6b6a72 }, // rock
  { x: 6, z: 22, hw: 1.0, hd: 0.7, h: 1.2, color: 0x6b6a72 }, // rock
  { x: -7, z: 36, hw: 1.2, hd: 1.2, h: 1.4, color: 0x5d5c66 }, // rock
  { x: 9, z: 40, hw: 0.9, hd: 0.9, h: 0.9, color: 0x5d5c66 }, // rock
];
const CIRCLES = [
  { x: -4, z: 18, r: 0.5 },
  { x: 4, z: 26, r: 0.5 },
  { x: -10, z: 44, r: 0.5 },
  { x: 11, z: 33, r: 0.5 },
  { x: -3, z: 50, r: 0.5 },
];

export function install(game) {
  const { scene } = game.three;
  const root = new THREE.Group();
  root.name = 'world:placeholder';
  scene.add(root);

  // Dusk: sky colour, fog, a warm key light and a cool soft fill.
  const sky = new THREE.Color(0x3a3c66);
  scene.background = sky;
  scene.fog = new THREE.Fog(0x3a3c66, 26, 80);
  const hemi = new THREE.HemisphereLight(0x9aa2e6, 0x3a4528, 2.2);
  const key = new THREE.DirectionalLight(0xffb067, 2.6);
  key.position.set(-18, 14, -10);
  root.add(hemi, key);
  globalTint.setRGB(1, 0.94, 0.88); // sprites take a little of the dusk light

  const mat = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const groundGeo = new THREE.PlaneGeometry(BOUNDS.maxX - BOUNDS.minX + 40, BOUNDS.maxZ - BOUNDS.minZ + 40, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(groundGeo, mat(0x55794a));
  ground.position.set((BOUNDS.minX + BOUNDS.maxX) / 2, 0, (BOUNDS.minZ + BOUNDS.maxZ) / 2);
  root.add(ground);
  const pathGeo = new THREE.PlaneGeometry(3.2, BOUNDS.maxZ - BOUNDS.minZ, 1, 1);
  pathGeo.rotateX(-Math.PI / 2);
  const path = new THREE.Mesh(pathGeo, mat(0x8a6a48));
  path.position.set(0, 0.01, (BOUNDS.minZ + BOUNDS.maxZ) / 2);
  root.add(path);
  const clearGeo = new THREE.CircleGeometry(AREAS.clearing.r, 18);
  clearGeo.rotateX(-Math.PI / 2);
  const clearing = new THREE.Mesh(clearGeo, mat(0x6a7e48));
  clearing.position.set(AREAS.clearing.x, 0.005, AREAS.clearing.z);
  root.add(clearing);

  for (const b of BOXES) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.hw * 2, b.h, b.hd * 2), mat(b.color));
    m.position.set(b.x, b.h / 2, b.z);
    root.add(m);
  }
  // Placeholder trees: one instanced trunk + crown (WORLD makes the real ones).
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.3, 2, 6), mat(0x4a3526), CIRCLES.length);
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1.4, 3, 7), mat(0x2f5a3a), CIRCLES.length);
  const m4 = new THREE.Matrix4();
  CIRCLES.forEach((c, i) => {
    trunks.setMatrixAt(i, m4.makeTranslation(c.x, 1, c.z));
    crowns.setMatrixAt(i, m4.makeTranslation(c.x, 3.2, c.z));
  });
  root.add(trunks, crowns);

  function collide(e) {
    const r = e.radius || 0.3;
    for (const b of BOXES) {
      const cx = Math.max(b.x - b.hw, Math.min(e.pos.x, b.x + b.hw));
      const cz = Math.max(b.z - b.hd, Math.min(e.pos.z, b.z + b.hd));
      const dx = e.pos.x - cx;
      const dz = e.pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        e.pos.x = cx + (dx / d) * r;
        e.pos.z = cz + (dz / d) * r;
      } else {
        // centre inside the box: out by the nearest side
        const out = [
          [b.x - b.hw - r - e.pos.x, 0],
          [b.x + b.hw + r - e.pos.x, 0],
          [0, b.z - b.hd - r - e.pos.z],
          [0, b.z + b.hd + r - e.pos.z],
        ].sort((p, q) => Math.abs(p[0] + p[1]) - Math.abs(q[0] + q[1]))[0];
        e.pos.x += out[0];
        e.pos.z += out[1];
      }
    }
    for (const c of CIRCLES) {
      const dx = e.pos.x - c.x;
      const dz = e.pos.z - c.z;
      const min = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-4;
      e.pos.x = c.x + (dx / d) * min;
      e.pos.z = c.z + (dz / d) * min;
    }
    e.pos.x = Math.max(BOUNDS.minX + r, Math.min(BOUNDS.maxX - r, e.pos.x));
    e.pos.z = Math.max(BOUNDS.minZ + r, Math.min(BOUNDS.maxZ - r, e.pos.z));
  }

  // Segment a→b against every box (slab test) and circle.
  function lineOfSight(a, b) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    for (const bx of BOXES) {
      let t0 = 0;
      let t1 = 1;
      let blocked = true;
      for (const [p, d, lo, hi] of [
        [a.x, dx, bx.x - bx.hw, bx.x + bx.hw],
        [a.z, dz, bx.z - bx.hd, bx.z + bx.hd],
      ]) {
        if (Math.abs(d) < 1e-9) {
          if (p < lo || p > hi) {
            blocked = false;
            break;
          }
        } else {
          let ta = (lo - p) / d;
          let tb = (hi - p) / d;
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) {
            blocked = false;
            break;
          }
        }
      }
      if (blocked) return false;
    }
    for (const c of CIRCLES) {
      const l2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / l2));
      const px = a.x + dx * t - c.x;
      const pz = a.z + dz * t - c.z;
      if (px * px + pz * pz < c.r * c.r) return false;
    }
    return true;
  }

  function areaAt(p) {
    let best = null;
    let bd = Infinity;
    for (const [k, a] of Object.entries(AREAS)) {
      const d = Math.hypot(p.x - a.x, p.z - a.z);
      if (d <= a.r && d < bd) {
        best = k;
        bd = d;
      }
    }
    return best;
  }

  return {
    name: 'world',
    placeholder: true,
    root,
    bounds: BOUNDS,
    spawns: SPAWNS,
    areas: AREAS,
    colliders: { boxes: BOXES, circles: CIRCLES },
    groundAt: () => 0,
    collide,
    lineOfSight,
    areaAt,
    update() {},
    render() {},
    dispose() {
      root.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material) for (const m of [].concat(o.material)) m.dispose?.();
      });
      root.removeFromParent();
      scene.background = null;
      scene.fog = null;
    },
  };
}
