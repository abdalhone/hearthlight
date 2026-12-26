// What you build, in 3D: walls, spikes, tar, gates, towers. Used in the fight and on the build screen.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DOORS } from './data.js';
import { flesh } from './surface.js';

export function createThings(lib, hallMat) {
  const bone = flesh(new THREE.MeshStandardMaterial({ color: '#d9d3bd', emissive: '#14261a', roughness: 0.5 }), { rim: '#9fe0ff', rimK: 0.5, through: 0.8 });
  const iron = new THREE.MeshStandardMaterial({ color: '#59607a', metalness: 0.9, roughness: 0.38 });
  const plate = new THREE.MeshStandardMaterial({ color: '#4b4254', emissive: '#3a0d12', metalness: 0.6, roughness: 0.45 });
  const tar = new THREE.MeshStandardMaterial({ color: '#1a1026', emissive: '#150a20', roughness: 0.09, metalness: 0.2, envMapIntensity: 1.6, polygonOffset: true, polygonOffsetFactor: -1 });
  const cold = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fe9ff').multiplyScalar(4) });
  const spike = new THREE.ConeGeometry(0.11, 1.1, 9).translate(0, 0.55, 0);
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const piece = (name, sx, sy, sz) => {
    const g = new THREE.Group();
    for (const o of lib.pieces[name]) {
      const m = new THREE.Mesh(o.geometry, hallMat);
      m.applyMatrix4(o.matrixWorld);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    g.scale.set(sx, sy, sz);
    return g;
  };
  const plateGeo = new THREE.CylinderGeometry(1.05, 1.15, 0.1, 8);
  const tarGeo = new THREE.CircleGeometry(2.4, 28).rotateX(-Math.PI / 2);
  {
    const p = tarGeo.attributes.position;
    for (let i = 1; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      const k = 0.88 + 0.1 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7);
      p.setXYZ(i, p.getX(i) * k, 0, p.getZ(i) * k);
    }
  }
  const bar = new THREE.CylinderGeometry(0.07, 0.07, 2.9, 10);
  const cross = new RoundedBoxGeometry(2.3, 0.14, 0.14, 3, 0.04);
  const skull = new THREE.SphereGeometry(0.42, 24, 18);
  const MAKE = {
    wall() {
      const g = piece('barrier', 1, 1.35, 1.4);
      const out = new THREE.Group();
      out.add(g);
      for (let i = 0; i < 7; i++) {
        const s = mesh(spike, bone, -1.7 + i * 0.57, 1.35, 0);
        s.scale.setScalar(0.62);
        s.rotation.z = (i % 2 ? 1 : -1) * 0.18;
        out.add(s);
      }
      return out;
    },
    spikes() {
      const g = new THREE.Group();
      const p = mesh(plateGeo, plate);
      p.castShadow = false;
      const sp = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const a = i * 1.05;
        const c = mesh(spike, bone, i ? Math.sin(a) * 0.62 : 0, 0, i ? Math.cos(a) * 0.62 : 0);
        c.scale.setScalar(1.3);
        sp.add(c);
      }
      g.add(p, sp);
      g.sp = sp;
      g.plate = p;
      return g;
    },
    tar() {
      const m = mesh(tarGeo, tar, 0, 0.09, 0);
      m.castShadow = false;
      const g = new THREE.Group();
      g.add(m);
      return g;
    },
    gate() {
      const g = new THREE.Group();
      for (let i = -3; i <= 3; i++) g.add(mesh(bar, iron, i * 0.34, 1.45, 0));
      for (const y of [0.6, 1.5, 2.4]) g.add(mesh(cross, iron, 0, y, 0));
      return g;
    },
    tower() {
      const g = piece('column', 1.8, 1.45, 1.8);
      const out = new THREE.Group();
      out.add(g);
      const s = mesh(skull, bone, 0, 2.45, 0);
      s.scale.set(1, 1.05, 1.1);
      out.add(s);
      const jaw = mesh(new RoundedBoxGeometry(0.42, 0.22, 0.4, 3, 0.07), bone, 0, 2.1, 0.14);
      out.add(jaw);
      for (const x of [-0.16, 0.16]) out.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), cold, x, 2.48, 0.4));
      return out;
    },
  };
  return {
    bone,
    spike,
    make(t) {
      const g = MAKE[t.k]();
      g.position.set(t.x, 0.02, t.z);
      g.rotation.y = t.r ? Math.PI / 2 : 0;
      if (t.k === 'gate') {
        const d = DOORS.find((q) => q.name === t.door);
        const n = (t.n || 0) * 0.3;
        g.position.x = d.x ? d.x + Math.sign(d.x) * (0.1 + n) : 0;
        g.position.z = d.x ? d.z : d.z + 0.1 + n;
      }
      return g;
    },
  };
}
