// Where the world is being watched from (DESIGN §43.1). In the stranger's game it is the
// player; in a god game it is the middle of the god's view, so the creatures the god looks
// at wake, the people it watches are never moved off-screen, and nothing spawns under its eye.

// The god's eye is open: a god game, and the god is not living in a body (step 6, DESIGN §48).
export function godEye(game) {
  return !!game?.god?.active && !game.god.living;
}

export function focusOf(game) {
  if (godEye(game) && game.camera) {
    const c = game.camera;
    return { x: c.x + c.vw / 2, y: c.y + c.vh / 2, focus: true };
  }
  return game?.player || null;
}

// Half the size of what the god sees (world px) plus a margin, or null outside a god game.
export function focusHalf(game, margin = 0) {
  if (!godEye(game) || !game.camera) return null;
  return { hw: game.camera.vw / 2 + margin, hh: game.camera.vh / 2 + margin };
}
