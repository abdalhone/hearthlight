# Devour: brief

The author's idea: a character who has no power except to **devour**. He takes the power of anyone he kills, levels up with
time, and gets more slots for his skills. The first version felt easy and like a game for children; the author asked for
something epic, like the dark sword games, and a roguelike. This is that second version, written anew. For a computer and
a telephone. Separate from Hearthlight.

## The game
- **Fighting**: three quick blows, a heavy blow you can charge, a roll you can pass through a blow with, a thrust out of a
  roll or a run. Everything costs stamina. A red glint says: the blow falls now. Rolling through it at the last moment
  (a perfect dodge) gives stamina back and makes the next blow half as strong again.
- **Poise**: blows, heavy ones above all, break an enemy's stance. Whoever reels can be torn (E).
- **Devour**: at no life they kneel. E swallows them: their power, some life, marrow. 11 kinds and 5 great ones carry 16 powers;
  the same kind again makes its power stronger (5 ranks). Places for powers at levels 1, 3, 5, 8 and 12.
- **A run**: three lands of four gates and a great one. After each fight you choose between two gates, and the gate says what
  waits behind it. Every level and some gates give a scar (16), which lasts until you die.
- **Great ones**: Oswin or The Mourner; Ysra or Cernos; The First Hunger. Each changes at half its life and learns new blows.
- **Death** ends the run. Only marrow stays, for the altar (title and death screen). After the First Hunger the lands come
  again, harder, without end.

## Files
- `src/data.js` all numbers and names; `src/run.js` what you keep and lose; `src/sim.js` the rules (no drawing, seeded, 60 steps a second); `src/bots.js` robots.
- `src/rig.js` bodies: puts the sword animations on the grown-up bodies and melts body, armour and cape into one drawing; `src/looks.js` who wears what.
- `src/view.js` picture of the fight and the camera; `src/world.js` the three lands; `src/post.js` light and film; `src/fx.js` sparks and marks; `src/audio.js` sound and music.
- `src/main.js` input and flow; `src/ui.js` words; `src/touch.js` fingers; `src/save.js` (keys `devour:soul2`, `devour:run2`).
- Everything here was copied or written for it, nothing is imported from another game.

## Checks
- `node --test games/devour/tests/*.test.mjs` the rules
- `node games/devour/build.mjs`, then `node games/devour/tools/play.mjs <folder>`: real keys, mouse and fingers, and a robot run (about a minute)
- `node games/devour/tools/measure.mjs 10 30` how far robots of four skills come and who kills them. Aim: a clumsy one dies at
  the first great one, a good one wins about half of the time.
