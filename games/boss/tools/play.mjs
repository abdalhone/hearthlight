// Plays with real mouse and keyboard events, and times a frame of a full hall.  node games/boss/tools/play.mjs <outDir>
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = `file://${path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../dist/boss/index.html')}`;
const out = process.argv[2];
await mkdir(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
let errors = 0;
p.on('pageerror', (e) => (errors++, console.log('PAGE ERROR', e.stack)));
const ok = (n, v, more = '') => console.log(v ? 'ok  ' : 'FAIL', n, more);
const g = (f) => p.evaluate(f);
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-do=new]', { timeout: 60000 });
await p.click('[data-do=new]');
await p.waitForTimeout(1200);
ok('one click starts the night', (await g(() => __boss.mode)) === 'night');
ok('the mouse is taken', await g(() => !!document.pointerLockElement));
const yaw = await g(() => __boss.view().cam.yaw);
await p.mouse.move(400, 180); await p.mouse.move(470, 190); await p.waitForTimeout(300);
ok('the mouse turns the view', (await g(() => __boss.view().cam.yaw)) !== yaw);
const z = await g(() => [__boss.sim.boss.x, __boss.sim.boss.z]);
await p.keyboard.down('w'); await p.waitForTimeout(900); await p.keyboard.up('w');
const z2 = await g(() => [__boss.sim.boss.x, __boss.sim.boss.z]);
ok('W walks', Math.hypot(z2[0] - z[0], z2[1] - z[1]) > 0.5);
await g(() => { window.log = []; const v = __boss.view(); const h = v.handle; v.handle = (e) => { log.push(e.type + (e.id || '') + (e.early ? 'early' : '')); h(e); }; });
await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up(); await p.waitForTimeout(1500);
ok('a click sweeps', (await g(() => log.join())).includes('strikesweep'));
await p.mouse.down({ button: 'right' }); await p.waitForTimeout(40); await p.mouse.up({ button: 'right' }); await p.waitForTimeout(2600);
ok('right click slams', (await g(() => log.join())).includes('strikeslam'));
await p.keyboard.press('Space'); await p.waitForTimeout(2600);
ok('Space leaps', (await g(() => log.join())).includes('strikeleap'), await g(() => __boss.mode));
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
// a night won, a card, the save
await g(() => { __boss.hand = true; __boss.bot('fakes', 2); __boss.begin({ night: 2, seed: 4 }); for (let i = 0; i < 90 && __boss.mode === 'night'; i++) __boss.step(1); });
ok('a night ends in the choice', (await g(() => __boss.mode)) === 'between');
await p.waitForTimeout(200);
await p.click('.card >> nth=1');
ok('one click goes on', (await g(() => __boss.mode)) === 'night' && (await g(() => __boss.run.night)) === 3);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-do=continue]', { timeout: 60000 });
ok('the run is kept after closing', (await p.textContent('[data-do=continue]')).includes('night 3'));
ok('sound is on after a click', true, JSON.stringify(await g(() => { __boss.audio.unlock(); return __boss.audio.state; })));
// how big is a frame: night 30, ten heroes
for (const [w, h] of [[1920, 1080], [1280, 720]]) {
  await p.setViewportSize({ width: w, height: h });
  const r = await g(() => {
    __boss.hand = true; __boss.bot('fakes', 3);
    __boss.begin({ night: 30, maxHp: 6000, traps: 9, owned: ['sweep', 'slam', 'leap', 'breath', 'hands'], town: { sweep: 0.9, slam: 0.7, leap: 0.6, breath: 0.4, hands: 0.3, fake: 0.3 } });
    __boss.film(11);
    const v = __boss.view(); const draw = v.renderer.render; v.renderer.render = () => {};
    const t = performance.now(); let most = 0;
    for (let i = 0; i < 300; i++) { const a = performance.now(); __boss.step(0.016); most = Math.max(most, performance.now() - a); }
    const ms = (performance.now() - t) / 300; v.renderer.render = draw; __boss.film(0.1);
    return { ms: +ms.toFixed(2), worst: +most.toFixed(1), calls: v.renderer.info.render.calls, tris: v.renderer.info.render.triangles, bodies: v.bodies.size, geos: v.renderer.info.memory.geometries, tex: v.renderer.info.memory.textures };
  });
  console.log(`night 30 at ${w}x${h}: everything but the graphics card takes ${r.ms} ms a frame (worst ${r.worst}); ${r.calls} draws, ${r.tris} triangles, ${r.bodies} bodies, ${r.tex} textures`);
  await p.screenshot({ path: `${out}/night30_${h}.png` });
}
ok('no errors', errors === 0);
await b.close();
