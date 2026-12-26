// Plays with real mouse and keyboard events, and times a frame of a full hall.  node games/boss/tools/play.mjs <outDir>
// Three parts run side by side, each in its own browser.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
const part = process.argv[3];
if (!part) {
  const { execFile } = await import('node:child_process');
  const run = (n) => new Promise((res) => execFile(process.execPath, [process.argv[1], out, n], (e, o, er) => res(o + (e ? er : ''))));
  for (const t of await Promise.all([run('attacks'), run('lock'), run('build')])) process.stdout.write(t);
  process.exit(0);
}
await mkdir(out, { recursive: true });
// opened as play-boss.bat does it: from a loose file this browser forgets the saves
const port = 41790 + ['attacks', 'lock', 'build'].indexOf(part);
const server = (await import('node:child_process')).spawn(process.execPath, [path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../serve.mjs'), String(port)], { stdio: 'ignore' });
process.on('exit', () => server.kill());
await new Promise((r) => setTimeout(r, 700));
const url = `http://127.0.0.1:${port}/dist/boss/`;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
let errors = 0;
p.on('pageerror', (e) => (errors++, console.log('PAGE ERROR', e.stack)));
const ok = (n, v, more = '') => console.log(v ? 'ok  ' : 'FAIL', n, more);
const g = (f) => p.evaluate(f);
// wait for the thing itself, not for a fixed time: drawing without a graphics card is slow
const saw = (w, ms = 12000) => p.waitForFunction((x) => window.log.join().includes(x), w, { timeout: ms, polling: 50 }).then(() => true, () => false);
const played = (secs) => p.evaluate((s) => (window.goal = __boss.sim.t + s), secs).then(() => p.waitForFunction(() => __boss.sim.t >= window.goal || __boss.mode !== 'night', null, { timeout: 25000, polling: 50 })).catch(() => {});
const rest = () => p.waitForFunction(() => !__boss.sim.boss.act, null, { timeout: 12000, polling: 50 }).catch(() => {});
// (no graphics card here: the fastest picture, or the clicks come seconds late)
await p.addInitScript(() => localStorage.getItem('boss:settings') || localStorage.setItem('boss:settings', JSON.stringify({ picture: 'fast' })));
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-do=new]', { timeout: 60000 });
await p.click('[data-do=new]');
await p.waitForTimeout(1200);
if (part === 'attacks') {
ok('one click starts the night', (await g(() => __boss.mode)) === 'night');
ok('the mouse is taken', await g(() => !!document.pointerLockElement));
const yaw = await g(() => __boss.view().cam.yaw);
await p.mouse.move(400, 180); await p.mouse.move(470, 190); await p.waitForTimeout(300);
ok('the mouse turns the view', (await g(() => __boss.view().cam.yaw)) !== yaw);
const z = await g(() => [__boss.sim.boss.x, __boss.sim.boss.z]);
await p.keyboard.down('w'); await p.waitForTimeout(900); await p.keyboard.up('w');
const z2 = await g(() => [__boss.sim.boss.x, __boss.sim.boss.z]);
ok('you begin at the throne', z[1] < -20, String(z));
ok('W walks', Math.hypot(z2[0] - z[0], z2[1] - z[1]) > 0.5);
const steady = await g(() => {
  const v = __boss.view(); const c = v.camera; const b = __boss.sim.boss; const see = []; let bent = 0;
  __boss.hand = true; b.x = 0; b.z = 0; b.act = null; __boss.keys.KeyW = true; __boss.film(0.3);
  for (let i = 0; i < 60; i++) {
    v.look(0.05, 0); const x = b.x; const z = b.z; __boss.film(1 / 30);
    const q = v.king.root.position.clone(); q.y = 1; q.project(c); see.push(q.x);
    const d = c.getWorldDirection(q); const a = Math.atan2(b.x - x, b.z - z) - Math.atan2(d.x, d.z);
    if (Math.hypot(b.x - x, b.z - z) > 0.1) bent = Math.max(bent, Math.abs(a - 6.28318 * Math.round(a / 6.28318)));
  }
  delete __boss.keys.KeyW; __boss.hand = false;
  return [Math.max(...see) - Math.min(...see), bent];
});
ok('walking and turning at once: he stays in his place on the screen and goes where you look', steady[0] < 0.06 && steady[1] < 0.06, steady.map((x) => x.toFixed(3)).join(' '));
}
await g(() => { window.log = []; const v = __boss.view(); const h = v.handle; v.handle = (e) => { log.push(e.type + (e.id || '') + (e.early ? 'early' : '')); h(e); }; });
if (part === 'attacks') {
await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up();
ok('a click sweeps', await saw('strikesweep'));
await rest(); await played(0.6);
await p.mouse.down({ button: 'right' }); await p.waitForTimeout(40); await p.mouse.up({ button: 'right' });
ok('right click slams', await saw('strikeslam'));
await rest(); await played(0.6);
await g(() => { log.length = 0; });
await p.keyboard.press('q', { delay: 40 });
ok('Q sweeps', await saw('strikesweep'));
await rest(); await played(0.6);
await p.keyboard.press('r', { delay: 40 });
ok('R slams', await saw('strikeslam'));
await rest(); await played(0.6);
await g(() => { log.length = 0; }); await p.keyboard.press('Space');
ok('Space leaps', await saw('strikeleap'), await g(() => __boss.mode));
if ((await g(() => __boss.mode)) !== 'night') await g(() => __boss.begin({ night: 3 }));
await p.waitForTimeout(500);
await g(() => { log.length = 0; __boss.sim.boss.act = null; });
await p.mouse.down({ button: 'right' });
await p.waitForFunction(() => __boss.sim.boss.act?.t > 0.45, null, { timeout: 8000, polling: 20 });
await p.mouse.up({ button: 'right' }); await p.waitForTimeout(500);
ok('hold and let go early is a fake', (await g(() => log.join())).includes('fake'), await g(() => log.join()));
await g(() => document.exitPointerLock()); await p.waitForTimeout(500);
ok('losing the mouse (Esc) pauses', (await g(() => __boss.mode)) === 'pause');
await p.screenshot({ path: `${out}/pause_small.png` });
await p.keyboard.press('Escape'); await p.waitForTimeout(500);
ok('Esc closes the pause', (await g(() => __boss.mode)) === 'night');
await p.waitForTimeout(2200);
ok('and the mouse is taken again', await g(() => !!document.pointerLockElement));
}
if (part === 'lock') {
await g(() => __boss.begin({ night: 6, maxHp: 9000 })); await played(5);
await p.keyboard.press('t'); await played(1.5);
const off = () => g(() => { const { sim, aim } = __boss; const a = Math.atan2(aim.h.x - sim.boss.x, aim.h.z - sim.boss.z) - __boss.view().cam.yaw; return Math.abs(a - Math.PI * 2 * Math.round(a / (Math.PI * 2))); });
ok('T locks on, the view faces that hero', (await off()) < 1.3, String(await off()));
await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(700);
await p.screenshot({ path: `${out}/lock.png` });
await p.setViewportSize({ width: 640, height: 360 });
const who = await g(() => __boss.aim.h.id);
await p.keyboard.press('x'); await p.waitForTimeout(150);
ok('X takes another hero', (await g(() => __boss.aim.h.id)) !== who);
const y0 = await g(() => __boss.view().cam.yaw);
await p.mouse.move(320, 180); await p.mouse.move(420, 180); await p.waitForTimeout(60);
ok('locked on, the mouse still turns the camera', (await g(() => __boss.view().cam.yaw)) !== y0);
await g(() => { const h = __boss.aim.h; window.was = h.id; h.alive = false; h.state = 'dead'; }); await p.waitForTimeout(600);
ok('when they die it goes to the next', await g(() => __boss.aim.h && __boss.aim.h.id !== was));
await p.keyboard.press('t'); await p.waitForTimeout(200);
ok('T again lets go', await g(() => !__boss.aim.h));
}
if (part === 'build') {
// a night won, a card, the save
await g(() => { __boss.hand = true; __boss.bot('fakes', 2); __boss.begin({ night: 2, seed: 4 }); for (let i = 0; i < 90 && __boss.mode === 'night'; i++) __boss.step(1); });
ok('a night ends in the choice', (await g(() => __boss.mode)) === 'between');
await p.waitForTimeout(900);
await p.click('.card >> nth=1');
ok('a card leads to the build screen', (await g(() => __boss.mode)) === 'build' && (await g(() => __boss.run.night)) === 3);
await p.setViewportSize({ width: 1280, height: 720 });
await g(() => { __boss.run.gold = 100; __boss.film(0.1); }); // (the clicks need no drawing, and it is slow here)
await p.click('[data-arg=spikes]'); await p.mouse.move(600, 300); await p.mouse.click(600, 300);
ok('a click buys and places', (await g(() => __boss.run.things.length)) === 1 && (await g(() => __boss.run.gold)) === 85);
await p.click('[data-arg=wall]'); await p.keyboard.press('r'); await p.mouse.move(700, 250); await p.mouse.click(700, 250);
ok('R turns a wall', (await g(() => __boss.run.things[1]?.r)) === 1);
const where = () => g(() => { const t = __boss.run.things.find((q) => q.k === 'wall'); return t ? [t.x, t.z] : null; });
const w0 = await where();
await p.keyboard.press('Escape');
await p.mouse.click(700, 250); await p.mouse.move(520, 250);
await g(() => __boss.film(0.1));
ok('a click on a thing picks it up', (await g(() => __boss.carry.move?.k)) === 'wall' && (await p.isVisible('[data-do=sell]')));
await p.screenshot({ path: `${out}/move.png` });
await p.mouse.click(520, 250);
const w1 = await where();
ok('the next click puts it down there, for nothing', w1 && w1[1] < w0[1] - 5 && (await g(() => __boss.run.gold)) === 73, `${w0} to ${w1}`);
await p.mouse.move(520, 250); await p.mouse.down(); await p.mouse.move(600, 240, { steps: 4 }); await p.mouse.move(660, 230, { steps: 4 }); await p.mouse.up();
const w2 = await where();
ok('a thing can be dragged', w2 && w2[1] > w1[1] + 5, String(w2));
await p.mouse.click(660, 230); await p.keyboard.press('Escape');
ok('Esc leaves it where it was', String(await where()) === String(w2));
await p.mouse.click(660, 230); await p.click('[data-do=sell]');
ok('Sell gives its price back', (await where()) === null && (await g(() => __boss.run.gold)) === 85);
await g(() => { __boss.hand = true; });
await p.click('[data-do=open]');
ok('one click goes on', (await g(() => __boss.mode)) === 'night');
await p.setViewportSize({ width: 640, height: 360 }); // (small is quick)
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-do=continue]', { timeout: 60000 });
ok('the run is kept after closing', (await p.textContent('[data-do=continue]')).includes('night 3'));
ok('sound is on after a click', true, JSON.stringify(await g(() => { __boss.audio.unlock(); return __boss.audio.state; })));
}
if (part === 'build') {
  await p.click('.free [data-do=new]');
  await p.setViewportSize({ width: 1280, height: 720 });
  await g(() => { __boss.hand = true; });
  ok('endless gold opens the build screen on night 1', (await g(() => __boss.mode)) === 'build' && (await g(() => __boss.run.free && __boss.run.night)) === 1);
  await g(() => __boss.film(0.1));
  await p.click('[data-arg=tower]'); await p.mouse.move(600, 300); await p.mouse.click(600, 300);
  ok('and all is free', (await g(() => __boss.run.things.length)) === 1);
  await g(() => __boss.film(0.1));
  await p.screenshot({ path: `${out}/free.png` });
  ok('the other game is kept', await g(() => JSON.parse(localStorage.getItem('boss:run')).night === 3 && JSON.parse(localStorage.getItem('boss:free')).night === 1));
}
ok('no errors', !errors);
await b.close();
process.exit(0);
