// Followers hunt the great ones (god game, step 4; DESIGN §46). `god.hunts`.
//
// The author: "I can't get into their bodies yet, because they wouldn't be able to handle my
// power, so I will need them to kill the bosses … some of them would do as I say and continue
// killing bosses and getting stronger." A follower carrying the god's power can set out after a
// boss: because the god urged them (a dream, words at the shrine, "Send against…" on their card)
// and because they choose to (faith, nature, fear, ambition; Claude thinks at that decision,
// with offline rules, and the game bounds what Claude may choose). They prepare (gear from home,
// a companion if someone will go), walk the real roads to the arena (never moved while the god
// looks: the villagers' own routine walks them, `vl:god-hunt`), wait at its edge (the god may
// speak to the boss: boss_talk.js), and fight it by the game's combat rules (the bosses' own
// manager), their own kit plus the gift. They win, flee wounded, or die. Since fix round 1
// (DESIGN §51) the great ones live in their ground (god/great.js) and fight anyone who comes; a hunt
// is a group that goes there together, with no hidden champion's strength and no souls taken.
//
// The champion (`damageMul`, `regenOf`): a follower on a hunt holds some of the god in their
// body. Blows of the boss (and its adds) land at TAKEN by the share, the vessel and the boss's
// level, softer still with friends standing (GROUP_GUARD); their harm on it grows with friends
// (GROUP_HARM) and the vessel, and shrinks against the higher great ones (HARM_LEVEL); the gift
// mends them a little each second. Measured headless (reports/r18_step4.md): one follower at 10%
// is down in seconds; one at 100% wins against the lower great ones about half the time and
// loses to the higher; three at 50/25/25 beat the Mother or Varek about half the time; a vessel
// of three great ones at 100% beats the Bone Warden and the Iron Shepherd.
//
// Vessels: each great one a follower helps kill adds to their vessel (`vesselOf`: kills x 12.5,
// 100 at all eight: step 6 reads it), +40% health and +2 might of their own each, and its soul
// if they take it (the god's word, or theirs when the god is silent): its stat boost and its
// power, used in their fights (`soulStrike`).
//
//   known()                 the great ones the god knows of (reach, or level 4)
//   canSend(e, id)          -> { ok, reason }
//   send(e, id, how)        urge: 'card' | 'words' | 'dream' -> { ok, reason, hunt }
//   heard(e, text, how)     words or a dream that name a great one urge them
//   go(n) / callBack(n)     at the edge: go in now; call the hunt home
//   takeSoul(n, yes)        the god's word when the great one's soul shows
//   entryFor(npc, base, h)  the hunt in their day (npc.currentEntry)
//   holds(npc)              they do not run from what they came to fight
//   damageMul(src, tgt)     the boss manager's damage hook
//   fightTick(A, dt)        the manager, during a hunt's fight
//   vesselOf(id)            { kills, souls, vessel 0..100 }
//
// Bus: god_hunt { n, boss, phase, outcome? }, god_hunt_decided { n, id, go, by },
// god_hunt_won, god_hunt_lost, god_hunt_dead { id, boss }, god_vessel { id, vessel },
// god_hunt_soul { n, boss, who, open }.

import { BOSSES, BOSS_IDS } from '../bosses/defs.js';
import { TILE, COMPANION_ID, DAY_SECONDS } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { AWE, FEAR, REACT_LIMIT_MS, DEEP_LIMIT_MS } from './reactions.js';
import { shortName } from './names.js';
import { reachPx } from './levels.js';
import { kinIds, mourners, warmth } from './kin.js';
import { XP } from './prowess.js';
import { roleOf } from './roles.js';
import { SIGNS } from './signs.js';
import { resistOf } from './prowess.js';
import { POWERS } from './powers.js';
import { Inventory } from '../entities/items.js';

const XP_GREAT = XP.great;

export const SOUL_AT = 0.15; // as round 17 (soul_take.js)
export const GO_AT = 0.75; // the offline will to set out
export const CLAUDE_BAND = [0.45, 1.1]; // Claude decides between these; the game outside them
export const PREP_SECONDS = 20; // world seconds at home, taking down gear, asking a friend
export const EDGE_SECONDS = 25; // at the arena's edge before they go in (the god may speak)
export const DOWN_GRACE = 6; // s a fallen hunter lies in the arena before the great one ends them
export const FLEE_AT = 0.4; // health share at which they think of running
export const FIGHT_MAX = 300; // world seconds: a fight that has gone on this long ends; they come home spent
export const GIVE_UP_DAYS = 1.5; // a hunt that never reaches its arena goes home
export const RETRY_DAYS = 1; // after a refusal or a lost hunt, the same person is not sent again for this long
export const KILL_SHARE = 12.5; // vessel per great one
// Fix round 1 (DESIGN §51.6): no champion's numbers. A follower on a hunt is as strong as their
// level (prowess.js) and the gifts the god gave them, no more; their gear from home is what they
// carry, shown, with no hidden strength in it.
// Danger sense (§51.4): a great one's danger against the group's strength (prowess.strength).
export const DANGER = { mother_of_slimes: 46, varek: 48, lakes_hum: 50, greyjaw: 44, hollow_stag: 52, bone_warden: 50, iron_shepherd: 56, storm_echo: 58 }; // measured: scripts/r18_fix1_fights.mjs
export const ODDS_AT = 0.9; // a group under this share of the danger does not set out
export const UNSUPPORTED = 0.75; // a group with nobody to heal or shield counts for less
export const GROUP_MAX = 8; // the most who will go together
export const GATHER_SECONDS = 40; // world seconds the friends they asked have to come over before they decide
// Fix round 2 (DESIGN §55.2–55.4; the author: "I give someone 50% lightning … they still did not accept
// to go to a boss that is level 4 while they are level 5, and I will be healing them"; "they should
// refuse every raid if they are alone", a complaint). A LONE fighter is measured by the lone fights
// (scripts/r18_fix1_fights.mjs, fix round 2 table): how long the great one takes to fall to what they
// strike (KILL_T seconds for one whole fighting gift, from full health, × its wounds ÷ their punch),
// against how long they last in front of it (ALIVE seconds for each point of their hold, × the god's
// healing touches, `healMul`). They go alone when the second beats the first by ALONE_AT; else they ask
// friends, who come over (GATHER_SECONDS), and the group is weighed by fix round 1's measured rule
// (DANGER, ODDS_AT), with the god's healing added. A fight that would outlast FIGHT_LIMIT is lost.
export const KILL_T = { varek: 120, greyjaw: 230, mother_of_slimes: 190, lakes_hum: 163, bone_warden: 170, hollow_stag: 160, iron_shepherd: 228, storm_echo: 158 };
export const ALIVE = { varek: 5.2, greyjaw: 8.3, mother_of_slimes: 3.7, lakes_hum: 11.7, bone_warden: 7.4, hollow_stag: 11.2, iron_shepherd: 12.1, storm_echo: 14.7 };
export const ALONE_AT = 1.5; // a lone fighter's odds (time they last ÷ time it takes) to go alone (1.2 was too thin: in the game a level-5 with 50% lightning, sure at 1.38, needed 21 touches with 20 to pay; a weak striker's long fight wears on)
export const FIGHT_LIMIT = 255; // seconds: a fight longer than this wears out before the great one falls
// The god's healing touch (signs.js `mend`, 5 might, full health): counted when the god can cast it
// at the lair (its level, its reach) and pay at least HEAL_MIN touches, and the person trusts it.
export const HEAL_MIN = 3;
export const HEAL_PER = 0.3; // each touch lets a lone fighter last 0.3 of their own time again (measured: 8 touches about ×3.4, 20 about ×7)
export const TRUST_FAITH = 50; // faith at which they count on the stones' healing without having felt it
export const STD_TOUCHES = 20; // the god's healing a great one's shown level is measured with
export const ODDS_WORDS = [[ALONE_AT, 'in their favour'], [1, 'even'], [0.6, 'hard'], [0, 'hopeless']];
export function oddsWord(odds) {
  for (const [at, w] of ODDS_WORDS) if (odds >= at) return w;
  return 'hopeless';
}
// The fighting gifts that strike (bolts of the Weave), for a great one's shown level.
const STRIKERS = ['lightning', 'fire'];
// The level a great one shows (§55.4): the level at which one person with one whole fighting gift
// (the best against its hide) and the god's healing (STD_TOUCHES touches) has even odds against it
// at full health, by the lone fighters' measure (KILL_T, ALIVE). -> { level, gift }
export function shownLevelOf(id) {
  if (!KILL_T[id]) return { level: BOSSES[id]?.level || 1, gift: 'lightning' };
  let gift = STRIKERS[0];
  let res = 0;
  for (const g of STRIKERS) {
    const r = resistOf(id, POWERS[g]);
    if (r > res) {
      res = r;
      gift = g;
    }
  }
  for (let n = 1; n <= 300; n++) {
    const hold = 1 + 0.5 * n + 0.01 * n * n;
    const tAlive = ALIVE[id] * hold * healMul(STD_TOUCHES, 1);
    const tKill = KILL_T[id] / (res + 0.01 * n);
    if (tKill <= FIGHT_LIMIT && tAlive >= tKill) return { level: n, gift };
  }
  return { level: 300, gift };
}
// The god's healing as a multiplier on how long they last (shared among the group).
export function healMul(touches, n = 1) {
  return 1 + HEAL_PER * Math.max(0, touches) / Math.max(1, n);
}
// Item 15 (§51.15): the Bone Warden lies behind the locked ruins gate. A hunt opens it with the
// key one of them carries; fetches the key from the bandit chest when Varek's ground is safe; or,
// with no key to be had, forces the rusted lock (FORCE_SECONDS at the gate).
export const GATES = { bone_warden: { door: 'ruins_gate', key: 'ruins_key', chest: 'bandit_chest' } };
export const FORCE_SECONDS = 15;

// What each one is called in words (for urging by words or a dream).
// Only their own names, as whole words (tester, step 4: "mother", "lake" and "storm" are
// everyday words, and "go home to your mother" sent Rowan after the Mother of Slimes).
export const BOSS_WORDS = {
  varek: ['varek', 'one-eye', 'one eye', 'bandit chief'],
  greyjaw: ['greyjaw', 'grey jaw'],
  mother_of_slimes: ['mother of slimes'],
  lakes_hum: ["lake's hum", 'lakes hum'],
  bone_warden: ['bone warden'],
  hollow_stag: ['hollow stag'],
  storm_echo: ['thundercrown', 'storm-bell', 'storm bell'],
  iron_shepherd: ['iron shepherd'],
};
const HUNT_VERBS = /\b(kill|slay|face|fight|hunt|end|destroy|strike|bring down|defeat|go after|go against|go and)\b/i;
// "Don't go near Greyjaw", "never fight the Iron Shepherd": a warning, never an urging.
const WARNING = /\b(don'?t|do not|never|not|no|stay away|keep away|avoid|leave (it|him|them) (be|alone))\b|n't\b/i;

// What each takes from home.
export function gearFor(e) {
  const id = e.id;
  // What they take is shown; it holds no hidden strength (fix round 1, §51.6).
  if (e.isGuard) return { atk: 0, def: 0, text: "the watch's spear and a leather coat" };
  if (e.profile?.hunter) return { atk: 0, def: 0, text: 'her bow and a full quiver' };
  if (id === 'bram') return { atk: 0, def: 0, text: 'his forge hammer' };
  if (id === 'tobias') return { atk: 0, def: 0, text: 'a hay fork and a thick coat' };
  if (id === COMPANION_ID) return { atk: 0, def: 0, text: 'her satchel and a lantern' };
  return { atk: 0, def: 0, text: 'a cudgel and a thick coat' };
}

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const living = (e) => !!e && !e.removed && !e.dead && !(e.hp <= 0 && !e.downed);
const standing = (e) => living(e) && !e.downed && e.mode !== 'downed' && e.state !== 'downed';

export function bossName(id) {
  return BOSSES[id]?.name || id;
}
export function theName(id) {
  return String(bossName(id)).replace(/^The /, 'the ');
}
// "the Mother of Slimes'" / "Greyjaw's"
function theNames(id) {
  const n = theName(id);
  return /s$/.test(n) ? `${n}'` : `${n}'s`;
}

// A great one named in words: the first BOSS_WORDS match (longest names first).
export function bossInWords(text) {
  const t = ` ${String(text || '').toLowerCase().replace(/[’`]/g, "'")} `;
  let best = null;
  let len = 0;
  for (const [id, words] of Object.entries(BOSS_WORDS)) {
    for (const w of words) if (new RegExp(`(^|[^a-z'])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`).test(t) && w.length > len) {
      best = id;
      len = w.length;
    }
  }
  return best;
}

// One decision by Claude, bounded by the game: -> { choice, say, thought } or null.
// tier: a person's important decision is 'default' (the deep model, fix round 4 §57.6); a small
// everyday choice passes 'quick'.
export async function askChoice(god, e, { task, choices, tier = 'default' }) {
  const provider = god.game.brain?.providers?.current?.() || null;
  if (!provider) return null;
  const M = god.minds;
  if (M && M.budgetLeft() <= 0) return null;
  M?.started.push(M.now());
  if (M) M.calls++;
  const who = e.id === COMPANION_ID ? 'Lyra, a young Weave-woman of Hearthvale who lives her own life and trusts slowly' : `${e.name}, a villager of Hearthvale${e.profile?.role ? ` (${e.profile.role})` : ''}${e.profile?.traits ? `, who is ${e.profile.traits.slice(0, 4).join(', ')}` : ''}`;
  const rules = 'You decide for one person in the world of Halcyre (a village game), in their own nature. Answer only with JSON. Plain words, no stage directions: one short sentence of thought, at most one short sentence said aloud. You never know for sure what the old power in the stones is.';
  const schema = { type: 'object', properties: { choice: { type: 'string', enum: choices }, say: { type: 'string' }, thought: { type: 'string' } }, required: ['choice', 'say', 'thought'], additionalProperties: false };
  try {
    const call = provider.complete({ rules, task: `You are ${who}. ${task}`, schema, tier });
    const raw = await Promise.race([call, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), tier === 'quick' ? REACT_LIMIT_MS : DEEP_LIMIT_MS))]);
    const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!choices.includes(j?.choice)) return null;
    return { choice: j.choice, say: String(j.say || '').trim().slice(0, 140), thought: String(j.thought || '').trim().slice(0, 240) };
  } catch {
    return null;
  }
}

export class Hunts {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.list = []; // hunts in hand (and the last few done)
    this.vessels = new Map(); // id -> { kills: [bossId], souls: [bossId] }
    this.refusedAt = {}; // `${id}:${boss}` -> clock t of a refusal or a loss
    this.healedBy = {}; // fix round 2: person id -> times the god's healing touch closed their wounds
    this.truces = {}; // boss id -> { until (day), kind, spare } (boss_talk.js)
    // A person's own health, might and armour before anything of a hunt or a vessel touched them
    // (tester, step 4: a save keeps maxHp, and adding the vessel again on load grew it each time).
    this.bases = {}; // id -> { maxHp, atk, def }
    this.n = 0;
    this.t = 0;
    this.rand = () => Math.random();
    this._listening = false;
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    this.game.bus?.on('boss_defeated', (p) => safe(() => this.onDefeated(p)));
    // Fix round 2: whom the god has healed (they trust its healing in a fight after that).
    this.game.bus?.on('god_sign', (p) => {
      if (p?.sign === 'mend' && p.about) {
        this.healedBy[p.about] = (this.healedBy[p.about] || 0) + 1;
        const h = this.huntOf(p.about);
        if (h) (h.healedIn ||= {})[p.about] = (h.healedIn[p.about] || 0) + 1;
      }
    });
  }

  get now() {
    return this.game.clock?.t ?? 0;
  }
  get day() {
    return this.game.clock?.day ?? 1;
  }

  // ---------------------------------------------------------------- who and what

  status(id) {
    return this.game.bosses?.status?.(id) || 'hidden';
  }
  arena(id) {
    const B = this.game.bosses;
    return B?.arenas?.[id] || safe(() => B?.arenaFor?.(id)) || null;
  }

  // The great ones the god knows of: within its reach (from the shrine) plus a margin, or all at
  // level 4; and any a hunt or a raid has already brought it word of. Not the beaten.
  known() {
    const out = [];
    const L = this.god.levels?.level || 1;
    const s = this.god.shrine;
    const reach = reachPx(L) + 40 * TILE;
    for (const id of BOSS_IDS) {
      if (this.status(id) === 'defeated' || !this.game.bosses?.list?.has?.(id)) continue;
      const a = this.arena(id);
      if (!a) continue;
      const near = !s || L >= 4 || Math.hypot(a.x - s.x, a.y - s.y) <= reach;
      if (near || this.heardOf?.[id]) out.push(id);
    }
    return out;
  }

  huntOf(e) {
    const id = typeof e === 'string' ? e : e?.id;
    return (id && this.list.find((h) => !h.done && (h.members.includes(id) || (h.coming || []).includes(id)))) || null;
  }
  get(n) {
    return this.list.find((h) => h.n === Number(n)) || null;
  }
  active() {
    return this.list.filter((h) => !h.done);
  }

  vesselOf(id) {
    const v = this.vessels.get(typeof id === 'string' ? id : id?.id);
    const kills = v?.kills?.length || 0;
    return { kills, souls: v?.souls?.slice() || [], list: v?.kills?.slice() || [], vessel: Math.min(100, kills * KILL_SHARE) };
  }

  canSend(e, id) {
    const g = this.game;
    if (!e || e.removed) return { ok: false, reason: 'nobody' };
    if (this.god.ended) return { ok: false, reason: 'ended' };
    if (!this.god.faith.can(e) || isMinor(g, e)) return { ok: false, reason: isMinor(g, e) ? 'child' : 'not_person' };
    if (e.dead) return { ok: false, reason: 'dead' };
    if (!BOSSES[id]) return { ok: false, reason: 'no_boss' };
    if (this.status(id) === 'defeated') return { ok: false, reason: 'beaten' };
    if (!this.known().includes(id)) return { ok: false, reason: 'unknown' };
    if (this.truces[id] && this.truces[id].until >= this.day) return { ok: false, reason: 'truce' };
    if (!this.god.giftOf(e)) return { ok: false, reason: 'no_gift' };
    const st = this.god.faith.peek(e.id)?.stance;
    if (st !== 'follower' && st !== 'believer') return { ok: false, reason: 'not_follower' };
    if (this.huntOf(e)) return { ok: false, reason: 'busy' };
    if (e.state === 'sleep') return { ok: false, reason: 'asleep' };
    if (e.downed) return { ok: false, reason: 'hurt' };
    const r = this.refusedAt[`${e.id}:${id}`];
    if (r != null && this.now - r < RETRY_DAYS * DAY_SECONDS) return { ok: false, reason: 'recent' };
    return { ok: true };
  }

  // Their own will to go (offline): faith, the share they carry, what they have already killed,
  // their nature, their fear of the god, their wounds, and the great one's dread.
  will(e, id, how = 'card') {
    const fr = this.god.faith.of(e.id);
    // Fix round 2: every gift they carry (all shares, not only the first), up to one whole power.
    const shares = (this.god.giftsOf?.(e) || [this.god.giftOf(e)].filter(Boolean)).reduce((n, x) => n + (x?.share || 0), 0);
    const v = this.vesselOf(e.id);
    let s = fr.faith / 100 + (Math.min(100, shares) / 100) * 0.8 + v.kills * 0.12;
    if (AWE.has(e.id)) s += 0.15;
    if (FEAR.has(e.id)) s -= 0.25;
    if (e.isGuard || e.profile?.hunter) s += 0.15;
    const traits = (e.profile?.traits || []).join(' ');
    if (/brave|stubborn|proud|ambitious|bold|fierce/i.test(traits)) s += 0.1;
    if (/timid|cautious|gentle|worrier|nervous/i.test(traits)) s -= 0.1;
    if (fr.stance !== 'follower') s -= 0.15;
    s -= (fr.fear || 0) / 150;
    if (e.maxHp > 0 && e.hp / e.maxHp < 0.6) s -= 0.3;
    // Danger sense (§51.4, §55.2): their odds against it, with the friends who would go (a hunt
    // already out for it counts its people) and the god's healing if they can count on it. Low odds
    // alone do not stop them asking friends (that is weighed when the friends have come).
    const joining = this.active().find((h) => h.boss === id && h.phase !== 'home');
    const team = [...(joining ? this.members(joining, standing) : []).filter((o) => o !== e), e];
    const o = this.odds(team, id);
    s += Math.max(-0.3, Math.min(0.3, (o.odds / o.at - 1) * 0.35));
    if (how === 'words') s += 0.1;
    if (how === 'dream') s += 0.05;
    return Math.round(s * 100) / 100;
  }

  // ---------------------------------------------------------------- the odds (fix round 2, §55.2)

  // How hurt the great one is now: its health share (1 when out of sight or unknown).
  wound(id) {
    const b = this.game.bosses?.get?.(id);
    if (!b || b.removed || !(b.maxHp > 0)) return 1;
    return Math.max(0.02, Math.min(1, b.hp / b.maxHp));
  }

  // Can the god's healing touch be counted on at this great one's lair, by this group?
  // -> { counts, touches, trusted, why }
  godHeal(team, id) {
    const G = this.god;
    const S = G.signs;
    const def = SIGNS.mend;
    const out = { counts: false, touches: 0, trusted: false, why: null };
    if (!S || !def || G.shrineless || G.ended) return { ...out, why: 'shrine' };
    if (S.level() < def.level) return { ...out, why: 'level' };
    const a = this.arena(id);
    if (a && !S.inReach(a.x, a.y)) return { ...out, why: 'reach' };
    out.touches = Math.floor((G.levels?.might ?? 0) / def.cost + 1e-9);
    if (out.touches < HEAL_MIN) return { ...out, why: 'might' };
    out.trusted = team.some((e) => (G.faith.peek(e.id)?.faith ?? 0) >= TRUST_FAITH || (this.healedBy?.[e.id] || 0) > 0);
    if (!out.trusted) return { ...out, why: 'trust' };
    out.counts = true;
    return out;
  }

  // A lone fighter's odds: how long they last ÷ how long the great one takes to fall to them.
  soloOdds(e, id, heal = this.godHeal([e], id)) {
    const P = this.god.prowess;
    const punch = P?.punch?.(e, id) ?? 0;
    const w = this.wound(id);
    const supported = heal.counts || (this.god.giftsOf?.(e) || []).some((x) => x.power === 'healing' || x.power === 'ward');
    const hold = (P?.hold?.(e) ?? 1) * (supported ? 1 : UNSUPPORTED) * (1 + (P?.knows?.(e, id) ?? 0));
    const tAlive = (ALIVE[id] || 6) * hold * (heal.counts ? healMul(heal.touches, 1) : 1);
    const tKill = punch > 0 ? ((KILL_T[id] || 200) * w) / punch : Infinity;
    const odds = tKill > FIGHT_LIMIT ? Math.min(tAlive / tKill, FIGHT_LIMIT / tKill) : tAlive / tKill;
    return { odds: Math.round((Number.isFinite(odds) ? odds : 0) * 100) / 100, tAlive: Math.round(tAlive), tKill: Number.isFinite(tKill) ? Math.round(tKill) : Infinity, punch, hold, heal, wound: w, alone: true, at: ALONE_AT };
  }

  // A group's odds (fix round 1's measured rule): strength (with the god's healing) ÷ the danger
  // (less as it is wounded).
  groupOdds(team, id, heal = this.godHeal(team, id)) {
    const st = this.teamStrength(team, id, heal);
    const w = this.wound(id);
    const danger = (DANGER[id] || 10) * (0.15 + 0.85 * w);
    return { odds: Math.round((st / danger) * 100) / 100, strength: Math.round(st * 10) / 10, danger: Math.round(danger * 10) / 10, heal, wound: w, alone: false, at: ODDS_AT };
  }

  // A party: the one who asked, on their own odds, and what the friends who came add (fix round 2,
  // tester: friends who came over made a fight the leader alone was even at look worse).
  partyOdds(list, id, leader) {
    const lead = list.find((e) => e.id === leader) || list[0];
    const rest = list.filter((e) => e !== lead);
    const g = this.groupOdds(list, id);
    if (!lead || !rest.length) return g;
    const solo = this.soloOdds(lead, id);
    const danger = (DANGER[id] || 10) * (0.15 + 0.85 * this.wound(id));
    const add = this.teamStrength(rest, id, this.godHeal(rest, id)) / danger;
    const best = Math.max(g.odds, (solo.odds / ALONE_AT) * ODDS_AT + add);
    return { ...g, odds: Math.round(best * 100) / 100 };
  }

  odds(team, id) {
    const list = (team || []).filter(Boolean);
    if (list.length <= 1) return list[0] ? this.soloOdds(list[0], id) : { odds: 0, at: ALONE_AT, alone: true, heal: { counts: false } };
    return this.groupOdds(list, id);
  }

  // The level a great one shows (§55.4): the level at which ONE person with one whole fighting gift
  // (the best against its hide) and the god's healing (STD_TOUCHES) has even odds against it at
  // full health, by the lone fighters' measure. -> 1 and up
  shownLevel(id) {
    return shownLevelOf(id).level;
  }

  // ---------------------------------------------------------------- urging

  send(e, id, how = 'card') {
    const can = this.canSend(e, id);
    if (!can.ok) return can;
    // Item 23: any number may be sent against the same great one; one who says yes joins the
    // hunt already out for it (they go and fight together).
    const joinable = this.active().find((x) => x.boss === id && x.phase !== 'home' && x.phase !== 'deciding');
    if (joinable) return this.join(joinable, e, how);
    const hunt = { n: ++this.n, boss: id, leader: e.id, members: [e.id], how, phase: 'deciding', day: this.day, t: this.now, since: this.now, log: [], fled: [], dead: [], downAt: {}, fleeAsked: {}, soul: null, soulAsked: false, edgeUntil: 0, prepUntil: 0, done: false, outcome: null };
    this.list.push(hunt);
    this.say(hunt, `You urged ${shortName(e)} against ${theName(id)}${how === 'dream' ? ' in a dream' : how === 'words' ? ' from the stones' : ''}.`);
    this.emit(hunt);
    const score = this.will(e, id, how);
    hunt.score = score;
    const offline = score >= GO_AT;
    const fixed = score < CLAUDE_BAND[0] || score > CLAUDE_BAND[1];
    const finish = (r, by) => {
      if (hunt.phase !== 'deciding') return;
      let go = offline;
      if (r && !fixed) go = r.choice === 'go';
      this.decided(hunt, e, go, r && by === 'claude' ? r : null, by);
    };
    const task = `Something old in the stones, a power that put ${this.god.giftOf(e)?.share || 0}% of itself into your hands, wants you to go and face ${theName(id)} (${BOSSES[id]?.title || 'a great one of the land'}) at its lair${how === 'dream' ? ' (it came to you in a dream)' : how === 'words' ? ' (it spoke from the old stones)' : ''}. ${this.vesselOf(e.id).kills ? `You have already helped kill ${this.vesselOf(e.id).kills} of the great ones. ` : ''}Your faith in it: ${Math.round(this.god.faith.of(e.id).faith)} of 100. Will you go ("go") or refuse ("refuse")?`;
    const p = askChoice(this.god, e, { task, choices: ['go', 'refuse'] });
    if (!this.game.brain?.providers?.current?.()) finish(null, 'offline');
    else p.then((r) => finish(r, r ? 'claude' : 'offline'), () => finish(null, 'offline'));
    // Never wait forever.
    hunt.decideBy = this.now + 1;
    return { ok: true, hunt };
  }

  decided(hunt, e, go, r, by) {
    const id = hunt.boss;
    const name = shortName(e);
    const off = go
      ? { thought: `If the stones want ${theName(id)} dead, I will go. I can feel it in my hands.`, say: `I'll go. ${bossName(id)}… I'll face it.` }
      : { thought: `Face ${theName(id)}? Not for any voice in the stones. Not yet.`, say: 'No. Not that. Ask me something else.' };
    const rec = { id: e.id, feeling: go ? 'awe' : 'fear', thought: r?.thought || off.thought, say: r?.say || off.say, by: r ? 'claude' : 'offline', kind: 'hunt', t: this.now };
    this.god.thoughts.set(e.id, rec);
    safe(() => (typeof e.say === 'function' ? e.say(rec.say, { kind: 'say' }) : null));
    this.game.bus?.emit('god_hunt_decided', { n: hunt.n, id: e.id, boss: id, go, by: rec.by });
    if (!go) {
      this.refusedAt[`${e.id}:${id}`] = this.now;
      this.end(hunt, 'refused', `${name} would not go against ${theName(id)}.`);
      return;
    }
    hunt.phase = 'prepare';
    hunt.prepUntil = this.now + PREP_SECONDS;
    // Fix round 2 (§55.3): alone, they go if their own odds say they win (the god's healing
    // counted when they can count on it); otherwise they ask friends, who come over first.
    const solo = this.soloOdds(e, id);
    hunt.solo = { odds: solo.odds, heal: !!solo.heal.counts, tAlive: solo.tAlive, tKill: solo.tKill };
    if (solo.odds >= ALONE_AT) {
      hunt.alone = true;
      hunt.odds = Math.round((solo.odds / ALONE_AT) * ODDS_AT * 100) / 100;
      hunt.heal = !!solo.heal.counts;
      this.say(hunt, `${name} will go against ${theName(id)} alone. They go home first, for their gear.`, 'good');
      this.god.thoughts.set(e.id, { id: e.id, feeling: 'awe', thought: solo.heal.counts ? `Alone, but the stones are with me. The stones will close my wounds. ${bossName(id)} can be beaten.` : `Alone. I can take ${theName(id)}: I have the strength for it.`, say: solo.heal.counts ? 'Alone, but not alone. The stones are with me.' : `I'll face ${bossName(id)} myself.`, by: rec.by, kind: 'hunt', t: this.now, odds: solo.odds });
      safe(() => this.god.gossip?.('god_hunt_out', e.id, { beast: bossName(id) }));
      this.emit(hunt);
      return;
    }
    this.say(hunt, `${name} will not face ${theName(id)} alone. They ask others to come.`, 'good');
    safe(() => this.god.gossip?.('god_hunt_out', e.id, { beast: bossName(id) }));
    this.findCompanion(hunt, e);
    if ((hunt.coming || []).length) {
      hunt.gatherUntil = this.now + GATHER_SECONDS;
      hunt.prepUntil = Math.max(hunt.prepUntil, hunt.gatherUntil);
      this.god.thoughts.set(e.id, { id: e.id, feeling: 'awe', thought: `Not alone against ${theName(id)}. ${hunt.coming.map((x) => shortName(this.game.entities.get(x) || { id: x })).join(' and ')} said they would come. When they are here, we will see.`, say: 'Come quickly. We go together or not at all.', by: 'offline', kind: 'hunt', t: this.now });
      this.emit(hunt);
      return;
    }
    if (this.tooWeak(hunt)) {
      this.refuseWeak(hunt, e, true);
      return;
    }
    this.emit(hunt);
  }

  // Too weak, when the friends have come (or nobody would): they stay home.
  refuseWeak(hunt, e, nobody = false) {
    const id = hunt.boss;
    const name = shortName(e);
    const alone = hunt.members.length === 1;
    for (const m of this.members(hunt)) this.god.thoughts.set(m.id, { id: m.id, feeling: 'fear', thought: alone ? `Not alone against ${theName(id)}, and nobody would come. ${bossName(id)} would tear me apart on my own.` : `There are not enough of us for ${theName(id)}. We would only die there.`, say: alone ? 'Not alone. Not against that.' : 'Not enough of us. Not yet.', by: 'offline', kind: 'hunt', t: this.now });
    for (const m of this.members(hunt)) this.refusedAt[`${m.id}:${id}`] = this.now;
    void nobody;
    this.end(hunt, 'refused', alone ? `${name} would not go against ${theName(id)} alone, and nobody would go with them.` : `${this.names(hunt)} judged ${theName(id)} too strong for them and stayed home.`);
  }

  // Sent to join a hunt already out (item 23): they decide by their own will; yes, they go.
  join(h, e, how = 'card') {
    const score = this.will(e, h.boss, how);
    const go = score >= GO_AT;
    const name = shortName(e);
    const off = go ? { thought: `${this.names(h)} ${this.verb(h, 'is', 'are')} going after ${theName(h.boss)}. I'll stand with them.`, say: `Wait for me. I'm coming.` } : { thought: `Join them against ${theName(h.boss)}? Not me. Not this.`, say: 'No. Not that one.' };
    this.god.thoughts.set(e.id, { id: e.id, feeling: go ? 'awe' : 'fear', thought: off.thought, say: off.say, by: 'offline', kind: 'hunt', t: this.now });
    safe(() => e.say?.(off.say, { kind: 'say' }));
    this.game.bus?.emit('god_hunt_decided', { n: h.n, id: e.id, boss: h.boss, go, by: 'offline', joined: true });
    if (!go) {
      this.refusedAt[`${e.id}:${h.boss}`] = this.now;
      this.say(h, `${name} would not join the hunt for ${theName(h.boss)}.`);
      return { ok: true, hunt: h, joined: false };
    }
    if (!h.members.includes(e.id)) h.members.push(e.id);
    if (e.r) e.r.key = null; // their day is read again at once: the hunt, not what they were doing
    if (h.phase === 'travel' || h.phase === 'edge' || h.phase === 'fight') {
      this.gear(e, true);
      if (e.r) e.r.key = null;
    }
    if (h.phase === 'fight') {
      const b = this.game.bosses?.get?.(h.boss);
      if (b) this.engage(h, e, b);
    }
    this.say(h, `${name} joins the hunt for ${theName(h.boss)}.`, 'good');
    this.emit(h);
    return { ok: true, hunt: h, joined: true };
  }

  // Words at the shrine or a dream that name a great one and an act: an urging.
  heard(e, text, how) {
    const id = bossInWords(text);
    if (!id || !HUNT_VERBS.test(String(text)) || WARNING.test(String(text).replace(/[’`]/g, "'"))) return null;
    if (!this.canSend(e, id).ok) return null;
    return this.send(e, id, how);
  }

  // Danger sense and company (§51.4; the author: "he doesn't sense the danger … he would consider
  // taking a ride with someone"; "no more than two would agree to go"). They weigh the great
  // one's danger against their own strength and ask others, the strongest and dearest first, until
  // the group is strong enough or nobody else will come (up to GROUP_MAX). Each asked decides by
  // faith, nerve and bond, and by how strong the group already is. A group still far too weak for
  // it does not set out at all: nobody goes against a great one only because they were given power.
  groupStrength(h) {
    return this.teamStrength(this.members(h, standing));
  }

  // Who is in it and who is on the way to them (fix round 2: friends asked come over first).
  party(h) {
    return [...this.members(h, standing), ...(h.coming || []).map((id) => this.game.entities.get(id)).filter((e) => e && standing(e))];
  }

  teamStrength(list, id = null, heal = null) {
    const P = this.god.prowess;
    // Fix round 1's DANGER was measured without each great one's hide: a group is weighed the same way
    // (what they have learned of it still counts).
    const sum = list.reduce((n, o) => n + (P?.strength?.(o, id, { hide: false }) ?? 1), 0);
    const held = list.some((o) => (this.god.giftsOf?.(o) || []).some((x) => x.power === 'healing' || x.power === 'ward'));
    // Fix round 2: the god's healing, when it can be counted on, stands in for a healer and adds.
    if (heal?.counts) return sum * healMul(heal.touches, list.length);
    return held ? sum : sum * UNSUPPORTED;
  }

  findCompanion(hunt, e) {
    const g = this.game;
    const cands = this.god.people().filter((p) => p !== e && !hunt.members.includes(p.id) && this.god.faith.can(p) && !isMinor(g, p) && standing(p) && p.state !== 'sleep' && !this.huntOf(p));
    const score = (p) => {
      const fr = this.god.faith.peek(p.id);
      if (!fr) return -1;
      let s = fr.faith / 100 + (this.god.giftOf(p) ? 0.3 : 0) + (p.isGuard || p.profile?.hunter ? 0.2 : 0) + (AWE.has(p.id) ? 0.1 : 0) - (FEAR.has(p.id) ? 0.3 : 0) - (fr.fear || 0) / 150;
      if (fr.stance !== 'follower' && fr.stance !== 'believer') s -= 0.4;
      // Step 7: who comes is whose bond it is: kin and friends go with them, an enemy will not.
      s += 0.45 * warmth(this.god, p.id, e.id) + (kinIds(this.god, e.id).has(p.id) ? 0.1 : 0);
      s += 0.05 * ((this.god.prowess?.strength?.(p) ?? 1) - 1);
      return s;
    };
    const ranked = cands.map((p) => [p, score(p)]).sort((x, y) => y[1] - x[1]);
    const came = [];
    for (const [p, s0] of ranked) {
      if (hunt.members.length + (hunt.coming || []).length >= GROUP_MAX) break;
      const party = this.party(hunt);
      const o = this.odds(party, hunt.boss);
      const odds = o.odds / o.at;
      if (odds >= 1.25 && party.length > 1) break; // strong enough
      // A bigger, stronger group makes it easier to say yes.
      const s = s0 + Math.min(0.3, (party.length - 1) * 0.08) + (odds - 0.6) * 0.2;
      if (s < 0.45) continue;
      const yes = s >= 0.75 || this.rand() < (s - 0.45) * 2;
      if (!yes) {
        this.god.minds?.think?.(p, { kind: 'hunt', feeling: 'fear', offline: { thought: `${shortName(e)} asked me to go against ${theName(hunt.boss)} with them. I couldn't.`, say: `I can't, ${shortName(e)}. I'm sorry.` }, quiet: true });
        continue;
      }
      // They come over first (GATHER_SECONDS): the group is weighed when they are there.
      (hunt.coming ||= []).push(p.id);
      if (p.r) p.r.key = null;
      came.push(p);
      this.god.minds?.think?.(p, { kind: 'hunt', feeling: 'awe', offline: { thought: `${shortName(e)} won't go alone. Not while I can stand.`, say: `I'm coming with you, ${shortName(e)}.` }, prompt: `${shortName(e)} is going to face ${theName(hunt.boss)} for the old power in the stones, and asked you to come. You said yes.`, quiet: came.length > 2 });
    }
    const all = this.party(hunt);
    hunt.alone = all.length === 1;
    const o = this.odds(all, hunt.boss);
    hunt.odds = Math.round((o.odds / o.at) * ODDS_AT * 100) / 100; // on fix round 1's scale (tooWeak: under ODDS_AT)
    hunt.heal = !!o.heal?.counts;
    if (came.length) this.say(hunt, `${shortName(e)} asked ${came.map(shortName).join(', ').replace(/, ([^,]*)$/, ' and $1')} to come; ${came.length > 1 ? 'they are' : 'they are'} on their way.`);
    return came[0] || null;
  }

  // Too weak a group for it: they do not go (danger sense, §51.4).
  tooWeak(hunt) {
    return (hunt.odds ?? this.groupStrength(hunt) / (DANGER[hunt.boss] || 10)) < ODDS_AT;
  }

  // ---------------------------------------------------------------- the god's hand

  go(n) {
    const h = this.get(n);
    if (!h || h.phase !== 'edge') return { ok: false, reason: 'not_ready' };
    h.edgeUntil = this.now;
    return { ok: true };
  }

  callBack(n) {
    const h = this.get(n);
    if (!h || h.done) return { ok: false, reason: 'none' };
    if (h.phase === 'fight') {
      for (const id of h.members) {
        const e = this.game.entities.get(id);
        if (e && standing(e)) this.flee(h, e, 'called');
      }
      this.lost(h, 'called');
      return { ok: true };
    }
    this.home(h, 'called', `You called ${this.names(h)} home.`);
    return { ok: true };
  }



  // ---------------------------------------------------------------- days

  entryFor(npc, base, hour) {
    const h = this.huntOf(npc);
    if (!h || h.done) return null;
    void hour;
    // Fix round 2: asked to come along, they walk over to whoever asked them.
    if ((h.coming || []).includes(npc.id) && !h.members.includes(npc.id)) {
      const lead = this.game.entities.get(h.leader);
      if (lead) return { activity: 'hunt', at: lead.profile?.home || npc.profile?.home, spot: { x: lead.x + 14, y: lead.y + 6 }, face: { x: lead.x, y: lead.y }, vl: `god-hunt-gather-${h.n}-${Math.round(lead.x / 64)}-${Math.round(lead.y / 64)}`, doing: `going over to ${shortName(lead)}: asked to face ${theName(h.boss)} with them` };
    }
    if (h.fled.includes(npc.id) || h.phase === 'home' || h.phase === 'prepare') {
      return { activity: h.phase === 'prepare' ? 'rest' : 'rest', at: npc.profile?.home, vl: `god-hunt-home-${h.n}`, doing: h.phase === 'prepare' ? `getting ready to face ${theName(h.boss)}` : `coming home from ${theName(h.boss)}` };
    }
    if (h.phase === 'deciding') return null;
    const gs = h.phase === 'travel' ? this.gateSpot(h, npc) : null;
    if (gs) return { activity: 'hunt', at: npc.profile?.home, spot: gs.spot, face: gs.face, vl: `god-hunt-gate-${h.n}-${gs.step}`, doing: gs.doing };
    const spot = this.edgeSpot(h, npc);
    if (!spot) return null;
    const doing = h.phase === 'travel' ? `on the road to ${theName(h.boss)}` : h.phase === 'edge' ? `at the edge of ${theNames(h.boss)} ground` : `fighting ${theName(h.boss)}`;
    const a = this.arena(h.boss);
    return { activity: 'hunt', at: npc.profile?.home, spot, face: a ? { x: a.x, y: a.y } : null, vl: `god-hunt-${h.n}`, doing };
  }

  // ---------------------------------------------------------------- the gate (item 15)

  thing(id) {
    return safe(() => this.game.objects?.get?.(id)) || safe(() => this.game.entities?.get?.(id)) || null;
  }

  gateOf(h) {
    const G = GATES[h.boss];
    if (!G) return null;
    const door = this.thing(G.door);
    if (!door || door.removed || !door.state?.locked) return null;
    return { G, door };
  }

  carriesKey(e, key) {
    return !!e?.inventory?.has?.(key, 1);
  }

  // The plan for a locked gate: 'key' (someone carries it), 'fetch' (from the chest, Varek's
  // ground safe), or 'force'.
  gatePlan(h) {
    const gd = this.gateOf(h);
    if (!gd) return null;
    if (h.gate && h.gate.mode !== 'fetch') return h.gate;
    const holder = this.members(h, standing).find((e) => this.carriesKey(e, gd.G.key));
    if (holder) return (h.gate = { mode: 'key', by: holder.id });
    if (h.gate?.mode === 'fetch') return h.gate;
    const chest = this.thing(gd.G.chest);
    const inGround = chest && this.game.god?.great && Object.entries(this.game.god.great.zones || {}).some(([bid, z]) => !this.game.bosses?.isDefeated?.(bid) && Math.hypot(chest.x - z.x, chest.y - z.y) <= z.r + 24);
    if (chest && chest.inventory?.has?.(gd.G.key, 1) && !inGround) return (h.gate = { mode: 'fetch', by: h.leader });
    return (h.gate = { mode: 'force', since: null });
  }

  // Where they walk while the gate is shut. -> { spot, face, doing, step } or null
  gateSpot(h, npc) {
    const gd = this.gateOf(h);
    if (!gd) return null;
    const plan = this.gatePlan(h);
    const door = gd.door;
    const front = { x: door.x + (h.members.indexOf(npc.id) - 1) * 10, y: door.y - 22 };
    if (plan?.mode === 'fetch' && plan.by === npc.id && !this.carriesKey(npc, gd.G.key)) {
      const chest = this.thing(gd.G.chest);
      return { spot: { x: chest.x, y: chest.y + 16 }, face: { x: chest.x, y: chest.y }, doing: `fetching the ruins key from ${chest.name?.toLowerCase() || 'the chest'}`, step: 'chest' };
    }
    return { spot: front, face: { x: door.x, y: door.y }, doing: plan?.mode === 'force' ? 'forcing the old ruins gate' : 'at the ruins gate', step: 'gate' };
  }

  // Each half second of the road: take the key, open the gate, or break the lock.
  gateStep(h) {
    const gd = this.gateOf(h);
    if (!gd) return false;
    const plan = this.gatePlan(h);
    const door = gd.door;
    if (plan.mode === 'fetch') {
      const e = this.game.entities.get(plan.by);
      const chest = this.thing(gd.G.chest);
      if (e && chest && !this.carriesKey(e, gd.G.key) && Math.hypot(e.x - chest.x, e.y - chest.y) < 34) {
        if (chest.inventory?.has?.(gd.G.key, 1)) {
          chest.inventory.remove(gd.G.key, 1);
          if (!e.inventory) e.inventory = new Inventory();
          e.inventory.add(gd.G.key, 1);
          this.say(h, `${shortName(e)} found the ruins key in the bandit chest.`, 'good');
          h.gate = { mode: 'key', by: e.id };
          if (e.r) e.r.key = null;
        } else h.gate = { mode: 'force', since: null };
      }
    }
    const near = this.members(h, standing).filter((e) => Math.hypot(e.x - door.x, e.y - door.y) < 44);
    const holder = near.find((e) => this.carriesKey(e, gd.G.key));
    if (holder) {
      safe(() => door.open(holder));
      if (!door.state.locked) this.say(h, `${shortName(holder)} opened the ruins gate with the key.`, 'good');
    } else if (h.gate?.mode === 'force' && near.length) {
      h.gate.since = h.gate.since ?? this.now;
      if (this.now - h.gate.since >= FORCE_SECONDS) {
        door.state.locked = false;
        safe(() => door.open(near[0]));
        this.say(h, `${this.names(h)} broke the rusted lock of the ruins gate.`, 'good');
        this.game.bus?.emit('god_gate_forced', { n: h.n, door: door.id });
      }
    }
    if (!door.state.locked) {
      safe(() => door.open(near[0] || null));
      h.spots = {};
      for (const e of this.members(h)) if (e.r) e.r.key = null;
      this.game.bus?.emit('god_gate_open', { n: h.n, door: door.id });
      return false;
    }
    return true;
  }

  // A walkable point outside the arena, toward the vale (each member a step apart).
  edgeSpot(h, npc) {
    h.spots = h.spots || {};
    if (h.spots[npc.id]) return h.spots[npc.id];
    const a = this.arena(h.boss);
    if (!a) return null;
    const g = this.game;
    const vx = 80 * TILE;
    const vy = 60 * TILE;
    const base = Math.atan2(vy - a.y, vx - a.x);
    const i = h.members.indexOf(npc.id);
    for (let k = 0; k < 24; k++) {
      const ang = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.22 + i * 0.12;
      const r = a.r + 34 + (k > 12 ? 24 : 0);
      const x = a.x + Math.cos(ang) * r;
      const y = a.y + Math.sin(ang) * r;
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(y / TILE);
      const bad = safe(() => (g.map?.inBounds && !g.map.inBounds(tx, ty)) || g.map?.isWater?.(tx, ty) || g.isBlockedTile?.(tx, ty, npc), true);
      if (!bad) return (h.spots[npc.id] = { x, y });
    }
    return (h.spots[npc.id] = { x: a.x + Math.cos(base) * (a.r + 34), y: a.y + Math.sin(base) * (a.r + 34) });
  }

  holds(npc) {
    const h = this.huntOf(npc);
    return !!h && (h.phase === 'fight' || h.phase === 'edge' || h.phase === 'travel') && !h.fled.includes(npc.id);
  }

  members(h, filter = living) {
    return h.members.map((id) => this.game.entities.get(id)).filter((e) => e && filter(e));
  }
  verb(h, one, many) {
    return h.members.length > 1 ? many : one;
  }
  names(h) {
    const list = h.members.map((id) => this.game.entities.get(id)).filter(Boolean).map(shortName);
    return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || 'them';
  }

  update(dt) {
    this.t += dt;
    if ((this._tick = (this._tick || 0) + dt) < 0.5) return;
    this._tick = 0;
    for (const h of this.list) {
      if (h.done) continue;
      safe(() => this.step(h));
      if (h.phase === 'fight') safe(() => this.fightTick(h));
    }
    // Keep the list short: the last eight that are done.
    const done = this.list.filter((h) => h.done);
    if (done.length > 8) this.list = this.list.filter((h) => !h.done || done.slice(-8).includes(h));
  }

  step(h) {
    const g = this.game;
    const now = this.now;
    // Everyone gone: it is over.
    if (!this.members(h).length && h.phase !== 'fight') return this.end(h, h.dead.length ? 'dead' : 'gone', `${this.names(h)}: the hunt is over.`);
    if (h.phase === 'deciding') {
      if (now > (h.decideBy ?? 0) + REACT_LIMIT_MS / 1000 + 2) {
        const e = g.entities.get(h.leader);
        if (e) this.decided(h, e, (h.score ?? 0) >= GO_AT, null, 'offline');
      }
      return;
    }
    if (h.phase === 'prepare') {
      // Fix round 2 (§55.3): the friends asked come over; who is there when the time is up joins.
      if ((h.coming || []).length) {
        const lead = g.entities.get(h.leader);
        for (const id of [...h.coming]) {
          const p = g.entities.get(id);
          if (!p || !standing(p)) {
            h.coming = h.coming.filter((x) => x !== id);
            continue;
          }
          if ((lead && Math.hypot(p.x - lead.x, p.y - lead.y) < 72) || now >= (h.gatherUntil ?? 0)) {
            h.coming = h.coming.filter((x) => x !== id);
            if (!h.members.includes(id)) h.members.push(id);
            if (p.r) p.r.key = null;
            if (lead && Math.hypot(p.x - lead.x, p.y - lead.y) < 72) this.say(h, `${shortName(p)} came over to ${shortName(lead)}.`);
          }
        }
        if (h.coming.length) return;
        // Everyone asked is here (or the time is up): now they weigh it together.
        const party = this.members(h, standing);
        const o = party.length > 1 ? this.partyOdds(party, h.boss, h.leader) : this.odds(party, h.boss);
        h.odds = Math.round((o.odds / o.at) * ODDS_AT * 100) / 100;
        h.heal = !!o.heal?.counts;
        h.alone = h.members.length === 1;
        if (this.tooWeak(h)) {
          if (lead) this.refuseWeak(h, lead);
          else this.end(h, 'refused', `${this.names(h)} stayed home.`);
          return;
        }
        this.say(h, `${this.names(h)} will go together against ${theName(h.boss)}.`, 'good');
        h.prepUntil = Math.max(h.prepUntil, now + 4);
        this.emit(h);
        return;
      }
      if (now >= h.prepUntil) {
        for (const e of this.members(h)) this.gear(e, true);
        h.phase = 'travel';
        h.travelSince = now;
        this.say(h, `${this.names(h)} set out for ${theName(h.boss)}.`);
        this.emit(h);
        for (const e of this.members(h)) if (e.r) e.r.key = null; // their day turns to the road now
      }
      return;
    }
    if (h.phase === 'travel') {
      if (this.gateStep(h)) return; // the gate is still shut (item 15)
      const up = this.members(h, standing);
      const there = up.filter((e) => {
        const sp = this.edgeSpot(h, e);
        return sp && Math.hypot(e.x - sp.x, e.y - sp.y) < 56;
      });
      if (up.length && there.length === up.length) {
        // Greyjaw keeps the dark: they wait for dusk.
        const b = g.bosses?.get?.(h.boss);
        if (BOSSES[h.boss]?.night && b?.mode === 'hidden') {
          if (!h.waitSaid) {
            h.waitSaid = true;
            this.say(h, `${this.names(h)} ${this.verb(h, 'waits', 'wait')} at ${theNames(h.boss)} den for dusk.`);
          }
          return;
        }
        h.phase = 'edge';
        h.edgeUntil = now + EDGE_SECONDS;
        this.heardOf = { ...(this.heardOf || {}), [h.boss]: true };
        this.say(h, `${this.names(h)} ${this.verb(h, 'stands', 'stand')} at the edge of ${theNames(h.boss)} ground. They go in when they are ready, or now if you say so.`, 'warn');
        this.emit(h);
      } else if (now - (h.travelSince ?? now) > GIVE_UP_DAYS * DAY_SECONDS) this.home(h, 'lost_way', `${this.names(h)} never found ${theNames(h.boss)} lair and turned for home.`);
      return;
    }
    if (h.phase === 'edge') {
      if (h.truce) return this.home(h, 'truce', `${this.names(h)} ${this.verb(h, 'turns', 'turn')} for home: ${theName(h.boss)} made a bargain.`);
      if (now >= h.edgeUntil) this.startFight(h);
      return;
    }
    if (h.phase === 'fight') {
      const b = g.bosses?.get?.(h.boss);
      if (!b || b.removed || g.bosses?.isDefeated?.(h.boss)) {
        if (!h.won) this.lost(h, 'ended');
        return;
      }
      // They are in its ground and it roams (it calmed while they came back in): it fights again.
      if (b.mode === 'idle' && this.members(h, standing).some((e) => !h.fled.includes(e.id))) this.god.great?.engage?.(b, this.members(h, standing)[0]);
      return;
    }
    if (h.phase === 'home') {
      const back = this.members(h).every((e) => {
        const hm = safe(() => g.locations?.get?.(e.profile?.home)?.center);
        return !hm || Math.hypot(e.x - hm.x, e.y - hm.y) < 160;
      });
      if (back || now - (h.homeSince ?? now) > DAY_SECONDS / 2) this.end(h, h.outcome || 'home', null);
    }
  }

  startFight(h) {
    const g = this.game;
    const up = this.members(h, standing);
    if (!up.length) return this.home(h, 'gone', null);
    // Fix round 1 (§51.1): a great one is always out in its ground; going in starts its fight
    // (or joins the one it is already in), whatever else is fighting elsewhere.
    const b = g.bosses?.get?.(h.boss);
    if (!b || b.removed || g.bosses?.isDefeated?.(h.boss)) return this.home(h, 'gone', `${theName(h.boss)} is not there.`);
    if (b.mode === 'hidden' && BOSSES[h.boss]?.night) {
      h.edgeUntil = this.now + 10; // Greyjaw sleeps: they wait for dusk
      return;
    }
    if (b.mode !== 'fight') this.god.great?.engage?.(b, up[0]);
    h.phase = 'fight';
    h.fightSince = this.now;
    for (const e of up) this.engage(h, e, b);
    this.say(h, `${this.names(h)} ${this.verb(h, 'goes', 'go')} in against ${theName(h.boss)}.`, 'warn');
    this.emit(h);
  }

  engage(h, e, b) {
    const a = this.arena(h.boss) || b.arena;
    // Fix round 1 (item 20): a healer or a warden goes in behind the others and helps.
    const role = roleOf(e);
    if (role === 'healer' || role === 'warden') {
      if (e.mode !== 'support') {
        safe(() => e.walker?.stop?.());
        e.mode = 'support';
        e._support = null;
      }
      return;
    }
    safe(() => e.startFight?.(b, { anchor: { x: a.x, y: a.y }, leash: a.r + 220 }));
  }

  // Their own numbers, once, before the first bonus (saved: a load starts from them).
  base(e) {
    if (!e?.id) return null;
    if (!this.bases[e.id]) this.bases[e.id] = { maxHp: (e.maxHp || 0) - (e._vessel?.hp || 0) - (e._huntBody?.add || 0), atk: (e.atk || 0) - (e._vessel?.atk || 0) - (e.huntGear?.atk || 0), def: (e.def || 0) - (e._vessel?.def || 0) - (e.huntGear?.def || 0) };
    return this.bases[e.id];
  }

  gear(e, on) {
    if (on) this.base(e);
    if (on && !e.huntGear) {
      const gear = gearFor(e);
      e.huntGear = gear;
      e.atk = (e.atk || 0) + gear.atk;
      e.def = (e.def || 0) + gear.def;
    } else if (!on && e.huntGear) {
      e.atk = (e.atk || 0) - e.huntGear.atk;
      e.def = (e.def || 0) - e.huntGear.def;
      e.huntGear = null;
    }
  }

  // ---------------------------------------------------------------- the fight

  hunterIn(e) {
    if (!e || e.type !== 'actor') return null;
    const h = this.huntOf(e);
    if (!h || h.phase !== 'fight' || h.fled.includes(e.id)) return null;
    return h;
  }

  // Fix round 1 (§51.6): there are no champion's numbers. Kept so old callers read 1.
  damageMul() {
    return 1;
  }

  // A hunter standing off the great one's ground: they must close in (use.js giftHoldsRange).
  outsideArena(e) {
    const h = this.hunterIn(e);
    if (!h) return false;
    const a = this.arena(h.boss);
    return !!a && Math.hypot(e.x - a.x, e.y - a.y) > a.r * 0.85;
  }

  // No mending, no body of the god's on a hunt (§51.6): what heals them is a healer.
  regenOf() {
    return 0;
  }
  body() {}

  // Each half second of a hunt's fight (hunts.update): flee or stand, the end of it.
  fightTick(h) {
    if (!h || h.done) return;
    const g = this.game;
    const b = g.bosses?.get?.(h.boss);
    if (!b) return;
    const a = this.arena(h.boss) || b.arena;
    void a;
    const now = this.now;
    const fighters = this.members(h).filter((e) => !h.fled.includes(e.id));
    for (const e of fighters) {
      if (standing(e)) {
        delete h.downAt[e.id];
        if ((e.mode !== 'fight' || e.fightTarget !== b) && e.mode !== 'support') this.engage(h, e, b);
        // Fix round 1: someone who cannot get into its ground (no way through) gives up in time.
        const za = this.arena(h.boss);
        // Someone striking it from range (a bolt, a fire) or standing back to heal is not shut out.
        const striking = now - (b.struckAt?.[e.id] ?? -99) < 12;
        const out = za && e.mode !== 'support' && !striking && Math.hypot(e.x - b.x, e.y - b.y) > 140 && Math.hypot(e.x - za.x, e.y - za.y) > za.r + 10;
        h.outSince = h.outSince || {};
        if (!out) delete h.outSince[e.id];
        else if ((h.outSince[e.id] = h.outSince[e.id] ?? now) && now - h.outSince[e.id] > 30) {
          this.say(h, `${shortName(e)} could find no way onto ${theNames(h.boss)} ground.`, 'warn');
          this.flee(h, e, 'spent');
          continue;
        }
        // Wounded: stand or run (their nature; Claude when it answers in time).
        const frac = e.maxHp > 0 ? e.hp / e.maxHp : 1;
        if (frac < FLEE_AT && !h.fleeAsked[e.id]) this.askFlee(h, e, b);
        else if (h.fleeAsked[e.id] === 'pending' && frac < FLEE_AT * 0.5) this.fleeDecide(h, e, null);
        // Near the end, those who stood think again (offline: only the bravest stay).
        else if (h.fleeAsked[e.id] === 'stand' && frac < FLEE_AT * 0.35 && !h.lastStand?.[e.id]) {
          (h.lastStand = h.lastStand || {})[e.id] = true;
          if (this.fleeWill(h, e) < 1.5) this.flee(h, e, 'wounded');
        }
        continue;
      }
      // Fallen in its ground: god/great.js keeps the rule (a friend standing covers them).
    }
    // Nobody standing: lost. Too long: they are spent, and come home.
    if (!fighters.some(standing)) this.lost(h, 'down');
    else if (now - (h.fightSince ?? now) > FIGHT_MAX) {
      // A great one that shrugs off the gift (the Thundercrown and lightning): said plainly.
      if (b.hp / b.maxHp > 0.65) {
        const gp = this.members(h, standing).map((e) => this.god.giftOf(e)?.power).find(Boolean);
        this.say(h, `${cap(theName(h.boss))} shrugs off ${gp ? `your ${this.god.powerOf?.(gp)?.name?.toLowerCase() || 'power'}` : 'their blows'}: it would take more than this.`, 'warn');
      }
      for (const e of this.members(h, standing)) if (!h.fled.includes(e.id)) this.flee(h, e, 'spent');
      this.lost(h, 'spent');
    }
  }

  askFlee(h, e, b) {
    h.fleeAsked[e.id] = 'pending';
    const others = this.members(h, standing).filter((o) => o !== e && !h.fled.includes(o.id)).length;
    const task = `You are fighting ${theName(h.boss)} for the old power in the stones, and you are badly hurt (${Math.round((e.hp / e.maxHp) * 100)}% of your strength). ${others ? `${others} still fight beside you.` : 'You are alone.'} The great one has ${Math.round((b.hp / b.maxHp) * 100)}% of its strength. Do you run for home ("flee") or stand ("stand")?`;
    if (!this.game.brain?.providers?.current?.()) return this.fleeDecide(h, e, null);
    askChoice(this.god, e, { task, choices: ['flee', 'stand'] }).then((r) => {
      if (h.fleeAsked[e.id] === 'pending' && !h.done && standing(e)) this.fleeDecide(h, e, r);
    }, () => this.fleeDecide(h, e, null));
  }

  fleeWill(h, e) {
    const fr = this.god.faith.of(e.id);
    const b = this.game.bosses?.get?.(h.boss);
    let s = fr.faith / 100 + ((this.god.giftOf(e)?.share || 0) / 100) * 0.5 + this.vesselOf(e.id).kills * 0.1;
    if (AWE.has(e.id)) s += 0.2;
    if (FEAR.has(e.id)) s -= 0.3;
    if (this.members(h, standing).some((o) => o !== e && !h.fled.includes(o.id))) s += 0.15;
    if (b && b.hp / b.maxHp < 0.3) s += 0.25;
    s -= (fr.fear || 0) / 200;
    return s;
  }

  fleeDecide(h, e, r) {
    if (h.fleeAsked[e.id] !== 'pending') return;
    const s = this.fleeWill(h, e);
    const offlineStand = s >= 1.0;
    let stand = offlineStand;
    if (r && s >= 0.6 && s <= 1.4) stand = r.choice === 'stand';
    if (e.hp / e.maxHp < 0.12 && s < 1.4) stand = false; // nobody stands at the very end but the bravest
    h.fleeAsked[e.id] = stand ? 'stand' : 'flee';
    const off = stand ? { thought: 'Not yet. Not while it still bleeds.', say: 'I\'m not done!' } : { thought: 'I can\'t. I can\'t hold it.', say: 'Fall back! I have to get out!' };
    this.god.thoughts.set(e.id, { id: e.id, feeling: stand ? 'awe' : 'fear', thought: r?.thought || off.thought, say: r?.say || off.say, by: r ? 'claude' : 'offline', kind: 'hunt', t: this.now });
    safe(() => e.say?.(r?.say || off.say, { kind: 'shout' }));
    if (!stand) this.flee(h, e, 'wounded');
  }

  flee(h, e, why) {
    if (h.fled.includes(e.id)) return;
    h.fled.push(e.id);
    safe(() => e.endFight?.(e.fightTarget));
    if (e.r) e.r.key = null;
    this.say(h, why === 'called' ? `${shortName(e)} heard you and turned back from ${theName(h.boss)}.` : why === 'spent' ? `${shortName(e)} is spent and falls back from ${theName(h.boss)}.` : `${shortName(e)} fled ${theName(h.boss)}, wounded.`, 'warn');
    this.game.bus?.emit('god_hunt_fled', { n: h.n, id: e.id, boss: h.boss, why });
    safe(() => this.god.gossip?.('god_hunt_fled', e.id, { beast: bossName(h.boss) }));
  }

  // Death is real (the village's own: murder.die, a death nobody in the village did).
  // Someone who came alone (not on a hunt) and fell in a great one's ground (god/great.js).
  dieAlone(e, bossId) {
    const h = { n: 0, boss: bossId, leader: e.id, members: [e.id], dead: [], fled: [], log: [], alone: true };
    this.die(h, e);
  }

  die(h, e) {
    if (h.dead.includes(e.id) || e.dead || isMinor(this.game, e)) return;
    h.dead.push(e.id);
    const g = this.game;
    this.gear(e, false);
    const rec = safe(() => g.murder?.die?.(e, { cause: `boss:${h.boss}`, silent: false, unmarked: false }), null);
    if (!rec) {
      // No murder system (a bare world): they lie dead all the same.
      e.downed = false;
      e.dead = true;
      e.hp = 0;
      e.mode = 'dead';
      e.solid = false;
      safe(() => e.setState?.('dead'));
      g.bus?.emit('death', { entity: e, killer: g.bosses?.get?.(h.boss) || null });
    }
    const name = shortName(e);
    this.say(h, `${name} died fighting ${theName(h.boss)}.`, 'warn');
    g.bus?.emit('god_hunt_dead', { n: h.n, id: e.id, boss: h.boss });
    // Fix round 2, item 5: someone who went alone, unsent (dieAlone: n 0), did not die on the god's
    // errand: no blame on it (the village's own death says the rest).
    if (!h.n) return;
    safe(() => this.god.gossip?.('god_hunt_dead', e.id, { beast: bossName(h.boss) }));
    // Their family grieve and fear what sent them; the faithful doubt a little.
    const kin = this.kinOf(e);
    for (const id of kin) {
      const k = g.entities.get(id);
      if (!k || k.dead || !this.god.faith.can(k)) continue;
      this.god.faith.add(k, -18, 'hunt_death');
      this.god.faith.addFear?.(k, 15);
      this.god.minds?.think?.(k, { kind: 'grief', feeling: 'fear', offline: { thought: `${name} went to face ${theName(h.boss)} for that thing in the stones, and now ${name} is dead.`, say: `${name}… It sent ${name} to die.` }, prompt: `${name}, your family, died fighting ${theName(h.boss)}; they went because the old power in the stones urged them.` });
    }
    // Step 7: the friends who held them dear grieve too, and blame what sent them.
    const dear = safe(() => mourners(this.god, e.id), new Set()) || new Set();
    for (const p of this.god.people()) {
      if (p === e || kin.has(p.id) || !this.god.faith.can(p) || p.dead) continue;
      const fr = this.god.faith.peek(p.id);
      if (dear.has(p.id)) {
        this.god.faith.add(p, -9, 'hunt_death');
        this.god.faith.addFear?.(p, 6);
      } else if (fr && fr.faith > 0 && this.god.regard?.knows?.(p.id) > 0) this.god.faith.add(p, -4, 'hunt_death'); // fix round 2: only those who know of it
    }
  }

  // Family on either side of the bond (tester, step 4: many grown people's own lists are empty).
  kinOf(e) {
    const fam = e?.profile?.family || {};
    const kin = new Set([...(fam.child || []), ...(fam.spouse || []), ...(fam.parent || []), ...(fam.sibling || []), ...(fam.ward || [])]);
    for (const p of this.god.people()) if (p !== e && safe(() => p.isKinOf?.(e.id), false)) kin.add(p.id);
    for (const id of safe(() => kinIds(this.god, e.id), []) || []) kin.add(id); // step 7: the household and the bonds
    return kin;
  }

  // Item 16 (§51.16): followers never take a great one's soul; it is killed outright.
  takeSoul() {
    return { ok: false, reason: 'none' };
  }

  // It fell: a hunt out for it wins, whatever phase it was in (they may meet it on the road, in
  // its widened ground, before they ever stood at the edge: fix round 1).
  onDefeated(p) {
    const h = this.list.find((x) => !x.done && x.phase !== 'home' && x.phase !== 'deciding' && x.boss === p?.id);
    if (!h) return;
    if (h.phase !== 'fight') h.phase = 'fight';
    this.won(h);
  }

  // The kill (§51.1): their vessel grows by it and they gain much (prowess.js), however they came.
  // -> true when it is new for them.
  creditKill(e, bossId) {
    if (!e || e.dead || e.removed || isMinor(this.game, e) || !BOSSES[bossId]) return false;
    const v = this.vessels.get(e.id) || { kills: [], souls: [] };
    if (v.kills.includes(bossId)) return false;
    v.kills.push(bossId);
    this.vessels.set(e.id, v);
    this.applyVessel(e);
    safe(() => this.god.prowess?.gain?.(e, XP_GREAT * (BOSSES[bossId]?.level || 6), 'great'));
    this.game.bus?.emit('god_vessel', { id: e.id, vessel: this.vesselOf(e.id).vessel, boss: bossId });
    return true;
  }

  // Tests, checks and old saves: a person who has these great ones behind them, with the vessel
  // and the experience the kills would have brought.
  grantKills(e, kills) {
    for (const k of kills || []) this.creditKill(e, k);
  }

  // Everyone who struck it in its last fight (god/great.js), sent or not.
  creditAll(bossId, ids) {
    const g = this.game;
    const out = [];
    for (const id of ids || []) {
      const e = g.entities.get(id);
      if (!e || e.dead) continue;
      // (a hunt's own members are credited by its win too: creditKill counts each once)
      if (this.creditKill(e, bossId)) {
        out.push(e);
        this.god.faith?.add?.(e, 4, 'great_killed');
        this.god.minds?.think?.(e, { kind: 'hunt', feeling: 'awe', offline: { thought: `${bossName(bossId)} is down, and I helped bring it down. Nobody sent me.`, say: `${bossName(bossId)} is done!` }, quiet: true });
      }
    }
    if (out.length) {
      const names = out.map(shortName);
      const text = `${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]} brought down ${theName(bossId)}.`;
      this.god.log.push({ t: this.now, day: this.day, id: out[0].id, text, kind: 'hunt' });
      safe(() => g.ui?.toast?.(text, 'good'));
      safe(() => this.god.gossip?.('god_hunt_won', out[0].id, { beast: bossName(bossId) }));
      this.god.levels?.gain?.(15, 'great');
    }
    return out;
  }

  won(h) {
    const g = this.game;
    h.won = true;
    const killers = this.members(h).filter((e) => !h.fled.includes(e.id) && !e.dead);
    for (const e of killers) {
      this.creditKill(e, h.boss);
      this.god.faith.add(e, 10, 'hunt_won');
      if (e.downed) safe(() => g.combat?.revive?.(e, e, 0.3));
      const yielded = !!BOSSES[h.boss]?.yields;
      this.god.minds?.think?.(e, { kind: 'hunt', feeling: 'awe', offline: yielded ? { thought: `${bossName(h.boss)} went down on one knee and walked off his hill. I beat him. I can feel more of it in me now.`, say: `Go, then. And stay gone, ${bossName(h.boss)}.` } : { thought: `${bossName(h.boss)} is dead, and I am still standing. I can feel more of it in me now.`, say: `It's done. ${bossName(h.boss)} is done.` }, prompt: `You and ${killers.length > 1 ? 'the others' : 'nobody else'} just ${yielded ? 'beat (he yielded and walked away alive)' : 'killed'} ${theName(h.boss)} with the power of the old stones in your hands. What do you think, now it is over?` });
    }
    this.god.levels?.gain?.(30, 'hunt', { might: 10 });
    const lead = killers[0];
    if (lead) safe(() => this.god.gossip?.('god_hunt_won', lead.id, { beast: bossName(h.boss) }));
    const person = !!BOSSES[h.boss]?.yields;
    this.say(h, person ? `${this.names(h)} beat ${theName(h.boss)}. He yielded and walked off.` : `${this.names(h)} killed ${theName(h.boss)}.`, 'good');
    g.bus?.emit('god_hunt_won', { n: h.n, boss: h.boss, members: killers.map((e) => e.id), soul: false });
    this.home(h, 'won', null);
  }

  lost(h, why) {
    if (h.phase !== 'fight') return;
    const g = this.game;
    const called = why === 'called';
    // The fallen left behind: the great one ends them; called home, the others carry them out.
    for (const e of this.members(h)) {
      if (!(e.downed || e.mode === 'downed') || e.dead) continue;
      if (why === 'called' && this.members(h, standing).length) safe(() => this.game.combat?.revive?.(e, e, 0.25));
      else if (!h.fled.includes(e.id)) this.die(h, e);
    }
    // The great one keeps its wounds and roams its ground again (god/great.js): no reset.
    for (const e of this.members(h)) {
      if (!called) this.refusedAt[`${e.id}:${h.boss}`] = this.now; // called home is no defeat
      if (e.dead) continue;
      if (called) this.god.minds?.think?.(e, { kind: 'hunt', feeling: 'surprise', offline: { thought: `The stones called me back from ${theName(h.boss)}. Why, when I was still standing?`, say: 'It wants us home. Fall back.' }, quiet: true });
      else this.god.minds?.think?.(e, { kind: 'hunt', feeling: 'fear', offline: { thought: `${bossName(h.boss)} was too much. The stones asked too much of me.`, say: 'We should never have gone.' }, prompt: `You fought ${theName(h.boss)} for the old power in the stones, and ${why === 'spent' ? 'could not bring it down before you were spent' : 'lost'}${h.dead.length ? ', and someone died' : ''}. You are walking home. What do you think?`, quiet: true });
    }
    g.bus?.emit('god_hunt_lost', { n: h.n, boss: h.boss, why, dead: h.dead.slice() });
    void called;
    const hurt = this.members(h).some((e) => !e.dead && e.maxHp > 0 && e.hp / e.maxHp < 0.6);
    const how = hurt ? `${this.verb(h, 'goes', 'go')} home wounded` : `${this.verb(h, 'turns', 'turn')} for home`;
    this.say(h, h.dead.length ? `The hunt for ${theName(h.boss)} is lost.` : called ? `${this.names(h)} came away from ${theName(h.boss)} at your call.` : why === 'spent' ? `${this.names(h)} could not bring ${theName(h.boss)} down, and ${how}.` : `${this.names(h)} lost against ${theName(h.boss)} and ${how}.`, 'warn');
    this.home(h, called ? 'called' : why === 'spent' ? 'spent' : 'lost', null);
  }

  home(h, outcome, text) {
    if (text) this.say(h, text, outcome === 'won' ? 'good' : 'warn');
    h.phase = 'home';
    h.outcome = h.outcome || outcome;
    h.homeSince = this.now;
    for (const e of this.members(h)) {
      safe(() => e.mode === 'fight' && e.endFight?.(e.fightTarget));
      this.body(e, false);
      if (e.r) e.r.key = null;
    }
    this.emit(h);
  }

  end(h, outcome, text) {
    if (text) this.say(h, text, outcome === 'won' ? 'good' : 'warn');
    for (const e of this.members(h)) {
      this.gear(e, false);
      this.body(e, false);
      if (e.r) e.r.key = null;
    }
    h.done = true;
    h.phase = 'done';
    h.outcome = h.outcome || outcome;
    this.emit(h);
  }

  // A vessel is how much of the god a body could hold (step 6 reads it); since fix round 1 it is
  // no strength of its own (§51.6: their strength is their level and the god's gifts). An old
  // save's vessel numbers are taken off.
  applyVessel(e) {
    if (!e) return;
    if (e._vessel) {
      e.maxHp -= e._vessel.hp || 0;
      e.atk = (e.atk || 0) - (e._vessel.atk || 0);
      e.def = (e.def || 0) - (e._vessel.def || 0);
      e.hp = Math.min(e.hp || 0, e.maxHp);
    }
    e._vessel = null;
  }

  // ---------------------------------------------------------------- telling

  say(h, text, kind = 'info') {
    h.log.push({ t: this.now, text });
    if (h.log.length > 12) h.log.shift();
    const g = this.game;
    this.god.log.push({ t: this.now, day: this.day, id: h.leader, text, kind: 'hunt' });
    if (this.god.log.length > 60) this.god.log.shift();
    safe(() => g.ui?.toast?.(text, kind === 'warn' ? 'warn' : kind === 'good' ? 'good' : 'info'));
  }

  emit(h) {
    this.game.bus?.emit('god_hunt', { n: h.n, boss: h.boss, phase: h.phase, outcome: h.outcome || null });
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return {
      n: this.n,
      list: this.list.slice(-12).map((h) => ({ ...h, spots: undefined, soul: null, fleeAsked: {} })),
      vessels: [...this.vessels].map(([id, v]) => ({ id, kills: v.kills.slice(), souls: v.souls.slice() })),
      refusedAt: { ...this.refusedAt },
      truces: { ...this.truces },
      heardOf: { ...(this.heardOf || {}) },
      healedBy: { ...this.healedBy },
      bases: Object.fromEntries(Object.entries(this.bases).map(([k, v]) => [k, { ...v }])),
    };
  }

  deserialize(d) {
    this.list = [];
    this.vessels.clear();
    this.refusedAt = {};
    this.truces = {};
    this.heardOf = {};
    this.healedBy = {};
    if (d?.healedBy && typeof d.healedBy === 'object') for (const [k, v] of Object.entries(d.healedBy)) if (Number(v) > 0) this.healedBy[k] = Math.floor(Number(v));
    if (!d || typeof d !== 'object') return;
    this.n = Number(d.n) || 0;
    const g = this.game;
    for (const v of Array.isArray(d.vessels) ? d.vessels : []) {
      if (!v?.id) continue;
      const e = g.entities?.get?.(v.id);
      if (e && isMinor(g, e)) continue; // never a child, whatever a save says
      const kills = (Array.isArray(v.kills) ? v.kills : []).filter((k) => BOSSES[k]);
      // Item 16: no souls in followers' hands any more (an old save's are let go).
      this.vessels.set(v.id, { kills: [...new Set(kills)], souls: [] });
    }
    for (const h of Array.isArray(d.list) ? d.list : []) {
      if (!h || !BOSSES[h.boss] || !Array.isArray(h.members)) continue;
      const r = { ...h, log: Array.isArray(h.log) ? h.log : [], fled: h.fled || [], dead: h.dead || [], downAt: {}, fleeAsked: {}, spots: {} };
      // A hunt saved mid-fight goes on from the edge (the great one is whole again).
      if (r.phase === 'fight') {
        r.phase = 'edge';
        r.edgeUntil = (g.clock?.t ?? 0) + EDGE_SECONDS;
      }
      if (r.phase === 'deciding') {
        r.done = true;
        r.phase = 'done';
        r.outcome = 'refused';
      }
      this.list.push(r);
    }
    if (d.refusedAt && typeof d.refusedAt === 'object') Object.assign(this.refusedAt, d.refusedAt);
    if (d.truces && typeof d.truces === 'object') for (const [k, v] of Object.entries(d.truces)) if (BOSSES[k] && v) this.truces[k] = { ...v };
    if (d.heardOf && typeof d.heardOf === 'object') for (const k of Object.keys(d.heardOf)) if (BOSSES[k]) this.heardOf[k] = true;
    for (const [k, v] of Object.entries(d.bases || {})) {
      const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);
      if (v && n(v.maxHp) > 0) this.bases[k] = { maxHp: n(v.maxHp), atk: n(v.atk) ?? 0, def: n(v.def) ?? 0 };
    }
  }

  // At begin (and after a load): vessels into bodies, gear back on the road.
  afterBegin() {
    // Back to their own numbers first (whatever a save kept), then the vessel and the road's gear.
    for (const [id, b] of Object.entries(this.bases)) {
      const e = this.game.entities.get(id);
      if (!e) continue;
      e.maxHp = b.maxHp;
      e.atk = b.atk;
      e.def = b.def;
      e.hp = Math.min(e.hp || 0, e.maxHp);
      e._vessel = null;
      e._huntBody = null;
      e.huntGear = null;
    }
    for (const [id] of this.vessels) this.applyVessel(this.game.entities.get(id));
    for (const h of this.active()) if (h.phase === 'travel' || h.phase === 'edge') for (const e of this.members(h)) this.gear(e, true);
  }
}
