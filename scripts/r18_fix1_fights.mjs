// Fix round 1 (DESIGN §51.6): the great-one fights measured headless, with no hidden champion's
// numbers: only levels and gifts. node scripts/r18_fix1_fights.mjs [runs] [boss…]
// Prints one line per (great one, group): wins of runs, the great one's health left, deaths.
import { makeGame, step } from './stats_sim.mjs';
import { NPC } from '../src/entities/npc.js';
import { NPC_PROFILES } from '../src/entities/npc_data.js';
import { God } from '../src/god/god.js';
import { BOSSES, BOSS_IDS } from '../src/bosses/defs.js';

const DT = 1 / 30;
const MAX = 300;

export const GROUPS = {
  'one villager, no gift, lv1': [{ id: 'tobias', level: 1, gifts: [] }],
  'one follower, lightning 100%, lv1': [{ id: 'rowan', level: 1, gifts: [['lightning', 100]] }],
  'four, gifted 100%, lv1': [
    { id: 'rowan', level: 1, gifts: [['lightning', 100]] },
    { id: 'wys', level: 1, gifts: [['fire', 100]] },
    { id: 'bram', level: 1, gifts: [['strength', 100]] },
    { id: 'hess', level: 1, gifts: [['lightning', 100]] },
  ],
  'four, gifted 100% + healer, lv5': [
    { id: 'rowan', level: 5, gifts: [['lightning', 100]] },
    { id: 'wys', level: 5, gifts: [['fire', 100]] },
    { id: 'bram', level: 5, gifts: [['strength', 100]] },
    { id: 'mira', level: 5, gifts: [['healing', 100]] },
  ],
  'four, two gifts each 100%, lv8': [
    { id: 'rowan', level: 8, gifts: [['lightning', 100], ['ward', 100]] },
    { id: 'wys', level: 8, gifts: [['fire', 100], ['strength', 100]] },
    { id: 'bram', level: 8, gifts: [['strength', 100], ['lightning', 100]] },
    { id: 'mira', level: 8, gifts: [['healing', 100], ['ward', 100]] },
  ],
};

export function world() {
  const g = makeGame({ hour: 22 });
  g.camera = { x: -9999, y: -9999, vw: 400, vh: 240, follow() {}, clampToMap() {}, inView: () => false, shake() {} };
  g.brain = { providers: { current: () => null } };
  g.ui = { toast() {} };
  g.god = new God(g);
  g.god.begin({ loaded: false });
  g.god.levels.setLevel(5);
  g.god.pool = 5000;
  return g;
}

// Fix round 2 (DESIGN §55): `heal` — the god casts the healing touch (signs.make('mend')) on anyone
// fallen below half health (or down) whenever the might allows; `might` — the might it holds at the
// start (the touches it can pay: 5 each); `bossHp` — the great one's health share at the start.
export function fight(id, group, { seed = 0, onGame = null, heal = false, might = 0, bossHp = 1 } = {}) {
  void seed;
  const g = world();
  if (onGame) onGame(g);
  const G = g.god;
  const b = g.bosses.get(id);
  const z = G.great.zoneOf(id);
  if (b.mode === 'hidden') {
    b.mode = 'idle';
    b.setVeiled(false);
  }
  const people = group.map((m, i) => {
    const prof = NPC_PROFILES.find((p) => p.id === m.id);
    const e = g.entities.add(new NPC(g, prof, { x: z.x - z.r * 0.5 + i * 10, y: z.y + (i % 2) * 10 }));
    e.state = 'idle';
    const f = G.faith.of(e.id);
    f.faith = 95;
    f.stance = 'follower';
    if (m.level > 1) G.prowess.rec(e.id).level = m.level;
    G.prowess.apply(e);
    for (const [p, s] of m.gifts) {
      const r = G.give(e, p, s, { add: true });
      if (!r.ok) throw new Error(`gift ${p} to ${m.id}: ${r.reason}`);
    }
    return e;
  });
  // They walk in and strike: the fight is theirs, however they came.
  for (const e of people) if (G.prowess.strength(e) > 0 && (G.giftsOf?.(e) || []).some((x) => x.power !== 'healing')) e.startFight?.(b);
  for (const e of people) if (!(G.giftsOf?.(e) || []).some((x) => x.power !== 'healing')) e.post = { x: e.x, y: e.y };
  if (bossHp < 1) b.hp = Math.max(1, Math.round(b.maxHp * bossHp));
  G.levels.might = heal ? might : 0;
  G.great.engage(b, people[0]);
  let t = 0;
  let touches = 0;
  for (; t < MAX; t += DT) {
    step(g, DT);
    G.update(DT);
    // Fix round 5: as a hunt does (hunts.fightTick), whoever a wolf or a blow drew off goes back in.
    if ((t % 0.5) < DT) for (const e of people) if (!e.dead && !e.downed && e.state !== 'downed' && e.mode !== 'support' && e.fightTarget !== b && b.mode === 'fight') e.startFight?.(b);
    if (heal) {
      for (const e of people) {
        if (e.dead || e.removed) continue;
        if ((e.downed || e.hp < e.maxHp * 0.5) && G.signs.make('mend', e).ok) touches++;
      }
    }
    if (g.bosses.isDefeated(id) || b.mode === 'defeat') break;
    // Lost: everyone dead, or down with no touch to lift them (the great one ends the fallen), or
    // gone far from its ground. (Fix round 2: a fighter knocked just past the old 120 px line was
    // counted lost while still fighting.)
    const canLift = heal && G.levels.canSpend(5);
    if (!people.some((e) => !e.dead && (!e.downed || canLift) && Math.hypot(e.x - z.x, e.y - z.y) < z.r + 400)) break;
  }
  return { g, won: g.bosses.isDefeated(id) || b.mode === 'defeat', left: Math.max(0, Math.round((b.hp / b.maxHp) * 100)), dead: people.filter((e) => e.dead).length, t: Math.round(t), touches };
}

// Fix round 2 (DESIGN §55): one follower (levels 3, 5, 8; 50% lightning, 50% lightning + 50% ward,
// 100% lightning) against each great one, without and with the god's healing touch (cast whenever
// they fall below half and the might allows; 100 might = 20 touches).
//   node scripts/r18_fix1_fights.mjs --fix2 [runs] [boss…]
export const FIX2_GIFTS = { 'lightning 50%': [['lightning', 50]], 'lightning 50% + ward 50%': [['lightning', 50], ['ward', 50]], 'lightning 100%': [['lightning', 100]] };
if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] === '--fix2') {
  const runs = Number(process.argv[3]) || 2;
  const ids = process.argv.slice(4).length ? process.argv.slice(4) : BOSS_IDS;
  for (const id of ids) for (const lv of [3, 5, 8]) for (const [gn, gifts] of Object.entries(FIX2_GIFTS)) for (const heal of [false, true]) {
    const res = [];
    for (let r = 0; r < runs; r++) res.push(fight(id, [{ id: 'rowan', level: lv, gifts }], { seed: r, heal, might: heal ? 100 : 0 }));
    console.log(`${BOSSES[id].name.padEnd(20)} | level ${lv} | ${gn.padEnd(25)} | ${heal ? 'healed ' : 'alone  '} | won ${res.filter((x) => x.won).length}/${runs} | left ${res.map((x) => x.left + '%').join(' ')} | touches ${res.map((x) => x.touches).join(' ')} | ${res.map((x) => x.t + 's').join(' ')}`);
  }
}
if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] !== '--fix2') {
  const runs = Number(process.argv[2]) || 2;
  const ids = process.argv.slice(3).length ? process.argv.slice(3) : BOSS_IDS;
  const only = process.env.GROUP;
  for (const id of ids) {
    for (const [name, group] of Object.entries(GROUPS)) {
      if (only && !name.includes(only)) continue;
      const res = [];
      for (let r = 0; r < runs; r++) res.push(fight(id, group, { seed: r }));
      const wins = res.filter((x) => x.won).length;
      console.log(`${BOSSES[id].name.padEnd(20)} | ${name.padEnd(34)} | won ${wins}/${runs} | left ${res.map((x) => x.left + '%').join(' ')} | dead ${res.map((x) => x.dead).join(' ')} | ${res.map((x) => x.t + 's').join(' ')}`);
    }
  }
}
