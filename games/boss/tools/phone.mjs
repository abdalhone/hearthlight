// (four parts side by side: each telephone, the fight and the shop)
// Plays with real finger touches on two telephones, one held sideways and one upright.  node games/boss/tools/phone.mjs <outDir>
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, me, out, part] = process.argv;
if (!part) {
  const run = (n) => new Promise((res) => execFile(process.execPath, [me, out, n], (e, o, er) => res(o + (e ? er : ''))));
  for (const t of await Promise.all(['sideways', 'upright', 'sideways-shop', 'upright-shop'].map(run))) process.stdout.write(t);
  process.exit(0);
}
await mkdir(out, { recursive: true });
const up_ = part.startsWith('upright');
const shopping = part.endsWith('shop');
const W = up_ ? 390 : 844;
const H = up_ ? 844 : 390;
const port = 41795 + up_ + 2 * shopping;
const server = spawn(process.execPath, [path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../serve.mjs'), String(port)], { stdio: 'ignore' });
process.on('exit', () => server.kill());
await new Promise((r) => setTimeout(r, 600));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const p = await ctx.newPage();
let bad = 0;
const ok = (n, v, more = '') => { bad += !v; console.log(v ? 'ok  ' : 'FAIL', `${part}: ${n}`, more); };
p.on('pageerror', (e) => ok('no errors', false, e.stack));
p.on('console', (m) => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && ok('no errors', false, m.text().slice(0, 500)));
const g = (f, a) => p.evaluate(f, a);
const shot = (n) => p.screenshot({ path: `${out}/${part}-${n}.png` });
const cdp = await ctx.newCDPSession(p);
const fingers = new Map();
const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers].map(([id, [x, y]]) => ({ id, x, y })) });
const down = (id, x, y) => (fingers.set(id, [x, y]), send('touchStart'));
const move = (id, x, y) => (fingers.set(id, [x, y]), send('touchMove'));
const up = (id) => (fingers.delete(id), send('touchEnd'));
const mid = async (q) => { const r = await p.locator(q).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const until = (f, a, ms = 15000) => p.waitForFunction(f, a, { timeout: ms, polling: 50 }).then(() => true, () => false);
await p.goto(`http://127.0.0.1:${port}/dist/boss/`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-do=new]', { timeout: 60000 });
ok('a telephone starts with the light picture', (await g(() => __boss.view().level)) === 'phone');
if (!shopping) {
await shot('title');
await p.tap('[data-do=new]');
ok('one tap starts the night', await until(() => __boss.mode === 'night'));
await g(() => { window.log = []; const v = __boss.view(); const h = v.handle; v.handle = (e) => { log.push(e.type + (e.id || '') + (e.early ? 'early' : '')); h(e); }; __boss.sim.boss.hp = __boss.sim.boss.maxHp = 9999; });
const saw = (w) => until((x) => window.log.join().includes(x), w);
await until(() => __boss.sim.t > 1.5);
// walk with one thumb and turn with the other, at once
const a = await g(() => [__boss.sim.boss.x, __boss.sim.boss.z, __boss.view().cam.yaw]);
await down(1, W * 0.2, H * 0.7); await move(1, W * 0.2, H * 0.7 - 60);
await down(2, W * 0.6, H * 0.4); await move(2, W * 0.6 + 40, H * 0.4);
await until((t) => __boss.sim.t > t + 0.8, await g(() => __boss.sim.t));
await shot('walk');
const c = await g(() => [__boss.sim.boss.x, __boss.sim.boss.z, __boss.view().cam.yaw]);
ok('the left thumb walks', Math.hypot(c[0] - a[0], c[1] - a[1]) > 1);
ok('the right thumb turns, at the same time', Math.abs(c[2] - a[2]) > 0.1, (c[2] - a[2]).toFixed(2));
await up(2); await up(1);
ok('let go: he stands still', (await g(() => __boss.touch.x === 0 && __boss.touch.y === 0)));
for (const id of ['sweep', 'slam', 'leap']) {
  await until(() => !__boss.sim.boss.act);
  const [x, y] = await mid(`.arm[data-id=${id}]`);
  await p.touchscreen.tap(x, y); // (down and up at once, as a quick finger does)
  ok(`a tap on the button: ${id}`, await saw(`strike${id}`));
}
// hold, let go early: a fake. (held for a part of the wind-up, measured in the time of the game)
await until(() => !__boss.sim.boss.act);
const [sx, sy] = await mid('.arm[data-id=slam]');
await down(3, sx, sy);
await until(() => __boss.sim.boss.act?.phase === 'wind' && __boss.sim.boss.act.t > 0.3);
await up(3);
ok('hold and let go early: a fake', await saw('fake'));
await p.tap('[data-tap=lock]');
ok('Lock locks', await g(() => __boss.aim.on || !__boss.sim.heroes.some((h) => h.alive && !h.out)));
await p.tap('[data-tap=pause]');
ok('the pause button', (await g(() => __boss.mode)) === 'pause');
await shot('pause');
ok('the words stay inside the screen', await g(() => document.querySelector('.panel').scrollWidth <= innerWidth));
await p.locator('[data-do=back]').tap(); // (waits for the 0.7 s in which a screen does not listen)
if (!(await until(() => __boss.mode === 'night', null, 1500))) await p.locator('[data-do=back]').tap();
ok('and back', await until(() => __boss.mode === 'night'));
// a later night, with everything owned and every kind of weird one
await g(() => {
  const B = __boss; B.hand = true;
  B.begin({ night: 9, seed: 11, maxHp: 900, owned: ['sweep', 'slam', 'leap', 'breath', 'hands'] });
  B.film(5);
  ['giant', 'tiny', 'bouncy', 'head', 'golden', 'chicken', 'ghost', 'bomb', 'puffer', 'split'].forEach((w, i) => B.sim.heroes[i] && B.sim.change(B.sim.heroes[i], w));
  B.film(1);
});
await shot('weird');
const over = await g(() => [...document.querySelectorAll('.arm,#pads button')].map((e) => e.getBoundingClientRect()).filter((r) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || Math.min(r.width, r.height) < 44).length);
ok('every button is on the screen and big enough for a thumb', over === 0);
} else {
await g(() => { __boss.hand = false; __boss.shop({ night: 5, gold: 300 }); });
await p.waitForTimeout(600);
await p.tap('[data-arg=tar]');
await shot('shop');
const spot = await g(() => { const v = new (__boss.view().camera.position.constructor)(6, 0, 12).project(__boss.view().camera); return [(v.x / 2 + 0.5) * innerWidth, (0.5 - v.y / 2) * innerHeight]; });
await down(1, ...spot); await up(1);
ok('tap the floor: it stands there', await until(() => __boss.run.things.length === 1));
await g(() => __boss.carry.k && document.querySelector('[data-arg=tar]').click()); // empty hand
await down(1, ...spot); await p.waitForTimeout(80); await move(1, spot[0] - 20, spot[1]); await move(1, spot[0] - 40, spot[1]); await up(1);
const t = await g(() => __boss.run.things[0]);
ok('drag it somewhere else', t && Math.hypot(t.x - 6, t.z - 12) > 2, JSON.stringify(t));
await p.waitForTimeout(200);
await down(1, spot[0] - 40, spot[1]); await up(1);
await p.waitForSelector('[data-do=sell]', { timeout: 5000 }).catch(() => {});
await shot('sell');
await p.tap('[data-do=sell]', { timeout: 4000 }).catch(() => {});
ok('tap it and sell it', await g(() => __boss.run.things.length === 0 && __boss.run.gold === 300), await g(() => JSON.stringify([__boss.run.things.length, __boss.run.gold])));
}
await b.close();
process.exit(bad ? 1 : 0);
