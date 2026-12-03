// People, played (round 15's people builder, verified in round 16): the game-drawn faces, wary
// people who keep their distance and still answer, trees that muffle a voice, and People with
// asking anyone along after Lyra is gone. Played in the built game the way the author plays: a
// computer (1280x720, keys and the mouse), a phone held sideways (844x390, 4x CPU) and the small
// 667x375, and upright (390x844), with real taps, clicks, keys and typing.
//
//   npm run build && node scripts/people_check.mjs [--only faces,knows,gap,trees,people]
//                                                  [--sizes desk,land,small,port] [--root DIR]
//
//   faces  (A2, DESIGN §40.2): every place a face shows (the companion card or its phone corner,
//          the chat's header, the Mind panel) is a face the game draws (an <img> of the game's
//          own pixel art with a label), never a phone emoji; every mood the minds name turns the
//          card's face, and each loads; no emoji anywhere on the page.
//   knows  (A2): Lyra's face fits what she knows. A villager downed and finished with a held
//          sword two tiles from her: her face is fear, shock, grief or anger, never delighted or
//          fascinated. The same killing far out of her sight and hearing leaves her face alone.
//   gap    (A4, §40.4): three threats said to Bram in the chat bring him low; walking at him (keys
//          or the stick) he steps back and keeps four tiles or so, never next to you; the chat to
//          him still takes your words and he answers (or his silence shows), from where he stands.
//   trees  (A5, §40.5): said aloud in a wood, a person in the open at the same distance hears it,
//          one behind trees does not hear the words; when only someone behind trees hears, the
//          chat speaks of trees, not walls.
//   people (A12, §40.12): after Lyra leaves, cuts ties, or dies: the HUD keeps an empty slot
//          ("Walking alone") that opens People at "Who walks with you"; its Ask buttons (44 px)
//          name grown people, never a child (Lyra again only when she merely left); Ask Bram and
//          he walks with you, his own drawn face on the card; Pip's chat never offers "Will you
//          travel with me?", Bram's does; People closes with its 44 px ✕.
//
// --root plays another checkout's build with this script. Screenshots at deviceScaleFactor 1
// into $OUT (default screenshots/people_check). Exit 1 on a failed check or a page error.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const ROOT = opt('--root') ? path.resolve(opt('--root')) : HERE;
const ONLY = opt('--only')?.split(',') || ['faces', 'knows', 'gap', 'trees', 'people'];
const SIZES_WANT = opt('--sizes')?.split(',') || ['desk', 'land', 'small', 'port'];
const OUT = process.env.OUT || opt('--out') || path.join(HERE, 'screenshots/people_check');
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
const T = 16; // TILE
// Faces that never fit a killing seen or heard (round 15: the star-struck face of Version 12).
const BRIGHT = ['delighted', 'happy', 'affectionate', 'fascinated', 'curious', 'lively', 'content', 'amused', 'proud', 'hopeful', 'starstruck'];
const HARD = ['afraid', 'terrified', 'shocked', 'startled', 'uneasy', 'sad', 'heartsick', 'grieving', 'angry', 'furious', 'horrified', 'alarmed', 'hurt', 'cold'];
const EMOJI = /(?![★♩-♯✎✕✓›‹·…—–])[\p{Extended_Pictographic}\p{Emoji_Presentation}\u{FE0F}]/u;

const server = await startServer(0);
const url = `http://localhost:${server.address().port}/dist/index.html`;
const browser = await chromium.launch();

async function open(size) {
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
  return { context, page, errors, cdp };
}

async function newGame(P, size, { hour = 12 } = {}) {
  const { page, cdp } = P;
  if (cdp && size.throttle) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  // A second new game in the same page reloads it (game.newGame): back to the title first.
  if (await page.evaluate(() => !!window.__game?.map)) {
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 60000 });
  }
  await page.evaluate(() => window.__game.newGame());
  await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 60000 });
  await wait(600);
  await page.evaluate((hour) => {
    const g = window.__game;
    try {
      g.story?.skip?.();
    } catch {
      /* no story */
    }
    g.clock?.skipTo?.(hour);
    const c = g.ui?.coach;
    if (c) {
      c.done = new Proxy({}, { get: () => true });
      c.stop?.();
    }
    g.flags.talkHintShown = true;
    g.flags.finisherWarned = true;
    g.ui?.closeAll?.();
    g.ui?.toasts?.clear?.();
  }, hour);
  await wait(400);
  if (cdp && size.throttle) await cdp.send('Emulation.setCPUThrottlingRate', { rate: size.throttle });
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

// A clear spot near a place: open ground with no object (door, bench, tree, well…) within
// `r` tiles, so a phone's round button says Talk; `east` more tiles clear to walk east.
async function clearSpot(page, locId, { r = 2, east = 0 } = {}) {
  return page.evaluate(
    ({ locId, r, east }) => {
      const g = window.__game;
      const c = g.locations.get(locId).center;
      const ctx = Math.floor(c.x / 16);
      const cty = Math.floor(c.y / 16);
      const empty = (tx, ty) => !g.isBlockedTile(tx, ty, g.player) && !(g.objects.objectsAt?.(tx, ty) || []).length;
      for (let d = 0; d < 20; d++) {
        for (let dy = -d; dy <= d; dy++) {
          for (let dx = -d; dx <= d; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
            const tx = ctx + dx;
            const ty = cty + dy;
            let ok = true;
            for (let y = -r; y <= r && ok; y++) for (let x = -r; x <= r + east && ok; x++) if (!empty(tx + x, ty + y)) ok = false;
            if (ok) return { x: tx * 16 + 8, y: ty * 16 + 8 };
          }
        }
      }
      return { x: c.x, y: c.y };
    },
    { locId, r, east },
  );
}

async function tapAt(page, size, x, y) {
  if (size.phone) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await wait(size.throttle ? 700 : 300);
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
  if (!r) return null;
  await tapAt(page, size, r.x + r.w / 2, r.y + r.h / 2);
  return r;
}

const shot = (page, size, name) => page.screenshot({ path: `${OUT}/${size.name}-${name}.png` });
const top = (page) => page.evaluate(() => window.__game.ui.top()?.id || null);

async function closeTop(page, size) {
  if (!size.phone) await page.keyboard.press('Escape');
  else await tap(page, size, '.panel .panel-close');
  await wait(300);
}

// A drawn face: the game's own <img class="px-face"> (an SVG data URL), loaded, with its label.
const faceInfo = (page, sel) =>
  page.evaluate((sel) => {
    for (const img of document.querySelectorAll(sel)) {
      let hidden = false;
      for (let p = img; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none' || getComputedStyle(p).visibility === 'hidden') hidden = true;
      const r = img.getBoundingClientRect();
      if (hidden || !r.width) continue;
      return { tag: img.tagName, drawn: img.classList.contains('px-face') && /^data:image\/svg\+xml/.test(img.src || ''), loaded: img.complete && img.naturalWidth > 0, face: img.dataset.face || null, label: img.getAttribute('aria-label') || img.alt || '', w: Math.round(r.width) };
    }
    return null;
  }, sel);

// The companion's face on the HUD: the card's face on a computer, the portrait's corner on a phone.
const cardFaceSel = (size) => (size.phone ? '.companion-card .mini-mood' : '.companion-card .mood-face');

async function emojiOnPage(page, src) {
  return page.evaluate((src) => {
    const re = new RegExp(src, 'u');
    const t = document.body.innerText + ' ' + [...document.querySelectorAll('[alt],[title],[aria-label]')].map((e) => `${e.getAttribute('alt') || ''} ${e.getAttribute('title') || ''} ${e.getAttribute('aria-label') || ''}`).join(' ');
    return [...new Set([...t].filter((c) => re.test(c)))].slice(0, 8);
  }, src);
}

// Open the chat to someone the way a player does: T on a computer (nearest in front), the
// round button on a phone; then their chip in the To: row if another is picked.
async function chatTo(page, size, id) {
  if (size.phone) await tap(page, size, '.tbtn-interact');
  else {
    await page.keyboard.press('KeyT');
    await wait(400);
  }
  await page.waitForFunction(() => window.__game.ui.chat.isOpen(), null, { timeout: 5000 }).catch(() => {});
  if ((await page.evaluate(() => window.__game.ui.chat.target)) !== id) await tap(page, size, `.chat-to-chip[data-id="${id}"]`);
  await wait(300);
  return page.evaluate(() => ({ open: window.__game.ui.chat.isOpen(), target: window.__game.ui.chat.target }));
}

async function say(page, size, text) {
  // The chat slides in: tap the field once it is there, and type only once it has the focus
  // (a slow phone can take a moment; a key typed with no focus is a game key).
  const focused = () => page.evaluate(() => document.activeElement?.classList?.contains('chat-field'));
  for (let i = 0; i < 4 && !(await focused()); i++) {
    await wait(size.throttle ? 500 : 200);
    if (size.phone) await tap(page, size, '.chat-field');
    else await page.click('.chat-field');
  }
  if (!(await focused())) return false;
  await page.keyboard.type(text, { delay: 8 });
  if (size.phone) await tap(page, size, '.chat-send');
  else await page.keyboard.press('Enter');
  await wait(size.throttle ? 900 : 400);
}

// ------------------------------------------------------------------ faces (A2)

async function faces(size, P) {
  const { page } = P;
  await newGame(P, size);
  const spot = await clearSpot(page, 'town_square', { r: 3 });
  await page.evaluate((spot) => {
    const g = window.__game;
    // In the open square, nothing within three tiles (beside a door or a bench the phone's round
    // button opens the door or sits instead of talking).
    g.player.x = spot.x;
    g.player.y = spot.y;
    const L = g.companion;
    L.x = g.player.x + 24;
    L.y = g.player.y;
    g.player.faceToward(L.x, L.y);
    g.camera.snap?.();
  }, spot);
  await wait(800);
  const card = await faceInfo(page, cardFaceSel(size));
  check(`[${size.name}] faces: the companion card's face is drawn by the game (no emoji), labelled`, card?.drawn && card.loaded && /^Mood: /.test(card.label), JSON.stringify(card));
  // Every mood the minds name: the card's face turns, and each face loads.
  const moods = ['novelty', 'threat', 'loss', 'cruelty', 'kindness', 'gift_loved', 'praise', 'insult', 'alarm', 'shock', 'horror', 'level_up', 'failure', 'rest', 'betrayal'];
  const seen = {};
  const broken = [];
  for (const m of moods) {
    await page.evaluate((m) => {
      const L = window.__game.companion;
      // Each mood from a quiet heart: back to her baseline, nothing hard lately, no tint.
      const a = L.mind.affect;
      for (const e in a.values) a.values[e] = a.baseline[e];
      a.hardAt = -Infinity;
      a.tint = {};
      a.tintMood = null;
      L.mind.appraise(m, 1.4);
    }, m);
    // The card's face follows on the HUD's own beat (twice a second): read it after a full beat.
    await wait(size.throttle ? 1800 : 1100);
    const f = await faceInfo(page, cardFaceSel(size));
    seen[m] = f?.face;
    if (!f?.drawn || !f.loaded) broken.push(`${m}:${JSON.stringify(f)}`);
  }
  const kinds = new Set(Object.values(seen).filter(Boolean));
  check(`[${size.name}] faces: every mood turns the card's face, each drawn and loaded (${kinds.size} kinds)`, !broken.length && kinds.size >= 8, JSON.stringify(seen) + (broken.length ? ` broken ${broken.join(' ')}` : ''));
  check(`[${size.name}] faces: alarm, shock and horror are never a bright face`, !BRIGHT.includes(seen.alarm) && !BRIGHT.includes(seen.shock) && !BRIGHT.includes(seen.horror), JSON.stringify({ alarm: seen.alarm, shock: seen.shock, horror: seen.horror }));
  await shot(page, size, 'faces-card');
  // The chat's header.
  const c = await chatTo(page, size, 'lyra');
  await wait(500);
  const head = await faceInfo(page, '.chat img.px-face');
  await shot(page, size, 'faces-chat');
  check(`[${size.name}] faces: the chat's header shows her drawn face`, c.open && head?.drawn && head.loaded, JSON.stringify({ c, head }));
  check(`[${size.name}] faces: no emoji on the page with the chat open`, !(await emojiOnPage(page, EMOJI.source)).length, (await emojiOnPage(page, EMOJI.source)).join(' '));
  if (size.phone) await tap(page, size, '.chat .chat-close, .chat [title^="Close"]');
  else await page.keyboard.press('Escape');
  await wait(400);
  await page.evaluate(() => window.__game.ui.chat.close?.());
  // The Mind panel (Tab on a computer opens People; her Mind is a page of it).
  await page.evaluate(() => window.__game.ui.openMind?.('now'));
  await wait(700);
  const mind = await faceInfo(page, '.hero-mood img.px-face');
  await shot(page, size, 'faces-mind');
  check(`[${size.name}] faces: the Mind panel shows her drawn face`, mind?.drawn && mind.loaded, JSON.stringify(mind));
  check(`[${size.name}] faces: no emoji in the Mind panel`, !(await emojiOnPage(page, EMOJI.source)).length);
  await closeTop(page, size);
}

// ------------------------------------------------------------------ knows (A2)

// Garrick downed beside the player; the player holds the sword over him (the finisher), the
// killing scene plays. `lyraAt`: tiles from the player (2: she watches; 70: she waits far off,
// told to stay there, out of sight and hearing). Her card's face is read through it all.
async function finishGarrick(P, size, lyraAt) {
  const { page } = P;
  await newGame(P, size);
  const setup = await page.evaluate((lyraAt) => {
    const g = window.__game;
    const Pl = g.player;
    Pl.x = 88 * 16;
    Pl.y = 98 * 16;
    const L = g.companion;
    L.x = Pl.x - lyraAt * 16;
    L.y = Pl.y + (lyraAt > 10 ? -lyraAt * 8 : 0);
    if (lyraAt > 10) L.behavior?.setDirective?.({ type: 'stay', x: L.x, y: L.y }, { quiet: true });
    // A calm, bright moment first (something new caught her eye).
    L.mind.appraise('novelty', 1.2);
    const v = g.entities.get('garrick');
    v.think = () => {
      v.moveIntent.x = 0;
      v.moveIntent.y = 0;
    };
    v.walker?.stop?.();
    v.x = Pl.x + 14;
    v.y = Pl.y;
    v.hp = 1;
    v.invuln = 0;
    g.combat.damage(Pl, v, 999, { exact: true, crit: false });
    const fall = g.survival?.falls?.get?.(v);
    if (fall) fall.crawled = 1e9;
    Pl.faceToward(v.x, v.y);
    g.camera.snap?.();
    // Her card's face, every 200 ms from now on.
    window.__faces = [];
    const t0 = performance.now();
    window.__faceIv = setInterval(() => {
      const img = [...document.querySelectorAll('.companion-card .mood-face, .companion-card .mini-mood')].find((i) => i.closest('.companion-wrap') && !i.closest('.companion-wrap').hidden);
      window.__faces.push([Math.round(performance.now() - t0), img?.dataset.face || null]);
    }, 200);
    return { downed: !!v.downed, lyraD: Math.round(Math.hypot(L.x - Pl.x, L.y - Pl.y) / 16) };
  }, lyraAt);
  await wait(500);
  const before = await faceInfo(page, cardFaceSel(size));
  const holdAt = await page.evaluate(() => window.__faces.length * 200);
  // Hold the sword: J on a computer, the sword button on a phone.
  if (size.phone) {
    const r = await rectOf(page, '.tbtn-attack');
    const cdp = await P.context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + r.w / 2, y: r.y + r.h / 2, id: 3 }] });
    await wait(size.throttle ? 2600 : 1900);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.keyboard.down('KeyJ');
    await wait(1900);
    await page.keyboard.up('KeyJ');
  }
  await wait(4500);
  const dead = await page.evaluate(() => !!window.__game.murder.dead.garrick);
  const after = await faceInfo(page, cardFaceSel(size));
  const faces = await page.evaluate(() => {
    clearInterval(window.__faceIv);
    return window.__faces;
  });
  const knew = await page.evaluate(() => {
    const L = window.__game.companion;
    return { companionship: L.mind?.companionship || null, toasts: (window.__game.ui.toasts?.history || []).map((x) => x.text).filter((t) => /Lyra|Garrick/.test(t)).slice(-4) };
  });
  return { setup, before, after, dead, faces, holdAt, knew };
}

async function knows(size, P) {
  const { page } = P;
  const near = await finishGarrick(P, size, 2);
  await shot(page, size, 'knows-near');
  check(`[${size.name}] knows: Garrick finished two tiles from Lyra`, near.setup.downed && near.dead, JSON.stringify(near.setup));
  // From a second after the hold began (she sees the sword held over him) to when her card goes
  // (she may cut you off for it: Lyra lives for herself), her face is never a bright one, and a
  // hard one shows.
  const during = near.faces.filter(([t, f]) => t >= near.holdAt + 1000 && f);
  const kinds = [...new Set(during.map(([, f]) => f))];
  // She may cut you off at the blow itself, before the finisher: then her card is gone at once.
  const cutOff = near.knew.companionship === 'gone' || near.knew.companionship === 'left';
  check(`[${size.name}] knows: her card never shows a bright face through the killing she sees (or she cuts you off and the card goes)`, !kinds.some((k) => BRIGHT.includes(k)) && (kinds.some((k) => HARD.includes(k)) || (cutOff && !near.after)), `${near.before?.face ?? '(card gone)'} → ${kinds.join(', ') || '(no card)'} (${near.knew.companionship}; ${near.knew.toasts.join(' / ')})`);
  // Her face in the chat's header (she still hears you near her; the chat never locks).
  await page.evaluate(() => {
    const c = window.__game.ui.chat;
    c.selectTarget('lyra', { from: 'chip' });
    c.open(false);
  });
  await wait(700);
  const chatFace = await faceInfo(page, '.chat img.px-face');
  await shot(page, size, 'knows-near-chat');
  check(`[${size.name}] knows: her face in the chat's header is a hard one`, chatFace?.drawn && HARD.includes(chatFace.face), JSON.stringify(chatFace));
  await page.evaluate(() => window.__game.ui.chat.close?.());
  await page.evaluate(() => window.__game.ui.openMind?.('now'));
  await wait(700);
  const mind = await faceInfo(page, '.hero-mood img.px-face');
  await shot(page, size, 'knows-near-mind');
  check(`[${size.name}] knows: after it, the Mind panel's face is a hard one too`, mind?.drawn && HARD.includes(mind.face), JSON.stringify(mind));
  await closeTop(page, size);
  const far = await finishGarrick(P, size, 70);
  await shot(page, size, 'knows-far');
  const farKinds = [...new Set(far.faces.map(([, f]) => f).filter(Boolean))];
  check(`[${size.name}] knows: the same killing far out of her sight and hearing leaves her face alone (and she still walks with you)`, far.dead && far.after && !farKinds.some((k) => ['shocked', 'horrified', 'terrified', 'alarmed', 'afraid'].includes(k)) && far.knew.companionship !== 'gone', `${far.before?.face} → ${farKinds.join(', ')}; Lyra ${far.setup.lyraD} tiles off, ${far.knew.companionship}; ${far.knew.toasts.join(' / ')}`);
}

// ------------------------------------------------------------------ gap (A4)

async function gap(size, P) {
  const { page } = P;
  await newGame(P, size);
  const spot = await clearSpot(page, 'town_square', { r: 2, east: 10 });
  await page.evaluate((spot) => {
    const g = window.__game;
    const Pl = g.player;
    Pl.x = spot.x;
    Pl.y = spot.y;
    const bram = g.entities.get('bram');
    bram.x = Pl.x + 40;
    bram.y = Pl.y;
    bram.walker?.stop?.();
    // Lyra off to one side, so T and the round button find Bram.
    const L = g.companion;
    L.x = Pl.x - 200;
    L.y = Pl.y - 120;
    L.update = () => {};
    Pl.faceToward(bram.x, bram.y);
    g.camera.snap?.();
  }, spot);
  await wait(600);
  const op0 = await page.evaluate(() => Math.round(window.__game.entities.get('bram').opinionOfPlayer));
  const c = await chatTo(page, size, 'bram');
  for (const line of ["hear me and I'll spare you", "I'll break your arm, smith.", 'Cross me and I will burn your forge.']) {
    await say(page, size, line);
    await wait(size.throttle ? 2600 : 1500);
  }
  const op1 = await page.evaluate(() => Math.round(window.__game.entities.get('bram').opinionOfPlayer));
  check(`[${size.name}] gap: threats said to Bram in the chat bring his opinion of you down`, c.target === 'bram' && op1 < op0 - 20, `${op0} → ${op1}`);
  // Low enough to keep a gap (under 15: cold, 4.5 tiles); the threats alone may stop short.
  const set = await page.evaluate(() => {
    const b = window.__game.entities.get('bram');
    if (b.opinionOfPlayer >= 15) b.opinionOfPlayer = 10;
    return Math.round(b.opinionOfPlayer);
  });
  if (size.phone) await tap(page, size, '.chat .chat-close, .chat [title^="Close"]');
  else await page.keyboard.press('Escape');
  await page.evaluate(() => window.__game.ui.chat.close?.());
  // Talking with him lets you to talking distance for a few seconds after (§40.4): wait it out.
  await page.waitForFunction(() => { const g = window.__game; const b = g.entities.get('bram'); return (b.talkingUntil ?? 0) < g.clock.t; }, null, { timeout: 40000 }).catch(() => {});
  await wait(1500);
  // Walk at him for a second and a bit: the arrow key on a computer, the stick on a phone.
  const track = [];
  const sample = async () => track.push(await page.evaluate(() => {
    const g = window.__game;
    const b = g.entities.get('bram');
    return { d: Math.round(Math.hypot(b.x - g.player.x, b.y - g.player.y)), bx: Math.round(b.x), by: Math.round(b.y), px: Math.round(g.player.x) };
  }));
  await sample();
  if (size.phone) {
    const r = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    const x0 = Math.round(r.w * 0.18);
    const y0 = Math.round(r.h * 0.75);
    const cdp = await P.context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i <= 6; i++) {
      await wait(30);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + i * 8, y: y0, id: 1 }] });
    }
    for (let k = 0; k < 3; k++) {
      await wait(400);
      await sample();
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.keyboard.down('ArrowRight');
    for (let k = 0; k < 3; k++) {
      await wait(400);
      await sample();
    }
    await page.keyboard.up('ArrowRight');
  }
  // Stopped: he holds his gap, facing you (pressed longer, he would walk off home: §40.4).
  for (let k = 0; k < 4; k++) {
    await wait(500);
    await sample();
  }
  await shot(page, size, 'gap-walk');
  const minD = Math.min(...track.slice(2).map((s) => s.d));
  const moved = Math.round(Math.hypot(track[track.length - 1].bx - track[0].bx, track[track.length - 1].by - track[0].by));
  const walked = track[track.length - 1].px - track[0].px;
  const endD = track[track.length - 1].d;
  check(`[${size.name}] gap: walking at him, he steps back and keeps his distance (never beside you; about 4 tiles once you stop)`, walked > 24 && moved > 16 && minD >= 1.5 * T && endD >= 3.5 * T, JSON.stringify({ opinion: set, walked, bramMoved: moved, minD, endD, track: track.map((s) => s.d) }));
  // Talk: he hears you and answers from where he stands (talking is never locked).
  const n0 = await page.evaluate(() => (window.__game.village.talks.bram || []).length);
  await page.evaluate(() => {
    const g = window.__game;
    const b = g.entities.get('bram');
    g.player.faceToward(b.x, b.y);
  });
  const c2 = await chatTo(page, size, 'bram');
  // The field as he stands there, before a word (afterwards he may walk off home: §40.4).
  const field = await page.evaluate(() => {
    const f = document.querySelector('.chat-field');
    return { disabled: !!f?.disabled, readOnly: !!f?.readOnly };
  });
  await say(page, size, 'Bram, I am sorry. Can we talk?');
  let rep = null;
  for (let i = 0; i < 24 && !rep; i++) {
    await wait(500);
    rep = await page.evaluate((n0) => {
      const t = window.__game.village.talks.bram || [];
      const last = t[t.length - 1];
      return t.length > n0 && last && !last.pending ? { they: last.they, silent: last.silent } : null;
    }, n0);
  }
  const d = await page.evaluate(() => {
    const g = window.__game;
    const b = g.entities.get('bram');
    return Math.round(Math.hypot(b.x - g.player.x, b.y - g.player.y));
  });
  await shot(page, size, 'gap-talk');
  check(`[${size.name}] gap: the chat to him is open and takes your words (never locked)`, c2.open && c2.target === 'bram' && !field.disabled && !field.readOnly, JSON.stringify({ c2, field }));
  check(`[${size.name}] gap: he answers, or his silence shows, never from beside you (${Math.round(d / T)} tiles)`, !!rep && ((rep.they || []).length > 0 || !!rep.silent) && d >= 2.5 * T, JSON.stringify({ rep, d }));
  if (size.phone) await tap(page, size, '.chat .chat-close, .chat [title^="Close"]');
  else await page.keyboard.press('Escape');
  await page.evaluate(() => window.__game.ui.chat.close?.());
}

// ------------------------------------------------------------------ trees (A5)

// A spot in a wood with two listeners the same distance off: one in the open, one with two
// trees or more (by the hearing rule's own weights) on the straight line between.
async function findWoodSpot(page) {
  return page.evaluate(() => {
    const g = window.__game;
    const W = { tree: 1, berry_bush: 0.5 };
    // The hearing rule's own count (src/ai/hearing.js leavesBetween), ears 6 px above the feet.
    const weight = (x0, y0, x1, y1) => {
      y0 -= 6;
      y1 -= 6;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const d = Math.hypot(dx, dy);
      const n = Math.max(1, Math.ceil(d / 8));
      const t0x = Math.floor(x0 / 16);
      const t0y = Math.floor(y0 / 16);
      const t1x = Math.floor(x1 / 16);
      const t1y = Math.floor(y1 / 16);
      let lx = t0x;
      let ly = t0y;
      let w = 0;
      for (let i = 1; i < n; i++) {
        const tx = Math.floor((x0 + (dx * i) / n) / 16);
        const ty = Math.floor((y0 + (dy * i) / n) / 16);
        if (tx === lx && ty === ly) continue;
        lx = tx;
        ly = ty;
        if ((tx === t0x && ty === t0y) || (tx === t1x && ty === t1y)) continue;
        let here = 0;
        for (const o of g.objects.objectsAt?.(tx, ty) || []) if (W[o.objType] && !o.removed && !o._fall && !o.state?.depleted) here = Math.max(here, W[o.objType]);
        if (!here && g.map.tileAt?.(tx, ty) === 8) here = 0.12;
        w += here;
      }
      return w;
    };
    const free = (x, y) => !g.isBlockedTile(Math.floor(x / 16), Math.floor(y / 16), g.player) && !(g.objects.objectsAt?.(Math.floor(x / 16), Math.floor(y / 16)) || []).length;
    const D = 96; // px: inside the voice's open-air reach (120), a third outside two trees' (77)
    for (let ty = 12; ty < 112; ty++) {
      for (let tx = 8; tx < 152; tx++) {
        const x = tx * 16 + 8;
        const y = ty * 16 + 8;
        // Nothing within a tile of where you stand: on a phone the round button says Talk,
        // not "Chop oak".
        const roomy = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => free(x + dx * 16, y + dy * 16));
        if (!roomy) continue;
        let open = null;
        let wood = null;
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const ex = x + Math.cos(ang) * D;
          const ey = y + Math.sin(ang) * D;
          if (!free(ex, ey)) continue;
          const w = weight(x, y, ex, ey);
          if (!open && w <= 0.5) open = { x: ex, y: ey, w };
          if (!wood && w >= 2) wood = { x: ex, y: ey, w };
        }
        // Close enough that a voice still gets through the trees, muffled (two trees or more).
        let muffle = null;
        for (const D2 of [32, 40, 48, 56, 64, 72]) {
          for (let a = 0; a < 24 && !muffle; a++) {
            const ang = (a / 24) * Math.PI * 2;
            const ex = x + Math.cos(ang) * D2;
            const ey = y + Math.sin(ang) * D2;
            if (!free(ex, ey)) continue;
            const w = weight(x, y, ex, ey);
            if (w >= 2.05 && D2 < 120 * Math.max(0.25, Math.pow(0.8, w)) - 4) muffle = { x: ex, y: ey, w, d: D2 };
          }
        }
        if (open && wood && muffle) return { x, y, open, wood, muffle };
      }
    }
    return null;
  });
}

async function shoutFrom(page, size, spot, ids) {
  await page.evaluate(({ spot, ids }) => {
    const g = window.__game;
    const Pl = g.player;
    Pl.x = spot.x;
    Pl.y = spot.y;
    // Face a way with nothing to use in front (a tree before you, a phone's round button would
    // chop it instead of talking).
    const empty = (tx, ty) => !g.isBlockedTile(tx, ty, Pl) && !(g.objects.objectsAt?.(tx, ty) || []).some((o) => !o.removed);
    const tx0 = Math.floor(Pl.x / 16);
    const ty0 = Math.floor(Pl.y / 16);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const d = dirs.find(([dx, dy]) => empty(tx0 + dx, ty0 + dy) && empty(tx0 + 2 * dx, ty0 + 2 * dy)) || dirs[0];
    Pl.facing = { x: d[0], y: d[1] };
    for (const [id, p] of Object.entries(ids)) {
      const e = id === 'lyra' ? g.companion : g.entities.get(id);
      e.x = p ? p.x : Pl.x + 2000;
      e.y = p ? p.y : Pl.y + 2000;
      e.walker?.stop?.();
      e.think = () => {
        e.moveIntent.x = 0;
        e.moveIntent.y = 0;
      };
      // Lyra out of the way stays there (a companion left far behind would catch up).
      if (id === 'lyra' && !p) e.update = () => {};
    }
    // Everyone else far off, so only the two can hear.
    for (const e of g.entities.all()) {
      if (e === Pl || e === g.companion || ids[e.id] !== undefined || !e.profile) continue;
      if (Math.hypot(e.x - Pl.x, e.y - Pl.y) < 400) {
        e.x = Pl.x + 1600;
        e.y = Pl.y + 1600;
        e.walker?.stop?.();
      }
    }
    g.camera.snap?.();
  }, { spot, ids });
  await wait(500);
  // Everyone: the "Everyone" chip; say it. On a phone the round button says Talk once the
  // HUD has caught up with where you stand.
  let btn = null;
  if (size.phone) {
    for (let i = 0; i < 10; i++) {
      btn = await page.evaluate(() => { const b = document.querySelector('.tbtn-interact'); return b ? { cls: b.className, aria: b.getAttribute('aria-label') } : null; });
      if (btn && /\bidle\b/.test(btn.cls)) break;
      await wait(300);
    }
    if (btn && /\bidle\b/.test(btn.cls)) await tap(page, size, '.tbtn-interact');
    else {
      // The round button names a tree ("Chop oak"): a phone opens the chat from People instead
      // (the companion's portrait, then Talk).
      await tap(page, size, '.companion-card');
      await wait(600);
      await tap(page, size, '.panel-people .people-talk');
    }
  } else await page.keyboard.press('KeyT');
  await page.waitForFunction(() => window.__game.ui.chat.isOpen(), null, { timeout: 4000 }).catch(() => {});
  await wait(500);
  await tap(page, size, '.chat-to-chip[data-id="@near"]');
  await page.evaluate(() => window.__game.ui.chat.selectTarget('@near', { from: 'chip' }));
  const n0 = await page.evaluate(() => (window.__game.ui.chat.threadOf?.('@near') || []).length);
  await say(page, size, 'Is anyone out here?');
  await wait(size.throttle ? 3500 : 2200);
  const rows = await page.evaluate((n0) => (window.__game.ui.chat.threadOf?.('@near') || []).slice(n0).filter((m) => m.from === 'system').map((m) => m.text), n0);
  if (!rows.length) rows.push(`(nothing said; round button: ${JSON.stringify(btn)}; chat open: ${await page.evaluate(() => window.__game.ui.chat.isOpen())})`);
  return rows;
}

async function trees(size, P) {
  const { page } = P;
  await newGame(P, size);
  const spot = await findWoodSpot(page);
  check(`[${size.name}] trees: a spot in a wood with a listener in the open and one behind trees`, !!spot, JSON.stringify(spot));
  if (!spot) return;
  // Wys in the open, Tobias behind the trees, the same distance off.
  let rows = await shoutFrom(page, size, spot, { wys: spot.open, tobias: spot.wood, lyra: null });
  await shot(page, size, 'trees-both');
  const heardLine = rows.find((r) => /heard you\.$/.test(r)) || '';
  check(`[${size.name}] trees: said aloud, the one in the open hears the words, the one behind trees does not`, /Wys/.test(rows.join(' | ')) && !/Tobias/.test(heardLine), rows.join(' | '));
  if (size.phone) await tap(page, size, '.chat .chat-close, .chat [title^="Close"]');
  else await page.keyboard.press('Escape');
  await page.evaluate(() => window.__game.ui.chat.close?.());
  // Only Tobias, behind the trees: the chat speaks of trees, not walls.
  rows = await shoutFrom(page, size, spot, { wys: null, tobias: spot.muffle, lyra: null });
  await shot(page, size, 'trees-only');
  check(`[${size.name}] trees: when only someone behind trees hears, the chat says so without walls`, rows.length && !rows.some((r) => /wall/i.test(r)) && rows.some((r) => /tree|wood|somewhere/i.test(r)), rows.join(' | '));
  if (size.phone) await tap(page, size, '.chat .chat-close, .chat [title^="Close"]');
  else await page.keyboard.press('Escape');
  await page.evaluate(() => window.__game.ui.chat.close?.());
}

// ------------------------------------------------------------------ people (A12)

async function people(size, P) {
  const { page } = P;
  for (const how of ['left', 'gone', 'dead']) {
    await newGame(P, size);
    await page.evaluate((how) => {
      const g = window.__game;
      const L = g.companion;
      const a = L.mind.autonomy;
      const Pl = g.player;
      const sq = g.locations.get('town_square').center;
      Pl.x = sq.x;
      Pl.y = sq.y + 24;
      if (how === 'left') a.setCompanionship('left', '', { cause: 'worth_left', vars: { why: 'You frighten me.' }, lineKey: 'to_left_worth', noParting: true });
      else if (how === 'gone') a.setCompanionship('gone', 'You hurt me.', { cause: 'violence', goneReason: 'violence', lineKey: 'to_gone_violence', noParting: true });
      else {
        // Out of everyone's sight (a killing seen in the square would set the village against
        // you, and Bram would rightly refuse): far up in the Whisperwood, then back.
        const far = { x: 20 * 16, y: 22 * 16 };
        Pl.x = far.x;
        Pl.y = far.y;
        L.x = far.x + 14;
        L.y = far.y;
        L.downed = true;
        g.murder.kill(L, g.player);
        Pl.x = sq.x;
        Pl.y = sq.y + 24;
      }
      const bram = g.entities.get('bram');
      bram.opinionOfPlayer = 75;
      bram.x = Pl.x + 30;
      bram.y = Pl.y;
      bram.walker?.stop?.();
      const pip = g.entities.get('pip');
      pip.x = Pl.x - 30;
      pip.y = Pl.y;
      pip.walker?.stop?.();
      g.ui.closeAll?.();
      g.camera.snap?.();
    }, how);
    await wait(size.throttle ? 4500 : 2500);
    await page.evaluate(() => window.__game.ui.closeAll?.());
    await wait(300);
    const empty = await page.evaluate(() => {
      const c = document.querySelector('.companion-empty');
      const r = c?.getBoundingClientRect();
      return c && c.offsetParent ? { text: c.innerText.replace(/\s+/g, ' ').trim(), aria: c.getAttribute('aria-label') || '', w: Math.round(r.width), h: Math.round(r.height) } : null;
    });
    await shot(page, size, `people-${how}-hud`);
    // A phone folds the card to its portrait: the empty frame, 44 px, named for screen readers.
    check(`[${size.name}] people (${how}): the HUD keeps an empty slot, "Walking alone"`, empty && /Walking alone/.test(size.phone ? empty.aria : empty.text) && empty.h >= 44 && empty.w >= 44, JSON.stringify(empty));
    if (!size.phone) check(`[${size.name}] people (${how}): its hint speaks the computer's language (click or Tab, not tap)`, empty && /Click \(or Tab\) to ask/.test(empty.text), empty?.text);
    // The slot opens People at "Who walks with you".
    if (size.phone) await tap(page, size, '.companion-empty');
    else await page.mouse.click(...(await (async () => { const r = await rectOf(page, '.companion-empty'); return [r.x + r.w / 2, r.y + r.h / 2]; })()));
    await wait(800);
    const pp = await page.evaluate(() => {
      const panel = document.querySelector('.panel-people');
      const asks = [...(panel?.querySelectorAll('.people-ask-one') || [])].filter((b) => b.offsetParent).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), h: Math.round(r.height) }; });
      const close = panel?.querySelector('.panel-close')?.getBoundingClientRect();
      return { top: window.__game.ui.top()?.id || null, asks, text: panel?.innerText || '', close: close ? { w: Math.round(close.width), h: Math.round(close.height) } : null };
    });
    await shot(page, size, `people-${how}-panel`);
    const askNames = pp.asks.map((a) => a.t);
    check(`[${size.name}] people (${how}): the slot opens People at "Who walks with you"`, pp.top === 'people' && /Who walks with you/i.test(pp.text), pp.top);
    check(`[${size.name}] people (${how}): Ask buttons for grown people, 44 px; never a child`, askNames.includes('Ask Bram') && !askNames.some((t) => /Pip|Tansy/.test(t)) && pp.asks.every((a) => a.h >= 44), askNames.join(', ') + ' ' + JSON.stringify(pp.asks.map((a) => a.h)));
    check(`[${size.name}] people (${how}): Lyra asked again only when she merely left`, how === 'left' ? askNames.some((t) => /Lyra/.test(t)) : !askNames.some((t) => /Lyra/.test(t)), askNames.join(', '));
    check(`[${size.name}] people (${how}): People closes with a 44 px ✕`, pp.close && pp.close.w >= 44 && pp.close.h >= 44, JSON.stringify(pp.close));
    // Ask Bram along.
    const asked = await tapText(page, size, '.panel-people .people-ask-one', /^Ask Bram$/);
    await wait(size.throttle ? 2500 : 1200);
    const holder = await page.evaluate(() => window.__game.party?.holder?.id || null);
    await page.evaluate(() => window.__game.ui.closeAll?.());
    await wait(size.throttle ? 1500 : 700);
    const card = await page.evaluate(() => {
      const c = document.querySelector('.companion-wrap:not(.companion-empty-wrap) .companion-card');
      return c && c.offsetParent ? c.querySelector('.card-name')?.textContent || '(no name)' : null;
    });
    const face = await faceInfo(page, cardFaceSel(size));
    await shot(page, size, `people-${how}-bram`);
    check(`[${size.name}] people (${how}): Ask Bram, and he walks with you, his own drawn face on the card`, !!asked && holder === 'bram' && /Bram/.test(card || '') && face?.drawn && face.loaded, JSON.stringify({ holder, card, face }));
    if (how === 'left') {
      // Chips: Pip (a child) is never asked; Bram (with you now) can be sent home.
      // The chat turns only to someone in earshot (else it keeps the last one's chips): Pip
      // and Bram are brought beside you, and the chips are read only when the chat is theirs.
      const chipsOf = async (id) => {
        const target = await page.evaluate((id) => {
          const g = window.__game;
          const e = g.entities.get(id);
          if (e) {
            e.x = g.player.x + (id === 'pip' ? -2 : 2);
            e.y = g.player.y + 1;
          }
          g.ui.chat.selectTarget(id, { from: 'chip' });
          g.ui.chat.open(false);
          return { to: g.ui.chat.target, why: e ? { absent: !!e.absent, dead: !!(e.dead || e.removed), down: !!e.downed, carried: !!e.carriedBy, d: Math.round(Math.hypot(e.x - g.player.x, e.y - g.player.y)), state: g.state } : 'none' };
        }, id);
        await wait(600);
        const chips = await page.evaluate(() => [...document.querySelectorAll('.chat-chips .chip')].map((b) => b.textContent.trim()));
        return { target: target.to, why: target.why, chips };
      };
      const pip = await chipsOf('pip');
      check(`[${size.name}] people: Pip's chat never offers "Will you travel with me?"`, pip.target === 'pip' && pip.chips.length && !pip.chips.includes('Will you travel with me?'), `to ${pip.target} ${pip.target === 'pip' ? '' : JSON.stringify(pip.why)}: ${pip.chips.join(' | ')}`);
      const bram = await chipsOf('bram');
      check(`[${size.name}] people: the one with you can be sent home from his chat`, bram.target === 'bram' && bram.chips.includes('You can go home now. Thank you.'), `to ${bram.target}: ${bram.chips.join(' | ')}`);
      await page.evaluate(() => window.__game.ui.chat.close?.());
    }
  }
}

// ------------------------------------------------------------------ run

const SECTIONS = { faces, knows, gap, trees, people };
for (const size of SIZES) {
  for (const name of ONLY) {
    const P = await open(size);
    try {
      await SECTIONS[name](size, P);
    } catch (e) {
      check(`[${size.name}] ${name}: ran without a crash`, false, e.stack?.split('\n').slice(0, 3).join(' | '));
      await shot(P.page, size, `${name}-crash`).catch(() => {});
    }
    check(`[${size.name}] ${name}: no page errors`, !P.errors.length, P.errors.slice(0, 3).join(' | '));
    await P.context.close();
  }
}

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\npeople_check: ${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  for (const f of failed) console.log(`  FAIL ${f.name}`);
  process.exit(1);
}
