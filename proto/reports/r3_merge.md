# Round 3 merge of Thornwood Edge (`proto/r3-merge`)

## What is new, in a player's words

- **Real 3D characters.** You, the hunter, the sell-sword, the peddler, the goblin and the curs are
  now low-poly 3D figures (Kay Lousberg's KayKit adventurers and a fox, both free to use; credits
  in `proto/CREDITS.md`). They walk, run, strafe, roll, swing, block, flinch and fall with real
  animations, and every swing's blade lands exactly when the blow lands.
- **Moving like an action game.** WASD moves where the camera looks; keep walking out of a fight
  and you break into a run. Turning is smooth. Locked on a foe, A and D circle it and S backs away.
- **A new camera.** Click the game and the mouse is yours for looking around (Esc gives it back
  and pauses). The camera stays behind your shoulder, never goes inside a wall or a tree, and the
  wheel zooms. **Q** (or the middle button) locks onto a foe and frames you both; **Tab** picks the
  next foe.
- **Sound everywhere** (all made by the game, no files): footsteps you hear exactly as your feet
  land (dirt on the path, grass off it), and quieter, placed footsteps for the goblin, the curs and
  the people; a swing's whoosh that peaks with the blow; hits, guards, parries, rolls; the goblin's
  wind-up hiss with its red blade, its laugh, its squeal; the curs; each person's murmur in their
  own voice; crickets, wind, the lanterns' hum and the campfire by place; quiet original music that
  tenses when a foe is near and drums in a fight; a little click when you lock on and let go.
  Nothing plays before your first click.
- **A Settings screen** (the button on the title and pause cards, or **O**): Sound (five volumes and
  mute; **M** mutes anywhere), **Camera** (mouse speed, invert up and down), **Claude** and Controls
  (every key, including the new ones).
- **Where the API key goes:** Settings → Claude. Save key, Test key, Forget key. The key is kept
  in your browser only and never shown again. On claude.ai no key is needed.
- **The smarter goblin** (round 2, kept): it learns your habits and acts on what it predicts, and
  stays a real duel whatever your level. Mash, or repeat one rhythm, and it beats you; vary your
  moves or wait for its lunge, and you win. Every attack it makes has a visible wind-up.

## What I did

**Step 1, merge.** On `proto/r2-merge` (990fd319), with merge commits, in order:
`proto/r2-verify-a` (70038f7), `proto/r2-verify-b` (d968673), `proto/r2-sound` (d9d01fb),
`proto/r3-3d` (15d7f33). Conflicts, each read both ways and both sides kept:
`ledger/index.js` (verifier A's `page()` and verifier B's `view()`, the same window state);
`people/index.js` `sayAloud` (polish's two-at-a-time pop-up group and sound's `person:speak`);
DESIGN §14, §17.2/§17.3 (verifier B's section renumbered §17.3) and §18; README's check list. The
3D merge was clean. Both round 2 verifiers' fixes and tests kept. Verifier A's half-done browser
check is finished (it now opens with the free mouse, see below) and in the default run: 18/18.
Verifier B's browser check is kept (its moment window tuned for software frames).

**Step 2, the seams** (`tests/proto_r3_merge.test.mjs`, 13 tests, each failing on the plain merge;
`scripts/proto_r3_merge_check.mjs`, 40 steps, captured mouse):

| seam | what I did |
|---|---|
| a. Settings | a **Camera** section on `game.rig.settings()` / `setSensitivity` / `setInvertY`; Controls lists mouse look, Q or the middle button, Tab, the wheel, O and M; the pause card's key lines list O and M; no Ledger word before it wakes. Opening Settings frees the mouse; after it closes a click takes it back (and is not a swing) |
| b. Sound and the 3D bodies | each gait's foot plants measured on the model's toes (`clips.js` `PLANTS`, checked against `anims.glb` by a test); a body emits `body:step` as its foot lands. Your footfalls are your feet; the goblin's (0.4), curs' (0.3) and people's (0.5) are quieter and positional. A swing's whoosh starts where its clip starts the swing (`actor.swingAt`), on the game clock, so it peaks at `hitAt`; a feint or an interrupted swing makes no whoosh; hits sound on `combat:hit` at `hitAt`. Lock-on (Q, middle, Tab) clicks, and clicks again when the lock ends by itself |
| c. Round 2 with the new camera | unchanged code, proven in the browser: the 3D bodies honour the see-through (`fx.alpha`), the edge mark projects through `rig.toScreen` to the right side, the Foresight ghost is a pale see-through 3D clone, round 2's merge check passes with the captured mouse |
| d. The mouse | players get the captured mouse (no `?mouselock` in the URL). Round 1's checks and round 2 verifier A's open with `&mouselock=0` (the free mouse: headless Chromium's renderer crashed under pointer lock in that check's real-click duels); the 3D, sound, polish, round-2 merge, round 2 verifier B, round 3 merge and both round 3 verifier checks use the captured mouse |
| e. Duel targets | all hold, Node and browser (numbers below) |

Two real game bugs found by the checks on the merged build, fixed at the root with tests:
- **The Ledger never woke in a fight with the hunter beside you.** Verifier B's lull rule counted
  her swings at the goblin as blows near you, so a fight with her in it never had a lull. Her
  blows no longer count (test fails before, passes after; DESIGN §10.1, §17.4).
- **No click when a lock ended by itself** (from tester A's list).

Check-only fixes on the merged build: the sound check counted the villagers' new footfalls as
yours and walked where the old camera looked; the growth check stepped the game without frames,
so the Ledger's in-fight hold never ended; the chapter check now accepts round 2's rule that a
goblin which got away wakes the Ledger in its return fight, and counts the end card besides the
Ledger window it covers by design.

## The two testers (Step 3)

Each played with a fresh view and no trust in the reports, on its own branch; their commits are on
`proto/r3-merge` (cherry-picked, the session line in their messages set to this task's).

**A, the fight in 3D** (`proto/r3-verify-a`, report `proto/reports/r3_verify_a.md`):
- *Lock-on hid the goblin behind you* at fighting range (35% covered at 1 m; 215 of 231 close
  steps over 25%): the framing angle widened, 0% at 1 m.
- *Locked on, D spiralled in and A out, S slanted*: the keys now go by the line to the foe.
- *The goblin's hunch spun its back* while it stood still (the bend added every frame): a pose now.
- Measured: every hit frame on its blow within one 1/60 s step; the whoosh 0.03–0.07 s before the
  blow; red blade and eyes ≥ 0.92 through every wind-up; no blow without a wind-up; every Ledger
  plan matched the goblin's snapshot over 3 habit changes.

**B, the whole chapter in 3D** (`proto/r3-verify-b`, report `proto/reports/r3_verify_b.md`):
- *A refused key's Test said "their own lines answered… check the key in Settings" while in
  Settings*: now "Your Claude API key wasn't accepted." and the API's reason.
- *The how-to's key map never named O or M*: a row for them.
- *The peddler's hail sat on the look hint*: speech keeps clear of the E prompt, the person card
  and the hint.
- *A misled Claude made the hunter say "I will come with you" while she stood still*: replaced by
  her own line unless the game decided she joins.
- Confirmed: no AudioContext before the first click; the key never in the page; feet on the
  ground (0.02 m); the hunter not won by words, the sell-sword never a friend, gold buys his
  truce, the peddler's secret never in chat before the hook; the Ledger never before minute 4
  (15 of 16 Node runs woke at 4.00–4.88 min; the 16th ended at 2.07 min, rightly asleep);
  speech pop-ups at most 2, never over a card; `artifact.html` from file:// loads the 3D cast.

Each tester's fixes have a test that fails before and passes after, and before/after screenshots.

## Checks (final head)

| check | mouse | result |
|---|---|---|
| `npm test` (Hearthlight + test game) | — | 1759/1759 (proto: 231/231) |
| `npm run build` + `node scripts/smoke.mjs` | — | builds; SMOKE PASSED; nothing under `src/` changed since b840b2ac |
| `npm run build:proto` | — | `dist/proto/artifact.html` 4.10 MB (index.html 4.10 MB), under 8 MB |
| `proto_r3_merge_check` (new) | captured | 40/40 |
| `proto_sound_check` | captured | 94/94 |
| `proto_r3_verify_a_check` | captured, stepped | 24/24 |
| `proto_fight_check` (with the in-page duels) | free | 58/58 |
| `proto_r2_verify_a_check` | free | 18/18 |
| `proto_chapter_check` @1080 | free | 36/36 (the goblin got away at 0:53; the Ledger woke in its return fight at 1:55) |
| `proto_r2_verify_b_check` @1080 | captured | 24/24 |
| `proto_r3_verify_b_check` @1080 | captured | 34/34 (its sparing run plays only at 720 and was not rerun after its check fix) |
| `proto_growth_check` @1080 | free | 24/24 |
| `proto_verify_b_check` @1080 | free | 12/12 |
| `proto_3d_check` | captured | 80/80 (before the testers' fixes) |
| `proto_check` | free | 58/58 (before the testers' fixes) |
| `proto_world_check` | free | 66/66 (before verifier B's fixes and the lull fix) |
| `proto_people_check` | free | 74/74 (before verifier B's fixes and the lull fix) |
| `proto_polish_check` | captured | 50/50 (before verifier B's fixes and the lull fix) |
| `proto_r2_merge_check` | captured | 24/24 (before verifier B's fixes and the lull fix) |
| `dist/proto/artifact.html` from file:// | — | title card, 3D cast ready (4 bodies), no page error |

Every browser check ran alone, in headless Chromium with software rendering. At the author's
request (they play at 1920x1080 only) the last reruns ran at 1920x1080 only, and the six checks
marked "before" were not run again on the final build: they passed on a build missing only the
testers' and the lull fixes, none of which they exercise directly.

## Numbers

- **Frame cost** (ms of the game's own JavaScript per frame, `loop.stats.cpuMs`; the 8 ms budget
  leaves room for the GPU at 60 fps): in a fight 5.53 ms at 1920x1080 and 6.62 ms at 1280x720;
  the whole chapter 7.3 ms at 1080. The 3D bodies' own share 0.2–0.5 ms for seven bodies.
  Headless software rendering draws 4–5 frames a second; a real graphics card does the drawing.
- **Build**: `dist/proto/artifact.html` 4.10 MB (the models are 2.7 MB of it).
- **The goblin's duels** (share of 12 rounds the player wins):

  | bot | target | Node (8 seeds) | browser 1280x720 | browser 1920x1080 |
  |---|---|---|---|---|
  | masher | ≤ 0.30 overall, ≤ 0.20 from round 4 | 0.08 / 0.00 | 0.13 / 0.00 | 0.08 / 0.00 |
  | one fixed habit | rounds 1–3 ≥ 0.60, 7–12 ≤ 0.30 | 0.83 / 0.21 | 0.71 / 0.10 | 0.71 / 0.10 |
  | steady clicker | rounds 7–12 ≤ 0.35 | 0.13 | 0.17 | 0.08 |
  | varied | ≥ 0.75 | 1.00 | 1.00 | 0.92 |
  | patient | ≥ 0.70 | 1.00 | 0.83 | 1.00 |
  | changes when countered | ≥ 0.65 | 0.91 | 0.79 | 0.92 |

  Node, seeds 9–16: masher 0.08/0.01, habit 0.75/0.19, clicker 0.13, varied 1.00, patient 1.00,
  changer 0.94. Level 1 and the chapter's build also meet every target.

## Screenshots I looked at

- `file-cast.png`: the built single file from file://: the knight in front, the peddler under the
  lantern by his cart, the hunter by the well, all 3D, warm lantern pools at dusk.
- `proto_r3_merge_check/settings-camera@720.png`: Settings → Camera: mouse speed slider at 100,
  the invert box, the hint; tabs Sound, Camera, Claude, Controls.
- `proto_r3_merge_check/foresight-ghost-3d@1080.png`: the goblin staged behind the player; the
  ghost's check is by data (in the picture the goblin is mostly hidden behind the player).
- `proto_chapter_check/c-end@720.png`: the end card: "The cart and the clearing", the three
  outcomes and "Who is the thorn?", Play again / Stay a while; the Ledger chip at the right.
- `proto_sound_check/s-pause@720.png` (earlier run): no pause card. It showed the check's
  waiting level-up pick taking the Esc; the check now takes waiting picks first.
- `proto_fight_check/threat-cur@1080.png` (an overloaded run): the flat pixel figures, because
  the 3D models had not loaded yet at 4 frames a second. That is the game's designed fallback.

## Repository hygiene

- `proto/r3-merge` descends from `origin/main` (b840b2ac).
- No `sk-ant` string followed by key characters in the tree, in the history since b840b2ac or in
  `dist/proto` (only obvious stand-ins in tests and the bare prefix).
- No model identifier added since b840b2ac. The one in the bundle is Hearthlight's own default
  in `src/core/settings.js`, unchanged.
- `play-thornwood.bat` and `scripts/update.mjs`, read line by line: `update.bat` runs
  `npm install` when `package-lock.json` changed (it did: glTF Transform) or three.js or esbuild is
  missing; `play-thornwood.bat` installs if three.js or esbuild is missing, then builds. The build
  needs only three.js and esbuild: glTF Transform is only for `scripts/proto_assets.mjs`, and the
  build embeds the committed models from `proto/assets/`. None of the new packages has an
  install script. So a fresh Windows checkout works.
- Not pushed to `main` or `integration` (the task's rule), so `update.bat` will not pick this up
  until it is moved to `main`.

## Final head

The code and checks are at `062a665f1e49941c1b2591d9bad1b3832667155b`; the one commit after it adds only this report's final numbers (its sha is in the final message and `git log`).

## Still weak

- **Backpedalling while locked on slides the feet** (the pack has no backward run).
- **A goblin pressed in under 1 m can still stand partly behind you.**
- **The goblin's introduction cut-in** shows it small and dark, away from the fire, and crops your
  head at the corner.
- **The end card keeps the sell-sword's stale health bar** after he has left; the cards' × floats
  beside the title.
- **Headless Chromium and the captured mouse**: pointer lock slows headless Chromium to a crawl
  and once crashed its renderer, so long real-click duels run with the free mouse. The captured
  mouse's feel on a real mouse is unproven by a machine: please try it.
- **The mix was set by reasoning** (headless cannot hear). Levels want a listen on a real computer.
- **Six browser checks were not rerun on the final build** (see the table), and tester B's
  sparing scene (spare the beaten goblin with E) was not rerun in the browser after its check
  fix; sparing itself is covered by the Node tests and the polish check.
- **Frame cost was measured only in software rendering**: the game's own time is well inside the
  budget, but a real-GPU frame rate was never measured.

## IMPACT axes (CLAUDE.md)

Thornwood Edge is its own game in `proto/`; nothing under `src/` changed.
- **Player builds**: the swing sounds follow the combo and the clip; the goblin still grows with
  your build (duels re-measured at level 1, the typical build and the chapter's).
- **Terrain**: footfalls by ground, dirt or grass, from each foot's own landing.
- **Places**: ambience per place unchanged.
- **Characters**: every kind of body has feet: people, the goblin and the curs.
- **States**: a feint or an interrupted swing makes no whoosh; a fallen body makes no footfall.
- **Devices**: computer only; the Camera settings are for the mouse; phone controls untouched.
- **Day/night, weather**: one dusk, nothing to do.
- **Claude online or offline**: Settings → Claude unchanged but for the Test key's wording.
- **Saves**: no save format changed; settings kept as before (`thornwood.camera`, `thornwood:sound`).
- **Story branches**: with the hunter beside you or not, the Ledger wakes in the goblin's fight;
  a goblin that got away wakes it in its return.
