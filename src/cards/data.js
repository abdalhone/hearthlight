// The level-up cards (round 17; the author: "put the idea of choosing some card in Hearthlight";
// "some cool things, not some lame things"). On every level, after the stat points, you pick
// 1 of 3. Every card changes how you fight and shows it: a new move, a twist on a weave, a way
// to move, a way to live through a blow. None is a flat small percentage. A card picked again
// rises a rank (II, III): the same thing, bigger. Pure data: the runtime is src/cards/effects.js.
//
// card: { id, name, kind: 'sword' | 'weave' | 'move' | 'guard', rarity: 'common' | 'rare' |
//         'epic' | 'soul', max (ranks), color, text(rank) -> what it does at that rank,
//         boss (soul cards only: whose soul it came from) }
//
// Rarity weights for a level's draw (soul cards are never drawn there: they come only from a
// boss's soul, three of that boss's own to choose one from).

export const RARITY = Object.freeze({
  common: { weight: 60, label: 'Common', color: '#cfd8e3' },
  rare: { weight: 30, label: 'Rare', color: '#6fb6ff' },
  epic: { weight: 10, label: 'Epic', color: '#c58cff' },
  soul: { weight: 0, label: 'Soul', color: '#8fe8ff' },
});

export const KIND_LABEL = Object.freeze({ sword: 'Sword', weave: 'Weave', move: 'Movement', guard: 'Survival' });

const R = (rank, a) => a[Math.max(0, Math.min(a.length - 1, rank - 1))];
const pct = (x) => `${Math.round(x * 100)}%`;

// Numbers by rank, read by both the words and the runtime (one source).
export const P = Object.freeze({
  riposte: { window: [1.5, 1.8, 2.1], mul: [2.2, 2.7, 3.2] },
  whirl: { mul: [1.1, 1.4, 1.7], range: [30, 34, 38] },
  quake: { mul: [0.9, 1.2, 1.5], len: [70, 90, 110] },
  crescent: { every: [3, 2, 2], mul: [0.7, 0.8, 1.0] },
  lunge: { dist: [46, 62, 78] },
  sunder: { secs: [3, 4, 5] },
  reaper: { heal: [0.08, 0.12, 0.16] },
  spellblade: { hits: [4, 3, 3], size: [1.4, 1.6, 1.8] },
  echo: { every: [3, 2, 2], mul: [0.6, 0.7, 0.9] },
  second: { mul: [0.6, 0.8, 1.0] },
  fork: { mul: [0.45, 0.6, 0.75], spread: [0.32, 0.32, 0.38] },
  fusion: { mul: [1.2, 1.6, 2.0], r: [34, 40, 46] },
  overflow: { mana: [0.6, 0.8, 1.0] },
  weaveward: { shield: [8, 12, 16] },
  seeker: { homing: [3, 4.5, 6] },
  linger: { secs: [2.5, 3.2, 4] },
  edge: { swings: [2, 3, 4] },
  cutdash: { mul: [0.7, 0.9, 1.1] },
  wardroll: { secs: [2.2, 2.8, 3.4], r: [26, 30, 34] },
  blink: { dist: [64, 76, 88], stun: [0.5, 0.65, 0.8] },
  tworolls: { gap: [0.35, 0.3, 0.25] },
  froststeps: { secs: [2, 2.6, 3.2] },
  momentum: { mul: [1.6, 1.9, 2.2], window: [0.9, 1.0, 1.1] },
  secondwind: { cd: [120, 90, 60], heal: [0.3, 0.4, 0.5] },
  burstshield: { every: [12, 10, 8], shield: [16, 24, 32], blast: [12, 18, 26] },
  spikes: { mul: [0.6, 0.85, 1.1] },
  kindled: { mul: [16, 24, 32], r: [44, 50, 56] },
  wisp: { every: [7, 5.5, 4] },
  emberheart: { cd: [45, 35, 25], mul: [20, 30, 42] },
  shatter: { mul: [1.6, 1.9, 2.2] },
});

export const CARDS = [
  // ------------------------------------------------------------ the sword
  { id: 'riposte', name: 'Riposte', kind: 'sword', rarity: 'rare', max: 3, color: '#ffd36a', text: (r) => `Roll through a blow and your blade answers: the next swing within ${R(r, P.riposte.window)} s lunges in, always strikes true and hits ${R(r, P.riposte.mul)}x as hard. A gold flash says it is ready.` },
  { id: 'whirl', name: 'Whirlwind Ender', kind: 'sword', rarity: 'common', max: 3, color: '#ffb86b', text: (r) => `The third blow of your combo spins all the way round, ${R(r, P.whirl.range)} px out, for ${R(r, P.whirl.mul)}x a swing on everything around you.` },
  { id: 'quake', name: 'Splitting Ender', kind: 'sword', rarity: 'rare', max: 3, color: '#e0a066', text: (r) => `The third blow of your combo splits the ground ahead: a crack runs ${R(r, P.quake.len)} px and hits all it crosses for ${R(r, P.quake.mul)}x a swing, a beat after the blade.` },
  { id: 'crescent', name: 'Crescent Cut', kind: 'sword', rarity: 'rare', max: 3, color: '#fff1a8', text: (r) => `Every ${R(r, P.crescent.every) === 2 ? 'second' : 'third'} swing throws a crescent of light that flies on and hits the first foe for ${R(r, P.crescent.mul)}x a swing.` },
  { id: 'lunge', name: 'Lunging Opener', kind: 'sword', rarity: 'common', max: 3, color: '#9fd0ff', text: (r) => `The first swing of a combo dashes you up to ${R(r, P.lunge.dist)} px onto the foe in front, leaving afterimages.` },
  { id: 'sunder', name: 'Sundering Blows', kind: 'sword', rarity: 'common', max: 3, color: '#c9b08a', text: (r) => `The third blow of your combo cracks armour: the foe it lands on has none for ${R(r, P.sunder.secs)} s ("sundered", a cracked shield over it).` },
  { id: 'reaper', name: 'Reaper\'s Spark', kind: 'sword', rarity: 'rare', max: 3, color: '#ff6b7a', text: (r) => `A foe you kill gives up a red spark that flies into you and heals ${pct(R(r, P.reaper.heal))} of your health.` },
  { id: 'spellblade', name: 'Spellblade', kind: 'sword', rarity: 'epic', max: 3, color: '#b28cff', text: (r) => `Every ${R(r, P.spellblade.hits)} sword hits load your hands: the next weave costs no mana and comes out ${R(r, P.spellblade.size)}x as big and as strong. Runes circle your hands when it is loaded.` },
  { id: 'shatter', name: 'Shattering Ender', kind: 'sword', rarity: 'epic', max: 3, color: '#a8f0ff', text: (r) => `The third blow of your combo on a frozen, bound or reeling foe shatters the hold: ${R(r, P.shatter.mul)}x the blow and a burst of shards around it.` },
  // ------------------------------------------------------------ the Weave
  { id: 'echo', name: 'Echoing Weave', kind: 'weave', rarity: 'rare', max: 3, color: '#8fd8ff', text: (r) => `Every ${R(r, P.echo.every) === 2 ? 'second' : 'third'} weave you cast echoes: it comes out again half a second later at ${pct(R(r, P.echo.mul))}, free.` },
  { id: 'second', name: 'Second Charge', kind: 'weave', rarity: 'rare', max: 3, color: '#ffe27a', text: (r) => `Hold a weave to full charge and it fires twice: the second ${pct(R(r, P.second.mul))} as strong, a heartbeat later.` },
  { id: 'fork', name: 'Forked Weave', kind: 'weave', rarity: 'common', max: 3, color: '#7fe0c0', text: (r) => `Every weave also sends two smaller copies out to the sides at ${pct(R(r, P.fork.mul))}.` },
  { id: 'fusion', name: 'Essence Fusion', kind: 'weave', rarity: 'epic', max: 3, color: '#ff9ad8', text: (r) => `Cast weaves of two different essences within 3 s and the second fuses them: where it first lands, both essences burst ${R(r, P.fusion.r)} px wide for ${R(r, P.fusion.mul)}x its power.` },
  { id: 'overflow', name: 'Overflow', kind: 'weave', rarity: 'common', max: 3, color: '#6fc8ff', text: (r) => `A foe killed by your weave spills its mana back: ${pct(R(r, P.overflow.mana))} of the cast's cost returns and that weave is ready at once.` },
  { id: 'weaveward', name: 'Woven Guard', kind: 'weave', rarity: 'common', max: 3, color: '#a9c8ff', text: (r) => `Each weave you cast wraps you in a thin shield that takes the next ${R(r, P.weaveward.shield)} harm (it builds up to three casts' worth).` },
  { id: 'seeker', name: 'Seeking Weave', kind: 'weave', rarity: 'common', max: 3, color: '#d6ff8a', text: (r) => `Your flying weaves bend toward the nearest foe (turning ${R(r, P.seeker.homing)} rad/s): a loose aim still finds its mark.` },
  { id: 'linger', name: 'Lingering Weave', kind: 'weave', rarity: 'rare', max: 3, color: '#ff8a5c', text: (r) => `Where a flying weave ends it leaves a patch of its essence on the ground for ${R(r, P.linger.secs)} s that harms whoever stands in it.` },
  { id: 'edge', name: 'Enchanted Edge', kind: 'weave', rarity: 'rare', max: 3, color: '#ff7aa8', text: (r) => `After a weave, your next ${R(r, P.edge.swings)} swings carry its essence: its colour on the blade, and its burn, chill or poison on what they hit.` },
  // ------------------------------------------------------------ movement
  { id: 'cutdash', name: 'Cutting Roll', kind: 'move', rarity: 'common', max: 3, color: '#ffd0a0', text: (r) => `Your roll cuts: every foe you roll through is slashed for ${R(r, P.cutdash.mul)}x a swing.` },
  { id: 'wardroll', name: 'Warding Roll', kind: 'move', rarity: 'rare', max: 3, color: '#8fe8ff', text: (r) => `Your roll leaves a ward ring ${R(r, P.wardroll.r)} px wide where it began for ${R(r, P.wardroll.secs)} s: shots that fly into it are stopped, and inside it you take half harm.` },
  { id: 'blink', name: 'Blink', kind: 'move', rarity: 'epic', max: 3, color: '#c8b8ff', text: (r) => `Your roll becomes a blink: you vanish and appear ${R(r, P.blink.dist)} px on (walls still stop you), and a crack of light where you stood stuns foes beside it for ${R(r, P.blink.stun)} s.` },
  { id: 'tworolls', name: 'Twin Roll', kind: 'move', rarity: 'common', max: 3, color: '#d8e6ff', text: (r) => `Two rolls in a row: a second roll is ready ${R(r, P.tworolls.gap)} s after the first, before the cooldown.` },
  { id: 'froststeps', name: 'Frost Steps', kind: 'move', rarity: 'rare', max: 3, color: '#bfefff', text: (r) => `Your roll leaves a trail of rime for ${R(r, P.froststeps.secs)} s that chills every foe that walks it.` },
  { id: 'momentum', name: 'Momentum', kind: 'move', rarity: 'common', max: 3, color: '#9fffd0', text: (r) => `Out of a roll, the first swing or weave within ${R(r, P.momentum.window)} s hits ${R(r, P.momentum.mul)}x as hard, with a streak of wind behind it.` },
  // ------------------------------------------------------------ survival
  { id: 'secondwind', name: 'Second Wind', kind: 'guard', rarity: 'rare', max: 3, color: '#ffef9a', text: (r) => `Once every ${R(r, P.secondwind.cd)} s, a blow that would drop you leaves you standing at 1 instead: you burst out, throwing back everything near, and heal ${pct(R(r, P.secondwind.heal))} over 3 s.` },
  { id: 'burstshield', name: 'Bursting Shield', kind: 'guard', rarity: 'rare', max: 3, color: '#9fd8ff', text: (r) => `Every ${R(r, P.burstshield.every)} s a shield of ${R(r, P.burstshield.shield)} forms round you; when it breaks it bursts, throwing foes back and hitting them for ${R(r, P.burstshield.blast)}.` },
  { id: 'spikes', name: 'Thorned Hide', kind: 'guard', rarity: 'common', max: 3, color: '#a0e07a', text: (r) => `A blow that reaches you from close by is answered by thorns: the one who struck takes ${R(r, P.spikes.mul)}x what they dealt.` },
  { id: 'kindled', name: 'Kindled Draught', kind: 'guard', rarity: 'common', max: 3, color: '#ffb05c', text: (r) => `Drinking a potion also bursts into a warm ring ${R(r, P.kindled.r)} px wide that burns foes for ${R(r, P.kindled.mul)}.` },
  { id: 'wisp', name: 'Guardian Wisp', kind: 'guard', rarity: 'epic', max: 3, color: '#e8f4ff', text: (r) => `A wisp circles you and catches one arrow, bolt or glob every ${R(r, P.wisp.every)} s. You can see it dim while it gathers again.` },
  { id: 'emberheart', name: 'Ember Heart', kind: 'guard', rarity: 'rare', max: 3, color: '#ff7a4a', text: (r) => `When a blow takes you under a third of your health, your heart flares: a ring of fire bursts out for ${R(r, P.emberheart.mul)} and sets foes burning (once every ${R(r, P.emberheart.cd)} s).` },
];

// ------------------------------------------------------------ soul cards (three a boss)
// Stronger than any level card: each is a boss's own way of fighting, given to you. Drawn only
// from a boss's soul (src/bosses/soul_take.js), one of its three.
export const SOUL_CARDS = [
  { id: 'soul_varek_toll', boss: 'varek', name: 'Varek\'s Toll', kind: 'sword', text: () => 'Your combo\'s third blow sets the ground ablaze in a ring round you that burns for 3 s; foes in it burn.' },
  { id: 'soul_varek_rally', boss: 'varek', name: 'Hill-Chief\'s Rally', kind: 'guard', text: () => 'Each foe you drop in a fight fills you with his old fury: +1 swing speed step (up to 3) and 6 health back each time.' },
  { id: 'soul_varek_brand', boss: 'varek', name: 'The Fire Never Out', kind: 'weave', text: () => 'Every weave you cast carries his fire as well: what it hits burns, whatever its essence.' },
  { id: 'soul_greyjaw_pack', boss: 'greyjaw', name: 'Pack Leader', kind: 'move', text: () => 'Each roll leaves a grey wolf-shade where you rolled from; it lunges at the nearest foe and bites once, hard.' },
  { id: 'soul_greyjaw_howl', boss: 'greyjaw', name: 'Greyjaw\'s Howl', kind: 'guard', text: () => 'Under half health, every foe near you is shaken for 2 s (once every 20 s): they flinch back and cannot strike.' },
  { id: 'soul_greyjaw_rend', boss: 'greyjaw', name: 'Rending Bite', kind: 'sword', text: () => 'Every sword hit tears: the foe bleeds for a third of the blow again over 3 s.' },
  { id: 'soul_mother_brood', boss: 'mother_of_slimes', name: 'Brood of the Pools', kind: 'weave', text: () => 'A foe your weave kills splits into two little slimes of yours that hop at your foes for a while.' },
  { id: 'soul_mother_skin', boss: 'mother_of_slimes', name: 'Jelly Skin', kind: 'guard', text: () => 'Every third blow that reaches you sinks into you: it does half, and you bounce the one who struck back.' },
  { id: 'soul_mother_glob', boss: 'mother_of_slimes', name: 'Poison Glob', kind: 'sword', text: () => 'Your combo\'s third blow lobs a poison glob ahead that splashes and poisons all it lands on.' },
  { id: 'soul_lake_tide', boss: 'lakes_hum', name: 'Undertow', kind: 'weave', text: () => 'Your weaves pull: everything they hit is dragged a step toward where they landed.' },
  { id: 'soul_lake_mirror', boss: 'lakes_hum', name: 'Still Water', kind: 'move', text: () => 'Standing still for a second makes you a still pool: the next blow that would reach you is turned aside whole.' },
  { id: 'soul_lake_song', boss: 'lakes_hum', name: 'The Hum', kind: 'guard', text: () => 'A low hum rings out every 8 s: foes near you are soaked and slowed, and you mend 4 health.' },
  { id: 'soul_warden_shield', boss: 'bone_warden', name: 'Warden\'s Shield', kind: 'guard', text: () => 'Blows from in front of you do half: you carry a shield of gravelight on your off arm.' },
  { id: 'soul_warden_bones', boss: 'bone_warden', name: 'Rattling Bones', kind: 'sword', text: () => 'A foe your sword kills rises as a skeleton at your side for 20 s.' },
  { id: 'soul_warden_dark', boss: 'bone_warden', name: 'Gravelight Edge', kind: 'weave', text: () => 'Your weaves pass through armour: they ignore a foe\'s armour altogether.' },
  { id: 'soul_stag_antler', boss: 'hollow_stag', name: 'Antler Charge', kind: 'move', text: () => 'Your roll becomes a charge: twice as far, and it knocks every foe in its path flying.' },
  { id: 'soul_stag_rime', boss: 'hollow_stag', name: 'Rime Coat', kind: 'guard', text: () => 'Whoever strikes you is chilled; three blows and they freeze where they stand.' },
  { id: 'soul_stag_wind', boss: 'hollow_stag', name: 'Hollow Wind', kind: 'weave', text: () => 'Your weaves fly twice as fast and push foes back on a hit.' },
  { id: 'soul_storm_bolt', boss: 'storm_echo', name: 'Storm-Bell\'s Stroke', kind: 'sword', text: () => 'Every third sword hit calls a bolt of lightning down on the foe it lands on.' },
  { id: 'soul_storm_chain', boss: 'storm_echo', name: 'Ringing Chain', kind: 'weave', text: () => 'Every weave hit arcs on to a second foe nearby for half of it.' },
  { id: 'soul_storm_crown', boss: 'storm_echo', name: 'Thundercrown', kind: 'guard', text: () => 'A crown of sparks over your head strikes the nearest foe every 3 s.' },
  { id: 'soul_shepherd_iron', boss: 'iron_shepherd', name: 'Iron Hide', kind: 'guard', text: () => 'Nothing staggers you, and every blow that reaches you is 4 less.' },
  { id: 'soul_shepherd_sweep', boss: 'iron_shepherd', name: 'Halberd Sweep', kind: 'sword', text: () => 'Your sword reaches half again as far and every combo\'s third blow sweeps the whole circle.' },
  { id: 'soul_shepherd_fold', boss: 'iron_shepherd', name: 'The Fold Holds', kind: 'move', text: () => 'After a roll you plant like iron (once every 4 s): for 0.7 s no harm reaches you, and your next swing is a slam.' },
];
for (const c of SOUL_CARDS) {
  c.rarity = 'soul';
  c.max = 1;
  c.color = '#8fe8ff';
}

export const ALL_CARDS = [...CARDS, ...SOUL_CARDS];
export const CARD_BY_ID = Object.freeze(Object.fromEntries(ALL_CARDS.map((c) => [c.id, c])));

export function cardDef(id) {
  return CARD_BY_ID[id] || null;
}

export function soulCardsOf(bossId) {
  return SOUL_CARDS.filter((c) => c.boss === bossId);
}

export function rankWord(n) {
  return n >= 3 ? 'III' : n === 2 ? 'II' : '';
}
