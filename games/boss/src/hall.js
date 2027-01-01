// The throne hall: KayKit's dungeon pieces melted into one mesh, a throne and light made in code.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PILLARS } from './data.js';
import { buildGreen } from './green.js';
import { stone as stoneOf, U } from './surface.js';

const S = 1.25; // a piece of 4 becomes 5 metres
const plain = (attr, size) => {
  const a = new Float32Array(attr.count * size);
  for (let i = 0; i < attr.count; i++) for (let k = 0; k < size; k++) a[i * size + k] = attr.getComponent(i, k);
  return new THREE.BufferAttribute(a, size);
};
export function buildHall(lib, atlasUrl) {
  const g = new THREE.Group();
  let geos = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const cache = {};
  const put = (name, x, y, z, turn = 0, s = S) => {
    cache[name] ||= lib.pieces[name].filter((o) => o.name !== 'wall_doorway_door').map((o) => {
      const p = new THREE.BufferGeometry();
      p.setAttribute('position', plain(o.geometry.attributes.position, 3));
      p.setAttribute('normal', plain(o.geometry.attributes.normal, 3));
      p.setAttribute('uv', plain(o.geometry.attributes.uv, 2));
      p.setIndex([...o.geometry.index.array]);
      p.applyMatrix4(o.matrixWorld);
      return p;
    });
    q.setFromAxisAngle(up, turn);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
    for (const p of cache[name]) geos.push(p.clone().applyMatrix4(m));
  };
  const H = Math.PI / 2;
  for (let i = 0; i < 11; i++) for (let k = 0; k < 14; k++) {
    const x = -25 + i * 5;
    const z = -32.5 + k * 5;
    const r = (i * 7 + k * 13) % 11;
    put(r === 3 && Math.abs(x) > 17 ? 'floor_tile_large_rocks' : 'floor_tile_large', x, -0.06, z, H * ((i * 3 + k * 5) % 4));
  }
  // walls, two rows high. Doors: south in the middle, west and east
  for (let i = -5; i <= 5; i++) {
    put(i === 0 ? 'wall_doorway' : 'wall', i * 5, 0, 30.6, Math.PI);
    put(i % 2 ? 'wall' : 'wall_arched', i * 5, 5, 30.6, Math.PI);
    put('wall', i * 5, 0, -30.6);
    put(Math.abs(i) === 1 ? 'wall_window_open' : 'wall_arched', i * 5, 5, -30.6);
  }
  for (let k = 0; k < 13; k++) {
    const z = -27.5 + k * 5;
    for (const s of [-1, 1]) {
      put(z === 7.5 ? 'wall_doorway' : 'wall', s * 23.1, 0, z, -s * H);
      put(k % 2 ? 'wall_arched' : 'wall', s * 23.1, 5, z, -s * H);
    }
  }
  const walls = geos;
  const torches = [];
  const pillars = [];
  for (const p of PILLARS) {
    geos = [];
    put('pillar_decorated', p.x, 0, p.z, p.x < 0 ? H : -H, 1.5);
    put('pillar', p.x, 6, p.z, 0, 1.5);
    const dir = p.x < 0 ? 1 : -1;
    put('torch_mounted', p.x + dir * 1.12, 3.4, p.z, dir * H, 1.5);
    torches.push(new THREE.Vector3(p.x + dir * 1.75, 4.5, p.z));
    pillars.push({ x: p.x, z: p.z, geo: mergeGeometries(geos) });
  }
  geos = walls;
  for (const s of [-1, 1]) {
    for (const z of [-22.5, -12.5, -2.5, 17.5, 25]) put('banner_patternA_red', s * 22.85, 2.6, z, -s * H, 1.5);
    put('banner_shield_red', s * 11, 3.2, -30.4, 0, 1.45);
    put('banner_shield_red', s * 17, 3.2, -30.4, 0, 1.45);
    put('banner_triple_red', s * 7, 2.6, 30.35, Math.PI, 1.3);
    put('banner_triple_red', s * 16, 2.6, 30.35, Math.PI, 1.3);
    put('rubble_half', s * 21.6, 0, 27.4, s > 0 ? Math.PI : 0, 0.5);
    put('rubble_half', s * 21.4, 0, -17, s > 0 ? Math.PI : 0, 0.45);
    put('barrel_large', s * 21.2, 0, 24.6, 0, 0.75);
    put('barrel_large', s * 21.3, 0, -26.5, 1, 0.8);
    put('coin_stack_large', s * 5.6, 0, -28.2, s, 1.5);
    put('coin_stack_medium', s * 7.4, 0, -27.6, s * 2, 1.4);
    put('coin_stack_medium', s * 8.6, 0, -28.8, s * 3, 1.6);
    put('coin_stack_large', s * 10.6, 0, -28.6, s * 2, 1.7);
    put('chest_gold', s * 7.6, 0, -29.2, -s * 0.3, 1.5);
    put('candle_triple', s * 3.4, 0.95, -28.7, s, 1.6);
    put('candle_triple', s * 4.1, 0, -26.4, -s, 1.6);
    put('sword_shield_gold', s * 14, 4, -30, 0, 1.2);
  }
  const tex = new THREE.TextureLoader().load(atlasUrl);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = stoneOf(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.02 }));
  const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  g.add(mesh);
  for (const p of pillars) {
    p.mesh = new THREE.Mesh(p.geo, stoneOf(new THREE.MeshStandardMaterial({ map: tex })));
    p.mesh.castShadow = p.mesh.receiveShadow = true;
    g.add(p.mesh);
  }

  // the dark outside the doors
  const black = new THREE.MeshBasicMaterial({ color: '#05060c' });
  for (const [x, z, w, d] of [[0, 33.4, 7, 0.1], [-26.1, 7.5, 0.1, 7], [26.1, 7.5, 0.1, 7]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 5, d), black);
    b.position.set(x, 2.5, z);
    g.add(b);
  }
  // carpet
  const weave = U.uN.value.clone();
  weave.repeat.set(1.5, 22);
  const red = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 55.6), new THREE.MeshStandardMaterial({ color: '#7c1420', roughness: 1, bumpMap: weave, bumpScale: 2 }));
  const trim = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 55.6), new THREE.MeshStandardMaterial({ color: '#b98a34', roughness: 0.8 }));
  for (const [c, y] of [[trim, 0.055], [red, 0.07]]) {
    c.rotation.x = -H;
    c.position.set(0, y, 2.2);
    c.receiveShadow = true;
    g.add(c);
  }
  // throne
  const seat = new THREE.Group();
  seat.position.z = -10;
  g.add(seat);
  const stone = stoneOf(new THREE.MeshStandardMaterial({ color: '#3f4560' }), { water: false });
  const bone = new THREE.MeshStandardMaterial({ color: '#cfc6ae', roughness: 0.8 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d79b32', metalness: 0.95, roughness: 0.28, emissive: '#4a2a05', emissiveIntensity: 0.25 });
  const box = (w, h, d, x, y, z, mt = stone) => {
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(w, h, d) * 0.22), mt);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    seat.add(b);
    return b;
  };
  box(9, 0.32, 3.8, 0, 0.16, -18.4);
  box(8, 0.32, 3.2, 0, 0.48, -18.6);
  box(7, 0.32, 2.7, 0, 0.8, -18.8);
  box(2.5, 0.8, 1.7, 0, 1.35, -19);
  box(2.9, 4.6, 0.5, 0, 3.2, -19.9);
  box(0.45, 0.35, 1.7, -1.35, 2.2, -19, gold);
  box(0.45, 0.35, 1.7, 1.35, 2.2, -19, gold);
  box(0.4, 1.1, 1.5, -1.35, 1.5, -19);
  box(0.4, 1.1, 1.5, 1.35, 1.5, -19);
  for (let i = -3; i <= 3; i++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.17, 2.1 - Math.abs(i) * 0.42, 5), i % 2 ? bone : gold);
    c.position.set(i * 0.44, 6.3 - Math.abs(i) * 0.2, -19.9);
    c.rotation.z = -i * 0.12;
    c.castShadow = true;
    seat.add(c);
  }
  box(1.7, 2.6, 0.12, 0, 3.4, -19.62, red.material);

  // light
  const hemi = new THREE.HemisphereLight('#7f98e6', '#2a1f33', 0.42);
  const moon = new THREE.DirectionalLight('#a9c0ff', 1.7);
  moon.position.set(9, 26, 8);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 4, far: 56 });
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.05;
  moon.shadow.radius = 3.5;
  g.add(hemi, moon, moon.target);
  const green = buildGreen();
  g.add(green.group);
  const lamps = [];
  for (const [x, z] of [[-13, -17], [13, -17], [-13, 4], [13, 4], [-13, 22], [13, 22]]) {
    const l = new THREE.PointLight('#ff9a4a', 120, 25, 1.7);
    l.position.set(x, 4.8, z);
    g.add(l);
    lamps.push(l);
  }
  // telephones: three strong lamps in the middle instead of eight
  const few = [-16, 4, 22].map((z) => {
    const l = new THREE.PointLight('#ffa35a', 185, 40, 1.6);
    l.position.set(0, 7.5, z);
    l.visible = false;
    g.add(l);
    return l;
  });
  const throne = new THREE.PointLight('#4fc3ff', 40, 13, 1.8);
  throne.position.set(0, 5.4, -26.8);
  g.add(throne);
  // flames: a card that always faces you, burnt into shape by noise
  const flameGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.32, 0);
  const flameMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: U.uT, uN: U.uN },
    vertexShader: 'varying vec2 u;varying float s;void main(){u=uv;vec3 c=modelMatrix[3].xyz;s=c.x*.37+c.z*.61;vec4 p=viewMatrix*vec4(c.x,c.y+position.y*2.1,c.z,1.);p.x+=position.x*1.25;gl_Position=projectionMatrix*p;}',
    fragmentShader: `varying vec2 u;varying float s;uniform float uT;uniform sampler2D uN;void main(){float y=u.y;
float n=texture2D(uN,vec2(u.x*.3+s,y*.28-uT*.62)).a+.5*texture2D(uN,vec2(u.x*.7-s,y*.6-uT*1.1)).a-.75;
float x=(u.x-.5)*2.+n*.75*y;float w=.62*pow(max(0.,1.-y),.75)*smoothstep(-.02,.2,y);float f=smoothstep(w,w*.15,abs(x))*smoothstep(1.,.45,y+n*.5);
float core=smoothstep(w*.6,0.,abs(x))*smoothstep(.62,.05,y);if(f<.01)discard;
gl_FragColor=vec4((vec3(1.,.27,.04)*f*2.6+vec3(1.,.72,.3)*core*4.5),f);}`,
  });
  const flames = torches.map((p) => {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.copy(p).y -= 0.28;
    f.frustumCulled = false;
    g.add(f);
    return f;
  });
  pillars.forEach((p, i) => (p.flame = flames[i]));
  return {
    group: g,
    mat,
    // the moonlight (and its shadows) goes where you are
    green,
    lite(on) {
      for (const l of [...lamps, throne]) l.visible = !on;
      for (const l of few) l.visible = on;
    },
    shadows(n) {
      moon.castShadow = n > 0;
      if (!n) return;
      if (moon.shadow.mapSize.x === n) return;
      moon.shadow.mapSize.set(n, n);
      moon.shadow.map?.dispose();
      moon.shadow.map = null;
    },
    follow(x, z) {
      const sx = Math.round(x / 3) * 3;
      const sz = Math.round(z / 3) * 3;
      moon.position.set(sx + 9, 26, sz + 8);
      moon.target.position.set(sx, 0, sz);
    },
    all(on) {
      const c = moon.shadow.camera;
      c.left = c.bottom = on ? -34 : -24;
      c.right = c.top = on ? 34 : 24;
      c.updateProjectionMatrix();
      hemi.intensity = on ? 5 : 0.42;
      for (const b of green.beams) b.visible = !on;
    },
    torches,
    pillars,
    tick(t) {
      lamps.forEach((l, i) => (l.intensity = 120 + 10 * Math.sin(t * 9 + i * 1.7) + 6 * Math.sin(t * 21 + i)));
    },
  };
}
