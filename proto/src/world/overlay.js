// WORLD's bits of HTML over the canvas (proto/DESIGN.md §6.4): the name of a place, written
// softly at the bottom right when you walk into it, and the how-to screen's key map. Styled in
// styles/world.css (scoped tw-world-…). No DOM in Node: every function checks for a document.
//
//   const ov = createOverlay(game);
//   ov.area(name)         // show a place's name for a few seconds
//   ov.dispose()
// The how-to card (opened by the story with className 'tw-card-howto') gets WORLD's key map:
// keyboard and mouse drawn as keycaps, put in above the card's buttons. The text lines that
// only list keys are hidden by CSS once the map is in (the map says the same, and better).
// The Ledger's key is not on it: the Ledger does not exist for the player until it wakes.

export const KEYMAP = Object.freeze([
  { keys: ['W', 'A', 'S', 'D'], cluster: 'wasd', label: 'Walk; keep going to run' },
  { keys: ['Mouse'], label: 'Look around (click the game first)', mouse: 'move' },
  { keys: ['Q'], label: 'Lock on a foe (or the middle button); Tab: the next', wide: false },
  { keys: ['Left click'], label: 'Light swing: three in rhythm', mouse: 'left' },
  { keys: ['Right click'], label: 'Heavy swing: slow, breaks a guard', mouse: 'right' },
  { keys: ['Space'], label: 'Roll (costs stamina)', wide: true },
  { keys: ['Shift'], label: 'Guard; press just before a hit to parry', wide: true },
  { keys: ['E'], label: 'Talk, pick up' },
  { keys: ['Enter'], label: 'Chat with whoever is near', wide: true },
  { keys: ['I', 'C'], label: 'Gear and character' },
  { keys: ['Esc'], label: 'Close a panel, or pause' },
  { keys: ['O', 'M'], label: 'Settings; sound on or off' },
]);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function keymapHtml() {
  const cap = (k, wide) => `<kbd class="tw-world-cap${wide || k.length > 2 ? ' tw-world-cap-wide' : ''}">${esc(k)}</kbd>`;
  const wasd = `<span class="tw-world-wasd"><span class="tw-world-wasd-row">${cap('W')}</span><span class="tw-world-wasd-row">${cap('A')}${cap('S')}${cap('D')}</span></span>`;
  const mouse = (which) =>
    `<svg class="tw-world-mouse" viewBox="0 0 26 36" aria-hidden="true"><rect x="1.5" y="1.5" width="23" height="33" rx="11" class="tw-world-mouse-body"/><path d="M13 1.5v12" class="tw-world-mouse-line"/><path d="M1.5 13.5h23" class="tw-world-mouse-line"/>${which === 'left' ? '<path d="M2.5 12.5v-1a10.5 10.5 0 0 1 9.5-9.4v10.4z" class="tw-world-mouse-hot"/>' : ''}${which === 'right' ? '<path d="M23.5 12.5v-1a10.5 10.5 0 0 0-9.5-9.4v10.4z" class="tw-world-mouse-hot"/>' : ''}${which === 'move' ? '<path d="M13 22l-3 3h6zM13 31l-3-3h6z" class="tw-world-mouse-hot"/>' : ''}</svg>`;
  const rows = KEYMAP.map((r) => {
    let keys;
    if (r.cluster === 'wasd') keys = wasd;
    else if (r.mouse) keys = mouse(r.mouse);
    else keys = r.keys.map((k) => cap(k, r.wide)).join('<span class="tw-world-plus"></span>');
    return `<div class="tw-world-keyrow"><div class="tw-world-keys">${keys}</div><div class="tw-world-keylabel">${esc(r.label)}</div></div>`;
  });
  return `<div class="tw-world-keymap" data-world="keymap">${rows.join('')}</div>`;
}

export function createOverlay(game) {
  const doc = typeof document !== 'undefined' ? document : null;
  const layer = game.hud?.layer || null;
  let el = null;
  let vignette = null;
  let timer = null;
  const offs = [];
  if (doc && layer && layer.appendChild) {
    vignette = doc.createElement('div');
    vignette.className = 'tw-world-vignette';
    layer.prepend(vignette);
    el = doc.createElement('div');
    el.className = 'tw-world-area';
    el.setAttribute('aria-live', 'polite');
    layer.appendChild(el);
  }

  function area(name, sub = '') {
    if (!el || !name) return;
    el.innerHTML = `<div class="tw-world-area-rule"></div><div class="tw-world-area-name">${esc(name)}</div>${sub ? `<div class="tw-world-area-sub">${esc(sub)}</div>` : ''}`;
    el.classList.remove('tw-on');
    void el.offsetWidth; // restart the fade
    el.classList.add('tw-on');
    clearTimeout(timer);
    timer = setTimeout(() => el && el.classList.remove('tw-on'), 3600);
  }

  // Dress the how-to card with the key map (and the title and end cards with their look's hooks).
  function dress(id) {
    if (!doc) return;
    const box = doc.querySelector(`.tw-panel[data-panel="${CSS.escape ? CSS.escape(id) : id}"]`);
    if (!box) return;
    if (box.classList.contains('tw-card-howto') && !box.querySelector('[data-world="keymap"]')) {
      const body = box.querySelector('.tw-panel-body');
      const buttons = body?.querySelector('.tw-card-buttons');
      const wrap = doc.createElement('div');
      wrap.innerHTML = keymapHtml();
      const map = wrap.firstChild;
      if (buttons) body.insertBefore(map, buttons);
      else body?.appendChild(map);
      box.classList.add('tw-world-dressed');
    }
    if (box.classList.contains('tw-card-chapter') || box.classList.contains('tw-card-end')) box.closest('.tw-panel-wrap')?.classList.add('tw-world-cinema');
  }
  if (game.bus) offs.push(game.bus.on('hud:open', ({ id } = {}) => id && dress(id)));
  // a card opened before WORLD was listening (the title, in the same tick as install)
  if (doc) setTimeout(() => doc.querySelectorAll('.tw-panel[data-panel]').forEach((b) => dress(b.dataset.panel)), 0);

  return {
    area,
    dress,
    get element() {
      return el;
    },
    dispose() {
      for (const off of offs) off?.();
      clearTimeout(timer);
      el?.remove();
      vignette?.remove();
      el = null;
      vignette = null;
    },
  };
}
