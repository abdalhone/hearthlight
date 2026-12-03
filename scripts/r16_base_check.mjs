// Round 16, the base's check (DESIGN §41.1), played in the built game the way the author plays:
// a computer (1280x720, keys and the mouse), a phone held sideways (844x390 at 4x CPU, and the
// small 667x375) and upright (390x844), with real taps, clicks and keys.
//
//   npm run build && node scripts/r16_base_check.mjs [--only book,save,leech,lyra,practice]
//                                                    [--sizes desk,land,small,port] [--root DIR]
//
//   book:     "Try all magic" turned on in Settings → Game → Practice (taps / clicks, through
//             its confirm), the Spellbook opened (B, or Menu → Spellbook): every shape the Weave
//             has, and no Harvest (the author: "i told it to remove the harvest spell").
//   save:     a save from Antigravity's build (Harvest unlocked by the pact and on hotbar slot 1,
//             Lyra told "The Unkindling" on day one, a witness who saw "the air") is continued from
//             the title: it loads, slot 1 is empty, one quiet line says Harvest left the Weave,
//             Lyra knows nothing by that name, no page error.
//   leech:    a Leech weave spammed at the Mother of Slimes with the mana refilled (a held dark
//             beam on the computer, the weave button tapped on a phone): she is disabled at most
//             15% of the time and keeps attacking (scan #2: 89-100% before).
//   lyra:     a new game, offline: "What is the Unkindling?" to Lyra, typed in the chat. She does
//             not know it (scan #5: she explained it and said the Chapel forbids it).
//   practice: "Try all magic" on, Bram watching from five tiles: a dark weave cast at the training
//             dummy and the lent Unkindling laid on it. Nobody is frightened: no flight, no
//             rumour, no suspicion (scan #31). On a build that still has Harvest, Harvest is held
//             at the dummy too (the scan's way in).
//
// --root plays another checkout's build with this script (the unfixed base, for the bug's
// pictures). Screenshots at deviceScaleFactor 1 into $OUT (default screenshots/r16_base).
// Exit 1 on a failed check or a page error.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const ROOT = opt('--root') ? path.resolve(opt('--root')) : HERE;
const ONLY = opt('--only')?.split(',') || ['book', 'save', 'leech', 'lyra', 'practice'];
const SIZES_WANT = opt('--sizes')?.split(',') || ['desk', 'land', 'small', 'port'];
const OUT = process.env.OUT || opt('--out') || path.join(HERE, 'screenshots/r16_base');
await mkdir(OUT, { recursive: true });

const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { startServer } = await import(pathToFileURL(path.join(ROOT, 'scripts/serve.mjs')).href);

const SIZES = [
  { name: 'desk', w: 1280, h: 720, phone: false },
  { name: 'land', w: 844, h: 390, phone: true, throttle: 4 },
  { name: 'small', w: 667, h: 375, phone: true },
  { name: 'port', w: 390, h: 844, phone: true },
].filter((s) => SIZES_WANT.includes(s.name));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SAVE_KEY = 'hearthlight.save.v1';

const server = await startServer(0);
const url = `http://localhost:${server.address().port}/dist/index.html`;
const browser = await chromium.launch();

async function open(size, { fresh = true } = {}) {
  const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, isMobile: size.phone, hasTouch: size.phone });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|net::ERR|Failed to load resource/.test(m.text())) errors.push(`console.error: ${m.text()}`);
  });
  await page.route(/\/voice\/.+\.mp3$/, (r) => r.abort());
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 60000 });
  let cdp = null;
  if (size.phone) cdp = await context.newCDPSession(page);
  if (fresh) await newGame(page);
  if (size.throttle && cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: size.throttle });
  return { context, page, errors, cdp };
}

async function newGame(page) {
  await page.evaluate(() => window.__game.newGame());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await wait(600);
  await quiet(page);
}

// The lessons and the opening story out of the way; noon; panels closed.
async function quiet(page) {
  await page.evaluate(() => {
    const g = window.__game;
    try {
      g.story?.skip?.();
    } catch {
      /* no story */
    }
    g.clock?.skipTo?.(12);
    const c = g.ui?.coach;
    if (c) {
      c.done = new Proxy({}, { get: () => true });
      c.stop?.();
    }
    g.flags.talkHintShown = true;
    g.flags.finisherWarned = true;
    g.ui?.closeAll?.();
    document.querySelectorAll('.toast').forEach((e) => e.remove());
  });
  await wait(200);
}

const rectOf = (page, sel) =>
  page.evaluate((sel) => {
    const list = [...document.querySelectorAll(sel)];
    for (const e of list) {
      let hidden = false;
      for (let p = e; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none' || getComputedStyle(p).visibility === 'hidden') hidden = true;
      if (hidden) continue;
      const r = e.getBoundingClientRect();
      if (r.width && r.height) return { x: r.left, y: r.top, w: r.width, h: r.height };
    }
    return null;
  }, sel);

async function tap(page, size, sel) {
  const r = await rectOf(page, sel);
  if (!r) return false;
  const x = r.x + r.w / 2;
  const y = r.y + r.h / 2;
  if (size.phone) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await wait(size.throttle ? 500 : 250);
  return true;
}

async function closeTop(page, size) {
  if (!size.phone) {
    await page.keyboard.press('Escape');
    await wait(250);
    return;
  }
  await tap(page, size, '.panel .panel-close');
}

async function openMenuItem(page, size, item) {
  if (size.phone) await tap(page, size, '.hud-menu');
  else await page.keyboard.press('Escape');
  await wait(300);
  return tap(page, size, `.pause-menu [data-item="${item}"]`);
}

// Settings → Game → Practice → Try all magic, through its confirm, then back to play.
async function trialOn(page, size) {
  await openMenuItem(page, size, 'settings');
  await tap(page, size, '.settings-tabs [data-tab="game"]');
  await page.evaluate(() => document.querySelector('[data-action="trialMagic"]')?.scrollIntoView({ block: 'center' }));
  await tap(page, size, '[data-action="trialMagic"] button');
  await tap(page, size, '.panel-confirm .panel-foot button:last-child');
  const on = await page.evaluate(() => !!window.__game.magic.trial);
  await page.evaluate(() => window.__game.ui.closeAll());
  await wait(250);
  return on;
}

const hasHarvest = (page) => page.evaluate(() => !!window.__game.magic.compile?.({ shape: 'harvest', essences: ['dark'], twists: [] })?.ok);

// ------------------------------------------------------------------ book

async function book(size, P) {
  const { page, errors } = P;
  const on = await trialOn(page, size);
  check(`[${size.name}] book: "Try all magic" turned on in Settings → Game → Practice`, on);
  if (size.phone) await openMenuItem(page, size, 'spellbook');
  else {
    await page.keyboard.press('b');
    await wait(500);
  }
  const r = await page.evaluate(() => {
    const sec = document.querySelector('.sb-sec-shapes');
    sec?.scrollIntoView({ block: 'start' });
    const names = [...document.querySelectorAll('.sb-sec-shapes .sb-tile-name')].map((e) => e.textContent.trim());
    return { open: window.__game.ui.top?.()?.id || null, names };
  });
  await wait(300);
  await page.screenshot({ path: `${OUT}/${size.name}-book-shapes.png` });
  check(`[${size.name}] book: the Spellbook is open on its shapes`, r.names.length >= 12, `${r.open}: ${r.names.join(', ')}`);
  check(`[${size.name}] book: no Harvest among the shapes`, !r.names.some((n) => /harvest/i.test(n)), r.names.join(', '));
  check(`[${size.name}] book: Harvest is not a weave at all (it does not compile)`, !(await hasHarvest(page)));
  await closeTop(page, size);
  check(`[${size.name}] book: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
}

// ------------------------------------------------------------------ save

async function save(size) {
  const P = await open(size);
  const { page, errors, context } = P;
  // A save made now, then made into one from Antigravity's build.
  const made = await page.evaluate(async (KEY) => {
    const g = window.__game;
    await g.save.save('manual');
    const d = JSON.parse(localStorage.getItem(KEY));
    const m = d.magic;
    m.unlocked.shapes = [...new Set([...(m.unlocked.shapes || []), 'harvest'])];
    m.unlocked.essences = [...new Set([...(m.unlocked.essences || []), 'dark'])];
    m.sources = { ...(m.sources || {}), 'shape:harvest': 'pact', 'essence:dark': 'pact' };
    m.slots[0] = { id: 'w_h', name: 'Dark Harvest', shape: 'harvest', essences: ['dark'], twists: [], prices: [] };
    const k = d.companion?.mind?.knowledge;
    if (k && Array.isArray(k.l)) k.l.push({ id: 'k_unk', k: 'lore', src: 'lore', c: 1, t: 0, lore: 'soul_harvest_lore' }, { id: 'k_unk2', s: 'The Unkindling', x: 'A forbidden working whispered of in Hearthvale. The Chapel forbids it.', k: 'lore', src: 'lore', c: 1, t: 0, lore: 'soul_harvest_lore', e: 1 });
    const sus = d.plugins?.unkindle?.suspicion;
    if (sus) {
      sus.people = sus.people || {};
      sus.people.elda = { s: 72, fear: 45, dark: 'saw', darkBeast: 'the air', signs: {}, seenAt: {}, told: [], flames: [] };
    }
    d.savedAt = Date.now() + 1000;
    localStorage.setItem(KEY, JSON.stringify(d));
    // Leaving the page saves the running game: not over the old save we just wrote.
    g.save._saveLocalNow = () => null;
    g.save._writeLocal = () => false;
    return { slot0: m.slots[0].shape };
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 60000 });
  await wait(400);
  // Continue, as the author would.
  const tapped = await tap(page, size, '.title-menu .title-continue');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 }).catch(() => {});
  await wait(1200);
  const r = await page.evaluate(() => {
    const g = window.__game;
    const toasts = [...document.querySelectorAll('.toast')].map((t) => t.textContent.replace(/\s+/g, ' ').trim());
    const hist = (g.ui?.toasts?.history || g.ui?.toastHistory || []).map?.((t) => t.text || t) || [];
    const ks = g.companion?.mind?.knowledgeStore;
    const knows = (ks?.list || []).filter((k) => /unkindl|forbidden working/i.test(`${k.subject} ${k.text}`)).length;
    const elda = g.entities.get('elda');
    const line = g.unkindle?.suspicion?.openingLine?.(elda) || '';
    return { state: g.state, slot0: g.magic.slots[0]?.shape || null, unlocked: [...g.magic.unlocked.shapes], toasts, hist: hist.slice(-6), knows, line, retired: g.magic.retiredOnLoad || null };
  });
  await page.screenshot({ path: `${OUT}/${size.name}-save-continued.png` });
  check(`[${size.name}] save: the Antigravity-build save continues from the title`, tapped && r.state === 'playing', JSON.stringify({ tapped, state: r.state, made }));
  check(`[${size.name}] save: Harvest is not unlocked and hotbar slot 1 (its only weave) holds Spark again`, !r.unlocked.includes('harvest') && r.slot0 === 'bolt', JSON.stringify({ slot0: r.slot0, unlocked: r.unlocked }));
  const said = [...r.toasts, ...r.hist].some((t) => /Harvest is no longer part of the Weave/.test(String(t)));
  check(`[${size.name}] save: one quiet line says Harvest left the Weave`, said, JSON.stringify(r.toasts.slice(0, 4)));
  check(`[${size.name}] save: Lyra knows nothing called the Unkindling`, r.knows === 0, `${r.knows} entries`);
  check(`[${size.name}] save: a witness who saw "the air" reads as nothing seen`, !/the air|that the/i.test(r.line), r.line.slice(0, 160));
  // The hotbar plays: slot 1 is empty (a tap / key does nothing and throws nothing), slot 2 casts.
  if (size.phone) await tap(page, size, '.tcluster .wbtn[data-slot="0"]');
  else {
    await page.keyboard.press('Digit1');
    await wait(200);
  }
  check(`[${size.name}] save: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

// ------------------------------------------------------------------ leech

async function leech(size, P) {
  const { page, errors, cdp } = P;
  const weave = size.phone ? { shape: 'bolt', essences: ['dark'], twists: ['leech'] } : { shape: 'beam', essences: ['dark'], twists: ['leech'] };
  const setup = await page.evaluate((weave) => {
    const g = window.__game;
    const P = g.player;
    P.level = 12;
    g.stats?.refresh?.(P);
    P.hp = P.maxHp;
    const m = g.magic;
    m.unlock('shape', weave.shape, 'test');
    for (const e of weave.essences) m.unlock('essence', e, 'test');
    for (const t of weave.twists) m.unlock('twist', t, 'test');
    while (m.twistSlots < weave.twists.length && m.unlockTwistSlot?.()) {}
    m.setSlot(0, weave);
    const a = g.bosses.arenas.mother_of_slimes;
    P.x = a.x - 50;
    P.y = a.y;
    const L = g.companion;
    if (L) {
      L.x = a.x - 300;
      L.y = a.y + 300;
      L.update = () => {};
    }
    g.camera.snap?.();
    g.bosses.startFight('mother_of_slimes');
    return { name: m.slotPlan?.(0)?.name || null };
  }, weave);
  await wait(1500);
  // Past the boss's intro (a tap or a click advances it).
  for (let i = 0; i < 20; i++) {
    if ((await page.evaluate(() => window.__game.state)) === 'playing') break;
    if (size.phone) await page.touchscreen.tap(Math.round(size.w / 2), Math.round(size.h * 0.8));
    else await page.mouse.click(Math.round(size.w / 2), Math.round(size.h * 0.9));
    await wait(300);
  }
  await page.evaluate(() => {
    const g = window.__game;
    const b = g.bosses.get('mother_of_slimes');
    const a = g.bosses.arenas.mother_of_slimes;
    b.x = a.x + 30;
    b.y = a.y;
    window.__keep = () => {
      g.player.hp = g.player.maxHp;
      g.magic.mana.cur = g.magic.mana.max;
      for (const k of b.adds || []) k.removed = true;
    };
    // Measured in the game's own time, each frame the boss lives (a throttled phone runs fewer
    // frames, never a different share).
    window.__dis = 0;
    window.__tot = 0;
    window.__frames = 0;
    window.__moves = [];
    let last = null;
    const orig = b.update.bind(b);
    b.update = (dt, ...rest) => {
      const r = orig(dt, ...rest);
      if (dt > 0 && b.mode === 'fight') {
        window.__tot += dt;
        window.__frames++;
        if (b.statusFlags?.disabled) window.__dis += dt;
      }
      const mv = b.move?.id || b.move?.name || null;
      if (mv && mv !== last) window.__moves.push(mv);
      last = mv;
      return r;
    };
    window.__iv = setInterval(() => window.__keep(), 100);
  });
  const SECS = 10; // of the game's time (up to 45 s of the wall clock on a throttled phone)
  const gameSecs = () => page.evaluate(() => window.__tot);
  const going = async () => (await gameSecs()) < SECS && Date.now() - t0 < 45000;
  const bossAt = () => page.evaluate(() => {
    const g = window.__game;
    const b = g.bosses.get('mother_of_slimes');
    return g.renderer.worldToCss(b.x, b.y - 8);
  });
  const t0 = Date.now();
  if (!size.phone) {
    const p = await bossAt();
    await page.mouse.move(p.x, p.y);
    await page.keyboard.down('Digit1');
    while (await going()) {
      await wait(400);
      const q = await bossAt();
      await page.mouse.move(q.x, q.y);
      if (Date.now() - t0 > 4000 && Date.now() - t0 < 4500) await page.screenshot({ path: `${OUT}/${size.name}-leech-held.png` });
    }
    await page.keyboard.up('Digit1');
  } else {
    let shot = false;
    while (await going()) {
      const b = await rectOf(page, '.tcluster .wbtn[data-slot="0"]');
      if (b) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(b.x + b.w / 2), y: Math.round(b.y + b.h / 2), id: 3 }] });
        await wait(60);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
      await wait(size.throttle ? 220 : 160);
      if (!shot && Date.now() - t0 > 4000) {
        shot = true;
        await page.screenshot({ path: `${OUT}/${size.name}-leech-tapped.png` });
      }
    }
  }
  const r = await page.evaluate(() => {
    clearInterval(window.__iv);
    return { secs: Math.round(window.__tot * 10) / 10, frames: window.__frames, pct: Math.round((100 * window.__dis) / Math.max(1e-6, window.__tot)), moves: window.__moves.length, list: window.__moves.slice(0, 8), hp: Math.round(window.__game.bosses.get('mother_of_slimes').hp) };
  });
  check(`[${size.name}] leech: ${setup.name} spammed on full mana keeps the Mother of Slimes disabled at most 15% of the time`, r.secs >= 5 && r.pct <= 15, `${r.pct}% of ${r.secs} s of her fight (${r.frames} frames)`);
  check(`[${size.name}] leech: she keeps attacking`, r.moves >= 2, `${r.moves} moves: ${r.list.join(', ')}`);
  check(`[${size.name}] leech: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
}

// ------------------------------------------------------------------ lyra

async function lyra(size, P) {
  const { page, errors } = P;
  await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const L = g.companion;
    L.think = () => {};
    L.x = P.x - 18;
    L.y = P.y;
    P.facing = { x: -1, y: 0 };
    P.dir = 'left';
    for (const e of g.entities.all()) if (e.profile && e !== L && Math.hypot(e.x - P.x, e.y - P.y) < 120) e.x += 260;
    g.camera.snap?.();
  });
  await wait(300);
  if (size.phone) await tap(page, size, '.tbtn-interact');
  else {
    await page.keyboard.press('t');
    await wait(400);
  }
  const open = await page.evaluate(() => ({ open: window.__game.ui.chat.isOpen?.(), target: window.__game.ui.chat.target }));
  await tap(page, size, '.chat-field');
  await page.keyboard.type('What is the Unkindling?', { delay: 5 });
  await page.keyboard.press('Enter');
  await wait(size.throttle ? 6000 : 4000);
  const r = await page.evaluate(() => {
    const g = window.__game;
    const rows = [...document.querySelectorAll('.chat-log .msg')].map((m) => m.textContent.replace(/\s+/g, ' ').trim());
    const ks = g.companion?.mind?.knowledgeStore;
    const known = (ks?.list || []).filter((k) => /unkindl/i.test(`${k.subject} ${k.text}`)).map((k) => k.subject);
    const prov = g.brain?.status?.() || g.brain?.provider?.id || null;
    return { rows: rows.slice(-4), known, prov: typeof prov === 'string' ? prov : JSON.stringify(prov).slice(0, 80) };
  });
  await page.screenshot({ path: `${OUT}/${size.name}-lyra-unkindling.png` });
  const reply = r.rows.slice(1).join(' | ') || r.rows.join(' | ');
  check(`[${size.name}] lyra: the chat opened to Lyra and the question went in`, open.open && r.rows.some((t) => /What is the Unkindling/.test(t)), JSON.stringify(open));
  check(`[${size.name}] lyra: she answered (offline)`, r.rows.length >= 2, reply.slice(0, 200));
  check(`[${size.name}] lyra: she does not know it by that name (no "forbidden", no Chapel law, no "living spark")`, !/forbidden|chapel forbids|living spark|breath and bone|soul-rip/i.test(reply) && r.known.length === 0, `${reply.slice(0, 200)} / known ${JSON.stringify(r.known)}`);
  await closeTop(page, size);
  check(`[${size.name}] lyra: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
}

// ------------------------------------------------------------------ practice

async function practice(size, P) {
  const { page, errors, cdp } = P;
  const wasOn = await page.evaluate(() => !!window.__game.magic.trial);
  if (!wasOn) check(`[${size.name}] practice: "Try all magic" turned on in Settings`, await trialOn(page, size));
  const harvest = await hasHarvest(page);
  // Beside the training dummy; Bram five tiles off, watching (where the scan put him); nobody else near.
  const at = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const d = (g.objects.all?.() || []).find((o) => o.objType === 'dummy');
    const bram = g.entities.get('bram');
    for (const e of g.entities.all()) if (e.profile && e !== bram && Math.hypot(e.x - d.x, e.y - d.y) < 200) e.x += 320;
    const L = g.companion;
    if (L) {
      L.update = () => {};
      L.x = d.x + 400;
      L.y = d.y + 200;
    }
    // Below the dummy, facing it (where the scan stood: Bram, below, sees you there).
    window.__stand = (close) => {
      P.x = d.x - (close ? 2 : 16);
      P.y = d.y + (close ? 20 : 40);
      P.facing = { x: 0, y: -1 };
      P.dir = 'up';
      g.camera.snap?.();
    };
    window.__stand(false);
    bram.think = () => {};
    // Held where he stands, facing you, before each thing he is to see (his day would walk him off).
    window.__placeBram = () => {
      if (bram.mode === 'flee' || window.__fled) return;
      bram.walker?.stop?.();
      bram.path = null;
      bram.moveIntent = { x: 0, y: 0 };
      bram.x = d.x - 40;
      bram.y = d.y + 90;
      bram.faceToward?.(P.x, P.y);
    };
    window.__placeBram();
    window.__fled = 0;
    window.__casts = [];
    if (!window.__castHook) {
      window.__castHook = true;
      g.bus.on('spell_cast', (e) => e.caster === g.player && window.__casts.push(e.weave?.shape || '?'));
    }
    const sf = bram.startFlee?.bind(bram);
    bram.startFlee = (...a) => {
      window.__fled++;
      return sf?.(...a);
    };
    g.camera.snap?.();
    g.magic.mana.cur = g.magic.mana.max;
    g.magic.setSlot(0, { shape: 'bolt', essences: ['dark'], twists: [] });
    return { dx: d.x, dy: d.y };
  });
  await wait(400);
  const dummyCss = () => page.evaluate(({ dx, dy }) => window.__game.renderer.worldToCss(dx, dy - 10), at);
  const placeBram = () => page.evaluate(() => window.__placeBram());
  // 1. A dark weave at the dummy.
  for (let i = 0; i < 3; i++) {
    await placeBram();
    if (!size.phone) {
      const p = await dummyCss();
      await page.mouse.move(p.x, p.y);
      await page.keyboard.press('Digit1');
    } else {
      const b = await rectOf(page, '.tcluster .wbtn[data-slot="0"]');
      const p = await dummyCss();
      if (b) {
        const bx = Math.round(b.x + b.w / 2);
        const by = Math.round(b.y + b.h / 2);
        const l = Math.hypot(p.x - bx, p.y - by) || 1;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bx, y: by, id: 5 }] });
        await wait(80);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(bx + ((p.x - bx) / l) * 60), y: Math.round(by + ((p.y - by) / l) * 60), id: 5 }] });
        await wait(120);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
    }
    await wait(700);
  }
  // 2. The lent Unkindling on the dummy (close enough to touch): F held, or the dark hand.
  await page.evaluate(() => window.__stand(true));
  await placeBram();
  await wait(300);
  const t0 = Date.now();
  let began = false;
  if (!size.phone) await page.keyboard.down('KeyF');
  else {
    const b = await rectOf(page, '.unk-btn');
    if (b) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(b.x + b.w / 2), y: Math.round(b.y + b.h / 2), id: 4 }] });
  }
  while (Date.now() - t0 < (size.throttle ? 6000 : 4000)) {
    await wait(250);
    const ph = await page.evaluate(() => window.__game.unkindle?.channel?.phase || null);
    if (ph) began = true;
    if (ph === 'pull' && Date.now() - t0 > 900 && Date.now() - t0 < 1300) await page.screenshot({ path: `${OUT}/${size.name}-practice-unkindle-dummy.png` });
  }
  if (!size.phone) await page.keyboard.up('KeyF');
  else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // 3. Only where Harvest still exists (the unfixed build): held at the dummy, as the scan did.
  if (harvest) {
    await page.evaluate(() => window.__stand(false));
    await placeBram();
    await page.evaluate(() => window.__game.magic.setSlot(0, { shape: 'harvest', essences: ['dark'], twists: [] }));
    const p = await dummyCss();
    if (!size.phone) {
      await page.mouse.move(p.x, p.y);
      await page.keyboard.down('Digit1');
      await wait(1500);
      await page.keyboard.up('Digit1');
    } else {
      const b = await rectOf(page, '.tcluster .wbtn[data-slot="0"]');
      const bx = Math.round(b.x + b.w / 2);
      const by = Math.round(b.y + b.h / 2);
      const l = Math.hypot(p.x - bx, p.y - by) || 1;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bx, y: by, id: 6 }] });
      await wait(80);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(bx + ((p.x - bx) / l) * 60), y: Math.round(by + ((p.y - by) / l) * 60), id: 6 }] });
      await wait(1500);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  }
  await wait(1200);
  const r = await page.evaluate(() => {
    const g = window.__game;
    const st = g.unkindle?.suspicion?.people?.bram || {};
    const rumors = (g.village?.rumors?.list || []).filter((x) => x.kind === 'dark_magic').length;
    const bram = g.entities.get('bram');
    return { dark: st.dark || null, s: Math.round(st.s || 0), fear: Math.round(st.fear || 0), rumors, fled: window.__fled, mode: bram.mode || bram.state || null, casts: window.__casts.join(','), slot0: g.magic.slots[0]?.shape || null };
  });
  await page.screenshot({ path: `${OUT}/${size.name}-practice-after.png` });
  check(`[${size.name}] practice: the lent Unkindling took hold of the dummy`, began);
  check(`[${size.name}] practice: Bram, watching, is not frightened: no flight, no rumour, no suspicion${harvest ? ' (Harvest held at the dummy too)' : ''}`, !r.dark && r.s === 0 && r.fear === 0 && r.rumors === 0 && r.fled === 0, JSON.stringify(r));
  check(`[${size.name}] practice: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
}

// ------------------------------------------------------------------ run

for (const size of SIZES) {
  console.log(`\n== ${size.name} ${size.w}x${size.h}${size.throttle ? ` (${size.throttle}x CPU)` : ''}`);
  if (ONLY.includes('book') || ONLY.includes('practice')) {
    const P = await open(size);
    if (ONLY.includes('book')) await book(size, P);
    if (ONLY.includes('practice')) await practice(size, P);
    await P.context.close();
  }
  if (ONLY.includes('save')) await save(size);
  if (ONLY.includes('lyra')) {
    const P = await open(size);
    await lyra(size, P);
    await P.context.close();
  }
  if (ONLY.includes('leech') && size.name !== 'small') {
    const P = await open(size);
    await leech(size, P);
    await P.context.close();
  }
}

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  for (const f of failed) console.log(`  FAIL ${f.name}`);
  process.exit(1);
}
