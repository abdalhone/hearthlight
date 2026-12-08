// Thornwood Edge, the SETTINGS screen (proto/DESIGN.md §18): its sections, the key map (no word of
// the Ledger before it wakes; O and M), the panel that pauses and closes, M with its toast, the
// Settings button on the title and pause cards, the chat's "Claude…" button opening the same
// screen at Claude, and the key: kept under thornwood:, never judged by its prefix, its test
// showing the API's own reason. The browser check is scripts/proto_sound_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modelNamePattern } from './proto_model_words.mjs';

globalThis.__THORNWOOD_NO_BOOT__ = true;
const P = (f) => new URL(`../proto/src/${f}`, import.meta.url).href;

const { createSettings, keyMap, SECTIONS, SLIDERS } = await import(P('ui/settings.js'));
const { createAudioEngine, SOUND_KEY } = await import(P('audio/engine.js'));
const { createChat } = await import(P('people/chat.js'));
const { createPeopleUi } = await import(P('people/ui.js'));
const { createStore, KEYS, PREFIX } = await import(P('core/store.js'));

// A HUD that records its panels and toasts (no DOM: a panel's render gets no body).
function fakeHud() {
  const open = [];
  const toasts = [];
  return {
    open,
    toasts,
    root: null,
    panel(o) {
      const h = {
        id: o.id,
        o,
        body: null,
        closed: false,
        close(reason = 'closed') {
          if (h.closed) return;
          h.closed = true;
          open.splice(open.indexOf(h), 1);
          o.onClose?.(reason);
        },
      };
      open.push(h);
      o.render?.(null, h);
      return h;
    },
    isOpen: (id) => open.some((h) => h.id === id),
    closePanel(id, reason) {
      const h = open.find((x) => x.id === id);
      if (!h) return false;
      h.close(reason);
      return true;
    },
    toast(text, opts) {
      toasts.push({ text, ...opts });
    },
    slot: () => ({ nodeType: 1, innerHTML: '', classList: { add() {}, remove() {} } }),
  };
}

test('sections: Sound, Camera, Claude, Controls; five sliders', () => {
  assert.deepEqual(
    SECTIONS.map(([id]) => id),
    ['sound', 'camera', 'claude', 'controls'],
  );
  assert.deepEqual(
    SLIDERS.map(([k]) => k),
    ['master', 'music', 'effects', 'ambience', 'voices'],
  );
});

test('controls: the key map has O and M, and never a word of the Ledger before it wakes', () => {
  const asleep = keyMap().map((r) => r.join(' ')).join('\n');
  assert.ok(!/ledger/i.test(asleep));
  assert.ok(/^O settings$/m.test(asleep));
  assert.ok(/^M sound on or off$/m.test(asleep));
  for (const k of ['W A S D', 'Left click', 'Right click', 'Space', 'Shift', 'E ', 'Enter', 'I / C', 'Esc']) assert.ok(asleep.includes(k), k);
  const awake = keyMap({ ledgerAwake: true }).map((r) => r.join(' ')).join('\n');
  assert.ok(/^L the Ledger$/m.test(awake));
});

test('the screen: opens at a section, pauses, switches, closes, toggles (O)', () => {
  const hud = fakeHud();
  const game = { hud };
  const s = createSettings(game, createAudioEngine({}));
  const h = s.open('controls');
  assert.equal(h.o.pauses, true, 'it pauses the game');
  assert.equal(h.o.id, 'settings');
  assert.equal(s.section, 'controls');
  assert.ok(s.isOpen());
  assert.equal(s.open('claude'), h, 'one screen: opening again switches its section');
  assert.equal(s.section, 'claude');
  s.close();
  assert.ok(!s.isOpen());
  s.toggle();
  assert.ok(s.isOpen());
  assert.equal(s.section, 'sound');
  s.toggle();
  assert.ok(!hud.isOpen('settings'));
});

test('M: mutes anywhere with a toast, and again unmutes; kept under thornwood:', () => {
  const hud = fakeHud();
  const store = createStore();
  const engine = createAudioEngine({ store });
  const s = createSettings({ hud }, engine);
  assert.equal(s.mute(), true);
  assert.equal(engine.mix.muted, true);
  assert.match(hud.toasts.at(-1).text, /Sound off/);
  assert.equal(s.mute(), false);
  assert.match(hud.toasts.at(-1).text, /Sound on/);
  assert.equal(store.get(SOUND_KEY).muted, false);
  assert.ok(SOUND_KEY.startsWith(PREFIX) && KEYS.chatSettings.startsWith(PREFIX));
});

test('cards: a Settings button only on a card that is open (no DOM: nothing to decorate)', () => {
  const s = createSettings({ hud: fakeHud() }, createAudioEngine({}));
  assert.equal(s.decorate('title'), false);
  // the sound system decorates the title and pause cards as they open (hud:open)
  const src = readFileSync(new URL('../proto/src/audio/index.js', import.meta.url), 'utf8');
  assert.match(src, /id === 'title' \|\| id === 'pause'\) settings\.decorate\(id\)/);
});

test('chat: the "Claude…" button opens the same Settings screen at its Claude section', () => {
  const hud = fakeHud();
  const calls = [];
  const had = globalThis.document;
  globalThis.document = {}; // the person card's slot is an element: the chat UI is live
  try {
    const game = { hud, settings: { open: (sec, o) => (calls.push([sec, typeof o?.onStatus]), { id: 'settings' }) } };
    const ui = createPeopleUi(game, { chatApi: () => null, mood: () => 'Wary', roleLine: () => '' });
    const h = ui.openSettings();
    assert.deepEqual(calls, [['claude', 'function']]);
    assert.equal(h.id, 'settings');
    assert.ok(!hud.isOpen('talk-claude'), 'no second settings panel');
  } finally {
    if (had === undefined) delete globalThis.document;
    else globalThis.document = had;
  }
});

test('the key: kept in this browser, any shape, never in the status; its test shows the API\'s own reason', async () => {
  const store = createStore();
  const chat = createChat({ store, mode: 'offline' });
  chat.setKey('  a-key-of-an-unusual-shape-123  ');
  assert.equal(chat.settings().hasKey, true, 'never rejected for how it starts');
  assert.equal(store.get(KEYS.chatSettings).apiKey, 'a-key-of-an-unusual-shape-123');
  assert.ok(!JSON.stringify(chat.status()).includes('unusual-shape'));
  assert.ok(!JSON.stringify(chat.settings()).includes('unusual-shape'));
  // a stand-in for the API: it refuses the key in its own words
  chat.providers.api.probe = async () => ({ ok: false, ms: 120, code: 'auth', status: 401, reason: 'invalid x-api-key' });
  const r = await chat.testKey();
  assert.equal(r.ok, false);
  assert.equal(r.apiReason, 'invalid x-api-key');
  assert.ok(r.reason && r.reason !== r.apiReason, 'our own words first');
  // the test's own words for where the player stands (round 3's verifier B): already in Settings
  assert.match(r.reason, /key wasn.t accepted/);
  assert.doesNotMatch(r.reason, /own lines answered|in Settings/);
  chat.forget();
  assert.equal(store.get(KEYS.chatSettings).apiKey, '');
  assert.equal((await chat.testKey()).code, 'no_key');
});

test('settings code: no alert/confirm, no model names, no key strings; the Claude section says claude.ai needs no key', () => {
  const pat = modelNamePattern();
  for (const f of ['ui/settings.js', 'people/ui.js']) {
    const src = readFileSync(new URL(`../proto/src/${f}`, import.meta.url), 'utf8');
    assert.ok(!/\balert\(|\bconfirm\(/.test(src), f);
    assert.ok(!pat.test(src), f);
    assert.ok(!/sk-ant/.test(src), `${f}: a key string`);
  }
  const ui = readFileSync(new URL('../proto/src/people/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /no key is needed here\. The people talk through claude\.ai/);
  assert.match(ui, /play-thornwood\.bat/);
  // the key is never judged by its prefix
  assert.ok(!/startsWith\(|\^sk/.test(ui.slice(ui.indexOf('export function renderClaudeSettings'), ui.indexOf('export function createPeopleUi'))));
});
