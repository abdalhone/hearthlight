# Round 18, step 7: houses and families

Branch `r18/god-7`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

This is the first of the four "living village" steps the god game stands on: homes and
households, families, and the bonds between people.

## How to play step 7

- **Click a house.** Every grown person in Hearthvale lives under a family flame, in a real
  house, and so does every child. Click any house in the vale to see its household card:
  - **Who lives there**, and what each is to the house: head of the house, spouse, child, "under
    Elda's flame" (Pip), a dependant (the old and the sick), a grown child, or "keeps their own
    flame here" (Hess, under Sabeth's roof). Click a name for their card.
  - **How they are getting by:** comfortable, getting by, struggling or desperate.
  - **Purse and larder:** their coin, days of food, days of firewood, the state of the roof, and
    what they keep (the family candle, Davin's knife, the anvil).
  - **Needs** this week, **Family threads** (a quarrel, a match, a debt, a secret, a grief),
    **Lately** (the last things that happened to them), and a small drawing of **their bonds**.
  - The dye-vats cottage holds two flames, Sabeth's and Hess's. The Wayhouse is empty. A house
    whose people are all gone says so, and says where the children went.
- **A person's card** now shows their household (click it to open the house) and up to six
  bonds: kin, love, friends, rivals, enemies, debts. Each has a warmth bar and the trust number.
- **B** opens the whole village's bonds: everyone in a ring, families side by side.
  - A line for each pair that matters; thicker is stronger, dashed is cold.
  - Click a name for their card. Esc or ✕ closes it.
  - **V** is still "Hearthvale today".
- **Every morning a house lives a day by the rules** (no Claude):
  - it eats and burns its firewood;
  - its work brings in a little coin;
  - it buys food for the week and firewood, and mends the roof when it can.
  - A house that slides to struggling or desperate is news. One that stays desperate sends someone
    up to the stones to ask.
- **Families feel things together:**
  - **Give someone power** and their family is proud of them, or afraid of what gave it. A house
    can split over it.
  - **A death** grieves the house and everyone who loved them, and the flame passes on: Hobb's
    to Wenna, say. A child left with no grown kin is taken in by whoever loves them best (never
    Lyra). Their grief, and what the house had, go with them.
  - **Following you while their kin fear you** divides a family.
  - **A sick child** sends a parent up to the stones in the morning to ask for healing. A healing
    touch within your reach breaks the fever; left alone, it passes. It is never fatal.
- **Family threads turn.** Quarrels heat in hard times and cool with warmth. A quarrel flares
  (harsh words, cold silence, or someone reaching out) and later mends. A match turns to
  courting, then joining flames: Hess and Sabeth become one household. A debt is paid down from
  the purse, or called in. A secret comes out, or is confessed. A grief eases. You hear of each
  one (a notice, the log under H, the house's "Lately").
- **Bonds steer what people do in the earlier steps:**
  - whom they tell a warning (not someone they have fallen out with);
  - who goes with them on a hunt (a friend, never an enemy);
  - who stands with a betrayer;
  - who goes after someone who threw you out;
  - who grieves;
  - who notices that someone they love is not themselves.
- **Children** are never harmed, empowered, sacrificed or taken by any of it.

## What the tester tried and what I fixed

One tester subagent did not trust my report and played for about 12 sessions. It used keys and
mouse at 1920x1080 and 1280x720 (deviceScaleFactor 1). Test hooks stood in only for time, deaths
and forcing threads. It:
- clicked all 15 houses at both sizes;
- spammed B, Esc, V and H;
- ran three weeks of mornings;
- killed heads of houses and parents;
- made a child sick and healed him;
- gave gifts;
- joined flames;
- saved and reloaded mid-thread;
- stripped the households from a save.

It saw no page errors and no console errors. It found 13 things; each is fixed with a test in
`tests/r18_god_step7.test.mjs` ("tester N").

| # | Finding | Fix |
|---|---|---|
| 1 | Turning points repeated: "Garrick will wait" every 5 days; a second flare without a mend | A quarrel flares again only after it has mended; a creditor who waited once presses or forgives |
| 2 | The village went slowly broke with nothing happening (Reed desperate by day 19, Pike struggling every day); "Food for the week" was a need on every card; rich Thornbury fell to "getting by" on a rounding | Incomes set against what each house really eats; buy a week and a day; food is a need under 5 days; tested over 21 mornings |
| 3 | "The the chapel house" | `houseTitle`: "The chapel" |
| 4 | The Wayhouse card said "Your Cottage" (the stranger's name) twice | "The Wayhouse · empty" |
| 5 | The Pike house: Wys "head of the house" and Nan "the head of the house"; five people ate as 2.8; Bryn (in Saltmere) ate at the Holloways | Nan is the head (`headKin`); Wys is a grown child; background eaters counted (`kinEat`); Bryn moved to the note |
| 6 | Wys's death: "The house is quiet" though his mother, sisters and captain live; his pay kept coming | Background kin and a teacher/apprentice grieve; an emptied flame earns only what its background kin can (40%) |
| 7 | An emptied house still showed a badge, needs and a grief; the orphan's grief stayed on the old card; nothing was inherited; the old house never said where the child went | `isEmpty` ("Nobody lives under … now"); threads move with the child; the purse, larder and things go with them; a line on the old house |
| 8 | "Pip's fever broke the hour the stones were asked" when nobody had asked; Elda still went up | The words follow what happened; the trip is called off. The touch still needs the god's reach (stated on the card) |
| 9 | An old save announced old deaths as news, with fresh grief | The dead of an old save are placed quietly (day 0, no news, no grief); orphans are still taken in |
| 10 | An open network kept a dead man; his card listed his bonds | The network redraws on a death; the dead have no household or bonds on their card |
| 11 | "under their flame" for Pip; "desperate: food for the week (2 days in)"; a found-out secret became a quarrel with the same words, near flaring; Hess missing from the Coll drawing; "lodger" never shown | "under Elda's flame"; "desperate: food running out and no coin"; "what Tansy kept from him" at 45; everyone under the roof drawn; lodger shown |
| 12 | The house card rebuilt when someone fell asleep (links replaced under the mouse) | Sleep is no longer part of the card's key |
| 13 | Long house cards at 1280x720; the "Village bonds" button below the fold | The button sits under the title; the drawing is shorter (the rest scrolls) |

Fixed before the tester, from my own screenshots and runs:
- V was already "Hearthvale today", so the network moved to B.
- The first morning of a new game was skipped.
- A mended quarrel showed as "quiet".
- The card's lists had tall rows, and debts and rivals were crowded out of a person's bonds by
  mild friends.
- Subtitles were capitalised ("Their Own").
- The network sat under the toasts at 720.
- A crush counted as a partner for noticing a taken body (it broke a step 6 test).

## Checks

| Check | Result |
|---|---|
| `npm test` | **2036/2036** (2008 after step 6, + 28 in the new `tests/r18_god_step7.test.mjs`) |
| `tests/r18_god_step7.test.mjs` (new) | 28/28 |
| `npm run build` | ok, `dist/index.html` 5152 KB |
| `node scripts/smoke.mjs` | PASSED |
| `node scripts/r18_god_check.mjs` | **PASSED**, 170 checks at 1920x1080 and 1280x720 (steps 1–6, + 11 step 7 checks at each size) |

The new test file covers:
- **Households:**
  - every grown person and every child in one household in a real house;
  - roles;
  - two flames under one roof;
  - background kin;
  - the empty Wayhouse;
  - a new villager placed.
- **The purse and larder:** buying, going short, desperate sends the head up, the seams.
- **The view:** the household card and the person card sections.
- **Threads, offline:**
  - a quarrel flaring in hard times and mending;
  - a match: courting, then joining flames (households merge);
  - a debt paid, called in and paid off;
  - a secret out;
  - a grief eased.
- **A stand-in Claude:**
  - a choice at a turning point, counted in the minds' budget;
  - an off-list answer never obeyed;
  - no budget means offline;
  - saved while waiting, decided offline on load.
- **Bonds from events:** a gift (pride; fear divides), a death (grief, the flame passes, an
  orphan taken in, never twice), a follower's choice dividing a family, a hunt won together.
- **A child's illness:** a parent to the stones, the ask, a healing touch, never fatal.
- **Bonds steering:**
  - who is told a warning (a falling-out stops it; a new friend is told);
  - who comes on a hunt;
  - who stands with a betrayer;
  - who notices a taken body.
- **Saves:** round trip, nothing grows over two loads, one household each, step 1–6 saves get
  households.
- **Lyra:** under her parents' flame, in no thread, never takes an orphan, her side of a bond
  untouched.
- **The tester's 13 findings.**

The browser checks for step 7 (each at both sizes, keys and mouse):
- every person in exactly one household;
- **clicking the Reed farmhouse** opens its card, with its bonds drawn;
- clicking Tobias shows his household and bonds;
- the household link goes back;
- **B** shows the network (19 names, 60+ lines, on screen);
- a name opens its card;
- Esc closes the network before the card;
- **a family moment**: a hook sets a hard week and a hot quarrel; time at x4 brings the morning;
  the Ashbys' quarrel flares, and their card shows it and "Desperate";
- **a sick child**: Pip's card says so, and Elda is bound for the stones.

## Numbers

- **A morning:** grown eat 1, frail 0.8, a child 0.6, background kin as listed. Firewood 1 a day
  (1.5 in rain or snow); the roof wears 0.6 (2 in a storm). Food costs 1 a day each, firewood 1
  a day; a roof mend costs 18 for +30 when under 55.
- **Incomes a day** (a seam for step 8):

  | House | Income |
  |---|---|
  | Thornbury | 7 |
  | Hale | 6 |
  | Pike | 5.2 |
  | Ironhand, Ashby | 5 |
  | Ambrel, Tolley | 4.5 |
  | Holloway | 4 |
  | Vale, Fennick, Coll, Morrow, Reed | 3 |
  | the chapel, Dell | 2.5 |

- **Standing:**

  | Standing | When |
  |---|---|
  | desperate | food under 1.5 days, or no coin and under 3 days |
  | struggling | food under 4 days, firewood under 2, the roof under 35, or coin under 6 |
  | comfortable | 5+ days of food, 40+ coin, the roof 65+, firewood 5+ |

  Two desperate mornings send the head up.
- **Threads:**
  - a quarrel flares at 70 and mends at 25;
  - a match courts at 50 and is spoken for at 100;
  - a debt is paid 2 a day when the purse holds 12, and called in after 5 days;
  - a secret comes out at 100;
  - a grief eases at 20 (a death's grief starts at 85, 60% for friends).
  - Hard times heat a quarrel: desperate +6 a day, struggling +3.
- **Illness:** 3% a morning for a child or a frail elder, one sick per house, 3–5 days.
- **Bond changes:**

  | What happened | Change |
  |---|---|
  | A gift | kin +5 warmth (proud) or -4 (afraid) |
  | Divided | -5 warmth and a quarrel +22 |
  | Fought a great one together | +8 warmth, +8 trust |
  | Ran from the fight | -6 warmth, -10 trust |
  | A warning shared | +3 trust |
  | Flare | harsh words -10 warmth; silence -8 trust; reaching out -25 heat |
  | Mend | +8 warmth, +5 trust |

- **Steering:**
  - a hunt companion +0.45 x warmth toward the hunter;
  - a betrayer's ally +0.35 x warmth, +0.2 a confidant;
  - going against a cast-out -0.3 x warmth (+0.25 x coldness);
  - noticing: a partner at the kin weight, a confidant either way at the trust weight, a dear
    friend at 0.75 of it.
- **Steady state:** over 21 quiet mornings no house goes desperate and Thornbury stays
  comfortable. The Reeds and the Pikes run thin, as the lore says.
- **Claude:** one call per turning point (a bounded choice and the words) through the minds'
  budget (6 a minute, shared), at most 3 in flight. A gift's kin thought and a sick child's
  parent go through `minds.think`.
- **Build:** 5152 KB (+64 KB since step 6).

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- `1280x720-50-house-card`:
  - The Reed house: "Reed Farmhouse · their own", Village bonds, Getting by, Who lives here
    (Tobias, head; Tansy, child), purse 9, food 5 days, "leaking", Needs: Repairs, the debt and the
    secret.
  - The first run had "Their Own", tall rows and the button below the fold (fixed).
- `1920x1080-51-person-bonds` and `1280x720-51-person-bonds`:
  - Tobias: "The Reed house · head of the house · getting by"; bonds Tansy (child), Garrick
    (owes), Elda, Corran, Mira, Lyra.
  - The first run left Garrick out (fixed).
- `1920x1080-52-network` and `1280x720-52-network`:
  - the ring, with families together;
  - Hess–Sabeth and Corran–Wenna in pink;
  - Hess–Rowan and Alder–Tilly dashed;
  - the Tobias–Garrick debt in violet.
  - At 720 it first sat under the toasts (moved).
- `1280x720-53-family-moment`: the Ashby house Desperate, "The Ashby house is desperate…" toast,
  the flared quarrel.
- `1920x1080-54-sick-child`:
  - Pip: "The Thornbury house · under Elda's flame · comfortable";
  - "Sick in bed. A healing touch would mend them, if your reach covers their home";
  - Elda (parent) at the top of his bonds.

## IMPACT axes (docs/IMPACT.md §11, the new "Step 7" row)

- **1. Builds:**
  - no player build; a house's purse, larder, firewood and roof are its own;
  - gifts touch kin (pride or dread); nothing changes a fight's numbers.
- **2. Terrain:** nothing new on the ground. A child taken in, and two who joined flames, sleep at
  the new house (`households.entryFor`, in `npc.currentEntry`).
- **3. Places:**
  - every household lives in an existing vale house (a location id; no tile changed, the vale
    keeps its coordinates);
  - two flames share the dye-vats;
  - the Wayhouse is empty.
- **4. Characters:**
  - every grown person and every child is in exactly one household; a new villager is placed;
  - background kin are named, never entities;
  - children are never harmed (illness is never fatal; an orphan is taken in);
  - Lyra is with the Ambrels, in no thread, never takes an orphan, and her side of a bond is her
    mind's.
- **5. States:**
  - standing (comfortable, getting by, struggling, desperate, empty);
  - sick, grieving;
  - the stages of each thread.
- **6. Devices:**
  - the household card on a house click, the person card's Household and Bonds;
  - B for the network (✕, Esc);
  - checked at 1920x1080 and 1280x720 with keys and mouse; computer only.
- **7. Time:**
  - a morning (from 6:00) runs the houses and threads, at the god's pace, and also while the god
    lives in a body;
  - illness 3–5 days; a debt is called in after 5 days.
- **8. Claude:**
  - one call per turning point and per big family moment, budgeted;
  - offline rules always first, and the game applies the outcome;
  - a stand-in Claude is tested.
- **9. Saves:**
  - `households` (houses, the sick, moments, threads and their pending calls);
  - the village saves its own bonds;
  - step 1–6 saves are seeded and placed, their dead placed quietly.
- **10. Story:**
  - bonds now steer step 4 (hunt companions), step 5 (who is told, who stands with a betrayer) and
    step 6 (who goes against a cast-out, who notices);
  - steps 8–10 have seams: `deposit`, `spend`, `stock`, `draw`, `needs`, `income`, the households
    for new flames, `confidants` and `bondsOf`.

DESIGN §49 (new), LORE §5 ("Under one roof") and §14 ("Families"), IMPACT §11, and How to play
("Houses and families", and B in the god's controls) are in step.

## Final head

`22ff3311b0df515841d3c13a1cf96c454bf4ea79` holds all of step 7. The commits after it only write this report and the done marker.

## Still weak

- **The economy is a placeholder.** Incomes are a number a day, not work; step 8 replaces them
  through the seams. Prices are fixed, nothing is sold between houses, and the background flames
  only eat and earn.
- **The healing touch** that answers a sick child needs the god's reach, which covers the village
  only from level 3; at level 2 a parent's ask can go unanswered.
- **Joining flames:**
  - it merges households and moves the sleeping place, but no wedding is shown;
  - Mira and Rowan's match can reach "spoken for" in a few weeks of play;
  - a household that moves keeps its old house's flame name.
- **The network** draws a ring, not clusters, and with 19 people it is dense. It shows the
  village's grown people and children, not the background folk.
- **Grief** shows only as threads, words and income. The bereaved do not change their days
  (mourning walks are the murder system's).
- **Old flakes** (none in step 7's code):
  - step 3's "candles at the stones" (about 1 run in 5);
  - step 4's "a raid never comes for someone under a roof", which failed once in a full god run
    and passed 3 of 3 alone (a random raid spot).
- The commit lines carry the session link from the step's brief, as asked.
