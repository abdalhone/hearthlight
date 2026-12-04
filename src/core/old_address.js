// Bringing a game over from the old address (round 16 verify, DESIGN §41.5 and §41.7; scan #20,
// #37).
//
// The browser keeps saves, settings and an API key per address. Antigravity's play.bat (and
// `npm run dev`) served the game at http://localhost:5173; round 16's play.bat serves it at
// http://127.0.0.1:41763, the game's own port, so a key is never readable by another project
// on Vite's common port. The cost: a game played at the old address stays there, and the new
// address opens with no Continue and no key. This brings them over, on the player's word:
//
//   canOfferMove(loc, storage, runtime)  -> true on the game's own address while it has no save
//                                           or no API key of its own (never on claude.ai, never
//                                           elsewhere)
//   moveRequest(win)                     -> opens the old address's move page (move-save.html,
//                                           served there by play.bat's server), which posts
//                                           what that address keeps back to this window only
//   acceptMove(event, storage, {keyOnly}) -> { ok, moved, keyMoved, why }: only from the old
//                                           address; the game's own keys only while no save is
//                                           here; the API key only while none is here (moving
//                                           it to the game's own port is what scan #37 asked)
//
// Nothing is sent anywhere but from one browser tab to another on this computer.

export const GAME_PORT = '41763'; // scripts/serve.mjs GAME_PORT
export const OLD_ORIGIN = 'http://localhost:5173';
export const MOVE_PAGE = `${OLD_ORIGIN}/move-save.html`;
export const MOVE_TYPE = 'hearthlight-move';
const SAVE_KEY = 'hearthlight.save.v1';
const KEY_KEY = 'hearthlight.apikey.v1';
const MAX_BYTES = 12 * 1024 * 1024;

// The game's own keys, the API key left out (it moves on its own terms, below).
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

// play.bat's address exactly: the move page posts to http://127.0.0.1:41763 only, so the game
// opened as localhost:41763 (another address to the browser) would wait for nothing.
export function onGameAddress(loc, runtime = null) {
  if (!loc || runtime?.hostPresent) return false;
  if (loc.protocol !== 'http:' || String(loc.port) !== GAME_PORT) return false;
  return loc.hostname === '127.0.0.1';
}

export function canOfferMove(loc, storage, runtime = null) {
  if (!onGameAddress(loc, runtime)) return false;
  return !get(storage, SAVE_KEY) || !get(storage, KEY_KEY);
}

// What a key from the old address must look like to be taken: one plain token.
export function looksLikeKey(v) {
  return typeof v === 'string' && v.length >= 20 && v.length <= 400 && /^[A-Za-z0-9_-]+$/.test(v);
}

export function moveRequest(win) {
  try {
    return win?.open?.(MOVE_PAGE, 'hearthlight-move', 'width=480,height=360') || null;
  } catch {
    return null;
  }
}

export function acceptMove(event, storage, { keyOnly = false } = {}) {
  if (!event || event.origin !== OLD_ORIGIN) return { ok: false, moved: 0, keyMoved: false, why: 'origin' };
  const d = event.data;
  if (!d || d.type !== MOVE_TYPE || !d.keys || typeof d.keys !== 'object' || Array.isArray(d.keys)) return { ok: false, moved: 0, keyMoved: false, why: 'shape' };
  // The API key (DESIGN §41.7): taken only when this address has none, never over one.
  let keyMoved = false;
  const key = typeof d.apiKey === 'string' ? d.apiKey.trim() : '';
  if (looksLikeKey(key) && !get(storage, KEY_KEY)) {
    try {
      storage.setItem(KEY_KEY, key);
      keyMoved = get(storage, KEY_KEY) === key;
    } catch {
      keyMoved = false;
    }
  }
  const only = (why) => ({ ok: keyMoved, moved: 0, keyMoved, why: keyMoved ? null : why });
  // From Settings, mid-game: the key alone, never a save under a game being played.
  if (keyOnly) return only(looksLikeKey(key) ? 'has_key' : 'no_key');
  if (get(storage, SAVE_KEY)) return only('has_save');
  const items = Object.entries(d.keys).filter(([k, v]) => movableKey(k) && typeof v === 'string');
  if (!items.some(([k]) => k === SAVE_KEY)) return only('no_save');
  let bytes = 0;
  for (const [k, v] of items) bytes += k.length + v.length;
  if (bytes > MAX_BYTES) return only('too_big');
  // The save must be the game's own JSON; anything else is not taken.
  try {
    const s = JSON.parse(items.find(([k]) => k === SAVE_KEY)[1]);
    if (!s || typeof s !== 'object') return only('shape');
  } catch {
    return only('shape');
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
  return { ok: (moved > 0 && !!get(storage, SAVE_KEY)) || keyMoved, moved, keyMoved, why: null };
}
