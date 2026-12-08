// Thornwood Edge, round 2's verifier B in the browser (proto/DESIGN.md §10, §8, §17.2): the built
// game in Chromium at 1280x720 and 1920x1080, keys and mouse, one scene per fix:
//   fast     a fast player's next run: the Ledger asleep, with the play it saw in earlier runs kept,
//            wakes in this run's goblin fight, never before 240 s of the player's play; Play again
//            (the pause card, a click) keeps that play
//   truth    stage IV kept: E on the peddler, his first words flicker (nothing typed)
//   blind    the edge mark: shown for a blow from behind, gone while thrown dirt blinds you
//   moment   the awakening in the goblin's fight: at a lull of it, time held while the moment holds
//            your view, no blow lands meanwhile, time and the camera back after
//   window   the goblin gets away, comes back remembering you and is beaten: the Ledger's window
//            tells one goblin, in the past
//   picks    a level-up while you type in the chat: 1 picks (it does not type); a level-up as you
//            fall: the "You fell" card first, the pick once you are up
// Every wait is on the game's own clock (scripts/proto_wait.mjs), except where the moment is
// measured in real time (that is what the hold is). Prints a table (step | pass/fail | evidence) and
// writes proto_r2_verify_b_check.json and .md with screenshots. Heavy: run it alone.
//
//   node scripts/proto_r2_verify_b_check.mjs [--no-build] [--out DIR] [--sizes 720,1080] [--dist proto-before] [--scenes fast,truth,blind,moment,window,picks]
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-r2-verify-b-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
const DIST = opt('--dist') || 'proto';
const SCENES = (opt('--scenes') || 'fast,truth,blind,moment,window,picks').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build') && DIST === 'proto') {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}
const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { build } = require('esbuild');
// FIGHT's bots are test code: bundled here and put into the page, never into the game
const botsJs = (await build({ entryPoints: [path.join(HERE, 'proto/src/ai/bots.js')], bundle: true, format: 'iife', globalName: '__twBots', write: false, logLevel: 'silent' })).outputFiles[0].text;
const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);
const { gameWait } = await import(pathToFileURL(path.join(HERE, 'scripts/proto_wait.mjs')).href);

const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));

const rows = [];
const check = (step, ok, evidence = '') => {
  rows.push({ step, ok: !!ok, evidence: String(evidence).replace(/\s+/g, ' ').slice(0, 240) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${step}${evidence ? ` — ${String(evidence).replace(/\s+/g, ' ').slice(0, 240)}` : ''}`);
};

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/dist/${DIST}/`;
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
console.log(`WebGL: ${gl}; build: dist/${DIST}`);

const HELPERS = `
window.__twc = (() => {
  const g = () => window.__thornwood;
  const log = [];
  let wired = null;
  const names = ['ledger:stage', 'ledger:flicker', 'person:discord', 'combat:windup', 'combat:hit', 'foe:escaped', 'foe:return', 'camera:cutin', 'camera:cutout'];
  function wire(force = false) {
    const G = g();
    if (wired === G.bus && !force) return;
    wired = G.bus;
    for (const n of names) G.bus.on(n, (e = {}) => log.push({ n, t: G.loop.time, who: (e.attacker || e.entity || e.foe)?.id, target: e.target?.id, personId: e.personId, stage: e.stage }));
  }
  function place(x, z, face = 0) {
    const p = g().player;
    p.pos.x = p.prev.x = x;
    p.pos.z = p.prev.z = z;
    p.facing = p.prevFacing = face;
    g().rig.snap();
  }
  function fight(type = 'varied', seed = 3) {
    const G = g();
    const bot = window.__twBots.createBot(type, { seed, targets: (game) => [...game.entities.ofKind('foe')] });
    G.ai.test.bot = bot.step;
  }
  function stop() {
    const G = g();
    G.ai.test.bot = null;
    for (const a of ['light', 'heavy', 'roll', 'guard']) G.input.inject(a, false);
    G.player.intent.move.x = G.player.intent.move.z = 0;
  }
  return { wire, log, place, fight, stop };
})();
`;

const G = (page, fn, arg) => page.evaluate(fn, arg);
const T = (page) => G(page, () => window.__thornwood.loop.time);
async function ready(page) {
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  await page.addScriptTag({ content: botsJs });
  await page.addScriptTag({ content: HELPERS });
  await G(page, () => window.__twc.wire());
}
// a page whose saved Ledger is `ledger` (null: nothing saved)
async function open(size, query, ledger = null) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(base + query, { waitUntil: 'load' });
  await ready(page);
  await G(page, (led) => {
    localStorage.clear();
    if (led) localStorage.setItem('thornwood:ledger', JSON.stringify(led));
  }, ledger);
  await page.reload({ waitUntil: 'load' });
  await ready(page);
  return { ctx, page, errors };
}
async function until(page, fn, arg, capSec = 30) {
  const t0 = await T(page);
  const w0 = Date.now();
  for (;;) {
    if (await G(page, fn, arg)) return true;
    const t = await T(page);
    if (t - t0 >= capSec || ((await G(page, () => window.__thornwood.paused)) && Date.now() - w0 >= capSec * 1000) || Date.now() - w0 >= capSec * 8000) return false;
    await gameWait(page, 250);
    // a level-up pick that is not part of the step: take its first card with 1 (a real key)
    if ((await G(page, () => window.__thornwood.hud.top()?.id || null)) === 'levelup') await page.keyboard.press('Digit1');
  }
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const errs = async (page, errors) => [...errors, ...(await G(page, () => window.__thornwood.errors.map((e) => `${e.where}: ${e.message}`)))];
// the clearing, the curs gone, the goblin met and fought by FIGHT's bot through the game's input
async function goblinFight(page, bot = 'habit') {
  await G(page, () => {
    const g = window.__thornwood;
    window.__twc.place(0, 31.5, 0);
    g.story.go('clearing');
  });
  await until(page, () => window.__thornwood.ai.foes().some((f) => f.data.ai.kind === 'goblin'), null, 10);
  await G(page, () => {
    const g = window.__thornwood;
    for (const f of g.ai.foes()) if (f.data.ai.kind === 'bramble') g.combat.damage(f, 999, { source: g.player });
  });
  await gameWait(page, 2500);
  await G(page, (bot) => {
    const g = window.__thornwood;
    const gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin');
    window.__twc.place(gob.pos.x, gob.pos.z - 3, 0);
    window.__twc.fight(bot, 5);
  }, bot);
}

for (const size of SIZES) {
  const tag = `@${size.name}`;

  // ---- fast: the play a fast player's earlier runs gave is the Ledger's, kept ----
  if (SCENES.includes('fast')) {
    // Play again keeps it (the pause card, a click)
    {
      const { ctx, page, errors } = await open(size, '?skipintro&seed=51&chat=offline');
      await G(page, () => window.__thornwood.ledger.test.fastForward(100));
      await page.keyboard.press('Escape');
      await gameWait(page, 300);
      await page.click('.tw-panel[data-panel="pause"] .tw-btn:not(.tw-btn-primary)');
      await page.waitForFunction(() => window.__thornwood.session === 2, null, { timeout: 15000 }).catch(() => {});
      await gameWait(page, 400);
      const s = await G(page, () => ({ session: window.__thornwood.session, stage: window.__thornwood.ledger.stage, play: window.__thornwood.ledger.test.core.playTime, saved: JSON.parse(localStorage.getItem('thornwood:ledger') || 'null') }));
      check(`fast${tag}: Play again (pause card) keeps the play the sleeping Ledger saw`, s.session === 2 && s.stage === 0 && s.play >= 100 && s.saved?.played >= 100, `session ${s.session}, stage ${s.stage}, play ${s.play.toFixed(1)} s, saved ${JSON.stringify(s.saved)}`);
      await page.keyboard.press('KeyL');
      await gameWait(page, 200);
      check(`fast${tag}: still asleep: L opens nothing, no sigil`, !(await G(page, () => window.__thornwood.hud.isOpen('ledger') || !!document.querySelector('.tw-ledger-chip'))));
      const e = await errs(page, errors);
      check(`fast${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 200));
      await ctx.close();
    }
    // the next run's goblin fight: it wakes once the player's own play passes 240 s
    {
      const { ctx, page, errors } = await open(size, '?skipintro&seed=41&chat=offline', { v: 1, stage: 0, meter: 0, outadapts: 0, played: 225, savedAt: 1 });
      const p0 = await G(page, () => window.__thornwood.ledger.test.core.playTime);
      const t0 = await T(page);
      await goblinFight(page, 'habit');
      const woke = await until(page, () => window.__thornwood.ledger.stage >= 1, null, 80);
      const at = await G(page, () => ({ play: window.__thornwood.ledger.test.core.playTime, ev: window.__twc.log.find((x) => x.n === 'ledger:stage') }));
      await G(page, () => window.__twc.stop());
      await gameWait(page, 900);
      await shot(page, `fast-wake${tag}`);
      const run = (at.ev?.t ?? (await T(page))) - t0;
      check(`fast${tag}: the next run starts with the play kept (${p0.toFixed(0)} s)`, p0 >= 225 && p0 < 240, `play ${p0.toFixed(1)} s`);
      check(`fast${tag}: it wakes in this run's goblin fight, before this run's minute 4, never before 240 s of the player's play`, woke && run < 240 && at.play >= 240, woke ? `${run.toFixed(0)} s into the run, ${at.play.toFixed(1)} s of the player's play` : 'did not wake');
      const e = await errs(page, errors);
      check(`fast${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 200));
      await ctx.close();
    }
  }

  // ---- truth: stage IV kept, his first words flicker ----
  if (SCENES.includes('truth')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=42&chat=offline', { v: 1, stage: 4, meter: 0, outadapts: 0, savedAt: 1 });
    await G(page, () => {
      const e = window.__thornwood.people.get('peddler');
      window.__twc.place(e.pos.x, e.pos.z - 1.4, 0);
    });
    await gameWait(page, 400);
    await page.keyboard.press('KeyE');
    await gameWait(page, 400);
    const s = await G(page, () => ({
      beat: window.__thornwood.story.beat,
      talk: window.__thornwood.hud.isOpen('talk'),
      flickers: window.__twc.log.filter((x) => x.n === 'ledger:flicker').map((x) => x.personId),
      sigil: !!document.querySelector('.tw-ledger-chip.tw-ledger-flicker'),
      typed: [...document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-you')].length,
    }));
    await shot(page, `truth-first-words${tag}`);
    check(`truth${tag}: stage IV kept: E on the peddler, his first words flicker (nothing typed)`, s.beat === 'edge' && s.talk && s.typed === 0 && s.flickers.length === 1 && s.flickers[0] === 'peddler' && s.sigil, JSON.stringify(s));
    await page.keyboard.press('Escape');
    await gameWait(page, 300);
    await G(page, () => {
      const e = window.__thornwood.people.get('hunter');
      window.__twc.place(e.pos.x, e.pos.z - 1.4, 0);
    });
    await gameWait(page, 400);
    await page.keyboard.press('KeyE');
    await gameWait(page, 400);
    const f2 = await G(page, () => window.__twc.log.filter((x) => x.n === 'ledger:flicker').length);
    check(`truth${tag}: the hunter's first words (her heart agrees): no flicker`, f2 === 1, `${f2} flickers in all`);
    await page.keyboard.press('Escape');
    const e = await errs(page, errors);
    check(`truth${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---- blind: the edge mark under thrown dirt ----
  if (SCENES.includes('blind')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=43&chat=offline');
    await G(page, () => {
      const g = window.__thornwood;
      window.__twc.place(-1, -5, 0);
      g.rig.snap();
      // behind you, behind the lens itself (8.5 m back, within the mark's 9 m): out of sight
      const p = g.player;
      const yaw = g.rig.yaw;
      const x = p.pos.x - 8.5 * Math.sin(yaw) - 0.3 * Math.cos(yaw);
      const z = p.pos.z - 8.5 * Math.cos(yaw) + 0.3 * Math.sin(yaw);
      const gob = g.ai.spawn('goblin', { x, z, facing: Math.atan2(p.pos.x - x, p.pos.z - z) });
      gob.data.ai.mode = 'hold';
      window.__gob = gob;
      window.__gobAt = { x, z }; // its spot, back to it before each blow (a lunge carries it in)
    });
    await gameWait(page, 800);
    const marks = () => G(page, () => [...document.querySelectorAll('.tw-fight-mark')].filter((x) => !x.hidden).map((x) => +(x.style.opacity || 1)));
    await G(page, () => window.__thornwood.combat.attack(window.__gob, 'lunge', { target: window.__thornwood.player.id, aim: { ...window.__thornwood.player.pos }, windup: 1.4 }));
    await gameWait(page, 350);
    const seeing = await marks();
    await shot(page, `mark-seeing${tag}`);
    check(`blind${tag}: seeing, a blow from past the screen's edge shows its mark`, seeing.length === 1 && seeing[0] > 0.9, JSON.stringify(seeing));
    await gameWait(page, 1600);
    await G(page, () => {
      const g = window.__thornwood;
      const gob = window.__gob;
      gob.pos.x = gob.prev.x = window.__gobAt.x;
      gob.pos.z = gob.prev.z = window.__gobAt.z;
      gob.busy = null;
      g.combat.blind(g.player, gob, 3);
      g.combat.attack(window.__gob, 'lunge', { target: g.player.id, aim: { ...g.player.pos }, windup: 1.4 });
    });
    await gameWait(page, 350);
    const blind = await marks();
    const murk = await G(page, () => +getComputedStyle(document.querySelector('.tw-fight-murk')).opacity);
    await shot(page, `mark-blinded${tag}`);
    check(`blind${tag}: blinded by its dirt (the murk at ${murk}), no mark glows through`, murk > 0.9 && blind.length === 0, `marks ${JSON.stringify(blind)}`);
    const e = await errs(page, errors);
    check(`blind${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---- moment: the awakening in the goblin's fight ----
  if (SCENES.includes('moment')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=44&chat=offline');
    await G(page, () => window.__thornwood.ledger.test.fastForward(245));
    // every frame from the wake on, in real time: the time scale, the player's health, the cut-in
    await G(page, () => {
      const g = window.__thornwood;
      window.__mom = null;
      g.bus.on('ledger:stage', (e) => {
        if (e.stage !== 1 || window.__mom) return;
        const p = g.player;
        const near = g.entities.all().filter((o) => o !== p && o.alive && o.team !== p.team && o.busy && String(o.busy.kind).startsWith('attack:') && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 8).length;
        const m = (window.__mom = { w0: performance.now(), t0: g.loop.time, hp0: p.hp, near, frames: [] });
        const tick = () => {
          const w = performance.now() - m.w0;
          m.frames.push({ w: Math.round(w), dt: +(g.loop.time - m.t0).toFixed(3), scale: +g.loop.timeScale.toFixed(3), hp: p.hp, cut: !!g.rig.cutting });
          if (w < 3600) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    });
    await goblinFight(page, 'habit');
    // watched on the wall clock (the hold barely moves the game's): the shot lands inside the moment
    let woke = false;
    for (const w0 = Date.now(); Date.now() - w0 < 300000; ) {
      if ((woke = await G(page, () => !!window.__mom))) break;
      if ((await G(page, () => window.__thornwood.hud.top()?.id || null)) === 'levelup') await page.keyboard.press('Digit1');
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(700);
    await shot(page, `moment-held${tag}`);
    await page.waitForTimeout(3200);
    await G(page, () => window.__twc.stop());
    const m = await G(page, () => window.__mom);
    if (woke && m) {
      // the hold is 2 s of real time from the moment's start; the watch starts at the stage event,
      // up to one slow software frame (100-300 ms) later, so judge the first 1.7 s of it
      const held = m.frames.filter((f) => f.w <= 1700);
      const last = m.frames.at(-1);
      check(`moment${tag}: the Ledger wakes in the goblin's fight at a lull (no blow winding up near)`, m.near === 0, `${m.near} blows mid-wind-up within 8 m`);
      check(`moment${tag}: the fight holds its breath while the moment holds your view`, held.length > 2 && held.every((f) => f.scale <= 0.061) && held.at(-1).dt < 0.2, `scale ${[...new Set(held.map((f) => f.scale))].join('/')}, ${held.at(-1)?.dt} s of game time in ${held.at(-1)?.w} ms`);
      check(`moment${tag}: no blow lands meanwhile`, held.every((f) => f.hp >= m.hp0), `health ${m.hp0} -> ${held.at(-1)?.hp}`);
      check(`moment${tag}: then time and the camera come back`, last.scale === 1 && !last.cut, `scale ${last.scale}, cut-in ${last.cut} at ${last.w} ms`);
    } else check(`moment${tag}: the Ledger wakes in the goblin's fight`, false, 'did not wake');
    const e = await errs(page, errors);
    check(`moment${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---- window: the goblin gets away, comes back and falls: one goblin, in the past ----
  if (SCENES.includes('window')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=45&chat=offline');
    await G(page, () => window.__thornwood.ledger.test.fastForward(245));
    await goblinFight(page, 'habit');
    // the scene is "it wakes, then it gets away": keep the goblin on its feet until the Ledger has
    // woken (on a slow software frame rate a run can hurt it into fleeing first, and a goblin that
    // got away unbeaten rightly waits for its return fight to wake it)
    await G(page, () => {
      const g = window.__thornwood;
      const keep = setInterval(() => {
        const gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin' && f.alive);
        if (g.ledger.stage >= 1 || !gob) return clearInterval(keep);
        gob.hp = Math.max(gob.hp, gob.hpMax * 0.9);
      }, 50);
    });
    const woke = await until(page, () => window.__thornwood.ledger.stage >= 1, null, 90);
    await gameWait(page, 3000);
    // it breaks and runs (badly hurt), you stay back: it gets away
    await G(page, () => {
      const g = window.__thornwood;
      window.__twc.stop();
      const gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin');
      if (gob && gob.alive) g.combat.damage(gob, gob.hp - 2, { source: g.player, ignoreInvuln: true });
    });
    await until(page, () => window.__thornwood.ai.foes().some((f) => f.data.ai.kind === 'goblin' && f.data.ai.mode === 'flee'), null, 12);
    await G(page, () => window.__twc.place(0.5, 4, Math.PI));
    const esc = await until(page, () => window.__twc.log.some((x) => x.n === 'foe:escaped'), null, 40);
    await gameWait(page, 400);
    const sections = () => G(page, () => [...document.querySelectorAll('.tw-panel[data-panel="ledger"] .tw-ledger-foe')].map((s) => s.innerText.replace(/\s+/g, ' ')));
    if (!(await G(page, () => window.__thornwood.hud.isOpen('ledger')))) await page.keyboard.press('KeyL');
    await gameWait(page, 1500);
    const gone = await sections();
    await shot(page, `window-escaped${tag}`);
    const present = /\bIt (is|listens|watches)\b/;
    check(`window${tag}: it got away: told in the past at once`, woke && esc && gone.length === 1 && !present.test(gone[0]), JSON.stringify(gone));
    // back again, remembering you (the story brings it back after a while; here at once), and beaten
    await G(page, () => {
      const g = window.__thornwood;
      g.ai.spawn('goblin', g.world.spawns.goblinReturn);
      const gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin' && f.alive);
      window.__twc.place(gob.pos.x, gob.pos.z - 3, 0);
      window.__twc.fight('varied', 6);
    });
    const beaten = await until(page, () => !window.__thornwood.ai.foes().some((f) => f.data.ai.kind === 'goblin' && f.alive), null, 150);
    await G(page, () => window.__twc.stop());
    await gameWait(page, 2600);
    await until(page, () => !window.__thornwood.hud.isOpen('levelup') && !window.__thornwood.rig.cutting, null, 10);
    if (!(await G(page, () => window.__thornwood.hud.isOpen('ledger')))) await page.keyboard.press('KeyL');
    await gameWait(page, 1500);
    const end = await sections();
    await shot(page, `window-end${tag}`);
    check(`window${tag}: back and beaten: one goblin in the window, in the past`, beaten && end.length === 1 && !present.test(end[0]), JSON.stringify(end));
    const e = await errs(page, errors);
    check(`window${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---- picks: the chat's text box and the fall ----
  if (SCENES.includes('picks')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=46&chat=offline');
    await G(page, () => {
      const e = window.__thornwood.people.get('hunter');
      window.__twc.place(e.pos.x, e.pos.z - 1.4, 0);
    });
    await gameWait(page, 400);
    await page.keyboard.press('KeyE');
    await gameWait(page, 300);
    await page.keyboard.type('Hello th', { delay: 5 });
    await G(page, () => window.__thornwood.growth.test.xp(25));
    await gameWait(page, 300);
    const open1 = await G(page, () => window.__thornwood.hud.panels());
    await shot(page, `pick-over-chat${tag}`);
    await page.keyboard.press('Digit1');
    await gameWait(page, 300);
    const s1 = await G(page, () => ({ panels: window.__thornwood.hud.panels(), held: window.__thornwood.growth.held().length, typed: document.querySelector('.tw-panel[data-panel="talk"] .tw-input')?.value }));
    check(`picks${tag}: a level-up while typing in the chat: key 1 picks, it does not type`, open1.includes('levelup') && s1.held === 1 && !s1.panels.includes('levelup') && s1.typed === 'Hello th', `${open1.join('+')} -> ${JSON.stringify(s1)}`);
    await page.keyboard.press('Escape');
    await gameWait(page, 300);
    // a level-up as you fall
    await G(page, () => {
      const g = window.__thornwood;
      window.__twc.place(-1, -5, 0);
      const gob = g.ai.spawn('goblin', { x: -1, z: -3, facing: Math.PI });
      gob.data.ai.mode = 'hold';
      g.combat.damage(g.player, 999, { source: gob });
      g.growth.test.xp(30);
    });
    const seq = [];
    for (let i = 0; i < 24 && !seq.includes('fallen'); i++) {
      await gameWait(page, 200);
      seq.push((await G(page, () => window.__thornwood.hud.top()?.id)) || '-');
    }
    await shot(page, `fall-first${tag}`);
    check(`picks${tag}: a level-up as you fall: the "You fell" card comes first, no pick over your body`, seq.includes('fallen') && !seq.includes('levelup'), seq.join(' '));
    await page.click('.tw-panel[data-panel="fallen"] .tw-btn-primary');
    const up = await until(page, () => window.__thornwood.hud.isOpen('levelup'), null, 8);
    check(`picks${tag}: up again (Get up, a click), the pick opens`, up && (await G(page, () => window.__thornwood.player.alive)));
    if (up) await page.keyboard.press('Digit2');
    const e = await errs(page, errors);
    check(`picks${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 200));
    await ctx.close();
  }
}

await browser.close();
server.close();
const pass = rows.filter((r) => r.ok).length;
const md = ['| step | pass/fail | evidence |', '|---|---|---|', ...rows.map((r) => `| ${r.step} | ${r.ok ? 'pass' : 'FAIL'} | ${r.evidence.replace(/\|/g, '/')} |`)].join('\n');
console.log(`\n${md}\n\n${pass}/${rows.length} passed (dist/${DIST}). Screenshots, proto_r2_verify_b_check.json and .md in ${OUT}`);
await writeFile(path.join(OUT, 'proto_r2_verify_b_check.json'), JSON.stringify({ dist: DIST, gl, rows }, null, 2));
await writeFile(path.join(OUT, 'proto_r2_verify_b_check.md'), `${md}\n`);
process.exit(pass === rows.length ? 0 : 1);
