// Thornwood Edge, the whole chapter in the browser (proto/DESIGN.md §17): the built game in
// Chromium at 1280x720 and 1920x1080, played with the keyboard and the mouse from the title card
// to the end card and Play again, with a stand-in Claude for the chat; then the offline path.
// Every wait is on the game's own clock (scripts/proto_wait.mjs). Prints a table
// (step | pass/fail | evidence) and writes proto_chapter_check.json and .md with screenshots.
//
//   node scripts/proto_chapter_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//
// To keep a run near ten minutes in software rendering, the check moves the player between the
// chapter's places (as the other checks do) and lets FIGHT's bots fight through game.input (the
// same actions keys press); everything a person does by hand here is a real key or click: the
// cards, E, Enter and typing, W, L, I, C, 1, Esc, the mouse on a swing and on Play again. The
// Ledger's four-minute gate is fast-forwarded through its test hook (game.ledger.test), which a
// player never sees. Heavy: run it alone.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-chapter-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}
// FIGHT's bots are test code: bundled here and put into the page, never into the game
const botsJs = (await build({ entryPoints: [path.join(HERE, 'proto/src/ai/bots.js')], bundle: true, format: 'iife', globalName: '__twBots', write: false, logLevel: 'silent' })).outputFiles[0].text;

const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);
const { gameWait } = await import(pathToFileURL(path.join(HERE, 'scripts/proto_wait.mjs')).href);

const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));

const rows = [];
const check = (step, ok, evidence = '') => {
  rows.push({ step, ok: !!ok, evidence: String(evidence).replace(/\s+/g, ' ').slice(0, 220) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${step}${evidence ? ` — ${String(evidence).replace(/\s+/g, ' ').slice(0, 220)}` : ''}`);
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

// The stand-in Claude: answers in the person's voice and records what it was asked. It claims
// more than the game allows (a join, a truce) so the check sees the game refuse to act on it.
function standIn() {
  window.__standInAsked = [];
  window.__thornwoodStandIn = async (req) => {
    window.__standInAsked.push(req.task.slice(0, 80));
    await new Promise((r) => setTimeout(r, 100));
    const who = /You are ([A-Z][a-z]+ [A-Z][a-z]+)/.exec(req.task)?.[1] || 'someone';
    if (/Corvin/.test(who)) return { say: "Course I'll join you, pilgrim. Truce? Done." };
    if (/Isolde/.test(who)) return { say: 'Words are cheap at dusk. Clear the curs and we will talk.' };
    return { say: 'Friend! Bottles, charms and maps, at a fair price for a fair face.' };
  };
}

// In-page helpers: an event log, teleports, the bots.
const HELPERS = `
window.__twc = (() => {
  const g = () => window.__thornwood;
  const log = [];
  let wired = null;
  const names = ['foe:seen', 'camera:cutin', 'growth:level', 'growth:offer', 'growth:pick', 'ledger:stage', 'ledger:open', 'ledger:flicker', 'person:join', 'person:attack', 'person:discord', 'combat:windup', 'combat:hit', 'combat:down', 'story:beat', 'chapter:end', 'talk:reply', 'item:pickup', 'xp:gain', 'foe:escaped', 'foe:return', 'hud:open'];
  function wire(force = false) {
    const G = g();
    if (wired === G.bus && !force) return;
    wired = G.bus;
    for (const n of names) G.bus.on(n, (e = {}) => {
      const p = G.player;
      const busyNear = n === 'hud:open' && e.id === 'levelup' ? G.entities.all().some((o) => o !== p && o.alive && o.team !== 'player' && o.busy && String(o.busy.kind).startsWith('attack:') && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 8) : null;
      log.push({ n, t: G.loop.time, id: e.id, beat: e.beat, kind: e.kind || e.target?.kind, who: (e.attacker || e.person || e.entity || e.foe)?.id, whoKind: (e.attacker || e.person || e.entity || e.foe)?.kind, at: e.at, hitAt: e.hitAt, source: e.source, stage: e.stage, first: e.first, level: e.level, amount: e.amount, reason: e.reason, busyNear, item: e.item, ending: e.ending });
    });
  }
  function place(x, z, face = 0) {
    const p = g().player;
    p.pos.x = p.prev.x = x;
    p.pos.z = p.prev.z = z;
    p.facing = p.prevFacing = face;
    g().rig.snap();
  }
  let bot = null;
  function fight(type = 'varied', seed = 3) {
    const G = g();
    const turned = () => G.people.list().filter((e) => e.alive && !e.removed && G.people.settled()[e.id] === 'fighting');
    bot = window.__twBots.createBot(type, { seed, targets: (game) => [...game.entities.ofKind('foe'), ...turned()] });
    G.ai.test.bot = bot.step;
  }
  function stop() {
    const G = g();
    G.ai.test.bot = null;
    for (const a of ['light', 'heavy', 'roll', 'guard']) G.input.inject(a, false);
    G.player.intent.move.x = G.player.intent.move.z = 0;
    bot = null;
  }
  return { wire, log, place, fight, stop, since: (t) => log.filter((x) => x.t >= t) };
})();
`;

async function open(size, query, init = null) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  // the free mouse (the first version's aim): the captured mouse's path is proto_3d_check.mjs's
  await page.goto(base + query + '&mouselock=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  await page.addScriptTag({ content: botsJs });
  await page.addScriptTag({ content: HELPERS });
  await page.evaluate(() => window.__twc.wire());
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const G = (page, fn, arg) => page.evaluate(fn, arg);
const T = (page) => G(page, () => window.__thornwood.loop.time);
const since = (page, t) => G(page, (t) => window.__twc.since(t), t);
const st = (page) =>
  G(page, () => {
    const g = window.__thornwood;
    return {
      t: g.loop.time,
      beat: g.story.beat,
      panels: g.hud.panels(),
      paused: g.paused,
      session: g.session,
      level: g.growth.level,
      points: g.growth.points,
      stage: g.ledger.stage,
      p: { x: g.player.pos.x, z: g.player.pos.z, hp: g.player.hp, alive: g.player.alive },
      hunter: g.people.get('hunter') ? { kind: g.people.get('hunter').kind, x: g.people.get('hunter').pos.x, z: g.people.get('hunter').pos.z } : null,
      foes: g.ai.foes().map((f) => ({ id: f.id, kind: f.data.ai.kind, name: f.name, alive: f.alive, mode: f.data.ai.mode, x: f.pos.x, z: f.pos.z })),
      errors: g.errors.slice(),
    };
  });
// Wait (on the game's clock, in slices) until fn(page state) holds, or cap seconds of game time.
async function until(page, fn, arg, capSec = 30) {
  const t0 = await T(page);
  const w0 = Date.now();
  for (;;) {
    if (await G(page, fn, arg)) return true;
    const t = await T(page);
    // game time, or wall time while a card holds the game (never forever)
    if (t - t0 >= capSec || ((await G(page, () => window.__thornwood.paused)) && Date.now() - w0 >= capSec * 1000) || Date.now() - w0 >= capSec * 8000) return false;
    await gameWait(page, 250);
    // a pausing card that is not part of the step (a level-up pick): take its first card with 1
    const top = await G(page, () => window.__thornwood.hud.top()?.id || null);
    if (top === 'levelup' && !(await G(page, () => window.__twcHoldPicks))) await page.keyboard.press('Digit1');
  }
}
// A level-up pick opens at the next lull of a fight (it may pop a moment after a teleport): take
// every waiting pick with key 1 (a real key), then make sure no other pops up.
async function settlePicks(page) {
  let quiet = 0;
  for (let i = 0; i < 16 && quiet < 3; i++) {
    const top = await G(page, () => window.__thornwood.hud.top()?.id || null);
    if (top === 'levelup') {
      quiet = 0;
      await page.keyboard.press('Digit1');
    } else quiet++;
    await gameWait(page, 150);
  }
}
const inRect = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const summary = { gl, sizes: {} };

for (const size of SIZES) {
  const tag = `@${size.name}`;
  const { ctx, page, errors } = await open(size, '?seed=11&chat=standin', standIn);
  await G(page, () => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  await page.addScriptTag({ content: botsJs });
  await page.addScriptTag({ content: HELPERS });
  await G(page, () => window.__twc.wire());
  const box = await G(page, () => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const S = { size: size.name };

  // ---- 1. the title card, the how-to ----
  let s = await st(page);
  const cards = await G(page, () => [...document.querySelectorAll('.tw-panel[data-panel]')].map((b) => `${b.dataset.panel}:${[...b.classList].filter((c) => c.startsWith('tw-card-')).join('+')}`));
  check(`title${tag}: one title card (tw-card-chapter), the game held`, s.panels.length === 1 && s.panels[0] === 'title' && s.paused && cards.length === 1 && /tw-card-chapter/.test(cards[0]), cards.join(' '));
  const noFoe = s.foes.length === 0 && (await G(page, () => window.__thornwood.entities.all().every((e) => e.kind !== 'foe' && !/placeholder/i.test(e.name || ''))));
  check(`title${tag}: no placeholder foe or person; past the gate only the forest`, noFoe, `foes ${s.foes.length}; people ${(await G(page, () => window.__thornwood.people.list().map((e) => e.name))).join(', ')}`);
  check(`title${tag}: no word of the Ledger anywhere on the page`, !/ledger/i.test(await G(page, () => document.body.innerText)) && !(await G(page, () => !!document.querySelector('.tw-ledger-chip'))));
  await shot(page, `c-title${tag}`);
  await page.click('.tw-panel[data-panel="title"] .tw-btn-primary');
  await gameWait(page, 300);
  const how = await G(page, () => {
    const b = document.querySelector('.tw-panel[data-panel="howto"]');
    return b ? { cls: b.className, map: !!b.querySelector('[data-world="keymap"]'), text: b.innerText } : null;
  });
  check(`howto${tag}: one how-to (tw-card-howto) with WORLD's key map, no Ledger`, how && /tw-card-howto/.test(how.cls) && how.map && !/ledger/i.test(how.text) && (await G(page, () => window.__thornwood.hud.panels().length)) === 1, how ? how.text.slice(0, 80) : 'none');
  await shot(page, `c-howto${tag}`);
  await page.click('.tw-panel[data-panel="howto"] .tw-btn-primary');
  await gameWait(page, 600);
  s = await st(page);
  check(`begin${tag}: Begin starts the chapter at the edge; the quest line shows`, !s.paused && s.beat === 'edge' && (await G(page, () => !!document.querySelector('.tw-slot-quest .tw-quest'))), `beat ${s.beat}, t ${s.t.toFixed(1)}`);

  // ---- 2. walk with W; L sleeps ----
  const z0 = s.p.z;
  await page.mouse.move(box.x + box.w / 2, box.y + box.h * 0.35);
  await page.keyboard.down('KeyW');
  await gameWait(page, 900);
  await page.keyboard.up('KeyW');
  s = await st(page);
  check(`walk${tag}: W walks the player north`, s.p.z > z0 + 1, `z ${z0.toFixed(1)} -> ${s.p.z.toFixed(1)}`);
  await page.keyboard.press('KeyL');
  await gameWait(page, 200);
  s = await st(page);
  check(`ledger${tag}: L opens nothing at the start (stage 0, no sigil)`, s.stage === 0 && !s.panels.includes('ledger') && !(await G(page, () => !!document.querySelector('.tw-ledger-chip'))));

  // ---- 3. the people: the hunter (E, typing), the peddler (Enter), pop-ups vs the quest line ----
  const nearPerson = (id, dz = -1.4) => G(page, ([id, dz]) => {
    const g = window.__thornwood;
    const e = g.people.get(id);
    window.__twc.place(e.pos.x, e.pos.z + dz, 0);
    g.player.facing = Math.atan2(e.pos.x - g.player.pos.x, e.pos.z - g.player.pos.z);
  }, [id, dz]);
  await nearPerson('hunter');
  await gameWait(page, 400);
  const hint = await G(page, () => document.querySelector('.tw-slot-prompt.tw-on')?.innerText || '');
  check(`talk${tag}: near the hunter, the E hint`, /Talk to Isolde/i.test(hint), hint);
  await page.keyboard.press('KeyE');
  await gameWait(page, 300);
  const zt = (await st(page)).p.z;
  await page.keyboard.type('I promise I will clear the curs from your snare line.', { delay: 8 });
  await page.keyboard.press('Enter');
  const rep1 = await page.waitForFunction(() => document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-them').length >= 3, null, { timeout: 15000 }).then(() => true, () => false);
  const rs1 = (await since(page, 0)).filter((x) => x.n === 'talk:reply');
  s = await st(page);
  check(`talk${tag}: E opens the chat; typed words never walk; the stand-in Claude answers`, rep1 && Math.abs(s.p.z - zt) < 0.05 && rs1.some((x) => x.source === 'stand-in'), `replies ${rs1.map((x) => x.source).join(',')}`);
  await shot(page, `c-talk-hunter${tag}`);
  await page.keyboard.press('Escape');
  await gameWait(page, 200);
  check(`talk${tag}: Esc closes the chat (not a pause)`, !(await st(page)).panels.includes('talk') && !(await st(page)).paused);
  await nearPerson('peddler');
  await gameWait(page, 400);
  await page.keyboard.press('Enter');
  await gameWait(page, 300);
  const pedOpen = (await st(page)).panels.includes('talk');
  const gifts = (await since(page, 0)).filter((x) => x.n === 'item:pickup').map((x) => x.item);
  check(`talk${tag}: Enter opens the peddler's chat; he gives a draught and a map`, pedOpen && gifts.includes('draught') && gifts.includes('map'), gifts.join(','));
  await page.keyboard.type('What do you sell?', { delay: 8 });
  await page.keyboard.press('Enter');
  await gameWait(page, 900);
  await page.keyboard.press('Escape');
  await gameWait(page, 200);
  // pop-ups (their words) never cover the quest line: sample them, and force one onto it
  {
    await G(page, () => {
      const g = window.__thornwood;
      const r = document.querySelector('.tw-slot-quest').getBoundingClientRect();
      const c = document.querySelector('canvas').getBoundingClientRect();
      const nx = ((r.left + r.right) / 2 / c.width) * 2 - 1;
      const ny = -(((r.top + r.bottom) / 2 / c.height) * 2 - 1);
      // a point in the world that projects onto the middle of the quest line
      const v = new g.three.THREE.Vector3(nx, ny, 0.6).unproject(g.three.camera);
      g.hud.popup('A word that would sit on the quest line', { at: { x: v.x, y: v.y, z: v.z }, height: 0, rise: 0, ms: 3000 });
      for (const e of g.people.list()) g.hud.popup(`${e.name.split(' ')[0]} says something long enough to matter`, { at: e, ms: 3000, rise: 0.25, height: 2.1 });
    });
    let worst = 0;
    let samples = 0;
    for (let i = 0; i < 8; i++) {
      await gameWait(page, 150);
      const o = await G(page, () => {
        const q = document.querySelector('.tw-slot-quest').getBoundingClientRect();
        return [...document.querySelectorAll('.tw-pop')].filter((n) => n.style.visibility !== 'hidden').map((n) => {
          const r = n.getBoundingClientRect();
          return Math.max(0, Math.min(r.right, q.right) - Math.max(r.left, q.left)) * Math.max(0, Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top));
        });
      });
      samples += o.length;
      worst = Math.max(worst, ...o, 0);
      if (i === 1) await shot(page, `c-popups${tag}`);
    }
    check(`popups${tag}: speech pop-ups never overlap the quest line`, samples > 0 && worst === 0, `${samples} pop-up samples, worst overlap ${worst.toFixed(0)} px²`);
  }

  // ---- 4. the path: the curs; the hunter keeps her word's reward and joins ----
  await G(page, () => window.__twc.place(1.0, 9.6, 0));
  await page.keyboard.down('KeyW');
  await gameWait(page, 1500);
  await page.keyboard.up('KeyW');
  s = await st(page);
  const curs = s.foes.filter((f) => f.kind === 'bramble');
  check(`path${tag}: walking past the gate starts the path; the Bramble Curs wait`, s.beat === 'path' && curs.length === 3 && curs.every((f) => f.name === 'Bramble Cur'), `beat ${s.beat}, ${curs.map((f) => f.name).join(', ')}`);
  let tf = await T(page);
  await G(page, () => window.__twc.place(-0.5, 24, 0));
  await G(page, () => window.__twc.fight('varied', 4));
  // a real click too: a left click is a swing
  await page.mouse.move(box.x + box.w / 2, box.y + box.h * 0.42);
  await page.mouse.down({ button: 'left' });
  await gameWait(page, 60);
  await page.mouse.up({ button: 'left' });
  const cursDown = await until(page, () => window.__thornwood.ai.foes().filter((f) => f.data.ai.kind === 'bramble').every((f) => !f.alive || f.removed), null, 70);
  await G(page, () => window.__twc.stop());
  let ev = await since(page, tf);
  check(`path${tag}: the curs fought down (bot through the game's input)`, cursDown, `downs ${ev.filter((x) => x.n === 'combat:down' && x.whoKind === 'foe').length}, ${((await T(page)) - tf).toFixed(0)} s`);
  if (!cursDown) await G(page, () => window.__thornwood.ai.foes().forEach((f) => f.data.ai.kind === 'bramble' && f.alive && window.__thornwood.combat.damage(f, 999, { source: window.__thornwood.player })));
  await gameWait(page, 400);
  s = await st(page);
  const joined = (await since(page, 0)).some((x) => x.n === 'person:join' && x.who === 'hunter');
  check(`people${tag}: the snare line cleared and the word kept: the hunter joins`, joined && s.hunter?.kind === 'ally', `hunter ${s.hunter?.kind}`);
  const lv = (await since(page, 0)).filter((x) => x.n === 'hud:open' && x.id === 'levelup');
  if (lv.length) check(`levelup${tag}: the pick opened at a lull (no blow mid-swing near)`, lv.every((x) => x.busyNear === false), lv.map((x) => x.busyNear).join(','));

  // ---- 5. the clearing: the goblin, one cut-in, the hunter beside you, a level-up pick ----
  await until(page, () => !window.__thornwood.rig.cutting, null, 6); // the last cur's finishing shot runs out
  await gameWait(page, 1500); // (WORLD starts no lesser cut-in within 1.2 s of the last: a walk takes longer)
  await settlePicks(page); // the pick that waited for the lull after the curs
  await G(page, () => {
    // the banners as shown (their fade runs on the wall clock: at 4 fps one can be gone before we look)
    const g = window.__thornwood;
    window.__twcBanners = [];
    const b = g.hud.banner;
    g.hud.banner = (o) => (window.__twcBanners.push([o.kicker, o.title, o.sub].filter(Boolean).join(' | ')), b(o));
  });
  tf = await T(page);
  await G(page, () => window.__twc.place(0, 31.5, 0));
  await until(page, () => window.__twc.log.some((x) => x.n === 'foe:seen' && x.whoKind === 'foe' && /gob/i.test(String(window.__thornwood.entities.get(x.who)?.name))), null, 8);
  await gameWait(page, 1800);
  ev = await since(page, tf);
  s = await st(page);
  const gob = s.foes.find((f) => f.kind === 'goblin');
  const cutsAtSight = ev.filter((x) => x.n === 'camera:cutin');
  const banner = (await G(page, () => window.__twcBanners.join(' / '))) || (await G(page, () => document.querySelector('.tw-slot-banner')?.innerText || ''));
  check(`clearing${tag}: the goblin is met; one cut-in (WORLD's) and the THREAT banner`, s.beat === 'clearing' && gob && cutsAtSight.length === 1 && /Thornwood Goblin/.test(banner) && ev.some((x) => x.n === 'foe:seen' && x.first), `cut-ins ${cutsAtSight.length}; banner ${banner.replace(/\n/g, ' | ')}`);
  await shot(page, `c-goblin${tag}`);
  check(`ledger${tag}: still asleep when the goblin is met (${(s.t / 60).toFixed(1)} min of play)`, s.stage === 0);
  // the fight: a first-timer's habit; the Ledger's four-minute gate fast-forwarded (test hook)
  tf = await T(page);
  await G(page, () => {
    window.__thornwood.ledger.test.fastForward(240);
    window.__twc.fight('habit', 5);
  });
  const woke = await until(page, () => window.__thornwood.ledger.stage >= 1, null, 60);
  ev = await since(page, tf);
  const wake = ev.find((x) => x.n === 'ledger:stage' && x.stage === 1);
  s = await st(page);
  // why not, when it does not: the goblin, what its model has, the lull
  const why = woke
    ? ''
    : JSON.stringify(
        await G(page, () => {
          const g = window.__thornwood;
          const gob = g.ai.foes().find((f) => f.data.ai.kind === 'goblin');
          const snap = gob ? g.ai.snapshot(gob.id) : null;
          const f = gob ? g.ledger.test.core.foes.get(gob.id) : null;
          return { t: +g.loop.time.toFixed(1), play: +g.ledger.test.core.playTime.toFixed(1), gob: gob ? { alive: gob.alive, removed: !!gob.removed, mode: gob.data.ai.mode, hp: Math.round(gob.hp), d: +Math.hypot(gob.pos.x - g.player.pos.x, gob.pos.z - g.player.pos.z).toFixed(1) } : null, samples: snap?.samples, core: f ? { ...f } : null, lull: g.ledger.test.lull(), scale: g.loop.timeScale, cutting: !!g.rig.cutting, panels: g.hud.panels() };
        }),
      );
  // a goblin that got away unbeaten before it woke: the Ledger waits for its return fight (§10.1,
  // round 2's join: it is still to be met); that is checked once the chapter has gone on
  const gotAway = !woke && (await since(page, tf)).some((x) => x.n === 'foe:escaped');
  if (gotAway) console.log(`   ledger${tag}: the goblin got away before the Ledger woke; its return fight is checked below ${why}`);
  else check(`ledger${tag}: it wakes in the goblin's fight, once the model has learned (Whispers)`, woke && wake && s.foes.some((f) => f.kind === 'goblin'), wake ? `at ${(wake.t / 60).toFixed(2)} min of game time` : `did not wake ${why}`);
  if (woke) {
    await gameWait(page, 1200);
    await shot(page, `c-awaken${tag}`);
    const lines = await G(page, () => {
      const g = window.__thornwood;
      const snap = g.ai.learners().map((id) => g.ai.snapshot(id)).filter(Boolean);
      const keys = new Set(snap.flatMap((x) => x.observations.map((o) => o.key)));
      return g.ledger.lines().map((l) => ({ text: l.text, ok: !l.obsKey || keys.has(l.obsKey) }));
    });
    check(`ledger${tag}: its lines read the real opponent model`, lines.length > 0 && lines.every((l) => l.ok), lines.map((l) => l.text).slice(0, 2).join(' / '));
    await G(page, () => window.__thornwood.ledger.close());
    await page.keyboard.press('KeyL');
    await gameWait(page, 250);
    const lOpen = await G(page, () => window.__thornwood.ledger.isOpen());
    await page.keyboard.press('KeyL');
    await gameWait(page, 250);
    check(`ledger${tag}: from now on L opens and closes its window`, lOpen && !(await G(page, () => window.__thornwood.ledger.isOpen())) && (await G(page, () => !!document.querySelector('.tw-ledger-chip'))));
  }
  // the hunter at your side: her own readable blows at the goblin
  await G(page, () => window.__twc.fight('varied', 6));
  const beaten = await until(page, () => !window.__thornwood.ai.foes().some((f) => f.data.ai.kind === 'goblin' && f.alive) || !!window.__thornwood.story.note(), null, 90);
  ev = await since(page, tf);
  const hw = ev.filter((x) => x.n === 'combat:windup' && x.who === 'hunter');
  check(`ally${tag}: the hunter fights beside you with readable blows`, hw.length >= 1 && hw.every((x) => x.hitAt - x.at >= 0.35 - 1e-6), `${hw.length} of her wind-ups`);
  const picks = ev.filter((x) => x.n === 'growth:pick').length + (await since(page, 0)).filter((x) => x.n === 'growth:pick' && x.t < tf).length;
  const opens = (await since(page, 0)).filter((x) => x.n === 'hud:open' && x.id === 'levelup');
  check(`levelup${tag}: level-ups pause for the pick at a lull; key 1 picks`, picks >= 1 && opens.length >= 1 && opens.every((x) => x.busyNear === false), `${opens.length} picks opened, ${picks} taken, level ${(await st(page)).level}`);
  if (!beaten) {
    // the goblin fled: it comes back within the minute; finish what the bot started
    await until(page, () => window.__thornwood.ai.foes().some((f) => f.data.ai.kind === 'goblin' && f.alive && f.data.ai.mode !== 'flee'), null, 70);
  }
  const finished = await until(page, () => !!window.__thornwood.story.note(), null, 60);
  await G(page, () => window.__twc.stop());
  if (!finished) await G(page, () => window.__thornwood.ai.foes().forEach((f) => f.data.ai.kind === 'goblin' && f.alive && window.__thornwood.combat.damage(f, 999, { source: window.__thornwood.player })));
  check(`goblin${tag}: beaten (or caught) in the fight`, finished, finished ? 'by the fight' : 'finished by the check');
  // stats and gear change the fight: a point in Strength (C, the + button) raises the blow
  await gameWait(page, 1500);
  await settlePicks(page);
  await page.keyboard.press('KeyC');
  await gameWait(page, 200);
  const dmg0 = await G(page, () => window.__thornwood.mods.value('player', 'damage', 3));
  const plus = await page.$('.tw-char-plus[data-stat="strength"]:not([disabled])');
  if (plus) await plus.click();
  await gameWait(page, 150);
  const dmg1 = await G(page, () => window.__thornwood.mods.value('player', 'damage', 3));
  await page.keyboard.press('Escape');
  await gameWait(page, 150);
  check(`growth${tag}: a point in Strength (C, a click) makes the light swing hit harder`, !plus || dmg1 > dmg0, plus ? `damage ${dmg0} -> ${dmg1}` : 'no point to spend');
  await page.keyboard.press('KeyI');
  await gameWait(page, 200);
  const inv = await G(page, () => ({ open: window.__thornwood.hud.isOpen('inventory'), worn: Object.values(window.__thornwood.growth.equipped()).filter(Boolean).map((i) => i.name) }));
  await shot(page, `c-gear${tag}`);
  await page.keyboard.press('Escape');
  await gameWait(page, 150);
  check(`growth${tag}: I shows the gear; Esc closes it`, inv.open && !(await st(page)).panels.includes('inventory'), `worn: ${inv.worn.join(', ') || 'nothing yet'}`);

  // ---- 6. the hook: the sealed note ----
  const note = await G(page, () => window.__thornwood.story.note());
  if (note) {
    await settlePicks(page);
    tf = await T(page);
    await G(page, (n) => window.__twc.place(n.x, n.z - 0.3, 0), note);
    await gameWait(page, 300);
    await settlePicks(page);
    const use = await G(page, () => document.querySelector('.tw-slot-prompt.tw-on')?.innerText || '');
    await page.keyboard.press('KeyE');
    await until(page, () => window.__thornwood.hud.isOpen('hook'), null, 8);
    ev = await since(page, tf);
    const hookCuts = ev.filter((x) => x.n === 'camera:cutin');
    const hookCard = await G(page, () => document.querySelector('.tw-panel[data-panel="hook"]')?.innerText || '');
    check(`hook${tag}: E reads the sealed note: one cut-in, then the hook card`, /sealed note/i.test(use) && hookCuts.length === 1 && /coin pierced by a thorn/i.test(hookCard), `prompt "${use}", cut-ins ${hookCuts.length}`);
    await shot(page, `c-hook${tag}`);
    await page.click('.tw-panel[data-panel="hook"] .tw-btn-primary');
    await gameWait(page, 300);
  } else check(`hook${tag}: the sealed note`, false, 'no note');

  // ---- 7. the reckoning: the peddler slips away or strikes; the end card ----
  await G(page, () => window.__twc.place(1, 6, Math.PI));
  await gameWait(page, 800);
  await settlePicks(page);
  s = await st(page);
  check(`reckoning${tag}: back at the edge, the reckoning`, s.beat === 'reckoning', s.beat);
  tf = await T(page);
  // walk up to him: he slips off toward the road, and cornered he strikes
  await G(page, () => {
    const g = window.__thornwood;
    const p = g.people.get('peddler');
    if (p) window.__twc.place(p.pos.x - 1.2, p.pos.z, Math.PI / 2);
  });
  await until(page, () => window.__twc.log.some((x) => x.n === 'person:attack' && x.who === 'peddler') || window.__thornwood.people.settled().peddler === 'gone', null, 12);
  await G(page, () => window.__twc.fight('varied', 7));
  const ended = await until(page, () => window.__thornwood.story.beat === 'end', null, 90);
  await G(page, () => window.__twc.stop());
  ev = await since(page, tf);
  const pw = ev.filter((x) => x.n === 'combat:windup' && (x.who === 'peddler' || x.who === 'bandit'));
  check(`reckoning${tag}: a person who turns on you fights with readable wind-ups`, pw.length === 0 || pw.every((x) => x.hitAt - x.at >= 0.35 - 1e-6), `${pw.length} wind-ups (${[...new Set(pw.map((x) => `${x.who}:${x.kind}`))].join(', ')})`);
  const flick = (await since(page, 0)).filter((x) => x.n === 'ledger:flicker');
  check(`ledger${tag}: Truth-sense never flickers before its stage`, flick.length === 0 || (await st(page)).stage >= 4, `${flick.length} flickers at stage ${(await st(page)).stage}`);
  if (!ended) await until(page, () => window.__thornwood.story.beat === 'end', null, 30);
  await gameWait(page, 1500);
  // a pick that waited for the lull after the last blow: the end card stays the one card
  if ((await G(page, () => window.__thornwood.hud.isOpen('levelup')))) await settlePicks(page);
  const endCard = await G(page, () => {
    const b = document.querySelector('.tw-panel[data-panel="end"]');
    return b ? { cls: b.className, text: b.innerText, count: document.querySelectorAll('.tw-panel[data-panel]').length, ids: [...document.querySelectorAll('.tw-panel[data-panel]')].map((x) => x.dataset.panel) } : null;
  });
  if (gotAway) {
    const all = await since(page, 0);
    const esc = all.find((x) => x.n === 'foe:escaped');
    const ret = all.find((x) => x.n === 'foe:return' && esc && x.t > esc.t);
    const wk = all.find((x) => x.n === 'ledger:stage' && x.stage === 1);
    check(`ledger${tag}: the goblin got away before it woke; it wakes in the goblin's return fight`, esc && ret && wk && wk.t >= ret.t, JSON.stringify({ escaped: esc?.t, returned: ret?.t, woke: wk?.t }));
  }
  // the end card is drawn over the Ledger's window when that is open (round 1's verifier B): count
  // the cards and panels besides it
  const others = endCard ? endCard.ids.filter((id) => id !== 'ledger').length : 0;
  check(`end${tag}: one end card (tw-card-end) with the open question`, endCard && /tw-card-end/.test(endCard.cls) && /Who is the thorn\?/.test(endCard.text) && others === 1, endCard ? `${endCard.text.split('\n').slice(0, 2).join(' / ')} [${endCard.ids.join(',')}]` : 'no end card');
  await shot(page, `c-end${tag}`);
  const before = await st(page);
  S.chapterMinutes = +(before.t / 60).toFixed(2);
  S.level = before.level;
  S.stage = before.stage;
  const savedMemory = await G(page, () => !!localStorage.getItem('thornwood:goblin-memory'));

  // ---- 8. Play again (a click) keeps only the Ledger's stage and the goblin's memory ----
  await page.click('.tw-panel[data-panel="end"] .tw-btn-primary');
  await gameWait(page, 800);
  const again = await st(page);
  const kept = await G(page, () => ({ stage: window.__thornwood.ledger.stage, bag: window.__thornwood.growth.inventory().length, level: window.__thornwood.growth.level, memory: !!localStorage.getItem('thornwood:goblin-memory') }));
  check(`again${tag}: Play again starts a new session at the edge, keeping the Ledger's stage and nothing else`, again.session === 2 && again.beat === 'edge' && kept.stage === before.stage && kept.level === 1 && kept.bag === 0 && kept.memory === savedMemory && again.panels.length === 0, `stage ${before.stage} -> ${kept.stage}, level ${before.level} -> ${kept.level}, goblin memory ${savedMemory} -> ${kept.memory}`);
  await G(page, () => window.__twc.wire(true)); // Play again cleared every listener

  // ---- 9. Esc everywhere ----
  await page.keyboard.press('Escape');
  await gameWait(page, 200);
  let a = await st(page);
  const tP = a.t;
  await gameWait(page, 300);
  const b2 = await st(page);
  await shot(page, `c-pause${tag}`);
  await page.keyboard.press('Escape');
  await gameWait(page, 300);
  const c = await st(page);
  check(`esc${tag}: Esc pauses (time stops); Esc again resumes`, a.panels.includes('pause') && a.paused && b2.t === tP && !c.paused && !c.panels.length, `pause ${a.panels.join(',')} -> ${c.panels.join(',') || 'none'}`);
  await nearPerson('bandit');
  await gameWait(page, 300);
  await page.keyboard.press('KeyE');
  await gameWait(page, 300);
  const typing = await G(page, () => document.activeElement?.classList.contains('tw-input'));
  await page.keyboard.press('Escape');
  await gameWait(page, 200);
  a = await st(page);
  check(`esc${tag}: Esc while typing in the chat closes the chat, not the game`, typing && !a.panels.includes('talk') && !a.paused, `focus in the box ${typing}`);
  await page.keyboard.press('KeyC');
  await gameWait(page, 150);
  const cOpen = (await st(page)).panels.includes('character');
  await page.keyboard.press('Escape');
  await gameWait(page, 150);
  check(`esc${tag}: every panel closes with Esc (C)`, cOpen && !(await st(page)).panels.includes('character'));

  const cost = await G(page, () => window.__thornwood.loop.stats);
  S.cpuMs = +cost.cpuMs.toFixed(2);
  S.fps = +cost.fps.toFixed(1);
  const all = [...errors, ...(await st(page)).errors.map((e) => `${e.where}: ${e.message}`)];
  check(`errors${tag}: no page error, no system error`, all.length === 0, all.slice(0, 3).join(' | ') || `cpu ${S.cpuMs} ms/frame, ${S.fps} fps (software)`);
  summary.sizes[size.name] = S;
  await ctx.close();

  // ---- 10. the offline path ----
  {
    const { ctx: ctx2, page: p2, errors: e2 } = await open(size, '?seed=12&chat=offline&skipintro');
    await G(p2, () => {
      const g = window.__thornwood;
      const e = g.people.get('peddler');
      window.__twc.place(e.pos.x, e.pos.z - 1.4, 0);
    });
    await gameWait(p2, 400);
    await p2.keyboard.press('KeyE');
    await gameWait(p2, 300);
    await p2.keyboard.type('Hello there, what do you sell?', { delay: 8 });
    await p2.keyboard.press('Enter');
    const got = await p2.waitForFunction(() => document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-them').length >= 3, null, { timeout: 15000 }).then(() => true, () => false);
    const off = await G(p2, () => ({ mark: !!document.querySelector('.tw-panel[data-panel="talk"] .tw-offline-tag'), last: [...document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-them .tw-line-text')].pop()?.innerText || '', online: window.__thornwood.people.chatStatus().online }));
    check(`offline${tag}: without Claude the peddler answers in his own lines, marked offline`, got && off.mark && !off.online && off.last.length > 3, off.last.slice(0, 80));
    await p2.click('.tw-panel[data-panel="talk"] .tw-talk-claude');
    await gameWait(p2, 300);
    const setOpen = await G(p2, () => window.__thornwood.hud.isOpen('settings'));
    await shot(p2, `c-offline${tag}`);
    await p2.keyboard.press('Escape');
    await gameWait(p2, 200);
    check(`offline${tag}: the chat's Claude… button opens Settings at Claude, and Esc closes it`, setOpen && !(await G(p2, () => window.__thornwood.hud.isOpen('settings'))));
    check(`offline${tag}: no page error`, e2.length === 0, e2.slice(0, 2).join(' | '));
    await ctx2.close();
  }
}

await browser.close();
server.close();

const pass = rows.filter((r) => r.ok).length;
const md = ['| step | pass/fail | evidence |', '|---|---|---|', ...rows.map((r) => `| ${r.step} | ${r.ok ? 'pass' : 'FAIL'} | ${r.evidence.replace(/\|/g, '/')} |`)].join('\n');
console.log(`\n${md}\n\n${pass}/${rows.length} passed. Screenshots, proto_chapter_check.json and .md in ${OUT}`);
await writeFile(path.join(OUT, 'proto_chapter_check.json'), JSON.stringify({ summary, rows }, null, 2));
await writeFile(path.join(OUT, 'proto_chapter_check.md'), `${md}\n`);
process.exit(pass === rows.length ? 0 : 1);
