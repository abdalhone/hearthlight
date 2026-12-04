// After Version 13 (DESIGN §41.7): your own key on your computer. The library the author's
// browser ran with a real key, a request the API refuses as malformed asked once more plainly,
// time enough for a model that thinks, and the key brought over from the old address.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ApiKeyProvider, SDK_URL, plainBody, modelFamily } from '../src/ai/brain/providers.js';
import { DEFAULT_SETTINGS, AUTO_MODEL } from '../src/core/settings.js';
import { standinApi, caps, BadRequestError } from './standin_claude_api.mjs';
import { keyArrived } from '../src/ui/title.js';

const KEY = 'sk-ant-api03-' + 'k'.repeat(40);
const FAM = modelFamily();
const MODELS = [
  { id: `${FAM}standin-new`, capabilities: caps(), allowed_fallback_models: [`${FAM}standin-old`] },
  { id: `${FAM}standin-old`, capabilities: caps() },
];
const game = () => ({ apiKey: KEY, settings: { ...DEFAULT_SETTINGS, apiModel: AUTO_MODEL }, runtime: { hostPresent: false } });
const keyProvider = (api) => new ApiKeyProvider(game(), { loadSdk: async () => ({ default: api.Anthropic }) });
const bad = (message) => new BadRequestError(400, { type: 'error', error: { type: 'invalid_request_error', message } }, `400 ${message}`);

test("§41.7: a key's calls load the library the author's browser ran with a real key (it sends x-api-key)", () => {
  assert.match(SDK_URL, /^https:\/\/cdn\.jsdelivr\.net\/npm\/@anthropic-ai\/sdk@0\.39\.0\/\+esm$/);
});

test('§41.7: a request the API refuses as malformed (400) is asked once more, plainly, and the JSON is read from the text', async () => {
  const api = standinApi({ models: MODELS });
  const p = keyProvider(api);
  api.next(bad('output_config.format: this schema is not supported'));
  api.next({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Here you go: {"say":"hello there"}' }] });
  const out = await p.complete({ rules: 'R', task: 'T', schema: { type: 'object' } });
  assert.equal(out.say, 'hello there');
  assert.equal(api.calls.messages.length, 2);
  const [first, second] = api.calls.messages;
  assert.ok(first.body.output_config, 'the first ask is the full request');
  assert.ok(!second.body.output_config && !second.body.fallbacks && second.betas.length === 0, 'the second is plain');
  assert.equal(second.body.model, first.body.model);
  assert.deepEqual(second.body.system, first.body.system);
  assert.deepEqual(second.body.messages, first.body.messages);
  assert.equal(p.rejectedKey, null, 'the key is not blocked by it');
});

test('§41.7: only a malformed-request refusal is asked again, and only once', async () => {
  const api = standinApi({ models: MODELS });
  const p = keyProvider(api);
  // A key refusal: never asked again.
  api.next(new api.Anthropic.AuthenticationError(401, null, 'invalid x-api-key'));
  await assert.rejects(p.complete({ rules: 'R', task: 'T', schema: {} }), (e) => e.code === 'auth');
  assert.equal(api.calls.messages.length, 1);
  // Refused twice: the second refusal is the answer, and nothing more is sent.
  const api2 = standinApi({ models: MODELS });
  const p2 = keyProvider(api2);
  api2.next(bad('first'));
  api2.next(bad('second'));
  await assert.rejects(p2.complete({ rules: 'R', task: 'T', schema: {} }), (e) => e.code === 'invalid_request');
  assert.equal(api2.calls.messages.length, 2);
});

test('§41.7: plainBody keeps the model, the rules and the message, and nothing else', () => {
  const full = { model: 'm', max_tokens: 10, system: [{ type: 'text', text: 'R' }], messages: [{ role: 'user', content: 'T' }], output_config: { effort: 'low' }, betas: ['b'], fallbacks: 'default' };
  assert.deepEqual(plainBody(full), { model: 'm', max_tokens: 10, system: [{ type: 'text', text: 'R' }], messages: [{ role: 'user', content: 'T' }] });
  assert.equal(plainBody({ model: 'm', messages: [] }), null, 'already plain: no second ask');
});

test('§41.7: a key brought from the old address takes effect at once', () => {
  const store = new Map([['hearthlight.apikey.v1', KEY]]);
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  try {
    const events = [];
    let inits = 0;
    const g = { apiKey: '', bus: { emit: (n, d) => events.push([n, d]) }, brain: { init: () => inits++ } };
    assert.equal(keyArrived(g), true);
    assert.equal(g.apiKey, KEY);
    assert.equal(inits, 1, 'the minds start again with the key');
    assert.deepEqual(events, [['settings_changed', { key: 'apiKey', value: true }]], 'the key itself never goes on the bus');
    store.clear();
    assert.equal(keyArrived({ apiKey: '' }), false, 'nothing kept: nothing changes');
  } finally {
    globalThis.localStorage = saved;
  }
});
