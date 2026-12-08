// Thornwood Edge in 3D, the browser check (proto/DESIGN.md §5a): the 3D characters, their
// movement and animation, and the action camera, played with real keys and the mouse on a
// computer (1280x720 and 1920x1080).
//
//   node scripts/proto_3d_check.mjs [--no-build] [--out DIR] [--sizes 720,1080] [--parts load,look,…]
//
//   load:     the models parse; every character is a 3D body (the cast, a goblin, a cur); the
//             how-to names mouse look and lock-on and never the Ledger
//   look:     a click takes the mouse (pointer lock) when the browser grants it, and real mouse
//             movement turns the view; the camera's API turns it the same way (both paths, since
//             headless Chromium may refuse pointer lock); Esc frees the mouse and pauses;
//             sensitivity and invert-Y
//   move:     W walks, keeps going and runs (Running clip, its rate following the ground speed),
//             D turns the body smoothly; the view eases behind a walking player
//   fight:    a goblin: Q locks on (marker over it, the player faces it and strafes with D), the
//             light combo chop -> slice -> stab with each clip's hit frame at the kit's hitAt,
//             the heavy, the roll the way you move (Dodge clip, the FOV kick), the guard
//             (Blocking), the goblin's wind-up with its red glint, sparks and trails, Tab
//   lens:     walking along the cottages, the trees and the fence while the view turns all round
//             at three pitches: the lens is never inside a mesh (rays from the lens against the
//             scene's own meshes: no back face first) nor inside a collision shape
//   cuts:     a cut-in on the goblin starts, ends and hands the camera back with no snap
//   talk:     E by a person opens the talk, frees the mouse; the player's body gestures
//   beats:    the chapter's moments on a 3D body: a pickup (PickUp), the goblin beaten (its
//             fall), the player falling and getting up
//   cost:     the game's own JavaScript per frame while fighting, draws, triangles
// Screenshots (deviceScaleFactor 1) into --out. Exit 1 on a failed check or a page error. Heavy:
// run it alone. Waits are on the game's own clock.
import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIPS = JSON.parse(await readFile(path.join(HERE, 'proto/assets/clips.json'), 'utf8'));
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-3d-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
const PARTS_WANT = opt('--parts') ? opt('--parts').split(',') : null;
const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const summary = { sizes: {} };

// ---------------------------------------------------------------- page helpers

async function open(browser, size, query) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|net::/i.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${open.base}${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood?.loop?.stats.frames > 3 && window.__thornwood.world, null, { timeout: 60000 });
  await page.waitForFunction(() => ['ready', 'failed', 'off'].includes(window.__thornwood.debug.snapshot().actors3d.status), null, { timeout: 90000 });
  return { ctx, page, errors };
}

async function waitGame(page, sec, capMs = 60000) {
  const t0 = await page.evaluate(() => window.__thornwood.loop.time);
  await page.waitForFunction((t) => window.__thornwood.loop.time >= t, t0 + sec, { timeout: capMs, polling: 40 }).catch(() => {});
}
const until = (page, fn, arg, capMs = 30000) =>
  page
    .waitForFunction(fn, arg, { timeout: capMs, polling: 40 })
    .then(() => true)
    .catch(() => false);
const frames = (page, n = 2) => page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); f(); }), n);

async function closePanels(page) {
  await page.evaluate(() => {
    const g = window.__thornwood;
    for (let i = 0; i < 6 && g.hud.closeTop(); i++);
    g.world?.cinema?._skipIntro?.();
  });
}

// A quiet stage: no foe, the player at (x, z) facing `facing`, plenty of health.
const stage = (page, x, z, facing = 0, opts = {}) =>
  page.evaluate(
    ([x, z, f, o]) => {
      const g = window.__thornwood;
      if (o.clear !== false) for (const e of g.entities.ofKind('foe')) g.entities.remove(e);
      const p = g.player;
      if (!p.alive) g.combat.retry();
      p.hp = p.hpMax = 400;
      p.stamina = p.staminaMax;
      p.busy = null;
      p.pos.x = p.prev.x = x;
      p.pos.z = p.prev.z = z;
      p.facing = p.prevFacing = f;
      p.intent.face = f;
      p.vel.x = p.vel.z = 0;
      g.rig.lockOn(null);
      g.rig.yaw = f;
      g.rig.snap();
      g.rig.yaw = f;
    },
    [x, z, facing, opts],
  );

const actorOf = (page, id = 'player') =>
  page.evaluate((id) => {
    const g = window.__thornwood;
    const e = g.entities.get(id);
    const a = g.view.of(e);
    if (!a) return null;
    return {
      is3d: !!a.is3d,
      state: a.anim?.state ?? null,
      layers: (a.lastLayers || []).map((l) => ({ clip: l.clip, w: +l.weight.toFixed(3), t: +l.time.toFixed(3), mask: l.mask })),
      yaw: a.yaw?.a ?? null,
      facing: e.facing,
      speed: Math.hypot(e.vel.x, e.vel.z),
      glint: a.glintK ?? 0,
      height: a.heightM,
    };
  }, id);
const top = (layers, re) => layers.filter((l) => re.test(l.clip)).reduce((a, l) => a + l.w, 0);

// Rays from the lens against the scene's own meshes (the world, not the characters, the effects or
// the sky dome): if the first surface a ray meets faces away from the lens, the lens is inside.
const lensInside = (page) =>
  page.evaluate(() => {
    const g = window.__thornwood;
    const THREE = g.three.THREE;
    const cam = g.three.camera;
    const rc = new THREE.Raycaster();
    rc.near = 0;
    rc.far = 60;
    const targets = [];
    g.world.root.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh) || !o.visible) return;
      if (o.material?.side === THREE.BackSide) return; // the sky dome
      if (/sky|glow|pool|light|smoke|ember|firefl/i.test(o.name || '')) return;
      if (o.material?.transparent && o.material.depthWrite === false) return; // light pools, glows
      targets.push(o);
    });
    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0, -1, 0],
      [0.6, 0.6, 0.5],
      [-0.6, 0.5, -0.6],
    ];
    const p = cam.position.clone();
    for (const d of dirs) {
      const dir = new THREE.Vector3(...d).normalize();
      rc.set(p, dir);
      const hits = rc.intersectObjects(targets, false);
      const h = hits[0];
      if (!h || !h.face) continue;
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (h.instanceId != null) {
        const m = new THREE.Matrix4();
        h.object.getMatrixAt(h.instanceId, m);
        n.copy(h.face.normal).transformDirection(new THREE.Matrix4().multiplyMatrices(h.object.matrixWorld, m));
      }
      // a back face met first, close by: the lens is inside that mesh
      if (n.dot(dir) > 0.05 && h.distance < 6 && h.object.material?.side !== THREE.DoubleSide) return { inside: true, what: h.object.name || h.object.type, dist: +h.distance.toFixed(2) };
    }
    return { inside: false };
  });

// ---------------------------------------------------------------- the parts

async function checkLoad(page, size, shot) {
  const tag = `@${size.name}`;
  const s = await page.evaluate(() => {
    const g = window.__thornwood;
    const gob = g.ai.spawn('goblin', { x: 6, z: -4 });
    const cur = g.ai.spawn('bramble', { x: 7.5, z: -4.5 });
    for (const e of [gob, cur]) e.data.ai && (e.data.ai.mode = 'idle');
    return new Promise((r) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const withLook = g.entities.all().filter((e) => e.look);
          const bodies = withLook.map((e) => ({ id: e.id, look: e.look.id, is3d: !!g.view.of(e)?.is3d, h: g.view.of(e)?.heightM }));
          g.entities.remove(gob);
          g.entities.remove(cur);
          r({ status: g.debug.snapshot().actors3d.status, bodies, failure: null });
        }),
      ),
    );
  });
  check(`load${tag}: the models parse`, s.status === 'ready', s.status);
  const not3d = s.bodies.filter((b) => !b.is3d).map((b) => b.id);
  check(`load${tag}: every character is a 3D body (the cast, a goblin, a cur)`, not3d.length === 0 && s.bodies.some((b) => /goblin/.test(b.look)) && s.bodies.some((b) => /bramble/.test(b.look)), not3d.length ? `billboards: ${not3d.join(', ')}` : s.bodies.map((b) => `${b.look} ${b.h?.toFixed(2)} m`).join(', '));
  await shot(page, `load${tag}`);
}

async function checkHowto(browser, size, shot) {
  const tag = `@${size.name}`;
  const { ctx, page, errors } = await open(browser, size, '?seed=11');
  await until(page, () => document.querySelector('.tw-panel[data-panel="title"]'), null, 20000);
  await page.click('.tw-panel .tw-btn-primary');
  await until(page, () => document.querySelector('.tw-panel[data-panel="howto"] [data-world="keymap"]'), null, 10000);
  const text = await page.evaluate(() => document.querySelector('.tw-panel[data-panel="howto"]')?.textContent || '');
  check(`load${tag}: the how-to names mouse look and lock-on, never the Ledger`, /look around/i.test(text) && /lock on/i.test(text) && !/ledger/i.test(text));
  await shot(page, `howto${tag}`);
  check(`load${tag}: no page error on the cards`, errors.length === 0, errors.slice(0, 2).join(' | '));
  await ctx.close();
}

async function checkLook(page, size, shot) {
  const tag = `@${size.name}`;
  await stage(page, 0, 0, 0.2);
  await waitGame(page, 0.2);
  const box = await page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  // the real path: a click takes the mouse (when the browser grants pointer lock)
  await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2);
  await page.mouse.down();
  await page.mouse.up();
  await frames(page, 3);
  const locked = await until(page, () => window.__thornwood.input.look.locked, null, 3000);
  const swung = await page.evaluate(() => window.__thornwood.player.busy?.kind || null);
  check(`look${tag}: the click that takes the mouse is not a swing`, !swung || !swung.startsWith('attack'), String(swung));
  if (locked) {
    const ev0 = await page.evaluate(() => window.__thornwood.input.look.events);
    for (let i = 0; i < 8; i++) await page.mouse.move(box.x + box.w / 2 + (i + 1) * 30, box.y + box.h / 2, { steps: 2 });
    await frames(page, 3);
    const ev1 = await page.evaluate(() => window.__thornwood.input.look.events);
    // headless Chromium fakes the captured mouse (each move comes with an equal warp back, so the
    // net turn is nothing): here the check is that the moves reach the camera's input; the turn
    // itself is checked through the same API below
    check(`look${tag}: pointer lock granted; the captured mouse's movement reaches the look input`, ev1 > ev0, `${ev1 - ev0} movements`);
    await page.keyboard.press('Escape');
    await frames(page, 4);
    const after = await page.evaluate(() => ({ locked: window.__thornwood.input.look.locked, panels: window.__thornwood.hud.panels() }));
    check(`look${tag}: Esc frees the mouse and pauses`, !after.locked && after.panels.includes('pause'), JSON.stringify(after));
    await closePanels(page);
  } else check(`look${tag}: pointer lock not granted headless (the API path below drives the view)`, true, 'refused by the headless browser');
  // the API path (what pointer lock feeds): the same turn, and the hint to click when the mouse is free
  await page.evaluate(() => window.__thornwood.input.release());
  await frames(page, 2);
  const a = await page.evaluate(() => {
    const g = window.__thornwood;
    const y0 = g.rig.yaw;
    g.input.injectLook(150, 0);
    const y1 = g.rig.yaw;
    const p0 = g.rig.pitch;
    g.input.injectLook(0, 60);
    const p1 = g.rig.pitch;
    g.rig.setInvertY(true);
    g.input.injectLook(0, 60);
    const p2 = g.rig.pitch;
    g.rig.setInvertY(false);
    const sens = g.rig.setSensitivity(2);
    const y2 = g.rig.yaw;
    g.input.injectLook(100, 0);
    const y3 = g.rig.yaw;
    g.rig.setSensitivity(1);
    g.input.injectLook(10000, 50000); // a wild flick: the pitch stops at its limits
    return { y0, y1, p0, p1, p2, sens, turn2: y2 - y3, pitch: g.rig.pitch };
  });
  check(`look${tag}: the camera API turns the view at once (right is right, down looks down)`, a.y1 < a.y0 - 0.3 && a.p1 > a.p0, `yaw ${a.y0.toFixed(2)} -> ${a.y1.toFixed(2)}, pitch ${a.p0.toFixed(2)} -> ${a.p1.toFixed(2)}`);
  check(`look${tag}: invert-Y and sensitivity`, a.p2 < a.p1 && a.sens === 2 && a.turn2 > 0.45, `inverted pitch ${a.p1.toFixed(2)} -> ${a.p2.toFixed(2)}, ×2 turn ${a.turn2.toFixed(2)}`);
  check(`look${tag}: the pitch stays within its limits`, a.pitch <= 1.1 + 1e-6, a.pitch.toFixed(2));
  await page.evaluate(() => window.__thornwood.input.injectLook(0, -50000 / 1.3));
  await waitGame(page, 1.6);
  const hint = await page.evaluate(() => !document.querySelector('.tw-look-hint')?.hidden);
  check(`look${tag}: with the mouse free, a quiet hint says to click the game`, hint || locked);
  await shot(page, `look${tag}`);
}

async function checkMove(page, size, shot) {
  const tag = `@${size.name}`;
  await stage(page, 0.8, -7, 0);
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.rig.yaw = 0;
    g.input.injectLook(0, (0.32 - g.rig.pitch) / 0.0026);
  });
  await page.keyboard.down('KeyW');
  await waitGame(page, 0.35);
  const walk = await actorOf(page);
  await waitGame(page, 1.2);
  const run = await actorOf(page);
  await shot(page, `run${tag}`);
  check(`move${tag}: W walks, then keeps going into a run`, walk.speed > 2.5 && run.speed > 4.6 && top(run.layers, /^Running_A$/) > 0.6, `walk ${walk.speed.toFixed(1)} m/s, run ${run.speed.toFixed(1)} m/s, Running_A ${top(run.layers, /^Running_A$/).toFixed(2)}`);
  await page.evaluate((v) => (window.__runSpeed = v), CLIPS.Running_A.speed);
  const rate = await page.evaluate(() => {
    const g = window.__thornwood;
    const a = g.view.of(g.player);
    const meta = window.__runSpeed; // clips.json Running_A speed (units/s at scale 1)
    return { scale: a.inst.scale, speed: Math.hypot(g.player.vel.x, g.player.vel.z), meta };
  });
  const want = rate.speed / (rate.meta * rate.scale);
  check(`move${tag}: the run's clip rate follows the ground speed (no sliding feet)`, want > 0.55 && want <= 2.4 + 1e-6, `ground ${rate.speed.toFixed(2)} m/s, the feet's ${(rate.meta * rate.scale).toFixed(2)} m/s at rate 1 -> rate ${want.toFixed(2)}`);
  // turn: D while running: the body turns smoothly (never more than ~1 rad a frame at 60 fps)
  await page.keyboard.down('KeyD');
  const turns = [];
  for (let i = 0; i < 8; i++) {
    const a = await actorOf(page);
    turns.push(a.yaw);
    await waitGame(page, 0.05);
  }
  await page.keyboard.up('KeyD');
  const changed = Math.abs(turns[turns.length - 1] - turns[0]) > 0.3;
  check(`move${tag}: D turns the running body smoothly`, changed, turns.map((t) => t.toFixed(2)).join(' '));
  // the view eases behind a walking player after a moment without the mouse
  const yawBefore = await page.evaluate(() => window.__thornwood.rig.yaw);
  await waitGame(page, 2.5);
  const after = await page.evaluate(() => {
    const g = window.__thornwood;
    const v = g.player.vel;
    return { yaw: g.rig.yaw, heading: Math.atan2(v.x, v.z) };
  });
  await page.keyboard.up('KeyW');
  const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  check(`move${tag}: the view eases behind the walking player`, off(after.yaw, after.heading) < off(yawBefore, after.heading) + 1e-3 && off(after.yaw, after.heading) < 0.9, `yaw ${yawBefore.toFixed(2)} -> ${after.yaw.toFixed(2)}, heading ${after.heading.toFixed(2)}`);
  await waitGame(page, 0.5);
  const stop = await actorOf(page);
  check(`move${tag}: letting go stops quickly into the idle`, stop.speed < 0.3 && top(stop.layers, /Idle/) > 0.5, `${stop.speed.toFixed(2)} m/s`);
}

async function checkFight(page, size, shot) {
  const tag = `@${size.name}`;
  await stage(page, 0, 34, 0);
  await page.evaluate(() => {
    const g = window.__thornwood;
    const gob = g.ai.spawn('goblin', { x: 0.4, z: 36.4 });
    gob.hp = gob.hpMax = 400;
    window.__gob = gob;
    const cur = g.ai.spawn('bramble', { x: -4, z: 38 });
    cur.hp = cur.hpMax = 400;
    window.__cur = cur;
    // the foes stand still (their brains off) while the player's moves are checked; the goblin's
    // own wind-up is started by hand below
    for (const e of g.entities.ofKind('foe')) if (e !== gob && e !== cur) g.entities.remove(e);
    for (const e of [gob, cur]) {
      e.data.aiOff = e.data.ai;
      delete e.data.ai;
    }
    // the fight's facts, kept on the page
    window.__fx = { windups: [], hits: [] };
    g.bus.on('combat:windup', (e) => window.__fx.windups.push({ id: e.attacker.id, kind: e.kind, at: e.at, hitAt: e.hitAt }));
    // sample each attack's clip at its hit moment: the body's clip time against the measured frame
    window.__hitSamples = [];
    const tick = () => {
      const p = g.player;
      const b = p?.busy;
      const act = g.view.of(p);
      if (b && b.kind.startsWith('attack:') && act?.lastLayers) {
        // the body's own clock (the view draws one step behind, interpolated like positions)
        const t = act._time ?? g.loop.time;
        if (!b.__sampled && t >= b.hitAt - 1e-6) {
          b.__sampled = true;
          const l = act.lastLayers.filter((x) => /Attack/.test(x.clip)).sort((x, y) => y.weight - x.weight)[0];
          window.__hitSamples.push({ kind: b.kind, combo: b.combo, clip: l?.clip, clipT: l?.time, w: l?.weight, late: t - b.hitAt });
        }
      }
      if (window.__hitSamples) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await waitGame(page, 0.4);
  // Q locks on
  await page.keyboard.press('KeyQ');
  await frames(page, 3);
  const lock = await page.evaluate(() => {
    const g = window.__thornwood;
    const m = document.querySelector('.tw-lock');
    return { locked: g.rig.locked?.id || null, marker: m && !m.hidden };
  });
  check(`fight${tag}: Q locks on a foe, a marker over it`, !!lock.locked && lock.marker, JSON.stringify(lock));
  // strafe with D while locked: the body faces the foe and plays a strafe
  await page.keyboard.down('KeyD');
  await waitGame(page, 0.5);
  const strafe = await actorOf(page);
  const facingFoe = await page.evaluate(() => {
    const g = window.__thornwood;
    const p = g.player;
    const f = g.rig.locked;
    if (!f) return null;
    const want = Math.atan2(f.pos.x - p.pos.x, f.pos.z - p.pos.z);
    return Math.abs(Math.atan2(Math.sin(want - p.facing), Math.cos(want - p.facing)));
  });
  await page.keyboard.up('KeyD');
  check(`fight${tag}: locked on, D strafes facing the foe`, facingFoe != null && facingFoe < 0.35 && top(strafe.layers, /Strafe|Walking_Backwards/) > 0.4, `off ${facingFoe?.toFixed(2)} rad, strafe ${top(strafe.layers, /Strafe|Walking_Backwards/).toFixed(2)}`);
  await shot(page, `lock${tag}`);
  // Tab: the next foe
  await page.keyboard.press('Tab');
  await frames(page, 2);
  const tabbed = await page.evaluate(() => window.__thornwood.rig.locked?.id || null);
  check(`fight${tag}: Tab switches the locked foe`, tabbed && tabbed !== lock.locked, `${lock.locked} -> ${tabbed}`);
  await page.keyboard.press('Tab');
  // the combo: three left clicks in rhythm (each in the chain's window)
  const box = await page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.input.look.wanted = false; // the mouse stays free here: every click is a swing
    g.player.stamina = g.player.staminaMax;
    // the goblin a step in front, locked: the combo's blows land
    const p = g.player;
    const gob = window.__gob;
    gob.pos.x = gob.prev.x = p.pos.x + Math.sin(p.facing) * 1.4;
    gob.pos.z = gob.prev.z = p.pos.z + Math.cos(p.facing) * 1.4;
    g.rig.lockOn(gob);
  });
  await page.mouse.move(box.x, box.y);
  const combo = [];
  // the chain's window is a few hundred ms of game time: at a software renderer's few frames a
  // second the check holds the game's clock in the window, then clicks for real
  for (let i = 0; i < 3; i++) {
    if (i > 0) await until(page, () => { const g = window.__thornwood; if (g.combat.comboState()?.open) { g.loop.pause('check'); return true; } return false; }, null, 8000);
    await page.mouse.down({ button: 'left' });
    await page.mouse.up({ button: 'left' });
    await page.evaluate(() => window.__thornwood.loop.resume('check'));
    await until(page, (n) => window.__thornwood.player.busy?.kind === 'attack:light' && window.__thornwood.player.busy.combo === n, i + 1, 8000);
    combo.push(await page.evaluate(() => window.__thornwood.player.busy?.combo ?? null));
    if (i === 1) {
      await until(page, () => { const b = window.__thornwood.player.busy; if (b && window.__thornwood.loop.time >= b.hitAt) { window.__thornwood.loop.pause('check'); return true; } return false; }, null, 6000);
      await shot(page, `combo2${tag}`);
      await page.evaluate(() => window.__thornwood.loop.resume('check'));
    }
  }
  await until(page, () => !window.__thornwood.player.busy, null, 8000);
  await waitGame(page, 0.3);
  check(`fight${tag}: three clicks in rhythm chain the combo`, combo.join(',') === '1,2,3', combo.join(','));
  // heavy
  await page.mouse.down({ button: 'right' });
  await frames(page, 1);
  await page.mouse.up({ button: 'right' });
  await until(page, () => window.__thornwood.player.busy?.kind === 'attack:heavy', null, 6000);
  await until(page, () => { const g = window.__thornwood; const b = g.player.busy; if (b && g.loop.time >= b.start + (b.hitAt - b.start) * 0.7) { g.loop.pause('check'); return true; } return false; }, null, 6000);
  await frames(page, 2);
  const heavyWind = await actorOf(page);
  await shot(page, `heavy${tag}`);
  await page.evaluate(() => window.__thornwood.loop.resume('check'));
  await until(page, () => !window.__thornwood.player.busy, null, 8000);
  const samples = await page.evaluate(() => window.__hitSamples);
  const META = Object.fromEntries(Object.entries(CLIPS).map(([k, v]) => [k, v.hit]));
  const order = samples.map((s) => s.clip);
  check(`fight${tag}: the combo is chop -> slice -> stab, the heavy the two-handed chop`, order.slice(0, 4).join(',') === '1H_Melee_Attack_Chop,1H_Melee_Attack_Slice_Diagonal,1H_Melee_Attack_Stab,2H_Melee_Attack_Chop', order.join(', '));
  // the hit frame at the kit's hitAt (a frame drawn up to one step late shows up to that much clip)
  const off = samples.slice(0, 4).map((s) => (META[s.clip] != null ? s.clipT - META[s.clip] : 9));
  check(`fight${tag}: each swing's hit frame is drawn at the kit's hitAt`, off.length === 4 && off.every((d, i) => d >= -0.02 && d <= 0.12 + samples[i].late * 3), samples.map((s) => `${s.clip.replace(/^(1H|2H)_Melee_Attack_/, '')} ${s.clipT?.toFixed(3)} (+${(s.late * 1000).toFixed(0)} ms)`).join(', '));
  check(`fight${tag}: the heavy winds up in its clip`, top(heavyWind.layers, /2H_Melee_Attack_Chop/) > 0.9, heavyWind.layers.map((l) => l.clip).join(','));
  // the roll the way you move: A + Space (A walks to the camera's left; locked on, that is the
  // body's left too)
  await page.evaluate(() => {
    window.__fovMax = 0;
    const g = window.__thornwood;
    const f = () => {
      window.__fovMax = Math.max(window.__fovMax, g.three.camera.fov);
      if (window.__fovMax < 1e9) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await page.keyboard.down('KeyA');
  await until(page, () => Math.hypot(window.__thornwood.player.vel.x, window.__thornwood.player.vel.z) > 1, null, 4000);
  await page.keyboard.press('Space');
  await until(page, () => { const g = window.__thornwood; const b = g.player.busy; if (b?.kind === 'roll' && g.loop.time >= b.start + 0.12) { g.loop.pause('check'); return true; } return false; }, null, 4000);
  await frames(page, 2);
  const roll = await actorOf(page);
  const fov = await page.evaluate(() => window.__fovMax);
  await shot(page, `roll${tag}`);
  await page.evaluate(() => window.__thornwood.loop.resume('check'));
  await page.keyboard.up('KeyA');
  check(`fight${tag}: Space rolls the way you move (a Dodge clip to the side), the FOV kicks`, top(roll.layers, /^Dodge_(Left|Right)$/) > 0.8 && fov > 46, `${roll.layers.filter((l) => /Dodge/.test(l.clip)).map((l) => l.clip).join(',')} fov ${fov.toFixed(1)}`);
  await until(page, () => !window.__thornwood.player.busy, null, 6000);
  // guard
  await page.keyboard.down('ShiftLeft');
  await waitGame(page, 0.4);
  const guard = await actorOf(page);
  await shot(page, `guard${tag}`);
  await page.keyboard.up('ShiftLeft');
  check(`fight${tag}: Shift holds the guard (Blocking)`, top(guard.layers, /^Blocking$/) > 0.5, guard.layers.map((l) => `${l.clip}${l.mask ? '#' + l.mask : ''} ${l.w}`).join(', '));
  // the goblin's wind-up: its clip holds the raise, the blade and eyes glint red
  await page.evaluate(() => {
    const g = window.__thornwood;
    const gob = window.__gob;
    gob.busy = null;
    g.combat.attack(gob, 'stab', { aim: g.player.pos });
  });
  await until(page, () => { const g = window.__thornwood; const b = window.__gob.busy; if (b && g.loop.time >= b.start + (b.hitAt - b.start) * 0.6) { g.loop.pause('check'); return true; } return false; }, null, 6000);
  await frames(page, 2);
  const gw = await actorOf(page, await page.evaluate(() => window.__gob.id));
  const gb = await page.evaluate(() => { const b = window.__gob.busy; return b ? { w: b.hitAt - b.start, k: b.k } : null; });
  await shot(page, `goblin-windup${tag}`);
  await page.evaluate(() => window.__thornwood.loop.resume('check'));
  check(`fight${tag}: the goblin's wind-up is readable (>= 0.3 s, its clip raised, a red glint)`, gb && gb.w >= 0.3 - 1e-9 && gw.state === 'attack' && gw.glint > 0.4, `${gb?.k} ${gb?.w?.toFixed(2)} s, state ${gw.state}, glint ${gw.glint.toFixed(2)}`);
  await waitGame(page, 1.0);
  const fx = await page.evaluate(() => window.__thornwood.fx3d.stats());
  check(`fight${tag}: the swings leave trails, the blows flash`, fx.trails >= 4 && fx.flashes >= 1, JSON.stringify(fx));
  // a guarded blow: sparks
  await page.evaluate(() => {
    const g = window.__thornwood;
    const p = g.player;
    const gob = window.__gob;
    // the goblin a step in front of the player, within its stab's reach
    gob.pos.x = gob.prev.x = p.pos.x + Math.sin(p.facing) * 1.2;
    gob.pos.z = gob.prev.z = p.pos.z + Math.cos(p.facing) * 1.2;
    g.combat.guard(p, true);
    p.data.fight.guardAt = -1e9;
    p.stamina = p.staminaMax;
    p.facing = Math.atan2(window.__gob.pos.x - p.pos.x, window.__gob.pos.z - p.pos.z);
    window.__gob.busy = null;
    g.combat.attack(window.__gob, 'stab', { aim: p.pos });
  });
  await page.keyboard.down('ShiftLeft');
  await until(page, () => window.__thornwood.fx3d.stats().sparks > 0, null, 6000);
  await page.keyboard.up('ShiftLeft');
  const fx2 = await page.evaluate(() => window.__thornwood.fx3d.stats());
  check(`fight${tag}: a guarded blow throws sparks`, fx2.sparks > 0, JSON.stringify(fx2));
  await page.evaluate(() => {
    window.__thornwood.rig.lockOn(null);
    window.__thornwood.input.look.wanted = true;
    window.__hitSamples = null;
  });
}

async function checkLens(page, size, shot) {
  const tag = `@${size.name}`;
  // routes along what could swallow a lens: the west cottage, the fence (both sides), the back
  // cottage, the path's trees, the clearing's rim
  const routes = [
    { name: 'west cottage', from: [-7.6, -3], to: [-7.6, 3.5] },
    { name: 'fence, inside', from: [-9, 7.9], to: [8, 7.9] },
    { name: 'fence, outside', from: [-2.6, 10.2], to: [4.6, 10.2] },
    { name: 'east cottages', from: [8.4, -8.5], to: [8.4, 4] },
    { name: 'path trees', from: [3.6, 14], to: [3.6, 27] },
    { name: 'clearing rim', from: [-10, 36], to: [-6, 48] },
  ];
  let frames_ = 0;
  const bad = [];
  let pulled = 0;
  for (const r of routes) {
    await stage(page, r.from[0], r.from[1], Math.atan2(r.to[0] - r.from[0], r.to[1] - r.from[1]));
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      const x = r.from[0] + ((r.to[0] - r.from[0]) * i) / steps;
      const z = r.from[1] + ((r.to[1] - r.from[1]) * i) / steps;
      for (const [yawOff, pitch] of [
        [0, 0.3],
        [Math.PI / 2, 0.1],
        [Math.PI, 0.55],
        [-Math.PI / 2, -0.2],
        [Math.PI * 0.75, 0.9],
      ]) {
        await page.evaluate(
          ([x, z, yo, pitch]) => {
            const g = window.__thornwood;
            const p = g.player;
            p.pos.x = x;
            p.pos.z = z;
            g.world.collide?.(p);
            p.prev.x = p.pos.x;
            p.prev.z = p.pos.z;
            const want = p.facing + yo;
            const dy = Math.atan2(Math.sin(want - g.rig.yaw), Math.cos(want - g.rig.yaw));
            g.input.injectLook(-dy / 0.0026, (pitch - g.rig.pitch) / 0.0026);
            g.rig.snapTarget();
          },
          [x, z, yawOff, pitch],
        );
        await frames(page, 2);
        frames_++;
        const s = await page.evaluate(async () => {
          const g = window.__thornwood;
          const c = g.three.camera.position;
          // the collision shapes (render/camera.js): the lens never inside one
          const shapes = g.rig.shapes;
          let inShape = null;
          for (const b of shapes.boxes) if (Math.abs(c.x - b.x) < b.hw && Math.abs(c.z - b.z) < b.hd && c.y > b.y0 && c.y < b.y1) inShape = 'box';
          for (const cy of shapes.cyls) if ((c.x - cy.x) ** 2 + (c.z - cy.z) ** 2 < cy.r ** 2 && c.y > cy.y0 && c.y < cy.y1) inShape = 'cylinder';
          for (const s of shapes.spheres) if ((c.x - s.x) ** 2 + (c.y - s.y) ** 2 + (c.z - s.z) ** 2 < s.r ** 2) inShape = 'sphere';
          const ground = g.world.groundAt(c.x, c.z);
          return { inShape, under: c.y < ground + 0.05, pulled: g.rig.collisionDistance != null && g.rig.collisionDistance < g.rig.distance - 0.05, at: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)] };
        });
        const m = await lensInside(page);
        if (s.inShape || s.under || m.inside) bad.push(`${r.name} @${x.toFixed(1)},${z.toFixed(1)} yaw+${yawOff.toFixed(1)} pitch ${pitch}: ${s.inShape || ''}${s.under ? 'under ground' : ''}${m.inside ? `inside ${m.what} (${m.dist} m)` : ''} lens ${s.at.join(',')}`);
        if (s.pulled) pulled++;
      }
    }
    if (r.name === 'west cottage' || r.name === 'path trees') await shot(page, `lens-${r.name.replace(/\W+/g, '-')}${tag}`);
  }
  check(`lens${tag}: along the cottages, the fence and the trees, the lens is never inside a mesh`, bad.length === 0, bad.length ? bad.slice(0, 4).join(' | ') : `${frames_} poses checked, ${pulled} pulled in by collision`);
  check(`lens${tag}: the collision pulls the lens in where it must`, pulled > 5, `${pulled} of ${frames_}`);
}

async function checkCuts(page, size, shot) {
  const tag = `@${size.name}`;
  await stage(page, 0, 33, 0);
  await page.evaluate(() => {
    const g = window.__thornwood;
    const gob = g.ai.spawn('goblin', { x: 2, z: 38 });
    gob.data.ai && (gob.data.ai.mode = 'idle');
    window.__gob = gob;
    window.__eyes = [];
    const tick = () => {
      const c = g.three.camera.position;
      window.__eyes.push({ t: performance.now(), rt: g.loop.time, x: c.x, y: c.y, z: c.z, cut: g.rig.cutting });
      if (window.__eyes.length < 4000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await waitGame(page, 0.3);
  const started = await page.evaluate(() => {
    const g = window.__thornwood;
    // WORLD may already frame the goblin on its own (its first sight): either way a cut runs
    const p = g.world.shot('threat', window.__gob);
    return !!p || g.rig.cutting;
  });
  await until(page, () => window.__thornwood.rig.cutting, null, 4000);
  await waitGame(page, 0.8);
  await shot(page, `cutin${tag}`);
  const ended = await until(page, () => !window.__thornwood.rig.cutting, null, 30000);
  await waitGame(page, 1.4);
  const eyes = await page.evaluate(() => {
    const e = window.__eyes;
    window.__eyes = [];
    return e;
  });
  // no snap: the lens moves at most a little per step of game time, through the hand-back too
  let worst = 0;
  for (let i = 1; i < eyes.length; i++) {
    const dt = Math.max(1 / 60, eyes[i].rt - eyes[i - 1].rt);
    const d = Math.hypot(eyes[i].x - eyes[i - 1].x, eyes[i].y - eyes[i - 1].y, eyes[i].z - eyes[i - 1].z);
    worst = Math.max(worst, d / dt);
  }
  check(`cuts${tag}: a cut-in on the goblin starts and ends`, started && ended, `${started} ${ended}`);
  check(`cuts${tag}: it hands the camera back with no snap`, worst < 30, `the lens's fastest move ${worst.toFixed(1)} m/s of game time`);
  await page.evaluate(() => window.__thornwood.entities.remove(window.__gob));
}

async function checkTalk(page, size, shot) {
  const tag = `@${size.name}`;
  const at = await page.evaluate(() => {
    const h = window.__thornwood.entities.get('hunter');
    return h ? { x: h.pos.x, z: h.pos.z } : null;
  });
  if (!at) return check(`talk${tag}: a person to talk to`, false, 'no hunter');
  await stage(page, at.x + 1.3, at.z - 0.4, Math.atan2(-1.3, 0.4));
  await waitGame(page, 0.3);
  await page.keyboard.press('KeyE');
  const opened = await until(page, () => window.__thornwood.hud.panels().some((p) => /talk|chat/.test(p)), null, 8000);
  await frames(page, 3);
  const s = await page.evaluate(() => {
    const g = window.__thornwood;
    const a = g.view.of(g.player);
    return { locked: g.input.look.locked, cue: a.cueState?.name || null, panels: g.hud.panels() };
  });
  check(`talk${tag}: E by a person opens the talk and frees the mouse; the body gestures`, opened && !s.locked && s.cue === 'Interact', JSON.stringify(s));
  // the view turns to show the person over the player's shoulder (never hidden behind the player)
  await waitGame(page, 1.2);
  const seen = await page.evaluate(() => {
    const g = window.__thornwood;
    const h = g.entities.get('hunter');
    const w = g.renderer.width;
    const ht = g.renderer.height;
    const a = g.rig.toScreen({ x: h.pos.x, y: 1.2, z: h.pos.z }, w, ht);
    const b = g.rig.toScreen({ x: g.player.pos.x, y: 1.2, z: g.player.pos.z }, w, ht);
    return { on: a.visible && a.x > 0 && a.x < w && a.y > 0 && a.y < ht, apart: Math.abs(a.x - b.x) / w };
  });
  check(`talk${tag}: the view shows the person beside the player`, seen.on && seen.apart > 0.08, `on screen ${seen.on}, ${(seen.apart * 100).toFixed(0)}% of the width apart`);
  await shot(page, `talk${tag}`);
  await closePanels(page);
}

async function checkBeats(page, size, shot) {
  const tag = `@${size.name}`;
  await stage(page, 0, 0, 0);
  // a pickup: the body bends for it
  await page.evaluate(() => window.__thornwood.bus.emit('item:pickup', { item: 'map' }));
  await waitGame(page, 0.3);
  const pick = await actorOf(page);
  check(`beats${tag}: a pickup plays PickUp`, top(pick.layers, /^PickUp$/) > 0.5, pick.layers.map((l) => l.clip).join(','));
  // the goblin beaten: it falls (a Death clip held)
  await stage(page, 0, 34, 0);
  const gobId = await page.evaluate(() => {
    const g = window.__thornwood;
    const gob = g.ai.spawn('goblin', { x: 0.3, z: 35.6 });
    gob.hp = 1;
    g.combat.damage(gob, 5, { source: g.player, kind: 'light' });
    return gob.id;
  });
  await waitGame(page, 1.2);
  const fall = await actorOf(page, gobId);
  // the XP may open a level-up pick (it pauses the game): set it aside
  await closePanels(page);
  await until(page, () => !window.__thornwood.loop.paused, null, 5000);
  await shot(page, `goblin-down${tag}`);
  check(`beats${tag}: the goblin beaten falls (a Death clip)`, top(fall.layers, /^Death_/) > 0.8, fall.layers.map((l) => l.clip).join(','));
  // the player falls, and gets up
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.player.hp = 1;
    g.player.busy = null;
    g.combat.damage(g.player, 5, { source: null, kind: 'light', ignoreInvuln: true });
  });
  await waitGame(page, 0.8);
  const down = await actorOf(page);
  check(`beats${tag}: the player falls (a Death clip)`, top(down.layers, /^Death_/) > 0.8, down.layers.map((l) => l.clip).join(','));
  await until(page, () => window.__thornwood.hud.panels().includes('fallen'), null, 15000);
  await page.click('.tw-panel .tw-btn-primary').catch(() => {});
  await waitGame(page, 0.6);
  const up = await actorOf(page);
  check(`beats${tag}: getting up stands the body again`, up.state === 'loco', up.state);
  await page.evaluate((id) => window.__thornwood.entities.remove(id), gobId);
}

async function checkCost(page, size) {
  const tag = `@${size.name}`;
  await stage(page, 0, 34, 0);
  await page.evaluate(() => {
    const g = window.__thornwood;
    const gob = g.ai.spawn('goblin', { x: 0.5, z: 37 });
    gob.hp = gob.hpMax = 400;
    for (let i = 0; i < 2; i++) {
      const c = g.ai.spawn('bramble', { x: -3 + i * 5, z: 39 });
      c.hp = c.hpMax = 400;
    }
    // the game's own JavaScript per frame: every animation-frame callback timed
    window.__cost = [];
    const raf = window.requestAnimationFrame.bind(window);
    window.__costOn = true;
    const loopStats = () => g.loop.stats;
    const tick = () => {
      const s = loopStats();
      window.__cost.push({ cpu: s.cpuMs, upd: s.updateMs, ren: s.renderMs, fps: s.fps });
      if (window.__costOn) raf(tick);
    };
    raf(tick);
  });
  await page.keyboard.down('KeyW');
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => window.__thornwood.input.inject('light', true));
    await waitGame(page, 0.25);
    await page.evaluate(() => window.__thornwood.input.inject('light', false));
    await waitGame(page, 0.35);
  }
  await page.keyboard.up('KeyW');
  const s = await page.evaluate(() => {
    window.__costOn = false;
    const g = window.__thornwood;
    const c = window.__cost.slice(10);
    const avg = (k) => c.reduce((a, x) => a + x[k], 0) / Math.max(1, c.length);
    const max = (k) => Math.max(...c.map((x) => x[k]));
    const t0 = performance.now();
    // the 3D bodies' own share: one view render timed
    g.view.render(1, g.rig);
    const view = performance.now() - t0;
    return { cpu: avg('cpu'), cpuMax: max('cpu'), upd: avg('upd'), ren: avg('ren'), fps: avg('fps'), view, info: g.renderer.info(), bodies: g.view.count3d() };
  });
  summary.sizes[size.name] = { ...summary.sizes[size.name], cost: s };
  check(`cost${tag}: the game's own JavaScript per frame while fighting stays far under 16.7 ms`, s.cpu < 8, `cpu ${s.cpu.toFixed(2)} ms (max ${s.cpuMax.toFixed(1)}), update ${s.upd.toFixed(2)}, render ${s.ren.toFixed(2)} (the 3D bodies ${s.view.toFixed(2)} ms for ${s.bodies}), ${s.fps.toFixed(0)} fps headless, ${s.info.calls} draws, ${s.info.triangles} triangles`);
}

// ---------------------------------------------------------------- main

async function launch(chromium) {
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

async function main() {
  await mkdir(OUT, { recursive: true });
  if (!argv.includes('--no-build')) {
    const { buildProto } = await import(pathToFileURL(path.join(HERE, 'scripts/build_proto.mjs')).href);
    const r = await buildProto();
    summary.build = { artifactBytes: Buffer.byteLength(r.artifact), assetBytes: r.assetBytes };
    check('build: the single-file page stays under 8 MB', Buffer.byteLength(r.artifact) < 8 * 1024 * 1024, `${(Buffer.byteLength(r.artifact) / 1048576).toFixed(2)} MB (models ${(r.assetBytes / 1048576).toFixed(2)} MB)`);
  }
  const require = createRequire(path.join(HERE, 'package.json'));
  const { chromium } = require('playwright');
  const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);
  const server = await startServer(0);
  open.base = `http://127.0.0.1:${server.address().port}/dist/proto/`;
  const { browser, gl } = await launch(chromium);
  summary.gl = gl;
  console.log(`WebGL: ${gl}`);
  const shot = (page, name) => page.screenshot({ path: path.join(OUT, `3d-${name}.png`) });

  for (const size of SIZES) {
    const tag = `@${size.name}`;
    if (!PARTS_WANT || PARTS_WANT.includes('load')) await checkHowto(browser, size, shot);
    const { ctx, page, errors } = await open(browser, size, '?skipintro&seed=7');
    await closePanels(page);
    const parts = [
      ['load', () => checkLoad(page, size, shot)],
      ['look', () => checkLook(page, size, shot)],
      ['move', () => checkMove(page, size, shot)],
      ['fight', () => checkFight(page, size, shot)],
      ['lens', () => checkLens(page, size, shot)],
      ['cuts', () => checkCuts(page, size, shot)],
      ['talk', () => checkTalk(page, size, shot)],
      ['beats', () => checkBeats(page, size, shot)],
      ['cost', () => checkCost(page, size)],
    ];
    for (const [name, run] of parts) {
      if (PARTS_WANT && !PARTS_WANT.includes(name)) continue;
      try {
        await closePanels(page);
        await run();
      } catch (err) {
        check(`${name}${tag}: ran to the end`, false, err.message.split('\n')[0]);
      }
    }
    const gameErrors = await page.evaluate(() => window.__thornwood.errors.map((e) => `${e.where}: ${e.message}`)).catch(() => []);
    check(`errors${tag}: no page error, no system error`, errors.length === 0 && gameErrors.length === 0, [...errors, ...gameErrors].slice(0, 4).join(' | '));
    await ctx.close();
  }

  await browser.close();
  server.close();
  summary.results = results;
  await writeFile(path.join(OUT, 'proto_3d_check.json'), JSON.stringify(summary, null, 2));
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots and proto_3d_check.json in ${OUT}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
