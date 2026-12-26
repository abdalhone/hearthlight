// Draws the night: bodies, attacks, camera, names over heads. Reads the sim, changes nothing in it.
import * as THREE from 'three';
import { loadLibrary, makeHero, makeKing } from './actor.js';
import { buildHall } from './hall.js';
import { createFx } from './fx.js';

const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => 1 - (1 - k) * (1 - k);
const COLOR = { sweep: '#5fd2ff', slam: '#ffb04a', leap: '#ff7a5c', breath: '#7ff0ff', hands: '#a6ff9e' };

export async function createView({ canvas, overlay, assets }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a0c18');
  scene.fog = new THREE.Fog('#10142a', 24, 66);
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 90);
  const lib = await loadLibrary(assets);
  const hall = buildHall(lib, `data:image/png;base64,${assets.hall_atlas}`);
  scene.add(hall.group);
  const king = makeKing(lib);
  scene.add(king.root);
  const aura = new THREE.PointLight('#57c8ff', 14, 8, 1.8);
  scene.add(aura);
  const fx = createFx(scene);
  const ctx = overlay.getContext('2d');

  const bodies = new Map();
  const floats = []; // words that rise
  const bubbles = new Map();
  const cam = { yaw: Math.PI, pitch: 0.52, dist: 11, shake: 0, x: 0, y: 5, z: 0, fov: 58 };
  let shakeOn = 1;
  let sim = null;
  let time = 0;
  let title = true;
  let pose = null;
  let W = 1;
  let HH = 1;
  let ui = 1;
  let step = 0;
  let locked = null; // the hero the view is locked on

  // things that fly and grow
  const arrowGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 5).rotateX(Math.PI / 2);
  const arrowMat = new THREE.MeshBasicMaterial({ color: '#f1d9a0' });
  const boltGeo = new THREE.SphereGeometry(0.2, 10, 8);
  const boltMat = new THREE.MeshBasicMaterial({ color: '#ff9be8' });
  const shots = new Map();
  const boneMat = new THREE.MeshLambertMaterial({ color: '#d9d3bd', emissive: '#22402a' });
  const fingerGeo = new THREE.ConeGeometry(0.11, 1.1, 5).translate(0, 0.55, 0);
  const knuckle = new THREE.SphereGeometry(0.11, 6, 5);
  const makeHand = () => {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const f = new THREE.Group();
      const a = (i / 5) * Math.PI * 2;
      f.position.set(Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62);
      f.rotation.y = a;
      const low = new THREE.Mesh(fingerGeo, boneMat);
      const k = new THREE.Mesh(knuckle, boneMat);
      k.position.y = 0.72;
      const tip = new THREE.Mesh(fingerGeo, boneMat);
      tip.scale.setScalar(0.72);
      tip.position.y = 0.72;
      tip.rotation.x = -1;
      low.rotation.x = 0.12;
      f.add(low, k, tip);
      g.add(f);
    }
    g.traverse((o) => (o.castShadow = o.isMesh));
    return g;
  };
  const hands = new Map();
  const loose = []; // hands that came up with nobody in them
  const plateGeo = new THREE.CylinderGeometry(1.05, 1.15, 0.1, 8);
  const plateMat = new THREE.MeshLambertMaterial({ color: '#4b4254', emissive: '#3a0d12' });
  const plates = [];

  function size() {
    W = innerWidth;
    HH = innerHeight;
    const pr = Math.min(devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(pr);
    renderer.setSize(W, HH, false);
    camera.aspect = W / HH;
    camera.updateProjectionMatrix();
    overlay.width = W * pr;
    overlay.height = HH * pr;
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    ui = clamp(HH / 900, 0.85, 1.35);
    fx.glow.mat.uniforms.k.value = fx.dust.mat.uniforms.k.value = HH * pr * 0.9;
  }
  addEventListener('resize', size);
  size();

  function start(s) {
    sim = s;
    title = false;
    for (const b of bodies.values()) b.dispose();
    bodies.clear();
    for (const m of shots.values()) m.removeFromParent();
    shots.clear();
    for (const h of [...hands.values(), ...loose.splice(0).map((l) => l.g)]) h.removeFromParent();
    hands.clear();
    bubbles.clear();
    floats.length = 0;
    for (const p of plates.splice(0)) p.removeFromParent();
    for (const t of sim.traps) {
      const g = new THREE.Group();
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.receiveShadow = true;
      const sp = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const c = new THREE.Mesh(fingerGeo, boneMat);
        const a = i * 1.05;
        c.position.set(i ? Math.sin(a) * 0.62 : 0, 0, i ? Math.cos(a) * 0.62 : 0);
        c.scale.setScalar(1.3);
        sp.add(c);
      }
      g.add(plate, sp);
      g.sp = sp;
      g.t = t;
      g.position.set(t.x, 0.02, t.z);
      scene.add(g);
      plates.push(g);
    }
    king.root.rotation.x = 0;
    king.stop();
    cam.yaw = 0;
    cam.pitch = 0.5;
    cam.set = false;
    pose = null;
  }
  function showTitle() {
    title = true;
    sim = null;
    for (const b of bodies.values()) b.dispose();
    bodies.clear();
  }

  const float = (x, y, z, text, color, big = 1, life = 1) => floats.push({ x, y, z, text, color, big, t: 0, life, dx: (Math.random() - 0.5) * 0.7 });
  const shake = (v) => (cam.shake = Math.min(1.2, cam.shake + v * shakeOn));

  // ---- what happened ----
  function handle(e) {
    const h = e.h;
    const b = h && bodies.get(h.id);
    if (e.type === 'say') bubbles.set(h.id, { h, text: e.text, t: 2.6 });
    else if (e.type === 'swing' && b) {
      const l = b.look;
      b.play(l.swing, { from: Math.max(0, l.hit - e.time), speed: 1 });
    } else if (e.type === 'hit') {
      if (b) {
        b.flash = e.soft ? 0.5 : 1;
        b.flashColor.set(e.soft ? '#58d8ff' : '#ffffff');
      }
      if (!e.soft || Math.random() < 0.3) float(h.x, h.y + 2.2, h.z, String(Math.round(e.soft ? e.dmg * 3 : e.dmg)), e.crit ? '#ffd24a' : '#ffffff', e.crit ? 1.5 : e.soft ? 0.8 : 1.1, 0.7);
      if (!e.soft) fx.burst(h.x, 1.1, h.z, e.blocked ? 8 : 14, { color: e.blocked ? '#ffe9a8' : '#ff5a48', speed: 5, up: 5, size: 0.13, life: 0.5, g: 14 });
    } else if (e.type === 'dodged') float(h.x, 2.6, h.z, 'Knew it!', '#8dffb0', 1.35, 1.1);
    else if (e.type === 'blocked') float(h.x, 2.6, h.z, 'Shield!', '#ffe08a', 1.1, 0.9);
    else if (e.type === 'ducked') float(h.x, 2.6, h.z, 'Ducked', '#c9f5d4', 0.95, 0.8);
    else if (e.type === 'fooled') {
      float(h.x, 2.7, h.z, 'Fooled!', '#ffc940', 1.4, 1.2);
      b?.play('Hit_B', { speed: 0.6 });
    } else if (e.type === 'learned') float(h.x, 2.9, h.z, 'learned something', '#8dffb0', 0.8, 1.2);
    else if (e.type === 'roll') fx.burst(h.x, 0.2, h.z, 5, { dust: true, color: '#7d7a90', speed: 1.5, up: 0.7, size: 0.5, life: 0.6, grow: 0.8, a: 0.35 });
    else if (e.type === 'heal') {
      fx.burst(e.who.x, 0.6, e.who.z, 18, { color: '#7dff9a', speed: 0.9, up: 2.6, size: 0.16, life: 0.9, wide: 0.5 });
      float(e.who.x, 2.5, e.who.z, 'healed', '#8dffb0', 0.9, 0.8);
      b?.play('Spellcast_Raise', { from: 0.1, speed: 1.6, to: 1.2 });
    } else if (e.type === 'land') {
      b?.play('Lie_StandUp', { from: 0.1, speed: 2.3 });
      fx.burst(h.x, 0.2, h.z, 6, { dust: true, color: '#7d7a90', speed: 2, up: 0.8, size: 0.5, life: 0.6, grow: 0.8, a: 0.4 });
    } else if (e.type === 'held') {
      const g = makeHand();
      g.position.set(h.x, -1.2, h.z);
      scene.add(g);
      hands.set(h.id, g);
    } else if (e.type === 'died') {
      if (b) b.play('Death_A', { speed: 1.2, hold: true, to: 0.77 });
      fx.burst(h.x, 1.2, h.z, 16, { color: '#8fdcff', speed: 1.4, up: 3.6, size: 0.22, life: 1.2, drag: 0.8 });
      // the soul goes to the king
      if (sim) for (let i = 0; i < 10; i++) fx.glow.add(h.x, 1 + Math.random(), h.z, (sim.boss.x - h.x) * 1.3, 1.4, (sim.boss.z - h.z) * 1.3, { color: '#7fe9ff', size: 0.2, life: 0.75 });
      bubbles.delete(h.id);
    } else if (e.type === 'gap') float(sim.boss.x, 4.4, sim.boss.z, 'Hit you in the gap!', '#ff9d7a', 1.1, 1.1);
    else if (e.type === 'bosshit') {
      king.flash = 0.45;
      king.flashColor.set('#ff4a3a');
      const s = sim.boss;
      const a = Math.atan2(e.h.x - s.x, e.h.z - s.z);
      fx.burst(s.x + Math.sin(a) * 0.9, 1.6, s.z + Math.cos(a) * 0.9, 5, { color: '#ffd7a0', speed: 3, up: 3, size: 0.1, life: 0.35, g: 9 });
    } else if (e.type === 'strike') strike(e);
    else if (e.type === 'launch') {
      const s = sim.boss;
      fx.burst(s.x, 0.2, s.z, 14, { dust: true, color: '#85829a', speed: 4, up: 1.5, size: 0.8, life: 0.8, grow: 1.2, a: 0.5 });
      shake(0.2);
    } else if (e.type === 'fake') {
      if (!e.early) fx.ring(sim.boss.x, sim.boss.z, 2.6, '#ffc940', 0.35, 1.2);
    } else if (e.type === 'spikes') {
      const p = plates.find((q) => q.t === e.trap);
      if (p) p.up = 1;
      shake(0.08);
    } else if (e.type === 'escaped') bubbles.delete(h.id);
    else if (e.type === 'fell') {
      king.play('Death_C_Skeletons', { hold: true, speed: 0.8 });
      shake(0.7);
      const s = sim.boss;
      fx.burst(s.x, 1.8, s.z, 60, { color: '#7fe9ff', speed: 5, up: 6, size: 0.25, life: 1.6, drag: 0.6 });
    }
  }
  function strike(e) {
    const s = e.area;
    const col = COLOR[e.id];
    if (e.id === 'sweep') {
      fx.slash(s.x, s.z, s.yaw, s.r + 0.3, s.half, e.again ? -1 : 1);
      shake(0.14 + e.hits * 0.06);
    } else if (e.id === 'slam' || e.id === 'leap') {
      fx.ring(s.x, s.z, s.r * 1.35, col, 0.5);
      fx.ring(s.x, s.z, s.r * 0.8, '#ffffff', 0.3);
      fx.crack(s.x, s.z, s.r * 1.05);
      fx.burst(s.x, 0.3, s.z, 26, { dust: true, color: '#8a859c', speed: 7, up: 3, size: 1, life: 1, grow: 1.6, drag: 2, a: 0.55 });
      fx.burst(s.x, 0.3, s.z, 26, { color: '#ffb768', speed: 6, up: 8, size: 0.14, life: 0.8, g: 18 });
      shake(e.again ? 0.4 : 0.65);
    } else if (e.id === 'hands') {
      fx.ring(s.x, s.z, s.r * 1.1, col, 0.5);
      fx.burst(s.x, 0.2, s.z, 40, { color: '#8effa0', speed: 2, up: 4, size: 0.18, life: 0.9, wide: s.r * 0.7 });
      for (let i = 0; i < 7; i++) {
        const g = makeHand();
        const a = i * 0.9;
        g.position.set(s.x + Math.sin(a) * s.r * 0.72, -1.3, s.z + Math.cos(a) * s.r * 0.72);
        g.scale.setScalar(0.8);
        scene.add(g);
        loose.push({ g, t: 1.6 });
      }
      shake(0.3);
    }
  }

  // ---- the king's body follows the attack he is in ----
  function kingPose(b, dt) {
    const act = b.act;
    if (sim?.over === 'fell') return;
    king.tilt.rotation.x = lerp(king.tilt.rotation.x, 0, 1 - Math.exp(-10 * dt));
    if (!act) {
      king.stop();
      pose = null;
      if (b.moving) king.loop('Running_B', 1.15);
      else king.loop('2H_Melee_Idle', 0.7);
      return;
    }
    const a = act.a;
    const w = Math.min(1, act.t / act.wind);
    let clip = '2H_Melee_Attack_Slice';
    let t = 0;
    const windTo = { sweep: 0.31, slam: 0.6, leap: 0.4, breath: 0.35, hands: 0.3 }[act.id];
    if (act.id === 'slam') clip = '2H_Melee_Attack_Chop';
    if (act.id === 'leap') clip = act.phase === 'wind' || act.phase === 'back' ? 'Jump_Start' : '2H_Melee_Attack_Chop';
    if (act.id === 'breath') clip = 'Spellcast_Long';
    if (act.id === 'hands') clip = 'Spellcast_Raise';
    const restK = Math.min(1, act.t / (act.rest ?? a.rest));
    if (act.phase === 'wind') t = windTo * ease(w);
    else if (act.phase === 'back') {
      t = windTo * ease(Math.min(1, act.t / act.wind));
      t = Math.max(0, (pose?.t ?? t) - dt * 3);
    } else if (act.id === 'sweep') t = act.phase === 'strike' ? (act.struck > 1 ? 0.36 : 0.34) + act.t * 1.7 : 0.55 + restK * 0.5;
    else if (act.id === 'slam') t = act.phase === 'strike' ? (a.twice && act.struck < 2 && act.t > 0.16 ? 0.86 - (act.t - 0.16) : 0.74 + act.t * 1.2) : 0.88 + restK * 0.6;
    else if (act.id === 'leap') t = act.phase === 'air' ? 0.3 + 0.36 * Math.min(1, act.t / a.air) : act.phase === 'strike' ? 0.74 + act.t * 1.2 : 0.88 + restK * 0.6;
    else if (act.id === 'breath') t = act.phase === 'breathe' ? 0.5 + 0.08 * Math.sin(act.t * 30) : 0.6 + restK;
    else if (act.id === 'hands') t = act.phase === 'strike' ? 0.35 + act.t * 2 : 0.6 + restK * 0.8;
    king.pose(clip, t);
    pose = { t };
    if (act.id === 'breath' && act.phase === 'breathe') king.tilt.rotation.x = lerp(king.tilt.rotation.x, 0.3, 0.2);
    king.loop('2H_Melee_Idle', 0.7);
  }

  function heroPose(b, h, dt) {
    const run = Math.hypot(h.moveX || 0, h.moveZ || 0);
    b.root.position.set(h.x, h.y, h.z);
    b.root.rotation.y = h.yaw;
    let tx = 0;
    let sy = 1;
    if (h.state === 'roll') tx = (1 - Math.max(0, h.t) / 0.44) * Math.PI * 2;
    else if (h.state === 'fly') tx = b.air = Math.min(1.45, (b.air || 0) + dt * 5);
    else if (h.state === 'duck') sy = 0.72;
    else if (h.state === 'dead') tx = h.y > 0 ? -0.5 : 0;
    if (h.state === 'fly') tx = -tx;
    else b.air = 0;
    b.tilt.rotation.x = h.state === 'roll' || h.state === 'fly' || h.state === 'dead' ? tx : 0;
    b.root.scale.y = lerp(b.root.scale.y, sy, 1 - Math.exp(-25 * dt));
    if (h.state === 'block' || h.state === 'duck') b.pose('Blocking', 0.4);
    else if (h.state === 'roll') b.pose('Dodge_Forward', 0.12);
    else if (h.state === 'fly') b.pose('Hit_A', 0.2);
    else if (h.state === 'held') b.pose('Hit_B', 0.25 + 0.06 * Math.sin(time * 22 + h.id));
    else if (h.state === 'cheer') b.loop('Cheer', 1);
    else if (b.over?.set) b.stop();
    if (h.state === 'dead') {
      const gone = h.t - 9; // the hall takes them
      if (gone > 0) b.root.position.y = -gone * 0.35;
      if (gone > 3) {
        b.dispose();
        bodies.delete(h.id);
        return;
      }
    }
    if (h.state !== 'cheer') {
      if (run > 0.4) b.loop(h.fleeing ? 'Running_B' : 'Running_A', (run / (h.fleeing ? 1.75 : 3.4)) * (1.8 / h.c.speed) * 2.2);
      else b.loop(b.look.idle, 1);
    }
    b.update(dt);
  }

  // ---- camera ----
  // a pillar between you and the king turns to glass
  function glass(dt) {
    const b = sim?.boss;
    for (const p of hall.pillars) {
      let hide = false;
      if (b) {
        const dx = b.x - cam.x;
        const dz = b.z - cam.z;
        const k = clamp(((p.x - cam.x) * dx + (p.z - cam.z) * dz) / (dx * dx + dz * dz || 1), 0, 0.96);
        hide = Math.hypot(cam.x + dx * k - p.x, cam.z + dz * k - p.z) < 2.5;
      }
      const m = p.mesh.material;
      m.opacity = lerp(m.opacity, hide ? 0.13 : 1, 1 - Math.exp(-12 * dt));
      const see = m.opacity < 0.97;
      if (m.transparent !== see) {
        m.transparent = see;
        m.depthWrite = !see;
        m.needsUpdate = true;
      }
      p.flame.visible = m.opacity > 0.5;
    }
  }
  function look(dx, dy) {
    cam.yaw = wrap(cam.yaw - dx);
    cam.pitch = clamp(cam.pitch + dy, 0.02, 1.05);
  }
  const _t = new THREE.Vector3();
  function moveCamera(dt) {
    if (title) {
      const a = Math.sin(time * 0.12) * 0.35;
      camera.position.set(Math.sin(a) * 9 - 1.2, 2.7 + Math.sin(time * 0.2) * 0.3, -18.6 + Math.cos(a) * 9.5);
      camera.lookAt(-2.6 * (W > 900 ? 1 : 0), 3.6, -19);
      return;
    }
    const b = sim.boss;
    const fx_ = Math.sin(cam.yaw);
    const fz = Math.cos(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const tx = b.x + fx_ * 1.8;
    const ty = 3.1 + b.y * 0.55;
    const tz = b.z + fz * 1.8;
    // never outside the walls: the way back is cut short, and the view climbs instead
    let d = cam.dist;
    const lim = (from, dir, lo, hi) => {
      if (dir > 0.001) d = Math.min(d, (hi - from) / dir);
      else if (dir < -0.001) d = Math.min(d, (lo - from) / dir);
    };
    lim(tx, -fx_ * cp, -14.3, 14.3);
    lim(tz, -fz * cp, -19, 19.2);
    d = Math.max(3.2, d);
    const lost = (cam.dist - d) * 0.42;
    const px = clamp(tx - fx_ * cp * d, -14.4, 14.4);
    const py = ty + Math.sin(cam.pitch) * d + lost;
    const pz = clamp(tz - fz * cp * d, -19.1, 19.3);
    const k = cam.set ? 1 - Math.exp(-16 * dt) : 1;
    cam.set = true;
    cam.x = lerp(cam.x, px, k);
    cam.y = lerp(cam.y, py, k);
    cam.z = lerp(cam.z, pz, k);
    cam.shake = Math.max(0, cam.shake - dt * 2.2);
    const s = cam.shake * cam.shake * 0.55;
    camera.position.set(cam.x + Math.sin(time * 71) * s, cam.y + Math.sin(time * 83) * s, cam.z + Math.sin(time * 97) * s);
    _t.set(tx + fx_ * 1.5, ty - 1.7, tz + fz * 1.5);
    camera.lookAt(_t);
  }

  // ---- words over heads ----
  const _v = new THREE.Vector3();
  function project(x, y, z) {
    _v.set(x, y, z).project(camera);
    return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * HH, ok: _v.z < 1 && _v.z > -1, near: camera.position.distanceTo(_t.set(x, y, z)) };
  }
  const FONT = '"Alegreya Sans", "Segoe UI", sans-serif';
  function text(s, x, y, px, color, a = 1, weight = 700) {
    ctx.globalAlpha = a;
    ctx.font = `${weight} ${px}px ${FONT}`;
    ctx.lineWidth = px * 0.24;
    ctx.strokeStyle = 'rgba(8,8,18,.85)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    ctx.globalAlpha = 1;
  }
  function words(dt) {
    ctx.clearRect(0, 0, W, HH);
    if (title || !sim) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const h of sim.heroes) {
      if (!h.alive || h.out) continue;
      const p = project(h.x, h.y + (bodies.get(h.id)?.height || 1.8) + 0.45, h.z);
      const on = p.ok && p.x > 20 && p.x < W - 20 && p.y > 20 && p.y < HH - 20;
      if (on) {
        const k = clamp(12 / p.near, 0.62, 1.15) * ui;
        const w = 62 * k;
        ctx.fillStyle = 'rgba(8,8,18,.75)';
        ctx.fillRect(p.x - w / 2 - 2, p.y - 3 * k - 2, w + 4, 6 * k + 4);
        ctx.fillStyle = h.fleeing ? '#ffd24a' : '#e8503f';
        ctx.fillRect(p.x - w / 2, p.y - 3 * k, (w * Math.max(0, h.hp)) / h.maxHp, 6 * k);
        text(h.fleeing ? `${h.name} is running!` : h.name, p.x, p.y - 15 * k, Math.max(13, (h.fleeing ? 19 : 15) * k), h.fleeing ? '#ffd24a' : '#f3ecdc', h.fleeing ? 1 : 0.92);
      }
      if (h.fleeing && !on) {
        // an arrow at the edge of the screen
        const b = sim.boss;
        const a = wrap(Math.atan2(h.x - b.x, h.z - b.z) - cam.yaw);
        const ex = clamp(W / 2 - Math.sin(a) * W * 0.44, 90, W - 90);
        const ey = clamp(HH / 2 - Math.cos(a) * HH * 0.36, 130, HH - 210);
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(-a);
        ctx.fillStyle = '#ffd24a';
        ctx.strokeStyle = 'rgba(8,8,18,.9)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, -24 * ui);
        ctx.lineTo(17 * ui, 14 * ui);
        ctx.lineTo(0, 5 * ui);
        ctx.lineTo(-17 * ui, 14 * ui);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        ctx.restore();
        text(`${h.name} is running!`, ex, ey + 32 * ui, 18 * ui, '#ffd24a');
      }
    }
    if (locked?.alive && !locked.out) {
      // four gold corners around the one you are locked on
      const p = project(locked.x, locked.y + 0.95, locked.z);
      if (p.ok) {
        const r = clamp(560 / p.near, 34, 96) * ui * (1 + 0.04 * Math.sin(time * 7));
        ctx.lineCap = 'round';
        for (const [c, wd] of [['rgba(8,8,18,.85)', 8], ['#ffc940', 4]]) {
          ctx.strokeStyle = c;
          ctx.lineWidth = wd * ui;
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            ctx.beginPath();
            ctx.moveTo(p.x + sx * r, p.y + sy * r * 0.55);
            ctx.lineTo(p.x + sx * r, p.y + sy * r);
            ctx.lineTo(p.x + sx * r * 0.55, p.y + sy * r);
            ctx.stroke();
          }
        }
      }
    }
    const taken = [];
    for (const [id, q] of bubbles) {
      q.t -= dt;
      if (q.t <= 0 || !q.h.alive || q.h.out) {
        bubbles.delete(id);
        continue;
      }
      const p = project(q.h.x, q.h.y + 3.1, q.h.z);
      if (!p.ok) continue;
      const px = 18 * ui;
      ctx.font = `700 ${px}px ${FONT}`;
      const w = ctx.measureText(q.text).width + 26;
      const x = clamp(p.x, w / 2 + 12, W - w / 2 - 12);
      let y = clamp(p.y - 18, 130, HH - 260);
      for (const o of taken) if (Math.abs(o.x - x) < (o.w + w) / 2 && Math.abs(o.y - y) < px * 2) y = o.y - px * 2.1;
      taken.push({ x, y, w });
      ctx.globalAlpha = Math.min(1, q.t * 3);
      ctx.fillStyle = '#f6efdf';
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - px * 0.95, w, px * 1.9, 9);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 7, y + px * 0.9);
      ctx.lineTo(x + 7, y + px * 0.9);
      ctx.lineTo(x, y + px * 0.9 + 9);
      ctx.fill();
      ctx.fillStyle = '#251b26';
      ctx.fillText(q.text, x, y + 1);
      ctx.globalAlpha = 1;
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) {
        floats.splice(i, 1);
        continue;
      }
      const p = project(f.x + f.dx * k, f.y + ease(k) * 1.1, f.z);
      if (p.ok) text(f.text, p.x, p.y, Math.max(14, 21 * f.big * ui * clamp(13 / p.near, 0.75, 1.2) * (k < 0.12 ? 0.6 + k * 5 : 1.2 - 0.2 * k)), f.color, Math.min(1, (1 - k) * 2.5), 800);
    }
  }

  function frame(dt, real) {
    time += dt;
    hall.tick(time);
    if (title) {
      king.root.position.set(0, 0.62, -18.75);
      king.root.rotation.y = 0;
      king.tilt.rotation.x = 0;
      king.stop();
      king.loop('Sit_Chair_Idle', 0.7);
      king.update(dt);
      aura.position.set(0, 4, -16.6);
      fx.showMark(null);
    } else {
      const b = sim.boss;
      king.root.position.set(b.x, b.y, b.z);
      king.root.rotation.y = b.yaw;
      kingPose(b, dt);
      king.update(dt, 24);
      aura.position.set(b.x + Math.sin(b.yaw) * 1.4, 3.6 + b.y, b.z + Math.cos(b.yaw) * 1.4);
      // heavy steps
      if (b.moving && !b.act) {
        step += dt * b.moving;
        if (step > 2.7) {
          step = 0;
          shake(0.13);
          view.onStep?.();
          fx.burst(b.x, 0.1, b.z, 4, { dust: true, color: '#77748c', speed: 1.6, up: 0.6, size: 0.6, life: 0.6, grow: 0.8, a: 0.35 });
        }
      }
      const act = b.act;
      if (act && act.phase === 'wind') {
        const s = sim.area(act.a, act);
        const k = act.t / act.wind;
        fx.showMark(s, k, COLOR[act.id], 0.5 + 0.4 * k);
        king.blade.material.emissiveIntensity = 0.35 + k * 1.6;
      } else if (act && act.phase === 'air') fx.showMark(sim.area(act.a, act), 1, COLOR.leap, 0.9);
      else {
        fx.showMark(null);
        king.blade.material.emissiveIntensity = lerp(king.blade.material.emissiveIntensity, 0.35, 0.1);
      }
      if (act?.phase === 'breathe') {
        const s = sim.area(act.a, act);
        for (let i = 0; i < 9; i++) {
          const a = s.yaw + (Math.random() - 0.5) * s.half * 1.9;
          const v = s.r * (1.4 + Math.random() * 0.7);
          fx.glow.add(s.x + Math.sin(a) * 1.3, 3 - Math.random() * 0.5, s.z + Math.cos(a) * 1.3, Math.sin(a) * v, -2.6 - Math.random(), Math.cos(a) * v, { color: i % 3 ? '#49c9ff' : '#d8fbff', size: 0.5, grow: 2.6, life: 0.62, a: 0.5 });
        }
        cam.shake = Math.max(cam.shake, 0.22 * shakeOn);
      }
      for (const h of sim.heroes) {
        if (h.out) {
          bodies.get(h.id)?.dispose();
          bodies.delete(h.id);
          continue;
        }
        let a = bodies.get(h.id);
        if (!a) {
          if (h.state === 'dead') continue;
          a = makeHero(lib, h.kind);
          scene.add(a.root);
          bodies.set(h.id, a);
        }
        heroPose(a, h, dt);
      }
      for (const [id, g] of hands) {
        const h = sim.all[id];
        const held = h.alive && h.state === 'held';
        g.position.y = lerp(g.position.y, held ? 0 : -1.6, 1 - Math.exp(-12 * dt));
        if (!held && g.position.y < -1.4) {
          g.removeFromParent();
          hands.delete(id);
        }
      }
      for (let i = loose.length - 1; i >= 0; i--) {
        const l = loose[i];
        l.t -= dt;
        l.g.position.y = lerp(l.g.position.y, l.t > 0.5 ? 0 : -1.6, 1 - Math.exp(-12 * dt));
        if (l.t <= 0) {
          l.g.removeFromParent();
          loose.splice(i, 1);
        }
      }
      for (const p of plates) {
        p.up = Math.max(0, (p.up || 0) - dt * 1.3);
        p.sp.position.y = -1.5 + Math.min(1, p.up * 3) * 1.5;
        p.children[0].position.y = p.t.fire >= 0 ? -0.04 : 0;
      }
      const seen = new Set(sim.shots);
      for (const s of sim.shots) {
        let m = shots.get(s);
        if (!m) {
          m = new THREE.Mesh(s.kind === 'arrow' ? arrowGeo : boltGeo, s.kind === 'arrow' ? arrowMat : boltMat);
          m.rotation.y = Math.atan2(s.vx, s.vz);
          scene.add(m);
          shots.set(s, m);
        }
        m.position.set(s.x, 1.5, s.z);
        if (s.kind === 'bolt') fx.glow.add(s.x, 1.5, s.z, 0, 0.3, 0, { color: '#e36bff', size: 0.45, life: 0.3, a: 0.6 });
      }
      for (const [s, m] of shots)
        if (!seen.has(s)) {
          m.removeFromParent();
          shots.delete(s);
        }
    }
    // embers in the air
    if (Math.random() < dt * 14) {
      const t = hall.torches[(Math.random() * hall.torches.length) | 0];
      fx.glow.add(t.x, t.y, t.z, (Math.random() - 0.5) * 0.8, 0.8 + Math.random(), (Math.random() - 0.5) * 0.8, { color: '#ff9a3c', size: 0.09, life: 2.2 });
    }
    fx.tick(dt);
    moveCamera(real);
    glass(real);
    words(real);
    renderer.render(scene, camera);
  }
  const view = { start, showTitle, handle, frame, look, cam, renderer, scene, king, bodies, onStep: null, setShake: (v) => (shakeOn = v), setLocked: (h) => (locked = h), get sim() { return sim; } };
  return view;
}
