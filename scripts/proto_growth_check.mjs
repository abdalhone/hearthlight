// Thornwood Edge, GROWTH's browser check (proto/DESIGN.md §9, §10, §14): the built test game on a
// computer (Chromium at 1280x720 and 1920x1080, keys and the mouse): level up, pick 1 of 3 (keys,
// reroll and a click), spend points in C, pick up and equip gear in I, and watch the Ledger: asleep
// at the start (L does nothing), awakening in a fight once the time has come and the foe's model has
// learned you, growing to Tallies by out-adapting, then Foresight and Truth-sense, kept by Play again.
//
//   node scripts/proto_growth_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//
// Time gates are skipped with the Ledger's test-only hook (game.ledger.test.fastForward); XP for
// the first levels comes from GROWTH's test hook. While FIGHT's and PEOPLE's work is not merged,
// the facts only they publish (ai:intent for Foresight, the sealed note and person:discord for
// Truth-sense) are emitted on the bus here, exactly as their contracts say. Everything else is
// played: real clicks and keys, the real stand-in model learning from them.
// Screenshots at deviceScaleFactor 1 into --out. Exit 1 on a failed check or a page error.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-growth-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}
const require = createRequire(path.join(HERE, 'package.json'));
// FIGHT's bots (merged builds only): the Ledger read against the real opponent model.
let botsJs = null;
try {
  const { existsSync } = await import('node:fs');
  if (existsSync(path.join(HERE, 'proto/src/ai/bots.js'))) {
    const { build } = await import('esbuild');
    botsJs = (await build({ entryPoints: [path.join(HERE, 'proto/src/ai/bots.js')], bundle: true, format: 'iife', globalName: '__twBots', write: false, logLevel: 'silent' })).outputFiles[0].text;
  }
} catch {
  botsJs = null;
}
const { chromium } = require('playwright');
const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);

const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
// Every wait is on the game's own clock (DESIGN §6.6): with the full world in software rendering
// game time runs at half the wall clock or less. PAGE is the page the check works on now.
let PAGE = null;
const { pageWait } = await import(pathToFileURL(path.join(HERE, 'scripts/proto_wait.mjs')).href);
const wait = pageWait(() => PAGE);
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/dist/proto/`;

async function launch() {
  for (const args of [[], ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']]) {
    const browser = await chromium.launch({ args });
    const page = await browser.newPage();
    const gl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
    await page.close();
    if (gl) return browser;
    await browser.close();
  }
  throw new Error('no WebGL in headless Chromium');
}
const browser = await launch();

// A compact readout of GROWTH and the Ledger.
const G = (page) =>
  page.evaluate(() => {
    const g = window.__thornwood;
    const p = g.player;
    return {
      time: g.time,
      paused: g.paused,
      panels: g.hud.panels(),
      level: g.growth.level,
      xp: g.growth.xp,
      points: g.growth.points,
      pending: g.growth.pending,
      stats: g.growth.stats,
      held: g.growth.held().map((c) => c.id),
      bag: g.growth.inventory().map((i) => i.base),
      worn: Object.fromEntries(Object.entries(g.growth.equipped()).map(([k, v]) => [k, v && v.base])),
      damage: g.mods.value(p.id, 'damage', 3),
      stage: g.ledger.stage,
      meter: g.ledger.meter,
      meterMax: g.ledger.meterMax,
      lines: g.ledger.lines().map((l) => l.text),
      blockers: g.ledger.blockers(),
      chip: !!document.querySelector('.tw-ledger-chip'),
      slip: !!document.querySelector('.tw-ledger-slip'),
      moment: !!document.querySelector('.tw-ledger-moment'),
      cards: [...document.querySelectorAll('.tw-pick-card')].map((b) => b.dataset.card),
      errors: g.errors.slice(),
    };
  });

for (const size of SIZES) {
  const tag = `@${size.name}`;
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  PAGE = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${base}?skipintro&seed=7&mouselock=0`, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood?.loop?.stats.frames > 5, null, { timeout: 30000 });
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}${tag}.png`) });
  const press = async (key, ms = 160) => {
    await page.keyboard.press(key);
    await wait(ms);
  };

  // ---- the start: the Ledger does not exist yet ----
  let s = await G(page);
  check(`start${tag}: level 1, the Ledger asleep, no sigil`, s.level === 1 && s.stage === 0 && !s.chip, `stage ${s.stage}`);
  await press('KeyL');
  s = await G(page);
  check(`start${tag}: L does nothing yet`, !s.panels.includes('ledger') && !s.slip, s.panels.join(','));
  await shot('start');

  // ---- level up: the pick pauses; R rerolls once; 2 picks ----
  await page.evaluate(() => window.__thornwood.growth.test.xp(25));
  await wait(250);
  s = await G(page);
  check(`levelup${tag}: a level-up opens the pick and pauses`, s.level === 2 && s.panels.includes('levelup') && s.paused && s.cards.length === 3 && new Set(s.cards).size === 3, s.cards.join(','));
  await shot('levelup');
  const first = s.cards;
  await press('KeyR', 250);
  s = await G(page);
  check(`levelup${tag}: R shows three other cards`, s.cards.length === 3 && s.cards.every((c) => !first.includes(c)), `${first} -> ${s.cards}`);
  const rerolled = s.cards;
  await press('KeyR', 200);
  s = await G(page);
  check(`levelup${tag}: only one reroll`, s.cards.join() === rerolled.join() && (await page.locator('.tw-pick-reroll').count()) === 0);
  await press('Escape', 200);
  s = await G(page);
  check(`levelup${tag}: Esc closes it, the pick waits (a chip reopens it)`, !s.panels.includes('levelup') && !s.paused && s.pending === 1 && (await page.locator('.tw-growth-up').count()) === 1);
  await page.click('.tw-growth-up');
  await wait(200);
  s = await G(page);
  check(`levelup${tag}: the chip reopens the same cards`, s.cards.join() === rerolled.join());
  await press('Digit2', 250);
  s = await G(page);
  check(`levelup${tag}: 2 picks the second card, the game runs again`, s.held[0] === rerolled[1] && !s.panels.includes('levelup') && !s.paused, s.held.join());
  // a click picks too
  await page.evaluate(() => window.__thornwood.growth.test.xp(40));
  await wait(250);
  const c3 = (await G(page)).cards[2];
  await page.click(`.tw-pick-card[data-card="${c3}"]`);
  await wait(200);
  s = await G(page);
  check(`levelup${tag}: a click picks`, s.held.includes(c3) && s.level === 3 && s.points === 4, `${s.held} points ${s.points}`);

  // ---- C: spend points with the mouse ----
  await press('KeyC', 200);
  const dmg0 = (await G(page)).damage;
  await page.click('.tw-char-stat[data-stat="strength"] .tw-char-plus');
  await page.click('.tw-char-stat[data-stat="strength"] .tw-char-plus');
  await page.click('.tw-char-stat[data-stat="vitality"] .tw-char-plus');
  await wait(150);
  s = await G(page);
  check(`character${tag}: + spends points; Strength raises damage`, s.stats.strength === 2 && s.stats.vitality === 1 && s.points === 1 && Math.abs(s.damage - dmg0 - 1) < 1e-9, `str ${s.stats.strength} dmg ${dmg0}->${s.damage}`);
  await page.click('.tw-char-stat[data-stat="vitality"] .tw-char-minus');
  await wait(120);
  s = await G(page);
  check(`character${tag}: − takes back a point spent just now`, s.stats.vitality === 0 && s.points === 2);
  await shot('character');
  await press('Escape');
  check(`character${tag}: Esc closes it`, !(await G(page)).panels.includes('character'));

  // ---- loot: E picks up; an empty slot wears it; I equips from the bag ----
  await page.evaluate(() => window.__thornwood.growth.test.give('hunters-shortsword'));
  await wait(400);
  await shot('loot');
  const hint = await page.evaluate(() => document.querySelector('.tw-slot-prompt')?.textContent || '');
  await press('KeyE', 300);
  s = await G(page);
  check(`loot${tag}: E picks it up and wears it at once`, /Pick up/.test(hint) && s.worn.weapon === 'hunters-shortsword', `hint "${hint}" worn ${s.worn.weapon}`);
  const dmgSword = s.damage;
  await page.evaluate(() => window.__thornwood.growth.test.give('thorn-etched-blade'));
  await wait(300);
  await press('KeyE', 300);
  await press('KeyI', 250);
  s = await G(page);
  check(`gear${tag}: the second blade waits in the bag`, s.bag.includes('thorn-etched-blade') && s.panels.includes('inventory'), s.bag.join());
  await page.click('.tw-gear-bag .tw-gear-tile[data-item]');
  await wait(150);
  await shot('gear');
  await page.click('.tw-gear-equip');
  await wait(200);
  s = await G(page);
  check(`gear${tag}: Equip wears it, the old one goes to the bag, damage rises`, s.worn.weapon === 'thorn-etched-blade' && s.bag.includes('hunters-shortsword') && s.damage > dmgSword, `dmg ${dmgSword} -> ${s.damage}`);
  const icons = await page.evaluate(() => [...document.querySelectorAll('.tw-gear-tile img')].every((i) => i.complete && i.naturalWidth === 16));
  check(`gear${tag}: Hearthlight's item art`, icons);
  await press('KeyI');
  check(`gear${tag}: I closes it`, !(await G(page)).panels.includes('inventory'));

  const realAI = await page.evaluate(() => !window.__thornwood.ai.placeholder);
  if (realAI) {
    await realFight(page, tag, shot);
    await page.evaluate(() => localStorage.clear());
    s = await G(page);
    check(`errors${tag}: no page error, no system error`, errors.length === 0 && s.errors.length === 0, [...errors, ...s.errors.map((e) => e.where + ': ' + e.message)].slice(0, 4).join(' | '));
    await ctx.close();
    continue;
  }

  // ---- the Ledger: a fight with a habit, in the first minutes: still asleep ----
  await page.evaluate(() => {
    const g = window.__thornwood;
    const f = g.ai.foes()[0];
    f.hp = f.hpMax = 9999; // the stand-in's foe must live through the check
  });
  const aimFoe = async () => {
    const at = await page.evaluate(() => {
      const g = window.__thornwood;
      const f = g.ai.foes()[0];
      const p = g.rig.toScreen({ x: f.pos.x, y: 0.8, z: f.pos.z }, innerWidth, innerHeight);
      return { x: p.x, y: p.y, d: Math.hypot(f.pos.x - g.player.pos.x, f.pos.z - g.player.pos.z) };
    });
    await page.mouse.move(at.x, at.y);
    return at;
  };
  // walk toward it until it is close
  for (let i = 0; i < 30; i++) {
    const at = await aimFoe();
    if (at.d < 3) break;
    await page.keyboard.down('KeyW');
    await wait(150);
    await page.keyboard.up('KeyW');
  }
  const swing = async () => {
    const at = await aimFoe();
    await page.mouse.down({ button: 'left' });
    await wait(40);
    await page.mouse.up({ button: 'left' });
    return at;
  };
  for (let i = 0; i < 8; i++) {
    await swing();
    await wait(1550); // each swing opens a new exchange: a habit of opening with a light swing
  }
  s = await G(page);
  const learned = await page.evaluate(() => {
    const g = window.__thornwood;
    const src = g.ledger.test.source();
    const id = src?.learners()[0];
    return id ? src.snapshot(id).samples : 0;
  });
  check(`ledger${tag}: learned you in the first minutes, still asleep`, learned >= 6 && s.stage === 0 && !s.chip, `samples ${learned}, t ${s.time.toFixed(0)} s`);

  // ---- four minutes of play later (the test hook), in the fight: it wakes ----
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__rec = { cutins: 0, stages: [] };
    g.bus.on('camera:cutin', () => window.__rec.cutins++);
    g.bus.on('ledger:stage', (e) => window.__rec.stages.push(e.stage));
    g.ledger.test.fastForward(240);
  });
  await swing();
  await wait(1550);
  await swing();
  await page.waitForFunction(() => window.__thornwood.ledger.stage === 1, null, { timeout: 4000 }).catch(() => {});
  await wait(450);
  s = await G(page);
  const rec = await page.evaluate(() => window.__rec);
  check(`awaken${tag}: it wakes in the fight with a cut-in and its moment`, s.stage === 1 && s.moment && rec.cutins === 1 && rec.stages.join() === '1', `stage ${s.stage} moment ${s.moment} ${JSON.stringify(rec)}`);
  await shot('awaken');
  await wait(1400);
  s = await G(page);
  check(`awaken${tag}: the window opens and its first lines write themselves`, s.panels.includes('ledger') && s.lines.length >= 1 && s.chip && !s.paused, s.lines.join(' / '));
  await wait(1500);
  await shot('whispers');
  await press('KeyL');
  s = await G(page);
  check(`ledger${tag}: L closes it`, !s.panels.includes('ledger'));
  await press('KeyL');
  check(`ledger${tag}: L opens it again`, (await G(page)).panels.includes('ledger'));
  await press('Escape');
  check(`ledger${tag}: Esc closes it`, !(await G(page)).panels.includes('ledger'));

  // ---- Tallies: out-adapt (it expects you to open with a light swing; you open with a roll) ----
  for (let k = 0; k < 12 && (await G(page)).meter < (await G(page)).meterMax; k++) {
    await swing();
    await wait(1550);
    await swing();
    await wait(1550);
    await page.keyboard.press('Space');
    await wait(1550);
  }
  s = await G(page);
  check(`tallies${tag}: out-adapting fills the hidden meter; its time is not yet`, s.meter >= s.meterMax && s.stage === 1 && s.blockers.includes('time'), `meter ${s.meter.toFixed(1)}/${s.meterMax} ${s.blockers}`);
  await page.evaluate(() => window.__thornwood.ledger.test.fastForward(300));
  await page.waitForFunction(() => window.__thornwood.ledger.stage === 2, null, { timeout: 3000 }).catch(() => {});
  await wait(2600);
  s = await G(page);
  const tallyLine = s.lines.find((l) => /has seen you/.test(l)) || '';
  check(`tallies${tag}: Tallies: counts and the plan`, s.stage === 2 && /\d+ times|twice|once/.test(tallyLine), tallyLine);
  if (!s.panels.includes('ledger')) await press('KeyL', 600);
  await wait(1200);
  await shot('tallies');

  // ---- Foresight: (fast-forwarded) and a ghost on FIGHT's ai:intent ----
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.ledger.test.core.outadaptsInStage = g.ledger.test.gates.toForesight.minOutadapts;
    g.ledger.applyCard({ id: 'turnedPage' });
    g.ledger.test.fastForward(240);
  });
  await page.waitForFunction(() => window.__thornwood.ledger.stage === 3, null, { timeout: 3000 }).catch(() => {});
  await wait(3600); // the moment fades first
  const fs = await page.evaluate(() => {
    const g = window.__thornwood;
    const f = g.ai.foes()[0];
    const got = [];
    g.bus.on('ledger:foresight', (e) => got.push(e));
    g.pause('check'); // hold the moment for the screenshot (the ghost lives in game time)
    g.bus.emit('ai:intent', { foeId: f.id, move: 'lunge', against: 'light', confidence: 0.8, at: g.time, actsAt: g.time + 0.45, plan: 'sidestep-first-swing' });
    return { got: got.length, until: got[0]?.until, t: g.time };
  });
  await wait(120);
  await shot('foresight');
  await page.evaluate(() => window.__thornwood.resume('check'));
  check(`foresight${tag}: a ghost shows on a confident commitment, never past the act`, fs.got === 1 && fs.until <= fs.t + 0.45 + 1e-6, JSON.stringify(fs));
  const fs2 = await page.evaluate(() => {
    const g = window.__thornwood;
    const f = g.ai.foes()[0];
    let n = 0;
    const off = g.bus.on('ledger:foresight', () => n++);
    g.bus.emit('ai:intent', { foeId: f.id, move: 'lunge', confidence: 0.9, at: g.time, actsAt: g.time + 0.4 });
    off();
    return n;
  });
  check(`foresight${tag}: a cooldown between ghosts`, fs2 === 0);

  // ---- Truth-sense: never before the hook; then a flicker on PEOPLE's discord ----
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.ledger.applyCard({ id: 'turnedPage' });
    g.ledger.test.fastForward(120);
  });
  await wait(600);
  check(`truth${tag}: no Truth-sense before the hook`, (await G(page)).stage === 3);
  await page.evaluate(() => window.__thornwood.bus.emit('item:pickup', { item: 'sealed-note' }));
  await page.waitForFunction(() => window.__thornwood.ledger.stage === 4, null, { timeout: 3000 }).catch(() => {});
  await wait(2600);
  const fl = await page.evaluate(() => {
    const g = window.__thornwood;
    const got = [];
    g.bus.on('ledger:flicker', (e) => got.push(e));
    g.bus.emit('person:discord', { personId: g.people.list()[0]?.id || 'someone', strength: 0.9, at: g.time });
    return got.length;
  });
  await wait(200);
  s = await G(page);
  check(`truth${tag}: Truth-sense, and a flicker when words and heart part`, s.stage === 4 && fl === 1 && (await page.locator('.tw-ledger-chip.tw-ledger-flicker').count()) === 1);
  if (!s.panels.includes('ledger')) await press('KeyL', 400);
  await shot('truth');

  // ---- Play again keeps the Ledger's stage, nothing else ----
  await page.evaluate(() => window.__thornwood.restart());
  await wait(700);
  s = await G(page);
  check(`again${tag}: Play again keeps the Ledger's stage, nothing of GROWTH`, s.stage === 4 && s.level === 1 && s.bag.length === 0 && !s.worn.weapon && s.chip, `stage ${s.stage} level ${s.level}`);
  await press('KeyL', 300);
  check(`again${tag}: L works from the start`, (await G(page)).panels.includes('ledger'));
  await shot('again');
  const st = await page.evaluate(() => window.__thornwood.loop.stats);
  check(`cost${tag}: frame cost`, st.cpuMs < 8, `cpu ${st.cpuMs.toFixed(2)} ms, max ${st.cpuMaxMs.toFixed(1)}`);
  s = await G(page);
  check(`errors${tag}: no page error, no system error`, errors.length === 0 && s.errors.length === 0, [...errors, ...s.errors.map((e) => e.where + ': ' + e.message)].slice(0, 4).join(' | '));
  await page.evaluate(() => localStorage.clear());
  await ctx.close();
}

// ---- with FIGHT's real AI (a merged build): FIGHT's bots fight the real goblin in stepped game
// time; the Ledger must wake, say only what the real model holds, and show Foresight only on the
// real ai:intent, fairly.
async function realFight(page, tag, shot) {
  if (!botsJs) {
    check(`real${tag}: FIGHT's bots are here`, false, 'proto/src/ai/bots.js missing');
    return;
  }
  await page.addScriptTag({ content: botsJs });
  const r = await page.evaluate(() => {
    const game = window.__thornwood;
    const out = { lines: 0, wrong: [], intents: 0, ghosts: [], stages: [] };
    game.bus.on('ledger:line', (l) => {
      out.lines++;
      const snap = game.ai.snapshot(l.foeId);
      const o = snap?.observations.find((x) => x.key === l.obsKey);
      const line = game.ledger.lines().at(-1);
      if (!o) out.wrong.push(`no observation ${l.obsKey}`);
      else if (l.stage >= 2 && (line.count !== o.count || (line.plan || null) !== (o.plan || null))) out.wrong.push(`${l.text} vs ${o.count}/${o.plan}`);
    });
    game.bus.on('ai:intent', (e) => e.confidence >= 0.6 && out.intents++);
    game.bus.on('ledger:foresight', (e) => out.ghosts.push({ at: game.time, until: e.until }));
    game.bus.on('ledger:stage', (e) => out.stages.push(e.stage));
    game.pause('check');
    const quiet = { toast: game.hud.toast, popup: game.hud.popup, banner: game.hud.banner };
    game.hud.toast = game.hud.popup = game.hud.banner = () => document.createElement('div');
    for (const f of game.ai.foes()) if (f.data?.ai?.kind !== 'goblin') game.entities.remove(f);
    game.ai.forget?.();
    let gob = game.ai.foes().find((f) => f.data?.ai?.kind === 'goblin');
    if (!gob) gob = game.ai.spawn('goblin', { x: game.player.pos.x, z: game.player.pos.z + 6, facing: Math.PI });
    gob.pos.x = game.player.pos.x;
    gob.pos.z = game.player.pos.z + 5;
    game.player.hp = game.player.hpMax = 9999;
    // the goblin grows with what the player carries when it wakes (FIGHT, DESIGN §7.6): grow it
    // for the player as staged here first, so its 9999 below stays (else it wakes at ~50, flees
    // and gets away, and there is no fight left to wake the Ledger in)
    game.ai.test.grow?.(gob);
    gob.hp = gob.hpMax = 9999;
    const run = (type, seconds, until = () => false) => {
      game.ai.test.bot = window.__twBots.createBot(type, { seed: 3 }).step;
      for (let i = 0; i < seconds * 60 && !until(); i++) {
        game.loop.stepOnce(1);
        // a frame's worth of the Ledger's own clock: its moment in a fight holds the fight for 2 s
        // of real time (DESIGN §10.1), and stepping without frames would hold it for ever
        game.ledger.render?.(1, 1 / 60);
        game.player.hp = Math.max(game.player.hp, 100);
        while (game.hud.isOpen('levelup')) game.hud.closePanel('levelup');
      }
      game.ai.test.bot = null;
      for (const a of ['light', 'heavy', 'roll', 'guard']) game.input.inject(a, false);
    };
    run('habit', 60);
    out.early = { stage: game.ledger.stage, samples: game.ai.snapshot(gob.id)?.samples || 0, time: game.time };
    game.ledger.test.fastForward(240);
    run('habit', 30, () => game.ledger.stage >= 1);
    out.awake = { stage: game.ledger.stage, lines: game.ledger.lines().map((l) => l.text) };
    run('varied', 120);
    out.meter = game.ledger.meter;
    game.ledger.applyCard({ id: 'turnedPage' });
    game.ledger.test.fastForward(300);
    run('habit', 20, () => game.ledger.stage >= 2);
    run('habit', 20);
    out.tallies = { stage: game.ledger.stage, lines: game.ledger.lines().filter((l) => l.stage === 2).map((l) => l.text) };
    game.ledger.test.core.outadaptsInStage = game.ledger.test.gates.toForesight.minOutadapts;
    game.ledger.applyCard({ id: 'turnedPage' });
    game.ledger.test.fastForward(240);
    run('habit', 5, () => game.ledger.stage >= 3);
    out.fsStage = { stage: game.ledger.stage, t: game.time, gobHp: gob.hp, gobAlive: gob.alive, mode: gob.data?.ai?.mode, scale: game.loop.timeScale };
    const i0 = out.intents;
    run('habit', 90);
    out.fsIntents = out.intents - i0;
    Object.assign(game.hud, quiet);
    while (game.hud.closeTop());
    game.resume('check');
    out.gob = gob.id;
    return out;
  });
  check(`real${tag}: the real model learns; the Ledger sleeps in the first minutes`, r.early.stage === 0 && r.early.samples >= 6, JSON.stringify(r.early));
  check(`real${tag}: it wakes against the real goblin`, r.awake.stage === 1 && r.awake.lines.length >= 1, r.awake.lines.join(' / '));
  check(`real${tag}: Tallies against the real model: counts and plans`, r.tallies.stage === 2 && r.tallies.lines.some((l) => /once|twice|\d+ times/.test(l)), r.tallies.lines.slice(0, 3).join(' / '));
  check(`real${tag}: every line matched the real snapshot when written`, r.lines >= 3 && r.wrong.length === 0, `${r.lines} lines; ${r.wrong.slice(0, 2).join(' | ')}; meter after the varied bot ${r.meter.toFixed(1)}`);
  const gaps = r.ghosts.slice(1).map((g, i) => g.at - r.ghosts[i].at);
  check(`real${tag}: Foresight on the real ai:intent, short, with a cooldown`, r.ghosts.length >= 1 && r.ghosts.every((g) => g.until - g.at <= 0.9 + 1e-6) && gaps.every((d) => d >= 3 - 1e-6), `${JSON.stringify(r.fsStage)} ${r.ghosts.length} ghosts of ${r.fsIntents} confident intents; gaps ${gaps.map((d) => d.toFixed(1)).join(',')}`);
  // a live ghost for the eye
  const seen = await page.evaluate(
    () =>
      new Promise((res) => {
        const game = window.__thornwood;
        game.ai.test.bot = window.__twBots.createBot('habit', { seed: 9 }).step;
        const off = game.bus.on('ledger:foresight', () => {
          off();
          setTimeout(() => {
            game.pause('shot');
            res(true);
          }, 60);
        });
        // give up after 60 s of GAME time (DESIGN §6.6), not of the wall clock: the ghosts come
        // 6 to 20 s apart (confident intents, then the cooldown)
        const t0 = game.loop.time;
        const tick = () => (game.loop.time - t0 > 60 ? res(false) : setTimeout(tick, 200));
        tick();
      }),
  );
  await shot('real-foresight');
  await page.evaluate(() => {
    const game = window.__thornwood;
    game.ai.test.bot = null;
    for (const a of ['light', 'heavy', 'roll', 'guard']) game.input.inject(a, false);
    game.resume('shot');
  });
  check(`real${tag}: a live ghost`, seen);
  await page.keyboard.press('KeyL');
  await wait(1500);
  await shot('real-ledger');
}

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed; screenshots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
