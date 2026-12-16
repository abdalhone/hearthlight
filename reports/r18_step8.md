# Round 18, step 8: jobs and the economy

Branch `r18/god-8`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

This is the second of the "living village" steps: work as real tasks, the mind when a task goes
wrong (and when there is a real choice to make), and a small economy that ties the houses together.

## How to play step 8

- **Meet the woodcutter.** Oswin Tolley now lives in the Tolley house on Weavers' Row. Nell, their boy
  Kit and old Tolley live under the same flame. He cuts the coppice at the edge of Whisperwood.
- **Watch someone work.** Click Oswin (or anyone with a trade) and press **F** to follow them. Use
  x4 speed (**3**). Their day runs by itself:
  1. wake;
  2. take the axe from home;
  3. walk to the near coppice;
  4. cut what is standing;
  5. carry the wood to Garrick's shop;
  6. sell it at today's price;
  7. bring the coin home;
  8. pay the rent and the Moot's dues (every 7th day);
  9. buy food for the family.

  Everyone else works the same way:
  - Bram at the forge, with Tilly;
  - Tobias in the field;
  - Corran on the lake;
  - Hess in the deep wood;
  - Wenna at the hives, and Hobb making candles from her wax;
  - Mira at the herb-banks;
  - Sabeth at the dye-vats;
  - Elda cooking at the Kettle;
  - Garrick keeping the shop;
  - the watch, the Reeve and Mother Aveline, paid by the Moot.
- **The Work part of a card** shows:
  - their trade;
  - what they are doing now;
  - a strip of the day's steps ("Step 5 of 11"), with the current step lit;
  - why they stopped, if they did;
  - their last thought, and what they chose.
- **When something goes wrong, they stop and think.** Each problem is real in the world:
  - the axe was lent;
  - the trees are all cut;
  - it is raining hard;
  - a raid has closed the road;
  - Greyjaw's pack is in the far wood;
  - the forge has no charcoal because there is no wood;
  - the buyer is away or dead, or cannot pay;
  - the price has fallen;
  - the Moot cannot pay the watch;
  - there is no food to buy.

  They choose what to do next. With Claude online, Claude is their mind for that moment, but it can
  only pick what the game offers. The choices are:
  - find out why (they ask at the Kettle or at the door);
  - go farther (the far coppice out in the hem);
  - borrow one, or get it back;
  - sell to someone else, sell something else, or give credit;
  - hold the goods for another day;
  - sell anyway;
  - ask a neighbour, the Reeve or the watch;
  - ask at the stones;
  - wait.
- **They also think at the real turns of a working life:**
  - a short purse on rent day: take on a debt from Garrick, sell the family's things, ask for time,
    or ask the stones;
  - a trade that keeps failing: a second job at the Kettle, or work Reed Farm for a wage;
  - a good price: work longer;
  - a struggling house: send a child of 12 or more to learn a safe trade.
- **Press E for the village's work and trade.** You see:
  - today's prices, which way they are going, and how much is in stock;
  - market news;
  - who is struggling, and why;
  - every worker and what they are doing right now;
  - the last things people thought.

  Click a name to open their card. ✕ or Esc closes the panel. B and E close each other.
- **Prices follow supply and demand.** Too much wood and wood is cheap; too little and it is dear.
  Ripples are real:
  - a bad week in the coppice means the forge goes cold, the Kettle cooks less, and every house pays
    more for firewood;
  - a raid on the stores makes food dear.
- **Your acts touch it:**
  - bless the fields, and there is more to harvest;
  - give someone Strength, and they bring in half as much again;
  - drive off a raid, and the roads open.
- **Children** never do a trade's dangerous work. **Lyra** keeps no trade for the village.

## What the tester tried and what I fixed

One tester subagent did not trust my report. It played for about 25 minutes of real effort, at
1920x1080 and 1280x720, deviceScaleFactor 1, with keys and mouse. It:
- followed Oswin through whole days at x4;
- cut out the trees, sent Garrick away, lent the axe;
- starved the market of wood;
- brought rain;
- skipped three weeks;
- spammed E, Esc, B and clicks;
- opened every card;
- saved and reloaded in the middle of a day;
- killed a buyer;
- tried a stand-in Claude.

It saw no page errors, no console errors and no alert or confirm. It found 14 things. Each is fixed
with a test in `tests/r18_god_step8.test.mjs` ("tester N"), or in the browser check (Oswin's look).

| # | Finding | Fix |
|---|---|---|
| 1 | Oswin was drawn as the "?" placeholder | His art is built when he is placed (`ensureCharacter`); the browser check reads the atlas |
| 2 | Held goods were never sold, and the surplus was lost | Held goods go to market with the next sale; food, fish and ale never keep; nobody holds past 80% of the cap |
| 3 | A lent axe was never fetched back; he borrowed from the man holding his own | "Get it back" whenever the borrower is about; never borrow from the holder; the lent key survives a save |
| 4 | A day with any failure or decision counted as failed, even when he sold; everyone took a permanent second job | A good day is one that brought something home; only real failures count; a second job lasts a week |
| 5 | A broke Garrick took goods for nothing | `cant_pay`: they stop and think (someone else, credit as a debt, hold) |
| 6 | "Buy what there is" with nothing to buy, three times a day; the Kettle cooked nothing | Offered only when there is stock; the Kettle cooks with the share of inputs it has |
| 7 | A dead buyer was treated as away; houses kept paying his shop | The next living buyer; "find out why" learns the death; his shop's takings go to the Moot |
| 8 | E then B stacked two panels | B and E close each other |
| 9 | Oswin never slept | He has his own bed in place of the guest bunk, and the door opens for him |
| 10 | Pip (9) was sent to the dye-vats, not to Elda | Only from 12; the safe master the child is closest to |
| 11 | The Reeve "asked the Reeve"; the Moot's owed wages were never paid | Not offered to Alder; owed wages paid when the chest allows, and shown on the card |
| 12 | Doubled causes, "Herbs fetches", "Everyone's cutting" for fish, straight apostrophes, "coin" as a need, "you went working", "Step 8 of 8" after the day | Plain texts throughout |
| 13 | At 1280x720 Work was below the fold; the panel covered the card; notices covered its title | Work sits right after the card's actions; the panel sits at the left, leaves room for a card, and notices move to the bottom while it is open |
| 14 | Garrick sent away mid-day kept "keeping the shop"; Petra had no Work part | Away or sick mid-day stops the work; a grown person with no trade says so |

Before the tester, from my own screenshots and runs:
- **Oswin stood at home all day on camera.** The Tolley door is locked to the stranger, and locked
  doors stop the pathfinder. In the god game the door is now open. The browser check follows his
  body to the far coppice (tile 60,23).
- **The buyer step:** "the step's end hour" and "the buyer" shared a field name.
- **The market:** the first calibration starved the village of food by day 7. Background supply now
  answers the price.
- **A seller with Garrick away** sold to the Kettle without ever stopping. Now he goes to his usual
  buyer first, finds him gone, and thinks.
- **The economy panel:** its subtitle was title-cased; there was a half-empty column; rows were too
  tall.
- **The Tolleys** started too poor (struggling on day 2).

After the tester, from the full browser check:
- **Hess was pulled off her step-5 errand.** Her work step points at the deep wood, which is
  off-camera. On a frame where the work entry won, she was teleported there and never reached the
  marked bones, so the check failed twice running. Now an errand of their own comes first: the work
  stops ("on an errand of their own") and the work entry steps aside (a test).
- **The full check failed once, at the shrine talk box.** It did not happen again in three full
  runs. The check now reports who and why if it does.

## Checks

| Check | Result |
|---|---|
| `npm test` | **2059/2060** on the final code (2036 after step 7, + 24 in the new file). The one failure is step 4's "a grown vessel beats a great one", a random fight: it passed 15 of 15 alone, and its file passed 33/33 |
| `tests/r18_god_step8.test.mjs` (new) | 24/24 |
| `npm run build` | ok, `dist/index.html` 5225 KB |
| `node scripts/smoke.mjs` | PASSED |
| `node scripts/r18_god_check.mjs --step8` | **PASSED** at 1920x1080 and 1280x720 (19 step-8 checks at each size) |
| `node scripts/r18_god_check.mjs` (steps 1–8) | **PASSED**, 190 checks at 1920x1080 and 1280x720 (170 for steps 1–7, + 20 for step 8) |

The new test file covers:
- **The woodcutter's day:** step by step, visible at the near coppice.
- **Every trade's chain:** each one runs on a quiet day; no child, and no Lyra.
- **The mind on a cut-out coppice:** a tree run out → find out why (it learns who cut it) → go
  farther; the next day he goes farther at once.
- **Every failure cause, and that each stops the chain:**
  - the tool lent;
  - the buyer away;
  - rain;
  - no charcoal;
  - the price fell;
  - a raid on the road;
  - Greyjaw's pack;
  - the Moot's chest empty.
- **A stand-in Claude:**
  - it chooses among the options and is obeyed;
  - an off-list answer is never obeyed;
  - calls count in the minds' budget;
  - no budget means offline, with a daily cap;
  - a thought in flight at a save is decided offline on load.
- **Prices:** supply and demand, the trend, and a dear price as a decision.
- **Rent day:** the rent and dues, a short purse as a decision (a debt), food for the family.
- **Ripples:** a week without wood → the forge has no charcoal and the Kettle cooks less.
- **The god's acts:** blessed fields; Strength (more wood); a raid on the stores (food dears).
- **Children:** a child never works; an apprentice goes only to a safe trade.
- **Saves:** a round trip; a step 1–7 save gains jobs, prices and Oswin.
- **Oswin's door** opens in the god game.
- **The tester's findings** 2–7, 9, 11, 12 and 14.
- **An errand of their own** (step 5) comes before the trade.

The browser checks for step 8 (each at both sizes, keys and mouse):
- Oswin lives under the Tolley flame with a day planned, and has his own look.
- Clicking him opens his card with his Work part.
- He is followed with F.
- A hook cuts out the near coppice:
  - the chain stops and he thinks (find out why), shown on his card;
  - knowing why, he walks to the far coppice and works there.
- Garrick is away:
  - Oswin stops at Garrick's door, thinks again, and sells to the Kettle.
- The E panel:
  - E shows the prices (8 goods), who is struggling, the work right now and the thoughts, on screen;
  - a name opens a card;
  - Esc closes the panel before the card;
  - ✕ closes it.

## Numbers

- **Trades:** 16 working people, in five kinds:
  - gather: Oswin, Tobias, Corran, Hess, Wenna, Mira, Sabeth;
  - make: Bram, Tilly, Hobb;
  - serve: Elda;
  - keep: Garrick;
  - wage: Rowan, Wys, Alder, Aveline.
- **A day:** 6:00 to about 16:30 (a second job runs to 20:00). At most 3 stops to think a day.
- **Goods** (usual price, target stock):

  | Good | Usual price | Target stock |
  |---|---|---|
  | wood | 1 | 50 |
  | food | 1 | 120 |
  | tools | 8 | 8 |
  | cloth | 5 | 10 |
  | candles | 0.5 | 40 |
  | fish | 0.8 | 24 |
  | herbs | 2 | 12 |
  | ale and meals | 1 | 24 |

  - **Price:** usual × √(target ÷ stock), held between 0.45× and 3×. It moves 60% of the way there
    each morning.
  - **Selling:** sellers get 0.8 of the price.
  - **Thresholds:** a seller stops to think below 0.7× ("the price has fallen"); 1.3× is "dear".
- **Earnings on a good day:**

  | Person | Coin a day |
  |---|---|
  | Oswin | 6.2 |
  | Bram | 5.1 |
  | Hobb | 4.3 |
  | Tobias | 3.6 |
  | Mira | 3.5 |
  | Sabeth | 3.2 |
  | Wys | 3 |
  | Rowan | 2.5 |
  | Aveline | 2.5 |
  | Corran | 2.2 |
  | Hess | 2.2 |
  | Alder | 2 |
  | Tilly | 1.9 |
  | Wenna | 0.7 |

  - Elda's ale goes to market, and the Thornburys take the coin as it sells.
  - Garrick takes the shop's margin.
- **Rent:** the Tolleys pay 7 a week to the Hales, the Pikes 7 to the Ashbys, Mira 6 to the Moot.
  Every flame that keeps its own roof pays the Moot 1 a week. The Moot takes 9 a day in tolls and
  the other flames' dues.
- **Places** grow back each morning; the near coppice by 2.2 trees a day (max 12). Oswin takes 2.5
  trees of 3.5 wood each, and his own hearth takes 1.5 first. Greyjaw's pack is in the far wood one
  day in three while he lives.
- **Steady state** (simulated, five quiet weeks):
  - no house goes desperate;
  - the Reeds and the Pikes run thin (the Pikes take a rent debt now and then);
  - prices stay within ±15%;
  - Garrick's purse grows (he is the merchant).
- **Claude calls per in-game day:**
  - three quiet weeks with a stand-in provider: 9 calls in 21 days (0 to 2 a day, about 0.4 a day);
  - a disrupted day (Garrick away, the coppice cut out): one call per person who stops, capped at
    **10 a day** and 2 in flight, shared with the minds' budget (6 a minute);
  - everything past the cap is decided by the offline rules.

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- **`1280x720-60-woodcutter-thinks`:**
  - Oswin with "Something's wrong." over him;
  - his card: "Asking why (at the Kettle)", the step strip at step 5 of 11, "Stopped: no trees left
    standing at the near coppice".
  - It showed he was still at home (the locked door; fixed).
- **`1920x1080-61-woodcutter-far` and `1280x720-61-woodcutter-far`:**
  - first run: his card said "cutting wood at the far coppice" while he stood at home (the door);
  - after the fix: he is out in Whisperwood on the path, the card at step 7 of 11, "working".
- **`1920x1080-62-economy` and `1280x720-62-economy`:**
  - the prices table with trends and sparklines (food +32% after a raid trampled the field);
  - who is struggling, the work right now, what they thought ("Garrick is not there… Someone else
    will buy." → sell to someone else).
  - The first run had a title-cased subtitle, a half-empty left column and tall rows (fixed). The
    1280 version after the fix fits, with every worker in view.
- **The tester's `s12-E-then-B.png`** (two panels stacked) and **`s14-oswin-close.png`** (the "?"
  placeholder). Both are fixed.

## IMPACT axes (docs/IMPACT.md §11, the new "Step 8" row)

- **1. Builds:**
  - no player build;
  - a gift of Strength makes a worker bring in 1.5×;
  - a trade is a chain of steps.
- **2. Terrain:** nothing new on the ground.
  - Work places are tiles inside existing locations (the near and far coppice, the field, the lake,
    the hives, the herb-banks, the deep wood, the quarry, the dye-beds).
  - In the god game Oswin's door is unlocked, and the Tolley guest bunk is replaced by his bed (an
    object, not a tile).
- **3. Places:**
  - no tile moved; the vale keeps its coordinates;
  - the woodcutter lives in the existing `tolley_house`;
  - places beyond the bell-reach (the far coppice, the deep wood, the quarry) close in a raid or when
    Greyjaw's pack runs.
- **4. Characters:**
  - Oswin Tolley, only in the god's game (the stranger's game is unchanged); Nell, Kit and old Tolley
    are background kin;
  - 16 trades;
  - never a child's chain, and an apprentice only to a safe trade from 12;
  - Lyra keeps no trade.
- **5. States:**
  - a job's state: working, thinking, done, stopped, or off (sick, hunting, away, possessed);
  - the step, and the failure cause;
  - held goods, arrears, debts, apprentices, a second job, a changed trade;
  - prices and their trend.
- **6. Devices:**
  - Work on the card (updated live, never rebuilt under the mouse);
  - E for work and trade (✕, Esc, B and E exclusive);
  - checked at 1920x1080 and 1280x720 with keys and mouse; computer only.
- **7. Time:**
  - steps run by the clock;
  - the market's morning comes before the houses shop;
  - rent every 7th day;
  - places regrow each morning;
  - all of it also runs while the god lives in a body.
- **8. Claude:**
  - one call per failure or decision, budgeted (10 a day, 2 in flight, the minds' 6 a minute);
  - offline rules always first, and the game turns the choice into steps;
  - an off-list answer is never obeyed;
  - a stand-in Claude is tested.
- **9. Saves:**
  - `economy` in the god's save;
  - a thought in flight is decided offline on load;
  - step 1–7 saves are seeded at begin (prices at the usual, Oswin placed, today's work planned from
    the hour it loads);
  - checked by the tester with a real reload mid-day.
- **10. Story:**
  - the step-7 purse and larder are now filled by work (step 7's income stays the seam when the
    economy is not ticking);
  - work debts join the family threads;
  - a desperate worker goes to the stones;
  - raids, blessed fields, gifts and Greyjaw reach the market;
  - steps 9–10 can give new flames a trade and let villagers talk about prices.

DESIGN §50 (new, with §50.6 for the tester's fixes), LORE §5 ("Work and the market"), IMPACT §11,
and How to play ("Work and trade", and E in the god's hint line) are in step.

## Final head

`d10042040503a010d567670d251d48652f0d5a9c` holds all of step 8's code, tests and docs. The commit after it writes only this report; the done marker names the final head.

## Still weak

- **Apprentices** are a household note and a little income; the child does not walk to the
  master's shop.
- **Background kin** (Nell, Kit, old Tolley) show on the house card, but not in Oswin's bonds.
- **Garrick grows rich.** His purse climbs about 10 a day; nothing yet spends it back into the
  village (step 9's building could).
- **Fast-forwarding the clock** with `skipTo` can leave a great raid "on" for days, because raids end
  on real seconds. That is step 4's raid timer; normal play is fine.
- **The card's "Doing" line** comes from the walker. It can say "walking to the far coppice" while
  the Work part already says "cutting wood there", until he arrives.
- **Old flakes** in the full browser check: random raids can land in the middle of a scripted step
  (step 5's Hess errand, step 3's candles).
- The commit lines carry the session link from the step's brief, as asked.
