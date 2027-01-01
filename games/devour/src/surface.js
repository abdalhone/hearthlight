// Bodies and leaves: a rim of light at the edge, a little light that shines through, and wind.
import * as THREE from 'three';
export const U = { uT: { value: 0 }, uYou: { value: new THREE.Vector3(0, 0, 99) } };
export function flesh(mat, { rim = '#bcd0ff', rimK = 0.5, through = 0.45 } = {}) {
  const own = { uRim: { value: new THREE.Color(rim).multiplyScalar(rimK) }, uThrough: { value: through } };
  mat.userData.rim = own.uRim;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;uniform float uThrough;').replace('#include <opaque_fragment>', `
{vec3 V_=normalize(vViewPosition);float f_=pow(1.-saturate(dot(normal,V_)),3.);
outgoingLight+=uRim*f_*(.35+.65*saturate(normal.y*.7+.4));
#if NUM_DIR_LIGHTS > 0
float wr=saturate((dot(normal,directionalLights[0].direction)+.65)/1.65);
outgoingLight+=diffuseColor.rgb*directionalLights[0].color*uThrough*wr*wr*.14;
#endif
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'flesh';
  return mat;
}
export function windy(mat, k) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uT = U.uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 at=instanceMatrix[3].xyz;float sw=sin(uT*1.4+at.x*.5+at.z*.7)+.5*sin(uT*3.1+at.x*2.1);
transformed.x+=sw*${k.toFixed(3)}*position.y*position.y;
#endif`);
    // (both sides of a blade are lit from above)
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
  };
  mat.customProgramCacheKey = () => `wind${k}`;
  return mat;
}
// Whatever stands between the camera and you becomes a sieve: nothing hides you.
export function seeThrough(mat) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uYou = U.uYou;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uYou;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{float z_=vViewPosition.z;if(z_<uYou.z-.7){float d_=length(-vViewPosition.xy*(uYou.z/max(z_,.1))-uYou.xy);
if(d_<3.2&&mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y)*2.,4.)>=(d_<2.2?.5:2.))discard;}}`);
  };
  mat.customProgramCacheKey = () => 'see';
  return mat;
}
