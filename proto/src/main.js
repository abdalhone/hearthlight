// Thornwood Edge: the 2.5D test game's boot (proto/DESIGN.md §1–2). BASE owns this file. The
// other builders never need to edit it: each fills its own module's install(game) (the
// SYSTEMS list below). If a seam truly needs a change here, keep it small and inside a marked
// HOOK POINT, so four branches merge cleanly.
//
// One page, one `game` object (window.__thornwood for checks). The parts that live for the
// whole page (renderer, loop, input, HUD shell, store) are made once; a SESSION (world,
// entities, the player, every system) is made by startSession() and torn down by
// endSession(), so "Play again" (game.restart) starts clean and keeps only the store.

import { createEvents } from './core/events.js';
import { createLoop } from './core/loop.js';
import { createInput } from './core/input.js';
import { createRng } from './core/rng.js';
import { createStore } from './core/store.js';
import { createMods } from './core/mods.js';
import { createEntities } from './core/entities.js';
import { createInteractions } from './core/interact.js';
import { createRenderer, WebGLUnavailable } from './render/renderer.js';
import { createCameraRig, pickLockTarget, nextLockTarget } from './render/camera.js';
import { createActorsView } from './render/actors_view.js';
import { setActorFactory } from './render/billboard.js';
import { start3d, make as make3d, status as status3d } from './render/actors3d/index.js';
import { createFx3d } from './render/actors3d/fx3d.js';
import { createAimView } from './render/aimview.js';
import { scatter, LAYOUT_SEED } from './world/layout.js';
import { createHud, escapeHtml } from './ui/hud.js';
import { spawnPlayer, controlPlayer } from './entities/player.js';
import * as world from './world/index.js';
import * as ai from './ai/index.js';
import * as combat from './combat/index.js';
import * as people from './people/index.js';
import * as story from './story/index.js';
import * as growth from './growth/index.js';
import * as ledger from './ledger/index.js';
import * as sound from './audio/index.js';
import { HOWTO } from './story/index.js';

export const VERSION = 'thornwood-0.1';

// ---- HOOK POINT: systems --------------------------------------------------------------------
// Installed in this order every session, and updated in this order every fixed step, after
// the player controller (WASD and aim) and before movement (entities.integrate). Each module
// exports install(game) returning { name, update?(dt, t), render?(alpha, realDt), dispose?() }
// plus its own API, reachable as game.<name> (DESIGN §2). The world is installed first, apart.
export const SYSTEMS = [
  ['ai', ai], // FIGHT: brains choose intents (they see last step's world)
  ['combat', combat], // FIGHT: the player's and everyone's actions resolve
  ['people', people], // PEOPLE: moods, talk, allies
  ['story', story], // PEOPLE: the chapter's beats
  ['growth', growth], // GROWTH: XP, levels, picks, loot
  ['ledger', ledger], // GROWTH: the Ledger reads what the fight learned
  ['sound', sound], // SOUND: hears everything above (its engine and the Settings screen live for the page)
];
// ---- end HOOK POINT -------------------------------------------------------------------------

export function readOptions(search = typeof location !== 'undefined' ? location.search : '') {
  const q = new URLSearchParams(search || '');
  const num = (k) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : null);
  return {
    skipIntro: q.has('skipintro'),
    seed: num('seed'),
    debug: q.has('debug'),
    chat: q.get('chat') || 'auto', // PEOPLE: 'auto' | 'offline' | 'standin'
    quality: q.get('quality') || 'auto',
    mouselock: q.get('mouselock') !== '0', // 0: the mouse stays free and aims (no looking around)
  };
}

export function boot(mount = document.getElementById('thornwood')) {
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'thornwood';
    document.body.appendChild(mount);
  }
  mount.classList.add('tw-root');
  const options = readOptions();

  let r;
  try {
    r = createRenderer(mount, {
      maxDpr: options.quality === 'low' ? 1 : undefined,
    });
  } catch (err) {
    showNoWebGL(mount, err);
    return null;
  }

  const bus = createEvents();
  const store = createStore();
  const mods = createMods({
    warn: options.debug ? (m) => console.warn(m) : null,
  });
  const rig = createCameraRig(r.camera);
  // the 3D characters: parsed in the background; billboards until they are ready (or for good
  // with ?quality=low or without the models on the page)
  setActorFactory((look, o) => make3d(look, o));
  start3d({ quality: options.quality });
  let forest = null; // the forest's trees, for the camera's collision (the same seeded scatter)

  const game = {
    version: VERSION,
    options,
    session: 0,
    seed: options.seed ?? (Date.now() ^ 0x5eed) & 0x7fffffff,
    bus,
    store,
    mods,
    rig,
    three: {
      THREE: r.THREE,
      renderer: r.renderer,
      scene: r.scene,
      camera: r.camera,
      canvas: r.canvas,
    },
    renderer: r,
    rng: null,
    world: null,
    entities: null,
    player: null,
    view: null,
    aim: { x: 0, z: 0, valid: false },
    interact: createInteractions(),
    _aimLast: { x: -1, y: -1, t: -1e9 },
    systems: [],
    errors: [],
    get time() {
      return game.loop.time;
    },
    get paused() {
      return game.loop.paused;
    },
    pause(reason = 'manual') {
      game.input?.release?.();
      const first = game.loop.pause(reason);
      game.input.clear();
      if (first) bus.emit('game:pause', { reason });
    },
    resume(reason = 'manual') {
      const was = game.loop.paused;
      const free = game.loop.resume(reason);
      game.input.endStep();
      if (was && free) bus.emit('game:resume', { reason });
    },
    cutin: (opts) => rig.cutin(opts),
    restart() {
      bus.emit('game:restart', { session: game.session });
      endSession();
      startSession();
    },
  };

  game.loop = createLoop({
    update: (dt, t) => update(dt, t),
    render: (alpha, realDt) => render(alpha, realDt),
    onError: (where, err) => report(`loop:${where}`, err),
  });
  game.input = createInput({ canvas: r.canvas, clock: () => game.loop.time, mouseLock: options.mouselock });
  game.hud = createHud(mount, {
    pause: (why) => game.pause(why),
    resume: (why) => game.resume(why),
    project: (p, w, h) => rig.toScreen(p, w, h),
    onChange: (kind, id) => {
      if (kind === 'open') game.input.release(); // a panel needs the cursor
      bus.emit(kind === 'open' ? 'hud:open' : 'hud:close', { id });
    },
  });
  const debugEl = document.createElement('pre');
  debugEl.className = 'tw-debug';
  debugEl.hidden = !options.debug;
  mount.appendChild(debugEl);

  function report(where, err) {
    console.error(`[thornwood] ${where}:`, err);
    if (game.errors.length < 50)
      game.errors.push({
        where,
        message: String(err?.message || err),
        at: game.loop?.time ?? 0,
      });
  }

  // ---- the session ----
  function startSession() {
    game.session++;
    game.rng = createRng((game.seed + game.session - 1) >>> 0);
    game.world = world.install(game);
    game.entities = createEntities({ bus, mods, world: game.world });
    game.player = spawnPlayer(game);
    rig.follow(game.player);
    rig.lockOn(null);
    heardLock = null;
    if (!forest) forest = scatter(LAYOUT_SEED, { quality: options.quality === 'low' ? 'low' : 'high' }).trees;
    rig.setWorld({ colliders: game.world.colliders, trees: forest, groundAt: game.world.groundAt });
    rig.snap();
    game.view = createActorsView({
      scene: r.scene,
      entities: game.entities,
      bus,
      clock: () => game.loop.time,
      isGuarding: (e) => !!game.combat?.isGuarding?.(e),
    });
    game.fx3d = createFx3d(game);
    // a talk turns the view to show the person over your shoulder
    bus.on('talk:open', ({ person } = {}) => rig.setFocus(person || null));
    bus.on('talk:close', () => rig.setFocus(null));
    rig.setFocus(null);
    game.aimView = createAimView(game, mount);
    game.systems = [];
    for (const [name, mod] of SYSTEMS) {
      let sys;
      try {
        sys = mod.install(game) || {};
      } catch (err) {
        report(`install:${name}`, err);
        sys = { name, failed: true };
      }
      sys.name = sys.name || name;
      game[name] = sys;
      game.systems.push(sys);
    }
    bus.emit('game:ready', { session: game.session });
  }

  function endSession() {
    game.hud.reset(); // first: panels' onClose(reason 'reset') run while their systems still exist
    for (const s of [...game.systems].reverse()) {
      try {
        s.dispose?.();
      } catch (err) {
        report(`dispose:${s.name}`, err);
      }
    }
    game.systems = [];
    game.fx3d?.dispose();
    game.aimView?.dispose();
    game.view?.dispose();
    game.entities?.clear();
    try {
      game.world?.dispose?.();
    } catch (err) {
      report('dispose:world', err);
    }
    mods.reset();
    bus.clear();
    game.loop.resumeAll();
    game.interact.clear();
    game.input.clear();
    for (const k of SYSTEMS.map(([n]) => n)) game[k] = null;
    game.player = null;
  }

  let heardLock = null; // the lock the player last heard taken (Q, middle, Tab)
  // ---- one fixed step ----
  function update(dt, t) {
    if (game.player) controlPlayer(game, game.player);
    try {
      game.world?.update?.(dt, t);
    } catch (err) {
      report('update:world', err);
    }
    for (const s of game.systems) {
      if (!s.update) continue;
      try {
        s.update(dt, t);
      } catch (err) {
        report(`update:${s.name}`, err);
      }
    }
    // E: the one thing to use here (DESIGN §2.6)
    const use = game.interact.resolve(game.player);
    game.hud.prompt(use ? use.label : null, use?.key || 'E');
    if (use && game.input.pressed('use')) {
      try {
        use.use(game);
      } catch (err) {
        report(`use:${use.id}`, err);
      }
    }
    game.entities.integrate(dt, t);
    // the free mouse (?mouselock=0) swings the view toward the pointer, as in the first version
    const m = game.input.mouse;
    rig.update(dt, { pointerX: !options.mouselock && m.inside ? m.ndcX : null });
    // the lock ends on its own (the foe falls, runs out of range): heard like Q letting go
    if (heardLock && !rig.locked) {
      heardLock = null;
      bus.emit('camera:lock', { target: null });
    }
    game.hud.update(dt);
    game.input.endStep();
  }

  // ---- one drawn frame ----
  let dbgTick = 0;
  function render(alpha, realDt) {
    rig.apply(alpha, realDt);
    try {
      game.world?.render?.(alpha, realDt);
    } catch (err) {
      report('render:world', err);
    }
    game.view.render(alpha, rig);
    game.fx3d?.render(alpha, realDt);
    game.aimView?.render(realDt);
    for (const s of game.systems) {
      if (!s.render) continue;
      try {
        s.render(alpha, realDt);
      } catch (err) {
        report(`render:${s.name}`, err);
      }
    }
    r.render();
    game.hud.render(r.width, r.height);
    if (!debugEl.hidden && ++dbgTick % 15 === 0) debugEl.textContent = debugText();
  }

  function debugText() {
    const s = game.loop.stats;
    const i = r.info();
    return [
      `fps ${s.fps.toFixed(0)}  frame ${s.frameMs.toFixed(1)} ms`,
      `cpu ${s.cpuMs.toFixed(2)} ms (max ${s.cpuMaxMs.toFixed(1)})  upd ${s.updateMs.toFixed(2)}  ren ${s.renderMs.toFixed(2)}`,
      `draws ${i.calls}  tris ${i.triangles}  tex ${i.textures}`,
      `${i.w}x${i.h} @${i.pixelRatio}  ents ${game.entities.count()}  t ${game.loop.time.toFixed(1)}`,
      `3d ${status3d()} (${game.view?.count3d?.() ?? 0})  cam ${rig.distance.toFixed(1)} m${rig.locked ? '  locked' : ''}${game.input.look.locked ? '  mouse' : ''}`,
      game.loop.paused ? `paused: ${game.loop.pauseReasons.join(', ')}` : '',
      game.errors.length ? `errors ${game.errors.length}: ${game.errors[game.errors.length - 1].where}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  // ---- pause, Esc, the hidden tab ----
  function openPause() {
    if (game.hud.isOpen('pause')) return;
    game.hud.card({
      id: 'pause',
      kicker: 'Paused',
      title: 'Thornwood Edge',
      lines: HOWTO,
      className: 'tw-card-pause',
      buttons: [
        { label: 'Resume', primary: true },
        {
          label: 'Play again',
          onClick: () => setTimeout(() => game.restart(), 0),
        },
      ],
    });
  }
  game.openPause = openPause;
  game.input.on('escape', () => {
    if (game.hud.closeTop()) return;
    openPause();
  });
  // ---- mouse look, lock-on ----
  game.input.on('look', (dx, dy) => {
    if (game.loop.paused) return;
    rig.look(dx, dy);
  });
  game.input.on('lockchange', (locked, byUs) => {
    // Esc frees the mouse (the browser keeps that key): that is a pause
    if (!locked && !byUs && !game.loop.paused && !game.hud.panels().length) openPause();
  });
  game.input.on('lockon', () => {
    if (game.loop.paused || !game.player) return;
    const was = rig.locked;
    if (rig.locked) rig.lockOn(null);
    else rig.lockOn(pickLockTarget(game.player, game.entities.all(), rig.yaw));
    if ((rig.locked || null) !== (was || null)) bus.emit('camera:lock', { target: rig.locked || null });
    heardLock = rig.locked || null;
  });
  game.input.on('target', () => {
    if (game.loop.paused || !game.player || !rig.locked) return;
    const was = rig.locked;
    rig.lockOn(nextLockTarget(game.player, rig.locked, game.entities.all(), rig.yaw) || rig.locked);
    if (rig.locked !== was) bus.emit('camera:lock', { target: rig.locked });
    heardLock = rig.locked || null;
  });
  game.input.on('debug', () => {
    debugEl.hidden = !debugEl.hidden;
    if (!debugEl.hidden) debugEl.textContent = debugText();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      game.pause('hidden');
      openPause();
    } else game.resume('hidden');
  });
  r.canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      rig.zoom(Math.sign(e.deltaY));
    },
    { passive: false },
  );
  rig.on('cutin', (c) => {
    if (c.letterbox) game.hud.letterbox(true);
    bus.emit('camera:cutin', { target: c.target, until: c.until });
  });
  rig.on('cutout', () => {
    game.hud.letterbox(false);
    bus.emit('camera:cutout', {});
  });

  // Checks and tests: the whole game, plus a compact readout (scripts/proto_check.mjs).
  game.debug = {
    text: debugText,
    snapshot: () => ({
      version: VERSION,
      session: game.session,
      time: game.loop.time,
      paused: game.loop.paused,
      pauseReasons: game.loop.pauseReasons,
      stats: { ...game.loop.stats },
      render: r.info(),
      entities: game.entities.all().map((e) => ({
        id: e.id,
        kind: e.kind,
        x: +e.pos.x.toFixed(2),
        z: +e.pos.z.toFixed(2),
        anim: e.anim,
        hp: e.hp,
        alive: e.alive,
      })),
      billboards: game.view.count(),
      actors3d: { status: status3d(), count: game.view.count3d?.() ?? 0 },
      camera: { yaw: +rig.yaw.toFixed(3), pitch: +rig.pitch.toFixed(3), distance: +rig.distance.toFixed(2), locked: rig.locked?.id || null, mouse: !!game.input.look.locked, collision: rig.collisionDistance },
      panels: game.hud.panels(),
      systems: game.systems.map((s) => ({
        name: s.name,
        placeholder: !!s.placeholder,
        failed: !!s.failed,
      })),
      errors: game.errors.slice(),
    }),
  };
  window.__thornwood = game;

  startSession();
  game.loop.start();
  if (document.hidden) {
    game.pause('hidden');
    openPause();
  }
  r.canvas.focus({ preventScroll: true });
  return game;
}

function showNoWebGL(mount, err) {
  mount.classList.add('tw-root');
  const box = document.createElement('div');
  box.className = 'tw-panel-wrap tw-modal';
  box.innerHTML = `<section class="tw-panel tw-card"><div class="tw-panel-body"><div class="tw-card-kicker">Thornwood Edge</div><h1 class="tw-card-heading">3D graphics are off</h1><p class="tw-card-line">This test game draws its world with WebGL, and this browser did not allow it. Turn on hardware acceleration in the browser's settings, or try another browser, then reload.</p><p class="tw-card-line tw-muted">${escapeHtml(err?.message || '')}</p></div></section>`;
  mount.appendChild(box);
  window.__thornwood = {
    failed: 'webgl',
    message: String(err?.message || err),
    isWebGLError: err instanceof WebGLUnavailable,
  };
}

if (typeof document !== 'undefined' && !globalThis.__THORNWOOD_NO_BOOT__) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => boot(), { once: true });
  else boot();
}
