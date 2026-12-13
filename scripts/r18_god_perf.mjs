// Frame cost of the god game (DESIGN §43): the world's step and the whole frame, at x1 and x4,
// near the village and zoomed out, at 1920x1080. node scripts/r18_god_perf.mjs (after a build).
import { createRequire } from 'node:module';
import { startServer } from './serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const server = await startServer(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(`http://localhost:${server.address().port}/dist/index.html`);
await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 30000 });
await page.evaluate(() => window.__game.newGame({ god: true, opening: false }));
await page.evaluate(() => {
  const g = window.__game;
  const wrap = (obj, name, key) => {
    const f = obj[name].bind(obj);
    obj[name] = (...a) => {
      const t0 = performance.now();
      const r = f(...a);
      window.__perf[key].push(performance.now() - t0);
      return r;
    };
  };
  window.__perf = { step: [], render: [] };
  wrap(g, 'worldStep', 'step');
  wrap(g, 'render', 'render');
  g.god.cam.centerOn(80 * 16, 60 * 16);
});
const out = [];
for (const [label, speed, scale] of [['x1 near', 1, 4], ['x4 near', 4, 4], ['x1 far', 1, 1], ['x4 far', 4, 1]]) {
  await page.evaluate(([s, sc]) => {
    const g = window.__game;
    g.god.setSpeed(s);
    g.god.cam.scale = sc;
    g.renderer.resize();
    g.god.cam.centerOn(80 * 16, 60 * 16);
    window.__perf = { step: [], render: [] };
  }, [speed, scale]);
  await page.waitForTimeout(4000);
  const r = await page.evaluate(() => {
    const p = window.__perf;
    const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
    const p95 = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)] : 0);
    return { step: avg(p.step), stepP95: p95(p.step), render: avg(p.render), steps: p.step.length, frames: p.render.length, fps: window.__game.loop.fps };
  });
  out.push({ label, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 100) / 100])) });
}
console.table(out);
await browser.close();
server.close();
