// Pictures of the game, to look at:  node games/boss/tools/look.mjs <outDir> [scene...]
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const page_ = `file://${path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../dist/boss/index.html')}`;
const out = process.argv[2] || 'screenshots';
const only = process.argv.slice(3);
await mkdir(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack));
p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
await p.goto(page_, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__boss?.view()?.king, null, { timeout: 60000 });
await p.waitForTimeout(1500);
await p.evaluate((l) => __boss.view().setPicture(l), process.env.PICTURE || 'best');
const shot = (n) => p.screenshot({ path: `${out}/${n}.png` });
const hold = (id, secs) => p.evaluate(([i, s]) => { __boss.hold[i] = 1; __boss.film(s); }, [id, secs]);
const SC = {
  async title() { await shot('title'); },
  async fight() {
    await p.evaluate(() => { __boss.hand = true; __boss.begin({ night: 4 }); __boss.film(4.6); });
    await shot('fight1');
    await hold('sweep', 0.5); await shot('sweep_wind');
    await p.evaluate(() => __boss.film(0.2)); await shot('sweep_hit');
    await p.evaluate(() => { delete __boss.hold.sweep; __boss.film(0.9); });
    await hold('slam', 0.8); await shot('slam_wind');
    await p.evaluate(() => __boss.film(0.27)); await shot('slam_hit');
    await p.evaluate(() => { delete __boss.hold.slam; __boss.film(1.2); });
    await hold('leap', 0.85); await shot('leap_air');
    await p.evaluate(() => { delete __boss.hold.leap; __boss.film(1.2); });
  },
  async powers() {
    await p.evaluate(() => { __boss.hand = true; __boss.begin({ night: 9, maxHp: 700, owned: ['sweep', 'slam', 'leap', 'breath', 'hands'], town: { sweep: 0.75, slam: 0.5, leap: 0.35, breath: 0.1 } }); __boss.film(5); });
    await hold('hands', 1.1); await shot('hands');
    await p.evaluate(() => { delete __boss.hold.hands; __boss.film(0.6); });
    await hold('breath', 1.3); await shot('breath');
    await p.evaluate(() => { delete __boss.hold.breath; __boss.film(1.2); });
    await hold('sweep', 0.5); await p.evaluate(() => { delete __boss.hold.sweep; __boss.film(0.15); }); await shot('fake');
  },
  async bot() {
    await p.evaluate(() => { __boss.hand = true; __boss.bot('fakes', 3); __boss.begin({ night: 5, seed: 8, town: { sweep: 0.5, slam: 0.4, leap: 0.3 } }); });
    for (let i = 0; i < 8 && (await p.evaluate(() => __boss.mode)) === 'night'; i++) { await p.evaluate(() => __boss.film(2.5)); await shot(`bot${i}`); }
    await p.evaluate(() => { for (let i = 0; i < 100 && __boss.mode === 'night'; i++) __boss.step(1); });
    await p.waitForTimeout(400); await shot('between');
  },
  async fell() {
    await p.evaluate(() => { __boss.hand = true; __boss.bot(null); __boss.begin({ night: 7, maxHp: 60, town: { sweep: 0.8, slam: 0.4 } }); for (let i = 0; i < 100 && !__boss.sim.over; i++) __boss.film(0.2); __boss.film(1.4); });
    await shot('fall');
    await p.evaluate(() => __boss.film(2.5)); await p.waitForTimeout(400); await shot('fell');
  },
};
SC.shop = async () => {
  await p.evaluate(() => {
    const t = (k, x, z, r = 0, door) => ({ k, x, z, r, door, paid: 9 });
    window.TH = [t('wall', 0, 20.5), t('wall', -5, 20.5), t('wall', 5, 20.5), t('wall', -15.5, 7, 1), t('wall', 15.5, 7, 1), t('spikes', 0, 16), t('spikes', -4, 12), t('spikes', 5, 9), t('tar', 0, 24), t('tar', 17, 3), t('gate', 0, 30, 0, 'south'), t('gate', 0, 30, 0, 'south'), t('gate', 22.5, 7.5, 1, 'east'), t('soldier', -4, 6), t('soldier', 4, 6), t('mage', 0, -2), t('tower', -7, 0), t('tower', 8, 14)];
    __boss.hand = true; __boss.shop({ night: 6, gold: 140, things: TH }); __boss.film(0.5);
  });
  await p.mouse.move(560, 330); await shot('shop0');
  await p.click('[data-arg=wall]'); await p.mouse.move(620, 330); await p.evaluate(() => __boss.film(0.1)); await shot('shop1');
  await p.evaluate(() => { __boss.bot(null); __boss.begin({ night: 6, seed: 3, maxHp: 2000, things: TH }); __boss.film(7); });
  await shot('built1');
  await p.evaluate(() => { __boss.keys.KeyS = true; __boss.film(0.7); delete __boss.keys.KeyS; __boss.film(1.5); }); await shot('built2');
  await p.evaluate(() => { __boss.sim.heroes.forEach((h) => { h.brave = false; h.hp = h.maxHp * 0.15; }); __boss.film(5); }); await shot('built3');
};
SC.cam = async () => {
  await p.evaluate(() => { __boss.hand = true; __boss.bot('fakes', 3); __boss.begin({ night: 6, seed: 8, maxHp: 900 }); });
  for (let i = 0; i < 6; i++) { await p.evaluate(() => __boss.film(2.7)); await shot(`cam${i}`); }
};
SC.full = async () => {
  // the fullest screens, at both sizes
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate(() => { __boss.hand = true; __boss.bot(null); __boss.begin({ night: 12, owned: ['sweep', 'slam', 'leap', 'breath', 'hands'], town: { sweep: 0.9, slam: 0.7, leap: 0.6, breath: 0.4, hands: 0.3, fake: 0.6, trap: 0.4 }, habits: { open: { sweep: 9 }, after: {}, whom: {} } }); __boss.film(4); const s = __boss.sim; s.waiting.length = 0; s.heroes.slice(0, 6).forEach((x) => { x.hp = 1; x.brave = false; x.seen = { sweep: 0.2, slam: 0.1 }; }); s.heroes.slice(6).forEach((x) => { x.alive = false; x.state = 'dead'; }); __boss.film(9); });
    await p.waitForTimeout(300); await shot(`full_between_${h}`);
    console.log(h, 'mode', await p.evaluate(() => { const e = document.querySelector('.panel'); return `${__boss.mode} panel ${e?.scrollHeight} in ${e?.clientHeight}`; }));
    await p.evaluate(() => __boss.begin({ night: 2 })); await p.keyboard.press('Escape'); await p.waitForTimeout(200); await shot(`full_pause_${h}`);
    await p.keyboard.press('Escape');
  }
};
for (const k of only.length ? only : Object.keys(SC)) { console.log(k); await SC[k](); }
await b.close();
