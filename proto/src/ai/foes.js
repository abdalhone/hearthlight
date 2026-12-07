// FIGHT's foes (proto/DESIGN.md §7): who they are, how they look (Hearthlight's own painters,
// shown as billboards), their numbers and their kit of moves (combat reads e.data.fight.kit).
// Every attack has a readable wind-up (>= 0.3 s) and a red glint while it winds up.
//
// Names are ours: the Thornwood Goblin (it learns how you fight), and the bramble curs (lean
// dark forest dogs from the creature art: warm-up foes that do NOT learn).

export const GOBLIN_LOOK = Object.freeze({
  kind: 'humanoid',
  id: 'tw-goblin',
  scale: 0.92,
  appearance: {
    key: 'tw-goblin',
    skin: '#7fa04e',
    build: 'small',
    bigEars: true,
    held: 'dagger',
    hairStyle: 'bald',
    top: 'leather',
    bottom: 'dark_leather',
    shoes: 'dark_leather',
    eyes: '#f0c040',
    rust: true,
  },
});
export const CUR_LOOK = Object.freeze({ kind: 'creature', id: 'tw-bramble-cur', key: 'wolf_dark', scale: 0.78 });

// The goblin's moves. `windup` is the readable part; a lunge dashes (dash.time) after it.
export const GOBLIN_KIT = Object.freeze({
  // a stab ends with a short step in (the dagger is short): the wind-up stays readable
  stab: { windup: 0.32, active: 0.08, recover: 0.42, reach: 1.45, arc: 0.9, damage: 4, push: 2.4, stamina: 10, track: true, dash: { time: 0.08, max: 0.75, stop: 1.0 } },
  // a lunge that finds nothing overreaches: it stumbles (missRecover), an opening to punish
  lunge: { windup: 0.42, active: 0.08, recover: 0.7, missRecover: 0.35, reach: 1.25, arc: 1.0, damage: 6, push: 3.4, stamina: 18, dash: { time: 0.22, max: 3.6, stop: 0.75 } },
  feint: { windup: 0.3, active: 0, recover: 0.06, feint: true, stamina: 4, track: true },
  dirt: { windup: 0.38, active: 0.05, recover: 0.4, reach: 4.2, arc: 0.7, blind: 1.6, stamina: 8, anim: 'cast' },
  // a slip: it hops aside from the blow it expects (untouchable for most of the hop) while its
  // stab winds up (>= 0.3 s, the red glint), then darts in: the stab lands in your recovery. A
  // sidestep's crouch (0.15 s) always comes first (the brain's tell).
  // (hitRecover: a slip that lands springs back at once; one that finds nothing recovers in full)
  slip: { windup: 0.3, hop: { time: 0.28, speed: 5.6, iframes: 0.27 }, active: 0.08, recover: 0.42, hitRecover: 0.2, reach: 1.45, arc: 0.9, damage: 4, push: 2.4, stamina: 14, track: true, dash: { time: 0.08, max: 0.9, stop: 1.0 } },
  // its "roll" is a sidestep: a quick hop to the side, untouchable for most of it
  roll: { time: 0.28, speed: 5.6, cost: 12, iframes: 0.27 },
});
export const CUR_KIT = Object.freeze({
  bite: { windup: 0.36, active: 0.08, recover: 0.5, reach: 1.25, arc: 0.85, damage: 3, push: 1.8, stamina: 0, track: true },
  roll: { time: 0.3, speed: 5, cost: 0, iframes: 0 },
});

// How a learning foe grows with the player (proto/DESIGN.md §7.6): its health and its blows follow
// the level you meet it at, by part of what a level gives you, so a build is still worth having
// while the duel stays a duel. `from`: the level it is made for (a new player's). Per level above
// it: health × (1 + hp), damage × (1 + damage).
export const GROWS = Object.freeze({ from: 1, hp: 0.3, damage: 0.25, maxLevel: 8 });
export function growthOf(level = 1) {
  const n = Math.max(0, Math.min(GROWS.maxLevel, level || 1) - GROWS.from);
  return { level: Math.max(1, level || 1), hp: 1 + GROWS.hp * n, damage: 1 + GROWS.damage * n };
}

export const FOES = Object.freeze({
  goblin: {
    name: 'Thornwood Goblin',
    threat: { kicker: 'Threat', sub: 'Sly · it watches how you fight' },
    look: GOBLIN_LOOK,
    hp: 40,
    stamina: 70,
    regen: 22,
    speed: 3.3,
    fleeSpeed: 3.9,
    radius: 0.3,
    kit: GOBLIN_KIT,
    learns: true,
    spareable: true,
    poise: 2,
    sight: 13,
    leash: 24,
  },
  bramble: {
    name: 'Bramble Cur',
    threat: { kicker: 'Threat', sub: 'Feral · it only bites' },
    look: CUR_LOOK,
    hp: 9,
    stamina: 0,
    speed: 3.0,
    radius: 0.34,
    kit: CUR_KIT,
    learns: false,
    spareable: false,
    poise: 0,
    sight: 9,
    leash: 16,
  },
});
// The people's kits (PEOPLE arms a person through game.combat.arm(e, role) when they fight):
// a person's blows are as readable as the goblin's (a wind-up of 0.35 s or more with the red
// glint, a recovery you can punish), never a plain repeated swing. `moves` are the weighted
// choices a fighting person picks from.
export const PERSON_KITS = Object.freeze({
  // the sell-sword: a quick cut, now and then a slow two-handed hack that breaks a guard
  bandit: Object.freeze({
    cut: { windup: 0.38, active: 0.08, recover: 0.5, reach: 1.7, arc: 1.0, damage: 4, push: 2.4, stamina: 0, track: true },
    hack: { windup: 0.7, active: 0.1, recover: 0.75, reach: 1.9, arc: 1.2, damage: 7, push: 3.6, stamina: 0, breaksGuard: true, staggers: 0.45 },
    moves: Object.freeze([['cut', 0.7], ['hack', 0.3]]),
  }),
  // the peddler, cornered: a short knife, a little slower and weaker than the goblin's dagger
  peddler: Object.freeze({
    knife: { windup: 0.42, active: 0.08, recover: 0.55, reach: 1.45, arc: 0.9, damage: 3, push: 1.8, stamina: 0, track: true },
    moves: Object.freeze([['knife', 1]]),
  }),
  // the hunter at your side: a hatchet
  hunter: Object.freeze({
    slash: { windup: 0.35, active: 0.08, recover: 0.45, reach: 1.7, arc: 1.0, damage: 3, push: 2.0, stamina: 0, track: true },
    moves: Object.freeze([['slash', 1]]),
  }),
});

// Old names the story or the base may ask for.
export const KIND_ALIAS = Object.freeze({ foe: 'bramble', rat: 'bramble', cur: 'bramble', warmup: 'bramble' });
export const kindOf = (k) => (FOES[k] ? k : KIND_ALIAS[k] || 'bramble');
