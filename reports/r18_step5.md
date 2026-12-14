# Round 18, step 5: warnings, betrayal, the temple destroyed

Branch `r18/god-5`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

## How to play step 5

The people you give power to can learn what you are. Some will want you gone. One may want
what you have.

- **The hidden warnings.** Seven things in the world tell the truth about you:
  - a dead priest's notes under the chapel floor;
  - a carving under your own altar slab;
  - an old grave behind the chapel, with seven names struck through;
  - a verse old Wenna half-remembers;
  - Pip's drawing of "the man in the stones";
  - a Lanternwright waystone by the way below, which the Bone Warden guards;
  - bones with your mark in a hollow off the Crown path.
- **How they are found.** People come upon them in their own days:
  - Aveline sweeping her chapel, Tobias chasing a boar, Hess following a deer track;
  - mourners at a funeral; a hunt at the Bone Warden's edge;
  - the watch following a pack's tracks into the wood the morning after a night raid;
  - someone kneeling at your stones; Wenna remembering when she hears of you.
  - Lyra and the curious find more. Children are never part of it.
- **What you see.** A notice when something is found, and the **Warnings found** list (top
  left). Click a row to look at it and to see who knows. Found things have a thin red ring in
  the world and can be clicked. You cannot stop a finding.
- **What finding does.** The finder thinks about it in their own way (the devout may deny it,
  the afraid take it worst). Their fear rises and their faith falls. They tell the people they
  trust when they meet them, and then the whole village talks.
- **Pushing back.** For someone who knows, kind words at the stones, a kind dream, a gift or a
  wonder ease the fear. Hard words or an ominous sign (crows, a door mark, a bolt) prove it.
- **Who they are.** Every grown person's card has **Who they are** (click to open): what
  drives them (desperate, devout, proud, afraid, ambitious, curious), what they need and want,
  and the good and the bad in them.
- **Betrayal.** A strong follower who is ambitious, afraid of you, or has learned the warnings
  may secretly decide to kill you and keep your power. You never see the plan, only tells:
  - a dream they refuse ("woke, and said nothing of your dream");
  - warm words at the stones that move nothing;
  - going back to look at a warning;
  - calling on someone quietly in the evening;
  - **Carries: a charm of iron and salt at the neck** on their card.
- **The night they come.** A red box (top left) says who is at your stones and how well the
  stones hold. You can:
  - take back what you gave them (they weaken at once);
  - press **Call your people** (loyal followers wake and come to stand);
  - use signs within reach: a bolt hurts and stuns, statues and wind stun, crows scatter
    their friends, the light blinds.
  - A weak betrayer tires and fails, and is known for it ever after. If a strong one breaks
    the stones with you in them, you are gone: **The stones are broken**, the story ends
    (✕ or Esc to look at the world, **Begin again** for a new god).
- **The village burns the shrine.** If enough of the village believes the warnings, Aveline
  (or Rowan, or the Reeve) gathers them at the chapel with torches, and they march on your
  stones (the red box again, with Look). You can:
  - call your people to stand in the way;
  - make signs to break their nerve;
  - speak kindly at the stones to one of the crowd and maybe send them home.
- **A god with no shrine.** If the stones fall, you live on:
  - held at level 2, with a smaller pool;
  - no pilgrims, no words at the stones, no signs; dreams still reach them.
- **Winning back a place:**
  - a devout follower may raise you a new altar by their door (a dream can ask it);
  - you can claim the statue on the green or by the chapel (its card, 20 might);
  - your people can raise the old stones again (the broken stones' card, **Ask your people to
    raise the stones**; they work by day).

## What the tester tried and what I fixed

One tester subagent, not trusting my report, played at 1920x1080 and 1280x720 (deviceScaleFactor
1), with keys and mouse for the god's acts and test hooks only to set up what takes days. It:
- spammed Call your people, Look and the HUD rows;
- took power away mid-fight and made signs during the fights;
- spoke at the stones to a betrayer and to the crowd, and sent dreams to plotters;
- saved and reloaded mid-betrayal, mid-burning, shrineless and after the ending;
- tried to draw children and Lyra into everything.

It saw no page errors and no console errors. It found 14 things:

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | With no shrine, the Signs panel offered every sign and showed the raw level; a click said only "Not now" | Every sign refused with "You have no shrine…", and the held level shown | `finding 1`; check "no shrine: every sign refused" |
| 2 | Behind the ending, X, M, Space and 1–3 still worked | Only looking around and Esc while the god is gone | check "behind the ending" |
| 3 | "(found it)" never showed in a warning's "Who knows" | Read the person's mark for that warning | check "Hess (found it)" |
| 4 | The HUD row's "N know" went stale | The refresh key counts each warning | check "the HUD row counts…" |
| 5 | A betrayer striking the stones still told the smooth lie | At the stones to break them, they speak openly (`OPEN_WORDS`; Claude is told so) | `finding 5 and 6` |
| 6 | The offline lie answered "Do you mean me harm?" with "Of course I will" | A question gets a denial (`lieFor`) | `finding 5 and 6` |
| 7 | "They mean" for Bram, "their door" for all; "Tilly struck until Tilly…" | The game's own pronouns; the sentence rewritten | `finding 7` |
| 8 | An altar asked in a dream was never built if its maker was raising the stones | The altar comes first | `finding 8` |
| 9 | Each click on Call your people wrote another log line | Called and coming: "They are already coming", no new line | `finding 9` |
| 10 | Saving mid-danger dropped it silently and forgot those called | A log line says what happened; the called stay called (saved) | `finding 10` |
| 11 | A betrayer and the crowd made small talk mid-fight | No ambient lines or chats on a `god-betray/burn/defend` road | (looked at) |
| 12 | Someone in the burning crowd answered kind words as a pilgrim would | They answer as one of the crowd (`CROWD_ANSWERS`; Claude is told) | `finding 12` |
| 13 | `heard()` could mark a child; a save could keep a child teller or a false "found" | Refused for a child; dropped or turned to "heard" on load | `finding 13` |
| 14 | After the end, Continue goes back to the ending | Left as it is: the ending is saved on purpose (a betrayer's win is the game over the author asked for); New game starts a new god | — |

Fixed before the tester, from my own screenshots and runs:
- The notice for Wenna's verse read "Wenna found wenna's half-remembered verse…", once for each
  hearer. It is now one line: she sang it, and these heard her. Nobody is told what they already
  know.
- Warning cards were Title Cased.
- The danger box squeezed "Call your people" into a column.
- The ward was below the fold at 720; it is now with the first facts on the card.
- The crowd prayed and left offerings while burning the stones.
- The stones gave no sign of fire or blows: there are now flames, a flare when struck, embers
  and smoke.
- The level line said "The highest level" while held at 2, and might stayed above the lower cap.
  Offerings lay on burned stones.
- Nothing could be given, sent, dreamed or signed once the god is gone.
- The check found two child-safety gaps in the village's own gossip: warning news reached Pip as
  a witness and by spreading. News of what the god is (`adultsOnly`) now never reaches a child,
  by any path.
- News re-rendered every open card, pulling a statue's buttons from under the mouse.
- A step 4 test pinned `.god-raid-box`'s own rule, so the danger box now has a rule of its own.

## Checks

| Check | Result |
|---|---|
| `npm test` | **1973/1973 pass** (1942 after step 4, + 31 in the new `tests/r18_god_step5.test.mjs`) |
| `tests/r18_god_step5.test.mjs` (new) | 31/31, listed below |
| `npm run build` | ok, `dist/index.html` 5043 KB |
| `node scripts/smoke.mjs` | PASSED |
| `node scripts/r18_god_check.mjs` | **PASSED**, 116 checks at 1920x1080 and 1280x720 (steps 1–4, + 18 step 5 checks at each size) |

What the new test file covers:
- **Backstories:** every grown person and Lyra, none for a child; trusts only the grown; all
  the leans are present.
- **Each warning by its own route:**
  - the notes by standing near them at work;
  - the carving kneeling at the stones;
  - the grave at a funeral;
  - the waystone on a hunt, never on an errand while its guardian lives;
  - Wenna's verse remembered and sung (and heard);
  - the drawing and the bones on errands of their own (a raid sends the watch);
  - never a child on an errand or as a finder.
- **A find:**
  - moves fear and faith by nature;
  - makes a notice and a thought;
  - is told to the trusted only when they meet;
  - hearing it frightens and costs faith.
- **Pushing back** by words, dreams, signs and gifts.
- **Betrayal:**
  - a plan forms from its causes, and is hidden;
  - the tells: a refused dream, the lie, the visit, the allies and the call, the ward;
  - a weak betrayer fails and never follows again;
  - a strong one wins: the game is over and the world stops;
  - taking the gift back, defenders and a bolt turn one;
  - a stand-in Claude decides in the band, knows the plan for the lie, and names only real
    allies.
- **The burning:**
  - belief, the leader, gather, march, burn, the stones fall;
  - the limits: level 2, pool 45, no signs, no pilgrims, no words, dreams yes;
  - defenders, signs and words break the crowd.
- **Winning back:** an altar (a dream asks it), a statue for might, the stones raised.
- **Saves:** step 5 round-trips; step 1–4 saves load with none of it; a child never in a
  warning or a plan, whatever a save says.
- **Offline:** a quiet week; the step 5 tester's findings; adults-only news.

The new browser checks (each at both sizes):
- **A warning:**
  - found on Hess's errand, with the notice;
  - told to Tobias when they meet, and village news;
  - its card with who knows and "(found it)", the HUD row's count the same.
- **A betrayer's tell:** the ward on Rowan's card and no plan anywhere on it.
- **A weak betrayal:** Tilly at the stones (the danger box); **Call your people** clicked;
  the fight watched; she fails and the god lives.
- **The burning:** the crowd gathers (the box, Look); they march and burn; the stones fall;
  level 2, pool 45.
- **No shrine:** the broken stones' card clicked; "No shrine" in the HUD; X: every sign
  refused, the held level shown.
- **The ending:** a strong Rowan breaks the stones; the ending; keys behind it do nothing;
  Esc closes it.

## Numbers

- **The fight at the stones**, headless with the real rules (one run each, no chance in it).
  The hold counts two loyal followers.

  | Betrayer, against | Outcome |
  |---|---|
  | 25%, ward, alone, vs level 3 | spent in 49 s (hold 59/150 left) |
  | 25%, ward, two allies, vs level 3 | spent in 49 s (19/150 left) |
  | 50%, one great one, ward, vs level 3 | **won** in 37 s |
  | the same, gift taken back | spent in 49 s (14/150 left) |
  | the same, two defenders at 50% | failed (yielded) in 34 s |
  | 100%, three great ones, a soul, ward, an ally, vs level 4 | **won** in 18.5 s |
  | the same, gift taken back | **won** in 25 s |
  | the same, gift taken back, two strong defenders | failed in 23.5 s |
  | the same vs level 5, gift back, a bolt, two defenders | failed in 14.5 s (146/220 left) |

  So: a weak betrayer fails on their own, and a middling one is stopped by taking the gift back
  or by two followers. A vessel of three great ones breaks a level-4 god unless it sees the
  tells in time and has strong people to call.
- **Warnings:**
  - LIFE_RATE 0.07 a day for each finder, x (0.5 + curious) x (0.5 + 0.2 x level), at most 2
    errands a day;
  - standing near one, 0.02 a second.
  - In the browser runs at level 5, four to five of the seven were found by day 4 to 5, and the
    village's talk took a warning to 10–18 people within a day or two.
- **Fear:** 9 x weight for a find (weights 1–3; x up to 1.8 for the afraid, half for the devout
  faithful); 2 + 2 x weight for hearing it.
- **The burning:**
  - it gathers when half the grown village believes and their fear averages 30+;
  - 50 s at the chapel, then the march;
  - nine burners take the stones down in about 12–15 s with nobody standing;
  - two defenders and crows broke a crowd in the tests.
- **Claude:** one call each for a find's thought, the decision to betray, the allies, the lie,
  and the burning, all through the minds' budget (6 a minute, a queue of 8). Offline lines come
  first.
- **Build:** 5043 KB (+83 KB since step 4).

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- `1920x1080-30-warning-found`: Hess at the bones in the wood; the notices; the Warnings found
  list. This is where the verse notices were fixed.
- `1920x1080-31-warning-card`: the bones' card (the text, Who knows: Hess, Tobias), and the
  whisper "Tobias. Not here. I found something… about the old stones."
- `1280x720-32-tell-ward`: Rowan's card, with Who they are open. This led to the fix that put
  Carries with the first facts.
- `1280x720-33-betrayal-fight` and `1920x1080-33`: the danger box ("Tilly at your stones · The
  stones hold: 94% · Tilly 43% · 3 stand for you"), with Bram's "Get away from the stones!". The
  first run's camera followed Rowan; the check now clicks Look.
- `1920x1080-36-burning` and `1280x720-36-burning`: the crowd at the stones with "Break it!",
  "They are burning your stones · The stones: 92%". The first run showed the crowd praying (fixed)
  and the box's buttons in a column (fixed).
- `1280x720-37-no-shrine`: the broken stones' card and "No shrine: held at level 2…". The first
  run showed "The highest level" and might 160/40 (fixed).
- `1280x720-37b-no-signs`: every sign greyed with "You have no shrine…". The subtitle was Title
  Cased (fixed after this shot).
- `1920x1080-38-ending`: "The stones are broken. Rowan came in the night…", Begin again and Look
  at the world.

## IMPACT axes (docs/IMPACT.md §11, the new "Step 5" row)

- **1. Builds:**
  - A betrayer's strike and fight health read their gift, vessel, souls, ward and allies, and
    taking the gift back weakens them at once.
  - Defenders' harm reads their gift and vessel.
  - A god with no shrine is held at level 2, with pool 45.
- **2. Terrain:**
  - The warning things stand on open tiles (one indoors in the chapel); no tile changes.
  - Every errand, defender, crowd and betrayer walks (`vl:god-*`).
- **3. Places:**
  - The seven warnings, the chapel as the gathering place, and a new seat (`god_seat`: an altar
    or a claimed statue).
  - The vale keeps its coordinates.
- **4. Characters:**
  - Every grown person has a backstory.
  - Never a child: no errand, find, telling, warning news (`adultsOnly`, through every path of
    the village's gossip), plan, ally or crowd, whatever a save says.
  - Lyra finds more and tells whom she trusts, but never plans, allies or joins a crowd.
  - Real pronouns.
- **5. States:**
  - A person: knows a warning (found or heard), believes it; plotting by stages; exposed.
  - The burning: gather, march, burn, fell, broke.
  - The god: shrineless, a seat, raising, ended.
- **6. Devices:** the HUD list and danger box, card sections, the broken stones' and statue's
  acts, and the ending. Keys and mouse at 1920x1080 and 1280x720; computer only.
- **7. Time:**
  - Errands are two-hour windows from day 2, and tellers last 3 days.
  - Plans move a stage a day and strike at 1–4 at night; a fight lasts at most 50 s.
  - The burning: the question at 17–21, 50 s at the chapel, at most 120 s burning, 2 days' rest.
  - An altar takes 10–13; raising the stones is day work.
- **8. Claude:** one call for each decision listed under Numbers. Offline rules and lines come
  first, a stand-in Claude is tested, and the game decides what happens.
- **9. Saves:**
  - Saved: warnings, betrayal (with those called), the burning, the stones, the seat, the ending.
  - Mid-danger loads say what happened.
  - Step 1–4 saves load with none of it.
- **10. Story:**
  - The god can now die (a betrayer) and lose its shrine (not a loss).
  - Step 6 reads `ended`, the seat, and who knows what.

DESIGN §47, LORE §6 (a note) and §14 ("What the old places remember": Brother Anselm, keeper
before Mother Rhoswen; the verse; who they are to a god; the stones burned), IMPACT §11 and How
to play ("Warnings, betrayal, and the stones burned") are in step.

## Final head

`abcc258c52eb92f1857548a967a061c0f57080a5` (all of step 5 and this report; the commits after it only write this line and the done marker).

## Still weak

- The fight at the stones is the game's own contest (hold, strike, harm, stun) shown on the
  bodies (health, sparks, shouts), not the combat system's blows. People stand and strike; they
  do not swing weapons at each other.
- Warnings are found fast at level 5: four or five of seven by day 4. That is fine for a loud
  god, but a long game finds them all within a week or two. The rates are named constants
  (`LIFE_RATE`, `NEAR_RATE`) if the author wants it slower.
- The living village fights the checks: wolves down a finder in the wood, villagers walk off
  before they meet, and a raid of its own is already on. The browser check now sets those up
  (wakes, heals, one tick of the meeting), and the unit tests cover the logic.
- A plan's tells are subtle at 1280x720 when the left panel is full: the Warnings found list
  sits below the fold (it scrolls).
- After the ending, Continue returns to the ending. That is deliberate, and New game starts a
  new god.
- The commit lines carry this session's own link (`session_015cac7hT3D2rBjYM2kQUP66`, from the
  environment's attribution notice), not the one in the step's brief.
