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

// ---------------------------------------------------------------- the how-to names O and M

// The how-to card's text lines (story HOWTO) name O (settings) and M (sound on or off), but once
// WORLD's key map is in, CSS hides those lines and the map alone is shown: it had no O and no M,
// so a first-time player was never told how to reach Settings or mute in game (only the title
// card's button, then the pause card). The key map carries every key the text lines name.
test('how-to: the key map the player sees names every key the hidden text lines name, O and M among them', async () => {
  const OV = await import(P('world/overlay.js'));
  const { HOWTO } = await import(P('story/index.js'));
  const shown = OV.KEYMAP.flatMap((r) => r.keys);
  const html = OV.keymapHtml();
  for (const k of ['O', 'M']) {
    assert.ok(shown.includes(k), `${k} on the key map`);
    assert.match(html, new RegExp(`<kbd[^>]*>${k}</kbd>`));
  }
  assert.match(html, /[Ss]ettings/);
  assert.match(html, /sound on or off/i);
  // every bold key of the text lines is on the map (single letters and named keys)
  const said = HOWTO.flatMap((l) => [...l.html.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => m[1]));
  for (const k of said.filter((k) => /^[A-Z]$|^(Space|Shift|Enter|Esc|Tab)$/.test(k))) assert.ok(shown.includes(k) || (k === 'Tab' && /Tab/.test(html)), `${k} on the key map`);
  assert.ok(!/ledger/i.test(html), 'still no Ledger');
});
