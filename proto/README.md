# Thornwood Edge

A short test game made from Hearthlight's own pixel characters, standing as flat cut-outs in a
low-poly 3D forest at dusk. Travellers have stopped coming back from the forest path. A goblin
out there learns how you fight. Three people at the village edge choose for themselves what you
are to them. And you carry something nobody else has: the Ledger.

For a computer with a keyboard and a mouse.

## Play

- **Windows**: double-click `play-thornwood.bat`. The first time it installs the build tools
  (`npm install`), then it builds the game and opens it in your browser at
  `http://127.0.0.1:41764/dist/proto/`. Close the black window to stop it.
  (Hearthlight itself is still `play.bat`, on its own port.)
- **Anywhere with Node**: `npm install`, `npm run build:proto`, then
  `node scripts/serve.mjs 41764 --open --page=dist/proto/`.

## Controls

| | |
|---|---|
| W A S D | walk |
| mouse | aim |
| left click | light swing (three in rhythm) |
| right click | heavy swing (slow, breaks a guard) |
| Space | roll (costs stamina) |
| Shift (hold) | guard; a press just before a hit parries |
| E | talk, pick up |
| Enter | chat with whoever is near |
| L | the Ledger |
| I / C | gear / character |
| 1 2 3, R | pick a card on a level-up, reroll once |
| Esc | close a panel, or pause |
| F3 | frame cost (for testing) |

## For builders

The contract between the game's modules is `proto/DESIGN.md`; the ideas saved for later are in
`proto/NOTES.md`. Checks: `npm test` (the `tests/proto_*.test.mjs` files),
`node scripts/proto_check.mjs` and `node scripts/proto_world_check.mjs` (the place, its light
and the camera). On a slow machine, `?quality=low` turns off the shadows and thins the forest.
