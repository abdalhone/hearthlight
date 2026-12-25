# Not Myself (working title)

You are a dark force inside one of five neighbours on an apartment floor. The plan is in `BRIEF.md`.

- Play on your computer: `play-floor.bat` at the top of the repository.
- Build: `node games/floor/scripts/build.mjs` writes `dist/floor/index.html`, one file with everything in it.
- Tests: `node --test games/floor/tests/*.test.mjs`. Robot players: `node games/floor/tests/robots.mjs 40`.

| File | What it is |
|---|---|
| `src/facts.js` | The five people of a floor: names, clothes, twelve facts each, what lies in their room |
| `src/judge.js` | Is a typed answer true, vague or wrong? With no AI |
| `src/game.js` | The rules and the living floor: days, chores, suspicion, meetings, nights. `RULES` holds the numbers |
| `src/lines.js` | What the neighbours say, the questions and the traps |
| `src/layout.js` | Rooms, furniture, places, path finding |
| `src/ai.js` | The one small AI call per answer (claude.ai, your own key, or none) |
| `src/audio.js` | Music and sounds, made in code |
| `src/view/` | The 3D: people and their clothes, the floor, light, camera |
| `src/main.js`, `style.css` | The screen, the panels, the keys |
| `scripts/assets.mjs` | Makes `assets/` from the free source models (never run by the build) |

The game owns the facts and the suspicion. An answer the game itself finds right stays right, whatever an AI says.
