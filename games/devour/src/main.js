// Devour: ties the rules (sim.js), the picture, the sound and the screens together.
import { createAudio } from './audio.js';
import { createBot } from './bots.js';
import { isGreat, buy, enter, equip, newRun, newSoul, offerScars, slotCount, stats, takeScar } from './run.js';
import { POWERS, SLOT_AT, SLOT_KEYS } from './data.js';
import { createRng } from './rng.js';
import { store } from './save.js';
import { createSim } from './sim.js';
import { createTouch } from './touch.js';
import { createUi } from './ui.js';
import { createView } from './view.js';

const canvas = document.querySelector('#view');
const settings = { music: 0.4, effects: 0.7, mouse: 1, shake: 1, picture: 'auto', muted: false, ...store.get('settings', {}) };
const audio = createAudio(settings);
const ui = createUi(act);
let view = null;
let soul = null;
let run = null;
let sim = null;
let mode = 'title'; // title | land | scars | belly | pause | dead
let before = 'title';
let pick = 0; // the slot chosen in the belly
let offer = null;
let freeze = 0; // a blow that lands stops the world for a blink
let drag = 0; // and great moments run slow
let wonT = 0;
let leaving = 0;
let deadT = 0;
let bot = null;
const hold = {};
const press = {};
const keys = {};
let taught = store.get('taught2', {});

// ---- mouse, keys, fingers ----
const lock = {
  get on() { return document.pointerLockElement === canvas; },
  want: false,
  take() {
    if (touch.on) return;
    lock.want = true;
    if (lock.on || !canvas.requestPointerLock) return;
    // just after Esc the browser refuses for a second: ask once more by ourselves
    const no = () => (lock.again ||= setTimeout(() => {
      lock.again = 0;
      if (lock.want && !lock.on && mode === 'land') lock.take();
    }, 1400));
    try {
      canvas.requestPointerLock()?.catch?.(no);
    } catch {
      no();
    }
  },
  free() {
    lock.want = false;
    if (lock.on) document.exitPointerLock();
  },
};
document.addEventListener('pointerlockchange', () => !lock.on && lock.want && mode === 'land' && pause());
const down = (id) => {
  hold[id] = 1;
  press[id] = 1;
};
const up = (id) => delete hold[id];
const turn = (dx, dy) => {
  aim.still = 0;
  view.look(dx, dy);
};
const touch = createTouch({
  canvas, playing: () => mode === 'land', press: down, letGo: up,
  turn: (dx, dy) => turn(dx * 0.0062 * settings.mouse, dy * 0.0042 * settings.mouse),
  tap(what) {
    audio.unlock();
    if (what === 'pause') pause();
    else if (what === 'belly') openBelly();
    else if (what === 'lock') toggleLock();
    else nextTarget();
  },
});
let last = null;
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || mode !== 'land') return;
  const k = 0.0024 * settings.mouse;
  if (lock.on) {
    if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) turn(e.movementX * k, e.movementY * k * 0.8);
  } else if (last) turn((e.clientX - last[0]) * k * 1.6, (e.clientY - last[1]) * k);
  last = [e.clientX, e.clientY];
});
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (mode !== 'land' || e.pointerType === 'touch') return;
  e.preventDefault();
  if (!lock.on) lock.take();
  if (e.button === 0) down('light');
  if (e.button === 1) toggleLock();
  if (e.button === 2) down('heavy');
});
addEventListener('pointerup', (e) => e.pointerType !== 'touch' && (e.button === 0 ? up('light') : e.button === 2 && up('heavy')));
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => mode === 'land' && view.zoom(Math.sign(e.deltaY)), { passive: true });
const KEYS = { KeyE: 'eat', KeyG: 'drink', Space: 'roll', ...Object.fromEntries(SLOT_KEYS.map((k, i) => [`Key${k}`, `p${i}`])) };
addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.code === 'Escape' && !e.repeat) {
    if (mode === 'land') pause();
    else if ((mode === 'pause' || mode === 'belly') && performance.now() - openedAt > 250) act('back');
    return;
  }
  if (e.code === 'KeyM' && !e.repeat) {
    settings.muted = !settings.muted;
    act('set', { muted: settings.muted });
  }
  if (e.code === 'KeyB' && !e.repeat && !e.ctrlKey) {
    if (mode === 'land') openBelly();
    else if (mode === 'belly') act('back');
    return;
  }
  if (mode !== 'land' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(Arrow|Space|Key)/.test(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.repeat) return;
  if (e.code === 'KeyT') toggleLock();
  if (e.code === 'KeyX') nextTarget();
  if (KEYS[e.code]) down(KEYS[e.code]);
});
addEventListener('keyup', (e) => {
  delete keys[e.code];
  if (KEYS[e.code]) up(KEYS[e.code]);
});
const drop = () => {
  touch.drop();
  for (const o of [keys, hold, press]) for (const k in o) delete o[k];
};
addEventListener('blur', () => {
  drop();
  if (mode === 'land' && !bot) pause();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (mode === 'land' && !bot) pause();
});

// ---- lock on: the view follows one, gently; the mouse always wins ----
const aim = { h: null, still: 0 };
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const angleTo = (o) => Math.atan2(o.x - sim.you.x, o.z - sim.you.z);
const farTo = (o) => Math.hypot(o.x - sim.you.x, o.z - sim.you.z);
const targets = () => sim.units.filter((o) => o.alive && o.team !== 'you' && o.state !== 'broken' && o.state !== 'sleep' && farTo(o) < 22);
function setAim(h) {
  aim.h = h || null;
  view.setLocked(aim.h);
}
function toggleLock() {
  setAim(aim.h ? null : targets().sort((a, b) => Math.abs(wrap(angleTo(a) - view.cam.yaw)) * 8 + farTo(a) - Math.abs(wrap(angleTo(b) - view.cam.yaw)) * 8 - farTo(b))[0]);
}
function nextTarget() {
  if (!aim.h) return toggleLock();
  const from = angleTo(aim.h);
  const turnTo = (o) => (from - angleTo(o) + Math.PI * 4) % (Math.PI * 2);
  setAim(targets().filter((o) => o !== aim.h).sort((a, b) => turnTo(a) - turnTo(b))[0] || aim.h);
}
function followLock(dt) {
  aim.still += dt;
  if (!aim.h) return;
  if (!aim.h.alive || farTo(aim.h) > 26 || (aim.h.state === 'broken' && !aim.h.k.great)) return setAim(targets().filter((o) => farTo(o) < 11).sort((a, b) => farTo(a) - farTo(b))[0]);
  if (aim.still < 0.4) return;
  const off = wrap(angleTo(aim.h) - view.cam.yaw);
  const over = Math.abs(off) - (farTo(aim.h) < 2.6 ? 0.7 : 0.14);
  if (over > 0) view.cam.yaw = wrap(view.cam.yaw + Math.sign(off) * Math.min(3.4, over * 5) * dt);
}

// ---- the flow ----
// what you have now is kept at every gate, and when you die
const save = () => {
  store.set('soul2', soul);
  store.set('run2', run);
};
let openedAt = 0;
function begin() {
  run = newRun(soul, createRng((Math.random() * 1e9) | 0));
  place();
}
function place() {
  mode = 'land';
  deadT = wonT = leaving = drag = freeze = acc = 0;
  offer = null;
  drop();
  ui.close();
  save();
  sim = createSim(run, soul);
  setAim(null);
  view.silent = false;
  view.start(sim);
  ui.start(sim);
  if (run.room === 1) ui.card(sim.land.name, run.land > 2 ? 'You are still hungry.' : `The ${['first', 'second', 'last'][run.land]} land`, 3);
  audio.play('gate', 0.6);
  if (!bot) lock.take();
  last = null;
}
function open(m) {
  openedAt = performance.now();
  before = mode;
  mode = m;
  view.silent = true;
  drop();
  lock.free();
  ui.hint('');
}
function pause() {
  if (mode !== 'land') return;
  open('pause');
  ui.pause(settings, true);
  audio.pause(true);
}
function openBelly() {
  if (mode !== 'land' || !sim.you.alive) return;
  open('belly');
  pick = Math.min(run.slots.length, slotCount(run) - 1);
  ui.belly(run, pick);
}
function title() {
  mode = 'title';
  lock.free();
  soul = { ...newSoul(), ...store.get('soul2', {}) };
  run = store.get('run2', null);
  // behind the title: you, alone, under the black sun
  sim = createSim(newRun(newSoul(), createRng(5)), newSoul());
  sim.units.length = 1;
  sim.you.z = 11;
  setAim(null);
  view.silent = true;
  view.start(sim);
  view.cam.pitch = 0.02;
  ui.title(soul, run);
  audio.music('calm');
}
function act(what, arg) {
  audio.unlock();
  if (what !== 'set') audio.play('click');
  switch (what) {
    case 'new': return begin();
    case 'go': return run ? place() : begin();
    case 'buy':
      if (buy(soul, arg)) audio.play('power');
      store.set('soul2', soul);
      return mode === 'dead' ? showDead() : ui.title(soul, run);
    case 'scar':
      takeScar(run, arg);
      offer = null;
      audio.play('power');
      sim.refresh();
      if (run.owed) return scars();
      return act('back');
    case 'title': audio.pause(false); return title();
    case 'settings':
      open('pause');
      return ui.pause(settings, false);
    case 'back':
      audio.pause(false);
      if (before === 'title') return title();
      mode = 'land';
      view.silent = false;
      last = null;
      ui.close();
      sim.refresh();
      ui.arms(run);
      return lock.take();
    case 'slot':
      pick = Number(arg);
      return ui.belly(run, pick);
    case 'equip':
      equip(run, arg, pick);
      pick = Math.min(slotCount(run) - 1, Math.max(0, run.slots.indexOf(arg)) + 1);
      return ui.belly(run, pick);
    case 'set':
      Object.assign(settings, arg);
      audio.set(settings);
      view.setShake(settings.shake);
      view.setPicture(settings.picture);
      store.set('settings', settings);
      break;
    default:
  }
}

function scars() {
  if (mode !== 'scars') open('scars');
  offer ||= offerScars(run, soul, createRng(run.seed + run.lvl * 91 + run.owed * 7 + run.room * 3 + Object.values(run.scars).reduce((a, b) => a + b, 0) * 17));
  ui.scars(run, offer);
}
const nameOf = (u) => (u?.you ? 'Your own hunger' : u?.name || (u?.k.great ? u.k.name : `A ${u?.k.name || 'shadow'}`));
function showDead() {
  const by = sim.by;
  ui.dead({ name: nameOf(by), left: by?.alive && by.k.great ? Math.ceil((by.hp / by.maxHp) * 100) : 0, run: sim.run, soul });
}

// ---- hints, one at a time, gone once done ----
const close = (d) => targets().some((o) => farTo(o) < d);
const HINTS = [
  ['walk', () => sim.t > 1.2, 'Walk with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, look with the mouse', 'Left thumb walks, right thumb looks'],
  ['eat', () => sim.prey()?.state === 'broken', 'It kneels. Press <kbd>E</kbd> and take its power', 'It kneels. Tap <b>Devour</b> and take its power'],
  ['light', () => close(7), 'Strike with the left mouse button', 'Tap <b>Strike</b>'],
  ['roll', () => sim.units.some((o) => o.state === 'attack' && farTo(o) < 6), 'Roll through the blow with <kbd>Space</kbd>', 'Tap <b>Roll</b> as the blow falls'],
  ['drink', () => sim.you.hp < sim.you.maxHp * 0.5 && run.flasks > 0, 'Drink with <kbd>G</kbd>', 'Tap <b>Drink</b> to heal'],
  ['power', () => run.slots.length && close(9), () => `Use ${POWERS[run.slots[0]].name} with <kbd>Q</kbd>`, () => `Tap the round button: ${POWERS[run.slots[0]].name}`],
  ['heavy', () => run.room > 1 && close(6), 'Hold the right mouse button: a heavy blow breaks them', 'Hold <b>Heavy</b>, then let go: it breaks them'],
  ['rip', () => sim.prey()?.state === 'down', 'It reels! Press <kbd>E</kbd> and tear it', 'It reels! Tap <b>Devour</b> and tear it'],
  ['lock', () => sim.great && !aim.h && close(16), 'Lock on with <kbd>T</kbd>', 'Tap <b>Lock</b> to keep it in view'],
];
let hintNow = null;
let hintAt = 0;
function learned(id) {
  if (taught[id]) return;
  taught[id] = 1;
  store.set('taught2', taught);
}
function hints() {
  const h = HINTS.find(([id, when]) => !taught[id] && when());
  const t = performance.now();
  if (h?.[0] === hintNow) {
    if (h && t - hintAt > 14000) learned(h[0]);
    return;
  }
  if (t - hintAt < 900) return; // (no flicker)
  hintAt = t;
  hintNow = h?.[0] || null;
  const say = h && h[touch.on ? 3 : 2];
  ui.hint(typeof say === 'function' ? say() : say || '');
}

// ---- what happened, in sound and words ----
const BURST = { bolt: 'bolt', ice: 'ice', moon: 'ice', dust: 'down' };
const CAST = { frost: 'ice', still: 'ice', rage: 'roar', moon: 'roar', hole: 'roar' };
function hear(e) {
  view.handle(e);
  const mine = e.u === sim.you;
  const loud = !e.u || mine ? 1 : Math.max(0, 1 - farTo(e.u) / 22);
  switch (e.type) {
    case 'swing': audio.play(e.heavy ? 'heavy' : 'swing'); learned(e.heavy ? 'heavy' : 'light'); break;
    case 'roll': audio.play('dodge'); learned('roll'); break;
    case 'struck': freeze = e.heavy ? 0.085 : 0.045; audio.play(e.heavy ? 'crush' : 'flesh'); break;
    case 'hit': if (e.soft && e.u.team === 'foe') audio.play('flesh', 0.35); break;
    case 'block': audio.play('clang'); break;
    case 'hurt': freeze = 0.08; audio.play('ouch'); break;
    case 'perfect': drag = 0.42; audio.play('perfect'); break;
    case 'refuse': drag = 1.2; audio.play('roar'); break;
    case 'down': freeze = 0.1; audio.play('down'); break;
    case 'broken':
      audio.play('broken', loud);
      if (e.u.k.great) {
        drag = 1.6;
        audio.play('dead', 0.7);
        ui.call(touch.on ? 'It kneels. Devour it' : 'It kneels. Press E and devour it', 'bad', 4);
      }
      break;
    case 'eat': audio.play('jaws'); learned(e.u.state === 'down' ? 'rip' : 'eat'); if (e.u.k.great) drag = 0.9; break;
    case 'rip': freeze = 0.16; audio.play('crush'); break;
    case 'eaten': {
      freeze = 0.1;
      audio.play('crush');
      audio.play('power');
      const p = POWERS[e.id];
      if (e.fresh) {
        const key = e.slot >= 0 && !touch.on ? ` Press ${SLOT_KEYS[e.slot]}.` : e.slot < 0 ? ` Your places are full: swap it in ${touch.on ? 'Powers' : 'with B'}.` : '';
        ui.got(`<b>${p.name}</b>${p.text}.${key}`, p.color);
      } else if (e.up) ui.got(`<b>${p.name}, rank ${e.up}</b>It grows stronger.`, p.color);
      if (e.u.k.great) {
        drag = 1;
        ui.card('Great one devoured', e.u.k.name, 4.5);
        audio.play('won');
      }
      ui.arms(run);
      break;
    }
    case 'cast': learned('power'); audio.play(CAST[e.id] || 'cast'); break;
    case 'wind': audio.play('wind', loud * (e.u.k.great ? 1 : 0.6)); break;
    case 'burst': audio.play(BURST[e.zone] || 'slam', e.mine ? 0.7 : Math.max(0.15, 1 - Math.hypot(e.x - sim.you.x, e.z - sim.you.z) / 20)); break;
    case 'shoot': audio.play(e.kind === 'arrow' ? 'arrow' : e.kind === 'ice' ? 'ice' : 'shot', loud * 0.7); break;
    case 'drink': audio.play('drink'); learned('drink'); break;
    case 'empty': ui.call('Your flasks are empty', '', 1); audio.play('no'); break;
    case 'noprey': ui.call('Nobody kneels here yet', '', 0.9); audio.play('no'); break;
    case 'notyet': ui.shake(e.i); audio.play('no'); break;
    case 'notarget': ui.call('Nobody is near enough', '', 0.9); audio.play('no'); break;
    case 'level':
      audio.play('level');
      ui.call(SLOT_AT.includes(e.lvl) ? `Level ${e.lvl}: room for one more power` : `Level ${e.lvl}`, 'gold', 2);
      ui.arms(run);
      break;
    case 'great':
      audio.play('roar');
      ui.card(e.u.k.name, e.u.k.says, 2.5);
      if (touch.on) setAim(e.u);
      break;
    case 'phase': drag = 0.7; audio.play('roar'); break;
    case 'won': if (!sim.great) audio.play('won', 0.8); wonT = 0; break;
    case 'dead':
      drag = 1.5;
      audio.play('dead');
      store.set('run2', null);
      store.set('soul2', soul);
      break;
    default:
  }
}

// ---- the loop ----
const DT = 1 / 60;
let acc = 0;
let prev = 0;
function input() {
  const y = view.cam.yaw;
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + touch.y;
  const r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.x;
  if (f || r) learned('walk');
  return { mx: Math.sin(y) * f - Math.cos(y) * r, mz: Math.cos(y) * f + Math.sin(y) * r, yaw: aim.h?.alive ? angleTo(aim.h) : y, target: aim.h, hold, press };
}
function advance(dt) {
  if (mode !== 'land') return;
  followLock(dt);
  // on a telephone the view slowly comes round when you walk sideways
  if (touch.on && !aim.h && aim.still > 0.7 && Math.abs(touch.x) > 0.3 && touch.y > -0.5) view.cam.yaw = wrap(view.cam.yaw - touch.x * 0.9 * dt);
  freeze -= dt;
  drag -= dt;
  if (freeze <= 0) acc += dt * (drag > 0 ? 0.32 : 1);
  let n = 0;
  while (acc >= DT && n++ < 6) {
    acc -= DT;
    for (const o of sim.units) {
      o.x0 = o.x;
      o.y0 = o.y;
      o.z0 = o.z;
    }
    const i = bot ? bot(sim, DT) : input();
    if (bot) view.cam.yaw += wrap(i.yaw - view.cam.yaw) * 0.05;
    sim.step(DT, i);
    for (const k in press) delete press[k];
    for (const e of sim.events.splice(0)) hear(e);
  }
  if (n >= 6) acc = 0;
  view.between = Math.min(1, acc / DT);
  hints();
  const cool = stats(run, soul).cool;
  ui.tick(sim, (i) => (run.slots[i] ? (sim.you.cds[run.slots[i]] || 0) / (POWERS[run.slots[i]].cd * cool) : 0), dt);
  const low = sim.you.alive && sim.you.hp / sim.you.maxHp < 0.28;
  const g = sim.great;
  const fight = sim.units.some((o) => o.team === 'foe' && o.alive && !['wait', 'sleep', 'broken'].includes(o.state));
  audio.music(!sim.you.alive || !fight ? 'calm' : g ? 'great' : 'fight', g?.phase > 1 ? 1 : 0, low ? 1 : 0);
  if (sim.won && mode === 'land') {
    wonT += dt;
    if (run.owed && wonT > (g ? 3.2 : 1.3) && sim.you.state !== 'eat') {
      if (bot) {
        while (run.owed) takeScar(run, offerScars(run, soul, createRng(run.seed + run.owed))[0]);
        sim.refresh();
      } else scars();
    }
  }
  if (sim.over === 'next') {
    if (!leaving) audio.play('gate');
    view.fade(1);
    if ((leaving += dt) > 0.55) {
      const end = isGreat(run) && run.land === 2;
      enter(run, sim.next);
      place();
      if (end) ui.card('The First Hunger is in you now', 'And you are still hungry. Go deeper.', 6);
    }
  } else if (sim.over === 'dead' && (deadT += dt) > 2.4) {
    mode = 'dead';
    run = null;
    drop();
    lock.free();
    showDead();
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - prev) / 1000 || 0.016);
  prev = now;
  if (test.hand) return;
  advance(dt);
  if (mode === 'title') view.cam.yaw = Math.PI + 0.16 * Math.sin(now / 9000);
  view.frame((mode === 'pause' && before === 'land') || mode === 'belly' ? 0 : freeze > 0 ? dt * 0.06 : drag > 0 ? dt * 0.32 : dt, dt);
}
setInterval(() => audio.tick(), 60);

// for the checks
const test = {
  hand: false,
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
  bot: (skill, seed = 1) => (bot = skill ? createBot(createRng(seed), skill) : null),
  begin(patch = {}, more = {}) {
    soul = { ...newSoul(), ...more };
    run = Object.assign(newRun(soul, createRng(7)), patch);
    place();
  },
  get sim() { return sim; },
  get run() { return run; },
  get soul() { return soul; },
  get mode() { return mode; },
  view: () => view,
  hold, press, keys, touch, aim,
};
window.__devour = test;

(async () => {
  try {
    view = await createView({ canvas, overlay: document.querySelector('#over'), assets: window.__DEVOUR_ASSETS__, phone: touch.on });
    window.__DEVOUR_ASSETS__ = null;
  } catch (err) {
    console.error(err);
    document.querySelector('#load').textContent = 'This browser could not draw the land in 3D. Try another browser, or turn on hardware acceleration.';
    return;
  }
  view.setShake(settings.shake);
  view.setPicture(settings.picture);
  view.glint = (u) => audio.play('glint', Math.max(0, 1 - farTo(u) / 14));
  title();
  requestAnimationFrame(frame);
  document.querySelector('#load').classList.add('gone');
})();
