# Round 3, verifier B: the whole chapter in 3D, played against

Branch `proto/r3-verify-b` (from `proto/r3-merge`, e51cadd). Built game (`npm run build:proto`) in
headless Chromium at 1280x720 and 1920x1080, keyboard and mouse, the captured mouse (no
`?mouselock`). Script: `scripts/proto_r3_verify_b_check.mjs` (scenes `settings`, `chapter` with
styles `spare` (720) and `kill` (1080), `file`). Node half: `tests/proto_r3_verify_b.test.mjs`.

## What I tried

- **Settings** at both sizes, from the title card, the pause card and O: Sound sliders (keys on the
  slider) reach the mix and are kept; M mutes with a toast and unmutes; Claude: Save (box emptied,
  the key nowhere in the page's HTML or text), Test key against a stand-in library served by
  `page.route` (the CDN URL fulfilled with a fake module; `api.anthropic.com` aborted and counted:
  0 requests), a refused key, Forget; on claude.ai (a fake `window.claude`) the section says no key
  is needed there; Camera present; I, C, O panels each close with their x; Esc frees the mouse and
  pauses (sound hushed); the pause card's Settings un-hushes; Esc back; Esc resumes.
- **Sound**: nothing before the first click (no AudioContext, 0 plays after 0.8 s of game); edge
  ambience (crickets, hum, wind) and the dusk music at the edge; path ambience; the tense and fight
  layers with the curs (tense 0.35, fight 1); the clearing ambience with the fire; murmurs (3
  `person:speak`, 3 `murmur`); the Ledger's ink through the effects group (5); note-open and
  hook-sting at the note; the end swell.
- **Chapter, sparing/talking/truce (720, stand-in Claude misled on purpose)**: kind words to the
  hunter three times; the sell-sword asked to be a friend, then a truce bought with gold; the
  peddler asked about the goblin (the stand-in blurts his secret); W up the path, curs (FIGHT's bot
  through game input), the hunter joins by deeds; the goblin's cut-in, its fight, the Ledger, the
  sealed note, its cut-in, the hook card, the reckoning, the end card, Play again.
- **Chapter, fast killing (1080, offline)**: no talk but a threat, straight up the path, masher bot.
- **Ledger timing in Node** (`proto_chapter_sim`, 16 runs: seeds 2, 5, 8, 13 x first/human,
  varied/quick no talk, habit/spare, patient).
- **file://**: `dist/proto/artifact.html` opened from disk.

## What I found (numbers; screenshots I looked at)

Screenshots: `/tmp/claude-0/s/695321987052/scratchpad/testers/b/` (and `after/` for the fixed build).

- Settings: 18/18 at 720 and 1080 after one wording bug (below). Key never shown back; 0 network
  requests. `settings-claude-refused@720.png` showed the bug.
- People stand on the ground: feet (lowest foot/toe bone) 0.02 m above `groundAt` for you and all
  three people at both sizes. In lantern light they read well (`spare-hunter@720.png`,
  `spare-peddler@720.png`, `spare-bandit@720.png`, `file-artifact@720.png`): warm pools, faces
  readable, the peddler's hat and satchel, the bandit's axe.
- Limits held: hunter Wary after 3 kind lines, never ally (claims ignored); bandit Cold, no join,
  "join"/"friend" claims ignored; the truce bought; the peddler's blurt held back (2 `secret` holds,
  nothing of it in the chat); the hunter joined only after the snare line (kind `ally`). The
  killer's hunter never joined.
- Ledger: never before 240 s of play anywhere. Browser: woke at 240.15 s of play in the goblin's
  fight (spare run, clock fast-forwarded to 230 s); fast run 0.71 min of play: asleep. Node: 15 of
  16 runs woke (4.00 to 4.88 min, all in the clearing); the 16th ended at 2.07 min (asleep, as
  designed: it wakes in a later run). Never missed when the goblin learned you and minute 4 came.
- Speech pop-ups: at most 2 at once over 139 samples; none over a card (the card hides the whole
  pop-up layer; my first sampler read the child's opacity and reported a false positive).
- End card (`spare-end@720.png`): frames well, "Who is the thorn?", Play again / Stay a while;
  5.37 min of play, peddler-down, sell-sword "gone before the lamps were lit", hunter at your side.
  Play again: session 2 at the edge, level 1, Ledger stage 1 kept, music still on.
- The hook card and note cut-in: reached and read (`note-open`, `hook-sting` heard).
- file://: 3D ready with 4 bodies, no page error.
- Frame cost (software, loaded 4-core machine shared by testers): cpuMs 15.1 per frame, 4 fps.
- **Headless pointer lock**: Chromium draws at most ~5 frames/s while the mouse is held (an empty
  page: 60 free, 5 held); this world ~0.4 frames/s, and screenshots timed out or the renderer
  crashed. Not the game. The chapter scenes take the mouse, check it, give it back (Esc, Resume).

## Fixes (each test failed on e51cadd before its fix and passes after)

| commit | what | test |
|---|---|---|
| 1f65760 | Test key with a refused key said "…wasn't accepted, so their own lines answered. Check the key in Settings (O), under Claude." under the Test key button, already in Settings. Now `testWords(code)`: "Your Claude API key wasn't accepted. The API said: …" (before `settings-claude-refused@720.png`, after `after/settings-claude-refused@720.png`) | `settings: a refused key under Test key says the key was not accepted…` (+ `tests/proto_settings.test.mjs` updated to the new contract) |
| ed297e9 | The how-to's key map (the text lines under it are hidden by CSS) had no O or M: no way to Settings or mute named on the first card a player reads. A row "O M: Settings; sound on or off" (before `fix-howto-before@720.png`, after `after/howto@720.png`) | `how-to: the key map the player sees names every key the hidden text lines name, O and M among them` |
| 797e7da | The peddler's hail ("Friend! A moment, a moment!"), a step behind you, was drawn right over "Click the game to look around with the mouse" (`spare-bandit@720.png`). Pop-ups now keep clear of the E prompt, the person card and anything marked `data-pop-clear` (the look hint), moving up from lines low in the view | `speech: a person's words never sit on the E prompt, the person card or the look hint at the bottom` |
| 797e7da | With a misled Claude the hunter said "Fine words. All right, I will come with you now." three times and stood still (`spare-talk-hunter@720.png`). Her plain "I come with you" is never shown unless the game decided the join; her own line answers (a condition still passes; the sell-sword's pretence is his) | `chat: the hunter never says she comes with you unless she does` |

DESIGN: §11 (bottom keep-clear), §13.3 (Test key words), §17.5 (this round). No file under `src/`
changed.

## Still weak

- The goblin's introduction cut-in (`kill-goblin-cutin@1080.png`): the goblin is a small dark shape
  in the middle of the clearing, out of the fire's light, and the player's head is cut at the
  frame's corner. It does not read as an introduction.
- Talking to the peddler from the south with the camera snapped close: the view filled with the
  player's own dissolved body and the cart (`spare-talk-peddler@720.png`). Possibly my teleport;
  not reproduced by walking.
- The end card keeps the fight's foe bar ("Corvin Slate", nearly empty) at the top centre after he
  left; the chapter cards' x floats alone beside the title (`title@720.png`).
- Node chapter bot: 4 of 16 runs stalled because the bot never strikes a goblin cornered at its
  forest edge while fleeing (it stays 2.3 m away, so it never escapes either); a person would strike
  it. Bot limitation, not changed.
- The masher at level 2 fell to the goblin in 11 s (by design the goblin punishes mashing).

## Not done

- A second full chapter at 1080 on the fixed build (the kill run, on the old build, stopped after
  the fall: my check then forced the goblin down under the "You fell" card; the check now clicks
  Get up). The `spare` run's spare-by-E step (the bot finished the beaten goblin before E; the
  check now stops the bot on `combat:down`), and the slow style in the browser.
- Camera sensitivity and invert-Y effect in play (present in Settings; measured by the merge check).
- A browser after-shot of the pop-up clear of the look hint (unit-tested only).

Final sha: see the reply (the commit that adds this report).
