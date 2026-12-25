// The bundled models: put in the page by the build as window.__FLOOR_ASSETS__ ({props, anims}: base64; heads: JSON).
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
export async function loadAssets(src = window.__FLOOR_ASSETS__) {
  const L = new GLTFLoader();
  const [props, anims] = await Promise.all([L.parseAsync(bytes(src.props), ''), L.parseAsync(bytes(src.anims), '')]);
  const clips = Object.fromEntries(anims.animations.map((c) => [c.name, c]));
  return { props: props.scene, rig: anims.scene, clips, heads: src.heads };
}
