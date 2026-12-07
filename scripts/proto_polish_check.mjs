// Thornwood Edge, round 2 polish in the browser (proto/DESIGN.md §6.3, §8, §9.2, §10.1, §10.4,
// §11): the built game in Chromium at 1280x720 and 1920x1080, keyboard and mouse.
//
//   1. the Ledger wakes in the quiet after a goblin fight that ended before minute 4, with the
//      past-tense lines of the real model (never before 240 s of play);
//   2. a later run with stage IV kept: the peddler's first reply flickers (before any hook);
//   3. speech: at most two over the scene, the newest first; nothing over a card (the pause card,
//      the end card) or the chat; the E prompt and the person card out of sight under a card;
//   4. a person between the lens and the player thins (the follow camera, a cut-in from above, the
//      hook's own cut-in with the hunter at your side);
//   5. two level-ups at once: "1 more waiting", then a short beat before the second card;
//   6. a foe out of sight winding up at you: a small red mark at the screen's edge.
//
//   node scripts/proto_polish_check.mjs [--no-build] [--dist proto] [--out DIR] [--sizes 720,1080]
//        [--only ledger,truth,speech,see,hook,picks,mark] [--tag after]
//
// `--dist proto-before` runs the same scenes on another built copy (dist/<name>/index.html), for
// before-and-after screenshots: there the new checks are expected to fail. Every wait is on the
// game's own clock (scripts/proto_wait.mjs). The Ledger's four-minute gate is fast-forwarded
// through its test hook (game.ledger.test), which a player never sees. Heavy: run it alone.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-polish-check');
const DIST = opt('--dist') || 'proto';
const TAG = opt('--tag') || (DIST === 'proto' ? 'after' : 'before');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
const ONLY = (opt('--only') || 'ledger,truth,speech,see,hook,picks,mark').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build') && DIST === 'proto') {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}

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
  rows.push({ step, ok: !!ok, evidence: String(evidence).replace(/\s+/g, ' ').slice(0, 260) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${step}${evidence ? ` — ${String(evidence).replace(/\s+/g, ' ').slice(0, 260)}` : ''}`);
};

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/dist/${DIST}/`;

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
console.log(`WebGL: ${gl}; build: dist/${DIST} (${TAG})`);

function standIn() {
  window.__thornwoodStandIn = async (req) => {
    await new Promise((r) => setTimeout(r, 80));
    const who = /You are ([A-Z][a-z]+ [A-Z][a-z]+)/.exec(req.task)?.[1] || 'someone';
    if (/Ambrose/.test(who)) return { say: 'Friend! The forest path is quite safe, I walk it every week.' };
    return { say: 'Mm.' };
  };
}

const HELPERS = `
window.__twp = (() => {
  const g = () => window.__thornwood;
  const log = [];
  let wired = null;
  const said = [];
  function wire() {
    const G = g();
    if (wired === G.bus) return;
    wired = G.bus;
    // every line said aloud over someone (a person's words: their pop-ups stand 2.1 m up)
    const pop = G.hud.popup;
    G.hud.popup = (t, o = {}) => {
      if (o.height === 2.1) said.push({ text: t, t: G.loop.time });
      return pop(t, o);
    };
    for (const n of ['ledger:stage', 'ledger:flicker', 'ledger:open', 'growth:offer', 'growth:pick', 'person:discord', 'combat:windup', 'hud:open', 'hud:close', 'camera:cutin'])
      G.bus.on(n, (e = {}) => log.push({ n, t: G.loop.time, id: e.id, stage: e.stage, personId: e.personId, level: e.level, who: e.attacker?.id }));
  }
  function place(x, z, face = 0) {
    const p = g().player;
    p.pos.x = p.prev.x = x;
    p.pos.z = p.prev.z = z;
    p.facing = p.prevFacing = face;
    g().rig.snap();
  }
  function put(e, x, z, face) {
    e.pos.x = e.prev.x = x;
    e.pos.z = e.prev.z = z;
    if (face != null) e.facing = e.prevFacing = face;
  }
  // the visible pop-ups: text, box, strength (its own opacity times its layer's)
  function pops() {
    const layer = document.querySelector('.tw-popups');
    const lo = layer ? +getComputedStyle(layer).opacity : 1;
    return [...document.querySelectorAll('.tw-pop')].map((n) => {
      const r = n.getBoundingClientRect();
      const cs = getComputedStyle(n);
      return { text: n.textContent, say: n.classList.contains('tw-pop-say'), older: n.classList.contains('tw-pop-older'), o: +(+cs.opacity * lo).toFixed(2), shown: cs.visibility !== 'hidden' && +cs.opacity * lo > 0.3, r: { left: r.left, right: r.right, top: r.top, bottom: r.bottom } };
    });
  }
  function seen(sel) {
    const n = document.querySelector(sel);
    if (!n) return false;
    const cs = getComputedStyle(n);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && n.getBoundingClientRect().height > 0;
  }
  return { wire, log, said, place, put, pops, seen, since: (t) => log.filter((x) => x.t >= t) };
})();
`;

async function open(size, query, init = null) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(base + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 60000 });
  await page.addScriptTag({ content: HELPERS });
  await page.evaluate(() => window.__twp.wire());
  await page.mouse.move(size.w / 2, size.h * 0.3);
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const G = (page, fn, arg) => page.evaluate(fn, arg);
const T = (page) => G(page, () => window.__thornwood.loop.time);
const wall = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(page, fn, arg, capSec = 20, { picks = true } = {}) {
  const w0 = Date.now();
  for (;;) {
    if (await G(page, fn, arg)) return true;
    if (Date.now() - w0 > capSec * 6000) return false;
    await gameWait(page, 200);
    if (picks && (await G(page, () => window.__thornwood.hud.top()?.id || null)) === 'levelup') await page.keyboard.press('Digit1');
  }
}
const overlapArea = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

const summary = { gl, dist: DIST, tag: TAG, sizes: {} };

for (const size of SIZES) {
  const tag = `${TAG}@${size.name}`;
  const S = (summary.sizes[size.name] = {});

  // ---------------------------------------------------------------- 1. the Ledger's late wake
  if (ONLY.includes('ledger')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    // the goblin fights you at the edge: held still (no brain), it watches your swings (the real
    // model hears the real token events) until it has truly learned you
    const gid = await G(page, () => {
      const g = window.__thornwood;
      const p = g.player;
      window.__twp.place(0, -1.5, 0);
      const gob = g.ai.spawn('goblin', { x: 0, z: 1.2 });
      gob.data.ai.mode = 'hold';
      gob.facing = gob.prevFacing = Math.PI;
      p.facing = p.prevFacing = 0;
      return gob.id;
    });
    for (let i = 0; i < 10; i++) {
      await G(page, (id) => {
        const g = window.__thornwood;
        g.bus.emit('player:token', { token: 'light', at: g.loop.time, dist: 2.7, sinceWindup: null, combo: 1, mash: false, foeId: id });
      }, gid);
      await gameWait(page, 350);
    }
    const learned = await G(page, (id) => {
      const g = window.__thornwood;
      const f = g.ledger.test.core.foes.get(id);
      const s = g.ai.snapshot(id);
      return { samples: s?.samples, trues: f?.trues, fought: f?.fought, play: g.ledger.test.core.playTime, stage: g.ledger.stage };
    }, gid);
    check(`ledger@${tag}: the goblin learned you in its fight before minute 4 (asleep)`, learned.samples >= 6 && learned.trues >= 1 && learned.fought !== false && learned.play < 240 && learned.stage === 0, JSON.stringify(learned));
    // the fight ends early: beaten (the note drops; its level-ups are taken with 1)
    await G(page, (id) => {
      const g = window.__thornwood;
      const gob = g.entities.get(id);
      g.combat.damage(gob, 999, { source: g.player, kind: 'light' });
    }, gid);
    await gameWait(page, 1500);
    await until(page, () => !window.__thornwood.hud.panels().length && !window.__thornwood.rig.cutting, null, 15);
    const early = await G(page, () => ({ stage: window.__thornwood.ledger.stage, play: window.__thornwood.ledger.test.core.playTime }));
    check(`ledger@${tag}: fight over before 240 s of play: still asleep`, early.stage === 0 && early.play < 240, JSON.stringify(early));
    // minute 4 passes (the test hook moves the Ledger's play clock; nobody else's)
    await G(page, () => {
      const g = window.__thornwood;
      g.ledger.test.fastForward(240 - g.ledger.test.core.playTime + 0.5);
      window.__twp.place(-2, -4, 0); // a step away from the body, at the edge
    });
    const t0 = await T(page);
    const woke = await until(page, () => window.__thornwood.ledger.stage >= 1, null, 12);
    await shot(page, `ledger-wake-${tag}`);
    const at = await G(page, () => ({ play: window.__thornwood.ledger.test.core.playTime, moment: document.querySelector('.tw-ledger-moment')?.innerText || '' }));
    check(`ledger@${tag}: it wakes in the quiet after minute 4, with its own moment`, woke && at.play >= 240 && /kept account while you fought/i.test(at.moment.replace(/\s+/g, ' ')), `woke ${woke} at ${at.play.toFixed(1)} s of play; "${at.moment.replace(/\s+/g, ' ').slice(0, 90)}"`);
    S.ledger = { woke, play: +at.play.toFixed(1), gameDelay: +((await T(page)) - t0).toFixed(1) };
    if (woke) {
      await until(page, () => window.__thornwood.hud.isOpen('ledger'), null, 8, { picks: false });
      await gameWait(page, 2600);
      await shot(page, `ledger-window-${tag}`);
      const lines = await G(page, (id) => {
        const g = window.__thornwood;
        const s = g.ai.snapshot(id);
        return { lines: g.ledger.lines(), keys: s.observations.map((o) => o.key), alive: s.alive, dom: document.querySelector('.tw-panel[data-panel="ledger"]')?.innerText || '' };
      }, gid);
      const ok = lines.lines.length > 0 && lines.lines.every((l) => lines.keys.includes(l.obsKey) && /^It (watched|learned|measured|heard|listened)\b/.test(l.text));
      check(`ledger@${tag}: its words are what the model watched, told in the past`, ok && lines.alive === false && /while you fought/i.test(lines.dom), lines.lines.map((l) => `${l.obsKey}: ${l.text}`).join(' | '));
      S.ledger.lines = lines.lines.map((l) => l.text);
    }
    check(`ledger@${tag}: no page errors`, errors.length === 0 && !(await G(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2. Truth-sense, a later run
  if (ONLY.includes('truth')) {
    const init = {
      fn: (v) => {
        try {
          if (!sessionStorage.getItem('__twp_once')) {
            localStorage.setItem('thornwood:ledger', v);
            sessionStorage.setItem('__twp_once', '1');
          }
        } catch {
          /* no storage */
        }
        window.__thornwoodStandIn = async (req) => {
          await new Promise((r) => setTimeout(r, 80));
          return { say: /Ambrose/.test(req.task) ? 'Friend! The forest path is quite safe, I walk it every week.' : 'Mm.' };
        };
      },
      arg: JSON.stringify({ v: 1, stage: 4, meter: 0, outadapts: 0, savedAt: 1 }),
    };
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11&chat=standin', init);
    const st0 = await G(page, () => ({ stage: window.__thornwood.ledger.stage, beat: window.__thornwood.story.beat }));
    await G(page, () => {
      const g = window.__thornwood;
      const e = g.people.get('peddler');
      window.__twp.place(e.pos.x, e.pos.z - 1.4, 0);
    });
    await gameWait(page, 400);
    await page.keyboard.press('KeyE');
    await gameWait(page, 300);
    const t0 = await T(page);
    await page.keyboard.type('Good evening. Is the forest path safe?', { delay: 6 });
    await page.keyboard.press('Enter');
    const got = await page.waitForFunction(() => window.__twp.log.some((x) => x.n === 'ledger:flicker'), null, { timeout: 15000 }).then(
      () => true,
      () => false,
    );
    await wall(300);
    await shot(page, `truth-later-${tag}`);
    const ev = await G(page, (t) => window.__twp.since(t), t0);
    const fl = ev.filter((x) => x.n === 'ledger:flicker');
    const sigil = await G(page, () => !!document.querySelector('.tw-ledger-chip.tw-ledger-flicker') || !!document.querySelector('.tw-ledger-flicker'));
    check(`truth@${tag}: stage IV kept: the peddler's first reply flickers at the edge, before any hook (the Ledger remembers)`, st0.stage === 4 && st0.beat === 'edge' && got && fl.length >= 1 && fl[0].personId === 'peddler' && sigil, `stage ${st0.stage}, beat ${st0.beat}, flickers ${fl.map((f) => f.personId).join(',')}`);
    S.truth = { flicker: got };
    check(`truth@${tag}: no page errors`, errors.length === 0, errors.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 3. speech
  if (ONLY.includes('speech')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    // passing close to each of the three at the edge, they hail you; the hunter then asks her
    // favour (the story's 'path' notice): four lines from three speakers in a few seconds
    for (const id of ['hunter', 'peddler', 'bandit']) {
      await G(page, (id) => {
        const e = window.__thornwood.people.get(id);
        window.__twp.place(e.pos.x, e.pos.z - 1.6, 0);
      }, id);
      await gameWait(page, 220);
    }
    await G(page, () => {
      window.__thornwood.people.notice('path');
      window.__twp.place(0.5, -5.5, 0);
    });
    await gameWait(page, 350);
    const pops = await G(page, () => window.__twp.pops());
    const said = await G(page, () => window.__twp.said.map((x) => x.text));
    const shown = pops.filter((p) => p.shown);
    await shot(page, `speech-edge-${tag}`);
    check(`speech@${tag}: at most two lines over the scene, the newest at full strength`, said.length >= 4 && shown.length <= 2 && shown.some((p) => p.o >= 0.95 && p.text === said[said.length - 1]), `${said.length} said, ${shown.length} shown: ${pops.map((p) => `${p.o}:${p.text.slice(0, 24)}`).join(' | ')}`);
    S.speech = { said: said.length, shown: shown.length };
    // a card (the pause card, Esc): nothing over it, no E prompt, no person card
    await G(page, () => {
      const g = window.__thornwood;
      const e = g.people.get('hunter');
      window.__twp.place(e.pos.x + 0.4, e.pos.z - 1.6, 0);
      for (const p of g.people.list()) g.hud.popup(`${p.name.split(' ')[0]}: a word before the card`, { at: p, ms: 6000, rise: 0.25, height: 2.1, className: 'tw-pop-say', group: 'say', max: 2 });
    });
    await gameWait(page, 300);
    const before = { prompt: await G(page, () => window.__twp.seen('.tw-slot-prompt')), person: await G(page, () => window.__twp.seen('.tw-slot-person .tw-people-card')) };
    await page.keyboard.press('Escape');
    await wall(700);
    const under = await G(page, () => ({ top: window.__thornwood.hud.top()?.id, pops: window.__twp.pops().filter((p) => p.shown).length, prompt: window.__twp.seen('.tw-slot-prompt'), person: window.__twp.seen('.tw-slot-person .tw-people-card') }));
    await shot(page, `speech-pause-${tag}`);
    check(`speech@${tag}: under the pause card no words, no E prompt, no person card`, before.prompt && before.person && under.top === 'pause' && under.pops === 0 && !under.prompt && !under.person, `before: prompt ${before.prompt}, card ${before.person}; under ${under.top}: pops ${under.pops}, prompt ${under.prompt}, card ${under.person}`);
    await page.keyboard.press('Escape');
    await gameWait(page, 300);
    // the end card (same classes as the story's): four people's words were in the air
    await G(page, () => {
      const g = window.__thornwood;
      for (const p of [...g.people.list(), g.player]) g.hud.popup(`${(p.name || 'You').split(' ')[0]}: the last word`, { at: p, ms: 6000, rise: 0.25, height: 2.1, className: 'tw-pop-say', group: 'say', max: 2 });
      g.hud.card({ id: 'end-check', kicker: 'End of Chapter One', title: 'The cart and the clearing', className: 'tw-card-chapter tw-card-end', lines: ['Ambrose Tull’s cart rattles off into the dark, toward the south road.', { html: '<span class="tw-end-question">Who is the thorn?</span>' }], buttons: [{ label: 'Play again', primary: true }, { label: 'Stay a while' }] });
    });
    await wall(800);
    const endc = await G(page, () => ({ pops: window.__twp.pops().filter((p) => p.shown).length, prompt: window.__twp.seen('.tw-slot-prompt'), person: window.__twp.seen('.tw-slot-person .tw-people-card') }));
    await shot(page, `speech-end-${tag}`);
    check(`speech@${tag}: under the end card no words, no E prompt, no person card`, endc.pops === 0 && !endc.prompt && !endc.person, JSON.stringify(endc));
    await G(page, () => window.__thornwood.hud.closePanel('end-check'));
    await gameWait(page, 300);
    // the chat: words never sit under it
    await G(page, () => {
      const e = window.__thornwood.people.get('hunter');
      window.__twp.place(e.pos.x, e.pos.z - 1.4, 0);
    });
    await gameWait(page, 300);
    await page.keyboard.press('Enter');
    await gameWait(page, 400);
    await G(page, () => {
      const g = window.__thornwood;
      const r = document.querySelector('.tw-panel[data-panel="talk"]').getBoundingClientRect();
      const c = document.querySelector('canvas').getBoundingClientRect();
      const nx = ((r.left + r.right) / 2 / c.width) * 2 - 1;
      const ny = -(((r.top + r.bottom) / 2 / c.height) * 2 - 1);
      const v = new g.three.THREE.Vector3(nx, ny, 0.6).unproject(g.three.camera);
      g.hud.popup('Corvin: a word that would sit under the chat', { at: { x: v.x, y: v.y, z: v.z }, height: 0, rise: 0, ms: 4000, className: 'tw-pop-say', group: 'say', max: 2 });
    });
    let worst = 0;
    let samples = 0;
    for (let i = 0; i < 5; i++) {
      await gameWait(page, 150);
      const o = await G(page, () => {
        const r = document.querySelector('.tw-panel[data-panel="talk"]')?.getBoundingClientRect();
        return r ? window.__twp.pops().filter((p) => p.shown).map((p) => ({ p: p.r, r: { left: r.left, right: r.right, top: r.top, bottom: r.bottom } })) : [];
      });
      samples += o.length;
      for (const x of o) worst = Math.max(worst, overlapArea(x.p, x.r));
      if (i === 1) await shot(page, `speech-chat-${tag}`);
    }
    check(`speech@${tag}: no words under the chat`, samples > 0 && worst === 0, `${samples} samples, worst overlap ${worst.toFixed(0)} px²`);
    check(`speech@${tag}: no page errors`, errors.length === 0 && !(await G(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 4. the see-through
  if (ONLY.includes('see')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    // the hunter between the lens and the player: the player two strides on, up the camera's line
    await G(page, () => {
      const g = window.__thornwood;
      const h = g.people.get('hunter');
      const yaw = g.rig.yaw;
      window.__twp.place(h.pos.x + Math.sin(yaw) * 2.2, h.pos.z + Math.cos(yaw) * 2.2, yaw);
    });
    await gameWait(page, 900);
    await G(page, () => window.__thornwood.pause('check'));
    await wall(1800);
    const a1 = await G(page, () => +(window.__thornwood.people.get('hunter').fx.alpha ?? 1).toFixed(2));
    await shot(page, `see-follow-${tag}`);
    check(`see@${tag}: the hunter between the lens and the player thins (follow camera)`, a1 <= 0.5, `hunter alpha ${a1}`);
    // she steps aside: whole again
    await G(page, () => {
      const g = window.__thornwood;
      const h = g.people.get('hunter');
      window.__twp.put(h, h.pos.x + 3.2, h.pos.z + 2.2);
    });
    await wall(1500);
    const a2 = await G(page, () => +(window.__thornwood.people.get('hunter').fx.alpha ?? 1).toFixed(2));
    check(`see@${tag}: off the line she is whole again`, a2 === 1, `hunter alpha ${a2}`);
    // a cut-in from above (WORLD's hook framing): she stands on the lens's line to the player
    await G(page, () => window.__thornwood.resume('check'));
    await G(page, () => {
      const g = window.__thornwood;
      const p = g.player;
      g.world.shot('hook', { pos: { x: p.pos.x + 0.8, y: 0, z: p.pos.z + 0.9 } });
    });
    await gameWait(page, 1100);
    await G(page, () => {
      const g = window.__thornwood;
      g.pause('check');
      const c = g.three.camera.position;
      const p = g.player.pos;
      const h = g.people.get('hunter');
      window.__twp.put(h, p.x + (c.x - p.x) * 0.38, p.z + (c.z - p.z) * 0.38, Math.atan2(p.x - c.x, p.z - c.z));
    });
    await wall(1800);
    const a3 = await G(page, () => ({ a: +(window.__thornwood.people.get('hunter').fx.alpha ?? 1).toFixed(2), cut: window.__thornwood.rig.cutting }));
    await shot(page, `see-cutin-${tag}`);
    check(`see@${tag}: in a cut-in from above, the hunter on the lens's line thins too`, a3.a <= 0.5, JSON.stringify(a3));
    S.see = { follow: a1, aside: a2, cutin: a3.a };
    await G(page, () => window.__thornwood.resume('check'));
    check(`see@${tag}: no page errors`, errors.length === 0 && !(await G(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 4b. the hook, with the hunter at your side
  // Round 1's hook shot: the hunter, walking with you, filled the bottom of the screen and hid the
  // player in WORLD's hook cut-in. Here she earns her place by deeds (her snare line cleared, a
  // beaten goblin spared where she sees it), then the note is read with E.
  if (ONLY.includes('hook')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    const gid = await G(page, () => {
      const g = window.__thornwood;
      const h = g.people.get('hunter');
      window.__twp.place(h.pos.x + 1.5, h.pos.z + 2.5, 0);
      const gob = g.ai.spawn('goblin', { x: h.pos.x + 1.5, z: h.pos.z + 4.6 });
      gob.data.ai.mode = 'hold';
      g.people.notice('rats-cleared');
      return gob.id;
    });
    await gameWait(page, 300);
    await G(page, (id) => {
      const g = window.__thornwood;
      g.combat.damage(g.entities.get(id), 999, { source: g.player, kind: 'light' });
    }, gid);
    await gameWait(page, 900);
    await G(page, (id) => window.__thornwood.combat.spare(window.__thornwood.entities.get(id)), gid);
    const joined = await until(page, () => window.__thornwood.people.get('hunter')?.kind === 'ally' && !window.__thornwood.hud.panels().length && !window.__thornwood.rig.cutting, null, 25);
    const note = await G(page, () => window.__thornwood.story.note());
    if (joined && note) {
      await G(page, (n) => window.__twp.place(n.x, n.z - 1.4, 0), note);
      await gameWait(page, 1800);
      await settle();
      await page.keyboard.press('KeyE');
      const samples = [];
      for (let i = 0; i < 8; i++) {
        await gameWait(page, 160);
        samples.push(await G(page, () => ({ cut: window.__thornwood.rig.cutting, a: +(window.__thornwood.people.get('hunter').fx.alpha ?? 1).toFixed(2), thin: window.__thornwood.world.debug().seeThrough?.thin ?? null, top: window.__thornwood.hud.top()?.id || null })));
        if (i === 3) await shot(page, `hook-cutin-${tag}`);
      }
      const during = samples.filter((x) => x.cut && !x.top);
      check(`hook@${tag}: in the hook's cut-in the hunter at your side never hides you (thinned while she covers you)`, during.length > 0 && (during.every((x) => !x.thin) || during.some((x) => x.thin && x.a < 0.8)), samples.map((x) => `${x.cut ? 'cut' : '-'}:${x.a}${x.thin ? '*' : ''}`).join(' '));
      S.hook = samples;
      await until(page, () => window.__thornwood.hud.isOpen('hook'), null, 10, { picks: true });
      await wall(500);
      await shot(page, `hook-card-${tag}`);
    } else check(`hook@${tag}: the hunter joined and the note dropped`, false, `joined ${joined}, note ${JSON.stringify(note)}`);
    check(`hook@${tag}: no page errors`, errors.length === 0 && !(await G(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 200));
    await ctx.close();
    async function settle() {
      for (let i = 0; i < 6; i++) {
        if ((await G(page, () => window.__thornwood.hud.top()?.id || null)) === 'levelup') await page.keyboard.press('Digit1');
        await gameWait(page, 250);
      }
    }
  }

  // ---------------------------------------------------------------- 5. two level-ups
  if (ONLY.includes('picks')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    await gameWait(page, 300);
    await G(page, () => window.__thornwood.growth.test.xp(50)); // two levels at once
    await until(page, () => window.__thornwood.hud.isOpen('levelup'), null, 6, { picks: false });
    await wall(400);
    const first = await G(page, () => ({ more: document.querySelector('.tw-pick-more')?.textContent || '', pending: window.__thornwood.growth.pending, title: document.querySelector('.tw-panel[data-panel="levelup"] .tw-panel-title')?.textContent }));
    await shot(page, `picks-first-${tag}`);
    check(`picks@${tag}: the first card says "1 more waiting"`, first.pending === 2 && /1 more waiting/i.test(first.more), JSON.stringify(first));
    const t0 = await T(page);
    await page.keyboard.press('Digit1');
    await wall(250);
    const gap = await G(page, () => ({ open: window.__thornwood.hud.isOpen('levelup'), t: window.__thornwood.loop.time }));
    await shot(page, `picks-beat-${tag}`);
    await until(page, () => window.__thornwood.hud.isOpen('levelup'), null, 8, { picks: false });
    const t1 = await G(page, () => window.__twp.log.filter((x) => x.n === 'growth:offer').map((x) => x.t));
    await wall(300);
    const second = await G(page, () => ({ more: document.querySelector('.tw-pick-more')?.textContent || '', title: document.querySelector('.tw-panel[data-panel="levelup"] .tw-panel-title')?.textContent }));
    await shot(page, `picks-second-${tag}`);
    const beat = t1.length >= 2 ? t1[t1.length - 1] - t0 : -1;
    check(`picks@${tag}: a short beat of play between the two cards, then the second (nothing more waiting)`, !gap.open && beat >= 0.75 && !second.more, `beat ${beat.toFixed(2)} s of game time; second "${second.title}" ${second.more || '(no more)'}`);
    S.picks = { more: first.more, beat: +beat.toFixed(2) };
    await page.keyboard.press('Digit1');
    check(`picks@${tag}: no page errors`, errors.length === 0 && !(await G(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 200));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 6. the edge mark
  if (ONLY.includes('mark')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    await G(page, () => window.__twp.place(-1, -5, 0));
    await gameWait(page, 600);
    // a cur behind you (toward the lens, under the bottom of the view), winding up a bite at you
    const mk = async (dx, dz, name) => {
      await G(page, ([dx, dz]) => {
        const g = window.__thornwood;
        const p = g.player;
        const yaw = g.rig.yaw;
        // dx: to the camera's right, dz: away from the camera (screen up)
        const x = p.pos.x + dz * Math.sin(yaw) - dx * Math.cos(yaw);
        const z = p.pos.z + dz * Math.cos(yaw) + dx * Math.sin(yaw);
        const cur = g.ai.spawn('bramble', { x, z });
        cur.data.ai.mode = 'hold';
        cur.facing = cur.prevFacing = Math.atan2(p.pos.x - x, p.pos.z - z);
        g.loop.timeScale = 0.05; // slow motion so a 0.36 s wind-up can be seen and photographed
        g.combat.attack(cur, 'bite', { aim: { x: p.pos.x, z: p.pos.z } });
        window.__twpCur = cur;
      }, [dx, dz]);
      await wall(900);
      const m = await G(page, () => {
        const ms = [...document.querySelectorAll('.tw-fight-mark')].filter((n) => !n.hidden && getComputedStyle(n).display !== 'none');
        const r = ms[0]?.getBoundingClientRect();
        return { n: ms.length, at: r ? { x: Math.round((r.left + r.right) / 2), y: Math.round((r.top + r.bottom) / 2) } : null, phase: window.__thornwood.combat.phaseOf(window.__twpCur) };
      });
      await shot(page, `mark-${name}-${tag}`);
      await G(page, () => {
        const g = window.__thornwood;
        g.loop.timeScale = 1;
        g.entities.remove(window.__twpCur);
      });
      await gameWait(page, 700);
      return m;
    };
    const behind = await mk(0.3, -2.4, 'behind');
    check(`mark@${tag}: a cur winding up behind you: one red mark at the bottom edge`, behind.n === 1 && behind.at && behind.at.y > size.h - 70, JSON.stringify(behind));
    const left = await mk(-7.5, 0.5, 'left');
    check(`mark@${tag}: a cur winding up past the left edge: one mark at the left edge`, left.n === 1 && left.at && left.at.x < 70, JSON.stringify(left));
    const seen = await mk(0.8, 2.4, 'seen');
    check(`mark@${tag}: a cur winding up in sight: no mark (its own red glint says it)`, seen.n === 0 && seen.phase === 'windup', JSON.stringify(seen));
    S.mark = { behind: behind.at, left: left.at, seen: seen.n };
    check(`mark@${tag}: no page errors`, errors.length === 0 && !(await G(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 200));
    await ctx.close();
  }
}

await browser.close();
server.close();
const pass = rows.filter((r) => r.ok).length;
console.log(`\n${pass}/${rows.length} passed (${TAG}, dist/${DIST})`);
await writeFile(path.join(OUT, `proto_polish_check-${TAG}.json`), JSON.stringify({ summary, rows }, null, 2));
await writeFile(path.join(OUT, `proto_polish_check-${TAG}.md`), ['| step | result | evidence |', '|---|---|---|', ...rows.map((r) => `| ${r.step} | ${r.ok ? 'PASS' : 'FAIL'} | ${r.evidence.replace(/\|/g, '/')} |`)].join('\n'));
process.exit(pass === rows.length ? 0 : 1);
