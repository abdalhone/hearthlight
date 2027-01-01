// A place: sky, ground, ruins, candles, gates. All made in code.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GATES, R } from './data.js';
import { createRng } from './rng.js';
import { layout } from './sim.js';

const TAU = Math.PI * 2;
export const U = { uT: { value: 0 }, uYou: { value: new THREE.Vector3(0, 0, 99) } };
export const LOOKS = {
  graves: { zen: '#0e1219', hor: '#6a7280', fog: '#434a55', near: 16, far: 74, sun: '#d3dcf2', sunK: 3.2, sky: '#8d97ab', low: '#33302b', hemi: 1.5, ring: '#dfe9ff', rim: '#9db4ff', stone: '#7a7a78', moss: '#4f5640', wet: 0.45, tint: '#dfe8ff', air: '#aab6d0', fire: '#ffb15a', mist: '#7d8aa5' },
  cathedral: { zen: '#07141a', hor: '#2f6468', fog: '#1f4248', near: 15, far: 66, sun: '#a9fff0', sunK: 2.7, sky: '#5fa3a8', low: '#16282b', hemi: 1.5, ring: '#b9fff0', rim: '#7fe8e0', stone: '#5d6f72', moss: '#2e4a46', wet: 0.95, tint: '#dcfff8', air: '#8fe0d8', fire: '#9fffe0', mist: '#4f8a8c', fall: true },
  cinders: { zen: '#140606', hor: '#8a2f16', fog: '#4b1d14', near: 15, far: 70, sun: '#ffb487', sunK: 3.1, sky: '#a85a42', low: '#35130e', hemi: 1.4, ring: '#ffb070', rim: '#ff8a5a', stone: '#57494a', moss: '#3a2624', wet: 0.3, tint: '#ffe8da', air: '#ff8a3c', fire: '#ff7a2c', mist: '#7a3a28', up: true, lava: true },
};

// a texture of laid stones: colour, bumps, and how wet
function stones(seed, size = 512, n = 7) {
  const rng = createRng(seed);
  const pts = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) pts.push([(x + 0.5 + (y % 2) * 0.5 + rng.range(-0.28, 0.28)) / n, (y + 0.5 + rng.range(-0.25, 0.25)) / n, rng.range(0.55, 1), rng.range(-0.1, 0.1)]);
  const noise = Array.from({ length: 64 * 64 }, () => rng.next());
  const val = (x, y, f) => {
    const u = ((x * f) % 1 + 1) % 1 * 64;
    const v = ((y * f) % 1 + 1) % 1 * 64;
    const i = u | 0;
    const j = v | 0;
    const a = u - i;
    const b = v - j;
    const N = (p, q) => noise[(q & 63) * 64 + (p & 63)];
    return (N(i, j) * (1 - a) + N(i + 1, j) * a) * (1 - b) + (N(i, j + 1) * (1 - a) + N(i + 1, j + 1) * a) * b;
  };
  const H = new Float32Array(size * size);
  const C = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size;
    const v = y / size;
    let a = 9;
    let b = 9;
    let c = null;
    for (const p of pts) {
      let dx = Math.abs(u - (p[0] % 1));
      let dy = Math.abs(v - p[1]);
      if (dx > 0.5) dx = 1 - dx;
      if (dy > 0.5) dy = 1 - dy;
      const d = Math.hypot(dx, dy * 1.15);
      if (d < a) (b = a), (a = d), (c = p);
      else if (d < b) b = d;
    }
    const e = Math.min(1, ((b - a) * n) / 0.34);
    const k = val(u, v, 1) * 0.5 + val(u, v, 2) * 0.3 + val(u, v, 4) * 0.2;
    H[y * size + x] = e ** 0.5 * (0.75 + c[3]) + k * 0.3;
    C[y * size + x] = (0.28 + 0.72 * Math.min(1, e * 1.6)) * c[2] * (0.6 + k * 0.75);
  }
  const make = (f) => {
    const d = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [r, g, b] = f(x, y);
      d.set([r * 255, g * 255, b * 255, 255].map((q) => Math.max(0, Math.min(255, q))), (y * size + x) * 4);
    }
    const t = new THREE.DataTexture(d, size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const h = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  const map = make((x, y) => [C[y * size + x], C[y * size + x], C[y * size + x]]);
  map.colorSpace = THREE.SRGBColorSpace;
  return {
    map,
    bump: make((x, y) => {
      const v = new THREE.Vector3((h(x - 1, y) - h(x + 1, y)) * 2.6, (h(x, y - 1) - h(x, y + 1)) * 2.6, 1).normalize();
      return [v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, v.z * 0.5 + 0.5];
    }),
    low: make((x, y) => [H[y * size + x], H[y * size + x], H[y * size + x]]),
  };
}

// whatever stands between the camera and you becomes a sieve
const SEE_HEAD = 'uniform vec3 uYou;';
const SEE = `{float z_=vViewPosition.z;if(z_<uYou.z-.8){float d_=length((-vViewPosition.xy*(uYou.z/max(z_,.1))-uYou.xy)*vec2(1.,.75));
if(d_<2.6&&mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y)*2.,4.)>=(d_<1.9?.5:2.))discard;}}`;

let kit = null;
function shared() {
  if (kit) return kit;
  const t = stones(11);
  const wall = stones(5, 256, 4);
  for (const k in wall) wall[k].repeat.set(1, 1);
  kit = { t, wall };
  return kit;
}

const SKY_VS = 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}';
const SKY_FS = `varying vec3 d;uniform vec3 zen,hor,ring,fogc;uniform float uT,hot;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fb(vec2 p){return n(p)*.5+n(p*2.1+3.)*.27+n(p*4.3+7.)*.15+n(p*8.9)*.08;}
void main(){vec3 v=normalize(d);float y=v.y;vec3 c=mix(hor,zen,smoothstep(0.,.55,y));
vec2 q=v.xz/(abs(y)+.16);float cl=fb(q*1.1+uT*.012);float cl2=fb(q*2.3-uT*.02+cl);
vec3 s=normalize(vec3(.05,.47,-1.));float a=acos(clamp(dot(v,s),-1.,1.));float R=.115;
float an=atan(dot(v,normalize(cross(s,vec3(0,1,0)))),v.y-s.y);
float ray=.55+.45*n(vec2(an*5.,uT*.1))+.35*n(vec2(an*17.,3.-uT*.17));
float cor=exp(-max(0.,a-R)*9.)*ray+exp(-max(0.,a-R)*2.6)*.35;
c+=ring*cor*(.55+hot*.5);
float cloud=smoothstep(.42,.78,cl*.65+cl2*.45);
c=mix(c,mix(zen*.55,hor*.9,cl2)+ring*cor*.4,cloud*.8);
c+=vec3(step(.9975,h(floor(v.xy*260.)))*.5*smoothstep(.25,.6,y))*(1.-cloud);
float disc=smoothstep(R,R-.004,a);c=mix(c,vec3(.004,.003,.008),disc);
c+=ring*smoothstep(.006,0.,abs(a-R))*2.6*(.5+.5*ray);
c=mix(fogc,c,smoothstep(-.02,.2,y));gl_FragColor=vec4(c,1.);}`;

const MIST_VS = 'varying vec2 u;varying float z;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);z=-p.z;gl_Position=projectionMatrix*p;}';
export function buildWorld(scene, run, look, fine) {
  const l = LOOKS[look];
  const g = new THREE.Group();
  const rng = createRng(run.seed + run.land * 77 + run.room * 5 + 1);
  const { solid } = layout(run);
  const k = shared();
  const mats = [];
  const keep = (m) => (mats.push(m), m);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), keep(new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, uniforms: { zen: { value: new THREE.Color(l.zen) }, hor: { value: new THREE.Color(l.hor) }, ring: { value: new THREE.Color(l.ring) }, fogc: { value: new THREE.Color(l.fog) }, uT: U.uT, hot: { value: 0 } } })));
  sky.renderOrder = -5;
  sky.frustumCulled = false;
  g.add(sky);

  // ---- ground ----
  const gm = keep(new THREE.MeshStandardMaterial({ map: k.t.map, normalMap: k.t.bump, normalScale: new THREE.Vector2(1.1, 1.1), color: l.stone, roughness: 1, metalness: 0 }));
  gm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uT: U.uT, tLow: { value: k.t.low }, uMoss: { value: new THREE.Color(l.moss) }, uWet: { value: l.wet }, uGleam: { value: new THREE.Color(l.ring) }, uLava: { value: l.lava ? 1 : 0 }, uR: { value: R } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 wp;uniform sampler2D tLow;uniform vec3 uMoss,uGleam;uniform float uWet,uLava,uT,uR;float wet_=0.;float crack_=0.;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{float lo=texture2D(tLow,vMapUv).r;float big=n2(wp.xz*.16)*.6+n2(wp.xz*.43+5.)*.4;
diffuseColor.rgb*=mix(.5,1.25,big);diffuseColor.rgb=mix(diffuseColor.rgb,uMoss*(.6+lo*.9),smoothstep(.5,.75,n2(wp.xz*.27+9.)*.7+(1.-lo)*.35)*.75);
wet_=smoothstep(1.-uWet*.75,1.15-uWet*.5,n2(wp.xz*.21+2.)*.75+(1.-lo)*.45);diffuseColor.rgb*=mix(1.,.38,wet_);
float ds=length(wp.xz);diffuseColor.rgb*=1.-smoothstep(uR-1.,uR+9.,ds)*.55;
if(uLava>.5){float q=abs(n2(wp.xz*.33+n2(wp.xz*.9)*.8)-.5);crack_=smoothstep(.022,.0,q)*(.6+.4*sin(uT*1.4+wp.x));diffuseColor.rgb*=1.-smoothstep(.1,.0,q)*.6;}}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.92,.16,wet_);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,wet_*.85));')
      .replace('#include <opaque_fragment>', `{vec3 V_=normalize(vViewPosition);float f_=pow(1.-saturate(dot(normal,V_)),4.);outgoingLight+=uGleam*wet_*f_*.2;
outgoingLight+=vec3(3.2,.7,.12)*crack_;}
#include <opaque_fragment>`);
  };
  gm.customProgramCacheKey = () => 'ground';
  const gg = new THREE.PlaneGeometry(220, 220, 90, 90).rotateX(-Math.PI / 2);
  const gp = gg.attributes.position;
  const gu = gg.attributes.uv;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const z = gp.getZ(i);
    const d = Math.hypot(x, z);
    gu.setXY(i, x / 6, z / 6);
    gp.setY(i, d > R + 3 ? (d - R - 3) * 0.05 * (Math.sin(x * 0.11) + Math.cos(z * 0.13) + 0.6) : 0);
  }
  gg.computeVertexNormals();
  const ground = new THREE.Mesh(gg, gm);
  ground.receiveShadow = true;
  g.add(ground);

  // ---- stone things ----
  const stone = keep(new THREE.MeshStandardMaterial({ map: k.wall.map, normalMap: k.wall.bump, normalScale: new THREE.Vector2(0.9, 0.9), color: new THREE.Color(l.stone).multiplyScalar(1.25), roughness: 0.9 }));
  stone.onBeforeCompile = (s) => {
    s.uniforms.uYou = U.uYou;
    s.uniforms.uMoss = { value: new THREE.Color(l.moss) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
wp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
#else
wp=(modelMatrix*vec4(position,1.)).xyz;
#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SEE_HEAD}varying vec3 wp;uniform vec3 uMoss;`).replace('#include <clipping_planes_fragment>', SEE)
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,uMoss*.8,.6*smoothstep(1.6,0.,wp.y+sin(wp.x*2.+wp.z*3.)*.4));');
  };
  stone.customProgramCacheKey = () => 'stone';
  const box = (w, h, d, x = 0, y = h / 2, z = 0, turn = 0, lean = 0) => {
    const b = new THREE.BoxGeometry(w, h, d, 1, Math.max(1, Math.round(h / 2)), 1);
    const u = b.attributes.uv;
    const n = b.attributes.normal;
    for (let i = 0; i < u.count; i++) {
      const sx = Math.abs(n.getX(i)) > 0.5 ? d : w;
      const sy = Math.abs(n.getY(i)) > 0.5 ? d : h;
      u.setXY(i, (u.getX(i) * sx) / 2.2, (u.getY(i) * sy) / 2.2);
    }
    return b.rotateZ(lean).rotateY(turn).translate(x, y, z);
  };
  const pole = (r0, r1, h, x = 0, y = h / 2, z = 0, n = 8) => {
    const c = new THREE.CylinderGeometry(r0, r1, h, n, Math.max(1, Math.round(h / 2)));
    const u = c.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 3, (u.getY(i) * h) / 2.2);
    return c.translate(x, y, z);
  };
  const even = (q) => {
    for (let i = 0; i < q.attributes.uv.count; i++) q.attributes.uv.setXY(i, q.attributes.position.getX(i) / 2.2, q.attributes.position.getY(i) / 2.2);
    return q;
  };
  const pillar = (h) => mergeGeometries([box(1.7, 0.5, 1.7), pole(0.52, 0.62, h, 0, h / 2, 0), ...[0, 1, 2, 3].map((i) => pole(0.16, 0.16, h, Math.sin(i * 1.571) * 0.58, h / 2, Math.cos(i * 1.571) * 0.58, 5))]);
  const arch = (w, h, n = 7) => {
    // two legs and a pointed top
    const out = [box(0.9, h, 1.1, -w / 2, h / 2), box(0.9, h, 1.1, w / 2, h / 2), box(1.3, 0.35, 1.5, -w / 2, h), box(1.3, 0.35, 1.5, w / 2, h)];
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * 1.05;
      const r = w * 1.0;
      out.push(box((r * 1.05) / n + 0.12, 0.7, 1, 0, 0, 0, 0, s * (a - Math.PI / 2)).translate(s * (w / 2 - r + Math.cos(a) * r), h + 0.2 + Math.sin(a) * r, 0));
    }
    return mergeGeometries(out);
  };
  const o = new THREE.Object3D();
  const many = (geo, mat, list, shadow = true) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      o.position.set(p.x, p.y || 0, p.z);
      o.rotation.set(p.rx || 0, p.turn || 0, p.rz || 0);
      o.scale.set((p.s || 1) * (p.sx || 1), (p.s || 1) * (p.sy || 1), p.s || 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    g.add(m);
    return m;
  };
  const ringOf = (n, r0, r1, f = () => ({})) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU + rng.range(-0.4, 0.4) / n;
    const d = rng.range(r0, r1);
    return { x: Math.sin(a) * d, z: Math.cos(a) * d, turn: a, a, ...f(i, a) };
  });
  const open = (p) => !(p.z < -R + 4 && Math.abs(p.x) < 9); // (the gates stand there)
  // in the way: broken pillars, tombs, statues
  many(pillar(4.2), stone, solid.filter((s) => s.kind === 0).map((s) => ({ ...s, s: s.r, y: -0.1, rz: Math.sin(s.turn) * 0.05 })));
  many(mergeGeometries([box(1.5, 0.35, 2.3), box(1.2, 0.5, 2, 0, 0.55), box(1.35, 0.16, 2.15, 0.05, 0.86, 0, 0.07)]), stone, solid.filter((s) => s.kind === 1).map((s) => ({ ...s, s: s.r * 0.95 })));
  // a mourning statue: robe, folded arms, bowed head
  many(mergeGeometries([box(1.3, 0.7, 1.3), pole(0.26, 0.55, 1.7, 0, 1.5, 0, 9), pole(0.2, 0.34, 0.6, 0, 2.5, 0.04, 9), new THREE.SphereGeometry(0.2, 8, 6).translate(0, 2.88, 0.12), pole(0.05, 0.28, 0.5, 0, 3.02, 0.02, 7)]), stone, solid.filter((s) => s.kind === 2).map((s) => ({ ...s, s: s.r, turn: Math.atan2(-s.x, -s.z) })));

  const dark = keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(l.stone).multiplyScalar(0.28), roughness: 1 }));
  const plain = (a) => mergeGeometries(a.map((q) => (q.index ? q.toNonIndexed() : q)));
  if (look === 'graves') {
    many(mergeGeometries([box(0.9, 1.3, 0.22), even(pole(0.45, 0.45, 0.22, 0, 0, 0, 12).rotateX(Math.PI / 2).translate(0, 1.3, 0))]), stone, ringOf(70, R + 0.6, R + 15, () => ({ rz: rng.range(-0.2, 0.2), rx: rng.range(-0.15, 0.1), s: rng.range(0.7, 1.4), y: -0.1 })).filter(open));
    many(mergeGeometries([box(0.3, 2.4, 0.3), box(1.4, 0.3, 0.3, 0, 1.75)]), stone, ringOf(20, R + 1, R + 14, () => ({ rz: rng.range(-0.25, 0.25), s: rng.range(0.8, 1.5) })).filter(open));
    // a dead tree: every branch splits into thinner, crooked ones
    const parts = [];
    const grow = (at, dir, len, r, n) => {
      const end = at.clone().addScaledVector(dir, len);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      parts.push(new THREE.CylinderGeometry(r * 0.62, r, len * 1.04, n > 2 ? 6 : 4).translate(0, len / 2, 0).applyQuaternion(q).translate(at.x, at.y, at.z));
      if (!n) return;
      for (let i = 0; i < (n > 2 ? 3 : 2); i++) {
        const d = dir.clone().add(new THREE.Vector3(rng.range(-0.95, 0.95), rng.range(-0.25, 0.5), rng.range(-0.95, 0.95))).normalize();
        grow(end, d, len * rng.range(0.6, 0.85), r * 0.6, n - 1);
      }
    };
    grow(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.1, 1, 0.05).normalize(), 2.1, 0.32, 4);
    const tree = plain(parts);
    many(tree, dark, ringOf(26, R + 2.5, R + 22, () => ({ s: rng.range(0.9, 1.9) })).filter(open));
    many(arch(4.4, 4), stone, ringOf(5, R + 4, R + 9, (i, a) => ({ turn: a + rng.range(-0.3, 0.3), s: rng.range(0.9, 1.3) })).filter(open));
  } else if (look === 'cathedral') {
    const n = 15;
    const ring = Array.from({ length: n }, (_, i) => ({ a: ((i + 0.5) / n) * TAU })).map(({ a }) => ({ x: Math.sin(a) * (R + 2.4), z: Math.cos(a) * (R + 2.4), turn: a })).filter((p) => open(p));
    many(arch(6, 7.5), stone, ring);
    many(pillar(15), stone, ring.map((p) => ({ x: Math.sin(p.turn) * (R + 9), z: Math.cos(p.turn) * (R + 9), turn: p.turn, s: 1.3 })));
    // tall windows that glow
    const glass = keep(new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: U.uT },
      vertexShader: 'varying vec2 u;varying float q;void main(){u=uv;q=floor(instanceMatrix[3].x);gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;varying float q;uniform float uT;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
void main(){vec2 p=u*2.-1.;float top=sqrt(max(0.,1.-p.x*p.x*.8));if(p.y>top*1.3-.3)discard;vec2 c=floor(u*vec2(4.,11.));vec2 f=fract(u*vec2(4.,11.));float lead=step(.07,f.x)*step(.07,f.y)*step(f.x,.95);
vec3 k=mix(vec3(.1,.75,.65),vec3(.55,.2,.75),h(c+floor(q+.5)));k=mix(k,vec3(.95,.6,.2),step(.82,h(c*1.7+floor(q+.5))));gl_FragColor=vec4(k*lead*(.5+.2*sin(uT*.5+q)),.9);}`,
    }));
    many(new THREE.PlaneGeometry(3.4, 9), glass, ring.map((p) => ({ x: Math.sin(p.turn) * (R + 8), z: Math.cos(p.turn) * (R + 8), y: 6, turn: p.turn + Math.PI })), false);
    many(mergeGeometries([box(3.2, 0.5, 0.6, 0, 0.6), box(3.2, 1, 0.14, 0, 0.9, 0.3), box(0.2, 0.6, 0.6, -1.3), box(0.2, 0.6, 0.6, 1.3)]), stone, ringOf(12, R - 0.4, R + 1, () => ({ rz: rng.range(-0.1, 0.1), rx: rng.range(-0.2, 0.2) })).filter(open));
  } else {
    const spike = plain([new THREE.ConeGeometry(0.9, 6, 5).translate(0, 2.8, 0), new THREE.ConeGeometry(0.6, 3.6, 5).rotateZ(-0.35).translate(0.9, 1.5, 0.2), new THREE.ConeGeometry(0.5, 2.8, 5).rotateZ(0.4).translate(-0.8, 1.1, -0.2)]);
    many(spike, dark, ringOf(46, R + 1, R + 18, (i, a) => ({ s: rng.range(0.7, 2.3), rz: rng.range(-0.25, 0.25) })).filter(open));
    many(arch(5, 6), stone, ringOf(9, R + 3, R + 6, (i, a) => ({ turn: a, s: rng.range(0.9, 1.25) })).filter(open));
    // swords of those who came before you
    const sword = plain([box(0.1, 1.5, 0.03, 0, 0.7), box(0.42, 0.07, 0.07, 0, 1.45), box(0.05, 0.35, 0.05, 0, 1.65)]);
    many(sword, keep(new THREE.MeshStandardMaterial({ color: '#6a5a58', metalness: 0.85, roughness: 0.45 })), ringOf(40, R - 2.5, R + 7, () => ({ rz: rng.range(-0.4, 0.4), rx: rng.range(-0.3, 0.3), turn: rng.range(0, 6), s: rng.range(0.9, 1.5) })).filter(open));
  }
  // far away: a castle under the black sun, towers in the haze
  const tower = (x, z, w, h) => [new THREE.BoxGeometry(w, h, w).translate(x, h / 2, z), new THREE.ConeGeometry(w * 0.85, h * 0.45, 4).rotateY(0.785).translate(x, h * 1.22, z), ...[-1, 1].map((s) => new THREE.ConeGeometry(w * 0.16, h * 0.2, 4).translate(x + s * w * 0.45, h * 1.08, z + w * 0.45))];
  const far = [];
  for (const [x, w, h] of [[0, 11, 24], [-13, 7, 19], [14, 7, 21], [-24, 6, 14], [26, 7, 16], [-35, 5, 10], [37, 6, 12], [7, 4, 32], [-6, 4, 29], [0, 3, 37], [-46, 5, 13], [48, 5, 11]]) far.push(...tower(x, -118 - Math.abs(x) * 0.3, w, h));
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, TAU);
    const d = rng.range(85, 130);
    if (Math.cos(a) < -0.75) continue;
    far.push(...tower(Math.sin(a) * d, Math.cos(a) * d, rng.range(3, 8), rng.range(8, 30)));
  }
  const fc = new THREE.Color(l.fog).lerp(new THREE.Color(l.zen), 0.42);
  g.add(new THREE.Mesh(plain(far), keep(new THREE.ShaderMaterial({ uniforms: { c: { value: fc }, f: { value: new THREE.Color(l.fog) } }, vertexShader: 'varying float y;void main(){y=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;uniform vec3 c,f;void main(){gl_FragColor=vec4(mix(f,c,smoothstep(0.,26.,y)),1.);}' }))));

  // candles in small crowds
  const wax = [];
  const flames = [];
  const crowd = [...solid.filter((_, i) => i % 2 === 0).map((s) => [s.x, s.z, s.r + 0.3]), ...ringOf(9, R - 0.5, R + 1).map((p) => [p.x, p.z, 0.2])];
  for (const [x, z, r] of crowd) for (let i = 0; i < 6; i++) {
    const a = rng.range(0, TAU);
    const d = r + rng.range(0, 0.5);
    const h = rng.range(0.12, 0.4);
    wax.push({ x: x + Math.sin(a) * d, z: z + Math.cos(a) * d, sy: h / 0.3 });
    flames.push({ x: x + Math.sin(a) * d, y: h + 0.07, z: z + Math.cos(a) * d });
  }
  many(new THREE.CylinderGeometry(0.035, 0.045, 0.3, 5).translate(0, 0.15, 0), keep(new THREE.MeshStandardMaterial({ color: '#b9ac90', roughness: 0.7, emissive: l.fire, emissiveIntensity: 0.25 })), wax, false);
  many(new THREE.OctahedronGeometry(0.04).scale(0.8, 1.9, 0.8), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(l.fire).multiplyScalar(4) })), flames, false);
  // light that lies on the ground under them
  const pool = many(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(l.fire) }, uT: U.uT }, vertexShader: 'varying vec2 u;varying float q;void main(){u=uv*2.-1.;q=instanceMatrix[3].x;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;varying float q;uniform vec3 c;uniform float uT;void main(){float r=length(u);float a=pow(max(0.,1.-r),2.2)*(.3+.04*sin(uT*9.+q)+.03*sin(uT*17.+q*3.));gl_FragColor=vec4(c*a,1.);}' })), crowd.map(([x, z]) => ({ x, z, y: 0.05, s: 6 })), false);
  pool.receiveShadow = false;
  // shafts of light from the black sun, and mist that drifts
  if (fine > 0) {
    const ray = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(l.ring) }, uT: U.uT }, vertexShader: MIST_VS, fragmentShader: 'varying vec2 u;varying float z;uniform vec3 c;uniform float uT;void main(){float a=smoothstep(0.,.5,u.x)*smoothstep(1.,.5,u.x)*smoothstep(0.,.25,u.y)*smoothstep(1.,.6,u.y);a*=.075*(.7+.3*sin(uT*.4+u.x*9.))*smoothstep(3.,12.,z);gl_FragColor=vec4(c*a,1.);}' }));
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(rng.range(3, 6), 34), ray);
      m.position.set(rng.range(-16, 16), 13, rng.range(-18, 4));
      m.rotation.set(0.5, rng.range(-0.2, 0.2), rng.range(-0.15, 0.15));
      g.add(m);
    }
  }
  const mist = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(l.mist) }, uT: U.uT }, vertexShader: MIST_VS, fragmentShader: `varying vec2 u;varying float z;uniform vec3 c;uniform float uT;float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float q=n(u*vec2(9.,2.)+vec2(uT*.06,0.))*.6+n(u*vec2(21.,4.)-vec2(uT*.09,0.))*.4;float a=smoothstep(.25,.85,q)*smoothstep(0.,.1,u.y)*smoothstep(1.,.3,u.y)*smoothstep(0.,.12,u.x)*smoothstep(1.,.88,u.x)*.5*smoothstep(4.,11.,z);gl_FragColor=vec4(c,a);}` }));
  for (let i = 0; i < (fine > 0 ? 7 : 3); i++) {
    const a = (i / (fine > 0 ? 7 : 3)) * TAU + 0.5;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 4.5), mist);
    m.position.set(Math.sin(a) * (R + 1.5), 1.7, Math.cos(a) * (R + 1.5));
    m.rotation.y = a;
    g.add(m);
  }
  // ---- gates ----
  const doors = [0, 1].map((i) => {
    const d = new THREE.Group();
    const a = new THREE.Mesh(arch(3.4, 3.4), stone);
    a.castShadow = true;
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.6), keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: U.uT, c: { value: new THREE.Color() }, on: { value: 0 } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;uniform float uT,on;uniform vec3 c;float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float q=n(u*vec2(4.,3.)+vec2(0.,uT*.5))*.5+n(u*vec2(9.,5.)-vec2(uT*.3,uT*.9))*.5;float top=1.-abs(u.x-.5)*1.3;float e=smoothstep(top,top-.12,u.y);vec3 k=mix(c*.25,c*1.9,q*q)+c*pow(abs(u.x-.5)*2.,4.)*.8;gl_FragColor=vec4(k,e*on*(.55+.45*q));}`,
    })));
    veil.position.y = 2.7;
    d.add(a, veil);
    d.veil = veil.material.uniforms;
    d.position.set(i ? 5 : -5, 0, -R - 0.6);
    g.add(d);
    return d;
  });
  const single = !!(run.room >= 4);
  doors[1].visible = !single;
  if (single) doors[0].position.x = 0;
  scene.add(g);
  return {
    l, solid, sky, doors,
    open(gates, t) {
      gates.forEach((q, i) => {
        doors[i].veil.on.value = Math.min(1, t);
        doors[i].veil.c.value.set(GATES[q.gate]?.color || (q.gate === 'great' ? '#ffd9a0' : '#ffffff'));
      });
    },
    dispose() {
      g.removeFromParent();
      g.traverse((m) => {
        m.geometry?.dispose();
        m.isInstancedMesh && m.dispose();
      });
      for (const m of mats) m.dispose();
    },
  };
}
