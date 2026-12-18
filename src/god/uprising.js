// The temple destroyed, and the god with no shrine (god game, step 5; DESIGN §47.4). The
// author: "the village destroys the temple … I'll be a god with no shrine, that's cool."
//
// When enough of the village believes the warnings (they know one and fear the god), a leader
// (Aveline for the faithful of the Hearth, Rowan for the watch, Alder for the Moot) decides,
// one evening, that the old stones must be broken and burned (Claude, one call in the band; the
// game's rule outside it). They gather at the chapel with torches (a warning in the god's HUD),
// walk up the Crown path, and break and burn the stones. Followers the god calls may stand in
// their way, and its power (signs within reach: a bolt, a statue, crows, the light, a wind; words
// at the stones to someone in the crowd) can shake their nerve. If the crowd's nerve breaks they
// go home; if the stones fall, the god lives on as A GOD WITH NO SHRINE: weaker (its level held
// at SHRINELESS_LEVEL, its pool at SHRINELESS_POOL), no pilgrims, no words at the stones, no
// signs, dreams only; until it wins back a place to be worshipped:
//   - a new altar a follower raises (by their own devotion, or a dream that asks it), by their
//     own door: `altar`;
//   - a statue it claims (the green's or the chapel's), for might, with a follower to kneel:
//     `claimStatue`;
//   - the old stones raised again by its followers' work: `askRaise`.
//
//   check()             the evening's question (tests may call it)
//   active()            the burning in hand, or null
//   seatPoint()         where the god is worshipped now (the stones, an altar, a statue), or null
//   claimStatue(st)     -> { ok, reason }
//   askRaise()          -> { ok, reason }
//   onWords(e, text)    words at the stones to someone in the crowd
//
// Bus: god_burning { phase, n, leader }, god_shrine_fell, god_seat { kind }.

import { COMPANION_ID, DAY_SECONDS, TILE } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { Entity } from '../entities/entity.js';
import { backstoryOf, bentOf } from './backstories.js';
import { shortName } from './names.js';
import { askChoice } from './hunts.js';
import { tone } from './talk.js';
import { pronoun } from '../ai/village_life/errands_data.js';
import { SHRINELESS_LEVEL } from './levels.js';

export { SHRINELESS_LEVEL };

export const GATHER_RATIO = 0.5; // of the grown village believing the warnings
export const GATHER_FEAR = 30; // the believers' average fear
export const BURN_AT = 1.05; // ratio + fear/100 at which the leader decides offline
export const CLAUDE_BAND = Object.freeze([0.85, 1.25]);
export const GATHER_SECONDS = 50; // world seconds at the chapel before they march
export const BURN_RATE = 0.9; // the stones' hold lost a second for each burner there
export const BURN_MAX = 120; // world seconds of burning before they tire and go home
export const BREAK_AT = 30; // the crowd's nerve under which it breaks
export const REST_DAYS = 2; // days after one burning before another can gather
export const SHRINELESS_POOL = 45;
export const STATUE_COST = 20;
export const RAISE_RATE = 0.25; // a second, for each follower working at the stones
export const NERVE = Object.freeze({ bolt: 35, shrine_light: 25, statue_move: 15, statue_turn: 12, crows: 12, wind: 6, candles: 5 });
export const LEADERS = Object.freeze(['aveline', 'rowan', 'alder']);

const Hr = DAY_SECONDS / 24;

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
const standing = (e) => !!e && !e.dead && !e.removed && !e.downed && e.state !== 'downed';
function sayOver(e, text, kind = 'say') {
  if (!text || !e) return;
  safe(() => (typeof e.say === 'function' ? e.say(text, { kind }) : e.behavior?.say?.(text, { force: true, kind })));
}

// A new altar a follower raised: a flat stone, a candle, a scrap of cloth.
export class Altar extends Entity {
  constructor(game, x, y, by) {
    super(game, { id: 'god_altar', x, y, solid: false, radius: 6 });
    this.type = 'altar';
    this.by = by;
    this.name = 'A new altar';
  }
  get sortY() {
    return this.y;
  }
  update(dt) {
    this.age += dt;
  }
  hit(x, y) {
    return Math.abs(x - this.x) <= 9 && y >= this.y - 14 && y <= this.y + 4;
  }
  draw(ctx, ox, oy, time) {
    const x = Math.round(this.x - ox);
    const y = Math.round(this.y - oy);
    ctx.fillStyle = '#6c6f68';
    ctx.fillRect(x - 6, y - 6, 12, 6);
    ctx.fillStyle = '#8c8f87';
    ctx.fillRect(x - 6, y - 6, 12, 1);
    ctx.fillStyle = '#7a3b48';
    ctx.fillRect(x - 3, y - 7, 6, 1);
    ctx.fillStyle = '#efe6c8';
    ctx.fillRect(x - 1, y - 11, 2, 4);
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin((time || 0) * 6);
    ctx.fillStyle = '#ffcf6a';
    ctx.fillRect(x - 1, y - 13, 2, 2);
    ctx.globalAlpha = 1;
  }
  getLight() {
    return { x: this.x, y: this.y - 12, r: 22, color: '#ffcf8a', intensity: 0.35, flicker: 0.2, glow: 0.6 };
  }
}

export class Uprising {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.burn = null; // { n, phase, leader, crowd, stones, nerve, t, left, by, … }
    this.history = []; // { n, day, outcome, leader }
    this.n = 0;
    this.lastDay = -99;
    this.checkedDay = null;
    this.raise = null; // { progress, since } while the followers raise the old stones
    this.altarPlan = null; // { id, day, from, to }
    this.rand = () => Math.random();
    this._t = 0;
    this._listening = false;
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }
  get today() {
    return this.game.clock?.day ?? 1;
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    this.game.bus?.on('god_sign', (p) => safe(() => this.onSign(p)));
  }

  can(e) {
    return !!e && !e.removed && !e.dead && !e.presence && (!!e.profile || e.id === COMPANION_ID) && this.god.faith.can(e) && !isMinor(this.game, e); // fix round 1: Lyra too
  }

  active() {
    return this.burn && !this.burn.done ? this.burn : null;
  }

  // ---------------------------------------------------------------- the seat

  seatPoint() {
    const G = this.god;
    if (G.seat?.kind === 'altar' || G.seat?.kind === 'statue') return { x: G.seat.x, y: G.seat.y };
    if (G.shrineless || G.shrine?.broken) return null;
    return G.shrine ? { x: G.shrine.x, y: G.shrine.y } : null;
  }

  seatPlace() {
    const G = this.god;
    if (G.seat?.kind === 'altar' || G.seat?.kind === 'statue') return 'god_seat';
    return G.shrineless ? null : 'old_shrine';
  }

  // ---------------------------------------------------------------- the evening's question

  check() {
    const G = this.god;
    if (this.active() || G.shrineless || G.shrine?.broken || !G.shrine || G.ended) return null;
    if (this.today - this.lastDay < REST_DAYS) return null;
    const W = G.warnings;
    if (!W || W.foundCount() < 1) return null;
    const b = W.villageBelief();
    const believers = this.crowdIds();
    // Fix round 2, item 5: the village burns the stones only for what it knows the god did.
    if (G.regard && believers.filter((id) => G.regard.knows(id) > 0).length < Math.max(2, believers.length / 2)) return null;
    if (b.ratio < GATHER_RATIO || !believers.length) return null;
    const fear = believers.reduce((s, id) => s + (G.faith.peek(id)?.fear || 0), 0) / believers.length;
    if (fear < GATHER_FEAR) return null;
    const score = Math.round((b.ratio + fear / 100) * 100) / 100;
    const leader = LEADERS.map((id) => this.game.entities.get(id)).find((e) => e && believers.includes(e.id)) || this.game.entities.get(believers.slice().sort((a, b2) => (G.faith.peek(b2)?.fear || 0) - (G.faith.peek(a)?.fear || 0))[0]);
    if (!leader) return null;
    const offline = score >= BURN_AT;
    const fixed = score < CLAUDE_BAND[0] || score > CLAUDE_BAND[1];
    const res = { score, leader: leader.id, ratio: b.ratio, fear };
    if (fixed || !this.game.brain?.providers?.current?.()) {
      if (offline) this.gather(leader, 'offline');
      res.decided = offline ? 'burn' : 'wait';
      return res;
    }
    const bs = backstoryOf(leader.id);
    const task = `${Math.round(b.ratio * 100)}% of the grown people of Hearthvale now believe the old warnings: that the power under the stones in Whisperwood takes the people it fills. Fear is high (${Math.round(fear)} of 100). ${bs ? `About you: ${bs.line}` : ''} As one the village listens to, do you call them to go up tonight with torches and break and burn the old stones ("burn"), or wait ("wait")?`;
    res.decided = 'asking';
    askChoice(G, leader, { task, choices: ['burn', 'wait'] }).then((r) => {
      const go = r ? r.choice === 'burn' : offline;
      if (go && !this.active() && !G.shrineless) this.gather(leader, r ? 'claude' : 'offline', r);
    }, () => offline && this.gather(leader, 'offline'));
    return res;
  }

  // Who would go: grown people who believe the warnings (never a child, never Lyra: she lives for
  // herself), not on a hunt, not plotting their own way to the stones.
  crowdIds() {
    const W = this.god.warnings;
    return this.god.people().filter((e) => this.can(e) && W?.believes?.(e) && !this.god.hunts?.huntOf?.(e) && !this.god.betrayal?.plotOf?.(e)).map((e) => e.id);
  }

  gather(leader, by, r = null) {
    if (this.active()) return this.burn;
    const crowd = [leader.id, ...this.crowdIds().filter((id) => id !== leader.id)].slice(0, 9);
    this.burn = { n: ++this.n, phase: 'gather', leader: leader.id, crowd, left: [], stones: 100, nerve: 100, t: 0, at: this.now, by, day: this.today, done: false, outcome: null };
    this.lastDay = this.today;
    sayOver(leader, r?.say || 'Bring torches. We end it tonight, before it takes anyone else.', 'shout');
    if (r?.thought) this.burn.thought = r.thought;
    this.note(`The village is gathering at the chapel with torches: ${crowd.length} of them, ${shortName(leader)} at their head. They mean to break and burn your stones.`, 'warn');
    this.game.bus?.emit('god_burning', { phase: 'gather', n: crowd.length, leader: leader.id });
    return this.burn;
  }

  entryFor(npc, base, hour) {
    void base;
    void hour;
    const B = this.active();
    const G = this.god;
    // A follower raising a new altar by their door (before any raising: tester, step 5).
    const A = this.altarPlan;
    if (A && A.id === npc.id && A.day === this.today && hour >= A.from && hour < A.to && !A.done) return { activity: 'hunt', at: npc.profile?.home, spot: { x: A.x, y: A.y + 10 }, face: { x: A.x, y: A.y }, vl: 'god-altar', doing: 'raising a new altar by the door' };
    // Raising the old stones again: followers work there by day.
    if (this.raise && G.shrineless && hour >= 9 && hour < 17 && this.raiser(npc)) {
      const s = G.shrine;
      const i = this.raisers().indexOf(npc.id);
      return { activity: 'hunt', at: npc.profile?.home, spot: { x: s.x - 20 + i * 12, y: s.y + 14 }, face: { x: s.x, y: s.y }, vl: 'god-raise', doing: 'raising the old stones again' };
    }
    if (!B || !B.crowd.includes(npc.id) || B.left.includes(npc.id)) return null;
    if (B.phase === 'gather') return { activity: 'visit', at: 'chapel', vl: `god-burn-gather-${B.n}`, doing: 'gathering at the chapel with a torch' };
    if (B.phase === 'march' || B.phase === 'burn') {
      const s = G.shrine;
      const i = B.crowd.indexOf(npc.id);
      const ang = (i / Math.max(1, B.crowd.length)) * Math.PI * 2;
      return { activity: 'hunt', at: npc.profile?.home, spot: { x: s.x + Math.cos(ang) * 40, y: s.y + 6 + Math.sin(ang) * 22 }, face: { x: s.x, y: s.y }, vl: `god-burn-${B.n}`, doing: B.phase === 'burn' ? 'breaking and burning the old stones' : 'marching up the Crown path with a torch' };
    }
    return null;
  }

  update(dt) {
    this._t += dt;
    if (this._t < 0.5) return;
    const step = this._t;
    this._t = 0;
    const c = this.game.clock;
    const hour = c?.hour ?? 12;
    if (hour >= 17 && hour < 21 && this.checkedDay !== this.today) {
      this.checkedDay = this.today;
      safe(() => this.check());
    }
    if (hour >= 7 && hour < 9 && this.altarDay !== this.today) {
      this.altarDay = this.today;
      safe(() => this.maybeAltar());
    }
    const B = this.active();
    if (B) safe(() => this.tick(B, step));
    if (this.raise) safe(() => this.raiseTick(step));
    const A = this.altarPlan;
    if (A && !A.done && A.day === this.today && hour >= A.from + 1.5) {
      const e = this.game.entities.get(A.id);
      if (e && standing(e) && Math.hypot(e.x - A.x, e.y - A.y) < 60) this.altarDone(e);
    }
    // The fallen stones smoulder a while.
    const s = this.god.shrine;
    if (s?.burnT > 0) {
      s.burnT = Math.max(0, s.burnT - step);
      safe(() => this.game.particles?.emit?.('ember', s.x + (this.rand() - 0.5) * 30, s.y - 6, { count: 2 }));
    }
  }

  tick(B, dt) {
    const G = this.god;
    const s = G.shrine;
    B.t += dt;
    const crowd = B.crowd.map((id) => this.game.entities.get(id)).filter((e) => e && standing(e) && !B.left.includes(e.id));
    if (!crowd.length) return this.broke(B, 'gone');
    if (B.phase === 'gather' && B.t >= GATHER_SECONDS) {
      B.phase = 'march';
      B.t = 0;
      sayOver(this.game.entities.get(B.leader), 'Up the Crown path. Stay together.', 'shout');
      this.game.bus?.emit('god_burning', { phase: 'march', n: crowd.length, leader: B.leader });
    }
    if (B.phase === 'march') {
      const there = crowd.filter((e) => Math.hypot(e.x - s.x, e.y - s.y) <= 110);
      if (there.length >= Math.ceil(crowd.length / 2) || (there.length && B.t > DAY_SECONDS / 12)) {
        B.phase = 'burn';
        B.t = 0;
        this.note('They are at your stones with hammers and fire.', 'warn');
        this.game.bus?.emit('god_burning', { phase: 'burn', n: crowd.length, leader: B.leader });
        for (const e of there) safe(() => G.warnings?.atStones?.(e, 0.15));
      } else if (B.t > DAY_SECONDS / 3) return this.broke(B, 'lost');
    }
    if (B.phase === 'burn') {
      const there = crowd.filter((e) => Math.hypot(e.x - s.x, e.y - s.y) <= 110);
      const defs = (G.betrayal?.defendersNear?.(s.x, s.y, 130) || []).filter((d) => !B.crowd.includes(d.id));
      const held = Math.max(0.2, 1 - 0.15 * defs.length);
      B.stones = Math.max(0, B.stones - BURN_RATE * there.length * held * dt);
      B.nerve -= 1.5 * defs.length * dt;
      B.defenders = defs.map((d) => d.id);
      if (there.length) {
        s.burnT = Math.max(s.burnT || 0, 2); // the stones burn while they are at them
        safe(() => this.game.particles?.emit?.('ember', s.x + (this.rand() - 0.5) * 34, s.y - 8, { count: 3 }));
        safe(() => this.game.particles?.emit?.('smoke', s.x + (this.rand() - 0.5) * 20, s.y - 14, { count: 1 }));
      }
      if ((B.t % 5) < dt) {
        const e = there[Math.floor(this.rand() * there.length)];
        if (e) sayOver(e, ['Break it!', 'Burn it all!', 'For the Hearth!', 'Nobody else gets taken!'][Math.floor(this.rand() * 4)], 'shout');
        const d = defs[0];
        if (d) sayOver(d, 'Stop! Go home! It has done you no harm!', 'shout');
      }
      if (B.stones <= 0) return this.fell(B);
      if (B.nerve <= BREAK_AT) return this.broke(B, 'nerve');
      if (B.t >= BURN_MAX) return this.broke(B, 'tired');
    }
  }

  onSign(sig) {
    const B = this.active();
    if (!B || !sig || B.phase === 'gather') return;
    const s = this.god.shrine;
    const x = Number.isFinite(sig.x) ? sig.x : s?.x;
    const y = Number.isFinite(sig.y) ? sig.y : s?.y;
    if (!s || Math.hypot(x - s.x, y - s.y) > 260) return;
    const n = NERVE[sig.sign] || 0;
    if (!n) return;
    B.nerve -= n;
    B.signs = (B.signs || 0) + 1;
    for (const id of B.crowd) {
      const e = this.game.entities.get(id);
      if (e && standing(e) && !B.left.includes(id)) this.god.faith.addFear(e, n / 5);
    }
  }

  // Words at the stones to someone in the crowd: kind words may send them home; threats harden.
  onWords(e, text) {
    const B = this.active();
    if (!B || !B.crowd.includes(e?.id) || B.left.includes(e.id)) return null;
    const k = tone(text).kind;
    if (k > 0) {
      const p = 0.35 + 0.3 * bentOf(e.id, 'devout') - 0.2 * bentOf(e.id, 'proud');
      B.nerve -= 8;
      if (this.rand() < p) {
        B.left.push(e.id);
        sayOver(e, 'I… I cannot do this. I am going home.', 'say');
        return 'left';
      }
      return 'shaken';
    }
    if (k < 0) {
      B.nerve += 5;
      this.god.faith.addFear(e, 6);
      return 'hardened';
    }
    return null;
  }

  broke(B, why) {
    B.done = true;
    B.outcome = why === 'nerve' ? 'broke' : why;
    this.history.push({ n: B.n, day: this.today, outcome: B.outcome, leader: B.leader });
    for (const id of B.crowd) {
      const e = this.game.entities.get(id);
      if (e && why === 'nerve') this.god.faith.addFear(e, 5);
    }
    this.note(why === 'nerve' ? 'The crowd lost its nerve at your stones and went home. The stones still stand.' : why === 'tired' ? 'They broke what they could and went home tired. The stones still stand.' : 'The crowd never came to your stones.', 'good');
    safe(() => this.god.gossip?.('god_burn_failed', B.leader, { witnesses: B.crowd.slice(0, 6) }));
    this.game.bus?.emit('god_burning', { phase: 'over', outcome: B.outcome });
  }

  fell(B) {
    const G = this.god;
    B.done = true;
    B.outcome = 'fell';
    this.history.push({ n: B.n, day: this.today, outcome: 'fell', leader: B.leader });
    G.shrineless = true;
    G.seat = null;
    // Weaker: might held to the lower cap; what lay on the stones burned with them.
    G.levels.might = Math.min(G.levels.might, G.levels.mightCap());
    for (const o of G.offerings?.waiting?.() || []) o.status = 'kept';
    if (G.shrine) {
      G.shrine.broken = true;
      G.shrine.burnT = 60;
    }
    G.recountPool?.();
    for (const id of B.crowd) {
      const e = this.game.entities.get(id);
      if (!e) continue;
      G.faith.addFear(e, -15);
      G.faith.add(e, -10, 'burned');
    }
    for (const id of G.faith.followers()) {
      if (B.crowd.includes(id)) continue;
      const e = this.game.entities.get(id);
      if (!e) continue;
      G.faith.add(e, -5, 'burned');
      G.minds?.think?.(e, { kind: 'burned', feeling: 'loss', offline: { thought: 'They broke the stones and burned the clearing. Is it still there? Does it still hear me?', say: 'They burned it. They burned it.' }, quiet: true });
    }
    G.log.push({ t: this.now, day: this.today, id: null, text: 'They broke your stones and burned the clearing. You live on with no shrine: weaker, unheard at the stones, with dreams only, until you win back a place to be worshipped.', kind: 'burned' });
    safe(() => this.game.ui?.toast?.('Your stones are broken and burned. You are a god with no shrine.', 'warn'));
    safe(() => this.game.camera?.shake?.(5, 0.6));
    safe(() => G.gossip?.('god_shrine_burned', B.leader, { witnesses: B.crowd.slice(0, 8) }));
    this.game.bus?.emit('god_shrine_fell', { leader: B.leader, n: B.crowd.length });
    this.game.bus?.emit('god_burning', { phase: 'over', outcome: 'fell' });
  }

  // ---------------------------------------------------------------- winning back a place

  // A follower who loves it enough raises a new altar by their own door (more readily when a
  // dream asked it). One a day at most; never a child, never Lyra (she lives for herself).
  devoutFollower() {
    const G = this.god;
    return G.faith.followers().map((id) => this.game.entities.get(id)).filter((e) => e && this.can(e) && standing(e) && (G.faith.peek(e.id)?.faith || 0) >= 55 && !G.warnings?.believes?.(e) && !G.betrayal?.plotOf?.(e) && !G.betrayal?.allyOf?.(e) && !G.hunts?.huntOf?.(e)).sort((a, b) => (G.faith.peek(b.id)?.faith || 0) + 30 * bentOf(b.id, 'devout') - (G.faith.peek(a.id)?.faith || 0) - 30 * bentOf(a.id, 'devout'))[0] || null;
  }

  maybeAltar(force = false) {
    const G = this.god;
    if (!G.shrineless || this.altarPlan?.day === this.today) return null;
    const e = this.altarAsked && this.game.entities.get(this.altarAsked);
    const who = e && this.can(e) && G.faith.peek(e.id)?.stance === 'follower' ? e : this.devoutFollower();
    if (!who) return null;
    const p = (this.altarAsked === who.id ? 0.8 : 0.3) + 0.2 * bentOf(who.id, 'devout');
    if (!force && this.rand() >= p) return null;
    this.altarAsked = null;
    const spot = this.altarSpot(who);
    this.altarPlan = { id: who.id, day: this.today, from: 10, to: 13, x: spot.x, y: spot.y, done: false };
    return this.altarPlan;
  }

  // A dream that asks for an altar, a place, the stones raised.
  onDream(e, text) {
    if (!this.god.shrineless || !e) return false;
    if (!/\b(altar|raise|build|place for me|a place|shrine|stones?)\b/i.test(String(text))) return false;
    this.altarAsked = e.id;
    return true;
  }

  altarSpot(e) {
    const g = this.game;
    const home = e.profile?.home && (g.map?.buildings || []).find((b) => b.id === e.profile.home);
    const d = home?.doorTiles?.[0];
    const tx0 = d ? d.tx : Math.floor(e.x / TILE);
    const ty0 = d ? d.ty + 2 : Math.floor(e.y / TILE);
    for (let r = 0; r < 5; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = tx0 + 1 + dx;
          const ty = ty0 + dy;
          const bad = safe(() => (g.map?.inBounds && !g.map.inBounds(tx, ty)) || g.map?.isWater?.(tx, ty) || g.map?.buildingAt?.(tx, ty) || g.isBlockedTile?.(tx, ty, null), false);
          if (!bad) return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE - 2 };
        }
      }
    }
    return { x: tx0 * TILE, y: ty0 * TILE };
  }

  altarDone(e) {
    const A = this.altarPlan;
    A.done = true;
    const g = this.game;
    let alt = g.entities.get('god_altar');
    if (alt) {
      alt.x = A.x;
      alt.y = A.y;
      alt.by = e.id;
    } else alt = safe(() => g.entities.add(new Altar(g, A.x, A.y, e.id)));
    this.setSeat({ kind: 'altar', x: A.x, y: A.y, by: e.id }, `${shortName(e)} raised a new altar for you by ${pronoun(e.id, 'his')} door. You have a place to be worshipped again.`);
    sayOver(e, 'There. A place for you, here, where I can keep it.', 'say');
    return alt;
  }

  // A statue the god claims as its seat (the green's or the chapel's), for might.
  claimStatue(st) {
    const G = this.god;
    if (!G.shrineless) return { ok: false, reason: 'has_place' };
    if (!st || st.type !== 'statue' || String(st.key).startsWith('shrine')) return { ok: false, reason: 'statue' };
    if (!G.faith.followers().length) return { ok: false, reason: 'no_followers' };
    if (!G.levels.canSpend(STATUE_COST)) return { ok: false, reason: 'might', need: STATUE_COST };
    G.levels.spend(STATUE_COST);
    this.setSeat({ kind: 'statue', key: st.key, x: st.x, y: st.y }, `You took ${st.name.replace(/^The /, 'the ')} for your seat. Your people can pray to you there.`);
    st.claimed = true;
    return { ok: true };
  }

  setSeat(seat, text) {
    const G = this.god;
    G.seat = seat;
    G.shrineless = false;
    const g = this.game;
    safe(() => {
      const L = g.locations;
      const tx = Math.floor(seat.x / TILE);
      const ty = Math.floor(seat.y / TILE);
      const had = L.get('god_seat');
      const loc = { id: 'god_seat', name: seat.kind === 'altar' ? 'The new altar' : 'The claimed statue', kind: 'area', bounds: { x: tx - 2, y: ty - 2, w: 5, h: 4 }, center: { x: seat.x, y: seat.y + 8 }, description: 'Where the god under the stones is worshipped now.', aliases: ['new altar', 'the altar'], parent: null };
      if (had) Object.assign(had, loc);
      else L.add(loc);
    });
    G.recountPool?.();
    if (!text) return; // a save's seat set again on load: no news
    G.log.push({ t: this.now, day: this.today, id: seat.by || null, text, kind: 'seat' });
    safe(() => this.game.ui?.toast?.(text, 'good'));
    this.game.bus?.emit('god_seat', { kind: seat.kind });
  }

  // The old stones raised again: followers work at them by day.
  askRaise() {
    const G = this.god;
    if (!G.shrine?.broken) return { ok: false, reason: 'standing' };
    if (this.raise) return { ok: false, reason: 'already' };
    if (!this.raisers().length) return { ok: false, reason: 'no_followers' };
    this.raise = { progress: 0, since: this.today };
    G.log.push({ t: this.now, day: this.today, id: null, text: 'You asked your people to raise the old stones again.', kind: 'seat' });
    return { ok: true };
  }

  raiser(e) {
    const G = this.god;
    return this.can(e) && G.faith.peek(e.id)?.stance === 'follower' && (G.faith.peek(e.id)?.faith || 0) >= 45 && !G.warnings?.believes?.(e) && !G.hunts?.huntOf?.(e) && !G.betrayal?.plotOf?.(e);
  }

  raisers() {
    return this.god.faith.followers().filter((id) => this.raiser(this.game.entities.get(id)));
  }

  raiseTick(dt) {
    const G = this.god;
    const s = G.shrine;
    if (!s?.broken) {
      this.raise = null;
      return;
    }
    const n = this.raisers().map((id) => this.game.entities.get(id)).filter((e) => e && standing(e) && e.state !== 'sleep' && Math.hypot(e.x - s.x, e.y - s.y) <= 70).length;
    this.raise.progress = Math.min(100, this.raise.progress + RAISE_RATE * n * dt);
    if (this.raise.progress >= 100) {
      s.broken = false;
      s.burnT = 0;
      this.raise = null;
      G.seat = null;
      G.shrineless = false;
      G.recountPool?.();
      const text = 'Your people raised the old stones again. You have your shrine back.';
      G.log.push({ t: this.now, day: this.today, id: null, text, kind: 'seat' });
      safe(() => this.game.ui?.toast?.(text, 'good'));
      this.game.bus?.emit('god_seat', { kind: 'shrine' });
    }
  }

  note(text, kind = 'info') {
    this.god.log.push({ t: this.now, day: this.today, id: null, text, kind: 'burning' });
    if (this.god.log.length > 60) this.god.log.shift();
    safe(() => this.game.ui?.toast?.(text, kind));
  }

  serialize() {
    const B = this.burn;
    return { burn: B ? { ...B } : null, history: this.history.slice(-10), n: this.n, lastDay: this.lastDay, checkedDay: this.checkedDay, raise: this.raise, altarPlan: this.altarPlan, altarAsked: this.altarAsked || null };
  }

  deserialize(d) {
    if (!d || typeof d !== 'object') return;
    const grown = (id) => {
      const e = this.game.entities?.get?.(id);
      return typeof id === 'string' && !(e && isMinor(this.game, e));
    };
    const B = d.burn;
    // A burning saved mid-way is over (the crowd went home in the night), and the god is told.
    this.burn = B && !B.done ? null : B ? { ...B, crowd: (B.crowd || []).filter(grown) } : null;
    this.history = Array.isArray(d.history) ? d.history.slice(-10) : [];
    if (B && !B.done) {
      this.history.push({ n: B.n, day: B.day, outcome: 'went_home', leader: B.leader });
      this.god.log?.push({ t: this.now, day: this.today, id: null, text: 'The crowd that came for your stones went home in the night. They may come again.', kind: 'burning' });
    }
    this.n = Number(d.n) || 0;
    this.lastDay = Number.isFinite(d.lastDay) ? d.lastDay : -99;
    if (B && !B.done) this.lastDay = this.today;
    this.checkedDay = Number.isFinite(d.checkedDay) ? d.checkedDay : null;
    this.raise = d.raise && Number.isFinite(d.raise.progress) ? { progress: Math.max(0, Math.min(99, d.raise.progress)), since: d.raise.since } : null;
    this.altarPlan = d.altarPlan && grown(d.altarPlan.id) ? { ...d.altarPlan } : null;
    this.altarAsked = grown(d.altarAsked) ? d.altarAsked : null;
  }
}

void Hr;
