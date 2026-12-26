// The game's rules and its living floor, with no drawing and no AI in it: the page draws it, a robot can play it.
// Time runs only through update(dt). Things that happen are told through on(type, data).
import { makePeople, rng, CHORES, ITEM_FIELDS, FIELDS, itemText } from './facts.js';
import { ROOMS, roomById, roomAt, SPOTS, BEDS, SEATS, STATIONS, MEETING, findPath, walkable, nearestFree } from './layout.js';
import { judge } from './judge.js';
import * as say from './lines.js';

export const DAYS_NEEDED = 3;
export const PHASE_LEN = { night: 46, morning: 46, day: 84 };
export const FIRST_NIGHT = 30;
export const READ_TIME = 5; // seconds of the night that one new thing takes to read
export const VOTE_AT = 45; // from here on somebody votes against you
export const RULES = {
  true: -7, vague: 7, vagueMore: 4, wrong: 19, // vague gets worse each time in the same body
  searchOwnSeen: 6, searchOtherSeen: 18, inRoomSeen: 9, nightRoomSeen: 22, nightWalkSeen: 7, woke: 20,
  choreMissed: 6, choreClumsy: 3, choreOther: 6, choreDone: -2, daily: 3,
};
const WALK = 2.5;
const RUN = 4.3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export class Game {
  constructor({ seed = 1, save = null } = {}) {
    this.handlers = [];
    if (save) {
      Object.assign(this, structuredClone(save));
      this.r = rng(1);
      this.r.set(save.rstate);
    } else {
      this.seed = seed;
      this.r = rng(seed * 7919 + 13);
      this.alive = [0, 1, 2, 3, 4];
      this.body = null;
      this.day = 0;
      this.bodyDays = 0;
      this.deaths = 0;
      this.phase = 'enter';
      this.notes = {}; // person -> [fields known]
      this.susp = Array.from({ length: 5 }, (_, i) => Array.from({ length: 5 }, (_, j) => (i === j ? 0 : 6 + Math.floor(this.r() * 14))));
      this.mem = Array.from({ length: 5 }, () => ({})); // who -> target -> last reason
      this.blameLog = []; // what gave you away
      this.stats = { answers: 0, right: 0, vague: 0, wrong: 0, streak: 0, best: 0, traps: 0, accused: 0, chores: 0, bodies: 0, searches: 0, prepared: 0 };
      this.resetBody();
    }
    this.people = makePeople(this.seed);
    this.actors = this.people.map((p) => this.makeActor(p));
    this.t = save ? 0 : 0;
    this.q = null;
    this.meeting = null;
    this.busy = null;
    this.corpse ??= null;
    this.placeInBeds();
    if (save) this.startMorning(true);
  }
  on(fn) { this.handlers.push(fn); }
  emit(type, data = {}) { for (const h of this.handlers) h(type, data); }
  toJSON() {
    const { seed, alive, body, day, bodyDays, deaths, phase, notes, susp, mem, blameLog, stats, asked, claims, vagues, choresLeft, choresDone, seenNight, corpse, outNight } = this;
    return structuredClone({ seed, alive, body, day, bodyDays, deaths, phase, notes, susp, mem, blameLog, stats, asked, claims, vagues, choresLeft, choresDone, seenNight, corpse, outNight, rstate: this.r.state() });
  }

  resetBody() {
    this.asked = {};
    this.claims = {}; // field -> what you said, when it was wrong or vague
    this.vagues = 0;
    this.choresLeft = [];
    this.choresDone = [];
    this.seenNight = null;
    this.outNight = false;
  }
  makeActor(p) {
    return { id: p.id, x: 0, z: 0, a: 0, state: 'lie', speed: 0, queue: [], path: null, stir: 0, awake: false, bubble: null, bubbleT: 0 };
  }
  placeInBeds() {
    for (const a of this.actors) {
      const b = BEDS[this.people[a.id].room];
      Object.assign(a, { x: b.x, z: b.z, a: 0, state: 'lie', queue: [], path: null, awake: false, stir: 0, speed: 0 });
      if (!this.alive.includes(a.id)) a.state = 'gone';
    }
    if (this.corpse) Object.assign(this.actors[this.corpse.id], { x: this.corpse.x, z: this.corpse.z, state: 'dead' });
  }
  get me() { return this.body == null ? null : this.people[this.body]; }
  get mine() { return this.body == null ? null : this.actors[this.body]; }
  get others() { return this.alive.filter((i) => i !== this.body); }
  suspOf(i) { return this.body == null ? 0 : this.susp[i][this.body]; }
  get tension() { return this.body == null ? 0 : Math.max(0, ...this.others.map((i) => this.suspOf(i))); }
  votesNow() { return this.others.filter((i) => this.topOf(i) === this.body).length; }
  get votesNeeded() { return Math.floor(this.others.length / 2) + 1; }
  get canLeave() { return this.phase === 'night' && this.body != null && this.bodyDays >= DAYS_NEEDED; }
  known(pid) { return this.notes[pid] || []; }
  learn(pid, fields) {
    const k = (this.notes[pid] ||= []);
    const fresh = fields.filter((f) => !k.includes(f));
    k.push(...fresh);
    return fresh;
  }
  owner(room) { return this.people.find((p) => p.room === room) || null; }
  placeName(room) { const o = this.owner(room); return o ? (o.id === this.body ? 'your room' : `the room of ${o.name}`) : room === 'hall' ? 'the corridor' : `the ${roomById[room].name.toLowerCase()}`; }

  // ------------------------------------------------------------ suspicion
  suspect(i, target, amount, why) {
    if (!this.alive.includes(i) || i === target || i === this.body) return 0;
    const k = amount > 0 && target === this.body ? 1 + this.deaths * 0.12 : 1;
    const before = this.susp[i][target];
    this.susp[i][target] = clamp(before + amount * k, 0, 100);
    const d = this.susp[i][target] - before;
    if (amount > 0 && why) {
      this.mem[i][target] = why;
      if (target === this.body && amount >= 5) this.blameLog.push({ day: this.day, who: i, why, d: Math.round(d) });
    }
    if (target === this.body && Math.abs(d) >= 0.5) this.emit('susp', { who: i, d });
    return d;
  }
  topOf(i) {
    let best = null;
    for (const j of this.alive) if (j !== i && this.susp[i][j] >= VOTE_AT && (best == null || this.susp[i][j] > this.susp[i][best])) best = j;
    return best;
  }

  // ------------------------------------------------------------ entering and leaving a body
  enter(pid) {
    if (this.phase !== 'enter' || !this.alive.includes(pid)) return false;
    this.body = pid;
    this.bodyDays = 0;
    this.stats.bodies++;
    this.stats.prepared = Math.max(this.stats.prepared, this.known(pid).length);
    this.resetBody();
    if (this.alive.length === 1) { this.finish(true); return true; }
    const b = BEDS[this.me.room];
    const f = nearestFree(b.sx, b.sz);
    Object.assign(this.mine, { x: f.x, z: f.z, state: 'stand', a: 0, awake: true, queue: [], path: null });
    this.phase = 'night';
    this.t = PHASE_LEN.night - FIRST_NIGHT;
    this.walker = null;
    this.nightLen = PHASE_LEN.night;
    this.emit('enter', { who: pid, first: this.stats.bodies === 1 });
    return true;
  }
  leaveBody() {
    if (!this.canLeave || this.q) return false;
    const dead = this.body;
    const a = this.mine;
    const room = roomAt(a.x, a.z);
    this.alive = this.alive.filter((i) => i !== dead);
    this.deaths++;
    this.corpse = { id: dead, x: a.x, z: a.z, room };
    a.state = 'dead';
    a.path = null;
    a.queue = [];
    this.body = null;
    this.busy = null;
    this.phase = 'enter';
    this.emit('left', { who: dead });
    return true;
  }
  finish(won, extra = {}) {
    this.phase = 'over';
    this.won = won;
    this.q = null;
    // the same reason told by several people is one line
    const sum = [];
    for (const b of this.blameLog.filter((x) => x.d > 0)) { const o = sum.find((x) => x.why === b.why && x.day === b.day); if (o) { o.d += b.d; o.who.push(b.who); } else sum.push({ ...b, who: [b.who] }); }
    this.emit('over', { won, ...extra, why: sum.sort((a, b) => b.d - a.d).slice(0, 3) });
  }

  // ------------------------------------------------------------ the clock
  startMorning(loaded = false) {
    if (!loaded) {
      this.day++;
      this.bodyDays++;
      this.emit('save', {}); // told before anything of the day is dealt: a loaded day begins the same way
    }
    this.phase = 'morning';
    this.t = 0;
    this.lastSeen = {};
    this.todayFields = [];
    this.askers = [];
    this.trapToday = 0;
    this.choresDone = [];
    this.choresLeft = [...this.me.chores];
    for (const a of this.actors) if (this.alive.includes(a.id) && a.id !== this.body) { a.awake = true; a.stir = 0; }
    if (loaded || this.mine.state === 'lie') this.wakeAt(this.mine);
    for (const i of this.others) {
      const a = this.actors[i];
      this.wakeAt(a);
      a.queue = [{ do: 'wait', t: 0.5 + this.r() * 3 }, ...this.people[i].chores.flatMap((c) => this.choreSteps(c))];
      this.suspect(i, this.body, RULES.daily + this.deaths * 1.5, null);
      // they look at each other too
      const j = this.r.pick(this.others.filter((k) => k !== i).concat(this.others.length < 2 ? [this.body] : []));
      if (j != null && j !== this.body) this.suspect(i, j, this.r.int(4, 13), this.r.pick(say.ODD));
      const relax = this.r.pick(this.alive.filter((k) => k !== i && k !== this.body).concat([i]));
      if (relax !== i) this.susp[i][relax] = Math.max(0, this.susp[i][relax] - this.r.int(4, 12));
    }
    if (this.corpse && !this.corpse.found) {
      this.corpse.found = true;
      const own = this.owner(this.corpse.room);
      for (const i of this.others) {
        this.suspect(i, this.body, 6, 'You are different since that night');
        if (own && own.id !== this.corpse.id && own.id !== i) this.suspect(i, own.id, 28, `${this.people[this.corpse.id].name} was found dead in that room`);
      }
      this.emit('found', { who: this.corpse.id, room: this.corpse.room, own: own?.id });
    }
    // when the questions of today come
    const n = this.others.length;
    const count = n === 1 ? 3 : 4;
    const total = PHASE_LEN.morning + PHASE_LEN.day;
    this.askAt = Array.from({ length: count }, (_, k) => 14 + (k * (total - 34)) / count + this.r() * 12);
    this.whisperAt = n > 1 ? [PHASE_LEN.morning + 12 + this.r() * 25, PHASE_LEN.morning + 48 + this.r() * 20] : [];
    this.clock = 0;
    this.emit('morning', { day: this.day });
  }
  wakeAt(a) {
    const b = BEDS[this.people[a.id].room];
    const f = nearestFree(b.sx, b.sz);
    Object.assign(a, { x: f.x, z: f.z, state: 'stand', awake: true });
  }
  choreSteps(c) {
    const s = STATIONS[c];
    return [{ do: 'go', x: s.sx, z: s.sz, room: s.room }, { do: 'act', t: 3 + this.r() * 3, fx: s.x, fz: s.z, chore: c }];
  }
  startEvening() {
    this.phase = 'evening';
    this.t = 0;
    this.busy = null;
    if (this.choresLeft.length) {
      for (const i of this.others) this.suspect(i, this.body, RULES.choreMissed * this.choresLeft.length * (this.people[i].apt === this.me.apt ? 1.4 : 1), `You did not do your work: "${CHORES[this.choresLeft[i % this.choresLeft.length]].say.toLowerCase()}"`);
      this.emit('missed', { chores: this.choresLeft });
    }
    if (this.corpse) { this.actors[this.corpse.id].state = 'gone'; this.corpse = null; }
    const order = [this.body, ...this.others];
    order.forEach((i, k) => {
      const a = this.actors[i];
      a.queue = [{ do: 'go', x: MEETING[k].x, z: MEETING[k].z, run: true, exact: MEETING[k] }, { do: 'meet', seat: k }];
      a.path = null;
      if (a.state === 'sit') this.standUp(a);
      a.state = 'stand';
      a.asking = false;
    });
    this.emit('evening', {});
  }
  startMeeting() {
    this.phase = 'meeting';
    const lines = this.others.map((i) => {
      const top = [...this.alive].filter((j) => j !== i).sort((a, b) => this.susp[i][b] - this.susp[i][a])[0];
      const s = this.susp[i][top];
      if (s < 28) return { who: i, target: null, s, text: this.r.pick(say.CALM) };
      const n = this.people[top].name;
      const why = this.mem[i][top];
      const how = s >= VOTE_AT ? (s >= 75 ? 'It is' : 'I think it is') : 'I am not sure, but I am watching';
      const you = top === this.body;
      return { who: i, target: top, s, text: you ? `${how} you, ${n}. ${why ? `${cap(why)}.` : 'I cannot say why. You are not the same.'}` : `${how} ${n}. ${why ? (/^(You|.* was found)/.test(why) ? `${why}.` : `${n} ${why}.`) : 'Look at that face.'}` };
    });
    this.meeting = { lines, step: 'talk' };
    this.emit('meeting', this.meeting);
  }
  // Your turn to point at somebody (or at nobody: null). Those who trust you listen; those who do not, hold it against you.
  blame(target) {
    if (this.meeting?.step !== 'talk') return null;
    const out = [];
    if (target != null && target !== this.body && this.alive.includes(target)) {
      for (const i of this.others) {
        if (i === target) { this.suspect(i, this.body, 9, 'You pointed at me'); out.push({ who: i, ok: false }); continue; }
        const trust = this.suspOf(i) < 40;
        if (trust) this.suspect(i, target, 14, 'and we were all told so tonight');
        else this.suspect(i, this.body, 5, 'You were quick to point at somebody else');
        out.push({ who: i, ok: trust });
      }
    }
    const votes = this.others.map((i) => ({ who: i, target: this.topOf(i) }));
    const need = this.votesNeeded;
    let accused = null;
    for (const j of this.alive) if (votes.filter((v) => v.target === j).length >= need) accused = j;
    this.meeting = { ...this.meeting, step: 'vote', votes, need, accused, heard: out };
    return this.meeting;
  }
  closeMeeting() {
    const m = this.meeting;
    if (!m || m.step !== 'vote') return;
    if (m.accused === this.body) {
      this.stats.accused++;
      m.step = 'final';
      this.ask(this.others.slice().sort((a, b) => this.suspOf(b) - this.suspOf(a))[0], { final: true });
      return;
    }
    if (m.accused != null) {
      for (const i of this.others) if (i !== m.accused) this.susp[i][m.accused] *= 0.55;
      this.emit('innocent', { who: m.accused });
    }
    this.startNight();
  }
  startNight() {
    this.meeting = null;
    this.phase = 'night';
    this.t = 0;
    this.nightLen = PHASE_LEN.night;
    this.seenNight = null;
    this.outNight = false;
    this.lastSeen = {};
    for (const i of this.others) {
      const a = this.actors[i];
      a.state = 'stand';
      a.path = null;
      const b = BEDS[this.people[i].room];
      a.queue = [{ do: 'go', x: b.sx, z: b.sz, run: true }, { do: 'sleep' }];
    }
    this.mine.queue = [];
    this.mine.state = 'stand';
    this.walkAt = this.others.map((i) => [i, 18 + this.r() * 16]).filter(() => this.r() < 0.45 + this.deaths * 0.12).slice(0, 2);
    this.emit('night', { canLeave: this.bodyDays >= DAYS_NEEDED });
  }
  sleepNow() { // go to bed early
    if (this.phase !== 'night' || this.q) return;
    const b = BEDS[this.me.room];
    Object.assign(this.mine, { x: b.x, z: b.z, state: 'lie', path: null, queue: [] });
    this.t = Math.max(this.t, this.nightLen - 1.6);
    this.emit('sleep', {});
  }

  // ------------------------------------------------------------ questions
  ask(asker, { final = false } = {}) {
    const me = this.me;
    const s = this.suspOf(asker);
    const r = this.r;
    const facts = FIELDS.filter((f) => f !== 'relation' || (me.partner === asker && !final));
    let q = null;
    if (final) {
      const f = r.pick(facts.filter((k) => !this.todayFields.includes(k)));
      q = { type: 'fact', field: f, fact: me.facts[f], text: say.FINAL(f, me), final: true };
    } else {
      const opts = [];
      for (const f of facts) {
        if (this.todayFields.includes(f)) continue;
        const redo = this.claims[f] && s > 25;
        opts.push([redo ? 2.2 : f === 'relation' ? 2.5 / (1 + 3 * (this.asked[f] || 0)) : 1 / (1 + 2.5 * (this.asked[f] || 0)), () => ({ type: 'fact', field: f, fact: me.facts[f], text: say.factQuestion(f, me, r, { hard: s > 40, before: redo && this.claims[f].who === asker ? this.claims[f].text : null }) })]);
      }
      if (this.stats.answers >= 2 && this.trapToday < 1 + this.deaths) opts.push([1.2 + s / 16 + this.deaths * 0.8, () => { const t = say.makeTrap(me, r); this.trapToday++; return { type: 'trap', ...t, fact: me.facts[t.field] }; }]);
      if (!this.todayFields.includes('night') && this.day > 0) opts.push([this.seenNight ? 6 : 0.8, () => ({ type: 'night', field: 'night', seen: this.seenNight && { ...this.seenNight, place: this.placeWords(this.seenNight.room) }, text: say.NIGHT(this.seenNight, asker) })]);
      if (!this.todayFields.includes('chores') && this.phase === 'day') opts.push([0.8, () => ({ type: 'chores', field: 'chores', done: [...this.choresDone], text: r.pick(say.CHORES_Q) })]);
      let sum = opts.reduce((a, o) => a + o[0], 0) * r();
      q = (opts.find((o) => (sum -= o[0]) <= 0) || opts[0])[1]();
    }
    this.todayFields.push(q.field);
    this.asked[q.field] = (this.asked[q.field] || 0) + 1;
    this.askers.push(asker);
    q.asker = asker;
    q.hints = this.hints(q);
    this.q = q;
    this.busy = null;
    const a = this.actors[asker];
    a.asking = false;
    if (!final) {
      // stand beside you, not on you
      const m = this.mine;
      if (Math.abs(a.x - m.x) < 1.1) for (const s of a.x < m.x ? [-1.5, 1.5] : [1.5, -1.5]) if (walkable(m.x + s, m.z + 0.1) && roomAt(m.x + s, m.z) === roomAt(m.x, m.z)) { a.x = m.x + s; a.z = m.z + 0.1; break; }
      a.a = Math.atan2(this.mine.x - a.x, this.mine.z - a.z); this.mine.a = Math.atan2(a.x - this.mine.x, a.z - this.mine.z); if (this.mine.state !== 'sit') this.mine.state = 'stand'; this.mine.path = null; this.mine.queue = [];
    }
    this.emit('question', q);
    return q;
  }
  placeWords(room) { const o = this.owner(room); return o ? [o.name, 'room of', 'his room', 'her room', 'their room', 'your room'] : room === 'hall' ? ['corridor', 'hallway', 'hall'] : [roomById[room].name, room]; }
  // What you have found that fits the question.
  hints(q) {
    if (q.type === 'night') return this.seenNight ? [`${this.people[this.seenNight.by].name} saw you in ${this.placeName(this.seenNight.room)}.`] : [this.outNight ? 'You were out of your room, but nobody saw you.' : 'You were in your room. Nobody saw anything else.'];
    if (q.type === 'chores') return q.done.length ? [`This morning you ${q.done.map((c) => CHORES[c].did).join(' and ')}.`] : ['You have done none of your chores today.'];
    const k = this.known(this.body);
    const fields = [q.field];
    if (q.field === 'sibNews') fields.push('sibName');
    return fields.filter((f) => k.includes(f)).map((f) => this.me.facts[f].t);
  }
  judge(text) { return judge(this.q, text); }
  // The answer is judged (here, or by an AI for its meaning): the game alone turns that into suspicion.
  answer(text, verdict = null, spoken = null) {
    const q = this.q;
    if (!q) return null;
    const own = judge(q, text);
    // a plain right answer stays right, whatever an AI thinks of it
    const v = own.v === 'true' ? 'true' : verdict || own.v;
    const asker = q.asker;
    const st = this.stats;
    st.answers++;
    const truth = q.type === 'trap' ? q.truth : q.type === 'fact' ? q.fact.t : q.type === 'night' ? (q.seen ? `You were seen in ${this.placeName(q.seen.room)}.` : 'You were in bed, as far as anybody knows.') : q.done.length ? `You ${q.done.map((c) => CHORES[c].did).join(' and ')}.` : 'You had done nothing yet.';
    let d = 0;
    const cut = text.length > 40 ? `${text.slice(0, 38)}…` : text;
    if (v === 'true') {
      st.right++;
      st.streak++;
      st.best = Math.max(st.best, st.streak);
      if (q.type === 'trap') st.traps++;
      delete this.claims[q.field];
      d = this.suspect(asker, this.body, RULES.true, null);
    } else if (v === 'vague') {
      st.vague++;
      st.streak = 0;
      d = this.suspect(asker, this.body, RULES.vague + RULES.vagueMore * this.vagues, text ? `You did not answer me. You said "${cut}"` : 'You did not answer me at all');
      this.vagues++;
      if (q.type === 'fact') this.claims[q.field] = { who: asker, text: text || '…' };
    } else {
      st.wrong++;
      st.streak = 0;
      const why = `You said "${cut}". ${truth.replace(/^You /, 'But you ').replace(/^Your /, 'But your ').replace(/\.$/, '')}`;
      d = this.suspect(asker, this.body, RULES.wrong, why);
      // whoever is in the room heard it, and the others hear of it
      for (const i of this.others) if (i !== asker) this.suspect(i, this.body, roomAt(this.actors[i].x, this.actors[i].z) === roomAt(this.mine.x, this.mine.z) ? 9 : 4, why);
      if (q.type === 'fact') this.claims[q.field] = { who: asker, text };
      if (q.type === 'fact' || q.type === 'trap') this.learn(this.body, [q.field]); // now you know
    }
    const res = { v, d, q, text, truth, reply: spoken || say.reply(v, this.people[asker].temper, this.r), why: own.why };
    this.q = null;
    if (q.final) {
      res.final = true;
      if (v === 'true') {
        for (const i of this.others) this.susp[i][this.body] = Math.min(this.susp[i][this.body] * 0.5, 30);
        res.saved = true;
      }
      this.pendingFinal = res;
    } else {
      const a = this.actors[asker];
      a.queue = [{ do: 'wait', t: 1.2 }];
    }
    this.emit('answered', res);
    return res;
  }
  // After the last question's answer has been read.
  afterFinal() {
    const f = this.pendingFinal;
    this.pendingFinal = null;
    if (!f) return;
    if (f.saved) this.startNight();
    else this.finish(false, { last: f });
  }

  // ------------------------------------------------------------ what you can do here
  usables() {
    if (this.body == null || !['night', 'morning', 'day'].includes(this.phase)) return [];
    const out = SPOTS.filter((s) => s.room === roomAt(this.mine.x, this.mine.z)).map((s) => this.spotUse(s));
    for (const [k, s] of Object.entries(STATIONS)) if (this.phase !== 'night') out.push(this.stationUse(k, s));
    if (this.phase === 'night') { const b = BEDS[this.me.room]; out.push({ id: 'bed', type: 'bed', x: b.x, z: b.z, y: 1, sx: b.sx, sz: b.sz, label: 'Sleep until morning' }); }
    return out;
  }
  spotUse(s) {
    const o = this.owner(s.room);
    const done = ITEM_FIELDS[s.kind].every((f) => this.known(o.id).includes(f));
    const what = { photo: 'the photo', diary: 'the diary', phone: 'the phone', letter: 'the letter', drawer: 'the drawer' }[s.kind];
    return { id: `${s.room}:${s.kind}`, type: 'search', spot: s, x: s.x, z: s.z, y: s.y, sx: s.sx, sz: s.sz, done, label: `${done ? 'Look again at' : 'Look at'} ${what}${o.id === this.body ? '' : ` of ${o.name}`}`, dead: !this.alive.includes(o.id) };
  }
  stationUse(k, s) {
    const mine = this.choresLeft.includes(k);
    const other = this.people.find((p) => p.id !== this.body && p.chores.includes(k) && this.alive.includes(p.id));
    return { id: k, type: 'chore', chore: k, x: s.x, z: s.z, y: s.y, sx: s.sx, sz: s.sz, mine, done: this.choresDone.includes(k), label: mine ? CHORES[k].say : `${CHORES[k].say} (${other ? `the work of ${other.name}` : 'not your work'})`, hidden: !mine && !other };
  }
  nearUse(max = 1.5) {
    let best = null;
    let bd = max;
    for (const u of this.usables()) {
      if (u.hidden || (u.type === 'chore' && u.done)) continue;
      const d = Math.hypot(u.sx - this.mine.x, u.sz - this.mine.z) + (u.done || (u.type === 'chore' && !u.mine) ? 0.45 : 0);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  startUse(u = this.nearUse()) {
    if (!u || this.busy || this.q || this.mine.state === 'lie') return null;
    const a = this.mine;
    if (Math.hypot(u.sx - a.x, u.sz - a.z) > 1.9) return null;
    a.path = null;
    a.queue = [];
    if (u.type === 'bed') { this.sleepNow(); return null; }
    a.state = 'act';
    a.a = Math.atan2(u.x - a.x, u.z - a.z);
    const z0 = 0.62 + this.r() * 0.14;
    this.busy = { u, t: 0, dur: u.type === 'search' ? 1.5 : 1.9, zone: u.type === 'chore' ? [z0, z0 + 0.2] : null };
    return this.busy;
  }
  // Chores: hold, and let go inside the mark.
  releaseUse() {
    const b = this.busy;
    if (!b || !b.zone) return;
    const k = b.t / b.dur;
    if (k < 0.25) { this.cancelUse(); return; }
    this.finishChore(b, k >= b.zone[0] && k <= b.zone[1]);
  }
  cancelUse() { if (this.busy) { this.busy = null; if (this.mine.state === 'act') this.mine.state = 'stand'; } }
  finishChore(b, clean) {
    const c = b.u.chore;
    this.busy = null;
    this.mine.state = 'stand';
    const seers = this.seers();
    if (this.choresLeft.includes(c)) {
      this.choresLeft = this.choresLeft.filter((k) => k !== c);
      this.choresDone.push(c);
      this.stats.chores++;
      if (!this.choresLeft.length) for (const i of this.others) this.suspect(i, this.body, RULES.choreDone, null);
      if (!clean) for (const i of seers) this.suspect(i, this.body, RULES.choreClumsy, 'Your hands do not know your own work any more');
      this.emit('chore', { chore: c, clean, seen: seers, left: this.choresLeft.length });
    } else {
      const o = this.people.find((p) => p.id !== this.body && p.chores.includes(c));
      if (o && this.alive.includes(o.id)) this.suspect(o.id, this.body, RULES.choreOther, `You did my work: "${CHORES[c].say.toLowerCase()}". Since when?`);
      this.choresDone.push(c);
      this.emit('chore', { chore: c, clean, other: o?.id });
    }
  }
  finishSearch(b) {
    const s = b.u.spot;
    const o = this.owner(s.room);
    this.busy = null;
    this.mine.state = 'stand';
    const fresh = this.learn(o.id, ITEM_FIELDS[s.kind]);
    if (fresh.length) this.stats.searches++;
    if (fresh.length && this.phase === 'night') this.t += READ_TIME;
    if (this.phase === 'night' && o.id !== this.body && this.actors[o.id].state === 'lie') this.actors[o.id].stir += 24;
    this.emit('item', { who: o.id, kind: s.kind, fresh, text: itemText(o, s.kind, this.people) });
  }
  // Who is awake and can see you now.
  seers() {
    const a = this.mine;
    const room = roomAt(a.x, a.z);
    return this.others.filter((i) => {
      const o = this.actors[i];
      if (!o.awake) return false;
      const d = Math.hypot(o.x - a.x, o.z - a.z);
      return roomAt(o.x, o.z) === room && (room !== 'hall' || d < 10);
    });
  }

  // ------------------------------------------------------------ moving
  move(dx, dz, run, dt) {
    const a = this.mine;
    if (!a || this.q || !['night', 'morning', 'day'].includes(this.phase) || a.state === 'lie') return;
    const l = Math.hypot(dx, dz);
    if (!l) { a.keys = false; return; }
    if (this.busy) this.cancelUse();
    a.path = null;
    a.queue = [];
    a.keys = true;
    if (a.state === 'sit') this.standUp(a);
    const v = run ? RUN : WALK * 1.15;
    const nx = a.x + (dx / l) * v * dt;
    const nz = a.z + (dz / l) * v * dt;
    if (walkable(nx, nz)) { a.x = nx; a.z = nz; }
    else if (walkable(nx, a.z)) a.x = nx;
    else if (walkable(a.x, nz)) a.z = nz;
    else {
      // round a corner: try a little to each side
      for (const s of [0.6, -0.6, 1.1, -1.1]) {
        const c = Math.cos(s);
        const n = Math.sin(s);
        const ux = (dx * c - dz * n) / l;
        const uz = (dx * n + dz * c) / l;
        if (walkable(a.x + ux * v * dt, a.z + uz * v * dt)) { a.x += ux * v * dt * 0.8; a.z += uz * v * dt * 0.8; break; }
      }
    }
    a.a = Math.atan2(dx, dz);
    a.state = 'walk';
    a.speed = v;
  }
  goTo(x, z, use = null, run = false) {
    const a = this.mine;
    if (!a || this.q || !['night', 'morning', 'day'].includes(this.phase) || a.state === 'lie') return false;
    this.cancelUse();
    if (a.state === 'sit') this.standUp(a);
    a.queue = [{ do: 'go', x, z, run }];
    a.path = null;
    if (use) a.queue.push({ do: 'use', u: use });
    return true;
  }
  standUp(a) { if (a.seat) { const f = nearestFree(a.seat.sx, a.seat.sz); a.x = f.x; a.z = f.z; a.seat = null; } a.state = 'stand'; }
  step(a, dt) {
    const s = a.queue[0];
    if (!s) return false;
    if (s.do === 'go') {
      if (a.state === 'sit') this.standUp(a);
      if (!a.path) {
        a.path = findPath(a.x, a.z, s.x, s.z) || [];
        if (s.exact) a.path.push({ x: s.exact.x, z: s.exact.z });
      }
      let left = (s.run ? RUN : a.id === this.body ? WALK * 1.15 : WALK) * dt;
      a.speed = left / dt;
      a.state = 'walk';
      while (left > 0 && a.path.length) {
        const p = a.path[0];
        const d = Math.hypot(p.x - a.x, p.z - a.z);
        if (d > 0.01) a.a = Math.atan2(p.x - a.x, p.z - a.z);
        if (d <= left) { a.x = p.x; a.z = p.z; a.path.shift(); left -= d; } else { a.x += ((p.x - a.x) / d) * left; a.z += ((p.z - a.z) / d) * left; left = 0; }
      }
      if (!a.path.length) { a.path = null; a.queue.shift(); a.state = 'stand'; }
    } else if (s.do === 'wait' || s.do === 'act') {
      if (s.do === 'act') { a.state = 'act'; if (s.fx != null) a.a = Math.atan2(s.fx - a.x, s.fz - a.z); } else if (a.state !== 'sit') a.state = 'stand';
      if ((s.t -= dt) <= 0) { a.queue.shift(); if (a.state === 'act') a.state = 'stand'; }
    } else if (s.do === 'sit') {
      if (!a.seat) { a.seat = s.seat; a.x = s.seat.x; a.z = s.seat.z; a.a = (s.seat.r * Math.PI) / 2; a.state = 'sit'; }
      if ((s.t -= dt) <= 0) { a.queue.shift(); this.standUp(a); }
    } else if (s.do === 'meet') {
      const m = MEETING[s.seat];
      a.x = m.x; a.z = m.z; a.a = m.a; a.state = 'sit'; a.met = true; a.seat = null;
    } else if (s.do === 'sleep') {
      const b = BEDS[this.people[a.id].room];
      Object.assign(a, { x: b.x, z: b.z, a: 0, state: 'lie', awake: false, stir: 0, queue: [] });
    } else if (s.do === 'use') { a.queue.shift(); a.wantUse = s.u; }
    return true;
  }
  bubble(i, text, t = 3.4) { const a = this.actors[i]; a.bubble = text; a.bubbleT = t; }

  // What a neighbour does with free time.
  think(i) {
    const a = this.actors[i];
    const r = this.r;
    const p = this.people[i];
    const k = r();
    const taken = this.actors.map((o) => o.seat || o.queue.find((s) => s.do === 'sit')?.seat).filter(Boolean);
    if (k < 0.5) {
      const seats = SEATS.filter((s) => (s.room === 'lounge' || s.room === p.room) && !taken.includes(s));
      const seat = r.pick(seats);
      if (seat) { a.queue = [{ do: 'go', x: seat.sx, z: seat.sz }, { do: 'sit', seat, t: 8 + r() * 12 }]; return; }
    }
    if (k < 0.75) { const s = STATIONS[r.pick(['cook', 'dishes', 'coffee', 'fridge', 'books', 'wash', 'plants'])]; a.queue = [{ do: 'go', x: s.sx + (r() - 0.5), z: s.sz + 0.3 }, { do: 'act', t: 2 + r() * 4, fx: s.x, fz: s.z }]; return; }
    const room = r.pick(ROOMS.filter((q) => q.kind !== 'bedroom' || q.id === p.room));
    const f = nearestFree(room.x0 + 1 + r() * (room.x1 - room.x0 - 2), room.z0 + 1 + r() * (room.z1 - room.z0 - 2));
    a.queue = [{ do: 'go', ...(f || { x: 0, z: 0 }) }, { do: 'wait', t: 3 + r() * 6 }];
    if (r() < 0.35) this.bubble(i, r.pick(say.IDLE), 4);
  }

  update(dt) {
    if (this.q || this.phase === 'meeting' || this.phase === 'over' || this.pendingFinal) return;
    for (const a of this.actors) if (a.bubble && (a.bubbleT -= dt) <= 0) a.bubble = null;
    if (this.phase === 'enter') return;
    this.t += dt;
    const me = this.mine;
    // you
    if (this.busy) {
      this.busy.t += dt;
      if (this.busy.t >= this.busy.dur) { if (this.busy.u.type === 'search') this.finishSearch(this.busy); else this.finishChore(this.busy, false); }
    } else if (me.queue.length) {
      this.step(me, dt);
      if (me.wantUse) { const u = me.wantUse; me.wantUse = null; if (u.type === 'search' || u.type === 'bed') this.startUse(u); else this.emit('atChore', { u }); }
    } else if (!me.keys && me.state === 'walk') me.state = 'stand';
    me.keys = false;
    // the others
    for (const i of this.others) {
      const a = this.actors[i];
      if (a.asking) { this.chase(a, dt); continue; }
      if (!this.step(a, dt) && (this.phase === 'morning' || this.phase === 'day')) this.think(i);
    }
    if (this.phase === 'evening') {
      const all = this.alive.every((i) => this.actors[i].state === 'sit' && this.actors[i].queue[0]?.do === 'meet');
      if (all && this.t > 1.5) this.startMeeting();
      return;
    }
    this.watch(dt);
    if (this.phase === 'night') { this.night(dt); return; }
    // the day's questions and whispers
    this.clock += dt;
    if (this.askAt.length && this.clock >= this.askAt[0] && !this.others.some((i) => this.actors[i].asking)) {
      this.askAt.shift();
      const w = this.others.map((i) => [i, (1 + this.suspOf(i) / 30) / (1 + 3 * this.askers.filter((x) => x === i).length)]);
      let sum = w.reduce((s, x) => s + x[1], 0) * this.r();
      const who = (w.find((x) => (sum -= x[1]) <= 0) || w[0])[0];
      const a = this.actors[who];
      if (a.state === 'sit') this.standUp(a);
      Object.assign(a, { asking: true, askT: 0, path: null, queue: [], rePath: 0, whisper: null });
      this.emit('coming', { who });
    }
    if (this.whisperAt.length && this.clock >= this.whisperAt[0]) this.startWhisper();
    this.runWhisper(dt);
    if (this.phase === 'morning' && this.t >= PHASE_LEN.morning) { this.phase = 'day'; this.t = 0; this.emit('day', {}); }
    else if (this.phase === 'day' && this.t >= PHASE_LEN.day && !this.others.some((i) => this.actors[i].asking)) this.startEvening();
  }
  chase(a, dt) {
    const m = this.mine;
    a.askT += dt;
    const d = Math.hypot(m.x - a.x, m.z - a.z);
    const same = roomAt(a.x, a.z) === roomAt(m.x, m.z);
    if ((d < 1.7 && same) || a.askT > 22) {
      if (d > 3) { const f = nearestFree(m.x + 1.2, m.z + 0.4); a.x = f.x; a.z = f.z; }
      a.state = 'stand';
      this.ask(a.id);
      return;
    }
    if ((a.rePath -= dt) <= 0) { a.rePath = 0.6; a.queue = [{ do: 'go', x: m.x, z: m.z, run: a.askT > 5 || d > 12 }]; a.path = null; }
    this.step(a, dt);
  }
  // Being seen where you should not be. Each kind once a day for each person.
  watch() {
    const m = this.mine;
    const room = roomAt(m.x, m.z);
    if (this.phase === 'night' && room !== this.me.room) this.outNight = true;
    const o = this.owner(room);
    for (const i of this.seers()) {
      const once = (k, amount, why) => {
        if (this.lastSeen[k + i]) return;
        this.lastSeen[k + i] = true;
        this.suspect(i, this.body, amount, why);
        this.emit('seen', { who: i, kind: k, room });
      };
      if (this.phase === 'night') {
        if (this.t < 9 || room === this.me.room) continue; // on the way to bed
        if (o) { once('nightRoom', RULES.nightRoomSeen, `I saw you at night in the room of ${o.id === i ? 'mine' : o.name}`.replace('the room of mine', 'my room')); this.seenNight = { by: i, room }; }
        else { once('nightWalk', RULES.nightWalkSeen, `You walked about at night, in ${this.placeName(room)}`); this.seenNight ||= { by: i, room }; }
        continue;
      }
      if (this.busy?.u.type === 'search') {
        if (o.id === this.body) once('own', RULES.searchOwnSeen, 'You went through your own things as if they were a stranger\'s');
        else once('search', RULES.searchOtherSeen, `You went through the things of ${o.id === i ? 'mine' : o.name}`.replace('the things of mine', 'my things'));
      } else if (o && o.id !== this.body && o.id !== i && this.actors[o.id] && roomAt(this.actors[o.id].x, this.actors[o.id].z) !== room) once('inRoom', RULES.inRoomSeen, `You were alone in the room of ${o.name}`);
    }
  }
  night(dt) {
    const m = this.mine;
    const room = roomAt(m.x, m.z);
    for (const i of this.others) {
      const a = this.actors[i];
      if (a.state !== 'lie') continue;
      // a sleeper stirs when you are near and move
      const near = this.people[i].room === room;
      const moving = m.state === 'walk';
      const d = Math.hypot(m.x - a.x, m.z - a.z);
      if (near && moving) a.stir += dt * (m.speed > 3.5 ? 34 : d < 2.4 ? 9 : 4);
      else if (near && this.busy) a.stir += dt * 3;
      else a.stir = Math.max(0, a.stir - dt * 3);
      if (a.stir >= 100 && near) {
        a.stir = 40;
        this.seenNight = { by: i, room };
        if (!this.lastSeen['woke' + i]) this.suspect(i, this.body, RULES.woke, 'I woke up and you were standing in my room');
        this.lastSeen['woke' + i] = this.lastSeen['nightRoom' + i] = true;
        this.bubble(i, 'Who is there?! …You?', 4);
        this.emit('woke', { who: i });
      }
    }
    for (const w of this.walkAt || []) if (!w[2] && this.t >= w[1] && this.actors[w[0]].state === 'lie' && this.alive.includes(w[0])) {
      w[2] = true;
      const a = this.actors[w[0]];
      const b = BEDS[this.people[w[0]].room];
      this.wakeAt(a);
      const s = STATIONS.fridge;
      a.queue = [{ do: 'wait', t: 1 }, { do: 'go', x: s.sx, z: s.sz }, { do: 'act', t: 2, fx: s.x, fz: s.z }, { do: 'go', x: b.sx, z: b.sz }, { do: 'sleep' }];
      this.emit('walker', { who: w[0] });
    }
    if (this.t >= this.nightLen) this.startMorning();
  }
  startWhisper() {
    this.whisperAt.shift();
    const free = this.others.filter((i) => !this.actors[i].asking);
    if (free.length < 2) return;
    // the one who suspects you most tells the one who suspects you least
    const s = free.slice().sort((a, b) => this.suspOf(b) - this.suspOf(a));
    const [a, b] = [this.actors[s[0]], this.actors[s[s.length - 1]]];
    const room = this.r.pick(['kitchen', 'lounge', 'laundry']);
    const c = { kitchen: [-3.6, -4.2], lounge: [-3.6, 7.3], laundry: [11.2, 5.4] }[room];
    if (a.state === 'sit') this.standUp(a);
    if (b.state === 'sit') this.standUp(b);
    a.path = b.path = null;
    a.queue = [{ do: 'go', x: c[0], z: c[1] }, { do: 'wait', t: 30 }];
    b.queue = [{ do: 'go', x: c[0] + 1.05, z: c[1] + 0.2 }, { do: 'wait', t: 30 }];
    this.whisper = { a: a.id, b: b.id, t: 0, life: 0, room };
  }
  runWhisper(dt) {
    const w = this.whisper;
    if (!w) return;
    const [a, b] = [this.actors[w.a], this.actors[w.b]];
    const end = () => { this.whisper = null; a.whisper = b.whisper = false; a.queue = []; b.queue = []; };
    if ((w.life += dt) > 26 || a.asking || b.asking || this.phase !== 'day') { end(); return; }
    if (Math.hypot(a.x - b.x, a.z - b.z) > 1.5 || a.state === 'walk' || b.state === 'walk') return;
    if (!w.t) this.emit('whisper', { a: w.a, b: w.b, room: w.room });
    w.t += dt;
    a.whisper = b.whisper = true;
    a.a = Math.atan2(b.x - a.x, b.z - a.z);
    b.a = Math.atan2(a.x - b.x, a.z - b.z);
    if (!a.bubble && !b.bubble) this.bubble(this.r() < 0.5 ? w.a : w.b, this.r.pick(say.WHISPER), 1.8);
    const d = Math.hypot(this.mine.x - a.x, this.mine.z - a.z);
    const stopped = d < 3.2 && roomAt(this.mine.x, this.mine.z) === w.room;
    if (stopped || w.t > 7) {
      const gap = this.suspOf(w.a) - this.suspOf(w.b);
      if (gap > 0 && !stopped) this.suspect(w.b, this.body, gap * 0.5, this.mem[w.a][this.body] ? `${this.people[w.a].name} told me something about you` : null);
      this.emit('whispered', { a: w.a, b: w.b, stopped, d: stopped ? 0 : gap * 0.5 });
      if (stopped) this.bubble(w.b, 'Oh! …Nice weather.', 3);
      end();
    }
  }
}
