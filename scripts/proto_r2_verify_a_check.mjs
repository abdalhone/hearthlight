// Thornwood Edge, round 2 verifier A's browser check: the goblin played against like a person who
// tries to break it, in Chromium at 1280x720 and 1920x1080, with real keys and the mouse.
//
//   node scripts/proto_r2_verify_a_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//
//   keys:    real keyboard and mouse against the live goblin at the build you meet it with, the
//            Ledger at Tallies (a stage Play again keeps): stand still, mash, hold one rhythm,
//            spam one roll side, turtle behind the guard, roll back on every wind-up. Watched every
//            step in the page: its brain never holds a press it has not seen (220 ms), every blow
//            that finds you came after a red wind-up of 0.3 s or more, and every line on the
//            Ledger's page names a plan the goblin holds (a dropped one gone within a check). A
//            screenshot of the Ledger after each.
//   duels:   in the page, stepped: 12 rounds per bot against one goblin that keeps what it learned,
//            wins per round window (the bots of tests/proto_duel_sim.mjs and the back-roll habit);
//            a readout of the numbers drawn over the game for the screenshot
//   change:  a player who changes habits, the Ledger at Tallies: the page against the model (before
//            the duels, so the page holds one goblin's lines)
//   errors:  no page error
// Screenshots at deviceScaleFactor 1 into --out. Exit 1 on a failed check. Heavy: run it alone.
// Run from an older checkout (the same file copied there) it still runs: what that build lacks
// (the brain's own model, the Ledger's page hook) is read the old way and reported.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-r2-verify-a');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
const ONLY = (opt('--only') || 'keys,duels,change').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}
const botsJs = (await build({ entryPoints: [path.join(HERE, 'proto/src/ai/bots.js')], bundle: true, format: 'iife', globalName: '__twBots', write: false, logLevel: 'silent' })).outputFiles[0].text;
const { GEAR } = await import(pathToFileURL(path.join(HERE, 'proto/src/growth/data.js')).href);
const BUILD = { level: 3, stats: { strength: 2, vitality: 2 }, cards: ['keenEdge', 'thickSkin'], gear: ['wolftooth'], gearDefs: { wolftooth: GEAR.find((x) => x.base === 'wolftooth') } };
const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);
const { pageWait } = await import(pathToFileURL(path.join(HERE, 'scripts/proto_wait.mjs')).href);

const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
let PAGE = null;
const wait = pageWait(() => PAGE);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/dist/proto/`;

async function launch() {
  for (const args of [[], ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']]) {
    const browser = await chromium.launch({ args });
    const page = await browser.newPage();
    const gl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
    await page.close();
    if (gl) return { browser, gl: args.length ? 'swiftshader' : 'default' };
    await browser.close();
  }
  throw new Error('no WebGL in headless Chromium');
}
const { browser, gl } = await launch();
console.log(`WebGL: ${gl}`);
const summary = { gl, sizes: {} };

// In-page: the staging (as the fight check does it), the watchers, stepped duels, a readout.
const HELPERS = `
window.__vA = (() => {
  const g = () => window.__thornwood;
  function place(e, x, z) { e.pos.x = e.prev.x = x; e.pos.z = e.prev.z = z; }
  function clearFoes() { for (const e of g().entities.ofKind('foe')) g().entities.remove(e); g().entities.integrate(0, g().loop.time); }
  function reset(gob, at) {
    const p = g().player;
    p.alive = true; p.hp = p.hpMax; p.stamina = p.staminaMax; p.busy = null; p.anim = 'idle'; p.animHold = 0;
    place(p, at.x, at.z); p.facing = 0; p.intent.face = 0;
    if (p.data.fight) p.data.fight.blindUntil = 0;
    g().combat.guard(p, false);
    gob.alive = true; gob.removed = false; gob.hp = gob.hpMax; gob.stamina = gob.staminaMax; gob.busy = null;
    gob.anim = 'idle'; gob.animHold = 0; gob.speed = 3.3;
    gob.data.ai.mode = 'fight'; gob.data.fight.spared = false; gob.data.fight.finished = false; gob.data.fight.removeAt = null; gob.fx.alpha = 1;
    place(gob, at.x, at.z + 3.2);
    gob.brain && gob.brain.reset && gob.brain.reset();
    for (const a of ['light', 'heavy', 'roll', 'guard']) g().input.inject(a, false);
    g().ai.test.perception.clear();
  }
  function settlePicks() {
    const game = g();
    for (let i = 0; i < 8 && game.growth && game.growth.pending > 0; i++) {
      const o = game.growth.test.core.offer();
      if (!o || !o.cards.length) break;
      game.growth.pick(o.cards[0].id);
    }
    game.hud.closePanel('levelup');
  }
  function buildAt(spec) {
    const game = g(); const gr = game.growth; const core = gr.test.core;
    if (gr.level < spec.level) gr.test.xp([0, 0, 20, 50, 90, 140][spec.level] - gr.total);
    core.pending = 0; core.current = null; game.hud.closePanel('levelup');
    core.held.clear(); for (const id of spec.cards) core.held.set(id, 1);
    for (const st of Object.keys(core.stats)) core.stats[st] = spec.stats[st] || 0;
    for (const sl of Object.keys(core.slots)) core.slots[sl] = null;
    for (const b of spec.gear) { const item = core.makeItem(spec.gearDefs[b]); core.addItem(item); gr.equip(item.id); }
    const p = game.player; p.hp = p.hpMax; p.stamina = p.staminaMax;
    return { level: gr.level, hpMax: p.hpMax, damage: game.mods.value('player', 'damage', 3) };
  }
  // the lines on the Ledger's page: its own page when the build publishes one, else rebuilt as
  // its window picks them
  function pageLines() {
    const L = g().ledger;
    const page = L.test.page && L.test.page();
    if (page) return page.foes.flatMap((f) => f.lines);
    const shown = new Map();
    for (const l of L.lines()) shown.set(l.foeId + '|' + l.obsKey, l);
    const seen = new Set();
    return [...shown.values()].filter((l) => l.stage === L.stage && !seen.has(l.text) && seen.add(l.text)).slice(-3);
  }
  // watchers on one goblin
  let W = null;
  function watch(gob) {
    const game = g();
    const brainModel = (game.ai.test.seenModel && game.ai.test.seenModel(gob.id)) || game.ai.model(gob.id);
    W = { gob, thinks: 0, ahead: 0, aheadMax: 0, heard: [], windups: 0, minWindup: 9, noGlint: 0, hitsOnYou: 0, hitsNoWindup: 0, falseLongest: 0, falseWorst: '', since: new Map(), samples: 0, own: !!game.ai.test.seenModel, page: !!(game.ledger.test.page) };
    game.bus.on('player:token', (tk) => W && tk.foeId === W.gob.id && W.gob.alive && W.heard.push(tk.at));
    game.bus.on('combat:windup', ({ attacker, kind, at }) => {
      if (!W || attacker !== W.gob || kind === 'feint') return;
      const b = W.gob.busy; W.windups++;
      W.minWindup = Math.min(W.minWindup, b.dashAt - b.start);
      const gl = W.gob.data.fight.windupGlint; if (!gl || gl.to - gl.from < 0.3 - 1e-9) W.noGlint++;
    });
    game.bus.on('combat:hit', ({ attacker, target }) => {
      if (!W || attacker !== W.gob || target !== game.player) return;
      W.hitsOnYou++;
      const b = W.gob.busy; if (!b || !b.kind.startsWith('attack:') || b.dashAt - b.start < 0.3 - 1e-9) W.hitsNoWindup++;
    });
    const think = gob.brain.think;
    gob.brain.think = (v) => {
      if (W && W.gob === gob) {
        W.thinks++;
        const cut = v.t - v.delay;
        const old = W.heard.filter((at) => at <= cut + 1e-9).length;
        if (brainModel.samples > old) { W.ahead++; W.aheadMax = Math.max(W.aheadMax, brainModel.samples - old); }
      }
      return think(v);
    };
    // the Ledger's page against the snapshot, after every one of its updates
    const L = game.ledger; const up = L.update;
    L.update = (dt, t) => {
      const r = up.call(L, dt, t);
      if (!W) return r;
      // each line against ITS foe's snapshot now
      const snaps = new Map();
      const planNow = (l) => {
        if (!snaps.has(l.foeId)) { const s = game.ai.snapshot(l.foeId); snaps.set(l.foeId, s ? new Map(s.observations.map((o) => [o.key, o])) : new Map()); }
        const o = snaps.get(l.foeId).get(l.obsKey);
        return (o && o.plan) || null;
      };
      const now = new Set();
      for (const l of pageLines()) {
        if (!l.plan || planNow(l) === l.plan) continue;
        const k = l.foeId + '|' + l.obsKey + '|' + l.text; now.add(k);
        if (!W.since.has(k)) W.since.set(k, game.loop.time);
        const d = game.loop.time - W.since.get(k);
        if (d > W.falseLongest) { W.falseLongest = d; W.falseWorst = '"' + l.text + '" (plan now: ' + (planNow(l) || 'none') + (l.foeId !== W.gob.id ? ', an earlier goblin' : '') + ')'; }
      }
      for (const k of [...W.since.keys()]) if (!now.has(k)) W.since.delete(k);
      return r;
    };
    return W;
  }
  function report() {
    if (!W) return null;
    const game = g(); const s = game.ai.snapshot(W.gob.id);
    return { thinks: W.thinks, ahead: W.ahead, aheadMax: W.aheadMax, windups: W.windups, minWindup: W.minWindup, noGlint: W.noGlint, hitsOnYou: W.hitsOnYou, hitsNoWindup: W.hitsNoWindup, falseLongest: W.falseLongest, falseWorst: W.falseWorst, minSeen: game.ai.test.fair.minSeenAge, own: W.own, page: W.page,
      top: s ? s.observations.slice(0, 4).map((o) => o.key + ' x' + o.count + ' ' + (o.plan || '-')) : [],
      counters: s ? Object.fromEntries(Object.entries(s.counters).filter(([, c]) => c.uses).map(([k, c]) => [k, c.uses + '/' + c.landed + '/' + c.missed])) : {} };
  }
  // where the goblin is relative to the camera: the keys a person would hold to walk to it
  function toward(sign = 1) {
    const game = g(); const p = game.player; const gob = W.gob;
    const dx = (gob.pos.x - p.pos.x) * sign; const dz = (gob.pos.z - p.pos.z) * sign;
    const yaw = game.rig.yaw || 0;
    // camera-relative: forward is the camera's look along the ground
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -fz, rz = fx; // the camera's right (DESIGN §2.1: facing +z, +x is on the left)
    const f = dx * fx + dz * fz; const r = dx * rx + dz * rz;
    const keys = [];
    if (f > 0.3 * Math.hypot(f, r)) keys.push('KeyW'); else if (f < -0.3 * Math.hypot(f, r)) keys.push('KeyS');
    if (r > 0.3 * Math.hypot(f, r)) keys.push('KeyD'); else if (r < -0.3 * Math.hypot(f, r)) keys.push('KeyA');
    return keys;
  }
  function state() {
    const game = g(); const p = game.player; const gob = W.gob; const c = game.three.canvas;
    const keys = { toward: toward(1), away: toward(-1) };
    const s = game.rig.toScreen({ x: gob.pos.x, y: 0.7, z: gob.pos.z }, c.clientWidth, c.clientHeight);
    const b = gob.busy;
    return { ...keys, t: game.loop.time, d: Math.hypot(gob.pos.x - p.pos.x, gob.pos.z - p.pos.z), sx: s.x, sy: s.y, pAlive: p.alive, gAlive: gob.alive && !gob.removed && gob.data.ai.mode !== 'flee',
      windup: !!(b && b.kind && b.kind.startsWith('attack:') && game.loop.time < b.hitAt && b.k !== 'feint' || (b && b.k === 'feint')), windupStart: b && b.start, stamina: p.stamina, busy: !!p.busy, paused: game.loop.paused };
  }
  // stepped rounds in the page: the whole fight, game time only
  function rounds(type, n, seed, habit) {
    const game = g();
    game.pause('check');
    const quiet = { toast: game.hud.toast, popup: game.hud.popup, banner: game.hud.banner };
    game.hud.toast = game.hud.popup = game.hud.banner = () => document.createElement('div');
    clearFoes(); game.ai.forget();
    const gob = game.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
    game.ai.test.grow(gob); gob.hp = gob.hpMax;
    const bot = window.__twBots.createBot(type, { seed, habit });
    game.ai.test.bot = bot.step;
    const wins = [];
    for (let r = 0; r < n; r++) {
      reset(gob, { x: 0, z: 35 }); place(gob, 0, 40);
      let w = null;
      for (let i = 0; i < 90 * 60 && w == null; i++) {
        game.loop.stepOnce(1);
        if (!game.player.alive) w = 0; else if (!gob.alive || gob.removed || gob.data.ai.mode === 'flee') w = 1;
      }
      wins.push(w || 0);
    }
    game.ai.test.bot = null;
    for (const a of ['light', 'heavy', 'roll', 'guard']) game.input.inject(a, false);
    const s = game.ai.snapshot(gob.id);
    reset(gob, { x: 0, z: 35 });
    Object.assign(game.hud, quiet);
    while (game.hud.closeTop());
    game.resume('check');
    return { wins, top: s.observations.slice(0, 3).map((o) => o.key + ' ' + (o.plan || '-')), counters: Object.fromEntries(Object.entries(s.counters).filter(([, c]) => c.uses).map(([k, c]) => [k, c.uses + '/' + c.landed + '/' + c.missed])) };
  }
  // a readout over the game (for the screenshot): a title and rows
  function readout(title, head, rows, note) {
    let el = document.getElementById('vA-readout');
    if (!el) { el = document.createElement('div'); el.id = 'vA-readout'; document.body.appendChild(el); }
    el.style.cssText = 'position:fixed;left:16px;top:16px;z-index:99999;background:rgba(14,12,10,.92);color:#f1e6cf;font:14px/1.35 ui-monospace,monospace;padding:12px 14px;border:1px solid #8a6a3a;border-radius:6px;max-width:calc(100vw - 32px)';
    const cell = (x, h) => '<' + (h ? 'th' : 'td') + ' style="padding:2px 10px;text-align:' + (h ? 'left' : 'right') + '">' + x + '</' + (h ? 'th' : 'td') + '>';
    el.innerHTML = '<div style="font-weight:bold;margin-bottom:6px">' + title + '</div><table style="border-collapse:collapse">' +
      '<tr>' + head.map((h) => cell(h, true)).join('') + '</tr>' + rows.map((r) => '<tr>' + r.map((x, i) => (i ? cell(x) : cell(x, true))).join('') + '</tr>').join('') + '</table>' + (note ? '<div style="margin-top:6px;opacity:.85">' + note + '</div>' : '');
  }
  function clearReadout() { const el = document.getElementById('vA-readout'); if (el) el.remove(); }
  return { g, place, clearFoes, reset, settlePicks, buildAt, watch, report, toward, state, rounds, readout, clearReadout, pageLines };
})();
`;

async function open(size, query) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  // the Ledger at Tallies, as Play again keeps it (its stage and meter only)
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('thornwood:ledger', JSON.stringify({ v: 1, stage: 2, meter: 0, outadapts: 0, savedAt: 0 }));
      localStorage.removeItem('thornwood:goblin-memory');
    } catch {
      /* no storage */
    }
  });
  const page = await ctx.newPage();
  PAGE = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(base + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  await page.addScriptTag({ content: botsJs });
  await page.addScriptTag({ content: HELPERS });
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const fmt2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : String(x));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// One behaviour, played with real keys and the mouse for `secs` of game time (the game at a
// third of its speed, so a frame of software rendering is a short moment of play).
async function playKeys(page, box, kind, secs) {
  const S = (s) => page.evaluate(() => window.__vA.state()).then((x) => x);
  let st = await S();
  const t0 = st.t;
  const heldKeys = new Set();
  const hold = async (keys) => {
    for (const k of [...heldKeys]) if (!keys.includes(k)) {
      await page.keyboard.up(k);
      heldKeys.delete(k);
    }
    for (const k of keys) if (!heldKeys.has(k)) {
      await page.keyboard.down(k);
      heldKeys.add(k);
    }
  };
  const click = async (button = 'left') => {
    await page.mouse.down({ button });
    await sleep(20);
    await page.mouse.up({ button });
  };
  let last = -9;
  let lastRoll = -9;
  let answered = null;
  let opened = -9;
  if (kind === 'turtle') {
    await page.keyboard.down('ShiftLeft');
    heldKeys.add('ShiftLeft');
  }
  const w0 = Date.now();
  while (st.t - t0 < secs && st.pAlive && st.gAlive && Date.now() - w0 < secs * 60000) {
    if (st.paused) {
      // a level-up pick (the goblin beaten gives XP) holds the game: take it, as a person would
      await page.evaluate(() => {
        const vA = window.__vA;
        vA.settlePicks();
        while (vA.g().hud.closeTop());
      });
      await sleep(200);
      st = await S();
      continue;
    }
    if (!st.paused) await page.mouse.move(box.x + st.sx, box.y + st.sy); // aim at it, as a person does
    const { toward, away } = st;
    if (kind === 'still') await hold([]);
    else if (kind === 'mash') {
      // as fast as a hand goes: a click every 0.09 s of game time (the game slowed so the slow
      // frames of software rendering keep up with the clicks)
      await hold(st.d > 1.6 ? toward : []);
      if (st.d <= 2.0 && st.t - last >= 0.09) {
        last = st.t;
        await click();
      }
    } else if (kind === 'rhythm') {
      await hold(st.d > 1.6 ? toward : []);
      if (st.d <= 2.0 && st.t - last >= 0.45) {
        last = st.t;
        await click();
      }
    } else if (kind === 'rollspam') {
      // always the same side: A held (left of the camera) and Space whenever it can
      await hold(st.d > 3 ? toward : ['KeyA']);
      if (st.d <= 3.2 && st.t - lastRoll >= 0.6 && st.stamina >= 24) {
        lastRoll = st.t;
        await page.keyboard.press('Space');
      }
    } else if (kind === 'turtle') {
      await hold(['ShiftLeft', ...(st.d > 2.0 ? toward : [])]);
    } else if (kind === 'backroll') {
      // a light swing to open, and a roll straight back on every wind-up it sees
      if (st.windup && answered !== st.windupStart && st.stamina >= 24) {
        answered = st.windupStart;
        await hold(away);
        await page.keyboard.press('Space');
        opened = st.t;
      } else if (st.t - opened > 1.4) {
        await hold(st.d > 1.6 ? toward : []);
        if (st.d <= 1.7 && st.t - last >= 1.6) {
          last = st.t;
          await click();
          if (st.d <= 1.9) await sleep(60), await click();
        }
      } else await hold(st.d < 3 ? away : []);
    }
    st = await S();
  }
  await hold([]);
  return { secs: st.t - t0, playerDown: !st.pAlive, goblinDown: !st.gAlive };
}

for (const size of SIZES) {
  const tag = `@${size.name}`;
  // the free mouse (round 2's aim, still supported): its real clicks and key rhythms are what it
  // measures; with the captured mouse headless Chromium crawls and its renderer can crash once a
  // click takes the pointer lock (the 3D round's own checks cover the captured mouse)
  const { ctx, page, errors } = await open(size, '?skipintro&seed=7&mouselock=0');
  const box = await page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const sz = (summary.sizes[size.name] = {});
  const setup = await page.evaluate((spec) => {
    const vA = window.__vA;
    const game = vA.g();
    // the story stages the clearing (its curs and its goblin) once, here, so it stages nothing
    // later in the middle of a fight; then the clearing is the goblin's alone
    if (game.story && !game.story.placeholder) {
      game.story.go('path');
      game.story.go('clearing');
    }
    vA.settlePicks();
    const b = vA.buildAt(spec);
    vA.clearFoes();
    game.ai.forget();
    const gob = game.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
    game.ai.test.grow(gob);
    gob.hp = gob.hpMax;
    vA.reset(gob, { x: 0, z: 34 });
    vA.watch(gob);
    game.rig.snap();
    return { ...b, stage: game.ledger.stage, gob: gob.hpMax };
  }, BUILD);
  check(`setup${tag}: the build you meet it with, the Ledger at Tallies`, setup.level === 3 && setup.stage === 2, JSON.stringify(setup));

  if (ONLY.includes('keys')) {
    // ---- keys: the person who tries to break it ----
    await page.evaluate(() => (window.__thornwood.loop.timeScale = 0.35));
    sz.keys = {};
    for (const kind of ['still', 'mash', 'rhythm', 'rollspam', 'turtle', 'backroll']) {
      await page.evaluate(() => {
        const vA = window.__vA;
        const game = vA.g();
        const gob = game.entities.ofKind('foe').find((e) => e.data.ai?.kind === 'goblin' && !e.removed);
        vA.settlePicks();
        while (game.hud.closeTop());
        vA.reset(gob, { x: 0, z: 34 });
        game.rig.snap();
      });
      await wait(150);
      const tok0 = await page.evaluate(() => { const g = window.__thornwood; window.__vAtok = {}; if (!window.__vAtokOn) { window.__vAtokOn = true; g.bus.on('player:token', (tk) => (window.__vAtok[tk.token] = (window.__vAtok[tk.token] || 0) + 1)); } return 0; });
      await page.evaluate((k) => (window.__thornwood.loop.timeScale = k === 'mash' ? 0.06 : k === 'rhythm' ? 0.2 : 0.35), kind);
      const out = await playKeys(page, box, kind, kind === 'mash' ? 6 : kind === 'rhythm' ? 10 : 14);
      out.tokens = await page.evaluate(() => window.__vAtok);
      // the Ledger open over the fight (L), as a player reads it
      await page.evaluate(() => window.__thornwood.loop.timeScale = 1);
      await page.keyboard.press('KeyL');
      await wait(1500); // the ink writes itself on the wall clock: let it finish
      await shot(page, `keys-${kind}${tag}`);
      await page.keyboard.press('KeyL');
      await page.evaluate(() => (window.__thornwood.loop.timeScale = 0.35));
      const lines = await page.evaluate(() => window.__vA.pageLines().map((l) => l.text));
      sz.keys[kind] = { ...out, lines };
      console.log(`   ${kind}${tag}: ${out.secs.toFixed(1)} s of play, ${out.playerDown ? 'you fell' : out.goblinDown ? 'it fell' : 'both standing'}; your actions ${JSON.stringify(out.tokens)}; page: ${lines.join(' / ')}`);
    }
    await page.evaluate(() => (window.__thornwood.loop.timeScale = 1));
    const r = await page.evaluate(() => window.__vA.report());
    sz.keysReport = r;
    console.log(`   goblin after the keys${tag}: ${r.top.join(' | ')}; counters ${JSON.stringify(r.counters)}`);
    check(`keys${tag}: it saw you no sooner than 220 ms`, r.minSeen >= 0.22 - 1e-9, `youngest view ${fmt2(r.minSeen)} s over ${r.thinks} thinks`);
    check(`keys${tag}: its brain never held a press it had not seen yet`, r.ahead === 0, `${r.ahead} of ${r.thinks} thinks held up to ${r.aheadMax} unseen press(es)${r.own ? '' : ' (this build: its brain reads the live model)'}`);
    check(`keys${tag}: every blow wound up for 0.3 s or more with the red glint, and every one that found you`, r.windups > 5 && r.minWindup >= 0.3 - 1e-9 && r.noGlint === 0 && r.hitsNoWindup === 0, `${r.windups} wind-ups, shortest ${fmt2(r.minWindup)} s, ${r.noGlint} without glint; ${r.hitsOnYou} hits on you, ${r.hitsNoWindup} without a wind-up`);
    check(`keys${tag}: no line on the Ledger's page kept a plan the goblin had dropped (longer than one check)`, r.falseLongest <= 0.3, `longest ${fmt2(r.falseLongest)} s${r.falseWorst ? `: ${r.falseWorst}` : ''}`);
  }

  if (ONLY.includes('change')) {
    // ---- change: the Ledger's page while a player changes habits (stepped), then a look at it ----
    const res = await page.evaluate(() => {
      const vA = window.__vA;
      const game = vA.g();
      game.pause('check');
      const quiet = { toast: game.hud.toast, popup: game.hud.popup, banner: game.hud.banner };
      game.hud.toast = game.hud.popup = game.hud.banner = () => document.createElement('div');
      vA.clearFoes();
      game.ai.forget();
      const gob = game.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
      game.ai.test.grow(gob);
      gob.hp = gob.hpMax;
      const W = vA.watch(gob);
      const bot = window.__twBots.createBot('changer', { seed: 31 });
      game.ai.test.bot = bot.step;
      let stopAt = null;
      for (let r = 0; r < 8 && stopAt == null; r++) {
        vA.reset(gob, { x: 0, z: 35 });
        vA.place(gob, 0, 40);
        for (let i = 0; i < 90 * 60; i++) {
          game.loop.stepOnce(1);
          if (!game.player.alive || !gob.alive || gob.data.ai.mode === 'flee') break;
          // stop where a dropped plan has stayed on the page a while (an older build), or after 8 rounds
          if (W.falseLongest >= 2 && stopAt == null) {
            stopAt = game.loop.time;
            break;
          }
        }
      }
      game.ai.test.bot = null;
      for (const a of ['light', 'heavy', 'roll', 'guard']) game.input.inject(a, false);
      Object.assign(game.hud, quiet);
      while (game.hud.closeTop());
      game.player.alive = true;
      game.player.hp = game.player.hpMax;
      gob.alive = true;
      gob.hp = Math.max(gob.hp, 1);
      game.resume('check');
      game.ledger.open();
      const lines = vA.pageLines().filter((l) => l.foeId === gob.id).map((l) => {
        const s = game.ai.snapshot(l.foeId);
        const o = s && s.observations.find((x) => x.key === l.obsKey);
        return { text: l.text, plan: l.plan || null, now: (o && o.plan) || null };
      });
      return { stopAt, falseLongest: W.falseLongest, falseWorst: W.falseWorst, lines, switches: bot.stats.switches.length };
    });
    const rows = res.lines.map((l) => [l.text.length > 70 ? `${l.text.slice(0, 70)}…` : l.text, l.plan || '-', l.now || '-', !l.plan || l.plan === l.now ? 'true' : 'FALSE']);
    await page.evaluate(({ rows, res }) => window.__vA.readout('The Ledger’s page against the goblin’s model now (a player who changes habits)', ['line on the page', 'its plan', 'model now', ''], rows, `a dropped plan stayed on the page up to ${res.falseLongest.toFixed(2)} s`), { rows, res });
    await wait(300);
    await shot(page, `change${tag}`);
    await page.evaluate(() => window.__vA.clearReadout());
    sz.change = res;
    check(`change${tag}: every plan on the Ledger's page is one the goblin holds (a dropped one gone within a check)`, res.falseLongest <= 0.3 && res.lines.length > 0 && res.lines.every((l) => !l.plan || l.plan === l.now), `longest ${fmt2(res.falseLongest)} s${res.falseWorst ? `: ${res.falseWorst}` : ''}; ${res.switches} habit changes`);
  }

  if (ONLY.includes('duels')) {
    // ---- duels: wins per round window, stepped in the page ----
    const bots = [
      ['masher', null],
      ['habit', null],
      ['clicker', null],
      ['varied', null],
      ['patient', null],
      ['changer', null],
      ['habit', { opener: 'light', answer: 'back' }],
    ];
    const rows = [];
    sz.duels = {};
    for (const [type, habit] of bots) {
      const name = habit ? 'back-roll' : type;
      const wins = Array.from({ length: 12 }, () => []);
      let last = null;
      for (const seed of [3, 11]) {
        const r = await page.evaluate(({ type, seed, habit }) => window.__vA.rounds(type, 12, seed, habit), { type, seed, habit });
        r.wins.forEach((w, i) => wins[i].push(w));
        last = r;
      }
      const w = (a, b) => mean(wins.slice(a, b).flat());
      sz.duels[name] = { r1to3: w(0, 3), r4to6: w(3, 6), r7to12: w(6, 12), all: w(0, 12), top: last.top, counters: last.counters };
      rows.push([name, fmt2(w(0, 3)), fmt2(w(3, 6)), fmt2(w(6, 12)), fmt2(w(0, 12))]);
      console.log(`   ${name.padEnd(9)}${tag}: r1-3 ${fmt2(w(0, 3))} r4-6 ${fmt2(w(3, 6))} r7-12 ${fmt2(w(6, 12))} all ${fmt2(w(0, 12))}; ${last.top.join(' | ')}`);
    }
    await page.evaluate(({ rows }) => window.__vA.readout('The goblin, 12 rounds x 2 goblins per bot (the typical build): the share of rounds the bot WON', ['bot', 'rounds 1-3', '4-6', '7-12', 'all'], rows, 'in the page, stepped on the game clock; one goblin keeps what it learned from round to round'), { rows });
    await wait(200);
    await shot(page, `duels${tag}`);
    await page.evaluate(() => window.__vA.clearReadout());
    const D = sz.duels;
    check(`duels${tag}: a masher and a one-habit player lose more over time`, D.masher.r7to12 <= 0.2 && D.habit.r1to3 >= 0.5 && D.habit.r7to12 <= 0.35 && D.clicker.r7to12 <= 0.35 && D['back-roll'].r7to12 < D['back-roll'].r1to3, `masher ${fmt2(D.masher.r7to12)}, habit ${fmt2(D.habit.r1to3)} -> ${fmt2(D.habit.r7to12)}, clicker ${fmt2(D.clicker.r7to12)}, back-roll ${fmt2(D['back-roll'].r1to3)} -> ${fmt2(D['back-roll'].r7to12)}`);
    check(`duels${tag}: a varied, a patient player and one who changes when countered win`, D.varied.all >= 0.75 && D.patient.all >= 0.7 && D.changer.all >= 0.65, `varied ${fmt2(D.varied.all)}, patient ${fmt2(D.patient.all)}, changer ${fmt2(D.changer.all)}`);
  }

  check(`errors${tag}: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

await browser.close();
server.close();
await writeFile(path.join(OUT, 'summary.json'), JSON.stringify({ results, summary }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots and summary.json in ${OUT}`);
process.exit(failed.length ? 1 : 0);
