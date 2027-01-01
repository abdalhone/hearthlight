// Draws the land and everyone in it. Reads the rules, changes nothing in them.
import * as THREE from 'three';
import { loadLibrary, LOOK, makeBody } from './actor.js';
import { POWERS } from './data.js';
import { createFx } from './fx.js';
import { PICTURE, createPost } from './post.js';
import { U } from './surface.js';
import { buildWorld } from './world.js';

const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const TEAM = { men: '#ffd9a0', bones: '#dff0e0' };

export async function createView({ canvas, overlay, assets, phone = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#888', 34, 92);
  scene.background = new THREE.Color('#888');
  const camera = new THREE.PerspectiveCamera(58, 1, 0.3, 140);
  const hemi = new THREE.HemisphereLight('#fff', '#444', 1.5);
  const sun = new THREE.DirectionalLight('#fff', 2.6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 4, far: 80 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target);
  const lib = await loadLibrary(assets);
  const fx = createFx(scene);
  const ctx = overlay.getContext('2d');
  const post = createPost(renderer, scene, camera);
  const bodies = new Map();
  const shots = new Map();
  const floats = [];
  const cam = { yaw: Math.PI, pitch: 0.56, dist: 10.5, shake: 0, x: 0, y: 6, z: 0 };
  let sim = null;
  let world = null;
  let time = 0;
  let locked = null;
  let shakeOn = 1;
  let W = 1;
  let H = 1;
  let ui = 1;

  // ---- how fine the picture is ----
  const LEVELS = ['best', 'good', 'phone'];
  const first = phone ? 'phone' : 'best';
  let level = first;
  let auto = true;
  let sharp = 1;
  let slow = 0;
  let frames = -40;
  // dark spots instead of shadows
  const blobs = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){gl_FragColor=vec4(0.,0.,0.,.5*smoothstep(1.,.15,length(u)));}' }),
    80,
  );
  blobs.frustumCulled = false;
  scene.add(blobs);
  function setLevel(l) {
    level = l;
    const q = PICTURE[l];
    post.set(l);
    sun.castShadow = q.shadow > 0;
    if (q.shadow && sun.shadow.mapSize.x !== q.shadow) {
      sun.shadow.mapSize.set(q.shadow, q.shadow);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    blobs.visible = !q.shadow;
    if (world) world.grass.count = Math.round(world.full * q.grass);
    sharp = 1;
    slow = 0;
    frames = -30;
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
    if (frames < 100 && slow < 2) return;
    const each = slow / frames;
    slow = frames = 0;
    if (level === 'phone') {
      if (each > 1 / 50) {
        sharp *= each > 1 / 30 ? 0.68 : 0.82;
        frames = -20;
        size();
      }
    } else if (each > 1 / 20) setLevel('phone');
    else if (each > 1 / 45) setLevel(LEVELS[LEVELS.indexOf(level) + 1]);
  }
  function size() {
    W = innerWidth;
    H = innerHeight;
    const fine = Math.min(devicePixelRatio || 1, PICTURE[level].ratio) * sharp;
    const pr = Math.min(devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(fine);
    renderer.setSize(W, H, false);
    post.size(renderer.domElement.width, renderer.domElement.height);
    camera.aspect = W / H;
    // upright the picture is narrow: a wider lens
    camera.fov = clamp((2 * Math.atan(0.42 / camera.aspect) * 180) / Math.PI, 58, 82);
    camera.updateProjectionMatrix();
    overlay.width = W * pr;
    overlay.height = H * pr;
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    ui = clamp(Math.min(H, W * 1.6) / 900, 0.74, 1.35);
    fx.glow.mat.uniforms.k.value = fx.dust.mat.uniforms.k.value = H * fine * 0.9;
  }
  addEventListener('resize', size);

  // ---- a land ----
  function start(s) {
    sim = s;
    for (const b of bodies.values()) b.dispose();
    bodies.clear();
    for (const m of shots.values()) m.removeFromParent();
    shots.clear();
    for (const h of holes.values()) h.removeFromParent();
    holes.clear();
    floats.length = 0;
    fx.clear();
    world?.dispose();
    world = buildWorld(scene, s.land.n, s.land.look);
    const l = world.l;
    scene.fog.color.set(l.fog);
    scene.background.set(l.fog);
    hemi.color.set(l.sky);
    hemi.groundColor.set(l.low);
    hemi.intensity = l.hemi;
    sun.color.set(l.sun);
    sun.intensity = l.sunK;
    post.last.uniforms.tint.value.set(l.tint);
    portal.visible = false;
    cam.yaw = Math.PI;
    cam.pitch = 0.56;
    cam.set = false;
    setLevel(level);
  }

  // ---- things made once ----
  // the jaws: two rows of teeth that snap shut in front of you
  const jaws = new THREE.Group();
  const toothMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f3eaff').multiplyScalar(1.5), transparent: true });
  const gumMat = new THREE.MeshBasicMaterial({ color: '#4a1f7a', transparent: true });
  const rows = [1, -1].map((s) => {
    const r = new THREE.Group();
    const gum = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.09, 6, 14, Math.PI).rotateX(Math.PI / 2), gumMat);
    r.add(gum);
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI;
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.11, i % 2 ? 0.36 : 0.52, 5).rotateX(s > 0 ? Math.PI : 0).translate(0, -s * 0.22, 0), toothMat);
      t.position.set(Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8);
      r.add(t);
    }
    jaws.add(r);
    return r;
  });
  jaws.visible = false;
  scene.add(jaws);
  let bite = null; // { t, big }
  // your powers go round you as small lights
  const orbs = Array.from({ length: 5 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial());
    m.visible = false;
    scene.add(m);
    return m;
  });
  const shotGeo = { arrow: new THREE.CylinderGeometry(0.035, 0.035, 1, 5).rotateX(Math.PI / 2), ball: new THREE.SphereGeometry(0.17, 9, 7) };
  const shotMat = Object.fromEntries(Object.entries({ arrow: ['#f1d9a0', 1], fire: ['#ff7a2c', 4], ice: ['#7fdcff', 3.5], spark: ['#ffe95c', 3.5] }).map(([k, [c, m]]) => [k, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(m) })]));
  const shellMat = new THREE.MeshLambertMaterial({ color: '#b9bec8', transparent: true, opacity: 0.45, flatShading: true, depthWrite: false });
  const iceMat = new THREE.MeshLambertMaterial({ color: '#9fe6ff', emissive: '#2a7fb0', transparent: true, opacity: 0.55, flatShading: true, depthWrite: false });
  const shellGeo = new THREE.IcosahedronGeometry(1, 1);
  const holes = new Map();
  const portal = new THREE.Group();
  const swirl = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: U.uT },
    vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 u;uniform float uT;void main(){float r=length(u);if(r>1.)discard;float a=atan(u.y,u.x);float s=.5+.5*sin(a*3.+r*9.-uT*4.);vec3 c=mix(vec3(.25,.05,.7),vec3(1.2,.5,2.4),s*(1.-r)+.15);gl_FragColor=vec4(c,smoothstep(1.,.8,r)*.95);}',
  });
  portal.add(new THREE.Mesh(new THREE.CircleGeometry(1.9, 32), swirl), new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.17, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color('#b06cff').multiplyScalar(2) })));
  portal.visible = false;
  scene.add(portal);

  const float = (x, y, z, text, color, big = 1, life = 0.9) => floats.length < 40 && floats.push({ x, y, z, text, color, big, t: 0, life, dx: (Math.random() - 0.5) * 0.8 });
  const shake = (v) => (cam.shake = Math.min(1.1, cam.shake + v * shakeOn));
  const top = (u) => u.y + (bodies.get(u.id)?.height || 1.8) * u.size;
  const nearYou = (o, d) => Math.hypot(o.x - sim.you.x, o.z - sim.you.z) < d;

  // ---- what happened ----
  const CAST = { charge: 'Running_B', whirl: '2H_Melee_Attack_Spin', slam: '2H_Melee_Attack_Chop', arrows: '2H_Ranged_Shoot', step: '1H_Melee_Attack_Stab', fire: 'Spellcast_Shoot', bolt: 'Spellcast_Shoot', drain: 'Spellcast_Long' };
  function handle(e) {
    const { u } = e;
    const b = u && bodies.get(u.id);
    const mine = u === sim.you;
    switch (e.type) {
      case 'bite':
        bite = { t: 0, big: 0.75 };
        b?.play('1H_Melee_Attack_Stab', { from: 0.24, speed: 1.6, to: 0.75 });
        break;
      case 'eaten': {
        bite = { t: 0.1, big: 1.25 * Math.max(1, u.size) };
        const c = POWERS[e.id].color;
        for (let i = 0; i < 26; i++) fx.glow.add(u.x + Math.random() - 0.5, 0.4 + Math.random() * 1.4, u.z + Math.random() - 0.5, (sim.you.x - u.x) * 2.2, 0.6, (sim.you.z - u.z) * 2.2, { color: i % 3 ? c : '#ffffff', size: 0.24, life: 0.55 });
        fx.ring(sim.you.x, sim.you.z, 2.4, c, 0.5);
        float(sim.you.x, top(sim.you) + 0.7, sim.you.z, e.fresh ? `${POWERS[e.id].name}!` : e.up ? `${POWERS[e.id].name}, rank ${e.up}!` : `+ ${POWERS[e.id].name}`, c, e.fresh || e.up ? 1.9 : 1, e.fresh || e.up ? 2 : 1);
        shake(u.ruler ? 0.8 : 0.16);
        break;
      }
      case 'swing': {
        const l = b?.look;
        if (l?.swing) b.play(l.swing, { from: Math.max(0, l.hit - e.time) });
        break;
      }
      case 'hit': {
        if (b) {
          b.flash = e.soft ? 0.4 : 1;
          b.flashColor.set(mine ? '#ff4a3a' : '#ffffff');
        }
        if ((mine || e.from.team === 'you') && (!e.soft || Math.random() < 0.5)) float(u.x, top(u) + 0.2, u.z, String(Math.max(1, Math.round(e.dmg))), mine ? '#ff8a72' : '#ffffff', mine ? 1 : 1.05, 0.65);
        if (!e.soft) fx.burst(u.x, 1 * u.size, u.z, 7, { color: u.team === 'bones' ? '#fff3cf' : '#ff5a48', speed: 4, up: 4, size: 0.12, life: 0.45, g: 13 });
        if (mine && !e.soft) shake(0.14);
        break;
      }
      case 'died':
        b?.play(u.team === 'bones' ? 'Death_C_Skeletons' : 'Death_A', { speed: 1.2, hold: true, to: u.team === 'bones' ? 1.9 : 0.77 });
        if (u.timed) fx.burst(u.x, 0.8, u.z, 14, { color: '#b79bff', speed: 2, up: 3, size: 0.2, life: 0.7 });
        break;
      case 'fell':
        bodies.get(0)?.play('Death_A', { hold: true, to: 0.77 });
        shake(0.6);
        break;
      case 'dodged': if (mine) float(u.x, top(u) + 0.3, u.z, 'Dodged!', '#a9ffd0', 1.1, 0.7); break;
      case 'stone': float(u.x, top(u) + 0.3, u.z, 'Stone', '#d5dae2', 0.9, 0.5); break;
      case 'roll': b?.play('Dodge_Forward', { speed: 1.3 }); fx.burst(u.x, 0.2, u.z, 6, { dust: true, color: world.l.dirt, speed: 2, up: 0.8, size: 0.5, life: 0.5, grow: 0.8, a: 0.4 }); break;
      case 'land': fx.burst(u.x, 0.2, u.z, 5, { dust: true, color: world.l.dirt, speed: 2, up: 0.8, size: 0.5, life: 0.5, grow: 0.8, a: 0.4 }); b?.play('Lie_StandUp', { from: 0.9, speed: 2.6 }); break;
      case 'wind': b?.play('Spellcast_Raise', { speed: 0.5 / e.wind, to: 0.5, hold: true }); break;
      case 'cast': {
        const c = POWERS[e.id].color;
        if (b) {
          b.stop();
          b.play(CAST[e.id] || 'Spellcast_Raise', { from: e.id === 'slam' ? 0.5 : e.id === 'whirl' ? 0.3 : 0.15, speed: e.id === 'whirl' ? 1.5 : 1.3, to: e.id === 'charge' ? 0.4 : null });
        }
        fx.burst(u.x, 1, u.z, mine ? 16 : 8, { color: c, speed: 2.4, up: 3, size: 0.2, life: 0.5 });
        if (mine) float(u.x, top(u) + 0.5, u.z, `${POWERS[e.id].name}!`, c, 1.1, 0.8);
        if (e.id === 'time') fx.ring(u.x, u.z, 22, c, 0.9);
        break;
      }
      case 'burst': {
        const c = POWERS[e.id]?.color || '#ffffff';
        fx.ring(e.x, e.z, e.r * 1.15, c, 0.45);
        if (e.id === 'slam' || e.id === 'meteor' || e.id === 'fire') fx.crack(e.x, e.z, e.r);
        fx.burst(e.x, 0.5, e.z, 26, { color: c, speed: e.r * 2, up: 6, size: 0.24, life: 0.7, g: 11 });
        fx.burst(e.x, 0.3, e.z, 10, { dust: true, color: world.l.dirt, speed: e.r * 1.4, up: 2, size: 0.9, life: 0.8, grow: 1.4, drag: 2, a: 0.5 });
        if (nearYou(e, 16)) shake(0.3);
        break;
      }
      case 'whirl': fx.slash(u.x, u.z, u.yaw + time * 9, e.r, 2.4, 1); break;
      case 'blink': for (const p of [e, u]) fx.burst(p.x, 1, p.z, 16, { color: '#9a6cff', speed: 2, up: 3, size: 0.22, life: 0.5 }); break;
      case 'zap':
        for (let i = 0; i <= 14; i++) {
          const k = i / 14;
          const j = Math.sin(k * Math.PI) * 0.7;
          fx.glow.add(lerp(e.from.x, e.to.x, k) + (Math.random() - 0.5) * j, 1.2 + (Math.random() - 0.5) * j, lerp(e.from.z, e.to.z, k) + (Math.random() - 0.5) * j, 0, 0, 0, { color: i % 2 ? '#ffffff' : '#ffe95c', size: 0.34, life: 0.25 });
        }
        break;
      case 'drain': for (let i = 0; i < 7; i++) fx.glow.add(e.o.x, 1 + Math.random() * 0.6, e.o.z, (u.x - e.o.x) * 2.4, 0.4, (u.z - e.o.z) * 2.4, { color: '#ff5c8a', size: 0.26, life: 0.4 }); break;
      case 'helper': fx.burst(u.x, 0.3, u.z, 16, { color: '#b79bff', speed: 1.6, up: 3.4, size: 0.2, life: 0.8 }); break;
      case 'level':
        fx.ring(sim.you.x, sim.you.z, 5, '#ffe07a', 0.8);
        fx.burst(sim.you.x, 0.5, sim.you.z, 50, { color: '#ffe07a', speed: 3, up: 8, size: 0.24, life: 1.2, g: 5 });
        float(sim.you.x, top(sim.you) + 1.1, sim.you.z, `Level ${e.lvl}!`, '#ffe07a', 2.1, 1.8);
        break;
      case 'open': fx.ring(sim.portal.x, sim.portal.z, 9, '#b06cff', 1); shake(0.5); break;
      default:
    }
  }

  // ---- bodies ----
  const at = (o, a) => (o[a + '0'] == null || Math.abs(o[a] - o[a + '0']) > 1.5 ? o[a] : lerp(o[a + '0'], o[a], view.between));
  function draw(u, dt) {
    let b = bodies.get(u.id);
    if (!b) {
      if (!u.alive && u.state !== 'eaten' && u.state !== 'dead') return;
      b = makeBody(lib, u.you ? 'you' : u.twin ? 'twin' : u.kind);
      if (u.timed && !u.twin) b.tint.set('#c9b2ff');
      b.grow = u.timed ? 0.1 : 1;
      scene.add(b.root);
      bodies.set(u.id, b);
    }
    b.seen = true;
    const run = Math.hypot(u.moveX, u.moveZ);
    b.root.position.set(at(u, 'x'), at(u, 'y'), at(u, 'z'));
    b.root.rotation.y = u.yaw;
    b.grow = Math.min(1, b.grow + dt * 3);
    b.size = lerp(b.size ?? u.size, u.size, 1 - Math.exp(-5 * dt));
    let s = b.size * b.grow;
    b.tilt.rotation.x = u.state === 'fly' ? -1.2 : u.you && u.roll > 0 ? (1 - u.roll / 0.32) * Math.PI * 2 : 0;
    if (u.state === 'eaten') {
      // into the mouth
      const k = Math.min(1, u.t / 0.42);
      const y = sim.you;
      b.root.position.lerp(_v.set(y.x + Math.sin(y.yaw) * 0.5, 1, y.z + Math.cos(y.yaw) * 0.5), k * k);
      s *= 1 - 0.95 * k;
      b.root.rotation.y += k * 7;
    }
    b.root.scale.setScalar(Math.max(0.01, s));
    if (u.state === 'dead' && !u.you && u.t > 13) b.root.position.y -= (u.t - 13) * 0.3;
    if (u.twin) b.loop(run > 0.4 ? 'Running_A' : 'Idle_Combat', 1.2);
    else if (run > 0.4) b.loop(run < 2 ? 'Walking_A' : 'Running_A', run < 2 ? 1.1 : clamp(run / 4.4 / Math.sqrt(u.size), 0.7, 1.7));
    else b.loop(u.state === 'idle' ? 'Idle' : b.look.idle, 1);
    if (u.stun > 0 && u.ice > 0) b.pose('Hit_A', 0.2);
    else if (b.over?.set) b.stop();
    // (who is far away or behind the camera costs nothing)
    const dx = u.x - camera.position.x;
    const dz = u.z - camera.position.z;
    b.root.visible = dx * dx + dz * dz < 3600 && dx * Math.sin(cam.yaw) + dz * Math.cos(cam.yaw) > -3;
    if (!b.root.visible) return;
    b.update(dt);
    // colours: weak ones glow red, rage burns, a power being prepared shines
    const weak = u.alive && !u.you && u.team !== 'you' && sim.weak(u);
    b.mat.color.copy(b.tint);
    if (b.flash < 0.1) {
      if (weak) b.mat.emissive.setRGB(0.65 * (0.5 + 0.5 * Math.sin(time * 10)), 0.02, 0.05);
      else if (u.rage > 0) b.mat.emissive.setRGB(0.5, 0.05, 0.02);
      else if (u.act) b.mat.emissive.set(POWERS[u.act.id].color).multiplyScalar(0.5 * (u.act.t / u.act.wind));
      else if (u.you) b.mat.emissive.set('#1a0a3a');
    }
    if (u.rage > 0 && Math.random() < dt * 20) fx.glow.add(u.x, 0.5 + Math.random() * 1.2, u.z, 0, 1.5, 0, { color: '#ff4a2a', size: 0.25, life: 0.5, wander: 2 });
    const shell = u.stone > 0 ? shellMat : u.ice > 0 && u.stun > 0 ? iceMat : null;
    if (shell && !b.shell) scene.add((b.shell = new THREE.Mesh(shellGeo, shell)));
    if (b.shell) {
      b.shell.visible = !!shell;
      if (shell) b.shell.material = shell;
      b.shell.position.set(b.root.position.x, 0.95 * u.size, b.root.position.z);
      b.shell.scale.set(0.85 * u.size, 1.15 * u.size, 0.85 * u.size);
    }
  }
  // where a power that is being prepared will land
  const shapeOf = (u) => {
    const s = Math.sqrt(u.size);
    const ahead = (d) => ({ x: u.x + Math.sin(u.yaw) * d, z: u.z + Math.cos(u.yaw) * d });
    switch (u.act.id) {
      case 'charge': return { x: u.x, z: u.z, yaw: u.yaw, r: 9.5, half: 0.17 * s };
      case 'whirl': return { x: u.x, z: u.z, r: 2.9 * s };
      case 'slam': return { ...ahead(2.6), r: 3.6 + 0.2 * u.rank };
      case 'frost': case 'light': return { x: u.x, z: u.z, r: 5 };
      case 'arrows': return { x: u.x, z: u.z, yaw: u.yaw, r: 12, half: 0.3 };
      case 'fire': return { x: u.x, z: u.z, yaw: u.yaw, r: 12, half: 0.09 };
      default: return null;
    }
  };

  // ---- camera: behind you, goes exactly with you ----
  const _v = new THREE.Vector3();
  function moveCamera(dt) {
    const u = sim.you;
    const sx = Math.sin(cam.yaw);
    const sz = Math.cos(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const fast = u.dash || u.roll > 0 || u.bite > 0 || cam.loose > 0;
    cam.loose = u.dash || u.roll > 0 ? 0.25 : Math.max(0, (cam.loose || 0) - dt);
    const k = !cam.set ? 1 : fast ? 1 - Math.exp(-14 * dt) : 1 - Math.exp(-40 * dt);
    cam.fx = lerp(cam.fx ?? 0, at(u, 'x'), k);
    cam.fz = lerp(cam.fz ?? 0, at(u, 'z'), k);
    cam.zoom = lerp(cam.zoom ?? cam.dist, cam.dist * (0.9 + u.size * 0.14), cam.set ? 1 - Math.exp(-6 * dt) : 1);
    cam.set = true;
    const side = 0.8 * clamp(camera.aspect, 0.3, 1);
    const tx = cam.fx + sx * 2.2 - sz * side;
    const tz = cam.fz + sz * 2.2 + sx * side;
    cam.x = tx - sx * cp * cam.zoom;
    cam.z = tz - sz * cp * cam.zoom;
    cam.y = 1.3 + Math.sin(cam.pitch) * cam.zoom;
    const far = Math.hypot(cam.x, cam.z);
    if (far > 52) cam.y += (far - 52) * 0.5; // (over the hills at the edge)
    cam.shake = Math.max(0, cam.shake - dt * 2.4);
    const s = cam.shake * cam.shake * 0.35;
    camera.position.set(cam.x + Math.sin(time * 71) * s, cam.y + Math.sin(time * 83) * s, cam.z + Math.sin(time * 97) * s);
    camera.lookAt(tx, 1.3, tz);
    camera.updateMatrixWorld();
    U.uYou.value.set(at(u, 'x'), 0.9 * u.size, at(u, 'z')).applyMatrix4(camera.matrixWorldInverse);
    U.uYou.value.z *= -1;
    sun.position.set(cam.fx + 16, 34, cam.fz + 12);
    sun.target.position.set(cam.fx, 0, cam.fz);
  }
  function look(dx, dy) {
    cam.yaw = wrap(cam.yaw - dx);
    cam.pitch = clamp(cam.pitch + dy, 0.14, 1.2);
  }

  // ---- words over heads ----
  const _p = new THREE.Vector3();
  function project(x, y, z) {
    _p.set(x, y, z).project(camera);
    return { x: (_p.x * 0.5 + 0.5) * W, y: (-_p.y * 0.5 + 0.5) * H, ok: _p.z < 1 && _p.z > -1, near: Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z) };
  }
  function text(s, x, y, px, color, a = 1, weight = 700) {
    ctx.globalAlpha = a;
    ctx.font = `${weight} ${px}px "Alegreya Sans", "Segoe UI", sans-serif`;
    ctx.lineWidth = px * 0.24;
    ctx.strokeStyle = 'rgba(8,6,18,.85)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    ctx.globalAlpha = 1;
  }
  const bar = (x, y, w, h, k, color) => {
    ctx.fillStyle = 'rgba(8,6,18,.78)';
    ctx.fillRect(x - w / 2 - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * clamp(k, 0, 1), h);
  };
  function words(dt) {
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // (nearest first; a name that would lie on another one is left out)
    const placed = [];
    const far = (u) => Math.hypot(u.x - sim.you.x, u.z - sim.you.z);
    const free = (p, px) => !placed.some((q) => Math.abs(q.x - p.x) < px * 5.5 && Math.abs(q.y - p.y) < px * 2.4) && placed.push({ x: p.x, y: p.y });
    for (const u of [...sim.units].sort((a, b) => far(a) - far(b))) {
      if (u.you || u.state === 'eaten' || u.state === 'gone') continue;
      const d = far(u);
      if (d > 17 || (!u.alive && (d > 8 || u.timed))) continue;
      const p = project(u.x, top(u) * (u.alive ? 1 : 0.35) + 0.4, u.z);
      if (!p.ok || p.x < -40 || p.x > W + 40) continue;
      const k = clamp(13 / p.near, 0.65, 1.15) * ui;
      const px = Math.max(12, 15 * k);
      const P = POWERS[u.power];
      if (!u.alive) {
        text('Devour it!', p.x, p.y, px * 1.1, P.color);
        continue;
      }
      if (u.team === 'you') {
        bar(p.x, p.y, 34 * k, 4 * k, u.hp / u.maxHp, '#b79bff');
        continue;
      }
      const weak = sim.weak(u);
      bar(p.x, p.y, 58 * k, 5 * k, u.hp / u.maxHp, weak ? '#ff3a5c' : TEAM[u.team]);
      if (!free(p, px)) continue;
      if (u.act) text(`${POWERS[u.act.id].name}!`, p.x, p.y - px * 1.1, px * 1.25, POWERS[u.act.id].color, 1, 800);
      else if (weak) text('Devour!', p.x, p.y - px * 1.1, px * (1.3 + 0.1 * Math.sin(time * 12)), '#ff6a86', 1, 800);
      else if (d < 13) {
        // what you would get from it; still unknown powers shine
        const known = sim.life.belly[u.power];
        if (!u.ruler) text(`${u.name || u.k.name} ${u.lvl}`, p.x, p.y - px * 1.95, px * 0.92, '#efe9dc', 0.9);
        text(P.name, p.x, p.y - px * 0.95, px * (known ? 0.85 : 1), P.color, known ? 0.7 : 1, known ? 600 : 800);
      }
    }
    // the way to the ruler, or to the gate
    const goal = sim.portal || (sim.ruler.alive || sim.ruler.state === 'dead' ? sim.ruler : null);
    if (goal && Math.hypot(goal.x - sim.you.x, goal.z - sim.you.z) > 13) {
      const a = wrap(Math.atan2(goal.x - sim.you.x, goal.z - sim.you.z) - cam.yaw);
      const ex = clamp(W / 2 - Math.sin(a) * W * 0.42, 60, W - 60);
      const ey = clamp(H * 0.45 - Math.cos(a) * H * 0.33, H * 0.2, H * 0.7);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(-a);
      ctx.beginPath();
      for (const [x, y] of [[0, -15], [11, 9], [0, 3], [-11, 9]]) ctx.lineTo(x * ui, y * ui);
      ctx.closePath();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(8,6,18,.85)';
      ctx.stroke();
      ctx.fillStyle = sim.portal ? '#c08cff' : '#ffd24a';
      ctx.fill();
      ctx.restore();
      text(sim.portal ? 'The gate' : 'The ruler', ex, ey + 23 * ui, 15 * ui, sim.portal ? '#d8b8ff' : '#ffe08a', 0.9);
    }
    if (locked?.alive) {
      const p = project(locked.x, locked.y + 0.95 * locked.size, locked.z);
      if (p.ok) {
        const r = clamp((520 * locked.size) / p.near, 28, 120) * ui * (1 + 0.04 * Math.sin(time * 7));
        for (const [c, wd] of [['rgba(8,6,18,.85)', 7], ['#ffc940', 3.5]]) {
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
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) {
        floats.splice(i, 1);
        continue;
      }
      const p = project(f.x + f.dx * k, f.y + (1 - (1 - k) ** 2) * 1.1, f.z);
      if (p.ok) text(f.text, p.x, p.y, Math.max(13, 19 * f.big * ui * clamp(12 / p.near, 0.75, 1.15) * (k < 0.12 ? 0.6 + k * 5 : 1.2 - 0.2 * k)), f.color, Math.min(1, (1 - k) * 2.5), 800);
    }
  }

  const _m = new THREE.Matrix4();
  function frame(dt, real) {
    if (!sim) return;
    time += dt;
    U.uT.value = time;
    for (const b of bodies.values()) b.seen = false;
    for (const u of sim.units) draw(u, dt);
    for (const [id, b] of bodies) if (!b.seen) {
      b.shell?.removeFromParent();
      b.dispose();
      bodies.delete(id);
    }
    const you = sim.you;
    // jaws
    if (bite) {
      bite.t += dt;
      const k = bite.t / 0.13;
      const open = k < 1 ? 0.95 * (1 - k * k) + 0.03 : 0.03;
      const a = k < 1 ? Math.min(1, k * 3) : Math.max(0, 1 - (bite.t - 0.13) / 0.16);
      jaws.visible = a > 0;
      toothMat.opacity = gumMat.opacity = a;
      const s = you.size * bite.big * (1 + 0.25 * k * (k < 1));
      jaws.scale.setScalar(s);
      jaws.position.set(you.x + Math.sin(you.yaw) * 0.75 * you.size, 1.05 * you.size, you.z + Math.cos(you.yaw) * 0.75 * you.size);
      jaws.rotation.y = you.yaw;
      rows[0].position.y = 0.35 + open * 0.8;
      rows[1].position.y = -0.35 - open * 0.8;
      rows[0].rotation.x = -open * 0.5;
      rows[1].rotation.x = open * 0.5;
      if (a <= 0) bite = null;
    }
    orbs.forEach((m, i) => {
      const id = sim.life.slots[i];
      m.visible = !!id && you.alive;
      if (!id) return;
      const a = time * 1.6 + (i / sim.life.slots.length) * 6.283;
      const ready = !(you.cds[id] > 0);
      m.material.color.set(POWERS[id].color).multiplyScalar(ready ? 2.6 : 0.35);
      m.scale.setScalar(ready ? 1 : 0.6);
      m.position.set(you.x + Math.sin(a) * 0.85 * you.size, 1.15 * you.size + Math.sin(a * 1.7) * 0.15 + you.y, you.z + Math.cos(a) * 0.85 * you.size);
    });
    // marks on the ground
    fx.beginMarks();
    for (const u of sim.units) if (u.act && u.team !== 'you') {
      const s = shapeOf(u);
      if (s) fx.showMark(s, u.act.t / u.act.wind, '#ff5a3c', 0.5 + 0.4 * (u.act.t / u.act.wind));
    }
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i];
      f.left -= dt;
      if (f.left <= 0) falling.splice(i, 1);
      else {
        fx.showMark(f, 1 - f.left / f.t, f.mine ? '#ffb04a' : '#ff5a3c', 0.7);
        const h = f.left * 22;
        fx.glow.add(f.x + h * 0.3, h, f.z, 0, 0, 0, { color: '#ff9a3c', size: 0.9, life: 0.35 });
      }
    }
    for (const c of sim.clouds) {
      if (c.kind === 'poison') {
        fx.showMark(c, 1, '#7be04a', 0.35);
        if (Math.random() < dt * 30) fx.dust.add(c.x + (Math.random() - 0.5) * c.r * 1.5, 0.3, c.z + (Math.random() - 0.5) * c.r * 1.5, 0, 0.5, 0, { color: '#7fd04a', size: 1.2, life: 1.1, grow: 0.8, a: 0.4 });
      } else {
        let h = holes.get(c);
        if (!h) {
          h = new THREE.Mesh(shellGeo, new THREE.MeshBasicMaterial({ color: '#05010c' }));
          scene.add(h);
          holes.set(c, h);
        }
        h.position.set(c.x, 1.3, c.z);
        h.scale.setScalar(0.9 + 0.15 * Math.sin(time * 20));
        fx.showMark(c, 0, '#c05cff', 0.5);
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * 6.283;
          fx.glow.add(c.x + Math.sin(a) * c.r, 0.4 + Math.random(), c.z + Math.cos(a) * c.r, -Math.sin(a) * c.r * 1.7 + Math.cos(a) * 4, 0.3, -Math.cos(a) * c.r * 1.7 - Math.sin(a) * 4, { color: '#c05cff', size: 0.22, life: 0.55 });
        }
      }
    }
    for (const [c, h] of holes) if (!sim.clouds.includes(c)) {
      h.removeFromParent();
      h.material.dispose();
      holes.delete(c);
    }
    for (const s of sim.shots) {
      let m = shots.get(s);
      if (!m) {
        m = new THREE.Mesh(s.kind === 'arrow' ? shotGeo.arrow : shotGeo.ball, shotMat[s.kind]);
        m.rotation.y = Math.atan2(s.vx, s.vz);
        if (s.boom) m.scale.setScalar(2);
        scene.add(m);
        shots.set(s, m);
      }
      m.position.set(s.x, s.y, s.z);
      if (s.kind !== 'arrow') fx.glow.add(s.x, s.y, s.z, 0, 0.4, 0, { color: { fire: '#ff8a3c', ice: '#8fe6ff', spark: '#ffe95c' }[s.kind], size: s.boom ? 0.8 : 0.35, life: 0.28, a: 0.6 });
    }
    for (const [s, m] of shots) if (!sim.shots.includes(s)) {
      m.removeFromParent();
      shots.delete(s);
    }
    portal.visible = !!sim.portal;
    if (sim.portal) {
      portal.position.set(sim.portal.x, 2, sim.portal.z);
      portal.rotation.y = cam.yaw;
      portal.scale.setScalar(Math.min(1, sim.portal.t / 1.2));
    }
    // camp fires, and what is in the air
    for (const c of sim.camps) if (nearYou(c, 34) && Math.random() < dt * 26) fx.glow.add(c.x + (Math.random() - 0.5) * 0.5, 0.35, c.z + (Math.random() - 0.5) * 0.5, 0, 1.7, 0, { color: c.team === 'bones' ? '#7dffb0' : '#ff8a3c', size: 0.5, life: 0.6, grow: -0.5, a: 0.8 });
    const l = world.l;
    if (Math.random() < dt * (l.fall ? 90 : 22)) {
      const x = you.x + (Math.random() - 0.5) * 34;
      const z = you.z + (Math.random() - 0.5) * 34;
      fx.glow.add(x, l.fall ? 9 : Math.random() * 3, z, l.fall ? 0.6 : 0, l.fall ? -2 : l.up ? 0.9 : 0.1, 0, { color: l.air, size: l.fall ? 0.1 : 0.08, life: 4, wander: 0.8, a: 0.55 });
    }
    fx.tick(dt);
    if (blobs.visible) {
      let n = 0;
      for (const [id, b] of bodies) if (n < 80 && id !== undefined) {
        const r = 1.5 * b.root.scale.x;
        _m.makeScale(r, 1, r).setPosition(b.root.position.x, 0.07, b.root.position.z);
        blobs.setMatrixAt(n++, _m);
      }
      blobs.count = n;
      blobs.instanceMatrix.needsUpdate = true;
    }
    post.last.uniforms.grey.value = lerp(post.last.uniforms.grey.value, sim.over === 'dead' ? 0.9 : 0, 1 - Math.exp(-3 * real));
    moveCamera(real);
    words(real);
    post.render();
    watchSpeed(real);
  }
  const falling = [];
  const view = {
    between: 1, start, frame, look, cam, renderer, scene, bodies, handle(e) {
      if (e.type === 'falling') falling.push({ x: e.x, z: e.z, r: e.r, t: e.t, left: e.t });
      else handle(e);
    },
    setPicture, setShake: (v) => (shakeOn = v), setLocked: (u) => (locked = u), zoom: (d) => (cam.dist = clamp(cam.dist + d, 7, 16)), get level() { return level; },
  };
  void LOOK;
  return view;
}
