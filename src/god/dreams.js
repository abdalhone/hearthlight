// Dreams (god game, step 2; DESIGN §44.4). At night the god can send a dream to someone
// asleep, anywhere in the land: a few words of its own (or a sign: light, a voice, the
// stones). They wake with it. In the morning they tell themselves what it meant (Claude, one
// call, when reachable; else their own lines), their faith moves, and some come to the shrine
// that morning to look. Never a child. One dream a night for each person, and DREAMS_A_NIGHT
// in all (more with followers: one more for every two).
//
//   canDream(e)            -> { ok, reason }   (asleep, at night, grown, not dreamed tonight, dreams left)
//   send(e, text)          -> { ok, reason }   the dream is laid; it is read when they wake
//   left()                 dreams left tonight
//   update()               wakes: reads the night's dreams (each once)
//   serialize() / deserialize(d)

import { COMPANION_ID } from '../core/constants.js';
import { askClaude } from './ask.js';
import { AWE, FEAR, REACT_LIMIT_MS } from './reactions.js';
import { tone } from './talk.js';
import { shortName } from './names.js';

export const DREAMS_A_NIGHT = 3;
export const MAX_DREAM = 240;

const WAKE = {
  awe: ['I dreamed of the old stones. Something was singing under them.', 'A light in the wood, calling my name. I have to go and see.'],
  fear: ['A voice in the dark again. I won\'t go near the wood today.', 'Something sat on my chest and spoke. I am not going back to sleep.'],
  warm: ['Strange dream. Kind, though. I woke up warm.', 'I dreamed someone was watching over the village. It felt true.'],
  harsh: ['A cold dream. Something wanted me on my knees.', 'I dreamed of a voice that wanted to own me. No.'],
  lyra: ['I dreamed in shapes I have never woven. Someone is talking to me.', 'That was not my dream. Someone put it there.'],
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function nightKey(clock) {
  const h = clock?.hour ?? 12;
  const day = clock?.day ?? 1;
  return h < 12 ? day - 1 : day; // the night of day N runs into the morning of day N+1
}

export class Dreams {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.pending = new Map(); // id -> { text, night }
    this.sentNight = {}; // night -> count
    this.read = []; // what dreams did: { id, text, wake, thought, delta, by, night }
  }

  left() {
    const n = nightKey(this.game.clock);
    const cap = (this.god.levels?.info?.dreams ?? DREAMS_A_NIGHT) + Math.floor(this.god.faith.followers().length / 2); // step 3: more with each level
    return Math.max(0, cap - (this.sentNight[n] || 0));
  }

  canDream(e) {
    const g = this.game;
    if (!this.god.faith.can(e) || !(e.profile || e.id === COMPANION_ID)) return { ok: false, reason: 'cannot' };
    if (e.dead) return { ok: false, reason: 'dead' };
    if (this.god.ended) return { ok: false, reason: 'ended' };
    if (!g.clock?.isNight) return { ok: false, reason: 'day' };
    const asleep = e.state === 'sleep' || e.mind?.autonomy?.asleep || e.behavior?.asleep;
    if (!asleep) return { ok: false, reason: 'awake' };
    const p = this.pending.get(e.id);
    if (p && p.night === nightKey(g.clock)) return { ok: false, reason: 'dreaming' };
    if (this.left() <= 0) return { ok: false, reason: 'spent' };
    return { ok: true };
  }

  send(e, text) {
    const words = String(text || '').trim().slice(0, MAX_DREAM);
    if (!words) return { ok: false, reason: 'empty' };
    const can = this.canDream(e);
    if (!can.ok) return can;
    const night = nightKey(this.game.clock);
    this.pending.set(e.id, { text: words, night });
    this.sentNight[night] = (this.sentNight[night] || 0) + 1;
    this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: e.id, text: `You sent ${shortName(e)} a dream.`, kind: 'dream' });
    this.game.bus?.emit('god_dream', { id: e.id, text: words });
    return { ok: true };
  }

  offlineWake(e, text) {
    const t = tone(text);
    let set;
    let delta;
    if (e.id === COMPANION_ID) {
      set = WAKE.lyra;
      delta = t.kind < 0 ? -6 : 4;
    } else if (t.kind < 0) {
      set = WAKE.harsh;
      delta = -10;
    } else if (FEAR.has(e.id)) {
      set = WAKE.fear;
      delta = 2;
    } else if (AWE.has(e.id)) {
      set = WAKE.awe;
      delta = t.kind > 0 ? 14 : 10;
    } else {
      set = t.kind > 0 ? WAKE.warm : WAKE.awe;
      delta = t.kind > 0 ? 10 : 7;
    }
    return { wake: pick(set), thought: 'A dream that was not mine. It came from the old wood.', delta, seek: delta >= 7 };
  }

  // Fix round 1 (item 10): through askClaude (the provider's own deadline; who answered is kept).
  async claudeWake(e, text) {
    const rec = this.god.faith.of(e.id);
    const who = e.id === COMPANION_ID ? 'Lyra, a young Weave-woman of Hearthvale who lives her own life' : `${e.name}, a villager of Hearthvale${e.profile?.role ? ` (${e.profile.role})` : ''}`;
    const rules = 'You play one person in the world of Halcyre. Answer only with JSON. Plain words; at most two short sentences each.';
    const task = `You are ${who}. Last night you dreamed, and in the dream a voice you do not know said: "${text}". Your belief in an old power in the woods: ${rec.faith}/100. You have just woken. What do you say to yourself aloud (wake), what do you think (thought), how does it move your belief (faith_change, -15 to 15), and will you go to look at the old stones in Whisperwood this morning (seek)?`;
    const schema = { type: 'object', properties: { wake: { type: 'string' }, thought: { type: 'string' }, faith_change: { type: 'integer' }, seek: { type: 'boolean' } }, required: ['wake', 'thought', 'faith_change', 'seek'], additionalProperties: false };
    const res = await askClaude(this.god, { rules, task, schema, kind: 'dream', tier: 'default' });
    this._why = res.why;
    const r = res.data;
    if (!res.ok || !r?.wake) {
      this._why = this._why || 'bad_reply';
      return null;
    }
    return { wake: String(r.wake).slice(0, 200), thought: String(r.thought || '').slice(0, 240), delta: Math.max(-15, Math.min(15, Math.round(Number(r.faith_change) || 0))), seek: !!r.seek };
  }

  // Wakes: a dream is read when its dreamer is up and the night is over.
  update() {
    const g = this.game;
    if (g.clock?.isNight) return;
    for (const [id, p] of [...this.pending]) {
      const e = g.entities.get(id);
      if (!e || e.removed || e.dead) {
        this.pending.delete(id);
        continue;
      }
      if (e.state === 'sleep') continue;
      this.pending.delete(id);
      this.wake(e, p);
    }
  }

  async wake(e, p) {
    const g = this.game;
    // Step 5: someone who means to betray it refuses the dream (a tell): no faith moves.
    let refused = null;
    try {
      refused = this.god.betrayal?.refuseDream?.(e) || null;
    } catch {
      refused = null;
    }
    this._why = null;
    let r = refused || (await this.claudeWake(e, p.text));
    const by = r && !refused ? 'claude' : 'offline';
    const why = by === 'offline' && !refused ? this._why : null;
    if (!r) r = this.offlineWake(e, p.text);
    if (refused) {
      this.god.log.push({ t: g.clock?.t ?? 0, day: g.clock?.day ?? 1, id: e.id, text: `${shortName(e)} woke, and said nothing of your dream.`, kind: 'dream' });
      const out = { id: e.id, text: p.text, wake: r.wake, thought: r.thought, delta: 0, seek: false, by, night: p.night, refused: true };
      this.read.push(out);
      if (this.read.length > 40) this.read.shift();
      try {
        if (typeof e.say === 'function') e.say(r.wake, { kind: 'say' });
      } catch {
        /* cosmetic */
      }
      this.god.thoughts.set(e.id, { id: e.id, feeling: 'wary', thought: 'A dream? No. Nothing. I slept.', say: r.wake, by, kind: 'dream', t: g.clock?.t ?? 0 });
      g.bus?.emit('god_dream_read', out);
      return out;
    }
    this.god.faith.add(e, r.delta, 'dream');
    // Step 5: a dream pushes back on the warnings (or makes them worse), and may ask for a place.
    try {
      this.god.warnings?.onDream?.(e, p.text);
      this.god.uprising?.onDream?.(e, p.text);
    } catch {
      /* the dream still stands */
    }
    // Even a cold dream is a touch: whoever dreamed it has felt something.
    if (this.god.faith.of(e.id).faith <= 0) this.god.faith.add(e, 1, 'dream');
    const rec = this.god.faith.of(e.id);
    if (r.seek && rec.stance !== 'refused') rec.seekDay = g.clock?.day ?? 1;
    try {
      if (typeof e.say === 'function') e.say(r.wake, { kind: 'say' });
      else e.behavior?.say?.(r.wake, { force: true });
    } catch {
      /* cosmetic */
    }
    const out = { id: e.id, text: p.text, wake: r.wake, thought: r.thought, delta: r.delta, seek: !!r.seek, by, why, night: p.night };
    this.read.push(out);
    if (this.read.length > 40) this.read.shift();
    this.god.thoughts.set(e.id, { id: e.id, feeling: r.delta < 0 ? 'fear' : 'awe', thought: r.thought, say: r.wake, by, why, kind: 'dream', t: g.clock?.t ?? 0 });
    g.bus?.emit('god_dream_read', out);
    // Fix round 2 (DESIGN §55.1): "come to my shrine" in a dream is a call; they weigh it now.
    try {
      if (this.god.calls?.heard?.(e, p.text, 'dream')) {
        out.called = this.god.calls.of(e.id)?.answer || null;
        if (out.called === 'refused') rec.seekDay = 0; // they said no: they do not go to look either
      }
    } catch {
      /* the dream still stands */
    }
    // Fix round 2, item 6: "raise my stones" / "rebuild my shrine" in a dream, while the stones are down.
    try {
      if (this.god.shrineless && /\b(raise|rebuild|build|restore|mend)\b[^.]*\b(stones|shrine|altar)\b/i.test(p.text)) out.shrine = this.god.building?.askShrine?.(e, 'dream')?.ok || false;
    } catch {
      /* the dream still stands */
    }
    // Step 4: a dream that names a great one and asks it of them is an urging (DESIGN §46.1).
    try {
      this.god.hunts?.heard?.(e, p.text, 'dream');
    } catch {
      /* the dream still stands */
    }
    return out;
  }

  serialize() {
    return { pending: [...this.pending].map(([id, p]) => ({ id, ...p })), sentNight: { ...this.sentNight }, read: this.read.slice(-20) };
  }

  deserialize(d) {
    this.pending.clear();
    for (const p of d?.pending || []) if (p?.id && p.text) this.pending.set(p.id, { text: String(p.text).slice(0, MAX_DREAM), night: p.night });
    this.sentNight = d?.sentNight && typeof d.sentNight === 'object' ? { ...d.sentNight } : {};
    this.read = Array.isArray(d?.read) ? d.read.slice(-20) : [];
  }
}
