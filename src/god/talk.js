// Words at the shrine (god game, step 2; DESIGN §44.3). Whoever stands at the old shrine
// can be spoken to; the god's words are heard as a voice in the stones. They answer as
// themselves: Claude writes it when reachable (one call: what they say, what they think, how
// their faith moves, and whether they decide something), else their own lines by what the
// words sound like (kind or threatening, a question, a promise). Their faith follows.
// People at the shrine also pray aloud (`prayerFor`); the god hears every prayer (god.prayers).
//
//   atShrine(game, e)                  standing at the shrine now?
//   tone(text)                         -> { kind: 1|0|-1, ask: bool, promise: bool }
//   offlineAnswer(game, e, text)       -> { say, thought, delta }
//   speak(game, e, text)               -> Promise<{ say, thought, delta, by, decision }>
//   prayerFor(game, e)                 a prayer in their voice

import { askClaude } from './ask.js';
import { COMPANION_ID } from '../core/constants.js';
import { AWE, FEAR, REACT_LIMIT_MS } from './reactions.js';
import { lieFor, LIE_THOUGHT, OPEN_WORDS, OPEN_THOUGHT } from './betrayal.js';

// Someone in a crowd come to burn the stones answers as one (tester, step 5).
export const CROWD_ANSWERS = Object.freeze({
  kind: ['Kind words. That is how it starts, isn\'t it? With kind words.', 'Don\'t. Don\'t talk to me like that. Not tonight.', 'I… I don\'t know any more.'],
  harsh: ['There it is. That is what you are.', 'Threaten me, then. We came with fire.'],
  plain: ['We know what you are. We read it.', 'Be quiet. Be quiet and burn.'],
});

function safe5(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

export const SHRINE_REACH = 64; // px from the shrine that counts as "at the shrine"
export const MAX_WORDS = 280;

const KIND = /\b(help|protect|keep you safe|safe|peace|love|thank|grateful|friend|kind|heal|gift|give you|bless|blessing|together|care|gentle|sorry|forgive|trust)\b/i;
const HARSH = /\b(obey|kneel|worship me|serve me|servant|slave|punish|kill|die|destroy|burn you|mine|fear me|bow|or else|crush|suffer)\b/i;
const PROMISE = /\b(i will|i'll|i promise|i shall)\b/i;

export function atShrine(game, e) {
  const G = game?.god;
  // Step 5: where the god is worshipped now (the stones, a new altar, a claimed statue); a god
  // with no shrine hears nobody "at the stones".
  const s = G?.seatPoint ? G.seatPoint() : G?.shrine;
  return !!s && !!e && Math.hypot(e.x - s.x, e.y - s.y) <= SHRINE_REACH;
}

export function tone(text) {
  const t = String(text || '');
  const kind = HARSH.test(t) ? -1 : KIND.test(t) ? 1 : 0;
  return { kind, ask: /\?\s*$|\b(who|what|why|how|where)\b/i.test(t), promise: PROMISE.test(t) };
}

const ANSWERS = {
  warm: ['I hear you. I— I don\'t know what you are. But I hear you.', 'Then I will come back tomorrow. If you want me to.', 'Nobody has said anything that kind to me in a long time.'],
  awe: ['The Hearth keeps us, and maybe you do too. I will listen.', 'Speak again. Please. I am listening.', 'I knew something was here. I always knew.'],
  fear: ['Who are you? What do you want with me?', 'Leave me be. Please. I have done nothing.', 'Stones should not talk. Stones should not talk.'],
  harsh: ['I am no one\'s servant. Not even yours.', 'You frighten me. Is that what you want?', 'Then you are like the thing at the ruins gate. I will not come back.'],
  question: ['I don\'t know. My grandmother might have. She left milk here once.', 'You ask me? I was going to ask you.', 'I came because I felt something. That is all I know.'],
  lyra: ['That isn\'t Weave. I know what Weave sounds like. What are you?', 'I\'ll listen. I won\'t promise anything I haven\'t thought through.', 'Maren would have wanted to write you down. I just want to understand you.'],
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function offlineAnswer(game, e, text) {
  const t = tone(text);
  const lyra = e?.id === COMPANION_ID;
  let set;
  let delta;
  if (t.kind < 0) {
    set = ANSWERS.harsh;
    delta = AWE.has(e?.id) ? -6 : -12;
  } else if (lyra) {
    set = ANSWERS.lyra;
    delta = t.kind > 0 ? 3 : 1;
  } else if (FEAR.has(e?.id)) {
    set = ANSWERS.fear;
    delta = t.kind > 0 ? 3 : 0;
  } else if (t.ask && t.kind === 0) {
    set = ANSWERS.question;
    delta = 2;
  } else if (AWE.has(e?.id)) {
    set = ANSWERS.awe;
    delta = t.kind > 0 ? 9 : 5;
  } else {
    set = ANSWERS.warm;
    delta = t.kind > 0 ? 7 : 3;
  }
  if (t.promise && t.kind >= 0) delta += 2;
  const thought =
    t.kind < 0 ? 'It wants something of me. They always want something.'
    : delta >= 7 ? 'The stones answered me. I am not mad. I am not.'
    : 'A voice in the old stones. I need to think about this.';
  return { say: pick(set), thought, delta };
}

// Fix round 1 (item 10): through askClaude, which waits as long as the provider allows and says
// who answered. -> the answer, or { failed: true, why } (the offline words say why).
export async function claudeAnswer(game, e, text, rec, plot = null, inCrowd = false) {
  const who = e.id === COMPANION_ID ? 'Lyra, a young Weave-woman of Hearthvale who lives her own life and trusts slowly' : `${e.name}, a villager of Hearthvale${e.profile?.role ? ` (${e.profile.role})` : ''}${e.profile?.traits ? `, who is ${e.profile.traits.slice(0, 4).join(', ')}` : ''}`;
  const gift = game.god?.giftOf?.(e);
  const rules = 'You play one person in the world of Halcyre (a village game). Answer only with JSON. Plain spoken words, at most two short sentences to say aloud and one sentence of thought. You do not know what the voice is. Stay true to who you are: you may refuse, distrust, be afraid, or be moved.';
  const task = [
    `You are ${who}. You are standing at a ring of old mossy stones in Whisperwood. A voice with no body speaks to you from the stones.`,
    `How much you believe in it: ${rec.faith}/100 (${rec.stance}).${gift ? ` It gave you a power: ${gift.power}, ${gift.share}% of it.` : ''}`,
    `It says: "${String(text).slice(0, MAX_WORDS)}"`,
    'Answer it. faith_change is how this moves your belief in it, from -15 to 15. decision is "follow" only if you now choose to follow it, "leave" if you will never come back, else "none".',
    plot?.open ? 'The truth about you: you have come to these stones tonight to destroy the power in them and keep what it gave you, and you are striking at them now. You do not lie any more; answer as its open enemy.' : '',
    inCrowd ? 'You came up here tonight with the village, a torch in your hand, to break and burn these stones, because of the old warnings about what this thing does to people.' : '',
    plot && !plot.open ? 'The truth about you: you have secretly decided to come back to these stones one night and destroy the power in them, and keep what it gave you. It must not know. Answer warmly and lie in your own way; your thought may say what you really think.' : '',
    // Fix round 1 (item 14): why they turned, in their own words, so what they say fits it.
    plot?.reasons?.length ? `Why you turned against it: ${plot.reasons.map((r) => r.text).join(' ')}` : '',
    game.god?.memoryOf?.(e.id)?.length && !plot ? `What you have on your mind: ${game.god.memoryOf(e.id).join(' ')}` : '',
  ].filter(Boolean).join('\n');
  const schema = {
    type: 'object',
    properties: { say: { type: 'string' }, thought: { type: 'string' }, faith_change: { type: 'integer' }, decision: { type: 'string', enum: ['none', 'follow', 'leave'] } },
    required: ['say', 'thought', 'faith_change', 'decision'],
    additionalProperties: false,
  };
  const res = await askClaude(game.god, { rules, task, schema, kind: 'shrine', tier: 'default' });
  if (!res.ok) return { failed: true, why: res.why, tries: res.tries || null, models: res.models || null };
  const r = res.data;
  const say = String(r?.say || '').trim().slice(0, 200);
  if (!say) return { failed: true, why: 'bad_reply' };
  const delta = Math.max(-15, Math.min(15, Math.round(Number(r.faith_change) || 0)));
  return { say, thought: String(r.thought || '').trim().slice(0, 240), delta, decision: ['follow', 'leave'].includes(r.decision) ? r.decision : 'none', via: res.via || null, fell: res.fell || null, model: res.model || null, tries: res.tries || null, of: res.of || null };
}

// The god speaks to someone at the shrine. Their faith follows the answer.
export async function speak(game, e, text) {
  const god = game.god;
  const words = String(text || '').trim().slice(0, MAX_WORDS);
  if (!words || !god?.faith?.can(e)) return { ok: false, reason: !words ? 'empty' : 'cannot' };
  if (!atShrine(game, e)) return { ok: false, reason: 'not_here' };
  if (e.dead || e.downed || e.state === 'downed' || e.state === 'sleep') return { ok: false, reason: 'cannot' };
  const rec = god.faith.of(e.id);
  const turn = { from: 'god', text: words, t: game.clock?.t ?? 0 };
  god.talks.push({ id: e.id, ...turn });
  game.bus?.emit('god_spoke', { id: e.id, text: words });
  // Step 5: someone who means to betray it lies (Claude knows the plan and writes the lie in
  // character; the game decides that nothing they say there moves their faith or holds).
  const plot = safe5(() => god.betrayal?.lie?.(e));
  const inCrowd = !plot && !!safe5(() => god.uprising?.active?.()?.crowd?.includes(e.id));
  let r = await claudeAnswer(game, e, words, rec, plot, inCrowd);
  const why = r?.failed ? r.why : null;
  const failTries = r?.failed ? { tries: r.tries || null, models: r.models || null } : null;
  if (r?.failed) r = null;
  const by = r ? 'claude' : 'offline';
  if (!r) r = { ...offlineAnswer(game, e, words), decision: 'none' };
  if (plot) {
    if (by === 'offline') r.say = plot.open ? OPEN_WORDS[Math.floor(Math.random() * OPEN_WORDS.length)] : lieFor(words);
    r.thought = plot.open ? (plot.reasons?.[0] ? `${plot.reasons[0].text} Let it know.` : OPEN_THOUGHT) : plot.reasons?.[0] ? `Smile. Say the words it wants. ${plot.reasons[0].text}` : LIE_THOUGHT;
    r.delta = 0;
    r.decision = 'none';
  } else if (inCrowd && by === 'offline') {
    const k = tone(words).kind;
    const set = k > 0 ? CROWD_ANSWERS.kind : k < 0 ? CROWD_ANSWERS.harsh : CROWD_ANSWERS.plain;
    r.say = set[Math.floor(Math.random() * set.length)];
    r.thought = 'It speaks to me. Even now, it speaks to me.';
    r.decision = 'none';
  }
  // Gone from the stones, or struck down, before the answer came: it is never given.
  if (!atShrine(game, e) || e.dead || e.downed || e.state === 'downed') {
    game.bus?.emit('god_answer', { id: e.id, from: 'them', text: '', lost: true });
    return { ok: false, reason: 'left' };
  }
  // Fix round 2, item 5: harsh words from the stones are a wrong of the god's own (they heard it).
  if (!plot && tone(words).kind < 0) safe5(() => god.regard?.addWrong('harsh', e.id, { weight: 0.5 }));
  r.delta = plot ? 0 : god.faith.addWords(e, r.delta);
  // Step 5: words push back on what the warnings did to them (or make it worse); to someone in
  // a crowd come to burn the stones, kind words may send them home.
  if (!plot) safe5(() => god.warnings?.onWords?.(e, words));
  const crowd = safe5(() => god.uprising?.onWords?.(e, words));
  if (r.decision === 'follow' && rec.faith >= 30 && rec.stance !== 'follower') {
    rec.stance = 'follower';
    rec.since = game.clock?.day ?? 1;
    god.recountPool?.();
    game.bus?.emit('god_faith', { id: e.id, stance: 'follower', faith: rec.faith, why: 'words' });
  } else if (r.decision === 'leave' && rec.stance !== 'refused') {
    rec.stance = 'refused';
    rec.refusedDay = game.clock?.day ?? 1;
    god.recountPool?.();
    game.bus?.emit('god_faith', { id: e.id, stance: 'refused', faith: rec.faith, why: 'words' });
  }
  try {
    if (typeof e.say === 'function') e.say(r.say, { kind: 'say' });
    else e.behavior?.say?.(r.say, { force: true });
  } catch {
    /* a bubble is cosmetic */
  }
  const answer = { id: e.id, from: 'them', text: r.say, thought: r.thought, delta: r.delta, by, why, via: by === 'claude' ? r.via || null : null, fell: by === 'claude' ? r.fell || null : null, model: by === 'claude' ? r.model || null : null, tries: by === 'claude' ? r.tries || null : failTries?.tries || null, of: by === 'claude' ? r.of || null : null, models: failTries?.models || null, t: game.clock?.t ?? 0 };
  god.talks.push(answer);
  if (god.talks.length > 80) god.talks.splice(0, god.talks.length - 80);
  god.thoughts.set(e.id, { id: e.id, feeling: r.delta < 0 ? 'fear' : 'awe', thought: r.thought, say: r.say, by, kind: 'words', t: game.clock?.t ?? 0 });
  game.bus?.emit('god_answer', answer);
  // Step 4: words that name a great one and ask it of them are an urging (DESIGN §46.1).
  let hunt = null;
  try {
    hunt = god.hunts?.heard?.(e, words, 'words') || null;
  } catch {
    hunt = null;
  }
  return { ok: true, ...r, by, why, hunt, crowd };
}

// ---------------------------------------------------------------- prayers

const PRAYERS = {
  any: ['Whoever you are, keep the wolves from the fold tonight.', 'Old one, if you are listening: let the harvest hold.', 'I don\'t know your name. Keep my people safe anyway.'],
  gifted: ['Thank you for what you gave. I will try to use it well.', 'I feel it in my hands still. Tell me what it is for.'],
  tobias: ['Keep the boars out of the turnips. And Tansy safe on the ward-run.'],
  hess: ['Let the deep wood stay quiet. And let me find him, one day.'],
  mira: ['Let the fever pass the Reeds\' house. Let my hands be steady.'],
  bram: ['Keep the forge hot and Tilly\'s fingers whole.'],
  aveline: ['Hearth, and whatever you are beside it: keep every flame lit.'],
  wenna: ['I sang here once, as a girl. Do you remember the songs?'],
  rowan: ['Give the watch clear eyes tonight. That is all I ask.'],
  corran: ['I am not asking for anything. I am only saying I know you are there.'],
  elda: ['Keep the Kettle full and the roads open.'],
  lyra: ['I\'m not praying. I\'m listening. There is a difference.'],
};

export function prayerFor(game, e) {
  const own = PRAYERS[e?.id];
  const gifted = !!game?.god?.giftOf?.(e);
  const list = own && Math.random() < 0.6 ? own : gifted && Math.random() < 0.5 ? PRAYERS.gifted : PRAYERS.any;
  return pick(list);
}
