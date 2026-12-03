// Bringing a game over from the old address (round 16 verify, DESIGN §41.5; scan #20, #37).
//
// The browser keeps saves, settings and an API key per address. Antigravity's play.bat (and
// `npm run dev`) served the game at http://localhost:5173; round 16's play.bat serves it at
// http://127.0.0.1:41763, the game's own port, so a key is never readable by another project
// on Vite's common port. The cost: a game played at the old address stays there, and the new
// address opens with no Continue. This brings it over, once, on the player's word:
//
//   canOfferMove(loc, storage, runtime)  -> true on the game's own address with no save of its
//                                           own (never on claude.ai, never elsewhere)
//   moveRequest(win)                     -> opens the old address's move page (move-save.html,
//                                           served there by play.bat's server), which posts
//                                           what that address keeps back to this window only
//   acceptMove(event, storage)           -> { ok, moved, why }: only from the old address, only
//                                           the game's own keys, never the API key (it stays
//                                           per address, scan #37), never over a save here
//
// Nothing is sent anywhere but from one browser tab to another on this computer.

export const GAME_PORT = '41763'; // scripts/serve.mjs GAME_PORT
export const OLD_ORIGIN = 'http://localhost:5173';
export const MOVE_PAGE = `${OLD_ORIGIN}/move-save.html`;
export const MOVE_TYPE = 'hearthlight-move';
const SAVE_KEY = 'hearthlight.save.v1';
const KEY_KEY = 'hearthlight.apikey.v1';
const MAX_BYTES = 12 * 1024 * 1024;

// The game's own keys, the API key left out.
export function movableKey(k) {
  return typeof k === 'string' && /^hearthlight[.:]/.test(k) && k !== KEY_KEY;
}

function get(storage, k) {
  try {
    return storage?.getItem?.(k) ?? null;
  } catch {
    return null;
  }
}

export function canOfferMove(loc, storage, runtime = null) {
  if (!loc || runtime?.hostPresent) return false;
  if (loc.protocol !== 'http:' || String(loc.port) !== GAME_PORT) return false;
  if (!['127.0.0.1', 'localhost'].includes(loc.hostname)) return false;
  return !get(storage, SAVE_KEY);
}

export function moveRequest(win) {
  try {
    return win?.open?.(MOVE_PAGE, 'hearthlight-move', 'width=480,height=360') || null;
  } catch {
    return null;
  }
}

export function acceptMove(event, storage) {
  if (!event || event.origin !== OLD_ORIGIN) return { ok: false, moved: 0, why: 'origin' };
  const d = event.data;
  if (!d || d.type !== MOVE_TYPE || !d.keys || typeof d.keys !== 'object' || Array.isArray(d.keys)) return { ok: false, moved: 0, why: 'shape' };
  if (get(storage, SAVE_KEY)) return { ok: false, moved: 0, why: 'has_save' };
  const items = Object.entries(d.keys).filter(([k, v]) => movableKey(k) && typeof v === 'string');
  if (!items.some(([k]) => k === SAVE_KEY)) return { ok: false, moved: 0, why: 'no_save' };
  let bytes = 0;
  for (const [k, v] of items) bytes += k.length + v.length;
  if (bytes > MAX_BYTES) return { ok: false, moved: 0, why: 'too_big' };
  // The save must be the game's own JSON; anything else is not taken.
  try {
    const s = JSON.parse(items.find(([k]) => k === SAVE_KEY)[1]);
    if (!s || typeof s !== 'object') return { ok: false, moved: 0, why: 'shape' };
  } catch {
    return { ok: false, moved: 0, why: 'shape' };
  }
  let moved = 0;
  for (const [k, v] of items) {
    try {
      storage.setItem(k, v);
      moved++;
    } catch {
      /* full or blocked: what fits */
    }
  }
  return { ok: moved > 0 && !!get(storage, SAVE_KEY), moved, why: null };
}
