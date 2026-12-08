// Thornwood Edge, round 3's verifier B: the whole chapter in 3D, played against. Node only; the
// browser half is scripts/proto_r3_verify_b_check.mjs. Each test here failed on proto/r3-merge
// (e51cadd) before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';

const P = (p) => new URL(`../proto/src/${p}`, import.meta.url).href;
const { createChat } = await import(P('people/chat.js'));

// ---------------------------------------------------------------- Settings → Claude → Test key

// Test key with a refused key said "Your Claude API key wasn't accepted, so their own lines
// answered. Check the key in Settings (O), under Claude." under the Test key button: nothing had
// answered (it was a test), and the player was already in Settings, under Claude. A test's result
// says what the test found, in words for where the player stands.
test('settings: a refused key under Test key says the key was not accepted, not that their lines answered or to go to Settings', async () => {
  const chat = createChat({ store: null, mode: 'auto', rt: { hostPresent: false, resolved: true, sample: null } });
  chat.setKey('test-key-not-real');
  for (const code of ['auth', 'key_rejected', 'timeout', 'connection', 'rate_limited', 'upstream', 'no_credit']) {
    chat.providers.api.probe = async () => ({ ok: false, code, reason: 'invalid x-api-key' });
    const r = await chat.testKey();
    assert.equal(r.ok, false);
    assert.ok(r.reason && r.reason.length > 8, `${code}: a reason (${r.reason})`);
    assert.doesNotMatch(r.reason, /own lines answered|offline mind|answers until then/i, `${code}: no talk of who answered (${r.reason})`);
    assert.doesNotMatch(r.reason, /in Settings/i, `${code}: no "go to Settings" while in it (${r.reason})`);
    assert.doesNotMatch(r.reason, /test-key-not-real/, 'never the key');
    assert.match(r.reason, /^[A-Z]/, `${code}: a sentence (${r.reason})`);
  }
  chat.providers.api.probe = async () => ({ ok: false, code: 'auth', reason: 'invalid x-api-key' });
  assert.match((await chat.testKey()).reason, /key wasn.t accepted/i);
});
