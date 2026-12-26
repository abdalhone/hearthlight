// The five people: heads by Kay Lousberg (CC0), everything they wear built here in code on the same skeleton.
// Each piece hangs from one bone, so nothing needs skinning; one material, colours in the vertices.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';

const col = new THREE.Color();
export function paint(geo, hex, fn = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col.set(fn ? fn(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)) || hex : hex);
    a.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
const at = (g, x, y, z) => g.translate(x, y, z);
const lathe = (pts, sz = 0.82) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 18).scale(1, 1, sz);
const box = (w, h, d, x, y, z) => at(new THREE.BoxGeometry(w, h, d), x, y, z);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => at(new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz), x, y, z);
// a limb along x (arms) or y (legs)
function limb(r0, r1, a, b, axis, fixed) {
  const len = Math.abs(b - a);
  const g = new THREE.CylinderGeometry(r1, r0, len, 12, 1);
  const c0 = at(new THREE.SphereGeometry(r0, 12, 8), 0, -len / 2, 0);
  const c1 = at(new THREE.SphereGeometry(r1, 12, 8), 0, len / 2, 0);
  const m = mergeGeometries([g, c0, c1].map((q) => { const k = q.toNonIndexed(); k.deleteAttribute('uv'); return k; }));
  if (axis === 'x') { m.rotateZ(b > a ? -Math.PI / 2 : Math.PI / 2); return at(m, (a + b) / 2, fixed[0], fixed[1]); }
  if (b < a) m.rotateX(Math.PI);
  return at(m, fixed[0], (a + b) / 2, fixed[1]);
}
const torsoR = (y) => { // the body's half width at a height, everything worn follows it
  const k = [[0.36, 0.3], [0.5, 0.335], [0.66, 0.335], [0.85, 0.31], [1.0, 0.275], [1.12, 0.22], [1.2, 0.13]];
  for (let i = 1; i < k.length; i++) if (y <= k[i][0]) { const t = (y - k[i - 1][0]) / (k[i][0] - k[i - 1][0]); return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * t; }
  return 0.13;
};
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

// look: { head, skin, hair, top, topKind, under, bottom, bottomKind, shoes, extras: [], build }
export function outfit(look, headData) {
  const parts = {}; // bone -> [geometry]
  const add = (bone, g, hex, fn) => (parts[bone] ||= []).push(paint(g, hex, fn));
  const { skin, top, bottom } = look;
  const tk = look.topKind;
  const b = look.build || 1;
  const band = tk === 'stripes' ? (x, y) => (Math.floor(y * 13) % 2 ? look.under : top) : null;
  // torso, in two pieces so it can bend
  const ring = (y, k = 1) => [torsoR(y) * b * k, y];
  add('spine', lathe([[0.001, 0.46], ring(0.47, 0.96), ring(0.5, 1.03), ring(0.56), ring(0.62), ring(0.68), ring(0.74), ring(0.8), ring(0.86), ring(0.92)]), top, band);
  add('chest', lathe([ring(0.8, 0.98), ring(0.86, 1.005), ring(0.92), ring(0.98), ring(1.04), ring(1.09), ring(1.14), [0.15, 1.19], [0.001, 1.21]]), top, band);
  add('chest', at(new THREE.CylinderGeometry(0.115, 0.13, 0.16, 12), 0, 1.23, 0), skin);
  // arms
  const short = tk === 'tee' || tk === 'polo';
  for (const [s, L] of [[1, 'l'], [-1, 'r']]) {
    const U = `upperarm${L}`;
    const W = `lowerarm${L}`;
    if (short) {
      add(U, limb(0.115, 0.12, s * 0.2, s * 0.36, 'x', [1.1, 0]), top);
      add(U, limb(0.08, 0.075, s * 0.3, s * 0.46, 'x', [1.11, 0]), skin);
      add(W, limb(0.078, 0.07, s * 0.45, s * 0.72, 'x', [1.11, 0]), skin);
    } else {
      add(U, limb(0.115, 0.1, s * 0.2, s * 0.46, 'x', [1.105, 0]), top);
      add(W, limb(0.1, 0.088, s * 0.45, s * 0.68, 'x', [1.11, 0]), top);
      add(W, at(new THREE.CylinderGeometry(0.098, 0.098, 0.05, 12).rotateZ(Math.PI / 2), s * 0.715, 1.11, 0), tk === 'shirt' ? shade(top, 1.12) : shade(top, 0.8));
    }
    add(`hand${L}`, ball(0.092, s * 0.81, 1.11, 0.0, 1.1, 0.85, 0.95), skin);
    add(`hand${L}`, ball(0.036, s * 0.8, 1.11, 0.09, 1.3, 0.9, 1.2), skin);
  }
  // legs
  const skirt = look.bottomKind === 'skirt' || look.bottomKind === 'dress';
  const shorts = look.bottomKind === 'shorts';
  const jeans = look.bottomKind === 'jeans';
  const leg = skirt ? look.tights || skin : bottom;
  add('hips', lathe([[0.001, 0.36], [0.24, 0.37], [0.3 * b, 0.42], [0.325 * b, 0.5], [0.3 * b, 0.58]]), skirt ? bottom : bottom);
  for (const [s, L] of [[1, 'l'], [-1, 'r']]) {
    const x = s * 0.17;
    add(`upperleg${L}`, limb(0.135, 0.125, 0.47, 0.3, 'y', [x, 0]), leg);
    add(`lowerleg${L}`, limb(shorts || skirt ? 0.095 : 0.122, shorts || skirt ? 0.085 : 0.125, 0.29, 0.15, 'y', [x, 0]), shorts ? skin : leg);
    if (jeans) add(`lowerleg${L}`, at(new THREE.CylinderGeometry(0.136, 0.136, 0.05, 14), x, 0.14, 0), shade(bottom, 1.45));
    // shoes: a white sole, a round toe
    add(`foot${L}`, ball(0.12, x, 0.085, 0.055, 0.98, 0.72, 1.55), look.shoes);
    add(`foot${L}`, at(new THREE.CylinderGeometry(0.119, 0.122, 0.045, 16).scale(1, 1, 1.55), x, 0.024, 0.055), look.sole || '#f2efe8');
  }
  if (skirt) add('hips', lathe([[0.3, 0.34], [0.37 * b, 0.235], [0.41 * b, 0.235], [0.395 * b, 0.3], [0.365 * b, 0.42], [0.35 * b, 0.5], [0.3 * b, 0.6]], 0.86), bottom);
  // the hem of the top, over the waist
  add('spine', at(new THREE.TorusGeometry(torsoR(0.49) * b * 0.99, 0.022, 6, 20).rotateX(Math.PI / 2).scale(1, 1, 0.82), 0, 0.485, 0), shade(top, 0.82));

  const front = (y, extra = 0) => torsoR(y) * b * 0.82 + extra;
  if (tk === 'hoodie') {
    add('chest', at(new THREE.TorusGeometry(0.17, 0.075, 8, 16).rotateX(Math.PI / 2).scale(1.12, 1, 1), 0, 1.17, -0.03), shade(top, 0.9));
    add('chest', ball(0.17, 0, 1.1, -0.21, 1.25, 0.95, 0.75), shade(top, 0.9));
    for (const s of [1, -1]) add('chest', box(0.018, 0.17, 0.018, s * 0.06, 1.0, front(1.0, 0.02)), '#f4f0e6');
    add('spine', box(0.32, 0.15, 0.05, 0, 0.62, front(0.62, -0.005)), shade(top, 0.86));
  } else if (tk === 'shirt' || tk === 'polo') {
    for (const s of [1, -1]) add('chest', box(0.13, 0.05, 0.13, 0, 0, 0).rotateZ(s * 0.5).rotateY(s * 0.55).translate(s * 0.085, 1.17, 0.13), shade(top, 1.2));
    for (const y of tk === 'polo' ? [1.05, 0.99] : [0.98, 0.88]) add('chest', ball(0.016, 0, y, front(y, 0.004)), '#fbf7ec');
    if (tk === 'shirt') for (const y of [0.78, 0.68, 0.58]) add('spine', ball(0.016, 0, y, front(y, 0.004)), '#fbf7ec');
  } else if (tk === 'cardigan' || tk === 'jacket') {
    // open at the front: a strip of what is worn below
    const strip = (y0, y1, bone) => {
      const g = new THREE.BoxGeometry(0.17, y1 - y0, 0.05, 1, 4, 1).translate(0, (y0 + y1) / 2, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + front(p.getY(i), -0.018));
      g.computeVertexNormals();
      add(bone, g, look.under);
      for (const s of [1, -1]) {
        const e = new THREE.BoxGeometry(0.035, y1 - y0, 0.05, 1, 4, 1).translate(s * 0.1, (y0 + y1) / 2, 0);
        const q = e.attributes.position;
        for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) + front(q.getY(i), -0.01));
        e.computeVertexNormals();
        add(bone, e, shade(top, tk === 'jacket' ? 0.72 : 1.22));
      }
    };
    strip(0.49, 0.88, 'spine');
    strip(0.88, 1.15, 'chest');
    if (tk === 'jacket') for (const s of [1, -1]) add('chest', box(0.09, 0.05, 0.16, 0, 0, 0).rotateZ(-s * 0.35).translate(s * 0.14, 1.19, 0.02), shade(top, 0.72));
  } else if (tk === 'stripes' || tk === 'sweater' || tk === 'tee') {
    add('chest', at(new THREE.TorusGeometry(0.135, 0.028, 8, 18).rotateX(Math.PI / 2), 0, 1.19, 0), tk === 'stripes' ? look.under : shade(top, 0.8));
    if (tk === 'tee' && look.under) add('chest', new THREE.CylinderGeometry(0.075, 0.075, 0.02, 20).rotateX(Math.PI / 2).translate(0, 0.94, front(0.94, -0.002)), look.under);
  }
  if (look.bottomKind === 'dress') add('spine', at(new THREE.TorusGeometry(torsoR(0.6) * b * 1.0, 0.022, 6, 20).rotateX(Math.PI / 2).scale(1, 1, 0.82), 0, 0.6, 0), look.under || shade(top, 0.6));

  // head
  const h = headData[look.head === 'curly' || look.head === 'clean' ? 'bald' : look.head];
  const noBeard = look.head === 'curly' || look.head === 'clean';
  const P = [];
  const N = [];
  const C = [];
  const E = { P: [], N: [], C: [] }; // the eyes, apart: they close
  const hairC = new THREE.Color(look.hair);
  const skinC = new THREE.Color(skin);
  const ref = { 0: [246, 190, 154], 1: null };
  let hs = 0;
  let hn = 0;
  h.k.forEach((k, i) => { if (k === 1) { hs += h.c[i * 3] + h.c[i * 3 + 1] + h.c[i * 3 + 2]; hn++; } });
  ref[1] = hs / Math.max(1, hn);
  for (let t = 0; t < h.i.length; t += 3) {
    const v = [h.i[t], h.i[t + 1], h.i[t + 2]];
    if (noBeard && v.every((i) => h.k[i] === 1 && h.p[i * 3 + 1] < 0.37)) continue;
    const eye = v.every((i) => h.k[i] === 2);
    for (const i of v) {
      if (eye) {
        E.P.push(h.p[i * 3], h.p[i * 3 + 1], h.p[i * 3 + 2]);
        E.N.push(h.n[i * 3], h.n[i * 3 + 1], h.n[i * 3 + 2]);
        E.C.push(0.012, 0.01, 0.014);
        continue;
      }
      P.push(h.p[i * 3], h.p[i * 3 + 1], h.p[i * 3 + 2]);
      N.push(h.n[i * 3], h.n[i * 3 + 1], h.n[i * 3 + 2]);
      const sum = h.c[i * 3] + h.c[i * 3 + 1] + h.c[i * 3 + 2];
      if (h.k[i] === 0) { const q = Math.min(1.12, sum / 575); C.push(skinC.r * q, skinC.g * q, skinC.b * q); }
      else if (h.k[i] === 1 || h.k[i] === 9) { const q = Math.max(0.75, Math.min(1.25, sum / ref[1])); C.push(hairC.r * q, hairC.g * q, hairC.b * q); }
      else { col.setRGB(h.c[i * 3] / 255, h.c[i * 3 + 1] / 255, h.c[i * 3 + 2] / 255, THREE.SRGBColorSpace); C.push(col.r, col.g, col.b); }
    }
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  hg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  hg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const head = [hg];
  const addH = (g, hex) => head.push(paint(g, hex));
  if (look.head === 'curly') {
    let k = 7;
    const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) {
      const a = i * 2.399;
      const y = 1 - (i / 46) * 1.25;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const [x, yy, z] = [Math.cos(a) * r * 0.45, 0.52 + y * 0.42, Math.sin(a) * r * 0.42 - 0.04];
      if (z > 0.12 && yy < 0.76) continue;
      addH(new THREE.IcosahedronGeometry(0.125 + rnd() * 0.035, 1).translate(x, yy, z), shade(look.hair, 0.85 + rnd() * 0.3));
    }
  }
  const ex = look.extras || [];
  if (ex.includes('glasses')) {
    for (const s of [1, -1]) addH(new THREE.TorusGeometry(0.1, 0.017, 6, 20).translate(s * 0.185, 0.41, 0.5), look.glasses || '#2b2b33');
    addH(box(0.17, 0.02, 0.02, 0, 0.42, 0.51), look.glasses || '#2b2b33');
    for (const s of [1, -1]) addH(box(0.02, 0.02, 0.45, s * 0.33, 0.43, 0.29).rotateY(s * 0.22).translate(s * 0.0, 0, 0), look.glasses || '#2b2b33');
  }
  if (ex.includes('beanie')) {
    const k = look.head === 'clean' || look.head === 'bald' ? 1 : 1.11; // over the hair
    addH(new THREE.SphereGeometry(0.53 * k, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.46).scale(1.0, 0.86 * k, 0.98).translate(0, 0.62, -0.02), look.hat || '#b8503c');
    addH(new THREE.TorusGeometry(0.515 * k, 0.055, 8, 22).rotateX(Math.PI / 2).scale(1, 1.5, 0.98).translate(0, 0.66, -0.02), shade(look.hat || '#b8503c', 0.8));
  }
  if (ex.includes('ponytail')) {
    addH(ball(0.1, 0, 0.62, -0.5), look.hat || '#d8574b');
    addH(ball(0.17, 0, 0.42, -0.62, 0.9, 1.7, 0.8), look.hair);
  }
  if (ex.includes('scarf')) add('chest', at(new THREE.TorusGeometry(0.19, 0.075, 8, 18).rotateX(Math.PI / 2), 0, 1.2, 0.01), look.hat || '#c8553d');
  if (ex.includes('apron')) {
    const g = new THREE.BoxGeometry(0.34, 0.42, 0.04, 1, 4, 1).translate(0, 0.7, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + front(p.getY(i), 0.012));
    add('spine', g, '#efe6d2');
  }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.Float32BufferAttribute(E.P, 3));
  eg.setAttribute('normal', new THREE.Float32BufferAttribute(E.N, 3));
  eg.setAttribute('color', new THREE.Float32BufferAttribute(E.C, 3));
  let ey = 0;
  for (let i = 1; i < E.P.length; i += 3) ey += E.P[i] / (E.P.length / 3);
  eg.translate(0, -ey, 0);
  const merged = {};
  for (const [bone, gs] of Object.entries(parts)) merged[bone] = mergeGeometries(gs);
  merged.head = mergeGeometries(head.map((g) => (g.index ? g.toNonIndexed() : g)));
  merged.eyes = eg;
  eg.userData.y = ey;
  return merged;
}

export const personMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });

export function buildPerson(look, rig, headData, { shadows = true } = {}) {
  const model = cloneRig(rig);
  model.updateMatrixWorld(true);
  const bones = {};
  model.traverse((o) => { if (o.name) bones[o.name] = o; });
  const mat = personMaterial.clone();
  const geos = outfit(look, headData);
  const inv = new THREE.Matrix4();
  let eyes = null;
  let headMesh = null;
  for (const [name, g] of Object.entries(geos)) {
    if (name === 'eyes') { eyes = new THREE.Mesh(g, mat); eyes.position.y = g.userData.y; eyes.frustumCulled = false; continue; }
    const bone = bones[name];
    if (!bone) throw new Error(`no bone ${name}`);
    if (name !== 'head') g.applyMatrix4(inv.copy(bone.matrixWorld).invert());
    const m = new THREE.Mesh(g, mat);
    m.castShadow = shadows;
    m.frustumCulled = false;
    if (name === 'head') { m.scale.setScalar(0.88); headMesh = m; }
    bone.add(m);
  }
  headMesh.add(eyes);
  model.scale.setScalar(look.height || 1);
  return { model, bones, eyes, headMesh, material: mat, mixer: new THREE.AnimationMixer(model), dispose() { for (const g of Object.values(geos)) g.dispose(); mat.dispose(); } };
}
