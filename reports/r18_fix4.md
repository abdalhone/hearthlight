# Round 18, fix round 4: take back at the stones, seekers, Lyra never the stranger's, the god's servant

Branch `r18/god-fix4`, from `main` (`6db3102`). Not pushed to `main` or `integration`, and no pull
request: the coordinating session checks it and moves it. DESIGN §57 is the contract. Tests:
`tests/r18_fix4.test.mjs` (23) and `tests/r18_fix4_gemma.test.mjs` (6, item 5).

The author, playing Version 30: *"I am unable to take people's power when they are near the shrine
because the take options disappear. Still hating me is very easy: remove the thing in the map that
would make them hate me and make them very rare, and it shouldn't be the job for everyone to find it;
make it so there are people who try to find out if you are bad or not. Lyra still talks about me. I
want someone I can give orders to: to kill, to do stuff, who does as I say and tells people stuff
just so I would like him."*

## How to play

- **Take power back at your stones.** When someone stands at the stones, their card shows the box
  to speak to them and also every gift button: "Take it back" (to a smaller share, or All), "Take
  back" a second gift, "Add another gift" and "Make them stronger". On a small screen, scroll the card.
- **Few warnings, and few people look for them.** Only three things in the world tell the truth
  about you: a dead priest's notes under the chapel floor, marked bones in a hollow off the Crown
  path, and a waystone past the Bone Warden. Ordinary villagers never go looking and almost never
  stumble on one.
- **The seekers.** One to three people set out to find out what you are: Sister Aveline (the
  chapel keeper), old Petra (a doubter) and Captain Rowan (he lost two men this spring).
  - They are listed under your people as "Looking into you".
  - Their card says "Trying to find out what the stones are", why they look, and what they did last
    ("Searched the chapel on day 3: found nothing").
  - They search now and then. When they find something they weigh it against what they have seen
    you do. A warning alone only makes them wary. A harm they know of decides them against you.
    Healing them or theirs, or blessing their fields, wins them over, and then they stop looking.
  - They tell only the people close to them.
  - A kind god is almost never hated (the table below).
- **Lyra** is an ordinary villager. She never talks about a stranger, never says "little lamp",
  never speaks as anyone's travelling companion. If she has met you at all, you are "the voice at
  the stones" to her.
- **Your servant.** Open the card of a grown follower who loves you (faith 70 or more) and press
  **Make them my servant**. They accept gladly.
  - You can have one servant at a time. Never a child, and never Lyra, who lives for herself.
    **Release** frees them.
  - They hear you anywhere: type in the box on their card, or use the buttons:
    - **Spread my word** (or type "go and tell people about me"): they go round the village and
      talk to five people about you. Faith rises by each listener's nature. Someone who knows a harm
      you did calls them a liar. Press L to read the conversations.
    - **Bring…** then click a grown person (or type "bring Bram to my stones"): they ask the person
      up to your stones. The person decides as they would for your call. If they agree, they walk
      up together and wait for your words.
    - **Kill…** then click a grown person (or type "kill Corran"): they go and attack. The victim
      fights back or runs for the watch, and friends, kin and the watch may come to help.
    - If the victim dies, the village answers. Whoever saw it cries murder, the body is mourned, the
      bell rings, and the watch hunts your servant. The servant is held, or killed if they will not
      be taken, and the Moot tries them at ten the next morning. Found guilty of a killing, they hang.
    - People blame you only if they know whose servant it was (your servant told them about you, or
      said so at the trial) and know of the deed.
    - **Praise** (or "well done") makes them happy. Silence after a deed makes them wonder if they
      failed you.
  - Words that forbid ("don't kill Corran") or ask ("is Corran dead?") give no order. An order that
    names a child is refused, all of it.
  - The order in hand, its progress and the last orders are on their card, and in notices.
  - With Claude online, Claude words their replies. It never decides an order the game did not offer.

- **Gemma thinks first (item 5, added during the round).** Get a Google AI Studio key: go to
  aistudio.google.com, sign in, choose "Get API key", then "Create API key", and copy it. In the game
  press Esc, open Settings, then Minds, then "Gemma, with your Google AI Studio key". Paste the key
  and press **Save key**, then **Find models** (it fills "Fast model (everyday talk)" with the
  26B A4B and "Deep model (big moments)" with the larger one), then **Test key**.
  - The fast model answers everyday talk, greetings and quick choices. The deep one answers the big
    moments: words at the stones, dreams, the raid chat, betrayal, taking a body, juries and a
    person's important decisions.
  - If Gemma does not answer (its quota, say), Claude answers (claude.ai, or your Claude key), then
    the offline mind.
  - Cards and the talk log say who answered: "Gemma answered", or "Gemma did not answer (quota), so
    Claude answered".
  - It works when you play from your own computer (update.bat, then play.bat), not on the claude.ai
    link: a claude.ai page cannot reach Google.
  - The key stays in your browser only. It is never in a save and never shown.

## What changed

1. **The take buttons at the stones.** The card of someone at the stones gets the class `talking`,
   and `god.css` hid `.god-take` under it. Now that rule hides only the facts and the thought. A test
   reads the CSS; the browser check takes back a gift from Rowan at the stones.
2. **Warnings** (`warnings.js`, `seekers.js`): three hidden in the world, the other four are old
   tales (never placed, never found). No errands for ordinary people. A passer-by's chance to stumble
   on one is about one day in a hundred spent beside it. The seekers choose, search, weigh and tell
   only their close ones; a find is no longer village news; step 10's warning talk goes only from
   the finder to someone close. Someone who knows enough harm (wrongs of weight 3) believes the
   warnings without reading them, so a cruel god's stones still burn.
3. **Lyra** (`stranger_only.js`): every way she speaks or remembers is gated by the game mode: her
   bubbles and barks, thoughts, diary, memory, chat, epitaph, her own Claude calls and the god's calls
   about her (prompts scrubbed sentence by sentence, with a note on the world she lives in; a reply
   that names the stranger is thrown away). Her soul's memories of the long sleep are let go when the
   god game begins. Her composed diary says "I", not "we".
4. **The servant** (`servant.js`, card in `view13.js`): the orders above; the murder system has a new
   `onKill` hook so a servant's killing is followed by the servant's rules (witnesses, alarm, posse,
   arrest, trial, the rope) and never makes the stranger wanted; the step-10 topic `praise`; calls
   take a new `how` ('servant'). A servant never betrays, never plots, never turns.
5. **Gemma** (item 5; DESIGN §57.6): `GemmaProvider` calls Google AI Studio's generateContent with
   the key in the `x-goog-api-key` header. No system instruction: the rules come first in the one
   user turn, the JSON shape is said in the prompt, and the reply is read tolerantly. A model that
   refuses JSON mode is asked once more, plainly. `ChainProvider` tries Gemma, then Claude, then
   gives up to the offline rules, and "who answered" names Gemma. Every call site's tier is set (the
   list is in DESIGN §57.6). Settings → Minds has the Google block. `AIza…` keys are scrubbed like
   `sk-ant-…` keys, everywhere and in saves.
6. Smaller: the dead leave "Asked of you"; anyone who lives in the vale is a person to the murder
   system in the god game (so Nell or the woodcutter can be a victim; never a child).

## The numbers

`node scripts/r18_fix4_regard_sim.mjs 20 3 --md` (3 seeds each; nothing forced: warnings are found
only as the game finds them). Before = the same script on `main` (`6db3102`).

Before:

| God | Day | Faith (mean) | Hostile | Refused | Plotters | Burning | Warnings found | People who know one | Wary (fear 20+) | Seekers |
|---|---|---|---|---|---|---|---|---|---|---|
| kind | 10 | 98.3 | 0 of 18.3 | 0 | 0 | 0/3 | 5 | 16 | 0.3 | 0 |
| kind | 20 | 99.7 | 0 of 18.3 | 0 | 0 | 0/3 | 5 | 16 | 0 | 0 |
| idle | 10 | 51 | 0 of 18.3 | 0 | 0 | 0/3 | 5 | 18.3 | 13 | 0 |
| idle | 20 | 42.3 | 0 of 18.3 | 0 | 0 | 0/3 | 5 | 18.3 | 7.3 | 0 |
| cruel | 10 | 0.3 | 18.3 of 18.3 | 1.7 | 0 | 3/3 | 5 | 18.3 | 18.3 | 0 |
| cruel | 20 | 0 | 18.7 of 18.7 | 1.7 | 0 | 3/3 | 5 | 18.7 | 18.7 | 0 |

After:

| God | Day | Faith (mean) | Hostile | Refused | Plotters | Burning | Warnings found | People who know one | Wary (fear 20+) | Seekers |
|---|---|---|---|---|---|---|---|---|---|---|
| kind | 10 | 96.7 | 0 of 18.7 | 0 | 0 | 0/3 | 0 | 0 | 0 | 3 |
| kind | 20 | 97.3 | 0 of 19.3 | 0 | 0 | 0/3 | 0 | 0 | 0 | 3 |
| idle | 10 | 81.7 | 0 of 18.3 | 0 | 0 | 0/3 | 2 | 8.7 | 0.3 | 3 |
| idle | 20 | 87 | 0 of 18.7 | 0 | 0 | 0/3 | 2 | 9 | 2.3 | 3 |
| cruel | 10 | 0.3 | 18.7 of 18.7 | 1.3 | 0 | 3/3 | 1 | 6.7 | 18.7 | 3 |
| cruel | 20 | 0 | 19.3 of 19.3 | 1.3 | 0 | 3/3 | 1 | 6.7 | 19.3 | 3 |

A kind god's seekers are won over (by the healing) before they find anything; an idle god's seekers
find two of the three things; ordinary people now hear of a warning only from someone close who
found it (about 9 of 19 know one, against all 18 before), and wary people at day 10 drop from 13 to
fewer than 1. A cruel god is still opposed by everyone, and its stones are still burned (3 of 3).

The servant, measured headless (`tests/r18_fix4.test.mjs`) and in the browser: a kill takes under a
game hour once the servant is sent near; with witnesses the watch had the servant within the hour in
every browser run; the trial gave "hanged" when witnesses saw it clearly, "freed" when only one had
seen them together; "Spread my word" reached 5 people, 2 to 4 believing more each time.

## What the tester tried and what I fixed

One tester subagent, which did not trust this report, played the built game in Chromium at 1920x1080
and 1280x720 (deviceScaleFactor 1, keys and mouse, the game's own loop at x4, save and reload). No page
errors, console errors or dialogs. It confirmed: every gift control at the stones (and taking back
from there, paused and running); the seekers, "Looking into you", only seekers finding, a kind god
winning all three over by day 2 and a cruel god losing them by day 2; Lyra clean at the stones, in a
dream and over 66 bubbles in 8 days (but see 2); the servant's making, Release, one at a time, typed
orders, every child order refused (words and clicks), the kill with witnesses, bell, watch, arrest,
trial and hanging, blame only after preaching, the stranger never wanted, preaching, bringing, and a
save and reload in the middle of a kill order.

What it found, each fixed with a test in `tests/r18_fix4.test.mjs` ("tester N"):

| # | Found | Fix |
|---|---|---|
| 1 | "Don't kill Corran", "Never kill Wys" and "Is Corran dead?" gave a kill order; "kill Nell and Kit" quietly killed Nell | Forbidding words and questions give no order (the servant answers "As you say. I will not."); a bare "dead" is no order ("I want Elda dead" is); a child named anywhere in a kill or bring order refuses the whole order |
| 2 | Lyra (and any rescuer) shouted "the presence? Stay down. I'm coming." at a downed villager: rescue lines named `game.player`, and hers were written to the stranger | In the god game rescue lines name the one who is down, and Lyra uses her plain lines |
| 3 | Lyra died on day 1 in every new game: she took Bram's ore job at the quarry, the Mother of Slimes' ground (from before this round) | In the god game she takes no coin job inside a living great one's ground; also "The the mother of slimes!" is now "The mother of slimes!" |
| 4 | The Signs card (X) was rebuilt several times a second, so clicks on a sign were lost | It has a live key: rebuilt only when what it offers changes; the might count updates in place |
| 5 | "…killed Hobb, and nobody saw it" followed by "The watch knows" (a watchman heard the cry) | "Nobody saw it, but Wys heard Hobb cry out who it was." |
| 6 | Clicking a sleeper in bed opened the house card | Someone asleep is picked low and wide along the bed |

My own browser check then confirmed the fixes: the Signs card keeps the same button for 1.5 s with
the mouse over it, and a sleeper in bed (Hess at 2:00) opens their own card when clicked, at both sizes.

## Checks

| Check | Result |
|---|---|
| `npm test` (last full run, after item 5) | 2249 passed, 2 failed. One was a source-reading test that expected the old deadline line in `ask.js`; I changed that line on purpose (a Gemma chain gets both its limits), updated the test, and `tests/r18_fix1.test.mjs` now passes 37 of 37. The other ("item 1: anyone who comes into its ground is fought") passes when run alone; it is timing under load, as on `main` |
| `node --test tests/r18_fix4.test.mjs` | 23 passed (item 1: 1, item 2: 5, item 3: 3, item 4: 8, the tester's findings: 6) |
| `node --test tests/r18_fix4_gemma.test.mjs` | 6 passed (text with JSON inside, the plain retry, tiers and the model choice, the fallback chain and who answered, the key scrubbed, each call site's tier) |
| `npm run build` | built `dist/index.html` and `dist/artifact.html` |
| `node scripts/smoke.mjs` | SMOKE PASSED |
| `node scripts/r18_god_check.mjs --fix4` (1920x1080 and 1280x720, keys and mouse; with item 5's Gemma part) | GOD CHECK PASSED |
| `node scripts/r18_god_check.mjs` (the whole check) | 384 ok. Its first run went alongside the tester's browser: 2 failures were old expectations this round changes on purpose (a warning is no longer the village's news; the check now expects that), the rest were timing under load (a healed fight with Varek, a woodcutter's day). Re-run on a quiet machine by section: `--step5` (steps 1–5), `--fix2`, `--fix3` and `--fix4` all PASSED. The other sections passed in the full run |
| Old tests changed on purpose | `tests/r18_god_step5.test.mjs` (the four old tales; no errand for ordinary people; told only to the trusted), `tests/r18_god_step10.test.mjs` (warning talk only from the finder to someone close), `tests/menu.test.mjs` (the Minds tab is "Minds (Gemma, Claude)"), `tests/r18_fix1.test.mjs` (the deadline line) |

## Screenshots I looked at

All at deviceScaleFactor 1, in `screenshots/r18/` (not committed: the folder is the check's output):
- `1920x1080-f4-1-take-at-stones.png`: Rowan at the stones; the card has Take back Ward, Add another
  gift, Make them stronger, the seeker block, and the take row and words box below.
- `1920x1080-f4-2-seeker.png`, `1280x720-f4-2-seeker.png`: "Looking into you" (Aveline, Petra, Rowan),
  Aveline's card "Trying to find out what the stones are".
- `1280x720-f4-3-servant-typed.png`: Bram's servant block: eager bar, "Spread your word (0 of 5)", the
  order buttons, the chat ("You: go and tell people about me" / "Bram: Gladly! They should know who
  watches over them.").
- `1920x1080-f4-4-brought.png`: Garrick at the stones with Bram, "Garrick has come to the stones and
  waits for your words".
- `1920x1080-f4-5-kill.png`: after the kill: the notices (who saw it, the bell, the guardhouse), the
  villagers shouting, Bram's card "Held in the guardhouse; the Moot will try them".
- `1280x720-f4-6-village.png`: the case of a body found unseen, Rowan asking around, the arrest and the
  Moot's verdict.
- `1280x720-f4-7-gemma-settings.png`: Settings → Minds with a stand-in Google key: "Key saved in this
  browser", Fast `gemma-x-26b-a4b-it`, Deep `gemma-x-35b-it` (stand-in names) filled by Find models,
  "Your key works: Gemma … answered", the key shown nowhere.
- `1920x1080-f4-8-gemma-shrine.png`: Bram at the stones answering in the stand-in Gemma's words, the
  line marked "· Gemma answered".
- The tester's, in the scratchpad: `t19_dont_kill.png` (finding 1), `t12_lyra.png` (finding 3),
  `t18_lyra_night.png` (finding 6).

## IMPACT axes

1. **Player builds:** none for the player. A servant's fight reads prowess strength (level, gifts,
   what they carry) on both sides and the helpers'.
2. **Terrain and floors:** none new. The servant, a fleeing victim and the posse walk the village's
   own roads (`god-` entries that follow their target). Only three warning things stand in the world.
3. **Places:** the three warning places (chapel floor, the hollow off the Crown path, the waystone);
   the guardhouse holds a servant; the Moot at ten on the square; a brought person waits at the
   stones. Lyra takes no job inside a living great one's ground. The vale keeps its tiles.
4. **Characters:** a new state, the servant (grown follower at faith 70+, never a child, never Lyra,
   one at a time, never betrays or turns, released when the god takes their body); the seekers
   (Aveline, Petra, Rowan, or the most curious doubter); Lyra never the stranger's in a god game. Any
   grown person in the vale is a person to the murder system in the god game.
5. **States:** a servant's order (going, fight, asking, leading, waiting, done); a victim fleeing and
   winded; a servant hunted, held, tried, hanged, freed or killed resisting; held, down or on a hunt,
   they take no order; a sleeper is clickable in bed.
6. **Devices:** computer only. Kill… and Bring… then a click on a person, Esc cancels; the chat box
   takes typed words. Checked at 1920x1080 and 1280x720 with keys and mouse.
7. **Time, night, weather:** orders run on the god's pace; an order not done in 10 game hours is
   given up; the trial at ten (at least three hours after the arrest); a failed posse tries again
   after 6 hours; seekers search by day at most once; at night fewer see a killing (the murder
   system's light).
8. **Claude online or offline:** with a Google AI Studio key and played from the player's computer,
   Gemma answers first (the fast model for quick calls, the deep one for the big moments; every call
   site's tier set), then Claude, then the offline rules. Who answered names Gemma, and the offline
   words name it when it failed. `AIza…` keys are scrubbed like `sk-ant-…` keys and never saved.
   Typed orders are read by the rules; Claude words the servant's
   replies and eagerness and may only pick an offered order and a listed grown target when the rules
   find none (schemas passed to `provider.complete`); offline, the servant's own lines. Every prompt
   of Lyra's in a god game is scrubbed of the stranger and a reply naming one is not used (tested with
   a stand-in that says the forbidden things).
9. **Saves and permadeath:** `seekers` and `servant` in the god's save (an old save chooses seekers at
   begin and has no servant); the murder system keeps the dead dead; a save naming a child as servant
   or target is not believed. Tested in node and by the tester's save and reload mid-kill.
10. **Story branches:** a servant's killing known to be the god's is a wrong (`servant_kill`) for those
    who know, feeding refusals, plots and the burning by fix round 2's rules; someone who knows enough
    harm believes the warnings unread, so a cruel god's stones still burn; a kind god is almost never
    hated. The stranger's game keeps all of Lyra's lines and the murder system's own path.

## Final head

The last code commit is listed in `reports/r18_fix4.done`, together with this report's final version
(committed on top of the code). The done marker from before item 5 was taken down when item 5
arrived, and comes back only now.

## Still weak

- **The fight is the god layer's, not the combat engine's.** Like the betrayal chases, a servant's
  fight is health worn down each second by strength, with no swings drawn: you see the victim run,
  the helpers shout and the health fall, not blows.
- **The trial is quick and simple.** The Moot weighs who saw, who heard and a confession. The
  servant is never questioned the way the stranger is, and there is no screen for it, only notices
  and the log.
- **A servant who kills at night inside a house** walks in after the victim like anyone on a `god-`
  road. Doors and beds are not part of the fight.
- **Lyra's gating is at the outputs and the prompts.** Her mind still holds her soul's other
  stranger-shaped habits (bond numbers toward "the player"), unused in the god game. A new line
  source that bypasses `behavior.say`, `addThought`, `addDiary`, `memory.add` or `chat.addMessage`
  would need the same gate. Other villagers' lines (not Lyra's) are not scrubbed, except the rescue
  lines.
- **The great ones' grounds and Lyra's job choice:** she skips jobs in a living great one's ground.
  Other villagers' fixed work places are unchanged (the woodcutter's and others' were already kept to
  safe stands).
- **The seekers are fixed by name.** No new seeker rises when one dies or is won over.
- **Gemma has only been run against a stand-in.** The browser check and the tests answer the Google
  requests themselves; no real Google AI Studio key exists here. A real model may refuse other
  options than JSON mode (each refusal is asked once more, plainly), may wrap its JSON differently,
  or may be slower than its limits (45 s fast, 90 s deep). The author's first run with their key is
  the real test: "Test key" in Settings says what Google answered.
- **"Who answered" is carried to the cards' thoughts, shrine talk, the raid chat and the talk log.**
  Other places that show only "Claude" when an AI answered (Lyra's chat status line, villagers' chat
  in the stranger's game) do not say "Gemma" yet.
- **Item 5 had no tester pass of its own.** The one tester played items 1–4 before item 5 arrived;
  item 5 is covered by its tests and the browser check.

