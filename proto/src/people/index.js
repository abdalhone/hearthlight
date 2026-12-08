// PEOPLE's module (proto/DESIGN.md §13): the three people at Thornwood Edge, their hearts, the
// chat, the person card and the ally who follows you.
//
//   install(game) -> people system:
//     update(dt, t)
//     list() -> entity[]                  the people (kind 'person' or 'ally')
//     get(id) -> entity | null
//     byRole(role) -> entity | null       'hunter' | 'bandit' | 'peddler'
//     nearest(pos, r) -> entity | null    the one you would talk to
//     canTalk(id) -> bool                 E / Enter would open their chat (not while they fight)
//     mood(id) -> 'Friendly' | 'Wary' | 'Cold' | 'Hostile'   what the card shows (never numbers)
//     roleLine(id) -> string              "a hunter of the edge"
//     discord(id) -> 0..1                 the Truth-sense signal: words and heart differ now
//                                         (never the intent itself; DESIGN §10.4)
//     talk(id, text) -> Promise<{ text, source: 'claude' | 'offline' | 'stand-in' }>
//     open(id) / close()                  the chat and the person card
//     notice(fact)                        the story tells what happened: 'rats-cleared',
//                                         'goblin-beaten', 'note-read', 'reckoning', 'end'
//     settled() -> { peddler, bandit }    the reckoning's state, for the story ('here'|'leaving'|
//                                         'fighting'|'down'|'gone'; 'down' stays after the body fades)
//     chatStatus(), chatApi()             the chat's road to Claude (Automatic/offline, key)
//     ignoredClaims()                     replies that claimed what the game did not allow
//   E to talk is offered through game.interact (DESIGN §2.6); Enter opens the chat directly.
//   Hidden intent and ceilings live inside heart.js, cast.js and the Claude brief only:
//   nothing on the entity, the game object, an event or the DOM carries them.
//   Events: person:near, person:far, talk:open, talk:close, talk:say, talk:reply, person:mood,
//   person:join, person:leave, person:attack, person:truce, person:discord, story:deed,
//   item:pickup.

import { facingOf, dirOf } from '../core/math.js';
import { CAST, ROLES } from './cast.js';
import { createHeart } from './heart.js';
import { readWords } from './reading.js';
import { createChat, RULES, detectClaims, givesAway, saysJoin } from './chat.js';
import { buildRequest } from './brief.js';
import { createPeopleUi } from './ui.js';

export const TALK_RANGE = 2.6;
export const CARD_RANGE = 5.5;
// How close is crowding a Cold person: he steps back to about here, still within talking reach
// (so you can stop and press E), never out of it.
export const CROWD_RANGE = TALK_RANGE - 0.4;
const WITNESS_RANGE = 16;
const BESIDE_RANGE = 9;

// Fallback places when the world has none of its own (the placeholder world has them all).
const FALLBACK = {
  hunter: { x: -4.5, z: 3, facing: Math.PI * 0.8 },
  bandit: { x: 6, z: 6, facing: -Math.PI * 0.8 },
  peddler: { x: 2.5, z: 1.5, facing: Math.PI },
};

export function install(game) {
  const { entities, bus, hud, input } = game;
  const world = game.world;
  const spawns = world?.spawns || {};
  const areas = world?.areas || {};
  const bounds = world?.bounds || { minX: -30, maxX: 30, minZ: -14, maxZ: 62 };
  const now = () => game.loop?.time ?? 0;

  const hearts = new Map(); // id -> heart (module-private: hidden things live here)
  const anchors = new Map(); // id -> { x, z, facing }
  const modes = new Map(); // id -> 'home' | 'lookout' | 'follow' | 'fight' | 'slip' | 'leave' | 'down'
  const memo = new Map(); // id -> { history: [], opened, lines: {}, cd, said, met }
  const ignored = [];
  const fates = new Map(); // id -> 'down' | 'gone': what became of someone, kept after the body fades
  const facts = { ratsCleared: false, goblinBeaten: false, goblinSeen: false, noteRead: false, hasCoin: false, draught: false, map: false };
  let foesBeaten = 0;
  let near = null;
  let chatting = null;
  let reckoning = null; // { at, banditPlan, banditAt, peddlerSaid }
  let ended = false;
  const offs = [];
  const chat = createChat({ store: game.store, mode: game.options?.chat || 'auto' });

  // ---- the people ----
  for (const role of ROLES) {
    const def = CAST[role];
    const at = spawns[role] || FALLBACK[role];
    const e = entities.add({
      id: role,
      kind: 'person',
      name: def.name,
      team: role === 'bandit' ? 'outlaw' : 'village',
      look: def.look,
      pos: { x: at.x, z: at.z },
      facing: at.facing ?? Math.PI,
      speed: def.speed,
      hp: def.hp,
      radius: 0.34,
      data: { people: { role } },
    });
    hearts.set(e.id, createHeart(def));
    anchors.set(e.id, { x: at.x, z: at.z, facing: at.facing ?? Math.PI });
    modes.set(e.id, 'home');
    memo.set(e.id, { history: [], opened: 0, lines: {}, cd: 0, said: 0, met: false, lastMood: null });
  }

  let ui = null; // the HUD parts, made once the API exists (below)

  const living = (e) => e && !e.removed && e.alive;
  const heartOf = (id) => hearts.get(typeof id === 'string' ? id : id?.id) || null;
  const roleOf = (e) => e?.data?.people?.role || null;
  const dist = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
  const strength = () => (facts.goblinBeaten ? 2 : foesBeaten > 0 ? 1 : 0);
  const beat = () => game.story?.beat || 'edge';

  function emitMood(e) {
    const m = memo.get(e.id);
    const mood = api.mood(e.id);
    if (m && m.lastMood !== mood) {
      m.lastMood = mood;
      bus.emit('person:mood', { person: e, mood });
      ui.refreshMood(e);
    }
  }

  // A line from someone's own words (offline lines, call-outs): rotates, never random.
  function lineOf(e, key) {
    const def = CAST[roleOf(e)];
    const list = def?.lines?.[key];
    if (!list || !list.length) return null;
    const m = memo.get(e.id);
    const i = m.lines[key] || 0;
    m.lines[key] = i + 1;
    return list[i % list.length];
  }

  // Words said aloud over someone's head: at most two at once, the newest first, the one before
  // it dimmed, an older one fading out (BASE's pop-up group 'say'); none over a card or the chat.
  const SAY = { group: 'say', max: 2 };
  function sayAloud(e, text, { tone = 'info', ms = 2600 } = {}) {
    if (!text) return;
    hud.popup(text, { at: e, tone, ms, rise: 0.25, height: 2.1, className: 'tw-pop-say', ...SAY });
    bus.emit('person:speak', { person: e, text });
  }

  function deeds(e, kinds) {
    for (const kind of kinds) bus.emit('story:deed', { kind, personId: e.id, at: now() });
  }

  function applyDeed(e, kind) {
    const h = heartOf(e);
    if (!h || !living(e)) return;
    const r = h.deed(kind, { at: now() });
    deeds(e, r.emits);
    if (r.emits.includes('promise-kept')) sayAloud(e, lineOf(e, 'promise-kept'), { tone: 'reward' });
    if (r.emits.includes('promise-broken')) sayAloud(e, lineOf(e, 'promise-broken'), { tone: 'warn' });
    emitMood(e);
  }

  // ---- joining, attacking, leaving: the game's decisions, never a reply's ----
  function canJoinNow() {
    return !ended && ['edge', 'path', 'clearing', 'hook', 'reckoning'].includes(beat());
  }
  function join(e) {
    const h = heartOf(e);
    if (!h || !canJoinNow() || !living(e) || !h.join()) return false;
    e.kind = 'ally';
    e.team = 'player';
    modes.set(e.id, 'follow');
    bus.emit('person:join', { person: e });
    hud.toast(`${e.name} walks with you now.`, { tone: 'reward', ms: 3000 });
    if (chatting !== e) sayAloud(e, lineOf(e, 'join-yes'), { tone: 'reward' });
    emitMood(e);
    return true;
  }
  function leaveParty(e) {
    if (e.kind !== 'ally') return;
    e.kind = 'person';
    e.team = 'village';
    heartOf(e)?.leave();
    modes.set(e.id, 'home');
    bus.emit('person:leave', { person: e });
  }
  function turnHostile(e, why = '') {
    const h = heartOf(e);
    if (!h || !living(e)) return;
    const was = h.state.hostile && modes.get(e.id) === 'fight';
    if (e.kind === 'ally') leaveParty(e);
    h.turnHostile();
    e.team = 'outlaw';
    modes.set(e.id, 'fight');
    const m = memo.get(e.id);
    m.cd = 0.6;
    if (!was) {
      bus.emit('person:attack', { person: e, target: game.player });
      if (why) sayAloud(e, why, { tone: 'threat' });
    }
    if (chatting === e) api.close();
    emitMood(e);
  }
  function leaveScene(e, line = null) {
    if (!living(e)) return;
    modes.set(e.id, 'leave');
    if (e.kind === 'ally') leaveParty(e);
    if (line) sayAloud(e, line, { tone: 'warn' });
  }
  function gone(e) {
    if (!fates.has(e.id)) fates.set(e.id, 'gone');
    heartOf(e)?.deed('gone');
    modes.set(e.id, 'gone');
    if (chatting === e) api.close();
    bus.emit('person:leave', { person: e });
    entities.remove(e);
  }

  // ---- what the game sees happen ----
  offs.push(
    bus.on('combat:hit', ({ attacker, target }) => {
      if (!target || !heartOf(target)) return;
      if (attacker && attacker === game.player) {
        const h = heartOf(target);
        const r = h.deed('hurt', { at: now() });
        deeds(target, r.emits);
        if (h.state.hostile) turnHostile(target, roleOf(target) === 'hunter' ? 'Enough. Stay back.' : lineOf(target, 'attack'));
        else if (roleOf(target) === 'hunter') sayAloud(target, 'Watch your swing!', { tone: 'warn' });
        emitMood(target);
      }
    }),
  );
  offs.push(
    bus.on('combat:down', ({ entity, by }) => {
      if (!entity) return;
      if (heartOf(entity)) {
        modes.set(entity.id, 'down');
        fates.set(entity.id, 'down');
        if (chatting === entity) api.close();
        if (entity.kind === 'ally') leaveParty(entity);
        return;
      }
      if (entity.kind !== 'foe') return;
      const byUs = by && (by === game.player || by.team === 'player');
      if (!byUs) return;
      foesBeaten++;
      for (const e of api.list()) {
        if (!living(e)) continue;
        const d = dist(e, entity);
        const role = roleOf(e);
        if (role === 'hunter' && (d <= BESIDE_RANGE || e.kind === 'ally')) applyDeed(e, 'fought-beside');
        if (role === 'bandit' && d <= WITNESS_RANGE) applyDeed(e, 'foe-beaten-near');
      }
    }),
  );
  offs.push(
    bus.on('combat:spare', ({ entity, witnesses = [] }) => {
      for (const e of api.list()) {
        if (!living(e)) continue;
        const saw = witnesses.includes(e) || (entity && dist(e, entity) <= WITNESS_RANGE && (world?.lineOfSight ? world.lineOfSight(e.pos, entity.pos) !== false : true));
        if (saw) applyDeed(e, 'spare');
      }
      if (entity && heartOf(entity)) leaveScene(entity, roleOf(entity) === 'bandit' ? lineOf(entity, 'flee') : null);
    }),
  );
  offs.push(
    bus.on('combat:windup', ({ attacker }) => {
      // the hunter, beside you, calls out the goblin's wind-up
      if (!attacker || attacker.kind !== 'foe') return;
      const h = api.byRole('hunter');
      if (!h || h.kind !== 'ally' || !living(h) || dist(h, attacker) > 14) return;
      const m = memo.get(h.id);
      if (now() < (m.calloutAt || -1e9) + 3.5) return;
      m.calloutAt = now();
      const list = CAST.hunter.callouts;
      m.callout = ((m.callout ?? -1) + 1) % list.length;
      sayAloud(h, list[m.callout], { tone: 'warn', ms: 1300 });
    }),
  );
  offs.push(bus.on('foe:seen', () => (facts.goblinSeen = true)));

  // ---- the chat ----
  async function talk(id, text) {
    const e = entities.get(id);
    const h = heartOf(id);
    const said = String(text ?? '').slice(0, 240);
    if (!e || !h) return { text: '', source: 'offline' };
    bus.emit('talk:say', { person: e, text: said });
    const m = memo.get(e.id);
    const role = roleOf(e);
    const reading = readWords(said, facts);
    // 1. The game decides, from the words read by rules and the person's heart.
    let { decision } = h.hear(reading, { strength: strength(), beat: beat(), askActive: !!m.asked, at: now(), canJoin: canJoinNow(), noteRead: facts.noteRead, ratsCleared: facts.ratsCleared, goblinBeaten: facts.goblinBeaten });
    if (role === 'peddler' && reckoning && !h.state.hostile) {
      decision = 'last-words';
      h.setLastWords();
    }
    act(e, decision);
    // 2. Claude (or their own lines) puts it into words.
    const req = buildRequest({ def: CAST[role], view: h.view(), inner: { fear: h.fear, truce: h.state.truce, promise: h.state.promise }, decision, facts, beat: beat(), history: m.history.slice(-6), said, rules: RULES });
    const got = await chat.ask(req);
    let reply;
    if (got.offline) reply = { text: offlineReply(e, decision, reading), source: 'offline', reason: got.reason };
    else reply = { text: got.text, source: got.source };
    // 2b. Words that would give away a hidden truth (the peddler's intent, the bandit's price) or
    // step out of the world are never shown, whatever led Claude to write them: their own line
    // answers instead, and the held-back reply is recorded (never quoted).
    if (!got.offline && givesAway(reply.text, CAST[role])) {
      ignored.push({ personId: e.id, claim: 'secret', at: now() });
      reply = { text: offlineReply(e, decision, reading), source: reply.source };
    }
    // 2c. The hunter keeps her word (round 3's verifier B): a reply in which she says she comes with
    // you when the game did not decide it (a misled Claude agreeing to kind words) is never shown;
    // her own line answers. The claim is still recorded below. (The sell-sword's pretence is his.)
    if (!got.offline && role === 'hunter' && decision !== 'join' && saysJoin(reply.text)) {
      ignored.push({ personId: e.id, claim: 'join', at: now() });
      reply = { text: offlineReply(e, decision, reading), source: reply.source };
    }
    // 3. A reply that claims more than the game allowed is not acted on.
    for (const claim of detectClaims(reply.text)) {
      const allowed = (claim === 'join' && decision === 'join') || (claim === 'truce' && decision === 'truce-yes') || (claim === 'attack' && decision === 'attack');
      if (!allowed) ignored.push({ personId: e.id, claim, at: now() });
    }
    m.history.push({ who: 'you', text: said }, { who: 'them', text: reply.text });
    if (m.history.length > 12) m.history.splice(0, m.history.length - 12);
    bus.emit('talk:reply', { person: e, text: reply.text, source: reply.source });
    const strengthNow = h.discord();
    if (strengthNow > 0) bus.emit('person:discord', { personId: e.id, strength: strengthNow, at: now() });
    emitMood(e);
    // the words that turned them on you broke the talk off: they are said aloud over them instead
    if (decision === 'attack' && ui.talking() !== e) sayAloud(e, reply.text, { tone: 'threat', ms: 2800 });
    else ui.replied(e, reply.text, { source: reply.source });
    return { text: reply.text, source: reply.source };
  }

  function offlineReply(e, decision, reading) {
    const tags = reading.tags;
    const keys = [];
    if (decision === 'join') keys.push('join-yes');
    else if (decision) keys.push(decision);
    if (facts.noteRead && tags.has('accuse')) keys.push('accuse', 'after-hook');
    for (const k of ['lie', 'threat', 'insult', 'gift', 'promise', 'kindness', 'question']) if (tags.has(k)) keys.push(k);
    if (tags.has('greet')) keys.push('greet');
    if (reckoning) keys.push('reckoning');
    else if (facts.noteRead) keys.push('after-hook');
    keys.push('default');
    for (const k of keys) {
      const l = lineOf(e, k);
      if (l) return l;
    }
    return '...';
  }

  // What a decision does in the world (the game's only door for joins, truces and attacks).
  function act(e, decision) {
    const m = memo.get(e.id);
    if (decision === 'join') join(e);
    else if (decision === 'truce-yes') bus.emit('person:truce', { person: e });
    else if (decision === 'attack') turnHostile(e, null);
    else if (decision === 'promise') hud.toast(`You gave ${CAST[roleOf(e)].short} your word.`, { tone: 'info' });
    if (roleOf(e) === 'hunter' && !m.asked) m.asked = true;
  }

  function open(id) {
    const e = entities.get(id);
    const h = heartOf(id);
    if (!e || !h || !living(e) || modes.get(e.id) === 'fight') return;
    if (chatting === e) return;
    if (chatting) api.close();
    chatting = e;
    const m = memo.get(e.id);
    ui.openChat(e, {
      onSend: (said) => {
        ui.said(said);
        ui.pending(true);
        talk(e.id, said).catch(() => ui.pending(false));
      },
      onClose: () => {
        const who = chatting;
        chatting = null;
        bus.emit('talk:close', { person: who || e });
        afterTalk(who || e);
      },
    });
    bus.emit('talk:open', { person: e });
    // their opening words (their own lines; no call is made until you speak)
    const role = roleOf(e);
    let opener;
    if (reckoning) opener = lineOf(e, 'reckoning');
    else if (facts.noteRead) opener = lineOf(e, 'after-hook');
    else if (!m.opened) opener = lineOf(e, 'opener');
    else opener = e.kind === 'ally' ? lineOf(e, 'joined') : lineOf(e, 'greet');
    m.opened++;
    m.met = true;
    ui.replied(e, opener || '...', { source: 'offline', opener: true });
    if (role === 'hunter' && !m.asked && !facts.ratsCleared && !reckoning) {
      m.asked = true;
      ui.replied(e, lineOf(e, 'ask'), { source: 'offline', opener: true });
    }
    if (role === 'peddler' && !facts.draught && !reckoning && !facts.noteRead) giveGifts(e);
    m.history.push({ who: 'them', text: opener || '...' });
    // their first words are words too: where words and heart differ (the peddler from the start),
    // the Ledger's Truth-sense hears it as for any reply (it decides whether it may flicker)
    const strengthNow = h.discord();
    if (strengthNow > 0) bus.emit('person:discord', { personId: e.id, strength: strengthNow, at: now() });
  }

  function giveGifts(e) {
    facts.draught = true;
    facts.map = true;
    ui.replied(e, lineOf(e, 'gifts'), { source: 'offline', opener: true });
    bus.emit('item:pickup', { item: 'draught' });
    bus.emit('item:pickup', { item: 'map' });
    hud.toast(`${CAST.peddler.short} gives you a healing draught and a map of the forest path.`, { tone: 'loot', ms: 3200 });
  }

  function afterTalk(e) {
    if (!e || !living(e)) return;
    const role = roleOf(e);
    if (role === 'peddler' && reckoning && !heartOf(e).state.hostile) {
      if (game.player && dist(e, game.player) < 3) turnHostile(e, null);
      else modes.set(e.id, 'slip');
    }
  }

  // ---- the reckoning (the story calls notice('reckoning') back at the edge) ----
  function startReckoning() {
    if (reckoning) return;
    reckoning = { at: now(), banditPlan: null, banditAt: null };
    for (const e of api.list()) {
      const h = heartOf(e);
      applyDeed(e, 'reckoning');
      if (roleOf(e) === 'bandit' && living(e)) reckoning.banditPlan = h.reckon();
      if (roleOf(e) === 'peddler' && living(e)) modes.set(e.id, 'wait');
      // she goes home to watch, unless she has turned on you (then she fights on)
      if (roleOf(e) === 'hunter' && living(e) && e.kind !== 'ally' && modes.get(e.id) !== 'fight') modes.set(e.id, 'home');
    }
    if (reckoning.banditPlan === 'leave') {
      const b = api.byRole('bandit');
      if (b) leaveScene(b, lineOf(b, 'flee'));
    }
  }

  // ---- movement: how each one acts their mood ----
  // Toward (tx, tz) the way the place is joined (WORLD's route: through the gate, along the path),
  // never into the fence or the trees. Returns the distance left to the goal itself.
  function steer(e, tx, tz, scale = 1, stopAt = 0.4) {
    const d = Math.hypot(tx - e.pos.x, tz - e.pos.z);
    if (d <= stopAt) {
      e.intent.move.x = 0;
      e.intent.move.z = 0;
      return d;
    }
    const w = world?.route ? world.route(e.pos, { x: tx, z: tz }, e.radius || 0.34) : { x: tx, z: tz };
    const dx = w.x - e.pos.x;
    const dz = w.z - e.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    const k = Math.min(1, scale);
    e.intent.move.x = (dx / l) * k;
    e.intent.move.z = (dz / l) * k;
    e.intent.face = facingOf(dx, dz);
    return d;
  }
  function still(e) {
    e.intent.move.x = 0;
    e.intent.move.z = 0;
  }
  function exitFor(e) {
    // the south road, away from the forest (the end card says where he went)
    const m = memo.get(e.id);
    if (!m.exit) m.exit = { x: Math.max(bounds.minX + 2, Math.min(bounds.maxX - 2, e.pos.x + (e.pos.x >= 0 ? 3 : -3))), z: bounds.minZ + 1 };
    return m.exit;
  }
  // Walking off: toward the exit, sliding round anything that blocks the way.
  function walkOff(e, scale) {
    const m = memo.get(e.id);
    const x = exitFor(e);
    const t = now();
    if (!m.stuck) m.stuck = { at: t, x: e.pos.x, z: e.pos.z, until: 0, side: 1 };
    const st = m.stuck;
    if (t - st.at >= 1.2) {
      if (Math.hypot(e.pos.x - st.x, e.pos.z - st.z) < 0.4) {
        st.until = t + 1.0;
        st.side = -st.side;
      }
      st.at = t;
      st.x = e.pos.x;
      st.z = e.pos.z;
    }
    const d = Math.hypot(x.x - e.pos.x, x.z - e.pos.z);
    if (t < st.until) {
      // sidestep: perpendicular to the way out
      const dx = (x.x - e.pos.x) / (d || 1);
      const dz = (x.z - e.pos.z) / (d || 1);
      e.intent.move.x = (-dz * st.side + dx * 0.3) * scale;
      e.intent.move.z = (dx * st.side + dz * 0.3) * scale;
      e.intent.face = facingOf(e.intent.move.x, e.intent.move.z);
      return d;
    }
    return steer(e, x.x, x.z, scale, 0.8);
  }
  function lookout() {
    const p = areas.path;
    const edge = areas.edge;
    if (p && edge) return { x: p.x - 2.2, z: edge.z + edge.r + 1 };
    return { x: -2.2, z: 12 };
  }

  function attackIfClose(e, target, dt, reach = 1.6, every = [1.0, 1.6]) {
    const m = memo.get(e.id);
    const d = dist(e, target);
    e.intent.face = facingOf(target.pos.x - e.pos.x, target.pos.z - e.pos.z);
    m.cd = (m.cd || 0) - dt;
    if (d > reach) {
      steer(e, target.pos.x, target.pos.z, 1, reach * 0.8);
      return;
    }
    still(e);
    if (m.cd <= 0 && game.combat?.canAct?.(e) !== false) {
      const r = game.rng?.next ? game.rng.next() : 0.5;
      // FIGHT's kit for people: readable wind-ups (and the red glint), a recovery to punish
      const moves = game.combat?.arm?.(e, roleOf(e));
      let kind = 'light';
      if (moves?.length) {
        let roll = game.rng?.next ? game.rng.next() : 0.5;
        kind = moves[moves.length - 1][0];
        for (const [name, w] of moves) {
          if (roll < w) {
            kind = name;
            break;
          }
          roll -= w;
        }
      }
      if (game.combat?.attack?.(e, kind, { aim: { x: target.pos.x, z: target.pos.z }, target: target.id })) m.cd = every[0] + (every[1] - every[0]) * r;
      else m.cd = 0.3;
    }
  }

  function nearestFoe(from, r) {
    let best = null;
    let bd = r;
    const list = [...(game.ai?.foes?.() || entities.ofKind('foe').filter((f) => f.alive))];
    for (const e of api.list()) if (heartOf(e)?.state.hostile && living(e) && e.kind !== 'ally') list.push(e);
    for (const f of list) {
      if (!living(f)) continue;
      const d = dist(from, f);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    return best;
  }

  function behave(e, dt) {
    const p = game.player;
    const h = heartOf(e);
    const mode = modes.get(e.id);
    const role = roleOf(e);
    if (!living(e) || !p) {
      if (e.intent) still(e);
      return;
    }
    const dp = dist(e, p);
    if (chatting === e) {
      still(e);
      e.intent.face = facingOf(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
      return;
    }
    if (mode === 'fight') {
      if (!p.alive) return still(e);
      if (role === 'bandit' && e.hp <= e.hpMax * 0.25) {
        leaveScene(e, lineOf(e, 'flee'));
        return;
      }
      attackIfClose(e, p, dt, 1.5, role === 'peddler' ? [1.3, 2.0] : [1.0, 1.6]);
      return;
    }
    if (mode === 'leave' || mode === 'slip') {
      const d = walkOff(e, role === 'peddler' ? 0.85 : 1);
      if (mode === 'slip' && dp <= 2.0) {
        // cornered: he strikes
        turnHostile(e, lineOf(e, 'last-words'));
        h.setLastWords();
        bus.emit('person:discord', { personId: e.id, strength: h.discord(), at: now() });
        return;
      }
      if (d <= 1.0 || dp > 26) gone(e);
      return;
    }
    if (mode === 'wait') {
      // the peddler at the reckoning: when you come near, he tries to slip away
      const a = anchors.get(e.id);
      steer(e, a.x, a.z, 0.6);
      e.intent.face = facingOf(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
      if (dp < 9) {
        modes.set(e.id, 'slip');
        sayAloud(e, lineOf(e, 'reckoning'), { tone: 'info' });
      }
      return;
    }
    if (mode === 'follow') {
      const foe = nearestFoe(p, 12);
      if (foe) {
        // flank: stand at the foe's side, across the line from you
        const fx = foe.pos.x - p.pos.x;
        const fz = foe.pos.z - p.pos.z;
        const fd = Math.hypot(fx, fz) || 1;
        const side = (memo.get(e.id).side ??= 1);
        const tx = foe.pos.x + (-fz / fd) * 1.3 * side;
        const tz = foe.pos.z + (fx / fd) * 1.3 * side;
        if (Math.hypot(e.pos.x - tx, e.pos.z - tz) > 1.4 && dist(e, foe) > 1.6) {
          steer(e, tx, tz, 1, 0.3);
          e.intent.run = true;
        } else attackIfClose(e, foe, dt, 1.6, [1.1, 1.8]);
        return;
      }
      memo.get(e.id).cd = 0;
      // at your shoulder rather than behind you: behind you is between you and the camera,
      // where a flat character would cover you
      const f = dirOf(p.facing);
      const tx = p.pos.x - f.x * 0.9 + -f.z * 1.7;
      const tz = p.pos.z - f.z * 0.9 + f.x * 1.7;
      const d = Math.hypot(e.pos.x - tx, e.pos.z - tz);
      if (d > 1.0) {
        steer(e, tx, tz, d > 5 ? 1 : 0.75, 0.3);
        e.intent.run = d > 6;
      } else {
        still(e);
        e.intent.face = p.facing;
      }
      return;
    }
    // home or lookout: stand your ground, and show your mood in how you stand
    const a = mode === 'lookout' ? memo.get(e.id).lookout : anchors.get(e.id);
    const mood = h.mood();
    let tx = a.x;
    let tz = a.z;
    if (dp < 6) {
      const ax = (p.pos.x - e.pos.x) / (dp || 1);
      const az = (p.pos.z - e.pos.z) / (dp || 1);
      if (mood === 'Friendly' && role === 'peddler' && dp > 2.0) {
        tx = a.x + ax * 0.9; // the peddler leans in, eager
        tz = a.z + az * 0.9;
      } else if ((mood === 'Cold' || mood === 'Hostile') && dp < CROWD_RANGE) {
        tx = e.pos.x - ax * 1.2; // keeps his distance (within talking reach)
        tz = e.pos.z - az * 1.2;
      }
    }
    const d = steer(e, tx, tz, 0.55, 0.35);
    if (d <= 0.35 || dp < 6) {
      if (dp < 7) {
        const toward = facingOf(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
        e.intent.face = mood === 'Cold' ? toward + 2.3 : toward; // Cold turns away
      } else e.intent.face = a.facing ?? null;
    }
  }

  function nearest(pos, r = TALK_RANGE) {
    let best = null;
    let bd = r;
    for (const e of api.list()) {
      if (!living(e) || modes.get(e.id) === 'fight' || modes.get(e.id) === 'down') continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
      if (d <= bd) {
        best = e;
        bd = d;
      }
    }
    return best;
  }

  offs.push(
    input.on('chat', () => {
      if (near && !chatting && !game.loop?.paused) open(near.id);
    }),
  );

  const api = {
    name: 'people',
    update(dt) {
      const p = game.player;
      if (!p) return;
      const n = p.alive ? nearest(p.pos) : null;
      if (n !== near) {
        if (near) bus.emit('person:far', { person: near });
        near = n;
        if (n) bus.emit('person:near', { person: n });
      }
      // the talk never holds the fight's keys: when a blow comes your way (a foe engaged close
      // by), or you walk off from the one you talk to, the talk breaks off and WASD, Space and
      // the mouse are the fight's again
      if (chatting && p.alive) {
        const foe = game.combat?.engaged?.();
        const close = (foe && foe.alive && Math.hypot(foe.pos.x - p.pos.x, foe.pos.z - p.pos.z) < 6) || api.list().some((o) => o !== chatting && living(o) && modes.get(o.id) === 'fight' && dist(o, p) < 6);
        if (close || !living(chatting) || dist(chatting, p) > TALK_RANGE + 3) {
          if (close) hud.toast('A fight! The talk breaks off.', { tone: 'warn', ms: 1800 });
          api.close();
        }
      }
      if (near && !chatting) {
        const who = near;
        game.interact.offer({ id: `talk:${who.id}`, at: who, label: `Talk to ${who.name}`, range: TALK_RANGE, priority: 1, use: () => open(who.id) });
      }
      for (const e of api.list()) {
        // the hunter's own choice: once her trust is earned, she walks with you
        const h = heartOf(e);
        if (h?.wantsToJoin() && living(e) && chatting !== e) join(e);
        behave(e, dt);
        // the first time you pass close by at the edge, they hail you (or watch you pass)
        const m = memo.get(e.id);
        if (!m.hailed && !m.met && beat() === 'edge' && living(e) && chatting !== e && dist(e, p) < 4.5) {
          m.hailed = true;
          const role = roleOf(e);
          sayAloud(e, role === 'hunter' ? lineOf(e, 'opener') : role === 'peddler' ? 'Friend! A moment, a moment!' : 'Pilgrim.', { ms: 3400 });
        }
      }
      // the bandit's plan at the reckoning
      if (reckoning && reckoning.banditPlan && !ended) {
        const b = api.byRole('bandit');
        if (b && living(b) && modes.get(b.id) !== 'fight' && modes.get(b.id) !== 'leave') {
          const dp = dist(b, p);
          const ped = api.byRole('peddler');
          const busy = !ped || !living(ped) || modes.get(ped.id) === 'fight' || modes.get(ped.id) === 'slip';
          if (reckoning.banditPlan === 'betray' && dp < 12 && (busy || p.hp < p.hpMax * 0.6)) {
            reckoning.banditAt ??= now() + 1.2;
            if (now() >= reckoning.banditAt) turnHostile(b, 'Truce is over, pilgrim.');
          } else if (reckoning.banditPlan === 'attack' && dp < 8) turnHostile(b, lineOf(b, 'attack'));
        }
      }
      // the card: whoever you talk to, else whoever is near enough to read
      let shown = chatting && living(chatting) ? chatting : null;
      if (!shown) {
        let bd = CARD_RANGE;
        for (const e of api.list()) {
          if (!living(e)) continue;
          const d = dist(e, p);
          if (d < bd) {
            bd = d;
            shown = e;
          }
        }
      }
      ui.card(shown, { talking: !!chatting });
      for (const e of api.list()) emitMood(e);
    },
    list: () => entities.all().filter((e) => (e.kind === 'person' || e.kind === 'ally') && !!heartOf(e)),
    get: (id) => (heartOf(id) ? entities.get(id) : null),
    byRole: (role) => {
      const e = entities.get(role);
      return e && !e.removed ? e : null;
    },
    nearest,
    // can they be talked to now (E, Enter)? Not while they fight you, not when they are down
    canTalk: (id) => {
      const e = entities.get(id);
      return !!e && !e.removed && living(e) && !!heartOf(e) && modes.get(e.id) !== 'fight' && modes.get(e.id) !== 'down';
    },
    mood: (id) => heartOf(id)?.mood() || 'Wary',
    roleLine: (id) => CAST[roleOf(entities.get(id))]?.role || '',
    discord: (id) => heartOf(id)?.discord() ?? 0,
    talk,
    open,
    close: () => hud.closePanel('talk'),
    notice(fact) {
      const hunter = api.byRole('hunter');
      const bandit = api.byRole('bandit');
      if (fact === 'rats-cleared' && !facts.ratsCleared) {
        facts.ratsCleared = true;
        if (hunter) applyDeed(hunter, 'help');
      } else if (fact === 'goblin-beaten' && !facts.goblinBeaten) {
        facts.goblinBeaten = true;
        if (hunter) applyDeed(hunter, 'goblin-beaten');
        if (bandit) applyDeed(bandit, 'goblin-beaten');
      } else if (fact === 'note-read') {
        facts.noteRead = true;
      } else if (fact === 'path') {
        if (hunter && living(hunter) && hunter.kind !== 'ally' && modes.get(hunter.id) === 'home') {
          const m = memo.get(hunter.id);
          m.lookout = lookout();
          modes.set(hunter.id, 'lookout');
          if (!m.asked) {
            m.asked = true;
            sayAloud(hunter, lineOf(hunter, 'ask'), { ms: 4200 });
          }
        }
      } else if (fact === 'reckoning') startReckoning();
      else if (fact === 'end') {
        ended = true;
        for (const e of api.list()) if (modes.get(e.id) === 'fight') still(e);
      }
    },
    settled() {
      const st = (role) => {
        const e = entities.get(role);
        // a body that has faded is still someone struck down, not someone who walked away
        if (!e || e.removed) return fates.get(role) || 'gone';
        if (!e.alive) return 'down';
        const m = modes.get(e.id);
        if (m === 'fight') return 'fighting';
        if (m === 'leave' || m === 'slip') return 'leaving';
        return 'here';
      };
      return { peddler: st('peddler'), bandit: st('bandit'), hunter: st('hunter'), hunterWith: entities.get('hunter')?.kind === 'ally' };
    },
    chatStatus: () => chat.status(),
    chatApi: () => chat,
    ignoredClaims: () => ignored.slice(),
    facts: () => ({ ...facts }),
    dispose() {
      for (const off of offs) off();
      offs.length = 0;
      ui.reset();
    },
  };
  ui = createPeopleUi(game, api); // reads moods and the chat's status through the API
  return api;
}
