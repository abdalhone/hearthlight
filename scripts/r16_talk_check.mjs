// Round 16, the talk builder's check (DESIGN §41.3), played in the built game the way the
// author plays: a computer (1280x720, keys and the mouse), a phone held sideways (844x390 at 4x
// CPU, and the small 667x375) and upright (390x844), with real taps and keys.
//
//   npm run build && node scripts/r16_talk_check.mjs [--only offline,key,sample,nosample,tempter,hang]
//                                                    [--sizes desk,land,small,port] [--root DIR]
//
// No real call to Claude is made. Two stand-ins answer the way Anthropic's documentation says:
//   - api.anthropic.com (the player's own key): the Models API lists made-up models of the
//     game's own family, newest first; a forced tool_choice is a 400 (as on the newest
//     models); effort, structured output and fallbacks only where a model lists them
//     (tests/standin_claude_api.mjs decides every 400). The Anthropic library is the one the
//     game imports, bundled locally (SDK_DIR, see below), served for its CDN address.
//   - claude.ai's window.claude, with sample and without it.
//
//   offline:  no Claude at all (a copy on your computer, no key). The author's msg9 lines:
//             "hear me and I'll spare you" to Lyra (her own answer, not "I'll think about that")
//             and to Bram (a threat), "What is your name?" and "Where is the smithy?" to Bram;
//             the offline mark in the header and on the first reply, its tap opening Settings →
//             Minds, whose key panel says the key is kept for this address only; said aloud
//             beside Lyra: she answers and nobody says "Nobody answers".
//   key:      your own key with settings an older version saved (no marker, a model saved
//             then): Lyra and Bram answer through Claude; no forced tool; the newest model of
//             the family; no offline mark.
//   sample:   on claude.ai with sample: Lyra and Bram answer through Claude; no offline mark.
//   nosample: on claude.ai, sample withheld: the offline mark, and why.
//   tempter:  at the ruins gate at night: his choices are chips; "yes" makes him ask now or
//             after; a tap on "After, when it is quiet." seals the pact (offline; on the
//             computer also with claude.ai's sample, whose answer says "accepts").
//   hang:     your key, and the API never answers: Lyra falls back to her offline mind with
//             the notice within the key's 90 s limit (DESIGN §41.7).
//
// --root plays another checkout's build with this script (the unfixed base, for the bug's
// pictures). Screenshots at deviceScaleFactor 1 into $OUT (default screenshots/r16_talk).
// Exit 1 on a failed check or a page error.
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { documentedError, FALLBACK } from '../tests/standin_claude_api.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const ROOT = opt('--root') ? path.resolve(opt('--root')) : HERE;
const ONLY = opt('--only')?.split(',') || ['offline', 'key', 'sample', 'nosample', 'tempter', 'hang'];
const SIZES_WANT = opt('--sizes')?.split(',') || ['desk', 'land', 'small', 'port'];
const OUT = process.env.OUT || opt('--out') || path.join(HERE, 'screenshots/r16_talk');
// The Anthropic library for the stand-in (no CDN here): a local browser bundle of each
// version a build may import, as SDK_DIR/sdk-<version>.browser.mjs.
const SDK_DIR = process.env.SDK_DIR || '/tmp/claude-0/-home-user/931d7381-cd1e-5612-a738-115b30cf8860/scratchpad/r16-talk/sdk';
const SDK_ALT = '/tmp/claude-0/-home-user/931d7381-cd1e-5612-a738-115b30cf8860/scratchpad/scan-safety';
await mkdir(OUT, { recursive: true });

const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { startServer } = await import(pathToFileURL(path.join(ROOT, 'scripts/serve.mjs')).href);
const { DEFAULT_SETTINGS } = await import(pathToFileURL(path.join(HERE, 'src/core/settings.js')).href);

const SIZES = [
  { name: 'desk', w: 1280, h: 720, phone: false },
  { name: 'land', w: 844, h: 390, phone: true, throttle: 4 },
  { name: 'small', w: 667, h: 375, phone: true },
  { name: 'port', w: 390, h: 844, phone: true },
].filter((s) => SIZES_WANT.includes(s.name));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ''}`);
  return !!ok;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Made-up models of the game's own family (the default up to its first digit), newest first.
const FAM = (/^[^0-9]*/.exec(DEFAULT_SETTINGS.apiModel) || [''])[0];
const lvl = (on) => ({ supported: on });
const CAPS = { structured_outputs: lvl(true), effort: { supported: true, low: lvl(true), medium: lvl(true), high: lvl(true), max: lvl(true) }, thinking: { supported: true, types: { adaptive: lvl(true) } } };
const MODELS = [
  { id: 'standin-otherfamily-1', capabilities: CAPS },
  { id: `${FAM}standin-newest`, capabilities: CAPS, allowed_fallback_models: [`${FAM}standin-older`] },
  { id: `${FAM}standin-older`, capabilities: CAPS, forcedTools: true },
];
const FAKE_KEY = 'standin-key-check-00000000000000';

// One answer object every schema of the game can read (Lyra's, a villager's, the aloud batch,
// the tempter's); `who` names the path in the words so the check can see who answered.
function claudeAnswer(prompt, who) {
  const p = String(prompt || '');
  const n = (claudeAnswer.n = (claudeAnswer.n || 0) + 1);
  const said = (/They say now: "([^"]*)"/.exec(p) || [])[1] || '';
  const tempter = /Isembard/.test(p) && /They say now:/.test(p);
  let accepts = null;
  let say = `${who} answers (${n}).`;
  if (tempter) {
    const open = /Nothing is decided yet/.test(p);
    if (open && /\byes\b/i.test(said)) {
      accepts = 'yes';
      say = `${who}: Then choose, my friend: now, or after?`;
    } else if (/did not say when/.test(p)) {
      say = `${who}: Good. Now, on your word, or after, when it is quiet?`;
    } else if (open && /\bafter\b/i.test(said)) {
      accepts = 'after';
      say = `${who}: After, then. Go gently.`;
    } else say = `${who}: Hm. (${n})`;
  }
  return { thought: 'x', say, emotion: { name: 'calm', intensity: 0.2 }, actions: [], memories: [], relationships: [], goal: null, silent: null, action: null, act: null, mood: 'warm', opinion_delta: 0, learned: [], rumor_told: null, rumor: null, name: null, memory: null, asked: null, commit: null, accepts, replies: [], used_memories: [] };
}

const server = await startServer(0);
const url = `http://localhost:${server.address().port}/dist/index.html`;
const browser = await chromium.launch();
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' };

async function sdkBody(version) {
  for (const f of [path.join(SDK_DIR, `sdk-${version}.browser.mjs`), path.join(SDK_ALT, `sdk-${version}.browser.mjs`)]) if (existsSync(f)) return readFile(f, 'utf8');
  return null;
}

// mode: 'offline' | 'key' | 'sample' | 'nosample' | 'hang'
async function open(size, mode, { settings = null } = {}) {
  const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, isMobile: size.phone, hasTouch: size.phone, userAgent: size.phone ? UA : undefined });
  const page = await context.newPage();
  const errors = [];
  const api = { messages: [], lists: [] };
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|net::ERR|Failed to load resource/.test(m.text())) errors.push(`console.error: ${m.text()}`);
  });
  await page.route(/\/voice\/.+\.mp3$/, (r) => r.abort());
  // The library, from its CDN address.
  await page.route(/cdn\.jsdelivr\.net\/npm\/@anthropic-ai\/sdk@([0-9.]+)\/\+esm/, async (r) => {
    const v = /sdk@([0-9.]+)/.exec(r.request().url())[1];
    const body = await sdkBody(v);
    if (!body) return r.fulfill({ status: 404, body: 'no local bundle' });
    return r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body });
  });
  const hung = [];
  await page.route(/api\.anthropic\.com/, async (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const json = (status, obj) => r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(obj) });
    const u = new URL(req.url());
    const beta = String(req.headers()['anthropic-beta'] || '');
    if (u.pathname.startsWith('/v1/models')) {
      api.lists.push({ beta });
      return json(200, { data: MODELS.map((m) => ({ type: 'model', id: m.id, display_name: m.id, created_at: '2026-01-01T00:00:00Z', capabilities: m.capabilities, ...(beta.includes(FALLBACK) && m.allowed_fallback_models ? { allowed_fallback_models: m.allowed_fallback_models } : {}) })), has_more: false });
    }
    let body = {};
    try {
      body = JSON.parse(req.postData() || '{}');
    } catch {
      body = {};
    }
    const betas = beta ? beta.split(',').map((s) => s.trim()).filter(Boolean) : [];
    api.messages.push({ t: Date.now(), model: body.model, tool_choice: body.tool_choice || null, tools: !!body.tools, output_config: body.output_config || null, betas, retry: req.headers()['x-stainless-retry-count'] });
    if (mode === 'hang') {
      hung.push(r);
      return undefined;
    }
    const err = documentedError(body, { model: MODELS.find((m) => m.id === body.model), betas, betaEnabled: true });
    if (err) return json(err.status, err.error);
    const text = JSON.stringify(claudeAnswer(`${JSON.stringify(body.system)}\n${body.messages?.[0]?.content || ''}`, 'CLAUDE-KEY'));
    return json(200, { id: 'msg_standin', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } });
  });
  // claude.ai: window.claude, with or without sample.
  if (mode === 'sample' || mode === 'nosample') {
    await page.exposeFunction('__standinSample', (prompt) => JSON.stringify(claudeAnswer(prompt, 'CLAUDE-AI')));
    await page.addInitScript((withSample) => {
      const sample = Object.assign(async (prompt) => ({ text: await window.__standinSample(prompt) }), {
        json: async (prompt) => JSON.parse(await window.__standinSample(prompt)),
        limits: async () => ({ tools: null }),
      });
      window.claude = { use: async (name) => (name === 'sample' ? (withSample ? sample : null) : null) };
    }, mode === 'sample');
  }
  const store = {};
  if (mode === 'key' || mode === 'hang') store['hearthlight.apikey.v1'] = FAKE_KEY;
  if (settings) store['hearthlight.settings.v1'] = JSON.stringify(settings);
  if (Object.keys(store).length) await page.addInitScript((s) => { if (!sessionStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('__seeded', '1'); } }, store);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 90000 });
  await page.evaluate(() => window.__game.newGame());
  await page.waitForFunction(() => window.__game.state === 'playing' || window.__game.state === 'cutscene', null, { timeout: 90000 });
  await wait(600);
  await quiet(page);
  let cdp = null;
  if (size.throttle) {
    cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: size.throttle });
  }
  return { context, page, errors, api, hung };
}

async function quiet(page, hour = 12) {
  await page.evaluate((hour) => {
    const g = window.__game;
    try {
      g.story?.skip?.();
    } catch {
      /* no story */
    }
    try {
      g.cutscenes?.skip?.();
    } catch {
      /* none */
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
    document.querySelectorAll('.toast').forEach((e) => e.remove());
  }, hour);
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 30000 }).catch(() => {});
  await wait(200);
}

const rectOf = (page, sel) =>
  page.evaluate((sel) => {
    for (const e of document.querySelectorAll(sel)) {
      let hidden = false;
      for (let p = e; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none' || getComputedStyle(p).visibility === 'hidden') hidden = true;
      if (hidden) continue;
      const r = e.getBoundingClientRect();
      if (r.width && r.height && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth) return { x: r.left, y: r.top, w: r.width, h: r.height };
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

// A chip whose words are `text`.
async function tapChip(page, size, text) {
  const i = await page.evaluate((text) => [...document.querySelectorAll('.chat-chips .chip')].findIndex((b) => b.textContent.trim() === text), text);
  if (i < 0) return false;
  await page.evaluate((i) => document.querySelectorAll('.chat-chips .chip')[i].scrollIntoView({ block: 'nearest', inline: 'nearest' }), i);
  await wait(100);
  const r = await page.evaluate((i) => {
    const b = document.querySelectorAll('.chat-chips .chip')[i].getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, i);
  if (size.phone) await page.touchscreen.tap(r.x, r.y);
  else await page.mouse.click(r.x, r.y);
  await wait(size.throttle ? 500 : 250);
  return true;
}

// Stand beside someone (facing them), everyone else held still and away.
async function standBy(page, id, dx = 18) {
  await page.evaluate(
    ({ id, dx }) => {
      const g = window.__game;
      const e = id === 'lyra' ? g.companion : g.entities.get(id);
      const P = g.player;
      P.x = e.x + dx;
      P.y = e.y;
      P.facing = { x: dx > 0 ? -1 : 1, y: 0 };
      e.think = () => {};
      e.moveIntent = { x: 0, y: 0 };
      g.camera?.snap?.();
    },
    { id, dx },
  );
  await wait(200);
}

// Bram at the forge, Lyra a step behind the player; the rest away.
async function scene(page) {
  await page.evaluate(() => {
    const g = window.__game;
    const sq = g.locations.get('town_square')?.center || { x: g.player.x, y: g.player.y };
    const P = g.player;
    P.x = sq.x;
    P.y = sq.y;
    const L = g.companion;
    L.x = P.x - 22;
    L.y = P.y + 4;
    L.moveIntent = { x: 0, y: 0 };
    for (const e of g.entities.all()) {
      if (!e.profile || e === L) continue;
      e.think = () => {};
      e.moveIntent = { x: 0, y: 0 };
      if (e.id === 'bram') {
        e.x = P.x + 26;
        e.y = P.y;
      } else {
        e.x = P.x + 900 + Math.random() * 200;
        e.y = P.y + 600;
      }
    }
    g.camera?.snap?.();
  });
  await wait(200);
}

// Open the chat to someone the way a player does: T (computer), or the Use button facing
// them (phones); then make sure it is addressed to them.
async function talkTo(page, size, id) {
  await standBy(page, id === 'lyra' ? 'lyra' : id, 18);
  if (size.phone) await tap(page, size, '.tbtn-interact');
  else {
    await page.keyboard.press('t');
    await wait(350);
  }
  const ok = await page.evaluate((id) => {
    const c = window.__game.ui.chat;
    if (!c.isOpen?.()) c.open?.();
    const want = id === 'lyra' ? c.target : id;
    if (c.target !== want) c.selectTarget?.(id === 'lyra' ? c.target : id);
    return c.isOpen?.();
  }, id);
  if (id === 'lyra') await page.evaluate(() => window.__game.ui.chat.selectTarget?.(window.__game.ui.chat.target === 'lyra' ? 'lyra' : 'lyra'));
  await wait(250);
  return ok;
}

async function say(page, size, text) {
  await tap(page, size, '.chat-field');
  await page.keyboard.type(text, { delay: 4 });
  await page.keyboard.press('Enter');
}

const rows = (page) => page.evaluate(() => [...document.querySelectorAll('.chat-log .msg')].map((r) => ({ cls: r.className, text: (r.querySelector('.msg-text')?.textContent || r.textContent).trim(), name: r.querySelector('.msg-name')?.textContent || '', mark: !!r.querySelector('.msg-offline') })));
const badge = (page) => page.evaluate(() => {
  const b = document.querySelector('.chat-offline');
  if (!b) return { exists: false, shown: false };
  const r = b.getBoundingClientRect();
  return { exists: true, shown: !b.hidden && r.width > 0 && r.height > 0 && r.right <= innerWidth + 1 && r.left >= -1, title: b.title, w: r.width, h: r.height };
});
const header = (page) => page.evaluate(() => document.querySelector('.chat-head .chat-heading')?.textContent?.trim() || '');

// Wait until the newest row is from them (not the player, not a system note), or `ms` pass.
async function waitAnswer(page, before, { ms = 15000, from = 'msg-lyra|msg-npc' } = {}) {
  const re = new RegExp(from);
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const r = await rows(page);
    const fresh = r.slice(before);
    if (fresh.some((x) => re.test(x.cls) && !/msg-thinking/.test(x.cls))) return { rows: fresh, ms: Date.now() - t0 };
    await wait(250);
  }
  return { rows: (await rows(page)).slice(before), ms: Date.now() - t0, timeout: true };
}

async function shot(page, size, name) {
  await page.screenshot({ path: path.join(OUT, `${size.name}-${name}.png`) });
}

async function closeTop(page, size) {
  if (!size.phone) {
    await page.keyboard.press('Escape');
    await wait(250);
    return;
  }
  if (!(await tap(page, size, '.panel .panel-close, .modal .btn-close, .panel-close'))) await page.evaluate(() => window.__game.ui.closeAll?.());
  await wait(250);
}

// ------------------------------------------------------------------ the items

async function itemOffline(size) {
  const tag = `${size.name} offline`;
  const { context, page, errors } = await open(size, 'offline');
  try {
    await scene(page);
    // Lyra: the author's line.
    await talkTo(page, size, 'lyra');
    let n = (await rows(page)).length;
    await say(page, size, "hear me and I'll spare you");
    let a = await waitAnswer(page, n, { from: 'msg-lyra' });
    const lyra = a.rows.filter((x) => /msg-lyra/.test(x.cls));
    check(`${tag}: Lyra answers the threat in her own voice`, lyra.length && !/think about that/i.test(lyra[0].text), lyra.map((x) => x.text).join(' | '));
    const b = await badge(page);
    check(`${tag}: the header's offline mark is visible`, b.shown, JSON.stringify(b));
    check(`${tag}: the header never says Claude while offline`, !/claude/i.test(await header(page)), await header(page));
    check(`${tag}: her first offline reply carries the mark`, lyra.some((x) => x.mark), lyra.map((x) => `${x.mark ? '[offline] ' : ''}${x.text}`).join(' | '));
    await shot(page, size, 'offline-lyra');
    // Bram: the threat, his name, the way to the smithy.
    await page.evaluate(() => window.__game.ui.chat.selectTarget('bram'));
    await wait(250);
    const answers = [];
    for (const line of ['What is your name?', 'Where is the chapel?', "hear me and I'll spare you"]) {
      n = (await rows(page)).length;
      await say(page, size, line);
      a = await waitAnswer(page, n, { from: 'msg-npc' });
      answers.push(a.rows.filter((x) => /msg-npc/.test(x.cls)).map((x) => x.text).join(' '));
      await wait(400);
    }
    const threat = await page.evaluate(() => {
      const t = window.__game.village.talks?.bram || [];
      return t.slice(-1)[0] || null;
    });
    check(`${tag}: Bram gives his name`, /bram/i.test(answers[0]), answers[0]);
    check(`${tag}: Bram tells the way to the chapel`, /chapel/i.test(answers[1]) && /(north|south|east|west|standing in it)/i.test(answers[1]), answers[1]);
    check(`${tag}: Bram hears the threat (and answers it)`, !!answers[2] || threat?.silent, `${answers[2]} ${JSON.stringify(threat)}`);
    const br = await rows(page);
    check(`${tag}: Bram's first offline reply carries the mark`, br.some((x) => /msg-npc/.test(x.cls) && x.mark), '');
    check(`${tag}: and the header shows it for him too`, (await badge(page)).shown);
    await shot(page, size, 'offline-bram');
    // Said aloud beside Lyra: she answers; nobody says "Nobody answers".
    // "Everyone nearby": its chip in the To: row (a tap or click), as the author does.
    await page.evaluate(() => {
      window.__game.entities.get('bram').x += 2000;
    });
    await wait(300);
    const nearChip = await tap(page, size, '.chat-to-chip.tone-near');
    if (!nearChip) await page.evaluate(() => window.__game.ui.chat.selectTarget('@near'));
    await wait(300);
    n = (await rows(page)).length;
    await say(page, size, "hear me and I'll spare you, Lyra");
    a = await waitAnswer(page, n, { from: 'msg-npc', ms: 12000 });
    await wait(1200);
    const aloud = (await rows(page)).slice(n);
    check(`${tag}: aloud beside Lyra, she answers`, aloud.some((x) => /msg-npc/.test(x.cls) && /lyra/i.test(x.name)), aloud.map((x) => `${x.name}: ${x.text}`).join(' | '));
    check(`${tag}: and nobody says "Nobody answers"`, !aloud.some((x) => /nobody answers/i.test(x.text)), aloud.map((x) => x.text).join(' | '));
    await shot(page, size, 'aloud');
    // The mark opens Settings → Minds; the key panel says where the key is kept.
    await page.evaluate(() => window.__game.ui.chat.selectTarget('lyra'));
    await wait(250);
    const tapped = await tap(page, size, '.chat-offline');
    await wait(400);
    const minds = await page.evaluate(() => {
      const s = window.__game.ui.settings;
      const d = document.querySelector('.api-key');
      if (d) d.open = true;
      return { open: !!s?.isOpen?.(), tab: s?.tab, key: d?.querySelector('.warning')?.textContent || '', model: d?.querySelector('[data-setting="apiModel"] input')?.placeholder || '' };
    });
    check(`${tag}: a tap on the mark opens Settings → Minds`, tapped && minds.open && minds.tab === 'minds', JSON.stringify(minds));
    check(`${tag}: the key panel says the key is kept for this address only`, /for this address only/i.test(minds.key), minds.key);
    check(`${tag}: the model field defaults to Automatic`, /automatic/i.test(minds.model), minds.model);
    await page.evaluate(() => document.querySelector('.api-key')?.scrollIntoView({ block: 'center' }));
    await wait(200);
    await shot(page, size, 'minds');
    await closeTop(page, size);
    check(`${tag}: no page error`, errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    await context.close();
  }
}

// Settings an older version saved (no round-16 marker): the whole object, a model and all.
// The model saved then is one of today's (Version 12 saved its default, the newest then);
// it refuses a forced tool_choice, as the newest models do.
const OLD_SETTINGS = { ...DEFAULT_SETTINGS, brain: 'apikey', apiModel: MODELS[1].id };

async function itemOnline(size, mode) {
  const tag = `${size.name} ${mode}`;
  const { context, page, errors, api } = await open(size, mode, mode === 'key' ? { settings: OLD_SETTINGS } : {});
  try {
    await page.waitForFunction(() => window.__game.runtime?.resolved !== false, null, { timeout: 10000 }).catch(() => {});
    await wait(500);
    await scene(page);
    await talkTo(page, size, 'lyra');
    let n = (await rows(page)).length;
    await say(page, size, "hear me and I'll spare you");
    let a = await waitAnswer(page, n, { from: 'msg-lyra', ms: 30000 });
    const lyra = a.rows.filter((x) => /msg-lyra/.test(x.cls)).map((x) => x.text).join(' | ');
    const sys = a.rows.filter((x) => /msg-system/.test(x.cls)).map((x) => x.text).join(' | ');
    const who = mode === 'key' ? 'CLAUDE-KEY' : 'CLAUDE-AI';
    if (mode === 'nosample') {
      const b = await badge(page);
      check(`${tag}: claude.ai withholds sample: the offline mark`, b.shown, JSON.stringify(b));
      check(`${tag}: it says why`, /claude\.ai/i.test(b.title || ''), b.title);
      check(`${tag}: the header never says Claude`, !/claude/i.test(await header(page)), await header(page));
      check(`${tag}: her reply carries the mark`, a.rows.some((x) => /msg-lyra/.test(x.cls) && x.mark), lyra);
      await shot(page, size, 'nosample-lyra');
    } else {
      check(`${tag}: Lyra's answer comes from Claude`, lyra.includes(who), `${lyra} || ${sys}`);
      check(`${tag}: no grey "didn't accept" notice`, !/accept|model name|\{/i.test(sys), sys);
      check(`${tag}: no offline mark`, !(await badge(page)).shown);
      await shot(page, size, `${mode}-lyra`);
      await page.evaluate(() => window.__game.ui.chat.selectTarget('bram'));
      await wait(250);
      n = (await rows(page)).length;
      await say(page, size, "hear me and I'll spare you");
      a = await waitAnswer(page, n, { from: 'msg-npc', ms: 30000 });
      const bram = a.rows.filter((x) => /msg-npc/.test(x.cls)).map((x) => x.text).join(' | ');
      check(`${tag}: Bram's answer comes from Claude`, bram.includes(who), bram);
      await shot(page, size, `${mode}-bram`);
      if (mode === 'key') {
        const m = api.messages;
        check(`${tag}: no forced tool_choice in any request`, m.length && m.every((x) => !x.tool_choice && !x.tools), JSON.stringify(m.slice(0, 2)));
        check(`${tag}: automatic: the newest model of the game's family`, m.every((x) => x.model === MODELS[1].id), m.map((x) => x.model).join(','));
        check(`${tag}: structured output, one try each`, m.every((x) => x.output_config?.format?.type === 'json_schema' && !Number(x.retry || 0)), JSON.stringify(m.map((x) => [x.output_config?.format?.type, x.retry])));
        check(`${tag}: the models listed once`, api.lists.length === 1, String(api.lists.length));
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('hearthlight.settings.v1') || '{}'));
        check(`${tag}: the old saved model went back to automatic`, st.apiModel === 'auto' && st.settingsRev >= 16, JSON.stringify({ apiModel: st.apiModel, rev: st.settingsRev }));
      }
    }
    check(`${tag}: no page error`, errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    await context.close();
  }
}

async function itemTempter(size, mode = 'offline') {
  const tag = `${size.name} tempter${mode === 'sample' ? ' (claude.ai)' : ''}`;
  const { context, page, errors } = await open(size, mode);
  try {
    await page.evaluate(() => {
      const g = window.__game;
      g.flags.bosses = { ...(g.flags.bosses || {}), varek: { defeated: true, shards: {} } };
      g.clock.skipTo(22);
    });
    await page.waitForFunction(() => !!window.__game.villain?.tempter, null, { timeout: 20000 }).catch(() => {});
    const there = await page.evaluate(() => !!window.__game.villain?.tempter);
    if (!check(`${tag}: he waits at the gate at night`, there)) return;
    await page.evaluate(() => {
      const g = window.__game;
      const t = g.villain.tempter;
      g.companion.x = t.x + 300;
      g.companion.y = t.y + 200;
    });
    await talkTo(page, size, 'isembard');
    await page.evaluate(() => window.__game.ui.chat.selectTarget('isembard'));
    await wait(300);
    let n = (await rows(page)).length;
    await say(page, size, 'Who are you?');
    let a = await waitAnswer(page, n, { from: 'msg-npc', ms: 20000 });
    const chips = await page.evaluate(() => [...document.querySelectorAll('.chat-chips .chip')].map((b) => b.textContent.trim()));
    check(`${tag}: his choices are chips`, chips.includes('Teach me now. (a debt)') && chips.includes('Teach me after.') && chips.includes('No.'), chips.join(' | '));
    await shot(page, size, `tempter-chips${mode === 'sample' ? '-ai' : ''}`);
    n = (await rows(page)).length;
    await say(page, size, 'yes');
    a = await waitAnswer(page, n, { from: 'msg-npc', ms: 20000 });
    await wait(500);
    const ask = a.rows.filter((x) => /msg-npc/.test(x.cls)).map((x) => x.text).join(' ');
    const st1 = await page.evaluate(() => ({ pact: window.__game.villain.state.pact, consenting: window.__game.villain.state.consenting }));
    check(`${tag}: "yes" is consent: he asks now or after`, /now|after/i.test(ask) && st1.pact == null && st1.consenting, `${ask} ${JSON.stringify(st1)}`);
    const chips2 = await page.evaluate(() => [...document.querySelectorAll('.chat-chips .chip')].map((b) => b.textContent.trim()));
    check(`${tag}: the chips offer now or after`, chips2.includes('After, when it is quiet.'), chips2.join(' | '));
    await shot(page, size, `tempter-yes${mode === 'sample' ? '-ai' : ''}`);
    const tappedChip = await tapChip(page, size, 'After, when it is quiet.');
    await page.waitForFunction(() => window.__game.villain.state.pact != null, null, { timeout: 20000 }).catch(() => {});
    await wait(600);
    const st2 = await page.evaluate(() => ({ pact: window.__game.villain.state.pact, learned: !!window.__game.unkindle?.learned }));
    check(`${tag}: a tap on "After" seals the pact`, tappedChip && st2.pact === 'after', JSON.stringify(st2));
    await shot(page, size, `tempter-sealed${mode === 'sample' ? '-ai' : ''}`);
    check(`${tag}: no page error`, errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    await context.close();
  }
}

async function itemHang(size) {
  const tag = `${size.name} hang`;
  const { context, page, errors, api, hung } = await open(size, 'hang', { settings: { ...DEFAULT_SETTINGS, brain: 'apikey', apiModel: 'auto', settingsRev: 16 } });
  try {
    await scene(page);
    await talkTo(page, size, 'lyra');
    const n = (await rows(page)).length;
    const t0 = Date.now();
    await say(page, size, 'How are you?');
    const a = await waitAnswer(page, n, { from: 'msg-lyra', ms: 110000 });
    const ms = Date.now() - t0;
    const sys = a.rows.filter((x) => /msg-system/.test(x.cls)).map((x) => x.text).join(' | ');
    // A key's call is given 90 s, the SDK's own retries inside it (DESIGN §41.7), then she answers.
    check(`${tag}: she answers on her own within the limit`, !a.timeout && ms > 85000 && ms < 100000, `${ms} ms`);
    check(`${tag}: the notice says why`, /took too long/.test(sys), sys);
    check(`${tag}: no request outlives the limit (at most the SDK's own retries)`, api.messages.length >= 1 && api.messages.length <= 3, String(api.messages.length));
    check(`${tag}: the offline mark`, (await badge(page)).shown && a.rows.some((x) => x.mark));
    await shot(page, size, 'hang-lyra');
    for (const r of hung) r.abort().catch(() => {});
    check(`${tag}: no page error`, errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    await context.close();
  }
}

try {
  for (const size of SIZES) {
    if (ONLY.includes('offline')) await itemOffline(size);
    if (ONLY.includes('key')) await itemOnline(size, 'key');
    if (ONLY.includes('sample') && (size.name === 'desk' || size.name === 'port' || SIZES.length === 1)) await itemOnline(size, 'sample');
    if (ONLY.includes('nosample') && (size.name === 'desk' || size.name === 'land' || SIZES.length === 1)) await itemOnline(size, 'nosample');
    if (ONLY.includes('tempter')) await itemTempter(size);
    if (ONLY.includes('tempter') && size.name === 'desk') await itemTempter(size, 'sample');
    if (ONLY.includes('hang') && (size.name === 'desk' || SIZES.length === 1)) await itemHang(size);
  }
} finally {
  await browser.close();
  server.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
