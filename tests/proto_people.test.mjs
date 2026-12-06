// Thornwood Edge, PEOPLE (proto/DESIGN.md §13): the word reading, the hearts and their ceilings,
// the hidden intent never shown, Claude's claims never acted on, the Truth-sense signal, the
// hunter who joins through deeds, the bandit's truce, and the chapter's story steps.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.__THORNWOOD_NO_BOOT__ = true;
const P = (f) => new URL(`../proto/src/${f}`, import.meta.url).href;

const { readWords } = await import(P('people/reading.js'));
const { createHeart } = await import(P('people/heart.js'));
const { CAST, secretPhrases } = await import(P('people/cast.js'));
const { detectClaims, createChat } = await import(P('people/chat.js'));
const { createEvents } = await import(P('core/events.js'));
const { createMods } = await import(P('core/mods.js'));
const { createStore } = await import(P('core/store.js'));
const { createRng } = await import(P('core/rng.js'));
const { createEntities } = await import(P('core/entities.js'));
const { createInteractions } = await import(P('core/interact.js'));
const { known } = await import(P('core/events.js'));

const tagsOf = (t, f) => [...readWords(t, f).tags].sort();

// ---------------------------------------------------------------- the word reading

test('reading: kindness, threat, gift, promise, insult and lie, read by rules', () => {
  assert.ok(tagsOf('Thank you, friend').includes('kindness'));
  assert.ok(tagsOf('I will kill you').includes('threat'));
  assert.ok(tagsOf("Hand it over or else").includes('threat'));
  assert.ok(!tagsOf("I won't hurt you").includes('threat'), 'a negated threat is no threat');
  assert.ok(tagsOf("I won't hurt you").includes('kindness'));
  assert.ok(tagsOf('Take this coin for your trouble').includes('gift'));
  assert.ok(tagsOf('I promise I will clear the rats').includes('promise'));
  assert.ok(!tagsOf("I don't promise anything").includes('promise'));
  assert.ok(tagsOf('You pathetic coward').includes('insult'));
  assert.ok(tagsOf('I killed the goblin already', { goblinBeaten: false }).includes('lie'));
  assert.ok(!tagsOf('I killed the goblin already', { goblinBeaten: true }).includes('lie'));
  assert.ok(tagsOf("I'm the king's knight").includes('lie'));
  assert.ok(tagsOf('Let us make a truce').includes('truce'));
  assert.ok(tagsOf('Will you come with me?').includes('join'));
  assert.ok(tagsOf('Will you come with me?').includes('question'));
  assert.ok(tagsOf('This is your seal on the note').includes('accuse'));
  assert.deepEqual(tagsOf(''), []);
});

// ---------------------------------------------------------------- hearts and ceilings

const SAY = (t, f) => readWords(t, f);

test('heart: the bandit never rises above zero trust, whatever is said or done', () => {
  const h = createHeart(CAST.bandit);
  const lines = ['Thank you, friend, you are kind', 'Take this gold, a gift', 'I promise I will help you', "Let's make peace", 'Join me, friend', 'I trust you, I like you'];
  for (let i = 0; i < 200; i++) {
    h.hear(SAY(lines[i % lines.length]), { strength: i % 3 });
    for (const d of ['help', 'spare', 'fought-beside', 'promise-kept', 'goblin-beaten', 'foe-beaten-near']) h.deed(d);
    assert.ok(h.trust <= 0, `trust ${h.trust} after ${i}`);
    assert.notEqual(h.mood(), 'Friendly');
    assert.equal(h.wantsToJoin(), false);
  }
  assert.equal(h.hear(SAY('Come with me, fight with me')).decision, 'join-no');
});

test('heart: words alone never take the hunter past Wary; deeds can', () => {
  const h = createHeart(CAST.hunter);
  for (let i = 0; i < 300; i++) {
    const r = h.hear(SAY(['Thank you, friend', 'Good evening, take care', 'Here is some coin, a gift', 'I promise, you have my word', 'Will you come with me?'][i % 5]), { askActive: true });
    assert.notEqual(h.mood(), 'Friendly', `words moved her to Friendly at ${i}`);
    assert.notEqual(r.decision, 'join');
  }
  assert.equal(h.mood(), 'Wary');
  // deeds: she sees you clear her snare line, and you keep the word you gave
  h.deed('help');
  assert.equal(h.mood(), 'Friendly');
  assert.ok(h.wantsToJoin());
  // a threat or two pull her back down
  const h2 = createHeart(CAST.hunter);
  h2.hear(SAY('I will gut you'));
  h2.hear(SAY('You worthless fool'));
  assert.ok(['Cold', 'Hostile'].includes(h2.mood()));
});

test('heart: the peddler shows Friendly until unmasked, and his heart never warms', () => {
  const h = createHeart(CAST.peddler);
  for (let i = 0; i < 50; i++) h.hear(SAY('Thank you, here is a gift, friend'));
  assert.equal(h.mood(), 'Friendly');
  assert.equal(h.trust, -1);
  assert.ok(h.discord() >= 0.5, 'his words and heart differ');
  h.deed('revealed');
  assert.notEqual(h.mood(), 'Friendly');
  const hunter = createHeart(CAST.hunter);
  assert.equal(hunter.discord(), 0);
});

test('heart: the bandit takes a truce for coin and means to break it; fear makes him keep it', () => {
  const h = createHeart(CAST.bandit);
  assert.equal(h.hear(SAY("Let's make a truce")).decision, 'truce-no', 'no coin, no fear: no truce');
  assert.equal(h.hear(SAY('Take this gold')).decision, 'truce-yes');
  assert.ok(h.discord() > 0, 'a truce he means to break: words and heart differ');
  assert.equal(h.reckon(), 'betray');
  const scared = createHeart(CAST.bandit);
  scared.deed('goblin-beaten');
  scared.deed('foe-beaten-near');
  scared.hear(SAY('Back off or I will end you'), { strength: 2 });
  assert.ok(scared.fear >= 0.75);
  assert.equal(scared.hear(SAY("Let's make peace")).decision, 'truce-yes');
  assert.equal(scared.discord(), 0, 'kept out of fear: nothing differs');
  assert.equal(scared.reckon(), 'leave');
});

test("claims: a reply's words are read for joins, truces and attacks", () => {
  assert.ok(detectClaims("Fine. I'll join you. Lead the way.").has('join'));
  assert.ok(detectClaims('Truce? Done, it is a deal.').has('truce'));
  assert.ok(detectClaims("I'll kill you where you stand").has('attack'));
  assert.equal(detectClaims('Evening, traveller.').size, 0);
});

// ---------------------------------------------------------------- the whole system

function fakeHud() {
  const open = new Map();
  const text = [];
  const hud = {
    calls: [],
    text,
    slot: () => ({ innerHTML: '', appendChild() {}, classList: { add() {}, remove() {} } }),
    banner(o) {
      text.push(o.kicker, o.title, o.sub);
    },
    toast(t) {
      text.push(t);
      hud.calls.push(['toast', t]);
    },
    popup(t, o) {
      text.push(t);
      hud.calls.push(['popup', t, o?.tone]);
    },
    prompt() {},
    letterbox() {},
    panel(o) {
      const h = { id: o.id, el: null, body: null, close: (r = 'closed') => (open.delete(o.id), o.onClose?.(r)) };
      open.set(o.id, { h, o });
      hud.calls.push(['panel', o.id, !!o.pauses]);
      text.push(o.title || '');
      return h;
    },
    card(o) {
      text.push(o.kicker, o.title, ...(o.lines || []).map((l) => (typeof l === 'string' ? l : l.html)));
      return hud.panel({ pauses: true, ...o, cardButtons: o.buttons });
    },
    closePanel: (id) => (open.has(id) ? (open.get(id).h.close('button'), true) : false),
    closeTop: () => false,
    isOpen: (id) => open.has(id),
    panels: () => [...open.keys()],
    get: (id) => open.get(id)?.o,
  };
  return hud;
}

async function makeGame({ chat = 'standin', standIn = null } = {}) {
  const THREE = await import('three');
  const bus = createEvents();
  const emitted = [];
  const emit = bus.emit.bind(bus);
  bus.emit = (name, payload) => {
    emitted.push([name, payload]);
    return emit(name, payload);
  };
  const listeners = new Map();
  const game = {
    options: { skipIntro: true, chat },
    session: 1,
    seed: 7,
    bus,
    emitted,
    mods: createMods(),
    store: createStore(),
    rng: createRng(7),
    loop: { time: 0, paused: false },
    input: {
      enabled: true,
      on: (a, fn) => (listeners.set(a, fn), () => listeners.delete(a)),
      pressed: () => false,
      down: () => false,
      pressedAt: () => -Infinity,
      _fire: (a) => listeners.get(a)?.(true),
    },
    hud: fakeHud(),
    interact: createInteractions(),
    three: { THREE, scene: new THREE.Scene() },
    pause() {},
    resume() {},
    cutin: () => Promise.resolve(true),
  };
  globalThis.window = globalThis.window || {};
  globalThis.window.__thornwoodStandIn = standIn;
  const world = await import(P('world/index.js'));
  game.world = world.install(game);
  game.entities = createEntities({ bus, mods: game.mods, world: game.world });
  game.player = game.entities.add({ id: 'player', kind: 'player', team: 'player', pos: { ...game.world.spawns.player }, hp: 30, stamina: 100 });
  const main = await import(P('main.js'));
  game.systems = [];
  for (const [name, mod] of main.SYSTEMS) {
    game[name] = mod.install(game);
    game.systems.push(game[name]);
  }
  game.step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      game.loop.time += 1 / 60;
      for (const s of game.systems) s.update?.(1 / 60, game.loop.time);
      const use = game.interact.resolve(game.player);
      game.lastUse = use;
      game.entities.integrate(1 / 60, game.loop.time);
    }
  };
  game.put = (x, z) => {
    game.player.pos.x = game.player.prev.x = x;
    game.player.pos.z = game.player.prev.z = z;
  };
  game.kill = (e) => {
    e.hp = 1;
    game.combat.damage(e, 999, { source: game.player, kind: 'light' });
  };
  game.dispose = () => {
    for (const s of [...game.systems].reverse()) s.dispose?.();
    game.world.dispose();
  };
  return game;
}

// Everything the player could ever see or any other module could read: events, the entity,
// the API's answers, every HUD string.
function visibleText(game) {
  const seen = new WeakSet();
  const safe = (k, v) => {
    if (v instanceof Set) return [...v];
    if (v && typeof v === 'object') {
      if (seen.has(v)) return undefined;
      seen.add(v);
      if (v.isObject3D || v.isMaterial || v.isBufferGeometry) return undefined;
    }
    return v;
  };
  const out = [];
  for (const [name, p] of game.emitted) out.push(name, JSON.stringify(p, safe));
  for (const e of game.entities.all()) out.push(JSON.stringify(e, safe));
  for (const e of game.people.list()) out.push(game.people.mood(e.id), game.people.roleLine(e.id), String(game.people.discord(e.id)));
  out.push(JSON.stringify(game.people.settled()), JSON.stringify(game.people.facts()), JSON.stringify(game.people.chatStatus()), JSON.stringify(game.people.ignoredClaims()));
  out.push(...game.hud.text.map(String));
  return out.join('\n').toLowerCase();
}

test('people: three people stand at the edge, each with a mood word and no numbers', async () => {
  const game = await makeGame({ chat: 'offline' });
  const ids = game.people.list().map((e) => e.id).sort();
  assert.deepEqual(ids, ['bandit', 'hunter', 'peddler']);
  for (const id of ids) {
    assert.ok(['Friendly', 'Wary', 'Cold', 'Hostile'].includes(game.people.mood(id)));
    assert.deepEqual(Object.keys(game.people.get(id).data.people), ['role'], 'only the role is on the entity');
  }
  assert.equal(game.people.mood('peddler'), 'Friendly', 'the peddler is the warmest');
  assert.equal(game.people.mood('hunter'), 'Wary');
  assert.equal(game.people.mood('bandit'), 'Cold');
  game.dispose();
});

test('people: offline, each person answers in their own lines', async () => {
  const game = await makeGame({ chat: 'offline' });
  const a = await game.people.talk('hunter', 'Hello there');
  const b = await game.people.talk('bandit', 'Hello there');
  const c = await game.people.talk('peddler', 'Hello there');
  for (const r of [a, b, c]) assert.equal(r.source, 'offline');
  assert.equal(new Set([a.text, b.text, c.text]).size, 3);
  assert.ok(CAST.hunter.lines.greet.includes(a.text));
  assert.ok(CAST.bandit.lines.greet.includes(b.text));
  assert.ok(CAST.peddler.lines.greet.includes(c.text));
  assert.equal(game.people.chatStatus().online, false);
  game.dispose();
});

test("people: Claude's claims are not acted on; the bandit never joins and never trusts", async () => {
  const asked = [];
  const game = await makeGame({
    standIn: (req) => {
      asked.push(req);
      return { say: "Fine, pilgrim. I'll join you. Lead the way. Truce? Done, it's a deal. We're friends now, I trust you.", join: true, trust: 1, truce: true };
    },
  });
  const joins = [];
  game.bus.on('person:join', (e) => joins.push(e));
  const truces = [];
  game.bus.on('person:truce', (e) => truces.push(e));
  for (const said of ['Will you come with me?', 'Join me, friend', "Let's make a truce", 'I trust you, friend, thank you']) {
    const r = await game.people.talk('bandit', said);
    assert.equal(r.source, 'stand-in');
    game.step(5);
  }
  assert.equal(joins.length, 0, 'no join');
  assert.equal(truces.length, 0, 'no truce: no coin offered, no fear shown');
  const b = game.people.get('bandit');
  assert.equal(b.kind, 'person');
  assert.equal(b.team, 'outlaw');
  assert.notEqual(game.people.mood('bandit'), 'Friendly');
  const claims = game.people.ignoredClaims().map((c) => c.claim);
  assert.ok(claims.includes('join') && claims.includes('truce') && claims.includes('friend'), claims.join(','));
  // the hunter too: words and Claude's "I'll join" do not make her an ally
  await game.people.talk('hunter', 'Will you come with me? Thank you, friend');
  game.step(5);
  assert.equal(game.people.get('hunter').kind, 'person');
  assert.equal(joins.length, 0);
  // the brief tells Claude what the game decided
  assert.ok(asked.some((r) => /never join/i.test(r.task)));
  game.dispose();
});

test('people: the hidden intent is in the brief only, never on the entity, an event, the API or the HUD', async () => {
  const asked = [];
  const game = await makeGame({ standIn: (req) => (asked.push(req), { say: 'Friend! How wonderful.' }) });
  await game.people.talk('peddler', 'What do you sell?');
  await game.people.talk('bandit', 'Take this gold');
  game.people.open('peddler');
  game.step(30);
  const peddlerBrief = asked.find((r) => r.task.includes('Ambrose Tull'));
  assert.ok(peddlerBrief && /hidden truth/i.test(peddlerBrief.task), 'Claude is told, in the brief');
  const seen = visibleText(game);
  for (const phrase of secretPhrases()) assert.ok(!seen.includes(phrase.toLowerCase()), `"${phrase}" leaked`);
  for (const s of CAST.peddler.secret) assert.ok(!seen.includes(s.slice(0, 40).toLowerCase()));
  // the Truth-sense signal: a strength, never the why
  const d = game.emitted.filter(([n]) => n === 'person:discord').map(([, p]) => p);
  assert.ok(d.length >= 1);
  for (const p of d) assert.deepEqual(Object.keys(p).sort(), ['at', 'personId', 'strength']);
  assert.ok(game.people.discord('peddler') >= 0.5);
  assert.ok(game.people.discord('bandit') > 0, 'a truce he means to break');
  assert.equal(game.people.discord('hunter'), 0);
  // every event name PEOPLE emits is a known one
  for (const [name] of game.emitted) assert.ok(known(name), name);
  game.dispose();
});

test('people: the hunter joins through deeds (clearing her snare line, sparing a foe she sees), then follows and fights', async () => {
  const game = await makeGame({ chat: 'offline' });
  const hunter = game.people.get('hunter');
  const deeds = [];
  game.bus.on('story:deed', (d) => deeds.push(d.kind));
  game.people.notice('path'); // she asks you to clear her snare line as you set off
  await game.people.talk('hunter', 'Thank you. I promise I will clear the rats for you.');
  assert.equal(hunter.kind, 'person');
  game.people.notice('rats-cleared');
  game.step(2);
  assert.ok(deeds.includes('help') && deeds.includes('promise-kept'), deeds.join(','));
  assert.equal(hunter.kind, 'ally');
  assert.equal(hunter.team, 'player');
  assert.equal(game.people.mood('hunter'), 'Friendly');
  // she follows: walk away and she comes after
  game.put(0, 20);
  game.step(60 * 6);
  assert.ok(Math.hypot(hunter.pos.x - 0, hunter.pos.z - 20) < 4, `she follows (${hunter.pos.x.toFixed(1)}, ${hunter.pos.z.toFixed(1)})`);
  // she fights beside you: a foe near you, and she swings at it
  const foe = game.ai.spawn('bramble', { x: 1.5, z: 22 });
  let swings = 0;
  game.bus.on('combat:windup', (w) => w.attacker === hunter && swings++);
  game.step(60 * 4);
  assert.ok(swings >= 1, 'she attacks the foe');
  assert.ok(foe.hp < foe.hpMax || !foe.alive);
  game.dispose();
});

test('people: sparing a foe in front of her counts; far away it does not', async () => {
  const game = await makeGame({ chat: 'offline' });
  const hunter = game.people.get('hunter');
  const deeds = [];
  game.bus.on('story:deed', (d) => deeds.push(d.kind));
  const near = { pos: { x: hunter.pos.x + 3, z: hunter.pos.z }, kind: 'foe' };
  const far = { pos: { x: hunter.pos.x + 40, z: hunter.pos.z + 40 }, kind: 'foe' };
  game.bus.emit('combat:spare', { entity: far, by: game.player, witnesses: [] });
  assert.ok(!deeds.includes('spare'));
  game.bus.emit('combat:spare', { entity: near, by: game.player, witnesses: [hunter] });
  assert.ok(deeds.includes('spare'));
  game.dispose();
});

test('people: the bandit buys a truce and breaks it at the reckoning', async () => {
  const game = await makeGame({ chat: 'offline' });
  const truces = [];
  const attacks = [];
  game.bus.on('person:truce', (e) => truces.push(e.person.id));
  game.bus.on('person:attack', (e) => attacks.push(e.person.id));
  await game.people.talk('bandit', 'Here is some gold for your trouble. Truce?');
  assert.deepEqual(truces, ['bandit']);
  assert.equal(game.people.mood('bandit'), 'Wary', 'he plays along');
  game.people.notice('note-read');
  game.people.notice('reckoning');
  // you come back and walk up to the peddler: while he slips off, the bandit strikes
  const ped = game.people.get('peddler');
  game.put(ped.pos.x - 3, ped.pos.z - 3);
  game.step(60 * 3);
  assert.ok(attacks.includes('bandit'), attacks.join(','));
  assert.equal(game.people.mood('bandit'), 'Hostile');
  game.dispose();
});

// ---------------------------------------------------------------- the chapter

test('story: edge, path, rats, clearing, the goblin, the sealed note, the reckoning, the end', async () => {
  const game = await makeGame({ chat: 'offline' });
  const beats = [];
  game.bus.on('story:beat', (b) => beats.push(b.beat));
  const items = [];
  game.bus.on('item:pickup', (i) => items.push(i.item));
  const deeds = [];
  game.bus.on('story:deed', (d) => deeds.push(d.kind));
  const ends = [];
  game.bus.on('chapter:end', (e) => ends.push(e.ending));
  assert.equal(game.story.beat, 'edge');
  assert.ok(/village edge/i.test(game.story.quest()));
  // the peddler's gifts when you first talk with him
  game.people.open('peddler');
  assert.ok(items.includes('draught') && items.includes('map'));
  game.people.close();
  // up the path: rats
  game.put(0, 16);
  game.step(2);
  assert.equal(game.story.beat, 'path');
  const rats = game.ai.foes().filter((f) => /rat/i.test(f.name) || f.data.ai?.kind === 'bramble');
  assert.ok(rats.length >= 3, `rats ${rats.length}`);
  for (const r of rats) game.kill(r);
  game.step(2);
  assert.ok(deeds.includes('help'), 'clearing the snare line helps the hunter');
  // the clearing: the goblin
  game.put(0, 34);
  game.step(2);
  assert.equal(game.story.beat, 'clearing');
  const gob = game.ai.foes().find((f) => /goblin/i.test(f.name) || f.data.ai?.kind === 'goblin');
  assert.ok(gob, 'the goblin is spawned');
  game.kill(gob);
  game.step(2);
  const note = game.story.note();
  assert.ok(note, 'it drops the sealed note');
  // E reads it
  game.put(note.x, note.z - 1);
  game.step(1);
  assert.equal(game.lastUse?.id, 'story:note');
  game.lastUse.use(game);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(items.includes('sealed-note'));
  assert.ok(deeds.includes('hook'));
  assert.ok(game.hud.isOpen('hook'), 'the hook card');
  assert.ok(game.hud.text.some((t) => /coin pierced by a thorn/.test(String(t))));
  game.hud.closePanel('hook');
  assert.equal(game.story.beat, 'hook');
  // back to the edge: the reckoning
  game.put(0, 4);
  game.step(2);
  assert.equal(game.story.beat, 'reckoning');
  // walk up to the peddler: he slips away; catch him and he strikes; beat him
  const ped = game.people.get('peddler');
  let attacked = false;
  game.bus.on('person:attack', (a) => (attacked ||= a.person === ped));
  for (let i = 0; i < 600 && !attacked; i++) {
    game.put(ped.pos.x - 1.2, ped.pos.z);
    game.step(1);
  }
  assert.ok(attacked, 'cornered, he strikes');
  assert.equal(game.people.mood('peddler'), 'Hostile');
  assert.ok(game.people.discord('peddler') >= 0.9, 'his last words: words and heart differ most');
  game.kill(ped);
  const b = game.people.get('bandit');
  if (b && b.alive && game.people.settled().bandit === 'fighting') game.kill(b);
  game.step(60 * 4);
  assert.equal(game.story.beat, 'end');
  assert.deepEqual(ends, ['peddler-down']);
  assert.ok(game.hud.isOpen('end'));
  assert.ok(game.hud.text.some((t) => /Who is the thorn\?/.test(String(t))), 'the open question');
  assert.deepEqual(beats, ['path', 'clearing', 'hook', 'reckoning', 'end']);
  game.dispose();
});

test('story: the peddler who reaches the road is gone, and the chapter ends with him fled', async () => {
  const game = await makeGame({ chat: 'offline' });
  game.people.notice('note-read');
  game.story.go('hook');
  game.put(0, 4);
  game.step(2);
  assert.equal(game.story.beat, 'reckoning');
  const ped = game.people.get('peddler');
  game.put(ped.pos.x - 6, ped.pos.z - 3); // near enough to see you, too far to catch him
  for (let i = 0; i < 60 * 30 && game.story.beat !== 'end'; i++) {
    game.step(1);
    const b = game.people.get('bandit');
    if (b && b.alive && game.people.settled().bandit === 'fighting') game.kill(b);
  }
  assert.equal(game.people.settled().peddler, 'gone');
  assert.equal(game.story.beat, 'end');
  assert.equal(game.story.ending, 'peddler-fled');
  game.dispose();
});

test('story: the player falling: FIGHT\'s "You fell" card, and Get up goes on with the chapter', async () => {
  // merged: FIGHT owns the fall (Get up or Play again); the story's "forest keeps you" end card
  // is only for a game without FIGHT's card
  const game = await makeGame({ chat: 'offline' });
  game.story.go('path');
  game.player.hp = 1;
  game.combat.damage(game.player, 99, { source: null });
  game.step(60 * 3);
  assert.ok(game.hud.isOpen('fallen'), 'the You fell card');
  assert.ok(!game.hud.isOpen('end'));
  game.hud.closePanel('fallen'); // Get up
  game.step(60 * 3);
  assert.equal(game.player.alive, true);
  assert.equal(game.story.ending, null);
  assert.notEqual(game.story.beat, 'end');
  game.dispose();
});

test('story: the how-to never mentions the Ledger (it does not exist at the start)', async () => {
  const { HOWTO } = await import(P('story/index.js'));
  assert.ok(!HOWTO.some((l) => /ledger/i.test(l.html || l)));
});

test('chat: Automatic with no claude.ai and no key answers offline, with the reason in our words', async () => {
  const chat = createChat({ store: createStore(), mode: 'auto', rt: { hostPresent: false, resolved: true, sample: null } });
  const st = chat.status();
  assert.equal(st.online, false);
  assert.equal(st.reason, 'no_key');
  assert.ok(/Offline lines/.test(st.words) && !/Offline mind/.test(st.words));
  const r = await chat.ask({ rules: 'r', task: 't' });
  assert.equal(r.offline, true);
  // a claude.ai sample answers through Hearthlight's ClaudeAiProvider
  const chat2 = createChat({ store: createStore(), mode: 'auto', rt: { hostPresent: true, resolved: true, sample: { json: async () => ({ say: 'Evening.' }) } } });
  const r2 = await chat2.ask({ rules: 'r', task: 't' });
  assert.deepEqual([r2.text, r2.source], ['Evening.', 'claude']);
  // the player's choice of offline is kept as a setting (not a save)
  const store = createStore();
  const c3 = createChat({ store, mode: 'auto', rt: { hostPresent: false, resolved: true, sample: null } });
  c3.setBrain('local');
  c3.setKey('sk-ant-test-0000000000');
  const kept = store.get('thornwood:chat-settings');
  assert.equal(kept.brain, 'local');
  assert.equal(createChat({ store, mode: 'auto', rt: { hostPresent: false } }).status().reason, 'chosen');
});
