// Dust, sparks, rings and the marks on the floor. Everything is made once and used again.
import * as THREE from 'three';

function points(max, blending) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 4);
  const size = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending, defines: { HOT: blending === THREE.AdditiveBlending ? '2.2' : '0.7' },
    uniforms: { k: { value: 600 } },
    vertexShader: 'attribute float size;attribute vec4 color;varying vec4 c;uniform float k;void main(){c=color;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=size*k/max(.1,-p.z);}',
    fragmentShader: 'varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.1,d);if(a<.01)discard;gl_FragColor=vec4(c.rgb*HOT,c.a*a);}',
  });
  const mesh = new THREE.Points(geo, mat);
  mesh.frustumCulled = false;
  const list = Array.from({ length: max }, () => ({ life: 0 }));
  let at = 0;
  const c = new THREE.Color();
  return {
    mesh, mat,
    add(x, y, z, vx, vy, vz, o) {
      const p = list[at];
      at = (at + 1) % max;
      c.set(o.color);
      Object.assign(p, { x, y, z, vx, vy, vz, life: o.life, max: o.life, size: o.size, grow: o.grow || 0, g: o.g || 0, drag: o.drag || 0, a: o.a ?? 1, w: o.wander || 0, r: c.r, gg: c.g, b: c.b });
    },
    tick(dt) {
      for (let i = 0; i < max; i++) {
        const p = list[i];
        if (p.life <= 0) {
          size[i] = 0;
          col[i * 4 + 3] = 0;
          continue;
        }
        p.life -= dt;
        const f = Math.exp(-p.drag * dt);
        p.vx *= f;
        p.vz *= f;
        p.vy = p.vy * f - p.g * dt;
        if (p.w) {
          p.vx += Math.sin(p.y * 1.7 + p.z * 0.9 + p.life * 1.3) * p.w * dt;
          p.vz += Math.cos(p.x * 1.1 + p.y * 1.4 - p.life) * p.w * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.06) {
          p.y = 0.06;
          p.vy *= -0.3;
        }
        p.size += p.grow * dt;
        const k = Math.max(0, p.life / p.max);
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.y;
        pos[i * 3 + 2] = p.z;
        col[i * 4] = p.r;
        col[i * 4 + 1] = p.gg;
        col[i * 4 + 2] = p.b;
        col[i * 4 + 3] = p.a * Math.min(1, k * 1.6);
        size[i] = p.size;
      }
      for (const n of ['position', 'color', 'size']) geo.attributes[n].needsUpdate = true;
    },
  };
}
// A flat mark on the floor: an arc, a cone or a disc, that fills while you wind up.
const MARK_FRAG = `varying vec2 u;uniform float half_,fill,disc,alpha;uniform vec3 col;
void main(){float r=length(u);if(r>1.)discard;float an=abs(atan(u.x,u.y));float e=1.;
if(disc<.5){if(an>half_)discard;e=smoothstep(0.,.05,(half_-an)*r);}
float edge=smoothstep(.95,.985,r)+(1.-e);float body=.16+.34*step(r,fill)*smoothstep(0.,1.,r/max(fill,.01));
float a=clamp(max(edge*.9,body),0.,1.)*alpha;gl_FragColor=vec4(col,a);}`;
const RING_FRAG = `varying vec2 u;uniform float t;uniform vec3 col;void main(){float r=length(u);float w=.16*(1.-t)+.02;float a=smoothstep(w,0.,abs(r-t*.95))*(1.-t);if(a<.01)discard;gl_FragColor=vec4(col,a);}`;
const CRACK_FRAG = `varying vec2 u;uniform float t;float h(float n){return fract(sin(n)*4375.5);}
void main(){float r=length(u);float an=atan(u.y,u.x)/6.2832+.5;float n=11.;float i=floor(an*n);float f=fract(an*n)-.5+(h(i)-.5)*.5*sin(r*9.+i)*r;
float a=smoothstep(.09*(1.-r)+.012,.0,abs(f)*r)*step(r,.55+.45*h(i+3.));a=max(a,smoothstep(.28,.1,r)*.7);a*=t;if(a<.02)discard;gl_FragColor=vec4(.02,.03,.06,a*.9);}`;
const SLASH_FRAG = `varying vec2 u;uniform float t,half_,dir;uniform vec3 col;void main(){float r=length(u);float an=atan(u.x,u.y)*dir;float p=(an+half_)/(2.*half_);if(p<0.||p>1.)discard;
float head=t*1.35;float tail=head-.55;float a=smoothstep(tail,head,p)*step(p,head);a*=smoothstep(.42,.8,r)*smoothstep(1.,.93,r);a*=1.-smoothstep(.7,1.,t);if(a<.01)discard;gl_FragColor=vec4(mix(col,vec3(1.),smoothstep(.8,.96,r)),a);}`;
const VERT = 'varying vec2 u;void main(){u=vec2(position.x,-position.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const flat = (frag, uniforms, add = true) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  m.frustumCulled = false;
  const g = new THREE.Group();
  g.add(m);
  g.m = m;
  g.u = uniforms;
  return g;
};

export function createFx(scene) {
  const glow = points(1400, THREE.AdditiveBlending);
  const dust = points(500, THREE.NormalBlending);
  scene.add(dust.mesh, glow.mesh);
  // (sixteen marks: everyone who lifts their arms shows where it will land)
  const marks = Array.from({ length: 16 }, () => flat(MARK_FRAG, { half_: { value: 1 }, fill: { value: 0 }, disc: { value: 0 }, alpha: { value: 1 }, col: { value: new THREE.Color('#5fd2ff') } }));
  scene.add(...marks);
  let used = 0;
  const rings = Array.from({ length: 5 }, () => flat(RING_FRAG, { t: { value: 0 }, col: { value: new THREE.Color() } }));
  const cracks = Array.from({ length: 5 }, () => flat(CRACK_FRAG, { t: { value: 0 } }, false));
  const slashes = Array.from({ length: 3 }, () => flat(SLASH_FRAG, { t: { value: 0 }, half_: { value: 1 }, dir: { value: 1 }, col: { value: new THREE.Color('#58c8ff') } }));
  scene.add(...rings, ...cracks, ...slashes);
  const live = [];
  let ri = 0;
  let ci = 0;
  let si = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const fx = {
    glow, dust,
    ring(x, z, r, color, time = 0.5, y = 0.12) {
      const g = rings[ri++ % rings.length];
      g.position.set(x, y, z);
      g.scale.setScalar(r);
      g.u.col.value.set(color);
      g.m.visible = true;
      live.push({ g, t: 0, time, set: (k) => (g.u.t.value = k) });
    },
    crack(x, z, r) {
      const g = cracks[ci++ % cracks.length];
      g.position.set(x, 0.09, z);
      g.scale.setScalar(r);
      g.rotation.y = Math.random() * 6;
      g.m.visible = true;
      live.push({ g, t: 0, time: 6, set: (k) => (g.u.t.value = Math.min(1, (1 - k) * 2.5)) });
    },
    slash(x, z, yaw, r, half, dir) {
      const g = slashes[si++ % slashes.length];
      g.position.set(x, 1.25, z);
      g.rotation.y = yaw;
      g.scale.setScalar(r);
      g.u.half_.value = half;
      g.u.dir.value = dir;
      g.m.visible = true;
      live.push({ g, t: 0, time: 0.3, set: (k) => (g.u.t.value = k) });
    },
    burst(x, y, z, n, o) {
      const pool = o.dust ? dust : glow;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283;
        const s = rnd(0.3, 1) * o.speed;
        pool.add(x + rnd(-1, 1) * (o.wide || 0), y, z + rnd(-1, 1) * (o.wide || 0), Math.sin(a) * s, rnd(0.2, 1) * (o.up ?? o.speed), Math.cos(a) * s, { ...o, size: o.size * rnd(0.6, 1.3), life: o.life * rnd(0.6, 1.2) });
      }
    },
    beginMarks() {
      for (const m of marks) m.m.visible = false;
      used = 0;
    },
    showMark(s, fill, color, alpha) {
      const mark = marks[used++];
      if (!mark) return;
      mark.m.visible = true;
      mark.position.set(s.x, 0.1 + used * 0.004, s.z);
      mark.rotation.y = s.yaw || 0;
      mark.scale.setScalar(s.r);
      mark.u.disc.value = s.half ? 0 : 1;
      mark.u.half_.value = s.half || 1;
      mark.u.fill.value = fill;
      mark.u.alpha.value = alpha;
      mark.u.col.value.set(color);
    },
    clear() {
      for (const l of live.splice(0)) l.g.m.visible = false;
    },
    tick(dt) {
      glow.tick(dt);
      dust.tick(dt);
      for (let i = live.length - 1; i >= 0; i--) {
        const l = live[i];
        l.t += dt;
        const k = Math.min(1, l.t / l.time);
        l.set(k);
        if (k >= 1) {
          l.g.m.visible = false;
          live.splice(i, 1);
        }
      }
    },
  };
  return fx;
}
