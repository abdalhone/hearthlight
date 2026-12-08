# Round 3, verifier A: the fight in 3D

Branch `proto/r3-verify-a`, from `proto/r3-merge` (e51cadd). I played the game in Chromium at
1280x720 and 1920x1080, with the captured mouse (no `?mouselock`), and wrote down what I measured.
I did not rely on the earlier reports.

## How

- **Real time, real keys** (`?skipintro&seed=7`, the first click takes the mouse, Q, WASD): a
  goblin fight in the clearing, with screenshots. The machine was shared and heavily loaded
  (load average 10–12 on 4 cores). It drew 1 to 4 frames a second, and one real-time script ran
  past 15 minutes. So the measurements are **stepped**: the game is paused for the check and
  stepped by hand, 1/60 s at a time. Each step is drawn into the 3D bodies (`view.render`) and the
  camera (`rig.apply`), and keys are pressed through `input.inject` (the same path a key takes).
  This way every step of play is seen. That is `scripts/proto_r3_verify_a_check.mjs` (PASS/FAIL,
  exit code), and it now passes 24/24 at both sizes.
- **The duel bots in the page** (`scripts/proto_r2_verify_a_check.mjs --only duels,change`, on
  the 3D build): 12 rounds per bot against one goblin that keeps what it learned, and the Ledger's
  page checked against `ai.snapshot` while a player changes habits.
- **Node**: the camera rig and `controlPlayer` with a real `THREE.PerspectiveCamera`, and the
  goblin's real 3D body with its real clips (`tests/proto_r3_verify_a.test.mjs`).

## What I found

### Broken, now fixed

1. **Locked on, the goblin hid behind the player's body.** The framing angle was capped at
   0.55 rad. At the duel's range (the goblin's stab reaches 1.45 m, and it presses to about 1 m),
   the player's screen box covered 35% of the goblin's box at 1.0 m, 49% at 0.8 m and 64% at
   0.6 m. In a live locked fight (stepped, 600 steps), 215 of 231 close steps were more than 25%
   covered, and on 41 steps one of the two was off screen. Screenshots
   `testers/a/ex1-stand-720.png` and `testers/a/lock-held-1m-before-720.png`: the goblin is a
   lump behind the knight's head and the diamond floats over it. **Fix:** the angle grows up to
   0.95 rad at close range. The held goblin at 1 m is now 0% covered
   (`testers/a/lock-held-1m-after-720.png`: it stands beside the knight, whole). In the live fight,
   0 steps are off screen and the close-range cover falls from 0.41 to 0.29.
2. **Locked on, WASD went by the camera, not the foe.** The view looks at an angle to the line to
   the foe, so D spiralled in toward the goblin (52% of each step went toward it), A spiralled out,
   and S backed off at a slant. Locked rolls with A went back-left (31° off), which the goblin's
   model reads as the player's side. With the wider angle from fix 1, A and D would have become
   "back" and "forward" rolls for the model. **Fix:** locked on, the keys go by the line to the foe
   (W toward it, A and D round it, S straight back). In the browser the drift is now under 0.08
   (that is the curve of circling), and each roll plays its own clip (A → Dodge_Left,
   D → Dodge_Right, S → Dodge_Backward, W → Dodge_Forward).
3. **The goblin's hunch spun its back.** `Actor3D.postPose` added the hunch to the spine, chest and
   head every frame, but the mixer writes a bone only when its clip's value changes. The idle does
   not move those bones, so the bend piled up 0.176 rad a frame: in the browser the spine reached
   15.5 rad after a few seconds. The same happens on any frame with a still clock (a pause,
   hit-stop). So a goblin waiting in the clearing, held by the story or watching the curs, spun
   its back over and over. In `testers/a/lock-held-1m-before-720.png` and `ex1-lock-720.png` it
   looks folded onto the ground. **Fix:** where the mixer left the bone, last frame's bend is taken
   off first. After the fix the spine holds at 0.176 rad and the goblin stands hunched
   (`testers/a/gob-hold-running-after-720.png`, `lock-held-1m-after-720.png`).

| fix | commit | test (tests/proto_r3_verify_a.test.mjs) | before | after |
|---|---|---|---|---|
| framing at the duel's range | 5fca590 | lock-on at the duel's range: the goblin stands clear… | fails (35% at 1 m) | passes |
| WASD by the line to the foe | 5fca590 | locked on, A and D strafe round the foe… | fails (D 0.52 toward it) | passes |
| the hunch | 3a695d3 | the goblin's hunch is a pose, not a spin… | fails (1.00 rad in 30 frames of a still clock) | passes |
| browser check, DESIGN §17.5, README | d921ccd | — | — | 24/24 at both sizes |

### Sound and measured (at both sizes)

- **Hits land on their frame.** Every swing's clip passes its measured hit frame at the kit's
  `hitAt`. Its blow (`combat:hit`, or the guard or parry) is in that step: +0.003 to +0.017 s,
  which is under one step. This held for the three light swings (chop, slice, stab), the heavy,
  and the goblin's stab, lunge, slip and dirt.
- **Sounds.** The whoosh starts 0.027–0.043 s before a light blow, 0.067 s before the heavy, and
  0.03–0.04 s before the goblin's. The hit sound plays in the same step as the blow. The goblin's
  wind-up sound plays at the start of each of its wind-ups, the lock-on plays its click, and each
  of 35–57 footfall sounds is a planted 3D foot in the same step (none unpaired).
- **The goblin's wind-ups read.** Through every wind-up, the red glint on the blade and eyes stays
  at 0.92 or more. Every wind-up lasts 0.3 s or more (stab 0.4, lunge 0.64, slip 0.38, dirt 0.38).
  The raised pose is reached by the dash and held near the clip's `top`, and no blow landed on me
  without a wind-up.
- **Mash vs thoughtful** (12 rounds per bot, the build you meet it with, the Ledger at Tallies).
  The masher won 0.17 of rounds 1–3, then 0.00. A one-habit player went from 0.83 to 0.08. A
  steady clicker won 0.08 of rounds 7–12, and the back-roll habit went from 0.67 to 0.00. The
  varied and patient players won 1.00, and the player who changes when countered won 0.88. Every
  plan on the Ledger's page was one the goblin held (longest wrong: 0.00 s over 3 habit changes).
- **Frame cost in a fight.** Seven 3D bodies (the goblin, two curs and the people), about
  100 draws, about 161k triangles. At 1920x1080, `loop.stats.cpuMs` averaged 19.0 ms (p95
  25.7 ms): the update took 1.11 ms and the render call 17.9 ms, of which the 3D bodies took
  0.21 ms. At 1280x720 it was 17.5 ms, split 1.19 + 16.35 with 0.18 ms for the bodies. Headless
  Chromium draws with software GL here, so the render call carries the GPU's work. On top of that
  the machine was shared and loaded. The game's own steps and bodies cost about 1.4 ms.
- **Camera.** In the stepped live fight the view turned at most 0.065 rad in a step after the fix,
  against 0.042 before. The wider angle moves more when the goblin hops between 0.6 and 2.7 m. I
  saw no snap.

### Still weak (not fixed)

- **Backpedal foot slide.** A locked backpedal at the kit's 3.6 m/s plays `Walking_Backwards` at
  its rate limit (2.4). Its feet carry only 41% of the ground covered, and the rest slides. The
  pack has no backward run. The options are a reversed jog clip (its plants would need measuring
  for reverse play) or a slower backpedal (a balance change). Both are for the author.
- **Very close goblin still overlaps.** A goblin pressed in under 1 m still stands partly behind
  the player: 29% average cover under 1.6 m in the live fight
  (`testers/a/check/cost-fight@1080.png`: the goblin and a cur behind and under the knight). The
  player's 3D body thins only to 0.78 there (the flat sprite thinned to 0.55).
- **No click when the lock drops by itself.** When the lock drops because the foe falls or is
  22 m away, no `camera:lock` fires and there is no click.

### What I did not get to

- A real-time check of whether the lens goes inside a mesh during a fight by the cottages, trees
  and fence. Round 3's `proto_3d_check.mjs` lens part covers it when walking, but I did not rerun
  it, so I have no fight-specific numbers.
- Tab between several foes; a fight against the curs on their own.
- The real-key behaviours of round 2's check (`--only keys`: mash, rhythm, roll side, turtle,
  back-roll) on this build. I ran only the stepped duels and the Ledger-change part.
- Phones: never checked, as asked.

Screenshots are in the session's scratchpad under `testers/a/` (`check/` holds the check's own);
rerun `scripts/proto_r3_verify_a_check.mjs --out DIR` to make the check's set again.
