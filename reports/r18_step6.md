# Round 18, step 6: taking a body

Branch `r18/god-6`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

## How to play step 6

All along you wanted one thing, and nobody may know it: to take a living body and live as them.

- **Who can hold you.** Only a *full vessel* can: someone who has helped kill all eight great
  ones.
  - The gold Vessel bar on their card stands at 100%.
  - Below that, the card says how many great ones are still to go.
  - The line under your power names every full vessel ("Full vessel: Rowan (could hold you)").
- **Take this body.** A full vessel's card says what that means, and offers **Take this body**.
  You pour yourself into them while the world holds still for a few seconds, and you see their
  last thought.
- **Whether you get in.** The game decides, by a rule you can learn:
  - **They must believe in you wholly:**
    - they follow you;
    - their faith is whole;
    - they are not afraid of you;
    - the warnings have not put doubt in them;
    - they do not mean you harm.
  - **Nothing they carry may ward them.** Their card shows it under "Carries":
    - a betrayer's iron and salt;
    - a rowan twig and a nail sewn into a hem (sharp people make one once they learn what the stones are);
    - Mother Aveline's chalk blessing, which she gives the people she trusts once she knows.
  - You never see their faith as a number in any of this.
- **If you get in: the dawn, then their life.**
  - You watch the dawn come up in their home: their family, Lyra at her bench knowing nothing,
    your faithful who will find the stones quiet. When Claude is reachable it may write the
    last lines.
  - Then **Live as them**. You wake in their body with the old player controls:
    - **W A S D** walk;
    - **a click or J** swings (their weapon: the watch's spear, Bram's hammer…);
    - **1** casts the gift you gave them, now at your full strength;
    - **C** opens the sheet, **T** talks, **N** opens the map.
  - Their name, look and health are yours. The god's view and powers are gone, and the shrine
    is quiet.
  - **People notice**, a little more every day: first family and friends, soonest those who
    know the warnings.
    - It shows in the corner ("Mira has begun to wonder about you"), in what they say to your
      face, and in how they answer when you talk to them.
    - In the end some of them *know*. They are afraid, and they tell the people they trust.
  - Nobody walks with you while you wear them.
  - If the body dies, that person is dead for good. You fall back into your stones, with your
    view back, and may try another full vessel one day.
- **If they refuse you: thrown out.**
  - You tear every scrap of your power back out of them at once, and they know what you are
    now.
  - Then they come for your stones. Either they go straight up, or they first stand on the
    green and tell the village what you are, and the village may come too, with torches.
  - The red box (top left) says so. You can:
    - **send your followers after them**: on the turned person's card ("Send your people against …"), or on a follower's card ("Send against…"). Each decides whether to go, and they fight where they catch them;
    - **Call your people** to the stones;
    - **use the signs within reach** (a bolt hurts and stuns them, on the road too).
  - Alone, a full vessel breaks the stones with you in them, and your story ends. Three strong
    followers, or a few followers and a bolt or two, beat them back.
  - Lyra, refused, will not come for you; she wants nothing more to do with you.
- **Children** are never taken, sent, or drawn in.

## What the tester tried and what I fixed

One tester subagent, which did not trust my report, played at 1920x1080 and 1280x720
(deviceScaleFactor 1) for about 20 minutes. It used keys and mouse, and test hooks only for the
kills, faith, fear and the clock. It:
- spammed Take and Live;
- pressed every key during the pouring and the dawn;
- saved and reloaded mid-pour, at the dawn, while living, mid cast-out and mid road fight;
- tried every key while living, talked to the family, and died in the body;
- tried Lyra and a child;
- sent the same follower twice, and sent a hurt one and a believer;
- let the one who turned both win and lose.

It saw no page errors and no console errors. It found 12 things:

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | T talked to the body you wear (Rowan answered himself) | The worn person is never a talk target | `tester 1` |
| 2 | The stranger's People and companions ran inside the body: "Ask Rowan" to himself, Lyra joined and called him "Traveler", the "Walking alone" card | Nobody walks with you in a body: `party.invite` refuses; People (Tab, the menu) says to talk to them instead; the companion card hidden | `tester 2` |
| 3 | After a reload the body wore the stranger's sprite | Their look and name are kept on the body every step | `tester 3` |
| 4 | Dying in the body gave the stranger's permadeath memorial, with Rowan coming to rescue himself; once, the stranger's magic lesson popped up | The body's death is the god's (`bodyDied`: the person dies, the god falls back into its stones); the worn body never comes to a rescue; no stranger's lessons in a god game | `the body dies…`, `tester 4` |
| 5 | God cards opened behind the dawn, and the gift could be taken back there | A veil under the dawn and the pouring; the god's clicks stop while they are open | `tester 5 and 9` |
| 6 | Power could be given to someone who had just thrown you out | `canEmpower` refuses (`turned`) | `tester 6 and 7` |
| 7 | One who turned showed "0 great ones more" | No vessel note for them | `tester 6 and 7` |
| 8 | Lyra thrown out: the scene promised a betrayer who never came | The scene says what they really do (Lyra will not come for you) | `tester 8` |
| 9 | The HUD's full-vessel line stayed up during the dawn | Hidden once a body is taken or someone has turned | `tester 5 and 9` |
| 10 | "Their faith" for Tobias; "how they look at me" for Rowan | The person's own pronouns (`causeWords`, the noticers' thoughts) | `tester 10` |
| 11 | "Captain Rowan Vale" in the load toast and the memorial | The short name; the memorial is gone (see 4) | looked at |
| 12 | Reloading mid cast-out drops the "Thrown out" scene | Left as is: the plan, the danger box and the card all carry on | — |

Fixed before the tester, from my own screenshots and runs:
- The living HUD said "Traveler"; it now shows the name you wear.
- An old bubble hung over the body.
- "Take this body" was still offered after a cast-out.
- "Walking into the wood in the night" showed at 11 AM.
- A betrayer (step 5) no longer found the god once the stones were broken and no seat was won;
  it goes to the broken stones again.
- Signs did nothing to a fight on the road.
- A full vessel that turned was unstoppable at first (it broke the stones through three
  chasers). See the numbers below.
- The danger box redrew its buttons under the mouse mid-fight (a click lost in the browser
  check); only its words change now.
- After the tester:
  - the cast-out scene was drawn before the turn, so it said Tobias "will not come" while he
    came;
  - the full-vessel line ran under the people panel at 720.

## Checks

| Check | Result |
|---|---|
| `npm test` | **2007/2008** on the last full run (1973 after step 5, + 35 in the new `tests/r18_god_step6.test.mjs`). The one failure is a step 5 chance flake (see below); the run before failed a different old flake (round 16's Leech weave), which passed 3 of 3 on its own |
| `tests/r18_god_step6.test.mjs` (new) | 35/35 |
| `npm run build` | ok, `dist/index.html` 5088 KB |
| `node scripts/smoke.mjs` | PASSED |
| `node scripts/r18_god_check.mjs` | **PASSED**, 148 checks at 1920x1080 and 1280x720 (steps 1–5, + 16 step 6 checks at each size) on the last run |

The flakes, none in step 6 code:
- `candles at the stones … awe for the faithful` (step 3's test) fails about 1 run in 5. Since
  step 5, a sign can make Wenna remember her verse (a random roll in `warnings.remember`), and
  that costs her faith.
- In the browser check, step 5's "a strong betrayer broke the stones" failed in 2 of 6 runs at
  one size, and "someone asleep at night can be sent a dream" in 2 runs at 1280. Both passed in
  the last two runs. The living village moves people; the check now prints why if the first one
  fails.

What the new test file covers:
- **When:**
  - only a full vessel, never a child, never the dead;
  - the card's words, and no faith number in the step 6 view.
- **The rules:**
  - success with full belief and nothing warding them;
  - each refusal cause on its own (not a follower, faith, fear, doubt, a plan, a ward);
  - the three wards, and the blessing's three days.
- **The attempt and the dawn:**
  - the world holds;
  - the offline last thought;
  - the dawn reads what happened.
- **The body:**
  - name, look, the vessel's health, the weapon, Lightning in slot 1 at full strength (3x);
  - speed, healing and strength through the stat pipeline;
  - the worn one hidden, silent, carried;
  - dawn at home;
  - no gifts and no prayers while living;
  - its death sends the god home.
- **Saves:**
  - in the body;
  - at the dawn;
  - mid-pour;
  - nothing grows over two loads;
  - step 1–5 saves load with none of it;
  - a child in any of it is dropped.
- **Noticing:**
  - over days, the warned soonest;
  - a word to your face;
  - "knows" frightens and spreads;
  - the talk brief and the offline line.
- **Cast out:**
  - the take-back, total;
  - strike or rouse (the village hears and gathers);
  - sending followers, never a child or a believer;
  - held on the road;
  - both outcomes, and the god's ending.
- **A stand-in Claude:**
  - the last thought and the dawn's closing lines, through the minds' budget;
  - the betrayer's strike or rouse;
  - a follower's go;
  - the verdict never changed by Claude.
- **The tester's findings**, one test each.

The new browser checks (each at both sizes; test hooks only for the eight kills and the faith):
- **Taking Rowan:**
  - a full vessel's card and the HUD line;
  - the pouring;
  - the dawn;
  - keys do nothing behind it;
  - **Live as Rowan** clicked.
- **In the body:**
  - his HUD, his name and look, the god's screen gone;
  - WASD walks;
  - clicks kill a wolf;
  - 1 casts Lightning;
  - C opens the sheet;
  - Mira notices over four mornings and says so;
  - saved, reloaded, still Rowan.
- **Cast out (Tobias):**
  - the scene and the take-back;
  - he comes, and the danger box says so;
  - three followers sent after him from his card with the mouse;
  - the fight ends (he was beaten back in both runs).

## Numbers

- **The rule:** full vessel 100; faith ≥ 90; fear < 25; doubt = a warning known with fear ≥ 10.
  The blessing lasts 3 days; the pouring takes 4.5 real seconds.
- **Noticing:**
  - each morning, by closeness: kin 12, trust 8, any other who knows a warning 4;
  - x (1 + 0.25 per warning known);
  - +0.12 a second within 90 px, +3 at the first meeting of a day;
  - stages at 20, 50 and 80;
  - at "knows": fear +20, and +15 to everyone they trust.
- **Cast out:**
  - fear +40;
  - rousing takes 1 game hour, then fear +12 for every grown person who hears;
  - a cast-out vessel is *shaken*: the great ones count half in its strike and fight health;
  - chasers harm x2;
  - its blows back on the nearest chaser: strike x 0.5 a second (they run at 35%).
- **Headless, a full vessel thrown out, level-5 god** (one run each):

  | Against | Outcome |
  |---|---|
  | nobody | breaks the stones (about 33 s) |
  | one follower at 50% strength | breaks them; the follower runs |
  | three followers at 25% | break them; all run |
  | three followers at 50% | break them (226/756 left) |
  | three at 100% | **beaten back** (17 s) |
  | two at 50% and two bolts | **beaten back** (20 s) |
  | three at 50% and a bolt | **beaten back** (20 s) |
  | a level-3 god, nobody | breaks the stones (24 s) |

  So a turned full vessel wins unless the god uses both its people and its signs, or has very
  strong people.
- **Claude**, one call each through the minds' budget (6 a minute):
  - the last thought;
  - the dawn's closing lines;
  - a noticer's word, once a day each;
  - strike or rouse;
  - a follower's go or refuse.
- **Build:** 5088 KB (+45 KB since step 5).

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- `1280x720-40-full-vessel`: Rowan's card at Vessel 100%. The first run's HUD line ran under
  the people panel; it is shorter now.
- `1920x1080-42-dawn`: the Dawn ("In the guardhouse, Rowan opens his eyes…", Lyra at her bench,
  "You are Rowan now.", Live as Rowan). The first draft said "In Guardhouse".
- `1280x720-43-living` and `1920x1080-43-living`: Rowan in the guardhouse at 6 AM, his HUD
  (378/378), Lightning in slot 1, "Live as Rowan. Nobody must know." The first run showed
  "Traveler", the full title in the quest line, and an old bubble over him (all fixed).
- `1280x720-46-noticed`: on the green, "Bram / Mira / Alder / Wys has begun to wonder about
  you", Mira at his side, "Talk to Mira".
- `1280x720-47-cast-out` and `1920x1080-47-cast-out`: Thrown out, "his faith is not whole",
  "Tobias is coming for your stones". One run said he "will not come for you" (fixed).
- `1920x1080-48-sent-against`: Tobias's card with "Send your people against Tobias", "Going
  after Tobias: Bram, Hess, Wys", and the danger box. The first run still showed "Take this
  body" on him (fixed).

## IMPACT axes (docs/IMPACT.md §11, the new "Step 6" row)

- **1. Builds:**
  - In a body you have the stranger's build in their skin: the stat pipeline re-based on their
    body (health with the vessel, the weapon's might);
  - the gift at full strength (a weave in slot 1 at 3x, or a body gift through `god_body`);
  - a cast-out is shaken (half the great ones in this fight); chasers hit x2.
- **2. Terrain:** the body walks every ground as the stranger did; chasers and the one who
  turned walk (`vl:god-chase-*`, `god-rouse-*`, `god-betray-*-held`).
- **3. Places:** their home at dawn, the green for rousing; the vale keeps its coordinates.
- **4. Characters:**
  - any grown full vessel can be tried; Lyra, if refused, does not turn;
  - never a child, whatever a save says;
  - the worn person stays in the world, hidden and silent;
  - kin, the trusted and the warned notice.
- **5. States:**
  - pouring, taken (the dawn), living (`godEye` false), lost (the body died);
  - cast out (rousing, moving, the road fight), chasing;
  - noticing stages; warded.
- **6. Devices:**
  - the card's note and Take this body, the HUD line;
  - the scenes (✕, Esc, a veil);
  - the send-against buttons;
  - in the body, the stranger's keys and mouse;
  - all at 1920x1080 and 1280x720, computer only.
- **7. Time:** the dawn sets 6:00; noticing runs each morning and while near; rousing takes
  1 hour; a cast-out gives up after half a day; a blessing lasts 3 days.
- **8. Claude:** one call for each decision listed under Numbers. Offline first; the game
  decides; a stand-in Claude is tested.
- **9. Saves:**
  - `possession` and `betrayal.chases`;
  - in the body, at the dawn, mid-pour;
  - step 1–5 saves load with none of it;
  - the body's death is never the stranger's permadeath.
- **10. Story:** the god's aim reached, refused (and perhaps the god's end), or lost with the
  body. Steps 7–10 can read `god.living`, `possession.notice`, `castOuts` and `lost`.

DESIGN §48, LORE §14 ("Taken at the stones"), IMPACT §11 and How to play ("Taking a body")
are in step.

## Final head

`ee216736ee4bd1b157e62157d45503a35a256d8e` holds all of step 6. The commits after it only write
this report and the done marker.

## Still weak

- Living in a body is the stranger's game in their skin:
  - the sheet shows level 1 and no XP is earned;
  - the stranger's opinions of "you" still exist under the surface: Talk is told who you are to
    them, but the old relationship numbers are the stranger's;
  - People is closed while living rather than rewritten for the life you wear.
- The fight with the one who turned is the step 5 contest (hold, harm, stun), shown on the
  bodies; people do not swing weapons at each other.
- Reloading mid cast-out drops the "Thrown out" scene; the danger box and the card carry on.
- The flakes listed under Checks: two from earlier steps' chance and the living village; none
  in step 6's code.
- The commit lines carry this session's own link (from the environment's attribution notice),
  not the one in the step's brief.
