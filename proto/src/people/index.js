// PEOPLE's module (proto/DESIGN.md §13): the three people, their hidden state, the chat. This
// is BASE's PLACEHOLDER: one person who turns to you, an "E  Talk" hint, and a closable talk
// panel with one offline line, so the seams can be seen working. PEOPLE replaces the body of
// this file (and adds files under proto/src/people/**) and keeps the API below.
//
//   install(game) -> people system:
//     update(dt, t)
//     list() -> entity[]                  the people (kind 'person' or 'ally')
//     get(id) -> entity | null
//     nearest(pos, r) -> entity | null    the one you would talk to
//     mood(id) -> 'Friendly' | 'Wary' | 'Cold' | 'Hostile'   what the card shows (never numbers)
//     discord(id) -> 0..1                 the Truth-sense signal: words and heart differ now
//                                         (never the intent itself; DESIGN §10.4)
//     talk(id, text) -> Promise<{ text, source: 'claude' | 'offline' | 'stand-in' }>
//     open(id) / close()                  the chat and the person card
//   E to talk is offered through game.interact (DESIGN §2.6); Enter opens the chat directly.
//   Hidden intent and ceilings live inside this module and its prompt only: nothing on the
//   entity, the game object or an event carries them (tests check).
//   Events: person:near, person:far, talk:open, talk:close, talk:say, talk:reply, person:mood,
//   person:join, person:leave, person:attack, person:truce, person:discord.

import { facingOf } from '../core/math.js';
import { LOOKS } from '../entities/looks.js';
import { escapeHtml } from '../ui/hud.js';

const TALK_RANGE = 2.6;

export function install(game) {
  const { entities, bus, hud, input } = game;
  const at = game.world.spawns.person;
  entities.add({
    id: 'person-placeholder',
    kind: 'person',
    name: 'A Stranger',
    team: 'village',
    look: LOOKS.person,
    pos: { x: at.x, z: at.z },
    facing: at.facing,
    speed: 2,
    hp: 20,
  });
  let near = null;
  let chatting = null;

  function nearest(pos, r = TALK_RANGE) {
    let best = null;
    let bd = r;
    for (const e of entities.all()) {
      if ((e.kind !== 'person' && e.kind !== 'ally') || !e.alive) continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
      if (d <= bd) {
        best = e;
        bd = d;
      }
    }
    return best;
  }

  function open(id) {
    const e = entities.get(id);
    if (!e) return;
    chatting = e;
    hud.panel({
      id: 'talk',
      title: e.name,
      className: 'tw-talk-placeholder',
      pauses: false,
      onClose: () => {
        chatting = null;
        input.enabled = true;
        bus.emit('talk:close', { person: e });
      },
      render(body) {
        body.innerHTML = `<p class="tw-muted">Seems: <b>Wary</b></p><p class="tw-line">“Evening. Mind the forest path after dark.”</p><p class="tw-muted">(The chat comes with the PEOPLE module.)</p>`;
        const inp = document.createElement('input');
        inp.className = 'tw-input';
        inp.placeholder = 'Say something… (Enter)';
        inp.maxLength = 240;
        body.appendChild(inp);
        inp.addEventListener('keydown', async (ev) => {
          if (ev.key !== 'Enter' || !inp.value.trim()) return;
          const said = inp.value.trim();
          inp.value = '';
          const r = await api.talk(id, said);
          const p = document.createElement('p');
          p.className = 'tw-line';
          p.innerHTML = `<span class="tw-muted">You:</span> ${escapeHtml(said)}<br>“${escapeHtml(r.text)}”`;
          body.insertBefore(p, inp);
        });
        setTimeout(() => inp.focus({ preventScroll: true }), 0);
      },
    });
    bus.emit('talk:open', { person: e });
  }

  const offChat = input.on('chat', () => {
    if (near && !chatting && !game.loop.paused) open(near.id);
  });

  const api = {
    name: 'people',
    placeholder: true,
    update() {
      const p = game.player;
      if (!p) return;
      const n = nearest(p.pos);
      if (n !== near) {
        if (near) bus.emit('person:far', { person: near });
        near = n;
        if (n) bus.emit('person:near', { person: n });
      }
      // E talks (BASE picks between this and anything else on offer: game.interact)
      if (near && !chatting) game.interact.offer({ id: `talk:${near.id}`, at: near, label: `Talk to ${near.name}`, range: TALK_RANGE, priority: 1, use: () => open(near.id) });
      for (const e of api.list()) {
        const d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
        e.intent.face = d < 6 ? facingOf(p.pos.x - e.pos.x, p.pos.z - e.pos.z) : null;
      }
    },
    list: () => entities.all().filter((e) => e.kind === 'person' || e.kind === 'ally'),
    get: (id) => entities.get(id),
    nearest,
    mood: () => 'Wary',
    discord: () => 0,
    async talk(id, text) {
      bus.emit('talk:say', { person: entities.get(id), text });
      const reply = {
        text: 'Hm. Ask me again when the lamps are lit.',
        source: 'offline',
      };
      bus.emit('talk:reply', {
        person: entities.get(id),
        text: reply.text,
        source: reply.source,
      });
      return reply;
    },
    open,
    close: () => hud.closePanel('talk'),
    dispose() {
      offChat();
    },
  };
  return api;
}
