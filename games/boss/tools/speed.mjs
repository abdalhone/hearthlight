// How heavy is the fullest hall? Everything but the graphics card, which this cannot measure.  node games/boss/tools/speed.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFile } from 'node:child_process';
if (!process.argv[2]) {
  // each picture in its own browser
  for (const t of await Promise.all(['best', 'good', 'fast', 'phone'].map((l) => new Promise((res) => execFile(process.execPath, [process.argv[1], l], (e, o, er) => res(o + (e ? er : ''))))))) process.stdout.write(t);
  process.exit(0);
}
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack));
await p.goto(`file://${path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../dist/boss/index.html')}`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-do=new]', { timeout: 60000 });
for (const level of [process.argv[2]]) {
  const r = await p.evaluate((l) => {
    __boss.hand = true; __boss.bot('fakes', 3); __boss.view().setPicture(l);
    __boss.begin({ night: 30, maxHp: 6000, things: Array.from({ length: 40 }, (_, i) => ({ k: ['wall', 'spikes', 'tar', 'soldier', 'mage', 'tower', 'wall', 'gate'][i % 8], x: -18 + (i % 9) * 4.4, z: -14 + Math.floor(i / 9) * 8 + 0.5, r: 0, door: 'south' })), owned: ['sweep', 'slam', 'leap', 'breath', 'hands'], town: { sweep: 0.9, slam: 0.7, leap: 0.6, breath: 0.4, hands: 0.3, fake: 0.3 } });
    __boss.film(11);
    const v = __boss.view(); const i = v.renderer.info.render;
    const size = [i.calls, i.triangles];
    const draw = v.renderer.render; v.renderer.render = () => {};
    const t = performance.now(); let most = 0;
    for (let k = 0; k < 300; k++) { const a = performance.now(); __boss.step(0.016); most = Math.max(most, performance.now() - a); }
    const ms = (performance.now() - t) / 300; v.renderer.render = draw;
  
    return { ms: ms.toFixed(2), most: most.toFixed(1), size };
  }, level);
  console.log(`night 30, ${level}: rules and movement ${r.ms} ms a frame (worst ${r.most}); ${r.size[0]} draws, ${r.size[1]} triangles`);
}
await b.close();
