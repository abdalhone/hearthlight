// Thornwood Edge, SOUND (proto/DESIGN.md §18): the mix and its groups, positional pan and
// falloff, nothing before the first click, the hush (pause, hidden tab), every event's sound, the
// footfalls by ground, out of stamina, the music's layers, the ambience by place. Node has no
// WebAudio: a small stand-in AudioContext counts what starts. The browser check is
// scripts/proto_sound_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modelNamePattern } from './proto_model_words.mjs';

globalThis.__THORNWOOD_NO_BOOT__ = true;
const P = (f) => new URL(`../proto/src/${f}`, import.meta.url).href;

const { createAudioEngine, cleanMix, mixLevels, spatialize, loadMix, DEFAULT_MIX, GROUPS, SOUND_KEY } = await import(P('audio/engine.js'));
const { SOUNDS, SOUND_NAMES, VOICES, syllablesFor } = await import(P('audio/sounds.js'));
const { createMusic, chordOf, nextIndex, SCALE, CHORDS } = await import(P('audio/music.js'));
const { createAmbience, fireLevel, PLACES } = await import(P('audio/ambience.js'));
const sound = await import(P('audio/index.js'));
const { createEvents, known } = await import(P('core/events.js'));
const { createStore } = await import(P('core/store.js'));
const { pathX } = await import(P('world/layout.js'));

// ---- a stand-in AudioContext: just enough graph to count what starts ----
function fakeAC() {
  const counts = { contexts: 0, starts: 0, suspends: 0, resumes: 0 };
  const param = (v = 0) => ({
    value: v,
    setValueAtTime(x) {
      this.value = x;
    },
    linearRampToValueAtTime(x) {
      this.value = x;
    },
    exponentialRampToValueAtTime(x) {
      this.value = x;
    },
    setTargetAtTime(x) {
      this.value = x;
    },
    cancelScheduledValues() {},
  });
  const node = (extra = {}) => ({ connect: (n) => n, disconnect() {}, ...extra });
  class AC {
    constructor() {
      counts.contexts++;
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.state = 'running';
      this.destination = node();
    }
    createGain() {
      return node({ gain: param(1) });
    }
    createOscillator() {
      return node({ type: 'sine', frequency: param(440), detune: param(0), start: () => counts.starts++, stop() {} });
    }
    createBufferSource() {
      return node({ buffer: null, loop: false, playbackRate: param(1), start: () => counts.starts++, stop() {} });
    }
    createBiquadFilter() {
      return node({ type: 'lowpass', frequency: param(350), Q: param(1) });
    }
    createDynamicsCompressor() {
      return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
    }
    createStereoPanner() {
      return node({ pan: param(0) });
    }
    createBuffer(ch, len, rate) {
      return { duration: len / rate, numberOfChannels: ch, getChannelData: () => new Float32Array(len) };
    }
    suspend() {
      counts.suspends++;
      this.state = 'suspended';
      return Promise.resolve();
    }
    resume() {
      counts.resumes++;
      this.state = 'running';
      return Promise.resolve();
    }
  }
  return { AC, counts };
}

// ---------------------------------------------------------------- the mix and the ears

test('mix: defaults, cleaning, master folded into each group, mute is silence', () => {
  assert.deepEqual(GROUPS, ['music', 'effects', 'ambience', 'voices']);
  assert.deepEqual(cleanMix({ music: 2, effects: -1, voices: 'x', muted: 1 }), { ...DEFAULT_MIX, music: 1, effects: 0, muted: true });
  const lv = mixLevels({ master: 0.5, music: 0.4, effects: 1, ambience: 0, voices: 0.8 });
  assert.equal(lv.master, 0.5);
  assert.equal(lv.music, 0.2);
  assert.equal(lv.ambience, 0);
  for (const v of Object.values(mixLevels({ ...DEFAULT_MIX, muted: true }))) assert.equal(v, 0);
  // kept under the game's own key, in thornwood:
  assert.ok(SOUND_KEY.startsWith('thornwood:'));
  const store = createStore();
  store.set(SOUND_KEY, { music: 0.25 });
  assert.equal(loadMix(store).music, 0.25);
  assert.equal(loadMix(null).music, DEFAULT_MIX.music);
});

test('ears: a sound to the camera\'s right pans right; far sounds fade to nothing', () => {
  // a camera looking along +z: its right hand is -x (DESIGN §2.1)
  const L = { x: 0, z: 0, rx: -1, rz: 0 };
  assert.ok(spatialize({ x: -5, z: 0 }, L).pan > 0.3, 'right');
  assert.ok(spatialize({ x: 5, z: 0 }, L).pan < -0.3, 'left');
  assert.equal(spatialize({ x: 0, z: 3 }, L).gain, 1, 'near: full');
  const g10 = spatialize({ x: 0, z: 10 }, L).gain;
  const g20 = spatialize({ x: 0, z: 20 }, L).gain;
  assert.ok(g10 < 1 && g20 < g10 && g20 > 0, `${g10} ${g20}`);
  assert.equal(spatialize({ x: 0, z: 40 }, L).gain, 0, 'far: nothing');
  assert.deepEqual(spatialize(null, L), { gain: 1, pan: 0, dist: 0 }, 'no place: in the head');
});

// ---------------------------------------------------------------- the engine

test('engine: nothing is made and nothing plays before the first click', () => {
  const { AC, counts } = fakeAC();
  const e = createAudioEngine({ store: createStore(), AC });
  assert.equal(e.ctx, null);
  for (const name of SOUND_NAMES) assert.equal(e.play(name), false, name);
  assert.equal(e.group('music'), null);
  assert.equal(e.route('effects'), null);
  assert.equal(counts.contexts, 0);
  assert.equal(counts.starts, 0);
  assert.equal(e.played.length, 0);
  assert.equal(e.unlock(), true);
  assert.equal(counts.contexts, 1);
  assert.equal(e.unlock(), true, 'once');
  assert.equal(counts.contexts, 1);
});

test('engine: every sound starts real nodes in its group; a min gap between repeats', () => {
  const { AC, counts } = fakeAC();
  const e = createAudioEngine({ AC });
  e.unlock();
  for (const name of SOUND_NAMES) {
    const s0 = counts.starts;
    e.ctx.currentTime += 5; // past every gap
    assert.equal(e.play(name, { variant: 3, rarity: 'rare', who: 'bandit', text: 'Well?', syllables: 3, ground: 'dirt' }), true, name);
    assert.ok(counts.starts > s0, `${name} starts nodes`);
    assert.equal(e.played.at(-1).group, SOUNDS[name].group || 'effects');
  }
  assert.equal(e.play('no-such-sound'), false);
  e.ctx.currentTime += 5;
  assert.equal(e.play('parry'), true);
  assert.equal(e.play('parry'), false, 'within its gap');
  // the people's voices go to the voices group; the stings to the music group
  assert.equal(SOUNDS.murmur.group, 'voices');
  assert.equal(SOUNDS['hook-sting'].group, 'music');
  assert.equal(SOUNDS['end-swell'].group, 'music');
});

test('engine: volumes and mute reach the gain nodes, and are kept', () => {
  const { AC } = fakeAC();
  const store = createStore();
  const e = createAudioEngine({ store, AC });
  e.unlock();
  e.setMix({ music: 0.3, master: 0.6 });
  assert.equal(e.nodes.groups.music.gain.value, 0.3);
  assert.equal(e.nodes.master.gain.value, 0.6);
  assert.equal(store.get(SOUND_KEY).music, 0.3);
  assert.equal(e.toggleMute(), true);
  assert.equal(e.nodes.master.gain.value, 0);
  assert.equal(e.toggleMute(), false);
  assert.equal(e.nodes.master.gain.value, 0.6);
  // a new page reads it back
  assert.equal(createAudioEngine({ store, AC }).mix.music, 0.3);
});

test('engine: the pause and a hidden tab hush and suspend; nothing plays meanwhile', async () => {
  const { AC, counts } = fakeAC();
  const e = createAudioEngine({ AC });
  e.unlock();
  e.silence('pause', true);
  assert.equal(e.silenced, true);
  assert.equal(e.nodes.hush.gain.value, 0);
  e.ctx.currentTime += 5;
  const s0 = counts.starts;
  assert.equal(e.play('parry'), false);
  assert.equal(e.route('effects'), null, 'the Ledger is hushed too');
  assert.equal(counts.starts, s0);
  await new Promise((r) => setTimeout(r, 220));
  assert.equal(e.ctx.state, 'suspended');
  e.silence('hidden', true);
  e.silence('pause', false);
  assert.equal(e.silenced, true, 'still hidden');
  e.silence('hidden', false);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(e.silenced, false);
  assert.equal(e.ctx.state, 'running');
  assert.equal(e.nodes.hush.gain.value, 1);
  assert.equal(e.play('parry'), true);
});

// ---------------------------------------------------------------- the system: events to sounds

function fakeGame() {
  const { AC } = fakeAC();
  globalThis.AudioContext = AC;
  const bus = createEvents();
  const pressed = new Set();
  const player = { id: 'player', kind: 'player', alive: true, pos: { x: 0, z: 14 }, stamina: 50, staminaMax: 50, busy: null, data: {} };
  const foes = [];
  const game = {
    seed: 3,
    time: 10,
    bus,
    store: createStore(),
    player,
    hud: { isOpen: () => false, root: null, toast() {}, panel: () => ({ closed: true }), closePanel: () => false },
    input: { pressed: (a) => pressed.has(a) },
    three: { camera: { position: { x: 0, z: 4 } } },
    world: { spawns: { chest: [{ x: 5, z: 5 }], fire: { x: -5.5, z: 45.5 } }, areaAt: () => 'path' },
    entities: { ofKind: (k) => (k === 'foe' ? foes : []) },
    combat: { engaged: () => null },
  };
  const sys = sound.install(game);
  const plays = [];
  game.audio.play = (name, o = {}) => (plays.push({ name, ...o }), true);
  game.audio.unlock();
  return { game, sys, plays, pressed, foes, player };
}
const goblin = (extra = {}) => ({ id: 'g', kind: 'foe', alive: true, pos: { x: 1, z: 18 }, data: { ai: { kind: 'goblin', mode: 'fight', ...extra }, fight: {} } });
const cur = () => ({ id: 'c', kind: 'foe', alive: true, pos: { x: -1, z: 20 }, data: { ai: { kind: 'bramble', mode: 'fight' } } });

test('events: the fight, the goblin, the curs, people and the interface each start their sound', () => {
  const { game, sys, plays, player } = fakeGame();
  const { bus } = game;
  // a swing waits for its clip's swing (game time): the body busy with it, the clock run to its blow
  const swingOf = (e, kind, at, hitAt, extra = {}) => {
    e.busy = { kind: `attack:${kind}`, k: kind, start: at, hitAt, activeEnd: hitAt + 0.1, until: hitAt + 0.4, ...extra };
    game.time = at;
    bus.emit('combat:windup', { attacker: e, kind, at, hitAt });
    if (e === player && kind === 'light') bus.emit('player:token', { token: 'light', combo: extra.combo });
    game.time = hitAt;
    sys.update();
    game.time = 10;
  };
  const person = { id: 'peddler', kind: 'person', pos: { x: 3, z: 2 }, data: { people: { role: 'peddler' } } };
  const g = goblin({ remembers: true });
  const c = cur();
  const cases = [
    ['player:token light combo 2', () => swingOf(player, 'light', 10, 10.2, { combo: 2 }), 'swing', (p) => p.variant === 2],
    ['player:token light combo 3', () => swingOf(player, 'light', 11, 11.2, { combo: 3 }), 'swing', (p) => p.variant === 3],
    ['combat:windup heavy', () => bus.emit('combat:windup', { attacker: player, kind: 'heavy', at: 10, hitAt: 10.5 }), 'heavy-windup'],
    ['combat:windup heavy (the swing, at the clip\'s swing)', () => swingOf(player, 'heavy', 10, 10.5), 'heavy-swing'],
    ['combat:hit flesh', () => bus.emit('combat:hit', { attacker: player, target: g, amount: 3, kind: 'light', guarded: false }), 'hit-flesh'],
    ['combat:guard', () => bus.emit('combat:guard', { entity: g, attacker: player, perfect: false }), 'hit-guard'],
    ['combat:parry', () => bus.emit('combat:parry', { entity: player, attacker: g, perfect: true }), 'parry'],
    ['combat:roll (player)', () => bus.emit('combat:roll', { entity: player, dir: { x: 0, z: 1 } }), 'roll'],
    ['combat:hit on the player', () => bus.emit('combat:hit', { attacker: g, target: player, amount: 3, kind: 'stab', guarded: false }), 'hurt'],
    ['combat:down (player)', () => bus.emit('combat:down', { entity: player, by: g }), 'fall'],
    ['combat:windup (goblin)', () => bus.emit('combat:windup', { attacker: g, kind: 'stab', at: 10, hitAt: 10.32 }), 'gob-windup', (p) => Math.abs(p.windup - 0.32) < 1e-9 && p.at],
    ['combat:roll (goblin sidestep)', () => bus.emit('combat:roll', { entity: g, dir: { x: 1, z: 0 } }), 'gob-scuff'],
    ['combat:windup dirt', () => bus.emit('combat:windup', { attacker: g, kind: 'dirt', at: 10, hitAt: 10.38 }), 'gob-dirt', (p) => p.delay > 0.3],
    ['combat:attack counter', () => bus.emit('combat:attack', { attacker: g, kind: 'stab', hit: true, plan: 'sidestep-first-swing' }), 'gob-laugh'],
    ['foe:flee', () => bus.emit('foe:flee', { foe: g, remembers: true }), 'gob-squeal'],
    ['foe:seen (remembers)', () => bus.emit('foe:seen', { foe: g, first: true }), 'gob-remember'],
    ['foe:return (remembers)', () => bus.emit('foe:return', { foe: g, remembers: true }), 'gob-remember'],
    ['foe:seen (cur)', () => bus.emit('foe:seen', { foe: c, first: true }), 'cur-growl'],
    ['combat:attack (cur)', () => bus.emit('combat:attack', { attacker: c, kind: 'bite', hit: true }), 'cur-bite'],
    ['combat:hit (cur)', () => bus.emit('combat:hit', { attacker: player, target: c, amount: 3, kind: 'light' }), 'cur-yelp'],
    ['person:speak', () => bus.emit('person:speak', { person, text: 'Fine wares, friend, fine wares!' }), 'murmur', (p) => p.who === 'peddler' && p.syllables >= 2 && p.at],
    ['talk:say', () => bus.emit('talk:say', { person, text: 'hi' }), 'chat-send'],
    ['talk:reply', () => bus.emit('talk:reply', { person, text: 'hello', source: 'offline' }), 'chat-recv'],
    ['hud:open', () => bus.emit('hud:open', { id: 'inventory' }), 'ui-open'],
    ['hud:close', () => bus.emit('hud:close', { id: 'inventory' }), 'ui-close'],
    ['growth:level', () => bus.emit('growth:level', { level: 2, points: 1 }), 'levelup'],
    ['growth:pick', () => bus.emit('growth:pick', { card: {}, level: 2 }), 'card-pick'],
    ['growth:offer rerolled', () => bus.emit('growth:offer', { cards: [], level: 2, rerolled: true }), 'reroll'],
    ['loot:pickup rare', () => bus.emit('loot:pickup', { item: { rarity: 'rare' } }), 'loot', (p) => p.rarity === 'rare'],
    ['gear:equip', () => bus.emit('gear:equip', { slot: 'weapon', item: {} }), 'equip'],
    ['loot:drop at a chest', () => bus.emit('loot:drop', { item: {}, at: { x: 5.2, z: 5.1 } }), 'chest'],
    ['item:pickup sealed-note', () => bus.emit('item:pickup', { item: 'sealed-note' }), 'note-open'],
    ['item:pickup sealed-note (the sting)', () => bus.emit('item:pickup', { item: 'sealed-note' }), 'hook-sting'],
    ['chapter:end', () => bus.emit('chapter:end', { chapter: 1, ending: 'peddler-fled' }), 'end-swell'],
  ];
  for (const [label, fire, name, ok] of cases) {
    const n0 = plays.length;
    fire();
    const got = plays.slice(n0).filter((p) => p.name === name);
    assert.ok(got.length >= 1, `${label} -> ${name} (got ${plays.slice(n0).map((p) => p.name).join(',') || 'nothing'})`);
    if (ok) assert.ok(got.some(ok), `${label}: its options`);
  }
  // a guarded hit is sounded by combat:guard only (no flesh thud on top)
  const n0 = plays.length;
  bus.emit('combat:hit', { attacker: g, target: player, amount: 1, guarded: true });
  assert.deepEqual(plays.slice(n0).map((p) => p.name), []);
  // a loot drop far from a chest is no chest
  bus.emit('loot:drop', { item: {}, at: { x: 0, z: 30 } });
  assert.ok(!plays.slice(n0).some((p) => p.name === 'chest'));
  // the level-up card, the hook card and the end card have their own sounds, not the panel's
  for (const id of ['levelup', 'hook', 'end']) bus.emit('hud:open', { id });
  assert.ok(!plays.slice(n0).some((p) => p.name === 'ui-open'));
});

test('events: every name the sound system listens to is a known event (DESIGN §3)', () => {
  const src = readFileSync(new URL('../proto/src/audio/index.js', import.meta.url), 'utf8');
  const heard = [...src.matchAll(/\bon\('([a-z]+:[a-z-]+)'/g)].map((m) => m[1]);
  assert.ok(heard.length > 20, `${heard.length}`);
  for (const n of heard) assert.ok(known(n), n);
  assert.ok(known('person:speak'));
});

test('steps: a footfall every stride, on dirt on the path and on grass off it', () => {
  const { sys, plays, player } = fakeGame();
  const z = 14;
  player.pos = { x: pathX(z), z };
  sys.update();
  for (let i = 0; i < 60; i++) {
    player.pos.z += 0.06;
    player.pos.x = pathX(player.pos.z);
    sys.update();
  }
  const dirt = plays.filter((p) => p.name === 'step');
  assert.ok(dirt.length >= 2 && dirt.every((p) => p.ground === 'dirt'), dirt.map((p) => p.ground).join(','));
  player.pos = { x: -10, z: 2 };
  sys.update();
  const n0 = plays.length;
  for (let i = 0; i < 60; i++) {
    player.pos.x += 0.06;
    sys.update();
  }
  const grass = plays.slice(n0).filter((p) => p.name === 'step');
  assert.ok(grass.length >= 2 && grass.every((p) => p.ground === 'grass'));
  // alternate feet
  assert.notEqual(grass[0].foot, grass[1].foot);
  // a teleport is not a walk
  const n1 = plays.length;
  player.pos = { x: 30, z: 30 };
  sys.update();
  assert.equal(plays.length, n1);
  assert.equal(sound.groundAt(pathX(20), 20), 'dirt');
  assert.equal(sound.groundAt(pathX(20) + 5, 20), 'grass');
});

test('out of stamina: a swing or roll pressed and refused for want of breath', () => {
  const { sys, plays, pressed, player, game } = fakeGame();
  player.stamina = 2;
  pressed.add('roll');
  sys.update();
  assert.ok(plays.some((p) => p.name === 'tired'));
  // a roll that did start is no gasp
  const n0 = plays.length;
  game.bus.emit('combat:roll', { entity: player, dir: null });
  sys.update();
  assert.ok(!plays.slice(n0).some((p) => p.name === 'tired'));
  // full breath: no gasp
  player.stamina = 50;
  sys.update();
  assert.ok(!plays.slice(n0).some((p) => p.name === 'tired'));
});

test('music: tense when a foe is awake near, the fight layer during a fight and a while after', () => {
  const { sys, game, foes } = fakeGame();
  const want = [];
  const set = sys.music.set;
  sys.music.set = (o) => (want.push(o), set(o));
  sys.update();
  assert.deepEqual(want.at(-1), { tense: false, fight: false });
  foes.push(goblin());
  sys.update();
  assert.deepEqual(want.at(-1), { tense: true, fight: false });
  game.bus.emit('combat:hit', { attacker: foes[0], target: game.player, amount: 1, kind: 'stab' });
  sys.update();
  assert.equal(want.at(-1).fight, true);
  game.time += sound.FIGHT_TAIL - 0.5;
  sys.update();
  assert.equal(want.at(-1).fight, true, 'a while after');
  game.time += 1;
  foes[0].alive = false;
  sys.update();
  assert.deepEqual(want.at(-1), { tense: false, fight: false });
});

test('music: original, in D dorian, a four-chord turn; the line never leaves its scale', () => {
  assert.equal(CHORDS.length, 4);
  assert.equal(chordOf(0), CHORDS[0]);
  assert.equal(chordOf(2), CHORDS[1]);
  assert.equal(chordOf(8), CHORDS[0]);
  let i = 4;
  for (let k = 0; k < 500; k++) {
    i = nextIndex(i, (k * 0.6180339) % 1);
    assert.ok(i >= 0 && i < SCALE.length);
  }
  const { AC, counts } = fakeAC();
  const e = createAudioEngine({ AC });
  const m = createMusic(e, { seed: 1 });
  m.tick();
  assert.equal(m.state.started, false, 'nothing before the first click');
  e.unlock();
  m.tick();
  assert.ok(m.state.started && m.state.notes > 0 && counts.starts > 0);
  m.set({ fight: true });
  for (let k = 0; k < 10; k++) {
    e.ctx.currentTime += 0.5;
    m.tick();
  }
  assert.equal(m.layers.fight.gain.value, 1);
  m.set({ fight: false, tense: true });
  m.tick();
  assert.equal(m.layers.fight.gain.value, 0);
  assert.equal(m.layers.tense.gain.value, 1);
  // suspended: the clock stands, nothing is scheduled
  e.ctx.state = 'suspended';
  const n = counts.starts;
  e.ctx.currentTime += 3;
  m.tick();
  assert.equal(counts.starts, n);
});

test('ambience: crickets and the hum at the edge, leaves and the owl on the path, the fire by distance', () => {
  assert.equal(PLACES.edge.hum, 1);
  assert.equal(PLACES.edge.crickets, 1);
  assert.ok(PLACES.path.leaves > PLACES.edge.leaves);
  assert.ok(PLACES.path.owl > 0 && PLACES.edge.owl === 0);
  assert.equal(fireLevel(1), 1);
  assert.ok(fireLevel(6) > fireLevel(12) && fireLevel(12) > 0);
  assert.equal(fireLevel(20), 0);
  const { AC, counts } = fakeAC();
  const e = createAudioEngine({ AC });
  e.unlock();
  const a = createAmbience(e);
  const L = { x: 0, z: 0, rx: -1, rz: 0 };
  a.tick({ area: 'edge', listener: L, fire: { x: -5.5, z: 45.5 } });
  assert.ok(a.state.chirps > 0, 'crickets at the edge');
  assert.equal(a.state.fire, 0, 'no fire heard from the village');
  const n = a.state.pops;
  e.ctx.currentTime += 2;
  a.tick({ area: 'clearing', listener: { x: -4, z: 44, rx: -1, rz: 0 }, fire: { x: -5.5, z: 45.5 } });
  assert.ok(a.state.fire > 0.9 && a.state.pops > n, 'the fire crackles near');
  assert.ok(counts.starts > 0);
});

test('voices: each person has a voice of their own; a murmur is short', () => {
  const v = ['hunter', 'bandit', 'peddler'].map((k) => VOICES[k]);
  assert.equal(new Set(v.map((x) => x.base)).size, 3);
  assert.equal(syllablesFor(''), 2);
  assert.ok(syllablesFor('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen') <= 7);
});

test('sound code: no files, no alert/confirm, no model names, no key strings', () => {
  const pat = modelNamePattern();
  for (const f of ['audio/engine.js', 'audio/sounds.js', 'audio/music.js', 'audio/ambience.js', 'audio/index.js', 'ui/settings.js']) {
    const src = readFileSync(new URL(`../proto/src/${f}`, import.meta.url), 'utf8');
    assert.ok(!/\balert\(|\bconfirm\(/.test(src), f);
    assert.ok(!pat.test(src), `${f}: a model name`);
    assert.ok(!/sk-ant/.test(src), `${f}: a key string`);
    assert.ok(!/\.(mp3|ogg|wav|m4a)\b|new Audio\(/.test(src), `${f}: no sound files`);
  }
  const css = readFileSync(new URL('../proto/styles/settings.css', import.meta.url), 'utf8');
  assert.ok(!pat.test(css));
});
