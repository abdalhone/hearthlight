// What people think of the god's signs, offerings and answers (god game, step 3; DESIGN
// §45.5). Claude is the mind; the game decides what happens. Each thought is set at once
// from the person's own offline lines (so nothing waits on Claude), then, if Claude is
// reachable and the budget allows, ONE call rewrites it in their own voice. No floods: calls
// wait in a short queue and at most PER_MINUTE start in any minute of real time; what does
// not fit in the queue keeps its offline line.
//
//   Minds                 god.minds
//     think(e, o)         o: { kind, about, feeling, offline: { thought, say }, prompt }
//                         -> the thought record (god.thoughts), upgraded later if Claude answers
//     pump()              start what the budget allows (every world step)
//     calls / dropped     counts (tests, the report)

import { COMPANION_ID } from '../core/constants.js';
import { REACT_LIMIT_MS } from './reactions.js';
import { viaOf } from '../ai/brain/providers.js';

export const PER_MINUTE = 6;
export const QUEUE_MAX = 8;

function sayOver(e, text, kind = 'say') {
  if (!text || !e) return;
  try {
    if (typeof e.say === 'function') e.say(text, { kind });
    else if (typeof e.behavior?.say === 'function') e.behavior.say(text, { force: true, kind });
  } catch {
    /* a bubble is cosmetic */
  }
}

export class Minds {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.queue = [];
    this.started = []; // real-time stamps of calls started (the last minute)
    this.calls = 0;
    this.dropped = 0;
    this.inFlight = 0;
    this.now = () => Date.now();
  }

  provider() {
    return this.game.brain?.providers?.current?.() || null;
  }

  // A person thinks about something the god did. Returns the record at once.
  think(e, o = {}) {
    if (!e) return null;
    const off = o.offline || { thought: '', say: '' };
    const rec = { id: e.id, feeling: o.feeling || 'surprise', thought: off.thought, say: off.say, by: 'offline', kind: o.kind || 'sign', about: o.about || '', t: this.game.clock?.t ?? 0 };
    this.god.thoughts?.set(e.id, rec);
    const p = this.provider();
    if (!p || !o.prompt) {
      // Why the offline mind answered, shown on the card (fix round 1, tester: "Offline rules" alone).
      rec.why = !o.prompt ? 'not_asked' : this.game.brain?.providers?.offlineReason?.() || 'no_key';
      if (!o.quiet) sayOver(e, off.say, rec.feeling === 'fear' ? 'shout' : 'say');
      this.game.bus?.emit('god_reaction', { ...rec });
      return rec;
    }
    if (this.queue.length >= QUEUE_MAX) {
      // The queue is full: their own words now, no call.
      this.dropped++;
      rec.why = 'busy';
      if (!o.quiet) sayOver(e, off.say, rec.feeling === 'fear' ? 'shout' : 'say');
      this.game.bus?.emit('god_reaction', { ...rec });
      return rec;
    }
    rec.pending = true;
    this.queue.push({ e, rec, o });
    this.game.bus?.emit('god_reaction', { ...rec });
    this.pump();
    return rec;
  }

  budgetLeft() {
    const now = this.now();
    this.started = this.started.filter((t) => now - t < 60000);
    return PER_MINUTE - this.started.length;
  }

  pump() {
    while (this.queue.length && this.budgetLeft() > 0) {
      const job = this.queue.shift();
      this.started.push(this.now());
      this.calls++;
      this.run(job);
    }
  }

  async run({ e, rec, o }) {
    const provider = this.provider();
    this.inFlight++;
    let r = null;
    try {
      if (provider) {
        const who = e.id === COMPANION_ID ? 'Lyra, a young Weave-woman of Hearthvale who lives her own life and trusts slowly' : `${e.name}, a villager of Hearthvale${e.profile?.role ? ` (${e.profile.role})` : ''}${e.profile?.traits ? `, who is ${e.profile.traits.slice(0, 4).join(', ')}` : ''}`;
        const rules = 'You write the inner voice of one person in the world of Halcyre (a village game). Answer only with JSON. Plain words, no stage directions: one short sentence of thought and at most one short sentence said aloud. You never know for sure what the old power in the stones is.';
        // Fix round 1 (item 14): what they keep in mind (a betrayer's reasons among it) is in the brief.
        const mind = this.god.memoryOf?.(e.id) || [];
        const task = `You are ${who}. ${mind.length ? `On your mind: ${mind.join(' ')} ` : ''}${o.prompt} Your feeling, by your nature: ${rec.feeling}. Write what you think, and what you say aloud.`;
        const schema = { type: 'object', properties: { thought: { type: 'string' }, say: { type: 'string' } }, required: ['thought', 'say'], additionalProperties: false };
        const call = provider.complete({ rules, task, schema, tier: 'quick' });
        const raw = await Promise.race([call, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), REACT_LIMIT_MS))]);
        const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const thought = String(j?.thought || '').trim().slice(0, 240);
        const say = String(j?.say || '').trim().slice(0, 140);
        const v = viaOf(raw);
        if (thought || say) r = { thought, say, via: v.via, fell: v.fell };
      }
    } catch {
      r = null;
    } finally {
      this.inFlight--;
    }
    rec.pending = false;
    if (r) {
      rec.thought = r.thought || rec.thought;
      rec.say = r.say || rec.say;
      rec.by = 'claude';
      rec.via = r.via || null; // fix round 4: Gemma, or Claude after Gemma did not
      rec.fell = r.fell || null;
    }
    if (!o.quiet && !e.dead && !e.removed) sayOver(e, rec.say, rec.feeling === 'fear' ? 'shout' : 'say');
    this.game.bus?.emit('god_reaction', { ...rec });
    return rec;
  }

  serialize() {
    return null; // thoughts in flight are not saved; their offline lines already stand
  }
}
