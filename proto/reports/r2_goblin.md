## The goblin, round 2: a real duel at the level you meet it

All the targets are met at the build you meet the goblin with. I measured them in Node over 8 seeds and again over 8 more, and confirmed them in the browser at both screen sizes for every bot (all six, not just the three required). The goblin now acts on what it predicts you will do next. It also grows by part of what your levels gave you, so a learned habit costs more than your stats can pay.

All checks pass. The branch is `proto/r2-goblin` from b840b2a, pushed; head `dcb1742` matches the remote. Nothing was pushed to main or integration, no pull requests, no artifacts. CLAUDE.md says to push to main; I followed the task's rule and left that to the orchestrator.

### What I built
| item | how | proven how | result |
|---|---|---|---|
| Your build when you meet it | Ran the chapter bot over 10 first runs and recorded the build at the goblin's first sight | `sim/build_at_goblin.mjs` (scratchpad) | Every run: level 3, 60 XP, 4 points unspent, 2 cards, 0–1 plain or fine gear. **Typical build** = those points spent and the strongest common picks (Strength 2, Vitality 2, Keen Edge, Thick Skin, a fine Wolftooth charm): 56 health and 5.5 per light swing, against 30 and 3 at level 1 |
| The model predicts | `opener_model.js` now keeps:<br>- the beat of chained swings: interval, evenness, the gap after a third swing<br>- the rhythm of rushed (mashed) swings<br>- `predictBefore(cut)`: its guess as it stood when it last saw you | Model test. The fairness test also makes the brain throw if it ever asks for a fresher guess; it never does, and every guess it uses is at least 0.22 s old | Pass |
| The slip (a new goblin move) | A crouch of at least 0.15 s, then a hop aside during which it cannot be hit for 0.27 s. Its stab winds up through the hop (0.3 s, red glint), then it darts in. A slip that lands recovers in 0.1 s; one that misses recovers in full | Combat and fairness tests | Pass |
| Predictions drive counters: 5 new plans | `slip-the-beat`: slips the swing your rhythm promises, timed from the last swing of the chain it saw<br>`wait-out-flurry`: slips each rushed swing and stabs the stumble after it<br>`outstep-heavy`: steps back out of a heavy's reach, then strikes the long recovery<br>`meet-the-roll`: lunges to where the roll it predicts will end<br>`flank-guard`: dirt first, then a stab from your open side while you are blind | Test "counters per plan": each new plan is used against the habit it answers. Counts are true: hits and misses never exceed uses. Every plan the snapshot names was really used | Pass |
| Smarter in general | - The opener counter is now a slip timed to your press<br>- No plain stab into a free hand (your 0.13 s swing lands before its 0.3 s stab)<br>- Springs back out of reach after landing a slip<br>- Against a roller, feints until you have rolled 3 times in 3.2 s<br>- Flees before any counter when badly hurt and losing | Duel tables below | — |
| It needs to see a habit before betting on it | `sureOf = confidence × (1 − exp(−count / n))`. n is 20 for openers, roll sides and how you answer its wind-up, and 12 for everything else. Plan words in the Ledger follow the same rule, so they stay true | Test | A fixed habit wins its first rounds and loses later ones |
| Combat changes | - A blow that lands while the target is recovering makes it reel 0.4 s, both ways<br>- A heavy that hits nothing stumbles (+0.3 s)<br>- Bots can no longer see wind-ups or openings through thrown dirt | Kit test | Pass |
| Growth rule (DESIGN §7.6) | The goblin takes 0.7 of your gain:<br>- its health follows how hard your swing hits compared with a new player<br>- its blows follow how much more health you have than a new player<br>- a small floor by level alone: +0.15 health and +0.1 blow strength per level<br>- capped at 2.5 times; set when it spawns, wakes, goes home, or you get up; never mid-fight<br>At the typical build: 63 health (×1.58), blows ×1.61. A level-3 player who spent nothing meets 52 health (×1.3) and ×1.2 | Growth test; chapter check | I first tried scaling by level alone. A level-4 player with nothing spent then fell in the chapter check, so the goblin now reads what you actually carry. The floor exists because without it the chapter bot (which never spends points) killed the goblin before minute 4, so the Ledger never woke (the merge test caught this) |
| Ledger words for the new plans | Five plain, true lines in `PLAN_WORDS`, e.g. "It has caught your rhythm: it will slip the swing that comes next and cut in after it." | Test: every plan has its words | Pass |
| New bots | `clicker`: clicks every 0.45 s ±0.03, so each press chains the combo<br>`changer`: cycles 4 habits (light opener + roll left, heavy + roll right, patience + roll back, light + parry) and switches after 2 counters in a row | Node and browser duels | — |

### Wins per bot: before and after
Typical build, 12 rounds, 8 seeds (`node tests/proto_duel_sim.mjs`). Wins are the bot's (the player's) share of rounds. "before" is the round-1 goblin, measured with the same new sim and bots.

| bot | before: all / r1–3 / r4+ / r7–12 | after: all / r1–3 / r4+ / r7–12 | target | met |
|---|---|---|---|---|
| masher | 1.00 / 1.00 / 1.00 / 1.00 | 0.07 / 0.29 / **0.00** / 0.00 | ≤ 0.30 overall, ≤ 0.20 from round 4 | ✓ |
| fixed habit | 0.99 / 1.00 / 0.99 / 1.00 | 0.35 / **0.88** / 0.18 / **0.10** | r1–3 ≥ 0.60, r7–12 ≤ 0.30 | ✓ |
| clicker | 1.00 / 1.00 / 1.00 / 1.00 | 0.28 / 0.83 / 0.10 / **0.02** | r7–12 ≤ 0.35 | ✓ |
| varied | 1.00 | **0.99** | ≥ 0.75 | ✓ |
| patient | 1.00 | **0.99** | ≥ 0.70 | ✓ |
| changer | 1.00 | **0.92** (2.5 switches per duel) | ≥ 0.65 | ✓ |

On seeds 9–16 the picture is the same: masher 0.08 overall and 0.00 from round 4; habit 0.92 in rounds 1–3 and 0.17 in rounds 7–12; clicker 0.15 in rounds 7–12; varied and patient 1.00; changer 0.97.

**Growth still matters.** Level 1 with no gear, after (before in brackets):

| bot | wins | health left |
|---|---|---|
| masher | 0.02 [0.34] | 0.01 |
| habit | 0.17 [0.25] | 0.09 |
| clicker | 0.24 [0.96] | 0.15 |
| varied | 0.98 [1.00] | 0.71 |
| patient | 0.96 [1.00] | 0.69 |
| changer | 0.86 [0.98] | 0.56 |

Every bot wins no more and keeps less health than at the typical build (health left there: 0.02, 0.17, 0.19, 0.76, 0.75, 0.67).

The chapter bot's own build (two skill cards, a shortsword, points unspent): masher 0.02, habit 0.67 in rounds 1–3 and 0.08 in rounds 7–12, clicker 0.13 in rounds 7–12, varied 1.00, patient 1.00, changer 0.89.

**In the browser** (stepped rounds in the built page at the typical build, through GROWTH's own state; the goblin had 63 health). Results were identical at both sizes:
- habit (7 seeds): 0.67 in rounds 1–3, 0.05 in rounds 7–12
- masher: 0.08 overall, 0.00 from round 4
- clicker: 0.08 in rounds 7–12
- varied: 1.00
- patient: 1.00
- changer: 0.96

**How each plan did** (typical build, 8 seeds; uses / landed / missed). Each row is summed over the duel where that counter answers the bot's habit:
- wait-out-flurry (vs masher): 703 / 590 / 109
- slip-the-beat (vs clicker): 644 / 480 / 152
- vs the fixed habit:
  - sidestep-first-swing: 240 / 105 / 67
  - circle-to-roll-side: 558 / 336 / 0
  - meet-the-roll: 42 / 19 / 0
- vs the changer:
  - dirt-on-guard: 26 / 20 / 0
  - flank-guard: 7 / 4 / 0
  - outstep-heavy: 8 / 0 / 0

### Checks
| check | result |
|---|---|
| proto Node tests | 139/139 |
| `npm test` | 1668/1668 |
| `npm run build` and smoke | build OK, SMOKE PASSED; `src/` diff is empty |
| `proto_fight_check` (both sizes) | 58/58, frame cost 2.04 ms at 720 and 2.37 ms at 1080 |
| `proto_chapter_check` | 76/76 |
| Chapter sim (Node) | 12 of 12 runs ended (4 seeds × first / varied / habit), 0 falls, the Ledger woke at 4.5–4.85 min |

Earlier fight-check runs had two timing flakes in the banner checks (`threat@1080`: the curs' banner once, the letterbox once). The 1080 size re-run alone passed 29/29, and the final full run passed 58/58.

### Files changed
Mine: `proto/src/ai/{opponent_model,goblin_brain,index,foes,perception,bots}.js`, `proto/src/combat/{index,kit}.js`, `tests/proto_fight.test.mjs`, `tests/proto_duel_sim.mjs` (new), `scripts/proto_fight_check.mjs`, `proto/DESIGN.md` §7.1–7.6 and §8.

**Outside my files:**
- `proto/src/ledger/words.js`: 5 `PLAN_WORDS` lines (GROWTH's file)
- `proto/README.md`: a "goblin in the clearing" paragraph
- `tests/proto_fight_sim.mjs`: clears what the goblin saw between rounds

GROWTH's numbers are unchanged.

### Screenshots I looked at
All under `/tmp/claude-0/-home-user/931d7381-cd1e-5612-a738-115b30cf8860/scratchpad/proto-r2-goblin/`:
- from earlier fight-check runs (some of their folders were overwritten by later runs): `fight/live-windup@720.png`, `fight/threat-goblin@1080.png`, `fight1080/live@1080.png`
- from the final chapter check: `chapter/c-awaken@720.png`, `chapter/c-gear@1080.png` (the `c-gear@1080.png` I looked at came from the failing level-only run; the final run rewrote that file)

Number tables are `final_*.txt` (after) and `baseline_*.txt` (before) in the same folder.

### IMPACT axes
- **Player builds:** the goblin grows by part of what you carry, with a floor by level; I measured level 1, the typical build and the chapter bot's build.
- **Characters:** the goblin gains the slip and 5 plans. The counter-reel rule also applies to the people's fights.
- **States:** counter reel (0.4 s), heavy stumble, slip immunity during the hop.
- **Devices:** computer only, checked at 1280x720 and 1920x1080.
- **Saves:** the goblin's memory now also keeps the beat and the flurry; older saves still load.
- **Story branches:** the chapter still ends every run in Node and the browser; a player who never changes their habit loses more.
- **Terrain:** the slip only hops to ground with room.
- **Places, day/night, Claude online/offline:** not reached.

### Still weak
1. **Varied and patient players almost never lose (99%).** The targets allow the goblin to be harder against them.
2. **Some counters barely work:**
   - `outstep-heavy` and `feint-bait` land almost never against these bots
   - `flank-guard` is rare, because bots turn to face it instantly
   - two habits are never beaten: patience with a roll back, and a light opener with a parry
3. **The masher loses every round from round 2.** That is harsher than the target needs.
4. **The typical build is the strong end.** It assumes points spent and two good boons; the chapter bot's own build loses more.
5. **Browser numbers swing with the page's random seed.** An earlier version at 1080 measured the habit's rounds 1–3 at only 0.43, which led me to the per-kind betting rule.
6. **The Ledger shows plan words later than before**, because of that betting rule.