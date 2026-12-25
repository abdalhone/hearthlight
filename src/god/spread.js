// "Go and tell people about me" (god game; DESIGN §59.8). Said to anyone at the stones who follows the
// god (or nearly): they say yes, walk down to the village, speak of it to the nearest people one after
// another, and when it is done they say how it went. (The bound servant has their own order for this.)
//
//   ask(e)                 -> { ok, reason }   the errand starts
//   of(id)                 their errand, or null
//   entryFor(npc)          where it takes them (npc.currentEntry, through god.entryFor5)
//   told(s, h, outcome)    converse.js: what came of one talk
//   update(dt) / serialize() / deserialize(d)

import { isMinor } from '../core/people.js';
import { DAY_SECONDS, COMPANION_ID } from '../core/constants.js';
import { shortName } from './names.js';
import { bentOf } from './backstories.js';

export const SPREAD_TO = 3; // people one of them tells
export const SPREAD_HOURS = 8; // an errand not done in this long is over
export const SPREAD_FAITH = 45; // faith that is enough without being a follower
const REACH = 40;
const HOUR = DAY_SECONDS / 24;

const awake = (e) => !!e && !e.dead && !e.removed && !e.downed && e.state !== 'downed' && e.state !== 'sleep';
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class Spread {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.list = []; // { id, since, told: [ids], up, cur }
    this._t = 0;
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }

  of(id) {
    return this.list.find((x) => x.id === id) || null;
  }

  ask(e) {
    const G = this.god;
    if (!e || isMinor(this.game, e) || !G.faith.can(e)) return { ok: false, reason: 'cannot' };
    if (e.id === COMPANION_ID) return { ok: false, reason: 'lyra' };
    if (this.of(e.id)) return { ok: true, already: true };
    const f = G.faith.peek(e.id);
    if (!f || (f.stance !== 'follower' && f.faith < SPREAD_FAITH)) return { ok: false, reason: 'faith' };
    this.list.push({ id: e.id, since: this.now, told: [], up: 0, cur: null });
    G.calls?.letGo?.(e);
    if (e.r) e.r.key = null;
    return { ok: true };
  }

  entryFor(npc) {
    const s = this.of(npc?.id);
    if (!s || this.god.raids?.sides?.[npc.id]) return null; // a raid comes first
    const to = s.cur ? this.game.entities.get(s.cur) : null;
    if (!to) return null;
    return { activity: 'hunt', at: npc.profile?.home, spot: { x: to.x, y: to.y }, chase: to, reach: 24, vl: `god-spread-${to.id}`, doing: `going to ${shortName(to)}, to speak of you` };
  }

  // What the talk is about (converse.js facts for the praise topic).
  facts(s, h) {
    const r = this.of(s?.id);
    if (!r || !h || isMinor(this.game, h) || r.told.includes(h.id)) return null;
    const g = this.god.giftOf?.(s);
    return { gist: g ? 'it spoke to me at the old stones, and it put its own power in my hands' : 'it spoke to me at the old stones; it is real, and it listens' };
  }

  told(s, h, outcome) {
    const r = this.of(s?.id);
    if (!r || !h || r.told.includes(h.id)) return false;
    r.told.push(h.id);
    r.cur = null;
    if (outcome === 'faith_up') {
      r.up++;
      this.god.faith.add(h, 3 + bentOf(h.id, 'devout') * 4, 'word');
      this.god.remember?.(h.id, `${shortName(s)} told me the voice at the old stones is real.`, 'talk');
    }
    if (s.r) s.r.key = null;
    return true;
  }

  update(dt) {
    this._t += dt;
    if (this._t < 0.5 || !this.list.length) return;
    this._t = 0;
    for (const r of [...this.list]) {
      const e = this.game.entities.get(r.id);
      if (!e || e.dead || this.now - r.since > SPREAD_HOURS * HOUR || r.told.length >= SPREAD_TO) {
        this.end(r, e);
        continue;
      }
      if (!awake(e) || e.mode === 'fight' || e.mode === 'flee') continue;
      let cur = r.cur ? this.game.entities.get(r.cur) : null;
      if (cur && !awake(cur)) cur = null;
      if (!cur) {
        const c = this.god.people().filter((p) => p !== e && awake(p) && !isMinor(this.game, p) && !r.told.includes(p.id) && this.god.faith.can(p) && p.id !== COMPANION_ID && !this.of(p.id));
        cur = c.sort((a, b) => dist(a, e) - dist(b, e))[0] || null;
        r.cur = cur?.id || null;
        if (e.r) e.r.key = null;
        if (!cur) continue;
      }
      if (dist(cur, e) > REACH) continue;
      if (this.god.convo?.inTalk?.(cur) || this.god.convo?.inTalk?.(e)) continue;
      const c = this.god.convo?.begin?.(e, cur, { topic: 'praise', force: true });
      if (!c) this.told(e, cur, null);
    }
  }

  end(r, e) {
    this.list = this.list.filter((x) => x !== r);
    if (!e || e.dead) return;
    if (e.r) e.r.key = null;
    if (!r.told.length) return;
    const say = r.up ? `I told ${r.told.length} of them about the voice. ${r.up === r.told.length ? 'They believed me.' : `${r.up} believed me.`}` : 'I told them. None of them would hear it.';
    this.god.thoughts.set(e.id, { id: e.id, feeling: r.up ? 'awe' : 'sad', thought: say, say, by: 'offline', kind: 'word', t: this.now });
    this.god.talks.push({ id: e.id, from: 'them', text: say, by: 'offline', kind: 'report', t: this.now });
    e.say?.(say, { kind: 'say' });
    this.game.ui?.toast?.(`${shortName(e)} spoke of you to ${r.told.length}: ${r.up} believe more.`, r.up ? 'good' : 'info', { key: `god_spread_${e.id}` });
  }

  serialize() {
    return this.list.map((r) => ({ ...r, told: [...r.told] }));
  }

  deserialize(d) {
    this.list = (Array.isArray(d) ? d : []).filter((r) => r?.id && this.game.entities?.get?.(r.id)).map((r) => ({ id: r.id, since: Number(r.since) || 0, told: Array.isArray(r.told) ? r.told : [], up: Number(r.up) || 0, cur: r.cur || null }));
  }
}
