// A 3D character behind the Billboard's interface (proto/DESIGN.md §5a): whatever drew a
// Billboard draws one of these the same way, and combat, AI, people, growth and the story need not
// know which they got.
//
//   const a = new Actor3D(look, spec, instance, { shadow, ghost })
//   a.root                                 in the scene, at the entity's feet
//   a.update({ x, y, z, facing, camYaw, camPitch, anim, elapsed, speed, fx,   // the Billboard's
//              entity, time, dt, guarding, localLight })                      // and what 3D adds
//   a.topOf(out) / a.heightM / a.dispose()
//   a.cue('PickUp' | 'Interact' | 'Cheer' | …, seconds)   a one-shot gesture
//   a.bladeTip(out) / a.handPos(out)      world points the effects follow (slash trail, sparks)
//
// What the 3D body reads from the entity: its action (`busy`: attack timing, roll direction,
// hurt, stagger, block), alive, velocity and facing; the guard (passed in by the view). From
// `fx` it keeps flash, flashColor, tint (FIGHT's red wind-up glint), alpha (the see-through, the
// Foresight ghost), hidden, shadow and lift; it ignores the flat sprite's lean, spin and squash
// (a real body has real clips for those).

import * as THREE from 'three';
import { createAnimState, PLANTS, CLIP_META, plantsBetween, attackClip, swingAt as swingStart } from './clips.js';

// the cur's four feet land twice a loop of the fox's walk or run (pairs; not measured: the sample
// rig's toes are unnamed)
const CUR_PLANTS = Object.freeze([0, 0.5]);

const _c = new THREE.Color();
const _l = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);
const GLINT = new THREE.Color('#ff5a3c');
const GHOST = new THREE.Color('#bfe6ff');

let shadowGeo = null;
let shadowMat = null;
function shadowParts() {
  if (shadowGeo) return { geo: shadowGeo, mat: shadowMat };
  const size = 64;
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.7)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  shadowMat = new THREE.MeshBasicMaterial({ map: tex, color: 0x07060f, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
  return { geo: shadowGeo, mat: shadowMat };
}

// Ease an angle toward a target with a critically damped spring (frame-rate independent).
function springAngle(st, target, omega, dt) {
  let d = target - st.a;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const x = -d;
  const o = omega * dt;
  const ex = Math.exp(-o);
  const temp = (st.v + omega * x) * dt;
  st.v = (st.v - omega * temp) * ex;
  const nx = (x + temp) * ex;
  st.a = target + nx;
  st.a = Math.atan2(Math.sin(st.a), Math.cos(st.a));
}

export class Actor3D {
  constructor(look, spec, inst, { shadow = true, ghost = false } = {}) {
    this.look = look;
    this.spec = spec;
    this.inst = inst;
    this.is3d = true;
    this.ghost = !!ghost;
    this.heightM = spec.height;
    this.root = new THREE.Group();
    this.root.name = `actor3d:${look?.id || spec.body}`;
    this.root.userData.actor = this; // checks find a body (and whether it is a ghost) in the scene
    this.holder = new THREE.Group(); // turns to face; leans into turns
    this.holder.rotation.order = 'YXZ';
    this.body = new THREE.Group(); // procedural offsets (the cur's lunge)
    this.body.add(inst.model);
    this.holder.add(this.body);
    this.root.add(this.holder);
    this.material = inst.material;
    this.material.emissive = new THREE.Color(0, 0, 0);
    this.quadruped = !!spec.quadruped;
    // the clip speeds were measured on the body at scale 1 (units): the feet cover `speed` units
    // per second, i.e. speed * scale metres
    this._gaitScale = inst.scale;
    this.anim = this.quadruped ? null : createAnimState({ scale: this._gaitScale, gait: spec.gait || {}, attacks: spec.attacks || null });
    this.actions = new Map();
    this.yaw = { a: 0, v: 0 };
    this.lean = 0;
    this.first = true;
    this.cueState = null;
    this.busyRef = null;
    this.busyStart = 0;
    this.deathSeed = Math.floor(Math.random() * 2);
    this.lastLayers = [];
    this.glintK = 0;
    this.cur = { lunge: 0, pitch: 0, roll: 0, sink: 0, phase: 0 };
    this.anim3d = { state: 'idle' };
    if (shadow && !ghost) {
      const { geo, mat } = shadowParts();
      this.shadow = new THREE.Mesh(geo, mat);
      const r = this.quadruped ? 0.5 : spec.height * 0.24;
      this.shadow.scale.set(r * 2, 1, r * (this.quadruped ? 2.6 : 1.7));
      this.shadow.position.y = 0.015;
      this.shadow.renderOrder = -1;
      this.root.add(this.shadow);
    }
    if (ghost) {
      this.material.transparent = true;
      this.material.depthWrite = false;
      this.material.emissive.copy(GHOST).multiplyScalar(0.55);
    }
  }

  action(name) {
    let a = this.actions.get(name);
    if (a) return a;
    const lib = this.inst.library;
    const clip = lib?.clip(name);
    if (!clip) return null;
    a = this.inst.mixer.clipAction(clip);
    a.setLoop(THREE.LoopRepeat, Infinity);
    a.timeScale = 0;
    a.play();
    a.setEffectiveWeight(0);
    a.enabled = false;
    this.actions.set(name, a);
    return a;
  }

  cue(name, seconds = 1, opts = {}) {
    this.cueState = { name, at: this._time ?? 0, duration: seconds, ...opts };
  }

  // Everything is optional; missing values keep the last ones.
  update({ x, y, z, facing = 0, anim = 'idle', elapsed = 0, fx = null, entity = null, time = null, dt = 1 / 60, guarding = false, localLight = null } = {}) {
    const f = fx || {};
    this.root.visible = !f.hidden;
    if (x !== undefined) this.root.position.set(x, (y || 0) + (f.lift || 0) * 0.6, z);
    if (f.hidden) return;
    const t = time ?? (this._time ?? 0) + dt;
    dt = Math.max(0, Math.min(0.1, dt));
    this._time = t;
    // ---- facing: a quick, smooth turn (the entity turns at once; the body follows in ~80 ms)
    const prevYaw = this.yaw.a;
    if (this.first) {
      this.yaw.a = facing;
      this.yaw.v = 0;
    } else springAngle(this.yaw, facing, entity?.kind === 'player' ? 30 : 22, dt);
    let turn = dt > 0 ? Math.atan2(Math.sin(this.yaw.a - prevYaw), Math.cos(this.yaw.a - prevYaw)) / dt : 0;
    if (this.first) turn = 0;
    this.first = false;
    this.holder.rotation.y = this.yaw.a;
    // ---- velocity in the body's own frame (forward, left)
    const vx = entity?.vel?.x || 0;
    const vz = entity?.vel?.z || 0;
    const fwdX = Math.sin(this.yaw.a);
    const fwdZ = Math.cos(this.yaw.a);
    const leftX = fwdZ;
    const leftZ = -fwdX;
    const localF = vx * fwdX + vz * fwdZ;
    const localS = vx * leftX + vz * leftZ;
    const speed = Math.hypot(vx, vz);
    // the body leans into a turn at speed (a run that banks), and a little forward when running
    const busyKind = entity?.busy?.kind || '';
    const wantLean = busyKind ? 0 : Math.max(-0.16, Math.min(0.16, -turn * speed * 0.012));
    this.lean += (wantLean - this.lean) * (1 - Math.exp(-10 * dt));
    this.holder.rotation.z = this.lean;
    // ---- the action's start (FIGHT's hurt, stagger and block carry none)
    const b = entity ? entity.busy : null;
    if (b !== this.busyRef) {
      this.busyRef = b;
      this.busyStart = t;
    }
    const alive = entity ? entity.alive !== false : anim !== 'down';
    if (this.quadruped) this.updateQuadruped({ t, dt, b, alive, speed, localF, entity, anim, elapsed });
    else {
      // a body with no entity (the Foresight ghost) poses by its anim and clock
      let busy = b;
      let tt = t;
      if (!entity && (anim === 'attack' || anim === 'cast')) {
        busy = { kind: 'attack:stab', k: anim === 'cast' ? 'dirt' : 'stab', start: 0, hitAt: 0.42, activeEnd: 0.5, until: 0.9 };
        tt = elapsed;
      }
      const layers = this.anim.step(dt, {
        time: tt,
        busy,
        busyStart: this.busyStart,
        alive,
        guarding,
        animT: entity ? entity.animT : elapsed,
        localF,
        localS,
        speed: entity ? speed : anim === 'walk' ? 2 : 0,
        turn,
        fwdX,
        fwdZ,
        leftX,
        leftZ,
        cue: this.cueState,
        player: entity?.kind === 'player',
        deathSeed: this.deathSeed,
      });
      this.lastLayers = layers;
      if (!this.ghost) this.hearFeet(layers, speed, alive);
      this.applyLayers(layers);
      this.postPose(dt);
    }
    // ---- light, flash, the wind-up glint, the see-through
    const m = this.material;
    if (f.tint && !this.ghost && f.tint !== '#ffb0a0') m.color.set(f.tint);
    else m.color.copy(WHITE);
    if (localLight && !this.ghost) {
      localLight(this.root.position.x, this.root.position.z, _l.setRGB(1, 1, 1));
      // the warm light where it stands (a lantern's pool, the campfire), a little softer than on
      // the flat sprites (a lit body already has the scene's light)
      m.color.r *= 1 + (Math.min(1.8, _l.r) - 1) * 0.75;
      m.color.g *= 1 + (Math.min(1.8, _l.g) - 1) * 0.75;
      m.color.b *= 1 + (Math.min(1.8, _l.b) - 1) * 0.75;
    }
    // FIGHT's wind-up glint (any foe's attack while it winds up): the blade and the eyes go red
    const winding = !!(b && b.kind && b.kind.startsWith('attack:') && entity?.kind !== 'player' && t < b.hitAt);
    const glintOn = winding || f.tint === '#ffb0a0';
    this.glintK += ((glintOn ? 1 : 0) - this.glintK) * (1 - Math.exp(-(glintOn ? 30 : 8) * dt));
    const pulse = 0.75 + 0.25 * Math.sin(t * 28);
    for (const g of this.inst.extras.glint) {
      if (g.emissive) {
        g.material.emissive = g.material.emissive || new THREE.Color();
        g.material.emissive.copy(g.hot).multiplyScalar(this.glintK * pulse);
      } else g.material.color.copy(g.base).lerp(g.hot, this.glintK);
    }
    if (this.ghost) {
      m.emissive.copy(GHOST).multiplyScalar(0.6);
    } else {
      const flash = Math.max(0, Math.min(1, f.flash || 0));
      _c.set(f.flashColor || '#ffffff');
      m.emissive.copy(_c).multiplyScalar(flash * 0.42);
      if (this.glintK > 0.01) m.emissive.add(_c.copy(GLINT).multiplyScalar(this.glintK * 0.07 * pulse));
    }
    let alpha = f.alpha ?? 1;
    // FIGHT thins the player while its foe stands just behind it on screen; a solid body over the
    // shoulder hides much less than a flat sprite did, so it thins half as far
    if (entity?.kind === 'player' && alpha < 1 && alpha > 0.2) alpha = 1 - (1 - alpha) * 0.5;
    const transparent = this.ghost || alpha < 0.999;
    if (m.transparent !== transparent) {
      m.transparent = transparent;
      m.depthWrite = !transparent;
      m.needsUpdate = true;
    }
    m.opacity = alpha;
    if (this.shadow) {
      this.shadow.position.y = 0.015 - (f.lift || 0) * 0.6;
      this.shadow.visible = (f.shadow ?? 1) > 0.02 && alpha > 0.1;
      this.shadow.material.opacity = 0.5;
    }
  }

  // When this body's blade starts to fall in an attack (kit time): its own clip, time-warped to
  // the kit (clips.js swingAt). SOUND starts a swing's whoosh here.
  swingAt(busy) {
    if (this.quadruped || !busy || busy.hitAt == null) return busy?.hitAt ?? null;
    const meta = CLIP_META[attackClip(busy, this.spec.attacks || null)];
    return meta ? swingStart(busy, meta) : busy.hitAt;
  }

  // A footfall each time the leading gait clip passes a planted foot (clips.js PLANTS): the feet
  // the eye sees land are the ones the ear hears. `onStep(foot, clip)` is set by the actors view.
  hearFeet(layers, speed, alive) {
    let lead = null;
    for (const L of layers) if (PLANTS[L.clip] && !L.mask && (!lead || L.weight > lead.weight)) lead = L;
    const prev = this._feet;
    if (!lead || !alive || speed < 0.3 || lead.weight < 0.35) {
      this._feet = null;
      return;
    }
    const phase = lead.time / (CLIP_META[lead.clip]?.duration || 1);
    this._feet = { clip: lead.clip, phase };
    if (!prev || prev.clip !== lead.clip) return;
    for (const foot of plantsBetween(PLANTS[lead.clip], prev.phase, phase)) {
      this.steps = (this.steps || 0) + 1;
      this.onStep?.(foot, lead.clip);
    }
  }

  applyLayers(layers) {
    const used = this._used || (this._used = new Set());
    used.clear();
    for (const L of layers) {
      const name = L.mask ? `${L.clip}#${L.mask}` : L.clip;
      const a = this.action(name);
      if (!a) continue;
      used.add(name);
      a.enabled = true;
      a.setEffectiveWeight(L.weight);
      const d = a.getClip().duration;
      a.time = Math.max(0, Math.min(d - 1e-4, L.time));
    }
    for (const [name, a] of this.actions) {
      if (used.has(name)) continue;
      a.enabled = false;
      a.setEffectiveWeight(0);
    }
    this.inst.mixer.update(0);
  }

  // after the clips: the goblin's hunch (its head stays level, looking at you)
  // The mixer writes a bone only when its clip's value changed since it last wrote it, so a bone the
  // playing clip leaves still (the idle, a frame where the clock stands: a pause, hit-stop) still
  // holds last frame's bend: take that off first, or the bend piles up frame on frame and the back
  // spins (round 3's verifier A).
  postPose() {
    const h = this.spec.hunch || 0;
    if (!h) return;
    const { spine, head, chest } = this.inst.bones;
    const bent = this._bent || (this._bent = new Map());
    for (const [bone, amount] of [
      [spine, h * 0.55],
      [chest, h * 0.45],
      [head, -h * 0.8],
    ]) {
      if (!bone) continue;
      let s = bent.get(bone);
      if (!s) bent.set(bone, (s = { before: bone.quaternion.clone(), after: bone.quaternion.clone() }));
      else if (bone.quaternion.equals(s.after)) bone.quaternion.copy(s.before); // the mixer left it
      s.before.copy(bone.quaternion);
      bone.rotation.x += amount;
      s.after.copy(bone.quaternion);
    }
  }

  // The cur: walk, run and stand from the fox's own clips; the bite, the flinch and the fall
  // are procedural (the sample has no such clips).
  updateQuadruped({ t, dt, b, alive, speed }) {
    const c = this.cur;
    const lib = this.inst.library;
    const walk = this.action('cur:Walk');
    const run = this.action('cur:Run');
    const idle = this.action('cur:Survey');
    if (!walk || !run || !idle) return;
    const rk = Math.max(0, Math.min(1, (speed - 1.6) / 1.4));
    const mk = alive ? Math.max(0, Math.min(1, speed / 0.6)) : 0;
    const set = (a, w, rate) => {
      a.enabled = w > 1e-3;
      a.setEffectiveWeight(w);
      a.time = (a.time + dt * rate) % a.getClip().duration;
    };
    c.phase += dt;
    set(idle, alive ? 1 - mk : 0, 1);
    set(walk, mk * (1 - rk), Math.max(0.6, Math.min(2.2, speed / 1.1)));
    set(run, mk * rk, Math.max(0.6, Math.min(2.0, speed / 3.0)));
    if (!alive) {
      // the cur stops where it fell: a pose of the stand clip
      idle.enabled = true;
      idle.setEffectiveWeight(1);
    }
    this.inst.mixer.update(0);
    void lib;
    // its feet: the leading gait clip passing a footfall
    const leadA = !alive || mk < 0.5 ? null : rk > 0.5 ? run : walk;
    const prevF = this._feet;
    if (leadA) {
      const ph = leadA.time / leadA.getClip().duration;
      this._feet = { clip: leadA === run ? 'cur:Run' : 'cur:Walk', phase: ph };
      if (prevF && prevF.clip === this._feet.clip)
        for (const foot of plantsBetween(CUR_PLANTS, prevF.phase, ph)) {
          this.steps = (this.steps || 0) + 1;
          this.onStep?.(foot, this._feet.clip);
        }
    } else this._feet = null;
    // the procedural layer
    let lunge = 0;
    let pitch = 0;
    let roll = 0;
    let sink = 0;
    if (!alive) {
      roll = 1.45;
      sink = 0.08;
    } else if (b && b.kind && b.kind.startsWith('attack:')) {
      if (t < b.hitAt) {
        const k = Math.min(1, (t - b.start) / Math.max(0.05, b.hitAt - b.start));
        lunge = -0.18 * k; // drawn back, haunches down
        pitch = -0.22 * k; // the head comes up: the readable wind-up
      } else if (t < b.activeEnd + 0.08) {
        lunge = 0.42;
        pitch = 0.18;
      } else {
        const k = Math.min(1, (t - b.activeEnd) / Math.max(0.05, b.until - b.activeEnd));
        lunge = 0.42 * (1 - k);
        pitch = 0.18 * (1 - k);
      }
    } else if (b && (b.kind === 'hurt' || b.kind === 'stagger')) {
      pitch = -0.2 + Math.sin(t * 40) * 0.04;
      lunge = -0.1;
    }
    const k = 1 - Math.exp(-18 * dt);
    c.lunge += (lunge - c.lunge) * k;
    c.pitch += (pitch - c.pitch) * k;
    c.roll += (roll - c.roll) * (1 - Math.exp(-6 * dt));
    c.sink += (sink - c.sink) * k;
    this.body.position.set(0, -c.sink, c.lunge);
    this.body.rotation.set(-c.pitch, 0, c.roll);
  }

  // World points for the effects: the weapon's tip (or the hand), and the hand.
  bladeTip(out = new THREE.Vector3()) {
    const marker = this.inst.extras.tip;
    if (marker) {
      marker.updateWorldMatrix(true, false);
      return marker.getWorldPosition(out);
    }
    const bl = this.inst.blade;
    if (bl && bl.geometry) {
      if (!this._tipLocal) {
        // the blade's tip: its vertex farthest from the grip (the mesh's own origin)
        const p = bl.geometry.attributes.position;
        const v = new THREE.Vector3();
        let best = 0;
        this._tipLocal = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i);
          const d = v.lengthSq();
          if (d > best) {
            best = d;
            this._tipLocal.copy(v);
          }
        }
      }
      bl.updateWorldMatrix(true, false);
      return out.copy(this._tipLocal).applyMatrix4(bl.matrixWorld);
    }
    return this.handPos(out);
  }
  handPos(out = new THREE.Vector3()) {
    const h = this.inst.bones.handslotr || this.inst.bones.head;
    if (!h) return out.copy(this.root.position);
    h.updateWorldMatrix(true, false);
    return h.getWorldPosition(out);
  }

  // World position of the top of the head (health bars, pop-ups, speech).
  topOf(out = new THREE.Vector3()) {
    return out.set(this.root.position.x, this.root.position.y + this.heightM + 0.15, this.root.position.z);
  }

  dispose() {
    this.root.removeFromParent();
    this.inst.mixer.stopAllAction();
    this.inst.mixer.uncacheRoot(this.inst.model);
    this.material.dispose(); // the atlas stays cached for the next one
    // the skeletons' bone textures
    const skels = new Set();
    this.inst.model.traverse((o) => o.isSkinnedMesh && o.skeleton && skels.add(o.skeleton));
    for (const sk of skels) sk.dispose();
    // the pieces built in code (extras.js) own their geometry and materials; a moved body piece
    // (the crossbow on the back) shares the body's, which stay with the template
    for (const m of this.inst.extras.meshes)
      m.traverse?.((o) => {
        if (o.material && o.material !== this.material) o.material.dispose?.();
        if (o.geometry && o.userData.owned !== false && !o.isSkinnedMesh && o.name !== 'crossbow-back') o.geometry.dispose?.();
      });
  }
}

// Billboard-interface check (tests): the members every caller of a Billboard uses.
export const BILLBOARD_API = Object.freeze(['root', 'update', 'topOf', 'dispose', 'heightM']);
