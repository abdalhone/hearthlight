// A group chat with a raid (god game, fix round 1, item 22; DESIGN §51.22; the author: "I do not
// want to talk to bosses … Instead, when I click on the raid, I want a group chat with every single
// person in the raid"). `god.raidChat`.
//
// Clicking a raid opens one chat with everyone in it who can speak: the raiders who are people
// (bandits; not wolves, slimes or bones) and the villagers there (standing against it, fighting it,
// or keeping clear of it nearby). The god writes one message; each answers once, in character:
// one Claude call for the whole group (bounded to who is there), or each one's own offline line
// when Claude is away. The answers come one at a time (LINE_GAP), never in a burst, each marked with
// who answered. What the god says moves them like words at the stones: a threat may break a raider
// (they turn for home), kind or steadying words give a defender heart (faith up, fear down), harsh
// words frighten the village's own. Never a child: children are never in a raid's chat.
//
// Budget: one Claude call per message, MAX_PER_RAID messages a raid, DAY_CAP calls a day.
//
//   members()            -> [{ id, e, role: 'raider'|'defender'|'hiding', name }]
//   canSpeak()           -> { ok, reason }
//   speak(text)          -> Promise<{ ok, by, why, lines }>
//   update()             reveals the next waiting line (god.update and the view call it)

import { askClaude } from './ask.js';
import { tone } from './talk.js';
import { AWE, FEAR } from './reactions.js';
import { isMinor } from '../core/people.js';
import { alive } from '../entities/creature_util.js';
import { shortName } from './names.js';

export const TALKERS = new Set(['bandit', 'bandit_archer', 'bandit_chief', 'brigand', 'cultist', 'raider']);
export const MAX_PER_RAID = 4;
export const DAY_CAP = 12;
export const LINE_GAP = 1800; // ms between answers on screen
export const NEAR = 260; // px from the raid: who is "in" it
export const MAX_WORDS = 240;

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const OFFLINE = {
  raider: {
    harsh: ['Big words from the trees. We came for the stores and we will have them.', 'Who said that? Show yourself!', 'Voices in the air… I didn\'t sign on for this.', 'Threaten all you like. Your lot are still running.', 'Shut it, whatever you are. Keep moving, lads.', 'I don\'t answer to voices. Grab the sacks.'],
    kind: ['Kind words don\'t fill a belly. Stand aside.', 'You can keep your blessings. We\'ll take the meal.', 'Mercy? Tell it to the winter that\'s coming.', 'Soft talk from a soft village. Out of the way.', 'Hah. Pray for yourselves, not for us.'],
    plain: ['Keep talking. We\'re still taking what we came for.', 'Who is that? There\'s no one there!', 'Ignore it. It\'s the wind in the stones.', 'Did you hear that? Never mind. The barn, now!', 'Hurry up before the whole lane wakes.'],
    break: ['Witchery! I\'m done. I\'m going!', 'No. Not for a sack of meal. I\'m out of here.', 'This place is cursed. I\'m not dying for it.', 'Run! The stones are talking!'],
  },
  defender: {
    harsh: ['Then come down here and fight them yourself!', 'Is that all we are to you? Bodies in the lane?', 'Easy words from the wood. We\'re the ones bleeding.', 'Shout at them, not at us!', 'I\'m doing what I can. Leave me be.'],
    kind: ['I hear you. We hold the square!', 'With you, then. Not one of them gets past.', 'I feel it in my hands. Stand with me!', 'Then we stand. Together, all of us!', 'For the vale! Push them back!', 'I\'m not afraid. Not with you watching.'],
    plain: ['We\'re holding. Barely.', 'They\'re in the square. We need more hands!', 'Two by the well, one at the barn. Watch them!', 'Keep your eyes on the lane.', 'Here they come again!'],
  },
  hiding: {
    harsh: ['I won\'t go out there. Not for you.', 'Leave me be, I have little ones to keep.', 'You want me dead in the lane? No.', 'I\'ve done enough. Ask someone else.'],
    kind: ['Keep them safe… whoever you are.', 'I\'m inside. Is it over? Tell me when it\'s over.', 'Thank you. I\'ll keep the door barred.', 'Watch over the children, please.'],
    plain: ['Is it gone? Is it gone yet?', 'I can hear them in the lane.', 'Shh. They\'re right outside.', 'The door\'s barred. Stay quiet.'],
  },
};

// One of the lines not yet said in this answer (a batch never says the same line twice).
function pickFresh(list, used) {
  const free = list.filter((l) => !used.has(l));
  const l = pick(free.length ? free : list);
  used.add(l);
  return l;
}

export class RaidChat {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.lines = []; // { from: 'god'|id, name, role, text, by, why, t, raid }
    this.pending = []; // lines waiting to be shown
    this.busy = false;
    this.raidKey = null; // which raid the chat is about
    this.spoken = 0; // messages in this raid
    this.nextAt = 0;
    this.day = null;
    this.calls = 0;
  }

  raid() {
    return this.god.raids;
  }

  key() {
    const R = this.raid();
    const G = R.great && R.great.phase !== 'over' ? R.great : null;
    return G ? `great:${G.day}:${G.land}:${G.warnAt}` : R.on() ? `night:${this.game.clock?.day ?? 1}` : null;
  }

  // Everyone in the raid who can speak.
  members() {
    const R = this.raid();
    const p = R.point();
    if (!p) return [];
    const out = [];
    const list = R.great && R.great.phase === 'on' ? R.great.raiders : [...R.raiders];
    let n = 0;
    for (const c of list) {
      if (!c || c.removed || c.dead || !alive(c) || c.leaving || !TALKERS.has(c.species)) continue;
      n++;
      out.push({ id: c.id, e: c, role: 'raider', name: `${String(c.name || c.species || 'raider').replace(/_/g, ' ')} ${n}` });
    }
    for (const e of this.god.people()) {
      if (!e || e.dead || e.removed || isMinor(this.game, e) || !this.god.faith.can(e)) continue;
      const side = R.sides?.[e.id]?.side;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      const fighting = e.mode === 'fight' && e.fightTarget?.raider;
      if (side === 'stand' || fighting) {
        if (d < NEAR * 2 || side === 'stand') out.push({ id: e.id, e, role: 'defender', name: shortName(e) });
      } else if ((side === 'flee' || side === 'hide') && d < NEAR * 3) out.push({ id: e.id, e, role: 'hiding', name: shortName(e) });
      else if (d < NEAR && e.state !== 'sleep') out.push({ id: e.id, e, role: side === 'flee' || side === 'hide' ? 'hiding' : 'defender', name: shortName(e) });
    }
    return out.slice(0, 12);
  }

  ensureRaid() {
    const k = this.key();
    if (k && k !== this.raidKey) {
      this.raidKey = k;
      this._used = new Set(); // lines said in this raid
      this.spoken = 0;
      this.lines = [];
      this.pending = [];
    }
    return k;
  }

  canSpeak() {
    if (this.god.ended) return { ok: false, reason: 'ended' };
    if (!this.ensureRaid()) return { ok: false, reason: 'no_raid' };
    if (this.busy || this.pending.length) return { ok: false, reason: 'busy' };
    if (this.spoken >= MAX_PER_RAID) return { ok: false, reason: 'spent' };
    if (!this.members().length) return { ok: false, reason: 'nobody' };
    return { ok: true };
  }

  async speak(text) {
    const words = String(text || '').trim().slice(0, MAX_WORDS);
    if (!words) return { ok: false, reason: 'empty' };
    const can = this.canSpeak();
    if (!can.ok) return can;
    const members = this.members();
    this.busy = true;
    this.spoken++;
    const t = tone(words);
    this.lines.push({ from: 'god', text: words, t: this.game.clock?.t ?? 0, raid: this.raidKey });
    this.game.bus?.emit('god_raid_chat', { from: 'god', text: words, n: members.length });
    let res = { ok: false, by: 'offline', why: null, data: null };
    const today = this.game.clock?.day ?? 1;
    if (this.day !== today) {
      this.day = today;
      this.calls = 0;
    }
    if (this.calls < DAY_CAP) {
      this.calls++;
      res = await this.askClaude(members, words);
    } else res.why = 'rate_limited';
    const answers = [];
    const byId = new Map((Array.isArray(res.data?.answers) ? res.data.answers : []).map((a) => [String(a?.id || ''), a]));
    for (const m of members) {
      const a = res.ok ? byId.get(m.id) : null;
      const say = a && String(a.say || '').trim().slice(0, 180);
      let mood = a ? String(a.mood || 'hold') : this.offlineMood(m, t);
      if (m.role !== 'raider' && mood === 'break') mood = 'hold'; // only a raider breaks
      if (m.role === 'raider' && !['break', 'hold'].includes(mood)) mood = 'hold';
      if (m.role !== 'raider' && !['heart', 'fear', 'hold'].includes(mood)) mood = 'hold';
      const line = say || this.offlineLine(m, t, mood);
      answers.push({ from: m.id, name: m.name, role: m.role, text: line, mood, by: say ? 'claude' : 'offline', why: say ? null : res.why, via: say ? res.via || null : null, fell: say ? res.fell || null : null, model: say ? res.model || null : null, tries: res.tries || null, of: say ? res.of || null : null, models: say ? null : res.models || null, raid: this.raidKey });
    }
    this.pending.push(...answers);
    this.nextAt = Date.now() + 400;
    this.busy = false;
    return { ok: true, by: res.ok ? 'claude' : 'offline', why: res.why, lines: answers };
  }

  async askClaude(members, words) {
    const R = this.raid();
    const G = R.great && R.great.phase !== 'over' ? R.great : null;
    const who = members.map((m) => {
      if (m.role === 'raider') return `- id "${m.id}": ${m.name}, one of the raiders (${G ? 'come from the hills to take the village\'s stores' : 'out of the dark'})`;
      const e = m.e;
      const fr = this.god.faith.peek(e.id) || { faith: 0, fear: 0 };
      return `- id "${m.id}": ${e.name}${e.profile?.role ? ` (${e.profile.role})` : ''}, a villager ${m.role === 'defender' ? 'standing against the raid' : 'keeping clear of the raid'}; faith in the voice ${Math.round(fr.faith)}/100, fear ${Math.round(fr.fear || 0)}/100${this.god.giftOf(e) ? ', carries a power from the old stones' : ''}`;
    }).join('\n');
    const rules = 'You voice several people in a village game (the world of Halcyre) at once. Answer only with JSON. Each person answers once, in their own voice, one or two short spoken sentences, no stage directions. A raider is a hard bandit; a villager is an ordinary person. Nobody knows for sure what the voice from the air is.';
    const task = `A raid is in the village of Hearthvale. A voice with no body, the old power from the stones in Whisperwood, speaks to everyone in the fight at once: "${words}"\n${this.lines.length ? `Said in this fight so far:\n${this.lines.slice(-8).map((l) => `${l.from === 'god' ? 'Voice' : l.name || l.from}: ${l.text}`).join('\n')}\n` : ''}Raiders still standing: ${R.foes?.().length ?? 'some'}.\nThe people there:\n${who}\nFor each id, give what they say back (say) and how the words move them (mood): for a raider "break" (the words break their nerve and they leave) or "hold"; for a villager "heart" (it steadies them), "fear" (it frightens them) or "hold".`;
    const schema = { type: 'object', properties: { answers: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, say: { type: 'string' }, mood: { type: 'string', enum: ['break', 'hold', 'heart', 'fear'] } }, required: ['id', 'say', 'mood'], additionalProperties: false } } }, required: ['answers'], additionalProperties: false };
    return askClaude(this.god, { rules, task, schema, kind: 'raid_chat', tier: 'default' });
  }

  offlineMood(m, t) {
    if (m.role === 'raider') {
      if (t.kind < 0) return Math.random() < 0.35 ? 'break' : 'hold';
      return 'hold';
    }
    if (t.kind > 0) return FEAR.has(m.id) ? 'hold' : 'heart';
    if (t.kind < 0) return AWE.has(m.id) ? 'hold' : 'fear';
    return 'hold';
  }

  offlineLine(m, t, mood, used = (this._used = this._used || new Set())) {
    const set = OFFLINE[m.role] || OFFLINE.defender;
    if (m.role === 'raider' && mood === 'break') return pickFresh(set.break, used);
    return pickFresh(t.kind < 0 ? set.harsh : t.kind > 0 ? set.kind : set.plain, used);
  }

  // One line at a time.
  update() {
    if (!this.pending.length || Date.now() < this.nextAt) return;
    const a = this.pending.shift();
    this.nextAt = Date.now() + LINE_GAP;
    a.t = this.game.clock?.t ?? 0;
    this.lines.push(a);
    if (this.lines.length > 60) this.lines.shift();
    const e = this.game.entities.get(a.from);
    if (e && !e.removed && !e.dead) {
      safe(() => (typeof e.say === 'function' ? e.say(a.text, { kind: 'shout' }) : this.game.bubbles?.say?.(e, a.text, { duration: 3.5 })));
      this.effect(e, a);
    }
    this.game.bus?.emit('god_raid_chat', { from: a.from, text: a.text, by: a.by, mood: a.mood });
  }

  effect(e, a) {
    const F = this.god.faith;
    if (a.role === 'raider' && a.mood === 'break') {
      safe(() => this.raid().sendHome(e));
      this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: null, text: `${a.name} broke at your words and ran.`, kind: 'raid' });
    } else if (a.mood === 'heart' && F.can(e)) {
      F.add(e, 4, 'raid_words');
      F.addFear?.(e, -4);
      if (this.raid().sides?.[e.id]?.side === 'flee' && Math.random() < 0.5) this.raid().choose(e, { sent: true }); // heart enough to go out
    } else if (a.mood === 'fear' && F.can(e)) {
      F.addFear?.(e, 6);
      F.add(e, -3, 'raid_words');
    }
  }

  serialize() {
    return null; // a raid is not saved, nor its chat
  }
}
