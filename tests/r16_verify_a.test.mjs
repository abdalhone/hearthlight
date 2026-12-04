import { test } from 'node:test';
import assert from 'node:assert/strict';

// Round 16, independent verifier A: what the replay of the scan's items and round 15's people
// work found still wrong on the merged head (DESIGN §41.5). Each test failed before its fix.

import { makeGame, clearScene, put } from './murder_world.mjs';
import { hears, wallsBetween, leavesBetween } from '../src/ai/hearing.js';

const quiet = () => {
  const w = console.warn;
  console.warn = () => {};
  return () => {
    console.warn = w;
  };
};

// ------------------------------------------------------------------ A5 × said aloud

// A glade in a wood and a listener a few tiles off with two trees or more between them (trees
// are placed afresh each game, so the spot is found, as scripts/people_check.mjs finds it).
function findGlade(g) {
  const free = (x, y) => !g.isBlockedTile(Math.floor(x / 16), Math.floor(y / 16), g.player) && !(g.objects.objectsAt?.(Math.floor(x / 16), Math.floor(y / 16)) || []).length;
  for (let ty = 10; ty < 112; ty++) {
    for (let tx = 6; tx < 154; tx++) {
      const x = tx * 16 + 8;
      const y = ty * 16 + 8;
      if (!free(x, y)) continue;
      for (const d of [40, 48, 56, 64]) {
        for (let a = 0; a < 24; a++) {
          const ex = x + Math.cos((a / 24) * Math.PI * 2) * d;
          const ey = y + Math.sin((a / 24) * Math.PI * 2) * d;
          if (!free(ex, ey) || wallsBetween(g, ex, ey - 6, x, y - 6)) continue;
          const w = leavesBetween(g, ex, ey - 6, x, y - 6);
          if (w >= 2.05 && d < 120 * Math.max(0.25, Math.pow(0.8, w)) - 4) return { at: { x, y }, them: { x: ex, y: ey } };
        }
      }
    }
  }
  return null;
}

test('A5: said aloud in a wood, a listener heard only through the trees is "through trees", never walls', async () => {
  const g = makeGame({ hour: 12 });
  clearScene(g, ['tobias']);
  const spot = findGlade(g);
  assert.ok(spot, 'a glade in a wood');
  const P = g.player;
  put(P, spot.at.x, spot.at.y);
  const tob = g.entities.get('tobias');
  put(tob, spot.them.x, spot.them.y);
  put(g.companion, P.x + 2400, P.y + 2400);
  // The scene is what it says: trees between, no wall, and the voice reaches him muffled.
  assert.ok(leavesBetween(g, tob.x, tob.y - 6, P.x, P.y - 6) >= 2, 'two trees or more between');
  assert.equal(wallsBetween(g, tob.x, tob.y - 6, P.x, P.y - 6), 0, 'no wall between');
  assert.equal(hears(g, tob, P.x, P.y, 120), 'muffled');
  const restore = quiet();
  const r = await g.village.sayAloud('Is anyone out here?');
  restore();
  const h = (r.hearers || []).find((x) => x.id === 'tobias');
  assert.ok(h, JSON.stringify(r.hearers));
  assert.equal(h.how, 'muffled');
  assert.equal(h.through, 'trees');
});

test('A5: the chat says where a muffled voice went: among the trees, behind the walls, or out of sight', async () => {
  const { Chat, muffledWords } = await import('../src/ui/chat.js');
  const rows = [];
  const c = Object.create(Chat.prototype);
  Object.assign(c, { game: { settings: { textSpeed: 1 } }, unsaid: new Map(), offlineRun: new Map() });
  c.pushVillager = (id, m) => rows.push(m.text);
  c.targetName = (id) => id;
  c.refreshPeople = () => {};
  c.entity = () => null;
  c.aloudReplied({ hearers: [{ id: 'tobias', how: 'muffled', through: 'trees' }], replies: [] }, 'Is anyone out here?');
  assert.equal(rows.length, 1);
  assert.ok(!/wall/i.test(rows[0]) && /trees/.test(rows[0]), rows[0]);
  rows.length = 0;
  c.aloudReplied({ hearers: [{ id: 'wys', how: 'muffled', through: 'walls' }], replies: [] }, 'Hello?');
  assert.ok(/behind the walls/.test(rows[0]), rows[0]);
  assert.ok(/out of sight/.test(muffledWords([{ how: 'muffled', through: 'walls' }, { how: 'muffled', through: 'trees' }])));
  // A result from before (no `through`): Version 12's words.
  assert.ok(/behind the walls/.test(muffledWords([{ how: 'muffled' }])));
});

// ------------------------------------------------------------------ A12 × the computer

test('A12: walking alone, the empty slot asks a phone to tap it and a computer to click it (or Tab)', async () => {
  const { emptySlotHint } = await import('../src/ui/hud.js');
  assert.match(emptySlotHint(true), /^Tap\b/);
  assert.match(emptySlotHint(false), /^Click\b/);
  assert.match(emptySlotHint(false), /Tab/);
  assert.doesNotMatch(emptySlotHint(false), /\btap\b/i);
});

// ------------------------------------------------------------------ #25 × their own place

test('#25: asked the way to their own place, a villager says it is theirs (Bram and the smithy)', async () => {
  const { wayTo } = await import('../src/ai/social/player_talk.js');
  const g = makeGame({ hour: 12 });
  const bram = g.entities.get('bram');
  const sq = g.locations.get('town_square').center;
  put(bram, sq.x, sq.y);
  const smithy = g.locations.get(bram.profile.work);
  assert.ok(smithy, 'his workplace');
  assert.match(wayTo(g, bram, smithy), /mine/i);
  // Someone else's place stays a plain direction.
  const chapel = g.locations.get('chapel');
  assert.doesNotMatch(wayTo(g, bram, chapel), /mine/i);
  // Elda asked the way to the smithy: not hers.
  const elda = g.entities.get('elda');
  put(elda, sq.x, sq.y);
  assert.doesNotMatch(wayTo(g, elda, smithy), /mine/i);
});

// ------------------------------------------------------------------ #20, #37 × the old address

test('#37 (with §41.7): a game played at the old address (localhost:5173), and its API key, can be brought to the game\'s own address', async () => {
  const { canOfferMove, acceptMove, movableKey, OLD_ORIGIN, MOVE_TYPE, GAME_PORT } = await import('../src/core/old_address.js');
  const { GAME_PORT: SERVE_PORT, startMoveServer } = await import('../scripts/serve.mjs');
  assert.equal(String(SERVE_PORT), GAME_PORT, 'the same game port as play.bat');
  const mem = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
  };
  const here = { protocol: 'http:', hostname: '127.0.0.1', port: GAME_PORT };
  const st = mem();
  assert.equal(canOfferMove(here, st), true, 'offered on the game\'s own address with no save');
  assert.equal(canOfferMove({ ...here, port: '5173' }, st), false, 'not on the old address itself');
  assert.equal(canOfferMove({ protocol: 'https:', hostname: 'claude.ai', port: '' }, st), false, 'not on claude.ai');
  assert.equal(canOfferMove(here, st, { hostPresent: true }), false);
  assert.equal(movableKey('hearthlight.apikey.v1'), false, 'the key stays per address');
  const keys = { 'hearthlight.save.v1': JSON.stringify({ clock: { t: 3000 } }), 'hearthlight.settings.v1': '{}', 'hearthlight.apikey.v1': 'FAKE-KEY-FOR-THE-TEST', 'other.site': 'x' };
  // Only from the old address, only the right shape.
  assert.equal(acceptMove({ origin: 'http://localhost:5174', data: { type: MOVE_TYPE, keys } }, st).ok, false);
  assert.equal(acceptMove({ origin: OLD_ORIGIN, data: { type: 'other', keys } }, st).ok, false);
  assert.equal(acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys: { 'hearthlight.save.v1': 'not json' } } }, st).ok, false);
  const r = acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys } }, st);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.moved, 2);
  assert.equal(r.keyMoved, false);
  assert.equal(st.getItem('hearthlight.apikey.v1'), null, 'the key never rides among the game\'s keys');
  assert.equal(st.getItem('other.site'), null, 'never another site\'s keys');
  // §41.7: with a save here but no key, the key alone is still offered and taken.
  assert.equal(canOfferMove(here, st), true, 'a save is here, a key is not: the key is offered');
  const KEY_OLD = 'sk-ant-api03-' + 'k'.repeat(40);
  const rk = acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys: { 'hearthlight.save.v1': '{"x":1}' }, apiKey: KEY_OLD } }, st);
  assert.equal(rk.ok, true, JSON.stringify(rk));
  assert.equal(rk.keyMoved, true);
  assert.equal(rk.moved, 0, 'the save here is kept');
  assert.equal(st.getItem('hearthlight.apikey.v1'), KEY_OLD);
  assert.equal(canOfferMove(here, st), false, 'once a save and a key are here, nothing is offered');
  // Never over a key already here; never a key that is not one plain token.
  assert.equal(acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys: {}, apiKey: 'sk-ant-api03-' + 'z'.repeat(40) } }, st, { keyOnly: true }).why, 'has_key');
  assert.equal(st.getItem('hearthlight.apikey.v1'), KEY_OLD);
  const st2 = mem();
  assert.equal(acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys: {}, apiKey: 'two words <script>' } }, st2, { keyOnly: true }).keyMoved, false);
  // From Settings (keyOnly), mid-game: the key, never a save, even with none here.
  const rs = acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys, apiKey: KEY_OLD } }, st2, { keyOnly: true });
  assert.equal(rs.keyMoved, true);
  assert.equal(st2.getItem('hearthlight.save.v1'), null, 'no save brought under a game being played');
  assert.equal(st2.getItem('hearthlight.apikey.v1'), KEY_OLD);
  // Never over a save already here.
  assert.equal(acceptMove({ origin: OLD_ORIGIN, data: { type: MOVE_TYPE, keys: { 'hearthlight.save.v1': '{"x":1}' } } }, st).why, 'has_save');
  assert.equal(JSON.parse(st.getItem('hearthlight.save.v1')).clock.t, 3000);
  // The old address serves the move page only, on this computer.
  const srv = await startMoveServer(0);
  assert.ok(srv, 'listens');
  const port = srv.address().port;
  assert.equal(srv.address().address, '127.0.0.1');
  const page = await fetch(`http://127.0.0.1:${port}/move-save.html`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /hearthlight-move/);
  assert.match(html, /http:\/\/127\.0\.0\.1:41763/);
  // Run the page's own script against a stand-in browser: it posts the game's keys and the
  // API key to the game's own address only (DESIGN §41.7).
  const vm = await import('node:vm');
  const code = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  const store = { 'hearthlight.save.v1': '{"clock":{"t":1}}', 'hearthlight.settings.v1': '{}', 'hearthlight.apikey.v1': 'FAKE-KEY-FOR-THE-TEST', 'other.site': 'x' };
  const posted = [];
  const say = { textContent: '' };
  const ls = { get length() { return Object.keys(store).length; }, key: (i) => Object.keys(store)[i], getItem: (k) => (k in store ? store[k] : null) };
  const win = { opener: { postMessage: (data, to) => posted.push({ data, to }) }, close() {} };
  vm.runInNewContext(code, { window: win, localStorage: ls, document: { getElementById: () => say }, setTimeout: () => 0 });
  assert.equal(posted.length, 1, say.textContent);
  assert.equal(posted[0].to, 'http://127.0.0.1:41763');
  assert.deepEqual(Object.keys(posted[0].data.keys).sort(), ['hearthlight.save.v1', 'hearthlight.settings.v1']);
  assert.equal(posted[0].data.hadKey, true);
  assert.equal(posted[0].data.apiKey, 'FAKE-KEY-FOR-THE-TEST', 'the key goes to the game\'s own address');
  assert.ok(!('hearthlight.apikey.v1' in posted[0].data.keys), 'not among the game\'s keys');
  // A key alone, with no game kept there, is sent too.
  delete store['hearthlight.save.v1'];
  delete store['hearthlight.settings.v1'];
  const posted2 = [];
  vm.runInNewContext(code, { window: { opener: { postMessage: (data, to) => posted2.push({ data, to }) }, close() {} }, localStorage: ls, document: { getElementById: () => say }, setTimeout: () => 0 });
  assert.equal(posted2.length, 1, say.textContent);
  assert.equal(posted2[0].to, 'http://127.0.0.1:41763');
  assert.equal(posted2[0].data.apiKey, 'FAKE-KEY-FOR-THE-TEST');
  for (const p of ['/', '/dist/index.html', '/.git/config', '/move-save.html/../package.json']) assert.equal((await fetch(`http://127.0.0.1:${port}${p}`)).status, 404, p);
  srv.close();
  // It gives the port back soon after serving the page (npm run dev may want 5173).
  const brief = await startMoveServer(0, '127.0.0.1', { lifeMs: 5000, afterServeMs: 50 });
  const bp = brief.address().port;
  assert.equal((await fetch(`http://127.0.0.1:${bp}/move-save.html`)).status, 200);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(brief.listening, false, 'closed after serving');
});
