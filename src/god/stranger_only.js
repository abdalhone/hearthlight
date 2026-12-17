// Fix round 1, item 21 (DESIGN §51.21; the author: "somebody wished me a happy birthday … and
// Lyra sent a message into my house"). In a god game there is no stranger: nothing in the world is
// addressed to the player as a person, a house or a friend. Every notice goes through ui.toast;
// this says which ones belong only to the stranger's story and are dropped in a god game (while the
// god wears a body, the body's own life may speak to it again).
//
//   strangerOnly(game, text, kind, opts) -> true when the notice must not show
//   STRANGER_KEYS / STRANGER_TEXT          what is recognised

export const STRANGER_KEYS = [/^birthday:player$/, /^lyra-letter$/, /^commit:/, /^lyra/, /^companion/, /^party/, /^hearthwatch/, /^quest/, /^mission/, /^lesson/, /^boss:/, /^birthday:/, /^deed:/, /^search:/, /^missing:/];
export const STRANGER_KINDS = new Set(['lyra', 'quest', 'mission', 'companion']);
// Words that only make sense said to the stranger as a person: their birthday, their house, their
// room, a letter or a promise to them, Lyra speaking to them.
export const STRANGER_TEXT = /\b(your birthday|happy birthday|left you a letter|gives you a letter|your (house|home|room|cottage|door|bag)|at the wayhouse|lyra (says|asks|tells you|wants you|left you|is waiting for you)|kept their word|didn'?t keep their word|promised you|for the stranger|the stranger's|cry for help|shouting for help|cries out|is searching for|is missing|turned up safe|a birthday|birthday today)\b/i;

export function strangerOnly(game, text, kind, opts) {
  if (!game?.god?.active || game.god.living) return false;
  if (opts?.god) return false; // the god's own notices say so
  const key = String(opts?.key || '');
  if (key && STRANGER_KEYS.some((r) => r.test(key))) return true;
  if (STRANGER_KINDS.has(kind)) return true;
  return STRANGER_TEXT.test(String(text || ''));
}
