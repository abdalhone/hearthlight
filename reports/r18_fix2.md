# Round 18, fix round 2: the call to the stones, sizing up a great one, and hate only for a reason

Branch `r18/god-fix2`, from `main` (`b86409d`). Not pushed to `main` or `integration`, and no pull
request: the coordinating session checks it and moves it. DESIGN §55 is the contract (it overrides
§51.4 where they differ). Tests: `tests/r18_fix2.test.mjs` (21).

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
| Idle (does nothing) | 10 | 69 | 7 | 2 | 0 / no | 75 | 0 | 0 | 0 / no |
| Idle | 20 | 55 | 6 | 0 | 0 / no | 64 | 0 | 0 | 0 / no |
| Cruel (bolts, crows, door marks, gifts taken) | 10 | 11 | 17 | 6 | 0 / yes | 10 | 17 | 1 | 0 / yes |
| Cruel | 20 | 4 | 17 | 6 | 0 / yes | 3 | 17 | 1 | 0 / yes |

A god that does nothing is no longer drifted into hostility by talk and the warning (7 hostile → 0);
a cruel god is opposed as before (the stones burned in both), now for what people saw and were told.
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
