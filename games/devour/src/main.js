// Devour: ties the rules (sim.js), the picture, the sound and the screens together.
import { createAudio } from './audio.js';
import { createBot } from './bots.js';
import { POWERS, SLOT_KEYS } from './data.js';
import { equip, newLife, offerGifts, rank, slotCount, stats, takeGift } from './life.js';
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
let life = null;
let sim = null;
let mode = 'title'; // title | land | belly | pause | dead
let before = 'title';
let pick = 0; // the slot chosen in the belly
let gifts = null;
let hurt = 0;
let freeze = 0;
let deadT = 0;
let bot = null;
let goal = { by: null };
const hold = {};
const press = {};
const keys = {};
let taught = store.get('taught', {});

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
  if (e.button === 0) down('bite');
  if (e.button === 1) toggleLock();
  if (e.button === 2) down('roll');
});
addEventListener('pointerup', (e) => e.pointerType !== 'touch' && (e.button === 0 ? up('bite') : e.button === 2 && up('roll')));
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => mode === 'land' && view.zoom(Math.sign(e.deltaY)), { passive: true });
const KEYS = { KeyE: 'bite', Space: 'roll', ...Object.fromEntries(SLOT_KEYS.map((k, i) => [`Key${k}`, `p${i}`])) };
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
  if (e.code === 'KeyG' && !e.repeat && !e.ctrlKey) {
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
  save();
  if (mode === 'land' && !bot) pause();
});

// ---- lock on: the view follows one, gently; the mouse always wins ----
const aim = { h: null, still: 0 };
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const angleTo = (o) => Math.atan2(o.x - sim.you.x, o.z - sim.you.z);
const farTo = (o) => Math.hypot(o.x - sim.you.x, o.z - sim.you.z);
const targets = () => sim.units.filter((o) => o.alive && o.team !== 'you' && farTo(o) < 20);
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
  if (!aim.h.alive || farTo(aim.h) > 24) return setAim(targets().filter((o) => farTo(o) < 9).sort((a, b) => farTo(a) - farTo(b))[0]);
  if (aim.still < 0.45) return;
  const off = wrap(angleTo(aim.h) - view.cam.yaw);
  const over = Math.abs(off) - (farTo(aim.h) < 4 ? 1.1 : 0.35);
  if (over > 0) view.cam.yaw = wrap(view.cam.yaw + Math.sign(off) * Math.min(2.4, over * 3.2) * dt);
}

// ---- the flow ----
const save = () => life && store.set('life', life);
let openedAt = 0;
function land(n) {
  life.land = n;
  mode = 'land';
  deadT = 0;
  drop();
  ui.close();
  sim = createSim(life, { seed: (Math.random() * 1e6) | 0 });
  setAim(null);
  view.start(sim);
  ui.start(sim);
  ui.call(sim.land.name, 'eat', 2.6);
  audio.play('door');
  save();
  if (!bot) lock.take();
  last = null;
}
function open(m) {
  openedAt = performance.now();
  before = mode;
  mode = m;
  drop();
  lock.free();
  ui.hint('');
}
function pause() {
  if (mode !== 'land') return;
  open('pause');
  ui.pause(settings, true);
  audio.pause(true);
  save();
}
function openBelly() {
  if (mode !== 'land') return;
  open('belly');
  learned('belly');
  pick = Math.min(life.slots.length, slotCount(life) - 1);
  showBelly();
}
function showBelly() {
  if (life.owed && !gifts) gifts = offerGifts(life, createRng(life.lvl * 91 + life.owed * 7 + life.eaten));
  if (!life.owed) gifts = null;
  ui.belly(life, pick, gifts);
}
function title() {
  mode = 'title';
  lock.free();
  life = store.get('life', null);
  if (life?.v !== 1) life = null;
  // behind the title: the first land, with nobody near
  sim = createSim(life ? structuredClone(life) : newLife(), { seed: 3 });
  setAim(null);
  view.start(sim);
  view.cam.pitch = 0.3;
  ui.title(life);
  audio.music('calm');
}
function act(what, arg) {
  audio.unlock();
  if (what !== 'set') audio.play('click');
  switch (what) {
    case 'new':
      if (life) return ui.sure(life);
    // falls through
    case 'really':
      life = newLife();
      return land(1);
    case 'go': return land(life.land);
    case 'again': return land(life.land);
    case 'land': return land(Number(arg));
    case 'title': audio.pause(false); save(); return title();
    case 'settings':
      open('pause');
      return ui.pause(settings, false);
    case 'back':
      audio.pause(false);
      if (before === 'title') return title();
      mode = 'land';
      last = null;
      ui.close();
      sim.refresh();
      ui.arms(life);
      save();
      return lock.take();
    case 'gift':
      takeGift(life, arg);
      gifts = null;
      audio.play('clear', 0.6);
      sim.refresh();
      return showBelly();
    case 'slot':
      pick = Number(arg);
      return showBelly();
    case 'equip':
      equip(life, arg, pick);
      pick = Math.min(slotCount(life) - 1, Math.max(0, life.slots.indexOf(arg)) + 1);
      return showBelly();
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

// ---- hints, one at a time, gone once done ----
const HINTS = [
  ['walk', () => sim.t > 0.6, 'Walk with <kbd>W A S D</kbd>, look with the mouse', 'Left thumb walks, right thumb looks around'],
  ['bite', () => targets().some((o) => farTo(o) < 9), 'Hold the <kbd>left button</kbd> to bite', 'Hold <b>Devour</b> to bite'],
  ['eat', () => targets().some((o) => farTo(o) < 6 && sim.weak(o)), 'It is weak. Bite once more to swallow it whole!', 'It is weak. Bite once more to swallow it whole!'],
  ['power', () => life.slots.length && targets().some((o) => farTo(o) < 9), () => `You took ${POWERS[life.slots[0]].name}. Press <kbd>Q</kbd> to use it`, () => `You took <b>${POWERS[life.slots[0]].name}</b>. Tap its round button`],
  ['roll', () => sim.units.some((o) => o.act && farTo(o) < 9), 'Red on the ground? Press <kbd>Space</kbd> to roll away', 'Red on the ground? Tap <b>Roll</b>'],
  ['belly', () => life.owed > 0, 'You grew! Press <kbd>G</kbd> to choose a gift', 'You grew! Tap <b>Belly</b> to choose a gift'],
];
let hintNow = null;
let hintAt = 0;
function learned(id) {
  if (taught[id]) return;
  taught[id] = 1;
  store.set('taught', taught);
}
function hints() {
  const h = HINTS.find(([id, when]) => !taught[id] && when());
  const t = performance.now();
  if (h?.[0] === hintNow) {
    if (h && t - hintAt > 15000) learned(h[0]);
    return;
  }
  if (t - hintAt < 900) return; // (no flicker)
  hintAt = t;
  hintNow = h?.[0] || null;
  const say = h && h[touch.on ? 3 : 2];
  ui.hint(typeof say === 'function' ? say() : say || '');
}

// ---- what happened, in sound and words ----
const SOUND = { fire: 'launch', bolt: 'bolt', slam: 'slam', frost: 'breathe', raise: 'hands', light: 'heal', time: 'forget', rage: 'wind', hole: 'breathe', whirl: 'sweep', charge: 'launch', step: 'dodge', arrows: 'arrow' };
function hear(e) {
  view.handle(e);
  const mine = e.u === sim.you;
  const close = !e.u || farTo(e.u) < 16;
  switch (e.type) {
    case 'bite': audio.play('dodge', 0.5); learned('bite'); break;
    case 'roll': audio.play('dodge', 0.8); learned('roll'); break;
    case 'hit':
      if (mine) {
        audio.play('bosshit', 0.8);
        hurt = Math.min(1, hurt + (e.dmg / sim.you.maxHp) * 4);
      } else if (e.from.team === 'you' && !e.soft) audio.play('hit', 0.7);
      break;
    case 'eaten': {
      learned('eat');
      audio.play('gulp');
      audio.play(e.fresh || e.up ? 'clear' : 'heal', 0.7);
      freeze = 0.05;
      const p = POWERS[e.id];
      if (e.fresh) {
        ui.call(`You took ${p.name}`, 'eat', 2);
        ui.news(`${p.name}: ${p.text}. ${e.slot >= 0 ? (touch.on ? 'It is in your slot.' : `Press ${SLOT_KEYS[e.slot]}.`) : `Your slots are full: it waits in your belly${touch.on ? '' : ' (G)'}.`}`, p.color);
      } else if (e.up) ui.news(`${p.name} is rank ${e.up} now: stronger.`, p.color);
      if (e.u.ruler) ui.call(`You devoured ${e.u.name}!`, 'gold', 3.5);
      ui.arms(life);
      save();
      break;
    }
    case 'cast': if (mine) learned('power'); if (close) audio.play(SOUND[e.id] || 'bolt', mine ? 1 : 0.5); break;
    case 'wind': if (close) audio.play('wind', 0.4); break;
    case 'burst': if (Math.hypot(e.x - sim.you.x, e.z - sim.you.z) < 16) audio.play('slam', 0.6); break;
    case 'shoot': if (close) audio.play(e.kind === 'arrow' ? 'arrow' : 'bolt', 0.4); break;
    case 'died': if (close) audio.play('died', 0.6); break;
    case 'dodged': if (mine) audio.play('fooled', 0.35); break;
    case 'notyet': ui.shake(e.i); audio.play('no', 0.6); break;
    case 'notarget': ui.call('Nobody is near enough', '', 0.9); audio.play('no', 0.6); break;
    case 'level': {
      audio.play('clear');
      const full = slotCount(life);
      ui.call(stats(life) && [3, 6, 10, 15].includes(e.lvl) ? `Level ${e.lvl}: a new slot!` : `Level ${e.lvl}!`, 'gold', 2);
      if (full > life.slots.length) ui.news('You have an empty slot. Eat a new kind of enemy to fill it.', '#ffd24a');
      ui.arms(life);
      save();
      break;
    }
    case 'ruler': ui.call(e.u.name, 'bad', 2.4); audio.play('fell', 0.5); break;
    case 'raid': ui.news(e.team === 'men' ? 'The men march against the bones. Go and eat what falls.' : 'The bones march against the men. Go and eat what falls.', '#ffd9a0'); break;
    case 'open': ui.news('The gate to the next land is open.', '#c08cff'); break;
    case 'fell': goal = { by: e.by }; audio.play('fell'); save(); break;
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
let saveIn = 10;
function advance(dt) {
  if (mode !== 'land') return;
  followLock(dt);
  // on a telephone the view slowly comes round when you walk sideways
  if (touch.on && !aim.h && aim.still > 0.7 && Math.abs(touch.x) > 0.3 && touch.y > -0.5) view.cam.yaw = wrap(view.cam.yaw - touch.x * 0.9 * dt);
  freeze -= dt;
  if (freeze <= 0) acc += dt;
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
  const cool = stats(life).cool;
  ui.tick(sim, (i) => (life.slots[i] ? (sim.you.cds[life.slots[i]] || 0) / (POWERS[life.slots[i]].cd * cool) : 0));
  const low = sim.you.hp / sim.you.maxHp;
  hurt = Math.max(0, hurt - dt * 1.6);
  ui.hurt(Math.min(1, hurt + (low < 0.3 ? 0.35 + 0.15 * Math.sin(performance.now() / 180) : 0)));
  const fight = sim.units.filter((o) => o.alive && o.foe === sim.you && o.state === 'fight').length;
  audio.music(fight ? 'fight' : 'calm', Math.min(1, fight / 6 + (sim.ruler.foe === sim.you ? 0.5 : 0)), low < 0.3 ? 1 : 0);
  if ((saveIn -= dt) < 0) {
    saveIn = 10;
    save();
  }
  if (sim.over === 'next') {
    const first = life.land === 5 && life.open === 6;
    land(life.land + 1);
    if (first) ui.news('You have eaten all five rulers. But you are still hungry, and the lands go deeper.', '#ffd24a');
  } else if (sim.over === 'dead' && (deadT += dt) > 1.6) {
    mode = 'dead';
    drop();
    lock.free();
    ui.hurt(0);
    ui.dead({ ...goal, life });
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - prev) / 1000 || 0.016);
  prev = now;
  if (test.hand) return;
  advance(dt);
  if (mode === 'title') view.cam.yaw += dt * 0.06;
  view.frame(mode === 'pause' && before === 'land' || mode === 'belly' ? 0 : freeze > 0 ? dt * 0.1 : dt, dt);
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
  begin(patch = {}) {
    life = { ...newLife(), ...patch };
    land(life.land);
  },
  get sim() { return sim; },
  get life() { return life; },
  get mode() { return mode; },
  view: () => view,
  hold, press, keys, touch, aim,
};
window.__devour = test;
void rank;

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
  title();
  requestAnimationFrame(frame);
  document.querySelector('#load').classList.add('gone');
})();
