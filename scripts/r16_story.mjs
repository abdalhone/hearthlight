// Round 16, the merge's story (DESIGN §41.0): one run that walks the author's four decisions, every
// one of the scan's 45 items and the seams between the three builders, in the built game, in a real
// browser, the way the author plays: a computer (1280x720, keys and the mouse), a phone held
// sideways (844x390 at 4x CPU) and upright (390x844), with real taps, clicks and keys. It prints one
// table: item | pass/fail | evidence.
//
//   npm run build && node scripts/r16_story.mjs [--sizes desk,land,port] [--skip-children]
//                                               [--only own,children,tests] [--batch FILE]
//
// Three parts, one heavy browser run at a time:
//   children: the four builders' own browser checks (r16_base_check, r16_bosses_check,
//             r16_talk_check, r16_screens_check), run one after another on this build on all four
//             screens (the small 667x375 too); their PASS/FAIL lines are evidence for their items.
//   own:      this script's own play, on the three screens:
//               oldsave_ag   a real save from Antigravity's build (tests/fixtures/save_09f75ad):
//                            Harvest on slot 1 and in the pact's gifts, the stag beaten, standing in
//                            its old meadow clearing; continued from the title (a tap / click), then
//                            saved, reloaded and continued again (round trip).
//               oldsave_v12  a real Version 12 save with the pact made after: it loads as it was.
//               warnwalk     a level-1 stranger walks up the Rime Hollow track unannounced: the level
//                            warning stays up when the map mark comes; the bell (a tap / click) opens
//                            Notices with both; stepping in, the boss bar and the corner bell do not
//                            cover each other.
//               hrescue      Bram walks with you; you go down: the bell steps aside, H (computer) or
//                            the Call for help button (phones) calls, Notices does not open, and
//                            Bram comes.
//               offline      no Claude: Lyra answers through the chat with the offline mark; no
//                            notice raised for it piles into the toasts or Notices; the bell still
//                            opens Notices after.
//               shop         Garrick's, Bram's, Mira's and Elda's wares (Trade, tapped): none of the
//                            new bosses' gear for sale; the Rimeheart Cloak in the bag sells for a
//                            real price where it is bought.
//               forgive      a boss fight: Bram forgives two stray blows and leaves at the third
//                            (#15); Lyra struck eight times defends herself and judges (#16).
//               aloud        four lines said aloud in the square: Bram's notes about you stay his
//                            own, overheard words go to their own short list (#29).
//               vale         the vale's trees are Version 12's 686; no arena inside the vale; nothing
//                            waits at the meadow path's end (#4, #35).
//               track        every new track reaches its clearing from its post on foot, never
//                            through water (#44).
//               stagline     the Hollow Stag beaten with Lyra at your side: her line names no season
//                            (#41).
//               howto        the title's How to play (a tap / click) gives the real charge cost (#45).
//               server       play.bat builds first and stops on a failed build, on the game's own
//                            port; serve.mjs answers only on this computer and refuses hidden paths;
//                            the game plays from it (#20, #36, #37).
//               docs         DESIGN §40 has one numbering and §41.0-41.4 are written (#21).
//   tests:    the seam, talk and magic test files (node --test), for the items with no screen.
//
// --batch FILE: the summary of the brief's checks (one line per check) for #39's row.
// --skip-children reads the children's logs already in $OUT; --only tests --reuse-own rebuilds the
// table from the same run's own evidence ($OUT/own.json) without playing it again.
// Screenshots at deviceScaleFactor 1 into $OUT (default screenshots/r16_story). Exit 1 on a fail.
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { existsSync, readFileSync, createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const SIZES_WANT = opt('--sizes')?.split(',') || ['desk', 'land', 'port'];
const PARTS = opt('--only')?.split(',') || ['children', 'own', 'tests'];
const OWN_ONLY = opt('--own')?.split(',') || null;
const SKIP_CHILDREN = argv.includes('--skip-children');
const BATCH = opt('--batch');
const OUT = process.env.OUT || opt('--out') || path.join(HERE, 'screenshots/r16_story');
await mkdir(OUT, { recursive: true });

const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { startServer, GAME_PORT, resolveServed } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);
const { ROADS, BOSS_SITES } = await import(pathToFileURL(path.join(HERE, 'src/world/wilds_layout.js')).href);
const { BOSS_GEAR } = await import(pathToFileURL(path.join(HERE, 'src/gear/gear_data.js')).href);
const { PACT_GIFTS } = await import(pathToFileURL(path.join(HERE, 'src/story/villain.js')).href);

const SIZES = [
  { name: 'desk', w: 1280, h: 720, phone: false },
  { name: 'land', w: 844, h: 390, phone: true, throttle: 4 },
  { name: 'small', w: 667, h: 375, phone: true },
  { name: 'port', w: 390, h: 844, phone: true },
].filter((s) => SIZES_WANT.includes(s.name));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SAVE_KEY = 'hearthlight.save.v1';
const NEW_GEAR = [...BOSS_GEAR.hollow_stag, ...BOSS_GEAR.storm_echo, ...BOSS_GEAR.iron_shepherd];

// ------------------------------------------------------------------ evidence

// own[key][size] = { ok, detail, shot }
const own = {};
const ownCheck = (key, size, ok, detail = '', shot = null) => {
  (own[key] ||= {})[size] = { ok: !!ok, detail: String(detail).slice(0, 300), shot };
  console.log(`${ok ? 'PASS' : 'FAIL'} [${size}] ${key}${detail ? ` — ${String(detail).slice(0, 300)}` : ''}`);
  return !!ok;
};
// Several checks under one key on one size: all must pass.
const ownAll = (key, size, parts, shot = null) => {
  const bad = parts.filter(([ok]) => !ok);
  return ownCheck(key, size, bad.length === 0, (bad.length ? bad : parts).map(([ok, what, d]) => `${ok ? '' : 'NOT '}${what}${d ? ` (${String(d).slice(0, 120)})` : ''}`).join('; '), shot);
};

// children[script] = [{ ok, size, section, text }]
const children = {};
// tests[name] = ok
const tests = {};

// ------------------------------------------------------------------ the children

async function runChild(script) {
  const log = path.join(OUT, 'children', `${script}.log`);
  await mkdir(path.join(OUT, 'children', script), { recursive: true });
  if (!SKIP_CHILDREN || !existsSync(log)) {
    console.log(`\n== ${script} (child run; one at a time)`);
    await new Promise((resolve) => {
      const out = createWriteStream(log);
      const p = spawn(process.execPath, [path.join(HERE, 'scripts', `${script}.mjs`)], { cwd: HERE, env: { ...process.env, OUT: path.join(OUT, 'children', script) } });
      p.stdout.pipe(out);
      p.stderr.pipe(out);
      p.on('exit', resolve);
    });
  }
  const lines = (await readFile(log, 'utf8')).split('\n');
  const rows = [];
  for (const l of lines) {
    const m = /^\s*(PASS|FAIL)\s+(.*)$/.exec(l);
    if (!m) continue;
    const text = m[2];
    // "[desk] book: …" (base, bosses, screens) or "desk offline: …" (talk)
    let size = null;
    let section = null;
    let mm = /^\[(\w+)\]\s+(\w+)\b/.exec(text);
    if (mm) [, size, section] = mm;
    else if ((mm = /^(desk|land|small|port)\s+(\w+)/.exec(text))) [, size, section] = mm;
    rows.push({ ok: m[1] === 'PASS', size, section, text });
  }
  children[script] = rows;
  const pass = rows.filter((r) => r.ok).length;
  console.log(`== ${script}: ${pass}/${rows.length} (log ${log})`);
}

// A child's section: passes when it ran on the screens it is for (the computer and both phones,
// unless the item lives on one kind of screen only) and failed nowhere.
function childEvidence(script, section, only = null) {
  const rows = (children[script] || []).filter((r) => r.section === section);
  if (!rows.length) return { ok: false, text: `${script} ${section}: not run` };
  const fails = rows.filter((r) => !r.ok);
  const sizes = [...new Set(rows.map((r) => r.size))];
  const want = (only || ['desk', 'land', 'port']).filter((s) => SIZES_WANT.includes(s));
  const missing = want.filter((s) => !sizes.includes(s));
  const ok = !fails.length && !missing.length;
  return { ok, text: `${script} ${section} ${rows.length - fails.length}/${rows.length} on ${sizes.join('+')}${fails.length ? ` FAIL: ${fails[0].text.slice(0, 120)}` : ''}${missing.length ? ` (missing ${missing.join(',')})` : ''}` };
}

function ownEvidence(key) {
  const r = own[key];
  if (!r) return { ok: false, text: `${key}: not run` };
  const want = key === 'server' || key === 'docs' ? ['desk'] : SIZES.map((s) => s.name);
  const missing = want.filter((s) => !r[s]);
  const fails = Object.entries(r).filter(([, v]) => !v.ok);
  return { ok: !fails.length && !missing.length, text: `${key} ${Object.keys(r).length - fails.length}/${Object.keys(r).length} on ${Object.keys(r).join('+')}${fails.length ? ` FAIL [${fails[0][0]}] ${fails[0][1].detail.slice(0, 140)}` : ''}${missing.length ? ` (missing ${missing.join(',')})` : ''}` };
}

function testEvidence(re) {
  const hits = Object.entries(tests).filter(([n]) => re.test(n));
  if (!hits.length) return { ok: false, text: `test ${re.source}: none found` };
  const bad = hits.filter(([, ok]) => !ok);
  return { ok: !bad.length, text: `${hits.length - bad.length}/${hits.length} tests /${re.source.slice(0, 40)}/${bad.length ? ` FAIL: ${bad[0][0].slice(0, 80)}` : ''}` };
}

function batchEvidence(names) {
  if (!BATCH || !existsSync(BATCH)) return { ok: false, text: 'batch summary not given (--batch)' };
  const lines = readFileSync(BATCH, 'utf8').split('\n');
  const got = names.map((n) => lines.filter((l) => l.startsWith(`${n} `)).pop() || `${n}: not run`);
  const ok = got.every((l) => / rc=0 /.test(l));
  return { ok, text: got.map((l) => l.replace(/ :: .*/, '').replace(/ rc=/, ' rc=')).join('; ') };
}

// ------------------------------------------------------------------ the browser

let server = null;
let url = null;
let browser = null;

async function open(size, { fresh = true, throttle = true, storage = null } = {}) {
  const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, isMobile: size.phone, hasTouch: size.phone });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|net::ERR|Failed to load resource/.test(m.text())) errors.push(`console.error: ${m.text()}`);
  });
  await page.route(/\/voice\/.+\.mp3$/, (r) => r.abort());
  if (storage) await page.addInitScript(({ k, v }) => {
    if (!sessionStorage.getItem('r16_story_seeded')) {
      localStorage.setItem(k, v);
      sessionStorage.setItem('r16_story_seeded', '1');
    }
  }, storage);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 90000 });
  const cdp = size.phone ? await context.newCDPSession(page) : null;
  if (fresh) await newGame(page);
  if (throttle && size.throttle && cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: size.throttle });
  return { context, page, errors, cdp };
}

async function newGame(page) {
  await page.evaluate(() => window.__game.newGame());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 90000 });
  await wait(600);
  await quiet(page);
}

async function quiet(page, { noon = true } = {}) {
  await page.evaluate((noon) => {
    const g = window.__game;
    try {
      g.story?.skip?.();
    } catch {
      /* no story */
    }
    if (noon) g.clock?.skipTo?.(12);
    const c = g.ui?.coach;
    if (c) {
      c.done = new Proxy({}, { get: () => true });
      c.stop?.();
    }
    g.flags.talkHintShown = true;
    g.flags.finisherWarned = true;
    g.ui?.closeAll?.();
    g.ui?.toasts?.clear?.();
  }, noon);
  await wait(400);
}

const rectOf = (page, sel) =>
  page.evaluate((sel) => {
    for (const e of document.querySelectorAll(sel)) {
      let hidden = false;
      for (let p = e; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none' || getComputedStyle(p).visibility === 'hidden') hidden = true;
      if (hidden) continue;
      const r = e.getBoundingClientRect();
      if (r.width && r.height) return { x: r.left, y: r.top, w: r.width, h: r.height };
    }
    return null;
  }, sel);

async function tapAt(page, size, x, y) {
  if (size.phone) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await wait(size.throttle ? 650 : 300);
}

async function tap(page, size, sel) {
  const r = await rectOf(page, sel);
  if (!r) return false;
  await tapAt(page, size, r.x + r.w / 2, r.y + r.h / 2);
  return true;
}

async function tapText(page, size, sel, re) {
  const r = await page.evaluate(
    ({ sel, src }) => {
      const re = new RegExp(src, 'i');
      for (const b of document.querySelectorAll(sel)) {
        if (!re.test(b.textContent)) continue;
        b.scrollIntoView({ block: 'nearest' });
        const r = b.getBoundingClientRect();
        if (r.width && r.height) return { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      return null;
    },
    { sel, src: re.source },
  );
  if (!r) return false;
  await tapAt(page, size, r.x + r.w / 2, r.y + r.h / 2);
  return true;
}

const shotPath = (size, name) => path.join(OUT, `${size.name}-${name}.png`);
const shot = async (page, size, name) => {
  await page.screenshot({ path: shotPath(size, name) });
  return shotPath(size, name);
};
const overlap = (a, b) => !!a && !!b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function closeTop(page, size) {
  if (!size.phone) await page.keyboard.press('Escape');
  else await tap(page, size, '.layer-modal .panel-close, .modal-layer .panel-close, .panel .panel-close');
  await wait(350);
}

// ------------------------------------------------------------------ own: old saves

function fixture(ver) {
  return JSON.parse(gunzipSync(readFileSync(path.join(HERE, 'tests/fixtures', `save_${ver}.json.gz`))).toString('utf8'));
}

async function continueFromTitle(page, size) {
  const tapped = await tap(page, size, '.title-menu .title-continue');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 90000 }).catch(() => {});
  await wait(1500);
  return tapped;
}

const READ_SAVE = () => {
  const g = window.__game;
  const P = g.player;
  const tx = Math.floor(P.x / 16);
  const ty = Math.floor(P.y / 16);
  const hist = (g.ui?.toasts?.history || []).map((n) => n.text);
  const toasts = [...document.querySelectorAll('.toast')].map((t) => t.textContent.replace(/\s+/g, ' ').trim());
  return {
    state: g.state,
    slot0: g.magic.slots[0]?.shape || null,
    shapes: [...g.magic.unlocked.shapes],
    harvestAnywhere: JSON.stringify(g.magic.serialize()).toLowerCase().includes('harvest') || JSON.stringify(g.villain?.serialize?.() || {}).toLowerCase().includes('harvest'),
    pact: g.villain?.state?.pact || null,
    gifts: [...(g.villain?.state?.gifts || [])],
    unkindle: !!g.unkindle?.learned,
    stagBeaten: !!g.bosses?.isDefeated?.('hollow_stag'),
    wedged: !!g.isBlockedTile?.(tx, ty, P),
    quiet: [...hist, ...toasts].filter((t) => /Harvest is no longer part of the Weave/.test(t)).length,
    hist: hist.length,
    lyraKnowsUnkindling: (g.companion?.mind?.knowledgeStore?.list || []).filter((k) => /unkindl/i.test(`${k.subject} ${k.text}`)).length,
  };
};

async function oldsaveAg(size) {
  const F = fixture('09f75ad');
  const P = await open(size, { fresh: false, storage: { k: SAVE_KEY, v: JSON.stringify(F.save) } });
  const { page, errors, context } = P;
  try {
    const tapped = await continueFromTitle(page, size);
    const a = await page.evaluate(READ_SAVE);
    // The Spellbook (B on the computer; Menu → Spellbook on a phone): no Harvest among the shapes.
    if (size.phone) {
      await tap(page, size, '.hud-menu');
      await tapText(page, size, '.layer-modal button, .modal-layer button, .panel button', /^\s*Spellbook/);
    } else await page.keyboard.press('b');
    await wait(900);
    const book = await page.evaluate(() => ({ open: window.__game.ui.top?.()?.id || null, names: [...document.querySelectorAll('.sb-sec-shapes .sb-tile-name')].map((e) => e.textContent.trim()) }));
    const s1 = await shot(page, size, 'oldsave-ag-book');
    await closeTop(page, size);
    // Saved again in this build, reloaded, continued: the same.
    await page.evaluate(async () => {
      await window.__game.save.save('manual');
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 90000 });
    await wait(500);
    const tapped2 = await continueFromTitle(page, size);
    const b = await page.evaluate(READ_SAVE);
    const s2 = await shot(page, size, 'oldsave-ag-again');
    ownAll('oldsave_ag', size.name, [
      [tapped && a.state === 'playing', 'continues from the title', a.state],
      [a.slot0 === 'bolt' && !a.shapes.includes('harvest') && !a.harvestAnywhere, 'Harvest gone from the Weave and the pact; slot 1 (its only weave) holds Spark', `${a.slot0} ${a.shapes.join(',')}`],
      [a.quiet >= 1, 'one quiet line says so', a.quiet],
      [a.pact === 'before' && JSON.stringify([...a.gifts].sort()) === JSON.stringify([...PACT_GIFTS.before].sort()), "the pact holds with Version 12's gifts", `${a.pact} ${a.gifts}`],
      [a.unkindle, 'the Unkindling stays, the one soul spell'],
      [a.stagBeaten && !a.wedged, 'the stag stays beaten; the stranger is not inside a tree'],
      [a.lyraKnowsUnkindling === 0, 'Lyra knows no Unkindling by name', a.lyraKnowsUnkindling],
      [book.open === 'spellbook' && book.names.length >= 1 && !book.names.some((n) => /harvest/i.test(n)), 'the Spellbook (opened by key / taps) lists no Harvest', book.names.join(',')],
      [tapped2 && b.state === 'playing' && b.pact === a.pact && JSON.stringify(b.gifts) === JSON.stringify(a.gifts) && b.slot0 === 'bolt' && !b.harvestAnywhere && b.stagBeaten, 'saved, reloaded and continued: the same', JSON.stringify({ pact: b.pact, gifts: b.gifts })],
      [b.hist >= a.hist, 'Notices kept across the round trip', `${a.hist}->${b.hist}`],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], [s1, s2]);
  } finally {
    await context.close();
  }
}

async function oldsaveV12(size) {
  const F = fixture('c484794_pact');
  const P = await open(size, { fresh: false, storage: { k: SAVE_KEY, v: JSON.stringify(F.save) } });
  const { page, errors, context } = P;
  try {
    const tapped = await continueFromTitle(page, size);
    const a = await page.evaluate(READ_SAVE);
    const s = await shot(page, size, 'oldsave-v12');
    ownAll('oldsave_v12', size.name, [
      [tapped && a.state === 'playing', 'continues from the title'],
      [a.pact === 'after' && JSON.stringify(a.gifts) === '["unkindle"]' && a.unkindle, 'the pact made after, the Unkindling learned', `${a.pact} ${a.gifts}`],
      [a.slot0 === 'bolt' && !a.harvestAnywhere && a.quiet === 0, 'its slot as it was, no Harvest, no line about it', `${a.slot0} quiet ${a.quiet}`],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], s);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: the warning walk (bosses x screens)

async function warnwalk(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  try {
    const track = ROADS.find((r) => r.id === 'rime_track').points;
    const c = BOSS_SITES.hollow_stag.c;
    await page.evaluate(([x, y]) => {
      const g = window.__game;
      g.player.x = x * 16 + 8;
      g.player.y = y * 16 + 8;
      const L = g.companion;
      if (L) {
        L.x = g.player.x + 20;
        L.y = g.player.y;
      }
      g.camera?.snap?.();
    }, track[0]);
    await wait(1500);
    await page.evaluate(() => window.__game.ui.toasts.clear());
    await wait(400);
    const pts = [...track, [c.x + 9, c.y]];
    let warnSeen = false;
    let markSeen = false;
    let warnGoneEarly = false;
    let warnShot = null;
    for (let k = 0; k < 200; k++) {
      const r = await page.evaluate((pts) => {
        const g = window.__game;
        const P = g.player;
        const i = Math.min(g.__r16wi || 1, pts.length - 1);
        const gx = pts[i][0] * 16 + 8;
        const gy = pts[i][1] * 16 + 8;
        const d = Math.hypot(gx - P.x, gy - P.y);
        if (d < 10) g.__r16wi = i + 1;
        else {
          P.x += ((gx - P.x) / d) * 9;
          P.y += ((gy - P.y) / d) * 9;
        }
        const shown = [...document.querySelectorAll('.toast')].filter((e) => !e.classList.contains('queued') && !e.classList.contains('leaving')).map((e) => e.textContent.trim());
        const a = g.bosses.arenas.hollow_stag;
        return { past: (Math.hypot(P.x - a.x, P.y - a.y) - a.r) / 16, shown, done: (g.__r16wi || 1) >= pts.length };
      }, pts);
      const warn = r.shown.some((s) => /Ahead: The Hollow Stag/.test(s));
      if (warn && !warnSeen) warnSeen = true;
      if (r.shown.some((s) => /Marked on your map/.test(s))) markSeen = true;
      if (warnSeen && !warn && r.past > 2 && !r.shown.length) warnGoneEarly = warnGoneEarly || false;
      if (warnSeen && !warn && r.past > 2 && r.shown.some((s) => /Marked on your map/.test(s))) warnGoneEarly = true;
      if (warn && r.past < 4 && !warnShot) warnShot = await shot(page, size, 'warnwalk-warning');
      if (r.done || r.past < 1.2) break;
      await wait(size.throttle ? 60 : 100);
    }
    if (!warnShot) warnShot = await shot(page, size, 'warnwalk-warning');
    // The bell: Notices with both.
    const bellTapped = await tap(page, size, '.hud-notices');
    await wait(500);
    const rows = await page.evaluate(() => [...document.querySelectorAll('.notices-list .notice-row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
    const nShot = await shot(page, size, 'warnwalk-notices');
    await closeTop(page, size);
    const closed = (await page.evaluate(() => window.__game.ui.top()?.id || null)) !== 'notices';
    // Into the clearing: the fight, its bar, and the corner bell clear of each other.
    await page.evaluate(() => {
      const g = window.__game;
      const a = g.bosses.arenas.hollow_stag;
      g.player.x = a.x + a.r * 0.5;
      g.player.y = a.y;
      g.player.maxHp = g.player.hp = 9999;
    });
    for (let i = 0; i < 30; i++) {
      await wait(400);
      const st = await page.evaluate(() => window.__game.state);
      if (st !== 'playing') {
        if (size.phone) await page.touchscreen.tap(size.w / 2, size.h / 2);
        else await page.mouse.click(size.w / 2, size.h / 2);
      } else if (await page.evaluate(() => window.__game.bosses.status('hollow_stag') === 'fighting' && !!document.querySelector('.boss-bar:not([hidden])'))) break;
    }
    await wait(800);
    const hud = await page.evaluate(() => {
      const box = (sel) => {
        const e = document.querySelector(sel);
        if (!e || e.hidden || getComputedStyle(e).display === 'none') return null;
        const r = e.getBoundingClientRect();
        return r.width && r.height ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
      };
      return { bell: box('.hud-notices'), bar: box('.boss-bar'), menu: box('.hud-menu'), quest: box('.quest-line'), fighting: window.__game.bosses.status('hollow_stag') };
    });
    const fShot = await shot(page, size, 'warnwalk-fight');
    ownAll('warnwalk', size.name, [
      [warnSeen, 'the level warning shows before the clearing'],
      [!warnGoneEarly, 'the map mark never takes it off the screen'],
      [bellTapped && rows.some((t) => /Ahead: The Hollow Stag/.test(t)) && rows.some((t) => /Marked on your map: The Hollow Stag/.test(t)), 'the bell opens Notices with the warning and the mark', rows.slice(0, 4).join(' / ')],
      [closed, 'its close puts it away'],
      [hud.fighting === 'fighting' && !!hud.bar && !!hud.bell, 'stepping in starts the fight; its bar and the bell both show', JSON.stringify(hud)],
      [!overlap(hud.bar, hud.bell) && !overlap(hud.bar, hud.menu), 'the boss bar covers neither the bell nor the Menu', JSON.stringify({ bar: hud.bar, bell: hud.bell })],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], [warnShot, nShot, fShot]);
    void markSeen;
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: H and the call for help (screens x companions)

async function hrescue(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  try {
    const setup = await page.evaluate(() => {
      const g = window.__game;
      const P = g.player;
      const sq = g.locations.get('town_square').center;
      P.x = sq.x;
      P.y = sq.y;
      const L = g.companion;
      if (L) {
        L.x = sq.x + 900;
        L.y = sq.y + 400;
        L.behavior?.setDirective?.({ type: 'stay', x: L.x, y: L.y });
      }
      const bram = g.entities.get('bram');
      bram.opinionOfPlayer = 75;
      bram.x = P.x + 60;
      bram.y = P.y + 10;
      g.party.take(bram, { why: 'invited' });
      g.camera?.snap?.();
      window.__r16calls = 0;
      g.bus.on('fall_call', () => window.__r16calls++);
      return { holder: g.party.holderId };
    });
    await wait(800);
    await page.evaluate(() => {
      const g = window.__game;
      const P = g.player;
      P.invuln = 0;
      P.hp = 1;
      g.combat.damage(null, P, 999, { exact: true, crit: false });
    });
    await wait(1500);
    const down = await page.evaluate(() => ({ fallen: !!window.__game.survival.fallOf(window.__game.player), bell: (() => {
      const b = document.querySelector('.hud-notices');
      return !!b && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0;
    })() }));
    // The call: H on the computer, the Call for help button on a phone.
    if (size.phone) await tap(page, size, '.sv-call');
    else {
      await page.keyboard.press('h');
      await wait(400);
    }
    await wait(600);
    const after = await page.evaluate(() => {
      const g = window.__game;
      const rec = g.survival.fallOf(g.player);
      return { calls: window.__r16calls, notices: g.ui.top()?.id === 'notices' || !!document.querySelector('.panel-notices'), responders: rec ? [...rec.responders].map((r) => r?.id || r) : [], bram: Math.round(Math.hypot(g.entities.get('bram').x - g.player.x, g.entities.get('bram').y - g.player.y)) };
    });
    const s1 = await shot(page, size, 'hrescue-call');
    // He comes.
    let near = after.bram;
    for (let i = 0; i < 16 && near > 24; i++) {
      await wait(500);
      near = await page.evaluate(() => {
        const g = window.__game;
        return Math.round(Math.hypot(g.entities.get('bram').x - g.player.x, g.entities.get('bram').y - g.player.y));
      });
    }
    const s2 = await shot(page, size, 'hrescue-bram');
    ownAll('hrescue', size.name, [
      [setup.holder === 'bram', 'Bram walks with you', setup.holder],
      [down.fallen && !down.bell, 'down: the bell steps aside', JSON.stringify(down)],
      [after.calls >= 1, `${size.phone ? 'the Call for help button' : 'H'} calls for help`, after.calls],
      [!after.notices, 'Notices does not open'],
      [after.responders.includes('bram'), 'Bram answers the call', after.responders.join(',')],
      [near <= 30, 'and comes to you', `${after.bram} px -> ${near} px`],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], [s1, s2]);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: offline (talk x screens)

async function offline(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  try {
    await page.evaluate(() => {
      const g = window.__game;
      const L = g.companion;
      L.x = g.player.x + 18;
      L.y = g.player.y;
      g.ui.toasts.clear();
      window.__r16toasts = [];
      const show0 = g.ui.toasts.show.bind(g.ui.toasts);
      g.ui.toasts.show = (t, k, o) => (window.__r16toasts.push(String(t)), show0(t, k, o));
      window.__r16hist0 = g.ui.toasts.history.length;
    });
    // The chat: T on the computer, the Talk button on a phone.
    if (size.phone) await tap(page, size, '.tbtn-interact');
    else {
      await page.keyboard.press('t');
      await wait(400);
    }
    await page.evaluate(() => {
      const c = window.__game.ui.chat;
      if (!c.isOpen?.()) c.open?.();
      c.selectTarget?.('lyra');
    });
    await wait(400);
    const n0 = await page.evaluate(() => document.querySelectorAll('.chat-log .msg').length);
    await tap(page, size, '.chat-field');
    await page.keyboard.type('How are you today?', { delay: 4 });
    await page.keyboard.press('Enter');
    let rows = [];
    for (let i = 0; i < 40; i++) {
      await wait(300);
      rows = await page.evaluate((n0) => [...document.querySelectorAll('.chat-log .msg')].slice(n0).map((r) => ({ cls: r.className, text: (r.querySelector('.msg-text')?.textContent || r.textContent).trim(), mark: !!r.querySelector('.msg-offline') })), n0);
      if (rows.some((r) => /msg-lyra/.test(r.cls) && !/thinking/.test(r.cls))) break;
    }
    const mark = await page.evaluate(() => {
      const b = document.querySelector('.chat-offline');
      if (!b) return false;
      const r = b.getBoundingClientRect();
      return !b.hidden && r.width > 0;
    });
    const s1 = await shot(page, size, 'offline-chat');
    // The chat's own close (its ✕; Esc on the computer).
    if (size.phone) await tap(page, size, '.chat-close');
    else await page.keyboard.press('Escape');
    await wait(600);
    const chatShut = await page.evaluate(() => !window.__game.ui.chat.isOpen?.());
    const t = await page.evaluate(() => ({ raised: window.__r16toasts, hist: window.__game.ui.toasts.history.slice(window.__r16hist0).map((n) => n.text) }));
    const bell = await tap(page, size, '.hud-notices');
    await wait(400);
    const opened = (await page.evaluate(() => window.__game.ui.top()?.id || null)) === 'notices';
    const s2 = await shot(page, size, 'offline-notices');
    await closeTop(page, size);
    const offWords = /offline|Claude|mind answers|own mind|key/i;
    ownAll('offline', size.name, [
      [rows.some((r) => /msg-lyra/.test(r.cls)), 'Lyra answers', rows.map((r) => r.text).join(' | ')],
      [mark && rows.some((r) => r.mark), 'the offline mark in the header and on her reply'],
      [!t.raised.some((x) => offWords.test(x)) && !t.hist.some((x) => offWords.test(x)), 'no offline notice piles into the toasts or Notices', [...t.raised, ...t.hist].slice(0, 4).join(' / ')],
      [chatShut, "the chat's own close puts it away"],
      [bell && opened, 'the bell opens Notices after the chat closes'],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], [s1, s2]);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: the shop (bosses x shop)

async function shop(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  try {
    await page.evaluate((gear) => {
      const g = window.__game;
      g.player.inventory.add('coin', 300);
      for (const id of gear) g.player.inventory.add(id, 1);
      const m = g.locations.get('town_square').center;
      g.player.x = m.x;
      g.player.y = m.y;
      g.camera?.snap?.();
    }, NEW_GEAR);
    const out = [];
    let sold = null;
    let shotP = null;
    for (const who of ['garrick', 'bram', 'mira', 'elda']) {
      await page.evaluate((who) => {
        const g = window.__game;
        g.ui.closeAll?.();
        const e = g.entities.get(who);
        e.x = g.player.x + 18;
        e.y = g.player.y;
        e.opinionOfPlayer = Math.max(40, e.opinionOfPlayer || 0);
        e.think = () => {};
        g.ui.openDialog(e);
      }, who);
      let opened = false;
      for (let i = 0; i < 30 && !opened; i++) {
        await wait(250);
        opened = await tapText(page, size, '.panel-dialog .dlg-opt', /^\s*(Trade|Food and drink)/);
      }
      await page.waitForSelector('.shop', { timeout: 5000 }).catch(() => {});
      await wait(size.throttle ? 700 : 350);
      const L = await page.evaluate((gear) => {
        const names = [...document.querySelectorAll('.shop .shop-row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim());
        const words = { rimeheart_cloak: 'Rimeheart Cloak', bell_clapper: 'Bell Clapper', shepherds_halberd: "Shepherd's Halberd" };
        const forSale = [...document.querySelectorAll('.shop .shop-pane')].slice(0, 1).flatMap((p) => [...p.querySelectorAll('.shop-row')].map((r) => r.textContent));
        return { rows: names.length, sale: gear.filter((id) => forSale.some((t) => t.includes(words[id] || id))), sellRow: names.find((t) => /Rimeheart Cloak/.test(t)) || null };
      }, NEW_GEAR);
      out.push({ who, opened, ...L });
      if (L.sellRow && !sold) {
        sold = { who, row: L.sellRow };
        shotP = await shot(page, size, `shop-${who}`);
      }
      await closeTop(page, size);
    }
    if (!shotP) shotP = await shot(page, size, 'shop-last');
    const price = sold ? /(\d+)/.exec(sold.row.replace(/Rimeheart Cloak/, ''))?.[1] : null;
    ownAll('shop', size.name, [
      [out.every((o) => o.opened && o.rows > 0), 'every merchant\'s Trade opens', out.map((o) => `${o.who}:${o.rows}`).join(' ')],
      [out.every((o) => !o.sale.length), 'none sells the new bosses\' gear', out.filter((o) => o.sale.length).map((o) => `${o.who}:${o.sale}`).join(' ')],
      [!sold || (Number(price) > 0 && !/NaN|undefined/.test(sold.row)), 'the cloak sells for a real price where it is bought', sold ? `${sold.who}: ${sold.row.slice(0, 80)}` : 'no merchant buys cloaks'],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], shotP);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: forgiveness (#15, #16)

async function forgive(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  try {
    const bram = await page.evaluate(async () => {
      const g = window.__game;
      const P = g.player;
      const a = g.bosses.arenas.varek;
      const L = g.companion;
      L.x = a.x + 2000;
      L.y = a.y + 2000;
      L.behavior?.setDirective?.({ type: 'stay', x: L.x, y: L.y });
      const b = g.entities.get('bram');
      b.opinionOfPlayer = 75;
      P.x = a.x - 20;
      P.y = a.y;
      b.x = P.x + 16;
      b.y = P.y;
      g.party.take(b, { why: 'invited' });
      P.maxHp = P.hp = 9999;
      window.__r16dmg = [];
      g.bus.on('damage', (p) => {
        if (p?.target === b) window.__r16dmg.push(`${Math.round(p.amount)}${p.accident ? 'acc' : ''}${p.source === P ? 'P' : p.source?.id || '?'}`);
      });
      g.bus.on('party_changed', (p) => window.__r16dmg.push(`party:${JSON.stringify(p).slice(0, 60)}`));
      g.bosses.startFight?.('varek') || g.bosses.begin?.('varek');
      return { holder: g.party.holderId, fight: !!g.bosses.active };
    });
    for (let i = 0; i < 20; i++) {
      if ((await page.evaluate(() => window.__game.state)) === 'playing') break;
      if (size.phone) await page.touchscreen.tap(size.w / 2, size.h / 2);
      else await page.mouse.click(size.w / 2, size.h / 2);
      await wait(500);
    }
    const strays = [];
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => {
        const g = window.__game;
        const b = g.entities.get('bram');
        b.hp = b.maxHp;
        b.invuln = 0; // (a bandit's blow just before would leave him a moment no blow lands in)
        b.x = g.player.x + 16;
        b.y = g.player.y;
        g.combat.damage(g.player, b, 3, { exact: true, crit: false, kind: 'melee' });
        (window.__r16t ||= []).push(Math.round((Number(g.time) || 0) * 100) / 100, !!g.bosses.active);
      });
      // He decides in his own time (a 4x-slowed phone steps the world more slowly).
      let h = null;
      for (let k = 0; k < (i < 2 ? 3 : 16); k++) {
        await wait(500);
        h = await page.evaluate(() => window.__game.party.holderId);
        if (h !== 'bram') break;
      }
      strays.push(h);
    }
    const s1 = await shot(page, size, 'forgive-bram');
    // Lyra, at your side in a boss fight, struck on purpose eight times.
    const lyra = await page.evaluate(async () => {
      const g = window.__game;
      const P = g.player;
      const L = g.companion;
      g.bosses.lose?.('test');
      const a = g.bosses.arenas.mother_of_slimes;
      P.x = a.x - 30;
      P.y = a.y;
      L.x = P.x + 16;
      L.y = P.y;
      L.behavior?.setDirective?.(null);
      g.bosses.startFight?.('mother_of_slimes');
      return { fight: !!g.bosses.active };
    });
    for (let i = 0; i < 20; i++) {
      if ((await page.evaluate(() => window.__game.state)) === 'playing') break;
      if (size.phone) await page.touchscreen.tap(size.w / 2, size.h / 2);
      else await page.mouse.click(size.w / 2, size.h / 2);
      await wait(500);
    }
    for (let i = 0; i < 8; i++) {
      await page.evaluate(() => {
        const g = window.__game;
        const L = g.companion;
        L.hp = L.maxHp;
        L.x = g.player.x + 16;
        L.y = g.player.y;
        g.combat.damage(g.player, L, 4, { kind: 'melee' });
      });
      await wait(1300);
    }
    const lr = await page.evaluate(() => {
      const L = window.__game.companion;
      return { stance: L.behavior?.stance || null, fightBack: !!L.behavior?.fightBack, ledger: (L.mind?.autonomy?.ledger || []).map((d) => d.deed || d.kind || d.id).filter((k) => /hit_lyra/.test(String(k))).length, together: L.mind?.companionship };
    });
    const s2 = await shot(page, size, 'forgive-lyra');
    ownAll('forgive', size.name, [
      [bram.holder === 'bram' && bram.fight, 'Bram walks with you into a boss fight', JSON.stringify(bram)],
      [strays[0] === 'bram' && strays[1] === 'bram', 'his first two stray blows are forgiven (#15)', strays.join(',')],
      [strays[2] !== 'bram', 'the third counts: he leaves', `${strays.join(',')} at game time, fight: ${await page.evaluate(() => JSON.stringify(window.__r16t))} damage: ${await page.evaluate(() => JSON.stringify(window.__r16dmg))}`],
      [lyra.fight && (lr.stance === 'self_defense' || lr.fightBack) && lr.ledger >= 1, 'Lyra struck eight times defends herself and judges (#16)', JSON.stringify(lr)],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], [s1, s2]);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: aloud (#29)

async function aloud(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  try {
    const before = await page.evaluate(() => {
      const g = window.__game;
      const sq = g.locations.get('town_square').center;
      g.player.x = sq.x;
      g.player.y = sq.y;
      const v = g.village;
      const you = v.you || (v.you = { names: {}, notes: {}, asked: {}, chats: {}, overheard: {} });
      you.notes.bram = ['Asked me to carry the iron to the forge.', 'Has a daughter he worries for.'];
      for (const id of ['bram', 'elda', 'garrick', 'wys']) {
        const e = g.entities.get(id);
        if (!e) continue;
        e.x = sq.x + 30 + Math.random() * 40;
        e.y = sq.y + 10;
        e.think = () => {};
      }
      return you.notes.bram.slice();
    });
    for (const line of ['Good morning, Hearthvale!', 'The weather is turning.', 'Has anyone seen my boots?', 'I mean to climb the Crown path.']) {
      await page.evaluate((line) => window.__game.ui.chat.sayAloud(line), line);
      await wait(size.throttle ? 2600 : 1600);
    }
    const r = await page.evaluate(() => {
      const v = window.__game.village;
      const you = v.you || {};
      return { notes: (you.notes?.bram || []).map((n) => (typeof n === 'string' ? n : n?.text || n?.note || JSON.stringify(n))), over: (you.overheard?.bram || []).length, overAll: Object.values(you.overheard || {}).map((l) => l.length) };
    });
    const s = await shot(page, size, 'aloud');
    ownAll('aloud', size.name, [
      [before.every((n) => r.notes.includes(n)), "Bram's notes about you survive the crowd", r.notes.join(' | ')],
      [!r.notes.some((n) => /said aloud|everyone nearby/i.test(n) && !/^you said/i.test(n)), "no one else's words among his notes about you (what you said aloud is about you)", r.notes.join(' | ')],
      [r.overAll.every((n) => n <= 4), 'overheard words keep their own list of at most four', JSON.stringify(r.overAll)],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], s);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: the vale and the tracks (#4, #35, #44)

async function vale(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  try {
    const r = await page.evaluate((sites) => {
      const g = window.__game;
      const trees = g.objects.list.filter((o) => o.objType === 'tree' && o.tx >= 0 && o.tx < 160 && o.ty >= 0 && o.ty < 120).length;
      const inVale = (x, y) => x >= 0 && x < 160 && y >= 0 && y < 120;
      const arenas = Object.entries(g.bosses.arenas).filter(([id]) => ['hollow_stag', 'storm_echo', 'iron_shepherd'].includes(id)).map(([id, a]) => ({ id, tx: Math.floor(a.x / 16), ty: Math.floor(a.y / 16), inVale: inVale(Math.floor(a.x / 16), Math.floor(a.y / 16)) }));
      const meadow = g.locations.get('south_meadow');
      const near = meadow ? Object.values(g.bosses.arenas).filter((a) => Math.hypot(a.x - meadow.center.x, a.y - meadow.center.y) < 20 * 16).length : -1;
      void sites;
      return { trees, arenas, near };
    }, BOSS_SITES);
    const s = await shot(page, size, 'vale');
    ownAll('vale', size.name, [
      [r.trees === 686, "the vale's trees are Version 12's 686", r.trees],
      [r.arenas.length === 3 && r.arenas.every((a) => !a.inVale), 'the three new arenas lie out in the wilds', JSON.stringify(r.arenas)],
      [r.near === 0, 'nothing waits at the South Meadow', r.near],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], s);
    // The tracks, walked on the world this page built.
    const t = await page.evaluate((tracks) => {
      const g = window.__game;
      const out = [];
      for (const T of tracks) {
        const post = g.objects.list.find((o) => o.id === `post_${T.place}`);
        const blocked = (x, y) => !!g.isBlockedTile?.(x, y, null);
        let start = null;
        for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]) if (post && !start && !blocked(post.tx + dx, post.ty + dy)) start = [post.tx + dx, post.ty + dy];
        let found = false;
        if (start) {
          const seen = new Set([start.join(',')]);
          const q = [start];
          const goal = `${T.c.x},${T.c.y}`;
          while (q.length && !found) {
            const [cx, cy] = q.shift();
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = cx + dx;
              const ny = cy + dy;
              const k = `${nx},${ny}`;
              if (seen.has(k) || Math.abs(nx - T.c.x) > 90 || Math.abs(ny - T.c.y) > 90 || blocked(nx, ny)) continue;
              seen.add(k);
              if (k === goal) found = true;
              q.push([nx, ny]);
            }
          }
        }
        const wet = T.points.filter(([x, y]) => g.map?.isWater?.(Math.floor(x), Math.floor(y))).length;
        out.push({ id: T.id, post: !!post, found, wet });
      }
      return out;
    }, ['hollow_stag', 'storm_echo', 'iron_shepherd'].map((id) => ({ id, place: BOSS_SITES[id].place, c: BOSS_SITES[id].c, points: ROADS.find((r) => r.id === { hollow_stag: 'rime_track', storm_echo: 'bell_track', iron_shepherd: 'fold_track' }[id]).points })));
    ownAll('track', size.name, [
      [t.every((x) => x.post && x.found), 'each track reaches its clearing on foot from its post', JSON.stringify(t)],
      [t.every((x) => x.wet === 0), 'never through water (the Broken Fold included)', JSON.stringify(t.map((x) => `${x.id}:${x.wet}`))],
    ], s);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: the stag's line (#41)

async function stagline(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  try {
    await page.evaluate(() => {
      const g = window.__game;
      const P = g.player;
      const L = g.companion;
      const a = g.bosses.arenas.hollow_stag;
      P.x = a.x - 20;
      P.y = a.y;
      P.maxHp = P.hp = 9999;
      L.x = a.x - 40;
      L.y = a.y;
      window.__r16said = [];
      const say0 = L.mind.say.bind(L.mind);
      L.mind.say = (t, o) => (window.__r16said.push(t), say0(t, o));
      g.settings.autoScenes = false;
      if (g.story) g.story.autoScenes = false;
      g.player.invuln = 1e9;
      g.camera?.snap?.();
      g.bosses.startFight?.('hollow_stag');
    });
    for (let i = 0; i < 24; i++) {
      if ((await page.evaluate(() => window.__game.state)) === 'playing') break;
      if (size.phone) await page.touchscreen.tap(size.w / 2, size.h / 2);
      else await page.mouse.click(size.w / 2, size.h / 2);
      await wait(500);
    }
    await page.evaluate(() => {
      const g = window.__game;
      const b = g.bosses.get('hollow_stag');
      const L = g.companion;
      L.x = g.player.x - 20;
      L.y = g.player.y;
      b.beginDefeat(g.player);
    });
    let said = [];
    for (let i = 0; i < 20; i++) {
      await wait(500);
      said = await page.evaluate(() => window.__r16said);
      if (said.some((t) => /cold's going out|never the weather/i.test(t))) break;
      if ((await page.evaluate(() => window.__game.state)) !== 'playing') {
        if (size.phone) await page.touchscreen.tap(size.w / 2, size.h / 2);
        else await page.mouse.click(size.w / 2, size.h / 2);
      }
    }
    const s = await shot(page, size, 'stagline');
    const win = said.find((t) => /cold's going out|never the weather/i.test(t)) || '';
    ownAll('stagline', size.name, [
      [!!win, 'Lyra says her line when the stag falls', said.join(' | ')],
      [!/summer|autumn|winter|spring|harvest/i.test(said.join(' ')), 'it names no season', win],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], s);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: How to play (#45)

async function howto(size) {
  const P = await open(size, { fresh: false });
  const { page, errors, context } = P;
  try {
    const tapped = await tapText(page, size, '.title-menu button, .title button', /How to play/);
    await wait(700);
    const text = await page.evaluate(() => document.body.innerText);
    const s = await shot(page, size, 'howto');
    ownAll('howto', size.name, [
      [tapped, 'How to play opens from the title'],
      [/up to two and a half times the mana \(three times with the Charge twist/.test(text), 'the charge costs up to two and a half times the mana (three with Charge)'],
      [!/up to twice the mana/.test(text), 'never "up to twice the mana"'],
      [!/right[- ]click/i.test(text) || /right[- ]click[^.]*(nothing|no longer)/i.test(text), 'no right click that casts'],
      [errors.length === 0, 'no page error', errors.slice(0, 2).join(' | ')],
    ], s);
  } finally {
    await context.close();
  }
}

// ------------------------------------------------------------------ own: play.bat and the server (#20, #36, #37)

async function serverCheck() {
  const bat = readFileSync(path.join(HERE, 'play.bat'), 'utf8');
  const buildLine = /scripts\\build\.mjs/.test(bat) && /errorlevel 1 goto buildfailed/.test(bat);
  const port = new RegExp(`PORT=${GAME_PORT}`).test(bat) && GAME_PORT !== 5173;
  const busy = /servefailed/.test(bat);
  // The server as play.bat starts it, on a free port: answers on this computer only.
  const s = await startServer(0);
  const addr = s.address();
  const base = `http://127.0.0.1:${addr.port}`;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.route(/\/voice\/.+\.mp3$/, (r) => r.abort());
  const http = await import('node:http');
  const status = (p) =>
    new Promise((resolve) => {
      const req = http.get({ host: '127.0.0.1', port: addr.port, path: p }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', (e) => resolve(String(e.message).slice(0, 40)));
    });
  const git = await status('/.git/HEAD');
  const attrs = await status('/.gitattributes');
  const enc = Math.min(await status('/%2e%2e/%2e%2e/etc/hostname'), await status('/%2egit/HEAD'), await status('/..%2f..%2fetc/hostname'));
  const sib = resolveServed ? resolveServed(HERE, `/../${path.basename(HERE)}-x/secret`) : 'n/a';
  await page.goto(`${base}/dist/index.html`, { waitUntil: 'load' });
  const plays = await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 90000 }).then(() => true, () => false);
  const shotP = path.join(OUT, 'desk-server-title.png');
  await page.screenshot({ path: shotP });
  await ctx.close();
  s.close();
  ownAll('server', 'desk', [
    [buildLine, 'play.bat builds first and stops on a failed build'],
    [port && busy, `play.bat serves on the game's own port ${GAME_PORT} and explains a busy one`],
    [addr.address === '127.0.0.1', 'serve.mjs listens on this computer only', addr.address],
    [git === 403 && attrs === 403 && enc >= 400, 'hidden paths refused', `/.git ${git}, /.gitattributes ${attrs}, %2e%2e ${enc}`],
    [!sib, 'a sibling folder with the same prefix is not served', String(sib)],
    [plays, 'the game plays from it (title screen)'],
  ], shotP);
}

// ------------------------------------------------------------------ own: the docs (#21)

function docsCheck() {
  const d = readFileSync(path.join(HERE, 'DESIGN.md'), 'utf8');
  const heads = d.split('\n').filter((l) => /^#{2,4} /.test(l));
  const s40 = heads.filter((l) => /^#{2,4} 40\.\d+/.test(l)).map((l) => /40\.(\d+[a-z]?)\b/.exec(l)[1]);
  const dup = s40.filter((n, i) => s40.indexOf(n) !== i);
  const sec = (n) => {
    const i = d.search(new RegExp(`^#{2,4} 41\\.${n}\\b`, 'm'));
    if (i < 0) return '';
    const rest = d.slice(i + 6);
    const j = rest.search(/^#{2,4} 4[12]\.\d/m);
    return j < 0 ? rest : rest.slice(0, j);
  };
  const filled = [0, 1, 2, 3, 4].map((n) => ({ n, len: sec(n).length, todo: /^\s*(\(?TODO|\(?to be written|\(empty|\(the .* (fills|writes))/i.test(sec(n).replace(/^[^\n]*\n/, '')) }));
  const impact = readFileSync(path.join(HERE, 'docs/IMPACT.md'), 'utf8');
  ownAll('docs', 'desk', [
    [s40.length >= 10 && !dup.length, '§40 has one numbering', `${s40.join(',')}${dup.length ? ` dup ${dup}` : ''}`],
    [filled.every((f) => f.len > 400 && !f.todo), '§41.0-41.4 are written', JSON.stringify(filled)],
    [/Notices/.test(impact) && /A boss's place/.test(impact), 'IMPACT carries round 16 rows'],
  ]);
}

// ------------------------------------------------------------------ tests

async function runTests() {
  const files = ['tests/r16_merge.test.mjs', 'tests/r16_talk.test.mjs', 'tests/r16_base.test.mjs', 'tests/r16_bosses.test.mjs', 'tests/r16_screens.test.mjs', 'tests/brain.test.mjs'];
  const log = path.join(OUT, 'tests.log');
  await new Promise((resolve) => {
    const out = createWriteStream(log);
    const p = spawn(process.execPath, ['--test', '--test-reporter=tap', ...files], { cwd: HERE });
    p.stdout.pipe(out);
    p.stderr.pipe(out);
    p.on('exit', resolve);
  });
  for (const l of (await readFile(log, 'utf8')).split('\n')) {
    const m = /^\s*(ok|not ok) \d+ - (.*)$/.exec(l);
    if (m && !/^tests\//.test(m[2])) tests[m[2].replace(/\\#/g, '#').trim()] = m[1] === 'ok';
  }
  // The two restored magic files on their own: every pair runs, none skipped (#38).
  for (const f of ['tests/magic_fx.test.mjs', 'tests/magic_combos.test.mjs']) {
    const out = await new Promise((resolve) => {
      let txt = '';
      const p = spawn(process.execPath, ['--test', '--test-reporter=tap', f], { cwd: HERE });
      p.stdout.on('data', (d) => (txt += d));
      p.on('exit', (code) => resolve({ code, txt }));
    });
    const skipped = Number(/# skipped (\d+)/.exec(out.txt)?.[1] || 0);
    tests[`file: ${f}`] = out.code === 0 && skipped === 0;
  }
  const n = Object.keys(tests).length;
  console.log(`== tests: ${Object.values(tests).filter(Boolean).length}/${n} (log ${log})`);
}

// ------------------------------------------------------------------ the items

const C = (s, sec, only) => () => childEvidence(s, sec, only);
const O = (k) => () => ownEvidence(k);
const T = (re) => () => testEvidence(re);
const B = (names) => () => batchEvidence(names);

const ROWS = [
  ['D1', 'All 45, on a phone upright, sideways and the computer', null],
  ['D2', 'Harvest removed; saves that mention it load', [C('r16_base_check', 'book'), C('r16_base_check', 'save'), O('oldsave_ag'), O('oldsave_v12')]],
  ['D3', 'Notices: the corner bell with its word, out of the Menu; H calls for help while down', [C('r16_screens_check', 'hud'), C('r16_screens_check', 'menu'), C('r16_screens_check', 'down'), O('hrescue')]],
  ['D4', 'Publish when all checks pass', 'orchestrator'],
  [1, 'H while down opens Notices', [C('r16_screens_check', 'down'), O('hrescue')]],
  [2, 'Leech and Harvest stun-lock bosses', [C('r16_base_check', 'leech'), C('r16_base_check', 'book')]],
  [3, 'Practice Harvest takes villagers\' souls', [C('r16_base_check', 'book'), C('r16_base_check', 'practice'), O('oldsave_ag')]],
  [4, 'Hollow Stag on the meadow path', [C('r16_bosses_check', 'meadow'), O('vale'), O('warnwalk')]],
  [5, 'Lyra knows the Unkindling; lore breaks canon', [C('r16_base_check', 'lyra'), T(/nobody knows the Unkindling by name|was told "The Unkindling"|#5/)]],
  [6, 'API key refused for saved Version 12 settings', [C('r16_talk_check', 'key'), T(/^#6|request every current model/i)]],
  [7, 'No sign when the offline mind answers', [C('r16_talk_check', 'offline'), C('r16_talk_check', 'nosample', ['desk', 'land']), O('offline')]],
  [8, '"Nobody answers", then Lyra answers', [C('r16_talk_check', 'offline'), T(/^#8/)]],
  [9, 'Tempter ignores plain consent', [C('r16_talk_check', 'tempter'), T(/plain consent and his chip/)]],
  [10, 'Body found mid-carry returns to its old spot', [C('r16_screens_check', 'carry')]],
  [11, "Lake's Hum price shard in water", [C('r16_bosses_check', 'lake')]],
  [12, 'Mother of Slimes cannot hop water', [C('r16_bosses_check', 'mother')]],
  [13, 'Lyra remembers fights she was not in', [C('r16_bosses_check', 'lyra'), T(/^merge: (Lyra joins|a stray hit|down in a boss|Bram walks|the Last Stand)/)]],
  [14, 'Right-click icon and texts', [C('r16_screens_check', 'rmb', ['desk'])]],
  [15, 'Villager companion leaves on a stray hit', [O('forgive'), T(/^#15/)]],
  [16, 'Lyra forgives every sword blow in a boss fight', [O('forgive'), T(/^#16/)]],
  [17, 'Harvest accepts Poison and Raw', [C('r16_base_check', 'book'), T(/every shape takes every essence/i)]],
  [18, 'New bosses half built', [C('r16_bosses_check', 'warn'), C('r16_bosses_check', 'great'), O('warnwalk')]],
  [19, 'Notices in menu and HUD; cut labels', [C('r16_screens_check', 'menu')]],
  [20, 'play.bat never builds', [O('server'), T(/^#20/)]],
  [21, 'Docs lost and stale', [O('docs')]],
  [22, 'Notices times and history', [C('r16_screens_check', 'notices'), C('r16_screens_check', 'save'), O('oldsave_ag')]],
  [23, 'Notices queue on phones', [C('r16_screens_check', 'burst', ['land', 'port'])]],
  [24, '"spare you" read as threat', [C('r16_talk_check', 'offline'), T(/^#24/)]],
  [25, 'Offline villagers miss plain questions', [C('r16_talk_check', 'offline')]],
  [26, 'Offline Lyra and threats', [C('r16_talk_check', 'offline')]],
  [27, 'Lyra waits minutes on a stalled call', [C('r16_talk_check', 'hang', ['desk'])]],
  [28, '403 blocks the key after a model fix', [T(/^#28/)]],
  [29, 'Aloud floods notes', [O('aloud'), T(/^#29/)]],
  [30, 'Give back only from the Journal', [C('r16_screens_check', 'board')]],
  [31, 'Practice Harvest on a dummy scares onlookers', [C('r16_base_check', 'practice')]],
  [32, 'Harvest on pets, hens, undead', [C('r16_base_check', 'book'), O('oldsave_ag')]],
  [33, 'Version 12 pact save never gets Harvest', [O('oldsave_v12'), C('r16_base_check', 'save')]],
  [34, 'New boss rewards repeat mission rewards', [C('r16_bosses_check', 'great'), O('shop'), T(/^merge: the new bosses' rewards/)]],
  [35, 'Vale re-carved without IMPACT', [O('vale'), C('r16_bosses_check', 'save')]],
  [36, 'Dev server open to the LAN', [O('server'), T(/^#36/)]],
  [37, 'Key readable on localhost:5173', [O('server'), C('r16_talk_check', 'offline')]],
  [38, 'Tests loosened', [T(/request every current model|every shape takes every essence/i), T(/^file: tests\/magic_(fx|combos)\.test\.mjs$/)]],
  [39, 'Stale check scripts', [B(['controls_check', 'verify_a', 'hands_check', 'party_check', 'r14b_story', 'verify_b', 'soul_check'])]],
  [40, '"that the air"', [C('r16_base_check', 'save'), T(/dark_suspicion speaks the canon|what they saw is named properly|an Antigravity-build save that wrote/)]],
  [41, 'Stag "summer" line', [O('stagline')]],
  [42, 'Notices icon', [C('r16_screens_check', 'hud')]],
  [43, 'Lock bracket in the killing scene', [C('r16_screens_check', 'lock')]],
  [44, 'Shepherd path into the stream', [O('track')]],
  [45, 'Charge cost text', [O('howto')]],
  ['S1', 'Seam: Lyra\'s boss memory (bosses) x the forgiveness rule (talk)', [T(/^merge: (Lyra joins|a stray hit)/), O('forgive')]],
  ['S2', 'Seam: Harvest gone (base) x consent and chips (talk) x saves', [T(/^merge: (Harvest is gone|a real save|a Version 12 pact)/), O('oldsave_ag'), O('oldsave_v12'), C('r16_talk_check', 'tempter')]],
  ['S3', 'Seam: arenas, trails, marks (bosses) x the bell, the HUD corner, errands', [O('warnwalk'), T(/^merge: (walking up|a boss already)|^#4 a mission never spawns/)]],
  ['S4', 'Seam: Lyra\'s memory and lyraSay x the Last Stand, being down, any companion', [T(/^merge: (down in a boss|Bram walks|the Last Stand)/), O('forgive')]],
  ['S5', 'Seam: the offline mark (talk) x the toast queue and Notices history (screens)', [O('offline')]],
  ['S6', 'Seam: H and the death view (screens) x the companion rescue and call for help', [O('hrescue'), T(/^#1:|^merge: down in a boss|^merge: Bram walks/)]],
  ['S7', 'Seam: the new rewards x missions, BOSS_REWARDS and the shop', [O('shop'), T(/^merge: (the new bosses' rewards|a boss beaten before)|^#34/)]],
];

// ------------------------------------------------------------------ run

const OWN = {
  oldsave_ag: oldsaveAg,
  oldsave_v12: oldsaveV12,
  warnwalk,
  hrescue,
  offline,
  shop,
  forgive,
  aloud,
  vale,
  stagline,
  howto,
};

if (PARTS.includes('children')) {
  for (const s of ['r16_base_check', 'r16_bosses_check', 'r16_talk_check', 'r16_screens_check']) await runChild(s);
} else {
  // Earlier logs, if there are any.
  for (const s of ['r16_base_check', 'r16_bosses_check', 'r16_talk_check', 'r16_screens_check']) {
    if (existsSync(path.join(OUT, 'children', `${s}.log`))) {
      const keep = SKIP_CHILDREN;
      if (keep) await runChild(s);
    }
  }
}

if (PARTS.includes('own')) {
  server = await startServer(0);
  url = `http://localhost:${server.address().port}/dist/index.html`;
  browser = await chromium.launch();
  try {
    for (const [key, fn] of Object.entries(OWN)) {
      if (OWN_ONLY && !OWN_ONLY.includes(key)) continue;
      for (const size of SIZES) {
        try {
          await fn(size);
        } catch (err) {
          ownCheck(key, size.name, false, `threw: ${err.message}`);
        }
      }
    }
    if (!OWN_ONLY || OWN_ONLY.includes('server')) await serverCheck().catch((err) => ownCheck('server', 'desk', false, `threw: ${err.message}`));
    if (!OWN_ONLY || OWN_ONLY.includes('docs')) docsCheck();
  } finally {
    await browser.close();
    server.close();
  }
}

if (!PARTS.includes('own') && argv.includes('--reuse-own') && existsSync(path.join(OUT, 'own.json'))) Object.assign(own, JSON.parse(await readFile(path.join(OUT, 'own.json'), 'utf8')));
if (PARTS.includes('tests')) await runTests();

// ------------------------------------------------------------------ the table

const table = [];
let fails = 0;
for (const [id, what, src] of ROWS) {
  if (id === 'D1') continue;
  if (src === 'orchestrator') {
    table.push({ id, what, ok: null, ev: 'the orchestrator publishes when every check passes; no agent touches main, integration or the artifact' });
    continue;
  }
  const ev = src.map((f) => f());
  const ok = ev.every((e) => e.ok);
  if (!ok) fails++;
  table.push({ id, what, ok, ev: ev.map((e) => `${e.ok ? '' : '✗ '}${e.text}`).join(' || ') });
}
const items45 = table.filter((r) => typeof r.id === 'number');
const all45 = items45.length === 45 && items45.every((r) => r.ok);
table.unshift({ id: 'D1', what: ROWS[0][1], ok: all45, ev: `${items45.filter((r) => r.ok).length}/45 items pass on ${SIZES.map((s) => s.name).join(', ')}` });
if (!all45) fails++;

const lines = ['| item | what | result | evidence |', '|---|---|---|---|'];
for (const r of table) lines.push(`| ${r.id} | ${r.what} | ${r.ok === null ? 'n/a (not the merger\'s)' : r.ok ? 'pass' : 'FAIL'} | ${r.ev.replace(/\|/g, '/')} |`);
const md = lines.join('\n');
console.log(`\n${md}\n`);
await writeFile(path.join(OUT, 'table.md'), `${md}\n`);
await writeFile(path.join(OUT, 'own.json'), JSON.stringify(own, null, 1));
console.log(`${table.filter((r) => r.ok).length}/${table.filter((r) => r.ok !== null).length} rows pass (${fails} fail). Table: ${path.join(OUT, 'table.md')}`);
process.exit(fails ? 1 : 0);
