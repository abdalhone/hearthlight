// FIGHT's parts of the HUD (proto/DESIGN.md §11; styled in styles/fight.css):
//   slot `fight`: health (with a trailing loss), stamina, the combo's three pips (the middle of
//                 the rhythm glows when the next press would chain), the blind murk and the
//                 red edge of a hit (full-screen, under the panels, never catching the mouse);
//   slot `foe`:   the engaged foe's name and health, and whether it is fleeing or beaten.
// DOM only in the browser: in Node (tests) every call is a no-op. Touches the DOM only when a
// value it shows changed (cheap per frame).

export function createFightHud(game, { engaged, comboState }) {
  const inert = { render() {}, dispose() {} };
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

  return {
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
      root.remove();
      murk.remove();
      edge.remove();
      foe.remove();
    },
  };
}
