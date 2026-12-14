# Round 18, step 4: the great ones

Branch `r18/god-4`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

## How to play step 4

You cannot live in a body yet: nobody could hold you. A body that has killed a great one can
hold more. So you send your people against them.

- **Sending someone.**
  - Open the card of a follower (or a believer) who carries your power. Under **Send
    against…** is each great one you know of, with its level. You know the ones within your
    reach, and all eight from level 4.
  - Or name it to them at the stones, or in a dream: "Go and kill Greyjaw." A warning ("don't
    go near Greyjaw") never sends anyone.
  - Children are never sent. Lyra lives for herself, so nobody sends her.
- **They decide.** Faith, the share you gave, what they have already killed, their nature (the
  watch and the hunters are bolder, the fearful are not), their fear of you and their wounds
  all count. Some say no; you see what they think.
- **The road.**
  - If they go, they take their gear from home (the watch's spear, Hess's bow, Bram's hammer).
  - A friend may come with them.
  - They **walk** there on the real roads. Follow them with F; speed time up with 3.
  - Greyjaw only comes out at night, so at his den they wait for dusk.
- **The edge.** At the edge of its ground they stop. The **Hunts** list (top left) and the
  great one's card (click it, or a hunt's row) let you:
  - speak to it;
  - send them in now (**Go in now**), or let them go in after a while;
  - **Call them back**.
- **The fight.** It is fought by the game's own combat, and they are your champions:
  - The more of you they carry, the harder they hit and the less its blows hurt.
  - Friends fighting together cover each other.
  - Who can win:
    - One person with a little of you loses.
    - One at 100% can beat the lower great ones.
    - Two at 50% can beat the Mother of Slimes.
    - Someone who has already killed great ones can beat the higher ones.
  - You can still act: give more power, or a healing touch if they are in your reach.
- **Wounds and death.**
  - Badly hurt, they may run (their nature decides).
  - Left lying alone on its ground, they die. That death is real: a body, a funeral, their
    family's grief and fear of you, and everyone's faith falls a little.
- **Its soul.** When a great one is nearly beaten, its soul shows. Choose **Take its soul** or
  **Let it be**; if you say nothing, they decide. Nobody takes a man's soul without your word.
- **Vessels.** Each great one they help kill makes them a bigger **vessel**:
  - the gold bar on their card, 12.5% for each great one;
  - more health and might of their own;
  - a soul gives them that great one's power in their fights.
- **Varek is a man.** Beaten, he yields and walks off his hill. If his soul is taken, he dies,
  and that is a killing, with everything that follows.
- **Speaking to a great one.** Type on its card: one message, one answer, in its own way.
  - Varek bargains like a trader with a grievance.
  - Greyjaw thinks like a wolf.
  - The Mother of Slimes is only hunger; the Lake's Hum hums.
  - The Bone Warden guards the way below; the Iron Shepherd keeps its fold.
  - The Hollow Stag is wind; the Thundercrown only tolls.
  - Some offer a bargain for some of your might: a truce, passage, or leaving the village
    alone. Choose **Accept** or **Let it go**.
- **Raids** grow as you rise and as the village fears you.
  - A few times a week a raid comes out of a great one's land: bandits from the hills, the
    dead from the ruins, slimes from the quarry pools, or Greyjaw's pack.
  - There is a warning first (a horn, a dog, the watch shouting) and a red box at the top left
    with **Look**.
  - Those your power saves come to believe; those it hurts by mistake fear you.
  - If nobody stands, the raid takes what it came for (the Kettle's stores, a field, a hen, or
    a grown person wounded; never a child).
  - A great one you killed, or made a bargain with, sends no raids.

## What the tester tried and what I fixed

One tester subagent did not trust my report. It played at 1920x1080 and 1280x720
(deviceScaleFactor 1) with keys and mouse:
- sent people against every great one, including the three far ones and Greyjaw by day;
- spammed Send, called back mid-fight and took power away mid-fight;
- spoke to every boss with empty, 600-character and emoji text and spammed Enter;
- took bargains with and without might;
- ran raids during hunts and ran x4 at night;
- saved and loaded mid-hunt, and loaded step 1–3-shaped saves.

It saw no page errors, no console errors and no alert or confirm. It found 12 things:

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | Every save and load grew a hunter's health (the vessel added again on top of the saved health; a mid-fight body kept for good) | Each person's own numbers are kept and saved (`hunts.bases`); a load sets them back, then adds the vessel and the road's gear once | `finding 1` |
| 2 | "Don't go near Greyjaw", "go home to your mother" and "go to the lake" started hunts | Only a great one's own name, as whole words, with an act, and never in a warning | `finding 2` |
| 3 | The HUD showed only the newest 4 hunts, so a soul prompt went unseen | Every hunt in hand is listed (scrolling), a waiting soul first | `finding 3` |
| 4 | "Call them back" counted as a loss: "goes home wounded" at full health, and a day's lockout | The outcome is "called", with no lockout; the fallen are carried out; "wounded" only for the hurt (the same for "spent") | `finding 4` |
| 5 | Varek spared was reported "killed", "dead", with "its soul" | "He yielded and walked off" in the log, the thought and the card ("Beaten"); "his soul" | `finding 5 and 6` |
| 6 | The faithful took Varek's soul when the god was silent | A person's soul is never taken without the god's word | `finding 5 and 6` |
| 7 | "The the dead from the ruins…", "The Greyjaw's pack…" | The raids' sentences are built from the names as they stand | `finding 7` |
| 8 | Grief read only the dead person's own family list (empty for most adults) | Family on either side of the bond (`kinOf`) | `finding 8` |
| 9 | Long words were clipped; the card's subtitle was Title Cased; "The Mother of Slimes" mid-sentence; Varek was "it" | Wrapping, sentence case, "the Mother of Slimes", "speak to him" | `finding 9 and 10`, looked at |
| 10 | The raid box at 720 was squeezed into a narrow column | Two lines: the title with Look, then what is coming | `finding 9 and 10`, looked at |
| 11 | The Thundercrown with a lightning gift was a near-stalemate | The fight limit is 300 s (was 480), and the log says the great one shrugs off the gift | — |
| 12 | x4 at night ran at about half the frame rate headless | Not step 4: night lighting, as in steps 1 and 3 (the step's own work is under 0.4 ms a world step) | — |

Fixed before the tester, from my own screenshots and runs:
- A follower at an arena's edge wandered back to the village while waiting. There is now a
  `hunt` activity in which they stand and watch.
- A weak hunter cast from just outside the arena, where the boss cannot follow, and the fight
  never ended. Hunters now fight on its ground.
- A god game gave the stranger's XP for a boss ("3 points to spend"). That is stood down.
- Boss adds chased the presence at the shrine. They chase whoever fights the boss instead.
- Grammar fixes ("Rowan stands", "the Mother of Slimes' ground").
- The hunt log now shows its newest lines.
- Settings' key line had a quote that broke the file.

## Checks

| Check | Result |
|---|---|
| `npm test` | **1942/1942 pass** (1909 after step 3, + 33 in the new `tests/r18_god_hunts.test.mjs`) |
| `tests/r18_god_hunts.test.mjs` (new) | 33/33, covering everything listed below this table |
| `npm run build` | ok, `dist/index.html` 4960 KB |
| `node scripts/smoke.mjs` | PASSED |
| `node scripts/r18_god_check.mjs` | PASSED at 1920x1080 and 1280x720 (86 checks): everything from steps 1–3, and the new step 4 checks listed at the end of this section |

What the new test file covers:
- **Setting out:**
  - by choice and by refusal;
  - never a child, Lyra, someone with no gift or someone who does not follow;
  - which great ones the god knows, by level;
  - Claude within the game's bounds (a stand-in);
  - urging by words and by a dream.
- **The road:** gear from home, a walk with no jumps, waiting at the edge.
- **The fight:**
  - a low share loses, three runs out of three;
  - a strong share wins, by blows through `combat.damage`;
  - a group of two at 50% wins where one at 50% loses;
  - a grown vessel beats the Bone Warden, which a fresh one cannot;
  - the fallen die, and their family's faith and fear move;
  - the fearful flee and live.
- **Vessels:** growth and souls taken at the god's word; a soul's power in a follower's fight;
  the nearest decides when the god is silent.
- **Varek:** yields when beaten, or is killed through the murder system when his soul is taken.
- **Boss talk:** in character, offline; a bargain offered, refused without might, paid and kept;
  a stand-in Claude bounded (the Mother cannot bargain; never under the price).
- **Raids:**
  - chance and size by level and fear;
  - warning, then raid, then taking;
  - faith for the saved and fear for the hurt, never a child wounded;
  - a beaten or bargained boss sends no raids;
  - the rumor kinds.
- **Saves:** step 4 round-trips; step 1, 2 and 3 saves load.
- **The tester's 10 fixable findings.**

The new browser checks:
- Send against… with the mouse;
- the hunt in the HUD;
- following him at x4 along the road (largest step 53 px in 0.25 s at x4: walking);
- speaking to the Mother of Slimes by typing and Enter (it answers in hunger, no bargain);
- Go in now; watching the fight;
- Take its soul clicked when it shows; the fight won;
- the vessel on his card growing from 12.5% to 25%;
- a raid's warning in the HUD (a horn), then the raiders out of the hills, with Look.

## Numbers

- **Who wins**, measured headless with the real world, combat and boss brains (5 runs each;
  W won, L lost, d died, f fled):

  | Hunt | Result |
  |---|---|
  | Rowan at 10% vs the Mother of Slimes | L L L L L (flees) |
  | Rowan at 25% or 50% vs the Mother | L x5 (flees) |
  | Rowan at 100% vs the Mother, Varek, the Lake's Hum, Greyjaw | W x5 each |
  | Rowan at 100% vs the Bone Warden, the Thundercrown | L x5 (dies) |
  | Rowan and Hess at 50% vs the Mother | W W L W W |
  | Three at 50/50/25 vs Greyjaw | W in 4 of 5 |
  | Rowan at 100% with 3 great ones in him vs the Bone Warden | W in 3 of 5 |
  | Rowan at 100% with 4 great ones in him vs the Iron Shepherd | W x5 |

- **Fight lengths:** a won fight takes about 2–3 minutes of world time (30–45 s real at x4).
  A hunt to the Mother of Slimes runs about 3 minutes from Send to home.
- **The champion's numbers:**
  - A boss's blow on a hunter is multiplied by:
    - max(0.12, 0.55 − 0.35 × share − 0.04 × kills);
    - × (0.2 + 0.15 × the boss's level);
    - × max(0.5, 1 − 0.25 × others standing).
  - A hunter's blow on a boss is multiplied by:
    - (1 + 0.6 × others standing);
    - × (1 + 0.3 × kills);
    - × max(0.3, 1.3 − 0.07 × level).
  - In the fight they have health × (1 + 3 × share) and mend (0.6 × share + 0.5 × kills) a
    second.
  - A vessel adds 40% health and 2 might per kill.
- **Raids:** a great raid comes with chance min(0.75, 0.12 + 0.08 × level + fear/250) a day.
  That is about 3 a week at level 3 with a little fear, and 5 at level 5. Size is
  min(9, 2 + level + fear/25). There is a 22 s warning.
- **Claude** gets one call to decide whether to set out, one to flee or stand, and one per word
  to a great one. Thoughts go through the step 3 minds (6 a minute, a queue of 8). Offline lines
  always come first.
- **`node scripts/r18_god_perf.mjs`** runs headless at 1920x1080 with software rendering, so
  these numbers are relative only:

  | View | World step (ms, avg / p95) | Frame render (ms) | fps |
  |---|---|---|---|
  | x1, near | 1.32 / 3.7 | 1.62 | 60 |
  | x4, near | 0.38 / 0.6 | 1.48 | 60 |
  | x1, farthest zoom | 1.51 / 6.6 | 12.9 | 45 |
  | x4, farthest zoom | 0.37 / 0.7 | 11.3 | 40 |

- **Build size:** 4960 KB (+70 KB since step 3).

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- `1920x1080-20-send`: Rowan's card with his vessel (12.5%, Varek) and **Send against…**, with
  all eight great ones and their levels.
- `1920x1080-22-boss-talk` and `1280x720-22-boss-talk`:
  - Rowan at the edge of the Mother of Slimes' quarry;
  - her card in sentence case, with the hunt, Go in now and Call them back;
  - "You: What are you? Leave the village alone." and "The Mother of Slimes: …hungry…", said
    over her head too.
- `1920x1080-23-fight`: the fight in the quarry; the boss at 3431/4000, Rowan's lightning
  landing, "Get away from us!".
- `1280x720-24-soul`: "Take its soul (Rowan) / Let it be", in both the HUD and the card.
- `1280x720-25-vessel`:
  - "Rowan killed the Mother of Slimes and took its soul";
  - his mood "In awe" and his thought;
  - the vessel at 25%.
- `1280x720-26-raid-warn` (after the fix): "A raid is coming · Look" with "bandits from the
  hills, 4 of them" on its own line, and the horn's toast.
- `1280x720-27-raid`: Look follows a raider into the village.

## IMPACT axes (docs/IMPACT.md §11, the new "Step 4: the great ones" row)

- **1. Builds:**
  - A follower on a hunt is the god's champion, through the bosses' own damage hook (armour,
    resistances, the guard and the blow cap still apply, which is why the Thundercrown shrugs
    off lightning).
  - Vessels add health, might and the souls' boosts; a soul's power strikes in their fights.
  - A god has no stranger's XP.
- **2. Terrain:**
  - Edge spots are walkable tiles outside the arena.
  - Weave gifts must fight on the boss's ground.
  - Raids find open ground toward their land.
- **3. Places:**
  - The eight arenas are reached on foot.
  - Raids come from four lands to the Kettle, the farm, the turnip field and the square.
  - No tile changes; the vale keeps its coordinates.
- **4. Characters:**
  - Only a grown follower or believer with a gift is sent. Never a child (as a hunter, a
    raid's wound, or a vessel, whatever a save says); never Lyra.
  - Varek is a person: everything rounds 14b and 17 built for killing a person holds.
  - Family on both sides of the bond grieve.
  - Bosses' adds never chase the presence.
- **5. States:**
  - A hunt is deciding, preparing, travelling, at the edge, fighting, or coming home.
  - A hunter can be fled, fallen or dead.
  - A bargain can be in force.
  - A raid can be warned, on, taken or stood.
- **6. Devices:** cards, the HUD's Hunts list and raid box, clicks and typing. Checked at
  1920x1080 and 1280x720; computer only.
- **7. Time:**
  - Hunts walk at the god's pace; Greyjaw's den waits for dusk.
  - The edge lasts 25 s and a fight at most 300 s.
  - Refusals rest a day; bargains last 1, 3 or 7 days.
  - Great raids come a few times a week, between 9:00 and 23:00, with a 22 s warning.
- **8. Claude:** one call per decision (set out, flee or stand) and per word to a great one, all
  bounded by the game. Offline rules and lines always work, and a stand-in Claude is tested.
- **9. Saves:**
  - Saved: hunts (a mid-fight save resumes from the edge), vessels, bases, bargains, the boss
    talks and offers, and the raids' plan.
  - Step 1–3 saves load with none of it.
  - Nothing grows with saves.
- **10. Story:** deaths on hunts, fear from raids and hurts, refusals and bargains are what step
  5 reads; `vesselOf(id).vessel` is what step 6 reads.

DESIGN §46 (with §46.10 for the tester's fixes), LORE §14 ("The great ones, and vessels"),
IMPACT §11 and How to play ("The great ones: hunts, vessels, raids") are in step.

## Final head

`157689bb4d14a1b554301b957a48a878bebcbee4` (all of step 4 and this report; the commits after it only write this line and the done marker).

## Still weak

- Off screen, the villagers' old "stuck" rule can move a hunter to their spot. It never happens
  while the god watches; a hunt to the ruins that nobody watches arrives in seconds.
- Bosses' telegraphed moves are made for a player who dodges. Villagers do not dodge, so balance
  rests on the champion numbers above, not on skill. Some bosses (the Thundercrown against
  lightning) suit some gifts badly.
- Soul powers in a follower's hands are a simplified strike (the power's name, colour and
  cooldown, 2.2 × their might), not the player's full shaped move.
- A great raid saved while on is not resumed: the raiders are not saved, and it ends quietly.
- Night at x4 is slow headless (lighting; not step 4).
- Lyra cannot be sent on hunts (her day is her own mind's).
