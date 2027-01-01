// What surfaces are made of: noise for relief and roughness, wet stone with a mirror, bodies with a rim of light.
import * as THREE from 'three';

// One tiling noise picture: r,g the slope (normal map), b the roughness, a the height.
function noiseTexture(size = 256) {
  const grid = {};
  const lattice = (n) => (grid[n] ||= Float32Array.from({ length: n * n }, (_, i) => {
    const s = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }));
  const h = new Float32Array(size * size);
  for (const [n, a] of [[4, 0.42], [8, 0.26], [16, 0.16], [32, 0.1], [64, 0.06]]) {
    const g = lattice(n);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * n;
      const v = (y / size) * n;
      const i = Math.floor(u);
      const k = Math.floor(v);
      const s = (u - i) ** 2 * (3 - 2 * (u - i));
      const t = (v - k) ** 2 * (3 - 2 * (v - k));
      const at = (p, q) => g[(p % n) + (q % n) * n];
      h[x + y * size] += a * ((at(i, k) * (1 - s) + at(i + 1, k) * s) * (1 - t) + (at(i, k + 1) * (1 - s) + at(i + 1, k + 1) * s) * t);
    }
  }
  const d = new Uint8Array(size * size * 4);
  const at = (x, y) => h[((x + size) % size) + ((y + size) % size) * size];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (x + y * size) * 4;
    d[i] = Math.max(0, Math.min(255, 128 + (at(x - 1, y) - at(x + 1, y)) * 1900));
    d[i + 1] = Math.max(0, Math.min(255, 128 + (at(x, y - 1) - at(x, y + 1)) * 1900));
    d[i + 2] = at(x * 3, y * 3) * 255;
    d[i + 3] = Math.max(0, Math.min(255, (at(x, y) - 0.5) * 1.9 * 255 + 128));
  }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
export const BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
BLACK.needsUpdate = true;
// where the moon comes through the broken roof: x, z, radius
export const POOLS = [[-6, -13, 3], [7, 4, 3.4], [-17.5, 9, 2.8], [17, -21, 2.6], [-3, 23, 3]];
export const U = {
  uT: { value: 0 },
  uN: { value: noiseTexture() },
  uR: { value: BLACK }, // the hall seen in the wet floor
  uRM: { value: new THREE.Matrix4() },
  uRef: { value: 1 },
  uPool: { value: POOLS.map((p) => new THREE.Vector3(...p)) },
};

const WORLD_V = `
vec4 wq=vec4(transformed,1.);vec3 wn=objectNormal;
#ifdef USE_INSTANCING
wq=instanceMatrix*wq;wn=mat3(instanceMatrix)*wn;
#endif
vW=(modelMatrix*wq).xyz;vWN=normalize(mat3(modelMatrix)*wn);`;
export const CAUSTIC = `
float caustic(vec2 q,float t){vec2 p=mod(q*6.2832,6.2832)-250.;vec2 i=p;float c=1.;
for(int n=0;n<4;n++){float k=t*(1.-3.5/float(n+1));i=p+vec2(cos(k-i.x)+sin(k+i.y),sin(k-i.y)+cos(k+i.x));c+=1./length(vec2(p.x/(sin(i.x+k)/.005),p.y/(cos(i.y+k)/.005)));}
c=1.17-pow(c/4.,1.4);return min(1.5,pow(abs(c),8.));}`;

// Stone: relief and roughness from noise, moss, puddles that mirror the hall, light that dances off the water.
// (LOW: the plain kind for telephones: one look at the noise instead of five, no water)
export const STONES = new Set();
export function stone(mat, { water = true } = {}) {
  STONES.add(mat);
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW,vWN;').replace('#include <project_vertex>', `#include <project_vertex>${WORLD_V}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vW,vWN;uniform float uT,uRef;uniform sampler2D uN,uR;uniform mat4 uRM;uniform vec3 uPool[${POOLS.length}];${CAUSTIC}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef LOW
vec3 an=abs(vWN);vec2 sp=an.y>.6?vW.xz:an.x>.6?vW.zy:vW.xy;vec4 n1=texture2D(uN,sp*.31);
vec3 dc=diffuseColor.rgb;float golden=smoothstep(.22,.4,dc.r-dc.b)*smoothstep(.12,.25,dc.g)*step(dc.b,.2);
diffuseColor.rgb*=mix(1.,.6+.75*n1.a,.75*(1.-golden));
#else
vec3 an=abs(vWN);vec3 T_=vec3(1.,0.,0.),B_=vec3(0.,1.,0.);vec2 sp=vW.xy;
if(an.y>.6){sp=vW.xz;B_=vec3(0.,0.,1.);}else if(an.x>.6){sp=vW.zy;T_=vec3(0.,0.,1.);}
vec4 n1=texture2D(uN,sp*.21),n2=texture2D(uN,sp*.83+.37),lo=texture2D(uN,vW.xz*.021+.13);
vec3 dc=diffuseColor.rgb;float sat=max(dc.r,max(dc.g,dc.b))-min(dc.r,min(dc.g,dc.b));
float grey=1.-smoothstep(.12,.26,sat);
float golden=smoothstep(.22,.4,dc.r-dc.b)*smoothstep(.12,.25,dc.g)*step(dc.b,.2);
float side=smoothstep(14.,21.,abs(vW.x));
float ground=smoothstep(.75,.95,vWN.y)*step(vW.y,.14)*${water ? '1.' : '0.'};
float wet=ground*smoothstep(.62,.7,lo.a*.8+side*.27+(n1.a-.5)*.1);
float damp=ground*smoothstep(.35,.7,lo.a+side*.3);
diffuseColor.rgb*=mix(1.,.62+.62*n1.a*(.6+.8*n2.a),.75*(1.-golden));
float moss=grey*(1.-wet)*smoothstep(.6,.78,texture2D(uN,sp*.057).a*.7+n2.a*.22+side*.12+smoothstep(2.6,.1,vW.y)*.12*step(an.y,.6));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.135,.035)*(.6+1.1*n2.a),moss*.85);
diffuseColor.rgb*=1.-.35*damp;
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.22,.42,.46)+vec3(.0,.012,.016),wet);
#endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
#ifdef LOW
roughnessFactor=mix(.6+.36*n1.b,.35,golden);
#else
roughnessFactor=mix(.62+.36*n1.b,.96,moss);roughnessFactor=mix(roughnessFactor,.42,damp*.7);roughnessFactor=mix(roughnessFactor,.07,wet);roughnessFactor=mix(roughnessFactor,.3,golden);
#endif`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor=mix(metalnessFactor,.75,golden);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifndef LOW
vec2 dn=((n1.rg-.5)*.75+(n2.rg-.5)*.6)*(1.-.8*golden);
vec2 rip=(texture2D(uN,vW.xz*.11+uT*vec2(.013,.009)).rg+texture2D(uN,vW.zx*.17-uT*vec2(.011,.015)).gr-1.);
dn=mix(dn,rip*.3,wet);
normal=normalize(normal+mat3(viewMatrix)*(T_*dn.x+B_*dn.y));
#endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifndef LOW
if(side>.01){float c1=${water ? 'caustic(sp*.16+rip0(sp),uT*.55)' : '0.'};
totalEmissiveRadiance+=diffuseColor.rgb*vec3(.35,.95,1.)*c1*side*(wet*1.6+(1.-ground)*step(an.y,.6)*smoothstep(5.,.4,vW.y)*.9);}
#endif
for(int i=0;i<${POOLS.length};i++){float r=length(vW.xz-uPool[i].xy-vec2(.34,.3)*vW.y)/uPool[i].z;totalEmissiveRadiance+=diffuseColor.rgb*vec3(.55,.75,1.25)*(1.-smoothstep(.55,1.15,r+(n1.a-.5)*.3))*1.1*max(0.,vWN.y);}`)
      .replace('void main() {', 'vec2 rip0(vec2 p){return (texture2D(uN,p*.05+uT*.006).rg-.5)*.25;}\nvoid main() {')
      .replace('#include <opaque_fragment>', `
#ifndef LOW
if(damp>.01){vec4 rc=uRM*vec4(vW.x,.1,vW.z,1.);vec2 ru=rc.xy/rc.w+dn*mix(.05,.1,wet);
vec3 mir=textureLod(uR,ru,mix(3.2,.6,wet)).rgb;float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),4.);
outgoingLight+=mir*uRef*mix(damp*(.07+.35*fr),.42+.58*fr,wet);}
#endif
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `stone${water}`;
  return mat;
}

// Bodies, bone, leaves: a rim of light at the edge, and light that shines a little through.
export function flesh(mat, { rim = '#7fa8ff', rimK = 0.55, through = 0.5, wind = 0, up = false } = {}) {
  const own = { uRim: { value: new THREE.Color(rim).multiplyScalar(rimK) }, uThrough: { value: through } };
  mat.userData.rim = own.uRim;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own, { uT: U.uT });
    if (wind) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 at=instanceMatrix[3].xyz;float sw=sin(uT*1.3+at.x*.7+at.z*.9)+.5*sin(uT*2.9+at.x*2.1+at.y*3.);
transformed.x+=sw*${wind.toFixed(3)}*position.y;transformed.z+=sw*${(wind * 0.6).toFixed(3)}*position.y;
#endif`);
    }
    // grass takes its light from above, whichever side you see
    if (up) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.)+normal*.25);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;uniform float uThrough;').replace('#include <opaque_fragment>', `
{vec3 V_=normalize(vViewPosition);float f_=pow(1.-saturate(dot(normal,V_)),3.);
outgoingLight+=uRim*f_*(.35+.65*saturate(normal.y*.7+.4));
#if NUM_DIR_LIGHTS > 0
vec3 L_=directionalLights[0].direction;float wr=saturate((dot(normal,L_)+.65)/1.65);
float bk=pow(saturate(dot(V_,-normalize(L_+normal*.45))),3.);
outgoingLight+=diffuseColor.rgb*vec3(1.,.72,.6)*directionalLights[0].color*uThrough*(wr*wr*.14+bk*.5);
#endif
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `flesh${wind}${up}`;
  return mat;
}

// What shiny things mirror: a dark blue room with warm fires on both sides.
export function makeEnvironment(renderer) {
  const s = new THREE.Scene();
  const add = (geo, color, k, x, y, z) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    s.add(m);
  };
  add(new THREE.SphereGeometry(20, 24, 12), '#26345f', 0.55, 0, 0, 0);
  add(new THREE.CylinderGeometry(19, 19, 9, 24, 1, true), '#3a2a35', 0.7, 0, -6, 0);
  for (const x of [-9, 9]) for (const z of [-8, 0, 8]) add(new THREE.SphereGeometry(0.9, 10, 8), '#ff9a4a', 16, x, 2, z);
  add(new THREE.BoxGeometry(6, 0.2, 6), '#a9c4ff', 4, 2, 13, 2);
  const g = new THREE.PMREMGenerator(renderer);
  const t = g.fromScene(s, 0.03).texture;
  g.dispose();
  return t;
}
