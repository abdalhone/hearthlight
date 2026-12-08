// Thornwood Edge, round 3's joins in the browser (proto/DESIGN.md §17.4): where the 3D round meets
// round 2's sound and Settings and its polish. The built game in Chromium at 1280x720 and
// 1920x1080, keyboard and mouse, with the CAPTURED mouse (no ?mouselock: what players get).
//
//   1. mouse:  the default is the captured mouse; the title card's Settings has Camera (mouse
//              speed and invert-Y reach the rig) and Controls (mouse look, Q or the middle button,
//              Tab, the wheel, O, M; no Ledger); a click takes the mouse and is not a swing; O
//              opens Settings and frees the mouse, O again closes it and a click takes it back;
//              the pause card lists O and M.
//   2. sound:  footfalls are the 3D bodies' own planted feet (yours; the goblin's quieter and
//              placed); a light swing's whoosh at its clip's swing, the hit at hitAt; Q's click.
//   3. see:    the 3D bodies honour round 2's see-through (fx.alpha); the edge mark through
//              rig.toScreen sits on the side the goblin is; the Foresight ghost is a pale 3D clone.
//
//   node scripts/proto_r3_merge_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//        [--only mouse,sound,see]
//
// Every wait is on the game's own clock (scripts/proto_wait.mjs). Headless Chromium grants the
// pointer lock but fakes its movement, so the look is also driven through input.injectLook (the
// same path a real mouse takes). Heavy: run it alone.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-r3-merge-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
const ONLY = (opt('--only') || 'mouse,sound,see').split(',');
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

const HELPERS = `
window.__tw3 = (() => {
  const g = () => window.__thornwood;
  const log = []; // sounds, by the game's clock
  const ev = [];
  let wired = null;
  function wire() {
    const G = g();
    if (wired === G.bus) return;
    wired = G.bus;
    if (!G.audio.__wrapped) {
      const orig = G.audio.play.bind(G.audio);
      G.audio.play = (name, o = {}) => {
        log.push({ name, t: g().loop.time, at: o.at || null, gain: o.gain ?? 1, gapKey: o.gapKey || null, off: !!o.off, foot: o.foot });
        return orig(name, o);
      };
      G.audio.__wrapped = true;
    }
    for (const n of ['body:step', 'combat:windup', 'combat:hit', 'camera:lock'])
      G.bus.on(n, (e = {}) => ev.push({ n, t: G.loop.time, who: (e.entity || e.attacker || e.target)?.id, target: e.target?.id ?? null, hitAt: e.hitAt, by: e.attacker?.id }));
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
  function rel(dx, dz) {
    const G = g();
    const p = G.player;
    const yaw = G.rig.yaw;
    return { x: p.pos.x + dz * Math.sin(yaw) - dx * Math.cos(yaw), z: p.pos.z + dz * Math.cos(yaw) + dx * Math.sin(yaw) };
  }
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
  // the 3D bodies of a look in the scene (the ghost is one of them, drawn pale)
  function bodies(lookId) {
    const out = [];
    g().three.scene.traverse((o) => {
      const a = o.userData && o.userData.actor;
      if (o.name === 'actor3d:' + lookId && a) {
        const m = a.material;
        out.push({ ghost: !!a.ghost, visible: o.visible, transparent: !!m.transparent, opacity: +m.opacity.toFixed(2), emissive: +(m.emissive.r + m.emissive.g + m.emissive.b).toFixed(2), pos: [+o.position.x.toFixed(1), +o.position.z.toFixed(1)] });
      }
    });
    return out;
  }
  return { wire, log, ev, place, put, rel, settle, bodies };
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
  await page.waitForFunction(() => window.__thornwood.debug.snapshot().actors3d.status === 'ready', null, { timeout: 60000 }).catch(() => {});
  await page.addScriptTag({ content: HELPERS });
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const G = (page, fn, arg) => page.evaluate(fn, arg);
const wall = (ms) => new Promise((r) => setTimeout(r, ms));
const noErrors = async (page, errors, tag) => check(`${tag}: no page errors`, errors.length === 0 && !(await G(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 200));
const locked = (page) => G(page, () => ({ look: window.__thornwood.input.look.locked, doc: document.pointerLockElement === window.__thornwood.three.renderer.domElement || !!document.pointerLockElement }));

const summary = { gl, sizes: {} };

for (const size of SIZES) {
  const tag = `@${size.name}`;
  const S = (summary.sizes[size.name] = {});

  // ---------------------------------------------------------------- 1. the mouse, Settings, the pause card
  if (ONLY.includes('mouse')) {
    const { ctx, page, errors } = await open(size, '?seed=11');
    const d = await G(page, () => ({ wanted: window.__thornwood.input.look.wanted, supported: window.__thornwood.input.look.supported, title: window.__thornwood.hud.isOpen('title') }));
    check(`mouse${tag}: with no ?mouselock the game wants the captured mouse (what players get)`, d.wanted && d.supported && d.title, JSON.stringify(d));
    // Settings from the title card
    await page.click('.tw-panel[data-panel="title"] .tw-set-open');
    await page.click('.tw-set-tab[data-sec="camera"]');
    await page.waitForSelector('[data-cam="sensitivity"] input');
    await shot(page, `settings-camera${tag}`);
    const before = await G(page, () => window.__thornwood.rig.settings());
    await page.focus('[data-cam="sensitivity"] input');
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await page.click('[data-cam="invertY"] input');
    const after = await G(page, () => ({ rig: window.__thornwood.rig.settings(), shown: document.querySelector('[data-cam="sensitivity"] .tw-set-val').textContent, kept: localStorage.getItem('thornwood.camera') }));
    check(`mouse${tag}: Settings → Camera: the mouse speed slider and invert-Y reach the rig (and are kept)`, Math.abs(after.rig.sensitivity - (before.sensitivity + 0.3)) < 1e-6 && after.rig.invertY === true && after.shown === String(Math.round(after.rig.sensitivity * 100)) && /invertY/.test(after.kept || ''), JSON.stringify({ before, ...after }));
    await page.click('.tw-set-tab[data-sec="controls"]');
    const keys = await G(page, () => document.querySelector('.tw-set-keys').innerText);
    await shot(page, `settings-controls${tag}`);
    check(`mouse${tag}: Controls list mouse look, Q or the middle button, Tab, the wheel, O and M, and no Ledger`, /look around/.test(keys) && /Q or middle click/.test(keys) && /Tab/.test(keys) && /Mouse wheel/.test(keys) && /\bO\b[\s\S]*settings/.test(keys) && /\bM\b[\s\S]*sound on or off/.test(keys) && !/ledger/i.test(keys), keys.replace(/\n/g, ' | ').slice(0, 300));
    await page.keyboard.press('Escape');
    const t1 = await G(page, () => ({ title: window.__thornwood.hud.isOpen('title'), settings: window.__thornwood.hud.isOpen('settings') }));
    check(`mouse${tag}: Esc closes Settings back to the title card`, t1.title && !t1.settings, JSON.stringify(t1));
    // Start, Begin, and the first click on the game takes the mouse; it is not a swing
    await page.click('.tw-panel[data-panel="title"] .tw-btn-primary, .tw-panel[data-panel="title"] button');
    await gameWait(page, 300).catch(() => {});
    if (await G(page, () => window.__thornwood.hud.isOpen('howto'))) await page.click('.tw-panel[data-panel="howto"] .tw-btn-primary, .tw-panel[data-panel="howto"] button');
    await page.waitForFunction(() => !window.__thornwood.loop.paused, null, { timeout: 10000 }).catch(() => {});
    await G(page, () => window.__tw3.wire());
    await page.mouse.click(size.w / 2, size.h / 2);
    await page.waitForFunction(() => window.__thornwood.input.look.locked, null, { timeout: 5000 }).catch(() => {});
    await gameWait(page, 300);
    const l1 = await locked(page);
    const swung = await G(page, () => window.__tw3.ev.filter((e) => e.n === 'combat:windup' && e.who === 'player').length);
    check(`mouse${tag}: the first click on the game takes the mouse, and is not a swing`, l1.look && swung === 0, JSON.stringify({ ...l1, swung }));
    // a look through the captured mouse's path turns the view
    const look = await G(page, () => {
      const g = window.__thornwood;
      const y0 = g.rig.yaw;
      g.input.injectLook(120, 0);
      return { turned: +(g.rig.yaw - y0).toFixed(3) };
    });
    check(`mouse${tag}: mouse movement turns the view`, Math.abs(look.turned) > 0.05, JSON.stringify(look));
    // invert-Y (set above in Settings) flips which way the view tilts, through the mouse's path
    const inv = await G(page, () => {
      const g = window.__thornwood;
      const tilt = () => {
        g.rig.look(0, -400); // from the middle of the range, so neither way hits a limit
        g.rig.look(0, 200);
        const p0 = g.rig.pitch;
        g.input.injectLook(0, 60);
        return g.rig.pitch - p0;
      };
      const inverted = tilt();
      g.rig.setInvertY(false);
      const plain = tilt();
      return { inverted: Math.sign(inverted), plain: Math.sign(plain), d: [+inverted.toFixed(3), +plain.toFixed(3)] };
    });
    check(`mouse${tag}: invert-Y flips which way the view tilts`, inv.inverted !== 0 && inv.inverted === -inv.plain, JSON.stringify(inv));
    // O: Settings opens and frees the mouse; O again closes it; a click takes the mouse back
    await page.keyboard.press('KeyO');
    await wall(300);
    const o1 = { open: await G(page, () => window.__thornwood.hud.isOpen('settings')), ...(await locked(page)) };
    await shot(page, `settings-from-game${tag}`);
    await page.keyboard.press('KeyO');
    await wall(200);
    const o2 = await G(page, () => ({ open: window.__thornwood.hud.isOpen('settings'), paused: window.__thornwood.loop.paused }));
    await page.mouse.click(size.w / 2, size.h / 2);
    // the browser tells the page the mouse is taken a frame or two later (software rendering is slow)
    await page.waitForFunction(() => window.__thornwood.input.look.locked, null, { timeout: 5000 }).catch(() => {});
    const o3 = await locked(page);
    check(`mouse${tag}: O opens Settings and frees the mouse; O closes it; a click takes the mouse back`, o1.open && !o1.look && !o2.open && !o2.paused && o3.look, JSON.stringify({ o1, o2, o3 }));
    // Esc (the browser's own key frees the mouse): the pause card, with O and M on it
    await G(page, () => {
      // headless Chromium keeps Esc for itself only sometimes: free the lock as the browser does
      document.exitPointerLock();
    });
    await wall(400);
    const pc = await G(page, () => ({ pause: window.__thornwood.hud.isOpen('pause'), text: document.querySelector('.tw-panel[data-panel="pause"]')?.innerText || '', settingsBtn: !!document.querySelector('.tw-panel[data-panel="pause"] .tw-set-open') }));
    await shot(page, `pause-card${tag}`);
    check(`mouse${tag}: freeing the mouse pauses; the pause card lists O (settings) and M (sound), has Settings, no Ledger`, pc.pause && /O\s*settings/.test(pc.text) && /M\s*sound on or off/.test(pc.text) && pc.settingsBtn && !/ledger/i.test(pc.text), JSON.stringify({ ...pc, text: pc.text.replace(/\n/g, ' | ').slice(0, 260) }));
    S.mouse = { before, after: after.rig, look, o1, o3 };
    await noErrors(page, errors, `mouse${tag}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2. the sound follows the bodies
  if (ONLY.includes('sound')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    await page.mouse.click(size.w / 2, size.h / 2); // the first click: the audio wakes, the mouse is taken
    await wall(300);
    await G(page, () => window.__tw3.wire());
    await G(page, () => window.__tw3.place(-1, -5, 0));
    await gameWait(page, 400);
    // walk, then run, up the path
    const t0 = await G(page, () => window.__thornwood.loop.time);
    await page.keyboard.down('KeyW');
    await gameWait(page, 3000);
    await page.keyboard.up('KeyW');
    await gameWait(page, 400);
    const feet = await G(page, (t0) => {
      const g = window.__thornwood;
      const ev = window.__tw3.ev.filter((e) => e.t >= t0 && e.n === 'body:step' && e.who === 'player');
      const snd = window.__tw3.log.filter((e) => e.t >= t0 && e.name === 'step' && !e.at);
      // each sound in the same frame as its foot
      const paired = snd.filter((s) => ev.some((e) => Math.abs(e.t - s.t) < 1e-6)).length;
      return { feet: ev.length, sounds: snd.length, paired, bodySteps: g.view.of(g.player)?.steps ?? null, is3d: !!g.view.of(g.player)?.is3d, moved: +(g.player.pos.z + 5).toFixed(1) };
    }, t0);
    check(`sound${tag}: your footfalls are your 3D body's planted feet (one each, in the same frame)`, feet.is3d && feet.feet >= 4 && feet.sounds === feet.feet && feet.paired === feet.sounds, JSON.stringify(feet));
    // the goblin walks to you: its footfalls, quieter and placed
    const g1 = await G(page, () => {
      const g = window.__thornwood;
      const at = window.__tw3.rel(0, 9);
      const gob = g.ai.spawn('goblin', at);
      window.__tw3Gob = gob;
      return { id: gob.id, t: g.loop.time };
    });
    // it comes for you (or circles): wait until its feet have landed a few times
    for (let i = 0; i < 12; i++) {
      await gameWait(page, 500);
      await G(page, () => window.__tw3.settle());
      const n = await G(page, (id) => window.__tw3.ev.filter((e) => e.n === 'body:step' && e.who === id).length, g1.id);
      if (n >= 3) break;
    }
    const gf = await G(page, (g1) => {
      const s = window.__tw3.log.filter((e) => e.t >= g1.t && e.name === 'step' && e.gapKey === g1.id);
      const ev = window.__tw3.ev.filter((e) => e.t >= g1.t && e.n === 'body:step' && e.who === g1.id);
      return { sounds: s.length, feet: ev.length, gain: s[0]?.gain ?? null, placed: s.every((x) => x.at && Number.isFinite(x.at.x)) };
    }, g1);
    check(`sound${tag}: the goblin's footfalls sound, quieter and placed where it walks`, gf.feet >= 2 && gf.sounds >= 1 && gf.placed && gf.gain < 1, JSON.stringify(gf));
    // Q: the lock-on's click; Q again lets go
    const tq = await G(page, () => window.__thornwood.loop.time);
    await page.keyboard.press('KeyQ');
    await gameWait(page, 200);
    await page.keyboard.press('KeyQ');
    await gameWait(page, 200);
    const lk = await G(page, (tq) => window.__tw3.log.filter((e) => e.t >= tq && e.name === 'lock-on').map((e) => e.off), tq);
    check(`sound${tag}: Q locks on with a small click, and lets go with another`, lk.length === 2 && lk[0] === false && lk[1] === true, JSON.stringify(lk));
    // a light swing at the goblin held still in front of you: the whoosh at the clip's swing, the
    // hit at hitAt
    const sw = await G(page, () => {
      const g = window.__thornwood;
      const gob = window.__tw3Gob;
      gob.data.ai.mode = 'hold';
      gob.hp = gob.hpMax = 9999;
      const at = window.__tw3.rel(0, 1.3);
      window.__tw3.put(gob, at.x, at.z, g.rig.yaw + Math.PI);
      g.player.facing = g.player.prevFacing = g.rig.yaw;
      g.loop.timeScale = 0.25;
      return { t: g.loop.time };
    });
    await gameWait(page, 100);
    await page.mouse.down();
    await wall(60);
    await page.mouse.up();
    await gameWait(page, 200);
    await G(page, () => (window.__thornwood.loop.timeScale = 1));
    await gameWait(page, 600);
    const swing = await G(page, (sw) => {
      const g = window.__thornwood;
      const w = window.__tw3.ev.find((e) => e.t >= sw.t && e.n === 'combat:windup' && e.who === 'player');
      const s = window.__tw3.log.find((e) => e.t >= sw.t && e.name === 'swing' && !e.at);
      const h = window.__tw3.ev.find((e) => e.t >= sw.t && e.n === 'combat:hit' && e.by === 'player');
      const hs = window.__tw3.log.find((e) => e.t >= sw.t && e.name === 'hit-flesh');
      return { windup: w?.t, hitAt: w?.hitAt, swing: s?.t, hit: h?.t, hitSound: hs?.t, step: g.loop.stats ? 1 / 60 : null };
    }, sw);
    const STEP = 1 / 60 + 1e-6;
    check(`sound${tag}: a light swing's whoosh starts at its clip's swing (just before the blow), the hit sounds at hitAt`, swing.windup != null && swing.swing > swing.windup && swing.swing < swing.hitAt && swing.hitAt - swing.swing <= 0.1 + STEP && swing.hit != null && Math.abs(swing.hit - swing.hitAt) <= STEP && Math.abs(swing.hitSound - swing.hit) < 1e-6, JSON.stringify(swing));
    await shot(page, `sound-swing${tag}`);
    // locked on the goblin, it falls: the lock lets go by itself, and you hear it let go
    const td = await G(page, () => window.__thornwood.loop.time);
    await page.keyboard.press('KeyQ');
    await gameWait(page, 200);
    await G(page, () => {
      const g = window.__thornwood;
      g.combat.damage(window.__tw3Gob, 1e6, { source: g.player, kind: 'light' });
    });
    await gameWait(page, 1500);
    await G(page, () => window.__tw3.settle());
    const drop = await G(page, (td) => ({ locked: !!window.__thornwood.rig.locked, clicks: window.__tw3.log.filter((e) => e.t >= td && e.name === 'lock-on').map((e) => e.off) }), td);
    check(`sound${tag}: a lock that ends by itself (the goblin falls) is heard letting go`, !drop.locked && drop.clicks.length === 2 && drop.clicks[0] === false && drop.clicks[1] === true, JSON.stringify(drop));
    S.sound = { feet, goblinFeet: gf, lock: lk, swing };
    await noErrors(page, errors, `sound${tag}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 3. see-through, the edge mark, the ghost
  if (ONLY.includes('see')) {
    const { ctx, page, errors } = await open(size, '?skipintro&seed=11');
    await G(page, () => window.__tw3.wire());
    await G(page, () => window.__tw3.place(-1, -5, 0));
    await gameWait(page, 600);
    // the goblin beyond you, the hunter stepping in front of it
    await G(page, () => {
      const g = window.__thornwood;
      const a = window.__tw3.rel(1.4, 2.6);
      const gob = g.ai.spawn('goblin', a);
      gob.data.ai.mode = 'hold';
      gob.facing = gob.prevFacing = g.rig.yaw + Math.PI;
      window.__tw3Gob = gob;
      const hunter = g.entities.ofKind('person').find((e) => /Isolde/.test(e.name || ''));
      const b = window.__tw3.rel(1.15, 0.5);
      window.__tw3.put(hunter, b.x, b.z, 0);
      window.__tw3Speed = hunter.speed;
      hunter.speed = 0;
      window.__tw3Hunter = hunter;
    });
    await gameWait(page, 700);
    const see = await G(page, () => {
      const g = window.__thornwood;
      const h = window.__tw3Hunter;
      const hb = g.view.of(h);
      const gb = g.view.of(window.__tw3Gob);
      return { hunterFx: +(h.fx.alpha ?? 1).toFixed(2), hunterBody: +(hb?.material?.opacity ?? -1).toFixed(2), hunter3d: !!hb?.is3d, goblinBody: +(gb?.material?.opacity ?? -1).toFixed(2), goblinTransparent: !!gb?.material?.transparent };
    });
    await shot(page, `see-hunter-3d${tag}`);
    await G(page, () => (window.__tw3Hunter.speed = window.__tw3Speed));
    check(`see${tag}: the hunter's 3D body thins as round 2's see-through says (fx.alpha); the goblin's stays whole`, see.hunter3d && see.hunterFx < 0.5 && Math.abs(see.hunterBody - see.hunterFx) < 0.02 && see.goblinBody === 1 && !see.goblinTransparent, JSON.stringify(see));
    // the goblin behind you winds up at you: the mark at the edge on its side, through rig.toScreen
    const m = await G(page, () => {
      const g = window.__thornwood;
      const gob = window.__tw3Gob;
      const at = window.__tw3.rel(-1.6, -2.4); // behind you, to the left
      window.__tw3.put(gob, at.x, at.z);
      gob.facing = gob.prevFacing = Math.atan2(g.player.pos.x - at.x, g.player.pos.z - at.z);
      g.loop.timeScale = 0.05;
      g.combat.attack(gob, 'stab', { aim: { x: g.player.pos.x, z: g.player.pos.z }, target: g.player.id, windup: 0.4 });
      const s = g.rig.toScreen({ x: at.x, y: 1, z: at.z }, innerWidth, innerHeight);
      return { proj: s };
    });
    await wall(900);
    const mk = await G(page, () => ({
      marks: [...document.querySelectorAll('.tw-fight-mark')].filter((n) => !n.hidden && getComputedStyle(n).display !== 'none').map((n) => {
        const r = n.getBoundingClientRect();
        return { x: Math.round((r.left + r.right) / 2), y: Math.round((r.top + r.bottom) / 2) };
      }),
    }));
    await shot(page, `mark-3d${tag}`);
    await G(page, () => (window.__thornwood.loop.timeScale = 1));
    check(`see${tag}: a wind-up behind you shows one mark at the screen's edge, on the goblin's side (left half, low)`, mk.marks.length === 1 && mk.marks[0].x < size.w / 2 && mk.marks[0].y > size.h / 2, JSON.stringify({ ...m, ...mk }));
    // Foresight: the ghost is a pale, see-through 3D clone of the goblin
    await gameWait(page, 800);
    const gh = await G(page, () => {
      const g = window.__thornwood;
      const gob = window.__tw3Gob;
      window.__tw3.put(gob, window.__tw3.rel(0, 3).x, window.__tw3.rel(0, 3).z);
      g.ledger.test.core.stage = 3;
      const got = [];
      const off = g.bus.on('ledger:foresight', (e) => got.push(e));
      g.pause('check');
      g.bus.emit('ai:intent', { foeId: gob.id, move: 'lunge', against: 'light', confidence: 0.85, at: g.time, actsAt: g.time + 0.45, plan: 'sidestep-first-swing' });
      off();
      return { got: got.length, look: gob.look.id };
    });
    await wall(300);
    const ghosts = await G(page, (id) => window.__tw3.bodies(id), gh.look);
    await shot(page, `foresight-ghost-3d${tag}`);
    await G(page, () => window.__thornwood.resume('check'));
    const pale = ghosts.filter((b) => b.ghost && b.visible && b.transparent && b.opacity < 0.7 && b.emissive > 0.05);
    const solid = ghosts.filter((b) => !b.ghost && b.visible);
    check(`see${tag}: Foresight's ghost is a pale, see-through 3D clone of the goblin (beside the goblin's own body)`, gh.got === 1 && pale.length === 1 && solid.length >= 1, JSON.stringify({ gh, ghosts }));
    S.see = { see, mark: mk, ghosts };
    await noErrors(page, errors, `see${tag}`);
    await ctx.close();
  }
}

await browser.close();
server.close();
await writeFile(path.join(OUT, 'proto_r3_merge_check.json'), JSON.stringify({ rows, summary }, null, 1));
const failed = rows.filter((r) => !r.ok);
console.log(`\n${rows.length - failed.length}/${rows.length} passed`);
process.exit(failed.length ? 1 : 0);
