// Everything the neighbours say. Plain data and small helpers; the rules are in game.js.
import { TOWNS, JOBS, DRINKS, PET_KINDS, ALLERGIES } from './facts.js';

const ASK = {
  sibName: (p) => [`Your ${p.sib.rel} rang the bell last week. I am terrible with names. What is your ${p.sib.rel} called again?`, `I am writing the New Year cards. What is the name of your ${p.sib.rel}?`, `I dreamt about your ${p.sib.rel}! What was the name again?`],
  sibNews: (p) => [`How is ${p.sib.name} these days? You looked worried when you put the phone down.`, `Any news from your ${p.sib.rel}?`, `You were on the phone with ${p.sib.name} for an hour. What happened?`],
  town: () => ['Where did you grow up again? I want to send you a postcard from there.', 'You talk in your sleep, you know. About home. Where is that, home?', 'My nephew needs a place for the summer. What is it like where you grew up?'],
  job: () => ['What was it you did for a living, before you came here?', 'I am filling in the house list. What was your work before this?', 'You have such steady hands. What did you do, before?'],
  pet: (p) => [`I saw a ${p.petKind} just like yours today. What was the name?`, `Do you still miss your ${p.petKind}? What was it called?`, `They sell ${p.petKind} food downstairs, half price. Oh. Sorry. What was yours called?`],
  allergy: () => ['I am baking for the whole floor. Is there something you must not eat?', 'I nearly poisoned you once, remember? With what?', 'I am making dinner. What do I have to leave out for you?'],
  fear: () => ['Everybody here is afraid of something. What was yours again?', 'You went quite white last week. What is it that scares you so?', 'We are telling fears tonight. I already know yours. Say it.'],
  hobby: () => ['What do you do in there every evening? I hear you through the wall.', 'I have two free evenings. What is it you always do in yours?', 'You were busy again last night. Still the same hobby?'],
  drink: () => ['I am putting the kettle on. What do you have, as always?', 'Sit down, I will make you your usual. What was it again?', 'The cupboard is a mess. Which of these drinks is yours?'],
  relation: () => ['There is still something between you and me. You know what I mean?', 'I am still waiting, you know. You have not forgotten what for?', 'You and I have some unfinished business. What was it?'],
  event: () => ['It is nearly New Year again. Do you remember what you did last time?', 'I still laugh about you last New Year. Tell it again, what did you do?', 'We must be careful this New Year. After what you did last time. Say it!'],
  birthday: () => ['When is your birthday? I want to get the cake right this year.', 'I am making a calendar for the floor. When is your birthday?', 'Is it your birthday soon? Which month was it?'],
};
const HARD = {
  sibName: (p) => `Look at me. What is your ${p.sib.rel} called? You should not have to think.`,
  sibNews: (p) => `What did ${p.sib.name} tell you on the phone? I was standing next to you.`,
  town: () => 'Where are you from? No stories. The place.',
  job: () => 'What did you work as, before you lived here? You told us so often.',
  pet: (p) => `You cried for a month about your ${p.petKind}. So what was the name?`,
  allergy: () => 'What would make you ill if I put it in your soup? You would know.',
  fear: () => 'What are you afraid of? The real you, I mean.',
  hobby: () => 'I did not hear you last night. What do you always do in the evening?',
  drink: () => 'Five years I have made you the same drink. Which one?',
  relation: () => 'There is something only you and I know. Tell me what it is.',
  event: () => 'Last New Year. What did you do? Everybody here saw it.',
  birthday: () => 'When were you born? The month is enough.',
};
export function factQuestion(field, p, r, { hard = false, before = null } = {}) {
  if (before) return `You told me "${before.length > 46 ? `${before.slice(0, 44)}…` : before}". I have thought about that. ${HARD[field](p)}`;
  return hard && r() < 0.7 ? HARD[field](p) : r.pick(ASK[field](p));
}
export const FINAL = (field, p) => `Everybody is looking at you. One question, and we will know. ${HARD[field](p)}`;

// Traps: a false thing said as if it were true. `false`: words of the lie, `real`: the fact that is true.
export function makeTrap(p, r) {
  const f = p.facts;
  const other = (list, i) => { let j = i; while (j === i) j = Math.floor(r() * list.length); return list[j]; };
  const kind = r.pick(['sib', 'town', 'pet', 'allergy', 'drink', 'job']);
  if (kind === 'sib') return { kind, field: 'sibName', false: [p.sib.other], real: { yes: [p.sib.name, p.sib.rel] }, truth: `You have no ${p.sib.other}. ${f.sibName.t}`, text: r.pick([`Your ${p.sib.other} called while you were out. Will you call back?`, `I met your ${p.sib.other} on the stairs. So polite! Did you talk?`]) };
  if (kind === 'town') { const t = other(TOWNS, f.town.i); return { kind, field: 'town', false: [t.n, t.yes[1]], real: f.town, truth: f.town.t, text: r.pick([`There was a film about ${t.n} last night. You must have been homesick, it is your home town!`, `You grew up in ${t.n}, did you not? What a place.`]) }; }
  if (kind === 'pet') { const k = other(PET_KINDS, PET_KINDS.indexOf(p.petKind)); return { kind, field: 'pet', false: [k], real: f.pet.part ? { yes: [...f.pet.yes, ...f.pet.part] } : f.pet, truth: f.pet.t, text: r.pick([`I found a photo of your old ${k}. Do you want it back?`, `Your ${k} used to sleep on my mat. You remember?`]) }; }
  if (kind === 'allergy') return { kind, field: 'allergy', false: [f.allergy.s, 'eat'], real: { yes: [...f.allergy.yes, 'allergic', 'ill', 'sick'] }, truth: f.allergy.t, text: r.pick([`I made this just for you, with a lot of ${f.allergy.s}. Your favourite! Take a piece.`, `Open your mouth. ${f.allergy.s[0].toUpperCase() + f.allergy.s.slice(1)}, fresh from the market. You love that!`]) };
  if (kind === 'drink') { const d = other(DRINKS, f.drink.i); return { kind, field: 'drink', false: [d.n.split(',')[0]], real: f.drink, truth: f.drink.t, text: `Here you are: ${d.n}. Just how you always take it.` }; }
  const j = other(JOBS, f.job.i);
  return { kind, field: 'job', false: [j.n.replace(/^an? /, '')], real: f.job, truth: f.job.t, text: r.pick([`You were ${j.n} once. Could you help me with something?`, `My cousin wants to become ${j.n}, like you were. Any advice?`]) };
}
export const NIGHT = (seen, asker) => (seen ? (seen.by === asker ? 'I saw you last night. You did not see me. Where were you?' : 'Somebody was up last night. People talk. Where were you?') : 'I heard steps last night. Where were you?');
export const CHORES_Q = ['You were up early. What did you do this morning?', 'Tell me about your morning. What have you done so far?'];

const T = {
  warm: ['Of course! Silly of me.', 'That is right. I feel better already.', 'Yes! It is good to talk to you.', 'Ah, yes. You are still you.'],
  dry: ['Correct. Good.', 'Hm. Yes. That is right.', 'So you do remember.', 'Fine. That is what I thought.'],
  sharp: ['All right. That is true.', 'Yes. Exactly. Good.', 'You are lucky that you know that.', 'Right. I had to ask.'],
};
const V = {
  warm: ['That is not really an answer, dear.', 'You are far away today. Are you ill?', 'Hm. You used to tell me things.'],
  dry: ['That was a lot of words for nothing.', 'I asked a question. That was not an answer.', 'Interesting. You did not answer.'],
  sharp: ['Do not talk around it.', 'That is what somebody would say who does not know.', 'I asked you something simple.'],
};
const W = {
  warm: ['No… That is not right. That is not right at all.', 'What? No. You would never say that.', 'Oh. No. Who are you today?'],
  dry: ['Wrong. And you should know it.', 'No. That is simply not true.', 'I will remember that you said that.'],
  sharp: ['That is a LIE.', 'Wrong! You are not yourself. Are you?', 'No! How can you not know that?'],
};
export const reply = (v, temper, r) => r.pick({ true: T, vague: V, wrong: W }[v][temper]);

// Why somebody suspects an innocent person.
export const ODD = ['hums a tune I have never heard', 'stood in front of the lift for ten minutes and did not press the button', 'smiled at the wall', 'ate soup with a fork', 'did not say good morning. Never happened before', 'washed the same cup four times', 'had cold hands. Very cold', 'called me by the wrong name', 'was awake at three. I saw the light', 'walks differently since the storm', 'forgot which door is the laundry', 'laughs a second too late', 'does not blink. Watch it!', 'talked to the plant, and waited for an answer'];
export const CALM = ['I do not know. I look at you all and I see my neighbours.', 'I have nothing. I only sleep badly.', 'Nobody. Or everybody. I am tired.', 'I cannot point at anyone tonight.'];
export const WHISPER = ['…and the eyes…', '…not the same person…', '…did you hear the steps?…', '…I asked, and then…', '…since the storm…', '…do not look now…', '…it is one of us…'];
export const IDLE = ['The lift is making that sound again.', 'Did you sleep? I did not.', 'I locked my door. Twice.', 'Cold, for this time of the year.', 'The soup was better last week.', 'Something is wrong with this floor.'];
