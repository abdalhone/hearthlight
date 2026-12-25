// The two ways Lyra's mind can reach Claude, behind one interface:
//
//   provider.complete({ rules, task, schema, tier, signal }) -> parsed JSON (any shape)
//   provider.available() -> bool
//
// Every failure becomes a BrainError with a stable `code`, so the brain decides what
// to do from the code alone (DESIGN §13). Neither provider retries by itself (the one
// exception: a key's request the API refuses as malformed is asked once more, plainly), and
// no call waits longer than its limit (callLimitMs, DESIGN §41.3 and §41.7): then it fails
// as 'timeout' and the offline mind answers.

import { DEFAULT_SETTINGS, AUTO_MODEL } from '../../core/settings.js';
import { extractJson } from './claude_brain.js';

// The library a key's calls use (DESIGN §41.7). This is the version Antigravity's build
// loaded, the one the author's own browser has run with a real key: it loads from the CDN
// and sends the key in the x-api-key header. Version 12 and Version 13 loaded a newer
// release, which sends the key as an Authorization header and was never run in a browser
// with a real key; with it, the author's key did not work. The request itself stays round
// 16's (scan #6): structured output through output_config.format, never a forced tool.
export const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@0.39.0/+esm';
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
// How long a call may take before the offline mind answers (scan #27, DESIGN §41.7). The
// quick claude.ai tier answers in a second or two; its deeper tier, and a key's model, think
// before they write, which on the game's long prompt can take most of a minute.
export const CALL_LIMIT_MS = 25000; // claude.ai, quick replies
export const DEEP_CALL_LIMIT_MS = 90000; // claude.ai, deeper thought
export const KEY_CALL_LIMIT_MS = 90000; // your own key (with the SDK's own retries inside it)
export const KEY_MIN_TOKENS = 4096; // a key's calls never cap the answer below this
// Google AI Studio (the author, after Version 31: "if it does not get accepted by the server
// immediately, try it 1, 2, 3 … or 5 times before you respond to me"): one try may take up to
// GOOGLE_TRY_MS (fast) or GOOGLE_DEEP_TRY_MS (deep); all the tries of one call together at most
// GOOGLE_CALL_LIMIT_MS / GOOGLE_DEEP_LIMIT_MS.
export const GOOGLE_TRY_MS = 30000;
export const GOOGLE_DEEP_TRY_MS = 50000;
export const GOOGLE_CALL_LIMIT_MS = 75000;
export const GOOGLE_DEEP_LIMIT_MS = 150000;
export const GOOGLE_TRIES = 5; // what the player asked for: five tries before the game answers
export const GOOGLE_AT_ONCE = 2; // the player's own words: every try is this many calls at once, the first good one answers
export const GOOGLE_BACKGROUND_TRIES = 2; // a thought nobody asked for: two models, no waiting
export const GOOGLE_BACKGROUND_AT_ONCE = 2; // thoughts nobody asked for, at once (the quota is the player's)
export function callLimitMs(providerId, tier = 'quick') {
  if (providerId === 'api') return KEY_CALL_LIMIT_MS;
  if (providerId === 'gemma') return tier === 'default' || tier === 'complex' ? GOOGLE_DEEP_LIMIT_MS : GOOGLE_CALL_LIMIT_MS;
  return tier === 'default' || tier === 'complex' ? DEEP_CALL_LIMIT_MS : CALL_LIMIT_MS;
}

export const PROVIDER_LABELS = {
  'claude.ai': 'Claude (claude.ai)',
  api: 'Claude (your API key)',
  gemma: 'Gemma (Google AI Studio, your key)',
  local: "Lyra's own instincts (offline)",
};

// sample codes that mean "this view can never use Claude": hide it for the visit.
export const PERMANENT_CODES = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'not_available']);

export class BrainError extends Error {
  constructor(code, message = '', { text = null, status = null, reason = null } = {}) {
    super(message || code);
    this.name = 'BrainError';
    this.code = code || 'upstream_error';
    this.text = text;
    this.status = status;
    this.reason = reason; // the API's own one-line reason, scrubbed (Settings' "Test key")
  }

  get permanent() {
    return PERMANENT_CODES.has(this.code);
  }
}

const KNOWN_SAMPLE_CODES = new Set([
  'invalid_request', 'prompt_too_large', 'images_unavailable', 'tools_unavailable', 'image_rejected', 'cancelled', 'not_granted',
  'session_expired', 'sampling_disabled', 'not_declared', 'rate_limited', 'refused', 'empty_completion', 'invalid_json',
  'upstream_error', 'capability_disabled', 'capability_removed', 'transform_error', 'queue_overflow',
]);

// A rejected sample call is a plain {code, message, text?} object, never an Error.
export function toBrainError(e) {
  if (e instanceof BrainError) return e;
  const code = e && typeof e === 'object' && typeof e.code === 'string' ? e.code : null;
  const msg = (e && e.message) || String(e || 'unknown error');
  const text = typeof e?.text === 'string' ? e.text : null;
  // The viewer's own claude.ai usage limit is its own reason, not "busy" (it lasts until it resets).
  if (code === 'rate_limited' && e?.reason === 'usage_limit') return new BrainError('usage_limit', msg, { text });
  const known = code && KNOWN_SAMPLE_CODES.has(code) ? code : 'upstream_error';
  return new BrainError(known, msg, { text, reason: code === 'invalid_request' || known === 'upstream_error' ? String(msg).slice(0, 160) : null });
}

// Run fn(signal) for at most `ms`: past it the call is aborted and fails as 'timeout'.
// An outer signal that aborts first fails it as 'cancelled'. Nothing is ever retried.
export function withDeadline(outer, ms, fn) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  let onOuter = null;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try {
        ctrl?.abort?.();
      } catch {
        /* ignore */
      }
      reject(new BrainError('timeout', `no answer within ${Math.round(ms / 1000)} seconds`));
    }, ms);
    if (outer) {
      onOuter = () => {
        try {
          ctrl?.abort?.();
        } catch {
          /* ignore */
        }
        reject(new BrainError('cancelled', 'cancelled'));
      };
      if (outer.aborted) onOuter();
      else outer.addEventListener?.('abort', onOuter, { once: true });
    }
  });
  const run = Promise.resolve().then(() => fn(ctrl?.signal || outer || undefined));
  run.catch(() => {}); // a late failure after the deadline is nobody's business
  return Promise.race([run, limit]).finally(() => {
    clearTimeout(timer);
    if (outer && onOuter) outer.removeEventListener?.('abort', onOuter);
  });
}

// ------------------------------------------------------------- claude.ai

// Does the prompt already name every required key of the reply in quotes (Lyra's rules carry
// their own JSON example)? Then it is left as it is.
export function namesKeys(prompt, schema) {
  const req = Array.isArray(schema?.required) ? schema.required : [];
  return req.length > 0 && req.every((k) => String(prompt).includes(`"${k}"`));
}

// The reply's shape in one line for a prompt: "Reply with only one JSON object matching this JSON
// Schema (use exactly these key names): {...}". null when there is no schema.
export function schemaLine(schema) {
  if (!schema || typeof schema !== 'object') return null;
  let text = '';
  try {
    text = JSON.stringify(schema);
  } catch {
    return null;
  }
  if (!text || text === '{}') return null;
  const kind = schema.type === 'array' ? 'array' : 'object';
  return `Reply with only one JSON ${kind}, nothing before or after it, matching this JSON Schema (use exactly these key names, and fill every required one): ${text}`;
}

export class ClaudeAiProvider {
  constructor(runtime) {
    this.runtime = runtime;
    this.id = 'claude.ai';
    this.label = PROVIDER_LABELS['claude.ai'];
    this.disabled = false;
    this.toolsOff = false; // the view rejected page tools once: plain calls from now on
    this._limits = undefined; // sample.limits() result, resolved once per view
    this._limitsFor = null;
  }

  available() {
    return !this.disabled && !!this.runtime?.sample;
  }

  // Can this view run page tools (DESIGN §17.3)? Cheap and local; asks the viewer nothing.
  async toolLimit() {
    const sample = this.runtime?.sample;
    if (!sample || this.toolsOff || typeof sample.limits !== 'function') return 0;
    if (this._limitsFor !== sample) {
      this._limitsFor = sample;
      this._limits = undefined;
    }
    if (this._limits === undefined) {
      try {
        this._limits = (await sample.limits()) || null;
      } catch {
        this._limits = null;
      }
    }
    const t = this._limits?.tools;
    if (!t) return 0;
    return Number.isFinite(t.maxCount) ? Math.max(0, t.maxCount) : 3;
  }

  // No system prompt on claude.ai: the stable rules go first in the one prompt string.
  // tools: SampleTool[] (read-only page functions) or null.
  // claude.ai enforces no schema: the shape the game needs is said in the prompt itself (the
  // keys and their types), or Claude names the keys its own way and the reply cannot be used.
  async complete({ rules, task, schema = null, tier = 'quick', signal, tools = null } = {}) {
    const sample = this.runtime?.sample;
    if (!sample) throw new BrainError('not_available', 'sample capability is not available');
    const base = `${rules}\n\n${task}`;
    const shape = namesKeys(base, schema) ? null : schemaLine(schema);
    const prompt = shape ? `${base}\n\n${shape}` : base;
    const options = { modelTier: tier === 'default' || tier === 'complex' ? tier : 'quick', cache: false };
    const withTools = Array.isArray(tools) && tools.length && !this.toolsOff;
    if (withTools) options.tools = tools;
    // Past the tier's limit (scan #27, DESIGN §41.7), her offline mind answers.
    return withDeadline(signal, callLimitMs(this.id, options.modelTier), (sig) => {
      if (sig) options.signal = sig;
      return this._complete(sample, prompt, options, withTools);
    });
  }

  async _complete(sample, prompt, options, withTools) {
    try {
      return await this._call(sample, prompt, options);
    } catch (e) {
      const err = toBrainError(e);
      if (err.code === 'tools_unavailable' && withTools) {
        // Hide the tools for this view and answer this one message without them (once).
        this.toolsOff = true;
        delete options.tools;
        try {
          return await this._call(sample, prompt, options);
        } catch (e2) {
          const err2 = toBrainError(e2);
          if (err2.permanent) this.disable();
          throw err2;
        }
      }
      if (err.permanent) this.disable();
      throw err;
    }
  }

  async _call(sample, prompt, options) {
    if (typeof sample.json === 'function') return await sample.json(prompt, options);
    const res = await sample(prompt, options);
    const data = extractJson(res?.text);
    if (data == null) throw new BrainError('invalid_json', 'reply was not JSON', { text: res?.text ?? '' });
    return data;
  }

  disable() {
    if (this.disabled) return;
    this.disabled = true;
    try {
      this.runtime?.disable?.('sample');
    } catch {
      /* ignore */
    }
  }
}

// --------------------------------------------------------------- API key

// Never let the key appear in anything we log or show.
export function scrub(text, key) {
  let s = String(text ?? '');
  if (key && key.length > 6) s = s.split(key).join('[key]');
  return scrubKeys(s);
}

// Every key the game knows the shape of: a Claude key (sk-ant-…) and a Google key (AIza…).
export const KEY_RE = /sk-ant-[A-Za-z0-9_-]{6,}|AIza[0-9A-Za-z_-]{10,}/g;
export function scrubKeys(text) {
  return String(text ?? '').replace(KEY_RE, '[key]');
}

// The API's own one-line reason, never its raw JSON (the SDK's message is "400 {json}").
export function apiReason(e) {
  const inner = e?.error?.error?.message ?? e?.error?.message;
  if (typeof inner === 'string' && inner.trim()) return inner.trim().slice(0, 160);
  const m = String(e?.message || '').replace(/^\d{3}\s+/, '');
  if (!m || /^[{[]/.test(m.trim())) {
    const j = extractJson(m);
    const t = j?.error?.message ?? j?.message;
    return typeof t === 'string' ? t.slice(0, 160) : '';
  }
  return m.slice(0, 160);
}

// 'auth' (the key itself), 'model_denied' (this key may not use this model: a 403, or a
// 404 naming the model; the key stays usable), 'invalid_request' (how the game asked),
// 'rate_limited', 'connection', 'timeout', 'cancelled', 'upstream_error'.
export function classifyApiError(e, SDK, key = '') {
  if (e instanceof BrainError) return e;
  const out = classifyRaw(e, SDK, key);
  out.reason = scrub(apiReason(e), key) || null;
  return out;
}

// A 400 that is about the account's money, not the request: no credit left, or a spend or usage
// limit the account set (the API's words: "credit balance is too low", "reached your specified API
// usage limits", "regain access on …").
export const NO_CREDIT_RE = /credit balance|purchase credits|plans\s*&\s*billing|usage limits?|spend(ing)? limits?|regain access|billing/i;

function classifyRaw(e, SDK, key) {
  const is = (cls) => typeof cls === 'function' && e instanceof cls;
  const status = Number.isFinite(e?.status) ? e.status : null;
  const reason = scrub(apiReason(e), key);
  const msg = reason || scrub(String(e?.message || e), key).slice(0, 160);
  if (is(SDK?.APIConnectionTimeoutError) || e?.name === 'APIConnectionTimeoutError') return new BrainError('timeout', 'no answer in time', { status });
  if (e?.name === 'AbortError' || is(SDK?.APIUserAbortError)) return new BrainError('cancelled', msg, { status });
  if (is(SDK?.AuthenticationError) || status === 401) return new BrainError('auth', 'The API key was rejected.', { status });
  if (is(SDK?.PermissionDeniedError) || status === 403) return new BrainError('model_denied', msg || 'This key is not allowed to use that model.', { status });
  if (is(SDK?.RateLimitError) || status === 429) return new BrainError('rate_limited', msg, { status });
  if (is(SDK?.APIConnectionError) || (!status && /fetch|network|connect|timed? ?out/i.test(msg))) return new BrainError('connection', msg, { status });
  if (is(SDK?.NotFoundError) || status === 404) return /\bmodel\b/i.test(msg) || !msg ? new BrainError('model_denied', msg || 'That model was not found for this key.', { status }) : new BrainError('invalid_request', msg, { status });
  // An account with no credit left answers every request with a 400 (DESIGN §41.7): its own
  // code and words, so the player is told the real reason, and the request is not asked again.
  if ((is(SDK?.BadRequestError) || status === 400) && NO_CREDIT_RE.test(msg)) return new BrainError('no_credit', msg, { status });
  if (is(SDK?.BadRequestError) || status === 400) return new BrainError('invalid_request', msg, { status });
  if (is(SDK?.APIError) || status) return new BrainError('upstream_error', msg, { status });
  return new BrainError('upstream_error', msg, { status });
}

// esbuild leaves import() of a variable alone, so the SDK is fetched at run time only.
function defaultLoadSdk(url) {
  return import(/* @vite-ignore */ url);
}

// The model the player typed, or null for automatic (empty, 'auto', or never set).
export function typedModel(v) {
  const s = String(v ?? '').trim();
  return s && s.toLowerCase() !== AUTO_MODEL ? s : null;
}

// Automatic choice keeps to the family of the pre-existing default: everything before the
// default's first digit, worked out here at run time, so no model name is written anywhere.
export function modelFamily(seed = DEFAULT_SETTINGS.apiModel) {
  return (/^[^0-9]*/.exec(String(seed || '')) || [''])[0];
}

// What a model entry from the Models API says it can take (null fields: not said).
export function capsOf(m) {
  if (!m || typeof m !== 'object') return null;
  const c = m.capabilities && typeof m.capabilities === 'object' ? m.capabilities : null;
  const leaf = (x) => (x && typeof x === 'object' && typeof x.supported === 'boolean' ? x.supported : null);
  return {
    structured: c ? leaf(c.structured_outputs) : null,
    effortLow: c ? leaf(c.effort?.low) === true : false,
    fallbacks: Array.isArray(m.allowed_fallback_models) && m.allowed_fallback_models.length > 0,
  };
}

// Newest first (the Models API lists the most recent first): the first of the family the
// key has not been refused, or null.
export function pickAutoModel(models, { family = modelFamily(), skip = new Set() } = {}) {
  for (const m of Array.isArray(models) ? models : []) {
    const id = typeof m?.id === 'string' ? m.id : '';
    if (id && family && id.startsWith(family) && !skip.has(id)) return m;
  }
  return null;
}

// The one request shape (round 16, scan #6 and #38): what every current model accepts -
// the model, max_tokens, the rules as a cached system block and one user turn - plus only
// what the Models API says this model takes: structured output (output_config.format, a
// JSON schema; sent unless the model says it cannot), low effort, server-side fallbacks.
// Never sampling or thinking settings. The one exception (DESIGN §41.7): the game's default
// model is asked the way Antigravity's build asked it, the one way the author's own key has
// answered: the rules as a plain system string and the reply forced through one tool.
export function requestBody({ model, rules, task, schema = null, maxTokens = 2048, caps = null, shape = 'schema' }) {
  if (shape === 'tool') {
    return {
      model,
      max_tokens: maxTokens,
      system: String(rules ?? ''),
      messages: [{ role: 'user', content: String(task ?? '') }],
      tools: [{ name: 'reply', description: 'Structured reply', input_schema: schema || { type: 'object' } }],
      tool_choice: { type: 'tool', name: 'reply' },
    };
  }
  const body = {
    model,
    max_tokens: maxTokens,
    system: [{ type: 'text', text: String(rules ?? ''), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: String(task ?? '') }],
  };
  const oc = {};
  if (schema && caps?.structured !== false) oc.format = { type: 'json_schema', schema };
  if (caps?.effortLow) oc.effort = 'low';
  if (Object.keys(oc).length) body.output_config = oc;
  if (caps?.fallbacks) {
    body.betas = [FALLBACK_BETA];
    body.fallbacks = 'default';
  }
  return body;
}

// The same request with nothing but the model, the rules and the message: no structured
// output, no effort, no beta, no tool. null when the request was plain already.
export function plainBody(body) {
  if (!body || (!body.output_config && !body.betas && !body.fallbacks && !body.tools && !body.tool_choice)) return null;
  const { output_config: _oc, betas: _b, fallbacks: _f, tools: _t, tool_choice: _tc, ...rest } = body;
  return rest;
}

// The game's default model (the pre-existing default string, the one Antigravity's build asked),
// by its alias or the dated id the Models API lists for it.
export function isDefaultModel(id, seed = DEFAULT_SETTINGS.apiModel) {
  const s = String(seed || '');
  const v = String(id || '');
  return !!s && (v === s || (v.startsWith(`${s}-`) && /^\d{8}$/.test(v.slice(s.length + 1))));
}

// A reply's JSON: the text block (thinking and fallback blocks may come first).
export function replyJson(resp) {
  if (resp?.stop_reason === 'refusal') throw new BrainError('refused', 'declined');
  // Asked through the reply tool: its input is the JSON already.
  const tool = Array.isArray(resp?.content) ? resp.content.find((b) => b && b.type === 'tool_use' && b.name === 'reply') : null;
  if (tool && tool.input && typeof tool.input === 'object') return tool.input;
  const block = Array.isArray(resp?.content) ? resp.content.find((b) => b && b.type === 'text' && typeof b.text === 'string' && b.text.trim()) : null;
  const text = block?.text ?? '';
  if (!text.trim()) throw new BrainError('empty_completion', 'no text in reply');
  try {
    return JSON.parse(text);
  } catch {
    const data = extractJson(text);
    if (data != null) return data;
    throw new BrainError('invalid_json', 'reply was not JSON', { text });
  }
}

export class ApiKeyProvider {
  constructor(game, { loadSdk = defaultLoadSdk } = {}) {
    this.game = game;
    this.id = 'api';
    this.label = PROVIDER_LABELS.api;
    this.loadSdk = loadSdk;
    this._sdkPromise = null;
    this._sdk = null;
    this._client = null;
    this._clientKey = null;
    this.rejectedKey = null; // a key the API refused (401); unusable until it changes
    this.deniedModel = null; // { key, model }: a typed model this key may not use, until either changes
    this.skipModels = new Set(); // automatic: models this key was refused, skipped from now on
    this._auto = null; // { key, id, caps }: the automatic choice, kept for the session
    this._models = null; // { key, list } from the Models API, once per key and session
    this._autoSpent = null; // a key for which every model of the family was refused
  }

  key() {
    return String(this.game?.apiKey || '').trim();
  }

  available() {
    const k = this.key();
    if (!k || k === this.rejectedKey) return false;
    // A claude.ai-hosted page has no outbound network.
    if (this.game?.runtime?.hostPresent) return false;
    const typed = typedModel(this.game?.settings?.apiModel);
    // A refused model blocks only itself: another model (or a new key) clears it (scan #28).
    if (typed && this.deniedModel && this.deniedModel.key === k && this.deniedModel.model === typed) return false;
    if (!typed && this._autoSpent === k) return false;
    return true;
  }

  // Why this key cannot answer now, or null: 'no_key', 'key_rejected', 'model_denied'.
  blockedReason() {
    const k = this.key();
    if (!k) return 'no_key';
    if (k === this.rejectedKey) return 'key_rejected';
    const typed = typedModel(this.game?.settings?.apiModel);
    if (typed && this.deniedModel?.key === k && this.deniedModel.model === typed) return 'model_denied';
    if (!typed && this._autoSpent === k) return 'model_denied';
    return null;
  }

  // Page tools are a claude.ai capability; this path sends the pre-selected context only.
  async toolLimit() {
    return 0;
  }

  // The model in use: the typed one, else the automatic choice once made, else the seed.
  model() {
    const typed = typedModel(this.game?.settings?.apiModel);
    if (typed) return typed;
    if (this._auto && this._auto.key === this.key()) return this._auto.id;
    return DEFAULT_SETTINGS.apiModel;
  }

  isAuto() {
    return !typedModel(this.game?.settings?.apiModel);
  }

  // -> { Anthropic, errors } with the SDK's typed error classes (static on the class
  // in current releases, named exports in others).
  async sdk() {
    if (this._sdk) return this._sdk;
    if (!this._sdkPromise) {
      const url = SDK_URL;
      this._sdkPromise = Promise.resolve()
        .then(() => this.loadSdk(url))
        .catch((err) => {
          this._sdkPromise = null;
          throw new BrainError('connection', `Could not load the Claude library (${scrub(err?.message || err)})`);
        });
    }
    const mod = await this._sdkPromise;
    const Anthropic = typeof mod?.default === 'function' ? mod.default : typeof mod?.Anthropic === 'function' ? mod.Anthropic : typeof mod === 'function' ? mod : null;
    if (!Anthropic) {
      this._sdkPromise = null;
      throw new BrainError('connection', 'The Claude library did not load correctly.');
    }
    const errors = {};
    for (const n of ['APIError', 'APIUserAbortError', 'APIConnectionError', 'APIConnectionTimeoutError', 'AuthenticationError', 'PermissionDeniedError', 'RateLimitError', 'NotFoundError', 'BadRequestError']) {
      errors[n] = Anthropic[n] || mod?.[n] || null;
    }
    this._sdk = { Anthropic, errors };
    return this._sdk;
  }

  async client() {
    const key = this.key();
    if (!key) throw new BrainError('auth', 'No API key is set.');
    const { Anthropic, errors } = await this.sdk();
    if (!this._client || this._clientKey !== key) {
      // The SDK's own two retries for a busy or overloaded moment, as Antigravity's build had
      // (DESIGN §41.7), all inside the call's one limit: past it the offline mind answers.
      this._client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: KEY_CALL_LIMIT_MS });
      this._clientKey = key;
      this._models = null;
      this._auto = null;
      this.skipModels = new Set();
    }
    return { client: this._client, SDK: errors };
  }

  // The Models API's first page (newest first), once per key and session. Listed with the
  // fallback beta first, which shows each model's allowed fallbacks; an account without
  // that beta gets the plain list. null when the list cannot be read.
  async models(client, signal) {
    const key = this.key();
    if (this._models && this._models.key === key) return this._models.list;
    const read = async (headers) => {
      const page = await client.models.list({ limit: 100 }, { signal, ...(headers ? { headers } : {}) });
      return Array.isArray(page?.data) ? page.data : Array.isArray(page) ? page : [];
    };
    // Kept for the session: a list, or a lasting refusal of it. A slow or busy moment is
    // not kept: the list is asked for again with the next call.
    const lasting = (e) => [400, 403, 404].includes(Number(e?.status));
    let list = null;
    try {
      list = await read({ 'anthropic-beta': FALLBACK_BETA });
    } catch (e) {
      if (Number(e?.status) === 401) throw e;
      if (Number(e?.status) !== 400) {
        if (!lasting(e)) return null;
      } else {
        try {
          list = await read(null);
        } catch (e2) {
          if (Number(e2?.status) === 401) throw e2;
          if (!lasting(e2)) return null;
        }
      }
    }
    this._models = { key, list };
    return list;
  }

  // -> { id, auto, caps }
  async choose(client, signal) {
    const key = this.key();
    const typed = typedModel(this.game?.settings?.apiModel);
    let list = null;
    try {
      list = await this.models(client, signal);
    } catch (e) {
      if (Number(e?.status) === 401) throw e;
      list = null;
    }
    if (typed) return { id: typed, auto: false, caps: capsOf((list || []).find((m) => m?.id === typed)) };
    if (this._auto && this._auto.key === key) return { id: this._auto.id, auto: true, caps: this._auto.caps };
    // Automatic (DESIGN §41.7): the default model first, the one Antigravity's build asked and
    // the author's key answered; only when this key may not use it (refused, or not listed for
    // it) the newest of its family.
    const seed = DEFAULT_SETTINGS.apiModel;
    if (!this.skipModels.has(seed)) {
      const listed = (list || []).find((m) => isDefaultModel(m?.id, seed));
      if (!list || listed) {
        this._auto = { key, id: seed, caps: capsOf(listed) };
        return { id: seed, auto: true, caps: this._auto.caps };
      }
    }
    const m = pickAutoModel(list, { skip: this.skipModels });
    if (m) {
      this._auto = { key, id: m.id, caps: capsOf(m) };
      return { id: m.id, auto: true, caps: this._auto.caps };
    }
    // Nothing listed (or the list unreadable): the default itself, unless it was refused too.
    if (this.skipModels.has(DEFAULT_SETTINGS.apiModel)) {
      this._autoSpent = key;
      throw new BrainError('model_denied', 'No model of the family is open to this key.');
    }
    if (list) this._auto = { key, id: DEFAULT_SETTINGS.apiModel, caps: null };
    return { id: DEFAULT_SETTINGS.apiModel, auto: true, caps: null };
  }

  async complete({ rules, task, schema, signal, maxTokens = 2048 } = {}) {
    return withDeadline(signal, KEY_CALL_LIMIT_MS, (sig) => this._complete({ rules, task, schema, signal: sig, maxTokens }));
  }

  // Settings → Minds "Test key" (DESIGN §41.7): one tiny call down the very same path, and
  // what came back in plain words: { ok, model, ms, say } or { ok: false, code, status, reason }.
  // The key is never in it.
  async probe() {
    const t0 = Date.now();
    this.rejectedKey = null; // a test always really asks
    try {
      const out = await this.complete({
        rules: 'You are a connection test. Reply with JSON only.',
        task: 'Reply with {"say": "ready"}.',
        schema: { type: 'object', additionalProperties: false, required: ['say'], properties: { say: { type: 'string' } } },
        maxTokens: 64,
      });
      return { ok: true, model: this.model(), ms: Date.now() - t0, say: String(out?.say ?? '').slice(0, 80) };
    } catch (e) {
      const err = e instanceof BrainError ? e : toBrainError(e);
      return { ok: false, model: this.model(), ms: Date.now() - t0, code: err.code, status: err.status ?? null, reason: scrub(err.reason || err.message || '', this.key()).slice(0, 200) };
    }
  }

  async _complete({ rules, task, schema, signal, maxTokens }) {
    const key = this.key();
    const { client, SDK } = await this.client();
    let pick;
    try {
      pick = await this.choose(client, signal);
    } catch (e) {
      const err = classifyApiError(e, SDK, key);
      if (err.code === 'auth') this.rejectedKey = key;
      throw err;
    }
    // Room for a model that thinks before it writes: its thinking counts against max_tokens
    // (only what is used is paid for). The default model is asked Antigravity's way (§41.7).
    const body = requestBody({ model: pick.id, rules, task, schema, maxTokens: Math.max(maxTokens || 0, KEY_MIN_TOKENS), caps: pick.caps, shape: isDefaultModel(pick.id) ? 'tool' : 'schema' });
    const opts = signal ? { signal } : undefined;
    const send = (b) => (b.betas ? client.beta.messages.create(b, opts) : client.messages.create(b, opts));
    let resp;
    try {
      resp = await send(body);
    } catch (e) {
      let err = classifyApiError(e, SDK, key);
      // The API refused the shape of the request (a 400), not the key or the model: ask once
      // more, plainly, and read the JSON from the text the rules ask for (DESIGN §41.7).
      const plain = plainBody(body);
      if (err.code === 'invalid_request' && plain && !signal?.aborted) {
        try {
          resp = await send(plain);
          return replyJson(resp);
        } catch (e2) {
          err = e2 instanceof BrainError ? e2 : classifyApiError(e2, SDK, key);
        }
      }
      if (err.code === 'auth') this.rejectedKey = key;
      if (err.code === 'model_denied') this.refuse(key, pick);
      throw err;
    }
    return replyJson(resp);
  }

  // This key may not use this model: a typed one is blocked until the model or the key
  // changes; an automatic one is skipped, and the next newest is chosen next time.
  refuse(key, pick) {
    if (!pick?.auto) {
      this.deniedModel = { key, model: pick?.id };
      return;
    }
    this.skipModels.add(pick.id);
    if (this._auto?.id === pick.id) this._auto = null;
  }
}

// ------------------------------------------------------------- selection

const PREFS = {
  auto: 'auto',
  claude: 'claude',
  'claude.ai': 'claude',
  sample: 'claude',
  apikey: 'apikey',
  api: 'apikey',
  key: 'apikey',
  local: 'local',
  offline: 'local',
  gemma: 'gemma',
  google: 'gemma',
};

// Which provider id serves a preference, given what is available right now.
// Fix round 4, item 5 (§57.6): Gemma first when a Google key is set (Automatic, or Gemma chosen);
// the chain then falls back to Claude, then the offline rules.
export function chooseProvider(pref, { claudeAi = false, api = false, gemma = false } = {}) {
  const p = PREFS[String(pref || 'auto').toLowerCase()] || 'auto';
  if (p === 'local') return 'local';
  if ((p === 'auto' || p === 'gemma') && gemma) return 'gemma';
  if (p === 'gemma') return claudeAi ? 'claude.ai' : api ? 'api' : 'local';
  if (p === 'claude') return claudeAi ? 'claude.ai' : 'local';
  if (p === 'apikey') return api ? 'api' : 'local';
  if (claudeAi) return 'claude.ai';
  if (api) return 'api';
  return 'local';
}

export class ProviderSet {
  constructor(game, opts = {}) {
    this.game = game;
    this.claudeAi = new ClaudeAiProvider(game?.runtime);
    this.api = new ApiKeyProvider(game, opts);
    this.gemma = new GemmaProvider(game, { fetch: opts.fetch || null });
    this.chain = new ChainProvider(this);
  }

  currentId() {
    return chooseProvider(this.game?.settings?.brain, { claudeAi: this.claudeAi.available(), api: this.api.available(), gemma: this.gemma.available() });
  }

  current() {
    const id = this.currentId();
    return id === 'gemma' ? this.chain : id === 'claude.ai' ? this.claudeAi : id === 'api' ? this.api : null;
  }

  // The Claude a Gemma call falls back to: claude.ai when on it, else a Claude key; or none.
  claudeFallback() {
    if (this.claudeAi.available()) return this.claudeAi;
    if (this.api.available()) return this.api;
    return null;
  }

  label(id = this.currentId()) {
    return PROVIDER_LABELS[id] || PROVIDER_LABELS.local;
  }

  // Why no AI answers right now (null while one does): 'chosen' (Settings say offline),
  // 'key_in_host' (your own key chosen, on claude.ai), 'starting' (claude.ai still answering
  // whether the page may use Claude), 'withheld'
  // (claude.ai did not let this page use Claude), 'not_claude_ai' (claude.ai chosen, played
  // elsewhere), 'no_key', 'key_rejected', 'model_denied'.
  offlineReason() {
    if (this.currentId() !== 'local') return null;
    const g = this.game;
    const pref = PREFS[String(g?.settings?.brain || 'auto').toLowerCase()] || 'auto';
    if (pref === 'local') return 'chosen';
    const rt = g?.runtime;
    if (rt?.hostPresent) {
      if (pref === 'apikey') return 'key_in_host';
      if (!rt.resolved && !this.claudeAi.disabled) return 'starting';
      return 'withheld';
    }
    if (pref === 'claude') return 'not_claude_ai';
    if (pref === 'gemma') return this.gemma.blockedReason() || 'no_google_key';
    return this.api.blockedReason() || 'no_key';
  }
}

// What the player is told when no AI answers (round 16, scan #7): one sentence per reason,
// the same for Lyra and the villagers. Never the model's name, never raw JSON.
export const OFFLINE_WORDS = {
  chosen: 'Offline mind: you chose it in Settings.',
  starting: 'Offline mind for now: claude.ai has not yet said whether this page may use Claude.',
  withheld: 'Offline mind: claude.ai did not let this page use Claude.',
  not_claude_ai: 'Offline mind: "Claude via claude.ai" works only when the game runs on claude.ai.',
  key_in_host: 'Offline mind: your own key does not work inside claude.ai. Choose Automatic in Settings to use claude.ai.',
  no_key: 'Offline mind: no Claude here (not on claude.ai, and no API key in Settings).',
  key_rejected: "Offline mind: your Claude API key wasn't accepted. Check the key in Settings.",
  model_denied: "Offline mind: your key may not use the model in Settings. Pick another, or leave it on Automatic.",
  no_credit: "Offline mind: your Anthropic account has no credit left for this key (or is at the spend limit it set). Add credit or raise the limit in the Anthropic Console (Plans & Billing, Limits), then talk again.",
  usage_limit: "Offline mind: you have reached your Claude usage limit on claude.ai. The offline mind answers until it resets.",
  bad_reply: 'Claude answered, but not in the form the game needs, so the offline mind answered.',
  timeout: 'Claude took too long to answer, so the offline mind answered.',
  connection: "Couldn't reach Claude, so the offline mind answered.",
  rate_limited: 'Claude is busy right now (too many requests), so the offline mind answered. Try again in a little while.',
  invalid_request: "Claude didn't accept how the game asked, so the offline mind answered.",
  auth: "Your Claude API key wasn't accepted, so the offline mind answered. Check the key in Settings.",
  session_expired: 'Your claude.ai session expired. Sign in again to bring Claude back; the offline mind answers until then.',
  upstream: 'The connection to Claude faltered, so the offline mind answered.',
  no_google_key: 'Offline mind: Gemma is chosen, but no Google AI Studio key is saved in Settings.',
  google_key_rejected: "Offline mind: your Google AI Studio key wasn't accepted. Check it in Settings.",
  google_in_host: 'Offline mind: Gemma works only when you play from your own computer (update.bat), not on the claude.ai link.',
};

// Why Gemma did not answer, in a few words ("quota", "timeout"…), for "who answered".
export const GEMMA_WHY = { rate_limited: 'quota', timeout: 'too slow', connection: 'unreachable', auth: 'key not accepted', model_denied: 'model not open to the key', invalid_request: 'refused how the game asked', invalid_json: 'not in the form the game needs', empty_completion: 'an empty answer', refused: 'declined', upstream_error: 'its server faltered', queue_overflow: 'kept free for your own words', cancelled: 'stopped' };
export function gemmaWhy(code) {
  return GEMMA_WHY[code] || 'no answer';
}

export function offlineWords(code) {
  if (!code) return null;
  // A Gemma call that failed with no Claude to fall back to (askClaude marks it 'gemma:<code>').
  if (String(code).startsWith('gemma:')) return `Gemma did not answer (${gemmaWhy(String(code).slice(6))}), and no Claude was reachable, so the offline mind answered.`;
  if (OFFLINE_WORDS[code]) return OFFLINE_WORDS[code];
  if (PERMANENT_CODES.has(code)) return OFFLINE_WORDS.withheld;
  return OFFLINE_WORDS.upstream;
}

// ------------------------------------------------------- Google AI Studio (Gemma)
//
// Fix round 4, item 5 (DESIGN §57.6; the author: "use Gemma … instead of your API"): the minds'
// first choice when the player has saved a Google AI Studio key and the game runs on their own
// computer (a claude.ai page reaches no other host). One generateContent call per mind's call,
// the key in the x-goog-api-key header. The models may refuse a system instruction, JSON mode
// and a response schema, so the rules go first in the one user turn, the reply's shape is said
// in the prompt (schemaLine, always), the JSON is read tolerantly (extractJson), and a request
// the API refuses is asked once more, plainly. Two models by tier: 'quick' (everyday talk,
// greetings, quick choices) goes to the fast model, 'default' and 'complex' (the big moments) to
// the deep one. The player's model boxes win; empty, the models the key lists are searched for
// the family's word (the author asked for it by name): the mixture-of-experts one ("a4b") for
// fast, the largest for deep, and a "flash-lite" one as the last resort. No model id is written
// into the code.
//
// After Version 31 (the author: "try it 1, 2, 3 … or 5 times before you respond to me … if the two
// first attempts did not work with the same model, change it to another model, and then go to the
// weakest … Flash-Lite"; "it worked once and then stopped; after I retested the key it worked"):
// a call the player waits for is tried five times (the tier's model twice, the other model twice,
// the weakest once), with short pauses and Google's own "retry in" respected; a model that refused
// JSON mode is asked plainly from then on (one request a try, not two); only Google's "API key not
// valid" keeps the key off (any other refusal is tried again next time); thoughts nobody asked
// for get two models, no waiting, two at once, so the quota is there for the player's words.

export const GOOGLE_API = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMMA_WORD = /gemma/i;

// "gemma-…-26b-a4b-it" -> { total: 26, active: 4 }; sizes read from the name only.
export function sizeOf(name) {
  const n = String(name || '').toLowerCase();
  const tot = [...n.matchAll(/(?<![a-z0-9])(\d+(?:\.\d+)?)b(?![a-z0-9])/g)].map((m) => Number(m[1]));
  const act = n.match(/(?<![a-z])a(\d+(?:\.\d+)?)b(?![a-z0-9])/);
  return { total: tot.length ? Math.max(...tot) : 0, active: act ? Number(act[1]) : 0 };
}

const bare = (name) => String(name || '').replace(/^models\//, '');

// From the key's model list: { fast, deep } (ids without "models/"), or nulls.
export function pickGemma(models) {
  const list = (Array.isArray(models) ? models : [])
    .filter((m) => m && GEMMA_WORD.test(m.name || '') && !/embed|vision-only|aqa/i.test(m.name || '') && (!Array.isArray(m.supportedGenerationMethods) || m.supportedGenerationMethods.includes('generateContent')))
    .map((m) => ({ id: bare(m.name), ...sizeOf(m.name) }));
  if (!list.length) return { fast: null, deep: null };
  const moe = list.filter((m) => m.active > 0).sort((a, b) => b.total - a.total);
  const bySize = list.slice().sort((a, b) => b.total - a.total);
  const fast = (moe[0] || bySize[bySize.length - 1]).id;
  const deep = (bySize.find((m) => m.id !== fast && m.total >= (sizeOf(fast).total || 0)) || bySize[0]).id;
  return { fast, deep };
}

// The weakest Gemini the key lists, for the last try (the author: "then go to the weakest, which
// is Gemini … Flash-Lite"): a "flash-lite" model, the newest version, a stable one before a preview.
// No model id is written into the code; the name is read from the key's own list.
export function pickLite(models) {
  const list = (Array.isArray(models) ? models : [])
    .filter((m) => m && /flash[-_ ]?lite/i.test(m.name || '') && (!Array.isArray(m.supportedGenerationMethods) || m.supportedGenerationMethods.includes('generateContent')))
    .map((m) => {
      const id = bare(m.name);
      const v = id.match(/(\d+(?:\.\d+)?)/);
      return { id, v: v ? Number(v[1]) : 0, pre: /preview|exp|latest/i.test(id) ? 1 : 0 };
    });
  if (!list.length) return null;
  list.sort((a, b) => b.v - a.v || a.pre - b.pre || a.id.length - b.id.length);
  return list[0].id;
}

// How long Google asked us to wait (RetryInfo "36s"), in ms, or 0.
export function retryDelayMs(j) {
  const d = (Array.isArray(j?.error?.details) ? j.error.details : []).find((x) => /RetryInfo/.test(x?.['@type'] || '') || x?.retryDelay);
  const m = String(d?.retryDelay || '').match(/^(\d+(?:\.\d+)?)s$/);
  return m ? Math.round(Number(m[1]) * 1000) : 0;
}

export function classifyGoogle(status, message = '', key = '') {
  const msg = scrub(String(message || ''), key).slice(0, 160);
  // Only this answer means the key itself is wrong (it is then kept off until Save or Test key).
  if (status === 400 && /api key not valid|api_key_invalid|invalid api key/i.test(msg)) return Object.assign(new BrainError('auth', 'The Google AI Studio key was rejected.', { status, reason: msg }), { definitive: true });
  if (status === 401 || status === 403) return new BrainError(/model|permission/i.test(msg) && !/key/i.test(msg) ? 'model_denied' : 'auth', msg || 'The Google AI Studio key was refused.', { status, reason: msg });
  if (status === 404) return new BrainError('model_denied', msg || 'That model was not found for this key.', { status, reason: msg });
  if (status === 429 || /resource_exhausted|quota/i.test(msg)) return new BrainError('rate_limited', msg || 'quota', { status, reason: msg || 'quota' });
  if (status === 400) return new BrainError('invalid_request', msg, { status, reason: msg });
  if (status >= 500) return new BrainError('upstream_error', msg, { status, reason: msg });
  return new BrainError('upstream_error', msg, { status, reason: msg });
}

const isDeep = (tier) => tier === 'default' || tier === 'complex';
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

// The tries of one call: the model for the tier twice, the other model twice, the weakest once
// (the author: "If the two first attempts did not work with the same model, change it to another
// model, and then go to the weakest"), filled to `n` with the last model there is.
export function triesFrom({ primary, other, last }, n = GOOGLE_TRIES) {
  const seq = [];
  if (primary) seq.push(primary, primary);
  if (other && other !== primary) seq.push(other, other);
  if (last && last !== primary && last !== other) seq.push(last);
  if (!seq.length) return [];
  while (seq.length < n) seq.push(seq[seq.length - 1]);
  return seq.slice(0, n);
}

export class GemmaProvider {
  constructor(game, { fetch: f = null, sleep = null } = {}) {
    this.game = game;
    this.id = 'gemma';
    this.label = PROVIDER_LABELS.gemma;
    this.fetchFn = f;
    this.sleep = sleep || nap;
    this.rejectedKey = null; // only a key Google called "not valid"; Save key or Test key clears it
    this._models = null; // { key, list }
    this.plain = new Set(); // models that refused JSON mode: asked plainly from then on (one request, not two)
    this.resting = new Map(); // model -> time (ms) Google asked us to wait until, after a quota answer
    this.background = 0; // thoughts nobody asked for, in flight
    this.last = null; // the last call: { model, tries, of, ok, code, at }
  }

  key() {
    return String(this.game?.googleKey || '').trim();
  }

  fetch(url, opts) {
    const f = this.fetchFn || (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    if (!f) throw new BrainError('connection', 'This browser cannot reach Google AI Studio.');
    return f(url, opts);
  }

  available() {
    const k = this.key();
    if (!k || k === this.rejectedKey) return false;
    if (this.game?.runtime?.hostPresent) return false; // a claude.ai page reaches no other host
    return true;
  }

  blockedReason() {
    const k = this.key();
    if (!k) return 'no_google_key';
    if (k === this.rejectedKey) return 'google_key_rejected';
    if (this.game?.runtime?.hostPresent) return 'google_in_host';
    return null;
  }

  async toolLimit() {
    return 0;
  }

  // GET /models with the key: the list (cached per key for the visit).
  async listModels({ fresh = false } = {}) {
    const key = this.key();
    if (!key) throw new BrainError('auth', 'No Google AI Studio key is set.');
    if (!fresh && this._models?.key === key) return this._models.list;
    let res;
    try {
      res = await this.fetch(`${GOOGLE_API}/models?pageSize=200`, { method: 'GET', headers: { 'x-goog-api-key': key } });
    } catch (e) {
      throw new BrainError('connection', scrub(e?.message || 'network error', key));
    }
    const j = await res.json().catch(() => null);
    if (!res.ok) {
      const err = classifyGoogle(res.status, j?.error?.message || '', key);
      if (err.definitive) this.rejectedKey = key;
      throw err;
    }
    const list = Array.isArray(j?.models) ? j.models : [];
    this._models = { key, list };
    return list;
  }

  // The three models, from the player's boxes first, else from the key's list: { fast, deep, last }.
  models(list = this._models?.key === this.key() ? this._models.list : []) {
    const s = this.game?.settings || {};
    const p = pickGemma(list);
    const typed = (k) => bare(String(s[k] || '').trim());
    const fast = typed('gemmaFast') || p.fast || p.deep || null;
    const deep = typed('gemmaDeep') || p.deep || p.fast || null;
    const last = typed('gemmaLast') || pickLite(list) || null;
    return { fast: fast || deep, deep: deep || fast, last };
  }

  // The model for a tier: the player's box, else the one found in the key's list.
  async modelFor(tier = 'quick') {
    const m = await this.modelsNow();
    const id = isDeep(tier) ? m.deep : m.fast;
    if (!id) throw new BrainError('model_denied', 'No Gemma model is open to this key. Type one in Settings.');
    return id;
  }

  async modelsNow() {
    const s = this.game?.settings || {};
    const allTyped = ['gemmaFast', 'gemmaDeep', 'gemmaLast'].every((k) => String(s[k] || '').trim());
    const list = allTyped ? [] : await this.listModels().catch(() => []);
    return this.models(list);
  }

  // The order of tries for a tier (also shown in Settings, so the player sees what is set).
  plan(tier = 'quick', m = this.models()) {
    const deep = isDeep(tier);
    return triesFrom({ primary: deep ? m.deep : m.fast, other: deep ? m.fast : m.deep, last: m.last });
  }

  // persist: the player is waiting for this answer (words at the stones, a dream, an order, the
  // raid chat): up to five tries, rotating models, waiting a little between them. Otherwise a
  // thought nobody asked for: two models at most, no waiting, never while a model rests after a
  // quota answer, and only two at once, so the player's own words find the quota free.
  async complete({ rules, task, schema = null, tier = 'quick', signal, maxTokens = 2048, persist = false, onTry = null } = {}) {
    const key = this.key();
    if (!key) throw new BrainError('auth', 'No Google AI Studio key is set.');
    if (!persist && this.background >= GOOGLE_BACKGROUND_AT_ONCE) throw new BrainError('queue_overflow', 'the player\'s words go first');
    if (!persist) this.background++;
    try {
      return await this._tries({ rules, task, schema, tier, signal, maxTokens, persist, onTry });
    } finally {
      if (!persist) this.background--;
    }
  }

  async _tries({ rules, task, schema, tier, signal, maxTokens, persist, onTry }) {
    const t0 = Date.now();
    const budget = callLimitMs(this.id, tier);
    const tryMs = isDeep(tier) ? GOOGLE_DEEP_TRY_MS : GOOGLE_TRY_MS;
    const m = await this.modelsNow();
    let seq = this.plan(tier, m);
    if (!seq.length) throw new BrainError('model_denied', 'No Gemma model is open to this key. Type one in Settings.');
    if (!persist) {
      seq = [...new Set(seq)].filter((x) => !this.isResting(x)).slice(0, GOOGLE_BACKGROUND_TRIES);
      if (!seq.length) throw new BrainError('rate_limited', 'quota (resting)', { reason: 'quota' });
    }
    const of = seq.length;
    const denied = new Set();
    let err = null;
    let made = 0;
    for (let i = 0; i < seq.length; i++) {
      if (signal?.aborted) throw new BrainError('cancelled', 'cancelled');
      let model = seq[i];
      if (denied.has(model)) {
        const next = seq.slice(i).find((x) => !denied.has(x));
        if (!next) break;
        model = next;
      }
      // The player's tries keep the author's order (two on a model, then the next); the pause
      // before a second try on the same model is below. Only thoughts nobody asked for skip a
      // model that is resting after a quota answer (above).
      const left = budget - (Date.now() - t0);
      if (left < 2000) break;
      const n = i + 1;
      made = n;
      try {
        onTry?.({ n, of, model, why: err?.code || null });
      } catch {
        /* a display that failed never stops a try */
      }
      try {
        const out = await withDeadline(signal, Math.min(tryMs, left), (sig) => (persist ? this.pair(model, { rules, task, schema, maxTokens }, sig) : this.once(model, { rules, task, schema, maxTokens }, sig)));
        this.resting.delete(model);
        this.last = { model, tries: n, of, ok: true, code: null, at: Date.now() };
        return tagModel(out, model, n, of);
      } catch (e) {
        const x = e instanceof BrainError ? e : toBrainError(e);
        if (x.code === 'cancelled' || signal?.aborted) throw x;
        err = x;
        if (x.definitive) break; // the key itself is wrong: no try can help
        if (x.code === 'model_denied') denied.add(model);
        if (x.code === 'rate_limited') this.resting.set(model, Date.now() + Math.min(Math.max(x.retryMs || 0, 5000), 60000));
        // Before trying the same model again: a short pause (longer each time), within the budget.
        if (persist && i + 1 < seq.length && seq[i + 1] === model && x.code !== 'model_denied') {
          const pause = Math.min(x.code === 'rate_limited' ? Math.min(Math.max(x.retryMs || 0, 2000), 8000) : 1500 * (i + 1), budget - (Date.now() - t0) - 3000);
          if (pause > 0) await this.sleep(pause);
        }
      }
    }
    const final = err || new BrainError('timeout', 'no answer in time');
    final.tries = made;
    final.models = [...new Set(seq.slice(0, Math.max(1, made)))];
    this.last = { model: seq[seq.length - 1], tries: final.tries, of, ok: false, code: final.code, at: Date.now() };
    throw final;
  }

  isResting(model) {
    const t = this.resting.get(model);
    if (t == null) return false;
    if (t <= Date.now()) {
      this.resting.delete(model);
      return false;
    }
    return true;
  }

  // Fix round 5 (the author: "make every try sends 2 API calls"): the same question twice at once to
  // the same model; the first good answer wins and the other is dropped. Both refused = one refusal.
  async pair(model, q, signal) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const stop = () => ctrl?.abort?.();
    if (signal?.aborted) stop();
    else signal?.addEventListener?.('abort', stop, { once: true });
    try {
      return await Promise.any(Array.from({ length: GOOGLE_AT_ONCE }, () => this.once(model, q, ctrl?.signal || signal)));
    } catch (e) {
      const all = (e?.errors || [e]).map((x) => (x instanceof BrainError ? x : toBrainError(x)));
      throw all.find((x) => x.definitive) || all.find((x) => x.code === 'rate_limited') || all.find((x) => x.code !== 'cancelled') || all[0];
    } finally {
      signal?.removeEventListener?.('abort', stop);
      stop();
    }
  }

  // One request to one model (two if it refuses JSON mode the first time; from then on, plainly).
  async once(model, { rules, task, schema, maxTokens }, signal) {
    const key = this.key();
    const shape = schemaLine(schema);
    const text = [rules, task, shape].filter(Boolean).join('\n\n');
    const contents = [{ role: 'user', parts: [{ text }] }];
    const plainBody = { contents, generationConfig: { maxOutputTokens: Math.max(1024, maxTokens || 0) } };
    let data;
    if (this.plain.has(model)) data = await this.post(model, plainBody, signal);
    else {
      try {
        data = await this.post(model, { contents, generationConfig: { temperature: 0.8, maxOutputTokens: Math.max(1024, maxTokens || 0), responseMimeType: 'application/json' } }, signal);
      } catch (e) {
        // The model refused an option (JSON mode): ask once more, plainly, and remember it.
        if (e?.code !== 'invalid_request' || signal?.aborted) throw e;
        data = await this.post(model, plainBody, signal);
        this.plain.add(model);
      }
    }
    if (data?.promptFeedback?.blockReason) throw new BrainError('refused', 'declined');
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const out = parts.filter((p) => !p?.thought).map((p) => (typeof p?.text === 'string' ? p.text : '')).join('').trim();
    if (!out) throw new BrainError('empty_completion', 'no text in reply');
    let j = null;
    try {
      j = JSON.parse(out);
    } catch {
      j = extractJson(out);
    }
    if (j == null || typeof j !== 'object') throw new BrainError('invalid_json', 'reply was not JSON', { text: scrub(out, key).slice(0, 400) });
    return j;
  }

  async post(model, body, signal) {
    const key = this.key();
    let res;
    try {
      res = await this.fetch(`${GOOGLE_API}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal });
    } catch (e) {
      if (e?.name === 'AbortError') throw new BrainError('cancelled', 'cancelled');
      throw new BrainError('connection', scrub(e?.message || 'network error', key));
    }
    const j = await res.json().catch(() => null);
    if (!res.ok) {
      const err = classifyGoogle(res.status, j?.error?.message || j?.error?.status || '', key);
      if (err.definitive) this.rejectedKey = key;
      if (err.code === 'rate_limited') err.retryMs = retryDelayMs(j);
      throw err;
    }
    return j;
  }

  // Settings → Minds "Test key": one tiny call on the fast model; never the key in what comes back.
  async probe() {
    const t0 = Date.now();
    this.rejectedKey = null;
    this.resting.clear();
    let model = null;
    try {
      model = await this.modelFor('quick');
      const out = await withDeadline(null, GOOGLE_TRY_MS, (sig) => this.once(model, { rules: 'You are a connection test. Reply with JSON only.', task: 'Reply with {"say": "ready"}.', schema: { type: 'object', required: ['say'], properties: { say: { type: 'string' } } }, maxTokens: 64 }, sig));
      return { ok: true, model, ms: Date.now() - t0, say: String(out?.say ?? '').slice(0, 80), plan: this.plan('default'), planQuick: this.plan('quick') };
    } catch (e) {
      const err = e instanceof BrainError ? e : toBrainError(e);
      return { ok: false, model, ms: Date.now() - t0, code: err.code, status: err.status ?? null, reason: scrub(err.reason || err.message || '', this.key()).slice(0, 200), plan: this.plan('default'), planQuick: this.plan('quick') };
    }
  }
}

// Which Google model answered, and on which try: carried on the reply out of sight.
export function tagModel(out, model, tries, of) {
  if (out && typeof out === 'object') {
    try {
      Object.defineProperty(out, '__model', { value: { model, tries, of }, enumerable: false, configurable: true });
    } catch {
      /* a frozen reply keeps no tag */
    }
  }
  return out;
}
export function modelOf(out) {
  return (out && typeof out === 'object' && out.__model) || null;
}

// Who answered a reply, carried on it out of sight: { via: 'gemma'|'claude.ai'|'api', fell: code|null }.
export function tagVia(out, via, fell = null) {
  if (out && typeof out === 'object') {
    try {
      Object.defineProperty(out, '__via', { value: via, enumerable: false, configurable: true });
      Object.defineProperty(out, '__fell', { value: fell, enumerable: false, configurable: true });
    } catch {
      /* a frozen reply keeps no tag */
    }
  }
  return out;
}
export function viaOf(out) {
  return { via: out && typeof out === 'object' ? out.__via || null : null, fell: out && typeof out === 'object' ? out.__fell || null : null };
}

// Gemma first; if it does not answer, the same call goes to Claude (claude.ai on it, else a Claude
// key); if neither answers, the error is the caller's (the offline rules answer). An error that
// Gemma alone gave is marked `gemma` (the offline words name it).
export class ChainProvider {
  constructor(set) {
    this.set = set;
    this.id = 'gemma';
    this.label = PROVIDER_LABELS.gemma;
  }

  available() {
    return this.set.gemma.available();
  }

  async toolLimit() {
    return 0;
  }

  async complete(args = {}) {
    const { tools, ...rest } = args;
    void tools;
    try {
      return tagVia(await this.set.gemma.complete(rest), 'gemma');
    } catch (e) {
      const err = e instanceof BrainError ? e : toBrainError(e);
      if (err.code === 'cancelled' || args.signal?.aborted) throw err;
      const next = this.set.claudeFallback();
      if (!next) {
        err.gemma = true;
        throw err;
      }
      // A thought nobody asked for that waited for the player's words goes to the offline mind,
      // not to Claude (only Google's own answers send a call on).
      if (err.code === 'queue_overflow') {
        err.gemma = true;
        throw err;
      }
      const { persist, onTry, ...plain } = rest;
      void persist;
      void onTry;
      try {
        return tagVia(await next.complete(plain), next.id, err.code);
      } catch (e2) {
        const err2 = e2 instanceof BrainError ? e2 : toBrainError(e2);
        err2.gemmaFell = err.code;
        err2.tries = err.tries;
        err2.models = err.models;
        throw err2;
      }
    }
  }
}
