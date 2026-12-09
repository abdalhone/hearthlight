// Round 17: is the early game hard but not a wall, now foes are twice as strong? A level 1, 3
// and 5 stranger (points two thirds in Might, the rest in Vitality; the cards a player of that
// level would hold) fights the early foes headless, with the real creature brains: a hand that
// swings in reach, rolls away from a wind-up it sees, and drinks its two potions under a third.
//
//   node scripts/r17_early_sim.mjs [--seeds 20] [--foe-power 1]
import { makeWorld, step } from '../tests/helpers/power_world.mjs';
import { spawnCreature } from '../src/entities/monsters.js';
import { tuneFoePower } from '../src/core/foe_power.js';
import { buildPoints } from './stats_sim.mjs';

const argv = process.argv.slice(2);
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const SEEDS = Number(opt('--seeds')) || 20;
if (opt('--foe-power')) {
  const k = Number(opt('--foe-power'));
  tuneFoePower({ health: k, damage: k, armor: k, resist: k });
}
const DT = 1 / 30;
// A person's hand: sees a wind-up a quarter second in, and reads only SKILL of them in time.
const SKILL = Number(opt('--skill')) || 0.6;
const DECK = [['whirl', 1], ['secondwind', 1], ['momentum', 1], ['spikes', 1]];

function duel(level, pack, seed) {
  const g = makeWorld({ level, bosses: false, x: 1800 + seed * 7, y: 1600 });
  const P = g.player;
  const pts = buildPoints('sword', level, Math.round((2 * 3 * (level - 1)) / 3));
  for (const [k, v] of Object.entries(pts)) g.progression.points[k] = v;
  g.progression.changed();
  g.stats.refresh(P);
  P.hp = P.maxHp;
  if (opt('--cards') !== 'no') for (const [id, r] of DECK.slice(0, Math.max(0, level - 1))) g.cards.held.set(id, r);
  let s = seed * 9301 + 49297;
  g.combat.random = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const foes = pack.map((sp, i) => {
    const c = spawnCreature(g, sp, P.x + 60 + i * 14, P.y + (i % 2 ? 18 : -12));
    c.provokedBy = P;
    c.provokedAt = g.clock.t;
    c.provokedMode = 'fight';
    return c;
  });
  let potions = 2;
  let t = 0;
  while (t < 120) {
    t += DT;
    const live = foes.filter((f) => !f.dead && !f.removed && f.hp > 0);
    if (!live.length) return { won: true, t, hp: P.hp / P.maxHp };
    if (P.downed || P.hp <= 0 || !P.isAlive()) return { won: false, t, left: live.reduce((a, f) => a + f.hp / f.maxHp, 0) / pack.length };
    if (potions > 0 && P.hp < P.maxHp / 3) {
      potions--;
      g.combat.heal(P, P, 40);
    }
    const f = live.reduce((a, b) => (Math.hypot(b.x - P.x, b.y - P.y) < Math.hypot(a.x - P.x, a.y - P.y) ? b : a));
    const d = Math.hypot(f.x - P.x, f.y - P.y);
    for (const c of live) {
      const winding = c.ai?.state === 'windup' || c.telegraph > 0.5;
      if (winding && c._seenAt == null) {
        c._seenAt = t;
        c._read = g.combat.random() < SKILL;
      } else if (!winding) c._seenAt = null;
    }
    const threat = live.find((c) => c._seenAt != null && c._read && t - c._seenAt >= 0.25 && Math.hypot(c.x - P.x, c.y - P.y) < 40);
    g.input.move = { x: 0, y: 0 };
    if (threat && P.dodgeCd <= 0) {
      const ax = P.x - threat.x;
      const ay = P.y - threat.y;
      const l = Math.hypot(ax, ay) || 1;
      P.tryDodge(ax / l, ay / l);
    } else if (d > 22) {
      g.input.move = { x: (f.x - P.x) / d, y: (f.y - P.y) / d };
    } else {
      P.faceToward(f.x, f.y);
      if (P._canSwing?.() !== false) P.attack();
    }
    step(g, DT, DT);
  }
  return { won: false, t, timeout: true };
}

const FIGHTS = [
  [1, ['slime']],
  [1, ['wolf']],
  [1, ['bandit']],
  [3, ['wolf', 'wolf']],
  [3, ['bandit']],
  [5, ['wolf', 'wolf', 'wolf']],
  [5, ['bandit', 'bandit_archer']],
  [5, ['skeleton']],
];
for (const [level, pack] of FIGHTS) {
  const runs = [];
  for (let i = 0; i < SEEDS; i++) runs.push(duel(level, pack, i + 1));
  const won = runs.filter((r) => r.won);
  const med = (a) => (a.length ? a.sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
  console.log(`L${level} vs ${pack.join('+').padEnd(22)} won ${won.length}/${runs.length}  median ${won.length ? `${med(won.map((r) => r.t)).toFixed(1)} s, health left ${Math.round(med(won.map((r) => r.hp)) * 100)}%` : '-'}`);
}
