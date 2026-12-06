// The game loop (proto/DESIGN.md §1): fixed-step updates, one render per animation frame.
//
//   const loop = createLoop({ update(dt, time), render(alpha, realDt) });
//   loop.start(); loop.stop();
//   loop.pause('esc'); loop.resume('esc');    // paused while any reason is held
//   loop.timeScale = 0.2;                     // slow motion / hit-stop (1 = normal)
//   loop.stepOnce(n)                          // n updates now (tests, checks)
//   loop.stats                                // { fps, frameMs, cpuMs, updateMs, renderMs, frames, steps }
//
// update() runs at exactly STEP seconds (1/60) of game time, as often as real time allows (at
// most MAX_STEPS per frame; a longer stall drops the backlog instead of spiralling). Entities
// keep `prev` positions so render() can interpolate by `alpha` (0..1 of the next step).
// While paused, update() does not run and render() still does (alpha 1), so panels, the pause
// card and the camera stay alive. `time` is game time in seconds: it stops while paused.
//
// Frame cost: cpuMs is the game's own JavaScript per frame (update + render calls, the GPU
// excluded), averaged over the last WINDOW frames. In headless software rendering the fps is
// low; cpuMs is what tells whether the game itself is cheap enough for 60 fps (16.7 ms).
// Pure apart from the injected clock and frame scheduler: testable in Node.

export const STEP = 1 / 60;
export const MAX_STEPS = 5;
export const WINDOW = 120;

const perfNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function createLoop({
  update,
  render = () => {},
  step = STEP,
  maxSteps = MAX_STEPS,
  now = perfNow,
  raf = (fn) => requestAnimationFrame(fn),
  caf = (id) => cancelAnimationFrame(id),
  onError = (where, err) => console.error(`[loop] ${where}:`, err),
} = {}) {
  const reasons = new Set();
  const ring = {
    frame: new Float32Array(WINDOW),
    cpu: new Float32Array(WINDOW),
    upd: new Float32Array(WINDOW),
    ren: new Float32Array(WINDOW),
    i: 0,
    n: 0,
  };
  let handle = null;
  let last = 0;
  let acc = 0;
  let errors = 0;

  const loop = {
    time: 0,
    timeScale: 1,
    running: false,
    stats: {
      fps: 0,
      frameMs: 0,
      cpuMs: 0,
      updateMs: 0,
      renderMs: 0,
      cpuMaxMs: 0,
      frames: 0,
      steps: 0,
      errors: 0,
    },
    get paused() {
      return reasons.size > 0;
    },
    get pauseReasons() {
      return [...reasons];
    },
    pause(reason = 'manual') {
      const was = reasons.size > 0;
      reasons.add(reason);
      return !was;
    },
    resume(reason = 'manual') {
      reasons.delete(reason);
      if (reasons.size === 0) acc = 0; // no burst of catch-up steps after a pause
      return reasons.size === 0;
    },
    resumeAll() {
      reasons.clear();
      acc = 0;
    },
    start() {
      if (loop.running) return;
      loop.running = true;
      last = now();
      handle = raf(tick);
    },
    stop() {
      loop.running = false;
      if (handle != null) caf(handle);
      handle = null;
    },
    // Run n fixed steps at once, paused or not (tests and browser checks).
    stepOnce(n = 1) {
      for (let k = 0; k < n; k++) runStep();
    },
    // The last frame's interpolation factor (render without a frame, e.g. a resize).
    alpha() {
      return loop.paused ? 1 : Math.min(1, acc / step);
    },
  };

  function runStep() {
    try {
      update(step, loop.time);
    } catch (err) {
      errors++;
      loop.stats.errors = errors;
      onError('update', err);
    }
    loop.time += step;
    loop.stats.steps++;
  }

  function tick() {
    if (!loop.running) return;
    handle = raf(tick);
    const t0 = now();
    let dt = (t0 - last) / 1000;
    last = t0;
    if (!(dt >= 0)) dt = 0;
    if (dt > 0.25) dt = 0.25;
    let updMs = 0;
    if (!loop.paused) {
      acc += dt * Math.max(0, loop.timeScale);
      let n = 0;
      while (acc >= step && n < maxSteps) {
        runStep();
        acc -= step;
        n++;
      }
      if (n >= maxSteps && acc >= step) acc = 0; // drop the backlog: never spiral
      updMs = now() - t0;
    }
    const r0 = now();
    try {
      render(loop.paused ? 1 : Math.min(1, acc / step), dt);
    } catch (err) {
      errors++;
      loop.stats.errors = errors;
      onError('render', err);
    }
    const renMs = now() - r0;
    record(dt * 1000, updMs + renMs, updMs, renMs);
  }

  function record(frameMs, cpuMs, updMs, renMs) {
    const r = ring;
    r.frame[r.i] = frameMs;
    r.cpu[r.i] = cpuMs;
    r.upd[r.i] = updMs;
    r.ren[r.i] = renMs;
    r.i = (r.i + 1) % WINDOW;
    if (r.n < WINDOW) r.n++;
    let f = 0,
      c = 0,
      u = 0,
      d = 0,
      cmax = 0;
    for (let k = 0; k < r.n; k++) {
      f += r.frame[k];
      c += r.cpu[k];
      u += r.upd[k];
      d += r.ren[k];
      if (r.cpu[k] > cmax) cmax = r.cpu[k];
    }
    const s = loop.stats;
    s.frames++;
    s.frameMs = f / r.n;
    s.cpuMs = c / r.n;
    s.updateMs = u / r.n;
    s.renderMs = d / r.n;
    s.cpuMaxMs = cmax;
    s.fps = s.frameMs > 0 ? 1000 / s.frameMs : 0;
  }

  // For tests: drive one animation frame by hand with a given real dt (seconds).
  loop._tickForTest = (dtSec) => {
    last = now() - dtSec * 1000;
    const wasRunning = loop.running;
    loop.running = true;
    const saved = raf;
    raf = () => null;
    tick();
    raf = saved;
    loop.running = wasRunning;
  };

  return loop;
}
