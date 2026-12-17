# Round 18, step 9: births, building and the village growing

Branch `r18/god-9`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

This is the third of the "living village" steps. The author: *"I think about the village: it
should be able to expand and build stuff, and also give birth."* A villager's day still runs by
the game's rules. Claude is only the mind at the real decisions: whether to have a child, a
baby's name, and what to do when a building stops.

## How to play

- **Press P for the village.** "Hearthvale, as it grows" shows:
  - how many people live here (children, babies, and the background folk), the households, and
    the family flames on the chapel altar (the Wellstone bears 41);
  - a line of the village's size over time;
  - who is with child and when it is due, and who is hoping for one;
  - the births, deaths, comings and goings of late;
  - every building going up: its stages and what holds it up;
  - everyone by household.

  Click a name for their card, a house for its household, a project for its card. ✕ or Esc
  closes it (before any card); B, E and L close it too.
- **Children.** A couple (husband and wife, or two who joined flames) decides now and then
  whether to have a child. They weigh:
  - the purse and the larder, and how full the house is;
  - her age and health;
  - a grief in the house;
  - raids and the great ones;
  - the children they have, and how full the whole village is.

  The thought shows on their card ("Thought on a child: … → try for a child"). With Claude online,
  Claude can be their mind for it, choosing only what the game offers.
- **Blessing.** A follower may go up to the stones and leave a candle asking for a child. You
  cannot make one. You can bless: accept their offering, or lay a healing touch on either of them.
  Then it comes sooner and the birth goes easy.
- **A foundling.** Two who cannot have a child between them (Hess and Sabeth) may take in a
  foundling from Brindlecombe or Saltmere. Two days later a child comes up the road with the carter.
- **With child.** It lasts three quarters of a year: nine days in a twelve-day year. Both cards
  and the house card say "With child: due in N days".
  - On the day, the healer (Mira, or old Petra the midwife, or a neighbour) walks to the house.
  - About midday the baby is born: a new villager with a name the parents chose, a cradle in the
    house, kin, and a place in the household.
  - The house pays for the lying-in from its larder and purse.
  - The mother rests from work for a few days. Now and then a labour goes long and she is weak
    for a week; a healing touch helps.
  - A baby's card says when it was born, to whom, and how old it is.
- **Growing up.** Babies sleep in the cradle. Small children stay home. Children run about the
  square and the lanes until the dusk bell. At sixteen they are grown, like Tansy.
- **Building.** It runs like work, by itself, where you can watch it:
  - Someone decides it is needed:
    - a grown couple who want a roof of their own;
    - a house too crowded;
    - a house the raiders burned, or a roof falling in;
    - a newcomer lodging at the Kettle;
    - the Moot (a new field when food is dear, a spare house);
    - followers who want a statue for you, or your burned stones raised again.
  - They find free land: inside the village first, then the edge of the vale, then the near
    wilds. They never build on anything that stands there.
  - They put the coin together, buy wood at the market, fetch stone from the quarry and buy
    thatch from the Tolleys.
  - Their own family builds, and neighbours help for coin or for friendship.
  - It rises on the map: marked ground with stakes and string, the timber frame, the walls, then
    the thatch from the eaves up. Click the site for its card. The card of anyone building shows
    it too.
- **When building stops.** Every step can stop for a real reason:
  - no land, or the marked ground taken;
  - no coin, or no wood for sale;
  - the quarry not safe while the Mother of Slimes lives;
  - no thatch, or nobody to build, or a builder hurt;
  - rain, or a raid;
  - the Wellstone bearing no more flames.

  Then they stop and think, and choose: build farther out, ask the Moot, borrow from kin, build
  smaller, cut the wood themselves, pay what it costs, build in timber instead, buy straw from the
  Reeds, ask the neighbours, send for a builder from Brightwater, work alone, or wait.
- **A finished house** is moved into. A household takes an empty house first if one fits (the
  Wayhouse first). Raiders who take what they came for may set a house alight; the family lodges
  with kin and rebuilds.
- **People come and go.** When there is room and the vale is safe, a newcomer may come up the
  road (a widow from Brindlecombe with her boy, a carter, a cooper) and keep threshold night under
  the chapel roof. When the village is too full, someone goes down to Brightwater.
- **Your acts help it grow:**
  - bless the fields (more food, so more room for children, and nobody leaves);
  - drive off raids (no burned roofs, less fear);
  - give a builder strength (they work half again as fast);
  - a healing touch or a taken offering blesses a couple, a birth or a weak mother.
- **Children are never** given power, sent, offered, taken, possessed, put in a fight, or harmed
  by anything.

## What the tester tried and what I fixed

One tester subagent did not trust my report. It played the built game in Chromium at 1920x1080 and
1280x720 (deviceScaleFactor 1), with keys and mouse, for about 40 minutes and 25 driver scripts.
Test hooks stood in only for time. It:
- watched couples decide, pregnancies, labour and births, and opened every card involved;
- tried to harm or use babies and children through every system it could find;
- built houses, sheds and fields, clicked sites at every stage, and broke each step;
- burned houses and watched the rebuild;
- opened and closed the village view every way;
- saved and reloaded (the menu's Save, then Continue) mid-pregnancy, mid-labour, after a birth
  and mid-build;
- ran 30 game days.

It saw no console errors, no page errors and no dialogs. Saves came back with one baby, one cradle
on the same tile, one building and one site each. Every never-rule held. It found 13 things. Each
is fixed with a test in `tests/r18_god_step9.test.mjs` ("tester N"); number 7 is also in the
browser check.

| # | Finding | Fix |
|---|---|---|
| 1 | "Build farther" threw away the vale plot it had found: its own plot counted as taken, so every house went out to the wilds | `isFree(…, { skip })`: a project never collides with itself |
| 2 | The name chosen at the labour was thrown away at the birth (chose "Alric", born "Jory") | The chosen name is the name |
| 3 | A burned-out family slept in its burned house; the second flame under the roof (Hess) got no lodging; the rebuild box showed twice | Every flame under the roof lodges with kin; a lodger never sleeps in their own bed in the burned house; one rebuild box; a bunk elsewhere (Wys) kept |
| 4 | A resting or weak mother went out on village errands | Resting wins over any errand by day |
| 5 | Newcomers lodging at the Kettle each counted as a flame: 44 of the 41 the Wellstone bears | A lodger at the Kettle counts under the Thornbury flame (LORE §5); they move to an empty house only while a flame is free |
| 6 | A follower who went up to ask for a child stopped five strides short and never left the ask | Standing by the stones is enough to leave it |
| 7 | B left the village view open under the bonds | B, E and L close it |
| 8 | "Nan Pike's younger sister" (they are Wys's sisters, Nan's daughters) | Named for the one the game shows under the flame |
| 9 | "+ N more" counted kin lines, not people | Counted as people ("his three younger sisters" is three) |
| 10 | Words: "build The Coll house again", "with child by them", a Work section on a newborn's card, "The frame up. Going ahead." at 0%, abandoned projects lingering, several "A shed", "43/42.8" | "the Coll house again", "by him", no Work on a baby, "Starting on the frame up", given up only that day, "a shed for the Reed house", whole numbers |
| 11 | The village view see-through; the chart's legend on the line; "day 1 … day 1"; floating posts over the back wall during the walls stage | Opaque; legend top left, headroom; one day label for one day; rafters only while the roof goes on |
| 12 | `combat.damage(wolf, baby)` could knock a baby down (it never happened in play) | In a god game no blow lands on a baby or a child, from anyone (`combat.canHarm`) |
| 13 | A moved household's card kept its old note; a burn overwrote Wys's bunk | The note says when and where it moved; bunks elsewhere are kept |

Not changed (in "Still weak"): the cradle is drawn with the cot sprite (as big as a bed). In its
30-day run no newcomer, match or building came on its own (it grew only by births and foundlings):
the rules allow them when food is cheap and the houses comfortable, which that run never reached.

Before the tester, from my own runs and screenshots:
- **The midwife and the builders kept their old day.** Births and building were never wired into
  the villagers' day (`npc.currentEntry`).
- **The builders walked to a spot** a whole plot's width to the left of the site.
- **The frame read as two thin lines.** It is now sills, posts on the front wall line, plates and
  braces.
- **The roof stage looked empty** in a screenshot: the mouse was over the house and faded its roof,
  as the fix round made it. The check now moves the mouse away.
- **"null" between names** in the village view.
- **"The" mid-sentence** in "moved into The new Pike house".
- **Hobb and Wenna (79, 76) and Bram with Elda** were taken for a young couple wanting a roof.
- **The vale's edge gave no plots:** South Meadow and the wilds count as fields; only named places
  are excluded now.
- **The test harness shared one world between games**, so houses leaked between tests
  (`makeGame({ fresh: true })`).
- **The Wellstone's thinning** now really makes great raids likelier.

## Checks

| Check | Result |
|---|---|
| `npm test` | **2137 / 2137 pass** (the round's own `tests/r18_god_step9.test.mjs`: 31) |
| `npm run build` | ok, `dist/index.html` 5394 KB |
| `node scripts/smoke.mjs` | **SMOKE PASSED** |
| `node scripts/r18_god_check.mjs --step9` | **PASSED** at 1920x1080 and 1280x720 (21 step-9 checks at each size) |
| `node scripts/r18_god_check.mjs` (steps 1–9 and the fix round) | **GOD CHECK PASSED: 252 ok, 0 failed** (1920x1080 and 1280x720, keys and mouse) |
| Tester agent (one, did not trust this report) | 13 findings, all fixed with tests |

The new test file covers:
- **A couple deciding:**
  - offline (try when comfortable, wait when desperate);
  - with a stand-in Claude (obeyed; off-list never obeyed; calls budgeted);
  - a foundling for a couple who cannot carry;
  - the oldest have no decision to make;
  - asking at the stones (the candle with a child's ask; taking it is the blessing; it is never a
    child by itself).
- **The pregnancy and the birth:** due in 9 days, on both cards; labour with the attendant at the
  house; the baby a minor with a household, bonds, a family name, a cradle, its card; the house
  pays; the mother rests. A hard birth: weak for days, a healing touch helps, the baby well.
- **Growing up** through baby, small, child, youth and grown at 16, with the real calendar agreeing
  and saving it.
- **Never a baby or a child** (a baby and Pip): gift, give, offering, bring, hunt, raid, possession,
  betrayal, bolt, an ominous sign, killing, death of old age, levels, work, building, being sent
  away, a great one's foe, the raid's side, the finisher, being a carrier or a couple, talk, a save
  naming a gift on a baby; no blow lands.
- **Food and work after a birth:** a baby eats 0.3, the mother's work stops while she rests and
  comes back after, the house holds.
- **Saves:** the baby, the pregnancy, the household and the cradle come back; nothing doubles over
  two loads. A step 1–8 or fix-round save gains empty modules, 38 flames and a working day.
- **Building:**
  - a house step by step through every stage, inside the vale;
  - only its plot's tiles changed and no object moved;
  - moved into, with beds;
  - free tiles only;
  - every failure cause (no land, the land taken, no coin, no wood, no stone, no thatch, no hands,
    a builder hurt, rain, a raid, the flames) stops it and the mind chooses among its options;
  - a stand-in Claude obeyed or not;
  - saves keep new buildings by position, once.
- **A raid-burned house** lodged and rebuilt, and a new house can burn too.
- **Followers:** they raise a statue (it stands after a load) and raise the burned stones (the
  shrine back).
- **Population over 60 days** (fast, both gods, two seeds): it grows, never dies out, never explodes.
- **Claude calls per in-game day** within budget.

The browser checks for step 9 (each at both sizes, keys and mouse; hooks only speed time):
- Oswin and Nell decide; his card shows the thought.
- Mira (with Rowan) is with child, and her card says when it is due.
- Labour: Petra walks to the house ("Attending Mira's labour").
- The baby is born: in the household, with a cradle, never empowered. Its card says "Born on day 1
  to Mira and Rowan" and "A child. You will not lay power on a child."
- A house for the Pike house:
  - marked ground, and the builders come to the site;
  - the frame (clicking the site opens its card);
  - the walls (stamped tiles, no roof yet);
  - the roof rising;
  - finished and moved into (its house card: "Built in your time").
- The village view (P): every section, on screen. A name opens a card; Esc closes the view first;
  ✕ closes it; B closes it.
- Frame rate at x4 with 30–32 people.

## Numbers

**The village** (`node scripts/r18_step9_sim.mjs 60 3`: the village's systems by the clock, no
drawing, three seeds each). "People" is everyone the game shows (19 at the start); "came" counts
foundlings, newcomers and a widow's child; the background folk are counted apart (7–9).

| God | Day | People | Children | Births and foundlings | Came | Left | Households | Flames | Houses built |
|---|---|---|---|---|---|---|---|---|---|
| does little | 10 | 20–23 | 3–4 | 1 | 1–4 | 0–2 | 15–17 | 38–39 | 0 |
| does little | 30 | 22–26 | 5–6 | 3 | 2–6 | 1–2 | 14–17 | 37–39 | 0–1 |
| does little | 60 | 26–28 | 7–9 | 4–7 | 5–8 | 1–2 | 13–16 | 36–39 | 0–2 |
| blesses a lot | 10 | 20–22 | 3–4 | 1 | 1–3 | 0–1 | 15–16 | 38–39 | 0 |
| blesses a lot | 30 | 23–25 | 5–6 | 2–3 | 3–5 | 0–1 | 15–16 | 38–39 | 0–1 |
| blesses a lot | 60 | 31–32 | 11 | 8 | 10–11 | 1–2 | 15–16 | 36–37 | 0–1 |

- **What holds it:**
  - food's price, the houses' standing and crowding (`pressure`);
  - raids and deaths (`danger`);
  - the Wellstone's 41 flames;
  - the size the vale feeds (34).
- **The blessing god** ends about 5 people and 3 births ahead of the quiet one. Joined flames bring
  the household count down.
- **Not simulated:** raids and deaths. The browser checks and the earlier steps cover those.

**Frame rate at x4** with the grown village (30–32 people, the browser check, 6 s sampled):

| Size | fps |
|---|---|
| 1920x1080 | 52–60 |
| 1280x720 | 60 |

The tester saw 42 fps at x4 at 1920 while other checks ran beside it.

**Claude calls per in-game day:**
- With a stand-in provider over 30 blessed days: 0–2 a day in all (mean 1.0). Births: 4 calls in
  30 days. Building: 0 (its stops were answered within the rules' first choice, or none happened).
  Work: 4.
- **Caps:**
  - births: 4 a day;
  - building: 4 a day, one in flight;
  - all of it inside the minds' 6 a minute.
- Past a cap, the offline rules decide.

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- **`1920x1080-82-birth`:**
  - Jory Vale's card: "0 · baby", "A child. You will not lay power on a child.", "Born on day 1 to
    Mira and Rowan. Baby, not a year old.", parents in the bonds;
  - the toast "Jory is born to Mira and Rowan, Petra at the bedside";
  - Rowan saying "Come and see Jory!".
- **`1920x1080-83b-builders-at-site`:** the marked ground (stakes and string), stone waiting, and
  Wys at the plot ("Can't keep up, there's that much to do."). The first run had him a plot's width
  away (fixed).
- **`1280x720-84-house-frame`:**
  - the first run showed only two thin lines (redrawn);
  - after the fix (probe shots at 10%, 50% and 90%): sills, posts rising on the front wall, plates
    and corner braces.
- **`1920x1080-86-house-roof`:**
  - the first run had no roof (the mouse was over it);
  - after the fix: the thatch rising from the eaves over timber walls with a door and two flower
    windows, and a ladder.
- **`1280x720-88-village-view`:**
  - the first run had "nullnull" between every name and "finished · finished" (fixed);
  - after the fixes: the opaque panel, the chart with its legend, Oswin and Nell hoping, "Day 1 ·
    born · Alric Vale", the Pike house's project finished with its stage strip, the households with
    (baby), (child), (youth), "Wys + 4 more".
- **`1920x1080-87-house-moved-in`:** the Pike house card on the new house, "Built in your time
  (finished day 2), on land that was free."

## IMPACT axes (docs/IMPACT.md §11, the new "Step 9" row; §4 now names the people the god game makes)

- **1. Builds:** no player build. A gift of strength makes a builder work half again as fast.
- **2. Terrain:**
  - new buildings only on free land, stamped as wall and floor tiles with a door, windows, a roof
    and a location;
  - a field becomes farmland;
  - no existing object moved or covered (tested by diff);
  - the vale keeps its coordinates;
  - the pathfinder rebuilds on the map's version.
- **3. Places:**
  - new houses (`built_N`): inside the village, then the edge of the vale, then the near wilds;
  - burned houses (`occupation.burn(…, { any })`, `mend`); the Wayhouse taken first;
  - raised statues; the stones raised again.
- **4. Characters:** babies, foundlings and newcomers are a new kind of person, taught to every
  system in their row:
  - minors to every never-rule (tested across all of them);
  - no talk for a baby;
  - their own day by stage and their own look;
  - couples and carriers; Nell a background wife;
  - builders. Lyra may build or be a parent like anyone, never made to.
- **5. States:**
  - with child, labour, resting or weak, hoping, blessed;
  - a baby's stage;
  - a project's step, stage, state and cause;
  - a burned house; the flames and `wardThin`; pressure and danger.
- **6. Devices:** P (✕, Esc, one panel at a time), card lines, house card lines, the site's card.
  Checked at 1920x1080 and 1280x720 with keys and mouse; computer only.
- **7. Time:**
  - decisions now and then in the mornings;
  - a pregnancy is three quarters of a year;
  - labour from 6:00;
  - growing up by the calendar;
  - building hours 7–16;
  - all of it at the god's pace, also while the god lives in a body.
- **8. Claude:**
  - one budgeted call per decision, per name and per stop;
  - the offline rules first, and the game carries the choice out;
  - off-list never obeyed;
  - in flight at a save, decided offline on load;
  - a stand-in Claude tested.
- **9. Saves:**
  - `births`, `building`, `growth`, `calendar.born`, households' `founded` and `movedFrom`;
  - houses stamped again by position, once;
  - people made again at home;
  - older saves gain empty modules.
- **10. Story:** births need step 7's joined flames and step 9's matches. Steps 2–8 weigh every
  decision (faith, food, coin, grief, raids). Raids burn houses. Followers raise statues (step 3)
  and the stones (step 5). Step 10's talk will read all of it.

DESIGN §52 (new), LORE §5 ("Births and new roofs") and §14 ("Births and building"), IMPACT §4 and
§11, and How to play ("Births, building and the village growing"; P and the building site in the
god's controls) are in step.

## Final head

`76897cb4a34d1ce1d2b511825cab68fd2132aa4f` holds all of step 9's code, and every check above ran on it. The commits after it only write this report and the done marker.

## Still weak

- **The cradle** uses the cot sprite, as big as a bed. The baby is drawn by it while asleep (a tiny
  build), and is hard to see at a glance.
- **Newcomers have a role but no trade chain.** They earn by step 7's household income, and add
  mouths to the market and hands to building. No new trade joins step 8.
- **Growth by newcomers, matches and building** needs good times (cheap food, comfortable houses).
  In the tester's 30-day browser run none came; the village grew only by births and foundlings.
  The simulation ignores raids and deaths.
- **The frame and the scaffold** are drawn by an entity, not painted art; the house is real tiles
  from the walls on.
- **Only three plot sizes:** a house 7×7 (5×5 smaller), a shed 4×4, a field 6×5. New houses are all
  timber or log with a thatch roof.
- **A burned house's family lodges** with kin or under the chapel roof. Rebuilding needs coin and
  thatch like anything else, and can take days.
- **Old flakes** (none in step 9's code): earlier steps' timing tests (the Leech spam, a random
  great-one fight) have flaked under load before; they passed in every run this step.
