// After the drawing: bloom, film tones, colour. Small on purpose, so a telephone can do it.
import * as THREE from 'three';
export const PICTURE = {
  best: { ratio: 1.6, msaa: 4, shadow: 2048, bloom: 5, grass: 1 },
  good: { ratio: 1.15, msaa: 4, shadow: 1024, bloom: 4, grass: 0.6 },
  phone: { ratio: 1.25, msaa: 2, shadow: 0, bloom: 3, grass: 0.3 },
};
const VS = 'varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
export function createPost(renderer, scene, camera) {
  const tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
  tri.frustumCulled = false;
  const flat = new THREE.Scene();
  flat.add(tri);
  const eye = new THREE.Camera();
  const V = (n) => ({ value: n });
  const shader = (f, uniforms, more) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: `precision highp float;varying vec2 u;\n${f}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more });
  const down = shader(`uniform sampler2D t;uniform vec2 px;uniform float first;void main(){vec3 c=vec3(0.);
for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 s=min(texture2D(t,u+vec2(x,y)*px).rgb,vec3(20.));float l=max(s.r,max(s.g,s.b));if(first>.5)s*=smoothstep(1.,2.2,l);c+=s*(x==0?2.:1.)*(y==0?2.:1.);}
gl_FragColor=vec4(c/16.,1.);}`, { t: V(null), px: V(new THREE.Vector2()), first: V(0) });
  const up = shader('uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture2D(t,u).rgb*2.;for(int i=0;i<4;i++)c+=texture2D(t,u+vec2(i<2?1.:-1.,i%2==0?1.:-1.)*px).rgb;gl_FragColor=vec4(c/6.*.85,1.);}', { t: V(null), px: V(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const last = shader(`uniform sampler2D tC,tB;uniform vec3 tint;uniform float grey;
vec3 aces(vec3 c){c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);
return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
void main(){vec3 c=texture2D(tC,u).rgb+texture2D(tB,u).rgb*.55;c=aces(c*1.45);float l=dot(c,vec3(.2126,.7152,.0722));
c=mix(vec3(l),c,(1.-grey));c=mix(c,c*c*(3.-2.*c),.25);c*=mix(vec3(1.),tint,.35);
vec2 v=(u-.5)*vec2(1.,.85);c*=1.-smoothstep(.35,.8,length(v))*.45;
c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));gl_FragColor=vec4(c,1.);}`, { tC: V(null), tB: V(null), tint: V(new THREE.Color('#ffffff')), grey: V(0) });
  const draw = (mat, target) => {
    tri.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(flat, eye);
  };
  let q = PICTURE.best;
  let main = null;
  let mips = [];
  const make = (w, h, o) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  return {
    last,
    set: (name) => (q = PICTURE[name]),
    size(w, h) {
      for (const t of [main, ...mips]) t?.dispose();
      main = make(w, h, { depthBuffer: true, samples: q.msaa });
      mips = Array.from({ length: q.bloom }, (_, i) => make(w / 2 ** (i + 2), h / 2 ** (i + 2)));
    },
    render() {
      renderer.info.reset();
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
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
      last.uniforms.tC.value = main.texture;
      last.uniforms.tB.value = mips[0].texture;
      draw(last, null);
    },
  };
}
