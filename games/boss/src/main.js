// You are the boss: ties the rules (sim.js), the picture (view.js), the sound and the screens together.
import { createNight } from './sim.js';
import { describe, newRun, offer, take } from './run.js';
import { createRng } from './rng.js';
import { createView } from './view.js';
import { createAudio } from './audio.js';
import { createUi, listTaught } from './ui.js';
import { DEEDS, store } from './save.js';
import { ATTACKS } from './data.js';
import { createBot } from './bots.js';

const canvas = document.querySelector('#view');
const settings = { music: 0.45, effects: 0.7, mouse: 1, shake: 1, muted: false, ...store.get('settings', {}) };
const audio = createAudio(settings);
let best = { nights: 0, kills: 0, total: 0, ...store.get('best', {}) };
let got = store.get('deeds', []);
let run = null;
let sim = null;
let mode = 'title'; // title | night | between | fell | pause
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
addEventListener('pointermove', (e) => {
  if (mode !== 'night') return;
  const k = 0.0024 * settings.mouse;
  if (lock.on) {
    if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) turn(e.movementX * k, e.movementY * k * 0.8);
  } else if (lastX) turn((e.clientX - lastX[0]) * k * 1.6, (e.clientY - lastX[1]) * k);
  lastX = [e.clientX, e.clientY];
  mouseAt = [e.clientX / innerWidth, e.clientY / innerHeight];
});
let mouseAt = [0.5, 0.5];
const BUTTONS = { 0: 'sweep', 2: 'slam' };
const KEYS = { KeyQ: 'sweep', KeyR: 'slam', Space: 'leap', KeyF: 'breath', KeyE: 'hands' };

// ---- lock on (T, or the middle mouse button): the view and every attack follow one hero ----
const aim = { on: false, h: null, flick: 0, rest: 0 };
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const angleTo = (h) => Math.atan2(h.x - sim.boss.x, h.z - sim.boss.z);
const targets = () => sim.heroes.filter((h) => h.alive && !h.out);
// the one nearest to the middle of the view; near ones and those who run count more
function pickTarget() {
  let top = null;
  let s = 1e9;
  for (const h of targets()) {
    const v = Math.abs(wrap(angleTo(h) - view.cam.yaw)) * 6 + Math.hypot(h.x - sim.boss.x, h.z - sim.boss.z) * 0.35 - (h.fleeing ? 4 : 0);
    if (v < s) {
      s = v;
      top = h;
    }
  }
  return top;
}
function setAim(h) {
  aim.h = h;
  aim.flick = 0;
  aim.rest = 0.35;
  view.setLocked(h);
  ui.locked(h);
}
function toggleLock() {
  aim.on = !aim.on;
  setAim(aim.on ? pickTarget() : null);
  if (aim.on && !aim.h) aim.on = false;
  if (aim.on) learnedHint('lock');
  audio.play('click', 0.7);
}
// the mouse turns the view; locked on, a quick flick to a side takes the next hero on that side
function turn(dx, dy) {
  if (!aim.h) return view.look(dx, dy);
  view.look(0, dy);
  if (aim.rest > 0) return;
  aim.flick += dx;
  if (Math.abs(aim.flick) < 0.32) return;
  const side = Math.sign(aim.flick);
  aim.flick = 0;
  let next = null;
  let s = 1e9;
  const from = angleTo(aim.h);
  for (const h of targets()) {
    const a = -wrap(angleTo(h) - from) * side; // to the right on the screen is a smaller angle
    if (h !== aim.h && a > 0.02 && a < s) {
      s = a;
      next = h;
    }
  }
  if (next) setAim(next);
}
function followLock(dt) {
  if (!aim.on) return;
  aim.rest -= dt;
  aim.flick *= Math.exp(-5 * dt);
  // that one is dead or gone: on to the next, by itself
  if (!aim.h || !aim.h.alive || aim.h.out) setAim(pickTarget());
  if (aim.h) view.cam.yaw = wrap(view.cam.yaw + wrap(angleTo(aim.h) - view.cam.yaw) * (1 - Math.exp(-9 * dt)));
}
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (mode !== 'night') return;
  e.preventDefault();
  if (!lock.on) lock.take();
  if (e.button === 1) toggleLock();
  if (BUTTONS[e.button]) hold[BUTTONS[e.button]] = 1;
});
addEventListener('pointerup', (e) => {
  if (BUTTONS[e.button]) letGo(BUTTONS[e.button]);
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
    else if (mode === 'pause' && performance.now() - pausedAt > 250) act('back'); // (the same Esc may arrive twice)
    return;
  }
  if (e.code === 'KeyM' && !e.repeat) {
    settings.muted = !settings.muted;
    audio.set({ muted: settings.muted });
    store.set('settings', settings);
  }
  if (mode !== 'night') {
    if (mode === 'between' && /^Digit[123]$/.test(e.code)) document.querySelectorAll('.card')[Number(e.code[5]) - 1]?.click();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(Arrow|Space|Key[WASDEFQRT])/.test(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'KeyT' && !e.repeat) toggleLock();
  if (KEYS[e.code] && !e.repeat) hold[KEYS[e.code]] = 1;
});
addEventListener('keyup', (e) => {
  delete keys[e.code];
  if (KEYS[e.code]) letGo(KEYS[e.code]);
});
const drop = () => {
  for (const k in keys) delete keys[k];
  for (const k in hold) delete hold[k];
};
addEventListener('blur', () => {
  drop();
  if (mode === 'night' && !bot) pause();
});

// ---- the flow ----
function act(what, arg) {
  audio.unlock();
  if (what !== 'set') audio.play('click');
  if (what === 'new') {
    run = newRun((Math.random() * 1e9) | 0);
    store.set('run', run);
    begin();
  } else if (what === 'continue') begin();
  else if (what === 'card') {
    const was = run.town;
    const d = describe(run, arg);
    if (d.forget && was[d.forget] >= 0.7 && arg.startsWith('change')) deed('trick');
    take(run, arg);
    if (d.forget) audio.play('forget');
    if (run.owned.length === 5) deed('all');
    delete run.cards;
    store.set('run', run);
    begin();
  } else if (what === 'settings') {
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
    } else title();
  } else if (what === 'quit') {
    audio.pause(false);
    title();
  } else if (what === 'title') title();
  else if (what === 'set') {
    Object.assign(settings, arg);
    audio.set(settings);
    view.setShake(settings.shake);
    store.set('settings', settings);
  }
}
function title() {
  mode = 'title';
  run = store.get('run', null);
  if (run?.v !== 1) run = null;
  sim = null;
  lock.free();
  view.showTitle();
  aim.on = false;
  setAim(null);
  ui.hurt(0);
  ui.title({ run, best, got });
  audio.music('calm');
}
function begin() {
  mode = 'night';
  fresh = [];
  ui.close();
  drop();
  sim = createNight(run);
  view.start(sim);
  aim.on = false;
  setAim(null);
  ui.startNight(run, sim);
  ui.hint('');
  ui.call(run.night === 1 ? 'Two heroes come for you' : `Night ${run.night}: ${sim.all.length} heroes`, 'gold', 2.2);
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
  if (got.includes(id)) return;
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
  best.total += s.kills;
  if (best.total >= 100) deed('k100');
  if (over === 'won') {
    if (s.size >= 4 && !s.escaped) deed('nobody');
    if (s.size >= 4 && sim.boss.hp >= sim.boss.maxHp * 0.9) deed('clean');
    if (n >= 5) deed('n5');
    if (n >= 10) deed('n10');
    if (n >= 20) deed('n20');
  }
  const nights = run.night - 1;
  const record = nights > best.nights;
  best = { ...best, nights: Math.max(best.nights, nights), kills: Math.max(best.kills, run.kills) };
  store.set('best', best);
  lock.free();
  ui.hint('');
  ui.hurt(0);
  if (over === 'won') {
    mode = 'between';
    store.set('run', run);
    ui.hideHud();
    ui.between({ run, res, cards: offer(run, createRng(run.seed + run.night * 31)), deeds: DEEDS.filter((d) => fresh.includes(d[0])) });
    audio.music('calm');
  } else {
    mode = 'fell';
    store.set('run', null);
    ui.fell({ run, res, best, record: record && nights > 0, got, fresh });
    audio.music('calm');
  }
}

// ---- hints: one at a time, gone once done ----
const HINTS = [
  ['walk', () => sim.t > 0.8, 'Walk with <kbd>W A S D</kbd>, look with the mouse'],
  ['sweep', () => sim.t > 2.4, 'Press <kbd>Q</kbd> to sweep with your great sword'],
  ['slam', () => near(7), 'Press <kbd>R</kbd> to slam the ground before you'],
  ['lock', () => near(16), 'Press <kbd>T</kbd> to lock on a hero. Flick the mouse to change to another'],
  ['leap', () => sim.heroes.some((h) => h.alive && h.fleeing) || run.night > 1, 'Look at one who runs and press <kbd>Space</kbd> to leap'],
  ['fake', () => run.night > 1 && Math.max(sim.town.sweep, sim.town.slam) > 0.22 && near(6), 'They know that attack. Hold <kbd>Q</kbd> or <kbd>R</kbd> and let go early: a fake'],
  ['breath', () => run.owned.includes('breath') && near(9), 'Hold <kbd>F</kbd>: cold fire'],
  ['hands', () => run.owned.includes('hands') && near(10), 'Hold <kbd>E</kbd>: bone hands hold them still'],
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
  ui.hint(h ? h[2] : '');
}
function learnedHint(id) {
  if (taught[id]) return;
  taught[id] = 1;
  store.set('taught', taught);
}

// ---- what happened, in sound and words ----
let fooledShown = 0;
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
    case 'enter': audio.play('enter'); break;
    case 'shoot': audio.play(e.kind); break;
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
function input() {
  const y = view.cam.yaw;
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  if (f || r) learnedHint('walk');
  return { mx: Math.sin(y) * f - Math.cos(y) * r, mz: Math.cos(y) * f + Math.sin(y) * r, yaw: aim.h ? angleTo(aim.h) : y, target: aim.h, hold };
}
function advance(dt) {
  if (mode === 'night') {
    if (!lock.on && !bot && lock.bad >= 2) {
      // the browser keeps the mouse: near the edge of the screen it turns the view
      const x = mouseAt[0] - 0.5;
      if (Math.abs(x) > 0.3) view.look(Math.sign(x) * (Math.abs(x) - 0.3) * 9 * dt, 0);
    }
    followLock(dt);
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
      sim.step(DT, i);
      for (const k in hold) {
        if (hold[k] === 2) delete hold[k];
        else hold[k] = 3;
      }
      for (const e of sim.events.splice(0)) hear(e);
    }
    if (n >= 6) acc = 0;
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
      view.frame(1 / 30, 1 / 30);
    }
    view.renderer.render = draw;
    view.frame(0.001, 0.001);
  },
  bot(style, seed = 1) {
    bot = style ? createBot(style, createRng(seed)) : null;
  },
  begin(patch = {}) {
    run = { ...newRun(patch.seed || 5), ...patch, town: { ...newRun(1).town, ...patch.town } };
    begin();
  },
  get sim() { return sim; },
  get run() { return run; },
  get mode() { return mode; },
  aim,
  view: () => view,
  audio,
  hold, keys,
};
window.__boss = test;
void ATTACKS;

(async () => {
  try {
    view = await createView({ canvas, overlay: document.querySelector('#over'), assets: window.__BOSS_ASSETS__ });
  } catch (err) {
    console.error(err);
    document.querySelector('#load').textContent = 'This browser could not draw the hall in 3D. Try another browser, or turn on hardware acceleration.';
    return;
  }
  view.setShake(settings.shake);
  view.onStep = () => audio.play('step', 0.6);
  title();
  requestAnimationFrame(frame);
  document.querySelector('#load').classList.add('gone');
})();
