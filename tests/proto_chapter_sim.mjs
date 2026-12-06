// The whole chapter without a page (not a test file itself): every system the game installs
// (main.js SYSTEMS), WORLD's real place, the camera rig (so cut-ins run on the game's clock), a HUD
// whose pausing panels pause the game the way the page does, and a chapter bot that plays one
// first run at a person's pace: it looks around, talks to the three people (the hunter's ask, the
// peddler's gifts, the bandit), walks the path through the gate, fights the curs and the goblin
// with FIGHT's bots, takes its level-up picks, picks up loot, reads the sealed note, comes back for
// the reckoning and fights whoever turns on it. Used by tests/proto_merge.test.mjs (XP pace, the
// Ledger's time gates, the chapter's flow) and by a measurement script.
//
//   const S = await chapterGame({ seed, store, style });
//   const run = await S.playChapter({ maxMinutes: 30 });   // { ended, ending, minutes, level, stages… }
//   S.dispose();
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

globalThis.__THORNWOOD_NO_BOOT__ = true;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (p) => pathToFileURL(path.join(ROOT, 'proto/src', p)).href;

const THREE = await import('three');
const { createEvents } = await import(P('core/events.js'));
const { createMods } = await import(P('core/mods.js'));
const { createRng } = await import(P('core/rng.js'));
const { createStore } = await import(P('core/store.js'));
const { createEntities } = await import(P('core/entities.js'));
const { createInteractions } = await import(P('core/interact.js'));
const { createInput } = await import(P('core/input.js'));
const { createCameraRig } = await import(P('render/camera.js'));
const { spawnPlayer } = await import(P('entities/player.js'));
const worldMod = await import(P('world/index.js'));
const main = await import(P('main.js'));
const bots = await import(P('ai/bots.js'));

export const STEP = 1 / 60;

export function memoryBackend() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), map: m };
}

// A HUD without a page: panels and cards are kept by id; a panel that pauses pauses the game (as
// ui/hud.js does); every string shown is kept for the tests.
function pageHud(game) {
  const open = new Map();
  const hud = {
    text: [],
    calls: [],
    layer: null,
    slot: () => ({ innerHTML: '', appendChild() {}, classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => null }),
    banner(o) {
      hud.text.push(o.kicker, o.title, o.sub);
      hud.calls.push(['banner', o.title, game.loop.time]);
    },
    toast(t, o) {
      hud.text.push(t);
      hud.calls.push(['toast', t, game.loop.time, o?.tone]);
    },
    popup(t, o) {
      hud.text.push(t);
      hud.calls.push(['popup', t, game.loop.time, o?.tone]);
    },
    prompt() {},
    letterbox(on) {
      hud.calls.push(['letterbox', !!on, game.loop.time]);
    },
    panel(o) {
      if (open.has(o.id)) return open.get(o.id).h;
      const h = {
        id: o.id,
        el: null,
        body: null,
        closed: false,
        setTitle() {},
        close: (r = 'button') => {
          if (!open.has(o.id)) return;
          open.delete(o.id);
          h.closed = true;
          if (o.pauses) game.resume(`panel:${o.id}`);
          o.onClose?.(r);
        },
      };
      open.set(o.id, { h, o });
      if (o.pauses) game.pause(`panel:${o.id}`);
      hud.text.push(o.title || '');
      hud.calls.push(['panel', o.id, game.loop.time]);
      try {
        o.render?.(null, h);
      } catch {
        /* a render that needs a page */
      }
      return h;
    },
    card(o) {
      hud.text.push(o.kicker, o.title, ...(o.lines || []).map((l) => (typeof l === 'string' ? l : l.html)));
      return hud.panel({ pauses: true, ...o, buttons: o.buttons });
    },
    // press a card's button by its label (what a click does in the page)
    press(id, label) {
      const rec = open.get(id);
      if (!rec) return false;
      const b = (rec.o.buttons || []).find((x) => x.label === label);
      rec.h.close('button');
      b?.onClick?.();
      return true;
    },
    closePanel: (id, r = 'button') => (open.has(id) ? (open.get(id).h.close(r), true) : false),
    closeTop: () => {
      const ids = [...open.keys()];
      if (!ids.length) return false;
      open.get(ids[ids.length - 1]).h.close('escape');
      return true;
    },
    isOpen: (id) => open.has(id),
    panels: () => [...open.keys()],
    get: (id) => open.get(id)?.o,
    reset() {
      for (const id of [...open.keys()]) open.get(id)?.h.close('reset');
    },
    update() {},
    render() {},
  };
  return hud;
}

export async function chapterGame({ seed = 7, store = null, chat = 'offline', standIn = null } = {}) {
  const bus = createEvents();
  const reasons = new Set();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
  const rig = createCameraRig(camera);
  const game = {
    options: { skipIntro: true, chat },
    session: 0,
    seed,
    bus,
    mods: createMods(),
    store: store || createStore(memoryBackend()),
    rng: null,
    loop: { time: 0, timeScale: 1, get paused() { return reasons.size > 0; }, get pauseReasons() { return [...reasons]; } },
    get time() {
      return game.loop.time;
    },
    get paused() {
      return reasons.size > 0;
    },
    rig,
    three: { THREE, scene: new THREE.Scene(), camera },
    interact: createInteractions(),
    aim: { x: 0, z: 0, valid: false },
    errors: [],
    pause(r = 'manual') {
      reasons.add(r);
      game.input?.clear();
    },
    resume(r = 'manual') {
      reasons.delete(r);
    },
    cutin: (o) => rig.cutin(o),
    restart() {
      bus.emit('game:restart', { session: game.session });
      end();
      start();
    },
  };
  game.input = createInput({ target: null, clock: () => game.loop.time });
  game.hud = pageHud(game);
  if (standIn) globalThis.window = Object.assign(globalThis.window || {}, { __thornwoodStandIn: standIn });

  function start() {
    game.session++;
    game.rng = createRng((game.seed + game.session - 1) >>> 0);
    game.world = worldMod.install(game);
    game.entities = createEntities({ bus, mods: game.mods, world: game.world });
    game.player = spawnPlayer(game);
    rig.follow(game.player);
    rig.snap();
    game.systems = [];
    for (const [name, mod] of main.SYSTEMS) {
      game[name] = mod.install(game);
      game.systems.push(game[name]);
    }
    bus.emit('game:ready', { session: game.session });
  }
  function end() {
    game.hud.reset();
    for (const s of [...game.systems].reverse()) s.dispose?.();
    game.systems = [];
    game.entities.clear();
    game.world.dispose();
    game.mods.reset();
    bus.clear();
    reasons.clear();
    game.interact.clear();
    game.input.clear();
  }
  start();

  // One fixed step, in main.js's order (the player's intent is the bot's, set before).
  function step() {
    if (game.paused) return false;
    const t = game.loop.time;
    game.world.update?.(STEP, t);
    for (const s of game.systems) {
      try {
        s.update?.(STEP, t);
      } catch (err) {
        game.errors.push(`${s.name}: ${err.message}`);
      }
    }
    const use = game.interact.resolve(game.player);
    game.lastUse = use;
    if (use && game.input.pressed('use')) use.use(game);
    game.entities.integrate(STEP, t);
    rig.update(STEP, { pointerX: null });
    game.input.endStep();
    game.loop.time = t + STEP;
    return true;
  }

  const S = { game, step, end, start, dispose: end };
  S.playChapter = (o) => playChapter(S, o);
  return S;
}

// ---------------------------------------------------------------- the chapter bot

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// A first run at a person's pace (style: 'varied' | 'habit' | 'patient': how it fights the goblin;
// the curs and the people it fights with the varied bot). Returns what happened, in game minutes.
// pace 'human': the reading, typing and looking around of a first run; 'quick': a hurried one.
// style 'first': a first-timer's habit (always a light opener, always rolling left) until the
// goblin's counters hurt, then varied play. mercy: 'finish' | 'spare' the beaten goblin.
export async function playChapter(S, { style = 'first', pace = 'human', mercy = 'finish', maxMinutes = 30, talk = true, sayTo = {}, trace = null } = {}) {
  const human = pace === 'human';
  const g = S.game;
  const bus = g.bus;
  const out = { style, levels: [], xp: [], stages: [], picks: 0, beats: [], foughtGoblin: null, escapes: 0, ending: null, ended: false, minutes: 0, errors: g.errors };
  const at = () => +(g.loop.time / 60).toFixed(2);
  bus.on('growth:level', (e) => out.levels.push({ level: e.level, min: at() }));
  bus.on('xp:gain', (e) => out.xp.push({ amount: e.amount, reason: e.reason, min: at() }));
  bus.on('ledger:stage', (e) => out.stages.push({ stage: e.stage, name: e.name, min: at() }));
  bus.on('story:beat', (e) => out.beats.push({ beat: e.beat, min: at() }));
  bus.on('foe:seen', (e) => e.foe?.data?.ai?.kind === 'goblin' && out.foughtGoblin == null && (out.foughtGoblin = at()));
  bus.on('foe:escaped', () => out.escapes++);
  out.counts = {};
  for (const n of ['ai:outadapted', 'ai:habit', 'ai:learned', 'ai:intent', 'person:join', 'person:attack', 'combat:spare', 'combat:finish', 'ledger:line', 'ledger:foresight', 'ledger:flicker', 'person:discord']) bus.on(n, () => (out.counts[n] = (out.counts[n] || 0) + 1));
  bus.on('chapter:end', (e) => {
    out.ended = true;
    out.ending = e.ending;
    out.minutes = at();
  });
  const limit = maxMinutes * 60;
  const p = () => g.player;
  let bot = null;
  const tick = async () => {
    // the pick: a person reads the three cards (no game time passes) and takes the first
    if (g.hud.isOpen('levelup')) {
      const c = g.growth.held && g.growth.test?.core?.offer?.();
      const cards = c?.cards || [];
      if (cards.length) {
        g.growth.pick(cards[0].id);
        out.picks++;
      } else g.hud.closePanel('levelup');
      await new Promise((r) => setImmediate(r));
    }
    // any other card that pauses (the fallen card): get up
    if (g.hud.isOpen('fallen')) g.combat?.retry?.();
    if (g.hud.isOpen('hook')) g.hud.press('hook', 'Back to the village edge');
    if (bot) {
      g.ai.test.bot = bot.step;
    } else if (g.ai?.test) g.ai.test.bot = null;
    const moved = S.step();
    if (!moved && g.paused && !g.hud.isOpen('levelup')) {
      // a pausing card we do not know: close it
      g.hud.closeTop();
    }
    if (++ticks % 120 === 0) {
      if (trace && ticks % 600 === 0) trace(`t ${g.loop.time.toFixed(1)} ${g.story.beat} p(${p().pos.x.toFixed(1)},${p().pos.z.toFixed(1)}) hp ${p().hp} paused ${g.loop.pauseReasons.join(',')} panels ${g.hud.panels().join(',')} lvl ${g.growth.level} stage ${g.ledger.stage}`);
      await new Promise((r) => setImmediate(r));
    }
  };
  let ticks = 0;
  const still = () => {
    p().intent.move.x = p().intent.move.z = 0;
  };
  const waitFor = async (sec) => {
    const t0 = g.loop.time;
    await tick();
    while (g.loop.time - t0 < sec && g.loop.time < limit && !out.ended) {
      still();
      await tick();
    }
  };
  // walk toward a point the way a person would (through the gate: WORLD's route)
  const walkTo = async (to, near = 1.2, cap = 60) => {
    const t0 = g.loop.time;
    await tick(); // every call moves time: no loop of the bot can spin in place
    while (dist(p().pos, to) > near && g.loop.time - t0 < cap && g.loop.time < limit && !out.ended) {
      if (hostileNear(7)) await fight();
      const w = g.world.route(p().pos, to, p().radius);
      const dx = w.x - p().pos.x;
      const dz = w.z - p().pos.z;
      const l = Math.hypot(dx, dz) || 1;
      p().intent.move.x = dx / l;
      p().intent.move.z = dz / l;
      p().intent.face = Math.atan2(dx, dz);
      await tick();
    }
    still();
  };
  const awakeFoes = () => g.entities.ofKind('foe').filter((e) => e.alive && !e.removed && e.data?.ai?.mode !== 'flee' && e.data?.ai?.mode !== 'idle' && e.data?.ai?.mode !== 'hold');
  const turned = () => (g.people?.list?.() || []).filter((e) => e.alive && !e.removed && e.kind === 'person' && g.people.settled()[e.id] === 'fighting');
  const hostileNear = (r) => [...awakeFoes(), ...turned()].some((e) => dist(e.pos, p().pos) < r);
  const fightBot = (type) =>
    bots.createBot(type, {
      seed: g.seed * 7 + out.picks,
      targets: (game) => [...game.entities.ofKind('foe'), ...turned()],
    });
  // fight whatever engages it until nothing hostile is near (the goblin with the chosen style)
  let learnt = false;
  async function fight(cap = 240) {
    const t0 = g.loop.time;
    let goblinSeen = false;
    await tick(); // always a step: never a loop that does not move time
    while (hostileNear(12) && g.loop.time - t0 < cap && p().alive && !out.ended && g.loop.time < limit) {
      const gob = awakeFoes().find((e) => e.data?.ai?.kind === 'goblin' && dist(e.pos, p().pos) < 12);
      if (gob && style === 'first' && !learnt && p().hp < p().hpMax * 0.6) learnt = true;
      const want = gob ? (style === 'first' ? (learnt ? 'varied' : 'habit') : style) : 'varied';
      if (!bot || bot.type !== want) bot = fightBot(want);
      if (gob) goblinSeen = true;
      await tick();
    }
    bot = null;
    for (const a of ['light', 'heavy', 'roll', 'guard']) g.input.inject(a, false);
    still();
    return goblinSeen;
  }
  // E, but only on what it means to use (a person presses E on the thing the prompt names)
  async function pressUse(prefix = '') {
    await tick();
    if (prefix && !String(g.lastUse?.id || '').startsWith(prefix)) return false;
    g.input.inject('use', true);
    await tick();
    g.input.inject('use', false);
    await tick();
    return true;
  }
  // the beaten goblin: strike it down for good, or let it go
  async function settleBeaten() {
    const down = g.entities.ofKind('foe').find((e) => !e.alive && !e.removed && e.data?.fight?.spareable && !e.data.fight.spared && !e.data.fight.finished);
    if (!down) return;
    await walkTo(down.pos, 1.2, 10);
    if (mercy === 'spare') {
      await pressUse('spare:');
      return;
    }
    p().intent.face = Math.atan2(down.pos.x - p().pos.x, down.pos.z - p().pos.z);
    for (let i = 0; i < 40 && !down.data.fight.finished && !down.removed; i++) {
      p().intent.face = Math.atan2(down.pos.x - p().pos.x, down.pos.z - p().pos.z);
      g.input.inject('light', i % 20 === 0);
      await tick();
    }
    g.input.inject('light', false);
  }
  async function pickUpLoot() {
    for (let i = 0; i < 6; i++) {
      const offers = [];
      for (const e of g.entities.all()) if (e.kind === 'pickup' && !e.removed) offers.push(e);
      const item = offers.find((e) => dist(e.pos, p().pos) < 12);
      if (!item) return;
      await walkTo(item.pos, 0.8, 15);
      await pressUse('loot:');
      if (human) await waitFor(2); // a look at what it is
    }
  }
  async function chat(id, lines, read = 7) {
    const who = g.people.get(id);
    if (!who || !who.alive || who.removed) return;
    await walkTo(who.pos, 2.0, 40);
    g.people.open(id);
    await waitFor(read); // reading their first words
    for (const said of lines) {
      await waitFor(human ? 3 + said.length * 0.22 : 2); // typing
      const r = g.people.talk(id, said);
      while (!(await Promise.race([r.then(() => true), new Promise((res) => setImmediate(() => res(false)))]))) await tick();
      await waitFor(read); // reading the reply
    }
    g.people.close();
  }

  // ---- the edge: look around, talk to the three people ----
  const read = human ? 8 : 2;
  await waitFor(human ? 12 : 2);
  if (talk) {
    await chat('hunter', sayTo.hunter || (human ? ['Evening. Who are you?', 'What happened to the travellers on the path?', 'I promise I will clear the curs from your snare line.'] : ['I promise I will clear the curs from your snare line.']), read);
    await chat('peddler', sayTo.peddler || (human ? ['Hello there. What do you sell?', 'Thank you, that is kind of you.'] : ['Thank you.']), read);
    await chat('bandit', sayTo.bandit || (human ? ['Evening. Why are you watching me?', 'I mean no trouble.'] : ['Evening.']), read);
  }
  // ---- the path and the clearing ----
  const goblinPost = g.world.spawns.goblin;
  const waypoints = [g.world.spawns.gate, { x: 2.3, z: 16 }, { x: 0.8, z: 22 }, { x: -1, z: 28 }, { x: 0, z: 34 }];
  for (const w of waypoints) {
    await walkTo(w, 1.5, 40);
    await waitFor(human ? 5 : 1); // a look around
    if (hostileNear(12)) {
      await fight();
      await settleBeaten();
      await pickUpLoot();
      if (human) await waitFor(4);
    }
  }
  // the clearing: the goblin (it may flee and come back later remembering you)
  const t0 = g.loop.time;
  while (!g.story.note() && g.loop.time - t0 < 9 * 60 && !out.ended && g.loop.time < limit) {
    const gob = g.entities.ofKind('foe').find((e) => e.data?.ai?.kind === 'goblin' && e.alive && !e.removed);
    if (hostileNear(12)) {
      await fight();
      await settleBeaten();
      await pickUpLoot();
    } else if (gob) await walkTo(gob.pos, 2.5, 20);
    else {
      // it fled: look around the clearing for it, as a person would
      const spot = { x: goblinPost.x + Math.sin(g.loop.time * 0.3) * 6, z: goblinPost.z - 2 };
      await walkTo(spot, 1.5, 12);
      await waitFor(3);
    }
    if (!p().alive) await waitFor(2);
  }
  await settleBeaten();
  await pickUpLoot();
  // the hook: read the sealed note
  const note = g.story.note();
  if (note) {
    await walkTo(note, 0.9, 30);
    for (let i = 0; i < 3 && g.story.note() && !g.story.beat.startsWith('hook'); i++) await pressUse('story:note');
    await waitFor(4);
    if (g.hud.isOpen('hook')) g.hud.press('hook', 'Back to the village edge');
  }
  // ---- the reckoning: back at the edge, walk up to the peddler ----
  await walkTo({ x: 1, z: 4 }, 1.5, 90);
  const r0 = g.loop.time;
  while (!out.ended && g.loop.time - r0 < 4 * 60 && g.loop.time < limit) {
    if (hostileNear(9)) {
      await fight(90);
      continue;
    }
    const ped = g.people.get('peddler');
    if (ped && ped.alive && !ped.removed) await walkTo(ped.pos, 1.4, 6);
    else await waitFor(1);
  }
  await waitFor(3);
  out.level = g.growth.level;
  out.totalXp = g.growth.total;
  out.stage = g.ledger.stage;
  out.minutes = out.minutes || at();
  out.goblinMemory = !!g.ai?.memory?.();
  return out;
}
