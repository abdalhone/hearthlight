// Thornwood Edge, round 3 verifier A's browser check (proto/DESIGN.md §17.5): the fight in 3D, in
// Chromium at 1280x720 and 1920x1080, with the captured mouse (no ?mouselock).
//
//   node scripts/proto_r3_verify_a_check.mjs [--no-build] [--out DIR] [--sizes 720,1080]
//
// Most parts play STEPPED: the game paused for the check and stepped by hand, each step drawn into
// the 3D bodies (view.render) and the camera (rig.apply), the keys pressed through input.inject
// (the path a key takes): on a shared, software-rendered machine a frame takes a quarter of a
// second, and stepping sees every 1/60 s of play.
//
//   frame:  locked on a goblin a metre away the player's body does not hide it; in a live fight
//           (strafe D then A, guard, swing) both stay on screen; how much of the goblin the player
//           covers, and how far the view turns in one step
//   keys:   locked on, A and D strafe round the goblin (the line to it, not the camera); a roll
//           each way plays its own Dodge clip
//   hits:   every swing's clip passes its hit frame at the kit's hitAt, the blow (combat:hit,
//           guard, parry) in that step, the whoosh just before it, the hit's sound with it; the
//           goblin's every wind-up red (blade and eyes) with its sound from the start; no blow on
//           you without a wind-up of 0.3 s
//   still:  a goblin standing (the idle, the clock still) keeps one bend of its back
//   feet:   every footfall sound is a planted 3D foot; how much of a locked backpedal the feet carry
//   cost:   the game's own JavaScript per frame (loop.stats.cpuMs) at the size, in a fight
// Screenshots (deviceScaleFactor 1) into --out. Exit 1 on a failed check. Heavy: run it alone.
import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const META = JSON.parse(await readFile(path.join(HERE, 'proto/assets/clips.json'), 'utf8'));
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-r3-verify-a');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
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
  rows.push({ step, ok: !!ok, evidence: String(evidence).slice(0, 500) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${step}${evidence ? ` — ${String(evidence).slice(0, 500)}` : ''}`);
};
const info = (step, evidence) => console.log(`INFO ${step} — ${evidence}`);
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
window.__va = (() => {
  const g = () => window.__thornwood;
  const snd = [], ev = [], frames = [];
  let on = false;
  function wire() {
    const G = g();
    const orig = G.audio.play.bind(G.audio);
    G.audio.play = (name, o = {}) => { snd.push({ name, t: G.loop.time, at: !!o.at }); return orig(name, o); };
    for (const n of ['body:step', 'combat:windup', 'combat:hit', 'combat:guard', 'combat:parry', 'camera:lock'])
      G.bus.on(n, (e = {}) => { const a = e.attacker || e.entity; ev.push({ n, t: G.loop.time, who: (a || e.target)?.id, tgt: e.target?.id ?? null, busy: a?.busy && a.busy.hitAt != null ? { k: a.busy.k, start: a.busy.start, hitAt: a.busy.hitAt, dashAt: a.busy.dashAt } : null }); });
    const render = G.view.render.bind(G.view);
    G.view.render = (alpha, rig) => {
      const r = render(alpha, rig);
      if (on) {
        const rec = { t: G.loop.time, b: {} };
        for (const e of G.entities.all()) {
          if (e.kind !== 'player' && e.kind !== 'foe') continue;
          const a = G.view.of(e); if (!a || !a.is3d) continue;
          rec.b[e.id] = { L: (a.lastLayers || []).map((l) => [l.clip, l.weight, l.time, l.mask || '', l.group || '']), glint: a.glintK || 0, sp: Math.hypot(e.vel.x, e.vel.z), x: e.pos.x, z: e.pos.z, busy: e.busy ? e.busy.kind : null, scale: a._gaitScale };
        }
        frames.push(rec);
      }
      return r;
    };
  }
  function place(e, x, z, f) { e.pos.x = e.prev.x = x; e.pos.z = e.prev.z = z; if (f != null) e.facing = e.prevFacing = f; }
  function settle() { const G = g(); for (let i = 0; i < 8 && G.growth.pending > 0; i++) { const o = G.growth.test.core.offer(); if (!o || !o.cards.length) break; G.growth.pick(o.cards[0].id); } G.hud.closePanel('levelup'); }
  function step(n = 1, each = null) { const G = g(); for (let i = 0; i < n; i++) { G.loop.stepOnce(1); G.rig.apply(1, 1 / 60); G.view.render(1, G.rig); if (each) each(); } }
  function press(a, n = 1) { g().input.inject(a, true); step(n); g().input.inject(a, false); }
  function hold(a, v) { g().input.inject(a, v); }
  function stage() {
    const G = g();
    G.story.go('path'); G.story.go('clearing'); settle();
    for (const e of G.entities.ofKind('foe')) G.entities.remove(e);
    G.ai.forget();
    place(G.player, 0, 34, 0); G.player.hp = G.player.hpMax = 999; G.rig.snap(); wire();
    G.pause('check');
    const gob = G.ai.spawn('goblin', { x: 0.3, z: 35.0, facing: Math.PI }); G.ai.test.grow(gob); gob.hp = gob.hpMax = 9999; gob.data.ai.mode = 'hold';
    window.__gob = gob;
    step(10); G.rig.lockOn(gob); G.bus.emit('camera:lock', { target: gob }); step(150);
    return gob.id;
  }
  // how much of the goblin's screen box the player's covers (the goblin behind), both on screen
  function cover() {
    const G = g(), THREE = G.three.THREE, cam = G.three.camera, v = new THREE.Vector3(), c = G.three.canvas, w = c.clientWidth, h = c.clientHeight;
    const box = (e, hh, hw) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const dx of [-hw, hw]) for (const dz of [-hw, hw]) for (const y of [0, hh]) { v.set(e.pos.x + dx, y, e.pos.z + dz).project(cam); const sx = (v.x * .5 + .5) * w, sy = (-v.y * .5 + .5) * h; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); } return { x0, x1, y0, y1, d: Math.hypot(e.pos.x - cam.position.x, e.pos.z - cam.position.z) }; };
    const p = box(G.player, 1.75, 0.3), q = box(window.__gob, 1.31, 0.28);
    const cov = q.d > p.d ? Math.max(0, Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0)) * Math.max(0, Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0)) / ((q.x1 - q.x0) * (q.y1 - q.y0)) : 0;
    return { cov, on: q.x0 > 0 && q.x1 < w && q.y0 > 0 && q.y1 < h && p.x0 > 0 && p.x1 < w && p.y0 > 0 && p.y1 < h, sep: Math.hypot(window.__gob.pos.x - G.player.pos.x, window.__gob.pos.z - G.player.pos.z) };
  }
  return { g, wire, snd, ev, frames, place, settle, step, press, hold, stage, cover, rec(v) { on = v; } };
})();
`;

async function open(size) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(base + '?skipintro&seed=7', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood && window.__thornwood.loop && window.__thornwood.loop.stats.frames > 5, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__thornwood.debug.snapshot().actors3d.status === 'ready', null, { timeout: 60000 }).catch(() => {});
  await page.addScriptTag({ content: HELPERS });
  // the first click takes the mouse (what players get)
  await page.mouse.click(size.w / 2, size.h / 2);
  await page.waitForFunction(() => window.__thornwood.input.look.locked, null, { timeout: 5000 }).catch(() => {});
  return { ctx, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const E = (page, fn, arg) => page.evaluate(fn, arg);
const summary = { gl, sizes: {} };

for (const size of SIZES) {
  const tag = `@${size.name}`;
  const S = (summary.sizes[size.name] = {});
  const { ctx, page, errors } = await open(size);
  await E(page, () => window.__va.stage());

  // ---------------------------------------------------------------- frame
  const held = await E(page, () => window.__va.cover());
  await page.waitForTimeout(1200);
  await shot(page, `frame-held-1m${tag}`);
  check(`frame${tag}: locked on a goblin a metre away, the player's body hides at most a tenth of it; both on screen`, held.cov <= 0.1 && held.on, JSON.stringify(held));
  const fight = await E(page, () => {
    const va = window.__va, g = va.g(), gob = window.__gob;
    gob.data.ai.mode = 'fight';
    const rows = [];
    let last = g.rig.yaw;
    const each = () => { const c = va.cover(); const y = g.rig.yaw; c.dyaw = Math.abs(Math.atan2(Math.sin(y - last), Math.cos(y - last))); last = y; rows.push(c); };
    for (const [k, n] of [['right', 180], ['left', 180], ['guard', 120], [null, 120]]) {
      if (k) va.hold(k, true);
      for (let i = 0; i < n; i++) { if (!k && i % 25 === 0) va.press('light'); else va.step(1); each(); }
      if (k) va.hold(k, false);
    }
    const close = rows.filter((x) => x.sep < 1.6);
    const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
    gob.data.ai.mode = 'hold';
    return { steps: rows.length, close: close.length, coverClose: +mean(close.map((x) => x.cov)).toFixed(2), offScreen: rows.filter((x) => !x.on).length, dyawMax: +Math.max(...rows.map((x) => x.dyaw)).toFixed(3), sep: [+Math.min(...rows.map((x) => x.sep)).toFixed(2), +Math.max(...rows.map((x) => x.sep)).toFixed(2)] };
  });
  await page.waitForTimeout(1200);
  await shot(page, `frame-fight${tag}`);
  S.frame = { held, fight };
  check(`frame${tag}: in a live locked fight (strafe, guard, swing) both stay on screen every step`, fight.offScreen === 0, JSON.stringify(fight));
  info(`frame${tag}`, `at under 1.6 m the player still covers ${(fight.coverClose * 100).toFixed(0)}% of the goblin's box on average (it presses in to ${fight.sep[0]} m); the view turns at most ${fight.dyawMax} rad in a step`);

  // ---------------------------------------------------------------- keys, rolls, hits, wind-ups, feet
  const marks = await E(page, () => {
    const va = window.__va, g = va.g(), gob = window.__gob, p = g.player;
    const marks = [];
    const M = (n) => marks.push({ n, t: g.loop.time, at: [p.pos.x, p.pos.z], foe: [gob.pos.x, gob.pos.z] });
    const reset = (d = 1.6) => { va.place(p, 0, 34); va.place(gob, 0, 34 + d, Math.PI); p.stamina = p.staminaMax; va.step(20); };
    va.rec(true);
    for (const k of ['back', 'left', 'right']) { reset(); M('walk-' + k); va.hold(k, true); va.step(40); va.hold(k, false); M('walk-' + k + '-end'); va.step(20); }
    for (const k of ['left', 'right', 'back', 'forward']) { reset(); M('roll-' + k); va.hold(k, true); va.step(6); va.press('roll'); va.step(30); va.hold(k, false); M('roll-' + k + '-end'); }
    reset(); M('combo');
    for (let i = 0; i < 3; i++) { va.press('light'); let n = 0; while (n++ < 120) { const b = p.busy; if (!b || (b.kind === 'attack:light' && g.loop.time >= b.activeEnd + (b.until - b.activeEnd) * 0.5)) break; va.step(1); } }
    va.step(80);
    reset(); M('heavy'); va.press('heavy'); va.step(90);
    reset(); M('guard'); va.hold('guard', true); va.step(15); g.combat.attack(gob, 'stab', { aim: { x: p.pos.x, z: p.pos.z }, target: 'player' }); va.step(60); va.hold('guard', false); va.step(30);
    reset(); M('parry'); g.combat.attack(gob, 'stab', { aim: { x: p.pos.x, z: p.pos.z }, target: 'player' });
    { let n = 0; while (n++ < 120 && g.loop.time < gob.busy.hitAt - 0.08) va.step(1); }
    va.hold('guard', true); va.step(40); va.hold('guard', false); va.step(60);
    for (const k of ['stab', 'lunge', 'dirt', 'slip']) { reset(k === 'lunge' ? 3 : 1.6); M('gob-' + k); g.combat.attack(gob, k, { aim: { x: p.pos.x, z: p.pos.z }, target: 'player', dir: k === 'slip' ? { x: 1, z: 0 } : null }); va.step(90); }
    // the goblin waits: two seconds of idle, then the clock stands still
    reset(); M('still');
    const sp = () => window.__thornwood.view.of(gob).inst.bones.spine.quaternion.clone();
    const q0 = sp(); va.step(120); const q1 = sp();
    for (let i = 0; i < 30; i++) { g.rig.apply(1, 1 / 60); g.view.render(1, g.rig); }
    const q2 = sp();
    marks.push({ n: 'spine', turned: [q0.angleTo(q1), q1.angleTo(q2)] });
    M('end');
    va.rec(false);
    return marks;
  });
  const D = await E(page, () => ({ frames: window.__va.frames, ev: window.__va.ev, snd: window.__va.snd, gob: window.__gob.id }));
  const mk = (n) => marks.find((m) => m.n === n);
  const between = (a, b) => D.frames.filter((f) => f.t >= mk(a).t && f.t < mk(b).t);
  // keys: locked, A and D go round the goblin (the line to it, not the camera)
  const strafe = ['left', 'right'].map((k) => {
    // the way the player moves in one step, a few steps in, against the line to the goblin then
    const fr = between('walk-' + k, 'walk-' + k + '-end');
    const out = [];
    for (let i = 6; i < 20 && i < fr.length; i++) {
      const a = fr[i - 1].b.player;
      const b = fr[i].b.player;
      const foe = fr[i - 1].b[D.gob];
      const tx = foe.x - a.x;
      const tz = foe.z - a.z;
      const mx = b.x - a.x;
      const mz = b.z - a.z;
      if (Math.hypot(mx, mz) < 1e-4) continue;
      out.push((mx * tx + mz * tz) / Math.hypot(tx, tz) / Math.hypot(mx, mz));
    }
    return { k, along: +Math.max(...out.map(Math.abs)).toFixed(2) };
  });
  check(`keys${tag}: locked on, A and D strafe round the goblin (no drift toward or away from it)`, strafe.every((s) => Math.abs(s.along) < 0.15), JSON.stringify(strafe));
  // rolls: each way its own Dodge clip
  const want = { left: 'Dodge_Left', right: 'Dodge_Right', back: 'Dodge_Backward', forward: 'Dodge_Forward' };
  const rolls = Object.keys(want).map((k) => {
    const fr = between('roll-' + k, 'roll-' + k + '-end').map((f) => f.b.player).filter((x) => x.busy === 'roll');
    const n = {};
    for (const x of fr) {
      const l = x.L.filter((q) => /Dodge/.test(q[0])).sort((p, q) => q[1] - p[1])[0];
      if (l) n[l[0]] = (n[l[0]] || 0) + 1;
    }
    return { k, clips: n };
  });
  check(`keys${tag}: locked on, a roll each way (A, D, S, W + Space) plays that way's Dodge clip`, rolls.every((r) => Object.keys(r.clips).length === 1 && r.clips[want[r.k]] > 10), JSON.stringify(rolls));
  // hits: each swing's hit frame at hitAt, the blow in that step, the sounds
  const STEP = 1 / 60 + 1e-6;
  const atk = [];
  for (const w of D.ev.filter((e) => e.n === 'combat:windup' && e.busy)) {
    const b = w.busy;
    const id = w.who;
    const fr = D.frames.filter((x) => x.b[id] && x.t >= b.start - 0.02 && x.t <= b.hitAt + 0.2);
    const lay = (x) => x.b[id].L.filter((l) => l[4] === 'attack:' + b.start).sort((p, q) => q[1] - p[1])[0];
    const before = fr.filter((x) => x.t < b.hitAt - 1e-9).pop();
    const after = fr.find((x) => x.t >= b.hitAt - 1e-9);
    const la = before && lay(before);
    const lb = after && lay(after);
    const m = META[(la || lb)?.[0]];
    if (!m || b.k === 'feint') continue;
    const blow = D.ev.find((e) => (e.n === 'combat:hit' ? e.who === id : e.n === 'combat:guard' || e.n === 'combat:parry') && e.t >= b.hitAt - 1e-9 && e.t <= b.hitAt + 0.05);
    const swing = D.snd.find((s) => /swing$/.test(s.name) && s.name !== 'heavy-windup' && s.t >= b.start - 1e-9 && s.t <= b.hitAt + 1e-9 && (id === 'player' ? !s.at : s.at));
    const hitSnd = blow && D.snd.find((s) => /^hit-|^parry/.test(s.name) && Math.abs(s.t - blow.t) < 1e-6);
    const winding = fr.filter((x) => x.t > b.start + 0.08 && x.t < b.hitAt - 1e-9);
    atk.push({
      who: id === 'player' ? 'player' : 'goblin',
      k: b.k,
      clipCross: la && lb ? la[2] <= m.hit + 1e-3 && lb[2] >= m.hit - 1e-3 : false,
      blowDt: blow ? blow.t - b.hitAt : null,
      whoosh: swing ? +(b.hitAt - swing.t).toFixed(3) : null,
      hitSnd: blow ? !!hitSnd : null,
      glint: id === 'player' ? null : +Math.min(...winding.map((x) => x.b[id].glint)).toFixed(2),
      windupSnd: id === 'player' ? null : D.snd.some((s) => s.name === 'gob-windup' && Math.abs(s.t - b.start) < 1e-6),
      windup: +(b.hitAt - b.start).toFixed(3),
    });
  }
  S.attacks = atk;
  check(`hits${tag}: every swing's clip passes its hit frame at the kit's hitAt, and its blow lands in that step`, atk.length >= 9 && atk.every((a) => a.clipCross && (a.blowDt == null || (a.blowDt >= 0 && a.blowDt <= STEP))), JSON.stringify(atk.map((a) => `${a.who} ${a.k}: ${a.clipCross ? 'cross' : 'NO cross'} blow+${a.blowDt == null ? 'none' : a.blowDt.toFixed(4)}`)));
  check(`hits${tag}: a swing's whoosh starts just before its blow (<= 0.1 s), the hit's sound with the blow`, atk.filter((a) => a.k !== 'dirt' && a.k !== 'heavy').every((a) => a.whoosh != null && a.whoosh > 0 && a.whoosh <= 0.1 + STEP) && atk.every((a) => a.hitSnd !== false), JSON.stringify(atk.map((a) => `${a.who} ${a.k}: whoosh -${a.whoosh} hitSnd ${a.hitSnd}`)));
  check(`hits${tag}: the goblin's every wind-up is red (blade and eyes) with its sound from the start, and lasts 0.3 s or more`, atk.filter((a) => a.who === 'goblin').every((a) => a.glint >= 0.8 && a.windupSnd && a.windup >= 0.3 - 1e-9), JSON.stringify(atk.filter((a) => a.who === 'goblin')));
  const onYou = D.ev.filter((e) => e.n === 'combat:hit' && e.tgt === 'player');
  check(`hits${tag}: no blow lands on you without a wind-up of 0.3 s`, onYou.every((e) => e.busy && e.busy.hitAt - e.busy.start >= 0.3 - 1e-9), `${onYou.length} blows on you`);
  const spine = mk('spine').turned;
  check(`still${tag}: a goblin standing keeps one bend of its back (idle 2 s, then the clock still)`, spine[0] < 0.1 && spine[1] < 0.02, `spine turned ${spine.map((x) => x.toFixed(3)).join(' then ')} rad`);
  // feet
  const steps = D.ev.filter((e) => e.n === 'body:step');
  const ss = D.snd.filter((s) => s.name === 'step');
  check(`feet${tag}: every footfall sound is a 3D foot that landed, in the same step`, ss.length > 4 && ss.every((s) => steps.some((e) => Math.abs(e.t - s.t) < 1e-6)), `${ss.length} sounds, ${steps.length} feet`);
  {
    const fr = between('walk-back', 'walk-back-end').map((f) => f.b.player);
    const r = [];
    for (let i = 1; i < fr.length; i++) {
      const a = fr[i - 1];
      const b = fr[i];
      if (b.sp < 2.5) continue;
      for (const L of b.L) {
        const m = META[L[0]];
        if (!m || !m.speed || L[3] || L[1] < 0.9) continue;
        const pl = a.L.find((q) => q[0] === L[0] && !q[3]);
        if (!pl) continue;
        let dc = L[2] - pl[2];
        if (dc < 0) dc += m.duration;
        r.push((dc * 60 * m.speed * b.scale) / b.sp);
      }
    }
    const mean = r.reduce((s, x) => s + x, 0) / (r.length || 1);
    S.backpedal = +mean.toFixed(2);
    info(`feet${tag}`, `locked backpedal at the kit's pace: the feet carry ${(mean * 100).toFixed(0)}% of the ground covered (Walking_Backwards at its rate limit; the rest slides)`);
  }

  // ---------------------------------------------------------------- cost: a live fight, unpaused
  const cost = await E(page, () => {
    const va = window.__va, g = va.g(), gob = window.__gob;
    va.place(g.player, 0, 34); va.place(gob, 0, 36, Math.PI);
    gob.data.ai.mode = 'fight';
    for (let i = 0; i < 2; i++) { const c = g.ai.spawn('bramble', { x: -3 + i * 6, z: 38 }); c.hp = c.hpMax = 400; }
    g.input.inject('forward', true);
    g.resume('check');
    window.__cost = [];
    const tick = () => { const s = g.loop.stats; window.__cost.push([s.cpuMs, s.updateMs, s.renderMs]); if (window.__cost.length < 400) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    return true;
  });
  void cost;
  for (let i = 0; i < 6; i++) {
    await E(page, () => window.__thornwood.input.inject('light', true));
    await gameWait(page, 250);
    await E(page, () => window.__thornwood.input.inject('light', false));
    await gameWait(page, 350);
  }
  await shot(page, `cost-fight${tag}`);
  const c = await E(page, () => {
    const g = window.__thornwood;
    g.input.inject('forward', false);
    const a = window.__cost.slice(5);
    const col = (k) => a.map((x) => x[k]).sort((x, y) => x - y);
    const mean = (v) => v.reduce((s, x) => s + x, 0) / (v.length || 1);
    // the 3D bodies' own share: the view's render timed alone, 20 times
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) g.view.render(1, g.rig);
    const view = (performance.now() - t0) / 20;
    const cpu = col(0);
    return { frames: a.length, mean: mean(cpu), p95: cpu[Math.floor(cpu.length * 0.95)] ?? null, upd: mean(col(1)), ren: mean(col(2)), view, fps: g.loop.stats.fps, info: g.renderer.info(), bodies: g.view.count3d() };
  });
  S.cost = c;
  // (cpuMs counts the renderer's calls too; with software GL on a shared machine those carry the
  // GPU's work, so the steps and the 3D bodies are checked on their own and the whole reported)
  check(`cost${tag}: in a fight the game's steps and its 3D bodies take under 4 ms a frame`, c.upd + c.view < 4, `steps ${c.upd.toFixed(2)} ms + the 3D bodies ${c.view.toFixed(2)} ms`);
  info(`cost${tag}`, `cpuMs mean ${c.mean.toFixed(2)} ms, p95 ${c.p95?.toFixed(2)} ms over ${c.frames} frames (update ${c.upd.toFixed(2)}, render ${c.ren.toFixed(2)}, of it the 3D bodies ${c.view.toFixed(2)}); ${c.fps.toFixed(1)} fps headless (${gl} GL); ${c.info.calls} draws, ${c.info.triangles} triangles, ${c.bodies} 3D bodies`);
  check(`errors${tag}: no page errors`, errors.length === 0 && !(await E(page, () => window.__thornwood.errors.length)), errors.join(' | ').slice(0, 300));
  await ctx.close();
}

await writeFile(path.join(OUT, 'summary.json'), JSON.stringify({ summary, rows }, null, 2));
await browser.close();
server.close();
const failed = rows.filter((r) => !r.ok);
console.log(`\n${rows.length - failed.length}/${rows.length} passed; screenshots and summary.json in ${OUT}`);
process.exit(failed.length ? 1 : 0);
