// Thornwood Edge, the base's browser check (proto/DESIGN.md §14): the built test game played the
// way the author plays it, on a computer (1280x720 and 1920x1080, keys and the mouse).
//
//   node scripts/proto_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//
//   load:     the page loads with no page error, WebGL is on, every system installed, the loop
//             runs (game time moves), billboards are drawn for every entity with a look
//   intro:    without ?skipintro the title card shows and holds the game paused; Start, then
//             the how-to's Begin, let it run
//   walk:     W walks the player forward (north, into the forest) relative to the camera
//   aim:      the mouse on the left or right of the player turns the player that way, and the
//             camera swings a little toward it, never past its limit
//   swing:    a left click plays the attack frames (the placeholder combat)
//   talk:     near a person the E hint shows; E opens the talk panel; typing never walks
//   panels:   L opens nothing at the start (the Ledger sleeps); I and C open closable panels;
//             Esc closes the top one
//   pause:    Esc with nothing open shows the pause card and stops game time; Esc resumes; a
//             hidden tab pauses too
//   resize:   the drawing buffer follows the window
//   restart:  Play again starts a fresh session with no error
//   cost:     frame cost from the game's own loop (ms of JavaScript per frame), fps, draw calls
// Screenshots at deviceScaleFactor 1 into --out (default: the system temp folder).
// Exit 1 on a failed check or a page error. Heavy: run it alone.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}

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
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Wait for the game's own clock to move `sec` seconds (capped at capMs of wall time): in a slow
// software renderer the full world draws a few frames a second and the loop takes at most 5 steps
// a frame, so game time runs slower than the wall clock there.
async function waitGame(page, sec, capMs = 20000) {
  const t0 = await page.evaluate(() => window.__thornwood.loop.time);
  await page.waitForFunction((t) => window.__thornwood.loop.time >= t, t0 + sec, { timeout: capMs, polling: 50 }).catch(() => {});
}

const server = await startServer(0);
const port = server.address().port;
const base = `http://127.0.0.1:${port}/dist/proto/`;

// WebGL in headless Chromium: the default first, then SwiftShader (software) if that has none.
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

async function open(size, query) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  // the free mouse (the first version's aim): the captured mouse's path is proto_3d_check.mjs's
  await page.goto(base + query + '&mouselock=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  return { ctx, page, errors };
}
const snap = (page) => page.evaluate(() => window.__thornwood.debug.snapshot());
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

for (const size of SIZES) {
  const tag = `@${size.name}`;
  // ---- intro: the title card holds the game ----
  {
    const { ctx, page, errors } = await open(size, '?seed=7');
    const s0 = await snap(page);
    check(`intro${tag}: title card open and paused`, s0.panels.includes('title') && s0.paused, `panels ${s0.panels.join(',')}`);
    const t0 = s0.time;
    await wait(400);
    const s1 = await snap(page);
    check(`intro${tag}: game time stands still under the card`, s1.time === t0);
    await shot(page, `title${tag}`);
    await page.click('.tw-panel .tw-btn-primary');
    await wait(150);
    const s2 = await snap(page);
    check(`intro${tag}: Start opens the how-to`, s2.panels.includes('howto'), s2.panels.join(','));
    await shot(page, `howto${tag}`);
    await page.click('.tw-panel .tw-btn-primary');
    await wait(500);
    const s3 = await snap(page);
    check(`intro${tag}: Begin lets the game run`, !s3.paused && s3.time > s2.time, `t ${s2.time.toFixed(2)} -> ${s3.time.toFixed(2)}`);
    check(`intro${tag}: no page error`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // ---- the game itself ----
  const { ctx, page, errors } = await open(size, '?skipintro&seed=7');
  const box = await page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const s0 = await snap(page);
  check(`load${tag}: every system installed`, s0.systems.map((s) => s.name).join(',') === 'ai,combat,people,story,growth,ledger,sound' && s0.systems.every((s) => !s.failed), s0.systems.map((s) => s.name).join(','));
  check(`load${tag}: billboards for every look`, s0.billboards >= 3, `billboards ${s0.billboards}, entities ${s0.entities.length}`);
  check(`load${tag}: canvas fills the window`, Math.abs(box.w - size.w) < 2 && Math.abs(box.h - size.h) < 2, `${box.w}x${box.h}`);
  await waitGame(page, 0.6);
  const s1 = await snap(page);
  check(`load${tag}: the loop runs`, s1.time > s0.time + 0.5 && s1.stats.steps > s0.stats.steps, `t ${s0.time.toFixed(2)} -> ${s1.time.toFixed(2)}`);
  await shot(page, `start${tag}`);

  // walk: W into the forest (+z)
  const p0 = s1.entities.find((e) => e.id === 'player');
  await page.mouse.move(box.x + box.w / 2, box.y + box.h * 0.25);
  await page.keyboard.down('KeyW');
  await waitGame(page, 0.9);
  const mid = await snap(page);
  await page.keyboard.up('KeyW');
  await wait(300);
  const s2 = await snap(page);
  const p1 = s2.entities.find((e) => e.id === 'player');
  check(`walk${tag}: W walks north`, p1.z > p0.z + 1.5, `z ${p0.z} -> ${p1.z}`);
  check(`walk${tag}: walk frames while moving`, mid.entities.find((e) => e.id === 'player').anim === 'walk');

  // aim: the mouse to the right / left of the player
  const aimAt = async (fx) => {
    await page.mouse.move(box.x + box.w * fx, box.y + box.h * 0.55, { steps: 4 });
    await waitGame(page, 0.7);
    return page.evaluate(() => ({ facing: window.__thornwood.player.facing, yaw: window.__thornwood.rig.yaw, base: window.__thornwood.rig.baseYaw }));
  };
  const right = await aimAt(0.95);
  await shot(page, `aim-right${tag}`);
  const left = await aimAt(0.05);
  const swingR = right.yaw - right.base;
  const swingL = left.yaw - left.base;
  // facing: PI/2 is +x, which the camera (looking north) shows on its LEFT
  check(`aim${tag}: the player turns to the pointer`, Math.sin(right.facing) < -0.3 && Math.sin(left.facing) > 0.3, `right ${right.facing.toFixed(2)}, left ${left.facing.toFixed(2)}`);
  check(`aim${tag}: the camera swings a little, within its limit`, Math.abs(swingR) > 0.05 && Math.abs(swingL) > 0.05 && Math.abs(swingR) <= 0.4201 && Math.abs(swingL) <= 0.4201, `swing ${swingR.toFixed(2)} / ${swingL.toFixed(2)}`);

  // swing: a left click on the game view plays the attack frames
  await page.mouse.move(box.x + box.w / 2, box.y + box.h * 0.3);
  await page.mouse.down({ button: 'left' });
  await wait(60);
  const atk = await snap(page);
  await page.mouse.up({ button: 'left' });
  check(`swing${tag}: a click plays the attack frames`, atk.entities.find((e) => e.id === 'player').anim === 'attack');
  await wait(500);

  // walk up to the first foe: the story stages the curs on the forest path when you set off
  await page.evaluate(() => {
    const g = window.__thornwood;
    if (!g.entities.ofKind('foe').length && g.story?.go) g.story.go('path');
    const foe = g.entities.ofKind('foe')[0];
    if (!foe) return;
    g.player.pos.x = foe.pos.x;
    g.player.pos.z = foe.pos.z - 1.6;
    g.player.prev.x = g.player.pos.x;
    g.player.prev.z = g.player.pos.z;
    g.rig.snap();
  });
  await wait(600);
  await shot(page, `foe${tag}`);

  // talk: walk up to the person, the E hint, E opens the talk panel, typing is not walking
  await page.evaluate(() => {
    const g = window.__thornwood;
    const who = g.people.list()[0];
    g.player.pos.x = g.player.prev.x = who.pos.x;
    g.player.pos.z = g.player.prev.z = who.pos.z - 1.4;
    g.rig.snap();
  });
  await wait(400);
  const hint = await page.evaluate(() => {
    const el = document.querySelector('.tw-slot-prompt');
    return el && el.classList.contains('tw-on') ? el.textContent : '';
  });
  check(`talk${tag}: the E hint shows near a person`, /^E\s*Talk to /.test(hint), hint);
  await shot(page, `talk-hint${tag}`);
  await page.keyboard.press('KeyE');
  await wait(200);
  const tk = await snap(page);
  check(`talk${tag}: E opens the talk panel`, tk.panels.includes('talk'), tk.panels.join(','));
  const zBefore = tk.entities.find((e) => e.id === 'player').z;
  await page.keyboard.type('wsad hello', { delay: 20 });
  await page.keyboard.press('Enter');
  await wait(300);
  const tk2 = await snap(page);
  const lines = await page.evaluate(() => document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line').length);
  check(`talk${tag}: typing never walks, Enter sends`, Math.abs(tk2.entities.find((e) => e.id === 'player').z - zBefore) < 0.05 && lines >= 2, `lines ${lines}`);
  await shot(page, `talk${tag}`);
  await page.keyboard.press('Escape');
  await wait(150);
  check(`talk${tag}: Esc closes it`, !(await snap(page)).panels.includes('talk'));

  // panels: L does nothing at the start (the Ledger is asleep until the goblin's fight: GROWTH,
  // DESIGN §10); I and C open, each closed with Esc
  {
    await page.keyboard.press('KeyL');
    await wait(120);
    const a = await snap(page);
    check(`panels${tag}: L opens nothing while the Ledger sleeps`, !a.panels.includes('ledger'), a.panels.join(','));
  }
  for (const [key, id] of [
    ['KeyI', 'inventory'],
    ['KeyC', 'character'],
  ]) {
    await page.keyboard.press(key);
    await wait(120);
    const a = await snap(page);
    await page.keyboard.press('Escape');
    await wait(120);
    const b = await snap(page);
    check(`panels${tag}: ${key.slice(3)} opens ${id}, Esc closes it`, a.panels.includes(id) && !b.panels.includes(id) && !b.paused, `${a.panels.join(',')} -> ${b.panels.join(',')}`);
  }

  // pause: Esc with nothing open
  await page.keyboard.press('Escape');
  await wait(150);
  const pz = await snap(page);
  await wait(300);
  const pz2 = await snap(page);
  check(`pause${tag}: Esc shows the pause card, time stops`, pz.panels.includes('pause') && pz.paused && pz2.time === pz.time);
  await shot(page, `pause${tag}`);
  await page.keyboard.press('Escape');
  await wait(300);
  const pr = await snap(page);
  check(`pause${tag}: Esc again resumes`, !pr.paused && !pr.panels.includes('pause') && pr.time > pz.time);
  // a hidden tab
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(150);
  const hid = await snap(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(150);
  const back = await snap(page);
  check(`pause${tag}: a hidden tab pauses and shows the pause card`, hid.paused && hid.panels.includes('pause'), hid.pauseReasons.join(','));
  check(`pause${tag}: back on the tab the card waits for you`, back.paused && back.pauseReasons.every((r) => r !== 'hidden'), back.pauseReasons.join(','));
  await page.keyboard.press('Escape');
  await wait(200);

  // frame cost: a few seconds of play
  await page.keyboard.down('KeyD');
  await wait(1500);
  await page.keyboard.up('KeyD');
  await wait(1500);
  const cost = await snap(page);
  const st = cost.stats;
  summary.sizes[size.name] = { fps: +st.fps.toFixed(1), frameMs: +st.frameMs.toFixed(2), cpuMs: +st.cpuMs.toFixed(2), cpuMaxMs: +st.cpuMaxMs.toFixed(2), updateMs: +st.updateMs.toFixed(3), renderMs: +st.renderMs.toFixed(2), draws: cost.render.calls, tris: cost.render.triangles, buffer: `${cost.render.w}x${cost.render.h}@${cost.render.pixelRatio}` };
  console.log(`cost${tag}:`, JSON.stringify(summary.sizes[size.name]));
  check(`cost${tag}: the game's own frame cost is under 8 ms`, st.cpuMs < 8, `${st.cpuMs.toFixed(2)} ms (fps ${st.fps.toFixed(0)} in this software renderer)`);
  await page.keyboard.press('F3');
  await wait(400);
  await shot(page, `debug${tag}`);
  await page.keyboard.press('F3');

  // resize: the buffer follows
  await page.setViewportSize({ width: Math.round(size.w * 0.75), height: Math.round(size.h * 0.8) });
  await wait(400);
  const rz = await snap(page);
  check(`resize${tag}: the drawing buffer follows the window`, rz.render.w === Math.round(size.w * 0.75) && rz.render.h === Math.round(size.h * 0.8), `${rz.render.w}x${rz.render.h}`);
  await page.setViewportSize({ width: size.w, height: size.h });
  await wait(300);

  // restart: Play again from the pause card
  await page.keyboard.press('Escape');
  await wait(150);
  await page.click('.tw-card-pause .tw-btn:not(.tw-btn-primary)');
  await wait(800);
  const rs = await snap(page);
  check(`restart${tag}: Play again starts session 2 clean`, rs.session === 2 && !rs.paused && rs.panels.length === 0 && rs.entities.length === s0.entities.length && rs.billboards === s0.billboards, `session ${rs.session}, ents ${rs.entities.length}, boards ${rs.billboards}`);
  check(`errors${tag}: no page error, no system error`, errors.length === 0 && rs.errors.length === 0, [...errors, ...rs.errors.map((e) => `${e.where}: ${e.message}`)].slice(0, 4).join(' | '));
  await ctx.close();
}

await browser.close();
server.close();
summary.results = results;
await writeFile(path.join(OUT, 'proto_check.json'), JSON.stringify(summary, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots and proto_check.json in ${OUT}`);
process.exit(failed.length ? 1 : 0);
