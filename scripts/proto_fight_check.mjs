// Thornwood Edge, FIGHT's browser check (proto/DESIGN.md §7–§8, §14): the built test game in
// Chromium at 1280x720 and 1920x1080, played with the keyboard and the mouse, plus bots.
//
//   node scripts/proto_fight_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//
//   threat:   walking up to the curs, then the goblin: the THREAT banner (and the goblin's cut-in)
//   kit:      real mouse and keys on a held target: a light combo in rhythm (left clicks on the
//             combo's glow), a mash (fast clicks), a heavy (right click, slow wind-up), a roll
//             (D + Space: a roll to your right), a guard (Shift) that blocks, a parry
//   learning: in the page, stepped: the fixed-habit bot (opens with a light swing, rolls left)
//             against three fresh goblins; its opener is countered more over time and it loses
//             more; then a varied bot and a patient bot, each against a fresh goblin, win
//   live:     the habit bot fights the goblin in real time; screenshots of a wind-up; frame cost
//   blind:    thrown dirt murks the screen; fallen: the "You fell" card, Get up
//   memory:   the goblin flees and escapes; after a reload it comes back: "It remembers you"
//   errors:   no page error, no system error
// Screenshots at deviceScaleFactor 1 into --out. Exit 1 on a failed check. Heavy: run it alone.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-fight-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}
// the bots are test code: bundled here and put into the page, never into the game
const botsJs = (await build({ entryPoints: [path.join(HERE, 'proto/src/ai/bots.js')], bundle: true, format: 'iife', globalName: '__twBots', write: false, logLevel: 'silent' })).outputFiles[0].text;

const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);

const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
// Every wait is on the game's own clock (DESIGN §6.6): with the full world in software rendering
// game time runs at half the wall clock or less. PAGE is the page the check works on now.
let PAGE = null;
const { pageWait } = await import(pathToFileURL(path.join(HERE, 'scripts/proto_wait.mjs')).href);
const wait = pageWait(() => PAGE);

const server = await startServer(0);
const port = server.address().port;
const base = `http://127.0.0.1:${port}/dist/proto/`;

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

// In-page helpers: an event recorder, a held target, stepped bot rounds.
const HELPERS = `
window.__twCheck = (() => {
  const g = () => window.__thornwood;
  const log = [];
  let wired = null;
  function wire() {
    const game = g();
    if (wired === game.bus) return;
    wired = game.bus;
    for (const n of ['player:token', 'combat:windup', 'combat:hit', 'combat:miss', 'combat:guard', 'combat:parry', 'combat:roll', 'foe:seen', 'foe:flee', 'foe:escaped', 'foe:return', 'combat:down', 'combat:retry', 'ai:intent', 'ai:learned'])
      game.bus.on(n, (e) => log.push({ n, t: game.loop.time, token: e.token, combo: e.combo, mash: e.mash, kind: e.kind, at: e.at, hitAt: e.hitAt, att: e.attacker?.kind, ent: (e.entity || e.foe)?.kind, tgt: e.target?.kind, first: e.first, remembers: e.remembers, broken: e.broken, perfect: e.perfect, dodgedBy: e.dodgedBy, plan: e.plan }));
  }
  function place(e, x, z) { e.pos.x = e.prev.x = x; e.pos.z = e.prev.z = z; }
  function clearFoes() { for (const e of g().entities.ofKind('foe')) g().entities.remove(e); g().entities.integrate(0, g().loop.time); }
  function goblin() { return g().entities.ofKind('foe').find((e) => e.data.ai && e.data.ai.kind === 'goblin' && !e.removed); }
  function reset(gob, at) {
    const p = g().player;
    p.alive = true; p.hp = p.hpMax; p.stamina = p.staminaMax; p.busy = null; p.anim = 'idle'; p.animHold = 0;
    place(p, at.x, at.z);
    if (p.data.fight) p.data.fight.blindUntil = 0;
    g().combat.guard(p, false);
    gob.alive = true; gob.removed = false; gob.hp = gob.hpMax; gob.stamina = gob.staminaMax; gob.busy = null;
    gob.anim = 'idle'; gob.animHold = 0; gob.speed = 3.3;
    gob.data.ai.mode = 'fight'; gob.data.fight.spared = false; gob.data.fight.finished = false; gob.data.fight.removeAt = null; gob.fx.alpha = 1;
    place(gob, at.x, at.z + 5);
    gob.brain && gob.brain.reset && gob.brain.reset();
    for (const a of ['light', 'heavy', 'roll', 'guard']) g().input.inject(a, false);
  }
  return {
    log, wire,
    clear() { log.length = 0; },
    since(t) { return log.filter((x) => x.t >= t); },
    place, clearFoes, goblin,
    // the merged game: GROWTH's level-up picks wait for a lull and then pause; a check of the
    // kit takes every waiting pick first (the first card) so none opens mid-check
    settlePicks() {
      const game = g();
      for (let i = 0; i < 8 && game.growth && game.growth.pending > 0; i++) {
        const o = game.growth.test.core.offer();
        if (!o || !o.cards.length) break;
        game.growth.pick(o.cards[0].id);
      }
      game.hud.closePanel('levelup');
    },
    // the merged game: the story stages the curs and the goblin as you walk the path (DESIGN §13)
    stage() {
      const game = g();
      if (game.story && !game.story.placeholder && !game.ai.foes().length) {
        game.story.go('path');
        game.story.go('clearing');
      }
    },
    // a target that stands still: a bramble cur held in place, a long way from dying
    target(dist = 1.5) {
      const game = g();
      clearFoes();
      const p = game.player;
      place(p, 0, 20); p.facing = 0; p.intent.face = 0;
      const e = game.ai.spawn('bramble', { x: 0, z: 20 + dist, facing: Math.PI });
      e.data.ai.mode = 'hold';
      e.hp = e.hpMax = 999;
      game.rig.snap();
      return e.id;
    },
    screenOf(id) {
      const game = g();
      const e = game.entities.get(id) || game.player;
      const c = game.three.canvas;
      const s = game.rig.toScreen({ x: e.pos.x, y: 0.7, z: e.pos.z }, c.clientWidth, c.clientHeight);
      return { x: s.x, y: s.y };
    },
    // stepped rounds: the whole fight runs inside the page, game time only (fast, exact)
    rounds(type, n, seed, seconds = 90) {
      const game = g();
      wire();
      game.pause('check');
      // stepped rounds run thousands of steps in one go: keep their toasts and pop-ups off screen
      const quiet = { toast: game.hud.toast, popup: game.hud.popup, banner: game.hud.banner };
      game.hud.toast = game.hud.popup = game.hud.banner = () => document.createElement('div');
      clearFoes();
      game.ai.forget();
      const gob = game.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
      const bot = window.__twBots.createBot(type, { seed });
      game.ai.test.bot = bot.step;
      const wins = [];
      const detail = [];
      for (let r = 0; r < n; r++) {
        reset(gob, { x: 0, z: 35 });
        const t0 = game.loop.time;
        let w = null;
        for (let i = 0; i < seconds * 60 && w == null; i++) {
          game.loop.stepOnce(1);
          if (!game.player.alive) w = 0;
          else if (!gob.alive || gob.removed || gob.data.ai.mode === 'flee') w = 1;
        }
        wins.push(w || 0);
        detail.push((w ? (gob.data.ai.mode === 'flee' ? 'F' : 'W') : 'L') + Math.round(game.loop.time - t0) + 's p' + Math.round(game.player.hp) + ' g' + Math.round(gob.hp) + (game.hud.panels().length ? ' [' + game.hud.panels().join(',') + ']' : ''));
      }
      game.ai.test.bot = null;
      for (const a of ['light', 'heavy', 'roll', 'guard']) game.input.inject(a, false);
      const snap = game.ai.snapshot(gob.id);
      const win = (k) => { const out = []; const ws = bot.stats.windows; for (let i = 0; i + k <= ws.length; i += k) out.push(ws.slice(i, i + k).filter((x) => x.countered).length / k); return out; };
      const rl = bot.stats.rollLog; const rolls = []; for (let i = 0; i + 8 <= rl.length; i += 8) rolls.push(rl.slice(i, i + 8).filter((x) => x.punished).length / 8);
      reset(gob, { x: 0, z: 35 });
      game.player.alive = true;
      Object.assign(game.hud, quiet);
      // the rounds' wins give XP: a level-up pick (GROWTH) may be waiting; it waits closed
      while (game.hud.closeTop());
      game.resume('check');
      return {
        wins, detail, countered: win(6), rolls,
        openers: bot.stats.openers, sidestepped: bot.stats.sidestepped,
        top: snap.observations.slice(0, 4).map((o) => o.key + ' x' + o.count + ' ' + Math.round(o.confidence * 100) + '% ' + (o.plan || '-')),
        counters: Object.fromEntries(Object.entries(snap.counters).filter(([, c]) => c.uses).map(([k, c]) => [k, c.uses + '/' + c.landed])),
        fair: { minSeenAge: game.ai.test.fair.minSeenAge, windupMin: Math.min(...game.ai.test.fair.windups.map((w) => w.hitAt - w.at)) },
      };
    },
    // real time: a bot fights the goblin while the page runs (screenshots)
    live(type, seed) {
      const game = g();
      wire();
      const gob = goblin() || game.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
      reset(gob, { x: 0, z: 35 });
      const bot = window.__twBots.createBot(type, { seed });
      game.ai.test.bot = bot.step;
      game.rig.snap();
      return gob.id;
    },
    stopBot() { g().ai.test.bot = null; for (const a of ['light', 'heavy', 'roll', 'guard']) g().input.inject(a, false); },
  };
})();
`;

async function open(size, query) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  PAGE = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  // the free mouse (the first version's aim): the captured mouse's path is proto_3d_check.mjs's
  await page.goto(base + query + '&mouselock=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  await page.addScriptTag({ content: botsJs });
  await page.addScriptTag({ content: HELPERS });
  await page.evaluate(() => window.__twCheck.wire());
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const T = (page) => page.evaluate(() => window.__thornwood.loop.time);
// until fn() holds in the page, or capSec seconds of GAME time pass (DESIGN §6.6)
// (time held behind a pausing card counts as wall time, so a card never makes it wait forever)
async function untilGame(page, fn, capSec) {
  const t0 = await T(page);
  const w0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn).catch(() => false)) return true;
    const paused = await page.evaluate(() => window.__thornwood.paused).catch(() => false);
    if ((await T(page)) - t0 >= capSec || (paused && Date.now() - w0 >= capSec * 1000) || Date.now() - w0 >= capSec * 8000) return false;
    await wait(100);
  }
}
const since = (page, t) => page.evaluate((t0) => window.__twCheck.since(t0), t);
const fmt = (a) => a.map((x) => (typeof x === 'number' ? x.toFixed(2) : x)).join(' ');
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

for (const size of SIZES) {
  const tag = `@${size.name}`;
  const { ctx, page, errors } = await open(size, '?skipintro&seed=7');
  const box = await page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  await page.evaluate(() => window.__twCheck.stage());
  const sys = await page.evaluate(() => ({ ai: !window.__thornwood.ai.placeholder, combat: !window.__thornwood.combat.placeholder, foes: window.__thornwood.ai.foes().map((e) => e.data.ai.kind) }));
  check(`load${tag}: FIGHT's systems are in, the clearing is staged`, sys.ai && sys.combat && sys.foes.filter((k) => k === 'bramble').length === 3 && sys.foes.includes('goblin'), sys.foes.join(','));

  // ---- threat: the curs, then the goblin ----
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__twCheck.place(g.player, 0, 21);
    g.player.facing = 0;
    g.rig.snap();
  });
  await wait(700);
  const banner1 = await page.evaluate(() => document.querySelector('.tw-slot-banner')?.innerText || '');
  await shot(page, `threat-cur${tag}`);
  check(`threat${tag}: the curs' THREAT banner on first sight`, /threat/i.test(banner1) && /Bramble Cur/.test(banner1), banner1.replace(/\n/g, ' | '));
  // the curs come: let a varied bot deal with them in real time for a moment (a picture of a fight)
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.ai.test.bot = window.__twBots.createBot('varied', { seed: 5 }).step;
  });
  await wait(2500);
  await shot(page, `curs${tag}`);
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__twCheck.stopBot();
    for (const e of g.ai.foes()) if (e.data.ai.kind === 'bramble') g.combat.damage(e, 999, { source: g.player });
  });
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__twBanners = [];
    const b = g.hud.banner;
    g.hud.banner = (o) => (window.__twBanners.push([o.kicker, o.title, o.sub].filter(Boolean).join('\n')), b(o));
  });
  // the last cur's finishing cut-in (WORLD) runs out, and the level-up picks are taken
  await page.waitForFunction(() => !window.__thornwood.rig.cutting, null, { timeout: 20000 }).catch(() => {});
  await wait(400);
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__twCheck.settlePicks();
    while (g.hud.closeTop()); // a level-up pick may have opened (GROWTH): it waits
    const p = g.player;
    p.hp = p.hpMax;
    window.__twCheck.place(p, 0, 30.5);
    p.facing = 0;
    g.rig.snap();
  });
  const tg0 = await T(page);
  await wait(500);
  await shot(page, `threat-goblin${tag}`);
  // the banner as shown (its fade is on the wall clock: at 4 fps it can be gone by the time we look)
  const banner2 = await page.evaluate(() => ({ text: document.querySelector('.tw-slot-banner')?.innerText || window.__twBanners?.slice(-1)[0] || '', letterbox: document.querySelector('.tw-letterbox-top')?.classList.contains('tw-on') }));
  const seen = (await page.evaluate(() => window.__twCheck.log)).filter((x) => x.n === 'foe:seen');
  const bannerVisible = await page.evaluate(() => +getComputedStyle(document.querySelector('.tw-slot-banner')).opacity);
  check(`threat${tag}: the goblin's banner over its cut-in`, /Thornwood Goblin/.test(banner2.text) && /watches how you fight/i.test(banner2.text) && banner2.letterbox && bannerVisible > 0.5 && seen.filter((x) => x.first).length === 2, `${banner2.text.replace(/\n/g, ' | ')}; letterbox ${banner2.letterbox}; banner opacity ${bannerVisible}; first sightings ${seen.filter((x) => x.first).length}`);
  await wait(1600);

  // ---- kit: real mouse and keys on a held target ----
  await page.evaluate(() => window.__twCheck.settlePicks());
  const tid = await page.evaluate(() => window.__twCheck.target(1.5));
  await wait(400);
  const aim = await page.evaluate((id) => window.__twCheck.screenOf(id), tid);
  await page.mouse.move(box.x + aim.x, box.y + aim.y, { steps: 3 });
  await wait(300);
  let t0 = await T(page);
  await page.mouse.down({ button: 'left' });
  await wait(30);
  await page.mouse.up({ button: 'left' });
  for (let i = 0; i < 2; i++) {
    await page.waitForFunction(() => window.__thornwood.combat.comboState().open, null, { timeout: 10000 }).catch(() => {});
    await page.mouse.down({ button: 'left' });
    await wait(30);
    await page.mouse.up({ button: 'left' });
  }
  await wait(250);
  await shot(page, `kit-combo${tag}`);
  await wait(500);
  let ev = await since(page, t0);
  const combos = ev.filter((x) => x.n === 'player:token' && x.token === 'light').map((x) => x.combo);
  const hits = ev.filter((x) => x.n === 'combat:hit' && x.att === 'player' && x.tgt === 'foe').length;
  check(`kit${tag}: three left clicks in rhythm make a three-swing combo that lands`, combos.join(',') === '1,2,3' && hits >= 3, `combo ${combos.join(',')}, hits ${hits}`);
  // a mash: clicks faster than the rhythm. In software rendering a frame takes ~170 ms of wall
  // time, longer than the rhythm itself, so the game runs at 0.3x for these clicks (the mash rule
  // is in game time; the clicks are real and quick)
  await page.evaluate(() => (window.__thornwood.loop.timeScale = 0.3));
  t0 = await T(page);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 5; i++) {
    await page.mouse.down({ button: 'left' });
    await sleep(25);
    await page.mouse.up({ button: 'left' });
    await sleep(35);
  }
  await page.evaluate(() => (window.__thornwood.loop.timeScale = 1));
  await wait(1200);
  ev = await since(page, t0);
  const mashed = ev.filter((x) => x.n === 'player:token' && x.token === 'light');
  check(`kit${tag}: clicking faster than the rhythm is a mash (sloppy swings start over)`, mashed.some((x) => x.mash) && mashed.every((x) => x.combo === 1), mashed.map((x) => `${x.combo}${x.mash ? 'm' : ''}`).join(','));
  // heavy: right click
  t0 = await T(page);
  await page.mouse.down({ button: 'right' });
  await wait(30);
  await page.mouse.up({ button: 'right' });
  await wait(120);
  await shot(page, `kit-heavy${tag}`);
  await wait(900);
  ev = await since(page, t0);
  const hw = ev.find((x) => x.n === 'combat:windup' && x.kind === 'heavy');
  check(`kit${tag}: a right click is a heavy with a slow, readable wind-up`, hw && hw.hitAt - hw.at >= 0.45, hw ? `wind-up ${(hw.hitAt - hw.at).toFixed(2)} s` : 'none');
  // roll: D + Space (facing north, D is your right)
  t0 = await T(page);
  await page.keyboard.down('KeyD');
  await wait(60);
  // Watched every frame from before the press (the roll lasts 0.4 s of game time, at least five
  // frames): a single read after a wait could land after it ended when frames come slowly.
  const watching = page.evaluate(
    () =>
      new Promise((res) => {
        const g = window.__thornwood;
        const t0 = g.loop.time;
        const w0 = performance.now();
        const seen = { r: false, i: false };
        const look = () => {
          if (g.combat.isRolling(g.player)) seen.r = true;
          if (seen.r && g.combat.isInvulnerable(g.player)) seen.i = true;
          if ((seen.r && seen.i) || g.loop.time - t0 > 1.2 || performance.now() - w0 > 20000) return res(seen);
          requestAnimationFrame(look);
        };
        look();
      }),
  );
  await page.keyboard.press('Space');
  const rolling = await watching;
  await shot(page, `kit-roll${tag}`);
  await page.keyboard.up('KeyD');
  await wait(600);
  ev = await since(page, t0);
  const rt = ev.find((x) => x.n === 'player:token' && x.token && x.token.startsWith('roll-'));
  check(`kit${tag}: D + Space rolls to your right, untouchable for a moment`, rt && rt.token === 'roll-right' && rolling.r && rolling.i, `${rt?.token}, rolling ${rolling.r}, untouchable ${rolling.i}`);
  // guard: hold Shift, the cur bites: blocked
  await page.evaluate((id) => {
    window.__twCheck.target(1.4);
  }, tid);
  await wait(300);
  const tid2 = await page.evaluate(() => window.__thornwood.ai.foes()[0].id);
  await page.keyboard.down('ShiftLeft');
  await wait(250);
  t0 = await T(page);
  await page.evaluate((id) => {
    const g = window.__thornwood;
    g.combat.attack(g.entities.get(id), 'bite', { aim: g.player.pos });
  }, tid2);
  await wait(250);
  await shot(page, `kit-guard${tag}`);
  await wait(500);
  await page.keyboard.up('ShiftLeft');
  ev = await since(page, t0);
  const guarded = ev.find((x) => x.n === 'combat:guard' && x.ent === 'player');
  const hpAfter = await page.evaluate(() => window.__thornwood.player.hp / window.__thornwood.player.hpMax);
  check(`kit${tag}: holding Shift guards a bite from the front`, guarded && hpAfter === 1, `guard ${!!guarded}, hp ${hpAfter}`);
  // parry: Shift pressed just before the bite lands
  await wait(700);
  t0 = await T(page);
  const hitAt = await page.evaluate((id) => {
    const g = window.__thornwood;
    const e = g.entities.get(id);
    e.busy = null;
    return g.combat.attack(e, 'bite', { aim: g.player.pos }).hitAt;
  }, tid2);
  await page.waitForFunction((h) => window.__thornwood.loop.time >= h - 0.11, hitAt, { timeout: 10000, polling: 'raf' }).catch(() => {});
  await page.keyboard.down('ShiftLeft');
  await wait(400);
  await page.keyboard.up('ShiftLeft');
  ev = await since(page, t0);
  const parried = ev.some((x) => x.n === 'combat:parry' && x.ent === 'player');
  const blocked = ev.some((x) => x.n === 'combat:guard' && x.ent === 'player');
  check(`kit${tag}: Shift just before the bite parries (or at least blocks)`, parried || blocked, parried ? 'parried' : blocked ? 'blocked (the press landed outside the window)' : 'neither');
  summary.sizes[size.name] = { parried };

  // ---- learning: stepped rounds in the page, three fresh goblins against three habit bots ----
  const HSEEDS = [3, 5, 9];
  const runs = [];
  for (const s of HSEEDS) runs.push(await page.evaluate((sd) => window.__twCheck.rounds('habit', 10, sd), s));
  const habit = runs[0];
  const colMean = (rows) => {
    const n = Math.min(...rows.map((r) => r.length));
    return Array.from({ length: n }, (_, i) => mean(rows.map((r) => r[i])));
  };
  const c = colMean(runs.map((r) => r.countered));
  const winsBy = colMean(runs.map((r) => r.wins));
  console.log(`habit${tag}:`, JSON.stringify({ countered: c, wins: winsBy, runs: runs.map((r) => ({ countered: r.countered, wins: r.wins.join(''), counters: r.counters })) }));
  const early = c.slice(0, 1);
  const late = c.slice(2);
  check(`learning${tag}: the fixed habit's opener is countered more over time (3 goblins)`, mean(late) >= mean(early) + 0.1, `per 6 openers: ${fmt(c)}`);
  check(`learning${tag}: the habit wins early and loses later (3 goblins)`, mean(winsBy.slice(0, 2)) >= mean(winsBy.slice(4)) + 0.25, `wins per round ${fmt(winsBy)}; ${runs.map((r) => r.wins.join('')).join(' ')}`);
  check(`learning${tag}: what it learned is the habit (opener, roll side), with its counters`, habit.top.some((x) => /opener:light .*sidestep-first-swing/.test(x)) && habit.top.some((x) => /roll-side:left .*circle-to-roll-side/.test(x)), habit.top.join(' ; '));
  check(`fair${tag}: it sees you >= 220 ms late; every wind-up >= 0.3 s`, habit.fair.minSeenAge >= 0.2199 && habit.fair.windupMin >= 0.2999, `${habit.fair.minSeenAge.toFixed(3)} s, ${habit.fair.windupMin.toFixed(2)} s`);
  const varied = await page.evaluate(() => window.__twCheck.rounds('varied', 6, 4));
  console.log(`varied${tag}:`, JSON.stringify(varied));
  check(`learning${tag}: a varied player wins comfortably`, mean(varied.wins) >= 0.8, `wins ${varied.wins.join('')}`);
  const patient = await page.evaluate(() => window.__twCheck.rounds('patient', 5, 6));
  console.log(`patient${tag}:`, JSON.stringify(patient));
  check(`learning${tag}: a patient player (guards, waits for its lunge) wins`, mean(patient.wins) >= 0.8, `wins ${patient.wins.join('')}; ${patient.detail.join(' | ')}`);
  summary.sizes[size.name] = {
    ...summary.sizes[size.name],
    habit: { countered: c.map((x) => +x.toFixed(2)), winsByRound: winsBy.map((x) => +x.toFixed(2)), runs: runs.map((r) => ({ countered: r.countered.map((x) => +x.toFixed(2)), rolls: r.rolls, wins: r.wins.join(''), counters: r.counters })), top: habit.top },
    varied: { wins: varied.wins },
    patient: { wins: patient.wins, detail: patient.detail },
  };

  // ---- live: the habit bot in real time (screenshots, frame cost) ----
  await page.evaluate(() => window.__twCheck.settlePicks());
  const gid = await page.evaluate(() => window.__twCheck.live('habit', 11));
  await wait(400);
  const got = await page
    .waitForFunction(
      (id) => {
        const e = window.__thornwood.entities.get(id);
        return e && e.busy && e.busy.kind && e.busy.kind.startsWith('attack:') && window.__thornwood.loop.time < e.busy.hitAt - 0.05;
      },
      gid,
      { timeout: 30000, polling: 'raf' },
    )
    .then(() => true)
    .catch(() => false);
  await shot(page, `live-windup${tag}`);
  await wait(4000);
  await shot(page, `live${tag}`);
  const cost = await page.evaluate(() => ({ ...window.__thornwood.loop.stats, ents: window.__thornwood.entities.count() }));
  await page.evaluate(() => window.__twCheck.stopBot());
  check(`live${tag}: the goblin winds up visibly in a real-time fight`, got);
  check(`cost${tag}: the game's own frame cost in a fight is under 8 ms`, cost.cpuMs < 8, `${cost.cpuMs.toFixed(2)} ms (max ${cost.cpuMaxMs.toFixed(1)}), fps ${cost.fps.toFixed(0)} in this software renderer`);
  summary.sizes[size.name].cost = { fps: +cost.fps.toFixed(1), cpuMs: +cost.cpuMs.toFixed(2), cpuMaxMs: +cost.cpuMaxMs.toFixed(2), updateMs: +cost.updateMs.toFixed(3) };

  // ---- blind ----
  await page.evaluate((id) => {
    const g = window.__thornwood;
    const e = g.entities.get(id);
    e.data.ai.mode = 'hold';
    g.combat.blind(g.player, e, 1.6);
  }, gid);
  await wait(250);
  const murk = await page.evaluate(() => +getComputedStyle(document.querySelector('.tw-fight-murk')).opacity);
  await shot(page, `blind${tag}`);
  check(`blind${tag}: thrown dirt murks the screen`, murk > 0.5, `opacity ${murk}`);
  await wait(1700);

  // ---- fallen: the card, Get up ----
  await page.evaluate((id) => {
    const g = window.__thornwood;
    const e = g.entities.get(id);
    e.data.ai.mode = 'fight';
    g.player.hp = 1;
  }, gid);
  const fell = await untilGame(page, () => window.__thornwood.hud.isOpen('fallen'), 30);
  await wait(300);
  await shot(page, `fallen${tag}`);
  check(`fallen${tag}: the goblin downs you; the "You fell" card`, fell);
  if (fell) {
    await page.click('.tw-fight-fallen .tw-btn-primary');
    await wait(400);
    const up = await page.evaluate(() => ({ alive: window.__thornwood.player.alive, hp: window.__thornwood.player.hp, max: window.__thornwood.player.hpMax, paused: window.__thornwood.paused }));
    check(`fallen${tag}: Get up: back on your feet, full health, playing`, up.alive && up.hp === up.max && !up.paused, JSON.stringify(up));
  }

  // ---- memory: it flees, escapes, and after a reload remembers you ----
  t0 = await T(page);
  await page.evaluate((id) => {
    const g = window.__thornwood;
    const e = g.entities.get(id);
    e.data.ai.mode = 'fight';
    e.hp = 5;
    g.ai.test.sys.escapes = 0; // the merged game lets it get away once a run: a fresh chance here
    window.__twCheck.settlePicks();
    while (g.hud.closeTop()); // no card left holding the game (a late "You fell": closing it gets up)
    window.__twCheck.place(g.player, e.pos.x, e.pos.z - 2.5);
  }, gid);
  await untilGame(page, () => window.__twCheck.log.some((x) => x.n === 'foe:flee'), 12);
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__twCheck.place(g.player, 0, 5);
    g.rig.snap();
  });
  const escaped = await untilGame(page, () => window.__twCheck.log.some((x) => x.n === 'foe:escaped'), 20);
  const mem = await page.evaluate(() => window.__thornwood.ai.memory());
  check(`memory${tag}: the goblin flees, escapes, and its model is kept`, escaped && mem && mem.v === 1 && mem.escapes >= 1, mem ? `escapes ${mem.escapes}, samples ${mem.model.samples}` : 'no memory');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  await page.addScriptTag({ content: botsJs });
  await page.addScriptTag({ content: HELPERS });
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__twCheck.wire();
    window.__twCheck.stage();
    for (const e of g.ai.foes()) if (e.data.ai.kind === 'bramble') g.entities.remove(e);
    window.__twCheck.place(g.player, 0, 30.5);
    g.player.facing = 0;
    g.rig.snap();
  });
  await wait(500);
  const back = await page.evaluate(() => {
    const g = window.__thornwood;
    const gob = window.__twCheck.goblin();
    return { remembers: !!(gob && g.ai.snapshot(gob.id).remembers), banner: document.querySelector('.tw-slot-banner')?.innerText || '', foe: document.querySelector('.tw-foebar')?.innerText || '' };
  });
  await shot(page, `remembers${tag}`);
  check(`memory${tag}: after a reload the goblin comes back: "It remembers you"`, back.remembers && /remembers you/i.test(back.banner), back.banner.replace(/\n/g, ' | '));
  await page.evaluate(() => window.__thornwood.ai.forget());

  const sysErr = await page.evaluate(() => window.__thornwood.errors.slice(0, 4));
  check(`errors${tag}: no page error, no system error`, errors.length === 0 && sysErr.length === 0, [...errors, ...sysErr.map((e) => `${e.where}: ${e.message}`)].slice(0, 4).join(' | '));
  await ctx.close();
}

await browser.close();
server.close();
summary.results = results;
await writeFile(path.join(OUT, 'proto_fight_check.json'), JSON.stringify(summary, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots and proto_fight_check.json in ${OUT}`);
process.exit(failed.length ? 1 : 0);
