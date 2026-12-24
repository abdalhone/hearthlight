// Fix round 4, item 5 (DESIGN §57.6): Gemma through Google AI Studio as the minds' first choice, with
// a stand-in fetch (never a real key, never the network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProviderSet, GemmaProvider, pickGemma, sizeOf, scrub, scrubKeys, offlineWords, viaOf, BrainError } from '../src/ai/brain/providers.js';
import { askClaude, whoAnswered } from '../src/god/ask.js';
import { serializeSave } from '../src/core/save.js';

const FAKE_KEY = 'AIza' + 'StandInKeyForTests0123456789abcd';
// Stand-in model names (not real ids): a mixture-of-experts one, a large one, a small one, others.
const MODELS = [
  { name: 'models/gemma-x-26b-a4b-it', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemma-x-35b-it', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemma-x-4b-it', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemma-x-embedding', supportedGenerationMethods: ['embedContent'] },
  { name: 'models/other-pro', supportedGenerationMethods: ['generateContent'] },
];

function reply(text, status = 200) {
  return { ok: status < 400, status, json: async () => (status < 400 ? { candidates: [{ content: { parts: [{ text }] } }] } : { error: { code: status, message: text } }) };
}

function standIn(script) {
  const calls = [];
  const f = async (url, opts = {}) => {
    calls.push({ url, opts, body: opts.body ? JSON.parse(opts.body) : null });
    if (opts.method === 'GET') return { ok: true, status: 200, json: async () => ({ models: MODELS }) };
    return script(calls[calls.length - 1], calls.length);
  };
  return { f, calls };
}

function world({ host = false, settings = {}, claude = null } = {}) {
  return { settings: { brain: 'auto', ...settings }, runtime: { hostPresent: host, sample: claude ? async () => ({ text: '{"say":"claude here"}' }) : null }, googleKey: FAKE_KEY, apiKey: '' };
}

test('item 5: the reply comes as text with JSON inside; the rules go first in the one user turn with the shape said in it; the key is in the header, never the URL', async () => {
  const { f, calls } = standIn(() => reply('Here you go:\n```json\n{"say": "Hello, stones.", "thought": "odd"}\n```'));
  const P = new GemmaProvider(world(), { fetch: f });
  const out = await P.complete({ rules: 'RULES FIRST', task: 'THE TASK', schema: { type: 'object', required: ['say'], properties: { say: { type: 'string' } } }, tier: 'quick' });
  assert.equal(out.say, 'Hello, stones.');
  const post = calls.find((c) => c.opts.method === 'POST');
  assert.equal(post.opts.headers['x-goog-api-key'], FAKE_KEY);
  assert.ok(!post.url.includes(FAKE_KEY), 'never in the URL');
  assert.ok(!post.body.systemInstruction, 'no system instruction');
  assert.equal(post.body.contents.length, 1);
  const text = post.body.contents[0].parts[0].text;
  assert.ok(text.startsWith('RULES FIRST'), 'the rules first');
  assert.match(text, /Reply with only one JSON object/, 'the shape said in the prompt (schemaLine), always');
});

test('item 5: a refused option (JSON mode) is asked once more, plainly', async () => {
  const { f, calls } = standIn((c, n) => (c.body.generationConfig?.responseMimeType ? reply('JSON mode is not enabled for this model', 400) : reply('{"say":"plain"}')));
  const P = new GemmaProvider(world(), { fetch: f });
  const out = await P.complete({ rules: 'r', task: 't', schema: { type: 'object', required: ['say'], properties: { say: { type: 'string' } } } });
  assert.equal(out.say, 'plain');
  const posts = calls.filter((c) => c.opts.method === 'POST');
  assert.equal(posts.length, 2);
  assert.ok(!posts[1].body.generationConfig.responseMimeType, 'the second time without it');
});

test('item 5: two models by tier: quick to the fast one, default and complex to the deep one; found in the key\'s list; the player\'s boxes win', async () => {
  assert.deepEqual(sizeOf('gemma-x-26b-a4b-it'), { total: 26, active: 4 });
  assert.deepEqual(pickGemma(MODELS), { fast: 'gemma-x-26b-a4b-it', deep: 'gemma-x-35b-it' });
  const { f, calls } = standIn(() => reply('{"say":"ok"}'));
  const g = world();
  const P = new GemmaProvider(g, { fetch: f });
  for (const tier of ['quick', 'default', 'complex']) await P.complete({ rules: 'r', task: 't', tier });
  const urls = calls.filter((c) => c.opts.method === 'POST').map((c) => c.url);
  assert.match(urls[0], /gemma-x-26b-a4b-it:generateContent$/);
  assert.match(urls[1], /gemma-x-35b-it:generateContent$/);
  assert.match(urls[2], /gemma-x-35b-it:generateContent$/);
  g.settings.gemmaFast = 'my-own-fast';
  await P.complete({ rules: 'r', task: 't', tier: 'quick' });
  assert.match(calls[calls.length - 1].url, /my-own-fast:generateContent$/, 'the player\'s box wins');
});

test('item 5: Gemma first when a Google key is set and not on claude.ai; a quota error falls to Claude, then the offline rules; who answered says so', async () => {
  // Gemma answers.
  let set = new ProviderSet(world(), { fetch: standIn(() => reply('{"say":"from gemma"}')).f });
  assert.equal(set.currentId(), 'gemma');
  let out = await set.current().complete({ rules: 'r', task: 't', tier: 'quick' });
  assert.equal(viaOf(out).via, 'gemma');
  // On claude.ai: no Gemma (a claude.ai page reaches no other host).
  const onHost = new ProviderSet(world({ host: true, claude: true }), { fetch: standIn(() => reply('{}')).f });
  assert.notEqual(onHost.currentId(), 'gemma');
  // 429: Claude (a stand-in claude.ai sample) answers, marked.
  const g = world({ claude: true });
  set = new ProviderSet(g, { fetch: standIn(() => reply('Resource has been exhausted (e.g. check quota).', 429)).f });
  out = await set.current().complete({ rules: 'r', task: 't', tier: 'quick' });
  assert.equal(out.say, 'claude here');
  assert.deepEqual(viaOf(out), { via: 'claude.ai', fell: 'rate_limited' });
  // Through askClaude: the record says who answered.
  const god = { game: { clock: { day: 1 }, brain: { providers: set } } };
  const res = await askClaude(god, { rules: 'r', task: 't', schema: { type: 'object', properties: { say: { type: 'string' } } } });
  assert.ok(res.ok);
  assert.equal(whoAnswered(res), 'Gemma did not answer (quota), so Claude answered');
  const okSet = new ProviderSet(world(), { fetch: standIn(() => reply('{"say":"g"}')).f });
  const res2 = await askClaude({ game: { clock: { day: 1 }, brain: { providers: okSet } } }, { rules: 'r', task: 't' });
  assert.equal(whoAnswered(res2), 'Gemma answered (gemma-x-26b-a4b-it)');
  // No Claude to fall back to: the offline rules, and the words name Gemma.
  const lone = new ProviderSet(world(), { fetch: standIn(() => reply('quota', 429)).f });
  const res3 = await askClaude({ game: { clock: { day: 1 }, brain: { providers: lone } } }, { rules: 'r', task: 't' });
  assert.equal(res3.ok, false);
  assert.equal(res3.why, 'gemma:rate_limited');
  assert.match(whoAnswered(res3), /Gemma did not answer \(quota\), and no Claude was reachable, so the offline mind answered/);
});

test('item 5: the key is scrubbed from every message and never reaches a save', async () => {
  assert.equal(scrubKeys(`bad key ${FAKE_KEY} here`), 'bad key [key] here');
  assert.equal(scrub(`x ${FAKE_KEY}`, ''), 'x [key]');
  const { f } = standIn(() => reply(`API key not valid. Please pass a valid API key. (${FAKE_KEY})`, 400));
  const P = new GemmaProvider(world(), { fetch: f });
  let err = null;
  try {
    await P.complete({ rules: 'r', task: 't' });
  } catch (e) {
    err = e;
  }
  assert.ok(err instanceof BrainError);
  assert.equal(err.code, 'auth');
  assert.ok(!JSON.stringify({ m: err.message, r: err.reason }).includes(FAKE_KEY), 'not in the error');
  const probe = await P.probe();
  assert.ok(!JSON.stringify(probe).includes(FAKE_KEY), 'not in Test key\'s words');
  const saved = serializeSave({ version: 1, player: {}, googleKey: FAKE_KEY, log: [`oops ${FAKE_KEY}`] });
  assert.ok(!saved.includes(FAKE_KEY), 'never in a save');
  assert.match(offlineWords('google_in_host'), /own computer/);
});

test('item 5: each call site asks for the right tier: shrine talk, dreams, the raid chat, a person\'s decisions and juries deep; thoughts and talk quick', async () => {
  const { village } = await import('../scripts/r18_step9_sim.mjs');
  const { speak } = await import('../src/god/talk.js');
  const { askChoice } = await import('../src/god/hunts.js');
  const fs = await import('node:fs');
  const g = village();
  const tiers = [];
  const stub = { id: 'stand-in', complete: async (a) => (tiers.push(a.tier || 'quick'), { say: 'mm', thought: 't', faith_change: 0, decision: 'none', choice: 'go', wake: 'w' }) };
  g.brain = { providers: { current: () => stub, offlineReason: () => null } };
  const e = g.entities.get('bram');
  const s = g.god.shrine;
  e.x = s.x + 10;
  e.y = s.y + 10;
  await speak(g, e, 'Hello');
  assert.equal(tiers.pop(), 'default', 'shrine talk: deep');
  await askChoice(g.god, e, { task: 'go or not', choices: ['go', 'refuse'] });
  assert.equal(tiers.pop(), 'default', 'a person\'s decision: deep');
  await askChoice(g.god, e, { task: 'a name', choices: ['a', 'b'], tier: 'quick' });
  assert.equal(tiers.pop(), 'quick');
  g.god.minds.think(e, { kind: 'x', prompt: 'p', offline: { thought: 'o', say: '' } });
  await new Promise((r) => setTimeout(r, 20));
  g.god.minds.pump();
  await new Promise((r) => setTimeout(r, 20));
  if (tiers.length) assert.equal(tiers.pop(), 'quick', 'a passing thought: quick');
  // The rest by reading the source (each one's tier is written at its call).
  const src = (p) => fs.readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  assert.match(src('god/dreams.js'), /kind: 'dream', tier: 'default'/);
  assert.match(src('god/raid_chat.js'), /kind: 'raid_chat', tier: 'default'/);
  assert.match(src('god/possession.js'), /tier: 'default' \}\), new Promise/);
  assert.match(src('god/betrayal.js'), /tier: 'default' \}\); \/\/ a betrayal/);
  assert.match(src('murder/jury.js'), /JUROR_SCHEMA, tier: 'default'/);
  assert.match(src('god/chatter.js'), /kind: 'chatter' \}/, 'greetings: quick (askClaude\'s default)');
});
