// Waiting on the game's own clock (proto/DESIGN.md §6.6), for every Thornwood Edge browser
// check. In headless Chromium the full world draws at 4 to 7 frames a second, so game time runs
// at about half the wall clock or less: a check that sleeps 500 ms of wall time sees much less
// than 500 ms of play. These helpers wait until the GAME has run that long.
//
//   import { gameWait, pageWait } from './proto_wait.mjs';
//   await gameWait(page, 500)          // 0.5 s of game time (time behind a pausing card counts as
//                                      // wall time, so a wait while paused still ends)
//   const wait = pageWait(() => page)  // a drop-in for `wait(ms)` that follows the current page
//
// Before the game exists on the page (no window.__thornwood.loop), it waits on the wall clock.

export async function gameWait(page, ms, { capMs = Math.max(20000, ms * 15) } = {}) {
  if (!page || !(ms > 0)) return;
  try {
    await page.evaluate(
      ({ ms, capMs }) =>
        new Promise((res) => {
          const g = window.__thornwood;
          if (!g || !g.loop) return setTimeout(res, ms);
          const sec = ms / 1000;
          const t0 = g.loop.time;
          const w0 = performance.now();
          let last = w0;
          let pausedMs = 0;
          const tick = () => {
            const now = performance.now();
            if (g.loop.paused) pausedMs += now - last;
            last = now;
            // progress: game time while it runs, wall time while a card holds it
            const done = (g.loop.time - t0) / sec + pausedMs / ms;
            if (done >= 1 - 1e-6 || now - w0 >= capMs) return res();
            setTimeout(tick, 16);
          };
          tick();
        }),
      { ms, capMs },
    );
  } catch {
    // the page navigated or closed while waiting: nothing left to wait for
  }
}

// `wait(ms)` that follows whichever page `current()` returns (null: the wall clock).
export function pageWait(current) {
  return (ms) => {
    const page = current();
    return page ? gameWait(page, ms) : new Promise((r) => setTimeout(r, ms));
  };
}
