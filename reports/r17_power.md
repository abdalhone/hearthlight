# Round 17 (power), step 1: level-up cards, twice as strong foes, boss souls

*Interim report: kept current as the work goes on. Learning foes are step 2, not this round.*

## What is new (in plain words)

- **A card on every level.** Each time you level up, after your stat points, the game pauses and
  shows three cards. Pick one with 1, 2 or 3 (or a click). R draws three new ones, once per
  level. Esc puts it off: a "Level up" chip waits at the top of the screen until you click it.
  There are 30 cards (sword, Weave, movement and survival), common, rare and epic; picking one
  again makes it stronger (II, III). Every card changes how you fight and you can see it: a spin
  that hits all round you, a crack in the ground, a crescent of light, a blink, a ward ring where
  you rolled, a shield that bursts, a wisp that catches arrows, a weave that echoes or forks,
  two essences that fuse. Your cards are listed in the Character panel (C). Old saves get the
  picks for the levels they already had.
- **Foes and bosses are twice as strong.** Every enemy and every boss has twice the health,
  hits twice as hard, has twice the armour, and shakes off stuns and burns twice as fast. You,
  Lyra, the villagers and your companions are unchanged. It is much harder.
- **Take a boss's soul.** When a boss drops under 15% health its flame flickers over it and
  the prompt says "Hold X: take its soul". Hold X close to it: its soul is pulled out like the
  Unkindling, and a strong boss fights back (its flame flares and it tears back ground; a blow on
  you, a roll or letting go breaks it; pulled right back it tears free and fights on). Taken, the
  boss dies and you get: its own power on Z (Fire-Axe Slam, Pack Howl, Brood Leap, Tidal Wave,
  Gravelight Shield, Rime Charge, Bell Stroke, Iron Sweep), a soul card (one of its three, stronger
  than level cards), a permanent stat boost, and coldfire (the dark power), so the cold signs show
  and Sister Aveline and the faithful notice. You can still finish or spare a boss the old way.
  Varek is a man: taking his soul kills him, a killing like any other, and his sister Sabeth
  grieves.

## The numbers

### Bosses (the game's own bot, headless; two fights a cell, 600 s at most, three potions)

| Boss | Level | Before: sword / weave | After, no cards: sword / weave |
|---|---|---|---|
| mother_of_slimes | 4 (meant) | 0/2 (to 793/2000) / 0/2 (to 992/2000) | 0/2 (to 3834/4000) / 0/2 (to 3598/4000) |
| mother_of_slimes | 15 | 1/2 (276 s) / 2/2 (136, 164 s) | 0/2 (to 3591/4000) / 0/2 (to 1871/4000) |
| varek | 5 (meant) | 0/2 (to 1217/2300) / 0/2 (to 80/2300) | 0/2 (to 1955/4600) / 0/2 (to 4132/4600) |
| varek | 15 | 2/2 (160, 182 s) / 2/2 (117, 100 s) | 0/2 (to 1361/4600) / 0/2 (to 1154/4600) |
| greyjaw | 6 (meant) | 2/2 (349, 218 s) / 2/2 (366, 334 s) | 0/2 (to 8676/10000) / 0/2 (to 9094/10000) |
| greyjaw | 15 | 2/2 (155, 164 s) / 2/2 (94, 125 s) | 1/2 (576 s) / 1/2 (264 s) |
| lakes_hum | 7 (meant) | 0/2 (to 2182/3000) / 0/2 (to 1722/3000) | 0/2 (to 5711/6000) / 0/2 (to 4844/6000) |
| lakes_hum | 15 | 0/2 (to 1488/3000) / 1/2 (107 s) | 0/2 (to 5390/6000) / 0/2 (to 3760/6000) |
| bone_warden | 9 (meant) | 2/2 (283, 266 s) / 2/2 (172, 170 s) | 0/2 (to 5806/6400) / 0/2 (to 4839/6400) |
| bone_warden | 15 | 2/2 (167, 197 s) / 2/2 (100, 98 s) | 1/2 (327 s) / 1/2 (215 s) |
| hollow_stag | 8 (meant) | 0/2 (to 827/3400) / 0/2 (to 559/3400) | 0/2 (to 5392/6800) / 0/2 (to 3283/6800) |
| hollow_stag | 15 | 2/2 (205, 190 s) / 2/2 (110, 113 s) | 0/2 (to 3055/6800) / 0/2 (to 2303/6800) |
| storm_echo | 10 (meant) | 0/2 (to 1306/3800) / 0/2 (to 1311/3800) | 0/2 (to 6443/7600) / 0/2 (to 6618/7600) |
| storm_echo | 15 | 0/2 (to 1086/3800) / 2/2 (87, 87 s) | 0/2 (to 6290/7600) / 0/2 (to 5753/7600) |
| iron_shepherd | 11 (meant) | 0/2 (to 1943/4400) / 0/2 (to 378/4400) | 0/2 (to 7846/8800) / 0/2 (to 4179/8800) |
| iron_shepherd | 15 | 2/2 (223, 223 s) / 2/2 (113, 112 s) | 0/2 (to 6753/8800) / 0/2 (to 3941/8800) |

| Boss | Level | After, with its level's cards, taking the soul: sword / weave |
|---|---|---|
| varek | 10 | 0/2 (to 1433/4600) / 1/2 (174 s) |
| varek | 15 | 2/2 (278, 237 s) / 2/2 (75, 88 s) |
| greyjaw | 10 | 1/2 (352 s) / 0/2 (to 9534/10000) |
| greyjaw | 15 | 1/2 (172 s) / 2/2 (175, 160 s) |
| mother_of_slimes | 10 | 0/2 (to 1540/4000) / 2/2 (140, 176 s) |
| mother_of_slimes | 15 | 2/2 (237, 321 s) / 2/2 (101, 112 s) |
| lakes_hum | 10 | 0/2 (to 5424/6000) / 0/2 (to 3443/6000) |
| lakes_hum | 15 | 0/2 (to 4524/6000) / 2/2 (287, 480 s) |
| bone_warden | 10 | 1/2 (349 s) / 2/2 (364, 409 s) |
| bone_warden | 15 | 2/2 (223, 307 s) / 2/2 (134, 134 s) |
| hollow_stag | 10 | 0/2 (to 2936/6800) / 1/2 (264 s) |
| hollow_stag | 15 | 0/2 (to 1461/6800) / 2/2 (181, 160 s) |
| storm_echo | 10 | 0/2 (to 5755/7600) / 2/2 (226, 227 s) |
| storm_echo | 15 | 0/2 (to 5052/7600) / 2/2 (143, 148 s) |
| iron_shepherd | 10 | 0/2 (to 6913/8800) / 0/2 (to 848/8800) |
| iron_shepherd | 15 | 0/2 (to 3574/8800) / 2/2 (233, 237 s) |
| hollow_stag | 20 | 2/2 (219, 223 s) / 2/2 (116, 104 s) |
| iron_shepherd | 20 | 2/2 (266, 300 s) / 2/2 (147, 146 s) |
| storm_echo | 20 | 0/2 (to 4250/7600) / 2/2 (103, 108 s) |
| lakes_hum | 20 | 0/2 (to 4422/6000) / 2/2 (157, 166 s) |

Before = this round's starting point (round 16). The bot does not use cards unless given them;
"with its level's cards" = one pick a level past the first (`stats_sim DECKS`), the soul taken
when it can. Level 20, sword: the Stag and the Shepherd fall; the Lake's Hum and the Thundercrown
stay out of a sword's reach (as round 16 found).

### The early game (`scripts/r17_early_sim.mjs`, a person's hand: sees a wind-up a quarter second late, reads 60% of them; 12 fights each)

| Fight | Before | After (no cards) | After (with the cards of that level) |
|---|---|---|---|
 |  L1 vs slime                   |  12/12,  1.4 s, health left 100% | won 12/12  median 2.6 s, health left 100% | won 12/12  median 2.6 s, health left 100% |
 |  L1 vs wolf                    |  12/12,  3.8 s, health left 100% | won 12/12  median 6.8 s, health left 100% | won 12/12  median 6.8 s, health left 100% |
 |  L1 vs bandit                  |  12/12,  4.1 s, health left 88% | won 12/12  median 8.3 s, health left 55% | won 12/12  median 8.3 s, health left 55% |
 |  L3 vs wolf+wolf               |  12/12,  3.5 s, health left 100% | won 12/12  median 6.5 s, health left 100% | won 12/12  median 6.5 s, health left 100% |
 |  L3 vs bandit                  |  12/12,  2.1 s, health left 100% | won 12/12  median 3.9 s, health left 80% | won 12/12  median 3.9 s, health left 80% |
 |  L5 vs wolf+wolf+wolf          |  12/12,  5.4 s, health left 100% | won 12/12  median 5.4 s, health left 100% | won 11/12  median 4.6 s, health left 100% |
 |  L5 vs bandit+bandit_archer    |  12/12,  4.2 s, health left 94% | won 12/12  median 6.5 s, health left 72% | won 12/12  median 5.8 s, health left 84% |
 |  L5 vs skeleton                |  12/12,  1.0 s, health left 100% | won 12/12  median 2.6 s, health left 100% | won 12/12  median 2.4 s, health left 100% |

Blows to kill at level 1 (sword, no points): slime/wolf/bandit/skeleton 3/5/6/6 before, 5/10/15/19
now. Bites that drop a level-1 stranger: Varek/Greyjaw/Lake/Warden/wolf 4/4/5/3/10 before,
2/2/3/2/5 now (`stats_sim --only foes,boss-hits`).

### Frame cost and size

The game's own JavaScript per frame in a big fight (75 foes on screen, eight cards firing, rolls,
casts): 1920x1080 average 5.7 ms (p95 10.7 ms), 1280x720 average 5.1 ms (p95 9.6 ms).
Build: 4642 KB before, 4731 KB now (+89 KB).

## IMPACT axes

- **Player builds**: the cards work with every build (sword cards on the swing, Weave cards on
  the cast, movement on the roll, survival on the blows you take); the powers hit with the better
  of sword and Weave power; the bot plays a sword and a Weave deck.
- **Terrain and floors**: the ward ring, rime trail, fire ring and puddles are drawn on any ground;
  powers move you through `moveActor` (walls and water stop a leap, a blink, a charge).
- **Places**: souls are taken in each boss's own arena (the vale and the wilds); nothing about a
  place changed.
- **Characters**: every creature that fights and every boss is doubled; people never. A card or a
  power never strikes Lyra, a villager, a guard, a companion or a pet. Varek dies as a person if
  his soul is taken; Sabeth grieves.
- **States**: a pick waiting (chip), the pick panel (paused), pulling a soul (planted; the boss held
  and untouchable), soul taken.
- **Devices**: computer only; keys 1/2/3, R, Esc, X (hold), Z and the mouse; checked at 1920x1080
  and 1280x720. Phone controls unchanged.
- **Day/night, weather**: nothing new depends on it (Greyjaw still only at night).
- **Claude online or offline**: nothing here talks to Claude; offline is the same.
- **Saves and permadeath**: save version 2: `plugins.cards`, `plugins.souls`; a version-1 save owes
  its missed picks; the offer on screen is saved as it was.
- **Story branches**: Varek's soul is a killing (the case, the tempter's count); a soul taken counts
  as the boss beaten; the hero's ordinary way (Varek yields) stays.
