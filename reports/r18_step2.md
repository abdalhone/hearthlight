# Round 18, step 2: faith and the temple

On `main` and `integration` (the author's rule: finished work goes to `main`).

## How to play step 2

- **Faith.** Every grown person's card shows their faith in you (0–100) and where they
  stand: knows nothing of you, has felt something, believes in you, follows you, chose not to
  follow, has stopped following. These move it:
  - giving or taking a power;
  - being told of a gift by the one who holds it;
  - seeing a gift used in a fight;
  - visiting the shrine;
  - your words at the shrine, and your dreams.
- **They decide.** Each morning, people with enough faith choose for themselves whether to
  follow you. The faithful lean toward it and the fearful away; Lyra wants much more, and even
  following she goes her own way. Each follower adds 5% to your power (it starts at 30%). The
  HUD counts followers, believers and everyone who has felt you.
- **Pilgrims.**
  - Followers walk up the old Crown path in the afternoon (3–5 PM) and pray in the ring.
  - The curious go once to look (1–3 PM).
  - The path through Whisperwood is dangerous: a gift can keep them safe.
  - Every prayer shows in the HUD under **Prayers**. Click one to look at them.
- **Speak from the stones.** While someone stands at the shrine, their card has a box: type
  and press Enter. They answer as themselves (Claude when online, else their own lines).
  Kind words raise their faith (only so far each day); harsh words lower it.
- **Dreams.** At night the HUD lists who is **Asleep now**. Click a name, type a dream on
  their card and send it (3 a night, one each). They wake with it; some come to the shrine
  that morning.
- **Settings → Game → Your name**: the god's name, shown on your power bar. The stranger's
  name and Lyra's name are gone from Settings.
- Children are never part of any of it.

## What the tester tried and what I fixed

A second tester played five game days at x4, plus focused scripts at 1920x1080 and 1280x720.
There were no page or console errors in any run. It found 13 things:

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | Pilgrims off screen were set down on the shrine, not walking (the "nobody watches" shortcut) | A road to the shrine is always walked, and no trip ends by teleporting into the god's sight | `finding 1` |
| 2 | A dead follower still counted; the pool stayed big | Only the living count; the pool shrinks within a second; the card says they are gone | `finding 2` |
| 3 | 14 kind lines made a follower in seconds; give and take looped faith up | Words add at most 12 faith a day; a gift's faith comes once a day | `finding 3` |
| 4 | Lyra as a follower never went to pray | Lyra follows her own way and never kneels at the stones (now in the design, the lore and the how-to) | — |
| 5 | People who knew nothing prayed when passing | Only those who have felt you pray | `finding 5` |
| 6 | The HUD said "-20% left to give" | It now says "Over by 20%" | — |
| 7 | The newest answer was hidden; at 720 the card's name scrolled away | The words scroll to the newest; while speaking the card keeps to name, faith and words | browser check |
| 8 | Sleepers are hard to find for dreams | "Asleep now" list at night | browser check |
| 9 | "Sister" used as Aveline's name | Names without titles everywhere | `finding 9` |
| 10 | Answers applied after the person left or fell; one global speaking lock | Not given if they left or fell; nobody can be spoken to while down or asleep; one answer at a time per person | `finding 10` |
| 11 | Followers stay 2 hours, not 1; a staying follower read "going to look" | Docs now say followers stay through the prayer hours; the card says "praying" | — |
| 12 | Repeated refusal notices; "thank you for what you gave" from the ungifted; a child's faith record from a card; a cold dream left someone "knows nothing" | All fixed | `finding 12` |
| 13 | Esc in a text box only leaves the box | Kept, as everywhere in the game; documented | — |

## Checks

| Check | Result |
|---|---|
| `npm test` | **1881/1881 pass** (1863 after step 1, + 18 in `tests/r18_god_faith.test.mjs`) |
| `tests/r18_god_faith.test.mjs` (new) | 18/18: faith and stances; never a child; decisions by nature; the pool; the shrine place, pilgrims, prayers and visits; words offline and with a stand-in Claude; dreams offline and with a stand-in Claude; saves (a tampered save giving a child faith is cleaned); the walk; the 7 tester findings |
| `tests/menu.test.mjs` | Updated: Settings holds the god's name; the stranger's and Lyra's names are unshown |
| `npm run build` | ok, 4815 KB |
| `node scripts/smoke.mjs` | PASSED |
| `node scripts/r18_god_check.mjs` | PASSED at 1920x1080 and 1280x720. New: a dream sent through the card at night and read at waking; words typed at the shrine and answered, with W A S D in the text not moving the camera |

## Screenshots I looked at (`screenshots/r18/`, deviceScaleFactor 1)

- `1280x720-11-dream`: Tobias's card at night, with "They are dreaming your dream" and the
  Asleep now list.
- `1280x720-12-shrine-words`: Bram at the stones, faith 13, "The Hearth keeps us, and maybe
  you do too. I will listen."
- Settings with "The god's name: Ashmother" and the HUD reading "Ashmother · your power".
- Tobias walking to the shrine, praying ("Keep the boars out of the turnips…") and answering.

## Numbers

- Frame rate following a walking pilgrim at x4 at 1920x1080 (the tester's measurement):
  43–60 fps, median frame 16.7 ms.
- Build size: 4815 KB (+28 KB since step 1).

## IMPACT axes

- **Places:** the shrine is now a named place (`old_shrine`), at a spot a path from the square
  reaches.
- **Characters:** faith for every grown person; never a child. Lyra follows her own way.
- **States:** pilgrim, praying, dreaming.
- **Time:** the prayer hours, the look hours, the night's dreams, decisions at 6:00.
- **Claude:** one call per answer or per dream read, with offline lines and a 20 s limit.
- **Saves:** faith, dreams, words and prayers are saved; a step 1 save loads with none.
- **Story branches:** followers and refusals.

Docs: DESIGN §44 (and §44.5 after the tester), LORE §14 "Faith, prayers and dreams",
IMPACT §11 (step 2 row), how-to "Faith, prayers and dreams".

## Fixed after the first report (the author: "fix them and fix the stuff in settings")

| Was weak | Now | Test |
|---|---|---|
| Pilgrims died to wolves in Whisperwood | The stones keep their road: beasts never start a fight with someone on the way to the shrine or near it (the lore already said the clearing was quiet) | `the stones keep a pilgrim` |
| Lyra never went to the stones | Once she follows she goes in her own hour, 5–6 PM, through her own day's plan; a dream sends her that morning. Seen in the browser: she walked the Crown path and stood at the stones ("I'm not praying. I'm listening.") | `Lyra goes to the stones in her own hour` |
| Faith was not in the villagers' talk | What the god does is village news (a gift, a beast driven off, a power taken back, a new follower, the stones speaking, a dream). It spreads by gossip, and hearing it moves faith once for each piece | `the god in the village's talk` |
| Settings still had the stranger's things | A god's Settings: the god's name, saving, the years, volume, minds, screen, words. Gone: dying, finishers, stat points, Try all magic, weave aim, touch, the mission line, camera zoom (the wheel does it) and cutscene voices. Controls shows the god's keys. An old save in play keeps the full Settings | `a god's Settings` |

After these: `npm test` **1885/1885**, the smoke test passed, and the browser check passed at both sizes.

## Still weak

- Faith is a number of its own, and the village talk now carries the god's deeds. Villagers'
  Claude conversations read the rumors they heard, but there is no deeper belief model in
  their minds yet.
- The "Sound & voices" tab keeps its name with only volume in it for a god.
- Step 3 (levels, statues, signs, offerings, miracles) builds on faith, prayers and the talk.

## Final head

`2fad65e336921662834edbf807d816051a77b1d3` (all of step 2; the one commit after it only writes this line).
