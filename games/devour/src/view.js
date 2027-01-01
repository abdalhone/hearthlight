// Draws the place and everyone in it. Reads the rules, changes nothing in them.
import * as THREE from 'three';
import { GATES, POWERS, R } from './data.js';
import { createFx } from './fx.js';
import { LOOK } from './looks.js';
import { PICTURE, createPost } from './post.js';
import { Actor, LIGHT, loadLibrary } from './rig.js';
import { dist, ROLL, wrap } from './sim.js';
import { buildWorld, U } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const V3 = THREE.Vector3;
const ZONE = { fire: '#ff6a2a', ice: '#8fe6ff', bolt: '#ffe36a', root: '#7dffb0', moon: '#9fd0ff', rock: '#d9b080', hole: '#ff4a1f', dust: '#b0a898' };
const SHOT = { arrow: ['#e8dcb8', 1.2], fire: ['#ff6a22', 5], ice: ['#8fe6ff', 3.5], spark: ['#ffe36a', 5], soul: ['#8dff9a', 4], moon: ['#a9d4ff', 2.2], wave: ['#ff8a3a', 3.4] };

export async function createView({ canvas, overlay, assets, phone = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#333', 16, 70);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.15, 260);
  const hemi = new THREE.HemisphereLight('#fff', '#444', 1.2);
  const sun = new THREE.DirectionalLight('#fff', 2.6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 4, far: 70 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);
  // lamps that go where the light is: your own, and two for fire and great ones
  const lamps = Array.from({ length: 3 }, () => new THREE.PointLight('#ff9a5a', 0, 11, 1.6));
  scene.add(...lamps);
  const flare = { x: 0, y: 1, z: 0, c: new THREE.Color(), k: 0 };
  const lib = await loadLibrary(assets);
  const fx = createFx(scene);
  const ctx = overlay.getContext('2d');
  const post = createPost(renderer, scene, camera);
  const bodies = new Map();
  const shots = new Map();
  const floats = [];
  const cam = { yaw: Math.PI, pitch: 0.2, dist: 5.4, shake: 0, kick: 0, x: 0, y: 3, z: 20 };
  const say = { bars: 0, split: 0, red: 0, black: 1, grey: 0, blackTo: 0 };
  let sim = null;
  let world = null;
  let time = 0;
  let locked = null;
  let shakeOn = 1;
  let W = 1;
  let H = 1;
  let ui = 1;
  let gateT = 0;

  // ---- how fine the picture is ----
  const LEVELS = ['best', 'good', 'phone'];
  const first = phone ? 'phone' : 'best';
  let level = first;
  let auto = true;
  let sharp = 1;
  let slow = 0;
  let frames = -50;
  const blobs = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){gl_FragColor=vec4(0.,0.,0.,.7*smoothstep(1.,.1,length(u)));}' }),
    40,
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
    lamps.forEach((p, i) => (p.visible = i < q.lamps));
    sharp = 1;
    slow = 0;
    frames = -40;
    size();
  }
  function setPicture(p) {
    const was = auto;
    auto = !LEVELS.includes(p);
    if (!auto && p !== level) setLevel(p);
    else if (auto && !was) setLevel(first);
  }
  function watchSpeed(dt) {
    if ((!auto && level !== 'phone') || (level === 'phone' && sharp < 0.55) || document.hidden) return;
    if (++frames <= 0) return;
    slow += dt;
    if (frames < 90 && slow < 2) return;
    const each = slow / frames;
    slow = frames = 0;
    if (level === 'phone') {
      if (each > 1 / 50) {
        sharp *= each > 1 / 30 ? 0.68 : 0.82;
        frames = -20;
        size();
      }
    } else if (each > 1 / 22) setLevel('phone');
    else if (each > 1 / 46) setLevel(LEVELS[LEVELS.indexOf(level) + 1]);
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
    camera.fov = clamp((2 * Math.atan(0.44 / camera.aspect) * 180) / Math.PI, 52, 78);
    camera.updateProjectionMatrix();
    overlay.width = W * pr;
    overlay.height = H * pr;
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    ui = clamp(Math.min(H, W * 1.6) / 900, 0.72, 1.35);
    fx.glow.mat.uniforms.k.value = fx.dust.mat.uniforms.k.value = H * fine * 0.9;
  }
  addEventListener('resize', size);

  // ---- blade trails ----
  const TN = 16;
  const trails = Array.from({ length: 8 }, () => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(TN * 6);
    const a = new Float32Array(TN * 2);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('a', new THREE.BufferAttribute(a, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < TN - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(idx);
    const e = new Float32Array(TN * 2).map((_, i) => i % 2);
    geo.setAttribute('e', new THREE.BufferAttribute(e, 1));
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color() } }, vertexShader: 'attribute float a,e;varying float q,w;void main(){q=a;w=e;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float q,w;uniform vec3 c;void main(){float k=q*q*(.15+.85*w*w);gl_FragColor=vec4(mix(c,vec3(1.6),smoothstep(.75,1.,w)*q)*k,1.);}' }));
    m.frustumCulled = false;
    m.visible = false;
    scene.add(m);
    return { m, geo, pos, a, pts: [], owner: null };
  });
  function trail(b, on, color) {
    let t = trails.find((q) => q.owner === b);
    if (on && !t) {
      t = trails.find((q) => !q.owner);
      if (!t) return;
      t.owner = b;
      t.pts.length = 0;
    }
    if (!t) return;
    if (on) {
      t.m.material.uniforms.c.value.set(color);
      const w = b.edgeAt();
      t.pts.unshift({ a: w[0], b: w[1], t: time });
      if (t.pts.length > TN) t.pts.pop();
    }
  }
  function trailsTick() {
    for (const t of trails) {
      if (!t.owner) continue;
      while (t.pts.length && time - t.pts.at(-1).t > 0.16) t.pts.pop();
      if (t.pts.length < 2) {
        t.m.visible = false;
        if (!t.pts.length) t.owner = null;
        continue;
      }
      t.m.visible = true;
      for (let i = 0; i < TN; i++) {
        const p = t.pts[Math.min(i, t.pts.length - 1)];
        p.a.toArray(t.pos, i * 6);
        p.b.toArray(t.pos, i * 6 + 3);
        t.a[i * 2] = t.a[i * 2 + 1] = i < t.pts.length ? Math.max(0, 1 - (time - p.t) / 0.16) : 0;
      }
      t.geo.attributes.position.needsUpdate = t.geo.attributes.a.needsUpdate = true;
    }
  }

  // ---- the jaw: what comes out of you when you devour ----
  const jaws = new THREE.Group();
  const toothMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe9cf').multiplyScalar(1.3), transparent: true });
  const gumMat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { a: { value: 1 } }, vertexShader: 'varying vec3 n;varying vec3 v;void main(){n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec3 n,v;uniform float a;void main(){float f=pow(1.-abs(dot(n,v)),2.);gl_FragColor=vec4(vec3(.01,.004,.01)+vec3(1.1,.1,.03)*f*f,a*(.35+.5*f));}' });
  const rows = [1, -1].map((s) => {
    const r = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1.5).translate(0, 0, 0.35), gumMat);
    if (s < 0) skull.rotation.z = Math.PI;
    r.add(skull);
    for (let i = 0; i < 13; i++) {
      const a = (i / 12) * Math.PI;
      const h = i % 2 ? 0.42 : 0.68;
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.1, h, 5).rotateX(s > 0 ? Math.PI : 0).translate(0, -s * h * 0.45, 0), toothMat);
      t.position.set(Math.cos(a) * 0.93, 0, 0.35 + Math.sin(a) * 1.4);
      r.add(t);
    }
    jaws.add(r);
    return r;
  });
  jaws.visible = false;
  scene.add(jaws);

  // ---- shots, rings, zones ----
  const shotMat = Object.fromEntries(Object.entries(SHOT).map(([k, [c, m]]) => [k, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(m), side: THREE.DoubleSide })]));
  shotMat.wave.transparent = true;
  const crescent = new THREE.RingGeometry(0.62, 1, 20, 1, 0.5, Math.PI - 1).rotateX(-Math.PI / 2).scale(1.2, 1, -1).translate(0, 0, -0.7).rotateY(0);
  const shotGeo = { arrow: new THREE.CylinderGeometry(0.014, 0.014, 0.9, 5).rotateX(Math.PI / 2), ball: new THREE.SphereGeometry(0.16, 10, 8), ice: new THREE.ConeGeometry(0.09, 0.85, 5).rotateX(Math.PI / 2), wave: crescent };
  const ringMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color() }, uT: U.uT, k: { value: 1 } },
    vertexShader: 'varying float y,x;void main(){y=uv.y;x=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying float y,x;uniform vec3 c;uniform float uT,k;void main(){float f=.6+.4*sin(x*90.+uT*13.)*sin(x*37.-uT*7.);float a=pow(1.-y,1.6)*f*k;gl_FragColor=vec4(c*a*2.4,1.);}',
  });
  const ringGeo = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true).translate(0, 0.5, 0);
  const ringPool = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(ringGeo, ringMat());
    m.visible = false;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  });
  const wolves = [];
  const holeMat = new THREE.MeshBasicMaterial({ color: '#020003' });
  const holeMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), holeMat);
  holeMesh.visible = false;
  scene.add(holeMesh);
  const iceMat = new THREE.MeshStandardMaterial({ color: '#9fe6ff', emissive: '#1f6f9f', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.5, flatShading: true, depthWrite: false });
  const iceGeo = mergeIce();
  function mergeIce() {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.35 * Math.sin(p.getX(i) * 9 + p.getY(i) * 13 + p.getZ(i) * 7);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    return g;
  }
  // thorns, spears of ice and stone that shoot out of the ground
  const spikes = Array.from({ length: 24 }, () => {
    const m = new THREE.Mesh(spikeGeo(), new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.5, flatShading: true }));
    m.visible = false;
    m.castShadow = true;
    m.age = 9;
    scene.add(m);
    return m;
  });
  function spikeGeo() {
    const pos = [];
    for (let i = 0; i < 7; i++) {
      const c = new THREE.ConeGeometry(0.16 + 0.08 * (i % 3), 1.5 + (i % 4) * 0.35, 5).toNonIndexed().translate(0, 0.6, 0).rotateZ(-0.55 * (i ? 1 : 0)).rotateY(i * 1.05).translate(Math.sin(i * 1.05) * 0.35 * (i ? 1 : 0), 0, Math.cos(i * 1.05) * 0.35 * (i ? 1 : 0));
      pos.push(...c.attributes.position.array);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    return g;
  }
  let spikeI = 0;
  function spike(x, z, r, color, glow) {
    const m = spikes[spikeI++ % spikes.length];
    m.position.set(x, 0, z);
    m.scale.set(r, 0.01, r);
    m.size = r;
    m.age = 0;
    m.rotation.y = Math.random() * 6;
    m.material.color.set(color);
    m.material.emissive.set(glow);
    m.visible = true;
  }
  const beam = Array.from({ length: 5 }, () => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 16, 6, 8, true).translate(0, 8, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2b0').multiplyScalar(6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.visible = false;
    m.age = 9;
    scene.add(m);
    return m;
  });
  let beamI = 0;

  const float = (x, y, z, text, color, big = 1, life = 0.8) => floats.length < 30 && floats.push({ x, y, z, text, color, big, t: 0, life, dx: (Math.random() - 0.5) * 0.7 });
  const shake = (v) => (cam.shake = Math.min(1.3, cam.shake + v * shakeOn));
  const light = (x, y, z, c, k) => {
    Object.assign(flare, { x, y, z, k });
    flare.c.set(c);
  };
  const close = (o, d) => Math.hypot(o.x - sim.you.x, o.z - sim.you.z) < d;

  // ---- bodies ----
  function makeBody(u) {
    const kind = u.you ? 'you' : u.kind;
    const b = new Actor(lib, kind, LOOK[kind], u.h);
    b.kind = kind;
    b.u.uSee.value = u.you ? 0 : 1;
    b.beast = !!u.k?.beast;
    if (!b.beast) {
      // where the edge of the blade is
      const rest = lib.bodies[LOOK[kind].body].rest.WristR.m.clone().invert().multiply(lib.socket.R);
      const len = { you: 1.42, hollow: 0.95, knight: 1.05, brute: 1.15, berserker: 1.65, shade: 0.5, oswin: 1.85, hunger: 1.85, ysra: 1.3 }[kind];
      b.blade = len || 0;
      b.edgeAt = () => {
        const m = b.bones.WristR.matrixWorld;
        return [new V3(0, len * 0.35, 0).applyMatrix4(rest).applyMatrix4(m), new V3(0, len, 0).applyMatrix4(rest).applyMatrix4(m)];
      };
    }
    if (u.team === 'you' && !u.you) b.ghost = new THREE.Color('#3a1a08');
    scene.add(b.root);
    return b;
  }
  const ease = (k) => 1 - (1 - k) ** 2;
  // the moment in an animation that belongs to a moment of a blow
  function when([top, hit, end], t, wind, act, rec) {
    if (t < wind * 0.7) return top * ease(t / (wind * 0.7));
    if (t < wind) return top + (hit - top) * ((t - wind * 0.7) / (wind * 0.3)) ** 1.8;
    return hit + (end - hit) * Math.min(1, (t - wind) / (act + rec)) ** 0.8;
  }
  const at = (o, a) => (o[a + '0'] == null || Math.abs(o[a] - o[a + '0']) > 1.2 ? o[a] : lerp(o[a + '0'], o[a], view.between));
  const HURT = ['HitRecieve', 'HitRecieve_2'];
  function walk(b, u) {
    const v = Math.hypot(u.mx, u.mz);
    const scale = Math.sqrt(u.h / 1.8);
    if (v < 0.3) return b.loop(b.look.idle, u.k?.great ? 0.7 : 1);
    if (b.beast) return b.loop(v > 3.2 * scale ? 'Gallop' : 'Walk', clamp(v / (v > 3.2 * scale ? 6.5 : 1.9) / scale, 0.5, 1.6));
    const off = wrap(Math.atan2(u.mx, u.mz) - u.yaw);
    const k = clamp(v / 4.6 / scale, 0.45, 1.5);
    if (Math.abs(off) > 2.3) b.loop('Run_Back', k);
    else if (off > 0.8) b.loop('Run_Left', k);
    else if (off < -0.8) b.loop('Run_Right', k);
    else if (v < 2.3 * scale) b.loop('Walk', clamp(v / 1.5 / scale, 0.6, 1.5));
    else b.loop('Run', k);
  }
  function poseYou(b, u) {
    b.tilt.rotation.x = 0;
    if (!u.alive) return b.pose('Death', Math.min(1.03, u.t * 0.95));
    switch (u.state) {
      case 'roll': return u.back ? b.pose('Dodge_Backward', (u.t / ROLL.t) * 0.39) : b.pose('Roll', 0.08 + (u.t / ROLL.t) * 1.15, 40);
      case 'blow': {
        const a = u.atk;
        return b.pose(a.clip, when(a.key, a.t, a.wind, a.act, a.rec), 26);
      }
      case 'hurt': return b.pose(HURT[u.long > 0.5 ? 1 : 0], 0.06 + (u.t / u.long) * 0.45, 30);
      case 'drink': return b.pose('Cheer', u.t < 0.3 ? u.t * 1.6 : u.t < 0.8 ? 0.48 : 0.48 + (u.t - 0.8) * 1.5);
      case 'eat': return u.t < 0.62 ? b.pose('Spellcast_Shoot', u.t < 0.45 ? 0.18 : 0.18 + (u.t - 0.45) * 1) : b.pose('Taunt_Longer', 0.95 + (u.t - 0.62) * 0.9);
      case 'cast':
        if (u.leap) return b.pose('Jump_Idle', 0.4);
        if (u.dash) return b.pose('1H_Melee_Attack_Stab', 0.45, 30);
        return ['quake', 'roots', 'charge', 'step'].includes(u.cast.id) ? b.pose('2H_Melee_Attack_Chop', 0.6 + u.t * 1.1, 30) : ['frost', 'bolt', 'rage', 'still', 'hole', 'grasp', 'blade'].includes(u.cast.id) ? b.pose('Spellcast_Raise', 0.35 + u.t * 1.4, 30) : b.pose('Spellcast_Shoot', 0.15 + u.t * 1.1, 30);
      default:
        b.free();
        walk(b, u);
    }
  }
  function poseFoe(b, u) {
    b.tilt.rotation.x = 0;
    b.root.visible = true;
    const beast = b.beast;
    const kneel = () => (beast ? b.pose(b.look.body === 'stag' ? 'Idle_Headlow' : 'Idle_2_HeadLow', b.look.body === 'stag' ? 1.2 : 1.7, 8) : b.pose('Taunt_Longer', 1, 9));
    switch (u.state) {
      case 'attack': {
        const a = u.atk;
        if (a.kind === 'blink') b.root.visible = !(a.t > a.wind * 0.32 && a.t < a.wind * 0.46);
        if (a.loops) return a.t < a.wind || a.t > a.wind + a.act ? b.pose(beast ? 'Idle' : 'Idle_Sword', (time * 0.5) % 1, 9) : b.pose('Gallop', (a.t * 1.5) % b.length('Gallop'), 30);
        if (a.spin && a.t > a.wind) return b.pose(a.clip, a.key[1] + ((a.t - a.wind) / (a.act + a.rec)) * (a.key[2] - a.key[1]), 26);
        return b.pose(a.clip, when(a.key, a.t, a.wind, a.act, a.rec), 24);
      }
      case 'flinch': return b.pose(beast ? 'Idle_HitReact_Left' : 'HitRecieve', 0.05 + u.t * 1.1, 30);
      case 'down': return u.t < 0.3 ? b.pose(beast ? 'Idle_HitReact_Left' : 'HitRecieve_2', 0.1 + u.t, 30) : kneel();
      case 'broken': case 'ash': case 'sleep': return kneel();
      case 'roar': return beast ? b.pose(b.look.body === 'stag' ? 'Attack_Headbutt' : 'Attack', u.t < 0.5 ? 0.1 : b.look.body === 'stag' ? 0.5 : 0.3, 6) : b.pose('Taunt_Longer', u.t < 0.5 ? 1.1 : Math.min(2, 1.1 + (u.t - 0.5) * 1.1), 9);
      case 'eaten': return kneel();
      default:
        b.free();
        walk(b, u);
    }
  }
  const _v = new V3();
  function drawUnit(u, dt) {
    let b = bodies.get(u.id);
    if (!b) bodies.set(u.id, (b = makeBody(u)));
    b.seen = true;
    b.root.position.set(at(u, 'x'), at(u, 'y'), at(u, 'z'));
    const spin = u.yaw;
    b.turn = b.turn == null ? spin : wrap(b.turn + wrap(spin - b.turn) * (1 - Math.exp(-22 * dt)));
    b.root.rotation.y = b.turn;
    (u.you ? poseYou : poseFoe)(b, u);
    const frozen = !u.you && ((sim.still > 0 && u.team === 'foe') || u.stun > 0);
    b.update(frozen ? 0 : dt);
    b.aura.setRGB(0, 0, 0);
    b.u.uGlow.value = 1;
    if (b.ghost) b.aura.copy(b.ghost);
    if (u.you) {
      if (u.rage > 0) b.aura.setRGB(0.3, 0.03, 0.01);
      if (u.edge > 0) b.aura.setRGB(0.05, 0.035, 0.11);
      if (u.state === 'blow' && u.atk.held) b.aura.setRGB(0.35 * u.atk.power, 0.08 * u.atk.power, 0.02);
      b.u.uGlow.value = 1 + (u.blade > 0 ? 2.5 : 0) + (u.state === 'eat' ? 2 : 0);
    } else {
      if (u.state === 'broken') b.aura.setRGB(0.28 + 0.16 * Math.sin(time * 7), 0.02, 0.01);
      if (u.state === 'down') b.aura.setRGB(0.24, 0.16, 0.04);
      if (u.phase > 1) b.aura.add(_c.set(u.k.color).multiplyScalar(0.07 + 0.03 * Math.sin(time * 3)));
      if (u.elite) b.aura.add(_c.set('#7a2cff').multiplyScalar(0.07));
      // ash, or down the throat
      b.u.uBurn.value = u.state === 'ash' ? Math.min(1, u.t / 1.3) : u.state === 'eaten' ? Math.min(1, u.t / 0.75) : 0;
      if (u.state === 'eaten') {
        const k = Math.min(1, u.t / 0.7) ** 2;
        const y = sim.you;
        b.root.position.lerp(_v.set(y.x + Math.sin(y.yaw) * 0.4, 0.9, y.z + Math.cos(y.yaw) * 0.4), k);
        b.root.scale.setScalar(1 - 0.85 * k);
      }
      if ((u.state === 'ash' || u.state === 'eaten') && Math.random() < dt * 60) fx.glow.add(u.x + (Math.random() - 0.5) * u.r * 2, Math.random() * u.h * 0.7, u.z + (Math.random() - 0.5) * u.r * 2, 0, 1 + Math.random(), 0, { color: '#ff6a2a', size: 0.09, life: 1, wander: 2 });
    }
    // the blade draws its way through the air
    const a = u.atk;
    if (b.blade && a && (u.state === 'blow' || u.state === 'attack')) {
      const on = a.t > a.wind * 0.8 && a.t < a.wind + a.act + (a.spin ? 0.25 : 0.1) && (a.reach || a.kind === 'slam' || a.kind === 'leap');
      if (on) trail(b, true, u.you ? (u.blade > 0 ? '#ff6a1a' : u.edge > 0 ? '#b0a0ff' : a.heavy ? '#ff7a4a' : '#8f9ab8') : u.k.great ? u.k.color : '#a8564a');
    }
    // a glint just before it falls: roll now
    if (!u.you && a && u.state === 'attack' && a.dmg && !a.glint && a.t > a.wind - 0.3 && a.t < a.wind) {
      a.glint = true;
      const p = b.blade ? b.edgeAt()[1] : _v.set(u.x + Math.sin(u.yaw) * u.r * 2.2, u.h * 0.75, u.z + Math.cos(u.yaw) * u.r * 2.2).clone();
      fx.glow.add(p.x, p.y, p.z, 0, 0, 0, { color: '#ffffff', size: 0.5 + u.h * 0.16, life: 0.2 });
      fx.glow.add(p.x, p.y, p.z, 0, 0, 0, { color: '#ff3a1a', size: 1 + u.h * 0.35, life: 0.28 });
      view.glint?.(u);
    }
    // ice around the frozen
    const ice = u.stun > 0 || (sim.still > 0 && !u.you && u.team === 'foe');
    if (ice && !b.ice) scene.add((b.ice = new THREE.Mesh(iceGeo, iceMat)));
    if (b.ice) {
      b.ice.visible = ice && u.alive;
      b.ice.position.set(u.x, u.h * 0.42, u.z);
      b.ice.scale.set(u.r * 1.35, u.h * 0.46, u.r * 1.35);
    }
  }
  const _c = new THREE.Color();

  // ---- what happened ----
  const blood = (u, n, c) => {
    const a = Math.atan2(u.x - sim.you.x, u.z - sim.you.z);
    for (let i = 0; i < n; i++) {
      const w = a + (Math.random() - 0.5) * 1.8;
      const s = 2 + Math.random() * 5;
      fx.dust.add(u.x, u.h * 0.55 + Math.random() * 0.3, u.z, Math.sin(w) * s, Math.random() * 3.4, Math.cos(w) * s, { color: c || '#4a0508', size: 0.07 + Math.random() * 0.13, life: 0.6, g: 12, a: 0.95 });
    }
  };
  const sparks = (x, y, z, n, c, s = 6) => fx.burst(x, y, z, n, { color: c, speed: s, up: 4, size: 0.07, life: 0.4, g: 12 });
  const smoke = (x, z, n, r, size = 1.1) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      fx.dust.add(x + Math.sin(a) * r * 0.5, 0.2, z + Math.cos(a) * r * 0.5, Math.sin(a) * r, 0.5 + Math.random(), Math.cos(a) * r, { color: world.l.fog, size: size * (0.6 + Math.random() * 0.7), life: 1, grow: 1.5, drag: 2.5, a: 0.4 });
    }
  };
  function handle(e) {
    const { u } = e;
    const b = u && bodies.get(u.id);
    const hot = (c, k = 1) => b && ((b.hot = k), b.hotColor.set(c));
    switch (e.type) {
      case 'hit':
        hot(e.soft ? '#a08060' : '#ffd0b0', e.soft ? 0.4 : 0.8);
        blood(u, e.heavy ? 18 : 9, u.kind === 'ysra' || u.kind === 'frost' ? '#31536b' : null);
        if (!e.soft) sparks(u.x, u.h * 0.55, u.z, e.heavy ? 12 : 5, '#ffb37a');
        if (u.team === 'foe') float(u.x, u.h * 0.95, u.z, String(Math.round(e.dmg)), e.heavy ? '#ffd9a0' : '#e8e0d4', e.heavy ? 1.15 : 0.85, 0.7);
        break;
      case 'struck': shake(e.heavy ? 0.3 : 0.13); cam.kick = e.heavy ? 0.16 : 0.07; break;
      case 'block': sparks(u.x + Math.sin(u.yaw) * 0.5, u.h * 0.6, u.z + Math.cos(u.yaw) * 0.5, 14, '#ffe6b0'); break;
      case 'cut': if (!e.u.you && e.m?.quake) smoke(u.x, u.z, 4, 1.5); break;
      case 'hurt': hot('#ff2a14', 1); blood(u, 14); shake(0.35 + e.dmg / 90); say.split = 0.012; say.red = 0.7; break;
      case 'perfect': hot('#b0a0ff', 1); say.split = 0.006; fx.ring(u.x, u.z, 2.6, '#b9a8ff', 0.4); float(u.x, 2.1, u.z, 'Perfect', '#cabdff', 1.05, 0.9); break;
      case 'refuse': hot('#ffffff', 2); fx.ring(u.x, u.z, 7, '#ff3a1a', 0.8); shake(0.8); light(u.x, 1.5, u.z, '#ff3a1a', 50); float(u.x, 2.3, u.z, 'Not yet.', '#ff6a4a', 1.6, 1.8); break;
      case 'roll': smoke(u.x, u.z, 4, 0.9, 0.7); break;
      case 'full': hot('#ff7a3a', 0.6); sparks(u.x, 1.2, u.z, 12, '#ff8a4a', 3); break;
      case 'healed': hot('#ffb04a', 0.8); fx.burst(u.x, 0.4, u.z, 26, { color: '#ffb04a', speed: 0.9, up: 3, size: 0.1, life: 1 }); light(u.x, 1, u.z, '#ffb04a', 16); break;
      case 'down': fx.ring(u.x, u.z, 2.4 * Math.sqrt(u.h), '#ffe0a0', 0.4); sparks(u.x, u.h * 0.6, u.z, 22, '#ffe0a0', 7); shake(0.35); break;
      case 'broken': if (!u.timed) fx.burst(u.x, u.h * 0.5, u.z, 20, { color: '#ff3a1a', speed: 2.5, up: 3, size: 0.12, life: 0.8 }); if (u.k.great) (shake(0.8), fx.ring(u.x, u.z, 9, '#ff3a1a', 1)); break;
      case 'rip': blood(u, 50); sparks(u.x, u.h * 0.5, u.z, 26, '#ff6a3a', 8); shake(0.8); light(u.x, 1.4, u.z, '#ff3a1a', 40); float(u.x, u.h, u.z, String(Math.round(e.dmg)), '#ff8a5a', 1.9, 1.1); break;
      case 'eaten': {
        const c = POWERS[e.id].color;
        blood(u, 40);
        light(sim.you.x, 1.4, sim.you.z, c, 45);
        shake(u.k.great ? 1.2 : 0.55);
        fx.ring(sim.you.x, sim.you.z, u.k.great ? 12 : 4, c, u.k.great ? 1.3 : 0.6);
        for (let i = 0; i < (u.k.great ? 120 : 40); i++) {
          const a = Math.random() * 6.283;
          const r = 1 + Math.random() * 2.2;
          fx.glow.add(sim.you.x + Math.sin(a) * r, Math.random() * 2, sim.you.z + Math.cos(a) * r, -Math.sin(a) * r * 1.6, 0.4, -Math.cos(a) * r * 1.6, { color: i % 3 ? c : '#ff5a2a', size: 0.12, life: 0.65 });
        }
        break;
      }
      case 'drain': {
        const to = e.to || sim.you;
        for (let i = 0; i < 30; i++) fx.glow.add(u.x + (Math.random() - 0.5), 1 + Math.random(), u.z + (Math.random() - 0.5), (to.x - u.x) * 1.7, 0.3, (to.z - u.z) * 1.7, { color: '#8dff9a', size: 0.13, life: 0.6 });
        break;
      }
      case 'blink': for (const p of [e, u]) fx.burst(p.x, u.h * 0.5, p.z, 26, { dust: true, color: '#120d1c', speed: 2.2, up: 2, size: 0.8, life: 0.6, grow: 1, a: 0.8, wide: 0.4 }); break;
      case 'rise': fx.burst(u.x, 0.2, u.z, 24, { dust: true, color: world.l.fog, speed: 1.5, up: 3, size: 0.5, life: 0.9, grow: 0.8, a: 0.6 }); fx.crack(u.x, u.z, 1.4); break;
      case 'cast': { const c = POWERS[e.id].color; hot(c, 0.8); light(u.x, 1.6, u.z, c, 26); fx.burst(u.x, 1.1, u.z, 22, { color: c, speed: 2.4, up: 3, size: 0.13, life: 0.55 }); if (e.id === 'still') (fx.ring(u.x, u.z, 22, c, 0.9), (say.split = 0.01)); break; }
      case 'burst': {
        const c = ZONE[e.zone];
        const near = close(e, 15);
        fx.ring(e.x, e.z, e.r * 1.1, c, 0.4);
        if (['rock', 'fire', 'bolt', 'hole'].includes(e.zone)) fx.crack(e.x, e.z, e.r * 0.95);
        if (e.zone === 'ice') spike(e.x, e.z, e.r * 0.8, '#bfeaff', '#2a7aa8');
        if (e.zone === 'root') spike(e.x, e.z, e.r * 0.85, '#2a2018', '#0c5a34');
        if (e.zone === 'rock') spike(e.x, e.z, e.r * 0.55, world.l.stone, '#000000');
        if (e.zone === 'moon') spike(e.x, e.z, e.r * 0.7, '#dcecff', '#3a6ab0');
        if (e.zone === 'bolt') {
          const m = beam[beamI++ % beam.length];
          m.position.set(e.x, 0, e.z);
          m.age = 0;
          m.visible = true;
        }
        if (e.zone === 'fire' || e.zone === 'bolt' || e.zone === 'hole') light(e.x, 1, e.z, c, near ? 38 : 20);
        fx.burst(e.x, 0.3, e.z, e.zone === 'dust' ? 4 : 20, { color: c, speed: e.r * 2.3, up: 6, size: e.zone === 'fire' ? 0.34 : 0.13, life: 0.6, g: 9 });
        smoke(e.x, e.z, 7, e.r * 1.1);
        if (near) shake(e.zone === 'dust' ? 0.15 : 0.34);
        break;
      }
      case 'great': say.bars = 1; shake(0.5); break;
      case 'phase': fx.ring(u.x, u.z, 14, u.k.color, 1.1); fx.burst(u.x, 1.5, u.z, 90, { color: u.k.color, speed: 7, up: 8, size: 0.16, life: 1.3, g: 4 }); light(u.x, 2, u.z, u.k.color, 80); shake(1); say.split = 0.014; break;
      case 'level': fx.burst(sim.you.x, 0.3, sim.you.z, 50, { color: '#ffd9a0', speed: 1.4, up: 7, size: 0.1, life: 1.3, g: 3 }); break;
      case 'won': shake(0.2); break;
      case 'dead': say.red = 1; shake(0.8); break;
      default:
    }
  }

  // ---- camera: behind you, and exactly with you ----
  function moveCamera(dt) {
    const u = sim.you;
    const jump = u.state === 'roll' || u.leap || u.dash || u.state === 'eat';
    cam.loose = jump ? 0.3 : Math.max(0, (cam.loose || 0) - dt);
    const k = !cam.set ? 1 : 1 - Math.exp(-(cam.loose > 0 ? 13 : 36) * dt);
    cam.fx = lerp(cam.fx ?? 0, at(u, 'x'), k);
    cam.fz = lerp(cam.fz ?? 0, at(u, 'z'), k);
    // against the great ones: a step back, so you see all of them
    const big = sim.great?.alive && sim.great.state !== 'sleep' ? 1 : 0;
    let want = cam.dist + big * 1.9;
    let pitch = cam.pitch;
    let lift = 1.5 + big * 0.35;
    if (u.state === 'eat') want -= 1;
    let yaw = cam.yaw;
    let fx_ = cam.fx;
    let fz_ = cam.fz;
    let hold = 0;
    if (sim.intro > 0 && sim.great) {
      // he rises: the camera goes to look at him
      hold = Math.min(1, (2.6 - sim.intro) * 1.8, sim.intro * 2.2);
      hold = hold * hold * (3 - 2 * hold);
      yaw = Math.atan2(sim.great.x - u.x, sim.great.z - u.z);
      cam.yaw = wrap(cam.yaw + wrap(yaw - cam.yaw) * (1 - Math.exp(-5 * dt)));
      yaw = cam.yaw;
    }
    cam.zoom = lerp(cam.zoom ?? want, want, cam.set ? 1 - Math.exp(-5 * dt) : 1);
    cam.kick *= Math.exp(-11 * dt);
    const sx = Math.sin(yaw);
    const sz = Math.cos(yaw);
    const side = 0.35 * clamp(camera.aspect, 0.2, 1);
    let tx = fx_ + sx * 1.2 - sz * side;
    let tz = fz_ + sz * 1.2 + sx * side;
    const zoom = (cam.zoom - cam.kick) * lerp(1, 0.9, hold) * (camera.aspect < 0.8 ? 1.15 : 1);
    if (hold) {
      const g = sim.great;
      const d = Math.max(0, Math.hypot(g.x - u.x, g.z - u.z) - 6.5);
      tx += sx * d * hold;
      tz += sz * d * hold;
      lift = lerp(lift, g.h * 0.62, hold);
      pitch = lerp(pitch, -0.08, hold);
    }
    const cp = Math.cos(pitch);
    cam.x = tx - sx * cp * zoom;
    cam.z = tz - sz * cp * zoom;
    cam.y = Math.max(0.35, lift + Math.sin(pitch) * zoom);
    cam.set = true;
    cam.shake = Math.max(0, cam.shake - dt * 2.6);
    const s = cam.shake * cam.shake * 0.16;
    camera.position.set(cam.x + Math.sin(time * 71) * s, cam.y + Math.sin(time * 83) * s, cam.z + Math.sin(time * 97) * s);
    camera.lookAt(tx, lift, tz);
    camera.updateMatrixWorld();
    U.uYou.value.set(at(u, 'x'), 1, at(u, 'z')).applyMatrix4(camera.matrixWorldInverse);
    U.uYou.value.z *= -1;
    LIGHT.uYou.value.copy(U.uYou.value);
    sun.position.set(cam.fx + 3, 17, cam.fz - 24);
    sun.target.position.set(cam.fx, 0, cam.fz);
  }
  function look(dx, dy) {
    cam.yaw = wrap(cam.yaw - dx);
    cam.pitch = clamp(cam.pitch + dy, -0.18, 1.05);
  }

  // ---- words over heads ----
  const _p = new V3();
  function project(x, y, z) {
    _p.set(x, y, z).project(camera);
    return { x: (_p.x * 0.5 + 0.5) * W, y: (-_p.y * 0.5 + 0.5) * H, ok: _p.z < 1 && _p.z > -1, near: camera.position.distanceTo(_w.set(x, y, z)) };
  }
  const _w = new V3();
  function text(s, x, y, px, color, a = 1, font = '600', fam = 'Garamond') {
    ctx.globalAlpha = a;
    ctx.font = `${font} ${px}px ${fam}, "Palatino Linotype", serif`;
    ctx.lineWidth = px * 0.16;
    ctx.strokeStyle = 'rgba(4,3,8,.8)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    ctx.globalAlpha = 1;
  }
  const bar = (x, y, w, h, k, color) => {
    ctx.fillStyle = 'rgba(4,3,8,.75)';
    ctx.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, h + 3);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * clamp(k, 0, 1), h);
  };
  const touch = () => document.body.classList.contains('touch');
  function words(dt) {
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if (view.silent) return;
    const prey = sim.you.alive && sim.you.state !== 'eat' ? sim.prey() : null;
    for (const u of sim.units) {
      if (u.you || !u.alive || u.state === 'sleep') continue;
      const d = dist(u, sim.you);
      if (d > 17) continue;
      const p = project(at(u, 'x'), u.y + u.h * (u.state === 'broken' || u.state === 'down' ? 0.72 : 1.06) + 0.12, at(u, 'z'));
      if (!p.ok || p.x < -60 || p.x > W + 60) continue;
      const k = clamp(8 / p.near, 0.62, 1.2) * ui;
      const px = Math.max(13, 20 * k);
      if (u.team === 'you') {
        bar(p.x, p.y, 40 * k, 3, u.hp / u.maxHp, '#ffb45a');
        continue;
      }
      if (u === prey) {
        const s = 1 + 0.06 * Math.sin(time * 9);
        text(touch() ? 'Devour' : 'E', p.x, p.y - px * 0.4, px * 1.9 * s, '#ff6a3a', 1, '700', 'Cinzel');
        if (!touch()) text('Devour', p.x, p.y + px * 1.1, px, '#ffb69a');
        continue;
      }
      if (u.k.great) continue;
      if (u.state !== 'broken') bar(p.x, p.y, 66 * k, 4 * k, u.hp / u.maxHp, '#a3221f');
      if (u.elite) text(u.name, p.x, p.y - px * 0.9, px * 1.05, '#d9a8ff');
      else if (u === locked || d < 6) text(u.k.name, p.x, p.y - px * 0.8, px * 0.9, '#d8d0c4', 0.85);
    }
    if (locked?.alive) {
      const p = project(at(locked, 'x'), locked.y + locked.h * (b_(locked) ? 0.5 : 0.56), at(locked, 'z'));
      if (p.ok) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5 * ui, 0, 7);
        ctx.fillStyle = '#fff';
        ctx.shadowColor = '#ffd9a0';
        ctx.shadowBlur = 14;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    if (sim.won) for (const g of sim.gates) {
      const p = project(g.x, 4.6, g.z);
      if (!p.ok) continue;
      const q = GATES[g.gate] || (g.gate === 'great' ? { name: 'The Great One', text: 'there is only one way', color: '#ffd9a0' } : { name: 'Deeper', text: 'the next land', color: '#ffffff' });
      const px = clamp((20 * 16) / p.near, 13, 30) * ui;
      const far = p.near > (camera.aspect < 0.8 ? 13 : 19);
      const x = clamp(p.x, W * 0.14, W * 0.86);
      text(q.name, x, p.y - px, px * 1.35, q.color, 1, '700', 'Cinzel');
      if (!far) text(q.text, x, p.y + px * 0.25, Math.max(13, px * 0.78), '#e9e2d6', 0.95);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) {
        floats.splice(i, 1);
        continue;
      }
      const p = project(f.x + f.dx * k, f.y + (1 - (1 - k) ** 2) * 0.7, f.z);
      if (p.ok) text(f.text, p.x, p.y, Math.max(13, 23 * f.big * ui * clamp(7 / p.near, 0.7, 1.1)), f.color, Math.min(1, (1 - k) * 2.5), '700', 'Cinzel');
    }
  }
  const b_ = (u) => u.k?.beast;

  function start(s) {
    sim = s;
    for (const b of bodies.values()) {
      b.ice?.removeFromParent();
      b.dispose();
    }
    bodies.clear();
    for (const m of shots.values()) m.removeFromParent();
    shots.clear();
    for (const w of wolves.splice(0)) w.dispose();
    floats.length = 0;
    fx.clear();
    for (const t of trails) (t.owner = null), (t.m.visible = false);
    for (const m of [...spikes, ...beam]) m.visible = false;
    world?.dispose();
    world = buildWorld(scene, s.run, s.land.look, PICTURE[level].fine);
    const l = world.l;
    scene.fog.color.set(l.fog);
    scene.fog.near = l.near;
    scene.fog.far = l.far;
    scene.background = null;
    hemi.color.set(l.sky);
    hemi.groundColor.set(l.low);
    hemi.intensity = l.hemi;
    sun.color.set(l.sun);
    sun.intensity = l.sunK;
    LIGHT.uRim.value.set(l.rim).multiplyScalar(0.55);
    post.u.tint.value.set(l.tint);
    cam.yaw = Math.PI;
    cam.pitch = 0.2;
    cam.set = false;
    gateT = 0;
    Object.assign(say, { black: 1, blackTo: 0, bars: 0, grey: 0, red: 0, split: 0 });
  }

  const _m = new THREE.Matrix4();
  let jawT = -1;
  function frame(dt, real) {
    if (!sim) return;
    time += dt;
    U.uT.value = LIGHT.uT.value = time;
    const you = sim.you;
    for (const b of bodies.values()) b.seen = false;
    for (const u of sim.units) drawUnit(u, dt);
    for (const [id, b] of bodies) if (!b.seen) {
      b.ice?.removeFromParent();
      b.dispose();
      bodies.delete(id);
    }
    trailsTick();
    // jaws: open behind his shoulders, over the prey, and shut
    if (you.state === 'eat') jawT = you.t;
    else if (jawT >= 0) jawT = jawT > 1.1 ? -1 : jawT + dt;
    jaws.visible = jawT > 0.08;
    if (jaws.visible && you.prey) {
      const p = you.prey;
      const s = clamp(p.h * 0.42, 0.7, 1.9);
      const k = clamp((jawT - 0.08) / 0.42, 0, 1);
      const shut = clamp((jawT - 0.53) / 0.09, 0, 1);
      const gap = (0.25 + 1.15 * ease(k)) * (1 - shut * shut) + 0.04;
      const a = clamp(k * 3, 0, 1) * clamp(1 - (jawT - 0.72) / 0.28, 0, 1);
      jaws.scale.setScalar(s * (0.5 + 0.5 * ease(k)));
      jaws.position.set(lerp(you.x, p.x, 0.95), p.h * 0.45, lerp(you.z, p.z, 0.95));
      jaws.rotation.y = you.yaw;
      rows[0].position.y = gap * 0.75;
      rows[1].position.y = -gap * 0.55;
      rows[0].rotation.x = -gap * 0.55;
      rows[1].rotation.x = gap * 0.4;
      toothMat.opacity = a;
      gumMat.uniforms.a.value = a;
    }
    // marks: where the sky or the earth will strike
    fx.beginMarks();
    let hole = null;
    for (const z of sim.zones) {
      if (z.zone === 'hole') hole = z;
      if (z.team === 'foe') {
        const k = clamp(1 - z.t / z.long, 0, 1);
        if (z.t < z.long) fx.showMark({ x: z.x, z: z.z, r: z.r }, k, ZONE[z.zone], 0.35 + 0.5 * k);
      }
    }
    for (const u of sim.units) if (u.state === 'attack' && u.team === 'foe') {
      const a = u.atk;
      const k = clamp(a.t / a.wind, 0, 1);
      if (a.kind === 'leap' && a.to) fx.showMark({ x: a.to.x, z: a.to.z, r: a.r }, clamp((a.t - a.wind * 0.85) / (a.act + a.wind * 0.15), 0, 1), '#ff5a3a', 0.6);
      if (a.kind === 'maw' && a.t < a.wind) {
        hole = { x: u.x, z: u.z, t: a.wind - a.t, r: a.r, boss: true };
        fx.showMark({ x: u.x, z: u.z, r: a.r + 0.5 }, k, '#ff4a1f', 0.8);
      }
    }
    holeMesh.visible = !!hole;
    if (hole) {
      const s = hole.boss ? 0.5 + (1 - hole.t / 1.7) * 1.1 : Math.min(1.3, (2.5 - hole.t) * 2);
      holeMesh.position.set(hole.x, hole.boss ? 2.6 : 1.6, hole.z);
      holeMesh.scale.setScalar(s * (1 + 0.05 * Math.sin(time * 30)));
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * 6.283;
        const r = hole.r + 1.5;
        fx.glow.add(hole.x + Math.sin(a) * r, 0.2 + Math.random() * 3, hole.z + Math.cos(a) * r, -Math.sin(a) * r * 1.7 + Math.cos(a) * 4, 0.3, -Math.cos(a) * r * 1.7 - Math.sin(a) * 4, { color: '#ff5a1f', size: 0.13, life: 0.55 });
      }
      light(hole.x, 1.6, hole.z, '#ff4a1f', 24);
    }
    ringPool.forEach((m, i) => {
      const r = sim.rings[i];
      m.visible = !!r && r.at > 0;
      if (!m.visible) return;
      m.position.set(r.x, 0, r.z);
      m.scale.set(r.at, 1.25, r.at);
      m.material.uniforms.c.value.set(ZONE[r.ring]);
      m.material.uniforms.k.value = clamp((r.max - r.at) / 3, 0, 1);
    });
    let hotShot = null;
    for (const s of sim.shots) {
      let m = shots.get(s);
      if (!m) {
        if (s.kind === 'moon') {
          m = new THREE.Group();
          const w = wolves.pop() || new Actor(lib, 'wolf', LOOK.wolf, 1.25);
          w.aura.set('#2f6ab0');
          w.u.uGlow.value = 2;
          m.add(w.root);
          m.wolf = w;
        } else {
          m = new THREE.Mesh(shotGeo[s.kind] || shotGeo.ball, shotMat[s.kind]);
          m.scale.setScalar(s.kind === 'wave' ? s.r * 1.5 : s.boom ? (s.big ? 2.3 : 1.7) : s.big ? 1.9 : 1);
        }
        scene.add(m);
        shots.set(s, m);
      }
      m.position.set(s.x, s.kind === 'moon' ? 0 : s.kind === 'wave' ? 1.1 : s.y, s.z);
      m.rotation.y = s.yaw;
      if (m.wolf) {
        m.wolf.loop('Gallop', 1.5);
        m.wolf.update(dt);
      }
      if (s.kind !== 'arrow') {
        hotShot ||= s;
        fx.glow.add(s.x + (Math.random() - 0.5) * 0.25, s.kind === 'moon' ? 0.3 + Math.random() * 0.8 : m.position.y, s.z + (Math.random() - 0.5) * 0.25, 0, 0.5, 0, { color: SHOT[s.kind][0], size: s.boom ? 0.5 : 0.2, life: 0.35, a: 0.6 });
      }
    }
    for (const [s, m] of shots) if (!sim.shots.includes(s)) {
      m.removeFromParent();
      if (m.wolf) wolves.push(m.wolf);
      shots.delete(s);
    }
    for (const m of spikes) if (m.visible) {
      m.age += dt;
      m.scale.y = m.size * (m.age < 0.09 ? m.age / 0.09 : m.age < 0.55 ? 1 : Math.max(0.01, 1 - (m.age - 0.55) / 0.35));
      if (m.age > 0.9) m.visible = false;
    }
    for (const m of beam) if (m.visible) {
      m.age += dt;
      m.scale.set(1 + Math.random(), 1, 1 + Math.random());
      m.position.x += (Math.random() - 0.5) * 0.06;
      m.material.opacity = Math.max(0, 1 - m.age / 0.28);
      if (m.age > 0.28) m.visible = false;
    }
    // gates
    gateT = sim.won ? Math.min(1, gateT + dt * 0.8) : 0;
    world.open(sim.won ? sim.gates : [], gateT);
    // the air is never empty
    const l = world.l;
    if (Math.random() < dt * (l.up ? 45 : l.fall ? 40 : 26)) {
      const x = you.x + (Math.random() - 0.5) * 22;
      const z = you.z + (Math.random() - 0.5) * 22;
      fx.glow.add(x, l.up ? 0.1 : 1 + Math.random() * 5, z, 0.2, l.up ? 1.3 : -0.25, 0.1, { color: l.air, size: l.up ? 0.055 : 0.032, life: 4.5, wander: 0.9, a: l.up ? 0.9 : 0.5 });
    }
    if (you.rage > 0 && Math.random() < dt * 40) fx.glow.add(you.x + (Math.random() - 0.5) * 0.6, Math.random() * 1.7, you.z + (Math.random() - 0.5) * 0.6, 0, 1.6, 0, { color: '#ff3a1a', size: 0.16, life: 0.5 });
    if (you.blade > 0 && Math.random() < dt * 50 && bodies.get(0)) {
      const [p, q] = bodies.get(0).edgeAt();
      p.lerp(q, Math.random());
      fx.glow.add(p.x, p.y, p.z, 0, 1, 0, { color: '#ff7a1a', size: 0.17, life: 0.4 });
    }
    const gr = sim.great;
    if (gr?.alive && gr.phase > 1 && Math.random() < dt * 45) fx.glow.add(gr.x + (Math.random() - 0.5) * gr.r * 2.4, Math.random() * gr.h, gr.z + (Math.random() - 0.5) * gr.r * 2.4, 0, 1.5, 0, { color: gr.k.color, size: 0.16, life: 0.8, wander: 2 });
    fx.tick(dt);
    // lamps
    flare.k *= Math.exp(-6 * dt);
    lamps[0].position.set(flare.k > 3 ? flare.x : you.x, flare.k > 3 ? flare.y + 0.6 : 2, flare.k > 3 ? flare.z : you.z);
    if (flare.k > 3) (lamps[0].color.copy(flare.c), (lamps[0].intensity = flare.k));
    else (lamps[0].color.set(l.fire), (lamps[0].intensity = 5));
    if (gr?.alive) (lamps[1].position.set(gr.x, gr.h * 0.7, gr.z + 1.5), lamps[1].color.set(gr.k.color), (lamps[1].intensity = gr.state === 'sleep' ? 6 : gr.phase > 1 ? 34 : 16));
    else {
      const c = world.solid[Math.floor(time * 0.1) % world.solid.length];
      if (c) (lamps[1].position.set(c.x, 1, c.z + 1), lamps[1].color.set(l.fire), (lamps[1].intensity = 7 + Math.sin(time * 11)));
    }
    if (hotShot) (lamps[2].position.set(hotShot.x, 1.3, hotShot.z), lamps[2].color.set(SHOT[hotShot.kind][0]), (lamps[2].intensity = 14));
    else lamps[2].intensity = 0;
    if (blobs.visible) {
      let n = 0;
      for (const u of sim.units) if (n < 40 && (u.alive || u.you)) {
        const r = u.r * (b_(u) ? 4 : 3.1);
        _m.makeScale(r, 1, r).setPosition(u.x, 0.04, u.z);
        blobs.setMatrixAt(n++, _m);
      }
      blobs.count = n;
      blobs.instanceMatrix.needsUpdate = true;
    }
    world.sky.material.uniforms.hot.value = lerp(world.sky.material.uniforms.hot.value, gr?.phase > 1 ? 1 : 0, 1 - Math.exp(-1.5 * real));
    // the last pass
    const to = (k, v, s) => (say[k] = lerp(say[k], v, 1 - Math.exp(-s * real)));
    to('bars', sim.intro > 0.3 || (you.state === 'eat' && you.prey?.k.great) ? 1 : 0, 6);
    to('split', 0, 7);
    to('red', you.alive ? (you.hp < you.maxHp * 0.28 ? 0.45 + 0.15 * Math.sin(time * 5) : 0) : 0.8, 4);
    to('grey', you.alive ? (sim.still > 0 ? 0.75 : 0) : 0.6, 3);
    say.black = say.blackTo > say.black ? Math.min(say.blackTo, say.black + real * 2.2) : Math.max(say.blackTo, say.black - real * 1.3);
    for (const k of ['bars', 'split', 'red', 'grey', 'black']) post.u[k].value = say[k];
    post.u.uT.value = time % 10;
    moveCamera(real);
    words(real);
    post.render();
    watchSpeed(real);
  }
  const view = {
    between: 1, start, frame, look, cam, renderer, scene, bodies, handle, say, silent: false, lib, camera,
    setPicture, setShake: (v) => (shakeOn = v), setLocked: (u) => (locked = u), zoom: (d) => (cam.dist = clamp(cam.dist + d * 0.5, 4, 8.5)), get level() { return level; },
    fade: (v) => (say.blackTo = v),
  };
  void R;
  setLevel(first);
  return view;
}
