// What everyone wears. All armour, weapons and capes are made in code and put on in the resting pose.
import * as THREE from 'three';
const V3 = THREE.Vector3;
const M4 = THREE.Matrix4;
const T = (x, y, z) => new M4().makeTranslation(x, y, z);
const TAU = Math.PI * 2;
const STEEL = ['#565b66', 0.9, 0.42];
const DARK = ['#1d1e24', 0.85, 0.5];
const GOLD = ['#8a6a30', 0.9, 0.4];
const BONE = ['#a79c84', 0, 0.75];
const LEATHER = ['#2a211c', 0, 0.85];

// a flat blade from a list of [width to the left, width to the right, height]
function blade(pts, thick) {
  const v = [];
  const tri = (a, b, c) => v.push(...a, ...b, ...c);
  for (let i = 0; i < pts.length - 1; i++) {
    const [l0, r0, y0] = pts[i];
    const [l1, r1, y1] = pts[i + 1];
    for (const s of [1, -1]) {
      const m0 = [(r0 - l0) / 2, y0, s * thick];
      const m1 = [(r1 - l1) / 2, y1, s * thick];
      for (const [x0, x1] of [[-l0, -l1], [r0, r1]]) {
        const a = [x0, y0, 0];
        const b = [x1, y1, 0];
        if (s * (x0 || x1) > 0) (tri(m0, a, b), tri(m0, b, m1));
        else (tri(m0, b, a), tri(m0, m1, b));
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
}
const grip = (k, mat, l = 0.3) => {
  k.add(new THREE.CylinderGeometry(0.018, 0.02, l, 6), 'WristR', LEATHER, { mat });
  k.add(new THREE.IcosahedronGeometry(0.04, 0).translate(0, -l / 2 - 0.02, 0), 'WristR', DARK, { mat });
};
export const WEAPONS = {
  // the tooth: your own weapon, a jagged blade of bone
  fang(k, mat) {
    grip(k, mat);
    const p = [[0.02, 0.05, 0.14], [0.05, 0.1, 0.22], [0.035, 0.08, 0.34], [0.05, 0.11, 0.4], [0.03, 0.085, 0.58], [0.045, 0.115, 0.64], [0.02, 0.085, 0.84], [0.03, 0.11, 0.9], [-0.01, 0.07, 1.14], [-0.06, 0.065, 1.38]];
    k.add(blade(p, 0.028), 'WristR', ['#cfc4ac', 0.1, 0.45], { mat });
    k.add(blade(p.map(([l, r, y]) => [-(r - 0.018), r + 0.006, y]), 0.012), 'WristR', ['#ff3b1f', 0, 0.5, 1.6], { mat });
  },
  sword(k, mat) {
    grip(k, mat, 0.2);
    k.add(new THREE.BoxGeometry(0.26, 0.035, 0.04).translate(0, 0.12, 0), 'WristR', DARK, { mat });
    k.add(blade([[0.035, 0.035, 0.13], [0.032, 0.032, 0.8], [0.002, 0.002, 0.95]], 0.012), 'WristR', ['#7a7f88', 0.95, 0.35], { mat });
  },
  great(k, mat) {
    grip(k, mat, 0.42);
    k.add(new THREE.BoxGeometry(0.42, 0.06, 0.07).translate(0, 0.22, 0), 'WristR', GOLD, { mat });
    k.add(blade([[0.085, 0.085, 0.24], [0.06, 0.06, 0.36], [0.075, 0.075, 1.35], [0.002, 0.002, 1.68]], 0.024), 'WristR', ['#6d727c', 0.95, 0.38], { mat });
  },
  ember(k, mat) {
    WEAPONS.great(k, mat);
    k.add(blade([[0.02, 0.02, 0.3], [0.018, 0.018, 1.4], [0.001, 0.001, 1.6]], 0.03), 'WristR', ['#ff5a1f', 0, 0.5, 2.4], { mat });
  },
  axe(k, mat) {
    k.add(new THREE.CylinderGeometry(0.022, 0.026, 1.5, 6).translate(0, 0.35, 0), 'WristR', LEATHER, { mat });
    const h = blade([[0.02, 0.08, 0.72], [0.02, 0.34, 0.78], [0.02, 0.36, 1.02], [0.02, 0.24, 1.12], [0.02, 0.06, 1.06]], 0.03);
    k.add(h, 'WristR', ['#5b5f68', 0.95, 0.45], { mat });
    k.add(h.clone().rotateY(Math.PI).scale(0.7, 1, 1), 'WristR', ['#5b5f68', 0.95, 0.45], { mat });
  },
  dagger(k, mat) {
    for (const [b, m] of [['WristR', mat], ['WristL', k.socket.L]]) {
      k.add(new THREE.CylinderGeometry(0.016, 0.018, 0.15, 6), b, LEATHER, { mat: m });
      k.add(blade([[0.03, 0.03, 0.08], [0.012, 0.045, 0.3], [-0.02, 0.03, 0.5]], 0.01), b, ['#868c96', 0.95, 0.3], { mat: m });
    }
  },
  staff(k, mat, glow = '#ff6a2a') {
    k.add(new THREE.CylinderGeometry(0.018, 0.026, 1.7, 6).translate(0, 0.35, 0), 'WristR', LEATHER, { mat });
    for (let i = 0; i < 4; i++) k.add(new THREE.ConeGeometry(0.022, 0.3, 4).rotateZ(-0.35).translate(0.08, 1.28, 0).rotateY((i / 4) * TAU), 'WristR', DARK, { mat });
    k.add(new THREE.OctahedronGeometry(0.075).translate(0, 1.34, 0), 'WristR', [glow, 0, 0.3, 3], { mat });
  },
  scythe(k, mat, glow = '#7fdcff') {
    k.add(new THREE.CylinderGeometry(0.02, 0.026, 2, 6).translate(0, 0.35, 0), 'WristR', DARK, { mat });
    k.add(blade([[0.02, 0.05, 1.18], [-0.1, 0.24, 1.26], [-0.32, 0.46, 1.27], [-0.56, 0.64, 1.16], [-0.77, 0.78, 0.98]], 0.02), 'WristR', [glow, 0.3, 0.3, 0.7], { mat });
  },
  bow(k) {
    const mat = k.socket.L;
    k.add(new THREE.TorusGeometry(0.55, 0.018, 5, 14, 2.2).rotateZ(-1.1).translate(-0.4, 0, 0).rotateY(-Math.PI / 2), 'WristL', LEATHER, { mat });
  },
};
const weapon = (k, n, glow, s = 1) => WEAPONS[n](k, k.socket.R.clone().multiply(new M4().makeScale(s, s, s)), glow);

// a torn cloth from the shoulders down
function cape(k, [color, glow = 0], { from = 0.1, long = 1.2, wide = 0.55, flare = 0.5, seed = 1 } = {}) {
  const c = k.at('Neck');
  const v = [];
  const W = 12;
  const H = 9;
  const P = (i, j) => {
    const u = i / W - 0.5;
    const t = j / H;
    const torn = j === H ? 0.16 * Math.abs(Math.sin(i * 2.7 + seed) + 0.6 * Math.sin(i * 5.1)) : 0;
    const w = wide * (0.62 + flare * t);
    const a = u * 2.4 * (1 - t * 0.35);
    return [Math.sin(a) * w * 0.62, c.y - from - long * t + torn, c.z - 0.05 - Math.cos(a) * 0.17 - t * 0.14 + 0.025 * Math.sin(i * 2.1) * t];
  };
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
    if (j === H - 1 && Math.sin(i * 3.3 + seed) > 0.72) continue;
    v.push(...P(i, j), ...P(i, j + 1), ...P(i + 1, j), ...P(i + 1, j), ...P(i, j + 1), ...P(i + 1, j + 1));
  }
  const top = c.y - from;
  k.add(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)), 'Torso', [color, 0, 0.95, glow], { sway: (p) => Math.max(0, (top - p.y) / long) });
}
// a skirt or a robe, hung on the hips
function robe(k, color, { long = 0.85, r0 = 0.2, r1 = 0.42 } = {}) {
  const c = k.at('Hips');
  const g = new THREE.CylinderGeometry(r0, r1, long, 14, 5, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i) / long;
    const f = 1 + 0.09 * t * Math.sin(Math.atan2(p.getX(i), p.getZ(i)) * 7);
    p.setXYZ(i, p.getX(i) * f, p.getY(i) + (t > 0.95 ? 0.07 * Math.abs(Math.sin(p.getX(i) * 23)) : 0), p.getZ(i) * f * 0.85);
  }
  g.translate(c.x, c.y - long / 2 + 0.12, c.z);
  k.add(g, 'Hips', [color, 0, 0.95], { sway: (q) => Math.max(0, (c.y + 0.12 - q.y) / long) * 0.55 });
}
const eyes = (k, color, { y = 0.1, z = 0.115, x = 0.038, r = 0.013, glow = 5 } = {}) => {
  const h = k.at('Head');
  for (const s of [-1, 1]) k.add(new THREE.SphereGeometry(r, 6, 4).scale(1.5, 0.7, 1).translate(h.x + s * x, h.y + y, h.z + z), 'Head', [color, 0, 0.5, glow]);
};
// a closed helm with a slit
function helm(k, m = STEEL, { horns = 0, crown = 0, glow = '#ff7a3a', s = 1 } = {}) {
  const h = k.at('Head');
  const put = (g, c) => k.add(g.scale(s, s, s).translate(h.x, h.y + 0.1, h.z + 0.01), 'Head', c);
  put(new THREE.CylinderGeometry(0.125, 0.135, 0.17, 10).translate(0, -0.03, 0), m);
  put(new THREE.SphereGeometry(0.127, 10, 6, 0, TAU, 0, Math.PI / 2).scale(1, 1.05, 1).translate(0, 0.055, 0), m);
  put(new THREE.BoxGeometry(0.018, 0.22, 0.03).translate(0, 0, 0.128), DARK);
  put(new THREE.BoxGeometry(0.2, 0.02, 0.03).translate(0, 0.045, 0.117), ['#050505', 0, 1]);
  for (const x of [-0.045, 0.045]) put(new THREE.BoxGeometry(0.034, 0.008, 0.012).translate(x, 0.045, 0.13), [glow, 0, 0.5, 5]);
  if (horns) for (const q of [-1, 1]) for (let i = 0; i < 5; i++) put(new THREE.CylinderGeometry(0.034 - i * 0.007, 0.041 - i * 0.007, 0.1, 6).rotateZ(-q * (1.25 - i * 0.33)).translate(q * (0.14 + i * 0.07 - i * i * 0.006), 0.08 + i * i * 0.02, -0.01), BONE);
  if (crown) for (let i = 0; i < crown; i++) {
    const a = (i / crown) * TAU;
    put(new THREE.ConeGeometry(0.02, 0.16 + 0.08 * (i % 2), 4).translate(Math.sin(a) * 0.12, 0.16, Math.cos(a) * 0.12), GOLD);
  }
}
const pauldrons = (k, m = STEEL, { r = 0.13, spikes = 0 } = {}) => {
  for (const s of ['L', 'R']) {
    const p = k.at(`UpperArm${s}`);
    const q = Math.sign(p.x);
    for (let i = 0; i < 3; i++) k.add(new THREE.SphereGeometry(r * (1 - i * 0.1), 8, 5, 0, TAU, 0, 1.5).scale(1.1, 0.75, 1.1).rotateZ(-q * 0.35).translate(p.x + q * (0.015 + i * 0.03), p.y + 0.03 - i * 0.045, p.z), `UpperArm${s}`, m);
    for (let i = 0; i < spikes; i++) k.add(new THREE.ConeGeometry(0.022, 0.2, 5).rotateZ(-q * (0.2 + i * 0.5)).translate(p.x + q * (0.02 + i * 0.07), p.y + 0.16 - i * 0.05, p.z), `UpperArm${s}`, BONE);
  }
};
const shield = (k) => {
  const p = k.at('LowerArmL');
  const g = new THREE.CylinderGeometry(0.36, 0.36, 0.035, 5, 1).rotateX(Math.PI / 2).rotateZ(Math.PI).scale(0.8, 1.15, 1);
  const q = k.at('WristL').sub(p).normalize();
  const mat = new M4().compose(p.clone().addScaledVector(q, 0.16).add(new V3(0, 0, 0.09)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)), new V3(1, 1, 1));
  k.add(g, 'LowerArmL', ['#3a3d46', 0.8, 0.5], { mat });
  k.add(new THREE.ConeGeometry(0.08, 0.09, 6).rotateX(Math.PI / 2).translate(0, 0, 0.05), 'LowerArmL', GOLD, { mat });
};
const fur = (k, color) => {
  const c = k.at('Neck');
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    k.add(new THREE.ConeGeometry(0.06, 0.24, 4).rotateX(2.5).translate(0, -0.02, 0.17).rotateY(a).translate(c.x, c.y - 0.03, c.z - 0.02), 'Torso', [color, 0, 1]);
  }
};
const halo = (k, color, n = 11, r = 0.42) => {
  const c = k.at('Head');
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - 0.5) * 3.9;
    k.add(new THREE.ConeGeometry(0.018, 0.3 - Math.abs(a) * 0.05, 4).translate(0, r, 0).rotateZ(a).translate(c.x, c.y + 0.1, c.z - 0.13), 'Torso', [color, 0, 0.3, 1.8]);
  }
};
const antlers = (k, bone, at, s, c) => {
  const limb = (a, b, r) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r * 0.55, r, d.length(), 5).translate(0, d.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize())).translate(a.x, a.y, a.z);
    k.add(g, bone, c);
  };
  for (const q of [-1, 1]) {
    const p = [[0.05, 0, 0], [0.16, 0.14, -0.03], [0.24, 0.32, -0.02], [0.22, 0.52, 0.04]].map(([x, y, z]) => new V3(q * x * s, y * s, z * s).add(at));
    for (let i = 0; i < 3; i++) limb(p[i], p[i + 1], 0.022 * s * (1 - i * 0.2));
    for (const [i, x, y, z] of [[1, 0.06, 0.13, 0.12], [2, 0.13, 0.12, 0.06], [2, -0.05, 0.14, 0.1]]) limb(p[i], p[i].clone().add(new V3(q * x * s, y * s, z * s)), 0.014 * s);
  }
};
const cloth = (main, second, metal = STEEL) => ({
  Metal: metal, Metal_Dark: DARK, Grey: metal, Gold: GOLD, DarkBrown: LEATHER, Brown: [second, 0, 0.9], Brown2: [main, 0, 0.9], LightBrown: [second, 0, 0.85], Black: ['#101014', 0, 0.8],
  Blue: [main, 0, 0.9], Beige: [second, 0, 0.9], Green: [main, 0, 0.9], LightGreen: [second, 0, 0.9], White: ['#26222a', 0, 0.9], Hair: ['#17131a', 0, 0.9], Hair_White: ['#4a4650', 0, 0.9], Eyebrows: ['#0c0a0c', 0, 1], Eye: ['#0a0808', 0, 0.5], Skin: ['#4c423d', 0, 0.8],
});
const hooded = (main, second, metal) => ({ ...cloth(main, second, metal), Skin: ['#070609', 0, 1], White: ['#08070a', 0, 1] });
const mage = (glow, main, second, more = () => {}) => ({
  body: 'hood', paint: hooded(main, second, DARK), idle: 'Idle_Neutral',
  gear(k) {
    eyes(k, glow);
    robe(k, main);
    cape(k, [second], { long: 1.05 });
    weapon(k, 'staff', glow);
    more(k);
  },
});

export const LOOK = {
  you: {
    body: 'hood', paint: hooded('#1a171f', '#26202a', ['#3a3b44', 0.9, 0.45]), idle: 'Idle_Sword',
    gear(k) {
      eyes(k, '#ff4a22', { glow: 7 });
      cape(k, ['#16121b'], { long: 1.22, wide: 0.6, seed: 4 });
      pauldrons(k, ['#34353e', 0.9, 0.45], { r: 0.1, spikes: 2 });
      weapon(k, 'fang');
      // the arm that eats
      const a = k.at('LowerArmL');
      const b = k.at('WristL');
      for (let i = 0; i < 5; i++) {
        const c = a.clone().lerp(b, 0.15 + i * 0.2);
        k.add(new THREE.ConeGeometry(0.022, 0.13, 4).rotateX(-0.5).translate(c.x, c.y + 0.075, c.z), 'LowerArmL', BONE);
        k.add(new THREE.TorusGeometry(0.05, 0.007, 4, 10).rotateY(Math.PI / 2).translate(c.x, c.y, c.z), 'LowerArmL', ['#ff3b1f', 0, 0.5, 2.2]);
      }
    },
  },
  hollow: {
    body: 'man', paint: { ...cloth('#2e2a26', '#3a332c'), Skin: ['#5a5148', 0, 0.9] }, idle: 'Idle_Sword',
    gear(k) {
      helm(k, ['#3e3a36', 0.7, 0.65], { glow: '#ffb45a' });
      cape(k, ['#2a2320'], { long: 0.7, wide: 0.45, seed: 2 });
      weapon(k, 'sword');
    },
  },
  knight: {
    body: 'king', hide: ['Head'], paint: cloth('#3a1518', '#241b1b'), idle: 'Idle_Sword',
    gear(k) {
      helm(k);
      pauldrons(k);
      cape(k, ['#3a1013'], { long: 1.15, seed: 3 });
      shield(k);
      weapon(k, 'sword', null, 1.12);
    },
  },
  brute: {
    body: 'king', hide: ['Head'], wide: 1.18, paint: cloth('#2c2520', '#39302a', ['#45413e', 0.8, 0.6]), idle: '2H_Melee_Idle',
    gear(k) {
      helm(k, ['#4a4744', 0.8, 0.55], { horns: 1, glow: '#ffd06a' });
      fur(k, '#2c2420');
      pauldrons(k, ['#4a4744', 0.8, 0.55], { r: 0.15 });
      robe(k, '#2a201b', { long: 0.6, r1: 0.34 });
      weapon(k, 'axe');
    },
  },
  berserker: {
    body: 'king', hide: ['Head'], wide: 1.12, paint: { ...cloth('#4a1512', '#2c1512', ['#3a2a28', 0.7, 0.6]) }, idle: '2H_Melee_Idle',
    gear(k) {
      helm(k, ['#3c2624', 0.7, 0.6], { horns: 1, glow: '#ff2a1a' });
      fur(k, '#451612');
      weapon(k, 'great');
    },
  },
  shade: {
    body: 'hood', paint: hooded('#1d2230', '#151823', ['#3c4252', 0.9, 0.4]), idle: 'Idle_Sword',
    gear(k) {
      eyes(k, '#b57bff');
      cape(k, ['#151a29'], { long: 0.95, wide: 0.5, seed: 6 });
      weapon(k, 'dagger');
    },
  },
  archer: {
    body: 'hood', paint: hooded('#2c3026', '#1f211b'), idle: 'Idle_Neutral',
    gear(k) {
      eyes(k, '#e8d27a');
      cape(k, ['#23261d'], { long: 0.8, seed: 8 });
      weapon(k, 'bow');
    },
  },
  pyre: mage('#ff6a2a', '#35130d', '#1e0f0d'),
  frost: mage('#7fdcff', '#1a2a3c', '#131c28'),
  storm: mage('#ffe36a', '#2c2a3c', '#1b1a28'),
  priest: mage('#8dff9a', '#22261f', '#15180f', (k) => {
    antlers(k, 'Head', k.at('Head').add(new V3(0, 0.2, 0)), 0.75, BONE);
  }),
  wolf: { body: 'wolf', paint: { Main: ['#23252c', 0, 0.95], Main_Light: ['#3a3d46', 0, 0.95], Eyes_Black: ['#ff8a3a', 0, 0.5, 5], Nose: ['#08080a', 0, 0.6] }, idle: 'Idle' },
  // ---- the great ones ----
  oswin: {
    body: 'king', hide: ['Head'], wide: 1.1, paint: cloth('#2b2018', '#1f1a18', ['#4a4f5a', 0.95, 0.4]), idle: '2H_Melee_Idle',
    gear(k) {
      helm(k, ['#4a4f5a', 0.95, 0.4], { crown: 9, glow: '#ffc24a', s: 1.05 });
      pauldrons(k, ['#4a4f5a', 0.95, 0.4], { r: 0.17, spikes: 3 });
      cape(k, ['#4a0f12'], { long: 1.35, wide: 0.75, flare: 0.8 });
      robe(k, '#2b1512', { long: 0.75, r1: 0.36 });
      weapon(k, 'ember', null, 1.1);
    },
  },
  ysra: {
    body: 'hood', paint: hooded('#c3d3e6', '#7f97b4', ['#aac4dd', 0.8, 0.3]), idle: 'Idle_Neutral',
    gear(k) {
      eyes(k, '#9fe8ff', { glow: 8 });
      robe(k, '#a9bfd8', { long: 1.05, r1: 0.55 });
      cape(k, ['#8fa9c6'], { long: 1.5, wide: 0.7, flare: 0.9 });
      halo(k, '#8fe6ff');
      weapon(k, 'scythe');
    },
  },
  mourner: { body: 'wolf', paint: { Main: ['#2c2f38', 0, 0.95], Main_Light: ['#70757f', 0, 0.95], Eyes_Black: ['#9fd0ff', 0, 0.5, 7], Nose: ['#08080a', 0, 0.6] }, idle: 'Idle' },
  cernos: {
    body: 'stag', paint: { any: ['#1e1a1a', 0, 0.95], Material: ['#2a2422', 0, 0.95], 'Material.001': ['#1c1818', 0, 0.95], 'Material.003': ['#3c3430', 0, 0.9], 'Material.010': ['#101010', 0, 0.8], 'Material.011': ['#7dffb0', 0, 0.5, 2.5] }, idle: 'Idle',
  },
  hunger: {
    body: 'king', wide: 1.08, paint: { ...cloth('#0d0a10', '#131018', ['#2a2830', 0.95, 0.35]), Skin: ['#1a1517', 0, 0.6], Gold: ['#ff9a3a', 0.5, 0.3, 1.4], Hair_White: ['#08070a', 0, 1], Eye: ['#ff3a1a', 0, 0.5, 8] }, idle: '2H_Melee_Idle',
    gear(k) {
      pauldrons(k, ['#24222a', 0.95, 0.35], { r: 0.16, spikes: 4 });
      cape(k, ['#0c0810'], { long: 1.6, wide: 0.85, flare: 1 });
      halo(k, '#ff4a1f', 13, 0.5);
      // a mouth in the chest
      const c = k.at('Torso');
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        k.add(new THREE.ConeGeometry(0.02, 0.11, 4).rotateZ(a + Math.PI / 2).translate(c.x + Math.cos(a) * 0.1, c.y + 0.08 + Math.sin(a) * 0.12, c.z + 0.17), 'Torso', BONE);
      }
      k.add(new THREE.SphereGeometry(0.09, 10, 8).scale(1, 1.2, 0.35).translate(c.x, c.y + 0.08, c.z + 0.145), 'Torso', ['#ff3b1f', 0, 0.5, 2.6]);
      weapon(k, 'ember', null, 1.1);
    },
  },
};
