# Round 18, fix round 2: the call to the stones, sizing up a great one, and hate only for a reason

Branch `r18/god-fix2`, from `main` (`b86409d`). Not pushed to `main` or `integration`, and no pull
request: the coordinating session checks it and moves it. DESIGN §55 is the contract (it overrides
§51.4 where they differ). Tests: `tests/r18_fix2.test.mjs` (34). Items 5 and 6 ("they hate me too easily"; "one person can't rebuild the shrine") came from the author through the coordinating session during the round and are in this branch too.

## How to play

- **Call someone to the stones.** Open the card of anyone who carries one of your gifts and press
  **Call to the stones**. They feel the pull and decide at once: a follower nearly always comes, a
  believer often, a doubter rarely. Night, a raid, a great one near the road up, beasts about, their
  work, a small child they are minding, their wounds, fear of you or plain doubt can hold them back,
  and the card says which ("Called to the stones: refused (a child to mind)"). Someone asleep hears it
  as a dream and decides in the morning. Anyone at all can be called in a dream: write "come to my
  shrine" (or "come to the stones", "come to me") as the dream. When they arrive they wait at the
  stones for about an hour and a half, so you can speak to them from their card, then go back to their
  day. Children are never called.
- **Sending someone against a great one.** "Send against…" on a follower's card now reads like
  "Varek One-Eye · level 5 · in their favour". The level is on the same scale as your people's levels:
  a great one of level 5 is an even fight for one of your people at level 5 who carries one whole
  fighting power (lightning or fire, whichever its hide takes worse) while you heal them with the
  healing touch. The words say how it looks to this person alone: in their favour, even, hard,
  hopeless. They count every gift they carry (half a power strikes far less than half as hard against
  a great one's hide), their level, what they know of that foe, how wounded it is, and your healing:
  they count on it if you have the healing touch, can reach the lair, have might for at least three
  touches, and they trust you (faith 50+, or you have healed them before). Hover a button for why.
- **Going alone.** If their odds alone are good (1.5 or better), they go alone ("Alone, but the
  stones are with me"). Then **heal them** when they are hurt: press X, choose the healing touch, and
  click them. If you do not, the fight can go badly: that is your choice. If they will not go alone,
  they ask friends; the friends walk over first (about 40 seconds), and then the group decides
  together. A group still too weak stays home ("Not alone against that, and nobody would come").
- **50% lightning is not much against a great one.** It strikes about an eighth as hard as 100% over a
  fight. A level-5 follower with 50% lightning will refuse a great one at full health (it is
  hopeless; they would die), but will finish a badly wounded one if you can heal them.
- **They hate you only for a reason.** Talk, old tales and the warnings under the slab can make
  people wary, but on their own they never turn anyone against a god that has only helped; someone
  you healed shrugs a warning off. What turns people is what you do that they saw, suffered, or heard
  of from someone who saw it: lightning on a person or a house, crows or a door mark laid on a family,
  someone dead on your errand, a gift taken back, harsh words from the stones, taking a body. The
  worse the deed and the more who know, the more turn.
- **One follower can raise your stones.** If your stones are burned, one follower who loves you
  (faith 50 or more) starts raising them again; kin, friends and believers help. You can also ask any
  follower: "Raise my stones" on their card, or "raise my stones" in a dream. It took 4 game days
  unasked and 3–4 asked, with just one follower (before, it never happened with one).
- **People ask you for help.** Someone with sickness in the house, an empty larder, a raid or a great
  one near their home prays to you from home: a notice, and the prayer in "Asked of you" (top left)
  and on their card, with what would answer it. Answer it (the healing touch, blessing the fields, a
  ward) and their faith grows and they tell others.

## The measured fights

`node scripts/r18_fix1_fights.mjs --fix2 2`: one follower against each great one, with no help, and
with the god casting the healing touch whenever they fall below half health (100 might, so up to 20
touches). Each cell: wins out of 2, the great one's health left after each loss, and the touches cast
(t) on average. A bold cell is a fight they win at least half the time.

| Great one | Level | 50% lightning, alone | 50% lightning, healed | 50% L + 50% ward, alone | 50% L + 50% ward, healed | 100% lightning, alone | 100% lightning, healed |
|---|---|---|---|---|---|---|---|
| Varek One-Eye | 3 | 0/2 (100%, 99%) | 0/2 (92%, 88%) · 18 t | 0/2 (100%, 100%) | 0/2 (60%, 59%) · 6 t | 0/2 (95%, 94%) | **1/2 (10%) · 17 t** |
| Varek One-Eye | 5 | 0/2 (98%, 100%) | 0/2 (90%, 92%) · 20 t | 0/2 (99%, 99%) | 0/2 (69%, 90%) · 19 t | 0/2 (92%, 90%) | **2/2 · 14 t** |
| Varek One-Eye | 8 | 0/2 (99%, 100%) | 0/2 (62%, 60%) · 8 t | 0/2 (97%, 98%) | 0/2 (61%, 53%) · 14 t | 0/2 (93%, 90%) | **2/2 · 8 t** |
| Greyjaw | 3 | 0/2 (100%, 99%) | 0/2 (81%, 97%) · 18 t | 0/2 (99%, 99%) | 0/2 (79%, 81%) · 10 t | 0/2 (96%, 94%) | **1/2 (13%) · 20 t** |
| Greyjaw | 5 | 0/2 (100%, 100%) | 0/2 (81%, 89%) · 20 t | 0/2 (99%, 99%) | 0/2 (79%, 81%) · 7 t | 0/2 (98%, 81%) | **2/2 · 16 t** |
| Greyjaw | 8 | 0/2 (99%, 94%) | 0/2 (88%, 99%) · 10 t | 0/2 (99%, 100%) | 0/2 (100%, 74%) · 8 t | 0/2 (85%, 87%) | **1/2 (23%) · 9 t** |
| The Mother of Slimes | 3 | 0/2 (99%, 99%) | 0/2 (93%, 91%) · 20 t | 0/2 (99%, 99%) | 0/2 (90%, 92%) · 20 t | 0/2 (96%, 95%) | 0/2 (72%, 52%) · 20 t |
| The Mother of Slimes | 5 | 0/2 (99%, 99%) | 0/2 (91%, 91%) · 20 t | 0/2 (99%, 99%) | 0/2 (87%, 86%) · 20 t | 0/2 (98%, 96%) | 0/2 (43%, 40%) · 20 t |
| The Mother of Slimes | 8 | 0/2 (99%, 99%) | 0/2 (89%, 86%) · 20 t | 0/2 (97%, 98%) | 0/2 (86%, 85%) · 20 t | 0/2 (92%, 95%) | 0/2 (8%, 12%) · 20 t |
| The Lake's Hum | 3 | 0/2 (99%, 99%) | 0/2 (78%, 100%) · 12 t | 0/2 (98%, 99%) | 0/2 (75%, 69%) · 20 t | 0/2 (92%, 88%) | **2/2 · 14 t** |
| The Lake's Hum | 5 | 0/2 (99%, 99%) | 0/2 (66%, 66%) · 20 t | 0/2 (99%, 98%) | 0/2 (68%, 68%) · 20 t | 0/2 (81%, 79%) | **2/2 · 12 t** |
| The Lake's Hum | 8 | 0/2 (98%, 97%) | 0/2 (63%, 56%) · 17 t | 0/2 (95%, 96%) | 0/2 (65%, 59%) · 14 t | 0/2 (55%, 79%) | **2/2 · 8 t** |
| The Bone Warden | 3 | 0/2 (100%, 99%) | 0/2 (93%, 100%) · 14 t | 0/2 (100%, 100%) | 0/2 (78%, 85%) · 19 t | 0/2 (94%, 99%) | **1/2 (20%) · 20 t** |
| The Bone Warden | 5 | 0/2 (100%, 99%) | 0/2 (90%, 78%) · 20 t | 0/2 (100%, 99%) | 0/2 (97%, 83%) · 16 t | 0/2 (98%, 99%) | **1/2 (53%) · 18 t** |
| The Bone Warden | 8 | 0/2 (100%, 100%) | 0/2 (79%, 81%) · 20 t | 0/2 (100%, 100%) | 0/2 (76%, 98%) · 12 t | 0/2 (97%, 93%) | **2/2 · 14 t** |
| The Hollow Stag | 3 | 0/2 (100%, 99%) | 0/2 (87%, 83%) · 20 t | 0/2 (100%, 99%) | 0/2 (73%, 89%) · 14 t | 0/2 (97%, 92%) | **1/2 (75%) · 10 t** |
| The Hollow Stag | 5 | 0/2 (100%, 100%) | 0/2 (95%, 100%) · 8 t | 0/2 (100%, 97%) | 0/2 (76%, 90%) · 12 t | 0/2 (98%, 94%) | **1/2 (34%) · 12 t** |
| The Hollow Stag | 8 | 0/2 (99%, 99%) | 0/2 (99%, 99%) · 3 t | 0/2 (99%, 99%) | 0/2 (90%, 69%) · 8 t | 0/2 (88%, 87%) | **2/2 · 12 t** |
| The Thundercrown | 3 | 0/2 (100%, 100%) | 0/2 (99%, 100%) · 14 t | 0/2 (100%, 100%) | 0/2 (97%, 97%) · 17 t | 0/2 (99%, 99%) | 0/2 (84%, 81%) · 20 t |
| The Thundercrown | 5 | 0/2 (100%, 100%) | 0/2 (97%, 97%) · 20 t | 0/2 (100%, 100%) | 0/2 (97%, 97%) · 14 t | 0/2 (100%, 100%) | 0/2 (94%, 81%) · 13 t |
| The Thundercrown | 8 | 0/2 (100%, 100%) | 0/2 (99%, 99%) · 8 t | 0/2 (100%, 100%) | 0/2 (97%, 97%) · 6 t | 0/2 (99%, 100%) | 0/2 (83%, 81%) · 14 t |
| The Iron Shepherd | 3 | 0/2 (99%, 100%) | 0/2 (99%, 87%) · 14 t | 0/2 (100%, 99%) | 0/2 (95%, 93%) · 8 t | 0/2 (96%, 98%) | **2/2 · 12 t** |
| The Iron Shepherd | 5 | 0/2 (99%, 100%) | 0/2 (98%, 93%) · 10 t | 0/2 (99%, 99%) | 0/2 (80%, 90%) · 12 t | 0/2 (96%, 94%) | **1/2 (51%) · 9 t** |
| The Iron Shepherd | 8 | 0/2 (99%, 99%) | 0/2 (100%, 92%) · 10 t | 0/2 (100%, 97%) | 0/2 (92%, 81%) · 6 t | 0/2 (96%, 95%) | **2/2 · 8 t** |

## Item 5: what turned people against the god, before and now

Every path that lowered faith, raised fear, set a stance against the god, or made someone plot, warn,
doubt or betray, with what triggered it before this round and what it needs now:

| Path | Before (trigger) | Now |
|---|---|---|
| Step 10 talk: `faith_down` (`converse.js`) | the commonest god outcome: any doubter or anyone fearful (fear 20+) telling anyone about the god, dark god-news, grief "the stones sent them" | only when the teller or the hearer knows a real wrong; the hearer then knows it too |
| Step 10 talk: `doubt` | fear 20–25+ or faith under 15 in the hearer, on the god, danger, god-news and warning topics | allowed, but to someone who knows a kindness and no wrong it is not taken up; its fall stops at wary |
| Step 10 talk: `warning` passed on | anyone with a warning to tell | not taken up by someone who knows a kindness and no wrong ("the stones healed my boy") |
| God-news in the gossip (`gossip.js`) | a warning heard: fear 2–6 and faith −(1..3); crows, a door mark, a bolt seen: fear 1–2 | the same numbers, but for someone who knows no wrong faith stops at 30 and fear at 25 |
| Hidden warnings (`warnings.js`) | believed at fear 40+ (unless a strong follower): feeds plots and the burning | believed only by someone who knows a real wrong |
| The morning's decision (`faith.decide`) | a no at faith 40+ (a roll) made someone `refused` (hostile) | a no without a wrong or fear is "not yet"; they stay as they are |
| Prayers unanswered, offerings refused (`offerings.js`) | −7, −6 faith | the same, but they stop at wary for someone who knows no wrong |
| Fear from signs (`signs.js`) | statues 3–4, wind 1, light 2, crows 8, door mark 8, bolt: no cap | crows, door marks and bolts laid on someone are wrongs (full fear for those who know); others stop at wary |
| Betrayal (`betrayal.js`) | a motive from ambition, fear, warnings known, strength; fallback reason "something in me will not kneel" | needs a wrong known or a grudge, or strong ambition with the power to try; the wrong is their first reason, in words |
| The burning (`uprising.js`) | half the village believing the warnings at fear 40+ | also needs half of them (and two) to know a real wrong |
| Lapsing (`faith.js`) | any fall below 20 (talk could do it) | talk alone never takes a follower below 30 |
| Real wrongs (`REAL_WHY`) | (no such idea) | a gift taken back, harsh words from the stones, a death on its errand, kin taken, hurt in its raid, a body taken or a failed taking, a betrayal: fall as far as they go |

People in trouble now pray for help from home (a sickness in the house, an empty larder, a raid or a
great one near the house): an ask in "Asked of you" and on their card, a notice, their thought. An
answered prayer raises faith by 12, is told about, and is a kindness they know of.

### The numbers (`node scripts/r18_fix2_regard_sim.mjs 20 1`)

A fast village of 17–19 grown people, four followers at the start and the rest at faith 25–45, the
real conversations, faith, warnings, plots and the burning; one hidden warning found on day 4.
Hostile = fear 40+, refused or lapsed, believing a warning, or plotting.

| God | Day | Before: faith | Before: hostile | Before: refused | Before: plotters / burning | Now: faith | Now: hostile | Now: refused | Now: plotters / burning |
|---|---|---|---|---|---|---|---|---|---|
| Kind (heals, blesses, answers prayers) | 10 | 100 | 0 | 0 | 0 / no | 100 | 0 | 0 | 0 / no |
| Kind | 20 | 96 | 0 | 0 | 0 / no | 100 | 0 | 0 | 0 / no |
| Idle (does nothing) | 10 | 69 | 7 | 2 | 0 / no | 88 | 0 | 0 | 0 / no |
| Idle | 20 | 55 | 6 | 0 | 0 / no | 84 | 0 | 0 | 0 / no |
| Cruel (bolts, crows, door marks, gifts taken) | 10 | 11 | 17 of 18 | 6 | 0 / yes | 0 | 17 of 17 | 4 | 0 / yes |
| Cruel | 20 | 4 | 17 of 19 | 6 | 0 / yes | 0 | 18 of 18 | 4 | 0 / yes |

A god that does nothing is no longer drifted into hostility by talk and the warning (7 hostile → 0);
a cruel god is opposed at least as hard as before (everyone hostile, the stones burned), now for what people saw, suffered and were told (each wrong turns those who know of it at once: the tester's finding 2).
In the old code the kind god in this simulation already had nobody hostile (it heals everyone every
day); the author's complaint came from ordinary play, which looks more like the idle row.

## What the tester tried and what I fixed

One tester agent, which did not trust this report, played the built game in Chromium at 1920x1080
and 1280x720 with keys and mouse. No page or console errors, no alert or confirm. It confirmed: the
call button and the decisions (a follower and a believer came; a doubter and a mother with Pip at her
side refused, with the right card line, notice and thought); the walk up (0.5–1 game hour) and the
wait (about 1.5 h), then back to their day; a sleeper hearing it as a dream; a night raid as a reason;
dream words calling someone with no gift; saves keeping calls and dreams; a level-8 follower with
100% lightning going alone against the Lake's Hum and winning with 13 heals; 50% lightning at level 5
"hopeless" against every great one at full health; the god's healing not counted with under 3 touches
or faith 40 (the button's title says they do not trust it yet); the great one's card explaining its
level; the talk log; cards at 1280x720. What it found, each fixed with a test in
`tests/r18_fix2.test.mjs`:

| # | Found | Fix | Test |
|---|---|---|---|
| 1 | Lyra walks into the Mother's ground on day 1 of every game and dies; the death was booked as "it sent Lyra to die" for 11+ people | A death of someone not sent (`dieAlone`, hunt 0) or only on their way is no wrong and costs nobody faith (found by my browser check too); a grown person who wanders in unsent, ungifted and not fighting runs out like a child | `tester 1`, `item 5 (check finding)` |
| 2 | A bolt, crows and a door mark raised the victims' faith (signs add faith when seen) and turned nobody | A wrong turns those who know of it at once (`regard.turn`: −7 faith and +6 fear per weight, the victim fully, kin and witnesses 0.6, those told 0.3), their thought says what it did; a bolt or ominous sign adds no faith to those it wronged | `tester 2` |
| 3 | "In their favour" at odds 1.3 while going alone needs 1.5; friends who came over made the fight look worse | The words follow `ALONE_AT` (in their favour ≥ 1.5); a party is weighed by the leader's own odds plus what the friends add (`partyOdds`), never less | `tester 3` |
| 4 | Rowan (level 5, 50% lightning) against Varek at 10%: healed 23 times by hand and still lost (Varek mended while he walked) | Not changed beyond `ALONE_AT` 1.5; see Still weak (a weak striker's long fight is the model's weakest case) | — |
| 5 | The shown level did not say it is measured with the gift the great one's hide takes worst (the Thundercrown: fire) | The card and the send button say "with 100% fire / lightning, its weak point" | `tester 5` |
| 6 | Someone who would never come named "their work" | A refusal by someone whose will was low anyway names their doubt or fear | `tester 6` |
| 7 | A believer called in a dream walked 5.5 h during a raid without arriving | Not changed: the raid's entry comes after the call's (people hold indoors in a raid); see Still weak | — |

Found by my own browser check (each fixed): the "go alone" bar at 1.2 was too thin (a level-5 with 50%
lightning, sure at 1.38, needed 21 touches with 20 to pay): now 1.5; a hunt death booked for someone
only asked to come along (Lyra, again); the check's own Esc opening the game menu.

## Item 6

### How to play

If the village burns your stones, one follower who loves you (faith 50 or more) is now enough to raise
them again: they start the work, and kin, friends and believers come to help. You can also ask any
follower yourself: open their card and press **Raise my stones** (it shows while your stones are down),
or send them a dream that says "raise my stones". If something stops them (no stone, no wood, a raid,
a great one near the quarry) they stop and think it over, but while they still follow you they come
back to it. You see it as a notice, on their card ("Raising your stones") and in the village view (P).

### What changed

The author: "my people, one person, can't rebuild the shrine". The shrine project needed two followers
at faith 70; with one the stones were never raised. Now one follower at faith 50 starts it (helpers
join for the bond), and the god can ask any follower ("Raise my stones" on the card while shrineless,
or a dream's "raise my stones"). A failure stops them and they think (step 9); while the stones are
down and someone loving follows, the project is proposed again each morning.

`node scripts/r18_fix2_shrine_sim.mjs 3` (exactly one follower, everyone else unaware):

| Case | Seed 1 | Seed 2 | Seed 3 |
|---|---|---|---|
| Unasked, follower at faith 60 | 4 days | 4 days | 4 days |
| Asked ("Raise my stones"), follower at faith 40 | 3 days | 3 days | 4 days |
| Before this round, one follower | never | never | never |

### Checks (item 6, code head `522b0d5a2d03ef8320c402ea0cfd39fa96646891`)

| Check | Result |
|---|---|
| `npm test` | 2197 / 2197 pass (`item 6` in `tests/r18_fix2.test.mjs`: one follower unasked and asked, the dream's words, a child never asked) |
| `npm run build` | ok |
| `node scripts/smoke.mjs` | SMOKE PASSED |
| `node scripts/r18_god_check.mjs --fix2` | PASSED, 38 ok (both sizes), with the three item 6 checks below |
| `node scripts/r18_fix2_shrine_sim.mjs 3` | the day counts above |

Browser look (`--fix2`, both sizes): the card's "Raise
my stones", "Rowan alone will raise the stones", the village view (P); screenshot
`1280x720-110-raise-stones.png` (the notice "Rowan means to build the stones raised again" — it said
"mean" before, fixed — and Rowan's thought "It asked me to raise its stones…").

## The new numbers

- **A lone fighter** (`soloOdds`): time to kill = `KILL_T` × wound ÷ punch; time they last = `ALIVE` ×
  hold × the god's healing (1 + 0.3 × touches); go alone at **1.5**. `KILL_T` (seconds for one whole
  fighting gift from full health): Varek 120, Greyjaw 230, the Mother 190, the Lake's Hum 163, the
  Warden 170, the Stag 160, the Shepherd 228, the Thundercrown 158. `ALIVE` (seconds per point of
  hold): 5.2, 8.3, 3.7, 11.7, 7.4, 11.2, 12.1, 14.7. A fight past 255 s is lost.
- **A share's worth** against a great one: 100% 1, 75% 0.37, 50% 0.13, 25% or less next to nothing
  (measured: 50% lightning did about 0.13 of the damage of 100%).
- **The god's healing** counts with the healing touch unlocked, the lair in reach, might for 3+
  touches, and trust (faith 50+ or healed before).
- **A group** keeps fix round 1's `DANGER` (44–58) and `ODDS_AT` 0.9, with the god's healing as
  1 + 0.3 × touches ÷ group size, and a party never weighs less than the leader's own odds plus what
  the friends add. `GATHER_SECONDS` 40 for friends to come over.
- **Shown levels** (even for one person at that level with 100% of the gift its hide takes worst and
  20 healing touches): Varek 5 (lightning), Greyjaw 4 (fire), the Mother of Slimes 8 (fire), the Lake's
  Hum 2 (lightning), the Bone Warden 4 (lightning), the Hollow Stag 1 (fire), the Iron Shepherd 2
  (lightning), the Thundercrown 2 (fire). The great ones' own health and might are unchanged; by this
  measure the far three (the Stag, the Shepherd, the Thundercrown) are much easier for one person
  healed by the god than their old numbers (9–11, the stranger's) said. That is what the table shows,
  not a change.
- **The call:** a follower comes at a will of 0.95 before holds, a believer 0.68, the curious 0.25;
  holds: a raid 0.6, a great one by the road 0.5, a child to mind 0.45, night, beasts and wounds 0.3,
  work 0.12. Waits 1.5 game hours; a call holds 6.
- **Item 5:** hearsay stops at faith 30 and fear 25 for someone who knows no wrong; a wrong of weight
  1 turns the one it was done to by −7 faith and +6 fear (kin and witnesses 0.6 of that, those told
  0.3); weights: a bolt on a person 3, on a house 2, crows 1, a door mark 1.5, a taking 4, a death on
  its errand 2 (0.5 if it healed them), a gift taken back 1, harsh words 0.5. Up to 3 prayers from
  home a day.

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- `1280x720-102-send-odds.png`: Rowan arrived at the stones ("Rowan has come to the stones and waits
  for your words"), his card with the talk box and his answer, and "Send against…" with levels and
  words ("The Lake's Hum · level 2 · hopeless").
- `1920x1080-103-healing-touch.png`: Rowan alone at Varek's camp, the healing touch cast on him in the
  fight (the notice "A healing touch."); he won.
- `1920x1080-104-fight-over.png` (an early run): found my check's Esc opening the game menu and
  pausing the fight (fixed in the check).
- `1920x1080-105-asks-friends.png`: "Tobias will not face Greyjaw alone. They ask others to come",
  "Tobias asked Rowan, Hess, Wys and Bram to come; they are on their way"; his card's call button
  disabled while he hunts.
- `1280x720-108-talk-log.png`: the talk log with a kind god: Rowan telling Wenna he killed Varek with
  the power from the stones ("Well. That changes things.").
- `1280x720-109-elda-card.png`: Elda after her prayer from home was answered: faith 59, "believes in
  you", her thought "I saw it with my own eyes"; Corran's prayer about the Lake's Hum in "Asked of
  you".
- `1920x1080-100-called.png`, `1920x1080-101-talk-at-stones.png`, `1920x1080-107-prayer-from-home.png`,
  `1920x1080-106-friends-came.png`: the call line, the talk at the stones, the prayer in the HUD, the
  friends arrived and the group's decision.

## IMPACT axes (docs/IMPACT.md §11, row "Fix round 2")

- **1. Builds:** strength counts every gift by what it really does at its share and against each
  great one's hide, with fight experience; a lone fighter's hold and punch; no new power.
- **2. Terrain:** none changed; the road to the stones is read for a great one's ground.
- **3. Places:** the shrine (or the god's seat) is where the called go and wait; the lair's reach
  decides the healing; the vale keeps its coordinates.
- **4. Characters:** anyone grown can be called (a gift for the card, anyone by a dream); stray grown
  people run out of a great one's ground; never a child (no call, no ask, no knowledge of wrongs, no
  plot).
- **5. States:** a call (dream → coming / refused → waiting → done / missed); a hunt's friends on
  their way; trust in the healing (`healedBy`); wrongs and kindnesses and who knows.
- **6. Devices:** "Call to the stones", the call line, the send buttons' levels and words, the great
  one's card, prayers from home in "Asked of you"; computer only, checked at 1920x1080 and 1280x720.
- **7. Time:** a call holds 6 game hours, the wait 1.5; friends have 40 world seconds; prayers from
  home hourly 7–21.
- **8. Claude:** no new call (the call and the odds are the game's rules; the dream's own answer is
  worded as before; talk outcomes Claude may choose are filtered by what the two know).
- **9. Saves:** `calls`, `regard`, `hunts.healedBy`, a hunt's `coming`; older saves load with none;
  children dropped.
- **10. Story:** going alone when the odds say so; friends asked; hate only for a reason; people pray
  for help and love a god that answers.

## Checks

All run on code head `522b0d5a2d03ef8320c402ea0cfd39fa96646891` (item 6 included), except the full browser check, which ran before item 6 (item 6's scenes are in the `--fix2` run).

| Check | Result |
|---|---|
| `npm test` | **2197 / 2197 pass** (this round: `tests/r18_fix2.test.mjs`, 34; older tests that relied on talk or warnings alone turning people now set up a real wrong, as the new rule asks) |
| `npm run build` | ok (`dist/index.html` 5522 KB) |
| `node scripts/smoke.mjs` | **SMOKE PASSED** |
| `node scripts/r18_god_check.mjs --fix2` (1920x1080 and 1280x720, keys and mouse) | **PASSED, 38 ok**: call Rowan from his card (mouse), he walks to the stones and waits, he answers there; the send list shows levels and words; Rowan (level 5, 50% lightning) goes alone against Varek at 10%, healed with the healing touch (X, then a click) and wins; Tobias (level 1) asks friends, they come over, the group decides; a prayer from home shows, is answered with the healing touch, faith rises; a kind god: nobody refused, plotting or believing the warnings; the talk log (L); a card; item 6: "Raise my stones" with one follower and the project in P |
| `node scripts/r18_god_check.mjs` (every step) | **325 ok, 1 failed** on the run before the last commit: the failure was the check's own Space key unpausing the game before the healing click (fixed in the check; the `--fix2` run above passes) |
| `node scripts/r18_fix1_fights.mjs --fix2 2` | the table above |
| `node scripts/r18_fix2_regard_sim.mjs 20 1` | the item 5 table above |
| Tester agent (one; did not trust this report) | 7 findings: 5 fixed, each with a test; 2 under Still weak |

## Final head

Code head (all checks above): `522b0d5a2d03ef8320c402ea0cfd39fa96646891`. The final head is the commit
that adds this report's last version; its full sha is in `reports/r18_fix2.done`, with "green".

## Still weak

- The lone-fighter model is weakest for a weak striker in a long fight. The tester healed Rowan (level 5, 50% lightning) 23 times against Varek at 10% and he still lost; Varek had mended while he walked there. My own runs of the same fight won (headless 2/2 at 15% health, and the browser check). The odds are taken when they are sent, and the great one mends on the way.
- Shown levels are measured with the gift the great one's hide takes worst (fire for Greyjaw, the Mother, the Stag and the Thundercrown). With another gift a person at that level can be far from even; the card says which gift. The far three come out much easier for one person healed by the god than their old (the stranger's) levels said. Their health and might are unchanged.
- Groups with the god's healing were not measured (the table is one follower at a time); for a group the healing is the measured lone rule shared out.
- Fight cells are 2 runs each; the village simulation is one seed for each god.
- A believer called during a raid can be held indoors by the raid for hours ("coming" but not arriving; the tester saw 5.5 h).
- Lyra still walks into the Mother's ground on day 1. She now runs out of it, unsent and ungifted, and her death there would no longer be blamed on the god. Why she goes there was not traced.
- Item 5's "a promise broken" and "a sacrifice taken" are not wrongs yet: the game has no promise or sacrifice to keep or take.
- No tester round was run after the final fixes (the tester's findings were fixed and tested afterwards).
