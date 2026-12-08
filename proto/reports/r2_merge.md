## Round 2 merge of Thornwood Edge (`proto/r2-merge`)

Both builder branches are merged into `proto/r2-merge`. I joined five seams between them, each with a test. Every check passes on the final head, run one at a time in the browser, and the branch is pushed.

- **Final head:** `990fd31`. `git ls-remote` shows the same commit.
- **Hearthlight is unchanged:** nothing under `src/` differs from `b840b2a` or from `origin/main`, and `origin/main` is an ancestor of this branch.
- **Not touched:** main, integration, pull requests, artifacts. CLAUDE.md says finished work goes to main; I followed the task's rule and left that to the orchestrator.
- **One history rewrite:** my first two merge commits were pushed without the required attribution lines. I rebuilt them with the same trees and parents and force-pushed, right away and before any other commit. Nothing was lost.

S = `/tmp/claude-0/-home-user/931d7381-cd1e-5612-a738-115b30cf8860/scratchpad/proto-r2-merge`

### What I merged and fixed
| item | how | proven how | result | evidence |
|---|---|---|---|---|
| Merge the goblin branch (`dcb1742`) | Merge commit `3a0c1f7` | Full test suite and every check | No conflicts | `git log` |
| Merge the polish branch (`bd89bd8`) | Merge commit `157383e`. Git merged `DESIGN.md`, `README.md` and `ledger/words.js` on its own; I read all three. | `npm test` on the plain merge: 1683/1683 | No textual conflicts. Both builders' tests are kept. | `S/npmtest1.log` |
| 1. The goblin's new plans and the edge mark | Its lunges to where your roll will end (circle-to-roll-side, meet-the-roll) aim about 2.95 m from you. That is outside the mark's 2.5 m ring, so 216 of 239 such wind-ups showed no mark. Every blow now records whom it is for (`target`), set by the goblin's AI and by the people who fight; the mark asks that. Polish's rule that the mark's code never mentions plans still holds. | `tests/proto_r2_merge.test.mjs`, which fails on the plain merge (meet-the-roll: 2 of 20 marked). Browser: a lunge 3 m from you shows one mark at the bottom edge, at both sizes. | Fixed | `d8a9346`; `S/checks/proto_r2_merge_check/mark-roll-end@720.png` |
| 2. The later Ledger wake and the new goblin | The new goblin flees early: in 10 of 12 chapter-bot runs it got away before minute 4. The late wake treated that as a finished fight, so the Ledger woke at 4:00 in an empty clearing while the goblin was due back. Polish's own DESIGN rule says a foe that will be met again wakes the Ledger in that fight. A goblin that got away unbeaten now counts as still to be met. A goblin spared after being beaten does not come back, so the quiet still wakes the Ledger for it. | Chapter test, which fails on the plain merge (woke at 240 s while the goblin was away from 226 to 271 s). Stand-in tests for escaped and spared. Browser at both sizes: no wake at 245.8 s of quiet with the goblin away; wake in its return fight. | 12 of 12 runs still wake. 10 now wake in the return fight (4.50 to 4.85 min); 2 wake in the quiet after the goblin was beaten before minute 4 (4.00 and 4.06). | `6639439`; `S/wake_merged.jsonl` (before), `S/wake_after_join.jsonl` (after) |
| 3. The polish see-through and the fight's own see-through | Two cases fell between the two rules: the goblin hopping round to the camera's side of you (it covers you in 2 to 5% of duel frames), and the hunter or a cur standing in front of the goblin you fight. Now there is one rule, using the fight code's own numbers rather than a copy. Nothing hides you or the foe you fight. A person at peace or the hunter thins to 0.4; a foe, or a person fighting you, thins only to 0.55 so its red wind-up glint still shows. | Node test. Browser: the goblin in front of you at 0.55; the hunter in front of the goblin at 0.4, with the goblin whole. | Fixed | `6773efb`; `see-goblin-front@720.png` |
| 4. The new plans in the Ledger's words | Polish's past tense covered only the first stage (Whispers). At Tallies, a beaten goblin's lines still said what it "will" do, the five new plans included. Every plan now has a past form (`PLAN_WORDS_PAST`), with the same count and plan. | Node test on real snapshots from the new goblin. Browser: "It saw you strike from far off 40 times. It meant to crowd you." | Fixed | `16d157a` |
| 5. Growth-check breakage at its root | The growth check's real-goblin scene failed at both sizes on the merged build (38/48). It gave the goblin 9999 health, but the new goblin regrows from your build when it wakes. It woke at 40 health, fled at 12 s, got away at 15 s, and left no fight for the Ledger to wake in. The scene now grows the goblin for the staged player first, then sets its numbers. | Node test: staging the old way regrows it to 40; the fixed staging keeps 9999 and it fights on | 48/48 | `cac534f` |
| New browser check | `scripts/proto_r2_merge_check.mjs` stages the four joins (mark, see-through, past tense, wake) at both sizes | Run alone | 24/24. The first run failed 2 steps at both sizes because a level-up card paused the game. The scene now takes waiting picks and requires that nothing is open. | `990fd31` |
| DESIGN and README | §6.3, §7.6, §8, §10.1, §10.2, §14, §17 and a new §17.1 listing round 2's joins; README lists the new check | — | — | — |

### Checks (final head)
| check | result |
|---|---|
| `npm test` | 1690/1690 (1683 on the plain merge) |
| proto Node tests | 161/161 |
| `npm run build`, then `node scripts/smoke.mjs` | Build passes; SMOKE PASSED |
| `npm run build:proto` | 1181 KB. The game's code has not changed since this build; later commits are tests, checks and docs only. |
| `proto_check` (base) | 58/58 |
| `proto_world_check` | 66/66 |
| `proto_fight_check` | 58/58, including the goblin builder's in-page duels |
| `proto_growth_check` | 48/48 after the fix (38/48 before, `S/checks/proto_growth_check.before-fix.log`) |
| `proto_people_check` | 74/74 |
| `proto_chapter_check` | 76/76. The Ledger wakes in the goblin's fight at both sizes. |
| `proto_verify_b_check` | 24/24 |
| `proto_polish_check` | 50/50 |
| `proto_r2_merge_check` (new) | 24/24 |

Logs for every check are in `S/checks/` (`run.log` lists each run with its time).

### The goblin's targets on the merged build
**In Node** (`node tests/proto_duel_sim.mjs`, 8 seeds, 12 rounds). Every table matches the goblin builder's to the digit: typical build on seeds 1–8 and 9–16, level 1, and the chapter bot's build.

| bot | measured on the merged build | target | met |
|---|---|---|---|
| masher | 0.07 overall, 0.00 from round 4 | ≤ 0.30 overall, ≤ 0.20 from round 4 | ✓ |
| fixed habit | 0.88 in rounds 1–3, 0.10 in rounds 7–12 | r1–3 ≥ 0.60, r7–12 ≤ 0.30 | ✓ |
| clicker | 0.02 in rounds 7–12 | ≤ 0.35 | ✓ |
| varied | 0.99 | ≥ 0.75 | ✓ |
| patient | 0.99 | ≥ 0.70 | ✓ |
| changer | 0.92 (2.5 switches per duel) | ≥ 0.65 | ✓ |

Seeds 9–16: masher 0.08 and 0.00 from round 4; habit 0.92 in rounds 1–3 and 0.17 in rounds 7–12; clicker 0.15 in rounds 7–12; varied and patient 1.00; changer 0.97. Files: `S/duel_typical.txt`, `duel_typical_9_16.txt`, `duel_level1.txt`, `duel_chapter.txt`.

**In the browser** (the fight check's duels), all targets pass at both sizes:

| bot | 1280x720 | 1920x1080 |
|---|---|---|
| habit, rounds 1–3 | 0.67 | 0.67 |
| habit, rounds 7–12 | 0.26 | 0.17 |
| masher, overall / from round 4 | 0.08 / 0.00 | 0.04 / 0.00 |
| clicker, rounds 7–12 | 0.00 | 0.25 |
| varied | 1.00 | 1.00 |
| patient | 1.00 | 1.00 |
| changer | 0.92 | 0.88 |

### Numbers
- **Frame cost** (milliseconds of the game's own JavaScript per frame, software rendering):

  | where | 1280x720 | 1920x1080 |
  |---|---|---|
  | base check | 2.01 | 2.02 |
  | world places (average, p95) | 1.81 (6.9) | 1.52 (2.5) |
  | a fight | 2.15 | 2.19 |
  | the whole chapter | 5.19 | 4.31 |

### Files changed (beyond the merges)
- **Game code:** `proto/src/ai/index.js`, `proto/src/combat/index.js`, `proto/src/combat/hud.js`, `proto/src/people/index.js`, `proto/src/ledger/index.js`, `proto/src/ledger/words.js`, `proto/src/world/see_through.js`
- **Docs:** `proto/DESIGN.md`, `proto/README.md`
- **Checks and tests:** `scripts/proto_growth_check.mjs`, `scripts/proto_r2_merge_check.mjs` (new), `tests/proto_r2_merge.test.mjs` (new)
- No model names and no `sk-ant` strings added; commit messages carry only the required attribution lines.

### Screenshots I looked at
All under `S/checks/`:
- `proto_check/foe@1080.png`, `proto_check/talk@720.png`
- `proto_world_check/world-cut-threat@720.png`
- `proto_fight_check/live-windup@1080.png`, `proto_fight_check/remembers@1080.png`
- `proto_people_check/p-strike@720.png`
- `proto_chapter_check/c-awaken@1080.png` (the hunter in front of the goblin is thinned), `proto_chapter_check/c-goblin@720.png`
- `proto_polish_check/ledger-wake-after@1080.png`
- `proto_r2_merge_check/mark-roll-end@720.png`, `proto_r2_merge_check/see-goblin-front@720.png`

### IMPACT axes
- **Player builds:** the goblin still grows by what you carry. A scene that sets its numbers by hand must grow it first. The duel tables were re-measured at level 1, the typical build and the chapter build.
- **Characters:** every blow names its target (the goblin, the curs, hostile people). The see-through now covers foes and people fighting you.
- **States:** a beaten foe's body is left to the fight code's fade. A level-up card stops the Ledger's quiet, as polish intended.
- **Story branches:** beaten early wakes the Ledger in the quiet; got away wakes it in the return fight; spared wakes it in the quiet.
- **Saves:** the Ledger's saved format is unchanged.
- **Devices:** computer only, checked at 1280x720 and 1920x1080.
- **Not reached:** terrain, places, day/night, Claude online or offline.

### Still weak
1. **Browser duel numbers move with the page's random state.** Every target passes, but the habit's rounds 7–12 measured 0.26 at 720, close to the 0.30 limit. The builder's own earlier runs varied by size in the same way.
2. **The Ledger assumes a goblin that got away unbeaten will come back.** The story always brings it back today. If a later story lets it go for good, the Ledger would wait for the rest of that run.
3. **The see-through for foes was measured only in Node,** with approximate figure heights (2 to 5% of duel frames). In the browser it was checked only in staged shots.
4. **Weak evidence in one wake step:** at 1080 the awakening's on-screen words had already faded when read, so that step proves only that it was not the quiet wake's moment.
5. **No browser run on the plain merge:** I did not run the new browser check against the plain-merge build. The Node tests show each fix failing before and passing after.
6. **Changed from polish:** hostile people now thin to 0.55 rather than polish's 0.4.
7. **The builders' own Still-weak lists still apply:**
   - varied and patient players win about 99%;
   - `outstep-heavy` and `feint-bait` almost never land;
   - the masher loses every round from round 2;
   - lost speech, edge marks only for blows, a fixed see-through width;
   - frame cost measured only in software rendering.