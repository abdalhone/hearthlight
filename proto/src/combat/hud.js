// FIGHT's parts of the HUD (proto/DESIGN.md §11; styled in styles/fight.css):
//   slot `fight`: health (with a trailing loss), stamina, the combo's three pips (the middle of
//                 the rhythm glows when the next press would chain), the blind murk and the
//                 red edge of a hit (full-screen, under the panels, never catching the mouse);
//   slot `foe`:   the engaged foe's name and health, and whether it is fleeing or beaten;
//   the edge marks: a foe out of sight (behind you, past the edge of the view) winding up a blow
//                 AT YOU (whom it is for, or else where it aims) shows as a small red mark at the
//                 screen's edge, pointing where it stands, for exactly its wind-up (from
//                 `combat:windup` to the blow). Nothing more than the
//                 red glint would show if it were on the screen: never what it plans, never early,
//                 and never through thrown dirt (it fades with the blind murk).
// DOM only in the browser: in Node (tests) every call is a no-op. Touches the DOM only when a
// value it shows changed (cheap per frame).

// The marks' numbers (tune here).
export const EDGE_MARK = Object.freeze({
  range: 9, // metres: a wind-up farther than this from you is not at you
  aimTo: 2.5, // its aim lands this close to you…
  faceTo: 0.8, // …or it faces you within this many radians
  inset: 34, // px from the screen's edge to the mark's middle
  onScreen: 26, // px: the foe's chest this far inside the view counts as seen (no mark)…
  bottom: 0.12, // …and above the bottom strip (a share of the height): a foe from behind shows
  // only its head there, under the person card and the prompt
  after: 0.12, // s the mark stays after the blow, fading
});

// Is this wind-up a blow at the player? (pure, for tests) `e`: the attacker, `p`: the player.
export function windupAt(e, p, R = EDGE_MARK) {
  if (!e || !p || e === p || e.alive === false || e.removed) return false;
  if (e.team && e.team === p.team) return false; // the ally's swings are at the foes
  if (e.kind !== 'foe' && e.kind !== 'person') return false;
  const dx = p.pos.x - e.pos.x;
  const dz = p.pos.z - e.pos.z;
  const d = Math.hypot(dx, dz);
  if (d > R.range) return false;
  // whom the blow is for, when its maker says (FIGHT's foes, PEOPLE's fighters): a lunge to where
  // your roll will end is at you, though it aims a roll's length from where you stand
  const target = e.busy?.target;
  if (target != null) return target === p.id;
  const aim = e.busy?.aim;
  if (aim && Number.isFinite(aim.x)) return Math.hypot(aim.x - p.pos.x, aim.z - p.pos.z) <= R.aimTo;
  const want = Math.atan2(dx, dz);
  const diff = Math.abs(((want - (e.facing || 0) + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  return diff <= R.faceTo;
}

// Where on the screen's edge the mark goes (pure, for tests): from `from` (the player on the
// screen) toward `to` (the foe's projection), or along `dir` when the foe is behind the lens; the
// point where that ray leaves the view inset by `inset`. Null when the foe is in sight.
export function edgeSpot({ from, to = null, dir = null, w, h, inset = EDGE_MARK.inset, onScreen = EDGE_MARK.onScreen, bottom = EDGE_MARK.bottom }) {
  if (to && to.x >= onScreen && to.x <= w - onScreen && to.y >= onScreen && to.y <= h - Math.max(onScreen, h * bottom)) return null;
  const o = { x: Math.max(inset, Math.min(w - inset, from?.x ?? w / 2)), y: Math.max(inset, Math.min(h - inset, from?.y ?? h / 2)) };
  let dx = to ? to.x - o.x : dir?.x || 0;
  let dy = to ? to.y - o.y : dir?.y || 0;
  const l = Math.hypot(dx, dy);
  if (!(l > 1e-6)) return { x: w / 2, y: h - inset, angle: Math.PI };
  dx /= l;
  dy /= l;
  let k = Infinity;
  if (dx > 1e-6) k = Math.min(k, (w - inset - o.x) / dx);
  if (dx < -1e-6) k = Math.min(k, (inset - o.x) / dx);
  if (dy > 1e-6) k = Math.min(k, (h - inset - o.y) / dy);
  if (dy < -1e-6) k = Math.min(k, (inset - o.y) / dy);
  if (!Number.isFinite(k)) k = 0;
  // angle: 0 points up the screen, clockwise
  return { x: o.x + dx * k, y: o.y + dy * k, angle: Math.atan2(dx, -dy) };
}

export function createFightHud(game, { engaged, comboState }) {
  const inert = { render() {}, dispose() {}, marks: () => [] };
  if (typeof document === 'undefined') return inert;
  let fightSlot;
  let foeSlot;
  try {
    fightSlot = game.hud.slot('fight');
    foeSlot = game.hud.slot('foe');
  } catch {
    return inert;
  }
  if (!fightSlot || fightSlot.nodeType !== 1 || !foeSlot || foeSlot.nodeType !== 1) return inert;

  const h = (tag, cls, parent, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  };

  // ---- the player's bars ----
  const root = h('div', 'tw-fight', fightSlot);
  const hpRow = h('div', 'tw-fight-row tw-fight-row-hp', root);
  h('span', 'tw-fight-label', hpRow, 'Health');
  const hpBar = h('div', 'tw-fight-bar tw-fight-hp', hpRow);
  const hpLag = h('b', 'tw-fight-lag', hpBar);
  const hpFill = h('i', 'tw-fight-fill', hpBar);
  const hpNum = h('span', 'tw-fight-num', hpRow);
  const stRow = h('div', 'tw-fight-row tw-fight-row-st', root);
  h('span', 'tw-fight-label', stRow, 'Stamina');
  const stBar = h('div', 'tw-fight-bar tw-fight-st', stRow);
  const stFill = h('i', 'tw-fight-fill', stBar);
  const combo = h('div', 'tw-fight-combo', root);
  combo.title = 'The light combo: press again while the next pip glows';
  const pips = [h('span', 'tw-fight-pip', combo), h('span', 'tw-fight-pip', combo), h('span', 'tw-fight-pip', combo)];
  const murk = h('div', 'tw-fight-murk', fightSlot);
  const edge = h('div', 'tw-fight-edge', fightSlot);
  const marks = h('div', 'tw-fight-marks', fightSlot);

  // ---- the foe's bar ----
  const foe = h('div', 'tw-foebar', foeSlot);
  const foeName = h('div', 'tw-foebar-name', foe);
  const foeNameText = h('span', 'tw-foebar-title', foeName);
  const foeState = h('em', 'tw-foebar-state', foeName);
  const foeBar = h('div', 'tw-foebar-bar', foe);
  const foeLag = h('b', 'tw-fight-lag', foeBar);
  const foeFill = h('i', 'tw-fight-fill', foeBar);

  const last = {};
  const set = (key, v, fn) => {
    if (last[key] === v) return;
    last[key] = v;
    fn(v);
  };
  let hpLagV = 1;
  let foeLagV = 1;
  let foeLagId = null;
  let edgeV = 0;
  let lastHp = null;
  let shownFoe = null;
  let foeHoldUntil = 0;

  // ---- the edge marks: a blow winding up at you from out of sight ----
  const winds = new Map(); // attacker id -> { e, at, hitAt, el }
  const offWind = game.bus?.on?.('combat:windup', ({ attacker, at, hitAt } = {}) => {
    const p = game.player;
    if (!windupAt(attacker, p)) return;
    const old = winds.get(attacker.id);
    if (old) old.el.remove();
    const el = h('div', 'tw-fight-mark', marks);
    el.innerHTML = '<i></i>';
    el.hidden = true;
    winds.set(attacker.id, { e: attacker, at, hitAt, el });
  });
  const v = { x: 0, y: 0, z: 0 };
  // `murk`: how thick thrown dirt lies over your eyes (0..1, the murk's own opacity). The murk is
  // near-black at the screen's edges, where a glint would be lost: the mark fades with it, so it
  // never says more than the glint would.
  function renderMarks(p, t, murk = 0) {
    if (!winds.size) return;
    const w = window.innerWidth || 1280;
    const hh = window.innerHeight || 720;
    const rig = game.rig;
    const from = rig?.toScreen ? rig.toScreen({ x: p.pos.x, y: (p.pos.y || 0) + 0.9, z: p.pos.z }, w, hh) : null;
    for (const [id, m] of winds) {
      const e = m.e;
      const b = e.busy;
      const live = !e.removed && e.alive !== false && b && String(b.kind).startsWith('attack:') && b.hitAt === m.hitAt;
      if (t > m.hitAt + EDGE_MARK.after || (!live && t < m.hitAt) || game.loop?.paused) {
        if (t > m.hitAt + EDGE_MARK.after || !live) {
          m.el.remove();
          winds.delete(id);
        } else m.el.hidden = true;
        continue;
      }
      v.x = e.pos.x;
      v.y = (e.pos.y || 0) + (game.view?.of?.(e)?.heightM || 1.4) * 0.55; // its chest
      v.z = e.pos.z;
      const to = rig?.toScreen ? rig.toScreen(v, w, hh) : null;
      let spot;
      if (to && to.visible) spot = edgeSpot({ from: from?.visible ? from : null, to, w, h: hh });
      else {
        // behind the lens: its way on the ground, turned into the screen's (camera.js: a camera
        // looking along +z has +x on its left)
        const yaw = rig?.yaw ?? 0;
        const dx = e.pos.x - p.pos.x;
        const dz = e.pos.z - p.pos.z;
        const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        const side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        spot = edgeSpot({ from: from?.visible ? from : null, dir: { x: -side, y: -along }, w, h: hh });
      }
      const fade = (t > m.hitAt ? Math.max(0, 1 - (t - m.hitAt) / EDGE_MARK.after) : 1) * (1 - murk);
      if (!spot || fade <= 0.01) {
        m.el.hidden = true; // in sight: its own glint says it (blinded: the murk hides both)
        continue;
      }
      m.el.hidden = false;
      m.el.style.opacity = fade.toFixed(2);
      m.el.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px) rotate(${spot.angle.toFixed(3)}rad)`;
    }
  }

  return {
    // tests and checks: the marks showing now ({ id, x, y, angle } in CSS px)
    marks() {
      return [...winds.entries()].filter(([, m]) => !m.el.hidden).map(([id, m]) => ({ id, transform: m.el.style.transform }));
    },
    render(realDt = 1 / 60) {
      const p = game.player;
      if (!p) return;
      const dt = Math.min(0.1, realDt || 1 / 60);
      const t = game.loop.time;
      const hp = Math.max(0, p.hp / (p.hpMax || 1));
      hpLagV = hp >= hpLagV ? hp : Math.max(hp, hpLagV - dt * 0.35);
      set('hp', hp.toFixed(3), (v) => (hpFill.style.transform = `scaleX(${v})`));
      set('hpLag', hpLagV.toFixed(3), (v) => (hpLag.style.transform = `scaleX(${v})`));
      set('hpNum', `${Math.ceil(p.hp)} / ${Math.round(p.hpMax)}`, (v) => (hpNum.textContent = v));
      set('hpLow', hp < 0.3, (v) => root.classList.toggle('tw-fight-low', v));
      const st = p.staminaMax > 0 ? p.stamina / p.staminaMax : 0;
      set('st', st.toFixed(3), (v) => (stFill.style.transform = `scaleX(${v})`));
      set('stLow', st < 0.25, (v) => stBar.classList.toggle('tw-fight-st-low', v));
      const c = comboState() || { step: 0, open: false, fumbled: false };
      set('combo', `${c.step}|${c.open}|${c.fumbled}`, () => {
        pips.forEach((pip, i) => {
          pip.classList.toggle('tw-on', i < c.step);
          pip.classList.toggle('tw-next', c.open && i === c.step);
          pip.classList.toggle('tw-fumble', c.fumbled && i === c.step - 1);
        });
      });
      // the blind murk and the red edge of a hit
      const bu = p.data.fight?.blindUntil || 0;
      const blindK = bu > t ? Math.min(1, (bu - t) / 0.5) : 0;
      set('murk', blindK.toFixed(2), (v) => {
        murk.style.opacity = v;
        murk.classList.toggle('tw-on', +v > 0);
      });
      if (lastHp != null && p.hp < lastHp - 0.05) edgeV = 1;
      lastHp = p.hp;
      edgeV = Math.max(0, edgeV - dt * 2.2);
      set('edge', edgeV.toFixed(2), (v) => (edge.style.opacity = v));
      renderMarks(p, t, blindK);

      // the foe bar: the engaged foe, held a moment after the fight leaves it
      const e = engaged();
      if (e) {
        shownFoe = e;
        foeHoldUntil = t + 2.5;
      } else if (shownFoe && (t > foeHoldUntil || shownFoe.removed)) shownFoe = null;
      const f = shownFoe;
      set('foeOn', !!f, (v) => foe.classList.toggle('tw-on', v));
      if (!f) return;
      if (foeLagId !== f.id) {
        foeLagId = f.id;
        foeLagV = f.hp / (f.hpMax || 1);
      }
      const fh = Math.max(0, f.hp / (f.hpMax || 1));
      foeLagV = fh >= foeLagV ? fh : Math.max(fh, foeLagV - dt * 0.35);
      set('foeName', f.name || 'Foe', (v) => (foeNameText.textContent = v));
      const mode = f.data?.ai?.mode;
      const word = !f.alive ? (f.data?.fight?.spared ? 'let go' : f.data?.fight?.finished ? 'finished' : f.data?.fight?.spareable ? 'beaten' : 'down') : mode === 'flee' ? 'fleeing' : f.data?.ai?.remembers ? 'remembers you' : '';
      set('foeState', word, (v) => {
        foeState.textContent = v;
        foeState.hidden = !v;
      });
      set('foeHp', fh.toFixed(3), (v) => (foeFill.style.transform = `scaleX(${v})`));
      set('foeLag', foeLagV.toFixed(3), (v) => (foeLag.style.transform = `scaleX(${v})`));
      set('foeKind', f.data?.ai?.kind || '', (v) => (foe.dataset.kind = v));
    },
    dispose() {
      offWind?.();
      winds.clear();
      root.remove();
      murk.remove();
      edge.remove();
      marks.remove();
      foe.remove();
    },
  };
}
