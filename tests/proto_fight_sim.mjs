// A headless arena for FIGHT's tests (not a test file itself): the real combat and AI systems,
// BASE's entities, mods, events, rng and store, WORLD's placeholder ground, a fake HUD, and the
// same fixed step as proto/src/main.js. Bots play the player (proto/src/ai/bots.js).
//
//   const A = await arena({ seed, store, place: 'clearing' });
//   const gob = A.game.ai.spawn('goblin', { x: 0, z: 42, facing: Math.PI });
//   A.run(60, bot)          // seconds of game time; returns { winner, t }
//   A.step(n)
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (p) => pathToFileURL(path.join(ROOT, 'proto/src', p)).href;

const { createEvents } = await import(P('core/events.js'));
const { createMods } = await import(P('core/mods.js'));
const { createRng } = await import(P('core/rng.js'));
const { createStore } = await import(P('core/store.js'));
const { createEntities } = await import(P('core/entities.js'));
const { createInteractions } = await import(P('core/interact.js'));
const { createInput } = await import(P('core/input.js'));
const world = await import(P('world/index.js'));
const ai = await import(P('ai/index.js'));
const combat = await import(P('combat/index.js'));
const bots = await import(P('ai/bots.js'));
const THREE = await import('three');

export { bots };
export const STEP = 1 / 60;

export function memoryBackend() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    map: m,
  };
}

export function fakeHud() {
  const open = new Map();
  const hud = {
    calls: [],
    slot: () => ({ innerHTML: '', appendChild() {} }),
    banner(o) {
      hud.calls.push(['banner', o]);
    },
    toast(t, o) {
      hud.calls.push(['toast', t, o?.tone]);
    },
    popup(t, o) {
      hud.calls.push(['popup', t, o?.tone]);
    },
    prompt() {},
    letterbox() {},
    panel(o) {
      const h = { id: o.id, close: (r = 'closed') => (open.delete(o.id), o.onClose?.(r)) };
      open.set(o.id, h);
      hud.calls.push(['panel', o.id, !!o.pauses]);
      return h;
    },
    card(o) {
      return hud.panel({ pauses: true, ...o });
    },
    closePanel: (id, r) => (open.has(id) ? (open.get(id).close(r), true) : false),
    closeTop: () => false,
    isOpen: (id) => open.has(id),
    panels: () => [...open.keys()],
  };
  return hud;
}

export async function arena({ seed = 7, store = null, playerAt = { x: 0, z: 35 }, systems = ['ai', 'combat'] } = {}) {
  const bus = createEvents();
  const game = {
    options: { skipIntro: true, chat: 'offline' },
    session: 1,
    seed,
    bus,
    mods: createMods(),
    store: store || createStore(memoryBackend()),
    rng: createRng(seed),
    loop: { time: 0, paused: false, timeScale: 1 },
    input: null,
    hud: fakeHud(),
    interact: createInteractions(),
    three: { THREE, scene: new THREE.Scene() },
    rig: { yaw: 0, shake() {}, snap() {} },
    pause() {},
    resume() {},
    cutin: () => Promise.resolve(true),
    restart() {},
  };
  game.input = createInput({ target: null, clock: () => game.loop.time });
  game.world = world.install(game);
  game.entities = createEntities({ bus, mods: game.mods, world: game.world });
  game.player = game.entities.add({ id: 'player', kind: 'player', team: 'player', name: 'You', pos: { ...playerAt }, facing: 0, speed: 3.6, turnRate: 22, radius: 0.34, hp: 30, stamina: 100 });
  const mods = { ai, combat };
  for (const name of systems) game[name] = mods[name].install(game);
  const A = {
    game,
    bus,
    step(n = 1, bot = null) {
      for (let i = 0; i < n; i++) {
        const t = game.loop.time;
        if (bot && game.ai) game.ai.test.bot = bot.step;
        for (const name of systems) game[name].update?.(STEP, t);
        const use = game.interact.resolve(game.player);
        if (use && game.input.pressed('use')) use.use(game);
        game.entities.integrate(STEP, t);
        game.input.endStep();
        game.loop.time = t + STEP;
      }
    },
    // Run until someone falls, or `seconds` pass. Returns { winner: 'player'|'foe'|null, t }.
    fight(seconds, bot, foe) {
      const t0 = game.loop.time;
      while (game.loop.time - t0 < seconds) {
        A.step(1, bot);
        if (!game.player.alive) return { winner: 'foe', t: game.loop.time - t0 };
        if (foe && (!foe.alive || foe.removed || foe.data.ai.mode === 'flee')) return { winner: 'player', t: game.loop.time - t0, fled: foe.data.ai.mode === 'flee' };
      }
      return { winner: null, t: game.loop.time - t0 };
    },
    // A new round with the same foe (and what it learned): both back on their feet, apart.
    reset(foe, playerAt2 = playerAt) {
      const p = game.player;
      p.alive = true;
      p.hp = p.hpMax;
      p.stamina = p.staminaMax;
      p.busy = null;
      p.pos.x = p.prev.x = playerAt2.x;
      p.pos.z = p.prev.z = playerAt2.z;
      p.data.fight.blindUntil = 0;
      game.combat.guard(p, false);
      if (foe) {
        foe.alive = true;
        foe.removed = false;
        foe.hp = foe.hpMax;
        foe.stamina = foe.staminaMax;
        foe.busy = null;
        foe.data.ai.mode = 'fight';
        foe.data.fight.spared = false;
        foe.data.fight.finished = false;
        foe.data.fight.removeAt = null;
        foe.speed = 3.3;
        foe.pos.x = foe.prev.x = playerAt2.x;
        foe.pos.z = foe.prev.z = playerAt2.z + 5;
        foe.brain?.reset?.();
      }
      for (const a of ['light', 'heavy', 'roll', 'guard']) game.input.inject(a, false);
      game.ai?.test?.perception?.clear(); // a new round: what it saw before is gone (as on Get up)
      A.step(1);
    },
    dispose() {
      for (const name of [...systems].reverse()) game[name].dispose?.();
      game.world.dispose();
    },
  };
  return A;
}
