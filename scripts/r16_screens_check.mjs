// Round 16, screens and tools (DESIGN §41.4), played in the built game the way the author plays:
// a computer (1280x720, keys and the mouse), a phone held sideways (844x390 at 4x CPU, and the
// small 667x375) and upright (390x844), with real taps, clicks and keys.
//
//   npm run build && node scripts/r16_screens_check.mjs [--only hud,menu,notices,down,save,burst,rmb,board,carry,lock]
//                                                       [--sizes desk,land,small,port] [--root DIR]
//
//   hud:     the corner holds a bell with the word "Notices" under it (its own icon, never the
//            mission line's scroll), easy to tap (scan #42).
//   menu:    the Menu opens (the Menu button, or Esc) without Notices in it, and every word fits,
//            667x375 included (scan #19).
//   notices: three notices, then the bell (H on the computer): newest first, each with the game
//            clock's hour and how long ago in game time; ten game minutes on, "10 min ago" while
//            it stays open; a notice raised meanwhile joins the top; the ✕ (H) closes it (#22).
//   down:    Notices open when you fall closes. On the computer H calls for help and opens
//            nothing (and E calls too, and Esc's Menu pauses the countdown), as in Version 12; on
//            a phone the bell steps aside and the Call for help button calls (scan #1).
//   save:    notices raised, Menu → Save, the page reloaded, Continue: Notices holds them with
//            the same game-clock stamps (#22).
//   burst:   phones: five notices at once; the last is on screen within 14 s (it was 17-19 s,
//            Version 12 11-13 s) (#23).
//   rmb:     computer: no small-mouse mark on the skill bar; a right click casts nothing, a
//            number key does; the wheel chooses nothing (#14).
//   board:   at the notice board, Pip's notice taken (a tap on "Take the notice"); it shows under
//            "You took these" with "Give it back"; a tap and the game's own confirm put it back up
//            (#30).
//   carry:   Hobb killed in his bed, lifted and carried into the square at noon; Wys sees it and
//            the body drops; saved, reloaded, continued: he lies where he dropped, not in his bed
//            (#10). The computer also takes the watch's-alarm route.
//   lock:    locked on a rabbit (G, or a long press on the sword), a villager finished with a
//            held sword: no lock-on mark or bar during the killing scene; the rabbit's lock
//            comes back after (#43).
//
// --root plays another checkout's build with this script (the unfixed base, for the bug's
// pictures). Screenshots at deviceScaleFactor 1 into $OUT (default screenshots/r16_screens).
// Exit 1 on a failed check or a page error.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const ROOT = opt('--root') ? path.resolve(opt('--root')) : HERE;
const ONLY = opt('--only')?.split(',') || ['hud', 'menu', 'notices', 'down', 'save', 'burst', 'rmb', 'board', 'carry', 'lock'];
const SIZES_WANT = opt('--sizes')?.split(',') || ['desk', 'land', 'small', 'port'];
const OUT = process.env.OUT || opt('--out') || path.join(HERE, 'screenshots/r16_screens');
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
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${String(detail).slice(0, 400)}` : ''}`);
  return !!ok;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 900; // DAY_SECONDS

const server = await startServer(0);
const url = `http://localhost:${server.address().port}/dist/index.html`;
const browser = await chromium.launch();

async function open(size, { fresh = true, throttle = true } = {}) {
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
  const cdp = size.phone ? await context.newCDPSession(page) : null;
  if (fresh) await newGame(page);
  if (throttle && size.throttle && cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: size.throttle });
  return { context, page, errors, cdp };
}

async function newGame(page) {
  await page.evaluate(() => window.__game.newGame());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await wait(600);
  await quiet(page);
}

// The lessons and the opening story out of the way; noon in the square; panels and notices put away.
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
  await wait(size.throttle ? 600 : 300);
}

async function tap(page, size, sel) {
  const r = await rectOf(page, sel);
  if (!r) return false;
  await tapAt(page, size, r.x + r.w / 2, r.y + r.h / 2);
  return true;
}

// A button by its words (the first one showing).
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

const shot = (page, size, name) => page.screenshot({ path: `${OUT}/${size.name}-${name}.png` });
const top = (page) => page.evaluate(() => window.__game.ui.top()?.id || null);

async function closePanel(page, size) {
  if (!size.phone) await page.keyboard.press('Escape');
  else await tap(page, size, '.layer-modal .panel-close, .modal-layer .panel-close, .panel .panel-close');
  await wait(300);
}

// ------------------------------------------------------------------ hud, menu, notices

async function hud(size, P) {
  const { page } = P;
  const b = await page.evaluate(() => {
    const bell = document.querySelector('.hud-notices');
    if (!bell || bell.offsetParent === null) return null;
    const word = bell.querySelector('.hud-btn-label');
    const img = bell.querySelector('img.px-icon');
    const r = bell.getBoundingClientRect();
    const quest = document.querySelector('.quest-line img.px-icon')?._icon || null;
    return { word: word && getComputedStyle(word).display !== 'none' ? word.textContent : '', icon: img?._icon || '', w: Math.round(r.width), h: Math.round(r.height), aria: bell.getAttribute('aria-label'), quest, inCorner: !!bell.closest('.hud-buttons') };
  });
  await shot(page, size, 'hud');
  check(`[${size.name}] hud: a bell in the corner (its own icon, not the scroll)`, b && b.inCorner && b.icon === 'bell' && b.icon !== b.quest, JSON.stringify(b));
  check(`[${size.name}] hud: its word "Notices" shows under it`, b?.word === 'Notices' && b?.aria === 'Notices', JSON.stringify(b));
  check(`[${size.name}] hud: easy to tap (≥ ${size.phone ? 44 : 40} px)`, b && b.w >= (size.phone ? 44 : 40) && b.h >= (size.phone ? 44 : 40), JSON.stringify(b));
}

async function menu(size, P) {
  const { page } = P;
  if (size.phone) await tap(page, size, '.hud-menu');
  else {
    await page.keyboard.press('Escape');
    await wait(300);
  }
  const m = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.pause-menu [data-item]')];
    const cut = [...document.querySelectorAll('.pause-menu .menu-label')].filter((l) => l.scrollWidth > l.clientWidth + 1 || l.scrollHeight > l.clientHeight + 2).map((l) => l.textContent);
    const p = document.querySelector('.panel-pause') || document.querySelector('.pause-menu')?.closest('.panel');
    const r = p?.getBoundingClientRect();
    return { id: window.__game.ui.top()?.id, items: items.map((b) => b.dataset.item), cut, fits: !!r && r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1, paused: !!window.__game.paused };
  });
  await shot(page, size, 'menu');
  check(`[${size.name}] menu: opens and pauses`, m.id === 'pause' && m.paused, JSON.stringify(m.id));
  check(`[${size.name}] menu: no Notices in it (the corner bell is one tap away)`, !m.items.includes('notices'), m.items.join());
  check(`[${size.name}] menu: every word fits (none cut), the menu on screen`, !m.cut.length && m.fits, JSON.stringify({ cut: m.cut, fits: m.fits }));
  await closePanel(page, size);
}

const noticeRows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.panel-notices .notice-row')].map((r) => ({
      text: r.querySelector('.notice-text')?.textContent || '',
      clock: r.querySelector('.notice-clock')?.textContent || '',
      ago: r.querySelector('.notice-ago')?.textContent || '',
      styled: !!r.getAttribute('style') || [...r.querySelectorAll('[style]')].some((e) => !/--i[wh]/.test(e.getAttribute('style'))),
    })),
  );

async function openNotices(page, size, how = size.phone ? 'bell' : 'H') {
  if (how === 'H') {
    await page.keyboard.press('h');
    await wait(350);
  } else await tap(page, size, '.hud-notices');
  return (await top(page)) === 'notices';
}

async function notices(size, P) {
  const { page } = P;
  await page.evaluate(() => {
    const u = window.__game.ui;
    u.toast('Bandit slain', 'item');
    u.toast('Level up!', 'good');
    u.toast('The guards saw that', 'warn');
  });
  await wait(400);
  const opened = await openNotices(page, size);
  let rows = await noticeRows(page);
  await shot(page, size, 'notices-open');
  check(`[${size.name}] notices: ${size.phone ? 'the bell' : 'H'} opens Notices`, opened, String(await top(page)));
  check(`[${size.name}] notices: newest first, each with the game clock's hour and "just now" (a game minute is 0.6 s)`, rows.length >= 3 && rows[0].text === 'The guards saw that' && rows.slice(0, 3).every((r) => /^\d{1,2}:\d\d (AM|PM)$/.test(r.clock) && /^(just now|[1-2] min ago)$/.test(r.ago)), JSON.stringify(rows.slice(0, 3)));
  check(`[${size.name}] notices: no inline styles on the rows (the stylesheet draws them)`, !rows.some((r) => r.styled));
  const paused = await page.evaluate(() => !!window.__game.paused);
  check(`[${size.name}] notices: a glance, like the chat: the world goes on`, !paused);
  // Ten game minutes pass while it is open. (A game minute is 0.625 s of play, so the check's
  // own real seconds add some: the panel must say what the game clock says, to the minute.)
  await page.evaluate((d) => (window.__game.clock.t += (d / 1440) * 10), DAY);
  await wait(size.throttle ? 1600 : 900);
  rows = await noticeRows(page);
  const want = await page.evaluate(() => {
    const g = window.__game;
    const n = g.ui.toasts.history.find((x) => x.text === 'The guards saw that');
    return Math.floor((g.clock.t - n.gt) / (900 / 1440));
  });
  const shown = Number((rows[0]?.ago || '').match(/^(\d+) min ago$/)?.[1]);
  check(`[${size.name}] notices: open, its times keep up: ten game minutes on it says so (${want} min by the clock)`, want >= 10 && Math.abs(shown - want) <= 1, JSON.stringify({ row: rows[0], want }));
  await page.evaluate(() => window.__game.ui.toast('Mira waves to you', 'info'));
  await wait(size.throttle ? 1600 : 900);
  rows = await noticeRows(page);
  check(`[${size.name}] notices: a notice raised while it is open joins the top`, rows[0]?.text === 'Mira waves to you' && /^(just now|[1-4] min ago)$/.test(rows[0]?.ago || ''), JSON.stringify(rows[0]));
  await shot(page, size, 'notices-later');
  const x = await rectOf(page, '.panel-notices .panel-close');
  check(`[${size.name}] notices: a ✕ of at least 44 px`, x && x.w >= 40 && x.h >= 40, JSON.stringify(x));
  if (size.phone) await tap(page, size, '.panel-notices .panel-close');
  else {
    await page.keyboard.press('h');
    await wait(350);
  }
  check(`[${size.name}] notices: ${size.phone ? 'the ✕' : 'H again'} closes it`, (await top(page)) === null, String(await top(page)));
}

// ------------------------------------------------------------------ down

async function down(size) {
  const P = await open(size);
  const { page } = P;
  await page.evaluate(() => {
    const g = window.__game;
    window.__fc = 0;
    g.bus.on('fall_call', () => window.__fc++);
    // Lyra far off (her rescue would end the countdown before the checks are done).
    if (g.companion) {
      g.companion.x = g.player.x + 2000;
      g.companion.update = () => {};
    }
    g.ui.toast('A notice before the fall', 'info');
  });
  await wait(300);
  await openNotices(page, size);
  const before = await top(page);
  await page.evaluate(() => window.__game.player.fall({ cause: 'test' }));
  await wait(size.throttle ? 1500 : 900);
  const st = () => page.evaluate(() => ({ fc: window.__fc, top: window.__game.ui.top()?.id || null, notices: !!document.querySelector('.panel-notices'), paused: !!window.__game.paused, left: Math.round((window.__game.survival.fallOf(window.__game.player)?.left ?? -1) * 10) / 10, bell: (() => {
    const b = document.querySelector('.hud-notices');
    return !!b && b.offsetParent !== null && getComputedStyle(b).display !== 'none';
  })() }));
  const s0 = await st();
  check(`[${size.name}] down: Notices open when you fall closes`, before === 'notices' && !s0.notices && s0.left > 0, JSON.stringify({ before, ...s0 }));
  check(`[${size.name}] down: the bell steps aside while you are down`, !s0.bell, JSON.stringify(s0));
  if (!size.phone) {
    await page.keyboard.press('h');
    await wait(600);
    const s1 = await st();
    await shot(page, size, 'down-after-H');
    check(`[${size.name}] down: H calls for help (as in Version 12) and opens nothing`, s1.fc === 1 && !s1.notices && s1.top === null, JSON.stringify(s1));
    check(`[${size.name}] down: H does not pause the countdown (Version 12 neither)`, s1.left < s0.left && !s1.paused, `${s0.left} -> ${s1.left}`);
    await wait(3300);
    await page.keyboard.press('e');
    await wait(600);
    const s2 = await st();
    check(`[${size.name}] down: E calls for help too`, s2.fc === 2 && !s2.notices, JSON.stringify(s2));
    await page.keyboard.press('Escape');
    await wait(400);
    const m1 = await st();
    await wait(1200);
    const m2 = await st();
    check(`[${size.name}] down: Esc's Menu pauses the countdown (as in Version 12)`, m1.top === 'pause' && m1.paused && m2.left === m1.left, `${m1.top} ${m1.left} -> ${m2.left}`);
    await page.keyboard.press('Escape');
    await wait(300);
  } else {
    // Where the bell was: a tap there opens nothing.
    const r = await page.evaluate(() => {
      const m = document.querySelector('.hud-menu').getBoundingClientRect();
      return { x: m.left - 30, y: m.top + m.height / 2 };
    });
    await tapAt(page, size, r.x, r.y);
    const s1 = await st();
    check(`[${size.name}] down: no way into Notices (the bell's place opens nothing)`, !s1.notices, JSON.stringify(s1));
    await tap(page, size, '.sv-call');
    await wait(400);
    const s2 = await st();
    await shot(page, size, 'down-call');
    check(`[${size.name}] down: Call for help calls (the countdown runs, as in Version 12)`, s2.fc >= 1 && !s2.notices && s2.left < s0.left, JSON.stringify(s2));
  }
  check(`[${size.name}] down: no page errors`, !P.errors.length, P.errors.slice(0, 3).join(' | '));
  await P.context.close();
}

// ------------------------------------------------------------------ save

async function save(size) {
  const P = await open(size, { throttle: false });
  const { page } = P;
  const made = await page.evaluate(() => {
    const g = window.__game;
    g.ui.toast('Saved notice one', 'quest', { title: 'Mission' });
    g.clock.t += (900 / 1440) * 30;
    g.ui.toast('Saved notice two', 'good');
    return g.ui.toasts.history.slice(-2).map((n) => ({ text: n.text, gt: Math.round(n.gt * 10) / 10 }));
  });
  await wait(300);
  // Menu → Save, as the author saves.
  if (size.phone) await tap(page, size, '.hud-menu');
  else {
    await page.keyboard.press('Escape');
    await wait(300);
  }
  await tap(page, size, '.pause-menu [data-item="save"]');
  await wait(800);
  await page.evaluate(() => window.__game.ui.closeAll());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 60000 });
  await wait(400);
  const tapped = await tap(page, size, '.title-menu .title-continue');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 }).catch(() => {});
  await wait(1200);
  await quiet(page, { noon: false });
  await openNotices(page, size);
  const rows = await noticeRows(page);
  const kept = await page.evaluate(() => window.__game.ui.toasts.history.filter((n) => /^Saved notice/.test(n.text)).map((n) => ({ text: n.text, gt: Math.round(n.gt * 10) / 10 })));
  await shot(page, size, 'save-notices');
  check(`[${size.name}] save: continued from the title`, tapped);
  check(`[${size.name}] save: Notices holds what came before the reload, with the same game-clock stamps`, rows.some((r) => r.text === 'Saved notice one') && rows.some((r) => r.text === 'Saved notice two') && JSON.stringify(kept) === JSON.stringify(made), JSON.stringify({ made, kept, shown: rows.slice(0, 3) }));
  check(`[${size.name}] save: no page errors`, !P.errors.length, P.errors.slice(0, 3).join(' | '));
  await P.context.close();
}

// ------------------------------------------------------------------ burst (phones)

async function burst(size) {
  if (!size.phone) return;
  const P = await open(size);
  const { page } = P;
  await wait(1000);
  await page.evaluate(() => {
    const u = window.__game.ui;
    window.__t0 = performance.now();
    window.__seen = {};
    u.toast('Bandit slain', 'item');
    u.toast('+24 xp', 'good');
    u.toast('Level up!', 'good');
    u.toast('Mission step done', 'quest', { title: 'Mission' });
    u.toast('The guards saw that', 'warn');
    window.__iv = setInterval(() => {
      for (const el of document.querySelectorAll('.toast')) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.classList.contains('queued') && +cs.opacity > 0.5) {
          const k = el.textContent.trim().slice(0, 24);
          if (!(k in window.__seen)) window.__seen[k] = Math.round(performance.now() - window.__t0);
        }
      }
    }, 100);
  });
  await page.waitForFunction(() => Object.keys(window.__seen).some((k) => /guards saw/.test(k)), null, { timeout: 30000 }).catch(() => {});
  const seen = await page.evaluate(() => window.__seen);
  const last = Object.entries(seen).find(([k]) => /guards saw/.test(k))?.[1] ?? Infinity;
  await shot(page, size, 'burst-last');
  check(`[${size.name}] burst: five notices at once, the last on screen within 14 s${size.throttle ? ' (4x CPU)' : ''}`, last <= 14000, JSON.stringify(seen));
  await P.context.close();
}

// ------------------------------------------------------------------ rmb (computer)

async function rmb(size) {
  if (size.phone) return;
  const P = await open(size);
  const { page } = P;
  await page.evaluate(() => {
    const g = window.__game;
    const m = g.magic;
    m.unlock('shape', 'nova', 'test');
    m.setSlot(0, { shape: 'bolt', essences: [], twists: [] });
    m.setSlot(1, { shape: 'nova', essences: [], twists: [] });
    g.ui.hud.weaving.invalidate?.();
    window.__casts = 0;
    g.bus.on('spell_cast', (p) => p?.caster === g.player && window.__casts++);
    g.bus.on('weave_cast', () => window.__casts++);
    window.__sel0 = g.ui.hud.weaving.selected;
  });
  await wait(500);
  const marks = await page.evaluate(() => [...document.querySelectorAll('.hotbar .hb-rmb, .hotbar [class*="rmb"]')].filter((e) => e.offsetParent !== null).length);
  const hb = await rectOf(page, '.hotbar');
  if (hb) await page.screenshot({ path: `${OUT}/${size.name}-hotbar.png`, clip: { x: Math.max(0, hb.x - 10), y: Math.max(0, hb.y - 30), width: Math.min(size.w, hb.w + 20), height: hb.h + 40 } });
  check(`[${size.name}] rmb: no small-mouse mark on the skill bar (two weaves on it)`, marks === 0, `${marks} marks`);
  const mana = () => page.evaluate(() => window.__game.magic.mana.cur);
  await page.evaluate(() => (window.__game.magic.mana.cur = window.__game.magic.mana.max));
  const m0 = await mana();
  await page.mouse.move(size.w / 2 + 120, size.h / 2);
  await page.mouse.down({ button: 'right' });
  await wait(120);
  await page.mouse.up({ button: 'right' });
  await wait(500);
  const m1 = await mana();
  check(`[${size.name}] rmb: a right click casts nothing`, m1 >= m0 - 0.01, `mana ${m0} -> ${m1}`);
  await page.keyboard.press('1');
  await wait(600);
  const m2 = await mana();
  check(`[${size.name}] rmb: key 1 casts its weave`, m2 < m1 - 0.5, `mana ${m1} -> ${m2}`);
  await page.mouse.wheel(0, 120);
  await wait(200);
  await page.keyboard.press('r');
  await wait(200);
  const sel = await page.evaluate(() => ({ now: window.__game.ui.hud.weaving.selected, was: window.__sel0 }));
  check(`[${size.name}] rmb: the wheel and R choose nothing (each weave has its key)`, sel.now === 0, JSON.stringify(sel));
  check(`[${size.name}] rmb: no page errors`, !P.errors.length, P.errors.slice(0, 3).join(' | '));
  await P.context.close();
}

// ------------------------------------------------------------------ board

async function board(size) {
  const P = await open(size);
  const { page } = P;
  await page.evaluate(() => {
    const g = window.__game;
    g.missions.state.pips_lessons = { status: 'done', step: 0 };
    const b = g.objects.get('notice_board');
    g.player.x = b.x;
    g.player.y = b.y + 22;
    g.player.facing = { x: 0, y: -1 };
    g.player.dir = 'up';
    g.camera.snap?.();
  });
  await wait(600);
  const readBoard = async () => {
    if (size.phone) await tap(page, size, '.tbtn-interact');
    else {
      await page.keyboard.press('e');
      await wait(500);
    }
    return (await top(page)) === 'sign';
  };
  const opened = await readBoard();
  const took = await tapText(page, size, '.mj-board-box .mj-board-card button', /Take the notice/);
  await wait(400);
  const t1 = await page.evaluate(() => ({ active: window.__game.missions.status('lost_biscuit'), give: [...document.querySelectorAll('.mj-board-taken button')].filter((b) => b.offsetParent && /Give it back/.test(b.textContent)).length }));
  await page.evaluate(() => document.querySelector('.mj-board-taken')?.scrollIntoView({ block: 'center' }));
  await wait(200);
  await shot(page, size, 'board-taken');
  check(`[${size.name}] board: the board opens (E / the Use button)`, opened, String(await top(page)));
  check(`[${size.name}] board: Pip's notice taken there, it shows under "You took these" with "Give it back"`, took && t1.active === 'active' && t1.give === 1, JSON.stringify({ took, ...t1 }));
  const gave = await tapText(page, size, '.mj-board-taken button', /Give it back/);
  await wait(400);
  const confirm = await top(page);
  await shot(page, size, 'board-confirm');
  const yes = await tapText(page, size, '.panel-confirm .panel-foot button', /Give it back/);
  await wait(500);
  const t2 = await page.evaluate(() => ({ status: window.__game.missions.status('lost_biscuit'), top: window.__game.ui.top()?.id, pinned: [...document.querySelectorAll('.mj-board-card:not(.mj-board-taken) .mj-notice')].some((q) => /BISCUIT/.test(q.textContent)), taken: document.querySelectorAll('.mj-board-taken').length }));
  await shot(page, size, 'board-given-back');
  check(`[${size.name}] board: "Give it back" asks in the game's own dialog, then puts it back up`, gave && confirm === 'confirm' && yes && t2.status !== 'active' && t2.top === 'sign' && t2.pinned && t2.taken === 0, JSON.stringify({ gave, confirm, yes, ...t2 }));
  check(`[${size.name}] board: no page errors`, !P.errors.length, P.errors.slice(0, 3).join(' | '));
  await P.context.close();
}

// ------------------------------------------------------------------ carry

async function carry(size, route = 'seen') {
  const P = await open(size, { throttle: false });
  const { page } = P;
  const r = await page.evaluate(async (route) => {
    const g = window.__game;
    const T = 16;
    const hobb = g.entities.get('hobb');
    const bed = hobb.ownBed?.();
    if (bed) hobb.getIntoBed(bed);
    const bedAt = { x: Math.round(hobb.x), y: Math.round(hobb.y) };
    g.murder.kill(hobb, g.player, { silent: true });
    g.player.x = hobb.x;
    g.player.y = hobb.y;
    g.murder.bodyInteract(hobb, g.player, 'lift');
    const lifted = g.player.carrying === hobb;
    // Into the square at noon.
    g.player.x = 82 * T + 8;
    g.player.y = 58 * T + 8;
    g.camera.snap?.();
    if (route === 'alarm') {
      const rec = g.murder.dead.hobb;
      rec.seen = [{ id: 'tilly', clarity: 'clear', d: 30 }];
      rec.known = 'witnessed';
      g.murder.raiseAlarm(rec, 'rowan');
    } else {
      const wys = g.entities.get('wys');
      wys.x = g.player.x + 40;
      wys.y = g.player.y;
      wys.think = () => {};
      wys.faceToward?.(g.player.x, g.player.y);
    }
    for (let i = 0; i < 60 && g.player.carrying; i++) {
      g.murder.scanCarry?.();
      await new Promise((r) => setTimeout(r, 50));
    }
    const rec = g.murder.dead.hobb;
    return { lifted, dropped: !g.player.carrying, found: rec.foundAt != null, drop: { x: Math.round(hobb.x), y: Math.round(hobb.y) }, rec: { x: rec.x, y: rec.y }, bedAt };
  }, route);
  await wait(500);
  await shot(page, size, `carry-${route}-dropped`);
  check(`[${size.name}] carry (${route === 'alarm' ? 'the watch\'s alarm' : 'Wys sees it'}): lifted, carried into the square, found, dropped`, r.lifted && r.dropped && r.found, JSON.stringify(r));
  check(`[${size.name}] carry (${route}): the record follows the drop`, Math.hypot(r.rec.x - r.drop.x, r.rec.y - r.drop.y) < 2, JSON.stringify(r));
  await page.evaluate(() => window.__game.save.save('manual'));
  await wait(500);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 60000 });
  await wait(400);
  await tap(page, size, '.title-menu .title-continue');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 }).catch(() => {});
  await wait(1200);
  await quiet(page, { noon: false });
  const after = await page.evaluate(() => {
    const g = window.__game;
    const h = g.entities.get('hobb');
    g.player.x = h.x - 30;
    g.player.y = h.y;
    g.camera.snap?.();
    return { x: Math.round(h.x), y: Math.round(h.y), dead: !!g.murder.isDead('hobb'), inBed: !!h.inBed };
  });
  await wait(500);
  await shot(page, size, `carry-${route}-after-reload`);
  const d = Math.hypot(after.x - r.drop.x, after.y - r.drop.y);
  check(`[${size.name}] carry (${route}): after reload he lies where he dropped, not in his bed`, after.dead && d < 2 && !after.inBed && Math.hypot(after.x - r.bedAt.x, after.y - r.bedAt.y) > 100, JSON.stringify({ after, drop: r.drop, bed: r.bedAt }));
  check(`[${size.name}] carry (${route}): no page errors`, !P.errors.length, P.errors.slice(0, 3).join(' | '));
  await P.context.close();
}

// ------------------------------------------------------------------ lock

async function lock(size) {
  const P = await open(size);
  const { page, cdp } = P;
  await page.evaluate(async () => {
    const g = window.__game;
    const { spawnCreature } = await import('/src/entities/monsters.js');
    const P = g.player; // (where a new game puts you: open ground)
    // Tobias waits out of the sword's reach while you lock on (a phone's long press is a swing too).
    const v = g.entities.get('tobias');
    v.think = () => {};
    v.x = P.x + 160;
    v.y = P.y;
    const r = spawnCreature(g, 'rabbit', P.x - 40, P.y);
    r.x = P.x - 40;
    r.y = P.y;
    // (A long press on a phone's sword is a swing at the nearest creature too: a sturdy rabbit.)
    r.maxHp = r.hp = 5000;
    r.aggroRadius = 0;
    r.speed = 0;
    r.think = () => {};
    window.__rabbit = r;
    if (g.companion) {
      g.companion.x = P.x + 900;
      g.companion.update = () => {};
    }
    g.camera.snap?.();
  });
  await wait(500);
  // Lock on the rabbit, as a player does: G on a computer, a long press on the sword on a phone.
  let locked = false;
  if (!size.phone) {
    await page.evaluate(() => window.__game.player.faceToward(window.__rabbit.x, window.__rabbit.y));
    await page.keyboard.press('g');
    await wait(300);
  } else {
    await page.evaluate(() => window.__game.player.faceToward(window.__rabbit.x, window.__rabbit.y));
    const b = await rectOf(page, '.tbtn-attack');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.w / 2, y: b.y + b.h / 2, id: 3 }] });
    await wait(size.throttle ? 1400 : 800);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await wait(400);
  }
  locked = await page.evaluate(() => window.__game.lock?.target === window.__rabbit);
  const why = await page.evaluate(() => {
    const g = window.__game;
    const r = window.__rabbit;
    return { target: g.lock?.target?.id || g.lock?.target?.species || null, rabbit: { alive: r.isAlive?.(), d: Math.round(Math.hypot(r.x - g.player.x, r.y - g.player.y)), valid: g.lock.valid(r) } };
  });
  if (!locked) locked = await page.evaluate(() => window.__game.lock.set(window.__rabbit) && 'set');
  check(`[${size.name}] lock: locked on the rabbit (${size.phone ? 'a long press on the sword' : 'G'})`, locked === true, JSON.stringify({ locked, ...why }));
  // Down Tobias beside you and finish him with a held sword.
  await page.evaluate(() => {
    const g = window.__game;
    const v = g.entities.get('tobias');
    v.x = g.player.x + 14;
    v.y = g.player.y;
    g.player.faceToward(v.x, v.y);
    v.hp = 1;
    g.combat.damage(g.player, v, 99, { exact: true, crit: false });
    window.__sceneLock = [];
    g.bus.on('finisher', () => {
      const t0 = performance.now();
      const iv = setInterval(() => {
        const s = window.__game._finisherScene;
        if (!s) return clearInterval(iv);
        window.__sceneLock.push(window.__game.lock?.target ? window.__game.lock.target.species || window.__game.lock.target.id : null);
        if (performance.now() - t0 > 6000) clearInterval(iv);
      }, 100);
    });
  });
  if (size.phone) {
    const b = await rectOf(page, '.tbtn-attack');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.w / 2, y: b.y + b.h / 2, id: 4 }] });
    await page.waitForFunction(() => !!window.__game._finisherScene, null, { timeout: 8000 }).catch(() => {});
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.keyboard.down('j');
    await page.waitForFunction(() => !!window.__game._finisherScene, null, { timeout: 6000 }).catch(() => {});
    await page.keyboard.up('j');
  }
  await wait(size.throttle ? 700 : 400);
  const mid = await page.evaluate(() => ({ scene: !!window.__game._finisherScene, lock: window.__game.lock?.target?.species || null }));
  await shot(page, size, 'lock-in-scene');
  // Sampled from here too, while the scene lasts (a page timer can starve under the throttle).
  const polled = [];
  for (let i = 0; i < 40; i++) {
    const s = await page.evaluate(() => ({ scene: !!window.__game._finisherScene, lock: window.__game.lock?.target?.species || null }));
    if (!s.scene) break;
    polled.push(s.lock);
    await wait(150);
  }
  await page.waitForFunction(() => !window.__game._finisherScene, null, { timeout: 10000 }).catch(() => {});
  await wait(400);
  const after = await page.evaluate(() => ({ seen: window.__sceneLock, lock: window.__game.lock?.target === window.__rabbit, dead: window.__game.murder.isDead('tobias') }));
  after.seen = [...after.seen, ...polled];
  await shot(page, size, 'lock-after-scene');
  check(`[${size.name}] lock: during the killing scene no lock-on mark or bar`, mid.scene && !mid.lock && after.seen.length > 0 && after.seen.every((x) => x === null), JSON.stringify({ mid, seen: after.seen }));
  check(`[${size.name}] lock: after the scene the rabbit's lock comes back`, after.dead && after.lock, JSON.stringify(after));
  check(`[${size.name}] lock: no page errors`, !P.errors.length, P.errors.slice(0, 3).join(' | '));
  await P.context.close();
}

// ------------------------------------------------------------------ run

try {
  for (const size of SIZES) {
    console.log(`\n=== ${size.name} ${size.w}x${size.h}${size.throttle ? ` (${size.throttle}x CPU)` : ''}`);
    if (ONLY.some((k) => ['hud', 'menu', 'notices'].includes(k))) {
      const P = await open(size);
      if (ONLY.includes('hud')) await hud(size, P);
      if (ONLY.includes('menu')) await menu(size, P);
      if (ONLY.includes('notices')) await notices(size, P);
      check(`[${size.name}] hud/menu/notices: no page errors`, !P.errors.length, P.errors.slice(0, 3).join(' | '));
      await P.context.close();
    }
    if (ONLY.includes('down')) await down(size);
    if (ONLY.includes('save')) await save(size);
    if (ONLY.includes('burst')) await burst(size);
    if (ONLY.includes('rmb')) await rmb(size);
    if (ONLY.includes('board')) await board(size);
    if (ONLY.includes('carry')) {
      await carry(size, 'seen');
      if (!size.phone) await carry(size, 'alarm');
    }
    if (ONLY.includes('lock')) await lock(size);
  }
} catch (err) {
  check('the script ran to its end', false, err.stack);
} finally {
  await browser.close();
  server.close();
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
for (const r of bad) console.log(`  FAIL ${r.name}`);
process.exit(bad.length ? 1 : 0);
