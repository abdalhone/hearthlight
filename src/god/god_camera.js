// The god's eye (god game, step 1; DESIGN §43.2): a camera that looks down on the land like
// a strategy game. Pan with W A S D or the arrow keys, by holding the mouse at a screen edge,
// or by dragging with the left (or middle, or right) button; zoom with the wheel, toward the
// mouse; follow a person (the card's Follow, or F); any pan lets them go.
//
// The zoom is the renderer's whole-pixel scale (pixels stay crisp): 1 shows the most of the
// land (a 1920x1080 screen sees 120 by 67 tiles), up to SCALE_MAX close in. The view stays
// inside the world (game.camera.clampToMap).
//
// Real time drives it (a paused world still pans and zooms).

export const SCALE_MIN = 1;
export const SCALE_MAX = 6;
export const PAN_CSS_PER_S = 900; // keyboard and edge pan speed in screen (CSS) px per second
export const EDGE_PX = 14; // the screen edge band that pans
export const DRAG_SLOP = 5; // px a press must move before it is a drag, not a click

export function clampScale(s) {
  const n = Math.round(Number(s) || SCALE_MIN);
  return Math.max(SCALE_MIN, Math.min(SCALE_MAX, n));
}

// Edge pan direction for a mouse at (x, y) on a w x h screen: -1, 0 or 1 per axis.
export function edgeDir(x, y, w, h, band = EDGE_PX) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 };
  return { x: x <= band ? -1 : x >= w - 1 - band ? 1 : 0, y: y <= band ? -1 : y >= h - 1 - band ? 1 : 0 };
}

export class GodCamera {
  constructor(game) {
    this.game = game;
    this.scale = 3;
    this.follow = null;
    this.keys = { up: false, down: false, left: false, right: false };
    this.mouse = null; // { x, y } in CSS px over the canvas, or null when off it
    this.edges = true;
    this.drag = null; // { x, y, camX, camY, moved }
    this.started = false;
  }

  dpr() {
    return this.game.renderer?.dpr || 1;
  }

  // Start looking: at `at` (the shrine at a new game) or where a save was looking.
  start(at = null) {
    this.started = true;
    const r = this.game.renderer;
    if (!this._loaded) this.scale = clampScale(Math.max(2, (r?.scale || 4) - 1));
    r?.resize?.();
    if (at) this.centerOn(at.x, at.y);
    else if (this._loaded) this.centerOn(this._loaded.x, this._loaded.y);
  }

  centerOn(x, y) {
    const c = this.game.camera;
    if (!c) return;
    c.x = x - c.vw / 2;
    c.y = y - c.vh / 2;
    c.clampToMap?.();
  }

  center() {
    const c = this.game.camera;
    return { x: c.x + c.vw / 2, y: c.y + c.vh / 2 };
  }

  // Pan by a number of screen CSS pixels; lets go of whoever was followed.
  panCss(dx, dy) {
    const c = this.game.camera;
    if (!c || (!dx && !dy)) return;
    const k = this.dpr() / Math.max(1, this.game.renderer?.scale || this.scale);
    this.follow = null;
    c.x += dx * k;
    c.y += dy * k;
    c.clampToMap?.();
  }

  // Zoom by whole steps (+ in, - out), keeping the world point under (cssX, cssY) still.
  zoom(steps, cssX = null, cssY = null) {
    const r = this.game.renderer;
    const c = this.game.camera;
    const next = clampScale(this.scale + steps);
    if (next === this.scale || !c) return false;
    let anchor = null;
    if (Number.isFinite(cssX) && Number.isFinite(cssY) && r?.cssToWorld) anchor = { css: { x: cssX, y: cssY }, world: r.cssToWorld(cssX, cssY) };
    const mid = this.center();
    this.scale = next;
    r?.resize?.();
    if (anchor && !this.follow) {
      const k = this.dpr() / next;
      c.x = anchor.world.x - anchor.css.x * k;
      c.y = anchor.world.y - anchor.css.y * k;
      c.clampToMap?.();
    } else this.centerOn(mid.x, mid.y);
    this.game.bus?.emit('god_zoom', { scale: next });
    return true;
  }

  setFollow(e) {
    this.follow = e || null;
    if (e) this.centerOn(e.x, e.y - 8);
  }

  // Each frame, in real seconds.
  update(dt) {
    const g = this.game;
    const c = g.camera;
    if (!c || !this.started) return;
    let dx = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    let dy = (this.keys.down ? 1 : 0) - (this.keys.up ? 1 : 0);
    if (!dx && !dy && this.edges && this.mouse && !this.drag) {
      const w = g.canvas?.clientWidth || window.innerWidth;
      const h = g.canvas?.clientHeight || window.innerHeight;
      const e = edgeDir(this.mouse.x, this.mouse.y, w, h);
      dx = e.x;
      dy = e.y;
    }
    if (dx || dy) {
      const l = Math.hypot(dx, dy) || 1;
      this.panCss((dx / l) * PAN_CSS_PER_S * dt, (dy / l) * PAN_CSS_PER_S * dt);
    } else if (this.follow) {
      const f = this.follow;
      if (f.removed || f.dead) this.follow = null;
      else {
        // Step 10: panels open on either side shift where the followed one sits (view11).
        const perCss = c.vw / (g.canvas?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 0) || c.vw);
        const goalX = f.x - c.vw / 2 - (this.followShiftCss || 0) * perCss;
        const goalY = f.y - 8 - c.vh / 2;
        const k = 1 - Math.exp(-dt * 6);
        c.x += (goalX - c.x) * k;
        c.y += (goalY - c.y) * k;
        c.clampToMap?.();
      }
    }
  }

  // Drag: a press, its moves and the release (CSS px). Returns true once it is a drag.
  dragStart(x, y) {
    const c = this.game.camera;
    this.drag = { x, y, camX: c.x, camY: c.y, moved: false };
  }

  dragMove(x, y) {
    const d = this.drag;
    if (!d) return false;
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < DRAG_SLOP) return false;
    if (!d.moved) this.follow = null;
    d.moved = true;
    const c = this.game.camera;
    const k = this.dpr() / Math.max(1, this.game.renderer?.scale || this.scale);
    c.x = d.camX - (x - d.x) * k;
    c.y = d.camY - (y - d.y) * k;
    c.clampToMap?.();
    return true;
  }

  dragEnd() {
    const moved = !!this.drag?.moved;
    this.drag = null;
    return moved;
  }

  serialize() {
    const m = this.started ? this.center() : null;
    return { scale: this.scale, x: m ? Math.round(m.x) : null, y: m ? Math.round(m.y) : null };
  }

  deserialize(d) {
    if (!d) return;
    this.scale = clampScale(d.scale);
    if (Number.isFinite(d.x) && Number.isFinite(d.y)) this._loaded = { x: d.x, y: d.y };
  }
}
