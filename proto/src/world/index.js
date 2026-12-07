// WORLD (proto/DESIGN.md §6): Thornwood Edge's place. The village edge at dusk (three cottages,
// a fence and its gate, lanterns, the peddler's cart, a well, the hunter's woodpile), the forest
// path that bends north through the trees, and the Thornwood clearing (the goblin's den, a
// campfire, an old thorn tree). Low-poly, flat-shaded, instanced trees and rocks, one warm low
// sun with long shadows, a soft fill, fog that changes per place, warm lantern light, fireflies.
//
//   install(game) -> world system:
//     root                         a THREE.Group added to game.three.scene
//     groundAt(x, z) -> y          the ground's height (0 everywhere one can walk; hills beyond)
//     collide(e)                   push an entity's circle out of solid things, keep it on walkable
//                                  ground (an entity with solid:false is never touched)
//     lineOfSight(a, b) -> bool    nothing tall and solid between two points
//     walkable(x, z, margin) / nearestWalkable(x, z, margin)
//     route(from, to, r) -> { x, z } the next point to walk toward (through the gate, along the path)
//     bounds                       { minX, maxX, minZ, maxZ }
//     spawns                       named places (layout.js SPAWNS): player, peddler, hunter,
//                                  bandit, person, foe, gate, goblin, goblinReturn, rats[],
//                                  chest[], fire, den, flee[]   each { x, z, facing }
//     areas                        { edge, path, clearing }: { x, z, r, name }
//     areaAt(pos) -> 'edge' | 'path' | 'clearing' | null;  area (the player's, now)
//     shot(kind, subject)          a letterboxed cut-in by WORLD's presets (cinema.js SHOTS)
//     addProp(kind, at) -> handle  'chest' (handle.open()) | 'note' | 'bag': small things others
//                                  place (GROWTH's chest, PEOPLE's sealed note); handle.remove()
//     update(dt, t), render(alpha, realDt), dispose(), debug()
//   Events: world:area { area, from, name } when the player walks into another place.

import * as THREE from 'three';
import { globalTint, setLocalLight } from '../render/billboard.js';
import { damp, lerp, clamp } from '../core/math.js';
import * as L from './layout.js';
import { heightAt, createSolids } from './ground.js';
import { buildGround, buildWorn } from './terrain.js';
import { buildProps, rockGeometry } from './props.js';
import { buildFlora } from './flora.js';
import { buildSky, buildLights, SUN_DIR } from './sky.js';
import { buildAmbience, AIR } from './ambience.js';
import { createCinema, SHOTS } from './cinema.js';
import { createOverlay } from './overlay.js';
import { createSeeThrough } from './see_through.js';
import { WORLD_UNIFORMS, Kit, litMaterial, glowMaterial, disposeTree, mix, softSpotTexture } from './kit.js';
import { PAL, PLACES } from './palette.js';

export const BOUNDS = L.BOUNDS;
// The camera's far plane while the world is up: a little past the farthest fog's end.
export const FAR = 100;
export const SPAWNS = L.SPAWNS;
export const AREAS = L.AREAS;
export { SHOTS };

// The warm light at a point on the ground, as a multiplier for the flat characters (pure but for
// the light list: tested). Each lamp lights a disc a little wider than its pool on the ground,
// strongest at its foot; the campfire reaches further. Capped so nobody glows white.
export const WARM = Object.freeze({ lamp: [0.42, 0.27, 0.1], window: [0.22, 0.15, 0.06], fire: [0.55, 0.3, 0.08], max: 0.6 });
export function lightProbe(lamps = []) {
  const src = lamps.map((l) => ({ x: l.x, z: l.z, r: (l.pool || 2.4) * 1.35, k: l.kind === 'window' ? WARM.window : WARM.lamp }));
  src.push({ x: L.FIRE.x, z: L.FIRE.z, r: 7.5, k: WARM.fire });
  return function lightAt(x, z, out) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const s of src) {
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= s.r * s.r) continue;
      const f = 1 - Math.sqrt(d2) / s.r;
      const w = f * f * (3 - 2 * f); // smooth to nothing at the edge
      r += s.k[0] * w;
      g += s.k[1] * w;
      b += s.k[2] * w;
    }
    const top = Math.max(r, 1e-9);
    const scale = top > WARM.max ? WARM.max / top : 1;
    return out.setRGB(1 + r * scale, 1 + g * scale, 1 + b * scale);
  };
}

// How much each place weighs at a point (they blend along the path): { edge, path, clearing }.
export function placeWeights(p) {
  const z = p?.z ?? 0;
  const s = (a, b) => clamp((z - a) / (b - a), 0, 1);
  const toPath = s(5, 13);
  const toClearing = s(26, 33);
  return { edge: 1 - toPath, path: toPath * (1 - toClearing), clearing: toClearing };
}

const _a = new THREE.Color();
const _b = new THREE.Color();

export function install(game) {
  const { scene, renderer } = game.three;
  const quality = game.options?.quality === 'low' ? 'low' : 'high';
  const shadows = quality !== 'low' && !!renderer;
  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);

  // ---- the place ----
  const sc = L.scatter(L.LAYOUT_SEED, { quality });
  const solids = createSolids(L.trunkCircles(sc.trees));
  const ground = buildGround();
  const worn = buildWorn();
  const props = buildProps();
  const flora = buildFlora(sc);
  const sky = buildSky({ quality });
  const lights = buildLights({ shadows, mapSize: 2048 });
  const amb = buildAmbience({ lights: props.lights, mushrooms: sc.mushrooms, quality });
  root.add(ground, worn, props.litMesh, props.glowMesh, flora.group, sky.group, amb.group, lights.hemi, lights.sun, lights.sun.target, lights.moon);

  // ---- the air and the light ----
  const edge = PLACES.edge;
  const fogColor = new THREE.Color(edge.fog);
  scene.fog = new THREE.Fog(fogColor.clone(), edge.near, edge.far);
  scene.background = fogColor.clone();
  if (renderer?.shadowMap) {
    renderer.shadowMap.enabled = shadows;
    // filtered edges: the low sun stretches each shadow texel along the ground, and an unfiltered
    // map shows that as a saw-tooth edge at 1920x1080
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // the casters stand still: the map is drawn again only when its square moves (sky.js follow)
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  }
  const redrawShadows = () => {
    if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
  };
  // past the fog's far end everything is the fog's colour: nothing there needs drawing (the sky
  // dome draws at the far plane whatever its distance)
  const camObj0 = game.three.camera;
  const farWas = camObj0?.far;
  if (camObj0) {
    camObj0.far = FAR;
    camObj0.updateProjectionMatrix();
  }
  globalTint.setRGB(...edge.tint);
  lights.follow(L.SPAWNS.player, true);
  // the flat characters catch the warm light they stand in (a lantern's pool, a lit window, the
  // campfire): a multiplier on the place's tint, by where each one stands
  const probe = lightProbe(props.lights);
  setLocalLight(probe);

  // ---- the moments and the words ----
  const world = {};
  const cinema = createCinema(game, world);
  const overlay = createOverlay(game);
  const seeThrough = createSeeThrough(game); // people and allies between the lens and the player thin

  // ---- small props others place: a chest, the sealed note, a dropped bag ----
  const placed = new Set();
  function addProp(kind, at = {}) {
    const g = new THREE.Group();
    g.name = `prop:${kind}`;
    const x = at.x ?? 0;
    const z = at.z ?? 0;
    g.position.set(x, heightAt(x, z), z);
    g.rotation.y = at.facing ?? 0;
    const k = new Kit();
    const glow = new Kit();
    let lid = null;
    let glint = null;
    if (kind === 'chest') {
      k.add(new THREE.BoxGeometry(0.9, 0.5, 0.6), { color: PAL.wood, at: [0, 0.25, 0], jitter: 0.1 });
      for (const sx of [-0.4, 0.4]) k.add(new THREE.BoxGeometry(0.08, 0.52, 0.62), { color: '#3a3a46', at: [sx, 0.26, 0] });
      k.add(new THREE.BoxGeometry(0.14, 0.16, 0.05), { color: PAL.gold || '#e4b83d', at: [0, 0.42, 0.32] });
      const lk = new Kit();
      lk.add(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 8, 1, false, 0, Math.PI), { color: PAL.woodPale, at: [0, 0, 0.3], rot: [0, 0, Math.PI / 2], scale: [1, 1, 1] });
      for (const sx of [-0.4, 0.4]) lk.add(new THREE.CylinderGeometry(0.31, 0.31, 0.08, 8, 1, false, 0, Math.PI), { color: '#3a3a46', at: [sx, 0, 0.3], rot: [0, 0, Math.PI / 2] });
      lid = new THREE.Mesh(lk.geometry(), litMaterial({ fade: false, side: THREE.DoubleSide }));
      lid.position.set(0, 0.5, -0.3);
      lid.castShadow = true;
      g.add(lid);
    } else if (kind === 'note') {
      k.add(new THREE.BoxGeometry(0.34, 0.025, 0.24), { color: '#e8dcc0', at: [0, 0.03, 0], rot: [0, 0.3, 0], jitter: 0.04 });
      k.add(new THREE.BoxGeometry(0.3, 0.02, 0.12), { color: '#d9cba8', at: [0.02, 0.05, 0.05], rot: [0.1, 0.32, 0] });
      glow.add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8), { color: '#c8323a', at: [0.02, 0.07, 0.02] });
      // a faint warm glint on the ground around it, breathing slowly, so it reads in the dark
      glint = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: softSpotTexture(64, 2.2), color: '#ffd890', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      glint.rotation.x = -Math.PI / 2;
      glint.position.y = 0.02;
      glint.renderOrder = 2;
      g.add(glint);
    } else {
      k.add(new THREE.IcosahedronGeometry(0.3, 0), { color: '#6b5a8e', at: [0, 0.22, 0], scale: [1, 0.75, 0.9] });
    }
    const body = new THREE.Mesh(k.geometry(), litMaterial({ fade: false }));
    body.castShadow = true;
    g.add(body);
    if (glow.vertexCount) g.add(new THREE.Mesh(glow.geometry(), glowMaterial({ fade: false })));
    root.add(g);
    const handle = {
      kind,
      object: g,
      opened: false,
      openT: 0,
      open() {
        handle.opened = true;
      },
      remove() {
        placed.delete(handle);
        redrawShadows();
        disposeTree(g);
        g.removeFromParent();
      },
      _lid: lid,
      _glint: glint,
    };
    placed.add(handle);
    redrawShadows();
    return handle;
  }

  // ---- per step: where the player is, the place's mood, the camera's settle pose ----
  let area = null;
  const mood = { w: placeWeights(L.SPAWNS.player), fire: 0 };
  const cam = { ...edge.cam };
  let first = true;
  function update(dt) {
    const p = game.player;
    if (!p) return;
    const now = L.areaAt(p.pos);
    if (now && now !== area) {
      const from = area;
      area = now;
      if (!first) overlay.area(L.AREAS[now].name);
      game.bus?.emit('world:area', { area: now, from, name: L.AREAS[now].name });
    }
    first = false;
    // blend the place's camera pose (a small, slow change: WASD stays where the hands expect)
    const w = placeWeights(p.pos);
    const k = damp(1.2, dt);
    for (const key of ['yaw', 'pitch', 'distance']) {
      const want = PLACES.edge.cam[key] * w.edge + PLACES.path.cam[key] * w.path + PLACES.clearing.cam[key] * w.clearing;
      cam[key] += (want - cam[key]) * k;
    }
    game.rig?.setBase?.(cam);
  }

  // ---- per frame: the air, the light, the shader clocks, the shadow square ----
  const focus = new THREE.Vector3();
  const tint = new THREE.Color();
  const fogNow = { near: edge.near, far: edge.far };
  let fpsTick = 0;
  function render(alpha = 1, realDt = 1 / 60) {
    const dt = clamp(realDt || 0, 0, 0.25);
    const camObj = game.three.camera;
    const p = game.player;
    if (p) focus.set(lerp(p.prev.x, p.pos.x, alpha), lerp(p.prev.y, p.pos.y, alpha) + 1.0, lerp(p.prev.z, p.pos.z, alpha));
    // the cinema's establishing shots go first (they move the camera for the next apply)
    cinema.render(dt);
    // the place's air: fog colour and range, the light on the flat characters
    const w = placeWeights(p ? p.pos : L.SPAWNS.player);
    const kk = damp(1.6, dt);
    for (const key of ['edge', 'path', 'clearing']) mood.w[key] += (w[key] - mood.w[key]) * kk;
    const fireNear = p ? clamp(1 - (Math.hypot(p.pos.x - L.FIRE.x, p.pos.z - L.FIRE.z) - 3) / 8, 0, 1) : 0;
    mood.fire += (fireNear - mood.fire) * kk;
    _a.set(0, 0, 0);
    tint.setRGB(0, 0, 0);
    fogNow.near = 0;
    fogNow.far = 0;
    let hemi = 0;
    for (const key of ['edge', 'path', 'clearing']) {
      const pl = PLACES[key];
      const ww = mood.w[key];
      _a.add(_b.set(pl.fog).multiplyScalar(ww));
      tint.r += pl.tint[0] * ww;
      tint.g += pl.tint[1] * ww;
      tint.b += pl.tint[2] * ww;
      fogNow.near += pl.near * ww;
      fogNow.far += pl.far * ww;
      hemi += pl.hemi * ww;
    }
    lights.hemi.intensity = hemi;
    tint.lerp(_b.setRGB(1.06, 0.9, 0.76), mood.fire * 0.3); // the mood; each sprite also catches the fire itself (lightProbe)
    globalTint.copy(tint);
    if (scene.fog) {
      scene.fog.color.copy(_a);
      scene.fog.near = fogNow.near;
      scene.fog.far = fogNow.far;
    }
    if (scene.background?.isColor) scene.background.copy(_a);
    sky.uniforms.uFog.value.copy(_a);
    AIR.uFogColor.value.copy(_a);
    AIR.uFogNear.value = fogNow.near;
    AIR.uFogFar.value = fogNow.far;
    // shader clocks and the see-through line between the lens and the player
    WORLD_UNIFORMS.uTime.value += dt;
    sky.uniforms.uTime.value = WORLD_UNIFORMS.uTime.value;
    if (camObj) {
      WORLD_UNIFORMS.uEye.value.copy(camObj.position);
      sky.group.position.copy(camObj.position);
      const st = cinema.state;
      WORLD_UNIFORMS.uFocus.value.copy(focus);
      WORLD_UNIFORMS.uFadeR.value = p && !(st.intro > 0.5 || st.ending > 0.5) ? 2.0 : 0;
      // point sprites: drawing-buffer px per metre at 1 m
      if ((fpsTick++ & 31) === 0 && renderer) {
        const h = renderer.getDrawingBufferSize ? renderer.getDrawingBufferSize(new THREE.Vector2()).y : 720;
        AIR.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camObj.fov || 45) / 2));
      }
    }
    amb.update(dt);
    // a person or an ally between the lens and the player thins (never hide the player)
    seeThrough.render(dt);
    // the shadow square follows what the camera looks at
    const look = game.rig?.lookAt || focus;
    if (lights.follow(look)) redrawShadows();
    // props: a chest's lid opens; the note's glint breathes
    for (const h of placed) {
      if (h._glint) h._glint.material.opacity = 0.42 + 0.18 * Math.sin(WORLD_UNIFORMS.uTime.value * 2.4);
      if (h._lid && h.opened && h.openT < 1) {
        h.openT = Math.min(1, h.openT + dt * 2.2);
        h._lid.rotation.x = -1.9 * (1 - (1 - h.openT) ** 3);
        redrawShadows();
      }
    }
  }

  Object.assign(world, {
    name: 'world',
    root,
    bounds: L.BOUNDS,
    spawns: L.SPAWNS,
    areas: L.AREAS,
    colliders: { boxes: solids.boxes, circles: solids.circles },
    groundAt: (x, z) => heightAt(x, z),
    collide: solids.collide,
    lineOfSight: solids.lineOfSight,
    walkable: (x, z, m = 0) => L.walkable(x, z, m),
    lightAt: (x, z) => {
      const c = probe(x, z, new THREE.Color(1, 1, 1));
      return { r: c.r, g: c.g, b: c.b };
    },
    nearestWalkable: (x, z, m = 0) => L.nearestWalkable(x, z, m),
    route: (from, to, r = 0.34) => L.routeStep(from.x, from.z, to.x, to.z, r),
    areaAt: (p) => L.areaAt(p),
    shot: (kind, subject) => cinema.shot(kind, subject),
    addProp,
    placed: () => [...placed],
    cinema,
    overlay,
    update,
    render,
    debug() {
      return {
        area,
        place: { ...mood.w, fire: +mood.fire.toFixed(2) },
        cam: { ...cam },
        flora: flora.counts,
        ambience: amb.counts,
        props: { faces: props.faces, lights: props.lights.length, placed: placed.size },
        solids: { boxes: solids.boxes.length, circles: solids.circles.length },
        shadows,
        quality,
        tint: '#' + globalTint.getHexString(),
        fade: WORLD_UNIFORMS.uFadeR.value,
        far: game.three.camera?.far,
        shadowMap: renderer?.shadowMap ? { enabled: renderer.shadowMap.enabled, auto: renderer.shadowMap.autoUpdate } : null,
        fog: scene.fog ? { color: '#' + scene.fog.color.getHexString(), near: +scene.fog.near.toFixed(1), far: +scene.fog.far.toFixed(1) } : null,
        cinema: cinema.state,
        seeThrough: seeThrough.debug(),
      };
    },
    dispose() {
      seeThrough.dispose();
      cinema.dispose();
      overlay.dispose();
      for (const h of [...placed]) h.remove();
      disposeTree(root);
      root.removeFromParent();
      scene.background = null;
      scene.fog = null;
      setLocalLight(null);
      if (renderer?.shadowMap) renderer.shadowMap.autoUpdate = true;
      if (camObj0 && farWas) {
        camObj0.far = farWas;
        camObj0.updateProjectionMatrix();
      }
      globalTint.setRGB(1, 1, 1);
    },
  });
  // a live getter (Object.assign above would copy a getter's value once)
  Object.defineProperty(world, 'area', { get: () => area, enumerable: true });
  return world;
}

export { rockGeometry, SUN_DIR, mix };
