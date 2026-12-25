// The call to the stones (god game, fix round 2; DESIGN §55.1). `god.calls`.
//
// The author (Version 27): "to talk to make them come to my shrine, like as an order. Come to my
// shrine." The god can order someone up to the stones:
//   - in a dream (words like "come to my shrine", "come to the stones", "come to me", read by the
//     game's rules in `isCall`; Claude only words the dream's answer): the dreamer weighs it when
//     they wake and, if they agree, walks up that morning;
//   - on the card of anyone who carries one of its gifts ("Call to the stones"): the power in them
//     links them to it; they feel the pull and decide at once. Someone asleep hears it as a dream
//     and decides when they wake.
// They weigh it by faith (a follower nearly always comes, a believer often, a doubter rarely),
// fear, the hour (night), danger on the way (a raid, a great one's ground by the road, beasts
// about), what they are doing (work, a small child at their side with nobody else to mind it),
// their wounds and their nature. A doubter who refuses may tell others the stones called them.
// Whoever comes waits at the stones a while (WAIT_HOURS) so the god can speak to them, then goes
// back to their day. Children are never called (no button; a child who dreams it does not go).
//
//   isCall(text)            do these words call someone to the stones?
//   canCall(e, how)         -> { ok, reason }
//   call(e, how)            'card' | 'dream' -> { ok, reason, rec }
//   weigh(e, how)           -> { score, why, child? }   (offline rules; no Claude)
//   of(id)                  the call on them now (or the last), for the card
//   entryFor(npc)           the walk up and the wait (npc.currentEntry, through faith.entryFor)
//   update()                arrivals, the wait running out, a sleeper waking to the call
//   serialize() / deserialize(d)
//
// Bus: god_call { id, how, answer, why }.

import { isMinor } from '../core/people.js';
import { DAY_SECONDS } from '../core/constants.js';
import { AWE, FEAR } from './reactions.js';
import { shortName } from './names.js';
import { atShrine } from './talk.js';
import { kinIds } from './kin.js';
import { BOSSES } from '../bosses/defs.js';

export const WAIT_HOURS = 1; // game hours a called person waits at the stones for the god's words
export const LEAVE_AFTER = 30; // world s after the last word between them: they go (fix round 5, §59.4)
export const FREE_HOURS = 4; // game hours after being let go in which they do not come back up to pray
// Words that let them go at once.
export const LEAVE_WORDS = /\b(you (may|can) (go|leave)|(you are|you're) (free|dismissed)|go (home|back|now|on|in peace)|leave (me|now|us)|dismissed|that('?s| is) all|goodbye|farewell)\b/i;
export const ROAD_HOURS = 6; // a call they agreed to holds this long for them to arrive
export const CALL_AGAIN_HOURS = 2; // the same person is not called again sooner after a refusal
// What the god's words must say to be a call (the game's rules read them; never Claude).
export const CALL_WORDS = /\b(come|walk|go|climb)\s+(up\s+)?(to|unto|before)\s+(me|my\s+(shrine|stones|temple|altar)|the\s+(old\s+)?(shrine|stones|temple|altar))\b|\bcome\s+(here|see\s+me|and\s+see\s+me|kneel)\b|\b(visit|seek)\s+(me|my\s+(shrine|stones)|the\s+(old\s+)?(shrine|stones))\b|\bcome\s+to\s+the\s+wood\b/i;
const NOT = /\b(don'?t|do not|never|stay away|keep away)\b/i;

// The base will by stance: a follower nearly always comes, a believer often, a doubter rarely.
export const STANCE_WILL = Object.freeze({ follower: 0.95, believer: 0.68, curious: 0.25, lapsed: 0.12, refused: 0.08, unaware: 0.12 });
// What holds them back (the biggest is the reason they give).
export const HOLD = Object.freeze({ night: 0.3, raid: 0.6, great: 0.5, beasts: 0.3, work: 0.12, child: 0.45, hurt: 0.3 });

const WORDS = {
  yes: {
    follower: { thought: 'It pulls at me like a hand on my sleeve. The stones want me. I am going.', say: 'I hear you. I am coming to the stones.' },
    believer: { thought: 'The stones called me. Me. I have to go and see.', say: 'I am coming. I am coming up.' },
    other: { thought: 'Something in the old wood is calling my name. I want to know what it is.', say: 'All right. I will go and look.' },
  },
  no: {
    night: { thought: 'The stones want me now? Up through the wood in the dark? Not tonight.', say: 'Not in the dark. Tomorrow, maybe.' },
    raid: { thought: 'Raiders in the village and the stones want me up in the wood? I am not leaving my door.', say: 'Not with raiders in the lanes.' },
    great: { thought: '{boss} roams by the road to the stones. I will not walk past it.', say: 'Not past {boss}. No.' },
    beasts: { thought: 'There are beasts about. I would never reach the stones.', say: 'Not with beasts about.' },
    work: { thought: 'I have work to finish first. The stones can wait for an honest day.', say: 'After my work. Not now.' },
    child: { thought: 'I can\'t leave {child} on their own, not even for the stones.', say: 'I can\'t leave {child}.' },
    hurt: { thought: 'I can barely stand. The stones will have to wait.', say: 'Not like this. I can hardly walk.' },
    fear: { thought: 'Something in the stones is calling me by name. I am afraid of what it wants.', say: 'No. I won\'t go up there.' },
    doubt: { thought: 'Stones do not call people. I am not going up there for a feeling.', say: 'Stones don\'t call anyone.' },
    faith: { thought: 'I felt it call. Not today. I do not owe it that.', say: 'Not today.' },
  },
};

const WHY_WORDS = { night: 'it is night', raid: 'a raid', great: 'a great one by the road', beasts: 'beasts about', work: 'their work', child: 'a child to mind', hurt: 'their wounds', fear: 'fear of you', doubt: 'they do not believe', faith: 'not today' };
export { WHY_WORDS };

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
const fill = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export function isCall(text) {
  const t = String(text || '').replace(/[’`]/g, "'");
  return CALL_WORDS.test(t) && !NOT.test(t);
}

// Distance from point p to the segment a–b.
function segDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = dx * dx + dy * dy;
  const t = L > 0 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export class Calls {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.list = new Map(); // id -> { how, at, answer: 'dream'|'coming'|'waiting'|'refused'|'done'|'missed', why, until, waitUntil, by }
    this.rand = () => Math.random();
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }
  hours(n) {
    return n * (DAY_SECONDS / 24);
  }

  of(id) {
    return this.list.get(typeof id === 'string' ? id : id?.id) || null;
  }

  // Coming or waiting now.
  active(id) {
    const r = this.of(id);
    return !!r && (r.answer === 'coming' || r.answer === 'waiting' || r.answer === 'dream');
  }

  asleep(e) {
    return e?.state === 'sleep' || !!e?.mind?.autonomy?.asleep || !!e?.behavior?.asleep;
  }

  // Where they go: the stones, or the place the god is worshipped now (step 5).
  place() {
    const G = this.god;
    if (G.ended) return null;
    const p = G.uprising ? safe(() => G.uprising.seatPlace(), null) : 'old_shrine';
    return p && this.game.locations?.get?.(p) ? p : null;
  }

  canCall(e, how = 'card') {
    const G = this.god;
    if (!e || e.removed) return { ok: false, reason: 'nobody' };
    if (isMinor(this.game, e)) return { ok: false, reason: 'child' };
    if (!G.faith.can(e) || !(e.profile || e.id === 'lyra')) return { ok: false, reason: 'not_person' };
    if (e.dead) return { ok: false, reason: 'dead' };
    if (G.ended) return { ok: false, reason: 'ended' };
    if (!this.place()) return { ok: false, reason: 'shrine' };
    if (how === 'card' && !G.giftOf(e)) return { ok: false, reason: 'no_gift' };
    if (how === 'servant' && G.servant?.is?.(e.id)) return { ok: false, reason: 'not_person' };
    if (e.downed || e.state === 'downed') return { ok: false, reason: 'hurt' };
    if (G.hunts?.huntOf?.(e)) return { ok: false, reason: 'hunt' };
    if (safe(() => G.possession?.living === e, false)) return { ok: false, reason: 'not_person' };
    if (this.active(e.id)) return { ok: false, reason: this.of(e.id).answer === 'waiting' ? 'waiting' : 'coming' };
    if (atShrine(this.game, e)) return { ok: false, reason: 'here' };
    const r = this.of(e.id);
    if (how === 'card' && r?.answer === 'refused' && this.now - r.at < this.hours(CALL_AGAIN_HOURS)) return { ok: false, reason: 'recent' };
    return { ok: true };
  }

  // A great one whose ground lies on (or near) their road to the stones, or one roaming close.
  greatOnRoad(e) {
    const G = this.god;
    const s = G.seatPoint ? G.seatPoint() : G.shrine;
    if (!s) return null;
    for (const [id, z] of Object.entries(G.great?.zones || {})) {
      if (safe(() => this.game.bosses?.isDefeated?.(id), false)) continue;
      const b = this.game.bosses?.get?.(id);
      if (b && (b.removed || b.mode === 'hidden')) continue;
      const pt = b && !b.removed ? { x: b.x, y: b.y } : z;
      if (segDist(z, e, s) <= z.r + 24 || segDist(pt, e, s) <= 60) return id;
    }
    return null;
  }

  beastsNear(e) {
    const list = safe(() => this.game.entities.all(), []) || [];
    return list.some((o) => o && o.type === 'actor' && !o.removed && !o.dead && (o.raider || (o.species && (o.hostile || o.aggressive || o.faction === 'monster'))) && !o.boss && Math.hypot(o.x - e.x, o.y - e.y) < 180);
  }

  // A small child at their side with no other grown kin there to mind them.
  childToMind(e) {
    const kin = safe(() => kinIds(this.god, e.id), new Set()) || new Set();
    let child = null;
    let other = false;
    for (const id of kin) {
      const k = this.game.entities?.get?.(id);
      if (!k || k.dead || k.removed || Math.hypot(k.x - e.x, k.y - e.y) > 140) continue;
      const age = safe(() => this.game.calendar?.ageOf?.(id), null) ?? k.profile?.age;
      if (isMinor(this.game, k) && (!Number.isFinite(age) || age < 11)) child = child || k;
      else if (!isMinor(this.game, k)) other = true;
    }
    return child && !other ? child : null;
  }

  working(e) {
    const en = safe(() => e.r?.entry || e.entry || null, null);
    const act = en?.activity || '';
    return /^(work|tend|craft|forge|farm|fish|chop|mine|shop|cook|teach|haul)/i.test(act) || e.state === 'work' || e.state === 'working';
  }

  // Their own will to come (the offline rules; the game decides, Claude does not).
  weigh(e, how = 'card') {
    const G = this.god;
    const fr = G.faith.of(e.id);
    let s = STANCE_WILL[fr.stance] ?? 0.12;
    s += (fr.faith - 50) / 300;
    s -= (fr.fear || 0) / 200;
    if (AWE.has(e.id)) s += 0.08;
    if (FEAR.has(e.id)) s -= 0.2;
    const traits = (e.profile?.traits || []).join(' ');
    if (/devout|curious|brave|bold|loyal/i.test(traits)) s += 0.05;
    if (/timid|cautious|stubborn|proud|sceptic|skeptic/i.test(traits)) s -= 0.07;
    // What holds them back now.
    const will = s; // their will before anything in the way
    const holds = [];
    const R = G.raids;
    if (safe(() => R?.on?.(), false)) holds.push(['raid', HOLD.raid]);
    const boss = this.greatOnRoad(e);
    if (boss) holds.push(['great', HOLD.great]);
    if (this.beastsNear(e)) holds.push(['beasts', HOLD.beasts]);
    // Fix round 4: the god's servant asks them face to face (how 'servant'): a word from someone they
    // know counts for something, and more from someone they trust; the night and work hold as a card's.
    if (how === 'servant') {
      const sv = G.servant?.ent?.();
      const tr = sv ? safe(() => this.god.convo?.bond?.(e, sv)?.trust, 50) ?? 50 : 50;
      s += 0.12 + (tr - 50) / 250;
    }
    if ((how === 'card' || how === 'servant') && this.game.clock?.isNight) holds.push(['night', HOLD.night]);
    const child = this.childToMind(e);
    if (child) holds.push(['child', HOLD.child]);
    if ((how === 'card' || how === 'servant') && this.working(e)) holds.push(['work', HOLD.work]);
    if (e.maxHp > 0 && e.hp / e.maxHp < 0.5) holds.push(['hurt', HOLD.hurt]);
    for (const [, v] of holds) s -= v;
    holds.sort((a, b) => b[1] - a[1]);
    // With nothing in the way, a refusal is their faith, their fear, or their doubt.
    // Fix round 2 (tester): someone who would not come anyway says so (their fear or doubt), not the
    // smallest thing in the way.
    let why = will >= 0.45 ? holds[0]?.[0] || null : null;
    if (!why) why = (fr.fear || 0) >= 30 || FEAR.has(e.id) ? 'fear' : fr.stance === 'follower' || fr.stance === 'believer' ? 'faith' : 'doubt';
    return { score: Math.round(s * 100) / 100, why, boss, child };
  }

  // The god calls someone to the stones.
  call(e, how = 'card') {
    const can = this.canCall(e, how);
    if (!can.ok) return can;
    const name = shortName(e);
    // A sleeper hears it as a dream: they weigh it when they wake.
    if (how === 'card' && this.asleep(e)) {
      const rec = { how: 'dream', at: this.now, answer: 'dream', why: null, until: 0, waitUntil: 0, by: 'offline', day: this.game.clock?.day ?? 1 };
      this.list.set(e.id, rec);
      this.log(e, `You called ${name} to the stones. They are asleep: they hear it as a dream.`, 'info');
      this.game.bus?.emit('god_call', { id: e.id, how, answer: 'dream', why: null });
      return { ok: true, rec };
    }
    return this.decide(e, how);
  }

  decide(e, how) {
    const name = shortName(e);
    const w = this.weigh(e, how);
    const yes = this.rand() < clamp(w.score, 0.02, 0.98);
    const fr = this.god.faith.of(e.id);
    const rec = { how, at: this.now, answer: yes ? 'coming' : 'refused', why: yes ? null : w.why, score: w.score, until: yes ? this.now + this.hours(ROAD_HOURS) : 0, waitUntil: 0, by: 'offline', day: this.game.clock?.day ?? 1, boss: w.boss || null };
    this.list.set(e.id, rec);
    let words;
    if (yes) words = WORDS.yes[fr.stance === 'follower' ? 'follower' : fr.stance === 'believer' ? 'believer' : 'other'];
    else words = WORDS.no[w.why] || WORDS.no.faith;
    const o = { boss: w.boss ? String(BOSSES[w.boss]?.name || w.boss).replace(/^The /, 'the ') : 'a great one', child: w.child ? shortName(w.child) : 'the little one' };
    const thought = fill(words.thought, o).replace(/^the /, 'The ');
    const say = fill(words.say, o);
    this.god.thoughts.set(e.id, { id: e.id, feeling: yes ? 'awe' : 'fear', thought, say, by: 'offline', why: 'rules', kind: 'call', t: this.now });
    safe(() => (typeof e.say === 'function' ? e.say(say, { kind: 'say' }) : null));
    const via = how === 'dream' ? ' (the dream)' : '';
    if (yes) {
      this.log(e, `Called to the stones${via}: ${name} is coming.`, 'good');
      if (e.r) e.r.key = null; // their day is read again: the road up, not what they were doing
    } else {
      this.log(e, `Called to the stones${via}: ${name} would not come (${WHY_WORDS[w.why] || 'their own reasons'}).`, 'warn');
      // A doubter tells others the stones called them.
      if (w.why === 'doubt' || w.why === 'fear') safe(() => this.god.gossip?.('god_called', e.id, {}));
    }
    this.game.bus?.emit('god_call', { id: e.id, how, answer: rec.answer, why: rec.why });
    return { ok: true, rec, yes };
  }

  // Words in a dream that call them: weighed when they wake (dreams.js).
  heard(e, text, how = 'dream') {
    if (!isCall(text)) return null;
    if (isMinor(this.game, e)) return null; // a child who dreams it does not go
    const can = this.canCall(e, how);
    if (!can.ok) return null;
    return this.decide(e, how);
  }

  log(e, text, tone = 'info') {
    const g = this.game;
    this.god.log.push({ t: this.now, day: g.clock?.day ?? 1, id: e?.id || null, text, kind: 'call' });
    if (this.god.log.length > 60) this.god.log.shift();
    safe(() => g.ui?.toast?.(text, tone, { god: true }));
  }

  // Their day while called: up to the stones, then a while there.
  entryFor(npc) {
    const r = this.of(npc.id);
    if (!r || (r.answer !== 'coming' && r.answer !== 'waiting')) return null;
    const place = this.place();
    if (!place) return null;
    const doing = r.answer === 'waiting' ? 'waiting at the stones: they were called' : 'going up to the stones: they were called';
    return { activity: 'pray', at: place, vl: `god-called-${r.answer}`, doing, called: true };
  }

  update() {
    const g = this.game;
    for (const [id, r] of this.list) {
      const e = g.entities?.get?.(id);
      if (!e || e.removed || e.dead) {
        if (r.answer === 'coming' || r.answer === 'waiting' || r.answer === 'dream') r.answer = 'done';
        continue;
      }
      if (r.answer === 'dream') {
        // They wake with it: the morning's light and up.
        if (!this.asleep(e) && !g.clock?.isNight) this.decide(e, 'dream');
        else if (!this.asleep(e) && this.now - r.at > this.hours(1)) this.decide(e, 'dream'); // woken in the night: decide now
        continue;
      }
      if (r.answer === 'coming') {
        if (atShrine(g, e)) {
          r.answer = 'waiting';
          r.waitUntil = this.now + this.hours(WAIT_HOURS);
          r.came = this.now;
          this.log(e, `${shortName(e)} has come to the stones and waits for your words.`, 'good');
          if (e.r) e.r.key = null;
          safe(() => this.god.faith.add(e, 2, 'called'));
          g.bus?.emit('god_call', { id, how: r.how, answer: 'waiting', why: null });
        } else if (this.now > r.until) {
          r.answer = 'missed';
          if (e.r) e.r.key = null;
        }
        continue;
      }
      if (r.answer === 'waiting') {
        const last = this.god.talks.filter((t) => t.id === id && t.t >= (r.came ?? 0)).slice(-1)[0];
        const busy = !!g.godView?._speakingTo?.has?.(id) || (g.godView?.card?.e?.id === id && g.godView.typingInCard?.());
        if (!busy && (last ? this.now - last.t > LEAVE_AFTER : this.now > r.waitUntil)) this.letGo(e);
      }
    }
  }

  // Back to their day: the talk is over, nobody spoke, or the god let them go. They do not turn
  // round to pray at the same stones (that kept them there for hours).
  letGo(e) {
    const r = this.of(e.id);
    if (r && (r.answer === 'waiting' || r.answer === 'coming')) r.answer = 'done';
    const f = this.god.faith.peek(e.id);
    if (f) {
      f.stayUntil = 0;
      f.freeUntil = this.now + this.hours(FREE_HOURS);
    }
    if (e.r) e.r.key = null;
    this.game.bus?.emit('god_call', { id: e.id, how: r?.how || null, answer: 'done', why: null });
    return true;
  }

  serialize() {
    return [...this.list].map(([id, r]) => ({ id, ...r }));
  }

  deserialize(d) {
    this.list.clear();
    for (const r of Array.isArray(d) ? d : []) {
      if (!r?.id) continue;
      const e = this.game.entities?.get?.(r.id);
      if (e && isMinor(this.game, e)) continue;
      const { id, ...rest } = r;
      if (!['dream', 'coming', 'waiting', 'refused', 'done', 'missed'].includes(rest.answer)) continue;
      this.list.set(id, { ...rest, at: Number(rest.at) || 0, until: Number(rest.until) || 0, waitUntil: Number(rest.waitUntil) || 0 });
    }
  }
}
