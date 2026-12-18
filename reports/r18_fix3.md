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
- **Everyone's work is visible.** Gatherers and makers work with their hands at their place. The
  watch, the Reeve, the chapel keeper and the shopkeeper walk their rounds.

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
| Corran Dell | fisherman (fish sold) | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | none |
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

Nobody was idle on any day. The builders' zeros from day 5 are because the shed was finished on day 4
and nothing else was waiting to be built. In the browser (`probe`, 8:36 to 11:09 at x4, 80 samples
each), every gatherer and maker was in the work pose 36 to 54 times, and the watch, the Reeve, the
chapel keeper and Garrick walked 770 to 1060 px on their rounds. Hess hunted (moving 827 px).
