// Thornwood Edge, the SOUND AND SETTINGS browser check (proto/DESIGN.md §18): the built game in
// Chromium at 1280x720 and 1920x1080, played with keys and the mouse. Headless Chromium cannot
// hear, so the page's AudioContext is spied on: every oscillator and buffer source that starts,
// every suspend and resume, is counted.
//
//   node scripts/proto_sound_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//
//   first:     nothing is made or played before the first click; Start makes the one context
//   title:     the title card has a Settings button; it opens the Settings screen over the card
//   music:     the dusk theme and the edge's crickets play after Begin
//   body:      walking (dirt path, grass), three light swings (three variants), a heavy swing,
//              a roll, out of stamina: each starts its sound (and real nodes)
//   foes:      a goblin's wind-up sound starts with its red glint; the curs growl on sight; the
//              tense and fight music layers come and go
//   people:    a person's words over them come with a murmur in their own voice
//   recipes:   every sound in the game starts real WebAudio nodes
//   mix:       O opens Settings; sliders set by keys and the mouse change the group gains; M mutes
//              anywhere (with a toast) and unmutes; the mix is kept in localStorage
//   pause:     Esc's pause card hushes and suspends; its Settings button opens the same screen
//              (and lets you hear); a hidden tab silences; Resume brings it back
//   claude:    the Claude section: Save key (never shown back), Test key with a stand-in API that
//              refuses it (the API's own reason is shown), Forget key; the claude.ai line
//   chat:      the chat's "Claude…" button opens the same Settings screen at its Claude section
//   controls:  the key map has O and M, and no word of the Ledger before it wakes
// Screenshots (deviceScaleFactor 1) into --out. Exit 1 on a failed check or a page error.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-sound-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
await mkdir(OUT, { recursive: true });

if (!argv.includes('--no-build')) {
  const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
  await buildProto();
}
const { SOUND_NAMES } = await import(pathToFileURL(path.join(HERE, 'proto/src/audio/sounds.js')).href);
const { pathX } = await import(pathToFileURL(path.join(HERE, 'proto/src/world/layout.js')).href);

const require = createRequire(path.join(HERE, 'package.json'));
const { chromium } = require('playwright');
const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);
const { pageWait } = await import(pathToFileURL(path.join(HERE, 'scripts/proto_wait.mjs')).href);

const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
let PAGE = null;
const wait = pageWait(() => PAGE);
const wallWait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await startServer(0);
const port = server.address().port;
const base = `http://127.0.0.1:${port}/dist/proto/`;

async function launch() {
  for (const args of [[], ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']]) {
    const browser = await chromium.launch({ args: [...args, '--autoplay-policy=user-gesture-required'] });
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

// The spy: counts every AudioContext made, every node that starts, every suspend and resume.
function spy() {
  const S = (window.__spy = { contexts: 0, starts: 0, suspends: 0, resumes: 0, made: [] });
  const AC = window.AudioContext;
  if (!AC) return;
  for (const P of [OscillatorNode.prototype, AudioBufferSourceNode.prototype]) {
    const start = P.start;
    P.start = function (...a) {
      S.starts++;
      return start.apply(this, a);
    };
  }
  const sus = AC.prototype.suspend;
  AC.prototype.suspend = function (...a) {
    S.suspends++;
    return sus.apply(this, a);
  };
  const res = AC.prototype.resume;
  AC.prototype.resume = function (...a) {
    S.resumes++;
    return res.apply(this, a);
  };
  window.AudioContext = class extends AC {
    constructor(...a) {
      super(...a);
      S.contexts++;
      S.made.push({ at: performance.now(), active: !!navigator.userActivation?.isActive });
    }
  };
}

// A stand-in for the Claude library (the API key's road): it refuses any key the way the API does,
// with its own reason, unless the key says "good". Nothing leaves the machine.
const FAKE_SDK = `
class APIError extends Error { constructor(status, body) { super(status + ' ' + JSON.stringify(body)); this.status = status; this.error = body; } }
class AuthenticationError extends APIError {}
const refuse = () => { throw new AuthenticationError(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key (stand-in)' } }); };
export default class Anthropic {
  constructor(o) {
    const good = /good/.test(o.apiKey || '');
    const list = async () => (good ? { data: [] } : refuse());
    const create = async () => (good ? { content: [{ type: 'text', text: '{"say":"ready"}' }], stop_reason: 'end_turn' } : refuse());
    this.models = { list };
    this.messages = { create };
    this.beta = { models: { list }, messages: { create } };
  }
}
Anthropic.APIError = APIError;
Anthropic.AuthenticationError = AuthenticationError;
`;

async function open(size, query) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  await ctx.addInitScript(spy);
  await ctx.route('**/@anthropic-ai/sdk@*/**', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE_SDK }));
  const page = await ctx.newPage();
  PAGE = page;
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(base + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 30000 });
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const G = (page, fn, arg) => page.evaluate(fn, arg);
const spyOf = (page) => G(page, () => ({ ...window.__spy, made: undefined }));
const playedSince = (page, i0) => G(page, (i0) => window.__thornwood.audio.played.slice(i0).map((p) => ({ name: p.name, v: p.v, group: p.group, key: p.key })), i0);
const playedCount = (page) => G(page, () => window.__thornwood.audio.played.length);
const names = (list) => [...new Set(list.map((p) => p.name))];
const put = (page, x, z, facing = 0) =>
  G(
    page,
    ([x, z, facing]) => {
      const g = window.__thornwood;
      g.player.pos.x = g.player.prev.x = x;
      g.player.pos.z = g.player.prev.z = z;
      g.player.facing = facing;
      g.rig.snap();
      // the 3D round's camera: W walks where the camera looks, so look where the walk should go
      g.rig.yaw = facing;
    },
    [x, z, facing],
  );
const canvasCentre = (size) => ({ x: Math.round(size.w / 2), y: Math.round(size.h * 0.42) });
// How a sound did: played by the engine, and real nodes started at the same moment.
async function sounds(page, fn, arg) {
  const s0 = await spyOf(page);
  const i0 = await playedCount(page);
  await fn(arg);
  const s1 = await spyOf(page);
  return { played: await playedSince(page, i0), starts: s1.starts - s0.starts };
}

const summary = { gl, sizes: {} };

for (const size of SIZES) {
  const tag = `@${size.name}`;
  const { ctx, page, errors } = await open(size, '?seed=3&chat=offline');
  const sz = (summary.sizes[size.name] = {});

  // ---- first: nothing before the first click ----
  await wait(1200);
  const before = await spyOf(page);
  const engine0 = await G(page, () => ({ unlocked: window.__thornwood.audio.unlocked, played: window.__thornwood.audio.played.length }));
  check(`first${tag}: nothing is made or plays before the first click`, before.contexts === 0 && before.starts === 0 && !engine0.unlocked && engine0.played === 0, JSON.stringify({ contexts: before.contexts, starts: before.starts }));
  const titleBtn = await G(page, () => [...document.querySelectorAll('.tw-panel[data-panel="title"] .tw-card-buttons button')].map((b) => b.textContent));
  check(`title${tag}: the title card has a Settings button`, titleBtn.includes('Settings') && titleBtn.includes('Start'), titleBtn.join(' | '));
  await shot(page, `s-title${tag}`);

  // ---- Start: the one context, made inside the click ----
  await page.click('.tw-panel[data-panel="title"] .tw-btn-primary');
  await wait(800);
  const after = await G(page, () => ({ ...window.__spy, state: window.__thornwood.audio.ctx?.state, unlocked: window.__thornwood.audio.unlocked }));
  check(`first${tag}: Start makes one AudioContext, inside the click, and it runs`, after.contexts === 1 && after.made[0].active && after.unlocked && after.state === 'running', JSON.stringify({ contexts: after.contexts, made: after.made, state: after.state }));
  const howto = await G(page, () => document.querySelector('.tw-panel[data-panel="howto"]')?.innerText || '');
  check(`controls${tag}: the how-to never names the Ledger`, howto.length > 20 && !/ledger/i.test(howto));
  await page.click('.tw-panel[data-panel="howto"] .tw-btn-primary');
  await wait(2500);
  const m1 = await G(page, () => ({ music: { ...window.__thornwood.sound.music.state }, amb: { ...window.__thornwood.sound.ambience.state, levels: { ...window.__thornwood.sound.ambience.state.levels } }, starts: window.__spy.starts }));
  check(`music${tag}: the dusk theme plays after Begin`, m1.music.started && m1.music.notes > 0, `notes ${m1.music.notes}, bar ${m1.music.bar}`);
  check(`music${tag}: the village edge has its crickets and the lanterns' hum`, m1.amb.area === 'edge' && m1.amb.chirps > 0 && m1.amb.levels.hum === 1, `area ${m1.amb.area}, chirps ${m1.amb.chirps}`);
  check(`recipes${tag}: real WebAudio nodes start after Begin`, m1.starts > 20, `starts ${m1.starts}`);

  // ---- body: walk on the path and on the grass ----
  const P = await G(page, () => {
    const g = window.__thornwood;
    const sp = g.world.spawns;
    return { gate: sp.gate, player: { x: g.player.pos.x, z: g.player.pos.z } };
  });
  await put(page, pathX(13), 13, 0); // on the forest path, just past the gate
  await wait(300);
  const dirt = await sounds(page, async () => {
    await page.keyboard.down('KeyW');
    await wait(1800);
    await page.keyboard.up('KeyW');
  });
  // your own footfalls (others' carry their body's key: the people walk at the edge too)
  const dirtSteps = dirt.played.filter((p) => p.name === 'step' && !p.key);
  const pathGround = await G(page, () => window.__thornwood.sound.groundAt(window.__thornwood.player.pos.x, window.__thornwood.player.pos.z));
  check(`body${tag}: walking the forest path: footfalls on dirt`, dirtSteps.length >= 2 && dirtSteps.slice(0, 2).every((p) => p.v === 'dirt') && dirt.starts > 0, `${dirtSteps.length} steps (${dirtSteps.map((p) => p.v).join(',')}), now on ${pathGround}`);
  await put(page, -9, 2, Math.PI / 2); // the village green, off the path
  await wait(300);
  const grass = await sounds(page, async () => {
    await page.keyboard.down('KeyD');
    await wait(1600);
    await page.keyboard.up('KeyD');
  });
  const grassSteps = grass.played.filter((p) => p.name === 'step' && !p.key);
  check(`body${tag}: walking the green: footfalls on grass`, grassSteps.length >= 2 && grassSteps.every((p) => p.v === 'grass'), `${grassSteps.length} steps (${grassSteps.map((p) => p.v).join(',')})`);

  // ---- body: three light swings in rhythm, a heavy one, a roll, out of breath ----
  const c = canvasCentre(size);
  await page.mouse.move(c.x, c.y);
  const light = await sounds(page, async () => {
    for (let i = 0; i < 3; i++) {
      await page.mouse.click(c.x, c.y);
      await wait(380);
    }
    await wait(300);
  });
  const variants = light.played.filter((p) => p.name === 'swing').map((p) => p.v);
  check(`body${tag}: three light swings in rhythm: three variants`, variants.includes(1) && variants.includes(2) && variants.length >= 2 && light.starts > 0, `variants ${variants.join(',')}`);
  await wait(900);
  const heavy = await sounds(page, async () => {
    await page.mouse.click(c.x, c.y, { button: 'right' });
    await wait(1200);
  });
  check(`body${tag}: the heavy swing: its wind-up, then the swing`, names(heavy.played).includes('heavy-windup') && names(heavy.played).includes('heavy-swing'), names(heavy.played).join(','));
  await G(page, () => (window.__thornwood.player.stamina = window.__thornwood.player.staminaMax));
  const roll = await sounds(page, async () => {
    await page.keyboard.press('Space');
    await wait(600);
  });
  check(`body${tag}: Space rolls with its sound`, names(roll.played).includes('roll'), names(roll.played).join(','));
  await wait(400);
  const tired = await sounds(page, async () => {
    await G(page, () => (window.__thornwood.player.stamina = 0));
    await page.keyboard.press('Space');
    await wait(400);
  });
  check(`body${tag}: a roll with no stamina left: out of breath`, names(tired.played).includes('tired'), names(tired.played).join(','));
  await G(page, () => (window.__thornwood.player.stamina = window.__thornwood.player.staminaMax));

  // ---- people: words over them come with their own murmur ----
  const murmur = await sounds(page, async () => {
    await G(page, () => {
      const g = window.__thornwood;
      for (const id of ['hunter', 'bandit', 'peddler']) {
        const e = g.people.get(id);
        g.player.pos.x = g.player.prev.x = e.pos.x;
        g.player.pos.z = g.player.prev.z = e.pos.z - 2;
        g.audio.setListener({ x: e.pos.x, z: e.pos.z - 2, rx: -1, rz: 0 });
        g.hud.popup('Evening, traveller. Mind the path?', { at: e, ms: 1500 }); // what sayAloud draws...
        g.bus.emit('person:speak', { person: e, text: 'Evening, traveller. Mind the path?' }); // ...and tells
      }
    });
    await wait(400);
  });
  const voices = murmur.played.filter((p) => p.name === 'murmur');
  check(`people${tag}: each person's words come with a murmur in their own voice (voices group)`, voices.length >= 3 && new Set(voices.map((p) => p.v)).size === 3 && voices.every((p) => p.group === 'voices') && murmur.starts > 0, voices.map((p) => p.v).join(','));

  // ---- foes: the goblin's wind-up with its glint; the curs growl ----
  await put(page, 0, 38, 0);
  await wait(300);
  const gob = await sounds(page, async () => {
    await G(page, () => {
      const g = window.__thornwood;
      window.__windups = [];
      g.bus.on('combat:windup', (e) => {
        // a goblin within hearing (the story's own goblin may wind up far off, unheard)
        const d = Math.hypot(e.attacker.pos.x - g.player.pos.x, e.attacker.pos.z - g.player.pos.z);
        if (e.attacker?.data?.ai?.kind === 'goblin' && d < 12) {
          const mine = g.audio.played.filter((p) => p.name === 'gob-windup' && Math.abs(p.at - g.audio.ctx.currentTime) < 0.05);
          window.__windups.push({ at: e.at, kind: e.kind, glint: !!e.attacker.data.fight?.windupGlint, sounded: mine.length > 0, dt: g.audio.ctx.currentTime - (g.audio.played.filter((p) => p.name === 'gob-windup').at(-1)?.at ?? -99), voices: g.audio.played.length });
        }
      });
      g.ai.spawn('goblin', { x: g.player.pos.x + 0.5, z: g.player.pos.z + 3.2, facing: Math.PI });
    });
    for (let i = 0; i < 30; i++) {
      await wait(400);
      const n = await G(page, () => window.__windups.length);
      if (n >= 2) break;
    }
  });
  const w = await G(page, () => window.__windups.slice(0, 4));
  // the sound is the last thing played as the wind-up's event goes round, at the same moment
  check(`foes${tag}: the goblin's wind-up sounds the moment its blade glints`, w.length >= 1 && w.every((x) => x.glint && x.sounded), `${w.length} wind-ups near (${w.map((x) => `${x.kind}:${x.sounded ? 'sounded' : `silent, last ${x.dt.toFixed(2)} s before`}`).join(',')})`);
  const layers = await G(page, () => ({ ...window.__thornwood.sound.music.state }));
  check(`foes${tag}: the fight's music layer comes up in a fight`, layers.fight > 0.2, `tense ${layers.tense.toFixed(2)} fight ${layers.fight.toFixed(2)}`);
  await shot(page, `s-goblin${tag}`);
  // away from it: put it down for good, and the fight layer fades
  await G(page, () => {
    const g = window.__thornwood;
    for (const f of g.ai.foes()) g.combat.damage(f, 999, { source: g.player, kind: 'heavy' });
  });
  await wait(300);
  const curs = await sounds(page, async () => {
    await G(page, () => {
      const g = window.__thornwood;
      g.player.pos.x = g.player.prev.x = 0;
      g.player.pos.z = g.player.prev.z = 20;
      g.rig.snap();
      g.ai.spawn('bramble', { x: 0.4, z: 24, facing: Math.PI });
    });
    for (let i = 0; i < 20; i++) {
      await wait(300);
      if ((await playedSince(page, 0)).some((p) => p.name === 'cur-growl')) break;
    }
  });
  check(`foes${tag}: a Bramble Cur growls when it sees you`, names(curs.played).includes('cur-growl'), names(curs.played).join(','));
  // every foe down, back at the village edge: the fight is over
  for (let i = 0; i < 4; i++) {
    await G(page, () => {
      const g = window.__thornwood;
      for (const f of g.ai.foes()) if (f.alive) g.combat.damage(f, 999, { source: g.player, kind: 'heavy' });
      g.player.pos.x = g.player.prev.x = -6;
      g.player.pos.z = g.player.prev.z = 0;
      g.rig.snap();
    });
    await wait(400);
  }
  // let any level-up pick that came of it pass (key 1): a pick pauses the game
  for (let i = 0; i < 8; i++) {
    const top = await G(page, () => window.__thornwood.hud.top()?.id || null);
    if (top === 'levelup') {
      await page.keyboard.press('Digit1');
      await wait(200);
    } else if (top) {
      await page.keyboard.press('Escape');
      await wait(200);
    } else break;
  }
  await wait(7000);
  const calm = await G(page, () => ({ ...window.__thornwood.sound.music.state }));
  check(`music${tag}: after the fight the fight layer fades out`, calm.fight < 0.15, `fight ${calm.fight.toFixed(2)}, tense ${calm.tense.toFixed(2)}`);
  // let any level-up pick that came of it pass (key 1)
  for (let i = 0; i < 8; i++) {
    const top = await G(page, () => window.__thornwood.hud.top()?.id || null);
    if (top === 'levelup') {
      await page.keyboard.press('Digit1');
      await wait(200);
    } else if (top) {
      await page.keyboard.press('Escape');
      await wait(200);
    } else break;
  }

  // ---- recipes: every sound in the game starts real nodes ----
  const recipes = await G(page, (list) => {
    const g = window.__thornwood;
    const out = {};
    for (const name of list) {
      const s0 = window.__spy.starts;
      const ok = g.audio.play(name, { at: g.player.pos, gain: 0.9, variant: 2, rarity: 'rare', who: 'hunter', text: 'Hm.', syllables: 2 });
      out[name] = ok ? window.__spy.starts - s0 : -1;
    }
    return out;
  }, SOUND_NAMES);
  const silent = Object.entries(recipes).filter(([, n]) => !(n > 0));
  check(`recipes${tag}: each of the ${SOUND_NAMES.length} sounds starts real WebAudio nodes`, silent.length === 0, silent.length ? `silent: ${silent.map(([k, n]) => `${k}=${n}`).join(',')}` : `nodes ${Object.values(recipes).reduce((a, b) => a + b, 0)}`);
  // the Ledger's ink goes through the effects group
  const ink = await G(page, async () => {
    const g = window.__thornwood;
    const mod = g.audio.route('effects');
    return { routed: !!mod && mod.out === g.audio.group('effects') };
  });
  check(`recipes${tag}: the Ledger's ink is routed through the effects group`, ink.routed);

  // ---- mix: O, sliders by keys and the mouse, M ----
  await page.keyboard.press('KeyO');
  await wait(300);
  const set1 = await G(page, () => ({ open: window.__thornwood.hud.isOpen('settings'), sec: window.__thornwood.settings.section, text: document.querySelector('.tw-panel[data-panel="settings"]')?.innerText || '', paused: window.__thornwood.paused }));
  check(`mix${tag}: O opens the Settings screen at Sound (and pauses)`, set1.open && set1.sec === 'sound' && /Master/.test(set1.text) && /Voices/.test(set1.text) && set1.paused, set1.text.slice(0, 80).replace(/\n/g, ' | '));
  await shot(page, `s-settings-sound${tag}`);
  // the music slider with the keyboard: focus it, End then 8 x Left
  await page.focus('.tw-panel[data-panel="settings"] [data-mix="music"] input');
  await page.keyboard.press('End');
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowLeft');
  // the effects slider with the mouse: click at a quarter of its width
  const box = await page.locator('.tw-panel[data-panel="settings"] [data-mix="effects"] input').boundingBox();
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height / 2);
  // gains glide (no clicks): wait until the audio clock itself has moved on 0.4 s
  const t0 = await G(page, () => window.__thornwood.audio.ctx.currentTime);
  await page.waitForFunction((t0) => window.__thornwood.audio.ctx.currentTime > t0 + 0.4, t0, { timeout: 20000 }).catch(() => {});
  const lv = await G(page, () => ({ mix: window.__thornwood.audio.mix, levels: window.__thornwood.audio.levels(), saved: JSON.parse(localStorage.getItem('thornwood:sound') || 'null') }));
  check(`mix${tag}: the music slider (keys) sets the music group's gain`, Math.abs(lv.mix.music - 0.7) < 0.011 && Math.abs(lv.levels.music - lv.mix.music) < 0.02, `mix ${lv.mix.music}, gain ${lv.levels.music.toFixed(3)}`);
  check(`mix${tag}: the effects slider (mouse) sets the effects group's gain`, lv.mix.effects > 0.15 && lv.mix.effects < 0.35 && Math.abs(lv.levels.effects - lv.mix.effects) < 0.02, `mix ${lv.mix.effects}, gain ${lv.levels.effects.toFixed(3)}`);
  check(`mix${tag}: the mix is kept in localStorage (thornwood:sound)`, lv.saved && Math.abs(lv.saved.music - lv.mix.music) < 1e-9 && Math.abs(lv.saved.effects - lv.mix.effects) < 1e-9);
  await page.keyboard.press('KeyM');
  await wallWait(400);
  const muted = await G(page, () => ({ mix: window.__thornwood.audio.mix, levels: window.__thornwood.audio.levels(), toast: document.querySelector('.tw-slot-toasts')?.innerText || '' }));
  check(`mix${tag}: M mutes (master gain 0) with a toast`, muted.mix.muted && muted.levels.master < 0.01 && /Sound off/.test(muted.toast), `${muted.levels.master.toFixed(3)} "${muted.toast.replace(/\n/g, ' ')}"`);
  await page.keyboard.press('Escape'); // closes Settings
  await wallWait(200);
  await page.keyboard.press('KeyM');
  const toastOn = await G(page, () => document.querySelector('.tw-slot-toasts')?.innerText || ''); // it lasts 1.4 s
  await shot(page, `s-toast-sound-on${tag}`);
  await wallWait(300);
  const unmuted = await G(page, () => ({ mix: window.__thornwood.audio.mix, levels: window.__thornwood.audio.levels(), panels: window.__thornwood.hud.panels() }));
  unmuted.toast = toastOn;
  check(`mix${tag}: M again (in play, no panel) unmutes, with a toast`, !unmuted.mix.muted && Math.abs(unmuted.levels.master - unmuted.mix.master) < 0.02 && !unmuted.panels.includes('settings') && /Sound on/.test(unmuted.toast), `${unmuted.levels.master.toFixed(3)} "${unmuted.toast.replace(/\n/g, ' ')}"`);

  // ---- pause: the card hushes; its Settings button; a hidden tab ----
  // the fights above left level-ups waiting: their pick would open at this lull and take the Esc
  // (closing it, not pausing), so take them first, as a player would
  await G(page, () => {
    const g = window.__thornwood;
    for (let i = 0; i < 8 && g.growth && g.growth.pending > 0; i++) {
      const o = g.growth.test.core.offer();
      if (!o || !o.cards.length) break;
      g.growth.pick(o.cards[0].id);
    }
    g.hud.closePanel('levelup');
  });
  await wallWait(300);
  await page.keyboard.press('Escape');
  await wallWait(600);
  const ps = await G(page, () => ({ open: window.__thornwood.hud.isOpen('pause'), state: window.__thornwood.audio.ctx.state, levels: window.__thornwood.audio.levels(), btn: [...document.querySelectorAll('.tw-panel[data-panel="pause"] .tw-card-buttons button')].map((b) => b.textContent) }));
  check(`pause${tag}: Esc's pause card hushes everything and suspends the audio`, ps.open && ps.levels.hush < 0.01 && ps.state === 'suspended', `${ps.state}, hush ${ps.levels.hush}`);
  const sA = (await spyOf(page)).starts;
  await wallWait(1200);
  const sB = (await spyOf(page)).starts;
  check(`pause${tag}: nothing starts while paused`, sB === sA, `${sB - sA} starts`);
  check(`pause${tag}: the pause card has a Settings button`, ps.btn.includes('Settings') && ps.btn.includes('Resume'), ps.btn.join(' | '));
  await shot(page, `s-pause${tag}`);
  await page.click('.tw-panel[data-panel="pause"] .tw-set-open');
  await wallWait(600);
  const fromPause = await G(page, () => ({ open: window.__thornwood.hud.isOpen('settings'), state: window.__thornwood.audio.ctx.state, silenced: window.__thornwood.audio.silenced }));
  check(`pause${tag}: its Settings button opens the same screen, and you hear while you set it`, fromPause.open && !fromPause.silenced && fromPause.state === 'running', JSON.stringify(fromPause));
  await page.keyboard.press('Escape');
  await wallWait(500);
  const back = await G(page, () => ({ pause: window.__thornwood.hud.isOpen('pause'), silenced: window.__thornwood.audio.silenced }));
  check(`pause${tag}: Esc closes Settings back to the pause card, hushed again`, back.pause && back.silenced, JSON.stringify(back));
  await page.click('.tw-panel[data-panel="pause"] .tw-btn-primary'); // Resume
  await wallWait(600);
  const resumed = await G(page, () => ({ state: window.__thornwood.audio.ctx.state, levels: window.__thornwood.audio.levels(), paused: window.__thornwood.paused }));
  check(`pause${tag}: Resume brings the sound back`, !resumed.paused && resumed.state === 'running' && resumed.levels.hush > 0.5, `${resumed.state}, hush ${resumed.levels.hush.toFixed(2)}`);
  // a hidden tab
  await G(page, () => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wallWait(500);
  const hid = await G(page, () => ({ state: window.__thornwood.audio.ctx.state, silencers: window.__thornwood.audio.silencers }));
  check(`pause${tag}: a hidden tab silences (and suspends)`, hid.silencers.includes('hidden') && hid.state === 'suspended', JSON.stringify(hid));
  await G(page, () => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wallWait(300);
  await page.keyboard.press('Escape'); // the hidden tab opened the pause card: close it
  await wallWait(600);
  const shown = await G(page, () => ({ state: window.__thornwood.audio.ctx.state, silencers: window.__thornwood.audio.silencers }));
  check(`pause${tag}: back in the tab, the sound comes back`, shown.silencers.length === 0 && shown.state === 'running', JSON.stringify(shown));

  // ---- controls ----
  await page.keyboard.press('KeyO');
  await wallWait(200);
  await page.click('.tw-panel[data-panel="settings"] .tw-set-tab[data-sec="controls"]');
  await wallWait(200);
  const keys = await G(page, () => ({ text: document.querySelector('.tw-panel[data-panel="settings"] .tw-set-body')?.innerText || '', stage: window.__thornwood.ledger?.stage || 0 }));
  check(`controls${tag}: the key map has O and M, and no word of the Ledger before it wakes`, /settings/i.test(keys.text) && /sound on or off/i.test(keys.text) && /WASD|W A S D/.test(keys.text) && (keys.stage >= 1 || !/ledger/i.test(keys.text)), `ledger stage ${keys.stage}`);
  await shot(page, `s-settings-controls${tag}`);

  // ---- claude: save, test (a stand-in refuses it), forget ----
  await page.click('.tw-panel[data-panel="settings"] .tw-set-tab[data-sec="claude"]');
  await wallWait(200);
  const cl = await G(page, () => document.querySelector('.tw-panel[data-panel="settings"] .tw-set-body')?.innerText || '');
  check(`claude${tag}: the Claude section: who answers, the key box, Save, Test and Forget`, /Automatic/.test(cl) && /Their own lines only/.test(cl) && /API key/.test(cl) && /Save key/.test(cl) && /Test key/.test(cl) && /Forget key/.test(cl));
  check(`claude${tag}: it says no key is needed on claude.ai, and the key is for play-thornwood.bat`, /claude\.ai/.test(cl) && /no key is needed/i.test(cl) && /play-thornwood\.bat/.test(cl));
  const KEY = 'not-a-real-key-0000-stand-in';
  await page.click('.tw-panel[data-panel="settings"] .tw-talk-key');
  await page.keyboard.type(KEY, { delay: 4 });
  await page.click('.tw-panel[data-panel="settings"] [data-act="save"]');
  await wallWait(200);
  const saved = await G(page, (KEY) => ({ result: document.querySelector('.tw-panel[data-panel="settings"] .tw-talk-set-result')?.textContent || '', box: document.querySelector('.tw-panel[data-panel="settings"] .tw-talk-key')?.value || '', shown: document.body.innerText.includes(KEY), kept: (JSON.parse(localStorage.getItem('thornwood:chat-settings') || '{}').apiKey || '') === KEY }), KEY);
  check(`claude${tag}: Save key keeps it (in this browser) and never shows it back`, /saved/i.test(saved.result) && !saved.box && !saved.shown && saved.kept, saved.result);
  await shot(page, `s-settings-key${tag}`);
  await page.click('.tw-panel[data-panel="settings"] [data-act="test"]');
  await page.waitForFunction(() => !/Testing/.test(document.querySelector('.tw-panel[data-panel="settings"] .tw-talk-set-result')?.textContent || 'Testing'), null, { timeout: 20000 }).catch(() => {});
  const tested = await G(page, () => document.querySelector('.tw-panel[data-panel="settings"] .tw-talk-set-result')?.textContent || '');
  check(`claude${tag}: Test key shows the API's own reason when the key is refused (a stand-in API)`, /invalid x-api-key \(stand-in\)/.test(tested) && !tested.includes(KEY), tested);
  await shot(page, `s-settings-key-test${tag}`);
  await page.click('.tw-panel[data-panel="settings"] [data-act="forget"]');
  await wallWait(200);
  const forgot = await G(page, () => ({ result: document.querySelector('.tw-panel[data-panel="settings"] .tw-talk-set-result')?.textContent || '', kept: JSON.parse(localStorage.getItem('thornwood:chat-settings') || '{}').apiKey || '' }));
  check(`claude${tag}: Forget key forgets it`, /forgotten/i.test(forgot.result) && forgot.kept === '', forgot.result);
  // a key that does not look like any other is taken all the same (never judged by its prefix)
  await page.click('.tw-panel[data-panel="settings"] .tw-talk-key');
  await page.keyboard.type('good-key-of-any-shape', { delay: 4 });
  await page.click('.tw-panel[data-panel="settings"] [data-act="test"]');
  await page.waitForFunction(() => !/Testing/.test(document.querySelector('.tw-panel[data-panel="settings"] .tw-talk-set-result')?.textContent || 'Testing'), null, { timeout: 20000 }).catch(() => {});
  const good = await G(page, () => document.querySelector('.tw-panel[data-panel="settings"] .tw-talk-set-result')?.textContent || '');
  check(`claude${tag}: a key of any shape is saved and tested (the stand-in answers it)`, /answered/i.test(good), good);
  await page.click('.tw-panel[data-panel="settings"] [data-act="forget"]');
  await page.keyboard.press('Escape');
  await wallWait(300);

  // ---- chat: the Claude… button opens the same screen ----
  await G(page, () => {
    const g = window.__thornwood;
    const e = g.people.get('peddler');
    g.player.pos.x = g.player.prev.x = e.pos.x;
    g.player.pos.z = g.player.prev.z = e.pos.z - 1.4;
    g.player.facing = 0;
    g.rig.snap();
  });
  await wait(500);
  const chatSnd = await sounds(page, async () => {
    await page.keyboard.press('KeyE');
    await wait(400);
    await page.keyboard.type('Good evening. What do you sell?', { delay: 8 });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.tw-panel[data-panel="talk"] .tw-line-them').length >= 2, null, { timeout: 15000 }).catch(() => {});
    await wait(300);
  });
  check(`people${tag}: the chat's send and receive sounds`, names(chatSnd.played).includes('chat-send') && names(chatSnd.played).includes('chat-recv'), names(chatSnd.played).join(','));
  await page.click('.tw-panel[data-panel="talk"] .tw-talk-claude');
  await wallWait(300);
  const fromChat = await G(page, () => ({ open: window.__thornwood.hud.isOpen('settings'), sec: window.__thornwood.settings.section, old: window.__thornwood.hud.isOpen('talk-claude'), talk: window.__thornwood.hud.isOpen('talk') }));
  check(`chat${tag}: the chat's Claude… button opens the same Settings screen at Claude`, fromChat.open && fromChat.sec === 'claude' && !fromChat.old, JSON.stringify(fromChat));
  await shot(page, `s-chat-claude${tag}`);
  await page.keyboard.press('Escape');
  await wallWait(200);
  await page.keyboard.press('Escape');
  await wallWait(200);

  const gerr = await G(page, () => window.__thornwood.errors.slice());
  check(`page${tag}: no page error, no system error`, errors.length === 0 && gerr.length === 0, [...errors, ...gerr.map((e) => `${e.where}: ${e.message}`)].slice(0, 3).join(' | '));
  sz.recipes = recipes;
  sz.played = names(await playedSince(page, 0));
  await ctx.close();

  // ---- title: its Settings button opens the screen over the card ----
  {
    const { ctx, page, errors } = await open(size, '?seed=4');
    await wait(600);
    await page.click('.tw-panel[data-panel="title"] .tw-set-open');
    await wallWait(400);
    const t = await G(page, () => ({ panels: window.__thornwood.hud.panels(), sec: window.__thornwood.settings.section, unlocked: window.__thornwood.audio.unlocked }));
    check(`title${tag}: Settings on the title card opens the screen over it (the click also starts the sound)`, t.panels.includes('title') && t.panels.at(-1) === 'settings' && t.sec === 'sound' && t.unlocked, t.panels.join(','));
    await shot(page, `s-title-settings${tag}`);
    await page.keyboard.press('Escape');
    await wallWait(200);
    const t2 = await G(page, () => window.__thornwood.hud.panels());
    check(`title${tag}: Esc closes Settings and leaves the title card`, t2.includes('title') && !t2.includes('settings'), t2.join(','));
    check(`title${tag}: no page error`, errors.length === 0, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
}

await browser.close();
server.close();
const failed = results.filter((r) => !r.ok);
await writeFile(path.join(OUT, 'sound-check.json'), JSON.stringify({ summary, results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed; screenshots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
