// You are the boss: ties the rules (sim.js), the picture (view.js), the sound and the screens together.
import { createNight } from './sim.js';
import { describe, newRun, offer, take, upgrade } from './run.js';
import { blocked, buy, ITEMS, priceOf, snap, lift, putDown, takeBack, thingAt } from './dungeon.js';
import { createRng } from './rng.js';
import { createView } from './view.js';
import { createAudio } from './audio.js';
import { createUi, listTaught } from './ui.js';
import { DEEDS, store } from './save.js';
import { ATTACKS } from './data.js';
import { createTouch } from './touch.js';
import { twistOf, POWERS, QUIRKS, TWISTS } from './weird.js';
import { createBot } from './bots.js';

const canvas = document.querySelector('#view');
const settings = { music: 0.45, effects: 0.7, mouse: 1, shake: 1, picture: 'auto', swing: true, weird: true, muted: false, ...store.get('settings', {}) };
const audio = createAudio(settings);
let best = { nights: 0, kills: 0, total: 0, ...store.get('best', {}) };
let got = store.get('deeds', []);
let run = null;
let sim = null;
let mode = 'title'; // title | night | between | build | fell | pause
let before = null; // what the pause goes back to
let slow = 0;
let freeze = 0;
let hurt = 0;
let endT = 0;
let bot = null;
let taught = store.get('taught', {}); // which hints were understood
let fresh = [];
const hold = {};
const keys = {};

const ui = createUi(act);
let view = null;

// ---- the mouse ----
const lock = {
  get on() {
    return document.pointerLockElement === canvas;
  },
  want: false,
  bad: 0,
  take() {
    if (touch.on) return;
    lock.want = true;
    if (lock.on || !canvas.requestPointerLock) return;
    // Just after Esc the browser refuses for about a second: ask once more by ourselves, and at every click.
    const no = () => {
      lock.bad++;
      if (!lock.again)
        lock.again = setTimeout(() => {
          lock.again = 0;
          if (lock.want && !lock.on && mode === 'night') lock.take();
        }, 1400);
    };
    try {
      const p = canvas.requestPointerLock();
      if (p?.catch) p.catch(no);
    } catch {
      no();
    }
  },
  free() {
    lock.want = false;
    if (lock.on) document.exitPointerLock();
  },
};
document.addEventListener('pointerlockchange', () => {
  // Esc gives the mouse back: that is a pause
  if (lock.on) lock.bad = 0;
  if (!lock.on && lock.want && mode === 'night') pause();
});
let lastX = null;
const taps = {}; // short taps of a finger: these strike, whatever the frames do
const touch = createTouch({
  canvas,
  playing: () => mode === 'night',
  hold,
  letGo(id, quick) {
    if (quick) taps[id] = 0.5;
    letGo(id);
  },
  turn: (dx, dy) => turn(dx * 0.0062 * settings.mouse, dy * 0.0042 * settings.mouse),
  tap(what) {
    audio.unlock();
    if (what === 'pause') pause();
    else if (what === 'lock') toggleLock();
    else nextTarget();
  },
});
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' && mode === 'night') return;
  if (mode === 'build') lastShop = [e.clientX, e.clientY];
  if (mode === 'build') return e.target === canvas ? pointShop(e.clientX, e.clientY) : view.ghost(null);
  if (mode !== 'night') return;
  const k = 0.0024 * settings.mouse;
  if (lock.on) {
    if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) turn(e.movementX * k, e.movementY * k * 0.8);
  } else if (lastX) turn((e.clientX - lastX[0]) * k * 1.6, (e.clientY - lastX[1]) * k);
  lastX = [e.clientX, e.clientY];
  mouseAt = [e.clientX / innerWidth, e.clientY / innerHeight];
});
let mouseAt = [0.5, 0.5];
let lastShop = [0, 0];
const BUTTONS = { 0: 'sweep', 2: 'slam' };
const KEYS = { KeyQ: 'sweep', KeyR: 'slam', Space: 'leap', KeyF: 'breath', KeyE: 'hands' };

// ---- lock on (T, or the middle mouse button): the view and every attack follow one hero ----
// The camera stays yours: the mouse always turns it. Only when that hero is about to leave the picture
// does the view drift after them, slowly, and never while you move the mouse or when they stand close.
const aim = { on: false, h: null, still: 0 };
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const angleTo = (h) => Math.atan2(h.x - sim.boss.x, h.z - sim.boss.z);
const farTo = (h) => Math.hypot(h.x - sim.boss.x, h.z - sim.boss.z);
const targets = () => sim.heroes.filter((h) => h.alive && !h.out);
// by `front`: the one nearest to the middle of the view; else simply the closest. Those who run count more
function pickTarget(front) {
  let top = null;
  let s = 1e9;
  for (const h of targets()) {
    const v = (front ? Math.abs(wrap(angleTo(h) - view.cam.yaw)) * 9 : 0) + farTo(h) * (front ? 0.4 : 1) - (h.fleeing ? 5 : 0);
    if (v < s) {
      s = v;
      top = h;
    }
  }
  return top;
}
function setAim(h) {
  aim.h = h;
  view.setLocked(h);
  ui.locked(h);
}
function toggleLock() {
  aim.on = !aim.on;
  setAim(aim.on ? pickTarget(true) : null);
  if (aim.on && !aim.h) aim.on = false;
  if (aim.on) learnedHint('lock');
  audio.play('click', 0.7);
}
// X: the next hero to the right on the screen, round and round
function nextTarget() {
  if (!aim.h) return toggleLock();
  const from = angleTo(aim.h);
  const TAU = Math.PI * 2;
  let next = null;
  let s = 1e9;
  for (const h of targets()) {
    if (h === aim.h) continue;
    const a = (from - angleTo(h) + TAU * 2) % TAU;
    if (a < s) {
      s = a;
      next = h;
    }
  }
  if (next) setAim(next);
  audio.play('click', 0.5);
}
function turn(dx, dy) {
  aim.still = 0;
  swing = 0;
  view.look(dx, dy);
}
// Walking sideways, the view slowly comes round behind you, unless you turn it yourself.
function followWalk(dt) {
  if (aim.on || bot || !settings.swing || aim.still < 0.7) return;
  const r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.x;
  swing += (r * (keys.KeyS || keys.ArrowDown || touch.y < -0.5 ? 0 : 0.85) - swing) * Math.min(1, dt * 3);
  if (Math.abs(swing) > 0.01) view.cam.yaw = wrap(view.cam.yaw - swing * dt);
}
let swing = 0;
function followLock(dt) {
  aim.still += dt;
  if (!aim.on) return;
  // that one is dead or gone: on to the closest, by itself
  if (!aim.h || !aim.h.alive || aim.h.out) setAim(pickTarget(false));
  if (!aim.h || aim.still < 0.45) return;
  const far = farTo(aim.h);
  const off = wrap(angleTo(aim.h) - view.cam.yaw);
  const free = far < 4 ? 1.25 : 0.4; // how far from the middle they may stand before the view moves
  const over = Math.abs(off) - free;
  if (over > 0) view.cam.yaw = wrap(view.cam.yaw + Math.sign(off) * Math.min(2.4, over * 3.2) * dt);
}
addEventListener('wheel', (e) => mode === 'night' && view.zoom(Math.sign(e.deltaY) * 1.2), { passive: true });

// ---- the build screen ----
// k: the kind in your hand; move: the thing you carry, if it stood in the hall already
const shop = { k: null, r: 0, move: null, drag: null };
function openShop() {
  mode = 'build';
  lock.free();
  putBack();
  sim = null;
  view.startBuild(run);
  ui.hideHud();
  ui.build(run, shop, settings.weird && TWISTS[twistOf(run)]);
  audio.music('calm');
}
const nameOf = (t) => ITEMS[t.k].name;
function pointShop(x, y) {
  const p = view.floorAt(x, y);
  if (!shop.k || !p) {
    const t = p && thingAt(run, p.x, p.z);
    canvas.style.cursor = t ? 'grab' : '';
    ui.buildSay(t ? `${nameOf(t)}: ${touch.on ? 'tap' : 'click'} to move or sell it` : '');
    return view.ghost(null);
  }
  canvas.style.cursor = '';
  const t = snap(shop.k, p.x, p.z, shop.r);
  const price = priceOf(run, shop.k);
  const why = blocked(run, t) || (!shop.move && run.gold < price ? `Not enough gold: it costs ${price}` : null);
  view.ghost(t, !why);
  ui.buildSay(why || (touch.on ? 'Lift your finger to put it there.' : shop.k === 'wall' ? 'Click to put it there. R turns it.' : 'Click to put it there.'), !!why);
}
function showShop() {
  view.show(run);
  ui.build(run, shop, settings.weird && TWISTS[twistOf(run)]);
  pointShop(lastShop[0], lastShop[1]);
}
const saveRun = () => store.set(run.free ? 'free' : 'run', run);
// spikes that moved are a surprise again (once between two nights)
function surprise(t) {
  if (t.k !== 'spikes' || run.moved === run.night) return;
  run.moved = run.night;
  run.town.trap *= 0.75;
}
function pickUp(t) {
  lift(run, t);
  Object.assign(shop, { move: t, k: t.k, r: t.r });
  audio.play('click');
  showShop();
}
// what you carry goes back where it stood
function putBack() {
  if (shop.move) run.things.push(shop.move);
  Object.assign(shop, { move: null, k: null, r: 0 });
}
function sell(t) {
  if (shop.move !== t) lift(run, t);
  run.gold += t.paid || 0;
  surprise(t);
  Object.assign(shop, { move: null, k: null, r: 0 });
  audio.play('bash');
  saveRun();
  showShop();
}
function place(p) {
  const old = shop.move;
  const done = old ? putDown(run, old, p.x, p.z, shop.r) : buy(run, shop.k, p.x, p.z, shop.r);
  if (done.why) return audio.play('no');
  audio.play('build');
  if (old) {
    if (Math.hypot(done.t.x - old.x, done.t.z - old.z) > 1) surprise(old);
    Object.assign(shop, { move: null, k: null, r: 0 });
  }
  saveRun();
  showShop();
}
function clickShop(e) {
  lastShop = [e.clientX, e.clientY];
  const p = view.floorAt(e.clientX, e.clientY);
  if (!p) return;
  const t = thingAt(run, p.x, p.z);
  // a finger shows where it will stand, and puts it there when you lift it
  if (e.pointerType === 'touch' && shop.k) {
    shop.drag = [e.clientX, e.clientY, true];
    return pointShop(e.clientX, e.clientY);
  }
  if (e.button === 2) {
    if (shop.k) {
      putBack();
      showShop();
    } else if (t) sell(t);
  } else if (e.button !== 0) return;
  else if (shop.k) place(p);
  else if (t) {
    pickUp(t);
    shop.drag = [e.clientX, e.clientY];
  }
}
// you may also drag a thing: let go where it should stand
addEventListener('pointerup', (e) => {
  const d = shop.drag;
  shop.drag = null;
  if (mode !== 'build' || !d || !(shop.move || d[2]) || document.elementFromPoint(e.clientX, e.clientY) !== canvas) return;
  if (!d[2] && Math.hypot(e.clientX - d[0], e.clientY - d[1]) < 12) return; // a click: carry it, and click again
  const p = view.floorAt(e.clientX, e.clientY);
  if (p) place(p);
});
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (mode === 'build') return clickShop(e);
  if (mode !== 'night' || e.pointerType === 'touch') return;
  e.preventDefault();
  if (!lock.on) lock.take();
  if (e.button === 1) toggleLock();
  if (BUTTONS[e.button]) hold[BUTTONS[e.button]] = 1;
});
addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'touch' && BUTTONS[e.button]) letGo(BUTTONS[e.button]);
});
addEventListener('contextmenu', (e) => e.preventDefault());
// a press shorter than one step of the game still counts
const letGo = (id) => {
  if (hold[id] === 1) hold[id] = 2;
  else delete hold[id];
};
addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.code === 'Escape') {
    if (e.repeat) return;
    e.preventDefault();
    if (mode === 'night') pause();
    else if (mode === 'build') {
      if (shop.k) {
        putBack();
        showShop();
      } else act('settings');
    } else if (mode === 'pause' && performance.now() - pausedAt > 250) act('back'); // (the same Esc may arrive twice)
    return;
  }
  if (e.code === 'KeyM' && !e.repeat) {
    settings.muted = !settings.muted;
    audio.set({ muted: settings.muted });
    store.set('settings', settings);
  }
  if (mode === 'build' && shop.move && /^(Delete|Backspace)$/.test(e.code)) return sell(shop.move);
  if (mode === 'build' && e.code === 'KeyR') {
    shop.r = 1 - shop.r;
    pointShop(lastShop[0], lastShop[1]);
    return;
  }
  if (mode !== 'night') {
    if (mode === 'between' && /^Digit[123]$/.test(e.code)) document.querySelectorAll('.card')[Number(e.code[5]) - 1]?.click();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(Arrow|Space|Key[WASDEFQRTX])/.test(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'KeyT' && !e.repeat) toggleLock();
  if (e.code === 'KeyX' && !e.repeat) nextTarget();
  if (KEYS[e.code] && !e.repeat) hold[KEYS[e.code]] = 1;
});
addEventListener('keyup', (e) => {
  delete keys[e.code];
  if (KEYS[e.code]) letGo(KEYS[e.code]);
});
const drop = () => {
  touch.drop();
  for (const k in keys) delete keys[k];
  for (const k in hold) delete hold[k];
  for (const k in taps) delete taps[k];
};
addEventListener('blur', () => {
  drop();
  if (mode === 'night' && !bot) pause();
});
document.addEventListener('visibilitychange', () => document.hidden && mode === 'night' && !bot && pause());

// ---- the flow ----
function act(what, arg) {
  audio.unlock();
  if (what !== 'set') audio.play('click');
  if (what === 'new') {
    run = newRun((Math.random() * 1e9) | 0);
    if (arg === 'free') run.free = true;
    saveRun();
    run.free ? openShop() : begin();
  } else if (what === 'continue') {
    if (arg === 'free') run = freeRun;
    run.night > 1 || run.free ? openShop() : begin();
  } else if (what === 'open') {
    putBack();
    begin();
  } else if (what === 'sell') {
    if (shop.move) sell(shop.move);
  } else if (what === 'putback') {
    putBack();
    showShop();
  } else if (what === 'turn') {
    shop.r = 1 - shop.r;
    if (!touch.on) pointShop(lastShop[0], lastShop[1]);
    else ui.buildSay('It stands the other way now. Tap the floor.');
  } else if (what === 'full') {
    (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())?.catch?.(() => ui.noFull());
  } else if (what === 'item') {
    const same = shop.k === arg && !shop.move;
    putBack();
    if (!same) shop.k = arg;
    view.show(run);
    ui.build(run, shop, settings.weird && TWISTS[twistOf(run)]);
    ui.buildSay(shop.k ? (touch.on ? 'Tap the floor to put it there.' : 'Point at the floor and click.') : '');
  }
  else if (what === 'card') {
    const was = run.town;
    const d = describe(run, arg);
    if (d.forget && was[d.forget] >= 0.7 && arg.startsWith('change')) deed('trick');
    take(run, arg);
    if (d.forget) audio.play('forget');
    if (run.owned.length === 5) deed('all');
    saveRun();
    openShop();
  } else if (what === 'settings') {
    if (mode === 'build') putBack();
    before = mode;
    mode = 'pause';
    ui.pause({ s: settings, inNight: false, deeds: got.length });
  } else if (what === 'back') {
    if (before === 'night') {
      mode = 'night';
      ui.close();
      lock.take();
      lastX = null;
      audio.pause(false);
    } else if (before === 'build') openShop();
    else title();
  } else if (what === 'quit') {
    audio.pause(false);
    title();
  } else if (what === 'title') title();
  else if (what === 'set') {
    Object.assign(settings, arg);
    audio.set(settings);
    view.setShake(settings.shake);
    view.setPicture(settings.picture);
    store.set('settings', settings);
  }
}
let freeRun = null; // the endless gold game has a save of its own
function title() {
  mode = 'title';
  run = store.get('run', null);
  if (run?.v !== 1) run = null;
  if (run) upgrade(run);
  freeRun = store.get('free', null);
  if (freeRun?.v !== 1) freeRun = null;
  if (freeRun) upgrade(freeRun);
  sim = null;
  lock.free();
  view.showTitle(run);
  aim.on = false;
  setAim(null);
  ui.hurt(0);
  ui.title({ run, free: freeRun, best, got });
  audio.music('calm');
}
function begin() {
  mode = 'night';
  canvas.style.cursor = '';
  fresh = [];
  ui.close();
  drop();
  sim = createNight(run, { weird: settings.weird });
  view.start(sim);
  aim.on = false;
  setAim(null);
  ui.startNight(run, sim, TWISTS);
  powerShown = false;
  ui.hint('');
  ui.call(run.night === 1 ? 'Two heroes come for you' : sim.twist !== 'quiet' ? `${TWISTS[sim.twist].name}: ${TWISTS[sim.twist].text}` : `Night ${run.night}: ${sim.all.length} heroes`, 'gold', sim.twist !== 'quiet' ? 3.2 : 2.2);
  audio.play('door');
  lastX = null;
  hurt = slow = freeze = endT = 0;
  if (!bot) lock.take();
  canvas.focus({ preventScroll: true });
}
let pausedAt = 0;
function pause() {
  if (mode !== 'night') return;
  pausedAt = performance.now();
  mode = 'pause';
  before = 'night';
  drop();
  lock.free();
  ui.pause({ s: settings, inNight: true, deeds: got.length });
  audio.pause(true);
}
function deed(id) {
  if (run?.free || got.includes(id)) return; // (deeds and records are for the game with real gold)
  got.push(id);
  fresh.push(id);
  store.set('deeds', got);
  if (mode === 'night') {
    ui.news(`Deed done: ${DEEDS.find((d) => d[0] === id)[1]}`, 'good');
    audio.play('fooled', 0.6);
  }
}
function endNight() {
  const over = sim.over;
  const n = run.night;
  const res = sim.finish();
  const s = res.stats;
  if (!run.free) best.total += s.kills;
  if (best.total >= 100) deed('k100');
  if (over === 'won') {
    if (s.size >= 4 && !s.escaped) deed('nobody');
    if (s.size >= 4 && sim.boss.hp >= sim.boss.maxHp * 0.9) deed('clean');
    if (n >= 5) deed('n5');
    if (n >= 10) deed('n10');
    if (n >= 20) deed('n20');
  }
  const nights = run.night - 1;
  const record = !run.free && nights > best.nights;
  if (!run.free) best = { ...best, nights: Math.max(best.nights, nights), kills: Math.max(best.kills, run.kills) };
  store.set('best', best);
  lock.free();
  ui.hint('');
  ui.hurt(0);
  if (over === 'won') {
    mode = 'between';
    saveRun();
    ui.hideHud();
    ui.between({ run, res, cards: offer(run, createRng(run.seed + run.night * 31)), deeds: DEEDS.filter((d) => fresh.includes(d[0])) });
    audio.music('calm');
  } else {
    mode = 'fell';
    store.set(run.free ? 'free' : 'run', null);
    ui.fell({ run, res, best, record: record && nights > 0, got, fresh });
    audio.music('calm');
  }
}

// ---- hints: one at a time, gone once done ----
const HINTS = [
  ['walk', () => sim.t > 0.8, 'Walk with <kbd>W A S D</kbd>, look with the mouse', 'Left thumb walks, right thumb looks around'],
  ['sweep', () => sim.t > 2.4, 'Press <kbd>Q</kbd> to sweep with your great sword', 'Tap <b>Sweep</b>: your great sword'],
  ['slam', () => near(7), 'Press <kbd>R</kbd> to slam the ground before you', 'Tap <b>Slam</b> to hit the ground before you'],
  ['lock', () => near(16), 'Press <kbd>T</kbd> to lock on a hero, <kbd>X</kbd> for the next one', 'Tap <b>Lock</b> to stay on one hero'],
  ['leap', () => sim.heroes.some((h) => h.alive && h.fleeing) || run.night > 1, 'Look at one who runs and press <kbd>Space</kbd> to leap', 'Look at one who runs and tap <b>Leap</b>'],
  ['fake', () => run.night > 1 && Math.max(sim.town.sweep, sim.town.slam) > 0.22 && near(6), 'They know that attack. Hold <kbd>Q</kbd> or <kbd>R</kbd> and let go early: a fake', 'They know that attack. Hold <b>Sweep</b> or <b>Slam</b> and let go early: a fake'],
  ['breath', () => run.owned.includes('breath') && near(9), 'Hold <kbd>F</kbd>: cold fire', 'Hold <b>Cold fire</b>: it burns and slows them'],
  ['hands', () => run.owned.includes('hands') && near(10), 'Hold <kbd>E</kbd>: bone hands hold them still', 'Hold <b>Bone hands</b>: they hold them still'],
];
const near = (d) => sim.heroes.some((h) => h.alive && !h.out && Math.hypot(h.x - sim.boss.x, h.z - sim.boss.z) < d);
let hintNow = null;
let hintAt = 0;
function hints() {
  const h = sim.over ? null : HINTS.find(([id, when]) => !taught[id] && when());
  if (h?.[0] === hintNow) {
    if (h && performance.now() - hintAt > 14000) learnedHint(h[0]); // it was read; do not nag
    return;
  }
  hintAt = performance.now();
  hintNow = h?.[0] || null;
  ui.hint(h ? h[touch.on ? 3 : 2] : '');
}
function learnedHint(id) {
  if (taught[id]) return;
  taught[id] = 1;
  store.set('taught', taught);
}

// ---- what happened, in sound and words ----
let fooledShown = 0;
let powerShown = false;
// the first time you meet one of the weird ones, a word about what it does
const met = store.get('met', []);
function meet(id) {
  if (!id || met.includes(id)) return;
  met.push(id);
  store.set('met', met);
  ui.news(`${QUIRKS[id].name}: ${QUIRKS[id].text}.`, 'odd');
}
function hear(e) {
  view.handle(e);
  switch (e.type) {
    case 'wind': audio.play('wind', 0.9); break;
    case 'strike':
      audio.play(e.id === 'sweep' ? 'sweep' : e.id === 'hands' ? 'hands' : 'slam', e.again ? 0.7 : 1);
      learnedHint(e.id);
      if (e.hits) freeze = Math.min(0.09, 0.035 + e.hits * 0.014);
      if (e.kills >= 2) ui.call(e.kills >= 3 ? `${e.kills} in one blow!` : 'Two in one blow!', 'gold');
      if (e.kills >= 3) deed('three');
      break;
    case 'launch': audio.play('launch'); break;
    case 'breathe': audio.play('breathe'); learnedHint('breath'); break;
    case 'hit':
      if (e.by === 'trap' && e.dead) ui.news(`${e.h.name} died on your spikes.`, 'good');
      if (!e.soft) audio.play('hit', e.dead ? 1 : 0.7);
      break;
    case 'blocked': audio.play('block'); break;
    case 'dodged': audio.play('dodge'); break;
    case 'surprise':
      if (sim.t - fooledShown > 8) {
        fooledShown = sim.t;
        ui.call('They expected something else', 'gold', 1.2);
      }
      break;
    case 'fake':
      if (e.early) ui.call('Too early: hold it a little longer', '', 1.1);
      else {
        learnedHint('fake');
        if (e.n) {
          ui.call(e.n === 1 ? 'Fooled one! Strike now' : `Fooled ${e.n}! Strike now`, 'gold', 1.2);
          audio.play('fooled');
          if (e.n >= 3) deed('fool3');
        }
      }
      break;
    case 'bosshit': audio.play('bosshit', 0.8); hurt = Math.min(1, hurt + e.dmg / sim.boss.maxHp * 5); break;
    case 'gap': audio.play('gap'); break;
    case 'died':
      audio.play('died');
      if (sim.stats.doorKill) deed('door');
      if (sim.stats.wiseKill) deed('wise');
      break;
    case 'bash': audio.play('bash', 0.7); break;
    case 'broke': audio.play('broke'); if (e.what.n) ui.call('A gate gives way!', 'bad', 1.4); break;
    case 'mhit': audio.play('bosshit', 0.4); break;
    case 'mdied': audio.play('died', 0.5); break;
    case 'enter': audio.play('enter'); meet(e.h.w); break;
    case 'mutate': audio.play('forget', 0.6); meet(e.id); break;
    case 'power':
      audio.play('fooled', 0.7);
      ui.power(POWERS[e.id]);
      ui.call(`You are ${powerShown ? 'changing' : 'strange tonight'}: ${POWERS[e.id].name}!`, 'gold', 2);
      powerShown = true;
      break;
    case 'boing': audio.play('boing'); break;
    case 'pop': audio.play('pop'); break;
    case 'boom': audio.play('slam', 0.9); break;
    case 'zap': audio.play('bolt', 1.4); break;
    case 'echo': audio.play('slam', 0.4); break;
    case 'blink': case 'double': audio.play('bolt', 0.7); break;
    case 'oops': audio.play('block', 0.7); break;
    case 'shoot': audio.play(e.kind === 'cold' ? 'bolt' : e.kind, 0.7); break;
    case 'heal': audio.play('heal'); break;
    case 'spikes': audio.play('spikes'); break;
    case 'flee': audio.play('flee'); ui.call(`${e.h.name} runs for the door! Stop them!`, 'bad', 1.8); break;
    case 'escaped': {
      audio.play('escaped');
      ui.news(`${e.h.name} got away, and tells them about ${listTaught(e.taught)}.`, 'bad');
      ui.call(`${e.h.name} got away`, 'bad', 1.6);
      break;
    }
    case 'clear':
      audio.play('clear');
      slow = 0.9;
      ui.call(sim.stats.escaped ? 'The hall is yours' : 'Nobody left alive', 'gold', 2);
      break;
    case 'fell': audio.play('fell'); slow = 2; ui.call('You fall', 'bad', 3); break;
    default:
  }
}

// ---- the loop ----
const DT = 1 / 60;
let acc = 0;
let prev = 0;
// A thumb aims less well than a mouse: blows turn to the closest one who stands more or less where you look.
function thumbAim(y) {
  let best = y;
  let s = 9;
  for (const h of targets()) {
    const d = farTo(h);
    const off = Math.abs(wrap(angleTo(h) - y));
    if (d < 8 && off < 1 && d + off * 4 < s) {
      s = d + off * 4;
      best = angleTo(h);
    }
  }
  return best;
}
function input() {
  const y = view.cam.yaw;
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + touch.y;
  const r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.x;
  if (f || r) learnedHint('walk');
  return { mx: Math.sin(y) * f - Math.cos(y) * r, mz: Math.cos(y) * f + Math.sin(y) * r, yaw: aim.h?.alive ? angleTo(aim.h) : touch.on ? thumbAim(y) : y, target: aim.h, hold, tap: taps };
}
function advance(dt) {
  if (mode === 'night') {
    if (!lock.on && !bot && lock.bad >= 2) {
      // the browser keeps the mouse: near the edge of the screen it turns the view
      const x = mouseAt[0] - 0.5;
      if (Math.abs(x) > 0.3) view.look(Math.sign(x) * (Math.abs(x) - 0.3) * 9 * dt, 0);
    }
    followLock(dt);
    followWalk(dt);
    freeze -= dt;
    slow -= dt;
    if (freeze <= 0) acc += dt * (slow > 0 ? 0.4 : 1);
    let n = 0;
    while (acc >= DT && n++ < 6) {
      acc -= DT;
      const i = bot ? bot(sim, DT) : input();
      if (bot) {
        const d = i.yaw - view.cam.yaw;
        view.cam.yaw += (d - Math.PI * 2 * Math.round(d / (Math.PI * 2))) * 0.08;
      }
      // where everyone stood before this step: the picture glides from there
      for (const o of [sim.boss, ...sim.heroes, ...sim.minions]) {
        o.x0 = o.x;
        o.y0 = o.y;
        o.z0 = o.z;
      }
      sim.step(DT, i);
      for (const k in taps) if ((taps[k] -= DT) <= 0 || sim.boss.act?.let) delete taps[k];
      for (const k in hold) {
        if (hold[k] === 2) delete hold[k];
        else hold[k] = 3;
      }
      for (const e of sim.events.splice(0)) hear(e);
    }
    if (n >= 6) acc = 0;
    view.between = acc / DT;
    hints();
    ui.tick(sim);
    const low = sim.boss.hp / sim.boss.maxHp;
    hurt = Math.max(0, hurt - dt * 1.6);
    ui.hurt(Math.min(1, hurt + (low < 0.3 ? 0.35 + 0.15 * Math.sin(performance.now() / 180) : 0)));
    const here = sim.heroes.filter((h) => h.alive && !h.out).length;
    audio.music(sim.over ? 'none' : 'fight', Math.min(1, (here + sim.waiting.length - 1) / 8), low < 0.3 ? 1 : 0);
    if (sim.over) {
      endT += dt;
      if (endT > (sim.over === 'fell' ? 2.8 : 0.1)) endNight();
    }
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - prev) / 1000 || 0.016);
  prev = now;
  if (test.hand) return;
  advance(dt);
  view.frame(mode === 'pause' && before === 'night' ? 0 : freeze > 0 ? dt * 0.1 : slow > 0 ? dt * 0.4 : dt, dt);
}
setInterval(() => audio.tick(), 60);

// for the checks (tools/look.mjs): step the game by hand, let a robot play, begin on a later night
const test = {
  hand: false,
  step(secs) {
    for (let t = 0; t < secs; t += DT) advance(DT);
    view.frame(DT, DT);
  },
  // the picture follows every step (slower, but animations are right)
  film(secs) {
    const draw = view.renderer.render;
    view.renderer.render = () => {};
    for (let t = 0; t < secs; t += 1 / 30) {
      advance(1 / 30);
      view.between = 1;
      view.frame(1 / 30, 1 / 30);
    }
    view.renderer.render = draw;
    view.frame(0.001, 0.001);
  },
  bot(style, seed = 1) {
    bot = style ? createBot(style, createRng(seed)) : null;
  },
  shop(patch = {}) {
    putBack();
    run = { ...newRun(5), ...patch };
    openShop();
  },
  begin(patch = {}) {
    run = { ...newRun(patch.seed || 5), ...patch, town: { ...newRun(1).town, ...patch.town } };
    begin();
  },
  get sim() { return sim; },
  get run() { return run; },
  get mode() { return mode; },
  aim, touch, ui,
  view: () => view,
  audio,
  hold, keys, carry: shop,
};
window.__boss = test;
void ATTACKS;

(async () => {
  try {
    view = await createView({ canvas, overlay: document.querySelector('#over'), assets: window.__BOSS_ASSETS__, phone: touch.on });
    window.__BOSS_ASSETS__ = null;
  } catch (err) {
    console.error(err);
    document.querySelector('#load').textContent = 'This browser could not draw the hall in 3D. Try another browser, or turn on hardware acceleration.';
    return;
  }
  view.setShake(settings.shake);
  view.setPicture(settings.picture);
  view.onStep = () => audio.play('step', 0.6);
  title();
  requestAnimationFrame(frame);
  document.querySelector('#load').classList.add('gone');
})();
