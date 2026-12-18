# Round 18, fix round 3: no child from one person, children drawn as children, the woodcutter cuts trees

Branch `r18/god-fix3`, from `main` (`8018e1d`). Not pushed to `main` or `integration`, and no pull
request: the coordinating session checks it and moves it. DESIGN §56 is the contract. Tests:
`tests/r18_fix3.test.mjs`.

The author, playing Version 29: *"There is a guy that literally made a child by himself. No idea how
that works. And also, children do not look like children. And also, there's a guy who should cut
trees, but he's literally going to the same place each day and just sitting there."*

## How to play

- **Nell Tolley lives in the village now.** She is Oswin the woodcutter's wife. Before, she was only
  a line on the Tolley house card, so when they had a baby it looked as if Oswin had it alone. Now
  she walks the map like everyone else. She spins at her door on Weavers' Row, sells yarn at the
  market in the morning and talks at the well in the afternoon. Click her for her card.
- **A baby always has two parents you can see.** Only two people on the map can have a child. The
  mother's card says "With child: due in N days", and the father's card says it too. When the baby
  comes, its card says "Born on day N to Nell and Oswin", each parent's card says "Father of Alric
  (with Nell)", and the village view (P) tags the baby "born to Nell and Oswin".
- **A foundling says so.** When Hess and Sabeth take in a child, the child's card says "A
  foundling, not born here: came up the road from Saltmere with the carter and was taken in by Hess
  and Sabeth". A newcomer's child says "came up the road from Brindlecombe with his mother".
- **Children look like children.** A baby is a small swaddled bundle. It sleeps in a little hooded
  cradle, and is awake in a parent's arms at the midday feed and in the evening. A small child
  (2 to 4) is about half a grown person's height. A child (5 to 12) is smaller and slighter. A youth
  (13 to 15, like Tansy) is nearly grown. They grow with the calendar. Small children walk a little
  slower. Speech bubbles, name tags, the hover ring and clicking follow their size: click on the
  little body.
- **The woodcutter cuts real trees.** Follow Oswin (click him, then F). Each morning he walks to the
  nearest stand that still has trees: the near coppice first, then the far coppice out in the hem,
  then the near wilds past the wood's north edge. He stands at a tree, swings his axe, and fells it,
  about three trees a day. Each one leaves a stump, which grows back in four days. If every stand is
  cut out, he stops and thinks (find out why, bring something else to sell, wait, or ask you), and
  his card says why ("no trees left standing at the near coppice (6 stumps, growing back)").
- **Kit is there too.** Nell and Oswin's boy, four years old, plays at home under the Tolley roof.
- **Everyone's work is visible.** Gatherers and makers work with their hands at their place. The
  watch, the Reeve, the chapel keeper and the shopkeeper walk their rounds. When a worker's day is
  done, or stopped for a reason, they go home; they never stand at an empty workplace.
- **A raid or a call for help** keeps the woodcutter from the trees: no tree falls while he is away,
  and he brings home only what he cut.

## What was wrong, and what changed

1. **One parent.** `births.couples()` paired a man the game showed with a background wife
   (`bg:Nell`), so the player saw Oswin have a baby alone. Now `src/god/spouses.js` brings every
   background spouse of a shown person into the village as a real villager (Nell is the only one; the
   Holloways are a background flame with no shown person). Couples are only shown people, and
   `conceive` refuses otherwise. Old saves are repaired (`births.repair`): Nell's pregnancy and
   couple move to the real Nell, and a one-parent baby gets that parent's spouse, or becomes a
   foundling taken in by the household if there is none.
2. **Children's size.** Every person's sprite was the same height whatever their age (a newborn used
   a 'tiny' build nearly as tall as its mother). `src/art/body_size.js` now scales the sprite by
   age, counting the build's own height, and draws a baby as a bundle. The cradle was a bed-sized cot
   (step-9 "still weak"); it is now a one-tile cradle with its own sprite. While looking I also found
   that Oswin's bed sprite (`prop:bed:guest`) never existed, so his bed was invisible. It is a
   painted quilt now.
3. **The woodcutter.** The stand was only a number. Every day he walked to one tile at the near
   coppice and, with no work tool on his sprite, the villager AI only "tended": stood and looked
   about. Now the stands are the real trees on the map (`src/god/stands.js`), he swings an axe and
   fells them, stumps grow back, and he moves on to farther stands. In the rules the chain never got
   stuck: he sold wood every day. The bug was what the map showed.
   A browser probe of every worker during work hours then found the beekeeper, the watch, the Reeve
   and the chapel keeper standing still for three hours. Their work entries now say "work with your
   hands" or "walk your round".

## The workers over 10 days

`node scripts/r18_fix3_work_sim.mjs 10 1 --md`: a fresh village with its real trees, the god doing
nothing, and a shed proposed for the Reeds on day 1 so the builders are measured too. Each cell is
the day's work: trees felled for the woodcutter (and where), goods sold, hours on duty or at the
shop, and building-stage progress for the builders ("built" is Tobias building the shed instead of
farming).

| Worker | Trade | Day 2 | Day 3 | Day 4 | Day 5 | Day 6 | Day 7 | Day 8 | Day 9 | Day 10 | Day 11 | Idle days (why) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builders (step 9) | building (stages of building done) | 2.78 | 1.33 | 0.89 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | none |
| Oswin Tolley | woodcutter (trees felled) | 3 (near coppice) | 3 (near coppice) | 3 (far coppice, out in the hem) | 3 (far coppice, out in the hem) | 3 (near coppice) | 3 (near coppice) | 3 (far coppice, out in the hem) | 3 (far coppice, out in the hem) | 3 (near coppice) | 3 (near coppice) | none |
| Tobias Reed | farmer (building) | built | built | built | 5 | 5 | 5 | 5 | 5 | 5 | 5 | none |
| Corran Dell | fisherman (fish sold) | 4 | 4 | idle | idle | idle | idle | idle | idle | 5.6 | 4 | day 4: sick; day 5: sick; day 6: sick; day 7: sick; day 8: sick; day 9: sick |
| Hess Morrow | hunter (food sold) | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | none |
| Wenna Ambrel | beekeeper (food sold) | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | none |
| Mira Fennick | herbalist (herbs sold) | 2.4 | 2.4 | 2.4 | 2.4 | 2.4 | 2.4 | 2.4 | 2.4 | 2.4 | 2.4 | none |
| Bram Ironhand | smith (tools sold) | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | none |
| Tilly Ashby | smith’s apprentice (tools sold) | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | 0.3 | none |
| Hobb Ambrel | chandler (candles sold) | 2.5 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | none |
| Sabeth Coll | dyer (cloth sold) | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | 0.8 | none |
| Elda Thornbury | innkeeper (ale and meals sold) | 12 | 12 | 12 | 12 | 12 | 12 | 12 | 12 | 12 | 12 | none |
| Garrick "Gale" Hale | merchant (hours keeping the shop) | 6.5 | 6.5 | 6.5 | 6.5 | 6.5 | 6.5 | 6.5 | 6.5 | 6.5 | 6.5 | none |
| Captain Rowan Vale | captain of the watch (hours on duty) | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | none |
| Wys Pike | watchman (hours on duty) | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | none |
| Alder Ashby | Reeve (hours on duty) | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | none |
| Sister Aveline | keeper of the chapel (hours on duty) | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | 5.5 | none |

Idle days: only Corran, sick in bed on days 4–9 (the households' sickness, a real reason; the test
allows only such reasons off the chain: sick, away, hunting, resting, an errand). The builders'
zeros from day 5 are because the shed was finished on day 4 and nothing else waited to be built.

In the browser (a probe from 8:36 to 11:09 at x4, 80 samples each), every gatherer and maker was in
the work pose 36 to 54 times, and the watch, the Reeve, the chapel keeper and Garrick walked 770 to
1060 px on their rounds (before the fix, Wenna, Rowan, Wys, Alder and Aveline stood still 80 of 80
times). Hess hunted, moving 827 px.

## What the tester tried and what I fixed

One tester subagent that did not trust this report played the built game in Chromium at 1920x1080
and 1280x720 (deviceScaleFactor 1, keys and mouse). It was cut off once by a usage limit, then
resumed and finished. It saw no page errors, no console errors and no dialogs.

What it confirmed works:
- Only two couples exist (Nell and Oswin; Hess and Sabeth, who can only take a child in), and all
  four are people on the map.
- Nell's card, bed and household; the pregnancy on both cards; the baby's card, both parents' cards
  and P all name both parents; the foundling's card says who took them in and from where.
- Saves made mid-pregnancy, after a birth, and with stumps in the woods all come back correctly.
- Growth through the stages on time.
- Clicking small people, the hover ring and bubbles on children.
- On normal days the woodcutter fells about three trees and moves to the far coppice when the near
  one is cut out; he was never idle from 8 to 12 over three days followed with F.
- Every panel closes.

What it found, each fixed with a test in `tests/r18_fix3.test.mjs` ("tester N"):

| # | Found | Fix |
|---|---|---|
| 1 | With every stand cut out, Oswin's day stopped, then his old fixed schedule sent him back to swing his axe at nothing on the path until 15:00 (the author's complaint, back by another road) | A day done or stopped sends a worker home (`economy.entryFor`) |
| 2 | The card named only the near coppice when every stand was cut out | `noTreesWords`: "…and the far coppice is cut out too, and the near wilds … is cut out too" (or shut by the pack or a raid) |
| 3 | A child grown past babyhood was still "held": the mother kept drawing a swaddle beside the toddler | `births.carry` clears the hold for anyone past babyhood; the carrier draws only a baby |
| 4 | A seated parent's baby covered her face | Seated: in the lap, below the face |
| 5 | The Tolley cradle looked stacked under the barrel | A cradle prefers a tile with nothing standing above it. The Tolley house (3×3, two beds) has no other free tile, so there it stays (see Still weak) |
| 6 | After a time skip, a two- or five-year-old was still drawn sitting in the cradle | Same fix as 3 (`_laidIn` cleared) |
| 7 | A foundling of seven got a baby's cradle | A cradle only for a baby |
| 8 | A one-year-old foundling's card said "in someone's arms" while it lay alone (both keepers at work) | "awake in the cradle" when nobody holds it |
| 9 | Old-save repair made two women a baby's birth parents | Only a man and a woman; otherwise a foundling taken in by both |
| 10 | Kit, "their boy", was talked of all day and never seen: an invisible child in the house | Kit walks the map, a child of four (`spouses.KIN_CHILDREN`) |
| 11 | P showed double brackets; the foundling took Sabeth's surname though under Hess's flame | ", from Saltmere"; a foundling takes the name of the flame they come under |

My own browser check then caught one more: on two of six followed days a raid or a call for help
kept Oswin away, yet the step's end still felled his trees. Now no tree falls without him, and he
carries only what he cut (test "a raid or a call for help keeps him from the trees").

Not changed (in Still weak): Nell walking north with the baby during her market hour; Hess and Wys
downed one morning by another system.

## Checks

| Check | Result |
|---|---|
| `npm test` | **2222 passed, 0 failed** |
| `node --test tests/r18_fix3.test.mjs` | 25 passed (item 1: 8, item 2: 4, item 3: 6, the tester's findings: 7) |
| `npm run build` | built |
| `node scripts/smoke.mjs` | **SMOKE PASSED** |
| `node scripts/r18_god_check.mjs --fix3` (1920x1080 and 1280x720, keys and mouse) | **PASSED** (21 checks at each size) |
| `node scripts/r18_god_check.mjs` (every step) | Passed except 6 fix-round-2 checks at 1280x720 on one run (a healed fight against Varek lost, a hunt party, raising the stones). `--fix2` alone then **PASSED** at both sizes: a fight decided by chance, untouched by this round |
| `node scripts/r18_fix3_work_sim.mjs 10 1` | every worker worked every day except Corran, sick days 4–9 |

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`, not committed)

- `1920x1080-119b-newborn-crop.png`: Nell seated at home at midday with the swaddled baby in her lap,
  Kit (four) small in front, the pale blue cradle under the barrel.
- `1920x1080-120-couple-and-newborn.png`: the Tolley house at dusk, the two beds (Oswin's bed was
  invisible before this round), Nell holding the baby.
- `1280x720-122-cradle-night.png`: the cradle at night.
- `1280x720-123-children-day-z4.png` (also z2, z3): Pip about half Elda's height, Tansy nearly grown.
- `1920x1080-124-children-night-z3.png`: the children by night.
- `1920x1080-125-woodcutter-day2.png`: Oswin at the far coppice saying "Down she goes.", stumps
  behind, his card "Father of Alric (with Nell)", "cutting wood at the far coppice".
- My own probes in the scratchpad: the square line-up at zoom 4; the house in the evening; the
  baby in arms before the swaddle was cream (hard to see; why it is cream now).

## IMPACT axes

- **Player builds:** none; strength fells more whole trees, at most what stands.
- **Terrain and floors:** the real trees are the woodcutter's stands. A felled tree is a stump that
  grows back in 4 days, never under anyone's feet, with no logs left on the ground. The cradle takes
  one free floor tile.
- **Places:** no tile moved. A new work place, `wild_stand` (tile 61,−4, beyond the bell-reach; a
  raid or Greyjaw's pack closes it). Nell's bed is on the Tolley house's free floor.
- **Characters:** the new value is background spouses and children brought in (Nell, Kit). I
  taught every system in its row: households, births, kin, faith and talk (through `god.people`),
  cards, P, saves; minors by age. Every person is drawn by life stage. See the two new rows in
  IMPACT §4.
- **States:** a baby held, laid in the cradle, or asleep in it; stumps growing back; a worker gone
  home when the day ends; a woodcutter kept from the trees.
- **Devices:** computer only. Clicks prefer the body under the cursor; the ring and bubbles sit at a
  child's height; checked at 1920x1080 and 1280x720.
- **Day/night and weather:** sizes follow the calendar; a baby is awake 12–13.5 and 18.5–20.5;
  trees regrow by the day; checked by day and at night. Rain still stops outdoor work, as in step 8.
- **Claude online/offline:** no new call. The woodcutter's failure uses step 8's call and schema,
  with only possible options.
- **Saves and permadeath:** `economy.felled` is saved. An old save is repaired: `bg:Nell` becomes
  Nell, a one-parent baby gets its other parent or becomes a foundling, an old cot becomes a cradle,
  and Oswin's never-painted bed sprite is replaced. A dead Nell or Kit stays dead (body restored).
- **Story branches:** LORE §5–6 say who Nell and Kit are, how a baby sleeps, and how the coppice is
  cut and grows back. DESIGN §56 is the contract; How to play is updated.

## Final head

Code head (all checks above): `b67e169750497dca90554d5ff60f00038d618b98`. The final head is the commit
that adds this report's last version; its full sha is in `reports/r18_fix3.done`, with "green".

## Still weak

- **The Tolley cradle** stands just below the barrel: that 3×3 house, with two beds, has no other free
  tile, and objects are never moved. It reads as a pale blue cradle in daylight, less clearly at night.
- **A baby alone at home**: when both keepers work (Hess and Sabeth), a one-year-old foundling lies
  awake in the cradle with nobody there. Nobody stays home to mind it; a real village would send a
  neighbour.
- **Nell's market hour** with the baby: she sometimes takes a long way round through the edge of
  Whisperwood (the villager pathing, not this round's code).
- **Old Tolley the thatcher** is still a background kin line (a grown man, not a spouse or a child).
  The Holloways remain a background flame.
- **Sizes are a little smaller than life** on purpose (a child of 9 at 0.57 of a grown height), so
  children read as children from the god's height.
- **The woodcutter's three trees a day** is enough for the stands to cycle (near, far, near…). With a
  gift of strength he may cut a stand out faster than it grows back and need the near wilds.
- **The full god check** had a chance-decided fix-round-2 fight fail once at 1280x720; it passed when
  re-run.
