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
export function callLimitMs(providerId, tier = 'quick') {
  if (providerId === 'api') return KEY_CALL_LIMIT_MS;
  return tier === 'default' || tier === 'complex' ? DEEP_CALL_LIMIT_MS : CALL_LIMIT_MS;
}

export const PROVIDER_LABELS = {
  'claude.ai': 'Claude (claude.ai)',
  api: 'Claude (your API key)',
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
  return s.replace(/sk-ant-[A-Za-z0-9_-]{6,}/g, '[key]');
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
};

// Which provider id serves a preference, given what is available right now.
export function chooseProvider(pref, { claudeAi = false, api = false } = {}) {
  const p = PREFS[String(pref || 'auto').toLowerCase()] || 'auto';
  if (p === 'local') return 'local';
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
  }

  currentId() {
    return chooseProvider(this.game?.settings?.brain, { claudeAi: this.claudeAi.available(), api: this.api.available() });
  }

  current() {
    const id = this.currentId();
    return id === 'claude.ai' ? this.claudeAi : id === 'api' ? this.api : null;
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
};

export function offlineWords(code) {
  if (!code) return null;
  if (OFFLINE_WORDS[code]) return OFFLINE_WORDS[code];
  if (PERMANENT_CODES.has(code)) return OFFLINE_WORDS.withheld;
  return OFFLINE_WORDS.upstream;
}
