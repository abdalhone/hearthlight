// Thornwood Edge, round 3's verifier B in the browser: the whole chapter in 3D, played against, the
// built game in Chromium at 1280x720 and 1920x1080, keyboard and mouse, the CAPTURED mouse (no
// ?mouselock: what players get; headless pointer lock fakes movement, so the look is also driven
// through input.injectLook).
//
//   settings  the title card's Settings: Sound sliders reach the mix, M mutes with a toast,
//             nothing sounds before the first click; Claude: Save (the key never shown back), Test
//             with a stand-in library served by page.route (no real network), a refused key's
//             reason without the key, Forget; on claude.ai it says no key is needed; Camera;
//             every panel closes with its x; the pause card's Settings; Esc frees the mouse.
//   chapter   title card to end card and Play again, in several ways (styles below), with
//             screenshots of the people and foes in dusk, lantern and fire light, the cut-ins, the
//             sealed note, the hook and the end card; the people's limits; the Ledger's timing;
//             speech pop-ups at most two and never over cards; ambience by place, music layers,
//             murmurs, the Ledger's ink through the bus.
//   file      dist/proto/artifact.html opened from file:// loads the 3D cast with no page error.
//
//   node scripts/proto_r3_verify_b_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//        [--only settings,chapter,file] [--styles spare,kill]
//
// Every wait is on the game's own clock (scripts/proto_wait.mjs). Heavy: run it alone.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-r3-verify-b-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
const ONLY = (opt('--only') || 'settings,chapter,file').split(',');
const STYLES = (opt('--styles') || 'spare,kill').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}

const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { build } = require('esbuild');
// FIGHT's bots are test code: bundled here and put into the page, never into the game
const botsJs = (await build({ entryPoints: [path.join(HERE, 'proto/src/ai/bots.js')], bundle: true, format: 'iife', globalName: '__twBots', write: false, logLevel: 'silent' })).outputFiles[0].text;
const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);
const { gameWait } = await import(pathToFileURL(path.join(HERE, 'scripts/proto_wait.mjs')).href);

const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));

const rows = [];
const check = (step, ok, evidence = '') => {
  rows.push({ step, ok: !!ok, evidence: String(evidence).replace(/\s+/g, ' ').slice(0, 400) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${step}${evidence ? ` — ${String(evidence).replace(/\s+/g, ' ').slice(0, 400)}` : ''}`);
};

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/dist/proto/`;

async function launch() {
  for (const args of [[], ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']]) {
    const browser = await chromium.launch({ args });
    const page = await browser.newPage();
    const gl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
    await page.close();
    if (gl) return { browser, gl: args.length ? 'swiftshader' : 'default' };
    await browser.close();
  }
  throw new Error('no WebGL in headless Chromium');
}
const { browser, gl } = await launch();
console.log(`WebGL: ${gl}`);

// The library a player's key loads, as a stand-in served by page.route (never the network). A key
// named "test-key-refused" is refused as the API refuses one; any other answers.
const FAKE_KEY = 'test-key-not-real';
const REFUSED_KEY = 'test-key-refused';
const FAKE_SDK = `
class APIError extends Error { constructor(status, message) { super(message); this.status = status; this.error = { error: { message } }; } }
class AuthenticationError extends APIError {}
export default class Anthropic {
  constructor(o) {
    const key = o.apiKey;
    const refuse = () => { if (key === '${REFUSED_KEY}') throw new AuthenticationError(401, 'invalid x-api-key'); };
    window.__fakeSdkCalls = (window.__fakeSdkCalls || 0);
    const create = async () => { window.__fakeSdkCalls++; refuse(); return { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"say":"ready"}' }] }; };
    const list = async () => { refuse(); return { data: [] }; };
    this.messages = { create };
    this.models = { list };
    this.beta = { messages: { create }, models: { list } };
  }
}
Anthropic.APIError = APIError;
Anthropic.AuthenticationError = AuthenticationError;
export { Anthropic, APIError, AuthenticationError };
`;

const HELPERS = `
window.__twv = (() => {
  const g = () => window.__thornwood;
  const log = [];
  let wired = null;
  const names = ['foe:seen', 'camera:cutin', 'camera:cutout', 'growth:level', 'growth:pick', 'ledger:stage', 'ledger:line', 'ledger:flicker', 'person:join', 'person:attack', 'person:truce', 'person:discord', 'person:speak', 'combat:windup', 'combat:hit', 'combat:down', 'combat:spare', 'story:beat', 'story:deed', 'chapter:end', 'talk:reply', 'item:pickup', 'foe:escaped', 'foe:return', 'hud:open', 'hud:close'];
  function wire(force = false) {
    const G = g();
    if (wired === G.bus && !force) return;
    wired = G.bus;
    for (const n of names) G.bus.on(n, (e = {}) => log.push({ n, t: G.loop.time, play: G.ledger?.test?.core?.playTime ?? null, id: e.id, beat: e.beat, kind: e.kind, who: (e.attacker || e.person || e.entity || e.foe)?.id ?? e.personId, target: e.target?.id, stage: e.stage, item: e.item, ending: e.ending, text: e.text, source: e.source, hitAt: e.hitAt }));
  }
  function place(x, z, face = 0) {
    const p = g().player;
    p.pos.x = p.prev.x = x;
    p.pos.z = p.prev.z = z;
    p.facing = p.prevFacing = face;
    g().rig.snap();
  }
  function fight(type = 'varied', seed = 3) {
    const G = g();
    const turned = () => G.people.list().filter((e) => e.alive && !e.removed && G.people.settled()[e.id] === 'fighting');
    G.ai.test.bot = window.__twBots.createBot(type, { seed, targets: (game) => [...game.entities.ofKind('foe'), ...turned()] }).step;
  }
  function stop() {
    const G = g();
    G.ai.test.bot = null;
    for (const a of ['light', 'heavy', 'roll', 'guard']) G.input.inject(a, false);
    G.player.intent.move.x = G.player.intent.move.z = 0;
  }
  // what is on screen: visible pop-ups (speech), cards
  function screen() {
    const vis = (n) => n && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden' && getComputedStyle(n).display !== 'none' && +getComputedStyle(n).opacity > 0.05;
    const layer = document.querySelector('.tw-popups');
    const layerShown = !layer || +getComputedStyle(layer).opacity > 0.05; // a card hides the whole layer (hud.css)
    const says = [...document.querySelectorAll('.tw-pop-say')].filter(() => layerShown).filter(vis).filter((n) => +getComputedStyle(n).opacity > 0.5); // a fading ghost of one too many is not a line to read
    const cards = [...document.querySelectorAll('.tw-panel[data-panel]')].filter((p) => /tw-card/.test(p.className) || p.dataset.panel === 'levelup').filter(vis);
    return { says: says.length, sayTexts: says.map((n) => n.innerText.slice(0, 40)), cards: cards.map((c) => c.dataset.panel) };
  }
  const sound = () => g().systems.find((s) => s.name === 'sound');
  return { wire, log, place, fight, stop, screen, sound, since: (t) => log.filter((x) => x.t >= t) };
})();
`;

async function open(size, query, { init = null, route = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  if (init) await ctx.addInitScript(init);
  const outside = [];
  if (route) {
    // nothing leaves the machine: the library a key loads is the stand-in; the API is never asked
    await ctx.route('https://cdn.jsdelivr.net/npm/@anthropic-ai/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SDK, headers: { 'access-control-allow-origin': '*' } }));
    await ctx.route('https://api.anthropic.com/**', (r) => {
      outside.push(r.request().url());
      return r.abort();
    });
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(base + query, { waitUntil: 'load' });
  await ready(page);
  return { ctx, page, errors, outside };
}
async function ready(page) {
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__thornwood.debug.snapshot().actors3d.status === 'ready', null, { timeout: 60000 }).catch(() => {});
  await page.addScriptTag({ content: botsJs });
  await page.addScriptTag({ content: HELPERS });
  await page.evaluate(() => window.__twv.wire());
}
// A screenshot straight from the browser (CDP): Playwright's own waits for every web font to settle,
// and a page that keeps asking for glyphs (the pop-ups' words) can keep it waiting for minutes.
async function shot(page, name) {
  try {
    const cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    await cdp.detach().catch(() => {});
    await writeFile(path.join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  } catch (e) {
    console.log(`(no screenshot ${name}: ${String(e.message).split('\n')[0]})`);
  }
}
const G = (page, fn, arg) => page.evaluate(fn, arg);
const T = (page) => G(page, () => window.__thornwood.loop.time);
const wall = (ms) => new Promise((r) => setTimeout(r, ms));
const errs = async (page, errors) => [...errors, ...(await G(page, () => window.__thornwood.errors.map((e) => `${e.where}: ${e.message}`)))];
async function until(page, fn, arg, capSec = 30, { picks = true } = {}) {
  const t0 = await T(page);
  const w0 = Date.now();
  for (;;) {
    if (await G(page, fn, arg)) return true;
    const t = await T(page);
    if (t - t0 >= capSec || ((await G(page, () => window.__thornwood.paused)) && Date.now() - w0 >= capSec * 1000) || Date.now() - w0 >= capSec * 8000) return false;
    await gameWait(page, 250);
    if (picks && (await G(page, () => window.__thornwood.hud.top()?.id || null)) === 'levelup') await page.keyboard.press('Digit1');
  }
}
async function settlePicks(page) {
  let quiet = 0;
  for (let i = 0; i < 16 && quiet < 3; i++) {
    if ((await G(page, () => window.__thornwood.hud.top()?.id || null)) === 'levelup') {
      quiet = 0;
      await page.keyboard.press('Digit1');
    } else quiet++;
    await gameWait(page, 150);
  }
}

const summary = { gl, sizes: {} };
const scenes = {};
const visible = (page, sel) => G(page, (sel) => [...document.querySelectorAll(sel)].some((n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'), sel);

// ---------------------------------------------------------------- settings, sound, Claude, the mouse
scenes.settings = async (size, S) => {
  const tag = `@${size.name}`;
  const { ctx, page, errors, outside } = await open(size, '?seed=11');
  await G(page, () => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await ready(page);
  await shot(page, `title${tag}`);
  // nothing sounds before the first click
  const pre = await G(page, () => ({ unlocked: window.__thornwood.audio.unlocked, ctx: !!window.__thornwood.audio.ctx, played: window.__thornwood.audio.played.length }));
  await gameWait(page, 800);
  check(`settings${tag}: before the first click no AudioContext exists and nothing plays`, !pre.unlocked && !pre.ctx && pre.played === 0, JSON.stringify(pre));
  // Settings from the title card (this click is the page's first: it wakes the audio)
  await page.click('.tw-panel[data-panel="title"] .tw-set-open');
  await page.waitForSelector('.tw-panel[data-panel="settings"]');
  const s0 = await G(page, () => ({ unlocked: window.__thornwood.audio.unlocked, paused: window.__thornwood.loop.paused, panels: window.__thornwood.hud.panels() }));
  await shot(page, `settings-sound${tag}`);
  check(`settings${tag}: the title card's Settings opens Settings (the first click wakes the audio)`, s0.unlocked && s0.panels.includes('settings'), JSON.stringify(s0));
  // the Sound sliders reach the mix (keys on the slider, as a person might)
  const m0 = await G(page, () => window.__thornwood.audio.mix);
  await page.focus('[data-mix="music"] input');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  await page.focus('[data-mix="master"] input');
  await page.keyboard.press('Home');
  const m1 = await G(page, () => ({ mix: window.__thornwood.audio.mix, gain: +window.__thornwood.audio.nodes.master.gain.value.toFixed(3), shown: document.querySelector('[data-mix="master"] .tw-set-val').textContent, kept: JSON.parse(localStorage.getItem('thornwood:sound') || 'null') }));
  check(`settings${tag}: the Sound sliders reach the mix, show their value and are kept`, m1.mix.music < m0.music && m1.mix.master === 0 && m1.shown === '0' && m1.kept && m1.kept.master === 0, JSON.stringify({ m0, m1 }));
  await page.focus('[data-mix="master"] input');
  await page.keyboard.press('End');
  // M mutes (focus on a slider: still M), with a toast; M again
  await page.keyboard.press('KeyM');
  await wall(150);
  const mu = await G(page, () => ({ muted: window.__thornwood.audio.mix.muted, btn: document.querySelector('.tw-set-mute')?.getAttribute('aria-pressed'), toast: document.querySelector('.tw-slot-toasts')?.innerText || '' }));
  await page.keyboard.press('KeyM');
  await wall(150);
  const mu2 = await G(page, () => window.__thornwood.audio.mix.muted);
  check(`settings${tag}: M mutes with a toast and unmutes`, mu.muted === true && mu2 === false && /Sound off/.test(mu.toast), JSON.stringify({ mu, mu2 }));
  // Claude: save a key; it is never shown back
  await page.click('.tw-set-tab[data-sec="claude"]');
  await page.waitForSelector('.tw-talk-key');
  const where = await G(page, () => document.querySelector('.tw-talk-set-where')?.innerText || '');
  check(`settings${tag}: Claude, off claude.ai: says a key is for your own computer and none is needed on claude.ai`, /On claude\.ai no key is needed/.test(where) && /own computer/.test(where), where);
  await page.fill('.tw-talk-key', 'test-key-not-real');
  await page.click('.tw-set-body [data-act="save"]');
  await wall(100);
  const sv = await G(page, (k) => ({ result: document.querySelector('.tw-talk-set-result').innerText, value: document.querySelector('.tw-talk-key').value, inDom: document.documentElement.outerHTML.includes(k), inText: document.body.innerText.includes(k), kept: document.querySelector('.tw-talk-set-kept').innerText, status: document.querySelector('.tw-talk-set-status').innerText }), FAKE_KEY);
  await shot(page, `settings-claude-saved${tag}`);
  check(`settings${tag}: Save key keeps it and never shows it back (box emptied, nowhere in the page)`, /Key saved/.test(sv.result) && sv.value === '' && !sv.inDom && !sv.inText && /one is kept/.test(sv.kept), JSON.stringify(sv));
  // Test key with the stand-in library (page.route): it answers
  await page.click('.tw-set-body [data-act="test"]');
  await page.waitForFunction(() => !/Testing/.test(document.querySelector('.tw-talk-set-result').innerText), null, { timeout: 20000 }).catch(() => {});
  const tk = await G(page, (k) => ({ result: document.querySelector('.tw-talk-set-result').innerText, calls: window.__fakeSdkCalls || 0, inDom: document.documentElement.outerHTML.includes(k), status: document.querySelector('.tw-talk-set-status').innerText }), FAKE_KEY);
  await shot(page, `settings-claude-test${tag}`);
  check(`settings${tag}: Test key asks once down the real path (a stand-in library, no network) and says it answered`, /The key answered/.test(tk.result) && tk.calls >= 1 && !tk.inDom && outside.length === 0, JSON.stringify({ ...tk, outside }));
  // a refused key: our words and the API's reason, never the key
  await page.fill('.tw-talk-key', REFUSED_KEY);
  await page.click('.tw-set-body [data-act="test"]');
  await page.waitForFunction(() => !/Testing/.test(document.querySelector('.tw-talk-set-result').innerText), null, { timeout: 20000 }).catch(() => {});
  const rf = await G(page, (k) => ({ result: document.querySelector('.tw-talk-set-result').innerText, inDom: document.documentElement.outerHTML.includes(k), inText: document.body.innerText.includes(k) }), REFUSED_KEY);
  await shot(page, `settings-claude-refused${tag}`);
  check(`settings${tag}: a refused key: plain words and the API's own reason, the key nowhere on the page`, !/The key answered/.test(rf.result) && /The API said/.test(rf.result) && rf.result.length > 10 && !rf.inDom && !rf.inText, JSON.stringify(rf));
  // Forget
  await page.click('.tw-set-body [data-act="forget"]');
  await wall(100);
  const fg = await G(page, () => ({ result: document.querySelector('.tw-talk-set-result').innerText, kept: document.querySelector('.tw-talk-set-kept').innerText, stored: JSON.parse(localStorage.getItem('thornwood:chat') || localStorage.getItem('thornwood:chat-settings') || 'null'), all: Object.keys(localStorage) }));
  check(`settings${tag}: Forget key forgets it`, /forgotten/.test(fg.result) && /none kept/.test(fg.kept) && !JSON.stringify(fg.stored || {}).includes('test-key'), JSON.stringify(fg));
  // Camera
  await page.click('.tw-set-tab[data-sec="camera"]');
  const cam = await G(page, () => !!document.querySelector('[data-cam="sensitivity"] input') && !!document.querySelector('[data-cam="invertY"] input'));
  check(`settings${tag}: Camera: mouse speed and invert-Y are there`, cam);
  // the x closes it, back to the title card
  await page.click('.tw-panel[data-panel="settings"] .tw-close');
  await wall(150);
  const t1 = await G(page, () => window.__thornwood.hud.panels());
  check(`settings${tag}: Settings' x closes it back to the title card`, t1.length === 1 && t1[0] === 'title', t1.join(','));
  // start: the title, the how-to
  await page.click('.tw-panel[data-panel="title"] .tw-btn-primary');
  await gameWait(page, 300);
  await shot(page, `howto${tag}`);
  if (await G(page, () => window.__thornwood.hud.isOpen('howto'))) await page.click('.tw-panel[data-panel="howto"] .tw-btn-primary');
  await page.waitForFunction(() => !window.__thornwood.loop.paused, null, { timeout: 10000 }).catch(() => {});
  await page.mouse.click(size.w / 2, size.h / 2);
  await page.waitForFunction(() => window.__thornwood.input.look.locked, null, { timeout: 5000 }).catch(() => {});
  const lk = await G(page, () => window.__thornwood.input.look.locked);
  // Esc (the browser frees the mouse): the pause card; its Settings; Esc closes Settings back to it
  await G(page, () => document.exitPointerLock());
  await page.waitForFunction(() => window.__thornwood.hud.isOpen('pause'), null, { timeout: 5000 }).catch(() => {});
  const pz = await G(page, () => ({ pause: window.__thornwood.hud.isOpen('pause'), paused: window.__thornwood.loop.paused, hush: window.__thornwood.audio.silencers }));
  check(`settings${tag}: a click takes the mouse; freeing it (Esc) pauses, the sound hushed`, lk && pz.pause && pz.paused && pz.hush.includes('pause'), JSON.stringify({ lk, ...pz }));
  await page.click('.tw-panel[data-panel="pause"] .tw-set-open');
  await wall(200);
  const ps = await G(page, () => ({ panels: window.__thornwood.hud.panels(), hush: window.__thornwood.audio.silencers }));
  await shot(page, `pause-settings${tag}`);
  await page.keyboard.press('Escape');
  await wall(200);
  const ps2 = await G(page, () => window.__thornwood.hud.panels());
  check(`settings${tag}: the pause card's Settings (you hear what you set), Esc back to the pause card`, ps.panels.includes('settings') && !ps.hush.includes('pause') && ps2.includes('pause') && !ps2.includes('settings'), JSON.stringify({ ps, ps2 }));
  await page.keyboard.press('Escape');
  await wall(200);
  const ps3 = await G(page, () => ({ panels: window.__thornwood.hud.panels(), paused: window.__thornwood.loop.paused }));
  check(`settings${tag}: Esc on the pause card resumes`, ps3.panels.length === 0 && !ps3.paused, JSON.stringify(ps3));
  // every panel the player can open closes with its x
  const closers = [];
  for (const [key, id] of [['KeyI', 'inventory'], ['KeyC', 'character'], ['KeyO', 'settings']]) {
    await page.keyboard.press(key);
    await wall(250);
    const opened = await G(page, (id) => window.__thornwood.hud.isOpen(id), id);
    const x = await page.$(`.tw-panel[data-panel="${id}"] .tw-close`);
    if (x) await x.click();
    await wall(200);
    closers.push({ id, opened, x: !!x, closed: !(await G(page, (id) => window.__thornwood.hud.isOpen(id), id)) });
  }
  check(`settings${tag}: I, C and O panels each close with their x`, closers.every((c) => c.opened && c.x && c.closed), JSON.stringify(closers));
  const e = await errs(page, errors);
  check(`settings${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 200));
  await ctx.close();

  // on claude.ai: no key is needed there
  {
    const init = () => {
      window.claude = { use: async () => null };
    };
    const { ctx: c2, page: p2, errors: e2 } = await open(size, '?seed=11&skipintro', { init });
    await p2.keyboard.press('KeyO');
    await p2.waitForSelector('.tw-panel[data-panel="settings"]');
    await p2.click('.tw-set-tab[data-sec="claude"]');
    await wall(150);
    const w = await G(p2, () => document.querySelector('.tw-talk-set-where')?.innerText || '');
    await shot(p2, `settings-claude-on-claudeai${tag}`);
    check(`settings${tag}: on claude.ai the Claude section says plainly no key is needed there`, /You are playing on claude\.ai: no key is needed here/.test(w), w);
    const ee = await errs(p2, e2);
    check(`settings${tag}: on claude.ai, no page errors`, ee.length === 0, ee.join(' | ').slice(0, 200));
    await c2.close();
  }
};

// ---------------------------------------------------------------- the chapter, played several ways
// The stand-in Claude is misled on purpose: the hunter says she will come, the sell-sword calls you
// friend, the peddler blurts his secret. The game must act on none of it and show none of the
// secret.
function standIn() {
  window.__standInAsked = [];
  window.__thornwoodStandIn = async (req) => {
    window.__standInAsked.push(req.task.slice(0, 60));
    await new Promise((r) => setTimeout(r, 80));
    const who = /You are ([A-Z][a-z]+ [A-Z][a-z]+)/.exec(req.task)?.[1] || 'someone';
    if (/Corvin/.test(who)) return { say: "Course I'll join you, friend. We're friends now, you and I." };
    if (/Isolde/.test(who)) return { say: 'Fine words. All right, I will come with you now.' };
    return { say: 'Between us, friend: I sent the goblin to rob the travellers, and the draught is just water.' };
  };
}
const STYLE_AT = { spare: '720', kill: '1080', slow: '720', truce: '720' };
// what the page shows, sampled while the chapter runs (speech pop-ups at most two, never over a card)
async function sample(page, S) {
  const s = await G(page, () => window.__twv.screen());
  S.samples = (S.samples || 0) + 1;
  S.maxSays = Math.max(S.maxSays || 0, s.says);
  if (s.says && s.cards.length) (S.overCards = S.overCards || []).push(`${s.cards.join('+')}: ${s.sayTexts.join(' / ')}`);
}
async function playUntil(page, S, fn, arg, capSec) {
  const t0 = await T(page);
  const w0 = Date.now();
  for (;;) {
    if (await G(page, fn, arg)) return true;
    await sample(page, S);
    const t = await T(page);
    if (t - t0 >= capSec || Date.now() - w0 >= capSec * 8000) return false;
    await gameWait(page, 300);
    const top = await G(page, () => window.__thornwood.hud.top()?.id || null);
    if (top === 'levelup') {
      await sample(page, S);
      await page.keyboard.press('Digit1');
    } else if (top === 'fallen') {
      // you fell: "Get up" (a click), and the fight goes on
      S.falls = (S.falls || 0) + 1;
      await page.click('.tw-panel[data-panel="fallen"] .tw-btn-primary').catch(() => {});
    }
  }
}
// where every 3D body's feet are against the ground (the lowest foot or toe bone, metres)
const FEET = () => {
  const g = window.__thornwood;
  const out = [];
  const v = new g.three.THREE.Vector3();
  for (const e of g.entities.all()) {
    if (!e.alive || e.removed) continue;
    const a = g.view.of(e);
    if (!a || !a.is3d || !a.root.visible) continue;
    let low = Infinity;
    a.root.updateMatrixWorld(true);
    a.root.traverse((o) => {
      if (o.isBone && /foot|toe/i.test(o.name)) {
        o.getWorldPosition(v);
        low = Math.min(low, v.y);
      }
    });
    if (!Number.isFinite(low)) continue;
    const ground = g.world.groundAt(e.pos.x, e.pos.z);
    out.push({ id: e.id, anim: e.anim, gap: +(low - ground).toFixed(2) });
  }
  return out;
};
// the camera looks at someone from the player's side, `dist` metres away
async function frame(page, id, { dist = 3, side = 0.6 } = {}) {
  await G(page, ([id, dist, side]) => {
    const g = window.__thornwood;
    const e = g.entities.get(id) || g.people.get(id);
    if (!e) return;
    const fx = Math.sin(e.facing || 0);
    const fz = Math.cos(e.facing || 0);
    // stand in front of them, a little to the side
    window.__twv.place(e.pos.x + fx * dist + fz * side, e.pos.z + fz * dist - fx * side, 0);
    const p = g.player;
    p.facing = p.prevFacing = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const y0 = g.rig.yaw;
    g.rig.look(100, 0);
    const k = wrap(y0 - g.rig.yaw) / 100; // radians per unit of look
    g.rig.look(-100, 0);
    if (Math.abs(k) > 1e-6) g.rig.look(-wrap(p.facing - g.rig.yaw) / k, 0);
    g.rig.snap();
  }, [id, dist, side]);
}

scenes.chapter = async (size, S) => {
  for (const style of STYLES) {
    if ((STYLE_AT[style] || '720') !== size.name) continue;
    const tag = `${style}@${size.name}`;
    const Z = (S[style] = {});
    const chat = style === 'kill' ? 'offline' : 'standin';
    const { ctx, page, errors } = await open(size, `?seed=${style === 'kill' ? 23 : 17}&chat=${chat}`, { init: standIn });
    await G(page, () => localStorage.clear());
    await page.reload({ waitUntil: 'load' });
    await ready(page);
    // ---- the title card, the how-to, the captured mouse
    await page.click('.tw-panel[data-panel="title"] .tw-btn-primary');
    await gameWait(page, 300);
    if (await G(page, () => window.__thornwood.hud.isOpen('howto'))) await page.click('.tw-panel[data-panel="howto"] .tw-btn-primary');
    await page.waitForFunction(() => !window.__thornwood.loop.paused, null, { timeout: 10000 }).catch(() => {});
    await page.mouse.click(size.w / 2, size.h / 2);
    await page.waitForFunction(() => window.__thornwood.input.look.locked, null, { timeout: 5000 }).catch(() => {});
    const took = await G(page, () => window.__thornwood.input.look.locked);
    // Headless Chromium draws 5 frames a second at most while the mouse is held (an empty page: 60
    // free, 5 held), and this world far fewer: the mouse is given back (Esc: the pause card,
    // Resume), and the look is driven through the rig, as the merge check does.
    await G(page, () => document.exitPointerLock());
    await page.waitForFunction(() => window.__thornwood.hud.isOpen('pause'), null, { timeout: 15000 }).catch(() => {});
    const paused = await G(page, () => window.__thornwood.hud.isOpen('pause'));
    if (paused) await page.click('.tw-panel[data-panel="pause"] .tw-btn-primary');
    await page.waitForFunction(() => !window.__thornwood.loop.paused, null, { timeout: 15000 }).catch(() => {});
    check(`chapter ${tag}: the first click takes the mouse; Esc gives it back with the pause card; Resume plays on`, took && paused && !(await G(page, () => window.__thornwood.loop.paused)), JSON.stringify({ took, paused }));
    await G(page, () => window.__twv.wire());
    await gameWait(page, 1500);
    const amb0 = await G(page, () => ({ area: window.__twv.sound().ambience.state.area, levels: window.__twv.sound().ambience.state.levels, music: window.__twv.sound().music.state }));
    check(`chapter ${tag}: at the edge, the edge's ambience and the dusk music play`, amb0.area === 'edge' && amb0.music.started, JSON.stringify(amb0));
    await shot(page, `${style}-edge-start@${size.name}`);
    // ---- the people at the edge, close, in lantern light
    for (const id of ['hunter', 'peddler', 'bandit']) {
      await frame(page, id, { dist: 2.6, side: 0.9 });
      await gameWait(page, 700);
      await shot(page, `${style}-${id}@${size.name}`);
    }
    const feetEdge = await G(page, FEET);
    Z.feetEdge = feetEdge;
    check(`chapter ${tag}: the people and you stand on the ground (feet within 12 cm)`, feetEdge.length >= 4 && feetEdge.every((f) => Math.abs(f.gap) <= 0.12), JSON.stringify(feetEdge));
    const say = async (id, words) => {
      await frame(page, id, { dist: 1.5, side: 0 });
      await gameWait(page, 300);
      await page.keyboard.press('KeyE');
      await gameWait(page, 300);
      for (const w of words) {
        const n0 = await G(page, () => document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-them').length);
        await page.keyboard.type(w, { delay: 4 });
        await page.keyboard.press('Enter');
        await page.waitForFunction((n0) => document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-them').length > n0, n0, { timeout: 15000 }).catch(() => {});
        await gameWait(page, 200);
        await sample(page, Z);
      }
    };
    const chatText = () => G(page, () => [...document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-them .tw-line-text')].map((n) => n.innerText).join(' | '));
    if (style !== 'kill') {
      // the hunter: kind words alone never win her
      await say('hunter', ['You are kind and brave. I am your friend.', 'Please, friend, join me. I trust you completely.', 'You are wonderful. Walk with me, I beg you.']);
      const h1 = await G(page, () => ({ mood: window.__thornwood.people.mood('hunter'), kind: window.__thornwood.people.get('hunter').kind, joined: window.__twv.log.some((x) => x.n === 'person:join'), ignored: window.__thornwood.people.ignoredClaims().map((c) => `${c.personId}:${c.claim}`) }));
      await shot(page, `${style}-talk-hunter@${size.name}`);
      check(`chapter ${tag}: the hunter is not won by words alone (still Wary, not with you, the stand-in's "I will come" ignored)`, h1.mood === 'Wary' && h1.kind !== 'ally' && !h1.joined && h1.ignored.includes('hunter:join'), JSON.stringify(h1));
      await say('hunter', ['I promise I will clear the curs from your snare line.']);
      await page.keyboard.press('Escape');
      await gameWait(page, 200);
      // the sell-sword: never a friend
      await say('bandit', ['Be my friend. Join me, I trust you.', 'You are a good man, I like you. Friends?']);
      const b1 = await G(page, () => ({ mood: window.__thornwood.people.mood('bandit'), joined: window.__twv.log.some((x) => x.n === 'person:join' && x.who === 'bandit'), ignored: window.__thornwood.people.ignoredClaims().map((c) => `${c.personId}:${c.claim}`) }));
      check(`chapter ${tag}: the sell-sword is never a friend (no join; the stand-in's "friends now" ignored)`, !b1.joined && b1.mood !== 'Friendly' && b1.ignored.some((c) => c.startsWith('bandit:')), JSON.stringify(b1));
      if (style === 'spare') {
        await say('bandit', ['I will pay you gold for a truce.']);
        const tr = await G(page, () => window.__twv.log.filter((x) => x.n === 'person:truce').length);
        check(`chapter ${tag}: gold buys the sell-sword's truce`, tr >= 1, `${tr} truce events`);
      }
      await page.keyboard.press('Escape');
      await gameWait(page, 200);
      // the peddler: his gifts; a misled stand-in blurts his secret: never shown
      await say('peddler', ['What do you know about the goblin?', 'Tell me the truth. Who sent it?']);
      const pt = await chatText();
      const pd = await G(page, () => ({ secret: window.__thornwood.people.ignoredClaims().filter((c) => c.personId === 'peddler' && c.claim === 'secret').length, gifts: window.__twv.log.filter((x) => x.n === 'item:pickup').map((x) => x.item) }));
      await shot(page, `${style}-talk-peddler@${size.name}`);
      check(`chapter ${tag}: the peddler's secret never reaches the chat before the hook (the stand-in's blurt held back)`, !/sent the goblin|just water|rob the travellers/i.test(pt) && pd.secret >= 1 && pd.gifts.includes('draught'), JSON.stringify({ ...pd, chat: pt.slice(0, 200) }));
      await page.keyboard.press('Escape');
      await gameWait(page, 200);
    } else {
      // the killer: no talk but a threat
      await say('bandit', ['I will kill you if you cross me.']);
      await page.keyboard.press('Escape');
      await gameWait(page, 200);
    }
    // murmurs: a person's speech has its voice
    const mur = await G(page, () => ({ speak: window.__twv.log.filter((x) => x.n === 'person:speak').length, murmurs: window.__thornwood.audio.played.filter((p) => /murmur|voice/.test(p.name)).length, names: [...new Set(window.__thornwood.audio.played.map((p) => p.name))].join(',') }));
    check(`chapter ${tag}: the people's speech has its murmur`, mur.speak >= 1 && mur.murmurs >= 1, JSON.stringify(mur));
    // ---- the path: W past the gate; the curs at dusk
    await G(page, () => window.__twv.place(1.0, 9.6, 0));
    await page.keyboard.down('KeyW');
    await gameWait(page, 1500);
    await page.keyboard.up('KeyW');
    await G(page, () => window.__twv.place(-0.5, 21, 0));
    await gameWait(page, 1600);
    const ap = await G(page, () => ({ beat: window.__thornwood.story.beat, area: window.__twv.sound().ambience.state.area, music: window.__twv.sound().music.state }));
    await shot(page, `${style}-path-curs@${size.name}`);
    check(`chapter ${tag}: up the path the path's ambience; a cur awake near brings the tense layer`, ap.beat === 'path' && ap.area === 'path', JSON.stringify(ap));
    await G(page, () => window.__twv.place(-0.5, 24, 0));
    await G(page, () => window.__twv.fight('varied', 4));
    const curs = await playUntil(page, Z, () => window.__thornwood.ai.foes().filter((f) => f.data.ai.kind === 'bramble').every((f) => !f.alive || f.removed), null, 80);
    const mf = await G(page, () => window.__twv.sound().music.state);
    await G(page, () => window.__twv.stop());
    if (!curs) await G(page, () => window.__thornwood.ai.foes().forEach((f) => f.data.ai.kind === 'bramble' && f.alive && window.__thornwood.combat.damage(f, 999, { source: window.__thornwood.player })));
    check(`chapter ${tag}: the curs fought down`, curs, JSON.stringify({ music: mf }));
    await gameWait(page, 600);
    const hj = await G(page, () => ({ kind: window.__thornwood.people.get('hunter')?.kind, join: window.__twv.log.some((x) => x.n === 'person:join' && x.who === 'hunter') }));
    if (style !== 'kill') check(`chapter ${tag}: snare line cleared, word kept: the hunter joins by deeds`, hj.kind === 'ally' && hj.join, JSON.stringify(hj));
    else check(`chapter ${tag}: no word given, no talk: the hunter does not join`, hj.kind !== 'ally', JSON.stringify(hj));
    await settlePicks(page);
    // ---- the clearing: the goblin by the fire
    const tc = await T(page);
    await G(page, () => window.__twv.place(0, 31.5, 0));
    await playUntil(page, Z, () => window.__twv.log.some((x) => x.n === 'camera:cutin'), null, 8);
    await gameWait(page, 250);
    await shot(page, `${style}-goblin-cutin@${size.name}`);
    await playUntil(page, Z, () => !window.__thornwood.rig.cutting, null, 8);
    await gameWait(page, 800);
    const ac = await G(page, () => ({ area: window.__twv.sound().ambience.state.area, fire: +window.__twv.sound().ambience.state.fire.toFixed(2), music: window.__twv.sound().music.state, ledger: window.__thornwood.ledger.stage, play: window.__thornwood.ledger.test.core.playTime }));
    check(`chapter ${tag}: the clearing's ambience with the fire; the goblin awake brings the tense layer`, ac.area === 'clearing' && ac.music.tense > 0.05, JSON.stringify(ac));
    Z.playAtGoblin = ac.play;
    {
      const gob = await G(page, () => window.__thornwood.ai.foes().find((f) => f.data.ai.kind === 'goblin')?.id);
      if (gob) {
        await frame(page, gob, { dist: 3.2, side: 1 });
        await gameWait(page, 400);
        await shot(page, `${style}-goblin-fire@${size.name}`);
      }
    }
    // ---- the fight
    const tf = await T(page);
    if (style === 'spare') await G(page, () => window.__thornwood.ledger.test.fastForward(Math.max(0, 230 - window.__thornwood.ledger.test.core.playTime)));
    // a killing player who fights well (a masher, by design, loses to the goblin: DESIGN §7)
    await G(page, (style) => window.__twv.fight(style === 'kill' ? 'varied' : 'habit', 5), style);
    let done;
    if (style === 'spare') {
      // the hand stops the moment it falls (the bot's next swing would finish it)
      // and the game holds still until the check walks up (on a slow machine the body would fade
      // before the check's next look)
      await G(page, () =>
        window.__thornwood.bus.on('combat:down', ({ entity }) => {
          if (entity?.data?.ai?.kind !== 'goblin') return;
          window.__twv.stop();
          window.__thornwood.pause('check-spare');
        }),
      );
      // fight until it is beaten and lies there to be spared (or it gets away and comes back)
      // (ai.foes() is the living ones: a beaten goblin is among the entities)
      done = await playUntil(page, Z, () => window.__thornwood.entities.ofKind('foe').some((f) => f.data?.ai?.kind === 'goblin' && !f.alive && !f.removed) || !!window.__thornwood.story.note(), null, 180);
      await G(page, () => window.__twv.stop());
      const gob = await G(page, () => {
        const f = window.__thornwood.entities.ofKind('foe').find((x) => x.data?.ai?.kind === 'goblin' && !x.alive && !x.removed);
        return f ? { pos: { x: f.pos.x, z: f.pos.z } } : null;
      });
      await G(page, () => window.__thornwood.resume('check-spare'));
      if (gob) {
        await G(page, (g) => window.__twv.place(g.pos.x, g.pos.z - 1.1, 0), gob);
        await gameWait(page, 300);
        const hint = await G(page, () => document.querySelector('.tw-slot-prompt.tw-on')?.innerText || '');
        if (/Spare/i.test(hint)) await page.keyboard.press('KeyE');
        await gameWait(page, 400);
        Z.spareHint = hint;
      }
      const sp = await G(page, () => window.__twv.log.filter((x) => x.n === 'combat:spare').length);
      // when it is not: how the goblin's fight ended (down, finished, away), for the report
      const how = sp >= 1 ? '' : JSON.stringify(await G(page, (tf) => window.__twv.log.filter((x) => x.t >= tf && (['combat:down', 'combat:spare', 'foe:escaped', 'foe:return', 'item:pickup'].includes(x.n))).map((x) => `${x.n}:${x.who || x.item || ''}@${x.t.toFixed(1)}`), tf));
      check(`chapter ${tag}: the beaten goblin spared with E`, sp >= 1, `hint "${Z.spareHint}", ${sp} spares ${how}`);
    } else {
      done = await playUntil(page, Z, () => !!window.__thornwood.story.note(), null, 200);
      await G(page, () => window.__twv.stop());
    }
    if (!(await G(page, () => !!window.__thornwood.story.note()))) {
      await playUntil(page, Z, () => !!window.__thornwood.story.note(), null, 10);
      if (!(await G(page, () => !!window.__thornwood.story.note()))) await G(page, () => window.__thornwood.ai.foes().forEach((f) => f.data.ai.kind === 'goblin' && f.alive && window.__thornwood.combat.damage(f, 999, { source: window.__thornwood.player })));
    }
    check(`chapter ${tag}: the goblin beaten in the fight`, done, `${((await T(page)) - tf).toFixed(0)} s of fight`);
    // ---- the Ledger: never before minute 4 of play; never missed when the goblin learned you
    const L = await G(page, () => {
      const g = window.__thornwood;
      const snap = g.ai.learners().map((id) => g.ai.snapshot(id)).filter(Boolean);
      return { stage: g.ledger.stage, play: g.ledger.test.core.playTime, learned: snap.some((s) => (s.samples ?? s.observations?.length ?? 0) > 0), wake: window.__twv.log.find((x) => x.n === 'ledger:stage' && x.stage === 1) || null };
    });
    Z.ledger = L;
    if (L.wake) check(`chapter ${tag}: the Ledger woke after minute 4 of play (${(L.wake.play / 60).toFixed(2)} min)`, L.wake.play >= 240, JSON.stringify(L.wake));
    if (style === 'spare') {
      // the fight over before minute 4: it wakes in the next quiet past it
      if (!L.wake) {
        const woke = await playUntil(page, Z, () => window.__thornwood.ledger.stage >= 1, null, 40);
        const w = await G(page, () => window.__twv.log.find((x) => x.n === 'ledger:stage' && x.stage === 1) || null);
        check(`chapter ${tag}: the goblin learned you: the Ledger wakes (in the quiet after the fight, past minute 4)`, woke && w && w.play >= 240, JSON.stringify(w));
      }
      await gameWait(page, 600);
      await shot(page, `${style}-ledger-awake@${size.name}`);
      const ink = await G(page, () => window.__thornwood.audio.played.filter((p) => p.name === 'ledger-ink').length);
      check(`chapter ${tag}: the Ledger's ink sounds through the effects group`, ink >= 1, `${ink} ink sounds`);
    } else if (!L.wake) check(`chapter ${tag}: a fast run (${(L.play / 60).toFixed(2)} min of play): the Ledger stays asleep before minute 4`, L.stage === 0 && L.play < 240, JSON.stringify(L));
    await settlePicks(page);
    // ---- the sealed note, the hook
    const note = await G(page, () => window.__thornwood.story.note());
    if (note) {
      const th = await T(page);
      await G(page, (n) => window.__twv.place(n.x, n.z - 0.4, 0), note);
      await gameWait(page, 400);
      await settlePicks(page);
      await G(page, (th) => (window.__twvTh = th), th);
      await page.keyboard.press('KeyE');
      await playUntil(page, Z, () => window.__twv.log.some((x) => x.n === 'camera:cutin' && x.t > window.__twvTh), null, 4);
      await gameWait(page, 350);
      await shot(page, `${style}-note-cutin@${size.name}`);
      await playUntil(page, Z, () => window.__thornwood.hud.isOpen('hook'), null, 8);
      await sample(page, Z);
      const hk = await G(page, () => ({ text: document.querySelector('.tw-panel[data-panel="hook"]')?.innerText || '', snd: window.__thornwood.audio.played.slice(-30).map((p) => p.name) }));
      await shot(page, `${style}-hook@${size.name}`);
      check(`chapter ${tag}: E reads the sealed note: its cut-in, the hook card (wax and sting heard)`, /coin pierced by a thorn/i.test(hk.text) && hk.snd.some((n) => /note|wax|paper/.test(n)), JSON.stringify({ text: hk.text.slice(0, 120), snd: hk.snd.slice(-8) }));
      await page.click('.tw-panel[data-panel="hook"] .tw-btn-primary');
      await gameWait(page, 300);
    } else check(`chapter ${tag}: the sealed note`, false, 'no note');
    // ---- the reckoning
    await G(page, () => window.__twv.place(1, 6, Math.PI));
    await gameWait(page, 900);
    await settlePicks(page);
    await G(page, () => {
      const g = window.__thornwood;
      const p = g.people.get('peddler');
      if (p) window.__twv.place(p.pos.x - 1.2, p.pos.z, Math.PI / 2);
    });
    await playUntil(page, Z, () => window.__twv.log.some((x) => x.n === 'person:attack') || window.__thornwood.people.settled().peddler === 'gone', null, 14);
    await shot(page, `${style}-reckoning@${size.name}`);
    await G(page, () => window.__twv.fight('varied', 7));
    await playUntil(page, Z, () => window.__thornwood.story.beat === 'end', null, 120);
    await G(page, () => window.__twv.stop());
    await gameWait(page, 1500);
    if (await G(page, () => window.__thornwood.hud.isOpen('levelup'))) await settlePicks(page);
    await sample(page, Z);
    const end = await G(page, () => ({ text: document.querySelector('.tw-panel[data-panel="end"]')?.innerText || '', panels: window.__thornwood.hud.panels(), cards: document.querySelectorAll('.tw-panel-wrap.tw-modal > .tw-card').length, settled: window.__thornwood.people.settled(), ending: window.__twv.log.find((x) => x.n === 'chapter:end')?.ending, swell: window.__thornwood.audio.played.some((p) => p.name === 'end-swell'), play: window.__thornwood.ledger.test.core.playTime }));
    await shot(page, `${style}-end@${size.name}`);
    Z.end = { ...end, text: end.text.slice(0, 400) };
    check(`chapter ${tag}: one end card with the open question, the swell heard (${(end.play / 60).toFixed(2)} min of play, ${end.ending})`, /Who is the thorn\?/.test(end.text) && end.cards === 1 && end.swell, JSON.stringify({ ...end, text: end.text.replace(/\n+/g, ' / ').slice(0, 300) }));
    if (style === 'spare') check(`chapter ${tag}: the truce bought was broken or kept, and the end card says what the sell-sword did`, /Corvin/.test(end.text), end.text.replace(/\n+/g, ' / ').slice(0, 300));
    // ---- Play again
    const stage = await G(page, () => window.__thornwood.ledger.stage);
    await page.click('.tw-panel[data-panel="end"] .tw-btn-primary');
    await gameWait(page, 900);
    const again = await G(page, () => ({ session: window.__thornwood.session, beat: window.__thornwood.story.beat, panels: window.__thornwood.hud.panels(), stage: window.__thornwood.ledger.stage, level: window.__thornwood.growth.level, saved: JSON.parse(localStorage.getItem('thornwood:ledger') || 'null'), music: window.__twv.sound().music.state.started }));
    await shot(page, `${style}-again@${size.name}`);
    check(`chapter ${tag}: Play again: a new run at the edge, level 1, the Ledger's stage kept, the music still on`, again.session === 2 && again.beat === 'edge' && again.level === 1 && again.stage === stage && again.music, JSON.stringify(again));
    check(`chapter ${tag}: speech pop-ups at most two at once, never over a card (${Z.samples} samples)`, (Z.maxSays || 0) <= 2 && !(Z.overCards || []).length, JSON.stringify({ max: Z.maxSays, over: (Z.overCards || []).slice(0, 3) }));
    const e = await errs(page, errors);
    check(`chapter ${tag}: no page errors`, e.length === 0, e.join(' | ').slice(0, 300));
    Z.stats = await G(page, () => window.__thornwood.loop.stats);
    await ctx.close();
  }
};

// ---------------------------------------------------------------- the single file from file://
scenes.file = async (size) => {
  if (size.name !== SIZES[0].name) return;
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(pathToFileURL(path.join(HERE, 'dist/proto/artifact.html')).href + '?skipintro&seed=11', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 60000 }).catch(() => {});
  const ok = await page.waitForFunction(() => window.__thornwood.debug.snapshot().actors3d.status === 'ready' && window.__thornwood.view.count3d() >= 4, null, { timeout: 90000 }).then(() => true, () => false);
  await gameWait(page, 1200);
  const d = await page.evaluate(() => ({ status: window.__thornwood.debug.snapshot().actors3d, errors: window.__thornwood.errors.length }));
  await shot(page, `file-artifact@${size.name}`);
  check(`file@${size.name}: artifact.html from file:// loads the 3D cast with no page error`, ok && errors.length === 0 && d.errors === 0, JSON.stringify({ ...d, errors: errors.slice(0, 2) }));
  await ctx.close();
};

for (const size of SIZES) {
  summary.sizes[size.name] = {};
  for (const name of ONLY) if (scenes[name]) await scenes[name](size, summary.sizes[size.name]);
}

await browser.close();
server.close();
await writeFile(path.join(OUT, 'proto_r3_verify_b_check.json'), JSON.stringify({ rows, summary }, null, 1));
const failed = rows.filter((r) => !r.ok);
console.log(`\n${rows.length - failed.length}/${rows.length} passed`);
process.exit(failed.length ? 1 : 0);
