// 3D bodies: the KayKit heroes and the skeleton king share one skeleton and one set of animations.
// (after proto/src/render/actors3d/, made small)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { flesh } from './surface.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const OPTIONAL = {
  knight: ['1H_Sword_Offhand', 'Badge_Shield', 'Rectangle_Shield', 'Round_Shield', 'Spike_Shield', '1H_Sword', '2H_Sword', 'Knight_Helmet', 'Knight_Cape'],
  barbarian: ['1H_Axe_Offhand', 'Barbarian_Round_Shield', '1H_Axe', '2H_Axe', 'Mug', 'Barbarian_Hat', 'Barbarian_Cape'],
  mage: ['Spellbook', 'Spellbook_open', '1H_Wand', '2H_Staff', 'Mage_Hat', 'Mage_Cape'],
  rogue: ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable', 'Rogue_Cape'],
  rogue_hooded: ['Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Knife', 'Throwable', 'Rogue_Cape'],
  skeleton: ['Skeleton_Warrior_Helmet'],
  bones: [],
  bonemage: [],
};
export const LOOK = {
  knight: { body: 'knight', h: 1.85, show: ['1H_Sword', 'Round_Shield', 'Knight_Helmet', 'Knight_Cape'], swing: '1H_Melee_Attack_Slice_Diagonal', hit: 0.38, idle: 'Idle_Combat' },
  barbarian: { body: 'barbarian', h: 2.0, show: ['2H_Axe', 'Barbarian_Hat', 'Barbarian_Cape'], swing: '2H_Melee_Attack_Chop', hit: 0.72, idle: '2H_Melee_Idle' },
  rogue: { body: 'rogue', h: 1.7, show: ['Knife', 'Knife_Offhand', 'Rogue_Cape'], swing: '1H_Melee_Attack_Stab', hit: 0.38, idle: 'Idle_Combat' },
  mage: { body: 'mage', h: 1.75, show: ['2H_Staff', 'Mage_Hat', 'Mage_Cape'], swing: 'Spellcast_Shoot', hit: 0.1, idle: 'Idle_Combat' },
  archer: { body: 'rogue_hooded', h: 1.75, show: ['2H_Crossbow', 'Rogue_Cape'], swing: '2H_Ranged_Shoot', hit: 0.17, idle: '2H_Ranged_Aiming' },
};

const bytes = (b64) => {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
};
export async function loadLibrary(assets) {
  const loader = new GLTFLoader();
  const parse = (k) => loader.parseAsync(bytes(assets[k]), '');
  const lib = { bodies: {}, clips: new Map(), pieces: {} };
  for (const c of (await parse('anims')).animations) lib.clips.set(c.name, c);
  for (const k of Object.keys(OPTIONAL)) {
    const g = await parse(k);
    const box = new THREE.Box3();
    let map = null;
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      map ||= o.material.map;
      if (o.isSkinnedMesh) {
        o.computeBoundingBox();
        box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld));
      }
    });
    lib.bodies[k] = { scene: g.scene, map, height: box.max.y };
  }
  for (const k of Object.keys(assets).filter((n) => n.startsWith('hall_') && n !== 'hall_atlas')) {
    const list = [];
    const g = await parse(k);
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => o.isMesh && list.push(o));
    lib.pieces[k.slice(5)] = list;
  }
  return lib;
}

const _white = new THREE.Color('#ffffff');
export class Actor {
  constructor(lib, body, height, show) {
    const b = lib.bodies[body];
    this.lib = lib;
    this.model = cloneSkinned(b.scene);
    this.mat = flesh(new THREE.MeshStandardMaterial({ map: b.map, emissive: '#000000', roughness: 0.6, metalness: 0.05 }));
    this.bones = {};
    this.parts = {};
    this.height = height;
    this.model.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) {
        this.parts[o.name] = o;
        o.material = this.mat;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        if (OPTIONAL[body].includes(o.name)) o.visible = show.includes(o.name);
      }
    });
    this.model.scale.setScalar(height / b.height);
    // root: at the feet. tilt: turns about the middle of the body (rolls, falls)
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.tilt.position.y = height * 0.45;
    this.model.position.y = -height * 0.45;
    this.tilt.add(this.model);
    this.root.add(this.tilt);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.acts = new Map();
    this.base = null;
    this.over = null;
    this.flash = 0;
    this.flashColor = _white;
  }
  action(name) {
    let a = this.acts.get(name);
    if (!a) {
      a = this.mixer.clipAction(this.lib.clips.get(name));
      a.setEffectiveWeight(0);
      a.play();
      a.w = 0;
      this.acts.set(name, a);
    }
    return a;
  }
  // The body's steady movement: a looping clip.
  loop(name, speed = 1) {
    this.base = name;
    this.baseSpeed = speed;
  }
  // A one-time gesture, played from `from` (s) at `speed`; `hold` keeps its last picture.
  play(name, { from = 0, speed = 1, to = null, hold = false } = {}) {
    const a = this.action(name);
    this.over = { name, t: from, speed, to: to ?? a.getClip().duration - 0.03, hold };
    a.time = from;
  }
  // A gesture whose moment is set from outside, every frame.
  pose(name, time) {
    this.over = { name, t: time, set: true };
  }
  stop() {
    this.over = null;
  }
  update(dt, snap = 14) {
    const o = this.over;
    if (o && !o.set) {
      o.t += dt * o.speed;
      if (o.t >= o.to) {
        if (o.hold) o.t = o.to;
        else this.over = null;
      }
    }
    const top = this.over?.name || null;
    if (top) this.action(top);
    if (this.base) this.action(this.base);
    const k = 1 - Math.exp(-snap * dt);
    for (const [n, a] of this.acts) {
      const want = top ? (n === top ? 1 : 0) : n === this.base ? 1 : 0;
      a.w += (want - a.w) * k;
      if (a.w < 0.004 && !want) a.w = 0;
      a.enabled = a.w > 0;
      a.setEffectiveWeight(a.w);
      if (n === top) {
        a.setEffectiveTimeScale(0);
        a.time = this.over.t;
      } else a.setEffectiveTimeScale(n === this.base ? this.baseSpeed : 0);
    }
    this.mixer.update(dt);
    this.flash = Math.max(0, this.flash - dt * 6);
    this.mat.emissive.copy(this.flashColor).multiplyScalar(Math.min(1, this.flash) * 0.8);
  }
  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.root.removeFromParent();
    this.mat.dispose();
    this.model.traverse((o) => o.isSkinnedMesh && o.skeleton.boneTexture?.dispose());
  }
}

// The skeleton king: a KayKit skeleton at twice a hero's size, a crown, burning eyes, a great sword.
export function makeKing(lib) {
  const k = new Actor(lib, 'skeleton', 3.5, []);
  k.mat.color.set('#cfd8e6');
  const eyes = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5fdcff').multiplyScalar(5) });
  if (k.parts.Skeleton_Warrior_Eyes) k.parts.Skeleton_Warrior_Eyes.material = eyes;
  k.eyes = eyes;
  const gold = new THREE.MeshStandardMaterial({ color: '#e2a93b', metalness: 0.95, roughness: 0.24, emissive: '#5a3305', emissiveIntensity: 0.35 });
  const crown = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.37, 0.16, 16, 1, true), gold);
  gold.side = THREE.DoubleSide;
  crown.add(ring);
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.075, i % 2 ? 0.2 : 0.34, 4), gold);
    const a = (i / 8) * Math.PI * 2;
    s.position.set(Math.sin(a) * 0.395, i % 2 ? 0.16 : 0.22, Math.cos(a) * 0.395);
    crown.add(s);
    if (i % 2 === 0) {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055), eyes);
      gem.position.set(Math.sin(a) * 0.41, 0, Math.cos(a) * 0.41);
      crown.add(gem);
    }
  }
  crown.traverse((o) => (o.castShadow = o.isMesh));
  crown.position.set(0, 0.98, 0);
  crown.scale.setScalar(1.22);
  k.bones.head.add(crown);
  k.crown = crown;
  // the great sword of a knight long dead
  let sword = null;
  lib.bodies.knight.scene.traverse((o) => o.name === '2H_Sword' && (sword = o));
  const blade = sword.clone();
  blade.material = new THREE.MeshStandardMaterial({ map: lib.bodies.knight.map, color: '#a9c4e8', emissive: '#1c5f9c', emissiveIntensity: 0.35, metalness: 0.85, roughness: 0.25 });
  blade.visible = true;
  blade.castShadow = true;
  const grip = new THREE.Group();
  grip.scale.set(1.25, 1.2, 1.25);
  grip.add(blade);
  k.bones.handslotr.add(grip);
  k.blade = blade;
  return k;
}
// Your own: a bone soldier with a sword, a bone mage with a staff.
export function makeMinion(lib, kind) {
  const mage = kind === 'mage';
  const a = new Actor(lib, mage ? 'bonemage' : 'bones', mage ? 1.95 : 1.75, []);
  a.mat.color.set('#bcd6e8');
  for (const n in a.parts) if (n.endsWith('_Eyes')) a.parts[n].material = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5fdcff').multiplyScalar(4) });
  let arm = null;
  const from = lib.bodies[mage ? 'mage' : 'knight'];
  from.scene.traverse((o) => o.name === (mage ? '2H_Staff' : '1H_Sword') && (arm = o));
  const w = arm.clone();
  w.material = new THREE.MeshStandardMaterial({ map: from.map, color: '#a9c4e8', metalness: 0.7, roughness: 0.35 });
  w.visible = w.castShadow = true;
  a.bones.handslotr.add(w);
  a.look = mage ? { swing: 'Spellcast_Shoot', hit: 0.1, idle: 'Idle_Combat' } : { swing: '1H_Melee_Attack_Chop', hit: 0.58, idle: 'Idle_Combat' };
  return a;
}
export function makeHero(lib, kind) {
  const l = LOOK[kind];
  const a = new Actor(lib, l.body, l.h, l.show);
  a.look = l;
  return a;
}
