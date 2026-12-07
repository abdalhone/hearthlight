// The goblin duel, measured (not a test file itself): FIGHT's arena (tests/proto_fight_sim.mjs: the
// real combat and AI in WORLD's clearing) with the player at a BUILD, a bot that plays the player
// (proto/src/ai/bots.js), and one goblin that keeps what it learned from round to round. Used by
// tests/proto_fight.test.mjs and printed as a table from the command line:
//
//   node tests/proto_duel_sim.mjs [--bots masher,habit,...] [--build typical|level1|chapter]
//                                 [--seeds 1-8] [--rounds 12]
//
//   const r = await duel({ type: 'habit', seed: 3, rounds: 12, build: 'typical' });
//   r.wins            [1, 1, 0, …] the bot's wins, round by round
//   r.snap, r.bot, r.intents, r.predicts, r.fair, r.goblin { hpMax, damage }
//
// BUILDS: the player as the chapter brings it to the goblin. Measured with the chapter bot
// (tests/proto_chapter_sim.mjs, 10 first runs at a person's pace): it meets the goblin at LEVEL 3
// (60 XP: three curs, the hunter's errand and the promise kept), with 4 stat points, 2 picked cards
// and 0 to 2 pieces of gear (plain or fine). The chapter bot never spends its points; a person does.
// 'typical' is that build with the points spent and the strongest common picks: Strength 2,
// Vitality 2, Keen Edge, Thick Skin, a fine Wolftooth charm (56 health, 5.5 a light swing, against
// 30 and 3 at level 1). 'chapter' is the bot's own (skills it picked, points unspent, a fine
// shortsword). 'level1' is a new player with nothing.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { arena, bots } from './proto_fight_sim.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (p) => pathToFileURL(path.join(ROOT, 'proto/src', p)).href;
const data = await import(P('growth/data.js'));

const gear = (base) => data.GEAR.find((g) => g.base === base).mods;
const card = (id, level = 1) => data.cardSource(data.CARD_BY_ID[id], level);
export const BUILDS = Object.freeze({
  level1: { level: 1, sources: [] },
  typical: {
    level: 3,
    sources: [
      ['stat:strength', data.statSource('strength', 2)],
      ['stat:vitality', data.statSource('vitality', 2)],
      ['card:keenEdge', card('keenEdge')],
      ['card:thickSkin', card('thickSkin')],
      ['gear:charm', gear('wolftooth')],
    ],
  },
  chapter: {
    level: 3,
    sources: [
      ['card:heavyThird', card('heavyThird')],
      ['card:lastStand', card('lastStand')],
      ['gear:weapon', gear('hunters-shortsword')],
    ],
  },
});

// The player at a build: its mods sources, and the level growth would report (game.growth.level).
export function applyBuild(game, name = 'level1') {
  const b = BUILDS[name] || BUILDS.level1;
  for (const [src, m] of b.sources) game.mods.set('player', src, m);
  game.growth = { name: 'growth', placeholder: false, level: b.level };
  game.player.hp = game.player.hpMax;
  game.player.stamina = game.player.staminaMax;
  return b;
}

// Rounds of one bot against one goblin that keeps what it learned.
export async function duel({ type = 'habit', seed = 1, rounds = 12, build = 'typical', seconds = 90, botSeed = null } = {}) {
  const A = await arena({ seed });
  const g = A.game;
  applyBuild(g, build);
  const gob = g.ai.spawn('goblin', { x: 0, z: 40, facing: Math.PI });
  const bot = bots.createBot(type, { seed: botSeed ?? seed * 13 + 1 });
  const wins = [];
  const times = [];
  const hpLeft = []; // the player's health share at the end of each round
  let draws = 0; // rounds nobody won in time (counted as not won)
  const intents = [];
  const predicts = [];
  g.bus.on('ai:intent', (e) => intents.push(e));
  g.bus.on('ai:predict', (e) => predicts.push(e));
  for (let r = 0; r < rounds; r++) {
    A.reset(gob, { x: 0, z: 35 });
    const o = A.fight(seconds, bot, gob);
    wins.push(o.winner === 'player' ? 1 : 0);
    if (o.winner == null) draws++;
    times.push(+o.t.toFixed(1));
    hpLeft.push(+(g.player.alive ? g.player.hp / g.player.hpMax : 0).toFixed(3));
  }
  const out = { A, g, gob, bot, wins, draws, times, hpLeft, intents, predicts, snap: g.ai.snapshot(gob.id), fair: g.ai.test.fair, goblin: { hpMax: gob.hpMax, scale: gob.data.ai.scale ?? null } };
  return out;
}

export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
export function seedsOf(spec = '1-8') {
  if (/^\d+-\d+$/.test(spec)) {
    const [a, b] = spec.split('-').map(Number);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }
  return spec.split(',').map(Number);
}

// One bot over many seeds: wins by round, overall, and the counters it met.
export async function table(type, { seeds = seedsOf('1-8'), rounds = 12, build = 'typical' } = {}) {
  const byRound = Array.from({ length: rounds }, () => []);
  const counters = {};
  const hp = [];
  let switches = 0;
  let draws = 0;
  for (const seed of seeds) {
    const r = await duel({ type, seed, rounds, build });
    r.wins.forEach((w, i) => byRound[i].push(w));
    hp.push(...r.hpLeft);
    draws += r.draws;
    for (const [k, c] of Object.entries(r.snap.counters)) {
      if (!c.uses) continue;
      const t = (counters[k] ||= { uses: 0, landed: 0, missed: 0 });
      t.uses += c.uses;
      t.landed += c.landed;
      t.missed += c.missed;
    }
    switches += r.bot.stats.switches.length;
    r.A.dispose();
  }
  const rate = (from, to) => mean(byRound.slice(from, to).flat());
  return { type, build, byRound: byRound.map(mean), all: rate(0, rounds), r1to3: rate(0, 3), from4: rate(3, rounds), r7to12: rate(6, rounds), hpLeft: mean(hp), draws, counters, switches: switches / seeds.length };
}

if (process.argv[1] && process.argv[1].endsWith('proto_duel_sim.mjs')) {
  const argv = process.argv.slice(2);
  const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
  const types = opt('--bots', 'masher,habit,clicker,varied,patient,changer').split(',');
  const build = opt('--build', 'typical');
  const seeds = seedsOf(opt('--seeds', '1-8'));
  const rounds = +opt('--rounds', 12);
  console.log(`build ${build}, ${seeds.length} seeds, ${rounds} rounds`);
  console.log('bot      all   r1-3  r4+   r7-12  hp    by round');
  for (const type of types) {
    const t = await table(type, { seeds, rounds, build });
    const f = (x) => x.toFixed(2);
    console.log(`${type.padEnd(8)} ${f(t.all)}  ${f(t.r1to3)}  ${f(t.from4)}  ${f(t.r7to12)}  ${f(t.hpLeft)}  ${t.byRound.map(f).join(' ')}${t.switches ? `  switches ${t.switches.toFixed(1)}` : ''}${t.draws ? `  draws ${t.draws}` : ''}`);
    if (argv.includes('--counters')) console.log('   ', JSON.stringify(t.counters));
  }
}
