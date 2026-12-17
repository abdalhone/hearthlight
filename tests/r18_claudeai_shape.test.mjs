// The author played on claude.ai and every answer at the stones came from the offline rules,
// marked "Claude didn't accept how the game asked". claude.ai enforces no schema, and the god
// game's prompts left the reply's key names to the schema alone, so Claude named the keys its own
// way and the game could not use the reply. Now the shape is said in the prompt on claude.ai; a
// reply in the wrong form is called that; the claude.ai usage limit and an account out of credit
// are named; and a request Claude refused shows Claude's own short reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ClaudeAiProvider, schemaLine, toBrainError, offlineWords, BrainError, NO_CREDIT_RE } from '../src/ai/brain/providers.js';
import { askClaude, whoAnswered } from '../src/god/ask.js';

const SHRINE = {
  type: 'object',
  properties: { say: { type: 'string' }, thought: { type: 'string' }, faith_change: { type: 'integer' }, decision: { type: 'string', enum: ['none', 'follow', 'leave'] } },
  required: ['say', 'thought', 'faith_change', 'decision'],
  additionalProperties: false,
};

// A stand-in for claude.ai's sample.json that, like the real Claude without a schema, can only use
// the key names the prompt tells it; told none, it answers in its own words.
function standinSample(log) {
  return {
    json: async (prompt) => {
      log.push(prompt);
      if (/"say"/.test(prompt) && /"thought"/.test(prompt)) return { say: 'I hear you, stones.', thought: 'Real.', faith_change: 4, decision: 'none' };
      return { response: 'I hear you, stones.', inner_thought: 'Real.', faith_change: 4, decision: 'none' };
    },
  };
}

const god = (provider) => ({ game: { clock: { day: 1 }, brain: { providers: { current: () => provider, offlineReason: () => null } } } });

test('claude.ai: a call with a schema says the exact key names in the prompt, and the shrine reply is usable', async () => {
  const log = [];
  const p = new ClaudeAiProvider({ sample: standinSample(log) });
  const out = await p.complete({ rules: 'R', task: 'T', schema: SHRINE });
  assert.equal(out.say, 'I hear you, stones.');
  assert.match(log[0], /^R\n\nT\n\nReply with only one JSON object/);
  for (const k of ['say', 'thought', 'faith_change', 'decision']) assert.ok(log[0].includes(`"${k}"`), k);
  const a = await askClaude(god(p), { rules: 'R', task: 'T', schema: SHRINE, kind: 'shrine' });
  assert.equal(a.by, 'claude');
  assert.equal(a.data.say, 'I hear you, stones.');
});

test('claude.ai: no schema, or a prompt that already names every key, gets no shape line (as before)', async () => {
  const log = [];
  const p = new ClaudeAiProvider({ sample: standinSample(log) });
  await p.complete({ rules: 'R', task: 'T' });
  assert.equal(log[0], 'R\n\nT');
  const own = 'Reply as {"say": string, "thought": string, "faith_change": integer, "decision": string}';
  await p.complete({ rules: own, task: 'T', schema: SHRINE });
  assert.equal(log[1], `${own}\n\nT`);
  assert.equal(schemaLine(null), null);
  assert.equal(schemaLine({}), null);
});

test('a reply in the wrong form is called that, not "did not accept how the game asked"', async () => {
  const p = { id: 'claude.ai', complete: async () => 'no json here' };
  const a = await askClaude(god(p), { rules: 'R', task: 'T', schema: SHRINE });
  assert.equal(a.why, 'bad_reply');
  assert.match(whoAnswered(a), /^Offline rules · Claude answered, but not in the form the game needs/);
  assert.doesNotMatch(whoAnswered(a), /didn't accept/);
});

test('the claude.ai usage limit is named as such (not "busy")', async () => {
  const e = toBrainError({ code: 'rate_limited', reason: 'usage_limit', message: 'usage limit reached' });
  assert.equal(e.code, 'usage_limit');
  assert.match(offlineWords('usage_limit'), /usage limit on claude\.ai/);
  assert.equal(toBrainError({ code: 'rate_limited', message: 'slow down' }).code, 'rate_limited');
  const p = { id: 'claude.ai', complete: async () => Promise.reject(e) };
  const a = await askClaude(god(p), { rules: 'R', task: 'T', schema: SHRINE });
  assert.equal(a.why, 'usage_limit');
  assert.match(whoAnswered(a), /usage limit on claude\.ai/);
});

test('an account out of credit or at its spend limit is named (the API words for both)', () => {
  assert.ok(NO_CREDIT_RE.test('Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'));
  assert.ok(NO_CREDIT_RE.test('You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.'));
  assert.ok(!NO_CREDIT_RE.test('messages.0.content: field required'));
  assert.match(offlineWords('no_credit'), /no credit left/);
});

test("a request Claude refused shows Claude's own short reason, never a key", async () => {
  const err = new BrainError('invalid_request', 'x', { reason: 'tools: bad input_schema near sk-ant-api03-abcdefghijkl' });
  const p = { id: 'claude.ai', complete: async () => Promise.reject(err) };
  const a = await askClaude(god(p), { rules: 'R', task: 'T', schema: SHRINE });
  assert.equal(a.why, 'invalid_request');
  const w = whoAnswered(a);
  assert.match(w, /\(Claude said: tools: bad input_schema near \[key\]\)$/);
  assert.doesNotMatch(w, /sk-ant/);
  assert.equal(toBrainError({ code: 'invalid_request', message: 'turns must end on user' }).reason, 'turns must end on user');
});
