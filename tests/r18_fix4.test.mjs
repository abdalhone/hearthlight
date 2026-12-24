// The god game, fix round 4 (DESIGN §57): the gift controls at the stones; warnings rare, and only
// the seekers look for them; Lyra never speaks as the stranger's companion; the god's servant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { village } from '../scripts/r18_step9_sim.mjs';
import { WARNINGS, WARNING_IDS, HIDDEN, STUMBLE_RATE } from '../src/god/warnings.js';
import { SEEKER_NATURE } from '../src/god/seekers.js';
import { makeGame as makeWorld, step, placeAt, wolf } from './survival_world.mjs';
import { God } from '../src/god/god.js';
import { speak } from '../src/god/talk.js';
import { strangerRe, STRANGER_CORE } from '../src/god/stranger_only.js';
import { run as regardRun } from '../scripts/r18_fix4_regard_sim.mjs';

const quiet = () => {
  const w = console.warn;
  console.warn = () => {};
  return () => (console.warn = w);
};

// ---------------------------------------------------------------- 1. the gift controls at the stones

test('item 1: no rule hides a gift control while the card is talking (someone at the stones)', () => {
  const css = readFileSync(new URL('../src/styles/god.css', import.meta.url), 'utf8');
  const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, sel, body]) => /\.talking\b/.test(sel) && /display:\s*none/.test(body));
  for (const [, sel] of rules) {
    for (const cls of ['god-take', 'god-shares', 'god-take-extra', 'god-level', 'god-actions', 'god-gift', 'god-share', 'god-grant-level', 'god-give-more']) {
      assert.ok(!new RegExp(`\\.${cls}(?![\\w-])`).test(sel), `"${sel.trim()}" hides .${cls} at the stones`);
    }
  }
  // The card builds the take row whatever the person is doing (view.js), and the talk box beside it.
  const view = readFileSync(new URL('../src/god/view.js', import.meta.url), 'utf8');
  assert.match(view, /if \(gift\) el\.append\(this\.takeRow\(e, gift\)\);\n\s*if \(!this\.choose\) \{\n\s*const talk = this\.talkBox\(e\);/);
});

// ---------------------------------------------------------------- 2. warnings rare; seekers

test('item 2: three warnings in the world, well hidden; the other four are old tales, never placed', () => {
  const g = village();
  assert.deepEqual([...HIDDEN].sort(), ['marked_bones', 'priest_notes', 'waystone']);
  const placed = WARNING_IDS.filter((id) => g.entities.get(`god_warn_${id}`));
  assert.ok(placed.length >= 2 && placed.length <= 3, `in the map: ${placed}`);
  for (const id of placed) assert.ok(HIDDEN.includes(id), id);
  for (const id of WARNING_IDS.filter((x) => !HIDDEN.includes(x))) assert.ok(WARNINGS[id].old, `${id} is an old tale`);
  assert.ok(STUMBLE_RATE <= 0.0002, 'a passer-by stumbles on one almost never');
});

test('item 2: one to three grown seekers, by nature; nobody else is sent looking, ever', () => {
  const g = village();
  const S = g.god.seekers;
  const ids = S.list();
  assert.ok(ids.length >= 1 && ids.length <= 3, `${ids}`);
  for (const id of ids) {
    assert.ok(SEEKER_NATURE[id], `${id} seeks by nature`);
    assert.ok(!g.entities.get(id).profile.child && (g.entities.get(id).profile.age || 30) >= 16, 'grown');
  }
  assert.ok(ids.includes('aveline'), 'the chapel keeper');
  const W = g.god.warnings;
  S.rand = () => 0;
  W.rand = () => 0;
  for (let d = 2; d <= 30; d++) {
    g.clock.day = d;
    W.planDay();
  }
  assert.ok(W.errands.length > 0, 'the seekers go searching');
  for (const x of W.errands) assert.ok(S.is(x.id), `${x.id} searched, and is no seeker`);
});

test('item 2: a seeker\'s card says so; a search may turn up nothing; the god sees who they are', () => {
  const g = village();
  const S = g.god.seekers;
  const w = S.words('aveline');
  assert.equal(w.head, 'Trying to find out what the stones are');
  assert.match(w.why, /chapel/i);
  const av = g.entities.get('aveline');
  S.missed(av, 'priest_notes');
  assert.match(S.words('aveline').now, /Searched the chapel on day \d+: found nothing/);
  // A god-view list and a card line are built from these (view13.js).
  const v = readFileSync(new URL('../src/god/view13.js', import.meta.url), 'utf8');
  assert.match(v, /Looking into you/);
  assert.match(v, /personSeeker/);
});

test('item 2: a seeker weighs a warning against what the god did: kindness wins them over, a wrong decides them against it, alone it makes them wary', () => {
  const g = village();
  const S = g.god.seekers;
  const W = g.god.warnings;
  const R = g.god.regard;
  const av = g.entities.get('aveline');
  const pe = g.entities.get('petra');
  const ro = g.entities.get('rowan');
  W.find(av, 'priest_notes', 'searching');
  assert.equal(S.of('aveline').verdict, 'wary', 'a warning alone: wary');
  assert.ok(S.looking('aveline'), 'and still looking');
  // Helped: two kindnesses known, no wrong: won over.
  R.addKind('mend', 'aveline');
  R.addKind('mend', 'aveline');
  assert.equal(S.weigh(av), 'good');
  assert.ok(!S.looking('aveline'), 'she stops looking');
  // A wrong known + a warning found: decided against.
  R.addWrong('crows', 'petra');
  W.find(pe, 'marked_bones', 'searching');
  assert.equal(S.of('petra').verdict, 'bad');
  // Telling only those close: a seeker's find is not village news.
  assert.ok(!(g.village.rumors.list || []).some((r) => String(r.kind).startsWith('god_warn')), 'no word to the whole village');
  void ro;
});

test('item 2: a kind god is almost never hated; numbers for kind, idle and cruel at days 10 and 20', async () => {
  const restore = quiet();
  try {
    const kind = await regardRun('kind', { days: 20, seed: 1 });
    const idle = await regardRun('idle', { days: 20, seed: 1 });
    const cruel = await regardRun('cruel', { days: 20, seed: 1 });
    assert.equal(kind[10].hostile, 0);
    assert.equal(kind[20].hostile, 0);
    assert.ok(kind[20].found <= 1, `a kind god's seekers are won over before they dig much (${kind[20].found})`);
    assert.equal(idle[20].hostile, 0, 'an idle god is not hated either');
    assert.ok(idle[20].found <= 3, 'at most the three in the world');
    assert.ok(cruel[10].hostile >= cruel[10].people - 2, 'a cruel god is opposed');
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------- 3. Lyra, no stranger

function lyraWorld({ claude = false } = {}) {
  const g = makeWorld({ hour: 7, settings: { playerName: 'Ash' } });
  g.god = new God(g);
  const prompts = [];
  const stand = {
    id: 'stand-in',
    complete({ rules, task }) {
      prompts.push(`${rules || ''}\n${task || ''}`);
      // A stand-in that says the forbidden things: none of it may come through.
      const bad = 'Ash, little lamp, the stranger I carried down. Keep your own wick, little lamp.';
      return Promise.resolve({ say: bad, thought: bad, diary: bad, summary: bad, lines: [bad, bad], reply: bad, delta: 2, feeling: 'warm', opinions: [], goal: null, actions: [] });
    },
  };
  g.brain.providers.current = () => (claude ? stand : null);
  g.brain.providers.offlineReason = () => (claude ? null : 'no_key');
  g.god.begin({ loaded: false });
  return { g, prompts, L: g.lyra };
}

function lyraWords(g, L) {
  const out = [];
  for (const s of g.said) if (s.who === 'lyra') out.push(['bubble', s.text]);
  for (const ev of g.events) if (ev.type === 'speech' && ev.p?.speaker?.id === 'lyra') out.push(['speech', ev.p.text]);
  for (const m of g.ui.chat.messages) if (m.from === 'lyra') out.push(['chat', m.text]);
  for (const t of L.mind?.thoughts || []) out.push(['thought', t.text]);
  for (const d of L.mind?.diary || []) out.push(['diary', d.text]);
  for (const m of L.mind?.memory?.all?.() || []) out.push(['memory', `${m.text} ${m.gist || ''}`]);
  const gt = g.god.thoughts.get('lyra');
  if (gt) out.push(['god-card thought', `${gt.thought} ${gt.say || ''}`]);
  for (const t of g.god.talks) if (t.id === 'lyra' && t.from !== 'god') out.push(['at the stones', `${t.text} ${t.thought || ''}`]);
  for (const m of g.god.memoryOf('lyra', 10)) out.push(['god memory', m]);
  return out;
}

export async function lyraDay({ claude }) {
  const restore = quiet();
  try {
    const { g, prompts, L } = lyraWorld({ claude });
    const run = async (secs) => {
      for (let i = 0; i < secs; i += 5) {
        step(g, 5);
        for (let k = 0; k < 100; k++) g.god.update(1 / 20);
        await new Promise((r) => setImmediate(r));
      }
    };
    // A god-game day.
    await run(240);
    // The stones: she stands there and the god speaks.
    const s = g.god.shrine;
    placeAt(g, L, s.x + 20, s.y + 10);
    await speak(g, L, 'Who are you, Lyra? Do you know me?');
    await speak(g, L, 'I will keep you safe.');
    // A fight: a wolf at her side.
    placeAt(g, L, s.x + 200, s.y + 300);
    const w = wolf(g, L.x + 24, L.y);
    await run(30);
    void w;
    // Night, and a dream.
    g.clock.t = Math.floor(g.clock.t / 900) * 900 + 900 * (23 / 24);
    await run(20);
    L.state = 'sleep';
    g.god.dreams.send?.(L, 'Come to my stones, Lyra. I am the voice in the stones.');
    // Morning: she wakes, writes her diary (Claude's or her own).
    g.clock.t += 900 * (8 / 24);
    L.state = 'idle';
    await run(60);
    // Her diary for the night: Claude's (the stand-in) or her own, and her own composed one too.
    await Promise.race([g.brain.reflect('sleep'), new Promise((r) => setTimeout(r, 200))]);
    L.mind.addDiary(L.mind.composeDiary(g.clock.day), g.clock.day + 100);
    await new Promise((r) => setTimeout(r, 30));
    // Her death.
    g.murder?.kill?.(L, null, { cause: 'killed', by: 'test' });
    await run(20);
    return { g, L, prompts, words: lyraWords(g, L) };
  } finally {
    restore();
  }
}

for (const claude of [false, true]) {
  test(`item 3: Lyra through a god-game day, the stones, a fight, a dream and her death (${claude ? 'a stand-in Claude that says the forbidden things' : 'offline'}): no stranger word`, async () => {
    const { g, words, prompts } = await lyraDay({ claude });
    const re = strangerRe(g);
    assert.ok(words.length > 10, `she said and kept things (${words.length})`);
    const bad = words.filter(([, t]) => re.test(String(t)));
    assert.deepEqual(bad, [], 'a stranger word from Lyra');
    if (claude) {
      const hers = prompts.filter((p) => /\bLyra\b/.test(p) || /You are Lyra/.test(p));
      assert.ok(hers.length >= 1, `Claude was asked for her (${prompts.length} calls)`);
      const core = new RegExp(`\\b(?:${STRANGER_CORE}|Ash)\\b`, 'i');
      for (const p of hers) assert.ok(!core.test(p), `a prompt of hers names the stranger: ${(p.match(core) || [])[0]} … ${p.slice(Math.max(0, p.search(core) - 80), p.search(core) + 60)}`);
    }
  });
}

test('item 3: the stranger\'s own game keeps her lines (nothing gated outside the god game)', () => {
  const restore = quiet();
  try {
    const g = makeWorld({ hour: 7, settings: { playerName: 'Ash' } });
    const L = g.lyra;
    L.mind.addThought('Ash said little lamp in their sleep.', 'self');
    assert.ok(L.mind.thoughts.some((t) => /little lamp/.test(t.text)), 'the stranger game keeps it');
    assert.ok(L.mind.memory.all().some((m) => /little lamp|long sleep|stranger/i.test(`${m.text} ${m.gist || ''}`)), 'her soul\'s memory of the long sleep is there');
  } finally {
    restore();
  }
});
