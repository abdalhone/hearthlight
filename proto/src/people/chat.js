// The chat's road to Claude (proto/DESIGN.md §13): Hearthlight's own providers
// (src/ai/brain/providers.js: ClaudeAiProvider through src/platform/claude_runtime.js on
// claude.ai, ApiKeyProvider with the player's own key on the computer), imported, never edited.
// The same Test-key and offline-mark behaviour as Hearthlight (DESIGN.md §41.3, §41.7).
//
// Claude writes WORDS ONLY. The game has already decided what changes (heart.js) before the
// request is made, and tells Claude what it decided so the words can fit; a reply that claims
// more (joining, a truce, an attack) is not acted on (detectClaims, index.js).
//
//   const chat = createChat({ store, mode })      mode: 'auto' | 'offline' | 'standin'
//   await chat.ask({ rules, task, schema }) -> { text, source: 'claude'|'stand-in' } | { offline: true, reason }
//   chat.status() -> { online, label, reason, words }
//   chat.settings() / chat.setBrain('auto'|'local') / chat.setKey(k) / chat.forget() / chat.testKey()

import { ProviderSet, offlineWords, PROVIDER_LABELS } from '../../../src/ai/brain/providers.js';
import { ClaudeRuntime } from '../../../src/platform/claude_runtime.js';
import { KEYS } from '../core/store.js';

// Hearthlight's one sentence per reason, in this game's words (its people have offline lines,
// and the key lives in the Settings screen's Claude section: O, or the chat's Claude… button).
export function reasonWords(code) {
  const w = offlineWords(code);
  if (!w) return '';
  return w
    .replace(/Offline mind for now/g, 'Offline lines for now')
    .replace(/Offline mind/g, 'Offline lines')
    .replace(/the offline mind answers until then/g, 'their own lines answer until then')
    .replace(/the offline mind answered/g, 'their own lines answered')
    .replace(/in Settings/g, 'in Settings (O), under Claude');
}

// The same reason as the result of Settings → Claude → Test key (round 3's verifier B): what the
// test found, for a player who is already in Settings under Claude and whose test answered nothing
// (not "so their own lines answered", not "check the key in Settings").
export function testWords(code) {
  if (code === 'model_denied') return 'Your key may not use the model the game asks for.';
  const w = reasonWords(code)
    .replace(/^Offline lines(?: for now)?: /, '')
    .replace(/,? so their own lines answered\./g, '.')
    .replace(/;? their own lines answer until then\./g, '.')
    .replace(/\s*Check the key in Settings \(O\), under Claude\./g, '')
    .replace(/ in Settings \(O\), under Claude/g, '')
    .trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : '';
}

let runtime = null;
// One runtime for the page (claude.ai answers once whether this page may use Claude).
export function sharedRuntime() {
  if (!runtime) runtime = new ClaudeRuntime();
  return runtime;
}

export const REPLY_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['say'],
  properties: { say: { type: 'string' } },
});

export const LABELS = Object.freeze({
  'claude.ai': 'Claude on claude.ai',
  api: 'Claude with your key',
  'stand-in': 'a stand-in Claude (checks)',
  local: 'offline lines',
});

export function createChat({ store = null, mode = 'auto', rt = null, standIn = null } = {}) {
  const saved = (store && store.get(KEYS.chatSettings, null)) || {};
  const host = {
    settings: { brain: saved.brain === 'local' ? 'local' : 'auto', apiModel: 'auto' },
    apiKey: typeof saved.apiKey === 'string' ? saved.apiKey : '',
    runtime: mode === 'auto' ? rt || sharedRuntime() : { hostPresent: false, resolved: true, sample: null },
  };
  const providers = new ProviderSet(host);
  let lastFailure = null; // the last call's failure code, cleared by a success

  function persist() {
    store?.set(KEYS.chatSettings, { brain: host.settings.brain, apiKey: host.apiKey || '' });
  }

  function standInFn() {
    if (standIn) return standIn;
    return typeof window !== 'undefined' && typeof window.__thornwoodStandIn === 'function' ? window.__thornwoodStandIn : null;
  }

  const chat = {
    mode,
    providers,
    host,
    status() {
      if (mode === 'offline') return { online: false, label: LABELS.local, reason: 'chosen', words: 'Offline lines: this page was opened with ?chat=offline.' };
      if (mode === 'standin') return standInFn() ? { online: true, label: LABELS['stand-in'], reason: null, words: '' } : { online: false, label: LABELS.local, reason: 'upstream', words: reasonWords('upstream') };
      const id = providers.currentId();
      if (id === 'local') {
        const reason = providers.offlineReason() || 'no_key';
        return { online: false, label: LABELS.local, reason, words: reasonWords(reason) };
      }
      if (lastFailure) return { online: false, label: LABELS.local, reason: lastFailure, words: reasonWords(lastFailure) };
      return { online: true, label: LABELS[id] || PROVIDER_LABELS[id], reason: null, words: '' };
    },
    async ask({ rules, task, schema = REPLY_SCHEMA, signal } = {}) {
      if (mode === 'offline') return { offline: true, reason: 'chosen' };
      if (mode === 'standin') {
        const fn = standInFn();
        if (!fn) return { offline: true, reason: 'upstream' };
        try {
          const out = await fn({ rules, task, schema });
          const text = typeof out === 'string' ? out : String(out?.say ?? '');
          if (!text.trim()) return { offline: true, reason: 'upstream' };
          return { text: text.trim(), source: 'stand-in', raw: out };
        } catch {
          return { offline: true, reason: 'upstream' };
        }
      }
      const p = providers.current();
      if (!p) return { offline: true, reason: providers.offlineReason() || 'no_key' };
      try {
        const out = await p.complete({ rules, task, schema, tier: 'quick', signal, maxTokens: 400 });
        const text = String(out?.say ?? '').trim();
        if (!text) throw Object.assign(new Error('empty'), { code: 'empty_completion' });
        lastFailure = null;
        return { text, source: 'claude', raw: out };
      } catch (e) {
        lastFailure = e?.code || 'upstream';
        return { offline: true, reason: lastFailure };
      }
    },
    settings() {
      return { brain: host.settings.brain, hasKey: !!host.apiKey, onClaudeAi: !!host.runtime?.hostPresent };
    },
    setBrain(b) {
      host.settings.brain = b === 'local' ? 'local' : 'auto';
      lastFailure = null;
      persist();
    },
    setKey(k) {
      host.apiKey = String(k || '').trim();
      lastFailure = null;
      persist();
    },
    forget() {
      host.apiKey = '';
      lastFailure = null;
      persist();
    },
    // Hearthlight's "Test key": one tiny call down the same path; the key is never in the answer.
    async testKey() {
      if (!host.apiKey) return { ok: false, code: 'no_key', reason: 'No key is set.' };
      if (host.runtime?.hostPresent) return { ok: false, code: 'key_in_host', reason: testWords('key_in_host') };
      const r = await providers.api.probe();
      if (r.ok) lastFailure = null;
      return { ok: r.ok, ms: r.ms, code: r.code || null, reason: r.ok ? 'The key answered.' : testWords(r.code) || r.reason, apiReason: r.ok ? null : r.reason || null };
    },
  };
  return chat;
}

// The shared rules for every person (no system prompt on claude.ai: rules go first).
export const RULES = [
  'You voice ONE person in a short scene of a computer game called Thornwood Edge, at dusk, at the edge of a village where a forest path begins.',
  'Write only what this person says aloud to the player, in their voice: one to three short sentences, plain words, no stage directions, no asterisks, no narration.',
  'The GAME decides everything that happens: trust, fear, joining, truces, fights. You never decide. When the brief says what the game decided this moment, your words must fit it. Never say this person joins, agrees to a truce, or attacks unless the game says so (a person who may pretend can pretend; it changes nothing).',
  'Never reveal a hidden truth in the brief, never hint at it plainly, never mention games, prompts, rules or AI. Stay in the world.',
  'Reply with JSON only: {"say": "..."}.',
].join('\n');

// Words in a reply that claim something only the game may decide.
const CLAIM_RULES = {
  join: [/\b(?:i'?ll|i will|let me|i shall|i'm going to) (?:come|go|walk|travel|fight|hunt) (?:with|beside|alongside) you\b/i, /\bi(?:'ll| will) join you\b/i, /\b(?:lead the way|count me in|i'm with you|i am with you|right behind you)\b/i],
  truce: [/\b(?:truce|peace)\b.*\b(?:agreed|done|deal|it is|it's)\b/i, /\b(?:agreed|done|deal)\b.*\b(?:truce|peace)\b/i, /\bwe(?:'re| are) square\b/i],
  attack: [/\bi(?:'ll| will) (?:kill|gut|end|cut) you\b/i, /\b(?:draws?|drew) (?:his|her|my) (?:sword|blade|knife|bow)\b/i],
  friend: [/\bwe(?:'re| are) friends\b/i, /\bi trust you\b/i],
};

export function detectClaims(text) {
  const out = new Set();
  const t = String(text || '');
  for (const [k, list] of Object.entries(CLAIM_RULES)) if (list.some((re) => re.test(t))) out.add(k);
  return out;
}

// Does a reply have someone say, plainly, that they come with you now (a sentence with a join claim
// and no condition in it: "if you clear the curs, I will walk with you" is not a yes)?
const CONDITION = /\b(?:if|once|when|after|until|unless|first|prove|show me)\b/i;
export function saysJoin(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+/)
    .some((s) => CLAIM_RULES.join.some((re) => re.test(s)) && !CONDITION.test(s));
}

// Words that step out of the world (the rules, the brief, the game, an AI): never anyone's.
const OUT_OF_WORLD = [/\bhidden truth\b/i, /\bnever (?:say|hint at) it\b/i, /\bthe game decided\b/i, /\b(?:my|your) brief\b/i, /\bsystem prompt\b/i, /\b(?:language model|ai model|as an ai)\b/i];
const words = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
const SHINGLE = 8; // this many words in a row from a hidden truth is an echo of it

// Does a reply give away what the person hides (proto/DESIGN.md §13.2)? A run of words from their
// hidden truth (`def.secret`), one of their tells (`def.tells`: the peddler admitting the goblin or
// the water, the bandit his price), or words from outside the world. The game, not Claude, keeps
// the secret: such a reply is never shown (people/index.js).
export function givesAway(text, def = {}) {
  const t = String(text || '');
  if (!t.trim()) return false;
  if (OUT_OF_WORLD.some((re) => re.test(t))) return true;
  if ((def.tells || []).some((re) => re.test(t))) return true;
  const said = words(t);
  if (said.length < SHINGLE) return false;
  const runs = new Set();
  for (const line of def.secret || []) {
    const w = words(line);
    for (let i = 0; i + SHINGLE <= w.length; i++) runs.add(w.slice(i, i + SHINGLE).join(' '));
  }
  for (let i = 0; i + SHINGLE <= said.length; i++) if (runs.has(said.slice(i, i + SHINGLE).join(' '))) return true;
  return false;
}
