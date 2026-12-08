// Keyboard and mouse (proto/DESIGN.md §4). Computer only.
//
//   const input = createInput({ canvas, clock: () => loop.time });
//   input.down('guard')        held now
//   input.pressed('light')     pressed since the last fixed step (an edge; consumed by endStep)
//   input.released('guard')    released since the last fixed step
//   input.pressedAt('guard')   game time of the last press (parry and combo timing)
//   input.axis()               { forward, right } from WASD / arrows, each -1..1
//   input.mouse                { x, y (CSS px in the canvas), ndcX, ndcY (-1..1, y up), inside }
//   input.on('escape', fn)     immediate callback, also while paused (Esc, Enter, F3)
//   input.inject(action, down) a bot or a test presses a key without a keyboard
//   input.enabled = false      game actions off (a text box has focus); Esc still works
//   input.endStep()            called by the game after every fixed update
//   input.dispose()
//   input.look                 { locked, wanted, supported, failed }: mouse look (pointer lock)
//   input.capture() / input.release()   take or free the mouse (main.js: a click on the game
//                              takes it; a panel, the chat or the pause frees it)
//   input.on('look', fn(dx, dy))        mouse movement while the mouse is captured
//   input.on('lockchange', fn(locked))  the mouse was taken or freed (Esc frees it: a pause)
//
// Actions (the only names the rest of the game uses; keys can change here alone):
//   forward back left right   W S A D (and the arrow keys)
//   light                     left mouse button on the game view
//   heavy                     right mouse button on the game view (no context menu)
//   roll                      Space
//   guard                     Shift (held; a press just before a hit is a parry: FIGHT)
//   use                       E (talk, pick up)
//   chat                      Enter (open the chat with whoever is near: PEOPLE)
//   escape                    Esc (close the top panel, else pause/resume: main.js)
//   debug                     F3 (the frame-cost overlay)
//   ledger inventory character   L I C (GROWTH's windows; menu keys, below)
//   pick1 pick2 pick3 reroll  1 2 3 R (the level-up cards: GROWTH)
//   lockon                    Q or the middle mouse button (lock the view on a foe: main.js)
//   target                    Tab (the next foe while locked on)
// A mouse press on the HUD (a button, a panel) is never an attack: only presses whose target
// is the canvas count. Keys typed into a text box (the chat) are never actions, except Esc.
//
// MENU actions (ledger, inventory, character, pick1..3, reroll) never enter the held/pressed
// sets: they fire input.on() listeners only, also while the game is paused (a pause panel is
// open), and never while typing. Their owner listens with input.on('ledger', fn).

export const BINDINGS = Object.freeze({
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'roll',
  ShiftLeft: 'guard',
  ShiftRight: 'guard',
  KeyE: 'use',
  Enter: 'chat',
  NumpadEnter: 'chat',
  Escape: 'escape',
  F3: 'debug',
  KeyL: 'ledger',
  KeyI: 'inventory',
  KeyC: 'character',
  Digit1: 'pick1',
  Digit2: 'pick2',
  Digit3: 'pick3',
  Numpad1: 'pick1',
  Numpad2: 'pick2',
  Numpad3: 'pick3',
  KeyR: 'reroll',
  KeyQ: 'lockon',
  Tab: 'target',
});
export const MOUSE_BINDINGS = Object.freeze({ 0: 'light', 2: 'heavy' });
// Mouse buttons that are menu-like actions (on() listeners only).
export const MOUSE_MENU = Object.freeze({ 1: 'lockon' });
export const ACTIONS = Object.freeze([
  'forward',
  'back',
  'left',
  'right',
  'light',
  'heavy',
  'roll',
  'guard',
  'use',
  'chat',
  'escape',
  'debug',
  'ledger',
  'inventory',
  'character',
  'pick1',
  'pick2',
  'pick3',
  'reroll',
  'lockon',
  'target',
]);
// Actions that also fire while paused or while typing (handled by on() listeners).
const ALWAYS = new Set(['escape', 'debug']);
// Menu keys: on() listeners only, also while paused, never while typing.
export const MENU = new Set(['ledger', 'inventory', 'character', 'pick1', 'pick2', 'pick3', 'reroll', 'lockon', 'target']);

export function isTyping(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = (el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
}

export function createInput({ canvas = null, target = typeof window !== 'undefined' ? window : null, clock = () => 0, mouseLock = true } = {}) {
  const held = new Set();
  const pressedEdge = new Set();
  const releasedEdge = new Set();
  const pressTime = Object.create(null);
  const listeners = new Map();
  const mouse = { x: 0, y: 0, ndcX: 0, ndcY: 0, inside: false };
  const subs = [];
  const doc = typeof document !== 'undefined' ? document : null;
  const look = {
    locked: false,
    wanted: !!mouseLock,
    supported: !!(mouseLock && canvas && typeof canvas.requestPointerLock === 'function'),
    failed: 0, // refusals in a row (a browser that never grants it: clicks attack again)
    releasing: false,
    events: 0, // mouse movements seen while captured (checks)
  };

  const input = {
    enabled: true,
    mouse,
    down: (a) => held.has(a),
    pressed: (a) => pressedEdge.has(a),
    released: (a) => releasedEdge.has(a),
    pressedAt: (a) => (a in pressTime ? pressTime[a] : -Infinity),
    look,
    // Take the mouse for looking around (needs a click: browsers only grant it to a gesture).
    capture() {
      if (!look.supported || look.locked) return false;
      try {
        const r = canvas.requestPointerLock({ unadjustedMovement: true });
        if (r && typeof r.catch === 'function')
          r.catch(() => {
            // unadjustedMovement is not everywhere: try plain, then give up quietly
            try {
              const r2 = canvas.requestPointerLock();
              if (r2 && typeof r2.catch === 'function') r2.catch(() => look.failed++);
            } catch {
              look.failed++;
            }
          });
      } catch {
        look.failed++;
      }
      return true;
    },
    release() {
      if (!look.locked || !doc) return;
      look.releasing = true;
      try {
        doc.exitPointerLock?.();
      } catch {
        /* nothing held */
      }
    },
    // Tests and checks: turn the view as the mouse would.
    injectLook(dx, dy) {
      fire2('look', dx, dy);
    },
    axis() {
      const f = (held.has('forward') ? 1 : 0) - (held.has('back') ? 1 : 0);
      const r = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      return { forward: f, right: r };
    },
    on(action, fn) {
      let set = listeners.get(action);
      if (!set) listeners.set(action, (set = new Set()));
      set.add(fn);
      return () => set.delete(fn);
    },
    inject(action, isDown = true) {
      setAction(action, isDown);
    },
    endStep() {
      pressedEdge.clear();
      releasedEdge.clear();
    },
    // Forget everything held (focus lost, a pause, a restart): no key stays stuck down.
    clear() {
      for (const a of held) releasedEdge.add(a);
      held.clear();
      pressedEdge.clear();
    },
    // Move the mouse by hand (tests, bots): CSS px inside the canvas.
    pointAt(x, y, w = canvas?.clientWidth || 1, h = canvas?.clientHeight || 1) {
      mouse.x = x;
      mouse.y = y;
      mouse.ndcX = (x / w) * 2 - 1;
      mouse.ndcY = -((y / h) * 2 - 1);
      mouse.inside = true;
    },
    dispose() {
      for (const [t, type, fn, opts] of subs) t.removeEventListener(type, fn, opts);
      subs.length = 0;
      listeners.clear();
      held.clear();
    },
  };

  function fire(action, isDown) {
    const set = listeners.get(action);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(isDown, action);
      } catch (err) {
        console.error('[input]', action, err);
      }
    }
  }

  function fire2(action, a, b) {
    const set = listeners.get(action);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(a, b);
      } catch (err) {
        console.error('[input]', action, err);
      }
    }
  }

  function setAction(action, isDown) {
    if (!action) return;
    if (isDown) {
      if (held.has(action)) return; // key repeat
      held.add(action);
      pressedEdge.add(action);
      pressTime[action] = clock();
    } else {
      if (!held.has(action)) return;
      held.delete(action);
      releasedEdge.add(action);
    }
    if (isDown || listeners.has(action)) fire(action, isDown);
  }

  function listen(t, type, fn, opts) {
    if (!t?.addEventListener) return;
    t.addEventListener(type, fn, opts);
    subs.push([t, type, fn, opts]);
  }

  listen(target, 'keydown', (e) => {
    const action = BINDINGS[e.code];
    if (!action) return;
    if (ALWAYS.has(action)) {
      if (action === 'escape' || action === 'debug') e.preventDefault?.();
      if (!e.repeat) fire(action, true);
      return;
    }
    if (MENU.has(action)) {
      if (isTyping(e.target) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (action === 'target' && e.target && e.target !== canvas && e.target !== doc?.body && e.target.closest?.('button, a, [tabindex]')) return; // Tab still moves between a panel's buttons
      e.preventDefault?.();
      fire(action, true);
      return;
    }
    if (isTyping(e.target) || !input.enabled) return;
    e.preventDefault?.(); // Space and the arrows never scroll the page
    setAction(action, true);
  });
  listen(target, 'keyup', (e) => {
    const action = BINDINGS[e.code];
    if (!action || ALWAYS.has(action) || MENU.has(action)) return;
    setAction(action, false); // a release always counts, even while typing (no stuck keys)
  });
  listen(target, 'blur', () => input.clear());
  if (typeof document !== 'undefined') listen(document, 'visibilitychange', () => document.hidden && input.clear());

  if (canvas) {
    const place = (e) => {
      const r = canvas.getBoundingClientRect();
      input.pointAt(e.clientX - r.left, e.clientY - r.top, r.width || 1, r.height || 1);
    };
    listen(target, 'pointermove', (e) => {
      if (look.locked) {
        // the captured mouse looks around (the cursor stays where it was); a jump of hundreds of
        // pixels in one event is a browser glitch (a warp, a spike), never a hand
        const dx = e.movementX || 0;
        const dy = e.movementY || 0;
        if (Math.abs(dx) < 300 && Math.abs(dy) < 300) fire2('look', dx, dy);
        look.events++;
        return;
      }
      place(e);
    });
    listen(canvas, 'pointerleave', () => {
      if (!look.locked) mouse.inside = false;
    });
    if (doc) {
      listen(doc, 'pointerlockchange', () => {
        const was = look.locked;
        look.locked = doc.pointerLockElement === canvas;
        if (look.locked) look.failed = 0;
        const freedByUs = look.releasing;
        look.releasing = false;
        if (was !== look.locked) fire2('lockchange', look.locked, freedByUs);
      });
      listen(doc, 'pointerlockerror', () => {
        look.failed++;
      });
    }
    listen(canvas, 'pointerdown', (e) => {
      place(e);
      const menu = MOUSE_MENU[e.button];
      if (menu) {
        e.preventDefault?.();
        if (input.enabled !== false) fire(menu, true);
        return;
      }
      const action = MOUSE_BINDINGS[e.button];
      if (!action || !input.enabled) return;
      // the first click takes the mouse for looking around; it is not a swing
      if (look.wanted && look.supported && !look.locked && look.failed < 2 && e.button === 0) {
        e.preventDefault?.();
        input.capture();
        return;
      }
      e.preventDefault?.();
      try {
        canvas.focus?.({ preventScroll: true });
      } catch {
        /* focus is a nicety */
      }
      setAction(action, true);
    });
    listen(target, 'pointerup', (e) => {
      const action = MOUSE_BINDINGS[e.button];
      if (action) setAction(action, false);
    });
    listen(canvas, 'contextmenu', (e) => e.preventDefault());
  }

  return input;
}
