// One call to Claude for the god game, with the truth about who answered (fix round 1, item 10;
// DESIGN §51.10; the author: "I don't think the AI responds to me when I'm talking to them").
//
// What used to lose an answer:
//   - every god call gave up after a fixed 20 s, while a claude.ai quick call is allowed 25 s and a
//     call with the player's own key up to 90 s (it may first ask which models the key can use);
//   - a page still waiting for claude.ai to say whether it may use Claude went offline at once;
//   - a reply that came as text with anything around the JSON failed JSON.parse and was dropped.
// Now: the deadline is the provider's own (plus a little), a "starting" page waits a few seconds
// for claude.ai, JSON is pulled out of text, and every answer says who gave it ('claude' or
// 'offline') and, offline, why (the same words Settings use). Calls are counted per in-game day.
//
//   askClaude(god, { rules, task, schema, kind, tier }) -> { ok, data, by, why, ms }
//   whoAnswered(rec)                                     -> 'Claude' | 'Offline rules (…)'
//   claudeCalls(god)                                     -> { day, calls, byKind }

import { callLimitMs, offlineWords, viaOf, gemmaWhy, modelOf } from '../ai/brain/providers.js';
import { extractJson } from '../ai/brain/claude_brain.js';
import { godNoStranger, scrubText, lyraReplyOk } from './stranger_only.js';

export const START_WAIT_MS = 4000; // how long a page waits for claude.ai to answer "may I"
export const SLACK_MS = 5000;
// After Version 31: the calls the player waits for (their words at the stones, a dream, an order
// to the servant, the raid chat) are tried up to five times on Google, rotating models; each try
// is shown (god.mindTry, the 'mind_try' event, and a notice from the second try on).
export const PLAYER_KINDS = new Set(['shrine', 'dream', 'servant', 'raid_chat']);

function ledger(god) {
  const day = god.game.clock?.day ?? 1;
  if (!god.claudeLedger || god.claudeLedger.day !== day) {
    if (god.claudeLedger) (god.claudeHistory = god.claudeHistory || []).push({ day: god.claudeLedger.day, calls: god.claudeLedger.calls });
    if (god.claudeHistory?.length > 14) god.claudeHistory.shift();
    god.claudeLedger = { day, calls: 0, byKind: {}, failed: 0 };
  }
  return god.claudeLedger;
}

export function claudeCalls(god) {
  return ledger(god);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function providerFor(god) {
  const P = god.game.brain?.providers;
  if (!P) return { provider: null, why: 'no_key' };
  let provider = P.current?.() || null;
  if (!provider && P.offlineReason?.() === 'starting') {
    const until = Date.now() + START_WAIT_MS;
    while (!provider && Date.now() < until && P.offlineReason?.() === 'starting') {
      await sleep(250);
      provider = P.current?.() || null;
    }
  }
  return { provider, why: provider ? null : P.offlineReason?.() || 'no_key' };
}

export async function askClaude(god, { rules, task, schema, kind = 'talk', tier = 'quick' } = {}) {
  const t0 = Date.now();
  // Fix round 4 (§57.3): a call that speaks for Lyra in a god game carries nothing of the stranger,
  // and a reply that does is not used (her own offline words answer instead).
  const forLyra = godNoStranger(god.game) && /\bLyra\b/.test(`${rules || ''} ${task || ''}`);
  if (forLyra) {
    rules = scrubText(god.game, rules);
    task = scrubText(god.game, task);
  }
  // With a provider there now, the call starts at once (no wait in between).
  const now = god.game.brain?.providers?.current?.() || null;
  const { provider, why } = now ? { provider: now, why: null } : await providerFor(god);
  if (!provider) return { ok: false, data: null, by: 'offline', why, ms: 0 };
  const L = ledger(god);
  L.calls++;
  L.byKind[kind] = (L.byKind[kind] || 0) + 1;
  const limit = (provider.id === 'gemma' ? callLimitMs('gemma', tier) + callLimitMs(provider.set?.claudeFallback?.()?.id || 'claude.ai', tier) : callLimitMs(provider.id, tier)) + SLACK_MS; // a chain may ask twice
  const persist = PLAYER_KINDS.has(kind);
  const mark = { kind, model: null, n: 0, of: 0, why: null, at: Date.now() };
  const onTry = persist
    ? (t) => {
        Object.assign(mark, t, { at: Date.now() });
        god.mindTry = mark;
        try {
          god.game.bus?.emit?.('mind_try', { ...mark });
          if (t.n >= 2) god.game.ui?.toast?.(`Google did not take it (${gemmaWhy(t.why)}). Try ${t.n} of ${t.of}: ${t.model}.`, 'info');
        } catch {
          /* a display that failed never stops a try */
        }
      }
    : null;
  let timer = null;
  try {
    let call;
    try {
      call = Promise.resolve(provider.complete({ rules, task, schema, tier, persist, onTry }));
    } catch (err) {
      call = Promise.reject(err);
    }
    const raw = await Promise.race([call, new Promise((_, no) => (timer = setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'timeout' })), limit)))]);
    const data = typeof raw === 'string' ? extractJson(raw) : raw;
    if (forLyra && !lyraReplyOk(god.game, data)) {
      L.failed++;
      return { ok: false, data: null, by: 'offline', why: 'bad_reply', ms: Date.now() - t0 };
    }
    if (!data || typeof data !== 'object') {
      L.failed++;
      return { ok: false, data: null, by: 'offline', why: 'bad_reply', ms: Date.now() - t0 };
    }
    // Fix round 4, item 5: who answered (Gemma, or Claude after Gemma did not).
    const v = viaOf(raw);
    const mo = modelOf(raw);
    return { ok: true, data, by: 'claude', why: null, via: v.via, fell: v.fell, model: mo?.model || null, tries: mo?.tries || null, of: mo?.of || null, ms: Date.now() - t0 };
  } catch (e) {
    L.failed++;
    const why = e?.gemma ? `gemma:${e?.code || 'upstream_error'}` : e?.code || 'upstream';
    const said = String(e?.reason || '').replace(/sk-ant-[A-Za-z0-9_-]{6,}|AIza[0-9A-Za-z_-]{10,}/g, '[key]').trim();
    if (said) REASONS.set(why, said.slice(0, 160));
    return { ok: false, data: null, by: 'offline', why, tries: e?.tries || null, models: e?.models || null, ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
    if (god.mindTry === mark) {
      god.mindTry = null;
      try {
        god.game.bus?.emit?.('mind_try', { ...mark, done: true });
      } catch {
        /* ignore */
      }
    }
  }
}

// While the player waits: "Asking gemma-… · try 2 of 5 (the last one: quota)".
export function tryWords(t) {
  if (!t?.model) return '';
  return `Asking ${t.model} · try ${t.n} of ${t.of}${t.why ? ` (the last one: ${gemmaWhy(t.why)})` : ''}…`;
}

// "Gemma" or "Gemini" from a model's name (the player sees which model answered).
const family = (model) => (/gemma/i.test(model || '') ? 'Gemma' : /gemini/i.test(model || '') ? 'Gemini' : 'Google AI Studio');

// The last reason Claude (or the API) gave in words, by code, this visit: shown after the offline
// words when the code alone cannot say what went wrong ("didn't accept how the game asked").
const REASONS = new Map();
const SAY_REASON = new Set(['invalid_request', 'upstream', 'upstream_error']);

// The mark shown on an answer.
export function whoAnswered(rec) {
  if (!rec) return '';
  if (rec.by === 'claude') {
    if (rec.via === 'gemma') return rec.model ? `${family(rec.model)} answered (${rec.model}${rec.tries > 1 ? `, try ${rec.tries} of ${rec.of}` : ''})` : 'Gemma answered';
    if (rec.fell) return `Gemma did not answer (${gemmaWhy(rec.fell)}${rec.tries > 1 ? `, after ${rec.tries} tries` : ''}), so Claude answered`;
    return 'Claude answered';
  }
  const own = { not_asked: 'a passing thought (Claude is asked only for the bigger moments)', busy: 'too many thoughts at once (the rest wait for Claude)' };
  const w = rec.why ? own[rec.why] || offlineWords(rec.why) : 'a passing thought (Claude is asked only for the bigger moments)';
  if (String(rec.why || '').startsWith('gemma:') && rec.tries > 1) {
    const said = REASONS.get(rec.why);
    return `Offline rules · ${w} Tried ${rec.tries} times (${(rec.models || []).join(', ')})${said ? `; Google said: "${said}"` : ''}.`;
  }
  const said = SAY_REASON.has(rec.why) ? REASONS.get(rec.why) : null;
  return w ? `Offline rules · ${w}${said ? ` (Claude said: ${said})` : ''}` : 'Offline rules';
}
