import test from 'node:test';
import assert from 'node:assert/strict';
import { Mind } from '../src/ai.js';

const reply = '{"verdict":"true","reply":"Ah."}';
const run = async (key, routes) => {
  const seen = [];
  const old = globalThis.fetch;
  globalThis.fetch = (url, o = {}) => new Promise((ok, no) => {
    const id = o.body ? (JSON.parse(o.body).model || url.match(/models\/([^:]+):/)[1]) : 'list';
    seen.push(id);
    const { ms, body, status = 200 } = routes[id];
    o.signal?.addEventListener('abort', () => { seen.push(`${id} dropped`); no(new Error('abort')); });
    setTimeout(() => ok({ ok: status === 200, status, json: async () => body }), ms);
  });
  try {
    const m = Object.assign(Object.create(Mind.prototype), { key, sample: null, model: null, failed: 0 });
    const first = await m.call('hello', new AbortController().signal);
    const n = seen.length;
    await m.call('again', new AbortController().signal);
    return { first, model: m.model, seen, second: seen.slice(n) };
  } finally { globalThis.fetch = old; }
};
test('with a key, the quickest that answers is kept, the others are dropped, a broken one does no harm', async () => {
  const text = { content: [{ type: 'text', text: reply }] };
  const a = await run('sk-ant-test', { list: { ms: 1, body: { data: [{ id: 'one' }, { id: 'two' }, { id: 'three' }] } }, one: { ms: 80, body: text }, two: { ms: 15, body: text }, three: { ms: 1, status: 500 } });
  assert.deepEqual([a.first.verdict, a.model, a.second], ['true', 'two', ['two']]);
  assert.ok(a.seen.includes('one dropped'));
  const parts = { candidates: [{ content: { parts: [{ text: reply }] } }] };
  const g = await run('other-test', { list: { ms: 1, body: { models: ['old', 'x-latest', 'y-latest', 'y-image-latest'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) } }, 'x-latest': { ms: 50, body: parts }, 'y-latest': { ms: 5, body: parts } });
  assert.deepEqual([g.first.reply, g.model, g.second], ['Ah.', 'models/y-latest', ['y-latest']]);
});
