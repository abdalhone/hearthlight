# Antigravity handoff (27 Nov – 29 Nov 2026)

Between 27 and 29 November the author worked on Hearthlight in Google Antigravity (a Gemini agent),
in a local copy at `Desktop\sell-side\hearthlight-main`. This file records what it did, what it
left unfinished, and the problems a review on 2 December found. Nothing below has been fixed yet.

## What the author asked, and what Antigravity did

| # | The author asked | What Antigravity did | Where it landed |
|---|---|---|---|
| 1 | Continue the game from the Claude Code session and the GitHub repo | Tried to open the claude.ai session in a browser, hit the sign-in page, then worked from a local clone | — |
| 2 | Install npm/node/esbuild, build, commit; "did you fix that the AI does not use the API?" | Merged the four round-15 branches (r15/power, r15/hands, r15/people, r15/shop), fixed the "msg9" bugs and the API key provider | `ef7b997` (pushed) |
| 3 | `npm run dev` fails in PowerShell (scripts disabled) | Fixed the Windows entrypoint check in `scripts/serve.mjs` | `0bf880f` |
| 4 | "Something in the folder I click to open the game, and it shuts when I close it" | Added `play.bat`: serves `/dist/` and the mp3 voices on `localhost:5173`. It did **not** build the game (an earlier version of this line said it did; scan #20); round 16 made it build first, on the game's own port, to this computer only (DESIGN §41.4) | `18c7d8d` |
| 5 | No voices; wants a scary soul-sucking spell ("Harvest"), not Blood Pierce | Added the Harvest shape to the Spellbook with an unworldly drain sound | `16fd9ef` |
| 6 | Put it in the Spellbook with effects, bigger area, others can be drained, scary sound | Same commit plus follow-ups | `16fd9ef` |
| 7 | Draining should stun, bosses too | Harvest drain stuns any target, bosses included | `58bfc06` |
| 8 | Stuns are too hard; companions turn on you when you hit them by accident in a boss fight; the Lake's Hum drops her loot in the water | Companions forgive stray hits in boss fights; the water boss drops on the island; better life-steal stun | `315282f` |
| 9 | Harvest lost its darkness; only dark/frost/storm may join it; multishot drains many, Big may not; think it through | Rebuilt Harvest as a true Unkindling soul-rip weave with element and twist limits | `0a619da` |
| 10 | People who see it should fear you | Witnesses fear dark magic (`src/society/dark_suspicion.js`) | `0a619da` |
| 11 | Spells should work only with number keys, not right click | Number-only casting (right click removed from `input.js`) | `0a619da` |
| 12 | The Mother of Slimes is sometimes at half health or dead before you reach her | Idle bosses stay at full health | `0a619da` |
| 13 | Talking to everyone: people don't know it was said aloud and don't hear each other; notices vanish too fast, wants a place to see them | Public-speech prompts and mutual hearing (`village.js`, `village_prompt.js`, `chat.js`); notices last longer (`toast.js`); a Notices history panel with an H key, a Menu entry and a HUD button | **Not committed** |
| 14 | More bosses, expand the story | Three new bosses (Hollow Stag, Thundercrown, Iron Shepherd) with brains, arenas, art and lines; four lore entries and one mystery in `story.js` | **Not committed** |
| 15 | **Last message, unfinished (see below)** | Read a few files, then server errors and "Individual quota reached". **No edits were made.** | — |

Commits 0bf880f … 0a619da were on local `main` and never pushed; #13 and #14 were loose edits.
All of it is now pushed together with this file.

## The last message, which Antigravity never acted on

> "the slime king should be able to jump the water the button h calls for help and open the notfs
> mune dont let it open the mune snd the right butoon still show on the skills but it doesnt work so
> it okay just remove the icon sometimes even if lyra didnt fight with me she will write is if she has"

Antigravity's last note blamed the wrong cause for the Lyra bug: it said `onDefeatBegin` used the
victory lines on a loss. That is not the cause (see 4 below).

## Problems found

### The four the author reported (all still there)

1. **The Mother of Slimes can't hop over water.** Her hop moves her with the normal walking
   collision (`src/bosses/ai_mother.js:137-141`, `entities.moveActor`), and water stops that.
   Nothing checks whether her landing spot is in water either (`begin`, about line 122).
2. **H both calls for help and opens Notices.** The new H shortcut (`src/ui/ui.js:245-253`)
   only checks `game.state === 'playing'`. It is still "playing" while you're down, and H is the
   call-for-help key on that screen (`src/ui/death_view.js:79`). Notices must not open while you're
   down (or move it to another key).
3. **The right-click mouse icon still shows on the selected skill**, but casting is number-only
   since #11. Remove `hb-rmb` (`src/ui/hud.js:334`, `:467-468`) and its CSS. The How-to text still
   says right click casts (`src/ui/content.js:108`), so it is wrong too.
4. **Lyra remembers boss fights she wasn't in** (`src/bosses/manager.js:444-452`):
   - `onDefeatBegin` always calls `mind.remember`. When she was nowhere near she writes
     "The stranger beat X. I watched."
   - `fought` reads `this.active.lyra`, which holds the result of `companionJoins` for whoever
     walks with you (`manager.js:352`), not just Lyra. If a villager fought beside you, Lyra
     writes "We beat X together."
   - Fix: remember only when she was really there (Lyra's own join verdict, or near the arena);
     "together" only when Lyra herself joined.
   - Related: `lyraSay` (`manager.js:622`) checks only that she isn't down, so lines such as the
     glyph-pickup line (`manager.js:494`) play however far away she is.

### Problems in Antigravity's other work

5. **The three new bosses are only half built in.** Unlike the existing five, they have:
   - no trail, rumours or map mark (`src/world/boss_trails.js`), so they are hard to find;
   - no boss gear (`gear_data.js`), no missions, no `BOSS_PRICES` (`progression/index.js`);
   - no sting root (`bosses/sting.js` `ROOTS`).
6. **The new bosses drop nothing new.** Frost, storm and iron, and pierce, homing and echo, can all
   already be earned from missions (`src/missions/data.js`).
7. **The house rules in `CLAUDE.md` were skipped.** `docs/IMPACT.md`, `DESIGN.md` and
   `docs/LORE.md` were not updated. There is no impact report and no check on phone, upright or
   sideways. Where the new arenas (`[106,105]`, `[38,12]`, `[142,98]`) sit against existing places
   was never checked.
8. **The Notices panel has rough edges.**
   - It adds a third button to the HUD corner, untested on phone.
   - Its "x ago" times use real time (`Date.now()`), not game time, and don't update while open.
   - The history is not saved, so a reload loses it.
   - Its styling is written inline instead of in the stylesheet.
9. **Notifications may pile up on phone.** They now last up to 8 seconds and a phone shows one at a
   time, so they can back up.
10. **Group chat writes many notes.** Every villager gets a note for every reply, cut to 70
    characters (`village.js`, end of `sayAloud`).

## State on 2 December

- `npm test`: 1416 tests, 1415 passed, 0 failed, 1 skipped. No test covers items 1–4.
- Not checked: how the game plays in a browser.
