## Thornwood Edge base skeleton: done and pushed

The skeleton is on `proto/base` (head 5677756, 6 commits from 32ca728, pushed). It is playable now. Each builder has a working placeholder in its own `index.js` that already has the final API, so all four can start at once and replace only their own files. The author's new section is in the contracts: the Ledger as a secret system you can upgrade, the three ways to get stronger, and the level-up pause with a 1-of-3 pick. `proto/NOTES.md` records dark deals, serving someone and the binding vow (including how it ends) as notes only; none of it is built.

### What I built and how I checked it

| item | how | how I checked it | result | evidence |
|---|---|---|---|---|
| Fixed-step loop and render | `core/loop.js`: 1/60 s steps, at most 5 per frame, pausing holds a set of reasons, frame cost recorded | loop test; browser check | pass | tests/proto_base.test.mjs |
| Input | `core/input.js`: game actions plus menu keys L/I/C/1/2/3/R that only fire listeners; nothing counts while typing; a click on a panel is never an attack | input test; typing in the talk panel never walks | pass | proto_check `talk@*` |
| Camera | `render/camera.js`: follows, swings toward the pointer up to 0.42 rad, pitch kept between 0.30 and 0.78, wheel zoom, cut-ins with letterbox, shake | camera tests; swing measured in the browser (−0.25 / +0.16, within the limit) | pass | aim-right@720.png |
| Billboards | `render/sheets.js` and `billboard.js`: Hearthlight's sprites with nearest filtering, an outline, a round ground shadow, the direction frame chosen relative to the camera, walk/attack/hurt/down frames | sheets test; screenshots | pass | start@720.png, talk-hint@720.png |
| Canvas, pause, restart | resizes with the window; Esc and a hidden tab both pause and show the pause card; Play again starts a clean session | browser check | pass | pause@1080.png |
| Placeholder world and characters | flat ground, path, boxes, instanced trees, dusk light and fog; a player who walks and swings, one foe that circles, one person you can talk to | browser check | pass | foe@1080.png, talk@1080.png |
| One E for everything | `core/interact.js`: talk, pick up and story objects all offer themselves; the base shows one hint and runs it on E | interact test; browser check | pass | talk-hint@720.png |
| Build | `scripts/build_proto.mjs` makes `dist/proto/index.html` and `artifact.html` as single files with three.js 0.183.2 bundled; `npm run build:proto` | build test | pass, 852 KB | |
| play-thornwood.bat | runs npm install if three or esbuild is missing, builds, serves on 41764 and opens `/dist/proto/` | bat test; `serve.mjs` learned `--page` and the test game's port and skips Hearthlight's old-address helper for it | pass | |
| update.bat | `update.mjs` now also runs npm install when three is missing | simulated in a scratch clone: new files arrive, npm install runs, the .bat keeps Windows line endings | pass | |

### Contracts in brief (`proto/DESIGN.md`)

- **Game object and sessions:** `window.__thornwood` (bus, loop, input, hud, mods, rig, store, interact, debug). Each session builds world, entities, player and systems; a restart clears everything except the store.
- **Step order:** player controls → world → ai → combat → people → story → growth → ledger → E → movement → camera.
- **Entities:** shared fields (`pos`, `intent`, `busy`, `anim`, `fx`, `hp`…). Each builder keeps its own state in `e.data.<owner>`. Hidden things are never stored on an entity.
- **Systems:** each builder's `index.js` exports `install(game)` and is reached as `game.<name>`. The file-ownership table follows your split (WORLD, FIGHT, GROWTH, PEOPLE); I added `proto/styles/fight.css` for FIGHT.
- **Events:** the full list with emitters and payloads (combat, `player:token`, `ai:learned/predict/intent/outadapted/habit`, growth, ledger, person, story, camera, hud). A test fails if the code emits a name that isn't on the list.
- **Combat:** `attack`, `roll`, `guard`, `damage`, `canAct`, `isInvulnerable`, `engaged`. Combat reads numbers only through `game.mods`.
- **AI:**
  - Tokens with timing go into the opponent model.
  - The brain sees the player as of at least 220 ms ago and decides a move plus a plan code.
  - Miss chance never below 15%.
  - `ai.snapshot(foeId)` publishes observations with key, kind, count, share, confidence and plan, plus a prediction.
  - Foresight is fired only when the foe commits, at 0.6 confidence or more, at least 0.15 s ahead.
- **Growth:**
  - XP comes only from facts GROWTH listens to.
  - A level-up opens a pausing pick panel: three distinct cards, keys 1/2/3, one reroll per level. Closing it is allowed; the pick waits.
  - Stats, gear and cards all become `game.mods` sources. The shared stat names and skill flags live in `core/mods.js`, and FIGHT implements each flag.
- **Ledger:** stages 0–4 (asleep, Whispers, Tallies, Foresight, Truth-sense), a hidden meter, and every line tied to a real observation in the fight's model. Foresight shows for 350 ms by default (900 max) with a cooldown. Truth-sense is only a per-person "words and heart differ" strength, never the intent. L toggles the window, and it has its own eerie look.
- **HUD:** slots, banner, toast, world pop-ups, prompt, letterbox, panels and cards. Every panel closes with × and Esc.
- **Saves:** only the goblin's memory. `chatSettings` is kept separately as a setting, not a save.
- **People:** mood words only; the chat goes through Hearthlight's providers; `?chat=offline|standin` for testing.
- **Merging:** each branch edits only its own block in the shared files.

### Checks

| check | result |
|---|---|
| `npm test` (all of Hearthlight's tests plus the new ones) | 1549/1549 |
| `tests/proto_base.test.mjs` | 20/20 |
| `npm run build` (Hearthlight) | builds; nothing under `src/` changed |
| `scripts/proto_check.mjs` at 1280x720 and 1920x1080 | 58/58, no page errors |
| Source page `/proto/` (import map) | loads, all 6 systems installed, no errors |

### Numbers

Headless Chromium with default WebGL. Frames per second are low because the headless browser renders with a software renderer; the frame cost below is the game's own JavaScript per frame.

| size | frame cost | worst frame | fps | draw calls | triangles |
|---|---|---|---|---|---|
| 1280x720 | 0.44 ms | 0.9 ms | 35 | 16 | 284 |
| 1920x1080 | 0.52 ms | 1.3 ms | 15 | 16 | 284 |

There are no goblin counter rates or win rates yet: the learning goblin is FIGHT's work.

### Files changed

- `proto/` (index.html, DESIGN.md, NOTES.md, README.md, src/core, src/render, src/entities, src/ui, src/world, src/ai, src/combat, src/people, src/story, src/growth, src/ledger, styles/*.css)
- scripts/build_proto.mjs, scripts/proto_check.mjs, scripts/serve.mjs, scripts/update.mjs
- play-thornwood.bat, package.json (three 0.183.2, build:proto), package-lock.json
- tests/proto_base.test.mjs, docs/IMPACT.md

### Screenshots I looked at

All in `/tmp/claude-0/-home-user/931d7381-cd1e-5612-a738-115b30cf8860/scratchpad/proto-base/shots/`: start@720.png, aim-right@720.png, foe@1080.png, title@720.png (this one showed a broken title card; fixed and re-shot), pause@1080.png, talk@1080.png, talk-hint@720.png, debug@720.png.

### IMPACT axes (Hearthlight)

The test game sits beside Hearthlight in `proto/`, so classes, floors, places, characters, states, day/night, Claude online/offline, saves and story branches don't apply. Devices: computer only. Hearthlight's port, storage keys and tests are unchanged. `docs/IMPACT.md` now notes the two places they meet: the art painters the test game imports, and `scripts/serve.mjs`.

### Still weak

- The placeholder world is plain and fairly dark, and the camera's height and size of characters on screen are a first guess; WORLD owns both.
- The placeholder people, story, growth and Ledger only demonstrate the seams.
- The chat is offline only; PEOPLE wires the real providers and a key panel.
- Frame cost was only measured with a 3-entity scene.
- The goblin shares a generic look made from Hearthlight's humanoid painter (green skin, big ears, dagger); FIGHT may refine it.