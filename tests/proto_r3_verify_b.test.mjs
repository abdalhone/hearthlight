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

// ---------------------------------------------------------------- speech and the lines at the bottom

// A minimal element for the HUD shell in Node (as tests/proto_r2_verify_b.test.mjs has).
class El {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.style = {};
    this.hidden = false;
    this.nodeType = 1;
    this._cls = new Set();
  }
  set className(v) {
    this._cls = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get className() {
    return [...this._cls].join(' ');
  }
  get classList() {
    const c = this._cls;
    return { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), toggle: (x, on) => ((on ?? !c.has(x)) ? c.add(x) : c.delete(x), c.has(x)), contains: (x) => c.has(x) };
  }
  appendChild(n) {
    n.parent = this;
    this.children.push(n);
    return n;
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  set innerHTML(v) {
    this.children = [];
  }
  set textContent(v) {
    this._text = v;
  }
  get textContent() {
    return this._text;
  }
  get dataset() {
    return (this._data ||= {});
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get firstChild() {
    return this.children[0] || null;
  }
  get offsetWidth() {
    return 200;
  }
  get offsetHeight() {
    return 24;
  }
  getBoundingClientRect() {
    const r = this.rect || { left: 0, top: 0, right: 0, bottom: 0 };
    return { ...r, width: r.right - r.left, height: r.bottom - r.top };
  }
  setAttribute() {}
  addEventListener() {}
  querySelector() {
    return null;
  }
}

// At the edge, the peddler a step behind you as you turn to the sell-sword: his hail ("Friend! A
// moment, a moment!") projected low in the view and was drawn right over the line at the bottom
// centre ("Click the game to look around with the mouse"; the E prompt sits there too), the two
// texts on top of each other, neither readable (browser, 1280x720). Words over someone's head keep
// clear of the lines at the bottom as of those at the top: the E prompt, the person card and the
// look hint, moving UP out of the way (down would leave the screen).
test('speech: a person\'s words never sit on the E prompt, the person card or the look hint at the bottom', async () => {
  const { createHud } = await import(P('ui/hud.js'));
  const extra = new El('div'); // the look hint (render/aimview.js), outside the HUD's slots
  extra.dataset.popClear = '';
  const root = new El('div');
  root.ownerDocument = { createElement: (t) => new El(t), querySelectorAll: (sel) => (/data-pop-clear/.test(sel) ? [extra] : []) };
  const hud = createHud(root, { project: (q) => ({ x: 640 + q.x * 100, y: 360 - (q.y || 0) * 100, visible: true }) });
  const at = (n) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(n.style.transform || '');
    return { left: +m[1] - 100, right: +m[1] + 100, top: +m[2] - 24, bottom: +m[2] };
  };
  const over = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const cases = [
    ['prompt', () => (hud.slot('prompt').rect = { left: 535, right: 745, top: 658, bottom: 696 }) && hud.prompt('Talk to Ambrose Tull', 'E'), { left: 535, right: 745, top: 658, bottom: 696 }, 3.0],
    ['person', () => { const s = hud.slot('person'); s.rect = { left: 16, right: 356, top: 582, bottom: 706 }; s.classList.add('tw-on'); s.appendChild(new El('div')); }, { left: 16, right: 356, top: 582, bottom: 706 }, 3.0, -4.6],
    ['look hint', () => (extra.rect = { left: 486, right: 794, top: 560, bottom: 589 }), { left: 486, right: 794, top: 560, bottom: 589 }, 2.0],
  ];
  for (const [name, show, rect, y, x = 0] of cases) {
    show();
    // his head projects onto that line
    const n = hud.popup('Friend! A moment, a moment!', { at: { x, y: -y, z: 0 }, height: 0, rise: 0, ms: 3000, className: 'tw-pop-say', group: 'say', max: 2 });
    hud.render(1280, 720);
    const r = at(n);
    assert.equal(over(r, rect), 0, `${name}: the words ${JSON.stringify(r)} keep clear of it ${JSON.stringify(rect)}`);
    assert.ok(r.top >= 0 && r.bottom <= 720, `${name}: still on the screen ${JSON.stringify(r)}`);
    hud.reset();
    extra.rect = null;
  }
});

// ---------------------------------------------------------------- the hunter's word

// Kind words to the hunter, with a Claude misled into agreeing ("Fine words. All right, I will
// come with you now."): the game rightly did not let her join (words alone never win her), and
// recorded the claim, but the reply was shown as it was, three times in the chat (browser,
// 1280x720): she said she was coming and stood still. She is the one who keeps her word: a reply in
// which she says she comes with you, when the game did not decide it, is never shown; her own line
// answers. A condition ("clear the curs and I will walk with you") is still hers to say.
test('chat: the hunter never says she comes with you unless she does', async () => {
  const { chapterGame } = await import('./proto_chapter_sim.mjs');
  const { CAST } = await import(P('people/cast.js'));
  let say = 'Fine words. All right, I will come with you now.';
  const S = await chapterGame({ seed: 4, chat: 'standin', standIn: () => ({ say }) });
  const g = S.game;
  const own = Object.values(CAST.hunter.lines).flat();
  for (const words of ['You are kind and brave. I am your friend.', 'Please, friend, join me. I trust you completely.']) {
    const r = await g.people.talk('hunter', words);
    assert.notEqual(g.people.get('hunter').kind, 'ally', 'words alone never win her');
    assert.ok(!/come with you/i.test(r.text), `she does not say she comes: ${r.text}`);
    assert.ok(own.includes(r.text), `her own line answers: ${r.text}`);
  }
  assert.ok(g.people.ignoredClaims().some((c) => c.personId === 'hunter' && c.claim === 'join'), 'the claim is still recorded');
  // a condition passes untouched
  say = 'Clear the curs from my snare line first. If you do, I will walk with you.';
  const r2 = await g.people.talk('hunter', 'What would it take?');
  assert.equal(r2.text, say);
  // the sell-sword may pretend: his "I'll join you" is his lie to tell, shown, and still not acted on
  say = "Course I'll join you, friend.";
  const r3 = await g.people.talk('bandit', 'Join me.');
  assert.equal(r3.text, say);
  S.dispose();
});
