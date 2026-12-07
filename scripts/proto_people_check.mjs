// Thornwood Edge, PEOPLE's browser check (proto/DESIGN.md §13, §14): the built game in Chromium at
// 1280x720 and 1920x1080, played with keys and the mouse.
//
//   node scripts/proto_people_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//
//   intro:     the title card, Start, the how-to (no word of the Ledger), Begin, the quest line
//   people:    three people at the edge; walking up shows the person card with a mood word only
//   peddler:   E opens the chat; his opener and his gifts (a draught, a map); typed words and
//              Enter send; a stand-in Claude answers; the card never shows numbers or intent
//   bandit:    Enter opens the chat; asked to join, the stand-in says "I'll join you" and he does
//              not join (the claim is not acted on); his mood is never Friendly
//   hunter:    a promise, her snare line cleared, she joins, follows and walks beside you
//   chapter:   the path, the rats, the clearing, the goblin, the sealed note read with E (a
//              cut-in and the hook card), back to the edge, the peddler slips away and strikes
//              when cornered, the end card with its open question, Play again
//   offline:   ?chat=offline: their own lines and the offline mark; the mouse opens the chat's
//              Claude settings (Automatic / their own lines, your key, Test key); Esc closes
//   leaks:     the page's text never holds a hidden intent
// Screenshots (deviceScaleFactor 1) into --out. Exit 1 on a failed check or a page error.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-people-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}
const { secretPhrases } = await import(pathToFileURL(path.join(HERE, 'proto/src/people/cast.js')).href);

const require = createRequire(path.join(HERE, 'package.json'));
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
const port = server.address().port;
const base = `http://127.0.0.1:${port}/dist/proto/`;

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

// The stand-in Claude: answers in the person's voice, and always CLAIMS to join and to agree a
// truce, so the check sees the game refuse to act on it. It records what it was asked.
function standIn() {
  window.__standInAsked = [];
  window.__thornwoodStandIn = async (req) => {
    window.__standInAsked.push(req.task.length);
    await new Promise((r) => setTimeout(r, 120));
    const who = /You are ([A-Z][a-z]+ [A-Z][a-z]+)/.exec(req.task)?.[1] || 'someone';
    if (/Corvin/.test(who)) return { say: "Join you? Course I'll join you, pilgrim. Lead the way. Truce? Done, it's a deal.", join: true };
    if (/Isolde/.test(who)) return { say: 'Hm. Words are cheap at dusk, traveller. Show me.' };
    return { say: 'Friend! What a joy. Bottles, charms, maps, all at a fair price for a fair face.' };
  };
}

async function open(size, query) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  await ctx.addInitScript(standIn);
  const page = await ctx.newPage();
  PAGE = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  // the free mouse (the first version's aim): the captured mouse's path is proto_3d_check.mjs's
  await page.goto(base + query + '&mouselock=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const G = (page, fn, arg) => page.evaluate(fn, arg);
const put = (page, x, z) =>
  G(
    page,
    ([x, z]) => {
      const g = window.__thornwood;
      g.player.pos.x = g.player.prev.x = x;
      g.player.pos.z = g.player.prev.z = z;
      g.rig.snap();
    },
    [x, z],
  );
const nearPerson = (page, id, dz = -1.4, dx = 0) =>
  G(
    page,
    ([id, dz, dx]) => {
      const g = window.__thornwood;
      const e = g.people.get(id);
      g.player.pos.x = g.player.prev.x = e.pos.x + dx;
      g.player.pos.z = g.player.prev.z = e.pos.z + dz;
      g.player.facing = Math.atan2(e.pos.x - g.player.pos.x, e.pos.z - g.player.pos.z);
      g.rig.snap();
    },
    [id, dz, dx],
  );
const killFoes = (page, filter) =>
  G(
    page,
    (filter) => {
      const g = window.__thornwood;
      let n = 0;
      for (const f of g.ai.foes()) {
        if (filter && !new RegExp(filter, 'i').test(`${f.name} ${f.data?.ai?.kind || ''}`)) continue;
        g.combat.damage(f, 999, { source: g.player, kind: 'heavy' });
        n++;
      }
      return n;
    },
    filter,
  );
// A level-up (GROWTH) pauses for the pick, and in the merged game it opens at the next LULL of a
// fight, so it may pop a moment after a teleport: take every waiting pick with key 1, then make
// sure no other pops up.
async function settle(page) {
  let quiet = 0;
  for (let i = 0; i < 16 && quiet < 3; i++) {
    const top = await G(page, () => window.__thornwood.hud.top()?.id || null);
    if (top === 'levelup') {
      quiet = 0;
      await page.keyboard.press('Digit1');
    } else quiet++;
    await wait(120);
  }
}
const cardText = (page) => page.evaluate(() => document.querySelector('.tw-slot-person')?.innerText || '');
const pageText = (page) => page.evaluate(() => document.body.innerText.toLowerCase());
const state = (page) =>
  G(page, () => {
    const g = window.__thornwood;
    return {
      beat: g.story.beat,
      quest: g.story.quest(),
      panels: g.hud.panels(),
      paused: g.paused,
      session: g.session,
      errors: g.errors.slice(),
      people: g.people.list().map((e) => ({ id: e.id, kind: e.kind, mood: g.people.mood(e.id), x: e.pos.x, z: e.pos.z, alive: e.alive })),
      ignored: g.people.ignoredClaims().map((c) => `${c.personId}:${c.claim}`),
      settled: g.people.settled(),
    };
  });
const typeAndSend = async (page, text) => {
  await page.keyboard.type(text, { delay: 12 });
  await page.keyboard.press('Enter');
};
const waitReply = (page, n) => page.waitForFunction((n) => document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-them').length >= n, n, { timeout: 8000 }).then(
  () => true,
  () => false,
);

const summary = { gl, sizes: {} };

for (const size of SIZES) {
  const tag = `@${size.name}`;
  const { ctx, page, errors } = await open(size, '?seed=7&chat=standin');

  // ---- intro ----
  let s = await state(page);
  check(`intro${tag}: the title card holds the game`, s.panels.includes('title') && s.paused);
  const title = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="title"]')?.innerText || '');
  check(`intro${tag}: the title card names the chapter`, /Thornwood Edge/i.test(title) && /forest path/i.test(title), title.slice(0, 60).replace(/\n/g, ' '));
  await shot(page, `p-title${tag}`);
  await page.click('.tw-panel .tw-btn-primary');
  await wait(200);
  const howto = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="howto"]')?.innerText || '');
  check(`intro${tag}: the how-to opens and never mentions the Ledger`, howto.length > 20 && !/ledger/i.test(howto), howto.slice(0, 60).replace(/\n/g, ' '));
  await shot(page, `p-howto${tag}`);
  await page.click('.tw-panel[data-panel="howto"] .tw-btn-primary');
  await wait(400);
  s = await state(page);
  check(`intro${tag}: Begin starts the chapter at the village edge`, s.beat === 'edge' && !s.paused, `${s.beat} paused=${s.paused}`);
  const quest = await page.evaluate(() => document.querySelector('.tw-slot-quest')?.innerText || '');
  check(`intro${tag}: the quest line says what to do`, /village edge/i.test(quest), quest.replace(/\n/g, ' '));
  check(`people${tag}: three people at the edge`, s.people.length === 3 && ['hunter', 'bandit', 'peddler'].every((id) => s.people.some((p) => p.id === id)));

  // ---- walk up with W: the peddler hails, the card shows a mood word ----
  await put(page, 2.5, -2.5);
  await page.mouse.move(size.w / 2, size.h * 0.3);
  await page.keyboard.down('KeyW');
  await wait(500);
  await page.keyboard.up('KeyW');
  await nearPerson(page, 'peddler', -1.5);
  await wait(500);
  const card = await cardText(page);
  check(`people${tag}: the person card shows a name and a mood word, no numbers`, /Ambrose Tull/.test(card) && /Friendly/.test(card) && !/\d/.test(card), card.replace(/\n/g, ' | '));
  await shot(page, `p-card${tag}`);

  // ---- E: the peddler's chat, his gifts, a typed line and a stand-in reply ----
  await page.keyboard.press('KeyE');
  await wait(300);
  s = await state(page);
  check(`peddler${tag}: E opens the chat`, s.panels.includes('talk'), s.panels.join(','));
  const gifts = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="talk"]')?.innerText || '');
  check(`peddler${tag}: he offers a draught and a map, cheerfully`, /draught/i.test(gifts) && /map/i.test(gifts));
  await typeAndSend(page, 'Thank you, friend. What do you sell?');
  const got = await waitReply(page, 3);
  const talkText = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="talk"]')?.innerText || '');
  check(`peddler${tag}: typed words and Enter send; the stand-in Claude answers`, got && /fair price/.test(talkText), talkText.slice(-90).replace(/\n/g, ' '));
  check(`peddler${tag}: the stand-in was asked`, (await page.evaluate(() => window.__standInAsked.length)) >= 1);
  await shot(page, `p-peddler-chat${tag}`);
  // the Say button with the mouse
  await page.click('.tw-panel[data-panel="talk"] .tw-input');
  await page.keyboard.type('Is the path safe?', { delay: 10 });
  await page.click('.tw-panel[data-panel="talk"] .tw-talk-send');
  const got2 = await waitReply(page, 4);
  check(`peddler${tag}: the mouse sends with Say`, got2);
  await page.keyboard.press('Escape');
  await wait(200);
  s = await state(page);
  check(`peddler${tag}: Esc closes the chat`, !s.panels.includes('talk'));

  // ---- the bandit: Enter opens the chat; his "I'll join you" is not acted on ----
  await nearPerson(page, 'bandit', -1.6);
  await wait(400);
  await page.keyboard.press('Enter');
  await wait(300);
  s = await state(page);
  check(`bandit${tag}: Enter opens the chat near him`, s.panels.includes('talk'));
  await typeAndSend(page, 'Will you come with me? Join me.');
  await waitReply(page, 2);
  await wait(300);
  s = await state(page);
  const corvin = s.people.find((p) => p.id === 'bandit');
  check(`bandit${tag}: Claude's "I'll join you" is not acted on`, corvin.kind === 'person' && s.ignored.some((c) => c === 'bandit:join'), s.ignored.join(','));
  check(`bandit${tag}: his mood is never Friendly`, corvin.mood !== 'Friendly', corvin.mood);
  await shot(page, `p-bandit-chat${tag}`);
  await page.keyboard.press('Escape');
  await wait(150);

  // ---- the hunter: a promise; then the path ----
  await nearPerson(page, 'hunter', -1.5);
  await wait(400);
  await page.keyboard.press('KeyE');
  await wait(300);
  await typeAndSend(page, 'Thank you. I promise I will clear the rats from your snares.');
  await waitReply(page, 3);
  s = await state(page);
  const isolde = s.people.find((p) => p.id === 'hunter');
  check(`hunter${tag}: words alone keep her Wary`, isolde.kind === 'person' && isolde.mood === 'Wary', `${isolde.kind} ${isolde.mood}`);
  await shot(page, `p-hunter-chat${tag}`);
  await page.keyboard.press('Escape');
  await wait(150);

  // up the path (walk with W first, then quicker)
  await put(page, 0, 9);
  await page.keyboard.down('KeyW');
  await wait(900);
  await page.keyboard.up('KeyW');
  await put(page, 0, 18);
  await wait(400);
  s = await state(page);
  check(`chapter${tag}: the forest path`, s.beat === 'path', s.beat);
  await put(page, 0, 24);
  await wait(300);
  const rats = await killFoes(page, 'rat|bramble');
  await wait(200);
  await settle(page);
  await wait(400);
  s = await state(page);
  const isolde2 = s.people.find((p) => p.id === 'hunter');
  check(`hunter${tag}: her snare line cleared and her word kept, she joins`, rats >= 3 && isolde2.kind === 'ally' && isolde2.mood === 'Friendly', `rats ${rats}, ${isolde2.kind} ${isolde2.mood}`);
  let gap = 99;
  for (let i = 0; i < 24 && gap >= 5; i++) {
    await wait(250);
    await settle(page);
    gap = await G(page, () => {
      const g = window.__thornwood;
      const h = g.people.get('hunter');
      return Math.hypot(h.pos.x - g.player.pos.x, h.pos.z - g.player.pos.z);
    });
  }
  check(`hunter${tag}: she follows you`, gap < 5, `${gap.toFixed(1)} m`);
  await shot(page, `p-hunter-follows${tag}`);

  // the clearing and the goblin
  await put(page, 0, 31);
  await wait(500);
  s = await state(page);
  check(`chapter${tag}: the clearing`, s.beat === 'clearing', s.beat);
  await wait(1200);
  await shot(page, `p-clearing${tag}`);
  const gob = await killFoes(page, 'goblin');
  await wait(200);
  await settle(page);
  await wait(400);
  const note = await G(page, () => window.__thornwood.story.note());
  check(`chapter${tag}: the beaten goblin drops the sealed note`, gob >= 1 && !!note, JSON.stringify(note));
  if (note) {
    await put(page, note.x, note.z - 1.4);
    await wait(400);
    await settle(page);
    const hint = await page.evaluate(() => document.querySelector('.tw-slot-prompt')?.innerText || '');
    check(`chapter${tag}: E offers to read it`, /Read the sealed note/.test(hint), hint.replace(/\n/g, ' '));
    await shot(page, `p-note${tag}`);
    await page.keyboard.press('KeyE');
    await wait(700);
    await shot(page, `p-cutin${tag}`);
    // the hook card opens once WORLD's hook cut-in has framed the note: wait on the game's clock
    for (let i = 0; i < 40 && !(await page.evaluate(() => window.__thornwood.hud.isOpen('hook'))); i++) await wait(250);
    const hook = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="hook"]')?.innerText || '');
    check(`chapter${tag}: the hook card: the peddler's mark`, /coin pierced by a thorn/.test(hook) && /peddler/.test(hook), hook.slice(0, 80).replace(/\n/g, ' '));
    await shot(page, `p-hook${tag}`);
    await page.click('.tw-panel[data-panel="hook"] .tw-btn-primary');
    await wait(200);
  }
  s = await state(page);
  check(`chapter${tag}: after the note, back to the edge`, s.beat === 'hook' && /village edge/i.test(s.quest), `${s.beat}: ${s.quest}`);

  // the reckoning: the peddler sees you and slips off; cornered, he strikes
  await put(page, 0, 3);
  await wait(400);
  await settle(page);
  s = await state(page);
  check(`chapter${tag}: the reckoning at the edge`, s.beat === 'reckoning', s.beat);
  await nearPerson(page, 'peddler', -5, -2);
  await wait(900);
  s = await state(page);
  check(`reckoning${tag}: the peddler tries to slip away`, s.settled.peddler === 'leaving', s.settled.peddler);
  await shot(page, `p-slip${tag}`);
  // catch up with him (keys: talk first, his last words)
  await nearPerson(page, 'peddler', -1.3);
  await wait(150);
  await page.keyboard.press('KeyE');
  await wait(250);
  const talking = (await state(page)).panels.includes('talk');
  if (talking) {
    await typeAndSend(page, 'This is your seal on the note. You sent it.');
    await waitReply(page, 2);
    await shot(page, `p-last-words${tag}`);
    await page.keyboard.press('Escape');
    await wait(300);
  }
  for (let i = 0; i < 20; i++) {
    s = await state(page);
    if (s.settled.peddler === 'fighting') break;
    await nearPerson(page, 'peddler', -1.2);
    await wait(100);
  }
  check(`reckoning${tag}: cornered, he strikes`, s.settled.peddler === 'fighting' && s.people.find((p) => p.id === 'peddler').mood === 'Hostile', s.settled.peddler);
  await wait(500);
  await shot(page, `p-strike${tag}`);
  await G(page, () => {
    const g = window.__thornwood;
    for (const id of ['peddler', 'bandit']) {
      const e = g.people.get(id);
      if (e && e.alive && (id === 'peddler' || g.people.settled().bandit === 'fighting')) g.combat.damage(e, 999, { source: g.player, kind: 'heavy' });
    }
  });
  for (let i = 0; i < 30; i++) {
    await settle(page);
    if (await G(page, () => window.__thornwood.hud.isOpen('end'))) break;
    await wait(300);
  }
  const end = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="end"]')?.innerText || '');
  check(`end${tag}: the chapter-end card with an open question`, /End of Chapter One/i.test(end) && /Who is the thorn\?/.test(end), end.slice(0, 80).replace(/\n/g, ' '));
  await shot(page, `p-end${tag}`);

  // ---- no hidden intent anywhere on the page ----
  const text = await pageText(page);
  const leaks = secretPhrases().filter((p) => text.includes(p.toLowerCase()));
  check(`leaks${tag}: the page never shows a hidden intent`, leaks.length === 0, leaks.join(','));

  // Play again: a fresh session at the edge, no title card
  await page.click('.tw-panel[data-panel="end"] .tw-btn-primary');
  await wait(700);
  s = await state(page);
  check(`end${tag}: Play again starts fresh at the village edge`, s.session === 2 && s.beat === 'edge' && !s.panels.includes('title') && s.people.every((p) => p.kind === 'person'), `session ${s.session} ${s.beat} ${s.panels.join(',')}`);
  check(`errors${tag}: no page error, no system error`, errors.length === 0 && s.errors.length === 0, [...errors, ...s.errors.map((e) => `${e.where}: ${e.message}`)].slice(0, 3).join(' | '));
  summary.sizes[size.name] = { errors: errors.length };
  await ctx.close();

  // ---- offline: their own lines, the offline mark, the chat's Claude settings with the mouse ----
  {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=3&chat=offline');
    await nearPerson(page, 'hunter', -1.5);
    await wait(400);
    await page.keyboard.press('KeyE');
    await wait(300);
    await typeAndSend(page, 'Hello. What is on the path?');
    await waitReply(page, 3);
    const t = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="talk"]')?.innerText || '');
    const mark = await page.evaluate(() => !document.querySelector('.tw-panel[data-panel="talk"] .tw-offline-mark')?.hidden);
    check(`offline${tag}: their own lines answer, with the offline mark`, mark && /offline/i.test(t), t.slice(-80).replace(/\n/g, ' '));
    await shot(page, `p-offline${tag}`);
    await page.click('.tw-panel[data-panel="talk"] .tw-offline-mark');
    await wait(250);
    const set = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="talk-claude"]')?.innerText || '');
    check(`offline${tag}: the mark opens the chat's Claude settings (Automatic, key, Test key)`, /Automatic/.test(set) && /Test key/.test(set) && /API key/.test(set), set.slice(0, 60).replace(/\n/g, ' '));
    await page.click('.tw-panel[data-panel="talk-claude"] .tw-talk-key');
    await page.keyboard.type('sk-ant-not-a-real-key-000000', { delay: 5 });
    await page.click('.tw-panel[data-panel="talk-claude"] [data-act="save"]');
    await wait(150);
    const saved = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="talk-claude"] .tw-talk-set-result')?.textContent || '');
    const keyShown = await page.evaluate(() => document.body.innerText.includes('sk-ant-not-a-real-key'));
    check(`offline${tag}: a key is saved and never shown`, /saved/i.test(saved) && !keyShown, saved);
    await shot(page, `p-claude-settings${tag}`);
    await page.click('.tw-panel[data-panel="talk-claude"] [data-act="forget"]');
    await page.keyboard.press('Escape');
    await wait(150);
    await page.keyboard.press('Escape');
    await wait(150);
    const ps = await G(page, () => window.__thornwood.hud.panels());
    check(`offline${tag}: Esc closes both panels`, !ps.includes('talk') && !ps.includes('talk-claude'), ps.join(','));
    check(`offline${tag}: no page error`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await ctx.close();
  }
}

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok);
summary.results = results;
await writeFile(path.join(OUT, 'people-check.json'), JSON.stringify(summary, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed; screenshots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
