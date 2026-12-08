All six polish items are built, tested and pushed to `proto/r2-polish` at bd89bd8 (the remote shows the same commit). Every existing check still passes, and nothing under `src/` changed. I left main and integration alone and made no PR and no artifact. CLAUDE.md says finished work goes to main; I followed this task's rule and left that to you.

S = `/tmp/claude-0/-home-user/931d7381-cd1e-5612-a738-115b30cf8860/scratchpad/proto-r2-polish`

## What I built or fixed

| item | how | proven how | result | evidence |
|---|---|---|---|---|
| 1. The Ledger no longer goes missing when the goblin's fight ends early | Every existing gate is kept. The new rule: the goblin fought you, its model saw 6 or more of your actions, one prediction came true, and its fight is over (beaten, or gone) before 240 s. Then the Ledger wakes at the first quiet moment after 240 s: no foe or hostile person within 12 m, no cut-in, nothing open, the player standing, and all of that for 1.2 s. It has its own moment ("In the quiet… It kept account while you fought") and past-tense lines taken from the real model ("It watched your first swing."). A swing at the air after the goblin fell no longer counts as a prediction come true. A goblin that is still standing wakes it in its next fight, as before. Files: `ledger/gates.js`, `core.js`, `words.js`, `index.js`. | 5 Node tests: never before 240 s; wakes in the fight as before; wakes later when the fight ended early (and not while a panel is open, a cut-in runs or a foe is near); wakes after an early escape; never without a learned model. Browser check, both sizes. Chapter bot over 12 seeds. | Pass. Bot: the Ledger woke in 12 of 12 first runs, against 9 of 12 on the old head. In the browser the old build never woke. | `S/wake_before.jsonl`, `S/wake_after.jsonl`, `S/after/ledger-wake-after@720.png`, `ledger-window-after@1080.png` |
| 1b. Clash I found and fixed: the Ledger's window opened over the level-up pick | The window now opens only while the game is running. A pick also waits 2.2 s for the Ledger's moment to finish. | Node test, plus a screenshot | Fixed | `ledger-window-after@1080.png` |
| 2. Truth-sense in a later run | Kept as it was: with stage IV saved, the peddler's first reply flickers (the Ledger remembers). `DESIGN.md` §10.4 now says so. | 2 Node tests: a later run flickers before the hook; a first run's first flicker comes only after the hook. Browser: stage IV saved, then the peddler's chat at the edge. | Pass at both sizes | `S/after/truth-later-after@1080.png` |
| 3. Speech pop-ups | People's speech is now a group in BASE's pop-ups that shows at most two lines. The newest keeps its place at full strength. The one before is dimmed (0.55) and moves out of the way. A third makes the oldest fade out in 0.3 s, and the fading one takes no room. Pop-ups stay clear of the chat and the Ledger window. While any card (title, how-to, note, end, pause, You fell) or the level-up pick is up, the pop-ups, the E prompt and the person card are hidden (`hud.css`). | 3 Node tests with a small fake DOM. Browser: four real lines at the edge; the pause card; an end card; the chat. | 2 lines shown of 4 said; 0 pop-ups, no prompt, no person card under the cards; 0 px² of overlap with the chat. The old build showed 4 lines, 6–8 pop-ups under the cards and up to 15,581 px² under the chat. | `S/pairs/speech-edge@720.png`, `speech-end@1080.png`, `speech-pause@1080.png`, `speech-chat@720.png` |
| 4. A person or ally between the camera and the player | I chose see-through over keeping the ally off the camera's line, because it covers every person and every camera pose (follow camera, cut-ins, the end shot) without fighting her flanking. New file `world/see_through.js`, run every frame from the world's render. It applies when the figure covers at least 10% of the player on screen from at least 0.3 m nearer the camera, or fills half the view. It eases to alpha 0.4 at FIGHT's own rate (12/s). It measures figures where the billboards are actually drawn (leaning back with the camera's pitch). It only changes an opacity that is 1 or that it set itself, and lets go as soon as another system writes one. | 2 Node tests: same easing as FIGHT; never touches another system's opacity. Browser: follow camera, and a hook-style cut-in from above. | Hunter alpha 0.4 on the line and 1.0 off it; the old build stayed at 1.0 | `S/pairs/see-follow@720.png`, `S/pairs/see-cutin@720.png` |
| 5. Two level-ups back to back | The first card says "1 more waiting". After a pick, the next card opens after 0.8 s of play, and only when there is no blow near you. | Node test; browser | 0.82 s of game time between the two cards; the old build opened the second at once (0.17 s) | `S/pairs/picks-first@720.png`, `picks-beat@1080.png` |
| 6. Edge mark for an unseen wind-up | `combat/hud.js` (`EDGE_MARK`, `windupAt`, `edgeSpot`) plus `fight.css`. It shows only for a foe winding up a blow at you (aimed within 2.5 m of you, or facing you, within 9 m) that is off-screen or shows only its head in the bottom 12% of the view. It is a small red arrowhead with a glow at the screen's edge, shown from the wind-up until the blow. It never shows the move or the plan. | Node test; browser: a cur behind you, a cur past the left edge, a cur in sight | One mark at the bottom edge, one at the left edge, none for the cur in sight; the old build showed none | `S/pairs/mark-behind@720.png`, `S/after/zoom-mark-left@1080.png` |

## Checks (final head; every browser check run alone)

| check | result |
|---|---|
| `npm test` | 1675/1675 (1660 before, plus 15 new) |
| proto Node tests | 146/146 (`tests/proto_polish.test.mjs` has 15) |
| `npm run build` and `node scripts/smoke.mjs` | Build passes; SMOKE PASSED |
| `npm run build:proto` | 1168 KB |
| `proto_check` | 58/58 |
| `proto_world_check` | 66/66 |
| `proto_fight_check` | 46/46 |
| `proto_growth_check` | 48/48 |
| `proto_people_check` | 74/74 |
| `proto_verify_b_check` | 24/24 |
| `proto_chapter_check` | 76/76. Round 1 had 77; one step only runs if a pick opens right after the curs, and at 1080 it opened later. |
| `proto_polish_check` (new), new build | 50/50 (`S/after2.log`) |
| `proto_polish_check` (new), old build (`--dist proto-before`) | 18/40, as intended: it shows each problem (`S/before.log`) |

Three runs (`proto_check`, fight, growth) were cut off mid-run when another agent's Chromium was killed at 09:31 and 09:40. All three passed when rerun alone.

## Numbers
- **Frame cost (milliseconds of the game's own JavaScript per frame):**
  - `proto_check`: 1.85 at 720 and 2.78 at 1080 (round 1: 1.63 and 2.33).
  - World check places: 1.35 to 2.44.
  - Whole chapter: 4.49 at 720 and 4.03 at 1080 (round 1: 3.35 and 3.22).
  - These were measured while another agent's Chromium was using a core. The world's own render, which now includes the see-through, costs 0.06 to 0.13 ms per frame.

## Files changed
- **Within the task's list:** `proto/src/growth/index.js`, `growth/panels.js`, `people/index.js`, `world/index.js`, `world/see_through.js` (new), `combat/hud.js`, `proto/styles/fight.css`, `growth.css`.
- **Outside the list:**
  - `proto/src/ui/hud.js` and `proto/styles/hud.css` (BASE: pop-up groups, keeping pop-ups clear of side panels, hiding under cards);
  - `proto/src/ledger/{gates,core,words,index}.js` (the Ledger's gates and its window);
  - `proto/DESIGN.md` (§6.3, §8, §9.2, §10.1, §10.4, §11, §14, §17) and `proto/README.md` (lists the new check; still no word of the Ledger);
  - `scripts/proto_polish_check.mjs` (new) and `tests/proto_polish.test.mjs` (new).
- **Not touched:** `proto/src/ai/*`, `combat/kit.js`, `combat/index.js`, `src/`.
- No model names or `sk-ant` strings in the diff.

## IMPACT axes
- **Characters:** people and the ally get the see-through; all three people's speech uses the new group; the curs, the goblin and hostile people get edge marks.
- **States:** under cards and paused panels the pop-ups, prompt and person card are hidden, the Ledger window waits, and marks hide while paused.
- **Devices:** computer only, checked at 1280x720 and 1920x1080.
- **Claude online or offline:** speech behaves the same either way; the Truth-sense check used the stand-in chat, and the offline path is covered by the people and chapter checks.
- **Saves:** the `thornwood:ledger` format is unchanged; Truth-sense in a later run reads the saved stage.
- **Story branches:** the late wake works whether the goblin was beaten, spared or escaped early.
- **Not reached:** player builds, terrain, places, day/night (always dusk).

## Screenshots I looked at
`S/after/`: `see-follow-after@720.png`, `see-cutin-after@720.png`, `speech-edge-after@720.png`, `speech-end-after@720.png`, `speech-chat-after@720.png`, `mark-behind-after@720.png`, `ledger-window-after@720.png`, `ledger-window-after@1080.png`, `ledger-wake-after@720.png`, `picks-first-after@720.png`, `hook-cutin-after@1080.png`, `zoom-mark-left@1080.png`, `zoom-mark-behind@1080.png`.
Also `S/before/see-cutin-before@720.png`, `S/before/speech-end-before@1080.png`, `S/pairs/people-p-hook@1080.png` and `S/pairs/people-p-end@1080.png` (round 1 against now). All the before/after pairs are in `S/pairs/`.

## Still weak
1. **The hunter in the real hook cut-in:** in my run of the real hook scene she never stood on the camera's line (alpha stayed 1, nothing to thin). The proof for cut-ins is the staged hook-style shot. In the people check's hook card she stays solid because the card, not she, covers the player.
2. **Lost speech:** a third line fades out the oldest, and no log keeps it.
3. **Edge marks** show only for blows at you, not for a foe walking up. Behind you, the mark sits over the foe's head when only its head shows.
4. **See-through width:** it assumes a figure is 0.42 of its height wide; a wide creature ally would need its own number.
5. **Missing letterbox:** the late wake's moment can play without its letterbox bars; once I saw no bars, which suggests WORLD's cut-in scheduling refused the shot.
6. **Frame cost** is measured only in software rendering, and this time with another agent's browser running.
7. **No old-build hook run:** I did not run the new hook scene on the old build; round 1's people-check shot stands in for "before".