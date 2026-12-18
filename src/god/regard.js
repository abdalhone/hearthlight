// What the village holds against the god, and for it (god game, fix round 2, item 5; DESIGN §55.5).
// `god.regard`.
//
// The author (Version 27): "they find it easy really to hate me … Just make them hate me if there's a
// reason to hate me, not just because. I should be something they could ask for help and want to help.
// I shouldn't be bad except if I will do something bad."
//
// WRONGS are real bad deeds of the god, each with who knows of it: the one it was done to and their
// kin (suffered), those near enough to see it (saw), and those a knower told (heard, from someone who
// saw it). A bolt on a person or their house; crows or a mark on a door laid on them; a body taken or
// a failed taking; someone dead on the god's errand; a gift taken back. Real dislike, refusal, plots,
// warnings believed and the burning need a wrong the person knows of (`knows`). Talk, rumour and the
// hidden warnings alone only make someone wary: hearsay never takes faith below WARY_FAITH, nor fear
// above WARY_FEAR, for someone who knows no wrong (faith.js).
//
// KINDNESSES are the good it did, with who knows: a healing touch (on them, or seen), an answered
// prayer, blessed fields, a raid driven off. Someone who knows of a kindness and no wrong meets a
// warning with doubt ("the stones healed my boy"), and talk about the god leans to the good they saw.
//
// ASKS FROM TROUBLE: people in trouble pray for help from home (a sickness in the house, an empty
// larder, a great one near the house, a raid): an ask (offerings.asks, so it shows in the HUD and on
// the card, with a notice); answered by the god's acts as any ask (offerings.grant), which raises faith
// and is told about.
//
//   addWrong(kind, about, { weight, near, sawR })   a bad deed (who suffered it, where)
//   addKind(kind, about, { near })                  a good deed
//   knows(id) / goodOf(id)                          weight of wrongs / count of kindnesses they know of
//   tell(from, to)                                  a knower tells another (wrongs and kindnesses)
//   hasReason(id)                                   a real reason to turn against the god
//   trouble()                                       (hourly) the asks of people in trouble
//   serialize() / deserialize(d)

import { isMinor } from '../core/people.js';
import { shortName } from './names.js';
import { kinIds } from './kin.js';

export const WARY_FAITH = 30; // hearsay alone never takes faith below this (or below where it was)
export const WARY_FEAR = 25; // nor fear above this
export const SEE_R = 170; // px: near enough to see a deed
export const WRONG_WEIGHT = Object.freeze({ bolt_person: 3, bolt_house: 2, crows: 1, door_mark: 1.5, taken: 4, cast_out: 4, body_broke: 4, hunt_death: 2, take_back: 1, harsh: 0.5 });
export const TROUBLE_A_DAY = 3;
export const TURN = Object.freeze({ faith: 7, fear: 6 }); // a wrong of weight 1 done to them: −7 faith, +6 fear (a bolt on them: −21, +18) // asks from trouble a day, in all

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export class Regard {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.wrongs = []; // { n, kind, about, day, weight, knows: [ids] }
    this.kinds = []; // { n, kind, about, day, knows: [ids] }
    this.n = 0;
    this.troubleDay = {}; // day -> count
    this.asked = {}; // `${id}:${kind}` -> day
    this._listening = false;
    this._hour = -1;
  }

  get day() {
    return this.game.clock?.day ?? 1;
  }

  people() {
    return safe(() => this.god.people(), []) || [];
  }

  // Who knows of a deed done at (x, y) to `about`: them, their kin, those near enough to see.
  witnesses(about, near, r = SEE_R) {
    const ids = new Set();
    if (about) {
      ids.add(about);
      for (const k of safe(() => kinIds(this.god, about), new Set()) || []) ids.add(k);
    }
    if (near && Number.isFinite(near.x)) {
      for (const e of this.people()) {
        if (e.dead || e.removed || e.state === 'sleep') continue;
        if (Math.hypot(e.x - near.x, e.y - near.y) <= r) ids.add(e.id);
      }
    }
    return [...ids].filter((id) => !isMinor(this.game, this.game.entities?.get?.(id) || { id }));
  }

  addWrong(kind, about = null, { weight = WRONG_WEIGHT[kind] ?? 1, near = null, secret = false } = {}) {
    // A secret wrong (a taking happens inside a body: nobody sees it) is known only to the one it was
    // done to, until they tell it.
    const w = { n: ++this.n, kind, about, day: this.day, weight, knows: secret ? [about].filter(Boolean) : this.witnesses(about, near) };
    this.wrongs.push(w);
    if (this.wrongs.length > 60) this.wrongs.shift();
    // Those who know of it turn, in proportion: the one it was done to most, then kin and witnesses.
    for (const id of w.knows) this.turn(id, w, id === about ? 1 : 0.6);
    this.game.bus?.emit('god_wrong', { kind, about, n: w.n, knows: w.knows.length });
    return w;
  }

  addKind(kind, about = null, { near = null } = {}) {
    const k = { n: ++this.n, kind, about, day: this.day, knows: this.witnesses(about, near) };
    this.kinds.push(k);
    if (this.kinds.length > 80) this.kinds.shift();
    return k;
  }

  knows(id) {
    let n = 0;
    for (const w of this.wrongs) if (w.knows.includes(id)) n += w.weight;
    return Math.round(n * 10) / 10;
  }

  goodOf(id) {
    let n = 0;
    for (const k of this.kinds) if (k.knows.includes(id)) n++;
    return n;
  }

  // The first wrong they know of, in words (for thoughts and talk).
  wrongWords(id) {
    const w = [...this.wrongs].reverse().find((x) => x.knows.includes(id));
    if (!w) return null;
    const who = w.about ? shortName(this.game.entities?.get?.(w.about) || { id: w.about }) : 'someone';
    const mine = w.about === id;
    const T = { bolt_person: mine ? 'it struck me with lightning' : `it struck ${who} with lightning`, bolt_house: mine ? 'it set its lightning on my house' : `it struck ${who}'s house`, crows: mine ? 'it sent crows over my house' : `it sent crows over ${who}`, door_mark: mine ? 'it burned its mark on my door' : `it burned its mark on ${who}'s door`, taken: `it took ${who}'s body`, cast_out: `it tried to take ${who}'s body`, body_broke: `it broke ${who} trying to wear them`, hunt_death: `it sent ${who} to die`, take_back: mine ? 'it took back what it gave me' : `it took back what it gave ${who}`, harsh: mine ? 'it spoke to me like a master to a dog' : `it spoke to ${who} like a master to a dog` };
    return T[w.kind] || 'it did harm';
  }

  // A knower tells another: they learn what the teller saw (wrongs and kindnesses), at second hand.
  tell(from, to) {
    const a = typeof from === 'string' ? from : from?.id;
    const b = typeof to === 'string' ? to : to?.id;
    if (!a || !b || a === b || isMinor(this.game, this.game.entities?.get?.(b) || { id: b })) return 0;
    let n = 0;
    for (const w of [...this.wrongs, ...this.kinds]) if (w.knows.includes(a) && !w.knows.includes(b)) {
      w.knows.push(b);
      if (this.wrongs.includes(w)) this.turn(b, w, 0.3); // heard from one who saw it: less than seeing it
      n++;
    }
    return n;
  }

  // A wrong known moves faith and fear (TURN per weight, × how near it came to them), and their thought.
  turn(id, w, k) {
    const e = this.game.entities?.get?.(id);
    if (!e || e.dead || !this.god.faith?.can?.(e)) return;
    safe(() => this.god.faith.add(e, -TURN.faith * w.weight * k, 'wrong'));
    safe(() => this.god.faith.addFear(e, TURN.fear * w.weight * k));
    if (k >= 0.6) {
      const words = this.wrongWords(id);
      if (words) safe(() => this.god.thoughts.set(id, { id, feeling: 'fear', thought: `${words.charAt(0).toUpperCase()}${words.slice(1)}. Whatever is in the stones, it is no friend of ours.`, say: '', by: 'offline', why: 'rules', kind: 'wrong', t: this.game.clock?.t ?? 0 }));
    }
  }

  // A real reason to turn against the god: a wrong they know of, or what it cost them.
  hasReason(id) {
    return this.knows(id) > 0 || (this.god.betrayal?.grudges?.[id] || 0) > 0;
  }

  // ---------------------------------------------------------------- what happens

  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    bus?.on?.('god_sign', (p) => safe(() => this.onSign(p)));
    bus?.on?.('god_take', (p) => safe(() => {
      if (p?.id && !p.lost) this.addWrong('take_back', p.id, { weight: p.share > 0 ? 0.5 : 1 });
    }));
    // Dead on its errand: a wrong, lighter if it did heal them in that hunt (it did not do nothing).
    bus?.on?.('god_hunt_dead', (p) => safe(() => {
      if (!p?.id || !p.n) return; // went alone, unsent: not the god's errand
      const h = this.god.hunts?.get?.(p.n);
      this.addWrong('hunt_death', p.id, { weight: h?.healedIn?.[p.id] ? 0.5 : WRONG_WEIGHT.hunt_death });
    }));
    bus?.on?.('god_possess', (p) => safe(() => {
      if (!p?.id) return;
      const e = this.game.entities?.get?.(p.id);
      if (p.phase === 'taken' || p.phase === 'cast_out' || p.phase === 'body_broke') this.addWrong(p.phase, p.id, { near: p.phase === 'body_broke' ? e : null, secret: p.phase !== 'body_broke' });
    }));
    bus?.on?.('god_raid_over', (p) => safe(() => {
      // Driven off by those who carry the god's power: the ones they saved know it.
      for (const id of p?.saved || []) this.addKind('raid', id);
    }));
  }

  onSign(p) {
    if (!p) return;
    const about = p.about || null;
    const near = Number.isFinite(p.x) ? { x: p.x, y: p.y } : null;
    if (p.sign === 'mend' && about) this.addKind('mend', about, { near });
    else if (p.sign === 'fields' || p.sign === 'well') this.addKind(p.sign, null, { near });
    else if (p.sign === 'crows' && about) this.addWrong('crows', about, { near });
    else if (p.sign === 'door_mark' && about) this.addWrong('door_mark', about, { near });
    else if (p.sign === 'bolt') {
      const sig = this.god.signs?.marks?.find?.((m) => m.n === p.n);
      void sig;
      // A bolt on a person, or on a house (whoever lives there suffers it).
      if (about) this.addWrong('bolt_person', about, { near });
      else if (near) {
        const house = safe(() => this.game.map?.buildingAt?.(Math.floor(near.x / 16), Math.floor(near.y / 16)), null);
        if (house) {
          const home = this.people().find((e) => e.profile?.home === house.id && !isMinor(this.game, e));
          this.addWrong('bolt_house', home?.id || null, { near });
        }
      }
    }
  }

  // ---------------------------------------------------------------- asks from trouble

  // Once a game hour: people in trouble pray for help from home (an ask that shows and can be answered).
  update() {
    const h = Math.floor(this.game.clock?.hour ?? 12);
    if (h === this._hour) return;
    this._hour = h;
    if (h < 7 || h > 21) return;
    safe(() => this.trouble());
  }

  trouble() {
    const O = this.god.offerings;
    const H = this.god.households;
    if (!O || this.god.ended) return 0;
    const day = this.day;
    let made = this.troubleDay[day] || 0;
    if (made >= TROUBLE_A_DAY) return 0;
    const R = this.god.raids;
    const out = [];
    for (const e of this.people()) {
      if (made + out.length >= TROUBLE_A_DAY) break;
      if (e.dead || e.removed || e.state === 'sleep' || isMinor(this.game, e) || !this.god.faith.can(e)) continue;
      const fr = this.god.faith.peek(e.id);
      if (!fr || fr.faith < 10 || fr.stance === 'refused') continue; // only those who think something may hear
      if (O.asks.some((a) => a.status === 'open' && a.id === e.id)) continue;
      const hh = safe(() => H?.of?.(e.id), null);
      let ask = null;
      const sick = hh ? hh.members.find((id) => safe(() => H.isSick(id), false)) : null;
      if (sick) ask = { kind: 'heal', about: sick, text: sick === e.id ? 'Take this sickness off me.' : `Make ${shortName(this.game.entities.get(sick) || { id: sick })} well again.` };
      else if (hh && (safe(() => H.foodDays(hh), 9) ?? 9) <= 0) ask = { kind: 'harvest', about: null, text: 'The larder is empty. Let the fields give.' };
      else if (safe(() => R?.on?.(), false)) ask = { kind: 'safety', about: null, text: 'Keep the raiders from my door.' };
      else {
        const near = this.greatNearHome(e);
        if (near) ask = { kind: 'safety', about: null, text: `${near} is close to the house. Keep us safe.` };
      }
      if (!ask) continue;
      const key = `${e.id}:${ask.kind}`;
      if (this.asked[key] && day - this.asked[key] < 2) continue;
      this.asked[key] = day;
      out.push([e, ask]);
    }
    for (const [e, ask] of out) {
      O.asks.push({ n: ++O._n, id: e.id, kind: ask.kind, about: ask.about, text: ask.text, day, until: day + 1, status: 'open', home: true });
      this.god.log.push({ t: this.game.clock?.t ?? 0, day, id: e.id, text: `${shortName(e)} prays to you from home: “${ask.text}”`, kind: 'ask' });
      if (this.god.log.length > 60) this.god.log.shift();
      safe(() => this.game.ui?.toast?.(`${shortName(e)} prays to you for help: “${ask.text}”`, 'info', { god: true }));
      safe(() => this.god.thoughts.set(e.id, { id: e.id, feeling: 'hope', thought: `Maybe the stones will hear me. ${ask.text}`, say: '', by: 'offline', why: 'rules', kind: 'ask', t: this.game.clock?.t ?? 0 }));
      this.game.bus?.emit('god_ask', { id: e.id, kind: ask.kind, home: true });
    }
    this.troubleDay[day] = made + out.length;
    return out.length;
  }

  greatNearHome(e) {
    const home = e.profile?.home && (this.game.map?.buildings || []).find((b) => b.id === e.profile.home);
    if (!home) return null;
    const hx = (home.x + home.w / 2) * 16;
    const hy = (home.y + home.h / 2) * 16;
    for (const b of safe(() => [...this.game.bosses.list.values()], []) || []) {
      if (!b || b.removed || b.mode === 'hidden' || b.dead) continue;
      if (Math.hypot(b.x - hx, b.y - hy) < 30 * 16) return String(b.info?.name || b.name || 'A great one');
    }
    return null;
  }

  serialize() {
    return { wrongs: this.wrongs.slice(-60), kinds: this.kinds.slice(-80), n: this.n, asked: { ...this.asked } };
  }

  deserialize(d) {
    const child = (id) => {
      const e = this.game.entities?.get?.(id);
      return !!e && isMinor(this.game, e);
    };
    const clean = (x) => ({ ...x, knows: (Array.isArray(x.knows) ? x.knows : []).filter((id) => !child(id)) });
    this.wrongs = (Array.isArray(d?.wrongs) ? d.wrongs : []).filter((x) => x?.kind).map(clean);
    this.kinds = (Array.isArray(d?.kinds) ? d.kinds : []).filter((x) => x?.kind).map(clean);
    this.n = Number(d?.n) || this.wrongs.length + this.kinds.length;
    this.asked = d?.asked && typeof d.asked === 'object' ? { ...d.asked } : {};
  }
}
