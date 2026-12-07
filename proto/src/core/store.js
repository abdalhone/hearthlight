// What the test game keeps in the browser (proto/DESIGN.md §12). Two things survive "Play again"
// and a reload: the goblin's memory of the player (FIGHT) and the Ledger's stage (GROWTH: the
// player's own secret system keeps growing across runs); everything else is per run. Every read and write is
// guarded: storage can be missing, full or blocked (a private window, an artifact preview),
// and the game must play the same without it.
//
//   const store = createStore();              // window.localStorage when it works, else memory
//   store.get(KEYS.goblinMemory, null)        // parsed JSON or the fallback
//   store.set(KEYS.goblinMemory, value)       // true when written
//   store.remove(KEYS.goblinMemory)
//
// Keys are namespaced 'thornwood:' so nothing collides with Hearthlight's own saves on the
// same address (both games are served from 127.0.0.1, on different ports, but a dev server
// serves both from one).

export const PREFIX = 'thornwood:';
// The only things the test game saves (DESIGN §12). Nothing else is written: the how-to shows on
// every fresh page, "Play again" (game.restart) skips it within the same page.
export const KEYS = Object.freeze({
  goblinMemory: `${PREFIX}goblin-memory`, // FIGHT: the opponent model of a goblin that fled and lived
  ledger: `${PREFIX}ledger`, // GROWTH: the Ledger's stage and its way to the next ({ v, stage, meter, outadapts, savedAt }), never its clocks
  // Not a save: how the player wants the chat to reach Claude (PEOPLE: their own key, the
  // choice of offline). Kept like Hearthlight's settings, on this address only.
  chatSettings: `${PREFIX}chat-settings`,
});

function memoryBackend() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}

export function createStore(backend) {
  let b = backend;
  if (!b) {
    try {
      b = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
      if (b) {
        const probe = `${PREFIX}probe`;
        b.setItem(probe, '1');
        b.removeItem(probe);
      }
    } catch {
      b = null;
    }
  }
  const persistent = !!b;
  if (!b) b = memoryBackend();
  return {
    persistent,
    get(key, fallback = null) {
      try {
        const raw = b.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        b.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        b.removeItem(key);
      } catch {
        /* nothing kept is fine */
      }
    },
  };
}
