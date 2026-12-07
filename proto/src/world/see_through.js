// WORLD: never hide the player (proto/DESIGN.md §6.3), the flat characters too. The world's
// meshes dissolve round the line of sight in the shader (kit.js `uFadeR`); a billboard cannot, so a
// figure standing between the lens and the player thins instead: it eases at FIGHT's own rate
// (combat/index.js SEE_THROUGH, the player's thinning in front of a foe) while it covers part of the
// player on screen from nearer the lens, or stands so near the lens that it fills half the view, and
// eases back once it steps off the line.
//
// One rule with FIGHT's (round 2's merge): nothing hides the player, nor the foe the player fights
// (`combat.engaged()`: its wind-up must be read). A person or the ally in front of either thins to
// `SEE.alpha`; a foe in front of either (a goblin that slipped to the lens's side of you, a cur in
// front of the goblin) thins only to FIGHT's `SEE_THROUGH.alpha`, so its own red glint still reads.
// The player is FIGHT's alone: it thins in front of the foe it fights (combat/index.js).
//
// It never changes an opacity another system set: it writes `e.fx.alpha` only when it was 1 (or
// unset) or is still the value it wrote last, and lets go as soon as someone else writes it.
// It runs per drawn frame (WORLD's render), so it also works under a card's establishing shot and
// in a cut-in (the hook's camera from above), where the game is paused or framed elsewhere.
//
//   const st = createSeeThrough(game);   st.render(realDt)   st.dispose()   st.debug()
//   pure, for tests: SEE, spriteRect(feet, top), coverShare(a, b), wantAlpha(f), easeAlpha(e, want, dt, bag)

import * as THREE from 'three';
import { TILT } from '../render/billboard.js';
import { SEE_THROUGH } from '../combat/index.js';

export const SEE = Object.freeze({
  alpha: 0.4, // how far a person or the ally in the way thins
  foeAlpha: SEE_THROUGH.alpha, // how far a foe in the way thins: as far as the player in front of one (0.55)
  rate: SEE_THROUGH.rate, // per second: FIGHT's own easing
  cover: 0.1, // the share of the player's figure on screen it must cover…
  nearer: 0.3, // …from at least this much nearer the lens (metres)
  fill: 0.5, // standing this tall on the screen (a share of its height) it thins whatever it covers: it fills the view
  width: 0.42, // a standing figure's width on screen, as a share of its height
});

// The on-screen box of a standing figure from its feet and the top of its head (CSS px).
export function spriteRect(feet, top, width = SEE.width) {
  const h = Math.max(1, feet.y - top.y);
  const cx = (feet.x + top.x) / 2;
  return { left: cx - (h * width) / 2, right: cx + (h * width) / 2, top: top.y, bottom: feet.y };
}

// How much of box a (the player) box b covers, 0..1.
export function coverShare(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.max(1, (a.right - a.left) * (a.bottom - a.top));
}

// What it wants for one figure: thin while it covers the player from nearer the lens, or stands so
// close to the lens that it fills the view; whole otherwise.
export function wantAlpha({ cover = 0, depth = Infinity, playerDepth = 0, fill = 0, foe = false }) {
  const thin = foe ? SEE.foeAlpha : SEE.alpha;
  if (fill >= SEE.fill) return thin;
  if (cover >= SEE.cover && depth < playerDepth - SEE.nearer) return thin;
  return 1;
}

// One easing step of e.fx.alpha toward `want`, touching only an opacity it owns. `bag` is WORLD's
// own state on the entity (e.data.world). Returns whether it wrote.
export function easeAlpha(e, want, dt, bag) {
  const fx = e.fx || (e.fx = {});
  const cur = fx.alpha ?? 1;
  if (bag.see == null) {
    if (want >= 1 || cur !== 1) return false; // nothing to do, or someone else's opacity
  } else if (Math.abs(cur - bag.see) > 1e-6) {
    bag.see = null; // someone else wrote it since: theirs now
    return false;
  }
  const k = 1 - Math.exp(-SEE.rate * Math.max(0, dt));
  const a = cur + (want - cur) * k;
  if (want >= 1 && a > 0.99) {
    fx.alpha = 1;
    bag.see = null;
    return true;
  }
  fx.alpha = a;
  bag.see = a;
  return true;
}

export function createSeeThrough(game) {
  const v = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const stats = { thin: 0, checked: 0 };
  const owned = new Set();
  const screen = (x, y, z, cam, w, h) => {
    v.set(x, y, z).project(cam);
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, front: v.z < 1 && v.z > -1 };
  };
  const heightOf = (e) => game.view?.of?.(e)?.heightM || 1.5;
  const bagOf = (e) => (e.data.world ||= {});
  // A billboard leans back (away from the lens) by TILT of the camera's pitch, pivoting at the
  // feet (render/billboard.js): the top of the head is where it is drawn, not straight above.
  const lean = { up: 1, fwdX: 0, fwdZ: 0 };
  function setLean() {
    const yaw = game.rig?.yaw ?? 0;
    const l = (game.rig?.pitch ?? 0.5) * TILT;
    lean.up = Math.cos(l);
    lean.fwdX = Math.sin(l) * Math.sin(yaw);
    lean.fwdZ = Math.sin(l) * Math.cos(yaw);
  }
  // its feet and the top of its head on the screen
  const figure = (e, eh, cam, w, h) => {
    const y = e.pos.y || 0;
    return [screen(e.pos.x, y, e.pos.z, cam, w, h), screen(e.pos.x + eh * lean.fwdX, y + eh * lean.up, e.pos.z + eh * lean.fwdZ, cam, w, h)];
  };

  function render(realDt = 1 / 60) {
    const cam = game.three?.camera;
    const p = game.player;
    const ents = game.entities;
    if (!cam || !ents) return;
    const dt = Math.min(0.25, Math.max(0, realDt || 0));
    const w = game.renderer?.width || 1280;
    const h = game.renderer?.height || 720;
    cam.updateMatrixWorld();
    eye.setFromMatrixPosition(cam.matrixWorld);
    setLean();
    let rp = null;
    let pd = 0;
    if (p && p.visible !== false && !p.removed) {
      const ph = heightOf(p);
      const [f, t] = figure(p, ph, cam, w, h);
      if (f.front && t.front) rp = spriteRect(f, t);
      pd = Math.hypot(p.pos.x - eye.x, (p.pos.y || 0) + ph / 2 - eye.y, p.pos.z - eye.z);
    }
    // the foe the player fights: never hidden either (its wind-up)
    const foe = game.combat?.engaged?.() || null;
    let rf = null;
    let fd = 0;
    if (foe && foe !== p && foe.alive !== false && !foe.removed && foe.visible !== false) {
      const fh = heightOf(foe);
      const [f, t] = figure(foe, fh, cam, w, h);
      if (f.front && t.front) rf = spriteRect(f, t);
      fd = Math.hypot(foe.pos.x - eye.x, (foe.pos.y || 0) + fh / 2 - eye.y, foe.pos.z - eye.z);
    }
    stats.thin = 0;
    stats.checked = 0;
    for (const e of ents.all()) {
      if (e === p || !e.look) continue;
      const isFoe = e.kind === 'foe';
      if (e.kind !== 'person' && e.kind !== 'ally' && !(isFoe && e.alive !== false)) continue;
      stats.checked++;
      const eh = heightOf(e);
      const depth = Math.hypot(e.pos.x - eye.x, (e.pos.y || 0) + eh / 2 - eye.y, e.pos.z - eye.z);
      // a foe, or a person fighting you: it may wind up at you, so it thins only as far as FIGHT's
      const hostile = isFoe || (e.team && p && e.team !== p.team && e.team !== 'village');
      let want = 1;
      if (e.visible !== false && !e.removed) {
        const [f, t] = figure(e, eh, cam, w, h);
        const box = f.front && t.front ? spriteRect(f, t) : null;
        const cover = rp && box ? coverShare(rp, box) : 0;
        // how much of the view it fills (its part on the screen)
        const fill = box ? Math.max(0, Math.min(h, box.bottom) - Math.max(0, box.top)) / h : 0;
        want = wantAlpha({ cover, depth, playerDepth: pd, fill, foe: hostile });
        // in front of the foe you fight (not that foe itself)
        if (want === 1 && rf && box && e !== foe) want = wantAlpha({ cover: coverShare(rf, box), depth, playerDepth: fd, foe: hostile });
      }
      const bag = bagOf(e);
      if (easeAlpha(e, want, dt, bag)) {
        if (bag.see != null) owned.add(e);
        else owned.delete(e);
      }
      if (want < 1) stats.thin++;
    }
    // one that left the world (removed) while thinned: nothing to put back
    for (const e of owned) if (e.removed) owned.delete(e);
  }

  return {
    render,
    debug: () => ({ ...stats, owned: owned.size }),
    // a restart: whatever it thinned is whole again (only if still its own value)
    dispose() {
      for (const e of owned) {
        const bag = e.data?.world;
        if (bag && bag.see != null && Math.abs((e.fx?.alpha ?? 1) - bag.see) < 1e-6) e.fx.alpha = 1;
        if (bag) bag.see = null;
      }
      owned.clear();
    },
  };
}
