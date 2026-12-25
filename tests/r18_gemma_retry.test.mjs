// After Version 31 (the author: "if it does not get accepted by the server immediately, try it 1, 2,
// 3 … or 5 times before you respond to me … if the two first attempts did not work with the same
// model, change it to another model, and then go to the weakest … Flash-Lite"; "it worked once and
// then stopped; after I retested the key it worked"). A stand-in fetch; never a real key or the net.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProviderSet, GemmaProvider, pickLite, retryDelayMs, triesFrom, modelOf, GOOGLE_TRIES } from '../src/ai/brain/providers.js';
import { askClaude, whoAnswered, PLAYER_KINDS } from '../src/god/ask.js';

const FAKE_KEY = 'AIza' + 'StandInKeyForTests0123456789abcd';
const MODELS = [
  { name: 'models/gemma-x-26b-a4b-it', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemma-x-35b-it', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-x-2.0-flash-lite', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-x-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-x-3.5-flash-lite-preview', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-x-3.5-pro', supportedGenerationMethods: ['generateContent'] },
];
const SAY = { type: 'object', required: ['say'], properties: { say: { type: 'string' } } };

function ok(text) {
  return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
}
function bad(status, message, details = undefined) {
  return { ok: false, status, json: async () => ({ error: { code: status, message, details } }) };
}
function standIn(script) {
  const calls = [];
  const f = async (url, opts = {}) => {
    if (opts.method === 'GET') return { ok: true, status: 200, json: async () => ({ models: MODELS }) };
    calls.push({ url, model: decodeURIComponent(url.split('/models/')[1].split(':')[0]), body: JSON.parse(opts.body) });
    return script(calls[calls.length - 1], calls.length);
  };
  return { f, calls };
}
function world(settings = {}) {
  return { settings: { brain: 'auto', ...settings }, runtime: { hostPresent: false, sample: null }, googleKey: FAKE_KEY, apiKey: '' };
}
const noSleep = () => {
  const waits = [];
  return { waits, sleep: async (ms) => void waits.push(ms) };
};

test('the last try goes to the weakest Gemini the key lists: a Flash-Lite, the newest stable one', () => {
  assert.equal(pickLite(MODELS), 'gemini-x-3.5-flash-lite');
  assert.equal(pickLite([{ name: 'models/gemma-x-35b-it' }]), null);
  assert.equal(retryDelayMs({ error: { details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '36s' }] } }), 36000);
  assert.equal(retryDelayMs({ error: {} }), 0);
  assert.deepEqual(triesFrom({ primary: 'a', other: 'b', last: 'c' }), ['a', 'a', 'b', 'b', 'c']);
  assert.deepEqual(triesFrom({ primary: 'a', other: 'a', last: null }), ['a', 'a', 'a', 'a', 'a']);
  assert.deepEqual(triesFrom({ primary: 'a', other: null, last: 'c' }), ['a', 'a', 'c', 'c', 'c']);
  assert.equal(GOOGLE_TRIES, 5);
});

test('what the player waits for: five tries, the tier\'s model twice, the other twice, the weakest last; each try shown', async () => {
  const { f, calls } = standIn((c, n) => (n < 9 ? bad(429, 'Resource has been exhausted (e.g. check quota).') : ok('{"say":"at last"}')));
  const { waits, sleep } = noSleep();
  const P = new GemmaProvider(world(), { fetch: f, sleep });
  const seen = [];
  const out = await P.complete({ rules: 'r', task: 't', schema: SAY, tier: 'default', persist: true, onTry: (t) => seen.push(t) });
  assert.equal(out.say, 'at last');
  const order = ['gemma-x-35b-it', 'gemma-x-35b-it', 'gemma-x-26b-a4b-it', 'gemma-x-26b-a4b-it', 'gemini-x-3.5-flash-lite'];
  assert.deepEqual(seen.map((t) => [t.n, t.of, t.model]), order.map((m, i) => [i + 1, 5, m]));
  // Fix round 5 (the author: "make every try sends 2 API calls"): each try is two at once.
  assert.deepEqual(calls.map((c) => c.model), order.flatMap((m) => [m, m]));
  assert.equal(seen[1].why, 'rate_limited', 'the second try says why the first failed');
  assert.deepEqual(modelOf(out), { model: 'gemini-x-3.5-flash-lite', tries: 5, of: 5 });
  assert.ok(waits.length >= 2 && waits.every((w) => w > 0 && w <= 10000), 'short pauses before the same model again');
});

test('two calls a try: the first good answer wins, a slow or refused twin does not hold it up', async () => {
  const { f, calls } = standIn(async (c, n) => (n === 1 ? bad(503, 'overloaded') : ok('{"say":"second"}')));
  const P = new GemmaProvider(world(), { fetch: f, sleep: noSleep().sleep });
  const out = await P.complete({ rules: 'r', task: 't', schema: SAY, persist: true });
  assert.equal(out.say, 'second');
  assert.equal(calls.length, 2, 'both went at once, and no second try was needed');
  assert.equal(modelOf(out).tries, 1);
});

test('every try fails: the error says how many tries and which models', async () => {
  const { f, calls } = standIn(() => bad(503, 'The model is overloaded.'));
  const P = new GemmaProvider(world(), { fetch: f, sleep: noSleep().sleep });
  await assert.rejects(P.complete({ rules: 'r', task: 't', tier: 'default', persist: true }), (e) => e.code === 'upstream_error' && e.tries === 5 && e.models.length === 3);
  assert.equal(calls.length, 10, 'five tries of two calls');
});

test('a refusal other than "API key not valid" never switches Google off (it worked once, then stopped until Test key)', async () => {
  let n = 0;
  const { f } = standIn(() => (++n === 1 ? bad(403, 'Permission denied for this request.') : ok('{"say":"back"}')));
  const P = new GemmaProvider(world(), { fetch: f, sleep: noSleep().sleep });
  const out = await P.complete({ rules: 'r', task: 't', tier: 'quick', persist: true });
  assert.equal(out.say, 'back', 'the next try answers');
  assert.equal(P.available(), true, 'still on');
  const { f: f2 } = standIn(() => bad(403, 'The caller does not have permission'));
  const P2 = new GemmaProvider(world(), { fetch: f2, sleep: noSleep().sleep });
  await assert.rejects(P2.complete({ rules: 'r', task: 't' }));
  assert.equal(P2.available(), true, 'a 403 does not latch');
  const { f: f3 } = standIn(() => bad(400, 'API key not valid. Please pass a valid API key.'));
  const P3 = new GemmaProvider(world(), { fetch: f3, sleep: noSleep().sleep });
  await assert.rejects(P3.complete({ rules: 'r', task: 't', persist: true }), (e) => e.code === 'auth' && e.tries === 1);
  assert.equal(P3.available(), false, 'only a key Google calls not valid is kept off');
});

test('a model that refused JSON mode is asked plainly from then on: one request a try, not two', async () => {
  const { f, calls } = standIn((c) => (c.body.generationConfig?.responseMimeType ? bad(400, 'JSON mode is not enabled for models/gemma-x-26b-a4b-it') : ok('{"say":"plain"}')));
  const P = new GemmaProvider(world(), { fetch: f });
  await P.complete({ rules: 'r', task: 't', tier: 'quick' });
  assert.equal(calls.length, 2);
  await P.complete({ rules: 'r', task: 't', tier: 'quick' });
  assert.equal(calls.length, 3, 'the second call is one request');
  assert.ok(!calls[2].body.generationConfig.responseMimeType);
});

test('thoughts nobody asked for: two models at most, no waiting, a resting model skipped, two at once', async () => {
  const { f, calls } = standIn(() => bad(429, 'quota', [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '20s' }]));
  const { waits, sleep } = noSleep();
  const P = new GemmaProvider(world(), { fetch: f, sleep });
  await assert.rejects(P.complete({ rules: 'r', task: 't', tier: 'quick' }), (e) => e.code === 'rate_limited' && e.tries === 2);
  assert.deepEqual(calls.map((c) => c.model), ['gemma-x-26b-a4b-it', 'gemma-x-35b-it']);
  assert.equal(waits.length, 0, 'no waiting');
  await assert.rejects(P.complete({ rules: 'r', task: 't', tier: 'quick' }), (e) => e.code === 'rate_limited');
  assert.equal(calls.length, 3, 'both Gemmas rest after their quota answers: only the weakest is asked');
  // Two in flight: a third waits for the player's words (queue_overflow), never queued on Google.
  let release;
  const gate = new Promise((r) => (release = r));
  const slow = new GemmaProvider(world(), { fetch: standIn(async () => (await gate, ok('{"say":"x"}'))).f });
  const a = slow.complete({ rules: 'r', task: 't' });
  const b = slow.complete({ rules: 'r', task: 't' });
  await assert.rejects(slow.complete({ rules: 'r', task: 't' }), (e) => e.code === 'queue_overflow');
  const p = slow.complete({ rules: 'r', task: 't', persist: true }); // the player's words still go
  release();
  await Promise.all([a, b, p]);
});

test('askClaude: words at the stones, dreams, orders and the raid chat persist; who answered names the model and the try', async () => {
  assert.deepEqual([...PLAYER_KINDS].sort(), ['dream', 'raid_chat', 'servant', 'shrine']);
  const { f } = standIn((c, n) => (n < 5 ? bad(429, 'quota') : ok('{"say":"heard"}')));
  const set = new ProviderSet(world(), { fetch: f });
  set.gemma.sleep = async () => {};
  const toasts = [];
  const events = [];
  const game = { clock: { day: 1 }, brain: { providers: set }, ui: { toast: (t) => toasts.push(t) }, bus: { emit: (n, d) => events.push([n, d]) } };
  const god = { game };
  const res = await askClaude(god, { rules: 'r', task: 't', schema: SAY, kind: 'shrine', tier: 'default' });
  assert.ok(res.ok);
  assert.equal(res.model, 'gemma-x-26b-a4b-it');
  assert.equal(whoAnswered(res), 'Gemma answered (gemma-x-26b-a4b-it, try 3 of 5)');
  assert.equal(toasts.length, 0, 'fix round 5: nothing of the tries is shown in the game');
  assert.ok(events.some(([n, d]) => n === 'mind_try' && d.done), 'the try line is cleared at the end');
  assert.equal(god.mindTry, null);
  // A thought nobody asked for is not shown and does not wait.
  const quiet = await askClaude(god, { rules: 'r', task: 't', schema: SAY, kind: 'chatter' });
  assert.ok(quiet.ok);
  assert.equal(toasts.length, 0);
});
