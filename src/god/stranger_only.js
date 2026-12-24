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

// ---------------------------------------------------------------- Lyra in the god game (fix round 4)
//
// Fix round 4, item 3 (DESIGN §57.3; the author: "Lyra still talks about me" as the stranger, "little
// lamp"). In a god game (and not while the god wears a body) no line, thought, diary entry, memory,
// chat reply, epitaph or Claude prompt of Lyra's may speak of or to the stranger, use the stranger's
// name or carry any trace of that story. She knows the god only as the voice at the stones, if she
// has met it. Her mind's sources are gated where they write (mind.addThought, addDiary, memory.add,
// behavior.say, chat.addMessage), her soul's stranger memories are let go at the god's begin
// (scrubLyra), and every prompt of hers is scrubbed sentence by sentence (scrubPrompt) with a note on
// the world she lives in (LYRA_GOD_NOTE). The stranger's own game keeps every line.
//
//   godNoStranger(game)                 a god game, the god not in a body
//   strangerRe(game, { prompt })        the words (and the stranger's name; in a prompt, "player" too)
//   lyraStrangerWord(game, text)        true when Lyra must not say / keep this here
//   scrubText(game, text, opts)         the text without the sentences that carry one
//   scrubPrompt(game, { rules, task })  a prompt of Lyra's for the god game
//   lyraReplyOk(game, out)              a reply that carries none of it
//   scrubLyra(game)                     let go of what she holds of that story (begin, load)

export function godNoStranger(game) {
  return !!game?.god?.active && !game.god.living;
}

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const STRANGER_CORE = String.raw`stranger|strangers|little lamp|long sleep|keepers? of the song|the wayhouse|wayhouse|carried (?:you|them|him|her) down|off the hollowcrown|in their sleep|hearthwatch stipend|the traveler|the traveller`;

export function strangerRe(game, { prompt = false } = {}) {
  const raw = game?.settings?.playerName;
  const name = raw && !/^(traveler|traveller|lyra)$/i.test(raw) && raw.length >= 2 ? `|${esc(raw)}` : '';
  return new RegExp(String.raw`\b(?:${STRANGER_CORE}${name}${prompt ? '|player|players' : ''})\b`, 'i');
}

export function lyraStrangerWord(game, text) {
  if (!godNoStranger(game) || !text) return false;
  return strangerRe(game).test(String(text));
}

export function scrubText(game, text, opts = {}) {
  if (!text) return text;
  const re = strangerRe(game, opts);
  return String(text)
    .split('\n')
    .map((line) => {
      if (!re.test(line)) return line;
      if (/^\s*#/.test(line)) return null; // a heading about the stranger: its section's lines go by their own words
      const kept = line.split(/(?<=[.!?;])\s+/).filter((s) => !re.test(s));
      return kept.length ? kept.join(' ') : null;
    })
    .filter((l) => l !== null)
    .join('\n');
}

export function lyraHasMet(game) {
  const G = game?.god;
  if (!G) return false;
  return (G.faith?.peek?.('lyra')?.faith || 0) > 0 || (G.talks || []).some((t) => t.id === 'lyra') || !!G.dreams?.of?.('lyra');
}

export function lyraGodNote(game) {
  const met = lyraHasMet(game);
  return `\n# The world as it is now\nNobody travels with you, and there is no one you carried down from the mountain or sat watch over: you live your own life in Hearthvale, among the people you grew up with. Never speak of anyone like that.${met ? ' Something old answers at the broken stones in Whisperwood: a voice in the stones. That is all you know of it, and you call it the voice at the stones.' : ' You know nothing of any power at the old stones in Whisperwood.'}`;
}

export function scrubPrompt(game, { rules = '', task = '' } = {}) {
  if (!godNoStranger(game)) return { rules, task };
  return { rules: `${scrubText(game, rules, { prompt: true })}${lyraGodNote(game)}`, task: scrubText(game, task, { prompt: true }) };
}

export function lyraReplyOk(game, out) {
  if (!godNoStranger(game) || out == null) return true;
  let s = '';
  try {
    s = typeof out === 'string' ? out : JSON.stringify(out);
  } catch {
    return true;
  }
  return !strangerRe(game).test(s);
}

export function scrubLyra(game) {
  if (!godNoStranger(game)) return 0;
  const L = game.entities?.get?.('lyra') || game.companion;
  const m = L?.mind;
  if (!m) return 0;
  let n = 0;
  const bad = (x) => lyraStrangerWord(game, typeof x === 'string' ? x : x?.text || x?.gist || x?.summary || '');
  try {
    for (const x of [...(m.memory?.all?.() || [])]) if (bad(x) || lyraStrangerWord(game, x.gist || '')) {
      m.memory.remove(x.id);
      n++;
    }
  } catch {
    /* her memory as it is */
  }
  for (const k of ['diary', 'thoughts']) {
    if (!Array.isArray(m[k])) continue;
    const before = m[k].length;
    m[k] = m[k].filter((x) => !bad(x));
    n += before - m[k].length;
  }
  try {
    const K = m.knowledgeStore || m.knowledge;
    const list = K?.facts || K?.list || null;
    if (Array.isArray(list)) for (let i = list.length - 1; i >= 0; i--) if (bad(list[i])) {
      list.splice(i, 1);
      n++;
    }
  } catch {
    /* what she knows as it is */
  }
  return n;
}

// A call of Lyra's in a god game carries nothing of the stranger, and a reply that does is not used
// (the offline mind answers instead). The stranger's game is unchanged.
export function lyraComplete(g, provider, args) {
  if (!godNoStranger(g)) return provider.complete(args);
  const sc = scrubPrompt(g, { rules: args.rules, task: args.task });
  return Promise.resolve(provider.complete({ ...args, rules: sc.rules, task: sc.task })).then((out) => {
    if (!lyraReplyOk(g, out)) throw new Error('a reply about the stranger in a god game');
    return out;
  });
}
