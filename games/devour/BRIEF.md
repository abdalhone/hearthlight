# Devour: brief

The author's idea: a character who has no power except to **devour**. He takes the power of anyone he kills, levels up with
time, and gets more slots for his skills. Made for a computer and a telephone. Separate from Hearthlight.

## The game
- One attack: **bite**. Whoever is weak (under 30% health; rulers 12%) or lies dead is swallowed whole: you get their power, health and experience.
- 18 powers; 13 kinds of enemies and 5 rulers carry them. Eat the same kind again and the power's rank grows (5 ranks).
- Slots at levels 1, 3, 6, 10 and 15. Every power you ate waits in the belly (G) and can go into any slot.
- Every level: one of three gifts. You also grow bigger.
- Five lands, each with a ruler. Eating the ruler opens the gate. After the fifth the lands come again, deeper and stronger, without end.
- Men and bones fight each other: eat what falls.
- Death takes nothing: you wake at the start of the land with your level and belly.

## Files
- `src/data.js` all numbers and names; `src/life.js` what you keep; `src/sim.js` the rules (no drawing, seeded, 60 steps a second); `src/bots.js` robots.
- `src/view.js` bodies, camera, effects; `src/world.js` the lands; `src/post.js` bloom and colour; `src/main.js` input and flow; `src/ui.js` words; `src/save.js`.
- Everything here was copied, nothing is imported from another game.

## Checks
- `node --test games/devour/tests/*.test.mjs` the rules
- `node games/devour/build.mjs`, then `node games/devour/tools/play.mjs <folder>`: real keys, mouse and fingers, and a robot hunt (about a minute)
- `node games/devour/tools/measure.mjs 2 3 25` how long the lands take and how often robots die
