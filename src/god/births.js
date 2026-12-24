// Births (god game, step 9; DESIGN §52.1; the author: "I think about the village: it should be
// able to expand and build stuff, and also give birth"). `god.births`.
//
// A couple (step 7's bonds: spouses and partners, both people the game shows: fix round 3, no
// child ever comes to one shown person and a wife nobody sees) may decide to have a child. It is a real decision point: the offline rules weigh the
// household's purse and larder, their room, the age and health of the one who would carry, grief
// in the house, fear of raids and the great ones, the children they have, the village's room to
// grow (growth.pressure) and their faith; with Claude reachable and the budget free, ONE call
// chooses among the same options (an off-list answer is never obeyed). A follower may go up to
// the stones and ask for a child: the god cannot make one, only bless (taking their offering, or a
// healing touch on either of them, is the blessing: the chance doubles and the birth goes easy).
// A couple where neither can carry may take in a child who needs a flame (a foundling).
//
// Then the pregnancy runs over game days (CARRY_YEAR of a year; shown on the card); on the due
// day labour starts in the morning, the healer (Mira, or Petra the old midwife, or a neighbour)
// goes to the house, and about midday the baby is born: a new person with parents, a name the
// parents choose from the village's naming (one budgeted call, or the rules), a household, a
// cradle and a life stage; the house pays for the lying-in and the mother rests from work. Now
// and then a labour goes long (the healer must help, the mother is weak for days). Nobody ever
// harms a baby: a birth never goes wrong for the child, and babies and children are minors to
// every system (never killable, empowered, sacrificed, offered, sent, taken, possessed, fought).
//
//   couples()            the couples who live in the village now
//   pregnancyOf(id)      the pregnancy a person carries or shares, or null
//   cardFor(id)          lines for a person's card (with child, due, a new baby, resting)
//   decide(c)            a decision point for a couple (offline at once; Claude may answer)
//   birth(p)             the baby arrives
//   people               the babies and foundlings this game made (saved; made again on load)

import { COMPANION_ID } from '../core/constants.js';
import { isMinor } from '../core/people.js';
import { shortName } from './names.js';
import { bondOf, adjust, setTag, kinIds } from './kin.js';
import { bentOf } from './backstories.js';
import { FEAR } from './reactions.js';
import { askChoice } from './hunts.js';
import { houseTitle } from './households.js';
import * as D from './births_data.js';
import { refreshKin } from './spouses.js';
import { makeProfile, placePerson, refreshPerson, ageFrom, stageFor, stageWord, safe } from './newfolk.js';
import { RUMOR_KINDS } from '../ai/social/rumors.js';

// A birth is news: those close to the house hear it, and it travels by meeting.
if (!RUMOR_KINDS.birth) RUMOR_KINDS.birth = { text: 'a baby was born, {v}', you: 'a baby was born, {v}', valence: 0.4, severity: 0.2, about: 'village' };

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

export class Births {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.preg = []; // { n, key, mother, motherName, father, fatherName, house, since, due, blessed, hard, labour, attend, kind: 'carry'|'take_in' }
    this.people = {}; // id -> { id, name, sex, born, parents: [ids], parentNames, house, home, kind, bed }
    this.couples_ = {}; // key -> { tryingUntil, decidedDay, choice, by, thought, say, lastBirth, asked }
    this.rest = {}; // id -> { until, why: 'birth'|'weak' }
    this.log = []; // births of late: { day, id, name, house, parents, kind, hard }
    this.pending = new Map(); // key -> { offline, words } a call in flight
    this.awaiting = []; // foundlings sent for: { key, house, a, b, day }
    this.callsByDay = {};
    this.seq = 0;
    this.rand = Math.random;
    this._day = null;
    this._t = 0;
    this._listening = false;
    // Tests and the browser check (time may be sped; nothing here is a player's power).
    this.hooks = {
      couple: (key) => this.couples().find((c) => c.key === key) || null,
      decide: (key) => {
        const c = this.couples().find((x) => x.key === key);
        return c ? this.decide(c, { force: true }) : null;
      },
      conceive: (key, inDays = null) => {
        const c = this.couples().find((x) => x.key === key);
        const p = c ? this.conceive(c) : null;
        if (p && Number.isFinite(inDays)) p.due = this.today + inDays;
        return p;
      },
      labour: (key, hours = 1) => {
        const p = this.preg.find((x) => !x.done && x.key === key);
        if (!p) return null;
        p.due = this.today;
        this.startLabour(p);
        p.birthHour = Math.min(23.5, this.hour + hours);
        return p;
      },
      born: (key) => {
        const p = this.preg.find((x) => !x.done && x.key === key);
        if (!p) return null;
        if (!p.labour) this.startLabour(p);
        return this.birth(p);
      },
    };
  }

  get today() {
    return this.game.clock?.day ?? 1;
  }

  get hour() {
    return this.game.clock?.hour ?? 12;
  }

  yearDays() {
    return safe(() => this.game.calendar?.yearDays?.(), null) || this.game.settings?.yearDays || 12;
  }

  carryDays() {
    return Math.max(3, Math.round(this.yearDays() * D.CARRY_YEAR));
  }

  entity(id) {
    return safe(() => this.game.entities?.get?.(id), null);
  }

  get H() {
    return this.god.households;
  }

  alive(e) {
    return !!e && !e.dead && !e.removed && !safe(() => this.game.murder?.isDead?.(e.id), false);
  }

  ageOf(e) {
    const a = safe(() => this.game.calendar?.ageOf?.(e.id), null);
    return Number.isFinite(a) ? a : e?.profile?.age ?? null;
  }

  sexOf(e) {
    return e?.profile?.sex || D.SEX[e?.id] || null;
  }

  canCarry(e) {
    if (!e || !this.alive(e) || isMinor(this.game, e)) return false;
    const a = this.ageOf(e);
    return this.sexOf(e) === 'f' && Number.isFinite(a) && a >= D.CARRY_AGE[0] && a <= D.CARRY_AGE[1];
  }

  name(id) {
    const e = this.entity(id);
    if (e) return shortName(e);
    return this.people[id]?.name?.split(' ')[0] || D.OLD_BG[id]?.name?.split(' ')[0] || String(id || 'someone');
  }

  // ---------------------------------------------------------------- couples

  couples() {
    const out = [];
    const seen = new Set();
    const ppl = safe(() => this.god.people(), []) || [];
    for (const a of ppl) {
      if (!this.alive(a) || isMinor(this.game, a) || a.presence) continue;
      for (const b of ppl) {
        if (b === a || !this.alive(b) || isMinor(this.game, b) || b.presence) continue;
        const key = [a.id, b.id].sort().join('+');
        if (seen.has(key)) continue;
        const bo = bondOf(this.god, a.id, b.id);
        if (bo?.label !== 'spouse' && bo?.label !== 'partner') continue;
        seen.add(key);
        const bearer = this.canCarry(a) ? a.id : this.canCarry(b) ? b.id : null;
        const pairBears = bearer && this.sexOf(a) !== this.sexOf(b);
        // Too old to carry or to raise a foundling (both past sixty): no decision to make.
        if (!pairBears && Math.min(this.ageOf(a) ?? 99, this.ageOf(b) ?? 99) > 60) continue;
        out.push({ key, a: a.id, b: b.id, bearer: pairBears ? bearer : null, other: pairBears ? (bearer === a.id ? b.id : a.id) : null, house: this.H?.of(a.id)?.id || this.H?.of(b.id)?.id || null, take: !pairBears });
      }
    }
    return out.filter((c) => c.house);
  }

  coupleOf(id) {
    return this.couples().find((c) => c.a === id || c.b === id) || null;
  }

  pregnancyOf(id) {
    return this.preg.find((p) => !p.done && (p.mother === id || p.father === id)) || null;
  }

  // ---------------------------------------------------------------- the decision

  // Everything the offline rules weigh, in words too (the card, the Claude brief).
  weigh(c) {
    const H = this.H;
    const h = H?.get(c.house);
    const why = [];
    let s = 0.45;
    const st = h ? H.standing(h) : 'getting by';
    s += { comfortable: 0.25, 'getting by': 0.08, struggling: -0.3, desperate: -0.7 }[st] ?? 0;
    why.push(`the house is ${st}`);
    // Food: a dear loaf makes a mouth more to feed a worry; blessed fields make room.
    const E = this.god.economy;
    const food = safe(() => E?.price?.('food'), null);
    if (Number.isFinite(food)) {
      s += clamp((1 - food) * 0.4, -0.3, 0.15);
      if (food >= 1.25) why.push('food is dear');
      else if (food <= 0.85) why.push('food is cheap');
    }
    // Room: how full the house is.
    const room = this.room(c.house);
    if (room.over > 0) {
      s -= 0.15 + 0.1 * room.over;
      why.push('the house is crowded');
    }
    // Age and health of the one who would carry.
    const be = c.bearer && this.entity(c.bearer);
    const age = be ? this.ageOf(be) : null;
    if (Number.isFinite(age) && age >= 38) {
      s -= age >= 42 ? 0.4 : 0.2;
      why.push('she is not young');
    }
    if (h && H.members(h).some((m) => H.isSick(m.id))) {
      s -= 0.2;
      why.push('someone is sick');
    }
    if (be && this.rest[be.id]) s -= 0.4;
    // Grief in the house.
    if (h && H.threads.list.some((t) => t.house === h.id && t.kind === 'grief' && t.heat >= 40)) {
      s -= 0.3;
      why.push('the house is grieving');
    }
    // Fear: a raid of late, a death to a great one, the stones.
    const G = this.god.growth;
    const danger = safe(() => G?.danger?.(), 0) || 0;
    if (danger > 0.3) {
      s -= danger * 0.35;
      why.push('raids and the great ones');
    }
    const fear = Math.max(...[c.a, c.b].map((id) => this.god.faith?.peek?.(id)?.fear || 0));
    if (fear >= 45) s -= 0.1;
    // The children they have already (a small one at the breast keeps them waiting).
    const kids = h ? H.children(h) : [];
    const small = kids.filter((k) => (this.ageOf(k) ?? 9) < 3).length;
    if (!kids.length) {
      s += 0.15;
      why.push('no children yet');
    } else s -= 0.12 * kids.length + 0.25 * small;
    // The village's room to grow (food, coin, land, danger: growth.js).
    const press = safe(() => G?.pressure?.(), 0) || 0;
    s -= press * 0.3;
    if (press > 0.4) why.push('the village is full');
    // Their nature.
    if (bentOf(c.a, 'proud') >= 0.6 || bentOf(c.b, 'ambitious') >= 0.6) s += 0.05;
    if (FEAR.has(c.a) || FEAR.has(c.b)) s -= 0.05;
    return { score: clamp(s, -1, 1.2), why: why.slice(0, 4) };
  }

  // A house's room: beds and floor for so many, against how many live there.
  room(hid) {
    const H = this.H;
    const h = H?.get(hid);
    if (!h) return { cap: 4, n: 0, over: 0 };
    const cap = safe(() => this.god.building?.capacityOf?.(h.house), null) || 5;
    const n = H.members(h).length + (h.kin?.length || 0);
    const due = this.preg.filter((p) => !p.done && p.house === hid).length;
    return { cap, n: n + due, over: Math.max(0, n + due - cap) };
  }

  options(c) {
    const out = [...(c.take ? D.CHOICES.take_in : D.CHOICES.bear)];
    const follower = [c.a, c.b].some((id) => this.god.faith?.peek?.(id)?.stance === 'follower' && (this.god.faith.peek(id).faith || 0) >= 40);
    return out.filter((o) => o !== 'ask_stones' || (follower && !this.god.shrineless));
  }

  offlineChoice(c, w = this.weigh(c)) {
    const opts = this.options(c);
    const yes = c.take ? 'take_in' : 'try';
    if (w.score < 0.5) return 'wait';
    const follower = [c.a, c.b].find((id) => this.god.faith?.peek?.(id)?.stance === 'follower' && (this.god.faith.peek(id).faith || 0) >= 50);
    if (opts.includes('ask_stones') && follower) return 'ask_stones';
    return yes;
  }

  canDecide(c) {
    const C = (this.couples_[c.key] ||= {});
    if (this.pending.has(c.key)) return false;
    if (this.preg.some((p) => !p.done && p.key === c.key)) return false;
    if (C.tryingUntil >= this.today) return false;
    if (C.decidedDay && this.today - C.decidedDay < D.DECIDE_GAP) return false;
    if (C.lastBirth && this.today - C.lastBirth < Math.round(this.yearDays() * D.AFTER_BIRTH)) return false;
    // Not while either of them is out after a great one, or in a body not their own.
    for (const id of [c.a, c.b]) {
      const e = this.entity(id);
      if (!e) continue;
      if (this.god.hunts?.huntOf?.(e) || this.god.living === e) return false;
    }
    return true;
  }

  callsToday() {
    return this.callsByDay[this.today] || 0;
  }

  // A decision point for a couple: the rules answer at once; Claude may answer for them.
  decide(c, { force = false } = {}) {
    if (!force && !this.canDecide(c)) return null;
    const C = (this.couples_[c.key] ||= {});
    C.decidedDay = this.today;
    const w = this.weigh(c);
    const opts = this.options(c);
    const offline = this.offlineChoice(c, w);
    const who = this.entity(c.a) || this.entity(c.b);
    const words = this.offlineWords(c, offline, w);
    const prov = safe(() => this.game.brain?.providers?.current?.(), null);
    const budget = safe(() => this.god.minds?.budgetLeft?.(), 0) > 0;
    if (prov && budget && who && this.callsToday() < D.CALLS_PER_DAY && this.pending.size < 2) {
      this.callsByDay[this.today] = this.callsToday() + 1;
      this.pending.set(c.key, { offline, words });
      const partner = this.entity(c.b === who.id ? c.a : c.b)?.name || 'your partner';
      const task = `You and ${partner} share a house in Hearthvale (${houseTitle(this.H.get(c.house))}). ${c.take ? 'Neither of you can carry a child; a foundling from Brindlecombe or Saltmere could be taken under your flame.' : 'You are thinking about having a child.'} What weighs on it: ${w.why.join('; ') || 'nothing much'}. Choose one: ${opts.map((o) => `"${o}" (${D.CHOICE_WORDS[o]})`).join(', ')}.`;
      askChoice(this.god, who, { task, choices: opts }).then((r) => {
        const p = this.pending.get(c.key);
        if (!p) return;
        this.pending.delete(c.key);
        if (r && opts.includes(r.choice)) this.resolve(c, r.choice, 'claude', { thought: r.thought, say: r.say }, w);
        else this.resolve(c, p.offline, 'offline', p.words, w);
      });
      return { pending: true, offline };
    }
    return this.resolve(c, offline, 'offline', words, w);
  }

  offlineWords(c, choice, w) {
    const p = this.name(c.b);
    if (choice === 'try') return { thought: `There is room at our hearth for one more. ${cap(p)} thinks so too.`, say: 'A little one. Why not now?' };
    if (choice === 'take_in') return { thought: 'There are children with no flame on the roads. One could have ours.', say: 'Let us ask the Reeve about a foundling.' };
    if (choice === 'ask_stones') return { thought: 'If something in the stones listens, I will ask it to bless us with a child.', say: 'I will go up to the stones in the morning.' };
    return { thought: `Not now. ${cap(w.why[0] || 'the times are hard')}.`, say: 'Next year, maybe.' };
  }

  resolve(c, choice, by, words, w = null) {
    const C = (this.couples_[c.key] ||= {});
    C.choice = choice;
    C.by = by;
    C.thought = words?.thought || '';
    C.say = words?.say || '';
    C.day = this.today;
    C.why = (w || this.weigh(c)).why;
    const e = this.entity(c.a) || this.entity(c.b);
    if (e) {
      this.god.thoughts?.set(e.id, { id: e.id, feeling: choice === 'wait' ? 'worry' : 'hope', thought: C.thought, say: C.say, by, kind: 'family', about: c.b, t: this.game.clock?.t ?? 0, why: by === 'offline' ? 'not_asked' : undefined });
      if (C.say && e.state !== 'sleep') safe(() => (typeof e.say === 'function' ? e.say(C.say) : null));
    }
    if (choice === 'try' || choice === 'ask_stones') C.tryingUntil = this.today + D.TRY_DAYS;
    if (choice === 'ask_stones') {
      C.asked = this.today;
      const f = [c.a, c.b].map((id) => this.entity(id)).find((x) => x && this.god.faith?.peek?.(x.id)?.stance === 'follower');
      if (f) safe(() => this.H.toTheStones(f, 'child', c.key));
      C.asker = f?.id || null;
    }
    if (choice === 'take_in' && !this.awaiting.some((x) => x.key === c.key)) this.awaiting.push({ key: c.key, house: c.house, a: c.a, b: c.b, day: this.today + 2 });
    const h = this.H?.get(c.house);
    const names = `${this.name(c.a)} and ${this.name(c.b)}`;
    if (h && choice !== 'wait') this.H.moment(h, null, 'child_wish', choice === 'take_in' ? `${names} mean to take in a child who needs a flame.` : choice === 'ask_stones' ? `${names} hope for a child, and one of them will ask at the stones.` : `${names} hope for a child.`, c.a, by);
    this.game.bus?.emit('god_birth', { phase: 'decided', key: c.key, choice, by });
    return { choice, by };
  }

  // ---------------------------------------------------------------- the pregnancy

  conceive(c, { blessed = false } = {}) {
    if (!c.bearer || this.preg.some((p) => !p.done && p.key === c.key)) return null;
    // Two people the player can see and click, both on the map (fix round 3: never a man alone).
    if (!this.shown(c.bearer) || !this.shown(c.other)) return null;
    const C = (this.couples_[c.key] ||= {});
    const p = { n: ++this.seq, key: c.key, mother: c.bearer, motherName: this.name(c.bearer), father: c.other, fatherName: this.name(c.other), house: c.house, since: this.today, due: this.today + this.carryDays(), blessed: !!(blessed || C.blessed), hard: null, labour: false, done: false, kind: 'carry' };
    this.preg.push(p);
    C.tryingUntil = 0;
    const h = this.H.get(c.house);
    if (h) this.H.moment(h, null, 'with_child', `${p.motherName} is with child${p.father ? ` by ${p.fatherName}` : ''}. The baby is due on day ${p.due}.`, c.a);
    this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.today, id: c.a, text: `${p.motherName} is with child: due on day ${p.due}.`, kind: 'family' });
    this.game.bus?.emit('god_birth', { phase: 'with_child', key: c.key, mother: p.mother, due: p.due });
    return p;
  }

  // The god blesses them (an offering taken with a child's ask, a healing touch on either).
  bless(id, how = 'touch') {
    let n = 0;
    for (const p of this.preg) {
      if (p.done || (p.mother !== id && p.father !== id)) continue;
      if (!p.blessed) n++;
      p.blessed = true;
      p.hard = false;
    }
    if (this.rest[id]?.why === 'weak') {
      this.rest[id].until = Math.min(this.rest[id].until, this.today);
      n++;
    }
    for (const c of this.couples()) {
      if ((c.a !== id && c.b !== id) || this.preg.some((p) => !p.done && p.key === c.key)) continue;
      const C = (this.couples_[c.key] ||= {});
      if (C.tryingUntil >= this.today && !C.blessed) {
        C.blessed = true;
        n++;
      }
    }
    if (n) {
      const e = this.entity(id);
      const h = this.H?.of(id);
      if (e && h) this.H.moment(h, null, 'blessed', how === 'offering' ? `The stones took ${shortName(e)}'s offering. The house feels blessed.` : `${shortName(e)} felt a warmth out of nowhere, and the house took it for a blessing.`, id);
      for (const m of h ? this.H.grown(h) : []) if (this.god.faith?.can?.(m)) safe(() => this.god.faith.add(m, 4, 'blessed'));
      this.game.bus?.emit('god_birth', { phase: 'blessed', id, how });
    }
    return n;
  }

  // ---------------------------------------------------------------- the birth

  attendant(p) {
    // The healer first (Mira, or anyone carrying a healing gift), then Petra the old midwife,
    // then the nearest grown neighbour or kin.
    const ok = (e) => e && this.alive(e) && !isMinor(this.game, e) && e.id !== p.mother && !this.H?.isSick?.(e.id) && !this.god.hunts?.huntOf?.(e) && !safe(() => this.god.economy?.away?.[e.id], null);
    const healer = (safe(() => this.god.people(), []) || []).filter((e) => ok(e) && (e.id === 'mira' || this.god.giftsOf?.(e)?.some((g) => g.power === 'healing')));
    if (healer.length) return { id: healer[0].id, as: 'healer' };
    const petra = this.entity('petra');
    if (ok(petra)) return { id: 'petra', as: 'midwife' };
    const h = this.H?.get(p.house);
    const near = (safe(() => this.god.people(), []) || []).filter((e) => ok(e) && e.id !== p.father && (this.H.neighbours(e.id, h?.head || p.father || '') || kinIds(this.god, p.father || '').has(e.id)));
    return near[0] ? { id: near[0].id, as: 'neighbour' } : p.father ? { id: p.father, as: 'family' } : null;
  }

  startLabour(p) {
    p.labour = true;
    p.labourAt = this.hour;
    const att = this.attendant(p);
    p.attend = att;
    const healerHelps = att?.as === 'healer' || att?.as === 'midwife';
    if (p.hard == null) p.hard = !p.blessed && this.rand() < D.HARD_CHANCE * (healerHelps ? 1 : 1.5);
    p.birthHour = Math.min(22, Math.max(this.hour, 6) + (p.hard ? 9 : 5));
    // The name: the parents choose among the village's names (one budgeted call, or the rules).
    p.sex = p.sex || (this.rand() < 0.5 ? 'f' : 'm');
    const names = this.nameChoices(p, p.sex);
    p.nameChoice = names[0];
    p.nameBy = 'offline';
    const who = this.entity(p.mother) || this.entity(p.father);
    const prov = safe(() => this.game.brain?.providers?.current?.(), null);
    if (who && prov && names.length > 1 && this.callsToday() < D.CALLS_PER_DAY && safe(() => this.god.minds?.budgetLeft?.(), 0) > 0) {
      this.callsByDay[this.today] = this.callsToday() + 1;
      const task = `Your ${p.sex === 'f' ? 'daughter' : 'son'} will be born today in Hearthvale. ${names[0] !== D.NAMES[p.sex][0] && this.H.get(p.house)?.gone?.some((g) => String(g.name).startsWith(names[0])) ? `${names[0]} was the name of someone dear the house lost. ` : ''}Choose the name you give the child.`;
      askChoice(this.god, who, { task, choices: names, tier: 'quick' }).then((r) => { // a name: a quick choice
        if (r && names.includes(r.choice) && !p.done) {
          p.nameChoice = r.choice;
          p.nameBy = 'claude';
        }
      });
    }
    const h = this.H.get(p.house);
    if (h) this.H.moment(h, null, 'labour', `${p.motherName}'s time has come.${att ? ` ${this.name(att.id)} ${att.as === 'healer' ? 'is sent for, with her satchel' : att.as === 'midwife' ? 'comes over, the old midwife' : 'comes to help'}.` : ''}`, p.mother);
    this.game.bus?.emit('god_birth', { phase: 'labour', mother: p.mother, attend: att?.id || null, hard: p.hard });
  }

  // Names they might choose: a dear one gone first (of their own house), then the village's.
  nameChoices(p, sex) {
    const out = [];
    const h = this.H?.get(p.house);
    for (const g of h?.gone || []) {
      const first = String(g.name || '').split(' ')[0];
      if (first && !out.includes(first)) out.push(first);
    }
    for (const r of Object.values(D.REMEMBERED)) if (r.sex === sex && r.of.some((x) => x === p.mother || x === p.father) && !out.includes(r.name)) out.push(r.name);
    const used = new Set([...(safe(() => this.god.people(), []) || []).map((e) => String(e.name || '').split(' ')[0]), ...Object.values(this.people).map((x) => x.name.split(' ')[0])]);
    const pool = D.NAMES[sex].filter((n) => !used.has(n) && !out.includes(n));
    const k = (this.seq * 7 + this.today * 3) % Math.max(1, pool.length);
    for (let i = 0; i < pool.length && out.length < 4; i++) out.push(pool[(k + i) % pool.length]);
    return out.slice(0, 4);
  }

  surname(p) {
    const h = this.H?.get(p.house);
    const fam = (id) => {
      const e = this.entity(id);
      const parts = String(e?.name || '').replace(/"[^"]*"\s*/g, '').trim().split(' ');
      return parts.length > 1 ? parts[parts.length - 1] : null;
    };
    return fam(p.father) || fam(p.mother) || (h && !/^the /i.test(h.flame) ? h.flame : 'Hearth');
  }

  birth(p) {
    if (p.done) return null;
    const id = `born_${++this.seq}`;
    const sex = p.sex || (this.rand() < 0.5 ? 'f' : 'm');
    // The name they chose at the labour (tester, step 9: it was chosen again, and lost).
    const first = p.nameChoice || this.nameChoices(p, sex)[0] || (sex === 'f' ? 'Mae' : 'Tam');
    const name = `${first} ${this.surname(p)}`;
    const h = this.H.get(p.house);
    // Both parents, both on the map (a pregnancy whose father was lost on the way: still two names).
    const parents = [p.mother, p.father].filter((x) => x && this.entity(x));
    const rec = { id, name, sex, born: this.today, parents, parentNames: [this.name(p.mother) || p.motherName, this.name(p.father) || p.fatherName].filter(Boolean), house: p.house, home: h?.house || 'town_square', kind: p.kind === 'take_in' ? 'foundling' : 'born', bed: null };
    this.people[id] = rec;
    const e = this.make(rec);
    p.done = true;
    p.born = id;
    p.bornDay = this.today;
    // The household: a new member, the lying-in paid from the purse and larder.
    if (h) {
      if (!h.members.includes(id)) h.members.push(id);
      this.H.draw(h, 'food', D.BIRTH_FOOD);
      const paid = this.H.spend(h, Math.min(h.store.coin, D.BIRTH_COIN), 'the lying-in');
      const att = p.attend && this.H.of(p.attend.id);
      if (paid && att && att !== h && (p.attend.as === 'healer' || p.attend.as === 'midwife')) this.H.deposit(att, paid, 'a birth attended');
    }
    // The mother rests from work (longer after a hard labour).
    if (p.mother && this.entity(p.mother)) this.rest[p.mother] = { until: this.today + (p.hard ? D.HARD_REST : D.REST_DAYS), why: p.hard ? 'weak' : 'birth' };
    this.bonds(rec, p);
    const C = (this.couples_[p.key] ||= {});
    C.lastBirth = this.today;
    C.blessed = false;
    this.log.push({ day: this.today, id, name, house: p.house, parents: rec.parentNames, kind: rec.kind, hard: !!p.hard, by: p.nameBy || 'offline' });
    if (this.log.length > 30) this.log.shift();
    const att = p.attend ? this.name(p.attend.id) : null;
    const text = p.hard
      ? `A long labour at ${h ? houseTitle(h).replace(/^The /, 'the ') : 'home'}: ${att ? `${att} stayed till it was done` : 'it went on into the evening'}. ${p.motherName} is weak, but ${first} is born, small and loud and well.`
      : `${first} is born to ${rec.parentNames.join(' and ')}${att ? `, ${att} at the bedside` : ''}. ${sex === 'f' ? 'A girl' : 'A boy'}, and well.`;
    if (h) this.H.moment(h, null, 'birth', text, id, p.nameBy || 'offline');
    if (e) safe(() => this.god.growth?.note?.('birth', id, name));
    this.game.bus?.emit('god_birth', { phase: 'born', id, name, house: p.house, hard: !!p.hard, mother: p.mother });
    // The village hears of it, and the house thinks about it (one quiet thought, the minds).
    const dad = this.entity(p.father) || this.entity(p.mother);
    if (dad) safe(() => this.god.minds?.think?.(dad, { kind: 'family', about: id, feeling: 'joy', offline: { thought: `${first}. Ours. I never knew a thing could be so small and so loud.`, say: `Come and see ${first}!` }, prompt: `Your child ${first} was just born${p.hard ? ' after a long, hard labour' : ''}.`, quiet: false }));
    safe(() => this.game.village?.addRumor?.('birth', { victim: id, witnesses: parents, source: parents[0] || 'village' }));
    return e || rec;
  }

  // A foundling from Brindlecombe or Saltmere taken under a couple's flame (a couple where
  // neither can carry; or the Reeve's answer for a child with no one): a child of 1 to 8.
  takeIn(x) {
    const h = this.H?.get(x.house);
    const c = this.couples().find((y) => y.key === x.key);
    if (!h || !c) return null;
    const id = `born_${++this.seq}`;
    const sex = this.rand() < 0.5 ? 'f' : 'm';
    const p = { house: x.house, mother: c.a, father: c.b };
    // A foundling comes with a name of their own (from the village names nobody here carries).
    const used = new Set([...(safe(() => this.god.people(), []) || []).map((e) => String(e.name || '').split(' ')[0]), ...Object.values(this.people).map((y) => y.name.split(' ')[0])]);
    const pool = D.NAMES[sex].filter((n) => !used.has(n));
    const first = pool[(this.seq * 5) % Math.max(1, pool.length)] || (sex === 'f' ? 'Wren' : 'Bryn');
    const from = this.rand() < 0.5 ? 'Brindlecombe' : 'Saltmere';
    const age0 = 1 + Math.floor(this.rand() * 8);
    // Taken in, never born to them: the two who took the child in are its keepers, not parents.
    const parents = [c.a, c.b].filter((y) => y && this.entity(y));
    // The flame they come under names them (Hess keeps the Morrow flame: Tamsin Morrow).
    const fam = h.flame && !/^the /i.test(h.flame) ? h.flame : this.surname(p);
    const rec = { id, name: `${first} ${fam}`, sex, born: this.today, arrived: this.today, age0, parents, keepers: [...parents], parentNames: [this.name(c.a), this.name(c.b)], house: x.house, home: h.house, kind: 'foundling', from, bed: null };
    this.people[id] = rec;
    const e = this.make(rec);
    if (!h.members.includes(id)) h.members.push(id);
    (h.adopted ||= []).push(id);
    for (const par of parents) {
      setTag(this.god, par, id, 'ward');
      setTag(this.god, id, par, 'family');
      adjust(this.god, par, id, { warmth: 60, trust: 40 }, 'took them under their flame');
      adjust(this.god, id, par, { warmth: 35, trust: 30 }, 'was taken under their flame');
    }
    const C = (this.couples_[x.key] ||= {});
    C.lastBirth = this.today;
    this.log.push({ day: this.today, id, name: rec.name, house: x.house, parents: rec.parentNames, kind: 'foundling', from });
    this.H.moment(h, null, 'taken_in', `${first}, ${age0} years old, came up the road from ${from} with the carter, and ${rec.parentNames.join(' and ')} took ${sex === 'f' ? 'her' : 'him'} under their flame.`, id);
    safe(() => this.god.growth?.note?.('arrived', id, rec.name));
    this.game.bus?.emit('god_birth', { phase: 'taken_in', id, house: x.house });
    return e;
  }

  // The new person in the world, at home, with a cradle if there is free floor for one.
  make(rec) {
    const Y = this.yearDays();
    const age = rec.kind === 'foundling' && Number.isFinite(rec.age0) ? rec.age0 + ageFrom(rec.arrived ?? rec.born, this.today, Y) : ageFrom(rec.born, this.today, Y);
    const prof = makeProfile({ id: rec.id, name: rec.name, sex: rec.sex, age, home: rec.home, parents: rec.parents, kind: rec.kind });
    const spot = this.spotIn(rec.home);
    const e = placePerson(this.game, prof, spot);
    if (!e) return null;
    safe(() => this.game.calendar?.registerBorn?.(rec.id, rec.kind === 'foundling' && Number.isFinite(rec.age0) ? rec.arrived ?? rec.born : rec.born, rec.kind === 'foundling' ? rec.age0 || 0 : 0));
    refreshPerson(this.game, e, { ...rec, born: rec.kind === 'foundling' && Number.isFinite(rec.age0) ? (rec.arrived ?? rec.born) - rec.age0 * Y : rec.born }, Y);
    if (!rec.bed) rec.bed = this.placeCradle(rec);
    else this.restoreCradle(rec);
    return e;
  }

  spotIn(locId) {
    const L = safe(() => this.game.locations?.get?.(locId), null);
    return L?.center ? { x: L.center.x, y: L.center.y } : null;
  }

  // A cradle on free floor inside the house: never on an object, never moving one. Only for a baby
  // (a foundling of seven sleeps like any child, not squeezed into a cradle: tester, fix round 3).
  placeCradle(rec) {
    const Y = this.yearDays();
    const age = rec.kind === 'foundling' && Number.isFinite(rec.age0) ? rec.age0 + ageFrom(rec.arrived ?? rec.born, this.today, Y) : ageFrom(rec.born, this.today, Y);
    if (age >= 2) return null;
    const g = this.game;
    const b = (g.map?.buildings || []).find((x) => x.id === rec.home);
    const O = g.objects;
    if (!b?.interior || !O?.add) return null;
    const I = b.interior;
    // One tile (a cradle, fix round 3), never the door's column; a tile with nothing standing just
    // above it first, so it never reads as stacked under a barrel or a shelf (tester).
    const cands = [];
    for (let y = I.y; y < I.y + I.h; y++) {
      for (let x = I.x; x < I.x + I.w; x++) {
        if (!this.freeTile(x, y)) continue;
        if ((b.doorTiles || []).some((d) => d.tx === x)) continue;
        const above = O.tileIndex?.[O._idx(x, y - 1)];
        cands.push({ x, y, clear: !above?.length || above.every((o) => o.objType === 'bed') });
      }
    }
    const pick = cands.find((c) => c.clear) || cands[0];
    if (!pick) return null;
    const fp = { x: pick.x, y: pick.y, w: 1, h: 1 };
    safe(() => O.add(this.cradleObject(rec, fp)));
    return fp;
  }

  // A cradle, one tile long and about half a bed (fix round 3: it was the cot, as big as a bed).
  cradleObject(rec, fp) {
    return this.game.god.building?.makeObject?.({ objType: 'bed', id: `cradle_${rec.id}`, footprint: { x: fp.x, y: fp.y + (fp.h > 1 ? 1 : 0), w: 1, h: 1 }, owner: rec.id, cradle: true, sprite: 'prop:cradle', name: `${rec.name.split(' ')[0]}’s cradle` }) || null;
  }

  // Babies are carried, never walk: in the arms of whoever holds them, else laid in the cradle
  // to sleep (every frame, so the bundle moves with the one who carries it).
  carry() {
    for (const rec of Object.values(this.people)) {
      const e = this.entity(rec.id);
      if (!e) continue;
      if (e._body && e._body.stage !== 'baby') {
        // Grown out of arms and cradle (tester, fix round 3): nobody holds them, nothing lays them.
        if (e._heldBy?._holding === e) e._heldBy._holding = null;
        e._heldBy = null;
        e._laidIn = null;
        continue;
      }
      if (!e._body) continue;
      const by = e._heldBy;
      if (by && !by.removed && by._holding === e && e.state !== 'sleep') {
        e.x = by.x;
        e.y = by.y + 1;
        continue;
      }
      // Asleep, or awake with nobody of the house to hold them: laid in the cradle.
      e._laidIn = null;
      if (!e.inBed) {
        const c = this.game.objects?.get?.(`cradle_${rec.id}`);
        if (c && !c.removed) {
          // Just in front of the cradle in the draw order, drawn lying under its hood.
          e.x = c.x;
          e.y = c.y + (e.state === 'sleep' ? -4 : 0.5);
          if (e.state !== 'sleep') e._laidIn = c;
        }
      }
    }
  }

  restoreCradle(rec) {
    const O = this.game.objects;
    if (!O?.add || O.get?.(`cradle_${rec.id}`)) return;
    const fp = rec.bed;
    // An old save kept a cot two tiles long: the cradle stands on its foot tile.
    if (fp && fp.h > 1) {
      rec.bed = { x: fp.x, y: fp.y + 1, w: 1, h: 1 };
      return this.restoreCradle(rec);
    }
    if (!fp || !this.freeTile(fp.x, fp.y)) return;
    const o = this.cradleObject(rec, fp);
    if (o) safe(() => O.add(o));
  }

  freeTile(tx, ty) {
    const g = this.game;
    const M = g.map;
    if (!M?.inBounds?.(tx, ty)) return false;
    const t = M.tileAt(tx, ty);
    if (t !== 5 && t !== 12 && t !== 13) return false; // floor, stone floor, rug
    const O = g.objects;
    const list = O?.tileIndex?.[O._idx(tx, ty)];
    if (list?.length) return false;
    return !safe(() => g.objects?.doorAt?.(tx, ty), null);
  }

  // Kin bonds for the new person: parents, grandparents, brothers and sisters.
  bonds(rec, p) {
    const id = rec.id;
    const g = this.god;
    for (const par of rec.parents) {
      setTag(g, par, id, 'child');
      setTag(g, id, par, 'parent');
      adjust(g, par, id, { warmth: 90, trust: 60 }, 'their baby');
      adjust(g, id, par, { warmth: 80, trust: 80 }, 'a parent');
      const pe = this.entity(par);
      const fam = pe?.profile?.family;
      if (fam) {
        fam.child = [...new Set([...(fam.child || []), id])];
        for (const gp of fam.parent || []) {
          setTag(g, gp, id, 'family');
          setTag(g, id, gp, 'family');
          adjust(g, gp, id, { warmth: 70, trust: 40 }, 'a grandchild');
        }
      }
      for (const k of kinIds(g, par)) {
        const ke = this.entity(k);
        if (!ke || ke.id === id || rec.parents.includes(k)) continue;
        if (bondOf(g, par, k)?.label === 'child' || bondOf(g, k, par)?.label === 'parent') {
          setTag(g, k, id, 'sibling');
          setTag(g, id, k, 'sibling');
          adjust(g, k, id, { warmth: 50, trust: 30 }, 'a new brother or sister');
          if (isMinor(this.game, ke)) adjust(g, id, k, { warmth: 50, trust: 50 }, 'a brother or sister');
        }
      }
    }
    const prof = this.entity(id)?.profile;
    if (prof) prof.family.parent = [...rec.parents];
    void p;
  }

  // A foundling's card: taken in, never born here; who took them in and where they came from.
  takenInWords(rec, age = null) {
    const by = (rec.keepers || rec.parents || []).map((x) => this.name(x)).filter(Boolean);
    const names = by.length ? by.join(' and ') : rec.parentNames?.length ? rec.parentNames.join(' and ') : 'a household of the village';
    const from = rec.from ? ` from ${rec.from}` : '';
    const old = Number.isFinite(age) ? ` ${cap(stageWord(age))}, ${age === 0 ? 'not a year old' : `${age} year${age === 1 ? '' : 's'} old`}.` : '';
    return `A foundling, not born here: came up the road${from}${rec.oldSave ? '' : ' with the carter'} and was taken in by ${names} on day ${rec.arrived ?? rec.born}.${old}`;
  }

  // Who someone is to a child of this house, in words ("born to Nell and Oswin", "taken in by…").
  originWords(id) {
    const rec = this.people[id];
    if (!rec) return null;
    if (rec.kind === 'foundling') return `taken in by ${(rec.keepers || rec.parents || []).map((x) => this.name(x)).join(' and ') || 'the house'}${rec.from ? `, from ${rec.from}` : ''}`;
    return `born to ${(rec.parentNames || []).join(' and ')}`;
  }

  // Someone the player can see and click: a person on the map, alive, with a card.
  shown(id) {
    if (!id || String(id).startsWith('bg:')) return false;
    const e = this.entity(id);
    return !!e && this.alive(e) && !e.hidden && !e.presence && !!e.profile;
  }

  // An old save (steps 9–10, fix rounds 1–2): a background wife's pregnancy, couple or baby now
  // belongs to the real villager she is; a baby shown with one parent gets the other (the one
  // parent's spouse, if anyone), or is marked a foundling taken in by those who keep them.
  repair() {
    const fixed = [];
    for (const [old, to] of Object.entries(D.OLD_BG)) {
      if (!this.entity(to.id)) continue;
      const oldKey = `${to.of}+bg`;
      const newKey = [to.id, to.of].sort().join('+');
      if (this.couples_[oldKey]) {
        this.couples_[newKey] = { ...this.couples_[oldKey], ...(this.couples_[newKey] || {}) };
        delete this.couples_[newKey].bgGone;
        delete this.couples_[oldKey];
        fixed.push(`couple ${oldKey} -> ${newKey}`);
      }
      for (const p of this.preg) {
        if (p.key === oldKey) p.key = newKey;
        if (p.mother === old) {
          p.mother = to.id;
          p.motherName = this.name(to.id);
          fixed.push(`pregnancy ${p.n}: mother ${to.id}`);
        }
        if (p.father === old) {
          p.father = to.id;
          p.fatherName = this.name(to.id);
        }
        if (p.attend?.id === old) p.attend = null;
      }
      for (const x of this.awaiting) if (x.key === oldKey) x.key = newKey;
      for (const r of this.log) if (Array.isArray(r.parents)) r.parents = r.parents.map((n) => (n === old.slice(3) ? this.name(to.id) : n));
    }
    for (const rec of Object.values(this.people)) {
      if (rec.kind === 'foundling') {
        if (!rec.keepers) rec.keepers = [...(rec.parents || [])];
        continue;
      }
      const ps = (rec.parents || []).filter((x) => this.entity(x));
      if (ps.length >= 2) continue;
      // The missing parent: the one parent's spouse or partner (Nell, for Oswin's baby).
      const one = ps[0] || null;
      let other = null;
      if (one) for (const e of safe(() => this.god.people(), []) || []) if (e.id !== one && e.id !== rec.id && this.shown(e.id) && ['spouse', 'partner'].includes(bondOf(this.god, one, e.id)?.label)) other = other || e.id;
      // Only a man and a woman can have been its parents (two women or two men took it in).
      if (one && other && this.sexOf(this.entity(one)) === this.sexOf(this.entity(other))) other = null;
      if (one && other) {
        const both = this.sexOf(this.entity(other)) === 'f' ? [other, one] : [one, other];
        rec.parents = both;
        rec.parentNames = both.map((x) => this.name(x));
        safe(() => this.bonds(rec, {}));
        fixed.push(`${rec.id}: both parents (${rec.parentNames.join(' and ')})`);
      } else {
        // Nobody to be the other parent: a foundling taken in by whoever keeps them.
        const h = this.H?.of(rec.id) || this.H?.get(rec.house);
        const keepers = ps.length ? ps : h ? this.H.grown(h).map((e) => e.id).slice(0, 2) : [];
        rec.kind = 'foundling';
        rec.keepers = keepers;
        // The one parent's partner took the child in with them (Sabeth with Hess).
        if (ps.length === 1) for (const m of safe(() => this.god.people(), []) || []) if (m.id !== ps[0] && m.id !== rec.id && keepers.length < 2 && this.shown(m.id) && ['spouse', 'partner'].includes(bondOf(this.god, ps[0], m.id)?.label)) keepers.push(m.id);
        rec.parents = keepers;
        rec.parentNames = keepers.map((x) => this.name(x));
        rec.arrived = rec.arrived ?? rec.born;
        rec.age0 = rec.age0 ?? 0;
        rec.from = rec.from || 'Brightwater';
        rec.oldSave = true;
        if (h) (h.adopted ||= []).includes(rec.id) || h.adopted.push(rec.id);
        fixed.push(`${rec.id}: a foundling taken in by ${rec.parentNames.join(' and ') || 'the house'}`);
      }
    }
    this.repaired = fixed;
    return fixed;
  }

  // ---------------------------------------------------------------- systems that ask

  // A mother resting after a birth (economy: no work today), or labouring.
  restingWhy(id) {
    const r = this.rest[id];
    if (r && r.until >= this.today) return r.why === 'weak' ? 'weak after a long labour' : 'resting after the birth';
    const p = this.preg.find((x) => !x.done && x.mother === id);
    if (p?.labour) return 'in labour';
    if (p && p.due - this.today <= 1) return 'near her time';
    return null;
  }

  // How much a person eats (a baby at the breast eats little of the larder).
  eats(e) {
    const rec = this.people[e?.id];
    if (!rec) return null;
    const a = this.ageOf(e) ?? 0;
    return a < 2 ? 0.3 : a < 16 ? 0.6 : 1;
  }

  entryFor(npc, base, hour) {
    // A baby awake: held, or awake in the cradle when nobody of the house is home (tester).
    if (this.people[npc.id] && npc._body?.stage === 'baby' && base?.activity === 'rest') {
      const by = npc._heldBy;
      return { ...base, vl: `god-babe-${npc.id}-${by?.id || 'cradle'}`, doing: by ? `awake, in ${shortName(by)}’s arms` : 'awake in the cradle' };
    }
    // The healer (or whoever attends) goes to the mother's house while she labours.
    for (const p of this.preg) {
      if (p.done || !p.labour) continue;
      const home = this.H.get(p.house)?.house;
      if (!home) continue;
      if (p.attend?.id === npc.id) return { activity: 'visit', at: home, vl: `god-birth-${p.n}`, doing: `attending ${p.motherName}'s labour` };
      if (p.mother === npc.id) return { activity: 'sleep', at: home, vl: `god-labour-${p.n}`, doing: 'in labour' };
      if (p.father === npc.id && hour >= 6) return { activity: 'rest', at: home, vl: `god-wait-${p.n}`, doing: 'waiting by the door' };
    }
    const why = this.restingWhy(npc.id);
    if (why && hour >= 6 && hour < 21 && base?.activity !== 'sleep' && base?.activity !== 'eat') {
      const home = this.H?.of(npc.id)?.house || npc.profile?.home;
      return { activity: 'rest', at: home, vl: `god-rest-${npc.id}`, doing: why };
    }
    return null;
  }

  // ---------------------------------------------------------------- the card

  cardFor(id) {
    const out = [];
    const p = this.pregnancyOf(id);
    if (p) {
      const left = p.due - this.today;
      const when = left <= 0 ? (p.labour ? 'in labour now' : 'due today') : left === 1 ? 'due tomorrow' : `due in ${left} days (day ${p.due})`;
      const him = (this.sexOf(this.entity(id)) || D.SEX[id]) === 'f' ? 'her' : 'him';
      out.push(p.mother === id ? `With child: ${when}.${p.blessed ? ' Blessed.' : ''}` : `${p.motherName} is with child by ${him}: ${when}.`);
    }
    const r = this.restingWhy(id);
    if (r && !p) out.push(cap(r) + (this.rest[id] ? `, until day ${this.rest[id].until}.` : '.'));
    const rec = this.people[id];
    if (rec) {
      const e = this.entity(id);
      const age = e ? this.ageOf(e) : 0;
      out.push(rec.kind === 'foundling' ? this.takenInWords(rec, age) : `Born on day ${rec.born} to ${rec.parentNames?.length ? rec.parentNames.join(' and ') : 'parents unknown'}. ${cap(stageWord(age))}, ${age === 0 ? 'not a year old' : `${age} year${age === 1 ? '' : 's'} old`}.`);
    }
    // A parent's card names each child and the other parent (both, always).
    const me = this.entity(id);
    for (const k of Object.values(this.people)) {
      if (k.id === id || !(k.parents || []).includes(id)) continue;
      const other = (k.parents || []).filter((x) => x !== id).map((x) => this.name(x));
      const first = k.name.split(' ')[0];
      if (k.kind === 'foundling') out.push(`Took in ${first}${other.length ? ` with ${other.join(' and ')}` : ''}${k.from ? `, a foundling from ${k.from}` : ''}, on day ${k.arrived ?? k.born}.`);
      else out.push(`${this.sexOf(me) === 'f' ? 'Mother' : 'Father'} of ${first}${other.length ? ` (with ${other.join(' and ')})` : ''}, born on day ${k.born}.`);
    }
    const c = this.coupleOf(id);
    const C = c && this.couples_[c.key];
    if (C?.tryingUntil >= this.today && !p) out.push(`Hoping for a child${C.blessed ? ' (blessed)' : ''}.`);
    if (C?.choice && C.day && this.today - C.day <= 3) out.push(`Thought on a child: “${C.thought}” → ${D.CHOICE_WORDS[C.choice]}${C.by === 'claude' ? ' (Claude)' : ' (offline rules)'}.`);
    return out;
  }

  // ---------------------------------------------------------------- time

  listen() {
    if (this._listening) return;
    this._listening = true;
    const bus = this.game.bus;
    if (!bus?.on) return;
    bus.on('god_sign', (p) => safe(() => p?.sign === 'mend' && p.about && this.bless(p.about, 'touch')));
    bus.on('god_prayer', (p) => safe(() => this.onPrayer(p)));
    bus.on('god_offering_taken', (p) => safe(() => {
      const o = p?.n && this.god.offerings?.get?.(p.n);
      if (p?.accepted && !p.quiet && o?.ask?.kind === 'child') this.bless(o.id, 'offering');
    }));
  }

  // One who chose to ask at the stones brings an offering with the ask.
  onPrayer(p) {
    const e = this.entity(p?.id);
    if (!e) return;
    for (const c of this.couples()) {
      const C = this.couples_[c.key];
      if (!C || C.asker !== e.id || C.askedDone) continue;
      C.askedDone = true;
      const partner = this.name(c.a === e.id ? c.b : c.a);
      safe(() => this.god.offerings?.bring?.(e, 'candle', { kind: 'child', about: c.a === e.id ? c.b : c.a, text: `A child for ${partner} and me, if you will bless it.` }));
    }
  }

  update(dt) {
    safe(() => this.carry());
    this._t += dt;
    if (this._t < 1) return;
    this._t = 0;
    const day = this.today;
    const hour = this.hour;
    if (this._day == null) this._day = day;
    if (day !== this._day && hour >= 6) {
      this._day = day;
      this.morning();
    }
    for (const p of this.preg) {
      if (p.done) continue;
      if (!p.labour && day >= p.due && hour >= 6) this.startLabour(p);
      if (p.labour && (hour >= p.birthHour || day > p.due)) this.birth(p);
    }
    for (const id of Object.keys(this.rest)) if (this.rest[id].until < day) delete this.rest[id];
    // Someone who went up to ask for a child, standing by the stones, brings the ask even if
    // the prayer's spot left them a few strides short (tester, step 9).
    const s = this.god.shrine;
    if (s && !this.god.shrineless) {
      for (const C of Object.values(this.couples_)) {
        if (!C.asker || C.askedDone || this.today - (C.asked ?? -99) > 2) continue;
        const e = this.entity(C.asker);
        if (e && !e.dead && Math.hypot(e.x - s.x, e.y - s.y) < 150) this.onPrayer({ id: e.id });
      }
    }
  }

  morning() {
    // Babies and children grow (their day and their look follow their stage).
    const Y = this.yearDays();
    for (const rec of Object.values(this.people)) {
      const e = this.entity(rec.id);
      if (!e) continue;
      // The family may have moved (a new house, an empty one): home is where the household is.
      const hh = this.H?.of(rec.id);
      if (hh) {
        rec.house = hh.id;
        rec.home = hh.house;
      }
      const r = refreshPerson(this.game, e, { ...rec, born: rec.kind === 'foundling' && Number.isFinite(rec.age0) ? (rec.arrived ?? rec.born) - rec.age0 * Y : rec.born }, Y);
      if (r?.grew && (r.stage === 'adult')) {
        const h = this.H?.of(rec.id);
        if (h) this.H.moment(h, null, 'grown', `${rec.name.split(' ')[0]} is ${r.age} today: grown, to the village.`, rec.id);
      }
    }
    safe(() => refreshKin(this.god)); // Kit Tolley grows up too (fix round 3)
    for (const x of this.awaiting.filter((y) => y.day <= this.today)) {
      this.awaiting.splice(this.awaiting.indexOf(x), 1);
      this.takeIn(x);
    }
    for (const p of this.preg) if (!p.done && p.mother && !this.alive(this.entity(p.mother))) p.done = true; // a mother who died: no birth (never shown)
    // Couples: those trying may conceive; others may come to a decision point.
    for (const c of this.couples()) {
      const C = (this.couples_[c.key] ||= {});
      if (C.tryingUntil >= this.today && !c.take && !this.preg.some((p) => !p.done && p.key === c.key)) {
        const chance = D.CONCEIVE * (C.blessed ? 2 : 1) * (this.H.standing(this.H.get(c.house)) === 'desperate' ? 0.5 : 1);
        if (this.rand() < chance) this.conceive(c);
        continue;
      }
      if (!this.canDecide(c)) continue;
      // Not every morning: a couple comes to it now and then (a third of the mornings it may).
      if (this.rand() < 0.34) this.decide(c);
    }
  }

  // ---------------------------------------------------------------- saves

  serialize() {
    return {
      v: 1,
      day: this._day,
      seq: this.seq,
      preg: this.preg.filter((p) => !p.done || this.today - (p.bornDay ?? p.since) < 30).slice(-20).map((p) => ({ ...p, attend: p.attend ? { ...p.attend } : null })),
      people: JSON.parse(JSON.stringify(this.people)),
      couples: JSON.parse(JSON.stringify(this.couples_)),
      rest: { ...this.rest },
      log: this.log.slice(-30),
      awaiting: this.awaiting.map((x) => ({ ...x })),
      pending: [...this.pending].map(([key, v]) => ({ key, offline: v.offline, words: v.words })),
      callsByDay: Object.fromEntries(Object.entries(this.callsByDay).slice(-10)),
    };
  }

  deserialize(d) {
    if (!d || typeof d !== 'object') return;
    const num = (v, lo, hi, dflt) => (Number.isFinite(v) ? clamp(v, lo, hi) : dflt);
    this.seq = num(d.seq, 0, 1e6, 0);
    this._day = Number.isFinite(d.day) ? d.day : null;
    this.preg = (Array.isArray(d.preg) ? d.preg : []).filter((p) => p && typeof p.key === 'string' && Number.isFinite(p.due)).map((p) => ({ ...p, labour: !!p.labour }));
    this.people = {};
    for (const [id, r] of Object.entries(d.people || {})) if (r && typeof r.name === 'string' && Number.isFinite(r.born) && /^born_\d+$/.test(id)) this.people[id] = { ...r, id };
    this.couples_ = d.couples && typeof d.couples === 'object' ? JSON.parse(JSON.stringify(d.couples)) : {};
    this.rest = d.rest && typeof d.rest === 'object' ? { ...d.rest } : {};
    this.log = Array.isArray(d.log) ? d.log.filter((x) => x && typeof x.name === 'string').slice(-30) : [];
    this.callsByDay = d.callsByDay && typeof d.callsByDay === 'object' ? { ...d.callsByDay } : {};
    this.awaiting = Array.isArray(d.awaiting) ? d.awaiting.filter((x) => x && typeof x.key === 'string' && Number.isFinite(x.day)) : [];
    this.pending.clear();
    this._decideOnLoad = Array.isArray(d.pending) ? d.pending.filter((x) => x && typeof x.key === 'string' && typeof x.offline === 'string') : [];
  }

  // After begin: the babies and foundlings made again where they live; a call out when saved
  // decided offline now.
  afterBegin() {
    this.listen();
    if (this._day == null) this._day = this.today;
    safe(() => this.repair());
    for (const rec of Object.values(this.people)) {
      const h = this.H?.get(rec.house) || this.H?.of(rec.id);
      if (h) rec.home = h.house;
      this.make(rec);
      const e = this.entity(rec.id);
      if (e && h && !h.members.includes(rec.id) && !this.H.of(rec.id)) h.members.push(rec.id);
    }
    for (const x of this._decideOnLoad || []) {
      const c = this.couples().find((y) => y.key === x.key);
      if (c) this.resolve(c, x.offline, 'offline', x.words);
    }
    this._decideOnLoad = [];
  }
}

export { stageFor };
export const BIRTH_IDS = /^born_\d+$/;
void COMPANION_ID;
