// What grew in the old hall: ivy, grass, ferns, glowing mushrooms, boulders, crystals. And the moon through the roof.
// All of it is made in code, once, and drawn in a few instanced meshes. Nothing here blocks anyone.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng } from './rng.js';
import { DOORS, HALL, PILLARS } from './data.js';
import { flesh, POOLS, stone, U } from './surface.js';

export function buildGreen() {
  const g = new THREE.Group();
  const rng = createRng(77);
  const R = (a, b) => rng.range(a, b);
  const o = new THREE.Object3D();
  const col = new THREE.Color();
  const many = (geo, mat, list, tint) => {
    // in any order, so that a part of them is still spread over the whole hall
    for (let i = list.length - 1; i > 0; i--) {
      const k = rng.int(i + 1);
      [list[i], list[k]] = [list[k], list[i]];
    }
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0, 'YXZ');
      o.scale.setScalar(p.s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (tint) m.setColorAt(i, tint(col, p));
    });
    m.receiveShadow = true;
    m.frustumCulled = false;
    g.add(m);
    return m;
  };
  const free = (x, z) => DOORS.every((d) => Math.hypot(d.x - x, d.z - z) > 3.8) && Math.abs(x) > 2.6 && !(z < -23.5 && Math.abs(x) < 12);
  const leafMat = flesh(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.6 }), { rim: '#9fd0ff', rimK: 0.1, through: 0.9, wind: 0.09 });
  const grassMat = flesh(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.5 }), { rim: '#9fd0ff', rimK: 0.05, through: 0.8, wind: 0.14, up: true });
  const green = (c, p) => c.setHSL(0.24 + R(-0.035, 0.06), R(0.4, 0.62), R(0.13, 0.27) * (p.dim || 1));

  // ---- ivy: vines that wander over the walls, a leaf every hand's breadth ----
  const sh = new THREE.Shape();
  [[0, 0], [0.3, -0.12], [0.5, 0.14], [0.3, 0.36], [0.36, 0.66], [0.12, 0.62], [0, 1], [-0.12, 0.62], [-0.36, 0.66], [-0.3, 0.36], [-0.5, 0.14], [-0.3, -0.12]].forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
  const leaf = new THREE.ShapeGeometry(sh);
  const lp = leaf.attributes.position;
  for (let i = 0; i < lp.count; i++) lp.setZ(i, -Math.abs(lp.getX(i)) * 0.35 - lp.getY(i) ** 2 * 0.18);
  leaf.computeVertexNormals();
  const ivy = [];
  const WALLS = [
    { len: HALL.z, at: (u) => [-22.42, u], ry: Math.PI / 2 }, { len: HALL.z, at: (u) => [22.42, u], ry: -Math.PI / 2 },
    { len: HALL.x, at: (u) => [u, -29.9], ry: 0 }, { len: HALL.x, at: (u) => [u, 29.9], ry: Math.PI },
  ];
  for (const w of WALLS) for (let v = 0; v < (w.len > 25 ? 34 : 17); v++) {
    let u = R(-w.len, w.len);
    const down = rng.range(0, 1) < 0.7;
    let y = down ? R(7.5, 10) : 0.1;
    let a = down ? -Math.PI / 2 : Math.PI / 2;
    const n = 26 + rng.int(46);
    for (let i = 0; i < n; i++) {
      a += R(-0.38, 0.38) + ((down ? -1 : 1) * Math.PI / 2 - a) * 0.12;
      u += Math.cos(a) * 0.14;
      y += Math.sin(a) * 0.14;
      if (y < 0.05 || y > 10 || Math.abs(u) > w.len) break;
      for (let k = 0; k < 2; k++) {
        const q = u + R(-0.24, 0.24);
        const h = y + R(-0.15, 0.15);
        const [x, z] = w.at(q);
        if (h < 4.4 && DOORS.some((d) => Math.hypot(d.x - x, d.z - z) < 2.5)) continue;
        const out = R(0.02, 0.2);
        ivy.push({ x: x + Math.sin(w.ry) * out, y: h, z: z + Math.cos(w.ry) * out, ry: w.ry + R(-0.6, 0.6), rx: R(-0.7, 0.05), rz: Math.PI + R(-0.8, 0.8), s: R(0.2, 0.42), dim: 0.75 + out * 2 });
      }
    }
  }
  const plants = [many(leaf, leafMat, ivy, green)];

  // ---- grass and ferns: at the walls, round the pillars, in the cracks where the moon falls ----
  const blade = (h, w, bend, turn, lean = 0, seg = 3) => {
    const b = new THREE.PlaneGeometry(w, h, 1, seg).translate(0, h / 2, 0);
    const p = b.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = p.getY(i) / h;
      p.setXYZ(i, p.getX(i) * (1 - k * 0.94), p.getY(i) * (1 - k * lean * 0.45), bend * k * k + lean * k * h * 0.7);
    }
    b.rotateY(turn);
    b.computeVertexNormals();
    return b;
  };
  const tuft = mergeGeometries(Array.from({ length: 7 }, (_, i) => blade(R(0.35, 0.75), 0.085, R(0.1, 0.32), i * 0.9 + R(0, 0.5), 0, 2).translate(R(-0.13, 0.13), 0, R(-0.13, 0.13))));
  const frond = (turn) => {
    const parts = [blade(1.1, 0.05, 0.1, 0, 0.8, 5)];
    for (let i = 1; i < 9; i++) for (const s of [-1, 1]) {
      const k = i / 9;
      const l = blade(0.34 * (1 - k * 0.75), 0.11, 0.03, s * 1.25, 0.9, 1);
      l.translate(0, 1.1 * k * (1 - k * 0.36), 0.1 * k * k + 0.8 * k * 0.77);
      parts.push(l);
    }
    return mergeGeometries(parts).rotateY(turn);
  };
  const fern = mergeGeometries(Array.from({ length: 7 }, (_, i) => frond(i * 0.9 + R(-0.2, 0.2))));
  const grass = [];
  const ferns = [];
  const edge = () => {
    if (rng.range(0, 1) < 0.72) return [rng.pick([-1, 1]) * (HALL.x - R(0, 1) ** 2 * 5), R(-HALL.z, HALL.z)];
    return [R(-HALL.x, HALL.x), rng.pick([-1, 1]) * (HALL.z - R(0, 1) ** 2 * 3.5)];
  };
  for (let i = 0; i < 1500; i++) {
    const [x, z] = edge();
    if (free(x, z) && Math.sin(x * 0.9 + z * 0.55) + Math.sin(z * 0.37) > -0.5) grass.push({ x, y: 0.02, z, ry: R(0, 6.3), s: R(0.6, 1.35) });
  }
  for (const p of PILLARS) for (let i = 0; i < 26; i++) {
    const a = R(0, 6.3);
    const r = R(1.45, 2.2);
    grass.push({ x: p.x + Math.sin(a) * r, y: 0.02, z: p.z + Math.cos(a) * r, ry: a, s: R(0.45, 1) });
  }
  for (const [px, pz, pr] of POOLS) for (let i = 0; i < 60; i++) {
    const a = R(0, 6.3);
    const r = Math.sqrt(R(0, 1)) * pr;
    if (free(px + Math.sin(a) * r, pz)) grass.push({ x: px + Math.sin(a) * r, y: 0.02, z: pz + Math.cos(a) * r, ry: a, s: R(0.35, 0.75) });
  }
  for (let i = 0; i < 210; i++) {
    const [x, z] = edge();
    if (free(x, z) && (Math.abs(x) > 19.6 || Math.abs(z) > 27.6)) ferns.push({ x, y: 0.02, z, ry: R(0, 6.3), s: R(0.6, 1.25), dim: 0.85 });
  }
  plants.push(many(tuft, grassMat, grass, green), many(fern, grassMat, ferns, green));

  // ---- boulders: balls pushed about by noise ----
  const ball = mergeVertices(new THREE.IcosahedronGeometry(1, 4).deleteAttribute('uv').deleteAttribute('normal'));
  const bp = ball.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < bp.count; i++) {
    v.fromBufferAttribute(bp, i);
    const n = Math.sin(v.x * 2.3 + 1) * Math.sin(v.y * 2.9) * Math.sin(v.z * 2.1 + 2) * 0.5 + Math.sin(v.x * 6.1 + v.z * 4) * Math.sin(v.y * 5.3) * 0.12 + Math.sin(v.z * 13 + v.x * 9) * 0.025;
    v.multiplyScalar(1 + n);
    bp.setXYZ(i, v.x, v.y * 0.72, v.z);
  }
  ball.computeVertexNormals();
  const rocks = [];
  for (let i = 0; i < 46; i++) {
    const [x0, z] = edge();
    const x = Math.abs(z) > 28 ? x0 : Math.sign(x0) * R(20.6, 22.2);
    if (free(x, z)) rocks.push({ x, y: 0.05, z, ry: R(0, 6.3), rx: R(-0.4, 0.4), s: R(0.2, 0.85) });
  }
  many(ball, stone(new THREE.MeshStandardMaterial({ color: '#6b6472' }), { water: false }), rocks).castShadow = true;

  // ---- mushrooms that glow ----
  const cap = new THREE.SphereGeometry(0.2, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 0.8, 1).translate(0, 0.28, 0);
  const stem = new THREE.CylinderGeometry(0.035, 0.055, 0.3, 7).translate(0, 0.15, 0);
  const shroom = [];
  const spots = [];
  for (let i = 0; i < 26; i++) {
    const [x0, z] = edge();
    const x = Math.abs(z) > 28 ? x0 : Math.sign(x0) * R(20.8, 22);
    if (!free(x, z)) continue;
    spots.push([x, z]);
    for (let k = 0; k < 5; k++) shroom.push({ x: x + R(-0.6, 0.6), y: 0.02, z: z + R(-0.6, 0.6), ry: R(0, 6), rz: R(-0.2, 0.2), s: R(0.5, 1.7) });
  }
  many(cap, flesh(new THREE.MeshStandardMaterial({ color: '#2c8f96', emissive: '#1fd8d0', emissiveIntensity: 1.5, roughness: 0.4 }), { rim: '#bffcff', rimK: 1.2 }), shroom);
  many(stem, new THREE.MeshStandardMaterial({ color: '#a8c8c0', emissive: '#1a6d6a', emissiveIntensity: 0.6 }), shroom);

  // ---- crystals: real glass on the best picture, plain see-through on the others ----
  const glass = new THREE.MeshPhysicalMaterial({ color: '#8fd8ff', roughness: 0.08, metalness: 0, transmission: 1, thickness: 0.9, ior: 1.5, attenuationColor: '#5fc0ff', attenuationDistance: 2.6, emissive: '#1c8fd0', emissiveIntensity: 0.5, envMapIntensity: 1.6, flatShading: true });
  const plain = new THREE.MeshStandardMaterial({ color: '#8fd8ff', roughness: 0.1, emissive: '#1c8fd0', emissiveIntensity: 0.7, transparent: true, opacity: 0.72, flatShading: true });
  const shard = mergeGeometries([new THREE.CylinderGeometry(0.2, 0.26, 1.2, 6, 1, true).translate(0, 0.6, 0), new THREE.ConeGeometry(0.2, 0.45, 6, 1, true).translate(0, 1.425, 0)]);
  // one mesh for each group: real glass costs a second drawing of the hall, so only while a group is in view
  const crystals = [];
  for (const [x, z] of [[-9.8, -26.6], [9.8, -26.6], [-21.3, -8], [21.3, 0], [-21.2, 21], [21.2, 18]]) {
    const shards = [];
    for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + R(-0.2, 0.2);
    shards.push({ x: x + (i ? Math.sin(a) * 0.35 : 0), y: -0.05, z: z + (i ? Math.cos(a) * 0.35 : 0), ry: a, rx: i ? R(0.25, 0.6) : 0.05, s: i ? R(0.5, 0.95) : 1.45 });
    }
    const m = many(shard, plain, shards);
    m.computeBoundingSphere();
    m.frustumCulled = true;
    crystals.push(m);
  }

  // ---- moonlight you can see: beams with drifting dust in them ----
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: U.uT, uN: U.uN, k: { value: 1 } },
    vertexShader: 'varying vec3 n_,v_,w_;varying float h_;void main(){vec4 w=modelMatrix*vec4(position,1.);w_=w.xyz;h_=uv.y;vec4 p=viewMatrix*w;n_=normalMatrix*normal;v_=-p.xyz;gl_Position=projectionMatrix*p;}',
    fragmentShader: `varying vec3 n_,v_,w_;varying float h_;uniform float uT,k;uniform sampler2D uN;void main(){float f=abs(dot(normalize(n_),normalize(v_)));
float n=texture2D(uN,vec2(w_.x+w_.z,w_.y*.35)*.07+uT*vec2(.006,-.004)).a*texture2D(uN,vec2(w_.x-w_.z,w_.y*.2)*.13-uT*.005).a;
float a=pow(f,2.2)*smoothstep(0.,.25,h_)*smoothstep(1.,.6,h_)*(.35+1.7*n)*smoothstep(2.,8.,length(v_));gl_FragColor=vec4(vec3(.5,.7,1.)*a*.24*k,1.);}`,
  });
  const beams = POOLS.map(([x, z, r]) => {
    const h = 17;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, h, 28, 1, true), beamMat);
    b.position.set(x + 0.17 * h, h / 2, z + 0.15 * h);
    // the same slant as the moonlight
    b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.34, 1, 0.3).normalize());
    g.add(b);
    return b;
  });
  return {
    group: g, spots, beams, plants, crystals,
    set(real, part) {
      for (const c of crystals) c.material = real ? glass : plain;
      for (const p of plants) p.count = Math.round(p.instanceMatrix.count * part);
    },
  };
}
