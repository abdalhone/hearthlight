// A run: everything that lasts from night to night (pure, saved as plain JSON).
import { ATTACKS, ATTACK_IDS, BOSS, CLASSES, NAMES, START_ATTACKS } from './data.js';
import { createHabits, freshTown } from './knowledge.js';

export const freshMods = () => ({ size: 0, power: 0, twice: 0, late: 0, tempo: 1, changed: 0 });
export function newRun(seed) {
  return {
    v: 1, seed, night: 1, maxHp: BOSS.hp, kills: 0, escaped: 0, best: 0,
    owned: [...START_ATTACKS],
    mods: Object.fromEntries(ATTACK_IDS.map((a) => [a, freshMods()])),
    gold: 0,
    things: [],
    town: freshTown(),
    habits: createHabits().toJSON(),
  };
}

// The heroes of a night: more of them, and stronger, for ever.
// How strong a night is. It grows a little faster later, because your hall grows too.
export const late = (n) => (n <= 3 ? n : 3 + (n - 3) * 1.45);
export function partySize(n) {
  return n === 1 ? 2 : n === 2 ? 3 : Math.min(40, Math.round(1.9 + late(n) * 0.62));
}
// A run saved by an older version of the game: give it what is new.
export function upgrade(run) {
  run.gold ??= 30 + (run.traps || 0) * 15;
  run.things ??= [];
  delete run.traps;
  delete run.cards;
  return run;
}
export const goldCard = (run) => 30 + run.night * 7;
export const heroPower = (n) => ({ hp: 0.76 + 0.075 * (late(n) - 1), dmg: 0.6 + 0.1 * (late(n) - 1) });
export function makeParty(run, rng) {
  const n = run.night;
  const size = partySize(n);
  const open = n === 1 ? ['knight', 'archer'] : n === 2 ? ['knight', 'rogue', 'barbarian'] : null;
  const kinds = Object.keys(CLASSES);
  const names = [...NAMES];
  const p = heroPower(n);
  const out = [];
  for (let i = 0; i < size; i++) {
    let kind = open ? open[i % open.length] : i < kinds.length ? kinds[(i + n) % kinds.length] : rng.pick(kinds);
    if (kind === 'mage' && out.filter((h) => h.kind === 'mage').length >= 1 + Math.floor(size / 6)) kind = 'barbarian';
    const c = CLASSES[kind];
    const hp = Math.round(c.hp * p.hp * rng.range(0.92, 1.1));
    // everyone listened to the same stories, but not equally well
    const ear = rng.range(0.85, 1.12);
    out.push({
      name: names.splice(rng.int(names.length), 1)[0] || `Hero ${i}`,
      kind, hp, maxHp: hp, dmg: c.dmg * p.dmg,
      brave: n > 1 && rng.chance(0.3),
      know: Object.fromEntries(Object.entries(run.town).map(([k, v]) => [k, Math.min(1, v * ear)])),
      seen: {},
    });
  }
  return out;
}

// What an attack is really like, with its changes.
export function attackOf(run, id) {
  const a = ATTACKS[id];
  const m = run.mods[id];
  return {
    ...a, id,
    wind: a.wind * m.tempo + (m.late ? 0.45 : 0),
    dmg: a.dmg * (1 + 0.22 * m.power + (m.late ? 0.3 : 0)) * (1 + 0.045 * (run.night - 1)),
    r: a.r * (1 + 0.16 * m.size),
    ahead: a.ahead ? a.ahead * (1 + 0.1 * m.size) : 0,
    twice: !!m.twice,
    hold: a.hold ? a.hold + 0.4 * m.power : 0,
  };
}

// A changed attack: what is left of what they knew. The more often it has changed, the less they forget.
const left = (m) => Math.min(0.62, 0.28 + 0.1 * (m?.changed || 0));
const CHANGES = {
  twice: { title: (n) => `${n}, twice`, text: 'It strikes a second time, right after the first.', can: (m, id) => !m.twice && id !== 'breath' && id !== 'hands', do: (m) => (m.twice = 1) },
  late: { title: (n) => `Late ${n.toLowerCase()}`, text: 'It hangs for a moment before it falls, and hits harder.', can: (m, id) => !m.late && id !== 'leap', do: (m) => (m.late = 1) },
  size: { title: (n) => `Longer ${n.toLowerCase()}`, text: 'It reaches further.', can: (m) => m.size < 2, do: (m) => (m.size += 1) },
  // these two never run out, so the race can go on for ever
  quick: { title: (n) => `Sudden ${n.toLowerCase()}`, text: 'A shorter wind-up, and a little stronger.', can: (m) => m.tempo > 0.75, do: (m) => ((m.tempo *= 0.88), (m.power += 0.5)) },
  power: { title: (n) => `New ${n.toLowerCase()}`, text: 'A new way to swing it, much stronger.', can: () => true, do: (m) => (m.power += 1) },
};
// Three cards. Each: { id, title, text, forget: the attack they forget or null }
export function offer(run, rng) {
  const out = [];
  const locked = ATTACK_IDS.filter((a) => !run.owned.includes(a));
  if (locked.length && run.night % 2 === 1) out.push({ id: `new:${locked[0]}` });
  // the attack they know best comes first
  const known = [...run.owned].sort((a, b) => run.town[b] - run.town[a]);
  const changeFor = (a) => {
    const ok = Object.keys(CHANGES).filter((c) => CHANGES[c].can(run.mods[a], a));
    const special = ok.filter((c) => c !== 'power');
    return { id: `change:${a}:${special.length ? rng.pick(special) : 'power'}` };
  };
  out.push(changeFor(known[0]));
  const rest = [{ id: 'health' }];
  rest.push({ id: 'gold' });
  if (out.length < 2) rest.push(changeFor(known[1]));
  while (out.length < 3 && rest.length) out.push(rest.splice(rng.int(rest.length), 1)[0]);
  return out.map((c) => describe(run, c.id));
}
export function describe(run, id) {
  const [kind, a, c] = id.split(':');
  if (kind === 'new') return { id, title: ATTACKS[a].name, tag: 'New attack', text: `${ATTACKS[a].what[0].toUpperCase()}${ATTACKS[a].what.slice(1)}. Key: ${ATTACKS[a].key}. Nobody has seen it.`, forget: null };
  if (kind === 'change') return { id, title: CHANGES[c].title(ATTACKS[a].name), tag: 'Changed attack', text: CHANGES[c].text, forget: a };
  if (kind === 'gold') return { id, title: 'Plunder', tag: 'Gold', text: `Take ${goldCard(run)} gold from their bags, and build with it.`, forget: null };
  return { id, title: 'Thicker bones', tag: 'Health', text: `Your health goes from ${run.maxHp} to ${run.maxHp + 70}.`, forget: null };
}
export function take(run, id) {
  const [kind, a, c] = id.split(':');
  let from = null;
  if (kind === 'new') run.owned.push(a);
  else if (kind === 'change') {
    from = run.town[a];
    run.town[a] = afterForget(run, a);
    CHANGES[c].do(run.mods[a]);
    run.mods[a].changed += 1;
  } else if (kind === 'gold') run.gold += goldCard(run);
  else run.maxHp += 70;
  return { forgot: from };
}
export const afterForget = (run, topic) => run.town[topic] * left(run.mods[topic]);
