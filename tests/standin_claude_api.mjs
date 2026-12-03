// A stand-in for the Claude API and the SDK's client, answering the way Anthropic's
// documentation says (round 16, DESIGN §41.3). No real call is ever made from the tests.
//
//   const api = standinApi({ models, forbidden, betaEnabled, reply });
//   new ApiKeyProvider(game, { loadSdk: async () => ({ default: api.Anthropic }) })
//
// models: the Models API's list, newest first: [{ id, capabilities, forcedTools, allowed_fallback_models }]
//   (ids are made up here; a test derives them from the family of the game's default).
// What it does, from the documentation:
//   - a forced tool_choice ({type:"tool"} or {type:"any"}) on a model that does not take it
//     is a 400: 'tool_choice: type "tool" and "any" are not supported for this model.'
//   - temperature, top_p or top_k (API version 2026-10-21) is a 400;
//   - output_config.effort on a model without effort, output_config.format on a model without
//     structured outputs, is a 400;
//   - fallbacks without the server-side fallback beta, or a beta the account is not enabled
//     for, is a 400 ("Unexpected value(s) ... for the anthropic-beta header.");
//   - a model the account cannot use is a 404 "model: <id>"; `forbidden` models are a 403;
//   - the Models API lists `allowed_fallback_models` only with the fallback beta header.

export const FALLBACK = 'server-side-fallback-2026-07-01';

export class APIError extends Error {
  constructor(status, body, message) {
    super(message ?? `${status} ${JSON.stringify(body)}`);
    this.status = status;
    this.error = body;
  }
}
export class BadRequestError extends APIError {}
export class AuthenticationError extends APIError {}
export class PermissionDeniedError extends APIError {}
export class NotFoundError extends APIError {}
export class RateLimitError extends APIError {}
export class APIConnectionError extends APIError {}
export class APIConnectionTimeoutError extends APIConnectionError {}
export class APIUserAbortError extends APIError {}

const ERR = { 400: BadRequestError, 401: AuthenticationError, 403: PermissionDeniedError, 404: NotFoundError, 429: RateLimitError };
const TYPES = { 400: 'invalid_request_error', 401: 'authentication_error', 403: 'permission_error', 404: 'not_found_error', 429: 'rate_limit_error' };
function fail(status, message) {
  const body = { type: 'error', error: { type: TYPES[status] || 'api_error', message } };
  const C = ERR[status] || APIError;
  return new C(status, body);
}

// The documented checks on one Messages request -> null or the error it gets.
export function documentedError(body, { model, betas = [], betaEnabled = true }) {
  if (!model) return fail(404, `model: ${body.model}`);
  if (model.forbidden) return fail(403, 'Access to this model requires an access grant your request does not have.');
  for (const k of ['temperature', 'top_p', 'top_k']) if (k in body) return fail(400, `${k}: Extra inputs are not permitted`);
  const tc = body.tool_choice;
  if (tc && (tc.type === 'tool' || tc.type === 'any') && !model.forcedTools) return fail(400, 'tool_choice: type "tool" and "any" are not supported for this model.');
  if (tc && !Array.isArray(body.tools)) return fail(400, 'tool_choice: tools must be set');
  const caps = model.capabilities || {};
  if (body.output_config?.effort && !caps.effort?.[body.output_config.effort]?.supported) return fail(400, 'output_config.effort: This model does not support the effort parameter.');
  if (body.output_config?.format && caps.structured_outputs?.supported === false) return fail(400, 'output_config.format: This model does not support structured outputs.');
  if (betas.length && !betaEnabled) return fail(400, `Unexpected value(s) \`${betas.join(',')}\` for the \`anthropic-beta\` header.`);
  if ('fallbacks' in body && !betas.includes(FALLBACK)) return fail(400, 'fallbacks: Extra inputs are not permitted');
  if (body.thinking && body.thinking.type !== 'adaptive') return fail(400, `"thinking.type.${body.thinking.type}" is not supported for this model.`);
  return null;
}

export function standinApi({ models = [], betaEnabled = true, reply = null, listFails = null, hang = false, status = null } = {}) {
  const calls = { messages: [], lists: [], clients: [] };
  const byId = new Map(models.map((m) => [m.id, m]));
  const queue = []; // next(): a one-off answer (a message object, or an error thrown) to the next call
  const answer = async (body, opts, betas) => {
    calls.messages.push({ body, betas, opts });
    if (queue.length) {
      const r = queue.shift();
      if (r instanceof Error) throw r;
      return r;
    }
    if (hang) {
      return new Promise((_, reject) => {
        opts?.signal?.addEventListener?.('abort', () => reject(new APIUserAbortError(undefined, null, 'Request was aborted.')));
      });
    }
    if (status) throw fail(status.code, status.message || 'stand-in');
    const err = documentedError(body, { model: byId.get(body.model), betas, betaEnabled });
    if (err) throw err;
    const data = typeof reply === 'function' ? reply(body) : reply || { say: 'stand-in reply' };
    return { id: 'msg_standin', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data) }], usage: { input_tokens: 1, output_tokens: 1 } };
  };
  class Anthropic {
    constructor(opts) {
      this.opts = opts;
      calls.clients.push(opts);
      this.messages = { create: (body, opts) => answer(body, opts, []) };
      this.beta = {
        messages: {
          create: (params, opts) => {
            const { betas = [], ...body } = params;
            return answer(body, opts, betas);
          },
        },
      };
      this.models = {
        list: async (params = {}, opts = {}) => {
          const beta = String(opts?.headers?.['anthropic-beta'] || '');
          calls.lists.push({ params, beta });
          if (listFails) throw fail(listFails, 'stand-in list failure');
          if (beta && !betaEnabled) throw fail(400, `Unexpected value(s) \`${beta}\` for the \`anthropic-beta\` header.`);
          const data = models
            .filter((m) => !m.hidden)
            .map((m) => {
              const out = { type: 'model', id: m.id, display_name: m.id, created_at: '2026-01-01T00:00:00Z', capabilities: m.capabilities || null };
              if (beta.includes(FALLBACK) && m.allowed_fallback_models) out.allowed_fallback_models = m.allowed_fallback_models;
              return out;
            });
          return { data, has_more: false };
        },
      };
    }
  }
  Object.assign(Anthropic, { APIError, BadRequestError, AuthenticationError, PermissionDeniedError, NotFoundError, RateLimitError, APIConnectionError, APIConnectionTimeoutError, APIUserAbortError });
  return { Anthropic, calls, next: (r) => queue.push(r), models: byId };
}

// Capabilities as the Models API gives them.
export function caps({ effort = true, structured = true } = {}) {
  const lvl = (on) => ({ supported: on });
  return {
    structured_outputs: { supported: structured },
    effort: { supported: effort, low: lvl(effort), medium: lvl(effort), high: lvl(effort), max: lvl(effort) },
    thinking: { supported: true, types: { adaptive: { supported: true }, enabled: { supported: false } } },
  };
}
