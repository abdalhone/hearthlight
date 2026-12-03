// Round 16 merge (DESIGN §41.0): make two real old saves in their own builds, for the save seam.
//   - Antigravity's build (09f75ad): the pact sealed "before" (Harvest given), Harvest on hotbar
//     slot 1, Lyra knowing soul_harvest_lore from day one, the Hollow Stag beaten, the stranger
//     standing in the stag's old South Meadow clearing (trees grow there again now), a few
//     words said aloud in the square, settings saved without settingsRev.
//   - Version 12 (c484794): the pact sealed "after", a weave on slot 1, the same place.
// Each build is a clean checkout with dist/ built (`node scripts/build.mjs`):
//   R16_OLD_AG=/path/to/09f75ad R16_OLD_V12=/path/to/c484794 node scripts/r16_old_saves.mjs
// Writes tests/fixtures/save_09f75ad.json.gz and save_c484794_pact.json.gz ({ save, settings }).
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const REPO = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(`${REPO}/package.json`);
const { chromium } = require('playwright');
const BUILDS = [
  { ver: '09f75ad', root: process.env.R16_OLD_AG || '/home/user/hl-wt/r16-base-pre', ag: true },
  { ver: 'c484794_pact', root: process.env.R16_OLD_V12 || '/home/user/hl-wt/scan-play-v12', ag: false },
];

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.mp3': 'audio/mpeg', '.png': 'image/png', '.css': 'text/css' };
function serve(root) {
  const server = http.createServer(async (req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(root + path.sep)) return res.writeHead(403).end();
    try {
      const body = await readFile(p);
      res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

const browser = await chromium.launch();
for (const B of BUILDS) {
  const server = await serve(B.root);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/\/voice\/.+\.mp3$/, (r) => r.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/dist/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 90000 });
  await page.evaluate(() => window.__game.newGame());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 90000 });
  await page.waitForTimeout(1000);
  const made = await page.evaluate(async ({ ag }) => {
    const g = window.__game;
    const T = 16;
    try { g.story?.skip?.(); } catch {}
    const P = g.player;
    while (P.level < 9) g.combat.giveXp(P, Math.max(1, g.combat.xpToNext(P.level) - (P.xp || 0)));
    // The pact: Antigravity's gave Harvest with it.
    const sealed = g.villain?.seal?.(ag ? 'before' : 'after') ?? null;
    // Slot 1: Harvest (Antigravity) or a plain dark bolt (Version 12).
    const slot = g.magic.setSlot(0, ag ? { name: 'Dark Harvest', shape: 'harvest', essences: ['dark'], twists: [], prices: [] } : { name: 'Plain Bolt', shape: 'bolt', essences: ['raw'], twists: [], prices: [] });
    // Words said aloud in the square, before the overheard list existed.
    const bram = g.entities.get('bram');
    const elda = g.entities.get('elda');
    for (const v of [bram, elda]) if (v) { v.x = P.x + 20; v.y = P.y + (v === bram ? 0 : 14); }
    let aloud = null;
    try { aloud = await Promise.race([g.village?.sayAloud?.('Good morning to you both. Has the forge been busy?'), new Promise((r) => setTimeout(() => r('timeout'), 8000))]); } catch (e) { aloud = String(e); }
    // The Hollow Stag, beaten (Antigravity's build has it; Version 12 has no stag).
    let stag = null;
    if (g.bosses?.record && g.bosses.get?.('hollow_stag')) {
      const rec = g.bosses.record('hollow_stag');
      rec.defeated = true;
      rec.day = g.clock?.day ?? 1;
      stag = true;
    }
    // A setting changed (stored without settingsRev).
    try { g.setSetting?.('showFps', false); } catch {}
    // Standing in the stag's old clearing in South Meadow (106, 105).
    P.x = 106 * T + 8;
    P.y = 105 * T + 8;
    const knows = (g.companion?.mind?.knowledgeStore?.list || []).filter((k) => /unkindl|forbidden working/i.test(`${k.subject} ${k.text}`)).length;
    await g.save.save('manual');
    return {
      sealed,
      slot: slot?.ok ?? slot,
      aloud: typeof aloud === 'string' ? aloud : !!aloud,
      stag,
      knows,
      learned: !!g.unkindle?.learned,
      shapes: [...(g.magic.unlocked?.shapes || [])],
      save: localStorage.getItem('hearthlight.save.v1'),
      settings: localStorage.getItem('hearthlight.settings.v1'),
    };
  }, { ag: B.ag });
  const { save, settings, ...info } = made;
  console.log(B.ver, JSON.stringify(info), 'errors', errors.slice(0, 3));
  // The saved model field keeps its place but not its value: no model identifier goes into the
  // repository (an old version's saved string is all that matters, and the marker decides).
  const set = settings ? JSON.parse(settings) : null;
  if (set && typeof set.apiModel === 'string') set.apiModel = 'saved-by-an-older-version';
  await writeFile(`${REPO}/tests/fixtures/save_${B.ver}.json.gz`, gzipSync(JSON.stringify({ made: B.ver, save: JSON.parse(save), settings: set })));
  await ctx.close();
  server.close();
}
await browser.close();
