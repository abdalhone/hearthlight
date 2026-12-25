# New games: what to take from Hearthlight, and how to work

For the chats that build the games in `games/`. Each game is its own small game: Hearthlight's `DESIGN.md`,
`docs/LORE.md`, `docs/IMPACT.md` and its skill are about Hearthlight, not about these. Read this file and the game's own
`BRIEF.md`; that is enough to start.

## The one rule

**Five minutes that are fun, before anything else.** The author on Hearthlight: "I have no reason to play. It's just talk to
those AIs, try to convince them. No goal, no achievements." So:
1. The player does the game's main thing within the first 20 seconds. No story screens first.
2. The goal is on the screen, in one short line, all the time.
3. When the player loses or is refused, the game says why, in plain words, on the screen, at once.
4. A new try starts with one click. Something is kept each time (a record, an achievement, an unlock).
5. Build small and finish it. Add no system the brief does not ask for. Ideas go in the report, not in the code.

## What is worth reusing (copy it into the game's folder, do not import across games)

| What | Where |
|---|---|
| 3D characters: loading, one shared skeleton, animations, recolouring, extra pieces | `proto/src/render/actors3d/`, `proto/assets/`, `scripts/proto_assets.mjs` |
| Third-person camera, lock-on, input, the game loop, random numbers, storage | `proto/src/render/camera.js`, `proto/src/core/` |
| Sword fighting: wind-ups, hits, rolls, guard, stagger, health bars | `proto/src/combat/` |
| **A foe that learns how you fight** (pure, tested) | `proto/src/ai/opponent_model.js`, `goblin_brain.js`; robot players in `bots.js` |
| Light, sky, fog, see-through walls | `proto/src/world/` |
| Sound and music made in code, no files | `proto/src/audio/`, `src/ui/synth.js` |
| Settings screen | `proto/src/ui/settings.js` |
| Reaching an AI (claude.ai, the player's own key, offline) | `src/ai/brain/providers.js`, `src/platform/claude_runtime.js` |
| One-file build, for a web page and for a claude.ai artifact | `scripts/build_proto.mjs`, `scripts/serve.mjs`, `play-thornwood.bat` |

**More free models** (Kay Lousberg's KayKit, CC0; checked reachable December 2026), at
`https://raw.githubusercontent.com/KayKit-Game-Assets/`:
- `KayKit-Character-Pack-Skeletons-1.0/main/addons/kaykit_character_pack_skeletons/Characters/gltf/Skeleton_Warrior.glb`
  (also `Mage`, `Rogue`, `Minion`)
- `KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/pillar.gltf.glb` (`wall`,
  `floor_tile_large`, `torch_lit`, `banner_red`, 200 in all; the ending is `.gltf.glb`)
- `KayKit-Furniture-Bits-1.0/main/addons/kaykit_furniture_bits/Assets/gltf/couch.gltf` (`armchair`, `bed_single_A`,
  `bed_double_A`, `table_medium`, `cabinet_medium`, `lamp_standing`, `pictureframe_medium`, `rug_rectangle_A`, …)
- `KayKit-Restaurant-Bits-1.0/main/addons/kaykit_restaurant_bits/Assets/gltf/fridge_A.gltf` (`stove_multi`,
  `kitchentable_A`, …)

Optimise them the way `scripts/proto_assets.mjs` does, commit the small results, keep a `CREDITS.md`. Use only models whose
licence allows it, and write the licence down. One style of model in one game.

## Mistakes already made here

- **Rules the player could not see.** "100%" that did not mean ready. If a number matters, say what it does, there.
- **AI in charge of the rules.** The game decides what happens; an AI may only word it or judge one small question. The
  whole game must be playable with no AI at all.
- **AI answers with no context.** Every prompt must hold: who they are, where, what they know, the talk so far, what is
  asked now. Never show the player model names, tries or "listening".
- **Too many systems, none finished.** Faith, jobs, families, raids, and no reason to play tomorrow.
- **The same thing at the same hour every night.** Vary it.
- **"The tests pass" is not "it is fun".** Play it: a robot player for numbers, real clicks and screenshots for the look.
- **The captured mouse was let go** by every pop-up and needed a click to come back. Only a panel that needs the pointer
  may free it; closing it takes it back.
- **Music and sound were never heard** by the builder. Keep them quiet and say so in the report.
- **Text too small, panels that need scrolling.** It must read well at 1280×720 and 1920×1080.

## How to work

- One chat does the work. No helper chats or agents unless the author asks: their weekly usage pays for everything.
- Computer with mouse and keyboard only. No `alert()` or `confirm()`; every panel closes with Esc.
- Everything of the game stays in its own folder in `games/`, plus one `play-<name>.bat` at the top (copy
  `play-thornwood.bat`, give it its own port and its own build). Change nothing of Hearthlight or Thornwood.
- Tests only for the rules that matter (learning, facts, suspicion), in the game's folder. One full check at the end.
- Finished and checked work goes to `main` and `integration` (that is how `update.bat` brings it to the author). Another
  chat pushes there too: fetch and merge first, never force.
- Also give the author a private artifact link to play in the browser, its own new one. Never touch Hearthlight's.
- No keys, no personal details and no model names in code, commits or on the screen.
- Report in short, plain words: what you can do in the game, how to play, what is weak. Say honestly what was not tried.
