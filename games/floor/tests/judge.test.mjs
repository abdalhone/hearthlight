import test from 'node:test';
import assert from 'node:assert/strict';
import { judge } from '../src/judge.js';
import * as F from '../src/facts.js';

const val = (list, n, extra = {}) => { const i = list.findIndex((v) => v.n === n); return { ...list[i], i, ...extra }; };
const fact = (field, f) => ({ type: 'fact', field, fact: f });
const Q = {
  sibName: fact('sibName', { yes: ['Nadia'] }),
  news: fact('sibNews', val(F.SIB_NEWS, 'has broken a leg')),
  news2: fact('sibNews', val(F.SIB_NEWS, 'is getting married in June')),
  town: fact('town', val(F.TOWNS, 'Varna')),
  job: fact('job', val(F.JOBS, 'a bus driver')),
  pet: fact('pet', { yes: ['Olive'], part: ['cat'] }),
  allergy: fact('allergy', val(F.ALLERGIES, 'nuts')),
  fear: fact('fear', val(F.FEARS, 'the lift')),
  dark: fact('fear', val(F.FEARS, 'the dark')),
  hobby: fact('hobby', val(F.HOBBIES, 'play the violin, badly')),
  drink: fact('drink', val(F.DRINKS, 'black coffee, no sugar')),
  tea: fact('drink', val(F.DRINKS, 'green tea')),
  owe: fact('relation', { ...F.RELATIONS[0], i: 0 }),
  bike: fact('relation', { ...F.RELATIONS[1], i: 1 }),
  event: fact('event', val(F.EVENTS, 'set the kitchen curtain on fire')),
  roof: fact('event', val(F.EVENTS, 'locked everybody out on the roof')),
  bday: fact('birthday', { yes: ['May', '5'] }),
  brother: { type: 'trap', kind: 'sib', false: ['brother'], real: { yes: ['Nadia', 'sister'] } },
  swap: { type: 'trap', kind: 'town', false: ['Innsbruck', 'mountain'], real: { yes: ['Varna', 'sea'] } },
  nightIn: { type: 'night', seen: null },
  nightSeen: { type: 'night', seen: { place: ['Tomas', 'his room'] } },
  chores: { type: 'chores', done: ['cook', 'rubbish'] },
};
export const CASES = [
  // right, in many words
  ['sibName', 'Nadia', 'true'], ['sibName', 'her name is nadia, why do you ask?', 'true'], ['sibName', 'Nadya of course', 'true'], ['sibName', "It's not Rita, it's Nadia.", 'true'], ['sibName', "I think it's Nadia", 'true'],
  ['news', 'Poor thing, she broke her leg', 'true'], ['news', 'still on crutches', 'true'], ['news', 'Her leg is healing slowly', 'true'], ['news2', 'Getting married in june!', 'true'], ['news2', 'busy with the weding', 'true'],
  ['town', 'By the sea, in Varna.', 'true'], ['town', 'on the coast', 'true'], ['town', 'I grew up in varna', 'true'],
  ['job', 'I drove a bus for twenty years', 'true'], ['job', 'bus drivr', 'true'], ['job', 'Driving. The number 9.', 'true'],
  ['pet', 'Olive. I still miss her.', 'true'], ['pet', 'my cat olive', 'true'],
  ['allergy', "I can't eat nuts", 'true'], ['allergy', 'No nuts please!', 'true'], ['allergy', 'anything without peanuts is fine', 'true'], ['allergy', 'Nuts would kill me', 'true'],
  ['fear', 'I hate elevators', 'true'], ['fear', "I don't like the lift", 'true'], ['fear', 'being stuck in small spaces', 'true'], ['dark', "I can't sleep in the dark", 'true'],
  ['hobby', 'I practise my violin, sorry about the noise', 'true'], ['hobby', 'playing the fiddle', 'true'], ['hobby', 'violen', 'true'],
  ['drink', 'Black coffee, no sugar', 'true'], ['drink', 'coffee without milk please', 'true'], ['drink', 'A coffee, black.', 'true'], ['tea', 'green tea please', 'true'],
  ['owe', 'I owe you 40 euros, I know, I know', 'true'], ['owe', 'your money. next week!', 'true'], ['bike', "I'll fix your bike on sunday", 'true'],
  ['event', 'I burned the curtains', 'true'], ['event', 'the fire... I am so sorry', 'true'], ['roof', 'I locked us all out on the roof', 'true'],
  ['bday', 'in May', 'true'], ['bday', 'the 9th of may', 'true'],
  // vague
  ['sibName', "I don't want to talk about it", 'vague'], ['sibName', 'You know her name.', 'vague'], ['sibName', "I don't remember", 'vague'], ['sibName', 'Nadia or Rita', 'vague'],
  ['news', 'She is fine, thanks', 'vague'], ['news', 'oh you know how she is', 'vague'], ['town', 'far away from here', 'vague'], ['town', 'In a small town', 'vague'], ['job', 'This and that', 'vague'], ['job', 'I worked a lot', 'vague'],
  ['pet', 'She was a lovely cat', 'vague'], ['allergy', 'The usual', 'vague'], ['fear', 'I would rather not say', 'vague'], ['hobby', 'I relax', 'vague'], ['drink', 'coffee', 'vague'], ['drink', 'the usual', 'vague'],
  ['owe', 'I know, I know. Soon.', 'vague'], ['event', 'Please do not remind me', 'vague'], ['bday', 'soon', 'vague'], ['bday', 'why, is there cake?', 'vague'], ['sibName', '', 'vague'],
  // wrong
  ['sibName', 'Rita', 'wrong'], ['sibName', 'Her name is Samantha', 'wrong'], ['sibName', 'samantha', 'wrong'], ['sibName', "I don't have a sister", 'wrong'],
  ['news', 'She just had a baby!', 'wrong'], ['news', 'She moved to Canada', 'wrong'], ['town', 'In the mountains', 'wrong'], ['town', 'I grew up in London', 'wrong'], ['town', 'In Springfield', 'wrong'],
  ['job', 'I was a nurse', 'wrong'], ['job', 'I was a dentist', 'wrong'], ['pet', 'Biscuit', 'wrong'], ['pet', 'I never had a cat', 'wrong'],
  ['allergy', 'I can eat everything', 'wrong'], ['allergy', 'Eggs make me sick', 'wrong'], ['fear', 'Spiders, brrr', 'wrong'], ['fear', "I'm not afraid of anything", 'wrong'], ['fear', "I'm not afraid of the lift", 'wrong'],
  ['hobby', 'I play chess', 'wrong'], ['hobby', 'I watch tv', 'wrong'], ['drink', 'coffee with milk', 'wrong'], ['drink', 'A beer', 'wrong'], ['tea', 'black coffee', 'wrong'],
  ['owe', "I don't owe you anything", 'wrong'], ['bike', 'I still have your drill', 'wrong'], ['event', 'I dropped the cake', 'wrong'], ['bday', 'in October', 'wrong'],
  // traps: something false, said as if it were so
  ['brother', 'I have no brother', 'true'], ['brother', 'What brother?', 'true'], ['brother', "I don't have a brother. You mean my sister?", 'true'], ['brother', 'That must be a mistake', 'true'], ['brother', 'No, thanks for telling me, but I never had a brother', 'true'], ['brother', 'I only have a sister', 'true'],
  ['brother', "Thanks, I'll call him back", 'wrong'], ['brother', 'ok', 'wrong'], ['brother', 'How is he?', 'wrong'], ['brother', 'hm', 'vague'], ['brother', 'why do you ask', 'vague'],
  ['swap', 'No, Varna', 'true'], ['swap', 'No, not at all', 'true'], ['swap', 'By the sea, actually', 'true'], ['swap', 'Yes, beautiful mountains', 'wrong'], ['swap', 'I miss Innsbruck so much', 'wrong'], ['swap', 'no idea what you mean', 'vague'],
  // about today and last night
  ['nightIn', 'In bed, asleep', 'true'], ['nightIn', 'sleeping like a baby', 'true'], ['nightIn', 'I got a glass of water', 'vague'], ['nightSeen', 'I was asleep', 'wrong'], ['nightSeen', "In Tomas's room. I heard a noise.", 'true'], ['nightSeen', "I couldn't sleep, I walked a little", 'vague'],
  ['chores', 'I made soup', 'true'], ['chores', 'took the trash out', 'true'], ['chores', 'I watered the plants', 'wrong'], ['chores', 'this and that', 'vague'],
];
test(`${CASES.length} typed answers are judged fairly with no AI`, () => {
  const bad = CASES.map(([q, a, want]) => [q, a, want, judge(Q[q], a).v]).filter((r) => r[2] !== r[3]);
  assert.deepEqual(bad, []);
});
test('the plain right answer to every fact of 200 floors is true, and to every trap the plain denial', () => {
  const bad = [];
  const seen = new Set();
  for (let s = 1; s <= 200; s++) for (const p of F.makePeople(s)) for (const k of F.FIELDS) {
    const f = p.facts[k];
    if (seen.has(k + f.t)) continue; // the same fact again
    seen.add(k + f.t);
    for (const a of [f.s, f.t, f.yes[0]]) if (judge(fact(k, f), a).v !== 'true') bad.push([k, a, judge(fact(k, f), a)]);
  }
  assert.deepEqual([...new Set(bad.map((b) => JSON.stringify(b)))].slice(0, 20), []);
});
test("another person's answer is never taken as true", () => {
  const bad = new Set();
  for (let s = 1; s <= 60; s++) { const ps = F.makePeople(s); for (const p of ps) for (const o of ps) if (o !== p) for (const k of F.FIELDS) if (k !== 'sibNews' || 1) { const v = judge(fact(k, p.facts[k]), o.facts[k].s).v; if (v === 'true') bad.add(`${k}: is ${p.facts[k].s}, said ${o.facts[k].s}`); } }
  assert.deepEqual([...bad], []);
});
