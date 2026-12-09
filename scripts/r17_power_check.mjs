// Round 17, the power builder's check (DESIGN §42), played in the built game on a computer with
// keys and the mouse, at 1920x1080 (the author's screen) and 1280x720.
//
//   npm run build && node scripts/r17_power_check.mjs [--only pick,chip,fight,soul,varek,frame] [--sizes big,desk]
//
//   pick:  a level up: the pick opens by itself and pauses the game; R draws three new cards once
//          (a second R does nothing); 2 takes the middle one; the toast names it.
//   chip:  a second level: Esc leaves the pick waiting behind the "Level up" chip; a click on the
//          chip opens it again; 1 takes one; the Character panel (C) lists both in its Cards box.
//   fight: a few cards in a fight with wolves and bandits: the whirl's ring, the crack, a ward ring,
//          a shield (screenshots of what each looks like).
//   soul:  the Hollow Stag under 15%: the prompt ("Hold X"), X held: the pull and its struggle, the
//          soul taken, the soul card pick (key 3), the power on Z used on a bandit.
//   varek: Varek's soul taken is a killing (villager_killed, cause unkindled); Sabeth grieves.
//   frame: the game's own JavaScript per frame in a big fight (30 foes, eight cards, a power).
//
// Screenshots at deviceScaleFactor 1 into $OUT (default screenshots/r17_power). Exit 1 on a failed
// check or a page error.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const ONLY = opt('--only')?.split(',') || ['pick', 'chip', 'fight', 'soul', 'varek', 'frame'];
const SIZES_WANT = opt('--sizes')?.split(',') || ['big', 'desk'];
const OUT = process.env.OUT || opt('--out') || path.join(HERE, 'screenshots/r17_power');
await mkdir(OUT, { recursive: true });

const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);

const SIZES = [
  { name: 'big', w: 1920, h: 1080 },
  { name: 'desk', w: 1280, h: 720 },
].filter((s) => SIZES_WANT.includes(s.name));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await startServer(0);
const url = `http://localhost:${server.address().port}/dist/index.html`;
const browser = await chromium.launch();

async function open(size) {
  const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|net::ERR|Failed to load resource/.test(m.text())) errors.push(`console.error: ${m.text()}`);
  });
  await page.route(/\/voice\/.+\.mp3$/, (r) => r.abort());
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'title', null, { timeout: 60000 });
  await page.evaluate(() => window.__game.newGame());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 60000 });
  await wait(600);
  await quiet(page);
  return { context, page, errors };
}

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

const shot = (page, size, name) => page.screenshot({ path: path.join(OUT, `${size.name}_${name}.png`) });
const visible = (page, sel) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return false;
    for (let p = e; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none') return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }, sel);
const center = (page, sel) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, right: r.right, bottom: r.bottom } : null;
  }, sel);

// Somewhere open in the east fields, away from the village.
async function clearing(page) {
  await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    P.x = 112 * 16 + 8;
    P.y = 88 * 16 + 8;
    g.camera?.snap?.(P);
    for (const e of g.entities.all()) if (e.species && e !== P && Math.hypot(e.x - P.x, e.y - P.y) < 240 && !e.boss) e.removed = true;
  });
  await wait(300);
}

async function levelUp(page) {
  await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const lv = P.level;
    for (let i = 0; i < 400 && P.level === lv; i++) g.combat.giveXp(P, 5);
  });
}

async function pick(size) {
  const { context, page, errors } = await open(size);
  await clearing(page);
  await levelUp(page);
  await page.waitForSelector('.panel-cards', { timeout: 6000 }).catch(() => null);
  const open1 = await visible(page, '.panel-cards');
  check(`${size.name} pick: opens by itself after a level`, open1);
  const paused = await page.evaluate(() => window.__game.paused);
  check(`${size.name} pick: the game is paused`, paused);
  const ids0 = await page.evaluate(() => [...document.querySelectorAll('.panel-cards .lvcard')].map((e) => e.dataset.card));
  check(`${size.name} pick: three different cards`, ids0.length === 3 && new Set(ids0).size === 3, ids0.join(', '));
  const fits = await page.evaluate(() => {
    const r = document.querySelector('.panel-cards')?.getBoundingClientRect();
    return !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  });
  check(`${size.name} pick: the panel fits the screen`, fits);
  await shot(page, size, 'pick_open');
  await page.keyboard.press('r');
  await wait(400);
  const ids1 = await page.evaluate(() => [...document.querySelectorAll('.panel-cards .lvcard')].map((e) => e.dataset.card));
  check(`${size.name} pick: R draws three new ones`, ids1.join() !== ids0.join(), ids1.join(', '));
  await page.keyboard.press('r');
  await wait(300);
  const ids2 = await page.evaluate(() => [...document.querySelectorAll('.panel-cards .lvcard')].map((e) => e.dataset.card));
  check(`${size.name} pick: only once a level`, ids2.join() === ids1.join());
  await shot(page, size, 'pick_rerolled');
  await page.keyboard.press('2');
  await wait(500);
  const got = await page.evaluate(() => window.__game.cards.owned());
  check(`${size.name} pick: 2 takes the middle card`, got.length === 1 && got[0].id === ids1[1], JSON.stringify(got));
  check(`${size.name} pick: the panel closes, the game runs`, !(await visible(page, '.panel-cards')) && !(await page.evaluate(() => window.__game.paused)));
  await shot(page, size, 'pick_taken');
  check(`${size.name} pick: no page error`, !errors.length, errors.slice(0, 3).join(' | '));
  await context.close();
}

async function chip(size) {
  const { context, page, errors } = await open(size);
  await clearing(page);
  await levelUp(page);
  await page.waitForSelector('.panel-cards', { timeout: 6000 }).catch(() => null);
  await page.keyboard.press('3');
  await wait(400);
  await levelUp(page);
  await page.waitForSelector('.panel-cards', { timeout: 6000 }).catch(() => null);
  await page.keyboard.press('Escape');
  await wait(400);
  check(`${size.name} chip: Esc closes the pick`, !(await visible(page, '.panel-cards')));
  check(`${size.name} chip: the Level up chip waits`, await visible(page, '.card-chip'));
  await shot(page, size, 'chip_waiting');
  const c = await center(page, '.card-chip');
  if (c) await page.mouse.click(c.x, c.y);
  await wait(500);
  check(`${size.name} chip: a click opens it again`, await visible(page, '.panel-cards'));
  // The mouse picks too.
  const c1 = await center(page, '.panel-cards .lvcard:nth-child(1)');
  if (c1) await page.mouse.click(c1.x, c1.y);
  await wait(500);
  const n = await page.evaluate(() => window.__game.cards.owned().length);
  check(`${size.name} chip: a click picks`, n === 2, `${n} held`);
  check(`${size.name} chip: the chip is gone`, !(await visible(page, '.card-chip')));
  await page.keyboard.press('c');
  await wait(600);
  const box = await page.evaluate(() => document.querySelectorAll('.chs-cards .chs-card').length);
  check(`${size.name} chip: the Character panel lists the cards`, box === 2, `${box}`);
  await page.evaluate(() => document.querySelector('.chs-cards')?.scrollIntoView());
  await wait(200);
  await shot(page, size, 'character_cards');
  await page.keyboard.press('Escape');
  check(`${size.name} chip: no page error`, !errors.length, errors.slice(0, 3).join(' | '));
  await context.close();
}

async function fight(size) {
  const { context, page, errors } = await open(size);
  await clearing(page);
  await page.evaluate(() => {
    const g = window.__game;
    for (const [id, r] of [['whirl', 3], ['quake', 2], ['wardroll', 1], ['weaveward', 2], ['burstshield', 1], ['wisp', 1], ['froststeps', 1]]) g.cards.held.set(id, r);
    g.player.hp = g.player.maxHp = 999;
  });
  const spawned = await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const make = g.debug?.spawn || null;
    let n = 0;
    for (const [sp, dx, dy] of [['wolf', 22, 0], ['wolf', -24, 6], ['bandit', 10, 24], ['bandit', 60, -10], ['bandit_archer', 120, 30]]) {
      const c = make ? make(sp, P.x + dx, P.y + dy) : g.spawner?.spawnAt?.(sp, P.x + dx, P.y + dy);
      if (c) n++;
    }
    return n;
  });
  check(`${size.name} fight: foes to fight`, spawned >= 3, `${spawned}`);
  // Swing three times (J) and look at the whirl and the crack.
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('j');
    await wait(260);
  }
  await wait(60);
  await shot(page, size, 'fight_ender');
  const zones = await page.evaluate(() => window.__game.cardFx.zones.map((z) => z.kind));
  check(`${size.name} fight: the ender shows (whirl, crack)`, zones.includes('crack') || zones.includes('whirl'), zones.join(','));
  // Roll (Shift): the ward ring and the rime.
  await page.keyboard.down('d');
  await page.keyboard.press('Shift');
  await wait(150);
  await page.keyboard.up('d');
  await wait(150);
  await shot(page, size, 'fight_roll');
  const z2 = await page.evaluate(() => window.__game.cardFx.zones.map((z) => z.kind));
  check(`${size.name} fight: the roll leaves its ward and rime`, z2.includes('ward') && z2.includes('frost'), z2.join(','));
  // A weave (1): the woven shield.
  await page.keyboard.press('1');
  await wait(500);
  const sh = await page.evaluate(() => window.__game.cardFx.shield + window.__game.cardFx.bshield);
  check(`${size.name} fight: a weave wraps a shield`, sh > 0, `${sh}`);
  await shot(page, size, 'fight_shield');
  check(`${size.name} fight: no page error`, !errors.length, errors.slice(0, 3).join(' | '));
  await context.close();
}

async function soul(size, id = 'hollow_stag') {
  const { context, page, errors } = await open(size);
  const ok = await page.evaluate((id) => {
    const g = window.__game;
    const P = g.player;
    P.level = 15;
    g.stats.refresh(P);
    P.hp = P.maxHp = 9999;
    const b = g.bosses.get(id);
    if (!b) return false;
    P.x = b.x + (b.radius || 10) + 26;
    P.y = b.y;
    g.camera?.snap?.(P);
    g.bosses.startFight(id);
    return true;
  }, id);
  check(`${size.name} soul: ${id} in a fight`, ok);
  await page.waitForFunction(() => !window.__game.story?.isPlaying?.() && window.__game.bosses.active, null, { timeout: 20000 }).catch(() => null);
  await quiet(page);
  await page.evaluate((id) => {
    const g = window.__game;
    const b = g.bosses.get(id);
    const P = g.player;
    b.hp = Math.floor(b.maxHp * 0.12);
    P.x = b.x + (b.radius || 10) + 26;
    P.y = b.y;
    P.faceToward(b.x, b.y);
    g.player.invuln = 999;
  }, id);
  await wait(500);
  const prompt = await visible(page, '.soul-prompt');
  const words = await page.evaluate(() => document.querySelector('.soul-prompt .soul-words')?.textContent || '');
  check(`${size.name} soul: the prompt shows under 15%`, prompt && /Hold X/.test(words), words);
  await shot(page, size, 'soul_prompt');
  await page.keyboard.down('x');
  await wait(1200);
  const pulling = await page.evaluate(() => !!window.__game.soulTake.channel);
  check(`${size.name} soul: X held pulls the soul`, pulling);
  await shot(page, size, 'soul_pull');
  await page.waitForFunction(() => Object.keys(window.__game.soulTake.taken).length > 0, null, { timeout: 25000 }).catch(() => null);
  await page.keyboard.up('x');
  const taken = await page.evaluate(() => Object.keys(window.__game.soulTake.taken));
  check(`${size.name} soul: taken`, taken.includes(id), taken.join(','));
  await wait(400);
  await shot(page, size, 'soul_taken');
  await page.waitForSelector('.panel-cards', { timeout: 8000 }).catch(() => null);
  const soulPanel = await page.evaluate(() => document.querySelectorAll('.panel-cards .lvcard-soul').length);
  check(`${size.name} soul: the soul card pick opens with its three`, soulPanel === 3, `${soulPanel}`);
  await shot(page, size, 'soul_cards');
  await page.keyboard.press('3');
  await wait(500);
  const sc = await page.evaluate(() => window.__game.cards.owned().filter((c) => c.id.startsWith('soul_')).length);
  check(`${size.name} soul: 3 takes a soul card`, sc === 1);
  await page.waitForFunction(() => window.__game.bosses.isDefeated?.(Object.keys(window.__game.soulTake.taken)[0]), null, { timeout: 8000 }).catch(() => null);
  check(`${size.name} soul: the boss is dead and beaten`, await page.evaluate((id) => window.__game.bosses.isDefeated(id), id));
  const cf = await page.evaluate(() => window.__game.unkindle?.coldfire?.bar || 0);
  check(`${size.name} soul: coldfire fed`, cf > 0, `${Math.round(cf)}`);
  // The power on Z.
  check(`${size.name} soul: the power's slot shows`, await visible(page, '.soul-slot'));
  await page.evaluate(() => {
    const g = window.__game;
    const P = g.player;
    const mk = g.debug?.spawn;
    if (mk) {
      mk('bandit', P.x + 30, P.y);
      mk('bandit', P.x + 50, P.y + 10);
    }
    g.ui?.closeAll?.();
  });
  await wait(200);
  await page.keyboard.press('z');
  await wait(250);
  await shot(page, size, 'soul_power');
  const cd = await page.evaluate(() => window.__game.soulTake.cooldownLeft());
  check(`${size.name} soul: Z uses the power`, cd > 0, `${cd.toFixed(1)} s cooldown`);
  check(`${size.name} soul: no page error`, !errors.length, errors.slice(0, 3).join(' | '));
  await context.close();
}

async function varek(size) {
  const { context, page, errors } = await open(size);
  await page.evaluate(() => {
    const g = window.__game;
    window.__killed = [];
    g.bus.on('villager_killed', (p) => window.__killed.push({ id: p.id, cause: p.cause }));
    const P = g.player;
    P.level = 15;
    g.stats.refresh(P);
    P.hp = P.maxHp = 9999;
    const b = g.bosses.get('varek');
    P.x = b.x + (b.radius || 10) + 26;
    P.y = b.y;
    g.camera?.snap?.(P);
    g.bosses.startFight('varek');
  });
  await page.waitForFunction(() => !window.__game.story?.isPlaying?.() && window.__game.bosses.active, null, { timeout: 20000 }).catch(() => null);
  await quiet(page);
  await page.evaluate(() => {
    const g = window.__game;
    const b = g.bosses.get('varek');
    for (const a of b.adds) a.removed = true;
    b.hp = Math.floor(b.maxHp * 0.1);
    const P = g.player;
    P.x = b.x + (b.radius || 10) + 26;
    P.y = b.y;
    P.invuln = 999;
  });
  await wait(300);
  await page.keyboard.down('x');
  await page.waitForFunction(() => window.__game.soulTake.taken.varek, null, { timeout: 25000 }).catch(() => null);
  await page.keyboard.up('x');
  // The soul card pick pauses the game; his death plays out once it is made.
  await page.waitForSelector('.panel-cards', { timeout: 8000 }).catch(() => null);
  await shot(page, size, 'varek_soul_cards');
  await page.keyboard.press('1');
  await wait(3500);
  console.log('  varek:', JSON.stringify(await page.evaluate(() => {
    const g = window.__game;
    const b = g.bosses.get('varek');
    return { taken: g.soulTake.taken, why: g.soulTake.why, mode: b?.mode, hp: b && Math.round(b.hp), dead: b?.dead, removed: b?.removed, rec: !!g.murder?.dead?.varek, active: g.bosses.active?.id };
  })));
  const k = await page.evaluate(() => window.__killed);
  check(`${size.name} varek: taking his soul is a killing`, k.some((x) => x.id === 'varek' && x.cause === 'unkindled'), JSON.stringify(k));
  const sab = await page.evaluate(() => !!window.__game.flags.sabeth_grieves);
  check(`${size.name} varek: Sabeth grieves her brother`, sab);
  await page.evaluate(() => window.__game.ui?.closeAll?.());
  await shot(page, size, 'varek_body');
  check(`${size.name} varek: no page error`, !errors.length, errors.slice(0, 3).join(' | '));
  await context.close();
}

async function frame(size) {
  const { context, page, errors } = await open(size);
  await clearing(page);
  const r = await page.evaluate(async () => {
    const g = window.__game;
    const P = g.player;
    P.hp = P.maxHp = 99999;
    for (const [id, rk] of [['whirl', 3], ['quake', 3], ['echo', 3], ['fork', 3], ['burstshield', 2], ['wisp', 2], ['froststeps', 2], ['seeker', 2]]) g.cards.held.set(id, rk);
    const mk = g.debug?.spawn;
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      mk?.(i % 3 ? 'wolf' : 'bandit', P.x + Math.cos(a) * (40 + (i % 5) * 12), P.y + Math.sin(a) * (40 + (i % 5) * 12));
    }
    // Time the game's own step and draw each frame for 4 s while the cards fire.
    const times = [];
    const step = g.update.bind(g);
    const draw = g.render.bind(g);
    let acc = 0;
    g.update = (...a) => {
      const t0 = performance.now();
      const v = step(...a);
      acc += performance.now() - t0;
      return v;
    };
    g.render = (...a) => {
      const t0 = performance.now();
      const v = draw(...a);
      acc += performance.now() - t0;
      times.push(acc);
      acc = 0;
      return v;
    };
    const until = performance.now() + 4000;
    let k = 0;
    while (performance.now() < until) {
      if (k % 6 === 0) P.attack?.();
      if (k % 20 === 0) g.magic.mana.cur = g.magic.mana.max;
      if (k % 15 === 0) g.ui.weaving?.fire?.(0) ?? g.magic.cast(P, 0, null);
      if (k % 40 === 0) P.tryDodge?.(Math.cos(k), Math.sin(k));
      k++;
      await new Promise((r) => requestAnimationFrame(r));
    }
    g.update = step;
    g.render = draw;
    times.sort((a, b) => a - b);
    const avg = times.reduce((s, x) => s + x, 0) / times.length;
    return { frames: times.length, avg, p95: times[Math.floor(times.length * 0.95)], max: times[times.length - 1], foes: g.entities.all().filter((e) => e.species && !e.dead).length };
  });
  check(`${size.name} frame: the game's own JavaScript in a big fight`, r.avg < 12, `${r.frames} frames, ${r.foes} foes, avg ${r.avg.toFixed(2)} ms, p95 ${r.p95.toFixed(2)} ms, max ${r.max.toFixed(1)} ms`);
  await shot(page, size, 'frame_big_fight');
  check(`${size.name} frame: no page error`, !errors.length, errors.slice(0, 3).join(' | '));
  await context.close();
  return r;
}

for (const size of SIZES) {
  if (ONLY.includes('pick')) await pick(size);
  if (ONLY.includes('chip')) await chip(size);
  if (ONLY.includes('fight')) await fight(size);
  if (ONLY.includes('soul')) await soul(size);
  if (ONLY.includes('varek')) await varek(size);
  if (ONLY.includes('frame')) await frame(size);
}
await browser.close();
server.close();
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
