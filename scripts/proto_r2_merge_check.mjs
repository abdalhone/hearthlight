// Thornwood Edge, round 2's merge in the browser (proto/DESIGN.md §17.1): where the goblin's round
// (predictions, the slip, five new counters) meets the polish round. The built game in Chromium at
// 1280x720 and 1920x1080, keyboard and mouse.
//
//   1. mark: the goblin behind you winds up a lunge where your roll will end (a roll's length
//      from you, as circle-to-roll-side and meet-the-roll aim): a red mark at the screen's edge;
//   2. see: the goblin slipped round to the lens's side of you thins to FIGHT's 0.55 (you are never
//      hidden); a person in front of the goblin you fight thins to 0.4 (its wind-up never hidden);
//   3. past: the Ledger at Tallies, the goblin beaten: what it saw and meant to do, in the past;
//   4. wake: the goblin learned you and got away before minute 4: no wake in the empty clearing
//      while it is away; it comes back (the story's own return) and wakes the Ledger in its fight.
//
//   node scripts/proto_r2_merge_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//        [--only mark,see,past,wake]
//
// Every wait is on the game's own clock (scripts/proto_wait.mjs). The Ledger's four-minute gate
// and the goblin's 45 s away are passed through test hooks (game.ledger.test, loop.stepOnce),
// which a player never sees. Heavy: run it alone.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-r2-merge-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
const ONLY = (opt('--only') || 'mark,see,past,wake').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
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
  rows.push({ step, ok: !!ok, evidence: String(evidence).replace(/\s+/g, ' ').slice(0, 300) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${step}${evidence ? ` — ${String(evidence).replace(/\s+/g, ' ').slice(0, 300)}` : ''}`);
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

const HELPERS = `
window.__twm = (() => {
  const g = () => window.__thornwood;
  const log = [];
  let wired = null;
  function wire() {
    const G = g();
    if (wired === G.bus) return;
    wired = G.bus;
    for (const n of ['ledger:stage', 'foe:escaped', 'foe:return', 'foe:flee', 'combat:windup', 'combat:down'])
      G.bus.on(n, (e = {}) => log.push({ n, t: G.loop.time, stage: e.stage, who: (e.foe || e.attacker || e.entity)?.id, kind: (e.foe || e.attacker || e.entity)?.data?.ai?.kind }));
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
  // a point relative to the player as the camera sees it: dx to the camera's right, dz away from it
  function rel(dx, dz) {
    const G = g();
    const p = G.player;
    const yaw = G.rig.yaw;
    return { x: p.pos.x + dz * Math.sin(yaw) - dx * Math.cos(yaw), z: p.pos.z + dz * Math.cos(yaw) + dx * Math.sin(yaw) };
  }
  // the clearing, staged by the story itself; its curs sent away (this is the goblin's scene)
  function clearing() {
    const G = g();
    if (G.story.beat !== 'clearing') {
      G.story.go('path');
      G.story.go('clearing');
    }
    for (const e of G.entities.ofKind('foe')) if (e.data?.ai?.kind !== 'goblin') G.entities.remove(e);
    G.entities.integrate(0, G.loop.time);
    return G.entities.ofKind('foe').find((e) => e.data?.ai?.kind === 'goblin' && !e.removed);
  }
  // it watches you: light swings, as the real model hears them
  function teach(id, n = 10) {
    const G = g();
    for (let i = 0; i < n; i++) {
      G.loop.stepOnce(30);
      G.bus.emit('player:token', { token: 'light', at: G.loop.time, dist: 2.7, sinceWindup: null, combo: 1, mash: false, foeId: id });
    }
  }
  function marks() {
    return [...document.querySelectorAll('.tw-fight-mark')].filter((n) => !n.hidden && getComputedStyle(n).display !== 'none').map((n) => {
      const r = n.getBoundingClientRect();
      return { x: Math.round((r.left + r.right) / 2), y: Math.round((r.top + r.bottom) / 2) };
    });
  }
  // a level-up pick waiting (the staged clearing gives XP) pauses the game: take each (the first
  // card), as the fight check does, so the scene runs on
  function settle() {
    const G = g();
    for (let i = 0; i < 8 && G.growth && G.growth.pending > 0; i++) {
      const o = G.growth.test.core.offer();
      if (!o || !o.cards.length) break;
      G.growth.pick(o.cards[0].id);
    }
    G.hud.closePanel('levelup');
    return G.hud.panels();
  }
  return { wire, log, place, put, rel, clearing, teach, marks, settle, since: (t) => log.filter((x) => x.t >= t) };
})();
`;

async function open(size, query) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(base + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 60000 });
  await page.addScriptTag({ content: HELPERS });
  await page.evaluate(() => window.__twm.wire());
  await page.mouse.move(size.w / 2, size.h * 0.3);
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const G = (page, fn, arg) => page.evaluate(fn, arg);
const wall = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(page, fn, arg, capSec = 20) {
  const w0 = Date.now();
  for (;;) {
    if (await G(page, fn, arg)) return true;
    if (Date.now() - w0 > capSec * 6000) return false;
    await gameWait(page, 200);
    if ((await G(page, () => window.__thornwood.hud.top()?.id || null)) === 'levelup') await page.keyboard.press('Digit1');
  }
}
const noErrors = async (page, errors, tag) => check(`${tag}: no page errors`, errors.length === 0 && !(await G(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 200));

const summary = { gl, sizes: {} };

for (const size of SIZES) {
  const tag = `@${size.name}`;
  const S = (summary.sizes[size.name] = {});

  // ---------------------------------------------------------------- 1. the mark and a roll's end
  if (ONLY.includes('mark')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    await G(page, () => window.__twm.place(-1, -5, 0));
    await gameWait(page, 600);
    const m = await G(page, () => {
      const g = window.__thornwood;
      const p = g.player;
      const at = window.__twm.rel(0.3, -2.6); // behind you, toward the lens
      const gob = g.ai.spawn('goblin', at);
      gob.data.ai.mode = 'hold';
      // its lunge to where a roll to your left would end: a roll's length away (combat/kit.js
      // ROLL), named for you as FIGHT's AI names it (target, against)
      const end = window.__twm.rel(-3.0, 0);
      gob.facing = gob.prevFacing = Math.atan2(end.x - at.x, end.z - at.z);
      g.loop.timeScale = 0.05; // slow motion so the wind-up can be seen and photographed
      const b = g.combat.attack(gob, 'lunge', { aim: end, target: p.id, against: 'roll-left', plan: 'meet-the-roll', windup: 0.4 });
      window.__twmGob = gob;
      return { aimFromYou: +Math.hypot(end.x - p.pos.x, end.z - p.pos.z).toFixed(2), target: b && b.target };
    });
    await wall(900);
    const seen = await G(page, () => ({ marks: window.__twm.marks(), phase: window.__thornwood.combat.phaseOf(window.__twmGob) }));
    await shot(page, `mark-roll-end${tag}`);
    check(`mark${tag}: the goblin behind you winds up a lunge where your roll will end (${m.aimFromYou} m from you): one mark at the bottom edge`, seen.marks.length === 1 && seen.marks[0].y > size.h - 70 && seen.phase === 'windup' && m.target === 'player', JSON.stringify({ ...m, ...seen }));
    await G(page, () => {
      window.__thornwood.loop.timeScale = 1;
      window.__thornwood.entities.remove(window.__twmGob);
    });
    S.mark = seen.marks[0] || null;
    await noErrors(page, errors, `mark${tag}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2. one see-through
  if (ONLY.includes('see')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    await G(page, () => window.__twm.place(-1, -5, 0));
    await gameWait(page, 600);
    // the goblin slipped round to the lens's side of you, the one you fight
    await G(page, () => {
      const g = window.__thornwood;
      const at = window.__twm.rel(0.15, -1.7);
      const gob = g.ai.spawn('goblin', at);
      gob.data.ai.mode = 'hold';
      window.__twmGob = gob;
    });
    await gameWait(page, 1200);
    const front = await G(page, () => {
      const g = window.__thornwood;
      return { alpha: +(window.__twmGob.fx.alpha ?? 1).toFixed(2), engaged: g.combat.engaged()?.id === window.__twmGob.id, player: +(g.player.fx.alpha ?? 1).toFixed(2) };
    });
    await shot(page, `see-goblin-front${tag}`);
    check(`see${tag}: the goblin between the lens and you thins only to FIGHT's 0.55 (you are never hidden; its glint still reads)`, front.engaged && Math.abs(front.alpha - 0.55) < 0.03 && front.player === 1, JSON.stringify(front));
    // it stands beyond you, and the hunter steps in front of it: she thins, it stays whole
    await G(page, () => {
      const g = window.__thornwood;
      const gob = window.__twmGob;
      const a = window.__twm.rel(1.4, 2.6);
      window.__twm.put(gob, a.x, a.z, Math.PI);
      const hunter = g.entities.ofKind('person').find((e) => /Isolde/.test(e.name || ''));
      const b = window.__twm.rel(1.15, 0.5);
      window.__twm.put(hunter, b.x, b.z, 0);
      window.__twmHunterSpeed = hunter.speed;
      hunter.speed = 0; // she stands on the line a moment (her own walk would take her off it)
      window.__twmHunter = hunter;
    });
    await gameWait(page, 600);
    const behind = await G(page, () => {
      const g = window.__thornwood;
      const h = window.__twmHunter;
      return { hunter: +(h.fx.alpha ?? 1).toFixed(2), goblin: +(window.__twmGob.fx.alpha ?? 1).toFixed(2), engaged: g.combat.engaged()?.id === window.__twmGob.id };
    });
    await shot(page, `see-hunter-before-goblin${tag}`);
    await G(page, () => (window.__twmHunter.speed = window.__twmHunterSpeed));
    check(`see${tag}: a person in front of the goblin you fight thins to 0.4; the goblin stays whole`, behind.engaged && behind.hunter < 0.5 && behind.goblin === 1, JSON.stringify(behind));
    S.see = { front, behind };
    await noErrors(page, errors, `see${tag}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 3. Tallies in the past
  if (ONLY.includes('past')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    const r = await G(page, () => {
      const g = window.__thornwood;
      window.__twm.place(0, -1.5, 0);
      const gob = g.ai.spawn('goblin', { x: 0, z: 1.2 });
      gob.data.ai.mode = 'hold';
      gob.facing = gob.prevFacing = Math.PI;
      window.__twm.teach(gob.id, 40);
      // a stage kept from an earlier run (the test hook), then the goblin is beaten
      g.ledger.test.core.stage = 2;
      g.combat.damage(gob, 9999, { source: g.player, kind: 'light' });
      return gob.id;
    });
    await gameWait(page, 1500);
    await until(page, () => !window.__thornwood.hud.panels().length && !window.__thornwood.rig.cutting, null, 15);
    await G(page, () => window.__thornwood.ledger.open());
    await gameWait(page, 2600);
    const L = await G(page, (id) => {
      const g = window.__thornwood;
      const s = g.ai.snapshot(id);
      return { alive: s.alive, plans: s.observations.filter((o) => o.plan).map((o) => o.plan), lines: g.ledger.lines().filter((l) => l.foeId === id).map((l) => l.text), dom: document.querySelector('.tw-panel[data-panel="ledger"]')?.innerText || '' };
    }, r);
    await shot(page, `past-tallies${tag}`);
    const last = L.lines.slice(-3);
    check(`past${tag}: the goblin beaten, its Tallies tell what it saw and meant to do, in the past`, L.alive === false && last.length > 0 && last.every((t) => /^(It saw|It counted|After )/.test(t) && !/\bwill\b|has seen|has counted/.test(t)) && (!L.plans.length || last.some((t) => /meant to/.test(t))), JSON.stringify({ plans: L.plans, last }));
    S.past = last;
    await noErrors(page, errors, `past${tag}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 4. the wake and a goblin that got away
  if (ONLY.includes('wake')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    const first = await G(page, () => {
      const g = window.__thornwood;
      const gob = window.__twm.clearing();
      const p = g.player;
      window.__twm.place(gob.pos.x, gob.pos.z - 2.6, 0);
      gob.data.ai.mode = 'hold';
      window.__twm.teach(gob.id, 10);
      const f = g.ledger.test.core.foes.get(gob.id);
      // it breaks and runs: you stand far off, so it gets away (FIGHT's own flight and escape)
      gob.data.ai.mode = 'flee';
      window.__twm.place(p.pos.x, p.pos.z - 24, 0);
      return { id: gob.id, samples: f?.samples, trues: f?.trues, fought: f?.fought, play: g.ledger.test.core.playTime };
    });
    await until(page, () => window.__twm.log.some((x) => x.n === 'foe:escaped' && x.kind === 'goblin'), null, 20);
    const away = await G(page, () => {
      const g = window.__thornwood;
      window.__twm.settle();
      g.ledger.test.fastForward(Math.max(0, 241 - g.ledger.test.core.playTime));
      return { escaped: window.__twm.log.some((x) => x.n === 'foe:escaped' && x.kind === 'goblin'), play: g.ledger.test.core.playTime };
    });
    check(`wake${tag}: the goblin learned you and got away before minute 4`, first.samples >= 6 && first.trues >= 1 && first.fought && first.play < 240 && away.escaped, JSON.stringify({ first, away }));
    // the quiet clearing after minute 4, while it is away: no wake
    for (let k = 0; k < 4; k++) {
      await G(page, () => window.__twm.settle());
      await gameWait(page, 1000);
    }
    const quiet = await G(page, () => {
      const g = window.__thornwood;
      const near = g.entities.ofKind('foe').filter((e) => e.alive && Math.hypot(e.pos.x - g.player.pos.x, e.pos.z - g.player.pos.z) < 12).length;
      return { stage: g.ledger.stage, play: +g.ledger.test.core.playTime.toFixed(1), near, panels: g.hud.panels() };
    });
    await shot(page, `wake-away${tag}`);
    check(`wake${tag}: in the quiet after minute 4 while it is away (nothing open, no foe near, the clock running), the Ledger waits for it`, quiet.stage === 0 && quiet.play > 243 && quiet.near === 0 && quiet.panels.length === 0, JSON.stringify(quiet));
    // the story brings it back (45 s of game time, stepped), remembering you; you meet it
    const back = await G(page, () => {
      const g = window.__thornwood;
      for (let i = 0; i < 50 && !window.__twm.log.some((x) => x.n === 'foe:return'); i++) g.loop.stepOnce(60);
      const gob = g.entities.ofKind('foe').find((e) => e.data?.ai?.kind === 'goblin' && e.alive && !e.removed);
      if (!gob) return { back: false };
      gob.data.ai.mode = 'hold';
      window.__twm.place(gob.pos.x, gob.pos.z - 2.6, 0);
      window.__twm.settle();
      window.__twmGob = gob;
      return { back: true, id: gob.id, remembers: !!gob.data.ai.remembers, stage: g.ledger.stage };
    });
    check(`wake${tag}: it comes back, remembering you, and the Ledger has not woken without it`, back.back && back.remembers && back.stage === 0, JSON.stringify(back));
    // its fight: it watches you again, and the Ledger wakes in it
    const t0 = await G(page, () => window.__thornwood.loop.time);
    let woke = false;
    for (let k = 0; k < 12 && !woke; k++) {
      await G(page, (id) => {
        const g = window.__thornwood;
        g.bus.emit('player:token', { token: 'light', at: g.loop.time, dist: 2.6, sinceWindup: null, combo: 1, mash: false, foeId: id });
      }, back.id);
      await gameWait(page, 400);
      await G(page, () => window.__thornwood.ledger.stage < 1 && window.__twm.settle());
      woke = await G(page, () => window.__thornwood.ledger.stage >= 1);
    }
    await gameWait(page, 500);
    await shot(page, `wake-in-fight${tag}`);
    const at = await G(page, (t0) => {
      const g = window.__thornwood;
      const gob = window.__twmGob;
      const ev = window.__twm.log.find((x) => x.n === 'ledger:stage' && x.stage === 1);
      return { stage: g.ledger.stage, at: ev ? +(ev.t - t0).toFixed(1) : null, dist: +Math.hypot(gob.pos.x - g.player.pos.x, gob.pos.z - g.player.pos.z).toFixed(1), alive: gob.alive, moment: (document.querySelector('.tw-ledger-moment')?.innerText || '').replace(/\s+/g, ' ').slice(0, 90) };
    }, t0);
    check(`wake${tag}: it wakes in the fight with the goblin that came back (its own moment, not the quiet's)`, woke && at.alive && at.dist <= 8 && !/kept account while you fought/i.test(at.moment), JSON.stringify(at));
    S.wake = { first, quiet, back, at };
    await noErrors(page, errors, `wake${tag}`);
    await ctx.close();
  }
}

await browser.close();
server.close();
const pass = rows.filter((r) => r.ok).length;
console.log(`\n${pass}/${rows.length} passed`);
await writeFile(path.join(OUT, 'proto_r2_merge_check.json'), JSON.stringify({ summary, rows }, null, 2));
await writeFile(path.join(OUT, 'proto_r2_merge_check.md'), ['| step | result | evidence |', '|---|---|---|', ...rows.map((r) => `| ${r.step} | ${r.ok ? 'PASS' : 'FAIL'} | ${r.evidence.replace(/\|/g, '/')} |`)].join('\n'));
process.exit(pass === rows.length ? 0 : 1);
