# Thornwood Edge

A short test game in a low-poly 3D forest at dusk, with low-poly 3D characters that move and
fight like an action game (Kay Lousberg's KayKit adventurers, dressed as our own cast: see
`CREDITS.md`). Travellers have stopped coming back from the forest path. A goblin
out there learns how you fight. Three people at the village edge choose for themselves what you
are to them.

For a computer with a keyboard and a mouse.

### The people at the edge

- **Isolde Varrow**, a hunter. Guarded. Kind words only go so far with her; what you *do* counts:
  clear her snare line, keep your word, spare a beaten foe where she can see. Earn her trust and
  she walks with you, fights beside you and shouts when a foe winds up.
- **Corvin Slate**, a sell-sword by the fence. He will never be your friend. Frighten him, buy a
  truce (he may not keep it), or fight him.
- **Ambrose Tull**, a travelling peddler. The warmest face at the edge, and very generous.

Walk up to anyone and press **E** (or **Enter**) and type whatever you like. With Claude (on
claude.ai, or your own Anthropic key in **Settings**, under Claude) they answer in their own
voices; without it, they answer in their own lines. Either way, what they *do* is theirs: the
game decides it from what happens and what you say, never from a clever reply.

### The goblin in the clearing

The Thornwood Goblin watches how you fight: how you open, which way you roll, the rhythm of your
swings, whether you rush them. A habit it has seen a few times is only a hunch; one it has seen
many times it answers: it slips the swing your rhythm promises and cuts in after it, lets a flurry
pass and strikes the stumble, steps out of a heavy blow, waits where your roll ends, throws dirt
at a guard. It grows with you, so a level alone does not settle the fight. Change what it has
learned of you, and you win.

## Play

- **Windows**: double-click `play-thornwood.bat`. The first time it installs the build tools
  (`npm install`), then it builds the game and opens it in your browser at
  `http://127.0.0.1:41764/dist/proto/`. Close the black window to stop it.
  (Hearthlight itself is still `play.bat`, on its own port.)
- **Anywhere with Node**: `npm install`, `npm run build:proto`, then
  `node scripts/serve.mjs 41764 --open --page=dist/proto/`.

## Controls

Click the game once to take the mouse for looking around (Esc gives it back and pauses). Mouse
speed and invert-Y are in **Settings** (O), under Camera, and kept per browser. `?mouselock=0` keeps the mouse free: it aims at the ground as in the first
version, and the camera follows behind you by itself.

| | |
|---|---|
| W A S D | walk; keep going to run (out of a fight) |
| mouse | look around (after a click on the game); the wheel zooms |
| Q or middle click | lock on a foe (you face it and strafe round it); again to let go |
| Tab | the next foe while locked on |
| left click | light swing (three in rhythm), toward the locked foe or the one in front |
| right click | heavy swing (slow, breaks a guard) |
| Space | roll the way you move (costs stamina) |
| Shift (hold) | guard; a press just before a hit parries |
| E | talk, pick up, read; spare a beaten foe |
| Enter | chat with whoever is near |
| I / C | gear / character |
| 1 2 3, R | pick a card on a level-up, reroll once |
| Esc | close a panel, or pause |
| O | Settings (sound, camera, Claude, the keys) |
| M | sound on or off, anywhere |
| F3 | frame cost (for testing) |

## Settings

The **Settings** button on the title card and on the pause card (Esc), or **O** at any time,
opens the Settings screen:

- **Sound**: master, music, effects, ambience and voices, and a mute. **M** turns all sound off or
  on anywhere. Every sound is made by the game as it plays (no sound files): the music, the forest
  at dusk, every swing. Sound starts with your first click.
- **Camera**: mouse speed and invert up and down (kept in this browser).
- **Claude**: who answers (Automatic, or their own lines only), and your Anthropic API key (Save
  key, Test key, Forget key). On claude.ai no key is needed: the people talk through claude.ai.
  The key is for playing on your own computer with `play-thornwood.bat`; it stays in this browser
  and is never shown again. The chat's **Claude…** button opens this same section.
- **Controls**: the keys.

## For builders

The contract between the game's modules is `proto/DESIGN.md`; the ideas saved for later are in
`proto/NOTES.md`. Checks: `npm test` (the `tests/proto_*.test.mjs` files, among them
`tests/proto_merge.test.mjs`, which plays the whole chapter in Node), and in the browser, one at a
time: `node scripts/proto_check.mjs` (the base), `proto_world_check.mjs` (the place, its light and
the camera), `proto_fight_check.mjs`, `proto_growth_check.mjs`, `proto_people_check.mjs` and
`proto_chapter_check.mjs` (the whole chapter, title card to Play again), and
`proto_verify_b_check.mjs` (the people and the story played against: a misled Claude's leaks, the
endings in any order), and `proto_polish_check.mjs` (round 2's polish: speech two at a time,
people between the camera and you thinning, two level-ups in a row, the marks at the screen's
edge, and the rest of its list in `proto/DESIGN.md`), and `proto_r2_merge_check.mjs` (where the
goblin's round meets the polish round: the mark for a lunge where your roll will end, one
see-through, the Ledger's past tense, a goblin that got away and comes back),
`proto_r2_verify_a_check.mjs` (the goblin played against with real keys and the mouse: mashing,
one rhythm, one roll side, a turtle, a roll back on every wind-up; the duels per round window; the
Ledger's page against what the goblin holds now), and `proto_r2_verify_b_check.mjs` (round 2
played against: a fast player's Ledger, Truth-sense at the peddler's first words, the edge mark
under thrown dirt, the Ledger's moment in a fight, its window after the goblin's escape), and
`proto_sound_check.mjs` (the sound, spied on, and the Settings screen), and
`proto_r3_merge_check.mjs` (round 3's joins with the captured mouse: the Camera settings, your
feet and the goblin's heard as they land, a swing's whoosh at its clip's swing, the lock-on's
click, the see-through, edge mark and Foresight ghost on the 3D bodies). And `proto_r3_verify_a_check.mjs`
(round 3's verifier A: the fight in 3D, stepped: the lock-on's framing at the duel's range, WASD
round a locked foe, a roll each way, hit frames against the blows and their sounds, the goblin's
red wind-ups, its back at rest, footfalls, frame cost). On a slow machine,
`?quality=low` turns off the shadows and thins the forest.

The 3D characters: `proto_3d_check.mjs` checks them in the browser (their movement, the fight's
animation and effects, the camera and its collision). The models are made by
`node scripts/proto_assets.mjs` (it downloads the exact source files, checks their sha256 and
writes `proto/assets/`); they are committed, so a build never downloads anything. Credits and
licences: `proto/CREDITS.md`. With `?quality=low` the characters are the flat pixel sprites of the
first version.
