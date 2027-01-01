// Draws the night: bodies, attacks, camera, names over heads. Reads the sim, changes nothing in it.
import * as THREE from 'three';
import { HALL } from './data.js';
import { loadLibrary, makeHero, makeKing, makeMinion } from './actor.js';
import { buildHall } from './hall.js';
import { createFx } from './fx.js';
import { createThings } from './things.js';
import { createPost } from './post.js';
import { QUIRKS } from './weird.js';
import { makeEnvironment, POOLS, STONES, U } from './surface.js';

const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => 1 - (1 - k) * (1 - k);
const COLOR = { sweep: '#5fd2ff', slam: '#ffb04a', leap: '#ff7a5c', breath: '#7ff0ff', hands: '#a6ff9e' };

export async function createView({ canvas, overlay, assets, phone = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  renderer.toneMapping = THREE.NoToneMapping; // (post.js does the film tones)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a0c18');
  scene.fog = new THREE.Fog('#10142a', 30, 88);
  scene.environment = makeEnvironment(renderer);
  scene.environmentIntensity = 0.45;
  const camera = new THREE.PerspectiveCamera(58, 1, 0.3, 130);
  const lib = await loadLibrary(assets);
  const hall = buildHall(lib, `data:image/png;base64,${assets.hall_atlas}`);
  scene.add(hall.group);
  const things = createThings(lib, hall.mat);
  const built = []; // what stands in the hall now
  const minions = new Map();
  let build = null; // the build screen: { ghost }
  const king = makeKing(lib);
  king.mats = new Set();
  king.root.traverse((o) => o.isMesh && king.mats.add(o.material));
  scene.add(king.root);
  const aura = new THREE.PointLight('#57c8ff', 14, 8, 1.8);
  scene.add(aura);
  const fx = createFx(scene);
  const ctx = overlay.getContext('2d');

  const bodies = new Map();
  const floats = []; // words that rise
  const bubbles = new Map();
  const cam = { yaw: Math.PI, pitch: 0.6, dist: 13, side: 1.7, look: 0, shake: 0, x: 0, y: 5, z: 0, fov: 58 };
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
  const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff6be0').multiplyScalar(4) });
  const coldMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#6fdcff').multiplyScalar(4) });
  const shots = new Map();
  const boneMat = things.bone;
  const fingerGeo = things.spike;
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

  // a soft dark spot under everyone, where there are no shadows
  const blobs = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){gl_FragColor=vec4(0.,0.,0.,.6*smoothstep(1.,.15,length(u)));}' }),
    90,
  );
  blobs.frustumCulled = false;
  blobs.visible = false;
  scene.add(blobs);
  const _m = new THREE.Matrix4();
  function spots() {
    let n = 0;
    const put = (o, r) => {
      if (n >= 90 || !o.visible) return;
      const k = r * Math.max(0.4, 1 - Math.max(0, o.position.y) * 0.12);
      _m.makeScale(k, 1, k).setPosition(o.position.x, 0.1, o.position.z);
      blobs.setMatrixAt(n++, _m);
    };
    if (!title) put(king.root, 3.4 * king.root.scale.x);
    for (const b of bodies.values()) put(b.root, 1.7 * b.root.scale.x);
    for (const m of minions.values()) put(m.root, 1.6);
    blobs.count = n;
    blobs.instanceMatrix.needsUpdate = true;
  }

  // ---- how fine the picture is: best, good, fast; 'auto' starts at best and steps down when it is slow ----
  const post = createPost(renderer, scene, camera, hall.torches);
  const LEVELS = ['best', 'good', 'fast', 'phone'];
  const first = phone ? 'phone' : 'best'; // where 'by itself' begins
  let level = first;
  let sharp = 1; // the phone picture gives up sharpness next
  let auto = true;
  let slow = 0;
  let frames = -30; // the first ones load things
  function setLevel(l) {
    level = l;
    const q = post.set(l);
    hall.green.set(q.glass, q.plants);
    hall.shadows(q.shadow);
    hall.lite(!!q.lite);
    aura.visible = !q.lite;
    blobs.visible = !!q.lite;
    for (const m of STONES) {
      if (!!m.defines.LOW === !!q.lite) continue;
      if (q.lite) m.defines.LOW = 1;
      else delete m.defines.LOW;
      m.needsUpdate = true;
    }
    sharp = 1;
    slow = 0;
    frames = -20;
    size();
  }
  function setPicture(p) {
    const was = auto;
    auto = !LEVELS.includes(p);
    if (!auto && p !== level) setLevel(p);
    else if (auto && !was) setLevel(first);
  }
  function watchSpeed(dt) {
    if ((!auto && level !== 'phone') || (level === 'phone' && sharp < 0.6) || document.hidden) return;
    if (++frames <= 0) return;
    slow += dt;
    // after 100 frames, or two seconds when it crawls
    if (frames < 100 && slow < 2) return;
    const each = slow / frames;
    if (level === 'phone') {
      if (each > 1 / 50) {
        sharp *= each > 1 / 30 ? 0.68 : 0.82;
        size();
        frames = -20;
      } else frames = 0;
      slow = 0;
    } else if (each > 1 / 12) setLevel('phone');
    else if (each > 1 / 20 && level !== 'fast') setLevel('fast');
    else if (each > 1 / 43) setLevel(LEVELS[LEVELS.indexOf(level) + 1]);
    else frames = slow = 0;
  }
  let wide = 58;
  function size() {
    W = innerWidth;
    HH = innerHeight;
    const pr = Math.min(devicePixelRatio || 1, 1.75);
    const fine = Math.min(devicePixelRatio || 1, post.set(level).ratio) * sharp;
    renderer.setPixelRatio(fine);
    renderer.setSize(W, HH, false);
    post.size(renderer.domElement.width, renderer.domElement.height);
    camera.aspect = W / HH;
    // held upright the picture is narrow: a wider lens, so you still see who stands beside you
    wide = clamp((2 * Math.atan(0.42 / camera.aspect) * 180) / Math.PI, 58, 82);
    camera.fov = build ? 58 : wide;
    camera.updateProjectionMatrix();
    overlay.width = W * pr;
    overlay.height = HH * pr;
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    ui = clamp(Math.min(HH, W * 1.6) / 900, 0.72, 1.35);
    fx.glow.mat.uniforms.k.value = fx.dust.mat.uniforms.k.value = HH * fine * 0.9;
  }
  addEventListener('resize', size);
  setLevel(first);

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
    if (build) ghost(null);
    build = null;
    scene.fog.near = 30;
    scene.fog.far = 88;
    hall.all(false);
    show(s.run);
    // the sim's own walls, plates and gates, next to what stands for them
    for (const [k, l] of [['wall', s.walls], ['spikes', s.traps]]) built.filter((g) => g.k === k).forEach((g, n) => (g.live = l[n]));
    for (const g of built) if (g.k === 'gate') g.live = s.gates[g.door];
    king.root.rotation.x = 0;
    king.stop();
    size();
    cam.yaw = 0;
    cam.pitch = 0.6;
    cam.set = false;
    pose = null;
  }
  // Put the things of a run in the hall.
  function show(run) {
    for (const g of built.splice(0)) g.removeFromParent();
    for (const m of minions.values()) m.dispose();
    minions.clear();
    const gates = {};
    for (const t of run?.things || []) {
      if (t.k === 'soldier' || t.k === 'mage') {
        if (sim) continue; // the fight draws its own
        const a = makeMinion(lib, t.k);
        a.root.position.set(t.x, 0, t.z);
        a.loop('Idle_Combat', 0.8);
        if (build) a.root.scale.multiplyScalar(1.6); // easy to see from above
        scene.add(a.root);
        minions.set(t, a);
        continue;
      }
      const g = things.make(t.k === 'gate' ? { ...t, n: (gates[t.door] = (gates[t.door] ?? -1) + 1) } : t);
      g.k = t.k;
      g.door = t.door;
      g.nth = gates[t.door] || 0;
      scene.add(g);
      built.push(g);
    }
  }
  // ---- the build screen: the whole hall from above ----
  function startBuild(run) {
    sim = null;
    title = false;
    for (const b of bodies.values()) b.dispose();
    bodies.clear();
    bubbles.clear();
    floats.length = 0;
    if (build) ghost(null);
    fx.clear();
    build = { ghost: null, k: null };
    scene.fog.near = 200;
    scene.fog.far = 400;
    hall.all(true);
    hall.follow(0, 0);
    king.root.position.set(0, 0.62, -28.75);
    king.root.rotation.y = 0;
    king.stop();
    show(run);
    size();
  }
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function floorAt(x, y) {
    ray.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, 1 - (y / HH) * 2), camera);
    const p = ray.ray.intersectPlane(ground, new THREE.Vector3());
    return p && { x: p.x, z: p.z };
  }
  // What you are about to put down, green or red.
  function ghost(t, ok) {
    if (!build) return;
    const key = t && t.k;
    if (build.k !== key) {
      build.ghost?.removeFromParent();
      build.ghost = null;
      build.k = key;
      if (t) {
        const helper = t.k === 'soldier' || t.k === 'mage';
        build.ghost = helper ? new THREE.Mesh(new THREE.ConeGeometry(0.7, 2, 6).translate(0, 1, 0), new THREE.MeshBasicMaterial()) : things.make(t);
        build.mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthTest: false });
        build.ghost.traverse((o) => {
          if (!o.isMesh) return;
          o.material = build.mat;
          o.castShadow = false;
          o.renderOrder = 9;
        });
        if (build.ghost.sp) build.ghost.sp.visible = true;
        scene.add(build.ghost);
      }
    }
    if (!t) return;
    build.mat.color.set(ok ? '#6dff9a' : '#ff5540');
    const at = t.k === 'gate' ? things.make(t) : null;
    build.ghost.position.set(at ? at.position.x : t.x, 0.05, at ? at.position.z : t.z);
    build.ghost.rotation.y = t.r ? Math.PI / 2 : 0;
  }
  function showTitle(run) {
    title = true;
    sim = null;
    if (build) ghost(null);
    build = null;
    scene.fog.near = 30;
    scene.fog.far = 88;
    hall.all(false);
    hall.follow(0, -22);
    show(run);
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
    else if (e.type === 'mutate') {
      fx.burst(h.x, 1, h.z, 30, { color: QUIRKS[e.id].color, speed: 3, up: 4, size: 0.24, life: 0.9, wide: 0.6 });
      fx.ring(h.x, h.z, 2.2, QUIRKS[e.id].color, 0.45, 1);
      float(h.x, 2.9, h.z, `${QUIRKS[e.id].name}!`, QUIRKS[e.id].color, 1.5, 1.5);
    } else if (e.type === 'power') {
      const s = sim.boss;
      fx.burst(s.x, 1.5, s.z, 36, { color: '#ffd24a', speed: 4, up: 5, size: 0.26, life: 1, wide: 1 });
      fx.ring(s.x, s.z, 4, '#ffd24a', 0.6, 0.5);
    } else if (e.type === 'through') float(h.x, 2.6, h.z, 'Right through!', '#a9d8ff', 1.1, 0.9);
    else if (e.type === 'boing') {
      float(h.x, 1.8, h.z, 'Boing!', '#ff8fd0', 1.3, 0.8);
      fx.ring(h.x, h.z, 1.3, '#ff8fd0', 0.3);
    } else if (e.type === 'pop') float(h.x, 3, h.z, 'Pffffft!', '#ffb46a', 1.7, 1.3);
    else if (e.type === 'bowled') float(h.x, 2.4, h.z, 'Bowled over!', '#ffd24a', 1.3, 1);
    else if (e.type === 'oops') float(e.o.x, 2.8, e.o.z, 'Oops!', '#c9a0ff', 1.4, 1);
    else if (e.type === 'blink') {
      for (const [x, z] of [[e.x, e.z], [h.x, h.z]]) fx.burst(x, 1, z, 14, { color: '#6ff0ff', speed: 1.6, up: 2.5, size: 0.2, life: 0.6, wide: 0.5 });
    } else if (e.type === 'double') fx.burst(h.x, 1, h.z, 24, { color: '#9dff8a', speed: 3, up: 4, size: 0.22, life: 0.8 });
    else if (e.type === 'boom') {
      fx.ring(h.x, h.z, e.r, '#ff7a3c', 0.45);
      fx.crack(h.x, h.z, e.r * 0.7);
      fx.burst(h.x, 1, h.z, 34, { color: '#ffb04a', speed: 8, up: 7, size: 0.28, life: 0.8, g: 14 });
      fx.burst(h.x, 0.6, h.z, 14, { dust: true, color: '#6c6678', speed: 4, up: 3, size: 1, life: 1, grow: 1.8, a: 0.5 });
      float(h.x, 2.6, h.z, 'Boom!', '#ffb04a', 2, 1.1);
      shake(0.45);
    } else if (e.type === 'zap') {
      for (let i = 0; i <= 16; i++) {
        const k = i / 16;
        const j = Math.sin(k * Math.PI) * 0.6;
        fx.glow.add(lerp(e.from.x, h.x, k) + (Math.random() - 0.5) * j, 1.3 + Math.random() * j, lerp(e.from.z, h.z, k) + (Math.random() - 0.5) * j, 0, 0, 0, { color: '#d9f0ff', size: 0.34, life: 0.32 });
      }
      float(h.x, 2.6, h.z, 'Zap!', '#bfe6ff', 1.3, 0.8);
    } else if (e.type === 'echo') {
      fx.ring(e.area.x, e.area.z, e.area.r, '#c9a0ff', 0.45);
      shake(0.15);
    } else if (e.type === 'swing' && b) {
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
      float(h.x, 1.4, h.z, `+${e.gold} gold`, '#ffd24a', 1.15, 1.3);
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
    } else if (e.type === 'mswing') {
      const m = minions.get(e.m.id);
      m?.play(m.look.swing, { from: Math.max(0, m.look.hit - 0.38) });
    } else if (e.type === 'mhit') {
      const m = minions.get(e.m.id);
      if (m) m.flash = 0.8;
      fx.burst(e.m.x, 1.1, e.m.z, 5, { color: '#e8e2cc', speed: 3, up: 3, size: 0.1, life: 0.4, g: 12 });
    } else if (e.type === 'mdied') {
      minions.get(e.m.id)?.play('Death_C_Skeletons', { hold: true, speed: 1.3 });
      fx.burst(e.m.x, 1, e.m.z, 14, { color: '#7fe9ff', speed: 2, up: 3, size: 0.18, life: 0.9 });
    } else if (e.type === 'bash') fx.burst(e.what.x * 0.98, 1, e.what.z * 0.98, 6, { color: '#ffd7a0', speed: 3, up: 3, size: 0.1, life: 0.35, g: 9 });
    else if (e.type === 'broke') {
      fx.burst(e.what.x, 0.8, e.what.z, 22, { dust: true, color: '#9a93a8', speed: 4, up: 2.5, size: 0.8, life: 0.9, grow: 1, a: 0.5, wide: 1 });
      float(e.what.x, 2.4, e.what.z, 'Broken!', '#ff9d7a', 1.1, 1);
    } else if (e.type === 'strike') strike(e);
    else if (e.type === 'launch') {
      const s = sim.boss;
      fx.burst(s.x, 0.2, s.z, 14, { dust: true, color: '#85829a', speed: 4, up: 1.5, size: 0.8, life: 0.8, grow: 1.2, a: 0.5 });
      shake(0.2);
    } else if (e.type === 'fake') {
      if (!e.early) fx.ring(sim.boss.x, sim.boss.z, 2.6, '#ffc940', 0.35, 1.2);
    } else if (e.type === 'spikes') {
      const p = built.find((q) => q.live === e.trap);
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
    b.root.position.set(at(h, 'x'), at(h, 'y'), at(h, 'z'));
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
    const q = QUIRKS[h.w];
    b.size = lerp(b.size ?? 1, h.size || 1, 1 - Math.exp(-9 * dt));
    b.sy = lerp(b.sy ?? 1, sy, 1 - Math.exp(-25 * dt));
    b.root.scale.set(b.size, b.size * b.sy, b.size);
    if (b.w !== h.w) {
      b.w = h.w;
      b.mat.color.set(q && h.w !== 'tiny' ? q.color : '#ffffff');
      const see = h.w === 'ghost';
      if (b.mat.transparent !== see) {
        b.mat.transparent = see;
        b.mat.needsUpdate = true;
      }
      b.mat.opacity = 1;
    }
    if (h.w === 'ghost') b.mat.opacity = lerp(b.mat.opacity, h.ghost ? 0.16 : 0.8, 1 - Math.exp(-10 * dt));
    if (h.w === 'bouncy' && run > 0.4 && h.state === 'fight') b.root.position.y += Math.abs(Math.sin(time * 8 + h.id)) * 0.7;
    b.tilt.rotation.z = h.w === 'dizzy' && h.alive ? Math.sin(time * 4 + h.id) * 0.3 : 0;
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
    b.head = lerp(b.head ?? 1, q?.head || 1, 1 - Math.exp(-9 * dt));
    if (b.head > 1.01) b.bones.head.scale.setScalar(b.head);
    else if (b.big) b.bones.head.scale.setScalar(1);
    b.big = b.head > 1.01;
    if (h.w === 'bomb' && h.alive && b.flash < 0.1) b.mat.emissive.setRGB(0.55 * Math.max(0, Math.sin(time * 9 + h.id)) ** 2, 0.04, 0);
    if (h.w === 'golden' && b.flash < 0.1) b.mat.emissive.set('#5a3a05');
  }

  // ---- camera ----
  // a pillar between you and the king turns to glass
  function glass(dt) {
    const b = sim?.boss;
    for (const p of hall.pillars) {
      let hide = !!build; // from above they would cover the floor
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
      p.flame.visible = m.opacity > 0.5 || !!build;
    }
  }
  function look(dx, dy) {
    cam.yaw = wrap(cam.yaw - dx);
    cam.pitch = clamp(cam.pitch + dy, 0.12, 1.2);
  }
  const _t = new THREE.Vector3();
  // between two steps of the rules: where someone is right now
  const at = (o, a) => (o[a + '0'] == null || Math.abs(o[a] - o[a + '0']) > 1.5 ? o[a] : lerp(o[a + '0'], o[a], view.between));
  const LX = HALL.x - 0.8;
  const LZ = HALL.z - 0.8;
  const _e = new THREE.Vector3();
  function moveCamera(dt) {
    if (build) {
      // from above, the south door to the right: the long hall fills the screen
      if (camera.aspect < 1) {
        // held upright: the throne at the top, the south door below
        camera.up.set(0, 0, -1);
        camera.position.set(0, clamp(27 / (0.554 * camera.aspect), 72, 124), 5);
        camera.lookAt(0, 0, 5);
        camera.up.set(0, 1, 0);
        return;
      }
      const d = Math.max(72, 118 / camera.aspect);
      camera.up.set(1, 0, 0);
      camera.position.set(-6.4, d, 0);
      camera.lookAt(-6.4, 0, 0);
      camera.up.set(0, 1, 0);
      return;
    }
    if (title) {
      const a = Math.sin(time * 0.12) * 0.35;
      camera.position.set(Math.sin(a) * 9 - 1.2, 2.7 + Math.sin(time * 0.2) * 0.3, -28.6 + Math.cos(a) * 9.5);
      camera.lookAt(-2.6 * (W > 760 ? 1 : 0), W < HH ? 1.2 : 3.6, -29);
      return;
    }
    // Over the king's right shoulder, from well above: he stands left of the middle and low, and the
    // middle of the screen is free for the ones he fights.
    const b = sim.boss;
    const sx = Math.sin(cam.yaw);
    const sz = Math.cos(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const side = clamp(camera.aspect, 0.45, 1);
    // it goes exactly with him, so walking and turning at once feels like one movement. Only a leap is eased
    const k = cam.set ? 1 - Math.exp(-9 * dt) : 1;
    const leap = b.act?.phase === 'air';
    cam.loose = leap ? 1 : Math.max(0, (cam.loose || 0) - dt * 3);
    const go = cam.set ? lerp(1, 1 - Math.exp(-12 * dt), cam.loose) : 1;
    cam.fx = lerp(cam.fx ?? 0, at(b, 'x'), go);
    cam.fz = lerp(cam.fz ?? 0, at(b, 'z'), go);
    cam.zoom = lerp(cam.zoom ?? cam.dist, cam.dist, k);
    // (kept inside the walls, so that the view always points exactly where W walks)
    const tx = clamp(cam.fx + sx * 3.2 - sz * cam.side * side, -LX, LX);
    const tz = clamp(cam.fz + sz * 3.2 + sx * cam.side * side, -LZ, LZ);
    const ty = 1.6 + b.y * 0.3;
    // never outside the walls: the way back is cut short, and the view climbs instead
    let d = cam.zoom;
    const lim = (from, dir, hi) => {
      if (Math.abs(dir) > 0.001) d = Math.min(d, Math.max(0, ((dir > 0 ? hi : -hi) - from) / dir));
    };
    lim(tx, -sx * cp, LX);
    lim(tz, -sz * cp, LZ);
    d = Math.max(0.4, d);
    cam.back = cam.set ? Math.min(d, lerp(cam.back, d, 1 - Math.exp(-4 * dt))) : d;
    cam.set = true;
    const lost = Math.max(0, cam.zoom - cam.back);
    cam.x = tx - sx * cp * cam.back;
    cam.z = tz - sz * cp * cam.back;
    cam.y = ty + Math.sin(cam.pitch) * cam.zoom + lost * 0.12;
    cam.shake = Math.max(0, cam.shake - dt * 2.2);
    const s = cam.shake * cam.shake * 0.4;
    camera.position.set(cam.x + Math.sin(time * 71) * s, cam.y + Math.sin(time * 83) * s, cam.z + Math.sin(time * 97) * s);
    _t.set(tx, ty, tz);
    camera.lookAt(_t);
    // whoever stands behind the king is seen through him
    let hide = false;
    for (const h of sim.heroes) {
      if (!h.alive || h.out) continue;
      _e.set(h.x, 1, h.z);
      const dx = _e.x - camera.position.x;
      const dy = _e.y - camera.position.y;
      const dz = _e.z - camera.position.z;
      const q = ((b.x - camera.position.x) * dx + (b.z - camera.position.z) * dz) / (dx * dx + dz * dz || 1);
      if (q <= 0 || q >= 0.99) continue;
      const off = Math.hypot(camera.position.x + dx * q - b.x, camera.position.z + dz * q - b.z);
      if (off < 1.25 && camera.position.y + dy * q < b.y + 4.4) hide = true;
    }
    king.see = lerp(king.see ?? 1, hide && sim.over !== 'fell' ? 0.32 : 1, 1 - Math.exp(-10 * dt));
    const glassy = king.see < 0.97;
    for (const m of king.mats) {
      if (m.transparent !== glassy) {
        m.transparent = glassy;
        m.needsUpdate = true;
      }
      m.opacity = glassy ? king.see : 1;
    }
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
      const p = project(h.x, h.y + (bodies.get(h.id)?.height || 1.8) * (h.w === 'head' ? 1.35 : 1) * (bodies.get(h.id)?.size || 1) + 0.45, h.z);
      const on = p.ok && p.x > 20 && p.x < W - 20 && p.y > 20 && p.y < HH - 20;
      if (on) {
        const k = clamp(12 / p.near, 0.62, 1.15) * ui;
        const w = 62 * k;
        ctx.fillStyle = 'rgba(8,8,18,.75)';
        ctx.fillRect(p.x - w / 2 - 2, p.y - 3 * k - 2, w + 4, 6 * k + 4);
        ctx.fillStyle = h.fleeing ? '#ffd24a' : '#e8503f';
        ctx.fillRect(p.x - w / 2, p.y - 3 * k, (w * Math.max(0, h.hp)) / h.maxHp, 6 * k);
        text(h.fleeing ? `${h.name} is running!` : h.w ? `${QUIRKS[h.w].name} ${h.name}` : h.name, p.x, p.y - 15 * k, Math.max(13, (h.fleeing ? 19 : 15) * k), h.fleeing ? '#ffd24a' : h.w ? QUIRKS[h.w].color : '#f3ecdc', h.fleeing ? 1 : 0.92);
      }
      if (h.fleeing && !on) {
        // an arrow at the edge of the screen
        const b = sim.boss;
        const a = wrap(Math.atan2(h.x - b.x, h.z - b.z) - cam.yaw);
        const ex = clamp(W / 2 - Math.sin(a) * W * 0.44, 90, W - 90);
        const ey = clamp(HH / 2 - Math.cos(a) * HH * 0.36, Math.min(130, HH * 0.3), HH - Math.min(210, HH * 0.4));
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
    for (const m of sim.minions) {
      if (!m.alive || m.hp >= m.maxHp) continue;
      const p = project(m.x, 2.3, m.z);
      if (!p.ok) continue;
      ctx.fillStyle = 'rgba(8,8,18,.75)';
      ctx.fillRect(p.x - 20, p.y - 3, 40, 6);
      ctx.fillStyle = '#6fdcff';
      ctx.fillRect(p.x - 19, p.y - 2, (38 * m.hp) / m.maxHp, 4);
    }
    // how long a gate or a wall still holds
    for (const w of [...sim.walls, ...Object.values(sim.gates)]) {
      if (w.left <= 0 || w.left >= w.full) continue;
      const p = project(w.x, 2.6, w.z);
      if (p.ok && p.x > 0 && p.x < W) text(`${w.left.toFixed(1)} s`, p.x, p.y, 20 * ui, '#ffb27a');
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
      let y = clamp(p.y - 18, Math.min(130, HH * 0.3), HH - Math.min(260, HH * 0.4));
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
    if (!sim) for (const g of built) if (g.sp) g.sp.position.y = build ? 0 : -1.5;
    if (!sim) for (const m of minions.values()) m.update(dt);
    if (blobs.visible) spots();
    if (title || build) {
      king.root.scale.setScalar(1);
      king.root.position.set(0, 0.62, -28.75);
      king.root.rotation.y = 0;
      king.tilt.rotation.x = 0;
      king.stop();
      king.loop('Sit_Chair_Idle', 0.7);
      king.update(dt);
      aura.position.set(0, 4, -26.6);
      fx.showMark(null);
    } else {
      const b = sim.boss;
      hall.follow(b.x, b.z);
      // he comes down from the throne when the night begins
      const c = Math.min(1, sim.t / 1.3);
      const w = c * c * (3 - 2 * c);
      king.root.position.set(lerp(0, at(b, 'x'), w), lerp(0.62, at(b, 'y'), w), lerp(-28.75, at(b, 'z'), w));
      king.root.rotation.y = b.yaw;
      king.root.scale.setScalar(lerp(king.root.scale.x, b.size || 1, 1 - Math.exp(-7 * dt)));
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
      for (const g of built) {
        if (g.k === 'spikes') {
          g.up = Math.max(0, (g.up || 0) - dt * 1.3);
          g.sp.position.y = -1.5 + Math.min(1, g.up * 3) * 1.5;
          g.plate.position.y = g.live.fire >= 0 ? -0.04 : 0;
        } else if (g.k === 'wall') {
          const w = g.live.left / g.live.full;
          g.position.y = lerp(g.position.y, w > 0 ? -(1 - w) * 0.5 : -2.6, 1 - Math.exp(-8 * dt));
        } else if (g.k === 'gate') {
          // the outer gates give way first; a gate goes up when it is open
          const w = clamp((g.live.left - g.nth * 5) / 5, 0, 1);
          g.position.y = lerp(g.position.y, w > 0 ? (1 - w) * 0.6 + 0.02 : 3.1, 1 - Math.exp(-6 * dt));
        }
      }
      for (const m of sim.minions) {
        let a = minions.get(m.id);
        if (!a) {
          a = makeMinion(lib, m.kind);
          scene.add(a.root);
          minions.set(m.id, a);
        }
        a.root.position.set(at(m, 'x'), m.alive ? -2 * (1 - Math.min(1, m.t)) : m.t > 5 ? (5 - m.t) * 0.4 : 0, at(m, 'z'));
        a.root.visible = m.alive || m.t < 9;
        a.root.rotation.y = m.yaw;
        const v = Math.hypot(m.moveX, m.moveZ);
        a.loop(v > 0.4 ? 'Running_A' : a.look.idle, v > 0.4 ? v / 4 : 1);
        a.update(dt);
      }
      const seen = new Set(sim.shots);
      for (const s of sim.shots) {
        let m = shots.get(s);
        if (!m) {
          m = new THREE.Mesh(s.kind === 'arrow' ? arrowGeo : boltGeo, s.kind === 'arrow' ? arrowMat : s.kind === 'cold' ? coldMat : boltMat);
          m.rotation.y = Math.atan2(s.vx, s.vz);
          scene.add(m);
          shots.set(s, m);
        }
        m.position.set(s.x, s.y ?? 1.5, s.z);
        if (s.kind !== 'arrow') fx.glow.add(s.x, s.y ?? 1.5, s.z, 0, 0.3, 0, { color: s.kind === 'cold' ? '#4fc9ff' : '#e36bff', size: 0.45, life: 0.3, a: 0.6 });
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
      fx.glow.add(t.x, t.y, t.z, (Math.random() - 0.5) * 0.8, 0.8 + Math.random(), (Math.random() - 0.5) * 0.8, { color: '#ff9a3c', size: 0.09, life: 2.6, wander: 3 });
    }
    // dust in the moonbeams, sparks of light over the mushrooms
    if (Math.random() < dt * 16) {
      const [x, z, r] = POOLS[(Math.random() * POOLS.length) | 0];
      const y = 0.5 + Math.random() * 7;
      fx.glow.add(x + 0.34 * y + (Math.random() - 0.5) * r * 1.4, y, z + 0.3 * y + (Math.random() - 0.5) * r * 1.4, 0, -0.08, 0, { color: '#7f9fd8', size: 0.05, life: 5, wander: 0.25, a: 0.5 });
      const m = hall.green.spots[(Math.random() * hall.green.spots.length) | 0];
      fx.glow.add(m[0], 0.4, m[1], 0, 0.25, 0, { color: '#4ff5dc', size: 0.07, life: 4.5, wander: 0.6 });
    }
    fx.tick(dt);
    moveCamera(real);
    glass(real);
    words(real);
    U.uT.value = time;
    const sharp = title || build ? 10 : Math.hypot(camera.position.x - king.root.position.x, camera.position.y - king.root.position.y - 1.5, camera.position.z - king.root.position.z);
    post.render({ focus: sharp, calm: !!build, hide: [fx.glow.mesh, fx.dust.mesh, ...hall.green.beams, ...hall.green.plants, ...hall.green.crystals] });
    watchSpeed(real);
  }
  const view = { between: 1, start, startBuild, floorAt, ghost, show, camera, zoom: (d) => (cam.dist = clamp(cam.dist + d, 9, 19)), showTitle, handle, frame, look, cam, renderer, scene, king, bodies, onStep: null, setShake: (v) => (shakeOn = v), setPicture, get level() { return level; }, setLocked: (h) => (locked = h), get sim() { return sim; } };
  return view;
}
