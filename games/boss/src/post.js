// After the drawing: mirror in the floor, soft dark corners (AO), fog lit by the torches, depth of field, bloom,
// ACES film tones and colour grading. All in linear light (half float) until the last pass.
import * as THREE from 'three';
import { BLACK, U } from './surface.js';

// ao: samples; mirror: part of the screen's size; every: how many frames between mirrors; ratio: most pixels per point
export const PICTURE = {
  best: { ao: 14, mirror: 0.5, every: 1, dof: 1, ratio: 1.5, msaa: 4, shadow: 4096, glass: true, plants: 1, bloom: 6 },
  good: { ao: 8, mirror: 0.33, every: 2, dof: 1, ratio: 1.15, msaa: 4, shadow: 2048, glass: false, plants: 0.75, bloom: 5 },
  fast: { ao: 0, mirror: 0, every: 1, dof: 0, ratio: 0.85, msaa: 0, shadow: 1024, glass: false, plants: 0.45, bloom: 4 },
  // for telephones: no shadows, no fog pass, three lamps, plain stone, a drawing straight to the last pass
  phone: { lite: true, ao: 0, mirror: 0, every: 1, dof: 0, ratio: 1.25, msaa: 2, shadow: 0, glass: false, plants: 0.2, bloom: 3 },
};
const VS = 'varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const HEAD = 'precision highp float;varying vec2 u;\n';
const POS = `uniform sampler2D tD;uniform mat4 iP;vec3 at(vec2 q){vec4 p=iP*vec4(vec3(q,texture2D(tD,q).r)*2.-1.,1.);return p.xyz/p.w;}`;

export function createPost(renderer, scene, camera, torches) {
  const tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
  tri.frustumCulled = false;
  const flat = new THREE.Scene();
  flat.add(tri);
  const eye = new THREE.Camera();
  const shader = (fragmentShader, uniforms, more = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: HEAD + fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more });
  const draw = (mat, target) => {
    tri.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(flat, eye);
  };
  const half = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const V = (n) => ({ value: n });
  const P = { tD: V(null), iP: V(new THREE.Matrix4()), px: V(new THREE.Vector2()) };
  const airK = V(1);
  const air = shader(`${POS}uniform mat4 pP,iV;uniform vec2 px;uniform float uT,k;uniform sampler2D uN;uniform vec3 L[${torches.length + 1}];
void main(){vec3 p=at(u);float dist=length(p);float ao=1.;
#if AO > 0
if(dist<70.){vec3 r1=at(u+vec2(px.x,0.))-p,r2=p-at(u-vec2(px.x,0.)),u1=at(u+vec2(0.,px.y))-p,u2=p-at(u-vec2(0.,px.y));
vec3 n=normalize(cross(abs(r1.z)<abs(r2.z)?r1:r2,abs(u1.z)<abs(u2.z)?u1:u2));
float a0=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));float o=0.;float R=1.15;
float sc=R*pP[1][1]*.5/max(1.,-p.z);
for(int i=0;i<AO;i++){float f=(float(i)+.5)/float(AO);float a=a0+f*15.7;vec2 q=u+vec2(cos(a)*(px.x/px.y),sin(a))*sc*f;
vec3 v=at(q)-p;float d2=dot(v,v);o+=max(0.,dot(v,n)-.035-.0016*dist)/(d2+.06)*max(0.,1.-d2/(R*R));}
ao=clamp(1.-o*2.1/float(AO),0.,1.);ao*=ao;}
#endif
// fog: thin air that the fires light up, and a low mist that drifts
vec3 o=iV[3].xyz;vec3 w=(iV*vec4(p,1.)).xyz;dist=min(dist,60.);vec3 d=normalize(w-o);vec3 c=vec3(0.);
for(int i=0;i<${torches.length + 1};i++){vec3 q=o-L[i];float b=dot(q,d);float h=sqrt(max(.09,dot(q,q)-b*b));float s=(atan((dist+b)/h)-atan(b/h))/h;
c+=(i==${torches.length}?vec3(.18,.5,1.)*.09:vec3(1.,.42,.14)*.05)*s*smoothstep(7.,1.,h);}
float m=0.;float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.00584,.06711))));
for(int i=0;i<7;i++){vec3 q=o+d*dist*(float(i)+j)/7.;float n=texture2D(uN,q.xz*.028+uT*vec2(.004,.0025)).a*texture2D(uN,q.zx*.061-uT*vec2(.005,.003)).a;m+=exp(-max(0.,q.y)*1.15)*smoothstep(.12,.62,n);}
c+=vec3(.16,.24,.42)*m*dist/7.*.1;gl_FragColor=vec4(c*k,mix(1.,ao,min(1.,k+.4)));}`, {
    ...P, pP: V(new THREE.Matrix4()), iV: V(new THREE.Matrix4()), uT: U.uT, uN: U.uN, k: airK, L: V([...torches, new THREE.Vector3(0, 5.4, -27)]),
  }, { defines: { AO: 14 } });
  const blur = shader(`${POS}uniform sampler2D t;uniform vec2 px;void main(){float z=at(u).z;vec4 s=vec4(0.);float w=0.;
for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 q=u+(vec2(x,y)+.5)*px;float k=1./(.02+abs(at(q).z-z)*(4./max(1.,-z*.1)));s+=texture2D(t,q)*k;w+=k;}gl_FragColor=s/w;}`, { ...P, t: V(null) });
  const down = shader(`uniform sampler2D t;uniform vec2 px;uniform float first;void main(){vec3 c=vec3(0.);
for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 s=min(texture2D(t,u+vec2(x,y)*px).rgb,vec3(24.));float l=max(s.r,max(s.g,s.b));if(first>.5)s*=smoothstep(.75,1.9,l)/(1.+l*.06);c+=s*(x==0?2.:1.)*(y==0?2.:1.);}
gl_FragColor=vec4(c/16.,1.);}`, { t: V(null), px: V(new THREE.Vector2()), first: V(0) });
  const up = shader(`uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture2D(t,u).rgb*4.;
for(int i=0;i<4;i++){vec2 a=vec2(i<2?1.:-1.,i%2==0?1.:-1.);c+=texture2D(t,u+a*px).rgb*2.+texture2D(t,u+vec2(a.x,0.)*px*float(i%2)+vec2(0.,a.y)*px*float(1-i%2)).rgb;}
gl_FragColor=vec4(c/16.*.85,1.);}`, { t: V(null), px: V(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const last = shader(`
#ifdef LITE
#define at(q) vec3(0.)
uniform sampler2D tD;
#else
${POS}
#endif
uniform sampler2D tC,tA,tB;uniform vec2 px;uniform float focus,dof,uT,plain,bloomK;
float coc(float z){float d=-z;return dof*(smoothstep(focus+9.,focus+42.,d)*.0042+smoothstep(focus*.42,focus*.12,d)*.005);}
vec3 aces(vec3 c){c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);
return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
void main(){vec3 c=texture2D(tC,u).rgb;float z=at(u).z;
if(dof>0.){float r=coc(z);if(r>.0006){vec3 s=c;float w=1.;float asp=px.y/px.x;for(int i=1;i<22;i++){float f=sqrt(float(i)/22.);float a=float(i)*2.39996;vec2 q=u+vec2(cos(a)/asp,sin(a))*r*f;float k=smoothstep(0.,1.,coc(at(q).z)/(r*f));vec3 t=min(texture2D(tC,q).rgb,vec3(9.));s+=t*k;w+=k;}c=s/w;}}
#ifndef LITE
vec4 a=texture2D(tA,u);c=c*mix(vec3(.05,.045,.08),vec3(1.),a.a)+a.rgb;
#endif

c+=texture2D(tB,u).rgb*bloomK;
c=aces(c*1.18);
float l=dot(c,vec3(.2126,.7152,.0722));
c=mix(vec3(l),c,1.14);
c+=mix(vec3(-.012,.004,.022),vec3(.02,.004,-.018),smoothstep(.05,.6,l))*(1.-plain);
c=mix(c,c*c*(3.-2.*c),.22*(1.-plain));
vec2 v=(u-.5)*vec2(1.,.82);c*=1.-(1.-plain)*smoothstep(.3,.78,length(v))*.5;
c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
c+=(fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5)-.5)*(.004+.016*(1.-plain)*(1.-l));
gl_FragColor=vec4(c,1.);}`, { ...P, tC: V(null), tA: V(null), tB: V(null), focus: V(13), dof: V(1), uT: U.uT, plain: V(0), bloomK: V(0.75) }, { defines: {} });

  let q = PICTURE.best;
  let main = null;
  let airA = null;
  let airB = null;
  let mirror = null;
  let mips = [];
  let n = 0;
  function free() {
    for (const t of [main, airA, airB, mirror, ...mips]) t?.dispose();
    main?.depthTexture?.dispose();
    mips = [];
    U.uR.value = BLACK;
  }
  function size(w, h) {
    free();
    main = half(w, h, { depthBuffer: true, samples: q.msaa, ...(q.lite ? {} : { depthTexture: new THREE.DepthTexture(w | 0, h | 0, THREE.UnsignedIntType) }) });
    airA = q.lite ? null : half(w / 2, h / 2);
    airB = q.lite ? null : half(w / 2, h / 2);
    P.tD.value = last.uniforms.tA.value = null;
    mirror = q.mirror ? half(w * q.mirror, h * q.mirror, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) : null;
    for (let i = 1; i <= q.bloom; i++) mips.push(half(w / 2 ** (i + (q.lite ? 1 : 0)), h / 2 ** (i + (q.lite ? 1 : 0))));
    P.px.value.set(2 / w, 2 / h);
    n = 0;
  }
  // ---- the hall upside down, for the wet floor (after three's Reflector) ----
  const low = new THREE.PerspectiveCamera();
  const dir = new THREE.Vector3();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const c4 = new THREE.Vector4();
  const Y = 0.1;
  function reflect() {
    camera.getWorldDirection(dir);
    low.position.set(camera.position.x, 2 * Y - camera.position.y, camera.position.z);
    low.up.set(0, 1, 0);
    low.lookAt(low.position.x + dir.x, low.position.y - dir.y, low.position.z + dir.z);
    low.updateMatrixWorld();
    low.projectionMatrix.copy(camera.projectionMatrix);
    U.uRM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(low.projectionMatrix).multiply(low.matrixWorldInverse);
    // what lies under the floor is cut away
    plane.set(new THREE.Vector3(0, 1, 0), -Y - 0.02).applyMatrix4(low.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = low.projectionMatrix.elements;
    c4.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(c4));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    low.projectionMatrixInverse.copy(low.projectionMatrix).invert();
    U.uR.value = BLACK; // (a picture cannot be read while it is painted)
    renderer.setRenderTarget(mirror);
    renderer.render(scene, low);
    U.uR.value = mirror.texture;
  }
  return {
    set(name) {
      q = PICTURE[name];
      air.defines.AO = q.ao;
      air.needsUpdate = true;
      if (q.lite) last.defines.LITE = 1;
      else delete last.defines.LITE;
      last.needsUpdate = true;
      return q;
    },
    size,
    // calm: the build screen, seen from above: no fog, no blur, no dark corners
    render({ focus = 13, calm = false, hide = [] }) {
      renderer.info.reset();
      renderer.shadowMap.needsUpdate = true; // once a frame, for both drawings
      camera.updateMatrixWorld();
      if (mirror && !calm && n++ % q.every === 0) {
        for (const h of hide) h.visible = false;
        reflect();
        for (const h of hide) h.visible = true;
      }
      U.uRef.value = calm ? 0 : 1;
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      if (!q.lite) {
      P.tD.value = main.depthTexture;
      P.iP.value.copy(camera.projectionMatrixInverse);
      air.uniforms.pP.value.copy(camera.projectionMatrix);
      air.uniforms.iV.value.copy(camera.matrixWorld);
      airK.value = calm ? 0 : 1;
      draw(air, airA);
      blur.uniforms.t.value = airA.texture;
      draw(blur, airB);
      }
      let from = main;
      mips.forEach((m, i) => {
        down.uniforms.t.value = from.texture;
        down.uniforms.px.value.set(1 / from.width, 1 / from.height);
        down.uniforms.first.value = i ? 0 : 1;
        draw(down, m);
        from = m;
      });
      renderer.autoClear = false;
      for (let i = mips.length - 1; i > 0; i--) {
        up.uniforms.t.value = mips[i].texture;
        up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height);
        draw(up, mips[i - 1]);
      }
      renderer.autoClear = true;
      const l = last.uniforms;
      l.tC.value = main.texture;
      l.tA.value = airB?.texture || null;
      l.tB.value = mips[0].texture;
      l.focus.value = focus;
      l.dof.value = calm ? 0 : q.dof;
      l.plain.value = calm ? 1 : 0;
      l.bloomK.value = calm ? 0.25 : 0.6;
      draw(last, null);
    },
  };
}
