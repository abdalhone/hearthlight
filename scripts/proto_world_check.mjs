// Thornwood Edge, WORLD's browser check (proto/DESIGN.md §6, §14): the place, its light and its
// camera, played the way the author plays it, on a computer (1280x720 and 1920x1080, keys and
// the mouse). Each part is a function; `main` runs them at each size.
//
//   node scripts/proto_world_check.mjs [--no-build] [--out DIR] [--sizes 720,1080] [--parts intro,walk,…]
//
//   intro:    the title card stands over a real-time establishing shot of the village edge at
//             dusk (the card is dressed for it); the how-to card carries WORLD's key map
//             (keyboard and mouse, and no Ledger key before the Ledger wakes); Begin glides the
//             camera down into the follow pose
//   walk:     W walks the player from the square through the gate, up the forest path, into the
//             clearing: each place's name is written as it is entered (world:area, once each),
//             the fog and the camera settle per place, the ground stays flat underfoot
//   solid:    the fence, a cottage and the edge of the walkable ground stop the player
//   aim:      the pointer swings the camera toward it, never past SWING_MAX; the wheel zooms
//             within its range; the pitch stays within its limits
//   fade:     a cottage between the camera and the player dissolves around the line of sight
//   cuts:     a learning foe first seen (threat), a finishing blow (hit-stop, then slow motion,
//             then full speed again), the hook (the sealed note): each a letterboxed cut-in
//             that ends and gives the camera back
//   end:      the chapter's end raises an establishing shot behind the player under the end card
//   cost:     the game's own JavaScript per frame (every animation-frame callback timed), its
//             share in the world's render and the WebGL draw, fps, draw calls, triangles
//   restart:  Play again rebuilds the world with nothing left behind (geometries, textures)
// Screenshots at deviceScaleFactor 1 into --out. Exit 1 on a failed check or a page error.
// Heavy (a software renderer draws the full world at a few frames a second): run it alone. Waits
// are on the game's own clock (or the real-time shots' clock), never on a guess of the wall clock.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// the dirt path's centre line (pure layout data: the walk steers along it like a player would)
const { pathX } = await import(pathToFileURL(path.join(HERE, 'proto/src/world/layout.js')).href);
// the camera's own limits (the 3D round's action camera zooms closer than the first one)
const CAM = await import(pathToFileURL(path.join(HERE, 'proto/src/render/camera.js')).href);
const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const OUT = opt('--out') || process.env.OUT || path.join(os.tmpdir(), 'thornwood-world-check');
const SIZES_WANT = (opt('--sizes') || '720,1080').split(',');
const PARTS_WANT = opt('--parts') ? opt('--parts').split(',') : null; // default: every part
const SIZES = [
  { name: '720', w: 1280, h: 720 },
  { name: '1080', w: 1920, h: 1080 },
].filter((s) => SIZES_WANT.includes(s.name));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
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
  // the free mouse (the first version's aim): the captured mouse's path is proto_3d_check.mjs's
  await page.goto(`${open.base}${query}&mouselock=0`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__thornwood?.loop?.stats.frames > 5 && window.__thornwood.world, null, { timeout: 60000 });
  // a log of the places entered, kept on the page (the bus is per session)
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__areas = [];
    g.bus.on('world:area', (e) => window.__areas.push(e.area));
    // the names written on screen (the overlay fades each after a few seconds of real time, which
    // is short at a few frames a second, so the check reads what was written)
    window.__written = [];
    const ov = g.world.overlay;
    const write = ov.area.bind(ov);
    ov.area = (name, sub) => {
      window.__written.push(name);
      write(name, sub);
      const el = document.querySelector('.tw-world-area');
      if (el && el.classList.contains('tw-on')) window.__written.push(`shown:${el.textContent}`);
    };
  });
  return { ctx, page, errors };
}

// The game's clock moves `sec` seconds (capped by wall time).
async function waitGame(page, sec, capMs = 30000) {
  const t0 = await page.evaluate(() => window.__thornwood.loop.time);
  await page.waitForFunction((t) => window.__thornwood.loop.time >= t, t0 + sec, { timeout: capMs, polling: 50 }).catch(() => {});
}
// Until a condition holds in the page (or capMs).
const until = (page, fn, arg, capMs = 30000) =>
  page
    .waitForFunction(fn, arg, { timeout: capMs, polling: 60 })
    .then(() => true)
    .catch(() => false);

const state = (page) =>
  page.evaluate(() => {
    const g = window.__thornwood;
    const p = g.player;
    const c = g.three.camera;
    const d = g.world.debug();
    const lb = document.querySelector('.tw-letterbox-top');
    const area = document.querySelector('.tw-world-area');
    return {
      t: g.loop.time,
      paused: g.loop.paused,
      timeScale: g.loop.timeScale,
      panels: g.hud.panels().map((x) => x.id ?? x),
      player: p ? { x: p.pos.x, y: p.pos.y, z: p.pos.z, r: p.radius } : null,
      area: g.world.area,
      areas: [...window.__areas],
      areaText: area?.classList.contains('tw-on') ? area.textContent : '',
      written: [...(window.__written || [])],
      eye: { x: c.position.x, y: c.position.y, z: c.position.z },
      rig: { yaw: g.rig.yaw, pitch: g.rig.pitch, distance: g.rig.distance, base: g.rig.baseYaw, cutting: !!g.rig.cutting },
      letterbox: !!lb?.classList.contains('tw-on'),
      world: d,
    };
  });

const place = (page, x, z, facing = 0) =>
  page.evaluate(
    ([x, z, f]) => {
      const g = window.__thornwood;
      const p = g.player;
      p.pos.x = p.prev.x = x;
      p.pos.z = p.prev.z = z;
      p.facing = p.prevFacing = f;
      g.rig.snap();
    },
    [x, z, facing],
  );

async function canvasBox(page) {
  return page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
}

// ---------------------------------------------------------------- the parts

async function checkIntro(browser, size, shot) {
  const tag = `@${size.name}`;
  const { ctx, page, errors } = await open(browser, size, '?seed=7');
  await until(page, () => document.querySelector('.tw-panel[data-panel="title"]'));
  await wait(1200); // the drift is real time
  const a = await state(page);
  const dressed = await page.evaluate(() => !!document.querySelector('.tw-panel[data-panel="title"]')?.closest('.tw-world-cinema'));
  check(`intro${tag}: the title stands over the establishing shot`, a.world.cinema.intro > 0.99 && a.eye.y > 5 && a.paused, `intro ${a.world.cinema.intro}, eye y ${a.eye.y.toFixed(1)}`);
  check(`intro${tag}: the title card is dressed for the open scene`, dressed);
  await wait(1500);
  const b = await state(page);
  const drift = Math.hypot(b.eye.x - a.eye.x, b.eye.z - a.eye.z);
  check(`intro${tag}: the shot drifts while the card is up`, drift > 0.02 && drift < 3, `moved ${drift.toFixed(2)} m`);
  await shot(page, `title${tag}`);
  await page.click('.tw-panel .tw-btn-primary');
  await until(page, () => document.querySelector('.tw-panel[data-panel="howto"] [data-world="keymap"]'), null, 8000);
  const map = await page.evaluate(() => {
    const m = document.querySelector('[data-world="keymap"]');
    return m ? { rows: m.querySelectorAll('.tw-world-keyrow').length, text: m.textContent } : null;
  });
  check(`intro${tag}: the how-to carries the key map`, map && map.rows >= 9 && /Walk/.test(map.text) && /Roll/.test(map.text) && /Guard/.test(map.text), map ? `${map.rows} rows` : 'no map');
  check(`intro${tag}: the key map never names the Ledger before it wakes`, map && !/ledger/i.test(map.text));
  await wait(400);
  await shot(page, `howto${tag}`);
  await page.click('.tw-panel[data-panel="howto"] .tw-btn-primary');
  const glided = await until(page, () => window.__thornwood.world.cinema.state.intro === 0, null, 15000);
  await waitGame(page, 0.6);
  const c = await state(page);
  const toPlayer = Math.hypot(c.eye.x - c.player.x, c.eye.y - c.player.y, c.eye.z - c.player.z);
  check(`intro${tag}: Begin glides the camera down into the follow pose`, glided && !c.paused && toPlayer < 16, `eye to player ${toPlayer.toFixed(1)} m`);
  await shot(page, `begin${tag}`);
  check(`intro${tag}: no page error`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

async function checkWalk(page, size, shot) {
  const tag = `@${size.name}`;
  const box = await canvasBox(page);
  await place(page, 0.6, -6);
  await page.mouse.move(box.x + box.w / 2, box.y + box.h * 0.3);
  await waitGame(page, 0.3);
  const s0 = await state(page);
  check(`walk${tag}: the player starts at the village edge`, s0.area === 'edge', s0.area);
  const fog0 = s0.world.fog.color;
  // W, steering along the dirt path's centre with A and D the way a player would (A walks toward
  // +x, the camera's left; D toward -x)
  const pos = () => page.evaluate(() => ({ x: window.__thornwood.player.pos.x, z: window.__thornwood.player.pos.z, area: window.__thornwood.world.area }));
  const held = new Set();
  const hold = async (key, on) => {
    if (on && !held.has(key)) {
      held.add(key);
      await page.keyboard.down(key);
    } else if (!on && held.has(key)) {
      held.delete(key);
      await page.keyboard.up(key);
    }
  };
  const walkTo = async (done, capGameS) => {
    const t0 = await page.evaluate(() => window.__thornwood.loop.time);
    await hold('KeyW', true);
    for (;;) {
      const p = await pos();
      if (done(p)) return true;
      const t = await page.evaluate(() => window.__thornwood.loop.time);
      if (t - t0 > capGameS) return false;
      const err = pathX(p.z + 3) - p.x;
      await hold('KeyA', err > 0.5);
      await hold('KeyD', err < -0.5);
      await waitGame(page, 0.15, 8000);
    }
  };
  const atGate = await walkTo((p) => p.z > 10.5, 20);
  await shot(page, `walk-gate${tag}`);
  const onPath = await until(page, () => window.__thornwood.world.area === 'path', null, 20000);
  await waitGame(page, 0.2);
  const s1 = await state(page);
  check(`walk${tag}: W walks through the gate onto the forest path`, atGate && onPath, `z ${s1.player.z.toFixed(1)}, area ${s1.area}`);
  check(`walk${tag}: the place's name is written as it is entered`, s1.written.includes('shown:The Forest Path'), s1.written.join(', '));
  await shot(page, `walk-path${tag}`);
  const reached = await walkTo((p) => p.area === 'clearing' && p.z > 35, 30);
  for (const k of [...held]) await hold(k, false);
  await waitGame(page, 0.6);
  const s2 = await state(page);
  check(`walk${tag}: on into the Thornwood clearing, its name written`, reached && s2.area === 'clearing' && s2.written.includes('shown:The Thornwood Clearing'), `z ${s2.player.z.toFixed(1)}, area ${s2.area}`);
  const order = s2.areas.filter((a, i, all) => all.indexOf(a) === i);
  check(`walk${tag}: each place entered once, in order`, JSON.stringify(order) === JSON.stringify(['path', 'clearing']) && s2.areas.length === 2, s2.areas.join(','));
  check(`walk${tag}: the clearing's air differs from the edge's`, s2.world.fog.color !== fog0 && s2.world.place.clearing > 0.5, `${fog0} -> ${s2.world.fog.color}`);
  check(`walk${tag}: the ground is flat underfoot`, Math.abs(s2.player.y) < 1e-3, `y ${s2.player.y}`);
  await shot(page, `walk-clearing${tag}`);
}

async function checkSolid(page, size) {
  const tag = `@${size.name}`;
  // the fence west of the gate: W for a while, the player stays south of it
  await place(page, -8, 7.4);
  await page.keyboard.down('KeyW');
  await waitGame(page, 1.4);
  await page.keyboard.up('KeyW');
  const f = await state(page);
  check(`solid${tag}: the fence stops the player`, f.player.z < 9 - 0.1 && f.player.z > 7, `z ${f.player.z.toFixed(2)}`);
  // the west cottage: D walks toward -x (the camera's right); the wall stops the player
  await place(page, -8.3, -0.6);
  await page.keyboard.down('KeyD');
  await waitGame(page, 1.4);
  await page.keyboard.up('KeyD');
  const c = await state(page);
  check(`solid${tag}: a cottage wall stops the player`, c.player.x > -9.3, `x ${c.player.x.toFixed(2)}`);
  // the square's east edge (x 15): A walks toward +x; the edge of the walkable ground holds
  await place(page, 13.5, 6);
  await page.keyboard.down('KeyA');
  await waitGame(page, 1.4);
  await page.keyboard.up('KeyA');
  const e = await state(page);
  check(`solid${tag}: the edge of the walkable ground holds`, e.player.x <= 15 + 1e-6, `x ${e.player.x.toFixed(2)}`);
}

async function checkAim(page, size, shot) {
  const tag = `@${size.name}`;
  const box = await canvasBox(page);
  await place(page, 0.6, -3);
  const at = async (fx, fy = 0.5) => {
    await page.mouse.move(box.x + box.w * fx, box.y + box.h * fy, { steps: 5 });
    await waitGame(page, 1.6);
    return state(page);
  };
  const r = await at(0.99);
  await shot(page, `aim-right${tag}`);
  const l = await at(0.01);
  const sr = r.rig.yaw - r.rig.base;
  const sl = l.rig.yaw - l.rig.base;
  check(`aim${tag}: the camera swings toward the pointer`, sr < -0.05 && sl > 0.05, `right ${sr.toFixed(3)}, left ${sl.toFixed(3)}`);
  check(`aim${tag}: never past its limit`, Math.abs(sr) <= 0.4201 && Math.abs(sl) <= 0.4201);
  check(`aim${tag}: the pitch stays within its limits`, [r, l].every((s) => s.rig.pitch >= 0.3 - 1e-6 && s.rig.pitch <= 0.78 + 1e-6), `${r.rig.pitch.toFixed(2)}, ${l.rig.pitch.toFixed(2)}`);
  // the wheel: out, then in, within the camera's zoom range
  await page.mouse.move(box.x + box.w / 2, box.y + box.h * 0.4);
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 240);
    await wait(30);
  }
  await waitGame(page, 1.2);
  const out = await state(page);
  for (let i = 0; i < 16; i++) {
    await page.mouse.wheel(0, -240);
    await wait(30);
  }
  await waitGame(page, 1.2);
  const inn = await state(page);
  check(`aim${tag}: the wheel zooms within its range`, out.rig.distance > inn.rig.distance + 1 && out.rig.distance <= CAM.ZOOM_MAX + 0.01 && inn.rig.distance >= CAM.ZOOM_MIN - 0.01, `out ${out.rig.distance.toFixed(1)}, in ${inn.rig.distance.toFixed(1)}`);
  // back to the place's own distance
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, 240);
    await wait(30);
  }
}

async function checkFade(page, size, shot) {
  const tag = `@${size.name}`;
  const box = await canvasBox(page);
  // north of the back cottage: the camera stands south of it, the cottage between
  await page.mouse.move(box.x + box.w / 2, box.y + box.h * 0.3);
  await place(page, 10.2, -4.3);
  await waitGame(page, 1.0);
  const s = await state(page);
  // the 3D round's camera never goes behind the cottage (its collision brings the lens in front
  // of the wall, north of z -5.2); the dissolve stays on for whatever still stands between
  const inFront = s.eye.z > -5.2 && s.eye.y < 6.5;
  check(`fade${tag}: the lens comes in front of the cottage, never into it; the dissolve stays on`, s.world.fade > 1 && inFront, `fade r ${s.world.fade}, eye z ${s.eye.z.toFixed(1)}`);
  await shot(page, `fade-cottage${tag}`);
}

async function checkCuts(page, size, shot) {
  const tag = `@${size.name}`;
  await page.mouse.move(size.w / 2, size.h * 0.3);
  await place(page, 0, 33);
  await page.evaluate(() => {
    const g = window.__thornwood;
    // the merged game: the story's real curs and goblin would fight (and down) the player while
    // the cut-ins are framed: they hold still here (FIGHT's 'hold' mode, for scenes and checks)
    for (const f of g.ai?.foes?.() || []) if (f.data?.ai) f.data.ai.mode = 'hold';
    g.player.hp = g.player.hpMax;
    const f = g.entities.ofKind('foe')[0];
    f.pos.x = f.prev.x = 1.5;
    f.pos.z = f.prev.z = 41;
    f.name = 'Thornwood Goblin';
    f.tags.add('learner');
  });
  await waitGame(page, 1.4);
  // threat: a learning foe first seen
  await page.evaluate(() => {
    const g = window.__thornwood;
    for (const f of g.ai?.foes?.() || []) if (f.data?.ai && f.alive) f.data.ai.mode = 'hold';
    g.bus.emit('foe:seen', { foe: g.entities.ofKind('foe')[0], first: true });
  });
  await waitGame(page, 0.5);
  const t = await state(page);
  check(`cuts${tag}: a learning foe first seen cuts in, letterboxed`, t.world.cinema.cut === 'threat' && t.rig.cutting && t.letterbox, `cut ${t.world.cinema.cut}`);
  await shot(page, `cut-threat${tag}`);
  const tEnded = await until(page, () => !window.__thornwood.rig.cutting && !document.querySelector('.tw-letterbox-top').classList.contains('tw-on'), null, 30000);
  check(`cuts${tag}: it ends and gives the camera back`, tEnded);
  await waitGame(page, 1.5); // past the gap between cut-ins
  // finish: the foe beside the player, downed by the player
  await page.evaluate(() => {
    const g = window.__thornwood;
    const f = g.entities.ofKind('foe')[0];
    f.pos.x = f.prev.x = 0.8;
    f.pos.z = f.prev.z = 35;
  });
  await waitGame(page, 0.4);
  await page.evaluate(() => {
    const g = window.__thornwood;
    window.__scales = [];
    const tick = () => {
      window.__scales.push(g.loop.timeScale);
      if (window.__scales.length < 400) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    g.bus.emit('combat:down', { entity: g.entities.ofKind('foe')[0], by: g.player, at: g.loop.time });
  });
  await wait(250);
  const f1 = await state(page);
  check(`cuts${tag}: a finishing blow cuts in`, f1.world.cinema.cut === 'finish' && f1.letterbox, `cut ${f1.world.cinema.cut}`);
  await shot(page, `cut-finish${tag}`);
  const back = await until(page, () => window.__thornwood.loop.timeScale === 1 && !window.__thornwood.world.cinema.state.slow, null, 20000);
  const scales = await page.evaluate(() => window.__scales);
  const minScale = Math.min(...scales);
  check(`cuts${tag}: the finishing blow stops time, slows it, and gives it back`, minScale < 0.1 && scales.some((s) => s > 0.2 && s < 0.5) && back, `min ${minScale}, back ${back}`);
  await until(page, () => !window.__thornwood.rig.cutting, null, 20000);
  await waitGame(page, 1.5);
  // the merged game: the finishing blow's XP brought a level-up, whose pick (GROWTH) opens at
  // the lull after the cut-in and pauses the game; a person takes it (the first card) first
  await page.evaluate(() => {
    const g = window.__thornwood;
    for (let i = 0; i < 8 && g.growth && g.growth.pending > 0; i++) {
      const o = g.growth.test.core.offer();
      if (!o || !o.cards.length) break;
      g.growth.pick(o.cards[0].id);
    }
    g.hud.closePanel('levelup');
    for (const f of g.ai?.foes?.() || []) if (f.data?.ai && f.alive) f.data.ai.mode = 'hold';
    if (g.hud.isOpen('fallen')) g.hud.closePanel('fallen'); // (Get up)
  });
  await waitGame(page, 0.3);
  // the hook: the sealed note at the player's feet
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.world.addProp('note', { x: g.player.pos.x + 0.7, z: g.player.pos.z + 1.2 });
    g.bus.emit('story:beat', { beat: 'hook', from: 'clearing' });
  });
  await waitGame(page, 1.1);
  const h = await state(page);
  check(`cuts${tag}: the hook frames the sealed note`, h.world.cinema.cut === 'hook' && h.letterbox, `cut ${h.world.cinema.cut}`);
  await shot(page, `cut-hook${tag}`);
  const hEnded = await until(page, () => !window.__thornwood.rig.cutting, null, 30000);
  check(`cuts${tag}: the hook ends too`, hEnded);
}

async function checkEnd(page, size, shot) {
  const tag = `@${size.name}`;
  await place(page, 0.8, 2.5, Math.PI);
  await waitGame(page, 0.8);
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.bus.emit('chapter:end', { chapter: 1, ending: 'check' });
    g.pause('check-end');
    g.hud.card({ id: 'end', kicker: 'End of Chapter One', title: 'A question the story asks', lines: ['(WORLD check: the story writes the real words.)'], buttons: [{ label: 'Play again', primary: true, onClick: () => {} }], className: 'tw-card-end' });
  });
  const risen = await until(page, () => window.__thornwood.world.cinema.state.ending > 0.99, null, 20000);
  const s = await state(page);
  const dressed = await page.evaluate(() => !!document.querySelector('.tw-panel[data-panel="end"]')?.closest('.tw-world-cinema'));
  check(`end${tag}: the end shot rises behind the player under the end card`, risen && dressed, `ending ${s.world.cinema.ending}`);
  // the player stands above the card: in the upper half of the view
  const where = await page.evaluate(() => {
    const g = window.__thornwood;
    const p = g.player.pos;
    const v = new g.three.THREE.Vector3(p.x, p.y + 0.8, p.z).project(g.three.camera);
    return { y: v.y, x: v.x };
  });
  check(`end${tag}: the player stands in the upper part of the frame`, where.y > 0.1 && Math.abs(where.x) < 0.6, `ndc y ${where.y.toFixed(2)}`);
  await shot(page, `end${tag}`);
  await page.evaluate(() => {
    const g = window.__thornwood;
    g.hud.closePanel('end');
    g.resume('check-end');
  });
}

async function checkCost(page, size) {
  const tag = `@${size.name}`;
  // time the page's animation-frame work, summed per frame (the game's whole frame: its fixed
  // steps and its render, the WebGL calls included, and any other per-frame callback), the
  // world's render and the draw
  await page.evaluate(() => {
    const g = window.__thornwood;
    const m = (window.__cost = { byTs: new Map(), frame: [], world: [], draw: [], on: false });
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) =>
      raf((ts) => {
        const t0 = performance.now();
        fn(ts);
        if (m.on) m.byTs.set(ts, (m.byTs.get(ts) || 0) + performance.now() - t0);
      });
    const w = g.world;
    const wr = w.render.bind(w);
    w.render = (a, d) => {
      const t0 = performance.now();
      wr(a, d);
      if (m.on) m.world.push(performance.now() - t0);
    };
    const r = g.three.renderer;
    const rr = r.render.bind(r);
    r.render = (s, c) => {
      const t0 = performance.now();
      rr(s, c);
      if (m.on) m.draw.push(performance.now() - t0);
    };
  });
  const spots = [
    ['edge', 0.6, -4],
    ['path', 2, 16],
    ['clearing', 0, 37],
  ];
  const per = {};
  for (const [name, x, z] of spots) {
    await place(page, x, z);
    await waitGame(page, 0.8);
    await page.evaluate(() => {
      const m = window.__cost;
      m.byTs.clear();
      m.world.length = m.draw.length = 0;
      m.on = true;
    });
    await page.keyboard.down('KeyA');
    await waitGame(page, 1.2);
    await page.keyboard.up('KeyA');
    await page.keyboard.down('KeyD');
    await waitGame(page, 1.2);
    await page.keyboard.up('KeyD');
    const c = await page.evaluate(() => {
      const m = window.__cost;
      m.on = false;
      m.frame = [...m.byTs.values()];
      const g = window.__thornwood;
      const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      const p95 = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)] ?? 0;
      const info = g.renderer.info();
      return { frames: m.frame.length, frameMs: avg(m.frame), frameP95: p95(m.frame), frameMax: Math.max(0, ...m.frame), worldMs: avg(m.world), drawMs: avg(m.draw), fps: g.loop.stats.fps, calls: info.calls, tris: info.triangles };
    });
    per[name] = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +(+v).toFixed(2)]));
  }
  const worst = Math.max(...Object.values(per).map((c) => c.frameMs));
  const worstP95 = Math.max(...Object.values(per).map((c) => c.frameP95));
  summary.sizes[size.name] = { ...(summary.sizes[size.name] || {}), cost: per };
  console.log(`cost${tag}:`, JSON.stringify(per));
  check(`cost${tag}: the game's own JavaScript per frame stays well under 16 ms`, worst < 8 && worstP95 < 16, `avg ${worst.toFixed(2)} ms, p95 ${worstP95.toFixed(2)} ms (fps ${Object.values(per).map((c) => c.fps.toFixed(0)).join('/')} in this software renderer)`);
}

async function checkRestart(page, size) {
  const tag = `@${size.name}`;
  const before = await page.evaluate(() => window.__thornwood.renderer.info());
  await page.evaluate(() => window.__thornwood.restart());
  await until(page, () => window.__thornwood.session === 2 && window.__thornwood.world && window.__thornwood.loop.stats.frames > 3, null, 30000);
  await waitGame(page, 1.0);
  const after = await page.evaluate(() => {
    const g = window.__thornwood;
    return { info: g.renderer.info(), roots: g.three.scene.children.filter((c) => c.name === 'world').length, errors: g.errors.length };
  });
  check(`restart${tag}: Play again rebuilds the world with nothing left behind`, after.roots === 1 && after.info.geometries <= before.geometries + 2 && after.info.textures <= before.textures + 1 && after.errors === 0, `geometries ${before.geometries} -> ${after.info.geometries}, textures ${before.textures} -> ${after.info.textures}, world roots ${after.roots}`);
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
    await buildProto();
  }
  const require = createRequire(path.join(HERE, 'package.json'));
  const { chromium } = require('playwright');
  const { startServer } = await import(pathToFileURL(path.join(HERE, 'scripts/serve.mjs')).href);
  const server = await startServer(0);
  open.base = `http://127.0.0.1:${server.address().port}/dist/proto/`;
  const { browser, gl } = await launch(chromium);
  summary.gl = gl;
  console.log(`WebGL: ${gl}`);
  const shot = (page, name) => page.screenshot({ path: path.join(OUT, `world-${name}.png`) });

  for (const size of SIZES) {
    const tag = `@${size.name}`;
    if (!PARTS_WANT || PARTS_WANT.includes('intro')) await checkIntro(browser, size, shot);
    const { ctx, page, errors } = await open(browser, size, '?skipintro&seed=7');
    const parts = [
      ['walk', () => checkWalk(page, size, shot)],
      ['solid', () => checkSolid(page, size)],
      ['aim', () => checkAim(page, size, shot)],
      ['fade', () => checkFade(page, size, shot)],
      ['cuts', () => checkCuts(page, size, shot)],
      ['end', () => checkEnd(page, size, shot)],
      ['cost', () => checkCost(page, size)],
      ['restart', () => checkRestart(page, size)],
    ];
    for (const [name, run] of parts) {
      if (PARTS_WANT && !PARTS_WANT.includes(name)) continue;
      try {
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
  await writeFile(path.join(OUT, 'proto_world_check.json'), JSON.stringify(summary, null, 2));
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots and proto_world_check.json in ${OUT}`);
  process.exit(failed.length ? 1 : 0);
}

await main();
