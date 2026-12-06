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

// ------------------------------------------------------------------ the key move, checked again

const memStore = (entries = []) => {
  const m = new Map(entries);
  return { map: m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
// Run with a stand-in browser: the fake DOM, this address, this storage; restored after.
async function onPage(store, fn, loc = { protocol: 'http:', hostname: '127.0.0.1', port: '41763' }) {
  const { installFakeDom } = await import('./helpers/fake_dom.mjs');
  const restore = installFakeDom();
  const saved = { localStorage: globalThis.localStorage, window: globalThis.window };
  const listeners = {};
  globalThis.localStorage = store;
  globalThis.window = {
    location: loc,
    opened: [],
    open(url) {
      this.opened.push(url);
      return {};
    },
    addEventListener: (k, f) => ((listeners[k] ||= []).push(f)),
    removeEventListener: (k, f) => (listeners[k] = (listeners[k] || []).filter((x) => x !== f)),
  };
  try {
    return await fn(listeners);
  } finally {
    restore();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  }
}
const SAVE = JSON.stringify({ clock: { t: 100 } });

test('§41.7 verify: the title\'s move button keeps its icon when it becomes "Bring your API key"', async () => {
  const { fakeUi } = await import('./helpers/fake_dom.mjs');
  await onPage(memStore([['hearthlight.save.v1', SAVE]]), async () => {
    const { TitleScreen } = await import('../src/ui/title.js');
    const ui = fakeUi({ state: 'title' });
    ui.game.save = { hasSave: async () => true };
    ui.game.runtime = { hostPresent: false };
    const t = new TitleScreen(ui);
    t.build();
    t.el.hidden = false;
    await t.checkSave();
    assert.equal(t.moveBtn.hidden, false, 'a game here, no key: the key is offered');
    assert.equal(t.moveBtn.querySelector('.btn-label')?.textContent, 'Bring your API key from localhost:5173');
    assert.ok(t.moveBtn.querySelector('img'), 'the icon is still there');
    assert.match(t.moveBtn.getAttribute('title'), /API key/);
  });
});

test('§41.7 verify: a game here and no key at the old address: the title does not say a key is here', async () => {
  const { fakeUi } = await import('./helpers/fake_dom.mjs');
  const { OLD_ORIGIN, MOVE_TYPE } = await import('../src/core/old_address.js');
  const store = memStore([['hearthlight.save.v1', SAVE]]);
  await onPage(store, async (listeners) => {
    const { TitleScreen } = await import('../src/ui/title.js');
    const ui = fakeUi({ state: 'title' });
    const toasts = [];
    ui.toast = (text) => toasts.push(text);
    ui.game.save = { hasSave: async () => true };
    ui.game.runtime = { hostPresent: false };
    const t = new TitleScreen(ui);
    t.build();
    t.el.hidden = false;
    // The old address keeps a game but no key.
    t.onMove();
    for (const f of listeners.message || []) f({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys: { 'hearthlight.save.v1': SAVE }, hadKey: false } });
    assert.equal(toasts.length, 1, JSON.stringify(toasts));
    assert.doesNotMatch(toasts[0], /so is a key/);
    assert.match(toasts[0], /No API key is kept at localhost:5173/);
    // With a key here as well, it says so.
    store.setItem('hearthlight.apikey.v1', KEY);
    t.onMove();
    for (const f of listeners.message || []) f({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys: { 'hearthlight.save.v1': SAVE }, hadKey: false } });
    assert.match(toasts[1], /so is a key/);
    assert.equal(store.getItem('hearthlight.save.v1'), SAVE, 'the game here is kept');
  });
});

test('§41.7 verify: an old address that keeps nothing says so to the game at once (not "Nothing came … start play.bat")', async () => {
  const { readFile } = await import('node:fs/promises');
  const vm = await import('node:vm');
  const { acceptMove, OLD_ORIGIN } = await import('../src/core/old_address.js');
  const html = await readFile(new URL('../move-save.html', import.meta.url), 'utf8');
  const code = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  const store = { 'other.site': 'x', 'hearthlight.settings.v1': '{}' };
  const ls = { get length() { return Object.keys(store).length; }, key: (i) => Object.keys(store)[i], getItem: (k) => (k in store ? store[k] : null) };
  const posted = [];
  const say = { textContent: '' };
  vm.runInNewContext(code, { window: { opener: { postMessage: (data, to) => posted.push({ data, to }) }, close() {} }, localStorage: ls, document: { getElementById: () => say }, setTimeout: () => 0 });
  assert.match(say.textContent, /No Hearthlight game or key is kept/);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].to, 'http://127.0.0.1:41763', 'to the game\'s own address only');
  assert.equal(JSON.stringify(posted[0].data), JSON.stringify({ type: 'hearthlight-move', keys: {}, hadKey: false }), 'nothing of this address in it');
  const ev = { origin: OLD_ORIGIN, data: posted[0].data };
  assert.equal(acceptMove(ev, memStore()).why, 'no_save', 'title, no game here: "No Hearthlight game or key is kept"');
  assert.equal(acceptMove(ev, memStore([['hearthlight.save.v1', SAVE]])).why, 'has_save', 'title, a game here: the game stays');
  assert.equal(acceptMove(ev, memStore(), { keyOnly: true }).why, 'no_key', 'Settings: "No API key is kept"');
  // Opened by hand (no game window): it only says so.
  say.textContent = '';
  vm.runInNewContext(code, { window: { opener: null, close() {} }, localStorage: ls, document: { getElementById: () => say }, setTimeout: () => 0 });
  assert.match(say.textContent, /No Hearthlight game or key is kept/);
});

test('§41.7 verify: the move is offered only at play.bat\'s exact address, where the move page posts', async () => {
  const { onGameAddress, canOfferMove } = await import('../src/core/old_address.js');
  assert.equal(onGameAddress({ protocol: 'http:', hostname: '127.0.0.1', port: '41763' }), true);
  assert.equal(onGameAddress({ protocol: 'http:', hostname: 'localhost', port: '41763' }), false, 'another address to the browser: nothing would arrive');
  assert.equal(canOfferMove({ protocol: 'http:', hostname: 'localhost', port: '41763' }, memStore()), false);
});

test('§41.7 verify: a key typed and then Forget: nothing kept, and no "API key saved" said', async () => {
  const { fakeUi, buttonsIn } = await import('./helpers/fake_dom.mjs');
  const store = memStore();
  await onPage(store, async () => {
    const { SettingsPanel } = await import('../src/ui/settings_panel.js');
    const ui = fakeUi({ state: 'playing' });
    const toasts = [];
    ui.toast = (text) => toasts.push(text);
    ui.game.settings = { ...DEFAULT_SETTINGS, apiModel: AUTO_MODEL, brain: 'apikey' };
    ui.game.apiKey = '';
    ui.game.runtime = { hostPresent: false };
    const p = new SettingsPanel(ui);
    p.reinitBrain = () => {};
    const block = p.apiKeyBlock();
    const field = block.querySelectorAll('INPUT').find((e) => e.attrs.type === 'password');
    const forget = buttonsIn(block, /Forget/)[0];
    field.value = KEY;
    // The press on Forget: unless it is held back, the browser moves the focus and the field's
    // change fires before Forget's click.
    let held = false;
    for (const f of forget.listeners.mousedown || []) f({ preventDefault: () => (held = true) });
    if (!held) for (const f of field.listeners.change || []) f({});
    forget.click();
    assert.equal(held, true, 'the press keeps the focus in the field');
    assert.equal(store.getItem('hearthlight.apikey.v1'), null, 'no key kept');
    assert.ok(!toasts.some((t) => /API key saved/.test(t)), JSON.stringify(toasts));
    // Typed and left (a click elsewhere): saved, as before.
    field.value = KEY;
    for (const f of field.listeners.change || []) f({});
    assert.equal(store.getItem('hearthlight.apikey.v1'), KEY);
  });
});

test('§41.7: an account with no credit left is told so plainly, and that request is not asked again', async () => {
  const { classifyApiError, offlineWords } = await import('../src/ai/brain/providers.js');
  const credit = 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.';
  assert.equal(classifyApiError({ status: 400, error: { error: { type: 'invalid_request_error', message: credit } }, message: `400 ${credit}` }, {}, KEY).code, 'no_credit');
  assert.match(offlineWords('no_credit'), /no credit left/);
  const api = standinApi({ models: MODELS });
  const p = keyProvider(api);
  api.next(bad(credit));
  await assert.rejects(p.complete({ rules: 'R', task: 'T', schema: {} }), (e) => e.code === 'no_credit');
  assert.equal(api.calls.messages.length, 1, 'not asked again');
  assert.equal(p.rejectedKey, null, 'the key itself is not blocked: credit can be added');
});

// ------------------------------------------------------------------ asked as Antigravity asked

test("§41.7: automatic asks the game's default model first, the way Antigravity's build did (one forced reply tool)", async () => {
  const { isDefaultModel, KEY_MIN_TOKENS } = await import('../src/ai/brain/providers.js');
  const seed = DEFAULT_SETTINGS.apiModel;
  assert.ok(isDefaultModel(seed) && isDefaultModel(`${seed}-20251101`) && !isDefaultModel(`${seed}x`) && !isDefaultModel(`${FAM}standin-new`));
  // Listed by its dated id, among newer models of the family.
  const api = standinApi({ models: [...MODELS, { id: `${seed}-20251101`, capabilities: caps(), forcedTools: true }] });
  const p = keyProvider(api);
  api.next({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'reply', input: { say: 'hello from the tool' } }] });
  const out = await p.complete({ rules: 'RULES', task: 'TASK', schema: { type: 'object' } });
  assert.equal(out.say, 'hello from the tool', 'the reply is the tool input');
  const { body, betas } = api.calls.messages[0];
  assert.equal(body.model, seed, 'the default, by the name the game knows it');
  assert.equal(body.system, 'RULES', 'the rules as a plain string, as Antigravity sent them');
  assert.deepEqual(body.tool_choice, { type: 'tool', name: 'reply' });
  assert.equal(body.tools[0].name, 'reply');
  assert.ok(!body.output_config && betas.length === 0);
  assert.equal(body.max_tokens, KEY_MIN_TOKENS);
  // The list cannot be read: the default all the same.
  const api2 = standinApi({ models: [], listFails: 500 });
  const p2 = keyProvider(api2);
  api2.next({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'reply', input: { say: 'ok' } }] });
  await p2.complete({ rules: 'R', task: 'T', schema: {} });
  assert.equal(api2.calls.messages[0].body.model, seed);
});

test('§41.7: when this key may not use the default, the newest of its family, asked with structured output', async () => {
  const seed = DEFAULT_SETTINGS.apiModel;
  const api = standinApi({ models: [...MODELS, { id: seed, capabilities: caps(), forcedTools: true }] });
  const p = keyProvider(api);
  api.next(new api.Anthropic.PermissionDeniedError(403, null, `model: ${seed} is not available to this key`));
  await assert.rejects(p.complete({ rules: 'R', task: 'T', schema: {} }), (e) => e.code === 'model_denied');
  const out = await p.complete({ rules: 'R', task: 'T', schema: { type: 'object' } });
  assert.ok(out);
  const last = api.calls.messages.at(-1).body;
  assert.equal(last.model, MODELS[0].id, 'the newest of the family next');
  assert.ok(!last.tools && !last.tool_choice && last.output_config?.format, 'structured output, never a forced tool on it');
  // Not listed for this key at all: straight to the newest.
  const api2 = standinApi({ models: MODELS });
  const p2 = keyProvider(api2);
  await p2.complete({ rules: 'R', task: 'T', schema: { type: 'object' } });
  assert.equal(api2.calls.messages[0].body.model, MODELS[0].id);
});

test("§41.7: a background call that fails (ambient talk, the night) never marks the chat offline; what the player asked for does", async () => {
  const { Brain } = await import('../src/ai/brain/brain.js');
  const { BrainError } = await import('../src/ai/brain/providers.js');
  const b = Object.create(Brain.prototype);
  b.lastError = null;
  b.visitNotices = new Map();
  b.now = () => 1000;
  b.noteFailure(new BrainError('timeout'), 'background');
  assert.equal(b.lastError, null, 'background: not offline');
  b.noteFailure(new BrainError('timeout'), 'village');
  assert.equal(b.lastError, 'timeout', 'asked for: offline, with why');
});

test('§41.7: "Test key" asks once down the same path and says what came back, the key never in it', async () => {
  const api = standinApi({ models: MODELS });
  const p = keyProvider(api);
  const ok = await p.probe();
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.ok(ok.ms >= 0);
  const api2 = standinApi({ models: MODELS });
  const p2 = keyProvider(api2);
  api2.next(bad(`invalid model setting for key ${KEY}`));
  api2.next(bad('still no'));
  const no = await p2.probe();
  assert.equal(no.ok, false);
  assert.equal(no.code, 'invalid_request');
  assert.equal(no.status, 400);
  assert.match(no.reason, /still no/);
  assert.doesNotMatch(JSON.stringify(no), new RegExp(KEY));
  // A key the API refused before is still really asked by a test.
  const api3 = standinApi({ models: MODELS });
  const p3 = keyProvider(api3);
  p3.rejectedKey = KEY;
  assert.equal((await p3.probe()).ok, true);
});
