// The god game (step 1; DESIGN §43). `game.god`.
//
// The player is no longer a body. They are an old, forgotten power waking under a ruined
// shrine in Whisperwood (docs/LORE.md §10), who looks down on the land and acts only through
// the people it empowers. This module holds the god's state and its rules:
//
//   active                    true in a god game (a new game; an old save stays the stranger's)
//   pool                      how much power the god has to give, in percent of one whole power
//   given()                   how much of it is out in people now
//   gifts                     Map person id -> { power, share, since }
//   canEmpower(e)             -> { ok, reason }: an adult person, alive, here (never a child)
//   give(e, powerId, share)   -> { ok, reason }: a new gift, or the same power raised or lowered
//   take(e, toShare = 0)      -> { ok, reason }: take back part (down to a smaller share) or all
//   giftOf(e)                 the gift a person holds, or null
//   speed / paused            the world's pace: x1, x2, x4, or paused (stepsPerFrame)
//   begin({ loaded })         the presence takes its seat; Lyra lives her own life
//   update(dt)                one world step: gifts at work, the night's raids
//   serialize() / deserialize(d)
//
// The god's presence: game.player still exists (hundreds of systems read it), but in a god
// game it is no body at all. It sits at the shrine, hidden, never drawn, never harmed, never a
// target, never anyone's companion, and does nothing (presence.js). What the world needs a
// point of view for (which creatures sleep, who may be moved off-screen, where things spawn)
// follows the god's eye instead (focus.js).

import { bringInSpouses } from './spouses.js';
import { scrubLyra } from './stranger_only.js';
import { powerOf, POOL_START, isShare, fits, bodyEffect, clearCustomPowers } from './powers.js';
import { shortName } from './names.js';
import { COMPANION_ID } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { GodCamera } from './god_camera.js';
import { makePresence } from './presence.js';
import { placeShrine } from './shrine.js';
import { GiftUse } from './use.js';
import { Raids } from './raids.js';
import { react } from './reactions.js';
import { Faith } from './faith.js';
import { Dreams } from './dreams.js';
import { atShrine, prayerFor } from './talk.js';
import { installGodGossip, credit } from './gossip.js';
import { Levels, RENOWN, MIGHT, levelInfo } from './levels.js';
import { Signs, SignFx, DeadWell } from './signs.js';
import { Offerings } from './offerings.js';
import { Miracles } from './miracles.js';
import { Minds } from './minds.js';
import { placeStatues } from './statues.js';
import { TILE } from '../core/constants.js';
import { Hunts } from './hunts.js';
import { RaidChat } from './raid_chat.js';
import { Warnings } from './warnings.js';
import { Betrayal } from './betrayal.js';
import { Uprising, SHRINELESS_POOL, Altar } from './uprising.js';
import { Possession } from './possession.js';
import { Households } from './households.js';
import { Economy } from './economy.js';
import { GreatOnes } from './great.js';
import { Spread } from './spread.js';
import { Prowess } from './prowess.js';
import { Drops } from './drops.js';
import { Chatter } from './chatter.js';
import { Converse } from './converse.js';
import { Births } from './births.js';
import { Building } from './building.js';
import { Growth } from './growth.js';
import { Calls } from './calls.js';
import { Regard } from './regard.js';
import { Seekers } from './seekers.js';
import { Servant } from './servant.js';

export const SPEEDS = Object.freeze([1, 2, 4]);

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export { shortName } from './names.js';

export function isPerson(e) {
  return !!e && e.type === 'actor' && (e.id === COMPANION_ID || !!e.profile) && !e.species && !e.boss && !e.presence;
}

export class God {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.pool = POOL_START;
    this.gifts = new Map();
    // Fix round 1 (item 7, §51.7): a person may hold several gifts. `gifts` keeps the first (the
    // one every older system reads through giftOf); `extra` the others; giftsOf(e) all of them.
    this.extra = new Map(); // id -> [{ power, share, since }]
    this.speed = 1;
    this.paused = false;
    this.log = []; // what happened with gifts: { t, day, id, text, kind }
    this.thoughts = new Map(); // person id -> the last thing they thought about a gift
    this.cam = new GodCamera(game);
    this.use = new GiftUse(this);
    this.raids = new Raids(this);
    this.shrine = null;
    this.openingSeen = false;
    // Step 2 (DESIGN §44): faith and followers, dreams, words and prayers at the shrine.
    this.basePool = POOL_START;
    this.faith = new Faith(this);
    this.dreams = new Dreams(this);
    this.talks = []; // { id, from: 'god'|'them', text, thought?, by?, t }
    this.prayers = []; // { id, text, day, t }
    this._t = 0;
    // Step 3 (DESIGN §45): levels of power, statues and signs, offerings and asks, miracles,
    // and the budgeted minds that think about them.
    clearCustomPowers(); // a new god has made nothing of its own yet
    this.levels = new Levels(this);
    this.signs = new Signs(this);
    this.offerings = new Offerings(this);
    this.miracles = new Miracles(this);
    this.minds = new Minds(this);
    this.statues = [];
    this.well = null;
    this._statueState = null;
    // Step 4 (DESIGN §46): followers hunt the great ones; vessels; talking to the bosses.
    this.hunts = new Hunts(this);
    // Fix round 1 (item 22): no talk with the great ones; a group chat with a raid instead.
    this.raidChat = new RaidChat(this);
    // Step 5 (DESIGN §47): the hidden warnings, betrayal, the temple destroyed.
    this.warnings = new Warnings(this);
    this.betrayal = new Betrayal(this);
    this.uprising = new Uprising(this);
    this.shrineless = false; // the stones broken and burned, and no other place won back yet
    this.seat = null; // { kind: 'altar'|'statue', x, y, by?, key? } where it is worshipped instead
    this.ended = null; // { by, how, day } once a betrayer has killed it: the game is over
    // Step 6 (DESIGN §48): taking a full vessel's body, living as them, or being cast out.
    this.possession = new Possession(this);
    // Step 7 (DESIGN §49): houses and households, families and their threads, the bond network.
    this.households = new Households(this);
    // Step 8 (DESIGN §50): jobs as real tasks, the mind when a step fails, the village economy.
    this.economy = new Economy(this);
    // Fix round 1 (DESIGN §51): the great ones live in their own ground; people have levels.
    this.great = new GreatOnes(this);
    this.memory = new Map(); // id -> [{ text, day, kind }]: what they keep in mind (Claude's briefs read it)
    this.prowess = new Prowess(this);
    this.chatter = new Chatter(this); // fix round 1 (item 3): the village talks where the god can see
    this.convo = new Converse(this); // step 10 (DESIGN §53): real conversations, with outcomes, memory and groups
    this.drops = new Drops(this); // fix round 1 (item 9): what a fallen great one leaves for the village
    // Step 9 (DESIGN §52): births, building as chains of steps, the village growing.
    this.births = new Births(this);
    this.building = new Building(this);
    this.growth = new Growth(this);
    // Fix round 2 (DESIGN §55.1): the call to the stones.
    this.calls = new Calls(this);
    // Fix round 2, item 5 (§55.5): wrongs and kindnesses, and who knows of them; asks from trouble.
    this.regard = new Regard(this);
    // Fix round 4 (DESIGN §57.2): the few who set out to find out what the stones are.
    this.seekers = new Seekers(this);
    // Fix round 4 (DESIGN §57.4): the god's servant, its orders, and what the village does about them.
    this.servant = new Servant(this);
    this.spread = new Spread(this); // fix round 5: sent from the stones to tell people of it
  }

  // Step 6: the body the god lives in now (the stranger's controls in their skin), or null.
  get living() {
    return this.possession?.living || null;
  }

  powerOf(id) {
    return powerOf(id);
  }

  // Fix round 1 (item 14): what a person keeps in mind, in their own words (their reasons, what
  // they learned); every Claude brief about them reads it (memoryOf).
  remember(id, text, kind = 'mind') {
    if (!id || !text) return;
    const list = this.memory.get(id) || [];
    if (list.some((m) => m.text === text)) return;
    list.push({ text: String(text).slice(0, 220), day: this.game.clock?.day ?? 1, kind });
    if (list.length > 10) list.shift();
    this.memory.set(id, list);
  }

  memoryOf(id, n = 5) {
    return (this.memory.get(id) || []).slice(-n).map((m) => m.text);
  }

  // The pool: what the god woke with, and five more for each follower (step 2), to POOL_MAX.
  recountPool() {
    this.basePool = this.levels.info.pool; // step 3: the level sets what the god starts from
    // Step 5: a god with no shrine has a smaller pool (and its level is held: levels.js).
    // Fix round 1 (item 8): no cap but a god with no shrine's (the level sets the base and has no top).
    this.pool = this.shrineless ? Math.min(SHRINELESS_POOL, this.basePool + this.faith.poolBonus()) : this.basePool + this.faith.poolBonus();
    this.game.bus?.emit('god_pool', { pool: this.pool });
    return this.pool;
  }

  // Faith hears of what happens (once, at begin).
  _listen() {
    if (this._listening) return;
    this._listening = true;
    const g = this.game;
    installGodGossip(this); // the god in the village's talk (DESIGN §44.8)
    if (this._creditedLoaded) Object.assign(this._gossip.credited, this._creditedLoaded);
    g.bus?.on('god_told', (p) => {
      const to = g.entities.get(p?.to);
      if (to) this.faith.onTold(to);
    });
    g.bus?.on('god_gift_used', (p) => {
      const by = g.entities.get(p?.id);
      if (by) this.faith.onSeen(by.x, by.y, by);
      if (p?.target) this.levels.onDeed(p.id); // a deed of the god's people: renown
    });
    this.offerings.listen();
    this.miracles.listen();
    this.hunts.listen();
    this.regard.listen();
    this.servant.listen(); // fix round 4
    this.raids.listen?.();
    this.warnings.listen();
    this.betrayal.listen();
    this.uprising.listen();
    this.households.listen();
    this.economy.listen();
    this.prowess.listen();
    this.drops.listen();
    this.births.listen();
    this.building.listen();
    this.growth.listen();
  }

  // ---------------------------------------------------------------- start

  begin({ loaded = false } = {}) {
    const g = this.game;
    this.active = true;
    g.flags.god_game = true;
    this._listen();
    makePresence(g);
    this.shrine = placeShrine(g);
    this._placeStep3();
    this._placeStep5();
    // The presence sits where it woke.
    if (g.player && this.shrine) {
      g.player.x = this.shrine.x;
      g.player.y = this.shrine.y + 4;
    }
    // Nobody walks with a god. Lyra lives her own life and has never met you.
    safe(() => g.party?.release?.('god', { quiet: true }));
    const L = g.lyra;
    const au = L?.mind?.autonomy;
    if (au && au.companionship !== 'apart' && au.companionship !== 'gone') safe(() => au.setCompanionship('apart', 'She lives her own life in Hearthvale.', { apartReason: 'own_life', silent: true }));
    if (L?.behavior && ['explore', 'patrol', 'guard'].includes(L.behavior.directive?.type)) L.behavior.directive = { type: 'independent' }; // a villager's day
    safe(() => scrubLyra(g)); // fix round 4 (§57.3): she keeps nothing of the stranger's story
    g.camera.follow(null);
    for (const [id] of this.gifts) this._apply(g.entities.get(id));
    safe(() => this.hunts.afterBegin());
    safe(() => this.drops.afterBegin()); // fix round 1: what lies on the ground
    safe(() => this.prowess.afterBegin()); // fix round 1: levels (and what they carry) into bodies
    safe(() => this.great.install()); // fix round 1: the great ones roam their ground
    safe(() => this.economy.ensure()); // step 8: the woodcutter walks in the god's game
    safe(() => bringInSpouses(this)); // fix round 3: Nell Tolley walks the map (no child to one shown person)
    safe(() => this.households.afterBegin()); // step 7: everyone under a flame (an old save too)
    safe(() => this.building.afterBegin()); // step 9: the houses built in this game stand again (by position)
    safe(() => this.births.afterBegin()); // step 9: the babies and foundlings, at home
    safe(() => this.growth.afterBegin()); // step 9: the newcomers; the village's size
    safe(() => this.economy.afterBegin()); // step 8: the market seeded, today's work planned
    safe(() => this.seekers.choose()); // fix round 4: who sets out to find out what the stones are
    this.cam.start(loaded ? null : this.shrine);
    // Step 6: a save made in a body goes on in it; an attempt saved mid-pour is decided as it was.
    if (this.possession.living) safe(() => this.possession.wear());
    else if (this.possession.attempting) safe(() => this.possession.resolve());
    g.bus?.emit('god_begin', { loaded });
  }

  // Step 3: the statues, the dead well by the stones, and the layer that draws the signs.
  _placeStep3() {
    const g = this.game;
    try {
      this.statues = placeStatues(g);
      const st = this._statueState || {};
      for (const s of this.statues) {
        const k = st[s.key];
        if (!k) continue;
        s.face = Number.isInteger(k.face) && k.face >= 0 && k.face < 8 ? k.face : 0;
        const ox = Math.max(-2, Math.min(2, Math.round(Number(k.ox) || 0)));
        const oy = Math.max(-2, Math.min(2, Math.round(Number(k.oy) || 0)));
        s.off = { x: ox, y: oy };
        s.place();
      }
      if (this.shrine && !g.entities.get('god_well')) {
        const sx = Math.floor(this.shrine.x / TILE);
        const sy = Math.floor((this.shrine.y - 1) / TILE);
        let spot = { tx: sx + 5, ty: sy + 1 };
        for (const [dx, dy] of [[5, 1], [5, 0], [-5, 1], [4, 2], [-4, 2], [0, 3]]) {
          const tx = sx + dx;
          const ty = sy + dy;
          if (ty < 0 && !g.map?.isWater?.(tx, ty) && !g.isBlockedTile?.(tx, ty, null)) {
            spot = { tx, ty };
            break;
          }
        }
        this.well = g.entities.add(new DeadWell(g, spot.tx * TILE + TILE / 2, spot.ty * TILE + TILE - 2));
      } else this.well = g.entities.get('god_well') || this.well;
      if (!g.entities.get('god_signs_fx')) g.entities.add(new SignFx(g));
    } catch (err) {
      console.warn('[god] the statues could not be placed', err);
    }
  }

  // Step 5: the hidden things in the world; the stones as a save left them; a new altar.
  _placeStep5() {
    const g = this.game;
    safe(() => this.warnings.place());
    if (this.shrine && this._shrineBroken) {
      this.shrine.broken = true;
      this.shrineless = !this.seat;
    }
    if (this.seat?.kind === 'altar' && !g.entities.get('god_altar')) safe(() => g.entities.add(new Altar(g, this.seat.x, this.seat.y, this.seat.by)));
    if (this.seat) safe(() => this.uprising.setSeat(this.seat, ''));
    this.recountPool();
  }

  // A betrayer broke the stones with the god in them: the game is over (DESIGN §47.3).
  fall({ by = null, how = 'betrayal', allies = [] } = {}) {
    if (this.ended) return this.ended;
    const g = this.game;
    this.ended = { by, how, allies, day: g.clock?.day ?? 1, t: g.clock?.t ?? 0 };
    this.paused = true;
    const e = by && g.entities.get(by);
    const text = `${e ? shortName(e) : 'Someone'} broke the stones with you in them. The power you lent is theirs now. You are gone.`;
    this.log.push({ t: g.clock?.t ?? 0, day: g.clock?.day ?? 1, id: by, text, kind: 'fallen' });
    if (this.shrine) this.shrine.broken = true;
    safe(() => g.camera?.shake?.(8, 1));
    g.bus?.emit('god_fallen', { by, how });
    safe(() => g.save?.save?.('fallen'));
    return this.ended;
  }

  // Step 5: what takes a person somewhere for the god's story today (npc.currentEntry asks).
  entryFor5(npc, base, hour) {
    return safe(() => this.servant.entryFor(npc, base, hour), null) || safe(() => this.spread.entryFor(npc), null) || this.betrayal.entryFor(npc, base, hour) || this.betrayal.defendEntry(npc) || this.uprising.entryFor(npc, base, hour) || this.warnings.entryFor(npc, base, hour);
  }

  // Where the god is worshipped now: the stones, a new altar, a claimed statue; null with none.
  seatPoint() {
    return this.uprising.seatPoint();
  }

  // ---------------------------------------------------------------- rules

  given() {
    let n = 0;
    for (const g of this.gifts.values()) n += g.share;
    for (const list of this.extra.values()) for (const g of list) n += g.share;
    return n;
  }

  // Every gift a person holds (the first, then the others).
  giftsOf(e) {
    const id = typeof e === 'string' ? e : e?.id;
    if (!id) return [];
    const main = this.gifts.get(id);
    return main ? [main, ...(this.extra.get(id) || [])] : [];
  }

  left() {
    return Math.max(0, this.pool - this.given());
  }

  people() {
    return (this.game.entities?.all?.() || []).filter((e) => isPerson(e) && !e.removed);
  }

  giftOf(e) {
    const id = typeof e === 'string' ? e : e?.id;
    return (id && this.gifts.get(id)) || null;
  }

  canEmpower(e) {
    const g = this.game;
    if (!e || e.removed) return { ok: false, reason: 'nobody' };
    if (this.ended) return { ok: false, reason: 'ended' }; // step 5: the god is gone
    if (this.living) return { ok: false, reason: 'living' }; // step 6: the god is in a body
    if (this.possession?.turned?.(e)) return { ok: false, reason: 'turned' }; // step 6: they threw you out
    if (e === g.player || e.presence) return { ok: false, reason: 'self' };
    if (!isPerson(e)) return { ok: false, reason: 'not_person' };
    if (isMinor(g, e)) return { ok: false, reason: 'child' };
    // Down is not dead (they may yet be carried to Mira): a gift may still be laid on them.
    if (e.dead || safe(() => this.game.murder?.isDead?.(e.id), false)) return { ok: false, reason: 'dead' };
    return { ok: true };
  }

  // opts.add: lay this power beside what they already hold (several gifts at once, item 7)
  // instead of replacing it. The same power they hold already is raised or lowered either way.
  give(e, powerId, share, opts = {}) {
    const can = this.canEmpower(e);
    if (!can.ok) return can;
    if (!powerOf(powerId)) return { ok: false, reason: 'no_power' };
    share = Number(share);
    if (!isShare(share)) return { ok: false, reason: 'bad_share' };
    const main = this.gifts.get(e.id) || null;
    const ex = this.extra.get(e.id) || [];
    const exIdx = ex.findIndex((x) => x.power === powerId);
    if (main && main.power !== powerId && (opts.add || exIdx >= 0)) return this.giveExtra(e, powerId, share, exIdx);
    const had = main;
    // Step 3: the level sets how big a share can be given and how many may carry it (a gift
    // given before, under an older save, is kept; it can be lowered, never raised past it).
    const L = this.levels.info;
    if (share > L.maxShare && !(had && share <= had.share)) return { ok: false, reason: 'level', need: this.levelFor('share', share) };
    if (!had && this.gifts.size >= L.people) return { ok: false, reason: 'people', need: this.levelFor('people', this.gifts.size + 1) };
    // One gift a person this step: a different power replaces the old one.
    const current = had ? had.share : 0;
    if (!fits(this.pool, this.given(), share, current)) return { ok: false, reason: 'pool' };
    if (had && had.power === powerId && had.share === share) return { ok: false, reason: 'same' };
    if (had) this._unapply(e);
    const rec = { power: powerId, share, since: this.game.clock?.day ?? 1 };
    this.gifts.set(e.id, rec);
    this._apply(e);
    const kind = !had ? 'give' : had.power !== powerId ? 'change' : share > had.share ? 'grow' : 'shrink';
    this.note(e, kind, rec, had);
    this.faith.onGift(e, kind, share);
    if (kind !== 'shrink') safe(() => this.warnings.onGift(e));
    react(this.game, e, { kind, power: powerId, share, was: had?.share || 0 });
    this.game.bus?.emit('god_gift', { id: e.id, power: powerId, share, kind });
    return { ok: true, kind };
  }

  // A second (third…) gift beside the first (item 7).
  giveExtra(e, powerId, share, idx) {
    const ex = this.extra.get(e.id) || [];
    const had = idx >= 0 ? ex[idx] : null;
    const L = this.levels.info;
    if (share > L.maxShare && !(had && share <= had.share)) return { ok: false, reason: 'level', need: this.levelFor('share', share) };
    if (!fits(this.pool, this.given(), share, had ? had.share : 0)) return { ok: false, reason: 'pool' };
    if (had && had.share === share) return { ok: false, reason: 'same' };
    const rec = { power: powerId, share, since: this.game.clock?.day ?? 1 };
    if (had) ex[idx] = rec;
    else ex.push(rec);
    this.extra.set(e.id, ex);
    this._unapply(e);
    this._apply(e);
    const kind = !had ? 'add' : share > had.share ? 'grow' : 'shrink';
    const p = powerOf(powerId);
    this.note(e, kind, rec, had, !had ? `You gave ${shortName(e)} another gift: ${p?.name || 'power'} (${share}%).` : null);
    this.faith.onGift(e, kind === 'add' ? 'give' : kind, share);
    react(this.game, e, { kind: kind === 'add' ? 'give' : kind, power: powerId, share, was: had?.share || 0 });
    this.game.bus?.emit('god_gift', { id: e.id, power: powerId, share, kind });
    return { ok: true, kind };
  }

  // Take back part of a gift (down to a smaller share) or all of it (toShare 0).
  // The lowest level that allows a share, or a number of people carrying power.
  levelFor(what, n) {
    for (let lv = 1; lv <= 200; lv++) {
      const info = levelInfo(lv);
      if (what === 'share' && info.maxShare >= n) return lv;
      if (what === 'people' && info.people >= n) return lv;
    }
    return 200;
  }

  // power: take back one of their other gifts only (item 7); without it, the first gift — and taking
  // it all takes everything they hold.
  take(e, toShare = 0, power = null) {
    const main = this.giftOf(e);
    if (!main) return { ok: false, reason: 'none' };
    if (power && power !== main.power) {
      const ex = this.extra.get(e.id) || [];
      const i = ex.findIndex((x) => x.power === power);
      if (i < 0) return { ok: false, reason: 'none' };
      const was = ex[i];
      toShare = Number(toShare) || 0;
      if (toShare && (!isShare(toShare) || toShare >= was.share)) return { ok: false, reason: 'bad_share' };
      if (toShare) ex[i] = { ...was, share: toShare };
      else ex.splice(i, 1);
      if (ex.length) this.extra.set(e.id, ex);
      else this.extra.delete(e.id);
      this._unapply(e);
      this._apply(e);
      this.note(e, toShare ? 'take_part' : 'take_all', { power, share: toShare }, was);
      this.game.bus?.emit('god_take', { id: e.id, power, share: toShare, was: was.share });
      return { ok: true, kind: toShare ? 'take_part' : 'take_all' };
    }
    const had = main;
    toShare = Number(toShare) || 0;
    if (toShare && (!isShare(toShare) || toShare >= had.share)) return { ok: false, reason: 'bad_share' };
    this._unapply(e);
    const kind = toShare ? 'take_part' : 'take_all';
    if (toShare) {
      this.gifts.set(e.id, { ...had, share: toShare });
      this._apply(e);
    } else {
      this.gifts.delete(e.id);
      this.extra.delete(e.id); // all of it: every gift they held
    }
    this.note(e, kind, { power: had.power, share: toShare }, had);
    this.faith.onGift(e, kind, toShare);
    react(this.game, e, { kind, power: had.power, share: toShare, was: had.share });
    this.game.bus?.emit('god_take', { id: e.id, power: had.power, share: toShare, was: had.share });
    return { ok: true, kind };
  }

  note(e, kind, rec, had, own = null) {
    const p = powerOf(rec?.power) || powerOf(had?.power);
    const name = shortName(e);
    const what = p?.name || 'power';
    const text = own ||
      (kind === 'give' ? `You gave ${name} ${what} (${rec.share}%).`
      : kind === 'change' ? `You took ${name}'s ${powerOf(had.power)?.name || 'gift'} and gave ${what} (${rec.share}%).`
      : kind === 'grow' ? `You gave ${name} more ${what}: ${had.share}% → ${rec.share}%.`
      : kind === 'shrink' || kind === 'take_part' ? `You took part of ${name}'s ${what} back: ${had.share}% → ${rec.share}%.`
      : `You took all of ${name}'s ${what} back.`);
    this.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: e.id, text, kind });
    if (this.log.length > 60) this.log.shift();
    // One notice at a time: quick changes in a row say only the last (the log keeps them all).
    const now = Date.now();
    clearTimeout(this._toastTimer);
    const say = () => {
      this._toastAt = Date.now();
      safe(() => this.game.ui?.toast?.(text, kind.startsWith('take') || kind === 'refuse' ? 'warn' : 'good'));
    };
    if (now - (this._toastAt || 0) > 1500) say();
    else this._toastTimer = setTimeout(say, 900);
  }

  // What a gift does to the body while it is held (speed); weaves are cast by use.js.
  _apply(e) {
    const main = e && this.gifts.get(e.id);
    if (!main) return;
    e.gift = main;
    e.gifts = this.giftsOf(e);
    const rec = e.gifts.find((x) => x.power === 'speed');
    if (rec) {
      const S = this.game.stats;
      if (S?.isManaged?.(e)) {
        // Lyra's pace is the stat pipeline's (it rewrites speed): the gift is a source there.
        this._speedSource();
        S.refresh(e);
      } else {
        if (!Number.isFinite(e._godBaseSpeed)) e._godBaseSpeed = e.speed;
        e.speed = e._godBaseSpeed * bodyEffect('speed', rec.share).speedMul;
      }
    }
  }

  _speedSource() {
    const S = this.game.stats;
    if (!S?.addSource || this._speedSrc) return;
    this._speedSrc = true;
    S.addSource('god_gift', 'A gift', (a) => {
      const r = (a?.gifts || [a?.gift]).find((x) => x?.power === 'speed');
      if (!r || !this.active) return null;
      return { add: {}, pct: { speed: bodyEffect('speed', r.share).speedMul - 1 } };
    }, 60);
  }

  _unapply(e) {
    if (!e) return;
    if ((e.gifts || [e.gift]).some((x) => x?.power === 'speed') && this.game.stats?.isManaged?.(e)) {
      e.gift = null;
      e.gifts = null;
      this.game.stats.refresh(e);
    }
    if (Number.isFinite(e._godBaseSpeed)) {
      e.speed = e._godBaseSpeed;
      e._godBaseSpeed = undefined;
    }
    e.gift = null;
    e.gifts = null;
    e.magicPower = undefined;
  }

  // ---------------------------------------------------------------- time

  setSpeed(s) {
    if (SPEEDS.includes(s)) {
      this.speed = s;
      this.paused = false;
    }
    this.game.bus?.emit('god_time', { speed: this.speed, paused: this.paused });
  }

  togglePause() {
    this.paused = !this.paused;
    this.game.bus?.emit('god_time', { speed: this.speed, paused: this.paused });
  }

  stepsPerFrame() {
    return this.paused || this.ended ? 0 : this.speed;
  }

  // One world step (called once per world step, so x4 runs it four times).
  update(dt) {
    if (!this.active || this.ended) return;
    const g = this.game;
    // Step 6: in a body, the god's eye and powers are gone and the shrine is quiet. Only the
    // gifts others still carry go on working, and those who know the one you wear notice.
    if (this.living) {
      this.use.update(dt);
      safe(() => this.great.update(dt));
      safe(() => this.possession.update(dt));
      safe(() => this.households.update(dt)); // the village's houses go on living
      safe(() => this.economy.update(dt)); // and its work
      safe(() => this.births.update(dt)); // step 9: births, building, the village growing
      safe(() => this.building.update(dt));
      safe(() => this.growth.update(dt));
      safe(() => this.servant.update(dt)); // fix round 4: the village still answers what the servant did
      this._t += dt;
      if (this._t >= 1) {
        this._t = 0;
        safe(() => credit(this));
      }
      this.minds.pump();
      return;
    }
    safe(() => this.possession.update(dt));
    // People who died or left lose their gift back to the pool (and the view hears of it).
    for (const [id, rec] of this.gifts) {
      const e = g.entities.get(id);
      if (!e || e.removed || e.dead) {
        this.gifts.delete(id);
        this.extra.delete(id);
        if (e) this._unapply(e);
        this.log.push({ t: g.clock?.t ?? 0, day: g.clock?.day ?? 1, id, text: `${e ? shortName(e) : id} is gone; your ${powerOf(rec.power)?.name || 'power'} came back to you.`, kind: 'lost' });
        g.bus?.emit('god_take', { id, power: rec.power, share: 0, was: rec.share, lost: true });
      }
    }
    this.use.update(dt);
    safe(() => this.great.update(dt));
    safe(() => this.drops.update(dt));
    safe(() => this.chatter.update(dt));
    safe(() => this.convo.update(dt)); // step 10
    this.raids.update(dt);
    this.faith.update(dt);
    this.dreams.update(dt);
    safe(() => this.calls.update()); // fix round 2: the call to the stones
    safe(() => this.regard.update()); // fix round 2, item 5: asks from trouble
    this.levels.update(dt);
    this.signs.update(dt);
    this.offerings.update(dt);
    this.hunts.update(dt);
    safe(() => this.warnings.update(dt));
    if (this._t + dt >= 1) safe(() => this.seekers.update()); // fix round 4: the seekers weigh what they know, daily
    safe(() => this.servant.update(dt)); // fix round 4: the servant's orders, the village's answer
    safe(() => this.spread.update(dt));
    safe(() => this.betrayal.update(dt));
    safe(() => this.uprising.update(dt));
    safe(() => this.households.update(dt));
    safe(() => this.economy.update(dt));
    safe(() => this.births.update(dt)); // step 9 (DESIGN §52)
    safe(() => this.building.update(dt));
    safe(() => this.growth.update(dt));
    this.minds.pump();
    safe(() => this.raidChat.update());
    // Who stands at the shrine: once a day each, they pray aloud, and the god hears.
    this._t += dt;
    if (this._t >= 1) {
      this._t = 0;
      // News of the god spreads in the village's talk; hearing it moves faith.
      safe(() => credit(this));
      // The dead drop out of the followers: the pool follows (tester, step 2).
      const fol = this.faith.followers().length;
      if (fol !== this._folCount) {
        this._folCount = fol;
        this.recountPool();
      }
      for (const e of this.people()) {
        if (e.state === 'sleep' || e.dead || e.downed || e.state === 'downed' || !this.faith.can(e) || !atShrine(g, e)) continue;
        // Step 5: those who came to break the stones (a crowd, a betrayer and allies) do not pray.
        if (this.uprising.active()?.crowd.includes(e.id) || this.betrayal.plotOf(e) || this.betrayal.allyOf(e)) continue;
        if (!this.faith.arrived(e)) continue;
        // Step 5: kneeling there, they may see what is cut under the slab; Wenna may remember.
        safe(() => this.warnings.atStones(e));
        safe(() => this.warnings.remember(e, 0.25));
        const text = prayerFor(g, e);
        safe(() => (typeof e.say === 'function' ? e.say(text, { kind: 'whisper' }) : e.behavior?.say?.(text, { force: true })));
        this.prayers.push({ id: e.id, text, day: g.clock?.day ?? 1, t: g.clock?.t ?? 0 });
        if (this.prayers.length > 30) this.prayers.shift();
        g.bus?.emit('god_prayer', { id: e.id, text });
        // Step 3: a prayer heard is remembered; some leave an offering, and some ask.
        this.levels.gain(RENOWN.prayer, 'prayer', { might: MIGHT.prayer });
        safe(() => this.offerings.maybeBring(e));
      }
    }
    // The presence keeps its seat.
    const p = g.player;
    if (p && this.shrine && p.presence) {
      p.x = this.shrine.x;
      p.y = this.shrine.y + 4;
    }
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return {
      v: 1,
      pool: this.pool,
      gifts: [...this.gifts].map(([id, r]) => ({ id, power: r.power, share: r.share, since: r.since })),
      extra: [...this.extra].map(([id, list]) => ({ id, list: list.map((r) => ({ power: r.power, share: r.share, since: r.since })) })),
      speed: this.speed,
      log: this.log.slice(-30),
      openingSeen: this.openingSeen,
      cam: this.cam.serialize(),
      raids: this.raids.serialize(),
      basePool: this.basePool,
      faith: this.faith.serialize(),
      dreams: this.dreams.serialize(),
      talks: this.talks.slice(-40),
      prayers: this.prayers.slice(-20),
      heard: this._gossip ? Object.keys(this._gossip.credited).slice(-400) : [],
      levels: this.levels.serialize(),
      signs: this.signs.serialize(),
      offerings: this.offerings.serialize(),
      miracles: this.miracles.serialize(),
      hunts: this.hunts.serialize(),
      warnings: this.warnings.serialize(),
      betrayal: this.betrayal.serialize(),
      uprising: this.uprising.serialize(),
      shrineBroken: !!this.shrine?.broken || !!this._shrineBroken,
      shrineless: this.shrineless,
      seat: this.seat,
      ended: this.ended,
      possession: this.possession.serialize(),
      households: this.households.serialize(),
      economy: this.economy.serialize(),
      prowess: this.prowess.serialize(),
      drops: this.drops.serialize(),
      chatter: this.chatter.serialize(),
      convo: this.convo.serialize(),
      great: this.great.serialize(),
      births: this.births.serialize(),
      building: this.building.serialize(),
      growth: this.growth.serialize(),
      calls: this.calls.serialize(),
      regard: this.regard.serialize(),
      seekers: this.seekers.serialize(),
      servant: this.servant.serialize(),
      spread: this.spread.serialize(),
      memory: [...this.memory].map(([id, list]) => ({ id, list: list.slice(-10) })),
      statues: Object.fromEntries((this.statues || []).map((s) => [s.key, { face: s.face, ox: s.off.x, oy: s.off.y }])),
    };
  }

  deserialize(d) {
    if (!d) return;
    this.basePool = Number.isFinite(d.basePool) ? d.basePool : Number.isFinite(d.pool) ? Math.min(d.pool, POOL_START) : POOL_START;
    this.faith.deserialize(d.faith);
    // Step 3. A step 1 or 2 save has none of it: its level is folded from its faith.
    this.levels.deserialize(d.levels, { faithPeople: d.faith?.people });
    this.miracles.deserialize(d.miracles);
    this.signs.deserialize(d.signs);
    this.offerings.deserialize(d.offerings);
    this._statueState = d.statues && typeof d.statues === 'object' ? d.statues : null;
    this.dreams.deserialize(d.dreams);
    this.hunts.deserialize(d.hunts);
    // Fix round 1: an older save's talk with the great ones (d.bossTalk) is let go.
    this.log = Array.isArray(d.log) ? d.log.slice(-30) : []; // before step 5, which may add a line
    // Step 5. A step 1–4 save has none of it: no warnings found, no plans, the stones standing.
    this.warnings.deserialize(d.warnings);
    this.betrayal.deserialize(d.betrayal);
    this.uprising.deserialize(d.uprising);
    this._shrineBroken = !!d.shrineBroken;
    const seat = d.seat;
    this.seat = seat && (seat.kind === 'altar' || seat.kind === 'statue') && Number.isFinite(seat.x) && Number.isFinite(seat.y) ? { kind: seat.kind, x: seat.x, y: seat.y, by: typeof seat.by === 'string' ? seat.by : undefined, key: typeof seat.key === 'string' ? seat.key : undefined } : null;
    const shrineless = !!d.shrineless && !this.seat;
    if (shrineless) this._shrineBroken = true;
    this.ended = d.ended && typeof d.ended === 'object' ? { by: typeof d.ended.by === 'string' ? d.ended.by : null, how: d.ended.how === 'cast_out' ? 'cast_out' : 'betrayal', allies: [], day: Number(d.ended.day) || 1 } : null;
    // Step 6. A step 1–5 save has none of it: no body taken, nobody cast out.
    this.possession.deserialize(d.possession);
    // Step 7. A step 1–6 save has no households: the village's own are seeded at begin.
    this.households.deserialize(d.households);
    // Step 8. A step 1–7 save has no economy: the market is seeded and today's work planned.
    this.economy.deserialize(d.economy);
    // Fix round 1. An older save has everyone at level 1.
    this.drops.deserialize(d.drops);
    this.chatter.deserialize(d.chatter);
    // Step 10. A step 1–9 (or fix round) save has none: no conversations remembered yet.
    this.convo.deserialize(d.convo);
    this.great.deserialize(d.great);
    // Step 9. A step 1–8 (or fix round) save has none: no babies yet, nothing built, the
    // village's history starts from the load.
    this.births.deserialize(d.births);
    this.building.deserialize(d.building);
    this.growth.deserialize(d.growth);
    this.calls.deserialize(d.calls);
    this.regard.deserialize(d.regard);
    this.seekers.deserialize(d.seekers); // fix round 4: an older save chooses them at begin
    this.servant.deserialize(d.servant); // fix round 4: an older save has no servant
    this.spread.deserialize(d.spread);
    this.prowess.deserialize(d.prowess);
    this.memory.clear();
    for (const m of Array.isArray(d.memory) ? d.memory : []) if (m?.id && Array.isArray(m.list)) this.memory.set(m.id, m.list.filter((x) => x && typeof x.text === 'string').slice(-10));
    this.talks = Array.isArray(d.talks) ? d.talks.slice(-40) : [];
    this.prayers = Array.isArray(d.prayers) ? d.prayers.slice(-20) : [];
    this._creditedLoaded = Object.fromEntries((Array.isArray(d.heard) ? d.heard : []).map((k) => [k, 1]));
    if (this._gossip) Object.assign(this._gossip.credited, this._creditedLoaded);
    this.recountPool();
    this.gifts.clear();
    for (const r of d.gifts || []) {
      if (!r?.id || !powerOf(r.power) || !isShare(r.share)) continue;
      const e = this.game.entities?.get?.(r.id);
      if (e && isMinor(this.game, e)) continue; // never a child, whatever a save says
      this.gifts.set(r.id, { power: r.power, share: r.share, since: r.since ?? 1 });
    }
    this.extra.clear();
    for (const x of Array.isArray(d.extra) ? d.extra : []) {
      if (!x?.id || !this.gifts.has(x.id)) continue;
      const list = (Array.isArray(x.list) ? x.list : []).filter((r) => powerOf(r?.power) && isShare(r.share) && r.power !== this.gifts.get(x.id).power);
      if (list.length) this.extra.set(x.id, list.map((r) => ({ power: r.power, share: r.share, since: r.since ?? 1 })));
    }
    while (this.given() > this.pool && this.extra.size) this.extra.delete([...this.extra.keys()].pop());
    // A save never holds more than the pool.
    while (this.given() > this.pool && this.gifts.size) this.gifts.delete([...this.gifts.keys()].pop());
    this.speed = SPEEDS.includes(d.speed) ? d.speed : 1;
    this.openingSeen = !!d.openingSeen;
    this.cam.deserialize(d.cam);
    this.raids.deserialize(d.raids);
    // Step 5: a god with no shrine keeps the gifts it had out (its pool is smaller now).
    this.shrineless = shrineless;
    this.recountPool();
  }
}
