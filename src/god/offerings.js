// Offerings and asks (god game, step 3; DESIGN §45.3). An old, forgotten power, but people
// still try to talk to it and bring it things. Pilgrims who pray at the stones may leave an
// offering on the altar slab: bread, a coin, a candle, a hen, a lock of hair, something
// precious. NEVER a child and never a person: there is no such offering, and nothing the god
// does can ask for one. The devout and the desperate bring more, and a big sacrifice costs
// the giver (a hen from a poor house is a week of eggs; the card and their mood show it).
//
// The god sees each offering (the HUD's prayers and the giver's card) and ACCEPTS it (its
// worth feeds might and renown, more for what hurt to give) or REFUSES it (they take it home,
// and feel it). An offering may carry an ASK: heal someone, a good harvest, keep the raiders
// off. An accepted ask stays open for ASK_DAYS: answering it (a healing touch or a Healing
// gift, the fields blessed, a fighting gift or a ward, a beast driven off near their home)
// raises their faith and is news; leaving it unanswered costs faith. Unanswered offerings are
// kept by the stones after a day.
//
//   OFFERINGS[kind]        { kind, name, worth, hurts }   (no child, no person: never)
//   ASK_KINDS              heal | harvest | safety | child (step 9: a child for the house; the god only blesses)
//   Offerings              god.offerings
//     bring(e, kind, ask?) -> { ok, reason, offering }  (a pilgrim at the stones)
//     maybeBring(e, rng)   their own choice, after their prayer
//     accept(n) / refuse(n)
//     grant(kind, ctx)     answer open asks of a kind (signs and gifts call it)
//     waiting() / open()   offerings waiting, asks open
//     costOf(id)           what an accepted sacrifice still costs them { kind, until, text } | null

import { COMPANION_ID, DAY_SECONDS } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { AWE, FEAR } from './reactions.js';
import { shortName } from './names.js';
import { RENOWN, LEVELS, reachPx } from './levels.js';
import { powerOf } from './powers.js';

export const OFFERINGS = Object.freeze({
  bread: Object.freeze({ kind: 'bread', name: 'a loaf of bread', worth: 2, hurts: 0 }),
  coin: Object.freeze({ kind: 'coin', name: 'a copper coin', worth: 3, hurts: 0 }),
  candle: Object.freeze({ kind: 'candle', name: 'a candle', worth: 2, hurts: 0 }),
  hair: Object.freeze({ kind: 'hair', name: 'a lock of their hair', worth: 4, hurts: 0 }),
  hen: Object.freeze({ kind: 'hen', name: 'a hen', worth: 7, hurts: 2 }), // days a poor house goes without
  precious: Object.freeze({ kind: 'precious', name: 'something precious', worth: 11, hurts: 3 }),
});
export const OFFERING_KINDS = Object.freeze(Object.keys(OFFERINGS));
export const ASK_KINDS = Object.freeze(['heal', 'harvest', 'safety', 'child']);
export const ASK_DAYS = 2;
export const HARVEST_REACH = 480; // px from the asker's home or work a blessing must fall
// Faith: accepting, refusing, answering, ignoring.
export const OFFER_FAITH = Object.freeze({ accepted: 3, refused: -6, answered: 12, ignored: -7 });

const PRECIOUS = ['her mother\'s ring', 'his father\'s knife', 'a silver button kept for forty years', 'the last letter from someone gone', 'a wedding ribbon', 'a carved wooden bird'];
const POOR = /farm|fish|dye|seamstress|apprentice|hunt|labou?r|herd|orphan|wardrunner|ferry|dock/i;

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export function isPoor(e) {
  return POOR.test(String(e?.profile?.role || ''));
}

// What someone would ask for now, if they ask: { kind, about, text } (about may be a child:
// asking for a child's healing is a prayer, never a sacrifice).
export function askFor(game, e, rng = Math.random) {
  const people = game.god?.people?.() || [];
  const byId = (id) => people.find((p) => p.id === id) || null;
  const hurt = (p) => p && !p.dead && p.maxHp > 0 && p.hp / p.maxHp < 0.7;
  if (hurt(e)) return { kind: 'heal', about: e.id, text: 'Close my wounds. I cannot work like this.' };
  const fam = e.profile?.family || {};
  const kin = [...(fam.child || []), ...(fam.ward || []), ...(fam.spouse || []), ...(fam.parent || [])].map(byId).filter(Boolean);
  const hurtKin = kin.find(hurt);
  if (hurtKin) return { kind: 'heal', about: hurtKin.id, text: `Heal ${shortName(hurtKin)}. Please.` };
  // Step 7: someone sick in their house (a child's fever drives a parent to the stones).
  const H = game.god?.households;
  const sickKin = H ? [...new Set([...(H.of(e.id)?.members || []), ...kin.map((k) => k.id)])].map(byId).find((k) => k && k !== e && H.isSick(k.id)) : null;
  if (sickKin) return { kind: 'heal', about: sickKin.id, text: `${shortName(sickKin)} is burning with fever. Take it from ${H.minor(sickKin) ? 'the child' : 'them'}. Please.` };
  // Their own worries, by who they are.
  const OWN = {
    elda: { kind: 'heal', about: 'pip', text: 'Pip has a cough that will not go. Take it from him.' },
    tobias: { kind: 'harvest', text: 'Let the wheat stand. Let it stand till the Moot.' },
    rowan: { kind: 'safety', text: 'Keep the wolves from the walls tonight.' },
    hess: { kind: 'safety', text: 'Keep the wardrun clear of beasts.' },
    mira: { kind: 'heal', about: 'petra', text: 'Petra\'s chest is bad this year. Ease it.' },
    alder: { kind: 'harvest', text: 'A good harvest, and the Moot goes quietly.' },
    bram: { kind: 'safety', text: 'Keep Tilly\'s hands whole at the forge, and the beasts off.' },
  };
  const own = OWN[e.id];
  if (own && (!own.about || byId(own.about)) && rng() < 0.7) return { ...own, about: own.about || null };
  const role = String(e.profile?.role || '');
  if (/farm|bee/i.test(role)) return { kind: 'harvest', about: null, text: 'Let the harvest hold this year.' };
  if (/guard|watch|hunt/i.test(role)) return { kind: 'safety', about: null, text: 'Keep the things in the dark away from us.' };
  return rng() < 0.5 ? { kind: 'harvest', about: null, text: 'Let the fields be kind to us this year.' } : { kind: 'safety', about: null, text: 'Keep the night\'s beasts off my door.' };
}

// What an ask is answered by (the HUD's hint).
// The level a sign needs to fall at a point: its own, or the one whose reach gets there.
function levelToReach(game, signLevel, pt) {
  const s = game?.god?.shrine;
  if (!s || !pt) return signLevel;
  const d = Math.hypot(pt.x - s.x, pt.y - s.y);
  let n = LEVELS.length;
  for (const L of LEVELS) if (reachPx(L.n) >= d) {
    n = L.n;
    break;
  }
  return Math.max(signLevel, n);
}

export function answerHint(ask, game) {
  const subj = ask.about ? game?.entities?.get?.(ask.about) : game?.entities?.get?.(ask.id);
  const who = ask.about ? shortName(subj || { id: ask.about }) : null;
  if (ask.kind === 'heal') return `A healing touch on ${who || 'them'} (level ${levelToReach(game, 2, subj)}), or the Healing gift`;
  if ('harvest' === ask.kind) {
    const asker = game?.entities?.get?.(ask.id);
    const pt = game?.god?.offerings?.placesOf?.(asker)?.[0];
    return `Bless the fields near their home or work (level ${levelToReach(game, 2, pt)})`;
  }
  return 'A fighting gift or a Ward for them, or a beast driven off near their home';
}

export class Offerings {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.list = []; // { n, id, kind, what, ask, day, t, status: 'waiting'|'accepted'|'refused'|'kept' }
    this.asks = []; // { n, id, kind, about, text, day, until, status: 'open'|'granted'|'ignored' }
    this.costs = {}; // id -> { kind, until (day), text }
    this._n = 0;
    this._t = 0;
    this._listening = false;
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    const g = this.game;
    g.bus?.on('god_sign', (p) => {
      if (p?.sign === 'mend' && p.about) this.grant('heal', { about: p.about });
      if (p?.sign === 'bless_fields') this.grant('harvest', { at: { x: p.x, y: p.y } });
    });
    g.bus?.on('god_gift', (p) => {
      const pw = powerOf(p?.power);
      if (p?.power === 'healing') this.grant('heal', { about: p.id });
      if (pw && (pw.fights || p.power === 'ward')) this.grant('safety', { who: p.id });
    });
    g.bus?.on('god_gift_used', (p) => {
      if (!p?.target) return;
      const by = g.entities.get(p.id);
      if (by) this.grant('safety', { near: { x: by.x, y: by.y } });
    });
  }

  can(e) {
    return !!e && !e.dead && !!this.god.faith?.can?.(e) && !isMinor(this.game, e) && (!!e.profile || e.id === COMPANION_ID);
  }

  // A pilgrim at the stones leaves something on the altar. Only the kinds there are.
  bring(e, kind, ask = null) {
    if (!this.can(e)) return { ok: false, reason: 'cannot' };
    const def = OFFERINGS[kind];
    if (!def) return { ok: false, reason: 'no_such_offering' };
    if (this.list.some((o) => o.id === e.id && o.status === 'waiting')) return { ok: false, reason: 'waiting' };
    let a = null;
    if (ask && ASK_KINDS.includes(ask.kind)) a = { kind: ask.kind, about: ask.about || null, text: String(ask.text || '').slice(0, 160) };
    const what = kind === 'precious' ? PRECIOUS[Math.floor(Math.random() * PRECIOUS.length)] : def.name;
    const o = { n: ++this._n, id: e.id, kind, what, ask: a, day: this.game.clock?.day ?? 1, t: this.game.clock?.t ?? 0, status: 'waiting' };
    this.list.push(o);
    if (this.list.length > 40) this.list.splice(0, this.list.length - 40);
    const sayIt = a ? `I brought ${what}. ${a.text}` : `I brought ${what}. It is all I have to give.`;
    safe(() => (typeof e.say === 'function' ? e.say(sayIt, { kind: 'whisper' }) : null));
    this.god.log.push({ t: o.t, day: o.day, id: e.id, text: `${shortName(e)} left ${what} on the stones${a ? `, asking: “${a.text}”` : '.'}`, kind: 'offering' });
    this.game.bus?.emit('god_offering', { n: o.n, id: e.id, kind, ask: a });
    return { ok: true, offering: o };
  }

  // Their own choice after a prayer: whether to bring something, what, and whether to ask.
  maybeBring(e, rng = Math.random) {
    if (!this.can(e) || e.id === COMPANION_ID) return null; // Lyra brings nothing: she listens
    const r = this.god.faith.peek(e.id);
    if (!r) return null;
    const ask = askFor(this.game, e, rng);
    const desperate = ask && (ask.about === e.id || (ask.kind === 'heal' && rng() < 0.6));
    const chance = (r.stance === 'follower' ? 0.55 : r.stance === 'believer' ? 0.35 : 0.15) + (desperate ? 0.3 : 0) + (AWE.has(e.id) ? 0.1 : 0) - (FEAR.has(e.id) ? 0.1 : 0);
    if (rng() >= chance) return null;
    const poor = isPoor(e);
    let kind;
    const roll = rng();
    if (desperate) kind = poor ? (roll < 0.6 ? 'hen' : 'hair') : roll < 0.5 ? 'precious' : 'coin';
    else if (r.stance === 'follower') kind = roll < 0.35 ? 'bread' : roll < 0.6 ? 'candle' : roll < 0.85 ? 'coin' : poor ? 'hen' : 'hair';
    else kind = roll < 0.5 ? 'bread' : roll < 0.8 ? 'candle' : 'coin';
    const asks = desperate || rng() < 0.3;
    const res = this.bring(e, kind, asks ? ask : null);
    return res.ok ? res.offering : null;
  }

  get(n) {
    return this.list.find((o) => o.n === n) || null;
  }

  waiting() {
    return this.list.filter((o) => o.status === 'waiting');
  }

  open() {
    // Fix round 4: the dead ask nothing any more (a servant's victim's prayer leaves the list).
    return this.asks.filter((a) => a.status === 'open' && !this.game.entities?.get?.(a.id)?.dead);
  }

  waitingOf(id) {
    return this.list.find((o) => o.id === id && o.status === 'waiting') || null;
  }

  costOf(id) {
    const c = this.costs[id];
    if (!c) return null;
    if ((this.game.clock?.day ?? 1) > c.until) {
      delete this.costs[id];
      return null;
    }
    return c;
  }

  accept(n, { quiet = false } = {}) {
    const o = this.get(n);
    if (!o || o.status !== 'waiting') return { ok: false, reason: 'gone' };
    const def = OFFERINGS[o.kind];
    const e = this.game.entities.get(o.id);
    o.status = quiet ? 'kept' : 'accepted';
    const day = this.game.clock?.day ?? 1;
    // What it cost them: a sacrifice that hurts is felt at home for a while.
    const poor = isPoor(e);
    let hurt = def.hurts;
    if (o.kind === 'hen' && !poor) hurt = 0;
    if (o.kind === 'coin' && poor) hurt = 1;
    const meaning = def.worth + hurt * 2; // the more it costs, the more it means
    this.god.levels.gain(meaning * 1.5, 'offering', { might: meaning });
    if (o.kind === 'candle' && this.god.signs) this.god.signs.candlesLit = true;
    if (hurt && e) this.costs[e.id] = { kind: o.kind, until: day + hurt, text: o.kind === 'hen' ? 'Gave a hen they could not spare: the house goes without eggs.' : o.kind === 'precious' ? `Gave up ${o.what}; they miss it.` : 'Gave a coin they needed: a thin week.' };
    if (e && !quiet) {
      this.god.faith.add(e, OFFER_FAITH.accepted + (hurt ? 2 : 0), 'offering');
      const feeling = FEAR.has(e.id) ? 'fear' : AWE.has(e.id) ? 'awe' : 'surprise';
      this.god.minds.think(e, {
        kind: 'offering',
        about: o.kind,
        feeling,
        offline: { thought: hurt ? 'It took what I brought. It cost us, but it took it. Maybe it will listen now.' : 'The offering is gone from the stones. It took it.', say: feeling === 'fear' ? 'It took it. Now what will it want?' : 'It took it. It heard me.' },
        prompt: `You left ${o.what} as an offering on the altar of the old forgotten stones in Whisperwood${o.ask ? `, asking: "${o.ask.text}"` : ''}. Now it is gone: something took it.${hurt ? ' It was hard for your house to spare.' : ''}`,
      });
    }
    // Only an offering the god took itself opens its ask (tester, step 3: a quiet keep made
    // promises the god never made). An ask lasts ASK_DAYS days: the day it is taken and the next.
    if (o.ask && !quiet) this.asks.push({ n: o.n, id: o.id, kind: o.ask.kind, about: o.ask.about, text: o.ask.text, day, until: day + ASK_DAYS - 1, status: 'open' });
    this.god.log.push({ t: this.game.clock?.t ?? 0, day, id: o.id, text: quiet ? `The stones kept ${e ? shortName(e) : 'someone'}'s offering (${o.what}).` : `You accepted ${e ? shortName(e) : 'someone'}'s offering (${o.what}).`, kind: 'offering' });
    this.game.bus?.emit('god_offering_taken', { n, id: o.id, kind: o.kind, accepted: true, quiet, hurt });
    return { ok: true, offering: o };
  }

  refuse(n) {
    const o = this.get(n);
    if (!o || o.status !== 'waiting') return { ok: false, reason: 'gone' };
    o.status = 'refused';
    const e = this.game.entities.get(o.id);
    const def = OFFERINGS[o.kind];
    if (e) {
      this.god.faith.add(e, OFFER_FAITH.refused - def.worth * 0.5, 'refused');
      this.god.minds.think(e, {
        kind: 'refused',
        about: o.kind,
        feeling: 'loss',
        offline: { thought: 'It would not take what I brought. Was it not enough? Am I not enough?', say: 'It won\'t take it. It won\'t even take it.' },
        prompt: `You left ${o.what} as an offering at the old forgotten stones in Whisperwood${o.ask ? `, asking: "${o.ask.text}"` : ''}, and something there pushed it back to you: it refused it.`,
      });
    }
    this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: o.id, text: `You refused ${e ? shortName(e) : 'someone'}'s offering (${o.what}). They took it home.`, kind: 'offering' });
    this.game.bus?.emit('god_offering_taken', { n, id: o.id, kind: o.kind, accepted: false });
    return { ok: true, offering: o };
  }

  // Answer the open asks of a kind that this deed answers.
  grant(kind, ctx = {}) {
    let n = 0;
    for (const a of this.asks) {
      if (a.status !== 'open' || a.kind !== kind) continue;
      if (kind === 'heal' && ctx.about && (a.about || a.id) !== ctx.about) continue;
      if (kind === 'safety') {
        const asker = this.game.entities.get(a.id);
        const fam = asker?.profile?.family || {};
        const theirs = ctx.who && (ctx.who === a.id || [...(fam.child || []), ...(fam.spouse || []), ...(fam.ward || [])].includes(ctx.who));
        let nearHome = false;
        if (ctx.near && asker) {
          const home = asker.profile?.home && (this.game.map?.buildings || []).find((b) => b.id === asker.profile.home);
          const hx = home ? (home.x + home.w / 2) * 16 : asker.x;
          const hy = home ? (home.y + home.h / 2) * 16 : asker.y;
          nearHome = Math.hypot(ctx.near.x - hx, ctx.near.y - hy) < 420;
        }
        if (!theirs && !nearHome) continue;
      }
      // Fields blessed answer only the asker whose fields (home or work) they fall near
      // (tester, step 3: a blessing in the forest answered every harvest prayer).
      if (kind === 'harvest' && ctx.at) {
        const asker = this.game.entities.get(a.id);
        const spots = this.placesOf(asker);
        if (!spots.some((p) => Math.hypot(ctx.at.x - p.x, ctx.at.y - p.y) < HARVEST_REACH)) continue;
      }
      a.status = 'granted';
      a.grantedDay = this.game.clock?.day ?? 1;
      n++;
      const e = this.game.entities.get(a.id);
      if (!e) continue;
      this.god.faith.add(e, OFFER_FAITH.answered * (AWE.has(e.id) ? 1.3 : FEAR.has(e.id) ? 0.7 : 1), 'answered');
      this.god.levels.gain(RENOWN.answered, 'answered', { might: 3 });
      const feeling = FEAR.has(e.id) ? 'fear' : 'awe';
      this.god.minds.think(e, {
        kind: 'answered',
        about: a.kind,
        feeling,
        offline: { thought: feeling === 'fear' ? 'It answered. It really answered. What have I started?' : 'It answered me. I asked, and it answered.', say: feeling === 'fear' ? 'It answered. Hearth help me, it answered.' : 'It heard me. It actually heard me!' },
        prompt: `You asked the old forgotten stones in Whisperwood: "${a.text}" with an offering. Now it has come true.`,
      });
      this.god.gossip?.('god_answered', e.id, { witnesses: [] });
      safe(() => this.god.regard?.addKind('answered', e.id, { near: e })); // fix round 2: a kindness they know of
      this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: a.id, text: `You answered ${shortName(e)}: “${a.text}”`, kind: 'answered' });
      safe(() => this.game.ui?.toast?.(`You answered ${shortName(e)}'s prayer.`, 'good'));
      this.game.bus?.emit('god_ask', { n: a.n, id: a.id, kind: a.kind, status: 'granted' });
    }
    return n;
  }

  // Where someone lives and works (for a blessing to fall near): world points.
  placesOf(e) {
    const out = [];
    if (!e) return out;
    const home = e.profile?.home && (this.game.map?.buildings || []).find((b) => b.id === e.profile.home);
    if (home) out.push({ x: (home.x + home.w / 2) * 16, y: (home.y + home.h / 2) * 16 });
    for (const id of [e.profile?.work, e.profile?.home]) {
      const c = id && this.game.locations?.get?.(id)?.center;
      if (c) out.push({ x: c.x, y: c.y });
    }
    if (!out.length) out.push({ x: e.x, y: e.y });
    return out;
  }

  update(dt) {
    this._t += dt;
    if (this._t < 1) return;
    this._t = 0;
    const day = this.game.clock?.day ?? 1;
    const t = this.game.clock?.t ?? 0;
    // Offerings no one answered for a day: the stones keep them.
    for (const o of this.list) if (o.status === 'waiting' && t - o.t > DAY_SECONDS) this.accept(o.n, { quiet: true });
    // Asks left unanswered: it cost faith.
    for (const a of this.asks) {
      if (a.status !== 'open' || day <= a.until) continue;
      a.status = 'ignored';
      const e = this.game.entities.get(a.id);
      if (!e) continue;
      this.god.faith.add(e, OFFER_FAITH.ignored, 'ignored');
      this.god.minds.think(e, { kind: 'ignored', about: a.kind, feeling: 'loss', offline: { thought: 'It took what I gave and did nothing. Maybe there is nothing there at all.', say: 'Nothing. It took it, and nothing.' }, prompt: null, quiet: true });
      this.god.log.push({ t, day, id: a.id, text: `You never answered ${shortName(e)}: “${a.text}”`, kind: 'ignored' });
      this.game.bus?.emit('god_ask', { n: a.n, id: a.id, kind: a.kind, status: 'ignored' });
    }
  }

  serialize() {
    return { list: this.list.slice(-30), asks: this.asks.slice(-30), costs: this.costs, n: this._n };
  }

  deserialize(d) {
    const child = (id) => {
      const e = this.game.entities?.get?.(id);
      return e && isMinor(this.game, e);
    };
    // Never a child's offering, and no kind there is not, whatever a save says.
    this.list = (Array.isArray(d?.list) ? d.list : []).filter((o) => o && OFFERINGS[o.kind] && !child(o.id));
    this.asks = (Array.isArray(d?.asks) ? d.asks : []).filter((a) => a && ASK_KINDS.includes(a.kind) && !child(a.id));
    this.costs = d?.costs && typeof d.costs === 'object' ? { ...d.costs } : {};
    for (const id of Object.keys(this.costs)) if (child(id)) delete this.costs[id];
    this._n = Number(d?.n) || this.list.reduce((m, o) => Math.max(m, o.n || 0), 0);
  }
}
