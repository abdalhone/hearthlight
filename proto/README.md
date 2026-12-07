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
claude.ai, or your own Anthropic key on the chat's **Claude…** button) they answer in their own
voices; without it, they answer in their own lines. Either way, what they *do* is theirs: the
game decides it from what happens and what you say, never from a clever reply.

## Play

- **Windows**: double-click `play-thornwood.bat`. The first time it installs the build tools
  (`npm install`), then it builds the game and opens it in your browser at
  `http://127.0.0.1:41764/dist/proto/`. Close the black window to stop it.
  (Hearthlight itself is still `play.bat`, on its own port.)
- **Anywhere with Node**: `npm install`, `npm run build:proto`, then
  `node scripts/serve.mjs 41764 --open --page=dist/proto/`.

## Controls

Click the game once to take the mouse for looking around (Esc gives it back and pauses). Mouse
sensitivity and invert-Y are kept per browser (the camera's settings: `rig.setSensitivity`,
`rig.setInvertY`). `?mouselock=0` keeps the mouse free: it aims at the ground as in the first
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
| F3 | frame cost (for testing) |

## For builders

The contract between the game's modules is `proto/DESIGN.md`; the ideas saved for later are in
`proto/NOTES.md`. Checks: `npm test` (the `tests/proto_*.test.mjs` files, among them
`tests/proto_merge.test.mjs`, which plays the whole chapter in Node), and in the browser, one at a
time: `node scripts/proto_check.mjs` (the base), `proto_world_check.mjs` (the place, its light and
the camera), `proto_fight_check.mjs`, `proto_growth_check.mjs`, `proto_people_check.mjs` and
`proto_chapter_check.mjs` (the whole chapter, title card to Play again), and
`proto_verify_b_check.mjs` (the people and the story played against: a misled Claude's leaks, the
endings in any order). On a slow machine,
`?quality=low` turns off the shadows and thins the forest.

The 3D characters: `proto_3d_check.mjs` checks them in the browser (their movement, the fight's
animation and effects, the camera and its collision). The models are made by
`node scripts/proto_assets.mjs` (it downloads the exact source files, checks their sha256 and
writes `proto/assets/`); they are committed, so a build never downloads anything. Credits and
licences: `proto/CREDITS.md`. With `?quality=low` the characters are the flat pixel sprites of the
first version.
