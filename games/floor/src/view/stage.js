// Draws the floor and its people from the game's state. It decides nothing.
import * as THREE from 'three';
import { loadAssets } from './assets.js';
import { buildFloor } from './build.js';
import { buildPerson } from './people.js';
import { ROOMS, BEDS, roomAt, roomById, TABLE } from '../layout.js';
import { TOWNS, rng } from '../facts.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (h) => new THREE.Color(h);
const MOOD = {
  night: { hemi: C('#6f7fc4'), ground: C('#2a2440'), hi: 0.75, sun: C('#7f95e0'), si: 0.75, lamp: 26, glass: C('#27356b'), bg: C('#12101c') },
  morning: { hemi: C('#ffeedd'), ground: C('#77667a'), hi: 1.9, sun: C('#ffd9a8'), si: 2.7, lamp: 0, glass: C('#ffd9b0'), bg: C('#3a3040') },
  day: { hemi: C('#fff6ea'), ground: C('#7a6a78'), hi: 2.15, sun: C('#fff0d4'), si: 2.5, lamp: 0, glass: C('#bfe3f2'), bg: C('#372f3e') },
  evening: { hemi: C('#ffc9a4'), ground: C('#5a4260'), hi: 1.25, sun: C('#ff9f6a'), si: 1.6, lamp: 20, glass: C('#e0705a'), bg: C('#241a28') },
};
const LAMPS = ROOMS.map((r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, room: r.id })).filter((l) => l.room !== 'hall');

function blob(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const q = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  q.addColorStop(0, inner);
  q.addColorStop(1, outer);
  g.fillStyle = q;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    this.scene = new THREE.Scene();
    this.scene.background = C('#12101c');
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 220);
    this.hemi = new THREE.HemisphereLight('#fff', '#777', 1);
    this.sun = new THREE.DirectionalLight('#fff', 1);
    this.sun.position.set(9, 18, 11);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -25, right: 25, top: 18, bottom: -18, near: 1, far: 60 });
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.lamps = LAMPS.map((l) => {
      const p = new THREE.PointLight('#ffb765', 0, 11, 1.6);
      p.position.set(l.x, 2.5, l.z);
      p.userData = l;
      this.scene.add(p);
      return p;
    });
    this.mood = null;
    this.look = V(0, 0, -0.5);
    this.dist = 60;
    this.zoom = 21;
    this.time = 0;
    this.persons = [];
    this.shots = null;
  }
  async load() {
    this.assets = await loadAssets();
    const f = buildFloor(this.assets.props);
    this.glass = f.glass;
    this.scene.add(f.group);
    // the ring under you, the marks over things
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5a4a', transparent: true, opacity: 0.8, depthWrite: false }));
    this.scene.add(this.ring);
    const glow = blob('rgba(255,226,140,0.95)', 'rgba(255,190,90,0)');
    this.glows = Array.from({ length: 16 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthTest: false, depthWrite: false }));
      s.visible = false;
      this.scene.add(s);
      return s;
    });
    // the dark force
    this.shade = new THREE.Group();
    const dark = blob('rgba(16,6,24,0.95)', 'rgba(16,6,24,0)');
    this.puffs = Array.from({ length: 26 }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dark, transparent: true, depthWrite: false }));
      s.userData = { a: i * 2.4, r: 0.15 + (i % 5) * 0.13, h: (i / 26) * 2.3, k: 0.6 + (i % 7) * 0.14 };
      this.shade.add(s);
      return s;
    });
    this.shadeEyes = [-1, 1].map((k) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff4a3a' }));
      m.position.set(k * 0.17, 1.75, 0.45);
      m.scale.set(1.3, 0.7, 0.5);
      this.shade.add(m);
      return m;
    });
    this.shadeLight = new THREE.PointLight('#c04a8a', 0, 9, 1.4);
    this.shadeLight.position.set(0, 2.2, 0.6);
    this.shade.add(this.shadeLight);
    this.shade.position.set(0, 0, 0);
    this.scene.add(this.shade);
    this.small = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.small.toneMapping = THREE.ACESFilmicToneMapping;
    this.small.toneMappingExposure = 1.15;
  }
  setPeople(people) {
    for (const p of this.persons) { this.scene.remove(p.model); p.dispose(); }
    this.persons = people.map((p) => {
      const b = buildPerson(p.look, this.assets.rig, this.assets.heads);
      b.look = p.look;
      this.scene.add(b.model);
      b.clip = null;
      b.x = b.z = 0;
      return b;
    });
    this.portraits = people.map((p) => this.portrait(p.look));
  }
  lights(scene) {
    scene.add(new THREE.HemisphereLight('#fff4e6', '#8a7484', 2.3));
    const d = new THREE.DirectionalLight('#fff0dc', 2.4);
    d.position.set(2, 3, 4);
    scene.add(d);
  }
  portrait(look) {
    const s = new THREE.Scene();
    this.lights(s);
    const b = buildPerson({ ...look, height: 1 }, this.assets.rig, this.assets.heads, { shadows: false });
    b.mixer.clipAction(this.assets.clips.Unarmed_Idle).play();
    b.mixer.update(0.3);
    b.model.rotation.y = 0.28;
    s.add(b.model);
    const c = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
    c.position.set(0, 1.62, 3.6);
    c.lookAt(0, 1.44, 0);
    this.small.setSize(200, 200, false);
    this.small.render(s, c);
    const url = this.small.domElement.toDataURL('image/png');
    b.dispose();
    return url;
  }
  // The photograph in the frame: the person and the brother or sister, at home, long ago.
  photo(p) {
    const w = 620;
    const h = 420;
    const s = new THREE.Scene();
    this.lights(s);
    s.background = backdrop(TOWNS[p.facts.town.i].scene, w, h);
    const r = rng(p.sib.name.length * 97 + p.sib.name.charCodeAt(0) * 13 + p.id);
    const f = p.sib.rel === 'sister';
    const sib = { ...p.look, head: f ? r.pick(['long', 'bun']) : r.pick(['short', 'clean']), top: r.pick(['#e0a93b', '#4f8fa8', '#d98aa0', '#6f8a5a', '#d8574b'].filter((c) => c !== p.look.top)), topKind: r.pick(['sweater', 'hoodie', 'shirt']), bottomKind: f ? 'skirt' : 'jeans', bottom: '#35506f', tights: null, extras: [], build: 1, height: 1 };
    const young = p.look.head === 'bald' ? { ...p.look, hair: '#54382a' } : p.look;
    const made = [[young, -0.52, 0.22, 'Unarmed_Idle'], [sib, 0.52, -0.22, 'Cheer']].map(([l, x, a, clip]) => {
      const b = buildPerson(l, this.assets.rig, this.assets.heads, { shadows: false });
      b.mixer.clipAction(this.assets.clips[clip]).play();
      b.mixer.update(clip === 'Cheer' ? 0.62 : 0.3);
      b.model.position.x = x;
      b.model.rotation.y = a;
      s.add(b.model);
      return b;
    });
    const c = new THREE.PerspectiveCamera(26, w / h, 0.1, 20);
    c.position.set(0, 1.5, 5.4);
    c.lookAt(0, 1.18, 0);
    this.small.setSize(w, h, false);
    this.small.render(s, c);
    const url = this.small.domElement.toDataURL('image/jpeg', 0.9);
    made.forEach((b) => b.dispose());
    s.background.dispose();
    return url;
  }
  resize(w, h) {
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  play(b, name, fade = 0.22, once = false) {
    if (b.clip === name) return;
    const next = b.mixer.clipAction(this.assets.clips[name]);
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.play();
    if (b.action) next.crossFadeFrom(b.action, fade, false);
    b.action = next;
    b.clip = name;
  }
  project(x, y, z) {
    const v = V(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, in: v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 };
  }
  ground(px, py, y = 0) {
    const v = V((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const t = (y - this.camera.position.y) / v.y;
    return { x: this.camera.position.x + v.x * t, z: this.camera.position.z + v.z * t };
  }
  headOf(i, up = 1.25) {
    const b = this.persons[i];
    const v = b.bones.head.getWorldPosition(V(0, 0, 0));
    return this.project(v.x, v.y + up, v.z);
  }

  frame(dt, game, ui) {
    this.time += dt;
    const T = this.time;
    // light and mood
    const key = { enter: 'night', night: 'night', morning: 'morning', day: 'day', evening: 'evening', meeting: 'evening', over: game.won ? 'morning' : 'night' }[game.phase];
    const m = MOOD[key];
    const k = this.mood ? 1 - Math.exp(-dt * 1.8) : 1;
    this.mood = key;
    this.hemi.color.lerp(m.hemi, k);
    this.hemi.groundColor.lerp(m.ground, k);
    this.hemi.intensity += (m.hi - this.hemi.intensity) * k;
    this.sun.color.lerp(m.sun, k);
    this.sun.intensity += (m.si - this.sun.intensity) * k;
    this.glass.color.lerp(m.glass, k);
    this.scene.background.lerp(m.bg, k);
    const mine = game.mine;
    const here = mine ? roomAt(mine.x, mine.z) : null;
    for (const l of this.lamps) {
      let want = 0;
      if (m.lamp) want = key === 'evening' ? (['kitchen', 'lounge'].includes(l.userData.room) ? m.lamp * 1.5 : m.lamp * 0.3) : game.phase === 'enter' ? 9 : l.userData.room === here ? m.lamp : l.userData.room === 'kitchen' ? 6 : 3;
      l.intensity += (want - l.intensity) * k;
    }
    // people
    game.actors.forEach((a, i) => {
      const b = this.persons[i];
      b.model.visible = a.state !== 'gone';
      if (!b.model.visible) return;
      const jump = Math.hypot(a.x - b.x, a.z - b.z) > 3;
      const s = jump ? 1 : 1 - Math.exp(-dt * 18);
      b.x += (a.x - b.x) * s;
      b.z += (a.z - b.z) * s;
      let y = 0;
      let [x, z, rot] = [b.x, b.z, a.a];
      let clip = 'Unarmed_Idle';
      if (a.state === 'lie') { clip = 'Lie_Idle'; y = 0.62; rot = 0; z -= 0.05; }
      else if (a.state === 'dead') { clip = 'Death_A'; }
      else if (a.state === 'sit') { clip = 'Sit_Chair_Idle'; y = a.seat?.y || 0.02; if (!a.seat) { x += Math.sin(rot) * 0.28; z += Math.cos(rot) * 0.28; } }
      else if (a.state === 'walk') clip = a.speed > 3.5 ? 'Running_A' : 'Walking_A';
      else if (a.state === 'act') clip = 'Interact';
      if (game.q && !game.q.final && i === game.body) clip = a.state === 'sit' ? clip : 'Idle';
      this.play(b, clip, 0.2, clip === 'Death_A');
      b.action.timeScale = clip === 'Walking_A' ? 1.35 : clip === 'Running_A' ? 1.1 : clip === 'Lie_Idle' ? 0.6 : 1;
      b.mixer.update(dt);
      b.y = (b.y ?? y) + (y - (b.y ?? y)) * (jump ? 1 : 1 - Math.exp(-dt * 14));
      b.model.position.set(x, b.y, z);
      let da = rot - (b.rot ?? rot);
      da = Math.atan2(Math.sin(da), Math.cos(da));
      b.rot = (b.rot ?? rot) + da * (1 - Math.exp(-dt * 12));
      b.model.rotation.y = b.rot;
      // eyes: closed in sleep, a blink now and then (never while they watch you)
      const sus = i === game.body || game.body == null ? 0 : game.suspOf(i);
      const blink = (T * 0.31 + i * 0.37) % 1 < 0.035 && sus < 45;
      b.eyes.scale.y = a.state === 'lie' && a.stir < 100 ? 0.12 : a.state === 'dead' ? 0.12 : blink ? 0.12 : 1;
      // those who suspect you turn their heads after you
      let turn = 0;
      if (mine && i !== game.body && a.awake && sus > 30) {
        const d = Math.hypot(mine.x - a.x, mine.z - a.z);
        if (d < 8 && (roomAt(a.x, a.z) === here || d < 4)) {
          turn = Math.atan2(mine.x - x, mine.z - z) - b.rot;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          turn = Math.max(-1.25, Math.min(1.25, turn));
        }
      }
      if (game.meeting?.look != null && i !== game.meeting.look && a.state === 'sit') {
        const t = this.persons[game.meeting.look];
        turn = Math.atan2(t.model.position.x - x, t.model.position.z - z) - b.rot;
        turn = Math.max(-1.2, Math.min(1.2, Math.atan2(Math.sin(turn), Math.cos(turn))));
      }
      b.turn = (b.turn || 0) + (turn - (b.turn || 0)) * (1 - Math.exp(-dt * 6));
      b.headMesh.rotation.y = b.turn; // (the mixer writes the bone itself only when it changes)
    });
    // you
    this.ring.visible = !!mine && !['over', 'meeting'].includes(game.phase);
    if (mine) { const b = this.persons[game.body]; this.ring.position.set(b.model.position.x, 0.12, b.model.position.z); this.ring.material.opacity = 0.55 + Math.sin(T * 3) * 0.2; }
    // glowing marks: what can be searched here, what has to be done
    let g = 0;
    if (mine && !game.q && ['night', 'morning', 'day'].includes(game.phase)) {
      for (const u of game.usables()) {
        const show = (u.type === 'search' && !u.done) || (u.type === 'chore' && u.mine);
        if (!show || g >= this.glows.length) continue;
        const s = this.glows[g++];
        s.visible = true;
        s.position.set(u.x, u.y + 0.15 + Math.sin(T * 2.6 + g) * 0.06, u.z);
        s.scale.setScalar((u.type === 'chore' ? 1.6 : 1.05) + Math.sin(T * 4 + g) * 0.12);
        s.material.color.set(u.type === 'chore' ? '#8fe0ff' : '#ffffff');
      }
    }
    for (; g < this.glows.length; g++) this.glows[g].visible = false;
    // the shadow
    const free = game.phase === 'enter';
    this.shadeA = (this.shadeA ?? 0) + ((free ? 1 : 0) - (this.shadeA ?? 0)) * (1 - Math.exp(-dt * 5));
    this.shade.visible = this.shadeA > 0.02;
    if (free && ui.pointer) {
      const p = this.ground(ui.pointer.x, ui.pointer.y);
      const q = 1 - Math.exp(-dt * 3.2);
      this.shade.position.x += (Math.max(-22, Math.min(22, p.x)) - this.shade.position.x) * q;
      this.shade.position.z += (Math.max(-9, Math.min(9, p.z)) - this.shade.position.z) * q;
    } else if (!free && mine) { this.shade.position.x += (mine.x - this.shade.position.x) * 0.2; this.shade.position.z += (mine.z - this.shade.position.z) * 0.2; }
    if (this.shade.visible) {
      for (const p of this.puffs) {
        const u = p.userData;
        const a = u.a + T * u.k;
        const h = (u.h + T * 0.35 * u.k) % 2.3;
        const r = u.r * (1.25 - h * 0.35);
        p.position.set(Math.cos(a) * r, h * this.shadeA + 0.15, Math.sin(a) * r);
        p.scale.setScalar((1.25 - h * 0.28) * this.shadeA);
        p.material.opacity = 0.75 * this.shadeA;
      }
      for (const e of this.shadeEyes) e.scale.set(1.3 * this.shadeA, 0.7 * this.shadeA * (Math.sin(T * 0.9) > 0.985 ? 0.1 : 1), 0.5);
      this.shadeLight.intensity = 14 * this.shadeA;
    }
    // camera
    let tx = 0;
    let tz = -0.6;
    let dist = Math.max(41, 81 / Math.max(0.9, this.camera.aspect));
    let pitch = 0.92;
    if (game.q && !game.q.final) { const a = game.actors[game.q.asker]; tx = (a.x + mine.x) / 2; tz = (a.z + mine.z) / 2 + 1.5; dist = 12.5; pitch = 0.72; }
    else if (['meeting', 'evening'].includes(game.phase) || game.q?.final || game.pendingFinal?.final) { tx = TABLE.x; tz = TABLE.z + (game.phase === 'meeting' ? 1.7 : 1); dist = game.phase === 'meeting' ? 15 : 24; pitch = 0.78; }
    else if (game.phase === 'over' && !game.won) { tx = TABLE.x; tz = TABLE.z + 1; dist = 20; }
    else if (mine) { tx = mine.x; tz = mine.z - 0.4; dist = this.zoom; pitch = 0.9; }
    const q = this.snap ? 1 : 1 - Math.exp(-dt * (game.q ? 4 : 3.4));
    this.snap = false;
    this.look.x += (tx - this.look.x) * q;
    this.look.z += (tz - this.look.z) * q;
    this.dist += (dist - this.dist) * q;
    this.pitch = (this.pitch ?? pitch) + (pitch - (this.pitch ?? pitch)) * q;
    this.camera.position.set(this.look.x, Math.sin(this.pitch) * this.dist, this.look.z + Math.cos(this.pitch) * this.dist);
    this.camera.lookAt(this.look.x, 0.8, this.look.z);
    this.camera.updateMatrixWorld();
    if (!this.skip) this.renderer.render(this.scene, this.camera);
  }
}

// Painted places for the photographs.
function backdrop(kind, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const sky = { sea: ['#8fd0ea', '#e8f6f4'], mountain: ['#9cc7ea', '#f0f4ee'], orange: ['#ffd27a', '#ffeecb'], snow: ['#33406f', '#8a7fb8'], canal: ['#f2b98a', '#fbe6cc'], desert: ['#f6c27a', '#fde9c0'] }[kind];
  const q = g.createLinearGradient(0, 0, 0, h * 0.6);
  q.addColorStop(0, sky[0]);
  q.addColorStop(1, sky[1]);
  g.fillStyle = q;
  g.fillRect(0, 0, w, h);
  const poly = (col, pts) => { g.fillStyle = col; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h))); g.closePath(); g.fill(); };
  const disc = (col, x, y, r) => { g.fillStyle = col; g.beginPath(); g.arc(x * w, y * h, r * h, 0, 7); g.fill(); };
  if (kind === 'sea') {
    disc('#fff6d0', 0.82, 0.18, 0.09);
    g.fillStyle = '#3f8fb8'; g.fillRect(0, h * 0.5, w, h);
    g.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 26; i++) g.fillRect(((i * 137) % 100) / 100 * w, h * (0.53 + ((i * 29) % 24) / 100), 46, 3);
    poly('#f7f3ea', [[0.1, 0.5], [0.16, 0.24], [0.17, 0.5]]); poly('#c8553d', [[0.07, 0.5], [0.24, 0.5], [0.21, 0.56], [0.1, 0.56]]);
    poly('#f0d9a4', [[0, 0.8], [1, 0.74], [1, 1], [0, 1]]);
  } else if (kind === 'mountain') {
    poly('#8aa0b8', [[0, 0.62], [0.2, 0.18], [0.42, 0.62]]); poly('#fff', [[0.2, 0.18], [0.27, 0.32], [0.2, 0.3], [0.14, 0.32]]);
    poly('#6f88a4', [[0.3, 0.62], [0.62, 0.08], [1, 0.62]]); poly('#fff', [[0.62, 0.08], [0.73, 0.24], [0.63, 0.21], [0.53, 0.25]]);
    poly('#5b8a52', [[0, 0.62], [1, 0.56], [1, 1], [0, 1]]);
    for (let i = 0; i < 12; i++) { const x = (i * 0.09 + 0.02) % 1; poly('#3d6b46', [[x, 0.7], [x + 0.03, 0.5], [x + 0.06, 0.7]]); }
  } else if (kind === 'orange') {
    poly('#f7efe0', [[0.0, 0.3], [0.25, 0.3], [0.25, 0.8], [0, 0.8]]); poly('#f3dfc0', [[0.7, 0.22], [1, 0.22], [1, 0.8], [0.7, 0.8]]); poly('#c8553d', [[0.68, 0.22], [1, 0.16], [1, 0.22]]);
    g.fillStyle = '#e3c493'; g.fillRect(0, h * 0.72, w, h);
    for (const x of [0.12, 0.36, 0.62, 0.88]) { g.fillStyle = '#7a4f34'; g.fillRect(x * w - 6, h * 0.45, 12, h * 0.3); disc('#4f8a4a', x, 0.4, 0.15); for (let i = 0; i < 7; i++) disc('#f28a2a', x + Math.cos(i * 2.4) * 0.06, 0.4 + Math.sin(i * 2.4) * 0.09, 0.022); }
  } else if (kind === 'snow') {
    g.strokeStyle = 'rgba(110,240,190,.45)'; g.lineWidth = 26; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(0, h * (0.12 + i * 0.08)); g.bezierCurveTo(w * 0.3, h * (0 + i * 0.1), w * 0.6, h * (0.34 + i * 0.05), w, h * (0.08 + i * 0.07)); g.stroke(); }
    poly('#c9d3ec', [[0, 0.66], [0.3, 0.36], [0.55, 0.62], [0.8, 0.4], [1, 0.62], [1, 1], [0, 1]]);
    poly('#f3f6fc', [[0, 0.74], [1, 0.68], [1, 1], [0, 1]]); poly('#b8453c', [[0.08, 0.72], [0.08, 0.56], [0.14, 0.49], [0.2, 0.56], [0.2, 0.72]]); g.fillStyle = '#ffd98a'; g.fillRect(w * 0.12, h * 0.6, 24, 24);
  } else if (kind === 'canal') {
    [['#d98a6a', 0, 0.3], ['#e8c08a', 0.17, 0.24], ['#c9705a', 0.72, 0.26], ['#e9d3a8', 0.86, 0.32]].forEach(([col, x, y]) => { g.fillStyle = col; g.fillRect(x * w, y * h, w * 0.18, h * 0.5); g.fillStyle = '#5a4a52'; for (let i = 0; i < 6; i++) g.fillRect((x + 0.03 + (i % 2) * 0.075) * w, (y + 0.07 + Math.floor(i / 2) * 0.12) * h, 16, 26); });
    g.fillStyle = '#4f9a9a'; g.fillRect(0, h * 0.7, w, h); g.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 18; i++) g.fillRect(((i * 61) % 100) / 100 * w, h * (0.73 + ((i * 17) % 22) / 100), 40, 3);
    g.strokeStyle = '#7a5a4a'; g.lineWidth = 16; g.beginPath(); g.arc(w * 0.5, h * 0.86, w * 0.2, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  } else {
    disc('#fff3c4', 0.2, 0.2, 0.1); poly('#e0a860', [[0, 0.66], [0.3, 0.46], [0.6, 0.64], [0.85, 0.5], [1, 0.6], [1, 1], [0, 1]]); poly('#efc583', [[0, 0.8], [0.5, 0.68], [1, 0.8], [1, 1], [0, 1]]);
    g.fillStyle = '#7a5a3a'; g.fillRect(w * 0.84, h * 0.34, 9, h * 0.36); for (let i = 0; i < 6; i++) { g.save(); g.translate(w * 0.847, h * 0.34); g.rotate(i * 1.05); g.fillStyle = '#5b8a4a'; g.beginPath(); g.ellipse(36, 0, 40, 8, 0, 0, 7); g.fill(); g.restore(); }
    poly('#fbf3e2', [[0.04, 0.68], [0.04, 0.5], [0.2, 0.5], [0.2, 0.68]]); disc('#fbf3e2', 0.12, 0.5, 0.07);
  }
  g.fillStyle = 'rgba(255,214,150,.12)';
  g.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
