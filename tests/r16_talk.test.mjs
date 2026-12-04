// Round 16, the talk builder's fixes (DESIGN §41.3): the scan's items 6, 7, 8, 9, 15, 16,
// 24, 25, 26, 27, 28, 29, 38 (talk half) and 37 (talk half). Every Claude call here goes to
// a stand-in that answers the way Anthropic's documentation says (tests/standin_claude_api.mjs):
// no real call is ever made, and no model name is written: ids are made up, of the family
// the game's own default belongs to.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

import { makeGame, step, px, put, events, villagers } from './society_world.mjs';
import { standinApi, caps, documentedError } from './standin_claude_api.mjs';
import { DEFAULT_SETTINGS, AUTO_MODEL, SETTINGS_REV, loadSettings, saveSettings } from '../src/core/settings.js';
import { SETTINGS_KEY } from '../src/core/constants.js';
import { ApiKeyProvider, ClaudeAiProvider, ProviderSet, CALL_LIMIT_MS, KEY_CALL_LIMIT_MS, DEEP_CALL_LIMIT_MS, callLimitMs, modelFamily, requestBody, withDeadline, offlineWords, OFFLINE_WORDS } from '../src/ai/brain/providers.js';
import { understand, OVERHEARD_CAP } from '../src/ai/social/player_talk.js';
import { parseMessage } from '../src/ai/brain/nlu.js';
import { TEMPTER_ID } from '../src/story/tempter_data.js';
import { bossForgives, BOSS_FORGIVE } from '../src/ai/boss_forgive.js';
import { partyPlugin } from '../src/core/party.js';

const FAM = modelFamily();
const NEWEST = `${FAM}standin-newest`;
const OLDER = `${FAM}standin-older`;
const OTHER = 'standin-otherfamily-1';
const KEY = 'standin-key-000000000000';
const RESPONSE = { type: 'object', properties: { say: { type: 'string' } }, required: ['say'], additionalProperties: false };

// The Models API as an account with today's models would list it (newest first).
function account(extra = {}) {
  return standinApi({
    models: [
      { id: OTHER, capabilities: caps() },
      { id: NEWEST, capabilities: caps(), allowed_fallback_models: [OLDER] },
      { id: OLDER, capabilities: caps(), forcedTools: true },
    ],
    reply: { say: 'stand-in answer' },
    ...extra,
  });
}

function keyGame(settings = {}) {
  return { apiKey: KEY, settings: { brain: 'apikey', apiModel: AUTO_MODEL, ...settings }, runtime: null };
}

function provider(api, game = keyGame()) {
  return new ApiKeyProvider(game, { loadSdk: async () => ({ default: api.Anthropic }) });
}

// A localStorage for settings.js.
function withStorage(fn) {
  const store = new Map();
  const ls = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const had = globalThis.localStorage;
  globalThis.localStorage = ls;
  try {
    return fn(store);
  } finally {
    if (had === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = had;
  }
}

// ------------------------------------------------------------------ #6, #38: the request

test('#6: settings an older version saved go back to the automatic model; a typed model under the marker stays', () => {
  withStorage((store) => {
    // Version 12 (or the Antigravity build) saved its whole settings object, model and all.
    store.set(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, brain: 'apikey', apiModel: 'some-model-saved-by-an-older-version' }));
    const s = loadSettings();
    assert.equal(s.apiModel, AUTO_MODEL, 'back to automatic, by the marker alone');
    assert.equal(s.brain, 'apikey', 'everything else is kept');
    assert.equal(JSON.parse(store.get(SETTINGS_KEY)).settingsRev, SETTINGS_REV, 'stamped once migrated');
    // The player types a model now: it is kept.
    saveSettings({ ...s, apiModel: 'a-model-the-player-typed' });
    assert.equal(loadSettings().apiModel, 'a-model-the-player-typed');
    // Nothing saved at all: automatic.
    store.clear();
    assert.equal(loadSettings().apiModel, AUTO_MODEL);
  });
  assert.equal(typeof DEFAULT_SETTINGS.apiModel, 'string', 'the pre-existing default string is left as it was');
  assert.ok(FAM.length > 0 && !/\d/.test(FAM), 'the family is the default up to its first digit');
});

test('#6, #38: the request every current model accepts: no forced tool, structured output, the newest model of the family', async () => {
  const api = account();
  const p = provider(api);
  const out = await p.complete({ rules: 'RULES', task: 'TASK', schema: RESPONSE });
  assert.equal(out.say, 'stand-in answer');
  const { body, betas } = api.calls.messages[0];
  assert.equal(body.model, NEWEST, 'automatic: newest first, same family, never another family');
  assert.ok(!('tool_choice' in body) && !('tools' in body), 'no forced tool (a 400 on current models)');
  assert.deepEqual(body.output_config.format, { type: 'json_schema', schema: RESPONSE });
  assert.equal(body.output_config.effort, 'low', 'effort only because the Models API lists it');
  assert.deepEqual(betas, ['server-side-fallback-2026-07-01'], 'fallbacks only where the model lists allowed fallbacks');
  assert.equal(body.fallbacks, 'default');
  assert.deepEqual(body.system, [{ type: 'text', text: 'RULES', cache_control: { type: 'ephemeral' } }]);
  for (const k of ['temperature', 'top_p', 'top_k', 'thinking']) assert.ok(!(k in body), k);
  // The choice is kept for the session: a second call does not list the models again.
  await p.complete({ rules: 'R', task: 'T', schema: RESPONSE });
  assert.equal(api.calls.lists.length, 1);
  assert.equal(api.calls.messages[1].body.model, NEWEST);
  // The base game's forced tool_choice is what the stand-in refuses (the bug, scan #6).
  assert.match(documentedError({ model: NEWEST, tool_choice: { type: 'tool', name: 'reply' }, tools: [{ name: 'reply' }] }, { model: api.models.get(NEWEST) })?.message || '', /tool_choice/);
});

test('#38: every kind of current model accepts the request (capabilities from the Models API decide the extras)', async () => {
  const kinds = [
    { id: `${FAM}kind-a`, capabilities: caps() },
    { id: `${FAM}kind-b`, capabilities: caps({ effort: false }) },
    { id: `${FAM}kind-c`, capabilities: caps({ structured: false }) },
    { id: `${FAM}kind-d`, capabilities: caps({ effort: false, structured: false }), forcedTools: true },
    { id: `${FAM}kind-e`, capabilities: null },
  ];
  for (const betaEnabled of [true, false]) {
    const api = standinApi({ models: kinds.map((k) => ({ ...k, allowed_fallback_models: [`${FAM}kind-a`] })), betaEnabled, reply: { say: 'ok' } });
    for (const k of kinds) {
      const p = provider(api, keyGame({ apiModel: k.id }));
      const out = await p.complete({ rules: 'R', task: 'T', schema: RESPONSE });
      assert.equal(out.say, 'ok', `${k.id} (beta ${betaEnabled})`);
    }
    // A model the list does not know (an alias, a dated id): the plain shape plus structured output.
    const body = requestBody({ model: 'unlisted', rules: 'R', task: 'T', schema: RESPONSE, caps: null });
    assert.deepEqual(Object.keys(body).sort(), ['max_tokens', 'messages', 'model', 'output_config', 'system']);
  }
});

test('#6: the list unreadable: the default string itself; a typed model is respected and never replaced', async () => {
  const api = account({ listFails: 403 });
  const p = provider(api);
  await assert.rejects(p.complete({ rules: 'R', task: 'T', schema: RESPONSE }), (e) => e.code === 'model_denied');
  assert.equal(api.calls.messages[0].body.model, DEFAULT_SETTINGS.apiModel, 'falls back to the default string');
  const api2 = account();
  const typed = provider(api2, keyGame({ apiModel: OLDER }));
  await typed.complete({ rules: 'R', task: 'T', schema: RESPONSE });
  assert.equal(api2.calls.messages[0].body.model, OLDER);
});

// ------------------------------------------------------------------ #27: one try, a limit per path

test('#27 (with §41.7): one try, a limit on every path (quick 25 s, deeper 90 s, a key 60 s); then the offline mind (a timeout, not a retry)', async (t) => {
  const api = account();
  const p = provider(api);
  await p.complete({ rules: 'R', task: 'T', schema: RESPONSE });
  assert.equal(api.calls.clients[0].maxRetries, 0);
  assert.equal(api.calls.clients[0].timeout, KEY_CALL_LIMIT_MS);
  assert.equal(CALL_LIMIT_MS, 25000);
  assert.equal(DEEP_CALL_LIMIT_MS, 90000);
  assert.equal(KEY_CALL_LIMIT_MS, 60000);
  assert.equal(callLimitMs('claude.ai', 'quick'), 25000);
  assert.equal(callLimitMs('claude.ai', 'default'), 90000);
  assert.equal(callLimitMs('api', 'quick'), 60000);
  // The deadline itself.
  await assert.rejects(withDeadline(null, 30, () => new Promise(() => {})), (e) => e.code === 'timeout');
  // A hung key call and hung claude.ai calls all give up at their limits, and not before.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const hung = provider(account({ hang: true }));
  hung._models = { key: KEY, list: [] };
  const a = hung.complete({ rules: 'R', task: 'T', schema: RESPONSE });
  const sample = Object.assign(() => new Promise(() => {}), { json: () => new Promise(() => {}) });
  const b = new ClaudeAiProvider({ sample }).complete({ rules: 'R', task: 'T' });
  const c = new ClaudeAiProvider({ sample }).complete({ rules: 'R', task: 'T', tier: 'default' });
  const settled = { a: false, c: false };
  a.catch(() => {}).finally(() => (settled.a = true));
  c.catch(() => {}).finally(() => (settled.c = true));
  for (let i = 0; i < 10; i++) await Promise.resolve();
  t.mock.timers.tick(CALL_LIMIT_MS + 5);
  await assert.rejects(b, (e) => e.code === 'timeout');
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(settled.a, false, 'a key call is still waited for at 25 s');
  t.mock.timers.tick(KEY_CALL_LIMIT_MS - CALL_LIMIT_MS);
  await assert.rejects(a, (e) => e.code === 'timeout');
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(settled.c, false, 'deeper thought is still waited for at 60 s');
  t.mock.timers.tick(DEEP_CALL_LIMIT_MS - KEY_CALL_LIMIT_MS);
  await assert.rejects(c, (e) => e.code === 'timeout');
});

// ------------------------------------------------------------------ #28: model not allowed

test('#28: "model not allowed" has its own code, never blocks the key; another model clears it; automatic skips it', async () => {
  const api = account();
  api.models.get(NEWEST).forbidden = true; // listed, but this key may not use it (403)
  const game = keyGame();
  const p = provider(api, game);
  await assert.rejects(p.complete({ rules: 'R', task: 'T', schema: RESPONSE }), (e) => e.code === 'model_denied');
  assert.equal(p.rejectedKey, null, 'the key is not blocked');
  assert.equal(p.available(), true);
  const out = await p.complete({ rules: 'R', task: 'T', schema: RESPONSE });
  assert.equal(out.say, 'stand-in answer');
  assert.equal(api.calls.messages.at(-1).body.model, OLDER, 'automatic skips the refused model');
  // A typed model the key may not use: blocked until the model changes.
  game.settings.apiModel = NEWEST;
  await assert.rejects(p.complete({ rules: 'R', task: 'T', schema: RESPONSE }), (e) => e.code === 'model_denied');
  assert.equal(p.available(), false);
  game.settings.apiModel = OLDER;
  assert.equal(p.available(), true, 'changing the model clears it');
  assert.match(offlineWords('model_denied'), /model/i);
});

// ------------------------------------------------------------------ #6, #7: notices and the offline mark

test('#6, #7: a refused request falls back with a plain notice: no raw JSON, never "check the model name"; the chat says offline', async () => {
  const g = makeGame({ hour: 12 });
  g.apiKey = KEY;
  g.settings.brain = 'apikey';
  g.settings.apiModel = AUTO_MODEL;
  const lines = [];
  g.ui = { chat: { addMessage: (m) => lines.push(m) } };
  const api = account({ status: { code: 400, message: 'tool_choice: type "tool" and "any" are not supported for this model.' } });
  g.brain.providers.api.loadSdk = async () => ({ default: api.Anthropic });
  const L = g.companion;
  put(L, g.player.x + 20, g.player.y);
  const r = await g.brain.handlePlayerMessage('How are you?');
  assert.equal(r.provider, 'local');
  const sys = lines.filter((m) => m.from === 'system').map((m) => m.text).join(' | ');
  assert.ok(sys.length, 'a notice');
  assert.ok(!/\{|\}/.test(sys), `no raw JSON: ${sys}`);
  assert.ok(!/model name/i.test(sys), `never blames the model name: ${sys}`);
  const reply = lines.find((m) => m.from === 'lyra');
  assert.ok(reply?.offline, 'her reply carries why the offline mind answered');
  const st = g.brain.status();
  assert.equal(st.offline, true);
  assert.ok(!/claude/i.test(st.label), `the label never says Claude while offline: ${st.label}`);
});

test('#7: why no AI answers: no key, claude.ai withholding sample, starting, chosen offline', () => {
  const ps = (settings, runtime, apiKey = '') => new ProviderSet({ settings, runtime, apiKey });
  assert.equal(ps({ brain: 'auto' }, null).offlineReason(), 'no_key');
  assert.equal(ps({ brain: 'local' }, null).offlineReason(), 'chosen');
  assert.equal(ps({ brain: 'auto' }, { hostPresent: true, resolved: true, sample: null }).offlineReason(), 'withheld');
  assert.equal(ps({ brain: 'auto' }, { hostPresent: true, resolved: false, sample: null }).offlineReason(), 'starting');
  assert.equal(ps({ brain: 'auto' }, { hostPresent: true, resolved: true, sample: () => {} }).offlineReason(), null);
  assert.equal(ps({ brain: 'apikey' }, { hostPresent: true, resolved: true, sample: () => {} }, 'standin-key').offlineReason(), 'key_in_host');
  for (const code of Object.keys(OFFLINE_WORDS)) assert.ok(!/\{|model name/i.test(OFFLINE_WORDS[code]), code);
});

test('#7: a villager whose Claude call fails answers with their own words and the same notice as Lyra', async () => {
  const g = makeGame({ hour: 12 });
  g.apiKey = KEY;
  g.settings.brain = 'apikey';
  g.settings.apiModel = AUTO_MODEL;
  const api = account({ status: { code: 529, message: 'Overloaded' } });
  g.brain.providers.api.loadSdk = async () => ({ default: api.Anthropic });
  const bram = g.entities.get('bram');
  put(bram, g.player.x + 18, g.player.y);
  bram.think = () => {};
  const r = await g.village.playerSays(bram, 'How are you today?');
  assert.ok(r.lines.length, 'their own rules answer');
  assert.equal(r.source, 'local');
  assert.ok(r.offline, 'marked offline');
  assert.ok(r.notice && !/\{/.test(r.notice), `the notice: ${r.notice}`);
  assert.equal(g.brain.status().offline, true, 'the header shows offline too');
  // Claude answers again: the mark goes.
  api.calls.messages.length = 0;
  const ok = account();
  g.brain.providers.api._client = null;
  g.brain.providers.api._sdk = null;
  g.brain.providers.api._sdkPromise = null;
  g.brain.providers.api.loadSdk = async () => ({ default: ok.Anthropic });
  ok.next({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ say: 'Fine, thanks.', silent: null, action: null, act: null, mood: 'warm', opinion_delta: 0, learned: [], rumor_told: null, rumor: null, name: null, memory: null, asked: null, commit: null }) }] });
  const r2 = await g.village.playerSays(bram, 'Good to hear.');
  assert.equal(r2.offline, null);
  assert.equal(g.brain.status().offline, false);
});

// ------------------------------------------------------------------ #8

test('#8: said aloud next to Lyra: no "Nobody answers" when she will answer', async () => {
  const { Chat } = await import('../src/ui/chat.js');
  const rows = [];
  const c = Object.create(Chat.prototype);
  Object.assign(c, { game: { settings: { textSpeed: 1 }, brain: { handlePlayerMessage: async () => ({ say: 'I heard you.', provider: 'local' }), offlineCode: () => 'no_key' } }, unsaid: new Map(), offlineRun: new Map() });
  c.pushVillager = (id, m) => rows.push(m.text);
  c.targetName = (id) => (id === 'lyra' || id === '__lyra__' ? 'Lyra' : id);
  c.refreshPeople = () => {};
  c.entity = () => null;
  c.aloudReplied({ hearers: [{ id: 'lyra', how: 'clear' }], replies: [], lyra: 'answer' }, 'hear me');
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(!rows.some((t) => /nobody answers/i.test(t)), rows.join(' | '));
  assert.ok(rows.some((t) => /I heard you/.test(t)), 'her answer comes');
  rows.length = 0;
  c.aloudReplied({ hearers: [{ id: 'bram', how: 'clear' }], replies: [], lyra: null }, 'hello');
  assert.ok(rows.some((t) => /nobody answers/i.test(t)), 'when nobody will, it says so');
});

// ------------------------------------------------------------------ #24, #25, #26

test('#24: "spare you" is a threat only with a condition', () => {
  const threat = (t) => understand(t).intents.has('threat');
  for (const t of ["hear me and I'll spare you", "I'll spare you if you kneel", 'Kneel and I will spare your life', 'spare you, unless you run', 'do as I say or else']) assert.ok(threat(t), t);
  for (const t of ["Don't worry, I'll spare you.", "I'll spare you the details", "I'll spare you the trouble", 'I will never hurt you', 'Spare you a coin?']) assert.ok(!threat(t), t);
});

test('#24: offline, a kind "I\'ll spare you" costs nothing; said with a condition, it is a threat', async () => {
  const g = makeGame({ hour: 12 });
  const bram = g.entities.get('bram');
  put(bram, g.player.x + 18, g.player.y);
  bram.think = () => {};
  const before = bram.opinionOfPlayer;
  const r = await g.village.playerSays(bram, "Don't worry, I'll spare you the details.");
  assert.notEqual(r.intent, 'threat');
  assert.ok(bram.opinionOfPlayer >= before - 1, `${before} -> ${bram.opinionOfPlayer}`);
  const r2 = await g.village.playerSays(bram, "hear me and I'll spare you");
  assert.equal(r2.intent, 'threat');
});

test('#25: offline villagers answer "What is your name?" and "Where is the smithy / chapel?"', async () => {
  const g = makeGame({ hour: 12 });
  const elda = g.entities.get('elda');
  put(elda, g.player.x + 18, g.player.y);
  elda.think = () => {};
  const n = await g.village.playerSays(elda, 'What is your name?');
  assert.equal(n.intent, 'whoami');
  assert.ok(/elda/i.test(n.lines.join(' ')), n.lines.join(' '));
  for (const [q, place] of [['Where is the smithy?', /smithy/i], ['Where can I find the chapel?', /chapel/i]]) {
    const r = await g.village.playerSays(elda, q);
    assert.equal(r.intent, 'where', q);
    assert.ok(place.test(r.lines.join(' ')) && /(north|south|east|west|standing in it)/i.test(r.lines.join(' ')), `${q} -> ${r.lines.join(' ')}`);
  }
});

test('#26: offline Lyra answers a threat in her own voice, and it costs trust', async () => {
  const g = makeGame({ hour: 12 });
  const L = g.companion;
  put(L, g.player.x + 20, g.player.y);
  assert.equal(parseMessage("hear me and I'll spare you", {}).clauses[0].intent?.id, 'social.threat');
  assert.equal(parseMessage("I'll spare you the details", {}).clauses[0].intent?.id ?? null, null);
  const rel = () => L.mind.relationships.get('player');
  const trust0 = rel()?.trust ?? 0;
  const r = await g.brain.handlePlayerMessage("hear me and I'll spare you");
  assert.ok(r.say && !/i'll think about that/i.test(r.say), r.say);
  assert.ok((rel()?.trust ?? 0) < trust0, 'trust falls');
});

// ------------------------------------------------------------------ #29

test('#29: words heard aloud go to a short list of their own; what Bram knew of you survives a crowded square', async () => {
  const g = makeGame({ hour: 12 });
  const P = g.player;
  put(P, px(60), px(40));
  const near = villagers(g).filter((v) => !v.child && v.profile && !['tansy', 'pip'].includes(v.id)).slice(0, 6);
  near.forEach((v, i) => {
    put(v, P.x + 14 + (i % 3) * 10, P.y + Math.floor(i / 3) * 12);
    v.think = () => {};
  });
  const bram = near.find((v) => v.id === 'bram') || near[0];
  const { addNote, notesOf, overheardOf } = await import('../src/ai/social/player_talk.js');
  addNote(g.village, bram.id, 'you helped me carry the iron', 3);
  addNote(g.village, bram.id, 'you asked about my daughter', 2);
  for (const line of ['Good morning, Hearthvale!', 'Has anyone seen Maren?', 'Can anyone help me?', 'What a fine day!']) {
    await g.village.sayAloud(line);
    step(g, 0.5);
  }
  const notes = notesOf(g.village, bram.id).map((n) => n.text);
  assert.ok(notes.some((t) => /carry the iron/.test(t)) && notes.some((t) => /daughter/.test(t)), notes.join(' | '));
  assert.ok(!notes.some((t) => /said aloud to everyone nearby/.test(t)), 'nobody else\'s words among the notes about you');
  for (const v of near) assert.ok(overheardOf(g.village, v.id).length <= OVERHEARD_CAP);
  const heard = (g.companion.mind.memory.all?.() || []).filter((m) => m.type === 'overheard');
  assert.ok(heard.length <= 8, `Lyra's overheard memories are capped: ${heard.length}`);
  // A save from before round 16: overheard notes move to the list.
  const { cleanYou } = await import('../src/ai/social/player_talk.js');
  const y = cleanYou({ notes: { bram: [{ text: 'Elda said aloud to everyone nearby: "Lovely day"', day: 1, t: 1, w: 1 }, { text: 'you were kind', day: 1, t: 2, w: 2 }] } });
  assert.deepEqual(y.notes.bram.map((n) => n.text), ['you were kind']);
  assert.equal(y.overheard.bram[0].who, 'Elda');
});

// ------------------------------------------------------------------ #9: the tempter

function atGate() {
  const g = makeGame({ hour: 22 });
  g.flags.bosses = { varek: { defeated: true, shards: {} } };
  for (const v of villagers(g)) v.think = () => {};
  step(g, 2);
  const V = g.villain;
  assert.ok(V.tempter, 'he waits at the gate');
  return { g, V, t: V.tempter };
}

test('#9: after his offer, plain consent seals it: yes / I agree / asking for his power ask now or after; "before"/"after" answer "Choose."', async () => {
  for (const [words, then, want] of [
    ['yes', 'after', 'after'],
    ['I agree', 'now', 'before'],
    ['agreed', 'after', 'after'],
    ['fine', 'before', 'before'],
    ['yes please', 'later', 'after'],
    ['teach me the spell', 'after', 'after'],
    ['give me the power', 'now, as a debt', 'before'],
  ]) {
    const { g, V, t } = atGate();
    await g.village.playerSays(t, 'Who are you?');
    assert.ok(V.state.offered, 'his offer is made');
    const r1 = await g.village.playerSays(t, words);
    assert.equal(V.state.pact, null, `${words}: not yet, he asks when`);
    assert.ok(/now|after|choose/i.test(r1.lines.join(' ')), r1.lines.join(' '));
    await g.village.playerSays(t, then);
    assert.equal(V.state.pact, want, `${words} then ${then}`);
    assert.equal(events(g, 'pact_sealed').length, 1);
  }
  for (const [answer, want] of [['before', 'before'], ['after', 'after'], ['Teach me now. (a debt)', 'before'], ['Teach me after.', 'after']]) {
    const { g, V, t } = atGate();
    await g.village.playerSays(t, 'hello');
    await g.village.playerSays(t, answer);
    assert.equal(V.state.pact, want, answer);
  }
  // No, and the children: never a pact.
  for (const words of ['no', "I don't agree", 'yes, and the children too']) {
    const { g, V, t } = atGate();
    await g.village.playerSays(t, 'hello');
    await g.village.playerSays(t, words);
    assert.equal(V.state.pact, null, words);
  }
});

test('#9: his choices are chips in his chat', () => {
  const { V } = atGate();
  V.state.offered = true;
  assert.ok(V.isTempter(TEMPTER_ID));
  const chips = V.chatChips();
  assert.ok(chips.includes('Teach me now. (a debt)') && chips.includes('Teach me after.') && chips.includes('No.'), chips.join(' | '));
  for (const c of chips) assert.notEqual(V.readConsent(c), 'yes', `a chip is never ambiguous: ${c}`);
  V.state.consenting = true;
  assert.deepEqual(V.chatChips().map((c) => V.readConsent(c)), ['before', 'after', 'no']);
});

test('#9: with Claude, his voiced acceptance and the game agree', async () => {
  // A stand-in Claude that accepts in words and says so in "accepts".
  const answer = { say: 'Then after. Go gently; they sleep.', silent: null, accepts: 'after' };
  const { g, V, t } = atGate();
  V.state.offered = true;
  const fake = { id: 'api', complete: async () => answer };
  g.village.provider = () => fake;
  await g.village.playerSays(t, 'I suppose I could live with that.');
  assert.equal(V.state.pact, 'after', 'his acceptance seals it');
  // Claude claims a bargain the game did not seal: the claim is not used.
  const b = atGate();
  b.V.state.offered = true;
  b.g.village.provider = () => ({ id: 'api', complete: async () => ({ say: 'It is done. You owe me now.', silent: null, accepts: null }) });
  const r = await b.g.village.playerSays(b.t, 'Tell me about the shrine.');
  assert.equal(b.V.state.pact, null);
  assert.ok(!/it is done|owe me now/i.test(r.lines.join(' ')), r.lines.join(' '));
  // The brief tells Claude what is open.
  assert.match(b.V.task('maybe', null), /"accepts"/);
});

// ------------------------------------------------------------------ #15, #16: forgiveness

function bossFight(g) {
  const boss = { id: 'standin_boss', x: g.player.x + 40, y: g.player.y, hp: 100, maxHp: 100 };
  g.bosses = { active: { id: 'varek', boss, t: 0 }, update() {}, get() { return null; } };
  return boss;
}

test('#15: a villager companion forgives the first stray sword hits in a boss fight, then leaves as before', () => {
  const g = makeGame({ hour: 12 });
  if (!g.party) g.plugins.register(partyPlugin);
  put(g.player, px(97), px(103));
  const bram = g.entities.get('bram');
  bram.opinionOfPlayer = 70;
  put(bram, g.player.x + 16, g.player.y);
  g.party.invite(bram);
  assert.equal(g.party.holderId, 'bram');
  bossFight(g);
  for (let i = 0; i < BOSS_FORGIVE; i++) {
    bram.hp = bram.maxHp;
    g.combat.damage(g.player, bram, 3, { exact: true, crit: false, kind: 'melee' });
    step(g, 1);
    assert.equal(g.party.holderId, 'bram', `stray hit ${i + 1} forgiven`);
  }
  bram.hp = bram.maxHp;
  g.combat.damage(g.player, bram, 3, { exact: true, crit: false, kind: 'melee' });
  step(g, 1);
  assert.equal(g.party.holderId, null, 'more blows count: he leaves');
});

test('#16: Lyra lives for herself: hit on purpose 8 times in a boss fight, she defends herself and judges', () => {
  const g = makeGame({ hour: 12 });
  const L = g.companion;
  const P = g.player;
  put(P, px(60), px(40));
  put(L, P.x + 16, P.y);
  bossFight(g);
  const ledger = () => L.mind.autonomy?.ledger || [];
  const deeds0 = ledger().length;
  for (let i = 0; i < 8; i++) {
    L.hp = L.maxHp;
    g.combat.damage(P, L, 4, { kind: 'melee' });
    step(g, 1.5);
  }
  assert.ok(L.behavior.stance === 'self_defense' || !!L.behavior.fightBack, `she defends herself: ${L.behavior.stance}`);
  const deeds = ledger().slice(deeds0).map((d) => d.deed || d.kind || d.id);
  assert.ok(deeds.some((k) => /hit_lyra/.test(String(k))), `on her ledger: ${deeds.join(',')}`);
  // One or two strays are forgiven: the first blow of a fresh fight is no deed.
  const g2 = makeGame({ hour: 12 });
  put(g2.player, px(60), px(40));
  put(g2.companion, g2.player.x + 16, g2.player.y);
  bossFight(g2);
  assert.equal(bossForgives(g2, g2.companion, {}), true);
});
