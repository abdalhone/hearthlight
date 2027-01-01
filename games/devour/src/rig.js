// Bodies. Three men of one rig, a wolf and a stag (Quaternius, CC0); the heavy sword animations come from another
// rig (KayKit, CC0) and are moved over bone by bone. Body, armour, weapon and cape are melted into one mesh: one drawing each.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const Q = THREE.Quaternion;
const V3 = THREE.Vector3;
const M4 = THREE.Matrix4;
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;

// source bone -> our bone, and the child that gives the limb its direction
const MAP = [
  ['hips', 'Hips'], ['spine', 'Abdomen'], ['chest', 'Torso'], ['head', 'Head'],
  ['upperarml', 'UpperArmL', 'lowerarml', 'LowerArmL'], ['lowerarml', 'LowerArmL', 'wristl', 'WristL'], ['handl', 'WristL', 'from', 'LowerArmL'],
  ['upperarmr', 'UpperArmR', 'lowerarmr', 'LowerArmR'], ['lowerarmr', 'LowerArmR', 'wristr', 'WristR'], ['handr', 'WristR', 'from', 'LowerArmR'],
  ['upperlegl', 'UpperLegL', 'lowerlegl', 'LowerLegL'], ['lowerlegl', 'LowerLegL', 'footl', 'FootL'], ['footl', 'FootL'],
  ['upperlegr', 'UpperLegR', 'lowerlegr', 'LowerLegR'], ['lowerlegr', 'LowerLegR', 'footr', 'FootR'], ['footr', 'FootR'],
];
const MOVED = ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Stab', '2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice', '2H_Melee_Attack_Spin', '2H_Melee_Idle', '2H_Ranged_Aiming', '2H_Ranged_Shoot', 'Blocking', 'Block_Hit', 'Cheer', 'Death_A', 'Dodge_Backward', 'Hit_B', 'Jump_Idle', 'Jump_Start', 'Lie_StandUp', 'Lie_Idle', 'Sit_Chair_StandUp', 'Spellcast_Long', 'Spellcast_Raise', 'Spellcast_Shoot', 'Spellcasting', 'Taunt', 'Taunt_Longer'];

function restOf(scene) {
  scene.updateMatrixWorld(true);
  const inv = scene.matrixWorld.clone().invert();
  const rest = {};
  scene.traverse((o) => {
    if (o.isMesh) return;
    const m = inv.clone().multiply(o.matrixWorld);
    const r = { o, m, p: new V3(), q: new Q(), s: new V3() };
    m.decompose(r.p, r.q, r.s);
    if (o.name) rest[o.name] = r;
  });
  return rest;
}

// Puts the skeleton in the pose the skin was made for. (the files are packed: the skin's own space is not the world's)
function toRest(scene) {
  scene.updateMatrixWorld(true);
  let G = null;
  const want = new Map();
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.skeleton.bones.forEach((b, i) => {
      if (!want.size && !i) G = b.matrixWorld.clone().multiply(o.skeleton.boneInverses[i]);
      if (!want.has(b)) want.set(b, G.clone().multiply(o.skeleton.boneInverses[i].clone().invert()));
    });
  });
  scene.traverse((o) => {
    const w = want.get(o);
    if (w) o.matrix.copy(o.parent.matrixWorld.clone().invert().multiply(w)).decompose(o.position, o.quaternion, o.scale);
    o.updateMatrixWorld(true);
  });
}

export async function loadLibrary(assets) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const lib = { bodies: {}, clips: {} };
  for (const k of ['king', 'hood', 'man', 'wolf', 'stag']) {
    const g = await loader.parseAsync(bytes(assets[k]), '');
    toRest(g.scene);
    lib.bodies[k] = { scene: g.scene, rest: restOf(g.scene) };
    lib.clips[k === 'king' ? 'man' : k] ||= new Map(g.animations.map((c) => [c.name, c]));
  }
  lib.clips.hood = lib.clips.king = lib.clips.man = new Map(
    (await loader.parseAsync(bytes(assets.king), '')).animations.map((c) => [c.name, c]),
  );
  const src = await loader.parseAsync(bytes(assets.anims), '');
  toRest(src.scene);
  const S = restOf(src.scene);
  const D = lib.bodies.king.rest;
  lib.socket = moveOver(src, S, D, lib.clips.king);
  return lib;
}

function moveOver(src, S, D, clips) {
  const order = []; // our bones, parents first
  const walk = (o, parent) => {
    if (o.isMesh) return;
    order.push({ name: o.name, parent, o });
    for (const c of o.children) walk(c, o.name);
  };
  let top = D.Hips.o;
  while (top.parent && top.parent.parent) top = top.parent;
  walk(top, null);
  const map = {};
  for (const [s, d, sc, dc] of MAP) {
    const fix = new Q();
    if (sc && sc !== 'from') {
      const a = D[dc].p.clone().sub(D[d].p).normalize();
      const b = S[sc].p.clone().sub(S[s].p).normalize();
      fix.setFromUnitVectors(a, b);
    } else if (sc) fix.copy(map[dc].fix);
    map[d] = { s, fix, base: fix.clone().multiply(D[d].q), inv: S[s].q.clone().invert() };
  }
  const scale = D.Hips.p.y / S.hips.p.y;
  const srcInv = src.scene.matrixWorld.clone().invert();
  // how the hand closes around a weapon
  const fist = {};
  const hold = clips.get('Idle_Sword');
  for (const t of hold.tracks) {
    const [n, p] = t.name.split('.');
    if (/^(Index|Middle|Ring|Pinky|Thumb)/.test(n) && p === 'quaternion') fist[n] = new Q().fromArray(t.values);
  }
  const mixer = new THREE.AnimationMixer(src.scene);
  for (const c of src.animations.filter((a) => MOVED.includes(a.name))) {
    const act = mixer.clipAction(c).play();
    const n = Math.max(2, Math.ceil(c.duration * 30) + 1);
    const times = Array.from({ length: n }, (_, i) => (i / (n - 1)) * c.duration);
    const out = {};
    for (const b of order) out[b.name] = [];
    const pos = { Hips: [], FootL: [], FootR: [] };
    for (const t of times) {
      act.time = Math.min(t, c.duration - 1e-4);
      mixer.update(0);
      src.scene.updateMatrixWorld(true);
      const W = {};
      const L = {};
      const q = new Q();
      const p = new V3();
      const s = new V3();
      const world = (name) => srcInv.clone().multiply(S[name].o.matrixWorld).decompose(p, q, s);
      let lift = 0;
      for (let pass = 0; pass < 2; pass++) {
        for (const b of order) {
          const r = D[b.name];
          const up = b.parent ? W[b.parent] : null;
          const local = new M4().compose(b.o.position, b.o.quaternion, b.o.scale);
          const m = map[b.name];
          let w = up ? up.clone().multiply(local) : D[b.name].m.clone();
          if (m || fist[b.name]) {
            const wp = new V3().setFromMatrixPosition(w);
            if (m) {
              world(m.s);
              const wq = q.clone().multiply(m.inv).multiply(m.base);
              if (b.name === 'Hips') wp.copy(r.p).add(p.clone().sub(S.hips.p).multiplyScalar(scale)).add(new V3(0, lift, 0));
              const leg = b.name === 'FootL' ? 'LowerLegL' : b.name === 'FootR' ? 'LowerLegR' : null;
              if (leg) wp.setFromMatrixPosition(W[leg].clone().multiply(D[leg].m.clone().invert()).multiply(r.m));
              w = new M4().compose(wp, wq, r.s);
            } else w = up.clone().multiply(new M4().compose(b.o.position, fist[b.name], b.o.scale));
          }
          W[b.name] = w;
          L[b.name] = up ? up.clone().invert().multiply(w) : w;
        }
        if (pass) break;
        // the lowest foot stands as high as it did
        world('footl');
        let low = p.y - S.footl.p.y;
        world('footr');
        low = Math.min(low, p.y - S.footr.p.y);
        const y = (k) => W[k].elements[13] - D[k].p.y;
        lift = Math.max(0, low) * scale - Math.min(y('FootL'), y('FootR'));
      }
      for (const b of order) {
        L[b.name].decompose(p, q, s);
        out[b.name].push(q.x, q.y, q.z, q.w);
        if (pos[b.name]) pos[b.name].push(p.x, p.y, p.z);
      }
    }
    act.stop();
    const tracks = order.filter((b) => b.name && (map[b.name] || fist[b.name] || /Neck|Chest|Shoulder/.test(b.name))).map((b) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, out[b.name]));
    for (const k in pos) tracks.push(new THREE.VectorKeyframeTrack(`${k}.position`, times, pos[k]));
    clips.set(c.name, new THREE.AnimationClip(c.name, c.duration, tracks));
  }
  // how a weapon sits in the hand: [position, turn] in the resting pose of our body
  const sock = (side, hand) => {
    const d = D[`Wrist${side}`];
    const q = S[`handslot${hand}`].q.clone().premultiply(map[`Wrist${side}`].fix.clone().invert());
    const dir = d.p.clone().sub(D[`LowerArm${side}`].p).normalize();
    return new M4().compose(d.p.clone().addScaledVector(dir, 0.085), q, new V3(1, 1, 1));
  };
  return { R: sock('R', 'r'), L: sock('L', 'l') };
}

// ---- one mesh: body + gear ----
// look: { body, paint: { Material: [colour, metal, rough, glow] }, hide: [mesh], gear: (kit) => void }
const col = new THREE.Color();
class Builder {
  constructor(bones) {
    Object.assign(this, { bones, pos: [], nor: [], col: [], aux: [], si: [], sw: [], idx: [] });
  }
  vertex(p, n, c, aux, si, sw) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
    this.aux.push(...aux);
    this.si.push(...si);
    this.sw.push(...sw);
  }
}
export function melt(lib, key, look) {
  lib.melted ||= {};
  if (lib.melted[key]) return lib.melted[key];
  const base = lib.bodies[look.body];
  const scene = cloneSkinned(base.scene);
  const rest = restOf(scene);
  const bones = [];
  const all = [];
  scene.traverse((o) => {
    if (o.isBone) bones.push(o);
    if (o.isMesh) all.push(o);
  });
  const names = bones.map((b) => b.name);
  const B = new Builder(bones);
  const p = new V3();
  const n = new V3();
  const m = new M4();
  const nm = new THREE.Matrix3();
  const tall = { lo: 1e9, hi: -1e9 };
  for (const o of all) {
    if (look.hide?.some((h) => o.name.includes(h) || o.parent.name.includes(h)) || look.drop?.includes(o.material.name)) {
      o.removeFromParent();
      continue;
    }
    const g = o.geometry;
    const own = look.paint?.[o.material.name] || look.paint?.any || ['#' + o.material.color.getHexString(), 0, 0.8];
    col.set(own[0]);
    const aux = [own[1] || 0, own[2] ?? 0.75, own[3] || 0, 0];
    // (a piece without bones of its own hangs on one)
    let up = o.parent;
    while (!o.skeleton && up && !up.isBone) up = up.parent;
    const list = o.skeleton ? o.skeleton.bones.map((b) => names.indexOf(b.name)) : [Math.max(0, names.indexOf(up?.name))];
    const at = o.skeleton?.bones.map((b, i) => rest[b.name].m.clone().multiply(o.skeleton.boneInverses[i]).multiply(o.bindMatrix)) || [scene.matrixWorld.clone().invert().multiply(o.matrixWorld)];
    const start = B.pos.length / 3;
    for (let i = 0; i < g.attributes.position.count; i++) {
      const si = [0, 0, 0, 0];
      const sw = [0, 0, 0, 0];
      let best = 0;
      for (let k = 0; k < 4; k++) {
        const w = o.skeleton ? g.attributes.skinWeight.getComponent(i, k) : k ? 0 : 1;
        const j = o.skeleton ? g.attributes.skinIndex.getComponent(i, k) : 0;
        sw[k] = w;
        si[k] = w ? list[j] : 0;
        if (w > sw[best]) best = k;
      }
      m.copy(at[o.skeleton ? g.attributes.skinIndex.getComponent(i, best) : 0]);
      nm.getNormalMatrix(m);
      p.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m);
      n.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize();
      tall.lo = Math.min(tall.lo, p.y);
      tall.hi = Math.max(tall.hi, p.y);
      B.vertex(p, n, col, aux, si, sw);
    }
    for (const i of g.index.array) B.idx.push(start + i);
    o.removeFromParent();
  }
  // gear is put on in the resting pose, each piece tied to one bone. `sway`: 0..1 down a cape or skirt
  const kit = {
    at: (b) => rest[b].p.clone(), rest, socket: lib.socket, size: tall.hi - tall.lo,
    add(geo, bone, [color, metal = 0, rough = 0.7, glow = 0], { sway = null, mat = null } = {}) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      if (mat) g.applyMatrix4(mat);
      g.computeVertexNormals();
      col.set(color);
      const b = names.indexOf(bone);
      const start = B.pos.length / 3;
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        p.fromBufferAttribute(P, i);
        n.fromBufferAttribute(g.attributes.normal, i);
        B.vertex(p, n, col, [metal, rough, glow, sway ? sway(p) : 0], [b, 0, 0, 0], [1, 0, 0, 0]);
        B.idx.push(start + i);
      }
    },
  };
  look.gear?.(kit);
  const g = new THREE.BufferGeometry();
  const f = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k);
  g.setAttribute('position', f(B.pos, 3));
  g.setAttribute('normal', f(B.nor, 3));
  g.setAttribute('color', f(B.col, 3));
  g.setAttribute('aux', f(B.aux, 4));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(B.si), 4));
  g.setAttribute('skinWeight', f(B.sw, 4));
  g.setIndex(B.idx);
  const mesh = new THREE.SkinnedMesh(g);
  mesh.name = 'Whole';
  scene.add(mesh);
  mesh.bind(new THREE.Skeleton(bones, bones.map((b) => rest[b.name].m.clone().invert())), new M4());
  return (lib.melted[key] = { scene, height: tall.hi - tall.lo });
}

// ---- the skin of everything that lives: metal and glow by vertex, a rim of moonlight, capes that lag behind ----
export const LIGHT = { uYou: { value: new THREE.Vector3(0, 0, -1) }, uT: { value: 0 }, uRim: { value: new THREE.Color('#8fa8ff') } };
function skin() {
  const own = { uDrag: { value: new V3() }, uHot: { value: new THREE.Color(0, 0, 0) }, uBurn: { value: 0 }, uGlow: { value: 1 }, uSee: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  mat.userData = own;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, LIGHT);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux;varying vec3 vAux;varying vec3 vOld;uniform vec3 uDrag;uniform float uT;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
vAux=aux.xyz;vOld=position;
if(aux.w>0.){float k=aux.w;transformed+=uDrag*k*k;transformed.x+=sin(uT*2.3+position.y*4.+position.x*3.)*.05*k;transformed.z+=sin(uT*1.7+position.x*7.)*.07*k;}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vAux;varying vec3 vOld;uniform vec3 uRim,uHot,uYou;uniform float uSee;uniform float uBurn,uGlow,uT;
float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+1.),f.x),f.y),f.z);}`)
      .replace('#include <clipping_planes_fragment>', `if(uSee>0.){float z_=vViewPosition.z;if(z_<uYou.z-.7){float d_=length((-vViewPosition.xy*(uYou.z/max(z_,.1))-uYou.xy)*vec2(1.,.7));if(z_<1.8||(d_<2.&&mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y)*2.,4.)>=(d_<1.4?.5:2.)))discard;}}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float grime=n3(vOld*9.)*.6+n3(vOld*31.)*.4;if(vAux.z<.01)diffuseColor.rgb*=mix(.45,1.15,grime);
if(uBurn>0.){float e=n3(vOld*6.)*.7+n3(vOld*19.)*.3;if(e<uBurn)discard;}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vAux.y+(grime-.5)*.35,.15,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vAux.x;')
      .replace('#include <opaque_fragment>', `
{vec3 V_=normalize(vViewPosition);float f_=pow(1.-saturate(dot(normal,V_)),3.5);
outgoingLight+=uRim*f_*(.3+.7*saturate(normal.y*.8+.3));
outgoingLight+=vColor.rgb*vAux.z*uGlow;
outgoingLight+=uHot*(.35+f_*1.6);
if(uBurn>0.){float e=n3(vOld*6.)*.7+n3(vOld*19.)*.3;outgoingLight+=vec3(2.6,.5,.15)*smoothstep(.09,0.,e-uBurn)*step(.001,uBurn);}
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'skin';
  return mat;
}

export class Actor {
  constructor(lib, key, look, height) {
    const m = melt(lib, key, look);
    this.look = look;
    this.clips = lib.clips[look.body];
    this.model = cloneSkinned(m.scene);
    this.height = height;
    this.bones = {};
    this.mat = skin();
    this.u = this.mat.userData;
    this.model.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isSkinnedMesh) {
        this.mesh = o;
        o.material = this.mat;
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    this.k = height / m.height;
    this.model.scale.setScalar(this.k);
    if (look.wide) this.model.scale.x *= look.wide;
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.tilt.add(this.model);
    this.root.add(this.tilt);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.acts = new Map();
    this.base = this.over = null;
    this.hot = 0;
    this.hotColor = new THREE.Color('#ffffff');
    this.aura = new THREE.Color(0, 0, 0);
    this.drag = new V3();
    this.was = null;
  }
  has(name) { return this.clips.has(name); }
  length(name) { return this.clips.get(name).duration; }
  action(name) {
    let a = this.acts.get(name);
    if (!a) {
      const c = this.clips.get(name);
      if (!c) throw new Error(`no animation ${name} for ${this.look.body}`);
      a = this.mixer.clipAction(c);
      a.setEffectiveWeight(0);
      a.play();
      a.w = 0;
      this.acts.set(name, a);
    }
    return a;
  }
  loop(name, speed = 1) {
    this.base = name;
    this.baseSpeed = speed;
  }
  // a gesture whose moment is set from outside, every frame
  pose(name, time, snap = 18) {
    this.over = { name, t: time, snap };
  }
  free() { this.over = null; }
  update(dt) {
    const top = this.over?.name;
    if (top) this.action(top);
    if (this.base) this.action(this.base);
    const k = 1 - Math.exp(-(this.over?.snap || 11) * dt);
    for (const [n, a] of this.acts) {
      const want = top ? (n === top ? 1 : 0) : n === this.base ? 1 : 0;
      a.w += (want - a.w) * k;
      if (a.w < 0.004 && !want) a.w = 0;
      a.enabled = a.w > 0;
      a.setEffectiveWeight(a.w);
      if (n === top) {
        a.setEffectiveTimeScale(0);
        a.time = Math.min(this.over.t, a.getClip().duration - 0.001);
      } else a.setEffectiveTimeScale(n === this.base ? this.baseSpeed : 0);
    }
    this.mixer.update(dt);
    // the cape stays behind when he goes
    const r = this.root.position;
    if (this.was && dt > 0) {
      const y = this.root.rotation.y;
      const vx = (r.x - this.was.x) / dt;
      const vz = (r.z - this.was.z) / dt;
      const c = Math.cos(y);
      const s = Math.sin(y);
      const f = THREE.MathUtils.clamp((vx * s + vz * c) * 0.1, -0.5, 1.2);
      const q = THREE.MathUtils.clamp((vx * c - vz * s) * 0.08, -0.5, 0.5);
      const e = 1 - Math.exp(-7 * dt);
      this.drag.x += (-q - this.drag.x) * e;
      this.drag.z += (-f - this.drag.z) * e;
      this.drag.y = Math.abs(this.drag.z) * 0.35;
      this.u.uDrag.value.copy(this.drag);
    }
    this.was = { x: r.x, z: r.z };
    this.hot = Math.max(0, this.hot - dt * 7);
    this.u.uHot.value.copy(this.hotColor).multiplyScalar(this.hot * 1.4).add(this.aura);
  }
  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.root.removeFromParent();
    this.mat.dispose();
    this.mesh.skeleton.boneTexture?.dispose();
  }
}
