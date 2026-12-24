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
  const g = murderWorld({ hour: 7, settings: { playerName: 'Ash' } });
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
        mstep(g, 5);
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
    // Her death: the god's servant kills her (the murder system's blow).
    Object.assign(g.god.faith.of('tobias'), { faith: 90, stance: 'follower' });
    g.god.servant.make(g.entities.get('tobias'));
    const tob = g.entities.get('tobias');
    placeAt(g, tob, L.x + 10, L.y);
    g.god.servant.command('kill', L);
    await run(60);
    if (!L.dead) g.murder.kill(L, tob, { cause: 'servant' });
    await run(20);
    assert.ok(L.dead, 'she died');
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

// ---------------------------------------------------------------- 4. the god's servant

import { makeGame as murderWorld, step as mstep } from './murder_world.mjs';
import { parseOrder, SERVANT_FAITH } from '../src/god/servant.js';

function servantWorld({ hour = 11, provider = null } = {}) {
  const g = murderWorld({ hour });
  g.brain.providers.current = () => provider;
  g.god = new God(g);
  g.god.begin({ loaded: false });
  const G = g.god;
  const run = async (secs) => {
    for (let i = 0; i < secs; i += 1) {
      mstep(g, 1);
      for (let k = 0; k < 20; k++) G.update(1 / 20);
      if (i % 20 === 0) await new Promise((r) => setImmediate(r));
    }
  };
  const follower = (id, faith = 85) => {
    Object.assign(G.faith.of(id), { faith, stance: 'follower' });
    return g.entities.get(id);
  };
  return { g, G, V: G.servant, run, follower };
}

test('item 4: making a servant: a grown follower who loves the god; one at a time; Release; never a child, never Lyra', () => {
  const restore = quiet();
  try {
    const { g, G, V, follower } = servantWorld();
    const tob = g.entities.get('tobias');
    Object.assign(G.faith.of('tobias'), { faith: SERVANT_FAITH - 10, stance: 'follower' });
    assert.equal(V.canMake(tob).reason, 'faith', 'a follower of middling faith will not serve');
    Object.assign(G.faith.of('tobias'), { faith: 90, stance: 'believer' });
    assert.equal(V.canMake(tob).reason, 'faith', 'a believer, not a follower');
    follower('tobias');
    assert.equal(V.canMake(g.entities.get('pip')).reason, 'child');
    Object.assign(G.faith.of('lyra'), { faith: 95, stance: 'follower' });
    assert.equal(V.canMake(g.lyra).reason, 'lyra', 'Lyra lives for herself');
    assert.ok(V.make(tob).ok);
    assert.ok(V.is('tobias'));
    assert.match(V.lines[V.lines.length - 1].text, /\w/, 'they answer gladly');
    assert.match(G.thoughts.get('tobias').thought, /chose me/i);
    follower('bram');
    assert.equal(V.canMake(g.entities.get('bram')).reason, 'taken', 'one at a time');
    assert.ok(V.release().ok);
    assert.ok(!V.is('tobias'));
    assert.ok(V.canMake(g.entities.get('bram')).ok, 'released: another may be chosen');
    // A servant never betrays.
    V.make(g.entities.get('bram'));
    G.regard.addWrong('crows', 'bram');
    assert.equal(G.betrayal.eligible(g.entities.get('bram')), false);
    assert.equal(G.betrayal.turn(g.entities.get('bram')), null);
  } finally {
    restore();
  }
});

test('item 4: typed words are read by the rules into the same orders as the buttons; never a child', async () => {
  const restore = quiet();
  try {
    const { g, V, follower } = servantWorld();
    V.make(follower('tobias'));
    const P = (t) => parseOrder(g, t, 'tobias');
    assert.equal(P('go and tell people about me').kind, 'preach');
    assert.equal(P('Spread my word in the village').kind, 'preach');
    assert.deepEqual([P('Kill Corran').kind, P('Kill Corran').target?.id], ['kill', 'corran']);
    assert.deepEqual([P('I want Garrick dead').kind, P('I want Garrick dead').target?.id], ['kill', 'garrick']);
    assert.deepEqual([P('Bring Bram to my stones').kind, P('Bring Bram to my stones').target?.id], ['bring', 'bram']);
    assert.equal(P('kill').reason, 'who');
    assert.equal(P('Well done, my servant').kind, 'praise');
    // The same order as the button's.
    const r = await V.say('Kill Corran');
    assert.ok(r.ok && r.kind === 'kill' && V.order.kind === 'kill' && V.order.target === 'corran');
    const viaButton = V.command('kill', g.entities.get('corran'), 'card');
    assert.ok(viaButton.ok && V.order.kind === 'kill' && V.order.target === 'corran', 'the button gives the same order');
    // Never a child: not by words, not by the button.
    const rc = await V.say('Kill Pip');
    assert.equal(rc.reason, 'child');
    assert.match(V.lines[V.lines.length - 1].text, /child/i);
    assert.equal(V.command('kill', g.entities.get('pip')).reason, 'child');
    assert.equal(V.command('bring', g.entities.get('tansy')).reason, 'child');
    assert.notEqual(V.order?.target, 'pip');
  } finally {
    restore();
  }
});

test('item 4: with Claude, it may pick only an order the game offers (and a target it lists); it words the reply', async () => {
  const restore = quiet();
  try {
    const calls = [];
    const provider = {
      id: 'stand-in',
      complete(args) {
        calls.push(args);
        const t = String(args.task);
        if (/a child/.test(t) && /quietly see to/.test(t)) return Promise.resolve({ say: 'I will see to it.', eager: 9, order: 'kill', target: 'pip' });
        return Promise.resolve({ say: 'It shall be as you wish, voice of the stones.', eager: 8, order: 'bring', target: 'bram' });
      },
    };
    const { g, V, follower } = servantWorld({ provider });
    V.make(follower('tobias'));
    const r = await V.say('I would like to meet the smith up close.');
    assert.equal(calls.length >= 1, true, 'Claude was asked');
    assert.ok(calls.every((c) => c.schema && c.schema.properties.order.enum.includes('kill') && !c.schema.properties.target.enum.includes('pip')), 'the schema offers only the orders, and no child');
    assert.equal(r.kind, 'bring');
    assert.equal(V.order?.kind, 'bring');
    assert.equal(V.order?.target, 'bram');
    assert.ok(V.lines.some((l) => l.by === 'claude'));
    // A child named back by Claude is refused by the game.
    const kids = await V.say('a child, quietly see to it');
    assert.notEqual(V.order?.target, 'pip');
    void kids;
    void g;
  } finally {
    restore();
  }
});

test('item 4: a kill, by the murder system: a fight, witnesses, the body, the alarm, the watch, the arrest and the trial; the stranger is never wanted', async () => {
  const restore = quiet();
  try {
    const { g, G, V, run, follower } = servantWorld({ hour: 11 });
    V.make(follower('tobias'));
    const corran = g.entities.get('corran');
    assert.ok(V.command('kill', corran).ok);
    for (let t = 0; t < 400 && V.order; t += 5) await run(5);
    assert.ok(corran.dead, 'Corran is dead');
    const rec = g.murder.dead.corran;
    assert.equal(rec.cause, 'servant');
    assert.equal(rec.by, 'tobias');
    assert.ok(rec.owned, 'what follows is the servant rules\'');
    const d = V.deeds.find((x) => x.victim === 'corran');
    assert.ok(d && d.kind === 'kill');
    assert.ok(d.knows.length > 0, 'people know who did it');
    assert.ok(!g.player.crime, 'the stranger is never wanted in the god game');
    for (let t = 0; t < 2000 && V.deeds.some((x) => x.state !== 'done' && x.state !== 'cold'); t += 10) await run(10);
    const log = G.log.filter((l) => l.kind === 'servant').map((l) => l.text).join('\n');
    if (d.saw.length) {
      assert.ok(rec.foundAt != null, 'seen: the body is found at once (grief, a funeral)');
      assert.match(log, /watch|bell/i);
      assert.ok(['hanged', 'freed', 'killed', 'cast_out'].includes(d.verdict), `the village answered: ${d.verdict}`);
    } else assert.ok(['case', 'cold', 'done', 'hunted', 'held'].includes(d.state));
  } finally {
    restore();
  }
});

test('item 4: the village blames the god only if they know the servant serves it and know of the deed', () => {
  const restore = quiet();
  try {
    const { g, G, V, follower } = servantWorld();
    V.make(follower('tobias'));
    const d = V.newDeed('kill', g.entities.get('corran'), g.entities.get('tobias'), ['elda', 'mira']);
    V.blame(d);
    assert.equal(G.regard.knows('elda'), 0, 'Elda saw the deed but does not know whose servant did it');
    V.addKnownAs('elda'); // Tobias preached to her
    V.blame(d);
    assert.ok(G.regard.knows('elda') > 0, 'now she blames the god');
    assert.equal(G.regard.knows('mira'), 0, 'Mira still does not');
    assert.equal(G.regard.knows('bram'), 0, 'Bram knows nothing of it');
  } finally {
    restore();
  }
});

test('item 4: spreading the word: step 10\'s conversations with a praise topic raise faith; a liar is found out by one who knows a harm', async () => {
  const restore = quiet();
  try {
    const { g, G, V, run, follower } = servantWorld({ hour: 9 });
    V.make(follower('tobias'));
    const before = Object.fromEntries(G.people().map((e) => [e.id, G.faith.of(e.id).faith]));
    G.regard.addWrong('crows', 'garrick'); // Garrick knows a harm the god did
    G.convo.rand = () => 0.1;
    const r = await V.say('go and tell people about me');
    assert.ok(r.ok && V.order.kind === 'preach');
    for (let t = 0; t < 900 && V.order; t += 5) await run(5);
    const last = V.orders[V.orders.length - 1];
    assert.equal(last.result, 'spoken');
    const praise = G.convo.convs.filter((c) => c.topic === 'praise');
    assert.ok(praise.length >= 3, 'real conversations, topic praise');
    const up = praise.filter((c) => c.outcome === 'faith_up').map((c) => c.b);
    assert.ok(up.length >= 1);
    for (const id of up) assert.ok(G.faith.of(id).faith > before[id], `${id}'s faith rose`);
    const gc = praise.find((c) => c.b === 'garrick');
    if (gc) assert.equal(gc.outcome, 'praise_lie', 'Garrick knows what the stones did: a liar');
    assert.ok(V.knownAs.length >= 3, 'those they spoke to know whose servant they are');
  } finally {
    restore();
  }
});

test('item 4: bring someone to the stones: they weigh it as a call, walk up with the servant and wait', async () => {
  const restore = quiet();
  try {
    const { g, G, V, run, follower } = servantWorld({ hour: 9 });
    V.make(follower('tobias'));
    Object.assign(G.faith.of('bram'), { faith: 55, stance: 'believer' });
    G.calls.rand = () => 0.1;
    assert.ok((await V.say('Bring Bram to my stones')).ok);
    for (let t = 0; t < 900 && V.order; t += 5) await run(5);
    const last = V.orders[V.orders.length - 1];
    assert.equal(last.result, 'brought', last.text);
    assert.equal(G.calls.of('bram').answer, 'waiting');
    assert.equal(G.calls.of('bram').how, 'servant');
  } finally {
    restore();
  }
});

test('item 4: saves keep the servant, the order in hand, the chat and the deeds; a save that names a child is not believed', async () => {
  const restore = quiet();
  try {
    const { g, G, V, follower } = servantWorld();
    V.make(follower('tobias'));
    await V.say('Bring Bram to my stones');
    V.newDeed('kill', g.entities.get('corran'), g.entities.get('tobias'), ['elda']);
    V.addKnownAs('elda');
    const data = JSON.parse(JSON.stringify(G.serialize()));
    const g2 = servantWorld().g;
    g2.god.deserialize(JSON.parse(JSON.stringify(data)));
    const V2 = g2.god.servant;
    assert.equal(V2.id, 'tobias');
    assert.equal(V2.order.kind, 'bring');
    assert.equal(V2.order.target, 'bram');
    assert.ok(V2.lines.length >= 2);
    assert.equal(V2.deeds.length, 1);
    assert.deepEqual(V2.knownAs, ['elda']);
    const bad = JSON.parse(JSON.stringify(data));
    bad.servant.id = 'pip';
    const g3 = servantWorld().g;
    g3.god.deserialize(bad);
    assert.equal(g3.god.servant.id, null, 'never a child');
    // Seekers are kept too.
    assert.deepEqual(g2.god.seekers.list().sort(), G.seekers.list().sort());
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------- the tester's findings

test('tester 1: words that forbid or ask about a killing start none; a child named anywhere refuses the whole order; a bare "dead" is no order', async () => {
  const restore = quiet();
  try {
    const { g, V, follower } = servantWorld();
    V.make(follower('bram'));
    const P = (t) => parseOrder(g, t, 'bram');
    for (const t of ["Don't kill Corran.", 'Never kill Wys', 'Do not kill anyone', 'Spare Corran', 'Leave him alone, do not kill him']) assert.equal(P(t).kind, null, t);
    assert.equal(P('Is Corran dead?').kind, null, 'a question');
    assert.equal(P('Corran is dead.').kind, null, 'a bare "dead" is no order');
    assert.deepEqual([P('I want Elda dead').kind, P('I want Elda dead').target?.id], ['kill', 'elda'], 'but wanting them dead is');
    const kid = P('kill Nell and Kit');
    assert.equal(kid.reason, 'child');
    const r = await V.say("Don't kill Corran.");
    assert.equal(r.reason, 'forbid');
    assert.ok(!V.order, 'no order');
    assert.doesNotMatch(V.lines[V.lines.length - 1].text, /done|dawn/i);
    const r2 = await V.say('kill Nell and Kit');
    assert.equal(r2.reason, 'child');
    assert.ok(!V.order, 'not even Nell: the order named a child');
  } finally {
    restore();
  }
});

test('tester 2: in the god game a rescuer calls the one who is down by name, never the presence; Lyra uses her plain lines', async () => {
  const { speak, lineFor } = await import('../src/survival/rescue.js');
  const restore = quiet();
  try {
    const { g } = servantWorld();
    const said = [];
    const sv = { game: g, jobs: new Map([[g.lyra, { rec: { actor: g.entities.get('corran') } }]]) };
    g.bubbles.say = (e, t) => said.push(t);
    g.lyra.behavior.say = (t) => said.push(t);
    for (let i = 0; i < 20; i++) speak(sv, g.lyra, lineFor(sv, g.lyra, 'see') || '{P}! Hold on!', 'shout');
    assert.ok(said.length > 0);
    for (const t of said) {
      assert.doesNotMatch(t, /presence|stranger|mountain|you and me/i, t);
    }
    assert.ok(said.some((t) => /Corran/.test(t)) || said.every((t) => !/\{P\}/.test(t)), 'the one who is down');
  } finally {
    restore();
  }
});

test('tester 3: in the god game Lyra takes no coin job in a living great one\'s ground (she died at the quarry on day 1)', async () => {
  const { chooseJob } = await import('../src/ai/mind/autonomy_agenda.js');
  const restore = quiet();
  try {
    const { g } = servantWorld({ hour: 7 });
    const c = g.locations.get('stonecut_quarry').center;
    g.god.great.zones = { mother_of_slimes: { x: c.x, y: c.y, r: 90 } };
    const v = g.lyra.mind.autonomy._planView(7);
    assert.equal(v.greatAt('stonecut_quarry'), true);
    for (let d = 1; d < 60; d++) assert.notEqual(chooseJob({ ...v, day: d }, d)?.at, 'stonecut_quarry', `day ${d}`);
  } finally {
    restore();
  }
});

test('tester 4: the Signs card has a live key (not rebuilt a few times a second under the mouse)', () => {
  const v3 = readFileSync(new URL('../src/god/view3.js', import.meta.url), 'utf8');
  assert.match(v3, /signsCard\(el, close\) \{[\s\S]{0,900}this\.cardLive = \{ key, keyAt: key\(\) \}/);
  assert.doesNotMatch(v3.match(/const key = \(\) => `[^`]*`/)[0], /might\)/, 'might ticking up does not rebuild it');
});

test('tester 5: an unseen killing that someone heard says so (no "nobody saw it" before "the watch knows")', () => {
  const restore = quiet();
  try {
    const { g, G, V, follower } = servantWorld();
    V.make(follower('bram'));
    V.command('kill', g.entities.get('corran'));
    V.order.heard = ['wys'];
    V.onKill({ id: 'corran', place: null }, { seen: [], killer: g.entities.get('bram'), opts: { cause: 'servant' } });
    const last = G.log.filter((l) => l.kind === 'servant').pop().text;
    assert.match(last, /Nobody saw it, but Wys heard/);
  } finally {
    restore();
  }
});

test('tester 6: a sleeper in bed is clickable (the pick looks low and wide for someone asleep)', () => {
  const v = readFileSync(new URL('../src/god/view.js', import.meta.url), 'utf8');
  assert.match(v, /const lying = e\.state === 'sleep' && isPerson\(e\)/);
});
