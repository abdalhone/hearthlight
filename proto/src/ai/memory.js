// The goblin's memory of the player (proto/DESIGN.md §12): the only save the test game makes.
// When the goblin flees and escapes (or is spared and slinks off), its opponent model is kept in
// the browser (game.store, key KEYS.goblinMemory); a goblin that spawns later (later in the
// chapter, after "Play again", after a reload) loads it and comes back knowing you. A goblin that
// is finished for good forgets (the memory is removed). Every access goes through game.store,
// which is guarded: without storage the game plays the same, it just forgets.
//
//   loadMemory(store) -> { v, savedAt, escapes, model } | null
//   saveMemory(store, model, { escapes, savedAt }) -> bool
//   forgetMemory(store)

import { KEYS } from '../core/store.js';

export const MEMORY_VERSION = 1;

export function loadMemory(store) {
  const m = store?.get?.(KEYS.goblinMemory, null);
  if (!m || m.v !== MEMORY_VERSION || !m.model || m.model.v !== 1) return null;
  return m;
}

export function saveMemory(store, model, { escapes = 1, savedAt = Date.now() } = {}) {
  if (!store?.set || !model) return false;
  return store.set(KEYS.goblinMemory, { v: MEMORY_VERSION, savedAt, escapes, model: model.toJSON() });
}

export function forgetMemory(store) {
  store?.remove?.(KEYS.goblinMemory);
}
