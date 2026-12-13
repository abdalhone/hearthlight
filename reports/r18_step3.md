# Round 18, step 3: power

Branch `r18/god-3`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

## How to play step 3

You woke weak. Now you rise.

- **Your level.** Under your power, top left, are three lines:
  - your level, from 1 (*A whisper*) to 5 (*A power*);
  - a gold bar to the next level, with what that level will bring (hover it to see every level);
  - a violet bar of **might**, which signs and miracles cost.
- **How you rise.** The world remembers you through faith gained, prayers heard at the stones,
  offerings you take, and the deeds of the people carrying your power.
- **What each level opens.**

  | Level | You can give | Your acts reach | Pool |
  |---|---|---|---|
  | 1 | 10%, to 3 people | only the clearing | 30% |
  | 2 | 25%, to 4 people | the north of the vale | 40% |
  | 3 | 50%, to 6 people | almost all the vale | 55% |
  | 4 | 100%, to 8 people | everywhere | 75% |
  | 5 | 100%, to 10 people, and your own miracles | everywhere | 100% |

  Each level also gives more dreams a night. Followers still add 5% each to the pool.
- **Statues and signs (X, or the Signs button).** Choose a sign, then click where it falls. A
  ring shows your reach, and Esc cancels. The signs:
  - **Level 1:** at the stones you can turn or move one of the two old statues (click a statue
    for its card), light or snuff the candles, or send a wind through the clearing.
  - **Higher levels:**
    - level 2: crows over someone's house, a pillar of light over the shrine (at night), a
      healing touch, blessed fields;
    - level 3: a mark burned on a door;
    - level 4: a bolt that splits a tree, the dead well by the stones running again.
  - **The vale's statues:** one stands on the green and one by the chapel. They are out of
    reach until level 3.
  - **Who notices:** people who see a sign gain faith, and the dark signs frighten them (the
    card shows fear, and the mood "Uneasy"). They say what they think, and the news goes round
    the village. The same sign again on the same day means less.
- **Offerings.** Pilgrims at the stones may leave bread, a coin, a candle, a lock of hair, a
  hen or something precious. They show at the top of the left panel and on the giver's card.
  - **Accept:** it feeds your might. A hen from a poor house costs them: their card says so
    and their mood is "Going without".
  - **Refuse:** they take it home, and they feel it.
  - **Ignore:** after a day the stones keep it quietly.
  - **Asks:** some ask for something with their offering: heal someone, a good harvest, the
    beasts kept off. Answer within two days and their faith grows and the village hears;
    leave it and their faith falls. Each ask under "Asked of you" says how to answer it: a
    healing touch or the Healing gift; blessing their fields; or a fighting gift or a ward.
  - Nobody ever offers a child or a person, and there is no such offering.
- **A miracle of your own (M).** At level 5 you can make a power that is in no book:
  - its parts: a shape, one or two essences, up to two twists;
  - its name, colour and glyph.
  - **The cost:** 60 might, and three days before you can make the next.
  - It appears in the gift chooser as "Your own". Whoever sees it used is struck by it (faith
    and fear) and talks about it.
- Children are never empowered, frightened by a sign laid on them, or part of any offering. A
  child may be healed, and a parent may ask for it.
- Lyra sees signs like anyone, but she brings no offerings and never kneels.

## What the tester tried and what I fixed

One tester subagent did not trust my report. It played at 1920x1080 and 1280x720 (deviceScaleFactor 1) with
keys and mouse:
- rose through all five levels;
- tried every sign, at its level, out of reach and without might;
- spammed X, M and Esc;
- ran x4 for two game days: pilgrims came, prayed and left offerings with asks;
- composed miracles with bad names, duplicate names and too many parts;
- watched a miracle used against the 21:00 raid;
- saved, reloaded and continued.

It saw no page errors, no console errors and no alert or confirm. It found 14 things:

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | Candles lit and snuffed 20 times made a believer in a moment (signs farmable) | The same kind of sign the same day: full, then half, then nothing, for each person | `finding 1` |
| 2 | The HUD wrote "null" after an offering with no ask | No null appended | browser check |
| 3 | An offering the stones kept quietly still opened an ask (and cost faith later) | A quiet keep opens no ask | `finding 3 and 8` |
| 4 | Paused and panned, the signs' layer (ring, crows, candles) vanished | Placed where the god looks every frame | browser check |
| 5 | Crows and the reach ring were hard to see | Bigger crows with a pale edge; a thicker, outlined, tinted ring | looked at it |
| 6 | The heal hint said "level 2" when only level 3 reaches the child | The hint names the level whose reach gets there | `finding 6 and 7` |
| 7 | Blessing anywhere answered every harvest ask | Only near the asker's home or work (480 px) | `finding 6 and 7` |
| 8 | Asks stayed open three days, not two | The day it is taken and the next | `finding 3 and 8` |
| 9 | Esc in the miracle name (and Speak, dream) only left the box | Esc closes the card at once | browser check |
| 10 | "You accepted Tobias's a loaf of bread" | "Tobias's offering (a loaf of bread)" | `finding 10, 11 and 12` |
| 11 | "!!" and an emoji were accepted as miracle names; "Hearth fang" next to "Hearthfang" | Letters only, two or more; spaces and case do not make a new name | `finding 10, 11 and 12` |
| 12 | `offerings.bring` accepted Lyra | Refused | `finding 10, 11 and 12` |
| 13 | At 720 lines, offerings sat below the gift list | Offerings and asks at the top of the panel | — |
| 14 | x4 nights at 35–45 fps headless (one stretch 16–28) | Not step 3 (the profile showed no god code hot): night lighting and drawing, as in step 1 | — |

Fixed before the tester, from my own screenshots:
- The god's cards were rebuilt every 0.3 s, which broke typing in the miracle name.
- The top bar stretched, and the Signs and Miracle buttons sat under the card.
- People who saw a healing touch said "my wound is closed". Now only those in the same house
  see it, and they say what they saw.
- The target hint sat under the notices; it is now above the key line.
- A glyph and a word tripped the emoji and retired-Harvest guards.

## Checks

| Check | Result |
|---|---|
| `npm test` | **1909/1909 pass** (1885 after step 2; + 24 in the new `tests/r18_god_power.test.mjs`; `tests/r18_god.test.mjs` updated: its 25–100% gifts now raise the level first) |
| `tests/r18_god_power.test.mjs` (new) | 24/24: <ul><li>levels and what each opens, level 1 caps, renown sources;</li><li>statues placed, turned and moved, seen, news;</li><li>reach;</li><li>each sign's level, cost and night rule, never an ominous sign on a child;</li><li>candles and wind; crows, door mark, bolt, healing touch, the well;</li><li>hearing a sign moves faith and fear once;</li><li>offering kinds (never a child, never a person), accepted with its cost, refused, kept;</li><li>asks answered (heal, harvest, safety) and ignored; pilgrims bring by their own choice; Lyra brings none;</li><li>a miracle composed, named, given, cast and seen, with its cooldown;</li><li>the mind with Claude offline, a stand-in, the per-minute cap and failing; a crowd makes only a few calls;</li><li>saves from steps 1 and 2 load (a 25% gift kept at level 1; faith folded into a level), and step 3 round-trips;</li><li>the healing touch behind walls; the tester's findings.</li></ul> |
| `npm run build` | ok, `dist/index.html` 4890 KB |
| `node scripts/smoke.mjs` | PASSED |
| `node scripts/r18_god_check.mjs` | PASSED at 1920x1080 and 1280x720: everything from steps 1 and 2, and new: the level in the HUD; X opens the signs (the bolt says level 4); a statue clicked, turned and moved through its card, seen (faith up, a thought) and village news; rising from level 1 to 5 with the HUD saying each; an offering with an ask accepted in the HUD (and one with no ask shows no "null"); the ask answered by a healing touch on Pip chosen with the mouse; the signs' layer stays put while paused; M opens the composer, Esc in its name closes it, a miracle named and made by typing and clicks (typing does not pan; Make in sight at 720); the miracle given through a card with G |

## Numbers

- `node scripts/r18_god_perf.mjs` runs headless at 1920x1080 with software rendering, so
  these numbers are relative only:

  | View | World step (ms, avg / p95) | Frame render (ms) | fps |
  |---|---|---|---|
  | x1, near | 1.18 / 3.6 | 1.55 | 60 |
  | x4, near | 0.37 / 0.6 | 1.45 | 60 |
  | x1, farthest zoom | 1.46 / 5.7 | 12.7 | 40 |
  | x4, farthest zoom | 0.37 / 0.7 | 11.25 | 43 |

- Build size: 4890 KB (+75 KB since step 2).
- Claude: at most 6 calls a minute from signs, offerings and answers. At most 8 wait; the
  rest keep their own lines. A sign seen by a crowd asks Claude for its first two seers only.
- Pace: level 2 at 40 renown, 3 at 120, 4 at 250, 5 at 420. As a sense of scale, a gift of
  10% gives about 4 renown, a prayer 2, a hen offering about 16 and an answered ask 8.

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- **The signs panel:** `1920x1080-13-signs` and `1280x720-13-signs`; the locked signs say the
  level they need.
- **The statue card:** `14-statue` (both sizes), turned and moved, with Bram's "The stone came
  closer".
- **Rising:** `15-level5`, the HUD at level 5 with full might.
- **An offering:** `1280x720-16-offering`, Elda's hen and her ask for Pip, with Accept and
  Refuse.
- **Choosing a target:** `1280x720-17-choose-target`, the healing touch hint and "Asked of you".
- **The composer:** `1280x720-18-miracle`, Make in sight.
- **The miracle given:** `1920x1080-19-miracle-given`, Rowan's card "Ash Lantern · 10%".
- **My own looks:**
  - the shrine with both statues and the dead well;
  - the statue card at 1080;
  - the signs at level 1;
  - the crows, candles and reach ring after the fix, at 720.

## IMPACT axes (docs/IMPACT.md §11, the "Step 3: power" row)

- **1. Builds:** the level caps a gift's share and how many people carry it. A miracle is a
  real weave (validated, registered); every god module looks powers up through `powerOf`.
- **2. Terrain:** statues and the well stand on open ground, never solid. A bolt needs a tree,
  and a struck tree stays struck.
- **3. Places:** two statues and the dead well by the shrine (in the wood), one on the green,
  one by the chapel. They are entities: no vale tile changed. Reach is measured from the shrine.
- **4. Characters:** every grown person sees signs, offers, asks and fears. Never a child for
  ominous signs or offerings; a child may be healed. Lyra brings nothing.
- **5. States:** fear, going without, open asks.
- **6. Devices:** computer only. Keys X and M; targets are clicked. Checked at 1920x1080 and
  1280x720.
- **7. Time:** might each hour and each morning; asks last 2 days; kept offerings after 1 day;
  a miracle rests 3 days; the light is night only; fear fades each morning; signs repeat for
  less within a day. Everything runs in `worldStep`, so it keeps the god's pace.
- **8. Claude:** `minds.js` uses offline lines first, a queue of 8 and 6 calls a minute, a 20 s
  limit and falls back on failure. Step 1 and 2 calls are unchanged.
- **9. Saves:** levels, signs, offerings, miracles and statues are saved. Step 1 and 2 saves
  load: renown is folded from faith, might starts at 10, older gifts are kept. A tampered save
  is cleaned of children and of kinds that do not exist.
- **10. Story branches:** answered and ignored asks, fear and refusals are recorded for step 5
  (betrayal) to read.

Docs:
- DESIGN §45 (45.1–45.8) is new, and the Esc line in §44.5 is updated.
- LORE §14 has a new part, "Rising, signs and offerings": the worn statues, and the dead
  well, which is not the square's living Wellstone well.
- IMPACT §11 has a new row.
- How to play has a new section, "Rising: levels, signs, offerings, miracles", the keys X and
  M, and the corrected level-1 numbers. Settings → Controls names X and M.

## Still weak

- **Bootstrapping is slow.** At level 1 nobody comes to the stones until someone has felt the
  god (through a gift and its telling), so the first signs wait for the first curious visit,
  which is 13–15h. This is by design, but a first hour may feel quiet.
- **Pace is untested on a real playthrough.** It was not timed to level 5; my estimate is
  roughly 8–12 game days.
- **Fear does little so far.** It holds back following and shows on the card. Step 5 is meant
  to use it.
- **Crows at the farthest zoom** are still small. They are clear from scale 2 up.
- **Night frame rate** at x4, headless, is the step 1 lighting cost; it is unmeasured on a real GPU.
- **Commit trailer.** Commits carry this session's own `Claude-Session` link
  (`session_015cac7ksRz9c2ZKikpe76rB`, from the harness), as in step 1, not the
  `session_015cac7jTiSNGMZZXmMKCaN8` line in the brief.

## Final head

`1730dbd71056e2185b63764043ed862e6f4ef83d` (all of step 3 and this report; the commits after it only write this line and the done marker).
